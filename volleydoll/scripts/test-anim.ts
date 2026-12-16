// Animatore procedurale: le pose chiave dei colpi (bagher, palleggio, schiacciata) devono restare riconoscibili.
// Gira senza browser: il rig è solo un albero di gruppi three.js.
import * as THREE from "three";
import { DollAnimator, type AnimState, type DollAction, type DollRig } from "../src/game/doll";

let failures = 0;
function ok(name: string, cond: boolean, detail = "") {
  console.log(`${cond ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures += 1;
}

const limb = () => ({ group: new THREE.Group(), sub: new THREE.Group() });
function fakeRig(): DollRig {
  return {
    visual: new THREE.Group(), torso: new THREE.Group(), head: new THREE.Group(),
    armL: limb(), armR: limb(), legL: limb(), legR: limb(), hairSway: [], grip: { l: 0.3, r: 0.3 },
  } as unknown as DollRig;
}

type Sample = { aLx: number; aRx: number; aLe: number; aRe: number; lLe: number; root: number; torso: number; grip: number };
/** Esegue un'azione a 60 Hz e restituisce la posa all'istante richiesto. */
function sampleAt(action: DollAction, dur: number, at: number, airborne = false): Sample {
  const rig = fakeRig();
  const animator = new DollAnimator();
  const dt = 1 / 60;
  let t = 0;
  for (; t <= at + 1e-9; t += dt) {
    const st: AnimState = {
      moveSpeed: 0, moveX: 0, moveZ: 0, velY: 0, airborne, action, actionTime: t, actionDur: dur, lookYaw: 0, lookPitch: 0,
    };
    animator.update(rig, dt, st);
  }
  return {
    aLx: rig.armL.group.rotation.x, aRx: rig.armR.group.rotation.x, aLe: rig.armL.sub.rotation.x, aRe: rig.armR.sub.rotation.x,
    lLe: rig.legL.sub.rotation.x, root: rig.visual.position.y, torso: rig.torso.rotation.x, grip: rig.grip.l,
  };
}

// tutte le pose di tutte le azioni restano finite e nei limiti dei giunti
for (const action of ["none", "bagher", "palleggio", "schiacciata", "schiacciata-aria", "battuta", "tiro-battuta", "scivolata", "celebrate", "delusa"] as DollAction[]) {
  let bad = "";
  for (const at of [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.9]) {
    const s = sampleAt(action, 0.7, at, action.startsWith("schiacciata"));
    for (const [k, v] of Object.entries(s)) if (!Number.isFinite(v) || Math.abs(v) > 3.3) bad = `${k}=${v} a ${at}s`;
  }
  ok(`pose valide: ${action}`, bad === "", bad);
}

// bagher: a contatto le braccia sono avanti e giù (piattaforma), ginocchia piegate, mani chiuse
{
  const s = sampleAt("bagher", 0.7, 0.5);
  ok("bagher: braccia in avanti in basso", s.aLx < -0.95 && s.aLx > -1.5, `aLx=${s.aLx.toFixed(2)}`);
  ok("bagher: ginocchia piegate", s.lLe < -0.6, `lLe=${s.lLe.toFixed(2)}`);
  ok("bagher: busto inclinato avanti", s.torso > 0.25, `torso=${s.torso.toFixed(2)}`);
  ok("bagher: mani chiuse", s.grip > 0.8, `grip=${s.grip.toFixed(2)}`);
  // nella carica le braccia non vanno all'indietro (niente rincorsa dietro le cosce)
  let behind = false;
  for (let at = 0; at <= 0.5; at += 0.04) if (sampleAt("bagher", 0.7, at).aLx > 0.05) behind = true;
  ok("bagher: nessuna rincorsa all'indietro delle braccia", !behind);
}
// palleggio: mani vicino alla fronte con gomiti piegati, poi distensione sopra la testa
{
  const wind = sampleAt("palleggio", 0.7, 0.2);
  const hit = sampleAt("palleggio", 0.7, 0.5);
  ok("palleggio: carica con gomiti piegati", wind.aLe < -0.9, `aLe=${wind.aLe.toFixed(2)}`);
  ok("palleggio: contatto sopra la testa", hit.aLx < -2.3, `aLx=${hit.aLx.toFixed(2)}`);
  ok("palleggio: braccia quasi tese al contatto", hit.aLe > -0.45, `aLe=${hit.aLe.toFixed(2)}`);
  ok("palleggio: ginocchia si distendono", hit.lLe > wind.lLe + 0.25, `${wind.lLe.toFixed(2)} → ${hit.lLe.toFixed(2)}`);
}
// schiacciata: in salita il braccio che colpisce è piegato, al colpo è disteso sopra la testa
{
  const rise = sampleAt("schiacciata", 1.2, 0.3, true);
  const hit = sampleAt("schiacciata-aria", 0.4, 0.16, true);
  ok("schiacciata: braccio caricato (gomito piegato)", rise.aRe < -1.2, `aRe=${rise.aRe.toFixed(2)}`);
  ok("schiacciata: colpo con braccio disteso in alto", hit.aRx < -2.7 && hit.aRe > -0.3, `aRx=${hit.aRx.toFixed(2)} aRe=${hit.aRe.toFixed(2)}`);
}
if (failures) {
  console.error(`${failures} controlli falliti`);
  process.exit(1);
}
console.log("Animation tests passed");
