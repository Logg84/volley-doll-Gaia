"""VolleyDolls - Hero #7 — iterazione approvata VolleyDolls. Candidato isolato, non sostituisce il modello in produzione.

blender -b --python-exit-code 1 --python character-studio/blender/build_hero7.py
Richiede l'estensione MPFB2 installata in user_default. Unita: metri, Z up, fronte -Y.
"""
import bpy, bmesh, importlib, json, math, os, struct
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
from bpy_extras.object_utils import world_to_camera_view

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "output_hero7"))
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
    muscle=0.82, weight=0.43, height=0.62, proportions=0.78, cupsize=0.40, firmness=0.60,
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
         ("r-eye-corner2-up", 0.3), ("mouth-upperlip-volume-incr", 0.02), ("mouth-lowerlip-volume-incr", 0.03),
         ("mouth-angles-up", 1.0), ("l-ear-wing-decr", 0.8), ("r-ear-wing-decr", 0.8),
         ("l-ear-scale-decr", 0.4), ("r-ear-scale-decr", 0.4), ("nose-point-width-decr", 0.3), ("neck-scale-horiz-decr", 0.3),
         ("chin-prominent-decr", 0.1))
# ritocchi facoltativi del viso (giro 2): se un target manca nella build, si salta e lo si stampa
FACE_TOUCH = (("l-eye-bag-decr", 0.9), ("r-eye-bag-decr", 0.9),
              ("l-cheek-volume-incr", 0.35), ("r-cheek-volume-incr", 0.35),
              ("l-cheek-bones-incr", 0.30), ("r-cheek-bones-incr", 0.30),
              ("mouth-scale-depth-decr", 0.60), ("mouth-philtrum-volume-decr", 0.40),
              ("mouth-trans-backward", 0.30), ("mouth-cupidsbow-incr", 0.30))


def optional_delta(name):
    try:
        return delta(name)
    except AssertionError:
        return None


_dir = os.path.dirname(TargetService.target_full_path("mouth-angles-up"))
print("OPZ-ELENCO", _dir, sorted(f.replace(".target.gz", "") for f in os.listdir(_dir)))
touch = np.zeros_like(BASE)
for n, w_ in FACE_TOUCH:
    d_ = optional_delta(n)
    print("OPZ", n, "applicato" if d_ is not None else "NON TROVATO")
    if d_ is not None:
        touch += w_ * d_
STYLED = BASE + sum(w * delta(n) for n, w in STYLE) + touch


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
    gain = 0.36 * (1 - smooth01((np.linalg.norm(off, axis=1) - 0.34 * D_fit) / (0.46 * D_fit)))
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
          material("VD_Pupil", (0.004, 0.003, 0.002), 0.1), material("VD_Glint", (1.0, 1.0, 1.0), 0.05),
          material("VD_Freckle", (0.33, 0.15, 0.08), 0.5)):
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
lip_col = np.array((0.50, 0.17, 0.13))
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


def strip(name, pts, widths, lift, slot, rows=4):
    verts = []
    for (x, z), width in zip(pts, widths):
        verts += [on_face(x, z + width * (r / rows - 0.5), lift) for r in range(rows + 1)]
    k = rows + 1
    faces = [(k * i + r, k * (i + 1) + r, k * (i + 1) + r + 1, k * i + r + 1)
             for i in range(len(pts) - 1) for r in range(rows)]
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
    brow = curve((cx - side * 0.34 * D, cz + 0.27 * D), (cx + side * 0.10 * D, cz + 0.39 * D),
                 (cx + side * 0.44 * D, cz + 0.31 * D), 20)
    strip("VD_brow", brow, [0.095 * D * (1 - 0.72 * i / 19) for i in range(20)], 0.0016, 4)

# lentiggini: piccoli dischi su guance e naso, in unita D dall'occhio (u verso il naso, v verso il basso).
# Nel GLB sono una mesh a parte: il gioco la tiene solo se il Camerino le attiva.
FRECKLES = ((-0.45, -0.45, 1.0), (-0.25, -0.40, 0.8), (-0.05, -0.38, 1.0), (0.15, -0.42, 0.8), (-0.35, -0.62, 0.9),
            (-0.15, -0.58, 1.0), (0.05, -0.60, 0.8), (0.22, -0.55, 0.9), (-0.55, -0.58, 0.8), (-0.62, -0.42, 0.7),
            (0.36, -0.40, 0.8), (0.43, -0.30, 0.7), (0.47, -0.44, 0.7), (-0.28, -0.76, 0.7))
for centre, radius in eye_centres:
    side = 1 if centre.x > 0 else -1
    for u, v, k in FRECKLES:
        disc("VD_freckle", centre.x - side * u * D, centre.z + v * D, 0.026 * D * k, 0.0008, 8, 8)

ca, cb, up = pt["vd_corner_a"], pt["vd_corner_b"], pt["vd_lid_up"]
inner, outer = sorted((ca, cb), key=lambda p: abs(p.x))
for side in (-1, 1):
    lash = curve((side * abs(inner.x), inner.z), (side * abs(up.x), up.z),
                 (side * (abs(outer.x) + 0.04 * D), outer.z + 0.025 * D), 20)
    strip("VD_lash", lash, [D * (0.022 + 0.050 * i / 19) for i in range(20)], 0.0018, 4, 2)

# Occhi, sopracciglia e ciglia restano mesh a se nel GLB (non si fondono piu nel corpo):
# il gioco puo colorarle, nasconderle o scalarle senza toccare la pelle. Le mesh della
# stessa famiglia si uniscono tra loro; il peso e il solo osso della testa, come prima.
# I gruppi si calcolano PRIMA di unire: dopo il join gli oggetti assorbiti non esistono piu.
FACE_PARTS = (("VD_Eyes", ("VD_iris", "VD_pupil", "VD_glint")),
              ("VD_Brows", ("VD_brow",)),
              ("VD_Lashes", ("VD_lash",)),
              ("VD_Freckles", ("VD_freckle",)))
