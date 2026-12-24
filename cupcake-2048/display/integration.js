// Cupcake 2048 display adapter: maps the shared remote button bitmask onto the
// classic Cupcake 2048 script, blocks input while pairing/gated, and runs the
// shared display session from its own animation-frame loop.
import {
  BUTTON_BITS,
  BUTTON_MASK,
  DISCONNECT_TIMEOUT_MS,
} from "../../shared/protocol.js";
import {
  initDisplaySession,
  displaySessionTick,
  displaySessionAfterRender,
} from "../../shared/display/session.js";
import { openPairingOverlay } from "../../shared/display/pairing.js";

const { UP, DOWN, LEFT, RIGHT, A, B, START } = BUTTON_BITS;
const DIRECTION_BITS = [
  [UP, "ArrowUp"],
  [DOWN, "ArrowDown"],
  [LEFT, "ArrowLeft"],
  [RIGHT, "ArrowRight"],
];

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;

const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

function readGame() {
  try {
    const api = globalThis.cupcake?.control;
    return api && typeof api.getState === "function" ? api.getState() : null;
  } catch {
    return null;
  }
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function restartGame() {
  try {
    globalThis.cupcake?.control?.restart?.();
    return true;
  } catch (error) {
    console.error("[lodalite] failed to restart Cupcake 2048", error);
    return false;
  }
}

function moveGame(direction) {
  try {
    return globalThis.cupcake?.control?.move?.(direction) ?? null;
  } catch (error) {
    console.error("[lodalite] failed to move Cupcake 2048", error);
    return null;
  }
}

function cycleStyle() {
  const picker = document.getElementById("cupcake-style");
  if (!picker || !picker.options || picker.options.length === 0) return false;
  const nextIndex = (picker.selectedIndex + 1) % picker.options.length;
  picker.selectedIndex = nextIndex;
  picker.value = picker.options[nextIndex].value;
  picker.dispatchEvent(new Event("input", { bubbles: true }));
  picker.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

function handleEdges(edge) {
  if (!edge || pairingOpen) return;
  if (control.requireStart) {
    // After a reconnect or silence timeout, Start only clears the gate; it does
    // not restart the game on that first press.
    if (edge & START) control.requireStart = false;
    return;
  }

  if (edge & START) {
    restartGame();
    return;
  }
  if (edge & A) {
    restartGame();
    return;
  }
  if (edge & B) {
    cycleStyle();
    return;
  }
  for (const [bit, direction] of DIRECTION_BITS) {
    if (edge & bit) moveGame(direction);
  }
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;
  control.requireStart = true;
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearHeld();
}

function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = true;
  control.lastActivity = now;
  clearHeld();
}

function controllerDisconnected(now = performance.now()) {
  const wasActive = control.active || control.silent;
  control.active = false;
  control.silent = false;
  control.lastActivity = now;
  markLost({ silent: false, now });
  return wasActive;
}

function noteActivity(now = performance.now()) {
  if (!control.active && !control.silent) return false;
  if (control.silent) {
    control.silent = false;
    control.active = true;
  }
  control.lastActivity = now;
  return true;
}

function handleInput(seq, buttons, now = performance.now()) {
  if (!Number.isInteger(seq) || !Number.isInteger(buttons)) return false;
  if (!control.active && !control.silent) return false;
  if (control.silent) {
    // The same controller woke up after a silence timeout; keep the resume gate.
    control.silent = false;
    control.active = true;
  }
  control.lastActivity = now;
  if (seq <= control.lastSeq) return false;
  control.lastSeq = seq;

  const next = buttons & BUTTON_MASK;
  const edge = next & ~held;
  held = next;
  latched |= edge;

  if (pairingOpen) {
    clearHeld();
    return true;
  }
  handleEdges(edge);
  return true;
}

function checkSilence(now = performance.now()) {
  if (!control.active || control.silent) return false;
  if (now - control.lastActivity <= DISCONNECT_TIMEOUT_MS) return false;
  markLost({ silent: true, now });
  return true;
}

function afterFrame() {
  if (latched !== 0) latched = 0;
}

function getRemoteState() {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    generation: control.generation,
    lastSeq: control.lastSeq,
    active: control.active,
    connected: control.active && !control.silent,
    silent: control.silent,
    requireStart: control.requireStart,
    held,
    latched,
    lastActivity: control.lastActivity,
    lastActivityAgeMs: Math.max(0, now - control.lastActivity),
  };
}

function getGameSnapshot() {
  const snapshot = readGame() || {};
  const picker = document.getElementById("cupcake-style");
  return {
    board: Array.isArray(snapshot.board) ? snapshot.board.slice() : [],
    score: snapshot.score ?? 0,
    finished: Boolean(snapshot.finished),
    reachedGoal: Boolean(snapshot.reachedGoal),
    style: snapshot.style ?? (picker ? picker.value : null),
    busy: Boolean(snapshot.busy),
    styleOptions: picker ? picker.options.length : 0,
    pairingOpen,
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  clearHeld();
}

const adapter = {
  getRemoteState,
  controllerConnected,
  controllerReconnected,
  controllerDisconnected,
  handleInput,
  noteActivity,
  checkSilence,
  afterFrame,
  getGameSnapshot,
  onPairingOpenChange,
};

function frameLoop(frameTime) {
  displaySessionTick();
  displaySessionAfterRender(frameTime);
  requestAnimationFrame(frameLoop);
}

export function initCupcake2048Display() {
  if (initialized) return;
  initialized = true;

  initDisplaySession({
    gameId: "cupcake-2048",
    adapter,
  });

  const connectButton = document.getElementById("connect-controller");
  if (connectButton) {
    connectButton.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter" || event.key === "Spacebar") {
        event.stopPropagation();
      }
    });
    connectButton.addEventListener("click", (event) => {
      event.preventDefault();
      openPairingOverlay();
    });
  }

  requestAnimationFrame(frameLoop);
}

initCupcake2048Display();
