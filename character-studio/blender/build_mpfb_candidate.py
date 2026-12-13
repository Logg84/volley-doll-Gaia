import bpy, os, sys, math, importlib
from mathutils import Vector

# MPFB2 organic-base validation pass; no generated model is merged automatically.
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MPFB_SRC = os.environ.get("MPFB_SRC", "")
OUT = os.path.join(ROOT, "output_mpfb")
os.makedirs(OUT, exist_ok=True)
if not MPFB_SRC or not os.path.isdir(os.path.join(MPFB_SRC, "mpfb")):
    raise RuntimeError("MPFB_SRC must point to the MPFB2 src directory")
# MPFB2 is a Blender extension, not a legacy top-level addon.
# Install it into Blender's user_default repository in the workflow, then
# import it through Blender's extension namespace so package metadata works.
mpfb = importlib.import_module("bl_ext.user_default.mpfb")
mpfb.register()

def dynamic_import(package, key):
    for name in list(sys.modules):
        if name.endswith(package):
            module = importlib.import_module(name)
            if hasattr(module, key):
                return getattr(module, key)
    raise RuntimeError("MPFB API not found: " + package + "." + key)

HumanService = dynamic_import("mpfb.services.humanservice", "HumanService")
TargetService = dynamic_import("mpfb.services.targetservice", "TargetService")
HumanObjectProperties = dynamic_import("mpfb.entities.objectproperties", "HumanObjectProperties")

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
human = HumanService.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=1.0)
human.name = "VolleyDolls | MPFB female athlete base"
HumanObjectProperties.set_value("gender", 1.0, entity_reference=human)
HumanObjectProperties.set_value("age", 0.25, entity_reference=human)
HumanObjectProperties.set_value("muscle", 0.68, entity_reference=human)
HumanObjectProperties.set_value("weight", 0.42, entity_reference=human)
HumanObjectProperties.set_value("height", 0.55, entity_reference=human)
HumanObjectProperties.set_value("proportions", 0.55, entity_reference=human)
TargetService.reapply_macro_details(human)

# Neutral studio material: this pass validates the organic base mesh before styling.
skin = bpy.data.materials.new("VolleyDolls | warm skin")
skin.diffuse_color = (0.62, 0.34, 0.27, 1)
skin.use_nodes = True
skin.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.62, 0.34, 0.27, 1)
skin.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.48
if len(human.data.materials) == 0: human.data.materials.append(skin)
else: human.data.materials[0] = skin
for poly in human.data.polygons: poly.use_smooth = True

# Attach a standard game-ready rig supplied by MPFB.
rig = HumanService.add_builtin_rig(human, "game_engine")
if rig is None:
    raise RuntimeError("MPFB could not create the game_engine rig")

def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat("-Z", "Y").to_euler()
scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE_NEXT"
scene.render.resolution_x = 1200
scene.render.resolution_y = 1200
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.world.color = (0.12, 0.12, 0.12)
bpy.ops.object.camera_add(location=(3.8, -7.5, 2.2))
cam = bpy.context.object
cam.name = "ReviewCamera"
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.15
aim(cam, (0, 0, 0.95))
scene.camera = cam
for loc, power, size in [((4,-4,5),850,4),((-4,-2,3),550,3),((0,4,4),900,3)]:
    bpy.ops.object.light_add(type="AREA", location=loc)
    light = bpy.context.object
    light.data.energy = power
    light.data.shape = "DISK"
    light.data.size = size
    aim(light, (0,0,1))
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-0.02))
floor = bpy.context.object
floor.name = "Studio floor"
floor.data.materials.append(bpy.data.materials.new("Studio floor material"))
floor.data.materials[0].diffuse_color = (0.045,0.055,0.075,1)
scene.render.filepath = os.path.join(OUT, "mpfb_candidate_threequarter.png")
bpy.ops.render.render(write_still=True)
cam.location = (0,-8,2.0); aim(cam,(0,0,0.95))
scene.render.filepath = os.path.join(OUT, "mpfb_candidate_front.png")
bpy.ops.render.render(write_still=True)
# Export only the human and rig; leave camera/lights/floor out.
bpy.ops.object.select_all(action="DESELECT")
human.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,"mpfb_candidate.glb"), export_format="GLB", use_selection=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,"mpfb_candidate.blend"))
print("MPFB_CANDIDATE_BUILD_OK", human.name, len(human.data.vertices), len(human.data.polygons))
