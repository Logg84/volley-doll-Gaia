// ============ Campionato: 16 squadre, 4 gironi, tabellone ============
import type { ChampPhase, ChampState, GroupResultRow, MatchResult, TeamDef } from "./types";
import { CPU_TEAMS } from "./names";
import { RNG } from "./rng";

export function newChampionship(userTeamName: string, userColor: string, userColor2: string, seed?: number): ChampState {
  const rng = new RNG(seed ?? Date.now() % 100000);
  const userTeam: TeamDef = {
    id: "user",
    name: userTeamName,
    color: userColor,
    color2: userColor2,
    strength: 80,
  };
  // 15 squadre CPU a caso tra le 16 disponibili
  const pool = [...CPU_TEAMS];
  const chosen: TeamDef[] = [];
  while (chosen.length < 15 && pool.length > 0) {
    const i = rng.int(0, pool.length - 1);
    chosen.push(pool.splice(i, 1)[0]);
  }
  const teams = [userTeam, ...chosen];

  // 4 gironi da 4: la squadra dell'utente in A, le altre sorteggiate
  const others = chosen.slice();
  const groups: string[][] = [["user"], [], [], []];
  for (let g = 1; g < 4; g++) {
    while (groups[g].length < 4) {
      groups[g].push(others.splice(rng.int(0, others.length - 1), 1)[0].id);
    }
  }
  // completa il girone A
  while (groups[0].length < 4) groups[0].push(others.splice(rng.int(0, others.length - 1), 1)[0].id);

  // calendario round-robin per girone (3 giornate)
  const groupSchedule = [0, 1, 2].map((round) => {
    const matches: [string, string][] = [];
    for (const group of groups) {
      // schema fisso per 4 squadre [0,1,2,3]
      const pairs: [number, number][][] = [
        [[0, 1], [2, 3]],
        [[0, 2], [1, 3]],
        [[0, 3], [1, 2]],
      ];
      for (const [a, b] of pairs[round]) {
        matches.push([group[a], group[b]]);
      }
    }
    return { round: round + 1, matches };
  });

  const groupResults: Record<string, GroupResultRow> = {};
  for (const t of teams) {
    groupResults[t.id] = {
      teamId: t.id, played: 0, won: 0, lost: 0, setsWon: 0, setsLost: 0, points: 0,
    };
  }

  const bracket: Record<string, MatchResult | null> = {};
  for (const k of ["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8", "q1", "q2", "q3", "q4", "s1", "s2", "f", "f3"]) {
    bracket[k] = null;
  }

  return {
    season: 1,
    teamId: "user",
    teams,
    groups,
    groupResults,
    groupSchedule,
    groupRoundPlayed: 0,
    phase: "gironi",
    bracket,
    eliminated: false,
    champion: null,
  };
}

export function teamById(state: ChampState, id: string): TeamDef {
  return state.teams.find((t) => t.id === id) ?? state.teams[0];
}

export function teamName(state: ChampState, id: string): string {
  return teamById(state, id).name;
}

// ---------- simulazione partita CPU vs CPU ----------

function simulateSet(rng: RNG, pA: number, isTB: boolean): [number, number] {
  const target = isTB ? 15 : 25;
  let a = 0;
  let b = 0;
  // simulazione punto per punto
  let pa = pA;
  while (true) {
    if (rng.next() < pa) a++;
    else b++;
    if ((a >= target || b >= target) && Math.abs(a - b) >= 2) break;
    // leggero drift verso il più forte col passare del set
    pa = Math.min(0.92, Math.max(0.08, pa + (pA - 0.5) * 0.0015));
  }
  return [a, b];
}

export function simulateMatch(rng: RNG, aId: string, bId: string, strengthA: number, strengthB: number): MatchResult {
  const diff = (strengthA - strengthB) / 14;
  const pA = 1 / (1 + Math.exp(-diff));
  let setsA = 0;
  let setsB = 0;
  const setScores: string[] = [];
  for (let s = 1; s <= 5; s++) {
    const isTB = s === 5;
    // nei set il match è più equilibrato
    const ps = 0.5 + (pA - 0.5) * 0.8;
    const [x, y] = simulateSet(rng, ps, isTB);
    setScores.push(`${x}-${y}`);
    if (x > y) setsA++;
    else setsB++;
    if (setsA === 3 || setsB === 3) break;
  }
  return { aId, bId, setsA, setsB, setScores, played: false };
}

// ---------- gestione gironi ----------

