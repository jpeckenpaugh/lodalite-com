// Lumentera display adapter: maps the shared remote button bitmask onto the
// Rust/WASM host seam, drives title/pause/campaign/restart menus, and enforces
// reconnect/silence semantics without disturbing keyboard, mouse, or touch play.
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

const { UP, DOWN, LEFT, RIGHT, A, B, START, SELECT } = BUTTON_BITS;
const WORLD_COUNT = 4;

let initialized = false;
let pairingOpen = false;
let held = 0;
let latched = 0;
let titleSelection = 0;
let modalState = null;
let modalFocus = 0;
let modalOverlay = null;
let modalButtons = null;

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
    return globalThis.lumentera?.control ?? null;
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
  const gameplayActive = Boolean(
    game.started &&
      game.running &&
      !game.paused &&
      !game.campaignComplete &&
      !game.booting &&
      !pairingOpen &&
      !modalState,
  );
  const effective = gameplayActive ? (held | latched) & BUTTON_MASK : 0;
  try {
    api.setRemoteInput({
      left: Boolean(effective & LEFT),
      right: Boolean(effective & RIGHT),
      jump: Boolean(effective & A),
      up: Boolean(effective & UP),
      down: Boolean(effective & DOWN),
      fire: false,
    });
  } catch (error) {
    console.error("[lodalite] failed to apply Lumentera remote input", error);
  }
}

function pressRemote(press) {
  const api = getControl();
  if (!api || typeof api.setRemoteInput !== "function") return;
  try {
    api.setRemoteInput(press);
  } catch (error) {
    console.error("[lodalite] failed to press Lumentera remote input", error);
  }
}

function clearHeld() {
  held = 0;
  latched = 0;
}

function updateTitleSelection(focus = false) {
  const buttons = [...document.querySelectorAll("#title button[data-world]")];
  buttons.forEach((button, index) => {
    if (index === titleSelection) button.dataset.selected = "true";
    else delete button.dataset.selected;
  });
  if (focus && buttons[titleSelection] && typeof buttons[titleSelection].focus === "function") {
    try {
      buttons[titleSelection].focus({ preventScroll: true });
    } catch {
      buttons[titleSelection].focus();
    }
  }
}

