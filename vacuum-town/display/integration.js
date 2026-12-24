// Vacuum Town display adapter: maps the shared remote button bitmask onto the
// classic Vacuum Town script, enforces reconnect/silence semantics, and runs
// the shared display session from its own animation-frame loop.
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
const DIRECTION_MASK = UP | DOWN | LEFT | RIGHT;
const NEUTRAL_DIRECTIONS = Object.freeze({
  up: false,
  down: false,
  left: false,
  right: false,
});

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;
let lastRemoteKey = null;
let pendingShopIntent = null;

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
    const api = globalThis.vacuumTown?.control;
    return api && typeof api.getState === "function" ? api.getState() : null;
  } catch {
    return null;
  }
}

function gameStateName() {
  const state = readGame()?.state;
  return typeof state === "string" ? state : null;
}

function isShopOpen() {
  const shop = document.getElementById("shop");
  return Boolean(shop && shop.open);
}

function clickElement(id) {
  const element = document.getElementById(id);
  if (!element || typeof element.click !== "function") return false;
  element.click();
  return true;
}

function clickPause() {
  if (gameStateName() !== "playing") return false;
  return clickElement("pause");
}

function clickStart() {
  return clickElement("start");
}

function resumeViaStart() {
  const clicked = clickStart();
  if (clicked && gameStateName() !== "paused") {
    control.requireStart = false;
  }
  return clicked;
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function remoteDirectionsFor(mask) {
  return {
    up: Boolean(mask & UP),
    down: Boolean(mask & DOWN),
    left: Boolean(mask & LEFT),
    right: Boolean(mask & RIGHT),
  };
}

function directionKey(directions) {
  return `${directions.up ? 1 : 0}${directions.down ? 1 : 0}${directions.left ? 1 : 0}${directions.right ? 1 : 0}`;
}

function applyRemoteDirections(force = false) {
  const state = gameStateName();
  const blocked = pairingOpen || isShopOpen() || state !== "playing";
  const directions = blocked
    ? NEUTRAL_DIRECTIONS
    : remoteDirectionsFor((held | latched) & DIRECTION_MASK);
  const key = directionKey(directions);
  if (!force && key === lastRemoteKey) return;
  lastRemoteKey = key;
  try {
    globalThis.vacuumTown?.control?.setRemoteInput?.({ ...directions });
  } catch (error) {
    console.error("[lodalite] failed to apply Vacuum Town remote input", error);
  }
}

function closeShop() {
  const shop = document.getElementById("shop");
  if (!shop || !shop.open) return false;
  try {
    shop.close();
  } catch {
    return false;
  }
  return true;
}

function handleShopCloseEvent() {
  // The dialog's close event is dispatched after the game's own close handler
  // (registered earlier), so shopResume auto-resume has already happened here.
  const intent = pendingShopIntent;
  pendingShopIntent = null;
  let state = gameStateName();

  if (intent?.type === "start") {
    if (state === "paused") {
      resumeViaStart();
    } else if (state === "playing" && control.requireStart) {
      // Start itself was pressed, so resuming from the disconnect pause is allowed.
      control.requireStart = false;
    }
  } else if (intent?.type === "back") {
    if (control.requireStart) {
      // A reconnect must not resume just because closing the shop auto-resumed.
      if (state === "playing") {
        clickPause();
        state = gameStateName();
      }
    } else if (state === "paused") {
      resumeViaStart();
    }
  } else if (control.requireStart && state === "playing") {
    // The laptop closed a shop that was opened during play while Start was required.
    clickPause();
  }

  if (control.requireStart && gameStateName() !== "paused") {
    // Leave requireStart intact for a paused game; a non-paused state has no resume prompt.
    if (gameStateName() === "ready" || gameStateName() === "ended") {
      control.requireStart = false;
    }
  }
  applyRemoteDirections();
}

function handleShopEdges(edge) {
  if (edge & START) {
    pendingShopIntent = { type: "start" };
    if (!closeShop()) pendingShopIntent = null;
    return;
  }
  if (edge & B) {
    pendingShopIntent = { type: "back" };
    if (!closeShop()) pendingShopIntent = null;
    return;
  }
  // A and the D-pad do nothing behind the shop modal.
}

function handleEdges(edge) {
  if (!edge || pairingOpen) return;

  const state = gameStateName();
  if (isShopOpen()) {
    handleShopEdges(edge);
    return;
  }

  if (state === "playing") {
    if (edge & START) {
      clickPause();
      return;
    }
    if (edge & B) {
      clickPause();
      return;
    }
    // A is a no-op while playing, and there are no X/Y/SELECT actions yet.
    return;
  }

  if (state === "paused") {
    if (edge & START) {
      resumeViaStart();
      return;
    }
    if (control.requireStart) {
      // After disconnect/silence/reconnect only Start may resume.
      return;
    }
    if (edge & (A | B)) {
      resumeViaStart();
    }
    return;
  }

  if (state === "ready" || state === "ended") {
    if (edge & (A | START)) {
      clickStart();
    }
    return;
  }
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;

  const state = gameStateName();
  if (state === "playing") {
    clickPause();
    control.requireStart = true;
  } else if (state === "paused") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteDirections(true);
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearHeld();
  applyRemoteDirections(true);
}

function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();

  const state = gameStateName();
  if (state === "playing") {
    clickPause();
    control.requireStart = true;
  } else if (state === "paused") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteDirections(true);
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
    // The same controller woke up after a silence timeout; keep any resume requirement.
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
    // Modal pairing overlay: ignore gameplay and start from neutral afterwards.
    clearHeld();
    applyRemoteDirections(true);
    return true;
  }

  handleEdges(edge);
  // Apply immediately (even for held directions / short taps) and keep short
  // direction presses latched for at least one game frame.
  applyRemoteDirections(true);
  return true;
}

