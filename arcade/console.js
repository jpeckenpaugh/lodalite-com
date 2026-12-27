// Retro Arcade console shell: one shared Wire display session for the library
// and all 20 cartridges, controller/local input routing, fixed-step game loop,
// pause/result overlays, wake lock, local persistence, and QA test hooks.
import {
  BUTTON_BITS,
  BUTTON_MASK,
  DISCONNECT_TIMEOUT_MS,
  resolveWireUrl,
} from "../shared/protocol.js";
import { ARCADE_GAMES, ARCADE_LIBRARY, LIBRARY_GAME_ID } from "../shared/arcade-games.js";
import { getPlayerIdentity } from "../shared/player-identity.js";
import { createLobbyClient } from "../shared/lobby-client.js";
import {
  initDisplaySession,
  displaySessionTick,
  displaySessionAfterRender,
  getDisplayConnection,
} from "../shared/display/session.js";
import { openPairingOverlay, isPairingOverlayOpen } from "../shared/display/pairing.js";
import { toggleFullscreen } from "../shared/display/fullscreen.js";
import { showToast } from "../shared/display/hud.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT, FIXED_DT } from "./engine/constants.js";
import {
  normalizeCycle,
  tierKeyForCycle,
  tierLabelForCycle,
  unlockedTierKeys,
  recordTierClear,
  recordTierBest,
} from "./engine/progression.js";
import { createArcadeInput } from "./engine/input.js";
import { createReplayHost } from "./multiplayer/replay-host.js";
import { createP2PHost } from "./multiplayer/p2p-host.js";
import { createRoomHost } from "./multiplayer/room-host.js";
import { beep, unlockAudio } from "./engine/audio.js";
import { createLibrary, LIBRARY_VIEWS, resolveArcadeHttpBase } from "./library.js";
import { createMobilePad, detectNativeTouchMode } from "./mobile-pad.js";
import { renderPromptStrip } from "./prompts.js";
import { getCoverPalette } from "./covers.js";
import {
  saveLastRun,
  loadCampaignCheckpoint,
  saveCampaignCheckpoint,
  clearCampaignCheckpoint,
  loadProgress,
  saveProgress,
  loadPlayerName,
  savePlayerName,
} from "./storage.js";

const { UP, DOWN, LEFT, RIGHT, A, B, X, Y, START } = BUTTON_BITS;
const MAX_CATCHUP_STEPS = 5;
const INPUT_LOG_LIMIT = 640;
const TWO_PLAYER_GAME_IDS = new Set(["ldl-001"]);
const OVERLAY_BAR_HIDE_MS = 4000;
const LAUNCH_TIP_MS = 4500;
const CONNECTION_CHROME_INTERVAL_MS = 200;
const LOBBY_TABLE_MIN_INTERVAL_MS = 1000;
const LIBRARY_VIEW_ALIASES = Object.freeze({
  all: "all",
  games: "all",
  favorites: "favorites",
  favourite: "favorites",
  favourites: "favorites",
  "recent": "recent",
  recents: "recent",
  "recently-played": "recent",
  "recently played": "recent",
  "recently_played": "recent",
  recentlyplayed: "recent",
  recently: "recent",
  "all games": "all",
});

const KEY_TO_BIT = Object.freeze({
  ArrowUp: UP,
  ArrowDown: DOWN,
  ArrowLeft: LEFT,
  ArrowRight: RIGHT,
  // Letter keys match the console's button labels. Space is a second A key.
  KeyA: A,
  Space: A,
  KeyB: B,
  KeyX: X,
  KeyY: Y,
  Enter: START,
  NumpadEnter: START,
});

const SPECIAL_KEY_CODES = new Set(["Escape", "Backspace", "KeyH"]);

const appEl = document.getElementById("arcade-app");
const libraryViewEl = document.getElementById("library-view");
const gameViewEl = document.getElementById("game-view");
const canvas = document.getElementById("game-canvas");
const ctx = canvas?.getContext("2d") || null;
// Supersampling factor for the canvas backing store. Games keep drawing in
// 320x240 logical coordinates; the context transform maps those to a larger
// integer-multiple backing store so text rasterizes crisply while rects and
// sprites stay on an even pixel grid.
let renderScale = 1;
const pauseOverlayEl = document.getElementById("pause-overlay");
const pauseNoteEl = document.getElementById("pause-note");
const pauseResumeBtn = document.getElementById("pause-resume-btn");
const pauseHomeBtn = document.getElementById("pause-home-btn");
const resultOverlayEl = document.getElementById("result-overlay");
const resultKickerEl = document.getElementById("result-kicker");
const resultTitleEl = document.getElementById("result-title");
const resultMessageEl = document.getElementById("result-message");
const resultScoreEl = document.getElementById("result-score");
const resultBestEl = document.getElementById("result-best");
const resultNewBestEl = document.getElementById("result-newbest");
const resultGateEl = document.getElementById("result-gate");
const resultRetryBtn = document.getElementById("result-retry-btn");
const resultHomeBtn = document.getElementById("result-home-btn");
const loadingOverlayEl = document.getElementById("loading-overlay");
const loadingTitleEl = document.getElementById("loading-title");
const gamePauseBtn = document.getElementById("game-pause-btn");
const gameHomeBtn = document.getElementById("game-home-btn");
const connectButton = document.getElementById("connect-controller");
const libraryConnectionTextEl = document.getElementById("library-connection-text");
const libraryFullscreenBtn = document.getElementById("library-fullscreen-btn");
const gameOverlayBarEl = document.getElementById("game-overlay-bar");
const gameConnectBtn = document.getElementById("game-connect-btn");
const gameConnectionTextEl = document.getElementById("game-connection-text");
const gameFullscreenBtn = document.getElementById("game-fullscreen-btn");
const gameMetaEl = document.getElementById("game-meta");
const pausePromptsEl = document.getElementById("pause-prompts");
const pauseHintEl = document.getElementById("pause-hint");
const gameTitleEl = document.getElementById("game-title");
const gamePromptsEl = document.getElementById("game-prompts");
const gameHintEl = document.getElementById("game-hint");
const hudScoreEl = document.getElementById("hud-score");
const hudBestEl = document.getElementById("hud-best");
const hudLivesEl = document.getElementById("hud-lives");
const hudTimeEl = document.getElementById("hud-time");
const hudLevelEl = document.getElementById("hud-level");
const hudCycleEl = document.getElementById("hud-cycle");
const hudLabelEl = document.getElementById("hud-label");
const gameStatsEl = document.querySelector("#game-overlay-bar .game-stats");

const arcadeInput = createArcadeInput();
const arcadeInput2 = createArcadeInput();
const control = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  requireStart: false,
  lastActivity: 0,
};

let lobbyClient = null;
let lobbyIdentity = null;
let lobbyInitStarted = false;
let lobbyStateCache = null;
let lobbyTablesCache = [];
let lobbyPlayersCache = [];
let lobbyConnected = false;
let lobbyLastError = "";
let lobbyListingEnabled = true;
let lobbyRegisteredCode = "";
let lastRegisteredTable = null;
let lastLobbyTableKey = "";
let lobbyTableTimer = null;
let lobbyTableForce = false;
let lobbyTableSyncedAt = 0;
let lastLobbyPresenceKey = "";
let lastConnectionCode = "";

let library = null;
let view = "library";
let replayHost = null;
let p2pHost = null;
let roomHost = null;
let lastRoomState = null;
let lastReplaySyncAt = 0;
let paused = false;
let currentGame = null; // { id, mod, instance, seed, inputLog, tick, ended, failed, finalState, best, isNewBest, lastState, error }
let accumulator = 0;
let lastFrameTime = 0;
let launchToken = 0;
let initialSeedUsed = false;
let urlSeed = null;
let pairingOpen = false;
let wakeLock = null;
let audioUnlocked = false;
let touchMode = false;
let mobilePad = null;
let loadingVisible = false;

// Transient game chrome timers/state.
let overlayBarHideTimer = null;
let overlayBarFocusInside = false;
let launchTipTimer = null;
let connectionChromeSignature = "";
let lastConnectionChromeUpdate = 0;

// Remote controller state (seat 1 / P1).
let remoteButtons = 0; // last physical bitmask from controller (for edge + release tracking)
let remoteHeld = 0; // effective held mask
let remoteSuppressedUntilRelease = false;
let latchedMask = 0; // one-frame edge latch for diagnostics

// Remote controller state (seat 2 / P2, optional 2P games).
let remote2Buttons = 0;
let remote2Held = 0;
let remote2SuppressedUntilRelease = false;
const control2 = {
  generation: 0,
  lastSeq: -1,
  active: false,
  silent: false,
  lastActivity: 0,
};
const p2pControllerState = {
  1: { open: false, state: "idle" },
  2: { open: false, state: "idle" },
};

// Local keyboard state.
const localDown = new Set();
let localSuppressedUntilRelease = false;

// On-screen touch gamepad state (native mobile play).
let touchRawMask = 0;
let touchSuppressedUntilRelease = false;

let lastRenderErrorLogged = 0;

function parseSeed(raw) {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!text) return null;
  const numeric = Number(text);
  if (Number.isFinite(numeric)) {
    const value = Math.trunc(numeric);
    if (value >= 0 && value <= 0x7fffffff) return value;
    const wrapped = ((value % 0x7fffffff) + 0x7fffffff) % 0x7fffffff;
    return wrapped || 1;
  }
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) || 1;
}

function freshSeed(exclude = null) {
  const timePart = (Date.now() & 0x7fffffff) || 1;
  const randomPart = Math.floor(Math.random() * 0x7fffffff);
  let seed = ((timePart ^ (randomPart << 1)) & 0x7fffffff) || 1;
  if (seed === exclude) seed = (seed + 1) & 0x7fffffff || 1;
  return seed;
}

function pickLaunchSeed(explicitSeed) {
  if (explicitSeed !== undefined && explicitSeed !== null) {
    const parsed = parseSeed(explicitSeed);
    if (parsed !== null) {
      initialSeedUsed = true;
      return parsed;
    }
  }
  if (!initialSeedUsed) {
    initialSeedUsed = true;
    return urlSeed !== null ? urlSeed : 1;
  }
  return freshSeed();
}

function rawLocalMask() {
  if (localDown.size === 0) return 0;
  let mask = 0;
  for (const code of localDown) {
    const bit = KEY_TO_BIT[code];
    if (bit) mask |= bit;
  }
  return mask & BUTTON_MASK;
}

function effectiveLocalHeld() {
  return localSuppressedUntilRelease ? 0 : rawLocalMask();
}

function effectiveTouchHeld() {
  return touchSuppressedUntilRelease ? 0 : touchRawMask;
}

function supportsTwoPlayer(gameId) {
  return TWO_PLAYER_GAME_IDS.has(gameId);
}

function p2pLinkOpen(seat) {
  return Boolean(p2pControllerState[seat] && p2pControllerState[seat].open);
}

function seat2IsConnected(now = performance.now()) {
  if (p2pLinkOpen(2)) return true;
  if (!control2.active || control2.silent) return false;
  return now - control2.lastActivity <= DISCONNECT_TIMEOUT_MS;
}

function syncSeat2Input() {
  if (!arcadeInput2) return;
  if (gameIsRunning() && seat2IsConnected()) {
    arcadeInput2.setHeld(remote2Held & BUTTON_MASK);
  } else {
    arcadeInput2.clear();
  }
}

function applyRemote2HeldMask(next) {
  if (remote2SuppressedUntilRelease) {
    if (next === 0) {
      remote2SuppressedUntilRelease = false;
      remote2Held = 0;
    } else {
      remote2Held = 0;
    }
    return;
  }
  remote2Held = next & BUTTON_MASK;
}

function resetSeat2PhysicalInput({ suppress = false } = {}) {
  remote2Buttons = 0;
  remote2Held = 0;
  remote2SuppressedUntilRelease = suppress ? false : false;
  arcadeInput2.clear();
}

function clearSeat2ForBlurOrVisibility() {
  remote2Buttons = 0;
  remote2Held = 0;
  remote2SuppressedUntilRelease = false;
  arcadeInput2.clear();
  syncSeat2Input();
}

function handleSeat2Input(seq, buttons, now = performance.now()) {
  if (!Number.isInteger(seq) || !Number.isInteger(buttons)) return false;
  if (!control2.active || control2.silent) {
    control2.active = true;
    control2.silent = false;
    ensureReplayPlayerCountForSeat2();
  }
  control2.lastActivity = now;
  if (seq <= control2.lastSeq) return false;
  control2.lastSeq = seq;
  const next = buttons & BUTTON_MASK;
  const previous = remote2Buttons;
  remote2Buttons = next;
  if (next !== previous) noteGameActivity();
  if (pairingOpen) {
    remote2Held = 0;
    remote2SuppressedUntilRelease = next !== 0;
    arcadeInput2.clear();
    return true;
  }
  // Seat 2 is gameplay-only: it never drives shell menus/pause/home edges.
  applyRemote2HeldMask(next);
  syncSeat2Input();
  return true;
}

function noteSeat2ControlActivity(now = performance.now()) {
  if (!control2.active && !control2.silent) return false;
  if (control2.silent) {
    control2.silent = false;
    control2.active = true;
  }
  control2.lastActivity = now;
  return true;
}

function gameIsRunning() {
  return Boolean(
    view === "game" &&
      currentGame &&
      !paused &&
      !currentGame.ended &&
      !currentGame.failed &&
      !pairingOpen,
  );
}

function syncArcadeInput() {
  if (!arcadeInput) return;
  if (gameIsRunning()) {
    arcadeInput.setHeld(
      (remoteHeld | effectiveLocalHeld() | effectiveTouchHeld()) & BUTTON_MASK,
    );
  } else {
    arcadeInput.clear();
  }
}

// Clear effective input and require all physically held buttons/keys to be
// released before new edges/held input are accepted.
function suppressInputsUntilRelease() {
  remoteHeld = 0;
  remoteSuppressedUntilRelease = remoteButtons !== 0;
  remote2Held = 0;
  remote2SuppressedUntilRelease = remote2Buttons !== 0;
  localSuppressedUntilRelease = localDown.size > 0;
  touchSuppressedUntilRelease = touchRawMask !== 0;
  latchedMask = 0;
  arcadeInput.clear();
  arcadeInput2.clear();
}

