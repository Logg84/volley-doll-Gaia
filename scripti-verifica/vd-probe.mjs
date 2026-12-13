// probe: stato getUserMedia con fake device su localhost:3000
import { chromium } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage();
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
const probe = await page.evaluate(async () => {
  const out = {};
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
    const v = document.createElement("video");
    v.muted = true;
    v.playsInline = true;
    v.srcObject = s;
    await v.play().catch((e) => (out.playErr = String(e)));
    await new Promise((r) => setTimeout(r, 2500));
    out.trackState = s.getVideoTracks()[0].readyState;
    out.settings = s.getVideoTracks()[0].getSettings();
    out.video = { readyState: v.readyState, w: v.videoWidth, h: v.videoHeight, paused: v.paused, t: v.currentTime };
    out.gpmSupported = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    s.getTracks().forEach((t) => t.stop());
  } catch (e) {
    out.err = String(e);
  }
  return out;
});
console.log(JSON.stringify(probe, null, 2));
await browser.close();
