// Sonda geometrica: match + CAM + sim → rettangoli di tutti gli elementi HUD
// e ricerca di box neri "misteriosi" sul bordo sinistro.
import { chromium } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await sleep(1500);
await page.getByRole("button", { name: /Partita singola/ }).click();
await page.locator(".opt", { hasText: "1 vs" }).first().click();
await page.getByRole("button", { name: /Inizia la partita/ }).click();
await sleep(3500);
await page.locator(".btn-pause.cam").click();
await sleep(2500);
await page.evaluate(() => window.__vdMotion.sim(true));
await page.evaluate(() => window.__vdMotion.feed(window.__mkPerson ? window.__mkPerson() : null)).catch(() => {});
// helper persona (se non installati da vd-motion, definiamoli al volo)
await page.evaluate(() => {
  if (!window.__mkPerson) {
    window.__mkPerson = () => {
      const L = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
      const set = (i, x, y) => (L[i] = { x, y, z: 0, visibility: 0.95 });
      set(0, 0.5, 0.3); set(11, 0.56, 0.42); set(12, 0.44, 0.42);
      set(13, 0.63, 0.5); set(15, 0.66, 0.6); set(14, 0.37, 0.5); set(16, 0.34, 0.6);
      set(23, 0.53, 0.62); set(24, 0.47, 0.62);
      set(25, 0.525, 0.78); set(27, 0.52, 0.95); set(26, 0.475, 0.78); set(28, 0.48, 0.95);
      return L;
    };
  }
});
// calibra fino a tracking
await page.evaluate(() => {
  return new Promise((resolve) => {
    const pose = window.__mkPerson();
    const t0 = performance.now();
    window.__vdMotion.feed(pose);
    const id = setInterval(() => {
      const st = window.__vdMotion.state();
      if (st.poseAgeMs > 400) window.__vdMotion.feed(pose);
      if (st.phase === "tracking") { clearInterval(id); resolve(true); }
      else if (performance.now() - t0 > 9000) { clearInterval(id); resolve(false); }
    }, 100);
  });
}).then((ok) => console.log("tracking:", ok));
// mantiene il tracking vivo per 13.5s (la legenda si comprime dopo 12s)
await page.evaluate(() => {
  return new Promise((resolve) => {
    const pose = window.__mkPerson();
    const t0 = performance.now();
    window.__vdMotion.feed(pose);
    const id = setInterval(() => {
      const st = window.__vdMotion.state();
      if (st.poseAgeMs > 400) window.__vdMotion.feed(pose);
      if (performance.now() - t0 > 13500) { clearInterval(id); resolve(true); }
    }, 200);
  });
});
await page.screenshot({ path: "/tmp/vd-probe6.png" });

const geo = await page.evaluate(() => {
  const out = { motion: [], blacks: [], hud: [] };
  for (const el of document.querySelectorAll(".motion-ui, .motion-ui *")) {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    out.motion.push({
      sel: el.className || el.tagName,
      rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      display: cs.display, bg: cs.backgroundColor, transform: cs.transform !== "none" ? cs.transform : undefined,
    });
  }
  // elementi scuri con area > 900px² non di .motion-ui
  const skip = new Set(document.querySelectorAll(".motion-ui *"));
  for (const el of document.querySelectorAll("body *")) {
    if (skip.has(el) || el.closest(".motion-ui")) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 40 || r.height < 40 || r.width * r.height < 900) continue;
    const cs = getComputedStyle(el);
    const bg = cs.backgroundColor;
    const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    const dark = m && +m[1] < 40 && +m[2] < 40 && +m[3] < 45;
    const transparent = cs.backgroundColor === "rgba(0, 0, 0, 0)" || cs.backgroundColor === "transparent";
    if (dark || (transparent && el.tagName === "VIDEO")) {
      out.blacks.push({
        sel: `${el.tagName}.${el.className}`.slice(0, 60),
        rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
        bg, tag: el.tagName, parent: el.parentElement?.className?.slice?.(0, 40) ?? "",
      });
    }
  }
  for (const el of document.querySelectorAll(".hud-top, .hint-strip, .banner, .serve-power, .touch-counter, .btn-pause, .opponent-chip")) {
    if (!document.contains(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0) out.hud.push({ sel: el.className.slice(0, 40), rect: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] });
  }
  return out;
});
console.log(JSON.stringify(geo, null, 1).slice(0, 3500));
console.log("pageerrors:", errors);
await browser.close();
