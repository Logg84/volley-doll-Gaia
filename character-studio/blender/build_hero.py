"""
VolleyDolls — approved hero character starter generator
Run with: blender -b --python character-studio/blender/build_hero.py
Outputs: character-studio/output/hero_preview.png and hero_character.glb

This is a deterministic, editable Blender starter asset, not a sculpted final.
Refine topology, face identity, hair locks and skinning against the approved concept
before accepting the GLB in the game.
"""
import bpy, math, os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "output"))
os.makedirs(ROOT, exist_ok=True)

# Clean scene
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.armatures):
    pass

def material(name, color, roughness=0.68, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = (*color, 1)
    bs.inputs["Roughness"].default_value = roughness
    bs.inputs["Metallic"].default_value = metallic
    return m

SKIN = material("Skin | warm satin", (0.72, 0.39, 0.29), .72)
HAIR = material("Hair | deep chestnut", (0.105, 0.045, 0.035), .42)
HAIR_HI = material("Hair | warm highlights", (0.24, 0.105, 0.065), .48)
NAVY = material("Uniform | midnight navy", (0.035, 0.075, 0.16), .72)
WHITE = material("Uniform | warm white", (0.88, 0.88, 0.82), .62)
PINK = material("Uniform | coral pink", (0.92, 0.22, 0.48), .58)
SHOE = material("Shoes | ivory", (0.9, 0.89, 0.83), .7)
EYE = material("Eyes | espresso", (0.055, 0.025, 0.02), .3)
IRIS = material("Eyes | hazel", (0.28, 0.12, 0.055), .34)
LIP = material("Lips | muted rose", (0.48, 0.16, 0.16), .65)

def uv(name, loc, scale, mat, seg=32, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale; o.data.materials.append(mat)
    bpy.ops.object.shade_smooth()
    return o

def loft(name, rings, mat, segments=24):
    # rings: (z, rx, ry, center_y); front faces toward -Y
    verts=[]; faces=[]
    for z,rx,ry,cy in rings:
        for i in range(segments):
            a=2*math.pi*i/segments
            verts.append((rx*math.cos(a), cy+ry*math.sin(a), z))
    for j in range(len(rings)-1):
        for i in range(segments):
            a=j*segments+i; b=j*segments+(i+1)%segments
            faces.append((a,b,b+segments,a+segments))
    faces += [tuple(reversed(range(segments))),
              tuple((len(rings)-1)*segments+i for i in range(segments))]
    mesh=bpy.data.meshes.new(name+"Mesh"); mesh.from_pydata(verts,[],faces); mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(obj)
    for p in mesh.polygons: p.use_smooth=True
    return obj

def capsule_between(name, a, b, radius, mat, radius_y=None):
    a=Vector(a); b=Vector(b); d=b-a
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=16, location=(a+b)/2)
    o=bpy.context.object; o.name=name; o.scale=(radius, radius_y or radius, d.length/2+radius*.42)
    o.rotation_mode="QUATERNION"; o.rotation_quaternion=d.to_track_quat("Z","Y")
    o.data.materials.append(mat); bpy.ops.object.shade_smooth(); return o

# Body proportions: tall, athletic adult volleyball player (stylized, not chibi)
body = loft("Body | continuous torso", [
 (1.38,.19,.13,0),(1.48,.235,.145,0),(1.62,.255,.15,0),
 (1.78,.31,.16,0),(1.91,.29,.145,0),(2.00,.22,.12,0)
], SKIN, 32)
# pelvis and neck
pelvis=loft("Body | pelvis",[(1.16,.22,.13,0),(1.28,.25,.145,0),(1.4,.22,.13,0)],SKIN,32)
neck=loft("Body | neck",[(1.96,.075,.075,0),(2.08,.07,.07,0),(2.16,.085,.08,0)],SKIN,24)

# Legs, knees and shoes
for s,label in [(-1,"L"),(1,"R")]:
    hip=(s*.13,0,1.22); knee=(s*.15,-.005,.72); ankle=(s*.15,0,.19)
    capsule_between("Leg "+label+" | thigh",hip,knee,.105,SKIN,.105)
    uv("Knee "+label,knee,(.09,.095,.095),SKIN)
    capsule_between("Leg "+label+" | calf",knee,ankle,.068,SKIN,.07)
    uv("Shoe "+label,(s*.15,-.075,.095),(.105,.205,.075),SHOE)
    uv("Sole "+label,(s*.15,-.075,.045),(.108,.21,.025),NAVY)

# Arms in relaxed ready stance
for s,label in [(-1,"L"),(1,"R")]:
    shoulder=(s*.29,0,1.84); elbow=(s*.43,-.005,1.52); wrist=(s*.47,-.035,1.24)
    uv("Shoulder "+label,shoulder,(.105,.105,.12),SKIN)
    capsule_between("Arm "+label+" | upper",shoulder,elbow,.072,SKIN)
    uv("Elbow "+label,elbow,(.067,.07,.07),SKIN)
    capsule_between("Arm "+label+" | forearm",elbow,wrist,.055,SKIN)
    uv("Hand "+label,(s*.48,-.04,1.19),(.06,.045,.09),SKIN)

# Head with tapered jaw profile
head=loft("Head | shaped face",[
 (2.12,.075,.09,-.005),(2.17,.105,.115,-.004),(2.25,.125,.13,0),
 (2.37,.14,.135,.008),(2.49,.145,.14,.012),(2.58,.12,.12,.018),
 (2.63,.07,.08,.02)
],SKIN,40)
# Eyes, brows, nose, mouth; facial placement toward -Y
for s in (-1,1):
    uv("Eye socket",(s*.057,-.123,2.39),(.039,.018,.052),WHITE,24,16)
    uv("Iris",(s*.057,-.14,2.39),(.021,.012,.032),IRIS,20,12)
    uv("Pupil",(s*.057,-.15,2.39),(.011,.008,.022),EYE,16,10)
    uv("Eye highlight",(s*.063,-.158,2.405),(.006,.004,.008),WHITE,12,8)
    brow=uv("Brow",(s*.057,-.126,2.455),(.044,.012,.012),HAIR,20,12)
    brow.rotation_euler[1]=s*.12
uv("Nose bridge",(0,-.132,2.34),(.018,.022,.045),SKIN,20,12)
uv("Nose tip",(0,-.151,2.325),(.023,.018,.016),SKIN,20,12)
uv("Upper lip",(0,-.13,2.265),(.037,.009,.009),LIP,20,12)
uv("Lower lip",(0,-.13,2.253),(.03,.009,.008),LIP,20,12)
for s in (-1,1):
    uv("Ear",(s*.142,0,2.36),(.027,.035,.055),SKIN,20,12)

# Hair cap and designed locks / high ponytail
uv("Hair cap",(0,.012,2.53),(.151,.145,.14),HAIR,40,24)
# Back hair mass and side framing locks
uv("Hair back",(0,.095,2.36),(.145,.105,.22),HAIR,32,20)
for s in (-1,1):
    capsule_between("Face framing lock", (s*.11,-.055,2.52),(s*.105,-.095,2.26),.035,HAIR,.026)
# Fringe swept across forehead, tapered via connected capsules
capsule_between("Fringe left",(-.11,-.105,2.53),(-.035,-.14,2.43),.034,HAIR,.022)
capsule_between("Fringe center",(-.035,-.14,2.55),(.025,-.15,2.42),.032,HAIR_HI,.02)
capsule_between("Fringe right",(.045,-.12,2.54),(.09,-.12,2.45),.03,HAIR,.02)
# High ponytail, extending behind head
uv("Ponytail tie",(0,.12,2.56),(.06,.055,.05),PINK,24,16)
capsule_between("Ponytail main",(0,.14,2.55),(.02,.31,2.31),.075,HAIR,.065)
capsule_between("Ponytail tip",(.02,.31,2.31),(.10,.43,2.08),.055,HAIR_HI,.05)

# Uniform: fitted jersey shell and shorts
jersey=loft("Uniform | jersey shell",[
 (1.43,.245,.155,0),(1.51,.255,.16,0),(1.65,.27,.165,0),
 (1.79,.325,.17,0),(1.9,.30,.15,0),(1.96,.225,.13,0)
],NAVY,40)
shorts=loft("Uniform | shorts",[
 (1.12,.235,.145,0),(1.20,.245,.15,0),(1.34,.235,.145,0),(1.43,.24,.15,0)
],NAVY,32)
# shoulder straps and trim
for s in (-1,1):
    capsule_between("Jersey shoulder trim",(s*.20,-.11,1.94),(s*.29,-.10,1.78),.018,WHITE,.012)
    uv("Knee pad",(s*.15,-.085,.72),(.09,.025,.11),NAVY,24,16)
# number 7 as curve text on front
bpy.ops.object.text_add(location=(0,-.176,1.65),rotation=(math.pi/2,0,0))
num=bpy.context.object; num.name="Jersey number 7"; num.data.body="7"; num.data.align_x="CENTER"
num.data.size=.12; num.data.extrude=.001; num.data.materials.append(WHITE)

# Simple humanoid armature for the first deformation pass
arm_data=bpy.data.armatures.new("HeroRig")
arm=bpy.data.objects.new("HeroRig",arm_data); bpy.context.collection.objects.link(arm)
bpy.context.view_layer.objects.active=arm; arm.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bones=[
 ("root",(0,0,.05),(0,0,1.16),None),
 ("spine",(0,0,1.16),(0,0,1.72),"root"),
 ("chest",(0,0,1.72),(0,0,1.98),"spine"),
 ("neck",(0,0,1.98),(0,0,2.15),"chest"),
 ("head",(0,0,2.15),(0,0,2.58),"neck"),
]
for s,side in [(-1,"L"),(1,"R")]:
    bones += [
      ("thigh."+side,(s*.13,0,1.2),(s*.15,0,.72),"root"),
      ("shin."+side,(s*.15,0,.72),(s*.15,0,.16),"thigh."+side),
      ("upper_arm."+side,(s*.29,0,1.84),(s*.43,0,1.52),"chest"),
      ("forearm."+side,(s*.43,0,1.52),(s*.47,-.03,1.24),"upper_arm."+side),
    ]
for name,headp,tailp,parent in bones:
    b=arm_data.edit_bones.new(name); b.head=headp; b.tail=tailp
    if parent: b.parent=arm_data.edit_bones.get(parent)
bpy.ops.object.mode_set(mode="OBJECT")
# Fuse all intersecting skin-colored anatomy into one continuous organic surface.
# Facial accessories (eyes, brows, lips) and uniform/hair remain separate.
skin_parts = [
    obj for obj in bpy.context.scene.objects
    if obj.type == "MESH" and SKIN in list(obj.data.materials)
]
if skin_parts:
    bpy.ops.object.select_all(action="DESELECT")
    for obj in skin_parts:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = skin_parts[0]
    bpy.ops.object.join()
    organic_body = bpy.context.object
    organic_body.name = "Body | unified organic skin"
    remesh = organic_body.modifiers.new("Anatomy | voxel union", "REMESH")
    remesh.mode = "VOXEL"
    remesh.voxel_size = 0.014
    remesh.use_smooth_shade = True
    bpy.context.view_layer.objects.active = organic_body
    bpy.ops.object.modifier_apply(modifier=remesh.name)
    smooth = organic_body.modifiers.new("Anatomy | surface relax", "SMOOTH")
    smooth.factor = 0.65
    smooth.iterations = 4
    bpy.ops.object.modifier_apply(modifier=smooth.name)

# Bind every character mesh to the nearest two anatomical bone segments.
# This deterministic proximity weighting is a usable starting point, not a substitute
# for corrective weight painting and deformation review.
def point_segment_distance(point, start, end):
    axis = end - start
    denom = axis.length_squared
    if denom < 1e-10:
        return (point - start).length
    t = max(0.0, min(1.0, (point - start).dot(axis) / denom))
    return (point - (start + t * axis)).length

bone_segments = []
for eb in arm.data.bones:
    bone_segments.append((eb.name, arm.matrix_world @ eb.head_local, arm.matrix_world @ eb.tail_local))

# Convert the jersey number curve so that it can be weighted/exported as a mesh.
for obj in list(bpy.context.scene.objects):
    if obj.type == "FONT" and obj.name == "Jersey number 7":
        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.convert(target="MESH")
        bpy.context.object.select_set(False)

for obj in list(bpy.context.scene.objects):
    if obj.type != "MESH" or obj.name == "Studio floor":
        continue
    groups = {name: obj.vertex_groups.new(name=name) for name, _, _ in bone_segments}
    for vertex in obj.data.vertices:
        world_point = obj.matrix_world @ vertex.co
        distances = sorted(
            ((point_segment_distance(world_point, start, end), name)
             for name, start, end in bone_segments),
            key=lambda item: item[0]
        )[:2]
        # Smooth inverse-distance blend between the two closest bones.
        raw = [1.0 / max(distance, 0.025) ** 3 for distance, _ in distances]
        total = sum(raw)
        for (_, bone_name), weight in zip(distances, raw):
            groups[bone_name].add([vertex.index], weight / total, "REPLACE")
    modifier = obj.modifiers.new("HeroRig | skin", "ARMATURE")
    modifier.object = arm
    obj.parent = arm
    obj.matrix_parent_inverse = arm.matrix_world.inverted()


# Presentation camera, ground and soft studio lights
groundmat=material("Studio floor",(0.035,.045,.07),.88)
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,0))
floor=bpy.context.object; floor.name="Studio floor"; floor.data.materials.append(groundmat)
bpy.ops.object.camera_add(location=(3.8,-7.2,2.5))
cam=bpy.context.object; cam.name="Preview Camera"
target=Vector((0,0,1.35)); cam.rotation_euler=(target- cam.location).to_track_quat("-Z","Y").to_euler()
cam.data.type="ORTHO"; cam.data.ortho_scale=3.35; bpy.context.scene.camera=cam
for name,loc,power,size in [
 ("Key",( -3,-4,5),650,4),("Fill",(4,-2,3),420,3),("Rim",(0,3,4),700,3)]:
    bpy.ops.object.light_add(type="AREA",location=loc)
    l=bpy.context.object; l.name=name; l.data.energy=power; l.data.shape="DISK"; l.data.size=size
    l.rotation_euler=(Vector((0,0,1.35))-l.location).to_track_quat("-Z","Y").to_euler()

