# Character Asset Specification

## Hero asset v1

| Property | Requirement |
|---|---|
| Format | glTF 2.0 binary (.glb) |
| Target | Three.js / WebGL, mobile-first |
| Style | Approved B+C stylized CGI/anime |
| Proportions | Believable adult volleyball athlete |
| Geometry | Coherent watertight body/head surfaces; clean deformation loops |
| Triangles | Target 25k–45k, review exceptions |
| Materials | Prefer 1–3 material slots |
| Textures | Prefer one 2K atlas; compress for delivery |
| Skeleton | Humanoid, stable bone naming |
| Animations | Idle, ready, locomotion, jump, hit, block, land (can be driven by game) |
| Variants | Team palette and jersey number configurable |
| Source | Editable .blend retained |

## Reference consistency

Concept sheets must preserve identical facial identity, hairline, hairstyle, body proportions and uniform construction across all views. A single attractive front portrait is insufficient; the side and back silhouette are mandatory.

## Mobile acceptance

- No real-time hair physics.
- Avoid excessive transparency and layered alpha cards.
- Avoid costly subsurface scattering; approximate skin softness with standard materials and lighting.
- Test on a mid-range Android device before increasing detail.
- Keep the existing procedural model available until the asset passes in-game validation.

## Review package

Every candidate revision includes:
- Front / profile / three-quarter / back.
- Face close-up.
- Neutral pose and arms-up pose.
- In-game 2v2 screenshot at normal camera distance.
- Triangle count, texture dimensions, GLB file size and load time.