face_groups = [(name, [o for o in decor if o.name.startswith(prefixes)]) for name, prefixes in FACE_PARTS]
assert sum(len(parts) for _, parts in face_groups) == len(decor), "mesh del viso non assegnate a una famiglia"
face_parts = []
for name, parts in face_groups:
    assert parts, f"nessuna mesh per {name}"
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    parts[0].name = name
    parts[0].data.name = name
    face_parts.append(parts[0])
is_eye = None


# ---------- 5c. divisa, ginocchiere, calze, scarpe e capelli ----------
# Tutti i capi sono ricavati dalla superficie anatomica (bordi netti con bisect),
# senza modificatori: cio che si vede nel render e cio che finisce nel GLB.
def head_of(name):
    return rig.data.bones[name].head_local.copy()


def tail_of(name):
    return rig.data.bones[name].tail_local.copy()


skin_faces = [list(p.vertices) for p in human.data.polygons if p.material_index == 0]
skin_tree = BVHTree.FromPolygons([v.co.copy() for v in human.data.vertices], skin_faces)
group_names = [g.name for g in human.vertex_groups]


def source_bm():
    """Copia bmesh della sola pelle, con i pesi originali."""
    bm = bmesh.new()
    bm.from_mesh(human.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != 0], context="FACES")
    bm.normal_update()
    return bm


def bone_of(v, layer):
    d = v[layer]
    return group_names[max(d.keys(), key=lambda k: d[k])] if d else "head"


def cut_plane(bm, co, no, keep=lambda f: True):
    faces = [f for f in bm.faces if keep(f)]
    geom = list({e for f in faces for e in f.edges}) + faces + list({v for f in faces for v in f.verts})
    bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=Vector(no).normalized(), dist=1e-5)


def drop(bm, predicate):
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if predicate(f)], context="FACES")
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")


def inflate(bm, offset, smooth_iter=0, floor_=0.8):
    """Allontana il capo dalla pelle; la lisciatura nasconde l'anatomia sottostante."""
    bm.normal_update()
    normals = {v: v.normal.copy() for v in bm.verts}
    for v in bm.verts:
        v.co += normals[v] * offset
    # i vertici sui bordi e sulle cuciture tra colori restano sul taglio netto
    inner = [v for v in bm.verts if not v.is_boundary and len({f.material_index for f in v.link_faces}) == 1]
    for _ in range(smooth_iter):
        bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    for v in inner:
        hit, n, _, _ = skin_tree.find_nearest(v.co)
        if (v.co - hit).dot(n) < offset * floor_:
            v.co = hit + n * offset * floor_
    bm.normal_update()


