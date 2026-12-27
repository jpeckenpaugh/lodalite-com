// LDL-013 Prism Hopper — Hue and the Floating Mosaics
// Hop across floating isometric mosaics. Landing cycles the landed tile AND its
// four orthogonal neighbors through three colors. Restore each mosaic's target
// pattern before the move budget runs out.
//
// Wave 3/4 full campaign: World 1 (DAWN ARCHIPELAGO) preserves the three
// original mosaics as 1-1/1-2/1-3; World 2 (CLOUDLIT CITADEL) adds
//   2-1 EMBER GALLERY    — safe B Pin tutorial, gentle ember mosaic.
//   2-2 MIRROR SPIRE DUEL — rival Vesper the Mirror, a named mastery duel.
//   2-3 CROWN GUARDIAN   — Crown Guardian trial + reward + story transition.
// World 3 (AURORA OBSERVATORY) adds
//   3-1 GLASS ORRERY     — safe A Trim tutorial, aurora glass mosaic.
//   3-2 COMET ATELIER    — rival Halcyon the Comet, named elite duel.
//   3-3 LUMEN SPHINX     — sphinx mastery trial + Aurora Lens + transition.
// World 4 (ECLIPSE SPIRE) adds
//   4-1 PENUMBRA GAUNTLET — hazard/pulse/blotch gauntlet.
//   4-2 ECLIPSED REMATCH  — Vesper returns for an eclipse rematch.
//   4-3 ECLIPSE REGENT    — multi-phase final guardian + campaign epilogue.
//
// D-pad hop mapping (isometric; documented here and on the canvas legend):
//   UP    -> up-right    (c,   r-1)
//   RIGHT -> down-right  (c+1, r  )
//   DOWN  -> down-left   (c,   r+1)
//   LEFT  -> up-left     (c-1, r  )
// World 2 adds the optional mastery verb B: PIN/UNPIN the tile Hue stands on
// so future hops, pulses and lashes cannot shift its color. D-pad alone clears
// every stage; pins are a helpful economy tool, never required.
// World 3 adds the optional mastery verb A: TRIM cycles only Hue's current
// tile for 1 move (no neighbors shifted). World 3-1 teaches it safely; D-pad
// alone still clears every stage and boss.
//
// Bonuses: Starlight (+moves), Wildcard Hop (next hop paints target),
// Shield (blocks a hazard or blotch), Score x2, Reveal (hints), Pin Light.
// The scramble is built from a closed walk avoiding hazard tiles; replaying
// that walk twice restores the target because every landing is +1 mod 3.
//
// Cycles: clearing the 12-stage campaign advances to the next Cycle with
// scaled guardian HP/phases, hazards/pressure, move budgets, bonuses and score.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import { beep } from "../engine/audio.js";
import {
  TIERS,
  TIER_KEYS,
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  normalizeTierKey,
  tierKeyForCycle,
  tierLabelForCycle,
  standardTierCycle,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  ascendStartCycle,
} from "../engine/progression.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 22;
const PANEL_Y = 186;
const HOP_TIME = 0.13;
const LEVELS_COUNT = 12;
const CHECKPOINT_VERSION = 1;
const STAGE_SEED_MIX = 0x9e3779b1;

const START_LIVES = 3;
const MAX_LIVES = 5;

// Transition / story beat timings (seconds, fixed-step deterministic).
const HIT_BEAT_TIME = 0.8;
const LIFE_BEAT_TIME = 1.05;
const DEFEAT_BEAT_TIME = 1.75;
const STAGE_CLEAR_TIME = 2.5;
const WORLD_CLEAR_TIME = 3.05;
const COMPLETE_BEAT_TIME = 3.5;
const CLEAR_SKIP_DELAY = 0.45;
const COMPLETE_SKIP_DELAY = 0.8;

const TITLE_STORY = [
  "Star-sprite Hue glides across twelve floating mosaics.",
  "Dawn Archipelago and Cloudlit Citadel open onto Aurora skies.",
  "Restore four worlds and outshine the Eclipse Spire.",
];

const WORLD1_CLEAR_LINES = [
  "The Prism Warden dissolves into dawn light.",
  "Dawn Tiles, Prism Reef, and Star Mosaic glow as one.",
  "A stair of cloud opens toward the Cloudlit Citadel...",
];

const WORLD2_CLEAR_LINES = [
  "The Crown Guardian bows and the Prism Crown blooms.",
  "Dawn, reef, star, ember, mirror and crown light as one.",
  "Far above, the Aurora Observatory's lens catches their glow...",
];

const WORLD3_CLEAR_LINES = [
  "The Lumen Sphinx bows and grants the Aurora Lens!",
  "Orrery, comet and sphinx mosaics wheel into perfect light.",
  "The Lens reveals the Eclipse Spire looming over the horizon...",
];

const WORLD4_CLEAR_LINES = [
  "Nyx, the Eclipse Regent, dissolves into radiant shards.",
  "The final Eclipse Prism ignites and all twelve mosaics shine.",
  "Hue's glider sails home as four worlds share one dawn.",
];

const WORLD_CLEAR_LINES = [
  WORLD1_CLEAR_LINES,
  WORLD2_CLEAR_LINES,
  WORLD3_CLEAR_LINES,
  WORLD4_CLEAR_LINES,
];

const ENDING_LINES = [
  "Nyx, the Eclipse Regent, dissolves into radiant shards.",
  "The final Eclipse Prism ignites and all twelve mosaics shine.",
  "Hue's glider sails home as four worlds share one dawn.",
];

const WORLD1_CLEAR_MESSAGE =
  "The Prism Warden dissolves into dawn light! World 1 is restored, and a cloud stair rises toward the Cloudlit Citadel...";

const ENDING_MESSAGE =
  "Nyx, the Eclipse Regent, is defeated and the Eclipse Prism blazes! Hue restores all twelve floating mosaics across four worlds, joins every sky in prism light, and earns the Eclipse Regent's final reward. A harder Cycle awaits beyond the eclipse!";

const MAX_CYCLE_MESSAGE =
  "Cycle 99 mastered! Nyx, the Eclipse Regent, yields the Eclipse Prism and all twelve mosaics across four worlds shine forever. Hue's glider sails home as the ultimate prism legend!";

