// ============ MoCap: landmark MediaPipe → posa del rig della bambola ============
// Matematica pura (testabile senza browser) + smoothing.
//
// Convenzione "specchio": l'utente vede l'anteprima della SELFIE camera
// specchiata (come uno specchio). La bambola lo fronteggia e ripete il gesto
// sullo STESSO lato dello schermo: il braccio sinistro della persona (landmark
// 11/13/15) appare a sinistra dello schermo → comanda il braccio "armL" del rig
// (quello a x locale negativa, che di fronte alla camera sta a sinistra video).
// Coordinate: mx = 1 - x (specchia), y dell'immagine cresce verso il basso.

import type { DollRig } from "./doll";
import type { Lm } from "./vision";

export const LM = {
  nose: 0,
  eyeL: 2, eyeR: 5,
  earL: 7, earR: 8,
  shoulderL: 11, shoulderR: 12,
  elbowL: 13, elbowR: 14,
  wristL: 15, wristR: 16,
  hipL: 23, hipR: 24,
  kneeL: 25, kneeR: 26,
  ankleL: 27, ankleR: 28,
} as const;

export interface SegPose {
  x: number; // rotazione del perno (spalla/anca) attorno a X (sagittale)
  z: number; // rotazione del perno attorno a Z (frontale)
  subX: number; // gomito/ginocchio, sagittale
  subZ: number; // gomito/ginocchio, frontale
}

export interface PoseTarget {
  aL: SegPose | null;
  aR: SegPose | null;
  lL: SegPose | null;
  lR: SegPose | null;
  torso: { x: number; z: number } | null;
  head: { x: number; y: number; z: number } | null;
  rootX: number; // deriva laterale del corpo (metri)
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// punto specchiato + coordinate mondo (y in su)
const M = (l: Lm) => ({ x: 1 - l.x, y: 1 - l.y, z: -(l.z ?? 0) });
const vis = (l: Lm) => l.visibility ?? 1;

/** Direzione unitaria del segmento p1→p2 in coordinate mondo-specchio */
function segDir(p1: Lm, p2: Lm): { x: number; y: number; z: number } | null {
  if (vis(p1) < 0.5 || vis(p2) < 0.5) return null;
  const a = M(p1), b = M(p2);
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return null;
  return { x: dx / len, y: dy / len, z: dz / len };
}

const rotXOf = (d: { x: number; y: number; z: number }) => Math.asin(clamp(-d.z, -1, 1));
const rotZOf = (d: { x: number; y: number; z: number }) => Math.atan2(d.x, -d.y);

/** Angoli di un arto a due segmenti (spalla→gomito→polso) */
function limbAngles(prox: Lm, mid: Lm, dist: Lm): SegPose | null {
  const dUpper = segDir(prox, mid);
  const dLower = segDir(mid, dist);
  if (!dUpper) return null;
  const x = rotXOf(dUpper);
  const z = rotZOf(dUpper);
  if (!dLower) return { x, z, subX: -0.25, subZ: 0 };
  return {
    x, z,
    subX: clamp(wrap(rotXOf(dLower) - rotXOf(dUpper)), -0.25, 2.9),
    subZ: clamp(wrap(rotZOf(dLower) - rotZOf(dUpper)), -2.9, 2.9),
  };
}

const NEUTRAL_SEG: SegPose = { x: -0.32, z: 0, subX: -0.28, subZ: 0 };

/**
 * Le soglie e i guadagni di computePose sono tarati su un fotogramma 4:3
 * orizzontale. In un fotogramma verticale (3:4) x e z normalizzate coprono meno
 * spazio reale delle y: gli angoli degli arti risulterebbero distorti. Riporta x e z
 * alla scala canonica (aspect = larghezza/altezza del video). A 4:3 non cambia nulla.
 */
export function toCanonicalFrame(lms: Lm[], aspect: number): Lm[] {
  const xs = Number.isFinite(aspect) && aspect > 0.2 && aspect < 5 ? aspect / (4 / 3) : 1;
  if (Math.abs(xs - 1) < 0.01) return lms;
  return lms.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * xs, z: p.z * xs }));
}

/** Da 33 landmark (grezzi, non specchiati) alla posa target del rig */
export function computePose(lms: Lm[]): PoseTarget {
  const g = (i: number) => lms[i];

  const aL = limbAngles(g(LM.shoulderL), g(LM.elbowL), g(LM.wristL));
  const aR = limbAngles(g(LM.shoulderR), g(LM.elbowR), g(LM.wristR));
  // gambe: il ginocchio si piega all'INDIETRO (tallone al gluteo) → subX positivo,
  // l'anatomia e le convenzioni del rig si compensano (vedi note in testa al file)
  const lL = limbAngles(g(LM.hipL), g(LM.kneeL), g(LM.ankleL));
  const lR = limbAngles(g(LM.hipR), g(LM.kneeR), g(LM.ankleR));

  // busto: inclinazione laterale e avanti
  let torso: PoseTarget["torso"] = null;
  const sL = g(LM.shoulderL), sR = g(LM.shoulderR), hL = g(LM.hipL), hR = g(LM.hipR);
  if (vis(sL) > 0.5 && vis(sR) > 0.5 && vis(hL) > 0.5 && vis(hR) > 0.5) {
    const sm = { x: (M(sL).x + M(sR).x) / 2, y: (M(sL).y + M(sR).y) / 2, z: (M(sL).z + M(sR).z) / 2 };
    const hm = { x: (M(hL).x + M(hR).x) / 2, y: (M(hL).y + M(hR).y) / 2, z: (M(hL).z + M(hR).z) / 2 };
    torso = {
      z: clamp((hm.x - sm.x) * 5, -0.55, 0.55),
      x: clamp(-(sm.z - hm.z) * 6, -0.6, 0.6),
    };
  }

  // testa: rotazione (roll), imbardata (yaw), beccheggio (pitch)
  let head: PoseTarget["head"] = null;
  const earL = g(LM.earL), earR = g(LM.earR), nose = g(LM.nose);
  if (vis(earL) > 0.5 && vis(earR) > 0.5 && vis(nose) > 0.5) {
    const eL = M(earL), eR = M(earR), n = M(nose);
    const emx = (eL.x + eR.x) / 2, emy = (eL.y + eR.y) / 2;
    head = {
      z: clamp(Math.atan2(eR.y - eL.y, eR.x - eL.x), -1.0, 1.0),
      y: clamp((n.x - emx) * 10, -1.25, 1.25),
      x: clamp((emy - n.y) * 8, -0.7, 0.75),
    };
  }

  let rootX = 0;
  if (vis(hL) > 0.5 && vis(hR) > 0.5) {
    rootX = clamp(((M(hL).x + M(hR).x) / 2 - 0.5) * 0.9, -0.45, 0.45);
  }

  return { aL, aR, lL, lR, torso, head, rootX };
}

