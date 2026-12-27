// Pure Node tests for shared/player-identity.js and shared/lobby-client.js.
// No browser, DOM, or real network is used.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_COLOR,
  IDENTITY_STORAGE_KEY,
  PLAYER_COLORS,
  getPlayerIdentity,
  refreshNickname,
  sanitizeNickname,
  sanitizePlayerId,
  savePlayerIdentity,
} from "../../shared/player-identity.js";
import {
  createLobbyClient,
  getWireParam,
  lobbyWireBase,
  resolveLobbyWireUrl,
  resolveWireBase,
  wireParamForNavigation,
} from "../../shared/lobby-client.js";

function createLocalStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    clear() {
      map.clear();
    },
    dump() {
      return Object.fromEntries(map);
    },
  };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class FakeWebSocket {
  static instances = [];

  static reset() {
    FakeWebSocket.instances = [];
  }

  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    this.onopen = null;
    this.onmessage = null;
    this.onerror = null;
    this.onclose = null;
    FakeWebSocket.instances.push(this);
  }

  open() {
    this.readyState = 1;
    this.onopen?.({ type: "open" });
  }

  send(data) {
    if (this.readyState !== 1) throw new Error("socket not open");
    this.sent.push(String(data));
  }

  close(code = 1000, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason });
  }

  serverClose(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }

  emit(frame) {
    const data = typeof frame === "string" ? frame : JSON.stringify(frame);
    this.onmessage?.({ data });
  }

  sentJson() {
    return this.sent.map((raw) => JSON.parse(raw));
  }
}

function withLocalStorage(storage) {
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: storage,
  });
}

// ---------------------------------------------------------------------------
// player identity

test("player identity is stable, persisted, and frozen", () => {
  const storage = createLocalStorage();
  withLocalStorage(storage);

  const first = getPlayerIdentity();
  assert.equal(Object.isFrozen(first), true);
  assert.match(first.playerId, /^[A-Za-z0-9_-]{16,32}$/);
  assert.match(first.nickname, /^[A-Z][a-z]+[A-Z][A-Za-z]+\d{2}$/);
  assert.ok(PLAYER_COLORS.includes(first.color));

  const second = getPlayerIdentity();
  assert.deepEqual(second, first);

  const stored = JSON.parse(storage.getItem(IDENTITY_STORAGE_KEY));
  assert.deepEqual(stored, first);
});

test("refreshNickname keeps playerId and persists new nickname", () => {
  withLocalStorage(createLocalStorage());
  const before = getPlayerIdentity();
  const after = refreshNickname();
  assert.equal(after.playerId, before.playerId);
  assert.equal(after.color, before.color);
  assert.notEqual(after.nickname, before.nickname);
  assert.deepEqual(getPlayerIdentity(), after);
});

test("identity sanitizers reject unsafe values and keep safe ones", () => {
  assert.equal(sanitizeNickname("  Alice  "), "Alice");
  assert.equal(sanitizeNickname("Bob<script>"), "Bobscript");
  assert.equal(sanitizeNickname("!!!"), "");
  assert.equal(sanitizeNickname(42), "");
  assert.equal(sanitizeNickname("a".repeat(100)).length, 24);

  assert.equal(sanitizePlayerId("abcdef0123456789"), "abcdef0123456789");
  assert.equal(sanitizePlayerId("short"), "");
  assert.equal(sanitizePlayerId("has spaces 0123456789"), "");
  assert.equal(sanitizePlayerId("x".repeat(33)), "");
  assert.equal(sanitizePlayerId(null), "");
});

test("invalid stored identity is repaired and empty storage recovers", () => {
  const storage = createLocalStorage({ [IDENTITY_STORAGE_KEY]: "{not-json" });
  withLocalStorage(storage);
  const recovered = getPlayerIdentity();
  assert.match(recovered.playerId, /^[A-Za-z0-9_-]{16,32}$/);
  assert.ok(sanitizeNickname(recovered.nickname));
  assert.ok(PLAYER_COLORS.includes(recovered.color));
  // Repaired identity was written back to storage.
  assert.deepEqual(JSON.parse(storage.getItem(IDENTITY_STORAGE_KEY)), recovered);

  // Partial/corrupt fields keep valid fields and fix the rest.
  const validId = "0123456789abcdef01234567";
  storage.setItem(
    IDENTITY_STORAGE_KEY,
    JSON.stringify({ playerId: validId, nickname: "x", color: "not-a-color" }),
  );
  const repaired = getPlayerIdentity();
  assert.equal(repaired.playerId, validId);
  assert.ok(sanitizeNickname(repaired.nickname));
  assert.ok(PLAYER_COLORS.includes(repaired.color));

  // savePlayerIdentity ignores invalid fields and accepts valid ones.
  const saved = savePlayerIdentity({ nickname: "Neo", color: "#ff6b6b", playerId: "bad" });
  assert.equal(saved.playerId, validId);
  assert.equal(saved.nickname, "Neo");
  assert.equal(saved.color, "#ff6b6b");
  assert.deepEqual(getPlayerIdentity(), saved);
});

