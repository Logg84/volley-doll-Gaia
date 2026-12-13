import bpy, math, os
from mathutils import Vector
from math import sin, cos, pi

OUT = os.path.join(os.path.dirname(__file__), "..", "output_v2")
os.makedirs(OUT, exist_ok=True)

# Clean scene
bpy.ops.object.select_all(action="SELECT"); bpy.ops.object.delete(use_global=False)
for d in bpy.data.materials: bpy.data.materials.remove(d)

def mat(name, color, rough=.42, metallic=0):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get("Principled BSDF"); p.inputs["Base Color"].default_value=(*color,1)
    p.inputs["Roughness"].default_value=rough; p.inputs["Metallic"].default_value=metallic
    return m
skin=mat("Skin | warm porcelain",(.72,.40,.31),.48)
skin_light=mat("Skin highlights",(.86,.59,.48),.45)
hair=mat("Hair | deep chestnut",(.075,.026,.025),.3)
hair_hi=mat("Hair | warm strands",(.22,.075,.045),.32)
navy=mat("Uniform | midnight navy",(.025,.075,.19),.38)
white=mat("Uniform | ivory",(.91,.92,.88),.42)
pink=mat("Uniform | coral accent",(.92,.20,.34),.35)
shoe=mat("Shoes | white",(.88,.9,.91),.4)
iris=mat("Iris | hazel",(.24,.10,.045),.24)
black=mat("Pupil",(.012,.008,.01),.2)
mouth=mat("Lips",(.36,.09,.10),.5)

def mesh_obj(name, verts, faces, material, smooth=True):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.materials.append(material); me.update()
    ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob)
    if smooth:
        for p in me.polygons: p.use_smooth=True
    return ob

def loft(name, rings, material, sides=16):
    # rings: (center xyz, radius_x, radius_y, optional tilt)
    vs=[]; fs=[]
    for item in rings:
        c=Vector(item[0]); rx=item[1]; ry=item[2]; tilt=item[3] if len(item)>3 else 0
        for j in range(sides):
            a=2*pi*j/sides
            x=rx*cos(a); y=ry*sin(a)
            vs.append((c.x+x*cos(tilt),c.y+y,c.z-x*sin(tilt)))
    for i in range(len(rings)-1):
        for j in range(sides):
            a=i*sides+j; b=i*sides+(j+1)%sides
            fs.append((a,b,b+sides,a+sides))
    fs.append(tuple(range(sides-1,-1,-1)))
    fs.append(tuple((len(rings)-1)*sides+j for j in range(sides)))
    return mesh_obj(name,vs,fs,material)

def uv(name, loc, scale, material, seg=32, rings=20):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=rings, location=loc)
    o=bpy.context.object; o.name=name; o.scale=scale; o.data.materials.append(material)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for p in o.data.polygons:p.use_smooth=True
    return o

def curve(name, pts, bevel, material, cyclic=False):
    c=bpy.data.curves.new(name,"CURVE"); c.dimensions="3D"; c.resolution_u=16
    c.bevel_depth=bevel; c.bevel_resolution=4
    s=c.splines.new("BEZIER"); s.bezier_points.add(len(pts)-1)
    for b,p in zip(s.bezier_points,pts):
        b.co=p; b.handle_left_type="AUTO"; b.handle_right_type="AUTO"
    s.use_cyclic_u=cyclic
    o=bpy.data.objects.new(name,c); bpy.context.collection.objects.link(o); o.data.materials.append(material)
    return o

# Body: continuous-looking tapered anatomical torso and pelvis lofts
torso=loft("Body | sculpted torso",[
 ((0,0,1.43),.205,.145),((0,0,1.52),.255,.16),((0,0,1.66),.305,.18),
 ((0,0,1.82),.345,.19),((0,0,1.98),.315,.16),((0,0,2.08),.235,.14),
 ((0,0,2.15),.13,.12)],skin,32)
