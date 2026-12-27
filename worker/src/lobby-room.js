// Lodalite.com Arcade Lobby Durable Object.
// One global instance (named "global") holds ephemeral presence, public table
// summaries, and short-lived invites. State is in-memory only: eviction or a
// deploy resets the lobby. Traffic is push-driven over /ws/lobby; there is no
// game/replay/WebRTC relay here.

import { CLOSE_CODE, isValidGameId, randomToken } from "./util.js";

const PLAYER_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
const TABLE_CODE_PATTERN = /^[A-Z0-9]{4,12}$/;
const NICKNAME_MAX_LENGTH = 24;
const GAME_TITLE_MAX_LENGTH = 64;
const VIEWS = new Set(["home", "lobby", "game", "table", "watch"]);
const TABLE_MODES = new Set(["1p", "2p"]);
const TABLE_STATUSES = new Set(["waiting", "playing", "finished"]);
const INVITE_ROLES = new Set(["seat2", "watch"]);

export const MAX_LOBBY_PLAYERS = 200;
export const MAX_TABLES_PER_HOST = 8;
export const MAX_LOBBY_TABLES = 500;
export const MAX_LOBBY_INVITES = 500;
export const DEFAULT_LOBBY_STALE_MS = 55_000;
export const DEFAULT_INVITE_TTL_MS = 30_000;
export const DEFAULT_HELLO_TIMEOUT_MS = 10_000;
export const INVITE_RATE_LIMIT = 10;
export const INVITE_RATE_WINDOW_MS = 60_000;

