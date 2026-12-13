// Verifica visiva del cerchietto di atterraggio: quando il marker è in volo,
// scatta uno screenshot e verifica i pixel alla posizione proiettata (NDC).
// Uso: node scripts/vd-ring.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[ring]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const KIND_COLOR = {
  mine: [0xff, 0xd1, 0x66], // ambra
  opp: [0x6f, 0xe3, 0xff], // ciano
  out: [0xff, 0x5e, 0x7a], // rosa
};
const close = (p, t, tol) => Math.abs(p[0] - t[0]) <= tol && Math.abs(p[1] - t[1]) <= tol && Math.abs(p[2] - t[2]) <= tol;

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 300)); });
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));

try {
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await sleep(1200);
  await page.getByRole("button", { name: /Partita singola/ }).click();
  await sleep(400);
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await sleep(2500);
  await page.evaluate(() => { window.__vdTurbo = 16; });
  log("partita avviata, turbo=16");

  let lastAwaitAt = Date.now();
  let justServed = false;
  const need = new Set(["mine", "opp"]);
  const results = [];
  const t0 = Date.now();

  while (Date.now() - t0 < 240_000 && need.size > 0) {
    const dbg = await page.evaluate(() => window.__vdDebug());
    if (!dbg) { await sleep(300); continue; }

    // guida il servizio se resta in attesa
    if (dbg.phase === "await-serve" && Date.now() - lastAwaitAt > 2500) {
      await page.keyboard.down("KeyE");
      await sleep(650);
      await page.keyboard.up("KeyE");
      justServed = true; // il volo parte subito: cattura rapida al prossimo giro
      lastAwaitAt = Date.now();
    }
    if (dbg.phase !== "await-serve") lastAwaitAt = Date.now();

    // lettura atomica: se le condizioni sono buone, congela e fotografa
    const snap = await page.evaluate(() => {
      const d = window.__vdDebug();
      if (!d || !d.marker || !d.marker.visible) return null;
      if (!(d.marker.tLeft > 0.25 && d.marker.tLeft < 1.45 && d.ball.pos[1] > 1.2)) return null;
      window.__vdTurbo = 0; // congela: lo screenshot sarà exactly questo frame
      return { kind: d.marker.kind, ndc: d.marker.ndc, world: [d.marker.x, d.marker.z], tLeft: d.marker.tLeft, ball: d.ball.pos };
    });
    if (snap && need.has(snap.kind)) {
      const kind = snap.kind;
      await page.screenshot({ path: `/tmp/vd-ring-${kind}.png` });
      await page.evaluate(() => { window.__vdTurbo = 16; });
      results.push(snap);
      need.delete(kind);
      log(`screenshot ${kind}: mondo (${snap.world[0]},${snap.world[1]}) ndc=(${snap.ndc[0]},${snap.ndc[1]}) tLeft=${snap.tLeft} palla y=${snap.ball[1].toFixed(1)}`);
    } else if (snap) {
      await page.evaluate(() => { window.__vdTurbo = 16; }); // non serve: scongela
    }

    // dopo un servizio utente: cattura rapida del marker "opp" (il volo dura poco)
    if (justServed && need.has("opp")) {
      for (let i = 0; i < 40 && need.has("opp"); i++) {
        const s2 = await page.evaluate(() => {
          const d = window.__vdDebug();
          if (!d || !d.marker || !d.marker.visible || d.marker.kind !== "opp") return null;
          if (!(d.marker.tLeft > 0.25 && d.marker.tLeft < 1.45 && d.ball.pos[1] > 1.2)) return null;
          window.__vdTurbo = 0;
          return { kind: d.marker.kind, ndc: d.marker.ndc, world: [d.marker.x, d.marker.z], tLeft: d.marker.tLeft, ball: d.ball.pos };
        });
        if (s2) {
          await page.screenshot({ path: "/tmp/vd-ring-opp.png" });
          await page.evaluate(() => { window.__vdTurbo = 16; });
          results.push(s2); need.delete("opp");
          log(`screenshot opp (post-servizio): mondo (${s2.world[0]},${s2.world[1]}) ndc=(${s2.ndc[0]},${s2.ndc[1]})`);
          break;
        }
        await sleep(60);
      }
      justServed = false;
    }
    await sleep(150);
  }

  // analisi pixel: delega a python (PIL) sui file /tmp/vd-ring-*.png con le posizioni NDC
  if (results.length === 0) throw new Error("nessun marker fotografato");
  const { writeFileSync } = await import("node:fs");
  writeFileSync("/tmp/vd-ring-states.json", JSON.stringify(results, null, 1));
  log("stati scritti: /tmp/vd-ring-states.json");

  if (errors.length) {
    console.error("ERRORI:", errors.slice(0, 4));
    process.exitCode = 1;
  } else {
    log("OK: screenshot + stati salvati (analisi pixel con python)");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("RING ERRORE:", String(e).slice(0, 400));
  process.exitCode = 1;
} finally {
  await browser.close();
}
