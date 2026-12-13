// ============ Pubblico realistico: spettatori umani instanziati e animati ============
// Tecnica: 4 InstancedMesh condivise (torso, testa, capelli, braccia-alzate) con
// colore per istanza. Ogni spettatore ha fase/frequenza propria: micro-sway idle,
// mormorio crescente col rally, esultanza sul punto con "ola" che scorre intorno
// agli spalti e braccia alzate per i più entusiasti.
import * as THREE from "three";
import { RNG } from "./rng";

// palette vestiti realistica: toni smorzati da stadio (jeans, grigio, blu navy,
// verde scuro, Bordeaux, kaki...) con qualche tocchio più acceso
const CLOTHES_MUTED = [
  "#3b4a63", "#5d6b7d", "#2f4b46", "#6b4a3f", "#7a2f3a", "#33506b",
  "#54636f", "#8c7b6a", "#4a3f5c", "#27354a", "#7d6b52", "#46586b",
  "#38424e", "#aa8f6b", "#5f7d6b", "#6e5a49",
];
const CLOTHES_BRIGHT = ["#c95d63", "#d9a23f", "#7fb3d5", "#b8860b", "#e8b4c8"];
const SKIN_TONES = [
  "#f6d7bd", "#f0c4a4", "#e3b08a", "#c98d63", "#a96f4c", "#8a5636", "#6b4226",
];
const HAIR_TONES = [
  "#1d1a17", "#2b2118", "#3a2a1c", "#5a3b22", "#7a5a35", "#9c7a4a",
  "#c9a86a", "#8f8f92", "#b54f2e", "#e8dcc8",
];

// unisce due capsule in un'unica geometria a V (braccia alzate) senza dipendenze
function mergedArmsGeometry(): THREE.BufferGeometry {
  const mk = (side: number) => {
    const g = new THREE.CapsuleGeometry(0.03, 0.3, 4, 8);
    g.rotateZ(side * 0.55);
    g.translate(side * 0.125, 0.28, 0);
    return g;
  };
  const a = mk(-1);
  const b = mk(1);
  const pos = [...Array.from(a.attributes.position.array), ...Array.from(b.attributes.position.array)];
  const nor = [...Array.from(a.attributes.normal.array), ...Array.from(b.attributes.normal.array)];
  const idxA = Array.from(a.index!.array);
  const off = a.attributes.position.count;
  const idxB = Array.from(b.index!.array).map((i) => i + off);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  geo.setIndex([...idxA, ...idxB]);
  a.dispose();
  b.dispose();
  return geo;
}

interface Spectator {
  x: number;
  z: number;
  fanTeam: -1 | 0 | 1; // -1 neutro, 0/1 tifoso di una squadra
  y: number; // quota del sedile
  yaw: number; // verso il campo
  pitch: number; // lieve inclinazione in avanti
  roll: number; // inclinazione laterale personale (chi si sporge, chi si stravacca)
  scale: number;
  phase: number;
  freq: number; // freq sway idle
  fidget: number; // quanto si muove quando è calmo (chi si agita, chi sonnecchia)
  enthusiasm: number; // 0..1
  gaze: number; // fase del vagare dello sguardo
  gazeAmp: number; // ampiezza sguardo (alcuni fissano il campo, altri si guardano intorno)
  olaAngle: number; // angolo intorno al centro per l'ola
  armRaise: number; // attuale 0..1 (smorzato)
  armThreshold: number; // livello di eccitazione a cui alza le braccia
  waveSeed: number; // ampiezza personale dell'ola
  shade: number; // schiaritura/scuritura per la profondità (file posteriori più scure)
}

export class CrowdSystem {
  private torso: THREE.InstancedMesh;
  private head: THREE.InstancedMesh;
  private hair: THREE.InstancedMesh;
  private arms: THREE.InstancedMesh;
  private specs: Spectator[] = [];
  private dummy = new THREE.Object3D();
  private t = 0;
  private excitement = 0.15; // livello globale 0..1
  private olaT = -1; // <0 = nessuna ola in corso
  private olaSpeed = (Math.PI * 2) / 3.2; // giro completo in ~3.2 s
  private disposables: (THREE.BufferGeometry | THREE.Material)[] = [];

