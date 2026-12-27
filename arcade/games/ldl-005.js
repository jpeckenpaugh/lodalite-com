// LDL-005 Circuit Crawler — data-spark Amp in the mainframe.
// Wave 3 full campaign (12 stages, 4 worlds): MAINFRAME GRID, DARK SUBNET,
// MIRROR BACKPLANE, and ROOT VAULT.
// Controls: D-pad steer, A Surge, B Anchor (World 2 mastery verb: holds the
// current and pulses nearby firewall packets), X Link (World 3 mastery verb:
// remotely links the active terminal).
// Wave 3.1: Cycle progression (1-99) scales terminal quotas, enemy pressure,
// bonuses, and score; stage seeds mix the cycle.
// Wave 3.2: Crash/defeat/clear/world-clear/completion beats keep the playfield
// visible and are deterministic and skippable where appropriate.
// Original pixel-art cartridge. Pure module: no DOM/timers/storage/random.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { beep } from "../engine/audio.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  MAX_CYCLE,
  TIERS,
  TIER_KEYS,
  normalizeTierKey,
  tierKeyForCycle,
  tierLabelForCycle,
  standardTierCycle,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  ascendStartCycle,
} from "../engine/progression.js";

const W = 320;
const H = 240;
const GRID = 12;
const COLS = 24;
const ROWS = 16;
const OX = 16;
const OY = 36;
const FIELD_W = COLS * GRID;
const FIELD_H = ROWS * GRID;

const SURGE_MULT = 1.75;
const SURGE_TIME = 2.2;
const SURGE_COOLDOWN = 5.0;
const SLOW_TIME = 5.0;
const X2_TIME = 8.0;
const TURBO_TIME = 4.0;
const TURBO_FACTOR = 1.25;
const PICKUP_LIFE = 9.0;
const MAX_LIVES = 4;
const START_LIVES = 3;
const MAX_ENEMIES = 6;
const LEVELS_TOTAL = 12;
const WORLD_COUNT = 4;
const CHECKPOINT_VERSION = 1;
const MAX_QUOTA = 120;
const ANCHOR_TIME = 1.0;
const ANCHOR_COOLDOWN = 3.2;
const ANCHOR_RADIUS = 3;
const ANCHOR_STUN_TIME = 1.8;
const ANCHOR_FLASH = 0.35;
const LINK_COOLDOWN = 12.0;
const LINK_BEAM_TIME = 0.35;
// Transition beat timings (seconds). Gameplay freezes while a beat is active.
const INTRO_TIME = 2.3;
const INTRO_SKIP_DELAY = 0.35;
const STAGE_CLEAR_TIME = 2.5;
const WORLD_CLEAR_TIME = 3.0;
const CLEAR_SKIP_DELAY = 0.45;
const COMPLETE_BEAT_TIME = 3.5;
const COMPLETE_SKIP_DELAY = 0.8;
const CRASH_BEAT_TIME = 0.95;
const DEFEAT_BEAT_TIME = 1.8;

