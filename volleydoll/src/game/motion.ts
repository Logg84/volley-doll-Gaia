// ============ Modalità Telecamera: il corpo dell'utente → input di gioco ============
// Da 33 landmark MediaPipe Pose (fotocamera POSTERIORE che fronteggia
// l'utente, inquadratura GREZZA non specchiata, vedi vision.ts) ricava:
//   - posizione laterale del corpo  → move.x (destra visiva)
//   - distanza dalla telecamera      → move.z (avanti = verso la rete)
//   - gesti delle braccia            → azioni (salto, bagher, palleggio, schiacciata, tuffo)
// Matematica pura, testabile senza browser (come mocap.ts).
//
// Geometria (l'utente guarda la TV, la telecamera del telefono lo fronteggia):
//   l'utente fa un passo alla SUA sinistra → nell'immagine grezza i suoi
//   fianchi si spostano verso destra dell'immagine (x cresce) → la giocatrice
//   deve andare a sinistra VISIVA sullo schermo → move.x negativo (segno meno
//   in outX). L'utente si avvicina alla telecamera/TV → appare più grande
//   (spalle più larghe) e i fianchi scendono nel fotogramma → move.z positivo
//   (avanti, verso la rete).
//
// Il salto non passa dalla coda `press`: è un hold (braccia in alto aperte)
// che serve anche a caricare la battuta (isHeld nel motore).

import type { ActionKey } from "./input";
import { LM } from "./mocap";
import type { Lm } from "./vision";

export type MotionPhase = "wait" | "calibrating" | "tracking" | "lost";

export interface MotionResult {
  phase: MotionPhase;
  mx: number; // -1..1, destra visiva (corpo a sinistra dell'utente = negativo)
  px: number; // -1..1 posizione laterale desiderata (destra visiva positiva): proporzionale allo spostamento
  mz: number; // -1..1, avanti verso la rete (corpo vicino alla telecamera = positivo)
  holdJump: boolean; // braccia in alto aperte (salto tenuto / carica battuta)
  press: ActionKey[]; // bordi di gesto di QUESTO update (escluso il salto)
  calibPct: number; // 0..1 avanzamento calibrazione
  rough: boolean; // calibrazione accettata per timeout (movimento continuo)
}

const vis = (l: Lm | undefined) => (l ? l.visibility ?? 1 : 0);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ramp = (v: number, dead: number, full: number) => clamp((v - dead) / (full - dead), 0, 1);
const damp = (cur: number, target: number, lam: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-lam * dt));

export const MOTION_CFG = {
  freshMs: 900, // oltre: posa considerata persa
  // laterale (unità immagine 0..1)
  posDead: 0.035, // sotto: nessun target (tremolio)
  posFull: 0.17, // spostamento che porta la giocatrice al bordo del campo
  posLambda: 7,
  latDead: 0.06, // oltre il tremolio della posa: da fermi non si deve camminare
  latFull: 0.18,
  // profondità
  depthW: 4.2, // peso del rapporto larghezza spalle
  depthHip: 2.2, // peso dell'abbassamento dei fianchi nel fotogramma
  depthDead: 0.2,
  depthFull: 1.0,
  mzWidthCap: 0.55, // un mezzo giro non deve sembrare una fuga in fondo campo
  // conferma gesti
  confirmMs: 120,
  // polsi "insieme" (isteresi)
  sepIn: 0.1,
  sepOut: 0.135,
  // discesa del braccio: il braccio è stato in alto "di recente" rispetto alla
  // discesa — ampio per reggere anche loop lenti (2 fps in headless, telefonini
  // impegnati): la soglia di velocità fa la vera discriminazione
  swingUpWithinMs: 800,
  // discesa del braccio (schiacciata) — velocità in "larghezze di spalla al secondo",
  // così la soglia non dipende da quanto si è lontani dalla telecamera
  swingSpeed: 11, // sotto: braccia che si rilassano; sopra: colpo deciso
  swingMax: 70, // oltre: teleport di tracking, ignora
  // scivolata (idem, larghezze di spalla/s)
  slideSpeed: 3.8, // camminata ~2,9: sotto; scatto ~5: sopra
  slideMax: 40,
  slideHipDrop: 0.05,
  // refrattari (ms)
  refract: { palleggio: 500, bagher: 700, schiacciata: 650, scivolata: 1600 } as Record<string, number>,
  // calibrazione
  calibSpanMs: 1200,
  calibMaxMs: 9000,
  calibSpread: { hipX: 0.05, hipY: 0.04, shW: 0.055 },
  // deriva del neutro quando fermi in zona morta
  adaptRate: 0.1,
  // smorzamento uscite
  outLambda: 15,
  decayLambda: 5,
};

