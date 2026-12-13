# Character and arena visual polish — 2026-12-13

## Intervento
- Bilanciata la luce ambiente per conservare dettaglio nelle ombre.
- Rafforzata leggermente la luce chiave calda per dare più volume a volti e divise.
- Aggiunte due luci direzionali senza ombre: rim fredda per separare le giocatrici dallo sfondo e rimbalzo caldo sul campo.
- Ridotta la rugosità predefinita dei materiali delle bambole da 0.85 a 0.78; i capelli mantengono la rugosità specifica già impostata.
- Nessun asset o dipendenza aggiuntiva; nessuna nuova ombra dinamica, per contenere il costo GPU su smartphone.

## Verifiche richieste
- TypeScript, test, build e smoke test browser desktop/mobile via CI.
- Revisione visiva degli screenshot: controllare soprattutto incarnati, occhi, divise e leggibilità delle silhouette.
- Test su dispositivo fisico ancora da eseguire.

## Secondo passaggio — occhi e volti
- Aggiunto un anello limbare sottile attorno all'iride, per migliorare la leggibilità degli occhi a distanza.
- Aumentata leggermente la risoluzione geometrica dell'iride e della pupilla.
- Riutilizzati i materiali condivisi della cache del personaggio per iride e pupilla, evitando materiali duplicati per ogni occhio.
- Intervento geometrico leggero: nessuna texture, shader o dipendenza aggiuntiva.

## Stato verifiche del secondo passaggio
- Commit: `2b637d915199e68662e69365967408c37453ca56`.
- CI avviata sul commit; esito da registrare dopo il completamento.
- Screenshot automatici da controllare; nessuna verifica su dispositivo fisico ancora eseguita.

## Terzo passaggio — anatomia del corpo (13/12/2026)

L'obiettivo di questa iterazione è intervenire sulla silhouette completa, non soltanto sul volto.

- Aumentata la risoluzione radiale del busto per una superficie più continua.
- Resa più discreta e integrata la modellazione del petto sotto la maglia, evitando due volumi sferici troppo evidenti.
- Sostituiti i segmenti cilindrici/capsulari principali di braccia e gambe con profili rastremati: maggiore volume presso spalle, cosce e polpacci e riduzione graduale verso gomiti, ginocchia e polsi.
- Aggiunte quattro dita separate per mano, mantenute nello stesso gruppo di animazione per non aumentare la complessità del rig.
- Nessuna nuova dipendenza o texture; geometrie procedurali a basso costo.

### Verifiche
- Commit anatomia: `73802374992b5006dbcaecb9e4a72c5e4a85822d`.
- Commit mani: `51ea5d7512e84caaede7de1a12ac690b6ccd086b`.
- CI avviata su entrambi i commit; registrare come riferimento l'esito del commit più recente.
- Necessaria revisione visiva degli screenshot desktop/mobile per controllare raccordi a spalle, gomiti, ginocchia, mani e scarpe.
- Nessun test su telefono fisico ancora eseguito.

## Quarto passaggio — dettaglio delle chiome (13/12/2026)

- Aggiunte cinque sottili ciocche curve in rilievo sulla calotta per dare direzione e profondità alla chioma, con una variazione cromatica molto contenuta rispetto al colore base.
- Il dettaglio è escluso dallo stile afro, per non alterarne la texture caratteristica.
- Le curve usano geometrie leggere e materiale condiviso tramite cache; non sono state introdotte texture o dipendenze.
- Da verificare visivamente con viste frontale/laterale/posteriore e durante il movimento della testa.

## Quinto passaggio — lifecycle dell'anteprima 3D

- `DollPreview` ora usa `disposeDoll` quando sostituisce o smonta il personaggio.
- La pulizia libera geometrie e risorse locali (incluso l'eventuale volto fotografico) senza distruggere materiali condivisi dalla cache.
- Questo evita accumulo di risorse WebGL durante la personalizzazione ripetuta dell'avatar.
- Verifica automatica richiesta: typecheck, test e build; controllo visivo della preview ancora da effettuare.


## Aggiornamento lifecycle anteprima — 13/12/2026

- La chiusura dell'anteprima ora rimuove e smonta il rig con `disposeDoll`, che libera le geometrie della bambola e le risorse non condivise.
- Le risorse locali del pavimento (geometria e materiale) vengono liberate esplicitamente; evitata la seconda dispose generica di tutte le geometrie della scena.
- Svuotate le render list del renderer prima del dispose.
- Verifica automatica richiesta: typecheck, test, build e smoke browser. Non equivale a prova su smartphone fisico.


## Personaggio B+C — iterazione successiva

Branch `feat/character-bc-reference` (da main dopo l'integrazione delle PR #1–#7):
- volto: ponte nasale, punta, guance, dettagli orecchie, palpebre e sopracciglia curve;
- labbro inferiore e miglior raccordo delle espressioni;
- cuciture/piping della divisa;
- highlight continuo sulle code animate;
- mantenute geometrie procedurali e materiali condivisi per budget mobile.

Verifiche da attendere: typecheck, unit/motion tests, build produzione, browser smoke 2v2 e screenshot. Il test su viewport mobile emulato non sostituisce la prova su telefono fisico.


### Second pass di rifinitura del campione
- Cranio con mandibola più stretta e fronte leggermente rastremata, deformando la geometria sferica e conservando le UV per il foto-volto.
- Geometria radiale degli arti aumentata da 18 a 24 segmenti per una silhouette più continua.
- Palpebra inferiore sottile e curva, in aggiunta alla palpebra superiore.
- Piping del colletto e bordino manica per una divisa più rifinita.
- Le geometrie aggiuntive sono create nel rig del personaggio e liberate da `disposeDoll`.


### Verifica visiva automatizzata del personaggio
Lo script Playwright `volleydoll/scripts/e2e-screenshots.mjs` acquisisce ora il personaggio direttamente dal Camerino in tre angolazioni (frontale, tre-quarti e retro) prima del test partita 2v2. Verifica anche che il canvas di anteprima sia visibile e abbia dimensioni plausibili. Questi screenshot sono la base per il controllo visivo della reference; non sostituiscono il test sul dispositivo fisico.


## Revisione screenshot B+C — correzione anatomia del volto

La revisione visiva degli screenshot browser del commit `131d59f` ha evidenziato un difetto bloccante: occhi e sopracciglia risultavano parzialmente/in gran parte inglobati nella superficie del cranio e la preview ruotava automaticamente, rendendo casuale la vista di valutazione.

Correzioni applicate nel branch:
- spostati occhi, sopracciglia e ciglia oltre la superficie frontale del cranio, mantenendo proporzioni contenute;
- preview frontale stabile all'apertura; la rotazione resta disponibile con trascinamento, senza rotazione automatica che nasconde il volto durante gli screenshot;
- prossimo criterio di accettazione: screenshot frontale e tre-quarti devono mostrare chiaramente entrambi gli occhi, iridi, palpebre, sopracciglia, naso e bocca; poi confronto del volto con reference B+C.

Questa correzione è stata motivata da ispezione effettiva degli screenshot browser. Il personaggio campione resta in iterazione e non va ancora esteso a tutto il roster.


### Rifinitura occhi dopo la seconda ispezione screenshot

La prima correzione ha reso visibili gli occhi, ma lo screenshot ravvicinato mostrava un effetto troppo sporgente/da occhi a sfera. Ridotta leggermente la scala degli occhi, aumentato l'appiattimento in profondità e riportato il volume più vicino alla superficie del cranio; sopracciglia e ciglia sono state riposizionate di conseguenza. La nuova verifica browser deve confermare che gli occhi siano leggibili ma integrati nel volto.
