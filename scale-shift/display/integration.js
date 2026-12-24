// SCALE//SHIFT display adapter: maps the shared remote bitmask onto the
// one-button runner, implements real pause/resume on disconnect/silence, and
// provides D-pad/A/B focus navigation for its menus, shop, ranks, and pause
// modal. Remote X toggles mute; Y opens/closes the ranks modal (pausing play
// while it is open); Select opens the shop; B backs out of modals.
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
const DIRECTION_BITS = [
  [UP, "up"],
  [DOWN, "down"],
  [LEFT, "left"],
  [RIGHT, "right"],
];

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;
let shopPausedFromPlay = false;
let ranksPausedFromPlay = false;
let lastRemoteHold = false;

const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

function api() {
  try {
    return globalThis.scaleShift?.control || null;
  } catch {
    return null;
  }
}

function readGame() {
  try {
    return api()?.getState?.() || null;
  } catch {
    return null;
  }
}

function gameStateName() {
  return readGame()?.state || null;
}

function element(id) {
  return document.getElementById(id);
}

function isOpen(node) {
  return Boolean(node && !node.classList.contains("hidden"));
}

function muteLabel() {
  return element("mute-btn")?.textContent?.trim() || "";
}

function isMuted() {
  return /OFF/i.test(muteLabel());
}

function clickElement(node) {
  if (!node || node.disabled || typeof node.click !== "function") return false;
  node.click();
  return true;
}

function clickById(id) {
  return clickElement(element(id));
}

function isUsable(node) {
  if (!node || node.disabled || node.hidden) return false;
  if (node.closest(".overlay.hidden") || node.closest("[hidden]")) return false;
  if (node.getClientRects().length === 0) return false;
  const style = getComputedStyle(node);
  return style.display !== "none" && style.visibility !== "hidden";
}

function applyRemoteHold(active) {
  const want = Boolean(active);
  if (lastRemoteHold === want) return;
  lastRemoteHold = want;
  try {
    api()?.setRemoteHold?.(want);
  } catch (error) {
    console.error("[lodalite] failed to apply SCALE//SHIFT remote hold", error);
  }
}

function clearHeld() {
  held = 0;
  latched = 0;
  applyRemoteHold(false);
}

function syncRemoteHold(mask = held) {
  const state = gameStateName();
  const blocked =
    pairingOpen ||
    control.requireStart ||
    control.silent ||
    state !== "playing" ||
    isOpen(element("shop-modal")) ||
    isOpen(element("ranks-modal")) ||
    isOpen(element("pause-modal")) ||
    isOpen(element("overlay"));
  applyRemoteHold(!blocked && Boolean(mask & A));
}

function getScope() {
  const shop = element("shop-modal");
  if (isOpen(shop)) {
    const items = [...shop.querySelectorAll(".shop-item, button")].filter(isUsable);
    return {
      kind: "shop",
      items,
      primary: items.find((node) => node.classList.contains("shop-item")) || items[0] || null,
    };
  }

  const ranks = element("ranks-modal");
  if (isOpen(ranks)) {
    const items = [...ranks.querySelectorAll("button")].filter(isUsable);
    return { kind: "ranks", items, primary: element("close-ranks-btn") || items[0] || null };
  }

  const pause = element("pause-modal");
  if (isOpen(pause)) {
    const items = [...pause.querySelectorAll("button")].filter(isUsable);
    return { kind: "pause", items, primary: element("resume-btn") || items[0] || null };
  }

  const overlay = element("overlay");
  if (isOpen(overlay)) {
    const items = [
      ...[...overlay.querySelectorAll("button")].filter(isUsable),
      ...[...document.querySelectorAll("#level-pills .pill")].filter(isUsable),
    ];
    return { kind: "overlay", items, primary: element("start-btn") || items[0] || null };
  }

  return { kind: "game", items: [], primary: null };
}

function centerOf(node) {
  const rect = node.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function navigateFocus(direction) {
  const scope = getScope();
  const items = scope.items;
  if (items.length === 0) return false;

  const active = document.activeElement;
  const hasActive = items.includes(active);
  const origin = hasActive ? active : scope.primary || items[0];
  if (!origin) return false;

  if (items.length === 1) {
    if (!hasActive) origin.focus?.({ preventScroll: true });
    return true;
  }

  const from = centerOf(origin);
  let best = null;
  let bestScore = Infinity;
  for (const item of items) {
    if (item === origin) continue;
    const point = centerOf(item);
    const dx = point.x - from.x;
    const dy = point.y - from.y;
    let primary;
    let perpendicular;
    if (direction === "right") {
      if (dx <= 2) continue;
      primary = dx;
      perpendicular = Math.abs(dy);
    } else if (direction === "left") {
      if (dx >= -2) continue;
      primary = -dx;
      perpendicular = Math.abs(dy);
    } else if (direction === "down") {
      if (dy <= 2) continue;
      primary = dy;
      perpendicular = Math.abs(dx);
    } else {
      if (dy >= -2) continue;
      primary = -dy;
      perpendicular = Math.abs(dx);
    }
    const score = primary + perpendicular * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = item;
    }
  }

  if (!best) {
    const index = items.indexOf(origin);
    const forward = direction === "right" || direction === "down";
    best = items[(index + (forward ? 1 : -1) + items.length) % items.length];
  }
  best.focus?.({ preventScroll: true });
  return true;
}

