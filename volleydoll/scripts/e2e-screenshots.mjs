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

  // Reference B+C: acquisisce il personaggio direttamente dal camerino,
  // prima di avviare la partita, così ogni modifica al rig è verificabile.
  await page.getByRole("button", { name: /Camerino/ }).click();
  const previewCanvas = page.locator(".preview-box canvas");
  await previewCanvas.waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForTimeout(900);
  const previewBounds = await previewCanvas.boundingBox();
  if (!previewBounds || previewBounds.width < 160 || previewBounds.height < 220) {
    throw new Error("Anteprima 3D del personaggio non correttamente dimensionata");
  }
  await page.screenshot({ path: `${out}/02-character-bc-front.png`, fullPage: true });
  const dragY = previewBounds.y + previewBounds.height * 0.48;
  await page.mouse.move(previewBounds.x + previewBounds.width * 0.58, dragY);
  await page.mouse.down();
  await page.mouse.move(previewBounds.x + previewBounds.width * 0.82, dragY, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/03-character-bc-three-quarter.png`, fullPage: true });
  await page.mouse.move(previewBounds.x + previewBounds.width * 0.82, dragY);
  await page.mouse.down();
  await page.mouse.move(previewBounds.x + previewBounds.width * 0.98, dragY, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/04-character-bc-back.png`, fullPage: true });
  await page.getByText("Viso", { exact: true }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/05-character-bc-face-detail.png`, fullPage: true });
  await page.getByText("Capelli", { exact: true }).click();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${out}/06-character-bc-hair-detail.png`, fullPage: true });
  await page.getByRole("button", { name: /Menu/ }).click();

  await page.getByRole("button", { name: /Partita singola/ }).click();
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await page.locator("canvas.game-canvas").waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForFunction(() => typeof window.__vdDebug === "function", { timeout: 20_000 });

  const assertTwoPerTeam = (snapshot, label) => {
    if (!snapshot || !Array.isArray(snapshot.players)) throw new Error(`${label}: snapshot del motore non disponibile`);
    if (snapshot.players.length !== 4) {
      throw new Error(`${label}: attesi 4 giocatori nel 2v2, rilevati ${snapshot.players.length}`);
    }
    for (const team of [0, 1]) {
      const pair = snapshot.players.filter((player) => player.team === team);
      if (pair.length !== 2) throw new Error(`${label}: squadra ${team}, attesi 2 giocatori, rilevati ${pair.length}`);
      const dx = pair[0].pos[0] - pair[1].pos[0];
      const dz = pair[0].pos[2] - pair[1].pos[2];
      const distance = Math.hypot(dx, dz);
      if (distance < 1.2) {
        throw new Error(`${label}: possibile sovrapposizione squadra ${team}, distanza ${distance.toFixed(2)} m`);
      }
    }
  };

  // Controllo immediato all'avvio, prima che l'IA completi la formazione.
  const initialState = await page.evaluate(() => window.__vdDebug(true));
  assertTwoPerTeam(initialState, "Posizionamento iniziale");
  await page.screenshot({ path: `${out}/07-match-2v2-start.png`, fullPage: true });

  // Controllo anche dopo che l'IA ha avuto il tempo di prendere posizione.
  await page.waitForTimeout(2500);
  const state = await page.evaluate(() => window.__vdDebug(true));
  assertTwoPerTeam(state, "Posizionamento dopo 2,5 secondi");

  await page.screenshot({ path: `${out}/08-match-2v2.png`, fullPage: true });
  await page.screenshot({ path: `${out}/09-match-2v2-viewport.png` });

  // Smoke test responsive su smartphone: menu, avvio partita e canvas.
  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  mobile.on("pageerror", (error) => errors.push(`mobile: ${error.message}`));
  mobile.on("console", (message) => {
    if (message.type() === "error") errors.push(`mobile: ${message.text()}`);
  });
  await mobile.goto(baseURL, { waitUntil: "networkidle", timeout: 60_000 });
  await mobile.screenshot({ path: `${out}/10-mobile-home.png`, fullPage: false, animations: "disabled", timeout: 60_000 });
  await mobile.getByRole("button", { name: /Partita singola/ }).click();
  await mobile.getByRole("button", { name: /Inizia la partita/ }).click();
  const mobileCanvas = mobile.locator("canvas.game-canvas");
  await mobileCanvas.waitFor({ state: "visible", timeout: 20_000 });
  const canvasBox = await mobileCanvas.boundingBox();
  if (!canvasBox || canvasBox.width < 300 || canvasBox.height < 500) {
    throw new Error(`Canvas mobile non correttamente dimensionato: ${JSON.stringify(canvasBox)}`);
  }
  await mobile.screenshot({ path: `${out}/11-mobile-match.png`, fullPage: false, animations: "disabled", timeout: 60_000 });
  await mobile.close();

  if (errors.length) {
    throw new Error(`Errori browser: ${errors.slice(0, 5).join(" | ")}`);
  }

  console.log(JSON.stringify({
    result: "PASS",
    phase: state.phase,
    initialPositions: initialState.players.map((player) => ({ team: player.team, index: player.idx, position: player.pos })),
    players: state.players.map((player) => ({
      team: player.team,
      index: player.idx,
      user: player.user,
      position: player.pos,
    })),
    screenshots: [`${out}/01-home.png`, `${out}/02-character-bc-front.png`, `${out}/03-character-bc-three-quarter.png`, `${out}/04-character-bc-back.png`, `${out}/05-character-bc-face-detail.png`, `${out}/06-character-bc-hair-detail.png`, `${out}/07-match-2v2-start.png`, `${out}/08-match-2v2.png`, `${out}/09-match-2v2-viewport.png`, `${out}/10-mobile-home.png`, `${out}/11-mobile-match.png`],
  }, null, 2));
} catch (error) {
  await page.screenshot({ path: `${out}/99-failure.png`, fullPage: true }).catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
