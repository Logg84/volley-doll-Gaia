# Hero character quality pass — v2

## Current baseline
The MPFB2 candidate loads in the playable build, but its appearance is not approved. The current generator relies on simple shell meshes, tubular hair strands and ellipsoid shoes; this produces a bodysuit silhouette, rudimentary hairstyle and oversized footwear.

## Non-negotiable art direction
Use the approved B+C reference: evolved cartoon 3D + anime 3D; athletic adult volleyball player; refined expressive face with restrained eye proportions; deliberate hairstyle with layered masses and shaped locks; modern fitted jersey and separate shorts; recognizable indoor volleyball shoes. Do not create additional characters until the hero is approved.

## Required modeling changes
1. Replace the hair cap + six tube locks with a coherent hairstyle: scalp-conforming cap, layered back mass, side locks with tapered silhouette, shaped fringe, parting and hairline. Avoid simple round tubes.
2. Replace the torso ring shell with a fitted jersey mesh following the body surface. Keep neck opening, armholes and hem readable; add sleeves/shoulder panels and contrasting seam/trim geometry. The jersey must not merge visually with shorts.
3. Rebuild shorts as two fitted leg panels with a visible crotch separation, leg openings, waistband and side piping. Avoid skirt-like or continuous body appearance.
4. Rebuild shoes from a shaped upper and distinct sole/toe cap; reduce width/height and align to foot bones. They must read as volleyball shoes, not blobs.
5. Refine hands/feet and shoulder, armpit, hip and garment transitions; avoid intersections and detached pieces.
6. Keep meshes separate and skinned to the correct bones. Export GLB and save the editable Blender file.

## Acceptance checks
- Render front, side, back, face close-up and three-quarter views under consistent lighting.
- Compare against the approved B+C reference and the archived v1 screenshots.
- Check silhouette and garment separation at full-body scale, not only close-up.
- Check deformation in neutral stance and a volleyball pose.
- Do not replace the live game's GLB until visual review and explicit user approval.

## Constraints
Free/open-source tooling only. Blender + MPFB2 + glTF/GLB. Keep mobile performance in mind. MPFB2 is a base mesh, not the finished character.