pelvis=loft("Body | pelvis",[
 ((0,0,1.16),.20,.13),((0,0,1.23),.28,.16),((0,0,1.34),.31,.16),
 ((0,0,1.44),.27,.15),((0,0,1.50),.22,.14)],skin,32)
neck=loft("Neck",[
 ((0,0,2.08),.105,.10),((0,0,2.16),.095,.09),((0,0,2.27),.09,.085)],skin,24)
head=uv("Face | head base",(0,-.005,2.48),(.205,.18,.285),skin,48,32)
# Jaw/chin custom soft lower face
uv("Chin",(0,-.105,2.31),(.105,.075,.075),skin,32,20)
# Nose bridge and tip
uv("Nose bridge",(0,-.176,2.47),(.035,.045,.095),skin_light,24,16)
uv("Nose tip",(0,-.207,2.425),(.043,.034,.027),skin_light,24,16)
for s in [-1,1]:
    uv("Nostril",(s*.024,-.226,2.414),(.012,.009,.008),mouth,16,12)
# Ears
for s in [-1,1]:
    uv("Ear",(s*.204,-.005,2.47),(.038,.045,.075),skin,24,16)
    uv("Ear inner",(s*.226,-.04,2.47),(.014,.012,.042),skin_light,20,12)
# Eyes: inset almond shapes + iris, pupil, upper lash
for s in [-1,1]:
    x=s*.083
    uv("Eye socket",(x,-.158,2.515),(.068,.028,.043),skin_light,32,20)
    uv("Eye white",(x,-.181,2.515),(.054,.018,.031),white,32,20)
    uv("Iris",(x+s*.004,-.198,2.515),(.024,.012,.026),iris,24,16)
    uv("Pupil",(x+s*.004,-.208,2.515),(.011,.007,.017),black,20,12)
    uv("Eye glint",(x-.006,-.215,2.526),(.006,.004,.007),white,16,10)
    curve("Upper eyelid",[(x-.06,-.186,2.518),(x,-.196,2.548),(x+.06,-.186,2.518)],.008,hair)
    curve("Eyebrow",[(x-.05,-.164,2.575),(x,-.176,2.59),(x+.05,-.164,2.575)],.012,hair)
# Mouth
curve("Upper lip",[(-.042,-.183,2.345),(0,-.195,2.351),(.042,-.183,2.345)],.009,mouth)
curve("Lower lip",[(-.035,-.184,2.34),(0,-.194,2.333),(.035,-.184,2.34)],.008,skin_light)

# Hair cap and long sculpted locks
# Lower scalp silhouette and sculpted crown flow.
uv("Hair cap",(0,.025,2.645),(.218,.178,.145),hair,48,32)
for s in [-1,1]:
    for k in range(3):
        x=s*(.035+k*.052)
        curve("Crown hair flow",[(x*.45,-.12,2.735-k*.008),(x,-.045,2.775-k*.012),(s*(.17+k*.012),.055,2.70-k*.018)],.012 if k else .015,hair_hi if k==1 else hair)
# Back hair volume
uv("Hair back",(0,.095,2.48),(.205,.115,.29),hair,40,28)
# Parted fringe locks, swept sideways
for i in range(7):
    x=-.16+i*.052
    z=2.69-abs(x)*.20
    curve("Fringe lock",[(x*.72,-.155,z),(x*.95,-.205,2.61-abs(x)*.10),(x*1.12,-.19,2.52+abs(x)*.08)],.016 if i%2 else .019,hair_hi if i%3==0 else hair)
# Long side locks and ponytail
for s in [-1,1]:
    curve("Face framing lock",[(s*.17,-.10,2.63),(s*.20,-.13,2.48),(s*.19,-.12,2.30),(s*.15,-.08,2.19)],.024,hair)
    curve("Side hair highlight",[(s*.18,-.13,2.58),(s*.205,-.15,2.43),(s*.18,-.14,2.28)],.009,hair_hi)
uv("Ponytail tie",(0,.16,2.60),(.055,.055,.05),pink,24,16)
curve("Ponytail",[(0,.16,2.60),(.04,.22,2.53),(.09,.24,2.40),(.11,.20,2.28)],.052,hair)
curve("Ponytail strand",[(.025,.20,2.55),(.08,.255,2.43),(.12,.22,2.30)],.018,hair_hi)

