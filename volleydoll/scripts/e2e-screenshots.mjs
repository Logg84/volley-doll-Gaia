import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const out = "artifacts/browser";
await mkdir(out, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});

try {
  await page.goto(baseURL, { waitUntil: "networkidle", timeout: 60_000 });
  await page.screenshot({ path: `${out}/01-home.png`, fullPage: true });

  await page.getByRole("button", { name: /Partita singola/ }).click();
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await page.locator("canvas.game-canvas").waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForFunction(() => typeof window.__vdDebug === "function", { timeout: 20_000 });
  await page.waitForTimeout(2500);

  const state = await page.evaluate(() => window.__vdDebug(true));
  if (!state || !Array.isArray(state.players)) throw new Error("Snapshot del motore non disponibile");
  if (state.players.length !== 4) {
    throw new Error(`Attesi 4 giocatori nel 2v2, rilevati ${state.players.length}`);
  }

  for (const team of [0, 1]) {
    const pair = state.players.filter((player) => player.team === team);
    if (pair.length !== 2) throw new Error(`Squadra ${team}: attesi 2 giocatori, rilevati ${pair.length}`);
    const dx = pair[0].pos[0] - pair[1].pos[0];
    const dz = pair[0].pos[2] - pair[1].pos[2];
    const distance = Math.hypot(dx, dz);
    if (distance < 1.2) {
      throw new Error(`Possibile sovrapposizione squadra ${team}: distanza iniziale ${distance.toFixed(2)} m`);
    }
  }

  await page.screenshot({ path: `${out}/02-match-2v2.png`, fullPage: true });
  await page.screenshot({ path: `${out}/03-match-2v2-viewport.png` });

  if (errors.length) {
    throw new Error(`Errori browser: ${errors.slice(0, 5).join(" | ")}`);
  }

  console.log(JSON.stringify({
    result: "PASS",
    phase: state.phase,
    players: state.players.map((player) => ({
      team: player.team,
      index: player.idx,
      user: player.user,
      position: player.pos,
    })),
    screenshots: [`${out}/01-home.png`, `${out}/02-match-2v2.png`, `${out}/03-match-2v2-viewport.png`],
  }, null, 2));
} catch (error) {
  await page.screenshot({ path: `${out}/99-failure.png`, fullPage: true }).catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
