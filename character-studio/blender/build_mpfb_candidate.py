"""VolleyDolls - base umanoide MPFB2 per revisione visiva. Non integrata nel gioco.

blender -b --python-exit-code 1 --python character-studio/blender/build_mpfb_candidate.py
Richiede l'estensione MPFB2 installata in user_default. Unita: metri, Z up, fronte -Y.
"""
import bpy, bmesh, importlib, json, math, os, struct
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from bpy_extras.object_utils import world_to_camera_view

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "output_mpfb"))
os.makedirs(OUT, exist_ok=True)
importlib.import_module("bl_ext.user_default.mpfb")  # gia registrata all'avvio
HumanService = importlib.import_module("bl_ext.user_default.mpfb.services.humanservice").HumanService
TargetService = importlib.import_module("bl_ext.user_default.mpfb.services.targetservice").TargetService


def fmt(v):
    return "(" + ", ".join(f"{x:.3f}" for x in v) + ")"


def bbox(points):
    lo = Vector([min(p[i] for p in points) for i in range(3)])
    hi = Vector([max(p[i] for p in points) for i in range(3)])
    return lo, hi


def world_points(obj):
    """Vertici valutati (shape key, modificatori) in coordinate mondo."""
    ev = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    pts = [obj.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return pts


def diag(stage):
    bpy.context.view_layer.update()
    print(f"\n=== DIAG {stage} ===")
    for o in bpy.context.scene.objects:
        print(f"OBJ {o.name!r} type={o.type} parent={o.parent.name if o.parent else None}")
        print(f"    loc={fmt(o.location)} rot_deg={fmt([math.degrees(a) for a in o.rotation_euler])} "
              f"scale={fmt(o.scale)} dimensions={fmt(o.dimensions)}")
        if o.type in {"MESH", "ARMATURE"}:
            local = [Vector(c) for c in o.bound_box]
            for label, pts in (("local", local), ("world", [o.matrix_world @ c for c in local])):
                lo, hi = bbox(pts)
                print(f"    bbox_{label} min={fmt(lo)} max={fmt(hi)}")
        if o.type == "MESH":
            lo, hi = bbox(world_points(o))
            print(f"    evaluated_world min={fmt(lo)} max={fmt(hi)} size={fmt(hi - lo)}")
            print(f"    verts={len(o.data.vertices)} faces={len(o.data.polygons)} "
                  f"modifiers={[(m.name, m.type) for m in o.modifiers]} "
                  f"shape_keys={len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0}")


# ---------- 1. base ----------
bpy.ops.wm.read_homefile(use_empty=True)
macro = TargetService.get_default_macro_info_dict()
macro.update(
    gender=0.0,        # MPFB: 0 = femmina, 1 = maschio
    age=0.5,           # 0.5 = giovane adulta (25 anni); sotto 0.5 = eta infantile
    muscle=0.78, weight=0.45, height=0.62, proportions=0.75, cupsize=0.40, firmness=0.60,
)
# scale=0.1: la mesh MakeHuman e in decimetri
human = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True,
                                  feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
human.name = "VD_Athlete_Body"
print("create_human ->", type(human).__name__, human.type, human.name, "vertici", len(human.data.vertices))
print("macro", json.dumps(macro))
diag("1 create_human (include helper)")

# ---------- 1b. adattamento ai rapporti misurati sulla scheda concept ----------
def current_mix():
    key = human.shape_key_add(name="vd_mix", from_mix=True)
    co = np.array([p.co[:] for p in key.data])
    human.shape_key_remove(key)
    return co


BASE = current_mix()


def delta(name):
    path = TargetService.target_full_path(name)
    assert path and os.path.basename(path) == name + ".target.gz", f"target non trovato: {name}"
    key = TargetService.load_target(human, path, weight=0.0, name="vd_tmp")
    ref = key.relative_key
    d = np.array([(k.co - r.co)[:] for k, r in zip(key.data, ref.data)])
    human.shape_key_remove(key)
    assert np.abs(d).max() > 0, f"target senza effetto: {name}"
    return d


def pair(template, neg, pos, sides=False):
    """Parametro con segno: valori negativi = target 'neg', positivi = target 'pos'."""
    def side(word):
        names = [template.format(s=x, w=word) for x in (("l", "r") if sides else ("",))]
        return sum(delta(n) for n in names)
    return side(neg), side(pos)


def moved(d, frac=0.35):
    n = np.linalg.norm(d, axis=1)
    return np.where(n > frac * n.max())[0]


def group_ids(name):
    g = human.vertex_groups[name].index
    return np.array([v.index for v in human.data.vertices if any(x.group == g and x.weight > 0 for x in v.groups)])


BODY = group_ids("body")
EYE = {x: group_ids(f"helper-{x}-eye") for x in ("l", "r")}
in_body = np.zeros(len(BASE), bool)
in_body[BODY] = True


def body_moved(d, frac=0.35):
    ids = moved(d, frac)
    return ids[in_body[ids]]


def extremes(ids):
    return ids[np.argmax(BASE[ids, 0])], ids[np.argmin(BASE[ids, 0])]


def top(ids, d, axis, sign=1):
    return ids[np.argmax(d[ids, axis] * sign)]


floor, crown = BASE[BODY, 2].min(), BASE[BODY, 2].max()
H0 = crown - floor
eye_l = BASE[EYE["l"]].mean(0)

# punti di riferimento: angoli dai target specifici, il resto da sezioni geometriche
def side_peak(name):
    """Per lato: il vertice del corpo mosso di piu dal target."""
    n = np.linalg.norm(delta(name), axis=1) * in_body
    return tuple(np.where(BASE[:, 0] * s > 0.001, n, 0).argmax() for s in (1, -1))


d_c1, d_c2 = delta("l-eye-corner1-up"), delta("l-eye-corner2-up")
corner_a = int((np.linalg.norm(d_c1, axis=1) * in_body).argmax())
corner_b = int((np.linalg.norm(d_c2, axis=1) * in_body).argmax())
mouth_r = side_peak("mouth-angles-up")
nose_r = side_peak("nose-nostrils-width-incr")
d_mt = np.linalg.norm(delta("mouth-trans-up"), axis=1) * in_body
d_nb = np.linalg.norm(delta("nose-base-up"), axis=1) * in_body
mouth_z0 = (d_mt ** 4 @ BASE[:, 2]) / (d_mt ** 4).sum()
mouth_y0 = (d_mt ** 4 @ BASE[:, 1]) / (d_mt ** 4).sum()

# palpebre: margini piu vicini al centro dell'occhio, davanti al bulbo
radius = np.ptp(BASE[EYE["l"], 0]) / 2
near = BODY[(np.abs(BASE[BODY, 0] - eye_l[0]) < 0.004) & (BASE[BODY, 1] < eye_l[1] - 0.6 * radius)
            & (np.abs(BASE[BODY, 2] - eye_l[2]) < 1.4 * radius)]
above, below = near[BASE[near, 2] > eye_l[2]], near[BASE[near, 2] < eye_l[2]]
lid_up, lid_dn = above[BASE[above, 2].argmin()], below[BASE[below, 2].argmax()]

# mento: punto mediano piu basso ancora sul davanti (esclude la gola)
mid_face = BODY[(np.abs(BASE[BODY, 0]) < 0.003) & (BASE[BODY, 2] < mouth_z0) & (BASE[BODY, 2] > mouth_z0 - 0.07)
                & (BASE[BODY, 1] < mouth_y0 + 0.022)]
chin = mid_face[BASE[mid_face, 2].argmin()]


def section(rel_height, max_x, half=0.008):
    """Estremi sinistro/destro di una sezione orizzontale del corpo."""
    z = floor + rel_height * H0
    ids = BODY[(np.abs(BASE[BODY, 2] - z) < half) & (np.abs(BASE[BODY, 0]) < max_x)]
    return extremes(ids)


jaw = extremes(BODY[(np.abs(BASE[BODY, 2] - mouth_z0) < 0.006) & (np.abs(BASE[BODY, 0]) < 0.09)])
shoulders = section(0.795, 0.40)
waist = section(0.655, 0.22)
hips = section(0.535, 0.27)
mid = BODY[(np.abs(BASE[BODY, 0]) < 0.004) & (BASE[BODY, 2] > floor + 0.38 * H0) & (BASE[BODY, 2] < floor + 0.62 * H0)]
crotch = mid[np.argmin(BASE[mid, 2])]
for label, ids in (("angoli_occhio", (corner_a, corner_b)), ("palpebre", (lid_up, lid_dn)), ("bocca", mouth_r),
                   ("naso", nose_r), ("mento", (chin,)), ("mandibola", jaw), ("spalle", shoulders),
                   ("vita", waist), ("fianchi", hips)):
    print("PUNTO", label, [fmt(BASE[i]) for i in ids])


def ratios(c):
    el, er = c[EYE["l"]].mean(0), c[EYE["r"]].mean(0)
    D = np.linalg.norm(el - er)
    ez = (el[2] + er[2]) / 2
    mz = (d_mt ** 4 @ c[:, 2]) / (d_mt ** 4).sum()
    nz = (d_nb ** 4 @ c[:, 2]) / (d_nb ** 4).sum()
    lo, hi = c[BODY, 2].min(), c[BODY, 2].max()
    H = hi - lo
    wx = lambda p: abs(c[p[0], 0] - c[p[1], 0])
    return {
        "occhio_larghezza/D": np.linalg.norm(c[corner_a] - c[corner_b]) / D,
        "occhio_apertura/D": (c[lid_up, 2] - c[lid_dn, 2]) / D,
        "naso_larghezza/D": wx(nose_r) / D,
        "bocca_larghezza/D": wx(mouth_r) / D,
        "occhi_naso/D": (ez - nz) / D,
        "occhi_bocca/D": (ez - mz) / D,
        "occhi_mento/D": (ez - c[chin, 2]) / D,
        "mandibola/D": wx(jaw) / D,
        "testa/H": (hi - c[chin, 2]) / H,
        "spalle/H": wx(shoulders) / H,
        "vita/H": wx(waist) / H,
        "fianchi/H": wx(hips) / H,
        "cavallo/H": (c[crotch, 2] - lo) / H,
    }


# valori misurati sulla scheda (vista frontale e primo piano), approssimati
CONCEPT = {
    "occhio_larghezza/D": 0.57, "occhio_apertura/D": 0.23, "naso_larghezza/D": 0.43,
    "bocca_larghezza/D": 0.80, "occhi_naso/D": 0.73, "occhi_bocca/D": 1.02, "occhi_mento/D": 1.69,
    "mandibola/D": 1.62, "testa/H": 0.120, "spalle/H": 0.262, "vita/H": 0.137,
    "fianchi/H": 0.192, "cavallo/H": 0.505,
}
PARAMS = {
    "occhio_scala": pair("{s}-eye-scale-{w}", "decr", "incr", True),
    "occhio_apertura": pair("{s}-eye-height2-{w}", "decr", "incr", True),
    "occhi_distanza": pair("{s}-eye-trans-{w}", "in", "out", True),
    "naso_larghezza": pair("nose-scale-horiz-{w}", "decr", "incr"),
    "naso_altezza": pair("nose-scale-vert-{w}", "decr", "incr"),
    "naso_posizione": pair("nose-trans-{w}", "down", "up"),
    "bocca_larghezza": pair("mouth-scale-horiz-{w}", "decr", "incr"),
    "bocca_posizione": pair("mouth-trans-{w}", "down", "up"),
    "mento_altezza": pair("chin-height-{w}", "decr", "incr"),
    "mento_larghezza": pair("chin-width-{w}", "decr", "incr"),
    "testa_larghezza": pair("head-scale-horiz-{w}", "decr", "incr"),
    "testa_altezza": pair("head-scale-vert-{w}", "decr", "incr"),
    "spalle": pair("measure-shoulder-dist-{w}", "decr", "incr"),
    "vita": pair("measure-waist-circ-{w}", "decr", "incr"),
    "fianchi": pair("measure-hips-circ-{w}", "decr", "incr"),
    "coscia_lunghezza": pair("measure-upperleg-height-{w}", "decr", "incr"),
    "gamba_lunghezza": pair("measure-lowerleg-height-{w}", "decr", "incr"),
}
# scelte di stile fisse: forma ovale, occhi a mandorla, labbra piene, collo sottile
STYLE = (("head-oval", 0.5), ("head-invertedtriangular", 0.25), ("l-eye-corner2-up", 0.3),
         ("r-eye-corner2-up", 0.3), ("mouth-upperlip-volume-incr", 0.35), ("mouth-lowerlip-volume-incr", 0.35),
         ("mouth-angles-up", 0.6), ("l-ear-wing-decr", 0.8), ("r-ear-wing-decr", 0.8),
         ("l-ear-scale-decr", 0.4), ("r-ear-scale-decr", 0.4), ("nose-point-width-decr", 0.3), ("neck-scale-horiz-decr", 0.3),
         ("chin-prominent-decr", 0.1))
STYLED = BASE + sum(w * delta(n) for n, w in STYLE)


def shaped(w):
    c = STYLED.copy()
    for value, (neg, pos) in zip(w, PARAMS.values()):
        c += max(value, 0) * pos + max(-value, 0) * neg
    return c


# intervalli anatomici adulti: fuori da qui il punto di riferimento e sbagliato
PLAUSIBLE = {
    "occhio_larghezza/D": (0.36, 0.60), "occhio_apertura/D": (0.10, 0.26), "naso_larghezza/D": (0.42, 0.75),
    "bocca_larghezza/D": (0.65, 1.05), "occhi_naso/D": (0.55, 0.90), "occhi_bocca/D": (0.90, 1.35),
    "occhi_mento/D": (1.50, 2.20), "mandibola/D": (1.45, 2.20), "testa/H": (0.11, 0.155),
    "spalle/H": (0.20, 0.29), "vita/H": (0.12, 0.18), "fianchi/H": (0.16, 0.23), "cavallo/H": (0.44, 0.53),
}
base_ratios = ratios(BASE)
bad = {k: round(float(base_ratios[k]), 3) for k, (lo_, hi_) in PLAUSIBLE.items() if not lo_ <= base_ratios[k] <= hi_}
print("PLAUSIBILITA fuori intervallo:", bad or "nessuno")
assert len(bad) == 0, "punti di riferimento non affidabili"


def residual(w):
    r = ratios(shaped(w))
    return np.concatenate([[(r[k] - CONCEPT[k]) / CONCEPT[k] for k in CONCEPT], 0.08 * w])


w = np.zeros(len(PARAMS))
damping = 1e-2
for _ in range(60):
    r0 = residual(w)
    J = np.array([(residual(w + 1e-3 * e) - r0) / 1e-3 for e in np.eye(len(w))]).T
    step = np.linalg.solve(J.T @ J + damping * np.eye(len(w)), -J.T @ r0)
    cand = np.clip(w + step, -0.6, 0.6)
    if (residual(cand) ** 2).sum() < (r0 ** 2).sum():
        w, damping = cand, damping / 2
    else:
        damping *= 4

before, after = ratios(BASE), ratios(shaped(w))
print("\nFIT rapporto              scheda   prima   dopo")
for k in CONCEPT:
    print(f"FIT {k:22s} {CONCEPT[k]:7.3f} {before[k]:7.3f} {after[k]:7.3f}")
err = lambda r: float(np.mean([abs(r[k] - CONCEPT[k]) / CONCEPT[k] for k in CONCEPT]))
print(f"FIT errore medio prima={err(before):.3f} dopo={err(after):.3f}")
print("FIT pesi", {n: round(float(v), 2) for n, v in zip(PARAMS, w)})
assert err(after) < err(before), "adattamento peggiorativo"

# applica la forma, porta l'atleta a 1,80 m ed elimina le shape key
final = shaped(w)


def smooth01(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# occhi piu grandi (stile anime moderato): stessa mappa continua per palpebre e bulbo
el, er = final[EYE["l"]].mean(0), final[EYE["r"]].mean(0)
D_fit = np.linalg.norm(el - er)
ez = (el[2] + er[2]) / 2
for c in (el, er):
    off = final - c
    gain = 0.22 * (1 - smooth01((np.linalg.norm(off, axis=1) - 0.34 * D_fit) / (0.46 * D_fit)))
    final[:, 0] += off[:, 0] * gain
    final[:, 2] += off[:, 2] * gain * 1.15
# calotta cranica: meno alta e piu piena ai lati (correzione dell'effetto a uovo)
upper = final[:, 2] > ez
widen = 0.09 * smooth01((final[:, 2] - ez) / (0.9 * D_fit))
final[upper, 0] *= 1 + widen[upper]
z0 = ez + 0.55 * D_fit
dome = final[:, 2] > z0
final[dome, 2] = z0 + (final[dome, 2] - z0) * 0.80
final *= 1.80 / (final[BODY, 2].max() - final[BODY, 2].min())
for k, v in ratios(final).items():
    print(f"FINALE {k:22s} scheda={CONCEPT[k]:.3f} modello={v:.3f}")
lips = set()
for n in ("mouth-upperlip-volume-incr", "mouth-lowerlip-volume-incr"):
    lips |= set(body_moved(delta(n), 0.3).tolist())
MARK = {"vd_lip": sorted(lips), "vd_corner_a": [int(corner_a)], "vd_corner_b": [int(corner_b)],
        "vd_lid_up": [int(lid_up)]}
human.shape_key_clear()
for v, co in zip(human.data.vertices, final):
    v.co = co
for name, ids in MARK.items():
    att = human.data.attributes.new(name, "INT", "POINT")
    for i in ids:
        att.data[i].value = 1
human.data.update()

# ---------- 2. rig ----------
rig = HumanService.add_builtin_rig(human, "game_engine")
assert rig is not None, "rig game_engine non creato"
rig.name = "VD_Athlete_Rig"
diag("2 add_builtin_rig")


# ---------- 3. rimozione helper ----------
def members(group):
    idx = human.vertex_groups[group].index
    return {v.index for v in human.data.vertices if any(g.group == idx and g.weight > 0 for g in v.groups)}


body_ids = members("body")
eye_ids = members("helper-l-eye") | members("helper-r-eye")
assert body_ids and eye_ids, "gruppi body/occhi mancanti"
layer_name = "vd_eye"
attr = human.data.attributes.new(layer_name, "INT", "POINT")
for i in eye_ids:
    attr.data[i].value = 1
for m in [m for m in human.modifiers if m.type == "MASK"]:
    human.modifiers.remove(m)
bm = bmesh.new()
bm.from_mesh(human.data)
bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in body_ids | eye_ids], context="VERTS")
bm.to_mesh(human.data)
bm.free()

