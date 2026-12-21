"use client";
// ============ Modalità Telecamera: il tuo corpo comanda la giocatrice ============
// Fotocamera (posteriore se c'è, altrimenti frontale) → MediaPipe Pose →
// MotionGestures → InputSystem del motore, passando dalle stesse API dei
// controlli touch: il motore non sa distinguere joystick e corpo umano.
// Appoggia il telefono (o punta la fotocamera), guarda la TV trasmessa e muoviti.
import { useCallback, useEffect, useRef, useState } from "react";
import type { InputSystem } from "@/game/input";
import {
  openCamera, stopCamera, detectPose, getPoseLandmarker, cameraSupported, type Lm,
} from "@/game/vision";
import { MotionGestures, type MotionResult } from "@/game/motion";

// connessioni dello scheletro disegnate sulla mini-preview
const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [11, 23], [12, 24], [0, 11], [0, 12],
];

// la scelta frontale/posteriore si ricorda tra una partita e l'altra
const FACING_KEY = "vd-cam-facing";
const readFacing = (): "user" | "environment" => {
  try {
    return localStorage.getItem(FACING_KEY) === "user" ? "user" : "environment";
  } catch {
    return "environment";
  }
};
const saveFacing = (f: "user" | "environment") => {
  try {
    localStorage.setItem(FACING_KEY, f);
  } catch {
    /* storage non disponibile: pazienza */
  }
};

export type MotionUiStatus = "no-cam" | "no-vision" | "wait" | "calibrating" | "tracking" | "lost";

