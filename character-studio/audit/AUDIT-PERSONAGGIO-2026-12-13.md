# Audit del personaggio campione – 13/12/2026

## Esito
La PR16 non è una base utilizzabile: va sostituito il metodo di modellazione, non rifinito il generatore.

## Misure sulla PR16 (`f1140d1`)
Rigenerata con `bpy` 5.3.1, motore di render cambiato in Cycles per l'esecuzione senza GPU (la CI usa Blender 4.2 / EEVEE).

| Voce | Rilevato | Richiesto |
|---|---|---|
| Triangoli | 68.728 | 25.000–45.000 |
| Oggetti mesh | 34 | mesh coerente |
| Materiali | 10 | pochi (1–3) |
| Ossa | 13 (senza mani, piedi, clavicole) | rig umanoide completo |
| Animazioni | 0 | animazioni base |

![Render PR16](pr16-render.jpg)

Difetti visibili: anatomia da primitive, giunzioni a sfera, divisa a gusci con buchi sui fianchi, capelli a capsule, mani senza dita, occhi sporgenti, fisico che non legge come atleta donna.

`validate_hero.py` controlla solo struttura e presenza dei file: passa anche con questo risultato.

## Riferimento visivo
L'immagine del concept B+C **non è presente** nella repository: nessuna immagine nell'albero dei branch esaminati. `docs/CHARACTER-ART-DIRECTION-B-C.md` la cita come condivisa in chat; restano solo descrizioni testuali. Senza il file non si può verificare la fedeltà: **blocco per la modellazione definitiva**.

## Sistema Three.js attuale
- `volleydoll/src/game/doll.ts`: `buildDoll()` costruisce un `DollRig` a gruppi (root, torso, testa, braccia e gambe a due segmenti).
- `DollAnimator` ruota quei gruppi con pose procedurali; azioni: bagher, palleggio, schiacciata, battuta, scivolata, celebrate, delusa.
- Usato da `engine.ts`, `DollPreview.tsx`, `MirrorScreen.tsx`, `MenuBackground.tsx`.
- Non esiste alcun caricamento GLB/GLTF.
- Integrazione futura: servirà un adattatore (`GLTFLoader` + `AnimationMixer` o mappatura sulle ossa) che conservi `metrics` (altezza, portata), da cui dipende il gameplay, e il foto-volto (`headMesh`, `faceParts`).

## Branch e PR sul personaggio
- PR8 `feat/character-bc-reference`: polish procedurale, aperta.
- PR14 `feat/character-studio-pipeline-main`: specifiche e pipeline, aperta.
- PR16 `feat/approved-hero-blender-generator`: blockout, aperta, da non integrare.

## Metodo proposto (non ancora provato)
1. **Consigliato:** base anatomica MPFB2 (add-on GPLv3, asset CC0) con proporzioni e volto adattati al concept; capelli e divisa modellati a parte; rig umanoide con dita.
2. Base mesh CC0 (es. Human Base Meshes di Blender Studio), rig e pesi da costruire.
3. Scultura manuale di un artista in Blender, con script solo per export e controlli.

Il clone di MPFB2 è stato esaminato; l'esecuzione dell'add-on è stata bloccata dai permessi della sessione, quindi qualità, numero di triangoli e rig **non sono verificati**.
