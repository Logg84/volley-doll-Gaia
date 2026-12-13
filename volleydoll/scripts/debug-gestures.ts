// Debug dei gesti a velocità (schiacciata/scivolata): stampa swingV/slideV.
import { MotionGestures } from "../src/game/motion";
import type { Lm } from "../src/game/vision";
import type { ActionKey } from "../src/game/input";

function person(): Lm[] {
  const lms: Lm[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.95 }));
  const set = (i: number, x: number, y: number) => {
    lms[i] = { x, y, z: 0, visibility: 0.95 };
  };
  set(0, 0.5, 0.3);
  set(11, 0.56, 0.42); set(12, 0.44, 0.42);
  set(13, 0.63, 0.5); set(15, 0.66, 0.6);
  set(14, 0.37, 0.5); set(16, 0.34, 0.6);
  set(23, 0.53, 0.62); set(24, 0.47, 0.62);
  set(25, 0.525, 0.78); set(27, 0.52, 0.95);
  set(26, 0.475, 0.78); set(28, 0.48, 0.95);
  return lms;
}
const shiftedX = (l: Lm[], dx: number) => l.map((p) => ({ ...p, x: p.x + dx }));
const hipsDy = (l: Lm[], dy: number) =>
  l.map((p, i) => (i === 23 || i === 24 ? { ...p, y: p.y + dy } : p));
const wristsAt = (l: Lm[], y: number, sep: number) =>
  l.map((p, i) => (i === 15 ? { ...p, x: 0.5 + sep / 2, y } : i === 16 ? { ...p, x: 0.5 - sep / 2, y } : p));

class Clock {
  t = 0;
  lastFeed = -1;
  lms: Lm[] | null = null;
  presses: ActionKey[] = [];
  g: MotionGestures;
  constructor(g: MotionGestures) { this.g = g; }
  set(lms: Lm[] | null) {
    this.lms = lms;
    if (lms) { this.g.feed(lms, this.t); this.lastFeed = this.t; }
  }
  advance(ms: number, stepMs = 16) {
    const end = this.t + ms;
    let r = this.g.update(this.t);
    while (this.t < end) {
      this.t += stepMs;
      if (this.lms && this.t - this.lastFeed >= 66) {
        this.g.feed(this.lms, this.t);
        this.lastFeed = this.t;
      }
      r = this.g.update(this.t);
      if (r.press.length) console.log(`   t=${this.t} press=${JSON.stringify(r.press)} swingV=${r ? this.g.snapshot().swingV : "-"} slideV=${this.g.snapshot().slideV}`);
      this.presses.push(...r.press);
    }
    return r;
  }
}

console.log("---- schiacciata ----");
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person()); c.advance(1500);
  console.log("calib:", g.snapshot().phase, JSON.stringify(g.snapshot().neutral));
  c.set(wristsAt(person(), 0.18, 0.3));
  c.advance(220);
  console.log("dopo alto 220ms:", JSON.stringify(g.snapshot().pressLog), "holdJump=", g.snapshot().holdJump);
  c.set(wristsAt(person(), 0.38, 0.3)); c.advance(80);
  console.log("dopo 0.38:", "swingV=", g.snapshot().swingV, "slideV=", g.snapshot().slideV, "yWL?", JSON.stringify(g.snapshot().pressLog));
  c.set(wristsAt(person(), 0.55, 0.3)); c.advance(80);
  const s = g.snapshot();
  console.log("dopo 0.55:", "swingV=", s.swingV, "slideV=", s.slideV, "pressLog=", JSON.stringify(s.pressLog));
}
console.log("---- scivolata ----");
{
  const g = new MotionGestures();
  const c = new Clock(g);
  c.set(person()); c.advance(1500);
  const low = (dx: number) => hipsDy(shiftedX(person(), dx), 0.08);
  c.set(low(0)); c.advance(150);
  for (const dx of [0.1, 0.2, 0.3]) {
    c.set(low(dx));
    c.advance(66);
    const s = g.snapshot();
    console.log(`dx=${dx}: slideV=`, s.slideV, "pressLog=", JSON.stringify(s.pressLog));
  }
  c.advance(200);
  const s = g.snapshot();
  console.log("finale: slideV=", s.slideV, "pressLog=", JSON.stringify(s.pressLog));
}
