import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import type { DollRig } from "./doll";

// Pin to the exact PR19 commit that publishes mpfb_candidate.glb.
// The previous SHA (3779246...) predates the generated preview file and returned 404.
const MODEL_URL =
  "https://raw.githubusercontent.com/Logg84/volley-doll-Gaia/23d37288bef882caed6ac9484df4bbd42bec28e0/character-studio/previews/mpfb_candidate.glb";

type HeroBinding = {
  root: THREE.Object3D;
  bones: Map<string, THREE.Bone>;
  rest: Map<string, THREE.Quaternion>;
};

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
        MODEL_URL,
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
export async function attachHeroModel(rig: DollRig): Promise<void> {
  if (bindings.has(rig)) return;
  heroLoadStatus.requested += 1;
  publishHeroStatus();
  try {
    const source = await loadSource();
    const model = clone(source) as THREE.Group;
    model.name = "VolleyDolls_MPFB_Hero";
    model.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
        object.frustumCulled = true;
      }
    });

    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (!Number.isFinite(size.y) || size.y < 1.2 || size.y > 2.4) {
      throw new Error(`Unexpected hero model height: ${size.y}`);
    }
    const center = bounds.getCenter(new THREE.Vector3());
    model.position.set(-center.x, -bounds.min.y, -center.z);

    const bones = new Map<string, THREE.Bone>();
    model.traverse((object) => {
      if (object instanceof THREE.Bone) bones.set(object.name, object);
    });
    const required = ["pelvis", "spine_01", "spine_02", "spine_03", "head",
      "upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r",
      "thigh_l", "calf_l", "thigh_r", "calf_r"];
    const missing = required.filter((name) => !bones.has(name));
    if (missing.length) throw new Error(`Hero rig missing bones: ${missing.join(", ")}`);

    const rest = new Map<string, THREE.Quaternion>();
    for (const [name, bone] of bones) rest.set(name, bone.quaternion.clone());
    rig.root.add(model);
    rig.visual.visible = false;
    bindings.set(rig, { root: model, bones, rest });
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
  const { bones, rest } = binding;
  const apply = (name: string, x = 0, y = 0, z = 0) => {
    const bone = bones.get(name);
    const base = rest.get(name);
    if (!bone || !base) return;
    bone.quaternion.copy(base).multiply(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, "XYZ")),
    );
  };

  apply("pelvis", rig.torso.rotation.x * 0.12, 0, rig.torso.rotation.z * 0.12);
  apply("spine_01", rig.torso.rotation.x * 0.30, 0, rig.torso.rotation.z * 0.25);
  apply("spine_02", rig.torso.rotation.x * 0.34, 0, rig.torso.rotation.z * 0.35);
  apply("spine_03", rig.torso.rotation.x * 0.24, 0, rig.torso.rotation.z * 0.40);
  apply("head", rig.head.rotation.x, rig.head.rotation.y, 0);

  apply("upperarm_l", rig.armL.group.rotation.x, 0, rig.armL.group.rotation.z);
  apply("lowerarm_l", rig.armL.sub.rotation.x, 0, 0);
  apply("upperarm_r", rig.armR.group.rotation.x, 0, rig.armR.group.rotation.z);
  apply("lowerarm_r", rig.armR.sub.rotation.x, 0, 0);
  apply("thigh_l", rig.legL.group.rotation.x, 0, rig.legL.group.rotation.z);
  apply("calf_l", rig.legL.sub.rotation.x, 0, 0);
  apply("thigh_r", rig.legR.group.rotation.x, 0, rig.legR.group.rotation.z);
  apply("calf_r", rig.legR.sub.rotation.x, 0, 0);
}
