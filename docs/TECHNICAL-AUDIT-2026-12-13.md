# VolleyDolls – audit tecnico iniziale

Data: 13 dicembre 2026  
Branch di lavoro: `fix/stability-test-baseline`

## Correzioni applicate

- Gli input vengono azzerati quando la finestra perde il focus; il teardown dei controlli touch rilascia joystick e pulsanti rimasti attivi.
- La modalità camera rilascia gli input quando la pagina perde focus o passa in background.
- Il punto dentro/fuori della palla viene valutato sulla posizione interpolata al momento dell'impatto col pavimento, non sulla posizione finale del frame.
- Aggiunti test per impatto a terra, attraversamento della rete e collisione con la rete.
- Corretto il cambio campo tra set consecutivi; resta distinto dal cambio campo a metà tie-break.
- Il motore cancella i callback ritardati quando viene smontato.
- La pulizia Three.js libera le risorse dell'arena e i materiali/texture non condivisi delle bambole, mantenendo intatte le cache condivise.
- Un caricamento foto-volto completato dopo lo smontaggio della bambola viene ignorato.
- Il riferimento globale di debug del motore viene rimosso al teardown.
- Aggiunti comandi npm per test/typecheck e workflow GitHub Actions.

## Verifiche automatiche

La workflow `VolleyDolls CI` esegue:

1. `npm ci`
2. `npm run typecheck`
3. `npm test` (regole/fisica, motion e mocap)
4. `npm run build`

L'esito va verificato sul commit più recente del branch prima del merge.

## Verifiche manuali ancora necessarie

- Partita completa 1v1 e 2v2, inclusi cambio campo tra set e tie-break.
- Battuta, ricezione, palleggio, schiacciata, rete e palle vicine alle righe.
- Smartphone Android: permessi camera, perdita/ripresa focus, rotazione schermo e prestazioni.
- PC: tastiera, controller e webcam, se supportata.
- Uscita dalla partita durante un punto/set e verifica che non partano callback tardivi.

## Rischi da tenere sotto osservazione

- MediaPipe viene caricato dinamicamente da CDN. Il caricamento usa un import runtime costruito con `new Function`: va verificato su hosting con Content Security Policy restrittive.
- I test automatici non sostituiscono il test visuale e una partita reale su dispositivo.
- Il multiplayer online non è presente in questa versione e resta una fase separata.

## Regola di integrazione

Non integrare su `main` finché non è stato fatto almeno un controllo manuale del gameplay su browser e smartphone. Le correzioni di questo branch sono isolate e verificabili tramite la Pull Request collegata.