test("localStorage failure falls back to in-memory identity", () => {
  const broken = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
  };
  withLocalStorage(broken);
  const first = getPlayerIdentity();
  const second = getPlayerIdentity();
  assert.deepEqual(second, first);
  assert.ok(PLAYER_COLORS.includes(first.color));
  assert.equal(DEFAULT_COLOR, PLAYER_COLORS[0]);

  const refreshed = refreshNickname();
  assert.equal(refreshed.playerId, first.playerId);
  assert.deepEqual(getPlayerIdentity(), refreshed);
});

// ---------------------------------------------------------------------------
// URL / wire helpers

test("wire URL helpers resolve override, localhost, and production", () => {
  const prod = { search: "", hostname: "lodalite.com" };
  assert.equal(resolveWireBase(prod), "wss://wire.lodalite.com");
  assert.equal(resolveLobbyWireUrl(prod), "wss://wire.lodalite.com/ws/lobby");

  const local = { search: "?code=ABC", hostname: "localhost" };
  assert.equal(resolveWireBase(local), "ws://localhost:8787");
  assert.equal(resolveLobbyWireUrl(local), "ws://localhost:8787/ws/lobby");

  const overrideHttp = { search: "?wire=http%3A%2F%2Flocalhost%3A9000", hostname: "lodalite.com" };
  assert.equal(getWireParam(overrideHttp), "http://localhost:9000");
  assert.equal(wireParamForNavigation(overrideHttp), "http://localhost:9000");
  assert.equal(lobbyWireBase(overrideHttp), "ws://localhost:9000");
  assert.equal(resolveLobbyWireUrl(overrideHttp), "ws://localhost:9000/ws/lobby");

  const overrideHttps = { search: "?wire=https://staging.example.com", hostname: "localhost" };
  assert.equal(resolveLobbyWireUrl(overrideHttps), "wss://staging.example.com/ws/lobby");

  // Override already carrying the lobby path is not doubled.
  const full = { search: "?wire=ws%3A%2F%2Flocalhost%3A8787%2Fws%2Flobby", hostname: "localhost" };
  assert.equal(resolveLobbyWireUrl(full), "ws://localhost:8787/ws/lobby");
});

// ---------------------------------------------------------------------------
// lobby client

function createClient(overrides = {}) {
  FakeWebSocket.reset();
  withLocalStorage(createLocalStorage());
  const states = [];
  const lobbies = [];
  const invites = [];
  const resolved = [];
  const errors = [];
  const client = createLobbyClient({
    WebSocketImpl: FakeWebSocket,
    location: { search: "", hostname: "localhost" },
    onState: (s) => states.push(s),
    onLobby: (l) => lobbies.push(l),
    onInvite: (i) => invites.push(i),
    onInviteResolved: (r) => resolved.push(r),
    onError: (e) => errors.push(e),
    ...overrides,
  });
  return { client, states, lobbies, invites, resolved, errors };
}

test("connect sends hello and presence, setPresence sends and heartbeats", async () => {
  const { client } = createClient({ heartbeatMs: 25 });
  client.connect();
  assert.equal(FakeWebSocket.instances.length, 1);
  const ws = FakeWebSocket.instances[0];
  assert.equal(ws.url, "ws://localhost:8787/ws/lobby");
  assert.equal(client.isConnected(), false);
  assert.equal(client.getState().status, "connecting");

  ws.open();
  assert.equal(client.isConnected(), true);
  assert.equal(client.getState().status, "connected");
  const identity = getPlayerIdentity();
  const frames = ws.sentJson();
  assert.equal(frames[0].type, "hello");
  assert.equal(frames[0].view, "home");
  assert.equal(frames[0].playerId, identity.playerId);
  assert.equal(frames[0].nickname, identity.nickname);
  assert.equal(frames[0].color, identity.color);
  assert.deepEqual(frames[1], {
    type: "presence",
    view: "home",
    gameId: "",
    tableCode: "",
  });

  client.setPresence({ view: "playing", gameId: "ldl-001", tableCode: "ABCD" });
  assert.deepEqual(client.getPresence(), {
    view: "playing",
    gameId: "ldl-001",
    tableCode: "ABCD",
  });
  const afterPresence = ws.sentJson().at(-1);
  assert.deepEqual(afterPresence, {
    type: "presence",
    view: "playing",
    gameId: "ldl-001",
    tableCode: "ABCD",
  });
  assert.equal(client.getState().you.view, "playing");

  // Heartbeat repeats the current presence.
  const before = ws.sentJson().length;
  await delay(75);
  const hbFrames = ws.sentJson().slice(before);
  assert.ok(hbFrames.length >= 2, `expected heartbeats, got ${hbFrames.length}`);
  assert.ok(hbFrames.every((f) => f.type === "presence" && f.view === "playing"));

  client.close();
  const countAfterClose = ws.sent.length;
  await delay(60);
  assert.equal(ws.sent.length, countAfterClose);
  assert.equal(client.getState().status, "closed");
  assert.equal(client.isConnected(), false);
});

