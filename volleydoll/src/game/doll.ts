// ============ Bambole low-poly procedurali + animatore ============
import * as THREE from "three";
import type { DollConfig, HairStyle } from "./types";

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, opts: { flat?: boolean; rough?: number; metal?: number } = {}) {
  // stile cartoon/umano: shading liscio ovunque (niente faccettature low-poly)
  const key = `${color}|${opts.flat ? 1 : 0}|${opts.rough ?? 0.78}|${opts.metal ?? 0}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: opts.rough ?? 0.85,
      metalness: opts.metal ?? 0,
      flatShading: false,
    });
    matCache.set(key, m);
  }
  return m;
}

// ---------- texture numeri maglia ----------
const numTexCache = new Map<string, THREE.CanvasTexture>();
function numberTexture(n: number, accent: string): THREE.CanvasTexture {
  const key = `${n}|${accent}`;
  let t = numTexCache.get(key);
  if (!t) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, 128, 128);
    g.font = "900 86px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 12;
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.strokeText(String(n), 64, 68);
    g.fillStyle = accent;
    g.fillText(String(n), 64, 68);
    t = new THREE.CanvasTexture(c);
    numTexCache.set(key, t);
  }
  return t;
}

function heartTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 64, 64);
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(32, 56);
  g.bezierCurveTo(6, 38, 4, 18, 18, 10);
  g.bezierCurveTo(27, 5, 32, 12, 32, 18);
  g.bezierCurveTo(32, 12, 37, 5, 46, 10);
  g.bezierCurveTo(60, 18, 58, 38, 32, 56);
  g.closePath();
  g.fill();
  return new THREE.CanvasTexture(c);
}

// ---------- struttura rig ----------
export interface Limb {
  group: THREE.Group; // perno spalla/anca
  sub: THREE.Group; // perno gomito/ginocchio
  len: number;
}

export interface DollRig {
  root: THREE.Group; // ai piedi
  visual: THREE.Group; // inclinazioni corpo
  torso: THREE.Group; // perno bacino
  head: THREE.Group; // perno collo
  armL: Limb;
  armR: Limb;
  legL: Limb;
  legR: Limb;
  hairSway: THREE.Group[]; // code/trecce con follow-through fisico
  headMesh: THREE.Mesh; // sfera del cranio: supporta la texture foto-volto
  faceParts: THREE.Object3D[]; // occhi/naso/bocca cartoon (nascosti col foto-volto)
  skin: string; // colore pelle: sfondo della texture e ripristino
  metrics: {
    totalHeight: number;
    hipY: number;
    shoulderY: number;
    reach: number; // portata con braccio alzato
    headCenterY: number;
    headR: number;
  };
}

const V2 = (r: number, y: number) => new THREE.Vector2(r, y);

// Profilo anatomico semplice per segmenti articolati: più volume vicino
// alle inserzioni muscolari e rastremazione progressiva verso gomiti/ginocchia.
function taperedLimbGeometry(length: number, radius: number, profile: readonly [number, number][]): THREE.LatheGeometry {
  const points = profile.map(([along, width]) => V2(radius * width, (along - 0.5) * length));
  return new THREE.LatheGeometry(points, 28);
}

// Sezione ellittica a profondità controllata: il busto ha torace e bacino
// più profondi della vita, invece della sezione circolare di un semplice tubo.
function shapedTorsoGeometry(profile: THREE.Vector2[], radialSegments = 48): THREE.BufferGeometry {
  const minY = profile[0].y;
  const maxY = profile[profile.length - 1].y;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring < profile.length; ring++) {
    const point = profile[ring];
    const t = (point.y - minY) / Math.max(0.0001, maxY - minY);
    const depth = t < 0.28 ? 0.78 : t < 0.58 ? 0.72 : t < 0.88 ? 0.84 : 0.76;
    for (let i = 0; i <= radialSegments; i++) {
      const angle = (i / radialSegments) * Math.PI * 2;
      positions.push(Math.cos(angle) * point.x, point.y, Math.sin(angle) * point.x * depth);
      uvs.push(i / radialSegments, t);
      if (ring < profile.length - 1 && i < radialSegments) {
        const a = ring * (radialSegments + 1) + i;
        const b = a + radialSegments + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function buildTorso(b: DollConfig["body"], cfg: DollConfig): { group: THREE.Group; top: number; bottom: number; shoulderW: number } {
  const L = 0.5 * b.height; // lunghezza torso
  const hipsR = 0.139 * b.hips;
  const waistR = 0.098 * b.waist;
  const chestR = 0.13 * b.chest;
  const shoulderR = 0.16 * b.shoulders;
  const pts = [
    V2(0.02, 0),
    V2(hipsR * 0.94, 0.02 * L),
    V2(hipsR, 0.08 * L),
    V2(hipsR * 0.99, 0.18 * L),
    V2(waistR * 1.04, 0.28 * L),
    V2(waistR, 0.42 * L),
    V2(chestR * 0.9, 0.6 * L),
    V2(chestR, 0.78 * L),
    V2(chestR * 0.97, 0.88 * L),
    V2(shoulderR * 0.98, 0.94 * L),
    V2(shoulderR * 0.88, 0.99 * L),
    V2(shoulderR * 0.55, L + 0.015),
    V2(0.05, L + 0.03),
  ];
  const geo = shapedTorsoGeometry(pts, 48);
  const torsoMesh = new THREE.Mesh(geo, mat(cfg.outfit.jersey, { flat: true }));
  torsoMesh.castShadow = true;

  // petto: la maglia segue la forma del busto — due sporgenze dolci ai lati,
  // leggermente accennate (reggiseno sportivo), non una palla al centro
  const busts: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const bust = new THREE.Mesh(
      new THREE.SphereGeometry(chestR * 0.22, 18, 12),
      mat(cfg.outfit.jersey, { flat: true }),
    );
    bust.scale.set(1.18, 0.88, 0.42);
    bust.position.set(s * chestR * 0.4, 0.72 * L, chestR * 0.82);
    bust.castShadow = true;
    busts.push(bust);
  }

  // colletto: raccordo maglia-collo
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(shoulderR * 0.56, shoulderR * 0.72, 0.075, 18, 1, true),
    mat(cfg.outfit.jerseyAccent, { flat: true }),
  );
  collar.position.y = L + 0.016;
  collar.castShadow = true;
  const collarPiping = new THREE.Mesh(
    new THREE.TorusGeometry(shoulderR * 0.55, 0.008, 6, 24),
    mat(cfg.outfit.jerseyAccent, { rough: 0.72 }),
  );
  collarPiping.rotation.x = Math.PI / 2;
  collarPiping.position.y = L + 0.018;

  // pantaloncini: guscio sulla parte bassa
  const shortsPts = [
    V2(0.02, 0),
    V2(hipsR * 1.06, 0.03 * L),
    V2(hipsR * 1.1, 0.12 * L),
    V2(waistR * 1.12, 0.3 * L),
    V2(waistR * 1.02, 0.34 * L),
    V2(0.02, 0.3 * L),
  ];
  const shorts = new THREE.Mesh(new THREE.LatheGeometry(shortsPts, 14), mat(cfg.outfit.shorts, { flat: true }));
  shorts.castShadow = true;

  // vita dei pantaloncini: fascia elastica che segue la curva dei fianchi
  // (leggermente svasata verso il basso, non un tubo dritto)
  const waistband = new THREE.Mesh(
    new THREE.CylinderGeometry(waistR * 1.1, waistR * 1.18, 0.034, 20, 1, true),
    mat(cfg.outfit.jerseyAccent, { flat: true }),
  );
  waistband.position.y = 0.315 * L;

  const accent = cfg.outfit.jerseyAccent;

  const g = new THREE.Group();
  g.add(torsoMesh, ...busts, shorts, waistband, collar, collarPiping);
  // torso ellittico: più profondo davanti-dietro che largo, come un corpo vero
  g.scale.z = 1.13;

  // bande laterali della maglia (come le divise vere)
  for (const s of [-1, 1]) {
    const side = new THREE.Mesh(
      new THREE.CylinderGeometry(
        chestR * 1.03, waistR * 1.1, L * 0.52, 12, 1, true,
        s > 0 ? Math.PI / 2 - 0.19 : -Math.PI / 2 - 0.19, 0.38,
      ),
      mat(accent, { flat: true }),
    );
    side.position.y = 0.58 * L;
    g.add(side);
  }

  // spalle fisse della maglia: coprono l'attacco delle braccia in ogni posa
  for (const s of [-1, 1]) {
    const pad = new THREE.Mesh(
      new THREE.SphereGeometry(shoulderR * 0.42, 18, 12),
      mat(cfg.outfit.jersey, { flat: true }),
    );
    pad.scale.set(1.22, 0.58, 0.98);
    pad.position.set(s * (shoulderR - 0.01), 0.91 * L, 0);
    pad.castShadow = true;
    g.add(pad);
  }

  // motivo maglia
  if (cfg.outfit.pattern === "fascia") {
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(chestR * 1.06, chestR * 1.06, 0.055, 10, 1, true),
      mat(accent, { flat: true }),
    );
    band.position.y = 0.64 * L;
    g.add(band);
  } else if (cfg.outfit.pattern === "strisce") {
    for (const s of [-1, 1]) {
      const stripe = new THREE.Mesh(
        new THREE.CylinderGeometry(chestR * 1.05, chestR * 1.05, L * 0.86, 4, 1, true, s > 0 ? -0.5 : 1.9, 0.42),
        mat(accent, { flat: true }),
      );
      stripe.position.y = 0.48 * L;
      stripe.rotation.y = (s * Math.PI) / 2;
      g.add(stripe);
    }
  } else if (cfg.outfit.pattern === "cuoricini") {
    const heartMat = new THREE.MeshBasicMaterial({
      map: heartTexture(accent),
      transparent: true,
      depthWrite: false,
    });
    const spots: [number, number, number][] = [
      [chestR * 0.55, 0.86 * L, 0.05],
      [-chestR * 0.62, 0.72 * L, 0.04],
      [chestR * 0.1, 0.58 * L, 0.032],
    ];
    for (const [x, y, s] of spots) {
      const h = new THREE.Mesh(new THREE.PlaneGeometry(s, s), heartMat);
      h.position.set(x, y, chestR * 1.06);
      g.add(h);
    }
  }

  // Cuciture sottili e pannelli sportivi sulla divisa.
  for (const side of [-1, 1]) {
    const seam = new THREE.Mesh(
      new THREE.CylinderGeometry(chestR * 1.012, waistR * 1.06, L * 0.68, 20, 1, true, side > 0 ? 0.08 : Math.PI + 0.08, 0.16),
      mat(accent, { rough: 0.78 }),
    );
    seam.position.set(0, 0.53 * L, 0);
    g.add(seam);
  }

  // numero petto + schiena
  const numMat = new THREE.MeshBasicMaterial({
    map: numberTexture(cfg.outfit.number, accent),
    transparent: true,
    depthWrite: false,
  });
  const chest = new THREE.Mesh(new THREE.PlaneGeometry(0.085, 0.085), numMat);
  chest.position.set(0, 0.8 * L, chestR * 1.02);
  g.add(chest);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(0.11, 0.11), numMat);
  back.position.set(0, 0.6 * L, -chestR * 1.02);
  back.rotation.y = Math.PI;
  g.add(back);

  return { group: g, top: L, bottom: 0, shoulderW: shoulderR * 2 };
}

function buildArm(cfg: DollConfig, b: DollConfig["body"], side: 1 | -1, shoulderY: number, shoulderX: number): Limb {
  const armLen = 0.62 * b.height * b.arms;
  const upper = armLen * 0.52;
  const lower = armLen * 0.44;
  const upperR = 0.048 * Math.sqrt(b.shoulders);

  const g = new THREE.Group(); // perno spalla
  g.position.set(shoulderX * side, shoulderY, 0);

  // spallina: copre l'articolazione con il busto
  const deltoid = new THREE.Mesh(
    new THREE.SphereGeometry(upperR * 1.18, 18, 12),
    mat(cfg.outfit.jersey, { flat: true }),
  );
  deltoid.scale.set(1.18, 0.72, 0.96);
  deltoid.position.y = -upperR * 0.2;
  deltoid.castShadow = true;
  g.add(deltoid);

  const upperMesh = new THREE.Mesh(
    taperedLimbGeometry(upper, upperR, [[0, 0.68], [0.12, 0.86], [0.34, 1.02], [0.62, 1.08], [0.86, 0.9], [1, 0.72]]),
    mat(cfg.skin, { rough: 0.76 }),
  );
  upperMesh.position.y = -upper / 2;
  upperMesh.castShadow = true;

  // manica
  const sleeve = new THREE.Mesh(
    taperedLimbGeometry(upper * 0.58, upperR * 1.28, [[0, 0.88], [0.18, 1.02], [0.58, 1.08], [0.86, 0.98], [1, 0.84]]),
    mat(cfg.outfit.jersey, { flat: true }),
  );
  sleeve.position.y = -upper * 0.26;
  const sleeveCuff = new THREE.Mesh(
    new THREE.TorusGeometry(upperR * 1.28, upperR * 0.12, 6, 16),
    mat(cfg.outfit.jerseyAccent, { rough: 0.78 }),
  );
  sleeveCuff.rotation.x = Math.PI / 2;
  sleeveCuff.position.y = -upper * 0.54;

  const elbow = new THREE.Group();
  elbow.position.y = -upper;

  // sfera del gomito: copre il varco quando il braccio si piega
  const elbowBall = new THREE.Mesh(
    new THREE.SphereGeometry(upperR * 0.84, 16, 12),
    mat(cfg.skin, { rough: 0.76 }),
  );
  elbowBall.scale.set(1.08, 0.82, 0.96);
  elbowBall.castShadow = true;
  elbow.add(elbowBall);

  const lowerMesh = new THREE.Mesh(
    taperedLimbGeometry(lower, upperR * 0.95, [[0, 0.64], [0.14, 0.78], [0.42, 0.92], [0.68, 0.96], [0.88, 0.78], [1, 0.58]]),
    mat(cfg.skin, { rough: 0.76 }),
  );
  lowerMesh.position.y = -lower / 2;
  lowerMesh.castShadow = true;

  // mano a muffola: palmo arrotondato + pollice, non una palla
  const hand = new THREE.Group();
  hand.position.set(0, -lower + upperR * 0.02, upperR * 0.16);
  const palm = new THREE.Mesh(
    new THREE.CapsuleGeometry(upperR * 0.68, lower * 0.17, 5, 14),
    mat(cfg.skin, { rough: 0.76 }),
  );
  palm.scale.set(1.08, 1, 0.8); // schiacciata palmo/dorso
  palm.position.y = -upperR * 0.55;
  palm.castShadow = true;
  const thumb = new THREE.Mesh(
    new THREE.CapsuleGeometry(upperR * 0.36, upperR * 0.7, 4, 12),
    mat(cfg.skin, { rough: 0.76 }),
  );
  thumb.scale.z = 0.85;
  thumb.rotation.z = side * 0.55;
  thumb.position.set(-side * upperR * 0.62, -upperR * 0.28, upperR * 0.34);
  thumb.castShadow = true;
  // Quattro dita separate, corte e leggermente sfalsate: la mano non è più
  // una semplice muffola e resta economica da animare come un unico gruppo.
  const fingers: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const spread = (i - 1.5) * upperR * 0.34;
    const fingerLength = upperR * (0.72 - Math.abs(i - 1.5) * 0.08);
    const finger = new THREE.Mesh(
      new THREE.CapsuleGeometry(upperR * 0.145, fingerLength, 4, 8),
      mat(cfg.skin, { rough: 0.76 }),
    );
    finger.position.set(spread, -upperR * (1.08 + (i === 1 || i === 2 ? 0.06 : 0)), upperR * 0.36);
    finger.rotation.z = (i - 1.5) * 0.035;
    finger.castShadow = true;
    fingers.push(finger);
  }
  hand.add(palm, thumb, ...fingers);

  // sfera del polso: raccordo avambraccio-mano
  const wristBall = new THREE.Mesh(
    new THREE.SphereGeometry(upperR * 0.74, 12, 10),
    mat(cfg.skin, { rough: 0.76 }),
  );
  wristBall.position.y = -lower * 0.96;
  wristBall.castShadow = true;

  elbow.add(lowerMesh, hand, wristBall);

  if (cfg.outfit.wristbands) {
    const wb = new THREE.Mesh(
      new THREE.CylinderGeometry(upperR * 1.05, upperR * 1.05, 0.045, 12, 1, true),
      mat(cfg.outfit.headbandColor, { flat: true }),
    );
    wb.position.y = -lower * 0.82;
    elbow.add(wb);
  }

  g.add(upperMesh, sleeve, sleeveCuff, elbow);
  return { group: g, sub: elbow, len: armLen };
}

function buildLeg(cfg: DollConfig, b: DollConfig["body"], side: 1 | -1, hipX: number, hipY: number): Limb {
  const legLen = hipY - 0.06; // fino quasi a terra
  const thigh = legLen * 0.5;
  const shin = legLen * 0.5;
  const r = 0.058 * b.hips * 0.5 + 0.032;

  const g = new THREE.Group();
  g.position.set(hipX * side, hipY, 0);

  // anca: copre l'articolazione e disegna il fianco
  const hipCap = new THREE.Mesh(
    new THREE.SphereGeometry(r * 1.12, 16, 12),
    mat(cfg.outfit.shorts, { flat: true }),
  );
  hipCap.scale.set(1.12, 0.62, 0.98);
  hipCap.position.y = -r * 0.08;
  hipCap.castShadow = true;
  g.add(hipCap);

  const thighMesh = new THREE.Mesh(taperedLimbGeometry(thigh, r, [[0, 0.68], [0.12, 0.9], [0.34, 1.12], [0.62, 1.08], [0.84, 0.88], [1, 0.7]]), mat(cfg.skin, { rough: 0.76 }));
  thighMesh.position.y = -thigh / 2;
  thighMesh.castShadow = true;

  // gamba pantaloncini + orlo in tinta
  const shortLeg = new THREE.Mesh(
    taperedLimbGeometry(thigh * 0.66, r * 1.2, [[0, 0.88], [0.18, 1.02], [0.7, 1.04], [1, 0.9]]),
    mat(cfg.outfit.shorts, { flat: true }),
  );
  shortLeg.position.y = -thigh * 0.27;
  const legHem = new THREE.Mesh(
    new THREE.CylinderGeometry(r * 1.08, r * 1.08, 0.012, 16, 1, true),
    mat(cfg.outfit.jerseyAccent, { flat: true }),
  );
  legHem.position.y = -thigh * 0.6;

  const knee = new THREE.Group();
  knee.position.y = -thigh;

  // sfera del ginocchio: copre il varco quando la gamba si piega
  const kneeBall = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.76, 16, 12),
    mat(cfg.skin, { rough: 0.76 }),
  );
  kneeBall.scale.set(1.08, 0.82, 0.96);
  kneeBall.castShadow = true;
  knee.add(kneeBall);

  const shinMesh = new THREE.Mesh(taperedLimbGeometry(shin, r * 0.95, [[0, 0.62], [0.12, 0.78], [0.34, 0.98], [0.56, 1.12], [0.78, 0.92], [1, 0.68]]), mat(cfg.skin, { rough: 0.76 }));
  shinMesh.position.y = -shin / 2;
  shinMesh.castShadow = true;

  // polpaccio: il polpaccio ha volume, non è un bastone
  const calf = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.92, 12, 9),
    mat(cfg.skin, { rough: 0.76 }),
  );
  calf.scale.set(0.92, 1.45, 1.02);
  calf.position.set(0, -shin * 0.62, -r * 0.1);
  calf.castShadow = true;
  knee.add(calf);

  // caviglia
  const ankleBall = new THREE.Mesh(
    new THREE.SphereGeometry(r * 0.68, 12, 10),
    mat(cfg.skin, { rough: 0.76 }),
  );
  ankleBall.position.set(0, -shin * 0.99, r * 0.05);
  knee.add(ankleBall);

  // scarpa arrotondata stile sneaker: corpo a capsula con punta morbida,
  // suola in rilievo — niente più parallelepipedo + sfera
  const foot = new THREE.Mesh(
    new THREE.CapsuleGeometry(r * 0.78, r * 2.45, 6, 18),
    mat(cfg.outfit.shoes, { flat: true }),
  );
  // la capsula è sdraiata in avanti: ruotata, poi schiacciata in altezza (asse z locale)
  foot.rotation.x = Math.PI / 2;
  foot.scale.set(1.08, 1, 0.86);
  foot.position.set(0, -shin + 0.038, r * 0.9);
  foot.castShadow = true;
  // suola bianca spessa, stile sneaker
  const sole = new THREE.Mesh(
    new THREE.CapsuleGeometry(r * 0.86, r * 2.55, 6, 18),
    mat("#e8e8e8", { flat: true }),
  );
  sole.rotation.x = Math.PI / 2;
  sole.scale.set(1.16, 1.02, 0.86);
  sole.position.set(0, -shin + 0.02, r * 0.95);
  sole.castShadow = true;
  // banda laterale della scarpa in tinta maglia
  const shoeStripe = new THREE.Mesh(
    new THREE.BoxGeometry(0.014, 0.04, r * 1.35),
    mat(cfg.outfit.jerseyAccent, { flat: true }),
  );
  shoeStripe.position.set(side * r * 0.8, -shin + 0.035, r * 1.15);
  const laces: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(
      new THREE.BoxGeometry(r * 0.82, 0.006, r * 0.18),
      mat("#f7f4ef", { rough: 0.82 }),
    );
    lace.position.set(0, -shin + 0.078, r * (0.58 + i * 0.28));
    laces.push(lace);
  }

  knee.add(shinMesh, foot, sole, shoeStripe, ...laces);

  // calzettoni
  if (cfg.outfit.socks !== "assenti") {
    const h = cfg.outfit.socks === "alti" ? shin * 0.92 : shin * 0.52;
    const sock = new THREE.Mesh(
      new THREE.CylinderGeometry(r * 1.0, r * 1.02, h, 14, 1, true),
      mat(cfg.outfit.socksColor, { flat: true }),
    );
    sock.position.y = -shin + h / 2 + 0.02;
    knee.add(sock);
  }
  // ginocchiere
  if (cfg.outfit.kneePads) {
    const kp = new THREE.Mesh(
      new THREE.SphereGeometry(r * 1.12, 12, 9),
      mat(cfg.outfit.kneePadsColor, { flat: true }),
    );
    kp.scale.set(1, 0.7, 1);
    knee.add(kp);
  }

  g.add(thighMesh, shortLeg, legHem, knee);
  return { group: g, sub: knee, len: legLen };
}

function buildHead(cfg: DollConfig, neckBaseY: number): { group: THREE.Group; face: THREE.Group; headR: number; faceY: number; headMesh: THREE.Mesh; parts: THREE.Object3D[] } {
  // perno alla base del collo: la testa ruota da qui (collo compreso)
  const pivot = new THREE.Group();
  // elementi del volto cartoon: nascosti quando è attiva la foto-volto
  const parts: THREE.Object3D[] = [];
  pivot.position.y = neckBaseY;

  const headR = 0.145 * cfg.body.head;
  const neckLen = headR * 0.92;
  const faceY = neckLen + headR * 0.9;

  // ---- collo ----
  const neck = new THREE.Mesh(
    taperedLimbGeometry(neckLen + 0.08, headR * 0.42, [
      [0, 1.08], [0.18, 1.0], [0.52, 0.84], [0.84, 0.78], [1, 0.84],
    ]),
    mat(cfg.skin, { rough: 0.78 }),
  );
  neck.position.y = neckLen / 2 - 0.01;
  neck.castShadow = true;
  pivot.add(neck);

  // gruppo volto: origine al centro della testa (occhi/bocca/capelli relativi a qui)
  const g = new THREE.Group();
  g.position.y = faceY;
  pivot.add(g);

  // Cranio con mandibola più stretta e zigomi leggermente più pieni.
  // La sfera mantiene UV e compatibilità con il foto-volto, ma la silhouette
  // viene modellata sui vertici per evitare l'effetto "testa a pallina".
  const headGeometry = new THREE.SphereGeometry(headR, 32, 24);
  const headPositions = headGeometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < headPositions.count; i++) {
    const x = headPositions.getX(i);
    const y = headPositions.getY(i);
    const z = headPositions.getZ(i);
    const ny = y / headR;
    const jawT = Math.max(0, Math.min(1, (ny + 1) / 0.82));
    const foreheadT = Math.max(0, Math.min(1, (ny - 0.52) / 0.48));
    const width = (0.78 + jawT * 0.22) * (1 - foreheadT * 0.035);
    const depth = 0.96 + jawT * 0.04;
    headPositions.setXYZ(i, x * width, y, z * depth);
  }
  headGeometry.computeVertexNormals();
  const headMesh = new THREE.Mesh(headGeometry, mat(cfg.skin, { rough: 0.76 }));
  headMesh.scale.set(0.97, 1.05, 0.97);
  headMesh.castShadow = true;
  g.add(headMesh);

  // mento e mascella: la testa non è più una semplice palla
  const chin = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.5, 12, 9), mat(cfg.skin, { rough: 0.76 }));
  chin.scale.set(0.88, 0.82, 0.95);
  chin.position.set(0, -headR * 0.6, headR * 0.48);
  chin.castShadow = true;
  g.add(chin);
  parts.push(chin);

  // Ponte nasale e punta: profilo delicato, leggibile anche a distanza.
  const noseBridge = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 0.1, 12, 10),
    mat(cfg.skin, { rough: 0.76 }),
  );
  noseBridge.scale.set(0.62, 1.5, 0.58);
  noseBridge.position.set(0, -headR * 0.015, headR * 0.91);
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 0.13, 12, 10),
    mat(cfg.skin, { rough: 0.76 }),
  );
  nose.scale.set(1.05, 0.82, 0.9);
  nose.position.set(0, -headR * 0.14, headR * 1.02);
  g.add(noseBridge, nose);
  parts.push(noseBridge, nose);

  // Guance morbide e raccordo mandibola: volumi sottili, non guance sferiche.
  for (const side of [-1, 1]) {
    const cheek = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 0.22, 16, 12),
      mat(cfg.skin, { rough: 0.76 }),
    );
    cheek.scale.set(1.12, 0.72, 0.42);
    cheek.position.set(side * headR * 0.52, -headR * 0.2, headR * 0.78);
    cheek.castShadow = true;
    g.add(cheek);
    parts.push(cheek);
  }

  // Orecchie con conca interna, sempre visibili anche con foto-volto.
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.18, 12, 10), mat(cfg.skin, { rough: 0.76 }));
    ear.position.set(side * headR * 0.98, 0, 0);
    ear.scale.set(0.5, 1, 0.8);
    const innerEar = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 0.105, 10, 8),
      mat("#c98782", { rough: 0.92 }),
    );
    innerEar.position.set(side * headR * 1.015, -headR * 0.015, headR * 0.025);
    innerEar.scale.set(0.3, 0.72, 0.5);
    g.add(ear, innerEar);
  }

  // ---- occhi ----
  const eyeY = headR * 0.12;
  const eyeX = headR * 0.38;
  const eyeZ = headR * 0.92;
  const eyeScaleY = cfg.face.eyes === "mandorla" ? 0.62 : 1;
  const eyeR = headR * (cfg.face.eyes === "luminosi" ? 0.25 : 0.22);
  for (const s of [-1, 1]) {
    const eye = new THREE.Group();
    eye.position.set(s * eyeX, eyeY, eyeZ);
    eye.scale.set(1, eyeScaleY, 0.62);

    const sclera = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 12, 9), mat("#ffffff"));
    const iris = new THREE.Mesh(
      new THREE.SphereGeometry(eyeR * 0.72, 16, 12),
      mat(cfg.face.eyeColor, { rough: 0.34 }),
    );
    iris.position.z = eyeR * 0.45;
    iris.scale.z = 0.4;

    // Anello limbare: definisce il contorno dell'iride e rende gli occhi
    // leggibili anche a distanza, senza ricorrere a texture o shader costosi.
    const irisRim = new THREE.Mesh(
      new THREE.TorusGeometry(eyeR * 0.66, eyeR * 0.065, 7, 24),
      mat("#30231f", { rough: 0.62 }),
    );
    irisRim.position.z = eyeR * 0.48;
    irisRim.scale.y = 0.92;

    const pupil = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.34, 12, 10), mat("#17110f"));
    pupil.position.z = eyeR * 0.68;
    pupil.scale.z = 0.4;
    const hi = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.18, 8, 6), mat("#ffffff"));
    hi.position.set(-eyeR * 0.24, eyeR * 0.26, eyeR * 0.8);

    // Palpebra superiore curva: incornicia l'occhio e lo rende meno "a pallina".
    const lidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-eyeR * 0.88, eyeR * 0.05, eyeR * 0.28),
      new THREE.Vector3(-eyeR * 0.5, eyeR * 0.55, eyeR * 0.3),
      new THREE.Vector3(0, eyeR * 0.68, eyeR * 0.31),
      new THREE.Vector3(eyeR * 0.55, eyeR * 0.48, eyeR * 0.3),
      new THREE.Vector3(eyeR * 0.88, eyeR * 0.04, eyeR * 0.26),
    ]);
    const upperLid = new THREE.Mesh(
      new THREE.TubeGeometry(lidCurve, 14, eyeR * 0.075, 6, false),
      mat("#5b4035", { rough: 0.82 }),
    );
    const lowerLidCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-eyeR * 0.84, -eyeR * 0.02, eyeR * 0.22),
      new THREE.Vector3(-eyeR * 0.42, -eyeR * 0.38, eyeR * 0.25),
      new THREE.Vector3(0, -eyeR * 0.46, eyeR * 0.26),
      new THREE.Vector3(eyeR * 0.48, -eyeR * 0.34, eyeR * 0.24),
      new THREE.Vector3(eyeR * 0.84, -eyeR * 0.01, eyeR * 0.2),
    ]);
    const lowerLid = new THREE.Mesh(
      new THREE.TubeGeometry(lowerLidCurve, 12, eyeR * 0.035, 5, false),
      mat("#9a7062", { rough: 0.9 }),
    );
    eye.add(sclera, iris, irisRim, pupil, hi, upperLid, lowerLid);
    if (cfg.face.eyes === "luminosi") {
      const hi2 = hi.clone();
      hi2.position.set(eyeR * 0.3, -eyeR * 0.1, eyeR * 0.82);
      hi2.scale.setScalar(0.7);
      eye.add(hi2);
    }
    g.add(eye);
    parts.push(eye);

    // ciglia
    if (cfg.face.lashes) {
      const lash = new THREE.Mesh(
        new THREE.BoxGeometry(eyeR * 1.7, eyeR * 0.16, eyeR * 0.3),
        mat("#2b2118"),
      );
      lash.position.set(s * eyeX, eyeY + eyeR * eyeScaleY * 0.85, eyeZ);
      lash.rotation.z = s * -0.12;
      g.add(lash);
      parts.push(lash);
    }

    // Sopracciglio scolpito con arco naturale, non un rettangolo rigido.
    const browH = cfg.face.brows === "folte" ? headR * 0.075 : headR * 0.045;
    const browCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-eyeR * 1.08, -browH * 0.12, 0),
      new THREE.Vector3(-eyeR * 0.55, browH * (cfg.face.brows === "arcuate" ? 0.72 : 0.38), 0),
      new THREE.Vector3(eyeR * 0.18, browH, 0),
      new THREE.Vector3(eyeR * 1.08, browH * 0.16, 0),
    ]);
    const brow = new THREE.Mesh(
      new THREE.TubeGeometry(browCurve, 12, browH * (cfg.face.brows === "folte" ? 0.48 : 0.34), 6, false),
      mat("#4a3728", { rough: 0.9 }),
    );
    brow.position.set(s * eyeX, eyeY + eyeR * 1.48, eyeZ * 0.96);
    if (s < 0) brow.scale.x = -1;
    g.add(brow);
    parts.push(brow);

    // blush
    if (cfg.face.blush) {
      const blushMesh = new THREE.Mesh(
        new THREE.CircleGeometry(headR * 0.15, 8),
        new THREE.MeshBasicMaterial({ color: "#ff9db4", transparent: true, opacity: 0.65 }),
      );
      blushMesh.position.set(s * headR * 0.62, -headR * 0.22, headR * 0.82);
      blushMesh.lookAt(0, -headR * 0.1, headR * 3);
      g.add(blushMesh);
      parts.push(blushMesh);
    }

    // lentiggini
    if (cfg.face.freckles) {
      for (let i = 0; i < 3; i++) {
        const fr = new THREE.Mesh(
          new THREE.CircleGeometry(headR * 0.028, 5),
          new THREE.MeshBasicMaterial({ color: "#b97b4b" }),
        );
        fr.position.set(
          s * (headR * 0.42 + i * headR * 0.11),
          -headR * 0.1 - (i % 2) * headR * 0.07,
          headR * 0.88,
        );
        g.add(fr);
        parts.push(fr);
      }
    }
  }

  // ---- bocca ----
  const mouthY = -headR * 0.42;
  const mouthZ = headR * 0.9;
  const lowerLip = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 0.085, 12, 8),
    mat("#c8797a", { rough: 0.72 }),
  );
  lowerLip.scale.set(1.55, 0.34, 0.28);
  lowerLip.position.set(0, mouthY - headR * 0.055, mouthZ * 0.99);
  g.add(lowerLip);
  parts.push(lowerLip);
  if (cfg.face.mouth === "sorriso") {
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(headR * 0.2, headR * 0.045, 6, 14, Math.PI * 0.85),
      mat("#b0503f"),
    );
    smile.position.set(0, mouthY, mouthZ);
    smile.rotation.z = Math.PI + 0.08;
    smile.scale.y = 0.8;
    g.add(smile);
    parts.push(smile);
  } else if (cfg.face.mouth === "seria") {
    const lip = new THREE.Mesh(new THREE.BoxGeometry(headR * 0.34, headR * 0.06, headR * 0.1), mat("#c96a72"));
    lip.position.set(0, mouthY, mouthZ);
    g.add(lip);
    parts.push(lip);
  } else if (cfg.face.mouth === "risata") {
    const open = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 0.19, 12, 9),
      mat("#8e3b34"),
    );
    open.position.set(0, mouthY - headR * 0.03, mouthZ * 0.94);
    open.scale.set(1, 0.85, 0.45);
    const tongue = new THREE.Mesh(
      new THREE.SphereGeometry(headR * 0.1, 6, 5),
      mat("#e58a95"),
    );
    tongue.position.set(0, mouthY - headR * 0.12, mouthZ * 0.96);
    tongue.scale.set(1, 0.5, 0.4);
    g.add(open, tongue);
    parts.push(open, tongue);
  } else {
    // bocciolo
    const o = new THREE.Mesh(
      new THREE.TorusGeometry(headR * 0.09, headR * 0.05, 5, 8),
      mat("#c96a72"),
    );
    o.position.set(0, mouthY, mouthZ);
    g.add(o);
    parts.push(o);
  }

  // ---- fascia ----
  if (cfg.outfit.headband) {
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(headR * 0.95, headR * 0.1, 6, 16),
      mat(cfg.outfit.headbandColor, { flat: true }),
    );
    band.rotation.x = Math.PI / 2;
    band.position.y = headR * 0.38;
    g.add(band);
  }

  return { group: pivot, face: g, headR, faceY, headMesh, parts };
}

function addHair(g: THREE.Group, style: HairStyle, color: string, headR: number): THREE.Group[] {
  const hm = mat(color, { flat: true, rough: 0.95 });
  // gruppi con pivot sull'attacco: il follow-through li fa oscillare
  const sway: THREE.Group[] = [];

  // cuoio capelluto: calotta
  const scalp = new THREE.Mesh(
    new THREE.SphereGeometry(headR * 1.06, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.6),
    hm,
  );
  scalp.rotation.x = -0.4;
  scalp.castShadow = true;
  g.add(scalp);

  // Ciocche scolpite sulla calotta: sottili curve in rilievo che seguono
  // il volume del cranio e danno direzione alla chioma senza texture pesanti.
  const strandColor = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.13);
  const strandMat = mat("#" + strandColor.getHexString(), { rough: 0.72 });
  if (style !== "afro") {
    const strandOffsets = [-0.62, -0.34, 0, 0.34, 0.62];
    for (const offset of strandOffsets) {
      const x = offset * headR;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(x * 0.72, headR * 0.69, headR * 0.73),
        new THREE.Vector3(x * 0.92, headR * 0.91, headR * 0.48),
        new THREE.Vector3(x, headR * 1.035, headR * 0.02),
        new THREE.Vector3(x * 0.72, headR * 0.83, -headR * 0.48),
      ]);
      const strand = new THREE.Mesh(
        new THREE.TubeGeometry(curve, 10, headR * 0.018, 5, false),
        strandMat,
      );
      strand.castShadow = true;
      g.add(strand);
    }
  }

  // frangia a tre ciocche: separate e spazzate ai lati
  const fringe = new THREE.Group();
  const bangs: THREE.Vector3[][] = [
    [
      new THREE.Vector3(-0.58 * headR, 0.78 * headR, 0.62 * headR),
      new THREE.Vector3(-0.52 * headR, 0.62 * headR, 0.82 * headR),
      new THREE.Vector3(-0.34 * headR, 0.43 * headR, 0.9 * headR),
      new THREE.Vector3(-0.18 * headR, 0.46 * headR, 0.91 * headR),
    ],
    [
      new THREE.Vector3(-0.08 * headR, 0.9 * headR, 0.62 * headR),
      new THREE.Vector3(0.04 * headR, 0.69 * headR, 0.86 * headR),
      new THREE.Vector3(0.05 * headR, 0.48 * headR, 0.94 * headR),
      new THREE.Vector3(0.02 * headR, 0.38 * headR, 0.92 * headR),
    ],
    [
      new THREE.Vector3(0.58 * headR, 0.78 * headR, 0.62 * headR),
      new THREE.Vector3(0.52 * headR, 0.62 * headR, 0.82 * headR),
      new THREE.Vector3(0.34 * headR, 0.43 * headR, 0.9 * headR),
      new THREE.Vector3(0.18 * headR, 0.46 * headR, 0.91 * headR),
    ],
  ];
  for (const points of bangs) {
    const bang = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 14, headR * 0.09, 8, false),
      hm,
    );
    bang.castShadow = true;
    fringe.add(bang);
  }

  // ciocca laterale che incornicia il viso
  const lock = (s: number, len: number, thick = 0.13) => {
    const l = new THREE.Mesh(new THREE.CapsuleGeometry(headR * thick, headR * len, 4, 12), hm);
    l.position.set(s * headR * 0.86, headR * (0.12 - len * 0.4), headR * 0.5);
    l.rotation.z = s * 0.14;
    l.rotation.x = 0.12;
    l.castShadow = true;
    return l;
  };

  // coda a segmenti affusolati con punta e curva
  const tail = (x: number, y: number, z: number, n: number, r: number) => {
    const grp = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const rr = r * (1 - i * 0.13);
      const s = new THREE.Mesh(new THREE.SphereGeometry(rr, 12, 9), hm);
      s.scale.set(1, 1.18, 1);
      s.position.set(0, -i * r * 1.02, -i * i * r * 0.06);
      s.castShadow = true;
      grp.add(s);
    }
    const tip = new THREE.Mesh(new THREE.ConeGeometry(r * 0.34, r * 0.62, 7), hm);
    tip.rotation.x = Math.PI;
    tip.position.set(0, -(n - 1) * r * 1.02 - r * 0.7, -((n - 1) * (n - 1)) * r * 0.06);
    tip.castShadow = true;
    grp.add(tip);

    // Riflesso longitudinale continuo: rende la coda una ciocca scolpita,
    // anziché una sequenza di sfere, mantenendo pochi poligoni.
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-r * 0.1, r * 0.12, r * 0.72),
      new THREE.Vector3(r * 0.08, -r * 1.4, r * 0.7),
      new THREE.Vector3(-r * 0.06, -r * 3.2, r * 0.45),
      new THREE.Vector3(r * 0.02, -(n - 1) * r * 1.02 - r * 0.6, r * 0.12),
    ]);
    const tailHighlight = new THREE.Mesh(
      new THREE.TubeGeometry(tailCurve, 18, r * 0.055, 5, false),
      strandMat,
    );
    grp.add(tailHighlight);
    grp.position.set(x, y, z);
    return grp;
  };

  // elastico / scrunchie
  const scrunchie = (x: number, y: number, z: number, r: number, rotX: number, rotZ = 0) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, r * 0.42, 8, 14), hm);
    t.position.set(x, y, z);
    t.rotation.set(rotX, 0, rotZ);
    return t;
  };

  // treccia: segmenti alternati che si intrecciano + elastici alle estremità
  const braid = (s: number) => {
    const grp = new THREE.Group();
    const n = 8;
    const r0 = headR * 0.22;
    for (let i = 0; i < n; i++) {
      const rr = r0 * (1 - i * 0.07);
      const seg = new THREE.Mesh(new THREE.SphereGeometry(rr, 10, 8), hm);
      seg.scale.set(1, 1.16, 1);
      seg.position.set(((i % 2) * 2 - 1) * rr * 0.42, -i * r0 * 1.08, 0);
      seg.castShadow = true;
      grp.add(seg);
    }
    const tieTop = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.13, 6, 5), hm);
    tieTop.position.y = headR * 0.05;
    const tie = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.1, 6, 5), hm);
    tie.position.y = -(n - 0.5) * r0 * 1.08;
    grp.add(tieTop, tie);
    // attacco esterno alla testa: la treccia pende fuori, non dentro
    grp.position.set(s * headR * 0.86, headR * 0.3, -headR * 0.52);
    grp.rotation.z = s * 0.16;
    return grp;
  };

  switch (style) {
    case "coda-alta": {
      const t1 = tail(0, headR * 0.72, -headR * 0.52, 6, headR * 0.3);
      sway.push(t1);
      g.add(
        scrunchie(0, headR * 0.88, -headR * 0.38, headR * 0.2, 0.7),
        t1,
        fringe,
        lock(-1, 0.55),
        lock(1, 0.55),
      );
      break;
    }
    case "doppie-code": {
      for (const s of [-1, 1]) {
        const t2 = tail(s * headR * 0.88, headR * 0.42, -headR * 0.18, 5, headR * 0.24);
        sway.push(t2);
        g.add(
          scrunchie(s * headR * 0.82, headR * 0.55, -headR * 0.12, headR * 0.13, 0, s * 0.9),
          t2,
        );
      }
      g.add(fringe, lock(-1, 0.5), lock(1, 0.5));
      break;
    }
    case "caschetto": {
      // cortina di ciocche verticali: caschetto a strati, non una calotta liscia
      const angles = [0.45, 0.85, 1.25, 1.7, 2.15, 2.6];
      angles.forEach((a, i) => {
        for (const s of [-1, 1]) {
          const len = 0.75 + a * 0.18 + (i % 2) * 0.18;
          const st = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.15, headR * len, 3, 7), hm);
          st.position.set(
            s * Math.sin(a) * headR * 0.96,
            headR * (0.34 - len * 0.5),
            -Math.cos(a) * headR * 0.96,
          );
          st.rotation.z = s * Math.sin(a) * 0.14;
          st.castShadow = true;
          g.add(st);
        }
      });
      // calotta superiore che copre la sommità
      const top = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.1, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
        hm,
      );
      top.rotation.x = -0.1;
      top.castShadow = true;
      // ciocche laterali che scendono fino al mento
      for (const s of [-1, 1]) {
        const flap = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.22, headR * 0.85, 3, 8), hm);
        flap.position.set(s * headR * 0.88, -headR * 0.28, headR * 0.18);
        flap.rotation.z = s * 0.1;
        flap.castShadow = true;
        g.add(flap);
      }
      // nuca
      const nape = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.5, headR * 0.5, 5, 12), hm);
      nape.position.set(0, -headR * 0.3, -headR * 0.62);
      nape.scale.set(1.5, 1, 0.7);
      g.add(top, nape, fringe);
      break;
    }
    case "lungo": {
      // chioma: cinque ciocche posteriori di lunghezza variabile,
      // raccolte in un gruppo con pivot sul capo per il follow-through
      const back = new THREE.Group();
      const backStrands: [number, number][] = [
        [-0.62, 1.7], [-0.31, 2.3], [0, 2.6], [0.31, 2.3], [0.62, 1.7],
      ];
      for (const [x, len] of backStrands) {
        const st = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.24, headR * len, 4, 12), hm);
        st.position.set(x * headR, headR * (0.05 - len * 0.42), -headR * 0.66);
        st.rotation.z = x * 0.1;
        st.castShadow = true;
        back.add(st);
      }
      sway.push(back);
      g.add(back);
      // ciocche davanti che cadono sulle spalle
      const frontL = lock(-1, 1.6, 0.16);
      frontL.position.z = headR * 0.42;
      const frontR = lock(1, 1.6, 0.16);
      frontR.position.z = headR * 0.42;
      g.add(fringe, frontL, frontR);
      break;
    }
    case "chignon": {
      const bun = new THREE.Mesh(new THREE.SphereGeometry(headR * 0.46, 14, 11), hm);
      bun.position.set(0, headR * 0.95, -headR * 0.5);
      bun.castShadow = true;
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(headR * 0.34, headR * 0.1, 8, 16), hm);
      wrap.position.set(0, headR * 0.88, -headR * 0.42);
      wrap.rotation.x = 1.1;
      g.add(bun, wrap, fringe, lock(-1, 0.5), lock(1, 0.5));
      break;
    }
    case "afro": {
      const puffs: [number, number, number, number][] = [
        [0, 0.72, -0.1, 0.62], [0.55, 0.5, -0.05, 0.5], [-0.55, 0.5, -0.05, 0.5],
        [0.38, 0.62, -0.45, 0.48], [-0.38, 0.62, -0.45, 0.48], [0, 0.6, -0.62, 0.5],
        [0.62, 0.28, -0.35, 0.42], [-0.62, 0.28, -0.35, 0.42], [0, 0.95, -0.4, 0.4],
      ];
      for (const [x, y, z, r] of puffs) {
        const p = new THREE.Mesh(new THREE.IcosahedronGeometry(headR * r, 1), hm);
        p.position.set(x * headR, y * headR, z * headR);
        p.castShadow = true;
        g.add(p);
      }
      g.add(fringe);
      break;
    }
    case "corto": {
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.05, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
        hm,
      );
      cap.rotation.x = -0.12;
      cap.castShadow = true;
      // basette
      for (const s of [-1, 1]) {
        const sb = new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.08, headR * 0.22, 3, 6), hm);
        sb.position.set(s * headR * 0.95, headR * 0.05, headR * 0.35);
        g.add(sb);
      }
      g.add(cap, fringe);
      break;
    }
    case "trecce": {
      const bl = braid(-1);
      const br = braid(1);
      sway.push(bl, br);
      g.add(bl, br, fringe, lock(-1, 0.5), lock(1, 0.5));
      break;
    }
  }
  return sway;
}

export function buildDoll(cfg: DollConfig): DollRig {
  const b = cfg.body;
  const root = new THREE.Group();
  const visual = new THREE.Group();
  root.add(visual);

  const legLen = 0.82 * b.height * b.legs;
  const hipY = legLen + 0.06;
  const torsoLen = 0.5 * b.height;
  const shoulderY = hipY + torsoLen * 0.92;
  const shoulderW = 0.16 * b.shoulders * 2;

  const torsoWrap = buildTorso(b, cfg);
  const torso = new THREE.Group();
  torso.position.y = hipY;
  torso.add(torsoWrap.group);
  visual.add(torso);

  const neckBaseY = torsoLen - 0.015;
  const hd = buildHead(cfg, neckBaseY);
  torso.add(hd.group);
  const hairSway = addHair(hd.face, cfg.hair.style, cfg.hair.color, hd.headR);

  const armL = buildArm(cfg, b, -1, shoulderY - hipY, shoulderW / 2 - 0.015);
  const armR = buildArm(cfg, b, 1, shoulderY - hipY, shoulderW / 2 - 0.015);
  torso.add(armL.group, armR.group);

  const hipX = 0.132 * b.hips * 0.55;
  const legL = buildLeg(cfg, b, -1, hipX, legLen);
  const legR = buildLeg(cfg, b, 1, hipX, legLen);
  visual.add(legL.group, legR.group);

  const headCenterY = hipY + neckBaseY + hd.faceY;
  const reach = shoulderY + armL.len + 0.05;

  return {
    root,
    visual,
    torso,
    head: hd.group,
    armL,
    armR,
    legL,
    legR,
    hairSway,
    headMesh: hd.headMesh,
    faceParts: hd.parts,
    skin: cfg.skin,
    metrics: {
      totalHeight: headCenterY + hd.headR,
      hipY,
      shoulderY,
      reach,
      headCenterY,
      headR: hd.headR,
    },
  };
}

// ============ Animatore procedurale ============

export type DollAction =
  | "none"
  | "bagher"
  | "palleggio"
  | "schiacciata"
  | "schiacciata-aria"
  | "battuta"
  | "tiro-battuta"
  | "scivolata"
  | "celebrate"
  | "delusa";

export interface AnimState {
  moveSpeed: number; // 0..1.3 (frazione della velocità max)
  moveX: number; // -1..1 componente locale destra della velocità (nel frame del corpo)
  moveZ: number; // -1..1 componente locale avanti (verso la rete)
  velY: number; // velocità verticale m/s (atterraggi, capelli)
  airborne: boolean;
  action: DollAction;
  actionTime: number; // secondi dall'inizio azione
  actionDur: number; // durata totale dell'azione
  lookYaw: number; // verso la palla (-1..1) relativo al corpo
  lookPitch: number;
}

interface Pose {
  torsoRx: number;
  torsoRz: number;
  headRx: number;
  headRy: number;
  aLx: number; // spalla asse x (avanti/indietro)
  aLz: number; // spalla asse z (apertura)
  aLe: number; // gomito
  aRx: number;
  aRz: number;
  aRe: number;
  lLx: number;
  lLe: number;
  lRx: number;
  lRe: number;
  rootY: number; // abbassamento
}

const pose = (p: Partial<Pose>): Pose => ({
  torsoRx: 0, torsoRz: 0, headRx: 0, headRy: 0,
  aLx: 0.12, aLz: 0.22, aLe: -0.25,
  aRx: -0.12, aRz: 0.22, aRe: -0.25,
  lLx: 0, lLe: 0, lRx: 0, lRe: 0,
  rootY: 0,
  ...p,
});

const POSES: Record<string, Pose> = {
  // posizione fondamentale: pronta, ginocchia morbide, mani davanti
  idle: pose({
    torsoRx: 0.1, aLx: -0.42, aRx: -0.42, aLz: 0.16, aRz: 0.16,
    aLe: -0.55, aRe: -0.55, lLe: -0.1, lRe: -0.1,
  }),
  air: pose({ aLx: -2.4, aRx: -2.2, aLz: 0.35, aRz: 0.35, lLx: -0.5, lRx: 0.3, lLe: -0.9 }),
  // --- bagher: anticipazione (carica) → piattaforma → (segue fusione a idle) ---
  bagherWind: pose({
    torsoRx: 0.48, aLx: 0.28, aRx: 0.28, aLz: -0.02, aRz: 0.02,
    aLe: -0.5, aRe: -0.5, lLx: 0.26, lRx: 0.2, lLe: -0.55, lRe: -0.55, rootY: -0.11,
  }),
  bagher: pose({ torsoRx: 0.35, aLx: -1.15, aRx: -1.15, aLz: -0.28, aRz: 0.28, aLe: -0.1, aRe: -0.1, lLx: 0.3, lRx: -0.25, lLe: -0.5, lRe: -0.5, rootY: -0.06 }),
  // --- palleggio: carica bassa → tocco sopra la testa ---
  palleggioWind: pose({
    torsoRx: 0.3, aLx: -0.55, aRx: -0.55, aLz: 0.14, aRz: 0.14,
    aLe: -0.75, aRe: -0.75, lLe: -0.35, lRe: -0.35, rootY: -0.07,
  }),
  palleggio: pose({ torsoRx: -0.12, aLx: -2.75, aRx: -2.75, aLz: 0.5, aRz: 0.5, aLe: -1.15, aRe: -1.15, rootY: -0.03 }),
  // --- schiacciata: carica → colpo → follow-through ---
  schiacciataWind: pose({ torsoRx: -0.3, aRx: 0.85, aRz: 0.5, aRe: 0, aLx: -2.6, aLz: 0.3, rootY: 0 }),
  schiacciataHit: pose({ torsoRx: 0.42, aRx: -3.05, aRz: 0.12, aRe: 0, aLx: -0.6, aLz: 0.4, rootY: 0 }),
  schiacciataFollow: pose({ torsoRx: 0.62, aRx: -1.7, aRz: 0.38, aRe: -0.25, aLx: -0.35, aLz: 0.35, torsoRz: 0.14, rootY: 0 }),
  // --- battuta: palla alzata → braccio caricato → colpo → follow-through ---
  battutaHold: pose({
    torsoRx: 0.1, torsoRz: 0.14, aLx: -1.3, aLe: -0.85, aLz: 0.2,
    aRx: 0.5, aRe: -0.35, aRz: 0.32, lLe: -0.14, lRe: -0.14,
  }),
  battutaWind: pose({
    torsoRx: -0.24, torsoRz: 0.2, aLx: -2.45, aLz: 0.28,
    aRx: 1.0, aRe: -0.3, aRz: 0.42, rootY: 0,
  }),
  battutaTiro: pose({ torsoRx: -0.1, torsoRz: 0.1, aRx: -3.0, aRz: 0.15, aLx: -1.6, aLz: 0.3, aLe: -0.3 }),
  battutaFollow: pose({ torsoRx: 0.42, torsoRz: 0.08, aRx: -1.5, aRz: 0.3, aLx: -0.5, aLe: -0.4, rootY: -0.02 }),
  scivolata: pose({ torsoRx: -0.85, rootY: -0.42, aLx: -0.8, aRx: -0.8, aLz: -0.2, aRz: 0.2, lLx: -1.15, lRx: -0.35, lLe: -0.15, lRe: -0.7 }),
  celebrate: pose({ aLx: -2.9, aRx: -2.9, aLz: 0.55, aRz: 0.55, headRx: -0.25 }),
  delusa: pose({
    torsoRx: 0.42, headRx: 0.5, aLx: 0.32, aRx: 0.32, aLz: 0.06, aRz: 0.06,
    aLe: -0.5, aRe: -0.5, lLe: -0.18, lRe: -0.18, rootY: -0.03,
  }),
};

// easing per le fasi dei colpi
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const mixInto = (t: Pose, a: Pose, b: Pose, q: number) => {
  for (const k of Object.keys(t) as (keyof Pose)[]) {
    (t as unknown as Record<string, number>)[k] =
      (a[k] as number) + ((b[k] as number) - (a[k] as number)) * q;
  }
};

export class DollAnimator {
  private runPhase = 0;
  private cur: Pose = pose({});
  private t = 0;
  // atterraggio (squash) e follow-through capelli
  private wasAir = false;
  private fallVy = 0;
  private landT = 1;
  private landForce = 0;
  private hairX = 0;
  private hairZ = 0;

  update(rig: DollRig, dt: number, st: AnimState) {
    this.t += dt;
    const sp = clamp(st.moveSpeed, 0, 1.3);
    const spd = Math.min(1, sp); // peso scalato
    const moving = sp > 0.08;

    // frequenza del passo: camminata lenta → corsa
    this.runPhase += dt * (3.4 + sp * 7.2);
    const phase = this.runPhase;

    // ---- rileva atterraggi (per lo squash) ----
    if (st.airborne) {
      this.wasAir = true;
      this.fallVy = Math.min(this.fallVy, st.velY); // la caduta più veloce
    } else {
      if (this.wasAir) {
        this.wasAir = false;
        this.landT = 0;
        this.landForce = clamp(-this.fallVy / 6.2, 0.25, 1);
      }
      this.fallVy = 0;
    }
    if (this.landT < 1) this.landT = Math.min(1, this.landT + dt / 0.26);

    // ---- posa base + fasi colpo ----
    const target = pose({});
    let base = POSES.idle;
    if (st.action === "scivolata") base = POSES.scivolata;
    else if (st.action === "celebrate") base = POSES.celebrate;
    else if (st.action === "delusa") base = POSES.delusa;
    else if (st.airborne) base = POSES.air;
    else if (st.action === "bagher") base = POSES.bagher;
    else if (st.action === "palleggio") base = POSES.palleggio;
    else if (st.action === "battuta") base = POSES.battutaWind; // palla alzata: braccio caricato
    else if (st.action === "schiacciata") base = POSES.schiacciataWind;
    Object.assign(target, base);

    // colpi con anticipazione → contatto → follow-through
    if (st.action === "bagher" || st.action === "palleggio") {
      // il contatto reale è a ~actionDur - 0.2 (v. pendingContact nel motore)
      const ct = Math.max(0.16, st.actionDur - 0.2);
      const p = st.actionTime / ct;
      const wind = st.action === "bagher" ? POSES.bagherWind : POSES.palleggioWind;
      const hit = st.action === "bagher" ? POSES.bagher : POSES.palleggio;
      if (p < 0.55) {
        mixInto(target, POSES.idle, wind, easeInOut(clamp(p / 0.55, 0, 1)));
      } else {
        mixInto(target, wind, hit, easeOutCubic(clamp((p - 0.55) / 0.45, 0, 1)));
      }
    } else if (st.action === "schiacciata-aria") {
      const p = st.actionTime / 0.16;
      if (p < 1) mixInto(target, POSES.schiacciataWind, POSES.schiacciataHit, easeOutCubic(p));
      else {
        // follow-through: il braccio prosegue oltre il colpo
        const q = easeInOut(clamp((st.actionTime - 0.16) / 0.3, 0, 1));
        mixInto(target, POSES.schiacciataHit, POSES.schiacciataFollow, q);
      }
    } else if (st.action === "tiro-battuta") {
      // parte dal braccio caricato (battutaWind, già assunto durante l'alzata)
      const q = easeOutCubic(clamp(st.actionTime / 0.13, 0, 1));
      mixInto(target, POSES.battutaWind, POSES.battutaTiro, q);
      if (st.actionTime > 0.15) {
        const q2 = easeInOut(clamp((st.actionTime - 0.15) / 0.32, 0, 1));
        mixInto(target, POSES.battutaTiro, POSES.battutaFollow, q2);
      }
    }

    // ---- locomozione: ciclo di corsa con fasi appoggio/recupero ----
    if (moving && !st.airborne && st.action !== "scivolata" && st.action !== "celebrate" && st.action !== "delusa") {
      const thighAmp = 0.16 + sp * 0.62;
      const kneeAmp = 0.5 + sp * 0.95;
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      // coseni negativi = rotazione avanti: gamba sx avanti quando sin<0
      target.lLx = s * thighAmp;
      target.lRx = -s * thighAmp;
      // ginocchia: tallone su durante il recupero avanti (piega positiva),
      // gamba distesa all'impatto — camminata/corsa vere
      target.lLe = Math.max(0, -c) * kneeAmp - 0.06;
      target.lRe = Math.max(0, c) * kneeAmp - 0.06;
      // bacino: giù all'appoggio, su nella fase di volo (2 rimbalzi/falcata)
      target.rootY = -0.012 - Math.abs(s) * 0.03 * spd;
      // inclinazione nel verso della corsa (lean avanti/indietro + appoggio laterale)
      const fwd = clamp(st.moveZ, -1, 1.3);
      const side = clamp(st.moveX, -1, 1);
      target.torsoRx = clamp(0.08 + fwd * 0.24 * spd, -0.18, 0.5);
      target.torsoRz = -side * 0.22 * spd + s * 0.045 * spd; // contro-rotazione spalle

      // braccia: pompa opposta alle gambe solo a velocità sostenuta;
      // a passi brevi restano in posizione pronta (shuffle della pallavolo)
      const pump = clamp((sp - 0.42) / 0.35, 0, 1);
      if (st.action === "none" && pump > 0) {
        const armAmp = 0.3 + sp * 0.42;
        target.aLx = lerp(target.aLx, -s * armAmp, pump);
        target.aRx = lerp(target.aRx, s * armAmp, pump);
        target.aLz = lerp(target.aLz, 0.1, pump);
        target.aRz = lerp(target.aRz, 0.1, pump);
        target.aLe = lerp(target.aLe, -(0.5 + Math.max(0, s) * 0.6), pump);
        target.aRe = lerp(target.aRe, -(0.5 + Math.max(0, -s) * 0.6), pump);
      }
    } else if (!st.airborne && st.action === "none") {
      // respiro + spostamento del peso da un piede all'altro
      target.rootY = Math.sin(this.t * 1.9) * 0.008;
      target.torsoRz = Math.sin(this.t * 0.75) * 0.04;
      target.aLz = 0.16 + Math.sin(this.t * 1.9) * 0.04;
      target.aRz = 0.16 + Math.sin(this.t * 1.9 + 0.4) * 0.04;
    }

    // ---- squash sull'atterraggio (ginocchia che assorbono) ----
    if (this.landT < 1) {
      const sq = Math.sin(Math.PI * this.landT) * this.landForce;
      target.rootY += -0.085 * sq;
      target.lLe += -0.5 * sq;
      target.lRe += -0.5 * sq;
      target.torsoRx += 0.16 * sq;
      target.aLz += 0.18 * sq;
      target.aRz += 0.18 * sq;
    }

    // ---- esultanza: saltelli; delusione: capo chino ----
    if (st.action === "celebrate" && !st.airborne) {
      target.rootY += Math.abs(Math.sin(st.actionTime * 6.2)) * 0.06;
      target.torsoRz += Math.sin(st.actionTime * 6.2) * 0.05;
    }
    if (st.action === "delusa") {
      target.headRy += Math.sin(st.actionTime * 2.2) * 0.2; // lento scuotere la testa
    }

    // ---- testa che segue la palla (compensata dal busto: sguardo stabile) ----
    target.headRy = clamp(st.lookYaw * 0.85, -1.15, 1.15);
    target.headRx = st.lookPitch * 0.5 + (base.headRx ?? 0) - target.torsoRx * 0.55;

    // ---- fusione fluida (più reattiva sui colpi) ----
    const lam = st.action === "schiacciata-aria" || st.action === "tiro-battuta" ? 26 : 14;
    for (const k of Object.keys(target) as (keyof Pose)[]) {
      const c = this.cur as unknown as Record<string, number>;
      const g = target as unknown as Record<string, number>;
      c[k] += (g[k] - c[k]) * Math.min(1, lam * dt);
    }

    // ---- applica ----
    const c = this.cur;
    rig.visual.position.y = c.rootY;
    rig.torso.rotation.x = c.torsoRx;
    rig.torso.rotation.z = c.torsoRz;
    rig.head.rotation.y = c.headRy;
    rig.head.rotation.x = c.headRx;
    rig.armL.group.rotation.x = c.aLx;
    rig.armL.group.rotation.z = -c.aLz; // positivo = apertura verso l'esterno
    rig.armL.sub.rotation.x = c.aLe;
    rig.armR.group.rotation.x = c.aRx;
    rig.armR.group.rotation.z = c.aRz;
    rig.armR.sub.rotation.x = c.aRe;
    rig.legL.group.rotation.x = c.lLx;
    rig.legL.sub.rotation.x = c.lLe;
    rig.legR.group.rotation.x = c.lRx;
    rig.legR.sub.rotation.x = c.lRe;

    // ---- follow-through di code e capelli (azioni sovrapposte) ----
    const swayX = clamp(st.moveZ * 0.4 * Math.min(1, sp + 0.35) + st.velY * 0.08, -0.5, 0.95);
    const swayZ = clamp(-st.moveX * 0.45 * Math.min(1, sp + 0.35), -0.4, 0.4) + Math.sin(phase) * 0.05 * sp;
    this.hairX += (swayX - this.hairX) * Math.min(1, 8 * dt);
    this.hairZ += (swayZ - this.hairZ) * Math.min(1, 8 * dt);
    for (const h of rig.hairSway) {
      h.rotation.x = this.hairX;
      h.rotation.z = this.hairZ;
    }
  }
}

const disposedRigs = new WeakSet<DollRig>();

export function disposeDoll(rig: DollRig) {
  disposedRigs.add(rig);
  // Il volto fotografico possiede un materiale/texture dedicati: ripristina
  // prima il materiale condiviso e libera la risorsa temporanea.
  clearPhotoFace(rig);

  const sharedMaterials = new Set<THREE.Material>(matCache.values());
  const sharedTextures = new Set<THREE.Texture>(numTexCache.values());
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  rig.root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    const materials = Array.isArray(o.material) ? o.material : [o.material];
    for (const material of materials) {
      // I materiali della palette e le texture dei numeri sono cache condivise
      // tra bambole: non vanno liberati quando si chiude una singola partita.
      if (sharedMaterials.has(material) || disposedMaterials.has(material)) continue;
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture && !sharedTextures.has(value) && !disposedTextures.has(value)) {
          value.dispose();
          disposedTextures.add(value);
        }
      }
      material.dispose();
      disposedMaterials.add(material);
    }
  });
}

// ============ Foto-volto: il viso dell'utente sulla testa della bambola ============
// La testa è una sfera con UV equirettangolari: il davanti (viso) è a u = 0.25.
// La texture 512×512 riempie lo sfondo col colore pelle e disegna il ritratto
// in un'ellisse sfumata centrata su (128, 272) — regione che sul cranio copre
// occhi (y 237), bocca (y 326) e mento. Orecchie e capelli restano 3D.

const FACE_CX = 128; // centro orizzontale della regione viso (u 0.25 × 512)
const FACE_CY = 272; // centro verticale (leggi sopra il mento)
const FACE_RX = 88; // semi-asse orizzontale
const FACE_RY = 112; // semi-asse verticale

const photoRigs = new WeakSet<DollRig>();

export function applyPhotoFace(rig: DollRig, dataUrl: string): Promise<void> {
  if (disposedRigs.has(rig)) return Promise.reject(new Error("bambola già smontata"));
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const size = 512;
      const c = document.createElement("canvas");
      c.width = size;
      c.height = size;
      const g = c.getContext("2d")!;
      // sfondo = pelle del corpo: nuca/sovracranio combaciano con braccia e collo
      g.fillStyle = rig.skin;
      g.fillRect(0, 0, size, size);

      // ritratto cover-fit dentro l'ellisse del viso
      const w = FACE_RX * 2, h = FACE_RY * 2;
      const tmp = document.createElement("canvas");
      tmp.width = w;
      tmp.height = h;
      const tg = tmp.getContext("2d")!;
      const s = Math.max(w / img.width, h / img.height);
      const dw = img.width * s, dh = img.height * s;
      tg.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      // bordo sfumato: maschera radiale ellittica (destination-in)
      tg.globalCompositeOperation = "destination-in";
      tg.save();
      tg.translate(FACE_RX, FACE_RY);
      tg.scale(1, FACE_RY / FACE_RX);
      const grad = tg.createRadialGradient(0, 0, FACE_RX * 0.5, 0, 0, FACE_RX * 1.04);
      grad.addColorStop(0, "rgba(0,0,0,1)");
      grad.addColorStop(0.72, "rgba(0,0,0,0.92)");
      grad.addColorStop(1, "rgba(0,0,0,0)");
      tg.fillStyle = grad;
      tg.fillRect(-FACE_RX, -FACE_RX, FACE_RX * 2, FACE_RX * 2);
      tg.restore();
      g.drawImage(tmp, FACE_CX - FACE_RX, FACE_CY - FACE_RY);

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;

      // sostituisce un'eventuale foto precedente senza toccare il materiale condiviso
      if (photoRigs.has(rig)) {
        const old = rig.headMesh.material as THREE.MeshStandardMaterial;
        old.map?.dispose();
        old.dispose();
      }
      rig.headMesh.material = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.72,
        metalness: 0,
        flatShading: false,
      });
      for (const o of rig.faceParts) o.visible = false;
      photoRigs.add(rig);
      resolve();
    };
    img.onerror = () => reject(new Error("immagine volto non caricabile"));
    img.src = dataUrl;
  });
}

export function clearPhotoFace(rig: DollRig) {
  if (!photoRigs.has(rig)) return;
  photoRigs.delete(rig);
  const m = rig.headMesh.material as THREE.MeshStandardMaterial;
  m.map?.dispose();
  m.dispose();
  rig.headMesh.material = mat(rig.skin, { flat: true });
  for (const o of rig.faceParts) o.visible = true;
}

export function hasPhotoFace(rig: DollRig): boolean {
  return photoRigs.has(rig);
}
