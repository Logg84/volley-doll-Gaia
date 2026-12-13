// Smoke test 1vs1: la giocatrice sola DEVE poter fare self-play (passa-alza-
// attacca da sola = tocchi consecutivi n1→n2→n3 legali in 1vs1). La guardia
// anti-doppio-tocco introdotta per il 2vs2 non deve bloccare il self-play.
// Uso: node scripts/vd-solo.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[solo]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));

try {
  // ---------- partita 1vs1, primo servizio dell'utente ----------
  let serveTeam = -1;
  for (let attempt = 1; attempt <= 10; attempt++) {
    if (attempt > 1) { log(`tentativo ${attempt}: ricarico`); }
    await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await sleep(1200);
    await page.getByRole("button", { name: /Partita singola/ }).click();
    await sleep(400);
    await page.getByText("1 vs 1", { exact: false }).first().click();
    await sleep(300);
    await page.getByRole("button", { name: /Inizia la partita/ }).click();
    await sleep(2500);
    serveTeam = (await page.evaluate(() => window.__vdDebug())).serve.team;
    if (serveTeam === 0) break;
  }
  if (serveTeam !== 0) throw new Error("nessun servizio utente dopo 10 tentativi");
  await page.evaluate(() => { window.__vdTurbo = 3; });
  const dbg0 = await page.evaluate(() => window.__vdDebug());
  if (dbg0.players.length !== 2) throw new Error(`attese 2 giocatrici in 1vs1, trovate ${dbg0.players.length}`);
  log("partita 1vs1 avviata, servizio utente, turbo=3");

  // ---------- registratore ----------
  await page.evaluate(() => {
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
          window.__vdRec.rallies.push({ ...d.lastRallyEnd });
        }
      }
      requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
  });

  // ---------- il servizio utente crea il possesso CPU ----------
  const t0 = Date.now();
  let lastAwaitAt = Date.now();
  let served = false;
  while (Date.now() - t0 < 150_000) {
    const dbg = await page.evaluate(() => window.__vdDebug(true));
    if (dbg.phase === "await-serve" && dbg.serve.team === 0 && !served) {
      await page.keyboard.down("KeyE");
      await sleep(500);
      await page.keyboard.up("KeyE");
      served = true;
      lastAwaitAt = Date.now();
    } else if (dbg.phase !== "await-serve") {
      lastAwaitAt = Date.now();
    }
    // abbastanza dati? (tocchi della CPU con n>=2 = self-play riuscito)
    const rec = await page.evaluate(() => window.__vdRec.touches.filter((x) => x.tt >= 2 && !x.dead).length);
    if (rec >= 1) break;
    await sleep(150);
  }

  // ---------- analisi ----------
  const rec = await page.evaluate(() => window.__vdRec);
  const touches = rec.touches.filter((x) => !x.dead && x.tp >= 0 && (x.ph === "rally" || x.ph === "serve-toss"));
  log("sequenza tocchi:", touches.map((x) => `p${x.tp}(n${x.tt})`).join(" ; "));
  log("rally:", rec.rallies.map((r) => r.reason).join(" | "));

  // self-play: la stessa giocatrice con tocchi consecutivi n1→n2 (o n2→n3)
  let selfPlays = 0;
  for (let i = 1; i < touches.length; i++) {
    const a = touches[i - 1], b = touches[i];
    if (b.ph === "rally" && a.ph === "rally" && b.tp === a.tp && b.tt === a.tt + 1) selfPlays++;
  }
  const faults = rec.rallies.filter((r) => /doppio tocco|quattro tocchi/i.test(r.reason));
  log(`self-play riusciti (tocchi consecutivi): ${selfPlays}`);

  const fail = [];
  // 1 sola osservazione basta: dimostra che il percorso self-play (n1→n2
  // stessa giocatrice) NON è bloccato dalla guardia anti-doppio-tocco
  if (selfPlays < 1) fail.push(`self-play bloccato: ${selfPlays} tocchi consecutivi della stessa giocatrice`);
  if (faults.length) fail.push(`${faults.length} falli tocco in 1vs1: ${faults.map((f) => f.reason).join(", ")}`);
  if (errors.length) fail.push(`errori console: ${errors.slice(0, 3).join(" | ")}`);

  if (fail.length) {
    console.error("\nSOLO TEST FALLITO:", fail.join(" ; "));
    process.exitCode = 1;
  } else {
    log("\nSOLO OK: self-play 1vs1 funzionante, nessun fallo");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("SOLO ERRORE:", String(e).slice(0, 400));
  process.exitCode = 1;
} finally {
  await browser.close();
}
