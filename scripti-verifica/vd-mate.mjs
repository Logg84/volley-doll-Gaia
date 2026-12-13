// Test: la compagna CPU (secondo giocatore) prende la palla + marcatore atterraggio.
// v4: __vdTurbo per compensare i pochi fps dell'headless; verifiche su più rally.
// Da eseguire con il dev server attivo su localhost:3000.
// Uso: node scripts/vd-mate.mjs
import { chromium } from "playwright";
import { writeFileSync } from "node:fs";

const log = (...a) => console.log("[mate]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (page, name) => page.screenshot({ path: `/tmp/vd-${name}.png` }).then(() => log("[shot]", name));

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));

try {
  // ---------- avvio partita 2vs2 ----------
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await sleep(1200);
  await page.getByRole("button", { name: /Partita singola/ }).click();
  await sleep(400);
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await sleep(2500);
  if (!(await page.evaluate(() => !!window.__vdDebug))) throw new Error("__vdDebug non disponibile");
  await page.evaluate(() => { window.__vdTurbo = 16; });
  log("partita avviata (2vs2), turbo=16");

  // ---------- registratore in-page ----------
  await page.evaluate(() => {
    window.__vdRec = [];
    const rec = () => {
      const d = window.__vdDebug();
      if (d) {
        window.__vdRec.push({
          t: Math.round(performance.now()),
          ph: d.phase,
          tp: d.touch ? d.touch.player : -1,
          tt: d.touch ? d.touch.touches : 0,
          b: [Math.round(d.ball.pos[0] * 10) / 10, Math.round(d.ball.pos[1] * 10) / 10, Math.round(d.ball.pos[2] * 10) / 10],
          dead: d.ball.dead,
          mk: d.marker && d.marker.visible ? { k: d.marker.kind, x: d.marker.x, z: d.marker.z, tl: d.marker.tLeft } : null,
          sc: d.score,
          pl: d.players.map((p) => [p.user ? "U" + p.idx : "C" + p.idx, p.team, Math.round(p.pos[0] * 10) / 10, Math.round(p.pos[2] * 10) / 10, p.action]),
        });
        if (window.__vdRec.length > 30000) window.__vdRec.shift();
      }
      requestAnimationFrame(rec);
    };
    requestAnimationFrame(rec);
  });

  // ---------- ciclo di interazione ----------
  const t0 = Date.now();
  const DEADLINE = 240_000;
  let lastAwaitAt = Date.now();
  let userServes = 0;
  let lastShotAt = 0;
  const shotKinds = new Set();
  let done = false;

  while (Date.now() - t0 < DEADLINE && !done) {
    const now = Date.now();
    const dbg = await page.evaluate(() => window.__vdDebug());
    if (dbg.phase === "await-serve" && now - lastAwaitAt > 2500) {
      userServes++;
      log(`attesa lunga: possibile servizio utente (sq${dbg.serve.team} #${dbg.serve.idx}) → KeyE`);
      await page.keyboard.down("KeyE");
      await sleep(700);
      await page.keyboard.up("KeyE");
      await sleep(900);
      lastAwaitAt = Date.now();
    }
    if (dbg.phase !== "await-serve") lastAwaitAt = Date.now();

    // screenshot del marcatore in volo (un tipo per colore, max 5)
    if (
      shotKinds.size < 3 &&
      shotKinds.size < 5 &&
      dbg.marker && dbg.marker.visible &&
      dbg.marker.tLeft > 0.3 && dbg.marker.tLeft < 1.4 &&
      dbg.ball.pos[1] > 1.2 &&
      now - lastShotAt > 6000
    ) {
      if (!shotKinds.has(dbg.marker.kind)) {
        lastShotAt = now;
        shotKinds.add(dbg.marker.kind);
        await shot(page, `marker-${shotKinds.size}-${dbg.marker.kind}`);
      }
    }

    // progresso veloce
    if (now - t0 > 15000) {
      const st = await page.evaluate(() => {
        const r = window.__vdRec ?? [];
        let mateT = 0;
        let last = -1;
        let mkMine = 0, mkOpp = 0;
        let rallies = 0;
        let inRally = false;
        for (const f of r) {
          if (f.tp !== last && f.tp === 1) { mateT++; last = f.tp; }
          if (f.tp !== last && f.tp !== 1) last = f.tp;
          if (f.mk) { if (f.mk.k === "mine") mkMine++; else if (f.mk.k === "opp") mkOpp++; }
          if (f.ph === "rally" && !inRally) { rallies++; inRally = true; }
          if (f.ph !== "rally" && f.ph !== "serve-toss") inRally = false;
        }
        return { frames: r.length, mateT, mkMine, mkOpp, rallies };
      });
      if (st.mateT >= 3 && st.rallies >= 4 && st.mkMine > 10 && st.mkOpp > 10 && shotKinds.size >= 2) {
        log("criteri soddisfatti in anticipo:", JSON.stringify(st));
        done = true;
      } else if ((now - t0) % 30000 < 1200) {
        log("progresso:", JSON.stringify(st));
      }
    }
    await sleep(200);
  }

  // ---------- analisi della registrazione ----------
  const rec = await page.evaluate(() => window.__vdRec);
  writeFileSync("/tmp/vd-rec.json", JSON.stringify(rec));
  log("frame registrati:", rec.length);

  const touchBy = {};
  const touchSeq = [];
  let lastTp = -1;
  for (const f of rec) {
    if (f.tp !== lastTp && f.tp >= 0) {
      touchBy[f.tp] = (touchBy[f.tp] || 0) + 1;
      touchSeq.push(`p${f.tp}(n${f.tt})@${f.ph}`);
      lastTp = f.tp;
    }
  }
  const phaseTime = {};
  for (let i = 1; i < rec.length; i++) {
    const dt = rec[i].t - rec[i - 1].t;
    phaseTime[rec[i - 1].ph] = (phaseTime[rec[i - 1].ph] || 0) + dt;
  }
  // rally
  const rallies = [];
  let cur = null;
  for (const f of rec) {
    if (f.ph === "rally") {
      if (!cur) { cur = { from: f.t, frames: [], touches: [] }; rallies.push(cur); }
      cur.frames.push(f);
      if (!cur.touches.length || cur.touches[cur.touches.length - 1] !== f.tp) cur.touches.push(f.tp);
    } else if (f.ph !== "serve-toss") {
      if (cur) { cur.to = f.t; cur.endPhase = f.ph; cur.endScore = f.sc; cur = null; }
    }
  }
  // marcatore
  let mkFrames = 0;
  const mkKinds = {};
  for (const f of rec) {
    if (f.mk) { mkFrames++; mkKinds[f.mk.k] = (mkKinds[f.mk.k] || 0) + 1; }
  }
  // precisione del marcatore: ultimo marker in volo vs punto di caduta (dead)
  const acc = [];
  let pendingMk = null;
  let prevDead = false;
  for (const f of rec) {
    if (!f.dead) pendingMk = f.mk ?? pendingMk;
    if (f.dead && !prevDead && pendingMk) {
      acc.push({ land: [f.b[0], f.b[2]], mk: [pendingMk.x, pendingMk.z], kind: pendingMk.k });
      pendingMk = null;
    }
    if (f.dead) pendingMk = null;
    prevDead = f.dead;
  }

  log("=== fasi (ms) ===", JSON.stringify(phaseTime));
  log("=== rally:", rallies.length);
  for (const [i, r] of rallies.slice(0, 8).entries()) {
    log(`  #${i + 1}: ${(r.to ?? "aperto")}ms tocchi=${(r.touches || []).join(",")} fine=${r.endPhase} score=${JSON.stringify(r.endScore)}`);
  }
  log("=== tocchi per giocatrice ===", JSON.stringify(touchBy));
  log("sequenza:", touchSeq.slice(0, 40).join(" ; "));
  log("=== marcatore === frames:", mkFrames, "kinds:", JSON.stringify(mkKinds));
  for (const a of acc.slice(0, 8)) {
    const err = Math.hypot(a.land[0] - a.mk[0], a.land[1] - a.mk[1]);
    log(`  precisione ${a.kind}: atterrata (${a.land[0]},${a.land[1]}) vs marker (${a.mk[0]},${a.mk[1]}) → ${err.toFixed(2)} m`);
  }

  // ---------- verifiche ----------
  const fail = [];
  const mateT = touchBy[1] || 0;
  if (mateT < 2) fail.push(`la compagna ha toccato solo ${mateT} volte`);
  if (rallies.length < 3) fail.push(`soli ${rallies.length} rally (gioco non scorre)`);
  if (!("mine" in mkKinds)) fail.push("marker mai 'mine' (palla in arrivo nel nostro campo)");
  if (!("opp" in mkKinds)) fail.push("marker mai 'opp' (palla in arrivo nel loro campo)");
  if (errors.length) fail.push(`errori console: ${errors.slice(0, 3).join(" | ")}`);

  log("servizi utente:", userServes, "| tocchi compagna:", mateT, "| screenshot:", [...shotKinds].join(","));
  if (fail.length) {
    console.error("\nPROBE FALLITO:", fail.join(" ; "));
    await shot(page, "mate-fail");
    process.exitCode = 1;
  } else {
    log("\nPROBE OK ✓");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("\nPROBE ERRORE:", String(e).slice(0, 500));
  await shot(page, "mate-err").catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
}
