// Per-browser Arcade Lobby player identity.
// Browser-safe and dependency-free. All localStorage access is guarded so the
// module still works (in memory) in private modes, Node tests, or when storage
// throws. No network requests are made here.

export const IDENTITY_STORAGE_KEY = "lodalite.arcade.identity.v1";
export const NICKNAME_MAX_LENGTH = 24;
export const PLAYER_ID_MIN_LENGTH = 16;
export const PLAYER_ID_MAX_LENGTH = 32;

export const PLAYER_COLORS = Object.freeze([
  "#ff6b6b",
  "#ffa94d",
  "#ffd43b",
  "#69db7c",
  "#38d9a9",
  "#4dabf7",
  "#9775fa",
  "#f783ac",
]);

export const DEFAULT_COLOR = PLAYER_COLORS[0];

// Safe word lists for generated nicknames: Adjective + Noun + 2 digits.
export const NICKNAME_ADJECTIVES = Object.freeze([
  "Brave",
  "Calm",
  "Clever",
  "Cosmic",
  "Daring",
  "Electric",
  "Fuzzy",
  "Gentle",
  "Golden",
  "Happy",
  "Lucky",
  "Lunar",
  "Mellow",
  "Neon",
  "Nimble",
  "Pixel",
  "Quick",
  "Retro",
  "Silver",
  "Sunny",
  "Turbo",
  "Wild",
]);

export const NICKNAME_NOUNS = Object.freeze([
  "Badger",
  "Comet",
  "Dolphin",
  "Falcon",
  "Fox",
  "Gecko",
  "Ghost",
  "Jaguar",
  "Kestrel",
  "Koala",
  "Lynx",
  "Manta",
  "Otter",
  "Owl",
  "Panda",
  "Phoenix",
  "Pixel",
  "Raccoon",
  "Raven",
  "Robot",
  "Tiger",
  "Wolf",
]);

const PLAYER_ID_RE = new RegExp(
  `^[A-Za-z0-9_-]{${PLAYER_ID_MIN_LENGTH},${PLAYER_ID_MAX_LENGTH}}$`,
);

let memoryRaw = "";

function getStorage() {
  try {
    const storage = globalThis.localStorage;
    if (
      storage &&
      typeof storage.getItem === "function" &&
      typeof storage.setItem === "function"
    ) {
      return storage;
    }
  } catch {
    // localStorage can throw on access in sandboxed/private contexts.
  }
  return null;
}

function readRaw() {
  const storage = getStorage();
  if (storage) {
    try {
      const value = storage.getItem(IDENTITY_STORAGE_KEY);
      if (typeof value === "string" && value) return value;
    } catch {
      // Fall through to in-memory copy.
    }
  }
  return memoryRaw;
}

function writeRaw(raw) {
  memoryRaw = raw;
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(IDENTITY_STORAGE_KEY, raw);
    } catch {
      // Quota/security failures are non-fatal; memory copy remains.
    }
  }
}

function randomHex(length) {
  const bytes = new Uint8Array(Math.ceil(length / 2));
  let filled = false;
  try {
    if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
      globalThis.crypto.getRandomValues(bytes);
      filled = true;
    }
  } catch {
    // Fall back to Math.random below.
  }
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const byte = filled ? bytes[i] : Math.floor(Math.random() * 256);
    out += byte.toString(16).padStart(2, "0");
  }
  return out.slice(0, length);
}

function randomInt(max) {
  const n = Math.floor(Math.random() * max);
  return Number.isFinite(n) ? Math.min(max - 1, Math.max(0, n)) : 0;
}

export function generatePlayerId() {
  return randomHex(24);
}

export function sanitizePlayerId(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  return PLAYER_ID_RE.test(trimmed) ? trimmed : "";
}

export function sanitizeNickname(raw) {
  if (typeof raw !== "string") return "";
  let cleaned = "";
  for (const ch of raw) {
    if (/^[A-Za-z0-9 _-]$/.test(ch)) cleaned += ch;
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim().slice(0, NICKNAME_MAX_LENGTH);
  return cleaned.length >= 2 ? cleaned : "";
}

export function sanitizePlayerColor(raw) {
  if (typeof raw !== "string") return "";
  const normalized = raw.trim().toLowerCase();
  for (const color of PLAYER_COLORS) {
    if (color.toLowerCase() === normalized) return color;
  }
  return "";
}

export function colorForPlayerId(playerId) {
  const id = typeof playerId === "string" ? playerId : "";
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const index = (hash >>> 0) % PLAYER_COLORS.length;
  return PLAYER_COLORS[index];
}

export function generateNickname() {
  const adjective = NICKNAME_ADJECTIVES[randomInt(NICKNAME_ADJECTIVES.length)];
  const noun = NICKNAME_NOUNS[randomInt(NICKNAME_NOUNS.length)];
  const number = String(randomInt(100)).padStart(2, "0");
  return `${adjective}${noun}${number}`;
}

function createIdentity() {
  const playerId = generatePlayerId();
  return {
    playerId,
    nickname: generateNickname(),
    color: colorForPlayerId(playerId),
  };
}

function parseStoredIdentity(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

  const playerId = sanitizePlayerId(parsed.playerId);
  const nickname = sanitizeNickname(parsed.nickname);
  const color = sanitizePlayerColor(parsed.color);
  if (!playerId && !nickname && !color) return null;

  const repaired = !playerId || !nickname || !color;
  const next = {
    playerId: playerId || generatePlayerId(),
    nickname: nickname || generateNickname(),
    color: color || "",
  };
  if (!next.color) next.color = colorForPlayerId(next.playerId);
  return { identity: next, repaired };
}

function persist(identity) {
  try {
    writeRaw(
      JSON.stringify({
        playerId: identity.playerId,
        nickname: identity.nickname,
        color: identity.color,
      }),
    );
  } catch {
    // Identity is still returned; memoryRaw was set before stringify only on success.
  }
  return Object.freeze({
    playerId: identity.playerId,
    nickname: identity.nickname,
    color: identity.color,
  });
}

export function getPlayerIdentity() {
  const raw = readRaw();
  const parsed = parseStoredIdentity(raw);
  if (parsed) {
    if (parsed.repaired) return persist(parsed.identity);
    return Object.freeze({ ...parsed.identity });
  }
  const created = createIdentity();
  return persist(created);
}

export function refreshNickname() {
  const current = getPlayerIdentity();
  let nickname = generateNickname();
  for (let attempt = 0; attempt < 8 && nickname === current.nickname; attempt++) {
    nickname = generateNickname();
  }
  return persist({
    playerId: current.playerId,
    nickname,
    color: current.color,
  });
}

export function savePlayerIdentity(partial = {}) {
  const current = getPlayerIdentity();
  if (!partial || typeof partial !== "object" || Array.isArray(partial)) {
    return current;
  }
  let playerId = current.playerId;
  let nickname = current.nickname;
  let color = current.color;

  if (Object.prototype.hasOwnProperty.call(partial, "playerId")) {
    const sanitized = sanitizePlayerId(partial.playerId);
    if (sanitized) playerId = sanitized;
  }
  if (Object.prototype.hasOwnProperty.call(partial, "nickname")) {
    const sanitized = sanitizeNickname(partial.nickname);
    if (sanitized) nickname = sanitized;
  }
  if (Object.prototype.hasOwnProperty.call(partial, "color")) {
    const sanitized = sanitizePlayerColor(partial.color);
    if (sanitized) color = sanitized;
  }
  if (!color) color = colorForPlayerId(playerId);
  return persist({ playerId, nickname, color });
}
