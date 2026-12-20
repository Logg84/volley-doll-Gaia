// ============ IA delle giocatrici (compagne e avversarie) ============
import * as THREE from "three";
import type { ActionKey } from "./input";
import type { BallState } from "./ball";
import { predictAtHeight, predictLanding } from "./ball";
import { COURT, DIFFICULTY_SETTINGS } from "./constants";
import type { Difficulty, MatchPhase } from "./types";
import { clamp } from "./rng";

export interface AIHandle {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  team: 0 | 1;
  idx: number; // indice globale (0..3)
  teamIdx: number; // 0/1 dentro la squadra
  isUser: boolean;
  grounded: boolean;
  busy: boolean; // azione in corso
  airborne: boolean;
  reach: number;
  shoulderY: number;
  setAIMove(x: number, z: number): void;
  aiTrigger(a: ActionKey): void;
  aiServe(target: THREE.Vector3, power: number): void;
}

export interface AIWorld {
  ball: BallState;
  phase: MatchPhase;
  serveTeam: 0 | 1;
  serverIdx: [number, number];
  teamSide: [1 | -1, 1 | -1]; // metà campo difesa (z<0 = -1)
  players: AIHandle[];
}

interface TeamPlan {
  receiver: number; // idx del giocatore che va sulla palla (-1 = nessuno)
  target: THREE.Vector3; // dove andare
  intercept: THREE.Vector3 | null; // punto d'intercettazione
  interceptT: number;
  interceptH: number; // altezza stimata del contatto
}

const SET_SPOT = (side: 1 | -1) => new THREE.Vector3(0, 0, side * 1.9);
const DEF_POS = (side: 1 | -1, half: 0 | 1, two: boolean) =>
  two
    ? new THREE.Vector3(half === 0 ? -1.7 : 1.7, 0, side * 6.2)
    : new THREE.Vector3(0, 0, side * 5.8);

/** Normalizza una direzione di movimento: l'IA usa input unitari, non velocità in m/s. */
export function normalizedMove(dx: number, dz: number): { x: number; z: number } {
  const length = Math.hypot(dx, dz);
  return length > 1e-6 ? { x: dx / length, z: dz / length } : { x: 0, z: 0 };
}

export class TeamBrain {
  private plan: TeamPlan = { receiver: -1, target: new THREE.Vector3(), intercept: null, interceptT: 0, interceptH: 0 };
  private timer = 0;
  private readonly reaction: number;
  private readonly error: number;
  private readonly speed: number;
  private readonly serveSpeed: [number, number];
  private readonly spikeSpeed: [number, number];
  private serveTimer = 0;
  private serveDone = false;

  constructor(
    public readonly team: 0 | 1,
    difficulty: Difficulty,
  ) {
    const d = DIFFICULTY_SETTINGS[difficulty];
    this.reaction = d.reaction;
    this.error = d.error;
    this.speed = d.speed;
    this.serveSpeed = [...d.serveSpeed] as [number, number];
    this.spikeSpeed = [...d.spikeSpeed] as [number, number];
  }