// ============ Applicazione smorzata sul rig ============

interface SmoothSeg { x: number; z: number; subX: number; subZ: number }
const NEUTRAL_LEG: SegPose = { x: -0.04, z: 0, subX: 0.1, subZ: 0 };
const NEUTRAL_HEAD = { x: 0.02, y: 0, z: 0 };
const NEUTRAL_TORSO = { x: 0.05, z: 0 };

const damp = (cur: number, target: number, lam: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-lam * dt));

/** Scrive una SegPose smorzata sugli angoli del rig (valori assoluti) */
function writeSeg(rig: DollRig, side: "L" | "R", kind: "arm" | "leg", s: SmoothSeg) {
  if (kind === "arm") {
    const limb = side === "L" ? rig.armL : rig.armR;
    // z è già la rotazione assoluta (atan2 della direzione nel piano frontale)
    limb.group.rotation.x = s.x;
    limb.group.rotation.z = s.z;
    limb.sub.rotation.x = s.subX;
    limb.sub.rotation.z = s.subZ;
  } else {
    const limb = side === "L" ? rig.legL : rig.legR;
    limb.group.rotation.x = s.x;
    limb.group.rotation.z = s.z;
    limb.sub.rotation.x = s.subX;
    limb.sub.rotation.z = s.subZ;
  }
}

export class PosePuppet {
  private aL: SmoothSeg = { ...NEUTRAL_SEG, z: -0.18 };
  private aR: SmoothSeg = { ...NEUTRAL_SEG, z: 0.18 };
  private lL: SmoothSeg = { ...NEUTRAL_LEG, z: -0.05 };
  private lR: SmoothSeg = { ...NEUTRAL_LEG, z: 0.05 };
  private torso = { ...NEUTRAL_TORSO };
  private head = { ...NEUTRAL_HEAD };
  private rootX = 0;
  private t = 0;

  update(rig: DollRig, target: PoseTarget | null, dt: number) {
    this.t += dt;
    const lam = 12;

    const armL = target?.aL ?? { ...NEUTRAL_SEG, z: -0.18 };
    const armR = target?.aR ?? { ...NEUTRAL_SEG, z: 0.18 };
    const legL = target?.lL ?? { ...NEUTRAL_LEG, z: -0.05 };
    const legR = target?.lR ?? { ...NEUTRAL_LEG, z: 0.05 };
    const torso = target?.torso ?? NEUTRAL_TORSO;
    const head = target?.head ?? NEUTRAL_HEAD;

    for (const k of ["x", "z", "subX", "subZ"] as const) {
      this.aL[k] = damp(this.aL[k], armL[k], lam, dt);
      this.aR[k] = damp(this.aR[k], armR[k], lam, dt);
      this.lL[k] = damp(this.lL[k], legL[k], lam, dt);
      this.lR[k] = damp(this.lR[k], legR[k], lam, dt);
    }
    this.torso.x = damp(this.torso.x, torso.x, lam, dt);
    this.torso.z = damp(this.torso.z, torso.z, lam, dt);
    this.head.x = damp(this.head.x, head.x, lam, dt);
    this.head.y = damp(this.head.y, head.y, lam, dt);
    this.head.z = damp(this.head.z, head.z, lam, dt);
    this.rootX = damp(this.rootX, target?.rootX ?? 0, 6, dt);

    // ---- scrivi sul rig ----
    writeSeg(rig, "L", "arm", this.aL);
    writeSeg(rig, "R", "arm", this.aR);
    writeSeg(rig, "L", "leg", this.lL);
    writeSeg(rig, "R", "leg", this.lR);
    rig.torso.rotation.x = this.torso.x;
    rig.torso.rotation.z = this.torso.z;
    rig.head.rotation.x = this.head.x;
    rig.head.rotation.y = this.head.y;
    rig.head.rotation.z = this.head.z;
    rig.root.position.x = this.rootX;
    // respiro leggero quando nessuna posa è rilevata
    rig.visual.position.y = Math.sin(this.t * 1.8) * 0.008;
  }

  snapshot() {
    return {
      aL: { ...this.aL }, aR: { ...this.aR }, lL: { ...this.lL }, lR: { ...this.lR },
      torso: { ...this.torso }, head: { ...this.head }, rootX: this.rootX,
    };
  }
}
