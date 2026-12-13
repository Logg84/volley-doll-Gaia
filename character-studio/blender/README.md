# Approved hero — Blender starter

The approved B+C concept is the fixed art-direction target. This folder contains a deterministic Blender starter generator, not a claim that the final production character is complete.

## Run

Install the current stable Blender desktop release (free/open source), then from the repository root:

```bash
blender -b --python character-studio/blender/build_hero.py
```

Outputs are written to `character-studio/output/`:
- `hero_character.blend` — editable source scene
- `hero_character.glb` — initial glTF export
- `hero_preview.png` — three-quarter studio render
- `hero_front.png`, `hero_side.png`, `hero_back.png` — turnaround review renders

## Important limitations of this first generator pass

- The geometry is a procedural blockout with a voxel-unified skin surface. It is not yet a production sculpt or retopologized deforming mesh.
- Proximity-based starter weights are assigned to the humanoid armature. They must be corrected and validated with pose/deformation tests.
- The face, hairstyle, outfit seams and silhouette need visual refinement against the approved concept.
- The preview/render and GLB have not been generated in this ChatGPT runtime because Blender CLI is not installed here. The PR adds a GitHub Actions Blender build and a structural validation script; its first successful run is still required.

Run `blender -b character-studio/output/hero_character.blend --python character-studio/blender/validate_hero.py` after generation. Do not integrate this GLB into the live game or generate the roster from it until the model passes the review gate in `../ASSET-SPEC.md` and the approved concept has been checked visually.