bones = {b.name for b in rig.data.bones}
for g in [g for g in human.vertex_groups if g.name not in bones]:
    human.vertex_groups.remove(g)
is_eye = [d.value == 1 for d in human.data.attributes[layer_name].data]
head_group = human.vertex_groups.get("head") or human.vertex_groups.new(name="head")
unweighted = [v.index for v in human.data.vertices if not any(g.weight > 0 for g in v.groups)]
if unweighted:
    print("Vertici senza peso assegnati a head:", len(unweighted))
    head_group.add(unweighted, 1.0, "REPLACE")

# ---------- 4. appoggio a terra ----------
bpy.context.view_layer.update()
for o in (rig, human):
    assert (o.matrix_world - Matrix.Identity(4)).to_translation().length < 1e-5, f"trasformazione inattesa: {o.name}"
zmin = min(v.co.z for v in human.data.vertices)
shift = Matrix.Translation((0, 0, -zmin))
human.data.transform(shift)
rig.data.transform(shift)
diag("3 pulita e appoggiata")


# ---------- 5. materiali neutri di anteprima ----------
def material(name, rgb, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n = m.node_tree.nodes["Principled BSDF"]
    n.inputs["Base Color"].default_value = (*rgb, 1)
    n.inputs["Roughness"].default_value = rough
    return m


human.data.materials.clear()
for m in (material("VD_Skin", (0.62, 0.33, 0.21), 0.45), material("VD_Kit", (0.02, 0.05, 0.14), 0.7),
          material("VD_EyeWhite", (0.80, 0.78, 0.76), 0.2), material("VD_Lip", (0.50, 0.11, 0.09), 0.25),
          material("VD_Brow", (0.035, 0.015, 0.008), 0.6), material("VD_Iris", (0.17, 0.065, 0.018), 0.15),
          material("VD_Pupil", (0.004, 0.003, 0.002), 0.1), material("VD_Glint", (1.0, 1.0, 1.0), 0.05)):
    human.data.materials.append(m)

def marked(name):
    att = human.data.attributes[name]
    return [i for i, d in enumerate(att.data) if d.value == 1]


lip_ids = set(marked("vd_lip"))
pt = {k: human.data.vertices[marked(k)[0]].co.copy() for k in ("vd_corner_a", "vd_corner_b", "vd_lid_up")}
lip_att = human.data.attributes.new("vd_lipf", "FLOAT", "POINT")
for i in lip_ids:
    lip_att.data[i].value = 1.0
bone_names = {g.index: g.name for g in human.vertex_groups}
ARM = ("lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")
nk = rig.data.bones["neck_01"].head_local.z
thigh = rig.data.bones["thigh_l"]
hem = thigh.head_local.z - 0.38 * (thigh.head_local.z - thigh.tail_local.z)
z_v, z_top, x_neck, z_pit, x_pit, x_top = nk - 0.085, nk + 0.004, 0.062, nk - 0.17, 0.138, 0.108

bm = bmesh.new()
bm.from_mesh(human.data)
deform = bm.verts.layers.deform.verify()
lipf = bm.verts.layers.float["vd_lipf"]


def is_arm(v):
    d = v[deform]
    return bool(d) and bone_names[max(d.keys(), key=lambda k: d[k])].startswith(ARM)


def cut(co, no, keep):
    faces = [f for f in bm.faces if keep(f) and not any(is_arm(v) for v in f.verts)]
    geom = list({e for f in faces for e in f.edges}) + faces + list({v for f in faces for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=Vector(no).normalized(), dist=1e-5)


cut((0, 0, hem), (0, 0, 1), lambda f: abs(f.calc_center_median().x) < 0.25)
for side in (-1, 1):
    near = lambda f, side=side: f.calc_center_median().x * side > -0.01 and abs(f.calc_center_median().x) < 0.2 \
        and nk - 0.2 < f.calc_center_median().z < nk + 0.03
    cut((0, 0, z_v), (-side * (z_top - z_v), 0, x_neck), near)
    cut((side * x_pit, 0, z_pit), (z_top - z_pit, 0, side * (x_pit - x_top)), near)
lip_edges = list({e for f in bm.faces if any(v[lipf] > 0.5 for v in f.verts) for e in f.edges})
bmesh.ops.subdivide_edges(bm, edges=lip_edges, cuts=2, use_grid_fill=True)
bm.to_mesh(human.data)
bm.free()
human.data.update()
lip_value = [d.value for d in human.data.attributes["vd_lipf"].data]
is_eye = [d.value == 1 for d in human.data.attributes[layer_name].data]
names = {g.index: g.name for g in human.vertex_groups}


def dominant(v):
    return max(v.groups, key=lambda g: g.weight).group


dom = [names[dominant(v)] for v in human.data.vertices]
eye_centres = []
for side in (-1, 1):
    pts = [v.co for v, e in zip(human.data.vertices, is_eye) if e and v.co.x * side > 0]
    lo, hi = bbox(pts)
    eye_centres.append(((lo + hi) / 2, (hi.x - lo.x) / 2))
for p in human.data.polygons:
    p.use_smooth = True
    c = p.center
    if all(is_eye[i] for i in p.vertices):
        p.material_index = 2
    else:
        ax, z = abs(c.x), c.z
        arm = all(dom[i].startswith(ARM) for i in p.vertices)
        neckline = ax < x_neck and z > z_v + ax * (z_top - z_v) / x_neck
        armhole = z > z_pit and ax > x_pit + (z - z_pit) * (x_top - x_pit) / (z_top - z_pit)
        kit = not arm and hem < z < z_top and ax < 0.25 and not neckline and not armhole
        p.material_index = 0  # il corpo resta pelle: i capi sono mesh 3D indipendenti

# pelle con colore per vertice: labbra sfumate e lieve rossore sulle guance
skin_col = np.array((0.62, 0.33, 0.21))
lip_col = np.array((0.50, 0.11, 0.09))
D_eye = (eye_centres[1][0] - eye_centres[0][0]).length
cheeks = [Vector((c.x * 1.25, c.y, c.z - 0.62 * D_eye)) for c, _ in eye_centres]
col = human.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
for i, v in enumerate(human.data.vertices):
    blush = sum(math.exp(-((v.co.x - q.x) ** 2 + (v.co.z - q.z) ** 2) / (0.25 * D_eye) ** 2)
                for q in cheeks if v.co.y < q.y + 0.03)
    rgb = skin_col + min(blush, 1) * 0.35 * (np.array((0.66, 0.20, 0.15)) - skin_col)
    t = min(max((lip_value[i] - 0.35) / 0.3, 0.0), 1.0)
    rgb = rgb + t * t * (3 - 2 * t) * (lip_col - rgb)
    col.data[i].color = (*rgb, 1.0)
skin_nodes = human.data.materials[0].node_tree
vc = skin_nodes.nodes.new("ShaderNodeVertexColor")
vc.layer_name = "Color"
skin_nodes.links.new(vc.outputs["Color"], skin_nodes.nodes["Principled BSDF"].inputs["Base Color"])
for name in (layer_name, "vd_lip", "vd_lipf", "vd_corner_a", "vd_corner_b", "vd_lid_up"):
    human.data.attributes.remove(human.data.attributes[name])

# ---------- 5b. iride, sopracciglia e ciglia come geometria aderente ----------
face_tree = BVHTree.FromPolygons([v.co.copy() for v in human.data.vertices],
                                 [list(p.vertices) for p in human.data.polygons])
D = (eye_centres[1][0] - eye_centres[0][0]).length


def on_face(x, z, lift):
    hit = face_tree.ray_cast(Vector((x, -1.0, z)), Vector((0, 1, 0)))[0]
    assert hit is not None, f"proiezione fuori dal volto x={x:.3f} z={z:.3f}"
    return Vector((x, hit.y - lift, z))


decor = []


def add_mesh(name, verts, faces, slot):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    for m in human.data.materials:
        me.materials.append(m)
    for p in me.polygons:
        p.material_index = slot
        p.use_smooth = True
    attr_col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for d in attr_col.data:
        d.color = (1, 1, 1, 1)
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.vertex_groups.new(name="head").add(range(len(verts)), 1.0, "REPLACE")
    decor.append(o)


def disc(name, cx, cz, radius, lift, slot, n=20):
    verts = [on_face(cx, cz, lift)]
    for ring in (0.5, 1.0):
        verts += [on_face(cx + radius * ring * math.cos(2 * math.pi * i / n),
                          cz + radius * ring * math.sin(2 * math.pi * i / n), lift) for i in range(n)]
    faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    faces += [(1 + i, 1 + n + i, 1 + n + (i + 1) % n, 1 + (i + 1) % n) for i in range(n)]
    add_mesh(name, verts, faces, slot)


def strip(name, pts, widths, lift, slot):
    verts = []
    for (x, z), width in zip(pts, widths):
        verts += [on_face(x, z - width / 2, lift), on_face(x, z + width / 2, lift)]
    faces = [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(pts) - 1)]
    add_mesh(name, verts, faces, slot)


def curve(a, m, b, n=12):
    """Parabola per tre punti (x, z), con m a meta percorso."""
    c = (2 * m[0] - (a[0] + b[0]) / 2, 2 * m[1] - (a[1] + b[1]) / 2)
    return [tuple((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t * t * b[k] for k in (0, 1))
            for t in (i / (n - 1) for i in range(n))]


for centre, radius in eye_centres:
    side = 1 if centre.x > 0 else -1
    cx, cz = centre.x, centre.z
    disc("VD_iris", cx, cz, 0.125 * D, 0.0003, 5)
    disc("VD_pupil", cx, cz, 0.058 * D, 0.0006, 6)
    disc("VD_glint", cx - 0.035 * D, cz + 0.04 * D, 0.018 * D, 0.0009, 7, 8)
    # sopracciglio: interno basso, apice al terzo esterno, coda in discesa
    brow = curve((cx - side * 0.36 * D, cz + 0.24 * D), (cx + side * 0.08 * D, cz + 0.38 * D),
                 (cx + side * 0.42 * D, cz + 0.31 * D))
    strip("VD_brow", brow, [0.16 * D * (1 - 0.72 * i / 11) for i in range(12)], 0.0012, 4)

ca, cb, up = pt["vd_corner_a"], pt["vd_corner_b"], pt["vd_lid_up"]
inner, outer = sorted((ca, cb), key=lambda p: abs(p.x))
for side in (-1, 1):
    lash = curve((side * abs(inner.x), inner.z), (side * abs(up.x), up.z),
                 (side * (abs(outer.x) + 0.04 * D), outer.z + 0.025 * D))
    strip("VD_lash", lash, [D * (0.028 + 0.075 * i / 11) for i in range(12)], 0.0015, 4)

bpy.ops.object.select_all(action="DESELECT")
for o in decor + [human]:
    o.select_set(True)
bpy.context.view_layer.objects.active = human
bpy.ops.object.join()
is_eye = None


# ---------- 5c. capelli volumetrici, divisa sagomata e scarpe ----------
# Geometrie leggere e continue, con pesi sul rig MPFB2. Non sono primitive
# lasciate visibili: i gusci seguono sezioni anatomiche e le ciocche sono tubi
# rastremati. Il candidato resta separato dal gioco fino alla review.
def add_weighted_mesh(name, verts, faces, material, bone_name, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(material)
    for poly in me.polygons:
        poly.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    vg = ob.vertex_groups.new(name=bone_name)
    vg.add(list(range(len(verts))), 1.0, "REPLACE")
    return ob


def ring_shell(name, sections, material, bone_name, segments=48):
    # sections: (z, rx, ry, center_y); asse Y negativo = fronte.
    verts, faces = [], []
    for z, rx, ry, cy in sections:
        for j in range(segments):
            a = 2 * math.pi * j / segments
            verts.append((rx * math.cos(a), cy + ry * math.sin(a), z))
    for k in range(len(sections) - 1):
        for j in range(segments):
            a = k * segments + j
            b = k * segments + (j + 1) % segments
            faces.append((a, b, b + segments, a + segments))
    faces.append(tuple(range(segments - 1, -1, -1)))
    faces.append(tuple((len(sections) - 1) * segments + j for j in range(segments)))
    return add_weighted_mesh(name, verts, faces, material, bone_name)


# Slot materiali coerenti e condivisi nel GLB.
hair_mat = material("VD_Hair", (0.105, 0.035, 0.025), 0.34)
shoe_mat = material("VD_Shoes", (0.035, 0.045, 0.075), 0.42)
trim_mat = material("VD_KitTrim", (0.88, 0.68, 0.24), 0.48)
short_mat = material("VD_ShortsFabric", (0.012, 0.022, 0.052), 0.62)
sole_mat = material("VD_ShoeSole", (0.78, 0.79, 0.76), 0.78)
lace_mat = material("VD_ShoeLaces", (0.86, 0.83, 0.72), 0.55)

# Capelli: calotta aderente + ciocche curve in mesh, tutte pesate sulla testa.
body_lo, body_hi = bbox([v.co.copy() for v in human.data.vertices])
head_bone = rig.data.bones["head"]
head_center = (head_bone.head_local + head_bone.tail_local) * 0.5
head_height = (head_bone.tail_local - head_bone.head_local).length
head_radius = max(0.075, head_height * 0.43)
hair_objects = []
# calotta ellissoidale sopra e dietro il cranio; lascia libero il volto.
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20,
    location=(0, head_center.y + 0.018, head_center.z + head_height * 0.12))
cap = bpy.context.object
cap.name = "VD_Hair_Cap"
cap.scale = (head_radius * 1.08, head_radius * 0.93, head_radius * 0.66)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
cap.data.materials.append(hair_mat)
for p in cap.data.polygons: p.use_smooth = True
cap.vertex_groups.new(name="head").add(list(range(len(cap.data.vertices))), 1.0, "REPLACE")
hair_objects.append(cap)

# Massa posteriore continua: dà volume e silhouette ai capelli, non solo ciuffi isolati.
bpy.ops.mesh.primitive_uv_sphere_add(segments=40, ring_count=28,
    location=(0, head_center.y + head_radius * 0.48, head_center.z - head_height * 0.28))
back_hair = bpy.context.object
back_hair.name = "VD_Hair_BackMass"
back_hair.scale = (head_radius * 1.08, head_radius * 1.45, head_height * 0.92)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
back_hair.data.materials.append(hair_mat)
for p in back_hair.data.polygons: p.use_smooth = True
back_hair.vertex_groups.new(name="head").add(list(range(len(back_hair.data.vertices))), 1.0, "REPLACE")
hair_objects.append(back_hair)

# Ciocche posteriori e laterali, costruite come tubi con raggio graduato.
def tube_mesh(name, points, radii, material, bone_name="head", sides=8):
    verts, faces = [], []
    pts = [Vector(p) for p in points]
    for i, p in enumerate(pts):
        tangent = (pts[min(i + 1, len(pts)-1)] - pts[max(i - 1, 0)]).normalized()
        u = tangent.cross(Vector((0, 1, 0))).normalized()
        if u.length < 1e-5: u = tangent.cross(Vector((1, 0, 0))).normalized()
        v = tangent.cross(u).normalized()
        for j in range(sides):
            q = p + radii[i] * (math.cos(2*math.pi*j/sides)*u + math.sin(2*math.pi*j/sides)*v)
            verts.append(tuple(q))
    for i in range(len(pts)-1):
        for j in range(sides):
            a=i*sides+j; b=i*sides+(j+1)%sides
            faces.append((a,b,b+sides,a+sides))
    faces += [tuple(range(sides-1,-1,-1)),
              tuple((len(pts)-1)*sides+j for j in range(sides))]
    return add_weighted_mesh(name, verts, faces, material, bone_name)

# Coda alta morbida e due ciocche laterali più lunghe che incorniciano il volto.
ponytail = tube_mesh("VD_Hair_Ponytail",
    [(0, head_center.y + head_radius*0.78, head_center.z - head_height*0.05),
     (0, head_center.y + head_radius*1.10, head_center.z - head_height*0.34),
     (0, head_center.y + head_radius*1.32, head_center.z - head_height*0.68),
     (0, head_center.y + head_radius*1.22, head_center.z - head_height*0.98)],
    [head_radius*0.42, head_radius*0.40, head_radius*0.28, head_radius*0.08],
    hair_mat, sides=16)
hair_objects.append(ponytail)
for side in (-1, 1):
    lock = tube_mesh(f"VD_Hair_FaceFrame_{side}",
        [(side*head_radius*0.82, head_center.y-head_radius*0.74, head_center.z+head_height*0.22),
         (side*head_radius*1.00, head_center.y-head_radius*0.58, head_center.z-head_height*0.05),
         (side*head_radius*1.18, head_center.y-head_radius*0.20, head_center.z-head_height*0.42),
         (side*head_radius*1.10, head_center.y-head_radius*0.02, head_center.z-head_height*0.66)],
        [head_radius*0.20, head_radius*0.18, head_radius*0.13, head_radius*0.035],
        hair_mat, sides=12)
    hair_objects.append(lock)

for side in (-1, 1):
    for strand in range(3):
        x = side * head_radius * (0.48 + 0.16 * strand)
        z0 = head_center.z + head_height * (0.36 - 0.08 * strand)
        tube = tube_mesh(f"VD_Hair_Lock_{side}_{strand}",
            [(x*0.72, head_center.y-head_radius*0.60, z0),
             (x*1.08, head_center.y-head_radius*0.25, z0+head_radius*0.24),
             (x*1.12, head_center.y+head_radius*0.20, z0+head_radius*0.06),
             (x*0.90, head_center.y+head_radius*0.55, z0-head_radius*0.45)],
            [head_radius*0.18, head_radius*0.16, head_radius*0.12, head_radius*0.035], hair_mat)
        hair_objects.append(tube)
# Frangia: tre ciocche morbide che incorniciano la fronte senza coprire gli occhi.
for i, side in enumerate((-1, 0, 1)):
    x = side * head_radius * 0.42
    hair_objects.append(tube_mesh(f"VD_Hair_Fringe_{i}",
        [(x*1.2, head_center.y-head_radius*0.88, head_center.z+head_height*0.30),
         (x*0.9, head_center.y-head_radius*1.02, head_center.z+head_height*0.16),
         (x*0.55, head_center.y-head_radius*0.98, head_center.z+head_height*0.03)],
        [head_radius*0.19, head_radius*0.14, head_radius*0.025], hair_mat))

# Capi aderenti ricavati dalla superficie anatomica MPFB2.
# Questo evita i gusci ellittici rigidi che non seguono il busto e i fianchi.
def body_surface_garment(name, face_filter, garment_material, offset=0.006):
    src = human.data
    selected = [poly for poly in src.polygons if face_filter(poly)]
    used = sorted({idx for poly in selected for idx in poly.vertices})
    remap = {old: new for new, old in enumerate(used)}
    verts = []
    for idx in used:
        v = src.vertices[idx]
        verts.append(tuple(v.co + v.normal * offset))
    faces = [tuple(remap[idx] for idx in poly.vertices) for poly in selected]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(garment_material)
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.parent = rig
    # Copia i pesi anatomici originali per seguire correttamente il rig.
    group_map = {g.index: ob.vertex_groups.new(name=g.name) for g in human.vertex_groups}
    for new_idx, old_idx in enumerate(used):
        for weight in src.vertices[old_idx].groups:
            if weight.group in group_map and weight.weight > 0.0001:
                group_map[weight.group].add([new_idx], weight.weight, "REPLACE")
    arm = ob.modifiers.new("VD_Armature", "ARMATURE")
    arm.object = rig
    smooth = ob.modifiers.new("VD_Garment_Smooth", "SUBSURF")
    smooth.levels = 1
    smooth.render_levels = 1
    solid = ob.modifiers.new("VD_Garment_Thickness", "SOLIDIFY")
    solid.thickness = 0.004
    solid.offset = -0.15
    solid.use_rim = True
    return ob

def body_is_torso(poly):
    center = poly.center
    if not (jersey_bottom <= center.z <= jersey_top and abs(center.x) < 0.25):
        return False
    return not any(dom[idx].startswith(ARM) for idx in poly.vertices)

neck_z = rig.data.bones["neck_01"].head_local.z
jersey_bottom = neck_z - 0.34
jersey_top = neck_z - 0.035
jersey = body_surface_garment("VD_Jersey_Fitted", body_is_torso, human.data.materials[1])
jersey_objects = [jersey]

# Shorts: una superficie continua sagomata su bacino e parte alta delle cosce.
pelvis = "pelvis" if "pelvis" in rig.data.bones else "spine_01"
hip_z = rig.data.bones[pelvis].head_local.z
def body_is_shorts(poly):
    center = poly.center
    return hip_z - 0.145 <= center.z <= hip_z + 0.035 and abs(center.x) < 0.235
shorts = body_surface_garment("VD_Shorts_Fitted", body_is_shorts, short_mat, offset=0.007)
short_objects = [shorts]

# Scarpe da pallavolo: tomaia più compatta, suola distinta e lacci visibili.
shoe_objects = []
for side in (-1, 1):
    foot = rig.data.bones["foot_l" if side < 0 else "foot_r"]
    center = (foot.head_local + foot.tail_local) * 0.5
    shoe_center = Vector((center.x, center.y - 0.025, max(0.052, center.z + 0.010)))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, location=shoe_center)
    shoe = bpy.context.object
    shoe.name = f"VD_Volley_Shoe_Upper_{side}"
    shoe.scale = (0.035, 0.078, 0.025)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    shoe.data.materials.append(shoe_mat)
    for p in shoe.data.polygons: p.use_smooth = True
    shoe.vertex_groups.new(name=foot.name).add(list(range(len(shoe.data.vertices))), 1.0, "REPLACE")
    shoe_objects.append(shoe)

    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=12,
        location=(shoe_center.x, shoe_center.y, shoe_center.z - 0.020))
    sole = bpy.context.object
    sole.name = f"VD_Volley_Shoe_Sole_{side}"
    sole.scale = (0.036, 0.080, 0.008)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    sole.data.materials.append(sole_mat)
    for p in sole.data.polygons: p.use_smooth = True
    sole.vertex_groups.new(name=foot.name).add(list(range(len(sole.data.vertices))), 1.0, "REPLACE")
    shoe_objects.append(sole)

    # Tre lacci trasversali, aderenti alla tomaia e pesati sul piede.
    for lace_i in range(3):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(
            shoe_center.x, shoe_center.y - 0.026 + lace_i * 0.017, shoe_center.z + 0.030))
        lace = bpy.context.object
        lace.name = f"VD_Volley_Shoe_Lace_{side}_{lace_i}"
        lace.scale = (0.026, 0.005, 0.0035)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        lace.data.materials.append(lace_mat)
        lace.vertex_groups.new(name=foot.name).add(list(range(len(lace.data.vertices))), 1.0, "REPLACE")
        shoe_objects.append(lace)

