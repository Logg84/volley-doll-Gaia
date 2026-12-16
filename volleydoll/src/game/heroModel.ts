import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { DollRig } from "./doll";
import type { DollConfig } from "./types";
import { applyFace, applyRoster, pruneHair } from "./heroRoster";

// Modello precedente, mantenuto solo come fallback di confronto (?hero=legacy).
// Pin to the exact PR19 commit that publishes mpfb_candidate.glb.
// The previous SHA (3779246...) predates the generated preview file and returned 404.
const MODEL_URL =
  "https://raw.githubusercontent.com/Logg84/volley-doll-Gaia/23d37288bef882caed6ac9484df4bbd42bec28e0/character-studio/previews/mpfb_candidate.glb";

// Hero 7 approvata: modello predefinito in vetrina, Camerino e partite (anche su main).
// ?hero=legacy resta disponibile solo per confrontare il vecchio modello.
const CANDIDATE_URL = "/models/hero-candidate.glb";

function modelUrl(): string {
  if (typeof window === "undefined") return CANDIDATE_URL;
  return new URLSearchParams(window.location.search).get("hero") === "legacy" ? MODEL_URL : CANDIDATE_URL;
}

type BoneBinding = {
  bone: THREE.Bone;
  rest: THREE.Quaternion; // orientamento a riposo nello spazio del modello
  align: THREE.Quaternion; // porta l'arto a riposo (posa ad A) lungo -Y, come nella bambola
};

type FingerBinding = { bone: THREE.Bone; rest: THREE.Quaternion; axis: THREE.Vector3; weight: number };

type HeroBinding = {
  root: THREE.Object3D;
  bones: Map<string, BoneBinding>;
  fingers: Map<"l" | "r", FingerBinding[]>;
  left: "l" | "r"; // suffisso MPFB che sta dalla parte di rig.armL / rig.legL
};

const DOWN = new THREE.Vector3(0, -1, 0);
// catena di ogni arto: l'allineamento di un osso usa la direzione verso il successivo
const LIMB_CHILD: Record<string, string> = {
  upperarm: "lowerarm", lowerarm: "hand", thigh: "calf", calf: "foot",
};
const DRIVEN = ["pelvis", "spine_01", "spine_02", "spine_03", "head",
  "upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r",
  "thigh_l", "calf_l", "thigh_r", "calf_r", "foot_l", "foot_r"];

const HEAD_BASE = 1.05; // testa della giocatrice di partenza: con questo valore il modello resta com'e

/** Misure del Camerino: scala uniforme per osso, con compensazione sui figli (niente deformazioni a taglio). */
function applyBody(bones: Map<string, THREE.Bone>, body: DollConfig["body"]): void {
  const target: Record<string, number> = {
    pelvis: body.hips, spine_01: body.waist, spine_02: body.waist, spine_03: body.chest,
    clavicle_l: body.shoulders, clavicle_r: body.shoulders, neck_01: 1, head: body.head / HEAD_BASE,
    upperarm_l: body.arms, lowerarm_l: body.arms, hand_l: 1, upperarm_r: body.arms, lowerarm_r: body.arms, hand_r: 1,
    thigh_l: body.legs, calf_l: body.legs, foot_l: 1, thigh_r: body.legs, calf_r: body.legs, foot_r: 1,
  };
  const effective = (bone: THREE.Object3D | null): number => {
    for (let b = bone; b; b = b.parent) if (b instanceof THREE.Bone && b.name in target) return target[b.name];
    return 1;
  };
  for (const [name, value] of Object.entries(target)) {
    const bone = bones.get(name);
    if (!bone) continue;
    const parent = effective(bone.parent);
    bone.scale.setScalar(value / parent);
  }
}

const FOOT_FOLLOW = 0.3; // quota di rotazione dello stinco che passa al piede
const FINGER_CURL = 1.25; // rad per falange a pugno chiuso
const curl = new THREE.Quaternion();
const bindings = new WeakMap<DollRig, HeroBinding>();
type HeroLoadStatus = { requested: number; loaded: number; failed: number; errors: string[] };
declare global {
  interface Window { __vdHeroModelStatus?: HeroLoadStatus }
}
const heroLoadStatus: HeroLoadStatus = { requested: 0, loaded: 0, failed: 0, errors: [] };
function publishHeroStatus() {
  if (typeof window !== "undefined") window.__vdHeroModelStatus = { ...heroLoadStatus, errors: [...heroLoadStatus.errors] };
}
let modelPromise: Promise<THREE.Group> | null = null;

