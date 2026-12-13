// ============ Arena: campo regolamentare, rete, spalti, luci ============
import * as THREE from "three";
import { COURT, PHYS } from "./constants";
import { CrowdSystem } from "./crowd";

export interface Arena {
  group: THREE.Group;
  netMesh: THREE.Mesh;
  crowd: CrowdSystem;
  dispose: () => void;
}

function line(w: number, h: number, d: number, x: number, y: number, z: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(w, 0.008, d),
    new THREE.MeshBasicMaterial({ color: "#f4f6f8" }),
  );
  m.position.set(x, y, z);
  return m;
}

/** Texture procedurale per il parquet: evita superfici piatte senza asset esterni. */
function buildWoodFloorTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Impossibile creare la texture del parquet");

  const palette = ["#9a6038", "#a96c40", "#b47748", "#8e5734", "#ad7044", "#99613b"];
  ctx.fillStyle = "#98613b";
  ctx.fillRect(0, 0, size, size);

  const plankH = 64;
  for (let row = 0; row < size / plankH; row++) {
    const y = row * plankH;
    const offset = row % 2 === 0 ? 0 : -128;
    let x = offset;
    let segment = 0;
    while (x < size) {
      const widths = [250, 190, 280, 220, 160];
      const width = widths[(row * 3 + segment) % widths.length];
      const left = x;
      const color = palette[(row * 5 + segment * 2) % palette.length];
      ctx.fillStyle = color;
      ctx.fillRect(left + 1, y + 1, width - 2, plankH - 2);

      // Venature leggere e irregolari, quasi invisibili a distanza di gioco.
      ctx.strokeStyle = "rgba(54, 28, 14, 0.10)";
      ctx.lineWidth = 1;
      for (let grain = 0; grain < 5; grain++) {
        const gy = y + 9 + grain * 10 + ((row + segment + grain) % 4);
        ctx.beginPath();
        ctx.moveTo(left + 8, gy);
        ctx.bezierCurveTo(left + width * 0.28, gy - 3, left + width * 0.66, gy + 3, left + width - 8, gy);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(255, 218, 164, 0.12)";
      ctx.fillRect(left + 2, y + 2, width - 4, 2);
      ctx.fillStyle = "rgba(36, 18, 8, 0.22)";
      ctx.fillRect(left + 1, y + plankH - 3, width - 2, 2);

      x += width;
      segment++;
    }
    ctx.fillStyle = "rgba(45, 25, 14, 0.35)";
    ctx.fillRect(0, y, size, 2);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2.4);
  texture.anisotropy = 4;
  return texture;
}

