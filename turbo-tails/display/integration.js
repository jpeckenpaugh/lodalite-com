// Turbo Tails display adapter: maps the shared remote button bitmask onto the
// classic kart racer, drives DOM menus with focus navigation, and enforces
// reconnect/silence/pause semantics without disturbing keyboard or touch play.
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
import { ensureStyles } from "../../shared/display/styles.js";

const { UP, DOWN, LEFT, RIGHT, A, B, X, Y, START, SELECT } = BUTTON_BITS;
const FOCUSABLE_SELECTOR =
  'button:not([disabled]), a[href], select:not([disabled]), [role="button"]:not([aria-disabled="true"])';

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;
let modalState = null;
let modalFocus = 0;
let modalOverlay = null;
let modalButtons = null;
let focusedElement = null;

const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

function getControl() {
  try {
    return globalThis.turboTails?.control ?? null;
  } catch {
    return null;
  }
}

function readGame() {
  try {
    const api = getControl();
    return api && typeof api.getState === "function" ? api.getState() : null;
  } catch {
    return null;
  }
}

function applyRemoteInput() {
  const api = getControl();
  if (!api || typeof api.setRemoteInput !== "function") return;
  const game = readGame() || {};
  const active = Boolean(
    game.page === "race" &&
      !game.paused &&
      !game.cinematic &&
      !pairingOpen &&
      !modalState,
  );
  const mask = active ? (held | latched) & BUTTON_MASK : 0;
  try {
    api.setRemoteInput({
      up: Boolean(mask & UP),
      down: Boolean(mask & DOWN),
      left: Boolean(mask & LEFT),
      right: Boolean(mask & RIGHT),
      boost: Boolean(mask & A),
      drift: Boolean(mask & X),
    });
  } catch (error) {
    console.error("[lodalite] failed to apply Turbo Tails remote input", error);
  }
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function clearGameRemoteInput() {
  try {
    getControl()?.clearRemoteInput?.();
  } catch {
    // Best-effort release.
  }
}

// ---------------------------------------------------------------------------
// Restart confirmation overlay (SELECT)
// ---------------------------------------------------------------------------

function ensureModal() {
  if (modalOverlay) return modalOverlay;
  ensureStyles();

  modalOverlay = document.createElement("div");
  modalOverlay.id = "restartConfirmOverlay";
  modalOverlay.className = "lodalite-overlay";
  modalOverlay.hidden = true;
  modalOverlay.setAttribute("aria-hidden", "true");

  const card = document.createElement("div");
  card.className = "lodalite-card lodalite-restart-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "turbo-restart-title");

  const title = document.createElement("div");
  title.id = "turbo-restart-title";
  title.className = "lodalite-restart-title";
  title.textContent = "Restart race?";

  const copy = document.createElement("p");
  copy.className = "lodalite-restart-copy";
  copy.textContent = "Restart the current race from the beginning. Race rewards are forfeited.";

  const actions = document.createElement("div");
  actions.className = "lodalite-actions";

  const confirmButton = document.createElement("button");
  confirmButton.type = "button";
  confirmButton.id = "restartConfirmYes";
  confirmButton.className = "lodalite-btn lodalite-btn-primary";
  confirmButton.textContent = "Restart";
  confirmButton.addEventListener("click", (event) => {
    event.preventDefault();
    confirmRestartModal();
  });

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.id = "restartConfirmNo";
  cancelButton.className = "lodalite-btn";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", (event) => {
    event.preventDefault();
    cancelRestartModal();
  });

  actions.append(confirmButton, cancelButton);
  card.append(title, copy, actions);
  modalOverlay.appendChild(card);
  document.body.appendChild(modalOverlay);
  modalButtons = [confirmButton, cancelButton];
  return modalOverlay;
}

function updateModalFocus() {
  if (!modalButtons) return;
  modalButtons.forEach((button, index) => {
    if (index === modalFocus) button.dataset.focused = "true";
    else delete button.dataset.focused;
  });
  const active = modalButtons[modalFocus];
  if (active && typeof active.focus === "function") {
    try {
      active.focus({ preventScroll: true });
    } catch {
      active.focus();
    }
  }
}

function hideModal() {
  if (!modalOverlay) return;
  modalOverlay.hidden = true;
  modalOverlay.setAttribute("aria-hidden", "true");
}

function isRestartModalOpen() {
  return Boolean(modalState);
}

