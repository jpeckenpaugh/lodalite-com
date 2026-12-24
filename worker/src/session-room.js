// Lodalite.com wire relay: HTTP session creation + one Durable Object per
// session relaying WebSocket frames between the display and phone controller.
// See docs/implementation-contract.md for the protocol.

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

export class SessionRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.displaySocket = null;
    this.controllerSocket = null;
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
    const oldDisplay = this.displaySocket;
    const oldController = this.controllerSocket;
    this.displaySocket = null;
    this.controllerSocket = null;
    if (oldDisplay) this.rejectSocket(oldDisplay, CLOSE_CODE.EXPIRED, "session expired");
    if (oldController) this.rejectSocket(oldController, CLOSE_CODE.EXPIRED, "session expired");

    const game = normalizeGameId(url.searchParams.get("game"));
    const session = {
      code,
      game,
      createdAt: now,
      expiresAt: now + this.pairingTtlMs(),
      displayToken: randomToken(),
      paired: false,
      controllerToken: null,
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
    if (old && old !== server) {
      this.rejectSocket(old, CLOSE_CODE.REPLACED, "display replaced");
    }
    this.attachDisplay(server);

    // Tell the display the current session state.
    if (!session.paired) {
      sendJson(server, {
        type: "waiting",
        code: session.code,
        expiresAt: session.expiresAt,
        game: sessionGame(session),
      });
    } else if (this.controllerSocket && !this.rejectedSockets.has(this.controllerSocket)) {
      sendJson(server, { type: "controllerConnected", resumed: true });
    } else {
      sendJson(server, { type: "controllerDisconnected" });
    }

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

    const now = Date.now();

    if (!hasToken) {
      if (session.paired) {
        return reject(CLOSE_CODE.USED_OR_INVALID_TOKEN, "pairing code already used");
      }
      if (now >= session.expiresAt) {
        return reject(CLOSE_CODE.EXPIRED, "pairing code expired");
      }
      if (!this.displaySocket || this.rejectedSockets.has(this.displaySocket)) {
        return reject(CLOSE_CODE.DISPLAY_NOT_CONNECTED, "display not connected");
      }

      // Single-use pairing: persist the paired state and reconnect token
      // before announcing success. Keep the code in storage so reconnect can
      // look it up after eviction, but paired=true prevents code reuse.
      const reconnectToken = randomToken();
      const updated = {
        ...session,
        game: sessionGame(session),
        paired: true,
        controllerToken: reconnectToken,
        pairedAt: now,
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

      const old = this.controllerSocket;
      this.controllerSocket = server;
      if (old && old !== server) {
        this.rejectSocket(old, CLOSE_CODE.REPLACED, "controller replaced");
      }
      this.attachController(server);

      sendJson(this.displaySocket, { type: "controllerConnected", resumed: false });
      sendJson(server, {
        type: "paired",
        reconnectToken,
        resumed: false,
        game: sessionGame(updated),
      });
      return new Response(null, { status: 101, webSocket: client });
    }

    if (!session.paired) {
      return reject(CLOSE_CODE.USED_OR_INVALID_TOKEN, "invalid reconnect token");
    }
    if (!session.controllerToken || tokenParam !== session.controllerToken) {
      return reject(CLOSE_CODE.USED_OR_INVALID_TOKEN, "invalid reconnect token");
    }

    const old = this.controllerSocket;
    this.controllerSocket = server;
    if (old && old !== server) {
      this.rejectSocket(old, CLOSE_CODE.REPLACED, "controller replaced");
    }
    this.attachController(server);

    if (this.displaySocket && !this.rejectedSockets.has(this.displaySocket)) {
      sendJson(this.displaySocket, { type: "controllerReconnected" });
    }
    sendJson(server, {
      type: "paired",
      reconnectToken: session.controllerToken,
      resumed: true,
      game: sessionGame(session),
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  attachDisplay(ws) {
    ws.addEventListener("message", (event) => this.onDisplayMessage(ws, event));
    ws.addEventListener("close", () => this.onDisplayClose(ws));
  }

  attachController(ws) {
    ws.addEventListener("message", (event) => this.onControllerMessage(ws, event));
    ws.addEventListener("close", () => this.onControllerClose(ws));
  }

  rejectSocket(ws, code, reason) {
    this.rejectedSockets.add(ws);
    try {
      ws.close(code, reason);
    } catch {
      // Socket may already be closed.
    }
  }

  onDisplayMessage(ws, event) {
    if (ws !== this.displaySocket) return;
    if (this.rejectedSockets.has(ws)) return;
    const msg = parseJsonFrame(event.data);
    if (!msg) {
      this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid message");
      return;
    }

    if (msg.type === "pong") {
      if (!isFiniteNumber(msg.id) || !isNonNegativeFiniteNumber(msg.t0)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid pong");
        return;
      }
      this.relayToController({ type: "pong", id: msg.id, t0: msg.t0 });
      return;
    }
    if (msg.type === "displayStatus") {
      if (!isNonNegativeFiniteNumber(msg.fps)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid displayStatus");
        return;
      }
      this.relayToController({ type: "displayStatus", fps: msg.fps });
      return;
    }
    if (msg.type === "game") {
      if (!isValidGameId(msg.game)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid game");
        return;
      }
      this.relayToController({ type: "game", game: msg.game });
      return;
    }
    this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "unsupported message");
  }

  onControllerMessage(ws, event) {
    if (ws !== this.controllerSocket) return;
    if (this.rejectedSockets.has(ws)) return;
    const msg = parseJsonFrame(event.data);
    if (!msg) {
      this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid message");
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
      this.relayToDisplay({ type: "input", seq: msg.seq, buttons });
      return;
    }
    if (msg.type === "ping") {
      if (!isFiniteNumber(msg.id) || !isNonNegativeFiniteNumber(msg.t0)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid ping");
        return;
      }
      this.relayToDisplay({ type: "ping", id: msg.id, t0: msg.t0 });
      return;
    }
    if (msg.type === "home") {
      if (!isCanonicalHomeFrame(msg)) {
        this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "invalid home");
        return;
      }
      this.relayToDisplay({ type: "home" });
      return;
    }
    this.rejectSocket(ws, CLOSE_CODE.INVALID_MESSAGE, "unsupported message");
  }

  onDisplayClose(ws) {
    if (this.displaySocket !== ws) return;
    this.displaySocket = null;
    // Complete the closing handshake if the peer initiated the close.
    try {
      ws.close(1000);
    } catch {
      // Already closed.
    }
    const controller = this.controllerSocket;
    if (controller && !this.rejectedSockets.has(controller)) {
      sendJson(controller, { type: "displayDisconnected" });
    }
  }

  onControllerClose(ws) {
    if (this.controllerSocket !== ws) return;
    this.controllerSocket = null;
    // Complete the closing handshake if the peer initiated the close.
    try {
      ws.close(1000);
    } catch {
      // Already closed.
    }
    const display = this.displaySocket;
    if (display && !this.rejectedSockets.has(display)) {
      sendJson(display, { type: "controllerDisconnected" });
    }
  }

  relayToDisplay(payload) {
    const display = this.displaySocket;
    if (!display || this.rejectedSockets.has(display)) return;
    sendJson(display, payload);
  }

  relayToController(payload) {
    const controller = this.controllerSocket;
    if (!controller || this.rejectedSockets.has(controller)) return;
    sendJson(controller, payload);
  }
}
