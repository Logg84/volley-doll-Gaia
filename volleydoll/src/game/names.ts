// ============ Nomi squadre e bambole + generatore bambole CPU ============
import type { DollConfig, HairStyle, JerseyPattern, SockStyle, EyeShape, BrowShape, MouthShape } from "./types";
import { SKIN_TONES, HAIR_COLORS, EYE_COLORS, OUTFIT_COLORS, TEAM_KITS } from "./constants";
import { pick, randInt, RNG } from "./rng";

export const CPU_TEAMS = [
  { id: "aquile", name: "Le Aquile Reali", color: "#c9412f", color2: "#ffe45c", strength: 88 },
  { id: "pantere", name: "Le Pantere Nere", color: "#2a2a3a", color2: "#ffe45c", strength: 90 },
  { id: "tigri", name: "Le Tigri Verdi", color: "#3fca6e", color2: "#1d3557", strength: 86 },
  { id: "fenici", name: "Le Fenici Rosse", color: "#ff7a5c", color2: "#c9412f", strength: 84 },
  { id: "volpi", name: "Le Volpi delle Nevi", color: "#e8eef5", color2: "#5c7cfa", strength: 82 },
  { id: "gatte", name: "Le Gatte Selvagge", color: "#f26fb1", color2: "#2a2a3a", strength: 83 },
  { id: "linci", name: "Le Linci Argentee", color: "#b5b8c0", color2: "#3fa9f5", strength: 80 },
  { id: "aquilotte", name: "Le Aquilotte", color: "#5c7cfa", color2: "#ffffff", strength: 79 },
  { id: "vespe", name: "Le Vespe Gialle", color: "#ffe45c", color2: "#2a2a3a", strength: 76 },
  { id: "rondini", name: "Le Rondini Azzurre", color: "#3fa9f5", color2: "#ffffff", strength: 77 },
  { id: "gazzelle", name: "Le Gazzelle d'Oro", color: "#ffb43a", color2: "#c9412f", strength: 78 },
  { id: "farfalle", name: "Le Farfalle Blu", color: "#45d9c5", color2: "#3fa9f5", strength: 75 },
  { id: "cicogne", name: "Le Cicogne Bianche", color: "#ffffff", color2: "#8b5cf6", strength: 74 },
  { id: "sirene", name: "Le Sirene di Mare", color: "#3fa9f5", color2: "#45d9c5", strength: 72 },
  { id: "orchidee", name: "Le Orchidee Viola", color: "#8b5cf6", color2: "#f26fb1", strength: 70 },
  { id: "lumache", name: "Le Lumache Turbo", color: "#7ed957", color2: "#ffb43a", strength: 62 },
];

const DOLL_NAMES = [
  "Luna", "Stella", "Mila", "Chiara", "Viola", "Giada", "Sara", "Emma",
  "Marta", "Daria", "Nina", "Rosa", "Iris", "Cleo", "Aria", "Fiamma",
  "Perla", "Ambra", "Bianca", "Melody", "Zoe", "Kira", "Nora", "Elif",
  "Yuki", "Aisha", "Carmela", "Diletta", "Greta", "Lea", "Noemi", "Sofia",
];

const HAIR_STYLES: HairStyle[] = [
  "coda-alta", "doppie-code", "caschetto", "lungo", "chignon", "afro", "corto", "trecce",
];
const EYE_SHAPES: EyeShape[] = ["tondi", "mandorla", "luminosi"];
const BROWS: BrowShape[] = ["sottili", "folte", "arcuate"];
const MOUTHS: MouthShape[] = ["sorriso", "seria", "risata", "bocciolo"];
const PATTERNS: JerseyPattern[] = ["tinta-unita", "fascia", "strisce", "cuoricini"];
const SOCKS: SockStyle[] = ["assenti", "corti", "alti"];

// Doll di default dell'utente: kit pallavolistico navy, bianco e dettagli rosa
// coerente con la reference B+C approvata.
export function defaultDoll(name = "Luna"): DollConfig {
  return {
    name,
    skin: SKIN_TONES[1],
    body: {
      height: 1.0, shoulders: 1.0, chest: 1.0, waist: 1.0,
      hips: 1.0, legs: 1.0, arms: 1.0, head: 1.05,
    },
    face: {
      eyes: "tondi", eyeColor: EYE_COLORS[3], brows: "arcuate",
      mouth: "sorriso", blush: true, freckles: false, lashes: true,
    },
    hair: { style: "coda-alta", color: HAIR_COLORS[4] },
    outfit: {
      jersey: "#243b68", jerseyAccent: "#f7f7f2", pattern: "tinta-unita", number: 7,
      shorts: "#243b68", socks: "alti", socksColor: "#f7f7f2",
      shoes: "#f7f7f2", kneePads: true, kneePadsColor: "#243b68",
      headband: true, headbandColor: "#f26fb1", wristbands: true,
    },
  };
}

// Doll compagna default
export function defaultPartner(): DollConfig {
  const d = defaultDoll("Mila");
  d.hair = { style: "trecce", color: HAIR_COLORS[9] };
  d.outfit.jersey = "#ff5ea8";
  d.outfit.number = 11;
  d.face.mouth = "risata";
  d.face.eyeColor = EYE_COLORS[4];
  return d;
}

// Genera una doll CPU con kit della squadra
export function generateCpuDoll(rng: RNG, kit: [string, string], name?: string): DollConfig {
  return {
    name: name ?? rng.pick(DOLL_NAMES),
    skin: rng.pick(SKIN_TONES),
    body: {
      height: rng.range(0.88, 1.12),
      shoulders: rng.range(0.85, 1.2),
      chest: rng.range(0.9, 1.15),
      waist: rng.range(0.8, 1.2),
      hips: rng.range(0.85, 1.25),
      legs: rng.range(0.9, 1.15),
      arms: rng.range(0.92, 1.12),
      head: rng.range(0.9, 1.25),
    },
    face: {
      eyes: rng.pick(EYE_SHAPES),
      eyeColor: rng.pick(EYE_COLORS),
      brows: rng.pick(BROWS),
      mouth: rng.pick(MOUTHS),
      blush: rng.chance(0.5),
      freckles: rng.chance(0.3),
      lashes: rng.chance(0.6),
    },
    hair: { style: rng.pick(HAIR_STYLES), color: rng.pick(HAIR_COLORS) },
    outfit: {
      jersey: kit[0],
      jerseyAccent: kit[1],
      pattern: rng.pick(PATTERNS),
      number: randInt(1, 99),
      shorts: rng.chance(0.5) ? kit[1] : kit[0],
      socks: rng.pick(SOCKS),
      socksColor: rng.chance(0.5) ? kit[1] : kit[0],
      shoes: rng.pick(OUTFIT_COLORS),
      kneePads: rng.chance(0.75),
      kneePadsColor: rng.chance(0.6) ? "#ffffff" : kit[1],
      headband: rng.chance(0.5),
      headbandColor: kit[1],
      wristbands: rng.chance(0.4),
    },
  };
}

export function randomDollName(): string {
  return pick(DOLL_NAMES);
}

export const ALL_DOLL_NAMES = DOLL_NAMES;
export { TEAM_KITS };