export default function MotionCam({ input, onClose }: { input: InputSystem; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const skelRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const deadRef = useRef(false);
  const rafRef = useRef(0);
  const gesturesRef = useRef(new MotionGestures());
  const lastVideoT = useRef(-1);
  const detBusy = useRef(false);
  const lastDetAt = useRef(0);
  const simRef = useRef(false);
  const heldJumpRef = useRef(false);
  const relTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const frontRef = useRef(false);
  const camErrorRef = useRef("");
  const lastUi = useRef("");
  const lastPct = useRef(0);
  const visionOkRef = useRef<boolean | null>(null);
  const lastAspect = useRef(0);

  const [camError, setCamError] = useState("");
  const [ui, setUi] = useState<MotionUiStatus>("wait");
  const [calibPct, setCalibPct] = useState(0);
  const [showHelp, setShowHelp] = useState(true);
  const [front, setFront] = useState(false);
  // formato reale del video (larghezza/altezza): cambia ruotando il telefono o cambiando camera
  const [vidAspect, setVidAspect] = useState(4 / 3);

  // ---- applica il risultato del gestore all'input del motore ----
  const applyInput = (r: MotionResult) => {
    if (r.phase === "tracking") {
      // posizione laterale proporzionale allo spostamento; profondità assistita dal motore
      input.setTouchMove(0, 0, true);
      input.lateralTarget = r.px;
    } else {
      input.setTouchMove(0, 0, false);
      input.lateralTarget = null;
    }
    // salto tenuto: braccia in alto aperte (preme una volta, resta premuto)
    if (r.holdJump && !heldJumpRef.current) {
      input.touchPress("jump");
      heldJumpRef.current = true;
    } else if (!r.holdJump && heldJumpRef.current) {
      input.touchRelease("jump");
      heldJumpRef.current = false;
    }
    // gesti a bordo: tap come i pulsanti touch
    for (const k of r.press) {
      if (k === "jump") continue; // già gestito dall'hold
      input.touchPress(k);
      clearTimeout(relTimers.current[k]);
      relTimers.current[k] = setTimeout(() => input.touchRelease(k), 110);
    }
  };

  const releaseAll = () => {
    for (const k of ["jump", "bagher", "palleggio", "schiacciata", "scivolata", "serve"] as const) {
      input.touchRelease(k);
      clearTimeout(relTimers.current[k]);
    }
    heldJumpRef.current = false;
    input.setTouchMove(0, 0, false);
    input.lateralTarget = null;
  };

  // ---- ciclo: rileva posa → aggiorna gestore → applica input ----
  const drawSkeleton = (tracking: boolean) => {
    const cv = skelRef.current;
    if (!cv) return;
    const W = (cv.width = cv.clientWidth);
    const H = (cv.height = cv.clientHeight);
    const g = cv.getContext("2d");
    if (!g) return;
    g.clearRect(0, 0, W, H);
    const lms = gesturesRef.current.pose();
    if (!lms) return;
    const mx = (x: number) => (frontRef.current ? 1 - x : x) * W;
    g.strokeStyle = tracking ? "rgba(69,217,197,0.95)" : "rgba(255,180,58,0.9)";
    g.fillStyle = g.strokeStyle;
    g.lineWidth = 3;
    for (const [a, b] of BONES) {
      const pa = lms[a], pb = lms[b];
      if (!pa || !pb) continue;
      g.beginPath();
      g.moveTo(mx(pa.x), pa.y * H);
      g.lineTo(mx(pb.x), pb.y * H);
      g.stroke();
    }
    for (const i of [0, 11, 13, 15, 12, 14, 16, 23, 25, 27, 24, 26, 28]) {
      const p = lms[i];
      if (!p) continue;
      g.beginPath();
      g.arc(mx(p.x), p.y * H, 4, 0, Math.PI * 2);
      g.fill();
    }
  };

  // ---- fotocamera selezionabile (frontale/posteriore) + modello + loop ----
  const startCam = useCallback(async (preferred: "user" | "environment" = readFacing()) => {
    deadRef.current = false;
    setCamError("");
    if (!cameraSupported()) {
      setCamError("Questo browser non espone la fotocamera: serve una pagina HTTPS.");
      return;
    }
    let stream: MediaStream | null = null;
    try {
      stream = await openCamera(preferred);
      frontRef.current = preferred === "user";
      setFront(frontRef.current);
    } catch {
      try {
        const fallback = preferred === "user" ? "environment" : "user";
        stream = await openCamera(fallback);
        frontRef.current = fallback === "user";
        setFront(frontRef.current);
      } catch (e) {
        const name = (e as DOMException)?.name ?? "";
        setCamError(
          name === "NotAllowedError"
            ? "Permesso negato: consenti la fotocamera dall'icona a lucchetto del sito."
            : name === "NotFoundError" || name === "OverconstrainedError"
              ? "Nessuna fotocamera trovata su questo dispositivo."
              : "Fotocamera non disponibile al momento.",
        );
        return;
      }
    }
    if (deadRef.current) {
      stopCamera(stream);
      return;
    }
    streamRef.current = stream;
    saveFacing(frontRef.current ? "user" : "environment");
    // Se il sistema operativo revoca la camera (permesso, app concorrente,
    // chiusura del sensore), rilascia subito ogni input: non lasciare una
    // direzione o un'azione virtuale bloccata durante il tracking perso.
    for (const track of stream.getVideoTracks()) {
      track.addEventListener("ended", () => {
        if (deadRef.current) return;
        releaseAll();
        gesturesRef.current.clearPose();
        setCamError("La fotocamera si è interrotta. Premi Riprova per riattivarla.");
      }, { once: true });
    }
    const v = videoRef.current;
    if (!v) return;
    v.srcObject = stream;
    await v.play().catch(() => {});
  }, []);

  const switchCamera = useCallback(() => {
    const nextFacing = frontRef.current ? "environment" : "user";
    releaseAll();
    stopCamera(streamRef.current);
    streamRef.current = null;
    gesturesRef.current.clearPose();
    lastVideoT.current = -1;
    setUi("wait");
    startCam(nextFacing);
  }, [startCam]);

  useEffect(() => {
    startCam();
    getPoseLandmarker()
      .then(() => {
        if (!deadRef.current) visionOkRef.current = true;
      })
      .catch(() => {
        if (!deadRef.current) visionOkRef.current = false;
      });

    let seenTick = input.recenterTick;
    const loop = () => {
      const now = performance.now();
      // nuovo punto: le giocatrici tornano in posizione, il neutro della camera si ricentra
      if (input.recenterTick !== seenTick) {
        seenTick = input.recenterTick;
        gesturesRef.current.rebase(now);
      }
      const v = videoRef.current;
      const aspect = v && v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 0;
      if (aspect && Math.abs(aspect - lastAspect.current) > 0.02) {
        lastAspect.current = aspect;
        setVidAspect(aspect);
      }
      // inferenza: ~20 fps, solo su frame nuovi (salta in modalità simulazione)
      if (
        !simRef.current && visionOkRef.current !== false && !detBusy.current &&
        v && v.readyState >= 2 && v.currentTime !== lastVideoT.current &&
        now - lastDetAt.current > 50
      ) {
        detBusy.current = true;
        const frameAspect = aspect || 4 / 3;
        lastVideoT.current = v.currentTime;
        lastDetAt.current = now;
        detectPose(v)
          .then((lms) => {
            if (lms) gesturesRef.current.feed(lms, performance.now(), frameAspect);
          })
          .finally(() => {
            detBusy.current = false;
          });
      }
      const r = gesturesRef.current.update(now);
      applyInput(r);

      // stato per la UI (solo se cambia)
      const st: MotionUiStatus =
        camErrorRef.current
          ? "no-cam"
          : visionOkRef.current === false
            ? "no-vision"
            : r.phase === "wait"
              ? "wait"
              : r.phase === "calibrating"
                ? "calibrating"
                : r.phase === "tracking"
                  ? "tracking"
                  : "lost";
      if (st !== lastUi.current) {
        lastUi.current = st;
        setUi(st);
      }
      if (Math.abs(r.calibPct - lastPct.current) > 0.04 || r.calibPct === 1) {
        lastPct.current = r.calibPct;
        setCalibPct(r.calibPct);
      }
      drawSkeleton(r.phase === "tracking");
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    const releaseWhenHidden = () => {
      if (document.visibilityState === "hidden") {
        releaseAll();
        gesturesRef.current.clearPose();
      }
    };
    const releaseOnBlur = () => {
      releaseAll();
      gesturesRef.current.clearPose();
    };
    window.addEventListener("blur", releaseOnBlur);
    document.addEventListener("visibilitychange", releaseWhenHidden);

    return () => {
      deadRef.current = true;
      window.removeEventListener("blur", releaseOnBlur);
      document.removeEventListener("visibilitychange", releaseWhenHidden);
      cancelAnimationFrame(rafRef.current);
      stopCamera(streamRef.current);
      streamRef.current = null;
      releaseAll();
      gesturesRef.current.clearPose();
      for (const timer of Object.values(relTimers.current)) clearTimeout(timer);
      relTimers.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // l'errore fotocamera serve anche dentro il loop: copia in ref
  useEffect(() => {
    camErrorRef.current = camError;
    if (camError) {
      lastUi.current = "no-cam";
      setUi("no-cam");
    }
  }, [camError]);

  // dopo 12s di tracking la legenda si richiude da sola (il ? la riapre);
  // se ti perdo di vista si richiude ancora prima (4s)
  useEffect(() => {
    if (ui === "tracking") {
      const t = setTimeout(() => setShowHelp(false), 12000);
      return () => clearTimeout(t);
    }
    if (ui === "lost") {
      const t = setTimeout(() => setShowHelp(false), 4000);
      return () => clearTimeout(t);
    }
  }, [ui]);

  // ---- hook di debug/test (come __vdMirror) ----
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__vdMotion = {
      feed(lms: Lm[], at?: number, aspect?: number) {
        gesturesRef.current.feed(lms, at ?? performance.now(), aspect);
      },
      clear() {
        gesturesRef.current.clearPose();
      },
      sim(on: boolean) {
        simRef.current = on;
      },
      recalibrate() {
        gesturesRef.current.recalibrate();
      },
      state: () => ({
        ...gesturesRef.current.snapshot(),
        camW: videoRef.current?.videoWidth ?? 0,
        front: frontRef.current,
        sim: simRef.current,
      }),
      input: () => ({
        move: input.getMove(),
        jumpHeld: input.isHeld("jump"),
      }),
    };
    return () => {
      delete w.__vdMotion;
    };
  }, [input]);

  const statusText =
    ui === "no-cam" ? "Fotocamera non disponibile"
    : ui === "no-vision" ? "Modello posa non scaricabile (riprova più tardi)"
    : ui === "wait" ? "Cerco una persona…"
    : ui === "calibrating" ? "Calibro: stai fermo, fronte alla telecamera"
    : ui === "tracking" ? "Sei tu il controller! Muoviti"
    : "Non ti vedo: rientra nell'inquadratura";

  return (
    <div className="motion-ui">
      <div
        className={`motion-pip ${ui}${vidAspect < 1 ? " portrait" : ""}`}
        style={{ aspectRatio: String(vidAspect) }}
      >
        <video ref={videoRef} playsInline muted autoPlay className={front ? "mir" : ""} />
        <canvas ref={skelRef} />
        {camError && (
          <div className="motion-off">
            <p>{camError}</p>
            <button className="btn" onClick={() => void startCam(front ? "user" : "environment")}>Riprova</button>
          </div>
        )}
      </div>
      <button
        className="motion-switch"
        onClick={switchCamera}
        aria-label="Cambia fotocamera"
      >
        🔄 Camera {front ? "frontale" : "posteriore"} · cambia
      </button>
      <div className="motion-chip">
        <span className={`dot ${ui}`} />
        <span className="txt">{statusText}</span>
        <button className="mbtn" onClick={() => gesturesRef.current.recalibrate()} title="Ricalibra la posizione di riposo">↺</button>
        <button className="mbtn" onClick={switchCamera} title={front ? "Passa alla fotocamera posteriore" : "Passa alla fotocamera frontale"} aria-label="Cambia fotocamera">⇄</button>
        <button className="mbtn" onClick={() => setShowHelp((v) => !v)} title="Legenda dei gesti">?</button>
        <button className="mbtn close" onClick={onClose} title="Spegni la modalità telecamera">×</button>
      </div>
      {ui === "calibrating" && (
        <div className="motion-calib">
          <div style={{ width: `${Math.round(calibPct * 100)}%` }} />
        </div>
      )}
      {showHelp && (
        <div className="motion-legend">
          <b>Fai un passo</b> a fianco per spostarti · <b>avvicinati</b> alla telecamera per avanzare, allontanati per arretrare
          <br />
          <b>Braccia in alto aperte</b>: salto e carica della battuta · <b>mani alte unite</b>: palleggio · <b>braccia basse unite</b>: bagher · <b>braccio che scende</b>: schiacciata · <b>scatto laterale basso</b>: tuffo
        </div>
      )}
    </div>
  );
}
