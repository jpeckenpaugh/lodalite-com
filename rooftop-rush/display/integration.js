// Rooftop Rush display adapter: maps the shared controller bitmask onto the
// game's control seam, pauses on pause/disconnect/silence, and runs the shared
// display session shell from its own animation-frame loop.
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

const { UP, DOWN, LEFT, RIGHT, A, B, START, SELECT } = BUTTON_BITS;
const ALL_MENU_DIRECTIONS = UP | DOWN | LEFT | RIGHT;

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;
let lastRemoteInputKey = null;

const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

function gameApi() {
  return globalThis.rooftopRush?.control || null;
}

function readGame() {
  try {
    const api = gameApi();
    return api && typeof api.getState === "function" ? api.getState() : null;
  } catch {
    return null;
  }
}

function gameStateName() {
  const state = readGame()?.state;
  return typeof state === "string" ? state : null;
}

function callGame(name, ...args) {
  const api = gameApi();
  if (!api || typeof api[name] !== "function") return false;
  try {
    return Boolean(api[name](...args));
  } catch (error) {
    console.error("[lodalite] Rooftop Rush remote action failed", error);
    return false;
  }
}

function clickElement(id) {
  const element = document.getElementById(id);
  if (!element || typeof element.click !== "function") return false;
  element.click();
  return true;
}