function openRestartModal() {
  if (modalState) return true;
  const game = readGame();
  const api = getControl();
  if (!api || !game) return false;
  if (game.page !== "race" && game.page !== "results") return false;
  ensureModal();
  modalState = { wasPaused: Boolean(game.paused), page: game.page };
  clearHeld();
  clearGameRemoteInput();
  if (game.page === "race" && !game.paused) {
    try {
      api.pauseRace?.();
    } catch (error) {
      console.error("[lodalite] failed to pause Turbo Tails for restart modal", error);
    }
  }
  applyRemoteInput();
  modalOverlay.hidden = false;
  modalOverlay.setAttribute("aria-hidden", "false");
  modalFocus = 0;
  updateModalFocus();
  return true;
}

function confirmRestartModal() {
  if (!modalState) return false;
  const requireStart = control.requireStart;
  modalState = null;
  hideModal();
  clearHeld();
  clearGameRemoteInput();
  control.requireStart = false;
  try {
    const api = getControl();
    api?.start?.();
    if (requireStart) {
      // A restart confirmation must not bypass a pending reconnect Start.
      api?.pauseRace?.();
      control.requireStart = true;
    }
  } catch (error) {
    console.error("[lodalite] failed to restart Turbo Tails race", error);
  }
  applyRemoteInput();
  return true;
}

function cancelRestartModal() {
  if (!modalState) return false;
  const { wasPaused, page } = modalState;
  modalState = null;
  hideModal();
  clearHeld();
  clearGameRemoteInput();
  if (page === "race" && !wasPaused) {
    const game = readGame();
    if (game && game.page === "race" && game.paused) {
      try {
        getControl()?.pauseRace?.();
      } catch (error) {
        console.error("[lodalite] failed to resume Turbo Tails race", error);
      }
    }
  }
  applyRemoteInput();
  return true;
}

function handleModalEdge(edge) {
  if (edge & (LEFT | UP)) {
    modalFocus = 0;
    updateModalFocus();
    return;
  }
  if (edge & (RIGHT | DOWN)) {
    modalFocus = 1;
    updateModalFocus();
    return;
  }
  if (edge & (A | START)) {
    confirmRestartModal();
    return;
  }
  if (edge & (B | SELECT)) {
    cancelRestartModal();
  }
}

// ---------------------------------------------------------------------------
// DOM menu focus navigation
// ---------------------------------------------------------------------------

function isRendered(element) {
  if (!element || element.disabled || element.hidden) return false;
  if (element.getAttribute("aria-disabled") === "true") return false;
  const rect = element.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = getComputedStyle(element);
  return style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0";
}

function getMenuRoot() {
  return document.querySelector(".cinematic") || document.querySelector("main");
}

function getFocusables() {
  const root = getMenuRoot();
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter(isRendered);
}

function focusElement(element, { scroll = true } = {}) {
  if (!element) return null;
  if (focusedElement && focusedElement !== element) {
    focusedElement.classList.remove("remote-focus");
  }
  focusedElement = element;
  element.classList.add("remote-focus");
  if (typeof element.focus === "function") {
    try {
      element.focus({ preventScroll: !scroll });
    } catch {
      element.focus();
    }
  }
  if (scroll && typeof element.scrollIntoView === "function") {
    try {
      element.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {
      // Older browsers may not support options.
    }
  }
  return element;
}

function pendingConfirmButtons() {
  const pending = document.querySelector("[data-retire-confirm]");
  if (!pending) return [];
  return [...pending.querySelectorAll("button")].filter(isRendered);
}

function pickDefaultFocus(elements) {
  const pendingButtons = pendingConfirmButtons();
  if (pendingButtons.length) {
    const preferred =
      pendingButtons.find((element) => element.classList.contains("retire-confirm-cancel")) ||
      pendingButtons[0];
    if (preferred && elements.includes(preferred)) return preferred;
  }
  return (
    elements.find((element) => element.classList.contains("yellow")) ||
    elements.find((element) => element.classList.contains("selected")) ||
    elements[0]
  );
}

function ensureMenuFocus(elements = getFocusables()) {
  if (!elements.length) return null;
  const active = document.activeElement;
  if (focusedElement && elements.includes(focusedElement) && active === focusedElement) {
    return focusedElement;
  }
  if (active && elements.includes(active)) {
    return focusElement(active, { scroll: false });
  }
  return focusElement(pickDefaultFocus(elements));
}

function moveMenuFocus(edge) {
  const elements = getFocusables();
  if (!elements.length) return false;
  const current = ensureMenuFocus(elements);
  if (!current) return false;

  let dx = 0;
  let dy = 0;
  if (edge & LEFT) dx = -1;
  else if (edge & RIGHT) dx = 1;
  else if (edge & UP) dy = -1;
  else if (edge & DOWN) dy = 1;
  if (!dx && !dy) return false;

  const currentRect = current.getBoundingClientRect();
  const cx = currentRect.left + currentRect.width / 2;
  const cy = currentRect.top + currentRect.height / 2;

  let best = null;
  let bestScore = Infinity;
  for (const element of elements) {
    if (element === current) continue;
    const rect = element.getBoundingClientRect();
    const ex = rect.left + rect.width / 2;
    const ey = rect.top + rect.height / 2;
    const vx = ex - cx;
    const vy = ey - cy;
    const primary = dx ? vx * dx : vy * dy;
    const secondary = dx ? Math.abs(vy) : Math.abs(vx);
    if (primary <= 3) continue;
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = element;
    }
  }
  if (!best) {
    const index = elements.indexOf(current);
    const delta = dx < 0 || dy < 0 ? -1 : 1;
    best = elements[(index + delta + elements.length) % elements.length];
  }
  focusElement(best);
  return true;
}

