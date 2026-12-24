// Maps controller bitmask input onto the existing game actions and menus.
// Remote-held state lives in state.js (`remote.held`/`remote.latched`) so it
// never collides with physical keyboard keys or the in-canvas touch gamepad.
import { BUTTON_BITS, BUTTON_MASK, DISCONNECT_TIMEOUT_MS } from "../../shared/protocol.js";
import { game, remote, states, ui } from "../src/state.js";
import {
  beginNewGame,
  chooseLevelPowerUp,
  choosePowerChoice,
  pauseGame,
  resumeGame,
  showPowerChoice,
} from "../src/level.js";
import { shoot } from "../src/projectiles.js";
import { handleCustomizeKey } from "../src/customize.js";
import { activatePauseSelection, activateTitleSelection, closeHowToPlay } from "../src/input.js";
import { playMenuSelect } from "../src/audio.js";
import {
  cancelRestartModal,
  confirmRestartModal,
  isRestartModalOpen,
  openRestartModal,
} from "./restart-modal.js";

const TITLE_ITEM_COUNT = 4;
const PAUSE_ITEM_COUNT = 4;
const { UP, DOWN, LEFT, RIGHT, A, B, X, Y, START, SELECT } = BUTTON_BITS;

const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

let changeHandler = null;

function notifyChange() {
  try {
    changeHandler?.();
  } catch (error) {
    console.error("[lodalite] remote input change listener failed", error);
  }
}

export function setRemoteChangeHandler(handler) {
  changeHandler = typeof handler === "function" ? handler : null;
}

function clearRemoteHeld() {
  remote.held = 0;
  remote.latched = 0;
  game.jumpRequested = false;
  game.dashRequested = false;
}

function syntheticKeyEvent(key) {
  return {
    key,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    preventDefault() {},
    stopPropagation() {},
  };
}

function cyclePauseSelection(delta) {
  game.pauseSelection = (game.pauseSelection + delta + PAUSE_ITEM_COUNT) % PAUSE_ITEM_COUNT;
}

function cycleTitleSelection(delta) {
  game.titleSelection = (game.titleSelection + delta + TITLE_ITEM_COUNT) % TITLE_ITEM_COUNT;
}

function clearRequireStart() {
  if (!control.requireStart) return;
  control.requireStart = false;
  notifyChange();
}

function confirmInLevelCompleteOrPowerChoice() {
  if (game.powerChoices.length === 0) return;
  const isLevelComplete = game.state === states.LEVEL_COMPLETE;
  playMenuSelect();
  if (isLevelComplete) chooseLevelPowerUp(game.powerChoiceSelection);
  else choosePowerChoice(game.powerChoiceSelection);
}

function handleCustomizeEdge(edge) {
  if (edge & UP) handleCustomizeKey(syntheticKeyEvent("ArrowUp"));
  if (edge & DOWN) handleCustomizeKey(syntheticKeyEvent("ArrowDown"));
  if (edge & LEFT) handleCustomizeKey(syntheticKeyEvent("ArrowLeft"));
  if (edge & RIGHT) handleCustomizeKey(syntheticKeyEvent("ArrowRight"));
  if (edge & B) {
    handleCustomizeKey(syntheticKeyEvent("Escape"));
    return;
  }
  if (edge & (A | START)) {
    handleCustomizeKey(syntheticKeyEvent("Enter"));
  }
}

function handleModalEdge(edge) {
  if (edge & (A | START)) {
    confirmRestartModal();
    return;
  }
  if (edge & (B | SELECT)) {
    cancelRestartModal();
  }
}

function handleEdges(edge) {
  if (!edge) return;

  if (ui.restartConfirmOpen || isRestartModalOpen()) {
    handleModalEdge(edge);
    return;
  }

  // Pairing overlay is modal like the restart modal; don't drive the game while it is open.
  if (ui.pairingOpen) return;

  switch (game.state) {
    case states.PLAYING: {
      if (edge & SELECT) {
        openRestartModal();
        return;
      }
      if (edge & A) game.jumpRequested = true;
      if (edge & B) shoot();
      if (edge & X) game.dashRequested = true;
      if (edge & Y) showPowerChoice(states.PLAYING);
      if (edge & START) pauseGame();
      return;
    }
    case states.TITLE: {
      if (edge & UP) cycleTitleSelection(-1);
      if (edge & DOWN) cycleTitleSelection(1);
      if (edge & (A | START)) {
        activateTitleSelection(game.titleSelection);
      }
      return;
    }
    case states.PAUSED: {
      if (control.requireStart) {
        // After a controller reconnect, only Start resumes; default to Continue.
        if (edge & START) {
          game.pauseSelection = 0;
          resumeGame();
          clearRequireStart();
        } else if (edge & SELECT) {
          openRestartModal();
        }
        return;
      }
      if (edge & UP) cyclePauseSelection(-1);
      if (edge & DOWN) cyclePauseSelection(1);
      if (edge & (A | START)) {
        activatePauseSelection(game.pauseSelection);
        return;
      }
      if (edge & B) {
        resumeGame();
        return;
      }
      if (edge & SELECT) openRestartModal();
      return;
    }
    case states.LEVEL_COMPLETE:
    case states.POWER_CHOICE: {
      const count = game.powerChoices.length;
      if (count > 0) {
        if (edge & LEFT) game.powerChoiceSelection = (game.powerChoiceSelection + count - 1) % count;
        if (edge & RIGHT) game.powerChoiceSelection = (game.powerChoiceSelection + 1) % count;
      }
      if (edge & (A | START)) confirmInLevelCompleteOrPowerChoice();
      return;
    }
    case states.GAME_OVER: {
      if (edge & (A | START)) {
        playMenuSelect();
        beginNewGame();
      }
      return;
    }
    case states.HOW_TO_PLAY: {
      if (edge & (A | B | START)) closeHowToPlay();
      return;
    }
    case states.CUSTOMIZE: {
      handleCustomizeEdge(edge);
      return;
    }
    case states.LEVEL_COLLECTING: {
      if (edge & SELECT) openRestartModal();
      return;
    }
    default:
      return;
  }
}

