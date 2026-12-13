#!/usr/bin/env python3
"""Verifica pixel: la traiettoria a terra ATTRAVERSA il personaggio.
1) All'inizio del tracciato (trailStart = coda sotto i piedi della giocatrice
   che ha colpito) deve esserci il PUNTINO D'ORIGINE, sempre luminoso.
2) Lungo il segmento trailStart -> cerchietto devono esserci i puntini
   (spenti dietro la palla, pieni davanti).
Colori attesi (kind): opp=ciano (111,227,255), mine=ambra (255,209,102),
out=rosa (255,94,122). Il puntino d'origine e' a piena luminosita'."""
import json
import math
from PIL import Image

st = json.load(open("/tmp/vd-cross-state.json"))
img = Image.open("/tmp/vd-cross.png").convert("RGB")
W, H = img.size
kind = st["kind"]

def px_of(ndc):
    return ((ndc[0] + 1) / 2 * W, (1 - ndc[1]) / 2 * H)

x0, y0 = px_of(st["trailStart"]["ndc"])   # coda: sotto la giocatrice
x1, y1 = px_of(st["ndc"])                 # cerchietto di atterraggio
fx, fz = st["from"]; lx, lz = st["land"]; bx, bz = st["ball"]
dx, dz = lx - fx, lz - fz
t_ball = ((bx - fx) * dx + (bz - fz) * dz) / ((dx * dx + dz * dz) or 1.0)
print(f"kind={kind}  segmento schermo: ({x0:.0f},{y0:.0f}) -> ({x1:.0f},{y1:.0f}), palla a t={t_ball:.2f}")
print(f"  trailStart mondo=({st['trailStart']['x']},{st['trailStart']['z']}) from=({fx},{fz})")

# predicati colore per puntino PIENO (origine) e, per il ciano, anche spento
def is_col(p, dim_ok=False):
    r, g, b = p
    if kind == "opp":   # ciano: pieno ~(103,209,244) su campo, spento ~(78,148,209)
        if dim_ok:
            return g > 130 and g > r + 40 and b > 120
        return g > 160 and b > 150 and g > r + 50
    if kind == "mine":  # ambra: pieno ~(226,193,114) su campo
        return r > 165 and r > b + 50 and g > 135
    # out: rosa pieno ~(226,96,131) su campo
    return r > 165 and r > g + 60 and r > b + 40

def window_hit(cx, cy, rad, dim_ok=False):
    n = 0
    for ox in range(-rad, rad + 1, 2):
        for oy in range(-rad, rad + 1, 2):
            x, y = int(cx) + ox, int(cy) + oy
            if 0 <= x < W and 0 <= y < H and is_col(img.getpixel((x, y)), dim_ok):
                n += 1
    return n

# ---- 1) puntino d'ORIGINE sotto la giocatrice (coda del tracciato) ----
origin_px = window_hit(x0, y0, 8)
print(f"1) puntini colore {kind} entro ±8px da trailStartNdc: {origin_px}")
ok_origin = origin_px >= 3

# ---- 2) puntini lungo il segmento coda -> cerchietto ----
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
            if 0 <= x < W and 0 <= y < H and is_col(img.getpixel((x, y)), dim_ok=True):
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

merged = []
for c in clusters:
    if merged and c[0] - merged[-1][1] < 0.02:
        merged[-1] = (merged[-1][0], c[1])
    else:
        merged.append(c)

behind = [c for c in merged if c[1] < t_ball - 0.03]
ahead = [c for c in merged if c[0] > t_ball + 0.03]
print(f"2) cluster lungo il tracciato: {len(merged)} (dietro palla: {len(behind)}, davanti: {len(ahead)})")
print(f"   cluster: {[(round(a, 2), round(b, 2)) for a, b in merged[:22]]}")

# ---- 3) il primo cluster parte dalla coda (sotto la giocatrice) ----
seg_px = math.hypot(x1 - x0, y1 - y0)
first_t = merged[0][0] if merged else 1.0
first_px = first_t * seg_px
print(f"3) primo cluster a {first_px:.0f} px da trailStartNdc (segmento lungo {seg_px:.0f} px)")
ok_first = first_px <= 35

min_clusters = 5 if kind == "opp" else 3
ok_line = len(merged) >= min_clusters and len(ahead) >= 2
ok = ok_origin and ok_line and ok_first
print()
print(f"ORIGINE SOTTO LA GIOCATORICE: {'OK' if ok_origin else 'FALLITO'}")
print(f"TRACCIATO CONTINUO: {'OK' if ok_line else 'FALLITO'}")
print(f"PARTE DALLA CODA (personaggio): {'OK' if ok_first else 'FALLITO'}")
print("PIXEL CROSS", "OK" if ok else "FALLITO")
raise SystemExit(0 if ok else 1)