test("client actions encode the agreed Worker frames", () => {
  const { client } = createClient();
  client.connect();
  const ws = FakeWebSocket.instances[0];
  ws.open();
  ws.sent.length = 0;

  const table = { code: "ABCD", gameId: "ldl-001", public: true };
  assert.equal(client.registerTable(table), true);
  assert.equal(client.updateTable({ ...table, public: false }), true);
  assert.equal(client.unregisterTable("ABCD"), true);
  assert.equal(client.invite("player-target", "ABCD", "seat2"), true);
  assert.equal(client.acceptInvite("inv-1"), true);
  assert.equal(client.declineInvite("inv-2"), true);
  assert.equal(client.resync(), true);
  assert.equal(client.send({ type: "custom", value: 1 }), true);

  assert.deepEqual(ws.sentJson(), [
    { type: "registerTable", table },
    { type: "updateTable", table: { ...table, public: false } },
    { type: "unregisterTable", code: "ABCD" },
    { type: "invite", targetPlayerId: "player-target", code: "ABCD", role: "seat2" },
    { type: "acceptInvite", inviteId: "inv-1" },
    { type: "declineInvite", inviteId: "inv-2" },
    { type: "resync" },
    { type: "custom", value: 1 },
  ]);

  client.close();
  assert.equal(client.send({ type: "custom" }), false);
  assert.equal(client.resync(), false);
});

test("server lobby frames normalize arrays and update state/callbacks", () => {
  const { client, lobbies, states } = createClient();
  client.connect();
  const ws = FakeWebSocket.instances[0];
  ws.open();

  ws.emit({ type: "lobby", you: { playerId: "me", nickname: "Me" }, players: "bad" });
  let state = client.getState();
  assert.equal(state.you.playerId, "me");
  assert.equal(state.you.view, "home");
  assert.deepEqual(state.players, []);
  assert.deepEqual(state.tables, []);
  assert.deepEqual(state.invites, []);
  assert.equal(lobbies.length, 1);

  ws.emit({
    type: "lobby",
    you: { playerId: "me", nickname: "Me", view: "home", gameId: "", tableCode: "" },
    players: [
      { playerId: "me", nickname: "Me", view: "home", gameId: "", tableCode: "" },
      { bad: true },
      { playerId: "p2", nickname: "Two", view: "playing", gameId: "ldl-001", tableCode: "ABCD" },
    ],
    tables: [
      {
        code: "ABCD",
        gameId: "ldl-001",
        gameTitle: "Pulse Court",
        mode: "2p",
        maxControllers: 2,
        hostPlayerId: "me",
        hostName: "Me",
        allowSpectators: true,
        status: "open",
        seat2Connected: false,
        spectatorCount: 0,
        public: true,
        updatedAt: 10,
        createdAt: 5,
      },
      { code: "" },
      null,
    ],
    invites: [
      {
        id: "inv-1",
        fromPlayerId: "p2",
        fromName: "Two",
        targetPlayerId: "me",
        targetName: "Me",
        code: "ABCD",
        gameId: "ldl-001",
        gameTitle: "Pulse Court",
        role: "watch",
        createdAt: 1,
        expiresAt: 2,
      },
    ],
    serverTime: 12345,
  });

  state = client.getState();
  assert.equal(state.players.length, 2);
  assert.equal(state.tables.length, 1);
  assert.equal(state.tables[0].code, "ABCD");
  assert.equal(state.tables[0].maxControllers, 2);
  assert.equal(state.invites.length, 1);
  assert.equal(state.invites[0].id, "inv-1");
  assert.ok(state.lastUpdate > 0);
  assert.equal(lobbies.at(-1).serverTime, 12345);
  assert.ok(states.length >= 2);
  // Returned snapshots are clones.
  state.tables[0].code = "HACK";
  assert.equal(client.getState().tables[0].code, "ABCD");
});

