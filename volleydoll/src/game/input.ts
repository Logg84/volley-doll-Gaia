// ============ Input unificato: tastiera + touch ============

export type ActionKey = "jump" | "bagher" | "palleggio" | "schiacciata" | "scivolata" | "serve";

export class InputSystem {
  // movimento continuo (-1..1)
  moveX = 0;
  moveZ = 0;
  // joystick touch (ha priorità se attivo)
  touchActive = false;
  // Camera: posizione laterale desiderata (-1..1 = bordo sinistro..destro del campo, visivo).
  // Se non è null la giocatrice VA in quel punto e SI FERMA (controllo di posizione, non joystick);
  // la profondità è assistita dal motore.
  lateralTarget: number | null = null;
  // incrementato dal motore a ogni nuovo punto: la camera ricentra il suo "neutro"
  recenterTick = 0;
  touchX = 0;
  touchY = 0; // 1 = avanti

  // azioni a bordo (just pressed)
  private justPressed = new Set<ActionKey>();
  private keyboardActions = new Set<ActionKey>();
  private touchActions = new Set<ActionKey>();
  private gamepadActions = new Set<ActionKey>();
  private previousGamepadButtons = new Set<number>();
  private gamepadMove = { x: 0, z: 0 };
  private gamepadConnected = false;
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
    this.keyboardActions.add(mapped as ActionKey);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    const mapped = this.keyMap[e.code];
    if (mapped && mapped !== "up" && mapped !== "down" && mapped !== "left" && mapped !== "right") {
      this.keyboardActions.delete(mapped as ActionKey);
    }
  };

  private onBlur = () => {
    this.keys.clear();
    this.justPressed.clear();
    this.keyboardActions.clear();
    this.touchActions.clear();
    this.gamepadActions.clear();
    this.previousGamepadButtons.clear();
    this.gamepadMove = { x: 0, z: 0 };
    this.gamepadConnected = false;
    this.moveX = 0;
    this.moveZ = 0;
    this.touchActive = false;
    this.lateralTarget = null;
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
    this.touchActions.add(a);
  }

  touchRelease(a: ActionKey) {
    this.touchActions.delete(a);
  }

  // ---- gamepad standard (layout browser Gamepad API) ----
  private pollGamepad() {
    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const pad = Array.from(pads).find((candidate) => candidate?.connected) ?? null;
    if (!pad) {
      this.gamepadConnected = false;
      this.gamepadMove = { x: 0, z: 0 };
      this.gamepadActions.clear();
      this.previousGamepadButtons.clear();
      return;
    }
    this.gamepadConnected = true;
    const deadzone = 0.18;
    let x = pad.axes[0] ?? 0;
    let z = -(pad.axes[1] ?? 0);
    const magnitude = Math.hypot(x, z);
    if (magnitude < deadzone) {
      x = 0;
      z = 0;
    } else if (magnitude > 1) {
      x /= magnitude;
      z /= magnitude;
    }
    // D-pad standard: 12 up, 13 down, 14 left, 15 right.
    const pressed = (index: number) => !!pad.buttons[index]?.pressed;
    if (x === 0 && z === 0) {
      x = (pressed(15) ? 1 : 0) - (pressed(14) ? 1 : 0);
      z = (pressed(12) ? 1 : 0) - (pressed(13) ? 1 : 0);
      const dpadLength = Math.hypot(x, z);
      if (dpadLength > 1) { x /= dpadLength; z /= dpadLength; }
    }
    this.gamepadMove = { x, z };

    const mapping: Array<[number, ActionKey]> = [
      [0, "jump"], [1, "bagher"], [2, "palleggio"],
      [3, "schiacciata"], [4, "scivolata"], [7, "serve"],
    ];
    const next = new Set<ActionKey>();
    const nextButtons = new Set<number>();
    for (const [index, action] of mapping) {
      const down = pressed(index) || (index === 7 && (pad.buttons[index]?.value ?? 0) > 0.55);
      if (down) {
        next.add(action);
        nextButtons.add(index);
        if (!this.previousGamepadButtons.has(index)) this.justPressed.add(action);
      }
    }
    this.gamepadActions = next;
    this.previousGamepadButtons = nextButtons;
  }

  // ---- lettura per frame ----
  getMove(): { x: number; z: number } {
    this.pollGamepad();
    if (this.touchActive) {
      return { x: this.touchX, z: this.touchY };
    }
    if (this.gamepadConnected && (this.gamepadMove.x !== 0 || this.gamepadMove.z !== 0)) {
      return this.gamepadMove;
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
    this.pollGamepad();
    return this.keyboardActions.has(a) || this.touchActions.has(a) || this.gamepadActions.has(a);
  }

  consume(a: ActionKey): boolean {
    this.pollGamepad();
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
