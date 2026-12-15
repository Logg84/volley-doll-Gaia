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
  // dettagli del volto: mesh separate, presenti solo nei modelli che le contengono
  if (!cfg.face.lashes) model.getObjectByName("VD_Face_Lashes")?.removeFromParent();
  if (!cfg.face.freckles) model.getObjectByName("VD_Face_Freckles")?.removeFromParent();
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
  // lentiggini: stesso tono della pelle, piu scuro
  if (cfg.skin !== defaultDoll().skin) palette.VD_Freckle = color(cfg.skin).multiplyScalar(0.55);
  if (cfg.hair.color !== HAIR_COLORS[4] || !champion) {
    palette.VD_Brow = color(cfg.hair.color).multiplyScalar(0.35);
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
      if (tint) toon.color.copy(tint);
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