export function buildArena(fanColors?: { home: string; away: string }): Arena & { ball: THREE.Mesh } {
  const g = new THREE.Group();
  const disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];

  // ---- parquet palestra: tavole e venature procedurali ----
  const woodTex = buildWoodFloorTexture();
  const hallMat = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    map: woodTex,
    roughness: 0.78,
    metalness: 0.015,
  });
  const hall = new THREE.Mesh(new THREE.BoxGeometry(46, 0.3, 56), hallMat);
  hall.position.y = -0.16;
  hall.receiveShadow = true;
  g.add(hall);
  disposables.push(hall.geometry, hallMat, woodTex);

  // ---- campo: superficie blu con zone d'attacco più chiare ----
  const courtMat = new THREE.MeshStandardMaterial({ color: "#3d7bd6", roughness: 0.8 });
  const court = new THREE.Mesh(
    new THREE.BoxGeometry(COURT.halfWidth * 2, 0.02, COURT.halfLength * 2),
    courtMat,
  );
  court.position.y = 0.01;
  court.receiveShadow = true;
  g.add(court);
  disposables.push(court.geometry, courtMat);

  for (const s of [-1, 1]) {
    const zoneMat = new THREE.MeshStandardMaterial({ color: "#5a95e4", roughness: 0.8 });
    const zone = new THREE.Mesh(
      new THREE.BoxGeometry(COURT.halfWidth * 2, 0.012, COURT.attackLine),
      zoneMat,
    );
    zone.position.set(0, 0.021, s * (COURT.halfLength - COURT.attackLine / 2));
    zone.receiveShadow = true;
    g.add(zone);
    disposables.push(zone.geometry, zoneMat);
  }

  // ---- linee (5 cm) ----
  const lw = 0.05;
  const y = 0.03;
  // linee di fondo
  g.add(line(COURT.halfWidth * 2, 1, lw, 0, y, -COURT.halfLength));
  g.add(line(COURT.halfWidth * 2, 1, lw, 0, y, COURT.halfLength));
  // linee laterali
  g.add(line(lw, 1, COURT.halfLength * 2, -COURT.halfWidth, y, 0));
  g.add(line(lw, 1, COURT.halfLength * 2, COURT.halfWidth, y, 0));
  // linee d'attacco
  for (const s of [-1, 1]) {
    const z = s * (COURT.halfLength - COURT.attackLine);
    g.add(line(COURT.halfWidth * 2, 1, lw, 0, y, z));
  }

  // ---- rete ----
  const netGroup = new THREE.Group();
  const netH = COURT.netHeight;

  // bande bianche laterali (nastro ai bordi)
  const bandMat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.7 });
  for (const s of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.06, netH, 0.06), bandMat);
    band.position.set(s * COURT.halfWidth, netH / 2, 0);
    band.castShadow = true;
    netGroup.add(band);
  }
  // nastro superiore bianco (ben visibile sulla rete nera)
  const topBand = new THREE.Mesh(
    new THREE.BoxGeometry(COURT.halfWidth * 2, 0.12, 0.08),
    new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6 }),
  );
  topBand.position.set(0, netH, 0);
  topBand.castShadow = true;
  netGroup.add(topBand);

  // maglia della rete: NERA (più visibile sul campo chiaro, look classico)
  const netCanvas = document.createElement("canvas");
  netCanvas.width = 128;
  netCanvas.height = 64;
  const nctx = netCanvas.getContext("2d")!;
  // velo scuro semitrasparente: da lontano la rete si legge come superficie nera,
  // da vicino si vede comunque il campo attraverso (alpha 0.34)
  nctx.fillStyle = "rgba(17,19,26,0.34)";
  nctx.fillRect(0, 0, 128, 64);
  nctx.strokeStyle = "rgba(10,12,16,0.98)";
  nctx.lineWidth = 2.5;
  for (let x = 0; x <= 128; x += 10) {
    nctx.beginPath();
    nctx.moveTo(x, 0);
    nctx.lineTo(x, 64);
    nctx.stroke();
  }
  for (let y2 = 0; y2 <= 64; y2 += 10) {
    nctx.beginPath();
    nctx.moveTo(0, y2);
    nctx.lineTo(128, y2);
    nctx.stroke();
  }
  const netTex = new THREE.CanvasTexture(netCanvas);
  netTex.wrapS = THREE.RepeatWrapping;
  netTex.wrapT = THREE.RepeatWrapping;
  netTex.repeat.set(9, 4);
  const netMat = new THREE.MeshBasicMaterial({
    map: netTex,
    transparent: true,
    opacity: 0.95,
    side: THREE.DoubleSide,
  });
  const netMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT.halfWidth * 2, netH),
    netMat,
  );
  netMesh.position.set(0, netH / 2, 0);
  netGroup.add(netMesh);
  disposables.push(netTex, netMat, netMesh.geometry);

  // antenne (aste rosso/bianco)
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 1.8, 6),
      new THREE.MeshStandardMaterial({ color: "#e63946" }),
    );
    ant.position.set(s * COURT.halfWidth, netH + 0.85, 0);
    netGroup.add(ant);
  }

  // pali rete
  const poleMat = new THREE.MeshStandardMaterial({ color: "#4a5060", roughness: 0.5, metalness: 0.4 });
  for (const s of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, netH + 0.6, 8), poleMat);
    pole.position.set(s * (COURT.halfWidth + 0.55), (netH + 0.6) / 2, 0);
    pole.castShadow = true;
    netGroup.add(pole);
  }
  g.add(netGroup);
  disposables.push(bandMat, poleMat);

  // ---- cartelloni pubblicitari ----
  const adColors = ["#ff5ea8", "#45d9c5", "#ffb43a", "#5c7cfa"];
  const adTexts = ["VOLLEYDOLLS", "BAGHER&CO", "SPIKE+", "DOLL SPORT"];
  for (const sz of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const c = document.createElement("canvas");
      c.width = 512;
      c.height = 96;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = adColors[(i + (sz > 0 ? 1 : 0)) % 4];
      ctx.fillRect(0, 0, 512, 96);
      ctx.font = "700 44px system-ui, sans-serif";
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(adTexts[(i + (sz > 0 ? 1 : 0)) % 4], 256, 52);
      const tex = new THREE.CanvasTexture(c);
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 0.75, 0.12),
        new THREE.MeshBasicMaterial({ map: tex }),
      );
      board.position.set(-8 + i * 8, 0.42, sz * (COURT.halfLength + 2.6));
      if (sz > 0) board.rotation.y = Math.PI;
      g.add(board);
      disposables.push(tex);
    }
  }

  // ---- tribune con pubblico realistico (vedi crowd.ts) ----
  const crowd = new CrowdSystem(g, 20261209, fanColors);

  // gradinate
  const standMat = new THREE.MeshStandardMaterial({ color: "#3a3f52", roughness: 0.95 });
  for (const side of [-1, 1]) {
    for (let row = 0; row < 5; row++) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(24, 0.55, 1.35), standMat);
      step.position.set(0, 0.48 + row * 0.55, side * (13.5 + row * 1.35));
      g.add(step);
    }
    for (const sx of [-1, 1]) {
      for (let row = 0; row < 5; row++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 13), standMat);
        step.position.set(sx * (14 + row * 1.3), 0.48 + row * 0.55, 0);
        g.add(step);
      }
    }
  }
  disposables.push(standMat);

  // gradinate: corrimano e primi gradini più chiari (spalle della tribuna)
  const railMat = new THREE.MeshStandardMaterial({ color: "#8a93a8", roughness: 0.6, metalness: 0.3 });
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(24.5, 0.06, 0.06), railMat);
    rail.position.set(0, 1.28, side * 13.1);
    g.add(rail);
  }
  for (const sx of [-1, 1]) {
    const rail2 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 13.6), railMat);
    rail2.position.set(sx * 13.6, 1.28, 0);
    g.add(rail2);
  }
  disposables.push(railMat);

  // ---- palla ----
  const ballCanvas = document.createElement("canvas");
  ballCanvas.width = 128;
  ballCanvas.height = 64;
  const bctx = ballCanvas.getContext("2d")!;
  bctx.fillStyle = "#fff8f0";
  bctx.fillRect(0, 0, 128, 64);
  bctx.fillStyle = "#ff7ab8";
  for (let i = 0; i < 3; i++) {
    bctx.beginPath();
    bctx.arc(21 + i * 43, 32, 14, 0, Math.PI * 2);
    bctx.fill();
  }
  bctx.strokeStyle = "#e8d9c5";
  bctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    bctx.beginPath();
    bctx.moveTo(i * 32, 0);
    bctx.lineTo(i * 32, 64);
    bctx.stroke();
  }
  const ballTex = new THREE.CanvasTexture(ballCanvas);
  // palla più grande e liscia: facile da seguire a vista (raggio = PHYS.ballRadius)
  const ballGeo = new THREE.SphereGeometry(PHYS.ballRadius, 20, 14);
  const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.55 });
  const ball = new THREE.Mesh(ballGeo, ballMat);
  ball.castShadow = true;
  g.add(ball);
  disposables.push(ballTex, ballGeo, ballMat);

  const arena: Arena & { ball: THREE.Mesh } = {
    group: g,
    netMesh,
    crowd,
    ball,
    dispose: () => {
      crowd.dispose();

      // Raccoglie anche le risorse dei mesh di supporto (linee, antenne,
      // tabelloni, ecc.) che non erano tutte presenti nell'array manuale.
      // I Set impediscono dispose ripetuti per materiali/texture condivisi.
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      const textures = new Set<THREE.Texture>();
      for (const d of disposables) {
        if (d instanceof THREE.BufferGeometry) geometries.add(d);
        else if (d instanceof THREE.Material) materials.add(d);
        else if (d instanceof THREE.Texture) textures.add(d);
      }
      g.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry instanceof THREE.BufferGeometry) geometries.add(mesh.geometry);
        const meshMaterials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const material of meshMaterials) {
          materials.add(material);
          for (const value of Object.values(material)) {
            if (value instanceof THREE.Texture) textures.add(value);
          }
        }
      });
      for (const geometry of geometries) geometry.dispose();
      for (const texture of textures) texture.dispose();
      for (const material of materials) material.dispose();
    },
  };
  return arena;
}