scene=bpy.context.scene
scene.render.engine="BLENDER_EEVEE_NEXT"
scene.render.resolution_x=900; scene.render.resolution_y=1200; scene.render.resolution_percentage=100
scene.render.image_settings.file_format="PNG"
scene.world.color=(.12,.12,.12)
scene.view_settings.view_transform="AgX"

# Four review angles: front, three-quarter, side and back.
review_views = [
    ("hero_preview.png", (3.8,-7.2,2.5)),
    ("hero_front.png", (0,-7.5,2.45)),
    ("hero_side.png", (7.5,0,2.45)),
    ("hero_back.png", (0,7.5,2.45)),
]
for filename, location in review_views:
    cam.location = location
    cam.rotation_euler = (target - cam.location).to_track_quat("-Z","Y").to_euler()
    scene.render.filepath = os.path.join(ROOT, filename)
    bpy.ops.render.render(write_still=True)

# Export visible character and rig only; studio objects excluded.
bpy.ops.object.select_all(action="DESELECT")
export_objects=[o for o in scene.objects if o.type in {"MESH","ARMATURE","FONT"} and o.name!="Studio floor"]
for o in export_objects: o.select_set(True)
bpy.context.view_layer.objects.active=arm
bpy.ops.export_scene.gltf(filepath=os.path.join(ROOT,"hero_character.glb"),
                          export_format="GLB",use_selection=True,
                          export_apply=False,export_animations=True,export_skins=True)
# Save editable source scene
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ROOT,"hero_character.blend"))
print("Hero starter generated:", ROOT)
