// LDL-006 Marsh Crossing
// Marsh Crossing - Pip's journey across four marsh worlds in twelve stages.
// Controls: D-pad hops one grid cell. B Ripple parries hazards. A Echo (World 3
// mastery verb) pauses hazard timers briefly and chips rival/boss resolve.
//
// World 1 (Sunmarsh) - existing three stretches preserved as 1-1/1-2/1-3:
//   1-1 Lily Run        - classic drifting leaves and logs, 2 crossings.
//   1-2 Driftwood Bend  - faster currents, turtles, surge lanes and herons, 3 crossings.
//   1-3 Moonlit Marsh   - night palette, fast logs, thorned driftwood, pikes and herons, 3 crossings.
// World 2 (Thundermarsh) - storm chapter:
//   2-1 Tidebreak Landing - storm tide, surge lanes, safe beat teaching B Ripple.
//   2-2 Blackwing Toll    - rival Old Blackwing (heron mini-boss), bolts + crossing duel.
//   2-3 Stormcrown Deep   - boss Tidewarden Mireclaw, lightning storm, escape + Storm Lotus reward.
// World 3 (Glasswater) - mirror-water chapter:
//   3-1 Glasswater Gate   - shimmering glass rafts, safe beat teaching A Echo.
//   3-2 Glasswing Gorge   - rival Glasswing Sable, glass rain and shard lanes.
//   3-3 Prismere Spire    - two-phase boss Prismarch Lumen, Prism Lotus reward.
// World 4 (Duskstar Fen) - twilight finale:
//   4-1 Starlit Causeway  - all-hazard gauntlet under starfall.
//   4-2 Blackwing Eclipse - rematch rival Eclipse Blackwing under aurora.
//   4-3 Duskstar Nexus    - three-phase final boss Duskmaw Nyxara, epilogue,
//                           Duskstar Lotus reward and next-cycle handoff.
//
// Bonuses: lotus (score + multiplier), firefly (timed shield), feather (time),
// egg (extra life). Hazards: heron/rival swoops, pike strikes, surge currents,
// thorned logs and storm bolts. B = Ripple scares nearby hazards and parries them
// for bonus score; every stage remains clearable with D-pad alone.
// Cycles scale enemy/rival/boss resolve, hazard pressure, bonuses and score.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text, drawPixelArt } from "../engine/draw.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  TIER_KEYS,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  ascendStartCycle,
  standardTierCycle,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;
const X = BUTTON_BITS.X;
const Y = BUTTON_BITS.Y;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;

const LEVELS_TOTAL = 12;
const CHECKPOINT_VERSION = 1;
const STAGE_SEED_MIX = 0x9e3779b9;

const HUD_H = 22;
const ROW_H = 24;
const FAR_Y = HUD_H; // row 0 top
const WATER_Y = HUD_H + ROW_H; // row 1 top = 46
const WATER_ROWS = 7;
const BANK_Y = WATER_Y + WATER_ROWS * ROW_H; // row 8 top = 214
const BOTTOM_ROW = 8; // bank row index
const COL_STEP = 16;
const PLAYER_MIN_X = 9;
const PLAYER_MAX_X = W - 9;
const PLATFORM_MARGIN = 12;
const STAND_TOLERANCE = 5;

const START_LIVES = 3;
const MAX_LIVES = 5;
const HOP_COOLDOWN = 0.13;
const HOP_BUFFER = 0.12;
const SHIELD_DURATION = 14;
const MULT_DURATION = 10;
const FEATHER_TIME = 8;
const MAX_TIME = 99;
const RIPPLE_COOLDOWN = 1.15;
const RIPPLE_PULSE_DURATION = 0.55;
const ECHO_COOLDOWN = 3.6;
const ECHO_PULSE_DURATION = 0.7;
const ECHO_FREEZE_DURATION = 2.2;

// Dramatic beat timings (seconds).
const HIT_STOP_DURATION = 0.2;
const LIFE_LOSS_BEAT_DURATION = 1.0;
const FINAL_DEFEAT_BEAT_DURATION = 1.7;
const RESPAWN_INVULN = 1.2;
const CLEAR_PRE_DELAY = 0.28;
const CLEAR_BANNER_DURATION = 2.6;
const WORLD_CLEAR_BANNER_DURATION = 2.8;
const CLEAR_SKIP_DELAY = 0.4;
const COMPLETE_BEAT_DURATION = 3.6;
const COMPLETE_SKIP_DELAY = 0.8;

function stageSeed(runSeed, lvl) {
  let s = Number(runSeed);
  if (!Number.isFinite(s)) s = 1;
  let h = (Math.floor(s) >>> 0) ^ Math.imul(lvl | 0, STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

function mixedStageSeed(runSeed, lvl, cycle) {
  return mixCycleSeed(stageSeed(runSeed, lvl), cycle);
}

function parseCheckpointCycle(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 99) {
    return 1;
  }
  return normalizeCycle(value, 1);
}

function sanitizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== CHECKPOINT_VERSION) return null;
  const lvl = cp.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > LEVELS_TOTAL) return null;
  const seedNum = Number(cp.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(cp.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const livesNum = Number(cp.lives);
  if (!Number.isFinite(livesNum) || livesNum < 1) return null;
  const elapsedNum = Number(cp.elapsed);
  const cfg = LEVELS[lvl - 1];
  if (cp.world !== undefined && cp.world !== cfg.world) return null;
  if (cp.stage !== undefined && cp.stage !== cfg.stage) return null;
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    cycle: parseCheckpointCycle(cp.cycle),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(MAX_LIVES, Math.floor(livesNum))),
    elapsed: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 100) / 100) : 0,
  };
}

// ---------------------------------------------------------------------------
// Palettes & level definitions

const PICKUP_COLORS = {
  lotusPetal: "#ff8fb3",
  lotusLight: "#ffd1e0",
  lotusCenter: "#ffe27a",
  firefly: "#fff38a",
  fireflyGlow: "#c8ff7a",
  feather: "#d7f4ff",
  featherBlue: "#9ad7ff",
  featherShaft: "#ffffff",
  egg: "#ffe27a",
  eggLight: "#fff7c2",
  eggSpeck: "#b07a3a",
};

const DAY_PALETTE = {
  hudBg: "#112820",
  hudLine: "#28533f",
  hudAccent: "#a8e6a0",
  hudText: "#f4f1d0",
  hudWarn: "#ff8a6b",
  hudDim: "#7fae91",
  bankBase: "#2c6e3f",
  bankTop: "#3f8f4f",
  bankShade: "#1d4c2c",
  bankLight: "#8fbd6a",
  bankMark: "#c8d88a",
  waterA: "#12566a",
  waterB: "#0f4c60",
  waterHazard: "#143a55",
  waterDeep: "#0d3a4d",
  streak: "#2d8aa0",
  surgeStreak: "#8fd8ef",
  farBase: "#2c6e3f",
  farTop: "#3f8f4f",
  farEdge: "#b6cf7a",
  farDetail: "#215a33",
  farLight: "#4fa35f",
  leafDark: "#1f5b39",
  leafMid: "#2e7d4b",
  leafLight: "#3a9259",
  leafHighlight: "#69c97f",
  leafVein: "#8fe59c",
  logDark: "#4a2c1c",
  logMid: "#7a4a2b",
  logLight: "#96603a",
  logHighlight: "#c58a55",
  logEnd: "#d7a66a",
  logBark: "#5e361f",
  turtleShell: "#3c7a5c",
  turtleDark: "#22513c",
  turtleLight: "#6ab58a",
  turtleSkin: "#7a9a52",
  heronShadow: "#0a1c26",
  heronBody: "#7f9aa6",
  heronWing: "#4c6a78",
  heronBeak: "#ffd166",
  pikeBody: "#3a7d70",
  pikeLight: "#9fe0c8",
  pikeFin: "#c45a4a",
  pikeEye: "#ffe27a",
  thorn: "#d65a3a",
  thornLight: "#ff9b6b",
  ambient: "#d7f0a0",
  heart: "#ff7a6b",
};

const DUSK_PALETTE = {
  hudBg: "#2a1f18",
  hudLine: "#5a4430",
  hudAccent: "#ffd27a",
  hudText: "#fff3d6",
  hudWarn: "#ff8a6b",
  hudDim: "#c0a67f",
  bankBase: "#6b6b2f",
  bankTop: "#8a8a3e",
  bankShade: "#4a4a1f",
  bankLight: "#d8c27a",
  bankMark: "#f0dfa0",
  waterA: "#1c4c4f",
  waterB: "#17434a",
  waterHazard: "#223a42",
  waterDeep: "#103238",
  streak: "#3f8a86",
  surgeStreak: "#ffd27a",
  farBase: "#5f5a2a",
  farTop: "#7f7638",
  farEdge: "#e0c27a",
  farDetail: "#3f3d1c",
  farLight: "#b8a85a",
  leafDark: "#4a4a22",
  leafMid: "#6b6b2f",
  leafLight: "#8a8a3e",
  leafHighlight: "#c8c26a",
  leafVein: "#e8e09a",
  logDark: "#3f2a1c",
  logMid: "#68452a",
  logLight: "#8a5c36",
  logHighlight: "#c08a55",
  logEnd: "#e0b076",
  logBark: "#4f3320",
  turtleShell: "#5a7040",
  turtleDark: "#344a28",
  turtleLight: "#9ab06a",
  turtleSkin: "#b09a5a",
  heronShadow: "#132326",
  heronBody: "#a08a70",
  heronWing: "#5e4c3a",
  heronBeak: "#ffcf66",
  pikeBody: "#4a7a5a",
  pikeLight: "#c8e6a8",
  pikeFin: "#c45a3a",
  pikeEye: "#ffe27a",
  thorn: "#e06a3a",
  thornLight: "#ffb07a",
  ambient: "#ffe6a8",
  heart: "#ff7a6b",
};

const NIGHT_PALETTE = {
  hudBg: "#0d0f24",
  hudLine: "#2a2a5a",
  hudAccent: "#9ad7ff",
  hudText: "#e8ecff",
  hudWarn: "#ff7a9a",
  hudDim: "#7a80b0",
  bankBase: "#25264a",
  bankTop: "#343665",
  bankShade: "#171832",
  bankLight: "#8d92c8",
  bankMark: "#b8bdf0",
  waterA: "#141b3d",
  waterB: "#101632",
  waterHazard: "#1d2452",
  waterDeep: "#0b1026",
  streak: "#3a4a8a",
  surgeStreak: "#9ad7ff",
  farBase: "#1f2140",
  farTop: "#2c2f5a",
  farEdge: "#8d92c8",
  farDetail: "#121428",
  farLight: "#5a5f99",
  leafDark: "#1e3f4f",
  leafMid: "#2c5c6e",
  leafLight: "#3f7c8f",
  leafHighlight: "#7fc8d8",
  leafVein: "#b8f0f8",
  logDark: "#2a2238",
  logMid: "#44365a",
  logLight: "#5c4a78",
  logHighlight: "#9a86c0",
  logEnd: "#c8b8e8",
  logBark: "#332a48",
  turtleShell: "#3a4a78",
  turtleDark: "#222e52",
  turtleLight: "#8a9ce0",
  turtleSkin: "#5a7a8a",
  heronShadow: "#060a18",
  heronBody: "#b0bce6",
  heronWing: "#6a76aa",
  heronBeak: "#ffe27a",
  pikeBody: "#3f8a9a",
  pikeLight: "#b0f0f0",
  pikeFin: "#c05a9a",
  pikeEye: "#fff38a",
  thorn: "#e06a9a",
  thornLight: "#ffb0d0",
  ambient: "#fff38a",
  heart: "#ff7a9a",
};

const STORM_DUSK_PALETTE = {
  hudBg: "#10202a",
  hudLine: "#33566a",
  hudAccent: "#ffd27a",
  hudText: "#f2f6f0",
  hudWarn: "#ff8a6b",
  hudDim: "#8aa8b4",
  bankBase: "#2b4a44",
  bankTop: "#3d655b",
  bankShade: "#1a3330",
  bankLight: "#a8cdb8",
  bankMark: "#e8d49a",
  waterA: "#164a5a",
  waterB: "#123e4f",
  waterHazard: "#1a3446",
  waterDeep: "#0c2a36",
  streak: "#3a8a98",
  surgeStreak: "#ffe9a8",
  farBase: "#2b4a44",
  farTop: "#3d655b",
  farEdge: "#d8c88a",
  farDetail: "#1c3532",
  farLight: "#6a9a84",
  leafDark: "#1f5548",
  leafMid: "#2f7864",
  leafLight: "#3f9480",
  leafHighlight: "#7fd4b4",
  leafVein: "#b8f0d8",
  logDark: "#3d2c24",
  logMid: "#664a38",
  logLight: "#82604a",
  logHighlight: "#c09068",
  logEnd: "#e0b888",
  logBark: "#4c3528",
  turtleShell: "#3a6a70",
  turtleDark: "#224650",
  turtleLight: "#7ab0b4",
  turtleSkin: "#8a9a68",
  heronShadow: "#0a1a22",
  heronBody: "#9aacb4",
  heronWing: "#5a6e7a",
  heronBeak: "#ffd27a",
  pikeBody: "#3f8a88",
  pikeLight: "#c0f0e0",
  pikeFin: "#d06a4a",
  pikeEye: "#ffe27a",
  thorn: "#e07a4a",
  thornLight: "#ffb888",
  ambient: "#ffe9a8",
  heart: "#ff8a7a",
};

const BLACKWING_PALETTE = {
  hudBg: "#0c1022",
  hudLine: "#2c3460",
  hudAccent: "#ffd66b",
  hudText: "#e8eeff",
  hudWarn: "#ff7a94",
  hudDim: "#7e88b8",
  bankBase: "#1d2444",
  bankTop: "#2b3560",
  bankShade: "#121730",
  bankLight: "#8a94cc",
  bankMark: "#c8b8f0",
  waterA: "#101b46",
  waterB: "#0d163a",
  waterHazard: "#1a224e",
  waterDeep: "#080f28",
  streak: "#34488e",
  surgeStreak: "#ffe27a",
  farBase: "#1d2444",
  farTop: "#2b3560",
  farEdge: "#a8b0e8",
  farDetail: "#10152c",
  farLight: "#5660a4",
  leafDark: "#1e3c58",
  leafMid: "#2a567c",
  leafLight: "#3a72a4",
  leafHighlight: "#7cc0e8",
  leafVein: "#b8e8ff",
  logDark: "#2a2238",
  logMid: "#46365e",
  logLight: "#5e4a80",
  logHighlight: "#9e86c8",
  logEnd: "#c8b0ec",
  logBark: "#362a48",
  turtleShell: "#384478",
  turtleDark: "#202a52",
  turtleLight: "#8496e0",
  turtleSkin: "#5a7a8a",
  heronShadow: "#050914",
  heronBody: "#b6c0ea",
  heronWing: "#58628e",
  heronBeak: "#ffe27a",
  pikeBody: "#3f7a9e",
  pikeLight: "#b8ecff",
  pikeFin: "#c05a9a",
  pikeEye: "#fff38a",
  thorn: "#d86a9a",
  thornLight: "#ffb4d4",
  ambient: "#fff38a",
  heart: "#ff7a94",
};

const STORMCROWN_PALETTE = {
  hudBg: "#130f2b",
  hudLine: "#3e3570",
  hudAccent: "#9ff0ff",
  hudText: "#f2f0ff",
  hudWarn: "#ff9a6b",
  hudDim: "#938ac4",
  bankBase: "#2a2352",
  bankTop: "#3d3474",
  bankShade: "#1a1538",
  bankLight: "#a8a0e8",
  bankMark: "#ffe27a",
  waterA: "#161c54",
  waterB: "#111646",
  waterHazard: "#22205e",
  waterDeep: "#0b0d2e",
  streak: "#4654b0",
  surgeStreak: "#9ff0ff",
  farBase: "#2a2352",
  farTop: "#3d3474",
  farEdge: "#d8ccff",
  farDetail: "#171238",
  farLight: "#6a5ec0",
  leafDark: "#23385e",
  leafMid: "#314e82",
  leafLight: "#4468a8",
  leafHighlight: "#8cc8f8",
  leafVein: "#d0f0ff",
  logDark: "#35264a",
  logMid: "#523c70",
  logLight: "#6c4e94",
  logHighlight: "#b68ee8",
  logEnd: "#e0c0ff",
  logBark: "#402c58",
  turtleShell: "#3e4888",
  turtleDark: "#242c5e",
  turtleLight: "#8c9cf0",
  turtleSkin: "#6a8a9a",
  heronShadow: "#060818",
  heronBody: "#c2c6f4",
  heronWing: "#6268a4",
  heronBeak: "#ffe27a",
  pikeBody: "#467eb4",
  pikeLight: "#c8f4ff",
  pikeFin: "#d068b8",
  pikeEye: "#fff38a",
  thorn: "#ff7ab0",
  thornLight: "#ffc0e0",
  ambient: "#ffe27a",
  heart: "#ff8aa0",
};

function paletteVariant(base, overrides) {
  return { ...base, ...overrides };
}

const GLASSWATER_PALETTE = paletteVariant(DAY_PALETTE, {
  hudBg: "#0c2a30",
  hudLine: "#2f6f78",
  hudAccent: "#b8f8ff",
  hudText: "#f0ffff",
  hudWarn: "#ff9a7a",
  hudDim: "#86b8c0",
  bankBase: "#2f6b6a",
  bankTop: "#4b9a94",
  bankShade: "#1c4648",
  bankLight: "#c8f4ee",
  bankMark: "#e8ffff",
  waterA: "#0e5a6a",
  waterB: "#0b4c5e",
  waterHazard: "#144e62",
  waterDeep: "#083a48",
  streak: "#5fd0e0",
  surgeStreak: "#d8ffff",
  farBase: "#356f70",
  farTop: "#519e98",
  farEdge: "#d8ffff",
  farDetail: "#1f4a4c",
  farLight: "#7ac8c0",
  leafDark: "#1e5c68",
  leafMid: "#2f8490",
  leafLight: "#49aeb8",
  leafHighlight: "#a8f0f4",
  leafVein: "#e0ffff",
  logDark: "#3a4a58",
  logMid: "#5a7284",
  logLight: "#7e9aac",
  logHighlight: "#c8e4f0",
  logEnd: "#e8f8ff",
  logBark: "#4a5e6c",
  turtleShell: "#3c7a84",
  turtleDark: "#224c58",
  turtleLight: "#8ac8d0",
  turtleSkin: "#7aa89a",
  heronShadow: "#06222a",
  heronBody: "#a8dce0",
  heronWing: "#5c98a0",
  heronBeak: "#ffe27a",
  pikeBody: "#3a8a94",
  pikeLight: "#c8f8ff",
  pikeFin: "#e07a9a",
  pikeEye: "#fff38a",
  thorn: "#e07a8a",
  thornLight: "#ffc0c8",
  ambient: "#e8ffff",
  heart: "#ff8a9a",
});

const GLASS_DUSK_PALETTE = paletteVariant(GLASSWATER_PALETTE, {
  hudBg: "#101a3a",
  hudLine: "#394a80",
  hudAccent: "#9fe8ff",
  hudText: "#f0f4ff",
  hudWarn: "#ff9a9a",
  hudDim: "#8898c8",
  bankBase: "#2a3a6a",
  bankTop: "#3e5490",
  bankShade: "#182448",
  bankLight: "#c0e0ff",
  bankMark: "#b8f8ff",
  waterA: "#142a5a",
  waterB: "#101f4a",
  waterHazard: "#1a2a60",
  waterDeep: "#0a1636",
  streak: "#4a7ad0",
  surgeStreak: "#c8f4ff",
  farBase: "#2c3a6c",
  farTop: "#445698",
  farEdge: "#d0e8ff",
  farDetail: "#18224a",
  farLight: "#6a88c8",
  leafDark: "#243e6c",
  leafMid: "#3560a0",
  leafLight: "#4f86cc",
  leafHighlight: "#a8d8ff",
  leafVein: "#e0f4ff",
  turtleShell: "#355a8a",
  turtleDark: "#1e365c",
  turtleLight: "#8ab4e8",
  turtleSkin: "#6a9ab0",
  heronBody: "#c0d0f0",
  heronWing: "#6070a8",
  pikeBody: "#3a7ab0",
  pikeLight: "#d0f0ff",
  pikeFin: "#e06aa0",
  thorn: "#ff7ab0",
  thornLight: "#ffc0dc",
  ambient: "#d8f0ff",
  heart: "#ff8ab0",
});

const PRISMERE_PALETTE = paletteVariant(GLASS_DUSK_PALETTE, {
  hudBg: "#24103a",
  hudLine: "#5a2f7a",
  hudAccent: "#ffd8ff",
  hudText: "#fff4ff",
  hudWarn: "#ff9a6b",
  hudDim: "#b898d0",
  bankBase: "#4a2a6a",
  bankTop: "#6a4090",
  bankShade: "#2c1848",
  bankLight: "#f0c8ff",
  bankMark: "#ffe27a",
  waterA: "#2a1a6a",
  waterB: "#22145a",
  waterHazard: "#3a1a70",
  waterDeep: "#160c3a",
  streak: "#8a5ad8",
  surgeStreak: "#ffd8ff",
  farBase: "#4a2a6a",
  farTop: "#6a4090",
  farEdge: "#ffd8ff",
  farDetail: "#2a1648",
  farLight: "#a06ad0",
  leafDark: "#3a2a6a",
  leafMid: "#5c3a9a",
  leafLight: "#8658cc",
  leafHighlight: "#ffd8ff",
  leafVein: "#fff4ff",
  logDark: "#3a2a50",
  logMid: "#5c447a",
  logLight: "#7e5ea4",
  logHighlight: "#d8b4ff",
  logEnd: "#ffe8ff",
  logBark: "#4a365e",
  turtleShell: "#4a4488",
  turtleDark: "#2a2458",
  turtleLight: "#b0a0f0",
  turtleSkin: "#9a7ab8",
  heronBody: "#f0c8ff",
  heronWing: "#8a5ac0",
  heronBeak: "#ffe27a",
  pikeBody: "#6a4ab0",
  pikeLight: "#ffd8ff",
  pikeFin: "#ff7ab0",
  pikeEye: "#fff38a",
  thorn: "#ff7ab0",
  thornLight: "#ffc8e8",
  ambient: "#ffe8ff",
  heart: "#ff8ac0",
});