# Arms and legs: smooth lofted tapered segments, shoulders blended by overlap
for s in [-1,1]:
    # Anatomical shoulder transition instead of a detached sphere.
    loft("Shoulder | deltoid",[
      ((s*.27,0,2.015),.105,.125),((s*.34,0,2.005),.135,.135),
      ((s*.405,0,1.955),.115,.12),((s*.435,0,1.89),.092,.105)],skin,32)
    loft("Upper arm",[
      ((s*.39,0,1.93),.105,.105),((s*.435,0,1.83),.098,.095),
      ((s*.48,0,1.69),.078,.078),((s*.50,0,1.60),.068,.068)],skin,32)
    loft("Forearm",[
      ((s*.50,0,1.58),.075,.075),((s*.53,-.005,1.48),.078,.072),
      ((s*.55,-.01,1.36),.055,.058),((s*.55,-.015,1.30),.048,.05)],skin,24)
    uv("Palm",(s*.55,-.018,1.245),(.065,.045,.085),skin,24,16)
    # Five fingers with curved tapered lofts
    for f in range(5):
        fx=s*.55+(f-2)*.025
        z=1.20-abs(f-2)*.006
        curve("Finger",[(fx,-.025,z),(fx+s*.004,-.035,z-.055),(fx+s*.008,-.03,z-.095)],.012 if f in (0,4) else .014,skin)
    curve("Thumb",[(s*.50,-.02,1.27),(s*.46,-.04,1.23),(s*.455,-.035,1.19)],.018,skin)
    # Legs
    loft("Thigh",[
      ((s*.16,0,1.22),.15,.14),((s*.17,0,1.12),.145,.13),
      ((s*.18,0,.94),.115,.11),((s*.18,0,.82),.095,.095)],skin,28)
    # Subtle knee transition, avoiding a detached joint sphere.
    loft("Knee | transition",[
      ((s*.18,0,.87),.102,.098),((s*.18,-.002,.82),.092,.09),
      ((s*.18,0,.77),.086,.085)],skin,32)
    loft("Calf",[
      ((s*.18,0,.78),.09,.09),((s*.18,.005,.68),.095,.09),
      ((s*.18,.01,.49),.075,.075),((s*.18,0,.28),.055,.06),
      ((s*.18,-.01,.20),.06,.07)],skin,28)
    uv("Ankle",(s*.18,-.005,.18),(.062,.07,.07),skin,24,16)
    # Shoes with shaped toe/heel
    uv("Sneaker sole",(s*.18,-.075,.075),(.14,.235,.045),shoe,32,16)
    uv("Sneaker upper",(s*.18,-.09,.13),(.125,.205,.075),white,32,20)
    curve("Shoe lace",[(s*.18-.045,-.265,.17),(s*.18,-.28,.18),(s*.18+.045,-.265,.17)],.006,navy)

# Uniform: fitted jersey shell as loft; shorts with tapered hip/leg openings
jersey=loft("Jersey | fitted shell",[
 ((0,0,1.48),.285,.176),((0,0,1.56),.33,.195),((0,0,1.70),.36,.205),
 ((0,0,1.85),.37,.205),((0,0,1.96),.31,.17),((0,0,2.02),.23,.14)],navy,40)
# Neck opening trim
curve("Neck trim",[(-.14,-.145,2.015),(-.08,-.185,2.035),(0,-.194,2.04),(.08,-.185,2.035),(.14,-.145,2.015)],.014,pink)
# Shoulder piping
for s in [-1,1]:
    curve("Shoulder piping",[(s*.17,-.13,2.01),(s*.27,-.14,1.99),(s*.36,-.10,1.94)],.012,white)
