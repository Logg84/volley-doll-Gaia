// Personalizza il modello umanoide con la configurazione di ogni atleta.
import * as THREE from "three";
import type { DollConfig, HairStyle } from "./types";
import { HAIR_COLORS, SKIN_TONES } from "./constants";
import { defaultDoll } from "./names";

const HAIR_PARTS: Record<HairStyle, string[]> = {
  "coda-alta": ["Cap", "Fringe", "coda-alta"],
  "doppie-code": ["Cap", "Fringe", "doppie-code"],
  caschetto: ["Cap", "Fringe", "caschetto"],
  lungo: ["Cap", "Fringe", "lungo"],
  chignon: ["Cap", "Fringe", "chignon"],
  trecce: ["Cap", "Fringe", "trecce"],
  corto: ["Cap", "Fringe"],
  afro: ["Cap", "afro"],
};

// Divisa di partenza dell'utente: per lei e la compagna resta quella del campione.
const DEFAULT_JERSEY = "#ff5ea8";

let toonRamp: THREE.DataTexture | null = null;
function ramp(): THREE.DataTexture {
  if (!toonRamp) {
    toonRamp = new THREE.DataTexture(new Uint8Array([120, 165, 225, 255]), 4, 1, THREE.RedFormat);
    toonRamp.minFilter = toonRamp.magFilter = THREE.NearestFilter;
    toonRamp.needsUpdate = true;
  }
  return toonRamp;
}

export function pruneHair(model: THREE.Object3D, cfg: DollConfig): void {
  const keep = new Set(HAIR_PARTS[cfg.hair.style].map((part) => `VD_Hair_${part}`));
  const unused: THREE.Object3D[] = [];
  model.traverse((object) => {
    if (object.name.startsWith("VD_Hair_") && !keep.has(object.name) && !object.parent?.name.startsWith("VD_Hair_")) {
      unused.push(object);
    }
  });
  unused.forEach((object) => object.removeFromParent());
  if (cfg.outfit.socks === "assenti") model.getObjectByName("VD_Opt_Socks")?.removeFromParent();
  if (!cfg.outfit.kneePads) model.getObjectByName("VD_Opt_Pads")?.removeFromParent();
}

const FACE_MESHES = ["VD_Eyes", "VD_Brows", "VD_Lashes", "VD_Freckles"] as const;

/** Mesh (anche multiple primitive) di una parte del viso: il nome del nodo puo avere un suffisso. */
function faceMeshes(model: THREE.Object3D, part: (typeof FACE_MESHES)[number]): THREE.Mesh[] {
  const node = model.getObjectByName(part);
  const found: THREE.Mesh[] = [];
  node?.traverse((object) => {
    if (object instanceof THREE.Mesh) found.push(object);
  });
  return found;
}

/** Scala i vertici di una mesh del viso attorno a un centro, con una geometria propria dell'atleta. */
function reshape(mesh: THREE.Mesh, centreOf: (x: number, y: number) => THREE.Vector2, sx: number, sy: number): void {
  const geometry = mesh.geometry.clone();
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const c = centreOf(x, y);
    position.setXY(i, c.x + (x - c.x) * sx, c.y + (y - c.y) * sy);
  }
  position.needsUpdate = true;
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  mesh.geometry = geometry;
}

/** Centro (x, y) per ogni lato del volto (x > 0 o x < 0): media dei vertici di quel lato. */
function sideCentres(mesh: THREE.Mesh): (x: number, y: number) => THREE.Vector2 {
  const position = mesh.geometry.getAttribute("position");
  const sum = { 1: new THREE.Vector3(), [-1]: new THREE.Vector3() } as Record<number, THREE.Vector3>;
  for (let i = 0; i < position.count; i += 1) {
    const side = position.getX(i) >= 0 ? 1 : -1;
    sum[side].add(new THREE.Vector3(position.getX(i), position.getY(i), 1));
  }
  const centre = (side: number) => new THREE.Vector2(sum[side].x / Math.max(sum[side].z, 1), sum[side].y / Math.max(sum[side].z, 1));
  const cache = { 1: centre(1), [-1]: centre(-1) } as Record<number, THREE.Vector2>;
  return (x) => cache[x >= 0 ? 1 : -1];
}

const BROW_THICKNESS: Record<DollConfig["face"]["brows"], number> = { arcuate: 1, sottili: 0.62, folte: 1.55 };

/**
 * Viso del Camerino su Hero 7: ciglia, lentiggini, spessore delle sopracciglia e forma degli occhi
 * (occhi grandi e luminosi, oppure a mandorla). Le impostazioni di partenza lasciano il modello com'e.
 * Non agiscono ancora bocca e guance: sono dipinte nella pelle del corpo.
 */