def make_object(name, bm, materials, weights_from=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    old = [p.material_index for p in me.polygons]
    me.materials.clear()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for n in group_names:
        ob.vertex_groups.new(name=n)
    for m in materials:
        me.materials.append(m)
    for p, i in zip(me.polygons, old):
        p.material_index = i
        p.use_smooth = True
    return ob


neck = head_of("neck_01")
hip_z = head_of("thigh_l").z
knee_z = head_of("calf_l").z
ankle_z = head_of("foot_l").z
arm_axis = {}
for s in ("l", "r"):
    a, b = head_of("upperarm_" + s), tail_of("upperarm_" + s)
    arm_axis[s] = (a, (b - a).normalized(), (b - a).length)
print("QUOTE collo", round(neck.z, 3), "anca", round(hip_z, 3), "ginocchio", round(knee_z, 3), "caviglia", round(ankle_z, 3))

jersey_mat = material("VD_Jersey", (0.014, 0.032, 0.105), 0.65)
short_mat = material("VD_Shorts", (0.008, 0.017, 0.055), 0.65)
azure_mat = material("VD_Azure", (0.09, 0.40, 0.80), 0.55)
coral_mat = material("VD_Coral", (0.86, 0.13, 0.09), 0.55)
white_mat = material("VD_White", (0.80, 0.80, 0.78), 0.6)
pad_mat = material("VD_Pad", (0.012, 0.022, 0.075), 0.8)
sock_mat = material("VD_Sock", (0.80, 0.80, 0.78), 0.7)
waist_mat = material("VD_Waist", (0.012, 0.022, 0.075), 0.7)
shoe_white = material("VD_ShoeWhite", (0.80, 0.80, 0.78), 0.5)
shoe_mat = material("VD_ShoeAccent", (0.09, 0.40, 0.80), 0.5)
shoe_sole = material("VD_ShoeSole", (0.86, 0.13, 0.09), 0.6)
shoe_dark = material("VD_ShoeDark", (0.012, 0.022, 0.075), 0.7)
tie_mat = material("VD_Tie", (0.86, 0.13, 0.09), 0.6)

# ----- maglia -----
waist_z = hip_z + 0.075
jersey_hem = waist_z - 0.035
collar_front, collar_back = neck.z - 0.045, neck.z + 0.008
ys = [v.co.y for v in human.data.vertices if abs(v.co.x) < 0.02 and abs(v.co.z - neck.z) < 0.02]
y_f, y_b = min(ys), max(ys)
collar_co = Vector((0, y_f, collar_front))
collar_no = Vector((0, -(collar_back - collar_front), y_b - y_f)).normalized()
bm = source_bm()
dl = bm.verts.layers.deform.verify()
cut_plane(bm, (0, 0, jersey_hem), (0, 0, 1))
sleeve_t = 0.36
for s, (a, d, L) in arm_axis.items():
    sx = 1 if a.x > 0 else -1
    zone = lambda f, sx=sx: f.calc_center_median().x * sx > 0.12 and f.calc_center_median().z > hip_z + 0.2
    cut_plane(bm, a + d * L * sleeve_t, d, zone)
    cut_plane(bm, a + d * L * (sleeve_t - 0.09), d, zone)
near_neck = lambda f: abs(f.calc_center_median().x) < 0.19 and f.calc_center_median().z > neck.z - 0.13
cut_plane(bm, collar_co, collar_no, near_neck)
cut_plane(bm, collar_co - collar_no * 0.016, collar_no, near_neck)
_band = [v.co.y for v in human.data.vertices if abs(v.co.z - hip_z - 0.2) < 0.02 and abs(v.co.x) < 0.2]
y_side = (min(_band) + max(_band)) / 2
for dy in (-0.022, 0.022):
    cut_plane(bm, (0, y_side + dy, 0), (0, 1, 0), lambda f: abs(f.calc_center_median().x) > 0.07)
bm.normal_update()


def arm_t(c):
    a, d, L = arm_axis["l"] if (c.x > 0) == (arm_axis["l"][0].x > 0) else arm_axis["r"]
    return (c - a).dot(d) / L


def not_jersey(f):
    c = f.calc_center_median()
    if c.z < jersey_hem or (abs(c.x) < 0.19 and (c - collar_co).dot(collar_no) > 0) or c.z > neck.z + 0.04:
        return True
    bone = max((bone_of(v, dl) for v in f.verts), key=lambda n: n.startswith(("lowerarm", "hand")))
    if bone.startswith(("lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky", "head", "thigh_twist")):
        return True
    return any(bone_of(v, dl).startswith(("upperarm", "lowerarm")) for v in f.verts) and arm_t(c) > sleeve_t


drop(bm, not_jersey)
for f in bm.faces:
    c = f.calc_center_median()
    idx = 0
    if abs(c.x) > 0.16 and c.z > neck.z - 0.2 and arm_t(c) > sleeve_t - 0.09:
        idx = 1
    elif abs(c.x) < 0.19 and c.z > neck.z - 0.13 and (c - collar_co).dot(collar_no) > -0.016:
        idx = 2
    elif abs(c.x) > 0.07 and c.z < neck.z - 0.17 and abs(c.y - y_side) < 0.022 and abs(f.normal.x) > 0.6:
        idx = 1
    f.material_index = idx
# scollo: i vertici del bordo seguono la media dei vicini sul bordo (niente dentellatura)
neck_edge = [v for v in bm.verts if v.is_boundary and abs(v.co.x) < 0.2 and v.co.z > neck.z - 0.2]
for _ in range(12):
    new_pos = {}
    for v in neck_edge:
        nb = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
        if len(nb) == 2:
            new_pos[v] = (nb[0].co + nb[1].co) / 2
    for v, p_ in new_pos.items():
        v.co = v.co.lerp(p_, 0.5)
bm.normal_update()
inflate(bm, 0.011, smooth_iter=40, floor_=0.3)
# coppa sportiva: il davanti del busto e disteso, senza rilievi anatomici
chest = [v for v in bm.verts if neck.z - 0.32 < v.co.z < neck.z - 0.10 and abs(v.co.x) < 0.16
         and v.co.y < y_side and not v.is_boundary]
for _ in range(60):
    bmesh.ops.smooth_vert(bm, verts=chest, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
for v in chest:
    hit, n, _, _ = skin_tree.find_nearest(v.co)
    if (v.co - hit).dot(n) < 0.003:
        v.co = hit + n * 0.003
bm.normal_update()
jersey = make_object("VD_Jersey", bm, [jersey_mat, azure_mat, coral_mat])

# ----- pantaloncini -----
short_hem = hip_z - 0.13
bm = source_bm()
dl = bm.verts.layers.deform.verify()
cut_plane(bm, (0, 0, waist_z), (0, 0, 1))
cut_plane(bm, (0, 0, waist_z - 0.022), (0, 0, 1))
cut_plane(bm, (0, 0, short_hem), (0, 0, 1))
_band = [v.co.y for v in human.data.vertices if abs(v.co.z - hip_z + 0.06) < 0.02 and abs(v.co.x) < 0.3]
y_leg = (min(_band) + max(_band)) / 2
for dy in (-0.018, 0.018):
    cut_plane(bm, (0, y_leg + dy, 0), (0, 1, 0))


def not_shorts(f):
    c = f.calc_center_median()
    if not short_hem < c.z < waist_z:
        return True
    return any(bone_of(v, dl).startswith(("lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky", "upperarm"))
               for v in f.verts)


drop(bm, not_shorts)
bm.normal_update()
for f in bm.faces:
    c = f.calc_center_median()
    side_stripe = abs(c.y - y_leg) < 0.018 and abs(f.normal.x) > 0.7 and f.normal.x * c.x > 0 and abs(c.x) > 0.09
    f.material_index = 2 if side_stripe else (1 if c.z > waist_z - 0.022 else 0)
inflate(bm, 0.005, smooth_iter=4)
shorts = make_object("VD_Shorts", bm, [short_mat, waist_mat, azure_mat])


def leg_band(name, z0, z1, offset, mats, stripes=(), smooth_iter=2):
    bm = source_bm()
    dl = bm.verts.layers.deform.verify()
    for z in (z0, z1) + tuple(x for s in stripes for x in s[:2]):
        cut_plane(bm, (0, 0, z), (0, 0, 1))
    drop(bm, lambda f: not (z0 < f.calc_center_median().z < z1 and abs(f.calc_center_median().x) < 0.35
                            and bone_of(f.verts[0], dl).startswith(("thigh", "calf", "foot"))))
    for f in bm.faces:
        z = f.calc_center_median().z
        f.material_index = next((i for a, b, i in stripes if a < z < b), 0)
    inflate(bm, offset, smooth_iter)
    return make_object(name, bm, mats)


sock_top = ankle_z + (knee_z - ankle_z) * 0.52
socks = leg_band("VD_Socks", 0.075, sock_top, 0.004, [sock_mat, azure_mat, coral_mat],
                 ((sock_top - 0.028, sock_top - 0.016, 1), (sock_top - 0.050, sock_top - 0.040, 2)), 0)
pads = leg_band("VD_KneePads", knee_z - 0.062, knee_z + 0.068, 0.011, [pad_mat, azure_mat],
                ((knee_z - 0.062, knee_z - 0.048, 1), (knee_z + 0.054, knee_z + 0.068, 1)), 3)


def forearm_sleeve(side):
    bm = source_bm()
    dl = bm.verts.layers.deform.verify()
    a_, b_ = head_of("lowerarm_" + side), tail_of("lowerarm_" + side)
    d_ = (b_ - a_).normalized()
    L_ = (b_ - a_).length
    t0, t1 = 0.30, 0.88
    zone = lambda f: bone_of(f.verts[0], dl).startswith("lowerarm")
    for t in (t0, t1, t0 + 0.07):
        cut_plane(bm, a_ + d_ * L_ * t, d_, zone)

    def outside(f):
        c = f.calc_center_median()
        t = (c - a_).dot(d_) / L_
        return not (t0 < t < t1 and bone_of(f.verts[0], dl).startswith("lowerarm"))
    drop(bm, outside)
    for f in bm.faces:
        t = (f.calc_center_median() - a_).dot(d_) / L_
        f.material_index = 1 if t < t0 + 0.07 else 0
    inflate(bm, 0.006, 2)
    return make_object("VD_Sleeve_" + side.upper(), bm, [sock_mat, azure_mat])


sleeves = [forearm_sleeve("l"), forearm_sleeve("r")]
garments = [jersey, shorts, socks, pads] + sleeves


# ----- numero di maglia -----
def seven_texture(n=128):
    yy, xx = np.mgrid[0:n, 0:n] / (n - 1)  # riga 0 = basso dell'immagine
    def stroke(a, b, w):
        a, b = np.array(a), np.array(b)
        d = b - a
        t = np.clip(((xx - a[0]) * d[0] + (yy - a[1]) * d[1]) / d.dot(d), 0, 1)
        return np.hypot(xx - a[0] - t * d[0], yy - a[1] - t * d[1]) < w
    ink = stroke((0.26, 0.86), (0.76, 0.86), 0.085) | stroke((0.76, 0.86), (0.42, 0.12), 0.085)
    px = np.zeros((n, n, 4), np.float32)
    px[ink] = (1, 1, 1, 1)
    img = bpy.data.images.new("VD_NumberTex", n, n, alpha=True)
    img.pixels = px.ravel()
    img.pack()
    return img


number_mat = material("VD_Number", (1, 1, 1), 0.6)
tex = number_mat.node_tree.nodes.new("ShaderNodeTexImage")
tex.image = seven_texture()
bsdf = number_mat.node_tree.nodes["Principled BSDF"]
number_mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
number_mat.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
number_mat.blend_method = "CLIP"


def number(name, y_from, direction, z, size, lift):
    tree = BVHTree.FromPolygons([v.co.copy() for v in jersey.data.vertices],
                                [list(p.vertices) for p in jersey.data.polygons])
    N = 8
    verts, uvs, faces = [], [], []
    for r in range(N + 1):
        for c in range(N + 1):
            u, v = c / N, r / N
            x, zz = (u - 0.5) * size * direction, z + (v - 0.5) * size  # leggibile da fuori
            hit = tree.ray_cast(Vector((x, y_from, zz)), Vector((0, direction, 0)))[0]
            assert hit is not None, "numero fuori dalla maglia"
            verts.append((x, hit.y - direction * lift, zz))
            uvs.append((u, v))
    for r in range(N):
        for c in range(N):
            a = r * (N + 1) + c
            faces.append((a, a + 1, a + N + 2, a + N + 1))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    layer = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        for li in poly.loop_indices:
            layer.data[li].uv = uvs[me.loops[li].vertex_index]
        poly.use_smooth = True
    me.materials.append(number_mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for n in group_names:
        ob.vertex_groups.new(name=n)
    return ob


chest_z = neck.z - 0.19
numbers = [number("VD_Number_Front", -1.0, 1, chest_z - 0.035, 0.12, 0.005),
           number("VD_Number_Back", 1.0, -1, chest_z - 0.065, 0.17, 0.005)]


def transfer_weights(ob, source):
    """Pesi copiati dal vertice piu vicino della sorgente."""
    kd = KDTree(len(source.data.vertices))
    for v in source.data.vertices:
        kd.insert(v.co, v.index)
    kd.balance()
    for v in ob.data.vertices:
        for g in source.data.vertices[kd.find(v.co)[1]].groups:
            ob.vertex_groups[group_names[g.group]].add([v.index], g.weight, "REPLACE")


for ob in numbers:
    transfer_weights(ob, jersey)


# ----- scarpe -----
def mesh_from(name, verts, faces, slots, mats, weights):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    for m in mats:
        me.materials.append(m)
    for p, s in zip(me.polygons, slots):
        p.material_index = s
        p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    for i, w in enumerate(weights):
        for bone, value in w.items():
            g = ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)
            g.add([i], value, "REPLACE")
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    return ob


def make_shoe(s):
    ankle = head_of("foot_" + s)
    ball = head_of("ball_" + s)
    side = 1 if ankle.x > 0 else -1
    pts = np.array([v.co[:] for v in human.data.vertices if v.co.z < 0.085 and v.co.x * side > 0])
    y_toe, y_heel = pts[:, 1].min() - 0.012, pts[:, 1].max() + 0.012
    N, M = 26, 24
    stations = []
    for i in range(N):
        t = i / (N - 1)
        y = y_toe + (y_heel - y_toe) * t
        near = pts[np.abs(pts[:, 1] - np.clip(y, y_toe + 0.018, y_heel - 0.018)) < 0.014]
        x0, x1 = near[:, 0].min(), near[:, 0].max()
        stations.append([y, (x0 + x1) / 2, (x1 - x0) / 2 + 0.008, near[:, 2].max() + 0.012])
    st = np.array(stations)
    for _ in range(3):
        st[1:-1, 1:] = (st[:-2, 1:] + 2 * st[1:-1, 1:] + st[2:, 1:]) / 4
    round_end = np.sin(np.linspace(0, math.pi, N)) * 0.0 + np.minimum(1, np.minimum(
        np.sqrt(np.linspace(0, 1, N) / 0.16 + 0.12), np.sqrt(np.linspace(1, 0, N) / 0.12 + 0.2)))
    top = np.minimum(st[:, 3], 0.108) * np.minimum(1, 0.55 + 0.45 * round_end)
    half = st[:, 2] * round_end
    base = 0.024

    def weight(y):
        k = float(smooth01((ball.y - y + 0.015) / 0.03))  # avampiede -> ball
        return {"foot_" + s: 1 - k, "ball_" + s: k} if 0 < k < 1 else {("ball_" if k >= 1 else "foot_") + s: 1.0}

    mats = [shoe_white, shoe_mat, shoe_sole, shoe_dark]
    verts, weights, faces, slots = [], [], [], []

    def ring(points, y):
        start = len(verts)
        verts.extend(points)
        weights.extend([weight(y)] * len(points))
        return list(range(start, start + len(points)))

    def bridge(rings, slot_fn):
        for i in range(len(rings) - 1):
            for j in range(M):
                faces.append((rings[i][j], rings[i][(j + 1) % M], rings[i + 1][(j + 1) % M], rings[i + 1][j]))
                slots.append(slot_fn(i, j))
        faces.extend([tuple(rings[0][::-1]), tuple(rings[-1])])
        slots.extend([slot_fn(0, 0), slot_fn(len(rings) - 2, 0)])

    # tomaia: sezioni a semi-ellisse schiacciata; j=0 lato +x, M/4 sopra, M/2 lato -x
    rings = []
    for i in range(N):
        y, cx, _, _ = st[i]
        h = top[i] - base
        section_ = []
        for j in range(M):
            a = 2 * math.pi * j / M
            ca, sa = math.cos(a), math.sin(a)
            x = cx + half[i] * math.copysign(abs(ca) ** 0.75, ca)
            z = base + (h * abs(sa) ** 0.7 if sa > 0 else -0.004 * abs(sa))
            section_.append(Vector((x, y, z)))
        rings.append(ring(section_, y))

    def upper_slot(i, j):
        t = i / (N - 2)
        height = math.sin(2 * math.pi * (j + 0.5) / M)
        if 0.25 < t < 0.85 and 0.0 < height < 0.62:
            return 1 if t + height * 0.35 < 0.72 else 2
        if t < 0.14 or t > 0.9:
            return 3
        return 0

    bridge(rings, upper_slot)
    # suola: intersuola bianca e battistrada corallo
    for z0, z1, grow, slot in ((0.0, 0.011, 0.003, 2), (0.0095, 0.028, 0.006, 0)):
        rings = []
        for i in range(N):
            y, cx = st[i][0], st[i][1]
            w = half[i] + grow
            lift = 0.008 * max(0, 1 - i / 6) if z0 == 0 else 0.004 * max(0, 1 - i / 6)
            section_ = []
            for j in range(M):
                a = 2 * math.pi * j / M
                ca, sa = math.cos(a), math.sin(a)
                section_.append(Vector((cx + w * math.copysign(abs(ca) ** 0.5, ca), y,
                                        (z0 + z1) / 2 + lift + (z1 - z0) / 2 * math.copysign(abs(sa) ** 0.5, sa))))
            rings.append(ring(section_, y))
        bridge(rings, lambda i, j, slot=slot: slot)
    # lacci incrociati appoggiati sul dorso
    def top_at(y):
        return float(np.interp(y, st[:, 0], top)), float(np.interp(y, st[:, 0], st[:, 1])), float(np.interp(y, st[:, 0], half))

    y_start, step = y_toe + (y_heel - y_toe) * 0.28, (y_heel - y_toe) * 0.085
    for k in range(4):
        for direction in (-1, 1):
            path = []
            for n in range(7):
                u = n / 6 - 0.5
                y = y_start + step * k + direction * u * step * 0.9
                t_, cx, w = top_at(y)
                x = cx + u * 2 * w * 0.55
                z = base + (t_ - base) * max(0, 1 - (abs(u) * 1.1) ** 2.6) ** 0.35 + 0.0025
                path.append(Vector((x, y, z)))
            start = len(verts)
            for p in path:
                for dy, dz in ((-0.0032, 0), (0.0032, 0), (0, 0.0028)):
                    verts.append(p + Vector((0, dy, dz)))
                    weights.append(weight(p.y))
            for n in range(6):
                for j in range(3):
                    a, b = start + 3 * n + j, start + 3 * n + (j + 1) % 3
                    faces.append((a, b, b + 3, a + 3))
                    slots.append(3)
    return mesh_from("VD_Shoe_" + s, verts, faces, slots, mats, weights)


shoes = [make_shoe("l"), make_shoe("r")]

# ----- capelli -----
eye_z = eye_mid_z = (eye_centres[0][0].z + eye_centres[1][0].z) / 2
skull = [v.co for v in human.data.vertices if v.co.z > eye_z and abs(v.co.x) < 0.12]
crown_z = max(v.z for v in skull)
y_front, y_rear = min(v.y for v in skull), max(v.y for v in skull)
H_C = Vector((0, (y_front + y_rear) / 2, eye_z + 0.012))
HAIRLINE = ((0, 0.066), (30, 0.064), (52, 0.046), (68, 0.012), (82, 0.030), (100, 0.012), (120, -0.028),
            (145, -0.052), (180, -0.060))


def hairline(co):
    phi = math.degrees(math.atan2(abs(co.x), -(co.y - H_C.y)))  # 0 = fronte, 180 = nuca
    return eye_z + float(np.interp(phi, *zip(*HAIRLINE)))


def surf(p, lift):
    hit, n, _, _ = skin_tree.find_nearest(p)
    out = (p - hit)
    n = n if n.dot(hit - H_C) > 0 else -n
    return hit + n * lift


TIE = surf(Vector((0, y_rear + 0.02, eye_z + 0.075)), 0.014)
AXIS = (TIE - H_C).normalized()
U = AXIS.orthogonal().normalized()
V = AXIS.cross(U)
hair_mat = material("VD_Hair", (0.095, 0.032, 0.012), 0.48)
hair_dark = material("VD_HairDark", (0.050, 0.016, 0.006), 0.52)
hair_light = material("VD_HairLight", (0.190, 0.072, 0.024), 0.42)

bm = source_bm()
drop(bm, lambda f: f.calc_center_median().z < eye_z - 0.09 or abs(f.calc_center_median().x) > 0.13)
for _ in range(2):
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
drop(bm, lambda f: f.calc_center_median().z < hairline(f.calc_center_median()))
for _ in range(6):
    for v in [v for v in bm.verts if v.is_boundary]:
        v.co = surf(Vector((v.co.x, v.co.y, hairline(v.co))), 0.0)
    bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=0.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.normal_update()
normals = {v: v.normal.copy() for v in bm.verts}
border = [v.co.copy() for v in bm.verts if v.is_boundary]
kd = KDTree(len(border))
for i, p in enumerate(border):
    kd.insert(p, i)
kd.balance()


def groove(co):
    d = co - TIE
    ang = math.atan2(d.dot(V), d.dot(U))
    return math.sin(ang * 17) * 0.6 + math.sin(ang * 7 + 1.3) * 0.4


for v in bm.verts:
    edge = float(smooth01(kd.find(v.co)[2] / 0.035))
    v.co += normals[v] * (0.0025 + 0.012 * edge + 0.0014 * edge * groove(v.co))
for f in bm.faces:
    g = groove(f.calc_center_median())
    f.material_index = 0
bm.normal_update()
cap = make_object("VD_Hair_Cap", bm, [hair_mat, hair_dark, hair_light])


def spline(points, n):
    """Catmull-Rom campionata."""
    p = [points[0] * 2 - points[1]] + list(points) + [points[-1] * 2 - points[-2]]
    out = []
    segs = len(points) - 1
    for i in range(n):
        u = i / (n - 1) * segs
        k = min(int(u), segs - 1)
        t = u - k
        a, b, c, d = p[k:k + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def lock(name, control, width, thick, mat_, n=16, sides=8, root=0.55, tip=0.04):
    """Ciocca rastremata a sezione ellittica, larga in tangenza alla testa."""
    pts = spline(control, n)
    verts, faces = [], []
    for i, p in enumerate(pts):
        t = i / (n - 1)
        tan = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        out = p - H_C
        out = (out - tan * out.dot(tan)).normalized()
        wide = tan.cross(out).normalized()
        k = (root + (1 - root) * math.sin(math.pi * min(t / 0.55, 1) / 2)) * max(tip, 1 - max(0, t - 0.35) / 0.65) ** 0.8
        for j in range(sides):
            a = 2 * math.pi * j / sides
            verts.append(p + wide * (math.cos(a) * width * k) + out * (math.sin(a) * thick * k))
    for i in range(n - 1):
        for j in range(sides):
            a, b = i * sides + j, i * sides + (j + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    faces += [tuple(range(sides - 1, -1, -1)), tuple((n - 1) * sides + j for j in range(sides))]
    return mesh_from(name, verts, faces, [0] * len(faces), [mat_], [{"head": 1.0}] * len(verts))


locks = []
tones = (hair_mat, hair_dark, hair_mat, hair_light)
# coda alta: ciocche a ventaglio dal punto di legatura fino alle scapole
rnd = np.random.default_rng(7)
for i in range(36):
    a = 2 * math.pi * i / 36
    inner = i % 2
    r = 0.55 if inner else 1.0
    off = Vector((math.cos(a) * r, 0, math.sin(a) * r))
    length = 0.90 + rnd.uniform(-0.06, 0.06)
    path = [TIE + off * 0.012,
            TIE + Vector((0, 0.060, 0.028)) + off * 0.030,
            TIE + Vector((0, 0.105, -0.050 * length)) + off * 0.046,
            TIE + Vector((0, 0.090, -0.165 * length)) + off * 0.042,
            TIE + Vector((math.sin(i * 1.7) * 0.02, 0.100, -0.335 * length)) + off * 0.026]
    locks.append(lock(f"VD_Pony_{i}", path, 0.025, 0.012, tones[i % 4], n=28, root=0.62, tip=0.025))
# elastico
bpy.ops.mesh.primitive_torus_add(major_radius=0.027, minor_radius=0.009, major_segments=20, minor_segments=8,
                                 location=TIE + Vector((0, 0.014, 0.006)))
tie = bpy.context.object
tie.name = "VD_Hair_Tie"
tie.rotation_euler = Vector((0, 1, 0.45)).to_track_quat("Z", "Y").to_euler()
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
tie.data.materials.append(tie_mat)
tie.vertex_groups.new(name="head").add(range(len(tie.data.vertices)), 1.0, "REPLACE")
locks.append(tie)


def forehead(x, z, lift):
    return surf(Vector((x, y_front - 0.004, z)), lift)


pony_locks = list(locks)
locks = []
# frangia laterale a strati ordinati: la scriminatura e a sinistra del viso
PART_X = 0.034
for i, (end_x, end_z, mid_z, w) in enumerate(((-0.080, 0.022, 0.070, 0.022), (-0.066, 0.054, 0.082, 0.024),
                                               (-0.040, 0.076, 0.094, 0.022))):
    lift = 0.012 - i * 0.0015
    end_z, mid_z = end_z + 0.008, mid_z + 0.008
    p0 = surf(Vector((PART_X, H_C.y - 0.060 + i * 0.012, crown_z)), 0.008)
    p1 = forehead(0.004 - i * 0.004, eye_z + mid_z, lift + 0.002)
    p2 = forehead(-0.042, eye_z + (mid_z + end_z) / 2 + 0.006, lift)
    p3 = surf(Vector((end_x, y_front + 0.030, eye_z + end_z)), lift - 0.004)
    locks.append(lock(f"VD_Fringe_R{i}", [p0, p1, p2, p3], w * 0.78, 0.0042, tones[(0, 2, 3)[i]], n=20))
for i, (end_x, end_z) in enumerate(((0.078, 0.030), (0.064, 0.066))):
    p0 = surf(Vector((PART_X + 0.006, H_C.y - 0.055 + i * 0.012, crown_z)), 0.008)
    p1 = forehead(PART_X + 0.022, eye_z + 0.092 - i * 0.002, 0.011 - i * 0.0015)
    p2 = surf(Vector((end_x, y_front + 0.030, eye_z + end_z)), 0.011)
    locks.append(lock(f"VD_Fringe_L{i}", [p0, p1, p2], 0.014, 0.004, tones[i * 2], n=18))
# ciocche che incorniciano il volto, davanti alle orecchie fino al mento
fringe_only = locks
locks = list(locks)
for side in (-1, 1):
    for i, (dz, spread) in enumerate(((-0.100, 0.0),)):
        p0 = surf(Vector((side * 0.060, y_front + 0.030, eye_z + 0.075)), 0.012)
        p1 = surf(Vector((side * (0.082 + spread), y_front + 0.035, eye_z + 0.020)), 0.014)
        p2 = surf(Vector((side * (0.078 + spread), y_front + 0.040, eye_z - 0.040)), 0.012 + spread)
        p3 = Vector((p2.x * 0.93, p2.y - 0.012, eye_z + dz))
        locks.append(lock(f"VD_Frame_{side}_{i}", [p0, p1, p2, p3], 0.012, 0.0055, tones[i]))

styles = {"Fringe": locks, "coda-alta": pony_locks}


def behind(x, z, lift):
    """Punto appena dietro a testa e schiena, alla quota z."""
    hit = skin_tree.ray_cast(Vector((x, 1.0, z)), Vector((0, -1, 0)))[0]
    y = hit.y + lift if hit is not None else y_rear + lift
    return Vector((x, y, z))


def curtain(prefix, bottom, count=25, width=0.026):
    """Ciocche che scendono dalla sommita attorno a lati e nuca."""
    out = []
    for i in range(count):
        phi = math.radians(72 + (288 - 72) * i / (count - 1))  # 0 = fronte
        d = Vector((math.sin(phi), -math.cos(phi), 0))
        top = surf(H_C + Vector((d.x * 0.05, d.y * 0.05, 0.16)), 0.012)
        mid = surf(H_C + d * 0.16 + Vector((0, 0, 0.035)), 0.020)
        low = surf(H_C + d * 0.16 + Vector((0, 0, -0.045)), 0.024)
        end_z = eye_z + bottom + 0.012 * math.sin(i * 2.1)
        back = max(0.0, -math.cos(phi))
        end = Vector((low.x * (0.96 if back > 0.5 else 1.02), low.y, end_z))
        path = [top, mid, low]
        if bottom < -0.2:
            z_half = (low.z + end_z) / 2
            half = behind(low.x * 0.9, z_half, 0.030)
            end = behind(low.x * 0.72, end_z, 0.026)
            path += [Vector((half.x, max(half.y, low.y), z_half))]
        path.append(end)
        out.append(lock(f"{prefix}_{i}", path, width, 0.010, (hair_mat, hair_mat, hair_dark, hair_mat)[i % 4], n=18, root=0.7, tip=0.42))
    return out


styles["caschetto"] = curtain("VD_Bob", -0.092)
styles["lungo"] = curtain("VD_Long", -0.34, width=0.030)

styles["doppie-code"] = []
for side in (-1, 1):
    T = surf(H_C + Vector((side * 0.12, 0.05, 0.085)), 0.016)
    for i in range(8):
        a = 2 * math.pi * i / 8
        off = Vector((math.cos(a), math.sin(a), 0))
        path = [T + off * 0.010, T + Vector((side * 0.055, 0.015, 0.005)) + off * 0.024,
                T + Vector((side * 0.085, 0.025, -0.085)) + off * 0.032,
                T + Vector((side * 0.075, 0.035, -0.215)) + off * 0.018]
        styles["doppie-code"].append(lock(f"VD_Twin_{side}_{i}", path, 0.020, 0.011, tones[i % 4], n=16))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=0.022, location=T)
    ball_ = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    ball_.data.materials.append(tie_mat)
    ball_.vertex_groups.new(name="head").add(range(len(ball_.data.vertices)), 1.0, "REPLACE")
    styles["doppie-code"].append(ball_)


def blob(name, centre, radius, mat_, deform=None, segments=20, rings=14):
    verts, faces = [], []
    for r in range(rings + 1):
        th = math.pi * r / rings
        for k in range(segments):
            ph = 2 * math.pi * k / segments
            d = Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)))
            rr = deform(d) if deform else 1.0
            verts.append(centre + Vector((d.x * radius[0], d.y * radius[1], d.z * radius[2])) * rr)
    for r in range(rings):
        for k in range(segments):
            a, b = r * segments + k, r * segments + (k + 1) % segments
            faces.append((a, a + segments, b + segments, b))
    return mesh_from(name, verts, faces, [0] * len(faces), [mat_], [{"head": 1.0}] * len(verts))