// ---------------- lettura landmark ----------------

interface Feats {
  hipX: number;
  hipY: number;
  shW: number;
  noseY: number;
  yWL: number | null; // y polso sinistro (persona) o null
  yWR: number | null;
  wristSep: number;
  sYL: number; // y spalla sinistra/destra (per la discesa del braccio)
  sYR: number;
}

// Le soglie sono tarate su un fotogramma 4:3 orizzontale, dove x e y normalizzate
// hanno scala simile. In verticale (3:4) le x normalizzate coprono molto meno
// spazio reale delle y: le distanze orizzontali si riportano alla scala canonica
// (xs = aspect / (4/3)), così velocità in larghezze di spalla e distanza tra i
// polsi non dipendono dall'orientamento. hipX (laterale) resta in frazione di larghezza.
export const CANON_ASPECT = 4 / 3;
function readFeats(lms: Lm[] | null, xs = 1): Feats | null {
  if (!lms || lms.length < 33) return null;
  const nose = lms[LM.nose];
  const sL = lms[LM.shoulderL], sR = lms[LM.shoulderR];
  const wL = lms[LM.wristL], wR = lms[LM.wristR];
  const hL = lms[LM.hipL], hR = lms[LM.hipR];
  if (vis(sL) < 0.5 || vis(sR) < 0.5 || vis(hL) < 0.5 || vis(hR) < 0.5) return null;
  const hasWL = vis(wL) >= 0.5, hasWR = vis(wR) >= 0.5;
  return {
    hipX: (hL.x + hR.x) / 2,
    hipY: (hL.y + hR.y) / 2,
    shW: Math.abs(sL.x - sR.x) * xs,
    noseY: nose ? nose.y : 0.4,
    yWL: hasWL ? wL.y : null,
    yWR: hasWR ? wR.y : null,
    wristSep: hasWL && hasWR ? Math.abs(wL.x - wR.x) * xs : Infinity,
    sYL: sL.y,
    sYR: sR.y,
  };
}

// ---------------- classe ----------------

export class MotionGestures {
  private lms: Lm[] | null = null;
  private lmsAt = -1;

  private phase: MotionPhase = "wait";
  private neutral: { hipX: number; hipY: number; shW: number } | null = null;

  private calibBuf: { t: number; hipX: number; hipY: number; shW: number }[] = [];
  private calibStart = -1;
  private rough = false;

  private rebaseAt = 0;
  private smx = 0;
  private spx = 0;
  private smz = 0;
  private lastNow = -1;

  // gesti
  private overhead: "off" | "wide" | "together" = "off";
  private overheadSince = 0;
  private lowStable = false;
  private lowSince = 0;
  private holdJump = false;

  private lastFire: Record<string, number> = {};
  private hist: {
    t: number; yWL: number; yWR: number; noseY: number; sYL: number; sYR: number;
    hipX: number; hipY: number;
  }[] = [];
  private dbgSwingV = -1;
  private dbgSlideV = -1;
  private pending: { lms: Lm[]; at: number; xs: number }[] = [];
  private xs = 1; // scala x canonica del fotogramma corrente
  private aspect = CANON_ASPECT;

  private pressQueue: ActionKey[] = [];
  private pressLog: { key: ActionKey; t: number }[] = [];

  // ---- API ----
  /** aspect = larghezza/altezza del fotogramma (video.videoWidth / videoHeight) */
  feed(lms: Lm[] | null, at: number, aspect: number = CANON_ASPECT) {
    if (Number.isFinite(aspect) && aspect > 0.2 && aspect < 5) {
      // telefono ruotato (o camera cambiata): neutro e storia non valgono più
      if (Math.abs(aspect / this.aspect - 1) > 0.05) {
        this.aspect = aspect;
        this.hist = [];
        this.pending = [];
        if (this.neutral || this.calibBuf.length) this.recalibrate();
      }
      this.xs = this.aspect / CANON_ASPECT;
    }
    this.lms = lms;
    if (lms) {
      this.lmsAt = at;
      // un campione di storia per FEED, anche se tra due update ne arrivano più
      this.pending.push({ lms, at, xs: this.xs });
      if (this.pending.length > 12) this.pending.shift();
    }
  }