function activateMenuFocus() {
  const elements = getFocusables();
  if (!elements.length) return false;
  const target = ensureMenuFocus(elements);
  if (!target) return false;
  focusElement(target, { scroll: false });
  if (typeof target.click === "function") target.click();
  const pendingButtons = pendingConfirmButtons();
  if (pendingButtons.length) {
    const preferred =
      pendingButtons.find((element) => element.classList.contains("retire-confirm-cancel")) ||
      pendingButtons[0];
    focusElement(preferred, { scroll: false });
  }
  return true;
}

function skipCinematic() {
  const scene = document.querySelector(".cinematic");
  if (!scene) return false;
  const skip = scene.querySelector("button");
  if (skip && typeof skip.click === "function") skip.click();
  else scene.remove();
  return true;
}

function cancelPendingPrompt() {
  const cancel = document.querySelector("[data-retire-confirm] .retire-confirm-cancel");
  if (!cancel || typeof cancel.click !== "function") return false;
  cancel.click();
  return true;
}

function backMenu(snap) {
  if (document.querySelector(".cinematic")) {
    return skipCinematic();
  }
  if (snap.page === "home") return false;
  const back = document.querySelector("header button");
  if (back) {
    back.click();
    return true;
  }
  getControl()?.show?.("home");
  return true;
}

function handleMenuEdge(edge, snap) {
  if (document.querySelector(".cinematic")) {
    if (edge & (A | B | START)) {
      skipCinematic();
      return;
    }
    if (edge & (UP | DOWN | LEFT | RIGHT)) {
      const skip = document.querySelector(".cinematic button");
      if (skip) focusElement(skip);
    }
    return;
  }
  const pendingButtons = pendingConfirmButtons();
  if (pendingButtons.length && (edge & (UP | DOWN | LEFT | RIGHT))) {
    const active = document.activeElement;
    const index = pendingButtons.indexOf(active);
    if (index < 0) {
      const preferred =
        pendingButtons.find((element) => element.classList.contains("retire-confirm-cancel")) ||
        pendingButtons[0];
      focusElement(preferred, { scroll: false });
      return;
    }
    const forward = Boolean(edge & (RIGHT | DOWN));
    const nextIndex = (index + (forward ? 1 : -1) + pendingButtons.length) % pendingButtons.length;
    focusElement(pendingButtons[nextIndex], { scroll: false });
    return;
  }
  if (edge & B) {
    if (cancelPendingPrompt()) return;
    backMenu(snap);
    return;
  }
  if (edge & (A | START)) {
    activateMenuFocus();
    return;
  }
  if (edge & (UP | DOWN | LEFT | RIGHT)) {
    moveMenuFocus(edge);
  }
}

// ---------------------------------------------------------------------------
// Race control and remote state machine
// ---------------------------------------------------------------------------

function pauseRaceByRemote() {
  const api = getControl();
  const game = readGame();
  clearHeld();
  clearGameRemoteInput();
  if (game && game.page === "race" && !game.paused) {
    try {
      api?.pauseRace?.();
    } catch (error) {
      console.error("[lodalite] failed to pause Turbo Tails race", error);
    }
  }
  applyRemoteInput();
}

function resumeRaceByRemote() {
  const api = getControl();
  const game = readGame();
  clearHeld();
  clearGameRemoteInput();
  if (game && game.page === "race" && game.paused) {
    try {
      api?.pauseRace?.();
    } catch (error) {
      console.error("[lodalite] failed to resume Turbo Tails race", error);
    }
  }
  control.requireStart = false;
  applyRemoteInput();
}