bun_c = TIE + Vector((0, 0.030, 0.020))
styles["chignon"] = [blob("VD_Bun", bun_c, (0.060, 0.055, 0.058), hair_mat,
                          lambda d: 1 + 0.07 * math.sin(9 * math.atan2(d.z, d.x) + 7 * d.y))]
for i in range(3):
    ring_ = [bun_c + Vector((math.cos(a) * 0.050, 0.020 + 0.012 * i, math.sin(a) * 0.048)) * 1.0
             for a in np.linspace(i * 2.0, i * 2.0 + 4.6, 6)]
    styles["chignon"].append(lock(f"VD_BunWrap_{i}", ring_, 0.014, 0.008, tones[(i + 1) % 4], n=18))


def afro_shape(d):
    return 1 + 0.035 * math.sin(17 * d.x) * math.sin(19 * d.y) * math.sin(15 * d.z) + 0.02 * math.sin(31 * d.x + 23 * d.z)


afro = blob("VD_Afro", H_C + Vector((0, 0.028, 0.058)), (0.150, 0.138, 0.130), hair_dark, afro_shape, 48, 32)
bm = bmesh.new()
bm.from_mesh(afro.data)
# apertura per viso e collo
drop(bm, lambda f: (f.calc_center_median().y < H_C.y - 0.025 and f.calc_center_median().z < eye_z + 0.078)
     or f.calc_center_median().z < eye_z - 0.075)
