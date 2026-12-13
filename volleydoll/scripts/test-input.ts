import assert from "node:assert/strict";
import { InputSystem } from "../src/game/input";

type FakeButton = { pressed: boolean; value: number };
type FakePad = {
  connected: boolean;
  axes: number[];
  buttons: FakeButton[];
  id: string;
  index: number;
  mapping: string;
  timestamp: number;
  vibrationActuator: null;
  hapticActuators: [];
};

const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
const pad: FakePad = {
  connected: true,
  axes: [0, 0],
  buttons,
  id: "Test Gamepad",
  index: 0,
  mapping: "standard",
  timestamp: 0,
  vibrationActuator: null,
  hapticActuators: [],
};
let connected = true;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { getGamepads: () => connected ? [pad] : [] },
});

const input = new InputSystem();

// Movimento analogico e deadzone.
pad.axes = [0.6, -0.8];
assert.deepEqual(input.getMove(), { x: 0.6, z: 0.8 });
pad.axes = [0.05, 0.04];
assert.deepEqual(input.getMove(), { x: 0, z: 0 });

// D-pad e normalizzazione diagonale.
pad.buttons[12].pressed = true;
pad.buttons[15].pressed = true;
const diagonal = input.getMove();
assert.ok(Math.abs(diagonal.x - Math.SQRT1_2) < 1e-9 && Math.abs(diagonal.z - Math.SQRT1_2) < 1e-9, "D-pad diagonal must be normalized");
pad.buttons[12].pressed = false;
pad.buttons[15].pressed = false;

// Pulsanti: edge-trigger, held e nessun repeat mentre resta premuto.
pad.buttons[3].pressed = true;
assert.equal(input.consume("schiacciata"), true);
assert.equal(input.isHeld("schiacciata"), true);
input.endFrame();
assert.equal(input.consume("schiacciata"), false);
pad.buttons[3].pressed = false;
input.isHeld("schiacciata");
assert.equal(input.isHeld("schiacciata"), false);

// Trigger analogico per la battuta.
pad.buttons[7].value = 0.8;
assert.equal(input.consume("serve"), true);
assert.equal(input.isHeld("serve"), true);
pad.buttons[7].value = 0;
input.isHeld("serve");
assert.equal(input.isHeld("serve"), false);

// Il touch mantiene priorita sul gamepad.
pad.axes = [-1, 0];
input.setTouchMove(0.25, -0.5, true);
assert.deepEqual(input.getMove(), { x: 0.25, z: -0.5 });
input.setTouchMove(0, 0, false);
const keyboardFallback = input.getMove();
assert.ok(Math.abs(keyboardFallback.x + 1) < 1e-9 && Math.abs(keyboardFallback.z) < 1e-9, "gamepad horizontal movement should preserve a zero vertical component");

// Disconnessione pulita.
connected = false;
assert.deepEqual(input.getMove(), { x: 0, z: 0 });
assert.equal(input.isHeld("serve"), false);

console.log("Gamepad input tests passed");
