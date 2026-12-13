// Test del motore regole FIVB e della fisica della palla
import { RulesEngine } from "../src/game/rules";
import { solveArc, predictAtHeight, clearsNet, newBallState, stepBall, type BallEvent } from "../src/game/ball";
import * as THREE from "three";
import { PHYS, COURT } from "../src/game/constants";

let fails = 0;
const assert = (cond: boolean, msg: string) => {
  if (!cond) {
    fails++;
    console.error("FALLITO:", msg);
  } else {
    console.log("ok:", msg);
  }
};

// ---- regole: set a 25 con vantaggio 2 ----
{
  const r = new RulesEngine(3);
  r.teamNames = ["A", "B"];
  r.startMatch(0);
  for (let i = 0; i < 24; i++) r.rallyPoint({ winner: 0, reason: "", detail: "" });
  assert(r.score[0] === 24 && r.score[1] === 0 && r.phase === "await-serve", "punteggio in corso a 24-0");
  // 25° punto senza 2 di vantaggio: B ne ha 0, quindi set finito
  const res = r.rallyPoint({ winner: 0, reason: "", detail: "" });
  assert(res.setEnded, "set vinto a 25-0");
  assert(res.courtSwapNow, "cambio campo tra set consecutivi");
  assert(r.sets[0] === 1 && r.setNumber === 2, "set 1 vinto, si passa al set 2");
  assert(r.setScores[0] === "25-0", "score registrato 25-0");
}

// ---- vantaggio di 2: 24-24 richiede lo slancio ----
{
  const r = new RulesEngine(3);
  r.teamNames = ["A", "B"];
  r.startMatch(0);
  for (let i = 0; i < 12; i++) r.rallyPoint({ winner: 0, reason: "", detail: "" });
  for (let i = 0; i < 12; i++) r.rallyPoint({ winner: 1, reason: "", detail: "" });
  for (let i = 0; i < 12; i++) r.rallyPoint({ winner: 0, reason: "", detail: "" }); // 24-12
  for (let i = 0; i < 12; i++) r.rallyPoint({ winner: 1, reason: "", detail: "" }); // 24-24
  let res = r.rallyPoint({ winner: 0, reason: "", detail: "" }); // 25-24
  assert(!res.setEnded, "25-24 non basta (vantaggio 2)");
  res = r.rallyPoint({ winner: 0, reason: "", detail: "" }); // 26-24
  assert(res.setEnded, "26-24 vince il set");
}

// ---- tie-break a 15 nel 5° set ----
{
  const r = new RulesEngine(3);
  r.teamNames = ["A", "B"];
  r.startMatch(0);
  // A vince set 1 e 3, B vince set 2 e 4
  const winSet = (t: 0 | 1) => {
    let res = { setEnded: false } as ReturnType<RulesEngine["rallyPoint"]>;
    while (!res.setEnded) res = r.rallyPoint({ winner: t, reason: "", detail: "" });
  };
  winSet(0); winSet(1); winSet(0); winSet(1);
  assert(r.setNumber === 5 && r.isTieBreak, "5° set = tie-break");
  assert(r.targetPoints === 15, "target tie-break = 15");
  for (let i = 0; i < 14; i++) r.rallyPoint({ winner: 0, reason: "", detail: "" });
  const res = r.rallyPoint({ winner: 0, reason: "", detail: "" });
  assert(res.setEnded && res.matchEnded, "15° punto chiude match al tie-break");
  assert(!res.courtSwapNow, "nessun cambio campo dopo il set conclusivo");
  assert(r.winner === 0, "A campione");
  assert(r.setScores.length === 5, "5 set registrati");
}

// ---- cambio servizio e rotazione ----
{
  const r = new RulesEngine(3);
  r.teamNames = ["A", "B"];
  r.startMatch(0);
  assert(r.serveTeam === 0, "serve A all'inizio");
  r.rallyPoint({ winner: 1, reason: "", detail: "" });
  assert(r.serveTeam === 1 && r.serverIdx[1] === 1, "B prende il servizio e ruota la battitrice (regola beach)");
  r.rallyPoint({ winner: 1, reason: "", detail: "" });
  assert(r.serveTeam === 1 && r.serverIdx[1] === 1, "chi vince serve ancora, stessa battitrice");
  r.rallyPoint({ winner: 0, reason: "", detail: "" });
  assert(r.serveTeam === 0 && r.serverIdx[0] === 1, "A riconquista il servizio e ruota la battitrice");
}

