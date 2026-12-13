// Verifica DETERMINISTICA "musica tolta":
// A) profilo NUOVO → dopo un gesto utente l'elemento audio bgm resta in pausa
//    (default music=false, la musica non parte MAI da sola)
// B) profilo VECCHIO con music=true → migrazione una-tantum la spegne:
//    __bgm in pausa, flag volleyball.music-off.v1=1, salvataggio aggiornato
// C) il toggle in home funziona ancora: cliccandolo la musica riparte
//    (conferma che "per ora" = reversibile, non rimosso per sempre)
// Uso: node scripts/vd-music.mjs (dev server attivo su :3000)
import { chromium } from "playwright";

const log = (...a) => console.log("[music]", ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const URL = "http://localhost:3000";

const browser = await chromium.launch({
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
});
const errors = [];
const fail = [];

try {
  // ---------- A) profilo nuovo: la musica non parte mai ----------
  const pageA = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  pageA.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
  pageA.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await pageA.goto(URL, { waitUntil: "networkidle" });
  await sleep(1500);
  // gesto utente sintetico (come un tocco): senza premere bottoni reali
  const a = await pageA.evaluate(async () => {
    window.dispatchEvent(new Event("pointerdown"));
    await new Promise((r) => setTimeout(r, 700));
    const el = window.__bgm;
    return { exists: !!el, paused: el ? el.paused : null };
  });
  if (!a.exists) fail.push("A: elemento bgm non creato");
  else if (a.paused !== true) fail.push(`A: musica partita su profilo nuovo (paused=${a.paused})`);
  else log("A) profilo nuovo: bgm creato e resta IN PAUSA dopo il gesto OK");
  await pageA.close();

  // ---------- B) profilo vecchio con music=true: migrazione la spegne ----------
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctxB.addInitScript(() => {
    localStorage.setItem("volleydolls.save.v1", JSON.stringify({ music: true, teamName: "Test" }));
  });
  const pageB = await ctxB.newPage();
  pageB.on("console", (m) => { if (m.type() === "error") errors.push(m.text().slice(0, 200)); });
  pageB.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  await pageB.goto(URL, { waitUntil: "networkidle" });
  await sleep(1500);
  const b = await pageB.evaluate(async () => {
    window.dispatchEvent(new Event("pointerdown"));
    await new Promise((r) => setTimeout(r, 700));
    const el = window.__bgm;
    let savedMusic = null;
    try { savedMusic = JSON.parse(localStorage.getItem("volleydolls.save.v1") || "{}").music; } catch { /* json rotto */ }
    return {
      paused: el ? el.paused : null,
      flag: localStorage.getItem("volleydolls.music-off.v1"),
      savedMusic,
    };
  });
  if (b.paused !== true) fail.push(`B: musica partita su salvataggio vecchio (paused=${b.paused})`);
  else log("B) salvataggio vecchio con music=true: bgm resta IN PAUSA OK");
  if (b.flag !== "1") fail.push(`B: flag migrazione non impostato (${b.flag})`);
  else log("B) flag migrazione music-off impostato OK");
  if (b.savedMusic !== false) fail.push(`B: salvataggio non aggiornato a music=false (${b.savedMusic})`);
  else log("B) salvataggio persistito con music=false OK");

  // ---------- C) il toggle in home riaccende ancora la musica ----------
  const btn = pageB.getByRole("button", { name: /Musica/ });
  if (!(await btn.count())) fail.push("C: toggle Musica non trovato in home");
  else {
    await btn.click();
    await sleep(900);
    const c = await pageB.evaluate(() => {
      const el = window.__bgm;
      let savedMusic = null;
      try { savedMusic = JSON.parse(localStorage.getItem("volleydolls.save.v1") || "{}").music; } catch { /* json rotto */ }
      return { paused: el ? el.paused : null, savedMusic };
    });
    if (c.paused !== false) fail.push(`C: musica non ripartita dal toggle (paused=${c.paused})`);
    else log("C) toggle Musica: click → bgm riparte (riattivabile quando vuoi) OK");
    if (c.savedMusic !== true) fail.push(`C: salvataggio non riattivato (${c.savedMusic})`);
    else log("C) salvataggio persistito con music=true OK");
    // e disattivare di nuovo funziona
    await pageB.getByRole("button", { name: /Musica/ }).click();
    await sleep(600);
    const c2 = await pageB.evaluate(() => window.__bgm.paused);
    if (c2 !== true) fail.push(`C: secondo click non ha fermato la musica (paused=${c2})`);
    else log("C) secondo click → musica fermata di nuovo OK");
  }
  await ctxB.close();

  if (errors.length) fail.push(`errori console: ${errors.slice(0, 3).join(" | ")}`);

  if (fail.length) {
    console.error("\nMUSIC FALLITO:", fail.join(" ; "));
    process.exitCode = 1;
  } else {
    log("\nMUSIC OK ✓ musica tolta di default, migrazione ok, toggle ancora funzionante");
    process.exitCode = 0;
  }
} catch (e) {
  console.error("MUSIC ERRORE:", String(e).slice(0, 400));
  process.exitCode = 1;
} finally {
  await browser.close();
}
