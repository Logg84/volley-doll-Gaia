// ============ Input unificato: tastiera + touch ============

export type ActionKey = "jump" | "bagher" | "palleggio" | "schiacciata" | "scivolata" | "serve";

export class InputSystem {
  // movimento continuo (-1..1)
  moveX = 0;
  moveZ = 0;
  // joystick touch (ha priorità se attivo)
  touchActive = false;
  touchX = 0;
  touchY = 0; // 1 = avanti

  // azioni a bordo (just pressed)
  private justPressed = new Set<ActionKey>();
  private heldActions = new Set<ActionKey>();
  private keys = new Set<string>();
  private keyMap: Record<string, ActionKey | "up" | "down" | "left" | "right"> = {
    KeyW: "up", ArrowUp: "up",
    KeyS: "down", ArrowDown: "down",
    KeyA: "left", ArrowLeft: "left",
    KeyD: "right", ArrowRight: "right",
    Space: "jump",
    KeyJ: "bagher",
    KeyK: "palleggio",
    KeyL: "schiacciata",
    ShiftLeft: "scivolata",
    ShiftRight: "scivolata",
    KeyE: "serve",
    Enter: "serve",
  };

  attach() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  detach() {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.onBlur();
  }

  private onKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"].includes(code)) {
      e.preventDefault();
    }
    if (this.keys.has(code)) return;
    this.keys.add(code);
    const mapped = this.keyMap[code];
    if (!mapped) return;
    if (mapped === "up" || mapped === "down" || mapped === "left" || mapped === "right") return;
    this.justPressed.add(mapped as ActionKey);
    this.heldActions.add(mapped as ActionKey);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    const mapped = this.keyMap[e.code];
    if (mapped && mapped !== "up" && mapped !== "down" && mapped !== "left" && mapped !== "right") {
      this.heldActions.delete(mapped as ActionKey);
    }
  };

  private onBlur = () => {
    this.keys.clear();
    this.justPressed.clear();
    this.heldActions.clear();
    this.moveX = 0;
    this.moveZ = 0;
    this.touchActive = false;
    this.touchX = 0;
    this.touchY = 0;
  };

  // ---- API per i controlli touch ----
  setTouchMove(x: number, y: number, active: boolean) {
    this.touchActive = active;
    this.touchX = x;
    this.touchY = y;
  }

  touchPress(a: ActionKey) {
    this.justPressed.add(a);
    this.heldActions.add(a);
  }

  touchRelease(a: ActionKey) {
    this.heldActions.delete(a);
  }

  // ---- lettura per frame ----
  getMove(): { x: number; z: number } {
    if (this.touchActive) {
      return { x: this.touchX, z: this.touchY };
    }
    let x = 0;
    let z = 0;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) z += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) z -= 1;
    const len = Math.hypot(x, z);
    if (len > 1) {
      x /= len;
      z /= len;
    }
    return { x, z };
  }

  isHeld(a: ActionKey): boolean {
    return this.heldActions.has(a);
  }

  consume(a: ActionKey): boolean {
    if (this.justPressed.has(a)) {
      this.justPressed.delete(a);
      return true;
    }
    return false;
  }

  endFrame() {
    this.justPressed.clear();
  }
}