const LEVELS = [
  {
    id: "dawn",
    world: 1,
    stage: 1,
    worldName: "DAWN ARCHIPELAGO",
    stageName: "DAWN TILES",
    name: "DAWN TILES",
    short: "DAWN",
    sub: "MOSAIC I · FIRST LIGHT",
    theme: "dawn",
    n: 5,
    pattern: (c, r) => (c + r) % 2,
    moveBudget: 36,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 150,
    introLines: [
      "Hue wakes on the dawn terrace.",
      "Hop the 5x5 tiles into a rose-and-teal checkerboard.",
    ],
    clearLines: [
      "Dawn light settles into perfect balance.",
      "A prism reef glimmers far below.",
    ],
    hazards: [],
    hazardStyle: "none",
    pulses: [],
    pulseInterval: 7,
    blotches: 0,
    blotchMoveEvery: 2,
    blotchHoming: false,
    boss: null,
    pickups: ["moves"],
    drift: false,
    starCount: 44,
    geo: { halfW: 26, halfH: 14, originY: 48, side: 7 },
    palette: {
      sky: ["#140b2b", "#1e0f3a", "#2c1447", "#3d1b4e", "#552351", "#742f52"],
      star1: "#ffe9d6",
      star2: "#8fa8ff",
      starDim: "#6a5a9c",
      slab: "#101333",
      slabShade: "#0a0b22",
      slabEdge: "#242a63",
      slabUnder: "#3b2a5c",
      panel: "#090a1e",
      panelLine: "#2a3163",
      panelEdge: "#47539a",
      panelText: "#b8c4ff",
      panelDim: "#8f9fd6",
      hudBg: "#080a1c",
      hudLine: "#262d5c",
      hudEdge: "#47539a",
      accent: "#ffd76b",
      hazard: "#ffb347",
      blotch: "#3d2366",
      blotchLight: "#7a4fc4",
      blotchEye: "#ff6b8a",
      bannerBg: "#120a26",
      bannerEdge: "#ff8fa6",
      bannerAccent: "#ffd76b",
      hint: "#ffe9a8",
    },
    tiles: [
      { top: "#ff6b8a", side: "#b33e5c", dark: "#7d2740", light: "#ffc0cf" },
      { top: "#35d4c2", side: "#1b8f87", dark: "#12605c", light: "#a5f7ec" },
      { top: "#9a6bff", side: "#5d3ab8", dark: "#3f2585", light: "#d4beff" },
    ],
  },
  {
    id: "reef",
    world: 1,
    stage: 2,
    worldName: "DAWN ARCHIPELAGO",
    stageName: "PRISM REEF",
    name: "PRISM REEF",
    short: "REEF",
    sub: "MOSAIC II · TIDAL COLORS",
    theme: "reef",
    n: 6,
    pattern: (c, r) => (c + r) % 3,
    moveBudget: 34,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 260,
    introLines: [
      "Three-color currents drift through Prism Reef.",
      "Dodge brine tiles and shadow blotches. Restore the triad.",
    ],
    clearLines: [
      "The reef currents calm into a bright trio.",
      "A cold star calls from above the clouds.",
    ],
    hazards: [
      { c: 0, r: 2 },
      { c: 2, r: 0 },
      { c: 5, r: 2 },
      { c: 2, r: 5 },
      { c: 5, r: 4 },
    ],
    hazardStyle: "brine",
    pulses: [
      { c: 1, r: 4, kind: "tide" },
      { c: 4, r: 1, kind: "tide" },
    ],
    pulseInterval: 7.5,
    blotches: 1,
    blotchMoveEvery: 1.9,
    blotchHoming: false,
    boss: null,
    pickups: ["moves", "wild", "shield", "x2"],
    drift: true,
    starCount: 34,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#031923", "#052530", "#08333d", "#0c4248", "#125352", "#19645c"],
      star1: "#d6fff8",
      star2: "#7fe9e0",
      starDim: "#3a7d82",
      slab: "#08242c",
      slabShade: "#04161c",
      slabEdge: "#1a5560",
      slabUnder: "#2d7a78",
      panel: "#04141a",
      panelLine: "#0f3c47",
      panelEdge: "#2a7d86",
      panelText: "#b8f2ee",
      panelDim: "#6fb8b6",
      hudBg: "#031014",
      hudLine: "#0f3c47",
      hudEdge: "#2a9cb5",
      accent: "#ffe066",
      hazard: "#ffd166",
      blotch: "#2a1150",
      blotchLight: "#6a3fb0",
      blotchEye: "#ff7b54",
      bannerBg: "#04202a",
      bannerEdge: "#4cc9f0",
      bannerAccent: "#7ff5df",
      hint: "#fff0a8",
    },
    tiles: [
      { top: "#42e6d2", side: "#1a9488", dark: "#0f5c56", light: "#b8fff4" },
      { top: "#ff8a70", side: "#b44a39", dark: "#7a2c22", light: "#ffd0c0" },
      { top: "#8f8cff", side: "#5148b8", dark: "#332a85", light: "#d6d4ff" },
    ],
  },
  {
    id: "star",
    world: 1,
    stage: 3,
    worldName: "DAWN ARCHIPELAGO",
    stageName: "STAR MOSAIC",
    name: "STAR MOSAIC",
    short: "STAR",
    sub: "MOSAIC III · THE PRISM WARDEN",
    theme: "star",
    n: 6,
    pattern: (c, r, n) =>
      (Math.abs(2 * c - (n - 1)) + Math.abs(2 * r - (n - 1))) % 3,
    moveBudget: 38,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 420,
    introLines: [
      "The Prism Warden hoards the last star light.",
      "Restore the diamond mosaic and banish it with hops.",
    ],
    clearLines: [
      "The Prism Warden shatters into sparks.",
      "Star Mosaic blazes whole again!",
    ],
    hazards: [
      { c: 0, r: 0 },
      { c: 5, r: 0 },
      { c: 0, r: 5 },
      { c: 5, r: 5 },
      { c: 0, r: 3 },
      { c: 5, r: 2 },
    ],
    hazardStyle: "void",
    pulses: [
      { c: 1, r: 2, kind: "blight" },
      { c: 4, r: 3, kind: "blight" },
    ],
    pulseInterval: 6.2,
    blotches: 1,
    blotchMoveEvery: 1.5,
    blotchHoming: true,
    boss: { hp: 3, moveEvery: 2.1 },
    pickups: ["moves", "wild", "shield", "x2", "hint"],
    drift: true,
    starCount: 66,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#08051c", "#0e092a", "#150d38", "#1d1248", "#271658", "#331b66"],
      star1: "#fff6d6",
      star2: "#a7c4ff",
      starDim: "#6b5fa8",
      slab: "#101033",
      slabShade: "#080820",
      slabEdge: "#3b3880",
      slabUnder: "#5a4c9a",
      panel: "#07061a",
      panelLine: "#27306a",
      panelEdge: "#6f7ad8",
      panelText: "#d6d4ff",
      panelDim: "#9b98d8",
      hudBg: "#050414",
      hudLine: "#252a63",
      hudEdge: "#7b6ff0",
      accent: "#ffd166",
      hazard: "#c77dff",
      blotch: "#241041",
      blotchLight: "#7040c0",
      blotchEye: "#ff5da2",
      bannerBg: "#0a0722",
      bannerEdge: "#ffd166",
      bannerAccent: "#ff8ac4",
      hint: "#fff3b0",
    },
    tiles: [
      { top: "#ffd166", side: "#b8862b", dark: "#7a5515", light: "#fff0b8" },
      { top: "#ff5da2", side: "#b02e66", dark: "#741b42", light: "#ffc2dc" },
      { top: "#6fa8ff", side: "#3c64b8", dark: "#243f85", light: "#c8dcff" },
    ],
  },
  {
    id: "ember",
    world: 2,
    stage: 1,
    worldName: "CLOUDLIT CITADEL",
    stageName: "EMBER GALLERY",
    name: "EMBER GALLERY",
    short: "EMBER",
    sub: "MOSAIC IV · PIN OF LIGHT",
    theme: "ember",
    n: 5,
    pattern: (c, r) => (c * 2 + r) % 3,
    moveBudget: 34,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 300,
    introLines: [
      "The Cloudlit Citadel glows in ember light.",
      "Press B to PIN a tile: hops will not shift it.",
    ],
    clearLines: [
      "Ember lanterns steady into a bright triad.",
      "A rival's mirror glints on the upper spire.",
    ],
    hazards: [],
    hazardStyle: "none",
    pulses: [],
    pulseInterval: 7,
    blotches: 0,
    blotchMoveEvery: 2,
    blotchHoming: false,
    boss: null,
    pickups: ["moves", "wild", "shield", "pin"],
    drift: false,
    pinTokens: 3,
    maxPins: 2,
    starCount: 48,
    geo: { halfW: 26, halfH: 14, originY: 48, side: 7 },
    palette: {
      sky: ["#1b0a14", "#2b0f1a", "#421621", "#5c1e27", "#7a2b2c", "#9c4330"],
      star1: "#fff0c8",
      star2: "#ffb06b",
      starDim: "#a86a63",
      slab: "#2a0f1a",
      slabShade: "#190811",
      slabEdge: "#6b2a2f",
      slabUnder: "#8a3b35",
      panel: "#170912",
      panelLine: "#4a1f2b",
      panelEdge: "#a04a45",
      panelText: "#ffd9c2",
      panelDim: "#d09a8a",
      hudBg: "#140811",
      hudLine: "#451b27",
      hudEdge: "#c76a4a",
      accent: "#ffd166",
      hazard: "#ffb347",
      blotch: "#3a1530",
      blotchLight: "#8a3f88",
      blotchEye: "#ff7b9c",
      bannerBg: "#200c17",
      bannerEdge: "#ffb06b",
      bannerAccent: "#ffe08a",
      hint: "#fff2b8",
    },
    tiles: [
      { top: "#ff9f43", side: "#b35f24", dark: "#7a3c14", light: "#ffe0b0" },
      { top: "#ff5da2", side: "#ad2f66", dark: "#711b41", light: "#ffc4dc" },
      { top: "#ffd166", side: "#b3862b", dark: "#7a5515", light: "#fff4c2" },
    ],
  },
  {
    id: "mirror",
    world: 2,
    stage: 2,
    worldName: "CLOUDLIT CITADEL",
    stageName: "MIRROR SPIRE DUEL",
    name: "MIRROR SPIRE DUEL",
    short: "MIRROR",
    sub: "MOSAIC V · RIVAL VESPER",
    theme: "mirror",
    n: 6,
    pattern: (c, r) => (c + 2 * r) % 3,
    moveBudget: 36,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 390,
    introLines: [
      "Vesper the Mirror twists the spire tiles to match.",
      "Match the mosaic and shatter Vesper's reflection!",
    ],
    clearLines: [
      "Vesper's mirror cracks into a thousand sparks.",
      "The Citadel's crown chamber unlocks above.",
    ],
    hazards: [
      { c: 0, r: 2 },
      { c: 2, r: 0 },
      { c: 5, r: 3 },
      { c: 3, r: 5 },
    ],
    hazardStyle: "mirror",
    pulses: [
      { c: 1, r: 4, kind: "tide" },
      { c: 4, r: 1, kind: "tide" },
    ],
    pulseInterval: 6.8,
    blotches: 1,
    blotchMoveEvery: 1.7,
    blotchHoming: true,
    boss: { hp: 2, moveEvery: 1.9, name: "VESPER THE MIRROR", kind: "rival" },
    pickups: ["moves", "wild", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 2,
    maxPins: 2,
    starCount: 54,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#071426", "#0b1e36", "#102a47", "#173759", "#1f466b", "#2a587e"],
      star1: "#e8fbff",
      star2: "#9fd8ff",
      starDim: "#5d84a8",
      slab: "#0d1e36",
      slabShade: "#071225",
      slabEdge: "#2a5a8a",
      slabUnder: "#3f78a8",
      panel: "#07131f",
      panelLine: "#173a55",
      panelEdge: "#3f87b8",
      panelText: "#cdeeff",
      panelDim: "#86b4d2",
      hudBg: "#06101c",
      hudLine: "#163650",
      hudEdge: "#58a8d8",
      accent: "#ffe6a0",
      hazard: "#ff8fc4",
      blotch: "#24163f",
      blotchLight: "#6f55b8",
      blotchEye: "#ff7bd0",
      bannerBg: "#0a1828",
      bannerEdge: "#9fd8ff",
      bannerAccent: "#ffb8e0",
      hint: "#fff4c8",
    },
    tiles: [
      { top: "#a5e8ff", side: "#4a91b8", dark: "#2d5e80", light: "#e4fbff" },
      { top: "#ff8fc4", side: "#b84a7f", dark: "#7d2d54", light: "#ffd3e8" },
      { top: "#8f8cff", side: "#5148b8", dark: "#332a85", light: "#d6d4ff" },
    ],
  },
  {
    id: "crown",
    world: 2,
    stage: 3,
    worldName: "CLOUDLIT CITADEL",
    stageName: "CROWN GUARDIAN",
    name: "CROWN GUARDIAN",
    short: "CROWN",
    sub: "MOSAIC VI · THE PRISM CROWN",
    theme: "crown",
    n: 6,
    pattern: (c, r, size) =>
      Math.max(Math.abs(2 * c - (size - 1)), Math.abs(2 * r - (size - 1))) % 3,
    moveBudget: 40,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 540,
    introLines: [
      "The Crown Guardian hoards the last prism light.",
      "Restore the crown mosaic and claim the Citadel's reward!",
    ],
    clearLines: [
      "The Crown Guardian bows to Hue's steady light.",
      "The Prism Crown blooms over the restored sky.",
    ],
    hazards: [
      { c: 0, r: 0 },
      { c: 5, r: 0 },
      { c: 0, r: 5 },
      { c: 5, r: 5 },
      { c: 0, r: 3 },
      { c: 5, r: 2 },
    ],
    hazardStyle: "void",
    pulses: [
      { c: 1, r: 2, kind: "blight" },
      { c: 4, r: 3, kind: "blight" },
    ],
    pulseInterval: 5.8,
    blotches: 1,
    blotchMoveEvery: 1.4,
    blotchHoming: true,
    boss: { hp: 3, moveEvery: 2.0, name: "CROWN GUARDIAN", kind: "guardian", yieldOnMosaic: true },
    pickups: ["moves", "wild", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 3,
    maxPins: 2,
    starCount: 72,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#12071f", "#1c0b30", "#291043", "#381656", "#4a1e6a", "#60287c"],
      star1: "#fff8d6",
      star2: "#ffc4ec",
      starDim: "#8f6fb8",
      slab: "#1b1038",
      slabShade: "#100822",
      slabEdge: "#5a3a98",
      slabUnder: "#7d55c0",
      panel: "#0f0820",
      panelLine: "#3c2a6a",
      panelEdge: "#8a6fe0",
      panelText: "#e8dcff",
      panelDim: "#b09ad8",
      hudBg: "#0c061a",
      hudLine: "#35265f",
      hudEdge: "#a98af0",
      accent: "#ffd166",
      hazard: "#ff8fb8",
      blotch: "#2a1145",
      blotchLight: "#7a45c8",
      blotchEye: "#ff5da2",
      bannerBg: "#150a2a",
      bannerEdge: "#ffd166",
      bannerAccent: "#ffb8e0",
      hint: "#fff3c0",
    },
    tiles: [
      { top: "#ffd166", side: "#b8862b", dark: "#7a5515", light: "#fff0b8" },
      { top: "#ff7ad9", side: "#b03f92", dark: "#74245e", light: "#ffc6ee" },
      { top: "#7fd8ff", side: "#3a85b8", dark: "#22547d", light: "#d2f2ff" },
    ],
  },
  {
    id: "orrery",
    world: 3,
    stage: 1,
    worldName: "AURORA OBSERVATORY",
    stageName: "GLASS ORRERY",
    name: "GLASS ORRERY",
    short: "ORRERY",
    sub: "MOSAIC VII · TRIM OF LIGHT",
    theme: "aurora",
    n: 5,
    pattern: (c, r) => (c * 2 + r) % 3,
    moveBudget: 42,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 360,
    introLines: [
      "Aurora light wheels through the Glass Orrery.",
      "Press A to TRIM Hue's tile only, costing 1 move.",
    ],
    clearLines: [
      "Glass rings align beneath a ribbon of aurora.",
      "A comet trail arcs toward the upper atelier.",
    ],
    hazards: [],
    hazardStyle: "none",
    pulses: [],
    pulseInterval: 7,
    blotches: 0,
    blotchMoveEvery: 2,
    blotchHoming: false,
    boss: null,
    pickups: ["moves", "shield", "x2", "pin"],
    drift: false,
    pinTokens: 2,
    maxPins: 2,
    trimUnlock: true,
    starCount: 50,
    geo: { halfW: 26, halfH: 14, originY: 48, side: 7 },
    palette: {
      sky: ["#04121e", "#071c2c", "#0b283a", "#12384a", "#1b4a55", "#27605e"],
      star1: "#e6fff4",
      star2: "#b8a8ff",
      starDim: "#5e8a92",
      slab: "#0a2230",
      slabShade: "#05131e",
      slabEdge: "#236070",
      slabUnder: "#2f8a8a",
      panel: "#061620",
      panelLine: "#154352",
      panelEdge: "#2f8a98",
      panelText: "#c9f6ef",
      panelDim: "#82bfba",
      hudBg: "#041018",
      hudLine: "#123e4c",
      hudEdge: "#4cc9b0",
      accent: "#ffe08a",
      hazard: "#ff7bd0",
      blotch: "#22124a",
      blotchLight: "#6e4fd0",
      blotchEye: "#ff7bd0",
      bannerBg: "#071c27",
      bannerEdge: "#6ff0c8",
      bannerAccent: "#ffe08a",
      hint: "#fff3c4",
    },
    tiles: [
      { top: "#5ff0c4", side: "#2a9e85", dark: "#176556", light: "#c4fff0" },
      { top: "#a98cff", side: "#6650b8", dark: "#403085", light: "#e0d4ff" },
      { top: "#ffd166", side: "#b8862b", dark: "#7a5515", light: "#fff0b8" },
    ],
  },
  {
    id: "comet",
    world: 3,
    stage: 2,
    worldName: "AURORA OBSERVATORY",
    stageName: "COMET ATELIER",
    name: "COMET ATELIER",
    short: "COMET",
    sub: "MOSAIC VIII · RIVAL HALCYON",
    theme: "comet",
    n: 6,
    pattern: (c, r) => (c * 2 + r * 2) % 3,
    moveBudget: 70,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 460,
    introLines: [
      "Halcyon the Comet streaks through the Atelier.",
      "Restore the mosaic and outshine Halcyon's tail!",
    ],
    clearLines: [
      "Halcyon's comet tail scatters into bright dust.",
      "An ancient sphinx stirs beneath the lens dome.",
    ],
    hazards: [
      { c: 0, r: 2 },
      { c: 2, r: 0 },
      { c: 5, r: 3 },
      { c: 3, r: 5 },
    ],
    hazardStyle: "comet",
    pulses: [],
    pulseInterval: 6.6,
    blotches: 0,
    blotchMoveEvery: 1.7,
    blotchHoming: false,
    boss: { hp: 2, moveEvery: 1.9, name: "HALCYON THE COMET", kind: "rival", wildReward: false },
    pickups: ["moves", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 2,
    maxPins: 2,
    trimUnlock: true,
    starCount: 58,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#120a24", "#1c1036", "#281748", "#38205c", "#4d2b6d", "#6b3a7a"],
      star1: "#fff0c4",
      star2: "#ffb86b",
      starDim: "#8c6fa8",
      slab: "#1b1034",
      slabShade: "#0e0820",
      slabEdge: "#5a3a8a",
      slabUnder: "#8458b8",
      panel: "#110a22",
      panelLine: "#3a2760",
      panelEdge: "#8a63d8",
      panelText: "#f0e0ff",
      panelDim: "#b79ed8",
      hudBg: "#0d071a",
      hudLine: "#332254",
      hudEdge: "#c98af0",
      accent: "#ffd166",
      hazard: "#7ff5df",
      blotch: "#2a1248",
      blotchLight: "#8a5bd0",
      blotchEye: "#ff8a70",
      bannerBg: "#170d2a",
      bannerEdge: "#ffd166",
      bannerAccent: "#ffcf8a",
      hint: "#fff2c0",
    },
    tiles: [
      { top: "#7ff5df", side: "#2f9e98", dark: "#1b6568", light: "#d4fff8" },
      { top: "#ff8a70", side: "#b44a39", dark: "#7a2c22", light: "#ffd0c0" },
      { top: "#ffd166", side: "#b8862b", dark: "#7a5515", light: "#fff0b8" },
    ],
  },
  {
    id: "sphinx",
    world: 3,
    stage: 3,
    worldName: "AURORA OBSERVATORY",
    stageName: "LUMEN SPHINX",
    name: "LUMEN SPHINX",
    short: "SPHINX",
    sub: "MOSAIC IX · THE AURORA LENS",
    theme: "lumen",
    n: 6,
    pattern: (c, r, size) => (Math.abs(2 * c - (size - 1)) + r) % 3,
    moveBudget: 58,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 640,
    worldReward: "AURORA LENS",
    rewardBonus: 600,
    introLines: [
      "The Lumen Sphinx guards the Aurora Lens.",
      "Restore its star-wing mosaic to earn the Lens!",
    ],
    clearLines: [
      "The Lumen Sphinx bows and grants the Aurora Lens!",
      "Its light parts the veil toward the Eclipse Spire.",
    ],
    hazards: [
      { c: 0, r: 0 },
      { c: 5, r: 0 },
      { c: 0, r: 5 },
      { c: 5, r: 5 },
      { c: 0, r: 3 },
      { c: 5, r: 2 },
    ],
    hazardStyle: "void",
    pulses: [
      { c: 1, r: 2, kind: "blight" },
      { c: 4, r: 3, kind: "blight" },
    ],
    pulseInterval: 5.9,
    blotches: 1,
    blotchMoveEvery: 1.5,
    blotchHoming: true,
    boss: {
      hp: 3,
      moveEvery: 2.0,
      name: "LUMEN SPHINX",
      kind: "guardian",
      yieldOnMosaic: true,
      wildReward: false,
    },
    pickups: ["moves", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 3,
    maxPins: 2,
    trimUnlock: true,
    starCount: 74,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#0b1026", "#121a3a", "#1c2a58", "#28407a", "#3a5a9c", "#5778b8"],
      star1: "#fffbe0",
      star2: "#b8d4ff",
      starDim: "#7182b0",
      slab: "#131c3c",
      slabShade: "#0a1024",
      slabEdge: "#3f5c9c",
      slabUnder: "#5a7cc0",
      panel: "#0a1226",
      panelLine: "#263a70",
      panelEdge: "#6f8fe0",
      panelText: "#e0ecff",
      panelDim: "#9ab0dc",
      hudBg: "#070d1c",
      hudLine: "#223464",
      hudEdge: "#9ab8ff",
      accent: "#ffd166",
      hazard: "#ff9f6b",
      blotch: "#231848",
      blotchLight: "#7a5fd0",
      blotchEye: "#ff8ac4",
      bannerBg: "#0f1934",
      bannerEdge: "#ffe08a",
      bannerAccent: "#ffd166",
      hint: "#fff6c8",
    },
    tiles: [
      { top: "#ffd166", side: "#b8862b", dark: "#7a5515", light: "#fff0b8" },
      { top: "#8fd8ff", side: "#3f86b8", dark: "#25557d", light: "#def6ff" },
      { top: "#ff8ac4", side: "#b04a80", dark: "#742d56", light: "#ffd2e8" },
    ],
  },
  {
    id: "gauntlet",
    world: 4,
    stage: 1,
    worldName: "ECLIPSE SPIRE",
    stageName: "PENUMBRA GAUNTLET",
    name: "PENUMBRA GAUNTLET",
    short: "GAUNTLET",
    sub: "MOSAIC X · SHADOW RUN",
    theme: "umbra",
    n: 6,
    pattern: (c, r) => (c * r + c + r) % 3,
    moveBudget: 86,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 720,
    introLines: [
      "Penumbra shadows crowd the lower Spire gauntlet.",
      "Dodge hazards, pulses and blotches to restore the gate.",
    ],
    clearLines: [
      "The penumbra gate cracks open in a wash of stars.",
      "A mirror glints on the next spire landing.",
    ],
    hazards: [
      { c: 0, r: 0 },
      { c: 5, r: 0 },
      { c: 0, r: 5 },
      { c: 5, r: 5 },
      { c: 0, r: 3 },
      { c: 5, r: 2 },
      { c: 2, r: 0 },
      { c: 3, r: 5 },
    ],
    hazardStyle: "void",
    pulses: [
      { c: 1, r: 2, kind: "blight" },
      { c: 4, r: 3, kind: "blight" },
      { c: 1, r: 4, kind: "tide" },
    ],
    pulseInterval: 5.4,
    blotches: 2,
    blotchMoveEvery: 1.7,
    blotchHoming: true,
    boss: null,
    pickups: ["moves", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 2,
    maxPins: 2,
    trimUnlock: true,
    starCount: 80,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#090814", "#120f22", "#1c1734", "#28214a", "#382d62", "#4c3b7c"],
      star1: "#e8e4ff",
      star2: "#8fc8ff",
      starDim: "#645c8c",
      slab: "#17122c",
      slabShade: "#0b0818",
      slabEdge: "#443678",
      slabUnder: "#6650a8",
      panel: "#0d0a1c",
      panelLine: "#2f2654",
      panelEdge: "#7462c8",
      panelText: "#e4dcff",
      panelDim: "#a69cd0",
      hudBg: "#080612",
      hudLine: "#281f48",
      hudEdge: "#a48cff",
      accent: "#ffd166",
      hazard: "#ff7b6b",
      blotch: "#261046",
      blotchLight: "#7a4fd0",
      blotchEye: "#ff6b9c",
      bannerBg: "#120e24",
      bannerEdge: "#b8a0ff",
      bannerAccent: "#ffd98a",
      hint: "#fff1c4",
    },
    tiles: [
      { top: "#b49cff", side: "#6750b8", dark: "#413085", light: "#e6dcff" },
      { top: "#5fe0d0", side: "#2a988c", dark: "#17635c", light: "#c8fff4" },
      { top: "#ff7b8a", side: "#b03f52", dark: "#742636", light: "#ffc8d0" },
    ],
  },
  {
    id: "rematch",
    world: 4,
    stage: 2,
    worldName: "ECLIPSE SPIRE",
    stageName: "ECLIPSED REMATCH",
    name: "ECLIPSED REMATCH",
    short: "REMATCH",
    sub: "MOSAIC XI · VESPER UNMASKED",
    theme: "rematch",
    n: 6,
    pattern: (c, r) => (c + 2 * r + 1) % 3,
    moveBudget: 140,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 820,
    introLines: [
      "Vesper the Mirror returns, eclipsed and twice as proud.",
      "Break the dark reflection and claim the spire stair!",
    ],
    clearLines: [
      "Vesper's eclipsed mirror shatters into silver rain.",
      "At the summit, the Eclipse Regent waits in shadow.",
    ],
    hazards: [
      { c: 0, r: 2 },
      { c: 2, r: 0 },
      { c: 5, r: 3 },
      { c: 3, r: 5 },
    ],
    hazardStyle: "mirror",
    pulses: [],
    pulseInterval: 6.2,
    blotches: 0,
    blotchMoveEvery: 1.6,
    blotchHoming: false,
    boss: {
      hp: 2,
      moveEvery: 1.8,
      name: "VESPER ECLIPSED",
      kind: "rival",
      wildReward: false,
    },
    pickups: ["moves", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 3,
    maxPins: 2,
    trimUnlock: true,
    starCount: 84,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#071018", "#0d1c2a", "#142c40", "#1d4258", "#2a5c76", "#3b7894"],
      star1: "#edf8ff",
      star2: "#ffb0d0",
      starDim: "#5f849c",
      slab: "#0e2234",
      slabShade: "#06121e",
      slabEdge: "#2f6488",
      slabUnder: "#4a8ab0",
      panel: "#081622",
      panelLine: "#1d425c",
      panelEdge: "#5a9cc4",
      panelText: "#d4efff",
      panelDim: "#8fb8d0",
      hudBg: "#050e16",
      hudLine: "#193c54",
      hudEdge: "#7fc4e8",
      accent: "#ffd166",
      hazard: "#ff8fc4",
      blotch: "#1f1640",
      blotchLight: "#6b58c0",
      blotchEye: "#ff7bd0",
      bannerBg: "#0b1a28",
      bannerEdge: "#b8e4ff",
      bannerAccent: "#ffb8d8",
      hint: "#fff4c8",
    },
    tiles: [
      { top: "#c4e8ff", side: "#5a92b8", dark: "#355c80", light: "#eefaff" },
      { top: "#ff7fa8", side: "#b0426c", dark: "#742844", light: "#ffd0e0" },
      { top: "#ffe08a", side: "#b89a3a", dark: "#7a6018", light: "#fff6cc" },
    ],
  },
  {
    id: "regent",
    world: 4,
    stage: 3,
    worldName: "ECLIPSE SPIRE",
    stageName: "ECLIPSE REGENT",
    name: "ECLIPSE REGENT",
    short: "REGENT",
    sub: "MOSAIC XII · NYX THE ECLIPSE REGENT",
    theme: "eclipse",
    n: 6,
    pattern: (c, r, size) =>
      (Math.abs(2 * c - (size - 1)) + Math.abs(2 * r - (size - 1)) + 1) % 3,
    moveBudget: 84,
    scrambleExcursions: [2, 3],
    scrambleSteps: 2,
    clearBonus: 1000,
    introLines: [
      "Nyx, the Eclipse Regent, unfolds three shadow phases.",
      "Restore the final Eclipse Prism mosaic and end the eclipse!",
    ],
    clearLines: [
      "Nyx, the Eclipse Regent, dissolves into radiant shards.",
      "The final Eclipse Prism ignites across all twelve mosaics!",
    ],
    hazards: [
      { c: 0, r: 0 },
      { c: 5, r: 0 },
      { c: 0, r: 5 },
      { c: 5, r: 5 },
      { c: 0, r: 3 },
      { c: 5, r: 2 },
    ],
    hazardStyle: "void",
    pulses: [
      { c: 1, r: 2, kind: "blight" },
      { c: 4, r: 3, kind: "blight" },
    ],
    pulseInterval: 5.6,
    blotches: 1,
    blotchMoveEvery: 1.5,
    blotchHoming: true,
    boss: {
      hp: 4,
      moveEvery: 2.0,
      name: "NYX THE ECLIPSE REGENT",
      kind: "guardian",
      phases: 3,
      wildReward: false,
    },
    pickups: ["moves", "shield", "x2", "hint", "pin"],
    drift: true,
    pinTokens: 3,
    maxPins: 3,
    trimUnlock: true,
    starCount: 92,
    geo: { halfW: 22, halfH: 12, originY: 42, side: 6 },
    palette: {
      sky: ["#0c0618", "#180a26", "#281036", "#3c1648", "#5a1d54", "#7c2a5c"],
      star1: "#fff2d6",
      star2: "#ffb0e0",
      starDim: "#8a5f9c",
      slab: "#1a0d30",
      slabShade: "#0c0618",
      slabEdge: "#5a2a88",
      slabUnder: "#8748b8",
      panel: "#100820",
      panelLine: "#3c2360",
      panelEdge: "#9a62d8",
      panelText: "#f2e2ff",
      panelDim: "#bc9cd8",
      hudBg: "#0a0514",
      hudLine: "#351f56",
      hudEdge: "#d48aff",
      accent: "#ffd166",
      hazard: "#ff6b6b",
      blotch: "#2c1048",
      blotchLight: "#844fd8",
      blotchEye: "#ff6bb0",
      bannerBg: "#160b2a",
      bannerEdge: "#ffd166",
      bannerAccent: "#ffb8e0",
      hint: "#fff3c4",
    },
    tiles: [
      { top: "#ffd166", side: "#b8862b", dark: "#7a5515", light: "#fff0b8" },
      { top: "#ff6bb0", side: "#b03a76", dark: "#74234c", light: "#ffc4e4" },
      { top: "#7fe0ff", side: "#368ab8", dark: "#1f567d", light: "#d6f6ff" },
    ],
  },
];

const BOSS_NAME = "PRISM WARDEN";

const PICKUP_STYLES = {
  moves: { label: "STARLIGHT +MOVES", color: "#ffe066", light: "#fff8cc" },
  wild: { label: "WILDCARD READY", color: "#ff7ad9", light: "#d6f6ff" },
  shield: { label: "SHIELD UP", color: "#6cc8ff", light: "#d6f6ff" },
  x2: { label: "SCORE x2", color: "#ff9f43", light: "#fff0c8" },
  hint: { label: "REVEAL HINTS", color: "#a5f7ec", light: "#ffffff" },
  pin: { label: "PIN LIGHT RESTORED", color: "#ffe6a0", light: "#fff8d6" },
};

const SPR_HOPPER = [
  "....tt....",
  "...tTTt...",
  "..tTTTTt..",
  ".tTwwTTTt.",
  ".tTwTTTTt.",
  "tTTTeeTTTt",
  "tTTTeeTTTt",
  ".tTTTTTTt.",
  "..tttttt..",
  "..o....o..",
  ".oo....oo.",
];
const PAL_HOPPER = {
  t: "#124e59",
  T: "#37d6c4",
  w: "#e2fff9",
  e: "#1b1638",
  o: "#ffb347",
};

const DIRS = {
  up: { dc: 0, dr: -1, bit: UP },
  right: { dc: 1, dr: 0, bit: RIGHT },
  down: { dc: 0, dr: 1, bit: DOWN },
  left: { dc: -1, dr: 0, bit: LEFT },
};
const DIR_ORDER = ["up", "right", "down", "left"];

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  return !!((input.active ?? ((input.held || 0) | (input.pressed || 0))) & bit);
}