const WORLD1_NAME = "MAINFRAME GRID";
const WORLD2_NAME = "DARK SUBNET";
const WORLD3_NAME = "MIRROR BACKPLANE";
const WORLD4_NAME = "ROOT VAULT";
const FINAL_BOSS_NAME = "THE ROOT ARCHON";
const STAGE_SEED_MIX = 0x9e3779b9;
const CYCLE_OVERRIDES = Object.freeze({});
const tuningFor = (cycleValue) => cycleTuning(cycleValue, CYCLE_OVERRIDES);
const fmtMul = (value) => {
  const n = Math.round(Number(value) * 100) / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
};
function stageSeed(runSeed, lvl) {
  let s = Number(runSeed);
  if (!Number.isFinite(s)) s = 1;
  let h = (Math.floor(s) >>> 0) ^ Math.imul(lvl | 0, STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

const AMP_ROWS = [
  "....CCCC....",
  "..CCWWWWCC..",
  ".CWWGGGGWWC.",
  "CWWGGGGGGWWC",
  "CWWGGGGGGWWC",
  ".CWWGGGGWWC.",
  "..CCWWWWCC..",
  "....CCCC....",
];

const AMP_PALETTE = {
  C: "#3cffb8",
  W: "#e8fff8",
  G: "#19a873",
};

const WORLD3_PAL = {
  bg: "#070b1a",
  field: "#0b1228",
  gridMinor: "#101a36",
  gridMajor: "#182748",
  node: "#28426e",
  border: "#3a5f9c",
  borderHi: "#7df9ff",
  wallFill: "#172447",
  wallEdge: "#6f9cff",
  wallHi: "#d7e6ff",
  gateFill: "#3a2410",
  gateEdge: "#ffb347",
  gateHi: "#fff3b0",
  boss: "#ff2a6d",
  bossHot: "#ffd166",
  snakeA: "#5ff5e0",
  snakeB: "#8ff9ff",
  snakeInner: "#e0fffb",
  snakeHead: "#ffffff",
  snakeRim: "#26b9b0",
  surgeA: "#ffb347",
  surgeB: "#ffd166",
  surgeInner: "#ffe29a",
  surgeHead: "#fff6c9",
  surgeRim: "#ff9f1c",
  termDone: "#16294a",
  termDoneHi: "#7df9ff",
  termDoneCore: "#e0ffff",
  termActiveRim: "#4a2a12",
  termActive: "#ff9a3c",
  termActiveMid: "#ffe66d",
  termActiveCore: "#fffbe0",
  termBracket: "#fff3b0",
  termDim: "#101a36",
  termDimMid: "#20345c",
  termDimDot: "#3e5f93",
  particle: ["#7df9ff", "#ffd166", "#ffffff"],
  hudText: "#c8f7ff",
  hudDim: "#8fb7cf",
  hudBg: "#0b1a2e",
  panel: "#08111f",
};

const WORLD4_PAL = {
  bg: "#140508",
  field: "#20080d",
  gridMinor: "#321016",
  gridMajor: "#4a1620",
  node: "#6e2430",
  border: "#9c3340",
  borderHi: "#ffcf6b",
  wallFill: "#3a141a",
  wallEdge: "#ff6b4a",
  wallHi: "#ffd0b0",
  gateFill: "#3a2a0a",
  gateEdge: "#ffd166",
  gateHi: "#fff7c2",
  boss: "#ff2a3d",
  bossHot: "#ffd166",
  snakeA: "#ffd166",
  snakeB: "#ffe29a",
  snakeInner: "#fff8dc",
  snakeHead: "#ffffff",
  snakeRim: "#c98a1e",
  surgeA: "#5ff5e0",
  surgeB: "#8ff9ff",
  surgeInner: "#d6fffb",
  surgeHead: "#ffffff",
  surgeRim: "#22b8b0",
  termDone: "#3a141a",
  termDoneHi: "#ffcf6b",
  termDoneCore: "#fff4d6",
  termActiveRim: "#4a1220",
  termActive: "#ff4f7d",
  termActiveMid: "#ff9ab0",
  termActiveCore: "#fff0f4",
  termBracket: "#ffffff",
  termDim: "#20080d",
  termDimMid: "#42161e",
  termDimDot: "#762a34",
  particle: ["#ffd166", "#ff4f7d", "#ffffff"],
  hudText: "#ffe0b8",
  hudDim: "#d9a98a",
  hudBg: "#2a0c12",
  panel: "#1a060a",
};

const LEVELS = [
  {
    name: "BOOT SECTOR",
    subtitle: "COLD BOOT GRID",
    world: 1,
    stage: 1,
    worldName: WORLD1_NAME,
    stageName: "BOOT SECTOR",
    quota: 6,
    grow: 2,
    moveInterval: 0.145,
    pickupFirst: 2.1,
    pickupEvery: 5.4,
    walls: [],
    gates: [],
    boss: null,
    enemies: [],
    introLines: [
      "AMP BOOTS IN THE COLD GRID.",
      "LINK 6 TERMINALS TO WAKE THE BUS.",
    ],
    clearLine: "BOOT TRACE CLEAN",
    clearStory: "Boot Sector wakes; Amp routes the first clean trace through the grid.",
    pal: {
      bg: "#04110d",
      field: "#071c16",
      gridMinor: "#0a241d",
      gridMajor: "#0e2f26",
      node: "#15443a",
      border: "#1b5e4c",
      borderHi: "#3cffb8",
      wallFill: "#0f3d32",
      wallEdge: "#2ee6a0",
      wallHi: "#9dffdc",
      gateFill: "#4a3509",
      gateEdge: "#ffb347",
      gateHi: "#fff3b0",
      boss: "#ff2a3d",
      bossHot: "#ffd166",
      snakeA: "#23c78a",
      snakeB: "#2ee6a0",
      snakeInner: "#67ffd3",
      snakeHead: "#e8fff8",
      snakeRim: "#19a873",
      surgeA: "#ffb347",
      surgeB: "#ffd166",
      surgeInner: "#ffe29a",
      surgeHead: "#fff6c9",
      surgeRim: "#ff9f1c",
      termDone: "#0f3d32",
      termDoneHi: "#2ee6a0",
      termDoneCore: "#9dffdc",
      termActiveRim: "#4a3509",
      termActive: "#ff8a2a",
      termActiveMid: "#ffe66d",
      termActiveCore: "#fffbe0",
      termBracket: "#fff3b0",
      termDim: "#0e3330",
      termDimMid: "#1c5c55",
      termDimDot: "#2b8c7f",
      particle: ["#ffe66d", "#7dffcf", "#ffffff"],
      hudText: "#7dffcf",
      hudDim: "#8fc9b7",
      hudBg: "#0d2a22",
      panel: "#0a2a22",
    },
  },
  {
    name: "RELAY MAZE",
    subtitle: "SWITCHBACK BUS",
    world: 1,
    stage: 2,
    worldName: WORLD1_NAME,
    stageName: "RELAY MAZE",
    quota: 8,
    grow: 2,
    moveInterval: 0.125,
    pickupFirst: 1.9,
    pickupEvery: 4.9,
    walls: [
      { x: 3, y: 2, w: 4, h: 2 },
      { x: 10, y: 2, w: 4, h: 2 },
      { x: 17, y: 2, w: 4, h: 2 },
      { x: 3, y: 5, w: 3, h: 2 },
      { x: 6, y: 5, w: 2, h: 3 },
      { x: 15, y: 5, w: 2, h: 3 },
      { x: 17, y: 5, w: 4, h: 2 },
      { x: 2, y: 10, w: 5, h: 2 },
      { x: 10, y: 10, w: 4, h: 2 },
      { x: 17, y: 10, w: 4, h: 2 },
      { x: 6, y: 13, w: 2, h: 2 },
      { x: 15, y: 13, w: 2, h: 2 },
    ],
    gates: [
      { x: 8, y: 8, unlock: 2 },
      { x: 12, y: 5, unlock: 1 },
      { x: 12, y: 13, unlock: 4 },
    ],
    boss: null,
    enemies: [
      { kind: "sweeper", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.72 },
      { kind: "sweeper", x: 12, y: 14, dir: { x: 1, y: 0 }, interval: 0.82 },
      { kind: "hunter", x: 19, y: 13, dir: { x: -1, y: 0 }, interval: 0.62 },
    ],
    introLines: [
      "RELAY WALLS AND LOCKED GATES BLOCK THE BUS.",
      "LINK 8 TERMINALS — DODGE PATROLLING FIREWALLS.",
    ],
    clearLine: "RELAY PATH OPEN",
    clearStory: "Relay Maze opens; Amp threads the switchback bus past the firewall sweep.",
    pal: {
      bg: "#050b1a",
      field: "#08152e",
      gridMinor: "#0c1f3f",
      gridMajor: "#12305c",
      node: "#1a4a7a",
      border: "#1e4f88",
      borderHi: "#58d6ff",
      wallFill: "#122552",
      wallEdge: "#4a7dff",
      wallHi: "#a9c7ff",
      gateFill: "#3d2408",
      gateEdge: "#ff8a2a",
      gateHi: "#ffe66d",
      boss: "#ff2a3d",
      bossHot: "#ffd166",
      snakeA: "#2fb7ff",
      snakeB: "#58d6ff",
      snakeInner: "#a8efff",
      snakeHead: "#f0fdff",
      snakeRim: "#1a8ccc",
      surgeA: "#ffb347",
      surgeB: "#ffd166",
      surgeInner: "#ffe29a",
      surgeHead: "#fff6c9",
      surgeRim: "#ff9f1c",
      termDone: "#0f2c4a",
      termDoneHi: "#58d6ff",
      termDoneCore: "#d0f6ff",
      termActiveRim: "#4a3509",
      termActive: "#ff8a2a",
      termActiveMid: "#ffe66d",
      termActiveCore: "#fffbe0",
      termBracket: "#fff3b0",
      termDim: "#0f2445",
      termDimMid: "#1c3f6e",
      termDimDot: "#2c5f9e",
      particle: ["#ffe66d", "#58d6ff", "#ffffff"],
      hudText: "#8fe3ff",
      hudDim: "#7fa6c9",
      hudBg: "#0c1c38",
      panel: "#0a1c3c",
    },
  },
  {
    name: "FIREWALL CORE",
    subtitle: "PURGE PROTOCOL",
    world: 1,
    stage: 3,
    worldName: WORLD1_NAME,
    stageName: "FIREWALL CORE",
    quota: 10,
    grow: 2,
    moveInterval: 0.11,
    pickupFirst: 1.7,
    pickupEvery: 4.4,
    walls: [
      { x: 2, y: 3, w: 8, h: 1 },
      { x: 13, y: 3, w: 8, h: 1 },
      { x: 2, y: 12, w: 8, h: 1 },
      { x: 13, y: 12, w: 8, h: 1 },
      { x: 8, y: 5, w: 1, h: 3 },
      { x: 8, y: 9, w: 1, h: 3 },
      { x: 15, y: 5, w: 1, h: 5 },
      { x: 10, y: 5, w: 5, h: 1 },
      { x: 10, y: 10, w: 5, h: 1 },
      { x: 2, y: 6, w: 4, h: 1 },
      { x: 2, y: 10, w: 4, h: 1 },
      { x: 18, y: 6, w: 4, h: 1 },
      { x: 18, y: 10, w: 4, h: 1 },
      { x: 3, y: 14, w: 4, h: 1 },
      { x: 17, y: 14, w: 4, h: 1 },
    ],
    gates: [
      { x: 8, y: 8, unlock: 2 },
      { x: 11, y: 3, unlock: 5 },
      { x: 11, y: 12, unlock: 4 },
    ],
    boss: { x: 11, y: 7, w: 2, h: 2, layers: 10, name: "FIREWALL CORE" },
    enemies: [
      { kind: "hunter", x: 19, y: 2, dir: { x: -1, y: 0 }, interval: 0.46 },
      { kind: "hunter", x: 3, y: 13, dir: { x: 1, y: 0 }, interval: 0.5 },
      { kind: "sweeper", x: 10, y: 14, dir: { x: 1, y: 0 }, interval: 0.56 },
    ],
    introLines: [
      "THE FIREWALL CORE GUARDS THE LAST 10 TERMINALS.",
      "LINK THEM ALL — EVERY NODE PURGES ONE CORE LAYER.",
    ],
    clearLine: "FIREWALL CORE PURGED",
    clearStory: "Firewall Core collapses; Amp restores the mainframe grid and turns toward the Dark Subnet.",
    pal: {
      bg: "#12060a",
      field: "#1a0a10",
      gridMinor: "#2a1018",
      gridMajor: "#3a1822",
      node: "#5a2430",
      border: "#6e2434",
      borderHi: "#ff5a6e",
      wallFill: "#35121d",
      wallEdge: "#ff3d5a",
      wallHi: "#ff9aa8",
      gateFill: "#3a1038",
      gateEdge: "#ff4fd8",
      gateHi: "#ffb0f0",
      boss: "#ff2a3d",
      bossHot: "#ffe66d",
      snakeA: "#23e0c0",
      snakeB: "#58fff0",
      snakeInner: "#c9fff8",
      snakeHead: "#ffffff",
      snakeRim: "#18b7a0",
      surgeA: "#ffb347",
      surgeB: "#ffd166",
      surgeInner: "#ffe29a",
      surgeHead: "#fff6c9",
      surgeRim: "#ff9f1c",
      termDone: "#3a1420",
      termDoneHi: "#ff8f6b",
      termDoneCore: "#ffe0d0",
      termActiveRim: "#4a2009",
      termActive: "#ff8a2a",
      termActiveMid: "#ffe66d",
      termActiveCore: "#fffbe0",
      termBracket: "#fff3b0",
      termDim: "#2a1018",
      termDimMid: "#4a1f2c",
      termDimDot: "#7a3344",
      particle: ["#ffe66d", "#ff7a8a", "#ffffff"],
      hudText: "#ffb3a0",
      hudDim: "#d98a8a",
      hudBg: "#3a1018",
      panel: "#2c0c14",
    },
  },
  {
    name: "ANCHOR CROSSING",
    subtitle: "DARK SUBNET GATE",
    world: 2,
    stage: 1,
    worldName: WORLD2_NAME,
    stageName: "ANCHOR CROSSING",
    quota: 7,
    grow: 2,
    moveInterval: 0.135,
    pickupFirst: 2.0,
    pickupEvery: 5.2,
    walls: [
      { x: 2, y: 2, w: 5, h: 1 },
      { x: 17, y: 2, w: 5, h: 1 },
      { x: 2, y: 13, w: 5, h: 1 },
      { x: 17, y: 13, w: 5, h: 1 },
      { x: 8, y: 4, w: 1, h: 3 },
      { x: 15, y: 4, w: 1, h: 3 },
      { x: 8, y: 9, w: 1, h: 3 },
      { x: 15, y: 9, w: 1, h: 3 },
      { x: 10, y: 6, w: 4, h: 1 },
      { x: 10, y: 9, w: 4, h: 1 },
    ],
    gates: [
      { x: 11, y: 8, unlock: 2 },
      { x: 6, y: 6, unlock: 4 },
    ],
    boss: null,
    enemies: [
      { kind: "sweeper", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.85 },
      { kind: "hunter", x: 19, y: 5, dir: { x: -1, y: 0 }, interval: 0.8 },
    ],
    tutorial: "anchor",
    introLines: [
      "THE DARK SUBNET HUMS BENEATH THE CORE.",
      "NEW: PRESS B TO ANCHOR - HOLD CURRENT, PULSE NEARBY FOES.",
      "LINK 7 TERMINALS. D-PAD + A ALONE STILL CLEARS THE WAY.",
    ],
    clearLine: "ANCHOR CROSSING SECURED",
    clearStory: "Amp learns to anchor; the Dark Subnet answers with a steady pulse.",
    pal: {
      bg: "#0a0718",
      field: "#100b28",
      gridMinor: "#18113a",
      gridMajor: "#241a52",
      node: "#35246e",
      border: "#4a2fa0",
      borderHi: "#b58cff",
      wallFill: "#1d1548",
      wallEdge: "#8a5cff",
      wallHi: "#d9c4ff",
      gateFill: "#3a1f0a",
      gateEdge: "#ffb347",
      gateHi: "#fff3b0",
      boss: "#ff2a3d",
      bossHot: "#ffd166",
      snakeA: "#7a5cff",
      snakeB: "#b58cff",
      snakeInner: "#e6dcff",
      snakeHead: "#ffffff",
      snakeRim: "#5536c9",
      surgeA: "#ffb347",
      surgeB: "#ffd166",
      surgeInner: "#ffe29a",
      surgeHead: "#fff6c9",
      surgeRim: "#ff9f1c",
      termDone: "#1d1548",
      termDoneHi: "#b58cff",
      termDoneCore: "#f0e8ff",
      termActiveRim: "#4a3509",
      termActive: "#ff8a2a",
      termActiveMid: "#ffe66d",
      termActiveCore: "#fffbe0",
      termBracket: "#fff3b0",
      termDim: "#18113a",
      termDimMid: "#2a1e5c",
      termDimDot: "#4a3390",
      particle: ["#ffe66d", "#b58cff", "#ffffff"],
      hudText: "#d6c8ff",
      hudDim: "#a899d9",
      hudBg: "#120b2c",
      panel: "#0c0820",
    },
  },
  {
    name: "WARDEN'S GATE",
    subtitle: "HEX'S TRIAL",
    world: 2,
    stage: 2,
    worldName: WORLD2_NAME,
    stageName: "WARDEN'S GATE",
    quota: 9,
    grow: 2,
    moveInterval: 0.12,
    pickupFirst: 1.8,
    pickupEvery: 4.8,
    walls: [
      { x: 2, y: 2, w: 6, h: 1 },
      { x: 16, y: 2, w: 6, h: 1 },
      { x: 2, y: 13, w: 6, h: 1 },
      { x: 16, y: 13, w: 6, h: 1 },
      { x: 6, y: 5, w: 1, h: 4 },
      { x: 17, y: 5, w: 1, h: 4 },
      { x: 10, y: 4, w: 4, h: 1 },
      { x: 10, y: 11, w: 4, h: 1 },
      { x: 3, y: 7, w: 3, h: 1 },
      { x: 18, y: 8, w: 3, h: 1 },
    ],
    gates: [
      { x: 9, y: 8, unlock: 2 },
      { x: 14, y: 8, unlock: 4 },
      { x: 12, y: 5, unlock: 5 },
    ],
    boss: null,
    rival: { name: "WARDEN HEX", quota: 8, every: 3.6 },
    enemies: [
      { kind: "warden", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.55 },
      { kind: "sweeper", x: 5, y: 6, dir: { x: 1, y: 0 }, interval: 0.7 },
      { kind: "hunter", x: 6, y: 12, dir: { x: 1, y: 0 }, interval: 0.68 },
    ],
    introLines: [
      "WARDEN HEX GUARDS THE DARK SUBNET GATE.",
      "LINK TERMINALS TO OUTPACE HEX BEFORE ITS COUNTER FILLS.",
      "IF HEX FINISHES, IT DEPLOYS A FIREWALL HUNTER.",
      "LINK 9 TERMINALS - B ANCHOR STOPS HEX IN ITS TRACKS.",
    ],
    clearLine: "WARDEN HEX YIELDS",
    clearStory: "Warden Hex yields the gate; Amp carries the subnet key onward.",
    pal: {
      bg: "#170a06",
      field: "#26100a",
      gridMinor: "#36180e",
      gridMajor: "#4a2114",
      node: "#6a3120",
      border: "#8a3f24",
      borderHi: "#ffb347",
      wallFill: "#3a1a10",
      wallEdge: "#ff7a3c",
      wallHi: "#ffd0a8",
      gateFill: "#2a1840",
      gateEdge: "#b07cff",
      gateHi: "#ead8ff",
      boss: "#ff2a3d",
      bossHot: "#ffe66d",
      snakeA: "#ff8a3c",
      snakeB: "#ffb347",
      snakeInner: "#ffe0b0",
      snakeHead: "#fff8e8",
      snakeRim: "#c95a1e",
      surgeA: "#4fd6ff",
      surgeB: "#8fe6ff",
      surgeInner: "#d6f8ff",
      surgeHead: "#ffffff",
      surgeRim: "#2299cc",
      termDone: "#3a1a10",
      termDoneHi: "#ffb347",
      termDoneCore: "#fff0d0",
      termActiveRim: "#2a1840",
      termActive: "#b07cff",
      termActiveMid: "#ead8ff",
      termActiveCore: "#ffffff",
      termBracket: "#fff3b0",
      termDim: "#2a120c",
      termDimMid: "#4a2218",
      termDimDot: "#7a3a26",
      particle: ["#ffe66d", "#ff8a3c", "#8fe6ff"],
      hudText: "#ffd0a8",
      hudDim: "#d9a07a",
      hudBg: "#221008",
      panel: "#170a06",
    },
  },
  {
    name: "ZERO-DAY VAULT",
    subtitle: "ARCHON NULL'S CORE",
    world: 2,
    stage: 3,
    worldName: WORLD2_NAME,
    stageName: "ZERO-DAY VAULT",
    quota: 12,
    grow: 2,
    moveInterval: 0.105,
    pickupFirst: 1.7,
    pickupEvery: 4.4,
    walls: [
      { x: 2, y: 3, w: 5, h: 1 },
      { x: 17, y: 3, w: 5, h: 1 },
      { x: 2, y: 12, w: 5, h: 1 },
      { x: 17, y: 12, w: 5, h: 1 },
      { x: 7, y: 5, w: 1, h: 3 },
      { x: 16, y: 5, w: 1, h: 3 },
      { x: 7, y: 10, w: 1, h: 3 },
      { x: 16, y: 10, w: 1, h: 3 },
      { x: 9, y: 6, w: 1, h: 2 },
      { x: 14, y: 6, w: 1, h: 2 },
      { x: 9, y: 10, w: 1, h: 2 },
      { x: 14, y: 10, w: 1, h: 2 },
      { x: 4, y: 6, w: 2, h: 1 },
      { x: 18, y: 6, w: 2, h: 1 },
      { x: 4, y: 10, w: 2, h: 1 },
      { x: 18, y: 10, w: 2, h: 1 },
    ],
    gates: [
      { x: 9, y: 8, unlock: 3 },
      { x: 14, y: 9, unlock: 5 },
      { x: 12, y: 5, unlock: 6 },
    ],
    boss: { x: 11, y: 7, w: 3, h: 2, layers: 12, name: "ARCHON NULL" },
    enemies: [
      { kind: "warden", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.48 },
      { kind: "hunter", x: 5, y: 4, dir: { x: 1, y: 0 }, interval: 0.5 },
      { kind: "hunter", x: 18, y: 11, dir: { x: -1, y: 0 }, interval: 0.52 },
      { kind: "sweeper", x: 12, y: 14, dir: { x: 1, y: 0 }, interval: 0.6 },
    ],
    introLines: [
      "ARCHON NULL HOLDS THE ZERO-DAY VAULT.",
      "EVERY LINKED TERMINAL PEELS ONE LAYER FROM ITS FIREWALL.",
      "LINK 12 TERMINALS. B ANCHOR CAN TURN THE TIDE.",
    ],
    clearLine: "ARCHON NULL PURGED",
    clearStory: "Archon Null collapses; Amp claims the Root Key and the vault opens.",
    pal: {
      bg: "#041216",
      field: "#082028",
      gridMinor: "#0c2c36",
      gridMajor: "#123e4c",
      node: "#1c5666",
      border: "#267488",
      borderHi: "#5ff5e0",
      wallFill: "#0e3642",
      wallEdge: "#3fd9c4",
      wallHi: "#c4fff6",
      gateFill: "#3a1020",
      gateEdge: "#ff4f7d",
      gateHi: "#ffc0d0",
      boss: "#ff2a4d",
      bossHot: "#ffe66d",
      snakeA: "#2fe0c4",
      snakeB: "#5ff5e0",
      snakeInner: "#d6fff8",
      snakeHead: "#ffffff",
      snakeRim: "#1aab97",
      surgeA: "#ff8a3c",
      surgeB: "#ffb347",
      surgeInner: "#ffe0b0",
      surgeHead: "#fff8e8",
      surgeRim: "#d9661e",
      termDone: "#0e3642",
      termDoneHi: "#5ff5e0",
      termDoneCore: "#e6fffb",
      termActiveRim: "#3a1020",
      termActive: "#ff4f7d",
      termActiveMid: "#ff9ab0",
      termActiveCore: "#fff0f4",
      termBracket: "#ffffff",
      termDim: "#082028",
      termDimMid: "#14404c",
      termDimDot: "#246878",
      particle: ["#5ff5e0", "#ff4f7d", "#ffffff"],
      hudText: "#b8fff2",
      hudDim: "#7fc9bf",
      hudBg: "#082028",
      panel: "#06181e",
    },
  },
  {
    name: "GHOST HANDSHAKE",
    subtitle: "MIRROR BACKPLANE LINK",
    world: 3,
    stage: 1,
    worldName: WORLD3_NAME,
    stageName: "GHOST HANDSHAKE",
    quota: 8,
    grow: 2,
    moveInterval: 0.125,
    pickupFirst: 1.9,
    pickupEvery: 4.9,
    walls: [
      { x: 3, y: 3, w: 5, h: 1 },
      { x: 16, y: 3, w: 5, h: 1 },
      { x: 3, y: 12, w: 5, h: 1 },
      { x: 16, y: 12, w: 5, h: 1 },
      { x: 8, y: 5, w: 1, h: 3 },
      { x: 15, y: 5, w: 1, h: 3 },
      { x: 8, y: 9, w: 1, h: 3 },
      { x: 15, y: 9, w: 1, h: 3 },
      { x: 11, y: 4, w: 2, h: 1 },
    ],
    gates: [
      { x: 11, y: 8, unlock: 2 },
      { x: 12, y: 5, unlock: 4 },
    ],
    boss: null,
    tutorial: "link",
    enemies: [
      { kind: "sweeper", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.78 },
      { kind: "hunter", x: 19, y: 4, dir: { x: -1, y: 0 }, interval: 0.74 },
    ],
    introLines: [
      "THE ROOT KEY UNSEALS A MIRROR BACKPLANE.",
      "NEW: PRESS X TO LINK THE ACTIVE TERMINAL REMOTELY.",
      "LINK 8 TERMINALS - D-PAD + A STILL CLEARS EVERY WAY.",
    ],
    clearLine: "GHOST HANDSHAKE STABLE",
    clearStory: "The dead relay answers; Amp tunes its signal to the echo layer.",
    pal: { ...WORLD3_PAL },
  },
  {
    name: "WARDEN VEX'S COURT",
    subtitle: "ECHO ELITE'S TRIAL",
    world: 3,
    stage: 2,
    worldName: WORLD3_NAME,
    stageName: "WARDEN VEX'S COURT",
    quota: 10,
    grow: 2,
    moveInterval: 0.115,
    pickupFirst: 1.8,
    pickupEvery: 4.7,
    walls: [
      { x: 2, y: 2, w: 6, h: 1 },
      { x: 16, y: 2, w: 6, h: 1 },
      { x: 2, y: 13, w: 6, h: 1 },
      { x: 16, y: 13, w: 6, h: 1 },
      { x: 6, y: 5, w: 1, h: 4 },
      { x: 17, y: 5, w: 1, h: 4 },
      { x: 9, y: 4, w: 3, h: 1 },
      { x: 12, y: 4, w: 3, h: 1 },
      { x: 4, y: 6, w: 2, h: 1 },
      { x: 18, y: 7, w: 2, h: 1 },
      { x: 9, y: 11, w: 6, h: 1 },
    ],
    gates: [
      { x: 8, y: 8, unlock: 2 },
      { x: 15, y: 8, unlock: 4 },
      { x: 11, y: 6, unlock: 5 },
    ],
    boss: null,
    rival: { name: "WARDEN VEX", tag: "VEX", quota: 10, every: 3.1 },
    enemies: [
      { kind: "warden", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.54 },
      { kind: "sweeper", x: 4, y: 5, dir: { x: 1, y: 0 }, interval: 0.68 },
      { kind: "hunter", x: 6, y: 12, dir: { x: 1, y: 0 }, interval: 0.66 },
    ],
    introLines: [
      "WARDEN VEX PATROLS THE MIRROR BACKPLANE.",
      "LINK TERMINALS TO OUTPACE VEX BEFORE ITS COUNTER FILLS.",
      "IF VEX FINISHES, IT DEPLOYS A FIREWALL HUNTER.",
      "LINK 10 TERMINALS - B ANCHOR OR X LINK TURNS THE TIDE.",
    ],
    clearLine: "WARDEN VEX RETREATS",
    clearStory: "Vex yields its court; the echo path leads to the Cantor Core.",
    pal: {
      ...WORLD3_PAL,
      bg: "#100818",
      field: "#1a0c28",
      gridMinor: "#26143a",
      gridMajor: "#382052",
      node: "#523278",
      border: "#6e48a8",
      borderHi: "#d7a8ff",
      wallEdge: "#a274ff",
      particle: ["#ffd166", "#d7a8ff", "#ffffff"],
      hudBg: "#1c0e2c",
      panel: "#140a20",
    },
  },
  {
    name: "THE CANTOR CORE",
    subtitle: "ECHO CHOIR REACTOR",
    world: 3,
    stage: 3,
    worldName: WORLD3_NAME,
    stageName: "THE CANTOR CORE",
    quota: 15,
    grow: 2,
    moveInterval: 0.105,
    pickupFirst: 1.7,
    pickupEvery: 4.5,
    walls: [
      { x: 2, y: 3, w: 5, h: 1 },
      { x: 17, y: 3, w: 5, h: 1 },
      { x: 2, y: 12, w: 5, h: 1 },
      { x: 17, y: 12, w: 5, h: 1 },
      { x: 6, y: 5, w: 1, h: 3 },
      { x: 17, y: 5, w: 1, h: 3 },
      { x: 6, y: 9, w: 1, h: 3 },
      { x: 17, y: 9, w: 1, h: 3 },
      { x: 8, y: 4, w: 2, h: 1 },
      { x: 14, y: 4, w: 2, h: 1 },
      { x: 8, y: 12, w: 2, h: 1 },
      { x: 14, y: 12, w: 2, h: 1 },
    ],
    gates: [
      { x: 10, y: 8, unlock: 3 },
      { x: 13, y: 8, unlock: 6 },
      { x: 11, y: 5, unlock: 5 },
      { x: 12, y: 11, unlock: 8 },
    ],
    boss: { x: 11, y: 7, w: 2, h: 2, layers: 15, name: "CANTOR PRIME" },
    enemies: [
      { kind: "warden", x: 19, y: 8, dir: { x: -1, y: 0 }, interval: 0.46 },
      { kind: "hunter", x: 4, y: 4, dir: { x: 1, y: 0 }, interval: 0.5 },
      { kind: "hunter", x: 19, y: 11, dir: { x: -1, y: 0 }, interval: 0.52 },
      { kind: "sweeper", x: 8, y: 14, dir: { x: 1, y: 0 }, interval: 0.58 },
    ],
    introLines: [
      "CANTOR PRIME GUARDS THE ECHO GATE.",
      "EACH LINK PEELS A LAYER FROM THE CANTOR CHOIR.",
      "LINK 15 TERMINALS - B ANCHOR STUNS, X LINK SURGES AHEAD.",
    ],
    clearLine: "CANTOR PRIME SILENCED",
    clearStory: "Cantor Prime's chorus breaks; the Resonance Key wakes in Amp's core.",
    pal: {
      ...WORLD3_PAL,
      bg: "#120818",
      field: "#1e0c28",
      gridMinor: "#2c1238",
      gridMajor: "#421c52",
      node: "#5e2c76",
      border: "#8a3fa8",
      borderHi: "#ff8fe6",
      wallFill: "#2a1440",
      wallEdge: "#c06bff",
      wallHi: "#f0d0ff",
      gateFill: "#3a1024",
      gateEdge: "#ff4f9a",
      gateHi: "#ffc0dc",
      boss: "#ff2a8d",
      bossHot: "#ffe66d",
      termDone: "#2a1440",
      termDoneHi: "#ff8fe6",
      termDoneCore: "#ffe0fa",
      termActiveRim: "#3a1024",
      termActive: "#ff4f9a",
      termActiveMid: "#ffc0dc",
      termActiveCore: "#fff0fa",
      termBracket: "#ffffff",
      termDim: "#1c0c2c",
      termDimMid: "#3a1c56",
      termDimDot: "#6a348e",
      particle: ["#ff8fe6", "#7df9ff", "#ffffff"],
      hudText: "#ffd0f4",
      hudDim: "#c9a0c9",
      hudBg: "#1e0c2c",
      panel: "#140820",
    },
  },
  {
    name: "THE SPINE OF KEYS",
    subtitle: "ROOT VAULT GAUNTLET",
    world: 4,
    stage: 1,
    worldName: WORLD4_NAME,
    stageName: "THE SPINE OF KEYS",
    quota: 11,
    grow: 2,
    moveInterval: 0.11,
    pickupFirst: 1.8,
    pickupEvery: 4.5,
    walls: [
      { x: 2, y: 2, w: 6, h: 1 },
      { x: 16, y: 2, w: 6, h: 1 },
      { x: 2, y: 13, w: 6, h: 1 },
      { x: 16, y: 13, w: 6, h: 1 },
      { x: 5, y: 4, w: 1, h: 3 },
      { x: 18, y: 4, w: 1, h: 3 },
      { x: 5, y: 10, w: 1, h: 3 },
      { x: 18, y: 10, w: 1, h: 3 },
      { x: 7, y: 7, w: 3, h: 1 },
      { x: 14, y: 7, w: 3, h: 1 },
      { x: 10, y: 4, w: 4, h: 1 },
      { x: 10, y: 11, w: 4, h: 1 },
      { x: 1, y: 7, w: 1, h: 2 },
      { x: 22, y: 7, w: 1, h: 2 },
    ],
    gates: [
      { x: 10, y: 8, unlock: 2 },
      { x: 13, y: 8, unlock: 4 },
      { x: 8, y: 5, unlock: 3 },
      { x: 15, y: 10, unlock: 6 },
      { x: 11, y: 6, unlock: 7 },
    ],
    boss: null,
    enemies: [
      { kind: "warden", x: 19, y: 8, dir: { x: -1, y: 0 }, interval: 0.5 },
      { kind: "hunter", x: 4, y: 3, dir: { x: 1, y: 0 }, interval: 0.52 },
      { kind: "hunter", x: 20, y: 7, dir: { x: -1, y: 0 }, interval: 0.55 },
      { kind: "sweeper", x: 12, y: 14, dir: { x: 1, y: 0 }, interval: 0.55 },
    ],
    introLines: [
      "THE ROOT VAULT'S FIRST GATE IS A GAUNTLET.",
      "EVERY LOCK IS A KEY YOU ALREADY CARRY - LINK 11 TERMINALS.",
      "D-PAD + A STEERS THROUGH; X LINK AND B ANCHOR EASE THE RUN.",
    ],
    clearLine: "GAUNTLET CROSSED",
    clearStory: "The spine of keys aligns; the inner vault door grinds open.",
    pal: { ...WORLD4_PAL },
  },
  {
    name: "HEX'S LAST STAND",
    subtitle: "ROOT VAULT REMATCH",
    world: 4,
    stage: 2,
    worldName: WORLD4_NAME,
    stageName: "HEX'S LAST STAND",
    quota: 13,
    grow: 2,
    moveInterval: 0.1,
    pickupFirst: 1.7,
    pickupEvery: 4.4,
    walls: [
      { x: 2, y: 2, w: 5, h: 1 },
      { x: 17, y: 2, w: 5, h: 1 },
      { x: 2, y: 13, w: 5, h: 1 },
      { x: 17, y: 13, w: 5, h: 1 },
      { x: 6, y: 5, w: 1, h: 4 },
      { x: 17, y: 5, w: 1, h: 4 },
      { x: 9, y: 4, w: 6, h: 1 },
      { x: 9, y: 11, w: 6, h: 1 },
      { x: 3, y: 6, w: 2, h: 1 },
      { x: 19, y: 9, w: 2, h: 1 },
      { x: 10, y: 7, w: 4, h: 1 },
    ],
    gates: [
      { x: 8, y: 8, unlock: 2 },
      { x: 15, y: 8, unlock: 4 },
      { x: 11, y: 5, unlock: 5 },
      { x: 12, y: 12, unlock: 7 },
    ],
    boss: null,
    rival: { name: "WARDEN HEX", tag: "HEX", quota: 12, every: 2.8 },
    enemies: [
      { kind: "warden", x: 18, y: 8, dir: { x: -1, y: 0 }, interval: 0.46 },
      { kind: "hunter", x: 5, y: 12, dir: { x: 1, y: 0 }, interval: 0.5 },
      { kind: "hunter", x: 19, y: 12, dir: { x: -1, y: 0 }, interval: 0.52 },
      { kind: "sweeper", x: 12, y: 14, dir: { x: 1, y: 0 }, interval: 0.55 },
    ],
    introLines: [
      "WARDEN HEX RETURNS AS THE ROOT VAULT'S GATEKEEPER.",
      "LINK 13 TERMINALS TO OUTRUN HEX'S COUNTER.",
      "IF HEX FINISHES, IT DEPLOYS A HUNTER - ANCHOR OR LINK TO PULL AHEAD.",
    ],
    clearLine: "WARDEN HEX UNPLUGGED",
    clearStory: "Hex dissolves into clean current; only the Root Archon remains beyond the last door.",
    pal: {
      ...WORLD4_PAL,
      bg: "#16060a",
      field: "#240a10",
      gridMinor: "#381018",
      gridMajor: "#541824",
      node: "#7a2836",
      border: "#ac3c4a",
      borderHi: "#ffb347",
      wallEdge: "#ff8a3c",
      gateFill: "#3a1a0a",
      gateEdge: "#ffb347",
      hudBg: "#30101a",
      panel: "#1e080e",
    },
  },
  {
    name: "ROOT VAULT ZERO",
    subtitle: "THE ROOT ARCHON'S CORE",
    world: 4,
    stage: 3,
    worldName: WORLD4_NAME,
    stageName: "ROOT VAULT ZERO",
    quota: 18,
    grow: 2,
    moveInterval: 0.098,
    pickupFirst: 1.6,
    pickupEvery: 4.3,
    walls: [
      { x: 2, y: 3, w: 5, h: 1 },
      { x: 17, y: 3, w: 5, h: 1 },
      { x: 2, y: 12, w: 5, h: 1 },
      { x: 17, y: 12, w: 5, h: 1 },
      { x: 6, y: 5, w: 1, h: 3 },
      { x: 17, y: 5, w: 1, h: 3 },
      { x: 6, y: 9, w: 1, h: 3 },
      { x: 17, y: 9, w: 1, h: 3 },
      { x: 8, y: 4, w: 2, h: 1 },
      { x: 14, y: 4, w: 2, h: 1 },
      { x: 8, y: 12, w: 2, h: 1 },
      { x: 14, y: 12, w: 2, h: 1 },
    ],
    gates: [
      { x: 10, y: 8, unlock: 3 },
      { x: 13, y: 8, unlock: 6 },
      { x: 11, y: 5, unlock: 5 },
      { x: 12, y: 11, unlock: 9 },
    ],
    boss: { x: 11, y: 7, w: 2, h: 2, layers: 18, name: FINAL_BOSS_NAME, phases: 3 },
    enemies: [
      { kind: "warden", x: 19, y: 8, dir: { x: -1, y: 0 }, interval: 0.44 },
      { kind: "hunter", x: 4, y: 4, dir: { x: 1, y: 0 }, interval: 0.48 },
      { kind: "hunter", x: 19, y: 11, dir: { x: -1, y: 0 }, interval: 0.5 },
      { kind: "sweeper", x: 8, y: 14, dir: { x: 1, y: 0 }, interval: 0.54 },
      { kind: "hunter", x: 20, y: 4, dir: { x: -1, y: 0 }, interval: 0.52 },
    ],
    introLines: [
      "ROOT VAULT ZERO OPENS ON THE ROOT ARCHON.",
      "THREE PHASES GUARD 18 TERMINALS - EACH LINK STRIKES THE CORE.",
      "B ANCHOR STALLS THE PACK; X LINK STRIKES FROM RANGE.",
    ],
    clearLine: "ROOT ARCHON PURGED",
    clearStory: "The Root Archon falls; both keys turn and the vault seals behind Amp.",
    pal: {
      ...WORLD4_PAL,
      bg: "#0d0408",
      field: "#18060c",
      gridMinor: "#280c14",
      gridMajor: "#3e1220",
      node: "#5e1c2e",
      border: "#9a2a3c",
      borderHi: "#ffe66d",
      wallFill: "#341018",
      wallEdge: "#ff4f6d",
      wallHi: "#ffd0d8",
      gateFill: "#3a2a08",
      gateEdge: "#ffe66d",
      gateHi: "#fffbd0",
      boss: "#ff2038",
      bossHot: "#ffffff",
      termDone: "#341018",
      termDoneHi: "#ffe66d",
      termDoneCore: "#fffbe0",
      termActiveRim: "#4a1220",
      termActive: "#ff4f7d",
      termActiveMid: "#ff9ab0",
      termActiveCore: "#fff0f4",
      termBracket: "#ffffff",
      termDim: "#18060c",
      termDimMid: "#3a1220",
      termDimDot: "#6a2434",
      particle: ["#ffe66d", "#ff4f7d", "#ffffff"],
      hudText: "#ffe6c0",
      hudDim: "#d9b09a",
      hudBg: "#2a0c14",
      panel: "#18060a",
    },
  },
];

const SNAKE_START = [
  { x: 5, y: 8 },
  { x: 4, y: 8 },
  { x: 3, y: 8 },
  { x: 2, y: 8 },
];

const ENDING_LINE = "ROOT ARCHON PURGED — AMP RESEEDS ALL FOUR NETWORKS";
const ENDING_LINES = [
  "THE ROOT ARCHON FALLS AND THE ROOT VAULT SEALS.",
  "AMP RE-ROUTES ALL FOUR NETWORKS — EVERY NODE PULSES CLEAN.",
  "MISSION COMPLETE // CAMPAIGN RESTORED",
];
const WORLD1_STORY_LINES = [
  "THE FIREWALL CORE COLLAPSES INTO STARLIGHT.",
  "AMP RE-ROUTES THE MAINFRAME — EVERY NODE PULSES CLEAN.",
  "BUT DEEP BELOW, THE DARK SUBNET IS STILL HUMMING.",
];
const WORLD2_STORY_LINES = [
  "ARCHON NULL SHATTERS AND THE ZERO-DAY VAULT FALLS SILENT.",
  "AMP CLAIMS THE ROOT KEY; THE DARK SUBNET PULSES CLEAN.",
  "THE ROOT KEY TURNS — A HIDDEN MIRROR BACKPLANE UNFOLDS BELOW.",
];
const WORLD3_STORY_LINES = [
  "CANTOR PRIME'S CHORUS BREAKS; THE MIRROR BACKPLANE FALLS QUIET.",
  "AMP CLAIMS THE RESONANCE KEY; TWO KEYS NOW HUM IN TUNE.",
  "THE ROOT VAULT UNSEALS — SOMETHING OLDER WAITS INSIDE.",
];
const WORLD_STORY_LINES = {
  1: WORLD1_STORY_LINES,
  2: WORLD2_STORY_LINES,
  3: WORLD3_STORY_LINES,
};
const CAMPAIGN_STORY_LINES = [
  "THE ROOT ARCHON FALLS; THE ROOT VAULT SEALS FROM WITHIN.",
  "BOTH KEYS TURN; ALL FOUR NETWORKS PULSE CLEAN AGAIN.",
  "THE GRID RESTS — YET A NEW CYCLE BECKONS BEYOND.",
];
const ENDING_TEXT_BASE =
  "The Root Archon falls and the Root Vault seals. Amp carries the Root Key and Resonance Key back to the mainframe; all four networks pulse clean.";
const ANCHOR_TUTORIAL_LINE = "B ANCHOR: HOLD CURRENT + PULSE NEARBY FOES";
const LINK_TUTORIAL_LINE = "X LINK: REMOTE-LINK THE ACTIVE TERMINAL";

const PICKUP_INFO = {
  shield: { color: "#58d6ff", edge: "#c8f5ff", label: "STIM SHIELD" },
  slow: { color: "#8f8cff", edge: "#d8d6ff", label: "CLOCK THROTTLE" },
  x2: { color: "#ffd166", edge: "#fff3b0", label: "SCORE x2" },
  life: { color: "#7dffcf", edge: "#e6fff8", label: "SPARE SPARK" },
  turbo: { color: "#ff8a2a", edge: "#ffe66d", label: "OVERCLOCK" },
};

function r(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function txt(ctx, str, x, y, color, size = 10, align = "left") {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(String(str), Math.round(x), Math.round(y));
}

function keyOf(x, y) {
  return `${x},${y}`;
}

function clampStep(dt) {
  const n = Number(dt);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(n, 0.05);
}

function drawSpr(ctx, rows, palette, x, y, scale) {
  for (let ry = 0; ry < rows.length; ry++) {
    const row = rows[ry];
    for (let rx = 0; rx < row.length; rx++) {
      const ch = row[rx];
      if (ch === "." || ch === " ") continue;
      const color = palette[ch];
      if (!color) continue;
      r(ctx, x + rx * scale, y + ry * scale, scale, scale, color);
    }
  }
}

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  return !!((input.active ?? ((input.held || 0) | (input.pressed || 0))) & bit);
}

function isDown(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return !!input.down(bit);
  return !!((input.held || 0) & bit);
}

function wrapLines(str, maxChars = 46) {
  const words = String(str || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (!line) line = word;
    else if ((line + " " + word).length <= maxChars) line += " " + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function sanitizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== CHECKPOINT_VERSION) return null;
  const lvl = cp.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > LEVELS_TOTAL) return null;
  const cfg = LEVELS[lvl - 1];
  if (!cfg) return null;
  if (cp.world !== undefined) {
    if (!Number.isInteger(cp.world) || cp.world < 1 || cp.world > WORLD_COUNT) return null;
    if (cp.world !== cfg.world) return null;
  }
  if (cp.stage !== undefined) {
    if (!Number.isInteger(cp.stage) || cp.stage < 1 || cp.stage > 3) return null;
    if (cp.stage !== cfg.stage) return null;
  }
  const seedNum = Number(cp.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(cp.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const livesNum = Number(cp.lives);
  if (!Number.isFinite(livesNum) || livesNum < 1) return null;
  const elapsedNum = Number(cp.elapsed);
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    cycle: normalizeCycle(cp.cycle, 1),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(MAX_LIVES, Math.floor(livesNum))),
    elapsed: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 100) / 100) : 0,
  };
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let rng = createRng(seed);
  let baseSeed = seed;
  let currentSeed = seed;
  let progressState = normalizeProgress(progress ?? emptyProgress());

  let state = "title";
  let phase = "play";
  let score = 0;
  let lives = START_LIVES;
  let message = "";
  let elapsed = 0;
  let levelIndex = 0;
  let config = LEVELS[0];
  let cycle = 1;
  let tuning = tuningFor(1);

  let titleCheckpoint = null;
  let titleChoice = "new";
  let selectedTier = "easy";
  let stageCheckpoint = null;
  let titleTime = 0;

  let snake = [];
  let dir = { x: 1, y: 0 };
  let queue = [];
  let terminals = [];
  let activeIndex = 0;
  let lit = 0;

  let wallSet = new Set();
  let wallCells = [];
  let bossCells = [];
  let gates = [];
  let gateMap = new Map();

  let enemies = [];
  let pickups = [];
  let particles = [];

  let moveAcc = 0;
  let surgeTimer = 0;
  let surgeCooldown = 0;
  let slowTimer = 0;
  let x2Timer = 0;
  let turboTimer = 0;
  let invulnTimer = 0;
  let shieldActive = false;
  let pickupTimer = 0;
  let animTime = 0;
  let anchorTimer = 0;
  let anchorCooldown = 0;
  let linkCooldown = 0;
  let linkBeam = null;
  let bossPhase = 1;
  let rivalAcc = 0;
  let rivalProgress = 0;

  let toastText = "";
  let toastTimer = 0;

  let banner = null;
  let crashBeat = null;
  let defeatBeat = null;
  let completeBeat = null;

  const setCycle = (value) => {
    cycle = normalizeCycle(value, 1);
    tuning = tuningFor(cycle);
  };

  const cycleForTier = (tierKey) => {
    const key = normalizeTierKey(tierKey) || "easy";
    if (key === "ascend") return ascendStartCycle(progressState);
    return standardTierCycle(key) || 1;
  };

  const checkpointTierNow = () =>
    titleCheckpoint ? tierKeyForCycle(titleCheckpoint.cycle) : null;

  const continueMatchesSelected = () =>
    !!titleCheckpoint && selectedTier === checkpointTierNow();

  const titleContinuesNow = () =>
    continueMatchesSelected() && titleChoice === "continue";

  const titleCycleNow = () =>
    titleContinuesNow()
      ? normalizeCycle(titleCheckpoint.cycle, 1)
      : cycleForTier(selectedTier);

  const quotaNow = () =>
    Math.min(MAX_QUOTA, Math.max(1, Math.ceil(config.quota * tuning.enemyHpMul)));

  const bossLayersMaxNow = () =>
    config.boss
      ? Math.min(MAX_QUOTA, Math.max(1, Math.ceil((config.boss.layers || config.quota) * tuning.enemyHpMul)))
      : 0;

  const bossLayersLeftNow = () => Math.max(0, bossLayersMaxNow() - lit);

  const bossPhasesNow = () => {
    if (!config.boss) return 1;
    const raw = Number(config.boss.phases);
    if (!Number.isFinite(raw) || raw < 1) return 1;
    return Math.max(1, Math.min(6, Math.trunc(raw)));
  };

  const bossPhaseForLit = (litValue) => {
    const phases = bossPhasesNow();
    if (phases <= 1) return 1;
    const total = quotaNow();
    if (total <= 0) return 1;
    return Math.min(phases, 1 + Math.floor((Math.max(0, litValue) * phases) / total));
  };

  const bossPhaseNow = () => bossPhaseForLit(lit);

  const rivalQuotaNow = () => (config.rival ? config.rival.quota : 0);
  const rivalTagNow = () => (config.rival && config.rival.tag ? config.rival.tag : "HEX");

  const maxEnemiesNow = () =>
    Math.min(10, Math.max(MAX_ENEMIES, Math.round(MAX_ENEMIES * tuning.pressureMul)));

  const addScore = (amount) => {
    const base = Number(amount);
    if (!Number.isFinite(base) || base <= 0) return 0;
    const gained = Math.round(base * tuning.scoreMul);
    score += gained;
    return gained;
  };

  const captureCheckpoint = () => ({
    v: CHECKPOINT_VERSION,
    seed: currentSeed,
    level: levelIndex + 1,
    world: config.world,
    stage: config.stage,
    cycle,
    score,
    lives,
    elapsed: Math.round(elapsed * 100) / 100,
  });

  function cellBlocked(x, y) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return true;
    const k = keyOf(x, y);
    if (wallSet.has(k)) return true;
    const gate = gateMap.get(k);
    if (gate && lit < gate.unlock) return true;
    return false;
  }

  function cellBlockedAllGates(x, y) {
    if (x < 0 || x >= COLS || y < 0 || y >= ROWS) return true;
    const k = keyOf(x, y);
    return wallSet.has(k) || gateMap.has(k);
  }

  function buildGeometry() {
    wallSet = new Set();
    wallCells = [];
    bossCells = [];
    gates = [];
    gateMap = new Map();

    for (let i = 0; i < config.walls.length; i++) {
      const w = config.walls[i];
      for (let y = w.y; y < w.y + w.h; y++) {
        for (let x = w.x; x < w.x + w.w; x++) {
          if (x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
          const k = keyOf(x, y);
          if (wallSet.has(k)) continue;
          wallSet.add(k);
          wallCells.push({ x, y });
        }
      }
    }

    if (config.boss) {
      const b = config.boss;
      for (let y = b.y; y < b.y + b.h; y++) {
        for (let x = b.x; x < b.x + b.w; x++) {
          if (x < 0 || x >= COLS || y < 0 || y >= ROWS) continue;
          const k = keyOf(x, y);
          wallSet.add(k);
          bossCells.push({ x, y });
        }
      }
    }

    for (let i = 0; i < config.gates.length; i++) {
      const gDef = config.gates[i];
      const g = { x: gDef.x, y: gDef.y, unlock: gDef.unlock };
      gates.push(g);
      gateMap.set(keyOf(g.x, g.y), g);
    }
  }

  function snakeOccupies(x, y, includeHead = true) {
    const start = includeHead ? 0 : 1;
    for (let i = start; i < snake.length; i++) {
      if (snake[i].x === x && snake[i].y === y) return true;
    }
    return false;
  }

  function enemyAt(x, y, ignore = null) {
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e === ignore) continue;
      if (e.x === x && e.y === y) return e;
    }
    return null;
  }

  function pickupAt(x, y) {
    for (let i = 0; i < pickups.length; i++) {
      if (pickups[i].x === x && pickups[i].y === y) return pickups[i];
    }
    return null;
  }

  function terminalAt(x, y) {
    for (let i = 0; i < terminals.length; i++) {
      if (terminals[i].x === x && terminals[i].y === y) return terminals[i];
    }
    return null;
  }

  function spawnBurst(cellX, cellY, colors, count) {
    const cx = OX + cellX * GRID + GRID / 2;
    const cy = OY + cellY * GRID + GRID / 2;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.next() * 0.5;
      const sp = 30 + rng.next() * 60;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.3 + rng.next() * 0.2,
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function placeTerminals() {
    terminals = [];
    activeIndex = 0;
    lit = 0;
    const quota = quotaNow();
    const used = new Set();
    for (let i = 0; i < snake.length; i++) used.add(keyOf(snake[i].x, snake[i].y));
    for (let i = 0; i < enemies.length; i++) used.add(keyOf(enemies[i].x, enemies[i].y));
    for (const k of wallSet) used.add(k);
    for (const k of gateMap.keys()) used.add(k);
    const head = snake[0];

    for (let t = 0; t < quota; t++) {
      let placed = null;
      for (let attempt = 0; attempt < 320; attempt++) {
        const x = 1 + Math.floor(rng.next() * (COLS - 2));
        const y = 1 + Math.floor(rng.next() * (ROWS - 2));
        const k = keyOf(x, y);
        if (used.has(k) || cellBlockedAllGates(x, y)) continue;
        if (Math.abs(x - head.x) + Math.abs(y - head.y) < 3) continue;
        let farEnough = true;
        for (let j = 0; j < terminals.length; j++) {
          const tm = terminals[j];
          if (Math.abs(tm.x - x) + Math.abs(tm.y - y) < 2) {
            farEnough = false;
            break;
          }
        }
        if (!farEnough) continue;
        placed = { x, y, collected: false };
        break;
      }
      if (!placed) {
        // Deterministic fallback scan for any free interior cell, then any cell.
        for (let pass = 0; pass < 2 && !placed; pass++) {
          const x0 = pass === 0 ? 1 : 0;
          const x1 = pass === 0 ? COLS - 1 : COLS;
          const y0 = pass === 0 ? 1 : 0;
          const y1 = pass === 0 ? ROWS - 1 : ROWS;
          for (let y = y0; y < y1 && !placed; y++) {
            for (let x = x0; x < x1; x++) {
              const k = keyOf(x, y);
              if (used.has(k) || cellBlockedAllGates(x, y)) continue;
              placed = { x, y, collected: false };
              break;
            }
          }
        }
      }
      if (placed) {
        terminals.push(placed);
        used.add(keyOf(placed.x, placed.y));
      }
    }
  }

  function makeEnemy(def) {
    const rawInterval = Number.isFinite(def.interval) ? def.interval : 0.65;
    const interval = Math.max(0.12, rawInterval / tuning.pressureMul);
    return {
      kind: def.kind,
      x: def.x,
      y: def.y,
      dir: { x: def.dir ? def.dir.x : 1, y: def.dir ? def.dir.y : 0 },
      interval,
      acc: 0,
      stunTimer: 0,
    };
  }

  function spawnEnemies() {
    enemies = [];
    for (let i = 0; i < config.enemies.length; i++) {
      const e = config.enemies[i];
      if (cellBlockedAllGates(e.x, e.y)) continue;
      enemies.push(makeEnemy(e));
    }
  }

  function rollPickupType() {
    const roll = rng.next();
    let type;
    if (roll < 0.28) type = "shield";
    else if (roll < 0.5) type = "slow";
    else if (roll < 0.72) type = "x2";
    else if (roll < 0.86) type = "turbo";
    else type = "life";
    if (type === "life" && lives >= MAX_LIVES) {
      type = roll < 0.6 ? "x2" : "shield";
    }
    return type;
  }

  function findFreeCellForPickup() {
    const head = snake[0];
    for (let attempt = 0; attempt < 240; attempt++) {
      const x = 1 + Math.floor(rng.next() * (COLS - 2));
      const y = 1 + Math.floor(rng.next() * (ROWS - 2));
      if (cellBlockedAllGates(x, y)) continue;
      if (snakeOccupies(x, y, true)) continue;
      if (enemyAt(x, y)) continue;
      if (terminalAt(x, y)) continue;
      if (pickupAt(x, y)) continue;
      if (Math.abs(x - head.x) + Math.abs(y - head.y) < 3) continue;
      return { x, y };
    }
    for (let y = 1; y < ROWS - 1; y++) {
      for (let x = 1; x < COLS - 1; x++) {
        if (cellBlockedAllGates(x, y)) continue;
        if (snakeOccupies(x, y, true)) continue;
        if (enemyAt(x, y)) continue;
        if (terminalAt(x, y)) continue;
        if (pickupAt(x, y)) continue;
        if (Math.abs(x - head.x) + Math.abs(y - head.y) < 2) continue;
        return { x, y };
      }
    }
    return null;
  }

  function spawnPickup(forcedType = null) {
    if (pickups.length >= 2) return null;
    const type = forcedType || rollPickupType();
    const cell = findFreeCellForPickup();
    if (!cell) return null;
    const p = { x: cell.x, y: cell.y, type, age: 0, life: PICKUP_LIFE };
    pickups.push(p);
    spawnBurst(cell.x, cell.y, [PICKUP_INFO[type].color, "#ffffff"], 6);
    return p;
  }

  function findFreeCellForEnemy(minDist = 5) {
    const head = snake[0];
    for (let attempt = 0; attempt < 240; attempt++) {
      const x = 1 + Math.floor(rng.next() * (COLS - 2));
      const y = 1 + Math.floor(rng.next() * (ROWS - 2));
      if (cellBlockedAllGates(x, y)) continue;
      if (snakeOccupies(x, y, true)) continue;
      if (enemyAt(x, y)) continue;
      if (terminalAt(x, y)) continue;
      if (pickupAt(x, y)) continue;
      if (Math.abs(x - head.x) + Math.abs(y - head.y) < minDist) continue;
      return { x, y };
    }
    return null;
  }

  function spawnGuardPacket() {
    if (enemies.length >= maxEnemiesNow()) return;
    const cell = findFreeCellForEnemy(6);
    if (!cell) return;
    enemies.push(
      makeEnemy({
        kind: "hunter",
        x: cell.x,
        y: cell.y,
        dir: { x: cell.x > snake[0].x ? -1 : 1, y: 0 },
        interval: 0.44,
      })
    );
    spawnBurst(cell.x, cell.y, ["#ff2a6d", "#ff9ac0"], 10);
    toastText = "FIREWALL HUNTER DEPLOYED";
    toastTimer = 1.1;
  }

  function spawnRivalGuard() {
    if (enemies.length >= maxEnemiesNow()) return;
    const cell = findFreeCellForEnemy(6);
    if (!cell) return;
    const rivalName = config.rival ? config.rival.name : "RIVAL";
    enemies.push(
      makeEnemy({
        kind: "hunter",
        x: cell.x,
        y: cell.y,
        dir: { x: cell.x > snake[0].x ? -1 : 1, y: 0 },
        interval: 0.44,
      })
    );
    spawnBurst(cell.x, cell.y, ["#ff9ac0", "#ffd166"], 12);
    toastText = `${rivalName} DEPLOYS A HUNTER`;
    toastTimer = 1.5;
  }

  function spawnSafeBurst(colors, count) {
    if (snake.length > 0) spawnBurst(snake[0].x, snake[0].y, colors, count);
  }

  function loadLevel(index, showIntro) {
    levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    config = LEVELS[levelIndex];
    rng = createRng(mixCycleSeed(stageSeed(currentSeed, levelIndex + 1), cycle));
    buildGeometry();

    snake = SNAKE_START.map((s) => ({ x: s.x, y: s.y }));
    dir = { x: 1, y: 0 };
    queue = [];
    moveAcc = 0;
    surgeTimer = 0;
    surgeCooldown = 0;
    slowTimer = 0;
    x2Timer = 0;
    turboTimer = 0;
    invulnTimer = 0;
    shieldActive = false;
    anchorTimer = 0;
    anchorCooldown = 0;
    linkCooldown = 0;
    linkBeam = null;
    bossPhase = 1;
    rivalAcc = 0;
    rivalProgress = 0;
    pickupTimer = config.pickupFirst;
    pickups = [];
    particles = [];
    toastText = "";
    toastTimer = 0;
    banner = null;
    crashBeat = null;
    defeatBeat = null;
    completeBeat = null;

    spawnEnemies();
    placeTerminals();

    if (showIntro && state === "playing") {
      const lines = config.introLines.slice();
      if (cycle > 1) {
        lines.push(
          `CYCLE ${cycle}: TERM x${fmtMul(tuning.enemyHpMul)} PRESSURE x${fmtMul(tuning.pressureMul)} SCORE x${fmtMul(tuning.scoreMul)}`
        );
      }
      const introTime = config.introTime || INTRO_TIME;
      banner = {
        kind: "intro",
        title: `${config.world}-${config.stage} ${config.name}`,
        subtitle: config.subtitle,
        lines,
        age: 0,
        timer: introTime,
        duration: introTime,
        skipDelay: INTRO_SKIP_DELAY,
        skippable: true,
      };
      phase = "intro";
    } else {
      phase = "play";
    }
    message = "";
    stageCheckpoint = captureCheckpoint();
  }

  function beginRun(showIntro, runSeed = baseSeed, startCycle = 1) {
    setCycle(startCycle);
    selectedTier = tierKeyForCycle(cycle);
    currentSeed = runSeed;
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    state = "playing";
    phase = "play";
    animTime = 0;
    titleTime = 0;
    banner = null;
    crashBeat = null;
    defeatBeat = null;
    completeBeat = null;
    message = "";
    titleCheckpoint = null;
    titleChoice = "new";
    stageCheckpoint = null;
    loadLevel(0, showIntro);
  }

  function restoreCheckpoint(cp, showIntro) {
    setCycle(cp.cycle);
    selectedTier = tierKeyForCycle(cycle);
    currentSeed = cp.seed;
    score = cp.score;
    lives = cp.lives;
    elapsed = cp.elapsed;
    state = "playing";
    phase = "play";
    animTime = 0;
    banner = null;
    crashBeat = null;
    defeatBeat = null;
    completeBeat = null;
    message = "";
    titleCheckpoint = null;
    titleChoice = "new";
    stageCheckpoint = cp;
    loadLevel(cp.level - 1, showIntro);
  }

  function reset(seedValue = 1, options = {}) {
    if (seedValue && typeof seedValue === "object") {
      options = seedValue;
      seedValue = 1;
    }
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(seedValue);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    const rawProgress = Object.prototype.hasOwnProperty.call(opts, "progress")
      ? opts.progress
      : emptyProgress();
    progressState = normalizeProgress(rawProgress);

    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    } else if (opts.skipTitle === true) {
      cp = sanitizeCheckpoint(stageCheckpoint);
    }

    currentSeed = cp ? cp.seed : baseSeed;
    rng = createRng(currentSeed);
    state = "title";
    phase = "play";
    score = 0;
    lives = START_LIVES;
    message = "";
    elapsed = 0;
    levelIndex = cp ? cp.level - 1 : 0;
    config = LEVELS[levelIndex] || LEVELS[0];
    setCycle(cp ? cp.cycle : 1);
    snake = [];
    dir = { x: 1, y: 0 };
    queue = [];
    terminals = [];
    activeIndex = 0;
    lit = 0;
    wallSet = new Set();
    wallCells = [];
    bossCells = [];
    gates = [];
    gateMap = new Map();
    enemies = [];
    pickups = [];
    particles = [];
    moveAcc = 0;
    surgeTimer = 0;
    surgeCooldown = 0;
    slowTimer = 0;
    x2Timer = 0;
    turboTimer = 0;
    invulnTimer = 0;
    shieldActive = false;
    pickupTimer = 0;
    animTime = 0;
    titleTime = 0;
    anchorTimer = 0;
    anchorCooldown = 0;
    linkCooldown = 0;
    linkBeam = null;
    bossPhase = 1;
    rivalAcc = 0;
    rivalProgress = 0;
    toastText = "";
    toastTimer = 0;
    banner = null;
    crashBeat = null;
    defeatBeat = null;
    completeBeat = null;
    titleCheckpoint = cp;
    titleChoice = cp ? "continue" : "new";
    selectedTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    stageCheckpoint = cp;

    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(false, baseSeed, cycleForTier(selectedTier));
    }
  }

  function startRun() {
    const cp = titleCheckpoint;
    const cpTier = cp ? tierKeyForCycle(cp.cycle) : null;
    const canContinue = !!cp && selectedTier === cpTier && titleChoice === "continue";
    if (canContinue) {
      restoreCheckpoint(cp, true);
    } else {
      if (!isTierUnlocked(selectedTier, progressState)) return false;
      beginRun(true, baseSeed, cycleForTier(selectedTier));
    }
    titleCheckpoint = null;
    titleChoice = "new";
    return true;
  }

  function queueDir(dx, dy) {
    const last = queue.length > 0 ? queue[queue.length - 1] : dir;
    if (last.x === dx && last.y === dy) return;
    if (last.x === -dx && last.y === -dy) return;
    if (queue.length >= 2) return;
    queue.push({ x: dx, y: dy });
  }

  function shieldBreak(cellX, cellY, toast) {
    shieldActive = false;
    invulnTimer = Math.max(invulnTimer, 1.0);
    spawnBurst(cellX, cellY, ["#58d6ff", "#ffffff", "#a8efff"], 14);
    toastText = toast;
    toastTimer = 1.25;
    beep(180, 0.12, { slide: 90 });
  }

  function respawnSnake() {
    snake = SNAKE_START.map((s) => ({ x: s.x, y: s.y }));
    dir = { x: 1, y: 0 };
    queue = [];
    moveAcc = 0;
    spawnSafeBurst(["#7dffcf", "#ffffff"], 12);
  }

  function fatal(reason, cellX, cellY) {
    spawnBurst(cellX, cellY, ["#ff8b6b", "#ffd166", "#ffffff", "#ff5a2a"], 20);
    spawnBurst(cellX, cellY, ["#7dffcf", "#58d6ff"], 10);
    beep(140, 0.2, { slide: 60 });
    queue = [];
    moveAcc = 0;
    if (lives > 1) {
      lives -= 1;
      crashBeat = {
        age: 0,
        timer: CRASH_BEAT_TIME,
        duration: CRASH_BEAT_TIME,
        cause: reason,
        lives,
        cellX,
        cellY,
      };
      defeatBeat = null;
      phase = "crash";
      message = `${reason} - ${lives} ${lives === 1 ? "SPARE SPARK" : "SPARE SPARKS"} LEFT`;
      return false;
    }
    lives = 0;
    defeatBeat = {
      age: 0,
      timer: DEFEAT_BEAT_TIME,
      duration: DEFEAT_BEAT_TIME,
      cause: reason,
      cellX,
      cellY,
    };
    crashBeat = null;
    phase = "defeat";
    message = reason;
    return true;
  }

  function handleWallCollision(nx, ny) {
    const head = snake[0];
    if (!shieldActive) {
      fatal("CIRCUIT SHORTED", head.x, head.y);
      return;
    }
    shieldBreak(head.x, head.y, "STIM SHIELD ABSORBED WALL");
    const candidates = [
      { x: -dir.y, y: dir.x },
      { x: dir.y, y: -dir.x },
      { x: -dir.x, y: -dir.y },
    ];
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      const cx = head.x + cand.x;
      const cy = head.y + cand.y;
      if (cellBlocked(cx, cy)) continue;
      if (snakeOccupies(cx, cy, true)) continue;
      if (enemyAt(cx, cy)) continue;
      dir = cand;
      queue = [];
      return;
    }
    // Cornered bounce: wrap to the opposite edge if safe.
    const wx = (nx + COLS) % COLS;
    const wy = (ny + ROWS) % ROWS;
    if (!cellBlocked(wx, wy) && !snakeOccupies(wx, wy, true) && !enemyAt(wx, wy)) {
      snake.unshift({ x: wx, y: wy });
      snake.pop();
      queue = [];
      return;
    }
    // Last resort: reverse through the body while invulnerable.
    dir = { x: -dir.x, y: -dir.y };
    queue = [];
  }

  function hitByEnemy(enemy) {
    if (invulnTimer > 0 || state !== "playing" || phase !== "play") return;
    const head = snake[0];
    if (shieldActive) {
      shieldBreak(head.x, head.y, "STIM SHIELD ABSORBED PACKET");
      enemy.stunTimer = Math.max(enemy.stunTimer, 1.4);
      return;
    }
    fatal("FIREWALL PACKET", head.x, head.y);
  }

  function collectPickup(p) {
    const info = PICKUP_INFO[p.type];
    let bonusBase = 75 * (levelIndex + 1) * tuning.bonusMul;
    if (x2Timer > 0) bonusBase *= 2;
    let label = info.label;
    if (p.type === "shield") {
      if (shieldActive) {
        bonusBase += 100 * (levelIndex + 1) * tuning.bonusMul;
        label = "SHIELD BOOST";
      }
      shieldActive = true;
    } else if (p.type === "slow") {
      slowTimer = Math.max(slowTimer, SLOW_TIME);
    } else if (p.type === "x2") {
      x2Timer = Math.max(x2Timer, X2_TIME);
    } else if (p.type === "turbo") {
      turboTimer = Math.max(turboTimer, TURBO_TIME);
      surgeCooldown = Math.max(0, surgeCooldown - 1.5);
    } else if (p.type === "life") {
      if (lives < MAX_LIVES) {
        lives += 1;
      } else {
        bonusBase += 200 * (levelIndex + 1) * tuning.bonusMul;
        label = "SPARE SPARK MAX";
      }
    }
    const bonus = addScore(bonusBase);
    toastText = `${label} +${bonus}`;
    toastTimer = 1.45;
    spawnBurst(p.x, p.y, [info.color, info.edge, "#ffffff"], 14);
    beep(p.type === "life" ? 1040 : 780, 0.08, { slide: p.type === "life" ? 1320 : 1040 });
  }

  function finalOutcomeMessage() {
    if (cycle >= MAX_CYCLE) {
      return `${ENDING_TEXT_BASE} Cycle 99 mastered - all four networks hold eternal.`;
    }
    return `${ENDING_TEXT_BASE} Cycle ${cycle} cleared; Cycle ${nextCycle(cycle)} awaits beyond the Root Vault.`;
  }

  function completeLevel() {
    queue = [];
    moveAcc = 0;
    const isFinal = levelIndex >= LEVELS.length - 1;
    let bonusBase = (250 * (levelIndex + 1) + snake.length * 5) * tuning.bonusMul;
    let rewardLives = 0;
    if (isFinal) {
      // Root Vault reward: the Root Key + Resonance Key restore a spare spark + bonus.
      bonusBase += 500 * tuning.bonusMul;
      if (lives < MAX_LIVES) {
        lives += 1;
        rewardLives = 1;
      }
    }
    const bonusAwarded = addScore(bonusBase);
    spawnSafeBurst(config.pal.particle, 16);

    if (isFinal) {
      const nextC = nextCycle(cycle);
      banner = null;
      crashBeat = null;
      defeatBeat = null;
      completeBeat = {
        age: 0,
        timer: COMPLETE_BEAT_TIME,
        duration: COMPLETE_BEAT_TIME,
        skipDelay: COMPLETE_SKIP_DELAY,
        bonusAwarded,
        rewardLives,
        score,
        elapsed,
        lives,
        cycle,
        nextCycle: nextC,
        maxCycle: cycle >= MAX_CYCLE,
      };
      phase = "complete";
      message = "";
      beep(880, 0.14, { slide: 1320 });
      return;
    }

    const worldClear = config.stage === 3;
    const nextCfg = LEVELS[levelIndex + 1];
    const statBits = [`+${bonusAwarded} BONUS`, `SCORE ${score}`];
    if (cycle > 1) statBits.push(`CYCLE ${cycle}`);
    const worldStory = WORLD_STORY_LINES[config.world];
    const storyLines = worldClear && worldStory
      ? worldStory.slice()
      : wrapLines(config.clearStory, 50);
    const duration = worldClear ? WORLD_CLEAR_TIME : STAGE_CLEAR_TIME;
    banner = {
      kind: "clear",
      worldClear,
      title: worldClear ? `WORLD ${config.world} CLEAR` : "STAGE CLEAR",
      subtitle: worldClear
        ? `${config.world}-${config.stage} ${config.name} - ${config.clearLine}`
        : `${config.world}-${config.stage} ${config.name} - ${config.clearLine}`,
      statLine: statBits.join("  |  "),
      cycleLine: cycle > 1 ? `CYCLE ${cycle}` : "",
      storyLines,
      nextLine: `NEXT: ${nextCfg.world}-${nextCfg.stage} ${nextCfg.name} - ${nextCfg.subtitle}`,
      nextLevel: levelIndex + 1,
      age: 0,
      timer: duration,
      duration,
      skipDelay: CLEAR_SKIP_DELAY,
      skippable: true,
    };
    phase = "clear";
    message = config.clearLine;
    beep(worldClear ? 780 : 740, 0.11, { slide: 1100 });
  }

  function handleBossPhaseChange(prevPhase) {
    if (!config.boss) return;
    const nextPhase = bossPhaseNow();
    if (nextPhase <= prevPhase) return;
    bossPhase = nextPhase;
    if (snake.length > 0) spawnBurst(snake[0].x, snake[0].y, ["#ffffff", "#ffd166"], 10);
    spawnBurst(config.boss.x, config.boss.y, ["#ff4fd8", "#ffd166", "#ffffff"], 16);
    spawnGuardPacket();
    toastText = `${config.boss.name} PHASE ${nextPhase}`;
    toastTimer = 1.9;
    beep(300 + nextPhase * 90, 0.16, { slide: 620 });
  }

  function lightActiveTerminal(nx, ny) {
    const active = activeIndex < terminals.length ? terminals[activeIndex] : null;
    if (!active) return;
    for (let g = 1; g < config.grow; g++) {
      const tail = snake[snake.length - 1];
      snake.push({ x: tail.x, y: tail.y });
    }
    active.collected = true;
    activeIndex++;
    const prevPhase = bossPhase;
    lit++;
    const mult = (surgeTimer > 0 ? 2 : 1) * (x2Timer > 0 ? 2 : 1);
    addScore(100 * (levelIndex + 1) * mult);
    spawnBurst(nx, ny, config.pal.particle, 12);
    beep(660, 0.07, { slide: 990 });
    if (lit >= quotaNow()) {
      completeLevel();
      return;
    }
    handleBossPhaseChange(prevPhase);
    if (config.boss && lit > 0 && lit % 3 === 0) {
      spawnGuardPacket();
    }
    if (lit > 0 && lit % 3 === 0 && pickups.length === 0) {
      spawnPickup();
    }
  }

  function triggerLink() {
    if (state !== "playing" || phase !== "play") return false;
    if (linkCooldown > 0 || activeIndex >= terminals.length) return false;
    const head = snake[0];
    const target = terminals[activeIndex];
    if (!head || !target) return false;
    linkCooldown = LINK_COOLDOWN;
    linkBeam = {
      fromX: head.x,
      fromY: head.y,
      toX: target.x,
      toY: target.y,
      timer: LINK_BEAM_TIME,
      duration: LINK_BEAM_TIME,
    };
    toastText = "X LINK";
    toastTimer = 0.85;
    beep(720, 0.09, { slide: 1180 });
    lightActiveTerminal(target.x, target.y);
    return true;
  }

  function stepSnake() {
    while (queue.length > 0) {
      const cand = queue.shift();
      if (cand.x === -dir.x && cand.y === -dir.y) continue;
      if (cand.x === dir.x && cand.y === dir.y) continue;
      dir = cand;
      break;
    }

    const head = snake[0];
    const nx = head.x + dir.x;
    const ny = head.y + dir.y;

    if (cellBlocked(nx, ny)) {
      handleWallCollision(nx, ny);
      return;
    }

    const active = activeIndex < terminals.length ? terminals[activeIndex] : null;
    const ate = active !== null && nx === active.x && ny === active.y;

    const checkLen = ate ? snake.length : snake.length - 1;
    let selfHit = false;
    for (let i = 0; i < checkLen; i++) {
      if (snake[i].x === nx && snake[i].y === ny) {
        selfHit = true;
        break;
      }
    }

    if (selfHit && invulnTimer <= 0) {
      if (shieldActive) {
        shieldBreak(head.x, head.y, "STIM SHIELD PHASED SELF");
        invulnTimer = Math.max(invulnTimer, 0.95);
      } else {
        fatal("CURRENT LOOPED", nx, ny);
        return;
      }
    }

    snake.unshift({ x: nx, y: ny });
    if (!ate) {
      snake.pop();
    } else {
      lightActiveTerminal(nx, ny);
      if (state !== "playing" || phase !== "play") return;
    }

    // Floating data chip pickup.
    const p = pickupAt(nx, ny);
    if (p) {
      const idx = pickups.indexOf(p);
      if (idx >= 0) pickups.splice(idx, 1);
      collectPickup(p);
    }

    // Enemy packet occupying the new head cell.
    if (state === "playing" && phase === "play" && invulnTimer <= 0) {
      const e = enemyAt(nx, ny);
      if (e) {
        hitByEnemy(e);
        if (state !== "playing" || phase !== "play") return;
      }
    }

    const moveMult = x2Timer > 0 ? 2 : 1;
    if (surgeTimer > 0) addScore(2 * moveMult);
    if (turboTimer > 0) addScore(4 * moveMult);
  }

  function moveSweeper(e) {
    let tx = e.x + e.dir.x;
    let ty = e.y + e.dir.y;
    let blocked = cellBlocked(tx, ty);
    const bodyHit = snakeOccupies(tx, ty, false);
    const other = enemyAt(tx, ty, e);
    if (blocked || bodyHit || other) {
      e.dir = { x: -e.dir.x, y: -e.dir.y };
      tx = e.x + e.dir.x;
      ty = e.y + e.dir.y;
      if (cellBlocked(tx, ty) || snakeOccupies(tx, ty, false) || enemyAt(tx, ty, e)) {
        return;
      }
    }
    e.x = tx;
    e.y = ty;
    if (snake.length > 0 && e.x === snake[0].x && e.y === snake[0].y) {
      hitByEnemy(e);
    }
  }

  function moveHunter(e) {
    const head = snake[0];
    const dirs = [
      { x: 1, y: 0 },
      { x: -1, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -1 },
    ];
    const scored = [];
    for (let i = 0; i < dirs.length; i++) {
      const d = dirs[i];
      const nx = e.x + d.x;
      const ny = e.y + d.y;
      if (cellBlocked(nx, ny)) continue;
      if (snakeOccupies(nx, ny, false)) continue;
      if (enemyAt(nx, ny, e)) continue;
      const dist = Math.abs(nx - head.x) + Math.abs(ny - head.y);
      const reverse = d.x === -e.dir.x && d.y === -e.dir.y ? 1 : 0;
      scored.push({ d, nx, ny, dist, reverse });
    }
    if (scored.length === 0) return;
    scored.sort((a, b) => a.dist - b.dist || a.reverse - b.reverse);
    const pick = scored[0];
    e.dir = pick.d;
    e.x = pick.nx;
    e.y = pick.ny;
    if (e.x === head.x && e.y === head.y) {
      hitByEnemy(e);
    }
  }

  function moveEnemy(e) {
    if (e.stunTimer > 0) return;
    if (e.kind === "sweeper") moveSweeper(e);
    else moveHunter(e);
  }

  function updateEnemies(step) {
    const phaseHaste = bossPhasesNow() > 1 ? 1 + 0.1 * Math.max(0, bossPhase - 1) : 1;
    const timeScale = (slowTimer > 0 ? 0.45 : 1) * phaseHaste;
    for (let i = 0; i < enemies.length; i++) {
      if (state !== "playing" || phase !== "play") break;
      const e = enemies[i];
      if (e.stunTimer > 0) {
        e.stunTimer = Math.max(0, e.stunTimer - step);
        continue;
      }
      e.acc += step * timeScale;
      let guard = 0;
      while (e.acc >= e.interval && guard < 4 && state === "playing" && phase === "play") {
        e.acc -= e.interval;
        guard++;
        moveEnemy(e);
      }
    }
  }

  function updateParticles(step) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= step;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vx *= Math.max(0, 1 - 1.5 * step);
      p.vy *= Math.max(0, 1 - 1.5 * step);
    }
  }

  function updateRival(step) {
    if (!config.rival || state !== "playing" || phase !== "play") return;
    rivalAcc += step * tuning.pressureMul;
    const every = config.rival.every;
    let guard = 0;
    while (
      rivalAcc >= every &&
      guard < 4 &&
      state === "playing" &&
      phase === "play"
    ) {
      rivalAcc -= every;
      guard++;
      rivalProgress++;
      if (rivalProgress >= config.rival.quota) {
        rivalProgress = 0;
        spawnRivalGuard();
      } else {
        toastText = `${config.rival.name} ${rivalProgress}/${config.rival.quota}`;
        toastTimer = 0.9;
      }
    }
  }

  function updatePlaying(input, dt) {
    const step = clampStep(dt);
    if (step <= 0) return;
    animTime += step;
    elapsed += step;

    if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - step);
    updateParticles(step);
    if (linkBeam) {
      linkBeam.timer -= step;
      if (linkBeam.timer <= 0) linkBeam = null;
    }

    if (state !== "playing") return;

    if (completeBeat) {
      completeBeat.age += step;
      if (
        completeBeat.age >= completeBeat.skipDelay &&
        (isHit(input, BUTTON_BITS.A) || isHit(input, BUTTON_BITS.B))
      ) {
        completeBeat.timer = 0;
      } else {
        completeBeat.timer -= step;
      }
      if (completeBeat.timer <= 0) {
        completeBeat = null;
        phase = "play";
        state = "won";
        message = finalOutcomeMessage();
        spawnSafeBurst(config.pal.particle, 24);
      }
      return;
    }

    if (defeatBeat) {
      defeatBeat.age += step;
      defeatBeat.timer -= step;
      if (defeatBeat.timer <= 0) {
        const cause = defeatBeat.cause;
        defeatBeat = null;
        phase = "play";
        state = "over";
        lives = 0;
        message = `SIGNAL LOST: ${cause} on ${config.world}-${config.stage} ${config.name}. The current scattered; retry this stage.`;
      }
      return;
    }

    if (crashBeat) {
      crashBeat.age += step;
      crashBeat.timer -= step;
      if (crashBeat.timer <= 0) {
        const cb = crashBeat;
        crashBeat = null;
        phase = "play";
        respawnSnake();
        invulnTimer = 1.8;
        toastText = "SPARE SPARK REBOOT";
        toastTimer = 1.4;
        message = `${cb.cause} - ${cb.lives} ${cb.lives === 1 ? "SPARE SPARK" : "SPARE SPARKS"} LEFT`;
      }
      return;
    }

    if (banner) {
      banner.age = (banner.age || 0) + step;
      const skipDelay = banner.skipDelay ?? 0.4;
      const wantsSkip =
        banner.skippable &&
        banner.age >= skipDelay &&
        (isHit(input, BUTTON_BITS.A) || isHit(input, BUTTON_BITS.B));
      if (wantsSkip) {
        banner.timer = 0;
      } else {
        banner.timer -= step;
      }
      if (banner.timer <= 0) {
        const ended = banner;
        banner = null;
        if (
          ended.kind === "clear" &&
          ended.nextLevel !== null &&
          ended.nextLevel !== undefined &&
          ended.nextLevel < LEVELS.length
        ) {
          loadLevel(ended.nextLevel, true);
        } else {
          phase = "play";
        }
      }
      return;
    }

    if (phase !== "play") return;

    surgeTimer = Math.max(0, surgeTimer - step);
    surgeCooldown = Math.max(0, surgeCooldown - step);
    slowTimer = Math.max(0, slowTimer - step);
    x2Timer = Math.max(0, x2Timer - step);
    turboTimer = Math.max(0, turboTimer - step);
    invulnTimer = Math.max(0, invulnTimer - step);
    anchorTimer = Math.max(0, anchorTimer - step);
    anchorCooldown = Math.max(0, anchorCooldown - step);
    linkCooldown = Math.max(0, linkCooldown - step);

    if (isHit(input, BUTTON_BITS.A) && surgeCooldown <= 0) {
      surgeTimer = SURGE_TIME;
      surgeCooldown = SURGE_COOLDOWN;
      spawnSafeBurst(["#ffd166", "#fff3b0"], 10);
      toastText = "SURGE!";
      toastTimer = 0.8;
      beep(520, 0.09, { slide: 980 });
    }

    if (isHit(input, BUTTON_BITS.B) && anchorCooldown <= 0) {
      anchorTimer = ANCHOR_TIME;
      anchorCooldown = ANCHOR_COOLDOWN;
      let stalled = 0;
      if (snake.length > 0) {
        const hx = snake[0].x;
        const hy = snake[0].y;
        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          const dist = Math.abs(e.x - hx) + Math.abs(e.y - hy);
          if (dist <= ANCHOR_RADIUS) {
            e.stunTimer = Math.max(e.stunTimer, ANCHOR_STUN_TIME);
            stalled++;
          }
        }
      }
      spawnSafeBurst(["#b58cff", "#5ff5e0", "#ffffff"], 14);
      toastText = stalled > 0 ? `ANCHOR PULSE - ${stalled} STALLED` : "ANCHOR!";
      toastTimer = 1.1;
      beep(340, 0.1, { slide: 220 });
    }

    if (isHit(input, BUTTON_BITS.X) && linkCooldown <= 0) {
      triggerLink();
      if (state !== "playing" || phase !== "play") {
        moveAcc = 0;
        return;
      }
    }

    if (isHit(input, BUTTON_BITS.UP)) queueDir(0, -1);
    if (isHit(input, BUTTON_BITS.DOWN)) queueDir(0, 1);
    if (isHit(input, BUTTON_BITS.LEFT)) queueDir(-1, 0);
    if (isHit(input, BUTTON_BITS.RIGHT)) queueDir(1, 0);

    pickupTimer -= step;
    if (pickupTimer <= 0) {
      spawnPickup();
      pickupTimer = config.pickupEvery + rng.next() * 1.2;
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.age += step;
      if (p.age >= p.life) pickups.splice(i, 1);
    }

    if (anchorTimer > 0) {
      moveAcc = 0;
    } else {
      const speedMul = (surgeTimer > 0 ? SURGE_MULT : 1) * (turboTimer > 0 ? TURBO_FACTOR : 1);
      moveAcc += step * speedMul;
      let guard = 0;
      while (moveAcc >= config.moveInterval && state === "playing" && phase === "play" && guard < 8) {
        moveAcc -= config.moveInterval;
        guard++;
        stepSnake();
      }
    }
    if (state !== "playing" || phase !== "play") {
      moveAcc = 0;
      return;
    }

    updateEnemies(step);
    if (state !== "playing" || phase !== "play") return;
    updateRival(step);
  }

  function stepTitleTier(delta) {
    if (!delta) return false;
    const currentIndex = Math.max(0, TIER_KEYS.indexOf(selectedTier));
    const nextKey = TIER_KEYS[(currentIndex + delta + TIER_KEYS.length) % TIER_KEYS.length];
    if (!nextKey || !isTierUnlocked(nextKey, progressState)) return false;
    selectedTier = nextKey;
    if (titleCheckpoint && selectedTier !== checkpointTierNow()) {
      titleChoice = "new";
    }
    return true;
  }

  function toggleTitleChoice() {
    if (!titleCheckpoint || !continueMatchesSelected()) return false;
    titleChoice = titleChoice === "continue" ? "new" : "continue";
    return true;
  }

  function updateTitle(input, dt) {
    const step = clampStep(dt);
    if (step <= 0) return;
    titleTime += step;
    animTime += step;
    if (isHit(input, BUTTON_BITS.LEFT)) {
      stepTitleTier(-1);
    } else if (isHit(input, BUTTON_BITS.RIGHT)) {
      stepTitleTier(1);
    }
    if (isHit(input, BUTTON_BITS.UP) || isHit(input, BUTTON_BITS.DOWN)) {
      if (titleCheckpoint) toggleTitleChoice();
      else stepTitleTier(isHit(input, BUTTON_BITS.UP) ? -1 : 1);
    }
    if (isHit(input, BUTTON_BITS.X) || isHit(input, BUTTON_BITS.Y)) {
      toggleTitleChoice();
    }
  }

  function renderHud(ctx) {
    const pal = config.pal;
    r(ctx, 0, 0, W, OY - 2, pal.hudBg);
    r(ctx, 0, OY - 2, W, 2, pal.border);

    // Row 1: score, cycle chip, and spare sparks.
    txt(ctx, `SCORE ${String(score).padStart(6, "0")}`, OX, 4, pal.hudText, 11, "left");
    txt(ctx, `SPARK x${lives}`, W - OX, 5, pal.hudDim, 10, "right");
    txt(
      ctx,
      `CYCLE ${cycle} ${tierLabelForCycle(cycle)}`,
      W / 2,
      5,
      "#ffd166",
      8,
      "center"
    );

    // Row 2: world-stage name, terminal quota, surge meter.
    txt(
      ctx,
      `${config.world}-${config.stage} ${config.name}`,
      OX,
      19,
      pal.hudDim,
      9,
      "left"
    );
    const termX = 120;
    txt(ctx, `TERM ${lit}/${quotaNow()}`, termX, 19, pal.hudText, 9, "left");
    const barW = 92;
    const barX = W - OX - barW;
    const barY = 20;
    r(ctx, barX - 1, barY - 1, barW + 2, 10, "#000000");
    r(ctx, barX, barY, barW, 8, pal.panel);
    if (surgeTimer > 0) {
      r(ctx, barX, barY, Math.max(2, Math.round(barW * (surgeTimer / SURGE_TIME))), 8, "#ffd166");
      txt(ctx, "SURGE!", barX + barW / 2, barY - 1, "#3a2400", 8, "center");
    } else if (surgeCooldown > 0) {
      const pct = 1 - surgeCooldown / SURGE_COOLDOWN;
      r(ctx, barX, barY, Math.max(1, Math.round(barW * pct)), 8, pal.borderHi);
    } else {
      const readyPulse = Math.floor(animTime * 5) % 2 === 0;
      r(ctx, barX, barY, barW, 8, readyPulse ? pal.borderHi : pal.border);
    }
    r(ctx, barX - 15, barY - 1, 11, 10, pal.panel);
    txt(ctx, "A", barX - 9.5, barY - 1, pal.hudText, 8, "center");

    // Bottom effect strip.
    let ex = OX;
    const ey = OY + FIELD_H + 2;
    const badges = [];
    if (anchorTimer > 0) badges.push({ text: "ANCHORED", color: "#b58cff" });
    if (config.boss) {
      const phaseTag = bossPhasesNow() > 1 ? ` P${bossPhaseNow()}/${bossPhasesNow()}` : "";
      badges.push({ text: `CORE ${bossLayersLeftNow()}${phaseTag}`, color: "#ff9aa8" });
    }
    if (config.rival) {
      badges.push({
        text: `${rivalTagNow()} ${rivalProgress}/${rivalQuotaNow()}`,
        color: "#ffc45c",
      });
    }
    if (linkCooldown > 0 && badges.length < 4) {
      badges.push({ text: `LINK ${linkCooldown.toFixed(1)}`, color: "#7df9ff" });
    }
    if (shieldActive) badges.push({ text: "SHIELD", color: "#58d6ff" });
    if (slowTimer > 0) badges.push({ text: `CLOCK ${slowTimer.toFixed(1)}`, color: "#a8a6ff" });
    if (x2Timer > 0) badges.push({ text: `x2 ${x2Timer.toFixed(1)}`, color: "#ffd166" });
    if (turboTimer > 0) badges.push({ text: `TURBO ${turboTimer.toFixed(1)}`, color: "#ff9f4a" });
    if (invulnTimer > 0 && !shieldActive) badges.push({ text: "PHASE", color: "#ffffff" });
    if (badges.length === 0) {
      if (config.tutorial === "anchor") {
        txt(ctx, ANCHOR_TUTORIAL_LINE, OX, ey, "#ffd166", 8, "left");
      } else if (config.tutorial === "link") {
        txt(ctx, LINK_TUTORIAL_LINE, OX, ey, "#7df9ff", 8, "left");
      } else {
        txt(ctx, "AMP ONLINE // LINK THE LIT TERMINAL", OX, ey, pal.hudDim, 8, "left");
      }
    } else {
      for (let i = 0; i < badges.length; i++) {
        const b = badges[i];
        txt(ctx, b.text, ex, ey, b.color, 8, "left");
        ex += b.text.length * 5 + 8;
      }
    }
  }

  function renderField(ctx) {
    const pal = config.pal;
    r(ctx, 0, 0, W, H, pal.bg);
    r(ctx, OX, OY, FIELD_W, FIELD_H, pal.field);

    for (let cx = 0; cx <= COLS; cx++) {
      r(ctx, OX + cx * GRID, OY, 1, FIELD_H, cx % 4 === 0 ? pal.gridMajor : pal.gridMinor);
    }
    for (let cy = 0; cy <= ROWS; cy++) {
      r(ctx, OX, OY + cy * GRID, FIELD_W, 1, cy % 4 === 0 ? pal.gridMajor : pal.gridMinor);
    }
    for (let cy = 0; cy <= ROWS; cy += 2) {
      for (let cx = 0; cx <= COLS; cx += 2) {
        r(ctx, OX + cx * GRID - 1, OY + cy * GRID - 1, 2, 2, pal.node);
      }
    }

    // Slow-time visual: subtle sweeping blue scanline traces.
    if (slowTimer > 0) {
      const sx = OX + Math.floor((animTime * 70) % FIELD_W);
      r(ctx, sx, OY, 2, FIELD_H, "rgba(143,140,255,0.28)");
      for (let cy = 0; cy < ROWS; cy++) {
        const off = Math.floor(Math.sin(animTime * 5 + cy) * 2);
        r(ctx, OX + 4 + off, OY + cy * GRID + 5, 2, 2, "#a8a6ff");
        r(ctx, OX + FIELD_W - 6 - off, OY + cy * GRID + 5, 2, 2, "#a8a6ff");
      }
    }

    // Field border brackets.
    const fx = OX;
    const fy = OY;
    const fw = FIELD_W;
    const fh = FIELD_H;
    r(ctx, fx - 2, fy - 2, fw + 4, 2, pal.border);
    r(ctx, fx - 2, fy + fh, fw + 4, 2, pal.border);
    r(ctx, fx - 2, fy, 2, fh, pal.border);
    r(ctx, fx + fw, fy, 2, fh, pal.border);
    r(ctx, fx - 2, fy - 2, 12, 3, pal.borderHi);
    r(ctx, fx - 2, fy - 2, 3, 12, pal.borderHi);
    r(ctx, fx + fw - 10, fy - 2, 12, 3, pal.borderHi);
    r(ctx, fx + fw - 1, fy - 2, 3, 12, pal.borderHi);
    r(ctx, fx - 2, fy + fh - 1, 12, 3, pal.borderHi);
    r(ctx, fx - 2, fy + fh - 10, 3, 12, pal.borderHi);
    r(ctx, fx + fw - 10, fy + fh - 1, 12, 3, pal.borderHi);
    r(ctx, fx + fw - 1, fy + fh - 10, 3, 12, pal.borderHi);

    // Wall blocks.
    for (let i = 0; i < wallCells.length; i++) {
      const c = wallCells[i];
      const x = OX + c.x * GRID;
      const y = OY + c.y * GRID;
      r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, pal.wallFill);
      r(ctx, x + 1, y + 1, GRID - 2, 2, pal.wallEdge);
      r(ctx, x + 1, y + 1, 2, GRID - 2, pal.wallEdge);
      r(ctx, x + 4, y + 4, GRID - 8, GRID - 8, pal.wallHi);
      r(ctx, x + 6, y + 6, 2, 2, pal.wallFill);
    }

    // Boss core (2x2 glowing block); the Root Archon shifts color per phase.
    if (bossCells.length > 0) {
      const phase = bossPhaseNow();
      const phaseCount = bossPhasesNow();
      const pulse = 0.5 + 0.5 * Math.sin(animTime * (6 + phase * 2));
      const bossShell = phase >= 3 ? "#ff2a4d" : phase === 2 ? "#ff4fd8" : pal.boss;
      const bossMid = phase >= 3 ? "#ffffff" : phase === 2 ? "#ffd166" : "#ff5a6e";
      const bossHot = phase >= 3 ? "#fff7c2" : pal.bossHot;
      for (let i = 0; i < bossCells.length; i++) {
        const c = bossCells[i];
        const x = OX + c.x * GRID;
        const y = OY + c.y * GRID;
        r(ctx, x, y, GRID, GRID, bossShell);
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, "#3a0c14");
        r(ctx, x + 2, y + 2, GRID - 4, GRID - 4, pulse > 0.5 ? bossMid : bossShell);
        r(ctx, x + 4, y + 4, GRID - 8, GRID - 8, bossHot);
      }
      const bx = OX + config.boss.x * GRID + config.boss.w * GRID / 2;
      const by = OY + config.boss.y * GRID + config.boss.h * GRID / 2;
      r(ctx, bx - 7, by - 7, 14, 14, "#1a0508");
      r(ctx, bx - 5, by - 5, 10, 10, pulse > 0.4 ? bossShell : bossHot);
      r(ctx, bx - 3, by - 3, 6, 6, bossMid);
      r(ctx, bx - 1, by - 1, 2, 2, "#7a0a1a");
      if (phaseCount > 1) {
        const pipW = phaseCount * 5;
        const px0 = Math.round(bx - pipW / 2);
        const py0 = OY + (config.boss.y + config.boss.h) * GRID + 2;
        for (let p = 0; p < phaseCount; p++) {
          r(ctx, px0 + p * 5, py0, 4, 2, p < phase ? bossHot : "#3a0c14");
        }
      }
    }

    // Locked / unlocked gates.
    for (let i = 0; i < gates.length; i++) {
      const g = gates[i];
      const x = OX + g.x * GRID;
      const y = OY + g.y * GRID;
      const open = lit >= g.unlock;
      if (!open) {
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, pal.gateFill);
        r(ctx, x + 1, y + 1, GRID - 2, 2, pal.gateEdge);
        r(ctx, x + 1, y + 1, 2, GRID - 2, pal.gateEdge);
        for (let bar = 3; bar < GRID - 2; bar += 3) {
          r(ctx, x + bar, y + 2, 1, GRID - 4, pal.gateHi);
        }
        txt(ctx, String(g.unlock), x + GRID / 2, y + 2, pal.gateHi, 7, "center");
      } else {
        r(ctx, x + 2, y + 2, GRID - 4, 1, pal.gateEdge);
        r(ctx, x + 2, y + GRID - 3, GRID - 4, 1, pal.gateEdge);
        r(ctx, x + 2, y + 2, 1, GRID - 4, pal.gateEdge);
        r(ctx, x + GRID - 3, y + 2, 1, GRID - 4, pal.gateEdge);
      }
    }

    // Terminal sockets.
    const activePulse = 0.5 + 0.5 * Math.sin(animTime * 8);
    for (let i = 0; i < terminals.length; i++) {
      const tm = terminals[i];
      const cx = OX + tm.x * GRID + GRID / 2;
      const cy = OY + tm.y * GRID + GRID / 2;
      if (i < activeIndex || tm.collected) {
        r(ctx, cx - 4, cy - 4, 8, 8, pal.termDone);
        r(ctx, cx - 2, cy - 2, 4, 4, pal.termDoneHi);
        r(ctx, cx - 1, cy - 1, 2, 2, pal.termDoneCore);
      } else if (i === activeIndex) {
        const grow = Math.round(activePulse * 2);
        r(ctx, cx - 6 - grow, cy - 6 - grow, 12 + grow * 2, 12 + grow * 2, pal.termActiveRim);
        r(ctx, cx - 5, cy - 5, 10, 10, pal.termActive);
        r(ctx, cx - 3, cy - 3, 6, 6, pal.termActiveMid);
        r(ctx, cx - 1, cy - 1, 2, 2, pal.termActiveCore);
        const b = 8 + grow;
        r(ctx, cx - b, cy - b, 3, 2, pal.termBracket);
        r(ctx, cx - b, cy - b, 2, 3, pal.termBracket);
        r(ctx, cx + b - 2, cy - b, 3, 2, pal.termBracket);
        r(ctx, cx + b - 2, cy - b, 2, 3, pal.termBracket);
        r(ctx, cx - b, cy + b - 2, 3, 2, pal.termBracket);
        r(ctx, cx - b, cy + b - 2, 2, 3, pal.termBracket);
        r(ctx, cx + b - 3, cy + b - 2, 3, 2, pal.termBracket);
        r(ctx, cx + b - 2, cy + b - 3, 2, 3, pal.termBracket);
        if (config.boss) {
          r(ctx, cx - 7, cy - 7, 2, 2, "#ff2a3d");
          r(ctx, cx + 5, cy - 7, 2, 2, "#ff2a3d");
          r(ctx, cx - 7, cy + 5, 2, 2, "#ff2a3d");
          r(ctx, cx + 5, cy + 5, 2, 2, "#ff2a3d");
        }
      } else {
        r(ctx, cx - 4, cy - 4, 8, 8, pal.termDim);
        r(ctx, cx - 2, cy - 2, 4, 4, pal.termDimMid);
        r(ctx, cx - 1, cy - 1, 1, 1, pal.termDimDot);
      }
    }

    // Floating data pickups.
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      const info = PICKUP_INFO[p.type];
      if (p.life - p.age < 2 && Math.floor(animTime * 10) % 2 === 0) continue;
      const bob = Math.round(Math.sin(animTime * 5 + p.x * 0.7) * 1.5);
      const x = OX + p.x * GRID;
      const y = OY + p.y * GRID + bob;
      r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, "#04080c");
      r(ctx, x + 2, y + 2, GRID - 4, GRID - 4, info.color);
      r(ctx, x + 2, y + 2, GRID - 4, 2, info.edge);
      r(ctx, x + 2, y + GRID - 4, GRID - 4, 2, info.edge);
      if (p.type === "shield") {
        r(ctx, x + 5, y + 4, 2, 5, info.edge);
        r(ctx, x + 4, y + 5, 4, 2, info.edge);
      } else if (p.type === "slow") {
        r(ctx, x + 4, y + 4, 4, 4, "#2a2860");
        r(ctx, x + 5, y + 3, 2, 1, info.edge);
        r(ctx, x + 5, y + 5, 1, 2, info.edge);
        r(ctx, x + 6, y + 6, 2, 1, info.edge);
      } else if (p.type === "x2") {
        txt(ctx, "x2", x + GRID / 2, y + 2, "#3a2400", 8, "center");
      } else if (p.type === "life") {
        r(ctx, x + 5, y + 3, 2, 6, "#0b5a45");
        r(ctx, x + 3, y + 5, 6, 2, "#0b5a45");
      } else {
        r(ctx, x + 6, y + 3, 2, 3, "#4a2400");
        r(ctx, x + 4, y + 6, 2, 2, "#4a2400");
        r(ctx, x + 5, y + 8, 1, 1, "#4a2400");
      }
    }

    // X Link trace beam between Amp and the remote-linked terminal.
    if (linkBeam) {
      const lfx = OX + linkBeam.fromX * GRID + GRID / 2;
      const lfy = OY + linkBeam.fromY * GRID + GRID / 2;
      const ltx = OX + linkBeam.toX * GRID + GRID / 2;
      const lty = OY + linkBeam.toY * GRID + GRID / 2;
      const lsegs = Math.max(1, Math.max(Math.abs(ltx - lfx), Math.abs(lty - lfy)));
      for (let i = 0; i <= lsegs; i++) {
        const px = Math.round(lfx + ((ltx - lfx) * i) / lsegs);
        const py = Math.round(lfy + ((lty - lfy) * i) / lsegs);
        r(ctx, px - 1, py - 1, 2, 2, i % 2 === 0 ? "#7df9ff" : "#ffffff");
      }
      r(ctx, ltx - 5, lty - 5, 10, 2, "#7df9ff");
      r(ctx, ltx - 5, lty + 3, 10, 2, "#7df9ff");
    }

    // Enemy firewall packets.
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      const x = OX + e.x * GRID;
      const y = OY + e.y * GRID;
      const stunned = e.stunTimer > 0;
      const pulse = 0.5 + 0.5 * Math.sin(animTime * 12 + i);
      if (e.kind === "sweeper") {
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, stunned ? "#5a4a2a" : "#6b1f0c");
        r(ctx, x + 2, y + 2, GRID - 4, GRID - 4, stunned ? "#c9a24a" : "#ff5a2a");
        r(ctx, x + 3, y + 3, GRID - 6, 2, "#ffb347");
        r(ctx, x + 3, y + GRID - 5, GRID - 6, 2, "#ffb347");
        const cx = x + GRID / 2;
        const cy = y + GRID / 2;
        r(ctx, cx - 2, cy - 2, 4, 4, pulse > 0.5 ? "#fff3b0" : "#ffd166");
        if (e.dir.x !== 0) {
          r(ctx, cx + e.dir.x * 3 - 1, cy - 1, 2, 2, "#6b1f0c");
        } else {
          r(ctx, cx - 1, cy + e.dir.y * 3 - 1, 2, 2, "#6b1f0c");
        }
      } else if (e.kind === "warden") {
        const cx = x + GRID / 2;
        const cy = y + GRID / 2;
        r(ctx, cx - 5, cy - 5, 10, 10, stunned ? "#4a3a5a" : "#2a0b3a");
        r(ctx, cx - 4, cy - 4, 8, 8, stunned ? "#b08aa0" : "#b14dff");
        r(ctx, cx - 2, cy - 2, 4, 4, pulse > 0.5 ? "#ffe66d" : "#ffd166");
        r(ctx, cx - 5, cy - 5, 2, 2, "#ffe66d");
        r(ctx, cx + 3, cy - 5, 2, 2, "#ffe66d");
        r(ctx, cx + e.dir.x * 4 - 1, cy + e.dir.y * 4 - 1, 2, 2, "#2a0b3a");
      } else {
        const cx = x + GRID / 2;
        const cy = y + GRID / 2;
        r(ctx, cx - 5, cy - 5, 10, 10, stunned ? "#5a4a5a" : "#3b0a1a");
        r(ctx, cx - 4, cy - 4, 8, 8, stunned ? "#b08aa0" : "#ff2a6d");
        r(ctx, cx - 2, cy - 2, 4, 4, pulse > 0.5 ? "#ffe0ec" : "#ff9ac0");
        r(ctx, cx + e.dir.x * 3 - 1, cy + e.dir.y * 3 - 1, 2, 2, "#3b0a1a");
        r(ctx, cx - e.dir.x * 3 - 1, cy - e.dir.y * 3 - 1, 2, 2, "#3b0a1a");
      }
      if (slowTimer > 0 && !stunned) {
        r(ctx, x, y, 2, 2, "#a8a6ff");
        r(ctx, x + GRID - 2, y + GRID - 2, 2, 2, "#a8a6ff");
      }
    }

    // Particles.
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }

    // Snake / Amp current, tail to head.
    const surging = surgeTimer > 0;
    const bodyA = surging ? pal.surgeA : pal.snakeA;
    const bodyB = surging ? pal.surgeB : pal.snakeB;
    const inner = surging ? pal.surgeInner : pal.snakeInner;
    const headCol = surging ? pal.surgeHead : pal.snakeHead;
    const rimCol = surging ? pal.surgeRim : pal.snakeRim;
    const flow = Math.floor(animTime * 10) % 3;
    const blinking = invulnTimer > 0 && Math.floor(animTime * 20) % 2 === 0;
    for (let i = snake.length - 1; i >= 0; i--) {
      const seg = snake[i];
      const x = OX + seg.x * GRID;
      const y = OY + seg.y * GRID;
      if (i > 0) {
        const nxt = snake[i - 1];
        if (nxt.y === seg.y && Math.abs(nxt.x - seg.x) === 1) {
          const left = Math.min(seg.x, nxt.x);
          r(ctx, OX + left * GRID + GRID / 2 - 2, y + 4, GRID, 4, bodyA);
        } else if (nxt.x === seg.x && Math.abs(nxt.y - seg.y) === 1) {
          const top = Math.min(seg.y, nxt.y);
          r(ctx, x + 4, OY + top * GRID + GRID / 2 - 2, 4, GRID, bodyA);
        }
      }
      if (i === 0) {
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, rimCol);
        r(ctx, x + 2, y + 2, GRID - 4, GRID - 4, blinking ? "#ffffff" : headCol);
        r(ctx, x + 4, y + 4, 4, 4, surging ? "#ff6b3d" : rimCol);
        if (dir.x > 0) r(ctx, x + 8, y + 4, 2, 1, "#06382a");
        if (dir.x < 0) r(ctx, x + 2, y + 4, 2, 1, "#06382a");
        if (dir.y > 0) r(ctx, x + 4, y + 8, 1, 2, "#06382a");
        if (dir.y < 0) r(ctx, x + 4, y + 2, 1, 2, "#06382a");
        if (shieldActive) {
          const aura = Math.floor(animTime * 8) % 2 === 0;
          const ac = aura ? "#58d6ff" : "#c8f5ff";
          r(ctx, x - 1, y - 1, GRID + 2, 1, ac);
          r(ctx, x - 1, y + GRID, GRID + 2, 1, ac);
          r(ctx, x - 1, y - 1, 1, GRID + 2, ac);
          r(ctx, x + GRID, y - 1, 1, GRID + 2, ac);
        }
      } else {
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, i % 2 === 0 ? bodyA : bodyB);
        r(ctx, x + 3, y + 3, GRID - 6, GRID - 6, inner);
        if ((i + flow) % 3 === 0) {
          r(ctx, x + 5, y + 5, 2, 2, surging ? "#ffffff" : "#d6fff5");
        }
        if (turboTimer > 0 && i % 3 === 0) {
          r(ctx, x + 5, y + 1, 2, 1, "#ffe66d");
        }
      }
    }

    // Sparks while surging around the head.
    if (surging && snake.length > 0) {
      const h = snake[0];
      const hx = OX + h.x * GRID + GRID / 2;
      const hy = OY + h.y * GRID + GRID / 2;
      const jitter = Math.floor(animTime * 20) % 4;
      r(ctx, hx - 10 + jitter, hy - 9, 2, 2, "#ffd166");
      r(ctx, hx + 8, hy - 8 + jitter, 2, 2, "#fff3b0");
      r(ctx, hx - 9, hy + 8, 2, 2, "#ffd166");
      r(ctx, hx + 9 - jitter, hy + 7, 2, 2, "#fff3b0");
    }

    // Anchor hold ring around the head.
    if (anchorTimer > 0 && snake.length > 0) {
      const h = snake[0];
      const hx = OX + h.x * GRID + GRID / 2;
      const hy = OY + h.y * GRID + GRID / 2;
      const wob = Math.floor(animTime * 12) % 2;
      const rad = 12 + wob * 2;
      const ac = wob ? "#b58cff" : "#e6dcff";
      r(ctx, hx - rad, hy - rad, rad * 2, 2, ac);
      r(ctx, hx - rad, hy + rad - 2, rad * 2, 2, ac);
      r(ctx, hx - rad, hy - rad, 2, rad * 2, ac);
      r(ctx, hx + rad - 2, hy - rad, 2, rad * 2, ac);
      r(ctx, hx - 2, hy - 2, 4, 4, "#ffffff");
      r(ctx, hx - 10, hy - rad - 2, 2, 2, "#5ff5e0");
      r(ctx, hx + 8, hy + rad, 2, 2, "#5ff5e0");
    }

    // Toast feedback near the bottom of the field.
    if (toastTimer > 0 && toastText) {
      const ty = OY + FIELD_H - 20;
      const tw = Math.min(FIELD_W - 12, toastText.length * 6 + 14);
      const tx = OX + (FIELD_W - tw) / 2;
      r(ctx, tx, ty, tw, 14, "rgba(2,8,12,0.82)");
      r(ctx, tx, ty, tw, 1, pal.borderHi);
      r(ctx, tx, ty + 13, tw, 1, pal.borderHi);
      txt(ctx, toastText, OX + FIELD_W / 2, ty + 2, pal.hudText, 9, "center");
    }
  }

  function renderIntroBanner(ctx, b) {
    const pal = config.pal;
    r(ctx, 0, 0, W, H, "rgba(2,6,12,0.56)");
    const bw = 304;
    const bh = 136;
    const bx = 8;
    const by = OY + Math.floor((FIELD_H - bh) / 2);
    r(ctx, bx, by, bw, bh, "#040c10");
    r(ctx, bx, by, bw, 2, pal.borderHi);
    r(ctx, bx, by + bh - 2, bw, 2, pal.borderHi);
    r(ctx, bx, by, 2, bh, pal.borderHi);
    r(ctx, bx + bw - 2, by, 2, bh, pal.borderHi);
    txt(ctx, b.title, W / 2, by + 8, pal.hudText, 13, "center");
    if (b.subtitle) {
      txt(ctx, b.subtitle, W / 2, by + 27, pal.hudDim, 8, "center");
    }
    r(ctx, bx + 16, by + 40, bw - 32, 1, pal.border);
    for (let i = 0; i < b.lines.length; i++) {
      const line = String(b.lines[i] || "");
      const tutorialLine =
        line.startsWith("NEW:") || line.startsWith("B ANCHOR") || line.startsWith("X LINK");
      const color = i === 0 ? "#d6fff5" : tutorialLine ? "#ffd166" : pal.hudDim;
      txt(ctx, line, W / 2, by + 46 + i * 13, color, 8, "center");
    }
    const prog = Math.max(0, Math.min(1, b.timer / b.duration));
    r(ctx, bx + 28, by + bh - 22, bw - 56, 5, pal.panel);
    r(ctx, bx + 28, by + bh - 22, Math.round((bw - 56) * prog), 5, pal.borderHi);
    const canSkip = b.age >= (b.skipDelay || 0.35);
    txt(
      ctx,
      canSkip ? "A / B SKIP" : "GET READY",
      W / 2,
      by + bh - 14,
      canSkip ? "#ffd166" : pal.hudDim,
      7,
      "center"
    );
  }

  function renderClearCard(ctx, b) {
    const pal = config.pal;
    r(ctx, 0, 0, W, H, "rgba(2,6,12,0.58)");
    const bx = 10;
    const by = OY + Math.floor((FIELD_H - 168) / 2);
    const bw = 300;
    const bh = 168;
    const accent = b.worldClear ? "#ffd166" : pal.borderHi;
    r(ctx, bx, by, bw, bh, "#040c10");
    r(ctx, bx, by, bw, 2, accent);
    r(ctx, bx, by + bh - 2, bw, 2, accent);
    r(ctx, bx, by, 2, bh, pal.border);
    r(ctx, bx + bw - 2, by, 2, bh, pal.border);
    txt(ctx, b.title, W / 2, by + 8, accent, 14, "center");
    txt(ctx, b.subtitle, W / 2, by + 27, pal.hudText, 8, "center");
    txt(ctx, b.statLine, W / 2, by + 41, "#ffd166", 8, "center");
    r(ctx, bx + 16, by + 53, bw - 32, 1, pal.border);
    let lineY = by + 60;
    for (let i = 0; i < b.storyLines.length; i++) {
      txt(ctx, b.storyLines[i], W / 2, lineY, i === 0 ? "#d6fff5" : "#a9d9cf", 8, "center");
      lineY += 12;
    }
    txt(ctx, b.nextLine, W / 2, lineY + 2, "#7dffcf", 7, "center");
    const prog = Math.max(0, Math.min(1, b.timer / b.duration));
    r(ctx, bx + 30, by + bh - 24, bw - 60, 5, pal.panel);
    r(ctx, bx + 30, by + bh - 24, Math.round((bw - 60) * prog), 5, accent);
    const canSkip = b.age >= (b.skipDelay || 0.45);
    txt(
      ctx,
      canSkip ? "A / B SKIP" : "NODE RESOLVING...",
      W / 2,
      by + bh - 15,
      canSkip ? "#ffd166" : pal.hudDim,
      7,
      "center"
    );
  }

  function drawElectricalBurst(ctx, cellX, cellY, age, tint) {
    const cx = OX + cellX * GRID + GRID / 2;
    const cy = OY + cellY * GRID + GRID / 2;
    const flash = Math.max(0, 1 - age / 0.35);
    if (flash > 0) {
      r(ctx, OX, OY, FIELD_W, FIELD_H, `rgba(255,244,220,${(flash * 0.32).toFixed(2)})`);
      r(ctx, 0, 0, W, H, `rgba(255,90,60,${(flash * 0.10).toFixed(2)})`);
    }
    const ring = 10 + (Math.floor(age * 42) % 10);
    r(ctx, cx - ring, cy - ring, ring * 2, 2, tint);
    r(ctx, cx - ring, cy + ring - 2, ring * 2, 2, tint);
    r(ctx, cx - ring, cy - ring, 2, ring * 2, tint);
    r(ctx, cx + ring - 2, cy - ring, 2, ring * 2, tint);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + age * 3.5;
      const len = 12 + ((i * 13) % 11) + Math.floor((age * 80) % 14);
      const px = cx + Math.round(Math.cos(a) * len);
      const py = cy + Math.round(Math.sin(a) * len);
      const sz = i % 3 === 0 ? 3 : 2;
      r(ctx, px, py, sz, sz, i % 2 === 0 ? "#58d6ff" : "#ffe66d");
      if (i % 4 === 0) {
        const mx = cx + Math.round(Math.cos(a) * (len * 0.55));
        const my = cy + Math.round(Math.sin(a) * (len * 0.55));
        r(ctx, mx, my, 2, 2, "#ffffff");
      }
    }
    // Electric arcs crawling around the struck cell.
    r(ctx, cx - 9, cy - 11, 8, 2, tint);
    r(ctx, cx + 2, cy - 11, 8, 2, tint);
    r(ctx, cx - 11, cy - 9, 2, 7, tint);
    r(ctx, cx + 9, cy - 2, 2, 7, tint);
    r(ctx, cx - 6, cy + 9, 12, 2, tint);
  }

  function renderCrashBeat(ctx, cb) {
    const pal = config.pal;
    drawElectricalBurst(ctx, cb.cellX, cb.cellY, cb.age, "#b58cff");
    const bx = 30;
    const by = 76;
    const bw = 260;
    const bh = 100;
    r(ctx, bx, by, bw, bh, "rgba(8,6,18,0.94)");
    r(ctx, bx, by, bw, 2, "#ff8b6b");
    r(ctx, bx, by + bh - 2, bw, 2, "#ff8b6b");
    r(ctx, bx, by, 2, bh, pal.panel);
    r(ctx, bx + bw - 2, by, 2, bh, pal.panel);
    txt(ctx, "SPARK LOST!", W / 2, by + 8, "#ff8b6b", 15, "center");
    txt(ctx, `${config.world}-${config.stage} ${config.name}`, W / 2, by + 27, pal.hudDim, 7, "center");
    txt(ctx, `CAUSE: ${cb.cause}`, W / 2, by + 40, "#ffd166", 8, "center");
    txt(
      ctx,
      `${cb.lives} ${cb.lives === 1 ? "SPARE SPARK" : "SPARE SPARKS"} LEFT`,
      W / 2,
      by + 54,
      "#d6fff5",
      10,
      "center"
    );
    const prog = Math.max(0, Math.min(1, cb.timer / cb.duration));
    r(ctx, bx + 34, by + 72, bw - 68, 5, pal.panel);
    r(ctx, bx + 34, by + 72, Math.round((bw - 68) * prog), 5, "#ff8b6b");
    txt(ctx, "REBOOTING CURRENT...", W / 2, by + 82, "#b58cff", 7, "center");
  }

  function renderDefeatBeat(ctx, db) {
    const pal = config.pal;
    const pulse = 0.5 + 0.5 * Math.sin(db.age * 14);
    r(ctx, OX, OY, FIELD_W, FIELD_H, `rgba(255,48,40,${(0.08 + pulse * 0.12).toFixed(2)})`);
    drawElectricalBurst(ctx, db.cellX, db.cellY, db.age, "#ff5a6e");
    const bx = 30;
    const by = 66;
    const bw = 260;
    const bh = 116;
    r(ctx, bx, by, bw, bh, "rgba(12,4,8,0.95)");
    r(ctx, bx, by, bw, 2, "#ff5a6e");
    r(ctx, bx, by + bh - 2, bw, 2, "#ff5a6e");
    r(ctx, bx, by, 2, bh, "#3a1018");
    r(ctx, bx + bw - 2, by, 2, bh, "#3a1018");
    txt(ctx, "SIGNAL LOST", W / 2, by + 8, "#ff5a6e", 17, "center");
    txt(ctx, `${config.world}-${config.stage} ${config.name}`, W / 2, by + 30, pal.hudDim, 7, "center");
    txt(ctx, `CAUSE: ${db.cause}`, W / 2, by + 44, "#ffd166", 8, "center");
    txt(ctx, "ALL SPARE SPARKS SPENT", W / 2, by + 58, "#d6fff5", 9, "center");
    txt(ctx, "THE CURRENT FRACTURES - STAGE RETRY READY", W / 2, by + 71, "#ffb3a0", 7, "center");
    const prog = Math.max(0, Math.min(1, db.timer / db.duration));
    r(ctx, bx + 34, by + 88, bw - 68, 5, "#2a0c14");
    r(ctx, bx + 34, by + 88, Math.round((bw - 68) * prog), 5, "#ff5a6e");
    txt(ctx, "SIGNAL FADING...", W / 2, by + 98, "#d98a8a", 7, "center");
  }

  function renderCompleteBeat(ctx, cb) {
    const pal = config.pal;
    r(ctx, 0, 0, W, H, "rgba(4,8,14,0.64)");
    const pulse = 0.5 + 0.5 * Math.sin(cb.age * 3.2);
    for (let i = 0; i < 22; i++) {
      const t = (cb.age * (0.25 + (i % 4) * 0.06) + i * 0.117) % 1;
      const ex = 16 + ((i * 53 + Math.floor(cb.age * 8)) % 288);
      const ey = 208 - Math.floor(t * 170);
      const sz = i % 3 === 0 ? 3 : 2;
      r(ctx, ex, ey, sz, sz, i % 3 === 0 ? "#ffd166" : i % 3 === 1 ? "#5ff5e0" : "#b58cff");
    }
    const cx = 12;
    const cy = 30;
    const cw = 296;
    const ch = 188;
    r(ctx, cx, cy, cw, ch, "rgba(8,10,18,0.96)");
    r(ctx, cx, cy, cw, 2, "#ffd166");
    r(ctx, cx, cy + ch - 2, cw, 2, pal.borderHi);
    r(ctx, cx, cy, 2, ch, "#3a3050");
    r(ctx, cx + cw - 2, cy, 2, ch, "#3a3050");
    const heading = cb.maxCycle
      ? `CYCLE ${MAX_CYCLE} MASTERED`
      : cb.cycle > 1
        ? `CYCLE ${cb.cycle} CLEAR!`
        : "CAMPAIGN COMPLETE";
    txt(ctx, heading, W / 2, cy + 7, "#ffd166", 15, "center");
    txt(ctx, "ROOT ARCHON PURGED - ROOT VAULT SEALED", W / 2, cy + 25, "#ffb3c0", 7, "center");
    const cycleLine = cb.maxCycle
      ? "CYCLE 99 MASTERED - ALL FOUR NETWORKS HOLD ETERNAL"
      : `CYCLE ${cb.cycle} CLEAR - NEXT: CYCLE ${cb.nextCycle}`;
    txt(ctx, cycleLine, W / 2, cy + 37, "#9fdfe8", 9, "center");
    r(ctx, cx + 22, cy + 50, cw - 44, 1, "#3a3050");
    for (let i = 0; i < CAMPAIGN_STORY_LINES.length; i++) {
      txt(ctx, CAMPAIGN_STORY_LINES[i], W / 2, cy + 56 + i * 11, i === 2 ? "#ffd166" : "#e8eef5", 7, "center");
    }
    r(ctx, cx + 22, cy + 92, cw - 44, 1, "#2a3040");
    txt(
      ctx,
      `STAGES ${LEVELS_TOTAL}/${LEVELS_TOTAL}  |  SCORE ${cb.score}  |  TIME ${Math.floor(cb.elapsed)}s`,
      W / 2,
      cy + 98,
      "#c8fdff",
      7,
      "center"
    );
    txt(
      ctx,
      `CLEAR BONUS +${cb.bonusAwarded}  |  SPARE SPARKS ${cb.lives}`,
      W / 2,
      cy + 109,
      "#c8fdff",
      7,
      "center"
    );
    txt(
      ctx,
      cb.rewardLives > 0
        ? "ROOT KEY + RESONANCE KEY: +1 SPARE SPARK + VAULT SEALED"
        : "ROOT KEY + RESONANCE KEY: BONUS SCORE + VAULT SEALED",
      W / 2,
      cy + 120,
      "#ffd166",
      7,
      "center"
    );
    const nextT = tuningFor(cb.nextCycle);
    txt(
      ctx,
      cb.maxCycle
        ? "MAX CYCLE REACHED - THE ROOT VAULT STANDS SEALED"
        : `NEXT CYCLE ${cb.nextCycle}: TERM x${fmtMul(nextT.enemyHpMul)} PRESSURE x${fmtMul(nextT.pressureMul)} SCORE x${fmtMul(nextT.scoreMul)} BONUS x${fmtMul(nextT.bonusMul)}`,
      W / 2,
      cy + 132,
      "#ffd0dc",
      6,
      "center"
    );
    const prog = Math.max(0, Math.min(1, cb.timer / cb.duration));
    r(ctx, cx + 40, cy + 148, cw - 80, 5, "#1c2430");
    r(ctx, cx + 40, cy + 148, Math.round((cw - 80) * prog), 5, pulse > 0.5 ? "#ffd166" : pal.borderHi);
    const canSkip = cb.age >= cb.skipDelay;
    txt(
      ctx,
      canSkip ? "A / B SKIP" : "ARCHIVING BOTH KEYS...",
      W / 2,
      cy + 159,
      canSkip ? "#ffd166" : "#a899d9",
      7,
      "center"
    );
  }

  function renderBanner(ctx, b) {
    if (!b) return;
    if (b.kind === "clear") renderClearCard(ctx, b);
    else renderIntroBanner(ctx, b);
  }

  function renderTitle(ctx) {
    const t = titleTime;
    r(ctx, 0, 0, W, H, "#050b16");

    // Circuit-board background traces and moving sparks.
    for (let row = 0; row < 8; row++) {
      const y = 12 + row * 30;
      r(ctx, 0, y, W, 1, row % 2 === 0 ? "#0c2030" : "#091725");
    }
    for (let col = 0; col < 10; col++) {
      const x = 14 + col * 32;
      r(ctx, x, 0, 1, H, col % 2 === 0 ? "#0c2030" : "#091725");
    }
    for (let i = 0; i < 5; i++) {
      const y = 22 + i * 42;
      const sx = Math.floor((t * (35 + i * 11) + i * 53) % (W + 40)) - 20;
      r(ctx, sx, y, 8, 2, i % 2 === 0 ? "#3cffb8" : "#ffd166");
      r(ctx, sx + 8, y, 2, 8, i % 2 === 0 ? "#1b5e4c" : "#6b4b12");
      r(ctx, sx - 4, y - 2, 4, 6, "#0e2f26");
    }

    // Title logo, with chunky offset shadow.
    txt(ctx, "CIRCUIT", W / 2 + 2, 11, "#7a2c10", 24, "center");
    txt(ctx, "CIRCUIT", W / 2, 10, "#58d6ff", 24, "center");
    txt(ctx, "CIRCUIT", W / 2, 8, "#c8f5ff", 24, "center");
    txt(ctx, "CRAWLER", W / 2 + 2, 33, "#7a2c10", 22, "center");
    txt(ctx, "CRAWLER", W / 2, 32, "#ffd166", 22, "center");
    txt(ctx, "CRAWLER", W / 2, 30, "#fff3b0", 22, "center");

    // Circuit trace into Amp and crawling spark body.
    const ampX = W / 2 - 15;
    const ampY = 57;
    const trailShift = Math.floor(t * 8) % 4;
    for (let i = 0; i < 4; i++) {
      const tx = ampX - 13 - i * 9;
      const ty = ampY + 11 + (i % 2 === 0 ? 0 : 3);
      r(ctx, tx, ty, 7, 5, i % 2 === 0 ? "#23c78a" : "#2ee6a0");
      r(ctx, tx + 2, ty + 2, 3, 2, "#9dffdc");
    }
    r(ctx, 16, ampY + 15, ampX - 18, 2, "#1b5e4c");
    r(ctx, 16, ampY + 15, 6 + trailShift * 3, 2, "#3cffb8");
    drawSpr(ctx, AMP_ROWS, AMP_PALETTE, ampX, ampY, 2);
    r(ctx, ampX - 1, ampY + 4, 2, 2, "#58d6ff");
    r(ctx, ampX + 25, ampY + 4, 2, 2, "#58d6ff");

    txt(ctx, "DATA-SPARK AMP // MAINFRAME RUN", W / 2, 75, "#7dffcf", 8, "center");
    txt(ctx, "Amp wakes in a corrupted mainframe; clear 4 worlds, 12 stages,", W / 2, 86, "#d6fff5", 7, "center");
    txt(ctx, "then reseed every network in a new cycle.", W / 2, 96, "#d6fff5", 7, "center");
    txt(ctx, "D-PAD STEER  A SURGE  B ANCHOR  X LINK", W / 2, 106, "#ffd166", 7, "center");
    txt(ctx, "SELECT TIER  < LEFT / RIGHT >", W / 2, 117, "#8fc9b7", 7, "center");

    // Four tier cards: Easy, Medium, Pro+, Ascend.
    const cardY = 126;
    const cardW = 74;
    const cardH = 48;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, progressState);
      const cleared = progressState.cleared.includes(key);
      const isSelected = key === selectedTier;
      const cx = 6 + i * 77;
      const bg = isSelected ? "#143044" : unlocked ? "#0a1a24" : "#080f16";
      const border = isSelected
        ? "#ffe27a"
        : unlocked
          ? (cleared ? "#3cffb8" : "#2f6b5a")
          : "#26313a";
      r(ctx, cx, cardY, cardW, cardH, bg);
      r(ctx, cx, cardY, cardW, 2, border);
      r(ctx, cx, cardY + cardH - 2, cardW, 2, border);
      r(ctx, cx, cardY, 2, cardH, border);
      r(ctx, cx + cardW - 2, cardY, 2, cardH, border);
      const nameColor = isSelected ? "#fff3b0" : unlocked ? "#c8f5ff" : "#5f7080";
      txt(ctx, tier.name, cx + cardW / 2, cardY + 5, nameColor, 8, "center");
      if (key === "ascend") {
        txt(
          ctx,
          unlocked ? "∞" : "LOCK",
          cx + cardW / 2,
          cardY + 16,
          unlocked ? (isSelected ? "#ffe27a" : "#c8f5ff") : "#5f7080",
          unlocked ? 11 : 7,
          "center"
        );
      } else {
        txt(
          ctx,
          cleared ? "★" : "☆",
          cx + cardW / 2,
          cardY + 16,
          cleared ? "#ffd166" : unlocked ? "#7f96aa" : "#44515e",
          11,
          "center"
        );
      }
      let status = "LOCKED";
      if (unlocked) {
        if (key === "ascend") {
          status = `BEST ${progressState.highestAscend > 0 ? progressState.highestAscend : "-"}`;
        } else {
          status = cleared ? "CLEARED" : "READY";
        }
      }
      txt(
        ctx,
        status,
        cx + cardW / 2,
        cardY + 30,
        unlocked ? (isSelected ? "#ffe27a" : "#8fe3ff") : "#5f7080",
        6,
        "center"
      );
      const tierCycle =
        key === "ascend" ? ascendStartCycle(progressState) : standardTierCycle(key) || 1;
      txt(
        ctx,
        `CYCLE ${tierCycle}`,
        cx + cardW / 2,
        cardY + 39,
        unlocked ? "#9fdfe8" : "#44515e",
        6,
        "center"
      );
    }

    const tc = titleCycleNow();
    const tt = tuningFor(tc);
    txt(
      ctx,
      `SELECTED ${tierLabelForCycle(tc)}  //  CYCLE ${tc}`,
      W / 2,
      178,
      "#ffd166",
      8,
      "center"
    );
    if (tc > 1) {
      txt(
        ctx,
        `TERM x${fmtMul(tt.enemyHpMul)} PRES x${fmtMul(tt.pressureMul)} SCORE x${fmtMul(tt.scoreMul)} BONUS x${fmtMul(tt.bonusMul)}`,
        W / 2,
        189,
        "#ffd0dc",
        6,
        "center"
      );
    } else {
      txt(ctx, "4 WORLDS // 12 STAGES - MAINFRAME TO ROOT VAULT", W / 2, 189, "#ffd166", 6, "center");
    }

    const blink = Math.floor(t * 2.5) % 2 === 0;
    if (titleCheckpoint) {
      const cpCfg = LEVELS[titleCheckpoint.level - 1] || LEVELS[0];
      const cpCycle = normalizeCycle(titleCheckpoint.cycle, 1);
      const contFeasible = continueMatchesSelected();
      const contSel = titleContinuesNow();
      r(ctx, 14, 199, 144, 15, contSel ? "#382a12" : "#101820");
      r(ctx, 14, 199, 144, 1, contSel ? "#ffe27a" : contFeasible ? "#2f4254" : "#1b242c");
      r(ctx, 162, 199, 144, 15, !contSel ? "#382a12" : "#101820");
      r(ctx, 162, 199, 144, 1, !contSel ? "#ffe27a" : "#2f4254");
      const contLabel =
        cpCycle > 1
          ? `CONTINUE ${cpCfg.world}-${cpCfg.stage} C${cpCycle}`
          : `CONTINUE ${cpCfg.world}-${cpCfg.stage}`;
      txt(
        ctx,
        contLabel,
        86,
        203,
        contSel ? "#ffe27a" : contFeasible ? "#7f96aa" : "#44515e",
        7,
        "center"
      );
      txt(ctx, "NEW RUN", 234, 203, !contSel ? "#ffe27a" : "#7f96aa", 7, "center");
      txt(
        ctx,
        "PRESS A / START  |  < > TIER  U/D RUN",
        W / 2,
        218,
        blink ? "#ffe27a" : "#ffb066",
        6,
        "center"
      );
    } else if (blink) {
      r(ctx, 86, 195, 148, 20, "#0a2a22");
      r(ctx, 86, 195, 148, 1, "#3cffb8");
      r(ctx, 86, 214, 148, 1, "#3cffb8");
      txt(ctx, "PRESS A / START", W / 2, 199, "#ffffff", 11, "center");
    }
    txt(ctx, "4 WORLDS // 12 STAGES // 3 SPARES", W / 2, 226, "#4f8a7a", 7, "center");
  }

  function renderEnding(ctx) {
    const t = animTime;
    r(ctx, 0, 0, W, H, "#04101a");
    for (let i = 0; i < 20; i++) {
      const sx = (i * 53 + Math.floor(t * (6 + (i % 3) * 3))) % W;
      const sy = 14 + ((i * 37) % 210);
      r(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#ffd166" : i % 3 === 1 ? "#58d6ff" : "#7dffcf");
    }
    for (let row = 0; row < 6; row++) {
      r(ctx, 0, 26 + row * 36, W, 1, "#0c2a30");
    }
    const heading = cycle > 1 ? `CYCLE ${cycle} CLEAR` : "ROOT VAULT SEALED";
    txt(ctx, heading, W / 2 + 2, 27, "#7a2c10", cycle > 1 ? 22 : 18, "center");
    txt(ctx, heading, W / 2, 25, "#3cffb8", cycle > 1 ? 22 : 18, "center");
    const bob = Math.round(Math.sin(t * 3) * 2);
    drawSpr(ctx, AMP_ROWS, AMP_PALETTE, W / 2 - 18, 64 + bob, 3);
    r(ctx, W / 2 - 34, 96 + bob, 16, 4, "#23c78a");
    r(ctx, W / 2 + 18, 96 + bob, 16, 4, "#23c78a");
    for (let i = 0; i < CAMPAIGN_STORY_LINES.length; i++) {
      txt(ctx, CAMPAIGN_STORY_LINES[i], W / 2, 116 + i * 14, i === 2 ? "#ffd166" : "#d6fff5", 8, "center");
    }
    const cycleLine =
      cycle >= MAX_CYCLE
        ? `CYCLE ${MAX_CYCLE} MASTERED - ALL NETWORKS ETERNAL`
        : `CYCLE ${cycle} CLEAR - NEXT: CYCLE ${nextCycle(cycle)}`;
    txt(ctx, cycleLine, W / 2, 163, "#ffd166", 8, "center");
    txt(ctx, `FINAL SCORE ${String(score).padStart(6, "0")}`, W / 2, 181, "#58d6ff", 12, "center");
    txt(ctx, "FOUR NETWORKS RESTORED // RUN COMPLETE", W / 2, 207, "#8fc9b7", 9, "center");
    txt(ctx, "ROOT VAULT SEALED // NEW CYCLE BECKONS", W / 2, 223, "#4f8a7a", 7, "center");
  }

  function renderOver(ctx) {
    r(ctx, 0, 0, W, H, "rgba(8,2,4,0.66)");
    const bx = 34;
    const by = 66;
    const bw = W - bx * 2;
    const bh = 112;
    r(ctx, bx, by, bw, bh, "#10040a");
    r(ctx, bx, by, bw, 2, "#ff5a6e");
    r(ctx, bx, by + bh - 2, bw, 2, "#ff5a6e");
    txt(ctx, "SIGNAL LOST", W / 2, by + 8, "#ff8b6b", 16, "center");
    txt(ctx, `${config.world}-${config.stage} ${config.name}`, W / 2, by + 29, "#ffb3a0", 8, "center");
    const msgLines = wrapLines(message || "CIRCUIT SHORTED", 46).slice(0, 3);
    for (let i = 0; i < msgLines.length; i++) {
      txt(ctx, msgLines[i], W / 2, by + 43 + i * 11, i === 0 ? "#ffd166" : "#d6fff5", 8, "center");
    }
    txt(
      ctx,
      `SCORE ${String(score).padStart(6, "0")}  STAGE ${config.world}-${config.stage}${cycle > 1 ? `  CYCLE ${cycle}` : ""}`,
      W / 2,
      by + 84,
      "#d6fff5",
      8,
      "center"
    );
    txt(ctx, "A / START RETRY  |  B LIBRARY", W / 2, by + 96, "#d98a8a", 7, "center");
  }

  function render(ctx) {
    if (!ctx) return;
    if (state === "title") {
      renderTitle(ctx);
      return;
    }
    if (state === "won") {
      renderEnding(ctx);
      return;
    }
    renderField(ctx);
    renderHud(ctx);
    if (defeatBeat) {
      renderDefeatBeat(ctx, defeatBeat);
      return;
    }
    if (crashBeat) {
      renderCrashBeat(ctx, crashBeat);
      return;
    }
    if (completeBeat) {
      renderCompleteBeat(ctx, completeBeat);
      return;
    }
    if (banner) {
      renderBanner(ctx, banner);
      return;
    }
    if (state === "over") {
      renderOver(ctx);
    }
  }

  function getState() {
    const isTitle = state === "title";
    const titleContinuing = isTitle && titleContinuesNow();
    let displayLevel = levelIndex + 1;
    if (isTitle) {
      displayLevel = titleContinuing ? titleCheckpoint.level : 1;
    }
    const cfg =
      LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, displayLevel - 1))] || LEVELS[0];
    const displayCycle = isTitle ? titleCycleNow() : cycle;
    const dtune = tuningFor(displayCycle);
    const quota = Math.min(
      MAX_QUOTA,
      Math.max(1, Math.ceil(cfg.quota * dtune.enemyHpMul))
    );
    let label = "";
    if (isTitle) {
      if (titleContinuing) {
        label = `CONTINUE ${cfg.world}-${cfg.stage}${displayCycle > 1 ? ` C${displayCycle}` : ""}`;
      } else {
        label = `STAGE 1-1/${LEVELS_TOTAL}`;
      }
    } else {
      label = `TERM ${lit}/${quota}`;
      if (cfg.boss) {
        const bossMax = Math.min(
          MAX_QUOTA,
          Math.max(1, Math.ceil((cfg.boss.layers || cfg.quota) * dtune.enemyHpMul))
        );
        const phasesRaw = Number(cfg.boss.phases);
        const phases = Number.isFinite(phasesRaw) && phasesRaw > 1 ? Math.min(6, Math.trunc(phasesRaw)) : 1;
        const phaseTag = phases > 1
          ? ` P${Math.min(phases, 1 + Math.floor((lit * phases) / Math.max(1, quota)))}/${phases}`
          : "";
        label += ` CORE ${Math.max(0, bossMax - lit)}/${bossMax}${phaseTag}`;
      }
      if (cfg.rival) {
        label += ` ${cfg.rival.tag || "HEX"} ${rivalProgress}/${cfg.rival.quota}`;
      }
      if (displayCycle > 1) label += ` CYCLE ${displayCycle}`;
    }
    return {
      state,
      score: isTitle ? 0 : score,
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
      lives: isTitle ? START_LIVES : lives,
      time: isTitle ? 0 : Math.round(elapsed * 10) / 10,
      label,
      message: isTitle ? "" : message || "",
    };
  }

  function getCheckpoint() {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won") {
      return {
        v: CHECKPOINT_VERSION,
        seed: currentSeed,
        level: 1,
        world: LEVELS[0].world,
        stage: LEVELS[0].stage,
        cycle: nextCycle(cycle),
        score: 0,
        lives: START_LIVES,
        elapsed: 0,
      };
    }
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  }

  reset(seed, { checkpoint, progress });

  const api = {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      startRun();
    },
    update(input, dt) {
      if (state === "title") {
        updateTitle(input, dt);
        return;
      }
      if (state === "won" || state === "over") return;
      updatePlaying(input, dt);
    },
    render,
    getState,
    getCheckpoint,
  };
  return api;
}