export type ArenaWithBall = ReturnType<typeof buildArena>;

// ============ Marcatore di atterraggio (cerchietto a terra) ============
// Mostra dove finirà la palla in volo: anello sul punto di caduta +
// anello che si contrae col tempo + percorso puntinato a terra che copre
// TUTTO il volo: dal punto del tocco (sotto la giocatrice) al cerchietto.
const MARKER_Y = 0.05; // sopra le linee del campo (top linee = 0.034)

export interface LandingMarker {
  group: THREE.Group;
  show(
    x: number,
    z: number,
    tLeft: number,
    // punto del TOCCO (dove la giocatrice ha colpito la palla): il percorso
    // puntinato parte da lì, attraversa il campo e i personaggi e finisce
    // nel cerchietto di atterraggio
    launchX: number,
    launchZ: number,
    // proiezione a terra della palla in questo momento: i puntini già
    // sorvolati si spengono, quelli da percorrere restano pieni
    ballX: number,
    ballZ: number,
    kind: "mine" | "opp" | "out",
  ): void;
  hide(): void;
  tick(dt: number): void;
  dispose(): void;
  // inizio effettivo del tracciato puntinato, coda compresa: resta un po'
  // DIETRO il punto del tocco, sotto i piedi della giocatrice che ha colpito
  // (per debug hook e test)
  trailStart(): { x: number; z: number } | null;
}