function stageSeed(seed, lvl, cycleValue) {
  let s = Number(seed);
  if (!Number.isFinite(s)) s = 1;
  let h = (Math.floor(s) >>> 0) ^ Math.imul(lvl | 0, STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return mixCycleSeed((h >>> 0) || 1, cycleValue);
}

function sanitizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== CHECKPOINT_VERSION) return null;
  const lvl = cp.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > LEVELS_COUNT) return null;
  const seedNum = Number(cp.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(cp.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const livesNum = Number(cp.lives);
  if (!Number.isFinite(livesNum) || livesNum < 1) return null;
  const stageCfg = LEVELS[lvl - 1];
  if (
    cp.world !== undefined &&
    (!Number.isInteger(cp.world) || cp.world < 1 || cp.world > 4 || cp.world !== stageCfg.world)
  ) {
    return null;
  }
  if (
    cp.stage !== undefined &&
    (!Number.isInteger(cp.stage) || cp.stage < 1 || cp.stage > 3 || cp.stage !== stageCfg.stage)
  ) {
    return null;
  }
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: stageCfg.world,
    stage: stageCfg.stage,
    cycle: normalizeCycle(cp.cycle, 1),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(MAX_LIVES, Math.floor(livesNum))),
  };
}

function drawSprite(ctx, rows, palette, x, y) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      rect(ctx, x + c, y + r, 1, 1, col);
    }
  }
}

function drawSpriteScaled(ctx, rows, palette, x, y, scale) {
  const s = Math.max(1, Math.round(scale || 1));
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      rect(ctx, x + c * s, y + r * s, s, s, col);
    }
  }
}

function fillDiamond(ctx, cx, cy, hw, hh, colorLeft, colorRight = null) {
  for (let dy = -hh; dy <= hh; dy++) {
    const t = 1 - Math.abs(dy) / hh;
    const w = Math.round(hw * t);
    if (w <= 0) continue;
    rect(ctx, cx - w, cy + dy, w * 2, 1, colorLeft);
    if (colorRight) rect(ctx, cx, cy + dy, w, 1, colorRight);
  }
}

