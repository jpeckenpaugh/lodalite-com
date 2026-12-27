// Wave 3.5 tier/progress/player-name coverage. Pure Node tests.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ASCEND_TIER,
  MAX_CYCLE,
  MAX_STARS,
  TIERS,
  TIER_KEYS,
  ascendStartCycle,
  emptyProgress,
  isTierUnlocked,
  normalizeProgress,
  normalizeTierKey,
  recordTierBest,
  recordTierClear,
  standardTierCycle,
  tierForKey,
  tierForCycle,
  tierKeyForCycle,
  tierLabelForCycle,
  unlockedTierKeys,
} from "../../arcade/engine/progression.js";
import { ARCADE_GAME_IDS } from "../../shared/arcade-games.js";

function makeLocalStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem(key) {
      return data.has(key) ? data.get(String(key)) : null;
    },
    setItem(key, value) {
      data.set(String(key), String(value));
    },
    removeItem(key) {
      data.delete(String(key));
    },
    clear() {
      data.clear();
    },
  };
}

globalThis.localStorage = makeLocalStorage();

const storage = await import("../../arcade/storage.js");

test("TIERS metadata defines Easy/Medium/Pro+/Ascend in cycle order", () => {
  assert.equal(Object.isFrozen(TIERS), true);
  assert.equal(TIERS.length, 4);
  assert.deepEqual(
    TIERS.map((tier) => [tier.id, tier.key, tier.name, tier.baseCycle, tier.stars]),
    [
      [1, "easy", "EASY", 1, true],
      [2, "medium", "MEDIUM", 2, true],
      [3, "pro", "PRO+", 3, true],
      [4, "ascend", "ASCEND", 4, false],
    ],
  );
  assert.deepEqual(TIER_KEYS, ["easy", "medium", "pro", "ascend"]);
  assert.equal(MAX_STARS, 3);
  assert.equal(ASCEND_TIER.key, "ascend");
  for (const tier of TIERS) assert.equal(Object.isFrozen(tier), true);
});

test("tier lookups map cycles 1/2/3 and endless Ascend 4..99", () => {
  assert.equal(tierForCycle(1).key, "easy");
  assert.equal(tierForCycle(2).key, "medium");
  assert.equal(tierForCycle(3).key, "pro");
  assert.equal(tierForCycle(4).key, "ascend");
  assert.equal(tierForCycle(47).key, "ascend");
  assert.equal(tierForCycle(150).key, "ascend");

  assert.equal(tierKeyForCycle(1), "easy");
  assert.equal(tierKeyForCycle(2), "medium");
  assert.equal(tierKeyForCycle(3), "pro");
  assert.equal(tierKeyForCycle(4), "ascend");
  assert.equal(tierKeyForCycle(0), "easy");
  assert.equal(tierKeyForCycle("nope"), "easy");
  assert.equal(tierKeyForCycle(100), "ascend");

  assert.equal(tierLabelForCycle(1), "EASY");
  assert.equal(tierLabelForCycle(2), "MEDIUM");
  assert.equal(tierLabelForCycle(3), "PRO+");
  assert.equal(tierLabelForCycle(4), "ASCEND 4");
  assert.equal(tierLabelForCycle(17), "ASCEND 17");
  assert.equal(tierLabelForCycle(99), "ASCEND 99");
  assert.equal(tierLabelForCycle(200), "ASCEND 99");

  assert.equal(normalizeTierKey(1), "easy");
  assert.equal(normalizeTierKey(4), "ascend");
  assert.equal(normalizeTierKey("PRO+"), "pro");
  assert.equal(normalizeTierKey("Medium"), "medium");
  assert.equal(normalizeTierKey("3"), "pro");
  assert.equal(normalizeTierKey({ key: "medium" }), "medium");
  assert.equal(normalizeTierKey("bogus"), null);
  assert.equal(tierForKey("pro").name, "PRO+");
  assert.equal(tierForKey("bogus"), null);

  assert.equal(standardTierCycle("easy"), 1);
  assert.equal(standardTierCycle("medium"), 2);
  assert.equal(standardTierCycle("pro"), 3);
  assert.equal(standardTierCycle("ascend"), 4);
  assert.equal(standardTierCycle("bogus"), null);
});

