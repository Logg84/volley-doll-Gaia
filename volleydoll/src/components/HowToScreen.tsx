"use client";
// ============ Come si gioca ============
import { useGame } from "@/store";

export default function HowToScreen() {
  const go = useGame((s) => s.go);
  return (
    <div className="screen-scroll">
      <h2 className="section">Come si gioca</h2>
      <div className="howto-grid">
        <div className="howto-card">
          <h3>🎮 Movimento</h3>
          <p>
            <span className="kbd">W</span> <span className="kbd">A</span> <span className="kbd">S</span>{" "}
            <span className="kbd">D</span> o le frecce per muoverti sul campo, con inerzia e fisica
            reale. La camera ti segue in terza persona. Su telefono usa il joystick virtuale a
            sinistra.
          </p>
        </div>
        <div className="howto-card">
          <h3>🤾 Le mosse</h3>
          <p>
            <span className="kbd">J</span> <b>Bagher</b>: ricevi e passa le palle basse.
            <br />
            <span className="kbd">K</span> <b>Palleggio</b>: alzata precisa per la schiacciata (palle
            alte).
            <br />
            <span className="kbd">L</span> <b>Schiacciata</b>: attacco potente — premi vicino alla
            palla alta e la bambola salta da sola.
            <br />
            <span className="kbd">⇧ Shift</span> <b>Scivolata</b>: tuffo per raggiungere le palle
            lontane e basse.
            <br />
            <span className="kbd">Spazio</span> <b>Salto</b> libero.
          </p>
        </div>
        <div className="howto-card">
          <h3>🎯 Mira dei colpi</h3>
          <p>
            Tieni premuta una direzione mentre colpisci: <b>avanti</b> = mandi la palla oltre la
            rete, <b>indietro</b> = alzata/pallonetto corto, <b>sinistra/destra</b> = angolo del
            colpo. Nella schiacciata, avanti = pallonetto corto.
          </p>
        </div>
        <div className="howto-card">
          <h3>🏓 Battuta</h3>
          <p>
            Quando servi, mettiti dietro la linea di fondo e <b>tieni premuto</b>{" "}
            <span className="kbd">L</span> o <span className="kbd">Spazio</span> per caricare la
            potenza, poi rilascia. Punta con le direzioni: lungo, corto, angolato. Attenzione a non
            sforare la carica massima!
          </p>
        </div>
        <div className="howto-card">
          <h3>📖 Regole</h3>
          <p>
            Regolamento FIVB: rally point, set a 25 punti con vantaggio di 2, best of 5 (chi vince 3
            set conquista la partita), tie-break a 15, cambio campo a ogni set e a 8 punti nel
            tie-break. Massimo 3 tocchi per squadra e niente doppio tocco (nel 2vs2). Servizio
            alternato a ogni cambio palla.
          </p>
        </div>
        <div className="howto-card">
          <h3>👭 La compagna</h3>
          <p>
            Nelle partite 2vs2 comandi una bambola e il computer muove la compagna: riceve, alza e
            schiaccia con te. Personalizzala nel Camerino. Se sei tu a ricevere, la palla è tua: la
            compagna non te la ruberà.
          </p>
        </div>
        <div className="howto-card">
          <h3>📺 Sul televisore col telefono</h3>
          <p>
            <b>Android</b>: usa la funzione di sistema “Trasmetti schermo” / Smart View /
            Proiezione wireless e seleziona la TV o Chromecast/Google TV. Se il menu Chrome offre
            “Trasmetti”, scegli la duplicazione dell’intero schermo, non la sola scheda.
            <br />
            <b>iPhone</b>: con Apple TV o TV compatibile AirPlay, apri il Centro di Controllo e
            scegli <b>Duplica schermo</b>.
            <br />
            <b>Importante per la modalità CAM</b>: il mirroring deve duplicare l’intero telefono,
            non soltanto la scheda del browser. Lascia VolleyDolls in primo piano e non bloccare
            lo schermo: alcuni telefoni/TV possono sospendere la fotocamera o limitarne il flusso
            durante la trasmissione. La compatibilità simultanea fotocamera + TV va verificata
            sul dispositivo reale.
            <br />
            Se la TV dispone di un browser, puoi anche aprire direttamente il gioco sul
            televisore; in quel caso fotocamera e controlli dipendono dalla TV e non dal telefono.
            <br />
            In partita premi <span className="kbd">[ ]</span> per richiedere lo schermo intero
            (quando supportato) e ruota il telefono in orizzontale. Questo comando non avvia da
            solo il mirroring: la duplicazione si attiva dalle impostazioni del telefono.
          </p>
        </div>
        <div className="howto-card">
          <h3>📷 La tua faccia e lo specchio</h3>
          <p>
            <b>La tua faccia</b>: apri “📷 La tua faccia” dal menu, concedi la fotocamera, metti il
            viso nell’ovale e scatta. Da quel momento la tua giocatrice porta il tuo viso — in
            partita, nel camerino e nello specchio.
            <br />
            <b>🪞 Specchio magico</b>: appoggia il telefono (o punta la selfie cam) e allontanati
            con tutto il corpo in vista: la bambola copia in tempo reale braccia, gambe, busto e
            testa. Divertente anche davanti alla TV con gli amici.
          </p>
        </div>
        <div className="howto-card">
          <h3>🤾 Modalità Telecamera: gioca col corpo</h3>
          <p>
            In partita premi <span className="kbd">CAM</span>: la fotocamera del telefono ti
            inquadra e il <b>tuo corpo diventa il controller</b>, elaborato tutto in locale sul
            dispositivo (nessun dato inviato online). Appoggia il telefono a 2–3 metri, con tutto
            il corpo nell’inquadatura, guarda la TV trasmessa e:
            <br />
            <b>fai un passo</b> a fianco per sposterti · <b>avvicinati</b> alla telecamera per
            avanzare verso la rete, allontanati per arretrare · <b>braccia in alto aperte</b> =
            salto e carica della battuta (abbassale per servire) · <b>mani alte unite</b> =
            palleggio · <b>braccia basse unite</b> = bagher · <b>braccio che scende</b> =
            schiacciata · <b>scatto laterale basso</b> = tuffo.
            <br />
            Serve luce decente e un po’ di spazio libero; il corpo inquadra il tuo punto di riposo
            in 2 secondi (calibrazione) e puoi ricalibrare con ↺ in qualsiasi momento.
          </p>
        </div>
      </div>
      <button className="btn" onClick={() => go("home")}>
        ← Torna al menu
      </button>
    </div>
  );
}