  constructor(parent: THREE.Group, seed = 20261209, fanColors?: { home: string; away: string }) {
    const rng = new RNG(seed);
    const specs = this.specs;
    const home = fanColors?.home ?? null;
    const away = fanColors?.away ?? null;

    const COLS = 18;
    const AISLE = 9; // corridoio dopo la colonna 9 (posti vuoti: realismo)
    const push = (x: number, z: number, yaw: number, row: number) => {
      // occupazione realistica: file dietro un filo meno piene
      const occupancy = 0.95 - row * 0.02;
      if (rng.next() > occupancy) return;
      // curva del tifo: dietro ogni metà campo più tifosi della squadra di casa
      // di quella schierata lì (le tribune di fondo sono miste)
      const sideEnd = Math.abs(x) > 13 ? 0.22 : 0.52;
      const fanTeam: -1 | 0 | 1 = rng.next() < sideEnd ? (z < 0 ? 0 : 1) : -1;
      specs.push({
        x: x + rng.range(-0.14, 0.14),
        y: 0.73 + row * 0.55,
        z: z + rng.range(-0.12, 0.12),
        fanTeam,
        yaw: yaw + rng.range(-0.22, 0.22),
        pitch: rng.range(0.03, 0.16),
        roll: rng.range(-0.09, 0.09),
        scale: rng.range(0.88, 1.1) * (rng.next() < 0.09 ? 0.78 : 1), // qualche bambino
        phase: rng.next() * Math.PI * 2,
        freq: rng.range(0.55, 1.05),
        fidget: rng.range(0.35, 1.6),
        // i tifosi con la sciarpa si scalcano di più
        enthusiasm: fanTeam === -1 ? rng.range(0.25, 0.85) : rng.range(0.55, 1),
        gaze: rng.next() * Math.PI * 2,
        gazeAmp: rng.next() < 0.3 ? rng.range(0.15, 0.4) : 0, // qualcuno si guarda intorno
        olaAngle: Math.atan2(z, x),
        armRaise: 0,
        armThreshold: rng.range(0.22, 0.7),
        waveSeed: rng.range(0.85, 1.15),
        shade: 1 - row * 0.055, // profondità: file dietro progressivamente più scure
      });
    };

    // tribune laterali (z = ±): seguono le gradinate esistenti
    for (const sz of [-1, 1]) {
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < COLS; c++) {
          if (c === AISLE) continue;
          const x = -10.5 + c * 1.18 + (c > AISLE ? 0.5 : 0);
          push(x, sz * (13.5 + r * 1.35), sz > 0 ? Math.PI : 0, r);
        }
      }
    }
    // tribune di fondo (x = ±)
    for (const sx of [-1, 1]) {
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < COLS; c++) {
          if (c === AISLE) continue;
          const z = -9.5 + c * 1.1 + (c > AISLE ? 0.45 : 0);
          push(sx * (14 + r * 1.3), z, sx > 0 ? -Math.PI / 2 : Math.PI / 2, r);
        }
      }
    }

    const n = specs.length;
    const torsoGeo = new THREE.CapsuleGeometry(0.125, 0.3, 6, 12);
    const headGeo = new THREE.SphereGeometry(0.085, 12, 10);
    const hairGeo = new THREE.SphereGeometry(0.094, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const armsGeo = mergedArmsGeometry();
    const torsoMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    const headMat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const hairMat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
    const armsMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });

    this.torso = new THREE.InstancedMesh(torsoGeo, torsoMat, n);
    this.head = new THREE.InstancedMesh(headGeo, headMat, n);
    this.hair = new THREE.InstancedMesh(hairGeo, hairMat, n);
    this.arms = new THREE.InstancedMesh(armsGeo, armsMat, n);
    for (const m of [this.torso, this.head, this.hair, this.arms]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      parent.add(m);
    }
    this.disposables.push(torsoGeo, headGeo, hairGeo, armsGeo, torsoMat, headMat, hairMat, armsMat);

    // colori per istanza (vestiti, pelle, capelli: tutti indipendenti)
    // `shade` scurisce le file posteriori → profondità negli spalti.
    // I tifosi (fanTeam) vestono i colori della propria squadra, con leggere
    // variazioni di tono (non tutte le maglie sono identiche)
    const col = new THREE.Color();
    const pick = <T,>(arr: T[]) => arr[Math.floor(rng.next() * arr.length)];
    for (let i = 0; i < n; i++) {
      const s = specs[i];
      const sh = s.shade;
      const bright = rng.next() < 0.16;
      if (s.fanTeam === 0 && home) {
        col.set(home).multiplyScalar(rng.range(0.86, 1.05) * Math.max(sh, 0.9));
      } else if (s.fanTeam === 1 && away) {
        col.set(away).multiplyScalar(rng.range(0.86, 1.05) * Math.max(sh, 0.9));
      } else {
        col.set(bright ? pick(CLOTHES_BRIGHT) : pick(CLOTHES_MUTED)).multiplyScalar(sh);
      }
      this.torso.setColorAt(i, col);
      col.set(pick(SKIN_TONES)).multiplyScalar(Math.min(1, sh + 0.08));
      this.head.setColorAt(i, col);
      this.arms.setColorAt(i, col); // braccia con la stessa pelle della testa
      col.set(pick(HAIR_TONES)).multiplyScalar(sh);
      this.hair.setColorAt(i, col);
    }
    for (const m of [this.torso, this.head, this.hair, this.arms]) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.applyMatrices();
  }

  /** tocco di palla: il pubblico si anima un filo di più */
  pulse(amount: number) {
    this.excitement = Math.min(1, this.excitement + amount);
  }

  /** punto segnato: ola intorno agli spalti + esultanza */
  cheer() {
    this.excitement = 1;
    this.olaT = 0;
  }

  /** stato interno per debug/test */
  debugState() {
    return {
      count: this.specs.length,
      excitement: Math.round(this.excitement * 100) / 100,
      olaT: Math.round(this.olaT * 100) / 100,
      armsUp: this.specs.filter((s) => s.armRaise > 0.3).length,
      fans: [this.specs.filter((s) => s.fanTeam === 0).length, this.specs.filter((s) => s.fanTeam === 1).length],
    };
  }

  update(dt: number) {
    this.t += dt;
    // l'eccitazione decade dolcemente verso il brusio di fondo
    this.excitement += (0.14 - this.excitement) * (1 - Math.exp(-0.4 * dt));
    if (this.olaT >= 0) {
      this.olaT += dt * this.olaSpeed;
      if (this.olaT > Math.PI * 2 + 1.4) this.olaT = -1;
    }
    this.applyMatrices();
  }

  private applyMatrices() {
    const d = this.dummy;
    const ex = this.excitement;
    const t = this.t;
    for (let i = 0; i < this.specs.length; i++) {
      const s = this.specs[i];

      // sway idle: dondolio personale (chi si agita, chi sonnecchia)
      const calm = 1 - ex * 0.8; // da calmi si muove di più ognuno per conto suo
      const sway = Math.sin(t * s.freq + s.phase) * 0.05 * s.fidget * calm + Math.sin(t * 0.4 + s.gaze) * 0.02;
      const nod = Math.sin(t * s.freq * 0.7 + s.phase * 1.7) * 0.014 * s.fidget;
      // qualcuno, da calmo, si guarda intorno invece di fissare il campo
      const gaze = Math.sin(t * 0.55 + s.gaze) * s.gazeAmp * calm;

      // ola: onda che scorre intorno agli spalti: ci si alza quando il fronte
      // passa vicino al proprio angolo attorno al centro campo
      let ola = 0;
      if (this.olaT >= 0) {
        let diff = this.olaT - s.olaAngle;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        ola = Math.max(0, 1 - Math.abs(diff) / 0.75) * s.waveSeed;
      }

      // esultanza: saltelli proporzionali a entusiasmo × eccitazione globale
      const cheerAmp = ex * s.enthusiasm;
      const hop = Math.abs(Math.sin(t * 5.2 + s.phase)) * 0.11 * cheerAmp;

      const armTarget = Math.min(
        1,
        Math.max(
          ola,
          cheerAmp > s.armThreshold ? ((cheerAmp - s.armThreshold) / (1 - s.armThreshold)) * 1.35 : 0,
        ),
      );
      s.armRaise += (armTarget - s.armRaise) * 0.16;

      const stand = Math.min(1, ola * 1.2 + cheerAmp * 0.35) * 0.13; // quanto si alza dal sedile
      const bobY = stand + hop + nod;
      const lean = s.pitch + cheerAmp * 0.1 + ola * 0.12; // si sporge verso il campo

      const yaw = s.yaw + sway * 0.6;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const sc = s.scale;

      // offset locali (uniti al sedile): torso centro y 0.30, testa y 0.66 (avanti 0.03)
      const baseY = s.y + bobY;
      const place = (oy: number, oz: number, rx: number, ry: number, rz: number, k: number) => {
        d.position.set(s.x + oz * sy * sc, baseY + oy * sc, s.z + oz * cy * sc);
        d.rotation.set(lean + rx, ry, rz);
        d.scale.setScalar(sc * k);
        d.updateMatrix();
        return d.matrix;
      };

      // torso (leggermente schiacciato: persona seduta, spalle larghe)
      this.torso.setMatrixAt(i, place(0.3, 0, 0, yaw, sway + s.roll, 1));

      // testa: segue lo sway un filo di più, con il suo vagare di sguardo
      this.head.setMatrixAt(i, place(0.662, 0.03, -lean * 0.55, yaw + sway * 1.5 + gaze, sway * 0.6 + s.roll * 0.5, 1));

      // capelli: calotta sopra la testa, leggermente inclinata all'indietro
      this.hair.setMatrixAt(i, place(0.702, -0.012, -0.3 - lean * 0.55, yaw + sway * 1.5 + gaze, sway * 0.6 + s.roll * 0.5, 1));

      // braccia alzate a V: compaiono solo quando armRaise > 0 (scala → 0)
      const a = s.armRaise;
      this.arms.setMatrixAt(i, place(0.52, 0, 0, yaw, s.roll, a));
    }
    this.torso.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.hair.instanceMatrix.needsUpdate = true;
    this.arms.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.torso.removeFromParent();
    this.head.removeFromParent();
    this.hair.removeFromParent();
    this.arms.removeFromParent();
    for (const d of this.disposables) d.dispose();
  }
}