# Jersey number
# Text object front
bpy.ops.object.text_add(location=(0,-.209,1.72),rotation=(pi/2,0,0))
num=bpy.context.object; num.name="Jersey number 07"; num.data.body="07"; num.data.align_x="CENTER"; num.data.size=.105; num.data.extrude=.001; num.data.materials.append(white)
# Shorts
shorts=loft("Shorts | tailored",[
 ((0,0,1.13),.315,.19),((0,0,1.20),.335,.195),((0,0,1.29),.325,.19),
 ((0,0,1.39),.305,.18),((0,0,1.46),.265,.16)],navy,36)
for s in [-1,1]:
    curve("Shorts side stripe",[(s*.27,-.11,1.40),(s*.29,-.13,1.28),(s*.27,-.12,1.16)],.012,pink)

# subtle body contour accents / elbow and knee definition
for s in [-1,1]:
    curve("Knee contour",[(s*.18-.045,-.087,.82),(s*.18,-.094,.84),(s*.18+.045,-.087,.82)],.004,skin_light)

# Fuse intersecting skin volumes into one continuous anatomical surface.
# This removes the visible seams between torso, pelvis, neck, shoulders and limb segments.
skin_prefix=("Body |","Neck","Face | head base","Chin","Nose bridge","Nose tip","Ear","Shoulder | deltoid","Upper arm","Forearm","Palm","Thigh","Knee | transition","Calf","Ankle")
skin_parts=[o for o in bpy.context.scene.objects if o.type=="MESH" and o.name.startswith(skin_prefix)]
bpy.ops.object.select_all(action="DESELECT")
for o in skin_parts: o.select_set(True)
body=bpy.context.view_layer.objects.active=skin_parts[0]
bpy.ops.object.join()
body.name="Organic body"
rem=body.modifiers.new("Anatomical voxel fusion","REMESH")
rem.mode="VOXEL"; rem.voxel_size=0.018; rem.use_smooth_shade=True
bpy.context.view_layer.objects.active=body
bpy.ops.object.modifier_apply(modifier=rem.name)
sm=body.modifiers.new("Surface relaxation","SMOOTH")
sm.factor=1.15; sm.iterations=4
bpy.ops.object.modifier_apply(modifier=sm.name)
for p in body.data.polygons: p.use_smooth=True

# Rig: full humanoid skeleton with fingers; geometry gets conservative nearest-bone weights
arm_data=bpy.data.armatures.new("HeroRig")
rig=bpy.data.objects.new("HeroRig",arm_data); bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig; rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bones=[
 ("root",(0,0,.05),(0,0,1.2),None),
 ("pelvis",(0,0,1.18),(0,0,1.40),"root"),
 ("spine",(0,0,1.40),(0,0,1.88),"pelvis"),
 ("chest",(0,0,1.88),(0,0,2.05),"spine"),
 ("neck",(0,0,2.05),(0,0,2.27),"chest"),
 ("head",(0,0,2.27),(0,0,2.70),"neck")]
for s,side in [(-1,"L"),(1,"R")]:
    bones += [
      ("upper_arm."+side,(s*.34,0,1.97),(s*.50,0,1.60),"chest"),
      ("forearm."+side,(s*.50,0,1.60),(s*.55,0,1.30),"upper_arm."+side),
      ("hand."+side,(s*.55,0,1.30),(s*.55,0,1.19),"forearm."+side),
      ("thigh."+side,(s*.16,0,1.25),(s*.18,0,.81),"pelvis"),
      ("shin."+side,(s*.18,0,.81),(s*.18,0,.20),"thigh."+side),
      ("foot."+side,(s*.18,0,.20),(s*.18,-.18,.08),"shin."+side)]
    for f in range(5):
      x=s*.55+(f-2)*.025
      bones.append(("finger%d.%s"%(f,side),(x,-.02,1.20),(x,-.03,1.11),"hand."+side))
edit={}
for name,headp,tailp,parent in bones:
    b=arm_data.edit_bones.new(name); b.head=headp; b.tail=tailp
    if parent:b.parent=arm_data.edit_bones.get(parent)
