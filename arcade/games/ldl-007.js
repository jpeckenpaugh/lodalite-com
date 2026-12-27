// LDL-007 Gravity Foundry
// World 1 (Foundry Station):
//   1-1 Scrap Line     - classic 10x16 alloy bay, clear 4 clusters/rows
//   1-2 Crucible Deck  - 6 clears, slag garbage rows + crusher stamp hazard
//   1-3 Core Mold      - 8 clears + 3 gold ingots, fast gravity, furnace heat
// World 2 (The Underforge):
//   2-1 Deep Vein      - 5 clears, prism alloy (wildcard) + X swap taught safely
//   2-2 Foreman's Duel - 7 clears, pressure seam + rival Foreman Hest quota
//   2-3 Heart Forge    - 8 clears + 2 gold ingots, Warden pressure test + reward
// World 3 (Sky Crucible):
//   3-1 Bellows Gate   - 7 clears, quench cells taught safely, pressure updraft
//   3-2 Skywright's Galley - 8 clears, rival Skywright Orin quota + pressure
//   3-3 Summit Crucible - 9 clears + 3 gold, Crucible Bellows two-phase trial + Sky Temper
// World 4 (The First Core):
//   4-1 Mold Threshold - 9 clears, gauntlet of heat + pressure + crusher + slag
//   4-2 Warden's Rematch - 10 clears, First Warden rematch quota + pressure
//   4-3 Prime Core     - 11 clears + 3 gold, The First Alloy multi-phase final boss
// Identity: alloy smith on Foundry Station, climbing from the Underforge to
//           the Sky Crucible and tempering the First Core.
// Controls: D-pad move + soft drop (Down), A rotate, B hard drop,
//           X swap current fragment with next (World 2+; optional mastery verb).
//
// Bonus cells embedded in falling fragments:
//   $ gold ingot  - counts toward gold goals, bonus score, own alloy color
//   * clear orb   - detonates a 3x3 blast on lock (hard slag resists)
//   m multiplier  - x2 score for 16 seconds
//   r recycle     - clears and collapses the bottom row
//   s shield      - absorbs one feed-chute jam
//   p prism alloy - wildcard alloy cell that joins any color's cluster
//   q quench cell - vents pressure (and heat) when locked, own alloy color
//
// All mechanics, art, story and names are original.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text, drawPixelArt } from "../engine/draw.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  MAX_CYCLE,
  TIERS,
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

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 10;
const ROWS = 16;
const CELL = 12;
const BX = 100;
const BY = 28;
const LEVELS_TOTAL = 12;
const CHECKPOINT_VERSION = 1;
const SOFT_DROP = 0.055;
const DAS_DELAY = 0.16;
const DAS_REPEAT = 0.055;
// Dramatic beat timings (seconds). Gameplay freezes while a beat is active.
const FAIL_LOCKOUT_TIME = 1.8; // lockout/top-out failure beat before "over"
const FAIL_JAM_TIME = 0.85; // life-loss jam beat before resuming
const FAIL_SHIELD_TIME = 0.75; // shield-save feedback beat before resuming
const FAIL_SHAKE_TIME = 0.24; // grid shake / hit-stop window
const CLEAR_PRE_DELAY = 0.45; // let last clear particles/callout resolve
const CLEAR_CARD_TIME = 2.4; // stage clear card hold
const WORLD_CLEAR_CARD_TIME = 3.0; // world clear story card hold
const CLEAR_SKIP_DELAY = 0.45; // A/B skip allowed after this age
const COMPLETE_BEAT_TIME = 3.8; // final campaign victory beat before "won"
const COMPLETE_SKIP_DELAY = 0.8; // A/B skip allowed after this age

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  r = Math.max(0, Math.min(255, Math.round(r * factor)));
  g = Math.max(0, Math.min(255, Math.round(g * factor)));
  b = Math.max(0, Math.min(255, Math.round(b * factor)));
  return `rgb(${r},${g},${b})`;
}

function makePalette(color) {
  return { base: color, light: shade(color, 1.32), dark: shade(color, 0.58) };
}

// "X" normal alloy, "o" soft slag, "$" gold ingot, "*" clear orb,
// "m" score multiplier, "r" recycle token, "s" shield cell.
// All matrices are square so a single clockwise rotation works.
const SHAPES = [
  { name: "beam", color: "#6fe4ff", rows: ["oXXX", "....", "....", "...."] },
  { name: "plate", color: "#f2c14e", rows: ["Xo", "XX"] },
  { name: "tee", color: "#ff8247", rows: [".X.", "oXX", "..."] },
  { name: "zig", color: "#63d98a", rows: [".XX", "oX.", "..."] },
  { name: "zag", color: "#ff5f6d", rows: ["XX.", ".oX", "..."] },
  { name: "hook", color: "#6f9cff", rows: ["X..", "oXX", "..."] },
  { name: "bracket", color: "#e8d36a", rows: ["..X", "oXX", "..."] },
  // Mixed fragment shapes introduced on Crucible Deck and Core Mold.
  { name: "cube", color: "#c9a7ff", rows: ["XX", "XX"] },
  { name: "rod", color: "#9be36f", rows: ["XXXX", "....", "....", "...."] },
  { name: "crank", color: "#ff9bd2", rows: ["X..", "XX.", "..X"] },
  // Core Mold special relic piece (contains a gold ingot in its heart).
  { name: "relic", color: "#ffb347", rows: [".X.", "X$X", ".X."] },
  // Underforge fragments introduced in World 2.
  { name: "spire", color: "#b9f2d0", rows: [".X.", ".X.", "oX."] },
  { name: "coil", color: "#ffa6c9", rows: ["XX.", ".X.", ".XX"] },
  // Sky Crucible and First Core fragments introduced in Worlds 3-4.
  { name: "wing", color: "#9fdcff", rows: [".X.", "XX.", ".X."] },
  { name: "gate", color: "#ffe0a8", rows: ["X.X", "XoX", "X.X"] },
];

const GOLD_CI = SHAPES.length;
const PALETTE = SHAPES.map((s) => makePalette(s.color));
PALETTE.push(makePalette("#ffd23f"));

const SLAG_PALETTE = { base: "#5b6570", light: "#8a96a3", dark: "#2f3640" };
const HARD_SLAG_PALETTE = { base: "#7c5a48", light: "#c08a68", dark: "#38231a" };
const GOLD_PALETTE = PALETTE[GOLD_CI];
const SPECIAL_PALETTES = {
  gold: GOLD_PALETTE,
  bomb: makePalette("#4fd2ff"),
  mult: makePalette("#ff6ad5"),
  recycle: makePalette("#6ee27a"),
  shield: makePalette("#9db4ff"),
  prism: makePalette("#e8fbff"),
  quench: makePalette("#b9ffe8"),
};

const SPECIAL_TIPS = {
  gold: {
    title: "GOLD INGOT",
    text: "Lock this cell to secure 1 ingot for the stage goal.",
    color: GOLD_PALETTE.base,
  },
  bomb: {
    title: "CLEAR ORB",
    text: "Lock to blast a 3x3 area clear. Hard slag resists.",
    color: SPECIAL_PALETTES.bomb.base,
  },
  mult: {
    title: "x2 MULT CELL",
    text: "Lock for x2 score for 16 seconds.",
    color: SPECIAL_PALETTES.mult.base,
  },
  recycle: {
    title: "RECYCLER",
    text: "Lock to clear and collapse the bottom row.",
    color: SPECIAL_PALETTES.recycle.base,
  },
  shield: {
    title: "SHIELD CELL",
    text: "Lock to absorb one feed-chute jam.",
    color: SPECIAL_PALETTES.shield.base,
  },
  prism: {
    title: "PRISM ALLOY",
    text: "Wildcard! Joins a same-color group of any one color.",
    color: SPECIAL_PALETTES.prism.base,
  },
  quench: {
    title: "QUENCH CELL",
    text: "Lock to vent pressure 28 and heat 28; still fuses by color.",
    color: SPECIAL_PALETTES.quench.base,
  },
};

const SPECIAL_CODE_TO_NAME = {
  3: "gold",
  4: "bomb",
  5: "mult",
  6: "recycle",
  7: "shield",
  8: "prism",
  9: "quench",
};

const STAGE_SPECIAL_HINTS = {
  1: "GOLD INGOT = GOAL  |  x2 MULT = SCORE BOOST",
  2: "ORB = 3x3 BLAST  |  RECYCLER = ROW CLEAR",
  3: "GOLD INGOT = GOAL  |  FUSE 4+ OR FULL ROW",
  4: "PRISM = WILD ANY COLOR  |  ORB = 3x3 BLAST",
  5: "PRISM = WILD ANY COLOR  |  RECYCLER = ROW CLEAR",
  6: "GOLD INGOT = GOAL  |  FUSE 4+ OR FULL ROW",
  7: "QUENCH CELL = VENT PRESSURE  |  X SWAP OPTIONAL",
  8: "QUENCH CELL = VENT PRESSURE  |  BEAT SKYWRIGHT ORIN",
  9: "QUENCH VENTS PRESSURE  |  CRUCIBLE BELLOWS TRIAL",
  10: "QUENCH VENTS HAZARDS  |  HEAT + PRESSURE + CRUSHER",
  11: "QUENCH VENTS PRESSURE  |  OUT-FORGE THE FIRST WARDEN",
  12: "QUENCH VENTS HAZARDS  |  THE FIRST ALLOY: 4 PHASES",
};

// Short outcome/story line shown on each stage-clear card.
const CLEAR_STORY = {
  1: "Scrap Line is sorted; the alloy bay runs clean again.",
  2: "Crucible Deck holds; slag is skimmed and molds stand ready.",
  3: "Core Mold sealed; Foundry Station relights and the Underforge wakes.",
  4: "Deep Vein mapped; prism alloy answers Vera's hammer.",
  5: "Foreman Hest yields the trial; Vera's mark is set on the mold.",
  6: "Heart Forge tempered; the Warden yields the Underforge's heat.",
  7: "Bellows Gate opens; quench cells cool the Sky Crucible updraft.",
  8: "Skywright Orin yields the galley; her bellows answer Vera's mark.",
  9: "Summit Crucible calms; Sky Temper earned and the First Core opens.",
  10: "Mold Threshold crossed; every forge hazard answered in one gauntlet.",
  11: "The First Warden yields the rematch; the Prime Core door unseals.",
  12: "Prime Core tempered; the First Alloy yields to Smith Vera.",
};

const fmtMul = (value) => {
  const n = Math.round(Number(value) * 100) / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
};

const rivalShortName = (cfg) => {
  const name = (cfg && cfg.rivalEach) || "RIVAL";
  if (name === "First Warden") return "WARDEN";
  const parts = name.split(" ");
  return (parts[parts.length - 1] || name).toUpperCase();
};

const STAGE_SEED_MIX = 0x9e3779b9;
// Per-game Cycle tuning hooks can be added here without changing shared math.
const CYCLE_OVERRIDES = Object.freeze({});
const tuningFor = (cycleValue) => cycleTuning(cycleValue, CYCLE_OVERRIDES);