test("invite, invited, inviteResolved, inviteExpired, error, pong, malformed JSON", () => {
  const { client, invites, resolved, errors } = createClient();
  client.connect();
  const ws = FakeWebSocket.instances[0];
  ws.open();
  ws.sent.length = 0;

  // Malformed frames are tolerated silently.
  ws.emit("not json {{");
  ws.emit(JSON.stringify(null));
  ws.emit(JSON.stringify({ type: "unknown" }));

  ws.emit({
    type: "invite",
    invite: {
      id: "inv-a",
      fromPlayerId: "p1",
      fromName: "One",
      targetPlayerId: "me",
      targetName: "Me",
      code: "CODE",
      gameId: "ldl-001",
      gameTitle: "Pulse Court",
      role: "seat2",
      createdAt: 100,
      expiresAt: 30000,
    },
  });
  assert.equal(invites.length, 1);
  assert.equal(invites[0].id, "inv-a");
  assert.equal(client.getState().invites.length, 1);

  ws.emit({
    type: "invited",
    invite: { id: "inv-b", fromPlayerId: "me", targetPlayerId: "p2", code: "CODE", role: "watch" },
  });
  assert.equal(client.getState().invites.length, 2);
  assert.equal(invites.length, 1);

  ws.emit({ type: "inviteResolved", inviteId: "inv-a", status: "accepted", byPlayerId: "me" });
  assert.equal(client.getState().invites.length, 1);
  assert.equal(client.getState().invites[0].id, "inv-b");
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].inviteId, "inv-a");
  assert.equal(resolved[0].status, "accepted");
  assert.equal(resolved[0].invite.id, "inv-a");

  ws.emit({ type: "inviteExpired", inviteId: "inv-b" });
  assert.equal(client.getState().invites.length, 0);
  assert.equal(resolved.length, 2);
  assert.equal(resolved[1].status, "expired");
  assert.equal(resolved[1].invite.id, "inv-b");

  ws.emit({ type: "error", error: "rate limited" });
  assert.equal(client.getState().error, "rate limited");
  assert.deepEqual(errors, ["rate limited"]);
  assert.equal(ws.sent.length, 0, "pong/error frames do not send");

  // pong is accepted without changing state.
  ws.emit({ type: "pong", id: 1 });
  // A fresh lobby frame clears the transient error.
  ws.emit({ type: "lobby", you: { playerId: "me" }, players: [], tables: [], invites: [] });
  assert.equal(client.getState().error, "");

  client.close();
});

test("reconnect re-sends hello/presence and stops after close", async () => {
  const { client, states } = createClient({
    reconnectBaseMs: 5,
    reconnectMaxMs: 20,
    heartbeatMs: 1000,
  });
  client.connect();
  const first = FakeWebSocket.instances[0];
  first.open();
  assert.equal(client.isConnected(), true);

  // Simulate network drop.
  first.serverClose(1006);
  assert.equal(client.isConnected(), false);
  assert.equal(client.getState().status, "reconnecting");
  assert.ok(states.some((s) => s.status === "reconnecting"));

  await delay(30);
  assert.equal(FakeWebSocket.instances.length, 2);
  const second = FakeWebSocket.instances[1];
  assert.equal(second.url, first.url);
  second.open();
  assert.equal(client.isConnected(), true);
  assert.equal(client.getState().status, "connected");
  const frames = second.sentJson();
  assert.equal(frames[0].type, "hello");
  assert.equal(frames[1].type, "presence");

  // Stale events from the first socket are ignored.
  const before = client.getState();
  first.onmessage?.({ data: JSON.stringify({ type: "error", error: "stale" }) });
  first.onclose?.({ code: 1006 });
  assert.equal(client.getState().error, before.error);
  assert.equal(client.isConnected(), true);

  // Explicit close prevents any further reconnect attempts.
  client.close();
  await delay(40);
  assert.equal(FakeWebSocket.instances.length, 2);
  assert.equal(client.getState().status, "closed");
  assert.equal(client.getState().you, null);
});

test("reconnect=false closes without scheduling a reconnect", async () => {
  const { client } = createClient({ reconnect: false, reconnectBaseMs: 5 });
  client.connect();
  const ws = FakeWebSocket.instances[0];
  ws.open();
  ws.serverClose(1000);
  assert.equal(client.getState().status, "closed");
  await delay(30);
  assert.equal(FakeWebSocket.instances.length, 1);
});

test("wireUrl option overrides location and accepts http(s)", () => {
  const { client } = createClient({
    wireUrl: "https://wire.example.com",
    location: { search: "?wire=ws%3A%2F%2Fignored.example", hostname: "localhost" },
  });
  client.connect();
  assert.equal(FakeWebSocket.instances[0].url, "wss://wire.example.com/ws/lobby");
  client.close();
});
