// ============ Fisica della palla + risolutore traiettorie ============
import * as THREE from "three";
import { PHYS, COURT } from "./constants";

export interface BallState {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spinning: number; // rotazione visuale
  lastTouchTeam: 0 | 1 | null;
  lastTouchPlayerIdx: number;
  teamTouches: number; // tocchi della squadra che ha toccato per ultima
  served: boolean; // la battuta ha già superato la rete?
  dead: boolean; // scambio concluso, la palla va solo in scena
}

export type BallEvent =
  | { type: "floor"; pos: THREE.Vector3; insideCourt: boolean; side: 1 | -1 }
  | { type: "net" }
  | { type: "crossed"; side: 1 | -1; aboveNet: boolean; outsideAntenna: boolean };

export function newBallState(): BallState {
  return {
    pos: new THREE.Vector3(0, 1.2, 0),
    vel: new THREE.Vector3(),
    spinning: 0,
    lastTouchTeam: null,
    lastTouchPlayerIdx: -1,
    teamTouches: 0,
    served: false,
    dead: false,
  };
}

/**
 * Avanza la fisica della palla di dt. Ritorna gli eventi accaduti.
 */
export function stepBall(ball: BallState, dt: number, onEvent: (e: BallEvent) => void) {
  const v = ball.vel;
  const p = ball.pos;

  // gravità + attrito aria
  v.y -= PHYS.gravity * dt;
  const drag = Math.max(0, 1 - PHYS.ballDrag * dt);
  v.multiplyScalar(drag);

  // salva posizione precedente per rilevare attraversamenti piano z=0
  const prevX = p.x;
  const prevZ = p.z;
  const prevY = p.y;
  p.addScaledVector(v, dt);
  const nextX = p.x;
  const nextY = p.y;
  const nextZ = p.z;

  const events: BallEvent[] = [];

  // ---- attraversamento piano della rete ----
  if (Math.sign(prevZ) !== Math.sign(p.z) && prevZ !== 0) {
    const t = prevZ / (prevZ - p.z);
    const yAt = prevY + (p.y - prevY) * t;
    const xAt = prevX + (p.x - prevX) * t;
    if (Math.abs(xAt) > COURT.antennaX + 0.02) {
      events.push({ type: "crossed", side: p.z > 0 ? 1 : -1, aboveNet: yAt > COURT.netHeight, outsideAntenna: true });
      ball.dead = true; // palla fuori antenna: scambio morto
    } else if (yAt <= COURT.netHeight + 0.03) {
      // urto con la rete
      if (yAt > COURT.netHeight - 0.10 && Math.abs(v.z) > 2.5) {
        // tocca il nastro superiore: deviazione casuale
        p.z = Math.sign(p.z) * 0.12;
        v.z = -v.z * 0.25;
        v.x += (Math.random() - 0.5) * 2.2;
        v.y = Math.abs(v.y) * 0.4 + 0.8;
        events.push({ type: "net" });
      } else {
        // palla in rete: si ferma e ricade
        p.z = Math.sign(prevZ) * 0.13;
        v.z = -v.z * 0.12;
        v.x *= 0.45;
        v.y = Math.min(v.y, 0.5) * 0.5;
        events.push({ type: "net" });
      }
    } else {
      events.push({ type: "crossed", side: p.z > 0 ? 1 : -1, aboveNet: true, outsideAntenna: false });
      ball.served = true;
    }
  }

  // ---- pavimento ----
  if (p.y < PHYS.ballRadius) {
    p.y = PHYS.ballRadius;
    if (Math.abs(v.y) > 0.4) {
      v.y = -v.y * PHYS.restitution;
      v.x *= 0.7;
      v.z *= 0.7;
    } else {
      v.set(0, 0, 0); // palla ferma a terra
    }
    // Il punto regolamentare è quello in cui la palla attraversa il piano
    // del pavimento, non la posizione finale del frame: con velocità elevate
    // la differenza può cambiare una chiamata dentro/fuori vicino alle righe.
    const impactT = prevY > PHYS.ballRadius
      ? Math.max(0, Math.min(1, (prevY - PHYS.ballRadius) / (prevY - nextY)))
      : 1;
    const impactX = prevX + (nextX - prevX) * impactT;
    const impactZ = prevZ + (nextZ - prevZ) * impactT;
    const insideCourt =
      Math.abs(impactX) <= COURT.halfWidth + 0.05 && Math.abs(impactZ) <= COURT.halfLength + 0.05;
    const side: 1 | -1 = impactZ >= 0 ? 1 : -1;
    if (!ball.dead) {
      events.push({ type: "floor", pos: new THREE.Vector3(impactX, PHYS.ballRadius, impactZ), insideCourt, side });
      ball.dead = true;
    }
  }

  // ---- rimbalzo sui cartelloni/pareti (solo visuale, non regola) ----
  if (Math.abs(p.x) > 15) {
    p.x = Math.sign(p.x) * 15;
    v.x = -v.x * 0.4;
  }
  if (Math.abs(p.z) > 17) {
    p.z = Math.sign(p.z) * 17;
    v.z = -v.z * 0.4;
  }

  ball.spinning += v.length() * dt * 6;
  for (const e of events) onEvent(e);
}

