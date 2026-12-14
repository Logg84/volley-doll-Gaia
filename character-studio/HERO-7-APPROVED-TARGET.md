# VolleyDolls — Hero #7 approved visual target

Status: visual direction approved by the project owner on 2026-12-14. This is an art target, not a production 3D asset.

## Approved appearance
- Adult female volleyball athlete; evolved cartoon 3D + anime 3D, polished and expressive rather than chibi.
- Long chestnut-brown hair in a high ponytail, layered strands and natural volume.
- Refined face, expressive eyes with restrained anime proportions, natural athletic proportions.
- Navy volleyball kit with vivid pink side panels, white number 7 and VolleyDolls identity.
- White forearm sleeves, white knee pads and white/pink indoor volleyball shoes.
- Confident, friendly, competitive personality.

## Required deliverable
A real editable Blender scene and a skinned GLB that can replace the current hero only after review. The generated concept render is not geometry and must never be treated as a playable character.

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

## Honest status
At this commit, only the implementation brief is added. No new playable model has been generated or integrated yet.