function clearTouchInputs() {
  try {
    mobilePad?.clear?.();
  } catch {
    // Clearing controls should never break shell transitions.
  }
  touchRawMask = 0;
  touchSuppressedUntilRelease = false;
  syncArcadeInput();
}

function applyTouchMask(nextMask) {
  const next = Number.isFinite(nextMask) ? (nextMask | 0) & BUTTON_MASK : 0;
  const previous = touchRawMask;
  touchRawMask = next;
  if (touchSuppressedUntilRelease) {
    if (next === 0) touchSuppressedUntilRelease = false;
    syncArcadeInput();
    return;
  }
  if (pairingOpen) {
    touchSuppressedUntilRelease = next !== 0;
    syncArcadeInput();
    return;
  }
  const edge = next & ~previous;
  if (edge) handleEdges(edge, "touch");
  syncArcadeInput();
}

function applyRemoteHeldMask(next) {
  if (remoteSuppressedUntilRelease) {
    if (next === 0) {
      remoteSuppressedUntilRelease = false;
      remoteHeld = 0;
    } else {
      remoteHeld = 0;
    }
    return;
  }
  remoteHeld = next & BUTTON_MASK;
}

function sendGameProfile(gameId = null) {
  const id = gameId || (view === "game" && currentGame ? currentGame.id : LIBRARY_GAME_ID);
  try {
    const connection = getDisplayConnection();
    if (!connection || typeof connection.send !== "function") return false;
    return connection.send({ type: "game", game: id }) === true;
  } catch {
    return false;
  }
}

function currentProfileId() {
  return view === "game" && currentGame ? currentGame.id : LIBRARY_GAME_ID;
}

function currentRoomConfig() {
  const gameId = currentProfileId();
  return {
    maxControllers: view === "game" && currentGame && supportsTwoPlayer(currentGame.id) ? 2 : 1,
    gameId,
    allowSpectators: view === "game",
  };
}

function syncRoomConfig() {
  try {
    const connection = getDisplayConnection();
    if (!connection || typeof connection.setRoomConfig !== "function") return false;
    const sent = connection.setRoomConfig(currentRoomConfig());
    updateRoomUi();
    return sent;
  } catch {
    return false;
  }
}

function currentConnectionSnapshot() {
  try {
    return getDisplayConnection()?.getSnapshot?.() || null;
  } catch {
    return null;
  }
}

function ensureHostSession() {
  const connection = getDisplayConnection();
  let snap = currentConnectionSnapshot();
  if (connection && typeof connection.connect === "function") {
    const phase = snap?.phase || "idle";
    const hasLiveSession =
      Boolean(snap?.code) && (phase === "waiting" || phase === "connected");
    if (!hasLiveSession && phase !== "creating") {
      // Push the current game's room config before creating the session so
      // Pulse Court (2P) advertises maxControllers=2 from the first room frame.
      syncRoomConfig();
      connection.connect();
    }
  }
  if (roomHost) roomHost.setOpen(true);
  updateRoomUi();
  return true;
}

function isLobbyConnected() {
  if (lobbyClient) {
    try {
      if (typeof lobbyClient.isConnected === "function") {
        return Boolean(lobbyClient.isConnected());
      }
    } catch {
      // Fall back to the cached state.
    }
  }
  return lobbyConnected;
}

function applyLobbyStateToCache(state) {
  if (!state || typeof state !== "object") return;
  lobbyStateCache = state;
  if (typeof state.connected === "boolean") {
    lobbyConnected = state.connected;
  } else if (state.status === "connected") {
    lobbyConnected = true;
  } else if (state.status === "closed" || state.status === "reconnecting") {
    lobbyConnected = false;
  }
  if (Array.isArray(state.tables)) lobbyTablesCache = state.tables;
  if (Array.isArray(state.players)) lobbyPlayersCache = state.players;
  if (typeof state.error === "string" && state.error) lobbyLastError = state.error;
}

function refreshLobbyCacheFromClient() {
  if (!lobbyClient) return;
  try {
    const state = lobbyClient.getState?.();
    if (state) applyLobbyStateToCache(state);
  } catch {
    // Cache refresh is best-effort.
  }
  try {
    if (typeof lobbyClient.isConnected === "function") {
      lobbyConnected = Boolean(lobbyClient.isConnected());
    }
  } catch {
    // Keep cached state.
  }
  if (!lobbyLastError && lobbyStateCache && typeof lobbyStateCache.error === "string") {
    lobbyLastError = lobbyStateCache.error;
  }
}

function handleLobbyConnectionChange() {
  const wasConnected = lobbyConnected;
  refreshLobbyCacheFromClient();
  const connected = isLobbyConnected();
  lobbyConnected = connected;
  if (connected && !wasConnected) {
    lobbyLastError = "";
    lastLobbyPresenceKey = "";
    updateLobbyPresence(true);
    scheduleLobbyTableSync({ force: true, immediate: true });
  } else if (!connected && wasConnected) {
    // The server removes a host's table when its lobby socket drops, so clear
    // local registration state and re-register on the next connect.
    cancelLobbyTableTimer();
    lobbyRegisteredCode = "";
    lastRegisteredTable = null;
    lastLobbyTableKey = "";
  }
  updateRoomUi();
}

function initLobbyClient() {
  if (lobbyInitStarted) return;
  lobbyInitStarted = true;
  try {
    lobbyIdentity = getPlayerIdentity();
  } catch {
    lobbyIdentity = {
      playerId: `display-${Date.now().toString(36)}`,
      nickname: loadPlayerName() || "Host",
      color: "#3df2c8",
    };
  }
  try {
    let wireUrl = "";
    try {
      wireUrl = resolveWireUrl();
    } catch {
      wireUrl = "";
    }
    lobbyClient = createLobbyClient({
      identity: lobbyIdentity,
      ...(wireUrl ? { wireUrl } : {}),
      onState: () => handleLobbyConnectionChange(),
      onLobby: (lobby) => {
        if (lobby && typeof lobby === "object") {
          lobbyStateCache = lobby;
          if (Array.isArray(lobby.tables)) lobbyTablesCache = lobby.tables;
          if (Array.isArray(lobby.players)) lobbyPlayersCache = lobby.players;
        }
        lobbyConnected = true;
        lobbyLastError = "";
        updateLobbyPresence(false);
        scheduleLobbyTableSync({});
        updateRoomUi();
      },
      onError: (error) => {
        lobbyLastError = typeof error === "string" ? error : error?.message || "Lobby error";
        updateRoomUi();
      },
    });
    refreshLobbyCacheFromClient();
    try {
      lobbyClient.connect();
    } catch (error) {
      lobbyLastError = error?.message || "Could not connect to Arcade Lobby";
    }
    refreshLobbyCacheFromClient();
    updateLobbyPresence(true);
    scheduleLobbyTableSync({ force: true, immediate: true });
    updateRoomUi();
  } catch (error) {
    lobbyLastError = error?.message || "Arcade Lobby unavailable";
    console.warn("[arcade] lobby client unavailable", error);
    updateRoomUi();
  }
}

function updateLobbyPresence(force = false) {
  if (!lobbyClient || typeof lobbyClient.setPresence !== "function") return false;
  if (!isLobbyConnected()) {
    lastLobbyPresenceKey = "";
    return false;
  }
  const snap = currentConnectionSnapshot();
  const code = snap && typeof snap.code === "string" ? snap.code : "";
  const payload = {
    // Server accepts home|lobby|game|table|watch; the arcade library maps to lobby.
    view: view === "game" ? "game" : "lobby",
    gameId: view === "game" && currentGame ? currentGame.id : LIBRARY_GAME_ID,
    tableCode: code,
  };
  const key = JSON.stringify(payload);
  if (!force && key === lastLobbyPresenceKey) return false;
  try {
    const result = lobbyClient.setPresence(payload);
    if (result === false) return false;
  } catch {
    return false;
  }
  lastLobbyPresenceKey = key;
  return true;
}

function currentRoomParticipants() {
  const snap = currentConnectionSnapshot();
  const room = lastRoomState || (snap && snap.room) || null;
  return room && Array.isArray(room.participants) ? room.participants : [];
}

function buildDesiredLobbyTable() {
  if (!lobbyListingEnabled) return null;
  const snap = currentConnectionSnapshot();
  const code = snap && typeof snap.code === "string" ? snap.code : "";
  if (!code || view !== "game" || !currentGame) return null;
  const gameId = currentGame.id;
  const gameMeta = ARCADE_GAMES[gameId];
  const participants = currentRoomParticipants();
  const spectatorCount = participants.filter((p) => p && p.role === "spectator").length;
  const seat2InRoom = participants.some(
    (p) => p && p.role === "controller" && p.seat === 2,
  );
  const seat2Connected = Boolean(
    seat2InRoom ||
      snap?.seat2Connected ||
      p2pLinkOpen(2) ||
      (supportsTwoPlayer(gameId) && seat2IsConnected()),
  );
  const phase = currentGamePhase();
  const finished = Boolean(
    currentGame.ended ||
      currentGame.failed ||
      isEndedState(currentGame.finalState) ||
      phase === "won" ||
      phase === "over",
  );
  let status = "playing";
  if (finished) status = "finished";
  else if (!phase || phase === "title") status = "waiting";
  const mode = gameId === "ldl-001" ? "2p" : "1p";
  const maxControllers = gameId === "ldl-001" ? 2 : 1;
  const identity = lobbyIdentity || {};
  const hostName =
    (typeof identity.nickname === "string" && identity.nickname.trim()) ||
    loadPlayerName() ||
    "Host";
  return {
    code,
    gameId,
    gameTitle: gameMeta?.title || gameId,
    mode,
    maxControllers,
    hostPlayerId: identity.playerId || "display",
    hostName,
    allowSpectators: true,
    status,
    seat2Connected,
    spectatorCount,
    public: true,
  };
}

function cancelLobbyTableTimer() {
  if (lobbyTableTimer) {
    clearTimeout(lobbyTableTimer);
    lobbyTableTimer = null;
  }
  lobbyTableForce = false;
}

function callLobbyTableMethod(name, payload) {
  if (!lobbyClient || typeof lobbyClient[name] !== "function") return false;
  try {
    return lobbyClient[name](payload) !== false;
  } catch (error) {
    lobbyLastError = error?.message || "Lobby request failed";
    return false;
  }
}

function sendLobbyTableUpdate(table) {
  if (!lobbyClient || !table) return false;
  try {
    // Include code at both levels so the Worker's partial-update handler and
    // the shared client's nested table payload stay compatible.
    if (typeof lobbyClient.send === "function") {
      const sent = lobbyClient.send({ type: "updateTable", code: table.code, table });
      if (sent !== false) return true;
    }
  } catch (error) {
    lobbyLastError = error?.message || "Lobby update failed";
  }
  return callLobbyTableMethod("updateTable", table);
}

function unregisterLobbyTableNow(code = lobbyRegisteredCode) {
  cancelLobbyTableTimer();
  const target = code || lobbyRegisteredCode;
  if (target && lobbyClient && typeof lobbyClient.unregisterTable === "function") {
    try {
      lobbyClient.unregisterTable(target);
    } catch {
      // Best-effort removal.
    }
  }
  if (!code || code === lobbyRegisteredCode) {
    lobbyRegisteredCode = "";
    lastRegisteredTable = null;
    lastLobbyTableKey = "";
  }
  lobbyTableSyncedAt = 0;
}

function applyLobbyTableSync() {
  const force = lobbyTableForce;
  lobbyTableForce = false;
  if (!lobbyClient) return;
  const desired = buildDesiredLobbyTable();
  if (!desired) {
    if (lobbyRegisteredCode) unregisterLobbyTableNow(lobbyRegisteredCode);
    return;
  }
  if (!isLobbyConnected()) {
    if (lobbyRegisteredCode && lobbyRegisteredCode !== desired.code) {
      unregisterLobbyTableNow(lobbyRegisteredCode);
    }
    return;
  }
  if (lobbyRegisteredCode && lobbyRegisteredCode !== desired.code) {
    unregisterLobbyTableNow(lobbyRegisteredCode);
  }
  const key = JSON.stringify(desired);
  if (lobbyRegisteredCode === desired.code) {
    if (!force && key === lastLobbyTableKey) {
      lastRegisteredTable = { ...desired };
      return;
    }
    lobbyTableSyncedAt = Date.now();
    const ok = sendLobbyTableUpdate(desired);
    if (ok) {
      lastLobbyTableKey = key;
      lastRegisteredTable = { ...desired };
    }
  } else {
    lobbyTableSyncedAt = Date.now();
    const ok = callLobbyTableMethod("registerTable", desired);
    if (ok) {
      lobbyRegisteredCode = desired.code;
      lastLobbyTableKey = key;
      lastRegisteredTable = { ...desired };
    }
  }
  updateRoomUi();
}

function scheduleLobbyTableSync({ force = false, immediate = false } = {}) {
  if (!lobbyClient) return;
  if (force) lobbyTableForce = true;
  if (immediate) {
    if (lobbyTableTimer) {
      clearTimeout(lobbyTableTimer);
      lobbyTableTimer = null;
    }
    applyLobbyTableSync();
    return;
  }
  const now = Date.now();
  const elapsed = now - lobbyTableSyncedAt;
  const wait = Math.max(0, LOBBY_TABLE_MIN_INTERVAL_MS - elapsed);
  if (wait <= 0) {
    if (lobbyTableTimer) {
      clearTimeout(lobbyTableTimer);
      lobbyTableTimer = null;
    }
    applyLobbyTableSync();
    return;
  }
  if (lobbyTableTimer) return;
  lobbyTableTimer = setTimeout(() => {
    lobbyTableTimer = null;
    applyLobbyTableSync();
  }, wait);
}

