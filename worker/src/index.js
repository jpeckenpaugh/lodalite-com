// Lodalite.com wire Worker entrypoint.
// Routes:
//   GET  /health
//   POST /api/session
//   GET  /api/leaderboard?game=...&tier=...&limit=...
//   POST /api/leaderboard
//   GET  /ws/display?code=...&token=...
//   GET  /ws/controller?code=...[&token=...][&seat=1|2]
//   GET  /ws/watch?code=...    (read-only spectator)
//   GET  /ws/lobby             (Arcade Lobby push WebSocket)
// Each pairing code maps to its own SessionRoom Durable Object.
// All leaderboard traffic goes to one ephemeral LeaderboardRoom Durable Object.
// All Arcade Lobby traffic goes to one ephemeral LobbyRoom Durable Object.

import {
  DEFAULT_GAME_ID,
  generatePairingCode,
  isValidGameId,
  normalizeCode,
} from "./util.js";
import { SessionRoom } from "./session-room.js";
import { LobbyRoom } from "./lobby-room.js";
import {
  DEFAULT_LEADERBOARD_LIMIT,
  LeaderboardRoom,
  MAX_LEADERBOARD_LIMIT,
  isLeaderboardTier,
  validateLeaderboardEntry,
} from "./leaderboard-room.js";

export { SessionRoom, LeaderboardRoom, LobbyRoom };

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
const SESSION_CREATE_ATTEMPTS = 8;

function parseOrigin(origin) {
  if (!origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url;
  } catch {
    return null;
  }
}

// CORS allowlist per contract: https://lodalite.com plus localhost/127.0.0.1
// origins on any port (http or https) for local development.
export function isCorsOriginAllowed(origin) {
  if (!origin) return false;
  const url = parseOrigin(origin);
  if (!url) return false;
  if (url.origin === "https://lodalite.com") return true;
  if (LOCAL_HOSTNAMES.has(url.hostname)) return true;
  return false;
}

// WebSocket upgrades also accept deployed workers.dev origins for staging.
export function isWebSocketOriginAllowed(origin) {
  if (!origin) return true; // non-browser clients do not send Origin
  const url = parseOrigin(origin);
  if (!url) return false;
  if (url.origin === "https://lodalite.com") return true;
  if (url.hostname === "lodalite.com" || url.hostname === "www.lodalite.com") return true;
  if (LOCAL_HOSTNAMES.has(url.hostname)) return true;
  if (url.hostname === "workers.dev" || url.hostname.endsWith(".workers.dev")) return true;
  return false;
}

function corsHeaders(origin) {
  const headers = new Headers();
  headers.set("Vary", "Origin");
  if (origin && isCorsOriginAllowed(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return headers;
}

function json(data, status = 200, origin = null, extraHeaders = undefined) {
  const headers = corsHeaders(origin);
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  }
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

function plainError(status, message, origin, extraHeaders) {
  return json({ error: message }, status, origin, extraHeaders);
}

function disallowedCorsOrigin(origin) {
  // Browser requests carrying an Origin outside the allowlist are rejected;
  // requests without Origin (curl, server-side clients) are allowed.
  return Boolean(origin) && !isCorsOriginAllowed(origin);
}

async function parseSessionGame(request) {
  let raw;
  try {
    raw = await request.text();
  } catch {
    return { error: "invalid request body" };
  }
  if (typeof raw !== "string" || raw.trim() === "") return { game: DEFAULT_GAME_ID };

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "invalid JSON body" };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { error: "invalid request body" };
  }
  if (!Object.prototype.hasOwnProperty.call(parsed, "game")) {
    return { game: DEFAULT_GAME_ID };
  }
  if (!isValidGameId(parsed.game)) {
    return { error: "invalid game id" };
  }
  return { game: parsed.game };
}

async function handleCreateSession(request, env, origin) {
  if (disallowedCorsOrigin(origin)) {
    return plainError(403, "origin not allowed", null);
  }

  const { game, error } = await parseSessionGame(request);
  if (error) return plainError(400, error, origin);

  for (let attempt = 0; attempt < SESSION_CREATE_ATTEMPTS; attempt++) {
    const code = generatePairingCode();
    const id = env.SESSIONS.idFromName(code);
    const stub = env.SESSIONS.get(id);
    let response;
    try {
      response = await stub.fetch(
        `https://session.internal/init?code=${encodeURIComponent(code)}&game=${encodeURIComponent(game)}`,
        { method: "POST", headers: { "Content-Type": "application/json" } },
      );
    } catch {
      return plainError(502, "session service unavailable", origin);
    }

    if (response.status === 409) continue; // active code collision: retry
    if (!response.ok) {
      return plainError(502, "could not create session", origin);
    }

    let data;
    try {
      data = await response.json();
    } catch {
      return plainError(502, "invalid session response", origin);
    }
    if (!data || typeof data.code !== "string" || typeof data.displayToken !== "string") {
      return plainError(502, "invalid session response", origin);
    }
    return json(
      {
        code: data.code,
        expiresAt: data.expiresAt,
        displayToken: data.displayToken,
      },
      200,
      origin,
    );
  }

  return plainError(503, "could not allocate session code", origin);
}

function parseLeaderboardQuery(url) {
  const gameRaw = url.searchParams.get("game");
  let game = null;
  if (gameRaw !== null) {
    if (!isValidGameId(gameRaw)) return { error: "invalid game id" };
    game = gameRaw;
  }

  const tierRaw = url.searchParams.get("tier");
  let tier = null;
  if (tierRaw !== null) {
    if (!isLeaderboardTier(tierRaw)) return { error: "invalid tier" };
    tier = tierRaw;
  }

  const limitRaw = url.searchParams.get("limit");
  let limit = DEFAULT_LEADERBOARD_LIMIT;
  if (limitRaw !== null) {
    if (!/^\d+$/.test(limitRaw)) return { error: "invalid limit" };
    const parsed = Number(limitRaw);
    if (!Number.isSafeInteger(parsed) || parsed < 1) return { error: "invalid limit" };
    limit = Math.min(parsed, MAX_LEADERBOARD_LIMIT);
  }

  return { game, tier, limit };
}