function activateNode(node) {
  if (!node || node.disabled) return false;
  node.focus?.({ preventScroll: true });
  return clickElement(node);
}

function activateFocused() {
  const scope = getScope();
  if (scope.items.length === 0) return false;
  const active = document.activeElement;
  const target = scope.items.includes(active) ? active : scope.primary || scope.items[0];
  return activateNode(target);
}

function activatePrimary() {
  const scope = getScope();
  const target = scope.primary || scope.items[0] || null;
  return activateNode(target);
}

function restoreAfterShopClose() {
  if (!shopPausedFromPlay) {
    syncRemoteHold();
    return;
  }
  shopPausedFromPlay = false;
  if (control.requireStart) {
    applyRemoteHold(false);
    return;
  }
  if (gameStateName() === "paused") {
    try {
      api()?.resume?.();
    } catch (error) {
      console.error("[lodalite] failed to resume SCALE//SHIFT after shop", error);
    }
  }
  syncRemoteHold();
}

function restoreAfterRanksClose() {
  if (!ranksPausedFromPlay) {
    syncRemoteHold();
    return;
  }
  ranksPausedFromPlay = false;
  if (control.requireStart) {
    applyRemoteHold(false);
    return;
  }
  if (gameStateName() === "paused") {
    try {
      api()?.resume?.();
    } catch (error) {
      console.error("[lodalite] failed to resume SCALE//SHIFT after ranks", error);
    }
  }
  syncRemoteHold();
}

function openShopRemote() {
  if (isOpen(element("shop-modal"))) return true;
  if (isOpen(element("ranks-modal"))) closeRanksRemote();

  if (gameStateName() === "playing") {
    const paused = api()?.pause?.({ showModal: false });
    if (paused) shopPausedFromPlay = true;
  }
  clickById("shop-btn");
  return isOpen(element("shop-modal"));
}

function closeShopRemote() {
  if (!isOpen(element("shop-modal"))) return false;
  // The game's own listener hides the modal; our close listener restores play.
  return clickById("close-shop-btn");
}

function openRanksRemote() {
  if (isOpen(element("ranks-modal"))) return true;
  if (isOpen(element("shop-modal"))) closeShopRemote();

  if (gameStateName() === "playing") {
    const paused = api()?.pause?.({ showModal: false });
    if (paused) ranksPausedFromPlay = true;
  }
  clickById("ranks-btn");
  return isOpen(element("ranks-modal"));
}

function closeRanksRemote() {
  if (!isOpen(element("ranks-modal"))) return false;
  // The game's own listener hides the modal; our close listener restores play.
  return clickById("close-ranks-btn");
}

function onYPressed() {
  if (isOpen(element("ranks-modal"))) return closeRanksRemote();
  return openRanksRemote();
}

function onStartPressed() {
  const state = gameStateName();
  if (state === "paused") {
    if (isOpen(element("ranks-modal"))) clickById("close-ranks-btn");
    if (isOpen(element("shop-modal"))) clickById("close-shop-btn");
    if (gameStateName() === "paused") {
      try {
        api()?.resume?.();
      } catch (error) {
        console.error("[lodalite] failed to resume SCALE//SHIFT", error);
      }
    }
    control.requireStart = false;
    syncRemoteHold();
    return true;
  }

  if (state === "playing") {
    if (control.requireStart) {
      // Local/pointer resume already restored gameplay; Start clears the gate.
      control.requireStart = false;
      syncRemoteHold();
      return true;
    }
    if (isOpen(element("ranks-modal"))) clickById("close-ranks-btn");
    if (isOpen(element("shop-modal"))) clickById("close-shop-btn");
    if (gameStateName() === "playing") {
      applyRemoteHold(false);
      api()?.pause?.({ showModal: true });
    }
    return true;
  }

  if (state === "menu" || state === "won") {
    if (isOpen(element("ranks-modal"))) clickById("close-ranks-btn");
    if (isOpen(element("shop-modal"))) clickById("close-shop-btn");
    return activatePrimary();
  }
  return false;
}

