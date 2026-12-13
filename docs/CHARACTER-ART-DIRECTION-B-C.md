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
