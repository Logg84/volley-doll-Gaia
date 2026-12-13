"""VolleyDolls - base umanoide MPFB2 per revisione visiva. Non integrata nel gioco.

blender -b --python-exit-code 1 --python character-studio/blender/build_mpfb_candidate.py
Richiede l'estensione MPFB2 installata in user_default. Unita: metri, Z up, fronte -Y.
"""
import bpy, bmesh, importlib, json, math, os, struct
import numpy as np
from mathutils import Matrix, Vector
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
    muscle=0.68, weight=0.42, height=0.70, proportions=0.75, cupsize=0.40, firmness=0.60,
)
# scale=0.1: la mesh MakeHuman e in decimetri
human = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True,
                                  feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
human.name = "VD_Athlete_Body"
print("create_human ->", type(human).__name__, human.type, human.name, "vertici", len(human.data.vertices))
print("macro", json.dumps(macro))
diag("1 create_human (include helper)")

# Cuoce le shape key prima di adattare il rig
if human.data.shape_keys:
    mix = human.shape_key_add(name="vd_mix", from_mix=True)
    coords = [p.co.copy() for p in mix.data]
    human.shape_key_clear()
    for v, co in zip(human.data.vertices, coords):
        v.co = co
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
for m in (material("VD_Skin", (0.55, 0.30, 0.21), 0.5), material("VD_Kit", (0.02, 0.05, 0.14), 0.7),
          material("VD_EyeWhite", (0.75, 0.74, 0.72), 0.25), material("VD_Iris", (0.05, 0.025, 0.015), 0.2)):
    human.data.materials.append(m)

names = {g.index: g.name for g in human.vertex_groups}


def dominant(v):
    return max(v.groups, key=lambda g: g.weight).group


dom = [names[dominant(v)] for v in human.data.vertices]
thigh = rig.data.bones["thigh_l"]
shorts_z = thigh.head_local.z - 0.38 * (thigh.head_local.z - thigh.tail_local.z)
TORSO = {"pelvis", "spine_01", "spine_02", "spine_03", "breast_l", "breast_r"}
eye_centres = []
for side in (-1, 1):
    pts = [v.co for v, e in zip(human.data.vertices, is_eye) if e and v.co.x * side > 0]
    lo, hi = bbox(pts)
    eye_centres.append(((lo + hi) / 2, (hi.x - lo.x) / 2))
for p in human.data.polygons:
    p.use_smooth = True
    c = p.center
    if all(is_eye[i] for i in p.vertices):
        centre, radius = min(eye_centres, key=lambda e: (c - e[0]).length)
        frontal = c.y < centre.y and math.hypot(c.x - centre.x, c.z - centre.z) < radius * 0.55
        p.material_index = 3 if frontal else 2
    else:
        kit = sum(dom[i] in TORSO or (dom[i].startswith("thigh") and human.data.vertices[i].co.z > shorts_z)
                  for i in p.vertices)
        p.material_index = 1 if kit * 2 > len(p.vertices) else 0
human.data.attributes.remove(human.data.attributes[layer_name])

# ---------- 6. misure ----------
points = world_points(human)
lo, hi = bbox(points)
size = hi - lo
human.data.calc_loop_triangles()
tris = len(human.data.loop_triangles)
foot_dir = rig.data.bones["ball_l"].tail_local - rig.data.bones["foot_l"].head_local
print(f"\nMISURE altezza={size.z:.3f}m larghezza={size.x:.3f}m profondita={size.y:.3f}m zmin={lo.z:.4f}")
print(f"MISURE triangoli={tris} ossa={len(bones)} direzione_piede={fmt(foot_dir)}")
assert 1.55 <= size.z <= 2.05, "altezza fuori scala"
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
    if name != "face":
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
shot("face", 20, (900, 900), focus=Vector((0, eye_mid.y, eye_mid.z - 0.035)), scale=0.34)

# ---------- 8. export e verifica ----------
bpy.ops.object.select_all(action="DESELECT")
human.select_set(True)
rig.select_set(True)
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
mesh2 = next(o for o in bpy.context.scene.objects
             if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers))
lo2, hi2 = bbox(world_points(mesh2))
print(f"REIMPORT dimensioni={fmt(hi2 - lo2)} ossa={len(rig2.data.bones)}")
assert abs((hi2 - lo2).z - size.z) < 0.01 and len(rig2.data.bones) == len(bones), "reimport incoerente"
print("MPFB_CANDIDATE_BUILD_OK")