// ---- fisica: solveArc raggiunge il bersaglio ----
{
  const from = new THREE.Vector3(0, 1.5, -8);
  const to = new THREE.Vector3(3, 0.1, 6);
  const T = 1.2;
  const v = solveArc(from, to, T);
  // verifica: posizione al tempo T
  const px = from.x + v.x * T;
  const py = from.y + v.y * T - 0.5 * PHYS.gravity * T * T;
  const pz = from.z + v.z * T;
  assert(Math.abs(px - to.x) < 1e-6 && Math.abs(py - to.y) < 1e-6 && Math.abs(pz - to.z) < 1e-6, "solveArc arriva esattamente al bersaglio");
}

// ---- fisica: clearsNet ----
{
  // palla a 1.5m che deve superare rete 2.24 con bersaglio lontano
  const from = new THREE.Vector3(0, 1.5, -8);
  const to = new THREE.Vector3(0, 0.1, 7);
  const vFlat = solveArc(from, to, 0.75); // molto tesa
  const vLofted = solveArc(from, to, 1.6); // alta
  const dir = 1 as 1 | -1;
  assert(clearsNet(from, vLofted, dir), "la parabola alta supera la rete");
  // la traiettoria molto tesa potrebbe non superarla: entrambi i casi sono informativi
  console.log("   (info) traiettoria tesa supera la rete:", clearsNet(from, vFlat, dir));
}

// ---- fisica: predictAtHeight ----
{
  const pos = new THREE.Vector3(0, 2, -5);
  const v = new THREE.Vector3(1, 3, 4);
  const p = predictAtHeight(pos, v, 1.0);
  assert(p !== null, "previsione trovata");
  if (p) {
    assert(p.t > 0, "tempo positivo: " + p.t.toFixed(2));
    // verifica coerenza
    const y = pos.y + v.y * p.t - 4.905 * p.t * p.t;
    assert(Math.abs(y - 1.0) < 0.05, "altezza prevista coerente");
  }
}

// ---- fisica: attraversamento rete e collisione ----
{
  const b = newBallState();
  b.pos.set(0, 3, -0.2);
  b.vel.set(0, 0, 10);
  const events: BallEvent[] = [];
  stepBall(b, 0.05, (e) => events.push(e));
  const crossed = events.find((e) => e.type === "crossed");
  assert(!!crossed && crossed.aboveNet && !crossed.outsideAntenna, "attraversamento sopra la rete e dentro le antenne");
  assert(b.served, "la palla segna il superamento della rete");
}
{
  const b = newBallState();
  b.pos.set(0, 1.5, -0.2);
  b.vel.set(0, 0, 10);
  const events: BallEvent[] = [];
  stepBall(b, 0.05, (e) => events.push(e));
  assert(events.some((e) => e.type === "net"), "collisione con la rete rilevata");
  assert(!b.dead, "il contatto con la rete non chiude da solo il rally");
}

// ---- fisica: il punto di caduta usa l'impatto, non la fine del frame ----
{
  const b = newBallState();
  b.pos.set(4.15, 0.5, -2);
  b.vel.set(10, -10, 0);
  const floors: { pos: THREE.Vector3; insideCourt: boolean; side: 1 | -1 }[] = [];
  stepBall(b, 0.05, (e) => {
    if (e.type === "floor") floors.push(e);
  });
  assert(floors.length === 1, "rilevato un impatto col pavimento");
  const floor = floors[0];
  if (floor) {
    assert(floor.insideCourt, "palla dentro: si valuta il punto effettivo d'impatto");
    assert(floor.pos.x <= COURT.halfWidth + 0.05, "posizione evento all'impatto, non a fine frame");
  }
}

// ---- palla: stato iniziale ----
{
  const b = newBallState();
  assert(b.lastTouchTeam === null && b.teamTouches === 0 && !b.dead, "stato palla iniziale");
  assert(COURT.halfLength === 9 && COURT.halfWidth === 4.5, "campo regolamentare 18x9");
  assert(COURT.netHeight === 2.24, "rete a 2.24 m");
}

console.log(fails === 0 ? "\nTUTTI I TEST REGOLE/FISICA SUPERATI" : `\n${fails} TEST FALLITI`);
process.exit(fails === 0 ? 0 : 1);
