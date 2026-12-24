// Minesweeper display adapter: maps the shared remote bitmask onto the
// arcade cabinet cursor/menu layer and enforces pause, pairing, silence, and
// reconnect semantics through the shared display session.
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

const { UP, DOWN, LEFT, RIGHT, A, B, X, Y, START, SELECT } = BUTTON_BITS;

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

function gameControl() {
  return globalThis.minesweeper?.control || null;
}

function gameSnapshot() {
  try {
    return gameControl()?.snapshot?.() || null;
  } catch {
    return null;
  }
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function moveFromEdge(ctrl, edge) {
  if (edge & UP) ctrl.moveDirection?.(0, -1);
  if (edge & DOWN) ctrl.moveDirection?.(0, 1);
  if (edge & LEFT) ctrl.moveDirection?.(-1, 0);
  if (edge & RIGHT) ctrl.moveDirection?.(1, 0);
}

function handleInput(seq, buttons, now = performance.now()) {
  if (!Number.isInteger(seq) || !Number.isInteger(buttons)) return false;
  if (!control.active && !control.silent) return false;
  if (control.silent) {
    control.silent = false;
    control.active = true;
  }
  control.lastActivity = now;
  if (seq <= control.lastSeq) return false;
  control.lastSeq = seq;

  const next = buttons & BUTTON_MASK;
  const previous = held;
  const edge = next & ~previous;
  held = next;
  latched |= edge;

  if (pairingOpen) {
    clearHeld();
    return true;
  }

  const ctrl = gameControl();
  if (!ctrl) return true;
  const snap = ctrl.snapshot?.() || {};

  if (control.requireStart) {
    // Only START clears the reconnect/silence gate; neutral and A stay gated.
    if (edge & START) {
      control.requireStart = false;
      ctrl.setRequireStart?.(false);
      if (ctrl.isPaused?.()) ctrl.resume?.();
    }
    return true;
  }

  if (snap.paused) {
    if (edge & START) {
      ctrl.resume?.();
      return true;
    }
    moveFromEdge(ctrl, edge);
    if (edge & A) ctrl.primaryAction?.();
    if (edge & B) ctrl.secondaryAction?.();
    return true;
  }

  moveFromEdge(ctrl, edge);
  if (edge & A) ctrl.primaryAction?.();
  if (edge & B) ctrl.secondaryAction?.();
  if (edge & X) ctrl.toggleFlagMode?.();
  if (edge & Y) ctrl.resetActive?.();
  if (edge & SELECT) ctrl.cycleMode?.(1);
  if (edge & START) ctrl.pause?.("Game paused.", "user");
  return true;
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;
  control.requireStart = true;
  const ctrl = gameControl();
  ctrl?.setRequireStart?.(true);
  ctrl?.pause?.(
    silent ? "Controller silent — press Start to resume." : "Controller disconnected — press Start to resume.",
    "controller",
  );
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();
  const snap = gameSnapshot();
  const gatedPause = Boolean(snap?.paused && snap?.pauseReason === "controller");
  control.requireStart = gatedPause;
  gameControl()?.setRequireStart?.(gatedPause);
}

function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();
  const ctrl = gameControl();
  control.requireStart = true;
  ctrl?.setRequireStart?.(true);
  ctrl?.pause?.("Controller reconnected — press Start to resume.", "controller");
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

function checkSilence(now = performance.now()) {
  if (!control.active || control.silent) return false;
  if (now - control.lastActivity <= DISCONNECT_TIMEOUT_MS) return false;
  markLost({ silent: true, now });
  return true;
}

function afterFrame() {
  if (latched !== 0) latched = 0;
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  clearHeld();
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
    pairingOpen,
  };
}

function getGameSnapshot() {
  const snap = gameSnapshot() || {};
  return {
    ...snap,
    pairingOpen,
  };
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

function initMinesweeperDisplay() {
  if (initialized) return;
  initialized = true;

  initDisplaySession({ gameId: "minesweeper", adapter });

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

initMinesweeperDisplay();
