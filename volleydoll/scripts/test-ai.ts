import { normalizedMove } from "../src/game/ai";

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

const diagonal = normalizedMove(3, 4);
check("direzione diagonale normalizzata", near(Math.hypot(diagonal.x, diagonal.z), 1), JSON.stringify(diagonal));
check("rapporto direzione preservato", near(diagonal.x, 0.6) && near(diagonal.z, 0.8), JSON.stringify(diagonal));
const horizontal = normalizedMove(-5, 0);
check("direzione orizzontale unitaria", near(horizontal.x, -1) && near(horizontal.z, 0), JSON.stringify(horizontal));
const zero = normalizedMove(0, 0);
check("vettore nullo gestito senza NaN", zero.x === 0 && zero.z === 0, JSON.stringify(zero));

if (failures) process.exit(1);