function markLost({ silent, reason = "disconnected" } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  clearRemoteHeld();

  const modalWasOpen = isRestartModalOpen();
  if (modalWasOpen) cancelRestartModal({ resume: false });

  if (game.state === states.PLAYING) {
    pauseGame();
    game.pauseSelection = 0;
    control.requireStart = true;
  } else if (modalWasOpen && game.state === states.PAUSED) {
    control.requireStart = true;
  } else if (game.state !== states.PAUSED && control.requireStart) {
    // In a non-playing menu there is nothing to resume; clear input and leave the menu intact.
    control.requireStart = false;
  }
  control.lastActivity = performance.now();
  if (reason === "silence") control.silent = true;
  notifyChange();
}

export function controllerConnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.requireStart = false;
  control.lastActivity = now;
  clearRemoteHeld();
  notifyChange();
}

export function controllerReconnected(now = performance.now()) {
  control.generation += 1;
  control.lastSeq = -1;
  control.active = true;
  control.silent = false;
  control.lastActivity = now;
  clearRemoteHeld();
  if (game.state === states.PLAYING) {
    pauseGame();
  }
  if (game.state === states.PAUSED) {
    game.pauseSelection = 0;
    control.requireStart = true;
  } else {
    control.requireStart = false;
  }
  notifyChange();
}

export function controllerDisconnected(now = performance.now()) {
  const wasActive = control.active || control.silent;
  control.active = false;
  control.silent = false;
  control.lastActivity = now;
  markLost({ silent: false, reason: "disconnected" });
  return wasActive;
}

export function noteActivity(now = performance.now()) {
  if (!control.active && !control.silent) return false;
  if (control.silent) {
    control.silent = false;
    control.active = true;
    notifyChange();
  }
  control.lastActivity = now;
  return true;
}

export function handleInput(seq, buttons, now = performance.now()) {
  if (!Number.isInteger(seq) || !Number.isInteger(buttons)) return false;
  if (!control.active && !control.silent) return false;
  if (control.silent) {
    // The same controller socket woke up after a silence timeout; still require Start if paused.
    control.silent = false;
    control.active = true;
    control.lastActivity = now;
    notifyChange();
  }
  control.lastActivity = now;
  if (seq <= control.lastSeq) return false;
  control.lastSeq = seq;

  const next = buttons & BUTTON_MASK;
  const previous = remote.held;
  const edge = next & ~previous;
  remote.held = next;
  remote.latched |= edge;

  handleEdges(edge);
  return true;
}

export function checkSilence(now = performance.now()) {
  if (!control.active || control.silent) return false;
  if (now - control.lastActivity <= DISCONNECT_TIMEOUT_MS) return false;
  markLost({ silent: true, reason: "silence" });
  return true;
}

export function afterFrame() {
  if (remote.latched !== 0) remote.latched = 0;
  if (control.requireStart && game.state !== states.PAUSED) {
    control.requireStart = false;
    notifyChange();
  }
}

export function getRemoteState() {
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  return {
    generation: control.generation,
    lastSeq: control.lastSeq,
    active: control.active,
    connected: control.active && !control.silent,
    silent: control.silent,
    requireStart: control.requireStart,
    held: remote.held,
    latched: remote.latched,
    lastActivity: control.lastActivity,
    lastActivityAgeMs: Math.max(0, now - control.lastActivity),
  };
}

export const remoteInput = {
  controllerConnected,
  controllerReconnected,
  controllerDisconnected,
  noteActivity,
  handleInput,
  checkSilence,
  afterFrame,
  getState: getRemoteState,
  setOnChange: setRemoteChangeHandler,
};
