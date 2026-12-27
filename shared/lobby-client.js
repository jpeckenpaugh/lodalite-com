// Shared Arcade Lobby WebSocket client.
// Browser ES module (also importable in pure Node tests). Connects to the
// LobbyRoom Durable Object at /ws/lobby, sends hello + presence, keeps presence
// alive with a heartbeat while open, and reconnects with bounded backoff.
// Server pushes are the only update source: no polling requests are made.

import { getPlayerIdentity } from "./player-identity.js";

export const LOBBY_WS_PATH = "/ws/lobby";
export const DEFAULT_LOCAL_WIRE_URL = "ws://localhost:8787";
export const DEFAULT_PROD_WIRE_URL = "wss://wire.lodalite.com";
export const DEFAULT_HEARTBEAT_MS = 20000;
export const DEFAULT_RECONNECT_BASE_MS = 1000;
export const DEFAULT_RECONNECT_MAX_MS = 15000;

const WS_CONNECTING = 0;
const WS_OPEN = 1;
const WS_CLOSING = 2;

function isLocalHost(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname === "[::1]"
  );
}

function safeLocation() {
  try {
    if (typeof globalThis !== "undefined" && globalThis.location) {
      return globalThis.location;
    }
  } catch {
    // Ignore inaccessible location.
  }
  return { search: "", hostname: "" };
}

function locationSearch(location) {
  try {
    return location && typeof location.search === "string" ? location.search : "";
  } catch {
    return "";
  }
}

function locationHostname(location) {
  try {
    return location && typeof location.hostname === "string" ? location.hostname : "";
  } catch {
    return "";
  }
}

// Returns the raw `?wire=` override from the current location, or "".
export function getWireParam(location = safeLocation()) {
  try {
    const value = new URLSearchParams(locationSearch(location)).get("wire");
    return typeof value === "string" ? value.trim() : "";
  } catch {
    return "";
  }
}

// Consumer helper for controller/watch links: returns the wire override value
// (if any) that should be forwarded as `?wire=...` so the next page talks to the
// same Worker. Returns "" when the default wire endpoint applies.
export function wireParamForNavigation(location = safeLocation()) {
  return getWireParam(location);
}

// Normalize a wire base/URL: accepts ws/wss/http/https (and bare host:port),
// converts http(s) -> ws(s), strips trailing slashes and query/hash.
// Returns "" for unusable input.
export function normalizeWireUrl(raw) {
  const input = String(raw ?? "").trim();
  if (!input) return "";
  let candidate = input;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
    candidate = `ws://${candidate.replace(/^\/+/, "")}`;
  }
  try {
    const url = new URL(candidate);
    if (url.protocol === "http:") url.protocol = "ws:";
    else if (url.protocol === "https:") url.protocol = "wss:";
    if (url.protocol !== "ws:" && url.protocol !== "wss:") return "";
    const pathname = url.pathname.replace(/\/+$/, "");
    return `${url.protocol}//${url.host}${pathname}`;
  } catch {
    return "";
  }
}

// Resolve the Worker wire base URL (scheme + host + optional path, no /ws/lobby).
// Precedence: explicit wireUrl argument, `?wire=` override, localhost default,
// production wss://wire.lodalite.com.
export function resolveWireBase(location = safeLocation(), wireUrl = undefined) {
  if (wireUrl !== undefined && wireUrl !== null && String(wireUrl).trim() !== "") {
    const normalized = normalizeWireUrl(wireUrl);
    if (normalized) return normalized;
  }
  const override = getWireParam(location);
  if (override) {
    const normalized = normalizeWireUrl(override);
    if (normalized) return normalized;
  }
  const hostname = locationHostname(location);
  if (isLocalHost(hostname)) return DEFAULT_LOCAL_WIRE_URL;
  return DEFAULT_PROD_WIRE_URL;
}

// Alias used by consumers that need the lobby/wire base for navigation.
export function lobbyWireBase(location = safeLocation(), wireUrl = undefined) {
  return resolveWireBase(location, wireUrl);
}

