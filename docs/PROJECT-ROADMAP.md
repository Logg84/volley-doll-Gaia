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


## Stato verificato e prossime attività — 13/12/2026

Questa sezione distingue ciò che è stato provato da ciò che è soltanto presente nel codice.

### Completato o verificato

- [x] Prototipo locale giocabile contro IA.
- [x] Build statico, type-check e test automatici della baseline documentati nell'audit tecnico.
- [x] Preview mobile senza fotocamera pubblicata; l'utente ha confermato che il gioco funziona nella prova.
- [x] Controlli touch presenti nella preview: salto, schiacciata, palleggio, bagher e scivolata.
- [x] Prima base umanoide MPFB2 generata in CI con rig ed esportazione GLB; il modello non è ancora approvato visivamente e non va integrato.

### Da verificare prima di dichiarare stabile il prototipo

- [ ] Partita completa 1v1 e 2v2, dall'avvio al risultato finale.
- [ ] Battuta, ricezione, palleggio, schiacciata, rete e palle vicine alle righe.
- [ ] Punteggi, cambio campo tra set e tie-break.
- [ ] IA in entrambe le metà campo e dopo i cambi campo.
- [ ] Uscita dalla partita durante un rally e verifica dell'assenza di callback/input residui.
- [ ] Test su smartphone Android fisico: rotazione, perdita focus, prestazioni e surriscaldamento.
- [ ] Test su PC con tastiera, controller e webcam.
- [ ] Verificare il difetto segnalato nell'audit: possibile sovrapposizione delle due giocatrici di casa nella schermata iniziale della partita.

### Prossimo ordine di lavoro

1. Chiudere i controlli automatici e riprodurre/correggere i difetti di gameplay senza cambiare contemporaneamente la grafica dei personaggi.
2. Completare il playtest touch su dispositivo reale; la preview browser non sostituisce questa verifica.
3. Verificare il motion control ibrido su webcam e smartphone, mantenendo sempre i controlli tradizionali.
4. Riprendere la grafica ambientale (campo, palestra, luci ed effetti) con interventi isolati e misurando il costo su mobile.
5. Validare il personaggio campione B+C in render e in partita prima di estendere il sistema agli altri personaggi.
6. Avviare il multiplayer solo dopo aver stabilizzato simulazione, regole e input locali.

### Vincoli di rilascio

- La conferma dell'utente sulla preview mobile vale per quella build e non equivale a una verifica completa su dispositivi fisici.
- La generazione riuscita del GLB non equivale all'approvazione estetica o tecnica del personaggio.
- Non unire branch/PR divergenti né integrare asset sperimentali senza controllare diff, CI e compatibilità con il ramo principale.
