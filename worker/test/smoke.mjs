// Local smoke tests for the Lodalite wire Worker + SessionRoom DO.
// Run with the dev server on 127.0.0.1:8787:
//   node worker/test/smoke.mjs main
//   node worker/test/smoke.mjs ttl   (server started with --var PAIRING_TTL_MS:900)
// Optional lobby env overrides for faster expiry tests:
//   --var LOBBY_INVITE_TTL_MS:800 --var LOBBY_STALE_MS:1500
// Uses only Node built-ins (global fetch/WebSocket, node:net, node:assert).

import assert from "node:assert/strict";
import net from "node:net";

const BASE = process.env.BASE_URL || "http://127.0.0.1:8787";
const WS_BASE = BASE.replace(/^http/, "ws");
const BASE_URL = new URL(BASE);
const PORT = Number(BASE_URL.port || (BASE_URL.protocol === "https:" ? 443 : 80));

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout: ${label}`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

class TestClient {
  constructor(url, name) {
    this.name = name;
    this.url = url;
    this.messages = [];
    this.waiters = [];
    // Room roster frames are tracked separately so legacy pairing/relay
    // assertions keep seeing only their original message stream.
    this.roomMessages = [];
    this.roomWaiters = [];
    this.openedFlag = false;
    this.closedInfo = null;
    this.closed = new Promise((resolve) => {
      this.resolveClosed = resolve;
    });
    this.ws = new WebSocket(url);
    this.ws.addEventListener("open", () => {
      this.openedFlag = true;
    });
    this.ws.addEventListener("message", (event) => {
      let parsed;
      if (typeof event.data === "string") {
        try {
          parsed = JSON.parse(event.data);
        } catch {
          parsed = event.data;
        }
      } else {
        parsed = event.data;
      }
      if (parsed && typeof parsed === "object" && parsed.type === "room") {
        const roomWaiter = this.roomWaiters.shift();
        if (roomWaiter) roomWaiter.resolve(parsed);
        else this.roomMessages.push(parsed);
        return;
      }
      const waiter = this.waiters.shift();
      if (waiter) waiter.resolve(parsed);
      else this.messages.push(parsed);
    });
    this.ws.addEventListener("close", (event) => {
      this.closedInfo = {
        code: event.code,
        reason: event.reason,
        wasClean: event.wasClean,
      };
      this.resolveClosed(this.closedInfo);
      while (this.waiters.length) {
        const waiter = this.waiters.shift();
        waiter.reject(
          new Error(
            `${this.name}: closed (${event.code} ${event.reason}) while waiting for a message`,
          ),
        );
      }
      while (this.roomWaiters.length) {
        const waiter = this.roomWaiters.shift();
        waiter.reject(
          new Error(
            `${this.name}: closed (${event.code} ${event.reason}) while waiting for a room message`,
          ),
        );
      }
    });
    this.ws.addEventListener("error", () => {
      // Close event carries the code; error here is expected for rejected handshakes.
    });
  }

  async waitOpen(timeout = 3000) {
    if (this.openedFlag) return this;
    if (this.closedInfo) {
      throw new Error(`${this.name}: closed before open (${this.closedInfo.code})`);
    }
    await withTimeout(
      new Promise((resolve, reject) => {
        const onOpen = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          reject(
            new Error(
              `${this.name}: closed before open (${this.closedInfo?.code} ${this.closedInfo?.reason})`,
            ),
          );
        };
        const cleanup = () => {
          this.ws.removeEventListener("open", onOpen);
          this.ws.removeEventListener("close", onClose);
        };
        this.ws.addEventListener("open", onOpen);
        this.ws.addEventListener("close", onClose);
        if (this.openedFlag) onOpen();
      }),
      timeout,
      `${this.name}: open`,
    );
    return this;
  }

  send(payload) {
    if (typeof payload === "string") this.ws.send(payload);
    else this.ws.send(JSON.stringify(payload));
  }

  async nextMessage(timeout = 2500) {
    if (this.messages.length > 0) return this.messages.shift();
    if (this.closedInfo) {
      throw new Error(
        `${this.name}: closed (${this.closedInfo.code} ${this.closedInfo.reason}) before expected message`,
      );
    }
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      const timer = setTimeout(() => {
        const index = this.waiters.indexOf(waiter);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(new Error(`${this.name}: timed out waiting for message`));
      }, timeout);
      this.waiters.push(waiter);
    });
  }

  async nextRoom(timeout = 2500) {
    if (this.roomMessages.length > 0) return this.roomMessages.shift();
    if (this.closedInfo) {
      throw new Error(
        `${this.name}: closed (${this.closedInfo.code} ${this.closedInfo.reason}) before expected room message`,
      );
    }
    return new Promise((resolve, reject) => {
      const waiter = {
        resolve: (value) => {
          clearTimeout(timer);
          resolve(value);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      const timer = setTimeout(() => {
        const index = this.roomWaiters.indexOf(waiter);
        if (index >= 0) this.roomWaiters.splice(index, 1);
        reject(new Error(`${this.name}: timed out waiting for room message`));
      }, timeout);
      this.roomWaiters.push(waiter);
    });
  }

  async expectNoMessage(ms = 120) {
    await sleep(ms);
    assert.equal(
      this.messages.length,
      0,
      `${this.name}: unexpected messages ${JSON.stringify(this.messages)}`,
    );
  }

  async waitClose(timeout = 3000) {
    if (this.closedInfo) return this.closedInfo;
    return withTimeout(this.closed, timeout, `${this.name}: close`);
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // already closed
    }
  }

  terminate() {
    this.ws.close();
  }
}

async function expectMessage(client, expected, timeout = 2500) {
  const actual = await client.nextMessage(timeout);
  assert.deepEqual(actual, expected, `${client.name}: unexpected message`);
  return actual;
}

async function expectPaired(client, { resumed, token = null, game = "game-pending" }) {
  const msg = await client.nextMessage();
  assert.equal(msg.type, "paired", `${client.name}: expected paired, got ${JSON.stringify(msg)}`);
  assert.equal(msg.resumed, resumed, `${client.name}: resumed flag`);
  assert.equal(msg.game, game, `${client.name}: game`);
  assert.match(
    msg.reconnectToken,
    /^[0-9a-f]{64}$/,
    `${client.name}: reconnectToken format`,
  );
  if (token !== null) assert.equal(msg.reconnectToken, token);
  assert.deepEqual(
    Object.keys(msg).sort(),
    ["game", "reconnectToken", "resumed", "type"],
    `${client.name}: paired keys`,
  );
  return msg.reconnectToken;
}

async function expectClose(client, code) {
  const info = await client.waitClose();
  assert.equal(
    info.code,
    code,
    `${client.name}: expected close ${code}, got ${info.code} (${info.reason})`,
  );
  return info;
}

function rawHttp(path, { method = "GET", headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: "127.0.0.1", port: PORT }, () => {
      const merged = {
        Host: `127.0.0.1:${PORT}`,
        Connection: "close",
        ...headers,
      };
      let request = `${method} ${path} HTTP/1.1\r\n`;
      for (const [key, value] of Object.entries(merged)) {
        request += `${key}: ${value}\r\n`;
      }
      request += "\r\n";
      socket.write(request);
    });
    let data = "";
    const finish = (raw) => {
      clearTimeout(timer);
      socket.destroy();
      resolve(raw);
    };
    const timer = setTimeout(() => finish(data), 3000);
    socket.on("data", (chunk) => {
      data += chunk.toString("latin1");
      if (data.includes("\r\n\r\n")) finish(data);
    });
    socket.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    socket.on("close", () => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

function rawStatus(raw) {
  const match = /^HTTP\/1\.[01] (\d{3})/.exec(raw);
  assert.ok(match, `no HTTP status in raw response: ${raw.slice(0, 120)}`);
  return Number(match[1]);
}

const UPGRADE_HEADERS = {
  Upgrade: "websocket",
  Connection: "Upgrade",
  "Sec-WebSocket-Key": "dGhlIHNhbXBsZSBub25jZQ==",
  "Sec-WebSocket-Version": "13",
};

async function createSession(origin = null) {
  const headers = {};
  if (origin) headers.Origin = origin;
  const res = await fetch(`${BASE}/api/session`, { method: "POST", headers });
  assert.equal(res.status, 200, "POST /api/session status");
  const data = await res.json();
  assert.match(data.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/, "code alphabet/format");
  assert.ok(Number.isFinite(data.expiresAt), "expiresAt number");
  assert.match(data.displayToken, /^[0-9a-f]{64}$/, "displayToken format");
  assert.deepEqual(
    Object.keys(data).sort(),
    ["code", "displayToken", "expiresAt"],
    "session response keys",
  );
  return { ...data, headers: res.headers };
}

async function createSessionWithBody(body, origin = null) {
  const headers = { "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  const payload = typeof body === "string" ? body : JSON.stringify(body);
  return fetch(`${BASE}/api/session`, { method: "POST", headers, body: payload });
}

async function expectInvalidGameRequest(res, label) {
  assert.equal(res.status, 400, `${label}: expected 400`);
  const data = await res.json();
  assert.ok(typeof data.error === "string" && data.error.length > 0, `${label}: error body`);
}

function displayUrl(code, token) {
  return `${WS_BASE}/ws/display?code=${encodeURIComponent(code)}&token=${encodeURIComponent(token)}`;
}

function controllerUrl(code, token = null, seat = null) {
  let base = `${WS_BASE}/ws/controller?code=${encodeURIComponent(code)}`;
  if (seat !== null) base += `&seat=${encodeURIComponent(seat)}`;
  return token === null ? base : `${base}&token=${encodeURIComponent(token)}`;
}

function watchUrl(code) {
  return `${WS_BASE}/ws/watch?code=${encodeURIComponent(code)}`;
}

async function expectRoom(client, predicate) {
  const room = await client.nextRoom();
  assert.equal(room.type, "room", `${client.name}: expected room`);
  assert.equal(room.maxParticipants, 14, `${client.name}: room maxParticipants`);
  assert.ok(Array.isArray(room.participants), `${client.name}: room participants`);
  if (predicate) predicate(room);
  return room;
}

function participantIds(room) {
  return room.participants.map((p) => p.id);
}

async function testHealthAndCors() {
  const health = await fetch(`${BASE}/health`);
  assert.equal(health.status, 200);
  const body = await health.json();
  assert.equal(body.ok, true);
  assert.ok(body.service);

  const resOrigin = await fetch(`${BASE}/health`, {
    headers: { Origin: "https://lodalite.com" },
  });
  assert.equal(resOrigin.status, 200);
  assert.equal(
    resOrigin.headers.get("access-control-allow-origin"),
    "https://lodalite.com",
  );
  assert.match(resOrigin.headers.get("vary") || "", /Origin/i);

  for (const origin of [
    "http://localhost:3000",
    "http://127.0.0.1:8080",
    "https://localhost:8443",
  ]) {
    const res = await fetch(`${BASE}/health`, { headers: { Origin: origin } });
    assert.equal(res.status, 200, `health allowed origin ${origin}`);
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
  }

  const bad = await fetch(`${BASE}/health`, {
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(bad.status, 403);
  assert.equal(bad.headers.get("access-control-allow-origin"), null);

  const preflight = await fetch(`${BASE}/api/session`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://lodalite.com",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(
    preflight.headers.get("access-control-allow-origin"),
    "https://lodalite.com",
  );
  assert.match(preflight.headers.get("access-control-allow-methods") || "", /POST/);
  assert.match(
    preflight.headers.get("access-control-allow-headers") || "",
    /Content-Type/i,
  );

  const preflightLocal = await fetch(`${BASE}/ws/controller`, {
    method: "OPTIONS",
    headers: {
      Origin: "http://localhost:5173",
      "Access-Control-Request-Method": "GET",
    },
  });
  assert.equal(preflightLocal.status, 204);
  assert.equal(
    preflightLocal.headers.get("access-control-allow-origin"),
    "http://localhost:5173",
  );

  const preflightBad = await fetch(`${BASE}/api/session`, {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(preflightBad.status, 403);

  const sessionCors = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { Origin: "https://lodalite.com" },
  });
  assert.equal(sessionCors.status, 200);
  assert.equal(
    sessionCors.headers.get("access-control-allow-origin"),
    "https://lodalite.com",
  );
  assert.equal(sessionCors.headers.get("cache-control"), "no-store");

  const sessionBadOrigin = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(sessionBadOrigin.status, 403);

  const getSessionRes = await fetch(`${BASE}/api/session`);
  assert.equal(getSessionRes.status, 405);
  assert.equal(getSessionRes.headers.get("allow"), "POST");

  const notFound = await fetch(`${BASE}/nope`);
  assert.equal(notFound.status, 404);

  const noUpgrade = await rawHttp("/ws/controller?code=ABC234");
  assert.equal(rawStatus(noUpgrade), 426);

  console.log("PASS health, CORS, preflight, 404/405/426");
}

async function testGameMetadata() {
  // Invalid JSON and invalid game slugs are rejected with 400.
  const invalidCases = [
    ["invalid JSON", "{not json"],
    ["trailing JSON garbage", '{"game":"vacuum-town"} extra'],
    ["JSON array body", []],
    ["JSON null body", null],
    ["JSON string body", "vacuum-town"],
    ["numeric game", { game: 7 }],
    ["null game", { game: null }],
    ["empty game", { game: "" }],
    ["uppercase game", { game: "Vacuum-Town" }],
    ["space in game", { game: "vacuum town" }],
    ["underscore in game", { game: "vacuum_town" }],
    ["too long game", { game: "a".repeat(33) }],
  ];
  for (const [label, body] of invalidCases) {
    const res = await createSessionWithBody(body);
    await expectInvalidGameRequest(res, label);
  }

  // Empty body and {} still create a default game-pending session.
  const emptyObjRes = await createSessionWithBody({});
  assert.equal(emptyObjRes.status, 200, "{} body defaults to game-pending");
  const emptyObj = await emptyObjRes.json();
  assert.match(emptyObj.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.deepEqual(
    Object.keys(emptyObj).sort(),
    ["code", "displayToken", "expiresAt"],
    "{} response keys",
  );
  const emptyBodyRes = await createSessionWithBody("");
  assert.equal(emptyBodyRes.status, 200, "empty body defaults to game-pending");
  const emptyBody = await emptyBodyRes.json();
  assert.match(emptyBody.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);

  // Custom game is persisted and returned in waiting + paired messages.
  const customRes = await createSessionWithBody({ game: "vacuum-town" });
  assert.equal(customRes.status, 200, "custom game session creation status");
  const custom = await customRes.json();
  assert.match(custom.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  assert.deepEqual(
    Object.keys(custom).sort(),
    ["code", "displayToken", "expiresAt"],
    "custom session response keys",
  );

  const display = new TestClient(
    displayUrl(custom.code, custom.displayToken),
    "custom-game-display",
  );
  await display.waitOpen();
  await expectMessage(display, {
    type: "waiting",
    code: custom.code,
    expiresAt: custom.expiresAt,
    game: "vacuum-town",
  });

  const controller = new TestClient(controllerUrl(custom.code), "custom-game-controller");
  await controller.waitOpen();
  const token = await expectPaired(controller, { resumed: false, game: "vacuum-town" });
  await expectMessage(display, { type: "controllerConnected", resumed: false });

  controller.close();
  await expectClose(controller, 1000);
  await expectMessage(display, { type: "controllerDisconnected" });

  const reconnected = new TestClient(
    controllerUrl(custom.code, token),
    "custom-game-reconnect",
  );
  await reconnected.waitOpen();
  await expectPaired(reconnected, { resumed: true, token, game: "vacuum-town" });
  await expectMessage(display, { type: "controllerReconnected" });

  reconnected.close();
  await expectClose(reconnected, 1000);
  await expectMessage(display, { type: "controllerDisconnected" });
  display.close();
  await expectClose(display, 1000);

  // Unknown but well-formed game slugs are accepted by the Worker.
  const unknownRes = await createSessionWithBody({ game: "future-game-9" });
  assert.equal(unknownRes.status, 200, "unknown valid game slug accepted");
  const unknown = await unknownRes.json();
  const unknownDisplay = new TestClient(
    displayUrl(unknown.code, unknown.displayToken),
    "unknown-game-display",
  );
  await unknownDisplay.waitOpen();
  await expectMessage(unknownDisplay, {
    type: "waiting",
    code: unknown.code,
    expiresAt: unknown.expiresAt,
    game: "future-game-9",
  });
  unknownDisplay.close();
  await expectClose(unknownDisplay, 1000);

  console.log("PASS game metadata: default, custom waiting/paired/reconnect, 400 validation");
}

async function testArcadeRelay() {
  const res = await createSessionWithBody({ game: "arcade-library" });
  assert.equal(res.status, 200, "arcade-library session creation status");
  const session = await res.json();
  const { code, displayToken, expiresAt } = session;

  const display = new TestClient(displayUrl(code, displayToken), "arcade-display");
  await display.waitOpen();
  await expectMessage(display, {
    type: "waiting",
    code,
    expiresAt,
    game: "arcade-library",
  });

  const controller = new TestClient(controllerUrl(code), "arcade-controller");
  await controller.waitOpen();
  const token = await expectPaired(controller, {
    resumed: false,
    game: "arcade-library",
  });
  await expectMessage(display, { type: "controllerConnected", resumed: false });

  // Display -> controller: canonical game relay with extra fields stripped.
  display.send({ type: "game", game: "ldl-001", junk: true });
  await expectMessage(controller, { type: "game", game: "ldl-001" });
  display.send({ type: "game", game: "arcade-library" });
  await expectMessage(controller, { type: "game", game: "arcade-library" });

  // Controller -> display: canonical home relay (no bitmask).
  controller.send({ type: "home" });
  await expectMessage(display, { type: "home" });
  // Home is valid activity; the connection stays open and relays input.
  controller.send({ type: "input", seq: 1, buttons: 0 });
  await expectMessage(display, { type: "input", seq: 1, buttons: 0 });

  // Non-canonical home frames (extra fields/bitmask junk) close with 4005.
  controller.send({ type: "home", buttons: 16 });
  await expectClose(controller, 4005);
  await expectMessage(display, { type: "controllerDisconnected" });

  // Reconnect token survives and keeps the initial session metadata.
  const controller2 = new TestClient(controllerUrl(code, token), "arcade-controller-2");
  await controller2.waitOpen();
  await expectPaired(controller2, { resumed: true, token, game: "arcade-library" });
  await expectMessage(display, { type: "controllerReconnected" });
  display.send({ type: "game", game: "ldl-020" });
  await expectMessage(controller2, { type: "game", game: "ldl-020" });

  // Malformed display -> controller game frames close the display with 4005.
  let activeDisplay = display;
  const malformedGames = [
    ["uppercase slug", { type: "game", game: "LDL-001" }],
    ["empty slug", { type: "game", game: "" }],
    ["non-string slug", { type: "game", game: 7 }],
    ["missing slug", { type: "game" }],
    ["too-long slug", { type: "game", game: "a".repeat(33) }],
    ["invalid characters", { type: "game", game: "ldl 001" }],
  ];
  for (let i = 0; i < malformedGames.length; i++) {
    const [label, frame] = malformedGames[i];
    if (i > 0) {
      activeDisplay = new TestClient(
        displayUrl(code, displayToken),
        `arcade-display-bad-${i}`,
      );
      await activeDisplay.waitOpen();
      await expectMessage(activeDisplay, {
        type: "controllerConnected",
        resumed: true,
      });
    }
    activeDisplay.send(frame);
    const closeInfo = await expectClose(activeDisplay, 4005);
    assert.ok(label && closeInfo, "malformed game frame rejected");
    await expectMessage(controller2, { type: "displayDisconnected" });
  }

  // A fresh display can still attach and relay after the rejected frames.
  const displayAfter = new TestClient(
    displayUrl(code, displayToken),
    "arcade-display-after",
  );
  await displayAfter.waitOpen();
  await expectMessage(displayAfter, { type: "controllerConnected", resumed: true });
  displayAfter.send({ type: "game", game: "ldl-007" });
  await expectMessage(controller2, { type: "game", game: "ldl-007" });

  controller2.close();
  await expectClose(controller2, 1000);
  await expectMessage(displayAfter, { type: "controllerDisconnected" });
  displayAfter.close();
  await expectClose(displayAfter, 1000);

  console.log(
    "PASS arcade relay: game display->controller, home controller->display, malformed 4005",
  );
}

async function testMainFlow() {
  const session = await createSession("https://lodalite.com");
  const { code, expiresAt, displayToken } = session;
  const ttl = expiresAt - Date.now();
  assert.ok(ttl > 240_000 && ttl <= 300_000, `default TTL ~5min, got ${ttl}`);

  // Controller without display must be rejected with 4003 and not consume code.
  const noDisplay = new TestClient(controllerUrl(code), "controller-no-display");
  await expectClose(noDisplay, 4003);

  // Display connects and receives waiting.
  const display1 = new TestClient(displayUrl(code, displayToken), "display1");
  await display1.waitOpen();
  await expectMessage(display1, {
    type: "waiting",
    code,
    expiresAt,
    game: "game-pending",
  });

  // Controller pairs without token.
  const c1 = new TestClient(controllerUrl(code), "controller1");
  await c1.waitOpen();
  const token = await expectPaired(c1, { resumed: false });
  await expectMessage(display1, { type: "controllerConnected", resumed: false });

  // Code reuse and bad token are rejected with 4002.
  const reuse = new TestClient(controllerUrl(code), "controller-reuse");
  await expectClose(reuse, 4002);
  const badToken = new TestClient(controllerUrl(code, "deadbeef"), "controller-bad-token");
  await expectClose(badToken, 4002);

  // Relayed input (buttons masked to 10 bits, extra fields stripped).
  c1.send({ type: "input", seq: 1, buttons: 3, extra: "ignored" });
  await expectMessage(display1, { type: "input", seq: 1, buttons: 3 });
  c1.send({ type: "input", seq: 2, buttons: 1027 });
  await expectMessage(display1, { type: "input", seq: 2, buttons: 3 });
  // Stale/allowed-shape frames are still relayed; the display handles dedupe.
  c1.send({ type: "input", seq: 1, buttons: 0 });
  await expectMessage(display1, { type: "input", seq: 1, buttons: 0 });

  // Ping/pong and displayStatus pathways.
  c1.send({ type: "ping", id: 42, t0: 1000.5 });
  await expectMessage(display1, { type: "ping", id: 42, t0: 1000.5 });
  display1.send({ type: "pong", id: 42, t0: 1000.5, junk: true });
  await expectMessage(c1, { type: "pong", id: 42, t0: 1000.5 });
  display1.send({ type: "displayStatus", fps: 59.94, junk: true });
  await expectMessage(c1, { type: "displayStatus", fps: 59.94 });

  // Malformed UTF-8/JSON frame rejected with 4005; display notified.
  c1.send("{not json");
  await expectClose(c1, 4005);
  await expectMessage(display1, { type: "controllerDisconnected" });

  // Reconnect with token works and notifies display.
  const c2 = new TestClient(controllerUrl(code, token), "controller2");
  await c2.waitOpen();
  await expectPaired(c2, { resumed: true, token });
  await expectMessage(display1, { type: "controllerReconnected" });

  // Non-integer input rejected with 4005 and never relayed.
  c2.send({ type: "input", seq: 1.5, buttons: 1 });
  await expectClose(c2, 4005);
  await expectMessage(display1, { type: "controllerDisconnected" });

  // String buttons rejected with 4005.
  const c2b = new TestClient(controllerUrl(code, token), "controller2b");
  await c2b.waitOpen();
  await expectPaired(c2b, { resumed: true, token });
  await expectMessage(display1, { type: "controllerReconnected" });
  c2b.send({ type: "input", seq: 1, buttons: "3" });
  await expectClose(c2b, 4005);
  await expectMessage(display1, { type: "controllerDisconnected" });

  // Wrong-direction type rejected with 4005.
  const c3 = new TestClient(controllerUrl(code, token), "controller3");
  await c3.waitOpen();
  await expectPaired(c3, { resumed: true, token });
  await expectMessage(display1, { type: "controllerReconnected" });
  c3.send({ type: "pong", id: 1, t0: 1 });
  await expectClose(c3, 4005);
  await expectMessage(display1, { type: "controllerDisconnected" });

  // Controller reconnect replaces a live controller socket without notifying
  // the display that the controller disconnected.
  const c4 = new TestClient(controllerUrl(code, token), "controller4");
  await c4.waitOpen();
  await expectPaired(c4, { resumed: true, token });
  await expectMessage(display1, { type: "controllerReconnected" });

  const c5 = new TestClient(controllerUrl(code, token), "controller5");
  await c5.waitOpen();
  await expectPaired(c5, { resumed: true, token });
  await expectMessage(display1, { type: "controllerReconnected" });
  await expectClose(c4, 4000);
  await display1.expectNoMessage(120);

  c5.send({ type: "input", seq: 3, buttons: 1 });
  await expectMessage(display1, { type: "input", seq: 3, buttons: 1 });

  // A newer display connection with the same valid token replaces the old one.
  const display2 = new TestClient(displayUrl(code, displayToken), "display2");
  await display2.waitOpen();
  await expectMessage(display2, { type: "controllerConnected", resumed: true });
  await expectClose(display1, 4000);
  await c5.expectNoMessage(120);
  c5.send({ type: "input", seq: 4, buttons: 16 });
  await expectMessage(display2, { type: "input", seq: 4, buttons: 16 });

  // Display invalid frames are rejected and controller gets displayDisconnected.
  display2.send(JSON.stringify({ type: "displayStatus", fps: "fast" }));
  await expectClose(display2, 4005);
  await expectMessage(c5, { type: "displayDisconnected" });
  c5.send({ type: "input", seq: 5, buttons: 0 });
  await c5.expectNoMessage(120);

  // Display reconnect while controller is live; relay continues.
  const display3 = new TestClient(displayUrl(code, displayToken), "display3");
  await display3.waitOpen();
  await expectMessage(display3, { type: "controllerConnected", resumed: true });
  c5.send({ type: "input", seq: 6, buttons: 5 });
  await expectMessage(display3, { type: "input", seq: 6, buttons: 5 });
  display3.send({ type: "displayStatus", fps: 60 });
  await expectMessage(c5, { type: "displayStatus", fps: 60 });
  display3.close();
  await expectClose(display3, 1000);
  await expectMessage(c5, { type: "displayDisconnected" });

  // Display reconnect again, then controller disconnect notification.
  const display4 = new TestClient(displayUrl(code, displayToken), "display4");
  await display4.waitOpen();
  await expectMessage(display4, { type: "controllerConnected", resumed: true });
  c5.close();
  await expectClose(c5, 1000);
  await expectMessage(display4, { type: "controllerDisconnected" });

  const c6 = new TestClient(controllerUrl(code, token), "controller6");
  await c6.waitOpen();
  await expectPaired(c6, { resumed: true, token });
  await expectMessage(display4, { type: "controllerReconnected" });
  c6.close();
  await expectClose(c6, 1000);
  await expectMessage(display4, { type: "controllerDisconnected" });
  display4.close();
  await expectClose(display4, 1000);

  console.log("PASS pairing, relay, masking, validation, close codes 4000/4002/4003/4005");
}

async function testPreUpgradeAndOrigins() {
  const { code, displayToken } = await createSession();

  const unknownDisplay = await rawHttp(
    `/ws/display?code=000000&token=x`,
    { headers: UPGRADE_HEADERS },
  );
  assert.equal(rawStatus(unknownDisplay), 404, "unknown display session -> 404");

  const badDisplayToken = await rawHttp(
    `/ws/display?code=${code}&token=not-the-token`,
    { headers: UPGRADE_HEADERS },
  );
  assert.equal(rawStatus(badDisplayToken), 401, "bad display token -> 401");

  const missingDisplayToken = await rawHttp(
    `/ws/display?code=${code}`,
    { headers: UPGRADE_HEADERS },
  );
  assert.equal(rawStatus(missingDisplayToken), 401, "missing display token -> 401");

  const evilOrigin = await rawHttp(
    `/ws/display?code=${code}&token=not-the-token`,
    { headers: { ...UPGRADE_HEADERS, Origin: "https://evil.example" } },
  );
  assert.equal(rawStatus(evilOrigin), 403, "evil WS origin -> 403");

  for (const origin of [
    "https://lodalite.com",
    "http://localhost:3000",
    "http://127.0.0.1:9999",
    "https://lodalite-wire.example.workers.dev",
  ]) {
    const res = await rawHttp(
      `/ws/display?code=${code}&token=not-the-token`,
      { headers: { ...UPGRADE_HEADERS, Origin: origin } },
    );
    assert.equal(rawStatus(res), 401, `WS origin allowed: ${origin}`);
  }

  // Allowed origin reaches the DO and completes the upgrade with 101.
  const allowedUpgrade = await rawHttp(
    `/ws/display?code=${code}&token=${displayToken}`,
    { headers: { ...UPGRADE_HEADERS, Origin: "https://lodalite.com" } },
  );
  assert.equal(rawStatus(allowedUpgrade), 101, "allowed origin upgrade -> 101");

  // Unknown controller session closes with 4004 (after upgrade).
  const unknownController = new TestClient(controllerUrl("000000"), "controller-unknown");
  await expectClose(unknownController, 4004);

  // Missing code on a WS upgrade fails pre-upgrade with 404.
  const missingCode = await rawHttp(`/ws/controller`, { headers: UPGRADE_HEADERS });
  assert.equal(rawStatus(missingCode), 404, "missing code -> 404");

  console.log("PASS pre-upgrade 401/404, WS origin validation, close 4004");
}

async function postLeaderboard(body, headers = {}) {
  const merged = { "Content-Type": "application/json", ...headers };
  return fetch(`${BASE}/api/leaderboard`, {
    method: "POST",
    headers: merged,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function getLeaderboard(query = "", headers = {}) {
  return fetch(`${BASE}/api/leaderboard${query}`, { headers });
}

function assertEntryShape(entry) {
  assert.deepEqual(
    Object.keys(entry).sort(),
    ["at", "cycle", "gameId", "name", "score", "tier", "time"],
    "leaderboard entry keys",
  );
  assert.equal(typeof entry.name, "string");
  assert.equal(typeof entry.gameId, "string");
  assert.equal(typeof entry.tier, "string");
  assert.ok(Number.isInteger(entry.cycle));
  assert.ok(Number.isInteger(entry.score));
  assert.ok(entry.time === null || (typeof entry.time === "number" && Number.isFinite(entry.time)));
  assert.ok(Number.isFinite(entry.at));
}

function assertSorted(entries) {
  for (let i = 1; i < entries.length; i++) {
    const a = entries[i - 1];
    const b = entries[i];
    if (a.score !== b.score) {
      assert.ok(a.score > b.score, `score order at ${i}: ${a.score} vs ${b.score}`);
      continue;
    }
    if (a.time !== null && b.time !== null && a.time !== b.time) {
      assert.ok(a.time < b.time, `time order at ${i}: ${a.time} vs ${b.time}`);
      continue;
    }
    if ((a.time === null) !== (b.time === null)) {
      assert.ok(a.time !== null, `timed entries sort before untimed at ${i}`);
      continue;
    }
    assert.ok(a.at <= b.at, `at order at ${i}: ${a.at} vs ${b.at}`);
  }
}

async function testLeaderboard() {
  const suffix = Date.now().toString(36);
  const gameA = `lb-${suffix}-a`;
  const gameB = `lb-${suffix}-b`;
  const gameC = `lb-${suffix}-c`;

  // Validation: malformed request bodies and fields are rejected with 400.
  const invalidCases = [
    ["invalid JSON", "{not json"],
    ["empty body", ""],
    ["array body", []],
    ["null body", null],
    ["string body", "hello"],
    ["missing name", { gameId: gameA, tier: "easy", cycle: 1, score: 1 }],
    ["non-string name", { name: 42, gameId: gameA, tier: "easy", cycle: 1, score: 1 }],
    ["empty name", { name: "   ", gameId: gameA, tier: "easy", cycle: 1, score: 1 }],
    [
      "too long name",
      { name: "A".repeat(17), gameId: gameA, tier: "easy", cycle: 1, score: 1 },
    ],
    [
      "invalid name char",
      { name: "bad!name", gameId: gameA, tier: "easy", cycle: 1, score: 1 },
    ],
    ["invalid game id", { name: "A", gameId: "Bad_Game", tier: "easy", cycle: 1, score: 1 }],
    ["empty game id", { name: "A", gameId: "", tier: "easy", cycle: 1, score: 1 }],
    ["invalid tier", { name: "A", gameId: gameA, tier: "hard", cycle: 1, score: 1 }],
    ["uppercase tier", { name: "A", gameId: gameA, tier: "Easy", cycle: 1, score: 1 }],
    ["cycle zero", { name: "A", gameId: gameA, tier: "easy", cycle: 0, score: 1 }],
    ["cycle too high", { name: "A", gameId: gameA, tier: "easy", cycle: 100, score: 1 }],
    ["cycle float", { name: "A", gameId: gameA, tier: "easy", cycle: 1.5, score: 1 }],
    ["cycle string", { name: "A", gameId: gameA, tier: "easy", cycle: "1", score: 1 }],
    ["easy cycle mismatch", { name: "A", gameId: gameA, tier: "easy", cycle: 2, score: 1 }],
    ["medium cycle mismatch", { name: "A", gameId: gameA, tier: "medium", cycle: 1, score: 1 }],
    ["pro cycle mismatch", { name: "A", gameId: gameA, tier: "pro", cycle: 4, score: 1 }],
    ["ascend cycle mismatch", { name: "A", gameId: gameA, tier: "ascend", cycle: 3, score: 1 }],
    ["negative score", { name: "A", gameId: gameA, tier: "easy", cycle: 1, score: -1 }],
    ["float score", { name: "A", gameId: gameA, tier: "easy", cycle: 1, score: 1.5 }],
    ["score too high", { name: "A", gameId: gameA, tier: "easy", cycle: 1, score: 1000000000 }],
    ["string score", { name: "A", gameId: gameA, tier: "easy", cycle: 1, score: "10" }],
    ["negative time", { name: "A", gameId: gameA, tier: "easy", cycle: 1, score: 1, time: -0.1 }],
    ["string time", { name: "A", gameId: gameA, tier: "easy", cycle: 1, score: 1, time: "5" }],
  ];
  for (const [label, body] of invalidCases) {
    const res = await postLeaderboard(body);
    assert.equal(res.status, 400, `leaderboard validation ${label}: expected 400`);
    const data = await res.json();
    assert.ok(typeof data.error === "string" && data.error.length > 0, `${label}: error body`);
  }

  // Submit + ordering: score desc, numeric time asc, then at asc.
  const first = await postLeaderboard({
    name: "  alice ",
    gameId: gameA,
    tier: "easy",
    cycle: 1,
    score: 100,
    time: 12.5,
  });
  assert.equal(first.status, 200, "first submission status");
  const firstData = await first.json();
  assert.deepEqual(Object.keys(firstData).sort(), ["entries", "entry", "ok"], "POST keys");
  assert.equal(firstData.ok, true);
  assert.equal(firstData.entry.name, "ALICE", "name trimmed and uppercased");
  assert.equal(firstData.entry.time, 12.5);
  assertEntryShape(firstData.entry);
  assert.ok(Array.isArray(firstData.entries) && firstData.entries.length <= 20);
  assertSorted(firstData.entries);
  assert.ok(
    firstData.entries.every((entry) => entry.gameId !== undefined),
    "POST entries contain entries",
  );

  const second = await postLeaderboard({
    name: "bob",
    gameId: gameA,
    tier: "easy",
    cycle: 1,
    score: 100,
    time: 8,
  });
  assert.equal(second.status, 200);
  const bob = (await second.json()).entry;
  assert.equal(bob.name, "BOB");

  await sleep(5);
  const fourth = await postLeaderboard({
    name: "dave",
    gameId: gameA,
    tier: "easy",
    cycle: 1,
    score: 100,
    time: 8,
  });
  assert.equal(fourth.status, 200);
  assert.ok(fourth && (await fourth.json()).entry);

  const third = await postLeaderboard({
    name: "carol",
    gameId: gameA,
    tier: "easy",
    cycle: 1,
    score: 100,
    time: null,
  });
  assert.equal(third.status, 200);
  assert.equal((await third.json()).entry.time, null);

  const high = await postLeaderboard({
    name: "high",
    gameId: gameA,
    tier: "easy",
    cycle: 1,
    score: 200,
  });
  assert.equal(high.status, 200);
  assert.equal((await high.json()).entry.time, null, "omitted time becomes null");

  const medium = await postLeaderboard({
    name: "mid",
    gameId: gameA,
    tier: "medium",
    cycle: 2,
    score: 300,
    time: 3,
  });
  assert.equal(medium.status, 200);
  const ascend = await postLeaderboard({
    name: "asc",
    gameId: gameA,
    tier: "ascend",
    cycle: 4,
    score: 50,
    time: 1,
  });
  assert.equal(ascend.status, 200);

  const filtered = await getLeaderboard(
    `?game=${encodeURIComponent(gameA)}&tier=easy`,
    { Origin: "https://lodalite.com" },
  );
  assert.equal(filtered.status, 200);
  assert.equal(filtered.headers.get("access-control-allow-origin"), "https://lodalite.com");
  assert.equal(filtered.headers.get("cache-control"), "no-store");
  assert.match(filtered.headers.get("content-type") || "", /application\/json/);
  const filteredData = await filtered.json();
  assert.deepEqual(Object.keys(filteredData), ["entries"], "GET response shape");
  assert.deepEqual(
    filteredData.entries.map((e) => e.name),
    ["HIGH", "BOB", "DAVE", "ALICE", "CAROL"],
    "filtered ordering: score desc, time asc, at asc",
  );
  assertSorted(filteredData.entries);
  for (const entry of filteredData.entries) assertEntryShape(entry);

  const byGame = await (await getLeaderboard(`?game=${gameA}`)).json();
  assert.deepEqual(
    byGame.entries.map((e) => e.name),
    ["MID", "HIGH", "BOB", "DAVE", "ALICE", "CAROL", "ASC"],
    "game-only filter across tiers",
  );
  assertSorted(byGame.entries);

  const byTier = await (await getLeaderboard("?tier=easy&limit=50")).json();
  assert.ok(byTier.entries.every((e) => e.tier === "easy"), "tier-only filter");
  assertSorted(byTier.entries);

  const byBoth = await (
    await getLeaderboard(`?game=${gameA}&tier=ascend&limit=5`)
  ).json();
  assert.equal(byBoth.entries.length, 1);
  assert.equal(byBoth.entries[0].name, "ASC");
  assert.equal(byBoth.entries[0].cycle, 4);

  const limited = await (
    await getLeaderboard(`?game=${gameA}&tier=easy&limit=2`)
  ).json();
  assert.deepEqual(
    limited.entries.map((e) => e.name),
    ["HIGH", "BOB"],
    "limit query",
  );

  for (const badLimit of ["0", "-1", "abc", "1.5", ""]) {
    const res = await getLeaderboard(`?limit=${badLimit}`);
    assert.equal(res.status, 400, `bad limit ${JSON.stringify(badLimit)}`);
  }
  const badGameQuery = await getLeaderboard("?game=Bad_Game");
  assert.equal(badGameQuery.status, 400, "GET invalid game");
  const badTierQuery = await getLeaderboard("?tier=hard");
  assert.equal(badTierQuery.status, 400, "GET invalid tier");

  // Limit cap: 55 entries in one bucket, requesting 200 yields the top 50.
  for (let i = 1; i <= 55; i++) {
    const res = await postLeaderboard({
      name: `P${i}`,
      gameId: gameB,
      tier: "pro",
      cycle: 3,
      score: i,
      time: i,
    });
    assert.equal(res.status, 200, `cap submission ${i}`);
  }
  const capped = await (
    await getLeaderboard(`?game=${gameB}&tier=pro&limit=200`)
  ).json();
  assert.equal(capped.entries.length, 50, "limit cap at 50");
  assert.equal(capped.entries[0].score, 55, "highest score first");
  assert.equal(capped.entries[49].score, 6, "50th highest score retained");
  assertSorted(capped.entries);

  const defaultLimit = await (await getLeaderboard("")).json();
  assert.ok(Array.isArray(defaultLimit.entries));
  assert.ok(defaultLimit.entries.length <= 20, "default limit 20");
  assertSorted(defaultLimit.entries);
  for (const entry of defaultLimit.entries) assertEntryShape(entry);

  // Global top 20 is returned in POST responses.
  const topRes = await postLeaderboard({
    name: "TOP",
    gameId: gameC,
    tier: "ascend",
    cycle: 99,
    score: 999999999,
    time: 0,
  });
  assert.equal(topRes.status, 200, "max score accepted");
  const topData = await topRes.json();
  assert.equal(topData.entry.score, 999999999);
  assert.equal(topData.entry.cycle, 99);
  assert.equal(topData.entries.length, 20, "POST global top 20");
  assert.equal(topData.entries[0].name, "TOP", "new top entry ranked first");
  assertSorted(topData.entries);

  // CORS, preflight, and method handling.
  const allowedPost = await postLeaderboard(
    { name: "cors", gameId: gameA, tier: "easy", cycle: 1, score: 1 },
    { Origin: "http://localhost:5173" },
  );
  assert.equal(allowedPost.status, 200);
  assert.equal(
    allowedPost.headers.get("access-control-allow-origin"),
    "http://localhost:5173",
  );
  assert.equal(allowedPost.headers.get("cache-control"), "no-store");

  for (const req of [
    getLeaderboard("", { Origin: "https://evil.example" }),
    postLeaderboard(
      { name: "x", gameId: gameA, tier: "easy", cycle: 1, score: 1 },
      { Origin: "https://evil.example" },
    ),
  ]) {
    const res = await req;
    assert.equal(res.status, 403, "disallowed origin");
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  }

  const preflight = await fetch(`${BASE}/api/leaderboard`, {
    method: "OPTIONS",
    headers: {
      Origin: "https://lodalite.com",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://lodalite.com");
  assert.match(preflight.headers.get("access-control-allow-methods") || "", /GET/);
  assert.match(preflight.headers.get("access-control-allow-methods") || "", /POST/);
  assert.match(preflight.headers.get("access-control-allow-headers") || "", /Content-Type/i);

  const preflightBad = await fetch(`${BASE}/api/leaderboard`, {
    method: "OPTIONS",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(preflightBad.status, 403);

  const putRes = await fetch(`${BASE}/api/leaderboard`, { method: "PUT" });
  assert.equal(putRes.status, 405);
  assert.equal(putRes.headers.get("allow"), "GET, POST");

  console.log(
    "PASS leaderboard: validation, submit/list/filter, ordering, limit cap, CORS",
  );
}

function lobbyUrl() {
  return `${WS_BASE}/ws/lobby`;
}

async function nextOfType(client, type, predicate = null, max = 400) {
  for (let i = 0; i < max; i++) {
    let msg;
    try {
      msg = await client.nextMessage();
    } catch (err) {
      if (client.closedInfo) return null;
      throw err;
    }
    if (msg && msg.type === type && (!predicate || predicate(msg))) return msg;
    if (msg && msg.type === "error" && type !== "error") {
      // Unexpected server error while looking for another frame.
      throw new Error(
        `${client.name}: unexpected error ${msg.code} while waiting for ${type}`,
      );
    }
  }
  throw new Error(`${client.name}: did not receive ${type} within ${max} frames`);
}

function waitForLobby(client, predicate = null) {
  return nextOfType(client, "lobby", predicate);
}

async function lobbyHello(client, playerId, nickname) {
  await client.waitOpen();
  client.send({ type: "hello", playerId, nickname });
  const frame = await waitForLobby(
    client,
    (msg) => msg.you && msg.you.playerId === playerId,
  );
  return frame;
}

async function expectLobbyError(client, code) {
  const msg = await nextOfType(client, "error", (m) => m.code === code);
  assert.ok(msg && msg.message, `${client.name}: error ${code} message`);
  return msg;
}

function assertLobbyFrameShape(frame, label = "lobby") {
  assert.equal(frame.type, "lobby", `${label}: type`);
  assert.ok(frame.you && typeof frame.you === "object", `${label}: you`);
  assert.ok(Array.isArray(frame.players), `${label}: players`);
  assert.ok(Array.isArray(frame.tables), `${label}: tables`);
  assert.ok(Array.isArray(frame.invites), `${label}: invites`);
  assert.ok(Number.isFinite(frame.serverTime), `${label}: serverTime`);
  for (const key of ["playerId", "nickname", "view", "gameId", "tableCode"]) {
    assert.ok(key in frame.you, `${label}: you.${key}`);
  }
  for (const p of frame.players) {
    assert.deepEqual(
      Object.keys(p).sort(),
      ["gameId", "nickname", "playerId", "tableCode", "view"],
      `${label}: player keys`,
    );
  }
}

function assertTableShape(table) {
  assert.deepEqual(
    Object.keys(table).sort(),
    [
      "allowSpectators",
      "code",
      "createdAt",
      "gameId",
      "gameTitle",
      "hostName",
      "hostPlayerId",
      "maxControllers",
      "mode",
      "public",
      "seat2Connected",
      "spectatorCount",
      "status",
      "updatedAt",
    ],
    "table keys",
  );
}

async function testLobby() {
  const suffix = Date.now().toString(36);

  // Pre-upgrade / method / origin validation mirrors other /ws routes.
  const noUpgrade = await rawHttp("/ws/lobby");
  assert.equal(rawStatus(noUpgrade), 426, "lobby non-upgrade -> 426");
  const badOrigin = await rawHttp("/ws/lobby", {
    headers: { ...UPGRADE_HEADERS, Origin: "https://evil.example" },
  });
  assert.equal(rawStatus(badOrigin), 403, "lobby bad origin -> 403");
  for (const origin of ["https://lodalite.com", "http://localhost:3000"]) {
    const ok = await rawHttp("/ws/lobby", {
      headers: { ...UPGRADE_HEADERS, Origin: origin },
    });
    assert.equal(rawStatus(ok), 101, `lobby origin allowed ${origin}`);
  }
  const getLobby = await fetch(`${BASE}/ws/lobby`, { method: "POST" });
  assert.equal(getLobby.status, 405, "POST /ws/lobby -> 405");

  // Malformed frame before hello closes with 4005.
  const malformed = new TestClient(lobbyUrl(), "lobby-malformed");
  await malformed.waitOpen();
  malformed.send("{not json");
  await expectClose(malformed, 4005);

  // Non-hello first frame is rejected as unauthenticated/hello required.
  const noHello = new TestClient(lobbyUrl(), "lobby-no-hello");
  await noHello.waitOpen();
  noHello.send({ type: "resync" });
  await expectLobbyError(noHello, "hello_required");
  await expectClose(noHello, 4005);

  // Invalid playerId / nickname rejected before joining.
  for (const [label, hello] of [
    ["short id", { type: "hello", playerId: "short", nickname: "Ann" }],
    ["bad id chars", { type: "hello", playerId: "bad id!!", nickname: "Ann" }],
    ["empty nickname", { type: "hello", playerId: `badnick_${suffix}`, nickname: "  !!! " }],
  ]) {
    const bad = new TestClient(lobbyUrl(), `lobby-bad-${label}`);
    await bad.waitOpen();
    bad.send(hello);
    const err = await nextOfType(bad, "error");
    assert.ok(err && err.code, `${label}: error frame`);
    await expectClose(bad, 4005);
  }

  const idA = `lob_${suffix}_a`;
  const idB = `lob_${suffix}_b`;
  const idC = `lob_${suffix}_c`;
  const a = new TestClient(lobbyUrl(), "lobby-a");
  const b = new TestClient(lobbyUrl(), "lobby-b");
  const c = new TestClient(lobbyUrl(), "lobby-c");

  const aFrame = await lobbyHello(a, idA, "  Alice!!!  ");
  assertLobbyFrameShape(aFrame, "a hello");
  assert.equal(aFrame.you.nickname, "Alice", "nickname sanitized/truncated");
  assert.equal(aFrame.you.view, "home");
  assert.equal(aFrame.you.gameId, null);
  assert.equal(aFrame.you.tableCode, null);
  assert.deepEqual(aFrame.tables, []);
  assert.deepEqual(aFrame.invites, []);
  assert.ok(aFrame.players.some((p) => p.playerId === idA));

  const longNick = `VeryLongNickname_${suffix}_Extra`;
  const bFrame = await lobbyHello(b, idB, longNick);
  assert.equal(bFrame.you.nickname.length, 24, "nickname truncated to 24");
  assert.ok(
    bFrame.players.some((p) => p.playerId === idA && p.nickname === "Alice"),
    "b sees a in roster",
  );
  const aSeesB = await waitForLobby(
    a,
    (m) => m.players.some((p) => p.playerId === idB),
  );
  assert.ok(aSeesB, "a sees b join");

  const cFrame = await lobbyHello(c, idC, "Carol");
  assert.ok(cFrame.players.length >= 3);

  // Presence update is broadcast to all clients and reflected in you/players.
  a.send({ type: "presence", view: "lobby", gameId: "ldl-001", tableCode: null });
  const aPresence = await waitForLobby(
    a,
    (m) => m.you.view === "lobby" && m.you.gameId === "ldl-001",
  );
  assert.equal(aPresence.you.tableCode, null);
  const bPresence = await waitForLobby(
    b,
    (m) => m.players.some((p) => p.playerId === idA && p.view === "lobby"),
  );
  assert.ok(bPresence);
  const cPresence = await waitForLobby(
    c,
    (m) => m.players.some((p) => p.playerId === idA && p.gameId === "ldl-001"),
  );
  assert.ok(cPresence);

  // Presence serves as heartbeat; invalid presence returns an error, stays open.
  a.send({ type: "presence", view: "bogus" });
  await expectLobbyError(a, "invalid_presence");
  a.send({ type: "presence", view: "home", gameId: "Bad_Game" });
  await expectLobbyError(a, "invalid_game_id");
  a.send({ type: "presence", view: "table", gameId: "ldl-001", tableCode: "AB!@" });
  await expectLobbyError(a, "invalid_table_code");

  // ping/pong and resync.
  a.send({ type: "ping", t: 1234 });
  const pong = await nextOfType(a, "pong");
  assert.equal(pong.t, 1234);
  a.send({ type: "resync" });
  const resync = await waitForLobby(a, (m) => m.you.playerId === idA);
  assertLobbyFrameShape(resync, "resync");

  const codeA = `T${suffix}`.toUpperCase().slice(0, 12);
  const tableA = {
    code: codeA,
    gameId: "ldl-001",
    gameTitle: "Pulse Court",
    mode: "2p",
    maxControllers: 2,
    allowSpectators: true,
    status: "waiting",
    seat2Connected: false,
    spectatorCount: 0,
    hostPlayerId: "spoofed",
  };
  a.send({ type: "registerTable", table: tableA });
  const aTableFrame = await waitForLobby(a, (m) =>
    m.tables.some((t) => t.code === codeA),
  );
  const regTable = aTableFrame.tables.find((t) => t.code === codeA);
  assertTableShape(regTable);
  assert.equal(regTable.hostPlayerId, idA, "hostPlayerId derived from sender");
  assert.equal(regTable.hostName, "Alice", "hostName defaults to sender nickname");
  assert.equal(regTable.public, true, "public defaults true");
  assert.ok(regTable.createdAt > 0 && regTable.updatedAt >= regTable.createdAt);
  const bTableFrame = await waitForLobby(b, (m) =>
    m.tables.some((t) => t.code === codeA),
  );
  assert.equal(bTableFrame.tables.find((t) => t.code === codeA).hostPlayerId, idA);

  // Invalid table registration validation errors.
  for (const [label, table, code] of [
    ["bad code", { ...tableA, code: "A!" }, "invalid_table_code"],
    ["bad gameId", { ...tableA, code: `X${suffix}`.slice(0, 12), gameId: "Bad_Game" }, "invalid_table"],
    ["bad mode", { ...tableA, code: `X${suffix}`.slice(0, 12), mode: "3p" }, "invalid_table"],
    ["bad maxControllers", { ...tableA, code: `X${suffix}`.slice(0, 12), maxControllers: 3 }, "invalid_table"],
    ["bad status", { ...tableA, code: `X${suffix}`.slice(0, 12), status: "open" }, "invalid_table"],
  ]) {
    a.send({ type: "registerTable", table });
    await expectLobbyError(a, code);
    assert.ok(label);
  }

  // Private table is visible to host, hidden from other players.
  const codePriv = `P${suffix}`.toUpperCase().slice(0, 12);
  b.send({
    type: "registerTable",
    table: {
      ...tableA,
      code: codePriv,
      gameId: "vacuum-town",
      gameTitle: "Vacuum Town",
      mode: "1p",
      maxControllers: 1,
      public: false,
    },
  });
  const bPriv = await waitForLobby(b, (m) =>
    m.tables.some((t) => t.code === codePriv),
  );
  assert.ok(bPriv.tables.some((t) => t.code === codePriv), "host sees private table");
  const aAfterPriv = await waitForLobby(
    a,
    (m) => m.tables.some((t) => t.code === codeA),
  );
  assert.ok(
    !aAfterPriv.tables.some((t) => t.code === codePriv),
    "non-host cannot see private table",
  );
  // Force a fresh resync on a to ensure private never leaks.
  a.send({ type: "resync" });
  const aResyncPriv = await waitForLobby(a, (m) => m.you.playerId === idA);
  assert.ok(!aResyncPriv.tables.some((t) => t.code === codePriv));

  // updateTable is host-only and partial.
  a.send({ type: "updateTable", code: codePriv, status: "playing" });
  await expectLobbyError(a, "forbidden");
  b.send({ type: "updateTable", code: codePriv, status: "playing", spectatorCount: 3 });
  const bUpdated = await waitForLobby(
    b,
    (m) =>
      m.tables.some(
        (t) => t.code === codePriv && t.status === "playing" && t.spectatorCount === 3,
      ),
  );
  assert.ok(bUpdated);
  a.send({ type: "updateTable", code: codeA, status: "playing", seat2Connected: true });
  const aUpdated = await waitForLobby(
    a,
    (m) =>
      m.tables.some(
        (t) => t.code === codeA && t.status === "playing" && t.seat2Connected === true,
      ),
  );
  assert.ok(aUpdated.tables.find((t) => t.code === codeA).updatedAt >= regTable.updatedAt);

  // unregisterTable is host-only.
  b.send({ type: "unregisterTable", code: codeA });
  await expectLobbyError(b, "forbidden");
  b.send({ type: "unregisterTable", code: codePriv });
  const bUnreg = await waitForLobby(
    b,
    (m) => !m.tables.some((t) => t.code === codePriv),
  );
  assert.ok(bUnreg);
  const aSeesUnreg = await waitForLobby(
    a,
    (m) => !m.tables.some((t) => t.code === codePriv),
  );
  assert.ok(aSeesUnreg);

  // Seat-2 invite disallowed when seat2Connected or table is not 2p.
  a.send({ type: "invite", targetPlayerId: idB, code: codeA, role: "seat2" });
  await expectLobbyError(a, "seat_unavailable");
  a.send({ type: "updateTable", code: codeA, seat2Connected: false });
  await waitForLobby(a, (m) => m.tables.some((t) => t.code === codeA && !t.seat2Connected));

  const code1p = `O${suffix}`.toUpperCase().slice(0, 12);
  c.send({
    type: "registerTable",
    table: {
      ...tableA,
      code: code1p,
      mode: "1p",
      maxControllers: 1,
      allowSpectators: true,
    },
  });
  await waitForLobby(c, (m) => m.tables.some((t) => t.code === code1p));
  a.send({ type: "invite", targetPlayerId: idB, code: code1p, role: "seat2" });
  await expectLobbyError(a, "seat_unavailable");

  // Watch invite disallowed when allowSpectators is false.
  c.send({ type: "updateTable", code: code1p, allowSpectators: false });
  await waitForLobby(c, (m) => m.tables.some((t) => t.code === code1p && !t.allowSpectators));
  a.send({ type: "invite", targetPlayerId: idB, code: code1p, role: "watch" });
  await expectLobbyError(a, "spectators_disabled");
  c.send({ type: "updateTable", code: code1p, allowSpectators: true });
  await waitForLobby(c, (m) => m.tables.some((t) => t.code === code1p && t.allowSpectators));

  // Invite validation errors: self, offline target, missing table, bad role.
  a.send({ type: "invite", targetPlayerId: idA, code: codeA, role: "watch" });
  await expectLobbyError(a, "invalid_target");
  a.send({ type: "invite", targetPlayerId: `offline_${suffix}`, code: codeA, role: "watch" });
  await expectLobbyError(a, "target_offline");
  a.send({ type: "invite", targetPlayerId: idB, code: `ZZZ${suffix}`.toUpperCase().slice(0, 12), role: "watch" });
  await expectLobbyError(a, "table_not_found");
  a.send({ type: "invite", targetPlayerId: idB, code: codeA, role: "driver" });
  await expectLobbyError(a, "invalid_role");

  // Invite create + pending in personalized lobby frame + duplicate rejection.
  a.send({ type: "invite", targetPlayerId: idB, code: codeA, role: "seat2" });
  const invitedToA = await nextOfType(a, "invited");
  const inviteToB = await nextOfType(b, "invite");
  const invite = inviteToB.invite;
  assert.deepEqual(invitedToA.invite, invite, "sender/target see same invite");
  assert.deepEqual(
    Object.keys(invite).sort(),
    [
      "code",
      "createdAt",
      "expiresAt",
      "fromName",
      "fromPlayerId",
      "gameId",
      "gameTitle",
      "id",
      "role",
      "targetName",
      "targetPlayerId",
    ],
    "invite keys",
  );
  assert.equal(invite.fromPlayerId, idA);
  assert.equal(invite.targetPlayerId, idB);
  assert.equal(invite.code, codeA);
  assert.equal(invite.role, "seat2");
  assert.equal(invite.fromName, "Alice");
  assert.equal(invite.gameId, "ldl-001");
  assert.equal(invite.gameTitle, "Pulse Court");
  assert.equal(invite.expiresAt - invite.createdAt, 30_000, "invite TTL 30s");
  const bInviteLobby = await waitForLobby(
    b,
    (m) => m.invites.some((inv) => inv.id === invite.id),
  );
  assert.equal(bInviteLobby.invites.length, 1);
  const aInviteLobby = await waitForLobby(a, (m) => m.you.playerId === idA);
  assert.equal(aInviteLobby.invites.length, 0, "sender has no incoming invite");

  a.send({ type: "invite", targetPlayerId: idB, code: codeA, role: "seat2" });
  await expectLobbyError(a, "duplicate_invite");

  // Non-target cannot resolve; target declines.
  c.send({ type: "declineInvite", inviteId: invite.id });
  await expectLobbyError(c, "forbidden");
  b.send({ type: "declineInvite", inviteId: invite.id });
  const bDeclined = await nextOfType(b, "inviteResolved");
  const aDeclined = await nextOfType(a, "inviteResolved");
  assert.equal(bDeclined.accepted, false);
  assert.equal(bDeclined.invite.id, invite.id);
  assert.deepEqual(aDeclined, bDeclined);
  await waitForLobby(b, (m) => m.invites.length === 0);
  a.send({ type: "declineInvite", inviteId: invite.id });
  await expectLobbyError(a, "invite_not_found");
  b.send({ type: "acceptInvite", inviteId: invite.id });
  await expectLobbyError(b, "invite_not_found");

  // Accept flow (seat2).
  a.send({ type: "invite", targetPlayerId: idB, code: codeA, role: "seat2" });
  const invited2 = await nextOfType(a, "invited");
  const invite2B = await nextOfType(b, "invite");
  assert.equal(invited2.invite.id, invite2B.invite.id);
  await waitForLobby(b, (m) => m.invites.some((inv) => inv.id === invite2B.invite.id));
  b.send({ type: "acceptInvite", inviteId: invite2B.invite.id });
  const bAccepted = await nextOfType(b, "inviteResolved");
  const aAccepted = await nextOfType(a, "inviteResolved");
  assert.equal(bAccepted.accepted, true, "accept resolved true");
  assert.equal(bAccepted.invite.id, invite2B.invite.id);
  assert.equal(aAccepted.accepted, true, "sender notified accepted");
  await waitForLobby(b, (m) => m.invites.length === 0);

  // Accept flow (watch).
  a.send({ type: "invite", targetPlayerId: idC, code: codeA, role: "watch" });
  const invited3 = await nextOfType(a, "invited");
  const invite3C = await nextOfType(c, "invite");
  assert.equal(invited3.invite.role, "watch");
  c.send({ type: "acceptInvite", inviteId: invite3C.invite.id });
  const cAccepted = await nextOfType(c, "inviteResolved");
  const aAccepted2 = await nextOfType(a, "inviteResolved");
  assert.equal(cAccepted.accepted, true);
  assert.equal(aAccepted2.invite.id, invite3C.invite.id);

  // Invite expiry (default 30s; can be shortened with LOBBY_INVITE_TTL_MS).
  // Drain to a clean point first.
  a.send({ type: "resync" });
  await waitForLobby(a, (m) => m.you.playerId === idA);
  b.send({ type: "resync" });
  await waitForLobby(b, (m) => m.you.playerId === idB);
  a.send({ type: "invite", targetPlayerId: idB, code: codeA, role: "watch" });
  const expInvited = await nextOfType(a, "invited");
  const expInviteB = await nextOfType(b, "invite");
  assert.equal(expInvited.invite.id, expInviteB.invite.id);
  const waitMs = Math.max(0, expInviteB.invite.expiresAt - Date.now()) + 350;
  await sleep(waitMs);
  // A ping triggers lazy pruning and pushes expiry notifications.
  b.send({ type: "ping", t: 9 });
  const expB = await nextOfType(b, "inviteExpired");
  const expA = await nextOfType(a, "inviteExpired");
  assert.equal(expB.inviteId, expInviteB.invite.id);
  assert.equal(expA.inviteId, expInviteB.invite.id);
  b.send({ type: "acceptInvite", inviteId: expInviteB.invite.id });
  await expectLobbyError(b, "invite_not_found");

  // Rate limit: fresh sender may create at most 10 invites per minute.
  const idR = `rate_${suffix}`;
  const r = new TestClient(lobbyUrl(), "lobby-rate-sender");
  await lobbyHello(r, idR, "RateSender");
  const rateCodes = [];
  for (let i = 0; i < 6; i++) {
    const code = `R${i}${suffix}`.toUpperCase().slice(0, 12);
    rateCodes.push(code);
    r.send({ type: "registerTable", table: { ...tableA, code } });
    await waitForLobby(r, (m) => m.tables.some((t) => t.code === code));
  }
  for (let i = 0; i < 5; i++) {
    for (const role of ["seat2", "watch"]) {
      r.send({ type: "invite", targetPlayerId: idB, code: rateCodes[i], role });
    }
  }
  // 11th invite (on the 6th table) is rate-limited.
  r.send({ type: "invite", targetPlayerId: idB, code: rateCodes[5], role: "seat2" });
  await expectLobbyError(r, "rate_limited");
  // Clean up rate sender's tables.
  for (const code of rateCodes) {
    r.send({ type: "unregisterTable", code });
  }
  r.close();
  await r.waitClose();

  // Host disconnect removes hosted tables and broadcasts; pending invites are cancelled.
  const idH = `host_${suffix}`;
  const idW = `watch_${suffix}`;
  const h = new TestClient(lobbyUrl(), "lobby-host");
  const w = new TestClient(lobbyUrl(), "lobby-watch");
  await lobbyHello(h, idH, "Hosty");
  await lobbyHello(w, idW, "Watcher");
  const codeH = `H${suffix}`.toUpperCase().slice(0, 12);
  h.send({ type: "registerTable", table: { ...tableA, code: codeH } });
  await waitForLobby(w, (m) => m.tables.some((t) => t.code === codeH));
  h.send({ type: "invite", targetPlayerId: idW, code: codeH, role: "watch" });
  await nextOfType(w, "invite");
  h.close();
  await h.waitClose();
  const afterHostClose = await waitForLobby(
    w,
    (m) =>
      !m.players.some((p) => p.playerId === idH) &&
      !m.tables.some((t) => t.code === codeH),
  );
  assert.equal(afterHostClose.invites.length, 0, "host disconnect cancels invites");
  assert.ok(afterHostClose.tables.every((t) => t.hostPlayerId !== idH));
  w.close();
  await w.waitClose();

  // Explicit leave removes player and broadcasts to remaining clients.
  c.send({ type: "leave" });
  await expectClose(c, 1000);
  const aAfterLeave = await waitForLobby(
    a,
    (m) => !m.players.some((p) => p.playerId === idC),
  );
  assert.ok(aAfterLeave);

  // Existing non-lobby routes are unaffected.
  const stillNoUpgrade = await rawHttp("/ws/controller?code=ABC234");
  assert.equal(rawStatus(stillNoUpgrade), 426, "controller route still 426");
  const stillMissingCode = await rawHttp("/ws/controller", { headers: UPGRADE_HEADERS });
  assert.equal(rawStatus(stillMissingCode), 404, "controller missing code still 404");

  // Unsupported frame type returns an error without closing the socket.
  a.send({ type: "game", gameId: "ldl-001" });
  await expectLobbyError(a, "unsupported_message");
  a.send({ type: "ping", t: 5 });
  assert.equal((await nextOfType(a, "pong")).t, 5, "socket stays open after error");

  // Close remaining clients.
  for (const client of [a, b]) {
    client.close();
    await client.waitClose();
  }

  console.log(
    "PASS lobby: hello/roster, presence, tables public/private host-only, invites accept/decline/expiry/rate-limit, disconnect cleanup",
  );
}

async function testTtl() {
  const s1 = await createSession();
  const ttl = s1.expiresAt - Date.now();
  assert.ok(ttl > 0 && ttl < 3000, `short TTL expected, got ${ttl}ms`);

  // Unpaired expiry: controller without token -> 4001; display upgrade -> 404.
  await sleep(1200);
  const expiredController = new TestClient(controllerUrl(s1.code), "expired-controller");
  await expectClose(expiredController, 4001);
  const expiredDisplay = await rawHttp(
    `/ws/display?code=${s1.code}&token=${s1.displayToken}`,
    { headers: UPGRADE_HEADERS },
  );
  assert.equal(rawStatus(expiredDisplay), 404, "expired unpaired display -> 404");

  // Display connected, wait past expiry, controller pairing still -> 4001.
  const s2 = await createSession();
  const display = new TestClient(displayUrl(s2.code, s2.displayToken), "ttl-display");
  await display.waitOpen();
  await expectMessage(display, {
    type: "waiting",
    code: s2.code,
    expiresAt: s2.expiresAt,
    game: "game-pending",
  });
  await sleep(1200);
  const lateController = new TestClient(controllerUrl(s2.code), "late-controller");
  await expectClose(lateController, 4001);
  display.close();
  await expectClose(display, 1000);

  // Once paired, reconnect token keeps working past the pairing-code TTL.
  const s3 = await createSession();
  const disp = new TestClient(displayUrl(s3.code, s3.displayToken), "paired-ttl-display");
  await disp.waitOpen();
  await expectMessage(disp, {
    type: "waiting",
    code: s3.code,
    expiresAt: s3.expiresAt,
    game: "game-pending",
  });
  const ctl = new TestClient(controllerUrl(s3.code), "paired-ttl-controller");
  await ctl.waitOpen();
  const token = await expectPaired(ctl, { resumed: false });
  await expectMessage(disp, { type: "controllerConnected", resumed: false });
  await sleep(1300);
  const ctl2 = new TestClient(controllerUrl(s3.code, token), "paired-ttl-reconnect");
  await ctl2.waitOpen();
  await expectPaired(ctl2, { resumed: true, token });
  await expectMessage(disp, { type: "controllerReconnected" });
  ctl2.send({ type: "input", seq: 1, buttons: 7 });
  await expectMessage(disp, { type: "input", seq: 1, buttons: 7 });
  ctl2.close();
  ctl.close();
  disp.close();

  console.log("PASS expiry 4001/404 and non-expiring paired reconnect token");
}

async function testRoomMultiParticipant() {
  const res = await createSessionWithBody({ game: "arcade-library" });
  assert.equal(res.status, 200);
  const { code, displayToken, expiresAt } = await res.json();

  const display = new TestClient(displayUrl(code, displayToken), "room-display");
  await display.waitOpen();
  await expectMessage(display, {
    type: "waiting",
    code,
    expiresAt,
    game: "arcade-library",
  });
  await expectRoom(display, (room) => {
    assert.deepEqual(room.you, { id: "display", role: "display", seat: null });
    assert.deepEqual(participantIds(room), ["display"]);
    assert.equal(room.maxControllers, 1);
    assert.equal(room.gameId, "arcade-library");
  });

  // Seat 2 needs maxControllers=2.
  const seat2Early = new TestClient(controllerUrl(code, null, 2), "seat2-early");
  await expectClose(seat2Early, 4008);

  // Display configures a two-controller room and a new game.
  display.send({
    type: "room-config",
    maxControllers: 2,
    gameId: "ldl-001",
    allowSpectators: true,
  });
  await expectRoom(display, (room) => {
    assert.equal(room.maxControllers, 2);
    assert.equal(room.gameId, "ldl-001");
  });

  // Seat 1 uses the legacy pairing flow.
  const p1 = new TestClient(controllerUrl(code), "room-p1");
  await p1.waitOpen();
  const token1 = await expectPaired(p1, { resumed: false, game: "ldl-001" });
  await expectMessage(display, { type: "controllerConnected", resumed: false });
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(room.you, { id: "p1", role: "controller", seat: 1 });
    assert.deepEqual(participantIds(room), ["display", "p1"]);
  });

  // Seat 2 joins explicitly while seat 1 is paired.
  const p2 = new TestClient(controllerUrl(code, null, 2), "room-p2");
  await p2.waitOpen();
  const token2 = await expectPaired(p2, { resumed: false, game: "ldl-001" });
  assert.notEqual(token2, token1, "seat 2 gets its own token");
  await expectMessage(display, { type: "controllerConnected", resumed: false, seat: 2 });
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p2, (room) => {
    assert.deepEqual(room.you, { id: "p2", role: "controller", seat: 2 });
  });

  // Duplicate seats are rejected.
  const dupP1 = new TestClient(controllerUrl(code), "dup-p1");
  await expectClose(dupP1, 4002);
  const dupP2 = new TestClient(controllerUrl(code, null, 2), "dup-p2");
  await expectClose(dupP2, 4008);

  // Seat 2 reconnect uses its own token and replaces the old socket.
  const p2b = new TestClient(controllerUrl(code, token2, 2), "room-p2b");
  await p2b.waitOpen();
  await expectPaired(p2b, { resumed: true, token: token2, game: "ldl-001" });
  await expectMessage(display, { type: "controllerReconnected", seat: 2 });
  await expectClose(p2, 4000);
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p2b, (room) => {
    assert.deepEqual(room.you, { id: "p2", role: "controller", seat: 2 });
  });

  // Seat 2 input is distinguishable from seat 1 input.
  p2b.send({ type: "input", seq: 1, buttons: 5 });
  await expectMessage(display, { type: "input", seq: 1, buttons: 5, seat: 2 });
  p1.send({ type: "input", seq: 2, buttons: 1 });
  await expectMessage(display, { type: "input", seq: 2, buttons: 1 });

  // Spectator joins /ws/watch and appears in the roster.
  const spec = new TestClient(watchUrl(code), "room-spec");
  await spec.waitOpen();
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2", "s1"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2", "s1"]);
  });
  await expectRoom(p2b, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2", "s1"]);
  });
  const specJoinRoom = await expectRoom(spec, (room) => {
    assert.deepEqual(room.you, { id: "s1", role: "spectator", seat: null });
    assert.deepEqual(participantIds(room), ["display", "p1", "p2", "s1"]);
  });
  assert.equal(specJoinRoom.maxControllers, 2);

  // Direct signaling: display -> spectator, spectator -> seat 2, seat 1 -> display.
  display.send({ type: "signal", to: "s1", data: { sdp: "offer", nested: { a: 1 } } });
  await expectMessage(spec, {
    type: "signal",
    from: "display",
    data: { sdp: "offer", nested: { a: 1 } },
  });
  await p1.expectNoMessage(100);

  spec.send({ type: "signal", to: "p2", data: { candidate: "ice", sdpMid: "0" } });
  await expectMessage(p2b, {
    type: "signal",
    from: "s1",
    data: { candidate: "ice", sdpMid: "0" },
  });
  await display.expectNoMessage(100);
  await p1.expectNoMessage(100);

  p1.send({ type: "signal", to: "display", data: { sdp: "answer" } });
  await expectMessage(display, { type: "signal", from: "p1", data: { sdp: "answer" } });
  await spec.expectNoMessage(100);

  // Spectators cannot inject input/game frames to the display, but remain open
  // and can still signal.
  spec.send({ type: "input", seq: 1, buttons: 16 });
  spec.send({ type: "game", game: "ldl-001" });
  spec.send({ type: "home" });
  await display.expectNoMessage(150);
  spec.send({ type: "signal", to: "display", data: { ok: true } });
  await expectMessage(display, { type: "signal", from: "s1", data: { ok: true } });

  // Explicit leave removes the spectator and broadcasts a new roster.
  spec.send({ type: "leave" });
  await expectClose(spec, 1000);
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p2b, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });

  // Socket close cleanup broadcasts the updated roster too.
  p2b.close();
  await expectClose(p2b, 1000);
  await expectMessage(display, { type: "controllerDisconnected", seat: 2 });
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1"]);
  });

  // Seat 2 reconnect still works after disconnect (seat query optional).
  const p2c = new TestClient(controllerUrl(code, token2), "room-p2c");
  await p2c.waitOpen();
  await expectPaired(p2c, { resumed: true, token: token2, game: "ldl-001" });
  await expectMessage(display, { type: "controllerReconnected", seat: 2 });
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p1, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p1", "p2"]);
  });
  await expectRoom(p2c, (room) => {
    assert.deepEqual(room.you, { id: "p2", role: "controller", seat: 2 });
  });

  // Invalid signal frames are rejected with 4005 and not forwarded.
  p1.send({ type: "signal", to: "p1", data: { self: true } });
  await expectClose(p1, 4005);
  await expectMessage(display, { type: "controllerDisconnected" });
  await expectRoom(display, (room) => {
    assert.deepEqual(participantIds(room), ["display", "p2"]);
  });

  p2c.close();
  await p2c.waitClose();
  display.close();
  await display.waitClose();
  console.log(
    "PASS room: seat1/seat2, room-config, spectator roster, signaling, read-only denial, leave/close cleanup, seat2 reconnect",
  );
}

async function testRoomConfigErrorsAndCap() {
  {
    const res = await createSessionWithBody({ game: "arcade-library" });
    const { code, displayToken, expiresAt } = await res.json();
    const display = new TestClient(displayUrl(code, displayToken), "cap-display");
    await display.waitOpen();
    await expectMessage(display, {
      type: "waiting",
      code,
      expiresAt,
      game: "arcade-library",
    });
    await expectRoom(display);

    // Spectators can be disabled and re-enabled via room-config.
    display.send({ type: "room-config", allowSpectators: false });
    await expectRoom(display, (room) => {
      assert.equal(room.maxParticipants, 14);
    });
    const blockedWatch = new TestClient(watchUrl(code), "blocked-watch");
    await expectClose(blockedWatch, 4007);

    display.send({ type: "room-config", allowSpectators: true });
    await expectRoom(display);

    // Display + 13 spectators = 14 total participants.
    const spectators = [];
    for (let i = 1; i <= 13; i += 1) {
      const spec = new TestClient(watchUrl(code), `cap-spec-${i}`);
      await spec.waitOpen();
      const room = await expectRoom(spec);
      assert.equal(room.you.id, `s${i}`);
      assert.equal(room.participants.length, i + 1);
      spectators.push(spec);
    }
    let latestDisplayRoom = await display.nextRoom();
    for (let i = 2; i <= 13; i += 1) latestDisplayRoom = await display.nextRoom();
    assert.equal(latestDisplayRoom.participants.length, 14);

    // 15th participant (14th spectator) is rejected as room full.
    const overflow = new TestClient(watchUrl(code), "cap-overflow");
    await expectClose(overflow, 4006);
    await display.expectNoMessage(100);

    // Explicit display leave closes every remaining room socket.
    display.send({ type: "leave" });
    await expectClose(display, 1000);
    for (const spec of spectators) {
      await expectClose(spec, 1000);
    }
  }

  // Invalid room-config values close the display with 4005.
  {
    const res = await createSessionWithBody({ game: "arcade-library" });
    const { code, displayToken, expiresAt } = await res.json();
    for (const frame of [
      { type: "room-config", maxControllers: 3 },
      { type: "room-config", maxControllers: "2" },
      { type: "room-config", gameId: "Bad_Game" },
      { type: "room-config", allowSpectators: "yes" },
    ]) {
      const display = new TestClient(displayUrl(code, displayToken), "bad-config-display");
      await display.waitOpen();
      const first = await display.nextMessage();
      assert.ok(
        first.type === "waiting" || first.type === "controllerDisconnected",
        `bad config display initial frame ${JSON.stringify(first)}`,
      );
      display.send(frame);
      await expectClose(display, 4005);
    }
  }

  console.log("PASS room cap 14, allowSpectators toggle, room-config validation, display leave");
}

async function main() {
  const mode = process.argv[2] || "main";
  if (mode === "main") {
    await testHealthAndCors();
    await testGameMetadata();
    await testArcadeRelay();
    await testMainFlow();
    await testPreUpgradeAndOrigins();
    await testRoomMultiParticipant();
    await testRoomConfigErrorsAndCap();
    await testLeaderboard();
    await testLobby();
  } else if (mode === "ttl") {
    await testTtl();
  } else {
    throw new Error(`unknown mode ${mode}`);
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