# Mantieni gli accessori come mesh indipendenti e skinnate.
# Il join precedente eliminava alcuni slot materiale nel GLB esportato:
# l'export separato conserva capelli, kit e scarpe e rende verificabili i pesi.
accessory_objects = hair_objects + jersey_objects + short_objects + shoe_objects
bone_names = {b.name for b in rig.data.bones}
for ob in accessory_objects:
    groups = {g.name for g in ob.vertex_groups}
    assert groups & bone_names, f"{ob.name}: nessun vertex group compatibile col rig"
    arm = ob.modifiers.new(name="VD_Armature", type="ARMATURE")
    arm.object = rig
    ob.parent = rig
    ob.matrix_parent_inverse = rig.matrix_world.inverted()

human.data.update()


# ---------- 6. misure ----------
points = world_points(human) + [p for ob in accessory_objects for p in world_points(ob)]
lo, hi = bbox(points)
size = hi - lo
human.data.calc_loop_triangles()
tris = len(human.data.loop_triangles)
foot_dir = rig.data.bones["ball_l"].tail_local - rig.data.bones["foot_l"].head_local
print(f"\nMISURE altezza={size.z:.3f}m larghezza={size.x:.3f}m profondita={size.y:.3f}m zmin={lo.z:.4f}")
print(f"MISURE triangoli={tris} ossa={len(bones)} direzione_piede={fmt(foot_dir)}")
assert 1.77 <= size.z <= 1.83, "altezza fuori scala"
assert size.z > size.x > size.y, "orientamento inatteso (atteso Z alto, X largo, Y profondo)"
assert abs(lo.z) < 0.005, "piedi non a terra"
assert foot_dir.y < 0, "il personaggio non guarda verso -Y"
assert 20000 <= tris <= 45000, "budget triangoli"

