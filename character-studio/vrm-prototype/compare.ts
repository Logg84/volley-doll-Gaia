// Banco di confronto: stesse pose e stesso retargeting del gioco (heroModel.ts).
import * as THREE from "three";
import { buildDoll, DollAnimator } from "../../volleydoll/src/game/doll";
import { defaultDoll } from "../../volleydoll/src/game/names";
import { attachHeroModel, syncHeroModel } from "../../volleydoll/src/game/heroModel";

(async () => {
  const W = 320, H = 520, COLS = 5;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(W * COLS, H * 2);
  renderer.setScissorTest(true);
  document.body.style.margin = "0";
  document.body.appendChild(renderer.domElement);
  const ramp = new THREE.DataTexture(new Uint8Array([150, 190, 230, 255]), 4, 1, THREE.RedFormat);
  ramp.needsUpdate = true;
  const toon = new URLSearchParams(location.search).has("toon");
  const cases: [string, string, number, boolean][] = [
    ["fronte", "none", 0, false], ["tre quarti", "none", 0.7, false], ["lato", "none", Math.PI / 2, false],
    ["retro", "none", Math.PI, false], ["volto", "none", 0.35, true],
    ["bagher", "bagher", 0.6, false], ["palleggio", "palleggio", 0.6, false], ["schiacciata", "schiacciata-aria", 0.9, false],
    ["scivolata", "scivolata", 1.2, false], ["esultanza", "celebrate", 0.3, false],
  ];
  for (let i = 0; i < cases.length; i++) {
    const [name, action, yaw, head] = cases[i];
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#4a5366");
    scene.add(new THREE.HemisphereLight(0xffffff, 0x666677, 1.9));
    const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(2, 3, 3); scene.add(sun);
    scene.add(new THREE.GridHelper(4, 16, 0x99a0b0, 0x687084));
    const cfg = defaultDoll();
    const rig = buildDoll(cfg);
    const animator = new DollAnimator();
    scene.add(rig.root);
    await attachHeroModel(rig, cfg);
    if (toon) rig.root.traverse((o: any) => {
      if (!o.isMesh || !o.material?.isMeshBasicMaterial) return;
      const m = o.material;
      o.material = new THREE.MeshToonMaterial({ map: m.map, color: m.color, gradientMap: ramp, transparent: m.transparent, alphaTest: m.alphaTest, side: m.side, depthWrite: m.depthWrite });
    });
    for (let k = 0; k < 40; k++) animator.update(rig, 1 / 60, { moveSpeed: 0, moveX: 0, moveZ: 0, velY: 0, airborne: false, actionTime: action === "none" ? 0 : 0.25, actionDur: action === "none" ? 0 : 0.5, lookYaw: 0, lookPitch: 0, action: action as any });
    rig.root.rotation.y = yaw;
    syncHeroModel(rig);
    const cam = new THREE.PerspectiveCamera(head ? 16 : 32, W / H, 0.1, 30);
    const top = rig.metrics.totalHeight;
    if (head) { cam.position.set(0, top - 0.1, 2.0); cam.lookAt(0, top - 0.15, 0); }
    else { cam.position.set(0, 1.25, 3.7); cam.lookAt(0, 0.98, 0); }
    const x = (i % COLS) * W, y = (1 - Math.floor(i / COLS)) * H;
    renderer.setViewport(x, y, W, H); renderer.setScissor(x, y, W, H);
    renderer.render(scene, cam);
    const d = document.createElement("div"); d.textContent = name;
    d.style.cssText = `position:absolute;color:#fff;font:16px sans-serif;left:${x + 8}px;top:${Math.floor(i / COLS) * H + 6}px`;
    document.body.appendChild(d);
  }
  (window as any).done = (window as any).__vdHeroModelStatus;
})();
