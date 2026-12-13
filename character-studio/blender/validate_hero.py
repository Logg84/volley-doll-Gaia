"""Validate the generated hero .blend scene and exported GLB."""
import bpy
import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "output"))
rig = bpy.data.objects.get("HeroRig")
assert rig is not None and rig.type == "ARMATURE", "HeroRig armature missing"
required_bones = {
    "root", "spine", "chest", "neck", "head",
    "thigh.L", "shin.L", "upper_arm.L", "forearm.L",
    "thigh.R", "shin.R", "upper_arm.R", "forearm.R",
}
missing = required_bones.difference({bone.name for bone in rig.data.bones})
assert not missing, "Missing bones: " + ", ".join(sorted(missing))

body = bpy.data.objects.get("Body | unified organic skin")
assert body is not None and body.type == "MESH", "Unified organic skin mesh missing"
assert any(mod.type == "ARMATURE" and mod.object == rig for mod in body.modifiers), "Body mesh is not bound to HeroRig"

character_meshes = [
    obj for obj in bpy.context.scene.objects
    if obj.type == "MESH" and obj.name != "Studio floor"
]
assert character_meshes, "No character meshes found"
unbound = []
unweighted = []
triangles = 0
for obj in character_meshes:
    if not any(mod.type == "ARMATURE" and mod.object == rig for mod in obj.modifiers):
        unbound.append(obj.name)
    if not obj.vertex_groups:
        unweighted.append(obj.name)
    triangles += sum(max(0, len(poly.vertices) - 2) for poly in obj.data.polygons)

assert not unbound, "Meshes without armature modifier: " + ", ".join(unbound)
assert not unweighted, "Meshes without vertex groups: " + ", ".join(unweighted)

glb = os.path.join(ROOT, "hero_character.glb")
assert os.path.isfile(glb) and os.path.getsize(glb) > 1024, "GLB missing or unexpectedly small"
print("HERO_VALIDATION_OK")
print("Character meshes:", len(character_meshes))
print("Approximate triangles:", triangles)
print("Rig bones:", len(rig.data.bones))
print("GLB bytes:", os.path.getsize(glb))
