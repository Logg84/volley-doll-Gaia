// Verifica DETERMINISTICA del cerchietto di atterraggio in tutti e tre i casi
// (mine/opp/out). Il caso "opp" richiede che la palla voli nel campo avversario:
// con l'utente fermo (headless) accade solo al servizio dell'utente, che dipende
// dal sorteggio iniziale → ricarichiamo finché il primo servizio non è nostro.
// Uso: node scripts/vd-opp.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[opp]", ...a);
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
  await page.evaluate(() => { window.__vdTurbo = 16; });
};

try {
  // ---------- riparte finché il primo servizio non è della squadra utente ----------
  let serveTeam = -1;
  for (let attempt = 1; attempt <= 10; attempt++) {
    if (attempt > 1) log(`tentativo ${attempt}: ricarico (sorteggio sfavorevole)`);
    await startMatch();
    const dbg = await page.evaluate(() => window.__vdDebug());
    serveTeam = dbg.serve.team;
    log(`primo servizio: squadra ${serveTeam} (0 = utente)`);
    if (serveTeam === 0) break;
  }
  if (serveTeam !== 0) throw new Error("10 sorteggi senza servizio utente (sfortuna astronomica)");

  // ---------- fase 1: servizio utente → marker "opp" nel loro campo ----------
  let oppSnap = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 90_000 && !oppSnap) {
    const dbg = await page.evaluate(() => window.__vdDebug());
    if (dbg.phase === "await-serve") {
      await page.keyboard.down("KeyE");
      await sleep(700);
      await page.keyboard.up("KeyE");
      await sleep(250);
    }
    // cattura rapida durante il volo del servizio
    for (let i = 0; i < 30 && !oppSnap; i++) {
      const s = await page.evaluate(() => {
        const d = window.__vdDebug();
        if (!d || !d.marker || !d.marker.visible || d.marker.kind !== "opp") return null;
        if (!(d.marker.tLeft > 0.3 && d.marker.tLeft < 1.4 && d.ball.pos[1] > 1.2)) return null;
        window.__vdTurbo = 0; // congela il frame per lo screenshot
        return { kind: d.marker.kind, ndc: d.marker.ndc, world: [d.marker.x, d.marker.z], tLeft: d.marker.tLeft };
      });
      if (s) { oppSnap = s; break; }
      await sleep(70);
    }
    await sleep(150);
  }
  if (!oppSnap) throw new Error("marker opp mai visibile durante il servizio utente");
  await page.screenshot({ path: "/tmp/vd-opp-ciano.png" });
  await page.evaluate(() => { window.__vdTurbo = 16; });
  log(`OPP catturato: mondo (${oppSnap.world[0]},${oppSnap.world[1]}) ndc=(${oppSnap.ndc[0]},${oppSnap.ndc[1]}) tLeft=${oppSnap.tLeft}`);

  // ---------- fase 2: lasciamo servire loro → marker "mine" nel nostro campo ----------
  let mineSnap = null;
  const t1 = Date.now();
  while (Date.now() - t1 < 120_000 && !mineSnap) {
    const s = await page.evaluate(() => {
      const d = window.__vdDebug();
      if (!d || !d.marker || !d.marker.visible || d.marker.kind !== "mine") return null;
      if (!(d.marker.tLeft > 0.3 && d.marker.tLeft < 1.4 && d.ball.pos[1] > 1.2)) return null;
      window.__vdTurbo = 0;
      return { kind: d.marker.kind, ndc: d.marker.ndc, world: [d.marker.x, d.marker.z], tLeft: d.marker.tLeft };
    });
    if (s) { mineSnap = s; break; }
    await sleep(120);
  }
  if (!mineSnap) throw new Error("marker mine mai visibile");
  await page.screenshot({ path: "/tmp/vd-mine-ambra.png" });
  await page.evaluate(() => { window.__vdTurbo = 16; });
  log(`MINE catturato: mondo (${mineSnap.world[0]},${mineSnap.world[1]}) ndc=(${mineSnap.ndc[0]},${mineSnap.ndc[1]}) tLeft=${mineSnap.tLeft}`);

  const { writeFileSync } = await import("node:fs");
  writeFileSync("/tmp/vd-opp-states.json", JSON.stringify({ opp: oppSnap, mine: mineSnap }, null, 1));

  if (errors.length) {
    console.error("ERRORI CONSOLE:", errors.slice(0, 4));
    process.exitCode = 1;
  } else {
    log("OK: screenshot opp (ciano) + mine (ambra) salvati, stati in /tmp/vd-opp-states.json");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("OPP ERRORE:", String(e).slice(0, 400));
  await page.screenshot({ path: "/tmp/vd-opp-err.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