export function buildLandingMarker(): LandingMarker {
  const g = new THREE.Group();
  g.visible = false;
  g.renderOrder = 5;
  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  const outerMat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
    depthTest: false, // overlay broadcast: visibile anche ATTRAVERSO la rete
  });
  const innerMat = new THREE.MeshBasicMaterial({
    color: "#ffd166",
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    depthTest: false, // overlay broadcast: visibile anche ATTRAVERSO la rete
  });
  const dotMat = new THREE.MeshBasicMaterial({
    color: "#ffd166",
    transparent: true,
    opacity: 1,
    depthWrite: false,
    depthTest: false, // overlay broadcast: visibile anche ATTRAVERSO la rete
  });
  const trailMat = new THREE.MeshBasicMaterial({
    color: "#ffd166",
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    depthTest: false, // overlay broadcast: visibile anche ATTRAVERSO la rete
  });

  // geometrie già ruotate piatte (piano XZ). Ring generoso (~1,4 m di diametro):
  // leggibile anche sulla metà opposta, dove la prospettiva lo rimpicciolisce.
  const outerGeo = new THREE.RingGeometry(0.55, 0.68, 56).rotateX(-Math.PI / 2);
  const innerGeo = new THREE.RingGeometry(0.78, 1.0, 56).rotateX(-Math.PI / 2);
  const dotGeo = new THREE.CircleGeometry(0.11, 24).rotateX(-Math.PI / 2);
  const trailGeo = new THREE.CircleGeometry(0.11, 14).rotateX(-Math.PI / 2);

  const outer = new THREE.Mesh(outerGeo, outerMat);
  const inner = new THREE.Mesh(innerGeo, innerMat);
  const dot = new THREE.Mesh(dotGeo, dotMat);
  inner.position.y = 0.002;
  dot.position.y = 0.004;

  // il tracciato copre TUTTO il volo, coda sotto la giocatrice compresa:
  // uno ogni ~0.8 m (max 20)
  const TRAIL_N = 20;
  // quanto il tracciato sporge DIETRO il punto del tocco: i puntini entrano
  // sotto i piedi della giocatrice e la attraversano (overlay depthTest:false
  // → visibili anche sulle sue gambe), poi corrono fino al cerchietto
  const TRAIL_BACK = 0.55;
  const trail = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_N);
  trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trail.frustumCulled = false;
  const tmpColor = new THREE.Color();

  g.add(outer, inner, dot, trail);
  disposables.push(outerGeo, innerGeo, dotGeo, trailGeo, outerMat, innerMat, dotMat, trailMat);

  const COLORS: Record<"mine" | "opp" | "out", number> = {
    mine: 0xffd166, // ambra: sta per cadere nel nostro campo
    opp: 0x6fe3ff, // ciano: diretta nel campo avversario
    out: 0xff5e7a, // rosa: finirà fuori
  };

  let pulse = 0;
  const dummy = new THREE.Object3D();
  let lastStart: { x: number; z: number } | null = null;

  return {
    group: g,
    trailStart() {
      return lastStart ? { x: lastStart.x, z: lastStart.z } : null;
    },
    show(x, z, tLeft, launchX, launchZ, ballX, ballZ, kind) {
      // l'anello esterno resta BIANCO (lettura garantita sul campo blu);
      // il colore indica la direzione: ambra = nostro campo, ciano = loro,
      // rosa = fuori. (Prima l'intero ring era colorato e si confondeva
      // con i cartelloni pubblicitari dell'arena.)
      const c = COLORS[kind];
      innerMat.color.setHex(c);
      dotMat.color.setHex(c);
      trailMat.color.setHex(c);
      g.visible = true;
      g.position.set(x, MARKER_Y, z);

      // anello che si contrae man mano che la palla si avvicina (0.72 → 0.16)
      const k = Math.min(1, Math.max(0, tLeft / 1.5));
      const s = 0.16 + 0.56 * k;
      inner.scale.set(s, 1, s);
      innerMat.opacity = 0.45 + 0.55 * (1 - k);

      // percorso puntinato a terra: il tracciato NON parte dal tocco ma da
      // TRAIL_BACK metri DIETRO, cioè da sotto i piedi della giocatrice che
      // ha colpito → la riga di puntini la attraversa visibilmente (overlay:
      // si legge anche sulle sue gambe) e poi corre fino al cerchietto.
      // I puntini già sorvolati dalla palla si spengono, quelli ancora da
      // percorrere restano a piena luminosità.
      const dx = x - launchX;
      const dz = z - launchZ;
      const len = Math.hypot(dx, dz);
      let n = 0;
      let sx = launchX;
      let sz = launchZ;
      let fEnd = 0;
      // avanzamento della palla lungo il tracciato ESTESO (0 = coda sotto la
      // giocatrice, 1 = atterraggio)
      let sBall = 1;
      if (len >= 0.5) {
        const ux = dx / len;
        const uz = dz / len;
        // coda: TRAIL_BACK metri dietro il tocco, in direzione OPPOSTA al volo
        sx = launchX - ux * TRAIL_BACK;
        sz = launchZ - uz * TRAIL_BACK;
        const total = len + TRAIL_BACK;
        n = Math.min(TRAIL_N, Math.max(2, Math.round(total / 0.8)));
        // ultimo puntino appena fuori dall'anello bianco (raggio esterno 0.68)
        fEnd = Math.max(0.5, 1 - 0.78 / total);
        sBall = Math.min(1, Math.max(0, ((ballX - sx) * ux + (ballZ - sz) * uz) / total));
      }
      lastStart = { x: sx, z: sz };
      for (let i = 0; i < TRAIL_N; i++) {
        if (i < n) {
          // 0 = primo puntino SOTTO la giocatrice (coda), fEnd = bordo anello
          const f = (i / (n - 1)) * fEnd;
          // coordinate LOCALI al gruppo (che sta sul punto di atterraggio)
          dummy.position.set(sx + (x - sx) * f - x, 0.006, sz + (z - sz) * f - z);
          // il puntino d'ORIGINE (i=0, sotto i piedi di chi ha colpito) resta
          // sempre pieno e un filo più grande: è l'ancora della traiettoria
          // sul personaggio — anche quando è già tutto il resto è spento
          dummy.scale.setScalar(i === 0 ? 1.2 : 1);
          // dietro la palla → spento (0.42), davanti → pieno (1), con rampa morbida
          const b = i === 0 ? 1 : 0.42 + 0.58 * Math.min(1, Math.max(0, (f - sBall) / 0.08 + 0.5));
          tmpColor.setRGB(b, b, b);
          trail.setColorAt(i, tmpColor);
        } else {
          dummy.position.set(0, -10, 0); // nascosto sotto il pavimento
          dummy.scale.setScalar(0.0001);
        }
        dummy.updateMatrix();
        trail.setMatrixAt(i, dummy.matrix);
      }
      trail.instanceMatrix.needsUpdate = true;
      if (trail.instanceColor) trail.instanceColor.needsUpdate = true;
    },
    hide() {
      g.visible = false;
    },
    tick(dt) {
      pulse += dt;
      // respiro leggero dell'anello esterno: sempre LUMINOSO (0.85..1),
      // mai spento — il ring deve restare ben leggibile sul campo
      outerMat.opacity = 0.85 + 0.15 * (0.5 + 0.5 * Math.sin(pulse * 6));
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface PlayerRing {
  group: THREE.Group;
  update(x: number, z: number): void;
  tick(dt: number): void;
  dispose(): void;
}

// Cerchietto "sei tu" sotto la giocatrice dell'utente: anello tratteggiato
// bianco che ruota piano e attraversa il personaggio (visibile anche DAVANTI
// alle sue gambe). Da lontano/TV dice a colpo d'occhio quale bambola comandi;
// quando il cerchietto di atterraggio arriva sotto di te, sei in posizione.
export function buildPlayerRing(): PlayerRing {
  const g = new THREE.Group();
  g.visible = false;
  g.renderOrder = 4;
  const mat = new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    depthTest: false, // overlay: attraversa la giocatrice, si legge sempre
  });
  const disposables: (THREE.BufferGeometry | THREE.Material)[] = [mat];

  // anello tratteggiato: 12 archi corti (leggibile e distinto dal cerchietto
  // pieno dell'atterraggio)
  const SEG = 12;
  const arc = (Math.PI * 2) / SEG;
  for (let i = 0; i < SEG; i++) {
    const geo = new THREE.RingGeometry(0.34, 0.47, 6, 1, i * arc, arc * 0.52);
    geo.rotateX(-Math.PI / 2);
    g.add(new THREE.Mesh(geo, mat));
    disposables.push(geo);
  }

  let pulse = 0;
  return {
    group: g,
    update(x, z) {
      g.visible = true;
      g.position.set(x, 0.045, z);
    },
    tick(dt) {
      pulse += dt;
      g.rotation.y += dt * 0.9; // lenta rotazione: vita senza distrarre
      mat.opacity = 0.68 + 0.22 * (0.5 + 0.5 * Math.sin(pulse * 3.2));
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

export function buildLights(scene: THREE.Scene) {
  // Luce ambiente morbida: mantiene leggibili anche i dettagli in ombra.
  scene.add(new THREE.HemisphereLight(0xe5edff, 0x78624f, 0.9));

  // Key light calda dall'alto: definisce volumi, volti e pieghe delle divise.
  const key = new THREE.DirectionalLight(0xfff0dc, 1.6);
  key.position.set(8, 16, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -16;
  key.shadow.camera.right = 16;
  key.shadow.camera.top = 18;
  key.shadow.camera.bottom = -18;
  key.shadow.camera.far = 45;
  scene.add(key);

  // Fill fredda frontale + rim posteriore: separano le giocatrici dallo sfondo.
  const fill = new THREE.DirectionalLight(0xc5d9ff, 0.58);
  fill.position.set(-10, 10, -8);
  scene.add(fill);

  const rim = new THREE.DirectionalLight(0xb8c9ff, 0.72);
  rim.position.set(-7, 11, -18);
  scene.add(rim);

  // Rimbalzo caldo molto leggero sul lato campo, senza nuove ombre dinamiche.
  const bounce = new THREE.DirectionalLight(0xffd5ad, 0.22);
  bounce.position.set(0, 5, 14);
  scene.add(bounce);
}