# ---------- 7. render ----------
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 32
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "Standard"
world = bpy.data.worlds.new("VD_World")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.37, 0.42, 1)
for loc, energy in (((-2.5, -3.5, 3.0), 130), ((3.5, -2.0, 1.8), 55), ((1.0, 3.5, 3.0), 120)):
    light = bpy.data.lights.new("VD_Light", "AREA")
    light.energy, light.size = energy, 2.0
    o = bpy.data.objects.new("VD_Light", light)
    scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.0)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
camera = bpy.data.cameras.new("VD_Camera")
camera.type = "ORTHO"
cam = bpy.data.objects.new("VD_Camera", camera)
scene.collection.objects.link(cam)
scene.camera = cam


def ascii_silhouette(alpha, cols=44):
    h, w = alpha.shape
    rows = int(cols * h / w / 2)
    for r in range(rows):
        line = ""
        for c in range(cols):
            cell = alpha[r * h // rows:(r + 1) * h // rows, c * w // cols:(c + 1) * w // cols]
            cover = (cell > 0.5).mean()
            line += "#" if cover > 0.6 else "+" if cover > 0.15 else "."
        print("SIL " + line)


def shot(name, angle_deg, res, focus=None, scale=None):
    a = math.radians(angle_deg)
    right = Vector((math.cos(a), math.sin(a), 0))
    away = Vector((math.sin(a), -math.cos(a), 0))
    scene.render.resolution_x, scene.render.resolution_y = res
    if focus is None:
        u = [p.dot(right) for p in points]
        mid_u = (min(u) + max(u)) / 2
        focus = right * mid_u + Vector((0, 0, (lo.z + hi.z) / 2))
        scale = max(size.z * 1.10, (max(u) - min(u)) * 1.10 * res[1] / res[0])
    camera.ortho_scale = scale
    cam.location = focus + away * 6
    cam.rotation_euler = (math.pi / 2, 0, a)
    bpy.context.view_layer.update()
    ndc = [world_to_camera_view(scene, cam, p) for p in points]
    xs, ys = [v.x for v in ndc], [v.y for v in ndc]
    print(f"\nCAMERA {name} loc={fmt(cam.location)} ortho_scale={scale:.3f} "
          f"ndc_x=({min(xs):.3f},{max(xs):.3f}) ndc_y=({min(ys):.3f},{max(ys):.3f})")
    path = os.path.join(OUT, f"mpfb_candidate_{name}.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

    img = bpy.data.images.load(path)
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    alpha = px[::-1, :, 3]
    solid = alpha > 0.5
    assert solid.any(), f"render vuoto: {name}"
    rr, cc = np.where(solid)
    lum = px[::-1, :, :3][solid].mean()
    print(f"PIXEL {name} copertura={solid.mean():.3f} righe={rr.min()}-{rr.max()}/{h} "
          f"colonne={cc.min()}-{cc.max()}/{w} luminanza={lum:.3f}")
    if not name.startswith("face"):
        assert min(xs) > 0 and max(xs) < 1 and min(ys) > 0 and max(ys) < 1, "modello tagliato"
        assert rr.min() > 0 and rr.max() < h - 1 and cc.min() > 0 and cc.max() < w - 1, "silhouette al bordo"
        assert (rr.max() - rr.min()) / h > 0.80 and solid.mean() > 0.06, "figura troppo piccola"
        assert 0.05 < lum < 0.85, "esposizione non leggibile"
    ascii_silhouette(alpha)
    bg = np.array((0.23, 0.25, 0.29), dtype=np.float32)
    px[:, :, :3] = px[:, :, :3] * px[:, :, 3:] + bg * (1 - px[:, :, 3:])
    px[:, :, 3] = 1
    img.pixels = px.ravel().tolist()
    img.filepath_raw = path
    img.save()
    bpy.data.images.remove(img)


shot("front", 0, (900, 1200))
shot("threequarter", 35, (900, 1200))
shot("side", 90, (900, 1200))
eye_mid = (eye_centres[0][0] + eye_centres[1][0]) / 2
shot("back", 180, (900, 1200))
shot("face", 0, (900, 900), focus=Vector((0, eye_mid.y, eye_mid.z - 0.025)), scale=0.30)
shot("face_threequarter", 25, (900, 900), focus=Vector((0, eye_mid.y, eye_mid.z - 0.025)), scale=0.30)

# ---------- 8. export e verifica ----------
bpy.ops.object.select_all(action="DESELECT")
for ob in [human, rig] + accessory_objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active = rig
glb = os.path.join(OUT, "mpfb_candidate.glb")
bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", use_selection=True, export_yup=True,
                          export_skins=True, export_animations=False)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "mpfb_candidate.blend"))

