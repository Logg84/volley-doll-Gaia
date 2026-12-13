# Blender authoring

Use a current stable Blender release. Blender is free and open source. Keep the editable .blend as the source of truth.

## Authoring order

1. Block out the full-body silhouette against the approved concept.
2. Sculpt/refine the head and face identity before detailing the outfit.
3. Build clean, deformable body topology around shoulders, elbows, hips and knees.
4. Create hair as sculpted locks with a readable silhouette; avoid a spherical helmet shape.
5. Add fitted volleyball uniform, knee pads and shoes as clean separate components where useful.
6. Build a humanoid armature and test weights in volleyball poses.
7. Apply restrained PBR materials and a mobile-friendly texture atlas.

## Required checks before export

- Apply object transforms and verify real-world scale.
- Verify armature weights; test arms overhead, lateral movement, jump/landing and knee bend.
- Pack or embed textures.
- Remove hidden internal geometry and unused objects.
- Name the armature and bones consistently; document non-standard names.
- Export glTF 2.0 with the active character mesh, armature, materials and required actions.
- Re-import the exported GLB into a clean Blender scene and inspect it again.

Do not use a generated single-view 3D asset as production-ready without topology, rig and deformation review. Do not commit placeholder files.

## Free tool policy

Use Blender and other verified free/open-source desktop tools only. No paid generation service, subscription, API credits or commercial plugin.
