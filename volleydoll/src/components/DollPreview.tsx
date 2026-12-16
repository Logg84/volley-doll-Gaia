"use client";
// ============ Anteprima 3D della bambola (trascinabile) ============
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { buildDoll, disposeDoll, applyPhotoFace, hasPhotoFace, clearPhotoFace } from "@/game/doll";
import type { DollConfig } from "@/game/types";
import { attachHeroModel, syncHeroModel } from "@/game/heroModel";

/** zoomFace: valore proposto dal Camerino (es. scheda Viso); il pulsante lo puo cambiare a mano. */
export default function DollPreview({ cfg, face, zoomFace = false }: { cfg: DollConfig; face?: string | null; zoomFace?: boolean }) {
  const [manual, setManual] = useState<boolean | null>(null);
  const zoomed = manual ?? zoomFace;
  const zoomRef = useRef(zoomed);
  zoomRef.current = zoomed;
  // cambiando scheda si torna alla proposta automatica
  useEffect(() => setManual(null), [zoomFace]);
  const mountRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rigRef = useRef<ReturnType<typeof buildDoll> | null>(null);
  const rotRef = useRef(0.5);
  const dragRef = useRef<{ on: boolean; x: number; lastX: number }>({ on: false, x: 0, lastX: 0 });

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
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x5a4a7a, 0.95));
    const dir = new THREE.DirectionalLight(0xfff0f8, 1.6);
    dir.position.set(3, 7, 5);
    dir.castShadow = true;
    scene.add(dir);
    const rim = new THREE.DirectionalLight(0x45d9c5, 0.7);
    rim.position.set(-5, 3, -4);
    scene.add(rim);

    // pavimento morbido
    const floorGeometry = new THREE.CircleGeometry(2.6, 32);
    const floorMaterial = new THREE.MeshStandardMaterial({ color: "#2c2354", roughness: 0.9 });
    const floor = new THREE.Mesh(floorGeometry, floorMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    camera.position.set(0, 1.24, 4.05);
    camera.lookAt(0, 1.04, 0);

    // zoom sul viso: la camera scivola verso il volto e la bambola si gira di fronte
    const FAR = { pos: new THREE.Vector3(0, 1.24, 4.05), look: new THREE.Vector3(0, 1.04, 0) };
    const viewPos = FAR.pos.clone();
    const viewLook = FAR.look.clone();
    const wantPos = new THREE.Vector3();
    const wantLook = new THREE.Vector3();

    let raf = 0;
    let lastNow = performance.now();
    let t = 0;

    const resize = () => {
      const w = mount.clientWidth || 400;
      const h = 380;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    const loop = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      t += dt;
      const rig = rigRef.current;
      // la vista segue il viso della bambola corrente (cambia con altezza e testa)
      const m = rigRef.current?.metrics;
      if (zoomRef.current && m) {
        // proporzioni del modello umanoide (in scala sulla statura), non della testa della bambola procedurale
        const h = m.totalHeight;
        wantLook.set(0, h * 0.925, 0);
        wantPos.set(0, h * 0.935, h * 0.3);
      } else {
        wantPos.copy(FAR.pos);
        wantLook.copy(FAR.look);
      }
      const ease = 1 - Math.exp(-dt * 7);
      viewPos.lerp(wantPos, ease);
      viewLook.lerp(wantLook, ease);
      camera.position.copy(viewPos);
      camera.lookAt(viewLook);
      if (rig) {
        if (zoomRef.current && !dragRef.current.on) {
          // di fronte (multiplo di un giro) e ferma, per poter giudicare le modifiche
          const turn = Math.PI * 2;
          rotRef.current += (Math.round(rotRef.current / turn) * turn - rotRef.current) * ease;
        } else if (!dragRef.current.on) rotRef.current += dt * 0.35;
        rig.root.rotation.y = rotRef.current;
        // posa da provino: rilassata, gomiti morbidi
        rig.armL.group.rotation.x = -0.32 + Math.sin(t * 1.1) * 0.05;
        rig.armR.group.rotation.x = -0.32 - Math.sin(t * 1.1) * 0.05;
        rig.armL.group.rotation.z = -0.26;
        rig.armR.group.rotation.z = 0.26;
        rig.armL.sub.rotation.x = -0.34;
        rig.armR.sub.rotation.x = -0.34;
        rig.head.rotation.y = Math.sin(t * 0.6) * 0.15;
        rig.visual.position.y = Math.sin(t * 1.5) * 0.012;
        syncHeroModel(rig);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // drag per ruotare
    const el = renderer.domElement;
    const down = (e: PointerEvent) => {
      dragRef.current = { on: true, x: e.clientX, lastX: e.clientX };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!dragRef.current.on) return;
      rotRef.current += (e.clientX - dragRef.current.lastX) * 0.012;
      dragRef.current.lastX = e.clientX;
    };
    const up = () => {
      dragRef.current.on = false;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      if (rigRef.current) {
        scene.remove(rigRef.current.root);
        disposeDoll(rigRef.current);
        rigRef.current = null;
      }
      // La bambola libera le proprie geometrie/materiali in disposeDoll.
      // Qui restano solo le risorse locali della scena di anteprima.
      floor.geometry.dispose();
      floor.material.dispose();
      renderer.renderLists.dispose();
      renderer.dispose();
      if (el.parentElement === mount) mount.removeChild(el);
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (rigRef.current) {
      scene.remove(rigRef.current.root);
      disposeDoll(rigRef.current);
    }
    const rig = buildDoll(cfg);
    void attachHeroModel(rig, cfg);
    scene.add(rig.root);
    rigRef.current = rig;
    // il viso catturato in prima persona (solo sulla bambola dell'utente)
    if (face) {
      applyPhotoFace(rig, face).catch(() => {});
    } else if (hasPhotoFace(rig)) {
      clearPhotoFace(rig);
    }
  }, [cfg, face]);

  return (
    <div className="preview-box" ref={mountRef}>
      <button type="button" className="preview-zoom" onClick={() => setManual(!zoomed)}>
        {zoomed ? "🔍 Figura intera" : "🔍 Zoom viso"}
      </button>
      <div className="preview-hint">Trascina per ruotare la bambola</div>
    </div>
  );
}
