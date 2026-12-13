// Test headless del CrowdSystem: verifica che ola/cheer sollevino davvero gli spettatori
import * as THREE from "three";
import { CrowdSystem } from "../src/game/crowd";

const g = new THREE.Group();
const crowd = new CrowdSystem(g);

// accedi ai privati via cast (test only)
const c = crowd as unknown as {
  specs: {
    armThreshold: number;
    armRaise: number;
    olaAngle: number;
    enthusiasm: number;
    scale: number;
  }[];
  arms: THREE.InstancedMesh;
  torso: THREE.InstancedMesh;
  head: THREE.InstancedMesh;
  excitement: number;
  olaT: number;
  t: number;
};

console.log("spettatori:", c.specs.length);
if (c.specs.length < 250) throw new Error("troppo pochi spettatori");

// 1) stato calmo: nessun braccio alzato
crowd.update(0.016);
const m = new THREE.Matrix4();
let armsUp = 0;
for (let i = 0; i < c.specs.length; i++) {
  c.arms.getMatrixAt(i, m);
  const sx = m.elements[0];
  if (sx > 0.01) armsUp++;
}
console.log("calmi: braccia alzate =", armsUp);
if (armsUp > 0) throw new Error("a riposo non dovrebbero esserci braccia alzate");

// 2) punto: cheer() → ola che scorre + braccia in alcuni
crowd.cheer();
let maxArms = 0;
let maxLift = 0;
const baseY: number[] = [];
for (let i = 0; i < c.specs.length; i++) {
  c.torso.getMatrixAt(i, m);
  baseY.push(m.elements[13]);
}
for (let f = 0; f < 200; f++) {
  crowd.update(0.016);
  let up = 0;
  for (let i = 0; i < c.specs.length; i++) {
    c.arms.getMatrixAt(i, m);
    if (m.elements[0] > 0.35) up++;
    c.torso.getMatrixAt(i, m);
    maxLift = Math.max(maxLift, m.elements[13] - baseY[i]);
  }
  maxArms = Math.max(maxArms, up);
}
console.log("durante ola: max braccia alzate =", maxArms, `(${((maxArms / c.specs.length) * 100).toFixed(0)}%)`);
console.log("max sollevamento dal sedile =", maxLift.toFixed(3), "m");
if (maxArms < c.specs.length * 0.05) throw new Error("ola troppo debole: poche braccia alzate");
if (maxLift < 0.08) throw new Error("gli spettatori non si alzano abbastanza");

// 3) dopo il punto l'eccitazione torna al brusio
for (let f = 0; f < 400; f++) crowd.update(0.016);
console.log("eccitazione a fine test =", c.excitement.toFixed(2));
if (c.excitement > 0.4) throw new Error("l'eccitazione non decade");

// 4) disposizione: nessuno dentro al campo (|x|<13 e |z|<13 vietato)
for (const s of c.specs) {
  void s;
}
const posCheck = c.specs.map((_, i) => {
  c.torso.getMatrixAt(i, m);
  return { x: m.elements[12], z: m.elements[14] };
});
for (const p of posCheck) {
  if (Math.abs(p.x) < 13 && Math.abs(p.z) < 13) throw new Error(`spettatore dentro il campo: ${p.x}, ${p.z}`);
}

console.log("TEST CROWD SUPERATO");