function setLobbyListing(enabled) {
  const next = Boolean(enabled);
  if (next === lobbyListingEnabled) return lobbyListingEnabled;
  lobbyListingEnabled = next;
  if (!lobbyListingEnabled) {
    unregisterLobbyTableNow();
    updateRoomUi();
  } else {
    scheduleLobbyTableSync({ force: true, immediate: true });
  }
  return lobbyListingEnabled;
}

function syncLobbyForLifecycle() {
  updateLobbyPresence(false);
  scheduleLobbyTableSync({});
}

function isLobbyTableListed(code = null) {
  const activeCode = code ?? (currentConnectionSnapshot()?.code || "");
  return Boolean(
    lobbyRegisteredCode &&
      activeCode &&
      lobbyRegisteredCode === activeCode &&
      lastRegisteredTable &&
      lastRegisteredTable.public === true,
  );
}

function getLobbyPanelState() {
  return {
    available: Boolean(lobbyClient),
    connected: isLobbyConnected(),
    listed: isLobbyTableListed(),
    public: lobbyListingEnabled,
    playerCount: lobbyPlayersCache.length,
    tableCount: lobbyTablesCache.length,
    error: lobbyLastError || "",
  };
}

function buildLobbySummary() {
  refreshLobbyCacheFromClient();
  let state = lobbyStateCache;
  try {
    const next = lobbyClient?.getState?.();
    if (next) state = next;
  } catch {
    // Use cached state.
  }
  const tables = Array.isArray(state?.tables) ? state.tables : lobbyTablesCache;
  const players = Array.isArray(state?.players) ? state.players : lobbyPlayersCache;
  return {
    connected: isLobbyConnected(),
    listed: isLobbyTableListed(),
    listInLobby: lobbyListingEnabled,
    identity: lobbyIdentity
      ? {
          playerId: lobbyIdentity.playerId,
          nickname: lobbyIdentity.nickname,
          color: lobbyIdentity.color,
        }
      : null,
    table: lastRegisteredTable ? { ...lastRegisteredTable } : null,
    desiredTable: buildDesiredLobbyTable(),
    tableCode: lobbyRegisteredCode || "",
    tables: tables.map((table) => ({
      code: table?.code || "",
      gameId: table?.gameId || "",
      gameTitle: table?.gameTitle || "",
      mode: table?.mode || "",
      maxControllers: table?.maxControllers ?? 1,
      status: table?.status || "",
      hostName: table?.hostName || "",
      seat2Connected: Boolean(table?.seat2Connected),
      spectatorCount: Number(table?.spectatorCount) || 0,
      public: table?.public !== false,
    })),
    players: players.map((player) => ({
      playerId: player?.playerId || "",
      nickname: player?.nickname || "",
      view: player?.view || "",
      gameId: player?.gameId || "",
      tableCode: player?.tableCode || "",
    })),
    playerCount: players.length,
    tableCount: tables.length,
    error: lobbyLastError || "",
  };
}

function buildLobbyCompact() {
  refreshLobbyCacheFromClient();
  return {
    connected: isLobbyConnected(),
    listed: isLobbyTableListed(),
    listInLobby: lobbyListingEnabled,
    table: lastRegisteredTable ? { ...lastRegisteredTable } : null,
    playerCount: lobbyPlayersCache.length,
    tableCount: lobbyTablesCache.length,
    error: lobbyLastError || "",
  };
}

function shutdownLobby() {
  cancelLobbyTableTimer();
  const code = lobbyRegisteredCode || currentConnectionSnapshot()?.code || "";
  if (code && lobbyClient && typeof lobbyClient.unregisterTable === "function") {
    try {
      lobbyClient.unregisterTable(code);
    } catch {
      // Best-effort cleanup on page hide.
    }
  }
  lobbyRegisteredCode = "";
  lastRegisteredTable = null;
  lastLobbyTableKey = "";
  try {
    lobbyClient?.close?.();
  } catch {
    // Ignore close errors.
  }
}

function updateRoomUi() {
  if (!roomHost) return;
  try {
    const connection = getDisplayConnection();
    roomHost.update({
      connection: connection?.getSnapshot?.() || null,
      room: lastRoomState,
      gameId: view === "game" && currentGame ? currentGame.id : null,
      view,
      p2p: p2pHost?.getSnapshot?.() || null,
      lobby: getLobbyPanelState(),
      listInLobby: lobbyListingEnabled,
    });
  } catch {
    // Room UI is best-effort and must never break gameplay.
  }
}

function broadcastLateJoin() {
  if (!replayHost || !p2pHost) return 0;
  const payload = replayHost.buildLateJoinPayload();
  if (!payload) return 0;
  // Every direct child receives the full log in the late-join payload, so any
  // pending incremental events are now covered and can be discarded.
  replayHost.discardPending();
  return p2pHost.broadcastLateJoin(payload);
}

function ensureReplayPlayerCountForSeat2() {
  if (!replayHost || !currentGame || !supportsTwoPlayer(currentGame.id)) return false;
  if (!replayHost.currentLog) return false;
  if (replayHost.currentLog.playerCount === 2) return false;
  if (!replayHost.setPlayerCount(2)) return false;
  broadcastLateJoin();
  return true;
}

function replayRecordCommand(kind, payload = {}) {
  if (!replayHost || !currentGame || !replayHost.currentLog) return null;
  const tick = Math.max(0, currentGame.tick || 0);
  return replayHost.recordCommand(kind, payload, tick);
}

function startReplaySession({ gameId, seed, progress, checkpoint, playerCount = 1 }) {
  if (!replayHost) return;
  replayHost.launch({
    gameId,
    seed,
    progress: progress ?? null,
    checkpoint: checkpoint ?? null,
    playerCount,
  });
  lastReplaySyncAt = 0;
  broadcastLateJoin();
}

function playUiSound(name) {
  if (!audioUnlocked) return;
  try {
    if (name === "move") beep(260, 0.025, { gain: 0.015 });
    else if (name === "view") beep(390, 0.04, { gain: 0.02 });
    else if (name === "favorite") beep(880, 0.06, { gain: 0.024 });
    else if (name === "unfavorite") beep(520, 0.05, { gain: 0.02 });
    else if (name === "launch") beep(620, 0.09, { gain: 0.028, slide: 880 });
    else if (name === "pause") beep(300, 0.06, { gain: 0.022 });
    else if (name === "resume") beep(560, 0.06, { gain: 0.022 });
    else if (name === "won") beep(660, 0.16, { gain: 0.03, slide: 1040 });
    else if (name === "over") beep(190, 0.18, { gain: 0.03, slide: 110 });
  } catch {
    // Audio is best-effort.
  }
}

function unlockAudioOnce() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  unlockAudio();
}

// ---------------------------------------------------------------------------
// Overlays / view chrome
// ---------------------------------------------------------------------------

function formatScore(value) {
  const n = Number(value);
  return Number.isFinite(n) ? String(Math.max(0, Math.floor(n))) : "0";
}

