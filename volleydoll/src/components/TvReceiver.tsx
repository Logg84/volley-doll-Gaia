"use client";
// ============ Pagina TV: mostra il gioco inviato dal telefono ============
import { useEffect, useRef, useState } from "react";
import { newCode, cleanCode, CODE_LEN, peerIdFor, peerOptions, type TvScore } from "@/lib/tvLink";

export default function TvReceiver() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [code, setCode] = useState("");
  const [state, setState] = useState<"wait" | "live" | "error">("wait");
  const [score, setScore] = useState<TvScore | null>(null);

  useEffect(() => {
    let dead = false;
    let peer: import("peerjs").Peer | null = null;
    (async () => {
      const { Peer } = await import("peerjs");
      // codice imposto dall'app (?c=ABCD) oppure generato qui
      const forced = cleanCode(new URLSearchParams(location.search).get("c") ?? "");
      const open = (tries: number) => {
        const c = forced.length === CODE_LEN && tries === 0 ? forced : newCode();
        const p = new Peer(peerIdFor(c), peerOptions());
        peer = p;
        p.on("open", () => !dead && setCode(c));
        p.on("error", (e: { type?: string }) => {
          if (e.type === "unavailable-id" && tries < 8) open(tries + 1);
          else if (!dead) setState("error");
        });
        p.on("call", (call) => {
          call.answer();
          call.on("stream", (s) => {
            const v = videoRef.current;
            if (!v) return;
            v.srcObject = s;
            void v.play().catch(() => {});
            setState("live");
          });
          call.on("close", () => setState("wait"));
        });
        p.on("connection", (conn) => {
          conn.on("data", (d) => setScore(d as TvScore));
        });
      };
      open(0);
    })();
    return () => {
      dead = true;
      peer?.destroy();
    };
  }, []);

  const fs = () => document.documentElement.requestFullscreen?.().catch(() => {});

  return (
    <div className="tv-root" onClick={fs}>
      <video ref={videoRef} className="tv-video" autoPlay muted playsInline style={{ opacity: state === "live" ? 1 : 0 }} />
      {state === "live" && score && (
        <div className="tv-score">
          <span className="tv-team a">{score.a}{score.serve === "A" ? " ●" : ""}</span>
          <span className="tv-pts">{score.sa} – {score.sb}</span>
          <span className="tv-team b">{score.serve === "B" ? "● " : ""}{score.b}</span>
          <span className="tv-set">Set {score.set} · {score.seta}-{score.setb}</span>
        </div>
      )}
      {state === "live" && score?.banner && <div className="tv-banner">{score.banner}</div>}
      {state !== "live" && (
        <div className="tv-wait">
          <h1>VolleyDolls su TV</h1>
          {state === "error" ? (
            <p>Connessione non riuscita. Ricarica la pagina.</p>
          ) : code ? (
            <>
              <p>Sul telefono, in partita, tocca <b>TV</b> e inserisci il codice:</p>
              <div className="tv-code">{code}</div>
              <p className="tv-small">Telefono e TV possono essere anche su reti diverse.</p>
            </>
          ) : (
            <p>Preparazione…</p>
          )}
        </div>
      )}
    </div>
  );
}
