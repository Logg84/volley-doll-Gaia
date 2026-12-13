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