function checkSilence(now = performance.now()) {
  if (!control.active || control.silent) return false;
  if (now - control.lastActivity <= DISCONNECT_TIMEOUT_MS) return false;
  markLost({ silent: true, now });
  return true;
}

function afterFrame() {
  if (latched !== 0) {
    latched = 0;
    applyRemoteDirections();
  }
  if (control.requireStart && gameStateName() !== "paused") {
    control.requireStart = false;
  }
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
  const setup = document.getElementById("setup");
  const overlay = document.getElementById("overlay");
  const hud = document.getElementById("hud");
  return {
    state: snapshot.state ?? null,
    score: snapshot.score ?? 0,
    eaten: snapshot.eaten ?? 0,
    remaining: snapshot.remaining ?? 0,
    level: snapshot.level ?? null,
    best: snapshot.best ?? 0,
    demo: Boolean(snapshot.demo),
    hole: snapshot.hole ? { ...snapshot.hole } : null,
    setupVisible: Boolean(setup && !setup.hidden),
    overlayVisible: Boolean(overlay && !overlay.hidden),
    hudVisible: Boolean(hud && !hud.hidden),
    shopOpen: isShopOpen(),
    pairingOpen,
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  clearHeld();
  applyRemoteDirections(true);
}

function onGameEvent() {
  applyRemoteDirections();
}

function onShopClose() {
  handleShopCloseEvent();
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
  applyRemoteDirections();
  displaySessionTick();
  displaySessionAfterRender(frameTime);
  requestAnimationFrame(frameLoop);
}

export function initVacuumTownDisplay() {
  if (initialized) return;
  initialized = true;

  applyRemoteDirections(true);
  window.addEventListener("vacuumTown:event", onGameEvent);
  document.getElementById("shop")?.addEventListener("close", onShopClose);

  initDisplaySession({
    gameId: "vacuum-town",
    adapter,
  });

  const connectButton = document.getElementById("connect-controller");
  if (connectButton) {
    connectButton.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter" || event.key === "Spacebar") {
        // Keep the game's window-level Space handler from cancelling the
        // button's native keyboard activation.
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

initVacuumTownDisplay();
