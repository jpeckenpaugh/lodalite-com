// Generic display session shell shared by every Lodalite game. Wires the
// connection, pairing overlay, HUD pill/toast, fullscreen affordance, FPS
// reporting, controller silence tick, and the browser test hook. Game-specific
// behavior is supplied through the adapter passed to initDisplaySession().
import { createDisplayConnection } from "./connection.js";
import {
  initPairingUI,
  openPairingOverlay,
  closePairingOverlay,
  updatePairingOverlay,
  isPairingOverlayOpen,
} from "./pairing.js";
import { initFullscreen, toggleFullscreen } from "./fullscreen.js";
import { setConnectionPill, showToast } from "./hud.js";

let initialized = false;
let adapter = null;
let connection = null;
let measuredFps = 0;
let fpsWindowStart = null;
let fpsFrameCount = 0;
let lastHudSignature = "";

function refreshHud(snapshot = connection?.getSnapshot?.()) {
  if (!snapshot || !adapter) return;
  const remoteState = adapter.getRemoteState();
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

  const signature = `${visible}|${pillState}|${text}|${clickable}`;
  if (signature === lastHudSignature) return;
  lastHudSignature = signature;
  setConnectionPill({ visible, state: pillState, text, clickable, onClick });
}

function handleControllerConnected() {
  adapter.controllerConnected();
  adapter.onControllerConnected?.();
  refreshHud();
}

function handleControllerReconnected() {
  adapter.controllerReconnected();
  showToast("Controller reconnected — press Start to resume", 3200);
  refreshHud();
}

function handleControllerDisconnected(info) {
  adapter.controllerDisconnected();
  if (!info || info.reason !== "replaced") showToast("Controller disconnected", 2200);
  refreshHud();
}

function exposeTestHook() {
  window.__LODALITE_DISPLAY_TEST__ = {
    getState() {
      return {
        connection: connection?.getSnapshot?.() || null,
        remote: adapter.getRemoteState(),
        pairingOpen: isPairingOverlayOpen(),
        restartConfirmOpen: Boolean(adapter.isRestartModalOpen?.()),
        fps: measuredFps,
        game: adapter.getGameSnapshot?.() ?? null,
      };
    },
    getConnection: () => connection?.getSnapshot?.() || null,
    getRemote: () => adapter.getRemoteState(),
    getGame: () => adapter.getGameSnapshot?.() ?? null,
    getFps: () => measuredFps,
    openPairing: () => openPairingOverlay(),
    closePairing: () => closePairingOverlay(),
    openRestart: () => adapter.openRestartModal?.(),
    confirmRestart: () => adapter.confirmRestartModal?.(),
    cancelRestart: () => adapter.cancelRestartModal?.(),
    toggleFullscreen: () => toggleFullscreen(),
    remote: {
      connected: () => adapter.controllerConnected(),
      reconnected: () => adapter.controllerReconnected(),
      disconnected: () => adapter.controllerDisconnected(),
      input: (seq, buttons) => adapter.handleInput(seq, buttons, performance.now()),
      ping: () => adapter.noteActivity(performance.now()),
      afterFrame: () => adapter.afterFrame(),
      checkSilence: (now) => adapter.checkSilence(now),
      getState: () => adapter.getRemoteState(),
    },
  };
}

export function initDisplaySession({ gameId = "game-pending", adapter: displayAdapter, shouldIgnoreShortcut } = {}) {
  if (initialized) return;
  if (!displayAdapter) throw new Error("initDisplaySession requires an adapter");
  initialized = true;
  adapter = displayAdapter;

  connection = createDisplayConnection({
    gameId,
    onStateChange(snapshot) {
      updatePairingOverlay(snapshot);
      refreshHud(snapshot);
      try {
        adapter.onConnectionStateChange?.(snapshot);
      } catch {
        // Host shell lobby sync is best-effort.
      }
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
    onSeat2Connected(info) {
      adapter.controller2Connected?.(info);
      refreshHud();
    },
    onSeat2Disconnected() {
      adapter.controller2Disconnected?.();
      refreshHud();
    },
    onRoom(room) {
      adapter.onRoom?.(room);
      refreshHud();
    },
    onSignal(message) {
      adapter.onSignal?.(message.from, message.data);
    },
    onSocketClosed(event, snapshot) {
      if (snapshot && snapshot.everPaired) {
        adapter.controllerDisconnected();
        showToast("Controller disconnected", 2200);
      }
      refreshHud(snapshot);
    },
    onInput(message) {
      adapter.handleInput(
        message.seq,
        message.buttons,
        performance.now(),
        message.seat === 2 ? 2 : 1,
      );
      refreshHud();
    },
    onPing(message) {
      if (message && message.seat === 2) adapter.noteSeat2Activity?.(performance.now());
      else adapter.noteActivity(performance.now());
      refreshHud();
    },
    onHome(message) {
      adapter.onHome?.(message && message.seat === 2 ? 2 : 1);
    },
  });

  initPairingUI(connection, {
    onOpenChange(open) {
      adapter.onPairingOpenChange?.(open);
    },
  });
  adapter.onPairingOpenChange?.(isPairingOverlayOpen());
  if (typeof adapter.setOnChange === "function") {
    adapter.setOnChange(() => refreshHud());
  }
  // Let the shell push its initial room configuration once the connection
  // object exists (it is buffered until the display socket opens).
  adapter.onConnectionReady?.(connection);
  initFullscreen({ shouldIgnoreShortcut });
  refreshHud(connection.getSnapshot());
  exposeTestHook();
}

// Called every animation-frame turn (even when a game's target FPS gate skips
// a frame) to enforce the controller silence timeout.
export function displaySessionTick() {
  if (!initialized || !adapter) return;
  adapter.checkSilence(performance.now());
  refreshHud();
}

// Called after each actually rendered game frame: clears one-frame latches and
// feeds the real rendered FPS meter reported to the controller about once a second.
export function displaySessionAfterRender(frameTime) {
  if (!initialized || !adapter) return;
  adapter.afterFrame();
  refreshHud();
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

export function getDisplaySessionFps() {
  return measuredFps;
}

export function getDisplayConnection() {
  return connection;
}