  /** ricarica il piano ogni `reaction` secondi o a nuovo evento */
  private replan(w: AIWorld) {
    const side = w.teamSide[this.team];
    const mates = w.players.filter((p) => p.team === this.team);
    const ball = w.ball;
    const teamHasBall = ball.lastTouchTeam === this.team;
    const touches = teamHasBall ? ball.teamTouches : 0;

    // dove sarà la palla sulla nostra altezza comoda?
    const interceptH = touches >= 1 ? 2.5 : 1.05;
    let best: { p: THREE.Vector3; t: number } | null = null;
    const at = predictAtHeight(ball.pos, ball.vel, interceptH);
    if (at && at.point.z * side > 0.5) {
      best = { p: at.point.clone(), t: at.t };
    }
    if (!best) {
      // non arriva alla nostra altezza sulla nostra metà: prova atterraggio
      const land = predictLanding(ball.pos, ball.vel);
      if (land && land.point.z * side > 0.2) {
        best = { p: new THREE.Vector3(land.point.x, 0.55, land.point.z), t: land.t };
      }
    }

    if (best && w.phase === "rally" && best.t < 2.6) {
      // nessun giocatore può toccare due volte di fila: escludi l'ultimo toccatore
      const lastToucher =
        ball.lastTouchTeam === this.team
          ? mates.find((m) => ball.lastTouchPlayerIdx === m.idx) ?? null
          : null;
      // nel 2vs2 l'ultimo toccatore non può ritoccare; nell'1vs1 è obbligatorio (self-play)
      let candidates = mates.length > 1 ? mates.filter((m) => m !== lastToucher) : mates;
      // chi è già in azione (tocco in corso, scivolata) non può prenderne un'altra:
      // se c'è un'alternativa libera, la palla passa a lei
      const free = candidates.filter((m) => !m.busy);
      if (free.length > 0) candidates = free;

      // scegli il ricevente: vince la più vicina. L'utente ha solo un filo di
      // priorità alla pari distanza: prima il bias era così forte (-0.9 +
      // override) che la compagna non prendeva praticamente mai la palla.
      let receiver = -1;
      let bestCost = Infinity;
      for (const m of candidates) {
        const d = Math.hypot(m.pos.x - best.p.x, m.pos.z - best.p.z);
        const cost = d + (m.isUser ? -0.3 : 0);
        if (cost < bestCost) {
          bestCost = cost;
          receiver = m.idx;
        }
      }
      // isteresi: la ricevente in carica resta se è ancora competitiva
      // (niente tentennamenti quando le distanze sono simili)
      const cur = candidates.find((m) => m.idx === this.plan.receiver);
      if (cur) {
        const dCur = Math.hypot(cur.pos.x - best.p.x, cur.pos.z - best.p.z) + (cur.isUser ? -0.3 : 0);
        if (dCur <= bestCost + 0.8) receiver = cur.idx;
      }
      this.plan = {
        receiver,
        target: best.p.clone(),
        intercept: best.p.clone(),
        interceptT: best.t,
        interceptH,
      };
    } else {
      // posizione difensiva
      const twoPlayers = mates.length > 1;
      this.plan = {
        receiver: -1,
        target: DEF_POS(side, 0, twoPlayers),
        intercept: null,
        interceptT: 0,
        interceptH: 0,
      };
    }
  }