  clearPose() {
    this.lms = null;
    this.lmsAt = -1;
    this.pending = [];
  }

  /** Ultima posa ricevuta (grezza, non specchiata) — per disegnare lo scheletro */
  pose(): Lm[] | null {
    return this.lms;
  }

  /** Ricentra il neutro sulla posizione attuale (a ogni nuovo punto), dopo una breve attesa. */
  rebase(now: number) {
    this.rebaseAt = now + 700;
  }

  recalibrate() {
    this.neutral = null;
    this.calibBuf = [];
    this.calibStart = -1;
    this.rough = false;
    this.overhead = "off";
    this.lowStable = false;
    this.holdJump = false;
    this.phase = this.lmsAt >= 0 ? "calibrating" : "wait";
  }

  update(now: number): MotionResult {
    const dt = this.lastNow >= 0 ? Math.min(0.05, (now - this.lastNow) / 1000) : 0.016;
    this.lastNow = now;
    this.pressQueue = [];

    const fresh = this.lmsAt >= 0 && now - this.lmsAt < MOTION_CFG.freshMs;
    const f = fresh ? readFeats(this.lms, this.xs) : null;

    if (!f) {
      // persona assente / punti chiave insufficienti
      this.holdJump = false;
      this.overhead = "off";
      this.lowStable = false;
      this.phase = this.neutral || this.calibBuf.length ? "lost" : "wait";
      this.smx = damp(this.smx, 0, MOTION_CFG.decayLambda, dt);
      this.spx = damp(this.spx, 0, MOTION_CFG.decayLambda, dt);
      this.smz = damp(this.smz, 0, MOTION_CFG.decayLambda, dt);
      return this.result(0);
    }

    if (this.phase === "wait" || this.phase === "lost") {
      this.phase = this.neutral ? "tracking" : "calibrating";
      if (this.calibStart < 0) this.calibStart = now;
    }

    if (this.phase === "calibrating") {
      this.calibBuf.push({ t: now, hipX: f.hipX, hipY: f.hipY, shW: f.shW });
      while (this.calibBuf.length && now - this.calibBuf[0].t > 1800) this.calibBuf.shift();
      const span = now - this.calibBuf[0].t;
      const spread = (k: "hipX" | "hipY" | "shW") =>
        Math.max(...this.calibBuf.map((s) => s[k])) - Math.min(...this.calibBuf.map((s) => s[k]));
      const sp = MOTION_CFG.calibSpread;
      const still =
        spread("hipX") <= sp.hipX && spread("hipY") <= sp.hipY && spread("shW") <= sp.shW;
      const calibPct = clamp(span / MOTION_CFG.calibSpanMs, 0, 1);
      const timedOut = now - this.calibStart >= MOTION_CFG.calibMaxMs;
      if ((span >= MOTION_CFG.calibSpanMs && still) || timedOut) {
        const n = this.calibBuf.length;
        this.neutral = {
          hipX: this.calibBuf.reduce((a, s) => a + s.hipX, 0) / n,
          hipY: this.calibBuf.reduce((a, s) => a + s.hipY, 0) / n,
          shW: this.calibBuf.reduce((a, s) => a + s.shW, 0) / n,
        };
        this.rough = timedOut && !still;
        this.calibBuf = [];
        this.phase = "tracking";
      }
      this.smx = damp(this.smx, 0, MOTION_CFG.decayLambda, dt);
      this.spx = damp(this.spx, 0, MOTION_CFG.decayLambda, dt);
      this.smz = damp(this.smz, 0, MOTION_CFG.decayLambda, dt);
      return this.result(calibPct);
    }

    // ---------------- tracking ----------------
    if (this.rebaseAt && now >= this.rebaseAt) {
      this.rebaseAt = 0;
      this.neutral = { hipX: f.hipX, hipY: f.hipY, shW: f.shW };
      this.smx = 0;
      this.smz = 0;
      this.spx = 0;
    }
    const n = this.neutral!;
    const rawLat = f.hipX - n.hipX;
    const hipPart = clamp(f.hipY - n.hipY, -0.25, 0.3) * MOTION_CFG.depthHip; // >0 = più vicino
    const widthPart = clamp(f.shW / n.shW - 1, -0.4, 0.6) * MOTION_CFG.depthW;
    const depthRaw = widthPart + hipPart;

    const latVal = ramp(Math.abs(rawLat), MOTION_CFG.latDead, MOTION_CFG.latFull);
    const depthVal = ramp(Math.abs(depthRaw), MOTION_CFG.depthDead, MOTION_CFG.depthFull);
    let targetMz = Math.sign(depthRaw) * depthVal;
    // "indietro" è credibile solo se i fianchi sono SALITI nel fotogramma:
    // un mezzo giro di lato restringe le spalle senza alzare i fianchi, e non
    // deve sembrare una fuga verso il fondo campo.
    if (targetMz < 0 && hipPart > -0.05) {
      targetMz = Math.max(targetMz, -MOTION_CFG.mzWidthCap);
    }

    // rawLat > 0 = fianchi a destra nell'immagine grezza = utente alla SUA sinistra → mx < 0
    this.smx = damp(this.smx, -Math.sign(rawLat) * latVal, MOTION_CFG.outLambda, dt);
    this.smz = damp(this.smz, targetMz, MOTION_CFG.outLambda, dt);
    // controllo di posizione: ~0,17 di larghezza fotogramma (≈35 cm) = bordo campo
    const posVal = ramp(Math.abs(rawLat), MOTION_CFG.posDead, MOTION_CFG.posFull);
    this.spx = damp(this.spx, -Math.sign(rawLat) * posVal, MOTION_CFG.posLambda, dt);

    // derita lenta del neutro quando si è fermi in zona morta
    if (Math.abs(rawLat) < MOTION_CFG.latDead * 0.9 && Math.abs(depthRaw) < MOTION_CFG.depthDead * 0.9) {
      const k = MOTION_CFG.adaptRate * dt;
      n.hipX += (f.hipX - n.hipX) * k;
      n.hipY += (f.hipY - n.hipY) * k;
      n.shW += (f.shW - n.shW) * k;
    }

    // storia per velocità: un campione per FEED, con il suo timestamp vero
    for (const pf of this.pending) {
      const pfs = readFeats(pf.lms, pf.xs);
      if (!pfs) continue;
      this.hist.push({
        t: pf.at, yWL: pfs.yWL ?? 99, yWR: pfs.yWR ?? 99, noseY: pfs.noseY,
        sYL: pfs.sYL, sYR: pfs.sYR,
        hipX: pfs.hipX * pf.xs, hipY: pfs.hipY, // hipX in scala canonica: serve solo per le velocità
      });
    }
    this.pending = [];
    while (this.hist.length && now - this.hist[0].t > 700) this.hist.shift();

    this.updateGestures(f, now);
    return this.result(1);
  }