test("emptyProgress and normalizeProgress produce canonical frozen JSON-safe shapes", () => {
  const empty = emptyProgress();
  assert.deepEqual(empty, { cleared: [], highestAscend: 0, bestByTier: {} });
  assert.equal(Object.isFrozen(empty), true);
  assert.equal(Object.isFrozen(empty.cleared), true);
  assert.equal(Object.isFrozen(empty.bestByTier), true);

  assert.deepEqual(normalizeProgress(null), empty);
  assert.deepEqual(normalizeProgress([]), empty);
  assert.deepEqual(normalizeProgress("bad"), empty);

  // Tier ids/names normalize to lowercase keys and fill lower prerequisites.
  assert.deepEqual(normalizeProgress({ cleared: [1] }).cleared, ["easy"]);
  assert.deepEqual(normalizeProgress({ cleared: ["medium"] }).cleared, ["easy", "medium"]);
  assert.deepEqual(normalizeProgress({ cleared: ["PRO+"] }).cleared, ["easy", "medium", "pro"]);
  assert.deepEqual(normalizeProgress({ cleared: [3, "bogus", "pro+"] }).cleared, [
    "easy",
    "medium",
    "pro",
  ]);

  // Redundant/unknown fields and prototype keys are stripped.
  const clean = normalizeProgress({
    cleared: ["easy"],
    unlocked: ["easy", "medium"],
    highestAscend: 2, // invalid (< 4) -> 0
    junk: true,
    bestByTier: {
      easy: { score: 12.9, time: 45.5, extra: "drop" },
      medium: { score: -5, time: "bad" },
      nope: { score: 99 },
      __proto__: { polluted: true },
    },
  });
  assert.deepEqual(Object.keys(clean).sort(), ["bestByTier", "cleared", "highestAscend"]);
  assert.equal(clean.highestAscend, 0);
  assert.deepEqual(clean.cleared, ["easy"]);
  assert.deepEqual(clean.bestByTier.easy, { score: 12, time: 45.5 });
  assert.deepEqual(clean.bestByTier.medium, { score: 0, time: null });
  assert.equal(Object.hasOwn(clean.bestByTier, "nope"), false);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.isFrozen(clean), true);
  assert.equal(Object.isFrozen(clean.cleared), true);
  assert.equal(Object.isFrozen(clean.bestByTier), true);
  assert.equal(Object.isFrozen(clean.bestByTier.easy), true);
  assert.deepEqual(JSON.parse(JSON.stringify(clean)), clean);

  // highestAscend implies all standard tiers cleared and clamps to 1..99.
  const ascended = normalizeProgress({ cleared: ["easy"], highestAscend: 5 });
  assert.deepEqual(ascended.cleared, ["easy", "medium", "pro"]);
  assert.equal(ascended.highestAscend, 5);
  assert.equal(normalizeProgress({ highestAscend: 1000 }).highestAscend, MAX_CYCLE);
});

test("unlock rules, ascendStartCycle, recordTierClear and recordTierBest are immutable", () => {
  let progress = emptyProgress();
  assert.equal(isTierUnlocked("easy", progress), true);
  assert.equal(isTierUnlocked("medium", progress), false);
  assert.equal(isTierUnlocked("pro", progress), false);
  assert.equal(isTierUnlocked("ascend", progress), false);
  assert.equal(isTierUnlocked("bogus", progress), false);
  assert.deepEqual(unlockedTierKeys(progress), ["easy"]);
  assert.equal(ascendStartCycle(progress), 4);

  const afterEasy = recordTierClear(progress, 1);
  assert.notEqual(afterEasy, progress);
  assert.deepEqual(progress.cleared, [], "input progress is not mutated");
  assert.deepEqual(afterEasy.cleared, ["easy"]);
  assert.equal(isTierUnlocked("medium", afterEasy), true);
  assert.equal(isTierUnlocked("pro", afterEasy), false);
  assert.deepEqual(unlockedTierKeys(afterEasy), ["easy", "medium"]);

  const afterMedium = recordTierClear(afterEasy, 2);
  assert.deepEqual(afterMedium.cleared, ["easy", "medium"]);
  assert.equal(isTierUnlocked("pro", afterMedium), true);
  assert.equal(isTierUnlocked("ascend", afterMedium), false);
  assert.deepEqual(unlockedTierKeys(afterMedium), ["easy", "medium", "pro"]);

  const afterPro = recordTierClear(afterMedium, 3);
  assert.deepEqual(afterPro.cleared, ["easy", "medium", "pro"]);
  assert.equal(isTierUnlocked("ascend", afterPro), true);
  assert.deepEqual(unlockedTierKeys(afterPro), ["easy", "medium", "pro", "ascend"]);
  assert.equal(afterPro.highestAscend, 0);

  const afterAscend4 = recordTierClear(afterPro, 4);
  assert.equal(afterAscend4.highestAscend, 4);
  assert.equal(ascendStartCycle(afterAscend4), 5);
  assert.deepEqual(afterAscend4.cleared, ["easy", "medium", "pro"]);

  const afterAscend9 = recordTierClear(afterAscend4, 9);
  assert.equal(afterAscend9.highestAscend, 9);
  assert.equal(ascendStartCycle(afterAscend9), 10);
  // Clearing an easier Ascend cycle never regresses the best.
  assert.equal(recordTierClear(afterAscend9, 5).highestAscend, 9);
  assert.equal(recordTierClear(emptyProgress(), 7).highestAscend, 7);
  assert.deepEqual(recordTierClear(emptyProgress(), 7).cleared, ["easy", "medium", "pro"]);
  assert.equal(ascendStartCycle({ highestAscend: 99 }), 99);
  assert.equal(recordTierClear(afterAscend9, 200).highestAscend, 99);

  // recordTierBest keeps the max score and the time of that best-score run.
  let best = recordTierBest(emptyProgress(), "easy", { score: 100, time: 30 });
  assert.deepEqual(best.bestByTier.easy, { score: 100, time: 30 });
  best = recordTierBest(best, "easy", { score: 50, time: 10 });
  assert.deepEqual(best.bestByTier.easy, { score: 100, time: 30 });
  best = recordTierBest(best, "easy", { score: 150, time: null });
  assert.deepEqual(best.bestByTier.easy, { score: 150, time: null });
  best = recordTierBest(best, "easy", { score: 150, time: 12.5 });
  assert.deepEqual(best.bestByTier.easy, { score: 150, time: 12.5 });
  best = recordTierBest(best, "ascend", { score: 400, time: 20 });
  assert.deepEqual(best.bestByTier.ascend, { score: 400, time: 20 });
  best = recordTierBest(best, "bogus", { score: 999, time: 1 });
  assert.equal(Object.hasOwn(best.bestByTier, "bogus"), false);
  assert.equal(Object.isFrozen(best.bestByTier.ascend), true);
});