// ---- risolutore balistico (senza attrito: sufficiente per mira e previsioni) ----

/**
 * Velocità iniziale per andare da `from` a `to` in `T` secondi (parabola).
 */
export function solveArc(from: THREE.Vector3, to: THREE.Vector3, T: number): THREE.Vector3 {
  return new THREE.Vector3(
    (to.x - from.x) / T,
    (to.y - from.y) / T + 0.5 * PHYS.gravity * T,
    (to.z - from.z) / T,
  );
}

/**
 * Tempo di volo per una parabola da pos con velocità v fino all'altezza h.
 * Primo tempo futuro positivo, o -1.
 */
export function timeToHeight(pos: THREE.Vector3, v: THREE.Vector3, h: number): number {
  const a = -0.5 * PHYS.gravity;
  const b = v.y;
  const c = pos.y - h;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const t1 = (-b + sq) / (2 * a);
  const t2 = (-b - sq) / (2 * a);
  const cands = [t1, t2].filter((t) => t > 0.02);
  if (cands.length === 0) return -1;
  return Math.min(...cands);
}

/**
 * Punto in cui la palla attraversa l'altezza h (per ricevere con bagher/palleggio).
 */
export function predictAtHeight(
  pos: THREE.Vector3,
  v: THREE.Vector3,
  h: number,
): { t: number; point: THREE.Vector3 } | null {
  const t = timeToHeight(pos, v, h);
  if (t < 0) return null;
  return {
    t,
    point: new THREE.Vector3(pos.x + v.x * t, h, pos.z + v.z * t),
  };
}

/**
 * Punto di caduta a terra (y = raggio palla).
 */
export function predictLanding(pos: THREE.Vector3, v: THREE.Vector3): { t: number; point: THREE.Vector3 } | null {
  const r = predictAtHeight(pos, v, PHYS.ballRadius + 0.01);
  if (!r) return null;
  return r;
}

/**
 * Punto di caduta a terra tenendo conto dell'attrito dell'aria (come
 * l'integratore reale di stepBall): il balistico senza attrito sbuccia la
 * caduta di ~20-40 cm, troppo per un marcatore "preciso".
 * Chiusura con attrito lineare + gravità, tempo risolto per bisezione:
 *   y(t) = y0 + (vy0 + g/k)·(1-e^{-kt})/k - (g/k)·t
 *   x(t) = x0 + vx·(1-e^{-kt})/k   (idem z)
 */
export function predictLandingDrag(
  pos: THREE.Vector3,
  v: THREE.Vector3,
  h: number = PHYS.ballRadius,
): { t: number; point: THREE.Vector3 } | null {
  const k = PHYS.ballDrag;
  const g = PHYS.gravity;
  const yAt = (t: number) =>
    pos.y + ((v.y + g / k) * (1 - Math.exp(-k * t))) / k - (g / k) * t;
  if (yAt(0) <= h) return null; // già sotto l'altezza d'atterraggio

  let hi = 0.4;
  while (hi < 8 && yAt(hi) > h) hi *= 2;
  if (yAt(hi) > h) return null; // non atterra entro 8 s
  let lo = 0;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (yAt(mid) > h) lo = mid;
    else hi = mid;
  }
  const t = (lo + hi) / 2;
  const f = (1 - Math.exp(-k * t)) / k;
  return { t, point: new THREE.Vector3(pos.x + v.x * f, h, pos.z + v.z * f) };
}

/**
 * La palla supererà la rete nel verso `dir` con margine sufficiente?
 */
export function clearsNet(pos: THREE.Vector3, v: THREE.Vector3, dir: 1 | -1): boolean {
  // tempo per raggiungere z=0
  if (Math.sign(v.z) !== dir && Math.abs(pos.z) > 0.05) return false;
  const t = Math.abs(pos.z / (v.z || 0.001));
  if (t < 0 || t > 4) return false;
  const y = pos.y + v.y * t - 0.5 * PHYS.gravity * t * t;
  return y > COURT.netHeight + 0.12;
}
