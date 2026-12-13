// Verifica sul sito LIVE: partita → CAM (senza telecamera finta: deve degradare
// con grazia) → pipeline simulata → HowTo. Nessun errore JS.
import { chromium } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errs = [];
page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
page.on("console", (m) => {
  if (m.type() === "error") errs.push("console: " + m.text().slice(0, 200));
});

try {
  await page.goto("https://volleydolls-eqqy.zai-ai.site", { waitUntil: "networkidle" });
  await sleep(1500);
  await page.getByRole("button", { name: /Partita singola/ }).click();
  await page.locator(".opt", { hasText: "1 vs" }).first().click();
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await sleep(3500);

  const camBtn = await page.locator(".btn-pause.cam").count();
  if (!camBtn) throw new Error("pulsante CAM mancante sul sito live");
  await page.locator(".btn-pause.cam").click();
  await sleep(2500);
  await page.screenshot({ path: "/tmp/vd-live-cam.png" });
  const panel = await page.locator(".motion-ui").count();
  if (!panel) throw new Error("pannello telecamera mancante");
  // senza permessi: o errore grazioso o stream; in ogni caso nessun crash
  const camState = await page.evaluate(() => {
    const w = window;
    const hasHook = !!w.__vdMotion;
    const err = document.querySelector(".motion-off p")?.textContent ?? "";
    const chip = document.querySelector(".motion-chip .txt")?.textContent ?? "";
    return { hasHook, err, chip };
  });
  console.log("live cam:", JSON.stringify(camState));

  // pipeline simulata (non dipende dal modello/telecamera): calibrazione → passo
  await page.evaluate(() => {
    window.__mkPerson = ({ dx = 0 } = {}) => {
      const L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
      const set = (i, x, y) => (L[i] = { x, y, z: 0, visibility: 0.95 });
      set(0, 0.5, 0.3); set(11, 0.56, 0.42); set(12, 0.44, 0.42);
      set(13, 0.63, 0.5); set(15, 0.66, 0.6); set(14, 0.37, 0.5); set(16, 0.34, 0.6);
      set(23, 0.53, 0.62); set(24, 0.47, 0.62);
      set(25, 0.525, 0.78); set(27, 0.52, 0.95); set(26, 0.475, 0.78); set(28, 0.48, 0.95);
      for (let i = 0; i < 33; i++) L[i].x += dx;
      return L;
    };
  });
  await page.evaluate(() => window.__vdMotion.sim(true));
  const cal = await page.evaluate(() => {
    return new Promise((resolve, reject) => {
      const pose = window.__mkPerson();
      const t0 = performance.now();
      window.__vdMotion.feed(pose);
      const id = setInterval(() => {
        const st = window.__vdMotion.state();
        if (st.poseAgeMs > 400) window.__vdMotion.feed(pose);
        if (st.phase === "tracking") { clearInterval(id); resolve(st); }
        else if (performance.now() - t0 > 9000) { clearInterval(id); reject(new Error("no tracking: " + st.phase)); }
      }, 120);
    });
  });
  console.log("live tracking:", JSON.stringify(cal.neutral));
  const moved = await page.evaluate(() => {
    return new Promise((resolve, reject) => {
      const pose = window.__mkPerson({ dx: 0.1 });
      window.__vdMotion.feed(pose);
      const t0 = performance.now();
      const id = setInterval(() => {
        const st = window.__vdMotion.state();
        if (st.poseAgeMs > 400) window.__vdMotion.feed(pose);
        if (st.mx < -0.3) { clearInterval(id); resolve({ mx: st.mx }); }
        else if (performance.now() - t0 > 6000) { clearInterval(id); reject(new Error("mx=" + st.mx)); }
      }, 120);
    });
  });
  console.log("live passo a sinistra: mx =", moved.mx);
  await page.screenshot({ path: "/tmp/vd-live-track.png" });

  // spegni e HowTo
  await page.locator(".btn-pause.cam").click();
  await sleep(500);
  await page.goto("https://volleydolls-eqqy.zai-ai.site", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Come si gioca/ }).click();
  await sleep(800);
  const card = await page.locator(".howto-card", { hasText: "Modalità Telecamera" }).count();
  if (!card) throw new Error("scheda HowTo mancante sul live");
  console.log("live HowTo: scheda presente");
  await page.screenshot({ path: "/tmp/vd-live-howto.png" });

  if (errs.length) throw new Error("errori JS: " + errs.slice(0, 3).join(" | "));
  console.log("\nLIVE OK — nessun errore JS");
} catch (e) {
  console.error("LIVE FALLITO:", String(e).slice(0, 400));
  console.error("errori:", errs.slice(0, 6));
  process.exitCode = 1;
} finally {
  await browser.close();
}