const DUSKSTAR_PALETTE = paletteVariant(NIGHT_PALETTE, {
  hudBg: "#0c1026",
  hudLine: "#2a3466",
  hudAccent: "#a8ffd8",
  hudText: "#f0f4ff",
  hudWarn: "#ff8aae",
  hudDim: "#8890c0",
  bankBase: "#1e2a4e",
  bankTop: "#2e4068",
  bankShade: "#121a36",
  bankLight: "#b8e8e0",
  bankMark: "#ffe6a8",
  waterA: "#101a48",
  waterB: "#0c143c",
  waterHazard: "#182056",
  waterDeep: "#080e2a",
  streak: "#3e5aa8",
  surgeStreak: "#a8ffe0",
  farBase: "#1e2a4e",
  farTop: "#2e4068",
  farEdge: "#b8f0e8",
  farDetail: "#10182e",
  farLight: "#5a78b4",
  leafDark: "#1e4a56",
  leafMid: "#2c6a7c",
  leafLight: "#3e8ea4",
  leafHighlight: "#9ff0e0",
  leafVein: "#d0fff4",
  logDark: "#2a2840",
  logMid: "#443e5e",
  logLight: "#5e5680",
  logHighlight: "#a89cc8",
  logEnd: "#d8d0f0",
  logBark: "#362e4c",
  turtleShell: "#3a4a80",
  turtleDark: "#222c58",
  turtleLight: "#8a9ce8",
  turtleSkin: "#6a8a9a",
  heronBody: "#b8c8f4",
  heronWing: "#6070b0",
  heronBeak: "#ffe27a",
  pikeBody: "#3f7aa4",
  pikeLight: "#b8f0ff",
  pikeFin: "#c05ab0",
  pikeEye: "#fff38a",
  thorn: "#e06aa8",
  thornLight: "#ffb0d4",
  ambient: "#c8fff0",
  heart: "#ff8aa8",
});

const GAUNTLET_PALETTE = paletteVariant(DUSKSTAR_PALETTE, {
  hudBg: "#1a0e24",
  hudLine: "#4a2a4e",
  hudAccent: "#ffd08a",
  hudText: "#fff0e8",
  hudWarn: "#ff6b8a",
  hudDim: "#b08aa0",
  bankBase: "#3a2244",
  bankTop: "#55325e",
  bankShade: "#24142c",
  bankLight: "#e8b8c8",
  bankMark: "#ffd08a",
  waterA: "#24163a",
  waterB: "#1c1030",
  waterHazard: "#2e1a44",
  waterDeep: "#120a20",
  streak: "#6a3a8a",
  surgeStreak: "#ffd08a",
  farBase: "#3a2244",
  farTop: "#55325e",
  farEdge: "#ffd0b0",
  farDetail: "#22122e",
  farLight: "#8a5a9a",
  leafDark: "#3a2a50",
  leafMid: "#5c3e78",
  leafLight: "#7e58a0",
  leafHighlight: "#ffc0d8",
  leafVein: "#ffe8f0",
  logDark: "#3a2030",
  logMid: "#5e3448",
  logLight: "#7e4860",
  logHighlight: "#d090a8",
  logEnd: "#ffe0e8",
  logBark: "#4a2838",
  turtleShell: "#5a3a70",
  turtleDark: "#342048",
  turtleLight: "#c090d8",
  turtleSkin: "#a07a98",
  heronBody: "#e0b8c8",
  heronWing: "#7a4a70",
  heronBeak: "#ffd08a",
  pikeBody: "#7a4a90",
  pikeLight: "#ffe0e8",
  pikeFin: "#ff6b8a",
  pikeEye: "#ffe27a",
  thorn: "#ff6b8a",
  thornLight: "#ffb0c0",
  ambient: "#ffe0c0",
  heart: "#ff7a98",
});

const NEXUS_PALETTE = paletteVariant(DUSKSTAR_PALETTE, {
  hudBg: "#0a0c1c",
  hudLine: "#2c3a68",
  hudAccent: "#ffe9a8",
  hudText: "#f4f8ff",
  hudWarn: "#ff8a9a",
  hudDim: "#8a9ac8",
  bankBase: "#1a2040",
  bankTop: "#2c3860",
  bankShade: "#0e1228",
  bankLight: "#c8d8ff",
  bankMark: "#ffe9a8",
  waterA: "#0c1436",
  waterB: "#09102c",
  waterHazard: "#141c48",
  waterDeep: "#05081c",
  streak: "#4058b0",
  surgeStreak: "#9ff0ff",
  farBase: "#1a2040",
  farTop: "#2c3860",
  farEdge: "#ffe9a8",
  farDetail: "#0c1028",
  farLight: "#5668b0",
  leafDark: "#1a3458",
  leafMid: "#2a4e80",
  leafLight: "#3e6ca8",
  leafHighlight: "#9fd8ff",
  leafVein: "#d8f8ff",
  logDark: "#2a2440",
  logMid: "#443860",
  logLight: "#5e4e84",
  logHighlight: "#b0a0e0",
  logEnd: "#e4d8ff",
  logBark: "#362e50",
  turtleShell: "#344078",
  turtleDark: "#1e2854",
  turtleLight: "#8a9ce8",
  turtleSkin: "#6a8098",
  heronBody: "#c8d0f4",
  heronWing: "#5a64a8",
  heronBeak: "#ffe9a8",
  pikeBody: "#3a6ca8",
  pikeLight: "#c8f4ff",
  pikeFin: "#c05aa8",
  pikeEye: "#fff38a",
  thorn: "#ff7aa8",
  thornLight: "#ffc0d8",
  ambient: "#fff0c0",
  heart: "#ff8a9a",
});

