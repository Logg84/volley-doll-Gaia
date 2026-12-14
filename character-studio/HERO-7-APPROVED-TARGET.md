# VolleyDolls — Hero #7 approved visual target

Status: visual direction approved by the project owner on 2026-12-14. This is the binding art target for the first 3D player.

## Approved appearance
- Adult female volleyball athlete; evolved cartoon 3D + anime 3D, polished and expressive rather than chibi.
- Long chestnut-brown hair in a high ponytail, layered strands and natural volume.
- Refined face, expressive eyes with restrained anime proportions, natural athletic proportions.
- Navy volleyball kit with vivid pink side panels, white number 7 and VolleyDolls identity.
- White forearm sleeves, white knee pads and white/pink indoor volleyball shoes.
- Confident, friendly, competitive personality.

## Required deliverable
A real editable Blender scene and a skinned GLB that can replace the current hero only after review. Concept renders alone are not geometry and must never be treated as a playable character.

## Integration contract
- Preserve the existing game rig contract and bone names required by `volleydoll/src/game/heroModel.ts`: pelvis, spine_01/02/03, head, upperarm_l/r, lowerarm_l/r, hand_l/r, thigh_l/r, calf_l/r, foot_l/r.
- Preserve the current height normalization and root-at-feet convention.
- Keep meshes/materials named for the existing roster system where appropriate; number 7 and the navy/pink uniform are the approved champion defaults.
- Keep the current in-game character as fallback. Test candidate behind an explicit preview switch; do not silently replace production.
- Deliver GLB, editable BLEND, front/side/back/three-quarter/face renders, and a volleyball-pose deformation check.

## Work sequence
1. Inspect and refine the current hero-v3 asset/generator, not the rejected raw MPFB or VRM prototypes.
2. Build refined hair, face, fitted jersey/shorts, knee pads and shoes.
3. Validate skinning and deformations in ready, receive, set, spike and landing poses.
4. Export GLB and run typecheck, unit tests, production build and in-browser 2v2 loading checks.
5. Publish a preview build for owner approval. Do not merge or create other players before explicit approval.

## Verified status — 2026-12-14
- A generated Hero #7 candidate exists: GLB (~3.89 MB) and editable BLEND (~8.9 MB), plus front, side, back, three-quarter and face renders. The successful GitHub Actions run is #9, run ID 49381187639.
- That push run completed the Blender/MPFB2 generation and published `volleydoll/public/models/hero-candidate.glb` to the isolated feature branch. It did not alter `main`.
- The render shows the intended navy/pink number-7 kit, chestnut ponytail, refined face, knee pads and shoes. The white forearm sleeves in the approved target are not yet present; the hand/arm pose and hair scalp/ponytail transition also need refinement.
- The model is wired behind `?hero=candidate`, but a deployed, browser-tested preview and volleyball-pose deformation validation are not yet verified.
- A later pull-request workflow attempt returned `action_required` and produced no jobs/artifacts. The successful run above remains the source of the generated candidate.
- Owner validation received on 2026-12-14: the game and Hero #7 avatar are approved. Hero #7 is now the default model in the appearance editor and match scenes on the feature preview branch. The previous model remains available with `?hero=legacy` for comparison. The production `main` branch is still unchanged.


## Editor integration — 2026-12-14
- `heroModel.ts` now loads `public/models/hero-candidate.glb` by default, so the same Hero #7 appears in the Camerino (`EditorScreen` / `DollPreview`) and during matches. The old model is selectable only via `?hero=legacy`.
- Browser smoke test extended to open the Camerino first and require a successful Hero 7 model load before proceeding to 2v2 gameplay; a dedicated editor screenshot is captured.
- Changes remain on `feat/volleydolls-number7-hero`; no merge to `main` performed.
