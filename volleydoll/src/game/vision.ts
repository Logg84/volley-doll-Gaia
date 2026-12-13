// ============ Visione: fotocamera + MediaPipe Tasks (faccia e posa) ============
// Caricamento pigro da CDN (niente dipendenze nel bundle): se la rete non
// permette il download la UI degrada con grazia (cattura manuale / solo viso).
// Richiede HTTPS (o localhost) per getUserMedia.

export interface Lm {
  x: number; // 0..1 da sinistra dell'inquadratura GREZZA (non specchiata)
  y: number; // 0..1 dall'alto
  z: number; // profondità relativa (negativo = più vicino alla camera)
  visibility?: number;
}

export interface FaceBox {
  x: number; // pixel, origine del box
  y: number;
  w: number;
  h: number;
}

// ---- import dinamico nativo da CDN ----
// webpackIgnore evita che il bundler tenti di risolvere l'URL runtime.
// A differenza di new Function, l'import nativo non richiede unsafe-eval nella CSP.
const dynImport = (u: string): Promise<unknown> => import(/* webpackIgnore: true */ u);

const MP_ENTRIES: { base: string; version: string }[] = [
  { base: "https://cdn.jsdelivr.net/npm", version: "0.10.14" },
  { base: "https://unpkg.com", version: "0.10.14" },
  { base: "https://cdn.jsdelivr.net/npm", version: "1.2.2" },
];

const MODEL_FACE =
  "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
const MODEL_POSE =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task";

type VisionNS = {
  FilesetResolver: { forVisionTasks: (p: string) => Promise<unknown> };
  FaceDetector: { createFromOptions: (v: unknown, o: unknown) => Promise<FaceDetectorI> };
  PoseLandmarker: { createFromOptions: (v: unknown, o: unknown) => Promise<PoseLandmarkerI> };
};
interface FaceDetectorI {
  detectForVideo: (v: HTMLVideoElement, t: number) => { detections?: { boundingBox?: Record<string, number> }[] };
  close: () => void;
}
interface PoseLandmarkerI {
  detectForVideo: (v: HTMLVideoElement, t: number) => { landmarks?: Lm[][] };
  close: () => void;
}

let visionNs: Promise<{ ns: VisionNS; wasmBase: string }> | null = null;

export function loadVision(): Promise<{ ns: VisionNS; wasmBase: string }> {
  if (visionNs) return visionNs;
  visionNs = (async () => {
    let lastErr: unknown = null;
    for (const e of MP_ENTRIES) {
      const url = `${e.base}/@mediapipe/tasks-vision@${e.version}`;
      const wasmBase = `${e.base}/@mediapipe/tasks-vision@${e.version}/wasm`;
      try {
        const ns = (await dynImport(url)) as VisionNS;
        await ns.FilesetResolver.forVisionTasks(wasmBase);
        return { ns, wasmBase };
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr ?? new Error("visione non disponibile");
  })();
  // se fallisce, consenti un nuovo tentativo al prossimo utilizzo
  visionNs.catch(() => {
    visionNs = null;
  });
  return visionNs;
}

let faceDetector: Promise<FaceDetectorI> | null = null;
export function getFaceDetector(): Promise<FaceDetectorI> {
  if (faceDetector) return faceDetector;
  faceDetector = (async () => {
    const { ns, wasmBase } = await loadVision();
    const opts = (delegate: string) => ({
      baseOptions: { modelAssetPath: MODEL_FACE, delegate },
      runningMode: "VIDEO",
    });
    try {
      return await ns.FaceDetector.createFromOptions(await ns.FilesetResolver.forVisionTasks(wasmBase), opts("GPU"));
    } catch {
      return await ns.FaceDetector.createFromOptions(await ns.FilesetResolver.forVisionTasks(wasmBase), opts("CPU"));
    }
  })();
  faceDetector.catch(() => {
    faceDetector = null;
  });
  return faceDetector;
}

let poseLandmarker: Promise<PoseLandmarkerI> | null = null;
export function getPoseLandmarker(): Promise<PoseLandmarkerI> {
  if (poseLandmarker) return poseLandmarker;
  poseLandmarker = (async () => {
    const { ns, wasmBase } = await loadVision();
    const fileset = await ns.FilesetResolver.forVisionTasks(wasmBase);
    const opts = (delegate: string) => ({
      baseOptions: { modelAssetPath: MODEL_POSE, delegate },
      runningMode: "VIDEO",
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      return await ns.PoseLandmarker.createFromOptions(fileset, opts("GPU"));
    } catch {
      return await ns.PoseLandmarker.createFromOptions(fileset, opts("CPU"));
    }
  })();
  poseLandmarker.catch(() => {
    poseLandmarker = null;
  });
  return poseLandmarker;
}

// ---- fotocamera ----
export async function openCamera(facing: "user" | "environment" = "user"): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("Questo browser non espone la fotocamera (serve HTTPS)");
  }
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  });
}

export function stopCamera(s: MediaStream | null) {
  if (!s) return;
  for (const t of s.getTracks()) t.stop();
}

// ---- rilevamenti (timestamp strettamente crescente) ----
let lastTs = 0;
const nextTs = () => {
  const t = performance.now();
  lastTs = t > lastTs ? t : lastTs + 1;
  return lastTs;
};

/** Box del volto in pixel sul frame corrente; null se nessun volto o modello non pronto */
export async function detectFace(video: HTMLVideoElement): Promise<FaceBox | null> {
  if (video.readyState < 2) return null;
  try {
    const det = await getFaceDetector();
    const res = det.detectForVideo(video, nextTs());
    const bb = res?.detections?.[0]?.boundingBox;
    if (!bb) return null;
    // alcune versioni restituiscono coordinate normalizzate: scala se necessario
    const num = (v: unknown, d: number) => (typeof v === "number" && isFinite(v) ? v : d);
    let x = num(bb.originX, 0), y = num(bb.originY, 0);
    let w = num(bb.width, 0), h = num(bb.height, 0);
    if (w > 0 && w < 2 && video.videoWidth > 4) {
      // normalizzato 0..1 → pixel
      x *= video.videoWidth; w *= video.videoWidth;
      y *= video.videoHeight; h *= video.videoHeight;
    }
    if (w < 4 || h < 4) return null;
    return { x, y, w, h };
  } catch {
    return null;
  }
}

/** 33 landmark del corpo; null se nessuna persona o modello non pronto */
export async function detectPose(video: HTMLVideoElement): Promise<Lm[] | null> {
  if (video.readyState < 2) return null;
  try {
    const pl = await getPoseLandmarker();
    const res = pl.detectForVideo(video, nextTs());
    const lms = res?.landmarks?.[0];
    return lms && lms.length >= 33 ? lms : null;
  } catch {
    return null;
  }
}

/** Supporto fotocamera schermo intero? (per messaggi onesti in UI) */
export function cameraSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}
