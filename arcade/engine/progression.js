// Shared "Cycles" progression tuning for Retro Arcade campaign cartridges.
// Pure, dependency-free ES module: no DOM, timers, storage, or network.
// Cartridges import this to scale enemies/bonuses/score per cycle and to mix
// the cycle into deterministic stage seeds.

export const MIN_CYCLE = 1;
export const MAX_CYCLE = 99;
export const DEFAULT_CYCLE = MIN_CYCLE;

export const CYCLE_SCALING = Object.freeze({
  enemyHpStep: 3,
  bonusStep: 2,
  scoreStep: 2,
  pressureStep: 0.25,
});

const FORBIDDEN_OVERRIDE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MULTIPLIER_KEYS = new Set(["enemyHpMul", "pressureMul", "bonusMul", "scoreMul"]);

// Normalize any input to an integer cycle in [1, MAX_CYCLE]. Invalid values
// fall back to cycle 1 so old cartridges/data are treated as the first cycle.
export function normalizeCycle(value, fallback = DEFAULT_CYCLE) {
  const n = Number(value);
  if (!Number.isFinite(n) || typeof value === "boolean" || value === null || value === "") {
    const fb = Number(fallback);
    if (!Number.isFinite(fb)) return DEFAULT_CYCLE;
    return Math.max(MIN_CYCLE, Math.min(MAX_CYCLE, Math.trunc(fb)));
  }
  return Math.max(MIN_CYCLE, Math.min(MAX_CYCLE, Math.trunc(n)));
}

export function isValidCycle(value) {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_CYCLE &&
    value <= MAX_CYCLE
  );
}

export function nextCycle(value, step = 1) {
  const current = normalizeCycle(value);
  const delta = Number.isFinite(Number(step)) ? Math.max(1, Math.trunc(Number(step))) : 1;
  return Math.min(MAX_CYCLE, current + delta);
}