bpy.ops.object.mode_set(mode="OBJECT")
# Bind deformable body pieces; clothes/hair remain rigid parented to torso/head to avoid bad auto weights
deform_prefix=("Organic body","Eye","Upper eyelid","Eyebrow","Upper lip","Lower lip","Finger","Thumb")
for ob in list(bpy.context.scene.objects):
    if ob.type!="MESH" or ob==rig: continue
    if ob.name.startswith(deform_prefix):
        ob.parent=rig
        # simple stable nearest region weights: assign by height and lateral side
        groups={b[0]:ob.vertex_groups.new(name=b[0]) for b in bones}
        for v in ob.data.vertices:
            z=v.co.z+ob.location.z
            x=v.co.x+ob.location.x
            if z>2.2: bn="head"
            elif z>2.02: bn="neck"
            elif z>1.82: bn="chest"
            elif z>1.38 and z<=1.82: bn="spine" if z>1.48 else "pelvis"
            elif z>1.27 and abs(x)>.38: bn="upper_arm.L" if x<0 else "upper_arm.R"
            elif z>1.1 and abs(x)<.4: bn="pelvis"
            elif z>.81: bn="thigh.L" if x<0 else "thigh.R"
            elif z>.20: bn="shin.L" if x<0 else "shin.R"
            else: bn="foot.L" if x<0 else "foot.R"
            groups[bn].add([v.index],1.0,"REPLACE")
        mod=ob.modifiers.new("Hero armature","ARMATURE"); mod.object=rig
    else:
        ob.parent=rig
        ob.matrix_parent_inverse=rig.matrix_world.inverted()
# Render setup
def aim(obj, point): obj.rotation_euler=(Vector(point)-obj.location).to_track_quat("-Z","Y").to_euler()
bpy.ops.object.camera_add(location=(4,-8,2.2)); cam=bpy.context.object; cam.name="ReviewCamera"; aim(cam,(0,0,1.38)); cam.data.type="ORTHO"; cam.data.ortho_scale=3.25
scene=bpy.context.scene; scene.camera=cam
scene.render.engine="CYCLES"; scene.cycles.samples=24
# Ubuntu repository Blender may be built without OpenImageDenoiser (OIDN).
# Disable denoising explicitly so headless CI renders remain portable.
scene.cycles.use_denoising=False
scene.render.resolution_x=1400; scene.render.resolution_y=1400; scene.render.resolution_percentage=100
scene.world.color=(.12,.12,.12)
for loc,power,size in [((4,-4,6),900,4),((-4,-2,3),650,3),((0,4,5),1100,3)]:
    bpy.ops.object.light_add(type="AREA",location=loc); l=bpy.context.object; l.data.energy=power; l.data.shape="DISK"; l.data.size=size; aim(l,(0,0,1.4))
# Floor
bpy.ops.mesh.primitive_plane_add(size=200, location=(0,0,-.015)); floor=bpy.context.object; floor.name="Studio floor"; floor.data.materials.append(mat("Floor",(.045,.055,.075),.8))
# Save native file and renders
scene.render.image_settings.file_format="PNG"
scene.render.filepath=os.path.join(OUT,"hero_v2_threequarter.png"); bpy.ops.render.render(write_still=True)
# Front, side, back review views
for label,loc in [("front",(0,-8,2.15)),("side",(8,0,2.15)),("back",(0,8,2.15))]:
    cam.location=loc; aim(cam,(0,0,1.38)); scene.render.filepath=os.path.join(OUT,"hero_v2_"+label+".png")
    bpy.ops.render.render(write_still=True)
# Export GLB excluding camera/lights/floor
bpy.ops.object.select_all(action="DESELECT")
for ob in bpy.context.scene.objects:
    if ob.type in {"MESH","ARMATURE","CURVE","FONT"} and ob.name!="Studio floor":
        ob.select_set(True)
bpy.context.view_layer.objects.active=rig
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,"hero_v2.glb"),export_format="GLB",use_selection=True,export_animations=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,"hero_v2.blend"))
print("HERO_V2_BUILD_OK")

# Rebuild with Blender supplied by Ubuntu runner package.
