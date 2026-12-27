// Spectator client for Lodalite Retro Arcade P2P multiplayer.
//
// Flow:
//   1. Connect the Worker read-only `/ws/watch?code=...` socket for room state
//      and opaque WebRTC signaling.
//   2. Join the binary distribution tree described by `tree-assign` control
//      frames: initiate a PeerLink to our parent, act as responder for our
//      children, relay raw binary replay batches / control JSON downstream.
//   3. Bootstrap from a `late-join` payload (full session transcript), load the
//      cartridge module, fast-forward deterministically with rendering off,
//      then simulate live at a fixed 60 Hz and render to a 4:3 canvas.
//
// This module is browser-only (DOM, WebSocket, WebRTC); the replay log and P2P
// transport helpers it consumes are shared with the display/controller code.

import { createPeerLink } from "../shared/p2p.js";
import { BUTTON_BITS, BUTTON_MASK, resolveWireUrl } from "../shared/protocol.js";
import { ARCADE_GAMES } from "../shared/arcade-games.js";
import {
  REPLAY_LOG_VERSION,
  buildLateJoinPayload,
  decodeBatch,
  mergeBatches,
  replayLogSummary,
  restoreReplayLog,
  sessionHash,
  stateHash,
} from "../arcade/multiplayer/replay-log.js";

const FIXED_DT = 1 / 60;
const VIRTUAL_WIDTH = 320;
const VIRTUAL_HEIGHT = 240;
const BACKING_SCALE = 2;
const CANVAS_WIDTH = VIRTUAL_WIDTH * BACKING_SCALE;
const CANVAS_HEIGHT = VIRTUAL_HEIGHT * BACKING_SCALE;

const CATCHUP_THRESHOLD = 5;
const MAX_CATCHUP_STEPS_PER_FRAME = 240;
const MAX_REALTIME_STEPS_PER_FRAME = 4;
const MAX_RENDER_INTERVAL_MS = 33;
const FAST_FORWARD_CHUNK = 900;
const HASH_HISTORY_LIMIT = 4096;

const RESYNC_TIMEOUT_MS = 4000;
const RESYNC_MAX_ATTEMPTS = 3;

const NEED_PARENT_BASE_MS = 400;
const NEED_PARENT_MAX_MS = 5000;
const PARENT_RECREATE_AFTER_MS = 8000;

const MAX_PENDING_SIGNALS_PER_PEER = 64;
const PENDING_SIGNAL_TTL_MS = 15000;
const pendingBatches = [];
const MAX_PENDING_BATCHES = 256;

const ALLOWED_GAME_PATTERN = /^ldl-\d{3}$/;

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const els = {
  app: $("watch-app"),
  statusPill: $("watch-status"),
  statusText: $("watch-status-text"),
  title: $("watch-title"),
  stateBadge: $("watch-state"),
  score: $("watch-score"),
  labelSlot: $("watch-label-slot"),
  label: $("watch-label"),
  canvas: $("game-canvas"),
  overlay: $("watch-overlay"),
  overlayText: $("watch-overlay-text"),
  overlaySub: $("watch-overlay-sub"),
  errorBanner: $("watch-error"),
  errorText: $("watch-error-text"),
  retry: $("watch-retry"),
  roomCode: $("watch-room-code"),
  spectators: $("watch-spectators"),
  role: $("watch-role"),
  streamInfo: $("watch-stream-info"),
};

const ctx = els.canvas ? els.canvas.getContext("2d") : null;

// ---------------------------------------------------------------------------
// Runtime state
// ---------------------------------------------------------------------------

const query = new URLSearchParams(window.location.search);
const roomCode = normalizeCode(query.get("code") || "");
const wireUrl = roomCode ? buildWatchWsUrl(roomCode) : "";

let ws = null;
let wsGeneration = 0;
let wsOpen = false;
let wsEverConnected = false;
let wsReconnectAttempts = 0;
let wsRetryTimer = null;
let waitingForDisplay = false;

let roomJoined = false;
let you = null;
let participants = [];
let participantsSet = new Set();
let participantsById = new Map();
let roomGameId = null;
let displayDisconnected = false;
let roomError = null;
let sessionError = null;
let pendingTreeAssign = null;

let assignment = null;
const links = new Map(); // peerId -> link record
const pendingSignals = new Map(); // peerId -> [{data, at}]

const parentRetry = {
  timer: null,
  attempt: 0,
  delay: NEED_PARENT_BASE_MS,
};

const sim = {
  gen: 0,
  header: null,
  log: null,
  instance: null,
  moduleInfo: { gameId: null, url: null, version: null, loaded: false },
  eventsByTick: new Map(),
  eventKeys: new Set(),
  nextTick: 0,
  knownHostTick: 0,
  input: { 1: { held: 0, pressed: 0, released: 0 }, 2: { held: 0, pressed: 0, released: 0 } },
  hashes: new Map(),
  hashOrder: [],
  loading: false,
  ready: false,
  halted: false,
  error: null,
  sessionFrames: 0,
  targetStepsAtLoad: 0,
  syncOffset: 0,
  lastSync: null,
  verify: null,
  pendingBatchOverflow: false,
  resync: {
    pending: false,
    attempts: 0,
    timer: null,
    lastReason: null,
    lastAt: 0,
    unavailable: null,
  },
};

let renderedFrameCount = 0;
let lastRenderAt = 0;
let lastRafTs = 0;
let accumulator = 0;
let needsRender = true;
let lastUiSignature = "";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function normalizeCode(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase();
}

function mask(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.trunc(n) & BUTTON_MASK;
}

function gameTitleFor(gameId) {
  if (!gameId) return "Retro Arcade";
  if (gameId === "arcade-library" || gameId === "game-pending") return "Retro Arcade";
  const entry = ARCADE_GAMES[gameId];
  if (entry && entry.title) return entry.title;
  return String(gameId).toUpperCase();
}

function activeTitle() {
  if (sim.header?.gameId) return gameTitleFor(sim.header.gameId);
  if (roomGameId) return gameTitleFor(roomGameId);
  return "Retro Arcade";
}

function buildWatchWsUrl(code) {
  let url;
  try {
    url = new URL(resolveWireUrl(window.location), window.location.href);
  } catch {
    url = new URL("wss://wire.lodalite.com");
  }
  if (url.protocol === "http:") url.protocol = "ws:";
  else if (url.protocol === "https:") url.protocol = "wss:";
  const basePath = url.pathname.replace(/\/+$/, "");
  url.pathname = `${basePath}/ws/watch`;
  url.search = `?code=${encodeURIComponent(code)}`;
  url.hash = "";
  return url.toString();
}

function gameModuleUrl(header) {
  const gameId = header?.gameId || "";
  const version = header?.moduleVersion;
  let url = `/arcade/games/${gameId}.js`;
  if (version != null && version !== "") {
    url += `?v=${encodeURIComponent(String(version))}`;
  }
  return url;
}

function yieldToEventLoop() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function clearNode(node, text) {
  if (!node) return;
  if (node.textContent !== text) node.textContent = text;
}

function getDisplayState() {
  if (!sim.instance || typeof sim.instance.getState !== "function") return null;
  try {
    return sim.instance.getState();
  } catch {
    return null;
  }
}

function currentStateHash() {
  if (!sim.instance || typeof sim.instance.getState !== "function") return null;
  try {
    return stateHash(sim.instance.getState());
  } catch {
    return null;
  }
}

