#!/usr/bin/env python3
"""Verifica pixel dei cerchietti di atterraggio negli screenshot del test vd-opp.
NDC → pixel (canvas a tutto schermo 1280x800). Il dot centrale (opacità 1)
deve matchare il colore pieno; ammettiamo un raggio di ricerca di 5 px per
l'antialias. Distanza EUCLIDEA (assoluta!), non firmata."""
import json
import math
from PIL import Image

states = json.load(open("/tmp/vd-opp-states.json"))
W, H = 1280, 800

def check(name, path, snap, target, tol):
    img = Image.open(path).convert("RGB")
    assert img.size == (W, H), f"{name}: dimensioni {img.size}"
    cx = (snap["ndc"][0] + 1) / 2 * W
    cy = (1 - snap["ndc"][1]) / 2 * H
    best, best_pos = 1e9, None
    for dx in range(-5, 6):
        for dy in range(-5, 6):
            x, y = int(cx) + dx, int(cy) + dy
            if not (0 <= x < W and 0 <= y < H):
                continue
            px = img.getpixel((x, y))
            d = math.dist(px, target)
            if d < best:
                best, best_pos = d, px
    ok = best <= tol
    print(f"{name}: centro=({cx:.0f},{cy:.0f}) miglior pixel={best_pos} atteso={tuple(target)} dist={best:.1f} (toll. {tol}) → {'OK' if ok else 'NO'}")
    return ok

# opp: dot ciano pieno (111,227,255); tolleranza ampia perché lontano dalla
# camera il dot è piccolo e l'antialias lo miscela con l'anello bianco sotto
ok = check("opp ciano (dot)", "/tmp/vd-opp-ciano.png", states["opp"], (111, 227, 255), 90)
# mine: dot ambra pieno (255,209,102) — verificato a colori ESATTI
ok &= check("mine ambra (dot)", "/tmp/vd-mine-ambra.png", states["mine"], (255, 209, 102), 40)
# anello bianco esterno presente in opp (un pixel sopra il centro)
img = Image.open("/tmp/vd-opp-ciano.png").convert("RGB")
cx, cy = int((states["opp"]["ndc"][0] + 1) / 2 * W), int((1 - states["opp"]["ndc"][1]) / 2 * H)
white_found = any(
    math.dist(img.getpixel((cx + dx, cy + dy)), (235, 238, 242)) < 45
    for dx in range(-9, 10) for dy in range(-9, 10)
)
print(f"opp anello bianco: {'presente' if white_found else 'ASSENTE'} → {'OK' if white_found else 'NO'}")
ok &= white_found

print("PIXEL", "OK ✓" if ok else "FALLITO ✗")
raise SystemExit(0 if ok else 1)
