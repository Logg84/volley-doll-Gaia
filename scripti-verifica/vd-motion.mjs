// Test E2E della Modalità Telecamera: la fotocamera fitta (pattern) fornisce
// lo stream, la posa sintetica arriva dall'hook __vdMotion (sim).
// Va eseguito con il dev server attivo su localhost:3000.
// Uso: node scripts/vd-motion.mjs
import { chromium } from "playwright";

const shot = async (page, name) => {
  await page.screenshot({ path: `/tmp/vd-${name}.png` });
  console.log(`[shot] /tmp/vd-${name}.png`);
};
const log = (...a) => console.log("[motion]", ...a);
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

// helper installati nella pagina: persona sintetica + loop di feed + attesa motore
const HELPERS = `
window.__mkPerson = ({ dx = 0, hipDy = 0, xScale = 1, wristY = null, wristSep = null } = {}) => {
  const L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i, x, y) => { L[i] = { x, y, z: 0, visibility: 0.95 }; };
  set(0, 0.5, 0.3); set(11, 0.56, 0.42); set(12, 0.44, 0.42);
  set(13, 0.63, 0.5); set(15, 0.66, 0.6); set(14, 0.37, 0.5); set(16, 0.34, 0.6);
  set(23, 0.53, 0.62); set(24, 0.47, 0.62);
  set(25, 0.525, 0.78); set(27, 0.52, 0.95); set(26, 0.475, 0.78); set(28, 0.48, 0.95);
  for (let i = 0; i < 33; i++) {
    L[i].x = 0.5 + (L[i].x - 0.5) * xScale + dx;
    if (i === 23 || i === 24) L[i].y += hipDy;
  }
  if (wristY !== null) {
    const sep = wristSep === null ? 0.3 : wristSep;
    L[15] = { x: 0.5 + sep / 2, y: wristY, z: 0, visibility: 0.95 };
    L[16] = { x: 0.5 - sep / 2, y: wristY, z: 0, visibility: 0.95 };
  }
  return L;
};
window.__step = (pose, condSrc, timeoutMs = 8000) => new Promise((resolve, reject) => {
  const cond = new Function("st", "return " + condSrc);
  const t0 = performance.now();
  window.__vdMotion.feed(pose);
  const id = setInterval(() => {
    const st = window.__vdMotion.state();
    if (st.poseAgeMs > 450) window.__vdMotion.feed(pose);
    if (cond(st)) { clearInterval(id); resolve(st); }
    else if (performance.now() - t0 > timeoutMs) {
      clearInterval(id);
      reject(new Error("step timeout: " + condSrc + " — phase=" + st.phase + " mx=" + st.mx + " mz=" + st.mz));
    }
  }, 90);
});
window.__waitEngine = (condSrc, timeoutMs = 4000) => new Promise((resolve, reject) => {
  const cond = new Function("d", "return " + condSrc);
  const t0 = performance.now();
  const id = setInterval(() => {
    const d = window.__vdDebug();
    if (cond(d)) { clearInterval(id); resolve(true); }
    else if (performance.now() - t0 > timeoutMs) {
      clearInterval(id);
      reject(new Error("engine timeout: " + condSrc));
    }
  }, 80);
});
`;

const userPos = () => page.evaluate(() => {
  const d = window.__vdDebug();
  const u = d.players.find((p) => p.user);
  return { pos: u.pos, airborne: u.airborne };
});