function finiteNumberOrNull(value) {
  if (value === undefined || value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function gameStateName(state) {
  return state && typeof state.state === "string" ? state.state : null;
}

function setText(el, value) {
  if (!el) return;
  const text = String(value ?? "");
  if (el.textContent !== text) el.textContent = text;
}

// ---------------------------------------------------------------------------
// Compact auto-hiding game overlay bar / launch tip
// ---------------------------------------------------------------------------

function barShouldStayVisible() {
  if (view !== "game" || !currentGame) return false;
  return Boolean(
    paused ||
      currentGame.ended ||
      currentGame.failed ||
      pairingOpen ||
      control.requireStart,
  );
}

function clearOverlayBarHideTimer() {
  if (overlayBarHideTimer) {
    clearTimeout(overlayBarHideTimer);
    overlayBarHideTimer = null;
  }
}

function hideGameBar({ force = false } = {}) {
  clearOverlayBarHideTimer();
  if (!gameOverlayBarEl) return;
  if (!force && (view !== "game" || barShouldStayVisible() || overlayBarFocusInside)) return;
  gameOverlayBarEl.classList.add("is-hidden");
  gameOverlayBarEl.dataset.visible = "false";
  gameOverlayBarEl.setAttribute("aria-hidden", "true");
}

function revealGameBar({ persist = false } = {}) {
  if (view !== "game" || !gameOverlayBarEl) return;
  gameOverlayBarEl.classList.remove("is-hidden");
  gameOverlayBarEl.dataset.visible = "true";
  gameOverlayBarEl.setAttribute("aria-hidden", "false");
  clearOverlayBarHideTimer();
  if (persist || barShouldStayVisible() || overlayBarFocusInside) return;
  overlayBarHideTimer = setTimeout(() => {
    overlayBarHideTimer = null;
    if (view !== "game" || barShouldStayVisible() || overlayBarFocusInside) return;
    hideGameBar();
  }, OVERLAY_BAR_HIDE_MS);
}

function noteGameActivity() {
  if (view !== "game") return;
  revealGameBar();
}

function hideLaunchTip({ instant = false } = {}) {
  if (launchTipTimer) {
    clearTimeout(launchTipTimer);
    launchTipTimer = null;
  }
  if (gameMetaEl) {
    gameMetaEl.classList.remove("is-visible");
    if (instant) gameMetaEl.classList.add("is-instant-hidden");
    gameMetaEl.setAttribute("aria-hidden", "true");
  }
}

function showLaunchTip() {
  if (!gameMetaEl || view !== "game" || currentGamePhase() === "title") {
    hideLaunchTip({ instant: true });
    return;
  }
  if (launchTipTimer) {
    clearTimeout(launchTipTimer);
    launchTipTimer = null;
  }
  gameMetaEl.classList.remove("is-instant-hidden");
  // Flush styles so the restored transition can animate opacity from 0 to 1.
  void gameMetaEl.offsetWidth;
  gameMetaEl.classList.add("is-visible");
  gameMetaEl.setAttribute("aria-hidden", "false");
  launchTipTimer = setTimeout(() => {
    launchTipTimer = null;
    if (gameMetaEl) {
      gameMetaEl.classList.remove("is-visible");
      gameMetaEl.setAttribute("aria-hidden", "true");
    }
  }, LAUNCH_TIP_MS);
}

// ---------------------------------------------------------------------------
// Compact connection / fullscreen chrome (replaces shared top-left HUD visually)
// ---------------------------------------------------------------------------

function computeConnectionChrome() {
  let snap = null;
  try {
    snap = getDisplayConnection()?.getSnapshot?.() || null;
  } catch {
    snap = null;
  }
  let remote = null;
  try {
    remote = adapter?.getRemoteState?.() || null;
  } catch {
    remote = null;
  }
  let state = "idle";
  let libraryText = "Connect";
  let gameText = "Solo";
  const snapshotConnected = Boolean(
    snap && snap.phase === "connected" && snap.controllerConnected,
  );
  const remoteConnected = Boolean(remote && remote.active && !remote.silent);
  if (snapshotConnected || remoteConnected) {
    if (remote?.silent) {
      state = "disconnected";
      libraryText = "Disconnected";
      gameText = "Disconnected";
    } else if (remote?.requireStart) {
      state = "reconnected";
      libraryText = "Press Start";
      gameText = "Press Start";
    } else {
      state = "connected";
      libraryText = "Connected";
      gameText = "Connected";
    }
  } else if (snap && (snap.phase === "waiting" || snap.phase === "creating")) {
    state = "pairing";
    libraryText = "Pairing…";
    gameText = "Pairing…";
  } else if (snap && snap.phase === "error") {
    state = "disconnected";
    libraryText = "Retry";
    gameText = "Offline";
  } else if (snap && snap.phase === "expired") {
    state = "disconnected";
    libraryText = "Connect";
    gameText = "Expired";
  } else if (
    snap &&
    (snap.phase === "disconnected" || (snap.everPaired && !snap.socketOpen))
  ) {
    state = "disconnected";
    libraryText = "Reconnect";
    gameText = "Disconnected";
  }
  return { state, libraryText, gameText };
}

function updateConnectionChrome(force = false) {
  const now = performance.now();
  if (!force && now - lastConnectionChromeUpdate < CONNECTION_CHROME_INTERVAL_MS) return;
  lastConnectionChromeUpdate = now;
  updateRoomUi();
  const info = computeConnectionChrome();
  const signature = `${info.state}|${info.libraryText}|${info.gameText}`;
  if (signature === connectionChromeSignature) return;
  connectionChromeSignature = signature;

  if (connectButton) {
    connectButton.dataset.state = info.state;
    const label = `${info.libraryText} — open controller pairing`;
    connectButton.setAttribute("aria-label", label);
    connectButton.title = label;
  }
  if (libraryConnectionTextEl) setText(libraryConnectionTextEl, info.libraryText);

  if (gameConnectBtn) {
    gameConnectBtn.dataset.state = info.state;
    const label = `Controller connection: ${info.gameText}. Open pairing.`;
    gameConnectBtn.setAttribute("aria-label", label);
    gameConnectBtn.title = label;
  }
  if (gameConnectionTextEl) setText(gameConnectionTextEl, info.gameText);
}

function updateFullscreenChrome() {
  const active = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
  for (const button of [libraryFullscreenBtn, gameFullscreenBtn]) {
    if (!button) continue;
    button.dataset.active = active ? "true" : "false";
    button.setAttribute("aria-pressed", active ? "true" : "false");
    button.setAttribute("aria-label", active ? "Exit fullscreen" : "Toggle fullscreen");
    button.title = active ? "Exit fullscreen (F)" : "Toggle fullscreen (F)";
    const label = button.querySelector(".header-btn-label, .bar-btn-label");
    if (label) label.textContent = active ? "Exit" : "Fullscreen";
  }
}

function handleFullscreenClick(event) {
  event.preventDefault();
  if (typeof event.currentTarget?.blur === "function") event.currentTarget.blur();
  unlockAudioOnce();
  toggleFullscreen();
}

function applyViewDom() {
  if (appEl) appEl.dataset.view = view;
  if (libraryViewEl) libraryViewEl.hidden = view !== "library";
  if (gameViewEl) gameViewEl.hidden = view !== "game";
  document.body.classList.toggle("arcade-playing", view === "game");
  updateNativeGamepad();
  resizeCanvasBacking();
}

function resizeCanvasBacking() {
  if (!canvas) return;
  const dpr = Math.max(1, Number(window.devicePixelRatio) || 1);
  const rect = canvas.getBoundingClientRect();
  const frameRect = canvas.parentElement?.getBoundingClientRect();
  const cssWidth = rect.width || frameRect?.width || VIRTUAL_WIDTH;
  const cssHeight = rect.height || frameRect?.height || VIRTUAL_HEIGHT;
  if (cssWidth <= 0 || cssHeight <= 0) return;
  // Largest integer multiple of the 320x240 virtual display that fits the
  // canvas at its displayed device-pixel size. Integer scaling keeps every
  // logical pixel on an even device-pixel grid.
  const fit = Math.min(
    (cssWidth * dpr) / VIRTUAL_WIDTH,
    (cssHeight * dpr) / VIRTUAL_HEIGHT,
  );
  const scale = Math.max(1, Math.min(8, Math.round(fit)));
  if (renderScale !== scale || canvas.width !== VIRTUAL_WIDTH * scale || canvas.height !== VIRTUAL_HEIGHT * scale) {
    renderScale = scale;
    canvas.width = VIRTUAL_WIDTH * scale;
    canvas.height = VIRTUAL_HEIGHT * scale;
    if (appEl) appEl.dataset.renderScale = String(scale);
  }
  if (ctx) ctx.imageSmoothingEnabled = false;
}

function computeNativePadVisible() {
  if (!touchMode || view !== "game" || !currentGame || pairingOpen || loadingVisible) {
    return false;
  }
  if (currentGame.failed) return false;
  if (currentGame.ended) {
    // Reconnect gate on the result overlay: keep the pad available so touch
    // START (only) can unlock and retry. The overlay stays above it.
    return Boolean(control.requireStart) && !paused;
  }
  if (paused) {
    return Boolean(control.requireStart);
  }
  const phase = currentGamePhase();
  return phase === "title" || phase === "playing";
}

function updateNativeGamepad() {
  const padVisible = computeNativePadVisible();
  if (mobilePad) {
    mobilePad.setEnabled(touchMode);
    mobilePad.setVisible(padVisible);
  }
  if (appEl) {
    appEl.classList.toggle("native-touch", touchMode);
    appEl.classList.toggle("touch-native", touchMode);
    appEl.dataset.touchMode = touchMode ? "true" : "false";
    appEl.dataset.padVisible = padVisible ? "true" : "false";
  }
  if (document.body) {
    document.body.classList.toggle("native-touch", touchMode);
    document.body.classList.toggle("touch-native", touchMode);
    document.body.dataset.touchMode = touchMode ? "true" : "false";
  }
}

function setTouchMode(nextMode) {
  const next = Boolean(nextMode);
  if (next === touchMode && mobilePad) {
    updateNativeGamepad();
    return;
  }
  touchMode = next;
  if (!touchMode) clearTouchInputs();
  updateNativeGamepad();
}

function refreshTouchMode() {
  setTouchMode(detectNativeTouchMode());
}

function setupGameChrome(id) {
  const game = ARCADE_GAMES[id];
  if (!game) return;
  if (mobilePad) mobilePad.setProfile(game.controller, id);
  setText(gameTitleEl, game.title);
  setText(gameHintEl, game.controller.hint);
  if (gamePromptsEl) renderPromptStrip(gamePromptsEl, game.controller);
  if (pausePromptsEl) renderPromptStrip(pausePromptsEl, game.controller);
  setText(pauseHintEl, game.controller.hint);
  if (canvas) canvas.setAttribute("aria-label", `${game.title} game screen`);
  if (resultTitleEl) resultTitleEl.textContent = game.title;
  const palette = getCoverPalette(id);
  if (gameViewEl && palette) {
    gameViewEl.style.setProperty("--game-accent", palette.a);
    gameViewEl.style.setProperty("--game-primary", palette.p);
    gameViewEl.style.setProperty("--game-secondary", palette.s);
  }
  hudCache = {};
}

let hudCache = {};

function updateGameHud(state) {
  if (!currentGame || view !== "game") return;
  const st = state && typeof state === "object" ? state : {};
  currentGame.lastState = st;
  const phase = gameStateName(st);
  const isTitle = phase === "title";
  const previousPhase = currentGame.chromeState ?? null;
  const phaseChanged = previousPhase !== phase;
  currentGame.chromeState = phase;
  if (phaseChanged) scheduleLobbyTableSync({});
  const score = Number.isFinite(Number(st.score)) ? Math.max(0, Math.floor(Number(st.score))) : 0;
  currentGame.lastScore = score;
  const savedBest = library ? library.getBest(currentGame.id) : 0;
  const liveBest = Math.max(savedBest, currentGame.ended ? Math.max(savedBest, score) : savedBest);
  const lives = st.lives;
  const time = st.time;
  const label = st.label;
  const level = finiteNumberOrNull(st.level);
  const levels = finiteNumberOrNull(st.levels);
  const world = finiteNumberOrNull(st.world);
  const stage = finiteNumberOrNull(st.stage);
  const cycleRaw = finiteNumberOrNull(st.cycle);
  const cycle = cycleRaw !== null ? normalizeCycle(cycleRaw) : null;
  const hasLives = lives !== undefined && lives !== null && Number.isFinite(Number(lives));
  const hasTime = time !== undefined && time !== null && Number.isFinite(Number(time));
  const hasLevel = level !== null;
  const hasLevels = hasLevel && levels !== null && levels > 0;
  const hasWorldStage = world !== null && stage !== null;
  const hasCycle = cycle !== null;
  const levelValue = hasLevel ? String(Math.trunc(level)) : "";
  const levelTotal = hasLevels ? String(Math.trunc(levels)) : "";
  const values = {
    score: formatScore(score),
    best: formatScore(liveBest),
    lives: hasLives ? formatScore(lives) : "",
    time: hasTime ? String(Math.max(0, Math.ceil(Number(time)))) : "",
    level: hasLevel
      ? hasWorldStage
        ? `${Math.trunc(world)}-${Math.trunc(stage)}`
        : hasLevels
          ? `${levelValue}/${levelTotal}`
          : levelValue
      : "",
    cycle: hasCycle ? String(cycle) : "",
    label: label !== undefined && label !== null && String(label).trim() !== "" ? String(label) : "",
  };
  if (hudCache.score !== values.score) setText(hudScoreEl, values.score);
  if (hudCache.best !== values.best) setText(hudBestEl, values.best);
  if (hudCache.lives !== values.lives || hudCache.hasLives !== hasLives) {
    setText(hudLivesEl, values.lives);
  }
  if (hudCache.time !== values.time || hudCache.hasTime !== hasTime) {
    setText(hudTimeEl, values.time);
  }
  if (hudCache.level !== values.level || hudCache.hasLevel !== hasLevel) {
    setText(hudLevelEl, values.level);
  }
  if (hudCache.cycle !== values.cycle || hudCache.hasCycle !== hasCycle) {
    setText(hudCycleEl, values.cycle);
  }
  if (hudCache.hasWorldStage !== hasWorldStage) {
    const levelLabel = hudLevelEl?.closest(".stat-chip")?.querySelector(".stat-label");
    if (levelLabel) levelLabel.textContent = hasWorldStage ? "WORLD" : "LEVEL";
  }
  if (hudCache.label !== values.label) setText(hudLabelEl, values.label);
  const showStats = !isTitle;
  if (gameStatsEl) gameStatsEl.hidden = !showStats;
  const scoreChip = hudScoreEl?.closest(".stat-chip");
  const bestChip = hudBestEl?.closest(".stat-chip");
  const livesChip = hudLivesEl?.closest(".stat-chip");
  const timeChip = hudTimeEl?.closest(".stat-chip");
  const levelChip = hudLevelEl?.closest(".stat-chip") || document.getElementById("hud-level-slot");
  const cycleChip = hudCycleEl?.closest(".stat-chip") || document.getElementById("hud-cycle-slot");
  if (scoreChip) scoreChip.hidden = !showStats;
  if (bestChip) bestChip.hidden = !showStats;
  if (livesChip) livesChip.hidden = !showStats || !hasLives;
  if (timeChip) timeChip.hidden = !showStats || !hasTime;
  if (levelChip) levelChip.hidden = !showStats || !hasLevel;
  if (cycleChip) cycleChip.hidden = !showStats || !hasCycle;
  hudCache = { ...values, hasLives, hasTime, hasLevel, hasWorldStage, hasCycle };
  if (phaseChanged) {
    if (phase === "title") {
      hideLaunchTip({ instant: true });
    } else if (phase === "playing" && previousPhase === "title") {
      noteGameActivity();
      showLaunchTip();
    }
    updateOverlays();
  }
}

function updateResultOverlay() {
  if (!resultOverlayEl) return;
  if (!currentGame || view !== "game" || !currentGame.ended) return;
  const game = ARCADE_GAMES[currentGame.id];
  const st = currentGame.finalState || currentGame.lastState || {};
  const won = st.state === "won";
  const score = currentGame.lastScore || 0;
  const best = currentGame.best ?? (library ? library.getBest(currentGame.id) : 0);
  setText(resultKickerEl, won ? "STAGE CLEAR" : "ROUND OVER");
  setText(resultTitleEl, game ? game.title : "Round over");
  const fallbackMessage = won ? "Round cleared. Nicely played." : "Round over. Give it another go?";
  setText(resultMessageEl, st.message ? String(st.message) : fallbackMessage);
  setText(resultScoreEl, formatScore(score));
  setText(resultBestEl, formatScore(Math.max(best, score)));
  if (resultNewBestEl) resultNewBestEl.hidden = !currentGame.isNewBest;
  if (resultGateEl) {
    const gated = control.requireStart && !pairingOpen;
    resultGateEl.hidden = !gated;
    if (gated) {
      resultGateEl.textContent = control.silent || !control.active
        ? "Controller disconnected — reconnect, then press START to retry."
        : "Controller reconnected — press START to retry.";
    }
  }
}

function updatePauseNote() {
  if (!pauseNoteEl) return;
  if (pairingOpen) {
    pauseNoteEl.textContent = "Finish pairing the controller to continue.";
  } else if (control.silent || (!control.active && control.requireStart)) {
    pauseNoteEl.textContent = "Controller disconnected — press START to resume after reconnecting.";
  } else if (control.requireStart) {
    pauseNoteEl.textContent = "Controller reconnected — press START to resume.";
  } else {
    pauseNoteEl.textContent = "Press START to resume.";
  }
}

function currentGamePhase() {
  if (!currentGame) return null;
  const st = currentGame.finalState || currentGame.lastState;
  return gameStateName(st) || currentGame.chromeState || null;
}

function updateOverlays() {
  const inGame = view === "game" && Boolean(currentGame);
  const phase = inGame ? currentGamePhase() : null;
  const isTitle = phase === "title";
  const showPause = inGame && paused && !currentGame.ended && !currentGame.failed && !isTitle;
  const showResult = inGame && currentGame.ended;
  if (pauseOverlayEl) pauseOverlayEl.hidden = !showPause;
  if (resultOverlayEl) resultOverlayEl.hidden = !showResult;
  if (showPause) updatePauseNote();
  if (showResult) updateResultOverlay();
  if (gamePauseBtn) {
    const label = paused ? "Resume" : "Pause";
    if (gamePauseBtn.textContent !== label) gamePauseBtn.textContent = label;
    const hidePause = inGame && (isTitle || currentGame.ended || currentGame.failed);
    gamePauseBtn.hidden = hidePause;
    gamePauseBtn.disabled =
      !inGame || isTitle || currentGame.ended || currentGame.failed || control.requireStart || pairingOpen;
  }
  if (gameHomeBtn) {
    gameHomeBtn.disabled = !inGame || pairingOpen;
  }
  if (inGame) {
    if (showPause || showResult) {
      revealGameBar({ persist: true });
      hideLaunchTip();
    } else if (barShouldStayVisible()) {
      revealGameBar({ persist: true });
    } else {
      revealGameBar();
    }
  } else {
    clearOverlayBarHideTimer();
    hideLaunchTip();
  }
  updateConnectionChrome(true);
  updateNativeGamepad();
}

function setLoading(visible, id = null) {
  loadingVisible = Boolean(visible);
  if (loadingOverlayEl) loadingOverlayEl.hidden = !loadingVisible;
  if (loadingVisible) {
    const game = id ? ARCADE_GAMES[id] : null;
    setText(loadingTitleEl, game ? `Loading ${game.title}…` : "Loading cartridge…");
  }
  updateNativeGamepad();
}

function updateUrlGame(id) {
  try {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("game", id);
    else url.searchParams.delete("game");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // History may be unavailable in embedded contexts.
  }
}

// ---------------------------------------------------------------------------
// Wake lock
// ---------------------------------------------------------------------------

async function requestWakeLock() {
  try {
    if (typeof navigator === "undefined" || !navigator.wakeLock || typeof navigator.wakeLock.request !== "function") return;
    if (document.visibilityState !== "visible") return;
    if (view !== "game" || !currentGame || currentGame.ended) return;
    if (wakeLock) return;
    const sentinel = await navigator.wakeLock.request("screen");
    if (view !== "game" || !currentGame || currentGame.ended || document.visibilityState !== "visible") {
      try {
        await sentinel.release?.();
      } catch {
        // Ignore.
      }
      return;
    }
    wakeLock = sentinel;
    sentinel.addEventListener?.("release", () => {
      if (wakeLock === sentinel) wakeLock = null;
    });
  } catch {
    wakeLock = null;
  }
}

function releaseWakeLock() {
  const current = wakeLock;
  wakeLock = null;
  try {
    const result = current?.release?.();
    if (result && typeof result.catch === "function") result.catch(() => {});
  } catch {
    // Ignore.
  }
}

// ---------------------------------------------------------------------------
// Game lifecycle
// ---------------------------------------------------------------------------

function readCheckpointSafe(instance) {
  if (!instance || typeof instance.getCheckpoint !== "function") return null;
  try {
    const cp = instance.getCheckpoint();
    return cp && typeof cp === "object" && !Array.isArray(cp) ? cp : null;
  } catch (error) {
    console.warn("[arcade] getCheckpoint failed", error);
    return null;
  }
}

function persistCheckpoint() {
  if (!currentGame || !currentGame.instance) return null;
  const cp = readCheckpointSafe(currentGame.instance);
  if (!cp) return null;
  try {
    const encoded = JSON.stringify(cp);
    if (encoded.length > 8192) return null;
    if (currentGame.lastCheckpointJson !== encoded) {
      saveCampaignCheckpoint(currentGame.id, cp);
      currentGame.lastCheckpointJson = encoded;
    }
  } catch {
    return null;
  }
  return cp;
}

function clearPersistedCheckpoint(id) {
  if (!id) return;
  try {
    clearCampaignCheckpoint(id);
  } catch {
    // Storage is optional.
  }
}

function stopCurrentGame() {
  const game = currentGame;
  persistCheckpoint();
  currentGame = null;
  if (lobbyRegisteredCode) unregisterLobbyTableNow();
  if (replayHost) replayHost.clear();
  lastReplaySyncAt = 0;
  accumulator = 0;
  paused = false;
  arcadeInput.clear();
  clearTouchInputs();
  if (loadingOverlayEl) loadingOverlayEl.hidden = true;
  if (pauseOverlayEl) pauseOverlayEl.hidden = true;
  if (resultOverlayEl) resultOverlayEl.hidden = true;
  hideGameBar({ force: true });
  hideLaunchTip();
  if (game) {
    try {
      if (typeof game.instance?.destroy === "function") game.instance.destroy();
    } catch {
      // Optional cleanup hook.
    }
  }
  updateNativeGamepad();
}

function isEndedState(state) {
  return Boolean(state && (state.state === "won" || state.state === "over"));
}

function readGameStateSafe() {
  if (!currentGame || !currentGame.instance || typeof currentGame.instance.getState !== "function") return null;
  try {
    const st = currentGame.instance.getState();
    return st && typeof st === "object" ? st : {};
  } catch (error) {
    handleRuntimeError(error, "getState");
    return null;
  }
}

function handleRuntimeError(error, phase = "update") {
  if (!currentGame || currentGame.ended) {
    const now = performance.now();
    if (now - lastRenderErrorLogged > 2000) {
      lastRenderErrorLogged = now;
      console.warn(`[arcade] ${phase} error`, error);
    }
    return;
  }
  console.warn(`[arcade] ${currentGame.id} ${phase} error`, error);
  currentGame.error = error;
  currentGame.failed = true;
  const fallback = {
    ...(currentGame.lastState || {}),
    state: "over",
    score: currentGame.lastScore || currentGame.lastState?.score || 0,
    message: "Cartridge stopped unexpectedly. Retry or return to the library.",
  };
  finishGame(fallback);
}

function submitLeaderboardScore({ gameId, cycle, score, time }) {
  try {
    const base = resolveArcadeHttpBase();
    if (!base || typeof fetch !== "function") return;
    const tier = tierKeyForCycle(cycle);
    const cleanScore = Math.max(0, Math.floor(Number(score) || 0));
    const timeNumber = time === null || time === undefined ? NaN : Number(time);
    const payload = {
      name: loadPlayerName(),
      gameId,
      tier,
      cycle: normalizeCycle(cycle),
      score: Math.min(999999999, cleanScore),
      time: Number.isFinite(timeNumber) && timeNumber >= 0 ? timeNumber : null,
    };
    Promise.resolve(
      fetch(`${base}/api/leaderboard`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(payload),
      }),
    ).catch(() => {
      // Online leaderboard posting is best-effort/offline-safe.
    });
  } catch {
    // Offline or unavailable worker must never break local progress.
  }
}

function finishGame(state) {
  if (!currentGame || currentGame.ended) return;
  currentGame.ended = true;
  currentGame.finalState = { ...state };
  paused = false;
  accumulator = 0;
  suppressInputsUntilRelease();
  clearTouchInputs();
  syncArcadeInput();
  const score = Number.isFinite(Number(state.score)) ? Math.max(0, Math.floor(Number(state.score))) : 0;
  currentGame.lastScore = score;
  const result = library.setBestScore(currentGame.id, score);
  currentGame.best = result.best;
  currentGame.isNewBest = result.isNewBest;
  const cycleRaw =
    finiteNumberOrNull(state.cycle) ??
    finiteNumberOrNull(currentGame.lastState?.cycle) ??
    1;
  const cycle = normalizeCycle(cycleRaw);
  if (state.state === "won") {
    const wonTime = finiteNumberOrNull(state.time) ?? finiteNumberOrNull(currentGame.lastState?.time);
    try {
      let progress = loadProgress(currentGame.id);
      progress = recordTierClear(progress, cycle);
      progress = recordTierBest(progress, tierKeyForCycle(cycle), {
        score,
        time: wonTime,
      });
      saveProgress(currentGame.id, progress);
      currentGame.progress = progress;
      library.refreshProgress();
    } catch {
      // Progress persistence is best-effort.
    }
    submitLeaderboardScore({
      gameId: currentGame.id,
      cycle,
      score,
      time: wonTime,
    });
  }
  updateResultOverlay();
  updateOverlays();
  updateGameHud(state);
  setLoading(false);
  releaseWakeLock();
  scheduleLobbyTableSync({});
  playUiSound(state.state === "won" ? "won" : "over");
  const cp = readCheckpointSafe(currentGame.instance);
  if (cp) persistCheckpoint();
  else if (state.state === "won") clearPersistedCheckpoint(currentGame.id);
  try {
    saveLastRun({
      gameId: currentGame.id,
      seed: currentGame.seed,
      state: state.state || "over",
      score,
      message: state.message || "",
      at: Date.now(),
      inputLog: currentGame.inputLog.slice(-INPUT_LOG_LIMIT),
    });
  } catch {
    // Last-run logging is optional.
  }
}

function pauseGame() {
  if (view !== "game" || !currentGame || paused || currentGame.ended || currentGame.failed) return false;
  if (currentGamePhase() === "title") return false;
  paused = true;
  accumulator = 0;
  suppressInputsUntilRelease();
  clearTouchInputs();
  syncArcadeInput();
  syncSeat2Input();
  updateOverlays();
  playUiSound("pause");
  return true;
}

function resumeGame() {
  if (view !== "game" || !currentGame || !paused || currentGame.ended) return false;
  if (control.requireStart) return false;
  paused = false;
  accumulator = 0;
  lastFrameTime = performance.now();
  suppressInputsUntilRelease();
  clearTouchInputs();
  syncArcadeInput();
  syncSeat2Input();
  updateOverlays();
  playUiSound("resume");
  requestWakeLock();
  return true;
}

function startRunFromTitle() {
  if (
    view !== "game" ||
    !currentGame ||
    paused ||
    currentGame.ended ||
    currentGame.failed ||
    pairingOpen
  ) {
    return false;
  }
  const before = readGameStateSafe();
  if (!before || gameStateName(before) !== "title") return false;
  const instance = currentGame.instance;
  if (!instance || typeof instance.startRun !== "function") return false;
  try {
    instance.startRun();
  } catch (error) {
    handleRuntimeError(error, "startRun");
    return false;
  }
  replayRecordCommand("startRun", {});
  suppressInputsUntilRelease();
  clearTouchInputs();
  syncArcadeInput();
  const next = readGameStateSafe();
  if (next) {
    updateGameHud(next);
    persistCheckpoint();
    if (isEndedState(next)) finishGame(next);
  }
  updateOverlays();
  noteGameActivity();
  syncLobbyForLifecycle();
  return true;
}

function retryGame() {
  if (view !== "game" || !currentGame) return false;
  const id = currentGame.id;
  const previousSeed = currentGame.seed;
  const seed = freshSeed(previousSeed);
  const checkpoint = readCheckpointSafe(currentGame.instance) || loadCampaignCheckpoint(id);
  const progress = loadProgress(id);
  const resetOptions = { skipTitle: true, checkpoint, progress };
  try {
    if (typeof currentGame.instance.reset !== "function") throw new Error("Cartridge has no reset()");
    currentGame.instance.reset(seed, resetOptions);
  } catch (error) {
    console.warn(`[arcade] retry failed for ${id}`, error);
    showToast("Could not restart the cartridge", 2200);
    return false;
  }
  const retryReplayTick = Math.max(0, currentGame.tick || 0);
  currentGame.seed = seed;
  currentGame.progress = progress;
  currentGame.inputLog = [];
  currentGame.ended = false;
  currentGame.failed = false;
  currentGame.finalState = null;
  currentGame.lastState = null;
  currentGame.lastScore = 0;
  currentGame.best = undefined;
  currentGame.isNewBest = false;
  currentGame.error = null;
  currentGame.chromeState = null;
  currentGame.lastCheckpointJson = null;
  if (replayHost && replayHost.currentLog) {
    replayHost.recordCommand(
      "reset",
      { seed, options: resetOptions },
      retryReplayTick,
    );
  }
  paused = false;
  accumulator = 0;
  lastFrameTime = performance.now();
  suppressInputsUntilRelease();
  clearTouchInputs();
  syncArcadeInput();
  if (pauseOverlayEl) pauseOverlayEl.hidden = true;
  if (resultOverlayEl) resultOverlayEl.hidden = true;
  setLoading(false);
  setupGameChrome(id);
  const st = readGameStateSafe();
  if (st) {
    updateGameHud(st);
    if (isEndedState(st)) finishGame(st);
  }
  updateOverlays();
  if (currentGame && !currentGame.ended) showLaunchTip();
  else hideLaunchTip();
  sendGameProfile(id);
  syncRoomConfig();
  syncLobbyForLifecycle();
  updateRoomUi();
  playUiSound("launch");
  requestWakeLock();
  return true;
}

function goHome() {
  if (view !== "game") return false;
  launchToken += 1;
  stopCurrentGame();
  view = "library";
  paused = false;
  suppressInputsUntilRelease();
  syncArcadeInput();
  applyViewDom();
  updateOverlays();
  hideGameBar({ force: true });
  hideLaunchTip();
  releaseWakeLock();
  if (library) library.refreshProgress();
  sendGameProfile(LIBRARY_GAME_ID);
  if (mobilePad) mobilePad.setProfile(ARCADE_LIBRARY.controller, LIBRARY_GAME_ID);
  updateNativeGamepad();
  updateUrlGame(null);
  syncRoomConfig();
  updateLobbyPresence(false);
  scheduleLobbyTableSync({ force: true });
  updateRoomUi();
  return true;
}

async function launchGame(id, options = {}) {
  if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(ARCADE_GAMES, id)) {
    showToast("Unknown cartridge", 1800);
    return false;
  }
  const token = ++launchToken;
  setLoading(true, id);

  let mod = null;
  try {
    mod = await import(`./games/${id}.js`);
  } catch (error) {
    if (token !== launchToken) return false;
    console.warn(`[arcade] could not load cartridge ${id}`, error);
    setLoading(false);
    showToast(`Could not load ${ARCADE_GAMES[id].title}`, 2800);
    return false;
  }
  if (token !== launchToken) return false;
  if (!mod || typeof mod.createGame !== "function") {
    setLoading(false);
    console.warn(`[arcade] cartridge ${id} is missing createGame()`);
    showToast(`Cartridge ${ARCADE_GAMES[id].title} is not ready`, 2400);
    return false;
  }

  const seed = pickLaunchSeed(options.seed);
  const checkpoint = loadCampaignCheckpoint(id);
  const progress = loadProgress(id);
  let instance = null;
  try {
    instance = mod.createGame({ seed, checkpoint, progress });
  } catch (error) {
    setLoading(false);
    console.warn(`[arcade] cartridge ${id} failed to start`, error);
    showToast(`${ARCADE_GAMES[id].title} could not start`, 2400);
    return false;
  }
  if (
    !instance ||
    typeof instance.update !== "function" ||
    typeof instance.render !== "function" ||
    typeof instance.getState !== "function" ||
    typeof instance.reset !== "function"
  ) {
    setLoading(false);
    console.warn(`[arcade] cartridge ${id} has an invalid interface`);
    showToast(`${ARCADE_GAMES[id].title} cartridge is invalid`, 2400);
    return false;
  }

  // Switch away from any previous game only once the new cartridge is ready.
  if (currentGame) stopCurrentGame();
  currentGame = {
    id,
    mod,
    instance,
    seed,
    progress,
    inputLog: [],
    tick: 0,
    ended: false,
    failed: false,
    finalState: null,
    lastState: null,
    lastScore: 0,
    best: undefined,
    isNewBest: false,
    error: null,
    chromeState: null,
    renderHz: Number(ARCADE_GAMES[id]?.presentation?.renderHz) || 0,
    lastRenderAt: 0,
    lastSavedLevel: null,
    lastSavedPhase: null,
    lastCheckpointJson: null,
  };
  view = "game";
  paused = false;
  accumulator = 0;
  lastFrameTime = performance.now();
  suppressInputsUntilRelease();
  clearTouchInputs();
  syncArcadeInput();
  applyViewDom();
  resizeCanvasBacking();
  setupGameChrome(id);
  setLoading(false);
  if (pauseOverlayEl) pauseOverlayEl.hidden = true;
  if (resultOverlayEl) resultOverlayEl.hidden = true;
  library.addRecent(id);
  library.refreshProgress();
  if (ctx) ctx.imageSmoothingEnabled = false;
  const initialState = readGameStateSafe();
  if (initialState) {
    updateGameHud(initialState);
    if (isEndedState(initialState)) finishGame(initialState);
  }
  updateOverlays();
  hideLaunchTip({ instant: true });
  sendGameProfile(id);
  syncRoomConfig();
  startReplaySession({
    gameId: id,
    seed,
    progress,
    checkpoint,
    playerCount: supportsTwoPlayer(id) && seat2IsConnected() ? 2 : 1,
  });
  updateLobbyPresence(false);
  scheduleLobbyTableSync({ force: true });
  updateRoomUi();
  updateUrlGame(id);
  playUiSound("launch");
  requestWakeLock();
  return true;
}