function setTitleSelection(index, { focus = true } = {}) {
  titleSelection = ((index % WORLD_COUNT) + WORLD_COUNT) % WORLD_COUNT;
  updateTitleSelection(focus);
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
  card.setAttribute("aria-labelledby", "lumentera-restart-title");

  const title = document.createElement("div");
  title.id = "lumentera-restart-title";
  title.className = "lodalite-restart-title";
  title.textContent = "Restart run?";

  const copy = document.createElement("p");
  copy.className = "lodalite-restart-copy";
  copy.textContent = "Restart the current world and stage from the beginning.";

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

function isRestartModalOpen() {
  return Boolean(modalState);
}

function openRestartModal() {
  if (modalState) return true;
  const game = readGame();
  const api = getControl();
  if (
    !api ||
    !game ||
    !game.started ||
    game.campaignComplete ||
    typeof api.setPaused !== "function"
  ) {
    return false;
  }
  ensureModal();
  modalState = { wasPaused: Boolean(game.paused) };
  if (!game.paused) api.setPaused(true);
  clearHeld();
  try {
    api.clearRemoteInput?.();
  } catch {
    // Best-effort release.
  }
  applyRemoteInput();
  modalOverlay.hidden = false;
  modalOverlay.setAttribute("aria-hidden", "false");
  modalFocus = 0;
  updateModalFocus();
  return true;
}

function hideModal() {
  if (modalOverlay) {
    modalOverlay.hidden = true;
    modalOverlay.setAttribute("aria-hidden", "true");
  }
}

function confirmRestartModal() {
  if (!modalState) return false;
  const { wasPaused } = modalState;
  modalState = null;
  hideModal();
  const api = getControl();
  clearHeld();
  try {
    api?.clearRemoteInput?.();
    api?.restart?.();
    if (!wasPaused) api?.setPaused?.(false);
  } catch (error) {
    console.error("[lodalite] failed to restart", error);
  }
  applyRemoteInput();
  return true;
}

function cancelRestartModal() {
  if (!modalState) return false;
  const { wasPaused } = modalState;
  modalState = null;
  hideModal();
  const api = getControl();
  clearHeld();
  try {
    api?.clearRemoteInput?.();
    if (!wasPaused) api?.setPaused?.(false);
  } catch (error) {
    console.error("[lodalite] failed to resume after restart cancel", error);
  }
  applyRemoteInput();
  return true;
}

function handleModalEdge(edge) {
  if (edge & (LEFT | RIGHT | UP | DOWN)) {
    const vertical = Boolean(edge & (UP | DOWN));
    const forward = Boolean(edge & (RIGHT | DOWN));
    const backwards = Boolean(edge & (LEFT | UP));
    if (forward || backwards) {
      modalFocus = vertical ? 1 - modalFocus : forward ? 1 : 0;
      updateModalFocus();
    }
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
// Edge handling and remote state machine
// ---------------------------------------------------------------------------

function handleTitleEdges(edge) {
  const api = getControl();
  if (!api) return;
  if (edge & (LEFT | UP)) {
    setTitleSelection(titleSelection - 1);
    return;
  }
  if (edge & (RIGHT | DOWN)) {
    setTitleSelection(titleSelection + 1);
    return;
  }
  if (edge & (A | START)) {
    if (typeof api.start === "function") {
      api.start(titleSelection);
    } else {
      document.querySelector(`#title button[data-world="${titleSelection}"]`)?.click();
    }
  }
}

function handleEdges(edge) {
  if (!edge || pairingOpen || modalState) return;
  const game = readGame();
  const api = getControl();
  if (!api || !game || game.booting) return;

  if (!game.started || !game.running) {
    handleTitleEdges(edge);
    return;
  }

  if (game.campaignComplete) {
    if (edge & (A | START)) {
      api.advance?.();
    }
    return;
  }

  if (game.paused) {
    if (edge & SELECT) {
      openRestartModal();
      return;
    }
    if (edge & START) {
      clearHeld();
      api.setPaused?.(false);
      control.requireStart = false;
      applyRemoteInput();
    }
    // A/B/D-pad never bypass the reconnect/resume Start requirement.
    return;
  }

  if (edge & SELECT) {
    openRestartModal();
    return;
  }

  if (game.complete) {
    if (edge & (A | START)) {
      api.advance?.();
    }
    return;
  }

  if (edge & START) {
    control.requireStart = false;
    clearHeld();
    api.setPaused?.(true);
    applyRemoteInput();
    return;
  }
  if (edge & A) pressRemote({ pressJump: true });
  if (edge & UP) pressRemote({ pressUp: true });
  if (edge & DOWN) pressRemote({ pressDown: true });
  if (edge & B) pressRemote({ pressFire: true });
}

function markLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearHeld();
  control.lastActivity = now;

  const game = readGame();
  const api = getControl();
  try {
    api?.clearRemoteInput?.();
  } catch {
    // Best-effort release.
  }

  if (game && game.started && !game.campaignComplete) {
    if (!game.paused) api?.setPaused?.(true);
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
  updateTitleSelection(false);
  try {
    getControl()?.clearRemoteInput?.();
  } catch {
    // Best-effort release.
  }
  applyRemoteInput();
}

function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearHeld();
  try {
    getControl()?.clearRemoteInput?.();
  } catch {
    // Best-effort release.
  }

  const game = readGame();
  const api = getControl();
  if (game && game.started && !game.campaignComplete) {
    if (!game.paused) api?.setPaused?.(true);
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
    try {
      getControl()?.clearRemoteInput?.();
    } catch {
      // Best-effort release.
    }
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
    if (game && (!game.started || game.campaignComplete || !game.paused)) {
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

function getGameSnapshot() {
  const game = readGame() || {};
  return {
    booting: Boolean(game.booting),
    running: Boolean(game.running),
    started: Boolean(game.started),
    paused: Boolean(game.paused),
    campaignComplete: Boolean(game.campaignComplete),
    complete: Boolean(game.complete),
    world: game.world ?? 0,
    worldName: game.worldName ?? null,
    stage: game.stage ?? 1,
    area: game.area ?? 0,
    score: game.score ?? 0,
    lives: game.lives ?? 0,
    player: game.player ? { ...game.player } : null,
    charges: game.charges ?? 0,
    ticks: game.ticks ?? 0,
    stateHash: game.stateHash ?? 0,
    demo: Boolean(game.demo),
    recording: Boolean(game.recording),
    replaying: Boolean(game.replaying),
    titleSelection,
    restartConfirmOpen: Boolean(modalState),
    pairingOpen,
    pauseOverlayVisible: Boolean(document.getElementById("pause") && !document.getElementById("pause").hidden),
    campaignOverlayVisible: Boolean(
      document.getElementById("campaign") && !document.getElementById("campaign").hidden,
    ),
    titleVisible: Boolean(document.getElementById("title") && !document.getElementById("title").hidden),
  };
}

function onPairingOpenChange(open) {
  pairingOpen = Boolean(open);
  if (pairingOpen && modalState) cancelRestartModal();
  clearHeld();
  try {
    getControl()?.clearRemoteInput?.();
  } catch {
    // Best-effort release.
  }
  applyRemoteInput();
}

function onGameEvent() {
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
  onControllerConnected: () => {
    setTitleSelection(0, { focus: false });
  },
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

export function initLumenteraDisplay() {
  if (initialized) return;
  initialized = true;

  updateTitleSelection(false);
  applyRemoteInput();
  window.addEventListener("lumentera:event", onGameEvent);
  window.addEventListener("blur", () => {
    clearHeld();
    try {
      getControl()?.clearRemoteInput?.();
    } catch {
      // Best-effort release.
    }
    applyRemoteInput();
  });

  initDisplaySession({
    gameId: "lumentera",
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

initLumenteraDisplay();