bm.to_mesh(afro.data)
bm.free()
styles["afro"] = [afro]

styles["trecce"] = []
for side in (-1, 1):
    start = surf(H_C + Vector((side * 0.11, 0.075, -0.035)), 0.020)
    path = spline([start, Vector((side * 0.095, start.y - 0.005, eye_z - 0.105)),
                   Vector((side * 0.125, H_C.y - 0.005, eye_z - 0.215)),
                   Vector((side * 0.130, H_C.y - 0.085, eye_z - 0.330))], 17)
    for i, pnt in enumerate(path[:-1]):
        size_ = 0.027 * (1 - 0.35 * i / 16)
        styles["trecce"].append(blob(f"VD_Braid_{side}_{i}", pnt + Vector((0.006 * (-1) ** i, 0, 0)),
                                     (size_, size_ * 0.8, size_ * 1.05), tones[i % 2], segments=10, rings=7))
    styles["trecce"].append(blob(f"VD_BraidTie_{side}", path[-1], (0.017, 0.015, 0.012), tie_mat, segments=10, rings=6))

# ----- pelle coperta rimossa (niente compenetrazioni, meno triangoli) -----
cover = []
# calze e ginocchiere sono opzionali nel gioco: la pelle sotto resta
for ob in (jersey, shorts):
    cover.append(BVHTree.FromPolygons([v.co.copy() for v in ob.data.vertices], [list(p.vertices) for p in ob.data.polygons]))
    edge_count = {}
    for p in ob.data.polygons:
        for k in p.edge_keys:
            edge_count[k] = edge_count.get(k, 0) + 1
    rim = [ob.data.vertices[i].co for k, c in edge_count.items() if c == 1 for i in k]
    kd = KDTree(len(rim))
    for i, p in enumerate(rim):
        kd.insert(p, i)
    kd.balance()
    cover[-1] = (cover[-1], kd)


