# VolleyDolls Character Studio

Standalone character-art workstream for producing the B+C volleyball athletes as production-ready 3D assets.

This is an isolated asset project inside the game repository, not a rewrite of the game. It can be developed and visually approved independently before its GLB output is connected to gameplay.

## Why this exists

The current procedural character in `volleydoll/src/game/doll.ts` is useful as a temporary fallback, but its primitive-based construction has reached a visual ceiling. Repeatedly adding spheres, capsules and tubes will not deliver the approved B+C look. The production character must be authored as a coherent, deformable mesh.

## Approved visual target

- Premium stylized 3D / anime-CGI blend; believable athletic human proportions, not chibi.
- Expressive, refined face; eyes slightly stylized but not oversized or protruding.
- Sculpted jaw, cheeks, nose and ears integrated into the head.
- Layered, groomed hair with coherent silhouette and readable locks.
- Athletic volleyball body, natural shoulder/hip transitions, clean hands and feet.
- Modern fitted volleyball uniform, knee pads and shoes; configurable team colors and number.
- Soft cinematic lighting, appealing skin and fabric materials.
- The sample player is the visual gate. Do not generate the full roster until the sample is approved.

## Deliverables

The first approved sample must include:
1. `volley-athlete-base.glb` — optimized, rigged, humanoid model.
2. `volley-athlete-base.blend` — editable Blender source.
3. Front, side, three-quarter and back turntable renders.
4. Face close-up and in-game scale render.
5. A short asset manifest documenting scale, skeleton, material slots, texture sizes, polygon count and export settings.

## Pipeline

1. **Concept lock** — produce front/side/three-quarter visual sheets from the B+C brief. Preserve the same identity across views.
2. **Mesh creation** — create one coherent body/head mesh with clean topology; separate hair, uniform, pads and shoes only where useful for rigging/materials.
3. **Rig** — humanoid skeleton with consistent bone naming and shoulders, elbows, wrists, hips, knees, ankles, fingers; include facial bones or blendshapes only if affordable.
4. **Skinning** — test neutral pose, arms overhead, lateral movement, jump/landing and knee bend.
5. **Materials** — PBR-compatible skin, hair, fabric, rubber and shoe materials; use atlased textures and restrained shader complexity.
6. **Optimization** — target mobile first: 25k–45k triangles for the hero character, one 2K atlas where practical, limited material slots, no expensive real-time hair simulation.
7. **Export** — GLB/glTF 2.0, meters, Y-up export settings handled consistently, embedded textures, animations separated or included only when justified.
8. **Validation** — render in the actual Three.js scene at gameplay distance and inspect front/side/back, lighting, silhouette, deformation and mobile frame time.
9. **Integration** — add a GLTF loader adapter behind the existing character interface. Keep the procedural doll only as a temporary fallback until the GLB is proven.

## Quality gates (must all pass)

- No visible sphere/capsule assembly or disconnected anatomy.
- Face reads clearly and attractively from gameplay camera distance.
- Hair silhouette works from front, side and back.
- Body proportions read as an adult athlete, not a toy.
- Rig deformation has no obvious collapsing shoulders, elbows, hips or knees.
- Team colors, jersey number and player identity can be changed without remodelling.
- GLB loads without console errors and stays within the mobile performance budget.
- User approves the sample screenshots before roster production or merge.

## Runtime integration contract

The game must consume the model through a small adapter, not know about Blender authoring details. The adapter should expose:
- load/dispose;
- root transform and player scale;
- named animation actions (idle, ready, move, jump, hit, block, land);
- team palette / jersey number material overrides;
- optional face-camera landmarks only if a compatible facial rig exists.

The first delivery may use the existing game animation system driving a humanoid skeleton. Do not make camera-motion tracking depend on facial rigging.

## Asset layout

```
character-studio/
  README.md
  ASSET-SPEC.md
  blender/
    README.md
  references/
    README.md
volleydoll/public/models/characters/
  .gitkeep
```

Binary source and exported assets are added only after the actual model has been generated and inspected. Never commit placeholder GLBs or claim an asset exists before it does.

## Current status

- B+C art direction approved by the user.
- Existing procedural PR is retained as a reference/temporary fallback only.
- New isolated asset pipeline established.
- No production GLB has been generated or approved yet.
