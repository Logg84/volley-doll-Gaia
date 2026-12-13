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