try {
  // ---------- 1) partita 1vs1 ----------
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await sleep(1500);
  await page.getByRole("button", { name: /Partita singola/ }).click();
  await page.locator(".opt", { hasText: "1 vs" }).first().click();
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await sleep(3500);
  await shot(page, "motion-match");

  // ---------- 2) attiva CAM ----------
  if (!(await page.locator(".btn-pause.cam").count())) throw new Error("pulsante CAM mancante");
  await page.locator(".btn-pause.cam").click();
  await sleep(2500); // stream + modello
  await page.evaluate(HELPERS);
  await shot(page, "motion-on");
  if (!(await page.locator(".motion-ui").count())) throw new Error("pannello modalità telecamera mancante");
  const videoOk = await page.evaluate(() => {
    const v = document.querySelector(".motion-pip video");
    return !!(v && v.videoWidth > 0 && v.readyState >= 2);
  });
  if (!videoOk) throw new Error("il video della fotocamera non produce frame");
  log("CAM on: stream attivo (fake device)");
  if (!(await page.evaluate(() => !!window.__vdMotion))) throw new Error("hook __vdMotion mancante");

  // ---------- 3) simulazione: calibrazione → tracking ----------
  await page.evaluate(() => window.__vdMotion.sim(true));
  await page.evaluate(() => window.__vdMotion.clear());
  const cal = await page.evaluate(() =>
    window.__step(window.__mkPerson(), "st.phase === 'tracking'", 9000),
  );
  log("calibrazione completata: neutral =", JSON.stringify(cal.neutral));
  if (!cal.neutral || Math.abs(cal.neutral.hipX - 0.5) > 0.01) {
    throw new Error("calibrazione imprecisa: " + JSON.stringify(cal.neutral));
  }
  await shot(page, "motion-tracking");

  // ---------- 4) passo laterale → giocatrice si sposta a sinistra ----------
  // mondo: la camera sta dietro il nostro campo guardando verso la rete,
  // quindi destra visiva = -x mondo → l'utente va alla SUA sinistra = +x mondo.
  const left = await page.evaluate(() =>
    window.__step(window.__mkPerson({ dx: 0.1 }), "st.mx < -0.3", 5000),
  );
  const inp = await page.evaluate(() => window.__vdMotion.input());
  if (!(inp.move.x < -0.3)) throw new Error("input non instradato: " + JSON.stringify(inp.move));
  // misura lo spostamento reale della giocatrice su una finestra pulita
  const before = await userPos();
  await page.evaluate(() => window.__step(window.__mkPerson({ dx: 0.1 }), "true", 900));
  const after = await userPos();
  const dxReal = after.pos[0] - before.pos[0];
  log(`passo a sinistra: mx=${left.mx} → giocatrice x(mondo) ${before.pos[0].toFixed(2)} → ${after.pos[0].toFixed(2)} (Δ=${dxReal.toFixed(2)} = schermo a sinistra)`);
  if (dxReal < 0.2) throw new Error("la giocatrice non si è spostata a sinistra visiva: Δ=" + dxReal.toFixed(3));

  // ---------- 5) profondità ----------
  const near = await page.evaluate(() =>
    window.__step(window.__mkPerson({ xScale: 1.15, hipDy: 0.05 }), "st.mz > 0.5", 5000),
  );
  log("avvicinamento: mz =", near.mz);
  const far = await page.evaluate(() =>
    window.__step(window.__mkPerson({ xScale: 0.86, hipDy: -0.05 }), "st.mz < -0.4", 5000),
  );
  log("allontanamento: mz =", far.mz);
  if (far.mz > -0.4) throw new Error("allontanamento non riconosciuto");

  // ---------- 6) arrivo in rally (serviamo col gesto, o attendiamo la CPU) ----------
  let phase = await page.evaluate(() => window.__vdDebug().phase);
  log("fase iniziale:", phase);
  if (phase === "await-serve") {
    // gesto di battuta: braccia su 1s (carica) → giù (rilascio)
    await page.evaluate(() =>
      window.__step(window.__mkPerson({ wristY: 0.18, wristSep: 0.3 }), "st.holdJump === true", 4000),
    );
    await sleep(1000);
    await page.evaluate(() => window.__vdMotion.feed(window.__mkPerson()));
    await sleep(1800);
    for (let i = 0; i < 22; i++) {
      phase = await page.evaluate(() => window.__vdDebug().phase);
      if (phase !== "await-serve") break;
      await sleep(400);
    }
  }
  phase = await page.evaluate(() => window.__vdDebug().phase);
  log("fase dopo servizio:", phase);
  if (phase !== "rally" && phase !== "serve-toss" && phase !== "point") {
    throw new Error("partita inattesa: " + phase);
  }
  // se è finito in point, aspetta che torni rally
  for (let i = 0; i < 10 && phase !== "rally"; i++) {
    await sleep(400);
    phase = await page.evaluate(() => window.__vdDebug().phase);
  }

  // ---------- 7) salto vero (in rally) ----------
  await page.evaluate(() =>
    window.__step(window.__mkPerson({ wristY: 0.18, wristSep: 0.3 }), "st.holdJump === true", 4000),
  );
  const held = await page.evaluate(() => window.__vdMotion.input());
  if (held.jumpHeld !== true) throw new Error("salto non tenuto nell'input");
  await page.evaluate(() =>
    window.__waitEngine("d.players.find(p=>p.user).airborne === true || d.players.find(p=>p.user).pos[1] > 0.08", 4000),
  ).catch((e) => { throw new Error("la giocatrice non è saltata: " + e.message); });
  log("salto: la giocatrice è in aria");
  await page.evaluate(() => window.__vdMotion.feed(window.__mkPerson()));
  await page.evaluate(() =>
    window.__waitEngine("d.players.find(p=>p.user).airborne !== true", 4000),
  ).catch(() => {});
  log("salto: ritorno a terra, holdJump =", await page.evaluate(() => window.__vdMotion.state().holdJump));

  // ---------- 8) gesti: palleggio, bagher, schiacciata ----------
  await page.evaluate(() =>
    window.__step(window.__mkPerson({ wristY: 0.18, wristSep: 0.05 }), "st.pressLog.some(p=>p.key==='palleggio')", 4000),
  );
  log("palleggio: registrato");
  await page.evaluate(() =>
    window.__step(window.__mkPerson({ wristY: 0.63, wristSep: 0.05 }), "st.pressLog.some(p=>p.key==='bagher')", 4000),
  );
  log("bagher: registrato");
  const swing = await page.evaluate(() =>
    new Promise((resolve, reject) => {
      const up = window.__mkPerson({ wristY: 0.18, wristSep: 0.3 });
      const mid = window.__mkPerson({ wristY: 0.38, wristSep: 0.3 });
      const down = window.__mkPerson({ wristY: 0.55, wristSep: 0.3 });
      let ph = 0;
      const trace = [];
      const t0 = performance.now();
      window.__vdMotion.feed(up);
      // ciclo rAF: il setInterval in headless viene strozzato, il rAF no
      const tick = () => {
        const el = performance.now() - t0;
        const st0 = window.__vdMotion.state();
        if (ph === 0) {
          if (st0.poseAgeMs > 120) window.__vdMotion.feed(up); // tieni il braccio su, fresco
          if (el > 450) {
            ph = 1;
            // discesa in tre \"fotogrammi\" sintetici (finestra 200 ms): il loop
            // headless gira lento, i timestamp li forniamo noi come farebbe una
            // vera fotocamera a 15 fps
            const n = performance.now();
            window.__vdMotion.feed(up, n - 200);
            window.__vdMotion.feed(mid, n - 80);
            window.__vdMotion.feed(down, n);
          }
        } else if (ph === 1 && el > 560) {
          ph = 2;
          window.__vdMotion.feed(down);
        }
        const st = window.__vdMotion.state();
        trace.push({ el: Math.round(el), ph, swingV: st.swingV, age: st.poseAgeMs, hist: st.hist });
        if (st.pressLog.some((p) => p.key === "schiacciata")) {
          resolve({ swingV: st.swingV, log: st.pressLog });
          return;
        }
        if (el > 3000) {
          reject(new Error("swing non rilevato: " + JSON.stringify(st.pressLog) + " trace=" + JSON.stringify(trace.slice(-6))));
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }),
  );
  log("schiacciata: swingV =", swing.swingV);
  await shot(page, "motion-live");

  // ---------- 9) spegni CAM ----------
  await page.locator(".btn-pause.cam").click();
  await sleep(600);
  if (await page.locator(".motion-ui").count()) throw new Error("il pannello non si è spento");
  if (await page.evaluate(() => !!window.__vdMotion)) throw new Error("hook __vdMotion non rimosso");
  const inpOff = await page.evaluate(() => window.__vdEngine.input.getMove());
  if (inpOff.x !== 0 || inpOff.z !== 0) throw new Error("input non rilasciato: " + JSON.stringify(inpOff));
  log("CAM off: input rilasciato", JSON.stringify(inpOff));
  await shot(page, "motion-off");

  // ---------- 10) scheda Come si gioca ----------
  await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Come si gioca/ }).click();
  await sleep(700);
  const card = await page.locator(".howto-card", { hasText: "Modalità Telecamera" }).count();
  if (!card) throw new Error("scheda modalità telecamera mancante in Come si gioca");
  log("scheda HowTo presente");

  const bad = errors.filter((e) => /TypeError|SyntaxError|ReferenceError|Uncaught|cannot read|undefined is not/i.test(e));
  log("\nERRORI CONSOLE/PAGINA:", errors.length ? errors.slice(0, 6) : "nessuno");
  if (bad.length) throw new Error("errori JS: " + bad[0]);
  console.log("\nE2E MOTION OK");
  process.exitCode = 0;
} catch (e) {
  console.error("\nE2E MOTION FALLITO:", String(e).slice(0, 600));
  await shot(page, "motion-fail").catch(() => {});
  console.error("ERRORI CONSOLE/PAGINA:", errors.slice(0, 8));
  process.exitCode = 1;
} finally {
  await browser.close();
}
