// Threat Sweep display adapter: maps the shared remote bitmask onto the
// keyboard/gamepad cursor layer in app.js and enforces reconnect/silence
// semantics through the shared display session.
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
const DIRECTION_MASK = UP | DOWN | LEFT | RIGHT;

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
  return globalThis.threatSweep?.control || null;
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

function isInMission(snap = gameSnapshot()) {
  return Boolean(snap && snap.screen === "mission" && snap.attempt && !snap.result);
}

function moveFromEdge(ctrl, edge) {
  if (edge & UP) ctrl.moveDirection?.(0, -1);
  if (edge & DOWN) ctrl.moveDirection?.(0, 1);
  if (edge & LEFT) ctrl.moveDirection?.(-1, 0);
  if (edge & RIGHT) ctrl.moveDirection?.(1, 0);
}

function handleMissionEdges(ctrl, edge) {
  moveFromEdge(ctrl, edge);
  if (edge & A) ctrl.useTool?.();
  if (edge & B) ctrl.cycleTool?.();
  if (edge & X) ctrl.selectTool?.("scan");
  if (edge & Y) ctrl.selectTool?.("clear");
  if (edge & SELECT) ctrl.selectTool?.("mark");
  if (edge & START) ctrl.pause?.("Game paused.", "user");
}

function handlePausedEdges(ctrl, edge) {
  if (edge & START) {
    ctrl.resume?.();
    return;
  }
  moveFromEdge(ctrl, edge);
  if (edge & A) ctrl.activate?.();
  if (edge & B) ctrl.back?.();
}

function handleMenuEdges(ctrl, edge) {
  moveFromEdge(ctrl, edge);
  if (edge & A) ctrl.activate?.();
  if (edge & B) ctrl.back?.();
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
    // Reconnected/silent controller: only START may leave the gate.
    if (edge & START) {
      control.requireStart = false;
      ctrl.setRequireStart?.(false);
      if (ctrl.isPaused?.()) ctrl.resume?.();
    }
    return true;
  }

  if (snap.paused) {
    handlePausedEdges(ctrl, edge);
    return true;
  }

  if (snap.screen === "mission") {
    if (!snap.result) handleMissionEdges(ctrl, edge);
  } else if (snap.screen === "home" || snap.screen === "results") {
    handleMenuEdges(ctrl, edge);
  }
  return true;
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;
  const snap = gameSnapshot();
  const ctrl = gameControl();
  if (isInMission(snap)) {
    ctrl?.pause?.(
      silent ? "Controller silent — press Start to resume." : "Controller disconnected — press Start to resume.",
      "controller",
    );
    control.requireStart = true;
    ctrl?.setRequireStart?.(true);
  } else if (snap?.paused && snap.screen === "mission") {
    control.requireStart = true;
    ctrl?.setRequireStart?.(true);
  } else {
    control.requireStart = false;
    ctrl?.setRequireStart?.(false);
  }
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();
  const snap = gameSnapshot();
  // Preserve a post-disconnect Start gate if a fresh pairing replaces a lost
  // controller mid-mission; otherwise a normal first connection is free.
  const gatedPause = Boolean(
    snap?.paused &&
      snap?.screen === "mission" &&
      /controller|press start/i.test(snap.pauseMessage || ""),
  );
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
  const snap = gameSnapshot();
  const ctrl = gameControl();
  if (snap?.screen === "mission" && !snap.result) {
    ctrl?.pause?.("Controller reconnected — press Start to resume.", "controller");
    control.requireStart = true;
    ctrl?.setRequireStart?.(true);
  } else if (snap?.paused && snap.screen === "mission") {
    control.requireStart = true;
    ctrl?.setRequireStart?.(true);
  } else {
    control.requireStart = false;
    ctrl?.setRequireStart?.(false);
  }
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
  if (control.requireStart) {
    const snap = gameSnapshot();
    if (!snap || (snap.screen !== "mission" && !snap.paused)) {
      control.requireStart = false;
      gameControl()?.setRequireStart?.(false);
    }
  }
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

function initThreatSweepDisplay() {
  if (initialized) return;
  initialized = true;

  initDisplaySession({ gameId: "threat-sweep", adapter });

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

initThreatSweepDisplay();
