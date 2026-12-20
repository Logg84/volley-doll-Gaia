"use client";
// ============ Telefono: invia il gioco a una TV ============
// Due modi: (1) app Android → cerca le TV LG in rete e le apre da sola sulla pagina /tv;
// (2) qualsiasi browser → si inserisce il codice mostrato dalla TV.
import { useEffect, useRef, useState } from "react";
import { cleanCode, newCode, peerIdFor, peerOptions, CODE_LEN, type TvScore } from "@/lib/tvLink";
import { TV_PAGE, discoverTvs, isNativeApp, onTvPrompt, openCastSettings, openOnTv, startLgScreenShare, type TvDevice } from "@/lib/tvNative";

const KEY = "vd-tv-code";
type St = "idle" | "searching" | "pairing" | "connecting" | "live" | "error";

export default function TvCast({
  getCanvas,
  score,
  className,
  onOpenChange,
}: {
  getCanvas: () => HTMLCanvasElement | null;
  score: TvScore | null;
  className?: string;
  /** la partita va in pausa mentre il pannello è aperto */
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [st, setSt] = useState<St>("idle");
  const [msg, setMsg] = useState("");
  const [devices, setDevices] = useState<TvDevice[] | null>(null);
  const [manualIp, setManualIp] = useState("");
  const native = useRef(false);
  const peerRef = useRef<import("peerjs").Peer | null>(null);
  const connRef = useRef<import("peerjs").DataConnection | null>(null);
  const scoreRef = useRef(score);
  scoreRef.current = score;

  useEffect(() => {
    native.current = isNativeApp();
    try { setCode(localStorage.getItem(KEY) ?? ""); } catch { /* ignora */ }
    return () => peerRef.current?.destroy();
  }, []);

  useEffect(() => {
    onOpenChange?.(open);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (st === "live" && connRef.current?.open && score) connRef.current.send(score);
  }, [score, st]);

  const stop = () => {
    peerRef.current?.destroy();
    peerRef.current = null;
    connRef.current = null;
    setSt("idle");
  };

  /** Invia video e punteggio alla pagina TV con quel codice; riprova finché la TV non è pronta. */
  const connect = async (c: string, waitMs: number) => {
    const canvas = getCanvas();
    if (!canvas || c.length !== CODE_LEN) return;
    stop();
    setSt("connecting");
    setMsg("");
    const { Peer } = await import("peerjs");
    const p = new Peer(peerOptions());
    peerRef.current = p;
    const mine = () => peerRef.current === p;
    const deadline = Date.now() + waitMs;
    const fail = () => { if (mine()) { setSt("error"); setMsg("Collegamento non riuscito: controlla il codice e riprova."); } };
    p.on("open", () => {
      const attempt = () => {
        if (!mine()) return;
        const target = peerIdFor(c);
        const conn = p.connect(target);
        let ok = false;
        conn.on("open", () => {
          ok = true;
          connRef.current = conn;
          p.call(target, canvas.captureStream(30)).on("close", () => mine() && setSt("idle"));
          setSt("live");
          setOpen(false);
          if (scoreRef.current) conn.send(scoreRef.current);
        });
        setTimeout(() => {
          if (ok || !mine()) return;
          conn.close();
          if (Date.now() < deadline) attempt();
          else fail();
        }, 3000);
      };
      attempt();
    });
    p.on("error", (e: { type?: string }) => {
      // TV non ancora pronta: l'errore è atteso, si continua a riprovare fino alla scadenza
      if (e.type === "peer-unavailable" && Date.now() < deadline) return;
      fail();
    });
  };

  const start = () => {
    const c = cleanCode(code);
    try { localStorage.setItem(KEY, c); } catch { /* ignora */ }
    void connect(c, 12000);
  };

  // ---- app: ricerca TV LG ----
  const search = async () => {
    setSt("searching");
    setMsg("");
    setDevices(null);
    try {
      const list = await discoverTvs();
      setDevices(list);
      setSt("idle");
      if (list.length === 0) setMsg("Nessuna TV LG trovata. Controlla che telefono e TV siano sulla stessa rete Wi-Fi, o inserisci l'indirizzo IP.");
    } catch (e) {
      setSt("error");
      setMsg(String((e as Error)?.message ?? e));
    }
  };

  const pick = async (ip: string) => {
    const c = newCode();
    setSt("pairing");
    setMsg("Sulla TV: se compare la richiesta di collegamento, conferma con OK.");
    const h = await onTvPrompt(() => setMsg("Conferma il collegamento sullo schermo della TV (tasto OK del telecomando)."));
    try {
      await openOnTv(ip, `${TV_PAGE}?c=${c}`);
      await connect(c, 40000);
    } catch (e) {
      setSt("error");
      setMsg(String((e as Error)?.message ?? e));
    } finally {
      void h.remove();
    }
  };

  // ---- app: mirroring dello schermo (Miracast): la TV non carica nulla ----
  const mirror = async (ip: string | null) => {
    setSt("pairing");
    setMsg("");
    try {
      if (ip) {
        const h = await onTvPrompt(() => setMsg("Conferma il collegamento sullo schermo della TV (tasto OK del telecomando)."));
        try {
          await startLgScreenShare(ip);
        } finally {
          void h.remove();
        }
      }
      await openCastSettings();
      setSt("idle");
      setMsg("Nell'elenco che si è aperto scegli la TV: lo schermo del telefono (e il gioco) verrà mostrato sulla TV. Poi torna qui.");
    } catch (e) {
      setSt("error");
      setMsg(String((e as Error)?.message ?? e));
    }
  };

  const busy = st === "searching" || st === "pairing" || st === "connecting";

  return (
    <>
      <button
        className={"btn-pause tv" + (st === "live" ? " on" : "") + (className ? " " + className : "")}
        onClick={() => setOpen((v) => !v)}
        title="Invia il gioco alla TV"
      >
        TV
      </button>
      {open && (
        <div className="tv-modal" onClick={(e) => e.stopPropagation()}>
          <b>Gioca sulla TV</b>
          {native.current && (
            <>
              <p>Mostra lo schermo del telefono sulla TV (mirroring):</p>
              <div className="tv-modal-row">
                <button onClick={search} disabled={busy}>{st === "searching" ? "Cerco…" : "Cerca TV LG"}</button>
                <button onClick={() => mirror(null)} disabled={busy}>Altre TV</button>
              </div>
              {devices?.map((d) => (
                <div className="tv-modal-row" key={d.ip}>
                  <button onClick={() => mirror(d.ip)} disabled={busy}>📺 {d.name}</button>
                  <button onClick={() => pick(d.ip)} disabled={busy} title="La TV apre la pagina del gioco">Pagina TV</button>
                </div>
              ))}
              {devices && devices.length === 0 && (
                <div className="tv-modal-row">
                  <input
                    style={{ fontSize: 16, letterSpacing: 0 }}
                    value={manualIp}
                    onChange={(e) => setManualIp(e.target.value.trim())}
                    placeholder="IP TV, es. 192.168.1.20"
                    inputMode="decimal"
                  />
                  <button onClick={() => mirror(manualIp)} disabled={busy || manualIp.length < 7}>Mirroring</button>
                </div>
              )}
              <p style={{ opacity: 0.6 }}>«Altre TV» apre direttamente il selettore di trasmissione di Android (Smart View / Trasmetti).</p>
            </>
          )}
          {!native.current && (
            <p>1. Sul browser della TV apri la pagina <b>{typeof location !== "undefined" ? location.host : ""}/tv</b><br />2. Inserisci qui il codice mostrato:</p>
          )}
          {!native.current && (<input
            value={code}
            maxLength={CODE_LEN}
            autoCapitalize="characters"
            inputMode="text"
            onChange={(e) => setCode(cleanCode(e.target.value))}
            placeholder="ABCD"
          />)}
          <div className="tv-modal-row">
            {!native.current && <button onClick={start} disabled={cleanCode(code).length !== CODE_LEN || busy}>
              {st === "connecting" ? "Collego…" : "Collega"}
            </button>}
            {st === "live" && <button onClick={stop}>Scollega</button>}
            <button onClick={() => setOpen(false)}>Chiudi</button>
          </div>
          {msg && <p className={st === "error" ? "tv-err" : ""}>{msg}</p>}
        </div>
      )}
    </>
  );
}
