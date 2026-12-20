"use client";
// ============ Telefono: invia il gioco a una TV (pulsante TV + codice) ============
import { useEffect, useRef, useState } from "react";
import { cleanCode, peerIdFor, peerOptions, CODE_LEN, type TvScore } from "@/lib/tvLink";

const KEY = "vd-tv-code";

export default function TvCast({
  getCanvas,
  score,
  className,
}: {
  getCanvas: () => HTMLCanvasElement | null;
  score: TvScore | null;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [st, setSt] = useState<"idle" | "connecting" | "live" | "error">("idle");
  const peerRef = useRef<import("peerjs").Peer | null>(null);
  const connRef = useRef<import("peerjs").DataConnection | null>(null);
  const scoreRef = useRef(score);
  scoreRef.current = score;

  useEffect(() => {
    try { setCode(localStorage.getItem(KEY) ?? ""); } catch { /* ignora */ }
    return () => peerRef.current?.destroy();
  }, []);

  // punteggio verso la TV (a ogni variazione)
  useEffect(() => {
    if (st === "live" && connRef.current?.open && score) connRef.current.send(score);
  }, [score, st]);

  const stop = () => {
    peerRef.current?.destroy();
    peerRef.current = null;
    connRef.current = null;
    setSt("idle");
  };

  const start = async () => {
    const canvas = getCanvas();
    const c = cleanCode(code);
    if (!canvas || c.length !== CODE_LEN) return;
    try { localStorage.setItem(KEY, c); } catch { /* ignora */ }
    stop();
    setSt("connecting");
    const { Peer } = await import("peerjs");
    const p = new Peer(peerOptions());
    peerRef.current = p;
    const fail = () => { if (peerRef.current === p) setSt("error"); };
    p.on("error", fail);
    p.on("open", () => {
      const target = peerIdFor(c);
      const call = p.call(target, canvas.captureStream(30));
      const conn = p.connect(target);
      connRef.current = conn;
      conn.on("open", () => {
        setSt("live");
        setOpen(false);
        if (scoreRef.current) conn.send(scoreRef.current);
      });
      call.on("close", () => peerRef.current === p && setSt("idle"));
      call.on("error", fail);
      setTimeout(() => peerRef.current === p && setSt((s) => (s === "connecting" ? "error" : s)), 12000);
    });
  };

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
          <p>1. Sul browser della TV apri la pagina <b>{typeof location !== "undefined" ? location.host : ""}/tv</b><br />2. Inserisci qui il codice mostrato:</p>
          <input
            value={code}
            maxLength={CODE_LEN}
            autoCapitalize="characters"
            inputMode="text"
            onChange={(e) => setCode(cleanCode(e.target.value))}
            placeholder="ABCD"
          />
          <div className="tv-modal-row">
            <button onClick={start} disabled={cleanCode(code).length !== CODE_LEN || st === "connecting"}>
              {st === "connecting" ? "Collego…" : "Collega"}
            </button>
            {st === "live" && <button onClick={stop}>Scollega</button>}
            <button onClick={() => setOpen(false)}>Chiudi</button>
          </div>
          {st === "error" && <p className="tv-err">Collegamento non riuscito: controlla il codice e riprova.</p>}
        </div>
      )}
    </>
  );
}
