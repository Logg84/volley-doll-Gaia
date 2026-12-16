#!/usr/bin/env python3
"""Veste un modello VRoid CC0 (VRM 0.x) con la divisa VolleyDolls.

Uso: python3 dress.py Victoria_Rubin.vrm campione-vrm.glb
Dipinge la divisa sulla texture del corpo, ammorbidisce le forme sotto il tessuto,
ricolora capelli e occhi, toglie abiti e scarpe originali e riduce le texture.
"""
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont

src, dst = sys.argv[1], sys.argv[2]
raw = open(src, "rb").read()
n = struct.unpack("<I", raw[12:16])[0]
J = json.loads(raw[20:20 + n])
BIN = bytearray(raw[28 + n:])
vrm = J["extensions"]["VRM"]
assert vrm["meta"]["licenseName"] == "CC0", "solo modelli CC0"

CT = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}

def view(i):
    a = J["accessors"][i]; bv = J["bufferViews"][a["bufferView"]]
    dt, c = CT[a["componentType"]], NC[a["type"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride") or np.dtype(dt).itemsize * c
    return np.ndarray((a["count"], c), dt, BIN, off, (stride, np.dtype(dt).itemsize))

# posizioni delle ossa nello spazio del modello (VRM 0.x guarda verso -Z)
parent = {ch: i for i, nd in enumerate(J["nodes"]) for ch in nd.get("children", [])}
def world(i):
    p = np.zeros(3)
    while i is not None:
        p += J["nodes"][i].get("translation", [0, 0, 0]); i = parent.get(i)
    return p
human = {b["bone"]: b["node"] for b in vrm["humanoid"]["humanBones"]}
B = {k: world(v) for k, v in human.items()}

mats = J["materials"]
body_prims = [p for m in J["meshes"] for p in m["primitives"] if "_Body_00_SKIN" in mats[p["material"]]["name"]]
pos_acc = {p["attributes"]["POSITION"] for p in body_prims}
assert len(pos_acc) == 1, "corpo con attributi condivisi atteso"
att = body_prims[0]["attributes"]
P = view(att["POSITION"]); N = view(att["NORMAL"]); UV = view(att["TEXCOORD_0"])
F = np.concatenate([view(p["indices"]).reshape(-1, 3) for p in body_prims]).astype(int)
pos = P.astype(np.float64).copy()

hipY, neckY = B["hips"][1], B["neck"][1]
kneeY, ankleY = B["leftLowerLeg"][1], B["leftFoot"][1]
thighY = B["leftUpperLeg"][1]
armX, elbowX = abs(B["leftUpperArm"][0]), abs(B["leftLowerArm"][0])
waist = hipY + 0.055
short_end = thighY - 0.36 * (thighY - kneeY)
sleeve_end = armX + 0.42 * (elbowX - armX)
pad_lo, pad_hi = kneeY - 0.062, kneeY + 0.062
sock_hi = ankleY + 0.52 * (kneeY - ankleY)
shoe_hi = ankleY + 0.035

def regions(q):
    x, y = np.abs(q[..., 0]), q[..., 1]
    arm = (x > armX) & (y > B["spine"][1])
    return {
        "jersey": (y > waist) & ((~arm & (y < neckY + 0.012)) | (arm & (x < sleeve_end))),
        "shorts": (y <= waist) & (y > short_end),
        "pad": (y > pad_lo) & (y < pad_hi),
        "sock": (y <= sock_hi) & (y > shoe_hi),
        "shoe": y <= shoe_hi,
        "arm": arm,
    }

# ---- forme sotto il tessuto: lisciatura + spessore (vertici duplicati saldati) ----
_, weld = np.unique(np.round(pos, 5), axis=0, return_inverse=True)
nw = weld.max() + 1
wp = np.zeros((nw, 3)); wp[weld] = pos
edges = np.unique(np.sort(np.concatenate([weld[F[:, [0, 1]]], weld[F[:, [1, 2]]], weld[F[:, [2, 0]]]]), 1), axis=0)
edges = edges[edges[:, 0] != edges[:, 1]]
r = regions(wp)

def smooth(p, mask, iters):
    w = mask.astype(float)[:, None] * 0.6
    for _ in range(iters):
        s = np.zeros_like(p); c = np.zeros((len(p), 1))
        for a, b in ((0, 1), (1, 0)):
            np.add.at(s, edges[:, a], p[edges[:, b]]); np.add.at(c, edges[:, a], 1)
        p = p + w * (s / np.maximum(c, 1) - p)
    return p

def vnormals(p):
    t = p[weld[F]]
    fn = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    out = np.zeros_like(p)
    for k in range(3):
        np.add.at(out, weld[F[:, k]], fn)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)

torso = r["jersey"] & ~r["arm"] & (wp[:, 1] < neckY - 0.05)
# busto compresso come sotto un reggiseno sportivo (il davanti e verso -Z)
start = wp.copy()
# oltre la linea vita-scollo la sporgenza viene ridotta a meno di meta
def front_z(y):
    band = torso & (np.abs(wp[:, 1] - y) < 0.015) & (np.abs(wp[:, 0]) < 0.09)
    return wp[band, 2].min()
y0, y1 = B["spine"][1] + 0.02, neckY - 0.09
line = np.interp(wp[:, 1], [y0, y1], [front_z(y0), front_z(y1)])
inside = torso & (wp[:, 1] > y0) & (wp[:, 1] < y1)
excess = np.maximum(line - wp[:, 2], 0) * inside
start[:, 2] += 0.9 * excess
print("sporgenza massima (m):", round(float(excess.max()), 3))
new = smooth(start, torso, 30)
new = smooth(new, r["shorts"] & (wp[:, 1] < waist - 0.03), 4)
nr = vnormals(new)
src_n = np.zeros((nw, 3)); src_n[weld] = N
if np.mean(np.sum(nr * src_n, 1)) < 0:
    nr = -nr
thick = np.zeros(nw)
for key, t in (("jersey", 0.008), ("shorts", 0.006), ("sock", 0.003), ("pad", 0.011), ("shoe", 0.003)):
    thick[r[key]] = t
thick = smooth(np.repeat(thick[:, None], 3, 1), np.ones(nw, bool), 1)[:, 0]
new = new + nr * thick[:, None]
new[:, 1] = np.maximum(new[:, 1], 0.0)
nr2 = vnormals(new)
if np.mean(np.sum(nr2 * src_n, 1)) < 0:
    nr2 = -nr2
moved = (np.linalg.norm(new - wp, axis=1) > 1e-4)[weld]
P[moved] = new[weld][moved]
N[moved] = nr2[weld][moved]
P_acc = J["accessors"][att["POSITION"]]
P_acc["min"], P_acc["max"] = P.min(0).tolist(), P.max(0).tolist()

# ---- divisa dipinta sulla texture del corpo ----
def image_bytes(i):
    bv = J["bufferViews"][J["images"][i]["bufferView"]]
    return bytes(BIN[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
def img_of(mat):
    return J["textures"][mats[mat]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]["source"]
replaced = {}

body_img = img_of(body_prims[0]["material"])
tex = np.array(Image.open(io.BytesIO(image_bytes(body_img))).convert("RGBA")).astype(np.float64)
size = 1024
tex = np.array(Image.fromarray(tex.astype(np.uint8)).resize((size, size), Image.LANCZOS)).astype(np.float64)

NAVY, AZURE, CORAL = (30, 45, 92), (92, 184, 240), (242, 102, 84)
WHITE, NAVY_D = (240, 242, 246), (20, 30, 64)

def number_mask(text, h):
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 200)
    box = font.getbbox(text)
    im = Image.new("L", (box[2] - box[0], box[3] - box[1]), 0)
    ImageDraw.Draw(im).text((-box[0], -box[1]), text, 255, font=font)
    return np.array(im) > 127, h * im.width / im.height
digit, dw = number_mask("7", 0.11)
chestY = hipY + 0.70 * (neckY - hipY)

def paint(q, nq):
    """colore per texel dalla posizione a riposo q (k,3) e dalla normale nq"""
    g = regions(q)
    x, y = q[:, 0], q[:, 1]
    col = np.zeros((len(q), 3)); hit = np.zeros(len(q), bool)
    def put(m, c):
        col[m] = c; hit[m] = True
    j = g["jersey"]
    put(j, NAVY)
    put(j & ~g["arm"] & (np.abs(nq[:, 0]) > 0.86) & (y < B["leftUpperArm"][1] - 0.07), AZURE)
    put(j & g["arm"] & (np.abs(x) > sleeve_end - 0.018), AZURE)
    neck_r = np.hypot(x, q[:, 2] - B["neck"][2])
    put(j & ~g["arm"] & (y > neckY - 0.022) & (neck_r < 0.085), CORAL)
    put(g["shorts"], NAVY_D)
    put(g["shorts"] & (y > waist - 0.022), AZURE)
    put(g["shorts"] & (y < short_end + 0.012), CORAL)
    put(g["sock"], WHITE)
    put(g["sock"] & (y > sock_hi - 0.022) & (y < sock_hi - 0.010), CORAL)
    put(g["sock"] & (y > sock_hi - 0.040) & (y < sock_hi - 0.030), AZURE)
    put(g["pad"], NAVY)
    put(g["pad"] & ((y > pad_hi - 0.010) | (y < pad_lo + 0.010)), AZURE)
    put(g["shoe"], WHITE)
    put(g["shoe"] & (y > shoe_hi - 0.014), AZURE)
    put(g["shoe"] & (y < 0.050) & (y >= 0.030), CORAL)
    put(g["shoe"] & (y < 0.030), NAVY_D)
    for front in (True, False):  # fronte = normale verso -Z
        facing = (nq[:, 2] < 0.05) if front else (nq[:, 2] > 0.3)
        h = 0.085 if front else 0.11
        w = dw * h / 0.11
        u = ((-x if front else x) + w / 2) / w
        v = ((chestY - (0 if front else 0.09)) + h / 2 - y) / h
        m = j & ~g["arm"] & facing & (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
        idx = np.where(m)[0]
        on = digit[(v[idx] * digit.shape[0]).astype(int), (u[idx] * digit.shape[1]).astype(int)]
        put(idx[on], WHITE)
    return col, hit

uv = UV.astype(np.float64) % 1.0 * size
arm_v = (np.abs(pos[:, 0]) > sleeve_end + 0.03) & (np.abs(pos[:, 0]) < elbowX + 0.1)
tc = np.clip(uv[arm_v].astype(int), 0, size - 1)
SKIN = np.median(tex[tc[:, 1], tc[:, 0], :3], axis=0)
painted = np.zeros((size, size), bool)
for tri in F:
    a, b, c = uv[tri]
    lo = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int)
    hi = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
    xs, ys = np.meshgrid(np.arange(max(lo[0], 0), min(hi[0], size)), np.arange(max(lo[1], 0), min(hi[1], size)))
    if not xs.size:
        continue
    px, py = xs.ravel() + 0.5, ys.ravel() + 0.5
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-9:
        continue
    l0 = ((b[1] - c[1]) * (px - c[0]) + (c[0] - b[0]) * (py - c[1])) / den
    l1 = ((c[1] - a[1]) * (px - c[0]) + (a[0] - c[0]) * (py - c[1])) / den
    l2 = 1 - l0 - l1
    inside = (l0 >= -0.04) & (l1 >= -0.04) & (l2 >= -0.04)
    if not inside.any():
        continue
    L = np.stack([l0, l1, l2], 1)[inside]
    q = L @ pos[tri]                      # posizione originale: bordi netti e simmetrici
    nq = L @ N[tri].astype(np.float64)
    col, hit = paint(q, nq)
    bare = ~hit & (q[:, 1] < thighY)
    col[bare] = SKIN
    hit |= bare
    tx, ty = xs.ravel()[inside][hit], ys.ravel()[inside][hit]
    tex[ty, tx, :3] = col[hit]
    painted[ty, tx] = True
TAN = np.array((0.97, 0.89, 0.83))
skinny = ~painted
tex[skinny, :3] *= TAN
for tri_col in (SKIN,):
    bare_skin = painted & (np.abs(tex[..., :3] - tri_col).sum(2) < 1.5)
    tex[bare_skin, :3] *= TAN
replaced[body_img] = Image.fromarray(tex.astype(np.uint8))

# ---- capelli castani, iridi nocciola ----
def recolor(img, rgb, gain=1.0):
    a = np.array(Image.open(io.BytesIO(image_bytes(img))).convert("RGBA")).astype(np.float64)
    lum = a[..., :3] @ [0.3, 0.59, 0.11]
    ref = np.median(lum[a[..., 3] > 200]) if (a[..., 3] > 200).any() else 128
    a[..., :3] = np.clip(np.array(rgb) * (0.35 + 0.65 * lum / max(ref, 1))[..., None] * gain, 0, 255)
    replaced[img] = Image.fromarray(a.astype(np.uint8))

flat_mats = []
for i, m in enumerate(mats):
    name = m["name"]
    if "_HAIR" in name:
        recolor(img_of(i), (242, 102, 84) if "HAIR_03" in name else (104, 62, 40))
        flat_mats.append((i, (0.62, 0.52, 0.5)))
    elif "EyeIris" in name:
        recolor(img_of(i), (128, 82, 44), 1.05)
    elif "_Face_00_SKIN" in name and img_of(i) not in replaced:
        a = np.array(Image.open(io.BytesIO(image_bytes(img_of(i)))).convert("RGBA")).astype(np.float64)
        a[..., :3] *= TAN
        replaced[img_of(i)] = Image.fromarray(a.astype(np.uint8))
    elif "FaceBrow" in name:
        recolor(img_of(i), (90, 55, 38))
    elif "_Body_00_SKIN" in name:
        flat_mats.append((i, (0.82, 0.74, 0.76)))
for i, shade in flat_mats:
    prop = vrm["materialProperties"][i]
    prop["vectorProperties"]["_Color"] = [1, 1, 1, 1]
    prop["vectorProperties"]["_ShadeColor"] = [*shade, 1]
    mats[i].setdefault("pbrMetallicRoughness", {})["baseColorFactor"] = [1, 1, 1, 1]

# ---- scarpe da pallavolo (geometria nostra, agganciata all'osso del piede) ----
body_node = next(nd for nd in J["nodes"] if "mesh" in nd and body_prims[0] in J["meshes"][nd["mesh"]]["primitives"])
joints = J["skins"][body_node["skin"]]["joints"]

def add_acc(arr, ctype, atype):
    global BIN
    while len(BIN) % 4:
        BIN.append(0)
    data = arr.tobytes()
    J["bufferViews"].append({"buffer": 0, "byteOffset": len(BIN), "byteLength": len(data)})
    BIN = BIN + data
    acc = {"bufferView": len(J["bufferViews"]) - 1, "componentType": ctype, "count": len(arr), "type": atype}
    if atype == "VEC3":
        acc["min"], acc["max"] = arr.min(0).tolist(), arr.max(0).tolist()
    J["accessors"].append(acc)
    return len(J["accessors"]) - 1

def material(name, rgb):
    lin = [(c / 255) ** 2.2 for c in rgb]
    mats.append({"name": name, "pbrMetallicRoughness": {"baseColorFactor": [*lin, 1], "metallicFactor": 0, "roughnessFactor": 0.8},
                 "extensions": {"KHR_materials_unlit": {}}, "doubleSided": True})
    vrm["materialProperties"].append({"name": name, "shader": "VRM_USE_GLTFSHADER", "renderQueue": 2000,
                                      "floatProperties": {}, "vectorProperties": {}, "textureProperties": {}, "keywordMap": {}, "tagMap": {}})
    return len(mats) - 1

shoe_mats = {"suola": material("VD_ShoeSole", NAVY_D), "intersuola": material("VD_ShoeAccent", CORAL),
             "tomaia": material("VD_ShoeWhite", WHITE), "banda": material("VD_ShoeAzure", AZURE)}
SEG, RINGS = 20, 14
for side in ("left", "right"):
    ankle = B[f"{side}Foot"]
    foot = (wp[:, 1] < ankle[1]) & (np.sign(wp[:, 0]) == np.sign(ankle[0]))
    z_toe, z_heel = wp[foot, 2].min() - 0.008, wp[foot, 2].max() + 0.012
    t = np.linspace(0, 1, RINGS)                       # 0 tallone, 1 punta
    zs = z_heel + (z_toe - z_heel) * t
    half = np.interp(t, [0, 0.08, 0.35, 0.65, 0.9, 1], [0.020, 0.038, 0.040, 0.048, 0.038, 0.012])
    high = np.interp(t, [0, 0.08, 0.3, 0.55, 0.8, 1], [0.070, ankle[1] + 0.030, ankle[1] + 0.030, 0.068, 0.052, 0.028])
    ang = np.linspace(0, 2 * np.pi, SEG, endpoint=False)
    cs, sn = np.cos(ang), np.sin(ang)
    verts = []
    for z, w, h in zip(zs, half, high):
        x = ankle[0] + w * np.sign(cs) * np.abs(cs) ** 0.7
        y = np.where(sn >= 0, 0.018 + (h - 0.018) * np.abs(sn) ** 0.75, 0.018 - 0.018 * np.abs(sn) ** 0.25)
        verts += [(a_, b_, z) for a_, b_ in zip(x, y)]
    verts.append((ankle[0], 0.02, zs[0])); verts.append((ankle[0], 0.02, zs[-1]))
    verts = np.array(verts, np.float32)
    faces = []
    for i in range(RINGS - 1):
        for k in range(SEG):
            a0, a1 = i * SEG + k, i * SEG + (k + 1) % SEG
            faces += [(a0, a1, a1 + SEG), (a0, a1 + SEG, a0 + SEG)]
    for k in range(SEG):
        faces += [(len(verts) - 2, (k + 1) % SEG, k), (len(verts) - 1, (RINGS - 1) * SEG + k, (RINGS - 1) * SEG + (k + 1) % SEG)]
    faces = np.array(faces)
    normals = np.zeros_like(verts)
    fn = np.cross(verts[faces[:, 1]] - verts[faces[:, 0]], verts[faces[:, 2]] - verts[faces[:, 0]])
    for k in range(3):
        np.add.at(normals, faces[:, k], fn)
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    ji = np.zeros((len(verts), 4), np.uint16); ji[:, 0] = joints.index(human[f"{side}Foot"])
    wt = np.zeros((len(verts), 4), np.float32); wt[:, 0] = 1
    attrs = {"POSITION": add_acc(verts, 5126, "VEC3"), "NORMAL": add_acc(normals.astype(np.float32), 5126, "VEC3"),
             "JOINTS_0": add_acc(ji, 5123, "VEC4"), "WEIGHTS_0": add_acc(wt, 5126, "VEC4")}
    cy = verts[faces][:, :, 1].mean(1); cz = verts[faces][:, :, 2].mean(1)
    u = (z_heel - cz) / (z_heel - z_toe)
    band = np.where(cy < 0.022, "suola", np.where(cy < 0.048, "intersuola",
            np.where((np.abs(cy - 0.085) < 0.016) & (u < 0.66), "banda", "tomaia")))
    for key, mi in shoe_mats.items():
        sel = faces[band == key]
        if len(sel):
            J["meshes"][body_node["mesh"]]["primitives"].append(
                {"attributes": attrs, "indices": add_acc(sel.astype(np.uint16).reshape(-1, 1), 5123, "SCALAR"), "material": mi, "mode": 4})

# tolgo le dita e la pianta del piede originale (restano coperte dalla scarpa)
for p in body_prims:
    idx = view(p["indices"]).reshape(-1, 3).astype(int)
    keep = idx[~(pos[idx][:, :, 1] < ankleY - 0.005).all(1)]
    p["indices"] = add_acc(keep.astype(np.uint32).reshape(-1, 1), 5125, "SCALAR")

# ---- via abiti e scarpe originali ----
for m in J["meshes"]:
    m["primitives"] = [p for p in m["primitives"] if "_CLOTH" not in mats[p["material"]]["name"]]
used = {p["material"] for m in J["meshes"] for p in m["primitives"]}
unused_imgs = {img_of(i) for i, m in enumerate(mats) if "_CLOTH" in m["name"] and i not in used}

# ---- riscrittura: texture ridotte, dati inutilizzati rimossi ----
keep_acc = set()
for m in J["meshes"]:
    for p in m["primitives"]:
        keep_acc |= set(p["attributes"].values()) | {p["indices"]}
        for t in p.get("targets", []):
            keep_acc |= set(t.values())
for s in J.get("skins", []):
    keep_acc.add(s["inverseBindMatrices"])
keep_views = {J["accessors"][i]["bufferView"] for i in keep_acc}
img_view = {im["bufferView"]: i for i, im in enumerate(J["images"])}

out = bytearray()
for vi, bv in enumerate(J["bufferViews"]):
    data = bytes(BIN[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]])
    if vi in img_view:
        i = img_view[vi]
        im = replaced.get(i) or Image.open(io.BytesIO(data))
        limit = 4 if i in unused_imgs else 1024 if i == body_img else 512
        if max(im.size) > limit:
            im = im.resize((max(1, im.width * limit // max(im.size)), max(1, im.height * limit // max(im.size))), Image.LANCZOS)
        buf = io.BytesIO(); im.save(buf, "PNG", optimize=True); data = buf.getvalue()
        J["images"][i]["mimeType"] = "image/png"
    elif vi not in keep_views:
        data = b"\0\0\0\0"
        bv.pop("byteStride", None)
    while len(out) % 4:
        out.append(0)
    bv["byteOffset"], bv["byteLength"] = len(out), len(data)
    out += data
for i, a in enumerate(J["accessors"]):
    if i not in keep_acc:
        a.update(count=1, byteOffset=0, componentType=5121, type="SCALAR"); a.pop("min", None); a.pop("max", None)
while len(out) % 4:
    out.append(0)
J["buffers"] = [{"byteLength": len(out)}]

# nomi ossa del gioco (retargeting in heroModel.ts) e rotazione verso +Z
GAME = {"hips": "pelvis", "spine": "spine_01", "chest": "spine_02", "upperChest": "spine_03", "head": "head"}
for side, s in (("left", "l"), ("right", "r")):
    GAME.update({f"{side}UpperArm": f"upperarm_{s}", f"{side}LowerArm": f"lowerarm_{s}", f"{side}Hand": f"hand_{s}",
                 f"{side}UpperLeg": f"thigh_{s}", f"{side}LowerLeg": f"calf_{s}", f"{side}Foot": f"foot_{s}"})
for bone, name in GAME.items():
    J["nodes"][human[bone]]["name"] = name
roots = J["scenes"][0]["nodes"]
J["nodes"].append({"name": "VD_Facing", "rotation": [0, 1, 0, 0], "children": roots})
J["scenes"][0]["nodes"] = [len(J["nodes"]) - 1]

js = json.dumps(J, separators=(",", ":")).encode()
js += b" " * (-len(js) % 4)
with open(dst, "wb") as f:
    f.write(struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(out)))
    f.write(struct.pack("<II", len(js), 0x4E4F534A) + js)
    f.write(struct.pack("<II", len(out), 0x004E4942) + out)
tris = sum(J["accessors"][p["indices"]]["count"] // 3 for m in J["meshes"] for p in m["primitives"])
print(f"OK {dst}: {(len(out) + len(js)) / 1e6:.2f} MB, {tris} triangoli")