  private updateGestures(f: Feats, now: number) {
    this.dbgSwingV = -1;
    this.dbgSlideV = -1;
    const bothUp =
      f.yWL !== null && f.yWR !== null && f.yWL < f.noseY - 0.01 && f.yWR < f.noseY - 0.01;

    // ---- braccia in alto: larghe (salto) o unite (palleggio) ----
    if (this.overhead === "off") {
      if (bothUp) {
        if (this.overheadSince === 0) this.overheadSince = now;
        if (now - this.overheadSince >= MOTION_CFG.confirmMs) {
          this.overhead = f.wristSep < MOTION_CFG.sepIn ? "together" : "wide";
          this.overheadSince = now;
          if (this.overhead === "wide") this.holdJump = true;
          else this.fire("palleggio", now);
        }
      } else {
        this.overheadSince = 0;
      }
    } else {
      if (bothUp) {
        // transizioni con isteresi
        if (this.overhead === "wide" && f.wristSep < MOTION_CFG.sepIn) {
          this.overhead = "together";
          this.holdJump = false; // le mani si uniscono: dal salto all'alzata
          this.fire("palleggio", now);
        } else if (this.overhead === "together" && f.wristSep > MOTION_CFG.sepOut) {
          this.overhead = "wide";
          this.holdJump = true; // si allargano sopra: blocco/salto, senza nuovo press
        }
      } else {
        this.overhead = "off";
        this.overheadSince = 0;
        this.holdJump = false;
      }
    }

    // ---- braccia basse unite davanti (bagher) ----
    const lowTogether =
      f.yWL !== null && f.yWR !== null &&
      f.wristSep < MOTION_CFG.sepIn &&
      f.yWL > f.hipY - 0.15 && f.yWL < f.hipY + 0.17 &&
      f.yWR > f.hipY - 0.15 && f.yWR < f.hipY + 0.17;
    if (lowTogether) {
      if (this.lowSince === 0) this.lowSince = now;
      if (!this.lowStable && now - this.lowSince >= MOTION_CFG.confirmMs) {
        this.lowStable = true;
        this.fire("bagher", now);
      }
    } else {
      this.lowSince = 0;
      this.lowStable = false;
    }

    // ---- discesa rapida del braccio (schiacciata) ----
    const h = this.hist;
    if (h.length >= 3) {
      const cur = h[h.length - 1];
      const wasUp = (s: typeof cur) => s.yWL < s.noseY - 0.02 || s.yWR < s.noseY - 0.02;
      const recent = h.filter((s) => now - s.t <= MOTION_CFG.swingUpWithinMs);
      if (recent.some(wasUp)) {
        const downNow = cur.yWL > cur.sYL + 0.04 || cur.yWR > cur.sYR + 0.04;
        if (downNow) {
          const ups = h.filter(wasUp);
          const ref = ups.length ? ups[ups.length - 1] : null;
          if (ref) {
            const dtR = Math.max(0.04, (cur.t - ref.t) / 1000);
            const vImg = Math.max((cur.yWL - ref.yWL) / dtR, (cur.yWR - ref.yWR) / dtR);
            const vSw = vImg / Math.max(f.shW, 0.03); // in larghezze di spalla/s
            this.dbgSwingV = vSw;
            if (vSw > MOTION_CFG.swingSpeed && vSw < MOTION_CFG.swingMax) {
              this.fire("schiacciata", now);
            }
          }
        }
      }
    }

    // ---- scatto laterale con busto basso (scivolata): velocità tra gli ultimi
    // due campioni, in larghezze di spalla/s ----
    if (h.length >= 2 && this.neutral) {
      const cur = h[h.length - 1];
      const prev = h[h.length - 2];
      const win = (cur.t - prev.t) / 1000;
      const lowStance = f.hipY > this.neutral.hipY + MOTION_CFG.slideHipDrop;
      if (win > 0.02 && win < 0.2 && lowStance) {
        const vSw = (cur.hipX - prev.hipX) / win / Math.max(f.shW, 0.03);
        this.dbgSlideV = vSw;
        if (Math.abs(vSw) > MOTION_CFG.slideSpeed && Math.abs(vSw) < MOTION_CFG.slideMax) {
          this.fire("scivolata", now);
        }
      }
    }
  }

