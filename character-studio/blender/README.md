# Blender authoring

Use a current stable Blender release. Keep the editable .blend as the source of truth.

## Required checks before export

- Apply object transforms and verify real-world scale.
- Use clean deformation topology around shoulders, elbows, hips and knees.
- Apply/verify armature weights; test extreme volleyball poses.
- Pack or embed textures.
- Remove hidden internal geometry and unused objects.
- Name the armature and bones consistently; document any non-standard names.
- Export glTF 2.0 with the active character mesh, armature, materials and required actions.
- Re-import the exported GLB into a clean Blender scene and inspect it again.

Do not use a generated single-view 3D asset as production-ready without topology, rig and deformation review.