// Lane order is top (row 1, next to far bank) to bottom (row 7, next to start bank).
const LEVELS = [
  {
    id: "lily-run",
    name: "Lily Run",
    world: 1,
    stage: 1,
    worldName: "Sunmarsh",
    stageName: "Lily Run",
    tagline: "Sunmarsh shallows - gentle leaves and logs",
    timeLimit: 60,
    quota: 2,
    palette: DAY_PALETTE,
    lanes: [
      { dir: 1, speed: 20, count: 4, wMin: 44, wMax: 54, type: "leaf" },
      { dir: -1, speed: 24, count: 4, wMin: 46, wMax: 56, type: "log" },
      { dir: 1, speed: 30, count: 5, wMin: 34, wMax: 42, type: "leaf" },
      { dir: -1, speed: 18, count: 4, wMin: 48, wMax: 58, type: "log" },
      { dir: 1, speed: 26, count: 4, wMin: 46, wMax: 56, type: "log" },
      { dir: -1, speed: 34, count: 5, wMin: 34, wMax: 42, type: "leaf" },
      { dir: 1, speed: 22, count: 4, wMin: 46, wMax: 56, type: "log" },
    ],
    pickups: [
      { type: "lotus", lane: 5 },
      { type: "firefly", lane: 4 },
      { type: "feather", lane: 2 },
      { type: "egg", lane: 1 },
    ],
  },
  {
    id: "driftwood-bend",
    name: "Driftwood Bend",
    world: 1,
    stage: 2,
    worldName: "Sunmarsh",
    stageName: "Driftwood Bend",
    tagline: "Turtles, logs and heron shadows",
    timeLimit: 75,
    quota: 3,
    palette: DUSK_PALETTE,
    lanes: [
      { dir: -1, speed: 26, count: 4, wMin: 38, wMax: 46, type: "turtle" },
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 46,
        wMax: 56,
        type: "log",
        hazard: "surge",
        period: 7.4,
        warnDuration: 0.8,
        surgeDuration: 1.8,
        surgeMult: 1.65,
      },
      {
        dir: -1,
        speed: 30,
        count: 4,
        wMin: 36,
        wMax: 44,
        type: "turtle",
        hazard: "heron",
        period: 6.8,
        warnDuration: 0.95,
        strikeDuration: 0.55,
      },
      { dir: 1, speed: 48, count: 5, wMin: 34, wMax: 42, type: "log" },
      {
        dir: -1,
        speed: 28,
        count: 5,
        wMin: 36,
        wMax: 44,
        type: "leaf",
        hazard: "heron",
        period: 7.4,
        warnDuration: 0.95,
        strikeDuration: 0.55,
      },
      {
        dir: 1,
        speed: 42,
        count: 4,
        wMin: 44,
        wMax: 54,
        type: "log",
        hazard: "surge",
        period: 8.0,
        warnDuration: 0.8,
        surgeDuration: 1.8,
        surgeMult: 1.65,
      },
      { dir: -1, speed: 28, count: 4, wMin: 38, wMax: 46, type: "turtle" },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 3 },
      { type: "feather", lane: 2 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "moonlit-marsh",
    name: "Moonlit Marsh",
    world: 1,
    stage: 3,
    worldName: "Sunmarsh",
    stageName: "Moonlit Marsh",
    tagline: "Night currents, pikes and herons",
    timeLimit: 90,
    quota: 3,
    palette: NIGHT_PALETTE,
    lanes: [
      {
        dir: 1,
        speed: 36,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "log",
        thorns: 1,
        hazard: "heron",
        period: 6.5,
        warnDuration: 0.85,
        strikeDuration: 0.5,
      },
      {
        dir: -1,
        speed: 32,
        count: 4,
        wMin: 36,
        wMax: 44,
        type: "turtle",
        hazard: "pike",
        period: 6.0,
        warnDuration: 0.8,
        strikeDuration: 0.36,
      },
      {
        dir: 1,
        speed: 58,
        count: 5,
        wMin: 34,
        wMax: 42,
        type: "log",
        hazard: "surge",
        period: 7.0,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 44,
        count: 5,
        wMin: 32,
        wMax: 40,
        type: "leaf",
        hazard: "pike",
        period: 6.4,
        warnDuration: 0.8,
        strikeDuration: 0.36,
      },
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "log",
        thorns: 1,
        hazard: "heron",
        period: 6.8,
        warnDuration: 0.85,
        strikeDuration: 0.5,
      },
      {
        dir: -1,
        speed: 54,
        count: 5,
        wMin: 32,
        wMax: 40,
        type: "log",
        hazard: "surge",
        period: 7.2,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      { dir: 1, speed: 40, count: 4, wMin: 36, wMax: 44, type: "turtle" },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 3 },
      { type: "firefly", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "tidebreak-landing",
    name: "Tidebreak Landing",
    world: 2,
    stage: 1,
    worldName: "Thundermarsh",
    stageName: "Tidebreak Landing",
    tagline: "Storm tide shallows - B Ripple taught safely",
    timeLimit: 80,
    quota: 3,
    palette: STORM_DUSK_PALETTE,
    weather: "storm",
    lanes: [
      {
        dir: 1,
        speed: 34,
        count: 4,
        wMin: 44,
        wMax: 54,
        type: "leaf",
        hazard: "surge",
        period: 7.8,
        warnDuration: 0.85,
        surgeDuration: 1.7,
        surgeMult: 1.6,
      },
      {
        dir: -1,
        speed: 30,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "turtle",
        hazard: "heron",
        period: 7.2,
        warnDuration: 1.0,
        strikeDuration: 0.5,
      },
      { dir: 1, speed: 42, count: 5, wMin: 36, wMax: 46, type: "log" },
      {
        dir: -1,
        speed: 36,
        count: 5,
        wMin: 36,
        wMax: 46,
        type: "leaf",
        hazard: "pike",
        period: 6.8,
        warnDuration: 0.9,
        strikeDuration: 0.36,
      },
      { dir: 1, speed: 50, count: 5, wMin: 34, wMax: 44, type: "log" },
      {
        dir: -1,
        speed: 32,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "turtle",
        hazard: "heron",
        period: 7.6,
        warnDuration: 1.0,
        strikeDuration: 0.5,
      },
      {
        dir: 1,
        speed: 46,
        count: 4,
        wMin: 40,
        wMax: 52,
        type: "log",
        hazard: "surge",
        period: 8.0,
        warnDuration: 0.8,
        surgeDuration: 1.6,
        surgeMult: 1.65,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 3 },
      { type: "feather", lane: 2 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "blackwing-toll",
    name: "Blackwing Toll",
    world: 2,
    stage: 2,
    worldName: "Thundermarsh",
    stageName: "Blackwing Toll",
    tagline: "Rival Old Blackwing guards the stormgate",
    timeLimit: 90,
    quota: 3,
    palette: BLACKWING_PALETTE,
    weather: "storm",
    rivalName: "Old Blackwing",
    rivalQuota: 3,
    lanes: [
      {
        dir: -1,
        speed: 36,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "log",
        hazard: "heron",
        period: 6.8,
        warnDuration: 0.95,
        strikeDuration: 0.5,
      },
      {
        dir: 1,
        speed: 34,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "turtle",
        hazard: "surge",
        period: 7.4,
        warnDuration: 0.8,
        surgeDuration: 1.7,
        surgeMult: 1.7,
      },
      {
        dir: -1,
        speed: 42,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "leaf",
        hazard: "bolt",
        period: 7.0,
        warnDuration: 0.95,
        strikeDuration: 0.28,
      },
      {
        dir: 1,
        speed: 52,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "heron",
        period: 7.2,
        warnDuration: 0.9,
        strikeDuration: 0.5,
      },
      {
        dir: -1,
        speed: 38,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "turtle",
        hazard: "pike",
        period: 6.4,
        warnDuration: 0.85,
        strikeDuration: 0.36,
      },
      {
        dir: 1,
        speed: 48,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "log",
        hazard: "surge",
        period: 7.2,
        warnDuration: 0.8,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 40,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "heron",
        period: 7.6,
        warnDuration: 0.95,
        strikeDuration: 0.5,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "lotus", lane: 4 },
      { type: "lotus", lane: 3 },
      { type: "feather", lane: 2 },
      { type: "firefly", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "stormcrown-deep",
    name: "Stormcrown Deep",
    world: 2,
    stage: 3,
    worldName: "Thundermarsh",
    stageName: "Stormcrown Deep",
    tagline: "Boss Tidewarden Mireclaw whips the tempest",
    timeLimit: 95,
    quota: 3,
    palette: STORMCROWN_PALETTE,
    weather: "tempest",
    bossName: "Tidewarden Mireclaw",
    bossQuota: 3,
    bossReward: "Storm Lotus",
    lanes: [
      {
        dir: 1,
        speed: 40,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "log",
        hazard: "heron",
        period: 6.4,
        warnDuration: 0.9,
        strikeDuration: 0.5,
      },
      {
        dir: -1,
        speed: 34,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "turtle",
        hazard: "bolt",
        period: 6.6,
        warnDuration: 0.9,
        strikeDuration: 0.28,
      },
      {
        dir: 1,
        speed: 56,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "surge",
        period: 7.0,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 44,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "leaf",
        hazard: "pike",
        period: 6.0,
        warnDuration: 0.8,
        strikeDuration: 0.36,
      },
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "turtle",
        hazard: "bolt",
        period: 6.8,
        warnDuration: 0.9,
        strikeDuration: 0.28,
      },
      {
        dir: -1,
        speed: 52,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        hazard: "surge",
        period: 7.2,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: 1,
        speed: 42,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "heron",
        period: 6.6,
        warnDuration: 0.9,
        strikeDuration: 0.5,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 4 },
      { type: "lotus", lane: 5 },
      { type: "lotus", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "glasswater-gate",
    name: "Glasswater Gate",
    world: 3,
    stage: 1,
    worldName: "Glasswater",
    stageName: "Glasswater Gate",
    tagline: "Mirror shallows - safe beat teaching A Echo",
    timeLimit: 85,
    quota: 3,
    palette: GLASSWATER_PALETTE,
    weather: "shimmer",
    teachEcho: true,
    lanes: [
      { dir: 1, speed: 28, count: 4, wMin: 44, wMax: 54, type: "glass" },
      {
        dir: -1,
        speed: 24,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "leaf",
        hazard: "heron",
        period: 8.6,
        warnDuration: 1.1,
        strikeDuration: 0.45,
      },
      { dir: 1, speed: 34, count: 5, wMin: 38, wMax: 48, type: "log" },
      {
        dir: -1,
        speed: 30,
        count: 4,
        wMin: 42,
        wMax: 52,
        type: "turtle",
        hazard: "surge",
        period: 9.0,
        warnDuration: 0.9,
        surgeDuration: 1.5,
        surgeMult: 1.5,
      },
      { dir: 1, speed: 40, count: 5, wMin: 36, wMax: 46, type: "glass" },
      {
        dir: -1,
        speed: 28,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "turtle",
        hazard: "pike",
        period: 8.4,
        warnDuration: 1.0,
        strikeDuration: 0.32,
      },
      { dir: 1, speed: 34, count: 4, wMin: 40, wMax: 52, type: "leaf" },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 3 },
      { type: "feather", lane: 2 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "glasswing-gorge",
    name: "Glasswing Gorge",
    world: 3,
    stage: 2,
    worldName: "Glasswater",
    stageName: "Glasswing Gorge",
    tagline: "Rival Glasswing Sable rules the shard gorge",
    timeLimit: 95,
    quota: 3,
    palette: GLASS_DUSK_PALETTE,
    weather: "glassrain",
    rivalName: "Glasswing Sable",
    rivalQuota: 3,
    lanes: [
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "glass",
        hazard: "heron",
        period: 7.0,
        warnDuration: 0.95,
        strikeDuration: 0.48,
      },
      {
        dir: -1,
        speed: 34,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "turtle",
        hazard: "pike",
        period: 6.6,
        warnDuration: 0.85,
        strikeDuration: 0.34,
      },
      {
        dir: 1,
        speed: 50,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "surge",
        period: 7.4,
        warnDuration: 0.8,
        surgeDuration: 1.7,
        surgeMult: 1.7,
      },
      {
        dir: -1,
        speed: 42,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "leaf",
        hazard: "bolt",
        period: 7.2,
        warnDuration: 0.95,
        strikeDuration: 0.28,
      },
      {
        dir: 1,
        speed: 44,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "glass",
        hazard: "heron",
        period: 7.4,
        warnDuration: 0.95,
        strikeDuration: 0.48,
      },
      {
        dir: -1,
        speed: 40,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "turtle",
        hazard: "surge",
        period: 7.8,
        warnDuration: 0.8,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: 1,
        speed: 42,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "pike",
        period: 6.8,
        warnDuration: 0.85,
        strikeDuration: 0.34,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "lotus", lane: 4 },
      { type: "lotus", lane: 3 },
      { type: "firefly", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "prismere-spire",
    name: "Prismere Spire",
    world: 3,
    stage: 3,
    worldName: "Glasswater",
    stageName: "Prismere Spire",
    tagline: "Boss Prismarch Lumen refracts the storm",
    timeLimit: 100,
    quota: 3,
    palette: PRISMERE_PALETTE,
    weather: "prismstorm",
    bossName: "Prismarch Lumen",
    bossQuota: 4,
    bossPhases: 2,
    bossReward: "Prism Lotus",
    lanes: [
      {
        dir: 1,
        speed: 42,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "glass",
        hazard: "bolt",
        period: 6.8,
        warnDuration: 0.9,
        strikeDuration: 0.28,
      },
      {
        dir: -1,
        speed: 36,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "turtle",
        hazard: "heron",
        period: 6.4,
        warnDuration: 0.9,
        strikeDuration: 0.46,
      },
      {
        dir: 1,
        speed: 56,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "surge",
        period: 7.0,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 44,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "leaf",
        hazard: "pike",
        period: 6.0,
        warnDuration: 0.8,
        strikeDuration: 0.34,
      },
      {
        dir: 1,
        speed: 40,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "glass",
        hazard: "bolt",
        period: 6.6,
        warnDuration: 0.9,
        strikeDuration: 0.28,
      },
      {
        dir: -1,
        speed: 52,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        hazard: "surge",
        period: 7.2,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: 1,
        speed: 44,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "heron",
        period: 6.6,
        warnDuration: 0.9,
        strikeDuration: 0.46,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 4 },
      { type: "lotus", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "starlit-causeway",
    name: "Starlit Causeway",
    world: 4,
    stage: 1,
    worldName: "Duskstar Fen",
    stageName: "Starlit Causeway",
    tagline: "All-hazard gauntlet beneath falling stars",
    timeLimit: 95,
    quota: 3,
    palette: DUSKSTAR_PALETTE,
    weather: "starfall",
    lanes: [
      {
        dir: 1,
        speed: 44,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "log",
        hazard: "bolt",
        period: 6.5,
        warnDuration: 0.88,
        strikeDuration: 0.28,
      },
      {
        dir: -1,
        speed: 38,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "turtle",
        hazard: "heron",
        period: 6.4,
        warnDuration: 0.88,
        strikeDuration: 0.46,
      },
      {
        dir: 1,
        speed: 56,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "surge",
        period: 6.8,
        warnDuration: 0.74,
        surgeDuration: 1.6,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 46,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "leaf",
        hazard: "pike",
        period: 6.0,
        warnDuration: 0.8,
        strikeDuration: 0.34,
      },
      {
        dir: 1,
        speed: 44,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "glass",
        hazard: "heron",
        period: 6.6,
        warnDuration: 0.88,
        strikeDuration: 0.46,
      },
      {
        dir: -1,
        speed: 52,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        hazard: "surge",
        period: 7.0,
        warnDuration: 0.74,
        surgeDuration: 1.6,
        surgeMult: 1.75,
      },
      {
        dir: 1,
        speed: 46,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "bolt",
        period: 6.6,
        warnDuration: 0.88,
        strikeDuration: 0.28,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 4 },
      { type: "lotus", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "blackwing-eclipse",
    name: "Blackwing Eclipse",
    world: 4,
    stage: 2,
    worldName: "Duskstar Fen",
    stageName: "Blackwing Eclipse",
    tagline: "Rematch - Eclipse Blackwing shadows the fen",
    timeLimit: 100,
    quota: 3,
    palette: GAUNTLET_PALETTE,
    weather: "aurora",
    rivalName: "Eclipse Blackwing",
    rivalQuota: 4,
    lanes: [
      {
        dir: -1,
        speed: 42,
        count: 5,
        wMin: 36,
        wMax: 46,
        type: "leaf",
        hazard: "heron",
        period: 6.2,
        warnDuration: 0.86,
        strikeDuration: 0.45,
      },
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "turtle",
        hazard: "surge",
        period: 7.0,
        warnDuration: 0.75,
        surgeDuration: 1.6,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 46,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "bolt",
        period: 6.4,
        warnDuration: 0.86,
        strikeDuration: 0.27,
      },
      {
        dir: 1,
        speed: 54,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "glass",
        hazard: "heron",
        period: 6.6,
        warnDuration: 0.86,
        strikeDuration: 0.45,
      },
      {
        dir: -1,
        speed: 40,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "turtle",
        hazard: "pike",
        period: 5.8,
        warnDuration: 0.78,
        strikeDuration: 0.32,
      },
      {
        dir: 1,
        speed: 50,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "log",
        hazard: "surge",
        period: 6.8,
        warnDuration: 0.74,
        surgeDuration: 1.6,
        surgeMult: 1.8,
      },
      {
        dir: -1,
        speed: 44,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "bolt",
        period: 6.4,
        warnDuration: 0.86,
        strikeDuration: 0.27,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 4 },
      { type: "lotus", lane: 3 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "duskstar-nexus",
    name: "Duskstar Nexus",
    world: 4,
    stage: 3,
    worldName: "Duskstar Fen",
    stageName: "Duskstar Nexus",
    tagline: "Final boss Duskmaw Nyxara - three phases",
    timeLimit: 115,
    quota: 4,
    palette: NEXUS_PALETTE,
    weather: "eclipse",
    bossName: "Duskmaw Nyxara",
    bossQuota: 5,
    bossPhases: 3,
    bossReward: "Duskstar Lotus",
    finalCampaign: true,
    lanes: [
      {
        dir: 1,
        speed: 46,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "glass",
        hazard: "bolt",
        period: 6.0,
        warnDuration: 0.84,
        strikeDuration: 0.27,
      },
      {
        dir: -1,
        speed: 40,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "turtle",
        hazard: "heron",
        period: 5.8,
        warnDuration: 0.84,
        strikeDuration: 0.44,
      },
      {
        dir: 1,
        speed: 58,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        thorns: 1,
        hazard: "surge",
        period: 6.4,
        warnDuration: 0.72,
        surgeDuration: 1.55,
        surgeMult: 1.8,
      },
      {
        dir: -1,
        speed: 48,
        count: 5,
        wMin: 32,
        wMax: 42,
        type: "leaf",
        hazard: "pike",
        period: 5.6,
        warnDuration: 0.76,
        strikeDuration: 0.32,
      },
      {
        dir: 1,
        speed: 44,
        count: 4,
        wMin: 36,
        wMax: 46,
        type: "glass",
        hazard: "bolt",
        period: 6.0,
        warnDuration: 0.84,
        strikeDuration: 0.27,
      },
      {
        dir: -1,
        speed: 54,
        count: 5,
        wMin: 34,
        wMax: 44,
        type: "log",
        hazard: "surge",
        period: 6.6,
        warnDuration: 0.72,
        surgeDuration: 1.55,
        surgeMult: 1.8,
      },
      {
        dir: 1,
        speed: 46,
        count: 4,
        wMin: 38,
        wMax: 48,
        type: "leaf",
        hazard: "heron",
        period: 6.0,
        warnDuration: 0.84,
        strikeDuration: 0.44,
      },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 4 },
      { type: "lotus", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Original title lettering / pixel art

const PIXEL_FONT = {
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
};

function buildLogoRows(word) {
  const glyphs = [];
  for (const ch of word) {
    const g = PIXEL_FONT[ch];
    if (g) glyphs.push(g);
  }
  if (glyphs.length === 0) return [];
  const rows = [];
  for (let r = 0; r < 7; r++) {
    rows.push(glyphs.map((g) => g[r]).join("."));
  }
  return rows;
}

const LOGO_MARSH = buildLogoRows("MARSH");
const LOGO_CROSSING = buildLogoRows("CROSSING");

const PIP_TITLE_ART = [
  "..gg......gg..",
  ".gggg....gggg.",
  ".gwwg....gwwg.",
  ".gwkw....gwkw.",
  ".gggg....gggg.",
  "..gggggggggg..",
  ".gggggggggggg.",
  "ggggyyyyyygggg",
  "ggggyyyyyygggg",
  ".gggggggggggg.",
  "..gg.gggg.gg..",
  "..pp.pppp.pp..",
];

const PIP_TITLE_PALETTE = {
  g: "#4fae5b",
  w: "#f4fff0",
  k: "#102018",
  y: "#d8e88c",
  p: "#2c6e3f",
};

// ---------------------------------------------------------------------------
// Small helpers

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isDown(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return !!input.down(bit);
  return !!((input.held || 0) & bit);
}

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return !!(active & bit);
}

function rowCenterY(row) {
  if (row === 0) return FAR_Y + ROW_H / 2;
  if (row === BOTTOM_ROW) return BANK_Y + ROW_H / 2;
  return WATER_Y + (row - 1) * ROW_H + ROW_H / 2;
}

export function createGame({ seed = 1, checkpoint = null, progress: initialProgress = null } = {}) {
  let baseSeed = seed;
  let currentSeed = seed;
  let rng;
  let state = "title";
  let cycle = 1;
  let tuning = cycleTuning(1);
  let progress = emptyProgress();
  let selectedTierKey = "easy";
  let postWinCheckpoint = null;
  let level = 1;
  const levels = LEVELS_TOTAL;
  let levelName = LEVELS[0].name;
  let quota = LEVELS[0].quota;
  let score = 0;
  let lives = START_LIVES;
  let crossings = 0;
  let timeLeft = LEVELS[0].timeLimit;
  let lanes = [];
  let player = { row: BOTTOM_ROW, x: W / 2 };
  let cooldown = 0;
  let bufferedDir = null;
  let bufferTimer = 0;
  let invuln = 0;
  let hopPulse = 0;
  let facing = 1;
  let elapsed = 0;
  let message = "";
  let overReason = "";
  let shieldTime = 0;
  let mult = 1;
  let multTime = 0;
  let floaters = [];
  let banner = null;
  let flashText = "";
  let flashColor = "#ffffff";
  let flashTime = 0;
  let pendingLevel = 0;
  let hitBeat = null;
  let completeBeat = null;
  let shakeTime = 0;
  let rivalHp = 0;
  let rivalMaxHp = 0;
  let rivalEnraged = false;
  let bossPhase = 1;
  let bossPhaseCount = 1;
  let rippleCooldown = 0;
  let ripplePulse = 0;
  let echoCooldown = 0;
  let echoPulse = 0;
  let echoFreeze = 0;
  let titleTime = 0;
  let titleCheckpoint = null;
  let titleChoice = "new";
  let stageCheckpoint = null;

  // -------------------------------------------------------------------------
  // Setup

  const buildLanes = (def) => {
    const built = [];
    const pal = def.palette;
    const pressure = tuning.pressureMul;
    const timerScale = 1 / pressure;
    const warnScale = 1 / Math.min(1.5, pressure);

    for (let i = 0; i < WATER_ROWS; i++) {
      const laneDef = def.lanes[i];
      const y = WATER_Y + i * ROW_H + ROW_H / 2;
      const span = W + laneDef.wMax + PLATFORM_MARGIN * 2;
      const spacing = span / laneDef.count;
      const gap = 8;

      let thornSet = new Set();
      if (laneDef.thorns && laneDef.type === "log") {
        const indices = [];
        for (let k = 0; k < laneDef.count; k++) indices.push(k);
        for (let k = indices.length - 1; k > 0; k--) {
          const j = rng.int(0, k);
          const tmp = indices[k];
          indices[k] = indices[j];
          indices[j] = tmp;
        }
        thornSet = new Set(indices.slice(0, Math.min(laneDef.thorns, laneDef.count)));
      }

      const platforms = [];
      let lanePhase = 0;
      for (let k = 0; k < laneDef.count; k++) {
        const w = rng.int(laneDef.wMin, laneDef.wMax);
        const slack = Math.max(0, Math.floor(spacing - w - gap));
        const x = k * spacing + (slack > 0 ? rng.int(0, slack) : 0);
        const thorny = laneDef.type === "log" && thornSet.has(k);
        platforms.push({
          x,
          w,
          y,
          vx: laneDef.dir * laneDef.speed * pressure,
          type: laneDef.type,
          thorny,
          pickup: null,
        });
        lanePhase += x * 0.013;
      }

      let hazardState = null;
      if (laneDef.hazard) {
        const kind = laneDef.hazard;
        hazardState = {
          type: kind,
          phase: "idle",
          timer: (2.6 + rng.next() * 1.7 + (6 - i) * 0.08) * Math.max(0.55, timerScale),
          period: (laneDef.period ?? 6.8) * timerScale,
          warnDuration: (laneDef.warnDuration ?? 0.85) * warnScale,
          strikeDuration: laneDef.strikeDuration ?? 0.5,
          surgeDuration: laneDef.surgeDuration ?? 1.8,
          surgeMult: laneDef.surgeMult ?? 1.7,
          dir: laneDef.dir,
          targetX: W / 2,
          hitDone: false,
        };
      }

      built.push({
        ...laneDef,
        y,
        span,
        platforms,
        phase: lanePhase,
        index: i,
        speed: laneDef.speed * pressure,
        curSpeed: laneDef.speed * pressure,
        hazardState,
        palette: pal,
      });
    }

    // Attach bonuses to safe platforms on the requested lanes.
    for (const spec of def.pickups || []) {
      const lane = built[spec.lane];
      if (!lane) continue;
      const options = lane.platforms.filter((p) => !p.thorny && !p.pickup);
      if (options.length === 0) continue;
      const pad = rng.pick(options);
      pad.pickup = {
        type: spec.type,
        collected: false,
        bob: rng.next() * Math.PI * 2,
      };
    }

    return built;
  };

  const introLinesFor = (def) => {
    if (def.id === "tidebreak-landing") {
      return [
        "NEW: B RIPPLE scares nearby hazards for bonus!",
        "D-pad hops alone still clear every stretch.",
      ];
    }
    if (def.teachEcho) {
      return [
        "NEW: A ECHO pauses hazard timers and reveals lifts!",
        "D-pad hops alone still clear every stretch.",
      ];
    }
    if (def.id === "glasswing-gorge") {
      return [
        `Rival ${def.rivalName} guards the gorge. Cross ${def.quota} times.`,
        "A Echo chips the rival and freezes hazards; D-pad clears.",
      ];
    }
    if (def.id === "prismere-spire") {
      return [
        `Boss ${def.bossName} refracts the storm. Cross ${def.quota} times.`,
        "Break both phases and claim the Prism Lotus.",
      ];
    }
    if (def.id === "starlit-causeway") {
      return [
        "All hazards return beneath the falling stars.",
        "Use A Echo and B Ripple when lanes crowd; D-pad clears.",
      ];
    }
    if (def.id === "blackwing-eclipse") {
      return [
        `Rematch: ${def.rivalName} shadows the fen. Cross ${def.quota} times.`,
        "A Echo and B Ripple chip the rival; D-pad alone clears.",
      ];
    }
    if (def.finalCampaign) {
      return [
        `Final boss ${def.bossName} unfolds three phases. Cross ${def.quota} times.`,
        "Claim the Duskstar Lotus and finish the campaign.",
      ];
    }
    if (def.rivalName) {
      return [
        `Rival ${def.rivalName} guards the toll. Cross ${def.quota} times.`,
        "B Ripple staggers hazards - D-pad alone can clear.",
      ];
    }
    if (def.bossName) {
      return [
        `Boss ${def.bossName} whips the tempest. Cross ${def.quota} times.`,
        "Break the Stormcrown and claim the Storm Lotus.",
      ];
    }
    if (def.id === "lily-run") {
      return [
        "Hop leaves, logs and turtles. Reach the far bank twice.",
        "Grab lotus, fireflies, feathers and eggs on the way.",
      ];
    }
    if (def.id === "driftwood-bend") {
      return [
        "Currents quicken. Ride turtles and logs across 3 times.",
        "Watch surge lanes and heron shadows; B Ripple can help.",
      ];
    }
    return [
      "Night falls. Cross 3 times past pikes and thorned logs.",
      "Moonlit Grove waits beyond the final far bank.",
    ];
  };

  const clearStoryFor = (def) => {
    if (def.id === "lily-run") {
      return "Pip reaches the far bank twice; Sunmarsh's shallows settle.";
    }
    if (def.id === "driftwood-bend") {
      return "Turtles and logs carry Pip past the heron shadows.";
    }
    if (def.id === "moonlit-marsh") {
      return "Moonlit Grove glows as fireflies crown Pip Warden.";
    }
    if (def.id === "tidebreak-landing") {
      return "Pip reads the storm tide and finds footing at Tidebreak.";
    }
    if (def.id === "blackwing-toll") {
      return "Old Blackwing yields the stormgate; the toll is broken.";
    }
    if (def.id === "stormcrown-deep") {
      return "Tidewarden Mireclaw's Stormcrown cracks as the tempest breaks.";
    }
    if (def.id === "glasswater-gate") {
      return "Pip learns Echo on Glasswater and glides across the mirror shallows.";
    }
    if (def.id === "glasswing-gorge") {
      return "Glasswing Sable yields the gorge; the shard rain clears.";
    }
    if (def.id === "prismere-spire") {
      return "Prismarch Lumen shatters into light; the Prism Lotus blooms.";
    }
    if (def.id === "starlit-causeway") {
      return "Pip runs the starlit gauntlet as falling stars hiss on the water.";
    }
    if (def.id === "blackwing-eclipse") {
      return "Eclipse Blackwing bows; the rematch ends under the aurora.";
    }
    if (def.finalCampaign) {
      return "Duskmaw Nyxara folds through three phases and falls silent.";
    }
    return "Pip crosses the marsh before the light fades.";
  };

  const captureCheckpoint = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return {
      v: CHECKPOINT_VERSION,
      seed: currentSeed,
      level,
      world: cfg.world,
      stage: cfg.stage,
      cycle,
      score,
      lives,
      elapsed: Math.round(elapsed * 100) / 100,
    };
  };

  const enterLevel = (n, opts = {}) => {
    const next = Math.max(1, Math.min(LEVELS_TOTAL, n));
    const def = LEVELS[next - 1];
    level = next;
    levelName = def.name;
    quota = def.quota;
    timeLeft = def.timeLimit;
    crossings = 0;
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    invuln = 0;
    hopPulse = 0;
    facing = 1;
    shieldTime = 0;
    mult = 1;
    multTime = 0;
    floaters = [];
    flashText = "";
    flashTime = 0;
    overReason = "";
    pendingLevel = 0;
    hitBeat = null;
    completeBeat = null;
    shakeTime = 0;
    const baseRivalHp = def.rivalQuota || def.bossQuota || 0;
    rivalMaxHp = baseRivalHp > 0 ? Math.max(1, Math.ceil(baseRivalHp * tuning.enemyHpMul)) : 0;
    rivalHp = rivalMaxHp;
    bossPhaseCount = def.bossPhases || 1;
    bossPhase = 1;
    rivalEnraged = false;
    rippleCooldown = 0;
    ripplePulse = 0;
    echoCooldown = 0;
    echoPulse = 0;
    echoFreeze = 0;
    player = { row: BOTTOM_ROW, x: W / 2 };
    rng = createRng(mixedStageSeed(currentSeed, level, cycle));
    lanes = buildLanes(def);

    if (opts.showIntro) {
      const tutorial = def.id === "tidebreak-landing" || def.teachEcho === true;
      const duration = tutorial ? 2.9 : 2.4;
      const cycleTag = cycle > 1 ? `  CYCLE ${cycle}` : "";
      banner = {
        kind: "intro",
        kicker: `STAGE ${def.world}-${def.stage} / ${LEVELS_TOTAL}  ${def.worldName.toUpperCase()}${cycleTag}`,
        title: def.name.toUpperCase(),
        subtitle: def.tagline,
        lines: introLinesFor(def),
        timer: duration,
        duration,
        skippable: true,
        age: 0,
      };
    } else {
      banner = null;
    }
    message = `Stage ${def.world}-${def.stage}: ${def.name} - ${def.tagline}.`;
    stageCheckpoint = captureCheckpoint();
  };

  const restoreCheckpoint = (cp, showIntro) => {
    currentSeed = cp.seed;
    cycle = parseCheckpointCycle(cp.cycle);
    tuning = cycleTuning(cycle);
    score = cp.score;
    lives = cp.lives;
    elapsed = cp.elapsed;
    overReason = "";
    message = "";
    postWinCheckpoint = null;
    state = "playing";
    enterLevel(cp.level, { showIntro });
  };

  const beginRun = (showIntro, runSeed = baseSeed, startCycle = 1) => {
    currentSeed = runSeed;
    cycle = normalizeCycle(startCycle);
    tuning = cycleTuning(cycle);
    postWinCheckpoint = null;
    rng = createRng(currentSeed);
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    crossings = 0;
    timeLeft = LEVELS[0].timeLimit;
    message = "";
    overReason = "";
    floaters = [];
    banner = null;
    flashText = "";
    flashTime = 0;
    shieldTime = 0;
    mult = 1;
    multTime = 0;
    pendingLevel = 0;
    hitBeat = null;
    completeBeat = null;
    shakeTime = 0;
    rivalHp = 0;
    rivalMaxHp = 0;
    bossPhase = 1;
    bossPhaseCount = 1;
    rivalEnraged = false;
    rippleCooldown = 0;
    ripplePulse = 0;
    echoCooldown = 0;
    echoPulse = 0;
    echoFreeze = 0;
    state = "playing";
    enterLevel(1, { showIntro });
  };

  const tierStartCycle = (tierKey) => {
    if (tierKey === "ascend") return ascendStartCycle(progress);
    return normalizeCycle(standardTierCycle(tierKey) ?? 1, 1);
  };

  const checkpointTierKey = () => {
    if (!titleCheckpoint) return null;
    return tierKeyForCycle(parseCheckpointCycle(titleCheckpoint.cycle));
  };

  const canContinueCheckpoint = () =>
    Boolean(titleCheckpoint) && selectedTierKey === checkpointTierKey();

  const titleSelectionCycle = () => {
    if (canContinueCheckpoint() && titleChoice === "continue") {
      return parseCheckpointCycle(titleCheckpoint.cycle);
    }
    return tierStartCycle(selectedTierKey);
  };

  const syncTitleCycle = () => {
    cycle = titleSelectionCycle();
    tuning = cycleTuning(cycle);
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    progress = normalizeProgress(opts.progress);
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    } else if (opts.skipTitle === true) {
      cp = sanitizeCheckpoint(stageCheckpoint || postWinCheckpoint);
    }
    currentSeed = cp ? cp.seed : baseSeed;
    cycle = cp ? parseCheckpointCycle(cp.cycle) : 1;
    tuning = cycleTuning(cycle);
    postWinCheckpoint = null;
    rng = createRng(currentSeed);
    state = "title";
    level = cp ? cp.level : 1;
    levelName = LEVELS[level - 1].name;
    quota = LEVELS[level - 1].quota;
    score = 0;
    lives = START_LIVES;
    crossings = 0;
    timeLeft = LEVELS[level - 1].timeLimit;
    lanes = [];
    player = { row: BOTTOM_ROW, x: W / 2 };
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    invuln = 0;
    hopPulse = 0;
    facing = 1;
    elapsed = 0;
    message = "";
    overReason = "";
    shieldTime = 0;
    mult = 1;
    multTime = 0;
    floaters = [];
    banner = null;
    flashText = "";
    flashTime = 0;
    pendingLevel = 0;
    hitBeat = null;
    completeBeat = null;
    shakeTime = 0;
    rivalHp = 0;
    rivalMaxHp = 0;
    bossPhase = 1;
    bossPhaseCount = 1;
    rivalEnraged = false;
    rippleCooldown = 0;
    ripplePulse = 0;
    echoCooldown = 0;
    echoPulse = 0;
    echoFreeze = 0;
    titleTime = 0;
    titleCheckpoint = cp;
    titleChoice = cp ? "continue" : "new";
    selectedTierKey = cp ? tierKeyForCycle(parseCheckpointCycle(cp.cycle)) : "easy";
    stageCheckpoint = cp;
    syncTitleCycle();

    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(false, baseSeed, tierStartCycle(selectedTierKey));
    }
  };

  const startRun = () => {
    if (state !== "title") return;
    if (canContinueCheckpoint() && titleChoice === "continue") {
      restoreCheckpoint(titleCheckpoint, true);
      titleCheckpoint = null;
      return;
    }
    if (!isTierUnlocked(selectedTierKey, progress)) return;
    const startCycle = tierStartCycle(selectedTierKey);
    beginRun(true, baseSeed, startCycle);
    titleCheckpoint = null;
  };

  // -------------------------------------------------------------------------
  // Gameplay helpers

  const scaledScore = (base, withBonus = false) => {
    const raw = base * mult * tuning.scoreMul * (withBonus ? tuning.bonusMul : 1);
    return Math.max(0, Math.round(raw));
  };

  const bonusDuration = (seconds, cap = 3) =>
    seconds * Math.min(cap, Math.max(1, tuning.bonusMul));

  const addFloater = (x, y, label, color, life = 1.05) => {
    floaters.push({
      x: clamp(x, 22, W - 22),
      y,
      text: label,
      color,
      life,
      maxLife: life,
    });
  };

  const showFlash = (label, color) => {
    flashText = label;
    flashColor = color || "#ffffff";
    flashTime = 1.25;
  };

  const tickFeedback = (dt) => {
    if (flashTime > 0) {
      flashTime -= dt;
      if (flashTime <= 0) {
        flashTime = 0;
        flashText = "";
      }
    }
    if (floaters.length > 0) {
      for (const f of floaters) f.life -= dt;
      floaters = floaters.filter((f) => f.life > 0);
    }
  };

  const platformAt = (laneIndex, x) => {
    const lane = lanes[laneIndex];
    if (!lane) return null;
    for (const p of lane.platforms) {
      if (x >= p.x - STAND_TOLERANCE && x <= p.x + p.w + STAND_TOLERANCE) return p;
    }
    return null;
  };

  const respawn = () => {
    player.row = BOTTOM_ROW;
    player.x = W / 2;
    cooldown = 0.2;
    bufferedDir = null;
    bufferTimer = 0;
    hopPulse = 0;
    facing = 1;
  };

  const hitFxKind = (reason, kind) => {
    const textReason = String(reason || "").toLowerCase();
    if (textReason.includes("pike")) return "pike";
    if (textReason.includes("bolt") || textReason.includes("lightning")) return "bolt";
    if (textReason.includes("thorn")) return "thorn";
    if (textReason.includes("storm sweep")) return "storm";
    if (
      textReason.includes("heron") ||
      textReason.includes("swoop") ||
      textReason.includes("sweep")
    ) {
      return "heron";
    }
    if (
      kind === "water" ||
      textReason.includes("current") ||
      textReason.includes("swept") ||
      textReason.includes("splash")
    ) {
      return "water";
    }
    return "hazard";
  };

  const hitCalloutFor = (fxKind, remainingLives, isFinal) => {
    const names = {
      heron: "HERON STRIKE",
      pike: "PIKE SNAP",
      bolt: "STORM BOLT",
      storm: "STORM SWEEP",
      thorn: "THORNED LOG",
      water: "SURGE SWEPT",
      hazard: "MARSH HIT",
      timeout: "DAYLIGHT FADED",
    };
    const base = names[fxKind] || names.hazard;
    if (isFinal) {
      return `${base} - PIP IS LOST`;
    }
    const livesLabel = `${remainingLives} ${remainingLives === 1 ? "LIFE" : "LIVES"} LEFT`;
    return `${base} - ${livesLabel}`;
  };

  const spawnHitFx = (x, y, fxKind) => {
    const palettes = {
      heron: ["#d7f4ff", "#9ad7ff", "#ffffff", "#ffd166"],
      pike: ["#9fe0c8", "#c45a4a", "#8fd8ef", "#ffffff"],
      water: ["#8fd8ef", "#b8f0ff", "#2d8aa0", "#ffffff"],
      bolt: ["#fff38a", "#ffe27a", "#ffffff", "#9ff0ff"],
      storm: ["#fff38a", "#ffe27a", "#9ff0ff", "#c8ff7a"],
      thorn: ["#d65a3a", "#ff9b6b", "#4a2c1c", "#ffe27a"],
      timeout: ["#d8e8ff", "#9ad7ff", "#ffffff", "#ffe27a"],
      hazard: ["#ffb07a", "#ffe27a", "#ffffff", "#8fd8ef"],
    };
    const colors = palettes[fxKind] || palettes.hazard;
    const count = fxKind === "heron" ? 12 : 13;
    const particles = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.35;
      const speed = 24 + (i % 4) * 13;
      particles.push({
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 26,
        gravity: fxKind === "heron" ? 44 : 88,
        size: i % 3 === 0 ? 3 : 2,
        color: colors[i % colors.length],
        shape: fxKind === "heron" && i % 3 === 0 ? "feather" : "drop",
        spin: i % 2 === 0 ? 1 : -1,
        phase: i * 0.9,
      });
    }
    return { x, y, particles };
  };

  const finishHitBeat = () => {
    const beat = hitBeat;
    hitBeat = null;
    if (!beat) return;
    if (beat.final) {
      state = "over";
      message = beat.detail || message;
      overReason = message;
      return;
    }
    respawn();
    invuln = RESPAWN_INVULN;
  };

  const takeHit = (reason, kind = "hazard") => {
    if (state !== "playing" || hitBeat || completeBeat || (banner && banner.timer > 0)) return;
    if (kind === "hazard" && invuln > 0) return;
    const hitX = player.x;
    const hitY = rowCenterY(player.row) - 10;

    if (shieldTime > 0) {
      shieldTime = 0;
      addFloater(hitX, hitY, "SHIELD!", "#b8f0ff", 1.15);
      showFlash("SHIELD SAVED PIP!", "#b8f0ff");
      respawn();
      invuln = 1.1;
      return;
    }

    lives -= 1;
    const isFinal = lives <= 0;
    if (isFinal) lives = 0;
    const fxKind = hitFxKind(reason, kind);
    const fxX = clamp(hitX, 12, W - 12);
    player.x = fxX;
    const duration = isFinal ? FINAL_DEFEAT_BEAT_DURATION : LIFE_LOSS_BEAT_DURATION;
    hitBeat = {
      timer: duration,
      duration,
      age: 0,
      callout: hitCalloutFor(fxKind, lives, isFinal),
      detail: isFinal ? reason : "",
      kind: fxKind,
      final: isFinal,
      fx: spawnHitFx(fxX, hitY, fxKind),
      shake: HIT_STOP_DURATION,
    };
    shakeTime = HIT_STOP_DURATION;
    invuln = 0;
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    hopPulse = 0;
    if (isFinal) {
      message = reason;
      overReason = reason;
    }
  };

  const beginTimeoutBeat = (reason) => {
    if (state !== "playing" || hitBeat || completeBeat) return;
    const finalX = clamp(player.x, 12, W - 12);
    const finalY = rowCenterY(player.row) - 10;
    const duration = FINAL_DEFEAT_BEAT_DURATION;
    message = reason;
    overReason = reason;
    hitBeat = {
      timer: duration,
      duration,
      age: 0,
      callout: hitCalloutFor("timeout", lives, true),
      detail: reason,
      kind: "timeout",
      final: true,
      fx: spawnHitFx(finalX, finalY, "timeout"),
      shake: HIT_STOP_DURATION,
    };
    shakeTime = HIT_STOP_DURATION;
    invuln = 0;
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    hopPulse = 0;
  };

  const collectPickup = (lane, pad) => {
    const pickup = pad.pickup;
    if (!pickup || pickup.collected) return;
    pickup.collected = true;
    const cx = pad.x + pad.w / 2;
    const cy = lane.y - 12;

    if (pickup.type === "lotus") {
      const pts = scaledScore(50, true);
      score += pts;
      mult = Math.min(5, mult + 1);
      multTime = bonusDuration(MULT_DURATION, 2.5);
      addFloater(cx, cy, `+${pts} LOTUS`, PICKUP_COLORS.lotusLight);
      showFlash(mult > 1 ? `LOTUS! SCORE x${mult}` : "LOTUS!", PICKUP_COLORS.lotusLight);
    } else if (pickup.type === "firefly") {
      shieldTime = bonusDuration(SHIELD_DURATION, 2.5);
      score += scaledScore(25, true);
      addFloater(cx, cy, "SHIELD!", PICKUP_COLORS.firefly);
      showFlash("FIREFLY SHIELD!", PICKUP_COLORS.firefly);
    } else if (pickup.type === "feather") {
      const bonusTime = Math.round(bonusDuration(FEATHER_TIME, 3));
      timeLeft = Math.min(MAX_TIME, timeLeft + bonusTime);
      score += scaledScore(25, true);
      addFloater(cx, cy, `+${bonusTime}s`, PICKUP_COLORS.feather);
      showFlash(`FEATHER +${bonusTime}s`, PICKUP_COLORS.feather);
    } else if (pickup.type === "egg") {
      if (lives < MAX_LIVES) {
        lives += 1;
        addFloater(cx, cy, "+1 LIFE", PICKUP_COLORS.egg);
        showFlash("LUCKY EGG: +1 LIFE", PICKUP_COLORS.egg);
      } else {
        const pts = scaledScore(200, true);
        score += pts;
        addFloater(cx, cy, `+${pts} EGG`, PICKUP_COLORS.egg);
        showFlash("LUCKY EGG BONUS!", PICKUP_COLORS.egg);
      }
    }
  };

  const spawnCompleteFx = () => {
    const particles = [];
    for (let i = 0; i < 30; i++) {
      const angle = (i / 30) * Math.PI * 2 + (i % 3) * 0.25;
      const radius = 12 + (i % 5) * 9;
      particles.push({
        x: W / 2 + Math.cos(angle) * radius * 0.75,
        y: FAR_Y + 14 + Math.sin(angle) * radius * 0.35,
        vx: Math.cos(angle) * (8 + (i % 4) * 5),
        vy: -14 - (i % 6) * 7,
        delay: (i % 7) * 0.12,
        life: 1.5 + (i % 5) * 0.25,
        maxLife: 1.5 + (i % 5) * 0.25,
        color: i % 3 === 0 ? "#ffe27a" : i % 3 === 1 ? "#9ff0ff" : "#f4f1d0",
        size: i % 4 === 0 ? 3 : 2,
        petal: i % 5 === 0,
      });
    }
    return particles;
  };

  const hitRival = (amount = 1, label = "HIT") => {
    const def = LEVELS[level - 1];
    const pal = def.palette;
    const name = def.rivalName || def.bossName || "";
    if (!name || rivalHp <= 0) return;
    rivalHp = Math.max(0, rivalHp - Math.max(1, amount));
    const pct = rivalMaxHp > 0 ? rivalHp / rivalMaxHp : 0;
    const nextPhase =
      rivalHp <= 0
        ? bossPhaseCount
        : Math.min(bossPhaseCount, 1 + Math.floor((1 - pct) * bossPhaseCount));
    if (bossPhaseCount > 1 && nextPhase > bossPhase && rivalHp > 0) {
      bossPhase = nextPhase;
      addFloater(
        W / 2,
        FAR_Y + 36,
        `${name.toUpperCase()} PHASE ${bossPhase}!`,
        pal.hudWarn,
        1.45
      );
      showFlash(`${name.toUpperCase()} PHASE ${bossPhase}/${bossPhaseCount}`, pal.hudWarn);
    }
    rivalEnraged = rivalHp > 0 && (pct <= 0.4 || rivalHp === 1);
    const bonus = scaledScore(120, true);
    score += bonus;
    addFloater(W / 2, FAR_Y + 24, `${name.toUpperCase()} ${label}! +${bonus}`, pal.hudAccent, 1.2);
    showFlash(
      rivalHp > 0
        ? `${name.toUpperCase()} ${rivalHp}/${rivalMaxHp}`
        : `${name.toUpperCase()} BROKEN!`,
      pal.hudAccent
    );
  };

  const completeCrossing = () => {
    crossings += 1;
    const def = LEVELS[level - 1];
    const pal = def.palette;
    const rivalName = def.rivalName || def.bossName || "";
    if (rivalHp > 0 && rivalName) {
      hitRival(1, "HIT");
    }

    const pts = scaledScore(100, false);
    score += pts;
    addFloater(W / 2, FAR_Y + 12, `+${pts}`, pal.hudAccent);

    cooldown = HOP_COOLDOWN;
    hopPulse = 0.14;
    facing = 1;
    bufferedDir = null;
    bufferTimer = 0;

    if (crossings >= quota) {
      const clearedLevel = level;
      const clearedDef = LEVELS[clearedLevel - 1];
      const clearBonus = 200 * clearedLevel;
      const clearAward = scaledScore(clearBonus, false);
      score += clearAward;

      if (clearedLevel >= LEVELS_TOTAL) {
        const finalBonus = Math.round((4000 + 1000 * mult) * tuning.scoreMul * tuning.bonusMul);
        score += finalBonus;
        lives = Math.min(MAX_LIVES, lives + 1);
        const upcoming = nextCycle(cycle);
        postWinCheckpoint = {
          v: CHECKPOINT_VERSION,
          seed: currentSeed,
          level: 1,
          world: 1,
          stage: 1,
          cycle: upcoming,
          score: 0,
          lives: START_LIVES,
          elapsed: 0,
        };
        stageCheckpoint = null;
        pendingLevel = 0;
        message =
          `Pip defeats ${clearedDef.bossName || "the final boss"} and the ${clearedDef.bossReward || "Duskstar Lotus"} blooms! ` +
          `All four worlds settle: Sunmarsh, Thundermarsh, Glasswater and Duskstar Fen. ` +
          `The ${clearedDef.bossReward || "Duskstar Lotus"} grants +1 life and +${finalBonus}. ` +
          `Cycle ${cycle} complete - Cycle ${upcoming} awaits at 1-1 ${LEVELS[0].name}.`;
        addFloater(
          W / 2,
          BANK_Y + 10,
          `+${finalBonus} ${(clearedDef.bossReward || "DUSKSTAR LOTUS").toUpperCase()}`,
          "#ffe27a",
          1.5
        );
        completeBeat = {
          timer: COMPLETE_BEAT_DURATION,
          duration: COMPLETE_BEAT_DURATION,
          age: 0,
          skipDelay: COMPLETE_SKIP_DELAY,
          kicker: `CAMPAIGN COMPLETE  -  CYCLE ${cycle}  -  WORLD 4 CLEAR`,
          title: (clearedDef.bossReward || "DUSKSTAR LOTUS").toUpperCase(),
          subtitle: clearedDef.bossName
            ? `Pip defeats ${clearedDef.bossName} and claims the ${clearedDef.bossReward || "Duskstar Lotus"}.`
            : "Pip calms the Duskstar Nexus and claims the Duskstar Lotus.",
          lines: [
            "EPILOGUE: Pip's Warden light restores all four marsh worlds.",
            `STATS: SCORE ${score} - LIVES ${lives} - TIME ${Math.round(elapsed)}s - ${LEVELS_TOTAL}/${LEVELS_TOTAL} STAGES`,
            `NEXT: CYCLE ${upcoming} AT 1-1 ${LEVELS[0].name.toUpperCase()} - HARDER HAZARDS + BOSSES`,
          ],
          finalBonus,
          finalScore: score,
          finalLives: lives,
          finalElapsed: elapsed,
          particles: spawnCompleteFx(),
          pal,
          rewardColors: ["#ffe9a8", "#a8ffd8", "#ffd8ff"],
          rewardCaption: "THE DUSKSTAR BLOOM OPENS...",
        };
        return;
      }

      pendingLevel = clearedLevel + 1;
      const nextDef = LEVELS[clearedLevel];
      if (clearedDef.stage === 3) {
        const worldClear =
          clearedDef.world === 1
            ? {
                title: "MOONLIT GROVE REACHED",
                kicker: `WORLD 1 CLEAR  -  STAGE ${clearedDef.world}-${clearedDef.stage}`,
                story: [
                  "The fireflies crown Pip Warden of Sunmarsh.",
                  "A new lantern glows beside the grove.",
                  "Storm clouds gather over Thundermarsh - 2-1 Tidebreak Landing next!",
                ],
                rewardBonus: 0,
                rewardLabel: "",
              }
            : clearedDef.world === 2
              ? {
                  title: "STORMCROWN CALMED",
                  kicker: `WORLD 2 CLEAR  -  STAGE ${clearedDef.world}-${clearedDef.stage}`,
                  story: [
                    "Pip breaks Tidewarden Mireclaw's Stormcrown as the tide falls.",
                    "The Storm Lotus grants +1 life and a storm-clearing bonus.",
                    "Beyond Thundermarsh, the glasswater horizon glows - 3-1 Glasswater Gate next!",
                  ],
                  rewardBonus: Math.round((2000 + 500 * mult) * tuning.scoreMul * tuning.bonusMul),
                  rewardLabel: "STORM LOTUS",
                }
              : {
                  title: "PRISM LOTUS BLOOMS",
                  kicker: `WORLD 3 CLEAR  -  STAGE ${clearedDef.world}-${clearedDef.stage}`,
                  story: [
                    "Prismarch Lumen shatters into rainbow light; Glasswater stills.",
                    "The Prism Lotus grants +1 life and a prism-bright bonus.",
                    "Aurora ribbons rise over Duskstar Fen - 4-1 Starlit Causeway awaits!",
                  ],
                  rewardBonus: Math.round((3000 + 500 * mult) * tuning.scoreMul * tuning.bonusMul),
                  rewardLabel: "PRISM LOTUS",
                };
        if (worldClear.rewardBonus > 0) {
          score += worldClear.rewardBonus;
          lives = Math.min(MAX_LIVES, lives + 1);
          addFloater(
            W / 2,
            BANK_Y + 10,
            `+${worldClear.rewardBonus} ${worldClear.rewardLabel}`,
            "#ffe27a",
            1.5
          );
        }
        banner = {
          kind: "clear",
          kicker: worldClear.kicker,
          title: worldClear.title,
          subtitle: `QUOTA ${quota}/${quota}  |  SCORE ${score}  |  BONUS +${clearAward}${
            worldClear.rewardBonus > 0 ? `  |  ${worldClear.rewardLabel} +${worldClear.rewardBonus}` : ""
          }`,
          lines: worldClear.story,
          timer: WORLD_CLEAR_BANNER_DURATION,
          duration: WORLD_CLEAR_BANNER_DURATION,
          skippable: true,
          skipDelay: CLEAR_SKIP_DELAY,
          delay: CLEAR_PRE_DELAY,
          age: 0,
          nextIntro: clearedDef.world === 1,
        };
      } else {
        banner = {
          kind: "clear",
          kicker: `STRETCH CLEAR  -  STAGE ${clearedDef.world}-${clearedDef.stage}`,
          title: clearedDef.name.toUpperCase(),
          subtitle: `QUOTA ${quota}/${quota}  |  SCORE ${score}  |  BONUS +${clearAward}`,
          lines: [
            clearStoryFor(clearedDef),
            `NEXT: ${nextDef.world}-${nextDef.stage} ${nextDef.name.toUpperCase()}`,
            introLinesFor(nextDef)[0] || nextDef.tagline,
          ],
          timer: CLEAR_BANNER_DURATION,
          duration: CLEAR_BANNER_DURATION,
          skippable: true,
          skipDelay: CLEAR_SKIP_DELAY,
          delay: CLEAR_PRE_DELAY,
          age: 0,
          nextIntro: false,
        };
      }
      return;
    }

    // Return to the start bank for another crossing.
    player.row = BOTTOM_ROW;
    player.x = W / 2;
  };

  const hop = (dir) => {
    const { dc, dr } = dir;
    if (dc !== 0 && dr !== 0) return;
    if (dc !== 0) facing = dc;
    const targetRow = player.row + dr;
    if (targetRow < 0 || targetRow > BOTTOM_ROW) return;
    const targetX = clamp(player.x + dc * COL_STEP, PLAYER_MIN_X, PLAYER_MAX_X);

    if (targetRow === BOTTOM_ROW) {
      player.x = targetX;
      player.row = BOTTOM_ROW;
      hopPulse = 0.12;
      cooldown = HOP_COOLDOWN;
      return;
    }

    if (targetRow === 0) {
      if (player.row !== 1) return;
      completeCrossing();
      return;
    }

    // Target is a water lane (1..7).
    player.x = targetX;
    player.row = targetRow;
    const laneIndex = targetRow - 1;
    const pad = platformAt(laneIndex, player.x);
    if (!pad) {
      takeHit("Splash! The current took you.", "water");
      return;
    }
    if (pad.thorny) {
      takeHit("Thorned driftwood!", "hazard");
      return;
    }
    hopPulse = 0.12;
    cooldown = HOP_COOLDOWN;
    if (pad.pickup && !pad.pickup.collected) {
      collectPickup(lanes[laneIndex], pad);
    }
  };

  const readDir = (input) => {
    if (isHit(input, UP)) return { dc: 0, dr: -1 };
    if (isHit(input, DOWN)) return { dc: 0, dr: 1 };
    if (isHit(input, LEFT)) return { dc: -1, dr: 0 };
    if (isHit(input, RIGHT)) return { dc: 1, dr: 0 };
    if (isDown(input, UP)) return { dc: 0, dr: -1 };
    if (isDown(input, DOWN)) return { dc: 0, dr: 1 };
    if (isDown(input, LEFT)) return { dc: -1, dr: 0 };
    if (isDown(input, RIGHT)) return { dc: 1, dr: 0 };
    return null;
  };

  const updateHazards = (dt) => {
    for (const lane of lanes) {
      lane.curSpeed = lane.speed;
      const h = lane.hazardState;
      if (!h) continue;
      if (echoFreeze > 0) {
        if (h.type === "surge" && h.phase === "surge") {
          lane.curSpeed = lane.speed * h.surgeMult;
        }
        continue;
      }

      if (h.type === "surge") {
        if (h.phase === "idle") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "warn";
            h.timer = h.warnDuration;
          }
        } else if (h.phase === "warn") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "surge";
            h.timer = h.surgeDuration;
            lane.curSpeed = lane.speed * h.surgeMult;
          }
        } else {
          h.timer -= dt;
          lane.curSpeed = lane.speed * h.surgeMult;
          if (h.timer <= 0) {
            h.phase = "idle";
            h.timer = h.period;
            lane.curSpeed = lane.speed;
          }
        }
      } else if (h.type === "heron") {
        if (h.phase === "idle") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "warn";
            h.timer = h.warnDuration;
          }
        } else if (h.phase === "warn") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "strike";
            h.timer = h.strikeDuration;
            h.hitDone = false;
          }
        } else {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "idle";
            h.timer = h.period;
          }
        }
      } else if (h.type === "pike" || h.type === "bolt") {
        if (h.phase === "idle") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "warn";
            h.timer = h.warnDuration;
            h.targetX = Math.round(clamp(player.x, 22, W - 22));
            h.hitDone = false;
          }
        } else if (h.phase === "warn") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "strike";
            h.timer = h.strikeDuration;
            h.hitDone = false;
          }
        } else {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "idle";
            h.timer = h.period;
          }
        }
      }
    }
  };

  const movePlatforms = (dt) => {
    for (const lane of lanes) {
      const speed = lane.curSpeed || lane.speed;
      for (const p of lane.platforms) {
        p.x += lane.dir * speed * dt;
        if (lane.dir > 0 && p.x > W + PLATFORM_MARGIN) {
          p.x -= lane.span;
        } else if (lane.dir < 0 && p.x + p.w < -PLATFORM_MARGIN) {
          p.x += lane.span;
        }
      }
    }
  };

  const carryPlayer = (dt) => {
    if (player.row < 1 || player.row > WATER_ROWS) return;
    const laneIndex = player.row - 1;
    const lane = lanes[laneIndex];
    if (!lane) return;
    const pad = platformAt(laneIndex, player.x);
    if (!pad) {
      takeHit("Splash! The current took you.", "water");
      return;
    }
    const speed = lane.curSpeed || lane.speed;
    player.x += lane.dir * speed * dt;
    if (player.x < PLAYER_MIN_X - 2 || player.x > PLAYER_MAX_X + 2) {
      takeHit("Swept off the marsh edge!", "water");
      return;
    }
    if (pad.thorny && invuln <= 0) {
      takeHit("Thorned driftwood!", "hazard");
      return;
    }
    if (pad.pickup && !pad.pickup.collected) {
      collectPickup(lane, pad);
    }
  };

  const triggerRipple = () => {
    if (state !== "playing" || rippleCooldown > 0) return false;
    rippleCooldown = RIPPLE_COOLDOWN;
    ripplePulse = RIPPLE_PULSE_DURATION;
    const pal = LEVELS[level - 1].palette;
    const centerRow = player.row;
    let parried = 0;
    for (const lane of lanes) {
      const h = lane.hazardState;
      if (!h) continue;
      const laneRow = lane.index + 1;
      if (Math.abs(laneRow - centerRow) > 2) continue;
      const threatening = h.phase === "warn" || h.phase === "strike" || h.phase === "surge";
      if (!threatening) continue;
      parried++;
      h.phase = "idle";
      h.hitDone = true;
      h.timer = Math.max(1.8, (h.period || 6.8) * 0.62);
      lane.curSpeed = lane.speed;
    }
    if (parried > 0) {
      const bonus = scaledScore(parried * 25, true);
      score += bonus;
      addFloater(player.x, rowCenterY(player.row) - 26, `RIPPLE PARRY +${bonus}`, pal.hudAccent, 1.0);
      showFlash(`RIPPLE PARRY! +${bonus}`, "#9ff0ff");
    } else {
      addFloater(player.x, rowCenterY(player.row) - 24, "RIPPLE!", "#9ff0ff", 0.7);
    }
    return true;
  };

  const triggerEcho = () => {
    if (state !== "playing" || echoCooldown > 0) return false;
    echoCooldown = ECHO_COOLDOWN;
    echoPulse = ECHO_PULSE_DURATION;
    echoFreeze = bonusDuration(ECHO_FREEZE_DURATION, 2.2);
    const def = LEVELS[level - 1];
    const pal = def.palette;
    const name = def.rivalName || def.bossName || "";
    if (name && rivalHp > 0) {
      hitRival(1, "ECHO");
    }
    addFloater(
      player.x,
      rowCenterY(player.row) - 24,
      `ECHO! ${echoFreeze.toFixed(1)}s`,
      pal.hudAccent,
      0.85
    );
    return true;
  };

  const processInput = (input) => {
    if (isHit(input, A)) triggerEcho();
    if (isHit(input, B)) triggerRipple();
    const dir = readDir(input);
    if (dir) {
      if (cooldown <= 0) {
        hop(dir);
      } else if (
        isHit(input, UP) ||
        isHit(input, DOWN) ||
        isHit(input, LEFT) ||
        isHit(input, RIGHT)
      ) {
        bufferedDir = dir;
        bufferTimer = HOP_BUFFER;
      }
    }
    if (state === "playing" && cooldown <= 0 && bufferedDir && bufferTimer > 0) {
      const dirB = bufferedDir;
      bufferedDir = null;
      bufferTimer = 0;
      hop(dirB);
    }
  };

  const checkHazardHits = () => {
    const def = LEVELS[level - 1];
    for (const lane of lanes) {
      const h = lane.hazardState;
      if (!h || h.phase !== "strike" || h.hitDone) continue;
      const row = lane.index + 1;
      if (player.row !== row) continue;
      if (h.type === "heron") {
        h.hitDone = true;
        const msg = def.rivalName
          ? `${def.rivalName} swoop!`
          : def.bossName
            ? `${def.bossName} storm sweep!`
            : "Heron swoop!";
        takeHit(msg, "hazard");
        if (state !== "playing") return;
      } else if (h.type === "pike") {
        if (Math.abs(player.x - h.targetX) <= 14) {
          h.hitDone = true;
          takeHit("Pike strike!", "hazard");
          if (state !== "playing") return;
        }
      } else if (h.type === "bolt") {
        if (Math.abs(player.x - h.targetX) <= 17) {
          h.hitDone = true;
          takeHit("Storm bolt!", "hazard");
          if (state !== "playing") return;
        }
      }
    }
  };

  const updatePlaying = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    elapsed += dt;

    if (hitBeat) {
      hitBeat.age += dt;
      hitBeat.timer = Math.max(0, hitBeat.timer - dt);
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
      tickFeedback(dt);
      if (hitBeat.timer <= 0) finishHitBeat();
      return;
    }

    if (completeBeat) {
      completeBeat.age += dt;
      completeBeat.timer = Math.max(0, completeBeat.timer - dt);
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
      tickFeedback(dt);
      const skip =
        completeBeat.age >= completeBeat.skipDelay && (isHit(input, A) || isHit(input, B));
      if (skip) completeBeat.timer = 0;
      if (completeBeat.timer <= 0) {
        completeBeat = null;
        state = "won";
        stageCheckpoint = null;
      }
      return;
    }

    if (banner && banner.timer > 0) {
      tickFeedback(dt);
      if (banner.delay > 0) {
        banner.delay = Math.max(0, banner.delay - dt);
        return;
      }
      banner.age = (banner.age || 0) + dt;
      const skipPrimary = isHit(input, A) || isHit(input, B);
      const skipIntroExtra =
        banner.kind === "intro" &&
        (isHit(input, X) ||
          isHit(input, Y) ||
          isHit(input, UP) ||
          isHit(input, DOWN) ||
          isHit(input, LEFT) ||
          isHit(input, RIGHT));
      const skip = skipPrimary || skipIntroExtra;
      const skipDelay = banner.skipDelay ?? 0.4;
      if (banner.skippable && banner.age >= skipDelay && skip) {
        banner.timer = 0;
      } else {
        banner.timer -= dt;
      }
      if (banner.timer <= 0) {
        const ended = banner;
        banner = null;
        if (ended.kind === "clear" && pendingLevel) {
          const next = pendingLevel;
          pendingLevel = 0;
          if (next > LEVELS_TOTAL) {
            state = "won";
            stageCheckpoint = null;
          } else {
            enterLevel(next, { showIntro: ended.nextIntro === true });
          }
        }
      }
      return;
    }

    if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
    if (bufferTimer > 0) bufferTimer = Math.max(0, bufferTimer - dt);
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (hopPulse > 0) hopPulse = Math.max(0, hopPulse - dt);
    if (rippleCooldown > 0) rippleCooldown = Math.max(0, rippleCooldown - dt);
    if (ripplePulse > 0) ripplePulse = Math.max(0, ripplePulse - dt);
    if (echoCooldown > 0) echoCooldown = Math.max(0, echoCooldown - dt);
    if (echoPulse > 0) echoPulse = Math.max(0, echoPulse - dt);
    if (echoFreeze > 0) echoFreeze = Math.max(0, echoFreeze - dt);
    tickFeedback(dt);

    if (shieldTime > 0) {
      shieldTime -= dt;
      if (shieldTime <= 0) {
        shieldTime = 0;
        showFlash("SHIELD FADED", "#ffb07a");
      }
    }
    if (mult > 1) {
      multTime -= dt;
      if (multTime <= 0) {
        mult = 1;
        multTime = 0;
      }
    }

    updateHazards(dt);
    movePlatforms(dt);
    carryPlayer(dt);
    if (state !== "playing" || hitBeat) return;

    processInput(input);
    if (state !== "playing" || hitBeat || completeBeat) return;
    if (banner && banner.timer > 0) return;

    checkHazardHits();
    if (state !== "playing" || hitBeat) return;

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      const def = LEVELS[level - 1];
      let reason = `The ${def.worldName} tide swept the crossing clean.`;
      if (def.id === "lily-run") {
        reason = "Daylight faded over Sunmarsh.";
      } else if (def.id === "driftwood-bend") {
        reason = "Dusk turned to dark over Driftwood Bend.";
      } else if (def.id === "moonlit-marsh") {
        reason = "The moon slipped behind the clouds.";
      } else if (def.id === "stormcrown-deep") {
        reason = `${def.bossName}'s tempest swallowed the marsh.`;
      } else if (def.id === "tidebreak-landing") {
        reason = "The storm tide swept the landing clean.";
      } else if (def.id === "glasswater-gate") {
        reason = "The mirror tide closed over Glasswater Gate.";
      } else if (def.id === "prismere-spire") {
        reason = `${def.bossName}'s prism storm swallowed Glasswater.`;
      } else if (def.finalCampaign) {
        reason = `${def.bossName}'s eclipse sealed the Duskstar Nexus.`;
      } else if (def.rivalName) {
        reason = `${def.rivalName} held the crossing through the storm.`;
      } else if (def.bossName) {
        reason = `${def.bossName}'s tempest swallowed the marsh.`;
      }
      beginTimeoutBeat(reason);
      return;
    }
  };

  const update = (input, dtRaw) => {
    if (state === "title") {
      const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
      titleTime += dt;
      elapsed += dt;
      const tierIndex = Math.max(0, TIER_KEYS.indexOf(selectedTierKey));
      if (isHit(input, LEFT)) {
        selectedTierKey = TIER_KEYS[(tierIndex + TIER_KEYS.length - 1) % TIER_KEYS.length];
        if (!canContinueCheckpoint()) titleChoice = "new";
        syncTitleCycle();
      } else if (isHit(input, RIGHT)) {
        selectedTierKey = TIER_KEYS[(tierIndex + 1) % TIER_KEYS.length];
        if (!canContinueCheckpoint()) titleChoice = "new";
        syncTitleCycle();
      }
      if (
        titleCheckpoint &&
        (isHit(input, UP) ||
          isHit(input, DOWN) ||
          isHit(input, X) ||
          isHit(input, Y))
      ) {
        if (canContinueCheckpoint()) {
          titleChoice = titleChoice === "continue" ? "new" : "continue";
        } else {
          titleChoice = "new";
        }
        syncTitleCycle();
      }
      return;
    }
    if (state === "playing") {
      updatePlaying(input, dtRaw);
    }
  };

  // -------------------------------------------------------------------------
  // Drawing helpers

  const drawHeart = (ctx, x, y, color) => {
    rect(ctx, x + 1, y, 5, 1, color);
    rect(ctx, x, y + 1, 7, 2, color);
    rect(ctx, x, y + 3, 7, 1, color);
    rect(ctx, x + 1, y + 4, 5, 1, color);
    rect(ctx, x + 2, y + 5, 3, 1, color);
    rect(ctx, x + 3, y + 6, 1, 1, color);
  };

  const drawLeaf = (ctx, x, y, w, pal, animateSeed) => {
    const px = Math.round(x);
    const py = Math.round(y);
    rect(ctx, px + 4, py - 6, Math.max(2, w - 8), 12, pal.leafDark);
    rect(ctx, px + 2, py - 5, Math.max(2, w - 4), 10, pal.leafMid);
    rect(ctx, px, py - 3, w, 6, pal.leafLight);
    rect(ctx, px + 4, py - 4, Math.max(2, w - 8), 2, pal.leafHighlight);
    rect(ctx, px + 6, py + 1, Math.max(2, w - 12), 1, pal.leafDark);
    rect(ctx, px + 5, py, Math.max(2, w - 10), 1, pal.leafVein);
    const glint = Math.floor(elapsed * 4 + animateSeed) % 3;
    const gx = px + 7 + glint * 4;
    if (gx < px + w - 4) rect(ctx, gx, py - 3, 2, 1, pal.leafHighlight);
  };

  const drawLog = (ctx, x, y, w, pal, thorny) => {
    const px = Math.round(x);
    const py = Math.round(y);
    rect(ctx, px + 2, py - 6, Math.max(2, w - 4), 12, pal.logDark);
    rect(ctx, px + 1, py - 5, Math.max(2, w - 2), 10, pal.logMid);
    rect(ctx, px, py - 3, w, 6, pal.logLight);
    rect(ctx, px + 2, py - 4, Math.max(2, w - 4), 2, pal.logHighlight);
    rect(ctx, px + 3, py - 3, 3, 6, pal.logEnd);
    rect(ctx, px + w - 6, py - 3, 3, 6, pal.logEnd);
    rect(ctx, px + 4, py - 1, 1, 2, pal.logMid);
    rect(ctx, px + w - 5, py - 1, 1, 2, pal.logMid);
    for (let i = 0; i < 3; i++) {
      const bx = Math.round(px + w * 0.25 + i * (w * 0.18));
      rect(ctx, bx, py - 1, Math.max(3, Math.floor(w * 0.12)), 1, pal.logBark);
    }
    if (thorny) {
      // Clearly marked thorned driftwood.
      rect(ctx, px + 3, py - 7, Math.max(2, w - 6), 1, pal.thorn);
      rect(ctx, px + 3, py + 6, Math.max(2, w - 6), 1, pal.thorn);
      for (let sx = px + 5; sx < px + w - 5; sx += 9) {
        rect(ctx, sx, py - 9, 2, 2, pal.thornLight);
        rect(ctx, sx + 2, py - 8, 2, 2, pal.thorn);
        rect(ctx, sx, py + 7, 2, 2, pal.thornLight);
        rect(ctx, sx + 2, py + 6, 2, 2, pal.thorn);
      }
    }
  };

  const drawGlassRaft = (ctx, x, y, w, pal, animateSeed) => {
    const px = Math.round(x);
    const py = Math.round(y);
    rect(ctx, px + 2, py - 5, Math.max(2, w - 4), 10, pal.leafDark);
    rect(ctx, px, py - 3, w, 6, pal.leafMid);
    rect(ctx, px + 2, py - 4, Math.max(2, w - 4), 2, pal.leafHighlight);
    rect(ctx, px + 5, py - 1, Math.max(2, w - 10), 1, pal.leafVein);
    rect(ctx, px, py - 4, 2, 8, pal.leafLight);
    rect(ctx, px + w - 2, py - 4, 2, 8, pal.leafLight);
    const glint = Math.floor(elapsed * 5 + animateSeed) % 4;
    const gx = px + 4 + glint * Math.max(3, Math.floor(w / 5));
    if (gx < px + w - 3) {
      rect(ctx, gx, py - 4, 2, 2, "#ffffff");
      rect(ctx, gx + 1, py + 2, 1, 1, pal.leafHighlight);
    }
    // Echo-revealed bonus glint.
    if (echoFreeze > 0 && Math.floor(elapsed * 8 + animateSeed) % 2 === 0) {
      rect(ctx, px + Math.floor(w / 2) - 2, py - 6, 4, 1, "#ffffff");
    }
  };

  const drawTurtle = (ctx, x, y, w, pal, dir) => {
    const px = Math.round(x);
    const py = Math.round(y);
    const bob = Math.floor(elapsed * 4 + Math.round(px * 0.1)) % 2;
    const by = py + bob;
    // Back flipper / tail.
    const tailX = dir > 0 ? px + 1 : px + w - 5;
    rect(ctx, tailX, by + 1, 4, 3, pal.turtleSkin);
    // Shell.
    rect(ctx, px + 4, by - 6, Math.max(2, w - 8), 12, pal.turtleDark);
    rect(ctx, px + 2, by - 5, Math.max(2, w - 4), 10, pal.turtleShell);
    rect(ctx, px, by - 3, w, 6, pal.turtleShell);
    rect(ctx, px + 5, by - 4, Math.max(2, w - 10), 2, pal.turtleLight);
    // Shell plates.
    for (let k = 1; k <= 3; k++) {
      const sx = px + Math.round((w * k) / 4);
      rect(ctx, sx, by - 4, 1, 8, pal.turtleDark);
    }
    rect(ctx, px + 8, by - 1, Math.max(2, w - 16), 1, pal.turtleLight);
    // Head on the leading side.
    const headX = dir > 0 ? px + w - 8 : px + 1;
    rect(ctx, headX, by - 4, 7, 6, pal.turtleSkin);
    rect(ctx, headX + 2, by - 3, 3, 2, pal.turtleLight);
    const eyeX = dir > 0 ? headX + 4 : headX + 1;
    rect(ctx, eyeX, by - 3, 2, 2, "#102018");
    // Front flippers.
    const flipX = dir > 0 ? px + 6 : px + w - 11;
    rect(ctx, flipX, by + 4, 5, 3, pal.turtleSkin);
    rect(ctx, flipX + 1, by + 3, 3, 1, pal.turtleLight);
  };

  const drawPickup = (ctx, pickup, cx, cy) => {
    const bob = Math.sin(elapsed * 3.2 + pickup.bob) * 2;
    const px = Math.round(cx);
    const py = Math.round(cy + bob);
    const c = PICKUP_COLORS;

    if (pickup.type === "lotus") {
      rect(ctx, px - 5, py - 1, 3, 4, c.lotusPetal);
      rect(ctx, px + 2, py - 1, 3, 4, c.lotusPetal);
      rect(ctx, px - 2, py - 4, 4, 4, c.lotusPetal);
      rect(ctx, px - 2, py + 1, 4, 3, c.lotusPetal);
      rect(ctx, px - 1, py - 3, 2, 2, c.lotusLight);
      rect(ctx, px - 1, py - 1, 2, 2, c.lotusCenter);
      if (Math.floor(elapsed * 5 + pickup.bob) % 2 === 0) {
        rect(ctx, px - 5, py - 3, 1, 1, c.lotusLight);
        rect(ctx, px + 4, py - 3, 1, 1, c.lotusLight);
      }
    } else if (pickup.type === "firefly") {
      rect(ctx, px - 3, py - 3, 6, 6, "rgba(255,243,138,0.35)");
      rect(ctx, px - 2, py - 2, 4, 4, c.fireflyGlow);
      rect(ctx, px - 1, py - 1, 2, 2, c.firefly);
      if (Math.floor(elapsed * 12 + pickup.bob) % 2 === 0) {
        rect(ctx, px - 4, py - 3, 2, 1, c.featherShaft);
        rect(ctx, px + 2, py - 3, 2, 1, c.featherShaft);
      } else {
        rect(ctx, px - 3, py - 4, 2, 1, c.featherShaft);
        rect(ctx, px + 1, py - 4, 2, 1, c.featherShaft);
      }
    } else if (pickup.type === "feather") {
      rect(ctx, px - 1, py - 5, 2, 7, c.feather);
      rect(ctx, px - 3, py - 3, 3, 3, c.featherBlue);
      rect(ctx, px + 1, py - 2, 3, 3, c.feather);
      rect(ctx, px - 2, py + 2, 1, 3, c.featherShaft);
      rect(ctx, px - 3, py - 4, 1, 1, c.featherShaft);
    } else if (pickup.type === "egg") {
      rect(ctx, px - 1, py - 5, 2, 1, c.eggLight);
      rect(ctx, px - 2, py - 4, 4, 2, c.egg);
      rect(ctx, px - 3, py - 2, 6, 5, c.egg);
      rect(ctx, px - 2, py + 3, 4, 1, c.eggSpeck);
      rect(ctx, px - 1, py - 2, 1, 1, c.eggSpeck);
      rect(ctx, px + 1, py, 1, 1, c.eggSpeck);
      rect(ctx, px, py + 2, 1, 1, c.eggLight);
    }
  };

  const drawPikeStrike = (ctx, lane, pal) => {
    const h = lane.hazardState;
    if (!h || h.type !== "pike" || h.phase !== "strike") return;
    const tx = Math.round(h.targetX);
    const p = clamp(1 - h.timer / Math.max(0.01, h.strikeDuration), 0, 1);
    let rise = Math.min(1, p * 4);
    if (p > 0.75) rise *= Math.max(0, (1 - p) / 0.25);
    const tipY = Math.round(lane.y - 2 - rise * 17);

    rect(ctx, tx - 4, tipY, 8, 10, pal.pikeBody);
    rect(ctx, tx - 5, tipY + 6, 10, 10, pal.pikeBody);
    rect(ctx, tx - 2, tipY + 1, 3, 14, pal.pikeLight);
    // Jaws.
    rect(ctx, tx - 4, tipY - 3, 2, 4, pal.pikeFin);
    rect(ctx, tx + 2, tipY - 3, 2, 4, pal.pikeFin);
    // Eye.
    rect(ctx, tx - 1, tipY + 3, 2, 2, pal.pikeEye);
    // Side fins.
    rect(ctx, tx - 8, tipY + 8, 3, 3, pal.pikeFin);
    rect(ctx, tx + 5, tipY + 8, 3, 3, pal.pikeFin);
    // Splash.
    rect(ctx, tx - 10, lane.y + 6, 4, 1, pal.pikeLight);
    rect(ctx, tx + 6, lane.y + 5, 4, 1, pal.pikeLight);
    rect(ctx, tx - 2, lane.y + 8, 4, 1, pal.pikeFin);
  };

  const drawBoltStrike = (ctx, lane, pal) => {
    const h = lane.hazardState;
    if (!h || h.type !== "bolt" || h.phase !== "strike") return;
    const tx = Math.round(h.targetX);
    const p = clamp(1 - h.timer / Math.max(0.01, h.strikeDuration), 0, 1);
    const fade = p > 0.7 ? Math.max(0, (1 - p) / 0.3) : 1;
    const top = Math.round(lane.y - 20);
    const bottom = Math.round(lane.y + 9);
    rect(ctx, tx - 15, lane.y - 7, 30, 17, "rgba(255,240,150,0.20)");
    // Jagged storm bolt.
    let y = top;
    let offset = 0;
    while (y <= bottom) {
      const w = y === top || y === bottom ? 6 : 4;
      rect(ctx, tx + offset - Math.floor(w / 2), y, w, 4, fade > 0.5 ? "#fff8b8" : pal.hudAccent);
      rect(ctx, tx + offset - 1, y + 4, 2, 3, "#ffffff");
      offset = offset === 0 ? (y % 8 === 0 ? -4 : 4) : y % 8 === 0 ? 4 : -4;
      y += 7;
    }
    rect(ctx, tx - 6, lane.y - 2, 12, 6, "#fffbe0");
    rect(ctx, tx - 10, lane.y + 7, 20, 2, pal.surgeStreak);
    rect(ctx, tx - 14, lane.y + 5, 5, 1, pal.surgeStreak);
    rect(ctx, tx + 9, lane.y + 5, 5, 1, pal.surgeStreak);
  };

  const drawHeronStrike = (ctx, lane, pal) => {
    const h = lane.hazardState;
    if (!h || h.type !== "heron" || h.phase !== "strike") return;
    const p = clamp(1 - h.timer / Math.max(0.01, h.strikeDuration), 0, 1);
    const x = Math.round(h.dir > 0 ? -46 + p * (W + 92) : W + 46 - p * (W + 92));
    const y = Math.round(lane.y - 19);
    const facing = h.dir > 0 ? 1 : -1;
    const flap = Math.floor(elapsed * 16) % 2;

    // Sweeping shadow on the lane.
    rect(ctx, x - 18, lane.y + 1, 36, 5, "rgba(0,0,0,0.35)");
    rect(ctx, x - 10, lane.y, 20, 7, "rgba(0,0,0,0.25)");

    // Body.
    rect(ctx, x - 12, y, 24, 8, pal.heronBody);
    rect(ctx, x - 8, y - 2, 16, 4, pal.heronBody);
    // Wings.
    if (flap) {
      rect(ctx, x - 10, y - 10, 18, 9, pal.heronWing);
      rect(ctx, x + 2, y - 9, 6, 3, pal.heronBody);
    } else {
      rect(ctx, x - 12, y + 6, 20, 8, pal.heronWing);
      rect(ctx, x + 2, y + 3, 6, 3, pal.heronBody);
    }
    // Neck, head and beak.
    const hx = facing > 0 ? x + 13 : x - 21;
    rect(ctx, hx, y - 5, 8, 7, pal.heronBody);
    rect(ctx, facing > 0 ? hx + 8 : hx - 6, y - 3, 6, 2, pal.heronBeak);
    rect(ctx, facing > 0 ? hx + 4 : hx + 2, y - 4, 2, 2, "#101820");
    // Trailing legs.
    const legx = facing > 0 ? x - 18 : x + 10;
    rect(ctx, legx, y + 7, 8, 1, pal.heronBeak);
    rect(ctx, legx + (facing > 0 ? 6 : 0), y + 8, 2, 2, pal.heronBeak);
  };

  const drawPlayer = (ctx, pal) => {
    if (invuln > 0 && Math.floor(invuln * 24) % 2 === 0) return;
    const cx = Math.round(player.x);
    const squeeze = hopPulse > 0 ? 2 : 0;
    const cy = Math.round(rowCenterY(player.row)) - (hopPulse > 0 ? 1 : 0);

    // Shield bubble.
    if (shieldTime > 0) {
      const pulse = Math.floor(elapsed * 8) % 2;
      rect(ctx, cx - 9, cy - 12, 18, 2, "rgba(184,240,255,0.55)");
      rect(ctx, cx - 11, cy - 10, 2, 20, "rgba(184,240,255,0.55)");
      rect(ctx, cx + 9, cy - 10, 2, 20, "rgba(184,240,255,0.55)");
      rect(ctx, cx - 9, cy + 10, 18, 2, "rgba(184,240,255,0.55)");
      if (pulse) {
        rect(ctx, cx - 7, cy - 11, 4, 1, "#e8fbff");
        rect(ctx, cx + 4, cy + 10, 4, 1, "#e8fbff");
      }
    }

    // Soft shadow.
    rect(ctx, cx - 5, cy + 7, 10, 1, "rgba(0,0,0,0.25)");
    // Hind legs.
    rect(ctx, cx - 6, cy + 4, 3, 4, "#2c6e3f");
    rect(ctx, cx + 3, cy + 4, 3, 4, "#2c6e3f");
    // Body.
    rect(ctx, cx - 5, cy - 2 + squeeze, 10, 8 - squeeze, "#46a85a");
    rect(ctx, cx - 4, cy - 5 + squeeze, 8, 4, "#57bd68");
    rect(ctx, cx - 3, cy - 3 + squeeze, 6, 3, "#8be08c");
    rect(ctx, cx - 4, cy + 2, 8, 3, "#d8e88c");
    rect(ctx, cx - 5, cy + 1, 10, 1, "#2f7e45");
    // Eyes.
    const look = facing >= 0 ? 1 : 0;
    rect(ctx, cx - 4, cy - 8 + squeeze, 3, 3, "#f4fff0");
    rect(ctx, cx + 1, cy - 8 + squeeze, 3, 3, "#f4fff0");
    rect(ctx, cx - 3 + look, cy - 7 + squeeze, 1, 2, "#102018");
    rect(ctx, cx + 2 + look, cy - 7 + squeeze, 1, 2, "#102018");
    // Crest.
    rect(ctx, cx - 2, cy - 9 + squeeze, 1, 1, "#2c6e3f");
    rect(ctx, cx + 1, cy - 9 + squeeze, 1, 1, "#2c6e3f");
    // Mouth.
    rect(ctx, cx - 1, cy + 1, 3, 1, "#1e5532");
    // Front feet paddles.
    rect(ctx, cx - 4, cy + 6, 2, 2, "#2c6e3f");
    rect(ctx, cx + 2, cy + 6, 2, 2, "#2c6e3f");
  };

  const drawBanks = (ctx, def, pal) => {
    // Far bank.
    rect(ctx, 0, FAR_Y, W, ROW_H, pal.farBase);
    rect(ctx, 0, FAR_Y, W, 3, pal.farTop);
    rect(ctx, 0, FAR_Y + ROW_H - 2, W, 2, pal.farEdge);
    for (let k = 0; k < 20; k++) {
      const rx = (k * 37 + 11) % W;
      const rh = 4 + ((k * 5) % 4);
      rect(ctx, rx, FAR_Y + 3, 2, rh, pal.farDetail);
      rect(ctx, rx + 12, FAR_Y + 10 + (k % 3), 1, 4, pal.farLight);
      rect(ctx, (rx + 19) % W, FAR_Y + 16, 3, 1, pal.farEdge);
    }
    // Level-specific far bank accents.
    if (def.id === "lily-run") {
      for (let k = 0; k < 6; k++) {
        const fx = 28 + k * 52;
        rect(ctx, fx, FAR_Y + 12, 3, 3, PICKUP_COLORS.lotusPetal);
        rect(ctx, fx + 1, FAR_Y + 13, 1, 1, PICKUP_COLORS.lotusCenter);
      }
    } else if (def.id === "driftwood-bend") {
      rect(ctx, 14, FAR_Y + 13, 34, 3, pal.logMid);
      rect(ctx, 14, FAR_Y + 13, 34, 1, pal.logHighlight);
      rect(ctx, W - 52, FAR_Y + 15, 36, 3, pal.logMid);
      rect(ctx, W - 52, FAR_Y + 15, 36, 1, pal.logHighlight);
    } else if (def.id === "moonlit-marsh") {
      // Moonlit Marsh: small moon and stars on the far bank band.
      rect(ctx, W - 42, FAR_Y + 5, 8, 8, "#d8e8ff");
      rect(ctx, W - 39, FAR_Y + 4, 6, 10, pal.farBase);
      for (let k = 0; k < 5; k++) {
        rect(ctx, 22 + k * 16, FAR_Y + 6 + (k % 2) * 4, 1, 1, "#e8ecff");
      }
    } else if (def.id === "tidebreak-landing") {
      // Thundermarsh landing: storm clouds, rain and amber lightning.
      for (let k = 0; k < 5; k++) {
        const cx = 22 + k * 58;
        rect(ctx, cx, FAR_Y + 4, 34, 6, pal.farLight);
        rect(ctx, cx + 6, FAR_Y + 2, 22, 3, pal.farEdge);
        rect(ctx, cx + 12, FAR_Y + 9, 14, 2, pal.farDetail);
      }
      for (let k = 0; k < 12; k++) {
        const rx = 10 + ((k * 27 + 5) % 300);
        const ry = FAR_Y + 10 + ((k * 7) % 11);
        rect(ctx, rx, ry, 1, 4, pal.surgeStreak);
      }
      rect(ctx, 268, FAR_Y + 11, 2, 5, "#ffe27a");
      rect(ctx, 270, FAR_Y + 15, 2, 4, "#ffe27a");
      rect(ctx, 266, FAR_Y + 18, 4, 2, "#fff8c8");
    } else if (def.id === "blackwing-toll") {
      // Blackwing Toll: spread-wing heron silhouette + cold storm rain.
      const bx = 66;
      rect(ctx, bx + 12, FAR_Y + 6, 16, 6, pal.heronWing);
      rect(ctx, bx, FAR_Y + 4, 14, 4, pal.heronWing);
      rect(ctx, bx + 26, FAR_Y + 4, 14, 4, pal.heronWing);
      rect(ctx, bx + 16, FAR_Y + 3, 8, 4, pal.heronBody);
      rect(ctx, bx + 18, FAR_Y + 2, 3, 3, pal.heronBeak);
      for (let k = 0; k < 10; k++) {
        const rx = 20 + ((k * 31 + 9) % 280);
        rect(ctx, rx, FAR_Y + 12 + (k % 4) * 2, 1, 3, pal.pikeLight);
      }
      for (let k = 0; k < 4; k++) {
        const cx = 196 + k * 26;
        rect(ctx, cx, FAR_Y + 5, 22, 5, pal.farLight);
        rect(ctx, cx + 5, FAR_Y + 3, 12, 3, pal.farEdge);
      }
    } else if (def.id === "stormcrown-deep") {
      // Stormcrown Deep: electric crown sigil and tempest rain.
      const cx = W - 66;
      rect(ctx, cx - 12, FAR_Y + 17, 24, 3, pal.hudAccent);
      rect(ctx, cx - 8, FAR_Y + 11, 4, 6, pal.hudAccent);
      rect(ctx, cx - 2, FAR_Y + 8, 4, 9, pal.hudAccent);
      rect(ctx, cx + 4, FAR_Y + 11, 4, 6, pal.hudAccent);
      rect(ctx, cx - 1, FAR_Y + 13, 2, 3, "#fff8c8");
      rect(ctx, cx - 6, FAR_Y + 14, 2, 2, "#ffe27a");
      rect(ctx, cx + 4, FAR_Y + 14, 2, 2, "#ffe27a");
      for (let k = 0; k < 14; k++) {
        const rx = 12 + ((k * 29 + 11) % 296);
        const ry = FAR_Y + 9 + ((k * 5) % 12);
        rect(ctx, rx, ry, 1, 4, k % 3 === 0 ? pal.hudAccent : pal.surgeStreak);
      }
      for (let k = 0; k < 5; k++) {
        const clx = 18 + k * 48;
        rect(ctx, clx, FAR_Y + 4, 28, 5, pal.farLight);
        rect(ctx, clx + 6, FAR_Y + 2, 16, 3, pal.farEdge);
      }
    } else if (def.id === "glasswater-gate") {
      // Glasswater Gate: low mirror glints and reeded glass banks.
      for (let k = 0; k < 9; k++) {
        const gx = 14 + ((k * 43 + Math.floor(elapsed * 6 + k) * 3) % 288);
        rect(ctx, gx, FAR_Y + 9 + (k % 4) * 3, 8, 1, pal.farEdge);
        rect(ctx, gx + 2, FAR_Y + 8 + (k % 4) * 3, 2, 1, "#ffffff");
      }
      rect(ctx, 42, FAR_Y + 6, 10, 10, pal.farEdge);
      rect(ctx, 46, FAR_Y + 4, 2, 14, pal.farLight);
      for (let k = 0; k < 5; k++) {
        rect(ctx, 18 + k * 62, FAR_Y + 4, 26, 4, pal.farLight);
        rect(ctx, 24 + k * 62, FAR_Y + 2, 12, 2, pal.farEdge);
      }
    } else if (def.id === "glasswing-gorge") {
      // Glasswing Gorge: twin crystal wings over cold shard rain.
      const bx = 48;
      rect(ctx, bx + 16, FAR_Y + 7, 12, 5, pal.heronBody);
      rect(ctx, bx, FAR_Y + 3, 18, 3, pal.heronWing);
      rect(ctx, bx + 26, FAR_Y + 3, 18, 3, pal.heronWing);
      rect(ctx, bx + 4, FAR_Y + 8, 12, 2, pal.farEdge);
      rect(ctx, bx + 28, FAR_Y + 8, 12, 2, pal.farEdge);
      rect(ctx, bx + 26, FAR_Y + 5, 4, 2, pal.heronBeak);
      for (let k = 0; k < 12; k++) {
        const rx = 18 + ((k * 29 + 7) % 284);
        rect(ctx, rx, FAR_Y + 11 + (k % 3) * 3, 1, 3, k % 2 ? pal.surgeStreak : pal.farEdge);
      }
    } else if (def.id === "prismere-spire") {
      // Prismere Spire: stacked prism pillars refracting the sky.
      for (let k = 0; k < 4; k++) {
        const px = 30 + k * 76;
        const ph = 6 + (k % 2) * 4;
        rect(ctx, px + 5, FAR_Y + 17 - ph, 6, ph, pal.farLight);
        rect(ctx, px + 7, FAR_Y + 15 - ph, 2, ph, "#ffd8ff");
        rect(ctx, px, FAR_Y + 17, 16, 2, pal.hudAccent);
        rect(ctx, px + 2, FAR_Y + 4, 12, 2, k % 2 ? pal.farEdge : pal.surgeStreak);
      }
      for (let k = 0; k < 10; k++) {
        const rx = 12 + ((k * 37 + 9) % 296);
        rect(ctx, rx, FAR_Y + 8 + (k % 4) * 2, 2, 2, k % 3 === 0 ? "#ffd8ff" : pal.farEdge);
      }
    } else if (def.id === "starlit-causeway") {
      // Starlit Causeway: starfield with a bright falling star.
      for (let k = 0; k < 24; k++) {
        const sx = 8 + ((k * 53 + 13) % 304);
        const sy = FAR_Y + 3 + ((k * 17) % 18);
        const tw = Math.floor(elapsed * 4 + k) % 3 === 0;
        rect(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, k % 3 === 0 ? pal.hudAccent : pal.farEdge);
      }
      const fall = (elapsed * 26) % 60;
      rect(ctx, 236 - Math.round(fall * 0.6), FAR_Y + 2 + Math.round(fall * 0.25), 3, 3, "#fff7c2");
      rect(ctx, 230 - Math.round(fall * 0.6), FAR_Y + 3 + Math.round(fall * 0.25), 5, 1, pal.hudAccent);
    } else if (def.id === "blackwing-eclipse") {
      // Blackwing Eclipse: eclipsed moon ringed in amber with spread wings.
      const ex = W - 64;
      rect(ctx, ex - 8, FAR_Y + 8, 20, 10, pal.hudAccent);
      rect(ctx, ex - 5, FAR_Y + 6, 14, 14, pal.hudAccent);
      rect(ctx, ex - 4, FAR_Y + 8, 12, 10, "#1a0e24");
      rect(ctx, ex - 2, FAR_Y + 10, 8, 6, pal.farEdge);
      const bx = 42;
      rect(ctx, bx + 14, FAR_Y + 7, 12, 5, pal.heronBody);
      rect(ctx, bx, FAR_Y + 3, 16, 3, pal.heronWing);
      rect(ctx, bx + 24, FAR_Y + 3, 16, 3, pal.heronWing);
      for (let k = 0; k < 8; k++) {
        const rx = 96 + ((k * 31 + 5) % 140);
        rect(ctx, rx, FAR_Y + 8 + (k % 4) * 2, 1, 3, pal.surgeStreak);
      }
    } else if (def.id === "duskstar-nexus") {
      // Duskstar Nexus: nested star rings around a blooming lotus core.
      const cx = W - 70;
      const cy = FAR_Y + 14;
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2 + elapsed * 0.4;
        const rr = 11 + (k % 2) * 4;
        rect(ctx, Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr * 0.5), 2, 2, k % 2 ? pal.hudAccent : pal.surgeStreak);
      }
      rect(ctx, cx - 3, cy - 3, 6, 6, pal.hudAccent);
      rect(ctx, cx - 1, cy - 5, 2, 10, "#fff7c2");
      rect(ctx, cx - 5, cy - 1, 10, 2, "#fff7c2");
      for (let k = 0; k < 18; k++) {
        const sx = 8 + ((k * 41 + 7) % 304);
        const sy = FAR_Y + 3 + ((k * 13 + Math.floor(elapsed * 3 + k)) % 18);
        rect(ctx, sx, sy, 1, 1, k % 3 === 0 ? pal.hudAccent : pal.farEdge);
      }
    } else {
      for (let k = 0; k < 16; k++) {
        const rx = 10 + ((k * 33 + 7) % 300);
        rect(ctx, rx, FAR_Y + 5 + (k % 6) * 2, 2, 1, pal.farLight);
      }
    }
    // Goal marker.
    rect(ctx, W / 2 - 9, FAR_Y + 6, 2, 12, pal.bankMark);
    rect(ctx, W / 2 + 7, FAR_Y + 6, 2, 12, pal.bankMark);
    rect(ctx, W / 2 - 9, FAR_Y + 6, 18, 2, pal.bankMark);
    rect(ctx, W / 2 - 4, FAR_Y + 10, 8, 4, pal.bankMark);
    if (def.id === "moonlit-marsh") {
      rect(ctx, W / 2 - 2, FAR_Y + 11, 4, 2, "#fff38a");
    } else {
      rect(ctx, W / 2 - 2, FAR_Y + 11, 4, 2, pal.farBase);
    }

    // Bottom start bank.
    rect(ctx, 0, BANK_Y, W, H - BANK_Y, pal.bankBase);
    rect(ctx, 0, BANK_Y, W, 3, pal.bankTop);
    rect(ctx, 0, BANK_Y + 3, W, 2, pal.bankShade);
    for (let k = 0; k < 18; k++) {
      const sx = (k * 41 + 7) % W;
      const sy = BANK_Y + 7 + ((k * 11) % 14);
      rect(ctx, sx, sy, 3, 2, pal.bankTop);
      rect(ctx, (sx + 9) % W, sy + 4, 2, 1, pal.bankLight);
    }
    // Start pad markings.
    rect(ctx, W / 2 - 12, BANK_Y + 17, 24, 2, pal.bankMark);
    rect(ctx, W / 2 - 8, BANK_Y + 13, 16, 2, pal.bankMark);
  };

  const drawHazardWarnings = (ctx, pal) => {
    for (const lane of lanes) {
      const h = lane.hazardState;
      if (!h) continue;
      const laneY = WATER_Y + lane.index * ROW_H;

      if (h.type === "heron" && h.phase === "warn") {
        const p = clamp(1 - h.timer / Math.max(0.01, h.warnDuration), 0, 1);
        const sx = Math.round(h.dir > 0 ? -20 + p * (W + 40) : W + 20 - p * (W + 40));
        rect(ctx, sx - 14, lane.y - 3, 28, 6, "rgba(0,0,0,0.35)");
        rect(ctx, sx - 8, lane.y - 5, 16, 10, "rgba(0,0,0,0.28)");
        if (Math.floor(elapsed * 10) % 2 === 0) {
          text(ctx, "!", 7, lane.y - 5, { color: pal.hudWarn, size: 10, align: "left" });
          text(ctx, "!", W - 7, lane.y - 5, { color: pal.hudWarn, size: 10, align: "right" });
        }
      }

      if (h.type === "pike" && (h.phase === "warn" || h.phase === "strike")) {
        const tx = Math.round(h.targetX);
        if (h.phase === "warn") {
          const p = clamp(1 - h.timer / Math.max(0.01, h.warnDuration), 0, 1);
          const rad = 4 + Math.floor(p * 10);
          rect(ctx, tx - rad, lane.y - 4, rad * 2, 2, pal.pikeLight);
          rect(ctx, tx - rad + 3, lane.y - 5, Math.max(2, rad * 2 - 6), 1, pal.surgeStreak);
          const b = Math.floor(elapsed * 9) % 3;
          rect(ctx, tx - 6, lane.y - 1 - b * 2, 2, 2, pal.pikeLight);
          rect(ctx, tx + 4, lane.y - 3 - ((b + 1) % 3) * 2, 2, 2, pal.pikeLight);
          rect(ctx, tx - 1, lane.y + 2, 3, 5, pal.pikeFin);
          rect(ctx, tx, lane.y - 7, 2, 2, pal.pikeEye);
        } else {
          rect(ctx, tx - 10, lane.y + 5, 20, 2, pal.pikeLight);
          rect(ctx, tx - 6, lane.y + 3, 12, 2, pal.surgeStreak);
        }
      }

      if (h.type === "bolt" && (h.phase === "warn" || h.phase === "strike")) {
        const tx = Math.round(h.targetX);
        const blink = Math.floor(elapsed * 12) % 2 === 0;
        if (h.phase === "warn") {
          const p = clamp(1 - h.timer / Math.max(0.01, h.warnDuration), 0, 1);
          const rad = 5 + Math.floor(p * 8);
          const col = blink ? pal.hudAccent : pal.surgeStreak;
          rect(ctx, tx - rad, laneY + 18, rad * 2, 2, col);
          rect(ctx, tx - rad, laneY + 4, rad * 2, 2, col);
          rect(ctx, tx - rad, laneY + 4, 2, 16, col);
          rect(ctx, tx + rad - 2, laneY + 4, 2, 16, col);
          rect(ctx, tx - 6, laneY - 6, 12, 2, col);
          rect(ctx, tx - 1, laneY - 11, 2, 5, col);
          if (blink) {
            rect(ctx, tx - 2, lane.y, 4, 4, pal.hudAccent);
            rect(ctx, tx, lane.y + 4, 2, 8, pal.hudAccent);
          }
        } else {
          rect(ctx, tx - 12, laneY + 4, 24, 16, "rgba(255,226,122,0.18)");
        }
      }

      if (h.type === "surge" && (h.phase === "warn" || h.phase === "surge")) {
        const active = h.phase === "surge";
        const col = active
          ? pal.surgeStreak
          : Math.floor(elapsed * 8) % 2 === 0
            ? pal.surgeStreak
            : pal.streak;
        const scroll = (elapsed * (active ? 120 : 50) * h.dir) % 56;
        for (let k = 0; k < 5; k++) {
          let ax = (k * 68 + scroll) % (W + 68);
          if (ax < 0) ax += W + 68;
          ax -= 34;
          const x = Math.round(ax);
          if (h.dir > 0) {
            rect(ctx, x, lane.y - 4, 2, 2, col);
            rect(ctx, x + 2, lane.y - 2, 2, 4, col);
            rect(ctx, x, lane.y + 2, 2, 2, col);
          } else {
            rect(ctx, x + 2, lane.y - 4, 2, 2, col);
            rect(ctx, x, lane.y - 2, 2, 4, col);
            rect(ctx, x + 2, lane.y + 2, 2, 2, col);
          }
        }
      }
    }
  };

  const drawWater = (ctx, pal) => {
    for (let i = 0; i < WATER_ROWS; i++) {
      const lane = lanes[i];
      const ly = WATER_Y + i * ROW_H;
      const base = i % 2 === 0 ? pal.waterA : pal.waterB;
      rect(ctx, 0, ly, W, ROW_H, base);
      rect(ctx, 0, ly + ROW_H - 1, W, 1, pal.waterDeep);

      const h = lane.hazardState;
      if (h && h.type === "heron") {
        if (h.phase === "warn") {
          const alpha = Math.floor(elapsed * 10) % 2 === 0 ? 0.18 : 0.28;
          rect(ctx, 0, ly, W, ROW_H, `rgba(0,0,0,${alpha})`);
        } else if (h.phase === "strike") {
          rect(ctx, 0, ly, W, ROW_H, "rgba(0,0,0,0.38)");
        }
      }
      if (h && h.type === "bolt") {
        if (h.phase === "warn") {
          rect(ctx, 0, ly, W, ROW_H, Math.floor(elapsed * 10) % 2 === 0 ? "rgba(255,226,122,0.10)" : "rgba(255,226,122,0.04)");
        } else if (h.phase === "strike") {
          rect(ctx, 0, ly, W, ROW_H, "rgba(255,248,184,0.28)");
        }
      }
      if (h && h.type === "surge" && h.phase === "surge") {
        rect(ctx, 0, ly, W, ROW_H, "rgba(154,215,255,0.10)");
      }

      const speed = lane.curSpeed || lane.speed;
      const surge = h && h.type === "surge" && h.phase === "surge";
      const span = W + 60;
      for (let k = 0; k < 9; k++) {
        let sx =
          (k * 47 +
            lane.phase * 25 +
            lane.dir * elapsed * (lane.speed * 0.65 + (surge ? 82 : 0))) %
          span;
        if (sx < 0) sx += span;
        sx -= 30;
        const sy = ly + 4 + ((k * 7 + i * 5) % (ROW_H - 8));
        rect(
          ctx,
          Math.round(sx),
          sy,
          surge ? 14 : 7,
          1,
          surge ? pal.surgeStreak : pal.streak
        );
      }

      // Surge/tide curls on hazard lanes.
      if (lane.hazard && speed > 0) {
        for (let k = 0; k < 2; k++) {
          const cx = Math.round(
            (((k * 150 + lane.dir * elapsed * 44 + lane.phase * 30) % (W + 20)) + W + 20) %
              (W + 20) -
              10
          );
          rect(ctx, cx, ly + 18, 5, 1, pal.pikeLight);
          rect(ctx, cx + 5, ly + 17, 2, 1, pal.pikeLight);
        }
      }
    }
  };

  const drawWeather = (ctx, def, pal) => {
    if (!def.weather) return;
    const kind = def.weather;
    const waterSpan = WATER_ROWS * ROW_H + 4;

    if (kind === "shimmer" || kind === "glassrain" || kind === "prismstorm") {
      const intense = kind === "prismstorm";
      const count = kind === "glassrain" ? 32 : intense ? 42 : 20;
      for (let k = 0; k < count; k++) {
        const speed = 96 + (k % 5) * 22;
        const span = W + 48;
        let sx = (k * 47 + 9 - elapsed * speed * 0.34) % span;
        if (sx < 0) sx += span;
        sx -= 24;
        const sy = WATER_Y + ((k * 31 + elapsed * speed) % waterSpan);
        const col =
          intense && k % 3 === 0
            ? k % 2
              ? "#ffd8ff"
              : "#a8ffd8"
            : k % 4 === 0
              ? pal.surgeStreak
              : pal.pikeLight;
        rect(ctx, Math.round(sx), Math.round(sy), 1, kind === "shimmer" ? 3 : 4, col);
      }
      for (let k = 0; k < 8; k++) {
        const gx = Math.round((k * 47 + elapsed * (k % 2 ? 14 : -10)) % (W + 20));
        const gy = WATER_Y + 8 + ((k * 23) % (waterSpan - 16));
        const tw = Math.floor(elapsed * 7 + k) % 2 === 0;
        rect(ctx, gx < 0 ? gx + W + 20 : gx, gy, tw ? 7 : 4, 1, pal.surgeStreak);
      }
      const cycle = intense ? 1.9 : 4.4;
      if (elapsed % cycle < 0.09) {
        rect(ctx, 0, FAR_Y, W, H - FAR_Y, intense ? "rgba(255,216,255,0.12)" : "rgba(184,248,255,0.10)");
      }
      return;
    }

    if (kind === "starfall" || kind === "aurora" || kind === "eclipse") {
      if (kind === "aurora") {
        for (let k = 0; k < 3; k++) {
          const baseY = FAR_Y + 4 + k * 6;
          const col = k === 0 ? "rgba(168,255,216,0.20)" : k === 1 ? "rgba(190,170,255,0.18)" : "rgba(255,216,160,0.14)";
          for (let x = 0; x < W; x += 8) {
            const wave = Math.round(Math.sin(x * 0.045 + elapsed * (0.8 + k * 0.25) + k) * 4);
            rect(ctx, x, baseY + wave, 8, 2, col);
          }
        }
        for (let k = 0; k < 18; k++) {
          const sx = (k * 41 + 7 + elapsed * (k % 2 ? 8 : -5)) % (W + 16);
          const sy = WATER_Y + 6 + ((k * 29 + elapsed * (10 + (k % 3) * 4)) % (waterSpan - 12));
          rect(ctx, Math.round(sx < 0 ? sx + W + 16 : sx), Math.round(sy), 1, 2, pal.pikeLight);
        }
        return;
      }
      const eclipse = kind === "eclipse";
      const count = eclipse ? 34 : 28;
      for (let k = 0; k < count; k++) {
        const speed = 72 + (k % 5) * 26;
        const span = W + 64;
        let sx = (k * 59 + 13 - elapsed * speed * 0.42) % span;
        if (sx < 0) sx += span;
        sx -= 32;
        const sy = WATER_Y + ((k * 27 + elapsed * speed * 1.35) % waterSpan);
        const len = k % 3 === 0 ? 7 : 4;
        const col = eclipse
          ? k % 4 === 0
            ? pal.hudAccent
            : pal.pikeLight
          : k % 3 === 0
            ? "#ffe6a8"
            : k % 3 === 1
              ? "#b8b0ff"
              : pal.surgeStreak;
        rect(ctx, Math.round(sx), Math.round(sy), 1, len, col);
        if (k % 4 === 0) rect(ctx, Math.round(sx) - 1, Math.round(sy) + len, 3, 1, col);
      }
      if (eclipse) {
        rect(ctx, 0, FAR_Y, W, WATER_Y + WATER_ROWS * ROW_H - FAR_Y, "rgba(6,8,22,0.22)");
        if (elapsed % 2.6 < 0.12) {
          rect(ctx, 0, FAR_Y, W, H - FAR_Y, "rgba(255,233,168,0.10)");
        }
      }
      return;
    }

    const intense = kind === "tempest";
    const count = intense ? 44 : 26;
    for (let k = 0; k < count; k++) {
      const speed = 105 + (k % 5) * 24;
      const span = W + 48;
      let sx = (k * 53 + 11 - elapsed * speed * 0.32) % span;
      if (sx < 0) sx += span;
      sx -= 24;
      const sy = WATER_Y + ((k * 29 + elapsed * speed) % waterSpan);
      rect(ctx, Math.round(sx), Math.round(sy), 1, intense ? 5 : 4, k % 4 === 0 ? pal.surgeStreak : pal.pikeLight);
    }
    const cycle = intense ? 2.3 : 4.1;
    if (elapsed % cycle < 0.09) {
      rect(ctx, 0, FAR_Y, W, H - FAR_Y, "rgba(224,238,255,0.10)");
    }
  };

  const drawRipplePulse = (ctx, pal) => {
    if (ripplePulse <= 0) return;
    const p = clamp(1 - ripplePulse / RIPPLE_PULSE_DURATION, 0, 1);
    const rad = Math.round(7 + p * 30);
    const cx = Math.round(player.x);
    const cy = Math.round(rowCenterY(player.row));
    const col = p < 0.55 ? "#bff8ff" : pal.hudAccent;
    const seg = 5;
    rect(ctx, cx - rad, cy - 1, seg, 2, col);
    rect(ctx, cx + rad - seg, cy - 1, seg, 2, col);
    rect(ctx, cx - 1, cy - rad, 2, seg, col);
    rect(ctx, cx - 1, cy + rad - seg, 2, seg, col);
    const r2 = Math.round(rad * 0.65);
    rect(ctx, cx - r2, cy - 1, 3, 2, col);
    rect(ctx, cx + r2 - 3, cy - 1, 3, 2, col);
    rect(ctx, cx - 1, cy - r2, 2, 3, col);
    rect(ctx, cx - 1, cy + r2 - 3, 2, 3, col);
  };

  const drawEchoPulse = (ctx, pal) => {
    if (echoPulse <= 0) return;
    const p = clamp(1 - echoPulse / ECHO_PULSE_DURATION, 0, 1);
    const cx = Math.round(player.x);
    const cy = Math.round(rowCenterY(player.row));
    for (let ring = 0; ring < 2; ring++) {
      const rad = Math.round(10 + p * (34 + ring * 18));
      const col = ring === 0 ? "#d8ffff" : p < 0.5 ? "#b8f8ff" : pal.hudAccent;
      const dash = 6;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + p * 0.6 + ring * 0.2;
        rect(
          ctx,
          Math.round(cx + Math.cos(a) * rad) - 1,
          Math.round(cy + Math.sin(a) * rad * 0.72) - 1,
          dash,
          dash,
          col
        );
      }
    }
  };

  const drawHitParticles = (ctx, beat) => {
    if (!beat || !beat.fx) return;
    const t = beat.age;
    const fx = beat.fx;
    for (const p of fx.particles) {
      const x = Math.round(fx.x + p.vx * t);
      const y = Math.round(fx.y + p.vy * t + 0.5 * p.gravity * t * t);
      if (x < 0 || x > W || y < HUD_H || y > H) continue;
      if (p.shape === "feather") {
        const wob = Math.round(Math.sin(t * 9 + p.phase) * 2);
        rect(ctx, x - 3, y + wob, 5, 2, p.color);
        rect(ctx, x + 1, y - 1 + wob, 4, 2, p.color);
        rect(ctx, x - 4, y + 1 + wob, 2, 1, "#ffffff");
      } else {
        rect(ctx, x, y, p.size, p.size, p.color);
      }
    }
  };

  const drawHitBeatOverlay = (ctx, pal) => {
    if (!hitBeat) return;
    const beat = hitBeat;
    const age = beat.age;
    if (age < HIT_STOP_DURATION) {
      const fade = 1 - age / HIT_STOP_DURATION;
      const flashCol =
        beat.kind === "bolt" || beat.kind === "storm"
          ? "255,243,138"
          : beat.kind === "water" || beat.kind === "pike"
            ? "184,240,255"
            : "255,176,122";
      rect(ctx, 0, 0, W, H, `rgba(${flashCol},${(0.34 * fade).toFixed(3)})`);
    }
    drawHitParticles(ctx, beat);

    const callout = beat.callout;
    const panelW = Math.min(W - 16, Math.max(150, callout.length * 5.6 + 18));
    const panelX = W / 2 - panelW / 2;
    const panelY = 88;
    const panelH = beat.final && beat.detail ? 44 : 28;
    rect(ctx, panelX, panelY, panelW, panelH, "rgba(5,12,18,0.90)");
    rect(ctx, panelX, panelY, panelW, 2, pal.hudWarn);
    rect(ctx, panelX, panelY + panelH - 2, panelW, 2, pal.hudWarn);
    text(ctx, callout, W / 2, panelY + 7, {
      color: pal.hudText,
      size: 9,
      align: "center",
    });
    if (beat.final && beat.detail) {
      const detail =
        beat.detail.length > 56 ? `${beat.detail.slice(0, 55)}...` : beat.detail;
      text(ctx, detail, W / 2, panelY + 24, {
        color: pal.hudDim,
        size: 6,
        align: "center",
      });
    } else {
      text(ctx, "PIP GETS BACK UP...", W / 2, panelY + 18, {
        color: pal.hudDim,
        size: 5,
        align: "center",
      });
    }
  };

  const drawClearPrepFx = (ctx, pal, currentBanner) => {
    if (!currentBanner || currentBanner.kind !== "clear" || !(currentBanner.delay > 0)) return;
    const p = clamp(1 - currentBanner.delay / CLEAR_PRE_DELAY, 0, 1);
    const cx = W / 2;
    const cy = FAR_Y + 13;
    const rad = Math.round(6 + p * 32);
    rect(ctx, cx - rad, cy - 1, 6, 2, pal.hudAccent);
    rect(ctx, cx + rad - 6, cy - 1, 6, 2, pal.hudAccent);
    rect(ctx, cx - 1, cy - rad, 2, 6, pal.hudAccent);
    rect(ctx, cx - 1, cy + rad - 6, 2, 6, pal.hudAccent);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + p * 0.8;
      const rr = 8 + p * 22 + (k % 3) * 4;
      rect(
        ctx,
        Math.round(cx + Math.cos(a) * rr),
        Math.round(cy + Math.sin(a) * rr * 0.55),
        2,
        2,
        k % 2 ? pal.hudAccent : "#fff7c2"
      );
    }
    text(ctx, "CROSSING COMPLETE!", W / 2, cy + 24, {
      color: pal.hudText,
      size: 8,
      align: "center",
    });
  };

  const drawCompleteBeatOverlay = (ctx, pal) => {
    if (!completeBeat) return;
    const beat = completeBeat;
    const age = beat.age;
    const progress = clamp(age / Math.max(0.01, beat.duration), 0, 1);

    // The tempest veil lifts and warm light breaks across Thundermarsh.
    rect(ctx, 0, 0, W, H, `rgba(10,18,36,${(0.30 * (1 - progress)).toFixed(3)})`);
    if (progress > 0.12) {
      const light = 0.10 * Math.sin(Math.PI * clamp((progress - 0.12) / 0.88, 0, 1));
      rect(ctx, 0, 0, W, H, `rgba(255,226,122,${light.toFixed(3)})`);
    }

    // Reward lotus bloom over the far bank.
    const bloom = clamp(age / 1.2, 0, 1);
    const lx = W / 2;
    const ly = 34;
    const bloomCols = beat.rewardColors || ["#ff8fb3", "#ffd1e0", "#ffe27a"];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      const r = 3 + bloom * 11;
      const px = Math.round(lx + Math.cos(a) * r);
      const py = Math.round(ly + Math.sin(a) * r * 0.62);
      rect(ctx, px - 2, py - 1, 4, 2, k % 2 ? bloomCols[0] : bloomCols[1]);
      rect(ctx, px - 1, py - 2, 2, 4, k % 2 ? bloomCols[2] : bloomCols[1]);
    }
    rect(ctx, lx - 2, ly - 2, 4, 4, "#ffe27a");
    if (Math.floor(age * 6) % 2 === 0) {
      rect(ctx, lx - 8, ly - 12, 2, 2, "#fff7c2");
      rect(ctx, lx + 7, ly - 10, 2, 2, "#fff7c2");
    }

    // Drifting petals and embers.
    for (const pt of beat.particles) {
      const t = age - pt.delay;
      if (t <= 0 || t >= pt.life) continue;
      const fade = clamp(1 - t / pt.life, 0, 1);
      const x = Math.round(pt.x + pt.vx * t);
      const y = Math.round(pt.y + pt.vy * t + 8 * t * t);
      if (x < 0 || x > W || y < HUD_H || y > H) continue;
      if (pt.petal) {
        rect(ctx, x - 3, y, 6, 2, pt.color);
        rect(ctx, x - 1, y - 2, 2, 4, pt.color);
      } else if (fade > 0.2) {
        rect(ctx, x, y, pt.size, pt.size, pt.color);
      }
    }

    // Completion card.
    rect(ctx, 0, 0, W, H, "rgba(4,8,14,0.28)");
    rect(ctx, 18, 60, W - 36, 112, "rgba(5,12,18,0.92)");
    rect(ctx, 18, 60, W - 36, 2, pal.hudAccent);
    rect(ctx, 18, 170, W - 36, 2, pal.hudAccent);
    rect(ctx, 20, 62, 2, 106, pal.hudLine);
    rect(ctx, W - 22, 62, 2, 106, pal.hudLine);
    text(ctx, beat.kicker, W / 2, 66, {
      color: pal.hudAccent,
      size: 7,
      align: "center",
    });
    text(ctx, beat.title, W / 2, 76, {
      color: pal.hudText,
      size: 12,
      align: "center",
    });
    text(ctx, beat.subtitle, W / 2, 93, {
      color: pal.hudDim,
      size: 7,
      align: "center",
    });
    rect(ctx, 70, 103, W - 140, 1, pal.hudLine);
    const lines = beat.lines || [];
    for (let i = 0; i < lines.length && i < 3; i++) {
      text(ctx, lines[i], W / 2, 108 + i * 11, {
        color: i === lines.length - 1 ? pal.hudAccent : "#e8e6c8",
        size: 7,
        align: "center",
      });
    }
    const barProgress = clamp(1 - beat.timer / Math.max(0.01, beat.duration), 0, 1);
    rect(ctx, 66, 146, W - 132, 4, pal.hudLine);
    rect(ctx, 66, 146, Math.round((W - 132) * barProgress), 4, pal.hudAccent);
    if (age >= beat.skipDelay) {
      text(ctx, "A / B SKIP", W / 2, 154, {
        color: "#fff7c2",
        size: 6,
        align: "center",
      });
    } else {
      text(ctx, beat.rewardCaption || "THE STORM BREAKS...", W / 2, 154, {
        color: pal.hudDim,
        size: 6,
        align: "center",
      });
    }
  };

  const drawPlayfield = (ctx) => {
    const def = LEVELS[level - 1];
    const pal = def.palette;

    clear(ctx, pal.waterDeep);
    drawWater(ctx, pal);
    drawBanks(ctx, def, pal);

    // Platforms and pickups.
    for (const lane of lanes) {
      for (const p of lane.platforms) {
        if (p.type === "log") {
          drawLog(ctx, p.x, lane.y, p.w, pal, p.thorny);
        } else if (p.type === "turtle") {
          drawTurtle(ctx, p.x, lane.y, p.w, pal, lane.dir);
        } else if (p.type === "glass") {
          drawGlassRaft(ctx, p.x, lane.y, p.w, pal, lane.index + p.x * 0.02);
        } else {
          drawLeaf(ctx, p.x, lane.y, p.w, pal, lane.index + p.x * 0.02);
        }
        if (p.pickup && !p.pickup.collected) {
          if (echoFreeze > 0) {
            const pcx = Math.round(p.x + p.w / 2);
            const pcy = Math.round(lane.y - 12);
            rect(ctx, pcx - 7, pcy - 1, 14, 1, "#ffffff");
            rect(ctx, pcx - 7, pcy + 1, 14, 1, "#ffffff");
          }
          drawPickup(ctx, p.pickup, p.x + p.w / 2, lane.y - 12);
        }
      }
    }

    drawHazardWarnings(ctx, pal);
    for (const lane of lanes) drawPikeStrike(ctx, lane, pal);
    drawPlayer(ctx, pal);
    drawRipplePulse(ctx, pal);
    drawEchoPulse(ctx, pal);
    for (const lane of lanes) drawBoltStrike(ctx, lane, pal);
    for (const lane of lanes) drawHeronStrike(ctx, lane, pal);
    drawWeather(ctx, def, pal);

    // Level ambient motes.
    const moteCount = level === 3 ? 10 : 5;
    for (let k = 0; k < moteCount; k++) {
      const mx = Math.round((k * 73 + 19 + lanePhaseForAmbient(k) + elapsed * (k % 2 ? 5 : -4)) % W);
      const wrappedX = mx < 0 ? mx + W : mx;
      const my = WATER_Y + 8 + ((k * 29 + Math.floor(elapsed * 8 + k) % 9) % (WATER_ROWS * ROW_H - 16));
      const twinkle = Math.floor(elapsed * 5 + k) % 2 === 0;
      rect(ctx, wrappedX, my, twinkle ? 2 : 1, twinkle ? 2 : 1, pal.ambient);
    }

    // Floating pickup / score feedback.
    for (const f of floaters) {
      const age = 1 - f.life / f.maxLife;
      const fy = Math.round(f.y - age * 14);
      text(ctx, f.text, f.x, fy, { color: f.color, size: 7, align: "center" });
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, pal.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, pal.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, pal.hudAccent);

    text(ctx, `SCORE ${score}`, 6, 4, { color: pal.hudText, size: 8, align: "left" });
    text(ctx, `${def.world}-${def.stage} ${levelName.toUpperCase()}`, W / 2, 4, {
      color: pal.hudAccent,
      size: 8,
      align: "center",
    });
    const urgent = timeLeft <= 10;
    text(ctx, `TIME ${Math.ceil(timeLeft)}`, W - 6, 4, {
      color: urgent ? pal.hudWarn : pal.hudText,
      size: 8,
      align: "right",
    });
    let crossLabel = `CROSS ${crossings}/${quota}`;
    const rivalName = def.rivalName || def.bossName || "";
    if (rivalName) {
      const shortRival = rivalName.split(" ").pop().toUpperCase();
      crossLabel += `  ${shortRival} ${rivalHp}/${rivalMaxHp}`;
      if (bossPhaseCount > 1) crossLabel += ` P${bossPhase}/${bossPhaseCount}`;
    }
    text(ctx, crossLabel, 6, 13, {
      color: rivalEnraged ? pal.hudWarn : pal.hudAccent,
      size: 7,
      align: "left",
    });

    let status = "";
    if (shieldTime > 0) status += `SHIELD ${Math.ceil(shieldTime)}s`;
    if (mult > 1) {
      if (status) status += "  ";
      status += `x${mult} LOTUS`;
    }
    if (status) {
      text(ctx, status, W / 2, 13, { color: pal.hudText, size: 7, align: "center" });
    }

    const heartStart = W - 10 - lives * 10;
    for (let i = 0; i < lives; i++) {
      drawHeart(ctx, heartStart + i * 10, 12, pal.heart);
    }

    if (urgent && state === "playing" && Math.floor(elapsed * 4) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, pal.hudWarn);
    }

    // B Ripple and A Echo readiness markers on the start bank.
    const rippleReady = rippleCooldown <= 0;
    rect(ctx, 4, BANK_Y + 2, 76, 9, "rgba(0,0,0,0.42)");
    text(
      ctx,
      rippleReady ? "B RIPPLE READY" : `B RIPPLE ${rippleCooldown.toFixed(1)}s`,
      8,
      BANK_Y + 4,
      { color: rippleReady ? pal.hudAccent : pal.hudDim, size: 6, align: "left" }
    );
    const echoReady = echoCooldown <= 0;
    rect(ctx, 84, BANK_Y + 2, 72, 9, "rgba(0,0,0,0.42)");
    text(
      ctx,
      echoFreeze > 0
        ? `A ECHO ${echoFreeze.toFixed(1)}s`
        : echoReady
          ? "A ECHO READY"
          : `A ECHO ${echoCooldown.toFixed(1)}s`,
      88,
      BANK_Y + 4,
      { color: echoFreeze > 0 || echoReady ? pal.hudAccent : pal.hudDim, size: 6, align: "left" }
    );
    text(ctx, `CYCLE ${cycle}`, W - 6, BANK_Y + 4, {
      color: pal.hudText,
      size: 6,
      align: "right",
    });

    if (flashTime > 0 && state === "playing" && flashText) {
      const plateW = Math.min(W - 12, Math.max(80, flashText.length * 5 + 12));
      rect(ctx, W / 2 - plateW / 2, BANK_Y + 13, plateW, 11, "rgba(0,0,0,0.45)");
      text(ctx, flashText, W / 2, BANK_Y + 15, { color: flashColor, size: 7, align: "center" });
    }

    if (banner && banner.timer > 0 && state === "playing") {
      drawClearPrepFx(ctx, pal, banner);
    }
    if (hitBeat && state === "playing") {
      drawHitBeatOverlay(ctx, pal);
    }
    if (completeBeat && state === "playing") {
      drawCompleteBeatOverlay(ctx, pal);
    }

    // Stage intro / clear / story card banner.
    if (
      banner &&
      banner.timer > 0 &&
      !(banner.delay > 0) &&
      state === "playing"
    ) {
      rect(ctx, 0, 0, W, H, "rgba(4,8,14,0.32)");
      rect(ctx, 18, 60, W - 36, 112, "rgba(5,12,18,0.90)");
      rect(ctx, 18, 60, W - 36, 2, pal.hudAccent);
      rect(ctx, 18, 170, W - 36, 2, pal.hudAccent);
      rect(ctx, 20, 62, 2, 106, pal.hudLine);
      rect(ctx, W - 22, 62, 2, 106, pal.hudLine);
      text(ctx, banner.kicker, W / 2, 66, { color: pal.hudAccent, size: 7, align: "center" });
      text(ctx, banner.title, W / 2, 77, { color: pal.hudText, size: 13, align: "center" });
      text(ctx, banner.subtitle, W / 2, 94, { color: pal.hudDim, size: 7, align: "center" });
      rect(ctx, 70, 104, W - 140, 1, pal.hudLine);
      const lines = banner.lines || [];
      for (let i = 0; i < lines.length && i < 3; i++) {
        text(ctx, lines[i], W / 2, 109 + i * 11, {
          color: i === lines.length - 1 ? pal.hudAccent : "#e8e6c8",
          size: 7,
          align: "center",
        });
      }
      const progress = clamp((banner.age || 0) / Math.max(0.01, banner.duration), 0, 1);
      rect(ctx, 66, 146, W - 132, 4, pal.hudLine);
      rect(ctx, 66, 146, Math.round((W - 132) * progress), 4, pal.hudAccent);
      if (banner.skippable) {
        const skipLabel =
          banner.kind === "clear" ? "A / B SKIP" : "A / B / X / D-PAD SKIP";
        text(ctx, skipLabel, W / 2, 154, {
          color: pal.hudDim,
          size: 6,
          align: "center",
        });
      }
    }

    if (state === "over") {
      rect(ctx, 0, 0, W, H, "rgba(4,8,14,0.58)");
      rect(ctx, 0, 86, W, 62, "rgba(5,12,18,0.86)");
      rect(ctx, 0, 86, W, 2, pal.hudWarn);
      rect(ctx, 0, 146, W, 2, pal.hudWarn);
      text(ctx, "MARSH CLAIMS PIP", W / 2, 94, { color: pal.hudWarn, size: 14, align: "center" });
      text(ctx, overReason || message, W / 2, 116, { color: pal.hudText, size: 7, align: "center" });
      text(ctx, `SCORE ${score}  -  STAGE ${def.world}-${def.stage}`, W / 2, 132, {
        color: pal.hudDim,
        size: 7,
        align: "center",
      });
    }
  };

  // Deterministic ambient offset helper (keeps the ambient motes spread out).
  function lanePhaseForAmbient(k) {
    return ((k * 31) % 23) + 5;
  }

  // -------------------------------------------------------------------------
  // Title screen

  const drawTitle = (ctx) => {
    const t = elapsed;
    clear(ctx, "#081c24");

    // Sky bands from sunlit marsh to moonlight.
    rect(ctx, 0, 0, W, 42, "#081c24");
    rect(ctx, 0, 42, W, 30, "#0c2b31");
    rect(ctx, 0, 72, W, 26, "#113c3c");
    rect(ctx, 0, 98, W, 22, "#175048");
    rect(ctx, 0, 120, W, 32, "#0e3d4a");
    rect(ctx, 0, 152, W, H - 152, "#092a33");

    // Sun on the left, crescent moon on the right.
    rect(ctx, 40, 94, 28, 12, "#ffb45a");
    rect(ctx, 34, 100, 40, 8, "#ffb45a");
    rect(ctx, 42, 96, 24, 6, "#ffd27a");
    rect(ctx, 48, 98, 12, 2, "#ffe9a8");
    rect(ctx, 250, 30, 14, 14, "#d8e8ff");
    rect(ctx, 253, 29, 10, 16, "#0c2b31");
    for (let k = 0; k < 8; k++) {
      const sx = 212 + ((k * 37) % 96);
      const sy = 12 + ((k * 19) % 46);
      if (Math.floor(t * 2 + k) % 4 !== 0) rect(ctx, sx, sy, 1, 1, "#c8d8f0");
    }

    // Distant banks and reeds.
    for (let k = 0; k < 12; k++) {
      const bx = k * 28 - 6;
      const bh = 5 + ((k * 7) % 7);
      rect(ctx, bx, 118 - bh, 20, bh, "#0b2f36");
    }
    for (let k = 0; k < 9; k++) {
      const rx = 8 + k * 37;
      rect(ctx, rx, 108, 2, 16, "#1d5a4a");
      rect(ctx, rx - 2, 112, 2, 2, "#1d5a4a");
      rect(ctx, rx + 2, 116, 2, 2, "#1d5a4a");
    }

    // Water ripples.
    for (let k = 0; k < 16; k++) {
      const span = W + 30;
      let rx = (k * 29 + t * (k % 2 === 0 ? 9 : -6)) % span;
      if (rx < 0) rx += span;
      rx -= 15;
      const ry = 124 + ((k * 11) % 27);
      rect(ctx, Math.round(rx), ry, k % 3 === 0 ? 12 : 8, 1, k % 4 === 0 ? "#3f8a86" : "#1d5f6a");
    }

    // Lily pads and Pip.
    drawLeaf(ctx, 198, 137, 62, DAY_PALETTE, 2);
    drawLeaf(ctx, 44, 143, 42, DAY_PALETTE, 5);
    drawLeaf(ctx, 118, 147, 34, DAY_PALETTE, 7);
    const pipBob = Math.round(Math.sin(t * 2.4) * 1);
    drawPixelArt(ctx, PIP_TITLE_ART, PIP_TITLE_PALETTE, 214, 103 + pipBob, 2);

    // Fireflies drifting over the marsh.
    for (let k = 0; k < 10; k++) {
      const fx = 24 + ((k * 67 + Math.sin(t * 1.1 + k) * 16) % 270);
      const fy = 92 + ((k * 23 + Math.cos(t * 1.4 + k * 2) * 10) % 56);
      const glow = Math.floor(t * 6 + k) % 2 === 0;
      rect(ctx, Math.round(fx) - 1, Math.round(fy) - 1, 4, 4, "rgba(255,243,138,0.28)");
      rect(ctx, Math.round(fx), Math.round(fy), 2, 2, glow ? "#fff38a" : "#c8ff7a");
    }

    // Title logo.
    if (LOGO_MARSH.length > 0) {
      drawPixelArt(ctx, LOGO_MARSH, { "#": "#071712" }, 89, 8, 5);
      drawPixelArt(ctx, LOGO_MARSH, { "#": "#f4e6a8" }, 87, 6, 5);
    }
    if (LOGO_CROSSING.length > 0) {
      drawPixelArt(ctx, LOGO_CROSSING, { "#": "#071712" }, 91, 44, 3);
      drawPixelArt(ctx, LOGO_CROSSING, { "#": "#b8f0c8" }, 89, 42, 3);
    }

    text(ctx, "PIP'S JOURNEY ACROSS FOUR MARSH WORLDS TO DUSKSTAR NEXUS", W / 2, 64, {
      color: "#d8e88c",
      size: 7,
      align: "center",
    });
    text(ctx, "12 STAGES  |  SUNMARSH - THUNDERMARSH - GLASSWATER - DUSKSTAR", W / 2, 75, {
      color: "#9ff0ff",
      size: 6,
      align: "center",
    });
    text(ctx, `${tierLabelForCycle(cycle)}  |  CYCLE ${cycle}  |  A ECHO  |  B RIPPLE`, W / 2, 86, {
      color: cycle > 1 ? "#ffe27a" : "#a8e6a0",
      size: 6,
      align: "center",
    });

    // Tier selector: EASY / MEDIUM / PRO+ / ASCEND with progress state.
    const tierPanelY = 95;
    const nextAscendCycle = ascendStartCycle(progress);
    rect(ctx, 14, tierPanelY, W - 28, 38, "rgba(5,14,18,0.66)");
    rect(ctx, 14, tierPanelY, W - 28, 1, "#2c5f66");
    rect(ctx, 14, tierPanelY + 37, W - 28, 1, "#2c5f66");
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, progress);
      const cleared = progress.cleared.includes(key);
      const selected = key === selectedTierKey;
      const tx = 17 + i * 72;
      rect(ctx, tx, tierPanelY + 3, 70, 32, selected ? "#23443a" : "#0d252d");
      rect(ctx, tx, tierPanelY + 3, 70, 1, selected ? "#ffe27a" : unlocked ? "#3f6f78" : "#22383f");
      const tierTitle = key === "ascend" ? `ASCEND ${nextAscendCycle}` : tier.name;
      text(ctx, tierTitle, tx + 35, tierPanelY + 7, {
        color: selected ? "#ffe27a" : unlocked ? "#d8f0d0" : "#6c8188",
        size: key === "ascend" ? 6 : 7,
        align: "center",
      });
      let status = "LOCKED";
      let statusColor = "#6c8188";
      if (unlocked) {
        if (key === "ascend") {
          status = progress.highestAscend > 0 ? `∞ ${progress.highestAscend}` : "OPEN";
          statusColor = "#9ff0ff";
        } else if (cleared) {
          status = "★ CLEARED";
          statusColor = "#ffe27a";
        } else {
          status = "☆ OPEN";
          statusColor = "#a8e6a0";
        }
      }
      text(ctx, status, tx + 35, tierPanelY + 19, {
        color: statusColor,
        size: 6,
        align: "center",
      });
    }

    // Story panel.
    rect(ctx, 14, 136, W - 28, 42, "rgba(5,14,18,0.58)");
    rect(ctx, 14, 136, W - 28, 1, "#2c5f66");
    rect(ctx, 14, 177, W - 28, 1, "#2c5f66");
    text(ctx, "Pip the frog crosses Sunmarsh, stormy Thundermarsh,", W / 2, 141, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });
    text(ctx, "mirror-bright Glasswater and twilight Duskstar Fen.", W / 2, 152, {
      color: "#e8e6c8",
      size: 7,
      align: "center",
    });
    text(ctx, "A Echo pauses hazards; B Ripple parries. D-pad alone clears!", W / 2, 163, {
      color: "#e8e6c8",
      size: 7,
      align: "center",
    });

    text(ctx, "D-PAD HOP   A ECHO   B RIPPLE   START PAUSE", W / 2, 183, {
      color: "#a8e6a0",
      size: 7,
      align: "center",
    });

    const pulse = Math.floor(t * 2) % 2 === 0;
    if (titleCheckpoint) {
      const cpCfg = LEVELS[titleCheckpoint.level - 1];
      const continueFeasible = canContinueCheckpoint();
      const contSel = continueFeasible && titleChoice === "continue";
      rect(ctx, 24, 195, 134, 14, contSel ? "#2c3a24" : "#101820");
      rect(ctx, 24, 195, 134, 1, contSel ? "#ffe27a" : "#33566a");
      rect(ctx, 162, 195, 134, 14, !contSel ? "#2c3a24" : "#101820");
      rect(ctx, 162, 195, 134, 1, !contSel ? "#ffe27a" : "#33566a");
      text(ctx, `CONTINUE ${cpCfg.world}-${cpCfg.stage} ${cpCfg.name.toUpperCase()}`, 91, 199, {
        color: contSel ? "#ffe27a" : continueFeasible ? "#7fa4b0" : "#4e6470",
        size: 6,
        align: "center",
      });
      text(ctx, "NEW RUN", 229, 199, {
        color: !contSel ? "#ffe27a" : "#7fa4b0",
        size: 7,
        align: "center",
      });
      text(ctx, "LEFT/RIGHT TIER  |  X / Y CONTINUE-NEW  |  A START", W / 2, 216, {
        color: pulse ? "#ffe27a" : "#a8e6a0",
        size: 6,
        align: "center",
      });
    } else {
      rect(ctx, 88, 196, 144, 26, "rgba(5,14,18,0.82)");
      rect(ctx, 88, 196, 144, 1, "#a8e6a0");
      rect(ctx, 88, 221, 144, 1, "#a8e6a0");
      rect(ctx, 88, 196, 1, 26, "#a8e6a0");
      rect(ctx, 231, 196, 1, 26, "#a8e6a0");
      text(ctx, "PRESS A / START", W / 2, 205, {
        color: pulse ? "#fff7c2" : "#ffe27a",
        size: 11,
        align: "center",
      });
      text(ctx, "LEFT/RIGHT TIER", W / 2, 216, {
        color: pulse ? "#ffe27a" : "#a8e6a0",
        size: 6,
        align: "center",
      });
    }
  };

  // -------------------------------------------------------------------------
  // Ending / win screen

  const drawEnding = (ctx) => {
    const t = elapsed;
    clear(ctx, "#081226");
    rect(ctx, 0, 0, W, 64, "#0a1430");
    rect(ctx, 0, 64, W, 48, "#0d1c3a");
    rect(ctx, 0, 112, W, 34, "#122a48");
    rect(ctx, 0, 146, W, 44, "#0e3140");
    rect(ctx, 0, 190, W, H - 190, "#1a2a46");

    // Moon and stars.
    rect(ctx, 262, 106, 18, 18, "#d8e8ff");
    rect(ctx, 266, 104, 14, 22, "#122a48");
    for (let k = 0; k < 18; k++) {
      const sx = 14 + ((k * 47) % 292);
      const sy = 94 + ((k * 19) % 54);
      rect(ctx, sx, sy, 1, 1, k % 2 === 0 ? "#c8d8f0" : "#8a9cd0");
    }

    // Grove silhouette.
    for (let k = 0; k < 16; k++) {
      const tx = k * 22 - 8;
      const th = 12 + ((k * 11) % 18);
      rect(ctx, tx, 152 - th, 14, th, "#132c3a");
      rect(ctx, tx + 3, 152 - th - 5, 8, 6, "#132c3a");
    }

    // Water and lily pads.
    for (let k = 0; k < 12; k++) {
      const rx = (k * 31 + t * 6) % W;
      const ry = 158 + ((k * 9) % 28);
      rect(ctx, Math.round(rx), ry, 10, 1, "#2a5a70");
    }
    drawLeaf(ctx, 146, 178, 50, NIGHT_PALETTE, 3);
    drawLeaf(ctx, 36, 184, 38, NIGHT_PALETTE, 6);

    // Pip on the Moonlit Grove bank.
    drawPixelArt(ctx, PIP_TITLE_ART, PIP_TITLE_PALETTE, 42, 196, 2);

    // Fireflies.
    for (let k = 0; k < 12; k++) {
      const fx = 90 + ((k * 53 + Math.sin(t * 1.3 + k) * 14) % 210);
      const fy = 108 + ((k * 17 + Math.cos(t * 1.5 + k) * 8) % 68);
      const glow = Math.floor(t * 6 + k) % 2 === 0;
      rect(ctx, Math.round(fx), Math.round(fy), 2, 2, glow ? "#fff38a" : "#c8ff7a");
    }

    // Campaign epilogue panel (World 4 clear / reward / next-cycle hook).
    rect(ctx, 20, 9, W - 40, 94, "rgba(6,10,24,0.84)");
    rect(ctx, 20, 9, W - 40, 2, "#ffe9a8");
    rect(ctx, 20, 101, W - 40, 2, "#ffe9a8");
    rect(ctx, 20, 9, 2, 94, "#ffe9a8");
    rect(ctx, W - 22, 9, 2, 94, "#ffe9a8");
    text(ctx, "DUSKSTAR NEXUS RESTORED", W / 2, 16, { color: "#f4f8ff", size: 13, align: "center" });
    text(ctx, `CAMPAIGN COMPLETE - CYCLE ${cycle}`, W / 2, 34, { color: "#ffe9a8", size: 8, align: "center" });
    text(ctx, "Pip defeats Duskmaw Nyxara and claims the Duskstar Lotus.", W / 2, 48, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });
    text(ctx, "EPILOGUE: Sunmarsh, Thundermarsh, Glasswater and Duskstar Fen", W / 2, 60, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });
    text(ctx, "sing as one. Pip's Warden light returns to Moonlit Grove.", W / 2, 72, {
      color: "#e8e6c8",
      size: 7,
      align: "center",
    });
    text(ctx, `REWARD: DUSKSTAR LOTUS  |  LIVES ${lives}  |  FINAL SCORE ${score}`, W / 2, 88, {
      color: "#ffe27a",
      size: 6,
      align: "center",
    });

    text(ctx, `CYCLE ${cycle} CLEAR - NEXT: CYCLE ${nextCycle(cycle)} AT 1-1`, W / 2, 213, {
      color: "#a8ffd8",
      size: 7,
      align: "center",
    });
    text(ctx, `FINAL SCORE ${score}`, W / 2, 225, {
      color: "#ffe27a",
      size: 9,
      align: "center",
    });
  };

  const render = (ctx, alpha) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    if (state === "won") {
      drawEnding(ctx);
      return;
    }
    if (hitBeat && shakeTime > 0) {
      const strength = Math.max(1, Math.round((shakeTime / HIT_STOP_DURATION) * 3));
      const phase = Math.floor(elapsed * 60);
      const dx = (phase % 2 === 0 ? 1 : -1) * strength;
      const dy = (Math.floor(phase / 2) % 2 === 0 ? 1 : -1) * Math.min(2, strength);
      ctx.save?.();
      ctx.translate?.(dx, dy);
      drawPlayfield(ctx);
      ctx.restore?.();
    } else {
      drawPlayfield(ctx);
    }
  };

  const getState = () => {
    let displayLevel = level;
    if (state === "title") {
      displayLevel = titleCheckpoint && titleChoice === "continue" && canContinueCheckpoint()
        ? titleCheckpoint.level
        : 1;
    }
    const cfg =
      LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, displayLevel - 1))] || LEVELS[0];
    let label = "";
    if (state === "title") {
      label =
        titleCheckpoint && titleChoice === "continue" && canContinueCheckpoint()
          ? `CONTINUE ${cfg.world}-${cfg.stage}`
          : `STAGE 1-1/${LEVELS_TOTAL}`;
    } else if (state === "won") {
      label = `CAMPAIGN CLEAR - CYCLE ${cycle}`;
    } else if (state === "over") {
      label = `STAGE ${cfg.world}-${cfg.stage}`;
    } else {
      label = `CROSSINGS ${Math.min(crossings, quota)}/${quota}`;
      const rivalName = cfg.rivalName || cfg.bossName || "";
      if (rivalName) {
        const shortRival = rivalName.split(" ").pop().toUpperCase();
        label += ` ${shortRival} ${rivalHp}/${rivalMaxHp}`;
        if (bossPhaseCount > 1) label += ` P${bossPhase}/${bossPhaseCount}`;
      }
    }
    const tierKey = tierKeyForCycle(cycle);
    return {
      state,
      score,
      level: displayLevel,
      levels: LEVELS_TOTAL,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      cycle,
      tier: tierKey,
      tierKey,
      tierLabel: tierLabelForCycle(cycle),
      lives,
      time: Math.max(0, Math.round(timeLeft * 10) / 10),
      label,
      message: message || "",
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won") {
      return postWinCheckpoint ? { ...postWinCheckpoint } : null;
    }
    if (!stageCheckpoint) {
      return postWinCheckpoint ? { ...postWinCheckpoint } : null;
    }
    return { ...stageCheckpoint };
  };

  if (checkpoint !== null && checkpoint !== undefined) {
    reset(seed, { checkpoint, progress: initialProgress });
  } else {
    reset(seed, { progress: initialProgress });
  }

  return { reset, startRun, update, render, getState, getCheckpoint };
}
