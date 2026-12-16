// Viso del Camerino su Hero 7: ciglia, lentiggini, sopracciglia e occhi (modello sintetico, senza GLB).
import * as THREE from "three";
import { applyFace } from "../src/game/heroRoster";
import { defaultDoll } from "../src/game/names";

function check(condition: boolean, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;

function disc(material: string, cx: number, cy: number, r: number): THREE.Mesh {
  const points: number[] = [];
  for (const side of [-1, 1]) {
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * Math.PI * 2;
      points.push(side * cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ name: material }));
  mesh.material.name = material;
  return mesh;
}

function model(): THREE.Group {
  const root = new THREE.Group();
  const eyes = new THREE.Group();
  eyes.name = "VD_Eyes";
  eyes.add(disc("VD_Iris", 0.03, 1.6, 0.012), disc("VD_Pupil", 0.03, 1.6, 0.006), disc("VD_Glint", 0.028, 1.602, 0.002));
  const brows = disc("VD_Brow", 0.03, 1.64, 0.02);
  brows.name = "VD_Brows";
  const lashes = disc("VD_Brow", 0.03, 1.61, 0.01);
  lashes.name = "VD_Lashes";
  const freckles = disc("VD_Freckle", 0.03, 1.57, 0.002);
  freckles.name = "VD_Freckles";
  root.add(eyes, brows, lashes, freckles);
  return root;
}

/** Estensione su un asse, solo per l'occhio destro (x > 0): le geometrie contengono entrambi i lati. */
function extent(mesh: THREE.Mesh, axis: "x" | "y"): [number, number] {
  const p = mesh.geometry.getAttribute("position");
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < p.count; i += 1) {
    if (p.getX(i) <= 0) continue;
    const v = axis === "x" ? p.getX(i) : p.getY(i);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
  }
  return [lo, hi];
}

const base = defaultDoll().face;

// impostazioni di partenza: il modello resta com'e (nessuna geometria clonata), niente lentiggini
{
  const m = model();
  const brows = m.getObjectByName("VD_Brows") as THREE.Mesh;
  const before = brows.geometry;
  applyFace(m, { ...base, brows: "arcuate", eyes: "tondi", lashes: true, freckles: false });
  check(brows.geometry === before, "sopracciglia arcuate non devono cambiare geometria");
  check(m.getObjectByName("VD_Lashes") !== undefined, "ciglia attive restano");
  check(m.getObjectByName("VD_Freckles") === undefined, "lentiggini spente vanno tolte");
}
// ciglia spente, lentiggini accese
{
  const m = model();
  applyFace(m, { ...base, lashes: false, freckles: true });
  check(m.getObjectByName("VD_Lashes") === undefined, "ciglia spente vanno tolte");
  check(m.getObjectByName("VD_Freckles") !== undefined, "lentiggini accese restano");
}
// sopracciglia sottili e folte: spessore scalato attorno al centro, larghezza invariata
for (const [shape, k] of [["sottili", 0.62], ["folte", 1.55]] as const) {
  const m = model();
  const brows = m.getObjectByName("VD_Brows") as THREE.Mesh;
  const [y0, y1] = extent(brows, "y");
  const [x0, x1] = extent(brows, "x");
  applyFace(m, { ...base, brows: shape });
  const [ny0, ny1] = extent(brows, "y");
  const [nx0, nx1] = extent(brows, "x");
  check(near(ny1 - ny0, (y1 - y0) * k, 1e-5), `${shape}: spessore x${k}`);
  check(near((ny0 + ny1) / 2, (y0 + y1) / 2, 1e-5), `${shape}: centro verticale invariato`);
  check(near(nx0, x0) && near(nx1, x1), `${shape}: larghezza invariata`);
}
// occhi luminosi: pupilla e riflesso piu grandi attorno al centro dell'occhio
{
  const m = model();
  const eyes = (m.getObjectByName("VD_Eyes") as THREE.Group).children as THREE.Mesh[];
  const pupil = eyes[1];
  const [a0, a1] = extent(pupil, "x");
  applyFace(m, { ...base, eyes: "luminosi" });
  const [b0, b1] = extent(pupil, "x");
  check(near(b1 - b0, (a1 - a0) * 1.3, 1e-5), "pupilla luminosa x1.3");
  check(near((b0 + b1) / 2, (a0 + a1) / 2, 1e-5), "pupilla resta centrata sull'occhio");
}
// occhi a mandorla: iride e pupilla schiacciate in verticale
{
  const m = model();
  const iris = (m.getObjectByName("VD_Eyes") as THREE.Group).children[0] as THREE.Mesh;
  const [a0, a1] = extent(iris, "y");
  const [w0, w1] = extent(iris, "x");
  applyFace(m, { ...base, eyes: "mandorla" });
  const [b0, b1] = extent(iris, "y");
  const [v0, v1] = extent(iris, "x");
  check(near(b1 - b0, (a1 - a0) * 0.8, 1e-5), "iride a mandorla schiacciata x0.8");
  check(near(v1 - v0, w1 - w0), "larghezza dell'iride invariata");
}
console.log("Face tests passed");
