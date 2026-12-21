// Test headless della Modalità Telecamera: landmark sintetici → MotionGestures
// → movimento/gesti attesi. Come test-mocap.ts: convenzione landmark MediaPipe
// grezzi (non specchiati), "left" anatomico = lato destro dell'immagine.
// L'orologio simulato alimenta il gestore a ~15 fps (come il rilevamento reale)
// e chiama update() a ~60 fps (come il rAF del browser).
import { MotionGestures } from "../src/game/motion";
import type { ActionKey } from "../src/game/input";
import type { Lm } from "../src/game/vision";

let failures = 0;
function ok(name: string, cond: boolean, detail?: string) {
  console.log(`${cond ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
}
const near = (v: number, t: number, tol: number) => Math.abs(v - t) <= tol;

// ---------- persona in piedi, braccia rilassate ----------
function person(): Lm[] {
  const lms: Lm[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i: number, x: number, y: number) => {
    lms[i] = { x, y, z: 0, visibility: 0.95 };
  };
  set(0, 0.5, 0.3);              // naso
  set(11, 0.56, 0.42);           // spalla sx (persona) = destra immagine
  set(12, 0.44, 0.42);           // spalla dx
  set(13, 0.63, 0.5); set(15, 0.66, 0.6);   // gomito/polso sx
  set(14, 0.37, 0.5); set(16, 0.34, 0.6);   // gomito/polso dx
  set(23, 0.53, 0.62);           // anca sx
  set(24, 0.47, 0.62);           // anca dx
  set(25, 0.525, 0.78); set(27, 0.52, 0.95);
  set(26, 0.475, 0.78); set(28, 0.48, 0.95);
  return lms;
}
const shiftedX = (l: Lm[], dx: number) => l.map((p) => ({ ...p, x: p.x + dx }));
const xscaled = (l: Lm[], k: number) => l.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) * k }));
const shouldersOnly = (l: Lm[], k: number) =>
  l.map((p, i) => (i === 11 || i === 12 ? { ...p, x: 0.5 + (p.x - 0.5) * k } : p));
const hipsDy = (l: Lm[], dy: number) =>
  l.map((p, i) => (i === 23 || i === 24 ? { ...p, y: p.y + dy } : p));
const wristsAt = (l: Lm[], y: number, sep: number) =>
  l.map((p, i) => (i === 15 ? { ...p, x: 0.5 + sep / 2, y } : i === 16 ? { ...p, x: 0.5 - sep / 2, y } : p));

// ---------- orologio: feed 15fps + update 60fps ----------
class Clock {
  t = 0;
  lastFeed = -1;
  lms: Lm[] | null = null;
  presses: ActionKey[] = [];
  maxAbsMx = 0;
  aspect = 4 / 3; // larghezza/altezza del fotogramma
  g: MotionGestures;
  constructor(g: MotionGestures) {
    this.g = g;
  }
  set(lms: Lm[] | null) {
    // come nel browser: la posa cambia subito, ma arriva al gestore
    // solo al prossimo tick del "rilevatore" (~15 fps)
    this.lms = lms;
  }
  advance(ms: number, stepMs = 16) {
    const end = this.t + ms;
    let r: ReturnType<MotionGestures["update"]> | null = null;
    while (this.t < end) {
      this.t += stepMs;
      if (this.lms && this.t - this.lastFeed >= 60) {
        this.g.feed(this.lms, this.t, this.aspect);
        this.lastFeed = this.t;
      }
      const rr = this.g.update(this.t);
      this.presses.push(...rr.press);
      this.maxAbsMx = Math.max(this.maxAbsMx, Math.abs(rr.mx));
      r = rr;
    }
    return r!;
  }
  drop() {
    this.lms = null;
    this.g.clearPose();
  }
}

// 0) senza persona: fase wait
{
  const g = new MotionGestures();
  const r = g.update(100);
  ok("0) nessuna persona → wait", r.phase === "wait", `phase=${r.phase}`);
}

// 1) calibrazione su persona ferma
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  let r = c.advance(500);
  ok("1a) durante: calibrating", r.phase === "calibrating", `phase=${r.phase}`);
  r = c.advance(1000);
  const n = g.snapshot().neutral;
  ok("1b) dopo 1,5s: tracking", r.phase === "tracking", `phase=${r.phase}`);
  ok("1c) neutro centrato", !!n && near(n.hipX, 0.5, 0.005) && near(n.hipY, 0.62, 0.005) && near(n.shW, 0.12, 0.006),
    n ? `hipX=${n.hipX.toFixed(3)} hipY=${n.hipY.toFixed(3)} shW=${n.shW.toFixed(3)}` : "null");
  ok("1d) nessun gesto durante la calibrazione", c.presses.length === 0, JSON.stringify(c.presses));
}

// 2) passo laterale (tutta la persona traslata nell'immagine)
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(shiftedX(person(), 0.1)); // utente alla SUA sinistra → immagine a destra
  const r = c.advance(600);
  ok("2a) passo a sinistra: mx negativo (schermo a sinistra)", r.mx < -0.3 && r.mx > -0.56, `mx=${r.mx.toFixed(3)}`);
  ok("2b) niente azioni involontarie", c.presses.length === 0, JSON.stringify(c.presses));
  c.set(shiftedX(person(), 0.03)); // sotto la zona morta
  const r2 = c.advance(500);
  ok("2c) piccolo spostamento: zona morta", Math.abs(r2.mx) < 0.05, `mx=${r2.mx.toFixed(3)}`);
  // passo a destra dell'utente → immagine a sinistra → mx positivo
  const g2 = new MotionGestures();
  const c2 = new Clock(g2);
  c2.set(person());
  c2.advance(1500);
  c2.set(shiftedX(person(), -0.1));
  const r3 = c2.advance(600);
  ok("2d) passo a destra: mx positivo (schermo a destra)", r3.mx > 0.3 && r3.mx < 0.56, `mx=${r3.mx.toFixed(3)}`);
}

// 3) profondità: avvicinamento / allontanamento / mezzo giro
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  // avvicinamento: più grande (spalle +15%) e fianchi più bassi nel fotogramma
  c.set(hipsDy(xscaled(person(), 1.15), 0.05));
  const rNear = c.advance(600);
  ok("3a) avvicinamento: mz positivo", rNear.mz > 0.55, `mz=${rNear.mz.toFixed(3)}`);
  // allontanamento: più piccolo e fianchi più alti
  c.set(hipsDy(xscaled(person(), 0.86), -0.05));
  const rFar = c.advance(600);
  ok("3b) allontanamento: mz negativo", rFar.mz < -0.5, `mz=${rFar.mz.toFixed(3)}`);
  // mezzo giro: solo le spalle si restringono, i fianchi restano alla stessa quota
  c.set(shouldersOnly(person(), 0.7));
  const rTurn = c.advance(600);
  ok("3c) mezzo giro: indietro limitato dal tetto", rTurn.mz < -0.4 && rTurn.mz > -0.66, `mz=${rTurn.mz.toFixed(3)}`);
}

// 4) braccia in alto aperte → salto tenuto (carica battuta)
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(wristsAt(person(), 0.18, 0.3)); // polsi sopra il naso, larghi
  const r = c.advance(400);
  ok("4a) braccia alte aperte: holdJump", r.holdJump === true, `holdJump=${r.holdJump}`);
  ok("4b) non scatta palleggio", !c.presses.includes("palleggio"), JSON.stringify(c.presses));
  c.set(person()); // braccia giù
  const r2 = c.advance(300);
  ok("4c) braccia giù: holdJump rilasciato", r2.holdJump === false, `holdJump=${r2.holdJump}`);
}

// 5) mani alte unite → palleggio (una volta sola)
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(wristsAt(person(), 0.18, 0.05)); // polsi sopra il naso, uniti
  c.advance(900);
  const nPal = c.presses.filter((k) => k === "palleggio").length;
  ok("5) mani alte unite: palleggio una volta", nPal === 1, `palleggio x${nPal} press=${JSON.stringify(c.presses)}`);
  const r = g.update(c.t + 16);
  void r;
}

// 6) braccia basse unite davanti → bagher
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(wristsAt(person(), 0.63, 0.05)); // polsi a quota fianchi, uniti
  c.advance(500);
  const nBag = c.presses.filter((k) => k === "bagher").length;
  ok("6) braccia basse unite: bagher", nBag === 1, `bagher x${nBag} press=${JSON.stringify(c.presses)}`);
  // resta in posa: non ripete
  c.advance(1200);
  const nBag2 = c.presses.filter((k) => k === "bagher").length;
  ok("6b) in posa ferma non ripete il bagher", nBag2 === 1, `bagher x${nBag2}`);
}

// 7) discesa rapida del braccio → schiacciata
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  // braccio alto, poi giù veloce (~0.35 unità in ~150 ms)
  c.set(wristsAt(person(), 0.18, 0.3));
  c.advance(220);
  c.set(wristsAt(person(), 0.38, 0.3));
  c.advance(80);
  c.set(wristsAt(person(), 0.55, 0.3));
  c.advance(80);
  const nSpike = c.presses.filter((k) => k === "schiacciata").length;
  ok("7) discesa del braccio: schiacciata", nSpike === 1, `schiacciata x${nSpike} press=${JSON.stringify(c.presses)}`);
  // discesa lenta (braccia che si rilassano): non è un colpo
  c.presses.length = 0;
  c.set(wristsAt(person(), 0.18, 0.3));
  c.advance(250);
  c.set(wristsAt(person(), 0.35, 0.3));
  c.advance(200);
  c.set(wristsAt(person(), 0.55, 0.3));
  c.advance(200);
  const nSpike2 = c.presses.filter((k) => k === "schiacciata").length;
  ok("7b) discesa lenta: nessuna schiacciata", nSpike2 === 0, `schiacciata x${nSpike2}`);
}

// 8) scatto laterale con busto basso → scivolata
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  const low = (dx: number) => hipsDy(shiftedX(person(), dx), 0.08);
  c.set(low(0));
  c.advance(150); // stabilizza la storia
  c.presses.length = 0;
  for (const dx of [0.1, 0.2, 0.3]) {
    c.set(low(dx));
    c.advance(66);
  }
  const nSlide = c.presses.filter((k) => k === "scivolata").length;
  ok("8) scatto laterale basso: scivolata", nSlide === 1, `scivolata x${nSlide} press=${JSON.stringify(c.presses)}`);
}

// 9) perso di vista → decay e rilascio
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(shiftedX(person(), 0.12));
  c.advance(400);
  c.drop();
  const r = c.advance(1600);
  ok("9a) perso: fase lost", r.phase === "lost", `phase=${r.phase}`);
  ok("9b) perso: movimento decaduto", Math.abs(r.mx) < 0.05 && Math.abs(r.mz) < 0.05, `mx=${r.mx.toFixed(3)} mz=${r.mz.toFixed(3)}`);
  ok("9c) perso: holdJump rilasciato", r.holdJump === false);
  c.set(person()); // ritorno in vista
  const r2 = c.advance(300);
  ok("9d) di nuovo in vista: tracking", r2.phase === "tracking", `phase=${r2.phase}`);
}

// 10) derita del neutro + ricalibra
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(shiftedX(person(), 0.025)); // si è spostato poco, poi resta fermo
  c.advance(12000);
  const n = g.snapshot().neutral;
  ok("10a) il neutro segue la nuova postazione", !!n && n.hipX > 0.514, n ? `hipX=${n.hipX.toFixed(4)}` : "null");
  ok("10b) senza mai muovere la giocatrice", c.maxAbsMx < 0.05, `maxMx=${c.maxAbsMx.toFixed(3)}`);
  g.recalibrate();
  ok("10c) ricalibra: torna in calibrazione", g.snapshot().phase === "calibrating", g.snapshot().phase);
  c.advance(1400);
  const n2 = g.snapshot().neutral;
  ok("10d) ricalibrato sul posto attuale", !!n2 && near(n2.hipX, 0.525, 0.007) && g.snapshot().phase === "tracking",
    n2 ? `hipX=${n2.hipX.toFixed(4)}` : "null");
}


// ---------- 10) formato del fotogramma: stessa scena, telefono in verticale ----------
// Stessa persona, stessa distanza, stesso sensore ruotato di 90°: il fotogramma
// 3:4 copre meno larghezza e più altezza. Landmark riproiettati di conseguenza.
const toPortrait = (l: Lm[]): Lm[] =>
  l.map((p) => ({ ...p, x: 0.5 + (p.x - 0.5) / 0.75, y: 0.5 + (p.y - 0.5) * 0.75 }));

function runFormat(label: string, tf: (l: Lm[]) => Lm[], aspect: number) {
  const mk = () => {
    const c = new Clock(new MotionGestures());
    c.aspect = aspect;
    c.set(tf(person()));
    c.advance(1500);
    return c;
  };
  // schiacciata: discesa rapida del braccio
  {
    const c = mk();
    c.set(tf(wristsAt(person(), 0.18, 0.3)));
    c.advance(220);
    c.set(tf(wristsAt(person(), 0.38, 0.3)));
    c.advance(80);
    c.set(tf(wristsAt(person(), 0.55, 0.3)));
    c.advance(80);
    const n = c.presses.filter((k) => k === "schiacciata").length;
    ok(`10) ${label}: discesa rapida → schiacciata`, n === 1, `x${n}`);
    c.presses.length = 0;
    c.set(tf(wristsAt(person(), 0.18, 0.3)));
    c.advance(250);
    c.set(tf(wristsAt(person(), 0.35, 0.3)));
    c.advance(200);
    c.set(tf(wristsAt(person(), 0.55, 0.3)));
    c.advance(200);
    const n2 = c.presses.filter((k) => k === "schiacciata").length;
    ok(`10) ${label}: discesa lenta → niente`, n2 === 0, `x${n2}`);
  }
  // scivolata
  {
    const c = mk();
    const low = (dx: number) => tf(hipsDy(shiftedX(person(), dx), 0.08));
    c.set(low(0));
    c.advance(150);
    c.presses.length = 0;
    for (const dx of [0.1, 0.2, 0.3]) {
      c.set(low(dx));
      c.advance(66);
    }
    const n = c.presses.filter((k) => k === "scivolata").length;
    ok(`10) ${label}: scatto laterale basso → scivolata`, n === 1, `x${n}`);
  }
  // palleggio e bagher
  {
    const c = mk();
    c.set(tf(wristsAt(person(), 0.18, 0.05)));
    c.advance(900);
    const n = c.presses.filter((k) => k === "palleggio").length;
    ok(`10) ${label}: mani alte unite → palleggio`, n === 1, `x${n}`);
    const c2 = mk();
    c2.set(tf(wristsAt(person(), 0.63, 0.05)));
    c2.advance(500);
    const nb = c2.presses.filter((k) => k === "bagher").length;
    ok(`10) ${label}: braccia basse unite → bagher`, nb === 1, `x${nb}`);
    const c3 = mk();
    c3.set(tf(wristsAt(person(), 0.18, 0.3)));
    const r = c3.advance(400);
    ok(`10) ${label}: braccia alte aperte → holdJump`, r.holdJump === true);
  }
  // laterale: destra → mx > 0, sinistra → mx < 0
  {
    const c = mk();
    c.set(tf(shiftedX(person(), -0.1)));
    const r = c.advance(600);
    const d = mk();
    d.set(tf(shiftedX(person(), 0.1)));
    const r2 = d.advance(600);
    ok(`10) ${label}: passo a destra/sinistra`, r.mx > 0.3 && r2.mx < -0.3, `mx=${r.mx.toFixed(2)}/${r2.mx.toFixed(2)}`);
  }
}
runFormat("orizzontale 4:3", (l) => l, 4 / 3);
runFormat("verticale 3:4", toPortrait, 0.75);

// colpo di velocità media (0,17 di discesa ogni 144 ms): in verticale, se il formato
// venisse ignorato (comportamento di prima), la velocità in larghezze di spalla
// risulterebbe ~1,8 volte più bassa e la schiacciata non partirebbe
{
  const mid = (aspect: number) => {
    const c = new Clock(new MotionGestures());
    c.aspect = aspect;
    c.set(toPortrait(person()));
    c.advance(1500);
    c.set(toPortrait(wristsAt(person(), 0.18, 0.3)));
    c.advance(220);
    c.set(toPortrait(wristsAt(person(), 0.38, 0.3)));
    c.advance(144);
    c.set(toPortrait(wristsAt(person(), 0.55, 0.3)));
    c.advance(144);
    return c.presses.filter((k) => k === "schiacciata").length;
  };
  ok("10x) verticale, colpo medio, formato normalizzato: schiacciata", mid(0.75) === 1);
  ok("10x) verticale, colpo medio, formato ignorato: NON parte (bug di prima)", mid(4 / 3) === 0);
}

// rotazione del telefono a partita in corso → ricalibra
{
  const c = new Clock(new MotionGestures());
  c.set(person());
  const r0 = c.advance(1800);
  ok("10r) calibrato in orizzontale", r0.phase === "tracking", `phase=${r0.phase}`);
  c.aspect = 0.75;
  c.set(toPortrait(person()));
  const r1 = c.advance(100);
  ok("10r) ruotato in verticale: ricalibra", r1.phase === "calibrating", `phase=${r1.phase}`);
  const r2 = c.advance(1800);
  ok("10r) poi di nuovo in tracking", r2.phase === "tracking", `phase=${r2.phase}`);
}

console.log(failures ? `\n${failures} TESTI FALLITI` : "\nTUTTI I TEST MOTION PASSATI");
// 11) da fermi non si cammina: tremolio della posa e ricentratura a ogni punto
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  // tremolio realistico (±1,5% in x, ±1% in y) da fermi per 3 s
  let maxMx = 0, maxMz = 0;
  for (let i = 0; i < 60; i++) {
    const j = Math.sin(i * 1.7) * 0.015;
    c.set(hipsDy(shiftedX(person(), j), Math.cos(i * 2.3) * 0.01));
    const r = c.advance(50);
    maxMx = Math.max(maxMx, Math.abs(r.mx));
    maxMz = Math.max(maxMz, Math.abs(r.mz));
  }
  ok("11a) fermo con tremolio: nessun movimento", maxMx < 0.05 && maxMz < 0.05, `mx=${maxMx.toFixed(3)} mz=${maxMz.toFixed(3)}`);

  // ci si sposta (resta spostato di 0,12): la giocatrice si muove...
  c.set(shiftedX(person(), 0.12));
  const moving = c.advance(600);
  ok("11b) spostato: mx attivo", Math.abs(moving.mx) > 0.2, `mx=${moving.mx.toFixed(3)}`);
  // ...nuovo punto: ricentra il neutro sulla posizione attuale → si ferma
  g.rebase(c.t);
  c.advance(1000);
  const still = c.advance(300);
  ok("11c) nuovo punto: neutro ricentrato, mx ≈ 0", Math.abs(still.mx) < 0.05, `mx=${still.mx.toFixed(3)}`);
}

// 12) controllo di posizione: lo spostamento è proporzionale e si FERMA (niente deriva)
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person());
  c.advance(1500);
  c.set(shiftedX(person(), -0.085)); // metà corsa verso destra visiva
  const half = c.advance(900);
  ok("12a) mezzo spostamento: posizione ≈ metà campo a destra", half.px > 0.35 && half.px < 0.65, `px=${half.px.toFixed(2)}`);
  c.advance(4000); // resta lì per 4 s: la posizione richiesta NON cresce
  const later = c.advance(100);
  ok("12b) fermo nella nuova posizione: px costante", Math.abs(later.px - half.px) < 0.05, `px=${later.px.toFixed(2)}`);
  c.set(shiftedX(person(), -0.4)); // molto oltre: satura al bordo, non oltre
  const sat = c.advance(1000);
  ok("12c) oltre il bordo: px ≤ 1", sat.px <= 1 && sat.px > 0.9, `px=${sat.px.toFixed(2)}`);
  c.set(person());
  const back = c.advance(1200);
  ok("12d) ritorno al centro: px ≈ 0", Math.abs(back.px) < 0.08, `px=${back.px.toFixed(2)}`);
}

process.exit(failures ? 1 : 0);