async function parseLeaderboardBody(request) {
  let raw;
  try {
    raw = await request.text();
  } catch {
    return { error: "invalid request body" };
  }
  if (typeof raw !== "string" || raw.trim() === "") {
    return { error: "invalid request body" };
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "invalid JSON body" };
  }
  return validateLeaderboardEntry(parsed);
}

function leaderboardStub(env) {
  const id = env.LEADERBOARD.idFromName("global");
  return env.LEADERBOARD.get(id);
}

async function handleLeaderboard(request, env, url, origin, method) {
  if (disallowedCorsOrigin(origin)) {
    return plainError(403, "origin not allowed", null);
  }
  if (method !== "GET" && method !== "POST") {
    return plainError(405, "method not allowed", origin, { Allow: "GET, POST" });
  }

  if (method === "GET") {
    const query = parseLeaderboardQuery(url);
    if (query.error) return plainError(400, query.error, origin);

    const params = new URLSearchParams();
    if (query.game !== null) params.set("game", query.game);
    if (query.tier !== null) params.set("tier", query.tier);
    params.set("limit", String(query.limit));

    let response;
    try {
      response = await leaderboardStub(env).fetch(
        `https://leaderboard.internal/list?${params.toString()}`,
        { method: "GET" },
      );
    } catch {
      return plainError(502, "leaderboard service unavailable", origin);
    }
    if (!response.ok) return plainError(502, "leaderboard service unavailable", origin);

    let data;
    try {
      data = await response.json();
    } catch {
      return plainError(502, "invalid leaderboard response", origin);
    }
    if (!data || !Array.isArray(data.entries)) {
      return plainError(502, "invalid leaderboard response", origin);
    }
    return json({ entries: data.entries }, 200, origin);
  }

  const { entry, error } = await parseLeaderboardBody(request);
  if (error) return plainError(400, error, origin);

  let response;
  try {
    response = await leaderboardStub(env).fetch("https://leaderboard.internal/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(entry),
    });
  } catch {
    return plainError(502, "leaderboard service unavailable", origin);
  }
  if (!response.ok) return plainError(502, "leaderboard service unavailable", origin);

  let data;
  try {
    data = await response.json();
  } catch {
    return plainError(502, "invalid leaderboard response", origin);
  }
  if (!data || !data.entry || !Array.isArray(data.entries)) {
    return plainError(502, "invalid leaderboard response", origin);
  }
  return json({ ok: true, entry: data.entry, entries: data.entries }, 200, origin);
}

function handleLobbyWebSocket(request, env, origin) {
  if (request.method !== "GET") {
    return plainError(405, "method not allowed", origin, { Allow: "GET" });
  }
  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket") {
    return plainError(426, "expected websocket upgrade", origin);
  }
  if (!isWebSocketOriginAllowed(origin)) {
    return plainError(403, "origin not allowed", null);
  }

  const id = env.LOBBY.idFromName("global");
  const stub = env.LOBBY.get(id);
  return stub.fetch(request);
}

function handleWebSocket(request, env, url, origin) {
  if (request.method !== "GET") {
    return plainError(405, "method not allowed", origin, { Allow: "GET" });
  }
  const upgrade = request.headers.get("Upgrade");
  if (!upgrade || upgrade.toLowerCase() !== "websocket") {
    return plainError(426, "expected websocket upgrade", origin);
  }
  if (!isWebSocketOriginAllowed(origin)) {
    return plainError(403, "origin not allowed", null);
  }

  const code = normalizeCode(url.searchParams.get("code"));
  if (!code) {
    return plainError(404, "unknown session", origin);
  }

  const id = env.SESSIONS.idFromName(code);
  const stub = env.SESSIONS.get(id);
  return stub.fetch(request);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const method = request.method.toUpperCase();
    const origin = request.headers.get("Origin");

    if (method === "OPTIONS") {
      if (origin && !isCorsOriginAllowed(origin)) {
        return new Response(null, { status: 403, headers: corsHeaders(null) });
      }
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    if (url.pathname === "/health") {
      if (method !== "GET") {
        if (disallowedCorsOrigin(origin)) return plainError(403, "origin not allowed", null);
        return plainError(405, "method not allowed", origin, { Allow: "GET" });
      }
      if (disallowedCorsOrigin(origin)) return plainError(403, "origin not allowed", null);
      return json({ ok: true, service: "lodalite-wire", leaderboard: true }, 200, origin);
    }

    if (url.pathname === "/api/session") {
      if (method !== "POST") {
        if (disallowedCorsOrigin(origin)) return plainError(403, "origin not allowed", null);
        return plainError(405, "method not allowed", origin, { Allow: "POST" });
      }
      return handleCreateSession(request, env, origin);
    }

    if (url.pathname === "/api/leaderboard") {
      return handleLeaderboard(request, env, url, origin, method);
    }

    if (url.pathname === "/ws/lobby") {
      return handleLobbyWebSocket(request, env, origin);
    }

    if (
      url.pathname === "/ws/display" ||
      url.pathname === "/ws/controller" ||
      url.pathname === "/ws/watch"
    ) {
      return handleWebSocket(request, env, url, origin);
    }

    return plainError(404, "not found", origin);
  },
};