function stageSeed(runSeed, lvl) {
  let s = Number(runSeed);
  if (!Number.isFinite(s)) s = 1;
  let h = (Math.floor(s) >>> 0) ^ Math.imul(lvl | 0, STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

const LEVELS = [
  {
    name: "SCRAP LINE",
    subtitle: "INTAKE YARD",
    world: 1,
    stage: 1,
    worldName: "FOUNDRY STATION",
    stageName: "SCRAP LINE",
    target: 4,
    goldGoal: 0,
    gravity: 0.72,
    pool: [0, 1, 2, 3, 4, 5, 6],
    inject: { gold: 0.12, bomb: 0, mult: 0.04, recycle: 0, shield: 0 },
    goldPity: 6,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    objectiveText: "TARGET: 4 CLEARS  |  CLASSIC ALLOY BAY",
    desc: "Fuse 4-cell clusters or fill rows. Keep chute clear.",
    palette: {
      bg: "#0d131a",
      fieldBg: "#101923",
      boardBg: "#0b1118",
      grid: "#131d27",
      frame: "#3c4d5e",
      frameDark: "#0a0f15",
      field: "#1a2633",
      panel: "#18222c",
      panelEdge: "#3d5061",
      panelInner: "#2a3845",
      hud: "#151b23",
      hudLine: "#3c4a58",
      accent: "#ffb066",
      accent2: "#9fdfe8",
      gold: "#ffe27a",
      dim: "#7f96aa",
      girder: "#16232f",
      bolt: "#1c2c3a",
      floor: "#1b1512",
      floorGlow: "#b4532a",
      hot: "#ff9a3c",
    },
  },
  {
    name: "CRUCIBLE DECK",
    subtitle: "MOLTEN CASTING",
    world: 1,
    stage: 2,
    worldName: "FOUNDRY STATION",
    stageName: "CRUCIBLE DECK",
    target: 6,
    goldGoal: 0,
    gravity: 0.56,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    inject: { gold: 0.12, bomb: 0.14, mult: 0.08, recycle: 0.08, shield: 0.05 },
    goldPity: 7,
    garbageEveryPieces: 5,
    garbageGaps: 2,
    garbageHardChance: 0.18,
    crusherEvery: 4.5,
    heatRate: 0,
    heatClear: 0,
    objectiveText: "TARGET: 6 CLEARS  |  SLAG ROWS + CRUSHER",
    desc: "Mixed fragments. Watch slag rows and crusher stamps.",
    palette: {
      bg: "#190f0d",
      fieldBg: "#231310",
      boardBg: "#160b08",
      grid: "#2a1712",
      frame: "#7a4a30",
      frameDark: "#1b0d09",
      field: "#33190f",
      panel: "#24130f",
      panelEdge: "#7a452c",
      panelInner: "#3a2118",
      hud: "#1f100c",
      hudLine: "#7a452c",
      accent: "#ff9848",
      accent2: "#ffd36a",
      gold: "#ffe27a",
      dim: "#b48a6a",
      girder: "#301811",
      bolt: "#4a2618",
      floor: "#2a120a",
      floorGlow: "#ff6a2a",
      hot: "#ff5a1f",
    },
  },
  {
    name: "CORE MOLD",
    subtitle: "RELIC CORE",
    world: 1,
    stage: 3,
    worldName: "FOUNDRY STATION",
    stageName: "CORE MOLD",
    target: 8,
    goldGoal: 3,
    gravity: 0.38,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    inject: { gold: 0.12, bomb: 0.16, mult: 0.1, recycle: 0.1, shield: 0.08 },
    goldPity: 5,
    coreEvery: 6,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.22,
    crusherEvery: 0,
    heatStart: 40,
    heatRate: 8.0,
    heatClear: 14,
    objectiveText: "TARGET: 8 CLEARS + 3 GOLD INGOTS  |  VENT HEAT",
    desc: "Fast fall. Forge 3 gold ingots; clears vent heat.",
    palette: {
      bg: "#0c0a1c",
      fieldBg: "#110e28",
      boardBg: "#090716",
      grid: "#1b1740",
      frame: "#4b3e8c",
      frameDark: "#0a0818",
      field: "#17123a",
      panel: "#14102e",
      panelEdge: "#4b3e8c",
      panelInner: "#2a2258",
      hud: "#100c26",
      hudLine: "#4b3e8c",
      accent: "#ffd447",
      accent2: "#7fe8ff",
      gold: "#ffe680",
      dim: "#8d86c0",
      girder: "#181340",
      bolt: "#27205a",
      floor: "#0d0a22",
      floorGlow: "#7b4dff",
      hot: "#a06bff",
    },
  },
  {
    name: "DEEP VEIN",
    subtitle: "PRISM SEAM",
    world: 2,
    stage: 1,
    worldName: "THE UNDERFORGE",
    stageName: "DEEP VEIN",
    target: 5,
    goldGoal: 0,
    gravity: 0.5,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12],
    inject: { gold: 0.1, bomb: 0.11, mult: 0.08, recycle: 0.06, shield: 0.06, prism: 0.14 },
    goldPity: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 0,
    pressurePerLock: 0,
    pressureVent: 0,
    pressureClear: 0,
    pressureBurstRows: 0,
    objectiveText: "TARGET: 5 CLEARS  |  PRISM ALLOY + X SWAP",
    desc: "New prism alloy matches any color. X swaps with NEXT.",
    palette: {
      bg: "#06161a",
      fieldBg: "#082026",
      boardBg: "#051217",
      grid: "#0c2b33",
      frame: "#2f7b83",
      frameDark: "#031013",
      field: "#0a262d",
      panel: "#082028",
      panelEdge: "#2f7b83",
      panelInner: "#12414b",
      hud: "#06171d",
      hudLine: "#2f7b83",
      accent: "#7ff0e0",
      accent2: "#bfe9ff",
      gold: "#ffe98a",
      dim: "#7fa8b0",
      girder: "#0b2f38",
      bolt: "#15505c",
      floor: "#041318",
      floorGlow: "#2fd4c4",
      hot: "#5ff5e0",
      prism: "#e8fbff",
    },
  },
  {
    name: "FOREMAN'S DUEL",
    subtitle: "HEST'S TRIAL",
    world: 2,
    stage: 2,
    worldName: "THE UNDERFORGE",
    stageName: "FOREMAN'S DUEL",
    target: 7,
    goldGoal: 0,
    gravity: 0.44,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12],
    inject: { gold: 0.1, bomb: 0.13, mult: 0.09, recycle: 0.08, shield: 0.06, prism: 0.12 },
    goldPity: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.45,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 2.2,
    pressurePerLock: 2.4,
    pressureVent: 26,
    pressureClear: 3,
    pressureBurstRows: 1,
    rivalEach: "Foreman Hest",
    rivalQuota: 8,
    rivalEveryLocks: 4,
    objectiveText: "TARGET: 7 CLEARS  |  OUT-FORGE FOREMAN HEST",
    desc: "Vent pressure with clears. Beat Hest's quota to the mold.",
    palette: {
      bg: "#1b1206",
      fieldBg: "#261908",
      boardBg: "#170e05",
      grid: "#36240d",
      frame: "#a8752f",
      frameDark: "#120b04",
      field: "#2e1e0a",
      panel: "#231607",
      panelEdge: "#a8752f",
      panelInner: "#4d3314",
      hud: "#1e1305",
      hudLine: "#a8752f",
      accent: "#ffc45c",
      accent2: "#ffe6a8",
      gold: "#ffe27a",
      dim: "#bf9a64",
      girder: "#33210b",
      bolt: "#5c3c16",
      floor: "#1c1105",
      floorGlow: "#ff9a3c",
      hot: "#ffb347",
      prism: "#e8fbff",
    },
  },
  {
    name: "HEART FORGE",
    subtitle: "WARDEN'S TRIAL",
    world: 2,
    stage: 3,
    worldName: "THE UNDERFORGE",
    stageName: "HEART FORGE",
    target: 8,
    goldGoal: 2,
    gravity: 0.38,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12],
    inject: { gold: 0.1, bomb: 0.15, mult: 0.1, recycle: 0.09, shield: 0.08, prism: 0.12 },
    goldPity: 5,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.62,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 3.2,
    pressurePerLock: 3.0,
    pressureVent: 28,
    pressureClear: 4,
    pressureBurstRows: 1,
    objectiveText: "TARGET: 8 CLEARS + 2 GOLD  |  HOLD THE HEART",
    desc: "Warden's pressure test: clear fast to vent the Heart Forge.",
    palette: {
      bg: "#1c0810",
      fieldBg: "#280b16",
      boardBg: "#170610",
      grid: "#3a1120",
      frame: "#a83b57",
      frameDark: "#12040a",
      field: "#31101d",
      panel: "#240914",
      panelEdge: "#a83b57",
      panelInner: "#541b2e",
      hud: "#1f0711",
      hudLine: "#a83b57",
      accent: "#ff8fa6",
      accent2: "#ffd0dc",
      gold: "#ffe27a",
      dim: "#c08699",
      girder: "#300d1a",
      bolt: "#5c1c31",
      floor: "#1a060d",
      floorGlow: "#ff4f7d",
      hot: "#ff6a8c",
      prism: "#e8fbff",
    },
  },
  {
    name: "BELLOWS GATE",
    subtitle: "SKY LIFT",
    world: 3,
    stage: 1,
    worldName: "SKY CRUCIBLE",
    stageName: "BELLOWS GATE",
    target: 7,
    goldGoal: 0,
    gravity: 0.46,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14],
    inject: { gold: 0.1, bomb: 0.12, mult: 0.09, recycle: 0.07, shield: 0.07, prism: 0.1, quench: 0.18 },
    goldPity: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.2,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 1.7,
    pressurePerLock: 2.0,
    pressureVent: 24,
    pressureClear: 3,
    pressureBurstRows: 1,
    objectiveText: "TARGET: 7 CLEARS  |  QUENCH CELLS VENT PRESSURE",
    desc: "New quench cells vent pressure on lock. Clear fast to hold the sky lift.",
    palette: {
      bg: "#0a1626",
      fieldBg: "#0d1e33",
      boardBg: "#081422",
      grid: "#14283e",
      frame: "#5b8fc7",
      frameDark: "#05101c",
      field: "#10263d",
      panel: "#0c1c2f",
      panelEdge: "#5b8fc7",
      panelInner: "#1a3a59",
      hud: "#0a1727",
      hudLine: "#5b8fc7",
      accent: "#8fd7ff",
      accent2: "#ffd97a",
      gold: "#ffe27a",
      dim: "#7da2c2",
      girder: "#102640",
      bolt: "#1e4569",
      floor: "#07111d",
      floorGlow: "#7fdcff",
      hot: "#ffb347",
      prism: "#e8fbff",
    },
  },
  {
    name: "SKYWRIGHT'S GALLEY",
    subtitle: "ORIN'S TRIAL",
    world: 3,
    stage: 2,
    worldName: "SKY CRUCIBLE",
    stageName: "SKYWRIGHT'S GALLEY",
    target: 8,
    goldGoal: 0,
    gravity: 0.42,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14],
    inject: { gold: 0.08, bomb: 0.14, mult: 0.09, recycle: 0.08, shield: 0.08, prism: 0.12, quench: 0.16 },
    goldPity: 7,
    garbageEveryPieces: 5,
    garbageGaps: 2,
    garbageHardChance: 0.45,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 2.1,
    pressurePerLock: 2.6,
    pressureVent: 26,
    pressureClear: 3,
    pressureBurstRows: 1,
    rivalEach: "Skywright Orin",
    rivalQuota: 9,
    rivalEveryLocks: 4,
    objectiveText: "TARGET: 8 CLEARS  |  OUT-FORGE SKYWRIGHT ORIN",
    desc: "Orin stamps the galley mold when her quota fills. Vent and clear first.",
    palette: {
      bg: "#241226",
      fieldBg: "#30182f",
      boardBg: "#1b0d1e",
      grid: "#3d2040",
      frame: "#b56a8a",
      frameDark: "#150a17",
      field: "#3a1d39",
      panel: "#28132a",
      panelEdge: "#b56a8a",
      panelInner: "#542c52",
      hud: "#211024",
      hudLine: "#b56a8a",
      accent: "#ffb3d1",
      accent2: "#9fe6ff",
      gold: "#ffe27a",
      dim: "#c38fae",
      girder: "#33192f",
      bolt: "#6a355f",
      floor: "#190b1b",
      floorGlow: "#ff86b8",
      hot: "#ff9cc4",
      prism: "#e8fbff",
    },
  },
  {
    name: "SUMMIT CRUCIBLE",
    subtitle: "SKY TEMPER TRIAL",
    world: 3,
    stage: 3,
    worldName: "SKY CRUCIBLE",
    stageName: "SUMMIT CRUCIBLE",
    target: 9,
    goldGoal: 3,
    gravity: 0.38,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14],
    inject: { gold: 0.1, bomb: 0.15, mult: 0.1, recycle: 0.09, shield: 0.08, prism: 0.1, quench: 0.16 },
    goldPity: 5,
    coreEvery: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.55,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 3.0,
    pressurePerLock: 3.0,
    pressureVent: 28,
    pressureClear: 4,
    pressureBurstRows: 1,
    bossName: "Crucible Bellows",
    bossPhases: [
      { at: 0, name: "BELLOWS HIGH" },
      { at: 4, name: "VENT STORM", surge: 22 },
    ],
    objectiveText: "TARGET: 9 CLEARS + 3 GOLD  |  HOLD THE SUMMIT",
    desc: "Crucible Bellows trial: quench cells and fast clears vent the summit.",
    palette: {
      bg: "#100d2a",
      fieldBg: "#161238",
      boardBg: "#0c0920",
      grid: "#221c50",
      frame: "#7a6ce0",
      frameDark: "#070516",
      field: "#1c1744",
      panel: "#130f30",
      panelEdge: "#7a6ce0",
      panelInner: "#342c6c",
      hud: "#0e0b26",
      hudLine: "#7a6ce0",
      accent: "#ffe0a0",
      accent2: "#a8e8ff",
      gold: "#ffe27a",
      dim: "#8f89c9",
      girder: "#171340",
      bolt: "#2e2768",
      floor: "#0b081c",
      floorGlow: "#ffd27a",
      hot: "#ff9c5a",
      prism: "#e8fbff",
    },
  },
  {
    name: "MOLD THRESHOLD",
    subtitle: "FIRST CORE GAUNTLET",
    world: 4,
    stage: 1,
    worldName: "THE FIRST CORE",
    stageName: "MOLD THRESHOLD",
    target: 9,
    goldGoal: 0,
    gravity: 0.44,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14],
    inject: { gold: 0.09, bomb: 0.14, mult: 0.09, recycle: 0.08, shield: 0.08, prism: 0.1, quench: 0.18 },
    goldPity: 7,
    garbageEveryPieces: 5,
    garbageGaps: 2,
    garbageHardChance: 0.4,
    crusherEvery: 6,
    heatStart: 30,
    heatRate: 5.0,
    heatClear: 12,
    allowSwap: true,
    pressureRate: 1.9,
    pressurePerLock: 2.2,
    pressureVent: 22,
    pressureClear: 3,
    pressureBurstRows: 1,
    objectiveText: "TARGET: 9 CLEARS  |  HEAT + PRESSURE + CRUSHER",
    desc: "Gauntlet: slag rows, crusher stamps, heat and pressure at once. Quench helps.",
    palette: {
      bg: "#06161b",
      fieldBg: "#082028",
      boardBg: "#051217",
      grid: "#0e2e37",
      frame: "#3d8a96",
      frameDark: "#031014",
      field: "#0a262e",
      panel: "#071d24",
      panelEdge: "#3d8a96",
      panelInner: "#15444f",
      hud: "#06161c",
      hudLine: "#3d8a96",
      accent: "#7ff0e0",
      accent2: "#bfe9ff",
      gold: "#ffe27a",
      dim: "#7ba7ae",
      girder: "#0b2c34",
      bolt: "#17505c",
      floor: "#041217",
      floorGlow: "#47e0d0",
      hot: "#ff8a5a",
      prism: "#e8fbff",
    },
  },
  {
    name: "WARDEN'S REMATCH",
    subtitle: "FIRST WARDEN",
    world: 4,
    stage: 2,
    worldName: "THE FIRST CORE",
    stageName: "WARDEN'S REMATCH",
    target: 10,
    goldGoal: 0,
    gravity: 0.4,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14],
    inject: { gold: 0.09, bomb: 0.14, mult: 0.09, recycle: 0.08, shield: 0.09, prism: 0.11, quench: 0.17 },
    goldPity: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.55,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 2.7,
    pressurePerLock: 3.1,
    pressureVent: 30,
    pressureClear: 4,
    pressureBurstRows: 2,
    rivalEach: "First Warden",
    rivalQuota: 11,
    rivalEveryLocks: 4,
    objectiveText: "TARGET: 10 CLEARS  |  OUT-FORGE THE FIRST WARDEN",
    desc: "The First Warden returns with twin-seam surges. Out-forge the quota.",
    palette: {
      bg: "#1b0a10",
      fieldBg: "#260d16",
      boardBg: "#16070d",
      grid: "#361421",
      frame: "#b04562",
      frameDark: "#100509",
      field: "#2f101a",
      panel: "#210b13",
      panelEdge: "#b04562",
      panelInner: "#521c2e",
      hud: "#1b0810",
      hudLine: "#b04562",
      accent: "#ff8fa6",
      accent2: "#ffd0dc",
      gold: "#ffe27a",
      dim: "#c08699",
      girder: "#2e0e19",
      bolt: "#5c1c31",
      floor: "#17060c",
      floorGlow: "#ff5f86",
      hot: "#ff6a8c",
      prism: "#e8fbff",
    },
  },
  {
    name: "PRIME CORE",
    subtitle: "THE FIRST ALLOY",
    world: 4,
    stage: 3,
    worldName: "THE FIRST CORE",
    stageName: "PRIME CORE",
    target: 11,
    goldGoal: 3,
    gravity: 0.34,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14],
    inject: { gold: 0.1, bomb: 0.16, mult: 0.1, recycle: 0.09, shield: 0.09, prism: 0.1, quench: 0.18 },
    goldPity: 5,
    coreEvery: 6,
    garbageEveryPieces: 6,
    garbageGaps: 2,
    garbageHardChance: 0.6,
    crusherEvery: 7,
    heatStart: 35,
    heatRate: 6.0,
    heatClear: 13,
    allowSwap: true,
    pressureRate: 3.2,
    pressurePerLock: 3.2,
    pressureVent: 30,
    pressureClear: 4,
    pressureBurstRows: 1,
    bossName: "The First Alloy",
    bossPhases: [
      { at: 0, name: "TEMPERED SHELL" },
      { at: 3, name: "MOLTEN HEART", surge: 24 },
      { at: 6, name: "CORE COLLAPSE", surge: 28 },
      { at: 9, name: "FINAL QUENCH", surge: 32 },
    ],
    objectiveText: "TARGET: 11 CLEARS + 3 GOLD  |  TEMPER THE FIRST ALLOY",
    desc: "Final boss: four phases of pressure, heat and crusher. Quench vents all.",
    palette: {
      bg: "#161006",
      fieldBg: "#20180a",
      boardBg: "#120c04",
      grid: "#302410",
      frame: "#d0a442",
      frameDark: "#0c0802",
      field: "#2a1f0c",
      panel: "#1e1708",
      panelEdge: "#d0a442",
      panelInner: "#4d3a14",
      hud: "#181106",
      hudLine: "#d0a442",
      accent: "#ffe27a",
      accent2: "#fff4c8",
      gold: "#ffe680",
      dim: "#c0a66e",
      girder: "#2b210d",
      bolt: "#5c4818",
      floor: "#130d05",
      floorGlow: "#ffd06a",
      hot: "#ff9a3c",
      prism: "#fff8dc",
    },
  },
];

const ANVIL_ART = [
  "....................",
  "........oooo........",
  ".......oOOOOo.......",
  "......oOOOOOOo......",
  ".....oOOOOOOOOo.....",
  "....oOOOOOOOOOOo....",
  "..oooooooooooooooo..",
  ".oOOOOOOOOOOOOOOOOo.",
  "..oooooooooooooooo..",
  ".......oOOOOo.......",
  ".......oOOOOo.......",
  "......oOOOOOOo......",
  ".....oOOOOOOOOo.....",
  "....oOOOOOOOOOOo....",
  "....................",
  "....................",
];

function parseShape(index) {
  const rows = SHAPES[index].rows;
  const n = rows.length;
  const matrix = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) {
      const ch = rows[r][c];
      row.push(
        ch === "X"
          ? 1
          : ch === "o"
            ? 2
            : ch === "$"
              ? 3
              : ch === "*"
                ? 4
                : ch === "m"
                  ? 5
                  : ch === "r"
                    ? 6
                    : ch === "s"
                      ? 7
                      : ch === "p"
                        ? 8
                        : ch === "q"
                          ? 9
                          : 0
      );
    }
    matrix.push(row);
  }
  return matrix;
}

function cloneMatrix(m) {
  return m.map((row) => row.slice());
}

function rotateCW(m) {
  const n = m.length;
  const out = [];
  for (let r = 0; r < n; r++) out.push(new Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
  }
  return out;
}

function matrixCell(v, shapeIndex) {
  if (v === 2) return { ci: shapeIndex, slag: true, hard: false, hot: false, special: null };
  if (v === 3) return { ci: GOLD_CI, slag: false, hard: false, hot: false, special: "gold" };
  if (v === 4) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "bomb" };
  if (v === 5) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "mult" };
  if (v === 6) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "recycle" };
  if (v === 7) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "shield" };
  if (v === 8) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "prism" };
  if (v === 9) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "quench" };
  return { ci: shapeIndex, slag: false, hard: false, hot: false, special: null };
}

function analyzeClusters(b) {
  const clusterCells = new Set();
  let clusters = 0;
  let clusterBonus = 0;
  let largest = 0;
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  // Prism cells are wildcards: they join a cluster of any single alloy color.
  const colorsPresent = new Set();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const cell = b[r][c];
      if (!cell || cell.slag || cell.hard) continue;
      if (cell.special === "prism") continue;
      colorsPresent.add(cell.ci);
    }
  }
  for (const color of colorsPresent) {
    const visited = new Set();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const seedCell = b[r][c];
        if (!seedCell || seedCell.slag || seedCell.hard) continue;
        if (seedCell.special === "prism" || seedCell.ci !== color) continue;
        const startKey = r * COLS + c;
        if (visited.has(startKey)) continue;
        const stack = [[r, c]];
        const comp = [];
        visited.add(startKey);
        while (stack.length) {
          const cur = stack.pop();
          const cr = cur[0];
          const cc = cur[1];
          comp.push([cr, cc]);
          for (const d of dirs) {
            const nr = cr + d[0];
            const nc = cc + d[1];
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
            const nk = nr * COLS + nc;
            if (visited.has(nk)) continue;
            const other = b[nr][nc];
            if (!other || other.slag || other.hard) continue;
            const isPrism = other.special === "prism";
            if (!isPrism && other.ci !== color) continue;
            visited.add(nk);
            stack.push([nr, nc]);
          }
        }
        if (comp.length >= 4) {
          clusters++;
          clusterBonus += comp.length * 15;
          largest = Math.max(largest, comp.length);
          for (const pos of comp) clusterCells.add(pos[0] * COLS + pos[1]);
        }
      }
    }
  }
  return { clusters, clusterCells, clusterBonus, largest };
}

function outlineCell(ctx, r, c, color, thick = 1) {
  const x = BX + c * CELL;
  const y = BY + r * CELL;
  rect(ctx, x, y, CELL, thick, color);
  rect(ctx, x, y + CELL - thick, CELL, thick, color);
  rect(ctx, x, y, thick, CELL, color);
  rect(ctx, x + CELL - thick, y, thick, CELL, color);
}

function connectCellKeys(ctx, keys, color, full = false) {
  for (const key of keys) {
    const r = Math.floor(key / COLS);
    const c = key % COLS;
    const cx = BX + c * CELL + CELL / 2;
    const cy = BY + r * CELL + CELL / 2;
    if (c + 1 < COLS && keys.has(key + 1)) {
      if (full) rect(ctx, cx - 1, cy - 1, CELL, 2, color);
      else rect(ctx, BX + (c + 1) * CELL - 1, cy - 2, 2, 4, color);
    }
    if (r + 1 < ROWS && keys.has(key + COLS)) {
      if (full) rect(ctx, cx - 1, cy - 1, 2, CELL, color);
      else rect(ctx, cx - 2, BY + (r + 1) * CELL - 1, 4, 2, color);
    }
  }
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
  const shieldNum = Number(cp.shield);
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
    cycle: normalizeCycle(cp.cycle, 1),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(9, Math.floor(livesNum))),
    shield: Number.isFinite(shieldNum) ? Math.max(0, Math.min(2, Math.floor(shieldNum))) : 0,
    elapsed: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 100) / 100) : 0,
  };
}