// ---------------------------------------------------------------------------
// Input routing
// ---------------------------------------------------------------------------

function handleEdges(edge, source = "remote") {
  if (!edge || pairingOpen) return;

  // Reconnect / disconnect gate: only START unlocks; A must never bypass.
  if (control.requireStart) {
    if (edge & START) {
      control.requireStart = false;
      if (view === "game" && currentGame) {
        if (currentGamePhase() === "title") {
          startRunFromTitle();
        } else if (paused && !currentGame.ended) {
          resumeGame();
        } else if (currentGame.ended) {
          retryGame();
        }
      }
      updateOverlays();
    }
    return;
  }

  if (view === "library") {
    if (library?.isLeaderboardOpen?.()) {
      if (edge & (B | START)) library.closeLeaderboard();
      return;
    }
    if (edge & LEFT) library.moveSelection(-1, 0);
    if (edge & RIGHT) library.moveSelection(1, 0);
    if (edge & UP) library.moveSelection(0, -1);
    if (edge & DOWN) library.moveSelection(0, 1);
    if (edge & A) library.launchSelected();
    if (edge & B) library.backToAll();
    if (edge & X) library.toggleFavorite();
    if (edge & (Y | START)) library.cycleView();
    return;
  }

  if (view === "game" && currentGame) {
    if (currentGame.ended) {
      if (edge & (A | START)) retryGame();
      else if (edge & B) goHome();
      return;
    }
    if (paused) {
      if (edge & START) resumeGame();
      else if (edge & B) goHome();
      // A, X, Y and directions are ignored while paused.
      return;
    }
    if (currentGamePhase() === "title") {
      // Title screen: A or START confirms the run; START never pauses here.
      if (edge & (A | START)) startRunFromTitle();
      return;
    }
    if (edge & START) pauseGame();
    // Other buttons flow into the cartridge through the fixed-step InputFrame.
  }
}