  update(dt: number, w: AIWorld) {
    const mates = w.players.filter((p) => p.team === this.team);
    if (mates.length === 0) return;
    const side = w.teamSide[this.team];
    const foes = w.players.filter((p) => p.team !== this.team);

    this.timer -= dt;
    if (this.timer <= 0) {
      this.timer = this.reaction;
      this.replan(w);
    }

    const ball = w.ball;

    for (const m of mates) {
      // l'utente si comanda da solo (hook di test: __vdAutoUser lo affida all'IA)
      if (m.isUser && !(globalThis as Record<string, unknown>).__vdAutoUser) continue;

      // ---------- servizio ----------
      if (w.phase === "await-serve" && w.serveTeam === this.team && w.serverIdx[this.team] === m.teamIdx) {
        // va dietro la linea di fondo
        const servePos = new THREE.Vector3((m.teamIdx === 0 ? -1 : 1) * 2.2, 0, side * (COURT.halfLength + 0.55));
        const d = servePos.clone().sub(m.pos);
        if (d.length() > 0.25) {
          const direction = normalizedMove(d.x, d.z);
          m.setAIMove(direction.x, direction.z);
        } else {
          m.setAIMove(0, 0);
          this.serveTimer += dt;
          if (this.serveTimer > 1.1 && !this.serveDone) {
            this.serveDone = true;
            // zone di servizio con punteggio utilità: lontano dalle ricevitrici
            const zones: THREE.Vector3[] = [
              new THREE.Vector3(-3.6, 0, -side * 8.3),
              new THREE.Vector3(3.6, 0, -side * 8.3),
              new THREE.Vector3(0, 0, -side * 7.5),
              new THREE.Vector3(-2.6, 0, -side * 3.2),
              new THREE.Vector3(2.6, 0, -side * 3.2),
            ];
            let target = zones[0];
            let bestScore = -Infinity;
            for (const z of zones) {
              let score = Infinity;
              for (const foe of foes) {
                // distanza dalla ricevatrice più vicina alla zona
                score = Math.min(score, Math.hypot(foe.pos.x - z.x, foe.pos.z - z.z));
              }
              score += Math.random() * 1.2; // esplorazione (pattern utility AI)
              if (score > bestScore) {
                bestScore = score;
                target = z;
              }
            }
            target = target.clone();
            // potenza normalizzata 0..1
            const power = 0.5 + Math.random() * 0.45;
            if (Math.random() < this.error * 0.6) {
              // errore: troppo lunga o in rete
              if (Math.random() < 0.5) target.z = -side * 10.4;
              else target.z = -side * 6.2; // corta, rischia la rete
            }
            m.aiServe(target, power);
          }
        }
        continue;
      }

      // ---------- palla in gioco ----------
      if (w.phase === "rally") {
        const isReceiver = this.plan.receiver === m.idx;
        const teamHasBall = ball.lastTouchTeam === this.team;
        const touches = teamHasBall ? ball.teamTouches : 0;
        // in 2vs2 nessuna giocatrice può toccare due volte di fila. Vale
        // ANCHE per il piano "stantio": il replan scatta ogni `reaction`
        // secondi e nel frattempo l'ultima toccatrice risulterebbe ancora
        // receiver → mai triggerare un suo tocco finché è lei l'ultima.
        // (Nell'1vs1 il self-play è obbligatorio: mayTouch sempre vero.)
        const amLastToucher = teamHasBall && ball.lastTouchPlayerIdx === m.idx;
        const mayTouch = mates.length === 1 || !amLastToucher;

        if (isReceiver && this.plan.intercept) {
          // corri al punto d'intercettazione
          const tgt = this.plan.intercept;
          const dx = tgt.x - m.pos.x;
          const dz = tgt.z - m.pos.z;
          const dist = Math.hypot(dx, dz);
          const tLeft = Math.max(0.05, this.plan.interceptT - 0);

          if (dist > 0.14) {
            m.setAIMove(dx / dist, dz / dist);
          } else {
            m.setAIMove(0, 0);
          }

          // tempo stimato di arrivo della palla a contatto
          const tHit = predictAtHeight(ball.pos, ball.vel, Math.min(1.05, tgt.y + 0.2));
          const tt = tHit ? tHit.t : 0;

          // scivolata d'emergenza per palloni lontani e bassi
          if (
            dist > 1.0 && dist < 2.6 &&
            tgt.y < 0.85 &&
            tt < dist / Math.max(2, this.speed) + 0.25 &&
            m.grounded && !m.busy &&
            mayTouch
          ) {
            m.aiTrigger("scivolata");
          }

          // azione al momento giusto
          const hReach = Math.min(tgt.y + 0.45, 1.15);
          const contact = predictAtHeight(ball.pos, ball.vel, hReach);
          // contatto ALTO: la palla passerà a ~2.05 m a portata di mano → palleggio;
          // altrimenti (palla che scende sotto il metro e mezzo) tocco basso → bagher.
          // NB: la vecchia condizione "contact.point.y > 1.75" non era mai vera
          // (il contatto è calcolato a 1.15 m): al 3° tocco metà delle volte
          // sceglieva palleggio con la palla a 1 m → gesto a vuoto, palla persa.
          const high = predictAtHeight(ball.pos, ball.vel, 2.05);
          const highNear =
            high !== null &&
            high.t < 0.32 &&
            Math.hypot(high.point.x - m.pos.x, high.point.z - m.pos.z) < 1.4;
          if (contact && contact.t < 0.24 && !m.busy && mayTouch) {
            const d3 = Math.hypot(contact.point.x - m.pos.x, contact.point.z - m.pos.z);
            if (d3 < 1.3) {
              // che tocco fare? alto→palleggio, basso→bagher;
              // all'ultimo tocco entrambi la mandano oltre (mustSendOver)
              m.aiTrigger(highNear ? "palleggio" : "bagher");
            }
          }

          // attacco: se la palla è alta e siamo sotto rete, salta e schiaccia
          if (touches >= 1 && !m.busy && m.grounded && mayTouch) {
            const spikeH = m.reach - 0.25;
            const at = predictAtHeight(ball.pos, ball.vel, spikeH);
            if (
              at &&
              at.t < 0.62 &&
              at.point.z * side > -0.5 && at.point.z * side < 3.6 &&
              Math.hypot(at.point.x - m.pos.x, at.point.z - m.pos.z) < 2.6 &&
              ball.lastTouchTeam === this.team
            ) {
              m.aiTrigger("schiacciata");
            }
          }
        } else {
          // ---------- copertura: percezione della situazione ----------
          // (pattern Utility AI della skill game-ai: posizione = punteggio contesto)
          const twoPlayers = mates.length > 1;
          const base = DEF_POS(side, m.teamIdx as 0 | 1, twoPlayers);

          if (teamHasBall && touches >= 1) {
            // la squadra sta attaccando: copertura a rete dietro l'attaccante
            base.set(m.teamIdx === 0 ? -2.2 : 2.2, 0, side * 4.2);
          } else if (!teamHasBall) {
            // il pallone è degli avversari: anticipa l'attacco
            const at = predictAtHeight(ball.pos, ball.vel, 2.3);
            const oppAttacking = at !== null && at.point.z * side > -1 && at.t < 1.4;
            if (oppAttacking && at) {
              // difesa anticipata: split diagonale intorno al punto d'impatto previsto
              // un giocatore copre la diagonale lunga, l'altro la corta
              const attackerX = clamp(at.point.x, -3.5, 3.5);
              const longSide = attackerX > 0 ? -1 : 1; // attacca da destra -> difendi diagonale sinistra
              const myLong = (m.teamIdx === 0 ? longSide : -longSide) as 1 | -1;
              if (twoPlayers) {
                base.set(myLong * 2.6, 0, side * 7.2); // diagonale profonda
              } else {
                base.set(0, 0, side * 6.8); // 1vs1: centro profondo
              }
            } else {
              // transizione: posizione neutra ma verso la traiettoria probabile
              const land = predictLanding(ball.pos, ball.vel);
              if (land && land.point.z * side > 0.5) {
                base.set(clamp(land.point.x * 0.45, -3.2, 3.2), 0, side * 6.4);
              }
            }
          }

          const dx = base.x - m.pos.x;
          const dz = base.z - m.pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > 0.3) m.setAIMove(dx / dist, dz / dist);
          else m.setAIMove(0, 0);
        }
        continue;
      }

      // ---------- tra i punti: formazione ----------
      if (w.phase === "await-serve" || w.phase === "point" || w.phase === "set-break") {
        const twoPlayers = mates.length > 1;
        let base: THREE.Vector3;
        if (w.serveTeam === this.team) {
          // servizio nostro: in fila dietro la compagna che serve
          base = new THREE.Vector3((m.teamIdx === 0 ? -1 : 1) * 2.6, 0, side * (COURT.halfLength - 1.6));
        } else {
          // ricezione: split diagonale del campo (1 e 2 zona)
          base = twoPlayers
            ? new THREE.Vector3((m.teamIdx === 0 ? -1 : 1) * 2.9, 0, side * (COURT.halfLength - 2.2))
            : new THREE.Vector3(0, 0, side * (COURT.halfLength - 2.0));
        }
        const dx = base.x - m.pos.x;
        const dz = base.z - m.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.3) m.setAIMove((dx / dist) * Math.min(1, dist), (dz / dist) * Math.min(1, dist));
        else m.setAIMove(0, 0);
      }
    }

    // reset servizio al cambio fase
    if (w.phase !== "await-serve") {
      this.serveTimer = 0;
      this.serveDone = false;
    }
    if (w.phase === "await-serve" && w.serveTeam !== this.team) {
      this.serveDone = false;
    }
  }

  // parametri per la qualità dei tocchi CPU
  get errorRate() {
    return this.error;
  }
  get moveSpeed() {
    return this.speed;
  }
  get spikeSpeedRange() {
    return this.spikeSpeed;
  }

  reset() {
    this.timer = 0;
    this.serveTimer = 0;
    this.serveDone = false;
    this.plan = { receiver: -1, target: new THREE.Vector3(), intercept: null, interceptT: 0, interceptH: 0 };
  }
}

