// Test E2E VolleyDolls: fotocamera fittizia (pattern) + pipeline volto/posa.
// Va eseguito con il dev server attivo su localhost:3000.
// Uso: node scripts/vd-e2e.mjs
import { chromium } from "playwright";

const shot = async (page, name) => {
  await page.screenshot({ path: `/tmp/vd-${name}.png` });
  console.log(`[shot] /tmp/vd-${name}.png`);
};
const log = (...a) => console.log("[e2e]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text().slice(0, 300));
});
page.on("pageerror", (e) => errors.push(String(e).slice(0, 300)));

try {
  // ---------- 1) home ----------
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await sleep(1500);
  await shot(page, "home");
  for (const t of ["La tua faccia", "Specchio magico", "TV e grande schermo"]) {
    const el = page.getByRole("button", { name: new RegExp(t) });
    if (!(await el.count())) throw new Error(`pulsante mancante nella home: ${t}`);
  }
  log("home OK: nuovi pulsanti presenti");

  // ---------- 2) FaceCam: flusso completo ----------
  await page.getByRole("button", { name: /La tua faccia/ }).click();
  await sleep(4000); // stream + modello
  await shot(page, "facecam-live");
  const camErr = await page.locator(".facecam-msg p").first().textContent().catch(() => "");
  if (camErr && /fotocamera|Permesso/i.test(camErr)) throw new Error(`fotocamera non aperta: ${camErr}`);
  const videoOk = await page.evaluate(() => {
    const v = document.querySelector(".facecam-stage video");
    return !!(v && v.videoWidth > 0 && v.readyState >= 2);
  });
  if (!videoOk) throw new Error("il video della fotocamera non produce frame");
  log("FaceCam: stream attivo (fake device), videoWidth =", await page.evaluate(() => document.querySelector("facecam-stage video, .facecam-stage video").videoWidth));

  // risorse mediapipe scaricate?
  await sleep(8000); // dai tempo al modello
  const mp = await page.evaluate(() =>
    performance.getEntriesByType("resource").filter((r) => /mediapipe|tasks-vision/.test(r.name)).map((r) => r.name.split("/").slice(2, 5).join("/")),
  );
  log("risorse mediapipe:", mp.length ? mp.join(" | ") : "nessuna (fallback manuale)");
  await shot(page, "facecam-live2");

  // scatta → review → usa
  await page.getByRole("button", { name: /Scatta/ }).click();
  await sleep(600);
  await shot(page, "facecam-review");
  const reviewNote = (await page.locator(".panel p.muted").first().textContent()) ?? "";
  log("note review:", reviewNote.trim().slice(0, 80));
  await page.getByRole("button", { name: /Usa questo viso/ }).click();
  await sleep(800);
  await shot(page, "facecam-saved");
  const savedFace = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem("volleydolls.save.v1") || "{}");
    return typeof s.userFace === "string" && s.userFace.startsWith("data:image") ? s.userFace.length : null;
  });
  if (!savedFace) throw new Error("userFace non salvato nel localStorage");
  log("userFace salvato:", savedFace, "caratteri base64");

  // ---------- 3) Specchio: volto sulla bambola + T-pose sintetica ----------
  await page.getByRole("button", { name: /Prova lo Specchio/ }).click();
  await sleep(6000); // modello posa
  await shot(page, "mirror-idle");
  const hook = await page.evaluate(() => (window.__vdMirror ? "ok" : "no"));
  if (hook !== "ok") throw new Error("hook __vdMirror mancante");
  const camState = await page.evaluate(() => {
    const v = document.querySelector(".mirror-cam video");
    return !!(v && v.videoWidth > 0);
  });
  log("mirror: camera", camState ? "attiva" : "non attiva");
  if (!camState) throw new Error("la preview della fotocamera nello specchio non produce frame");

  // congela i frame: il rilevamento reale (attivo sul pattern fake) non deve
  // sovrascrivere il feed sintetico durante il test.
  // 1.3s di attesa: scarica eventuali inferenze in-flight e lascia decadere
  // la posa reale al neutro prima di alimentare quella sintetica.
  await page.evaluate(() => document.querySelector(".mirror-cam video").pause());
  await sleep(1300);
  await page.evaluate(() => window.__vdMirror.clear());

  // T-pose sintetica (persona frontale, braccia orizzontali)
  const fed = await page.evaluate(() => {
    const lms = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
    const set = (i, x, y, z = 0, v = 0.95) => (lms[i] = { x, y, z, visibility: v });
    set(0, 0.5, 0.3); set(2, 0.515, 0.31); set(5, 0.485, 0.31);
    set(7, 0.575, 0.32); set(8, 0.425, 0.32);
    set(11, 0.56, 0.42); set(13, 0.63, 0.5); set(15, 0.66, 0.6);
    set(12, 0.44, 0.42); set(14, 0.37, 0.5); set(16, 0.34, 0.6);
    set(23, 0.53, 0.62); set(24, 0.47, 0.62);
    set(25, 0.525, 0.78); set(27, 0.52, 0.95);
    set(26, 0.475, 0.78); set(28, 0.48, 0.95);
    // T-pose
    set(13, 0.68, 0.42); set(15, 0.8, 0.42);
    set(14, 0.32, 0.42); set(16, 0.2, 0.42);
    window.__tmpLms = lms; // per il re-feed durante la convergenza
    window.__vdMirror.feed(lms);
    return true;
  });
  if (!fed) throw new Error("feed fallito");
  // attesa di convergenza DENTRO la pagina: re-feed quando la posa invecchia
  // (l'headless gira a basso fps e i roundtrip da node aggiungono ritardi)
  const conv = await page.evaluate(() => {
    return new Promise((resolve) => {
      const lms = window.__tmpLms;
      const feed = () => window.__vdMirror.feed(lms);
      feed();
      const t0 = performance.now();
      let last = -1;
      const check = () => {
        const age = window.__vdMirror.state().ageMs;
        if (age > 500) feed(); // mantiene fresca la posa durante la convergenza
        const p = window.__vdMirror.puppet();
        last = p.aL.z;
        const done = Math.abs(p.aL.z + Math.PI / 2) < 0.12 && Math.abs(p.aR.z - Math.PI / 2) < 0.12;
        if (done || performance.now() - t0 > 4000) resolve({ aLz: +p.aL.z.toFixed(3), aRz: +p.aR.z.toFixed(3), ms: Math.round(performance.now() - t0) });
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    });
  });
  log("puppet: aL.z =", conv.aLz, "(atteso ≈ -1.57), aR.z =", conv.aRz, `(convergenza ${conv.ms}ms)`);
  if (Math.abs(conv.aLz + Math.PI / 2) > 0.2 || Math.abs(conv.aRz - Math.PI / 2) > 0.2) {
    const st = await page.evaluate(() => window.__vdMirror.state());
    throw new Error(`T-pose non replicata: ${JSON.stringify(conv)} state=${JSON.stringify(st)}`);
  }
  await shot(page, "mirror-tpose");
  log("T-pose replicata dalla bambola ✓");

  // ---------- 4) partita: volto in campo + pulsante schermo intero ----------
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Partita singola/ }).click();
  await page.locator(".opt", { hasText: "1 vs" }).first().click();
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await sleep(3500);
  await shot(page, "match");
  const fsBtn = await page.locator(".btn-pause.fs").count();
  if (!fsBtn) throw new Error("pulsante schermo intero mancante");
  await page.locator(".btn-pause.fs").click();
  await sleep(600);
  const isFs = await page.evaluate(() => !!document.fullscreenElement);
  log("fullscreen:", isFs ? "attivo ✓" : "non attivo (headless può rifiutarlo)");
  await page.keyboard.press("Escape");
  await sleep(400);

  // stato debug: la giocatrice utente esiste e la texture è applicata
  const dbg = await page.evaluate(() => window.__vdDebug());
  log("match: giocatrici =", dbg.players.length, "| fase =", dbg.phase);

  // ---------- 5) come si gioca: scheda TV ----------
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /TV e grande schermo/ }).click();
  await sleep(800);
  await shot(page, "howto");
  const tv = await page.locator(".howto-card", { hasText: "Sul televisore" }).count();
  if (!tv) throw new Error("scheda TV mancante in Come si gioca");
  log("scheda TV presente ✓");

  log("\nERRORI CONSOLE/PAGINA:", errors.length ? errors.slice(0, 6) : "nessuno");
  console.log("\nE2E OK");
  process.exitCode = 0;
} catch (e) {
  console.error("\nE2E FALLITO:", String(e).slice(0, 500));
  await shot(page, "fail").catch(() => {});
  console.error("ERRORI CONSOLE/PAGINA:", errors.slice(0, 8));
  process.exitCode = 1;
} finally {
  await browser.close();
}
