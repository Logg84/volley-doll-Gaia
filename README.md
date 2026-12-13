# VolleyDolls

Videogioco di pallavolo 3D con bambole, per PC e smartphone. Obiettivo: evolverlo in un gioco online con controllo dei movimenti tramite fotocamera. Piano di lavoro in [docs/PROJECT-ROADMAP.md](docs/PROJECT-ROADMAP.md).

## Tecnologie
- Next.js 16.5.1 (App Router, export statico), React 19, TypeScript
- Three.js (grafica 3D), Zustand (stato)
- MediaPipe (posa e volto), caricato a runtime da CDN: richiede connessione
- Salvataggi in `localStorage`; nessun backend

## Struttura
| Percorso | Contenuto |
|---|---|
| `volleydoll/src/app/` | Pagine e stili |
| `volleydoll/src/components/` | Schermate e interfaccia |
| `volleydoll/src/game/` | Motore: partita, fisica, regole, IA, grafica, audio, motion |
| `volleydoll/public/` | Asset statici |
| `volleydoll/scripts/` | Test logici |
| `scripti-verifica/` | Script Playwright/pixel di sviluppo e sorgenti musica |
| `LEGGIMI.md` | Note originali del progetto |

## Installazione e avvio
Verificato con Node 22.
```bash
cd volleydoll
npm ci
npm run dev                      # http://localhost:3000
NEXT_EXPORT=1 npm run build      # build statico in out/
```
Test:
```bash
for f in scripts/test-*.ts; do npx tsx $f; done
```

## Stato dello sviluppo (13/12/2026)
Prototipo giocabile contro l'IA. Importato senza modifiche al codice.

### Verificate
- Installazione, type-check e build statico
- Test logici: regole e fisica, campionato, pubblico, motion e mocap (dati simulati)
- Home, avvio di una partita singola e rendering 3D in Chromium desktop, senza errori in console

### Presenti nel codice, non ancora verificati su dispositivi fisici
- Partita completa e campionato giocati dall'inizio alla fine
- Comandi tastiera, touch e gamepad standard (test automatici inclusi)
- Camerino, "La tua faccia", "Specchio magico"
- Motion control con fotocamera reale: gestione perdita traccia e rilascio input migliorati; test su webcam/smartphone fisici ancora da fare
- Uso su smartphone reale, prestazioni e controller fisico
- Guida TV (Chromecast/AirPlay)
- Audio e musica (spenta di default)
- Script in `scripti-verifica/` (non eseguiti)

### Assenti
- Supporto controller/gamepad standard browser (stick, D-pad e azioni): implementato e coperto da test automatici; controller fisico non ancora provato
- Multiplayer online, account e matchmaking: non implementati; architettura Worker + Durable Objects documentata in `docs/MULTIPLAYER-ARCHITECTURE.md`

## Note per l'audit
- `scripti-verifica/bgm/compose_bgm.py` contiene percorsi assoluti dell'ambiente originale (`/home/z/...`).
- `vd-live.mjs` e `vd-live2.mjs` puntano a un sito esterno di anteprima.
- Nella schermata iniziale di partita le due giocatrici di casa risultano sovrapposte: da controllare.