function triggerHome(source = "remote") {
  if (pairingOpen) return false;
  if (view === "game") return goHome();
  if (library) {
    if (library.isLeaderboardOpen?.()) library.closeLeaderboard();
    library.homeTop();
    playUiSound("view");
  }
  return true;
}

function handleEscapeKey() {
  if (pairingOpen || control.requireStart) return;
  if (view === "library" && library?.isLeaderboardOpen?.()) {
    library.closeLeaderboard();
    return;
  }
  if (view !== "game" || !currentGame || currentGame.ended) return;
  if (currentGamePhase() === "title") {
    goHome();
    return;
  }
  if (paused) resumeGame();
  else pauseGame();
}

function resolveEventCode(event) {
  const code = typeof event.code === "string" ? event.code : "";
  if (code === "Space") return "Space";
  if (code && (KEY_TO_BIT[code] || SPECIAL_KEY_CODES.has(code))) return code;
  const key = typeof event.key === "string" ? event.key : "";
  if (key === "Escape") return "Escape";
  if (key === "Backspace") return "Backspace";
  if (key === "Enter") return "Enter";
  if (key === " ") return "Space";
  if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") return key;
  if (key.length === 1) {
    const lower = key.toLowerCase();
    if (lower === "a") return "KeyA";
    if (lower === "b") return "KeyB";
    if (lower === "x") return "KeyX";
    if (lower === "y") return "KeyY";
    if (lower === "h") return "KeyH";
  }
  return "";
}

function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  const tag = String(target.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return false;
}

function isInteractiveTarget(target) {
  if (!(target instanceof Element)) return false;
  const interactive = target.closest("button, a, input, select, textarea, [contenteditable='true']");
  return Boolean(interactive);
}

function pressLocalBit(code) {
  if (localDown.has(code)) return;
  const wasSuppressed = localSuppressedUntilRelease;
  const previous = rawLocalMask();
  localDown.add(code);
  const next = rawLocalMask();
  if (!wasSuppressed && !pairingOpen) {
    const edge = next & ~previous;
    if (edge) handleEdges(edge, "local");
  }
  syncArcadeInput();
}

function releaseLocalBit(code) {
  if (!localDown.has(code)) return;
  localDown.delete(code);
  if (localDown.size === 0) localSuppressedUntilRelease = false;
  syncArcadeInput();
}

// Route keyboard A/B/START directly while a modal overlay (title, pause,
// result) is active. Going through the held-mask edge detector here would let
// suppression from a still-held movement/pause key swallow fresh key presses.
function handleModalKey(code, event) {
  if (pairingOpen || view !== "game" || !currentGame) return false;
  const bit = KEY_TO_BIT[code];
  if (!bit) return false;
  const isA = bit === A;
  const isB = bit === B;
  const isStart = bit === START;
  if (!isA && !isB && !isStart) return false;

  if (control.requireStart) {
    // Reconnect gate: only START clears it, matching handleEdges().
    if (!isStart) return false;
    event.preventDefault();
    if (event.repeat) return true;
    control.requireStart = false;
    if (currentGame.ended) retryGame();
    else if (paused) resumeGame();
    else if (currentGamePhase() === "title") startRunFromTitle();
    updateOverlays();
    return true;
  }

  if (currentGame.ended) {
    if (isA || isStart) {
      event.preventDefault();
      if (!event.repeat) retryGame();
      return true;
    }
    if (isB) {
      event.preventDefault();
      if (!event.repeat) goHome();
      return true;
    }
    return false;
  }

  if (paused) {
    if (isStart) {
      event.preventDefault();
      if (!event.repeat) resumeGame();
      return true;
    }
    if (isB) {
      event.preventDefault();
      if (!event.repeat) goHome();
      return true;
    }
    return false;
  }

  if (currentGamePhase() === "title") {
    if (isA || isStart) {
      event.preventDefault();
      if (!event.repeat) startRunFromTitle();
      return true;
    }
    if (isB) {
      event.preventDefault();
      if (!event.repeat) goHome();
      return true;
    }
    return false;
  }

  return false;
}

function onKeyDown(event) {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const code = resolveEventCode(event);
  if (!code) return;
  if (isTypingTarget(event.target)) return;
  unlockAudioOnce();

  const activeGameplay =
    view === "game" &&
    currentGame &&
    !paused &&
    !currentGame.ended &&
    !currentGame.failed &&
    currentGamePhase() !== "title";

  if (
    isInteractiveTarget(event.target) &&
    (code === "Enter" || event.key === " ") &&
    !activeGameplay
  ) {
    // Let native button/link activation work while keyboard focus is on a control
    // in menus and overlays. During active gameplay Space/A always reach the game.
    return;
  }
  if (activeGameplay && event.target instanceof HTMLElement) {
    event.target.blur?.();
  }

  if (pairingOpen) return;

  if (
    view === "library" &&
    !control.requireStart &&
    !library?.isLeaderboardOpen?.() &&
    (code === "Enter" || code === "NumpadEnter" || event.key === "Enter")
  ) {
    event.preventDefault();
    if (!event.repeat) library?.launchSelected();
    return;
  }

  if (code === "Escape" || code === "Backspace" || code === "KeyH") {
    event.preventDefault();
    if (event.repeat) return;
    if (code === "Escape") handleEscapeKey();
    else triggerHome("local");
    return;
  }

  if (handleModalKey(code, event)) return;

  const bit = KEY_TO_BIT[code];
  if (!bit) return;
  event.preventDefault();
  if (event.repeat) return;
  pressLocalBit(code);
}

function onKeyUp(event) {
  const code = resolveEventCode(event);
  if (!code) return;
  if (KEY_TO_BIT[code] || code === "Escape") {
    // Prevent Backspace fallback navigation; keyup itself is harmless.
    if (code === "Backspace") event.preventDefault();
  }
  if (localDown.has(code)) {
    releaseLocalBit(code);
  }
}

// ---------------------------------------------------------------------------
// Display adapter (shared session -> console shell)
// ---------------------------------------------------------------------------

function markerLost({ silent = false, now = performance.now() } = {}) {
  control.active = false;
  control.silent = Boolean(silent);
  control.requireStart = true;
  control.lastActivity = now;
  remoteHeld = 0;
  remoteSuppressedUntilRelease = remoteButtons !== 0;
  remote2Held = 0;
  remote2SuppressedUntilRelease = remote2Buttons !== 0;
  localSuppressedUntilRelease = localDown.size > 0;
  touchRawMask = 0;
  touchSuppressedUntilRelease = false;
  mobilePad?.clear?.();
  latchedMask = 0;
  arcadeInput.clear();
  arcadeInput2.clear();
  if (
    view === "game" &&
    currentGame &&
    !currentGame.ended &&
    !currentGame.failed &&
    currentGamePhase() !== "title"
  ) {
    if (!paused) {
      paused = true;
      accumulator = 0;
      playUiSound("pause");
    }
  }
  updateOverlays();
}

function handleControllerLinkEvent(seat, state, metrics = {}) {
  if (seat !== 1 && seat !== 2) return;
  const prev = p2pControllerState[seat] || { open: false, state: "idle" };
  let open;
  if (metrics && typeof metrics.open === "boolean") open = metrics.open;
  else if (state === "open") open = true;
  else if (state === "closed" || state === "unavailable") open = false;
  else if (metrics && typeof metrics.state === "string") {
    open = metrics.state === "open" || metrics.state === "connected";
  } else open = Boolean(prev.open);
  p2pControllerState[seat] = {
    ...prev,
    open,
    state: state || prev.state || "state",
    rttMs: Number.isFinite(metrics?.rttMs) ? metrics.rttMs : prev.rttMs,
    health: metrics?.health || prev.health || "ok",
    bufferedAmount: Number.isFinite(metrics?.bufferedAmount) ? metrics.bufferedAmount : prev.bufferedAmount,
  };
  const now = performance.now();
  if (open) {
    if (seat === 1) {
      if (!control.active) {
        control.active = true;
        control.silent = false;
      }
      control.lastActivity = now;
      if (control.silent) {
        control.silent = false;
        updateOverlays();
      }
    } else {
      control2.active = true;
      control2.silent = false;
      control2.lastActivity = now;
      ensureReplayPlayerCountForSeat2();
    }
  } else if (state === "closed" || state === "unavailable") {
    if (seat === 2) {
      // Clear stuck P2 held state; if fallback Worker input arrives it
      // re-activates normally, otherwise silence clears the seat.
      resetSeat2PhysicalInput();
      syncSeat2Input();
    }
  }
  updateRoomUi();
  scheduleLobbyTableSync({});
}

function initMultiplayer() {
  replayHost = createReplayHost({
    onBatch: (bytes) => {
      if (p2pHost) p2pHost.broadcastBinary(bytes);
    },
    onControl: (message) => {
      if (p2pHost) p2pHost.broadcastJSON(message);
    },
  });
  p2pHost = createP2PHost({
    selfId: "display",
    sendSignal: (to, data) => {
      try {
        const connection = getDisplayConnection();
        return connection?.send?.({ type: "signal", to, data }) === true;
      } catch {
        return false;
      }
    },
    getLateJoinPayload: () => replayHost?.buildLateJoinPayload() || null,
    onControllerInput: (seat, seq, buttons, kind) => {
      const now = performance.now();
      if (kind === "home") {
        triggerHome("remote");
        return;
      }
      adapter.handleInput(seq, buttons, now, seat);
    },
    onControllerLink: (seat, state, metrics) => {
      handleControllerLinkEvent(seat, state, metrics);
    },
  });
  roomHost = createRoomHost({
    onEnsureSession: () => ensureHostSession(),
    onListChange: (checked) => setLobbyListing(checked),
  });
}