function applyResult(state: ChampState, r: MatchResult) {
  const ra = state.groupResults[r.aId];
  const rb = state.groupResults[r.bId];
  if (!ra || !rb) return;
  ra.played++;
  rb.played++;
  ra.setsWon += r.setsA;
  ra.setsLost += r.setsB;
  rb.setsWon += r.setsB;
  rb.setsLost += r.setsA;
  if (r.setsA > r.setsB) {
    ra.won++;
    rb.lost++;
    ra.points += r.setsB === 2 ? 2 : 3;
    rb.points += r.setsB === 2 ? 1 : 0;
  } else {
    rb.won++;
    ra.lost++;
    rb.points += r.setsA === 2 ? 2 : 3;
    ra.points += r.setsA === 2 ? 1 : 0;
  }
}

export function userMatchThisRound(state: ChampState): [string, string] | null {
  if (state.phase !== "gironi" || state.groupRoundPlayed >= 3) return null;
  const round = state.groupSchedule[state.groupRoundPlayed];
  return round.matches.find(([a, b]) => a === state.teamId || b === state.teamId) ?? null;
}

/**
 * Registra la partita dell'utente della giornata corrente e simula tutte le altre.
 */
export function playRound(state: ChampState, userResult: MatchResult, rng: RNG): ChampState {
  if (state.phase !== "gironi") return state;
  const round = state.groupSchedule[state.groupRoundPlayed];
  for (const [a, b] of round.matches) {
    const isUser = a === state.teamId || b === state.teamId;
    let res: MatchResult;
    if (isUser) {
      res = { ...userResult, aId: a, bId: b, played: true };
    } else {
      res = simulateMatch(rng, a, b, teamById(state, a).strength, teamById(state, b).strength);
    }
    applyResult(state, res);
  }
  state.groupRoundPlayed += 1;
  if (state.groupRoundPlayed >= 3) {
    buildBracket(state, rng);
    state.phase = "ottavi";
  }
  return state;
}

function rankGroup(state: ChampState, group: string[]): string[] {
  return [...group].sort((x, y) => {
    const rx = state.groupResults[x];
    const ry = state.groupResults[y];
    if (ry.points !== rx.points) return ry.points - rx.points;
    const sx = rx.setsLost === 0 ? 99 : rx.setsWon / rx.setsLost;
    const sy = ry.setsLost === 0 ? 99 : ry.setsWon / ry.setsLost;
    if (sy !== sx) return sy - sx;
    return x.localeCompare(y);
  });
}

/** classifica di un girone per la visualizzazione */
export function rankGroupDisplay(state: ChampState, group: string[]): string[] {
  return rankGroup(state, group);
}

/** accoppiamenti incrociati ottavi: A1-B4, C1-D4, B1-A4, D1-C4, A2-B3, C2-D3, B2-A3, D2-C3 */
function buildBracket(state: ChampState, rng: RNG) {
  const [A, B, C, D] = state.groups.map((g) => rankGroup(state, g));
  const pairings: [string, string][] = [
    [A[0], B[3]], [C[0], D[3]], [B[0], A[3]], [D[0], C[3]],
    [A[1], B[2]], [C[1], D[2]], [B[1], A[2]], [D[1], C[2]],
  ];
  const keys = ["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8"];
  pairings.forEach(([a, b], i) => {
    state.bracket[keys[i]] = { aId: a, bId: b, setsA: 0, setsB: 0, setScores: [], played: false } as unknown as MatchResult;
  });
  void rng;
}

// ---------- tabellone a eliminazione ----------

const BRACKET_STRUCTURE: Record<ChampPhase, { keys: string[]; next: ChampPhase; nextKeys: string[]; final?: boolean }> = {
  ottavi: { keys: ["o1", "o2", "o3", "o4", "o5", "o6", "o7", "o8"], next: "quarti", nextKeys: ["q1", "q2", "q3", "q4"] },
  quarti: { keys: ["q1", "q2", "q3", "q4"], next: "semifinali", nextKeys: ["s1", "s2"] },
  semifinali: { keys: ["s1", "s2"], next: "finale", nextKeys: ["f", "f3"] },
  finale: { keys: ["f", "f3"], next: "done", nextKeys: [] },
  "finale-3": { keys: ["f3"], next: "done", nextKeys: [] },
  gironi: { keys: [], next: "ottavi", nextKeys: [] },
  done: { keys: [], next: "done", nextKeys: [] },
};

export function bracketPairing(state: ChampState): { key: string; aId: string; bId: string } | null {
  const phase = state.phase;
  if (phase === "gironi" || phase === "done") return null;
  const struct = BRACKET_STRUCTURE[phase];
  for (const k of struct.keys) {
    const m = state.bracket[k];
    if (m && m.setsA === 0 && m.setsB === 0 && !m.played) {
      const involvesUser = m.aId === state.teamId || m.bId === state.teamId;
      if (involvesUser) return { key: k, aId: m.aId, bId: m.bId };
    }
  }
  return null;
}

