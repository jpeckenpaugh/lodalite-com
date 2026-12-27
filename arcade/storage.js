// Local persistence helpers for the Retro Arcade console shell.
// All access is guarded: private browsing or disabled storage must never break
// the library or a game.
import { ARCADE_GAME_IDS } from "../shared/arcade-games.js";
import {
  MAX_CYCLE,
  emptyProgress,
  normalizeCycle,
  normalizeProgress,
} from "./engine/progression.js";

const PREFIX = "lodalite.arcade.v1.";
export const STORAGE_KEYS = Object.freeze({
  favorites: `${PREFIX}favorites`,
  recent: `${PREFIX}recent`,
  best: `${PREFIX}best`,
  lastRun: `${PREFIX}lastRun`,
  campaign: `${PREFIX}campaign`,
  progress: `${PREFIX}progress`,
  playerName: `${PREFIX}playerName`,
});

export const DEFAULT_PLAYER_NAME = "PLAYER";
const PLAYER_NAME_MAX = 16;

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

// ---------------------------------------------------------------------------
// Wave 3.5 — tier progress and player name
// ---------------------------------------------------------------------------

function readProgressMap() {
  const raw = readJson(STORAGE_KEYS.progress, {});
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!VALID_IDS.has(id)) continue;
    if (!value || typeof value !== "object" || Array.isArray(value)) continue;
    out[id] = normalizeProgress(value);
  }
  return out;
}

function writeProgressMap(map) {
  try {
    const encoded = JSON.stringify(map);
    if (typeof encoded !== "string" || encoded.length > 65536) return false;
    return writeJson(STORAGE_KEYS.progress, map);
  } catch {
    return false;
  }
}

// Legacy campaign checkpoints store the *next* cycle after a completed run
// (e.g. cycle 2 means cycle 1 / Easy was cleared). Infer tier clears from it.
export function inferProgressFromCheckpoint(checkpoint) {
  if (!checkpoint || typeof checkpoint !== "object" || Array.isArray(checkpoint)) {
    return null;
  }
  if (checkpoint.cycle === undefined || checkpoint.cycle === null) return null;
  const cycle = normalizeCycle(checkpoint.cycle);
  const clearedCycles = Math.max(0, cycle - 1);
  if (clearedCycles < 1) return null;
  const cleared =
    clearedCycles >= 3
      ? ["easy", "medium", "pro"]
      : clearedCycles === 2
        ? ["easy", "medium"]
        : ["easy"];
  const highestAscend = clearedCycles >= 4 ? Math.min(MAX_CYCLE, clearedCycles) : 0;
  return normalizeProgress({ cleared, highestAscend, bestByTier: {} });
}

export function loadProgress(gameId) {
  if (typeof gameId !== "string" || !VALID_IDS.has(gameId)) return emptyProgress();
  const map = readProgressMap();
  if (Object.prototype.hasOwnProperty.call(map, gameId)) return map[gameId];
  let migrated = null;
  try {
    migrated = inferProgressFromCheckpoint(loadCampaignCheckpoint(gameId));
  } catch {
    migrated = null;
  }
  if (migrated && migrated.cleared.length > 0) {
    map[gameId] = migrated;
    writeProgressMap(map);
    return migrated;
  }
  return emptyProgress();
}

export function saveProgress(gameId, progress) {
  if (typeof gameId !== "string" || !VALID_IDS.has(gameId)) return false;
  const clean = normalizeProgress(progress);
  const map = readProgressMap();
  map[gameId] = clean;
  return writeProgressMap(map);
}

export function updateProgress(gameId, updater) {
  const current = loadProgress(gameId);
  if (typeof updater !== "function") return current;
  let next;
  try {
    next = updater(current);
  } catch {
    return current;
  }
  if (!next || typeof next !== "object") return current;
  const clean = normalizeProgress(next);
  saveProgress(gameId, clean);
  return clean;
}

export function loadAllProgress() {
  const map = readProgressMap();
  const out = {};
  for (const id of ARCADE_GAME_IDS) {
    if (Object.prototype.hasOwnProperty.call(map, id)) {
      out[id] = map[id];
    } else {
      const migrated = (() => {
        try {
          return inferProgressFromCheckpoint(loadCampaignCheckpoint(id));
        } catch {
          return null;
        }
      })();
      if (migrated && migrated.cleared.length > 0) {
        map[id] = migrated;
        out[id] = migrated;
      } else {
        out[id] = emptyProgress();
      }
    }
  }
  if (Object.keys(map).length > 0) writeProgressMap(map);
  return out;
}

export function sanitizePlayerName(value) {
  const cleaned = String(value ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, PLAYER_NAME_MAX);
  return cleaned || DEFAULT_PLAYER_NAME;
}

export function loadPlayerName() {
  const raw = readJson(STORAGE_KEYS.playerName, DEFAULT_PLAYER_NAME);
  return sanitizePlayerName(raw);
}

export function savePlayerName(name) {
  const clean = sanitizePlayerName(name);
  writeJson(STORAGE_KEYS.playerName, clean);
  return clean;
}
