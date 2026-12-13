// Misura il rettangolo del canvas di gioco nella pagina (per la mappa NDC→pixel).
import { chromium } from "playwright";
const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
await page.waitForTimeout(1000);
await page.getByRole("button", { name: /Partita singola/ }).click();
await page.waitForTimeout(400);
await page.getByRole("button", { name: /Inizia la partita/ }).click();
await page.waitForTimeout(2000);
const rect = await page.evaluate(() => {
  const c = document.querySelector("canvas");
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, vw: window.innerWidth, vh: window.innerHeight };
});
console.log(JSON.stringify(rect, null, 1));
await browser.close();