function onAPressed() {
  const state = gameStateName();
  if (isOpen(element("shop-modal")) || isOpen(element("ranks-modal"))) {
    return activateFocused();
  }
  if (state === "playing") return false; // Hold is applied by syncRemoteHold().
  if (state === "paused") {
    if (isOpen(element("pause-modal"))) return activateFocused();
    try {
      return Boolean(api()?.resume?.());
    } catch {
      return false;
    }
  }
  if (state === "menu" || state === "won") return activateFocused();
  return false;
}

function onBPressed() {
  if (isOpen(element("shop-modal"))) {
    return closeShopRemote();
  }
  if (isOpen(element("ranks-modal"))) {
    return closeRanksRemote();
  }
  if (isOpen(element("pause-modal"))) {
    if (gameStateName() === "paused") {
      try {
        return Boolean(api()?.resume?.());
      } catch {
        return false;
      }
    }
    return clickById("resume-btn");
  }
  const state = gameStateName();
  if (state === "menu" || state === "won") {
    const active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === "function") {
      active.blur();
      return true;
    }
  }
  return false;
}

function onSelectPressed() {
  if (isOpen(element("shop-modal"))) return closeShopRemote();
  if (isOpen(element("ranks-modal"))) closeRanksRemote();
  return openShopRemote();
}

function handleEdges(edge) {
  if (!edge || pairingOpen) return;

  if (control.requireStart) {
    // Reconnect/silence gates all remote input; Start alone resumes play.
    if (edge & START) onStartPressed();
    return;
  }

  if (edge & START) onStartPressed();
  if (edge & B) onBPressed();
  if (edge & SELECT) onSelectPressed();
  if (edge & X) clickById("mute-btn");
  if (edge & Y) onYPressed();
  if (edge & A) onAPressed();
  for (const [bit, direction] of DIRECTION_BITS) {
    if (edge & bit) {
      navigateFocus(direction);
      break;
    }
  }
  syncRemoteHold();
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;

  const state = gameStateName();
  if (state === "playing") {
    applyRemoteHold(false);
    api()?.pause?.({ showModal: true });
    control.requireStart = true;
  } else if (state === "paused") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  syncRemoteHold();
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearHeld();
  syncRemoteHold();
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
    applyRemoteHold(false);
    api()?.pause?.({ showModal: true });
    control.requireStart = true;
  } else if (state === "paused") {
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  syncRemoteHold();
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
  syncRemoteHold();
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
  const state = gameStateName();
  if (control.requireStart && state !== "paused") control.requireStart = false;
  syncRemoteHold();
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
    remoteHolding: lastRemoteHold,
    lastActivity: control.lastActivity,
    lastActivityAgeMs: Math.max(0, now - control.lastActivity),
  };
}

function getGameSnapshot() {
  const snapshot = readGame() || {};
  return {
    state: snapshot.state ?? null,
    level: snapshot.level ?? 0,
    levelName: snapshot.levelName ?? null,
    attempts: snapshot.attempts ?? 1,
    speedMult: snapshot.speedMult ?? 1,
    progress: snapshot.progress ?? 0,
    playerX: snapshot.playerX ?? 0,
    radius: snapshot.radius ?? 0,
    held: Boolean(snapshot.held ?? snapshot.isHolding),
    isHolding: Boolean(snapshot.isHolding ?? snapshot.held),
    paused: snapshot.state === "paused",
    diamonds: snapshot.diamonds ?? 0,
    unlocked: snapshot.unlocked ?? 0,
    equipped: snapshot.equipped ? { ...snapshot.equipped } : null,
    overlayOpen: snapshot.overlayOpen ?? isOpen(element("overlay")),
    pauseModalOpen: snapshot.pauseModalOpen ?? isOpen(element("pause-modal")),
    shopOpen: snapshot.shopOpen ?? isOpen(element("shop-modal")),
    ranksOpen: snapshot.ranksOpen ?? isOpen(element("ranks-modal")),
    muted: isMuted(),
    mute: isMuted(),
    muteLabel: muteLabel(),
    pairingOpen,
    shopPausedFromPlay,
    ranksPausedFromPlay,
    remoteHolding: lastRemoteHold,
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  clearHeld();
  syncRemoteHold();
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

export function initScaleShiftDisplay() {
  if (initialized) return;
  initialized = true;

  // The game binds its own close handlers first; these run after them.
  element("close-shop-btn")?.addEventListener("click", () => {
    restoreAfterShopClose();
  });
  element("close-ranks-btn")?.addEventListener("click", () => {
    restoreAfterRanksClose();
  });

  initDisplaySession({
    gameId: "scale-shift",
    adapter,
  });

  const connectButton = element("connect-controller");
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

initScaleShiftDisplay();