function jsonResponse(data, status = 200, extraHeaders = undefined) {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isWebSocketUpgrade(request) {
  const upgrade = request.headers.get("Upgrade");
  return typeof upgrade === "string" && upgrade.toLowerCase() === "websocket";
}

function parseJsonFrame(data) {
  if (typeof data !== "string") return null;
  let parsed;
  try {
    parsed = JSON.parse(data);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;
  if (typeof parsed.type !== "string") return null;
  return parsed;
}

function sendJson(ws, payload) {
  if (!ws) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function envNumber(env, key, fallback) {
  const raw = env && env[key];
  if (raw === undefined || raw === null || raw === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export function isValidLobbyPlayerId(value) {
  return typeof value === "string" && PLAYER_ID_PATTERN.test(value);
}

export function sanitizeNickname(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NICKNAME_MAX_LENGTH)
    .trim();
}

export function sanitizeGameTitle(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, GAME_TITLE_MAX_LENGTH)
    .trim();
}

export function normalizeTableCode(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase();
}

export function isValidTableCode(value) {
  return typeof value === "string" && TABLE_CODE_PATTERN.test(value);
}

function normalizeView(value) {
  return typeof value === "string" && VIEWS.has(value) ? value : null;
}

function sanitizeColor(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9#(),.% _-]{1,32}$/.test(trimmed)) return null;
  return trimmed;
}

export class LobbyRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.players = new Map(); // playerId -> player record
    this.tables = new Map(); // table code -> table record
    this.invites = new Map(); // invite id -> invite record
    this.socketToPlayer = new WeakMap(); // ws -> playerId (authenticated sockets)
    this.pendingSockets = new Map(); // ws -> hello deadline
    this.inviteHistory = new Map(); // playerId -> [timestamps] (last minute)
    this.alarmAt = null;
  }

  staleMs() {
    return envNumber(this.env, "LOBBY_STALE_MS", DEFAULT_LOBBY_STALE_MS);
  }

  inviteTtlMs() {
    return envNumber(this.env, "LOBBY_INVITE_TTL_MS", DEFAULT_INVITE_TTL_MS);
  }

  helloTimeoutMs() {
    return envNumber(this.env, "LOBBY_HELLO_TIMEOUT_MS", DEFAULT_HELLO_TIMEOUT_MS);
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/ws/lobby") return this.handleLobbySocket(request);
      return jsonResponse({ error: "not found" }, 404);
    } catch {
      return jsonResponse({ error: "internal error" }, 500);
    }
  }

  handleLobbySocket(request) {
    if (request.method !== "GET") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "GET" });
    }
    if (!isWebSocketUpgrade(request)) {
      return jsonResponse({ error: "expected websocket upgrade" }, 426);
    }

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();

    const now = Date.now();
    this.pendingSockets.set(server, now + this.helloTimeoutMs());
    server.addEventListener("message", (event) => this.onMessage(server, event));
    server.addEventListener("close", () => this.onClose(server));
    this.refreshAlarm().catch(() => {});

    return new Response(null, { status: 101, webSocket: client });
  }

  // -------------------------------------------------------------------------
  // Timing / alarms / pruning
  // -------------------------------------------------------------------------

  nextDeadline() {
    let next = null;
    const consider = (t) => {
      if (typeof t !== "number" || !Number.isFinite(t)) return;
      if (next === null || t < next) next = t;
    };
    for (const deadline of this.pendingSockets.values()) consider(deadline);
    const staleMs = this.staleMs();
    for (const player of this.players.values()) consider(player.lastSeen + staleMs);
    for (const invite of this.invites.values()) consider(invite.expiresAt);
    return next;
  }

  async refreshAlarm() {
    const next = this.nextDeadline();
    if (next === null) {
      if (this.alarmAt !== null) {
        this.alarmAt = null;
        try {
          await this.ctx.storage.deleteAlarm();
        } catch {
          // Ignore; a stale alarm is harmless.
        }
      }
      return;
    }
    if (this.alarmAt === next) return;
    this.alarmAt = next;
    try {
      await this.ctx.storage.setAlarm(next);
    } catch {
      this.alarmAt = null;
    }
  }

  async alarm() {
    this.alarmAt = null;
    const now = Date.now();
    let changed = false;

    // Close sockets that connected but never completed hello.
    for (const [ws, deadline] of Array.from(this.pendingSockets.entries())) {
      if (deadline <= now) {
        this.pendingSockets.delete(ws);
        this.closeSocket(ws, CLOSE_CODE.EXPIRED, "hello timeout");
      }
    }

    if (this.pruneStalePlayers(now)) changed = true;
    if (this.pruneExpiredInvites(now)) changed = true;

    if (changed) this.broadcastLobby();
    this.refreshAlarm().catch(() => {});
  }

  pruneStalePlayers(now = Date.now()) {
    const staleMs = this.staleMs();
    let changed = false;
    for (const player of Array.from(this.players.values())) {
      if (now - player.lastSeen <= staleMs) continue;
      const ws = player.ws;
      this.removePlayer(player.playerId);
      this.closeSocket(ws, CLOSE_CODE.EXPIRED, "presence expired");
      changed = true;
    }
    return changed;
  }

  pruneExpiredInvites(now = Date.now()) {
    let changed = false;
    for (const invite of Array.from(this.invites.values())) {
      if (invite.expiresAt > now) continue;
      this.invites.delete(invite.id);
      this.notifyInviteExpired(invite);
      changed = true;
    }
    return changed;
  }

  // Lazy pruning + alarm keeps expiry accurate with minimal timer wakeups.
  lazyPrune(now = Date.now()) {
    let changed = false;
    if (this.pruneStalePlayers(now)) changed = true;
    if (this.pruneExpiredInvites(now)) changed = true;
    if (changed) this.broadcastLobby();
  }

  removePlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return false;
    this.players.delete(playerId);
    this.inviteHistory.delete(playerId);

    // Unregister every table hosted by this player.
    for (const table of Array.from(this.tables.values())) {
      if (table.hostPlayerId !== playerId) continue;
      this.tables.delete(table.code);
      this.cancelInvitesForTable(table.code, new Set([playerId]));
    }

    // Cancel pending invites involving this player.
    for (const invite of Array.from(this.invites.values())) {
      if (invite.fromPlayerId !== playerId && invite.targetPlayerId !== playerId) continue;
      this.invites.delete(invite.id);
      this.notifyInviteExpired(invite, invite.targetPlayerId === playerId ? invite.fromPlayerId : invite.targetPlayerId);
    }
    return true;
  }

  cancelInvitesForTable(code, excludePlayerIds = new Set()) {
    for (const invite of Array.from(this.invites.values())) {
      if (invite.code !== code) continue;
      this.invites.delete(invite.id);
      if (!excludePlayerIds.has(invite.fromPlayerId)) this.notifyInviteExpired(invite, invite.fromPlayerId);
      if (!excludePlayerIds.has(invite.targetPlayerId)) this.notifyInviteExpired(invite, invite.targetPlayerId);
    }
  }

  notifyInviteExpired(invite, onlyPlayerId = null) {
    const payload = { type: "inviteExpired", inviteId: invite.id };
    if (onlyPlayerId === null) {
      this.sendToPlayer(invite.fromPlayerId, payload);
      this.sendToPlayer(invite.targetPlayerId, payload);
      return;
    }
    this.sendToPlayer(onlyPlayerId, payload);
  }

  // -------------------------------------------------------------------------
  // Socket framing / connection lifecycle
  // -------------------------------------------------------------------------

  closeSocket(ws, code, reason) {
    try {
      ws.close(code, reason);
    } catch {
      // Socket may already be closed.
    }
  }

  send(ws, payload) {
    return sendJson(ws, payload);
  }

  sendError(ws, code, message) {
    this.send(ws, { type: "error", code, message });
  }

  sendToPlayer(playerId, payload) {
    const player = this.players.get(playerId);
    if (!player) return false;
    return this.send(player.ws, payload);
  }

  onClose(ws) {
    this.pendingSockets.delete(ws);
    // Complete the closing handshake if the peer initiated the close.
    try {
      ws.close(1000);
    } catch {
      // Already closed.
    }
    const playerId = this.socketToPlayer.get(ws);
    if (!playerId) {
      this.refreshAlarm().catch(() => {});
      return;
    }
    const player = this.players.get(playerId);
    if (!player || player.ws !== ws) {
      // Replaced by a newer socket for the same player identity.
      this.refreshAlarm().catch(() => {});
      return;
    }
    this.removePlayer(playerId);
    this.broadcastLobby();
    this.refreshAlarm().catch(() => {});
  }

  onMessage(ws, event) {
    try {
      this.onMessageInner(ws, event);
    } catch {
      this.sendError(ws, "internal_error", "could not process message");
    }
  }

  onMessageInner(ws, event) {
    const msg = parseJsonFrame(event.data);
    if (!msg) {
      this.closeSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid message");
      return;
    }

    const now = Date.now();
    this.lazyPrune(now);

    const playerId = this.socketToPlayer.get(ws);
    const player = playerId ? this.players.get(playerId) : null;

    if (!player || player.ws !== ws) {
      if (msg.type !== "hello") {
        this.sendError(ws, "hello_required", "first frame must be hello");
        this.closeSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "hello required");
        return;
      }
      this.handleHello(ws, msg, now);
      return;
    }

    player.lastSeen = now;

    switch (msg.type) {
      case "presence":
        this.handlePresence(player, msg, now);
        break;
      case "registerTable":
        this.handleRegisterTable(player, msg, now);
        break;
      case "updateTable":
        this.handleUpdateTable(player, msg, now);
        break;
      case "unregisterTable":
        this.handleUnregisterTable(player, msg, now);
        break;
      case "invite":
        this.handleInvite(player, msg, now);
        break;
      case "acceptInvite":
        this.handleResolveInvite(player, msg, true, now);
        break;
      case "declineInvite":
        this.handleResolveInvite(player, msg, false, now);
        break;
      case "resync":
        this.sendLobbyFrame(player);
        break;
      case "ping":
        this.handlePing(player, msg);
        break;
      case "leave":
        this.handleLeave(player);
        return;
      case "hello":
        this.sendError(ws, "already_joined", "already authenticated");
        break;
      default:
        this.sendError(ws, "unsupported_message", `unsupported message type: ${msg.type}`);
        break;
    }
    this.refreshAlarm().catch(() => {});
  }

  handleHello(ws, msg, now) {
    const rawId = typeof msg.playerId === "string" ? msg.playerId.trim() : "";
    if (!isValidLobbyPlayerId(rawId)) {
      this.sendError(ws, "invalid_player_id", "playerId must be 8-64 chars [A-Za-z0-9_-]");
      this.closeSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid playerId");
      return;
    }
    const nickname = sanitizeNickname(msg.nickname);
    if (!nickname) {
      this.sendError(ws, "invalid_nickname", "nickname must be 1-24 safe characters");
      this.closeSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid nickname");
      return;
    }

    const existing = this.players.get(rawId);
    if (!existing && this.players.size >= MAX_LOBBY_PLAYERS) {
      this.sendError(ws, "lobby_full", "lobby is full");
      this.closeSocket(ws, CLOSE_CODE.ROOM_FULL, "lobby full");
      return;
    }

    // Optional cosmetic color is accepted for forward compatibility but not
    // part of the roster frame shape.
    const color = sanitizeColor(msg.color);
    void color;

    this.pendingSockets.delete(ws);
    this.socketToPlayer.set(ws, rawId);

    const player = existing || {
      playerId: rawId,
      nickname,
      ws,
      view: "home",
      gameId: null,
      tableCode: null,
      lastSeen: now,
    };
    const oldWs = player.ws;
    player.nickname = nickname;
    player.ws = ws;
    player.view = "home";
    player.gameId = null;
    player.tableCode = null;
    player.lastSeen = now;
    this.players.set(rawId, player);

    if (oldWs && oldWs !== ws) {
      this.closeSocket(oldWs, CLOSE_CODE.REPLACED, "replaced");
    }

    this.sendLobbyFrame(player);
    this.broadcastLobby({ exclude: ws });
    this.refreshAlarm().catch(() => {});
  }

  handlePresence(player, msg, now) {
    const view = normalizeView(msg.view);
    if (!view) {
      this.sendError(player.ws, "invalid_presence", "invalid view");
      return;
    }

    let gameId = null;
    if (msg.gameId !== undefined && msg.gameId !== null) {
      if (!isValidGameId(msg.gameId)) {
        this.sendError(player.ws, "invalid_game_id", "invalid gameId");
        return;
      }
      gameId = msg.gameId;
    }

    let tableCode = null;
    if (msg.tableCode !== undefined && msg.tableCode !== null) {
      const code = normalizeTableCode(msg.tableCode);
      if (!isValidTableCode(code)) {
        this.sendError(player.ws, "invalid_table_code", "invalid tableCode");
        return;
      }
      tableCode = code;
    }

    const changed =
      player.view !== view ||
      player.gameId !== gameId ||
      player.tableCode !== tableCode;
    player.view = view;
    player.gameId = gameId;
    player.tableCode = tableCode;
    player.lastSeen = now;
    if (changed) this.broadcastLobby();
  }

  handlePing(player, msg) {
    const pong = { type: "pong" };
    if (typeof msg.t === "number" && Number.isFinite(msg.t)) pong.t = msg.t;
    this.send(player.ws, pong);
  }

  handleLeave(player) {
    const ws = player.ws;
    this.removePlayer(player.playerId);
    this.broadcastLobby();
    this.closeSocket(ws, 1000, "left");
    this.refreshAlarm().catch(() => {});
  }

  // -------------------------------------------------------------------------
  // Tables
  // -------------------------------------------------------------------------

  validateTableFields(input, { partial, hostPlayerId, senderNickname, now }) {
    const out = {};
    const has = (key) => Object.prototype.hasOwnProperty.call(input, key);

    if (!partial || has("gameId")) {
      if (!isValidGameId(input.gameId)) return { error: "invalid gameId" };
      out.gameId = input.gameId;
    }
    if (!partial || has("gameTitle")) {
      const title = sanitizeGameTitle(input.gameTitle);
      if (!title) return { error: "invalid gameTitle" };
      out.gameTitle = title;
    }
    if (!partial || has("mode")) {
      if (typeof input.mode !== "string" || !TABLE_MODES.has(input.mode)) {
        return { error: "invalid mode" };
      }
      out.mode = input.mode;
    }
    if (!partial || has("maxControllers")) {
      if (input.maxControllers !== 1 && input.maxControllers !== 2) {
        return { error: "invalid maxControllers" };
      }
      out.maxControllers = input.maxControllers;
    }
    if (!partial || has("allowSpectators")) {
      if (typeof input.allowSpectators !== "boolean") {
        return { error: "invalid allowSpectators" };
      }
      out.allowSpectators = input.allowSpectators;
    }
    if (!partial || has("status")) {
      if (typeof input.status !== "string" || !TABLE_STATUSES.has(input.status)) {
        return { error: "invalid status" };
      }
      out.status = input.status;
    }
    if (!partial || has("seat2Connected")) {
      if (typeof input.seat2Connected !== "boolean") {
        return { error: "invalid seat2Connected" };
      }
      out.seat2Connected = input.seat2Connected;
    }
    if (!partial || has("spectatorCount")) {
      const count = input.spectatorCount;
      if (!Number.isInteger(count) || count < 0 || count > 99) {
        return { error: "invalid spectatorCount" };
      }
      out.spectatorCount = count;
    }
    if (has("public")) {
      if (typeof input.public !== "boolean") return { error: "invalid public flag" };
      out.public = input.public;
    } else if (!partial) {
      out.public = true;
    }
    if (has("hostName")) {
      const hostName = sanitizeNickname(input.hostName);
      if (!hostName) return { error: "invalid hostName" };
      out.hostName = hostName;
    } else if (!partial) {
      out.hostName = senderNickname;
    }
    // hostPlayerId is always derived from the authenticated sender.
    out.hostPlayerId = hostPlayerId;
    void now;
    return { fields: out };
  }

  tableFrame(table) {
    return {
      code: table.code,
      gameId: table.gameId,
      gameTitle: table.gameTitle,
      mode: table.mode,
      maxControllers: table.maxControllers,
      hostPlayerId: table.hostPlayerId,
      hostName: table.hostName,
      allowSpectators: table.allowSpectators,
      status: table.status,
      seat2Connected: table.seat2Connected,
      spectatorCount: table.spectatorCount,
      public: table.public,
      updatedAt: table.updatedAt,
      createdAt: table.createdAt,
    };
  }

  handleRegisterTable(player, msg, now) {
    if (!isPlainObject(msg.table)) {
      this.sendError(player.ws, "invalid_table", "table must be an object");
      return;
    }
    const input = msg.table;
    const code = normalizeTableCode(input.code);
    if (!isValidTableCode(code)) {
      this.sendError(player.ws, "invalid_table_code", "code must be 4-12 alphanumeric chars");
      return;
    }
    const existing = this.tables.get(code);
    if (existing && existing.hostPlayerId !== player.playerId) {
      this.sendError(player.ws, "table_exists", "table code already registered");
      return;
    }
    if (!existing) {
      if (this.tables.size >= MAX_LOBBY_TABLES) {
        this.sendError(player.ws, "lobby_full", "too many tables");
        return;
      }
      let owned = 0;
      for (const table of this.tables.values()) {
        if (table.hostPlayerId === player.playerId) owned += 1;
      }
      if (owned >= MAX_TABLES_PER_HOST) {
        this.sendError(player.ws, "too_many_tables", "too many tables for host");
        return;
      }
    }

    const validated = this.validateTableFields(input, {
      partial: false,
      hostPlayerId: player.playerId,
      senderNickname: player.nickname,
      now,
    });
    if (validated.error) {
      this.sendError(player.ws, "invalid_table", validated.error);
      return;
    }

    const fields = validated.fields;
    const createdAt = existing ? existing.createdAt : now;
    const table = {
      code,
      gameId: fields.gameId,
      gameTitle: fields.gameTitle,
      mode: fields.mode,
      maxControllers: fields.maxControllers,
      hostPlayerId: player.playerId,
      hostName: fields.hostName,
      allowSpectators: fields.allowSpectators,
      status: fields.status,
      seat2Connected: fields.seat2Connected,
      spectatorCount: fields.spectatorCount,
      public: fields.public,
      updatedAt: now,
      createdAt,
    };
    this.tables.set(code, table);
    this.broadcastLobby();
  }

  handleUpdateTable(player, msg, now) {
    const code = normalizeTableCode(msg.code);
    if (!isValidTableCode(code)) {
      this.sendError(player.ws, "invalid_table_code", "code must be 4-12 alphanumeric chars");
      return;
    }
    const table = this.tables.get(code);
    if (!table) {
      this.sendError(player.ws, "table_not_found", "table not found");
      return;
    }
    if (table.hostPlayerId !== player.playerId) {
      this.sendError(player.ws, "forbidden", "only the host can update this table");
      return;
    }

    // Allow fields either directly on the frame or nested in `table`.
    const input = isPlainObject(msg.table) ? msg.table : msg;
    const validated = this.validateTableFields(input, {
      partial: true,
      hostPlayerId: player.playerId,
      senderNickname: player.nickname,
      now,
    });
    if (validated.error) {
      this.sendError(player.ws, "invalid_table", validated.error);
      return;
    }
    const fields = validated.fields;
    delete fields.hostPlayerId;
    const updated = { ...table, ...fields, updatedAt: now };
    this.tables.set(code, updated);
    this.broadcastLobby();
  }

  handleUnregisterTable(player, msg, now) {
    const code = normalizeTableCode(msg.code);
    if (!isValidTableCode(code)) {
      this.sendError(player.ws, "invalid_table_code", "code must be 4-12 alphanumeric chars");
      return;
    }
    const table = this.tables.get(code);
    if (!table) {
      this.sendError(player.ws, "table_not_found", "table not found");
      return;
    }
    if (table.hostPlayerId !== player.playerId) {
      this.sendError(player.ws, "forbidden", "only the host can unregister this table");
      return;
    }
    this.tables.delete(code);
    this.cancelInvitesForTable(code, new Set([player.playerId]));
    void now;
    this.broadcastLobby();
  }

  // -------------------------------------------------------------------------
  // Invites
  // -------------------------------------------------------------------------

  inviteFrame(invite) {
    return {
      id: invite.id,
      fromPlayerId: invite.fromPlayerId,
      fromName: invite.fromName,
      targetPlayerId: invite.targetPlayerId,
      targetName: invite.targetName,
      code: invite.code,
      gameId: invite.gameId,
      gameTitle: invite.gameTitle,
      role: invite.role,
      createdAt: invite.createdAt,
      expiresAt: invite.expiresAt,
    };
  }

  checkInviteRate(playerId, now) {
    const cutoff = now - INVITE_RATE_WINDOW_MS;
    const history = (this.inviteHistory.get(playerId) || []).filter((t) => t > cutoff);
    if (history.length >= INVITE_RATE_LIMIT) {
      this.inviteHistory.set(playerId, history);
      return false;
    }
    history.push(now);
    this.inviteHistory.set(playerId, history);
    return true;
  }

  handleInvite(player, msg, now) {
    const targetId = typeof msg.targetPlayerId === "string" ? msg.targetPlayerId.trim() : "";
    if (!isValidLobbyPlayerId(targetId)) {
      this.sendError(player.ws, "invalid_target", "invalid targetPlayerId");
      return;
    }
    if (targetId === player.playerId) {
      this.sendError(player.ws, "invalid_target", "cannot invite yourself");
      return;
    }
    const target = this.players.get(targetId);
    if (!target) {
      this.sendError(player.ws, "target_offline", "target player is not online");
      return;
    }
    const code = normalizeTableCode(msg.code);
    if (!isValidTableCode(code)) {
      this.sendError(player.ws, "invalid_table_code", "code must be 4-12 alphanumeric chars");
      return;
    }
    const table = this.tables.get(code);
    if (!table) {
      this.sendError(player.ws, "table_not_found", "table not found");
      return;
    }
    const role = msg.role;
    if (typeof role !== "string" || !INVITE_ROLES.has(role)) {
      this.sendError(player.ws, "invalid_role", "role must be seat2 or watch");
      return;
    }
    if (role === "seat2") {
      if (table.mode !== "2p" || table.maxControllers < 2) {
        this.sendError(player.ws, "seat_unavailable", "table is not a 2-player table");
        return;
      }
      if (table.seat2Connected) {
        this.sendError(player.ws, "seat_unavailable", "seat 2 is already connected");
        return;
      }
    } else if (table.allowSpectators === false) {
      this.sendError(player.ws, "spectators_disabled", "spectating is disabled for this table");
      return;
    }

    for (const invite of this.invites.values()) {
      if (
        invite.fromPlayerId === player.playerId &&
        invite.targetPlayerId === targetId &&
        invite.code === code &&
        invite.role === role
      ) {
        this.sendError(player.ws, "duplicate_invite", "invite already pending");
        return;
      }
    }
    if (this.invites.size >= MAX_LOBBY_INVITES) {
      this.sendError(player.ws, "invite_limit", "too many pending invites");
      return;
    }
    if (!this.checkInviteRate(player.playerId, now)) {
      this.sendError(player.ws, "rate_limited", "too many invites; try again later");
      return;
    }

    const invite = {
      id: `inv_${randomToken().slice(0, 16)}`,
      fromPlayerId: player.playerId,
      fromName: player.nickname,
      targetPlayerId: targetId,
      targetName: target.nickname,
      code,
      gameId: table.gameId,
      gameTitle: table.gameTitle,
      role,
      createdAt: now,
      expiresAt: now + this.inviteTtlMs(),
    };
    this.invites.set(invite.id, invite);
    const frame = this.inviteFrame(invite);
    this.send(target.ws, { type: "invite", invite: frame });
    this.send(player.ws, { type: "invited", invite: frame });
    this.broadcastLobby();
    this.refreshAlarm().catch(() => {});
  }

  handleResolveInvite(player, msg, accepted, now) {
    const inviteId = typeof msg.inviteId === "string" ? msg.inviteId : "";
    if (!inviteId) {
      this.sendError(player.ws, "invalid_invite", "inviteId required");
      return;
    }
    const invite = this.invites.get(inviteId);
    if (!invite) {
      this.sendError(player.ws, "invite_not_found", "invite not found or already resolved");
      return;
    }
    if (invite.targetPlayerId !== player.playerId) {
      this.sendError(player.ws, "forbidden", "only the invited player can respond");
      return;
    }
    if (invite.expiresAt <= now) {
      this.invites.delete(invite.id);
      this.notifyInviteExpired(invite);
      this.broadcastLobby();
      this.sendError(player.ws, "invite_expired", "invite expired");
      return;
    }
    this.invites.delete(invite.id);
    const frame = this.inviteFrame(invite);
    const resolved = { type: "inviteResolved", invite: frame, accepted };
    this.send(player.ws, resolved);
    this.sendToPlayer(invite.fromPlayerId, resolved);
    this.broadcastLobby();
  }

  // -------------------------------------------------------------------------
  // Lobby frame assembly / broadcast
  // -------------------------------------------------------------------------

  playerFrame(player) {
    return {
      playerId: player.playerId,
      nickname: player.nickname,
      view: player.view,
      gameId: player.gameId,
      tableCode: player.tableCode,
    };
  }

  visibleTables(player) {
    const visible = [];
    for (const table of this.tables.values()) {
      if (table.public === false && table.hostPlayerId !== player.playerId) continue;
      visible.push(this.tableFrame(table));
    }
    visible.sort((a, b) => {
      if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      const gameCmp = a.gameId.localeCompare(b.gameId);
      if (gameCmp !== 0) return gameCmp;
      return a.code.localeCompare(b.code);
    });
    return visible;
  }

  sortedPlayers() {
    return Array.from(this.players.values())
      .sort((a, b) => a.playerId.localeCompare(b.playerId))
      .map((p) => this.playerFrame(p));
  }

  incomingInvites(playerId) {
    return Array.from(this.invites.values())
      .filter((invite) => invite.targetPlayerId === playerId)
      .sort((a, b) => {
        if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
        return a.id.localeCompare(b.id);
      })
      .map((invite) => this.inviteFrame(invite));
  }

  lobbyFrameFor(player, now = Date.now()) {
    return {
      type: "lobby",
      you: this.playerFrame(player),
      players: this.sortedPlayers(),
      tables: this.visibleTables(player),
      invites: this.incomingInvites(player.playerId),
      serverTime: now,
    };
  }

  sendLobbyFrame(player) {
    if (!player || !player.ws) return;
    this.send(player.ws, this.lobbyFrameFor(player));
  }

  broadcastLobby({ exclude = null } = {}) {
    const now = Date.now();
    const players = Array.from(this.players.values());
    const roster = this.sortedPlayers();
    for (const player of players) {
      if (exclude && player.ws === exclude) continue;
      this.send(player.ws, {
        type: "lobby",
        you: this.playerFrame(player),
        players: roster,
        tables: this.visibleTables(player),
        invites: this.incomingInvites(player.playerId),
        serverTime: now,
      });
    }
  }
}
