# VolleyDolls — progetto completo

Gioco di volley 3D con bambole: Next.js 16 (export statico) + Three.js,
tutto client-side. Il tuo personaggio segue i movimenti ripresi dalla
fotocamera (MediaPipe Pose), la compagna gioca da sola (IA), e dal telefono
puoi trasmettere al TV via Chromecast/AirPlay.

## Struttura
- `volleydoll/` — l'applicazione
  - `src/app/` — pagine Next.js (App Router)
  - `src/components/` — schermate: Home, Editor bambole, Partita, Come Fare
    (guida TV), Specchio magico (posa), FaceCam, MotionCam
  - `src/game/` — motore: `engine.ts` (partita), `arena.ts` (campo, rete,
    cerchietti traiettoria), `ball.ts` (fisica), `ai.ts` (compagna IA),
    `doll.ts` (bambole animate), `motion.ts`/`mocap.ts` (fotocamera→pose),
    `rules.ts` (punteggio/falli), `audio.ts` (effetti sintetizzati)
  - `public/` — asset statici (`bgm.mp3`: musica di sottofondo, oggi SPENTA
    di default — riattivabile dal toggle in home)
  - `scripts/` — test logici interni (regole, campionato, mocap)
- `scripti-verifica/` — test automatici Playwright/Pixel usati durante lo
  sviluppo (`vd-*.mjs` + `vd-*.py`) e sorgenti della musica (`bgm/`)

## Come si avvia
```bash
cd volleydoll
npm install
npm run dev            # sviluppo su http://localhost:3000
# build statico (per pubblicare la cartella out/):
NEXT_EXPORT=1 npm run build
```
Musica: di default spenta; toggle "Musica" nella schermata home.
Salvataggi in localStorage del browser.
