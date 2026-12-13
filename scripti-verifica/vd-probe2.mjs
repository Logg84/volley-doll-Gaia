import { chromium } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage();
const errs = [];
page.on("pageerror", (e) => errs.push(String(e).slice(0, 200)));
page.on("console", (m) => { if (m.type() === "error") errs.push("C:" + m.text().slice(0, 200)); });
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Specchio magico/ }).click();
await sleep(5000);
const st = await page.evaluate(async () => {
  const out = {};
  const v = document.querySelector(".mirror-cam video");
  out.video = v ? { w: v.videoWidth, rs: v.readyState, paused: v.paused, hasSrc: !!v.srcObject, tracks: v.srcObject ? v.srcObject.getVideoTracks().map(t => t.readyState) : null } : null;
  out.hook = !!window.__vdMirror;
  out.pup1 = window.__vdMirror ? window.__vdMirror.puppet().aL.z : null;
  // feed T-pose
  if (window.__vdMirror) {
    const lms = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
    const set = (i, x, y, z = 0, vis = 0.95) => (lms[i] = { x, y, z, visibility: vis });
    set(0, 0.5, 0.3); set(7, 0.575, 0.32); set(8, 0.425, 0.32);
    set(11, 0.56, 0.42); set(13, 0.68, 0.42); set(15, 0.8, 0.42);
    set(12, 0.44, 0.42); set(14, 0.32, 0.42); set(16, 0.2, 0.42);
    set(23, 0.53, 0.62); set(24, 0.47, 0.62);
    set(25, 0.525, 0.78); set(27, 0.52, 0.95);
    set(26, 0.475, 0.78); set(28, 0.48, 0.95);
    window.__vdMirror.feed(lms);
  }
  await new Promise((r) => setTimeout(r, 900));
  out.pup2 = window.__vdMirror ? window.__vdMirror.puppet().aL.z : null;
  return out;
});
console.log(JSON.stringify(st, null, 2));
console.log("ERRORS:", errs.length ? errs.slice(0, 5) : "none");
await browser.close();
