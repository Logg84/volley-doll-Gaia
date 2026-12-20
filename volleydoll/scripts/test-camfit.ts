// Verifica senza GPU: con la camera adattiva, i punti chiave restano nel quadro
// a ogni formato (telefono in verticale e in orizzontale, 4:3, 16:9, ultrawide).
import * as THREE from "three";
import { COURT } from "../src/game/constants";
import { CAM_BASE, fitCamera } from "../src/game/camFit";

let fails = 0;
const ok = (name: string, cond: boolean, info = "") => {
  if (!cond) fails++;
  console.log(`${cond ? "✓" : "✗"} ${name}${info ? " — " + info : ""}`);
};

// camera come in engine.updateCamera, con la giocatrice ferma al centro (x=0, a terra)
function makeCam(aspect: number, side: 1 | -1, userX = 0) {
  const fit = fitCamera(aspect);
  const cam = new THREE.PerspectiveCamera(fit.fov, aspect, 0.1, 200);
  cam.position.set(
    THREE.MathUtils.clamp(userX * 0.55, -3, 3),
    CAM_BASE.height + fit.lift,
    side * (COURT.halfLength + CAM_BASE.backOffset + fit.dolly),
  );
  cam.lookAt(0, 1, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return { cam, fit };
}

const inView = (cam: THREE.PerspectiveCamera, x: number, y: number, z: number, m = 0.98) => {
  const p = new THREE.Vector3(x, y, z).project(cam);
  return p.z > -1 && p.z < 1 && Math.abs(p.x) <= m && Math.abs(p.y) <= m;
};

const ASPECTS: [string, number][] = [
  ["telefono verticale 9:19.5", 9 / 19.5],
  ["telefono verticale 9:16", 9 / 16],
  ["tablet verticale 3:4", 3 / 4],
  ["quadrato", 1],
  ["4:3", 4 / 3],
  ["16:9", 16 / 9],
  ["telefono orizzontale 19.5:9", 19.5 / 9],
];

// 0) a 16:9 e oltre non cambia nulla rispetto a prima
{
  const f = fitCamera(16 / 9);
  ok("16:9 invariato", f.fov === 58 && f.dolly === 0 && f.lift === 0, JSON.stringify(f));
  const w = fitCamera(2.4);
  ok("ultrawide invariato", w.fov === 58 && w.dolly === 0);
}

for (const [label, a] of ASPECTS) {
  for (const side of [-1, 1] as const) {
    const portrait = a < 1;
    // la camera segue la giocatrice: controllo con lei in vari punti del campo
    for (const ux of [-COURT.halfWidth, 0, COURT.halfWidth]) {
      const { cam, fit } = makeCam(a, side, ux);
      const nearZ = side * COURT.halfLength;
      const pts: [string, number, number, number][] = [
        ["giocatrice a terra", ux, 0, nearZ],
        ["giocatrice in salto", ux, 2.6, nearZ],
        ["giocatrice a metà campo", ux, 1.8, side * COURT.halfLength * 0.5],
        ["giocatrice a rete", ux, 2.6, side * 1.2],
        ["palla alta sopra la giocatrice", ux, 4.5, nearZ * 0.6],
      ];
      // in orizzontale (>= 4:3) resta valida la vista dell'intero campo
      if (!portrait) {
        pts.push(
          ["angolo fondo sx", -COURT.halfWidth, 0, nearZ],
          ["angolo fondo dx", COURT.halfWidth, 0, nearZ],
          ["antenna sx", -COURT.halfWidth, COURT.netHeight, 0],
          ["antenna dx", COURT.halfWidth, COURT.netHeight, 0],
          ["angolo lontano sx", -COURT.halfWidth, 0, -nearZ],
          ["angolo lontano dx", COURT.halfWidth, 0, -nearZ],
        );
      }
      const bad = pts.filter(([, x, y, z]) => !inView(cam, x, y, z)).map(([n]) => n);
      ok(
        `${label} (lato ${side > 0 ? "+" : "-"}, x=${ux.toFixed(1)}): in quadro`,
        bad.length === 0,
        `fov=${fit.fov.toFixed(1)} dolly=${fit.dolly.toFixed(1)}${bad.length ? " FUORI: " + bad.join(", ") : ""}`,
      );
    }
  }
}

// la giocatrice non deve rimpicciolire troppo in verticale: altezza (2 m) ≥ 7% dello schermo
for (const [label, a] of ASPECTS) {
  const { cam } = makeCam(a, 1, 0);
  const z = COURT.halfLength;
  const lo = new THREE.Vector3(0, 0, z).project(cam), hi = new THREE.Vector3(0, 2, z).project(cam);
  const frac = Math.abs(hi.y - lo.y) / 2;
  ok(`${label}: giocatrice sul fondo ≥ 7% dell'altezza schermo`, frac >= 0.07, `${(frac * 100).toFixed(1)}%`);
}

// la camera non deve diventare estrema
for (const [label, a] of ASPECTS) {
  const f = fitCamera(a);
  ok(`${label}: fov ≤ ${CAM_BASE.maxFov}° e dolly ≤ 4 m`, f.fov <= CAM_BASE.maxFov + 1e-9 && f.dolly <= 4, `fov=${f.fov.toFixed(1)} dolly=${f.dolly.toFixed(2)}`);
}
ok("input non valido: ripiega sul 16:9", fitCamera(NaN).fov === 58 && fitCamera(0).dolly === 0);

if (fails) {
  console.log(`\n${fails} CONTROLLI FALLITI`);
  process.exit(1);
}
console.log("\nTUTTI I TEST CAMFIT PASSATI");
