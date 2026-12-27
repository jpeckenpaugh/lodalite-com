// Lodalite.com wire relay: HTTP session creation + one Durable Object per
// session relaying WebSocket frames between the display/host, controller
// seats, and read-only spectators. Also relays opaque WebRTC signaling frames.
// See docs/implementation-contract.md and docs/p2p-multiplayer-plan.md.

import { BUTTON_MASK, PAIRING_TTL_MS } from "../../shared/protocol.js";
import {
  CLOSE_CODE,
  isValidGameId,
  normalizeCode,
  normalizeGameId,
  randomToken,
} from "./util.js";

const STORAGE_KEY = "session";
const DEFAULT_PAIRING_TTL_MS = PAIRING_TTL_MS;
export const MAX_PARTICIPANTS = 14;
export const DEFAULT_MAX_CONTROLLERS = 1;
export const MAX_CONTROLLERS = 2;

function jsonResponse(data, status = 200, extraHeaders = undefined) {
  const headers = new Headers(extraHeaders);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

function pairingTtl(env) {
  const raw = env && env.PAIRING_TTL_MS;
  if (raw === undefined || raw === null || raw === "") return DEFAULT_PAIRING_TTL_MS;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_PAIRING_TTL_MS;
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
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (typeof parsed.type !== "string") return null;
  return parsed;
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegativeFiniteNumber(value) {
  return isFiniteNumber(value) && value >= 0;
}

// A canonical `{ "type": "home" }` frame has no extra fields (and no bitmask).
function isCanonicalHomeFrame(msg) {
  const keys = Object.keys(msg);
  return keys.length === 1 && keys[0] === "type";
}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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

function sessionGame(session) {
  return normalizeGameId(session && session.game);
}

function sessionMaxControllers(session) {
  return session && session.maxControllers === 2 ? 2 : DEFAULT_MAX_CONTROLLERS;
}

function sessionAllowSpectators(session) {
  return !(session && session.allowSpectators === false);
}

function controllerTokens(session) {
  const tokens = {};
  if (session && isPlainObject(session.controllerTokens)) {
    if (typeof session.controllerTokens["1"] === "string") tokens["1"] = session.controllerTokens["1"];
    if (typeof session.controllerTokens["2"] === "string") tokens["2"] = session.controllerTokens["2"];
  }
  if (!tokens["1"] && session && typeof session.controllerToken === "string") {
    tokens["1"] = session.controllerToken;
  }
  return tokens;
}

function parseSeatParam(raw) {
  if (raw === null) return { seat: null };
  if (raw === "1") return { seat: 1 };
  if (raw === "2") return { seat: 2 };
  return { error: true };
}

function participantIdForController(seat) {
  return `p${seat}`;
}

export class SessionRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.displaySocket = null;
    this.controllers = new Map(); // seat (1|2) -> WebSocket
    this.spectators = new Map(); // participant id ("s1"...) -> WebSocket
    this.participants = new Map(); // participant id -> { id, role, seat, ws }
    this.nextSpectatorSeq = 1;
    this.rejectedSockets = new WeakSet();
    this.state = null;
    // Load persisted session metadata before handling any request/event so
    // pairing status survives Durable Object eviction or hibernation.
    this.ctx.blockConcurrencyWhile(async () => {
      this.state = (await this.ctx.storage.get(STORAGE_KEY)) || null;
    });
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/init") return await this.handleInit(request, url);
      if (url.pathname === "/ws/display") return this.handleDisplay(request, url);
      if (url.pathname === "/ws/controller") return await this.handleController(request, url);
      if (url.pathname === "/ws/watch") return this.handleWatch(request, url);
      return jsonResponse({ error: "not found" }, 404);
    } catch (err) {
      return jsonResponse({ error: "internal error" }, 500);
    }
  }

  pairingTtlMs() {
    return pairingTtl(this.env);
  }

  isActive(session, now) {
    if (!session) return false;
    if (session.paired) return true; // paired sessions stay active/reconnectable
    const tokens = controllerTokens(session);
    if (tokens["1"] || tokens["2"]) return true;
    return session.expiresAt > now;
  }

  async handleInit(request, url) {
    if (request.method !== "POST") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "POST" });
    }
    const code = normalizeCode(url.searchParams.get("code"));
    if (!code) return jsonResponse({ error: "missing code" }, 400);

    const now = Date.now();
    if (this.state && this.isActive(this.state, now)) {
      return jsonResponse({ error: "code already active" }, 409);
    }

    // Reinitializing an expired/unpaired code: retire any stale sockets first
    // so their close handlers cannot touch the new session.
    const stale = Array.from(this.participants.values());
    this.displaySocket = null;
    this.controllers.clear();
    this.spectators.clear();
    this.participants.clear();
    this.nextSpectatorSeq = 1;
    for (const participant of stale) {
      this.rejectSocket(participant.ws, CLOSE_CODE.EXPIRED, "session expired");
    }

    const game = normalizeGameId(url.searchParams.get("game"));
    const session = {
      code,
      game,
      createdAt: now,
      expiresAt: now + this.pairingTtlMs(),
      displayToken: randomToken(),
      paired: false,
      controllerToken: null,
      controllerTokens: {},
      maxControllers: DEFAULT_MAX_CONTROLLERS,
      allowSpectators: true,
    };
    await this.ctx.storage.put(STORAGE_KEY, session);
    this.state = session;
    return jsonResponse({
      code: session.code,
      game: session.game,
      expiresAt: session.expiresAt,
      displayToken: session.displayToken,
    });
  }

  handleDisplay(request, url) {
    if (request.method !== "GET") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "GET" });
    }
    if (!isWebSocketUpgrade(request)) {
      return jsonResponse({ error: "expected websocket upgrade" }, 426);
    }

    const code = normalizeCode(url.searchParams.get("code"));
    const token = url.searchParams.get("token") || "";
    const session = this.state;
    if (!session || session.code !== code) {
      return jsonResponse({ error: "unknown session" }, 404);
    }
    if (!token || token !== session.displayToken) {
      return jsonResponse({ error: "invalid display token" }, 401);
    }
    const now = Date.now();
    if (!session.paired && now >= session.expiresAt) {
      return jsonResponse({ error: "session expired" }, 404);
    }

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();

    const old = this.displaySocket;
    this.displaySocket = server;
    this.participants.set("display", {
      id: "display",
      role: "display",
      seat: null,
      ws: server,
    });
    if (old && old !== server) {
      this.rejectSocket(old, CLOSE_CODE.REPLACED, "display replaced");
    }
    this.attachDisplay(server);

    // Tell the display the current session state (legacy frame first so
    // existing single-controller clients/tests keep the same ordering).
    if (!session.paired) {
      sendJson(server, {
        type: "waiting",
        code: session.code,
        expiresAt: session.expiresAt,
        game: sessionGame(session),
      });
    } else if (
      this.controllers.has(1) &&
      !this.rejectedSockets.has(this.controllers.get(1))
    ) {
      sendJson(server, { type: "controllerConnected", resumed: true });
    } else {
      sendJson(server, { type: "controllerDisconnected" });
    }
    this.broadcastRoom();

    return new Response(null, { status: 101, webSocket: client });
  }

  async handleController(request, url) {
    if (request.method !== "GET") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "GET" });
    }
    if (!isWebSocketUpgrade(request)) {
      return jsonResponse({ error: "expected websocket upgrade" }, 426);
    }

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const reject = (code, reason) => {
      this.rejectSocket(server, code, reason);
      return new Response(null, { status: 101, webSocket: client });
    };

    const code = normalizeCode(url.searchParams.get("code"));
    const tokenParam = url.searchParams.get("token");
    const hasToken = typeof tokenParam === "string" && tokenParam.length > 0;
    const session = this.state;

    if (!session || session.code !== code) {
      return reject(CLOSE_CODE.UNKNOWN_SESSION, "unknown session");
    }

    const parsedSeat = parseSeatParam(url.searchParams.get("seat"));
    if (parsedSeat.error) {
      return reject(CLOSE_CODE.SEAT_UNAVAILABLE, "invalid seat");
    }
    const requestedSeat = parsedSeat.seat;
    const now = Date.now();

    if (!hasToken) {
      const seat = requestedSeat ?? 1;
      const maxControllers = sessionMaxControllers(session);
      if (seat > maxControllers) {
        return reject(CLOSE_CODE.SEAT_UNAVAILABLE, `seat ${seat} not available`);
      }

      const tokens = controllerTokens(session);
      if (seat === 1) {
        if (session.paired || tokens["1"]) {
          return reject(CLOSE_CODE.USED_OR_INVALID_TOKEN, "pairing code already used");
        }
      } else if (tokens["2"] || this.controllers.has(2) || this.participants.has("p2")) {
        return reject(CLOSE_CODE.SEAT_UNAVAILABLE, "seat 2 already paired");
      }

      if (!session.paired && now >= session.expiresAt) {
        return reject(CLOSE_CODE.EXPIRED, "pairing code expired");
      }
      if (!this.displaySocket || this.rejectedSockets.has(this.displaySocket)) {
        return reject(CLOSE_CODE.DISPLAY_NOT_CONNECTED, "display not connected");
      }
      const participantId = participantIdForController(seat);
      if (!this.participants.has(participantId) && this.participants.size >= MAX_PARTICIPANTS) {
        return reject(CLOSE_CODE.ROOM_FULL, "room full");
      }

      // Single-use pairing per seat: persist the paired/token state before
      // announcing success so reconnect survives Durable Object eviction.
      const reconnectToken = randomToken();
      const nextTokens = { ...tokens, [String(seat)]: reconnectToken };
      const updated = {
        ...session,
        game: sessionGame(session),
        paired: seat === 1 ? true : session.paired,
        controllerToken: nextTokens["1"] || null,
        controllerTokens: nextTokens,
        maxControllers: sessionMaxControllers(session),
        allowSpectators: sessionAllowSpectators(session),
        ...(seat === 1 ? { pairedAt: now } : {}),
      };

      try {
        await this.ctx.storage.put(STORAGE_KEY, updated);
      } catch {
        return reject(CLOSE_CODE.INTERNAL_ERROR, "storage error");
      }
      // The session may have been reinitialized while awaiting storage.
      if (this.state !== session) {
        return reject(CLOSE_CODE.UNKNOWN_SESSION, "unknown session");
      }
      this.state = updated;

      const old = this.controllers.get(seat);
      this.controllers.set(seat, server);
      this.participants.set(participantId, {
        id: participantId,
        role: "controller",
        seat,
        ws: server,
      });
      if (old && old !== server) {
        this.rejectSocket(old, CLOSE_CODE.REPLACED, "controller replaced");
      }
      this.attachController(server, seat);

      if (seat === 1) {
        this.sendToDisplay({ type: "controllerConnected", resumed: false });
      } else {
        this.sendToDisplay({ type: "controllerConnected", resumed: false, seat: 2 });
      }
      sendJson(server, {
        type: "paired",
        reconnectToken,
        resumed: false,
        game: sessionGame(updated),
      });
      this.broadcastRoom();
      return new Response(null, { status: 101, webSocket: client });
    }

    // Reconnect with a saved token. Without an explicit seat query, locate the
    // seat whose token matches (preserving the legacy seat-1 reconnect flow).
    const tokens = controllerTokens(session);
    let seat;
    if (requestedSeat !== null) {
      seat = requestedSeat;
      if (!tokens[String(seat)] || tokenParam !== tokens[String(seat)]) {
        return reject(CLOSE_CODE.USED_OR_INVALID_TOKEN, "invalid reconnect token");
      }
    } else if (tokens["1"] && tokenParam === tokens["1"]) {
      seat = 1;
    } else if (tokens["2"] && tokenParam === tokens["2"]) {
      seat = 2;
    } else {
      return reject(CLOSE_CODE.USED_OR_INVALID_TOKEN, "invalid reconnect token");
    }
    if (seat > sessionMaxControllers(session)) {
      return reject(CLOSE_CODE.SEAT_UNAVAILABLE, `seat ${seat} not available`);
    }
    const participantId = participantIdForController(seat);
    if (!this.participants.has(participantId) && this.participants.size >= MAX_PARTICIPANTS) {
      return reject(CLOSE_CODE.ROOM_FULL, "room full");
    }

    const old = this.controllers.get(seat);
    this.controllers.set(seat, server);
    this.participants.set(participantId, {
      id: participantId,
      role: "controller",
      seat,
      ws: server,
    });
    if (old && old !== server) {
      this.rejectSocket(old, CLOSE_CODE.REPLACED, "controller replaced");
    }
    this.attachController(server, seat);

    if (seat === 1) {
      this.sendToDisplay({ type: "controllerReconnected" });
    } else {
      this.sendToDisplay({ type: "controllerReconnected", seat: 2 });
    }
    sendJson(server, {
      type: "paired",
      reconnectToken: tokens[String(seat)],
      resumed: true,
      game: sessionGame(session),
    });
    this.broadcastRoom();
    return new Response(null, { status: 101, webSocket: client });
  }

  handleWatch(request, url) {
    if (request.method !== "GET") {
      return jsonResponse({ error: "method not allowed" }, 405, { Allow: "GET" });
    }
    if (!isWebSocketUpgrade(request)) {
      return jsonResponse({ error: "expected websocket upgrade" }, 426);
    }

    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    const reject = (code, reason) => {
      this.rejectSocket(server, code, reason);
      return new Response(null, { status: 101, webSocket: client });
    };

    const code = normalizeCode(url.searchParams.get("code"));
    const session = this.state;
    if (!session || session.code !== code) {
      return reject(CLOSE_CODE.UNKNOWN_SESSION, "unknown session");
    }
    if (!sessionAllowSpectators(session)) {
      return reject(CLOSE_CODE.SPECTATORS_DISABLED, "spectators disabled");
    }
    const now = Date.now();
    if (!this.isActive(session, now)) {
      return reject(CLOSE_CODE.EXPIRED, "pairing code expired");
    }
    if (!this.displaySocket || this.rejectedSockets.has(this.displaySocket)) {
      return reject(CLOSE_CODE.DISPLAY_NOT_CONNECTED, "display not connected");
    }
    if (this.participants.size >= MAX_PARTICIPANTS) {
      return reject(CLOSE_CODE.ROOM_FULL, "room full");
    }

    const id = `s${this.nextSpectatorSeq}`;
    this.nextSpectatorSeq += 1;
    this.spectators.set(id, server);
    this.participants.set(id, { id, role: "spectator", seat: null, ws: server });
    this.attachSpectator(server, id);
    this.broadcastRoom();
    return new Response(null, { status: 101, webSocket: client });
  }

  attachDisplay(ws) {
    ws.addEventListener("message", (event) => {
      this.onDisplayMessage(ws, event).catch(() => {
        this.rejectSocket(ws, CLOSE_CODE.INTERNAL_ERROR, "internal error");
      });
    });
    ws.addEventListener("close", () => this.onDisplayClose(ws));
  }

  attachController(ws, seat) {
    ws.addEventListener("message", (event) => this.onControllerMessage(ws, seat, event));
    ws.addEventListener("close", () => this.onControllerClose(ws, seat));
  }

  attachSpectator(ws, id) {
    ws.addEventListener("message", (event) => this.onSpectatorMessage(ws, id, event));
    ws.addEventListener("close", () => this.onSpectatorClose(ws, id));
  }

  rejectSocket(ws, code, reason) {
    this.rejectedSockets.add(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Socket may already be closed.
    }
  }

  closeGracefully(ws, reason = "left") {
    if (!ws) return;
    this.rejectedSockets.add(ws);
    try {
      ws.close(1000, reason);
    } catch {
      // Socket may already be closed.
    }
  }

  // -------------------------------------------------------------------------
  // Room roster + signaling
  // -------------------------------------------------------------------------

  orderedParticipants() {
    const out = [];
    const display = this.participants.get("display");
    if (display) out.push(display);
    for (const seat of [1, 2]) {
      const controller = this.participants.get(participantIdForController(seat));
      if (controller) out.push(controller);
    }
    const spectators = [];
    for (const participant of this.participants.values()) {
      if (participant.role === "spectator") spectators.push(participant);
    }
    spectators.sort((a, b) => {
      const an = Number(a.id.slice(1));
      const bn = Number(b.id.slice(1));
      return an - bn;
    });
    out.push(...spectators);
    for (const participant of this.participants.values()) {
      if (!out.includes(participant)) out.push(participant);
    }
    return out;
  }

  roster() {
    return this.orderedParticipants().map((p) => ({
      id: p.id,
      role: p.role,
      seat: p.seat,
    }));
  }

  roomFrameFor(participant) {
    return {
      type: "room",
      you: { id: participant.id, role: participant.role, seat: participant.seat },
      participants: this.roster(),
      maxParticipants: MAX_PARTICIPANTS,
      maxControllers: sessionMaxControllers(this.state),
      gameId: sessionGame(this.state),
    };
  }

  broadcastRoom() {
    if (!this.state) return;
    const participants = this.orderedParticipants();
    for (const participant of participants) {
      if (this.rejectedSockets.has(participant.ws)) continue;
      sendJson(participant.ws, this.roomFrameFor(participant));
    }
  }

  sendToParticipant(id, payload) {
    const target = this.participants.get(id);
    if (!target || this.rejectedSockets.has(target.ws)) return false;
    return sendJson(target.ws, payload);
  }

  handleSignal(senderId, senderWs, msg) {
    const rejectInvalid = () =>
      this.rejectSocket(senderWs, CLOSE_CODE.INVALID_MESSAGE, "invalid signal");
    if (typeof msg.to !== "string" || msg.to.length === 0 || msg.to === senderId) {
      rejectInvalid();
      return;
    }
    if (!isPlainObject(msg.data)) {
      rejectInvalid();
      return;
    }
    const target = this.participants.get(msg.to);
    if (!target || target.ws === senderWs || this.rejectedSockets.has(target.ws)) {
      rejectInvalid();
      return;
    }
    sendJson(target.ws, { type: "signal", from: senderId, data: msg.data });
  }

  // -------------------------------------------------------------------------
  // Display handlers
  // -------------------------------------------------------------------------

  async onDisplayMessage(ws, event) {
    if (ws !== this.displaySocket) return;
    if (this.rejectedSockets.has(ws)) return;
    const msg = parseJsonFrame(event.data);
    if (!msg) {
      this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid message");
      return;
    }

    if (msg.type === "signal") {
      this.handleSignal("display", ws, msg);
      return;
    }
    if (msg.type === "bye" || msg.type === "leave") {
      this.handleDisplayLeave(ws);
      return;
    }
    if (msg.type === "pong") {
      if (!isFiniteNumber(msg.id) || !isNonNegativeFiniteNumber(msg.t0)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid pong");
        return;
      }
      this.relayToControllers({ type: "pong", id: msg.id, t0: msg.t0 });
      return;
    }
    if (msg.type === "displayStatus") {
      if (!isNonNegativeFiniteNumber(msg.fps)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid displayStatus");
        return;
      }
      this.relayToControllers({ type: "displayStatus", fps: msg.fps });
      return;
    }
    if (msg.type === "game") {
      if (!isValidGameId(msg.game)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid game");
        return;
      }
      this.relayToControllers({ type: "game", game: msg.game });
      return;
    }
    if (msg.type === "room-config") {
      await this.handleRoomConfig(ws, msg);
      return;
    }
    this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "unsupported message");
  }

  async handleRoomConfig(ws, msg) {
    const session = this.state;
    if (!session) return;
    const updates = {};
    if (Object.prototype.hasOwnProperty.call(msg, "maxControllers")) {
      if (msg.maxControllers !== 1 && msg.maxControllers !== 2) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid room-config");
        return;
      }
      updates.maxControllers = msg.maxControllers;
    }
    if (Object.prototype.hasOwnProperty.call(msg, "gameId")) {
      if (!isValidGameId(msg.gameId)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid room-config");
        return;
      }
      updates.game = msg.gameId;
    }
    if (Object.prototype.hasOwnProperty.call(msg, "allowSpectators")) {
      if (typeof msg.allowSpectators !== "boolean") {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid room-config");
        return;
      }
      updates.allowSpectators = msg.allowSpectators;
    }

    const tokens = controllerTokens(session);
    const updated = {
      ...session,
      ...updates,
      maxControllers: sessionMaxControllers({ ...session, ...updates }),
      allowSpectators: sessionAllowSpectators({ ...session, ...updates }),
      controllerToken: tokens["1"] || null,
      controllerTokens: tokens,
    };
    try {
      await this.ctx.storage.put(STORAGE_KEY, updated);
    } catch {
      this.rejectSocket(ws, CLOSE_CODE.INTERNAL_ERROR, "storage error");
      return;
    }
    if (this.state !== session) {
      this.rejectSocket(ws, CLOSE_CODE.UNKNOWN_SESSION, "unknown session");
      return;
    }
    if (ws !== this.displaySocket || this.rejectedSockets.has(ws)) return;
    this.state = updated;

    // Keep the controller-seat invariant when reducing maxControllers.
    if (updated.maxControllers < 2 && this.controllers.has(2)) {
      const seat2 = this.controllers.get(2);
      this.controllers.delete(2);
      this.participants.delete("p2");
      this.rejectSocket(seat2, CLOSE_CODE.SEAT_UNAVAILABLE, "seat disabled");
      this.sendToDisplay({ type: "controllerDisconnected", seat: 2 });
    }

    this.broadcastRoom();
    if (Object.prototype.hasOwnProperty.call(updates, "game")) {
      this.relayToControllers({ type: "game", game: updates.game });
    }
  }

  handleDisplayLeave(ws) {
    if (ws !== this.displaySocket) return;
    const others = Array.from(this.participants.values()).filter(
      (participant) => participant.id !== "display",
    );
    this.displaySocket = null;
    this.controllers.clear();
    this.spectators.clear();
    this.participants.clear();
    this.closeGracefully(ws, "left");
    for (const participant of others) {
      sendJson(participant.ws, { type: "displayDisconnected" });
      this.closeGracefully(participant.ws, "room closed");
    }
  }

  onDisplayClose(ws) {
    if (this.displaySocket !== ws) return;
    this.displaySocket = null;
    this.participants.delete("display");
    // Complete the closing handshake if the peer initiated the close.
    try {
      ws.close(1000);
    } catch {
      // Already closed.
    }
    for (const participant of Array.from(this.participants.values())) {
      if (this.rejectedSockets.has(participant.ws)) continue;
      sendJson(participant.ws, { type: "displayDisconnected" });
    }
    this.broadcastRoom();
  }

  // -------------------------------------------------------------------------
  // Controller handlers
  // -------------------------------------------------------------------------

  onControllerMessage(ws, seat, event) {
    if (this.controllers.get(seat) !== ws) return;
    if (this.rejectedSockets.has(ws)) return;
    const msg = parseJsonFrame(event.data);
    if (!msg) {
      this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid message");
      return;
    }
    const participantId = participantIdForController(seat);

    if (msg.type === "signal") {
      this.handleSignal(participantId, ws, msg);
      return;
    }
    if (msg.type === "bye" || msg.type === "leave") {
      this.handleControllerLeave(ws, seat);
      return;
    }
    if (msg.type === "input") {
      if (
        !Number.isSafeInteger(msg.seq) ||
        msg.seq < 0 ||
        !Number.isSafeInteger(msg.buttons) ||
        msg.buttons < 0
      ) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid input");
        return;
      }
      const buttons = msg.buttons & BUTTON_MASK;
      if (seat === 1) {
        this.relayToDisplay({ type: "input", seq: msg.seq, buttons });
      } else {
        this.relayToDisplay({ type: "input", seq: msg.seq, buttons, seat });
      }
      return;
    }
    if (msg.type === "ping") {
      if (!isFiniteNumber(msg.id) || !isNonNegativeFiniteNumber(msg.t0)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid ping");
        return;
      }
      if (seat === 1) {
        this.relayToDisplay({ type: "ping", id: msg.id, t0: msg.t0 });
      } else {
        this.relayToDisplay({ type: "ping", id: msg.id, t0: msg.t0, seat });
      }
      return;
    }
    if (msg.type === "home") {
      if (!isCanonicalHomeFrame(msg)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid home");
        return;
      }
      if (seat === 1) {
        this.relayToDisplay({ type: "home" });
      } else {
        this.relayToDisplay({ type: "home", seat });
      }
      return;
    }
    this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "unsupported message");
  }

  handleControllerLeave(ws, seat) {
    if (this.controllers.get(seat) !== ws) return;
    this.controllers.delete(seat);
    this.participants.delete(participantIdForController(seat));
    this.closeGracefully(ws, "left");
    if (seat === 1) {
      this.sendToDisplay({ type: "controllerDisconnected" });
    } else {
      this.sendToDisplay({ type: "controllerDisconnected", seat: 2 });
    }
    this.broadcastRoom();
  }

  onControllerClose(ws, seat) {
    if (this.controllers.get(seat) !== ws) return;
    this.controllers.delete(seat);
    this.participants.delete(participantIdForController(seat));
    // Complete the closing handshake if the peer initiated the close.
    try {
      ws.close(1000);
    } catch {
      // Already closed.
    }
    if (seat === 1) {
      this.sendToDisplay({ type: "controllerDisconnected" });
    } else {
      this.sendToDisplay({ type: "controllerDisconnected", seat: 2 });
    }
    this.broadcastRoom();
  }

  // -------------------------------------------------------------------------
  // Spectator handlers (read-only: signaling + leave only)
  // -------------------------------------------------------------------------

  onSpectatorMessage(ws, id, event) {
    if (this.spectators.get(id) !== ws) return;
    if (this.rejectedSockets.has(ws)) return;
    const msg = parseJsonFrame(event.data);
    if (!msg) {
      this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid message");
      return;
    }
    if (msg.type === "signal") {
      this.handleSignal(id, ws, msg);
      return;
    }
    if (msg.type === "bye" || msg.type === "leave") {
      this.handleSpectatorLeave(ws, id);
      return;
    }
    // Spectators are read-only: silently deny game/input/control frames so
    // they can never be forwarded to the display.
  }

  handleSpectatorLeave(ws, id) {
    if (this.spectators.get(id) !== ws) return;
    this.spectators.delete(id);
    this.participants.delete(id);
    this.closeGracefully(ws, "left");
    this.broadcastRoom();
  }

  onSpectatorClose(ws, id) {
    if (this.spectators.get(id) !== ws) return;
    this.spectators.delete(id);
    this.participants.delete(id);
    try {
      ws.close(1000);
    } catch {
      // Already closed.
    }
    this.broadcastRoom();
  }

  // -------------------------------------------------------------------------
  // Relay helpers
  // -------------------------------------------------------------------------

  relayToDisplay(payload) {
    const display = this.displaySocket;
    if (!display || this.rejectedSockets.has(display)) return;
    sendJson(display, payload);
  }

  sendToDisplay(payload) {
    this.relayToDisplay(payload);
  }

  relayToControllers(payload) {
    for (const seat of [1, 2]) {
      const ws = this.controllers.get(seat);
      if (!ws || this.rejectedSockets.has(ws)) continue;
      sendJson(ws, payload);
    }
  }
}
