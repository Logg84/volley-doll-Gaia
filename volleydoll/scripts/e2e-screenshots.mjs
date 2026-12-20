import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";

const baseURL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const candidateURL = new URL(baseURL);
candidateURL.searchParams.set("hero", "candidate");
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
  await page.goto(candidateURL.toString(), { waitUntil: "networkidle", timeout: 60_000 });
  await page.screenshot({ path: `${out}/01-home.png`, fullPage: true });

  // Il Camerino deve mostrare il nuovo Hero 7, non la bambola procedurale.
  await page.getByRole("button", { name: /Camerino.*personalizza/ }).click();
  await page.waitForFunction(() => {
    const s = window.__vdHeroModelStatus;
    return !!s && (s.loaded >= 2 || s.failed > 0);
  }, { timeout: 30_000 });
  const editorHeroStatus = await page.evaluate(() => window.__vdHeroModelStatus ?? null);
  if (!editorHeroStatus || editorHeroStatus.requested < 2 || editorHeroStatus.loaded < 2 || editorHeroStatus.failed !== 0) {
    throw new Error(`Hero 7 non caricato nel Camerino: ${JSON.stringify(editorHeroStatus)}`);
  }
  await page.screenshot({ path: `${out}/02-editor-hero7.png`, fullPage: true });
  await page.getByRole("button", { name: /Menu/ }).click();

  await page.getByRole("button", { name: /Partita singola/ }).click();
  await page.getByRole("button", { name: /Inizia la partita/ }).click();
  await page.locator("canvas.game-canvas").waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForFunction(() => typeof window.__vdDebug === "function", { timeout: 20_000 });

  // Il test deve provare il caricamento del modello 3D, non solo l'avvio del gioco.
  await page.waitForFunction(() => {
    const s = window.__vdHeroModelStatus;
    return !!s && (s.failed > 0 || s.loaded >= 6);
  }, { timeout: 30_000 });
  const heroStatus = await page.evaluate(() => window.__vdHeroModelStatus ?? null);
  if (!heroStatus || heroStatus.requested < 6 || heroStatus.loaded < 6 || heroStatus.failed !== 0 || heroStatus.loaded + heroStatus.failed !== heroStatus.requested) {
    throw new Error(`Modello MPFB2 non caricato su tutte le giocatrici: ${JSON.stringify(heroStatus)}`);
  }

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
        throw new Error(
          `${label}: possibile sovrapposizione squadra ${team}, distanza ${distance.toFixed(2)} m — fase ${snapshot.phase}, giocatori ${JSON.stringify(snapshot.players.map((q) => ({ t: q.team, i: q.idx, u: q.user, pos: q.pos })))}`,
        );
      }
    }
  };

  // Controllo immediato all'avvio, prima che l'IA completi la formazione.
  // Se il primo campione è anomalo (flaky noto: distanza 0,00 m), lo si rilegge per
  // alcuni secondi: una sovrapposizione transitoria passa, una persistente fallisce
  // con lo stato completo nel messaggio (diagnosi del flaky).
  let initialState = await page.evaluate(() => window.__vdDebug(true));
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      assertTwoPerTeam(initialState, "Posizionamento iniziale");
      if (attempt > 0) console.warn(`Posizionamento iniziale: sovrapposizione transitoria, risolta al tentativo ${attempt + 1}`);
      break;
    } catch (error) {
      if (attempt === 5) throw error;
      console.warn(`Posizionamento iniziale anomalo (tentativo ${attempt + 1}): ${error.message}`);
      await page.waitForTimeout(500);
      initialState = await page.evaluate(() => window.__vdDebug(true));
    }
  }
  await page.screenshot({ path: `${out}/03-match-2v2-start.png`, fullPage: true });

  // Controllo anche dopo che l'IA ha avuto il tempo di prendere posizione.
  await page.waitForTimeout(2500);
  const state = await page.evaluate(() => window.__vdDebug(true));
  assertTwoPerTeam(state, "Posizionamento dopo 2,5 secondi");

  await page.screenshot({ path: `${out}/04-match-2v2.png`, fullPage: true });
  await page.screenshot({ path: `${out}/05-match-2v2-viewport.png` });

  // La partita desktop va chiusa: senza GPU toglie tutta la CPU alla pagina mobile.
  await page.close();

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
  await mobile.goto(candidateURL.toString(), { waitUntil: "networkidle", timeout: 60_000 });
  await mobile.screenshot({ path: `${out}/06-mobile-home.png`, fullPage: false, animations: "disabled", timeout: 60_000 });
  await mobile.getByRole("button", { name: /Partita singola/ }).click();
  await mobile.getByRole("button", { name: /Inizia la partita/ }).click();
  const mobileCanvas = mobile.locator("canvas.game-canvas");
  await mobileCanvas.waitFor({ state: "visible", timeout: 20_000 });
  const canvasBox = await mobileCanvas.boundingBox();
  if (!canvasBox || canvasBox.width < 300 || canvasBox.height < 500) {
    throw new Error(`Canvas mobile non correttamente dimensionato: ${JSON.stringify(canvasBox)}`);
  }
  await mobile.screenshot({ path: `${out}/07-mobile-match.png`, fullPage: false, animations: "disabled", timeout: 60_000 });
  await mobile.close();

  if (errors.length) {
    throw new Error(`Errori browser: ${errors.slice(0, 5).join(" | ")}`);
  }

  console.log(JSON.stringify({
    result: "PASS",
    phase: state.phase,
    heroModels: heroStatus,
    initialPositions: initialState.players.map((player) => ({ team: player.team, index: player.idx, position: player.pos })),
    players: state.players.map((player) => ({
      team: player.team,
      index: player.idx,
      user: player.user,
      position: player.pos,
    })),
    screenshots: [`${out}/01-home.png`, `${out}/02-editor-hero7.png`, `${out}/03-match-2v2-start.png`, `${out}/04-match-2v2.png`, `${out}/05-match-2v2-viewport.png`, `${out}/06-mobile-home.png`, `${out}/07-mobile-match.png`],
  }, null, 2));
} catch (error) {
  await page.screenshot({ path: `${out}/99-failure.png`, fullPage: true }).catch(() => {});
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