export function createGame({ seed = 1, checkpoint = null, progress = undefined } = {}) {
  let rng = createRng(seed);
  let seedValue = seed;
  let baseSeed = seed;

  let state = "title";
  let phase = "play";
  let level = 1;
  let score = 0;
  let lives = START_LIVES;
  let movesLeft = 0;
  let matched = 0;
  let total = 25;
  let n = 5;
  let cfg = LEVELS[0];

  let cycle = 1;
  let tuning = cycleTuning(1);
  let progressState = emptyProgress();
  let selectedTierKey = "easy";
  let titleCheckpoint = null;
  let titleChoice = "new";
  let stageCheckpoint = null;
  let nextCycleCheckpoint = null;

  let target = [];
  let colors = [];
  let hazardSet = new Set();
  let pulseTiles = [];
  let blotches = [];
  let boss = null;
  let pickups = [];
  let pinned = new Set();
  let pinTokens = 0;
  let scramblePath = [];

  let player = { c: 2, r: 2 };
  let hop = { active: false, fromC: 2, fromR: 2, toC: 2, toR: 2, t: 0 };
  let queuedDir = null;
  let lastDir = null;
  let landTimer = 0;

  let animTime = 0;
  let runTime = 0;
  let introTimer = 0;
  let clearTimer = 0;
  let clearAge = 0;
  let clearKind = "stage";
  let clearDuration = 0;
  let clearBonusShown = 0;
  let clearRewardBonus = 0;
  let warnedBossMosaic = false;
  let hitBeat = null;
  let completeBeat = null;
  let pendingImpactCause = "";

  let wildcard = false;
  let shield = 0;
  let multTimer = 0;
  let hintTimer = 0;

  let particles = [];
  let floaters = [];
  let noticeText = "";
  let noticeColor = "#ffffff";
  let noticeTimer = 0;
  let message = "";

  const tileIndex = (c, r) => r * n + c;
  const isHazard = (c, r) => hazardSet.has(tileIndex(c, r));
  const isInBounds = (c, r) => c >= 0 && c < n && r >= 0 && r < n;
  const startC = () => Math.floor((n - 1) / 2);
  const startR = () => Math.floor((n - 1) / 2);

  const driftOf = () => {
    if (!cfg.drift) return { x: 0, y: 0 };
    return {
      x: Math.round(Math.sin(animTime * 0.9) * 3),
      y: Math.round(Math.cos(animTime * 0.7) * 2),
    };
  };

  const centerOf = (c, r) => {
    const g = cfg.geo;
    const d = driftOf();
    return {
      x: W / 2 + (c - r) * g.halfW + d.x,
      y: g.originY + (c + r) * g.halfH + d.y,
    };
  };

  const affectedCells = (c, r) => {
    const cells = [{ c, r }];
    if (c > 0) cells.push({ c: c - 1, r });
    if (c < n - 1) cells.push({ c: c + 1, r });
    if (r > 0) cells.push({ c, r: r - 1 });
    if (r < n - 1) cells.push({ c, r: r + 1 });
    return cells;
  };

  const isPinned = (c, r) => pinned.has(tileIndex(c, r));

  const applyCycle = (c, r) => {
    for (const cell of affectedCells(c, r)) {
      const i = tileIndex(cell.c, cell.r);
      if (pinned.has(i)) continue;
      colors[i] = (colors[i] + 1) % 3;
    }
  };

  const bossName = () => (cfg.boss && cfg.boss.name) || BOSS_NAME;
  const budgetNow = () => Math.max(10, Math.round(cfg.moveBudget / tuning.pressureMul));
  const pulseIntervalNow = () => cfg.pulseInterval / tuning.pressureMul;
  const blotchStepNow = () => cfg.blotchMoveEvery / tuning.pressureMul;
  const bossStepNow = () => (cfg.boss ? cfg.boss.moveEvery / tuning.pressureMul : 2);
  const bossHpNow = () => (cfg.boss ? Math.max(1, Math.ceil(cfg.boss.hp * tuning.enemyHpMul)) : 0);
  const movesPickupNow = () => Math.min(16, Math.max(4, Math.round(4 * tuning.bonusMul)));
  const multTimeNow = () => Math.round(10 * Math.min(3, tuning.bonusMul));
  const hintTimeNow = () => Math.round(8 * Math.min(3, tuning.bonusMul));
  const pinPickupNow = () => Math.max(1, Math.round(2 * tuning.bonusMul));
  const extraHazardsNow = () => Math.min(4, Math.floor((tuning.pressureMul - 1) * 4));
  const extraExcursionsNow = () => Math.min(2, Math.floor((tuning.pressureMul - 1) * 4));

  const refreshTuning = () => {
    cycle = normalizeCycle(cycle, 1);
    tuning = cycleTuning(cycle);
  };

  const tierCycleFor = (tierKey) => {
    const key = normalizeTierKey(tierKey) || "easy";
    if (key === "ascend") return ascendStartCycle(progressState);
    return standardTierCycle(key) || 1;
  };

  const checkpointTierKey = () =>
    titleCheckpoint ? tierKeyForCycle(titleCheckpoint.cycle) : null;

  const continueFeasibleNow = () =>
    !!(
      titleCheckpoint &&
      titleChoice === "continue" &&
      selectedTierKey === checkpointTierKey() &&
      isTierUnlocked(selectedTierKey, progressState)
    );

  const countMatched = () => {
    let count = 0;
    for (let i = 0; i < colors.length; i++) {
      if (colors[i] === target[i]) count += 1;
    }
    return count;
  };

  const notice = (msg, color) => {
    noticeText = msg;
    noticeColor = color || "#ffffff";
    noticeTimer = 1.35;
  };

  const spawnFloater = (x, y, label, color) => {
    floaters.push({ x, y, text: label, color, life: 0.85 });
    if (floaters.length > 24) floaters.shift();
  };

  const spawnSpark = (c, r, colorIndex, big = false) => {
    const p = centerOf(c, r);
    const def = cfg.tiles[Math.max(0, Math.min(2, colorIndex))] || cfg.tiles[0];
    const count = big ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI / 2 + (rng.next() - 0.5) * 2.4;
      const spd = (big ? 34 : 22) + rng.next() * 32;
      particles.push({
        x: p.x + (rng.next() - 0.5) * (cfg.geo.halfW * 0.7),
        y: p.y + (rng.next() - 0.5) * (cfg.geo.halfH * 0.6),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.28 + rng.next() * 0.24,
        color: i % 2 === 0 ? def.light : def.top,
        size: rng.int(1, big ? 3 : 2),
      });
    }
    if (particles.length > 150) particles.splice(0, particles.length - 150);
  };

  const spawnBurst = (x, y, palette, count = 10, speed = 60) => {
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + (rng.next() - 0.5) * 0.6;
      const spd = speed * (0.5 + rng.next() * 0.7);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        life: 0.35 + rng.next() * 0.35,
        color: palette[i % palette.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
    if (particles.length > 150) particles.splice(0, particles.length - 150);
  };

  const addScore = (base) => {
    const gain = Math.round(base * (multTimer > 0 ? 2 : 1) * tuning.scoreMul);
    score += gain;
    return gain;
  };

  const pulseAt = (c, r) => {
    for (const t of pulseTiles) {
      if (t.c === c && t.r === r) return t;
    }
    return null;
  };

  const occupiedByEnemy = (c, r) => {
    for (const b of blotches) {
      if (b.c === c && b.r === r) return true;
    }
    if (boss && boss.alive && boss.c === c && boss.r === r) return true;
    return false;
  };

  const occupiedByPickup = (c, r) => {
    for (const p of pickups) {
      if (p.c === c && p.r === r) return true;
    }
    return false;
  };

  const pickFreeCell = (avoid) => {
    const opts = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!avoid(c, r)) opts.push({ c, r });
      }
    }
    if (opts.length === 0) return null;
    const p = rng.pick(opts);
    return { c: p.c, r: p.r };
  };

  const pickFarCell = (avoid, minDist) => {
    const sc = startC();
    const sr = startR();
    const far = [];
    const any = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (avoid(c, r)) continue;
        any.push({ c, r });
        const d = Math.abs(c - player.c) + Math.abs(r - player.r);
        const d0 = Math.abs(c - sc) + Math.abs(r - sr);
        if (d >= minDist || d0 >= minDist) far.push({ c, r });
      }
    }
    const pool = far.length > 0 ? far : any;
    if (pool.length === 0) return null;
    const p = rng.pick(pool);
    return { c: p.c, r: p.r };
  };

  const scramble = () => {
    let attempts = 0;
    do {
      colors = target.slice();
      scramblePath = [];
      const minEx = cfg.scrambleExcursions[0];
      const maxEx = cfg.scrambleExcursions[1] + extraExcursionsNow();
      const excursions = rng.int(minEx, maxEx);
      let moves = 0;
      for (let e = 0; e < excursions; e++) {
        let c = startC();
        let r = startR();
        const steps = [];
        for (let s = 0; s < cfg.scrambleSteps; s++) {
          const opts = [];
          for (const name of DIR_ORDER) {
            const d = DIRS[name];
            const nc = c + d.dc;
            const nr = r + d.dr;
            if (!isInBounds(nc, nr)) continue;
            if (isHazard(nc, nr)) continue;
            opts.push({ fromC: c, fromR: r, toC: nc, toR: nr });
          }
          if (opts.length === 0) break;
          const chosen = rng.pick(opts);
          steps.push(chosen);
          c = chosen.toC;
          r = chosen.toR;
          applyCycle(c, r);
          scramblePath.push({ c, r });
          moves += 1;
        }
        for (let s = steps.length - 1; s >= 0; s--) {
          const st = steps[s];
          applyCycle(st.fromC, st.fromR);
          scramblePath.push({ c: st.fromC, r: st.fromR });
          moves += 1;
        }
      }
      if (moves === 0) {
        applyCycle(startC(), startR());
        scramblePath.push({ c: startC(), r: startR() });
      }
      attempts += 1;
      if (attempts >= 16 && countMatched() === total) break;
    } while (countMatched() === total && attempts < 16);
    if (countMatched() === total) {
      applyCycle(startC(), startR());
      scramblePath.push({ c: startC(), r: startR() });
    }
    matched = countMatched();
  };

  const buildLevel = (index) => {
    cfg = LEVELS[Math.max(0, Math.min(LEVELS_COUNT - 1, index))];
    level = Math.max(1, Math.min(LEVELS_COUNT, index + 1));
    rng = createRng(stageSeed(seedValue, level, cycle));
    n = cfg.n;
    total = n * n;
    phase = "play";
    introTimer = 0;
    clearTimer = 0;
    clearAge = 0;
    clearKind = "stage";
    clearDuration = 0;
    clearBonusShown = 0;
    clearRewardBonus = 0;
    hitBeat = null;
    completeBeat = null;
    pendingImpactCause = "";
    queuedDir = null;
    lastDir = null;
    landTimer = 0;
    hop = {
      active: false,
      fromC: startC(),
      fromR: startR(),
      toC: startC(),
      toR: startR(),
      t: 0,
    };
    player = { c: startC(), r: startR() };
    particles = [];
    floaters = [];
    noticeText = "";
    noticeTimer = 0;
    message = "";
    warnedBossMosaic = false;
    wildcard = false;
    shield = 0;
    multTimer = 0;
    hintTimer = 0;
    movesLeft = budgetNow();
    pinned = new Set();
    pinTokens = Math.max(0, Math.floor(cfg.pinTokens || 0));
    blotches = [];
    boss = null;
    pickups = [];

    target = new Array(total);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        target[tileIndex(c, r)] = cfg.pattern(c, r, n);
      }
    }

    hazardSet = new Set();
    for (const h of cfg.hazards) {
      if (isInBounds(h.c, h.r)) hazardSet.add(tileIndex(h.c, h.r));
    }

    pulseTiles = cfg.pulses.map((p, i) => ({
      c: p.c,
      r: p.r,
      kind: p.kind,
      interval: pulseIntervalNow(),
      timer: 2.2 + i * 1.5 + rng.next() * 1.2,
    }));

    // Cycle pressure adds a few extra hazard tiles on free cells.
    const extraHaz = extraHazardsNow();
    if (extraHaz > 0) {
      const pool = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (c === startC() && r === startR()) continue;
          if (isHazard(c, r)) continue;
          if (cfg.pulses.some((p) => p.c === c && p.r === r)) continue;
          pool.push({ c, r });
        }
      }
      for (let i = 0; i < extraHaz && pool.length > 0; i++) {
        const pickIdx = rng.int(0, pool.length - 1);
        const cell = pool.splice(pickIdx, 1)[0];
        hazardSet.add(tileIndex(cell.c, cell.r));
      }
    }

    scramble();

    blotches = [];
    for (let i = 0; i < cfg.blotches; i++) {
      const cell = pickFreeCell(
        (c, r) =>
          (c === startC() && r === startR()) ||
          isHazard(c, r) ||
          !!pulseAt(c, r) ||
          occupiedByEnemy(c, r)
      );
      if (!cell) continue;
      blotches.push({
        c: cell.c,
        r: cell.r,
        prevC: cell.c,
        prevR: cell.r,
        timer: 0.9 + rng.next() * 1.1,
        moveEvery: blotchStepNow(),
        homing: cfg.blotchHoming,
        phase: rng.next() * Math.PI * 2,
      });
    }

    boss = null;
    if (cfg.boss) {
      const cell = pickFarCell(
        (c, r) =>
          (c === startC() && r === startR()) ||
          isHazard(c, r) ||
          !!pulseAt(c, r) ||
          occupiedByEnemy(c, r),
        3
      );
      if (cell) {
        const hpNow = bossHpNow();
        boss = {
          c: cell.c,
          r: cell.r,
          hp: hpNow,
          maxHp: hpNow,
          alive: true,
          timer: bossStepNow() * 0.9,
          moveEvery: bossStepNow(),
          hitFlash: 0,
          tier: 1,
          maxTier: Math.max(1, Math.floor(cfg.boss.phases || 1)),
          phase: rng.next() * Math.PI * 2,
        };
      }
    }

    pickups = [];
    for (const type of cfg.pickups) {
      const cell = pickFreeCell(
        (c, r) =>
          (c === startC() && r === startR()) ||
          isHazard(c, r) ||
          !!pulseAt(c, r) ||
          occupiedByEnemy(c, r) ||
          occupiedByPickup(c, r)
      );
      if (!cell) continue;
      pickups.push({
        c: cell.c,
        r: cell.r,
        type,
        phase: rng.next() * Math.PI * 2,
      });
    }
    stageCheckpoint = {
      v: CHECKPOINT_VERSION,
      seed: seedValue,
      level,
      world: cfg.world,
      stage: cfg.stage,
      cycle,
      score: Math.max(0, Math.floor(score)),
      lives: Math.max(1, Math.min(MAX_LIVES, Math.floor(lives))),
    };
  };

  const restoreCheckpoint = (cp, showIntro) => {
    const clean = sanitizeCheckpoint(cp);
    if (!clean) {
      beginRun(showIntro, baseSeed, tierCycleFor(selectedTierKey));
      return;
    }
    seedValue = clean.seed;
    cycle = clean.cycle;
    refreshTuning();
    score = clean.score;
    lives = clean.lives;
    animTime = 0;
    runTime = 0;
    message = "";
    nextCycleCheckpoint = null;
    state = "playing";
    buildLevel(clean.level - 1);
    introTimer = showIntro ? 2.4 : 0;
  };

  const beginRun = (showIntro = true, runSeed = baseSeed, startCycle = 1) => {
    seedValue = Number.isFinite(Number(runSeed)) ? Math.floor(Number(runSeed)) : 1;
    cycle = normalizeCycle(startCycle, 1);
    refreshTuning();
    score = 0;
    lives = START_LIVES;
    animTime = 0;
    runTime = 0;
    message = "";
    nextCycleCheckpoint = null;
    state = "playing";
    buildLevel(0);
    introTimer = showIntro ? 2.4 : 0;
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    progressState = normalizeProgress(
      Object.prototype.hasOwnProperty.call(opts, "progress") ? opts.progress : emptyProgress()
    );
    seedValue = baseSeed;
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    }
    animTime = 0;
    runTime = 0;
    score = 0;
    lives = START_LIVES;
    cycle = cp ? cp.cycle : 1;
    refreshTuning();
    level = cp ? cp.level : 1;
    message = "";
    nextCycleCheckpoint = null;
    stageCheckpoint = cp;
    titleCheckpoint = cp;
    selectedTierKey = cp ? tierKeyForCycle(cp.cycle) : "easy";
    titleChoice = cp ? "continue" : "new";
    if (cp) {
      seedValue = cp.seed;
      score = cp.score;
      lives = cp.lives;
    }
    buildLevel(level - 1);
    phase = "play";
    introTimer = 0;
    clearTimer = 0;
    hitBeat = null;
    completeBeat = null;
    state = "title";
    if (opts.skipTitle === true) {
      if (cp) {
        restoreCheckpoint(cp, false);
      } else {
        beginRun(false, baseSeed, tierCycleFor(selectedTierKey));
      }
      titleCheckpoint = null;
    }
  };

  const startRun = () => {
    const key = normalizeTierKey(selectedTierKey) || "easy";
    if (!isTierUnlocked(key, progressState)) return false;
    if (continueFeasibleNow()) {
      restoreCheckpoint(titleCheckpoint, true);
    } else {
      beginRun(true, baseSeed, tierCycleFor(key));
    }
    titleCheckpoint = null;
    return true;
  };

  const relocateBlotchFar = (b) => {
    const cell = pickFarCell(
      (c, r) =>
        (c === player.c && r === player.r) ||
        (c === b.c && r === b.r) ||
        isHazard(c, r) ||
        (boss && boss.alive && c === boss.c && r === boss.r) ||
        occupiedByPickup(c, r) ||
        blotches.some((o) => o !== b && o.c === c && o.r === r),
      3
    );
    if (!cell) {
      b.timer = b.moveEvery;
      return;
    }
    const old = centerOf(b.c, b.r);
    spawnBurst(old.x, old.y, [cfg.palette.blotchLight, cfg.palette.blotchEye], 6, 40);
    b.prevC = b.c;
    b.prevR = b.r;
    b.c = cell.c;
    b.r = cell.r;
    b.timer = b.moveEvery * 0.9;
  };

  const relocateBossFar = () => {
    if (!boss || !boss.alive) return;
    const cell = pickFarCell(
      (c, r) =>
        (c === player.c && r === player.r) ||
        isHazard(c, r) ||
        !!pulseAt(c, r) ||
        occupiedByEnemy(c, r) ||
        occupiedByPickup(c, r),
      3
    );
    if (!cell) {
      boss.timer = boss.moveEvery;
      return;
    }
    boss.c = cell.c;
    boss.r = cell.r;
    boss.timer = boss.moveEvery;
  };

  const lashPlayer = (sourceKind, source) => {
    if (shield > 0) {
      shield = 0;
      addScore(15);
      notice("SHIELD BLOCKED THE SHADOW!", cfg.palette.bannerAccent);
      const p = centerOf(player.c, player.r);
      spawnBurst(p.x, p.y, ["#6cc8ff", "#d6f6ff", "#ffffff"], 10, 55);
      if (sourceKind === "blotch" && source) {
        const idx = blotches.indexOf(source);
        if (idx >= 0) blotches.splice(idx, 1);
      } else if (sourceKind === "boss" && boss) {
        boss.hitFlash = 0.4;
        relocateBossFar();
      }
      resolveBoard();
      return;
    }

    applyCycle(player.c, player.r);
    for (const cell of affectedCells(player.c, player.r)) {
      if (!isPinned(cell.c, cell.r)) {
        spawnSpark(cell.c, cell.r, colors[tileIndex(cell.c, cell.r)] ?? 0, true);
      }
    }
    movesLeft = Math.max(0, movesLeft - 1);
    const cause =
      sourceKind === "boss"
        ? `${bossName()} LASH`
        : "BLOTCH LASH";
    notice(`${cause}! TILES SCRAMBLED, -1 MOVE`, "#ff9b7a");
    pendingImpactCause = cause;
    const p = centerOf(player.c, player.r);
    spawnBurst(p.x, p.y, [cfg.palette.blotch, cfg.palette.blotchEye, "#ffffff"], 12, 55);
    if (sourceKind === "blotch" && source) relocateBlotchFar(source);
    else if (sourceKind === "boss" && boss) relocateBossFar();
    resolveBoard();
  };

  const collectPickupAt = (c, r) => {
    const idx = pickups.findIndex((p) => p.c === c && p.r === r);
    if (idx < 0) return;
    const p = pickups.splice(idx, 1)[0];
    const style = PICKUP_STYLES[p.type] || PICKUP_STYLES.moves;
    const pos = centerOf(c, r);
    const gain = addScore(25);
    spawnBurst(pos.x, pos.y - 6, [style.color, style.light, "#ffffff"], 12, 65);
    spawnFloater(pos.x, pos.y - 16, `+${gain}`, style.light);
    switch (p.type) {
      case "moves": {
        const add = movesPickupNow();
        movesLeft += add;
        notice(`STARLIGHT +${add} MOVES`, style.light);
        break;
      }
      case "wild":
        wildcard = true;
        notice(style.label, style.light);
        break;
      case "shield":
        shield = 1;
        notice(style.label, style.light);
        break;
      case "x2": {
        const add = multTimeNow();
        multTimer = add;
        notice(`SCORE x2 · ${add}s`, style.light);
        break;
      }
      case "hint": {
        const add = hintTimeNow();
        hintTimer = add;
        notice(`REVEAL HINTS · ${add}s`, style.light);
        break;
      }
      case "pin": {
        const add = pinPickupNow();
        pinTokens += add;
        notice(`PIN LIGHT +${add}`, style.light);
        break;
      }
      default: {
        const add = movesPickupNow();
        movesLeft += add;
        notice(`STARLIGHT +${add} MOVES`, style.light);
      }
    }
  };

  const strikeBoss = () => {
    if (!boss || !boss.alive) return;
    boss.hp -= 1;
    boss.hitFlash = 0.5;
    const pos = centerOf(boss.c, boss.r);
    const gain = addScore(80);
    const name = bossName();
    spawnFloater(pos.x, pos.y - 18, `+${gain}`, "#ffd166");
    spawnBurst(pos.x, pos.y, [cfg.palette.bannerAccent, "#ffd166", "#ffffff"], 14, 70);
    if (boss.hp <= 0) {
      boss.alive = false;
      addScore(150);
      const givesWild = cfg.boss.wildReward !== false;
      if (givesWild) wildcard = true;
      movesLeft += 3;
      notice(
        givesWild ? `${name} DEFEATED! +3 MOVES, WILD READY` : `${name} DEFEATED! +3 MOVES`,
        "#ffd166"
      );
      spawnBurst(pos.x, pos.y, ["#ffd166", "#ff5da2", "#6fa8ff", "#ffffff"], 26, 90);
    } else {
      const maxTier = boss.maxTier || 1;
      let tierNow = boss.tier || 1;
      if (maxTier > 1) {
        tierNow = Math.min(
          maxTier,
          1 +
            Math.floor(
              ((boss.maxHp - boss.hp) * maxTier + maxTier - 1) / Math.max(1, boss.maxHp)
            )
        );
      }
      if (tierNow > (boss.tier || 1)) {
        boss.tier = tierNow;
        boss.moveEvery = Math.max(0.55, bossStepNow() / (1 + 0.2 * (boss.tier - 1)));
        boss.timer = boss.moveEvery;
        boss.hitFlash = 0.6;
        notice(`${name} PHASE ${boss.tier}/${maxTier}!`, cfg.palette.bannerAccent);
        spawnBurst(
          pos.x,
          pos.y,
          [cfg.palette.bannerAccent, "#ffd166", cfg.palette.blotchEye, "#ffffff"],
          18,
          84
        );
        spawnFloater(pos.x, pos.y - 26, `PHASE ${boss.tier}`, "#ffd166");
        addScore(120 * (boss.tier - 1));
      } else {
        notice(`${name} STRUCK! ${boss.hp} HP LEFT`, "#ffd166");
      }
      relocateBossFar();
    }
  };

  const spawnImpactBurst = () => {
    const p = centerOf(player.c, player.r);
    spawnBurst(
      p.x,
      p.y,
      [cfg.palette.hazard, cfg.palette.blotchEye, "#ffe6a0", "#ffffff"],
      18,
      72
    );
    spawnBurst(p.x, p.y, [cfg.tiles[0].light, cfg.tiles[1].light, "#ffffff"], 10, 52);
  };

  const beginHitBeat = (kind, cause) => {
    if (phase !== "play" || state !== "playing") return;
    hop.active = false;
    hop.t = 0;
    queuedDir = null;
    let timer = HIT_BEAT_TIME;
    if (kind === "life") timer = LIFE_BEAT_TIME;
    else if (kind === "defeat") timer = DEFEAT_BEAT_TIME;
    hitBeat = {
      kind,
      age: 0,
      timer,
      duration: timer,
      cause,
      livesAfter: lives,
      tile: { c: player.c, r: player.r },
    };
    spawnImpactBurst();
    if (kind === "defeat") {
      spawnBurst(
        centerOf(player.c, player.r).x,
        centerOf(player.c, player.r).y,
        ["#ff8a7a", "#ffd166", "#ff5da2", "#ffffff"],
        26,
        96
      );
      beep(120, 0.32, { slide: 54, gain: 0.03 });
    } else if (kind === "life") {
      beep(160, 0.22, { slide: 74, gain: 0.03 });
    } else {
      beep(210, 0.12, { slide: 130, gain: 0.025 });
    }
  };

  const beginLifeLoss = (cause) => {
    if (phase !== "play" || state !== "playing" || hitBeat) return;
    lives = Math.max(0, lives - 1);
    if (lives <= 0) {
      beginHitBeat("defeat", cause);
    } else {
      beginHitBeat("life", cause);
    }
  };

  const resolveBoard = () => {
    matched = countMatched();
    if (matched === total && boss && boss.alive && cfg.boss && cfg.boss.yieldOnMosaic) {
      const pos = centerOf(boss.c, boss.r);
      boss.alive = false;
      addScore(220);
      spawnBurst(pos.x, pos.y, [cfg.palette.bannerAccent, "#ffd166", "#ffffff"], 22, 82);
      notice(`${bossName()} YIELDS TO THE RESTORED MOSAIC!`, "#ffe27a");
    }
    if (matched === total && (!boss || !boss.alive)) {
      if (level >= LEVELS_COUNT) beginCompleteBeat();
      else beginClear();
      return;
    }
    if (boss && boss.alive && matched === total && !warnedBossMosaic) {
      warnedBossMosaic = true;
      notice(`MOSAIC RESTORED! DEFEAT ${bossName()} TO WIN`, "#ffe27a");
    }
    if (movesLeft <= 0) {
      pendingImpactCause = "";
      beginLifeLoss("MOVE BUDGET EXHAUSTED");
      return;
    }
    if (pendingImpactCause) {
      const cause = pendingImpactCause;
      pendingImpactCause = "";
      beginHitBeat("impact", cause);
    }
  };

  const finishHitBeat = () => {
    const finished = hitBeat;
    hitBeat = null;
    if (finished.kind === "defeat") {
      state = "over";
      phase = "play";
      message = `Out of moves on ${cfg.name}. ${matched}/${total} tiles matched.`;
      return;
    }
    if (finished.kind === "life") {
      // Respawn on the same stage with fresh scramble and move budget.
      const keepScore = score;
      buildLevel(level - 1);
      score = keepScore;
      phase = "play";
      introTimer = 1.6;
      notice(`RESPAWNED · ${cfg.name} RESCRAMBLED`, cfg.palette.bannerAccent);
      return;
    }
    // Minor impact beat ends; live play resumes where the player stands.
    introTimer = 0;
  };

  const computeClearBonus = () => {
    const mult = multTimer > 0 ? 2 : 1;
    const base = (cfg.clearBonus + movesLeft * 20) * tuning.bonusMul;
    return Math.round(base * mult * tuning.scoreMul);
  };

  const beginClear = () => {
    phase = "clear";
    clearKind = cfg.stage === 3 ? "world" : "stage";
    clearDuration = clearKind === "world" ? WORLD_CLEAR_TIME : STAGE_CLEAR_TIME;
    clearTimer = clearDuration;
    clearAge = 0;
    queuedDir = null;
    hop.active = false;
    hop.t = 0;
    pendingImpactCause = "";
    clearRewardBonus =
      clearKind === "world" && cfg.rewardBonus
        ? Math.round(cfg.rewardBonus * tuning.bonusMul * tuning.scoreMul)
        : 0;
    clearBonusShown = computeClearBonus() + clearRewardBonus;
    score += clearBonusShown;
    noticeTimer = 0;
    const mid = centerOf((n - 1) / 2, (n - 1) / 2);
    spawnBurst(
      mid.x,
      mid.y,
      [cfg.tiles[0].light, cfg.tiles[1].light, cfg.tiles[2].light, "#ffffff"],
      22,
      85
    );
    spawnBurst(mid.x, mid.y - 18, ["#ffd166", "#ff8ac4", "#7fd8ff", "#ffffff"], 18, 64);
    beep(520, 0.16, { slide: 780, gain: 0.025 });
  };

  const beginCompleteBeat = () => {
    phase = "complete";
    queuedDir = null;
    hop.active = false;
    hop.t = 0;
    pendingImpactCause = "";
    const clearBonus = computeClearBonus();
    const rewardBonus = Math.round(1800 * tuning.bonusMul * tuning.scoreMul);
    clearBonusShown = clearBonus + rewardBonus;
    score += clearBonusShown;
    lives = Math.min(MAX_LIVES, lives + 1);
    shield = 1;
    wildcard = true;
    pinTokens += 2;
    completeBeat = {
      age: 0,
      timer: COMPLETE_BEAT_TIME,
      duration: COMPLETE_BEAT_TIME,
      skipDelay: COMPLETE_SKIP_DELAY,
      bonusAwarded: clearBonusShown,
      stageName: cfg.stageName,
      cycle,
      nextCycle: nextCycle(cycle),
      maxCycle: cycle >= 99,
      score,
      lives,
      runTime,
    };
    noticeTimer = 0;
    const mid = centerOf((n - 1) / 2, (n - 1) / 2);
    spawnBurst(
      mid.x,
      mid.y,
      [cfg.tiles[0].light, cfg.tiles[2].light, "#ffd166", "#ffffff"],
      26,
      92
    );
    spawnBurst(mid.x, mid.y - 20, ["#ffd166", "#ff7ad9", "#7fd8ff", "#fff8d6"], 22, 68);
    beep(620, 0.2, { slide: 920, gain: 0.03 });
  };

  const finishBanner = () => {
    if (clearKind === "world") {
      level += 1;
      buildLevel(level - 1);
      phase = "play";
      introTimer = 2.6;
      clearTimer = 0;
      return;
    }
    level += 1;
    buildLevel(level - 1);
    phase = "play";
    introTimer = 2.4;
    clearTimer = 0;
  };

  const finishCompleteBeat = () => {
    const cb = completeBeat;
    completeBeat = null;
    phase = "play";
    state = "won";
    message = cb && cb.maxCycle ? MAX_CYCLE_MESSAGE : ENDING_MESSAGE;
    nextCycleCheckpoint = {
      v: CHECKPOINT_VERSION,
      seed: seedValue,
      level: 1,
      world: 1,
      stage: 1,
      cycle: nextCycle(cycle),
      score: 0,
      lives: START_LIVES,
    };
    beep(720, 0.24, { slide: 1040, gain: 0.03 });
  };

  const togglePin = () => {
    if (!cfg.pinTokens && cfg.pinTokens !== 0) return;
    const idx = tileIndex(player.c, player.r);
    if (pinned.has(idx)) {
      pinned.delete(idx);
      pinTokens = Math.min(Math.max(1, cfg.pinTokens || 0), pinTokens + 1);
      notice("PIN RELEASED", cfg.palette.bannerAccent);
      const pos = centerOf(player.c, player.r);
      spawnBurst(pos.x, pos.y, ["#ffe6a0", "#ffffff"], 6, 38);
      return;
    }
    if (!cfg.pinTokens) {
      notice("PIN LIGHT UNLOCKS IN WORLD 2", cfg.palette.panelDim);
      return;
    }
    const maxPins = cfg.maxPins || 2;
    if (pinned.size >= maxPins) {
      notice(`MAX ${maxPins} PINS — RELEASE ONE FIRST`, "#ff9b7a");
      return;
    }
    if (pinTokens <= 0) {
      notice("NO PIN LIGHT LEFT", "#ff9b7a");
      return;
    }
    pinned.add(idx);
    pinTokens -= 1;
    notice("TILE PINNED — HOPS WILL NOT SHIFT IT", cfg.palette.bannerAccent);
    const pos = centerOf(player.c, player.r);
    spawnBurst(pos.x, pos.y, ["#ffe6a0", "#fff8d6", "#ffffff"], 10, 48);
    beep(480, 0.08, { slide: 620, gain: 0.02 });
  };

  const trimCurrentTile = () => {
    if (state !== "playing" || phase !== "play" || hitBeat || hop.active) return;
    if (movesLeft <= 0) return;
    if (!cfg.trimUnlock) {
      notice("TRIM UNLOCKS IN WORLD 3", cfg.palette.panelDim);
      return;
    }
    const idx = tileIndex(player.c, player.r);
    if (pinned.has(idx)) {
      notice("PINNED TILE — RELEASE B BEFORE TRIMMING", "#ff9b7a");
      return;
    }
    movesLeft -= 1;
    colors[idx] = (colors[idx] + 1) % 3;
    matched = countMatched();
    const pos = centerOf(player.c, player.r);
    spawnSpark(player.c, player.r, colors[idx], true);
    spawnBurst(
      pos.x,
      pos.y,
      [cfg.palette.bannerAccent, cfg.tiles[colors[idx]].light, "#ffffff"],
      8,
      46
    );
    notice("A TRIM — CURRENT TILE +1", cfg.palette.bannerAccent);
    beep(520, 0.06, { slide: 660, gain: 0.02 });
    resolveBoard();
  };

  const landHop = () => {
    player.c = hop.toC;
    player.r = hop.toR;
    hop.active = false;
    hop.t = 0;
    landTimer = 0.08;

    const c = player.c;
    const r = player.r;
    const wasWild = wildcard;
    wildcard = false;
    pendingImpactCause = "";

    let newlyMatched = 0;
    for (const cell of affectedCells(c, r)) {
      const i = tileIndex(cell.c, cell.r);
      if (pinned.has(i)) {
        spawnSpark(cell.c, cell.r, colors[i], false);
        continue;
      }
      const before = colors[i] === target[i];
      if (wasWild) colors[i] = target[i];
      else colors[i] = (colors[i] + 1) % 3;
      const after = colors[i] === target[i];
      if (!before && after) newlyMatched += 1;
      spawnSpark(cell.c, cell.r, colors[i], wasWild);
    }
    matched = countMatched();

    const landPos = centerOf(c, r);
    if (newlyMatched > 0) {
      const gain = addScore(newlyMatched * 10);
      if (newlyMatched >= 2) spawnFloater(landPos.x, landPos.y - 16, `+${gain}`, "#a5f7ec");
    }
    if (wasWild) {
      addScore(15);
      notice("WILDCARD HOP — TARGET PAINTED!", "#ffc2dc");
      spawnBurst(landPos.x, landPos.y, ["#ff7ad9", "#6cc8ff", "#ffe066", "#ffffff"], 12, 55);
    }

    const blotchIdx = blotches.findIndex((b) => b.c === c && b.r === r);
    if (blotchIdx >= 0) {
      const b = blotches.splice(blotchIdx, 1)[0];
      const gain = addScore(40);
      notice("SHADOW BLOTCH CANCELLED!", cfg.palette.bannerAccent);
      spawnBurst(landPos.x, landPos.y, [cfg.palette.blotchLight, cfg.palette.blotchEye], 12, 60);
      spawnFloater(landPos.x, landPos.y - 18, `+${gain}`, cfg.palette.bannerAccent);
    }

    if (boss && boss.alive && boss.c === c && boss.r === r) {
      strikeBoss();
    }

    collectPickupAt(c, r);

    if (isHazard(c, r)) {
      if (shield > 0) {
        shield = 0;
        notice("SHIELD SOAKED THE HAZARD!", "#8fe8ff");
        spawnBurst(landPos.x, landPos.y, ["#6cc8ff", "#d6f6ff"], 9, 50);
      } else {
        movesLeft = Math.max(0, movesLeft - 1);
        notice("HAZARD TILE! -1 MOVE", "#ff9b7a");
        pendingImpactCause = "HAZARD TILE";
        spawnBurst(landPos.x, landPos.y, [cfg.palette.hazard, "#ffe6a0", "#0a0a1f"], 12, 55);
      }
    }

    resolveBoard();
  };

  const startHop = (dirName) => {
    const dir = DIRS[dirName];
    if (!dir || movesLeft <= 0 || hop.active) return false;
    if (state !== "playing" || phase !== "play") return false;
    const tc = player.c + dir.dc;
    const tr = player.r + dir.dr;
    if (!isInBounds(tc, tr)) return false;
    hop.active = true;
    hop.fromC = player.c;
    hop.fromR = player.r;
    hop.toC = tc;
    hop.toR = tr;
    hop.t = 0;
    movesLeft -= 1;
    lastDir = dirName;
    return true;
  };

  const tickPulseTiles = (dt) => {
    for (const p of pulseTiles) {
      if (hitBeat) return;
      p.timer -= dt;
      if (p.timer > 0 || hop.active) continue;
      p.timer += p.interval;
      applyCycle(p.c, p.r);
      const pos = centerOf(p.c, p.r);
      const pulseColor = p.kind === "tide" ? "#7ff5df" : "#c77dff";
      spawnBurst(pos.x, pos.y, [pulseColor, "#ffffff", cfg.palette.panelDim], 10, 50);
      for (const cell of affectedCells(p.c, p.r)) {
        spawnSpark(cell.c, cell.r, colors[tileIndex(cell.c, cell.r)] ?? 0, true);
      }
      notice(
        p.kind === "tide" ? "TIDE PULSE — NEARBY TILES SHIFTED" : "BLIGHT PULSE — NEARBY TILES SHIFTED",
        pulseColor
      );
      resolveBoard();
      if (state !== "playing" || phase !== "play" || hitBeat) return;
    }
  };

  const tickBlotches = (dt) => {
    for (const b of blotches.slice()) {
      if (state !== "playing" || phase !== "play" || hitBeat) return;
      b.timer -= dt;
      if (b.timer > 0) continue;
      b.timer += b.moveEvery;

      const opts = [];
      for (const name of DIR_ORDER) {
        const d = DIRS[name];
        const nc = b.c + d.dc;
        const nr = b.r + d.dr;
        if (!isInBounds(nc, nr)) continue;
        if (isHazard(nc, nr)) continue;
        if (occupiedByEnemy(nc, nr)) continue;
        opts.push({ c: nc, r: nr });
      }
      if (opts.length === 0) continue;

      let candidates = opts;
      if (b.homing && rng.chance(0.6)) {
        let best = Infinity;
        for (const o of opts) {
          const d = Math.abs(o.c - player.c) + Math.abs(o.r - player.r);
          if (d < best) best = d;
        }
        candidates = opts.filter(
          (o) => Math.abs(o.c - player.c) + Math.abs(o.r - player.r) === best
        );
      } else {
        const forward = opts.filter((o) => !(o.c === b.prevC && o.r === b.prevR));
        if (forward.length > 0) candidates = forward;
      }
      const chosen = rng.pick(candidates);
      if (!chosen) continue;
      b.prevC = b.c;
      b.prevR = b.r;
      b.c = chosen.c;
      b.r = chosen.r;
      const pos = centerOf(b.c, b.r);
      spawnBurst(pos.x, pos.y, [cfg.palette.blotchLight, cfg.palette.blotch], 4, 26);

      if (!hop.active && b.c === player.c && b.r === player.r) {
        lashPlayer("blotch", b);
        if (hitBeat) return;
      }
    }
  };

  const tickBoss = (dt) => {
    if (!boss || !boss.alive || hitBeat) return;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    boss.timer -= dt;
    if (boss.timer > 0) return;
    boss.timer += boss.moveEvery;

    const opts = [];
    for (const name of DIR_ORDER) {
      const d = DIRS[name];
      const nc = boss.c + d.dc;
      const nr = boss.r + d.dr;
      if (!isInBounds(nc, nr)) continue;
      if (isHazard(nc, nr)) continue;
      if (!!pulseAt(nc, nr)) continue;
      let clash = false;
      for (const b of blotches) {
        if (b.c === nc && b.r === nr) clash = true;
      }
      if (clash) continue;
      opts.push({ c: nc, r: nr });
    }
    if (opts.length === 0) return;

    let best = Infinity;
    for (const o of opts) {
      const d = Math.abs(o.c - player.c) + Math.abs(o.r - player.r);
      if (d < best) best = d;
    }
    const candidates = opts.filter(
      (o) => Math.abs(o.c - player.c) + Math.abs(o.r - player.r) === best
    );
    const chosen = rng.pick(candidates);
    if (!chosen) return;
    boss.c = chosen.c;
    boss.r = chosen.r;
    const pos = centerOf(boss.c, boss.r);
    spawnBurst(pos.x, pos.y, [cfg.palette.bannerAccent, cfg.palette.blotch], 6, 34);

    if (!hop.active && boss.c === player.c && boss.r === player.r) {
      lashPlayer("boss", boss);
    }
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    animTime += dt;

    if (state === "title") {
      const right = isHit(input, RIGHT);
      const left = isHit(input, LEFT);
      if (right !== left) {
        const idx = Math.max(0, TIER_KEYS.indexOf(selectedTierKey));
        const delta = right ? 1 : -1;
        selectedTierKey =
          TIER_KEYS[(idx + delta + TIER_KEYS.length) % TIER_KEYS.length];
        if (titleCheckpoint) {
          titleChoice =
            selectedTierKey === tierKeyForCycle(titleCheckpoint.cycle)
              ? "continue"
              : "new";
        }
      } else if (
        titleCheckpoint &&
        selectedTierKey === checkpointTierKey() &&
        (isHit(input, UP) || isHit(input, DOWN) || isHit(input, B))
      ) {
        titleChoice = titleChoice === "continue" ? "new" : "continue";
      }
      return;
    }
    if (state !== "playing") return;

    runTime += dt;
    if (landTimer > 0) landTimer -= dt;
    if (introTimer > 0) introTimer -= dt;
    if (noticeTimer > 0) noticeTimer -= dt;
    if (hintTimer > 0) hintTimer = Math.max(0, hintTimer - dt);
    if (multTimer > 0) multTimer = Math.max(0, multTimer - dt);

    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 55 * dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floaters) {
      f.life -= dt;
      f.y -= 18 * dt;
    }
    floaters = floaters.filter((f) => f.life > 0);

    let pressedDir = null;
    if (input) {
      for (const name of DIR_ORDER) {
        if (isHit(input, DIRS[name].bit)) {
          pressedDir = name;
          break;
        }
      }
    }

    if (hitBeat) {
      hitBeat.age += dt;
      hitBeat.timer = Math.max(0, hitBeat.timer - dt);
      if (hitBeat.timer <= 0) finishHitBeat();
      return;
    }

    if (phase === "clear") {
      clearAge += dt;
      clearTimer = Math.max(0, clearTimer - dt);
      if (
        clearAge >= CLEAR_SKIP_DELAY &&
        (isHit(input, A) || isHit(input, B))
      ) {
        clearTimer = 0;
      }
      if (clearTimer <= 0) finishBanner();
      return;
    }

    if (phase === "complete") {
      if (!completeBeat) {
        finishCompleteBeat();
        return;
      }
      completeBeat.age += dt;
      if (
        completeBeat.age >= completeBeat.skipDelay &&
        (isHit(input, A) || isHit(input, B))
      ) {
        completeBeat.timer = 0;
      } else {
        completeBeat.timer = Math.max(0, completeBeat.timer - dt);
      }
      if (completeBeat.timer <= 0) finishCompleteBeat();
      return;
    }

    if (phase !== "play") return;

    if (hop.active) {
      hop.t += dt / HOP_TIME;
      if (hop.t >= 1) landHop();
    }
    if (state !== "playing" || phase !== "play" || hitBeat) return;

    if (hop.active) {
      if (pressedDir) queuedDir = pressedDir;
    } else {
      if (isHit(input, B)) togglePin();
      if (isHit(input, A)) {
        trimCurrentTile();
        if (state !== "playing" || phase !== "play" || hitBeat) return;
      }
      const want = pressedDir || queuedDir;
      queuedDir = null;
      if (want) {
        const hopped = startHop(want);
        if (!hopped && movesLeft > 0) {
          notice("EDGE OF THE MOSAIC — HOP BLOCKED", cfg.palette.panelDim);
          beginHitBeat("impact", "EDGE OF THE MOSAIC");
        }
      }
    }
    if (state !== "playing" || phase !== "play" || hitBeat) return;

    tickPulseTiles(dt);
    if (state !== "playing" || phase !== "play" || hitBeat) return;
    tickBlotches(dt);
    if (state !== "playing" || phase !== "play" || hitBeat) return;
    tickBoss(dt);
  };

  // ------------------------------------------------------------------ DRAW

  const drawTargetPreview = (ctx) => {
    const cellPx = n === 5 ? 4 : 3;
    const step = cellPx + 1;
    const x0 = 10;
    const y0 = 203;
    text(ctx, "TARGET", x0, 191, {
      color: cfg.palette.panelText,
      size: 7,
      align: "left",
    });
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const col = target[tileIndex(c, r)] ?? 0;
        const def = cfg.tiles[col] || cfg.tiles[0];
        rect(ctx, x0 + c * step, y0 + r * step, cellPx, cellPx, def.top);
        rect(ctx, x0 + c * step, y0 + r * step, cellPx, 1, def.light);
      }
    }
  };

  const drawTile = (ctx, c, r) => {
    const g = cfg.geo;
    const { x, y } = centerOf(c, r);
    const i = tileIndex(c, r);
    const col = colors[i];
    const def = cfg.tiles[col] || cfg.tiles[0];
    const ok = col === target[i];
    const hw = g.halfW - 1;
    const hh = g.halfH - 1;
    const side = g.side;

    fillDiamond(ctx, x, y + side, hw, hh, def.side, def.dark);
    fillDiamond(ctx, x, y, hw, hh, def.top);

    const rim = Math.min(8, hw - 4);
    for (let k = 0; k <= rim; k++) {
      rect(ctx, x - hw + k, y - Math.round((k * hh) / hw), 2, 1, def.light);
    }
    rect(ctx, x + 4, y + hh - 3, Math.max(2, hw - 8), 1, def.side);
    rect(ctx, x - 3, y - 4, 3, 1, def.light);

    if (ok) {
      const pulse = Math.floor(animTime * 3 + c + r) % 2;
      rect(ctx, x - 1, y - 2, 2, 2, pulse ? "#fffbe6" : "#ffeeb0");
      rect(ctx, x - 3, y - 1, 1, 1, pulse ? "#ffeeb0" : "#fffbe6");
    } else {
      rect(ctx, x - 2, y - 2, 4, 1, "#0c0e24");
      rect(ctx, x - 3, y - 1, 6, 2, "#0c0e24");
      rect(ctx, x - 2, y + 1, 4, 1, "#0c0e24");
      rect(ctx, x - 1, y - 1, 2, 2, def.light);
    }

    if (pinned.has(i)) {
      const pp = Math.floor(animTime * 5) % 2 === 0;
      const pc = pp ? "#fff8d6" : "#ffd166";
      rect(ctx, x - 5, y - 6, 10, 1, pc);
      rect(ctx, x - 6, y - 5, 2, 4, pc);
      rect(ctx, x + 4, y - 5, 2, 4, pc);
      rect(ctx, x - 4, y - 1, 8, 1, pc);
      rect(ctx, x - 1, y - 4, 2, 6, pc);
      rect(ctx, x - 2, y, 4, 2, "#ffffff");
    }

    if (hazardSet.has(i)) {
      const hz = cfg.palette.hazard;
      if (cfg.hazardStyle === "brine") {
        rect(ctx, x - 7, y + 2, 14, 1, "#04161c");
        rect(ctx, x - 5, y, 2, 2, hz);
        rect(ctx, x - 3, y + 1, 4, 1, hz);
        rect(ctx, x + 1, y - 1, 2, 2, hz);
        rect(ctx, x + 3, y, 2, 1, hz);
        rect(ctx, x - 6, y - 1, 1, 1, "#ffffff");
      } else {
        fillDiamond(ctx, x, y, 6, 3, "#080512");
        rect(ctx, x - 2, y - 1, 4, 2, hz);
        rect(ctx, x - 1, y - 2, 2, 4, hz);
      }
      const warn = Math.floor(animTime * 4) % 2 === 0;
      if (warn) {
        rect(ctx, x - hw + 3, y - 1, 1, 3, hz);
        rect(ctx, x + hw - 4, y - 1, 1, 3, hz);
      }
    }

    const pulseTile = pulseAt(c, r);
    if (pulseTile) {
      const isTide = pulseTile.kind === "tide";
      const pc = isTide ? "#7ff5df" : "#d08bff";
      const pd = isTide ? "#0f5c56" : "#3a1a66";
      if (isTide) {
        rect(ctx, x - 3, y - 3, 2, 1, pc);
        rect(ctx, x - 4, y - 2, 1, 2, pc);
        rect(ctx, x - 3, y + 1, 2, 1, pc);
        rect(ctx, x - 1, y, 2, 1, pc);
        rect(ctx, x + 1, y - 1, 1, 2, pc);
        rect(ctx, x + 2, y - 2, 1, 1, pd);
      } else {
        rect(ctx, x - 3, y - 2, 6, 4, pd);
        rect(ctx, x - 2, y - 1, 4, 2, pc);
        rect(ctx, x - 1, y, 2, 1, "#1a0730");
      }
      if (pulseTile.timer < 0.9) {
        const blink = Math.floor(pulseTile.timer * 12) % 2 === 0;
        if (blink) {
          rect(ctx, x - 2, y - hh + 2, 4, 1, pc);
          rect(ctx, x - 2, y + hh - 2, 4, 1, pc);
        }
      }
    }
  };

  const drawPickup = (ctx, p) => {
    const pos = centerOf(p.c, p.r);
    const bob = Math.round(Math.sin(animTime * 4 + p.phase) * 2);
    const x = Math.round(pos.x);
    const y = Math.round(pos.y) - 9 + bob;
    const style = PICKUP_STYLES[p.type] || PICKUP_STYLES.moves;
    // soft shadow under the floating icon
    rect(ctx, x - 4, y + 11, 8, 1, "rgba(6,8,22,0.45)");
    if (p.type === "moves") {
      const c = Math.floor(animTime * 4 + p.phase) % 2;
      rect(ctx, x - 1, y - 5, 2, 10, style.color);
      rect(ctx, x - 5, y - 1, 10, 2, style.color);
      rect(ctx, x - 2, y - 2, 4, 4, style.light);
      rect(ctx, x - 1, y - 1, 2, 2, "#ffffff");
      rect(ctx, x + (c ? 3 : -4), y + (c ? -4 : 3), 1, 1, style.light);
    } else if (p.type === "wild") {
      fillDiamond(ctx, x, y, 6, 5, "#ff7ad9", "#6cc8ff");
      rect(ctx, x - 1, y - 2, 2, 4, "#ffe066");
      rect(ctx, x - 4, y - 1, 2, 2, "#ffffff");
      rect(ctx, x + 2, y + 1, 2, 2, "#b388ff");
      rect(ctx, x - 1, y - 1, 2, 2, "#fffbe6");
    } else if (p.type === "shield") {
      rect(ctx, x - 4, y - 5, 8, 2, style.color);
      rect(ctx, x - 5, y - 3, 10, 5, style.color);
      rect(ctx, x - 4, y + 2, 8, 2, style.color);
      rect(ctx, x - 2, y + 4, 4, 1, style.color);
      rect(ctx, x - 3, y - 3, 6, 4, "#1e4a78");
      rect(ctx, x - 2, y - 3, 2, 3, style.light);
      rect(ctx, x - 1, y - 2, 1, 2, "#ffffff");
    } else if (p.type === "x2") {
      rect(ctx, x - 6, y - 5, 12, 10, "#ff9f43");
      rect(ctx, x - 5, y - 6, 10, 12, "#ff9f43");
      rect(ctx, x - 4, y - 5, 8, 10, "#ffe066");
      rect(ctx, x - 3, y - 4, 6, 7, "#7a1e3f");
      text(ctx, "x2", x, y - 3, { color: "#fff8cc", size: 6, align: "center" });
    } else if (p.type === "pin") {
      // pin — golden light needle
      rect(ctx, x - 1, y - 6, 2, 9, "#ffd166");
      rect(ctx, x - 4, y - 5, 8, 2, style.light);
      rect(ctx, x - 3, y - 3, 6, 2, style.color);
      rect(ctx, x - 2, y + 3, 4, 2, "#b8862b");
      rect(ctx, x - 1, y - 2, 2, 3, "#ffffff");
    } else {
      // hint — glowing lens
      rect(ctx, x - 4, y - 4, 7, 7, style.light);
      rect(ctx, x - 3, y - 3, 5, 5, "#163a4a");
      rect(ctx, x - 2, y - 2, 3, 3, style.color);
      rect(ctx, x + 3, y + 2, 2, 2, style.light);
      rect(ctx, x - 1, y - 1, 1, 1, "#ffffff");
    }
  };

  const drawBlotch = (ctx, b) => {
    const pos = centerOf(b.c, b.r);
    const bob = Math.round(Math.sin(animTime * 5 + b.phase) * 1);
    const x = Math.round(pos.x) - 7;
    const y = Math.round(pos.y) - 12 + bob;
    const body = cfg.palette.blotch;
    const light = cfg.palette.blotchLight;
    const eye = cfg.palette.blotchEye;
    rect(ctx, x + 2, y + 12, 10, 2, "rgba(4,5,16,0.5)");
    // wispy tendrils
    const wiggle = Math.floor(animTime * 6 + b.phase) % 2;
    rect(ctx, x + (wiggle ? 0 : 1), y + 8, 2, 3, body);
    rect(ctx, x + 12 - (wiggle ? 0 : 1), y + 8, 2, 3, body);
    // blob body
    rect(ctx, x + 3, y + 1, 8, 10, body);
    rect(ctx, x + 1, y + 3, 12, 6, body);
    rect(ctx, x + 2, y + 2, 10, 8, body);
    rect(ctx, x + 4, y, 5, 2, light);
    rect(ctx, x + 2, y + 4, 2, 4, light);
    rect(ctx, x + 8, y + 5, 3, 3, light);
    // glowing eyes
    const blink = Math.floor(animTime * 3 + b.phase) % 5 === 0;
    if (!blink) {
      rect(ctx, x + 4, y + 4, 2, 2, eye);
      rect(ctx, x + 8, y + 4, 2, 2, eye);
      rect(ctx, x + 4, y + 4, 1, 1, "#fff0f4");
      rect(ctx, x + 8, y + 4, 1, 1, "#fff0f4");
    } else {
      rect(ctx, x + 4, y + 5, 2, 1, eye);
      rect(ctx, x + 8, y + 5, 2, 1, eye);
    }
    // tiny fang glint
    rect(ctx, x + 5, y + 8, 1, 2, "#e8dcff");
    rect(ctx, x + 8, y + 8, 1, 2, "#e8dcff");
  };

  const drawBoss = (ctx, bossObj) => {
    const pos = centerOf(bossObj.c, bossObj.r);
    const bob = Math.round(Math.sin(animTime * 3.2 + bossObj.phase) * 2);
    const x = Math.round(pos.x) - 10;
    const y = Math.round(pos.y) - 19 + bob;
    const flash = bossObj.hitFlash > 0 && Math.floor(animTime * 24) % 2 === 0;
    const body = flash ? "#fff4d6" : cfg.palette.blotch;
    const light = flash ? "#ffffff" : cfg.palette.blotchLight;
    const accent = cfg.palette.bannerAccent;
    const gold = "#ffd166";
    rect(ctx, x + 2, y + 19, 16, 2, "rgba(4,5,16,0.55)");
    // shadow cloak
    rect(ctx, x + 4, y + 5, 12, 14, body);
    rect(ctx, x + 2, y + 8, 16, 8, body);
    rect(ctx, x + 6, y + 3, 8, 4, body);
    rect(ctx, x + 3, y + 15, 4, 5, body);
    rect(ctx, x + 13, y + 15, 4, 5, body);
    // floating prism crown
    rect(ctx, x + 5, y, 2, 4, gold);
    rect(ctx, x + 9, y - 2, 2, 6, accent);
    rect(ctx, x + 13, y, 2, 4, gold);
    rect(ctx, x + 6, y + 1, 8, 3, light);
    // single warden eye
    rect(ctx, x + 7, y + 7, 6, 5, "#120a24");
    rect(ctx, x + 8, y + 8, 4, 3, accent);
    const pupilShift = Math.floor(animTime * 2.5 + bossObj.phase) % 3;
    rect(ctx, x + 8 + pupilShift, y + 8, 2, 3, "#fffbe6");
    // prism shard core
    fillDiamond(ctx, Math.round(pos.x), y + 15, 4, 3, gold, accent);
    // hp pips
    for (let i = 0; i < bossObj.maxHp; i++) {
      const px = Math.round(pos.x) - (bossObj.maxHp * 4) / 2 + i * 5;
      rect(ctx, px, y - 8, 4, 3, i < bossObj.hp ? gold : "#3a2a5c");
      rect(ctx, px, y - 8, 4, 1, i < bossObj.hp ? "#fff3b8" : "#241a3c");
    }
    if ((bossObj.maxTier || 1) > 1) {
      text(ctx, `PHASE ${bossObj.tier || 1}/${bossObj.maxTier}`, Math.round(pos.x), y - 18, {
        color: "#ffd166",
        size: 6,
        align: "center",
      });
    }
  };

  const drawSelectedOutline = (ctx, c, r) => {
    const g = cfg.geo;
    const { x, y } = centerOf(c, r);
    const pulse = Math.floor(animTime * 6) % 2 === 0;
    const col = pulse ? "#fff8cc" : cfg.palette.accent;
    const hw = g.halfW;
    const hh = g.halfH;
    const lx = x - hw + 1;
    const rx = x + hw - 1;
    const ty = y - hh + 1;
    const by = y + hh - 1;
    for (let i = 0; i <= hw - 2; i++) {
      const yy = Math.round((i * (hh - 2)) / Math.max(1, hw - 2));
      for (let t = 0; t < 2; t++) {
        rect(ctx, lx + i, ty + (hh - 2) - yy + t, 1, 1, col);
        rect(ctx, rx - i, ty + (hh - 2) - yy + t, 1, 1, col);
        rect(ctx, lx + i, by - (hh - 2) + yy - t, 1, 1, col);
        rect(ctx, rx - i, by - (hh - 2) + yy - t, 1, 1, col);
      }
    }
    rect(ctx, x - 2, ty - 1, 4, 3, col);
    rect(ctx, x - 2, by - 1, 4, 3, col);
    rect(ctx, lx - 1, y - 1, 3, 3, col);
    rect(ctx, rx - 1, y - 1, 3, 3, col);
  };

  const drawPlayer = (ctx) => {
    const activeC = hop.active ? hop.toC : player.c;
    const activeR = hop.active ? hop.toR : player.r;
    drawSelectedOutline(ctx, activeC, activeR);

    const from = centerOf(hop.active ? hop.fromC : player.c, hop.active ? hop.fromR : player.r);
    let hx = from.x;
    let hy = from.y;
    let lift = 0;
    if (hop.active) {
      const to = centerOf(hop.toC, hop.toR);
      const t = Math.min(1, hop.t);
      hx = from.x + (to.x - from.x) * t;
      hy = from.y + (to.y - from.y) * t;
      lift = -Math.sin(Math.PI * t) * 13;
    } else {
      hy += Math.round(Math.sin(animTime * 4) * 1);
    }
    const squash = landTimer > 0 ? 1 : 0;

    const shadowW = hop.active ? 5 : 6;
    rect(ctx, Math.round(hx) - shadowW, Math.round(hy) + 2, shadowW * 2, 2, "rgba(6,8,22,0.55)");
    rect(ctx, Math.round(hx) - shadowW + 2, Math.round(hy) + 1, shadowW * 2 - 4, 1, "rgba(6,8,22,0.4)");

    const sprX = Math.round(hx) - 5;
    const sprY = Math.round(hy) - 10 + Math.round(lift) + squash;

    if (wildcard) {
      const orbit = Math.floor(animTime * 8) % 8;
      rect(ctx, sprX - 4 + orbit, sprY + 2, 2, 2, "#ff7ad9");
      rect(ctx, sprX + 11 - orbit, sprY + 5, 2, 2, "#6cc8ff");
      rect(ctx, sprX + 3, sprY - 3, 2, 2, "#ffe066");
    }

    drawSprite(ctx, SPR_HOPPER, PAL_HOPPER, sprX, sprY);
    if (hop.active && hop.t > 0.35 && hop.t < 0.65) {
      rect(ctx, sprX - 2, sprY + 5, 2, 2, "#a5f7ec");
      rect(ctx, sprX + 10, sprY + 5, 2, 2, "#a5f7ec");
    }
    if (lastDir === "left" || lastDir === "up") {
      rect(ctx, sprX - 1, sprY + 4, 1, 2, "#ffb347");
    } else if (lastDir) {
      rect(ctx, sprX + 10, sprY + 4, 1, 2, "#ffb347");
    }

    if (shield > 0) {
      rect(ctx, sprX - 3, sprY + 1, 1, 7, "#8fe8ff");
      rect(ctx, sprX + 12, sprY + 1, 1, 7, "#8fe8ff");
      rect(ctx, sprX - 1, sprY - 3, 12, 1, "#d6f6ff");
      rect(ctx, sprX, sprY + 11, 10, 1, "#57b7e8");
      rect(ctx, sprX - 2, sprY - 1, 2, 2, "#6cc8ff");
      rect(ctx, sprX + 11, sprY - 1, 2, 2, "#6cc8ff");
    }
  };

  const drawHintOverlay = (ctx) => {
    if (hintTimer <= 0) return;
    const pulse = Math.floor(animTime * 5) % 2 === 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = tileIndex(c, r);
        if (colors[i] === target[i]) continue;
        const tdef = cfg.tiles[target[i]] || cfg.tiles[0];
        const pos = centerOf(c, r);
        const x = Math.round(pos.x);
        const y = Math.round(pos.y) - 1;
        rect(ctx, x - 2, y - 1, 4, 2, "#0a0a1f");
        rect(ctx, x, y - 2, 2, 4, "#0a0a1f");
        rect(ctx, x - 1, y - 1, 2, 2, pulse ? tdef.light : tdef.top);
      }
    }
    // Mark neighboring tiles where the next normal hop would gain matches.
    for (const name of DIR_ORDER) {
      const d = DIRS[name];
      const tc = player.c + d.dc;
      const tr = player.r + d.dr;
      if (!isInBounds(tc, tr)) continue;
      let delta = 0;
      for (const cell of affectedCells(tc, tr)) {
        const i = tileIndex(cell.c, cell.r);
        const before = colors[i] === target[i];
        const after = ((colors[i] + 1) % 3) === target[i];
        delta += (after ? 1 : 0) - (before ? 1 : 0);
      }
      if (delta <= 0) continue;
      const pos = centerOf(tc, tr);
      const x = Math.round(pos.x);
      const y = Math.round(pos.y) - cfg.geo.halfH - 4;
      rect(ctx, x - 3, y - 3, 6, 6, "#0a0a1f");
      rect(ctx, x - 2, y - 2, 4, 4, pulse ? "#ffe066" : "#a5f7ec");
      rect(ctx, x - 1, y - 1, 2, 2, "#ffffff");
    }
  };

  const drawSkyTheme = (ctx, time) => {
    const pal = cfg.palette;
    for (let i = 0; i < 6; i++) {
      rect(ctx, 0, Math.floor((i * H) / 6), W, Math.ceil(H / 6) + 1, pal.sky[i]);
    }
    const starTotal = cfg.starCount;
    for (let i = 0; i < starTotal; i++) {
      const sx = (i * 67 + 13) % W;
      const sy = HUD_H + ((i * 41 + 7) % 158);
      const tw = Math.floor(time * 2 + i * 0.7) % 4 === 0;
      rect(
        ctx,
        sx,
        sy,
        tw ? 2 : 1,
        tw ? 2 : 1,
        i % 5 === 0 ? pal.star2 : tw ? pal.star1 : pal.starDim
      );
    }

    if (cfg.theme === "ember") {
      // ember braziers and warm rising sparks
      for (let i = 0; i < 14; i++) {
        const ex = (i * 61 + 17) % W;
        const ey = 168 - ((time * (10 + (i % 4) * 4) + i * 29) % 124);
        rect(ctx, ex, ey, 2, 2, i % 2 ? "#ffb06b" : "#ffe08a");
      }
      for (let i = 0; i < 5; i++) {
        const bx = 28 + i * 66;
        const by = 162 + Math.round(Math.sin(time * 2 + i * 1.4) * 1);
        rect(ctx, bx - 9, by + 8, 18, 3, "#421621");
        rect(ctx, bx - 5, by, 10, 8, "#7a2b2c");
        rect(ctx, bx - 3, by - 3, 6, 12, "#ff9f43");
        rect(ctx, bx - 1, by - 5, 2, 7, "#ffe08a");
        fillDiamond(ctx, bx, by - 1, 3, 3, "#ffd166", "#ff7a59");
      }
    } else if (cfg.theme === "mirror") {
      // mirrored pillars and shimmering reflection shards
      for (let i = 0; i < 8; i++) {
        const mx = 10 + i * 43;
        const hgt = 28 + ((i * 19) % 28);
        rect(ctx, mx, 178 - hgt, 4, hgt, "#173759");
        rect(ctx, mx + 1, 178 - hgt + 4, 2, Math.max(4, hgt - 8), "#3f87b8");
        const glint = Math.floor(time * 2 + i) % 3 === 0;
        if (glint) rect(ctx, mx, 178 - hgt + 6, 4, 2, "#cdeeff");
      }
      for (let i = 0; i < 12; i++) {
        const sx = (i * 53 + 21) % W;
        const sy = 40 + ((i * 31 + Math.floor(time * 8)) % 120);
        fillDiamond(ctx, sx, sy, 3, 5, "#9fd8ff", "#ff8fc4");
      }
    } else if (cfg.theme === "crown") {
      // crown arches and orbiting prism gems
      for (let i = 0; i < 3; i++) {
        const cx = 80 + i * 80;
        const cy = 116 + Math.round(Math.sin(time * 1.3 + i) * 3);
        rect(ctx, cx - 22, cy, 44, 3, "#5a3a98");
        rect(ctx, cx - 18, cy - 8, 4, 11, "#8a6fe0");
        rect(ctx, cx + 14, cy - 8, 4, 11, "#8a6fe0");
        rect(ctx, cx - 22, cy + 3, 4, 42, "#3c2a6a");
        rect(ctx, cx + 18, cy + 3, 4, 42, "#3c2a6a");
        fillDiamond(ctx, cx, cy - 12, 7, 6, "#ffd166", "#ff7ad9");
        const gem = Math.floor(time * 3 + i) % 2 === 0;
        rect(ctx, cx - 1, cy - 14, 2, 4, gem ? "#fff8d6" : "#7fd8ff");
      }
    } else if (cfg.theme === "dawn") {
      // rising sun glow bands
      const sunY = 154;
      rect(ctx, W / 2 - 60, sunY, 120, 2, "#ffb07a");
      rect(ctx, W / 2 - 42, sunY - 4, 84, 2, "#ffd09a");
      rect(ctx, W / 2 - 26, sunY - 8, 52, 2, "#ffe9c4");
      // drifting clouds
      for (let i = 0; i < 3; i++) {
        const cx = ((i * 130 + 40 + time * (4 + i * 2)) % (W + 80)) - 40;
        const cy = 118 + i * 12;
        rect(ctx, cx, cy, 46, 4, "#4c2558");
        rect(ctx, cx + 8, cy - 3, 26, 3, "#603064");
        rect(ctx, cx + 14, cy + 4, 22, 2, "#3d1b4e");
      }
      // distant floating crystal spires
      for (let i = 0; i < 5; i++) {
        const sx = 26 + i * 68;
        const sy = 46 + ((i * 23) % 34) + Math.round(Math.sin(time * 1.4 + i) * 2);
        fillDiamond(ctx, sx, sy, 4, 8, "#3a1d5c");
        rect(ctx, sx - 1, sy - 6, 2, 4, "#7b4aa8");
      }
    } else if (cfg.theme === "reef") {
      // rising bubbles and coral silhouettes
      for (let i = 0; i < 18; i++) {
        const bx = (i * 53 + 19) % W;
        const speed = 8 + (i % 5) * 3;
        const by = 172 - ((time * speed + i * 37) % 150);
        const r = 1 + (i % 3);
        rect(ctx, bx, by, r, r, "#6fe0d8");
      }
      for (let i = 0; i < 7; i++) {
        const sx = 14 + i * 48;
        const hgt = 16 + ((i * 13) % 20);
        rect(ctx, sx, 186 - hgt, 3, hgt, "#0c4a52");
        rect(ctx, sx - 2, 186 - hgt + 4, 2, 2, "#1c7a80");
        rect(ctx, sx + 3, 186 - hgt + 8, 2, 2, "#1c7a80");
      }
      // distant jelly/light shafts
      for (let i = 0; i < 4; i++) {
        const jx = 214 + i * 22;
        const jy = 66 + ((i * 17) % 34) + Math.round(Math.sin(time * 1.6 + i) * 3);
        rect(ctx, jx, jy, 8, 2, "#2a9cb5");
        rect(ctx, jx + 2, jy + 2, 4, 2, "#4cc9f0");
      }
    } else if (cfg.theme === "aurora") {
      // aurora ribbons and glass orrery rings
      for (let band = 0; band < 4; band++) {
        for (let x = 0; x < W; x += 2) {
          const y =
            58 +
            band * 15 +
            Math.round(
              Math.sin(time * 1.2 + x * 0.045 + band * 0.9) * 7 +
                Math.sin(time * 0.7 + x * 0.02) * 4
            );
          rect(ctx, x, y, 2, 2, band % 2 ? "#5ff0c4" : "#a98cff");
          if (x % 10 === 0) rect(ctx, x, y + 3, 1, 3, band % 2 ? "#2a9e85" : "#6650b8");
        }
      }
      const gx0 = W / 2;
      const gy0 = 150;
      for (let i = 0; i < 3; i++) {
        const rw = 34 + i * 16;
        const rh = 9 + i * 4;
        const bob = Math.round(Math.sin(time * 0.8 + i) * 3);
        for (let k = -rw; k <= rw; k += 2) {
          const yy = Math.round(Math.sqrt(Math.max(0, 1 - (k * k) / (rw * rw))) * rh);
          rect(ctx, gx0 + k, gy0 + bob - yy, 2, 1, "#27605e");
          rect(ctx, gx0 + k, gy0 + bob + rh, 2, 1, "#6ff0c8");
        }
      }
      for (let i = 0; i < 6; i++) {
        const gx = 22 + i * 54;
        rect(ctx, gx, 164, 3, 18, "#12384a");
        rect(ctx, gx + 1, 166, 1, 12, "#5ff0c4");
      }
    } else if (cfg.theme === "comet") {
      // comet trails and atelier windows
      for (let i = 0; i < 9; i++) {
        const ph = (time * (18 + i * 4) + i * 37) % 180;
        const sx = W - ((i * 53 + ph * 1.7) % (W + 80)) + 40;
        const sy = 34 + ((i * 29 + ph * 0.7) % 120);
        for (let t = 0; t < 7; t++) {
          rect(
            ctx,
            Math.round(sx + t * 4),
            Math.round(sy + t * 2),
            2,
            2,
            t < 2 ? "#fff0c4" : t < 4 ? "#ffd166" : "#7ff5df"
          );
        }
      }
      for (let i = 0; i < 4; i++) {
        const ax = 34 + i * 84;
        rect(ctx, ax, 150, 6, 28, "#38205c");
        rect(ctx, ax + 1, 152, 2, 22, "#ffd166");
        rect(ctx, ax - 8, 146, 22, 4, "#5a3a8a");
      }
      for (let i = 0; i < 12; i++) {
        const wx = 20 + i * 25;
        const wy = 92 + ((i * 17) % 42);
        rect(ctx, wx, wy, 6, 8, "#1c1036");
        rect(ctx, wx + 1, wy + 1, 4, 6, i % 2 ? "#ffd166" : "#7ff5df");
      }
    } else if (cfg.theme === "lumen") {
      // sphinx halo, wing arcs and pillars
      const lx = W / 2;
      const ly = 70;
      for (let r = 26; r <= 44; r += 6) {
        for (let a = 0; a < 16; a++) {
          const ang = time * 0.15 + (a * Math.PI) / 8;
          rect(
            ctx,
            Math.round(lx + Math.cos(ang) * r),
            Math.round(ly + Math.sin(ang) * r * 0.72),
            2,
            2,
            a % 2 ? "#ffe08a" : "#8fd8ff"
          );
        }
      }
      for (let i = 0; i < 3; i++) {
        rect(ctx, 40 + i * 120, 150, 12, 34, "#1c2a58");
        rect(ctx, 42 + i * 120, 152, 8, 30, "#28407a");
        rect(ctx, 44 + i * 120, 154, 4, 26, "#ffd166");
      }
      for (let i = 0; i < 2; i++) {
        const dir = i === 0 ? -1 : 1;
        for (let k = 0; k < 5; k++) {
          const wx = lx + dir * (40 + k * 10);
          rect(ctx, wx, 122 - k * 3, 18, 3, "#3a5a9c");
          rect(ctx, wx + 4, 119 - k * 3, 10, 2, "#8fd8ff");
        }
      }
    } else if (cfg.theme === "umbra") {
      // penumbra obelisks and drifting shadow shards
      for (let i = 0; i < 7; i++) {
        const ox = 16 + i * 46;
        const hgt = 26 + ((i * 17) % 32);
        rect(ctx, ox, 170 - hgt, 8, hgt, "#1c1734");
        rect(ctx, ox + 2, 170 - hgt + 4, 2, Math.max(4, hgt - 8), "#7462c8");
        fillDiamond(ctx, ox + 4, 170 - hgt - 4, 4, 5, "#b49cff", "#4c3b7c");
      }
      for (let i = 0; i < 14; i++) {
        const sx = (i * 61 + 23) % W;
        const sy = 36 + ((i * 37 + Math.floor(time * 12)) % 126);
        rect(ctx, sx, sy, 2, 3, i % 3 ? "#382d62" : "#8fc8ff");
      }
      for (let i = 0; i < 4; i++) {
        const cx = 30 + i * 84;
        const cy = 50 + ((i * 19) % 28);
        rect(ctx, cx, cy, 26, 2, "#28214a");
        rect(ctx, cx + 6, cy - 3, 14, 2, "#4c3b7c");
      }
    } else if (cfg.theme === "rematch") {
      // twin mirror pillars, shards and an eclipsed moon
      for (let i = 0; i < 8; i++) {
        const mx = 8 + i * 44;
        const hgt = 24 + ((i * 17) % 32);
        rect(ctx, mx, 176 - hgt, 5, hgt, "#1d4258");
        rect(ctx, mx + 1, 176 - hgt + 4, 3, Math.max(4, hgt - 10), i % 2 ? "#ffb0d0" : "#c4e8ff");
      }
      for (let i = 0; i < 16; i++) {
        const sx = (i * 57 + 13) % W;
        const sy = 42 + ((i * 31 + Math.floor(time * 9)) % 112);
        fillDiamond(ctx, sx, sy, 3, 5, i % 2 ? "#c4e8ff" : "#ff8fb0", i % 3 ? "#5a92b8" : "#1d4258");
      }
      const ex = W / 2;
      const ey = 56;
      fillDiamond(ctx, ex, ey, 16, 12, "#2a5c76", "#0d1c2a");
      rect(ctx, ex - 10, ey - 6, 20, 2, "#ffb8d8");
    } else if (cfg.theme === "eclipse") {
      // eclipsed sun with a glowing corona and the final spire skyline
      const ex = W / 2;
      const ey = 74;
      for (let a = 0; a < 24; a++) {
        const ang = (a * Math.PI) / 12 + time * 0.2;
        const r = a % 2 ? 32 : 28;
        rect(
          ctx,
          Math.round(ex + Math.cos(ang) * r * 1.25),
          Math.round(ey + Math.sin(ang) * r * 0.85),
          2,
          2,
          a % 2 ? "#ffd166" : "#ff9f6b"
        );
      }
      for (let dy = -18; dy <= 18; dy++) {
        const w = Math.round(Math.sqrt(Math.max(0, 18 * 18 - dy * dy)));
        rect(ctx, ex - w, ey + dy, w * 2, 1, dy < -6 ? "#3c1648" : "#180a26");
      }
      for (let i = 0; i < 4; i++) {
        const x = 40 + i * 82;
        const hgt = 30 + ((i * 13) % 24);
        rect(ctx, x, 176 - hgt, 10, hgt, "#281036");
        rect(ctx, x + 3, 176 - hgt + 4, 2, Math.max(4, hgt - 8), "#9a62d8");
        fillDiamond(ctx, x + 5, 176 - hgt - 4, 4, 6, "#ffd166", "#ff6bb0");
      }
      rect(ctx, ex - 5, 112, 10, 64, "#3c1648");
      rect(ctx, ex - 2, 118, 4, 54, "#ff6bb0");
      fillDiamond(ctx, ex, 106, 8, 10, "#ffd166", "#ff6bb0");
    } else {
      // constellations + ringed violet planet
      const constPoints = [
        [42, 44],
        [66, 56],
        [92, 48],
        [112, 68],
        [84, 82],
        [56, 74],
      ];
      for (let i = 0; i < constPoints.length; i++) {
        const a = constPoints[i];
        const b = constPoints[(i + 1) % constPoints.length];
        const steps = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
        for (let s = 0; s <= steps; s += 3) {
          const t = s / Math.max(1, steps);
          rect(
            ctx,
            Math.round(a[0] + (b[0] - a[0]) * t),
            Math.round(a[1] + (b[1] - a[1]) * t),
            1,
            1,
            "#4a4488"
          );
        }
        rect(ctx, a[0] - 1, a[1] - 1, 3, 3, "#ffe9a8");
      }
      // ringed planet
      const px = 266;
      const py = 52;
      const radius = 13;
      for (let dy = -radius; dy <= radius; dy++) {
        const w = Math.round(Math.sqrt(Math.max(0, radius * radius - dy * dy)));
        rect(ctx, px - w, py + dy, w * 2, 1, dy < -3 ? "#7a5cc4" : "#4a358f");
      }
      rect(ctx, px - 10, py - 2, 20, 1, "#c0a8ff");
      rect(ctx, px - 17, py + 5, 34, 2, "#9b86e8");
      rect(ctx, px - 14, py + 7, 28, 1, "#6a55c4");
    }
  };

  const drawSlab = (ctx) => {
    const g = cfg.geo;
    const d = driftOf();
    const cx = W / 2 + d.x;
    const cy = g.originY + (n - 1) * g.halfH + g.halfH + g.side + 2 + d.y;
    const hw = g.halfW * n + 2;
    const hh = g.halfH * n + 2;
    fillDiamond(ctx, cx, cy + 8, hw, hh, cfg.palette.slabShade);
    fillDiamond(ctx, cx, cy, hw, hh, cfg.palette.slab, cfg.palette.slabShade);
    // rim highlight
    for (let i = 0; i < 14; i++) {
      const yy = Math.round((i * hh) / 14);
      rect(ctx, cx - hw + i * 2, cy - hh + yy, 2, 1, cfg.palette.slabEdge);
    }
    // hanging crystal bits
    for (let i = 0; i < 5; i++) {
      const dx = cx - hw * 0.62 + i * (hw * 0.31);
      const len = 5 + ((i * 3) % 6);
      const top = cy + hh * 0.55 + (i % 2) * 6;
      rect(ctx, Math.round(dx), Math.round(top), 2, len, cfg.palette.slabUnder);
      rect(ctx, Math.round(dx), Math.round(top) + len, 2, 1, cfg.palette.panelEdge);
    }
  };

  const drawBottomPanel = (ctx) => {
    const pal = cfg.palette;
    rect(ctx, 0, PANEL_Y, W, H - PANEL_Y, pal.panel);
    rect(ctx, 0, PANEL_Y, W, 1, pal.panelLine);
    rect(ctx, 0, PANEL_Y + 1, W, 1, pal.panelEdge);

    drawTargetPreview(ctx);
    rect(ctx, 45, PANEL_Y + 5, 1, 40, pal.panelLine);

    const legend = cfg.trimUnlock
      ? `D-PAD HOPS  A TRIM  B PIN (${pinTokens}/${cfg.pinTokens})`
      : cfg.pinTokens
        ? `D-PAD HOPS  B PIN (${pinTokens}/${cfg.pinTokens})`
        : "D-PAD: DIAGONAL HOPS";
    text(ctx, legend, 52, 194, {
      color: pal.panelText,
      size: cfg.trimUnlock ? 6 : cfg.pinTokens ? 7 : 8,
      align: "left",
    });
    text(ctx, "U:NE  R:SE  D:SW  L:NW", 52, 207, {
      color: pal.panelDim,
      size: 7,
      align: "left",
    });

    const status = [];
    if (wildcard) status.push("WILD");
    if (shield > 0) status.push("SHIELD");
    if (multTimer > 0) status.push(`x2 ${Math.ceil(multTimer)}s`);
    if (hintTimer > 0) status.push(`HINT ${Math.ceil(hintTimer)}s`);
    if (status.length > 0) {
      text(ctx, status.join("  "), 52, 220, {
        color: pal.bannerAccent,
        size: 7,
        align: "left",
      });
    } else {
      text(ctx, "LAND SHIFTS NEARBY TILES", 52, 220, {
        color: pal.accent,
        size: 7,
        align: "left",
      });
    }

    text(ctx, `${cfg.world}-${cfg.stage} ${cfg.short}`, W - 8, 194, {
      color: pal.bannerAccent,
      size: 7,
      align: "right",
    });
    if (boss && boss.alive) {
      text(ctx, `${bossName()} ${boss.hp}HP`, W - 8, 206, {
        color: pal.accent,
        size: 7,
        align: "right",
      });
    } else if (boss && !boss.alive) {
      text(ctx, `${bossName()} GONE`, W - 8, 206, {
        color: pal.bannerAccent,
        size: 7,
        align: "right",
      });
    } else {
      text(ctx, `MATCH ${matched}/${total}`, W - 8, 206, {
        color: matched === total ? pal.bannerAccent : pal.panelText,
        size: 7,
        align: "right",
      });
    }

    // Move budget bar.
    const bx = 52;
    const bw = W - bx - 10;
    const denom = Math.max(budgetNow(), movesLeft, 1);
    const frac = Math.max(0, Math.min(1, movesLeft / denom));
    rect(ctx, bx, 232, bw, 3, pal.panelLine);
    rect(
      ctx,
      bx,
      232,
      Math.round(bw * frac),
      3,
      movesLeft <= 6 ? "#ff8a6b" : pal.bannerAccent
    );
  };

  const drawHud = (ctx) => {
    const pal = cfg.palette;
    rect(ctx, 0, 0, W, HUD_H, pal.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, pal.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, pal.hudEdge);
    text(ctx, `MOVES ${movesLeft}  LIVES ${lives}`, 6, 7, {
      color: movesLeft <= 6 ? "#ff9b7a" : pal.accent,
      size: 7,
      align: "left",
    });
    text(ctx, `MATCH ${matched}/${total}`, W / 2, 7, {
      color: matched === total ? pal.bannerAccent : pal.panelText,
      size: 8,
      align: "center",
    });
    const tagBits = `LV ${cfg.world}-${cfg.stage}${cycle > 1 ? ` CYCLE ${cycle}` : ""}`;
    text(ctx, tagBits, W - 6, 7, {
      color: cycle > 1 ? pal.bannerAccent : pal.panelDim,
      size: 7,
      align: "right",
    });
  };

  const drawNotice = (ctx) => {
    if (noticeTimer <= 0 || !noticeText || phase !== "play" || hitBeat) return;
    const tw = Math.ceil(noticeText.length * 4.9) + 12;
    const x = Math.max(4, Math.round(W / 2 - tw / 2));
    const y = 24;
    rect(ctx, x, y, Math.min(tw, W - 8), 13, cfg.palette.bannerBg);
    rect(ctx, x, y, Math.min(tw, W - 8), 1, cfg.palette.bannerEdge);
    rect(ctx, x, y + 12, Math.min(tw, W - 8), 1, cfg.palette.bannerEdge);
    text(ctx, noticeText, W / 2, y + 3, {
      color: noticeColor,
      size: 7,
      align: "center",
    });
  };

  const drawIntroBanner = (ctx) => {
    if (phase !== "play" || introTimer <= 0 || hitBeat) return;
    const pal = cfg.palette;
    const bx = 16;
    const bw = W - 32;
    const by = 27;
    const bh = cycle > 1 ? 52 : 42;
    rect(ctx, bx, by, bw, bh, pal.bannerBg);
    rect(ctx, bx, by, bw, 1, pal.bannerEdge);
    rect(ctx, bx, by + bh - 1, bw, 1, pal.bannerEdge);
    rect(ctx, bx, by, 1, bh, pal.bannerEdge);
    rect(ctx, bx + bw - 1, by, 1, bh, pal.bannerEdge);
    text(ctx, `${cfg.world}-${cfg.stage} ${cfg.name}`, W / 2, by + 4, {
      color: pal.bannerAccent,
      size: 10,
      align: "center",
    });
    text(ctx, cfg.introLines[0] || "", W / 2, by + 19, {
      color: pal.panelText,
      size: 7,
      align: "center",
    });
    text(ctx, cfg.introLines[1] || "", W / 2, by + 30, {
      color: pal.panelDim,
      size: 7,
      align: "center",
    });
    if (cycle > 1) {
      text(
        ctx,
        `CYCLE ${cycle}: BUDGET x${(1 / tuning.pressureMul).toFixed(2)}  BONUS x${tuning.bonusMul}`,
        W / 2,
        by + 41,
        {
          color: pal.accent,
          size: 7,
          align: "center",
        }
      );
    }
  };

  const drawCardFrame = (ctx, bx, by, bw, bh, edge, fill) => {
    rect(ctx, bx, by, bw, bh, fill);
    rect(ctx, bx, by, bw, 2, edge);
    rect(ctx, bx, by + bh - 2, bw, 2, edge);
    rect(ctx, bx, by, 2, bh, edge);
    rect(ctx, bx + bw - 2, by, 2, bh, edge);
  };

  const drawHitBeat = (ctx) => {
    if (!hitBeat) return;
    const pal = cfg.palette;
    const age = hitBeat.age || 0;
    const flash = Math.max(0, 1 - age / 0.22);
    if (flash > 0) {
      rect(ctx, 0, 0, W, H, `rgba(255,235,190,${Math.round(flash * 0.42 * 100) / 100})`);
    }
    const defeat = hitBeat.kind === "defeat";
    const life = hitBeat.kind === "life";
    const edge = defeat || life ? "#ff8a6b" : pal.bannerEdge;
    const bx = 24;
    const bw = W - 48;
    const by = 64;
    const bh = 104;
    rect(ctx, 0, 0, W, H, "rgba(4,5,16,0.34)");
    drawCardFrame(ctx, bx, by, bw, bh, edge, "rgba(8,7,20,0.9)");
    const title = defeat
      ? "OUT OF MOVES — MOSAIC DARK"
      : life
        ? `LIFE LOST — ${hitBeat.livesAfter} ${hitBeat.livesAfter === 1 ? "LIFE" : "LIVES"} LEFT`
        : `${hitBeat.cause}!`;
    text(ctx, title, W / 2, by + 9, {
      color: defeat || life ? "#ffb09a" : pal.bannerAccent,
      size: defeat ? 10 : 11,
      align: "center",
    });
    const causeLine = defeat
      ? `${hitBeat.cause} on ${cfg.name} — ${matched}/${total} tiles matched`
      : life
        ? `${hitBeat.cause}! Hue's glider scatters into prism sparks...`
        : `Cause: ${hitBeat.cause} — tiles scrambled, -1 move`;
    text(ctx, causeLine, W / 2, by + 31, {
      color: pal.panelText,
      size: 7,
      align: "center",
    });
    text(ctx, `LIVES ${hitBeat.livesAfter}  ·  MOVES ${movesLeft}  ·  SCORE ${score}`, W / 2, by + 48, {
      color: "#ffe066",
      size: 8,
      align: "center",
    });
    text(
      ctx,
      defeat
        ? "The floating mosaics dim beneath the clouds..."
        : life
          ? "Hue rekindles at the center with a fresh scramble."
          : "Hue steadies the glider and keeps hopping.",
      W / 2,
      by + 66,
      {
        color: pal.panelDim,
        size: 7,
        align: "center",
      }
    );
    const barW = Math.round((bw - 24) * Math.max(0, hitBeat.timer / hitBeat.duration));
    rect(ctx, bx + 12, by + 82, bw - 24, 3, pal.panelLine);
    rect(ctx, bx + 12, by + 82, barW, 3, edge);
    text(ctx, defeat ? "LAST LIGHT FADING..." : "HOLD ON...", W / 2, by + 90, {
      color: pal.panelDim,
      size: 6,
      align: "center",
    });
  };

  const drawBanner = (ctx) => {
    const pal = cfg.palette;
    if (phase === "complete" && completeBeat) {
      const bx = 20;
      const bw = W - 40;
      const by = 32;
      const bh = 160;
      const cb = completeBeat;
      rect(ctx, 0, 0, W, H, "rgba(4,5,16,0.42)");
      drawCardFrame(ctx, bx, by, bw, bh, pal.bannerEdge, "rgba(10,8,24,0.92)");
      text(ctx, cb.maxCycle ? "CYCLE 99 MASTERED!" : "FOUR WORLDS RESTORED!", W / 2, by + 8, {
        color: pal.bannerAccent,
        size: 13,
        align: "center",
      });
      text(ctx, "NYX, THE ECLIPSE REGENT, YIELDS THE ECLIPSE PRISM", W / 2, by + 25, {
        color: pal.accent,
        size: 7,
        align: "center",
      });
      for (let i = 0; i < ENDING_LINES.length; i++) {
        text(ctx, ENDING_LINES[i], W / 2, by + 39 + i * 10, {
          color: pal.panelText,
          size: 7,
          align: "center",
        });
      }
      text(ctx, `REWARD: +1 LIFE · SHIELD · WILD · PIN LIGHT · +${cb.bonusAwarded}`, W / 2, by + 75, {
        color: "#ffe066",
        size: 7,
        align: "center",
      });
      text(ctx, `SCORE ${cb.score}  ·  LIVES ${cb.lives}  ·  TIME ${Math.floor(cb.runTime)}s`, W / 2, by + 91, {
        color: pal.panelText,
        size: 8,
        align: "center",
      });
      const cycLine = cb.maxCycle
        ? "CYCLE 99 COMPLETE · THE ECLIPSE PRISM ETERNAL"
        : `CYCLE ${cb.cycle} COMPLETE · NEXT CYCLE ${cb.nextCycle}`;
      text(ctx, cycLine, W / 2, by + 109, {
        color: pal.bannerAccent,
        size: 9,
        align: "center",
      });
      text(
        ctx,
        cb.age >= cb.skipDelay ? "A / B: SKIP TO EPILOGUE" : "THE ECLIPSE PRISM GATHERS...",
        W / 2,
        by + 134,
        {
          color: pal.panelDim,
          size: 7,
          align: "center",
        }
      );
      const barW = Math.round((bw - 24) * Math.max(0, cb.timer / cb.duration));
      rect(ctx, bx + 12, by + 147, bw - 24, 3, pal.panelLine);
      rect(ctx, bx + 12, by + 147, barW, 3, pal.bannerAccent);
      return;
    }
    if (phase !== "clear") return;

    const world = clearKind === "world";
    const bx = 24;
    const bw = W - 48;
    const by = 42;
    const bh = 140;
    rect(ctx, 0, 0, W, H, "rgba(4,5,16,0.4)");
    drawCardFrame(ctx, bx, by, bw, bh, pal.bannerEdge, "rgba(10,8,24,0.92)");
    const title = world ? `WORLD ${cfg.world} CLEAR!` : "MOSAIC RESTORED!";
    text(ctx, title, W / 2, by + 7, {
      color: pal.bannerAccent,
      size: world ? 13 : 14,
      align: "center",
    });
    text(ctx, `${cfg.world}-${cfg.stage} ${cfg.name}`, W / 2, by + 24, {
      color: pal.panelText,
      size: 8,
      align: "center",
    });
    const lines = world
      ? WORLD_CLEAR_LINES[cfg.world - 1] || cfg.clearLines || []
      : [cfg.clearLines[0] || "", cfg.clearLines[1] || ""];
    for (let i = 0; i < lines.length; i++) {
      text(ctx, lines[i], W / 2, by + 39 + i * 10, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
    }
    text(
      ctx,
      `MATCH ${matched}/${total}  ·  MOVES ${movesLeft}  ·  +${clearBonusShown} BONUS`,
      W / 2,
      by + (world ? 74 : 64),
      {
        color: "#ffe066",
        size: 7,
        align: "center",
      }
    );
    text(ctx, `SCORE ${score}${cycle > 1 ? `  ·  CYCLE ${cycle}` : ""}`, W / 2, by + (world ? 88 : 78), {
      color: pal.panelText,
      size: 8,
      align: "center",
    });
    if (world && cfg.worldReward) {
      text(ctx, `WORLD REWARD: ${cfg.worldReward}`, W / 2, by + 100, {
        color: "#ffe066",
        size: 7,
        align: "center",
      });
    }
    const nextCfg = LEVELS[Math.min(LEVELS_COUNT - 1, level)];
    const nextLabel = nextCfg ? `${nextCfg.world}-${nextCfg.stage} ${nextCfg.name}` : "";
    text(ctx, world ? `NEXT WORLD: ${nextLabel}` : `NEXT: ${nextLabel}`, W / 2, by + (world ? 112 : 96), {
      color: pal.bannerAccent,
      size: 8,
      align: "center",
    });
    text(
      ctx,
      clearAge >= CLEAR_SKIP_DELAY ? "A / B: SKIP" : "CLEAR CARD...",
      W / 2,
      by + (world ? 122 : 120),
      {
        color: pal.panelDim,
        size: 7,
        align: "center",
      }
    );
    const barW = Math.round((bw - 24) * Math.max(0, clearTimer / Math.max(0.01, clearDuration)));
    rect(ctx, bx + 12, by + 132, bw - 24, 3, pal.panelLine);
    rect(ctx, bx + 12, by + 132, barW, 3, pal.bannerEdge);
  };

  const drawEndOverlay = (ctx) => {
    const pal = cfg.palette;
    if (state === "won") {
      const bx = 30;
      const bw = W - 60;
      const by = 48;
      const bh = 140;
      rect(ctx, 0, 0, W, H, "rgba(4,5,16,0.58)");
      rect(ctx, bx, by, bw, bh, pal.bannerBg);
      rect(ctx, bx, by, bw, 2, pal.bannerEdge);
      rect(ctx, bx, by + bh - 2, bw, 2, pal.bannerEdge);
      rect(ctx, bx, by, 2, bh, pal.bannerEdge);
      rect(ctx, bx + bw - 2, by, 2, bh, pal.bannerEdge);
      text(ctx, "FOUR WORLDS RESTORED!", W / 2, by + 10, {
        color: pal.bannerAccent,
        size: 14,
        align: "center",
      });
      for (let i = 0; i < ENDING_LINES.length; i++) {
        text(ctx, ENDING_LINES[i], W / 2, by + 34 + i * 12, {
          color: pal.panelText,
          size: 7,
          align: "center",
        });
      }
      text(ctx, `FINAL SCORE ${score}${cycle > 1 ? ` · CYCLE ${cycle}` : ""}`, W / 2, by + 78, {
        color: "#ffe066",
        size: 10,
        align: "center",
      });
      text(
        ctx,
        cycle >= 99
          ? "All cycles mastered. Hue's prism light is eternal."
          : `Cycle ${cycle} cleared · Cycle ${nextCycle(cycle)} awaits on retry.`,
        W / 2,
        by + 102,
        {
          color: pal.bannerAccent,
          size: 7,
          align: "center",
        }
      );
      text(ctx, "THANK YOU FOR PLAYING", W / 2, by + 118, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
    } else if (state === "over") {
      const bx = 34;
      const bw = W - 68;
      const by = 66;
      const bh = 108;
      rect(ctx, 0, 0, W, H, "rgba(4,5,16,0.62)");
      rect(ctx, bx, by, bw, bh, pal.bannerBg);
      rect(ctx, bx, by, bw, 2, "#ff8a6b");
      rect(ctx, bx, by + bh - 2, bw, 2, "#ff8a6b");
      rect(ctx, bx, by, 2, bh, "#ff8a6b");
      rect(ctx, bx + bw - 2, by, 2, bh, "#ff8a6b");
      text(ctx, "OUT OF MOVES", W / 2, by + 10, {
        color: "#ff9b7a",
        size: 13,
        align: "center",
      });
      text(ctx, `${cfg.world}-${cfg.stage} ${cfg.name} — ${matched}/${total} RESTORED`, W / 2, by + 32, {
        color: pal.panelText,
        size: 7,
        align: "center",
      });
      text(ctx, "The mosaic slipped out of balance.", W / 2, by + 50, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
      text(ctx, "Line up the target before moves run out.", W / 2, by + 62, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
      text(ctx, `SCORE ${score}`, W / 2, by + 82, {
        color: "#ffe066",
        size: 9,
        align: "center",
      });
    }
  };

  const renderWorld = (ctx) => {
    clear(ctx, cfg.palette.hudBg);
    drawSkyTheme(ctx, animTime);
    drawSlab(ctx);

    for (let sum = 0; sum <= 2 * (n - 1); sum++) {
      for (let c = 0; c < n; c++) {
        const r = sum - c;
        if (r < 0 || r >= n) continue;
        drawTile(ctx, c, r);
      }
    }

    for (const p of pickups) {
      if (!isHazard(p.c, p.r)) drawPickup(ctx, p);
    }
    for (const b of blotches) drawBlotch(ctx, b);
    if (boss && boss.alive) drawBoss(ctx, boss);

    drawHintOverlay(ctx);
    drawPlayer(ctx);

    for (const p of particles) {
      const size = p.life < 0.12 ? 1 : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), size, size, p.color);
    }
    for (const f of floaters) {
      text(ctx, f.text, f.x, f.y, {
        color: f.color,
        size: 7,
        align: "center",
      });
    }

    drawBottomPanel(ctx);
    drawHud(ctx);
    drawNotice(ctx);
    drawIntroBanner(ctx);
    drawBanner(ctx);
    drawHitBeat(ctx);
    if (state === "won" || state === "over") {
      drawEndOverlay(ctx);
    }
  };

  const drawTitleMosaic = (ctx, cx, cy, time) => {
    const g = { halfW: 12, halfH: 7, side: 4 };
    const tiles = [
      [0, 0, 0],
      [1, 0, 1],
      [0, 1, 1],
      [1, 1, 2],
      [2, 0, 2],
      [0, 2, 0],
      [1, 2, 1],
      [2, 2, 2],
      [2, 1, 0],
    ];
    const pal = LEVELS[1].tiles;
    for (let sum = 0; sum <= 4; sum++) {
      for (let c = 0; c < 3; c++) {
        const r = sum - c;
        if (r < 0 || r > 2) continue;
        const idx = r * 3 + c;
        const col = tiles[idx]?.[2] ?? 0;
        const def = pal[col] || pal[0];
        const x = cx + (c - r) * g.halfW;
        const y = cy + (c + r) * g.halfH;
        fillDiamond(ctx, x, y + g.side, g.halfW - 1, g.halfH - 1, def.side, def.dark);
        fillDiamond(ctx, x, y, g.halfW - 1, g.halfH - 1, def.top);
        const pulse = Math.floor(time * 2 + c + r) % 2 === 0;
        rect(ctx, x - 1, y - 1, 2, 2, pulse ? def.light : "#fffbe6");
      }
    }
    // little floating shards
    rect(ctx, cx - 45, cy + 15, 3, 2, "#ffd166");
    rect(ctx, cx + 43, cy + 9, 2, 3, "#7ff5df");
  };

  const drawTitleLogo = (ctx, time) => {
    const cx = W / 2;
    const pulse = Math.floor(time * 2.5) % 2 === 0;
    // prism crest above the lettering
    const crestY = 16 + Math.round(Math.sin(time * 2) * 1);
    fillDiamond(ctx, cx, crestY, 10, 7, "#ff7ad9", "#6cc8ff");
    rect(ctx, cx - 1, crestY - 3, 2, 6, "#ffe066");
    rect(ctx, cx - 4, crestY - 1, 8, 2, "#fffbe6");

    // layered rainbow-shadow logo lettering
    const layers = [
      { text: "PRISM", y: 24, size: 27, colors: ["#7b2e8f", "#2b6f9c", "#ff6b8a", "#ffd166"] },
      { text: "HOPPER", y: 50, size: 27, colors: ["#7b2e8f", "#2b6f9c", "#35d4c2", "#fffbe6"] },
    ];
    for (const layer of layers) {
      text(ctx, layer.text, cx + 2, layer.y + 2, {
        color: "#05040f",
        size: layer.size,
        align: "center",
      });
      text(ctx, layer.text, cx - 2, layer.y, {
        color: layer.colors[0],
        size: layer.size,
        align: "center",
      });
      text(ctx, layer.text, cx, layer.y - 2, {
        color: layer.colors[1],
        size: layer.size,
        align: "center",
      });
      text(ctx, layer.text, cx, layer.y, {
        color: layer.colors[2],
        size: layer.size,
        align: "center",
      });
      text(ctx, layer.text, cx - 1, layer.y - 1, {
        color: layer.colors[3],
        size: layer.size,
        align: "center",
      });
      // prism glints on the corners
      const half = layer.text.length * layer.size * 0.31;
      rect(ctx, Math.round(cx - half - 12), layer.y + 4, 2, 2, pulse ? "#fffbe6" : "#ffd166");
      rect(ctx, Math.round(cx + half + 10), layer.y + 12, 2, 2, pulse ? "#ffd166" : "#fffbe6");
    }
  };

  const drawTierSelector = (ctx, y) => {
    const gap = 4;
    const bw = 70;
    const bh = 28;
    const x0 = Math.round((W - (TIERS.length * bw + (TIERS.length - 1) * gap)) / 2);
    for (let i = 0; i < TIERS.length; i += 1) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, progressState);
      const cleared = progressState.cleared.includes(key);
      const selected = key === selectedTierKey;
      const bx = x0 + i * (bw + gap);
      const bg = selected ? "#2e244e" : "#0c0820";
      const edge = selected ? "#c4a8ff" : unlocked ? "#47539a" : "#3a2c4a";
      rect(ctx, bx, y, bw, bh, bg);
      rect(ctx, bx, y, bw, selected ? 2 : 1, edge);
      rect(ctx, bx, y + bh - (selected ? 2 : 1), bw, selected ? 2 : 1, edge);
      if (selected) {
        rect(ctx, bx, y, 1, bh, edge);
        rect(ctx, bx + bw - 1, y, 1, bh, edge);
      }
      const nameColor = selected ? "#fff3b0" : unlocked ? "#e4dcff" : "#6b638a";
      text(ctx, tier.name, bx + bw / 2, y + 3, {
        color: nameColor,
        size: 8,
        align: "center",
      });
      if (!unlocked) {
        text(ctx, "LOCKED", bx + bw / 2, y + 14, {
          color: "#ff8a9a",
          size: 7,
          align: "center",
        });
        continue;
      }
      if (key === "ascend") {
        const next = ascendStartCycle(progressState);
        text(ctx, `NEXT C${next}`, bx + bw / 2, y + 12, {
          color: selected ? "#ffd166" : "#7fe9e0",
          size: 7,
          align: "center",
        });
        const best =
          progressState.highestAscend > 0
            ? `BEST ${progressState.highestAscend}`
            : "BEST -";
        text(ctx, best, bx + bw / 2, y + 20, {
          color: "#b8c4ff",
          size: 6,
          align: "center",
        });
      } else {
        text(ctx, cleared ? "★ CLEAR" : "OPEN", bx + bw / 2, y + 12, {
          color: cleared ? "#ffd166" : "#7fe9e0",
          size: 7,
          align: "center",
        });
        const best = progressState.bestByTier[key];
        if (best) {
          text(ctx, `BEST ${best.score}`, bx + bw / 2, y + 20, {
            color: "#b8c4ff",
            size: 6,
            align: "center",
          });
        }
      }
    }
  };

  const renderTitle = (ctx) => {
    const time = animTime;
    // dusk-to-dawn sky
    const sky = ["#08051c", "#120a2e", "#241040", "#3d1650", "#642350", "#943a55"];
    for (let i = 0; i < 6; i++) {
      rect(ctx, 0, Math.floor((i * H) / 6), W, Math.ceil(H / 6) + 1, sky[i]);
    }
    for (let i = 0; i < 70; i++) {
      const sx = (i * 47 + 11) % W;
      const sy = (i * 29 + 5) % 190;
      const tw = Math.floor(time * 2 + i * 0.6) % 4 === 0;
      rect(
        ctx,
        sx,
        sy,
        tw ? 2 : 1,
        tw ? 2 : 1,
        i % 7 === 0 ? "#ffd166" : i % 5 === 0 ? "#7fe9e0" : tw ? "#fff6e0" : "#6f6aa8"
      );
    }
    // faint horizon bands
    rect(ctx, 0, 150, W, 2, "#ff8f6b");
    rect(ctx, 0, 156, W, 1, "#ffb07a");
    rect(ctx, 0, 196, W, 44, "rgba(10,6,26,0.55)");

    // background mini floating mosaics
    drawTitleMosaic(ctx, 44, 58, time + 1);
    drawTitleMosaic(ctx, 278, 62, time + 2);

    drawTitleLogo(ctx, time);

    text(ctx, "HUE AND THE FLOATING MOSAICS", W / 2, 80, {
      color: "#9ff5ea",
      size: 8,
      align: "center",
    });

    for (let i = 0; i < TITLE_STORY.length; i++) {
      text(ctx, TITLE_STORY[i], W / 2, 90 + i * 10, {
        color: "#e4dcff",
        size: 7,
        align: "center",
      });
    }

    const titleCycle = titleCycleNow();
    drawTierSelector(ctx, 120);
    text(ctx, `TIER ${tierLabelForCycle(titleCycle)} · CYCLE ${titleCycle}`, W / 2, 151, {
      color: "#ffe9a6",
      size: 7,
      align: "center",
    });

    // Hue hopping between a row of floating prism tiles
    const hopT = (Math.sin(time * 1.7) + 1) / 2;
    const tileXs = [96, 136, 176, 216];
    const tileCols = [0, 1, 2, 1];
    for (let i = 0; i < tileXs.length; i++) {
      const tx = tileXs[i];
      const ty = 166 + Math.round(Math.sin(time * 2 + i * 0.8) * 1);
      const def = LEVELS[0].tiles[tileCols[i]];
      fillDiamond(ctx, tx, ty + 3, 15, 6, def.side, def.dark);
      fillDiamond(ctx, tx, ty, 15, 6, def.top);
      rect(ctx, tx - 8, ty - 1, 8, 2, def.light);
      const glint = Math.floor(time * 3 + i) % 2 === 0;
      rect(ctx, tx - 1, ty - 1, 2, 2, glint ? "#fffbe6" : def.light);
    }
    const seg = hopT * (tileXs.length - 1);
    const segIdx = Math.min(tileXs.length - 2, Math.floor(seg));
    const localT = seg - segIdx;
    const hx = tileXs[segIdx] + (tileXs[segIdx + 1] - tileXs[segIdx]) * localT;
    const hyBase = 168;
    const hopArc = -Math.sin(Math.PI * localT) * 7;
    const sprY = Math.round(hyBase + hopArc) - 11;
    rect(ctx, Math.round(hx) - 5, hyBase, 10, 1, "rgba(6,8,22,0.5)");
    drawSpriteScaled(ctx, SPR_HOPPER, PAL_HOPPER, Math.round(hx) - 5, sprY, 1);
    if (localT > 0.35 && localT < 0.65) {
      rect(ctx, Math.round(hx) - 8, sprY + 4, 2, 2, "#a5f7ec");
      rect(ctx, Math.round(hx) + 6, sprY + 4, 2, 2, "#a5f7ec");
    }

    if (titleCycle > 1) {
      text(ctx, `CYCLE ${titleCycle}`, 10, 10, {
        color: "#ffd166",
        size: 8,
        align: "left",
      });
    }

    // controls strip
    rect(ctx, 30, 178, W - 60, 14, "rgba(8,6,24,0.8)");
    rect(ctx, 30, 178, W - 60, 1, "#47539a");
    rect(ctx, 30, 191, W - 60, 1, "#47539a");
    text(ctx, "D-PAD HOPS  A TRIM  B PIN  START PAUSE", W / 2, 181, {
      color: "#d8e0ff",
      size: 7,
      align: "center",
    });

    const promptBlink = Math.floor(time * 2.4) % 2 === 0;
    if (titleCheckpoint) {
      const cpCfg = LEVELS[Math.max(0, Math.min(LEVELS_COUNT - 1, titleCheckpoint.level - 1))];
      const contSel =
        titleChoice === "continue" && selectedTierKey === checkpointTierKey();
      rect(ctx, 16, 196, 140, 16, contSel ? "#2e244e" : "#101a30");
      rect(ctx, 16, 196, 140, 1, contSel ? "#c4a8ff" : "#2e4a72");
      rect(ctx, 16, 211, 140, 1, contSel ? "#c4a8ff" : "#2e4a72");
      rect(ctx, 164, 196, 140, 16, !contSel ? "#2e244e" : "#101a30");
      rect(ctx, 164, 196, 140, 1, !contSel ? "#c4a8ff" : "#2e4a72");
      rect(ctx, 164, 211, 140, 1, !contSel ? "#c4a8ff" : "#2e4a72");
      text(
        ctx,
        `CONTINUE ${cpCfg.world}-${cpCfg.stage}${titleCheckpoint.cycle > 1 ? ` C${titleCheckpoint.cycle}` : ""}`,
        86,
        200,
        {
          color: contSel ? "#e4dcff" : "#7f8fb8",
          size: 8,
          align: "center",
        }
      );
      text(ctx, `NEW RUN C${titleCycle}`, 234, 200, {
        color: !contSel ? "#e4dcff" : "#7f8fb8",
        size: 8,
        align: "center",
      });
      text(ctx, "LEFT/RIGHT TIER  ·  UP/DOWN MENU  ·  A / START", W / 2, 216, {
        color: promptBlink ? "#ffe9a6" : "#c4a8ff",
        size: 7,
        align: "center",
      });
      text(ctx, "TWELVE MOSAICS  ·  FOUR WORLDS  ·  ENDLESS CYCLES", W / 2, 232, {
        color: "#8f86c8",
        size: 6,
        align: "center",
      });
    } else {
      text(ctx, "PRESS A / START", W / 2 + 2, 203 + 2, {
        color: "#05040f",
        size: 14,
        align: "center",
      });
      text(ctx, "PRESS A / START", W / 2, 203, {
        color: promptBlink ? "#3b1550" : "#14524e",
        size: 14,
        align: "center",
      });
      text(ctx, "PRESS A / START", W / 2, 202, {
        color: promptBlink ? "#ffe27a" : "#9ff5ea",
        size: 14,
        align: "center",
      });
      text(ctx, "LEFT/RIGHT: SELECT TIER", W / 2, 222, {
        color: "#ffe9a6",
        size: 7,
        align: "center",
      });
      text(ctx, "TWELVE MOSAICS  ·  FOUR WORLDS  ·  ENDLESS CYCLES", W / 2, 232, {
        color: "#8f86c8",
        size: 6,
        align: "center",
      });
    }
  };

  const render = (ctx, alpha) => {
    void alpha;
    if (!ctx) return;
    if (state === "title") renderTitle(ctx);
    else renderWorld(ctx);
  };

  const titleCycleNow = () => {
    if (
      titleCheckpoint &&
      titleChoice === "continue" &&
      selectedTierKey === checkpointTierKey()
    ) {
      return normalizeCycle(titleCheckpoint.cycle, 1);
    }
    return normalizeCycle(tierCycleFor(selectedTierKey), 1);
  };

  const getState = () => {
    const continuing =
      titleCheckpoint &&
      titleChoice === "continue" &&
      selectedTierKey === checkpointTierKey();
    const displayLevel =
      state === "title" ? (continuing ? titleCheckpoint.level : 1) : level;
    const dCfg = LEVELS[Math.max(0, Math.min(LEVELS_COUNT - 1, displayLevel - 1))] || LEVELS[0];
    const shownCycle = state === "title" ? titleCycleNow() : normalizeCycle(cycle, 1);
    const shownTierKey = tierKeyForCycle(shownCycle);
    let label;
    if (state === "title") {
      if (continuing) {
        label = `CONTINUE ${dCfg.world}-${dCfg.stage}`;
      } else if (titleCheckpoint) {
        label = "NEW RUN 1-1";
      } else {
        label = "PRESS A / START";
      }
    } else if (state === "won") {
      label = "COMPLETE";
    } else if (state === "over") {
      label = "SCRAMBLED";
    } else if (phase === "complete") {
      label = "CAMPAIGN COMPLETE";
    } else if (phase === "clear") {
      label = clearKind === "world" ? `WORLD ${cfg.world} CLEAR` : "STAGE CLEAR";
    } else if (hitBeat) {
      label = hitBeat.kind === "defeat" ? "LAST LIGHT" : "IMPACT";
    } else {
      label = `MOVES ${movesLeft}`;
    }
    return {
      state,
      score,
      level: displayLevel,
      levels: LEVELS_COUNT,
      world: dCfg.world,
      stage: dCfg.stage,
      worldName: dCfg.worldName,
      stageName: dCfg.stageName,
      cycle: shownCycle,
      tier: shownTierKey,
      tierKey: shownTierKey,
      lives: state === "title" && !continuing ? START_LIVES : lives,
      time: Math.floor(runTime),
      label,
      message: state === "won" || state === "over" ? message : "",
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won") {
      if (nextCycleCheckpoint) return { ...nextCycleCheckpoint };
      return {
        v: CHECKPOINT_VERSION,
        seed: seedValue,
        level: 1,
        world: LEVELS[0].world,
        stage: LEVELS[0].stage,
        cycle: nextCycle(cycle),
        score: 0,
        lives: START_LIVES,
      };
    }
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  };

  const getDebugState = () => ({
    state,
    phase,
    level,
    world: cfg.world,
    stage: cfg.stage,
    cycle,
    tuning: {
      enemyHpMul: tuning.enemyHpMul,
      pressureMul: tuning.pressureMul,
      bonusMul: tuning.bonusMul,
      scoreMul: tuning.scoreMul,
    },
    score,
    lives,
    movesLeft,
    matched,
    total,
    n,
    wildcard,
    shield,
    multTimer,
    hintTimer,
    colors: colors.slice(),
    target: target.slice(),
    player: { c: player.c, r: player.r },
    hop: { active: hop.active, toC: hop.toC, toR: hop.toR, t: hop.t },
    pinned: Array.from(pinned),
    pinTokens,
    hazards: Array.from(hazardSet),
    pulses: pulseTiles.map((p) => ({ c: p.c, r: p.r, kind: p.kind, timer: p.timer, interval: p.interval })),
    blotches: blotches.map((b) => ({ c: b.c, r: b.r, moveEvery: b.moveEvery })),
    trimUnlocked: !!cfg.trimUnlock,
    boss: boss
      ? {
          c: boss.c,
          r: boss.r,
          hp: boss.hp,
          maxHp: boss.maxHp,
          alive: boss.alive,
          moveEvery: boss.moveEvery,
          tier: boss.tier || 1,
          maxTier: boss.maxTier || 1,
          yieldOnMosaic: !!(cfg.boss && cfg.boss.yieldOnMosaic),
        }
      : null,
    pickups: pickups.map((p) => ({ c: p.c, r: p.r, type: p.type })),
    scramblePath: scramblePath.map((p) => ({ c: p.c, r: p.r })),
    clearKind,
    clearAge,
    clearTimer,
    clearDuration,
    hitBeat: hitBeat ? { ...hitBeat, tile: hitBeat.tile ? { ...hitBeat.tile } : null } : null,
    completeBeat: completeBeat ? { ...completeBeat } : null,
    introTimer,
    message,
  });

  reset(seed, { checkpoint, progress });
  return { reset, startRun, update, render, getState, getCheckpoint, getDebugState };
}