const adapter = {
  getRemoteState() {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    const touchHeld = effectiveTouchHeld();
    return {
      generation: control.generation,
      lastSeq: control.lastSeq,
      active: control.active,
      connected: control.active && !control.silent,
      silent: control.silent,
      requireStart: control.requireStart,
      held: (remoteHeld | touchHeld) & BUTTON_MASK,
      remoteHeld,
      latched: latchedMask,
      localHeld: (effectiveLocalHeld() | touchHeld) & BUTTON_MASK,
      touchHeld,
      touchRawHeld: touchRawMask,
      lastActivity: control.lastActivity,
      lastActivityAgeMs: Math.max(0, now - control.lastActivity),
      pairingOpen,
    };
  },

  getSeat2State() {
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    return {
      generation: control2.generation,
      lastSeq: control2.lastSeq,
      active: control2.active,
      connected: seat2IsConnected(now),
      silent: control2.silent,
      held: remote2Held & BUTTON_MASK,
      remoteHeld: remote2Held & BUTTON_MASK,
      linkOpen: p2pLinkOpen(2),
      lastActivity: control2.lastActivity,
      lastActivityAgeMs: Math.max(0, now - control2.lastActivity),
      supportsTwoPlayer: Boolean(currentGame && supportsTwoPlayer(currentGame.id)),
    };
  },

  controllerConnected(now = performance.now()) {
    control.generation += 1;
    control.lastSeq = -1;
    control.active = true;
    control.silent = false;
    control.requireStart = false;
    control.lastActivity = now;
    remoteButtons = 0;
    remoteHeld = 0;
    remoteSuppressedUntilRelease = false;
    localSuppressedUntilRelease = localDown.size > 0;
    touchRawMask = 0;
    touchSuppressedUntilRelease = false;
    mobilePad?.clear?.();
    latchedMask = 0;
    arcadeInput.clear();
    syncSeat2Input();
    updateOverlays();
    sendGameProfile(currentProfileId());
    return true;
  },

  controllerReconnected(now = performance.now()) {
    control.generation += 1;
    control.lastSeq = -1;
    control.active = true;
    control.silent = false;
    control.requireStart = true;
    control.lastActivity = now;
    remoteButtons = 0;
    remoteHeld = 0;
    remoteSuppressedUntilRelease = false;
    localSuppressedUntilRelease = localDown.size > 0;
    touchRawMask = 0;
    touchSuppressedUntilRelease = false;
    mobilePad?.clear?.();
    latchedMask = 0;
    arcadeInput.clear();
    if (
      view === "game" &&
      currentGame &&
      !currentGame.ended &&
      !currentGame.failed &&
      currentGamePhase() !== "title"
    ) {
      if (!paused) {
        paused = true;
        accumulator = 0;
        playUiSound("pause");
      }
    }
    updateOverlays();
    sendGameProfile(currentProfileId());
    return true;
  },

  controllerDisconnected(now = performance.now()) {
    const wasActive = control.active || control.silent;
    remoteButtons = 0;
    markerLost({ silent: false, now });
    remoteSuppressedUntilRelease = false;
    return wasActive;
  },

  controller2Connected(now = performance.now()) {
    control2.generation += 1;
    control2.lastSeq = -1;
    control2.active = true;
    control2.silent = false;
    control2.lastActivity = now;
    remote2Buttons = 0;
    remote2Held = 0;
    remote2SuppressedUntilRelease = false;
    arcadeInput2.clear();
    ensureReplayPlayerCountForSeat2();
    syncSeat2Input();
    updateRoomUi();
    scheduleLobbyTableSync({});
    return true;
  },

  controller2Disconnected(now = performance.now()) {
    const wasActive = control2.active || control2.silent;
    control2.active = false;
    control2.silent = false;
    control2.lastActivity = now;
    resetSeat2PhysicalInput();
    syncSeat2Input();
    updateRoomUi();
    scheduleLobbyTableSync({});
    return wasActive;
  },

  handleInput(seq, buttons, now = performance.now(), seat = 1) {
    if (seat === 2) return handleSeat2Input(seq, buttons, now);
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
    const previous = remoteButtons;
    const edge = next & ~previous;
    remoteButtons = next;
    // Neutral input heartbeats repeat the same zero mask every ~100ms. Only
    // actual button-state changes press/release should wake the overlay bar.
    if (next !== previous) noteGameActivity();

    if (pairingOpen) {
      remoteHeld = 0;
      remoteSuppressedUntilRelease = next !== 0;
      latchedMask = 0;
      arcadeInput.clear();
      return true;
    }

    applyRemoteHeldMask(next);
    if (edge) {
      latchedMask |= edge;
      handleEdges(edge, "remote");
    }
    syncArcadeInput();
    return true;
  },

  noteActivity(now = performance.now()) {
    if (!control.active && !control.silent) return false;
    if (control.silent) {
      control.silent = false;
      control.active = true;
      updateOverlays();
    }
    control.lastActivity = now;
    return true;
  },

  noteSeat2Activity(now = performance.now()) {
    const changed = noteSeat2ControlActivity(now);
    if (changed) syncSeat2Input();
    return changed;
  },

  checkSilence(now = performance.now()) {
    let p1Lost = false;
    if (control.active && !control.silent) {
      if (p2pLinkOpen(1)) {
        // An open controller P2P link (and its pings/metrics) keeps P1 live
        // even when no Worker input frames are arriving.
        control.lastActivity = now;
      } else if (now - control.lastActivity > DISCONNECT_TIMEOUT_MS) {
        markerLost({ silent: true, now });
        p1Lost = true;
      }
    }
    if (control2.active && !control2.silent) {
      if (p2pLinkOpen(2)) {
        control2.lastActivity = now;
      } else if (now - control2.lastActivity > DISCONNECT_TIMEOUT_MS) {
        control2.active = false;
        control2.silent = true;
        resetSeat2PhysicalInput();
        syncSeat2Input();
        updateRoomUi();
        scheduleLobbyTableSync({});
      }
    }
    return p1Lost;
  },

  afterFrame() {
    latchedMask = 0;
  },

  onHome(seat = 1) {
    triggerHome(seat === 2 ? "remote" : "remote");
  },

  onRoom(room) {
    lastRoomState = room || null;
    if (p2pHost) p2pHost.updateRoomFrame(room || null);
    updateRoomUi();
    scheduleLobbyTableSync({});
  },

  onConnectionStateChange(snapshot) {
    const code = snapshot && typeof snapshot.code === "string" ? snapshot.code : "";
    if (code !== lastConnectionCode) {
      const previous = lastConnectionCode;
      lastConnectionCode = code;
      if (previous && lobbyRegisteredCode && lobbyRegisteredCode === previous) {
        unregisterLobbyTableNow(previous);
      } else if (lobbyRegisteredCode && lobbyRegisteredCode !== code) {
        unregisterLobbyTableNow(lobbyRegisteredCode);
      }
    }
    updateLobbyPresence(false);
    scheduleLobbyTableSync({});
    updateRoomUi();
  },

  onSignal(from, data) {
    if (p2pHost) p2pHost.handleSignal(from, data);
  },

  onConnectionReady(connection) {
    // Push any already-pending room config; connection buffers until open.
    try {
      connection?.setRoomConfig?.(currentRoomConfig());
    } catch {
      // Ignore configuration errors before a socket exists.
    }
    const snap = connection?.getSnapshot?.() || null;
    lastConnectionCode = snap && typeof snap.code === "string" ? snap.code : "";
    updateLobbyPresence(false);
    scheduleLobbyTableSync({});
    updateRoomUi();
  },

  onPairingOpenChange(open) {
    pairingOpen = Boolean(open);
    if (pairingOpen) {
      remoteHeld = 0;
      remoteSuppressedUntilRelease = remoteButtons !== 0;
      remote2Held = 0;
      remote2SuppressedUntilRelease = remote2Buttons !== 0;
      arcadeInput2.clear();
      localSuppressedUntilRelease = localDown.size > 0;
      touchRawMask = 0;
      touchSuppressedUntilRelease = false;
      mobilePad?.clear?.();
      latchedMask = 0;
      arcadeInput.clear();
      if (
        view === "game" &&
        currentGame &&
        !currentGame.ended &&
        !currentGame.failed &&
        currentGamePhase() !== "title" &&
        !paused
      ) {
        paused = true;
        accumulator = 0;
      }
    } else {
      remoteHeld = 0;
      remoteSuppressedUntilRelease = remoteButtons !== 0;
      remote2Held = 0;
      remote2SuppressedUntilRelease = remote2Buttons !== 0;
      localSuppressedUntilRelease = localDown.size > 0;
      touchRawMask = 0;
      touchSuppressedUntilRelease = false;
      mobilePad?.clear?.();
      latchedMask = 0;
      arcadeInput.clear();
      arcadeInput2.clear();
    }
    syncArcadeInput();
    syncSeat2Input();
    updateOverlays();
  },

  getGameSnapshot() {
    if (view !== "game" || !currentGame) {
      return {
        view: "library",
        gameId: null,
        ldlId: null,
        title: null,
        state: null,
        score: 0,
        best: 0,
        lives: null,
        time: null,
        level: null,
        levels: null,
        world: null,
        stage: null,
        cycle: null,
        worldName: "",
        stageName: "",
        tier: null,
        tierKey: null,
        tierLabel: null,
        progress: null,
        phase: null,
        label: "",
        message: "",
        paused: false,
        requireStart: control.requireStart,
        seed: null,
        ended: false,
        error: null,
      };
    }
    const game = ARCADE_GAMES[currentGame.id];
    let st = null;
    if (!currentGame.failed) {
      try {
        st = currentGame.instance.getState();
      } catch {
        st = currentGame.finalState || currentGame.lastState || null;
      }
    } else {
      st = currentGame.finalState || currentGame.lastState || null;
    }
    st = st && typeof st === "object" ? st : {};
    const score = Number.isFinite(Number(st.score)) ? Math.max(0, Math.floor(Number(st.score))) : currentGame.lastScore || 0;
    const best = Math.max(library ? library.getBest(currentGame.id) : 0, currentGame.best ?? 0, currentGame.ended ? score : 0);
    const cycleRaw = finiteNumberOrNull(st.cycle);
    const cycle = cycleRaw !== null ? normalizeCycle(cycleRaw) : null;
    const tierKey = cycle !== null ? tierKeyForCycle(cycle) : null;
    const progress = currentGame.progress || loadProgress(currentGame.id);
    return {
      view: "game",
      gameId: currentGame.id,
      ldlId: game?.ldlId ?? null,
      title: game?.title ?? null,
      state: st.state ?? null,
      phase: st.state ?? null,
      score,
      best,
      lives: st.lives ?? null,
      time: st.time ?? null,
      level: finiteNumberOrNull(st.level),
      levels: finiteNumberOrNull(st.levels),
      world: finiteNumberOrNull(st.world),
      stage: finiteNumberOrNull(st.stage),
      cycle,
      tier: tierKey,
      tierKey,
      tierLabel: cycle !== null ? tierLabelForCycle(cycle) : null,
      progress: {
        ...progress,
        unlocked: unlockedTierKeys(progress),
      },
      worldName: st.worldName ?? "",
      stageName: st.stageName ?? "",
      label: st.label ?? "",
      message: st.message ?? "",
      paused,
      requireStart: control.requireStart,
      seed: currentGame.seed,
      ended: currentGame.ended,
      error: currentGame.error ? String(currentGame.error?.message || currentGame.error) : null,
    };
  },
};

// ---------------------------------------------------------------------------
// QA / test hook
// ---------------------------------------------------------------------------

function buildRoomSummary() {
  let snap = null;
  try {
    snap = getDisplayConnection()?.getSnapshot?.() || null;
  } catch {
    snap = null;
  }
  const room = lastRoomState || snap?.room || null;
  const participants = room && Array.isArray(room.participants) ? room.participants : [];
  const spectators = participants.filter((p) => p.role === "spectator");
  return {
    code: snap?.code || "",
    phase: snap?.phase || "idle",
    gameId: currentProfileId(),
    config: currentRoomConfig(),
    participants: participants.map((p) => ({ id: p.id, role: p.role, seat: p.seat ?? null })),
    participantCount: participants.length,
    spectatorCount: spectators.length,
    spectatorIds: spectators.map((p) => p.id),
    maxParticipants: room?.maxParticipants || 14,
    maxControllers: room?.maxControllers || currentRoomConfig().maxControllers,
    seat2Connected: Boolean(snap?.seat2Connected),
    listed: isLobbyTableListed(),
    listInLobby: lobbyListingEnabled,
    lobbyConnected: isLobbyConnected(),
    p2p: p2pHost?.getSnapshot?.() || null,
    invites: roomHost?.getInvites?.() || { code: "", watchUrl: "", p2Url: "" },
  };
}

function buildPublicState() {
  const lib = library ? library.getState() : null;
  const gameSnap = adapter.getGameSnapshot();
  let connection = null;
  try {
    connection = getDisplayConnection()?.getSnapshot?.() || null;
  } catch {
    connection = null;
  }
  return {
    view,
    libraryView: lib?.view || "all",
    selectedIndex: lib ? lib.selectedIndex : -1,
    selectedGameId: lib ? lib.selectedGameId : null,
    selectedId: lib ? lib.selectedId : null,
    favorites: lib ? [...lib.favorites] : [],
    recent: lib ? [...lib.recent] : [],
    bestScores: lib ? { ...lib.bestScores } : {},
    currentGameId: view === "game" && currentGame ? currentGame.id : null,
    gameId: view === "game" && currentGame ? currentGame.id : null,
    game: gameSnap,
    gameState: gameSnap.state,
    state: gameSnap.state,
    phase: gameSnap.phase,
    score: gameSnap.score,
    best: gameSnap.best,
    lives: gameSnap.lives,
    time: gameSnap.time,
    level: gameSnap.level,
    levels: gameSnap.levels,
    world: gameSnap.world,
    stage: gameSnap.stage,
    cycle: gameSnap.cycle,
    worldName: gameSnap.worldName,
    stageName: gameSnap.stageName,
    tier: gameSnap.tier,
    tierKey: gameSnap.tierKey,
    tierLabel: gameSnap.tierLabel,
    progress: gameSnap.progress,
    starsByGame: lib?.starsByGame || {},
    ascendByGame: lib?.ascendByGame || {},
    totalStars: lib?.totalStars || 0,
    maxStars: lib?.maxStars || 60,
    playerName: lib?.playerName || loadPlayerName(),
    leaderboardOpen: Boolean(lib?.leaderboardOpen),
    label: gameSnap.label,
    paused,
    requireStart: control.requireStart,
    pairingOpen: Boolean(pairingOpen || isPairingOverlayOpen()),
    silent: control.silent,
    connection,
    library: lib,
    remote: adapter.getRemoteState(),
    p2: adapter.getSeat2State(),
    room: buildRoomSummary(),
    lobby: buildLobbyCompact(),
    replay: replayHost?.summary?.() || null,
    touchMode: Boolean(touchMode),
    touchHeld: effectiveTouchHeld(),
    inputHeld: (remoteHeld | effectiveLocalHeld() | effectiveTouchHeld()) & BUTTON_MASK,
    nativeGamepad: mobilePad
      ? mobilePad.getState()
      : {
          enabled: false,
          visible: false,
          buttons: [],
          pressed: [],
          pressedMask: 0,
          held: 0,
          labels: {},
          layout: "none",
          profileId: null,
        },
  };
}

