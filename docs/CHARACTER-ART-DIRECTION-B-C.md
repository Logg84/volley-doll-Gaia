# Character Art Direction — B + C

**Decisione approvata:** 13 dicembre 2026  
**Ambito:** tutti i personaggi giocabili di VolleyDolls  
**Branch di lavoro:** `feat/character-visual-polish`

## Direzione visiva

La direzione approvata combina:

- **B — Cartoon 3D evoluto:** resa 3D morbida, pulita e cinematografica; materiali curati e leggibili anche durante il gioco.
- **C — Anime 3D:** volti espressivi, occhi definiti ma non sproporzionati, capelli voluminosi con ciocche riconoscibili e silhouette personale.

Il risultato deve sembrare una pallavolista stilizzata di un videogioco moderno, non una bambola low-poly né un personaggio anime 2D.

## Priorità del modello

1. **Silhouette e anatomia:** proporzioni atletiche credibili; busto, bacino, spalle, braccia, cosce e polpacci raccordati. Gomiti e ginocchia devono restare leggibili durante le pose.
2. **Volto:** forma del cranio e mandibola definite, occhi espressivi con iride e riflessi, naso e bocca discreti, orecchie e collo integrati.
3. **Capelli:** massa principale più ciocche/ciuffi separati; volume e movimento leggibili, con oscillazione secondaria controllata.
4. **Divisa:** maglia e pantaloncini con vestibilità sportiva, cuciture/bordi e dettagli coerenti; ginocchiere, calzettoni e scarpe distinguibili.
5. **Animazione:** mantenere compatibilità con il rig attuale; le geometrie devono seguire correttamente spalla, gomito, anca, ginocchio e polso senza aperture evidenti.

## Caratteristiche da evitare

- Testa e occhi eccessivamente grandi in stile chibi.
- Torso, arti o mani costruiti visivamente come primitive separate.
- Spalle a sfera, gomiti/ginocchia troppo gonfi o giunzioni che sembrano incastri.
- Capelli come un unico casco uniforme.
- Materiali piatti, lucidi come plastica o con faccettature low-poly evidenti.
- Dettagli minuti che non si leggono dalla telecamera di gioco o che pesano inutilmente sul rendering mobile.

## Vincoli tecnici

- Conservare Three.js e il rig/animatore esistente finché non emerge un motivo concreto per sostituirli.
- Preferire geometrie procedurali e materiali condivisi/cachati; evitare nuove dipendenze e texture pesanti non necessarie.
- Ottimizzare per smartphone: contenere draw call, segmenti geometrici, trasparenze e ombre dinamiche.
- Mantenere controlli, hitbox, metriche di altezza/portata e animazioni compatibili con il gameplay.
- Ogni modifica significativa va verificata con typecheck, test, build e smoke test browser desktop/mobile.

## Piano di realizzazione

### Fase 1 — Primo personaggio campione
Ricostruire un personaggio completo come riferimento: silhouette atletica, raccordi anatomici, volto anime 3D, capelli volumetrici e divisa sportiva. Verificare vista frontale, laterale e posteriore oltre alle pose di gioco.

### Fase 2 — Validazione in partita
Controllare leggibilità e qualità dalla telecamera effettiva, durante corsa, salto, ricezione, muro e schiacciata. Correggere clipping, giunzioni e deformazioni.

### Fase 3 — Sistema riutilizzabile
Separare parametri di corpo, volto, capelli e divisa per creare personaggi diversi senza duplicare la geometria o perdere coerenza stilistica.

### Fase 4 — Rifinitura
Aggiungere dettagli secondari, materiali, espressioni e animazioni dei capelli solo dopo aver validato silhouette e prestazioni.

## Criterio di accettazione

Il personaggio campione è approvabile quando, osservato nella partita e non solo da vicino, comunica chiaramente: **atleta umana stilizzata, anatomia credibile, volto anime 3D, resa cartoon cinematografica**. Non basta un semplice ritocco di occhi o materiali: il corpo intero deve rispettare la direzione.

## Stato

- [x] Direzione B + C approvata dall'utente.
- [x] Prima passata anatomica procedurale e dita documentate nella PR #4.
- [ ] Raccordi e silhouette del personaggio campione.
- [ ] Capelli e divisa rifiniti.
- [ ] Validazione visiva in partita e su viewport mobile emulato.
- [ ] Estensione coerente agli altri personaggi.

L'immagine di riferimento condivisa in chat è un riferimento estetico, non un asset 3D pronto per l'integrazione. La ricostruzione deve essere realizzata con asset e geometrie effettivamente utilizzabili dal gioco.


## Prima iterazione personaggio campione — 13/12/2026

La prima iterazione B+C su `main` è stata estesa in un branch dedicato:
- volto con ponte nasale e punta distinti, guance raccordate, orecchie con conca interna, palpebra superiore curva e sopracciglia scolpite;
- labbro inferiore e dettagli della bocca coerenti con le espressioni configurabili;
- dettagli della divisa e cuciture laterali;
- riflesso longitudinale continuo sulle code animate per dare una forma di ciocca più credibile;
- mantenuti rig e animazioni esistenti, palette personalizzabile e costo geometrico contenuto.

Questa è una fase di modellazione procedurale, non ancora l'approvazione visiva finale. La verifica decisiva richiede screenshot aggiornati e confronto con la reference approvata. Non estendere il design all'intero roster finché il personaggio campione non supera il controllo visivo.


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


## Revisione strutturale successiva — 13/12/2026

La nuova passata interviene sulla continuità delle forme, non sull'aggiunta di dettagli:
- torace e maglia sono ora un unico volume profilato e interpolato; rimossi i due volumi sferici sovrapposti che producevano l'effetto di parti separate;
- profondità del busto interpolata senza cambi di sezione a gradino;
- mandibola, mento e zigomi sono integrati nella deformazione della mesh del cranio; rimossi i volumi sferici separati che generavano giunzioni visibili;
- mantenute UV e mesh cranica compatibili con la funzione foto-volto;
- preview frontale stabile e rotazione manuale tramite trascinamento.

Questa passata deve ancora essere validata con nuovi screenshot browser e controllo visivo frontale/tre-quarti/in partita. Non equivale all'approvazione finale B+C.
