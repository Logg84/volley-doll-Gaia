# Character Asset Specification

| Property | Requirement |
|---|---|
| Format | glTF 2.0 binary (.glb) |
| Target | Three.js / WebGL, mobile-first |
| Style | Approved B+C stylized CGI/anime |
| Proportions | Believable adult volleyball athlete |
| Geometry | Coherent body/head surfaces; clean deformation loops |
| Triangles | Target 25k–45k |
| Materials | Prefer 1–3 slots |
| Textures | Prefer one 2K atlas, compressed for delivery |
| Skeleton | Humanoid, documented bone naming |
| Animations | Idle, ready, move, jump, hit, block, land |
| Variants | Team palette and jersey number configurable |
| Source | Editable Blender project retained |

## Consistency

All concept views must preserve facial identity, hairline, hairstyle, body proportions and uniform construction. A front portrait alone is insufficient.

## Mobile acceptance

No real-time hair physics; avoid costly transparency and layered alpha cards; approximate skin softness with standard materials and lighting. Test on a mid-range Android device before increasing detail. Keep the procedural model as fallback until validated.

## Review package

Front/profile/three-quarter/back, face close-up, neutral and arms-up poses, in-game 2v2 screenshot, triangle count, texture dimensions, GLB size and load time.