test("storage persists progress map, filters ids, and migrates legacy campaign checkpoints", () => {
  globalThis.localStorage = makeLocalStorage();
  const { STORAGE_KEYS, loadProgress, saveProgress, updateProgress, loadAllProgress } = storage;

  // Invalid ids are ignored; valid saves/loads round-trip normalized data.
  assert.equal(saveProgress("ldl-999", { cleared: ["easy"] }), false);
  assert.equal(saveProgress("ldl-001", { cleared: ["medium"], bestByTier: { medium: { score: 10, time: 4 } } }), true);
  const loaded = loadProgress("ldl-001");
  assert.deepEqual(loaded.cleared, ["easy", "medium"]);
  assert.deepEqual(loaded.bestByTier.medium, { score: 10, time: 4 });
  assert.deepEqual(loadProgress("ldl-999"), emptyProgress());

  const updated = updateProgress("ldl-001", (progress) => recordTierClear(progress, 3));
  assert.deepEqual(updated.cleared, ["easy", "medium", "pro"]);
  assert.deepEqual(loadProgress("ldl-001").cleared, ["easy", "medium", "pro"]);

  const all = loadAllProgress();
  assert.deepEqual(Object.keys(all).sort(), [...ARCADE_GAME_IDS].sort());
  assert.equal(all["ldl-001"].cleared.length, 3);

  // Legacy campaign checkpoints migrate when progress is missing.
  globalThis.localStorage = makeLocalStorage({
    [STORAGE_KEYS.campaign]: JSON.stringify({
      "ldl-001": { v: 1, cycle: 2, level: 1, world: 1, stage: 1 },
      "ldl-002": { v: 1, cycle: 3, level: 1, world: 1, stage: 1 },
      "ldl-003": { v: 1, cycle: 4, level: 1, world: 1, stage: 1 },
      "ldl-004": { v: 1, cycle: 6, level: 1, world: 1, stage: 1 },
      "ldl-005": { v: 1, cycle: 1, level: 3, world: 1, stage: 3 },
    }),
  });
  const m1 = loadProgress("ldl-001");
  assert.deepEqual(m1.cleared, ["easy"]);
  assert.equal(m1.highestAscend, 0);
  const m2 = loadProgress("ldl-002");
  assert.deepEqual(m2.cleared, ["easy", "medium"]);
  const m3 = loadProgress("ldl-003");
  assert.deepEqual(m3.cleared, ["easy", "medium", "pro"]);
  assert.equal(m3.highestAscend, 0);
  const m4 = loadProgress("ldl-004");
  assert.deepEqual(m4.cleared, ["easy", "medium", "pro"]);
  assert.equal(m4.highestAscend, 5);
  assert.deepEqual(loadProgress("ldl-005").cleared, []);
  // Migration preserves the campaign map and writes the progress map.
  assert.ok(globalThis.localStorage.getItem(STORAGE_KEYS.campaign));
  const storedProgress = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEYS.progress) || "{}");
  assert.deepEqual(storedProgress["ldl-001"].cleared, ["easy"]);
  // Existing progress is not overwritten by a later checkpoint migration.
  saveProgress("ldl-002", { cleared: ["easy"], highestAscend: 0 });
  globalThis.localStorage.setItem(
    STORAGE_KEYS.campaign,
    JSON.stringify({ "ldl-002": { v: 1, cycle: 6 } }),
  );
  assert.deepEqual(loadProgress("ldl-002").cleared, ["easy"]);

  // Unknown ids and malformed entries are filtered out of the stored map.
  globalThis.localStorage.setItem(STORAGE_KEYS.campaign, "{}");
  globalThis.localStorage.setItem(
    STORAGE_KEYS.progress,
    JSON.stringify({
      "ldl-001": { cleared: [1], highestAscend: 0, stub: true },
      "ldl-nope": { cleared: [1] },
      "ldl-003": "not-an-object",
    }),
  );
  const filtered = loadAllProgress();
  assert.deepEqual(filtered["ldl-001"].cleared, ["easy"]);
  assert.equal(Object.hasOwn(filtered, "ldl-nope"), false);
  assert.deepEqual(filtered["ldl-003"].cleared, []);

  // Direct checkpoint inference shape.
  const { inferProgressFromCheckpoint } = storage;
  assert.equal(inferProgressFromCheckpoint(null), null);
  assert.equal(inferProgressFromCheckpoint({ v: 1 }), null);
  assert.equal(inferProgressFromCheckpoint({ cycle: 1 }), null);
  assert.deepEqual(inferProgressFromCheckpoint({ cycle: 2 }).cleared, ["easy"]);
  assert.deepEqual(inferProgressFromCheckpoint({ cycle: 3 }).cleared, ["easy", "medium"]);
  assert.deepEqual(inferProgressFromCheckpoint({ cycle: 5 }).cleared, ["easy", "medium", "pro"]);
  assert.equal(inferProgressFromCheckpoint({ cycle: 5 }).highestAscend, 4);
});

