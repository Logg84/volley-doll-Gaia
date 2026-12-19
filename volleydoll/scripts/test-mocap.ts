// Test headless del mocap: landmark sintetici → computePose → angoli attesi.
// Convenzione landmark MediaPipe: x,y,z normalizzati sull'inquadratura GREZZA
// (non specchiata), y verso il basso, z negativo = più vicino alla camera.
// "left" (11/13/15/23/25/27) = sinistro anatomico della persona: nella foto
// grezza appare sul lato destro dell'immagine.
import { computePose, toCanonicalFrame } from "../src/game/mocap";
import type { Lm } from "../src/game/vision";

let failures = 0;
function ok(name: string, cond: boolean, detail?: string) {
  console.log(`${cond ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
}
const near = (v: number, t: number, tol: number) => Math.abs(v - t) <= tol;

// ---------- costruttore di persona ----------
function person(overrides: Record<number, Partial<Lm>> = {}): Lm[] {
  const base: Lm[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const set = (i: number, x: number, y: number, z = 0, vis = 0.95) => {
    base[i] = { x, y, z, visibility: vis };
  };
  // testa
  set(0, 0.5, 0.3);            // naso
  set(2, 0.515, 0.31);          // occhio sx (persona)
  set(5, 0.485, 0.31);          // occhio dx
  set(7, 0.575, 0.32);          // orecchio sx
  set(8, 0.425, 0.32);          // orecchio dx
  // braccia (rilassate, leggermente aperte)
  set(11, 0.56, 0.42); set(13, 0.63, 0.50); set(15, 0.66, 0.60);
  set(12, 0.44, 0.42); set(14, 0.37, 0.50); set(16, 0.34, 0.60);
  // busto
  set(23, 0.53, 0.62); set(24, 0.47, 0.62);
  // gambe distese
  set(25, 0.525, 0.78); set(27, 0.52, 0.95);
  set(26, 0.475, 0.78); set(28, 0.48, 0.95);
  for (const [i, o] of Object.entries(overrides)) base[+i] = { ...base[+i], ...o };
  return base;
}

// ---------- 1) T-pose: braccia orizzontali ----------
{
  const lms = person({
    13: { x: 0.68, y: 0.42, z: 0, visibility: 0.95 },
    15: { x: 0.8, y: 0.42, z: 0, visibility: 0.95 },
    14: { x: 0.32, y: 0.42, z: 0, visibility: 0.95 },
    16: { x: 0.2, y: 0.42, z: 0, visibility: 0.95 },
  });
  const p = computePose(lms);
  ok("T-pose: armL orizzontale verso l'esterno (z ≈ -π/2)", near(p.aL!.z, -Math.PI / 2, 0.09), `z=${p.aL!.z.toFixed(2)}`);
  ok("T-pose: armR orizzontale (z ≈ +π/2)", near(p.aR!.z, Math.PI / 2, 0.09), `z=${p.aR!.z.toFixed(2)}`);
  ok("T-pose: gomiti distesi", Math.abs(p.aL!.subZ) < 0.15 && Math.abs(p.aR!.subZ) < 0.15, `subZ L=${p.aL!.subZ.toFixed(2)}`);
}

// ---------- 2) braccia sopra la testa ----------
{
  const lms = person({
    13: { x: 0.6, y: 0.3, visibility: 0.95 },
    15: { x: 0.62, y: 0.18, visibility: 0.95 },
    14: { x: 0.4, y: 0.3, visibility: 0.95 },
    16: { x: 0.38, y: 0.18, visibility: 0.95 },
  });
  const p = computePose(lms);
  ok("Y-pose: armL quasi verticale (z ∈ [-3.0, -2.3])", p.aL!.z > -3.0 && p.aL!.z < -2.3, `z=${p.aL!.z.toFixed(2)}`);
  ok("Y-pose: braccio sinistro della persona → lato sinistro a schermo (aL.z < aR.z)", p.aL!.z < p.aR!.z, `aL=${p.aL!.z.toFixed(2)} aR=${p.aR!.z.toFixed(2)}`);
}

// ---------- 3) testa inclinata a sinistra (della persona) ----------
{
  const lms = person({
    7: { x: 0.575, y: 0.36, visibility: 0.95 }, // orecchio sx più basso
    8: { x: 0.425, y: 0.28, visibility: 0.95 },
  });
  const p = computePose(lms);
  ok("Testa: roll verso l'orecchio basso (z > 0.3)", p.head!.z > 0.3, `z=${p.head!.z.toFixed(2)}`);
}

// ---------- 4) busto inclinato a sinistra ----------
{
  const lms = person({
    11: { x: 0.6, y: 0.42, visibility: 0.95 },
    12: { x: 0.48, y: 0.42, visibility: 0.95 },
    // spalle spostate a sinistra della persona (grezzo: +x)
  });
  const p = computePose(lms);
  ok("Busto: inclinazione laterale (z ∈ [0.1, 0.3])", p.torso!.z > 0.1 && p.torso!.z < 0.3, `z=${p.torso!.z.toFixed(2)}`);
}

// ---------- 5) ginocchio destro (persona) alzato: gamba avanti, tallone al gluteo ----------
{
  const lms = person({
    26: { x: 0.475, y: 0.7, z: -0.08, visibility: 0.95 },  // ginocchio avanti-alto
    28: { x: 0.475, y: 0.66, z: -0.02, visibility: 0.95 }, // tallone raccolto
  });
  const p = computePose(lms);
  ok("Gamba: coscia avanti (x < -0.3)", p.lR!.x < -0.3, `x=${p.lR!.x.toFixed(2)}`);
  ok("Ginocchio: flessione marcata (subX > 1.5)", p.lR!.subX > 1.5, `subX=${p.lR!.subX.toFixed(2)}`);
}

// ---------- 6) avambraccio piegato attraverso il petto ----------
{
  const lms = person({
    15: { x: 0.5, y: 0.44, visibility: 0.95 }, // polso verso il centro-alto
  });
  const p = computePose(lms);
  ok("Gomito: piega frontale verso il centro (subZ > 1.8)", p.aL!.subZ > 1.8, `subZ=${p.aL!.subZ.toFixed(2)}`);
}

// ---------- 7) persona eretta: neutro, nessuna rotazione estrema ----------
{
  const p = computePose(person());
  ok("Eretta: braccia giù leggermente aperte (aL.z ∈ [-1.0, -0.2])", p.aL!.z > -1.0 && p.aL!.z < -0.2, `z=${p.aL!.z.toFixed(2)}`);
  ok("Eretta: aR specchiato di aL", near(p.aR!.z, -p.aL!.z, 0.12), `z=${p.aR!.z.toFixed(2)}`);
  ok("Eretta: gambe quasi dritte (|x| < 0.35)", Math.abs(p.lL!.x) < 0.35 && Math.abs(p.lR!.x) < 0.35);
  ok("Eretta: testa dritta (|z| < 0.25)", Math.abs(p.head!.z) < 0.25, `z=${p.head!.z.toFixed(2)}`);
  ok("Eretta: ginocchia poco piegate (subX < 0.8)", p.lL!.subX < 0.8 && p.lR!.subX < 0.8);
}

// ---------- 8) landmark a bassa visibilità → null, non valori a caso ----------
{
  const lms = person({ 15: { x: 0.66, y: 0.6, z: 0, visibility: 0.1 } });
  const p = computePose(lms);
  ok("Visibilità bassa: subZ di ripiego (gomito dritto)", Math.abs(p.aL!.subZ) < 0.6);
  const lms2 = person({ 25: { x: 0.525, y: 0.78, z: 0, visibility: 0.2 } });
  const p2 = computePose(lms2);
  ok("Visibilità bassa: gamba non rilevata → null", p2.lL === null);
}

// ---------- 9) formato del fotogramma: stessa posa, telefono in verticale ----------
// Stesso sensore ruotato di 90°: il fotogramma 3:4 copre meno larghezza e più altezza.
const toPortraitFrame = (l: Lm[]): Lm[] =>
  l.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) / 0.75, y: 0.5 + (p.y - 0.5) * 0.75, z: p.z / 0.75 }));
{
  const arm = person({
    13: { x: 0.66, y: 0.46, z: -0.05, visibility: 0.95 },
    15: { x: 0.76, y: 0.52, z: -0.1, visibility: 0.95 },
    14: { x: 0.34, y: 0.5, z: 0, visibility: 0.95 },
    16: { x: 0.3, y: 0.62, z: 0, visibility: 0.95 },
  });
  const land = computePose(arm);
  const portNaive = computePose(toPortraitFrame(arm)); // formato ignorato (comportamento di prima)
  const portFixed = computePose(toCanonicalFrame(toPortraitFrame(arm), 0.75));
  const d = (a: { x: number; z: number; subX: number; subZ: number } | null, b: { x: number; z: number; subX: number; subZ: number } | null) =>
    a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z), Math.abs(a.subX - b.subX), Math.abs(a.subZ - b.subZ)) : 99;
  const dNaive = Math.max(d(land.aL, portNaive.aL), d(land.aR, portNaive.aR));
  const dFixed = Math.max(d(land.aL, portFixed.aL), d(land.aR, portFixed.aR));
  ok("Verticale con formato ignorato: angoli distorti (bug di prima)", dNaive > 0.15, `scarto=${dNaive.toFixed(2)} rad`);
  ok("Verticale con formato normalizzato: stessi angoli dell'orizzontale", dFixed < 0.02, `scarto=${dFixed.toFixed(3)} rad`);
  const same = toCanonicalFrame(arm, 4 / 3) === arm;
  ok("4:3: nessuna modifica", same);
}

console.log(failures === 0 ? "\nMOCAP OK" : `\nMOCAP FALLITO (${failures})`);
process.exitCode = failures === 0 ? 0 : 1;