function exposeArcadeTestHook() {
  window.__ARCADE_TEST__ = {
    getState: () => buildPublicState(),
    getSnapshot: () => buildPublicState(),
    snapshot: () => buildPublicState(),
    launchGame: (id, options) => launchGame(id, options || {}),
    home: () => triggerHome("test"),
    selectGame: (id) => {
      if (typeof id !== "string" || !Object.prototype.hasOwnProperty.call(ARCADE_GAMES, id)) return false;
      if (!library) return false;
      let ok = library.selectId(id, { silent: true });
      if (!ok) {
        library.setView("all", { silent: true });
        ok = library.selectId(id, { silent: true });
      }
      return ok;
    },
    setLibraryView: (nextView) => {
      if (!library) return null;
      const normalized = LIBRARY_VIEW_ALIASES[String(nextView || "").toLowerCase()] || String(nextView || "").toLowerCase();
      if (!LIBRARY_VIEWS.includes(normalized)) return library.getState().view;
      library.setView(normalized, { silent: true });
      return library.getState().view;
    },
    toggleFavorite: (id) => {
      if (!library) return false;
      return library.toggleFavorite(id || library.getSelectedId());
    },
    // Extra helpers useful for QA/debugging.
    pause: () => pauseGame(),
    resume: () => resumeGame(),
    startRun: () => startRunFromTitle(),
    retry: () => retryGame(),
    openPairing: () => openPairingOverlay(),
    getRemoteState: () => adapter.getRemoteState(),
    getGame: () => adapter.getGameSnapshot(),
    getConnection: () => getDisplayConnection()?.getSnapshot?.() || null,
    getRoom: () => buildRoomSummary(),
    getLobby: () => buildLobbySummary(),
    host: () => ensureHostSession(),
    setListInLobby: (enabled) => setLobbyListing(enabled),
    getReplay: () => replayHost?.summary?.() || null,
    getP2P: () => p2pHost?.getSnapshot?.() || null,
    getSpectatorTree: () => p2pHost?.snapshotTopology?.() || null,
    getP2State: () => adapter.getSeat2State(),
    getP2: () => adapter.getSeat2State(),
    simulateP2Input: (seq, buttons) => adapter.handleInput(seq, buttons, performance.now(), 2),
    openRoom: () => {
      if (roomHost) roomHost.setOpen(true);
      return Boolean(roomHost?.isOpen?.());
    },
    closeRoom: () => {
      if (roomHost) roomHost.setOpen(false);
      return Boolean(roomHost?.isOpen?.());
    },
    getProgress: (gameId) => loadProgress(gameId),
    openLeaderboard: () => (library ? library.openLeaderboard() : false),
    closeLeaderboard: () => (library ? library.closeLeaderboard() : false),
    refreshLeaderboard: () => (library ? library.refreshLeaderboard() : null),
    getPlayerName: () => loadPlayerName(),
    setPlayerName: (name) => savePlayerName(name),
  };
}

// ---------------------------------------------------------------------------
// Frame loop
// ---------------------------------------------------------------------------

function frameLoop(now) {
  requestAnimationFrame(frameLoop);
  const t = typeof now === "number" && Number.isFinite(now) ? now : performance.now();
  const previous = lastFrameTime || t;
  const elapsed = Math.min(0.25, Math.max(0, (t - previous) / 1000));
  lastFrameTime = t;
  // Shared silence check + HUD refresh each animation frame.
  displaySessionTick();
  updateConnectionChrome();
  if (view === "game" && currentGame) {
    if (!paused && !currentGame.ended && !currentGame.failed) {
      accumulator += elapsed;
      let steps = 0;
      let st = readGameStateSafe();
      if (currentGame && !currentGame.failed && !currentGame.ended && st && isEndedState(st)) {
        finishGame(st);
      } else if (currentGame && !currentGame.failed && !currentGame.ended) {
        while (
          accumulator >= FIXED_DT &&
          steps < MAX_CATCHUP_STEPS &&
          currentGame &&
          !paused &&
          !currentGame.ended &&
          !currentGame.failed &&
          !pairingOpen
        ) {
          syncSeat2Input();
          const tick = Math.max(0, currentGame.tick || 0);
          currentGame.tick = tick + 1;
          const p1Frame = arcadeInput.snapshot();
          let p2Frame = null;
          if (supportsTwoPlayer(currentGame.id) && seat2IsConnected()) {
            p2Frame = arcadeInput2.snapshot();
          } else {
            arcadeInput2.clear();
          }
          const inputFrame = p2Frame
            ? Object.freeze({
                held: p1Frame.held,
                pressed: p1Frame.pressed,
                released: p1Frame.released,
                active: p1Frame.active,
                down: p1Frame.down,
                hit: p1Frame.hit,
                axisX: p1Frame.axisX,
                axisY: p1Frame.axisY,
                p2: p2Frame,
              })
            : p1Frame;
          if (
            (p1Frame.held | p1Frame.pressed | p1Frame.released) !== 0 &&
            currentGame.inputLog.length < INPUT_LOG_LIMIT
          ) {
            currentGame.inputLog.push({
              tick,
              held: p1Frame.held,
              pressed: p1Frame.pressed,
              released: p1Frame.released,
            });
          }
          if (
            p2Frame &&
            (p2Frame.held | p2Frame.pressed | p2Frame.released) !== 0 &&
            currentGame.inputLog.length < INPUT_LOG_LIMIT
          ) {
            currentGame.inputLog.push({
              tick,
              player: 2,
              held: p2Frame.held,
              pressed: p2Frame.pressed,
              released: p2Frame.released,
            });
          }
          if (replayHost && replayHost.currentLog) {
            replayHost.recordInputs(tick, p1Frame, p2Frame);
          }
          try {
            currentGame.instance.update(inputFrame, FIXED_DT);
          } catch (error) {
            handleRuntimeError(error, "update");
            break;
          }
          accumulator -= FIXED_DT;
          steps += 1;
          if (!currentGame || currentGame.ended || currentGame.failed) break;
          st = readGameStateSafe();
          if (!currentGame || currentGame.ended || currentGame.failed) break;
          if (st) {
            updateGameHud(st);
            const stageKey = `${st.state || ""}:${st.cycle ?? ""}:${st.world ?? ""}:${st.stage ?? ""}:${st.level ?? ""}`;
            if (stageKey !== currentGame.lastSavedLevel) {
              currentGame.lastSavedLevel = stageKey;
              persistCheckpoint();
            }
            if (isEndedState(st)) {
              finishGame(st);
              break;
            }
          }
        }
        // Cap catch-up: discard excess backlog after MAX_CATCHUP_STEPS.
        if (accumulator >= FIXED_DT) accumulator = 0;
      }
    } else {
      accumulator = 0;
    }
    if (currentGame && !currentGame.failed) {
      const renderHz = Number(currentGame.renderHz) || 0;
      const renderInterval = renderHz > 0 ? 1000 / renderHz : 0;
      const shouldRender =
        !renderInterval ||
        !currentGame.lastRenderAt ||
        t - currentGame.lastRenderAt >= renderInterval - 1;
      if (shouldRender) {
        const alpha = Math.max(0, Math.min(1, accumulator / FIXED_DT));
        try {
          if (ctx) {
            ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
            ctx.imageSmoothingEnabled = false;
          }
          currentGame.instance.render(ctx, alpha);
          currentGame.lastRenderAt = t;
        } catch (error) {
          handleRuntimeError(error, "render");
        }
      }
    }
  }
  if (replayHost) {
    replayHost.flush(t, false);
    if (view === "game" && currentGame && replayHost.currentLog && t - lastReplaySyncAt >= 1000) {
      lastReplaySyncAt = t;
      let syncState = currentGame.lastState || null;
      if ((!syncState || typeof syncState !== "object") && !currentGame.failed) {
        syncState = readGameStateSafe();
      }
      if (syncState && typeof syncState === "object") {
        const lastTick = Math.max(0, (currentGame.tick || 1) - 1);
        replayHost.maybeSync(t, lastTick, syncState, { force: true });
      }
    }
  }
  if (p2pHost) p2pHost.tick(Date.now());
  displaySessionAfterRender(t);
}

// ---------------------------------------------------------------------------
// Initialization
// ---------------------------------------------------------------------------

function isMobilePadTarget(target) {
  return Boolean(mobilePad?.root && target instanceof Node && mobilePad.root.contains(target));
}

function isMobilePadActivity(event) {
  return isMobilePadTarget(event?.target) || Boolean(mobilePad?.hasPointers?.());
}

function bindUi() {
  connectButton?.addEventListener("click", (event) => {
    event.preventDefault();
    connectButton.blur?.();
    unlockAudioOnce();
    openPairingOverlay();
  });

  gameConnectBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    gameConnectBtn.blur?.();
    unlockAudioOnce();
    openPairingOverlay();
  });

  libraryFullscreenBtn?.addEventListener("click", handleFullscreenClick);
  gameFullscreenBtn?.addEventListener("click", handleFullscreenClick);
  document.addEventListener("fullscreenchange", updateFullscreenChrome);
  document.addEventListener("webkitfullscreenchange", updateFullscreenChrome);

  pauseResumeBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    pauseResumeBtn.blur?.();
    if (pairingOpen) return;
    if (control.requireStart) {
      showToast("Press START to resume", 1600);
      return;
    }
    resumeGame();
  });

  pauseHomeBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    pauseHomeBtn.blur?.();
    if (pairingOpen) return;
    goHome();
  });

  resultRetryBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    resultRetryBtn.blur?.();
    if (pairingOpen) return;
    if (control.requireStart) {
      showToast("Press START to retry", 1600);
      return;
    }
    retryGame();
  });

  resultHomeBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    resultHomeBtn.blur?.();
    if (pairingOpen) return;
    goHome();
  });

  gamePauseBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    gamePauseBtn.blur?.();
    if (pairingOpen || control.requireStart || view !== "game" || !currentGame || currentGame.ended) return;
    if (paused) resumeGame();
    else pauseGame();
  });

  gameHomeBtn?.addEventListener("click", (event) => {
    event.preventDefault();
    gameHomeBtn.blur?.();
    if (pairingOpen) return;
    goHome();
  });

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener(
    "keydown",
    () => {
      noteGameActivity();
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (isMobilePadTarget(event.target)) return;
      unlockAudioOnce();
      noteGameActivity();
    },
    { passive: true },
  );
  window.addEventListener(
    "pointermove",
    (event) => {
      if (isMobilePadActivity(event)) return;
      noteGameActivity();
    },
    { passive: true },
  );
  window.addEventListener(
    "touchstart",
    (event) => {
      if (isMobilePadTarget(event.target)) return;
      noteGameActivity();
    },
    { passive: true },
  );
  document.addEventListener("focusin", (event) => {
    if (view !== "game") return;
    if (isMobilePadTarget(event.target)) return;
    if (gameOverlayBarEl && event.target instanceof Node && gameOverlayBarEl.contains(event.target)) {
      overlayBarFocusInside = true;
      revealGameBar({ persist: true });
    } else {
      revealGameBar();
    }
  });
  document.addEventListener("focusout", (event) => {
    if (!gameOverlayBarEl) return;
    if (event.relatedTarget instanceof Node && gameOverlayBarEl.contains(event.relatedTarget)) return;
    if (!overlayBarFocusInside) return;
    overlayBarFocusInside = false;
    if (view === "game" && !barShouldStayVisible()) {
      revealGameBar();
    }
  });
  window.addEventListener("blur", () => {
    if (localDown.size > 0) {
      localDown.clear();
      localSuppressedUntilRelease = false;
    }
    clearTouchInputs();
    clearSeat2ForBlurOrVisibility();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      persistCheckpoint();
      clearTouchInputs();
      clearSeat2ForBlurOrVisibility();
      releaseWakeLock();
    } else if (document.visibilityState === "visible") {
      requestWakeLock();
    }
  });
  window.addEventListener("pagehide", () => {
    persistCheckpoint();
    shutdownLobby();
  });

  // Re-evaluate native touch mode on orientation/pointer/viewport changes.
  for (const query of [
    "(pointer: coarse)",
    "(hover: none)",
    "(any-pointer: coarse)",
    "(any-hover: hover)",
  ]) {
    try {
      const mq = window.matchMedia?.(query);
      if (typeof mq?.addEventListener === "function") {
        mq.addEventListener("change", refreshTouchMode);
      } else if (typeof mq?.addListener === "function") {
        mq.addListener(refreshTouchMode);
      }
    } catch {
      // Optional pointer capability query.
    }
  }
  window.addEventListener("resize", () => {
    refreshTouchMode();
    resizeCanvasBacking();
  });
  window.addEventListener("orientationchange", () => {
    refreshTouchMode();
    resizeCanvasBacking();
  });
  window.visualViewport?.addEventListener("resize", () => {
    refreshTouchMode();
    resizeCanvasBacking();
  });
  if (typeof ResizeObserver === "function" && canvas?.parentElement) {
    new ResizeObserver(() => resizeCanvasBacking()).observe(canvas.parentElement);
  }
  window.addEventListener(
    "pointerdown",
    () => {
      refreshTouchMode();
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    "touchstart",
    () => {
      refreshTouchMode();
    },
    { capture: true, passive: true },
  );
}

async function init() {
  if (typeof window === "undefined" || !appEl) return;
  const params = new URLSearchParams(window.location.search);
  urlSeed = parseSeed(params.get("seed") ?? params.get("SEED"));
  const deepLinkGame = params.get("game") || params.get("GAME") || "";

  library = createLibrary({
    onLaunch: (id) => {
      launchGame(id);
    },
    onSound: playUiSound,
    isLocked: () => pairingOpen || control.requireStart,
    onLocked: () => {
      if (pairingOpen) return;
      showToast(control.requireStart ? "Press START to resume" : "Input locked", 1500);
    },
  });

  mobilePad = createMobilePad({
    container: gameViewEl,
    onMaskChange: (mask) => applyTouchMask(mask),
    onGesture: () => unlockAudioOnce(),
  });
  mobilePad.setProfile(ARCADE_LIBRARY.controller, LIBRARY_GAME_ID);
  touchMode = detectNativeTouchMode();
  updateNativeGamepad();
  bindUi();
  applyViewDom();
  updateFullscreenChrome();
  updateOverlays();
  exposeArcadeTestHook();

  initMultiplayer();
  initDisplaySession({
    gameId: LIBRARY_GAME_ID,
    adapter,
    shouldIgnoreShortcut: (event) => isTypingTarget(event.target),
  });
  initLobbyClient();
  syncRoomConfig();
  updateRoomUi();

  updateConnectionChrome(true);
  lastFrameTime = performance.now();
  requestAnimationFrame(frameLoop);

  if (deepLinkGame) {
    if (Object.prototype.hasOwnProperty.call(ARCADE_GAMES, deepLinkGame)) {
      await launchGame(deepLinkGame);
    } else {
      showToast("Unknown cartridge in link", 2200);
    }
  }
}

init();
