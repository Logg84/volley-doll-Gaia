# VolleyDolls Character Studio

An isolated character-art workstream inside the game repository. This is not a game rewrite: it produces and validates a production-ready character asset independently before integration.

## Why a separate workstream

The procedural model in `volleydoll/src/game/doll.ts` has reached a visual ceiling. More spheres, capsules and tubes will not deliver the approved B+C look. The production character must be a coherent, deformable mesh.

## Approved B+C target

- Premium stylized 3D / anime-CGI blend; believable adult volleyball-athlete proportions, not chibi.
- Refined expressive face, slightly stylized eyes, integrated jaw/cheeks/nose/ears.
- Groomed layered hair with a readable front/side/back silhouette.
- Athletic body, natural shoulder/hip transitions, clean hands and feet.
- Modern fitted uniform, knee pads and shoes; team colors and number configurable.
- Soft cinematic lighting and appealing skin/fabric materials.

## Pipeline

1. Lock a consistent front/side/three-quarter/back concept sheet.
2. Create one coherent body/head mesh with deformation-friendly topology.
3. Build a humanoid rig and test arms overhead, lateral movement, jump/landing and knee bends.
4. Create lightweight PBR materials and atlased textures.
5. Optimize for mobile: target 25k–45k triangles, limited material slots, no real-time hair simulation.
6. Export GLB/glTF 2.0 and retain editable Blender source.
7. Validate the exported model in the actual Three.js scene at gameplay distance.
8. Obtain user approval of the hero sample before creating the roster or merging runtime integration.

## Deliverables

- `volley-athlete-base.glb` and editable `.blend`.
- Front, side, three-quarter and back renders; face close-up; in-game 2v2 view.
- Manifest with scale, skeleton, material slots, texture sizes, triangle count, file size and export settings.

## Runtime integration

The game consumes the asset through a small adapter exposing load/dispose, root transform, named animation actions (idle, ready, move, jump, hit, block, land), and team palette/jersey number overrides. Keep the procedural doll as a temporary fallback until the GLB passes in-game validation. Camera-motion tracking must not depend on facial rigging.

## Quality gates

- No visible assembly of primitive shapes or disconnected anatomy.
- Face and hair read well from front, side, back and gameplay distance.
- Adult athletic proportions; no toy/chibi silhouette.
- No obvious shoulder, elbow, hip or knee deformation collapse.
- Team colors and jersey number configurable.
- GLB loads without console errors and meets mobile performance budget.
- User approves the sample before roster rollout.

## Current status

Art direction B+C approved. Asset pipeline specified. No production GLB has yet been generated or approved.