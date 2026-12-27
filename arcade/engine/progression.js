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
