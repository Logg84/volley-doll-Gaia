// ============ Motore regole pallavolo (FIVB, rally point) ============
import type { MatchPhase, HudState } from "./types";
import { RULES } from "./constants";

export interface RallyEndInfo {
  winner: 0 | 1; // 0 = squadra A (utente), 1 = squadra B
  reason: string; // titolo banner
  detail: string; // sotto-testo banner
}

export class RulesEngine {
  teamNames: [string, string] = ["Squadra A", "Squadra B"];
  score: [number, number] = [0, 0];
  sets: [number, number] = [0, 0];
  setNumber = 1;
  setScores: string[] = [];
  serveTeam: 0 | 1 = 0;
  serverIdx: [number, number] = [0, 0];
  phase: MatchPhase = "await-serve";
  phaseTimer = 0;
  banner = "";
  bannerSub = "";
  firstServerThisSet: 0 | 1 = 0;
  private tbSwapped = false;
  private pendingCourtSwap = false;
  private serveFlip = 0;

  constructor(
    private readonly setsToWin = RULES.setsToWin,
    private readonly playersPerTeam = 2,
  ) {}

  get targetPoints(): number {
    return this.isTieBreak ? RULES.tieBreakPoints : RULES.setPoints;
  }

  get isTieBreak(): boolean {
    return this.setNumber === this.setsToWin * 2 - 1; // 5° set in un best-of-5
  }

  get matchOver(): boolean {
    return this.sets[0] >= this.setsToWin || this.sets[1] >= this.setsToWin;
  }

  get winner(): 0 | 1 | null {
    if (this.sets[0] >= this.setsToWin) return 0;
    if (this.sets[1] >= this.setsToWin) return 1;
    return null;
  }

  startMatch(firstServer: 0 | 1) {
    this.score = [0, 0];
    this.sets = [0, 0];
    this.setNumber = 1;
    this.setScores = [];
    this.serveTeam = firstServer;
    this.firstServerThisSet = firstServer;
    this.serverIdx = [0, 0];
    this.tbSwapped = false;
    this.phase = "await-serve";
    this.phaseTimer = 0;
    this.banner = "Inizia la partita!";
    this.bannerSub = `Serve ${this.teamNames[firstServer]}`;
  }

  /** chi ha vinto il pallone: aggiorna punteggio e transizioni di fase */
  rallyPoint(info: RallyEndInfo): { setEnded: boolean; matchEnded: boolean; courtSwapNow: boolean } {
    const w = info.winner;
    this.score[w] += 1;
    this.banner = info.reason;
    this.bannerSub = info.detail;

    let setEnded = false;
    let matchEnded = false;
    let courtSwapNow = false;

    const target = this.targetPoints;
    if (this.score[w] >= target && this.score[w] - this.score[1 - w] >= RULES.advantage) {
      // set vinto
      setEnded = true;
      this.setScores.push(`${this.score[0]}-${this.score[1]}`);
      this.sets[w] += 1;
      this.banner = `Set ${this.setNumber} a ${this.teamNames[w]}!`;
      this.bannerSub = `${this.score[0]}-${this.score[1]}`;
      this.score = [0, 0];
      this.tbSwapped = false;
      if (this.sets[w] >= this.setsToWin) {
        matchEnded = true;
      } else {
        this.setNumber += 1;
        this.pendingCourtSwap = true;
        courtSwapNow = true; // cambio metà campo tra un set e il successivo
        this.phase = "set-break";
        this.phaseTimer = 0;
      }
    } else if (this.isTieBreak) {
      // cambio campo a 8 punti nel tie-break
      const total = this.score[0] + this.score[1];
      if (total === RULES.tbCourtSwapAt && !this.tbSwapped) {
        this.tbSwapped = true;
        courtSwapNow = true;
      }
    }

    if (!setEnded) {
      // cambio palla: se chi ha vinto non serviva, prende il servizio e ruota
      if (this.serveTeam !== w) {
        this.serveTeam = w;
        // rotazione battitrice: modulo il numero di giocatrici in squadra
        // (in 1vs1 resta sempre 0 — prima era %2 fisso e il serverIdx puntava a una giocatrice inesistente)
        this.serverIdx[w] = (this.serverIdx[w] + 1) % this.playersPerTeam;
      }
    }

    return { setEnded, matchEnded, courtSwapNow };
  }

  /** chiamato dal motore quando cambia palla nel tie-break (nessun punto) */
  noteTieBreakSwapDone() {
    this.pendingCourtSwap = false;
  }

  /** transizione dopo il banner del punto */
  update(dt: number, onPhaseChange: (p: MatchPhase) => void) {
    this.phaseTimer += dt;
    if (this.phase === "point" && this.phaseTimer > 2.1) {
      this.phase = "await-serve";
      this.phaseTimer = 0;
      this.banner = "";
      this.bannerSub = "";
      onPhaseChange(this.phase);
    } else if (this.phase === "set-break" && this.phaseTimer > 3.2) {
      this.phase = "await-serve";
      this.phaseTimer = 0;
      this.banner = `Set ${this.setNumber}`;
      this.bannerSub = this.isTieBreak ? "Tie-break a 15 punti" : "Si parte!";
      this.pendingCourtSwap = false;
      // nel set successivo serve per primo chi non ha servito per primo nel precedente
      const nextFirst = (1 - this.firstServerThisSet) as 0 | 1;
      this.firstServerThisSet = nextFirst;
      this.serveTeam = nextFirst;
      onPhaseChange(this.phase);
    }
  }

  /** punto segnato -> fase point (festa) */
  enterPointPhase() {
    this.phase = "point";
    this.phaseTimer = 0;
  }

  enterRally() {
    this.phase = "rally";
    this.phaseTimer = 0;
    this.banner = "";
    this.bannerSub = "";
  }

  enterMatchEnd() {
    this.phase = "match-end";
    this.phaseTimer = 0;
    const w = this.winner!;
    this.banner = `${this.teamNames[w]} vince la partita!`;
    this.bannerSub = this.setScores.join("  ·  ");
  }

  hudState(extra: Partial<HudState>): HudState {
    const setPointTeam = (t: 0 | 1) =>
      this.score[t] >= this.targetPoints - 1 &&
      this.score[t] - this.score[1 - t] >= 1 &&
      this.sets[t] < this.setsToWin
        ? this.sets[t] === this.setsToWin - 1
          ? "match"
          : "set"
        : null;
    let banner = this.banner;
    const sp = setPointTeam(0);
    const spB = setPointTeam(1);
    if (this.phase === "await-serve" && (sp || spB)) {
      const team = sp ? this.teamNames[0] : this.teamNames[1];
      banner = sp === "match" || spB === "match" ? `Match point: ${team}!` : `Set point: ${team}!`;
    }
    return {
      phase: this.phase,
      scoreA: this.score[0],
      scoreB: this.score[1],
      setsA: this.sets[0],
      setsB: this.sets[1],
      setNumber: this.setNumber,
      serveTeam: this.serveTeam === 0 ? "A" : "B",
      touchesLeft: RULES.maxTeamTouches,
      banner,
      bannerSub: this.phase === "await-serve" ? "" : this.bannerSub,
      setScores: this.setScores,
      powerMeter: 0,
      serveAiming: false,
      matchOver: this.matchOver,
      userWon: this.winner === 0,
      isTieBreak: this.isTieBreak,
      phaseTimer: this.phaseTimer,
      ...extra,
    };
  }
}
