# Multiplayer online — architettura e piano di implementazione

Data: 13/12/2026

## Obiettivo

Aggiungere partite 1v1 e 2v2 tra persone reali, senza rendere il client autorevole. Il gioco locale contro IA deve continuare a funzionare offline e il multiplayer deve essere un livello separato che riusa rendering, rig, HUD e controlli esistenti.

## Architettura proposta

- **Client**: applicazione Next.js esportata staticamente, Three.js e controlli locali. In rete invia solo input normalizzati e riceve snapshot/eventi.
- **Realtime gateway**: Cloudflare Worker con WebSocket.
- **Stanza autorevole**: un Durable Object per partita; serializza gli input, avanza il match a tick fissi e decide collisioni, tocchi, punteggio, rotazioni e fine set.
- **Matchmaking**: prima versione con codice stanza/invito e join rapido; coda pubblica solo dopo che il protocollo stanza è stabile.
- **Identità**: ospite temporaneo nella prima versione; nessun account obbligatorio. Il server assegna un player ID casuale e un token di riconnessione. Non usare dati personali nel protocollo.
- **Persistenza**: stato volatile nella stanza durante il match; persistenza minima Durable Object per riconnessione e recupero breve. Risultati/classifiche permanenti sono fase successiva.

La scelta Cloudflare Worker + Durable Objects è coerente con la distribuzione statica prevista dal repository e fornisce ordinamento per stanza senza introdurre un server Node sempre acceso.

## Protocollo v1

Tutti i messaggi JSON includono `v: 1`, `type` e un identificatore monotono quando applicabile.

Client → server:
- `create_room`: modalità, formato 1v1/2v2, configurazione match consentita.
- `join_room`: codice stanza e token opzionale di riconnessione.
- `ready`: conferma caricamento e disponibilità.
- `input`: sequenza, tick client, movimento X/Z normalizzato e pulsanti attivi (whitelist).
- `ping`: timestamp client per RTT.
- `leave`: uscita esplicita.

Server → client:
- `room`: codice, slot assegnato, stato giocatori e configurazione concordata.
- `start`: seed, tick iniziale e snapshot iniziale.
- `snapshot`: tick server, stato compatto di palla/giocatori/punteggio/azioni.
- `event`: evento discreto con ID (tocco, rete, punto, cambio campo, set).
- `pong`: RTT.
- `error`: codice stabile e messaggio sicuro.
- `resume`: esito della riconnessione e snapshot autorevole.

## Regole di autorità e sincronizzazione

1. Il server è l'unica autorità per fisica, tocchi, falli, punti, rotazioni e risultato.
2. Il client invia intenzioni di movimento/azioni, mai coordinate finali o punteggi.
3. Il server valida range, frequenza, sequenza, stato partita e cooldown; scarta input duplicati, obsoleti o impossibili.
4. Tick server a 30 Hz; snapshot iniziali a 15 Hz, da misurare e ottimizzare. Il client interpola gli snapshot e può prevedere solo il movimento locale in modo temporaneo.
5. Seed RNG deciso dal server; niente `Math.random()` client-side per eventi che influenzano il risultato.
6. Il server assegna un ID univoco a ogni evento; il client deduplica eventi e non applica due volte un punto.
7. Disconnessione: slot riservato per 20 secondi; riconnessione con token; in assenza del giocatore pausa breve e poi abbandono/forfeit secondo regola esplicita.
8. Version handshake obbligatorio: client e server incompatibili non entrano nella stessa stanza.

## Sicurezza e abuso

- Token di stanza e riconnessione generati lato server con entropia crittografica.
- Limite dimensione messaggi e rate limit per connessione.
- Validazione stretta degli input e whitelist dei pulsanti.
- Mai accettare dal client velocità, posizioni, collisioni, esito di un rally o punteggio.
- Scadenza stanze vuote e cleanup dei socket.
- Non registrare IP o payload di gioco oltre il necessario per diagnosi.

## Piano di rilascio

### M1 — fondazione rete
- Worker + Durable Object, schema protocollo versionato, test unitari del room lifecycle.
- Creazione stanza privata, join, ready, disconnessione e riconnessione.
- Test con due client browser locali.

### M2 — simulazione autorevole
- Estrarre la simulazione deterministica dal GameEngine UI.
- Tick fisso, seed RNG, input buffer e snapshot.
- Test replay: stessi input + stesso seed = stessi eventi e risultato.
- Test 1v1 prima del 2v2.

### M3 — integrazione client
- Trasporto WebSocket isolato, stato connessione, lobby e codice stanza.
- Snapshot interpolation e gestione latenza/perdita connessione.
- Test browser end-to-end con due contesti separati.

### M4 — 2v2 e matchmaking
- Slot squadra, compagni umani, sostituzione IA solo come opzione dichiarata.
- Coda matchmaking, filtri regione/latency e inviti.
- Test carico e riconnessione simultanea.

### M5 — beta pubblica
- Metriche aggregate di RTT, tick drift, disconnessioni e crash.
- Moderazione minima, report/ban e policy privacy prima di aprire stanze pubbliche.
- Classifiche/account solo se richiesti e dopo beta.

## Criteri di accettazione

- Due browser indipendenti vedono lo stesso punteggio e gli stessi eventi nello stesso ordine.
- Il client non può forzare punti, posizioni o velocità.
- Riconnessione entro la finestra ripristina lo stesso slot e lo snapshot corretto.
- Un messaggio malformato o flood non blocca la stanza.
- Partita locale contro IA continua a funzionare senza Worker/rete.
- CI copre protocollo, simulazione deterministica, lifecycle, reconnect e smoke test multi-client.

## Decisioni ancora da verificare prima del deploy

- Account Cloudflare e permessi per Workers/Durable Objects.
- Dominio/API origin e policy CORS/WebSocket.
- Costi e limiti del piano Cloudflare previsto.
- Regione iniziale e modalità di matchmaking.

Nessun backend multiplayer è ancora implementato: questo documento è la specifica di progetto, non una dichiarazione di funzionalità già disponibile.
