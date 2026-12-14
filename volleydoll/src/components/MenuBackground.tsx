"use client";
// ============ Sfondo 3D del menu: la bambola dell'utente in vetrina ============
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { buildDoll } from "@/game/doll";
import { attachHeroModel, syncHeroModel } from "@/game/heroModel";
import { useGame } from "@/store";

export default function MenuBackground() {
  const mountRef = useRef<HTMLDivElement>(null);
  const dollCfg = useGame((s) => s.save.me);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rigRef = useRef<ReturnType<typeof buildDoll> | null>(null);
  const stageRef = useRef<THREE.Group | null>(null);

  // crea la scena una volta
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    rendererRef.current = renderer;
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a4a7a, 0.9));
    const dir = new THREE.DirectionalLight(0xffe0f0, 1.5);
    dir.position.set(4, 8, 6);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    scene.add(dir);
    const rim = new THREE.DirectionalLight(0x45d9c5, 0.8);
    rim.position.set(-6, 4, -5);
    scene.add(rim);

    // palco: pedana + anello + bambola, spostato a destra dello schermo
    const stage = new THREE.Group();
    const podium = new THREE.Mesh(
      new THREE.CylinderGeometry(1.25, 1.45, 0.22, 24),
      new THREE.MeshStandardMaterial({ color: "#3a2f66", roughness: 0.6 }),
    );
    podium.position.y = -0.11;
    podium.receiveShadow = true;
    stage.add(podium);
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.26, 0.035, 8, 32),
      new THREE.MeshStandardMaterial({ color: "#ff5ea8", roughness: 0.4 }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.005;
    stage.add(ring);
    scene.add(stage);
    stageRef.current = stage;

    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    camera.position.set(0, 1.55, 3.6);
    camera.lookAt(0, 0.95, 0);

    let raf = 0;
    let t = 0;
    let lastNow = performance.now();

    const resize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // su schermi larghi la bambola va a destra (fuori dalla colonna menu); su mobile resta al centro
      const wide = w / h > 1.05;
      const targetX = wide ? 2.05 : 0;
      stageRef.current?.position.set(targetX, 0, 0);
      const camX = wide ? 0.7 : 0;
      camera.position.set(camX, 1.35, 4.15);
      camera.lookAt(camX, 1.0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      t += dt;
      if (rigRef.current) {
        // rotazione lenta + posa da vetrina
        rigRef.current.root.rotation.y = Math.sin(t * 0.35) * 0.65 + 0.25;
        const r = rigRef.current;
        r.armL.group.rotation.x = -0.5 + Math.sin(t * 1.2) * 0.04;
        r.armR.group.rotation.x = -0.5 - Math.sin(t * 1.2) * 0.04;
        r.armL.group.rotation.z = -0.35;
        r.armR.group.rotation.z = 0.35;
        r.armL.sub.rotation.x = -0.3;
        r.armR.sub.rotation.x = -0.3;
        r.head.rotation.y = Math.sin(t * 0.7) * 0.22;
        r.head.rotation.x = Math.sin(t * 1.4) * 0.03;
        r.visual.position.y = Math.sin(t * 1.6) * 0.012;
        syncHeroModel(r);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
      rendererRef.current = null;
      sceneRef.current = null;
      rigRef.current = null;
      stageRef.current = null;
    };
  }, []);

  // ricostruisci la bambola quando cambia la configurazione
  useEffect(() => {
    const stage = stageRef.current;
    const scene = sceneRef.current;
    const parent = stage ?? scene;
    if (!parent) return;
    if (rigRef.current) {
      parent.remove(rigRef.current.root);
      rigRef.current.root.traverse((o) => {
        if (o instanceof THREE.Mesh) o.geometry.dispose();
      });
    }
    const rig = buildDoll(dollCfg);
    void attachHeroModel(rig, dollCfg);
    rig.root.position.set(0, 0, 0);
    parent.add(rig.root);
    rigRef.current = rig;
  }, [dollCfg]);

  return <div className="menu-3d" ref={mountRef} />;
}
