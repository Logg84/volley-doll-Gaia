// Verifica del bug "le avversarie in coppia fanno sempre doppio tocco".
// L'utente serve e GIOCA (guidato da qui: insegue la palla col cerchietto e
// riceve con J), così i rally fluiscono e la squadra avversaria accumula
// possessi completi (ricezione → alzata → attacco). Registratore in-page su
// ogni tocco + motivo di fine rally. Doppio tocco = stessa giocatrice nel
// tocco successivo dello stesso possesso (teamTouches +1, giocatore invariato).
// Uso: node scripts/vd-doppio.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[doppio]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));

const startMatch = async () => {
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await sleep(1200);
  await page.getByRole("button", { name: /Partita singola/ }).click();
  await sleep(400);
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await sleep(2500);
  const dbg = await page.evaluate(() => window.__vdDebug());
  return dbg.serve.team;
};

const installRecorder = () =>
  page.evaluate(() => {
    window.__vdRec = { touches: [], rallies: [] };
    let lastTp = -1, lastTt = -1, lastRallyAt = -1;
    const rec = () => {
      const d = window.__vdDebug();
      if (d) {
        const tp = d.touch ? d.touch.player : -1;
        const tt = d.touch ? d.touch.touches : 0;
        if (tp !== lastTp || tt !== lastTt) {
          window.__vdRec.touches.push({ t: Math.round(performance.now()), ph: d.phase, tp, tt, team: d.touch.team, dead: d.ball.dead });
          lastTp = tp; lastTt = tt;
        }
        if (d.lastRallyEnd && d.lastRallyEnd.atMs !== lastRallyAt) {
          lastRallyAt = d.lastRallyEnd.atMs;
          window.__vdRec.rallies.push({ ...d.lastRallyEnd, score: d.score });
        }
      }
      requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
  });

try {
  // ---------- primo servizio dell'utente ----------
  let serveTeam = -1;
  for (let attempt = 1; attempt <= 10; attempt++) {
    if (attempt > 1) log(`tentativo ${attempt}: ricarico`);
    serveTeam = await startMatch();
    if (serveTeam === 0) break;
  }
  if (serveTeam !== 0) throw new Error("nessun servizio utente dopo 10 tentativi");
  await installRecorder();
  await page.evaluate(() => { window.__vdTurbo = 3; });
  log("partita avviata, servizio utente, turbo=3, utente guidato");

  // ---------- guida dell'utente + servizio ----------
  const held = new Set();
  const applyKeys = async (want) => {
    for (const code of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
      const w = want[code];
      if (w && !held.has(code)) { await page.keyboard.down(code); held.add(code); }
      if (!w && held.has(code)) { await page.keyboard.up(code); held.delete(code); }
    }
  };

  let served = 0;
  let lastServeAt = 0;
  const t0 = Date.now();
  let lastStats = 0;
  while (Date.now() - t0 < 240_000) {
    const dbg = await page.evaluate(() => window.__vdDebug(true)); // light: polling veloce
    if (!dbg) { await sleep(60); continue; }
    const want = { ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false };

    // servizio utente
    if (dbg.phase === "await-serve" && dbg.serve.team === 0 && Date.now() - lastServeAt > 2500) {
      await applyKeys(want); // niente direzioni durante la carica
      await page.keyboard.down("KeyE");
      await sleep(500);
      await page.keyboard.up("KeyE");
      served++;
      lastServeAt = Date.now();
      log(`servizio utente #${served}`);
      await sleep(700);
      continue;
    }

    // gioco: l'utente insegue ogni palla che può toccare legalmente
    // (mai da ultima toccatrice, mai oltre il 3° tocco): riceve anche i
    // servizi avversari, la compagna copre il resto
    if (dbg.phase === "rally" && !dbg.ball.dead) {
      const u = dbg.players.find((p) => p.user);
      const amLast = dbg.touch.team === 0 && dbg.touch.player === 0; // utente = idx globale 0
      const theirBall = dbg.touch.team === 1 || dbg.touch.team === null;
      const chase = theirBall || (!amLast && dbg.touch.touches < 3);
      const tgt = chase && dbg.marker && dbg.marker.visible
        ? { x: dbg.marker.x, z: dbg.marker.z }
        : { x: -3.4, z: -4.6 }; // neutro: non intralcia la ricezione della compagna
      const dx = tgt.x - u.pos[0];
      const dz = tgt.z - u.pos[2];
      // mapping frecce: +z mondo = ArrowUp, +x mondo = ArrowLeft
      if (Math.abs(dz) > 0.35) { want.ArrowUp = dz > 0; want.ArrowDown = dz < 0; }
      if (Math.abs(dx) > 0.35) { want.ArrowLeft = dx > 0; want.ArrowRight = dx < 0; }
      // palla in finestra → bagher: premi quando la palla sta per arrivare
      // sul cerchietto e l'utente è lì vicino (finestra ampia, ritenta se va a vuoto)
      if (chase) {
        const near = Math.hypot(dbg.marker.x - u.pos[0], dbg.marker.z - u.pos[2]) < 2.2;
        const arriving = dbg.marker.tLeft < 0.55 && dbg.marker.tLeft > 0.05;
        if (near && arriving) {
          await applyKeys(want);
          await page.keyboard.press("KeyJ");
          await sleep(70);
          continue;
        }
      }
    }
    await applyKeys(want);

    // progresso
    if (Date.now() - lastStats > 30_000) {
      lastStats = Date.now();
      const rec = await page.evaluate(() => ({ t: window.__vdRec.touches.length, r: window.__vdRec.rallies.length }));
      log(`progresso: ${rec.t} tocchi, ${rec.r} rally, ${served} servizi`);
    }
    await sleep(35);
  }
  await applyKeys({ ArrowUp: false, ArrowDown: false, ArrowLeft: false, ArrowRight: false });

  // ---------- analisi ----------
  const rec = await page.evaluate(() => window.__vdRec);
  log(`tocchi registrati: ${rec.touches.length}, rally conclusi: ${rec.rallies.length}, servizi: ${served}`);

  const touches = rec.touches.filter((x) => !x.dead && x.tp >= 0 && (x.ph === "rally" || x.ph === "serve-toss"));
  log("sequenza tocchi:", touches.map((x) => `p${x.tp}(n${x.tt})`).join(" ; "));

  // doppio tocco = stesso giocatore nel tocco SUCCESSIVO dello stesso possesso
  const doppio = [];
  for (let i = 1; i < touches.length; i++) {
    const a = touches[i - 1], b = touches[i];
    if (b.ph === "rally" && a.ph === "rally" && b.tp === a.tp && b.tt === a.tt + 1 && b.team === a.team) {
      doppio.push({ player: b.tp, from: `n${a.tt}`, to: `n${b.tt}`, at: b.t });
    }
  }
  const faultRallies = rec.rallies.filter((r) => /doppio tocco/i.test(r.reason));
  const reasons = {};
  for (const r of rec.rallies) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
  log("motivi rally:", JSON.stringify(reasons));
  if (doppio.length) log("DOPPI TOCCHI RILEVATI:", JSON.stringify(doppio));

  // possessi avversari con costruzione (>= 2 tocchi)
  let oppMulti = 0;
  let seenN2 = false;
  for (const x of touches) {
    if (x.ph !== "rally" || x.team !== 1) { if (x.team === 0) seenN2 = false; continue; }
    if (x.tt === 2 && !seenN2) { oppMulti++; seenN2 = true; }
    if (x.tt === 1) seenN2 = false;
  }
  log(`possessi avversari con 2+ tocchi: ${oppMulti}`);

  const fail = [];
  if (doppio.length) fail.push(`${doppio.length} doppie tocchi nella sequenza`);
  if (faultRallies.length) fail.push(`${faultRallies.length} rally chiusi da 'Doppio tocco!'`);
  if (oppMulti < 3) fail.push(`campione insufficiente: solo ${oppMulti} possessi avversari con 2+ tocchi`);
  if (touches.length < 18) fail.push(`poco gioco: ${touches.length} tocchi registrati`);
  if (errors.length) fail.push(`errori console: ${errors.slice(0, 3).join(" | ")}`);

  if (fail.length) {
    console.error("\nDOPPIO TEST FALLITO:", fail.join(" ; "));
    await page.screenshot({ path: "/tmp/vd-doppio-fail.png" });
    process.exitCode = 1;
  } else {
    log("\nDOPPIO OK: nessun doppio tocco in una partita giocata");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("DOPPIO ERRORE:", String(e).slice(0, 400));
  await page.screenshot({ path: "/tmp/vd-doppio-err.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
