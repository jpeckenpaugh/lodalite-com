// Wires the display connection, pairing overlay, remote input mapping, HUD,
// fullscreen button, FPS reporting, and the test hook together.
import { game, ui } from "../src/state.js";
import { createDisplayConnection } from "./connection.js";
import { initPairingUI, openPairingOverlay, closePairingOverlay, updatePairingOverlay } from "./pairing.js";
import { remoteInput } from "./remote-input.js";
import { confirmRestartModal, cancelRestartModal, openRestartModal } from "./restart-modal.js";
import { initFullscreen, toggleFullscreen } from "./fullscreen.js";
import { setConnectionPill, showToast } from "./hud.js";

let initialized = false;
let connection = null;
let measuredFps = 0;
let fpsWindowStart = null;
let fpsFrameCount = 0;

function refreshHud(snapshot = connection?.getSnapshot?.()) {
  if (!snapshot) return;
  const remoteState = remoteInput.getState();
  let visible = false;
  let pillState = "";
  let text = "";
  let clickable = false;
  let onClick = null;

  if (snapshot.phase === "connected" && snapshot.controllerConnected) {
    visible = true;
    if (remoteState.silent) {
      pillState = "silent";
      text = remoteState.requireStart
        ? "Controller disconnected — press Start to resume"
        : "Controller disconnected";
    } else if (remoteState.requireStart) {
      pillState = "reconnected";
      text = "Controller reconnected — press Start to resume";
    } else {
      pillState = "connected";
      text = "Controller connected";
    }
  } else if (snapshot.phase === "disconnected" || (snapshot.everPaired && !snapshot.socketOpen)) {
    visible = true;
    pillState = "disconnected";
    if (snapshot.socketOpen) {
      text = "Controller disconnected — waiting for controller…";
    } else {
      text = "Controller disconnected — click to pair again";
      clickable = true;
      onClick = () => openPairingOverlay();
    }
  }

  setConnectionPill({ visible, state: pillState, text, clickable, onClick });
}

function handleControllerConnected() {
  remoteInput.controllerConnected();
  game.titleSelection = 0;
  refreshHud();
}

function handleControllerReconnected() {
  remoteInput.controllerReconnected();
  showToast("Controller reconnected — press Start to resume", 3200);
  refreshHud();
}

function handleControllerDisconnected({ reason } = {}) {
  remoteInput.controllerDisconnected();
  if (reason !== "replaced") showToast("Controller disconnected", 2200);
  refreshHud();
}

export function initDisplay() {
  if (initialized) return;
  initialized = true;

  connection = createDisplayConnection({
    onStateChange(snapshot) {
      updatePairingOverlay(snapshot);
      refreshHud(snapshot);
    },
    onControllerConnected() {
      handleControllerConnected();
    },
    onControllerReconnected() {
      handleControllerReconnected();
    },
    onControllerDisconnected(info) {
      handleControllerDisconnected(info);
    },
    onSocketClosed(event, snapshot) {
      if (snapshot && snapshot.everPaired) {
        remoteInput.controllerDisconnected();
        showToast("Controller disconnected", 2200);
      }
      refreshHud(snapshot);
    },
    onInput(message) {
      remoteInput.handleInput(message.seq, message.buttons, performance.now());
    },
    onPing() {
      remoteInput.noteActivity(performance.now());
    },
  });

  initPairingUI(connection);
  remoteInput.setOnChange(() => refreshHud());
  initFullscreen();
  refreshHud(connection.getSnapshot());
  exposeTestHook();
}

// Called every animation-frame turn (even when the game's target FPS gate skips
// a frame) to enforce the controller silence timeout.
export function displayTick() {
  if (!initialized) return;
  remoteInput.checkSilence(performance.now());
}

// Called after each actually rendered game frame: clears one-frame latches and
// feeds the real rendered FPS meter reported to the controller about once a second.
export function displayAfterRender(frameTime) {
  if (!initialized) return;
  remoteInput.afterFrame();
  const now = typeof frameTime === "number" && Number.isFinite(frameTime) ? frameTime : performance.now();
  fpsFrameCount += 1;
  if (fpsWindowStart === null) {
    fpsWindowStart = now;
    return;
  }
  const elapsed = now - fpsWindowStart;
  if (elapsed >= 1000) {
    measuredFps = elapsed > 0 ? (fpsFrameCount * 1000) / elapsed : 0;
    fpsFrameCount = 0;
    fpsWindowStart = now;
    connection?.sendDisplayStatus(measuredFps);
  }
}

export function getMeasuredFps() {
  return measuredFps;
}

function exposeTestHook() {
  const gameSnapshot = () => ({
    state: game.state,
    titleSelection: game.titleSelection,
    pauseSelection: game.pauseSelection,
    powerChoiceSelection: game.powerChoiceSelection,
    powerChoices: game.powerChoices.length,
    jumpRequested: game.jumpRequested,
    dashRequested: game.dashRequested,
  });

  window.__LODALITE_DISPLAY_TEST__ = {
    getState() {
      return {
        connection: connection?.getSnapshot?.() || null,
        remote: remoteInput.getState(),
        pairingOpen: ui.pairingOpen,
        restartConfirmOpen: ui.restartConfirmOpen,
        fps: measuredFps,
        game: gameSnapshot(),
      };
    },
    getConnection: () => connection?.getSnapshot?.() || null,
    getRemote: () => remoteInput.getState(),
    getGame: gameSnapshot,
    getFps: () => measuredFps,
    openPairing: () => openPairingOverlay(),
    closePairing: () => closePairingOverlay(),
    openRestart: () => openRestartModal(),
    confirmRestart: () => confirmRestartModal(),
    cancelRestart: () => cancelRestartModal(),
    toggleFullscreen: () => toggleFullscreen(),
    remote: {
      connected: () => remoteInput.controllerConnected(),
      reconnected: () => remoteInput.controllerReconnected(),
      disconnected: () => remoteInput.controllerDisconnected(),
      input: (seq, buttons) => remoteInput.handleInput(seq, buttons, performance.now()),
      ping: () => remoteInput.noteActivity(performance.now()),
      afterFrame: () => remoteInput.afterFrame(),
      checkSilence: (now) => remoteInput.checkSilence(now),
      getState: () => remoteInput.getState(),
    },
  };
}