export function applyFace(model: THREE.Object3D, face: DollConfig["face"]): void {
  if (!face.lashes) model.getObjectByName("VD_Lashes")?.removeFromParent();
  if (!face.freckles) model.getObjectByName("VD_Freckles")?.removeFromParent();

  const thickness = BROW_THICKNESS[face.brows];
  if (thickness !== 1) {
    for (const mesh of faceMeshes(model, "VD_Brows")) reshape(mesh, sideCentres(mesh), 1, thickness);
  }

  if (face.eyes === "tondi") return;
  const eyes = faceMeshes(model, "VD_Eyes");
  const iris = eyes.find((mesh) => (mesh.material as THREE.Material).name === "VD_Iris");
  if (!iris) return;
  // centro di ogni occhio = centro dell'iride; le altre parti si scalano attorno a quel punto
  const centre = sideCentres(iris);
  const factor: Record<string, [number, number]> = face.eyes === "luminosi"
    ? { VD_Iris: [1.08, 1.08], VD_Pupil: [1.3, 1.3], VD_Glint: [1.7, 1.7] }
    : { VD_Iris: [1, 0.8], VD_Pupil: [1, 0.8], VD_Glint: [1, 0.8] };
  for (const mesh of eyes) {
    const scale = factor[(mesh.material as THREE.Material).name];
    if (scale) reshape(mesh, centre, scale[0], scale[1]);
  }
}

function numberTexture(value: number, ink: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.font = "900 96px system-ui, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 8;
  g.strokeStyle = "rgba(0,0,0,0.45)";
  g.strokeText(String(value), 64, 70, 120);
  g.fillStyle = ink;
  g.fillText(String(value), 64, 70, 120);
  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false; // convenzione UV del glTF
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function paint(cfg: DollConfig): Record<string, THREE.Color | undefined> {
  const color = (hex: string) => new THREE.Color(hex);
  const { outfit } = cfg;
  const champion = outfit.jersey === DEFAULT_JERSEY;
  // la pelle ha colori nei vertici (labbra, guance): si applica il rapporto col tono di base
  const skin = color(cfg.skin);
  const base = color(SKIN_TONES[1]);
  const palette: Record<string, THREE.Color | undefined> = {
    VD_Skin: new THREE.Color(skin.r / base.r, skin.g / base.g, skin.b / base.b),
  };
  if (cfg.face.eyeColor !== defaultDoll().face.eyeColor) palette.VD_Iris = color(cfg.face.eyeColor);
  // le lentiggini seguono il tono della pelle: il loro colore di base si moltiplica per lo stesso rapporto
  palette.VD_Freckle = palette.VD_Skin;
  if (cfg.hair.color !== HAIR_COLORS[4] || !champion) {
    palette.VD_Hair = color(cfg.hair.color);
    palette.VD_HairDark = color(cfg.hair.color).multiplyScalar(0.62);
    palette.VD_HairLight = color(cfg.hair.color).lerp(color("#ffffff"), 0.08);
  }
  // Con la maglia di partenza restano i colori del campione, ma ogni scelta
  // fatta nel Camerino sugli altri capi va comunque applicata.
  const initial = defaultDoll().outfit;
  const chosen = (value: string, fallback: string, factor = 1) =>
    !champion || value !== fallback ? color(value).multiplyScalar(factor) : undefined;
  Object.assign(palette, {
    VD_Jersey: champion ? undefined : color(outfit.jersey),
    VD_Azure: chosen(outfit.jerseyAccent, initial.jerseyAccent),
    VD_Coral: chosen(outfit.jerseyAccent, initial.jerseyAccent),
    VD_Shorts: chosen(outfit.shorts, initial.shorts),
    VD_Waist: chosen(outfit.shorts, initial.shorts, 0.75),
    VD_Sock: chosen(outfit.socksColor, initial.socksColor),
    VD_Pad: chosen(outfit.kneePadsColor, initial.kneePadsColor),
    VD_ShoeAccent: chosen(outfit.shoes, initial.shoes),
    VD_ShoeSole: chosen(outfit.shoes, initial.shoes),
    VD_Tie: chosen(outfit.headbandColor, initial.headbandColor),
  });
  return palette;
}

/** Materiali anime (toon) con i colori dell'atleta. Ogni atleta ha copie proprie. */
export function applyRoster(model: THREE.Object3D, cfg: DollConfig): void {
  const palette = paint(cfg);
  const cache = new Map<THREE.Material, THREE.Material>();
  const champion = cfg.outfit.jersey === DEFAULT_JERSEY;
  const number = numberTexture(cfg.outfit.number, champion ? "#ffffff" : cfg.outfit.jerseyAccent);

  model.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const source = object.material as THREE.MeshStandardMaterial;
    let material = cache.get(source);
    if (!material) {
      const toon = new THREE.MeshToonMaterial({
        name: source.name,
        color: source.color.clone(),
        vertexColors: source.vertexColors,
        gradientMap: ramp(),
        side: source.side,
      });
      const tint = palette[source.name];
      if (tint) {
        if (source.name === "VD_Freckle") toon.color.multiply(tint);
        else toon.color.copy(tint);
      }
      if (source.name === "VD_Number") {
        toon.map = number;
        toon.color.set("#ffffff");
        toon.alphaTest = 0.4;
      }
      cache.set(source, toon);
      material = toon;
    }
    object.material = material;
  });
}