function isDown(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return !!input.down(bit);
  return !!((input.held || 0) & bit);
}

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  return !!((input.active ?? ((input.held || 0) | (input.pressed || 0))) & bit);
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let currentSeed = seed;
  let baseSeed = seed;
  let progressState = emptyProgress();
  let selectedTier = "easy";
  let rng;
  let state;
  let level;
  let levelCfg;
  let board;
  let piece;
  let nextPiece;
  let score;
  let lives;
  let shield;
  let clears;
  let goldCollected;
  let chain;
  let multTimer;
  let elapsed;
  let levelElapsed;
  let titleTime;
  let dropTimer;
  let dasDir;
  let dasTimer;
  let particles;
  let floaters;
  let lockFlash;
  let flashMsg;
  let banner;
  let failureBeat;
  let completeBeat;
  let pendingLevel;
  let message;
  let blueprintsMade;
  let goldPity;
  let locksSinceGarbage;
  let crusher;
  let crusherTimer;
  let heat;
  let pressure;
  let rival;
  let rivalLocks;
  let swapUsed;
  let titleCheckpoint;
  let titleChoice;
  let stageCheckpoint;
  let cycle;
  let tuning;
  let clearFx;
  let tutorialTip;
  let pendingTips;
  let seenSpecials;
  let bossPhaseIndex;

  const emptyRow = () => new Array(COLS).fill(null);

  const makeBoard = () => {
    const b = [];
    for (let r = 0; r < ROWS; r++) b.push(emptyRow());
    return b;
  };

  const setCycle = (value) => {
    cycle = normalizeCycle(value, 1);
    tuning = tuningFor(cycle);
  };

  const tierCycleFor = (tierKey) => {
    if (tierKey === "ascend") return ascendStartCycle(progressState);
    return standardTierCycle(tierKey) || 1;
  };

  const checkpointTierKey = () =>
    titleCheckpoint ? tierKeyForCycle(titleCheckpoint.cycle) : null;

  const continueFeasibleNow = () =>
    !!(
      titleCheckpoint &&
      titleChoice === "continue" &&
      selectedTier === checkpointTierKey() &&
      isTierUnlocked(selectedTier, progressState)
    );

  const titleCycleNow = () => {
    if (continueFeasibleNow()) return normalizeCycle(titleCheckpoint.cycle, 1);
    return tierCycleFor(selectedTier);
  };

  const targetNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return Math.max(1, Math.ceil(cfg.target * tuning.enemyHpMul));
  };

  const goldGoalNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return cfg.goldGoal > 0 ? Math.max(1, Math.ceil(cfg.goldGoal * tuning.enemyHpMul)) : 0;
  };

  const gravityIntervalNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return Math.max(0.08, cfg.gravity / tuning.pressureMul);
  };

  const garbageEveryNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return cfg.garbageEveryPieces > 0
      ? Math.max(2, Math.round(cfg.garbageEveryPieces / tuning.pressureMul))
      : 0;
  };

  const garbageHardNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return Math.min(0.9, (cfg.garbageHardChance || 0) * tuning.pressureMul);
  };

  const crusherEveryNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return cfg.crusherEvery > 0 ? Math.max(1.2, cfg.crusherEvery / tuning.pressureMul) : 0;
  };

  const heatRateNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return (cfg.heatRate || 0) * tuning.pressureMul;
  };

  const pressureRateNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return (cfg.pressureRate || 0) * tuning.pressureMul;
  };

  const pressurePerLockNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return (cfg.pressurePerLock || 0) * tuning.pressureMul;
  };

  const rivalQuotaNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return cfg.rivalQuota > 0
      ? Math.max(3, Math.ceil(cfg.rivalQuota / tuning.pressureMul))
      : 0;
  };

  const rivalEveryLocksNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    return Math.max(1, Math.floor((cfg.rivalEveryLocks || 4) / tuning.pressureMul));
  };

  const coreEveryNow = () => {
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];
    if (!cfg.coreEvery) return 0;
    return Math.max(2, Math.round(cfg.coreEvery / Math.min(2, tuning.bonusMul)));
  };

  const multPowerNow = () => (multTimer > 0 ? 2 : 1);

  const currentCfg = () => LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];

  const addFloater = (px, py, msg, color) => {
    floaters.push({ x: px, y: py, text: msg, color, life: 0.8, maxLife: 0.8 });
  };

  const addCellFloater = (gx, gy, msg, color) => {
    addFloater(BX + gx * CELL + CELL / 2, BY + gy * CELL, msg, color);
  };

  const addScore = (amount) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    score += Math.round(amount * tuning.scoreMul);
  };

  const pushBurst = (px, py, color, count, salt = 0) => {
    for (let i = 0; i < count; i++) {
      const n1 = (salt * 31 + i * 17 + 5) % 41;
      const n2 = (salt * 13 + i * 29 + 11) % 37;
      const n3 = (salt * 7 + i * 23 + 3) % 43;
      const t1 = (n1 + 0.5) / 41;
      const t2 = (n2 + 0.5) / 37;
      const t3 = (n3 + 0.5) / 43;
      particles.push({
        x: px,
        y: py,
        vx: (t1 - 0.5) * 95,
        vy: -18 - t2 * 68,
        life: 0.28 + t3 * 0.24,
        maxLife: 0.52,
        color,
        size: 2 + (i % 2),
      });
    }
  };

  const spawnClearParticles = (removedKeys, wasCluster) => {
    let count = 0;
    for (const key of removedKeys) {
      if (count >= 30) break;
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      const t1 = ((r * 31 + c * 17 + count * 13) % 97) / 97;
      const t2 = ((r * 13 + c * 29 + count * 7) % 89) / 89;
      const t3 = ((r * 7 + c * 11 + count * 23) % 83) / 83;
      particles.push({
        x: BX + c * CELL + 6,
        y: BY + r * CELL + 6,
        vx: (t1 - 0.5) * 80,
        vy: -20 - t2 * 58,
        life: 0.32 + t3 * 0.2,
        maxLife: 0.52,
        color: wasCluster ? "#9ff7ff" : "#ffd27a",
        size: count % 3 === 0 ? 3 : 2,
      });
      count++;
    }
  };

  const updateEffects = (dt) => {
    if (lockFlash > 0) lockFlash = Math.max(0, lockFlash - dt);
    if (multTimer > 0) multTimer = Math.max(0, multTimer - dt);
    if (clearFx) {
      clearFx.timer -= dt;
      if (clearFx.timer <= 0) clearFx = null;
    }
    if (flashMsg) {
      flashMsg.timer -= dt;
      if (flashMsg.timer <= 0) flashMsg = null;
    }
    if (tutorialTip && !banner) {
      tutorialTip.timer -= dt;
      if (tutorialTip.timer <= 0) {
        tutorialTip = null;
        showNextTip();
      }
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 18 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
  };

  const showNextTip = () => {
    if (tutorialTip || !pendingTips || pendingTips.length === 0) return;
    const code = pendingTips.shift();
    const tip = SPECIAL_TIPS[code];
    if (!tip) return;
    tutorialTip = {
      code,
      title: tip.title,
      text: tip.text,
      color: tip.color,
      timer: 3.2,
      maxTimer: 3.2,
    };
  };

  const queueSpecialTip = (code) => {
    if (!SPECIAL_TIPS[code]) return;
    if (seenSpecials.has(code)) return;
    seenSpecials.add(code);
    pendingTips.push(code);
    if (!tutorialTip && !banner) showNextTip();
  };

  const flash = (msg, color = "#ffe27a", time = 1.3) => {
    flashMsg = { text: msg, color, timer: time, maxTimer: time };
  };

  const collides = (matrix, px, py) => {
    const n = matrix.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!matrix[r][c]) continue;
        const gx = px + c;
        const gy = py + r;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
        if (gy >= 0 && board[gy][gx]) return true;
      }
    }
    return false;
  };

  const pieceOccupies = (gx, gy) => {
    if (!piece) return false;
    const n = piece.matrix.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!piece.matrix[r][c]) continue;
        if (piece.x + c === gx && piece.y + r === gy) return true;
      }
    }
    return false;
  };

  const setSpecialCell = (matrix, code) => {
    const cells = [];
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix.length; c++) {
        if (matrix[r][c] === 1) cells.push([r, c]);
      }
    }
    if (cells.length === 0) return false;
    const pick = cells[rng.int(0, cells.length - 1)];
    matrix[pick[0]][pick[1]] = code;
    return true;
  };

  const makeBlueprint = () => {
    const cfg = levelCfg;
    const made = blueprintsMade;
    blueprintsMade++;
    let shapeIndex;
    let forcedSpecial = 0;
    // World 1 stage 1 opens with two self-fusing 4-cell fragments so the
    // same-color cluster rule is demonstrated before specials appear.
    if (level === 1 && cycle === 1 && made < 2) {
      shapeIndex = made === 0 ? 8 : 7;
      return { shapeIndex, matrix: parseShape(shapeIndex) };
    }
    const coreEvery = coreEveryNow();
    const coreNow = coreEvery > 0 && made > 0 && made % coreEvery === coreEvery - 1;
    if (coreNow) {
      shapeIndex = 10;
    } else {
      shapeIndex = rng.pick(cfg.pool);
    }
    const matrix = parseShape(shapeIndex);
    if (shapeIndex === 10) {
      goldPity = 0;
      return { shapeIndex, matrix };
    }

    // Gold pity guarantees ingots keep appearing even on unlucky seeds.
    if (goldPity >= cfg.goldPity) {
      forcedSpecial = 3;
    } else {
      let roll = rng.next();
      const inj = cfg.inject;
      const bonus = tuning.bonusMul;
      const weights = {
        gold: (inj.gold || 0) * bonus,
        bomb: (inj.bomb || 0) * bonus,
        mult: (inj.mult || 0) * bonus,
        recycle: (inj.recycle || 0) * bonus,
        shield: (inj.shield || 0) * bonus,
        prism: (inj.prism || 0) * bonus,
        quench: (inj.quench || 0) * bonus,
      };
      const total =
        weights.gold +
        weights.bomb +
        weights.mult +
        weights.recycle +
        weights.shield +
        weights.prism +
        weights.quench;
      const scale = total > 0.78 ? 0.78 / total : 1;
      let cursor = roll;
      if (cursor < weights.gold * scale) forcedSpecial = 3;
      else if ((cursor -= weights.gold * scale) < weights.bomb * scale) forcedSpecial = 4;
      else if ((cursor -= weights.bomb * scale) < weights.mult * scale) forcedSpecial = 5;
      else if ((cursor -= weights.mult * scale) < weights.recycle * scale) forcedSpecial = 6;
      else if ((cursor -= weights.recycle * scale) < weights.shield * scale) forcedSpecial = 7;
      else if ((cursor -= weights.shield * scale) < weights.prism * scale) forcedSpecial = 8;
      else if ((cursor -= weights.prism * scale) < weights.quench * scale) forcedSpecial = 9;
    }

    if (forcedSpecial && setSpecialCell(matrix, forcedSpecial)) {
      if (forcedSpecial === 3) goldPity = 0;
      else goldPity++;
    } else {
      goldPity++;
    }
    return { shapeIndex, matrix };
  };

  const clearTopRows = (count) => {
    const removed = new Set();
    const limit = Math.min(ROWS, count);
    for (let r = 0; r < limit; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c]) {
          board[r][c] = null;
          removed.add(r * COLS + c);
        }
      }
    }
    if (removed.size > 0) spawnClearParticles(removed, false);
  };

  const countTopOverflow = () => {
    let n = 0;
    const depth = Math.min(3, ROWS);
    for (let r = 0; r < depth; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c]) n++;
      }
    }
    return Math.max(1, n);
  };

  const spawnJamSparks = (saltBase) => {
    // Deterministic sparks and slag debris bursting along the feed chute.
    for (let c = 0; c < COLS; c += 2) {
      pushBurst(
        BX + c * CELL + 6,
        BY + 4 + ((c * 3) % 10),
        c % 4 === 0 ? "#ffd06a" : c % 4 === 2 ? "#ff8a7a" : "#b9876a",
        4,
        saltBase + c * 3
      );
    }
    pushBurst(BX + 60, BY + 8, "#ffd06a", 12, saltBase + 91);
  };

  const startFailureBeat = (kind, duration, title, lines, accent, overflow) => {
    failureBeat = {
      kind,
      timer: duration,
      duration,
      age: 0,
      shake: FAIL_SHAKE_TIME,
      shakeDuration: FAIL_SHAKE_TIME,
      title,
      lines,
      accent,
      overflow,
      pulse: 0,
    };
    spawnJamSparks(kind === "lockout" ? 9 : kind === "shield" ? 61 : 33);
  };

  const finishFailureBeat = () => {
    const fb = failureBeat;
    failureBeat = null;
    if (!fb) return;
    if (fb.kind === "lockout") {
      state = "over";
      message = `Feed chute jammed on ${levelCfg.name}. ${fb.overflow} slag blocks overflowed the bay. ${levelCfg.worldName} goes cold... for now.`;
      return;
    }
    if (fb.kind === "shield") {
      clearTopRows(3);
      addScore(50);
      flash("SHIELD RECYCLED THE JAM!", "#b7c8ff", 1.4);
      message = "";
      spawnPiece();
      return;
    }
    // Life-loss jam: vent the top rows, then feed the next fragment.
    clearTopRows(4);
    flash(`CHUTE JAM! ${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT`, "#ff8a7a", 1.8);
    message = "";
    spawnPiece();
  };

  const handleChuteJam = () => {
    if (state !== "playing") return;
    if (banner || failureBeat || completeBeat) return;
    const overflow = countTopOverflow();
    if (shield > 0) {
      shield -= 1;
      startFailureBeat(
        "shield",
        FAIL_SHIELD_TIME,
        "SHIELD ABSORBED THE JAM",
        [
          `${overflow} SLAG BLOCKS HIT THE FEED CHUTE`,
          "SHIELD CELL SPENT - VENTING TOP 3 ROWS",
        ],
        "#9db4ff",
        overflow
      );
      return;
    }
    lives -= 1;
    if (lives <= 0) {
      lives = 0;
      piece = null;
      startFailureBeat(
        "lockout",
        FAIL_LOCKOUT_TIME,
        "FOUNDRY LOCKOUT",
        [
          `CHUTE JAMMED - ${overflow} SLAG BLOCKS OVERFLOWED THE BAY`,
          "CLEAN 4+ CLUSTERS OR FILL ROWS BEFORE THE CHUTE FILLS",
          `${levelCfg.world}-${levelCfg.stage} ${levelCfg.name} GOES COLD - REFIT AND RETRY`,
        ],
        "#ff6a5a",
        overflow
      );
      message = `Feed chute jammed on ${levelCfg.name}. ${overflow} slag blocks overflowed the bay. ${levelCfg.worldName} goes cold... for now.`;
      return;
    }
    startFailureBeat(
      "jam",
      FAIL_JAM_TIME,
      "CHUTE JAM!",
      [
        `${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT - ${overflow} SLAG BLOCKS OVERFLOWED`,
        "VENTING TOP 4 ROWS - KEEP THE CHUTE CLEAR",
      ],
      "#ff8a7a",
      overflow
    );
    message = `Chute jammed on ${levelCfg.name}; vented 4 slag rows. ${lives} ${lives === 1 ? "life" : "lives"} left.`;
  };

  const blueprintSpawn = (bp) => {
    const matrix = cloneMatrix(bp.matrix);
    const n = matrix.length;
    let minC = n;
    let maxC = -1;
    let minR = n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
          if (r < minR) minR = r;
        }
      }
    }
    const width = maxC - minC + 1;
    const startX = Math.floor((COLS - width) / 2) - minC;
    const startY = -minR;
    if (collides(matrix, startX, startY)) return null;
    return { shapeIndex: bp.shapeIndex, matrix, x: startX, y: startY };
  };

  function spawnPiece() {
    if (state !== "playing") return;
    if (!nextPiece) nextPiece = makeBlueprint();
    const bp = nextPiece;
    const placed = blueprintSpawn(bp);
    if (!placed) {
      piece = null;
      handleChuteJam();
      return;
    }
    piece = placed;
    nextPiece = makeBlueprint();
    dropTimer = 0;
    swapUsed = false;
    const tipCodes = new Set();
    for (let r = 0; r < piece.matrix.length; r++) {
      for (let c = 0; c < piece.matrix.length; c++) {
        const code = SPECIAL_CODE_TO_NAME[piece.matrix[r][c]];
        if (code) tipCodes.add(code);
      }
    }
    for (const code of tipCodes) queueSpecialTip(code);
  }

  const trySwap = () => {
    if (!levelCfg.allowSwap || !piece || !nextPiece || swapUsed) return false;
    const placed = blueprintSpawn(nextPiece);
    if (!placed) {
      flash("NO ROOM TO SWAP", "#ff8a7a", 1.0);
      return false;
    }
    const held = { shapeIndex: piece.shapeIndex, matrix: cloneMatrix(piece.matrix) };
    const oldShape = nextPiece.shapeIndex;
    nextPiece = held;
    piece = placed;
    swapUsed = true;
    dropTimer = 0;
    addFloater(BX + 60, BY + 12, "SWAPPED", "#bfe9ff");
    pushBurst(BX + 60, BY + 8, PALETTE[oldShape] ? PALETTE[oldShape].base : "#bfe9ff", 8, (level | 0) + 51);
    return true;
  };

  const canMove = (dx, dy, matrix = null) => {
    if (!piece) return false;
    const m = matrix || piece.matrix;
    return !collides(m, piece.x + dx, piece.y + dy);
  };

  const tryMove = (dx) => {
    if (!piece) return false;
    if (canMove(dx, 0)) {
      piece.x += dx;
      return true;
    }
    return false;
  };

  const tryRotate = () => {
    if (!piece) return;
    const rotated = rotateCW(piece.matrix);
    const kicks = [0, -1, 1, -2, 2];
    for (const dx of kicks) {
      if (!collides(rotated, piece.x + dx, piece.y)) {
        piece.matrix = rotated;
        piece.x += dx;
        return;
      }
    }
  };

  const makeGarbageRow = (gaps, hardChance, hot) => {
    const row = emptyRow();
    const gapCols = new Set();
    let guard = 0;
    while (gapCols.size < gaps && guard < 50) {
      gapCols.add(rng.int(0, COLS - 1));
      guard++;
    }
    for (let c = 0; c < COLS; c++) {
      if (gapCols.has(c)) continue;
      const hard = hardChance > 0 && rng.chance(hardChance);
      row[c] = { ci: 0, slag: true, hard, hot: !!hot, special: null };
    }
    return row;
  };

  const pushGarbageRow = (gaps, hardChance, hot) => {
    for (let r = 0; r < ROWS - 1; r++) board[r] = board[r + 1];
    board[ROWS - 1] = makeGarbageRow(gaps, hardChance, hot);
    if (piece) piece.y -= 1;
  };

  const crusherTargetRow = (col) => {
    for (let r = 0; r < ROWS; r++) {
      if (board[r][col]) return r - 1;
    }
    return ROWS - 1;
  };

  const updateCrusher = (dt) => {
    if (!levelCfg.crusherEvery) return;
    const every = crusherEveryNow();
    if (!crusher) {
      crusherTimer -= dt;
      if (crusherTimer <= 0) {
        crusher = { col: rng.int(0, COLS - 1), y: 0 };
        flash("CRUSHER ARMING!", "#ff8a6a", 1.1);
      }
      return;
    }
    crusher.y += dt * 13 * tuning.pressureMul;
    const target = crusherTargetRow(crusher.col);
    if (target < 0) {
      if (crusher.y >= 1) {
        flash("CRUSHER BLOCKED!", levelCfg.palette.gold, 1.1);
        crusher = null;
        crusherTimer = every;
      }
      return;
    }
    if (crusher.y >= target) {
      if (pieceOccupies(crusher.col, target)) {
        crusher.y = Math.max(0, target - 0.05);
        return;
      }
      if (!board[target][crusher.col] || !board[target][crusher.col].hard) {
        board[target][crusher.col] = {
          ci: 0,
          slag: true,
          hard: true,
          hot: false,
          special: null,
        };
        spawnClearParticles(new Set([target * COLS + crusher.col]), false);
        addCellFloater(crusher.col, target, "STAMP", "#ff9a7a");
        flash("CRUSHER STAMP!", "#ff8a6a", 1.2);
      }
      crusher = null;
      crusherTimer = every;
    }
  };

  const triggerHeatSurge = () => {
    heat = 30;
    pushGarbageRow(levelCfg.garbageGaps, garbageHardNow(), true);
    flash("FURNACE SURGE! VENT WITH CLEARS!", "#ffb04a", 1.8);
    pushBurst(BX + 60, BY + ROWS * CELL - 8, "#ff9a3c", 22, 21);
    for (let c = 0; c < COLS; c++) {
      if (board[ROWS - 1][c]) {
        pushBurst(BX + c * CELL + 6, BY + (ROWS - 1) * CELL + 6, "#ffd06a", 2, c + 31);
      }
    }
  };

  const triggerPressureBurst = () => {
    const cfg = levelCfg;
    const rows = Math.max(1, cfg.pressureBurstRows || 1);
    for (let i = 0; i < rows; i++) {
      pushGarbageRow(cfg.garbageGaps || 2, garbageHardNow() || 0.4, false);
    }
    pressure = 44;
    flash("SEAM BURST! VENT WITH CLEARS!", "#ff7a96", 1.8);
    pushBurst(BX + 60, BY + ROWS * CELL - 8, "#ff7a96", 20, 27);
  };

  const syncBossPhase = () => {
    const phases = levelCfg.bossPhases;
    if (!phases || phases.length === 0) return;
    let idx = 0;
    for (let i = 0; i < phases.length; i++) {
      if (clears >= phases[i].at) idx = i;
    }
    if (idx > bossPhaseIndex) {
      bossPhaseIndex = idx;
      const phase = phases[idx];
      if (phase.surge) pressure = Math.min(100, pressure + phase.surge);
      flash(`PHASE ${idx + 1}: ${phase.name}`, levelCfg.palette.accent, 1.8);
      pushBurst(BX + 60, BY + 62, levelCfg.palette.accent, 20, 71 + idx * 13);
    }
  };

  const maybeHazardAfterLock = () => {
    const cfg = levelCfg;
    const garbageEvery = garbageEveryNow();
    if (garbageEvery > 0) {
      locksSinceGarbage++;
      if (locksSinceGarbage >= garbageEvery) {
        locksSinceGarbage = 0;
        pushGarbageRow(cfg.garbageGaps, garbageHardNow(), false);
        flash("SLAG SURGE!", "#ff9a6a", 1.3);
        pushBurst(BX + 60, BY + ROWS * CELL - 6, "#b9876a", 14, 17);
      }
    }
    const pressureLock = pressurePerLockNow();
    if (pressureLock > 0 && state === "playing" && !banner) {
      pressure += pressureLock;
      if (pressure >= 100) triggerPressureBurst();
    }
    const rivalQuota = rivalQuotaNow();
    if (rivalQuota > 0 && state === "playing" && !banner) {
      rivalLocks++;
      const every = rivalEveryLocksNow();
      if (rivalLocks >= every) {
        rivalLocks = 0;
        rival++;
        const rivalName = cfg.rivalEach || "RIVAL";
        if (rival >= rivalQuota) {
          rival = 0;
          pushGarbageRow(
            cfg.garbageGaps || 2,
            Math.max(0.35, garbageHardNow() || 0),
            false
          );
          flash(`${rivalName.toUpperCase()} STAMPS THE MOLD!`, "#ffc45c", 1.5);
          pushBurst(BX + 60, BY + ROWS * CELL - 6, "#ffc45c", 12, 19);
        } else {
          flash(`${rivalName.toUpperCase()} FORGES ${rival}/${rivalQuota}`, "#ffc45c", 0.85);
        }
      }
    }
  };

  const checkLevelComplete = () => {
    if (state !== "playing" || banner || failureBeat || completeBeat) return;
    const target = targetNow();
    const goldGoal = goldGoalNow();
    if (clears < target || goldCollected < goldGoal) return;
    let clearBonus = Math.round((500 * level + lives * 100) * tuning.bonusMul);
    if (level === 6) {
      // Heart Forge reward: Warden's Temper (extra life, shield, big bonus).
      clearBonus += Math.round(2000 * tuning.bonusMul);
      shield = Math.min(2, shield + 1);
      lives = Math.min(5, lives + 1);
    }
    if (level === 9) {
      // Sky Crucible reward: Sky Temper (extra life, shield, big bonus).
      clearBonus += Math.round(1500 * tuning.bonusMul);
      shield = Math.min(2, shield + 1);
      lives = Math.min(5, lives + 1);
    }
    if (level === LEVELS_TOTAL) {
      // Final Core reward: Prime Temper bonus, then campaign epilogue beat.
      clearBonus += Math.round(3000 * tuning.bonusMul);
      shield = Math.min(2, shield + 1);
    }
    addScore(clearBonus);
    const bonusAwarded = Math.round(clearBonus * tuning.scoreMul);
    if (level >= LEVELS_TOTAL) {
      const nextC = nextCycle(cycle);
      // Victory beat: campaign epilogue + stats + next cycle BEFORE "won".
      completeBeat = {
        kind: "complete",
        age: 0,
        timer: COMPLETE_BEAT_TIME,
        duration: COMPLETE_BEAT_TIME,
        skipDelay: COMPLETE_SKIP_DELAY,
        bonusAwarded,
        nextCycle: nextC,
        level,
        clears,
        target,
        goldCollected,
        goldGoal,
        score,
        elapsed,
        lives,
        shield,
        cycle,
        maxCycle: cycle >= MAX_CYCLE,
      };
      message = "";
      piece = null;
      pushBurst(BX + 60, BY + 42, "#ffe27a", 28, 41);
      pushBurst(BX + 60, BY + 96, "#ffb066", 22, 57);
      pushBurst(BX + 60, BY + 140, "#ffe27a", 18, 73);
      return;
    }
    pendingLevel = level + 1;
    const nextCfg = LEVELS[level];
    const statLine = `CLEARS ${Math.min(clears, target)}/${target}${
      goldGoal > 0 ? `  GOLD ${Math.min(goldCollected, goldGoal)}/${goldGoal}` : ""
    }  |  +${bonusAwarded} BONUS`;
    if (nextCfg.world !== levelCfg.world) {
      const worldTitles = {
        1: "CORE FORGED - FOUNDRY STATION RELIT",
        2: "HEART TEMPERED - THE UNDERFORGE YIELDS",
        3: "SKY CRUCIBLE CALMED - FIRST CORE OPENS",
      };
      banner = {
        kind: "clear",
        title: `WORLD ${levelCfg.world} CLEAR`,
        subtitle: worldTitles[levelCfg.world] || `${levelCfg.worldName} CLEARED`,
        lines: [
          statLine,
          CLEAR_STORY[level],
          `NEXT: WORLD ${nextCfg.world} - ${nextCfg.worldName}`,
          `${nextCfg.world}-${nextCfg.stage} ${nextCfg.name} - ${nextCfg.subtitle}`,
        ],
        timer: WORLD_CLEAR_CARD_TIME,
        duration: WORLD_CLEAR_CARD_TIME,
        preDelay: CLEAR_PRE_DELAY,
        skipDelay: CLEAR_SKIP_DELAY,
        skippable: true,
        age: 0,
      };
    } else {
      banner = {
        kind: "clear",
        title: "STAGE CLEAR",
        subtitle: `${levelCfg.world}-${levelCfg.stage} ${levelCfg.name}`,
        lines: [
          statLine,
          CLEAR_STORY[level] || levelCfg.desc,
          `NEXT: ${nextCfg.world}-${nextCfg.stage} ${nextCfg.name} - ${nextCfg.subtitle}`,
        ],
        timer: CLEAR_CARD_TIME,
        duration: CLEAR_CARD_TIME,
        preDelay: CLEAR_PRE_DELAY,
        skipDelay: CLEAR_SKIP_DELAY,
        skippable: true,
        age: 0,
      };
    }
    pushBurst(BX + 60, BY + 96, "#ffe27a", 24, 23);
  };

  const resolveClears = (extra) => {
    const bonusClears = extra && extra.bonusClears ? extra.bonusClears : 0;
    const quotaBonus = extra && extra.quotaClears ? extra.quotaClears : 0;
    const extraRemoved = extra && extra.removedKeys ? extra.removedKeys : new Set();
    const specialLabel = extra && extra.specialLabel ? extra.specialLabel : "";
    const specialScore = extra && extra.specialScore ? extra.specialScore : 0;

    const fullFlags = new Array(ROWS).fill(false);
    const fullRowKeys = new Set();
    let fullRows = 0;
    for (let r = 0; r < ROWS; r++) {
      let full = true;
      for (let c = 0; c < COLS; c++) {
        if (!board[r][c]) {
          full = false;
          break;
        }
      }
      if (full) {
        fullFlags[r] = true;
        fullRows++;
        for (let c = 0; c < COLS; c++) fullRowKeys.add(r * COLS + c);
      }
    }

    const analysis = analyzeClusters(board);
    const clusters = analysis.clusters;
    const clusterCells = analysis.clusterCells;
    const clusterBonus = analysis.clusterBonus;
    const largestCluster = analysis.largest;

    if (fullRows === 0 && clusters === 0 && bonusClears === 0) {
      chain = 0;
      return false;
    }

    const removed = new Set(extraRemoved);
    for (let r = 0; r < ROWS; r++) {
      if (fullFlags[r]) {
        for (let c = 0; c < COLS; c++) removed.add(r * COLS + c);
      }
    }
    for (const key of clusterCells) removed.add(key);

    for (const key of clusterCells) {
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      if (!fullFlags[r]) board[r][c] = null;
    }
    if (fullRows > 0) {
      const kept = [];
      for (let r = 0; r < ROWS; r++) if (!fullFlags[r]) kept.push(board[r]);
      const nextBoard = [];
      for (let r = 0; r < fullRows; r++) nextBoard.push(emptyRow());
      for (const row of kept) nextBoard.push(row);
      board = nextBoard;
    }

    const total = fullRows + clusters + bonusClears;
    const quotaGain = fullRows + clusters + quotaBonus;
    clears += quotaGain;
    syncBossPhase();
    chain += 1;
    const mult = multPowerNow();
    let raw = 0;
    if (fullRows > 0) raw += fullRows * 200 + Math.max(0, fullRows - 1) * 150;
    if (clusters > 0) raw += clusters * 120 + clusterBonus;
    if (chain > 1) raw += (chain - 1) * 75;
    const gained = Math.round(raw * mult * tuning.bonusMul);
    addScore(gained);
    lockFlash = 0.22;
    spawnClearParticles(removed, clusters > 0);

    let callout = "";
    let calloutColor = "#9ff7ff";
    if (clusters > 0 && fullRows > 0) {
      callout = `FUSE x${largestCluster} + ROW x${fullRows}`;
    } else if (clusters > 0) {
      callout = `FUSE x${largestCluster}`;
      calloutColor = "#9ff7ff";
    } else if (fullRows > 0) {
      callout = `ROW CLEAR x${fullRows}`;
      calloutColor = "#ffd27a";
    } else {
      callout = specialLabel || "CLEAR";
      calloutColor = "#8fe9ff";
    }
    const completeOutPoints = Math.round(
      specialScore * mult * tuning.bonusMul * tuning.scoreMul
    );
    const displayedPoints = gained > 0 ? gained : completeOutPoints;
    clearFx = {
      text: callout,
      points: displayedPoints,
      chain,
      cells: removed,
      clusterCells,
      fullRowKeys,
      color: calloutColor,
      timer: 0.72,
      maxTimer: 0.72,
    };
    if (levelCfg.heatRate > 0) {
      heat = Math.max(0, heat - (levelCfg.heatClear + total * 4));
    }
    if (levelCfg.pressureRate > 0 || levelCfg.pressurePerLock > 0) {
      pressure = Math.max(0, pressure - (levelCfg.pressureVent || 0) - total * (levelCfg.pressureClear || 0));
    }
    if (rivalQuotaNow() > 0 && rival > 0 && (fullRows > 0 || clusters > 0)) {
      rival = Math.max(0, rival - 1);
    }
    return true;
  };

  const lockPiece = () => {
    if (!piece || state !== "playing") return;
    const shapeIndex = piece.shapeIndex;
    const matrix = piece.matrix;
    const n = matrix.length;
    const px = piece.x;
    const py = piece.y;
    let recyclePickup = false;
    let quotaClears = 0;
    let baseBonus = 0;
    let gotGold = 0;
    const extraRemoved = new Set();
    const bombs = [];

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = matrix[r][c];
        if (!v) continue;
        const gy = py + r;
        const gx = px + c;
        if (gy < 0 || gy >= ROWS || gx < 0 || gx >= COLS) continue;
        if (v === 3) {
          board[gy][gx] = { ci: GOLD_CI, slag: false, hard: false, hot: false, special: "gold" };
          goldCollected++;
          gotGold++;
          baseBonus += 150 + level * 25;
          addCellFloater(gx, gy, "+INGOT", "#ffe27a");
        } else if (v === 4) {
          bombs.push([gy, gx]);
        } else if (v === 5) {
          multTimer = Math.max(multTimer, 16 * Math.min(2, tuning.bonusMul));
          baseBonus += 100;
          addCellFloater(gx, gy, `x${multPowerNow()} MULT`, "#ff8ae0");
          pushBurst(BX + gx * CELL + 6, BY + gy * CELL + 6, "#ff8ae0", 8, gx + gy + 5);
        } else if (v === 6) {
          recyclePickup = true;
          baseBonus += 80;
          addCellFloater(gx, gy, "RECYCLE", "#8dff9f");
        } else if (v === 7) {
          shield = Math.min(2, shield + 1);
          baseBonus += 100;
          addCellFloater(gx, gy, "SHIELD+1", "#b7c8ff");
        } else if (v === 8) {
          board[gy][gx] = { ci: shapeIndex, slag: false, hard: false, hot: false, special: "prism" };
          baseBonus += 30;
        } else if (v === 9) {
          board[gy][gx] = { ci: shapeIndex, slag: false, hard: false, hot: false, special: "quench" };
          baseBonus += 90;
          if (levelCfg.pressureRate > 0 || levelCfg.pressurePerLock > 0 || (levelCfg.rivalQuota || 0) > 0) {
            pressure = Math.max(0, pressure - 28);
          }
          if (levelCfg.heatRate > 0) heat = Math.max(0, heat - 28);
          addCellFloater(gx, gy, "QUENCH VENT", "#b9ffe8");
          pushBurst(BX + gx * CELL + 6, BY + gy * CELL + 6, "#b9ffe8", 8, gx * 2 + gy + 13);
        } else {
          board[gy][gx] = {
            ci: shapeIndex,
            slag: v === 2,
            hard: false,
            hot: false,
            special: null,
          };
        }
      }
    }

    if (gotGold > 0) {
      addFloater(BX + 60, BY + 12, "INGOT SECURED", "#ffe27a");
    }

    // Clear orbs detonate after the fragment settles.
    let bonusClears = 0;
    let specialLabel = "";
    for (const bomb of bombs) {
      const br = bomb[0];
      const bc = bomb[1];
      bonusClears += 1;
      let hitCount = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = br + dr;
          const cc = bc + dc;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
          const cell = board[rr][cc];
          if (cell && !cell.hard) {
            board[rr][cc] = null;
            extraRemoved.add(rr * COLS + cc);
            hitCount++;
          }
        }
      }
      baseBonus += 180 + hitCount * 12;
      specialLabel = "ORB BLAST 3x3";
      addCellFloater(bc, br, "ORB BLAST", "#8fe9ff");
      pushBurst(BX + bc * CELL + 6, BY + br * CELL + 6, "#8fe9ff", 12, bc * 3 + br + 7);
    }

    if (recyclePickup) {
      let count = 0;
      const rr = ROWS - 1;
      for (let c = 0; c < COLS; c++) {
        if (board[rr][c]) {
          extraRemoved.add(rr * COLS + c);
          board[rr][c] = null;
          count++;
        }
      }
      if (count > 0) {
        for (let r = ROWS - 1; r > 0; r--) board[r] = board[r - 1];
        board[0] = emptyRow();
        bonusClears += 1;
        quotaClears += 1;
        baseBonus += 120 + count * 10;
        specialLabel = specialLabel ? `${specialLabel} + RECYCLER` : "RECYCLER ROW";
        addFloater(BX + 60, BY + ROWS * CELL - 16, "BOTTOM ROW RECYCLED", "#8dff9f");
        pushBurst(BX + 60, BY + ROWS * CELL - 6, "#8dff9f", 14, 33);
      }
    }

    if (baseBonus > 0) addScore(baseBonus * multPowerNow() * tuning.bonusMul);

    piece = null;
    resolveClears({
      bonusClears,
      quotaClears,
      removedKeys: extraRemoved,
      specialLabel,
      specialScore: bonusClears > 0 ? baseBonus : 0,
    });
    checkLevelComplete();
    if (banner || failureBeat || completeBeat || state !== "playing") return;
    maybeHazardAfterLock();
    if (banner || failureBeat || completeBeat || state !== "playing") return;
    spawnPiece();
  };

  const hardDrop = () => {
    if (!piece) return;
    let dist = 0;
    while (canMove(0, 1)) {
      piece.y++;
      dist++;
    }
    addScore(dist * 2);
    lockPiece();
  };

  const stepGravity = (soft) => {
    if (!piece) return;
    if (canMove(0, 1)) {
      piece.y++;
      if (soft) addScore(1);
    } else {
      lockPiece();
    }
  };

  const captureCheckpoint = () => ({
    v: CHECKPOINT_VERSION,
    seed: currentSeed,
    level,
    world: levelCfg.world,
    stage: levelCfg.stage,
    cycle,
    score,
    lives,
    shield,
    elapsed: Math.round(elapsed * 100) / 100,
  });

  function enterLevel(n, showIntro) {
    level = Math.max(1, Math.min(LEVELS_TOTAL, n));
    levelCfg = LEVELS[level - 1];
    rng = createRng(mixCycleSeed(stageSeed(currentSeed, level), cycle));
    board = makeBoard();
    piece = null;
    nextPiece = null;
    clears = 0;
    goldCollected = 0;
    bossPhaseIndex = 0;
    chain = 0;
    heat = levelCfg.heatStart || 0;
    pressure = 0;
    rival = 0;
    rivalLocks = 0;
    swapUsed = false;
    levelElapsed = 0;
    dropTimer = 0;
    dasDir = 0;
    dasTimer = 0;
    lockFlash = 0;
    blueprintsMade = 0;
    goldPity = 0;
    locksSinceGarbage = 0;
    crusher = null;
    crusherTimer = crusherEveryNow() || 0;
    particles = [];
    floaters = [];
    flashMsg = null;
    clearFx = null;
    tutorialTip = null;
    multTimer = 0;
    banner = null;
    failureBeat = null;
    completeBeat = null;
    pendingLevel = 0;
    message = "";
    nextPiece = makeBlueprint();
    spawnPiece();
    if (showIntro && state === "playing") {
      const target = targetNow();
      const goldGoal = goldGoalNow();
      const targetLine =
        goldGoal > 0
          ? `TARGET: ${target} CLEARS + ${goldGoal} GOLD INGOTS`
          : `TARGET: ${target} CLEARS`;
      const lines = [
        levelCfg.desc,
        "CLEAR: CONNECT 4+ SAME-COLOR CELLS OR FILL A ROW",
        targetLine,
        STAGE_SPECIAL_HINTS[level] || "FUSE 4+ SAME-COLOR CELLS OR FILL A ROW",
      ];
      if (cycle > 1) {
        lines.push(
          `CYCLE ${cycle}: QUOTA x${fmtMul(tuning.enemyHpMul)}  PRESSURE x${fmtMul(tuning.pressureMul)}  SCORE x${fmtMul(tuning.scoreMul)}`
        );
      }
      banner = {
        kind: "intro",
        title: `${levelCfg.world}-${levelCfg.stage} ${levelCfg.name}`,
        subtitle: levelCfg.subtitle,
        lines,
        timer: 2.7,
        duration: 2.7,
        skippable: true,
        age: 0,
      };
    }
    stageCheckpoint = captureCheckpoint();
  }

  const restoreCheckpoint = (cp, showIntro) => {
    setCycle(cp.cycle);
    currentSeed = cp.seed;
    score = cp.score;
    lives = cp.lives;
    shield = cp.shield;
    chain = 0;
    multTimer = 0;
    elapsed = cp.elapsed;
    particles = [];
    floaters = [];
    clearFx = null;
    tutorialTip = null;
    pendingTips = [];
    seenSpecials = new Set();
    banner = null;
    failureBeat = null;
    completeBeat = null;
    pendingLevel = 0;
    message = "";
    flashMsg = null;
    state = "playing";
    enterLevel(cp.level, showIntro);
  };

  const beginRun = (showIntro, runSeed = baseSeed, runCycle = 1) => {
    setCycle(runCycle);
    currentSeed = runSeed;
    rng = createRng(currentSeed);
    score = 0;
    lives = 3;
    shield = 0;
    chain = 0;
    multTimer = 0;
    elapsed = 0;
    particles = [];
    floaters = [];
    clearFx = null;
    tutorialTip = null;
    pendingTips = [];
    seenSpecials = new Set();
    banner = null;
    failureBeat = null;
    completeBeat = null;
    pendingLevel = 0;
    message = "";
    flashMsg = null;
    state = "playing";
    enterLevel(1, showIntro);
  };

  const startRun = () => {
    if (!isTierUnlocked(selectedTier, progressState)) return false;
    if (continueFeasibleNow()) {
      restoreCheckpoint(titleCheckpoint, true);
    } else {
      beginRun(true, baseSeed, tierCycleFor(selectedTier));
    }
    titleCheckpoint = null;
    return true;
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    progressState = normalizeProgress(
      Object.prototype.hasOwnProperty.call(opts, "progress") ? opts.progress : emptyProgress()
    );
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    } else if (opts.skipTitle === true) {
      cp = sanitizeCheckpoint(stageCheckpoint);
    }
    currentSeed = cp ? cp.seed : baseSeed;
    titleTime = 0;
    rng = createRng(currentSeed);
    state = "title";
    level = cp ? cp.level : 1;
    levelCfg = LEVELS[level - 1] || LEVELS[0];
    setCycle(cp ? cp.cycle : 1);
    selectedTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    board = makeBoard();
    piece = null;
    nextPiece = null;
    score = 0;
    lives = 3;
    shield = 0;
    clears = 0;
    goldCollected = 0;
    bossPhaseIndex = 0;
    chain = 0;
    multTimer = 0;
    elapsed = 0;
    levelElapsed = 0;
    dropTimer = 0;
    dasDir = 0;
    dasTimer = 0;
    particles = [];
    floaters = [];
    lockFlash = 0;
    flashMsg = null;
    clearFx = null;
    tutorialTip = null;
    pendingTips = [];
    seenSpecials = new Set();
    banner = null;
    failureBeat = null;
    completeBeat = null;
    pendingLevel = 0;
    message = "";
    blueprintsMade = 0;
    goldPity = 0;
    locksSinceGarbage = 0;
    crusher = null;
    crusherTimer = 0;
    heat = 0;
    pressure = 0;
    rival = 0;
    rivalLocks = 0;
    swapUsed = false;
    titleCheckpoint = cp;
    titleChoice = cp ? "continue" : "new";
    stageCheckpoint = cp;
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(false, baseSeed);
    }
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    if (state === "title") {
      titleTime += dt;
      if (isHit(input, LEFT) || isHit(input, RIGHT)) {
        const dir = isHit(input, LEFT) ? -1 : 1;
        const idx = TIERS.findIndex((tier) => tier.key === selectedTier);
        const nextIdx = Math.max(0, Math.min(TIERS.length - 1, (idx < 0 ? 0 : idx) + dir));
        const nextKey = TIERS[nextIdx].key;
        if (nextKey !== selectedTier) {
          selectedTier = nextKey;
          titleChoice =
            titleCheckpoint && selectedTier === checkpointTierKey() ? "continue" : "new";
        }
      }
      if (
        titleCheckpoint &&
        selectedTier === checkpointTierKey() &&
        (isHit(input, UP) || isHit(input, DOWN) || isHit(input, X))
      ) {
        titleChoice = titleChoice === "continue" ? "new" : "continue";
      }
      return;
    }
    if (state !== "playing") return;

    elapsed += dt;
    levelElapsed += dt;
    updateEffects(dt);

    if (completeBeat) {
      completeBeat.age += dt;
      if (
        completeBeat.age >= completeBeat.skipDelay &&
        (isHit(input, A) || isHit(input, B) || isHit(input, X))
      ) {
        completeBeat.timer = 0;
      } else {
        completeBeat.timer -= dt;
      }
      if (completeBeat.timer <= 0) {
        const cb = completeBeat;
        completeBeat = null;
        state = "won";
        const nextC = nextCycle(cycle);
        message =
          cb.maxCycle || cycle >= MAX_CYCLE
            ? "The First Alloy yields! Smith Vera tempers the First Core across all four worlds. Cycle 99 mastered!"
            : `The First Alloy yields! Smith Vera tempers the First Core across all four worlds. Cycle ${cycle} cleared - Cycle ${nextC} awaits!`;
        stageCheckpoint = null;
        pushBurst(BX + 60, BY + 96, "#ffe27a", 24, 41);
      }
      return;
    }

    if (failureBeat) {
      failureBeat.age += dt;
      if (failureBeat.shake > 0) {
        failureBeat.shake = Math.max(0, failureBeat.shake - dt);
      }
      failureBeat.pulse = 0.5 + 0.5 * Math.sin(failureBeat.age * 14);
      failureBeat.timer -= dt;
      if (failureBeat.timer <= 0) finishFailureBeat();
      return;
    }

    if (banner) {
      banner.age = (banner.age || 0) + dt;
      const preDelay = banner.preDelay || 0;
      const skipDelay = banner.skipDelay ?? 0.35;
      const wantsSkip =
        banner.skippable &&
        banner.age >= skipDelay &&
        (isHit(input, A) || isHit(input, B) || isHit(input, X));
      if (wantsSkip) {
        banner.timer = 0;
      } else if (banner.age >= preDelay) {
        banner.timer -= dt;
      }
      if (banner.timer <= 0) {
        const ended = banner;
        banner = null;
        if (ended.kind === "clear") {
          const next = pendingLevel || level + 1;
          pendingLevel = 0;
          if (next > LEVELS_TOTAL) {
            state = "won";
          } else {
            enterLevel(next, true);
          }
        }
        if (!banner && !tutorialTip) showNextTip();
      }
      return;
    }

    if (levelCfg.heatRate > 0) {
      heat += heatRateNow() * dt;
      if (heat >= 100) triggerHeatSurge();
    }
    if (levelCfg.pressureRate > 0) {
      pressure += pressureRateNow() * dt;
      if (pressure >= 100) triggerPressureBurst();
    }
    updateCrusher(dt);
    if (state !== "playing" || banner || failureBeat || completeBeat) return;
    if (!piece) return;

    let horizontalHandled = false;
    if (isHit(input, LEFT)) {
      tryMove(-1);
      dasDir = -1;
      dasTimer = DAS_DELAY;
      horizontalHandled = true;
    } else if (isHit(input, RIGHT)) {
      tryMove(1);
      dasDir = 1;
      dasTimer = DAS_DELAY;
      horizontalHandled = true;
    }
    if (!horizontalHandled) {
      const dir = isDown(input, LEFT) ? -1 : isDown(input, RIGHT) ? 1 : 0;
      if (dir === 0) {
        dasDir = 0;
      } else if (dir !== dasDir) {
        dasDir = dir;
        tryMove(dir);
        dasTimer = DAS_DELAY;
      } else {
        dasTimer -= dt;
        if (dasTimer <= 0) {
          tryMove(dir);
          dasTimer = DAS_REPEAT;
        }
      }
    }
    if (!piece) return;

    if (isHit(input, A)) tryRotate();
    if (isHit(input, X)) trySwap();

    if (isHit(input, B)) {
      hardDrop();
      return;
    }

    const soft = isDown(input, DOWN) || isHit(input, DOWN);
    const interval = soft ? SOFT_DROP : gravityIntervalNow();
    dropTimer += dt;
    let guard = 0;
    while (
      piece &&
      state === "playing" &&
      !banner &&
      !failureBeat &&
      !completeBeat &&
      dropTimer >= interval &&
      guard < 4
    ) {
      dropTimer -= interval;
      guard++;
      stepGravity(soft);
    }
    if (dropTimer > interval) dropTimer = 0;
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  const computeLockPreview = () => {
    if (!piece) return null;
    const n = piece.matrix.length;
    let ghostY = piece.y;
    while (!collides(piece.matrix, piece.x, ghostY + 1)) ghostY++;
    const temp = board.map((row) => row.slice());
    const bombs = [];
    let recycle = false;
    const effectCells = new Map();
    const ghostCells = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = piece.matrix[r][c];
        if (!v) continue;
        const gx = piece.x + c;
        const gy = ghostY + r;
        if (gy < 0 || gy >= ROWS || gx < 0 || gx >= COLS) continue;
        const key = gy * COLS + gx;
        ghostCells.push({ x: gx, y: gy, key, v });
        if (v === 3) {
          temp[gy][gx] = { ci: GOLD_CI, slag: false, hard: false, hot: false, special: "gold" };
        } else if (v === 4) {
          bombs.push([gy, gx]);
          effectCells.set(key, "bomb");
        } else if (v === 5) {
          effectCells.set(key, "mult");
        } else if (v === 6) {
          recycle = true;
          effectCells.set(key, "recycle");
        } else if (v === 7) {
          effectCells.set(key, "shield");
        } else if (v === 8) {
          temp[gy][gx] = {
            ci: piece.shapeIndex,
            slag: false,
            hard: false,
            hot: false,
            special: "prism",
          };
        } else if (v === 9) {
          temp[gy][gx] = {
            ci: piece.shapeIndex,
            slag: false,
            hard: false,
            hot: false,
            special: "quench",
          };
          effectCells.set(key, "quench");
        } else {
          temp[gy][gx] = {
            ci: piece.shapeIndex,
            slag: v === 2,
            hard: false,
            hot: false,
            special: null,
          };
        }
      }
    }

    const blastKeys = new Set();
    const blastArea = new Set();
    for (const bomb of bombs) {
      const br = bomb[0];
      const bc = bomb[1];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = br + dr;
          const cc = bc + dc;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
          blastArea.add(rr * COLS + cc);
          const cell = temp[rr][cc];
          if (cell && !cell.hard) {
            temp[rr][cc] = null;
            blastKeys.add(rr * COLS + cc);
          }
        }
      }
    }

    const recycleKeys = new Set();
    if (recycle) {
      const rr = ROWS - 1;
      for (let c = 0; c < COLS; c++) {
        if (temp[rr][c]) {
          recycleKeys.add(rr * COLS + c);
          temp[rr][c] = null;
        }
      }
      for (let r = ROWS - 1; r > 0; r--) temp[r] = temp[r - 1];
      temp[0] = emptyRow();
    }

    const fullRowKeys = new Set();
    let fullRows = 0;
    for (let r = 0; r < ROWS; r++) {
      let full = true;
      for (let c = 0; c < COLS; c++) {
        if (!temp[r][c]) {
          full = false;
          break;
        }
      }
      if (full) {
        fullRows++;
        for (let c = 0; c < COLS; c++) fullRowKeys.add(r * COLS + c);
      }
    }
    const analysis = analyzeClusters(temp);
    const willClear = new Set();
    for (const key of analysis.clusterCells) willClear.add(key);
    for (const key of fullRowKeys) willClear.add(key);
    for (const key of blastKeys) willClear.add(key);
    for (const key of recycleKeys) willClear.add(key);

    let label = "";
    if (analysis.clusters > 0 && fullRows > 0) {
      label = `FUSE x${analysis.largest} + ROW x${fullRows}`;
    } else if (analysis.clusters > 0) {
      label = `FUSE x${analysis.largest}`;
    } else if (fullRows > 0) {
      label = `ROW x${fullRows}`;
    } else if (bombs.length > 0) {
      label = "ORB 3x3 BLAST";
    } else if (recycle) {
      label = "RECYCLER ROW";
    }

    return {
      ghostY,
      ghostCells,
      effectCells,
      clusterCells: analysis.clusterCells,
      fullRowKeys,
      blastKeys,
      blastArea,
      recycleKeys,
      willClear,
      clusters: analysis.clusters,
      fullRows,
      bombs: bombs.length,
      recycle,
      label,
    };
  };

  const drawBlock = (ctx, px, py, size, cell, ghost, animate = 0) => {
    if (ghost) {
      rect(ctx, px + 1, py + 1, size - 2, size - 2, "rgba(255,255,255,0.08)");
      rect(ctx, px + 1, py + 1, size - 2, 1, "rgba(255,255,255,0.34)");
      rect(ctx, px + 1, py + size - 2, size - 2, 1, "rgba(255,255,255,0.24)");
      rect(ctx, px + 1, py + 1, 1, size - 2, "rgba(255,255,255,0.24)");
      rect(ctx, px + size - 2, py + 1, 1, size - 2, "rgba(255,255,255,0.24)");
      return;
    }
    let p;
    if (cell.hard) p = HARD_SLAG_PALETTE;
    else if (cell.slag) p = SLAG_PALETTE;
    else if (cell.special && SPECIAL_PALETTES[cell.special]) p = SPECIAL_PALETTES[cell.special];
    else p = PALETTE[cell.ci] || PALETTE[0];

    rect(ctx, px, py, size, size, "#0a0d12");
    rect(ctx, px + 1, py + 1, size - 2, size - 2, p.dark);
    rect(ctx, px + 1, py + 1, size - 3, size - 3, p.base);
    rect(ctx, px + 1, py + 1, size - 3, 2, p.light);
    rect(ctx, px + 1, py + 1, 2, size - 3, p.light);
    rect(ctx, px + 3, py + 3, Math.max(2, size - 7), 1, p.light);

    if (cell.hard) {
      // Indestructible slag cage: rivets and cross-bar.
      rect(ctx, px + size - 4, py + size - 4, 2, 2, "#1a1f26");
      rect(ctx, px + 3, py + size - 4, Math.max(2, size - 6), 1, "#e0a477");
      rect(ctx, px + 3, py + 4, 1, size - 7, "#e0a477");
    } else if (cell.slag) {
      rect(ctx, px + size - 4, py + size - 4, 2, 2, "#1a1f26");
    } else if (cell.special === "gold") {
      rect(ctx, px + 2, py + size - 5, size - 4, 2, "#fff3a8");
      rect(ctx, px + 3, py + 3, 2, 2, "#fffbe0");
    } else if (cell.special === "bomb") {
      rect(ctx, px + 3, py + 3, size - 6, size - 6, "#0b2230");
      rect(ctx, px + 4, py + 4, size - 8, size - 8, "#bff4ff");
      rect(ctx, px + 5, py + 5, 2, 2, "#ffffff");
    } else if (cell.special === "mult") {
      text(ctx, "x2", px + size / 2, py + Math.max(1, Math.floor(size / 2) - 3), {
        color: "#fff0ff",
        size: Math.max(6, Math.min(8, size - 4)),
        align: "center",
      });
    } else if (cell.special === "recycle") {
      rect(ctx, px + Math.floor(size / 2) - 1, py + 3, 2, size - 7, "#eafff0");
      rect(ctx, px + 3, py + size - 6, size - 6, 2, "#eafff0");
      rect(ctx, px + Math.floor(size / 2) - 3, py + size - 7, 6, 1, "#eafff0");
    } else if (cell.special === "shield") {
      rect(ctx, px + Math.floor(size / 2) - 1, py + 3, 2, size - 6, "#f2f6ff");
      rect(ctx, px + 3, py + Math.floor(size / 2) - 1, size - 6, 2, "#f2f6ff");
    } else if (cell.special === "prism") {
      // Faceted prism ore: bright core with cool diagonal glints.
      rect(ctx, px + Math.floor(size / 2) - 1, py + 2, 2, size - 4, "#ffffff");
      rect(ctx, px + 2, py + Math.floor(size / 2) - 1, size - 4, 2, "#7ff0e0");
      rect(ctx, px + 3, py + 3, 2, 2, "#ffffff");
      rect(ctx, px + size - 5, py + size - 5, 2, 2, "#8ab8ff");
    } else if (cell.special === "quench") {
      // Quench cell: frost diamond with a cooling cross.
      rect(ctx, px + Math.floor(size / 2) - 1, py + 2, 2, size - 4, "#ffffff");
      rect(ctx, px + 3, py + Math.floor(size / 2) - 1, size - 6, 2, "#eafff8");
      rect(ctx, px + 4, py + 3, 2, 2, "#5fd0c0");
      rect(ctx, px + size - 6, py + size - 5, 2, 2, "#2f9fb0");
    } else if (size >= 12) {
      rect(ctx, px + Math.floor(size / 2) - 1, py + Math.floor(size / 2) - 1, 2, 2, p.light);
    }

    if (cell.hot) {
      const pulse = Math.floor(animate * 6) % 2 === 0 ? "#ffd06a" : "#ff7a2a";
      rect(ctx, px + 1, py + 1, size - 2, 2, pulse);
      rect(ctx, px + 1, py + size - 3, size - 2, 1, pulse);
    }
  };

  const drawMiniBlueprint = (ctx, bp, centerX, topY, size) => {
    if (!bp) return;
    const matrix = bp.matrix;
    const n = matrix.length;
    let minR = n;
    let maxR = -1;
    let minC = n;
    let maxC = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }
    if (maxR < 0) return;
    const w = (maxC - minC + 1) * size;
    const h = (maxR - minR + 1) * size;
    const startX = Math.round(centerX - w / 2) - minC * size;
    const baseY = Math.round(topY + (54 - h) / 2);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const v = matrix[r][c];
        if (!v) continue;
        drawBlock(
          ctx,
          startX + c * size,
          baseY + (r - minR) * size,
          size,
          matrixCell(v, bp.shapeIndex),
          false,
          0
        );
      }
    }
  };

  const drawLevelBackground = (ctx) => {
    const p = levelCfg.palette;
    clear(ctx, p.bg);
    rect(ctx, 0, 24, W, H - 24, p.fieldBg);

    if (level === 1) {
      for (let i = 0; i < 5; i++) {
        const px = 12 + i * 68;
        rect(ctx, px, 24, 3, H - 24, p.girder);
        for (let ry = 34; ry < H; ry += 28) rect(ctx, px - 2, ry, 7, 5, p.bolt);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 232, 90, 8, "#382015");
      rect(ctx, 230, 232, 90, 8, "#382015");
      rect(ctx, 10, 236, 54, 3, p.floorGlow);
      rect(ctx, 256, 236, 54, 3, p.floorGlow);
    } else if (level === 2) {
      // Crucible Deck: chains, molten channels and flickering furnace pits.
      for (let i = 0; i < 4; i++) {
        const px = 18 + i * 88;
        rect(ctx, px, 24, 5, H - 24, p.girder);
        rect(ctx, px + 1, 24, 1, H - 24, p.bolt);
        for (let ry = 38; ry < 214; ry += 22) {
          rect(ctx, px - 2, ry, 9, 4, p.bolt);
          rect(ctx, px, ry + 1, 5, 1, p.panelEdge);
        }
      }
      const glow = 0.5 + 0.5 * Math.abs(Math.sin(elapsed * 1.7));
      const glowH = 6 + Math.floor(glow * 6);
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 240 - glowH, W, glowH, "#4a1d0c");
      rect(ctx, 14, 230, 86, 4, p.floorGlow);
      rect(ctx, 220, 230, 86, 4, p.floorGlow);
      rect(ctx, 44, 226 + (Math.floor(elapsed * 4) % 5), 18, 2, p.hot);
      rect(ctx, 264, 226 + (Math.floor(elapsed * 3 + 2) % 5), 22, 2, p.hot);
      // Animated bubbles in the pit.
      for (let i = 0; i < 5; i++) {
        const bx = 30 + i * 62;
        const by = 238 - ((Math.floor(elapsed * 14) + i * 11) % 14);
        rect(ctx, bx, by, 2, 2, p.hot);
      }
    } else if (level === 3) {
      // Core Mold: violet relic chamber with a pulsing core halo.
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2);
      rect(ctx, 0, 24, W, H - 24, p.fieldBg);
      for (let i = 0; i < 6; i++) {
        const px = 8 + i * 60;
        rect(ctx, px, 24, 2, H - 24, p.girder);
        for (let ry = 40; ry < 216; ry += 32) rect(ctx, px - 3, ry, 8, 2, p.bolt);
      }
      const haloR = 28 + Math.floor(pulse * 6);
      rect(ctx, 160 - haloR, 122 - haloR, haloR * 2, haloR * 2, "rgba(80,60,180,0.16)");
      rect(ctx, 160 - haloR + 8, 122 - haloR + 8, haloR * 2 - 16, haloR * 2 - 16, "rgba(123,77,255,0.14)");
      for (let i = 0; i < 7; i++) {
        const mx = 20 + ((i * 71 + Math.floor(elapsed * 9)) % 290);
        const my = 32 + ((i * 47 + Math.floor(elapsed * 5)) % 185);
        rect(ctx, mx, my, 2, 2, i % 2 === 0 ? p.gold : p.accent2);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 234, W, 2, p.floorGlow);
      rect(ctx, 20, 228, 60, 2, p.accent);
      rect(ctx, 240, 228, 60, 2, p.accent);
    } else if (level === 4) {
      // Deep Vein: crystal strata, mine struts and prismatic glints.
      for (let i = 0; i < 5; i++) {
        const px = 10 + i * 72;
        rect(ctx, px, 24, 4, H - 24, p.girder);
        rect(ctx, px + 1, 24, 1, H - 24, p.bolt);
        for (let ry = 44; ry < 218; ry += 36) rect(ctx, px - 2, ry, 8, 3, p.bolt);
      }
      const shimmer = Math.floor(elapsed * 3) % 4;
      for (let i = 0; i < 9; i++) {
        const cx = 16 + ((i * 61) % 288);
        const cy = 38 + ((i * 43) % 170);
        const len = 6 + (i % 3) * 4;
        rect(ctx, cx, cy, 2, len, i % 2 === 0 ? p.accent : p.accent2);
        rect(ctx, cx - 1, cy + (shimmer + i) % len, 4, 2, i % 3 === 0 ? p.prism : p.accent);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 226, W, 2, p.floorGlow);
      rect(ctx, 18, 232, 90, 2, p.accent2);
      rect(ctx, 212, 232, 90, 2, p.accent2);
    } else if (level === 5) {
      // Foreman's Duel: brass riveted trial floor with rival banners.
      for (let i = 0; i < 4; i++) {
        const px = 22 + i * 86;
        rect(ctx, px, 24, 6, 170, p.girder);
        rect(ctx, px + 1, 24, 1, 170, p.bolt);
        rect(ctx, px - 3, 54, 12, 4, p.panelEdge);
        rect(ctx, px - 3, 150, 12, 4, p.panelEdge);
      }
      for (let i = 0; i < 3; i++) {
        const bx = 30 + i * 104;
        rect(ctx, bx, 196, 32, 20, p.panel);
        rect(ctx, bx, 196, 32, 2, p.accent);
        rect(ctx, bx + 14, 200, 4, 12, p.accent2);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 228, W, 2, p.floorGlow);
      const beat = Math.floor(elapsed * 4) % 2;
      rect(ctx, 120 + beat * 6, 232, 20, 3, p.accent);
      rect(ctx, 180 - beat * 6, 232, 20, 3, p.hot);
    } else if (level === 6) {
      // Heart Forge: pulsing red core chamber with pressure pipes.
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
      for (let i = 0; i < 6; i++) {
        const px = 12 + i * 58;
        rect(ctx, px, 24, 3, H - 24, p.girder);
        for (let ry = 40; ry < 218; ry += 30) rect(ctx, px - 2, ry, 7, 4, p.bolt);
      }
      const haloR = 26 + Math.floor(pulse * 10);
      rect(ctx, 160 - haloR, 122 - haloR, haloR * 2, haloR * 2, "rgba(255,90,140,0.13)");
      rect(ctx, 160 - haloR + 10, 122 - haloR + 10, haloR * 2 - 20, haloR * 2 - 20, "rgba(255,170,190,0.12)");
      rect(ctx, 156, 118, 8, 8, p.hot);
      rect(ctx, 158, 120, 4, 4, "#ffe0e8");
      for (let i = 0; i < 4; i++) {
        const py = 46 + i * 42;
        rect(ctx, 6, py, 88, 2, p.panelEdge);
        rect(ctx, 226, py, 88, 2, p.panelEdge);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 231, W, 3, p.floorGlow);
      rect(ctx, 30, 227, 60, 2, p.hot);
      rect(ctx, 230, 227, 60, 2, p.hot);
    } else if (level === 7) {
      // Bellows Gate: sky lift struts, drifting cloud bands and wind chevrons.
      for (let i = 0; i < 5; i++) {
        const px = 14 + i * 72;
        rect(ctx, px, 24, 4, H - 24, p.girder);
        rect(ctx, px + 1, 24, 1, H - 24, p.bolt);
        for (let ry = 42; ry < 214; ry += 34) rect(ctx, px - 2, ry, 8, 3, p.bolt);
      }
      for (let i = 0; i < 4; i++) {
        const cy = 46 + i * 46;
        const drift = Math.floor(elapsed * (4 + i)) % 40;
        rect(ctx, 12 + ((i * 57 + drift) % 70), cy, 48, 3, p.panelInner);
        rect(ctx, 250 - ((i * 39 + drift) % 64), cy + 18, 40, 3, p.panelInner);
      }
      for (let i = 0; i < 6; i++) {
        const wy = 40 + ((i * 47 + Math.floor(elapsed * 16)) % 172);
        rect(ctx, 24 + (i * 13) % 30, wy, 10, 2, p.accent);
        rect(ctx, 276 - (i * 17) % 30, 40 + ((i * 61 + Math.floor(elapsed * 12)) % 172), 10, 2, p.accent2);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 230, W, 3, p.floorGlow);
      rect(ctx, 34, 235, 70, 2, p.accent);
      rect(ctx, 216, 235, 70, 2, p.accent);
    } else if (level === 8) {
      // Skywright's Galley: brass crane rails, hanging chains and rival banners.
      for (let i = 0; i < 4; i++) {
        const px = 20 + i * 88;
        rect(ctx, px, 24, 5, 176, p.girder);
        rect(ctx, px + 1, 24, 1, 176, p.bolt);
        for (let ry = 42; ry < 200; ry += 26) {
          rect(ctx, px - 2, ry, 9, 3, p.panelEdge);
          rect(ctx, px + 1, ry + 1, 1, 12, p.accent);
        }
        rect(ctx, px - 4, 92, 13, 4, p.accent);
      }
      for (let i = 0; i < 3; i++) {
        const bx = 34 + i * 100;
        const sway = Math.floor(Math.sin(elapsed * 2 + i) * 2);
        rect(ctx, bx + sway, 156, 26, 34, p.panel);
        rect(ctx, bx + sway, 156, 26, 2, p.accent);
        rect(ctx, bx + sway + 11, 162, 4, 20, p.accent2);
        rect(ctx, bx + sway + 4, 168, 18, 3, p.accent);
      }
      const gleam = Math.floor(elapsed * 4) % 5;
      for (let i = 0; i < 8; i++) {
        const gx = 18 + ((i * 43 + gleam * 7) % 286);
        const gy = 38 + ((i * 37) % 168);
        rect(ctx, gx, gy, 2, 2, i % 2 === 0 ? p.accent2 : p.accent);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 228, W, 2, p.floorGlow);
      rect(ctx, 24, 233, 80, 2, p.accent2);
      rect(ctx, 216, 233, 80, 2, p.accent2);
    } else if (level === 9) {
      // Summit Crucible: twilight peak halo with star glints and bellows vents.
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2);
      for (let i = 0; i < 5; i++) {
        const px = 12 + i * 74;
        rect(ctx, px, 24, 3, H - 24, p.girder);
        for (let ry = 46; ry < 214; ry += 38) rect(ctx, px - 2, ry, 7, 3, p.bolt);
      }
      const haloR = 28 + Math.floor(pulse * 8);
      rect(ctx, 160 - haloR, 120 - haloR, haloR * 2, haloR * 2, "rgba(255,210,122,0.10)");
      rect(ctx, 160 - haloR + 8, 120 - haloR + 8, haloR * 2 - 16, haloR * 2 - 16, "rgba(168,232,255,0.10)");
      rect(ctx, 156, 116, 8, 8, p.accent);
      rect(ctx, 158, 118, 4, 4, "#fff8dc");
      for (let i = 0; i < 10; i++) {
        const sx = 14 + ((i * 59) % 292);
        const sy = 32 + ((i * 41) % 178);
        const tw = (Math.floor(elapsed * 3) + i) % 4 === 0;
        rect(ctx, sx, sy, tw ? 3 : 2, tw ? 3 : 2, i % 2 === 0 ? p.accent2 : p.accent);
      }
      for (let i = 0; i < 3; i++) {
        const vx = 38 + i * 96;
        rect(ctx, vx, 188, 24, 4, p.panelEdge);
        rect(ctx, vx + 4, 180, 16, 8, p.panel);
        const up = Math.floor((elapsed * 18 + i * 7) % 18);
        rect(ctx, vx + 10, 178 - up, 3, 6, p.accent2);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 229, W, 3, p.floorGlow);
      rect(ctx, 20, 235, 70, 2, p.accent);
      rect(ctx, 230, 235, 70, 2, p.accent);
    } else if (level === 10) {
      // Mold Threshold: core gate ribs, hazard pipes and scanning beam.
      for (let i = 0; i < 6; i++) {
        const px = 10 + i * 60;
        rect(ctx, px, 24, 3, H - 24, p.girder);
        for (let ry = 36; ry < 218; ry += 28) rect(ctx, px - 2, ry, 7, 3, p.bolt);
      }
      const scanY = 34 + (Math.floor(elapsed * 22) % 176);
      rect(ctx, 0, scanY, W, 2, "rgba(127,240,224,0.14)");
      for (let i = 0; i < 4; i++) {
        const py = 50 + i * 44;
        rect(ctx, 4, py, 88, 3, p.panelEdge);
        rect(ctx, 228, py, 88, 3, p.panelEdge);
        rect(ctx, 4, py + 10, 64, 2, p.panelInner);
        rect(ctx, 252, py + 10, 64, 2, p.panelInner);
      }
      for (let i = 0; i < 4; i++) {
        const cx = 36 + i * 82;
        rect(ctx, cx, 206, 16, 10, p.panel);
        rect(ctx, cx + 2, 208, 12, 3, i % 2 === 0 ? p.hot : p.accent);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 230, W, 3, p.floorGlow);
      rect(ctx, 26, 235, 60, 2, p.accent);
      rect(ctx, 234, 235, 60, 2, p.accent);
    } else if (level === 11) {
      // Warden's Rematch: crimson arena with Warden sigil and twin seam lanes.
      for (let i = 0; i < 4; i++) {
        const px = 20 + i * 86;
        rect(ctx, px, 24, 6, 176, p.girder);
        rect(ctx, px + 1, 24, 1, 176, p.bolt);
        rect(ctx, px - 3, 58, 12, 4, p.panelEdge);
        rect(ctx, px - 3, 154, 12, 4, p.panelEdge);
      }
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.6);
      const sigil = 18 + Math.floor(pulse * 4);
      rect(ctx, 160 - sigil, 112 - sigil, sigil * 2, sigil * 2, "rgba(255,95,134,0.10)");
      rect(ctx, 154, 106, 12, 12, p.panelEdge);
      rect(ctx, 157, 109, 6, 6, p.hot);
      const lane = Math.floor(elapsed * 8) % 2;
      rect(ctx, 0, 222, W, 2, p.hot);
      rect(ctx, 0, 230, W, 2, p.accent2);
      rect(ctx, 40 + lane * 12, 232, 30, 3, p.accent);
      rect(ctx, 250 - lane * 12, 232, 30, 3, p.accent2);
      rect(ctx, 0, 224, W, 16, p.floor);
    } else {
      // Prime Core (level 12): golden multi-ring core with radial spokes and embers.
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.0);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const sx = 160 + Math.round(Math.cos(a) * 110);
        const sy = 122 + Math.round(Math.sin(a) * 92);
        rect(ctx, sx - 2, sy - 2, 4, 4, p.bolt);
        rect(ctx, sx - 1, sy - 1, 2, 2, p.accent);
      }
      for (let i = 0; i < 6; i++) {
        const px = 12 + i * 58;
        rect(ctx, px, 24, 2, H - 24, p.girder);
        for (let ry = 44; ry < 218; ry += 34) rect(ctx, px - 2, ry, 6, 3, p.bolt);
      }
      const ring = 34 + Math.floor(pulse * 12);
      rect(ctx, 160 - ring, 122 - ring, ring * 2, ring * 2, "rgba(255,226,122,0.10)");
      rect(ctx, 160 - ring + 8, 122 - ring + 8, ring * 2 - 16, ring * 2 - 16, "rgba(255,176,102,0.12)");
      rect(ctx, 160 - ring + 18, 122 - ring + 18, ring * 2 - 36, ring * 2 - 36, "rgba(255,244,200,0.12)");
      rect(ctx, 155, 117, 10, 10, p.hot);
      rect(ctx, 158, 120, 4, 4, "#fffbe8");
      for (let i = 0; i < 8; i++) {
        const ex = 20 + ((i * 47 + Math.floor(elapsed * 10)) % 280);
        const ey = 216 - ((i * 29 + Math.floor(elapsed * 24)) % 184);
        rect(ctx, ex, ey, 2, 2, i % 2 === 0 ? p.accent : p.hot);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 230, W, 3, p.floorGlow);
      rect(ctx, 28, 235, 70, 2, p.accent);
      rect(ctx, 222, 235, 70, 2, p.accent);
    }
  };

  const drawPanelFrame = (ctx, x, y, w, h) => {
    const p = levelCfg.palette;
    rect(ctx, x, y, w, h, p.panel);
    rect(ctx, x, y, w, 2, p.panelEdge);
    rect(ctx, x, y + 1, 2, h - 2, p.panelEdge);
    rect(ctx, x + w - 2, y + 1, 2, h - 2, p.panelInner);
    rect(ctx, x + 2, y + h - 2, w - 4, 2, p.panelInner);
  };

  const drawHud = (ctx) => {
    const p = levelCfg.palette;
    rect(ctx, 0, 0, W, 23, p.hud);
    rect(ctx, 0, 22, W, 1, p.hudLine);
    text(ctx, `SCORE ${score}`, 6, 8, { color: "#f2ecd2", size: 8, align: "left" });
    if (cycle > 1) {
      text(ctx, `WORLD ${levelCfg.world}-${levelCfg.stage}  ${level}/${LEVELS_TOTAL}`, W / 2, 4, {
        color: p.accent2,
        size: 7,
        align: "center",
      });
      text(
        ctx,
        `CYCLE ${cycle}  QUOTA x${fmtMul(tuning.enemyHpMul)}  SCORE x${fmtMul(tuning.scoreMul)}`,
        W / 2,
        13,
        { color: p.gold, size: 7, align: "center" }
      );
    } else {
      text(ctx, `WORLD ${levelCfg.world}-${levelCfg.stage}  ${level}/${LEVELS_TOTAL}`, W / 2, 8, {
        color: p.accent2,
        size: 8,
        align: "center",
      });
    }
    text(ctx, `LIVES ${lives}  T ${Math.floor(elapsed)}`, W - 6, 8, {
      color: lives <= 1 ? "#ff8a7a" : p.dim,
      size: 8,
      align: "right",
    });
  };

  const drawLeftPanel = (ctx) => {
    const p = levelCfg.palette;
    drawPanelFrame(ctx, 6, 28, 84, 192);
    text(ctx, levelCfg.name, 48, 40, { color: p.accent, size: 8, align: "center" });
    text(ctx, levelCfg.subtitle, 48, 52, { color: p.dim, size: 7, align: "center" });
    rect(ctx, 16, 63, 64, 1, p.panelEdge);

    text(ctx, "CLEARS", 48, 72, { color: p.accent2, size: 8, align: "center" });
    const target = targetNow();
    const goldGoal = goldGoalNow();
    text(ctx, `${Math.min(clears, target)}/${target}`, 48, 84, {
      color: p.gold,
      size: target >= 100 ? 12 : 16,
      align: "center",
    });
    if (target <= 8) {
      for (let i = 0; i < target; i++) {
        const px = 16 + (i % 4) * 16;
        const py = 106 + Math.floor(i / 4) * 13;
        rect(ctx, px, py, 10, 8, i < clears ? p.gold : "#263746");
        rect(ctx, px, py, 10, 1, i < clears ? "#fff0a8" : p.panelInner);
      }
    } else {
      rect(ctx, 16, 108, 64, 9, "#263746");
      const fill = Math.round((Math.min(clears, target) / target) * 64);
      rect(ctx, 16, 108, fill, 9, p.gold);
      rect(ctx, 16, 108, fill, 1, "#fff0a8");
    }

    let cursorY = 138;
    if (goldGoal > 0) {
      text(
        ctx,
        `INGOTS ${Math.min(goldCollected, goldGoal)}/${goldGoal}`,
        48,
        cursorY,
        { color: p.gold, size: 7, align: "center" }
      );
      cursorY += 14;
    }
    text(ctx, `CHAIN ${chain}`, 48, cursorY, {
      color: chain > 1 ? p.accent2 : p.dim,
      size: 7,
      align: "center",
    });
    cursorY += 12;
    if (multTimer > 0) {
      text(ctx, `x2 MULT ${Math.ceil(multTimer)}s`, 48, cursorY, {
        color: "#ff8ae0",
        size: 7,
        align: "center",
      });
    } else {
      text(ctx, "NO MULT", 48, cursorY, { color: p.dim, size: 7, align: "center" });
    }
    cursorY += 12;
    if (shield > 0) {
      text(ctx, `SHIELD x${shield}`, 48, cursorY, { color: "#b7c8ff", size: 7, align: "center" });
    } else {
      text(ctx, "NO SHIELD", 48, cursorY, { color: p.dim, size: 7, align: "center" });
    }

    rect(ctx, 14, 184, 68, 1, p.panelEdge);
    if (level === 1) {
      text(ctx, "CONNECT 4+", 48, 192, { color: p.dim, size: 7, align: "center" });
      text(ctx, "SAME OR ROW", 48, 204, { color: p.dim, size: 7, align: "center" });
    } else if (level === 2) {
      const leftToSlag = Math.max(0, garbageEveryNow() - locksSinceGarbage);
      text(ctx, `SLAG IN ${leftToSlag}`, 48, 192, {
        color: leftToSlag <= 2 ? p.accent : p.dim,
        size: 7,
        align: "center",
      });
      if (crusher) {
        text(ctx, "CRUSHER LIVE", 48, 204, { color: "#ff8a6a", size: 7, align: "center" });
      } else {
        text(ctx, `CRUSH ${Math.max(0, Math.ceil(crusherTimer))}s`, 48, 204, {
          color: p.dim,
          size: 7,
          align: "center",
        });
      }
    } else if (level === 3) {
      text(ctx, "HEAT", 48, 190, { color: heat > 70 ? "#ff9a3c" : p.accent2, size: 7, align: "center" });
      rect(ctx, 14, 200, 68, 9, "#0e0b20");
      const heatW = Math.round((Math.min(100, heat) / 100) * 64);
      const heatColor = heat > 70 ? "#ff6a2a" : heat > 40 ? "#ffb047" : p.accent2;
      rect(ctx, 16, 202, heatW, 5, heatColor);
      rect(ctx, 16, 202, heatW, 1, "#fff0c0");
    } else {
      const hasPressure = levelCfg.pressureRate > 0 || levelCfg.pressurePerLock > 0;
      if (hasPressure) {
        text(ctx, "PRESSURE", 48, 188, {
          color: pressure > 70 ? "#ff7a96" : p.accent2,
          size: 7,
          align: "center",
        });
        rect(ctx, 14, 197, 68, 9, "#120810");
        const pressW = Math.round((Math.min(100, pressure) / 100) * 64);
        const pressColor = pressure > 70 ? "#ff4f7d" : pressure > 40 ? "#ffb347" : p.accent;
        rect(ctx, 16, 199, pressW, 5, pressColor);
        rect(ctx, 16, 199, pressW, 1, "#fff0f4");
        const rivalQuota = rivalQuotaNow();
        if (rivalQuota > 0) {
          const rivalName = rivalShortName(levelCfg);
          text(ctx, `${rivalName} ${rival}/${rivalQuota}`, 48, 209, {
            color: "#ffc45c",
            size: 6,
            align: "center",
          });
        } else if (levelCfg.bossPhases && levelCfg.bossPhases.length > 0) {
          const phIdx = Math.max(0, Math.min(levelCfg.bossPhases.length - 1, bossPhaseIndex));
          const phase = levelCfg.bossPhases[phIdx];
          text(ctx, `P${phIdx + 1}/${levelCfg.bossPhases.length} ${phase.name}`, 48, 209, {
            color: p.accent,
            size: 6,
            align: "center",
          });
        } else if (levelCfg.crusherEvery) {
          text(ctx, `HEAT ${Math.floor(heat)} CR ${Math.max(0, Math.ceil(crusherTimer))}`, 48, 209, {
            color: heat > 70 ? "#ff9a3c" : p.accent2,
            size: 6,
            align: "center",
          });
        } else if (level === 7) {
          text(ctx, "QUENCH VENTS", 48, 209, { color: p.accent, size: 6, align: "center" });
        }
      } else {
        text(ctx, "X = SWAP", 48, 192, { color: p.accent2, size: 7, align: "center" });
        text(ctx, "PRISM MATCH", 48, 204, { color: p.dim, size: 7, align: "center" });
      }
    }
  };

  const drawRightPanel = (ctx) => {
    const p = levelCfg.palette;
    drawPanelFrame(ctx, 230, 28, 84, 192);
    text(ctx, "NEXT", 272, 40, { color: p.accent2, size: 8, align: "center" });
    rect(ctx, 242, 50, 60, 54, "#0e151d");
    rect(ctx, 242, 50, 60, 1, p.panelEdge);
    rect(ctx, 242, 103, 60, 1, p.panelEdge);
    rect(ctx, 242, 50, 1, 54, p.panelEdge);
    rect(ctx, 301, 50, 1, 54, p.panelEdge);
    if (state === "playing" && nextPiece) {
      drawMiniBlueprint(ctx, nextPiece, 272, 50, 10);
    }

    text(ctx, "BONUS", 272, 112, { color: p.dim, size: 7, align: "center" });
    const legend = [
      { color: GOLD_PALETTE.base, label: "GOLD INGOT" },
      { color: SPECIAL_PALETTES.bomb.base, label: "ORB 3x3 BLAST" },
      { color: SPECIAL_PALETTES.mult.base, label: "x2 MULT" },
      { color: SPECIAL_PALETTES.recycle.base, label: "RECYCLE ROW" },
      { color: SPECIAL_PALETTES.shield.base, label: "SHIELD JAM" },
      { color: SPECIAL_PALETTES.prism.base, label: "PRISM ANY" },
      { color: SPECIAL_PALETTES.quench.base, label: "QUENCH VENT" },
    ];
    const showLegend =
      level === 1
        ? [legend[0], legend[2]]
        : level >= 7
          ? [legend[6], legend[5], legend[0], legend[1], legend[3]]
          : level >= 4
            ? [legend[5], legend[0], legend[1], legend[3], legend[4]]
            : legend.slice(0, 5);
    for (let i = 0; i < showLegend.length; i++) {
      const row = showLegend[i];
      const ly = 124 + i * 11;
      rect(ctx, 240, ly, 7, 7, row.color);
      rect(ctx, 240, ly, 7, 1, "#ffffff");
      text(ctx, row.label, 251, ly, { color: "#d7e0e8", size: 7, align: "left" });
    }

    if (levelCfg.allowSwap) {
      text(ctx, "D-PAD MOVE", 272, 178, { color: p.dim, size: 7, align: "center" });
      text(ctx, "A ROTATE", 272, 188, { color: "#c8d3de", size: 7, align: "center" });
      text(ctx, "B DROP", 272, 198, { color: "#c8d3de", size: 7, align: "center" });
      text(ctx, "X SWAP", 272, 208, { color: p.accent2, size: 7, align: "center" });
    } else {
      text(ctx, "D-PAD MOVE", 272, 182, { color: p.dim, size: 7, align: "center" });
      text(ctx, "A ROTATE", 272, 194, { color: "#c8d3de", size: 7, align: "center" });
      text(ctx, "B DROP", 272, 206, { color: "#c8d3de", size: 7, align: "center" });
    }
  };

  const drawBoardFrame = (ctx, ox = 0, oy = 0) => {
    const p = levelCfg.palette;
    rect(ctx, 94 + ox, 23 + oy, 132, 202, p.frame);
    rect(ctx, 96 + ox, 25 + oy, 128, 198, p.frameDark);
    rect(ctx, 99 + ox, 27 + oy, 122, 194, p.field);
    rect(ctx, BX + ox, BY + oy, COLS * CELL, ROWS * CELL, p.boardBg);
    for (let c = 1; c < COLS; c++) {
      rect(ctx, BX + ox + c * CELL, BY + oy, 1, ROWS * CELL, p.grid);
    }
    for (let r = 1; r < ROWS; r++) {
      rect(ctx, BX + ox, BY + oy + r * CELL, COLS * CELL, 1, p.grid);
    }
  };

  const drawPlayfield = (ctx, ox = 0, oy = 0) => {
    const p = levelCfg.palette;
    const animate = elapsed + levelElapsed;
    const bx = BX + ox;
    const by = BY + oy;
    drawBoardFrame(ctx, ox, oy);

    // Crusher warning beam behind settled blocks.
    if (crusher) {
      const cx = bx + crusher.col * CELL;
      const blink = Math.floor(elapsed * 9) % 2 === 0;
      rect(ctx, cx, by, CELL, ROWS * CELL, blink ? "rgba(255,90,60,0.16)" : "rgba(255,90,60,0.07)");
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        drawBlock(ctx, bx + c * CELL, by + r * CELL, CELL, cell, false, animate);
      }
    }

    if (crusher) {
      const cx = bx + crusher.col * CELL;
      const cy = by + Math.floor(crusher.y * CELL);
      if (cy + CELL > by && cy < by + ROWS * CELL) {
        rect(ctx, cx, Math.max(by, cy), CELL, CELL, "#241315");
        rect(ctx, cx + 1, Math.max(by, cy) + 1, CELL - 2, CELL - 2, "#c8573a");
        rect(ctx, cx + 2, Math.max(by, cy) + 2, CELL - 4, 3, "#ffb066");
        rect(ctx, cx + 2, Math.max(by, cy) + CELL - 5, CELL - 4, 2, "#ff5a3a");
        rect(ctx, cx + 5, Math.max(by, cy) + 5, 2, 2, "#ffe0a8");
      }
    }

    const preview = piece && state === "playing" ? computeLockPreview() : null;
    if (preview) {
      const pulseOn = Math.floor(animate * 7) % 2 === 0;
      for (const key of preview.blastArea) {
        const r = Math.floor(key / COLS);
        const c = key % COLS;
        rect(ctx, BX + c * CELL + 1, BY + r * CELL + 1, CELL - 2, CELL - 2, "rgba(143,233,255,0.16)");
        if (pulseOn) outlineCell(ctx, r, c, "#8fe9ff", 1);
      }
      for (const key of preview.willClear) {
        const r = Math.floor(key / COLS);
        const c = key % COLS;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        if (!board[r][c] && !preview.blastArea.has(key)) continue;
        let color = "#b8fbff";
        if (preview.clusterCells.has(key)) color = "#c8fdff";
        else if (preview.fullRowKeys.has(key)) color = "#ffd77a";
        else if (preview.recycleKeys.has(key)) color = "#8dff9f";
        else if (preview.blastArea.has(key)) color = "#8fe9ff";
        outlineCell(ctx, r, c, color, 2);
      }
      connectCellKeys(
        ctx,
        preview.clusterCells,
        pulseOn ? "#e6ffff" : "#7fe8ff",
        false
      );
      connectCellKeys(
        ctx,
        preview.fullRowKeys,
        pulseOn ? "#fff2b0" : "#ffc45c",
        false
      );
    }

    if (piece && state === "playing") {
      const n = piece.matrix.length;
      const shapeIndex = piece.shapeIndex;
      if (preview) {
        for (const gc of preview.ghostCells) {
          const cell = matrixCell(gc.v, shapeIndex);
          drawBlock(
            ctx,
            BX + gc.x * CELL,
            BY + gc.y * CELL,
            CELL,
            cell,
            true,
            animate
          );
          const specialEffect = preview.effectCells.get(gc.key);
          if (preview.willClear.has(gc.key)) {
            let color = "#c8fdff";
            if (preview.clusterCells.has(gc.key)) color = "#c8fdff";
            else if (preview.fullRowKeys.has(gc.key)) color = "#ffd77a";
            else if (preview.recycleKeys.has(gc.key)) color = "#8dff9f";
            else if (preview.blastArea.has(gc.key)) color = "#8fe9ff";
            outlineCell(ctx, gc.y, gc.x, color, 2);
          } else if (specialEffect) {
            const tip = SPECIAL_TIPS[specialEffect];
            outlineCell(ctx, gc.y, gc.x, tip ? tip.color : "#ffffff", 2);
          } else {
            outlineCell(ctx, gc.y, gc.x, "rgba(255,255,255,0.35)", 1);
          }
        }
        if (preview.label) {
          const labelW = Math.max(58, preview.label.length * 5 + 12);
          const lx = BX + Math.round((COLS * CELL - labelW) / 2);
          const ly = BY + 2;
          rect(ctx, lx, ly, labelW, 12, "rgba(6,10,14,0.86)");
          rect(ctx, lx, ly, labelW, 1, "#b8fbff");
          rect(ctx, lx, ly + 11, labelW, 1, "#b8fbff");
          text(ctx, preview.label, BX + (COLS * CELL) / 2, ly + 3, {
            color: "#d8ffff",
            size: 7,
            align: "center",
          });
        }
      }
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const v = piece.matrix[r][c];
          if (!v) continue;
          const gy = piece.y + r;
          if (gy < 0 || gy >= ROWS) continue;
          drawBlock(
            ctx,
            BX + (piece.x + c) * CELL,
            BY + gy * CELL,
            CELL,
            matrixCell(v, shapeIndex),
            false,
            animate
          );
        }
      }
    }

    if (lockFlash > 0) {
      rect(ctx, bx, by, COLS * CELL, ROWS * CELL, "rgba(255,240,180,0.12)");
    }
  };

  const drawEffects = (ctx) => {
    if (clearFx) {
      const t = Math.max(0, Math.min(1, clearFx.timer / clearFx.maxTimer));
      for (const key of clearFx.cells) {
        const r = Math.floor(key / COLS);
        const c = key % COLS;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
        outlineCell(ctx, r, c, clearFx.color, 1);
      }
      connectCellKeys(ctx, clearFx.clusterCells, clearFx.color, true);
      connectCellKeys(ctx, clearFx.fullRowKeys, "#ffd77a", true);
      const slide = Math.round((1 - t) * 4);
      const bx = BX + 4;
      const by = BY + 46 - slide;
      rect(ctx, bx, by, COLS * CELL - 8, 30, "rgba(6,10,14,0.82)");
      rect(ctx, bx, by, COLS * CELL - 8, 1, clearFx.color);
      rect(ctx, bx, by + 29, COLS * CELL - 8, 1, clearFx.color);
      text(ctx, clearFx.text, BX + 60, by + 4, {
        color: clearFx.color,
        size: 10,
        align: "center",
      });
      const sub = clearFx.chain > 1
        ? `CHAIN x${clearFx.chain}  +${clearFx.points}`
        : `+${clearFx.points}`;
      text(ctx, sub, BX + 60, by + 16, {
        color: "#fff0a8",
        size: 8,
        align: "center",
      });
    }
    for (const p of particles) {
      const s = p.size || 2;
      rect(ctx, Math.round(p.x), Math.round(p.y), s, s, p.color);
    }
    for (const f of floaters) {
      const alpha = f.life > 0.2 ? 1 : 0;
      if (!alpha) continue;
      text(ctx, f.text, f.x, f.y, { color: f.color, size: 7, align: "center" });
    }
  };

  const drawTutorialTip = (ctx) => {
    if (!tutorialTip || banner || failureBeat || completeBeat) return;
    const p = levelCfg.palette;
    const x = 34;
    const y = 30;
    const w = 252;
    const h = 40;
    rect(ctx, x, y, w, h, "rgba(6,10,16,0.92)");
    rect(ctx, x, y, w, 2, tutorialTip.color);
    rect(ctx, x, y + h - 2, w, 2, p.panelEdge);
    rect(ctx, x + 8, y + 10, 16, 16, "#0a0d12");
    rect(ctx, x + 9, y + 11, 14, 14, tutorialTip.color);
    rect(ctx, x + 11, y + 13, 4, 4, "#ffffff");
    text(ctx, "NEW CELL: " + tutorialTip.title, x + 30, y + 5, {
      color: tutorialTip.color,
      size: 8,
      align: "left",
    });
    text(ctx, tutorialTip.text, x + 30, y + 18, {
      color: "#e8eef5",
      size: 7,
      align: "left",
    });
    const progress = Math.max(0, Math.min(1, tutorialTip.timer / tutorialTip.maxTimer));
    rect(ctx, x + 8, y + h - 5, w - 16, 2, "#1c2430");
    rect(ctx, x + 8, y + h - 5, Math.round((w - 16) * progress), 2, tutorialTip.color);
  };

  const drawBottomStrip = (ctx) => {
    const p = levelCfg.palette;
    if (flashMsg) {
      const w = 224;
      rect(ctx, (W - w) / 2, 224, w, 15, "rgba(8,10,14,0.82)");
      text(ctx, flashMsg.text, W / 2, 228, {
        color: flashMsg.color,
        size: 8,
        align: "center",
      });
    } else {
      const hints = [
        "CONNECT 4+ SAME COLOR OR FILL A ROW",
        "ORB=BLAST 3x3  RECYCLER=ROW  FUSE 4+",
        "GOLD INGOT = GOAL  FUSE 4+ OR FULL ROW",
        "PRISM JOINS ANY COLOR  FUSE 4+ OR ROW",
        "FUSE 4+ SAME COLOR OR FILL A ROW",
        "FUSE 4+ SAME COLOR OR FILL A ROW",
        "QUENCH CELL = VENT PRESSURE  FUSE 4+",
        "QUENCH VENTS PRESSURE  OUT-FORGE ORIN",
        "QUENCH VENTS PRESSURE  CLEAR FAST",
        "QUENCH VENTS HEAT + PRESSURE  WATCH CRUSHER",
        "QUENCH VENTS PRESSURE  BEAT THE FIRST WARDEN",
        "QUENCH VENTS ALL HAZARDS  TEMPER THE CORE",
      ];
      text(ctx, hints[Math.max(0, Math.min(hints.length - 1, level - 1))], W / 2, 229, {
        color: p.dim,
        size: 7,
        align: "center",
      });
    }
  };

  const drawBanner = (ctx) => {
    if (!banner) return;
    // Hold the last clear particles/callout briefly before the card appears.
    if (banner.preDelay && (banner.age || 0) < banner.preDelay) return;
    const p = levelCfg.palette;
    rect(ctx, 0, 24, W, H - 24, "rgba(4,6,10,0.66)");
    rect(ctx, 30, 44, 260, 152, "#0c1018");
    rect(ctx, 30, 44, 260, 2, p.accent);
    rect(ctx, 30, 194, 260, 2, p.accent);
    rect(ctx, 32, 46, 2, 148, p.panelEdge);
    rect(ctx, 286, 46, 2, 148, p.panelEdge);
    text(ctx, banner.title, W / 2, 55, { color: p.accent, size: 16, align: "center" });
    text(ctx, banner.subtitle, W / 2, 75, { color: p.accent2, size: 9, align: "center" });
    rect(ctx, 80, 89, 160, 1, p.panelEdge);
    for (let i = 0; i < banner.lines.length; i++) {
      const line = banner.lines[i];
      if (!line) continue;
      text(ctx, line, W / 2, 98 + i * 12, {
        color: i === 0 ? "#e8eef5" : i === 1 ? "#c8fdff" : p.gold,
        size: 7,
        align: "center",
      });
    }
    const progress = Math.max(0, Math.min(1, banner.timer / banner.duration));
    rect(ctx, 78, 166, 164, 5, "#1c2430");
    rect(ctx, 78, 166, Math.round(164 * progress), 5, p.accent);
    if (banner.skippable) {
      text(ctx, "A / B / X SKIP", W / 2, 176, { color: p.dim, size: 6, align: "center" });
    }
  };

  const drawFailureBeat = (ctx) => {
    if (!failureBeat) return;
    const fb = failureBeat;
    const pulse = fb.pulse || 0;
    const accent = fb.accent || "#ff6a5a";
    // Red warning wash over the bay and the whole field.
    rect(ctx, 0, 24, W, H - 24, `rgba(255,48,40,${(0.10 + pulse * 0.12).toFixed(2)})`);
    rect(ctx, 94, 23, 132, 202, `rgba(255,60,45,${(0.12 + pulse * 0.18).toFixed(2)})`);
    // Chute-mouth warning strips.
    const blink = Math.floor(fb.age * 16) % 2 === 0;
    rect(ctx, BX, BY - 4, COLS * CELL, 4, blink ? accent : "#7a1d1d");
    rect(ctx, BX, BY, COLS * CELL, 3, blink ? "#ffd06a" : accent);
    // Deterministic sparks and slag debris tumbling out of the chute.
    const sparks = ["#ffd06a", "#ff8a6a", "#ff5a4a", "#b9876a"];
    for (let i = 0; i < 20; i++) {
      const t = (fb.age * (1.7 + (i % 4) * 0.35) + i * 0.137) % 1;
      const sx = BX + ((i * 41 + 7) % (COLS * CELL));
      const sy = BY + 2 + Math.floor(t * (72 + ((i * 13) % 34)));
      const sz = i % 3 === 0 ? 3 : 2;
      if (sy < BY + ROWS * CELL) {
        rect(ctx, sx, sy, sz, sz, sparks[i % sparks.length]);
      }
    }
    // Readable callout card.
    const cardX = 32;
    const cardY = 64;
    const cardW = 256;
    const cardH = 112;
    rect(ctx, cardX, cardY, cardW, cardH, "rgba(10,12,18,0.94)");
    rect(ctx, cardX, cardY, cardW, 2, accent);
    rect(ctx, cardX, cardY + cardH - 2, cardW, 2, accent);
    rect(ctx, cardX + 2, cardY + 2, 2, cardH - 4, "#2a3542");
    rect(ctx, cardX + cardW - 4, cardY + 2, 2, cardH - 4, "#2a3542");
    text(ctx, fb.title, W / 2, cardY + 9, { color: accent, size: 15, align: "center" });
    text(
      ctx,
      `STAGE ${levelCfg.world}-${levelCfg.stage} ${levelCfg.name}`,
      W / 2,
      cardY + 29,
      { color: "#e8eef5", size: 7, align: "center" }
    );
    rect(ctx, W / 2 - 70, cardY + 40, 140, 1, "#3a4a5a");
    for (let i = 0; i < fb.lines.length; i++) {
      const line = fb.lines[i];
      if (!line) continue;
      text(ctx, line, W / 2, cardY + 46 + i * 12, {
        color: i === 0 ? "#ffd9d0" : i === 1 ? "#e8eef5" : "#c9d5e0",
        size: 7,
        align: "center",
      });
    }
    const prog = Math.max(0, Math.min(1, fb.timer / fb.duration));
    rect(ctx, W / 2 - 70, cardY + cardH - 20, 140, 5, "#1c2430");
    rect(ctx, W / 2 - 70, cardY + cardH - 20, Math.round(140 * prog), 5, accent);
    const hint =
      fb.kind === "lockout"
        ? "FOUNDRY GOING COLD..."
        : fb.kind === "shield"
          ? "SHIELD VENTING..."
          : "VENTING CHUTE...";
    text(ctx, hint, W / 2, cardY + cardH - 12, { color: accent, size: 6, align: "center" });
  };

  const drawCompleteBeat = (ctx) => {
    if (!completeBeat) return;
    const cb = completeBeat;
    const p = levelCfg.palette;
    const nextC = cb.nextCycle;
    const pulse = 0.5 + 0.5 * Math.sin(cb.age * 3.4);
    rect(ctx, 0, 24, W, H - 24, "rgba(12,8,4,0.76)");
    // Prime Core glow rings.
    const glowR = 74 + Math.floor(pulse * 24);
    rect(ctx, 160 - glowR, 122 - glowR, glowR * 2, glowR * 2, "rgba(255,200,90,0.10)");
    rect(
      ctx,
      160 - glowR + 18,
      122 - glowR + 18,
      glowR * 2 - 36,
      glowR * 2 - 36,
      "rgba(255,226,122,0.12)"
    );
    // Rising forge embers.
    for (let i = 0; i < 24; i++) {
      const t = (cb.age * (0.32 + (i % 4) * 0.08) + i * 0.117) % 1;
      const ex = 26 + Math.floor((i * 53 + cb.age * 8) % 268);
      const ey = 202 - Math.floor(t * 154);
      const sz = i % 3 === 0 ? 3 : 2;
      rect(ctx, ex, ey, sz, sz, i % 3 === 0 ? "#ffe27a" : i % 3 === 1 ? "#ffb066" : "#fff0c0");
    }
    // Completion card with campaign epilogue, stats, and next cycle.
    const x = 24;
    const y = 34;
    const w = 272;
    const h = 172;
    rect(ctx, x, y, w, h, "rgba(16,12,8,0.95)");
    rect(ctx, x, y, w, 2, "#ffd06a");
    rect(ctx, x, y + h - 2, w, 2, p.hot);
    rect(ctx, x + 2, y + 2, 2, h - 4, "#4a3420");
    rect(ctx, x + w - 4, y + 2, 2, h - 4, "#4a3420");
    const heading = cb.maxCycle ? `CYCLE ${cb.cycle} MASTERED` : `CYCLE ${cb.cycle} CLEAR`;
    text(ctx, heading, W / 2, y + 7, { color: "#ffe27a", size: 16, align: "center" });
    text(ctx, "THE FIRST ALLOY YIELDS - CAMPAIGN COMPLETE", W / 2, y + 25, {
      color: "#ffd0a0",
      size: 7,
      align: "center",
    });
    const cycleLine = cb.maxCycle
      ? "CYCLE 99 MASTERED - ALL FOUR WORLDS TEMPERED"
      : `CYCLE ${cb.cycle} COMPLETE - NEXT: CYCLE ${nextC}`;
    text(ctx, cycleLine, W / 2, y + 37, { color: "#fff4c8", size: 9, align: "center" });
    rect(ctx, W / 2 - 96, y + 49, 192, 1, "#5a4020");
    const story = [
      "The First Alloy yields; Smith Vera tempers the First Core.",
      "All four worlds rest: Station, Underforge, Sky Crucible, Core.",
      cb.maxCycle
        ? "Hest, Orin and the First Warden salute the eternal forge mark."
        : "Hest, Orin and the First Warden salute Vera's master mark.",
    ];
    text(ctx, story[0], W / 2, y + 54, { color: "#f4ecd0", size: 7, align: "center" });
    text(ctx, story[1], W / 2, y + 65, { color: "#e8dcc0", size: 7, align: "center" });
    text(ctx, story[2], W / 2, y + 76, { color: "#e8dcc0", size: 7, align: "center" });
    rect(ctx, W / 2 - 96, y + 87, 192, 1, "#4a3420");
    const stat1 = `CAMPAIGN ${LEVELS_TOTAL}/${LEVELS_TOTAL} STAGES  |  SCORE ${cb.score}`;
    const stat2 = `STAGE CLEARS ${Math.min(cb.clears, cb.target)}/${cb.target}${
      cb.goldGoal > 0 ? `  GOLD ${Math.min(cb.goldCollected, cb.goldGoal)}/${cb.goldGoal}` : ""
    }  TIME ${Math.floor(cb.elapsed)}s`;
    text(ctx, stat1, W / 2, y + 91, { color: "#fff0c8", size: 7, align: "center" });
    text(ctx, stat2, W / 2, y + 102, { color: "#fff0c8", size: 7, align: "center" });
    text(
      ctx,
      `SHIFT BONUS +${cb.bonusAwarded}  LIVES ${cb.lives}  SHIELD ${cb.shield}`,
      W / 2,
      y + 113,
      { color: "#ffe27a", size: 7, align: "center" }
    );
    const nextT = tuningFor(nextC);
    const tuneLine = cb.maxCycle
      ? "MAX CYCLE REACHED - THE FOUNDRY STANDS TEMPERED"
      : `NEXT CYCLE ${nextC}: QUOTA x${fmtMul(nextT.enemyHpMul)}  PRESSURE x${fmtMul(nextT.pressureMul)}  SCORE x${fmtMul(nextT.scoreMul)}`;
    text(ctx, tuneLine, W / 2, y + 125, { color: "#ffd9a0", size: 6, align: "center" });
    const prog = Math.max(0, Math.min(1, cb.timer / cb.duration));
    rect(ctx, W / 2 - 96, y + 137, 192, 5, "#1c2430");
    rect(ctx, W / 2 - 96, y + 137, Math.round(192 * prog), 5, p.hot);
    const canSkip = cb.age >= cb.skipDelay;
    text(ctx, canSkip ? "A / B SKIP" : "FIRST CORE GLOW RISING...", W / 2, y + 148, {
      color: canSkip ? "#ffe27a" : "#c0a66e",
      size: 7,
      align: "center",
    });
  };

  const drawTitle = (ctx) => {
    const t = titleTime;
    clear(ctx, "#0d131a");
    rect(ctx, 0, 0, W, H, "#0d131a");
    // Layered foundry hall.
    for (let i = 0; i < 6; i++) {
      const px = 10 + i * 58;
      rect(ctx, px, 0, 4, H, "#111b25");
      rect(ctx, px - 1, 34 + (i % 3) * 40, 6, 4, "#1c2c3a");
      rect(ctx, px - 1, 156 - (i % 2) * 34, 6, 4, "#1c2c3a");
    }
    // Furnace glow along the bottom.
    rect(ctx, 0, 214, W, 26, "#1b1512");
    rect(ctx, 0, 228, 110, 12, "#382015");
    rect(ctx, 210, 228, 110, 12, "#382015");
    const glow = 0.5 + 0.5 * Math.sin(t * 2.1);
    rect(ctx, 14, 232 + Math.floor(glow * 2), 80, 4, "#b4532a");
    rect(ctx, 226, 232 + Math.floor((1 - glow) * 2), 80, 4, "#b4532a");
    rect(ctx, 52, 224, 36, 2, "#ff8a3c");
    rect(ctx, 232, 224, 36, 2, "#ff8a3c");

    // Animated falling alloy fragments and rising embers.
    const fallCols = ["#6fe4ff", "#f2c14e", "#ff8247", "#63d98a", "#6f9cff", "#ffd23f"];
    for (let i = 0; i < 14; i++) {
      const speed = 0.11 + (i % 5) * 0.035;
      const progress = (t * speed + i * 0.173) % 1;
      const fx = 18 + ((i * 53) % 284);
      const fy = Math.floor(progress * 206) - 8;
      const size = i % 3 === 0 ? 6 : 4;
      rect(ctx, fx, fy, size, size, "#0a0f15");
      rect(ctx, fx + 1, fy + 1, size - 2, size - 2, fallCols[i % fallCols.length]);
    }
    for (let i = 0; i < 16; i++) {
      const rise = (t * (0.18 + (i % 4) * 0.05) + i * 0.093) % 1;
      const ex = 14 + ((i * 67) % 292);
      const ey = 232 - Math.floor(rise * 70);
      rect(ctx, ex, ey, 2, 2, i % 3 === 0 ? "#ffd06a" : "#c85a2a");
    }

    // Dark readable plate for story, rules, and controls.
    rect(ctx, 14, 108, 292, 128, "rgba(8,12,18,0.82)");
    rect(ctx, 14, 108, 292, 1, "#2f4254");
    rect(ctx, 14, 235, 292, 1, "#2f4254");

    // Emblem: original alloy-smith anvil.
    drawPixelArt(ctx, ANVIL_ART, { o: "#5b2a18", O: "#ffb066" }, 140, 6, 2);
    rect(ctx, 132, 39, 56, 2, "#3c4d5e");

    // Logo lettering with chunky shadow.
    const logoY1 = 42;
    const logoY2 = 68;
    text(ctx, "GRAVITY", W / 2 + 2, logoY1 + 2, { color: "#3a1d12", size: 26, align: "center" });
    text(ctx, "GRAVITY", W / 2, logoY1, { color: "#ffb066", size: 26, align: "center" });
    text(ctx, "FOUNDRY", W / 2 + 2, logoY2 + 2, { color: "#3a1d12", size: 26, align: "center" });
    text(ctx, "FOUNDRY", W / 2, logoY2, { color: "#ffe27a", size: 26, align: "center" });
    text(ctx, "ALLOY SMITH OF FOUNDRY STATION", W / 2, 97, {
      color: "#9fdfe8",
      size: 7,
      align: "center",
    });

    const tc = titleCycleNow();
    const tt = tuningFor(tc);
    text(ctx, "Foundry Station is cold. Smith Vera fuses falling alloy,", W / 2, 112, {
      color: "#c9d5e0",
      size: 7,
      align: "center",
    });
    text(ctx, "relights the Core, climbs to Sky Crucible and the First Core.", W / 2, 121, {
      color: "#c9d5e0",
      size: 7,
      align: "center",
    });
    rect(ctx, 40, 131, 240, 1, "#2f4254");
    text(ctx, "FUSE: CONNECT 4+ SAME-COLOR ALLOY CELLS", W / 2, 134, {
      color: "#ffd06a",
      size: 7,
      align: "center",
    });
    text(ctx, "OR FILL A COMPLETE ROW TO CLEAR", W / 2, 143, {
      color: "#ffd06a",
      size: 7,
      align: "center",
    });
    text(ctx, "ORB=BLAST  RECYCLER=ROW  GOLD=GOAL  QUENCH=VENT", W / 2, 154, {
      color: "#9fdfe8",
      size: 6,
      align: "center",
    });
    text(ctx, "PRISM = WILD ANY COLOR  |  QUENCH CELL VENTS HAZARDS", W / 2, 163, {
      color: "#9fdfe8",
      size: 6,
      align: "center",
    });

    // Tier selector: four tiers with lock/clear/stars/best-Ascend state.
    const tierNames = { easy: "EASY", medium: "MEDIUM", pro: "PRO+", ascend: "ASCEND" };
    const tierColors = { easy: "#8fe9a8", medium: "#ffe27a", pro: "#9fdcff", ascend: "#ff9c5a" };
    const boxY = 171;
    const boxW = 68;
    const boxH = 35;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const x = 18 + i * 72;
      const unlocked = isTierUnlocked(key, progressState);
      const cleared = progressState.cleared.includes(key);
      const selected = selectedTier === key;
      const best = progressState.bestByTier[key] || null;
      rect(
        ctx,
        x,
        boxY,
        boxW,
        boxH,
        selected ? "#382a12" : unlocked ? "#101820" : "#0c1014"
      );
      rect(ctx, x, boxY, boxW, selected ? 2 : 1, selected ? "#ffe27a" : unlocked ? "#2f4254" : "#1c242c");
      rect(ctx, x, boxY + boxH - 1, boxW, 1, selected ? "#ffb066" : "#1c242c");
      const cx = x + boxW / 2;
      text(ctx, tierNames[key] || tier.name, cx, boxY + 3, {
        color: unlocked ? tierColors[key] : "#5f6a72",
        size: 8,
        align: "center",
      });
      let stateLine;
      let stateColor;
      if (!unlocked) {
        stateLine = "LOCKED";
        stateColor = "#c06a5a";
      } else if (key === "ascend") {
        stateLine = `CYCLE ${ascendStartCycle(progressState)}`;
        stateColor = "#ffd06a";
      } else if (cleared) {
        stateLine = "★ CLEARED";
        stateColor = "#ffe27a";
      } else {
        stateLine = "☆ OPEN";
        stateColor = "#9fdfe8";
      }
      text(ctx, stateLine, cx, boxY + 14, {
        color: stateColor,
        size: 6,
        align: "center",
      });
      let detailLine;
      if (!unlocked) {
        detailLine = key === "ascend" ? "ENDLESS" : `CYCLE ${tierCycleFor(key)}`;
      } else if (key === "ascend") {
        detailLine = progressState.highestAscend > 0
          ? `BEST C${progressState.highestAscend}`
          : "ENDLESS";
      } else if (best) {
        detailLine = `BEST ${best.score}`;
      } else {
        detailLine = `CYCLE ${tierCycleFor(key)}`;
      }
      text(ctx, detailLine, cx, boxY + 24, {
        color: unlocked ? "#c9d5e0" : "#5a6670",
        size: 6,
        align: "center",
      });
    }

    if (tc > 1) {
      text(
        ctx,
        `QUOTA x${fmtMul(tt.enemyHpMul)}  PRESSURE x${fmtMul(tt.pressureMul)}  SCORE x${fmtMul(tt.scoreMul)}`,
        W / 2,
        208,
        { color: "#ffe27a", size: 5, align: "center" }
      );
    } else {
      text(ctx, "D-PAD MOVE  A ROTATE  B DROP  X SWAP (OPTIONAL)", W / 2, 208, {
        color: "#9fb0c0",
        size: 6,
        align: "center",
      });
    }
    const blink = Math.floor(t * 2.5) % 2 === 0;
    if (titleCheckpoint) {
      const cpCfg = LEVELS[titleCheckpoint.level - 1];
      const cpCycle = normalizeCycle(titleCheckpoint.cycle, 1);
      const contAvail =
        selectedTier === checkpointTierKey() && isTierUnlocked(selectedTier, progressState);
      const contSel = contAvail && titleChoice === "continue";
      rect(ctx, 24, 216, 134, 12, contSel ? "#382a12" : "#101820");
      rect(ctx, 24, 216, 134, 1, contSel ? "#ffe27a" : "#2f4254");
      rect(ctx, 164, 216, 132, 12, !contSel ? "#382a12" : "#101820");
      rect(ctx, 164, 216, 132, 1, !contSel ? "#ffe27a" : "#2f4254");
      const contLabel = cpCycle > 1
        ? `CONTINUE ${cpCfg.world}-${cpCfg.stage} C${cpCycle}`
        : `CONTINUE ${cpCfg.world}-${cpCfg.stage}`;
      text(ctx, contLabel, 91, 219, {
        color: contSel ? "#ffe27a" : contAvail ? "#9fb0c0" : "#5a6670",
        size: 6,
        align: "center",
      });
      text(ctx, "NEW RUN", 230, 219, {
        color: !contSel ? "#ffe27a" : "#7f96aa",
        size: 6,
        align: "center",
      });
      text(
        ctx,
        `${tierLabelForCycle(tc)} CYCLE ${tc} | A/START CONFIRM | D-PAD/X`,
        W / 2,
        230,
        {
          color: blink ? "#ffe27a" : "#ffb066",
          size: 5,
          align: "center",
        }
      );
    } else {
      text(ctx, "PRESS A / START", W / 2, 214, {
        color: blink ? "#ffe27a" : "#ffb066",
        size: 10,
        align: "center",
      });
      text(
        ctx,
        `${tierLabelForCycle(tc)} CYCLE ${tc} | STATION > UNDERFORGE > SKY CRUCIBLE > CORE`,
        W / 2,
        230,
        { color: "#ffd06a", size: 5, align: "center" }
      );
    }
    text(ctx, "GRAVITY FOUNDRY", 6, 6, { color: "#5f7488", size: 7, align: "left" });
    text(ctx, "12-STAGE CAMPAIGN", W - 6, 6, { color: "#5f7488", size: 7, align: "right" });
  };

  const drawEnding = (ctx, won) => {
    const p = levelCfg.palette;
    rect(ctx, 0, 24, W, H - 24, "rgba(4,6,10,0.72)");
    rect(ctx, 34, 52, 252, 144, "#0c1018");
    rect(ctx, 34, 52, 252, 2, won ? p.accent : "#ff8a7a");
    rect(ctx, 34, 194, 252, 2, won ? p.accent : "#ff8a7a");
    if (won) {
      const nextC = nextCycle(cycle);
      const nextT = tuningFor(nextC);
      const heading =
        cycle > 1
          ? `CYCLE ${cycle} CLEARED!`
          : "FIRST CORE TEMPERED!";
      text(ctx, heading, W / 2, 61, { color: p.gold, size: 14, align: "center" });
      text(
        ctx,
        cycle >= MAX_CYCLE
          ? "CYCLE 99 MASTERED - FIRST CORE TEMPERED"
          : `CYCLE ${cycle} COMPLETE  |  NEXT: CYCLE ${nextC}`,
        W / 2,
        83,
        { color: p.accent2, size: 7, align: "center" }
      );
      text(ctx, "The First Alloy yields; Smith Vera tempers the First Core.", W / 2, 99, {
        color: "#e8eef5",
        size: 7,
        align: "center",
      });
      text(ctx, "Hest, Orin and the First Warden salute her master mark.", W / 2, 112, {
        color: "#c9d5e0",
        size: 7,
        align: "center",
      });
      text(ctx, "All four worlds cool; the foundry loops hotter next cycle.", W / 2, 125, {
        color: "#c9d5e0",
        size: 7,
        align: "center",
      });
      text(ctx, "ALL WORLDS CLEAR: SKY TEMPER + PRIME TEMPER", W / 2, 140, {
        color: p.accent,
        size: 7,
        align: "center",
      });
      text(
        ctx,
        `NEXT CYCLE ${nextC}: QUOTA x${fmtMul(nextT.enemyHpMul)}  PRESSURE x${fmtMul(nextT.pressureMul)}  SCORE x${fmtMul(nextT.scoreMul)}`,
        W / 2,
        153,
        { color: p.accent2, size: 7, align: "center" }
      );
      text(ctx, `FINAL SCORE ${score}`, W / 2, 170, {
        color: p.gold,
        size: 10,
        align: "center",
      });
    } else {
      text(ctx, "CHUTE JAMMED", W / 2, 72, { color: "#ff8a7a", size: 16, align: "center" });
      text(ctx, `STAGE ${levelCfg.world}-${levelCfg.stage} - ${levelCfg.name}`, W / 2, 98, {
        color: "#e8eef5",
        size: 8,
        align: "center",
      });
      text(ctx, "The alloy stack reached the feed chute.", W / 2, 120, {
        color: "#c9d5e0",
        size: 8,
        align: "center",
      });
      text(ctx, "Refit the foundry and try the stage again.", W / 2, 136, {
        color: "#c9d5e0",
        size: 8,
        align: "center",
      });
      text(ctx, `SCORE ${score}`, W / 2, 164, {
        color: p.gold,
        size: 10,
        align: "center",
      });
    }
  };

  const render = (ctx, alpha) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    drawLevelBackground(ctx);
    drawHud(ctx);
    drawLeftPanel(ctx);
    drawRightPanel(ctx);
    let shakeX = 0;
    let shakeY = 0;
    if (failureBeat && failureBeat.shake > 0) {
      const ratio = failureBeat.shake / (failureBeat.shakeDuration || FAIL_SHAKE_TIME);
      const amp = Math.max(2, Math.round(4 * ratio));
      shakeX = Math.round(Math.sin(failureBeat.age * 92) * amp);
      shakeY = Math.round(Math.cos(failureBeat.age * 71) * amp * 0.6);
    }
    drawPlayfield(ctx, shakeX, shakeY);
    drawEffects(ctx);
    drawBottomStrip(ctx);
    drawTutorialTip(ctx);
    if (failureBeat) drawFailureBeat(ctx);
    else if (completeBeat) drawCompleteBeat(ctx);
    else drawBanner(ctx);
    if (state === "won" || state === "over") drawEnding(ctx, state === "won");
  };

  const getState = () => {
    let displayLevel = level;
    if (state === "title") {
      displayLevel = titleCheckpoint && titleChoice === "continue" ? titleCheckpoint.level : 1;
    }
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, displayLevel - 1))] || LEVELS[0];
    const displayCycle = state === "title" ? titleCycleNow() : cycle;
    const displayTuning = tuningFor(displayCycle);
    const target = Math.max(1, Math.ceil(cfg.target * displayTuning.enemyHpMul));
    const goldGoal = cfg.goldGoal > 0 ? Math.max(1, Math.ceil(cfg.goldGoal * displayTuning.enemyHpMul)) : 0;
    const rivalQuota = cfg.rivalQuota > 0
      ? Math.max(3, Math.ceil(cfg.rivalQuota / displayTuning.pressureMul))
      : 0;
    let label = "";
    if (state === "title") {
      label = titleCheckpoint && titleChoice === "continue"
        ? `CONTINUE ${cfg.world}-${cfg.stage}${displayCycle > 1 ? ` C${displayCycle}` : ""}`
        : `STAGE 1-1/${LEVELS_TOTAL}`;
    } else {
      if (goldGoal > 0) {
        label = `CLEARS ${Math.min(clears, target)}/${target} GOLD ${Math.min(goldCollected, goldGoal)}/${goldGoal}`;
      } else {
        label = `CLEARS ${Math.min(clears, target)}/${target}`;
      }
      if (rivalQuota > 0) {
        label += ` ${rivalShortName(cfg)} ${rival}/${rivalQuota}`;
      } else if (cfg.bossPhases && cfg.bossPhases.length > 0) {
        label += ` PHASE ${Math.min(cfg.bossPhases.length, bossPhaseIndex + 1)}/${cfg.bossPhases.length}`;
      }
      if (cycle > 1) label += ` CYCLE ${cycle}`;
    }
    return {
      state,
      score,
      level: displayLevel,
      levels: LEVELS_TOTAL,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      cycle: displayCycle,
      tier: tierKeyForCycle(displayCycle),
      tierKey: tierKeyForCycle(displayCycle),
      tierLabel: tierLabelForCycle(displayCycle),
      lives,
      time: Math.floor(elapsed),
      label,
      message: message || "",
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won") {
      const nextCp = {
        v: CHECKPOINT_VERSION,
        seed: currentSeed,
        level: 1,
        world: LEVELS[0].world,
        stage: LEVELS[0].stage,
        cycle: nextCycle(cycle),
        score: 0,
        lives: 3,
        shield: 0,
        elapsed: 0,
      };
      return nextCp;
    }
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  };

  reset(seed, { checkpoint, progress });

  return { reset, startRun, update, render, getState, getCheckpoint };
}