test("player name sanitizes to 1..16 uppercase alphanumerics and persists", () => {
  globalThis.localStorage = makeLocalStorage();
  const { STORAGE_KEYS, sanitizePlayerName, loadPlayerName, savePlayerName } = storage;

  assert.equal(sanitizePlayerName(""), "PLAYER");
  assert.equal(sanitizePlayerName(null), "PLAYER");
  assert.equal(sanitizePlayerName("  !!!  "), "PLAYER");
  assert.equal(sanitizePlayerName("zoe_99"), "ZOE99");
  assert.equal(sanitizePlayerName("a b-c.d!"), "ABCD");
  assert.equal(sanitizePlayerName("abcdefghijklmnopqrstuvwxyz123"), "ABCDEFGHIJKLMNOP");
  assert.equal(sanitizePlayerName("abcdefghijklmnopqrstuvwxyz123").length, 16);

  assert.equal(loadPlayerName(), "PLAYER");
  assert.equal(savePlayerName("neo_42"), "NEO42");
  assert.equal(loadPlayerName(), "NEO42");
  assert.equal(JSON.parse(globalThis.localStorage.getItem(STORAGE_KEYS.playerName)), "NEO42");
});

test("legacy storage APIs remain compatible alongside progress/playerName", () => {
  globalThis.localStorage = makeLocalStorage();
  const {
    saveFavorites,
    loadFavorites,
    saveRecent,
    loadRecent,
    saveBestScores,
    loadBestScores,
    saveCampaignCheckpoint,
    loadCampaignCheckpoint,
    clearCampaignCheckpoint,
  } = storage;

  assert.equal(saveFavorites(["ldl-001", "bad", "ldl-001", "ldl-002"]), true);
  assert.deepEqual(loadFavorites(), ["ldl-001", "ldl-002"]);
  assert.equal(saveRecent(["ldl-003", "bad"]), true);
  assert.deepEqual(loadRecent(), ["ldl-003"]);
  assert.equal(saveBestScores({ "ldl-001": 123.9, bad: 55, "ldl-002": -1 }), true);
  assert.deepEqual(loadBestScores(), { "ldl-001": 123 });
  assert.equal(saveCampaignCheckpoint("ldl-001", { v: 1, level: 2, cycle: 1 }), true);
  assert.deepEqual(loadCampaignCheckpoint("ldl-001"), { v: 1, level: 2, cycle: 1 });
  assert.equal(clearCampaignCheckpoint("ldl-001"), true);
  assert.equal(loadCampaignCheckpoint("ldl-001"), null);
});