function loadSource(): Promise<THREE.Group> {
  if (!modelPromise) {
    modelPromise = new Promise((resolve, reject) => {
      new GLTFLoader().load(
        modelUrl(),
        (gltf) => resolve(gltf.scene),
        undefined,
        (error) => {
          modelPromise = null;
          reject(error);
        },
      );
    });
  }
  return modelPromise;
}

/** Carica il modello umanoide una sola volta e crea un clone skinnato per atleta. */
export async function attachHeroModel(rig: DollRig, cfg?: DollConfig): Promise<void> {
  if (bindings.has(rig)) return;
  heroLoadStatus.requested += 1;
  publishHeroStatus();
  try {
    const source = await loadSource();
    const model = clone(source) as THREE.Group;
    model.name = "VolleyDolls_MPFB_Hero";
    // Solo il modello roster e personalizzabile: quello in produzione resta com'e.
    const roster = model.getObjectByName("VD_Number") ? cfg : undefined;
    // Il roster contiene tutte le acconciature: tengo solo quelle di questa atleta.
    if (roster) {
      pruneHair(model, roster);
      applyFace(model, roster.face);
    }
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        // i capelli sono ~26 mila triangoli per atleta: proiettarne l'ombra raddoppia il costo senza effetto visibile
        const facePart = /^VD_(Eyes|Brows|Lashes|Freckles)(_\d+)?$/.test(object.name);
        // anche occhi, sopracciglia e ciglia non proiettano ombra: sul viso non si vedrebbe e costa 3 disegni in piu per atleta
        object.castShadow = !object.name.startsWith("VD_Hair") && !facePart;
        // niente auto-ombra: sulla mesh skinnata produce strisce e chiazze (shadow acne)
        object.receiveShadow = false;
        // occhi, sopracciglia e ciglia sono piccoli e seguono la testa: la sfera di ingombro calcolata
        // in posa di riposo non li seguirebbe nei tuffi, quindi li lascio sempre in lista di disegno
        object.frustumCulled = !facePart;
      }
    });

    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model.getObjectByName("VD_Athlete_Body") ?? model);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y < 1.2 || size.y > 2.4) {
      throw new Error(`Unexpected hero model height: ${size.y}`);
    }
    if (roster) applyRoster(model, roster);
    const center = bounds.getCenter(new THREE.Vector3());
    const byName = new Map<string, THREE.Bone>();
    model.traverse((object) => {
      if (object instanceof THREE.Bone) byName.set(object.name, object);
    });
    // misure del Camerino: scale delle ossa; le gambe cambiano anche la statura complessiva
    const legs = roster ? roster.body.legs : 1;
    const legRaw = roster && byName.has("thigh_l")
      ? byName.get("thigh_l")!.getWorldPosition(new THREE.Vector3()).y - bounds.min.y : 0;
    if (roster) applyBody(byName, roster.body);
    // stessa statura della bambola: fisica e portata restano quelle del gioco
    const scale = rig.metrics.totalHeight / (size.y + (legs - 1) * legRaw);
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, (-bounds.min.y + (legs - 1) * legRaw) * scale, -center.z * scale);
    const wrapper = new THREE.Group();
    wrapper.add(model);
    wrapper.updateMatrixWorld(true);

    const missing = [...DRIVEN, "hand_l", "hand_r", "foot_l", "foot_r"].filter((name) => !byName.has(name));
    if (missing.length) throw new Error(`Hero rig missing bones: ${missing.join(", ")}`);

    const position = (name: string) => byName.get(name)!.getWorldPosition(new THREE.Vector3());
    const bones = new Map<string, BoneBinding>();
    for (const name of DRIVEN) {
      const bone = byName.get(name)!;
      const [part, side] = name.split("_");
      const align = new THREE.Quaternion();
      if (LIMB_CHILD[part]) {
        const direction = position(`${LIMB_CHILD[part]}_${side}`).sub(position(name)).normalize();
        align.setFromUnitVectors(direction, DOWN);
      }
      bones.set(name, { bone, rest: bone.getWorldQuaternion(new THREE.Quaternion()), align });
    }
    // dita: asse di chiusura = perpendicolare al dito e al palmo (il palmo guarda l'asse del corpo)
    const fingers = new Map<"l" | "r", FingerBinding[]>();
    for (const side of ["l", "r"] as const) {
      const list: FingerBinding[] = [];
      const hand = position(`hand_${side}`);
      const palm = new THREE.Vector3(-Math.sign(hand.x), 0, 0);
      for (const [finger, weights] of [["index", [0.8, 1, 0.8]], ["middle", [0.9, 1.1, 0.9]], ["ring", [0.9, 1.1, 0.9]],
        ["pinky", [1, 1.1, 0.9]], ["thumb", [0.3, 0.5, 0.5]]] as const) {
        weights.forEach((weight, i) => {
          const name = `${finger}_0${i + 1}_${side}`;
          const bone = byName.get(name);
          const child = byName.get(`${finger}_0${i + 2}_${side}`) ?? bone?.children.find((c) => c instanceof THREE.Bone);
          if (!bone || !child) return;
          const dir = position(child.name).sub(position(name)).normalize();
          const worldAxis = new THREE.Vector3().crossVectors(dir, palm).normalize();
          const rest = bone.getWorldQuaternion(new THREE.Quaternion());
          list.push({ bone, rest: bone.quaternion.clone(), axis: worldAxis.applyQuaternion(rest.invert()), weight });
        });
      }
      fingers.set(side, list);
    }
    const left = Math.sign(position("upperarm_l").x) === Math.sign(rig.armL.group.position.x) ? "l" : "r";

    rig.root.add(wrapper);
    rig.visual.visible = false;
    bindings.set(rig, { root: wrapper, bones, fingers, left });
    syncHeroModel(rig);
    heroLoadStatus.loaded += 1;
    publishHeroStatus();
  } catch (error) {
    heroLoadStatus.failed += 1;
    heroLoadStatus.errors.push(error instanceof Error ? error.message : String(error));
    publishHeroStatus();
    console.error("[VolleyDolls] MPFB hero load failed; using procedural doll.", error);
  }
}

