// Local persistence helpers for the Retro Arcade console shell.
// All access is guarded: private browsing or disabled storage must never break
// the library or a game.
import { ARCADE_GAME_IDS } from "../shared/arcade-games.js";

const PREFIX = "lodalite.arcade.v1.";
export const STORAGE_KEYS = Object.freeze({
  favorites: `${PREFIX}favorites`,
  recent: `${PREFIX}recent`,
  best: `${PREFIX}best`,
  lastRun: `${PREFIX}lastRun`,
  campaign: `${PREFIX}campaign`,
});

const VALID_IDS = new Set(ARCADE_GAME_IDS);

function readJson(key, fallback) {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function cleanIdList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  for (const id of value) {
    if (typeof id === "string" && VALID_IDS.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

export function loadFavorites() {
  return cleanIdList(readJson(STORAGE_KEYS.favorites, []));
}

export function saveFavorites(ids) {
  return writeJson(STORAGE_KEYS.favorites, cleanIdList(ids));
}

export function loadRecent() {
  return cleanIdList(readJson(STORAGE_KEYS.recent, []));
}

export function saveRecent(ids) {
  return writeJson(STORAGE_KEYS.recent, cleanIdList(ids));
}

export function loadBestScores() {
  const raw = readJson(STORAGE_KEYS.best, {});
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, score] of Object.entries(raw)) {
    if (!VALID_IDS.has(id)) continue;
    const value = Number(score);
    if (Number.isFinite(value) && value > 0) out[id] = Math.floor(value);
  }
  return out;
}

export function saveBestScores(scores) {
  const clean = {};
  for (const [id, score] of Object.entries(scores || {})) {
    if (!VALID_IDS.has(id)) continue;
    const value = Number(score);
    if (Number.isFinite(value) && value > 0) clean[id] = Math.floor(value);
  }
  return writeJson(STORAGE_KEYS.best, clean);
}

export function saveLastRun(record) {
  if (!record || typeof record !== "object") return false;
  return writeJson(STORAGE_KEYS.lastRun, record);
}

export function loadLastRun() {
  const raw = readJson(STORAGE_KEYS.lastRun, null);
  return raw && typeof raw === "object" ? raw : null;
}

function readCampaignMap() {
  const raw = readJson(STORAGE_KEYS.campaign, {});
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return raw;
}

function sanitizeCheckpoint(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  try {
    const encoded = JSON.stringify(value);
    // Checkpoints are deliberately tiny stage-boundary plain-data blobs.
    if (typeof encoded !== "string" || encoded.length > 8192) return null;
    return JSON.parse(encoded);
  } catch {
    return null;
  }
}

export function loadCampaignCheckpoint(gameId) {
  if (typeof gameId !== "string" || !VALID_IDS.has(gameId)) return null;
  const map = readCampaignMap();
  return sanitizeCheckpoint(map[gameId]);
}

export function saveCampaignCheckpoint(gameId, checkpoint) {
  if (typeof gameId !== "string" || !VALID_IDS.has(gameId)) return false;
  const clean = sanitizeCheckpoint(checkpoint);
  if (!clean) return false;
  const map = readCampaignMap();
  map[gameId] = clean;
  return writeJson(STORAGE_KEYS.campaign, map);
}

export function clearCampaignCheckpoint(gameId) {
  if (typeof gameId !== "string" || !VALID_IDS.has(gameId)) return false;
  const map = readCampaignMap();
  if (!Object.prototype.hasOwnProperty.call(map, gameId)) return true;
  delete map[gameId];
  return writeJson(STORAGE_KEYS.campaign, map);
}
