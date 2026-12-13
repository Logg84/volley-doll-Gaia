// ============ Costanti: campo regolamentare, fisica, palette ============

// Campo: 1 unità = 1 metro. Asse z = lunghezza (reti a z=0), asse x = larghezza.
export const COURT = {
  halfLength: 9, // fondo a z = ±9
  halfWidth: 4.5, // bande laterali a x = ±4.5
  netHeight: 2.24, // altezza rete ufficiale
  antennaX: 4.5, // antenne alle bande laterali
  attackLine: 3, // linea d'attacco a 3 m dalla rete
  zoneMargin: 5.5, // quanto ci si può allontanare dal campo (zona libera)
};

export const PHYS = {
  gravity: 9.81,
  ballRadius: 0.18, // palla oversize: facile da vedere e seguire (≈ diametro 36 cm)
  ballDrag: 0.06, // resistenza lineare dell'aria (1/s)
  restitution: 0.42,
  // giocatore
  playerAccel: 30,
  playerMaxSpeed: 6.1,
  playerFriction: 9.0,
  jumpVelocity: 4.4, // balzo ~0.98 m
  slideImpulse: 5.4,
  slideDuration: 0.5,
  slideCooldown: 1.4,
  slideRecover: 0.38,
  // contatti palla
  reachRagierHorizontal: 1.0,
  contactWindow: 0.34, // finestra utile in anticipo per il tocco assistito
};

export const RULES = {
  setPoints: 25,
  tieBreakPoints: 15,
  advantage: 2,
  setsToWin: 3, // best of 5
  maxTeamTouches: 3,
  tbCourtSwapAt: 8,
};

export const SKIN_TONES = [
  "#ffe0c7",
  "#f7cfa8",
  "#eeb98a",
  "#d99e6b",
  "#b97b4b",
  "#935d38",
  "#6f4429",
  "#4e2f1c",
];

export const HAIR_COLORS = [
  "#2b2118",
  "#4a2f1d",
  "#6e4326",
  "#9c6b33",
  "#c98f3f",
  "#e8c46a",
  "#b5b8c0",
  "#f2e9dc",
  "#a33b2e",
  "#d4527e",
  "#7a4fd0",
  "#3f9e6e",
];

export const EYE_COLORS = [
  "#3d2b1f",
  "#5a3d23",
  "#2e6e4e",
  "#3a6ea5",
  "#6a4fa3",
  "#8a8f98",
  "#b0702e",
  "#38b2c4",
];

export const OUTFIT_COLORS = [
  "#ff5ea8",
  "#ff7a5c",
  "#ffb43a",
  "#ffe45c",
  "#7ed957",
  "#3fca6e",
  "#45d9c5",
  "#3fa9f5",
  "#5c7cfa",
  "#8b5cf6",
  "#c364f5",
  "#f26fb1",
  "#ffffff",
  "#2a2a3a",
  "#576375",
  "#c9412f",
];

// Palette kit per le squadre CPU (maglia, accent)
export const TEAM_KITS: [string, string][] = [
  ["#c9412f", "#ffe45c"],
  ["#3fa9f5", "#ffffff"],
  ["#3fca6e", "#1d3557"],
  ["#8b5cf6", "#ffb43a"],
  ["#ff7a5c", "#2a2a3a"],
  ["#45d9c5", "#c9412f"],
  ["#ffe45c", "#5c7cfa"],
  ["#f26fb1", "#ffffff"],
  ["#576375", "#ff5ea8"],
  ["#7ed957", "#8b5cf6"],
  ["#ffb43a", "#3fa9f5"],
  ["#2a2a3a", "#ffe45c"],
];

export const DIFFICULTY_SETTINGS = {
  // velocità in m/s: ridotte ancora (~30% vs originali) perché la palla arrivi leggibile
  facile: { reaction: 0.5, error: 0.24, speed: 4.6, serveSpeed: [5.5, 7.5], spikeSpeed: [5.5, 7.0] },
  normale: { reaction: 0.3, error: 0.12, speed: 5.5, serveSpeed: [7, 9.5], spikeSpeed: [7, 9.5] },
  difficile: { reaction: 0.16, error: 0.05, speed: 6.2, serveSpeed: [8, 10.5], spikeSpeed: [9.5, 12.5] },
} as const;
