// ============ Tipi condivisi di VolleyDolls ============

export type EyeShape = "tondi" | "mandorla" | "luminosi";
export type BrowShape = "sottili" | "folte" | "arcuate";
export type MouthShape = "sorriso" | "seria" | "risata" | "bocciolo";
export type HairStyle =
  | "coda-alta"
  | "doppie-code"
  | "caschetto"
  | "lungo"
  | "chignon"
  | "afro"
  | "corto"
  | "trecce";
export type JerseyPattern = "tinta-unita" | "fascia" | "strisce" | "cuoricini";
export type SockStyle = "assenti" | "corti" | "alti";

export interface DollBody {
  height: number; // 0.85 .. 1.15 (scala della statura)
  shoulders: number; // 0.8 .. 1.3
  chest: number; // 0.85 .. 1.25
  waist: number; // 0.75 .. 1.25
  hips: number; // 0.85 .. 1.3
  legs: number; // 0.85 .. 1.2 (lunghezza relativa gambe)
  arms: number; // 0.9 .. 1.15
  head: number; // 0.85 .. 1.3
}

export interface DollFace {
  eyes: EyeShape;
  eyeColor: string;
  brows: BrowShape;
  mouth: MouthShape;
  blush: boolean;
  freckles: boolean;
  lashes: boolean;
}

export interface DollHair {
  style: HairStyle;
  color: string;
}

export interface DollOutfit {
  jersey: string;
  jerseyAccent: string;
  pattern: JerseyPattern;
  number: number; // 1..99
  shorts: string;
  socks: SockStyle;
  socksColor: string;
  shoes: string;
  kneePads: boolean;
  kneePadsColor: string;
  headband: boolean;
  headbandColor: string;
  wristbands: boolean;
}

export interface DollConfig {
  name: string;
  body: DollBody;
  skin: string;
  face: DollFace;
  hair: DollHair;
  outfit: DollOutfit;
}

// ---------- Squadre e campionato ----------

export interface TeamDef {
  id: string;
  name: string;
  color: string;
  color2: string;
  strength: number; // 50..95
}

export interface GroupResultRow {
  teamId: string;
  played: number;
  won: number;
  lost: number;
  setsWon: number;
  setsLost: number;
  points: number; // punteggio FIVB (3/2/1/0)
}

export type ChampPhase = "gironi" | "ottavi" | "quarti" | "semifinali" | "finale" | "finale-3" | "done";

export interface MatchResult {
  // esito di una partita simulata o giocata, set vinti per squadra
  aId: string;
  bId: string;
  setsA: number;
  setsB: number;
  setScores: string[];
  played: boolean; // giocata dall'utente o simulata
}

export interface ChampState {
  season: number;
  teamId: string; // squadra dell'utente
  teams: TeamDef[];
  groups: string[][]; // 4 gironi da 4 teamId
  groupResults: Record<string, GroupResultRow>;
  groupSchedule: { round: number; matches: [string, string][] }[];
  groupRoundPlayed: number; // 0..3
  phase: ChampPhase;
  bracket: Record<string, MatchResult | null>; // chiavi: o1..o8, q1..q4, s1..s2, f, f3
  eliminated: boolean;
  champion: string | null;
}

// ---------- Partita ----------

export type Difficulty = "facile" | "normale" | "difficile";

export interface MatchConfig {
  mode: "singola" | "campionato";
  playersPerTeam: 1 | 2;
  difficulty: Difficulty;
  setsToWin: number; // 3 = best of 5 (FIVB)
  userTeamName: string;
  userDolls: DollConfig[];
  opponentTeamName: string;
  opponentDolls: DollConfig[];
  userFace?: string | null; // dataURL del foto-volto (opzionale)
}

export type MatchPhase =
  | "await-serve"
  | "serve-toss"
  | "rally"
  | "point"
  | "set-break"
  | "match-end";

// Dati vivi che il motore pubblica verso la UI React
export interface HudState {
  phase: MatchPhase;
  scoreA: number; // punti set corrente, squadra A = squadra dell'utente
  scoreB: number;
  setsA: number;
  setsB: number;
  setNumber: number;
  serveTeam: "A" | "B";
  touchesLeft: number; // tocchi rimanenti della squadra che ha toccato
  banner: string;
  bannerSub: string;
  setScores: string[];
  powerMeter: number; // 0..1 carica battuta (UI)
  serveAiming: boolean;
  matchOver: boolean;
  userWon: boolean;
  isTieBreak: boolean;
  phaseTimer: number;
}
