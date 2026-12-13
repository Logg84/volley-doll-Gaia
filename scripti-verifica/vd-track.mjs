// Verifica del tracciato completo a terra: il percorso puntinato deve
// 1) partire dal punto del tocco, cioè da sotto la giocatrice che ha colpito
//    ("attraversa il personaggino"),
// 2) estendersi ben oltre la palla (copre TUTTO il volo, non solo il finale),
// 3) l'anello tratteggiato deve stare sotto la giocatrice dell'utente.
// Uso: node scripts/vd-track.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[track]", ...a);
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
  // ---------- primo servizio dell'utente (per avere il lancio dal personaggio) ----------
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
        window.__vdTurbo = 0; // congela per lo screenshot
        return {
          kind: d.marker.kind,
          from: d.marker.from, ball: d.marker.ball, land: [d.marker.x, d.marker.z],
          ndc: d.marker.ndc, fromNdc: d.marker.fromNdc,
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
  if (!snap) throw new Error("nessun volo catturato");
  await page.screenshot({ path: "/tmp/vd-track.png" });
  await page.evaluate(() => { window.__vdTurbo = 16; });
  log(`volo catturato: kind=${snap.kind} from=(${snap.from}) ball=(${snap.ball}) land=(${snap.land})`);

  // ---------- verifiche logiche ----------
  const fail = [];
  const snapPos = (p) => [p.pos[0], p.pos[2]];
  // 1) il tracciato parte dal personaggio che ha colpito (il servitore, sq utente)
  const server = snap.players.find((p) => p.team === 0 && p.action.includes("battuta")) ?? snap.players.find((p) => p.team === 0);
  const dFromServer = dist2(snap.from, snapPos(server));
  if (dFromServer > 2.0) fail.push(`il tracciato non parte dal personaggio: dist=${dFromServer.toFixed(2)} m da ${server.pos}`);
  else log(`1) parte dal personaggio: dist da servitore ${dFromServer.toFixed(2)} m OK`);

  // 2) copre tutto il volo: si estende ben oltre la palla
  const dFull = dist2(snap.from, snap.land);
  const dAhead = dist2(snap.ball, snap.land);
  if (!(dFull > dAhead + 1.0)) fail.push(`tracciato non esteso dietro la palla: full=${dFull.toFixed(2)} ahead=${dAhead.toFixed(2)}`);
  else log(`2) copre tutto il volo: ${dFull.toFixed(2)} m totali, ${dAhead.toFixed(2)} m davanti alla palla OK`);

  // 3) anello sotto la giocatrice utente
  const user = snap.players.find((p) => p.user);
  const dRing = dist2([snap.playerRing.x, snap.playerRing.z], snapPos(user));
  if (dRing > 0.3) fail.push(`anello non sotto la giocatrice: dist=${dRing.toFixed(2)}`);
  else log(`3) anello sotto la giocatrice utente: dist ${dRing.toFixed(2)} m OK`);

  // 4) il tracciato attraversa la palla: la palla è TRA from e land (proiezione)
  const dx = snap.land[0] - snap.from[0], dz = snap.land[1] - snap.from[1];
  const tBall = ((snap.ball[0] - snap.from[0]) * dx + (snap.ball[1] - snap.from[1]) * dz) / (dFull * dFull || 1);
  if (tBall < 0.15 || tBall > 0.95) fail.push(`la palla non è sul tracciato: t=${tBall.toFixed(2)}`);
  else log(`4) la palla è sul tracciato (t=${tBall.toFixed(2)}) OK`);

  const { writeFileSync } = await import("node:fs");
  writeFileSync("/tmp/vd-track-state.json", JSON.stringify(snap, null, 1));

  if (errors.length) fail.push(`errori console: ${errors.slice(0, 3).join(" | ")}`);

  if (fail.length) {
    console.error("\nTRACK FALLITO:", fail.join(" ; "));
    process.exitCode = 1;
  } else {
    log("\nTRACK OK ✓ (analisi pixel: scripts/vd-track-pixel.py)");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("TRACK ERRORE:", String(e).slice(0, 400));
  await page.screenshot({ path: "/tmp/vd-track-err.png" }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
