import { chromium } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
// cattura viso
await page.getByRole("button", { name: /La tua faccia/ }).click();
await sleep(3500);
await page.getByRole("button", { name: /Scatta/ }).click();
await sleep(500);
await page.getByRole("button", { name: /Usa questo viso/ }).click();
await sleep(600);
const stored = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem("volleydolls.save.v1") || "{}");
  return { hasFace: !!s.userFace, len: s.userFace?.length ?? 0, prefix: s.userFace?.slice(0, 30) };
});
console.log("salvataggio:", JSON.stringify(stored));
// specchio
await page.getByRole("button", { name: /Prova lo Specchio/ }).click();
await sleep(2500);
const st = await page.evaluate(() => (window.__vdMirror ? window.__vdMirror.state() : null));
console.log("mirror state:", JSON.stringify(st));
await page.screenshot({ path: "/tmp/vd-probe4.png" });
await browser.close();
