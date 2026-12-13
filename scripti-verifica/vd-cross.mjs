// Verifica che il tracciato puntinato a terra ATTRAVERSA il personaggio:
// 1) la coda del tracciato parte da DIETRO il punto del tocco (TRAIL_BACK),
//    cioè da sotto i piedi della giocatrice che ha colpito,
// 2) il puntino d'origine (i=0) è lì, sempre luminoso,
// 3) la riga prosegue attraverso il personaggio fino al cerchietto,
// 4) la palla è sul tracciato (proiezione 0..1).
// Congela un frame a metà volo del servizio utente e salva stato + screenshot
// per la verifica pixel (scripts/vd-cross-pixel.py).
// Uso: node scripts/vd-cross.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[cross]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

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
  // ---------- primo servizio dell'utente (lancio dal personaggio utente) ----------
  let serveTeam = -1;
  for (let attempt = 1; attempt <= 10; attempt++) {
    if (attempt > 1) log(`tentativo ${attempt}: ricarico`);
    await startMatch();
    const dbg = await page.evaluate(() => window.__vdDebug());
    serveTeam = dbg.serve.team;
    if (serveTeam === 0) break;
  }
  if (serveTeam !== 0) throw new Error("nessun servizio utente dopo 10 tentativi");

  // ---------- servizio + cattura a metà volo ----------
  let snap = null;
  const t0 = Date.now();
  while (Date.now() - t0 < 90_000 && !snap) {
    const dbg = await page.evaluate(() => window.__vdDebug());
    if (dbg.phase === "await-serve") {
      await page.keyboard.down("KeyE");
      await sleep(700);
      await page.keyboard.up("KeyE");
      await sleep(250);
    }
    for (let i = 0; i < 30 && !snap; i++) {
      const s = await page.evaluate(() => {
        const d = window.__vdDebug();
        if (!d || !d.marker || !d.marker.visible) return null;
        if (!(d.marker.tLeft > 0.45 && d.marker.tLeft < 1.4 && d.ball.pos[1] > 1.5)) return null;
        if (!d.marker.trailStart) return null;
        window.__vdTurbo = 0; // congela per lo screenshot
        return {
          kind: d.marker.kind,
          from: d.marker.from, ball: d.marker.ball, land: [d.marker.x, d.marker.z],
          ndc: d.marker.ndc, fromNdc: d.marker.fromNdc,
          trailStart: d.marker.trailStart,
          players: d.players.map((p) => ({ user: p.user, team: p.team, idx: p.idx, pos: p.pos, action: p.action })),
          playerRing: d.playerRing,
          phase: d.phase,
        };
      });
      if (s) { snap = s; break; }
      await sleep(70);
    }
    await sleep(120);
  }
  if (!snap) throw new Error("nessun volo catturato con trailStart");
  await page.screenshot({ path: "/tmp/vd-cross.png" });
  await page.evaluate(() => { window.__vdTurbo = 16; });
  log(`volo catturato: kind=${snap.kind} from=(${snap.from}) land=(${snap.land}) trailStart=(${snap.trailStart.x},${snap.trailStart.z})`);

  // ---------- verifiche logiche ----------
  const fail = [];
  const snapPos = (p) => [p.pos[0], p.pos[2]];
  const from = snap.from, land = snap.land, ts = [snap.trailStart.x, snap.trailStart.z];
  const dFull = dist2(from, land);
  const ux = (land[0] - from[0]) / dFull, uz = (land[1] - from[1]) / dFull;

  // 1) coda DIETRO il tocco, in direzione opposta al volo, lunga ~0.55 m
  const back = (from[0] - ts[0]) * ux + (from[1] - ts[1]) * uz;
  if (!(back > 0.35 && back < 0.75)) fail.push(`coda non dietro il tocco: back=${back.toFixed(2)} m (atteso ~0.55)`);
  else log(`1) coda dietro il tocco: ${back.toFixed(2)} m (direzione opposta al volo) OK`);

  // 2) la coda parte da sotto la giocatrice che ha colpito (il servitore)
  const server = snap.players.find((p) => p.team === 0 && p.action.includes("battuta"))
    ?? snap.players.find((p) => p.team === 0);
  const dStart = dist2(ts, snapPos(server));
  if (dStart > 1.2) fail.push(`coda lontana dalla giocatrice: dist=${dStart.toFixed(2)} m da ${server.pos}`);
  else log(`2) coda sotto la giocatrice (servitore): dist ${dStart.toFixed(2)} m OK`);

  // 3) il tocco è alla giocatrice (la traiettoria parte da lei)
  const dFrom = dist2(from, snapPos(server));
  if (dFrom > 1.0) fail.push(`tocco lontano dalla giocatrice: dist=${dFrom.toFixed(2)} m`);
  else log(`3) tocco alla giocatrice: dist ${dFrom.toFixed(2)} m OK`);

  // 4) la palla è TRA from e land (proiezione sul tracciato)
  const tBall = ((snap.ball[0] - from[0]) * (land[0] - from[0]) + (snap.ball[1] - from[1]) * (land[1] - from[1])) / (dFull * dFull || 1);
  if (tBall < 0.15 || tBall > 0.95) fail.push(`la palla non è sul tracciato: t=${tBall.toFixed(2)}`);
  else log(`4) la palla è sul tracciato (t=${tBall.toFixed(2)}) OK`);

  const { writeFileSync } = await import("node:fs");
  writeFileSync("/tmp/vd-cross-state.json", JSON.stringify(snap, null, 1));

  if (errors.length) fail.push(`errori console: ${errors.slice(0, 3).join(" | ")}`);

  if (fail.length) {
    console.error("\nCROSS FALLITO:", fail.join(" ; "));
    process.exitCode = 1;
  } else {
    log("\nCROSS OK ✓ (verifica pixel: python3 scripts/vd-cross-pixel.py)");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("CROSS ERRORE:", String(e).slice(0, 400));
  await page.screenshot({ path: "/tmp/vd-cross-err.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
