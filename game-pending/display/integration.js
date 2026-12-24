// Game Pending display adapter: keeps the game's remote-input mapping and
// restart confirmation behavior while delegating the generic connection,
// pairing overlay, HUD, fullscreen, and FPS shell to shared/display/session.js.
import { customization, game, states, ui } from "../src/state.js";
import {
  initDisplaySession,
  displaySessionTick,
  displaySessionAfterRender,
  getDisplaySessionFps,
} from "../../shared/display/session.js";
import { remoteInput } from "./remote-input.js";
import { confirmRestartModal, cancelRestartModal, isRestartModalOpen, openRestartModal } from "./restart-modal.js";

function shouldIgnoreShortcut() {
  const active = document.activeElement;
  if (active) {
    const tag = String(active.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active.isContentEditable) return true;
  }
  return game.state === states.CUSTOMIZE
    && (customization.selectedField === "name" || customization.selectedField === "tagline");
}

function gameSnapshot() {
  return {
    state: game.state,
    titleSelection: game.titleSelection,
    pauseSelection: game.pauseSelection,
    powerChoiceSelection: game.powerChoiceSelection,
    powerChoices: game.powerChoices.length,
    jumpRequested: game.jumpRequested,
    dashRequested: game.dashRequested,
  };
}

const adapter = {
  getRemoteState: () => remoteInput.getState(),
  controllerConnected: () => remoteInput.controllerConnected(),
  controllerReconnected: () => remoteInput.controllerReconnected(),
  controllerDisconnected: () => remoteInput.controllerDisconnected(),
  handleInput: (seq, buttons, now) => remoteInput.handleInput(seq, buttons, now),
  noteActivity: (now) => remoteInput.noteActivity(now),
  checkSilence: (now) => remoteInput.checkSilence(now),
  afterFrame: () => remoteInput.afterFrame(),
  setOnChange: (handler) => remoteInput.setOnChange(handler),
  onControllerConnected: () => {
    game.titleSelection = 0;
  },
  getGameSnapshot: gameSnapshot,
  onPairingOpenChange: (open) => {
    ui.pairingOpen = Boolean(open);
  },
  isRestartModalOpen: () => isRestartModalOpen(),
  openRestartModal: () => openRestartModal(),
  confirmRestartModal: () => confirmRestartModal(),
  cancelRestartModal: () => cancelRestartModal(),
};

let initialized = false;

export function initDisplay() {
  if (initialized) return;
  initialized = true;
  initDisplaySession({
    gameId: "game-pending",
    adapter,
    shouldIgnoreShortcut,
  });
}

// Called every animation-frame turn (even when the game's target FPS gate skips
// a frame) to enforce the controller silence timeout.
export function displayTick() {
  if (!initialized) return;
  displaySessionTick();
}

// Called after each actually rendered game frame: clears one-frame latches and
// feeds the real rendered FPS meter reported to the controller about once a second.
export function displayAfterRender(frameTime) {
  if (!initialized) return;
  displaySessionAfterRender(frameTime);
}

export function getMeasuredFps() {
  return getDisplaySessionFps();
}