export function lobbyUrlFromBase(base) {
  const trimmed = String(base || "").replace(/\/+$/, "");
  if (trimmed.endsWith(LOBBY_WS_PATH)) return trimmed;
  return `${trimmed}${LOBBY_WS_PATH}`;
}

export function resolveLobbyWireUrl(location = safeLocation(), wireUrl = undefined) {
  return lobbyUrlFromBase(resolveWireBase(location, wireUrl));
}

// ---------------------------------------------------------------------------
// Normalization helpers for server frames and state.

function asString(value, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function asNumber(value, fallback = 0) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asBoolean(value, fallback = false) {
  return typeof value === "boolean" ? value : fallback;
}

function normalizePresenceFields(raw) {
  let view = "home";
  let gameId = "";
  let tableCode = "";
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const nextView = asString(raw.view).trim();
    if (nextView) view = nextView.slice(0, 32);
    if (typeof raw.gameId === "string") gameId = raw.gameId.trim().slice(0, 64);
    else if (raw.gameId === null) gameId = "";
    if (typeof raw.tableCode === "string") tableCode = raw.tableCode.trim().slice(0, 32);
    else if (raw.tableCode === null) tableCode = "";
  }
  return { view, gameId, tableCode };
}

function normalizePlayer(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const playerId = asString(raw.playerId).trim();
  if (!playerId) return null;
  return {
    playerId,
    nickname: asString(raw.nickname),
    view: asString(raw.view, "home") || "home",
    gameId: asString(raw.gameId),
    tableCode: asString(raw.tableCode),
  };
}

function normalizeYou(raw, identity, presence) {
  const player = normalizePlayer(raw);
  if (player) return player;
  const you = {
    playerId: identity.playerId,
    nickname: identity.nickname,
    view: presence.view,
    gameId: presence.gameId,
    tableCode: presence.tableCode,
  };
  return you;
}

function normalizeTable(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const code = asString(raw.code).trim();
  if (!code) return null;
  return {
    code,
    gameId: asString(raw.gameId),
    gameTitle: asString(raw.gameTitle),
    mode: asString(raw.mode),
    maxControllers: asNumber(raw.maxControllers, 1),
    hostPlayerId: asString(raw.hostPlayerId),
    hostName: asString(raw.hostName),
    allowSpectators: asBoolean(raw.allowSpectators, true),
    status: asString(raw.status, "open") || "open",
    seat2Connected: asBoolean(raw.seat2Connected, false),
    spectatorCount: Math.max(0, asNumber(raw.spectatorCount, 0)),
    public: asBoolean(raw.public, true),
    updatedAt: asNumber(raw.updatedAt, 0),
    createdAt: asNumber(raw.createdAt, 0),
  };
}

function normalizeInvite(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = asString(raw.id).trim() || asString(raw.inviteId).trim();
  if (!id) return null;
  return {
    id,
    fromPlayerId: asString(raw.fromPlayerId),
    fromName: asString(raw.fromName),
    targetPlayerId: asString(raw.targetPlayerId),
    targetName: asString(raw.targetName),
    code: asString(raw.code),
    gameId: asString(raw.gameId),
    gameTitle: asString(raw.gameTitle),
    role: asString(raw.role),
    createdAt: asNumber(raw.createdAt, 0),
    expiresAt: asNumber(raw.expiresAt, 0),
  };
}

function normalizeLobby(frame, identity, presence) {
  const you = normalizeYou(frame.you, identity, presence);
  const players = [];
  if (Array.isArray(frame.players)) {
    for (const item of frame.players) {
      const player = normalizePlayer(item);
      if (player) players.push(player);
    }
  }
  const tables = [];
  if (Array.isArray(frame.tables)) {
    for (const item of frame.tables) {
      const table = normalizeTable(item);
      if (table) tables.push(table);
    }
  }
  const invites = [];
  if (Array.isArray(frame.invites)) {
    for (const item of frame.invites) {
      const invite = normalizeInvite(item);
      if (invite) invites.push(invite);
    }
  }
  const serverTime = asNumber(frame.serverTime, 0);
  return { you, players, tables, invites, serverTime };
}