function safeLogSummary(log) {
  if (!log) return null;
  try {
    return replayLogSummary(log);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// InputFrame (matches arcade/engine/input.js shape, adds optional p2)
// ---------------------------------------------------------------------------

function createInputFrame(held, pressed, released, p2 = null) {
  const active = held | pressed;
  const { UP, DOWN, LEFT, RIGHT } = BUTTON_BITS;
  const frame = {
    held,
    pressed,
    released,
    active,
    down(bit) {
      return (held & bit) !== 0;
    },
    hit(bit) {
      return (pressed & bit) !== 0;
    },
    axisX() {
      const left = (active & LEFT) !== 0;
      const right = (active & RIGHT) !== 0;
      if (left === right) return 0;
      return left ? -1 : 1;
    },
    axisY() {
      const up = (active & UP) !== 0;
      const down = (active & DOWN) !== 0;
      if (up === down) return 0;
      return up ? -1 : 1;
    },
  };
  if (p2) frame.p2 = p2;
  return Object.freeze(frame);
}

// ---------------------------------------------------------------------------
// Replay log / event indexing
// ---------------------------------------------------------------------------

function eventKey(event) {
  return `${event.tick}|${event.kind}|${JSON.stringify(event.payload)}`;
}

function addEventToIndex(event) {
  const key = eventKey(event);
  if (sim.eventKeys.has(key)) return false;
  sim.eventKeys.add(key);
  let list = sim.eventsByTick.get(event.tick);
  if (!list) {
    list = [];
    sim.eventsByTick.set(event.tick, list);
  }
  list.push(event);
  return true;
}

function rebuildEventIndex() {
  sim.eventsByTick = new Map();
  sim.eventKeys = new Set();
  if (!sim.log) return;
  for (const event of sim.log.events) addEventToIndex(event);
}

function recordHash(tick, hash) {
  if (!sim.hashes.has(tick)) {
    sim.hashes.set(tick, hash);
    sim.hashOrder.push(tick);
    if (sim.hashOrder.length > HASH_HISTORY_LIMIT) {
      const oldest = sim.hashOrder.shift();
      sim.hashes.delete(oldest);
    }
  } else {
    sim.hashes.set(tick, hash);
  }
}

// ---------------------------------------------------------------------------
// Worker socket
// ---------------------------------------------------------------------------

function connectWorker() {
  if (!roomCode) {
    roomError = "No room code was provided. Open the spectator link from the display.";
    updateUi(true);
    return;
  }
  if (wsRetryTimer) {
    clearTimeout(wsRetryTimer);
    wsRetryTimer = null;
  }
  const old = ws;
  ws = null;
  if (old) {
    old.onopen = null;
    old.onmessage = null;
    old.onerror = null;
    old.onclose = null;
    try {
      old.close();
    } catch {
      // ignore
    }
  }
  const gen = ++wsGeneration;
  wsOpen = false;
  roomJoined = false;
  roomError = null;
  waitingForDisplay = false;
  let socket;
  try {
    socket = new WebSocket(wireUrl);
  } catch {
    scheduleWorkerRetry("Could not open the room connection.");
    return;
  }
  ws = socket;
  socket.onopen = () => {
    if (gen !== wsGeneration) return;
    wsOpen = true;
    wsEverConnected = true;
    updateUi(true);
  };
  socket.onmessage = (event) => {
    if (gen !== wsGeneration) return;
    handleWorkerRawMessage(event.data);
  };
  socket.onerror = () => {
    // onclose carries the failure details.
  };
  socket.onclose = (event) => {
    if (gen !== wsGeneration) return;
    if (ws === socket) ws = null;
    handleWorkerClosed(event);
  };
  updateUi(true);
}

function scheduleWorkerRetry(message) {
  if (wsRetryTimer) return;
  if (wsReconnectAttempts >= 8) {
    roomError = message || "Unable to connect to the room. Check your connection and try again.";
    cleanupTree("ws-failed");
    updateUi(true);
    return;
  }
  wsReconnectAttempts += 1;
  const delay = Math.min(5000, Math.round(400 * Math.pow(1.75, wsReconnectAttempts - 1)));
  wsRetryTimer = setTimeout(() => {
    wsRetryTimer = null;
    connectWorker();
  }, delay);
  updateUi(true);
}

function handleWorkerClosed(event) {
  wsOpen = false;
  if (!roomCode) return;
  const code = Number(event?.code) || 1006;

  if (code === 4003) {
    // Display not connected yet: wait and retry for a while.
    waitingForDisplay = true;
    if (wsReconnectAttempts < 10) {
      wsReconnectAttempts += 1;
      const delay = Math.min(2500, Math.round(500 * Math.pow(1.4, wsReconnectAttempts - 1)));
      wsRetryTimer = setTimeout(() => {
        wsRetryTimer = null;
        connectWorker();
      }, delay);
      updateUi(true);
      return;
    }
    waitingForDisplay = false;
    roomError = "The display is not connected. Open the host game view, then try again.";
    cleanupTree("display-not-connected");
    updateUi(true);
    return;
  }

  let fatal = null;
  if (code === 4000) fatal = "Another spectator connection replaced this one.";
  else if (code === 4001) fatal = "This room code has expired.";
  else if (code === 4004) fatal = "Room not found. Check the spectator link or code.";
  else if (code === 4006) fatal = "This room is full — no spectator slots are available.";
  else if (code === 4007) fatal = "Spectators are disabled for this room.";
  else if (code === 4002) fatal = "This room is not accepting spectators right now.";
  else if (code === 4008) fatal = "The requested seat is not available in this room.";
  if (fatal) {
    roomError = fatal;
    cleanupTree("ws-fatal");
    updateUi(true);
    return;
  }

  if (code === 4005) {
    // A signaling race (e.g. a peer left mid-signal) closed us. Reconnect a
    // couple of times before surfacing an error.
    if (wsReconnectAttempts < 3) {
      wsReconnectAttempts += 1;
      wsRetryTimer = setTimeout(() => {
        wsRetryTimer = null;
        connectWorker();
      }, 650);
      updateUi(true);
      return;
    }
    roomError = "Room signaling failed. Press Retry to reconnect.";
    cleanupTree("sig-error");
    updateUi(true);
    return;
  }

  // Abnormal/network close: backoff and reconnect a limited number of times.
  if (wsReconnectAttempts < 6) {
    wsReconnectAttempts += 1;
    const delay = Math.min(5000, Math.round(450 * Math.pow(1.8, wsReconnectAttempts - 1)));
    wsRetryTimer = setTimeout(() => {
      wsRetryTimer = null;
      connectWorker();
    }, delay);
    updateUi(true);
    return;
  }
  roomError = "Lost connection to the room. Check your connection and try again.";
  cleanupTree("ws-lost");
  updateUi(true);
}

function handleWorkerRawMessage(raw) {
  if (typeof raw !== "string") return;
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return;
  if (msg.type === "room") {
    handleRoomFrame(msg);
    return;
  }
  if (msg.type === "signal") {
    handleWorkerSignal(msg.from, msg.data);
    return;
  }
  if (msg.type === "displayDisconnected") {
    handleDisplayDisconnected();
  }
}

function sendWorkerSignal(to, data) {
  if (!wsOpen || !ws || ws.readyState !== 1) return false;
  if (!you || !data || typeof data !== "object" || !to || to === you.id) return false;
  const allowed =
    participantsSet.has(to) ||
    Boolean(assignment && (assignment.parentId === to || assignment.children.includes(to)));
  if (!allowed) return false;
  try {
    ws.send(JSON.stringify({ type: "signal", to, data }));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Worker room / signaling
// ---------------------------------------------------------------------------

function handleRoomFrame(msg) {
  if (!msg || !msg.you || typeof msg.you.id !== "string") return;
  roomJoined = true;
  waitingForDisplay = false;
  roomError = null;
  wsReconnectAttempts = 0;

  const nextYou = {
    id: msg.you.id,
    role: typeof msg.you.role === "string" ? msg.you.role : "spectator",
    seat: msg.you.seat ?? null,
  };
  const identityChanged = !you || you.id !== nextYou.id;
  if (identityChanged) resetTreeForNewIdentity();
  you = nextYou;

  participants = Array.isArray(msg.participants)
    ? msg.participants
        .filter((p) => p && typeof p.id === "string")
        .map((p) => ({
          id: p.id,
          role: typeof p.role === "string" ? p.role : "",
          seat: p.seat ?? null,
        }))
    : [];
  participantsSet = new Set(participants.map((p) => p.id));
  participantsById = new Map(participants.map((p) => [p.id, p]));
  if (typeof msg.gameId === "string") roomGameId = msg.gameId;

  const displayPresent = participantsSet.has("display");
  if (displayPresent) {
    displayDisconnected = false;
    if (pendingTreeAssign) {
      const pending = pendingTreeAssign;
      pendingTreeAssign = null;
      applyTreeAssign(pending);
    }
    if (!hasOpenParentLink()) {
      if (assignment && assignment.parentId && links.get(assignment.parentId)) {
        if (!parentRetry.timer) scheduleFreshParentRetry(3000);
      } else if (!parentRetry.timer) {
        scheduleFreshParentRetry(600);
      }
    }
  } else {
    displayDisconnected = true;
    cleanupTree("display-missing");
  }
  updateUi(true);
}

function handleDisplayDisconnected() {
  displayDisconnected = true;
  cleanupTree("display-disconnected");
  clearResyncPending();
  sim.resync.unavailable = null;
  updateUi(true);
}

function handleWorkerSignal(fromId, data) {
  if (typeof fromId !== "string" || !fromId || fromId === you?.id) return;
  if (!data || typeof data !== "object" || Array.isArray(data)) return;

  if (data.__arcadeP2P === true && data.type === "tree-assign") {
    if (!you) {
      pendingTreeAssign = data;
      return;
    }
    applyTreeAssign(data);
    return;
  }
  if (data.__arcadeP2P === true && data.type === "need-parent") return;

  // Ignore signaling from controllers: they are input-only nodes.
  const senderInfo = participantsById.get(fromId);
  if (senderInfo && senderInfo.role === "controller") return;

  const signalTypes = ["offer", "answer", "candidate", "ice", "bye", "close"];
  if (!signalTypes.includes(data.type)) return;

  const existing = links.get(fromId);
  if (existing && existing.link && !existing.closedByUs) {
    deliverSignal(existing, data);
    return;
  }

  if (data.type === "offer") {
    // An offer from our assigned parent (if our initiator link is missing) or
    // from a child whose tree-assign has not reached us yet: lazily create a
    // responder link so we can answer immediately.
    if (assignment && assignment.parentId === fromId) {
      const rec = ensureLink(fromId, "parent");
      if (rec) deliverSignal(rec, data);
      return;
    }
    if (assignment && assignment.parentId && assignment.children.includes(fromId)) {
      const rec = ensureLink(fromId, "child");
      if (rec) deliverSignal(rec, data);
      return;
    }
    const rec = createLink(fromId, "child", false);
    if (rec) {
      rec.lazy = true;
      rec.assigned = Boolean(
        assignment && (assignment.children.includes(fromId) || assignment.parentId === fromId),
      );
      deliverSignal(rec, data);
    }
    return;
  }

  if (
    (data.type === "answer" || data.type === "candidate" || data.type === "ice") &&
    assignment &&
    assignment.parentId === fromId
  ) {
    const rec = ensureLink(fromId, "parent");
    if (rec) deliverSignal(rec, data);
    return;
  }

  queuePendingSignal(fromId, data);
}

function queuePendingSignal(peerId, data) {
  if (!peerId || peerId === you?.id) return;
  let list = pendingSignals.get(peerId);
  if (!list) {
    list = [];
    pendingSignals.set(peerId, list);
  }
  list.push({ data, at: Date.now() });
  if (list.length > MAX_PENDING_SIGNALS_PER_PEER) {
    list.splice(0, list.length - MAX_PENDING_SIGNALS_PER_PEER);
  }
}

function flushPendingSignals(peerId) {
  const record = links.get(peerId);
  const list = pendingSignals.get(peerId);
  if (!record || !record.link || record.closedByUs || !list) return;
  pendingSignals.delete(peerId);
  const now = Date.now();
  for (const item of list) {
    if (now - item.at > PENDING_SIGNAL_TTL_MS) continue;
    deliverSignal(record, item.data);
  }
}

function deliverSignal(record, data) {
  if (!record || !record.link || record.closedByUs) return;
  try {
    const result = record.link.handleSignal(record.peerId, data);
    if (result && typeof result.catch === "function") result.catch(() => {});
  } catch {
    // Malformed/stale signals are ignored; connection timeout handles retries.
  }
}

// ---------------------------------------------------------------------------
// Tree membership and links
// ---------------------------------------------------------------------------

function hasOpenParentLink() {
  const record = currentParentRecord();
  return Boolean(record && record.open);
}

function currentParentRecord() {
  if (!assignment || !assignment.parentId) return null;
  const record = links.get(assignment.parentId);
  if (!record || record.role !== "parent" || record.closedByUs) return null;
  return record;
}

function clearParentRetry() {
  if (parentRetry.timer) {
    clearTimeout(parentRetry.timer);
    parentRetry.timer = null;
  }
  parentRetry.attempt = 0;
  parentRetry.delay = NEED_PARENT_BASE_MS;
}

function scheduleFreshParentRetry(delay) {
  if (parentRetry.timer) clearTimeout(parentRetry.timer);
  parentRetry.attempt = 0;
  parentRetry.delay = NEED_PARENT_BASE_MS;
  parentRetry.timer = setTimeout(parentRetryFire, Math.max(0, delay));
}

function resetParentRetry() {
  clearParentRetry();
}

function kickParentRetry(delay) {
  if (parentRetry.timer) clearTimeout(parentRetry.timer);
  parentRetry.attempt = 0;
  parentRetry.delay = NEED_PARENT_BASE_MS;
  parentRetry.timer = setTimeout(parentRetryFire, Math.max(0, delay ?? NEED_PARENT_BASE_MS));
}

function parentRetryFire() {
  parentRetry.timer = null;
  if (!wsOpen) return;
  if (hasOpenParentLink()) {
    parentRetry.attempt = 0;
    parentRetry.delay = NEED_PARENT_BASE_MS;
    return;
  }
  if (you && participantsSet.has("display")) {
    sendWorkerSignal("display", {
      __arcadeP2P: true,
      type: "need-parent",
      selfId: you.id,
    });
  }
  if (assignment && assignment.parentId) {
    const record = links.get(assignment.parentId);
    if (!record) {
      ensureLink(assignment.parentId, "parent");
    } else if (!record.open) {
      const state = record.link?.getState?.() ?? record.state;
      const age = Date.now() - record.createdAt;
      if (state === "closed" || state === "failed" || age >= PARENT_RECREATE_AFTER_MS) {
        closeRecord(record, "parent-retry");
        ensureLink(assignment.parentId, "parent");
      }
    }
  }
  parentRetry.attempt += 1;
  const next = Math.min(
    NEED_PARENT_MAX_MS,
    Math.round(NEED_PARENT_BASE_MS * Math.pow(1.75, Math.min(parentRetry.attempt, 8))),
  );
  parentRetry.delay = next;
  const delay = !assignment?.parentId && !participantsSet.has("display") ? 1500 : next;
  parentRetry.timer = setTimeout(parentRetryFire, delay);
}

function applyTreeAssign(data) {
  if (!you || !data || typeof data !== "object") return;
  const selfId = you.id;
  const rootId = typeof data.rootId === "string" && data.rootId ? data.rootId : "display";
  const parentId =
    typeof data.parentId === "string" && data.parentId && data.parentId !== selfId
      ? data.parentId
      : null;
  const childSet = new Set();
  if (Array.isArray(data.children)) {
    for (const id of data.children) {
      if (typeof id === "string" && id && id !== selfId && id !== parentId) childSet.add(id);
    }
  }
  const children = [...childSet];
  const previous = assignment;
  const parentChanged = !previous || previous.parentId !== parentId;
  assignment = {
    rootId,
    parentId,
    children,
    updatedAt: Date.now(),
    version: (previous?.version || 0) + 1,
  };

  const desiredRoles = new Map();
  if (parentId) desiredRoles.set(parentId, "parent");
  for (const childId of children) desiredRoles.set(childId, "child");

  // Make-before-break: create the new parent link first, then children, then
  // close stale links that are no longer part of the assignment.
  if (parentId) ensureLink(parentId, "parent");
  for (const childId of children) ensureLink(childId, "child");

  for (const [peerId, record] of [...links]) {
    const wanted = desiredRoles.get(peerId);
    if (!wanted) {
      closeRecord(record, "tree-removed");
    } else if (record.role !== wanted && links.get(peerId) === record) {
      closeRecord(record, "tree-role-change");
    }
  }

  // Drop queued signals for peers that are no longer part of our tree.
  for (const peerId of [...pendingSignals.keys()]) {
    if (!desiredRoles.has(peerId)) pendingSignals.delete(peerId);
  }

  if (parentId) {
    const rec = links.get(parentId);
    if (rec && rec.open) {
      resetParentRetry();
    } else if (parentChanged || !parentRetry.timer) {
      scheduleFreshParentRetry(parentChanged ? 3000 : 1200);
    }
  } else if (!parentRetry.timer) {
    scheduleFreshParentRetry(400);
  }
  updateUi();
}

function resetTreeForNewIdentity() {
  cleanupTree("identity-change");
  clearResyncPending();
  sim.resync.unavailable = null;
}

function cleanupTree(reason) {
  for (const record of [...links.values()]) closeRecord(record, reason);
  links.clear();
  pendingSignals.clear();
  assignment = null;
  pendingTreeAssign = null;
  clearParentRetry();
  clearResyncPending();
  sim.resync.unavailable = null;
}

function ensureLink(peerId, role, options = {}) {
  if (!peerId || peerId === you?.id) return null;
  let existing = links.get(peerId);
  if (existing && (options.force || existing.role !== role)) {
    closeRecord(existing, options.force ? "forced-retry" : "role-change");
    existing = null;
  }
  if (existing) {
    const state = existing.link?.getState?.() ?? existing.state;
    if (existing.link && !existing.closedByUs && state !== "closed" && state !== "failed") {
      existing.assigned = true;
      existing.lazy = false;
      return existing;
    }
    closeRecord(existing, "stale");
    existing = null;
  }
  return createLink(peerId, role, role === "parent");
}

function createLink(peerId, role, initiator) {
  if (!peerId || peerId === you?.id) return null;
  const record = {
    peerId,
    role,
    initiator,
    open: false,
    state: initiator ? "connecting" : "idle",
    assigned: true,
    lazy: false,
    closedByUs: false,
    createdAt: Date.now(),
    openedAt: 0,
    closeInfo: null,
    earlyClose: null,
    link: null,
  };
  let link;
  try {
    link = createPeerLink({
      selfId: you?.id || "",
      remoteId: peerId,
      initiator,
      signaling: (to, data) => {
        sendWorkerSignal(to, data);
      },
      onMessage: (message) => handlePeerMessage(record, message),
      onOpen: () => handleLinkOpen(record),
      onClose: (info) => handleLinkClose(record, info),
      onState: (state) => {
        if (state) record.state = state;
      },
    });
  } catch (error) {
    record.state = "closed";
    record.closeInfo = { reason: "create-failed", error: String(error?.message || error) };
    record.earlyClose = record.closeInfo;
    if (role === "parent" && assignment && assignment.parentId === peerId) {
      kickParentRetry(NEED_PARENT_BASE_MS);
    }
    updateUi();
    return null;
  }
  record.link = link;
  if (record.earlyClose || link.getState?.() === "closed") {
    // createPeerLink failed synchronously (e.g. WebRTC unavailable) and fired
    // onClose before we could register the record.
    record.earlyClose = record.earlyClose || { reason: "closed" };
    record.closedByUs = false;
    if (role === "parent" && assignment && assignment.parentId === peerId) {
      kickParentRetry(NEED_PARENT_BASE_MS);
    }
    updateUi();
    return null;
  }
  record.state = link.getState?.() ?? record.state;
  links.set(peerId, record);
  flushPendingSignals(peerId);
  updateUi();
  return record;
}

function closeRecord(record, reason) {
  if (!record) return;
  record.closedByUs = true;
  record.open = false;
  if (links.get(record.peerId) === record) links.delete(record.peerId);
  const target = record.link;
  record.link = null;
  if (target && typeof target.close === "function") {
    try {
      target.close(reason || "closed");
    } catch {
      // ignore
    }
  }
}

function handleLinkOpen(record) {
  if (!record || record.closedByUs) return;
  if (links.get(record.peerId) !== record) return;
  record.open = true;
  record.state = "open";
  record.openedAt = Date.now();
  if (record.role === "parent") {
    if (assignment && assignment.parentId === record.peerId) resetParentRetry();
    updateUi(true);
    return;
  }
  // Child link open: bootstrap it with our current replay log if we have one.
  record.assigned = true;
  updateUi();
  sendLateJoinToChild(record);
}

function handleLinkClose(record, info) {
  if (!record) return;
  record.open = false;
  record.state = "closed";
  record.closeInfo = info || null;
  const wasCurrent = links.get(record.peerId) === record;
  if (wasCurrent) links.delete(record.peerId);
  if (!record.link) {
    record.earlyClose = info || { reason: "closed" };
    return;
  }
  if (record.closedByUs) return;
  if (
    record.role === "parent" &&
    assignment &&
    assignment.parentId === record.peerId &&
    links.get(record.peerId) !== record
  ) {
    // Unexpected parent loss: ask the display for a fresh assignment and retry
    // with backoff (keeping the Worker socket open for control).
    clearResyncPending();
    sim.resync.unavailable = null;
    kickParentRetry(NEED_PARENT_BASE_MS);
    updateUi(true);
    return;
  }
  updateUi();
}

function sendLateJoinToChild(record) {
  if (!record || !record.open || record.closedByUs || !record.link) return;
  if (!sim.log || !sim.header) return;
  try {
    const payload = buildLateJoinPayload(sim.log);
    record.link.send({ __arcadeP2P: true, type: "late-join", payload });
  } catch {
    try {
      record.link.send({
        __arcadeP2P: true,
        type: "resync-unavailable",
        reason: "payload-failed",
      });
    } catch {
      // ignore
    }
  }
}

// ---------------------------------------------------------------------------
// Peer data / control handling
// ---------------------------------------------------------------------------

function handlePeerMessage(record, message) {
  if (!record || record.closedByUs) return;
  if (message instanceof Uint8Array || message instanceof ArrayBuffer) {
    const bytes = message instanceof Uint8Array ? message : new Uint8Array(message);
    if (record.role === "parent") processIncomingBatch(bytes, { forward: true });
    return;
  }
  if (!message || typeof message !== "object") return;
  if (message.__arcadeP2P !== true) return;

  if (record.role === "child") {
    if (message.type === "resync") handleChildResyncRequest(record);
    // Children are otherwise control-only talkers; ignore everything else.
    return;
  }

  // Messages from our parent.
  if (message.type === "late-join") {
    const payload = message.payload ?? (message.header ? message : null);
    applyLateJoin(payload, message, "parent");
    return;
  }
  if (message.type === "sync") {
    handleSyncMessage(message, { forward: true });
    return;
  }
  if (message.type === "resync-unavailable") {
    handleResyncUnavailable(message);
    return;
  }
  // Other host controls (pause/state/etc.): relay downstream untouched.
  forwardControlToChildren(message);
}

function forwardControlToChildren(message) {
  if (!message || typeof message !== "object") return;
  for (const record of links.values()) {
    if (record.role !== "child" || !record.open || record.closedByUs) continue;
    if (!record.link) continue;
    try {
      record.link.send(message);
    } catch {
      // ignore send errors; link close handling cleans up
    }
  }
}

function forwardBatchToChildren(bytes) {
  if (!bytes) return;
  for (const record of links.values()) {
    if (record.role !== "child" || !record.open || record.closedByUs) continue;
    if (!record.link) continue;
    try {
      record.link.send(bytes);
    } catch {
      // ignore
    }
  }
}

function handleChildResyncRequest(record) {
  if (!record || !record.open || !record.link) return;
  if (sim.log && sim.header) {
    try {
      const payload = buildLateJoinPayload(sim.log);
      record.link.send({ __arcadeP2P: true, type: "late-join", payload });
      return;
    } catch {
      // fall through to unavailable response
    }
  }
  try {
    record.link.send({
      __arcadeP2P: true,
      type: "resync-unavailable",
      reason: sim.log ? "payload-failed" : "no-log",
    });
  } catch {
    // ignore
  }
}

function queuePendingBatch(bytes) {
  if (!bytes) return;
  const copy = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  pendingBatches.push(copy);
  if (pendingBatches.length > MAX_PENDING_BATCHES) {
    pendingBatches.shift();
    sim.pendingBatchOverflow = true;
  }
}

function processIncomingBatch(bytes, options = {}) {
  const forward = options.forward !== false;
  let decoded = null;
  try {
    decoded = decodeBatch(bytes);
  } catch {
    decoded = null;
  }
  if (!decoded) return false;
  if (forward) forwardBatchToChildren(bytes);
  if (!sim.log) {
    queuePendingBatch(bytes);
    return true;
  }
  try {
    mergeBatches(sim.log, decoded);
  } catch {
    requestResync("log-merge-error");
    return true;
  }
  let maxTick = -1;
  let stale = false;
  for (const event of decoded.events) {
    if (event.tick > maxTick) maxTick = event.tick;
    const added = addEventToIndex(event);
    if (added && sim.instance && sim.nextTick > event.tick) stale = true;
  }
  if (maxTick >= 0) {
    const target = maxTick + 1;
    if (target > sim.knownHostTick) sim.knownHostTick = target;
  }
  if (stale) requestResync("late-event");
  updateUi();
  return true;
}

function flushPendingBatches() {
  if (pendingBatches.length === 0) return;
  const queued = pendingBatches.splice(0, pendingBatches.length);
  sim.pendingBatchOverflow = false;
  for (const bytes of queued) {
    if (!sim.log) {
      queuePendingBatch(bytes);
      continue;
    }
    processIncomingBatch(bytes, { forward: false });
  }
}

// ---------------------------------------------------------------------------
// Sync verification and resync
// ---------------------------------------------------------------------------

function handleSyncMessage(message, options = {}) {
  const msg = message;
  if (!msg || typeof msg !== "object") return;
  const tick = Number(msg.tick);
  if (!Number.isFinite(tick) || tick < 0 || !Number.isInteger(tick)) return;
  const hash =
    typeof msg.hash === "string"
      ? msg.hash
      : typeof msg.stateHash === "string"
        ? msg.stateHash
        : null;
  const rawScore = Number(msg.score);
  const score = Number.isFinite(rawScore) ? rawScore : null;
  const paused = msg.paused === true || msg.state === "paused";

  if (options.forward !== false) forwardControlToChildren(msg);

  sim.lastSync = {
    tick,
    hash,
    score,
    paused,
    at: Date.now(),
  };

  if (!sim.log || !sim.ready || !sim.instance || sim.halted) return;

  const hostVersion = msg.moduleVersion ?? msg.version ?? null;
  if (
    hostVersion != null &&
    sim.header?.moduleVersion != null &&
    String(hostVersion) !== String(sim.header.moduleVersion)
  ) {
    requestResync("version-mismatch");
    return;
  }
  const hostHash = msg.moduleHash ?? null;
  if (
    hostHash != null &&
    sim.header?.moduleHash != null &&
    String(hostHash) !== String(sim.header.moduleHash)
  ) {
    requestResync("version-mismatch");
    return;
  }

  let target;
  if (hash) {
    let matchedTick = null;
    for (const candidate of [tick, tick + 1, tick - 1]) {
      if (candidate < 0) continue;
      if (sim.hashes.get(candidate) === hash) {
        matchedTick = candidate;
        break;
      }
    }
    if (matchedTick != null) {
      sim.syncOffset = matchedTick - tick;
      target = matchedTick;
      if (sim.verify && sim.verify.tick !== target) sim.verify = null;
    } else {
      target = Math.max(0, tick + sim.syncOffset);
      if (sim.nextTick >= target) {
        const actual =
          sim.nextTick === target
            ? currentStateHash()
            : sim.hashes.get(target) ?? null;
        if (actual != null && actual !== hash) {
          requestResync("hash-mismatch");
          return;
        }
        // If the tick is too old to verify, accept the host tick as-is.
      } else {
        sim.verify = { tick: target, hash };
      }
    }
  } else {
    target = Math.max(0, tick + sim.syncOffset);
  }

  if (Number.isInteger(target) && target > sim.knownHostTick) {
    sim.knownHostTick = target;
  }
  updateUi();
}

function clearResyncTimer() {
  if (sim.resync.timer) {
    clearTimeout(sim.resync.timer);
    sim.resync.timer = null;
  }
}

function clearResyncPending() {
  clearResyncTimer();
  sim.resync.pending = false;
}

function onResyncTimeout() {
  sim.resync.timer = null;
  if (!sim.resync.pending) return;
  sim.resync.pending = false;
  if (sim.resync.attempts >= RESYNC_MAX_ATTEMPTS) {
    sim.resync.unavailable = "Replay is out of sync with the host.";
    updateUi(true);
    return;
  }
  requestResync(sim.resync.lastReason || "timeout");
}

function requestResync(reason = "mismatch", options = {}) {
  const rs = sim.resync;
  if (!options.force && rs.pending) return;
  if (!options.force && rs.attempts >= RESYNC_MAX_ATTEMPTS) {
    rs.unavailable = "Replay is out of sync with the host.";
    updateUi(true);
    return;
  }
  const record = currentParentRecord();
  if (!record || !record.open || !record.link) {
    rs.pending = false;
    rs.unavailable = "Replay is out of sync and the host connection is unavailable.";
    updateUi(true);
    return;
  }
  clearResyncTimer();
  rs.pending = true;
  rs.attempts += 1;
  rs.lastReason = reason;
  rs.lastAt = Date.now();
  rs.unavailable = null;
  try {
    record.link.send({
      __arcadeP2P: true,
      type: "resync",
      reason,
      selfId: you?.id || "",
      attempts: rs.attempts,
    });
  } catch {
    // timer handles fallback retry
  }
  rs.timer = setTimeout(onResyncTimeout, RESYNC_TIMEOUT_MS);
  updateUi(true);
}

function handleResyncUnavailable(message) {
  clearResyncTimer();
  sim.resync.pending = false;
  sim.resync.unavailable =
    message?.reason === "no-log"
      ? "The host has no replay data yet."
      : "The host could not provide a fresh replay.";
  updateUi(true);
}

function maybeRequestResyncAfterFailure(reason) {
  if (sim.resync.attempts >= RESYNC_MAX_ATTEMPTS) return;
  const record = currentParentRecord();
  if (!record || !record.open) return;
  requestResync(reason);
}

// ---------------------------------------------------------------------------
// Late-join application and deterministic simulation
// ---------------------------------------------------------------------------

function moduleVersionError(message) {
  const error = new Error(message);
  error.code = "VERSION_MISMATCH";
  return error;
}

function validateModuleMetadata(mod, header) {
  const version =
    mod?.MODULE_VERSION ?? mod?.VERSION ?? mod?.version ?? mod?.default?.MODULE_VERSION ?? null;
  const hash = mod?.MODULE_HASH ?? mod?.HASH ?? mod?.hash ?? mod?.default?.MODULE_HASH ?? null;
  if (
    header.moduleVersion != null &&
    version != null &&
    String(header.moduleVersion) !== String(version)
  ) {
    throw moduleVersionError(
      `module version ${String(version)} does not match host ${String(header.moduleVersion)}`,
    );
  }
  if (
    header.moduleHash != null &&
    hash != null &&
    String(header.moduleHash) !== String(hash)
  ) {
    throw moduleVersionError("module hash does not match host");
  }
}

function failSession(message) {
  sim.loading = false;
  sim.ready = false;
  sim.halted = true;
  sim.error = message;
  sim.instance = null;
  sim.moduleInfo.loaded = false;
  sessionError = message;
  clearCanvas();
  updateUi(true);
}

function teardownInstance() {
  sim.instance = null;
  clearCanvas();
}

function clearCanvas() {
  if (!ctx || !els.canvas) return;
  try {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, els.canvas.width, els.canvas.height);
    ctx.restore();
  } catch {
    // ignore
  }
  sim.sessionFrames = 0;
  needsRender = true;
}

async function applyLateJoin(payload, rawMessage, source = "parent") {
  const gen = ++sim.gen;
  clearResyncPending();

  let restored = null;
  let header = null;
  let targetSteps = 0;

  try {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("missing replay payload");
    }
    if (payload.v != null && payload.v !== REPLAY_LOG_VERSION) {
      throw new Error("unsupported replay version");
    }
    const rawHeader = payload.header;
    if (!rawHeader || typeof rawHeader !== "object" || Array.isArray(rawHeader)) {
      throw new Error("replay header missing");
    }
    const gameId = rawHeader.gameId;
    if (
      typeof gameId !== "string" ||
      !ALLOWED_GAME_PATTERN.test(gameId) ||
      !ARCADE_GAMES[gameId]
    ) {
      throw new Error(`unknown game "${String(gameId)}"`);
    }
    restored = restoreReplayLog(payload);
    header = {
      gameId: restored.gameId,
      moduleHash: restored.moduleHash ?? null,
      moduleVersion: restored.moduleVersion ?? null,
      seed: restored.seed,
      progress: restored.progress ?? null,
      checkpoint: restored.checkpoint ?? null,
      playerCount: restored.playerCount,
    };
    const payloadTick =
      Number.isInteger(payload.tick) && payload.tick >= 0 ? payload.tick : 0;
    const maxEventTick = restored.events.length
      ? restored.events[restored.events.length - 1].tick
      : 0;
    targetSteps = restored.events.length
      ? Math.max(payloadTick, maxEventTick + 1)
      : Math.max(0, payloadTick);
  } catch (error) {
    if (gen !== sim.gen) return;
    failSession(`Invalid replay stream: ${error?.message || error}`);
    maybeRequestResyncAfterFailure("invalid-payload");
    return;
  }
  if (gen !== sim.gen) return;

  // Valid replay payload: propagate it downstream so our children reset too.
  if (rawMessage) forwardControlToChildren(rawMessage);

  // Tear down the old instance/canvas and install the restored log.
  teardownInstance();
  sim.log = restored;
  sim.header = header;
  sim.moduleInfo = {
    gameId: header.gameId,
    url: gameModuleUrl(header),
    version: header.moduleVersion,
    loaded: false,
  };
  sim.nextTick = 0;
  sim.knownHostTick = targetSteps;
  sim.input = {
    1: { held: 0, pressed: 0, released: 0 },
    2: { held: 0, pressed: 0, released: 0 },
  };
  sim.hashes = new Map();
  sim.hashOrder = [];
  sim.syncOffset = 0;
  sim.verify = null;
  sim.lastSync = null;
  sim.loading = true;
  sim.ready = false;
  sim.halted = false;
  sim.error = null;
  sim.targetStepsAtLoad = targetSteps;
  sessionError = null;
  rebuildEventIndex();
  needsRender = true;
  clearCanvas();

  // Batches received before any session existed are applied now (they were
  // already forwarded downstream on arrival).
  if (pendingBatches.length > 0) flushPendingBatches();
  updateUi(true);

  let mod;
  try {
    mod = await import(sim.moduleInfo.url);
  } catch (error) {
    if (gen !== sim.gen) return;
    failSession(`Game "${header.gameId}" could not be loaded for spectating.`);
    return;
  }
  if (gen !== sim.gen) return;

  try {
    if (!mod || typeof mod.createGame !== "function") {
      throw new Error("cartridge module is missing createGame()");
    }
    validateModuleMetadata(mod, header);
    const instance = mod.createGame({
      seed: header.seed,
      progress: header.progress,
      checkpoint: header.checkpoint,
    });
    if (
      !instance ||
      typeof instance.update !== "function" ||
      typeof instance.render !== "function" ||
      typeof instance.getState !== "function"
    ) {
      throw new Error("cartridge instance is incomplete");
    }
    sim.instance = instance;
    sim.moduleInfo.loaded = true;
  } catch (error) {
    if (gen !== sim.gen) return;
    const versionError = error && error.code === "VERSION_MISMATCH";
    failSession(
      versionError
        ? "Game version mismatch with the host."
        : `Game could not start: ${error?.message || error}`,
    );
    if (versionError) maybeRequestResyncAfterFailure("version-mismatch");
    return;
  }

  try {
    const finished = await fastForwardTo(targetSteps, gen);
    if (!finished || gen !== sim.gen) return;
  } catch (error) {
    if (gen !== sim.gen) return;
    failSession(`Replay failed: ${error?.message || error}`);
    maybeRequestResyncAfterFailure("replay-error");
    return;
  }
  if (gen !== sim.gen) return;

  sim.loading = false;
  sim.ready = true;
  sim.halted = false;
  sim.error = null;
  sessionError = null;
  sim.resync.pending = false;
  sim.resync.attempts = 0;
  sim.resync.unavailable = null;
  clearResyncTimer();
  sim.targetStepsAtLoad = targetSteps;
  needsRender = true;
  if (!document.hidden) renderCurrent();
  if (sim.pendingBatchOverflow) {
    sim.pendingBatchOverflow = false;
    requestResync("batch-overflow");
  }
  updateUi(true);
}

async function fastForwardTo(target, gen) {
  while (sim.nextTick < target) {
    if (gen !== sim.gen) return false;
    const end = Math.min(target, sim.nextTick + FAST_FORWARD_CHUNK);
    while (sim.nextTick < end) {
      stepSimulation();
      if (gen !== sim.gen) return false;
    }
    if (sim.nextTick < target) {
      await yieldToEventLoop();
      if (gen !== sim.gen) return false;
    }
  }
  return true;
}

function applyResetCommand(instance, payload) {
  if (typeof instance.reset !== "function") return;
  const data = payload && typeof payload === "object" ? payload : {};
  let options = data.options;
  if (options === undefined) {
    const hasOptionKeys =
      Object.prototype.hasOwnProperty.call(data, "skipTitle") ||
      Object.prototype.hasOwnProperty.call(data, "checkpoint") ||
      Object.prototype.hasOwnProperty.call(data, "progress");
    if (hasOptionKeys) {
      options = {};
      for (const key of ["skipTitle", "checkpoint", "progress"]) {
        if (Object.prototype.hasOwnProperty.call(data, key)) options[key] = data[key];
      }
    }
  }
  instance.reset(data.seed, options);
}

function stepSimulation() {
  const tick = sim.nextTick;
  const instance = sim.instance;
  const events = sim.eventsByTick.get(tick);

  if (instance) {
    if (events && events.length > 0) {
      // 1. Shell commands at this tick, in order.
      for (const event of events) {
        if (event.kind === "startRun") {
          if (typeof instance.startRun === "function") instance.startRun();
        } else if (event.kind === "reset") {
          applyResetCommand(instance, event.payload);
        }
        // Other command/checkpoint/unknown kinds are ignored safely.
      }
      // 2. Input state updates for this tick.
      for (const event of events) {
        if (event.kind !== "input") continue;
        const payload = event.payload || {};
        const player = payload.player === 2 ? 2 : 1;
        const state = sim.input[player];
        state.held = mask(payload.held);
        state.pressed = mask(payload.pressed);
        state.released = mask(payload.released);
      }
    }

    const p1 = sim.input[1];
    const p2 = sim.input[2];
    let frame;
    if (sim.log && sim.log.playerCount === 2) {
      const p2Frame = createInputFrame(p2.held, p2.pressed, p2.released);
      frame = createInputFrame(p1.held, p1.pressed, p1.released, p2Frame);
    } else {
      frame = createInputFrame(p1.held, p1.pressed, p1.released);
    }

    instance.update(frame, FIXED_DT);

    // Edges are latched for exactly one fixed update.
    p1.pressed = 0;
    p1.released = 0;
    p2.pressed = 0;
    p2.released = 0;
  }

  sim.nextTick = tick + 1;

  if (instance) {
    const hash = stateHash(instance.getState());
    recordHash(sim.nextTick, hash);
    if (sim.verify && sim.verify.tick === sim.nextTick) {
      const expected = sim.verify.hash;
      sim.verify = null;
      if (expected && hash !== expected) requestResync("hash-mismatch");
    }
  }
}

// ---------------------------------------------------------------------------
// Rendering / main loop
// ---------------------------------------------------------------------------

function renderCurrent() {
  const instance = sim.instance;
  if (!ctx || !els.canvas || !instance || typeof instance.render !== "function") return false;
  try {
    ctx.save();
    ctx.setTransform(BACKING_SCALE, 0, 0, BACKING_SCALE, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    instance.render(ctx);
    ctx.restore();
    renderedFrameCount += 1;
    sim.sessionFrames += 1;
    lastRenderAt = performance.now();
    needsRender = false;
    return true;
  } catch (error) {
    try {
      ctx.restore();
    } catch {
      // ignore
    }
    sim.halted = true;
    sim.error = `Unable to draw the game: ${error?.message || error}`;
    sessionError = sim.error;
    updateUi(true);
    maybeRequestResyncAfterFailure("render-error");
    return false;
  }
}

function handleSimulationError(error) {
  sim.halted = true;
  sim.error = `Replay simulation failed: ${error?.message || error}`;
  sessionError = sim.error;
  updateUi(true);
  maybeRequestResyncAfterFailure("simulation-error");
}

function rafLoop(ts) {
  requestAnimationFrame(rafLoop);
  if (document.hidden) {
    lastRafTs = ts;
    accumulator = 0;
    return;
  }
  if (!sim.ready || !sim.instance || sim.halted) {
    maybeUpdateHud(ts);
    return;
  }
  if (!lastRafTs) lastRafTs = ts;
  let dt = (ts - lastRafTs) / 1000;
  lastRafTs = ts;
  if (!Number.isFinite(dt) || dt < 0) dt = 0;
  if (dt > 0.25) dt = 0.25;
  accumulator = Math.min(accumulator + dt, 0.25);

  let stepped = 0;
  try {
    if (sim.nextTick < sim.knownHostTick) {
      const behind = sim.knownHostTick - sim.nextTick;
      if (behind > CATCHUP_THRESHOLD) {
        // Far behind (tab hidden, network stall, initial burst): catch up
        // without rendering intermediate frames.
        let budget = MAX_CATCHUP_STEPS_PER_FRAME;
        while (sim.nextTick < sim.knownHostTick && budget > 0) {
          stepSimulation();
          stepped += 1;
          budget -= 1;
        }
        accumulator = 0;
        if (sim.nextTick < sim.knownHostTick) {
          // Still far behind: render disabled this frame.
          maybeUpdateHud(ts);
          return;
        }
        needsRender = true;
      } else {
        let steps = Math.min(Math.floor(accumulator / FIXED_DT), MAX_REALTIME_STEPS_PER_FRAME);
        let done = 0;
        while (done < steps && sim.nextTick < sim.knownHostTick) {
          stepSimulation();
          done += 1;
          stepped += 1;
        }
        if (done > 0) accumulator -= done * FIXED_DT;
        else accumulator = Math.min(accumulator, FIXED_DT);
        if (sim.nextTick >= sim.knownHostTick) accumulator = 0;
        if (stepped > 0) needsRender = true;
      }
    } else {
      accumulator = 0;
    }
  } catch (error) {
    handleSimulationError(error);
    return;
  }

  if (needsRender || ts - lastRenderAt >= MAX_RENDER_INTERVAL_MS) {
    renderCurrent();
  }
  maybeUpdateHud(ts);
}

function maybeUpdateHud(ts) {
  if (!sim.ready) {
    updateUi();
    return;
  }
  const state = getDisplayState();
  const score = state && Number.isFinite(Number(state.score)) ? Math.floor(Number(state.score)) : sim.lastSync?.score ?? 0;
  const label = state?.label || state?.message || "";
  const stateName = state?.state || "";
  const signature = `${score}|${label}|${stateName}|${sim.nextTick}|${sim.knownHostTick}|${sim.resync.pending}|${renderedFrameCount > 0}`;
  if (signature !== lastUiSignature) {
    updateUi();
  } else if (!ts || ts - (maybeUpdateHud.lastAt || 0) > 500) {
    maybeUpdateHud.lastAt = ts || 0;
    updateUi();
  }
}

// ---------------------------------------------------------------------------
// Status / UI
// ---------------------------------------------------------------------------

function activeError() {
  if (roomError) return roomError;
  if (sessionError) return sessionError;
  if (sim.resync.unavailable) return sim.resync.unavailable;
  return null;
}

function computeStatus() {
  if (roomError) return { status: "error", message: roomError, canRetry: true };
  if (sessionError) return { status: "error", message: sessionError, canRetry: true };
  if (sim.resync.unavailable) {
    return { status: "error", message: sim.resync.unavailable, canRetry: true };
  }
  if (!roomCode) {
    return {
      status: "error",
      message: "No room code provided. Open the spectator link from the display.",
      canRetry: false,
    };
  }
  if (!wsOpen) {
    if (waitingForDisplay) {
      return { status: "waiting", message: "Waiting for the display to connect…", canRetry: false };
    }
    const reconnecting = wsRetryTimer || wsReconnectAttempts > 0 || wsEverConnected;
    return {
      status: reconnecting ? "reconnecting" : "connecting",
      message: reconnecting ? "Reconnecting to the room…" : "Connecting to the room…",
      canRetry: false,
    };
  }
  if (!roomJoined || !you) {
    return { status: "connecting", message: "Joining the room…", canRetry: false };
  }
  if (displayDisconnected || !participantsSet.has("display")) {
    return {
      status: "waiting",
      message: "Display disconnected — waiting for the display to return…",
      canRetry: false,
    };
  }
  if (sim.resync.pending) {
    return { status: "resyncing", message: "Resyncing replay with the host…", canRetry: false };
  }
  if (sim.loading) {
    return { status: "loading", message: "Replaying the session…", canRetry: false };
  }
  if (sim.ready) {
    if (assignment && assignment.parentId && !hasOpenParentLink()) {
      return { status: "reconnecting", message: "Host connection lost — reconnecting…", canRetry: false };
    }
    return { status: "live", message: "Live", canRetry: false };
  }
  if (!assignment || !assignment.parentId) {
    return {
      status: parentRetry.attempt > 0 || parentRetry.timer ? "reconnecting" : "waiting",
      message: "Waiting for the host to assign a spectator slot…",
      canRetry: false,
    };
  }
  if (!hasOpenParentLink()) {
    return { status: "reconnecting", message: "Connecting to the host…", canRetry: false };
  }
  return { status: "loading", message: "Waiting for the replay stream…", canRetry: false };
}

function overlayInfo(status, errorText) {
  if (errorText) {
    return { text: errorText, sub: "Press Retry to try again.", busy: false };
  }
  switch (status.status) {
    case "connecting":
      return { text: "Connecting to the room…", sub: "Joining the spectator lobby.", busy: true };
    case "waiting":
      if (waitingForDisplay) {
        return {
          text: "Waiting for the display to connect…",
          sub: "This page will join automatically once the host is live.",
          busy: true,
        };
      }
      if (displayDisconnected) {
        return {
          text: "Display disconnected",
          sub: "Waiting for the display to return…",
          busy: true,
        };
      }
      return {
        text: "Waiting for a host connection…",
        sub: "The room is open; waiting for the host to assign a stream slot.",
        busy: true,
      };
    case "reconnecting":
      return {
        text: "Reconnecting to the host…",
        sub: "Keeping your place in the spectator tree.",
        busy: true,
      };
    case "loading":
      return {
        text: "Replaying the session…",
        sub: sim.log
          ? `${gameTitleFor(sim.header?.gameId)} · ${sim.log.events.length} events`
          : "",
        busy: true,
      };
    case "resyncing":
      return { text: "Resyncing replay…", sub: "Requesting a fresh session log from the host.", busy: true };
    case "live":
      return { text: "Loading game view…", sub: "", busy: true };
    default:
      return { text: status.message || "Waiting…", sub: "", busy: true };
  }
}

function setTextIfChanged(node, text) {
  if (node && node.textContent !== text) node.textContent = text;
}

function setAttrIfChanged(node, name, value) {
  if (node && node.getAttribute(name) !== value) node.setAttribute(name, value);
}

function updateUi(force = false) {
  const status = computeStatus();
  const errorText = activeError();
  const displayState = getDisplayState();
  const stateName = typeof displayState?.state === "string" ? displayState.state : "";
  const rawScore =
    displayState && Number.isFinite(Number(displayState.score))
      ? Math.floor(Number(displayState.score))
      : sim.lastSync?.score ?? 0;
  const label =
    typeof displayState?.label === "string" && displayState.label
      ? displayState.label
      : typeof displayState?.message === "string"
        ? displayState.message
        : "";
  const title = activeTitle();
  const spectatorCount = participants.filter((p) => p.role === "spectator").length;
  const parentId = assignment?.parentId || "";
  const childList = assignment?.children || [];
  const roleText = you
    ? `Spectator ${you.id}${parentId ? ` · via ${parentId}` : ""}${childList.length ? ` · relay ${childList.length}` : ""}`
    : "—";
  const streamText = sim.loading
    ? "Replaying…"
    : sim.ready
      ? `tick ${sim.nextTick} · ${sim.log?.events?.length ?? 0} events${childList.length ? ` · ${childList.length} relay` : ""}`
      : "No signal yet";

  const signature = [
    status.status,
    status.message,
    errorText || "",
    status.canRetry ? "1" : "0",
    title,
    stateName,
    String(rawScore),
    label,
    String(spectatorCount),
    roleText,
    streamText,
    sim.ready && sim.sessionFrames > 0 ? "frame" : "noframe",
    String(sim.nextTick),
    String(sim.knownHostTick),
    roomCode,
  ].join("|");
  if (!force && signature === lastUiSignature) return;
  lastUiSignature = signature;

  setAttrIfChanged(els.app, "data-status", status.status);
  setAttrIfChanged(els.app, "data-game-id", sim.header?.gameId || roomGameId || "");
  setAttrIfChanged(els.app, "data-spectator-id", you?.id || "");
  setAttrIfChanged(els.app, "data-parent", parentId);
  setAttrIfChanged(els.app, "data-children", childList.join(","));
  setAttrIfChanged(els.app, "data-tick", String(sim.nextTick));
  setAttrIfChanged(els.app, "data-host-tick", String(sim.knownHostTick));
  setAttrIfChanged(els.app, "data-spectators", String(spectatorCount));

  setAttrIfChanged(els.statusPill, "data-state", status.status);
  setTextIfChanged(els.statusText, status.message);

  setTextIfChanged(els.title, title);
  if (document.title !== `${title} — Spectator — Lodalite`) {
    document.title = `${title} — Spectator — Lodalite`;
  }

  if (stateName) {
    els.stateBadge.hidden = false;
    setAttrIfChanged(els.stateBadge, "data-state", stateName);
    setTextIfChanged(els.stateBadge, stateName.toUpperCase());
  } else {
    els.stateBadge.hidden = true;
    setTextIfChanged(els.stateBadge, "");
  }

  setTextIfChanged(els.score, String(rawScore));
  if (label) {
    els.labelSlot.hidden = false;
    setTextIfChanged(els.label, label);
  } else {
    els.labelSlot.hidden = true;
    setTextIfChanged(els.label, "");
  }

  setTextIfChanged(els.roomCode, roomCode || "—");
  setTextIfChanged(els.spectators, String(spectatorCount));
  setTextIfChanged(els.role, roleText);
  setTextIfChanged(els.streamInfo, streamText);

  if (errorText) {
    els.errorBanner.hidden = false;
    setTextIfChanged(els.errorText, errorText);
    els.retry.hidden = !status.canRetry;
  } else {
    els.errorBanner.hidden = true;
    setTextIfChanged(els.errorText, "");
    els.retry.hidden = true;
  }

  const showFrame =
    sim.ready &&
    sim.instance &&
    sim.sessionFrames > 0 &&
    !sim.loading &&
    !errorText &&
    sim.resync.unavailable == null;
  if (showFrame) {
    els.overlay.hidden = true;
  } else {
    const info = overlayInfo(status, errorText);
    els.overlay.hidden = false;
    setAttrIfChanged(els.overlay, "data-busy", info.busy ? "true" : "false");
    setTextIfChanged(els.overlayText, info.text);
    setTextIfChanged(els.overlaySub, info.sub || "");
  }
}

// ---------------------------------------------------------------------------
// Retry / test hooks
// ---------------------------------------------------------------------------

function retryAction() {
  if (roomError) {
    roomError = null;
    wsFatalReset();
    wsReconnectAttempts = 0;
    connectWorker();
    return;
  }
  if (sim.resync.unavailable) {
    sim.resync.unavailable = null;
    sim.resync.attempts = 0;
  }
  if (sessionError) {
    sessionError = null;
    sim.error = null;
  }
  if (assignment?.parentId && links.get(assignment.parentId)?.open) {
    sim.resync.attempts = 0;
    requestResync("retry", { force: true });
    return;
  }
  if (wsOpen) {
    if (assignment?.parentId) {
      ensureLink(assignment.parentId, "parent", { force: true });
    }
    kickParentRetry(NEED_PARENT_BASE_MS);
    updateUi(true);
    return;
  }
  wsReconnectAttempts = 0;
  connectWorker();
}

function wsFatalReset() {
  if (wsRetryTimer) {
    clearTimeout(wsRetryTimer);
    wsRetryTimer = null;
  }
}

function normalizeBytesInput(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  if (Array.isArray(input)) return Uint8Array.from(input);
  return null;
}

function getTestState() {
  const displayState = getDisplayState();
  const status = computeStatus();
  return {
    status: status.status,
    statusMessage: status.message,
    error: activeError(),
    roomCode,
    wireUrl,
    you: you ? { ...you } : null,
    spectatorId: you?.id || null,
    participants: participants.map((p) => ({ ...p })),
    spectators: participants.filter((p) => p.role === "spectator").length,
    room: {
      joined: roomJoined,
      gameId: roomGameId,
      title: roomGameId ? gameTitleFor(roomGameId) : null,
      displayConnected: participantsSet.has("display"),
      displayDisconnected,
    },
    connection: {
      open: wsOpen,
      wsState: ws ? ["connecting", "open", "closing", "closed"][ws.readyState] || "unknown" : "none",
      attempts: wsReconnectAttempts,
      everConnected: wsEverConnected,
      waitingForDisplay,
    },
    tree: assignment
      ? {
          rootId: assignment.rootId,
          parentId: assignment.parentId,
          children: [...assignment.children],
          updatedAt: assignment.updatedAt,
          version: assignment.version,
        }
      : null,
    parentId: assignment?.parentId ?? null,
    children: assignment ? [...assignment.children] : [],
    treeAssignment: assignment
      ? {
          rootId: assignment.rootId,
          parentId: assignment.parentId,
          children: [...assignment.children],
        }
      : null,
    renderedFrameCount: renderedFrameCount,
    logInfo: safeLogSummary(sim.log),
    links: [...links.values()].map((record) => ({
      peerId: record.peerId,
      role: record.role,
      initiator: record.initiator,
      open: record.open,
      state: record.link?.getState?.() ?? record.state,
      assigned: record.assigned,
      lazy: record.lazy,
      createdAt: record.createdAt,
    })),
    parentLinkOpen: hasOpenParentLink(),
    pendingSignals: Object.fromEntries(
      [...pendingSignals.entries()].map(([peerId, list]) => [peerId, list.length]),
    ),
    pendingBatches: pendingBatches.length,
    game: {
      id: sim.header?.gameId ?? null,
      title: activeTitle(),
      moduleVersion: sim.header?.moduleVersion ?? null,
      moduleHash: sim.header?.moduleHash ?? null,
      moduleUrl: sim.moduleInfo.url,
      moduleLoaded: sim.moduleInfo.loaded,
      seed: sim.header?.seed ?? null,
      playerCount: sim.log?.playerCount ?? null,
      progress: sim.header?.progress ?? null,
      checkpoint: sim.header?.checkpoint ?? null,
      events: sim.log?.events?.length ?? 0,
    },
    session: {
      loading: sim.loading,
      ready: sim.ready,
      halted: sim.halted,
      error: sim.error,
      tick: sim.nextTick,
      nextTick: sim.nextTick,
      hostTick: sim.knownHostTick,
      syncOffset: sim.syncOffset,
      targetStepsAtLoad: sim.targetStepsAtLoad,
      events: sim.log?.events?.length ?? 0,
      currentHash: currentStateHash(),
      sessionHash: sim.log ? safeSessionHash(sim.log) : null,
      lastSync: sim.lastSync ? { ...sim.lastSync } : null,
      verifyPending: sim.verify ? { ...sim.verify } : null,
      resyncPending: sim.resync.pending,
      resyncAttempts: sim.resync.attempts,
      resyncUnavailable: sim.resync.unavailable,
      logSummary: safeLogSummary(sim.log),
    },
    tick: sim.nextTick,
    hostTick: sim.knownHostTick,
    log: safeLogSummary(sim.log),
    logEvents: sim.log ? sim.log.events.length : 0,
    module: {
      gameId: sim.header?.gameId ?? null,
      url: sim.moduleInfo.url,
      loaded: sim.moduleInfo.loaded,
      version: sim.moduleInfo.version,
    },
    simState: displayState ? { ...displayState } : null,
    state: displayState?.state ?? null,
    score:
      displayState && Number.isFinite(Number(displayState.score))
        ? Math.floor(Number(displayState.score))
        : sim.lastSync?.score ?? null,
    label: displayState?.label ?? "",
    renderedFrames: renderedFrameCount,
    sessionFrames: sim.sessionFrames,
    lastRenderAt,
    visible: !document.hidden,
    canvas: els.canvas
      ? {
          width: els.canvas.width,
          height: els.canvas.height,
          logicalWidth: VIRTUAL_WIDTH,
          logicalHeight: VIRTUAL_HEIGHT,
        }
      : null,
  };
}

function safeSessionHash(log) {
  try {
    return sessionHash(log);
  } catch {
    return null;
  }
}

window.__WATCH_TEST__ = {
  getState: getTestState,
  getLog: () => sim.log,
  getTree: () =>
    assignment
      ? {
          rootId: assignment.rootId,
          parentId: assignment.parentId,
          children: [...assignment.children],
        }
      : null,
  getLinks: () =>
    [...links.values()].map((record) => ({
      peerId: record.peerId,
      role: record.role,
      open: record.open,
      state: record.link?.getState?.() ?? record.state,
    })),
  retry: retryAction,
  requestResync: (reason) => {
    sim.resync.attempts = 0;
    requestResync(reason || "manual", { force: true });
  },
  injectLateJoin: (payload) => applyLateJoin(payload, null, "inject"),
  injectBatch: (input) => {
    const bytes = normalizeBytesInput(input);
    if (!bytes) return false;
    return processIncomingBatch(bytes, { forward: false });
  },
  injectSync: (message) => handleSyncMessage(message, { forward: false }),
};

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

if (els.retry) els.retry.addEventListener("click", retryAction);

document.addEventListener("visibilitychange", () => {
  lastRafTs = 0;
  accumulator = 0;
  if (!document.hidden) {
    needsRender = true;
    updateUi(true);
  }
});

requestAnimationFrame(rafLoop);

if (!roomCode) {
  roomError = "No room code provided. Open the spectator link from the display.";
  updateUi(true);
} else {
  updateUi(true);
  connectWorker();
}