export function aimAwayFromDefenders(
  attackersSide: 1 | -1,
  foes: THREE.Vector3[],
  rng: () => number,
): THREE.Vector3 {
  // zone d'attacco: cerca la più lontana dai difensori
  const zones = [
    new THREE.Vector3(-3.7, 0, attackersSide * 7.8),
    new THREE.Vector3(3.7, 0, attackersSide * 7.8),
    new THREE.Vector3(-3.4, 0, attackersSide * 2.6),
    new THREE.Vector3(3.4, 0, attackersSide * 2.6),
    new THREE.Vector3(0, 0, attackersSide * 8.2),
  ];
  let best = zones[0];
  let bestScore = -Infinity;
  for (const z of zones) {
    let score = Infinity;
    for (const f of foes) {
      score = Math.min(score, Math.hypot(f.x - z.x, f.z - z.z));
    }
    score += rng() * 1.4;
    if (score > bestScore) {
      bestScore = score;
      best = z;
    }
  }
  return best.clone();
}

export const clampToZone = (v: THREE.Vector3) => {
  v.x = clamp(v.x, -COURT.halfWidth - 2.5, COURT.halfWidth + 2.5);
  v.z = clamp(v.z, -COURT.halfLength - 2.5, COURT.halfLength + 2.5);
  return v;
};