function normalizeIdentity(raw) {
  let fallback;
  try {
    fallback = getPlayerIdentity();
  } catch {
    fallback = { playerId: "fallback-player-0000", nickname: "Player", color: "#4dabf7" };
  }
  if (!raw || typeof raw !== "object") return fallback;
  const playerId = asString(raw.playerId).trim() || fallback.playerId;
  const nickname = asString(raw.nickname).trim() || fallback.nickname;
  const color = asString(raw.color).trim() || fallback.color;
  return { playerId, nickname, color };
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function createLobbyClient(options = {}) {
  const {
    identity: identityOption,
    wireUrl: wireUrlOption,
    WebSocketImpl: WebSocketOption,
    onState,
    onLobby,
    onInvite,
    onInviteResolved,
    onError,
    heartbeatMs = DEFAULT_HEARTBEAT_MS,
    reconnect = true,
    // Optional overrides, primarily for tests.
    reconnectBaseMs = DEFAULT_RECONNECT_BASE_MS,
    reconnectMaxMs = DEFAULT_RECONNECT_MAX_MS,
    location: locationOption,
  } = options || {};

  const identity = normalizeIdentity(identityOption);
  const heartbeatIntervalMs =
    Number.isFinite(Number(heartbeatMs)) && Number(heartbeatMs) >= 0
      ? Number(heartbeatMs)
      : DEFAULT_HEARTBEAT_MS;
  const reconnectBase =
    Number.isFinite(Number(reconnectBaseMs)) && Number(reconnectBaseMs) > 0
      ? Number(reconnectBaseMs)
      : DEFAULT_RECONNECT_BASE_MS;
  const reconnectMax =
    Number.isFinite(Number(reconnectMaxMs)) && Number(reconnectMaxMs) > 0
      ? Math.max(reconnectBase, Number(reconnectMaxMs))
      : DEFAULT_RECONNECT_MAX_MS;

  const presence = { view: "home", gameId: "", tableCode: "" };

  const state = {
    connected: false,
    status: "idle", // idle | connecting | connected | reconnecting | closed
    you: null,
    players: [],
    tables: [],
    invites: [],
    error: "",
    lastUpdate: 0,
    serverTime: 0,
  };

  let socket = null;
  let generation = 0;
  let manuallyClosed = true;
  let heartbeatTimer = null;
  let reconnectTimer = null;
  let reconnectAttempt = 0;

  function snapshot() {
    return {
      connected: state.connected,
      status: state.status,
      you: state.you ? { ...state.you } : null,
      players: state.players.map((p) => ({ ...p })),
      tables: state.tables.map((t) => ({ ...t })),
      invites: state.invites.map((i) => ({ ...i })),
      error: state.error,
      lastUpdate: state.lastUpdate,
    };
  }

  function safeCall(callback, value) {
    if (typeof callback !== "function") return;
    try {
      callback(value);
    } catch (error) {
      console.error("[lodalite] lobby listener failed", error);
    }
  }

  function touch() {
    state.lastUpdate = Date.now();
  }

  function emitState() {
    touch();
    safeCall(onState, snapshot());
  }

  function currentSocketOpen() {
    return Boolean(socket && socket.readyState === WS_OPEN);
  }

  function resolveSocketUrl() {
    const location = locationOption !== undefined ? locationOption : safeLocation();
    const explicit = wireUrlOption;
    return resolveLobbyWireUrl(location, explicit);
  }

  function socketSendRaw(encoded) {
    if (!currentSocketOpen()) return false;
    try {
      socket.send(encoded);
      return true;
    } catch {
      return false;
    }
  }

  function send(message) {
    if (typeof message === "string") return socketSendRaw(message);
    if (!isPlainObject(message)) return false;
    let encoded;
    try {
      encoded = JSON.stringify(message);
    } catch {
      return false;
    }
    return socketSendRaw(encoded);
  }

  function presenceFrame() {
    return {
      type: "presence",
      view: presence.view,
      gameId: presence.gameId,
      tableCode: presence.tableCode,
    };
  }

  function sendPresenceNow() {
    return send(presenceFrame());
  }

  function sendHello() {
    return send({
      type: "hello",
      playerId: identity.playerId,
      nickname: identity.nickname,
      color: identity.color,
      view: presence.view,
    });
  }

  function clearHeartbeat() {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  }

  function startHeartbeat(forGeneration, forSocket) {
    clearHeartbeat();
    if (!(heartbeatIntervalMs > 0)) return;
    heartbeatTimer = setInterval(() => {
      if (forGeneration !== generation || socket !== forSocket || !currentSocketOpen()) {
        clearHeartbeat();
        return;
      }
      sendPresenceNow();
    }, heartbeatIntervalMs);
    // Avoid keeping Node test processes alive because of the heartbeat.
    if (heartbeatTimer && typeof heartbeatTimer.unref === "function") {
      heartbeatTimer.unref();
    }
  }

  function clearReconnectTimer() {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function detachSocket(target) {
    if (!target) return;
    target.onopen = null;
    target.onmessage = null;
    target.onerror = null;
    target.onclose = null;
    try {
      if (
        target.readyState === WS_CONNECTING ||
        target.readyState === WS_OPEN ||
        target.readyState === WS_CLOSING
      ) {
        target.close(1000, "client closing");
      }
    } catch {
      // Ignore close errors on sockets that never opened.
    }
  }

  function scheduleReconnect(forGeneration) {
    if (!reconnect || manuallyClosed) return;
    if (forGeneration !== generation) return;
    clearReconnectTimer();
    const delay = Math.min(reconnectMax, reconnectBase * 2 ** Math.min(reconnectAttempt, 8));
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (forGeneration !== generation || manuallyClosed) return;
      openSocket();
    }, delay);
    if (reconnectTimer && typeof reconnectTimer.unref === "function") {
      reconnectTimer.unref();
    }
  }

  function handleOpen(ws, forGeneration) {
    if (forGeneration !== generation || socket !== ws) return;
    state.connected = true;
    state.status = "connected";
    state.error = "";
    reconnectAttempt = 0;
    state.you = {
      playerId: identity.playerId,
      nickname: identity.nickname,
      view: presence.view,
      gameId: presence.gameId,
      tableCode: presence.tableCode,
    };
    sendHello();
    sendPresenceNow();
    startHeartbeat(forGeneration, ws);
    emitState();
  }

  function upsertInvite(invite) {
    const index = state.invites.findIndex((item) => item.id === invite.id);
    if (index >= 0) {
      const next = state.invites.slice();
      next[index] = invite;
      state.invites = next;
    } else {
      state.invites = [...state.invites, invite];
    }
  }

  function handleLobbyFrame(frame) {
    const normalized = normalizeLobby(frame, identity, presence);
    state.you = normalized.you;
    state.players = normalized.players;
    state.tables = normalized.tables;
    state.invites = normalized.invites;
    state.serverTime = normalized.serverTime;
    state.error = "";
    touch();
    const lobby = {
      you: { ...state.you },
      players: state.players.map((p) => ({ ...p })),
      tables: state.tables.map((t) => ({ ...t })),
      invites: state.invites.map((i) => ({ ...i })),
      serverTime: state.serverTime,
    };
    safeCall(onLobby, lobby);
    safeCall(onState, snapshot());
  }

  function handleResolved(frame, forcedStatus) {
    const nested = isPlainObject(frame.invite) ? normalizeInvite(frame.invite) : null;
    const inviteId =
      asString(frame.inviteId).trim() ||
      asString(frame.id).trim() ||
      (nested ? nested.id : "");
    if (!inviteId) return;
    const existing = state.invites.find((item) => item.id === inviteId) || null;
    state.invites = state.invites.filter((item) => item.id !== inviteId);
    const status =
      forcedStatus ||
      asString(frame.status).trim() ||
      (frame.accepted === true ? "accepted" : frame.declined === true ? "declined" : "resolved");
    const resolution = {
      ...frame,
      inviteId,
      invite: nested || existing,
      status,
    };
    touch();
    safeCall(onInviteResolved, resolution);
    safeCall(onState, snapshot());
  }

  function handleMessage(raw) {
    let frame = raw;
    if (typeof raw === "string") {
      try {
        frame = JSON.parse(raw);
      } catch {
        return;
      }
    }
    if (!isPlainObject(frame) || typeof frame.type !== "string") return;

    switch (frame.type) {
      case "lobby": {
        handleLobbyFrame(frame);
        break;
      }
      case "invite": {
        const invite = normalizeInvite(frame.invite ?? frame);
        if (!invite) break;
        upsertInvite(invite);
        touch();
        safeCall(onInvite, { ...invite });
        safeCall(onState, snapshot());
        break;
      }
      case "invited": {
        const invite = normalizeInvite(frame.invite ?? frame);
        if (!invite) break;
        upsertInvite(invite);
        touch();
        safeCall(onState, snapshot());
        break;
      }
      case "inviteResolved": {
        handleResolved(frame, "");
        break;
      }
      case "inviteExpired": {
        handleResolved(frame, "expired");
        break;
      }
      case "error": {
        const message =
          asString(frame.error).trim() ||
          asString(frame.message).trim() ||
          (typeof frame.error === "string" && frame.error) ||
          "Lobby error";
        state.error = message;
        touch();
        safeCall(onError, message);
        safeCall(onState, snapshot());
        break;
      }
      case "pong": {
        break;
      }
      default:
        break;
    }
  }

  function handleClose(ws, forGeneration, event) {
    if (forGeneration !== generation || socket !== ws) return;
    socket = null;
    clearHeartbeat();
    state.connected = false;
    state.you = null;
    const closeCode = event && typeof event.code === "number" ? event.code : 0;
    if (manuallyClosed) {
      state.status = "closed";
      emitState();
      return;
    }
    state.status = reconnect ? "reconnecting" : "closed";
    if (!state.error) {
      state.error = `Connection closed${closeCode ? ` (${closeCode})` : ""}`;
    }
    emitState();
    if (reconnect) scheduleReconnect(forGeneration);
  }

  function failOpen(message) {
    state.connected = false;
    state.status = "closed";
    state.error = message;
    touch();
    safeCall(onError, message);
    safeCall(onState, snapshot());
  }

  function openSocket() {
    const Impl =
      WebSocketOption !== undefined
        ? WebSocketOption
        : typeof globalThis.WebSocket === "function"
          ? globalThis.WebSocket
          : null;
    if (typeof Impl !== "function") {
      failOpen("WebSocket unavailable");
      return;
    }
    let url;
    try {
      url = resolveSocketUrl();
    } catch {
      failOpen("Invalid wire URL");
      return;
    }
    if (!url) {
      failOpen("Invalid wire URL");
      return;
    }
    let next;
    try {
      next = new Impl(url);
    } catch {
      failOpen("Could not open the lobby connection");
      if (reconnect && !manuallyClosed) scheduleReconnect(generation);
      return;
    }
    const forGeneration = generation;
    socket = next;
    if (!state.connected) {
      state.status = "connecting";
      touch();
      safeCall(onState, snapshot());
    }

    next.onopen = () => handleOpen(next, forGeneration);
    next.onmessage = (event) => {
      if (forGeneration !== generation || socket !== next) return;
      const data = event && typeof event === "object" ? event.data : event;
      if (typeof data !== "string" && !isPlainObject(data)) return;
      handleMessage(data);
    };
    next.onerror = () => {
      if (forGeneration !== generation || socket !== next) return;
      if (!state.error) state.error = "Connection error";
      touch();
      safeCall(onState, snapshot());
    };
    next.onclose = (event) => handleClose(next, forGeneration, event);
  }

  function connect() {
    if (!manuallyClosed && socket && (socket.readyState === WS_CONNECTING || socket.readyState === WS_OPEN)) {
      return;
    }
    manuallyClosed = false;
    clearReconnectTimer();
    reconnectAttempt = 0;
    generation += 1;
    if (socket) {
      const previous = socket;
      socket = null;
      detachSocket(previous);
    }
    clearHeartbeat();
    state.error = "";
    state.status = "connecting";
    emitState();
    openSocket();
  }

  function close() {
    manuallyClosed = true;
    generation += 1;
    clearReconnectTimer();
    clearHeartbeat();
    if (socket) {
      const previous = socket;
      socket = null;
      detachSocket(previous);
    }
    state.connected = false;
    state.status = "closed";
    state.you = null;
    state.players = [];
    state.tables = [];
    state.invites = [];
    state.error = "";
    state.serverTime = 0;
    emitState();
  }

  function isConnected() {
    return Boolean(state.connected && currentSocketOpen());
  }

  function getState() {
    return snapshot();
  }

  function setPresence(partial = {}) {
    if (isPlainObject(partial)) {
      if (typeof partial.view === "string") {
        const view = partial.view.trim();
        if (view) presence.view = view.slice(0, 32);
      }
      if (typeof partial.gameId === "string") {
        presence.gameId = partial.gameId.trim().slice(0, 64);
      } else if (partial.gameId === null) {
        presence.gameId = "";
      }
      if (typeof partial.tableCode === "string") {
        presence.tableCode = partial.tableCode.trim().slice(0, 32);
      } else if (partial.tableCode === null) {
        presence.tableCode = "";
      }
    }
    if (state.you) {
      state.you = {
        ...state.you,
        view: presence.view,
        gameId: presence.gameId,
        tableCode: presence.tableCode,
      };
    }
    if (currentSocketOpen()) {
      sendPresenceNow();
      if (heartbeatTimer === null) {
        startHeartbeat(generation, socket);
      }
    }
    emitState();
    return { ...presence };
  }

  function getPresence() {
    return { ...presence };
  }

  function registerTable(table) {
    if (!isPlainObject(table)) return false;
    return send({ type: "registerTable", table });
  }

  function updateTable(table) {
    if (!isPlainObject(table)) return false;
    return send({ type: "updateTable", table });
  }

  function unregisterTable(code) {
    if (typeof code !== "string" || !code.trim()) return false;
    return send({ type: "unregisterTable", code: code.trim() });
  }

  function invite(targetPlayerId, code, role) {
    if (typeof targetPlayerId !== "string" || !targetPlayerId.trim()) return false;
    if (typeof code !== "string" || !code.trim()) return false;
    const frame = {
      type: "invite",
      targetPlayerId: targetPlayerId.trim(),
      code: code.trim(),
    };
    if (typeof role === "string" && role.trim()) frame.role = role.trim();
    return send(frame);
  }

  function acceptInvite(inviteId) {
    if (typeof inviteId !== "string" || !inviteId.trim()) return false;
    return send({ type: "acceptInvite", inviteId: inviteId.trim() });
  }

  function declineInvite(inviteId) {
    if (typeof inviteId !== "string" || !inviteId.trim()) return false;
    return send({ type: "declineInvite", inviteId: inviteId.trim() });
  }

  function resync() {
    return send({ type: "resync" });
  }

  return {
    connect,
    close,
    isConnected,
    getState,
    getPresence,
    setPresence,
    registerTable,
    updateTable,
    unregisterTable,
    invite,
    acceptInvite,
    declineInvite,
    resync,
    send,
  };
}

export default createLobbyClient;
