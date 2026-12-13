// Test della logica del campionato: gironi -> tabellone -> campione
import { newChampionship, playRound, advanceBracket, userAlive, bracketPairing, teamName, simulateMatch } from "../src/game/championship";
import { RNG } from "../src/game/rng";
import type { MatchResult } from "../src/game/types";

function fakeUserResult(win: boolean): MatchResult {
  return {
    aId: "user",
    bId: "opp",
    setsA: win ? 3 : 1,
    setsB: win ? 1 : 3,
    setScores: win ? ["25-18", "22-25", "25-20", "25-15"] : ["20-25", "25-22", "18-25", "20-25"],
    played: true,
  };
}

let fails = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) {
    fails++;
    console.error("FALLITO:", msg);
  } else {
    console.log("ok:", msg);
  }
};

// ---- simulazione completa: l'utente vince sempre ----
{
  const rng = new RNG(42);
  let st = newChampionship("Le Stelle Rosa", "#ff5ea8", "#ffffff", 42);
  assert(st.groups.length === 4, "4 gironi");
  assert(st.groups.every((g) => g.length === 4), "ogni girone ha 4 squadre");
  assert(st.groups.flat().length === 16, "16 squadre totali");
  assert(st.groupSchedule.length === 3, "3 giornate");
  assert(st.groupSchedule.every((r) => r.matches.length === 8), "8 partite per giornata");
  // il calendario non deve ripetere coppie
  const seen = new Set<string>();
  for (const r of st.groupSchedule) for (const [a, b] of r.matches) seen.add(a + "|" + b);
  assert(seen.size === 24, "24 accoppiamenti unici (giornate valide)");

  // giornata 1-3: l'utente vince sempre
  for (let i = 0; i < 3; i++) {
    st = playRound(st, fakeUserResult(true), rng);
  }
  assert(st.phase === "ottavi", "dopo i gironi si va agli ottavi, fase=" + st.phase);
  assert(st.groupRoundPlayed === 3, "3 giornate giocate");
  const userRow = st.groupResults["user"];
  assert(userRow.played === 3 && userRow.won === 3, "utente 3 vittorie su 3");
  assert(userRow.points === 9, "utente 9 punti, punti=" + userRow.points);

  // tabellone: l'utente vince fino alla finale
  const phases = ["ottavi", "quarti", "semifinali"] as const;
  for (const ph of phases) {
    assert(st.phase === ph, "fase corrente " + ph);
    const pairing = bracketPairing(st);
    assert(pairing !== null, "accoppiamento utente presente in " + ph);
    st = advanceBracket(st, fakeUserResult(true), rng);
  }
  assert(st.phase === "finale", "arrivo in finale");
  assert(!st.eliminated, "utente non eliminata");
  // finale: vittoria!
  st = advanceBracket(st, fakeUserResult(true), rng);
  assert(st.phase === "done", "campionato concluso");
  assert(st.champion === "user", "l'utente è campione! champion=" + st.champion);
}

// ---- simulazione: l'utente perde agli ottavi ----
{
  const rng = new RNG(99);
  let st = newChampionship("Le Stelle Rosa", "#ff5ea8", "#ffffff", 99);
  for (let i = 0; i < 3; i++) st = playRound(st, fakeUserResult(false), rng);
  assert(st.phase === "ottavi", "ottavi raggiunti (perdente)");
  st = advanceBracket(st, fakeUserResult(false), rng);
  assert(st.eliminated, "utente eliminata");
  assert(!userAlive(st), "utente non più in corsa");
  // simula fino alla fine automaticamente
  let guard = 0;
  while (st.phase !== "done" && guard < 8) {
    st = advanceBracket(st, null, rng);
    guard++;
  }
  assert(st.phase === "done", "campionato completato automaticamente");
  assert(st.champion !== null && st.champion !== "", "c'è un campione: " + teamName(st, st.champion!));
}

// ---- simulazione partite CPU: plausibilità ----
{
  const rng = new RNG(7);
  let favWins = 0;
  for (let i = 0; i < 50; i++) {
    const r = simulateMatch(rng, "a", "b", 90, 60);
    if (r.setsA > r.setsB) favWins++;
    const total = r.setsA + r.setsB;
    if (total < 3 || total > 5) {
      fails++;
      console.error("FALLITO: set totali strani", r.setsA, r.setsB);
    }
  }
  assert(favWins >= 40, "la favorita (90 vs 60) vince spesso: " + favWins + "/50");

  let evenWins = 0;
  for (let i = 0; i < 50; i++) {
    const r = simulateMatch(rng, "a", "b", 75, 75);
    if (r.setsA > r.setsB) evenWins++;
  }
  assert(evenWins >= 15 && evenWins <= 35, "squadre pari: equilibrio, vinte da A=" + evenWins + "/50");
}

console.log(fails === 0 ? "\nTUTTI I TEST CAMPIONATO SUPERATI" : `\n${fails} TEST FALLITI`);
process.exit(fails === 0 ? 0 : 1);
