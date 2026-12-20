"use client";
// ============ Specchio magico: la bambola copia i tuoi movimenti ============
// Fotocamera (selfie o appoggiata) → MediaPipe Pose (33 landmark) →
// la bambola 3D ripete la posa in tempo reale (braccia, gambe, busto, testa).
import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { useGame } from "@/store";
import { buildDoll, applyPhotoFace, hasPhotoFace, disposeDoll, type DollRig } from "@/game/doll";
import { computePose, toCanonicalFrame, PosePuppet, type PoseTarget } from "@/game/mocap";
import { attachHeroModel, syncHeroModel } from "@/game/heroModel";
import { openCamera, stopCamera, detectPose, getPoseLandmarker, cameraSupported, type Lm } from "@/game/vision";
import { Sound } from "@/game/audio";

// connessioni dello scheletro disegnato sulla preview
const BONES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 24], [23, 25], [25, 27], [24, 26], [26, 28],
  [11, 23], [12, 24],
  [0, 11], [0, 12],
];

export default function MirrorScreen() {
  const go = useGame((s) => s.go);
  const save = useGame((s) => s.save);

  const videoRef = useRef<HTMLVideoElement>(null);
  const skelRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const deadRef = useRef(false);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const rigRef = useRef<DollRig | null>(null);
  const puppetRef = useRef(new PosePuppet());
  const rafRef = useRef(0);
  const lmsRef = useRef<Lm[] | null>(null);
  const lmsAspectRef = useRef(4 / 3); // formato del fotogramma da cui vengono i landmark
  const lastAspectRef = useRef(0);
  const lastLmsAt = useRef(0);
  const lastVideoT = useRef(-1);
  const detBusy = useRef(false);
  const lastDetAt = useRef(0);
  const tRef = useRef(0);
  const framesRef = useRef(0);

  const [camError, setCamError] = useState("");
  const [visionOk, setVisionOk] = useState<boolean | null>(null);
  const [showSkel, setShowSkel] = useState(true);
  const [vidAspect, setVidAspect] = useState(4 / 3);
  const [posaUi, setPosaUi] = useState<"no-cam" | "no-vision" | "wait" | "live" | "lost">("wait");
  const visionOkRef = useRef<boolean | null>(null);
  const showSkelRef = useRef(true);
  const lastStatusRef = useRef("");

  // ---- scena 3D: palco + bambola ----
  useEffect(() => {
    const mount = stageRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    rendererRef.current = renderer;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a4a7a, 1.0));
    const key = new THREE.DirectionalLight(0xfff0f8, 1.7);
    key.position.set(3, 7, 5);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x45d9c5, 0.8);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(2.8, 40),
      new THREE.MeshStandardMaterial({ color: "#2c2354", roughness: 0.9 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.82, 2.95, 48),
      new THREE.MeshBasicMaterial({ color: "#45d9c5", transparent: true, opacity: 0.7 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.005;
    scene.add(ring);

    const rig = buildDoll(save.me);
    // stesso modello (Hero 7) di menu, Camerino e partite; se non si carica resta la bambola procedurale
    void attachHeroModel(rig, save.me);
    rigRef.current = rig;
    scene.add(rig.root);
    if (save.userFace) {
      applyPhotoFace(rig, save.userFace).catch(() => {});
    }

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    camera.position.set(0, 1.32, 3.9);
    camera.lookAt(0, 1.02, 0);

    const resize = () => {
      const w = mount.clientWidth || 400;
      const h = mount.clientHeight || 420;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // ---- ciclo: rileva posa → applica alla bambola ----
    let lastNow = performance.now();
    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      tRef.current += dt;

      const v = videoRef.current;
      // formato reale del video (cambia ruotando il telefono o cambiando camera)
      const asp = v && v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 0;
      if (asp && Math.abs(asp - lastAspectRef.current) > 0.02) {
        lastAspectRef.current = asp;
        setVidAspect(asp);
      }
      // inferenza: max ~15 fps, solo su frame nuovi
      if (v && visionOkRef.current && !detBusy.current && v.readyState >= 2 && v.currentTime !== lastVideoT.current) {
        if (now - lastDetAt.current > 66) {
          detBusy.current = true;
          lastVideoT.current = v.currentTime;
          lastDetAt.current = now;
          const frameAspect = v.videoWidth > 0 && v.videoHeight > 0 ? v.videoWidth / v.videoHeight : 4 / 3;
          detectPose(v)
            .then((lms) => {
              if (lms) {
                lmsRef.current = lms;
                lmsAspectRef.current = frameAspect;
                lastLmsAt.current = now;
              }
            })
            .finally(() => {
              detBusy.current = false;
            });
        }
      }

      // la posa è "viva" solo se fresca (< 1s)
      const fresh = !!lmsRef.current && now - lastLmsAt.current < 1000;
      const st: "live" | "lost" | "no-vision" | "wait" =
        fresh ? "live" : lmsRef.current ? "lost" : visionOkRef.current === false ? "no-vision" : "wait";
      if (st !== lastStatusRef.current) {
        lastStatusRef.current = st;
        setPosaUi(st);
      }

      const target: PoseTarget | null = fresh ? computePose(toCanonicalFrame(lmsRef.current!, lmsAspectRef.current)) : null;
      puppetRef.current.update(rig, target, dt);
      syncHeroModel(rig); // porta la posa sullo scheletro di Hero 7
      framesRef.current++;

      // scheletro sulla preview (specchiato)
      drawSkeleton();

      renderer.render(scene, camera);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);

    return () => {
      deadRef.current = true;
      cancelAnimationFrame(rafRef.current);
      ro.disconnect();
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        disposeDoll(rigRef.current);
        rigRef.current = null;
      }
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- fotocamera ----
  const startCam = useCallback(async () => {
    deadRef.current = false; // riparte pulita dopo uno smontaggio/StrictMode
    setCamError("");
    if (!cameraSupported()) {
      setCamError("Questo browser non espone la fotocamera: serve una pagina HTTPS (o localhost).");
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
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => {});
    } catch (e) {
      const name = (e as DOMException)?.name ?? "";
      setCamError(
        name === "NotAllowedError"
          ? "Permesso negato: consenti la fotocamera dalle impostazioni del sito (icona lucchetto)."
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? "Nessuna fotocamera trovata su questo dispositivo."
            : "Fotocamera non disponibile al momento.",
      );
    }
  }, []);

  useEffect(() => {
    startCam();
    getPoseLandmarker()
      .then(() => {
        if (!deadRef.current) {
          visionOkRef.current = true;
          setVisionOk(true);
        }
      })
      .catch(() => {
        if (!deadRef.current) {
          visionOkRef.current = false;
          setVisionOk(false);
        }
      });
    return () => {
      deadRef.current = true;
      stopCamera(streamRef.current);
      streamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- scheletro sulla mini-preview ----
  const drawSkeleton = () => {
    const cv = skelRef.current;
    const lms = lmsRef.current;
    if (!cv) return;
    const W = (cv.width = cv.clientWidth);
    const H = (cv.height = cv.clientHeight);
    const g = cv.getContext("2d")!;
    g.clearRect(0, 0, W, H);
    if (!lms || !showSkelRef.current) return;
    g.strokeStyle = "rgba(69,217,197,0.95)";
    g.fillStyle = "rgba(69,217,197,0.95)";
    g.lineWidth = 3;
    for (const [a, b] of BONES) {
      const pa = lms[a], pb = lms[b];
      if (!pa || !pb) continue;
      g.beginPath();
      g.moveTo((1 - pa.x) * W, pa.y * H); // mirror
      g.lineTo((1 - pb.x) * W, pb.y * H);
      g.stroke();
    }
    for (const i of [0, 11, 13, 15, 12, 14, 16, 23, 25, 27, 24, 26, 28]) {
      const p = lms[i];
      if (!p) continue;
      g.beginPath();
      g.arc((1 - p.x) * W, p.y * H, 4, 0, Math.PI * 2);
      g.fill();
    }
  };

  // hook di debug/test: alimenta landmark sintetici
  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__vdMirror = {
      feed(lms: Lm[]) {
        lmsRef.current = lms;
        lastLmsAt.current = performance.now();
      },
      puppet: () => puppetRef.current.snapshot(),
      state: () => ({
        frames: framesRef.current,
        hasLms: !!lmsRef.current,
        ageMs: lmsRef.current ? Math.round(performance.now() - lastLmsAt.current) : -1,
        detBusy: detBusy.current,
        camW: videoRef.current?.videoWidth ?? 0,
        photoFace: rigRef.current ? hasPhotoFace(rigRef.current) : false,
        facePartsHidden: rigRef.current ? rigRef.current.faceParts.every((p) => !p.visible) : false,
      }),
      clear() {
        lmsRef.current = null;
      },
    };
    return () => {
      delete w.__vdMirror;
    };
  }, []);

  const statusText =
    camError ? camError
    : visionOk === false ? "Modello posa non scaricabile (rete?): serve una volta la prima volta."
    : posaUi === "live" ? "Ti sto copiando! Muoviti, alza le braccia, balla 💃"
    : posaUi === "lost" ? "Non ti vedo più: rimettiti inquadra."
    : "Cerco una persona inquadra…";

  return (
    <div className="screen-scroll">
      <button className="btn ghost" style={{ alignSelf: "flex-start" }} onClick={() => go("home")}>
        ← Menu
      </button>
      <h2 className="section">🪞 Specchio magico</h2>

      <div className="panel mirror-card">
        <div className="mirror-stage" ref={stageRef}>
          <div
            className={"mirror-cam" + (vidAspect < 1 ? " portrait" : "")}
            style={{ aspectRatio: String(vidAspect) }}
          >
            <video ref={videoRef} playsInline muted autoPlay />
            <canvas ref={skelRef} />
          </div>
          {camError && (
            <div className="mirror-off">
              <p>{camError}</p>
              <button className="btn" onClick={startCam}>↺ Riprova</button>
            </div>
          )}
        </div>

        <div className="mirror-foot">
          <p className="muted">{statusText}</p>
          <div className="facecam-actions">
            <button className="btn ghost" onClick={() => {
              const n = !showSkel;
              setShowSkel(n);
              showSkelRef.current = n;
            }}>
              {showSkel ? "🙈 Nascondi scheletro" : "🦴 Mostra scheletro"}
            </button>
            <button className="btn ghost" onClick={() => go("facecam")}>📷 Metti il tuo viso</button>
          </div>
        </div>
      </div>

      <p className="muted" style={{ textAlign: "center", maxWidth: 460, margin: "10px auto 0" }}>
        Suggerimento: appoggia il telefono (verticale, leggermente inclinato) e mettiti a
        distanza: braccia, gambe, busto e testa della bambola seguiranno i tuoi in tempo reale.
      </p>
    </div>
  );
}
