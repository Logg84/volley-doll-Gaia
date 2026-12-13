import { chromium } from "playwright";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on("pageerror", (e) => console.log("[pageerror]", String(e).slice(0, 200)));
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
// inietta un volto disegnato riconoscibile (viso: pelle, occhi, bocca, sopracciglia)
const faceLen = await page.evaluate(() => {
  const c = document.createElement("canvas");
  c.width = 192; c.height = 192;
  const g = c.getContext("2d");
  g.fillStyle = "#e8b48c"; g.fillRect(0, 0, 192, 192); // pelle
  g.fillStyle = "#3a2a1c";
  g.beginPath(); g.arc(64, 84, 9, 0, 7); g.arc(128, 84, 9, 0, 7); g.fill(); // occhi
  g.lineWidth = 7; g.strokeStyle = "#3a2a1c";
  g.beginPath(); g.moveTo(50, 66); g.lineTo(78, 66); g.moveTo(114, 66); g.lineTo(142, 66); g.stroke(); // sopracciglia
  g.fillStyle = "#b3453f";
  g.beginPath(); g.ellipse(96, 130, 26, 12, 0, 0, 7); g.fill(); // bocca
  g.fillStyle = "#6d4a2f";
  g.fillRect(30, 8, 132, 26); // capelli
  const url = c.toDataURL("image/jpeg", 0.9);
  const s = JSON.parse(localStorage.getItem("volleydolls.save.v1") || "{}");
  s.userFace = url;
  localStorage.setItem("volleydolls.save.v1", JSON.stringify(s));
  return url.length;
});
console.log("volto iniettato:", faceLen, "caratteri");
await page.reload({ waitUntil: "networkidle" });
await sleep(1200);
// specchio
await page.getByRole("button", { name: /Specchio magico/ }).click();
await sleep(3000);
const st = await page.evaluate(() => (window.__vdMirror ? window.__vdMirror.state() : null));
console.log("mirror:", JSON.stringify(st));
await page.screenshot({ path: "/tmp/vd-probe5-mirror.png" });
// partita
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await page.getByRole("button", { name: /Partita singola/ }).click();
await page.locator(".opt", { hasText: "1 vs" }).first().click();
await page.getByRole("button", { name: /Inizia la partita/ }).click();
await sleep(4000);
const dbg = await page.evaluate(() => {
  const d = window.__vdDebug();
  return d.players.map((p) => ({ user: p.user, pos: p.pos.slice(0, 2) }));
});
console.log("match players:", JSON.stringify(dbg));
await page.screenshot({ path: "/tmp/vd-probe5-match.png" });
await browser.close();
