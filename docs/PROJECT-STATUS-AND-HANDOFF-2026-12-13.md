# VolleyDolls — stato progetto e passaggio di consegne
**Aggiornato:** 2026-12-13  
**Repository:** [Logg84/volley-doll-Gaia](https://github.com/Logg84/volley-doll-Gaia)

Questo documento è il punto di riferimento persistente per riprendere il lavoro in una nuova sessione o con un altro agente. Aggiornarlo a ogni intervento significativo: decisioni, stato PR, test, problemi aperti e prossime attività devono vivere nel repository, non solo nella memoria della chat.

## Obiettivo e priorità

1. Aumentare nettamente la qualità visiva di giocatrici, volti, capelli, divise e arena.
2. Rendere affidabile il gameplay: fisica, regole, IA, input, posizionamento e lifecycle.
3. Controllo tramite fotocamera smartphone e webcam PC.
4. Multiplayer online contro persone reali.
5. Conservare controlli touchscreen, tastiera e controller.

### Decisioni già concordate

- Prima versione camera **ibrida**: rileva movimenti reali semplici (spostamento laterale, postura, braccia alzate, eventualmente salto); il gioco completa le azioni sportive complesse con le proprie logiche e animazioni.
- Non dichiarare il multiplayer implementato: oggi il prototipo è giocabile contro IA.
- Mantenere attenzione alle prestazioni mobile; evitare effetti costosi senza misurarne l'impatto.
- L'utente ha una copia originale del progetto e autorizza modifiche ampie; non chiedere approvazione per ogni micro-passo.
- Non fare merge su `main` senza consenso esplicito.
- Distinguere sempre test automatici, browser emulato e test su dispositivo fisico.

## Struttura tecnica

- App in `volleydoll/`
- Next.js 16, React 19, TypeScript, Three.js, Zustand, MediaPipe.
- Test: `npm test`, `npm run typecheck`, `npm run build`.
- Smoke browser: `volleydoll/scripts/e2e-screenshots.mjs`; verifica partita 2v2, distanze tra compagne, desktop e viewport mobile emulato, errori JavaScript e screenshot.

## Interventi e pull request

Le PR sono draft e non sono state unite a `main`. Alcune sono in sequenza: verificare sempre base/head prima di proporre merge.

| PR | Branch | Contenuto | Stato noto al 13/12/2026 |
|---|---|---|---|
| [#1](https://github.com/Logg84/volley-doll-Gaia/pull/1) | `fix/stability-test-baseline` | Stabilità, fisica, cleanup risorse, test e CI | Draft; CI superata sul codice |
| [#2](https://github.com/Logg84/volley-doll-Gaia/pull/2) | `test/browser-visual-regression` | Smoke test Playwright e screenshot desktop/mobile | Draft; CI superata |
| [#3](https://github.com/Logg84/volley-doll-Gaia/pull/3) | `feat/arena-wood-floor` | Parquet procedurale, controlli E2E 2v2 e viewport mobile | Draft; CI superata |
| [#4](https://github.com/Logg84/volley-doll-Gaia/pull/4) | `feat/character-visual-polish` | Materiali bambole e illuminazione arena a più livelli | Draft; CI superata |
| [#5](https://github.com/Logg84/volley-doll-Gaia/pull/5) | `fix/camera-csp-safe-import` | Sostituito `new Function` con import dinamico nativo per evitare dipendenza da `unsafe-eval` CSP | Draft; CI superata |
| [#6](https://github.com/Logg84/volley-doll-Gaia/pull/6) | `fix/ai-serve-overshoot` | Normalizzazione del vettore di movimento IA in avvicinamento alla battuta e test dedicato | Draft; typecheck/test/build superati nelle run osservate; smoke browser ancora da confermare |

### CI e screenshot

- PR #3: [run browser e screenshot](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49106754902), [artifact](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49106754902/artifacts/16673546231).
- PR #4: [run CI](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49107336135), [artifact screenshot](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49107336135/artifacts/16673626986).
- PR #5: [run CI](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49107467316), [artifact screenshot](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49107467316/artifacts/16672774620).
- Gli artifact sono temporanei (scadenza prevista 27/12/2026); rigenerarli se scaduti.

## Problemi e verifiche ancora aperti

1. **Sovrapposizione apparente delle due giocatrici di casa:** i controlli E2E hanno trovato coordinate distinte (distanza iniziale circa 4,35 m per squadra) e nessuna sovrapposizione dopo 2,5 s. Possibile causa residua: prospettiva/camera, dimensioni o resa dei modelli. Non applicare correzioni arbitrarie senza riprodurre il problema visivamente.
2. **Fotocamera reale:** CI e smoke browser non verificano permessi reali, webcam, MediaPipe/WASM su HTTPS o comportamento su telefono fisico. Serve una prova reale.
3. **Motion control:** verificare pipeline MediaPipe e integrare progressivamente il controllo ibrido, con fallback touch/tastiera/controller.
4. **IA:** PR #6 corregge il vettore non normalizzato nella fase di avvicinamento alla battuta. Verificare che non esistano altri punti in cui l'IA passa distanze grezze a `setAIMove`.
5. **Gameplay:** aggiungere verifiche per 1v1, rally, collisioni, servizio, ricezione e transizioni tra set.
6. **Grafica:** controllare visivamente gli screenshot di PR #4; poi intervenire su modelli, volti, capelli, divise e animazioni. Non affermare di aver ispezionato visivamente screenshot se è stato verificato solo l'upload dell'artifact.
7. **Multiplayer:** solo dopo stabilità del gameplay base, progettare networking/autoritatività/sincronizzazione; non confondere architettura predisposta con funzionalità giocabile.

## Procedura per il prossimo agente

1. Leggere questo file, `README.md`, `docs/TECHNICAL-AUDIT-2026-12-13.md`, `docs/VISUAL-POLISH-2026-12-13.md` e `docs/CAMERA-CSP-COMPATIBILITY-2026-12-13.md`.
2. Controllare stato aggiornato di PR #1–#6 e relativi workflow: questa tabella è una fotografia al 13/12/2026, non uno stato live.
3. Proseguire dal branch corretto senza riscrivere il lavoro delle altre PR.
4. Per ogni modifica: test mirati, typecheck, test completi, build, smoke browser; aggiornare descrizione PR e questo documento con commit, esiti e link artifact.
5. Mantenere PR piccole e tematiche; non fare merge su `main` senza autorizzazione.
6. Fornire all'utente aggiornamenti sintetici e link a screenshot reali quando disponibili.

## Registro aggiornamenti

- **2026-12-13:** consolidati stato delle PR #1–#6, decisioni su camera ibrida, risultati CI, problemi aperti e piano di lavoro.

## Aggiornamento operativo — 13/12/2026, passaggio grafica personaggi

- Priorità corrente: personaggi prima (volti, capelli, divise, animazioni), poi completamento grafica arena e audit gameplay, camera ibrida e multiplayer.
- PR #4 aggiornata sul branch `feat/character-visual-polish`: aggiunto contorno limbare all'iride, maggiore dettaglio geometrico di iride/pupilla e riuso dei materiali condivisi.
- Commit del codice: `2b637d915199e68662e69365967408c37453ca56`.
- TypeScript, test automatici e build produzione superati sul commit; smoke browser desktop/mobile ancora in corso al momento dell'aggiornamento.
- Dettagli tecnici registrati in `docs/VISUAL-POLISH-2026-12-13.md`.
- Non è stata eseguita una verifica su dispositivo fisico; nessun merge su `main`.

## Aggiornamento — focus anatomia completa dei personaggi

L'utente ha chiarito che il problema visivo non riguarda soltanto il viso: i corpi devono apparire più umani e credibili. La priorità grafica è quindi la silhouette completa.

- PR #4 aggiornata: profilo del busto più liscio e dettagli del petto meno sferici, braccia/gambe con profili rastremati e dita separate nelle mani.
- Commit codice anatomia: `73802374992b5006dbcaecb9e4a72c5e4a85822d`.
- Commit codice mani: `51ea5d7512e84caaede7de1a12ac690b6ccd086b`.
- Dettagli tecnici: `docs/VISUAL-POLISH-2026-12-13.md` sul branch grafico.
- CI avviata per entrambi i commit; verificare la run più recente prima di considerare completato il passaggio.
- Prossimo lavoro grafico: raccordi anatomici (spalle/collo, gomiti, ginocchia), proporzioni testa-corpo e abbigliamento aderente al rig; poi animazioni. Evitare di fermarsi al solo volto.
- Richiesta esplicita: proseguire senza chiedere micro-approvazioni e registrare direttamente nel repository.


## Aggiornamento operativo — ripresa lavoro (13/12/2026, 13:35)

### Stato verificato live

- PR #4 `feat/character-visual-polish` aggiornata fino al commit `6963b707bb816e8d3f499938768649627f0a3496`.
- Ultima CI precedente alla modifica lifecycle: run [49109576561](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49109576561), conclusione `success` sul commit `c5da56a`.
- Dopo l'ultimo intervento sono partite nuove CI: [49110059973](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49110059973) (codice preview `b814b00`) e [49110065074](https://github.com/Logg84/volley-doll-Gaia/actions/runs/49110065074) (documentazione `6963b70`). Al momento dell'aggiornamento risultano `in_progress`; TypeScript e test unitari/motion sono PASS su entrambe, la build/browser è ancora in esecuzione.
- Corretto il teardown di `DollPreview`: la bambola viene smontata con `disposeDoll`; pavimento e render list locali vengono liberati esplicitamente; rimossa la dispose generica duplicata delle geometrie.
- Dettaglio registrato in `docs/VISUAL-POLISH-2026-12-13.md` sul branch grafico.

### Stato funzionale da non sovrastimare

- Camera: pipeline MediaPipe e MotionGestures esistenti, con controllo ibrido collegato agli input touch; PR #5 elimina `new Function` per la CSP. Nessuna prova fisica su smartphone né verifica di compatibilità su dispositivi reali ancora effettuata.
- Gameplay/IA: PR #6 normalizza il vettore d'avvicinamento al servizio; verificare ulteriori chiamate `setAIMove` e la partita completa, non solo il test mirato.
- Controller: supporto gamepad non ancora implementato.
- Multiplayer: assenti backend, account, matchmaking, stanze e sincronizzazione; serve progettazione e implementazione dedicata dopo la stabilizzazione del gameplay.
- Grafica: i miglioramenti procedurali attuali non equivalgono ancora al personaggio 3D di qualità finale approvato come reference B+C; occorrono ulteriori passaggi su silhouette, viso, capelli, divisa, rig e animazioni con verifica visiva degli screenshot.

### Prossimi passi tecnici

1. Attendere e verificare entrambe le CI `49110059973` e `49110065074`; se falliscono, leggere i log e correggere prima di proseguire.
2. Proseguire sul personaggio campione e acquisire/controllare screenshot aggiornati del nuovo commit, non riutilizzare artifact precedenti come prova visiva.
3. Audit gameplay: coprire 1v1/2v2, rally, collisioni, servizio, rotazioni, transizioni set e tutte le direzioni IA.
4. Integrare controller/gamepad mantenendo touch e tastiera.
5. Consolidare camera ibrida (permessi, errori, perdita tracking, calibrazione, pulizia stream e prestazioni).
6. Disegnare e implementare backend multiplayer autorevole con test di rete e riconnessione.
7. Solo a completamento delle verifiche browser, passare alle prove concordate sullo smartphone dell'utente.

Non fare merge automatici: le PR restano draft e `main` resta intatta senza consenso esplicito.


## Rettifica stato dopo merge — 13/12/2026

Questa sezione prevale sulle precedenti note storiche che descrivevano PR #1–#7 come draft e `main` non aggiornata.

- PR #1–#7 sono state tutte integrate in `main` tramite merge commit. La sequenza ha rispettato le dipendenze tra branch; le PR sono chiuse e `main` include stabilità, test browser, parquet, polish grafico, fix CSP fotocamera, fix IA e documentazione.
- CI sulle integrazioni principali su `main` risultano superate.
- PR #8 è aperta da `main` sul branch `feat/character-bc-reference`.
- Iterazione B+C comprende cranio/mandibola rimodellati mantenendo UV, dettagli di palpebre e sopracciglia, naso/guance/orecchie, piping uniforme, ciocche e riflessi capelli, più risoluzione geometrica degli arti.
- Lo script Playwright acquisisce il personaggio dal Camerino in tre angolazioni (frontale, tre-quarti, retro) e poi verifica la partita 2v2 e viewport mobile emulato.
- La CI deve essere valutata sul commit HEAD più recente della PR #8, dopo la modifica dello script E2E e la documentazione.
- Non è ancora disponibile una validazione visiva umana conclusiva degli screenshot e non è stata fatta prova su smartphone fisico. Il personaggio campione resta in lavorazione fino al confronto con la reference approvata.


### Camerino: isolamento della preview 3D
- La vetrina 3D del menu viene ora nascosta mentre si personalizza il personaggio: prima interferiva visivamente con il modello campione e rendeva gli screenshot del camerino poco leggibili.
- Il componente `MenuBackground` smonta il proprio rig con `disposeDoll` e libera separatamente le risorse locali del palco; anche la ricostruzione della bambola in seguito a modifiche configurazione usa il cleanup centralizzato.
- Lo screenshot E2E del Camerino ora mostra solo il personaggio che si sta valutando.

- Ingrandita moderatamente l'inquadratura della preview del Camerino (camera da 4,05 a 3,45 unità) per rendere il personaggio più leggibile e facilitare il controllo dei dettagli sullo schermo.


### Terza passata di silhouette atletica
- Il busto usa ora sezioni ellittiche con profondità differenziata tra bacino, vita, torace e spalle; non più una sezione circolare uniforme.
- Aumentata la risoluzione radiale degli arti e rimodellate le maniche con profili rastremati.
- Ridotti e appiattiti i volumi sferici di spalle e ginocchia per attenuare l'effetto articolazione a pallina.
- Scarpe sportive allungate con suola più ampia e piccoli lacci in rilievo.
- Questa passata mira a rendere la silhouette più atletica e continua; da verificare sugli screenshot aggiornati.

- Rifiniti i raccordi: ridotti i volumi sferici di spalle, gomiti, polsi, anche, ginocchia e caviglie; orli pantaloncini e fascia vita più sottili; pannelli dei pantaloncini rastremati per attenuare l'aspetto a segmenti.

- Aumentata moderatamente la scala della testa (circa +10%) per avvicinare il rapporto testa/corpo alla reference anime 3D; collo sostituito con profilo rastremato per raccordarlo meglio a cranio e busto.

- Ridotti ulteriormente i volumi sferici sulle spalle della maglia, appiattendoli e integrandoli meglio nella linea trapezio-deltoide per evitare l'effetto spallina/pallina.

- Aggiornato il kit predefinito della nuova giocatrice campione: maglia e shorts navy, numeri/dettagli bianchi, fascia capelli rosa, ginocchiere navy e scarpe chiare. Il preset si applica ai nuovi salvataggi/personaggi predefiniti; non sovrascrive i salvataggi già presenti dell'utente.

- Rifinito il volto anime: occhi leggermente più espressivi e sporgenti dal piano del viso, ponte nasale e guance ridotti per evitare volumi troppo caricaturali; mantenute espressioni e opzioni di personalizzazione.

- Sostituita la frangia composta da tre volumi sferici con tre ciocche curve scolpite in rilievo, per una linea capelli più fluida e meno a "casco".

- Uniformata la risposta dei materiali pelle a una finitura satinata più morbida (roughness 0,76), evitando l'aspetto troppo gessoso sotto le luci dell'arena.

- Rimosse le spalline sferiche aggiuntive e il deltoide sovradimensionato: il raccordo spalla-braccio è affidato alla geometria del busto e alla manica rastremata. Ridimensionati gli occhi per mantenerli espressivi ma non sporgenti in modo caricaturale.

- Rafforzata la silhouette atletica aumentando moderatamente spalle/torace e fianchi e stringendo la vita; fascia vita ridotta a un piping sottile. Allungata la coda alta e resa più naturale la posa di anteprima con gomiti leggermente piegati.


### Preview mirata per il volto e i capelli
- Nel Camerino, selezionando le schede **Viso** o **Capelli**, la camera della preview passa automaticamente a un'inquadratura ravvicinata della testa; Corpo e Outfit mantengono la vista completa.
- Il test browser acquisisce ora anche screenshot dedicati a volto e capelli, oltre alle tre viste del personaggio completo.
- La modifica rende possibile valutare separatamente proporzioni del volto, occhi, frangia e acconciature senza perdere la vista generale.


## Fotocamera — gestione interruzione traccia (13/12/2026)

Nel componente `MotionCam` la perdita di una traccia video attiva ora rilascia immediatamente tutti i tasti virtuali e il movimento, cancella la posa memorizzata e mostra un messaggio esplicito con possibilità di riavvio. Allo smontaggio vengono inoltre svuotati i timer dei gesti e cancellata la posa. Questo copre revoca permessi, sensore occupato da un'altra app e interruzioni del sistema operativo; la prova fisica su smartphone resta da fare.