with open(glb, "rb") as f:
    f.seek(12)
    length, _ = struct.unpack("<II", f.read(8))
    doc = json.loads(f.read(length))
acc = [doc["accessors"][p["attributes"]["POSITION"]] for m in doc["meshes"] for p in m["primitives"]]
glo = [min(a["min"][i] for a in acc) for i in range(3)]
ghi = [max(a["max"][i] for a in acc) for i in range(3)]
print(f"\nGLB bytes={os.path.getsize(glb)} mesh={len(doc['meshes'])} skins={len(doc.get('skins', []))} "
      f"materiali={len(doc['materials'])} min_YUp={fmt(glo)} max_YUp={fmt(ghi)}")
assert abs((ghi[1] - glo[1]) - size.z) < 0.01 and doc.get("skins"), "GLB incoerente (asse Y o skin)"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
diag("4 reimport GLB in scena pulita")
rig2 = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
mesh2 = [o for o in bpy.context.scene.objects
              if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
assert mesh2, "nessuna mesh skinnata nel GLB reimportato"
lo2, hi2 = bbox([p for ob in mesh2 for p in world_points(ob)])
print(f"REIMPORT dimensioni={fmt(hi2 - lo2)} ossa={len(rig2.data.bones)}")
assert abs((hi2 - lo2).z - size.z) < 0.01 and len(rig2.data.bones) == len(bones), "reimport incoerente"
print("MPFB_CANDIDATE_BUILD_OK")