function isShopOpen() {
  const state = gameStateName();
  if (state === "shopping") return true;
  const shop = document.getElementById("shop");
  return Boolean(shop && !shop.classList.contains("hidden"));
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function remoteInputFor(mask) {
  return {
    up: Boolean(mask & UP),
    down: Boolean(mask & DOWN),
    left: Boolean(mask & LEFT),
    right: Boolean(mask & RIGHT),
    a: Boolean(mask & A),
    b: Boolean(mask & B),
  };
}

function remoteInputKey(input) {
  return `${input.up ? 1 : 0}${input.down ? 1 : 0}${input.left ? 1 : 0}${input.right ? 1 : 0}${input.a ? 1 : 0}${input.b ? 1 : 0}`;
}

function applyRemoteInput(force = false) {
  const state = gameStateName();
  const blocked = pairingOpen || state !== "playing";
  const input = remoteInputFor(blocked ? 0 : (held | latched));
  const key = remoteInputKey(input);
  if (!force && key === lastRemoteInputKey) return;
  lastRemoteInputKey = key;
  try {
    gameApi()?.setRemoteInput?.(input);
  } catch (error) {
    console.error("[lodalite] failed to apply Rooftop Rush remote input", error);
  }
}

function menuButtons() {
  const overlay = document.getElementById("overlay");
  if (!overlay || overlay.classList.contains("hidden")) return [];
  return [...overlay.querySelectorAll(".title-actions button")].filter(
    (button) =>
      !button.classList.contains("hidden") &&
      !button.disabled &&
      button.offsetParent !== null,
  );
}

function cycleMenu(edge) {
  const buttons = menuButtons();
  if (!buttons.length) return;
  let index = buttons.indexOf(document.activeElement);
  if (index < 0) index = 0;
  const direction = edge & (RIGHT | DOWN) ? 1 : edge & (LEFT | UP) ? -1 : 0;
  if (direction) {
    index = (index + direction + buttons.length) % buttons.length;
    buttons[index].focus({ preventScroll: true });
    return;
  }
  if (edge & (A | START)) {
    buttons[index].click();
    if (gameStateName() === "shopping") focusShopIndex(0, 1);
  }
}

function shopNavItems() {
  const items = [...document.querySelectorAll("#shopItems button")];
  const close = document.getElementById("closeShop");
  return close ? [...items, close] : items;
}

function isShopItemEnabled(item) {
  return Boolean(item && !item.disabled);
}

function focusShopIndex(preferred = 0, direction = 1) {
  const items = shopNavItems();
  if (!items.length) return null;
  const count = items.length;
  const start = ((preferred % count) + count) % count;
  const step = direction < 0 ? -1 : 1;
  for (let attempt = 0; attempt < count; attempt += 1) {
    const item = items[(((start + attempt * step) % count) + count) % count];
    if (isShopItemEnabled(item)) {
      item.focus({ preventScroll: true });
      return item;
    }
  }
  return null;
}

function moveShopFocus(direction) {
  const items = shopNavItems();
  if (!items.length) return;
  const count = items.length;
  let index = items.indexOf(document.activeElement);
  if (index < 0) index = direction > 0 ? -1 : 0;
  for (let attempt = 1; attempt <= count; attempt += 1) {
    const item = items[(((index + direction * attempt) % count) + count) % count];
    if (isShopItemEnabled(item)) {
      item.focus({ preventScroll: true });
      return;
    }
  }
}

function closeShopFromRemote() {
  clickElement("closeShop");
}

function handleShopEdges(edge) {
  if (control.requireStart) {
    // After a controller reconnect, Start is required to leave the shop and
    // resume the run.
    if (edge & START) {
      closeShopFromRemote();
      if (gameStateName() !== "paused") control.requireStart = false;
    }
    return;
  }
  if (edge & (START | B | SELECT)) {
    closeShopFromRemote();
    return;
  }
  if (edge & (UP | LEFT)) {
    moveShopFocus(-1);
    return;
  }
  if (edge & (DOWN | RIGHT)) {
    moveShopFocus(1);
    return;
  }
  if (edge & A) {
    const items = shopNavItems();
    let active = document.activeElement;
    if (!items.includes(active)) active = focusShopIndex(0, 1);
    if (!active || !isShopItemEnabled(active)) return;
    const index = items.indexOf(active);
    active.click();
    if (gameStateName() === "shopping") focusShopIndex(Math.max(0, index), 1);
  }
}

function handleEdges(edge) {
  if (!edge || pairingOpen) return;
  const state = gameStateName();

  if (state === "shopping" || isShopOpen()) {
    handleShopEdges(edge);
    return;
  }

  if (state === "playing") {
    if (edge & LEFT) callGame("remotePress", "left");
    if (edge & RIGHT) callGame("remotePress", "right");
    if (edge & (UP | A)) callGame("remotePress", "up");
    if (edge & (DOWN | B)) callGame("remotePress", "down");
    if (edge & SELECT) {
      callGame("toggleShop");
      if (gameStateName() === "shopping") focusShopIndex(0, 1);
      return;
    }
    if (edge & START) {
      callGame("pause");
    }
    return;
  }

  if (state === "paused") {
    if (edge & START) {
      if (callGame("resume")) control.requireStart = false;
      return;
    }
    if (control.requireStart) return;
    if (edge & A) {
      if (callGame("resume")) control.requireStart = false;
    }
    return;
  }

  if (state === "tutorial") {
    if (edge & (A | START)) clickElement("beginRun");
    return;
  }

  if (state === "ready" || state === "over") {
    if (state === "over" && (edge & SELECT)) {
      callGame("toggleShop");
      if (gameStateName() === "shopping") focusShopIndex(0, 1);
      return;
    }
    if (state === "over" && (edge & B)) {
      clickElement("homeButton");
      return;
    }
    if (edge & ALL_MENU_DIRECTIONS) {
      cycleMenu(edge);
      return;
    }
    if (edge & (A | START)) cycleMenu(edge);
  }
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;

  const state = gameStateName();
  if (state === "playing") {
    callGame("pause");
    control.requireStart = true;
  } else if (state === "paused" || state === "shopping") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteInput(true);
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearHeld();
  applyRemoteInput(true);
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
    callGame("pause");
    control.requireStart = true;
  } else if (state === "paused" || state === "shopping") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteInput(true);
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
    applyRemoteInput(true);
    return true;
  }

  handleEdges(edge);
  applyRemoteInput(true);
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
    applyRemoteInput();
  }
  const state = gameStateName();
  if (control.requireStart && state !== "paused" && state !== "shopping") {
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
  const shop = document.getElementById("shop");
  const overlay = document.getElementById("overlay");
  const tutorial = document.getElementById("tutorial");
  const pause = document.getElementById("pauseOverlay");
  const state = snapshot.state ?? null;
  return {
    state,
    paused: state === "paused" || Boolean(snapshot.paused),
    score: snapshot.score ?? 0,
    distance: snapshot.distance ?? 0,
    coins: snapshot.coins ?? 0,
    lane: snapshot.lane ?? null,
    powers: Array.isArray(snapshot.powers) ? [...snapshot.powers] : [],
    crouching: Boolean(snapshot.crouching),
    jumping: Boolean(snapshot.jumping),
    tutorialOpen: state === "tutorial" || Boolean(tutorial && !tutorial.classList.contains("hidden")),
    shopOpen: isShopOpen(),
    over: state === "over",
    ready: state === "ready",
    shopVisible: Boolean(shop && !shop.classList.contains("hidden")),
    overlayVisible: Boolean(overlay && !overlay.classList.contains("hidden")),
    pauseVisible: Boolean(pause && !pause.classList.contains("hidden")),
    requireStart: control.requireStart,
    pairingOpen,
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  clearHeld();
  applyRemoteInput(true);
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
  applyRemoteInput();
  displaySessionTick();
  displaySessionAfterRender(frameTime);
  requestAnimationFrame(frameLoop);
}

function shouldIgnoreShortcut() {
  const active = document.activeElement;
  if (!active) return false;
  const tag = String(active.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(active.isContentEditable);
}

export function initRooftopRushDisplay() {
  if (initialized) return;
  initialized = true;

  applyRemoteInput(true);
  initDisplaySession({
    gameId: "rooftop-rush",
    adapter,
    shouldIgnoreShortcut,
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

initRooftopRushDisplay();
