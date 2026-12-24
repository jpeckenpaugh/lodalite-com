// River Rush display adapter: maps the shared controller bitmask onto the
// boat game, adds pause/restart semantics, clears held steering on disconnect
// or silence, and runs the shared display session shell from its own loop.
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

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;
let lastRemoteSteerKey = null;
let restartOpen = false;
let restartModal = null;

const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

function gameApi() {
  return globalThis.riverRush?.control || null;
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
    console.error("[lodalite] River Rush remote action failed", error);
    return false;
  }
}

function clickElement(id) {
  const element = document.getElementById(id);
  if (!element || typeof element.click !== "function") return false;
  element.click();
  return true;
}

function getShopDialog() {
  return document.querySelector("dialog");
}

function isShopOpen() {
  const dialog = getShopDialog();
  return Boolean(dialog && dialog.open);
}

function closeShopDialog() {
  const dialog = getShopDialog();
  if (!dialog || !dialog.open) return false;
  try {
    dialog.close();
    return true;
  } catch {
    return false;
  }
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function applyRemoteSteer(force = false) {
  const state = gameStateName();
  let value;
  if (!control.active || control.silent) {
    value = null;
  } else if (pairingOpen || restartOpen || state !== "playing") {
    value = 0;
  } else {
    const mask = (held | latched) & (A | B | LEFT | RIGHT);
    const right = Boolean(mask & (A | RIGHT));
    const left = Boolean(mask & (B | LEFT));
    value = right && !left ? 1 : left && !right ? -1 : 0;
  }
  const key = value === null ? "native" : String(value);
  if (!force && key === lastRemoteSteerKey) return;
  lastRemoteSteerKey = key;
  try {
    gameApi()?.setRemoteSteer?.(value);
  } catch (error) {
    console.error("[lodalite] failed to apply River Rush remote steering", error);
  }
}

function restartOverlay() {
  return document.getElementById("restartOverlay");
}

function showRestartOverlay(show) {
  const overlay = restartOverlay();
  if (!overlay) return;
  overlay.hidden = !show;
  overlay.setAttribute("aria-hidden", show ? "false" : "true");
}

function isRestartModalOpen() {
  return restartOpen;
}

function openRestartModal() {
  if (restartOpen) return true;
  if (pairingOpen || isShopOpen()) return false;
  const state = gameStateName();
  if (state !== "playing" && state !== "paused") return false;
  // After a controller reconnect only Start may resume; do not let Select
  // restart around that gate.
  if (control.requireStart) return false;
  if (state === "playing" && !callGame("pause")) return false;
  if (gameStateName() !== "paused") return false;
  restartModal = { previousState: state };
  restartOpen = true;
  showRestartOverlay(true);
  document.getElementById("restartConfirmYes")?.focus?.({ preventScroll: true });
  applyRemoteSteer(true);
  return true;
}

function confirmRestartModal() {
  if (!restartOpen) return false;
  restartOpen = false;
  restartModal = null;
  showRestartOverlay(false);
  control.requireStart = false;
  callGame("restart");
  applyRemoteSteer(true);
  return true;
}

function cancelRestartModal({ resume = true } = {}) {
  if (!restartOpen) return false;
  const modal = restartModal;
  restartOpen = false;
  restartModal = null;
  showRestartOverlay(false);
  if (resume && modal?.previousState === "playing" && !control.requireStart) {
    callGame("resume");
  }
  applyRemoteSteer(true);
  return true;
}

function getTitleControls() {
  const section = document.querySelector("section");
  if (!section || section.hidden) return [];
  return ["start", "shopButton", "pace"]
    .map((id) => document.getElementById(id))
    .filter(
      (element) =>
        Boolean(element) &&
        section.contains(element) &&
        !element.disabled &&
        element.offsetParent !== null,
    );
}

function cyclePace(direction) {
  const pace = document.getElementById("pace");
  if (!pace || !pace.options.length) return;
  const count = pace.options.length;
  const next = (pace.selectedIndex + direction + count) % count;
  pace.selectedIndex = next;
  pace.value = pace.options[next].value;
}

function titlePaceElement() {
  return document.getElementById("pace");
}

function handleTitleEdges(edge, state) {
  const controls = getTitleControls();
  if (!controls.length) return;
  if (state === "over" && (edge & B)) {
    callGame("returnToTitle");
    return;
  }
  if (edge & (A | START)) {
    const current = controls.includes(document.activeElement)
      ? document.activeElement
      : controls[0];
    if (current === titlePaceElement()) clickElement("start");
    else current.click();
    if (isShopOpen()) focusShopIndex(0, 1);
    return;
  }
  if (!(edge & (UP | DOWN | LEFT | RIGHT))) return;
  const pace = titlePaceElement();
  if (document.activeElement === pace && !(edge & (UP | DOWN)) && (edge & (LEFT | RIGHT))) {
    cyclePace(edge & RIGHT ? 1 : -1);
    return;
  }
  if (edge & (LEFT | RIGHT | UP | DOWN)) {
    let index = controls.indexOf(document.activeElement);
    if (index < 0) index = 0;
    const direction = edge & (RIGHT | DOWN) ? 1 : -1;
    index = (index + direction + controls.length) % controls.length;
    controls[index].focus({ preventScroll: true });
  }
}

function shopNavItems() {
  const dialog = getShopDialog();
  if (!dialog) return [];
  const items = [...dialog.querySelectorAll("#goods button")];
  const close = dialog.querySelector("#closeShop");
  return close ? [...items, close] : items;
}

function focusShopIndex(preferred = 0, direction = 1) {
  const items = shopNavItems();
  if (!items.length) return null;
  const count = items.length;
  const start = ((preferred % count) + count) % count;
  const step = direction < 0 ? -1 : 1;
  for (let attempt = 0; attempt < count; attempt += 1) {
    const item = items[(((start + attempt * step) % count) + count) % count];
    if (!item.disabled) {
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
    if (!item.disabled) {
      item.focus({ preventScroll: true });
      return;
    }
  }
}

function handleShopEdges(edge) {
  if (edge & (B | SELECT | START)) {
    closeShopDialog();
    applyRemoteSteer(true);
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
    if (!items.length) return;
    let active = document.activeElement;
    if (!items.includes(active) || active.disabled) active = focusShopIndex(0, 1);
    if (!active || active.disabled) return;
    const index = items.indexOf(active);
    const closing = active.id === "closeShop";
    active.click();
    if (!closing && isShopOpen()) focusShopIndex(Math.max(0, index), 1);
  }
}

function handleEdges(edge) {
  if (!edge || pairingOpen) return;

  if (restartOpen) {
    if (edge & (A | START)) confirmRestartModal();
    else if (edge & (B | SELECT)) cancelRestartModal();
    return;
  }

  if (isShopOpen()) {
    handleShopEdges(edge);
    return;
  }

  const state = gameStateName();

  if (state === "playing") {
    if (edge & START) {
      callGame("pause");
      applyRemoteSteer(true);
      return;
    }
    if (edge & SELECT) {
      openRestartModal();
      return;
    }
    return;
  }

  if (state === "paused") {
    if (edge & START) {
      if (callGame("resume")) control.requireStart = false;
      applyRemoteSteer(true);
      return;
    }
    if (control.requireStart) return;
    if (edge & A) {
      if (callGame("resume")) control.requireStart = false;
      applyRemoteSteer(true);
      return;
    }
    if (edge & SELECT) {
      openRestartModal();
      return;
    }
    return;
  }

  if (state === "ready" || state === "over") {
    if (state === "over" && (edge & SELECT)) {
      control.requireStart = false;
      callGame("returnToTitle");
      applyRemoteSteer(true);
      return;
    }
    handleTitleEdges(edge, state);
  }
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;

  if (restartOpen) {
    restartOpen = false;
    restartModal = null;
    showRestartOverlay(false);
  }

  const state = gameStateName();
  if (state === "playing") {
    callGame("pause");
    control.requireStart = true;
  } else if (state === "paused") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteSteer(true);
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearHeld();
  applyRemoteSteer(true);
}

function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();

  if (restartOpen) {
    restartOpen = false;
    restartModal = null;
    showRestartOverlay(false);
  }

  const state = gameStateName();
  if (state === "playing") {
    callGame("pause");
    control.requireStart = true;
  } else if (state === "paused") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteSteer(true);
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
    applyRemoteSteer(true);
    return true;
  }

  handleEdges(edge);
  applyRemoteSteer(true);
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
    applyRemoteSteer();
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
  const state = snapshot.state ?? null;
  return {
    state,
    paused: state === "paused" || Boolean(snapshot.paused) || restartOpen,
    score: snapshot.score ?? 0,
    distance: snapshot.distance ?? 0,
    distanceMeters: snapshot.distanceMeters ?? 0,
    coins: snapshot.coins ?? 0,
    earned: snapshot.earned ?? 0,
    chests: snapshot.chests ?? 0,
    shield: snapshot.shield ?? 0,
    air: snapshot.air ?? 0,
    boatX: snapshot.boatX ?? 0,
    velocity: snapshot.velocity ?? 0,
    pace: snapshot.pace ?? null,
    held: Boolean(snapshot.held),
    remoteSteer: snapshot.remoteSteer ?? null,
    shopOpen: isShopOpen(),
    restartOpen,
    panelVisible: Boolean(snapshot.panelVisible),
    pauseVisible: Boolean(snapshot.pauseVisible) || restartOpen,
    requireStart: control.requireStart,
    pairingOpen,
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  clearHeld();
  applyRemoteSteer(true);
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
  isRestartModalOpen,
  openRestartModal,
  confirmRestartModal,
  cancelRestartModal,
};

function frameLoop(frameTime) {
  applyRemoteSteer();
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

export function initRiverRushDisplay() {
  if (initialized) return;
  initialized = true;

  applyRemoteSteer(true);
  initDisplaySession({
    gameId: "river-rush",
    adapter,
    shouldIgnoreShortcut,
  });

  document.getElementById("restartConfirmYes")?.addEventListener("click", (event) => {
    event.preventDefault();
    confirmRestartModal();
  });
  document.getElementById("restartConfirmNo")?.addEventListener("click", (event) => {
    event.preventDefault();
    cancelRestartModal();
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

initRiverRushDisplay();