function handlePausedRaceEdge(edge, snap) {
  if (edge & SELECT) {
    openRestartModal();
    return;
  }
  if (edge & START) {
    resumeRaceByRemote();
    return;
  }
  if (control.requireStart) {
    // After disconnect/reconnect only Start may resume; A/B/D-pad are ignored.
    return;
  }
  if (edge & B) {
    resumeRaceByRemote();
    return;
  }
  handleMenuEdge(edge, snap);
}

function handleActiveRaceEdge(edge) {
  const api = getControl();
  if (!api) return;
  if (edge & SELECT) {
    openRestartModal();
    return;
  }
  if (edge & START) {
    control.requireStart = false;
    pauseRaceByRemote();
    return;
  }
  if (edge & Y) {
    try {
      api.special?.();
    } catch (error) {
      console.error("[lodalite] failed to trigger Turbo Tails special", error);
    }
  }
  if (edge & B) {
    try {
      api.useItem?.();
    } catch (error) {
      console.error("[lodalite] failed to use Turbo Tails item", error);
    }
  }
}

function handleEdges(edge) {
  if (!edge || pairingOpen || modalState) return;
  const game = readGame();
  if (!game) return;
  if (game.page === "race" && !game.paused) {
    handleActiveRaceEdge(edge);
    return;
  }
  if (game.page === "race" && game.paused) {
    handlePausedRaceEdge(edge, game);
    return;
  }
  handleMenuEdge(edge, game);
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;
  clearGameRemoteInput();

  const game = readGame();
  if (game && game.page === "race") {
    if (!game.paused) {
      try {
        getControl()?.pauseRace?.();
      } catch (error) {
        console.error("[lodalite] failed to pause Turbo Tails on loss", error);
      }
    }
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteInput();
}

function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearHeld();
  clearGameRemoteInput();
  applyRemoteInput();
}

function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();
  clearGameRemoteInput();

  const game = readGame();
  if (game && game.page === "race") {
    if (!game.paused) {
      try {
        getControl()?.pauseRace?.();
      } catch (error) {
        console.error("[lodalite] failed to pause Turbo Tails on reconnect", error);
      }
    }
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  applyRemoteInput();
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
    clearGameRemoteInput();
    applyRemoteInput();
    return true;
  }

  if (modalState) {
    handleModalEdge(edge);
    applyRemoteInput();
    return true;
  }

  handleEdges(edge);
  applyRemoteInput();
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
  applyRemoteInput();
  if (control.requireStart && !modalState && !pairingOpen) {
    const game = readGame();
    if (!game || game.page !== "race" || !game.paused) {
      control.requireStart = false;
    }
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

function describeFocus() {
  const active = document.activeElement;
  if (!active || active === document.body) return null;
  return {
    tag: String(active.tagName || "").toLowerCase(),
    id: active.id || "",
    text: String(active.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80),
    inMenu: Boolean(active.closest("main")),
    remoteFocus: active.classList.contains("remote-focus"),
  };
}

function getGameSnapshot() {
  const base = readGame() || {};
  const race = base.race || null;
  return {
    ...base,
    page: base.page ?? null,
    mode: base.mode ?? null,
    paused: Boolean(base.paused),
    raceActive: Boolean(base.raceActive),
    speed: race?.speed ?? 0,
    lap: race?.lap ?? null,
    position: race?.place ?? null,
    place: race?.place ?? null,
    speedKmh: race?.speed ?? 0,
    raceTime: race?.time ?? null,
    restartConfirmOpen: Boolean(modalState),
    pairingOpen,
    requireStart: control.requireStart,
    focused: describeFocus(),
    focusables: getFocusables().length,
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  if (pairingOpen && modalState) cancelRestartModal();
  clearHeld();
  clearGameRemoteInput();
  applyRemoteInput();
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
  displaySessionTick();
  displaySessionAfterRender(frameTime);
  requestAnimationFrame(frameLoop);
}

export function initTurboTailsDisplay() {
  if (initialized) return;
  initialized = true;

  applyRemoteInput();
  window.addEventListener("blur", () => {
    clearHeld();
    clearGameRemoteInput();
    applyRemoteInput();
  });

  initDisplaySession({
    gameId: "turbo-tails",
    adapter,
  });

  const connectButton = document.getElementById("connect-controller");
  if (connectButton) {
    connectButton.addEventListener("keydown", (event) => {
      if (event.key === " " || event.key === "Enter" || event.key === "Spacebar") {
        event.stopPropagation();
      }
    });
    connectButton.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
    });
    connectButton.addEventListener("click", (event) => {
      event.preventDefault();
      openPairingOverlay();
    });
  }

  requestAnimationFrame(frameLoop);
}

initTurboTailsDisplay();