// Deterministically mix a cycle number into a seed so each cycle gets fresh
// stage layouts while staying reproducible for a given (seed, cycle) pair.
export function mixCycleSeed(seed = 1, cycle = DEFAULT_CYCLE) {
  const n = normalizeCycle(cycle);
  const raw = Number(seed);
  const base = Number.isFinite(raw)
    ? (Math.trunc(raw) >>> 0)
    : hashString(String(seed ?? "1"));
  let h = (base ^ Math.imul(n, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h || 1;
}

function hashString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Return frozen tuning for cycle n (defaults: enemy HP x3, bonuses/score x2
// per cycle, enemy pressure +25% per cycle). `overrides` may replace any
// multiplier or add cartridge-specific keys; `cycle` itself is never
// overridden, and prototype-polluting keys are ignored.
export function cycleTuning(cycle = DEFAULT_CYCLE, overrides = {}) {
  const n = normalizeCycle(cycle);
  const exponent = n - 1;
  const base = {
    cycle: n,
    enemyHpMul: CYCLE_SCALING.enemyHpStep ** exponent,
    pressureMul: 1 + CYCLE_SCALING.pressureStep * exponent,
    bonusMul: CYCLE_SCALING.bonusStep ** exponent,
    scoreMul: CYCLE_SCALING.scoreStep ** exponent,
  };
  if (overrides && typeof overrides === "object" && !Array.isArray(overrides)) {
    for (const key of Object.keys(overrides)) {
      if (FORBIDDEN_OVERRIDE_KEYS.has(key) || key === "cycle") continue;
      const value = overrides[key];
      if (MULTIPLIER_KEYS.has(key)) {
        const num = Number(value);
        if (typeof value !== "boolean" && typeof value !== "string" && value !== null && Number.isFinite(num) && num > 0) {
          base[key] = num;
        }
        continue;
      }
      base[key] = value;
    }
  }
  return Object.freeze(base);
}

// ---------------------------------------------------------------------------
// Wave 3.5 — Easy / Medium / Pro+ / Ascend tiers and per-game progress
// ---------------------------------------------------------------------------

export const TIERS = Object.freeze([
  Object.freeze({ id: 1, key: "easy", name: "EASY", baseCycle: 1, stars: true }),
  Object.freeze({ id: 2, key: "medium", name: "MEDIUM", baseCycle: 2, stars: true }),
  Object.freeze({ id: 3, key: "pro", name: "PRO+", baseCycle: 3, stars: true }),
  Object.freeze({ id: 4, key: "ascend", name: "ASCEND", baseCycle: 4, stars: false }),
]);

export const TIER_KEYS = Object.freeze(TIERS.map((tier) => tier.key));
export const STANDARD_TIER_KEYS = Object.freeze(TIERS.filter((tier) => tier.stars).map((tier) => tier.key));
export const ASCEND_TIER = TIERS[3];
export const MAX_STARS = 3;

const TIER_BY_KEY = new Map(TIERS.map((tier) => [tier.key, tier]));
const TIER_BY_ID = new Map(TIERS.map((tier) => [tier.id, tier]));

// Resolve a tier id/key/name/object to its canonical key, or null if invalid.
export function normalizeTierKey(tierOrKey) {
  let value = tierOrKey;
  if (value && typeof value === "object") {
    value = value.key ?? value.id ?? value.name;
  }
  if (typeof value === "number") {
    return TIER_BY_ID.get(Math.trunc(value))?.key ?? null;
  }
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (!text) return null;
    if (TIER_BY_KEY.has(text)) return text;
    if (text === "pro+") return "pro";
    const numeric = Number(text);
    if (Number.isInteger(numeric)) {
      return TIER_BY_ID.get(numeric)?.key ?? null;
    }
    const byName = TIERS.find((tier) => tier.name.toLowerCase() === text);
    return byName ? byName.key : null;
  }
  return null;
}

export function tierForKey(tierOrKey) {
  const key = normalizeTierKey(tierOrKey);
  return key ? TIER_BY_KEY.get(key) : null;
}

export function tierForCycle(cycle = DEFAULT_CYCLE) {
  const n = normalizeCycle(cycle);
  return n >= 4 ? ASCEND_TIER : TIERS[n - 1];
}

export function tierKeyForCycle(cycle = DEFAULT_CYCLE) {
  return tierForCycle(cycle).key;
}

export function tierLabelForCycle(cycle = DEFAULT_CYCLE) {
  const n = normalizeCycle(cycle);
  if (n >= 4) return `ASCEND ${n}`;
  return TIERS[n - 1].name;
}

// Base/standard cycle for a tier key (Ascend base is 4; endless cycles start
// at ascendStartCycle(progress)). Returns null for invalid tier input.
export function standardTierCycle(tierOrKey) {
  const key = normalizeTierKey(tierOrKey);
  return key ? TIER_BY_KEY.get(key).baseCycle : null;
}

function freezeBestEntry(entry) {
  return Object.freeze({ score: entry.score, time: entry.time });
}

function buildProgress(cleared, highestAscend, bestByTier) {
  const cleanBest = {};
  for (const key of TIER_KEYS) {
    const entry = bestByTier?.[key];
    if (entry && typeof entry === "object") cleanBest[key] = freezeBestEntry(entry);
  }
  return Object.freeze({
    cleared: Object.freeze([...cleared]),
    highestAscend,
    bestByTier: Object.freeze(cleanBest),
  });
}

export function emptyProgress() {
  return buildProgress([], 0, {});
}

function sanitizeBestEntry(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const scoreRaw = Number(raw.score);
  const score = Number.isFinite(scoreRaw) ? Math.max(0, Math.floor(scoreRaw)) : 0;
  const timeRaw = raw.time;
  const timeNumber = timeRaw === null || timeRaw === undefined || timeRaw === "" ? NaN : Number(timeRaw);
  const time = Number.isFinite(timeNumber) && timeNumber >= 0 ? timeNumber : null;
  return { score, time };
}

// Return a canonical, JSON-safe, frozen progress object. Legacy shapes,
// invalid keys, redundant `unlocked` fields, and out-of-order clears are
// normalized safely.
export function normalizeProgress(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyProgress();

  let maxClearedIndex = -1;
  const clearedRaw = Array.isArray(raw.cleared) ? raw.cleared : [];
  for (const entry of clearedRaw) {
    const key = normalizeTierKey(entry);
    if (!key) continue;
    if (key === "ascend") {
      maxClearedIndex = Math.max(maxClearedIndex, STANDARD_TIER_KEYS.length - 1);
      continue;
    }
    const index = STANDARD_TIER_KEYS.indexOf(key);
    if (index > maxClearedIndex) maxClearedIndex = index;
  }

  let highestAscendRaw = Number(raw.highestAscend);
  let highestAscend =
    Number.isFinite(highestAscendRaw) && highestAscendRaw >= 4
      ? Math.min(MAX_CYCLE, Math.trunc(highestAscendRaw))
      : 0;
  if (highestAscend > 0 && maxClearedIndex < 2) maxClearedIndex = 2;

  const cleared = maxClearedIndex >= 0 ? STANDARD_TIER_KEYS.slice(0, maxClearedIndex + 1) : [];
  if (cleared.length < STANDARD_TIER_KEYS.length && highestAscend > 0) highestAscend = 0;

  const bestByTier = {};
  if (raw.bestByTier && typeof raw.bestByTier === "object" && !Array.isArray(raw.bestByTier)) {
    for (const key of TIER_KEYS) {
      if (!Object.prototype.hasOwnProperty.call(raw.bestByTier, key)) continue;
      const entry = sanitizeBestEntry(raw.bestByTier[key]);
      if (entry) bestByTier[key] = entry;
    }
  }
  return buildProgress(cleared, highestAscend, bestByTier);
}

export function isTierUnlocked(tierOrKey, progress) {
  const key = normalizeTierKey(tierOrKey);
  if (!key) return false;
  if (key === "easy") return true;
  const p = normalizeProgress(progress);
  if (key === "medium") return p.cleared.includes("easy");
  if (key === "pro") return p.cleared.includes("medium");
  return p.cleared.includes("pro");
}

export function unlockedTierKeys(progress) {
  const p = normalizeProgress(progress);
  return TIER_KEYS.filter((key) => isTierUnlocked(key, p));
}

// Next Ascend cycle to offer a player: max(4, highestAscend + 1), capped 99.
export function ascendStartCycle(progress) {
  const p = normalizeProgress(progress);
  return Math.min(MAX_CYCLE, Math.max(4, p.highestAscend + 1));
}

// Mark a completed run clear. Cycles 1/2/3 clear Easy/Medium/Pro+; cycle >= 4
// clears all standard tiers and advances highestAscend. Returns a new frozen
// progress object; the input is never mutated.
export function recordTierClear(progress, cycle = DEFAULT_CYCLE) {
  const p = normalizeProgress(progress);
  const n = normalizeCycle(cycle);
  let cleared;
  let highestAscend = p.highestAscend;
  if (n >= 4) {
    cleared = [...STANDARD_TIER_KEYS];
    highestAscend = Math.max(highestAscend, n);
  } else {
    const existingMax = p.cleared.length - 1;
    const maxIndex = Math.max(existingMax, n - 1);
    cleared = STANDARD_TIER_KEYS.slice(0, maxIndex + 1);
  }
  return buildProgress(cleared, highestAscend, p.bestByTier);
}

// Keep the best score for a tier (and the time of that best-score run). Score
// ties keep the previous time unless no time was recorded yet.
export function recordTierBest(progress, tierOrKey, { score = 0, time = null } = {}) {
  const p = normalizeProgress(progress);
  const key = normalizeTierKey(tierOrKey);
  if (!key) return p;
  const scoreRaw = Number(score);
  const cleanScore = Number.isFinite(scoreRaw) ? Math.max(0, Math.floor(scoreRaw)) : 0;
  const timeRaw = time === null || time === undefined || time === "" ? NaN : Number(time);
  const cleanTime = Number.isFinite(timeRaw) && timeRaw >= 0 ? timeRaw : null;
  const previous = p.bestByTier[key] || null;
  const bestByTier = { ...p.bestByTier };
  if (!previous || cleanScore > previous.score) {
    bestByTier[key] = { score: cleanScore, time: cleanTime };
  } else if (cleanScore === previous.score && previous.time === null && cleanTime !== null) {
    bestByTier[key] = { score: previous.score, time: cleanTime };
  }
  return buildProgress([...p.cleared], p.highestAscend, bestByTier);
}
