"use client";
// ============ Foto-volto: la tua faccia sulla giocatrice ============
// Selfie → rilevamento del viso (MediaPipe, se la rete lo consente) →
// ritaglio → salvato nel save → applicato in partita, camerino e specchio.
import { useCallback, useEffect, useRef, useState } from "react";
import { useGame } from "@/store";
import { Sound } from "@/game/audio";
import {
  openCamera, stopCamera, detectFace, getFaceDetector, cameraSupported,
  type FaceBox,
} from "@/game/vision";

type Phase = "init" | "ready" | "review" | "saved" | "error";

export default function FaceCamScreen() {
  const go = useGame((s) => s.go);
  const save = useGame((s) => s.save);
  const updateSave = useGame((s) => s.updateSave);

  const videoRef = useRef<HTMLVideoElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const boxRef = useRef<FaceBox | null>(null);
  const rafRef = useRef(0);
  const deadRef = useRef(false);

  const [phase, setPhase] = useState<Phase>("init");
  const [msg, setMsg] = useState("");
  const [visionOk, setVisionOk] = useState<boolean | null>(null);
  const [shot, setShot] = useState<{ dataUrl: string; auto: boolean } | null>(null);

  // ---- avvio / spegnimento fotocamera ----
  const startCam = useCallback(async () => {
    deadRef.current = false;
    setPhase("init");
    setMsg("");
    if (!cameraSupported()) {
      setPhase("error");
      setMsg("Questo browser non espone la fotocamera: serve una pagina HTTPS (o localhost).");
      return;
    }
    try {
      const stream = await openCamera("user");
      if (deadRef.current) {
        stopCamera(stream);
        return;
      }
      streamRef.current = stream;
      const v = videoRef.current;
      if (!v) {
        // elemento non ancora montato: prosegue comunque, il bind avviene al mount
        setPhase("ready");
        return;
      }
      v.srcObject = stream;
      await v.play().catch(() => {});
      setPhase("ready");
    } catch (e) {
      const name = (e as DOMException)?.name ?? "";
      setPhase("error");
      if (name === "NotAllowedError")
        setMsg("Permesso negato: consenti la fotocamera dalle impostazioni del sito (icona lucchetto) e riprova.");
      else if (name === "NotFoundError" || name === "OverconstrainedError")
        setMsg("Nessuna fotocamera trovata su questo dispositivo.");
      else setMsg("Fotocamera non disponibile al momento.");
    }
  }, []);

  // mount: modello del volto in parallelo (se non arriva, si continua in manuale) + fotocamera
  useEffect(() => {
    getFaceDetector().then(() => setVisionOk(true)).catch(() => setVisionOk(false));
    startCam();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // (re)binding dello stream dopo ogni cambio fase: il <video> può essere
  // rimontato da React e il srcObject va riattaccato
  useEffect(() => {
    const v = videoRef.current;
    if (v && streamRef.current && v.srcObject !== streamRef.current) {
      v.srcObject = streamRef.current;
      v.play().catch(() => {});
    }
  }, [phase]);

  useEffect(() => {
    return () => {
      deadRef.current = true;
      stopCamera(streamRef.current);
      streamRef.current = null;
      cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // ---- sovrimpressione: ovale guida + box del viso rilevato ----
  useEffect(() => {
    if (phase !== "ready") return;
    const det = setInterval(async () => {
      const v = videoRef.current;
      if (!v || visionOk === false) return;
      boxRef.current = await detectFace(v);
    }, 400);

    const tick = () => {
      const cv = overlayRef.current;
      const v = videoRef.current;
      if (cv && v && v.videoWidth > 0) {
        const W = (cv.width = cv.clientWidth);
        const H = (cv.height = cv.clientHeight);
        const g = cv.getContext("2d")!;
        g.clearRect(0, 0, W, H);
        // ovale guida (l'utente ci mette il viso)
        const cx = W / 2, cy = H * 0.42, rx = W * 0.155, ry = H * 0.3;
        g.save();
        g.strokeStyle = "rgba(255,255,255,0.75)";
        g.lineWidth = 2.5;
        g.setLineDash([10, 8]);
        g.beginPath();
        g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        g.stroke();
        g.restore();
        // box del viso (specchiato come l'anteprima)
        const b = boxRef.current;
        if (b) {
          const s = W / v.videoWidth;
          const bx = W - (b.x + b.w) * s; // mirror
          const by = b.y * (H / v.videoHeight);
          const bw = b.w * s, bh = b.h * (H / v.videoHeight);
          g.strokeStyle = "#45d9c5";
          g.lineWidth = 3;
          g.strokeRect(bx, by, bw, bh);
          g.fillStyle = "#45d9c5";
          g.font = "700 13px system-ui, sans-serif";
          g.fillText("viso rilevato ✓", bx + 4, by - 8);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafRef.current);
      clearInterval(det);
    };
  }, [phase, visionOk]);

  // ---- scatto ----
  const capture = () => {
    const v = videoRef.current;
    if (!v || v.readyState < 2) return;
    const vw = v.videoWidth, vh = v.videoHeight;
    let rx: number, ry: number, rs: number;
    let auto = false;
    const b = boxRef.current;
    if (b && b.w > 8) {
      auto = true;
      rs = Math.max(b.w * 1.55, b.h * 1.85); // volto + fronte + mento
      rx = b.x + b.w / 2 - rs / 2;
      ry = b.y + b.h / 2 + b.h * 0.1 - rs / 2;
    } else {
      rs = Math.min(vw, vh) * 0.6; // ritaglio sull'ovale guida
      rx = vw / 2 - rs / 2;
      ry = vh * 0.42 - rs / 2 + rs * 0.05;
    }
    rx = Math.max(0, Math.min(vw - rs, rx));
    ry = Math.max(0, Math.min(vh - rs, ry));
    const c = document.createElement("canvas");
    c.width = 192;
    c.height = 192;
    c.getContext("2d")!.drawImage(v, rx, ry, rs, rs, 0, 0, 192, 192);
    setShot({ dataUrl: c.toDataURL("image/jpeg", 0.86), auto });
    setPhase("review");
    Sound.play("ui");
  };

  const useShot = () => {
    if (!shot) return;
    updateSave({ userFace: shot.dataUrl });
    setPhase("saved");
    Sound.play("whistle");
  };

  const removeFace = () => {
    updateSave({ userFace: null });
    setShot(null);
    setPhase(streamRef.current ? "ready" : "init");
    if (!streamRef.current) startCam();
    Sound.play("ui");
  };

  return (
    <div className="screen-scroll">
      <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => go("home")}>
        ← Menu
      </button>
      <h2 className="section">📷 La tua faccia in campo</h2>

      <div className="panel facecam-card">
        {phase === "error" && (
          <div className="facecam-msg">
            <p>{msg}</p>
            <button className="btn" onClick={startCam}>↺ Riprova</button>
            {save.userFace && (
              <button className="btn ghost" onClick={removeFace}>Rimuovi il viso salvato</button>
            )}
          </div>
        )}

        {(phase === "init" || phase === "ready" || phase === "review") && (
          <div className="facecam-stage">
            <video ref={videoRef} playsInline muted autoPlay />
            {phase === "init" && <p className="facecam-init">Attivo la fotocamera…</p>}
            {phase === "ready" && <canvas ref={overlayRef} />}
            {phase === "review" && shot && <img src={shot.dataUrl} alt="Ritratto catturato" />}
          </div>
        )}

        {phase === "ready" && (
          <>
            <p className="muted" style={{ textAlign: "center", margin: "10px 0 4px" }}>
              Metti il viso nell'ovale, luce davanti (non controluce), guance scoperte.
            </p>
            <div className="facecam-actions">
              <button className="btn big" onClick={capture}>📷 Scatta</button>
              {save.userFace && (
                <button className="btn ghost" onClick={removeFace}>🗑 Rimuovi il viso salvato</button>
              )}
            </div>
            {visionOk === false && (
              <p className="muted" style={{ textAlign: "center", marginTop: 8 }}>
                Riconoscimento automatico non disponibile (rete?): ritaglio sull'ovale guida.
              </p>
            )}
            {save.userFace && (
              <div className="facecam-current">
                <img src={save.userFace} alt="Viso attuale" />
                <span>Viso attuale: attivo sulla tua giocatrice</span>
              </div>
            )}
          </>
        )}

        {phase === "review" && shot && (
          <>
            <p className="muted" style={{ textAlign: "center", margin: "10px 0 4px" }}>
              {shot.auto
                ? "Viso ritagliato automaticamente ✓"
                : "Ritaglio sull'ovale (viso non rilevato): riprova per più precisione."}
            </p>
            <div className="facecam-actions">
              <button className="btn big teal" onClick={useShot}>✓ Usa questo viso</button>
              <button className="btn ghost" onClick={() => setPhase("ready")}>↺ Riprova</button>
            </div>
          </>
        )}

        {phase === "saved" && (
          <div className="facecam-msg" style={{ textAlign: "center" }}>
            <p style={{ fontWeight: 800, fontSize: 18 }}>Fatto! Il tuo viso è in squadra. 🏐</p>
            <p className="muted">
              Da ora la tua giocatrice porta il tuo viso in partita, nel camerino e nello
              Specchio magico.
            </p>
            <div className="facecam-actions" style={{ justifyContent: "center" }}>
              <button className="btn big" onClick={() => go("mirror")}>🪞 Prova lo Specchio</button>
              <button className="btn ghost" onClick={() => setPhase("ready")}>↺ Riscatta</button>
              <button className="btn ghost" onClick={() => go("home")}>← Menu</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
