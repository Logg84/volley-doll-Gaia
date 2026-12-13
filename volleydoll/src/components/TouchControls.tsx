"use client";
// ============ Controlli touch: joystick + pulsanti ============
import { useEffect, useRef } from "react";
import type { InputSystem } from "@/game/input";

export default function TouchControls({ input, serveMode }: { input: InputSystem; serveMode: boolean }) {
  const joyZoneRef = useRef<HTMLDivElement>(null);
  const baseRef = useRef<HTMLDivElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const joyId = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const zone = joyZoneRef.current;
    const base = baseRef.current;
    const knob = knobRef.current;
    if (!zone || !base || !knob) return;

    const R = 52;

    const place = (x: number, y: number) => {
      base.style.display = "block";
      base.style.left = `${x - 60}px`;
      base.style.top = `${y - 60}px`;
      knob.style.display = "block";
    };

    const move = (cx: number, cy: number) => {
      let dx = cx - origin.current.x;
      let dy = cy - origin.current.y;
      const len = Math.hypot(dx, dy);
      if (len > R) {
        dx = (dx / len) * R;
        dy = (dy / len) * R;
      }
      knob.style.left = `${origin.current.x + dx - 27}px`;
      knob.style.top = `${origin.current.y + dy - 27}px`;
      // y dello schermo verso il basso = joystick avanti (1)
      input.setTouchMove(dx / R, -dy / R, true);
    };

    const down = (e: PointerEvent) => {
      if (joyId.current !== null) return;
      joyId.current = e.pointerId;
      origin.current = { x: e.clientX, y: e.clientY };
      place(e.clientX, e.clientY);
      move(e.clientX, e.clientY);
      zone.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== joyId.current) return;
      move(e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== joyId.current) return;
      joyId.current = null;
      input.setTouchMove(0, 0, false);
      base.style.display = "none";
      knob.style.display = "none";
    };

    zone.addEventListener("pointerdown", down);
    zone.addEventListener("pointermove", onMove);
    zone.addEventListener("pointerup", up);
    zone.addEventListener("pointercancel", up);
    return () => {
      zone.removeEventListener("pointerdown", down);
      zone.removeEventListener("pointermove", onMove);
      zone.removeEventListener("pointerup", up);
      zone.removeEventListener("pointercancel", up);
    };
  }, [input]);

  const holdBtn = (action: "serve" | "schiacciata") => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      input.touchPress(action);
    },
    onPointerUp: () => input.touchRelease(action),
    onPointerLeave: () => input.touchRelease(action),
    onPointerCancel: () => input.touchRelease(action),
  });

  const tapBtn = (action: "jump" | "bagher" | "palleggio" | "scivolata" | "schiacciata") => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      input.touchPress(action);
      setTimeout(() => input.touchRelease(action), 80);
    },
  });

  return (
    <div className="touch-ui">
      <div className="joy-zone" ref={joyZoneRef}>
        <div className="joy-base" ref={baseRef}>
          <div className="joy-knob" ref={knobRef} style={{ display: "none" }} />
        </div>
      </div>
      <div className="act-cluster">
        {serveMode && (
          <button className="act-btn serve" {...holdBtn("serve")}>
            BATTUTA (tieni premuto)
          </button>
        )}
        <button className="act-btn spike" {...tapBtn("schiacciata")}>
          SCHIACCIATA
        </button>
        <button className="act-btn set" {...tapBtn("palleggio")}>
          PALLEGGIO
        </button>
        <button className="act-btn bump" {...tapBtn("bagher")}>
          BAGHER
        </button>
        <button className="act-btn slide" {...tapBtn("scivolata")}>
          SCIVOLATA
        </button>
      </div>
    </div>
  );
}