  private fire(key: ActionKey, now: number) {
    const last = this.lastFire[key] ?? -1e9;
    if (now - last < (MOTION_CFG.refract[key] ?? 400)) return;
    this.lastFire[key] = now;
    this.pressQueue.push(key);
    this.pressLog.push({ key, t: now });
    if (this.pressLog.length > 12) this.pressLog.shift();
  }

  private lastCalibPct = 0;

  private result(calibPct: number): MotionResult {
    this.lastCalibPct = calibPct;
    return {
      phase: this.phase,
      mx: clamp(this.smx, -1, 1),
      px: clamp(this.spx, -1, 1),
      mz: clamp(this.smz, -1, 1),
      holdJump: this.holdJump,
      press: this.pressQueue.slice(),
      calibPct,
      rough: this.rough,
    };
  }

  snapshot() {
    return {
      phase: this.phase,
      mx: +this.smx.toFixed(3),
      mz: +this.smz.toFixed(3),
      holdJump: this.holdJump,
      poseAgeMs: this.lmsAt < 0 ? -1 : Math.max(0, Math.round((this.lastNow || 0) - this.lmsAt)),
      calibPct: this.lastCalibPct,
      neutral: this.neutral ? { ...this.neutral } : null,
      rough: this.rough,
      pressLog: this.pressLog.slice(-8),
      overhead: this.overhead,
      swingV: +this.dbgSwingV.toFixed(2),
      slideV: +this.dbgSlideV.toFixed(2),
      hist: this.hist.slice(-5).map((s) => ({
        t: Math.round(s.t),
        yWL: +s.yWL.toFixed(2),
        yWR: +s.yWR.toFixed(2),
        noseY: +s.noseY.toFixed(2),
        sYL: +s.sYL.toFixed(2),
      })),
    };
  }
}
