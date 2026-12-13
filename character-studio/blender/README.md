# Blender authoring

Use a current stable Blender release and retain the editable .blend as source of truth.

Before export:
- Apply transforms and verify scale.
- Use clean deformation topology at shoulders, elbows, hips and knees.
- Verify armature weights in extreme volleyball poses.
- Pack/embed textures and remove hidden or unused geometry.
- Document skeleton and bone naming.
- Export glTF 2.0 with mesh, armature, materials and required actions.
- Re-import the GLB into a clean scene and inspect it again.

A generated single-view 3D asset is not production-ready until topology, rig and deformation are reviewed.