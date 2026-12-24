// Deterministic PRNG helper for seeded Retro Arcade cartridges.
// Games use this instead of Math.random() so a seed reproduces a run.

function normalizeSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) {
    // Mix fractional and negative seeds into a 32-bit unsigned state.
    const scaled = Math.floor(Math.abs(seed) * 2654435761);
    return (scaled ^ (seed < 0 ? 0x9e3779b9 : 0)) >>> 0;
  }
  const text = String(seed ?? "1");
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function createRng(seed = 1) {
  let state = normalizeSeed(seed);
  if (state === 0) state = 0x6d2b79f5;

  function next() {
    // Mulberry32: small, fast, deterministic across engines.
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min, max) {
    let lo = Number(min);
    let hi = Number(max);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) return 0;
    if (lo > hi) [lo, hi] = [hi, lo];
    lo = Math.ceil(lo);
    hi = Math.floor(hi);
    if (hi < lo) return Math.floor(lo);
    return lo + Math.floor(next() * (hi - lo + 1));
  }

  function pick(array) {
    if (!Array.isArray(array) || array.length === 0) return undefined;
    return array[Math.min(array.length - 1, Math.floor(next() * array.length))];
  }

  function chance(p) {
    return next() < Number(p);
  }

  return { next, int, pick, chance };
}