/** Trasferisce le pose procedurali del gioco allo scheletro umanoide MPFB2. */
export function syncHeroModel(rig: DollRig): void {
  const binding = bindings.get(rig);
  if (!binding) return;
  const { root, bones, fingers, left } = binding;

  // salti, piegamenti e inclinazioni del corpo vivono su rig.visual
  root.position.copy(rig.visual.position);
  root.quaternion.copy(rig.visual.quaternion);
  root.scale.copy(rig.visual.scale);

  const identity = new THREE.Quaternion();
  const torso = rig.torso.quaternion;
  const parentQuat = new THREE.Quaternion();

  // Orientamento voluto nello spazio del modello -> quaternione locale dell'osso.
  // Le ossa vanno aggiornate dalla radice verso le estremità.
  const aim = (name: string, pose: THREE.Quaternion) => {
    const { bone, rest, align } = bones.get(name)!;
    parentQuat.identity();
    for (let p = bone.parent; p && p !== root; p = p.parent) parentQuat.premultiply(p.quaternion);
    bone.quaternion.copy(parentQuat.invert()).multiply(pose).multiply(align).multiply(rest);
  };

  const share = (t: number) => identity.clone().slerp(torso, t);
  aim("pelvis", share(0.1));
  aim("spine_01", share(0.4));
  aim("spine_02", share(0.7));
  aim("spine_03", share(1));
  aim("head", torso.clone().multiply(rig.head.quaternion));

  const right = left === "l" ? "r" : "l";
  for (const [side, arm, leg] of [[left, rig.armL, rig.legL], [right, rig.armR, rig.legR]] as const) {
    const shoulder = torso.clone().multiply(arm.group.quaternion);
    aim(`upperarm_${side}`, shoulder);
    aim(`lowerarm_${side}`, shoulder.clone().multiply(arm.sub.quaternion));
    aim(`thigh_${side}`, leg.group.quaternion);
    const calf = leg.group.quaternion.clone().multiply(leg.sub.quaternion);
    aim(`calf_${side}`, calf);
    // il piede non segue rigidamente lo stinco: resta quasi in piano e la punta si distende in volo
    const foot = identity.clone().slerp(calf, FOOT_FOLLOW);
    aim(`foot_${side}`, foot);
    const grip = side === left ? rig.grip.l : rig.grip.r;
    for (const f of fingers.get(side) ?? []) {
      f.bone.quaternion.copy(f.rest).multiply(curl.setFromAxisAngle(f.axis, FINGER_CURL * grip * f.weight));
    }
  }
}
