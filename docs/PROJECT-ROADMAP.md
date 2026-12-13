# VolleyDolls – Roadmap

Si procede per fasi, una alla volta.
## FASE 1 – Audit tecnico

- Analisi completa del codice.
- Verifica delle funzionalità.
- Individuazione dei bug.
- Test del gameplay.
- Verifica compatibilità PC e smartphone.
- Valutazione delle prestazioni.

## FASE 2 – Miglioramento grafico

- Miglioramento dei modelli 3D dei giocatori.
- Miglioramento di volti, capelli e abbigliamento.
- Animazioni più realistiche.
- Miglioramento del campo e dell'ambiente.
- Illuminazione ed effetti visivi.
- Ottimizzazione per smartphone.

## FASE 3 – Correzione gameplay

- Verifica fisica della palla.
- Collisioni.
- Salti e schiacciate.
- Ricezioni e palleggi.
- Intelligenza artificiale.
- Regole e punteggi.
- Stabilità delle partite.

## FASE 4 – Motion Control tramite fotocamera

Questa è una delle caratteristiche principali del progetto.

Prima versione: sistema ibrido.

Il giocatore utilizza la fotocamera dello smartphone (e possibilmente la webcam su PC) per rilevare alcuni movimenti reali e trasferirli all'avatar.

Movimenti da valutare:

- Spostamenti laterali.
- Posizione del corpo.
- Movimento delle braccia.
- Salti, se tecnicamente rilevabili.

Le azioni più complesse, come ricezione, palleggio, muro e schiacciata, potranno essere completate dalle logiche e animazioni del gioco.

Mantenere sempre disponibile il sistema tradizionale di controllo:

- Touchscreen.
- Tastiera.
- Controller.

La soluzione iniziale dovrà essere leggera e compatibile con smartphone di fascia media.

Non sviluppare subito un sistema di motion capture completo: potrà essere evoluto successivamente.

## FASE 5 – Multiplayer online

Realizzare:

- Account utenti.
- Partite online contro giocatori reali.
- Modalità 1 contro 1.
- Modalità 2 contro 2.
- Stanze private.
- Matchmaking.
- Classifiche.
- Statistiche.
- Salvataggi centralizzati.
- Sincronizzazione dei progressi tra PC e smartphone.

Valutare un'architettura server autorevole per garantire coerenza delle partite e limitare le possibilità di cheating.

## Regole di lavoro

- Non cancellare funzionalità esistenti senza autorizzazione.
- Non stravolgere il motore di gioco prima dell'audit.
- Procedere per fasi.
- Utilizzare Git e commit descrittivi.
- Documentare le modifiche.
- Separare le funzionalità verificate da quelle ancora sperimentali.
- Non implementare tutte le fasi contemporaneamente.

