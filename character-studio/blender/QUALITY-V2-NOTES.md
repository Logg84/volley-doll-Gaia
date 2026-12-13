# Quality pass v2 — first mesh iteration

- Base body is now rendered as skin; jersey and shorts are independent garment meshes rather than painted regions of the body.
- Shorts use a separate darker fabric material to improve garment separation.
- Hair gains a continuous rear volume behind the scalp cap.
- Volleyball shoes now have a reduced upper, separate sole and three visible lace bars.
- This is an experimental pass. The generated render must be visually checked before further changes; the model is not approved.

- Second geometry pass: fit jersey and shorts shells to the body's asymmetric local Y depth; use full circumferential leg shells for shorts; enlarge rear hair volume; reduce shoe and sole dimensions.

- Third geometry pass: clothing now duplicates the actual MPFB2 body surface, offsets it slightly, copies the skinning weights and adds a small Solidify thickness. This replaces rigid ellipse shells that failed to conform to the torso and hips.

- Fourth geometry pass: smooth subdivision on fitted garments; added a shaped ponytail and longer face-framing locks; raised and thickened shoe lace geometry.