def hidden(v):
    if v.co.z < 0.062 and abs(v.co.x) < 0.4:
        return True  # piede dentro la scarpa
    for tree, rim in cover:
        hit = tree.find_nearest(v.co, 0.03)
        if hit[0] is not None and rim.find(v.co)[2] > 0.022 and (hit[0] - v.co).dot(v.normal) > -0.002:
            return True
    return False


bm = bmesh.new()
bm.from_mesh(human.data)
bm.normal_update()
gone = {v for v in bm.verts if hidden(v)}
drop(bm, lambda f: f.material_index == 0 and all(v in gone for v in f.verts))
bm.to_mesh(human.data)
bm.free()
human.data.update()

# ----- unione: corpo, elementi opzionali e acconciature separati -----
def paint_white(ob):
    c = ob.data.color_attributes.get("Color") or ob.data.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for d in c.data:
        d.color = (1, 1, 1, 1)


def join(objects, name=None):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    if name:
        objects[0].name = name
        objects[0].data.name = name
    return objects[0]


def skin_to_rig(ob):
    for m in list(ob.modifiers):
        ob.modifiers.remove(m)
    ob.modifiers.new("VD_Armature", "ARMATURE").object = rig
    ob.parent = rig
    ob.matrix_parent_inverse = rig.matrix_world.inverted()
    for v in ob.data.vertices:
        weights = sorted(((g.group, g.weight) for g in v.groups), key=lambda g: -g[1])
        total = sum(w for _, w in weights[:4])
        assert total > 0, f"vertice senza peso in {ob.name}"
        for rank, (gi, w) in enumerate(weights):
            if rank < 4:
                ob.vertex_groups[gi].add([v.index], w / total, "REPLACE")
            else:
                ob.vertex_groups[gi].remove([v.index])
    ob.data.update()


