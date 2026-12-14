# Campione v2 — stato al 13/12/2026 (candidato, NON approvato)

## File
- Generatore: `character-studio/blender/build_mpfb_candidate.py` (MPFB2 `0bf1118`, Blender 4.2.0)
- Modello: `volleydoll/public/models/hero-candidate.glb` (~2,3 MB, ~54k triangoli, 53 ossa, 1 mesh, 2 materiali)
- Render: `character-studio/previews/hero-v2/`
- Prova in gioco: aprire il gioco con `?hero=candidate`. Senza parametro resta il modello attuale.

## Rifatto
- Capelli: calotta sull'attaccatura reale, coda alta a ciocche, frangia laterale, ciocche al viso, elastico.
- Maglia e pantaloncini dalla superficie del corpo, profili azzurri e corallo, numero 7.
- Ginocchiere, calze, scarpe modellate sul piede (suola, tomaia, lacci).
- Viso: sopracciglia e ciglia senza buchi, labbra meno gonfie, occhi leggermente più grandi.
- `heroModel.ts`: retargeting nello spazio del modello, salti/piegamenti, statura uguale alla bambola.

## Verifiche
- Build del generatore con controlli (scala, orientamento, reimport GLB): OK.
- `npm run typecheck`, `npm test`, `npm run build`: OK.
- Caricamento in partita 2 contro 2: 4 richiesti, 4 caricati, 0 errori.
- 10 pose del `DollAnimator` renderizzate in Chromium (`pose-di-gioco.png`): nessuna rottura evidente.

## Problemi residui
- Nessun confronto diretto con la scheda concept: l'immagine non è nel repository.
- Tutte le atlete sono identiche (n. 7, blu navy): colori squadra e personalizzazione ignorati.
- Mani aperte e rigide in tutte le pose (dita e polsi non animati).
- Coda rigida: non segue la fisica `hairSway`.
- Volto più semplice di un anime 3D rifinito; nessuna espressione animata.
- Prestazioni su smartphone reale non misurate (~54k triangoli per atleta, senza LOD).
- Il modello in produzione è ancora il vecchio candidato della PR #19; con il nuovo `heroModel.ts` anche le sue pose cambiano (non verificato visivamente).

## v3 — roster (14/12/2026, candidato)
- GLB unico (~3,4 MB): corpo, calze, ginocchiere, numero e 8 acconciature; `heroRoster.ts` applica a ogni atleta acconciatura, pelle, capelli, colori divisa, numero e statura da `DollConfig`.
- Ombreggiatura toon (anime), occhi più grandi, colletto ripulito.
- Luna e Mila (divisa iniziale) mantengono i colori del campione (blu navy), anche se la squadra si chiama "Stelle Rosa".
- Non applicati: fantasie della maglia, fascia, polsini, forma del viso/occhi, proporzioni del corpo oltre la statura.
- Superati i punti "atlete tutte identiche" della sezione precedente. Restano: mani e coda rigide, nessuna misura su smartphone (più draw call per atleta, una per materiale).
- Render: `character-studio/previews/hero-v3/`. Scheda concept: non presente nel repository.