/**
 * Avanza la fase corrente del tabellone: gioca la partita dell'utente (risultato dato)
 * e simula tutte le altre; poi costruisce il turno successivo.
 */
export function advanceBracket(state: ChampState, userResult: MatchResult | null, rng: RNG): ChampState {
  const phase = state.phase;
  if (phase === "gironi" || phase === "done") return state;
  const struct = BRACKET_STRUCTURE[phase];

  // partita dell'utente in questa fase
  let userKey: string | null = null;
  for (const k of struct.keys) {
    const m = state.bracket[k];
    if (m && (m.aId === state.teamId || m.bId === state.teamId) && !m.played) {
      userKey = k;
      break;
    }
  }

  if (userKey && userResult) {
    const slot = state.bracket[userKey]!;
    const userIsA = slot.aId === state.teamId;
    slot.setsA = userIsA ? userResult.setsA : userResult.setsB;
    slot.setsB = userIsA ? userResult.setsB : userResult.setsA;
    slot.setScores = userResult.setScores;
    slot.played = true;
  }

  // simula le altre
  for (const k of struct.keys) {
    const m = state.bracket[k];
    if (!m || m.played) continue;
    if (m.aId === state.teamId || m.bId === state.teamId) {
      // l'utente non ha giocato: è stato eliminato? segna come persa
      continue;
    }
    const res = simulateMatch(rng, m.aId, m.bId, teamById(state, m.aId).strength, teamById(state, m.bId).strength);
    m.setsA = res.setsA;
    m.setsB = res.setsB;
    m.setScores = res.setScores;
    m.played = true;
  }

  // se l'utente doveva giocare ma non ha dato risultato: eliminata
  if (userKey && !userResult) {
    const slot = state.bracket[userKey]!;
    const userIsA = slot.aId === state.teamId;
    if (userIsA) {
      slot.setsB = 3;
      slot.setsA = 0;
    } else {
      slot.setsA = 3;
      slot.setsB = 0;
    }
    slot.played = true;
    state.eliminated = true;
  }

  // verifica eliminazione dalla partita giocata
  if (userKey && userResult) {
    const slot = state.bracket[userKey]!;
    const userIsA = slot.aId === state.teamId;
    const userSets = userIsA ? slot.setsA : slot.setsB;
    if (userSets < 3) state.eliminated = true;
  }

  // costruzione turno successivo
  if (phase === "ottavi") {
    for (let i = 0; i < 4; i++) {
      const w1 = winnerOf(state, struct.keys[i * 2]);
      const w2 = winnerOf(state, struct.keys[i * 2 + 1]);
      state.bracket[`q${i + 1}`] = { aId: w1, bId: w2, setsA: 0, setsB: 0, setScores: [], played: false };
    }
    state.phase = "quarti";
  } else if (phase === "quarti") {
    const w1 = winnerOf(state, "q1");
    const w2 = winnerOf(state, "q2");
    const w3 = winnerOf(state, "q3");
    const w4 = winnerOf(state, "q4");
    state.bracket.s1 = { aId: w1, bId: w2, setsA: 0, setsB: 0, setScores: [], played: false };
    state.bracket.s2 = { aId: w3, bId: w4, setsA: 0, setsB: 0, setScores: [], played: false };
    state.phase = "semifinali";
  } else if (phase === "semifinali") {
    const f1 = winnerOf(state, "s1");
    const f2 = winnerOf(state, "s2");
    const l1 = loserOf(state, "s1");
    const l2 = loserOf(state, "s2");
    state.bracket.f = { aId: f1, bId: f2, setsA: 0, setsB: 0, setScores: [], played: false };
    state.bracket.f3 = { aId: l1, bId: l2, setsA: 0, setsB: 0, setScores: [], played: false };
    state.phase = "finale";
  } else if (phase === "finale") {
    state.champion = winnerOf(state, "f");
    state.phase = "done";
  }

  return state;
}

function winnerOf(state: ChampState, key: string): string {
  const m = state.bracket[key];
  if (!m) return "";
  return m.setsA > m.setsB ? m.aId : m.bId;
}

function loserOf(state: ChampState, key: string): string {
  const m = state.bracket[key];
  if (!m) return "";
  return m.setsA > m.setsB ? m.bId : m.aId;
}

/**
 * L'utente è ancora in corsa? (non eliminato e campionato non finito)
 */
export function userAlive(state: ChampState): boolean {
  if (state.phase === "done") return false;
  if (state.phase === "gironi") return true;
  return !state.eliminated;
}

export const PHASE_LABEL: Record<ChampPhase, string> = {
  gironi: "Fase a gironi",
  ottavi: "Ottavi di finale",
  quarti: "Quarti di finale",
  semifinali: "Semifinali",
  finale: "Finali",
  "finale-3": "Finale 3° posto",
  done: "Campionato concluso",
};
