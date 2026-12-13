#!/usr/bin/env python3
"""Verifica pixel del tracciato puntinato: lungo il segmento proiettato
(fromNdc -> ndc) devono esserci i puntini del percorso. Quelli A CAPO della
palla (gia' volati) sono spenti (~0.42x colore), quelli avanti pieni.
Con kind=opp (ciano): pieno ~ (103,208,244), spento ~ (47,95,107),
campo blu ~ (59,105,183). Cerchiamo cluster di pixel 'ciano' lungo la linea."""
import json
import math
from PIL import Image

st = json.load(open("/tmp/vd-track-state.json"))
img = Image.open("/tmp/vd-track.png").convert("RGB")
W, H = img.size

def px_of(ndc):
    return ((ndc[0] + 1) / 2 * W, (1 - ndc[1]) / 2 * H)

x0, y0 = px_of(st["fromNdc"])
x1, y1 = px_of(st["ndc"])
bx, bz = st["ball"]
# posizione della palla lungo il segmento (0..1) per separare spenti/pieni
fx, fz = st["from"]; lx, lz = st["land"]
dx, dz = lx - fx, lz - fz
t_ball = ((bx - fx) * dx + (bz - fz) * dz) / ((dx * dx + dz * dz) or 1.0)
print(f"segmento schermo: ({x0:.0f},{y0:.0f}) -> ({x1:.0f},{y1:.0f}), palla a t={t_ball:.2f}")

def is_cyan(p):
    r, g, b = p
    return g > 130 and g > r + 40 and b > 120  # ciano pieno o spento

# campiona lungo la linea con quartini 5x5
clusters = []
cur = None
n_steps = int(math.hypot(x1 - x0, y1 - y0) / 2)
for i in range(n_steps + 1):
    t = i / max(1, n_steps)
    sx, sy = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t
    hit = False
    for ox in range(-3, 4, 2):
        for oy in range(-3, 4, 2):
            x, y = int(sx) + ox, int(sy) + oy
            if 0 <= x < W and 0 <= y < H and is_cyan(img.getpixel((x, y))):
                hit = True
                break
        if hit:
            break
    if hit:
        if cur is None:
            cur = [t, t]
        else:
            cur[1] = t
    else:
        if cur is not None:
            clusters.append(tuple(cur))
            cur = None
if cur is not None:
    clusters.append(tuple(cur))

# unisce cluster separati da meno di 3 pixel-campione
merged = []
for c in clusters:
    if merged and c[0] - merged[-1][1] < 0.02:
        merged[-1] = (merged[-1][0], c[1])
    else:
        merged.append(c)

behind = [c for c in merged if c[1] < t_ball - 0.03]
ahead = [c for c in merged if c[0] > t_ball + 0.03]
print(f"cluster ciano trovati: {len(merged)} (aspettati ~10-16 puntini)")
print(f"  dietro la palla (spenti): {len(behind)}  |  davanti (pieni): {len(ahead)}")
print(f"  cluster: {[(round(a,2), round(b,2)) for a, b in merged[:20]]}")

ok = len(merged) >= 5 and len(behind) >= 2 and len(ahead) >= 2
print("PIXEL TRACK", "OK" if ok else "FALLITO",
      f"(>=5 cluster totali, >=2 dietro, >=2 davanti)")
raise SystemExit(0 if ok else 1)