for ob in garments + numbers + shoes + [cap] + [o for group in styles.values() for o in group]:
    paint_white(ob)
join([human, jersey, shorts] + shoes)
skin_to_rig(human)
optional = [join([socks], "VD_Opt_Socks"), join([pads], "VD_Opt_Pads"),
            join(numbers, "VD_Number"), join([cap], "VD_Hair_Cap")]
optional += [join(group, "VD_Hair_" + name) for name, group in styles.items()]
optional += face_parts  # VD_Eyes, VD_Brows, VD_Lashes: skinnate e esportate come mesh separate
for ob in optional:
    skin_to_rig(ob)
# nei render compare il solo campione; le altre acconciature e le lentiggini restano nel GLB
accessory_objects = [o for o in optional if (not o.name.startswith("VD_Hair_") and o.name != "VD_Freckles")
                     or o.name in ("VD_Hair_Cap", "VD_Hair_Fringe", "VD_Hair_coda-alta")]
for ob in optional:
    ob.hide_render = ob not in accessory_objects

# ---------- 6. misure ----------
points = world_points(human) + [p for ob in accessory_objects for p in world_points(ob)]
lo, hi = bbox(points)
size = hi - lo
human.data.calc_loop_triangles()
tris = len(human.data.loop_triangles)
foot_dir = rig.data.bones["ball_l"].tail_local - rig.data.bones["foot_l"].head_local
print(f"\nMISURE altezza={size.z:.3f}m larghezza={size.x:.3f}m profondita={size.y:.3f}m zmin={lo.z:.4f}")
print(f"MISURE triangoli={tris} ossa={len(bones)} direzione_piede={fmt(foot_dir)}")
assert 1.77 <= size.z <= 1.87, "altezza fuori scala"
assert size.z > size.x > size.y, "orientamento inatteso (atteso Z alto, X largo, Y profondo)"
assert abs(lo.z) < 0.005, "piedi non a terra"
assert foot_dir.y < 0, "il personaggio non guarda verso -Y"
assert 20000 <= tris <= 60000, "budget triangoli"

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
# prova delle lentiggini (non fanno parte del campione): render a parte, poi di nuovo nascoste
freckles_ob = next(o for o in optional if o.name == "VD_Freckles")
freckles_ob.hide_render = False
shot("face_freckles", 0, (900, 900), focus=Vector((0, eye_mid.y, eye_mid.z - 0.025)), scale=0.30)
freckles_ob.hide_render = True

# ---------- 8. export e verifica ----------
bpy.ops.object.select_all(action="DESELECT")
for ob in [human, rig] + optional:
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
assert abs((ghi[1] - glo[1]) - size.z) < 0.08 and doc.get("skins"), "GLB incoerente (asse Y o skin)"

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
diag("4 reimport GLB in scena pulita")
rig2 = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
mesh2 = [o for o in bpy.context.scene.objects
              if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
assert mesh2, "nessuna mesh skinnata nel GLB reimportato"
lo2, hi2 = bbox([p for ob in mesh2 for p in world_points(ob)])
print(f"REIMPORT dimensioni={fmt(hi2 - lo2)} ossa={len(rig2.data.bones)}")
assert abs((hi2 - lo2).z - size.z) < 0.08 and len(rig2.data.bones) == len(bones), "reimport incoerente"
print("MPFB_CANDIDATE_BUILD_OK")
