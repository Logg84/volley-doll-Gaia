"use client";
// ============ Player musica di sottofondo (loop, rispetta il toggle) ============
import { useEffect, useRef } from "react";
import { useGame } from "@/store";

let bgmEl: HTMLAudioElement | null = null;

/** Avvia la musica al primo gesto utente (policy autoplay dei browser). */
export function ensureBgmStarted() {
  if (!bgmEl) return;
  if (bgmEl.paused) {
    bgmEl.volume = 0.38;
    void bgmEl.play().catch(() => {
      /* il gesto potrebbe non bastare: riproverà al prossimo tocco */
    });
  }
}

export function setBgmEnabled(on: boolean) {
  if (!bgmEl) return;
  if (on) {
    bgmEl.volume = 0.38;
    void bgmEl.play().catch(() => {});
  } else {
    bgmEl.pause();
  }
}

export default function BgmPlayer() {
  const music = useGame((s) => s.save.music);
  const musicRef = useRef(music);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!bgmEl) {
      bgmEl = new Audio("/bgm.mp3");
      bgmEl.loop = true;
      bgmEl.preload = "auto";
      bgmEl.volume = 0.38;
      (window as unknown as { __bgm?: HTMLAudioElement }).__bgm = bgmEl;
    }
    const el = bgmEl;
    const start = () => {
      if (musicRef.current) ensureBgmStarted();
    };
    window.addEventListener("pointerdown", start, { once: true });
    window.addEventListener("keydown", start, { once: true });
    return () => {
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
    };
  }, []);

  useEffect(() => {
    musicRef.current = music;
    setBgmEnabled(music);
  }, [music]);

  return null;
}
