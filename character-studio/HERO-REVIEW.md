# Hero model review — 2026-12-13

## Generated asset audit

The Blender 4.2 workflow completed successfully on the current hero branch and produced:
- `hero_character.blend`
- `hero_character.glb`
- front, side, back and three-quarter PNG renders

The generated files were downloaded and the three-quarter render was visually inspected.

## Current decision

**NOT APPROVED — DO NOT INTEGRATE INTO THE GAME.**

The current result is a useful technical proof that Blender generation and GLB export work, but it is still a procedural blockout and does not meet the approved B+C concept.

Observed visual blockers:
- Face reads as a simple toy-like/anime placeholder; eye geometry is oversized and facial planes lack refinement.
- Hair is built from a small number of capsule/sphere volumes; silhouette and individual locks are not convincing.
- Torso and uniform read as simple stacked shells; visible gaps/intersections appear around shoulders, waist and shorts.
- Hands, feet, knees and limbs are still primitive-like and lack volleyball-athlete anatomical refinement.
- Overall silhouette and material finish are not at the approved concept quality.

## Required next iteration

1. Replace primitive facial features with a deliberately shaped head/face mesh: eyelids, eye sockets, cheek planes, jaw/chin, nose and lips must read as one coherent stylized human face.
2. Build hair as designed mesh masses with layered tapered locks and a coherent hairline; no visible capsule-like strands.
3. Rework the body silhouette as an adult athletic volleyball player, with smooth shoulder/arm transitions, waist/hips, legs and hands.
4. Rebuild jersey and shorts as fitted garment meshes following the body, with clean hems, collar, armholes, side panels and restrained coral/white details.
5. Remove visible intersections, floating pieces and gaps in all four review angles.
6. Add corrective deformation checks for arms overhead, lateral reach, jump/landing and knee bend before calling the rig acceptable.
7. Re-export and re-import the GLB in a clean Blender scene; verify materials, armature and mesh integrity.

## Acceptance gate

- [ ] Visual match to the approved B+C concept in front, side, three-quarter and back views.
- [ ] Face, hair, body and uniform no longer read as primitive blockout geometry.
- [ ] No visible gaps, floating parts or obvious intersections.
- [ ] Rig deforms correctly in the required volleyball poses.
- [ ] GLB re-import check passes.
- [ ] Mobile geometry/material budget checked.
- [ ] User approves the hero model.

Only after all gates pass may the hero GLB be integrated into Three.js. Do not create roster variants before approval.
