// LDL-018 Midnight Courier — Wave 3 full campaign (4 worlds x 3 stages)
// Mara delivers sealed parcels across Tower Nocturne, the Lower Spine,
// Lantern Harbor and the Midnight Spire.
// World 1: Tower Nocturne (1-1 Lobby & Lifts, 1-2 Records Floor,
//          1-3 Penthouse Vault — World 1 clear story beat).
// World 2: The Lower Spine (2-1 Service Spine — safe B Courier Dash intro,
//          2-2 Clockwork Gallery — rival Inspector Mercer,
//          2-3 The Midnight Engine — the Clockwarden, World 2 clear).
// World 3: Lantern Harbor (3-1 Tide Gate Freight — safe Chain Dash mastery,
//          3-2 The Halcyon Exchange — rival Auditor Wren,
//          3-3 The Tide Regulator — Tide Warden Osric, World 3 clear).
// World 4: The Midnight Spire (4-1 The Bell Gauntlet — gauntlet,
//          4-2 The Crown Clock — Inspector Mercer rematch,
//          4-3 The Midnight Crown — multi-phase Midnight Regent + finale).
// Controls: D-pad move / ride lifts, A interact / deliver, B Courier Dash
//           (tap B again just after a dash to Chain Dash in Worlds 3-4).
// Cycles: 1..99, scaling enemy pressure, objective seals, bonuses and score.
// START/Home are owned by the console shell.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  ascendStartCycle,
  standardTierCycle,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 22;
const TOTAL_LEVELS = 12;
const CHECKPOINT_VERSION = 1;
const STAGE_SEED_MIX = 0x9e3779b9;
const BASE_LIVES = 3;
const WALK_SPEED = 82;
const ELEV_SPEED = 86;
const CALL_CD = 0.22;
const DELIVER_RADIUS = 14;

// B Courier Dash: short burst with brief i-frames. Mastery / economy verb;
// every stage is still clearable with D-pad + A alone.
const DASH_SPEED = 268;
const DASH_TIME = 0.16;
const DASH_CD = 2.2;
const DASH_INVULN = 0.42;
const CHAIN_WINDOW = 0.42;

// Transition beats (Wave 3.2)
const INTRO_TIME = 1.6;
const LIFE_BEAT_TIME = 1.05;
const DEFEAT_BEAT_TIME = 1.7;
const STAGE_CLEAR_TIME = 2.6;
const WORLD_CLEAR_TIME = 3.0;
const VICTORY_BEAT_TIME = 3.5;
const CLEAR_SKIP_DELAY = 0.4;
const VICTORY_SKIP_DELAY = 0.8;
const HIT_FLASH_TIME = 0.24;
const HIT_SHAKE_TIME = 0.28;

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;

const PICKUP_TYPES = {
  cloak: {
    name: "CLOAK",
    flash: "CLOAK ACTIVE — SECURITY BLIND!",
    color: "#b48cff",
    dark: "#4a2f86",
    light: "#f0e6ff",
    duration: 7,
  },
  speed: {
    name: "SPEED SHOES",
    flash: "SPEED SHOES!",
    color: "#69f0ae",
    dark: "#1f6a4a",
    light: "#e0fff0",
    duration: 10,
  },
  extra: {
    name: "EXTRA TIME",
    flash: "EXTRA TIME +15 SEC",
    color: "#ffe27a",
    dark: "#7a5a1f",
    light: "#fff8d0",
    duration: 0,
  },
  shield: {
    name: "PARCEL SHIELD",
    flash: "PARCEL SHIELD READY!",
    color: "#7fe9ff",
    dark: "#1f5f86",
    light: "#e0fbff",
    duration: 0,
  },
  double: {
    name: "SCORE X2",
    flash: "SCORE X2 ACTIVE!",
    color: "#ff9f5a",
    dark: "#8a4320",
    light: "#fff0dd",
    duration: 10,
  },
  repair: {
    name: "REPAIR",
    flash: "REPAIR KIT",
    color: "#8dffb0",
    dark: "#2a7045",
    light: "#e6fff0",
    duration: 0,
  },
};

const WORLD1_CLEAR_MESSAGE =
  "Three sealed parcels delivered. The penthouse vault opens, Head of Security Voss is exposed, and Tower Nocturne's midnight lock releases. Yet beneath the lobby, the Lower Spine begins to turn, and a fresh set of sealed summons waits in the courier desk.";

const ENDING_LINES = [
  "The final parcel clicks into the penthouse vault.",
  "Mara's sealed deeds expose Head of Security Voss",
  "and release Tower Nocturne from its midnight lock.",
  "Voss can only watch as the lifts fall silent.",
  "By the time the clock strikes twelve, the courier is gone.",
];

const WIN_MESSAGE =
  "The Clockwarden halts and the Midnight Engine settles. Mara's last sealed parcel locks the Lower Spine for good, ending the lockout that bound both tower and undercity. The Midnight Key opens a tide stair to Lantern Harbor.";

const WIN_LINES = [
  "The last parcel locks the Midnight Engine cold.",
  "The Clockwarden yields and the Lower Spine falls quiet.",
  "Mara claims the Midnight Key and seals the old lockout.",
  "At dawn, a fresh sealed summons waits for the next cycle.",
];

const WORLD3_CLEAR_MESSAGE =
  "Tide Warden Osric yields and the Tide Regulator settles. Mara seals the harbor engines and takes the Tide Key, opening the drowned stair up to the Midnight Spire. Above, the Crown Clock begins to strike the final hour.";

const FINAL_VICTORY_MESSAGE =
  "The Midnight Regent falls silent. Mara's last parcel locks the Crown Engine and turns the city's clocks past midnight. The lockout that bound tower, spine, harbor, and spire is broken. A fresh sealed summons waits at the courier desk for the next cycle.";

const FINAL_EPILOGUE = [
  "The Midnight Regent falls silent.",
  "Mara's last parcel locks the Crown Engine cold,",
  "and the city's clocks turn past midnight at last.",
  "Tower, spine, harbor, and spire are free.",
  "By dawn, a fresh sealed summons waits for the next cycle.",
];

const OVER_MESSAGE = "Midnight claims the route. The parcels stay sealed, and Tower Nocturne locks until the courier tries again.";

function stageSeed(runSeed, lvl, cycle = 1) {
  let base = Number(runSeed);
  if (!Number.isFinite(base)) base = 1;
  let h = (Math.floor(base) >>> 0) ^ Math.imul(Math.max(1, lvl | 0), STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return mixCycleSeed(h || 1, cycle);
}

function sanitizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== CHECKPOINT_VERSION) return null;
  const lvl = cp.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > TOTAL_LEVELS) return null;
  const seedNum = Number(cp.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(cp.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const livesNum = Number(cp.lives);
  if (!Number.isFinite(livesNum) || livesNum < 1) return null;
  const cfg = LEVELS[lvl - 1];
  if (cp.world !== undefined && cp.world !== cfg.world) return null;
  if (cp.stage !== undefined && cp.stage !== cfg.stage) return null;
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    cycle: normalizeCycle(cp.cycle),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(BASE_LIVES, Math.floor(livesNum))),
  };
}

function wrapTextLines(text, maxChars = 52, maxLines = 4) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (!cur) cur = w;
    else if ((cur + " " + w).length <= maxChars) cur += " " + w;
    else {
      lines.push(cur);
      cur = w;
      if (lines.length >= maxLines) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  return lines;
}

const TITLE_STARS = [];
for (let i = 0; i < 52; i++) {
  TITLE_STARS.push({
    x: (i * 73 + 17) % 312 + 4,
    y: (i * 47 + 11) % 128 + 6,
    phase: i * 0.73,
    big: i % 7 === 0,
    gold: i % 5 === 0,
  });
}

const THEME_LOBBY = {
  wallA: "#1a2433",
  wallB: "#182230",
  brick: "#202c3e",
  glass: "#0e1724",
  glassLit: "#ffcf5a",
  glassDim: "#243247",
  slab: "#5a6475",
  slabHi: "#7f8ea3",
  slabDark: "#2a3444",
  shaft: "#070c14",
  shaftRail: "#16202e",
  shaftEdge: "#2a3648",
  exterior: "#0d1420",
  extWindow: "#ffcf5a",
  extWindowDim: "#3a4a5e",
  accent: "#2fa4a8",
  accent2: "#ffcf5a",
  hudBg: "#060b14",
  hudLine: "#3a4a5e",
  hudText: "#cfe0ef",
  hudSub: "#8fa3b8",
  hint: "#7b8ea3",
  doorIdle: "#3a2f22",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#9c3b4c",
  guardCoatDark: "#712a38",
  guardCap: "#3b2a4a",
  guardSkin: "#f0c69a",
  frame: "#ffcf5a",
  frameDark: "#c9893a",
  frameInner: "#3a2a1a",
  frameInnerMove: "#2a1f14",
  frameRail: "#8fa3b8",
  frameGlow: "#69f0ae",
  frameGlowMove: "#ffdd55",
  carStyle: "brass",
  bgOuter: "#070d18",
  titleSky: ["#070b1c", "#0b1230", "#101a40", "#172456"],
  titleAccent: "#ffcf5a",
  titleAccent2: "#2fa4a8",
};

const THEME_RECORDS = {
  wallA: "#152a26",
  wallB: "#132420",
  brick: "#1c3831",
  glass: "#0a1815",
  glassLit: "#7cf0c0",
  glassDim: "#1f3b34",
  slab: "#4a6a60",
  slabHi: "#7fa897",
  slabDark: "#223a34",
  shaft: "#05100d",
  shaftRail: "#12261f",
  shaftEdge: "#24443a",
  exterior: "#060f0d",
  extWindow: "#69f0ae",
  extWindowDim: "#24443a",
  accent: "#69f0ae",
  accent2: "#ffcf5a",
  hudBg: "#04100c",
  hudLine: "#2e5a4c",
  hudText: "#d4f5e8",
  hudSub: "#75a696",
  hint: "#6f9c8d",
  doorIdle: "#20322c",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#4a5c7a",
  guardCoatDark: "#33425c",
  guardCap: "#1e2b40",
  guardSkin: "#e8be92",
  frame: "#9fb8c8",
  frameDark: "#5f7a8a",
  frameInner: "#1c2a33",
  frameInnerMove: "#142028",
  frameRail: "#c9dce6",
  frameGlow: "#69f0ae",
  frameGlowMove: "#ffdd55",
  carStyle: "steel",
  bgOuter: "#07110f",
  titleSky: ["#04100c", "#08201a", "#0c2f26", "#134236"],
  titleAccent: "#69f0ae",
  titleAccent2: "#ffcf5a",
};

const THEME_VAULT = {
  wallA: "#241a3a",
  wallB: "#201635",
  brick: "#31224e",
  glass: "#0f0a1e",
  glassLit: "#ff7ad9",
  glassDim: "#3b2a5e",
  slab: "#6a5a8a",
  slabHi: "#a892d8",
  slabDark: "#34284e",
  shaft: "#070413",
  shaftRail: "#1c1330",
  shaftEdge: "#3a2c5e",
  exterior: "#080512",
  extWindow: "#ff6ad5",
  extWindowDim: "#3a2c5e",
  accent: "#ff6ad5",
  accent2: "#ffe27a",
  hudBg: "#080414",
  hudLine: "#4a3370",
  hudText: "#f0e6ff",
  hudSub: "#a48cc8",
  hint: "#9a86bd",
  doorIdle: "#2e2040",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#b23a5c",
  guardCoatDark: "#7a2440",
  guardCap: "#2a1638",
  guardSkin: "#f0c69a",
  frame: "#7fe9ff",
  frameDark: "#3a7fa8",
  frameInner: "#16203a",
  frameInnerMove: "#0f172c",
  frameRail: "#bff6ff",
  frameGlow: "#ff6ad5",
  frameGlowMove: "#ffe27a",
  carStyle: "glass",
  bgOuter: "#0b0716",
  titleSky: ["#080414", "#100a26", "#1a1040", "#26165c"],
  titleAccent: "#ff6ad5",
  titleAccent2: "#ffe27a",
};

const THEME_SPINE = {
  wallA: "#241d1a",
  wallB: "#201916",
  brick: "#352a22",
  glass: "#120f0d",
  glassLit: "#ffb454",
  glassDim: "#40342a",
  slab: "#7a6450",
  slabHi: "#b89a78",
  slabDark: "#3d3228",
  shaft: "#0d0907",
  shaftRail: "#2a1f18",
  shaftEdge: "#4a382c",
  exterior: "#0d0a08",
  extWindow: "#ffb454",
  extWindowDim: "#4a382c",
  accent: "#46d6c4",
  accent2: "#ffb454",
  hudBg: "#0f0b09",
  hudLine: "#4a3a2e",
  hudText: "#f2e4cf",
  hudSub: "#b09a80",
  hint: "#9c8a72",
  doorIdle: "#2c241e",
  doorDone: "#1f5a48",
  doorAccent: "#ffb454",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#8a4f2c",
  guardCoatDark: "#5e3520",
  guardCap: "#2c3440",
  guardSkin: "#f0c69a",
  frame: "#c98a4a",
  frameDark: "#80552c",
  frameInner: "#241c16",
  frameInnerMove: "#1a130e",
  frameRail: "#d8b48a",
  frameGlow: "#46d6c4",
  frameGlowMove: "#ffdd55",
  carStyle: "steel",
  bgOuter: "#0c0907",
  titleSky: ["#0a0806", "#1a120c", "#2a1c12", "#3a281a"],
  titleAccent: "#ffb454",
  titleAccent2: "#46d6c4",
};

const THEME_GALLERY = {
  wallA: "#261b2e",
  wallB: "#21172a",
  brick: "#3b2a4a",
  glass: "#120c1a",
  glassLit: "#ffd27a",
  glassDim: "#45345a",
  slab: "#7a648a",
  slabHi: "#b89cd4",
  slabDark: "#3e2e4e",
  shaft: "#0a0610",
  shaftRail: "#251a33",
  shaftEdge: "#4a3662",
  exterior: "#0c0812",
  extWindow: "#ffd27a",
  extWindowDim: "#4a3662",
  accent: "#ffcf5a",
  accent2: "#ff8ad0",
  hudBg: "#0d0812",
  hudLine: "#4e3a62",
  hudText: "#f4e8ff",
  hudSub: "#b49cc8",
  hint: "#a08cb8",
  doorIdle: "#30243c",
  doorDone: "#1f5a48",
  doorAccent: "#ffd27a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#5a3a8a",
  guardCoatDark: "#3c2660",
  guardCap: "#21163a",
  guardSkin: "#e8be92",
  frame: "#ffcf5a",
  frameDark: "#a87a2c",
  frameInner: "#2a1e3a",
  frameInnerMove: "#1e1430",
  frameRail: "#e8d4ff",
  frameGlow: "#ff8ad0",
  frameGlowMove: "#ffdd55",
  carStyle: "brass",
  clock: true,
  bgOuter: "#0d0814",
  titleSky: ["#0d0814", "#1a1028", "#28163c", "#382050"],
  titleAccent: "#ffcf5a",
  titleAccent2: "#ff8ad0",
};

const THEME_ENGINE = {
  wallA: "#321a1a",
  wallB: "#2b1616",
  brick: "#4a2622",
  glass: "#170b0b",
  glassLit: "#ff7a5a",
  glassDim: "#54302a",
  slab: "#8a5a54",
  slabHi: "#d49a8a",
  slabDark: "#4a2a26",
  shaft: "#0f0606",
  shaftRail: "#2e1919",
  shaftEdge: "#5a2e2a",
  exterior: "#100808",
  extWindow: "#ff7a5a",
  extWindowDim: "#5a2e2a",
  accent: "#ff6a5a",
  accent2: "#ffe27a",
  hudBg: "#120808",
  hudLine: "#5a2e2a",
  hudText: "#ffe8dc",
  hudSub: "#c49a8a",
  hint: "#b08a7c",
  doorIdle: "#3a2220",
  doorDone: "#1f5a48",
  doorAccent: "#ffe27a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#a83a2c",
  guardCoatDark: "#70241c",
  guardCap: "#301614",
  guardSkin: "#f0c69a",
  frame: "#ffb06a",
  frameDark: "#a05a2c",
  frameInner: "#2a1414",
  frameInnerMove: "#1e0e0e",
  frameRail: "#ffd8b8",
  frameGlow: "#ff6a5a",
  frameGlowMove: "#ffe27a",
  carStyle: "glass",
  bgOuter: "#120909",
  titleSky: ["#120909", "#241010", "#381818", "#4c2020"],
  titleAccent: "#ff6a5a",
  titleAccent2: "#ffe27a",
};

const THEME_HARBOR = {
  wallA: "#12242b",
  wallB: "#0f1f26",
  brick: "#1b3440",
  glass: "#08161c",
  glassLit: "#ffcf5a",
  glassDim: "#1e3a44",
  slab: "#4f6a6a",
  slabHi: "#86a6a0",
  slabDark: "#263a3a",
  shaft: "#061014",
  shaftRail: "#132a30",
  shaftEdge: "#24444a",
  exterior: "#071218",
  extWindow: "#ffcf5a",
  extWindowDim: "#24444a",
  accent: "#46d6c4",
  accent2: "#ffb454",
  hudBg: "#050f13",
  hudLine: "#2a4a4e",
  hudText: "#d8f0ea",
  hudSub: "#8fb0a8",
  hint: "#7f9e98",
  doorIdle: "#1e3438",
  doorDone: "#1f5a48",
  doorAccent: "#ffb454",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#3a5a6a",
  guardCoatDark: "#263c48",
  guardCap: "#16262e",
  guardSkin: "#f0c69a",
  frame: "#c98a4a",
  frameDark: "#80552c",
  frameInner: "#142228",
  frameInnerMove: "#0f1a1f",
  frameRail: "#d8b48a",
  frameGlow: "#46d6c4",
  frameGlowMove: "#ffdd55",
  carStyle: "harbor",
  bgOuter: "#071116",
  titleSky: ["#051014", "#0a1e24", "#102c34", "#163a42"],
  titleAccent: "#ffb454",
  titleAccent2: "#46d6c4",
};

const THEME_EXCHANGE = {
  wallA: "#1b2a20",
  wallB: "#17241c",
  brick: "#263a2c",
  glass: "#08140e",
  glassLit: "#ffcf5a",
  glassDim: "#284234",
  slab: "#6a7a5a",
  slabHi: "#a8b890",
  slabDark: "#34402e",
  shaft: "#07100a",
  shaftRail: "#162418",
  shaftEdge: "#2c4030",
  exterior: "#08100b",
  extWindow: "#ffcf5a",
  extWindowDim: "#2c4030",
  accent: "#d9c34a",
  accent2: "#7fe0a0",
  hudBg: "#081009",
  hudLine: "#364a36",
  hudText: "#f2f0d8",
  hudSub: "#a8b090",
  hint: "#95a37e",
  doorIdle: "#24342a",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#3a5a48",
  guardCoatDark: "#263e30",
  guardCap: "#12201a",
  guardSkin: "#e8be92",
  frame: "#d9c34a",
  frameDark: "#8a7a28",
  frameInner: "#18261c",
  frameInnerMove: "#111c14",
  frameRail: "#f0e6a8",
  frameGlow: "#7fe0a0",
  frameGlowMove: "#ffdd55",
  carStyle: "exchange",
  bgOuter: "#08110c",
  titleSky: ["#07100a", "#0e1c12", "#162c1e", "#20392a"],
  titleAccent: "#d9c34a",
  titleAccent2: "#7fe0a0",
};

const THEME_TIDEWORKS = {
  wallA: "#0f2a30",
  wallB: "#0c2328",
  brick: "#1d3e46",
  glass: "#06161a",
  glassLit: "#7fe9ff",
  glassDim: "#1f444e",
  slab: "#4a7278",
  slabHi: "#8fc0c0",
  slabDark: "#244046",
  shaft: "#041014",
  shaftRail: "#0f2a30",
  shaftEdge: "#22505a",
  exterior: "#061216",
  extWindow: "#7fe9ff",
  extWindowDim: "#22505a",
  accent: "#46d6c4",
  accent2: "#ffb454",
  hudBg: "#041014",
  hudLine: "#2e5a60",
  hudText: "#dcf6ff",
  hudSub: "#8fb8c0",
  hint: "#7ea6ae",
  doorIdle: "#1a343c",
  doorDone: "#1f5a48",
  doorAccent: "#7fe9ff",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#2a5a6a",
  guardCoatDark: "#1c3e4a",
  guardCap: "#0e2a34",
  guardSkin: "#f0c69a",
  frame: "#8fc0c0",
  frameDark: "#4a7078",
  frameInner: "#0e2228",
  frameInnerMove: "#0a1a1e",
  frameRail: "#c8f4f8",
  frameGlow: "#46d6c4",
  frameGlowMove: "#ffdd55",
  carStyle: "tideworks",
  bgOuter: "#041014",
  titleSky: ["#031014", "#072026", "#0d3038", "#144049"],
  titleAccent: "#46d6c4",
  titleAccent2: "#ffb454",
};

const THEME_SPIRE = {
  wallA: "#241c2e",
  wallB: "#1e1828",
  brick: "#342a44",
  glass: "#0e0a18",
  glassLit: "#ffcf5a",
  glassDim: "#3a3050",
  slab: "#665a7a",
  slabHi: "#a494c0",
  slabDark: "#322a44",
  shaft: "#080610",
  shaftRail: "#1c162a",
  shaftEdge: "#3a3050",
  exterior: "#0a0812",
  extWindow: "#ff7a5a",
  extWindowDim: "#3a3050",
  accent: "#ff7a5a",
  accent2: "#ffcf5a",
  hudBg: "#0a0710",
  hudLine: "#3e3450",
  hudText: "#f0e6f8",
  hudSub: "#a898b8",
  hint: "#9484a4",
  doorIdle: "#2a2038",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#5a3a5a",
  guardCoatDark: "#3c2640",
  guardCap: "#1c1226",
  guardSkin: "#e8be92",
  frame: "#b08a5a",
  frameDark: "#6a5030",
  frameInner: "#1a1424",
  frameInnerMove: "#130e1a",
  frameRail: "#e0c8a8",
  frameGlow: "#ff7a5a",
  frameGlowMove: "#ffdd55",
  carStyle: "spire",
  bgOuter: "#0a0812",
  titleSky: ["#080610", "#140f20", "#221832", "#302044"],
  titleAccent: "#ff7a5a",
  titleAccent2: "#ffcf5a",
};

const THEME_CROWN = {
  wallA: "#151e3a",
  wallB: "#111830",
  brick: "#1e2a4c",
  glass: "#080c1c",
  glassLit: "#ffcf5a",
  glassDim: "#26345a",
  slab: "#56648a",
  slabHi: "#94a4cc",
  slabDark: "#2a365c",
  shaft: "#050812",
  shaftRail: "#121c36",
  shaftEdge: "#28365e",
  exterior: "#070b18",
  extWindow: "#ffcf5a",
  extWindowDim: "#28365e",
  accent: "#ffcf5a",
  accent2: "#ff7a8a",
  hudBg: "#060a18",
  hudLine: "#32406a",
  hudText: "#e8ecff",
  hudSub: "#9aa8c8",
  hint: "#8694b4",
  doorIdle: "#20284a",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#2a3a6a",
  guardCoatDark: "#1c2850",
  guardCap: "#0e1630",
  guardSkin: "#f0c69a",
  frame: "#ffcf5a",
  frameDark: "#a87a2c",
  frameInner: "#121a36",
  frameInnerMove: "#0c1226",
  frameRail: "#ffe8a8",
  frameGlow: "#ff7a5a",
  frameGlowMove: "#ffdd55",
  carStyle: "crown",
  bgOuter: "#070b18",
  titleSky: ["#05081a", "#0c1436", "#16245a", "#21357a"],
  titleAccent: "#ffcf5a",
  titleAccent2: "#ff7a8a",
};

const THEME_REGENT = {
  wallA: "#2a1420",
  wallB: "#22101a",
  brick: "#3e1e2c",
  glass: "#12060c",
  glassLit: "#ffe27a",
  glassDim: "#4a2434",
  slab: "#7a4a58",
  slabHi: "#c08a98",
  slabDark: "#3e222e",
  shaft: "#0c0408",
  shaftRail: "#24101a",
  shaftEdge: "#4a2434",
  exterior: "#0e050a",
  extWindow: "#ffe27a",
  extWindowDim: "#4a2434",
  accent: "#ff5a6a",
  accent2: "#ffe27a",
  hudBg: "#0c0509",
  hudLine: "#4e2834",
  hudText: "#ffe8ec",
  hudSub: "#c0909c",
  hint: "#a87884",
  doorIdle: "#361a26",
  doorDone: "#1f5a48",
  doorAccent: "#ffe27a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#7a2a3a",
  guardCoatDark: "#521c28",
  guardCap: "#26101a",
  guardSkin: "#f0c69a",
  frame: "#ffb06a",
  frameDark: "#a05a2c",
  frameInner: "#2a121a",
  frameInnerMove: "#1e0c12",
  frameRail: "#ffd8b8",
  frameGlow: "#ff5a6a",
  frameGlowMove: "#ffe27a",
  carStyle: "regent",
  bgOuter: "#0e050a",
  titleSky: ["#0c0408", "#1e0a12", "#32101c", "#461826"],
  titleAccent: "#ff5a6a",
  titleAccent2: "#ffe27a",
};

const LEVELS = [
  {
    id: "1-1",
    world: 1,
    stage: 1,
    worldName: "TOWER NOCTURNE",
    stageName: "LOBBY & LIFTS",
    name: "LOBBY & LIFTS",
    sub: "Tower Nocturne — Ground Lobby",
    clearLine: "Lobby lifts secured. The first sealed parcel climbs toward the archive.",
    time: 80,
    floors: 3,
    bottomY: 208,
    floorGap: 56,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 64, w: 24 },
      { x: 224, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 118 },
      { floor: 1, x: 282 },
      { floor: 2, x: 146 },
    ],
    guards: [
      { floor: 0, lo: 138, hi: 202, x: 160, dir: 1, speed: 28 },
      { floor: 1, lo: 118, hi: 196, x: 182, dir: -1, speed: 31 },
    ],
    dogs: [],
    cameras: [],
    lasers: [],
    gridBars: [],
    boss: null,
    pickups: [
      { floor: 0, x: 32, type: "double", respawn: 16 },
      { floor: 1, x: 32, type: "extra", respawn: 16 },
      { floor: 2, x: 282, type: "shield", respawn: 18 },
    ],
    theme: THEME_LOBBY,
    fail: "LOBBY SEALED AT MIDNIGHT",
  },
  {
    id: "1-2",
    world: 1,
    stage: 2,
    worldName: "TOWER NOCTURNE",
    stageName: "RECORDS FLOOR",
    name: "RECORDS FLOOR",
    sub: "Archive stacks & security wing",
    clearLine: "Archive stacks cleared. Security logs point to the penthouse vault.",
    time: 105,
    floors: 4,
    bottomY: 212,
    floorGap: 42,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 48, w: 24 },
      { x: 148, w: 24 },
      { x: 246, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
      { shaft: 2, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 94 },
      { floor: 1, x: 190 },
      { floor: 2, x: 34 },
      { floor: 3, x: 218 },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 140, x: 126, dir: 1, speed: 48 },
      { floor: 1, lo: 206, hi: 234, x: 220, dir: -1, speed: 54 },
      { floor: 3, lo: 176, hi: 194, x: 184, dir: -1, speed: 58 },
    ],
    dogs: [
      { floor: 0, lo: 190, hi: 236, x: 212, dir: -1, speed: 72, phase: 0 },
      { floor: 1, lo: 104, hi: 136, x: 116, dir: 1, speed: 80, phase: 1.1 },
      { floor: 3, lo: 104, hi: 136, x: 116, dir: 1, speed: 84, phase: 1.8 },
    ],
    cameras: [
      { floor: 1, x: 190, range: 20, speed: 1.8, phase: 0.3 },
      { floor: 2, x: 110, range: 26, speed: 2.0, phase: 1.2 },
      { floor: 3, x: 214, range: 22, speed: 2.2, phase: 0.6 },
    ],
    lasers: [
      { floor: 1, min: 84, max: 138, speed: 34, phase: 0, cycle: 2.4, onFrac: 0.68 },
      { floor: 2, min: 84, max: 138, speed: 38, phase: 1.0, cycle: 2.3, onFrac: 0.68 },
      { floor: 3, min: 84, max: 138, speed: 42, phase: 0.5, cycle: 2.2, onFrac: 0.68 },
    ],
    gridBars: [],
    boss: null,
    pickups: [
      { floor: 0, x: 288, type: "cloak", respawn: 16 },
      { floor: 1, x: 30, type: "speed", respawn: 16 },
      { floor: 1, x: 288, type: "extra", respawn: 16 },
      { floor: 2, x: 288, type: "shield", respawn: 18 },
      { floor: 3, x: 30, type: "double", respawn: 18 },
    ],
    theme: THEME_RECORDS,
    fail: "RECORDS SEALED AT MIDNIGHT",
  },
  {
    id: "1-3",
    world: 1,
    stage: 3,
    worldName: "TOWER NOCTURNE",
    stageName: "PENTHOUSE VAULT",
    name: "PENTHOUSE VAULT",
    sub: "Tower summit — Head of Security",
    clearLine: WORLD1_CLEAR_MESSAGE,
    time: 120,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156, vault: true },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 62, elite: true },
      { floor: 0, lo: 172, hi: 214, x: 196, dir: -1, speed: 66, elite: true },
    ],
    dogs: [],
    cameras: [{ floor: 1, x: 186, range: 30, speed: 2.1, phase: 0.5 }],
    lasers: [
      { floor: 0, min: 104, max: 212, speed: 48, phase: 0, cycle: 2.1, onFrac: 0.72 },
      { floor: 1, min: 94, max: 212, speed: 54, phase: 1.0, cycle: 2.0, onFrac: 0.72 },
    ],
    gridBars: [
      { floor: 2, min: 92, max: 218, speed: 44, phase: 0, glow: "#ff5ac8" },
      { floor: 2, min: 92, max: 218, speed: 58, phase: 1.4, glow: "#ff9f5a" },
      { floor: 2, min: 92, max: 218, speed: 36, phase: 2.9, glow: "#ff5ac8" },
    ],
    boss: {
      floor: 2,
      x: 156,
      lo: 96,
      hi: 216,
      dir: -1,
      speed: 44,
      patrolTime: 3.4,
      chargeWindup: 0.65,
      chargeTime: 1.15,
      chargeSpeed: 135,
      stunTime: 0.95,
      kind: "voss",
      name: "CHIEF VOSS",
      short: "VOSS",
      tag: "HEAD OF SECURITY",
      alertLabel: "VOSS — ALERTED!",
      causeCharge: "VOSS CHARGE!",
      causeContact: "SECURITY CHIEF!",
      causeBolt: "VOSS TASER!",
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "repair", respawn: 18 },
      { floor: 1, x: 32, type: "cloak", respawn: 16 },
      { floor: 1, x: 286, type: "double", respawn: 18 },
      { floor: 2, x: 32, type: "shield", respawn: 18 },
      { floor: 2, x: 286, type: "speed", respawn: 18 },
    ],
    theme: THEME_VAULT,
    fail: "VAULT LOCKED AT MIDNIGHT",
  },
  {
    id: "2-1",
    world: 2,
    stage: 1,
    worldName: "THE LOWER SPINE",
    stageName: "SERVICE SPINE",
    name: "SERVICE SPINE",
    sub: "Lower Spine — NEW VERB: B COURIER DASH",
    clearLine: "Service Spine open. Mara tests courier dash between the copper lifts.",
    tutorial: true,
    time: 95,
    floors: 3,
    bottomY: 208,
    floorGap: 56,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 64, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 118 },
      { floor: 1, x: 282 },
      { floor: 2, x: 146 },
    ],
    guards: [
      { floor: 0, lo: 138, hi: 200, x: 160, dir: 1, speed: 24 },
      { floor: 1, lo: 120, hi: 194, x: 180, dir: -1, speed: 29 },
      { floor: 2, lo: 200, hi: 232, x: 214, dir: -1, speed: 26 },
    ],
    dogs: [],
    cameras: [{ floor: 2, x: 146, range: 22, speed: 1.5, phase: 0.4 }],
    lasers: [],
    gridBars: [],
    boss: null,
    pickups: [
      { floor: 0, x: 32, type: "double", respawn: 16 },
      { floor: 0, x: 286, type: "speed", respawn: 16 },
      { floor: 1, x: 32, type: "extra", respawn: 16 },
      { floor: 2, x: 286, type: "shield", respawn: 18 },
      { floor: 2, x: 32, type: "cloak", respawn: 18 },
    ],
    theme: THEME_SPINE,
    fail: "SPINE SEALED AT MIDNIGHT",
  },
  {
    id: "2-2",
    world: 2,
    stage: 2,
    worldName: "THE LOWER SPINE",
    stageName: "CLOCKWORK GALLERY",
    name: "CLOCKWORK GALLERY",
    sub: "Rival Inspector Mercer patrols the gallery",
    clearLine: "Inspector Mercer is left behind in the clockwork gallery. The toll gate unlocks.",
    time: 112,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156 },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 46 },
      { floor: 1, lo: 112, hi: 212, x: 160, dir: -1, speed: 50 },
    ],
    dogs: [{ floor: 0, lo: 170, hi: 220, x: 196, dir: -1, speed: 62, phase: 0.4 }],
    cameras: [{ floor: 2, x: 186, range: 26, speed: 1.8, phase: 0.5 }],
    lasers: [{ floor: 1, min: 104, max: 212, speed: 38, phase: 0.8, cycle: 2.3, onFrac: 0.68 }],
    gridBars: [],
    boss: {
      floor: 1,
      x: 160,
      lo: 100,
      hi: 222,
      dir: -1,
      speed: 40,
      patrolTime: 3.0,
      chargeWindup: 0.58,
      chargeTime: 1.0,
      chargeSpeed: 120,
      stunTime: 1.0,
      kind: "rival",
      name: "INSPECTOR MERCER",
      short: "MERCER",
      tag: "RIVAL INSPECTOR",
      alertLabel: "MERCER ON THE HUNT!",
      causeCharge: "MERCER RUSH!",
      causeContact: "INSPECTOR MERCER!",
      causeBolt: "MERCER TASER!",
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "cloak", respawn: 16 },
      { floor: 1, x: 32, type: "speed", respawn: 16 },
      { floor: 1, x: 286, type: "shield", respawn: 18 },
      { floor: 2, x: 32, type: "double", respawn: 18 },
      { floor: 2, x: 286, type: "repair", respawn: 18 },
    ],
    theme: THEME_GALLERY,
    fail: "GALLERY LOCKED AT MIDNIGHT",
  },
  {
    id: "2-3",
    world: 2,
    stage: 3,
    worldName: "THE LOWER SPINE",
    stageName: "THE MIDNIGHT ENGINE",
    name: "THE MIDNIGHT ENGINE",
    sub: "Climax — the Clockwarden guards the engine core",
    clearLine: WIN_MESSAGE,
    reward: { name: "MIDNIGHT KEY", score: 2500, life: true },
    time: 128,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156, vault: true },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 54, elite: true },
      { floor: 0, lo: 172, hi: 214, x: 196, dir: -1, speed: 58, elite: true },
    ],
    dogs: [],
    cameras: [{ floor: 1, x: 186, range: 28, speed: 2.0, phase: 0.5 }],
    lasers: [
      { floor: 0, min: 104, max: 212, speed: 42, phase: 0, cycle: 2.1, onFrac: 0.7 },
      { floor: 1, min: 94, max: 212, speed: 48, phase: 1.0, cycle: 2.0, onFrac: 0.7 },
    ],
    gridBars: [
      { floor: 2, min: 92, max: 218, speed: 40, phase: 0, glow: "#ff7a5a" },
      { floor: 2, min: 92, max: 218, speed: 54, phase: 1.4, glow: "#ffe27a" },
      { floor: 2, min: 92, max: 218, speed: 34, phase: 2.9, glow: "#ff7a5a" },
    ],
    boss: {
      floor: 2,
      x: 156,
      lo: 96,
      hi: 216,
      dir: -1,
      speed: 42,
      patrolTime: 3.0,
      chargeWindup: 0.6,
      chargeTime: 1.02,
      chargeSpeed: 122,
      stunTime: 0.98,
      kind: "warden",
      name: "THE CLOCKWARDEN",
      short: "WARDEN",
      tag: "ENGINE WARDEN",
      alertLabel: "CLOCKWARDEN ENRAGED!",
      causeCharge: "WARDEN CHARGE!",
      causeContact: "THE CLOCKWARDEN!",
      causeBolt: "WARDEN TASER!",
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "repair", respawn: 18 },
      { floor: 1, x: 32, type: "cloak", respawn: 16 },
      { floor: 1, x: 286, type: "double", respawn: 18 },
      { floor: 2, x: 32, type: "shield", respawn: 18 },
      { floor: 2, x: 286, type: "speed", respawn: 18 },
    ],
    theme: THEME_ENGINE,
    fail: "ENGINE LOCKED AT MIDNIGHT",
  },
  {
    id: "3-1",
    world: 3,
    stage: 1,
    worldName: "LANTERN HARBOR",
    stageName: "TIDE GATE FREIGHT",
    name: "TIDE GATE FREIGHT",
    sub: "Lantern Harbor — NEW MASTERY: CHAIN DASH",
    clearLine: "Tide Gate freight cleared. Mara chains her dash between the harbor lifts.",
    tutorial: true,
    chainDash: true,
    time: 100,
    floors: 3,
    bottomY: 208,
    floorGap: 56,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 64, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 118 },
      { floor: 1, x: 282 },
      { floor: 2, x: 146 },
    ],
    guards: [
      { floor: 0, lo: 150, hi: 206, x: 176, dir: 1, speed: 24 },
      { floor: 1, lo: 120, hi: 192, x: 154, dir: 1, speed: 26 },
    ],
    dogs: [],
    cameras: [],
    lasers: [],
    gridBars: [],
    boss: null,
    pickups: [
      { floor: 0, x: 32, type: "double", respawn: 16 },
      { floor: 0, x: 286, type: "speed", respawn: 16 },
      { floor: 1, x: 32, type: "extra", respawn: 16 },
      { floor: 1, x: 286, type: "shield", respawn: 18 },
      { floor: 2, x: 32, type: "cloak", respawn: 18 },
      { floor: 2, x: 286, type: "repair", respawn: 18 },
    ],
    theme: THEME_HARBOR,
    fail: "TIDE GATE SEALED AT MIDNIGHT",
  },
  {
    id: "3-2",
    world: 3,
    stage: 2,
    worldName: "LANTERN HARBOR",
    stageName: "THE HALCYON EXCHANGE",
    name: "THE HALCYON EXCHANGE",
    sub: "Rival Auditor Wren audits the exchange floor",
    clearLine: "Auditor Wren's ledger is stamped shut. The Harbor vault lifts open toward the Tide Regulator.",
    chainDash: true,
    time: 116,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156 },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 48, elite: true },
      { floor: 1, lo: 112, hi: 212, x: 160, dir: -1, speed: 52 },
    ],
    dogs: [{ floor: 0, lo: 170, hi: 220, x: 196, dir: -1, speed: 64, phase: 0.4 }],
    cameras: [{ floor: 2, x: 186, range: 26, speed: 1.9, phase: 0.5 }],
    lasers: [{ floor: 1, min: 104, max: 212, speed: 40, phase: 0.8, cycle: 2.3, onFrac: 0.68 }],
    gridBars: [],
    boss: {
      floor: 1,
      x: 160,
      lo: 100,
      hi: 222,
      dir: -1,
      speed: 44,
      patrolTime: 3.0,
      chargeWindup: 0.58,
      chargeTime: 1.0,
      chargeSpeed: 124,
      stunTime: 0.98,
      kind: "auditor",
      name: "AUDITOR WREN",
      short: "WREN",
      tag: "HARBOR AUDITOR",
      alertLabel: "WREN AUDITS THE ROUTE!",
      causeCharge: "WREN'S LEDGER RUSH!",
      causeContact: "AUDITOR WREN!",
      causeBolt: "WREN'S STAMP BOLT!",
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "cloak", respawn: 16 },
      { floor: 1, x: 32, type: "speed", respawn: 16 },
      { floor: 1, x: 286, type: "shield", respawn: 18 },
      { floor: 2, x: 32, type: "double", respawn: 18 },
      { floor: 2, x: 286, type: "repair", respawn: 18 },
    ],
    theme: THEME_EXCHANGE,
    fail: "EXCHANGE SEALED AT MIDNIGHT",
  },
  {
    id: "3-3",
    world: 3,
    stage: 3,
    worldName: "LANTERN HARBOR",
    stageName: "THE TIDE REGULATOR",
    name: "THE TIDE REGULATOR",
    sub: "Climax — Tide Warden Osric guards the harbor engine",
    clearLine: WORLD3_CLEAR_MESSAGE,
    chainDash: true,
    reward: { name: "TIDE KEY", score: 3000, life: true },
    time: 130,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156, vault: true },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 56, elite: true },
      { floor: 0, lo: 172, hi: 214, x: 196, dir: -1, speed: 60, elite: true },
    ],
    dogs: [],
    cameras: [{ floor: 1, x: 186, range: 28, speed: 2.0, phase: 0.5 }],
    lasers: [
      { floor: 0, min: 104, max: 212, speed: 44, phase: 0, cycle: 2.1, onFrac: 0.7 },
      { floor: 1, min: 94, max: 212, speed: 50, phase: 1.0, cycle: 2.0, onFrac: 0.7 },
    ],
    gridBars: [
      { floor: 2, min: 92, max: 218, speed: 42, phase: 0, glow: "#7fe9ff" },
      { floor: 2, min: 92, max: 218, speed: 56, phase: 1.4, glow: "#ffb454" },
      { floor: 2, min: 92, max: 218, speed: 36, phase: 2.9, glow: "#7fe9ff" },
    ],
    boss: {
      floor: 2,
      x: 156,
      lo: 96,
      hi: 216,
      dir: -1,
      speed: 44,
      patrolTime: 3.0,
      chargeWindup: 0.6,
      chargeTime: 1.02,
      chargeSpeed: 126,
      stunTime: 0.96,
      kind: "tide",
      name: "TIDE WARDEN OSRIC",
      short: "OSRIC",
      tag: "HARBOR ENGINE WARDEN",
      alertLabel: "OSRIC — TIDE SURGE!",
      causeCharge: "OSRIC'S TIDE RUSH!",
      causeContact: "TIDE WARDEN OSRIC!",
      causeBolt: "OSRIC'S BRINE BOLT!",
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "repair", respawn: 18 },
      { floor: 1, x: 32, type: "cloak", respawn: 16 },
      { floor: 1, x: 286, type: "double", respawn: 18 },
      { floor: 2, x: 32, type: "shield", respawn: 18 },
      { floor: 2, x: 286, type: "speed", respawn: 18 },
    ],
    theme: THEME_TIDEWORKS,
    fail: "TIDE REGULATOR LOCKED AT MIDNIGHT",
  },
  {
    id: "4-1",
    world: 4,
    stage: 1,
    worldName: "THE MIDNIGHT SPIRE",
    stageName: "THE BELL GAUNTLET",
    name: "THE BELL GAUNTLET",
    sub: "Midnight Spire — gauntlet of bells and storm",
    clearLine: "The Bell Gauntlet falls quiet. Every bell rope cut, Mara climbs to the Crown Clock.",
    chainDash: true,
    time: 124,
    floors: 4,
    bottomY: 212,
    floorGap: 42,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 48, w: 24 },
      { x: 148, w: 24 },
      { x: 246, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
      { shaft: 2, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 94 },
      { floor: 1, x: 190 },
      { floor: 2, x: 34 },
      { floor: 3, x: 218 },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 142, x: 126, dir: 1, speed: 50, elite: true },
      { floor: 1, lo: 206, hi: 236, x: 220, dir: -1, speed: 56 },
      { floor: 2, lo: 110, hi: 160, x: 136, dir: -1, speed: 54 },
      { floor: 3, lo: 176, hi: 196, x: 186, dir: -1, speed: 60, elite: true },
    ],
    dogs: [
      { floor: 0, lo: 180, hi: 234, x: 210, dir: -1, speed: 74, phase: 0 },
      { floor: 1, lo: 104, hi: 136, x: 120, dir: 1, speed: 80, phase: 1.1 },
      { floor: 3, lo: 104, hi: 136, x: 120, dir: 1, speed: 86, phase: 1.8 },
    ],
    cameras: [
      { floor: 1, x: 190, range: 20, speed: 1.9, phase: 0.3 },
      { floor: 2, x: 110, range: 26, speed: 2.1, phase: 1.2 },
      { floor: 3, x: 214, range: 22, speed: 2.3, phase: 0.6 },
    ],
    lasers: [
      { floor: 1, min: 84, max: 138, speed: 36, phase: 0, cycle: 2.4, onFrac: 0.68 },
      { floor: 2, min: 84, max: 138, speed: 40, phase: 1.0, cycle: 2.3, onFrac: 0.68 },
      { floor: 3, min: 84, max: 138, speed: 44, phase: 0.5, cycle: 2.2, onFrac: 0.68 },
    ],
    gridBars: [
      { floor: 2, min: 90, max: 140, speed: 38, phase: 0, glow: "#ffcf5a" },
      { floor: 2, min: 90, max: 140, speed: 48, phase: 1.5, glow: "#ff7a5a" },
    ],
    boss: null,
    pickups: [
      { floor: 0, x: 32, type: "double", respawn: 16 },
      { floor: 0, x: 286, type: "extra", respawn: 16 },
      { floor: 1, x: 32, type: "cloak", respawn: 16 },
      { floor: 1, x: 286, type: "speed", respawn: 18 },
      { floor: 2, x: 286, type: "shield", respawn: 18 },
      { floor: 3, x: 32, type: "double", respawn: 18 },
      { floor: 3, x: 286, type: "repair", respawn: 18 },
    ],
    theme: THEME_SPIRE,
    fail: "BELL GAUNTLET SEALED AT MIDNIGHT",
  },
  {
    id: "4-2",
    world: 4,
    stage: 2,
    worldName: "THE MIDNIGHT SPIRE",
    stageName: "THE CROWN CLOCK",
    name: "THE CROWN CLOCK",
    sub: "Rematch — Inspector Mercer guards the Crown Clock",
    clearLine: "Inspector Mercer yields at the Crown Clock. The hands stop, and the stair to the Midnight Crown opens.",
    chainDash: true,
    time: 126,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156, vault: true },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 50, elite: true },
      { floor: 1, lo: 112, hi: 212, x: 160, dir: -1, speed: 54, elite: true },
    ],
    dogs: [{ floor: 0, lo: 170, hi: 220, x: 196, dir: -1, speed: 68, phase: 0.4 }],
    cameras: [{ floor: 2, x: 186, range: 26, speed: 2.0, phase: 0.5 }],
    lasers: [{ floor: 1, min: 104, max: 212, speed: 42, phase: 0.8, cycle: 2.3, onFrac: 0.68 }],
    gridBars: [
      { floor: 2, min: 92, max: 218, speed: 40, phase: 0, glow: "#ffcf5a" },
      { floor: 2, min: 92, max: 218, speed: 54, phase: 1.4, glow: "#ff7a8a" },
      { floor: 2, min: 92, max: 218, speed: 34, phase: 2.9, glow: "#ffcf5a" },
    ],
    boss: {
      floor: 1,
      x: 160,
      lo: 100,
      hi: 222,
      dir: -1,
      speed: 46,
      patrolTime: 2.8,
      chargeWindup: 0.54,
      chargeTime: 0.96,
      chargeSpeed: 132,
      stunTime: 0.92,
      kind: "rival",
      name: "INSPECTOR MERCER",
      short: "MERCER",
      tag: "RIVAL REMATCH",
      alertLabel: "MERCER REMATCH — RAGE!",
      causeCharge: "MERCER'S SECOND RUSH!",
      causeContact: "INSPECTOR MERCER!",
      causeBolt: "MERCER'S TASER!",
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "cloak", respawn: 16 },
      { floor: 1, x: 32, type: "speed", respawn: 16 },
      { floor: 1, x: 286, type: "shield", respawn: 18 },
      { floor: 2, x: 32, type: "double", respawn: 18 },
      { floor: 2, x: 286, type: "repair", respawn: 18 },
    ],
    theme: THEME_CROWN,
    fail: "CROWN CLOCK LOCKED AT MIDNIGHT",
  },
  {
    id: "4-3",
    world: 4,
    stage: 3,
    worldName: "THE MIDNIGHT SPIRE",
    stageName: "THE MIDNIGHT CROWN",
    name: "THE MIDNIGHT CROWN",
    sub: "Finale — the multi-phase Midnight Regent guards the Crown Engine",
    clearLine: FINAL_VICTORY_MESSAGE,
    chainDash: true,
    reward: { name: "CROWN KEY", score: 2500, life: true },
    time: 132,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156, vault: true },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 58, elite: true },
      { floor: 0, lo: 172, hi: 214, x: 196, dir: -1, speed: 62, elite: true },
    ],
    dogs: [],
    cameras: [{ floor: 1, x: 186, range: 28, speed: 2.1, phase: 0.5 }],
    lasers: [
      { floor: 0, min: 104, max: 212, speed: 46, phase: 0, cycle: 2.1, onFrac: 0.7 },
      { floor: 1, min: 94, max: 212, speed: 52, phase: 1.0, cycle: 2.0, onFrac: 0.7 },
    ],
    gridBars: [
      { floor: 2, min: 92, max: 218, speed: 44, phase: 0, glow: "#ff5a6a" },
      { floor: 2, min: 92, max: 218, speed: 58, phase: 1.4, glow: "#ffe27a" },
      { floor: 2, min: 92, max: 218, speed: 38, phase: 2.9, glow: "#ff5a6a" },
    ],
    boss: {
      floor: 2,
      x: 156,
      lo: 96,
      hi: 216,
      dir: -1,
      speed: 44,
      patrolTime: 2.9,
      chargeWindup: 0.58,
      chargeTime: 1.02,
      chargeSpeed: 132,
      stunTime: 0.95,
      kind: "regent",
      name: "THE MIDNIGHT REGENT",
      short: "REGENT",
      tag: "CROWN ENGINE TYRANT",
      alertLabel: "REGENT — FINAL CHIME!",
      causeCharge: "REGENT'S CROWN RUSH!",
      causeContact: "THE MIDNIGHT REGENT!",
      causeBolt: "REGENT'S CHIME BOLT!",
      phases: 3,
      phaseThresholds: [1, 2],
      phaseAlerts: ["", "REGENT PHASE 2 — STORM BOLTS!", "REGENT PHASE 3 — FINAL CHIME!"],
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "repair", respawn: 18 },
      { floor: 1, x: 32, type: "cloak", respawn: 16 },
      { floor: 1, x: 286, type: "double", respawn: 18 },
      { floor: 2, x: 32, type: "shield", respawn: 18 },
      { floor: 2, x: 286, type: "speed", respawn: 18 },
    ],
    theme: THEME_REGENT,
    fail: "MIDNIGHT CROWN SEALED",
  },
];

// ---------- Small input helpers (D-pad + A / B only) ----------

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

function readAxisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") {
    const v = input.axisX();
    if (v) return v < 0 ? -1 : 1;
  }
  const l = isDown(input, LEFT) || isHit(input, LEFT);
  const r = isDown(input, RIGHT) || isHit(input, RIGHT);
  return (r ? 1 : 0) - (l ? 1 : 0);
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const u = isDown(input, UP) || isHit(input, UP);
  const d = isDown(input, DOWN) || isHit(input, DOWN);
  return (d ? 1 : 0) - (u ? 1 : 0);
}

function box(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function pixelCircle(ctx, cx, cy, r, color) {
  const rr = Math.max(0, Math.round(r));
  for (let dy = -rr; dy <= rr; dy++) {
    const half = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
    box(ctx, cx - half, cy + dy, half * 2 + 1, 1, color);
  }
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    baseSeed: seed,
    progress: emptyProgress(),
    selectedTier: "easy",
    mode: "title",
    phase: "title",
    anim: 0,
    score: 0,
    lives: BASE_LIVES,
    time: 0,
    level: 1,
    delivered: 0,
    message: "",
    levelCfg: LEVELS[0],
    cycle: 1,
    tuning: cycleTuning(1),
    titleCheckpoint: null,
    titleChoice: "new",
    stageCheckpoint: null,
    nextCheckpoint: null,
    player: {
      x: 30,
      floor: 0,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln: 0,
      moving: false,
      dashCd: 0,
      dashTime: 0,
      dashDir: 1,
    },
    cars: [],
    doors: [],
    guards: [],
    dogs: [],
    cameras: [],
    lasers: [],
    gridBars: [],
    pickups: [],
    bolts: [],
    particles: [],
    popups: [],
    boss: null,
    effects: { cloak: 0, speed: 0, double: 0, shield: false },
    introTimer: 0,
    clearTimer: 0,
    clearAge: 0,
    clearKind: "stage",
    clearData: null,
    clearBonus: 0,
    finalBonus: 0,
    hitBeat: null,
    hitFlash: 0,
    hitShake: 0,
    callCd: 0,
    flash: 0,
    flashText: "",
    flashColor: "#ffe27a",
  };

  function floorY(f) {
    const cfg = s.levelCfg;
    return cfg.bottomY - f * cfg.floorGap;
  }

  function refreshTuning() {
    s.cycle = normalizeCycle(s.cycle);
    s.tuning = cycleTuning(s.cycle);
  }

  function tierCycleFor(tierKey) {
    if (tierKey === "ascend") return ascendStartCycle(s.progress);
    return standardTierCycle(tierKey) || 1;
  }

  function checkpointTierKey() {
    return s.titleCheckpoint ? tierKeyForCycle(s.titleCheckpoint.cycle) : null;
  }

  function continueFeasibleNow() {
    return !!(
      s.titleCheckpoint &&
      s.titleChoice === "continue" &&
      s.selectedTier === checkpointTierKey() &&
      isTierUnlocked(s.selectedTier, s.progress)
    );
  }

  function titleCycleNow() {
    if (continueFeasibleNow()) return normalizeCycle(s.titleCheckpoint.cycle);
    return tierCycleFor(s.selectedTier);
  }

  function syncTitleSelection() {
    s.cycle = titleCycleNow();
    refreshTuning();
  }

  function moveTierSelection(delta) {
    const keys = TIERS.map((tier) => tier.key);
    const idx = keys.indexOf(s.selectedTier);
    const next = keys[(idx + delta + keys.length) % keys.length];
    s.selectedTier = next;
    if (s.titleCheckpoint) {
      if (next !== checkpointTierKey()) s.titleChoice = "new";
    } else {
      s.titleChoice = "new";
    }
    syncTitleSelection();
  }

  function scoreGain(base) {
    const mult = s.effects.double > 0 ? 2 : 1;
    return Math.max(0, Math.floor(base * mult * s.tuning.scoreMul));
  }

  function resetPlayer(cfg, invuln) {
    s.player = {
      x: cfg.start.x,
      floor: cfg.start.floor,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln,
      moving: false,
      dashCd: 0,
      dashTime: 0,
      dashDir: 1,
      chainWindow: 0,
      chainUsed: false,
    };
  }

  function initTitle(cp) {
    s.mode = "title";
    s.phase = "title";
    s.anim = 0;
    s.score = 0;
    s.lives = BASE_LIVES;
    s.time = 0;
    s.delivered = 0;
    s.message = "";
    s.titleCheckpoint = cp || null;
    s.titleChoice = cp ? "continue" : "new";
    s.selectedTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    s.nextCheckpoint = null;
    syncTitleSelection();
    s.level = cp ? cp.level : 1;
    s.levelCfg = LEVELS[s.level - 1] || LEVELS[0];
    resetPlayer(s.levelCfg, 0);
    s.cars = [];
    s.doors = [];
    s.guards = [];
    s.dogs = [];
    s.cameras = [];
    s.lasers = [];
    s.gridBars = [];
    s.pickups = [];
    s.bolts = [];
    s.particles = [];
    s.popups = [];
    s.boss = null;
    s.effects = { cloak: 0, speed: 0, double: 0, shield: false };
    s.introTimer = 0;
    s.clearTimer = 0;
    s.clearAge = 0;
    s.clearKind = "stage";
    s.clearData = null;
    s.clearBonus = 0;
    s.finalBonus = 0;
    s.hitBeat = null;
    s.hitFlash = 0;
    s.hitShake = 0;
    s.callCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.flashColor = "#ffe27a";
    s.stageCheckpoint = cp || null;
  }

  function loadLevel(n, opts = {}) {
    const idx = Math.max(0, Math.min(TOTAL_LEVELS - 1, (Number.isFinite(n) ? Math.floor(n) : 1) - 1));
    s.level = idx + 1;
    const cfg = LEVELS[idx];
    s.levelCfg = cfg;
    refreshTuning();
    const pressure = s.tuning.pressureMul;
    const hpScale = s.tuning.enemyHpMul;
    s.rng = createRng(stageSeed(s.seed, s.level, s.cycle));
    s.delivered = 0;
    s.time = Math.max(25, cfg.time / pressure);
    s.message = "";
    s.mode = "playing";
    s.phase = "play";
    s.introTimer = opts.skipIntro ? 0 : INTRO_TIME;
    s.clearTimer = 0;
    s.clearAge = 0;
    s.clearKind = "stage";
    s.clearData = null;
    s.clearBonus = 0;
    s.hitBeat = null;
    s.hitFlash = 0;
    s.hitShake = 0;
    s.nextCheckpoint = null;
    s.callCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.flashColor = cfg.theme.accent2;
    s.particles = [];
    s.popups = [];
    s.bolts = [];
    s.effects = { cloak: 0, speed: 0, double: 0, shield: false };
    resetPlayer(cfg, opts.skipIntro ? 0.4 : 1.0);

    s.cars = cfg.cars.map((c, i) => {
      const sh = cfg.shafts[c.shaft ?? i];
      const f = c.floor;
      return {
        shaft: c.shaft ?? i,
        x: sh.x,
        w: sh.w,
        y: floorY(f),
        floor: f,
        targetFloor: f,
        moving: false,
      };
    });
    const sealCount = Math.max(1, Math.round(hpScale));
    s.doors = cfg.doors.map((d) => ({
      floor: d.floor,
      x: d.x,
      delivered: false,
      vault: !!d.vault,
      seal: sealCount,
      sealMax: sealCount,
    }));
    s.guards = cfg.guards.map((g, i) => ({
      ...g,
      speed: (g.speed ?? 30) * pressure,
      dir: g.dir ?? 1,
      phase: i * 0.37,
    }));
    s.dogs = cfg.dogs.map((d, i) => ({
      ...d,
      speed: (d.speed ?? 60) * pressure,
      dir: d.dir ?? 1,
      phase: d.phase ?? i * 0.8,
      sniffing: false,
    }));
    s.cameras = cfg.cameras.map((c) => ({
      ...c,
      speed: (c.speed ?? 2) * pressure,
      charge: 0,
      cd: 0,
      beamX: c.x,
      detecting: false,
    }));
    s.lasers = cfg.lasers.map((l) => ({
      ...l,
      speed: l.speed * pressure,
      cycle: (l.cycle ?? 2.4) / pressure,
      x: l.min,
      on: true,
    }));
    s.gridBars = cfg.gridBars.map((b, i) => ({
      ...b,
      speed: b.speed * pressure,
      x: b.min,
      y: floorY(Number.isFinite(b.floor) ? b.floor : cfg.floors - 1),
      idx: i,
    }));
    s.pickups = cfg.pickups.map((p, i) => ({
      ...p,
      respawn: (p.respawn ?? 16) / Math.max(1, Math.sqrt(s.tuning.bonusMul)),
      idx: i,
      active: true,
      respawnTimer: 0,
    }));
    s.boss = cfg.boss
      ? {
          ...cfg.boss,
          state: "patrol",
          timer: cfg.boss.patrolTime / pressure,
          boltCd: 1.8 / pressure,
          enraged: false,
          phase: 1,
          maxPhases: Math.max(
            1,
            Math.min(4, Number.isFinite(cfg.boss.phases) ? Math.floor(cfg.boss.phases) : 1),
          ),
          phaseThresholds: Array.isArray(cfg.boss.phaseThresholds)
            ? cfg.boss.phaseThresholds.slice()
            : null,
          phaseAlerts: Array.isArray(cfg.boss.phaseAlerts) ? cfg.boss.phaseAlerts.slice() : null,
        }
      : null;

    s.stageCheckpoint = {
      v: CHECKPOINT_VERSION,
      seed: s.seed,
      level: s.level,
      world: cfg.world,
      stage: cfg.stage,
      cycle: s.cycle,
      score: Math.max(0, Math.floor(s.score)),
      lives: Math.max(1, Math.min(BASE_LIVES, Math.floor(s.lives))),
    };
  }

  function beginRun(runSeed, skipIntro, startCycle = 1) {
    s.seed = runSeed;
    s.cycle = normalizeCycle(startCycle);
    refreshTuning();
    s.mode = "playing";
    s.phase = "play";
    s.anim = 0;
    s.score = 0;
    s.lives = BASE_LIVES;
    s.delivered = 0;
    s.message = "";
    s.finalBonus = 0;
    s.titleCheckpoint = null;
    s.nextCheckpoint = null;
    loadLevel(1, { skipIntro: !!skipIntro });
  }

  function restoreCheckpoint(cp, skipIntro) {
    s.seed = cp.seed;
    s.cycle = normalizeCycle(cp.cycle);
    refreshTuning();
    s.score = cp.score;
    s.lives = Math.max(1, Math.min(BASE_LIVES, cp.lives));
    s.message = "";
    s.finalBonus = 0;
    s.anim = 0;
    s.titleCheckpoint = null;
    s.nextCheckpoint = null;
    s.mode = "playing";
    s.phase = "play";
    loadLevel(cp.level, { skipIntro: !!skipIntro });
  }

  function reset(newSeed = 1, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    const parsed = Number(newSeed);
    const base = Number.isFinite(parsed) ? Math.floor(parsed) : 1;
    s.baseSeed = base;
    s.progress = normalizeProgress(
      Object.prototype.hasOwnProperty.call(opts, "progress") ? opts.progress : emptyProgress(),
    );
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    }
    s.seed = cp ? cp.seed : base;
    s.rng = createRng(s.seed);
    s.cycle = cp ? normalizeCycle(cp.cycle) : 1;
    s.selectedTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    refreshTuning();
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, true);
      else beginRun(base, true, 1);
    } else {
      initTitle(cp);
    }
  }

  function startRun() {
    if (s.mode !== "title") return false;
    if (!isTierUnlocked(s.selectedTier, s.progress)) return false;
    if (continueFeasibleNow()) {
      const cp = s.titleCheckpoint;
      restoreCheckpoint(cp, false);
    } else {
      beginRun(s.baseSeed, false, tierCycleFor(s.selectedTier));
    }
    s.titleCheckpoint = null;
    return true;
  }

  function quota() {
    return s.levelCfg.doors.length;
  }

  function playerFeetY() {
    if (s.player.mode === "walk") return floorY(s.player.floor);
    return s.cars[s.player.shaft].y;
  }

  function setFlash(text, t = 1.1, color = "#ffe27a") {
    s.flashText = text;
    s.flash = t;
    s.flashColor = color;
  }

  function addPopup(text, x, y, color) {
    s.popups.push({
      text,
      x: Math.max(18, Math.min(W - 18, x)),
      y,
      color,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  function burst(x, y, color, count = 8, speed = 55) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = speed * (0.3 + s.rng.next() * 0.8);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.28 + s.rng.next() * 0.32,
        maxLife: 0.6,
        color,
        size: s.rng.next() < 0.35 ? 3 : 2,
      });
    }
  }

  function addScore(base) {
    const gained = scoreGain(base);
    s.score += gained;
    return gained;
  }

  function triggerDefeat(cause, failMessage) {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const p = s.player;
    const py = playerFeetY();
    s.phase = "hit";
    s.hitFlash = HIT_FLASH_TIME;
    s.hitShake = HIT_SHAKE_TIME;
    s.hitBeat = {
      kind: "defeat",
      timer: DEFEAT_BEAT_TIME,
      max: DEFEAT_BEAT_TIME,
      age: 0,
      cause,
      livesAfter: s.lives,
      message: failMessage || OVER_MESSAGE,
    };
    s.message = failMessage || OVER_MESSAGE;
    s.player.moving = false;
    s.player.dashTime = 0;
    s.player.chainWindow = 0;
    burst(p.x, py - 12, "#ff7a6a", 16, 80);
    burst(p.x, py - 12, "#ffcf5a", 10, 55);
  }

  function finishStage() {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const cfg = s.levelCfg;
    const isFinal = s.level >= TOTAL_LEVELS;
    const isWorldClear = !isFinal && cfg.stage === 3;
    const kind = isFinal ? "victory" : isWorldClear ? "world" : "stage";
    const duration = isFinal ? VICTORY_BEAT_TIME : isWorldClear ? WORLD_CLEAR_TIME : STAGE_CLEAR_TIME;
    const baseBonus = 400 + Math.floor(s.time) * 10 + s.level * 100;
    const bonusBase = Math.floor(baseBonus * s.tuning.bonusMul);
    const gained = addScore(bonusBase);
    s.clearBonus = gained;
    let reward = 0;
    let rewardName = "";
    const rewardCfg =
      cfg.reward ||
      (isFinal ? { name: "MIDNIGHT KEY", score: 2500, life: true } : null);
    if (rewardCfg) {
      rewardName = rewardCfg.name || "REWARD";
      reward = addScore(rewardCfg.score);
      if (rewardCfg.life) s.lives = Math.min(BASE_LIVES, s.lives + 1);
    }
    if (isFinal) s.finalBonus = reward;
    s.phase = "clear";
    s.clearKind = kind;
    s.clearTimer = duration;
    s.clearAge = 0;
    s.hitBeat = null;
    s.player.moving = false;
    s.player.dashTime = 0;
    s.player.chainWindow = 0;
    burst(s.player.x, playerFeetY() - 16, "#ffe27a", isFinal ? 18 : 14, isFinal ? 85 : 75);
    if (isFinal) burst(s.player.x, playerFeetY() - 16, "#69f0ae", 12, 65);
    if (isWorldClear) burst(s.player.x, playerFeetY() - 16, cfg.theme.accent2, 10, 60);
    const timeLeft = Math.max(0, Math.floor(s.time));
    const rewardStat = reward > 0 ? ` · ${rewardName} +${reward}` : "";
    const stats = isFinal
      ? [
          `SCORE ${Math.floor(s.score)} · CLEAR BONUS +${gained} · LIVES ${s.lives}`,
          `STAGE ${cfg.world}-${cfg.stage} CLEAR · TIME ${timeLeft}s${rewardStat}`,
        ]
      : isWorldClear && reward > 0
        ? [
            `SCORE ${Math.floor(s.score)} · CLEAR BONUS +${gained} · LIVES ${s.lives}`,
            `STAGE ${cfg.world}-${cfg.stage} CLEAR · TIME LEFT ${timeLeft}s${rewardStat}`,
          ]
        : [
            `SCORE ${Math.floor(s.score)} · TIME BONUS +${gained} · LIVES ${s.lives}`,
            `STAGE ${cfg.world}-${cfg.stage} CLEAR · TIME LEFT ${timeLeft}s · CYCLE ${s.cycle}`,
          ];
    const cycleLine = isFinal
      ? `CYCLE ${s.cycle} CLEAR · NEXT: CYCLE ${nextCycle(s.cycle)}`
      : s.cycle > 1
        ? `CYCLE ${s.cycle}`
        : "";
    const storyText = isFinal
      ? FINAL_VICTORY_MESSAGE
      : isWorldClear
        ? cfg.clearLine || WORLD1_CLEAR_MESSAGE
        : cfg.clearLine;
    s.clearData = {
      kind,
      title: isFinal ? "CAMPAIGN COMPLETE" : isWorldClear ? `WORLD ${cfg.world} CLEAR` : "STAGE CLEAR",
      subtitle: `${cfg.stageName} · STAGE ${cfg.world}-${cfg.stage} · ${s.delivered}/${quota()} PARCELS`,
      story: storyText,
      stats,
      cycleLine,
      footer: isFinal ? "A / B SKIP · NEXT CYCLE READY" : "A / B SKIP",
    };
    s.message = storyText;
  }

  function finishClear() {
    if (s.mode !== "playing" || s.phase !== "clear") return;
    const kind = s.clearKind;
    s.clearTimer = 0;
    s.clearAge = 0;
    s.clearKind = "stage";
    s.clearData = null;
    s.message = "";
    s.phase = "play";
    if (kind === "victory") {
      const finishedCycle = s.cycle;
      s.mode = "won";
      s.phase = "won";
      s.message =
        finishedCycle > 1
          ? `Cycle ${finishedCycle} complete! ${FINAL_VICTORY_MESSAGE}`
          : FINAL_VICTORY_MESSAGE;
      s.nextCheckpoint = {
        v: CHECKPOINT_VERSION,
        seed: s.seed,
        level: 1,
        world: LEVELS[0].world,
        stage: LEVELS[0].stage,
        cycle: nextCycle(finishedCycle),
        score: Math.max(0, Math.floor(s.score)),
        lives: BASE_LIVES,
      };
      s.stageCheckpoint = { ...s.nextCheckpoint };
      return;
    }
    loadLevel(s.level + 1, { skipIntro: false });
  }

  function respawnAfterHit() {
    const cfg = s.levelCfg;
    const p = s.player;
    p.x = cfg.start.x;
    p.floor = cfg.start.floor;
    p.mode = "walk";
    p.shaft = 0;
    p.facing = 1;
    p.moving = false;
    p.invuln = 2.0;
    p.dashCd = 0;
    p.dashTime = 0;
    p.dashDir = 1;
    p.chainWindow = 0;
    p.chainUsed = false;
  }

  function carAtFloor(car, floor) {
    return !car.moving && Math.abs(car.y - floorY(floor)) < 0.5;
  }

  function damagePlayer(reason) {
    if (s.mode !== "playing" || s.phase !== "play") return false;
    const p = s.player;
    if (p.invuln > 0 || s.effects.cloak > 0) return false;

    if (s.effects.shield) {
      s.effects.shield = false;
      p.invuln = 1.3;
      burst(p.x, playerFeetY() - 12, "#7fe9ff", 12, 65);
      setFlash("PARCEL SHIELD BROKE!", 1.1, "#7fe9ff");
      addPopup("SHIELD!", p.x, playerFeetY() - 28, "#7fe9ff");
      return true;
    }

    const py = playerFeetY();
    s.lives -= 1;
    s.hitFlash = HIT_FLASH_TIME;
    s.hitShake = HIT_SHAKE_TIME;
    s.player.dashTime = 0;
    s.player.chainWindow = 0;
    burst(p.x, py - 12, "#ffb347", 14, 72);
    burst(p.x, py - 12, "#ff7a6a", 8, 52);
    setFlash(reason, 1.1, "#ff7a6a");
    if (s.lives <= 0) {
      s.lives = 0;
      s.phase = "hit";
      s.hitBeat = {
        kind: "defeat",
        timer: DEFEAT_BEAT_TIME,
        max: DEFEAT_BEAT_TIME,
        age: 0,
        cause: reason,
        livesAfter: 0,
        message: OVER_MESSAGE,
      };
      s.message = OVER_MESSAGE;
      s.player.moving = false;
      burst(p.x, py - 12, "#ffe27a", 12, 62);
      return true;
    }
    s.phase = "hit";
    s.hitBeat = {
      kind: "life",
      timer: LIFE_BEAT_TIME,
      max: LIFE_BEAT_TIME,
      age: 0,
      cause: reason,
      livesAfter: s.lives,
      message: "",
    };
    s.player.moving = false;
    return true;
  }

  // ---------- Effects and pickups ----------

  function updateEffects(dt) {
    if (s.effects.cloak > 0) s.effects.cloak = Math.max(0, s.effects.cloak - dt);
    if (s.effects.speed > 0) s.effects.speed = Math.max(0, s.effects.speed - dt);
    if (s.effects.double > 0) s.effects.double = Math.max(0, s.effects.double - dt);
    if (s.player.invuln > 0) s.player.invuln = Math.max(0, s.player.invuln - dt);
  }

  function collectPickup(pk) {
    const def = PICKUP_TYPES[pk.type];
    const py = floorY(pk.floor) - 16;
    pk.active = false;
    pk.respawnTimer = pk.respawn ?? 16;

    burst(pk.x, py, def.color, 10, 58);
    addScore(150);
    addPopup(def.name, pk.x, py - 10, def.color);
    setFlash(def.flash, 1.05, def.color);
    const bonusMul = s.tuning.bonusMul;
    const duration = def.duration > 0 ? def.duration * bonusMul : 0;

    if (pk.type === "cloak") {
      s.effects.cloak = Math.max(s.effects.cloak, duration);
    } else if (pk.type === "speed") {
      s.effects.speed = Math.max(s.effects.speed, duration);
    } else if (pk.type === "double") {
      s.effects.double = Math.max(s.effects.double, duration);
    } else if (pk.type === "shield") {
      s.effects.shield = true;
    } else if (pk.type === "extra") {
      const extra = Math.round(15 * bonusMul);
      s.time += extra;
      addPopup(`+${extra} SEC`, pk.x, py - 22, def.color);
    } else if (pk.type === "repair") {
      if (s.lives < BASE_LIVES) {
        s.lives += 1;
        addPopup("+1 LIFE", pk.x, py - 22, def.color);
      } else {
        addScore(250);
        addPopup("REPAIR +250", pk.x, py - 22, def.color);
      }
    }
  }

  function checkPickups() {
    const p = s.player;
    const py = playerFeetY();
    for (const pk of s.pickups) {
      if (!pk.active) continue;
      if (Math.abs(p.x - pk.x) > 13) continue;
      if (Math.abs(py - floorY(pk.floor)) > 10) continue;
      collectPickup(pk);
    }
  }

  // ---------- Lifts ----------

  function updateCars(dt) {
    const elevSpeed = ELEV_SPEED * (s.effects.speed > 0 ? 1.2 : 1);
    for (const car of s.cars) {
      if (!car.moving) continue;
      const ty = floorY(car.targetFloor);
      if (car.y < ty - 0.5) {
        car.y = Math.min(ty, car.y + elevSpeed * dt);
      } else if (car.y > ty + 0.5) {
        car.y = Math.max(ty, car.y - elevSpeed * dt);
      }
      if (Math.abs(car.y - ty) < 0.5) {
        car.y = ty;
        car.floor = car.targetFloor;
        car.moving = false;
        if (s.player.mode === "ride" && s.player.shaft === car.shaft) {
          s.player.floor = car.floor;
        }
      }
    }
  }

  function stepFloorFrom(floor, ay) {
    // axisY is -1 for UP and +1 for DOWN; floors increase upward.
    const nf = floor - Math.sign(ay);
    return Math.max(0, Math.min(s.levelCfg.floors - 1, nf));
  }

  function boardOrRide(car, ay) {
    const p = s.player;
    p.mode = "ride";
    p.shaft = car.shaft;
    p.x = car.x + car.w / 2;
    const nf = stepFloorFrom(p.floor, ay);
    if (nf !== car.floor) {
      car.targetFloor = nf;
      car.moving = true;
    }
  }

  // ---------- Player movement ----------

  function bossNextPhase(b) {
    const maxP = b.maxPhases || 1;
    if (maxP <= 1) return 1;
    const q = quota();
    let want = 1;
    if (Array.isArray(b.phaseThresholds) && b.phaseThresholds.length) {
      for (let i = 0; i < b.phaseThresholds.length && i < maxP - 1; i++) {
        if (s.delivered >= b.phaseThresholds[i]) want = i + 2;
      }
    } else {
      want = 1 + Math.min(maxP - 1, Math.floor((s.delivered * maxP) / Math.max(1, q)));
    }
    if (q > 1 && s.delivered >= q - 1) want = maxP;
    return Math.max(1, Math.min(maxP, want));
  }

  function tryDeliver(input) {
    if (!isHit(input, A)) return false;
    const p = s.player;
    if (p.mode !== "walk") return false;
    for (const d of s.doors) {
      if (d.delivered) continue;
      if (d.floor !== p.floor) continue;
      if (Math.abs(d.x - p.x) > DELIVER_RADIUS) continue;
      const doorY = floorY(d.floor) - 16;
      if (d.seal > 1) {
        d.seal -= 1;
        const cracked = d.sealMax - d.seal;
        const pts = addScore(40);
        burst(d.x, doorY, "#7fe9ff", 7, 46);
        addPopup(`SEAL ${cracked}/${d.sealMax} +${pts}`, d.x, doorY - 18, "#7fe9ff");
        setFlash(`SEAL ${cracked}/${d.sealMax} — KEEP PRESSING A`, 0.9, "#7fe9ff");
        return true;
      }
      d.delivered = true;
      s.delivered += 1;
      const q = quota();
      const gained = addScore(300 + s.level * 100);
      burst(d.x, doorY, "#ffdd55", 10, 58);
      burst(d.x, doorY, "#69f0ae", 6, 42);
      addPopup(`+${gained}`, d.x, doorY - 20, "#ffe27a");
      if (s.levelCfg.boss && s.boss) {
        const b = s.boss;
        if ((b.maxPhases || 1) > 1) {
          const nextP = bossNextPhase(b);
          if (nextP > b.phase) {
            const pressure = s.tuning.pressureMul;
            b.phase = nextP;
            if (b.phase >= b.maxPhases) {
              b.enraged = true;
              b.timer = Math.min(b.timer, 1.4 / pressure);
              if (b.boltCd > 0.8 / pressure) b.boltCd = 0.8 / pressure;
            } else {
              b.timer = Math.min(b.timer, 1.1 / pressure);
              if (b.boltCd > 0.7 / pressure) b.boltCd = 0.7 / pressure;
            }
            const alert =
              (b.phaseAlerts && b.phaseAlerts[b.phase - 1]) ||
              `${b.short || "BOSS"} PHASE ${b.phase}!`;
            const by = floorY(b.floor) - 16;
            burst(b.x, by, b.phase >= b.maxPhases ? "#ff5a4d" : "#ffe27a", 14, 72);
            addPopup(`PHASE ${b.phase}`, b.x, by - 32, "#ffe27a");
            setFlash(`PACKAGE ${s.delivered}/${q} — ${alert}`, 1.6, "#ff7a6a");
          } else {
            setFlash(`PACKAGE ${s.delivered}/${q} DELIVERED`, 1.2, "#ffe27a");
          }
        } else if (s.delivered === q - 1 && !b.enraged) {
          const pressure = s.tuning.pressureMul;
          b.enraged = true;
          b.timer = Math.min(b.timer, 1.4 / pressure);
          if (b.boltCd > 0.8 / pressure) b.boltCd = 0.8 / pressure;
          const alertText = b.alertLabel || `${b.short || "BOSS"} ALERTED!`;
          setFlash(`PACKAGE ${s.delivered}/${q} — ${alertText}`, 1.5, "#ff7a6a");
        } else {
          setFlash(`PACKAGE ${s.delivered}/${q} DELIVERED`, 1.2, "#ffe27a");
        }
      } else {
        setFlash(`PACKAGE ${s.delivered}/${q} DELIVERED`, 1.2, "#ffe27a");
      }
      if (s.delivered >= q) finishStage();
      return true;
    }
    return false;
  }

  function moveWalkX(p, dx, cfg) {
    let nx = p.x + dx;
    for (const car of s.cars) {
      const sh = cfg.shafts[car.shaft];
      const atFloor = carAtFloor(car, p.floor);
      if (!atFloor && nx > sh.x - 2 && nx < sh.x + sh.w + 2) {
        if (p.x <= sh.x + sh.w / 2) nx = Math.min(nx, sh.x - 2);
        else nx = Math.max(nx, sh.x + sh.w + 2);
      }
    }
    p.x = Math.max(14, Math.min(306, nx));
  }

  function tryDash(input) {
    if (!isHit(input, B)) return false;
    const p = s.player;
    if (p.mode !== "walk" || p.dashTime > 0) return false;
    const canChain = s.levelCfg.chainDash === true;
    const chaining = canChain && p.chainWindow > 0 && !p.chainUsed;
    if (p.dashCd > 0 && !chaining) return false;
    const ax = readAxisX(input);
    p.dashDir = ax !== 0 ? ax : p.facing || 1;
    p.facing = p.dashDir;
    p.dashTime = DASH_TIME;
    p.invuln = Math.max(p.invuln, DASH_INVULN);
    p.moving = true;
    const fy = playerFeetY();
    if (chaining) {
      p.chainUsed = true;
      p.chainWindow = 0;
      burst(p.x, fy - 12, "#b48cff", 10, 54);
      addPopup("CHAIN DASH!", p.x, fy - 34, "#b48cff");
      setFlash("CHAIN DASH!", 0.55, "#b48cff");
    } else {
      p.dashCd = DASH_CD / (1 + 0.08 * (s.tuning.bonusMul - 1));
      p.chainUsed = false;
      p.chainWindow = 0;
      burst(p.x, fy - 12, "#7fe9ff", 8, 46);
      addPopup("DASH!", p.x, fy - 30, "#7fe9ff");
      setFlash("COURIER DASH!", 0.6, "#7fe9ff");
    }
    return true;
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    const cfg = s.levelCfg;
    if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    const speedMul = s.effects.speed > 0 ? 1.55 : 1;

    if (p.mode === "walk") {
      tryDash(input);
      if (p.dashTime > 0) {
        p.dashTime = Math.max(0, p.dashTime - dt);
        if (p.dashTime <= 0 && cfg.chainDash === true && !p.chainUsed) {
          p.chainWindow = CHAIN_WINDOW;
        }
        p.moving = true;
        p.facing = p.dashDir;
        moveWalkX(p, p.dashDir * DASH_SPEED * dt, cfg);
      } else {
        if (p.chainWindow > 0) p.chainWindow = Math.max(0, p.chainWindow - dt);
        if (ax !== 0) p.facing = ax;
        p.moving = ax !== 0;
        moveWalkX(p, ax * WALK_SPEED * speedMul * dt, cfg);

        let onCarIdx = -1;
        for (const car of s.cars) {
          const sh = cfg.shafts[car.shaft];
          if (p.x > sh.x && p.x < sh.x + sh.w && carAtFloor(car, p.floor)) {
            onCarIdx = car.shaft;
            break;
          }
        }

        if (ay !== 0 && s.callCd <= 0) {
          if (onCarIdx >= 0) {
            boardOrRide(s.cars[onCarIdx], ay);
            s.callCd = CALL_CD;
          } else {
            for (const car of s.cars) {
              const sh = cfg.shafts[car.shaft];
              if (Math.abs(p.x - (sh.x + sh.w / 2)) < 22) {
                if (carAtFloor(car, p.floor)) {
                  boardOrRide(car, ay);
                } else {
                  car.targetFloor = p.floor;
                  car.moving = true;
                  setFlash("LIFT CALLED", 0.7, cfg.theme.accent);
                }
                s.callCd = 0.28;
                break;
              }
            }
          }
        }
      }
    } else {
      // Riding a lift.
      p.moving = false;
      p.dashTime = 0;
      p.chainWindow = 0;
      const car = s.cars[p.shaft];
      const sh = cfg.shafts[car.shaft];
      p.x = sh.x + sh.w / 2;
      p.floor = car.floor;
      if (!car.moving) {
        if (ax !== 0) {
          p.mode = "walk";
          p.facing = ax;
          p.x = Math.max(14, Math.min(306, ax < 0 ? sh.x - 4 : sh.x + sh.w + 4));
          p.moving = true;
        } else if (ay !== 0 && s.callCd <= 0) {
          const nf = stepFloorFrom(car.floor, ay);
          if (nf !== car.floor) {
            car.targetFloor = nf;
            car.moving = true;
          }
          s.callCd = CALL_CD;
        }
      }
    }

    if (s.mode === "playing" && s.phase === "play") {
      tryDeliver(input);
    }
  }

  // ---------- Enemies and hazards ----------

  function updateHazards(dt) {
    const cfg = s.levelCfg;

    // Guards and elite patrols.
    for (const g of s.guards) {
      g.x += g.dir * g.speed * dt;
      if (g.x >= g.hi) {
        g.x = g.hi;
        g.dir = -1;
      } else if (g.x <= g.lo) {
        g.x = g.lo;
        g.dir = 1;
      }
    }

    // Guard dogs: patrol fast with a brief sniff pause each cycle.
    for (const d of s.dogs) {
      d.phase += dt;
      const cycle = (d.cycle ?? 2.8) + (d.lo % 5) * 0.11;
      const mod = ((d.phase % cycle) + cycle) % cycle;
      d.sniffing = mod > cycle - 0.55;
      if (!d.sniffing) {
        d.x += d.dir * d.speed * dt;
        if (d.x >= d.hi) {
          d.x = d.hi;
          d.dir = -1;
        } else if (d.x <= d.lo) {
          d.x = d.lo;
          d.dir = 1;
        }
      }
    }

    // Cameras sweep their beams across the walkway.
    for (const cam of s.cameras) {
      if (cam.cd > 0) cam.cd = Math.max(0, cam.cd - dt);
      cam.beamX = cam.x + Math.sin(s.anim * cam.speed + cam.phase) * cam.range;
    }

    // Scanner lasers sweep along floor corridors and pulse on/off.
    for (const l of s.lasers) {
      const span = l.max - l.min;
      const p = ((s.anim * l.speed + l.phase * 40) % (span * 2) + span * 2) % (span * 2);
      l.x = span <= 0 ? l.min : p <= span ? l.min + p : l.max - (p - span);
      const period = l.cycle ?? 2.4;
      const shift = l.phase * 0.7;
      l.on = ((s.anim + shift) % period + period) % period < period * (l.onFrac ?? 0.7);
    }

    // Penthouse moving laser grid: sweeping beams across the vault floor.
    for (const b of s.gridBars) {
      const span = b.max - b.min;
      const p = ((s.anim * b.speed + (b.phase ?? 0) * 40) % (span * 2) + span * 2) % (span * 2);
      b.x = span <= 0 ? b.min : p <= span ? b.min + p : b.max - (p - span);
      b.y = floorY(Number.isFinite(b.floor) ? b.floor : cfg.floors - 1);
    }

    if (s.boss) updateBoss(dt);

    // Boss stun bolts.
    for (const bolt of s.bolts) {
      bolt.x += bolt.dir * bolt.speed * dt;
      bolt.life -= dt;
      if (bolt.x < 82 || bolt.x > 230) bolt.life = 0;
    }
    if (s.bolts.length) s.bolts = s.bolts.filter((b) => b.life > 0);

    // Pickup respawns.
    for (const pk of s.pickups) {
      if (pk.active) continue;
      pk.respawnTimer -= dt;
      if (pk.respawnTimer <= 0) {
        pk.active = true;
        pk.respawnTimer = 0;
      }
    }
  }

  function updateBoss(dt) {
    const b = s.boss;
    if (!b) return;
    const pressure = s.tuning.pressureMul;
    const maxPhases = Math.max(1, b.maxPhases || 1);
    const multi = maxPhases > 1;
    const phase = Math.max(1, Math.min(maxPhases, b.phase || 1));
    const phaseResist = multi ? 1 + 0.18 * (phase - 1) : 1;
    const stunResist = (1 + 0.12 * (s.tuning.enemyHpMul - 1)) * phaseResist;
    const stunTimer = () => Math.max(0.12, b.stunTime / pressure / stunResist);
    const phaseSpeedMul = multi ? (phase >= 3 ? 1.3 : phase === 2 ? 1.15 : 1) : 1;
    const patrolSpeed =
      (b.enraged ? (b.speed ?? 44) * 1.3 : (b.speed ?? 44) * phaseSpeedMul) * pressure;
    const windupMul = multi ? (phase >= 3 ? 1.2 : phase === 2 ? 1.1 : 1) : 1;
    const chargeMul = multi ? (phase >= 3 ? 1.12 : phase === 2 ? 1.06 : 1) : 1;
    const boltSpeedBase = multi
      ? phase >= 3
        ? 124
        : phase === 2
          ? 104
          : 88
      : b.enraged
        ? 112
        : 88;
    const boltCdBase = multi
      ? phase >= 3
        ? 1.55
        : phase === 2
          ? 1.85
          : 2.5
      : b.enraged
        ? 2.0
        : 2.8;
    const restBase = multi
      ? phase >= 3
        ? 2.1
        : phase === 2
          ? 2.6
          : 3.2
      : b.enraged
        ? 2.6
        : 3.4;

    if (b.state === "patrol") {
      b.x += b.dir * patrolSpeed * dt;
      if (b.x <= b.lo) {
        b.x = b.lo;
        b.dir = 1;
      } else if (b.x >= b.hi) {
        b.x = b.hi;
        b.dir = -1;
      }
      b.timer -= dt;
      b.boltCd -= dt;
      if (b.timer <= 0) {
        b.state = "windup";
        b.timer = b.chargeWindup / pressure / windupMul;
        const p = s.player;
        if (Math.abs(playerFeetY() - floorY(b.floor)) < 18) {
          b.dir = p.x < b.x ? -1 : 1;
        }
      }
      if (b.boltCd <= 0) {
        const p = s.player;
        const sameFloor = Math.abs(playerFeetY() - floorY(b.floor)) < 18;
        const inHall = p.x > 84 && p.x < 228;
        if (sameFloor && inHall) {
          const dir = b.dir;
          const boltSpeed = boltSpeedBase * pressure;
          s.bolts.push({
            x: b.x + dir * 13,
            y: floorY(b.floor) - 12,
            floor: b.floor,
            dir,
            speed: boltSpeed,
            life: 1.15,
          });
          if (multi && phase >= 3) {
            s.bolts.push({
              x: b.x - dir * 13,
              y: floorY(b.floor) - 12,
              floor: b.floor,
              dir: -dir,
              speed: boltSpeed * 0.85,
              life: 1.15,
            });
          }
          b.boltCd = boltCdBase / pressure;
        } else {
          b.boltCd = 0.25 / pressure;
        }
      }
    } else if (b.state === "windup") {
      b.timer -= dt;
      if (b.timer <= 0) {
        b.state = "charge";
        b.timer = b.chargeTime / pressure / chargeMul;
      }
    } else if (b.state === "charge") {
      b.timer -= dt;
      b.x += b.dir * b.chargeSpeed * pressure * dt;
      if (b.x <= b.lo) {
        b.x = b.lo;
        b.state = "stun";
        b.timer = stunTimer();
        burst(b.x, floorY(b.floor) - 16, "#ffcf5a", 8, 55);
      } else if (b.x >= b.hi) {
        b.x = b.hi;
        b.state = "stun";
        b.timer = stunTimer();
        burst(b.x, floorY(b.floor) - 16, "#ffcf5a", 8, 55);
      } else if (b.timer <= 0) {
        b.state = "stun";
        b.timer = stunTimer();
      }
    } else {
      b.timer -= dt;
      if (b.timer <= 0) {
        b.state = "patrol";
        b.timer = restBase / pressure;
      }
    }
  }

  function checkHazards(dt) {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const p = s.player;
    const py = playerFeetY();
    const hidden = s.effects.cloak > 0;

    if (!hidden && p.invuln <= 0) {
      for (const g of s.guards) {
        if (Math.abs(py - floorY(g.floor)) < 14 && Math.abs(g.x - p.x) < (g.elite ? 11 : 10)) {
          if (damagePlayer(g.elite ? "ELITE PATROL HIT!" : "PATROL HIT!")) return;
        }
      }
      for (const d of s.dogs) {
        if (Math.abs(py - floorY(d.floor)) < 12 && Math.abs(d.x - p.x) < 9) {
          if (damagePlayer("GUARD DOG!")) return;
        }
      }
      for (const l of s.lasers) {
        if (!l.on) continue;
        if (Math.abs(py - floorY(l.floor)) < 14 && Math.abs(l.x - p.x) < 5) {
          if (damagePlayer("SCANNER LASER!")) return;
        }
      }
      for (const b of s.gridBars) {
        const barFloor = Number.isFinite(b.floor) ? b.floor : s.levelCfg.floors - 1;
        if (Math.abs(py - floorY(barFloor)) < 14 && Math.abs(b.x - p.x) < 5) {
          if (damagePlayer("LASER GRID!")) return;
        }
      }
      if (s.boss) {
        const b = s.boss;
        if (
          Math.abs(py - floorY(b.floor)) < 16 &&
          Math.abs(b.x - p.x) < (b.state === "charge" ? 15 : 12)
        ) {
          const cause =
            b.state === "charge"
              ? b.causeCharge || `${b.short || "BOSS"} CHARGE!`
              : b.causeContact || b.name || "BOSS HIT!";
          if (damagePlayer(cause)) return;
        }
        for (const bolt of s.bolts) {
          if (Math.abs(py - floorY(bolt.floor)) < 14 && Math.abs(bolt.x - p.x) < 9) {
            bolt.life = 0;
            if (damagePlayer(b.causeBolt || `${b.short || "BOSS"} TASER!`)) return;
          }
        }
      }
    }

    for (const cam of s.cameras) {
      const onFloor = Math.abs(py - floorY(cam.floor)) < 14;
      const inBeam = Math.abs(p.x - cam.beamX) < 12;
      cam.detecting = !hidden && p.invuln <= 0 && onFloor && inBeam && cam.cd <= 0;
      if (!hidden && p.invuln <= 0 && onFloor && inBeam && cam.cd <= 0) {
        cam.charge += dt * s.tuning.pressureMul;
        if (cam.charge >= 0.55) {
          cam.charge = 0;
          cam.cd = 2.6 / s.tuning.pressureMul;
          s.time -= 4;
          burst(cam.beamX, floorY(cam.floor) - 10, "#ff5a4d", 10, 60);
          setFlash("CAMERA ALARM! -4 SEC", 1.2, "#ff7a6a");
          addPopup("-4 SEC", cam.beamX, floorY(cam.floor) - 26, "#ff7a6a");
          if (s.time <= 0) {
            s.time = 0;
            triggerDefeat("CAMERA ALARM", s.levelCfg.fail);
            return;
          }
        }
      } else {
        cam.charge = Math.max(0, cam.charge - dt * 1.6);
      }
    }
  }

  // ---------- Update ----------

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }
    if (s.particles.length) s.particles = s.particles.filter((p) => p.life > 0);
  }

  function updatePopups(dt) {
    for (const p of s.popups) {
      p.life -= dt;
      p.y -= 18 * dt;
    }
    if (s.popups.length) s.popups = s.popups.filter((p) => p.life > 0);
  }

  function update(input, dt) {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

    if (s.mode === "title") {
      // Title animation + tier selector; gameplay input is ignored on title.
      s.anim += step;
      const left = isHit(input, LEFT);
      const right = isHit(input, RIGHT);
      if (left !== right) moveTierSelection(right ? 1 : -1);
      if (s.titleCheckpoint) {
        const up = isHit(input, UP);
        const down = isHit(input, DOWN);
        if (up !== down && s.selectedTier === checkpointTierKey()) {
          s.titleChoice = s.titleChoice === "continue" ? "new" : "continue";
        } else if (s.selectedTier !== checkpointTierKey()) {
          s.titleChoice = "new";
        }
        syncTitleSelection();
      }
      return;
    }

    if (s.mode !== "playing") {
      s.anim += step;
      updateParticles(step);
      updatePopups(step);
      if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
      if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - step);
      if (s.hitShake > 0) s.hitShake = Math.max(0, s.hitShake - step);
      return;
    }

    s.anim += step;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
    if (s.hitFlash > 0) s.hitFlash = Math.max(0, s.hitFlash - step);
    if (s.hitShake > 0) s.hitShake = Math.max(0, s.hitShake - step);
    updateParticles(step);
    updatePopups(step);

    if (s.introTimer > 0) s.introTimer = Math.max(0, s.introTimer - step);

    // Life-loss / final-defeat beat: hold playfield + callout before respawn/over.
    if (s.phase === "hit" && s.hitBeat) {
      s.hitBeat.age += step;
      s.hitBeat.timer = Math.max(0, s.hitBeat.timer - step);
      if (s.hitBeat.timer <= 0) {
        const finished = s.hitBeat;
        s.hitBeat = null;
        if (finished.kind === "defeat") {
          s.mode = "over";
          s.phase = "over";
          s.message = finished.message || OVER_MESSAGE;
          s.player.moving = false;
          s.player.dashTime = 0;
        } else {
          s.phase = "play";
          respawnAfterHit();
          burst(s.player.x, playerFeetY() - 12, "#7fe9ff", 8, 44);
        }
      }
      return;
    }

    // Stage / world / campaign clear card beat.
    if (s.phase === "clear") {
      s.clearAge += step;
      s.clearTimer = Math.max(0, s.clearTimer - step);
      const skipAfter = s.clearKind === "victory" ? VICTORY_SKIP_DELAY : CLEAR_SKIP_DELAY;
      if (s.clearAge >= skipAfter && (isHit(input, A) || isHit(input, B))) {
        s.clearTimer = 0;
      }
      if (s.clearTimer <= 0) finishClear();
      return;
    }

    if (s.phase !== "play") return;

    s.callCd = Math.max(0, s.callCd - step);
    s.time -= step;
    if (s.time <= 0) {
      s.time = 0;
      triggerDefeat("TIME EXPIRED", s.levelCfg.fail);
      return;
    }

    updateEffects(step);
    updateHazards(step);
    if (s.mode !== "playing" || s.phase !== "play") return;
    updateCars(step);
    updatePlayer(input, step);
    if (s.mode !== "playing" || s.phase !== "play") return;

    checkPickups();
    checkHazards(step);
    if (s.mode !== "playing" || s.phase !== "play") return;
  }

  // ---------- Rendering helpers ----------

  function drawPackageIcon(ctx, x, y, color) {
    box(ctx, x, y, 10, 9, color);
    box(ctx, x + 4, y, 2, 9, "#7a431d");
    box(ctx, x, y + 3, 10, 2, "#7a431d");
    box(ctx, x + 1, y + 6, 3, 2, "#ffe27a");
  }

  function drawCheck(ctx, x, y, color) {
    box(ctx, x, y, 2, 2, color);
    box(ctx, x + 2, y + 2, 2, 2, color);
    box(ctx, x + 4, y, 2, 2, color);
    box(ctx, x + 6, y - 2, 2, 2, color);
  }

  function drawCourier(ctx, x, feetY, facing, moving) {
    const ix = Math.round(x);
    const iy = Math.round(feetY);
    ctx.globalAlpha = 0.4;
    box(ctx, ix - 7, iy - 1, 14, 3, "#000000");
    ctx.globalAlpha = 1;
    // legs
    box(ctx, ix - 4, iy - 6, 3, 6, "#27364a");
    box(ctx, ix + 1, iy - 6, 3, 6, "#27364a");
    const step = moving && Math.floor(s.anim * 10) % 2 === 0;
    if (step) box(ctx, ix - 5, iy - 2, 4, 2, "#1a2534");
    // jacket
    box(ctx, ix - 5, iy - 16, 10, 11, "#2fa4a8");
    box(ctx, ix - 5, iy - 8, 10, 3, "#1f7a80");
    box(ctx, ix - 1, iy - 15, 2, 8, "#cfe0ef");
    // courier badge
    box(ctx, ix + (facing > 0 ? 2 : -4), iy - 14, 2, 2, "#ffe27a");
    // arm
    box(ctx, ix + (facing > 0 ? 4 : -7), iy - 14, 3, 6, "#2fa4a8");
    box(ctx, ix + (facing > 0 ? 5 : -7), iy - 9, 2, 3, "#ffd9ad");
    // head
    box(ctx, ix - 4, iy - 22, 8, 6, "#ffd9ad");
    // cap
    box(ctx, ix - 5, iy - 24, 10, 3, "#1f7a80");
    box(ctx, ix + (facing > 0 ? 2 : -6), iy - 22, 4, 2, "#1f7a80");
    // eye
    box(ctx, ix + (facing > 0 ? 2 : -3), iy - 20, 1, 2, "#1a1a22");
    // parcel backpack
    const bx = facing > 0 ? ix - 11 : ix + 6;
    box(ctx, bx, iy - 18, 5, 10, "#b56b2e");
    box(ctx, bx, iy - 18, 5, 2, "#e09a4c");
    box(ctx, bx + 2, iy - 13, 2, 2, "#ffe27a");
  }

  function drawGuard(ctx, g, th) {
    const gy = floorY(g.floor);
    const x = Math.round(g.x);
    // flashlight cone
    ctx.globalAlpha = 0.2;
    box(ctx, g.dir > 0 ? x + 6 : x - 26, gy - 12, 20, 5, g.elite ? "#ff9f9f" : "#ffe27a");
    ctx.globalAlpha = 1;
    // shadow
    ctx.globalAlpha = 0.35;
    box(ctx, x - 7, gy - 1, 14, 3, "#000000");
    ctx.globalAlpha = 1;
    // legs
    const walk = Math.floor(s.anim * 7 + g.floor * 3) % 2 === 0;
    box(ctx, x - 4, gy - 5, 3, 5, "#222a38");
    box(ctx, x + 1, gy - 5, 3, 5, "#222a38");
    if (walk) box(ctx, x - 5, gy - 2, 4, 2, "#2f3a4c");
    // coat
    const coat = g.elite ? "#b23a5c" : th.guardCoat;
    const coatDark = g.elite ? "#7a2440" : th.guardCoatDark;
    box(ctx, x - 5, gy - 15, 10, 11, coat);
    box(ctx, x - 5, gy - 6, 10, 2, coatDark);
    if (g.elite) {
      // shoulder plates + crimson sash
      box(ctx, x - 7, gy - 15, 3, 3, "#ffcf5a");
      box(ctx, x + 4, gy - 15, 3, 3, "#ffcf5a");
      box(ctx, x - 1, gy - 14, 2, 8, "#ffcf5a");
    }
    // arm + torch
    box(ctx, x + (g.dir > 0 ? 4 : -7), gy - 12, 3, 5, coat);
    box(ctx, x + (g.dir > 0 ? 7 : -9), gy - 13, 2, 3, "#d9d2a8");
    // head
    box(ctx, x - 4, gy - 21, 8, 6, g.elite ? "#e8be92" : th.guardSkin);
    // cap
    const cap = g.elite ? "#2a1638" : th.guardCap;
    box(ctx, x - 5, gy - 23, 10, 3, cap);
    box(ctx, x + (g.dir > 0 ? 3 : -6), gy - 21, 3, 1, cap);
    if (g.elite) {
      box(ctx, x - 5, gy - 22, 10, 1, "#ffcf5a");
      box(ctx, x + (g.dir > 0 ? 1 : -3), gy - 19, 3, 1, "#ff5a4d");
    } else {
      box(ctx, x + (g.dir > 0 ? 1 : -2), gy - 19, 1, 1, "#1a1a22");
    }
  }

  function drawDog(ctx, d, th) {
    const gy = floorY(d.floor);
    const x = Math.round(d.x);
    const dir = d.dir;
    ctx.globalAlpha = 0.35;
    box(ctx, x - 9, gy - 1, 18, 2, "#000000");
    ctx.globalAlpha = 1;
    const trot = !d.sniffing && Math.floor(s.anim * 12 + d.x * 0.05) % 2 === 0;
    const hy = d.sniffing ? 2 : 0;
    // tail
    const tx = dir > 0 ? x - 11 : x + 8;
    box(ctx, tx, gy - 12 + (trot ? 0 : -2), 3, 2, "#2a2330");
    box(ctx, tx + (dir > 0 ? -2 : 2), gy - 14 + (trot ? 1 : -1), 2, 2, "#2a2330");
    // body
    box(ctx, x - 8, gy - 11, 16, 7, "#3b2f3a");
    box(ctx, x - 7, gy - 12, 14, 2, "#51404c");
    // security vest / harness
    box(ctx, x - 5, gy - 10, 10, 5, "#7a2a3e");
    box(ctx, x - 4, gy - 9, 8, 1, "#ffcf5a");
    // legs
    box(ctx, x - 6, gy - 5, 2, 5, "#2a2330");
    box(ctx, x + 4, gy - 5, 2, 5, "#2a2330");
    if (trot) {
      box(ctx, x - 3, gy - 4, 2, 4, "#2a2330");
      box(ctx, x + 1, gy - 4, 2, 4, "#2a2330");
    }
    // head
    const hx = dir > 0 ? x + 7 : x - 15;
    box(ctx, hx, gy - 13 + hy, 8, 7, "#463642");
    box(ctx, hx + (dir > 0 ? 6 : -2), gy - 10 + hy, 4, 3, "#5a4653");
    // ear
    box(ctx, hx + (dir > 0 ? 1 : 4), gy - 16 + hy, 3, 3, "#2a2330");
    // eye + collar
    box(ctx, hx + (dir > 0 ? 4 : 2), gy - 11 + hy, 1, 1, "#ff5a4d");
    box(ctx, hx + (dir > 0 ? 0 : 3), gy - 8 + hy, 5, 1, "#ffcf5a");
    if (d.sniffing) {
      box(ctx, hx + (dir > 0 ? 8 : -3), gy - 8 + hy, 2, 2, "#ffcf5a");
    }
    if (th.carStyle === "steel") {
      // Records Floor dogs have a tiny scanner tag blink.
      if (Math.floor(s.anim * 5 + d.x * 0.02) % 2 === 0) {
        box(ctx, x - 1, gy - 16, 2, 2, "#69f0ae");
      }
    }
  }

  function drawCamera(ctx, cam, th) {
    const gy = floorY(cam.floor);
    const mountY = gy - 34;
    const x = Math.round(cam.x);
    const bx = cam.beamX;

    // Beam cone.
    const hidden = s.effects.cloak > 0;
    const alert = cam.cd > 0;
    const detecting = cam.detecting || cam.charge > 0;
    const beamColor = hidden ? "#5f7aa8" : alert || detecting ? "#ff5a4d" : "#ffe27a";
    ctx.globalAlpha = hidden ? 0.1 : alert || detecting ? 0.3 : 0.17;
    for (let k = 0; k < 8; k++) {
      const t = (k + 1) / 8;
      const yy = mountY + 4 + (gy - 2 - (mountY + 4)) * t;
      const cx = x + (bx - x) * t;
      const half = 3 + t * 8;
      box(ctx, cx - half, yy, half * 2, 2, beamColor);
    }
    ctx.globalAlpha = hidden ? 0.25 : 0.75;
    box(ctx, bx - 9, gy - 2, 18, 2, beamColor);
    ctx.globalAlpha = 1;

    // Bracket and housing.
    box(ctx, x - 2, mountY - 9, 4, 8, th.slabDark);
    box(ctx, x - 8, mountY - 5, 16, 10, "#202838");
    box(ctx, x - 7, mountY - 4, 14, 2, th.slabHi);
    box(ctx, x - 3, mountY - 2, 6, 5, "#0a1018");
    box(ctx, x - 1, mountY - 1, 2, 3, beamColor);
    // Detection little bar.
    const chargeW = Math.min(1, cam.charge / 0.55) * 10;
    if (cam.cd > 0) {
      box(ctx, x - 6, mountY - 11, 12, 3, "#5a2028");
      box(ctx, x - 5, mountY - 10, 10, 1, "#ff5a4d");
    } else if (chargeW > 0.5) {
      box(ctx, x - 5, mountY - 11, 10, 3, "#1a2433");
      box(ctx, x - 5, mountY - 10, chargeW, 1, "#ffcf5a");
    }
  }

  function drawLaser(ctx, l, th) {
    const gy = floorY(l.floor);
    const x = Math.round(l.x);
    const top = gy - 26;
    // emitters
    box(ctx, x - 3, top - 3, 6, 3, th.slabHi);
    box(ctx, x - 3, gy - 1, 6, 2, th.slabDark);
    if (l.on) {
      ctx.globalAlpha = 0.25;
      box(ctx, x - 3, top, 6, 26, "#ff3b3b");
      ctx.globalAlpha = 1;
      box(ctx, x - 1, top, 2, 26, "#ff5a4d");
      box(ctx, x - 1, top, 1, 26, "#ffd0c0");
      box(ctx, x - 2, top - 1, 4, 2, "#ffcf5a");
      box(ctx, x - 2, gy - 2, 4, 2, "#ffcf5a");
    } else {
      ctx.globalAlpha = 0.35;
      for (let yy = top; yy < gy; yy += 4) {
        box(ctx, x, yy, 1, 2, "#7a3a4a");
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawGridBars(ctx, b, th) {
    const gy = Math.round(b.y);
    const x = Math.round(b.x);
    const top = gy - 26;
    // floor + ceiling emitter rails for the moving grid.
    ctx.globalAlpha = 0.25;
    box(ctx, x - 3, top, 6, 26, b.glow);
    ctx.globalAlpha = 1;
    box(ctx, x - 1, top, 2, 26, b.glow);
    box(ctx, x - 1, top, 1, 26, "#fff0f8");
    box(ctx, x - 3, top - 3, 6, 3, th.slabHi);
    box(ctx, x - 3, gy - 1, 6, 2, th.slabDark);
    box(ctx, x - 2, top - 2, 4, 1, b.glow);
    box(ctx, x - 2, gy - 1, 4, 1, b.glow);
  }

  function drawGridRails(ctx, cfg, th) {
    if (!cfg.gridBars || cfg.gridBars.length === 0) return;
    const g = cfg.gridBars[0];
    const barFloor = Number.isFinite(g.floor) ? g.floor : cfg.floors - 1;
    const gy = floorY(barFloor);
    const y = gy - 27;
    ctx.globalAlpha = 0.7;
    box(ctx, g.min - 8, y, g.max - g.min + 16, 2, th.slabDark);
    box(ctx, g.min - 8, y, g.max - g.min + 16, 1, th.brick);
    box(ctx, g.min - 10, y - 2, 6, 6, th.slabHi);
    box(ctx, g.max + 4, y - 2, 6, 6, th.slabHi);
    box(ctx, g.min - 8, y - 1, 2, 4, th.accent);
    box(ctx, g.max + 6, y - 1, 2, 4, th.accent);
    ctx.globalAlpha = 1;
  }

  function drawBoss(ctx, cfg, th) {
    const b = s.boss;
    if (!b) return;
    const gy = floorY(b.floor);
    const x = Math.round(b.x);
    const enraged = b.enraged;
    const charging = b.state === "charge";
    const windup = b.state === "windup";
    const stunned = b.state === "stun";
    const walk = b.state === "patrol" && Math.floor(s.anim * 8) % 2 === 0;
    const flash = (windup || enraged) && Math.floor(s.anim * 14) % 2 === 0;
    const maxPhases = Math.max(1, b.maxPhases || 1);
    const phase = Math.max(1, Math.min(maxPhases, b.phase || 1));

    // Shadow
    ctx.globalAlpha = 0.4;
    box(ctx, x - 10, gy - 1, 20, 3, "#000000");
    ctx.globalAlpha = 1;

    // Charge streaks / aura
    if (charging) {
      ctx.globalAlpha = 0.4;
      for (let k = 1; k <= 3; k++) {
        box(ctx, x - b.dir * (16 + k * 7), gy - 28 + k * 5, 10, 2, "#ff5a4d");
      }
      ctx.globalAlpha = 1;
    }
    if (enraged) {
      ctx.globalAlpha = 0.22 + 0.1 * Math.sin(s.anim * 12);
      box(ctx, x - 12, gy - 38, 24, 38, "#ff3b5a");
      ctx.globalAlpha = 1;
    } else if (maxPhases > 1 && phase === 2) {
      ctx.globalAlpha = 0.18 + 0.08 * Math.sin(s.anim * 9);
      box(ctx, x - 12, gy - 38, 24, 38, "#ff9f5a");
      ctx.globalAlpha = 1;
    }

    // Legs / boots
    box(ctx, x - 6, gy - 10, 5, 10, "#1a1226");
    box(ctx, x + 1, gy - 10, 5, 10, "#1a1226");
    if (walk) {
      box(ctx, x - 8, gy - 2, 6, 2, "#0e0a18");
      box(ctx, x + 2, gy - 2, 6, 2, "#0e0a18");
    } else {
      box(ctx, x - 7, gy - 2, 5, 2, "#0e0a18");
      box(ctx, x + 2, gy - 2, 5, 2, "#0e0a18");
    }

    // Long coat / rival uniform
    const kind = b.kind || "voss";
    const baseCoat =
      kind === "rival"
        ? "#2a4f7a"
        : kind === "warden"
          ? "#6a2a1e"
          : kind === "auditor"
            ? "#2a5a50"
            : kind === "tide"
              ? "#1f5a7a"
              : kind === "regent"
                ? "#5a1a3a"
                : "#5a2440";
    const baseCoatDark =
      kind === "rival"
        ? "#1a3350"
        : kind === "warden"
          ? "#421810"
          : kind === "auditor"
            ? "#1c3e36"
            : kind === "tide"
              ? "#123c50"
              : kind === "regent"
                ? "#3a1026"
                : "#3a1630";
    const baseSash =
      kind === "rival"
        ? "#ffcf5a"
        : kind === "warden"
          ? "#ffe27a"
          : kind === "auditor"
            ? "#d9c34a"
            : kind === "tide"
              ? "#7fe9ff"
              : kind === "regent"
                ? "#ffe27a"
                : "#b23a5c";
    const enragedCoat =
      kind === "rival"
        ? "#3a6a9a"
        : kind === "warden"
          ? "#8a2a1a"
          : kind === "auditor"
            ? "#3a7a6a"
            : kind === "tide"
              ? "#2a7a9a"
              : kind === "regent"
                ? "#8a1f4a"
                : "#7a1f3a";
    const coat = flash ? "#ffd0d0" : enraged ? enragedCoat : baseCoat;
    const coatDark = baseCoatDark;
    box(ctx, x - 8, gy - 26, 16, 17, coat);
    box(ctx, x - 9, gy - 16, 18, 7, coatDark);
    box(ctx, x - 1, gy - 25, 2, 15, "#ffcf5a");
    // sash
    box(ctx, x - 8, gy - 24, 3, 11, baseSash);
    box(ctx, x - 7, gy - 21, 3, 2, "#ffcf5a");
    // shoulders
    box(ctx, x - 10, gy - 27, 20, 4, coatDark);
    box(ctx, x - 11, gy - 28, 4, 3, "#ffcf5a");
    box(ctx, x + 7, gy - 28, 4, 3, "#ffcf5a");
    // arms
    const armSide = b.dir > 0 ? 1 : -1;
    box(ctx, x + armSide * 10, gy - 24, 3, 9, coat);
    box(ctx, x + armSide * 10, gy - 16, 3, 3, "#e8be92");

    // Head
    box(ctx, x - 5, gy - 33, 10, 7, "#e8be92");
    // Peak cap / helmet
    const cap =
      kind === "rival"
        ? "#1a2a44"
        : kind === "warden"
          ? "#2a1410"
          : kind === "auditor"
            ? "#14261f"
            : kind === "tide"
              ? "#0e2a3a"
              : kind === "regent"
                ? "#3a1020"
                : "#2a1638";
    box(ctx, x - 7, gy - 36, 14, 4, cap);
    box(ctx, x - 7, gy - 33, 14, 1, "#ffcf5a");
    box(ctx, x + (b.dir > 0 ? 6 : -9), gy - 32, 4, 2, cap);
    // eyes / visor glint
    box(ctx, x + (b.dir > 0 ? 1 : -4), gy - 30, 3, 1, enraged || windup ? "#ff3b3b" : "#1a1a22");
    if (kind === "regent") {
      // The Midnight Regent's crown.
      box(ctx, x - 6, gy - 40, 12, 3, "#ffcf5a");
      box(ctx, x - 6, gy - 43, 3, 3, "#ffcf5a");
      box(ctx, x - 1, gy - 44, 2, 4, "#ffe27a");
      box(ctx, x + 3, gy - 43, 3, 3, "#ffcf5a");
    }
    // Stun stars
    if (stunned) {
      for (let k = 0; k < 3; k++) {
        const ang = s.anim * 6 + k * 2.1;
        const sx = x + Math.cos(ang) * 9;
        const sy = gy - 40 + Math.sin(ang) * 3;
        box(ctx, sx, sy, 2, 2, "#ffe27a");
      }
    }
    if (windup) {
      box(ctx, x + b.dir * 13, gy - 30, 3, 8, "#ff5a4d");
      box(ctx, x + b.dir * 13, gy - 37, 3, 4, "#ff5a4d");
    }

    // Name tag
    const baseLabel = enraged ? b.alertLabel || "ALERTED!" : b.tag || "SECURITY";
    const label = maxPhases > 1 ? `${baseLabel} · P${phase}/${maxPhases}` : baseLabel;
    const labelColor = enraged ? "#ff7a6a" : maxPhases > 1 && phase === 2 ? "#ffb454" : "#ffcf5a";
    const labelW = Math.max(56, label.length * 4 + 10);
    box(ctx, x - labelW / 2, gy - 48, labelW, 9, "#050810");
    if (maxPhases > 1) {
      for (let k = 0; k < maxPhases; k++) {
        box(
          ctx,
          x - maxPhases * 4 + k * 8,
          gy - 54,
          6,
          3,
          k < phase ? (phase >= maxPhases ? "#ff7a6a" : "#ffb454") : "#3a2430",
        );
      }
    }
    ctx.fillStyle = labelColor;
    ctx.font = "bold 6px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, x, gy - 47);
    void cfg;
    void th;
  }

  function drawBolts(ctx) {
    for (const bolt of s.bolts) {
      const x = Math.round(bolt.x);
      const y = Math.round(floorY(bolt.floor) - 12);
      ctx.globalAlpha = 0.35;
      box(ctx, x - 5, y - 5, 10, 10, "#ff9f5a");
      ctx.globalAlpha = 1;
      box(ctx, x - 3, y - 3, 6, 6, "#ffcf5a");
      box(ctx, x - 1, y - 1, 2, 2, "#fff8e0");
      box(ctx, x - 5, y - 1, 2, 2, "#ff5a4d");
      box(ctx, x + 3, y - 1, 2, 2, "#ff5a4d");
    }
  }

  function drawPickups(ctx, cfg, th) {
    for (const pk of s.pickups) {
      if (!pk.active) continue;
      const gy = floorY(pk.floor);
      const def = PICKUP_TYPES[pk.type];
      const bob = Math.round(Math.sin(s.anim * 3 + pk.idx * 1.7) * 2);
      const x = pk.x;
      const y = gy - 22 + bob;

      ctx.globalAlpha = 0.2 + 0.08 * Math.sin(s.anim * 4 + pk.idx);
      box(ctx, x - 12, y - 5, 24, 21, def.color);
      ctx.globalAlpha = 1;
      ctx.globalAlpha = 0.32;
      box(ctx, x - 8, gy - 1, 16, 2, "#000000");
      ctx.globalAlpha = 1;

      // Briefcase handle
      box(ctx, x - 4, y - 5, 8, 2, def.color);
      box(ctx, x - 5, y - 4, 2, 2, def.color);
      box(ctx, x + 3, y - 4, 2, 2, def.color);
      // Briefcase body
      box(ctx, x - 7, y - 3, 14, 11, def.dark);
      box(ctx, x - 7, y - 3, 14, 2, def.color);
      box(ctx, x - 6, y - 1, 12, 8, def.color);
      box(ctx, x - 5, y, 10, 6, def.dark);
      // Icon
      switch (pk.type) {
        case "cloak":
          box(ctx, x - 3, y + 1, 2, 4, def.light);
          box(ctx, x - 1, y, 4, 2, def.light);
          box(ctx, x + 1, y + 2, 2, 3, def.light);
          break;
        case "speed":
          box(ctx, x, y, 2, 2, def.light);
          box(ctx, x - 2, y + 2, 3, 2, def.light);
          box(ctx, x - 2, y + 3, 2, 2, def.light);
          box(ctx, x - 1, y + 5, 2, 1, def.light);
          break;
        case "extra":
          box(ctx, x - 3, y, 6, 6, def.light);
          box(ctx, x - 1, y + 1, 2, 3, def.dark);
          box(ctx, x, y + 3, 2, 1, def.dark);
          break;
        case "shield":
          box(ctx, x - 4, y, 8, 2, def.light);
          box(ctx, x - 3, y + 2, 6, 2, def.light);
          box(ctx, x - 2, y + 4, 4, 1, def.light);
          box(ctx, x - 1, y + 5, 2, 1, def.light);
          break;
        case "double":
          ctx.fillStyle = def.light;
          ctx.font = "bold 7px monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText("x2", x, y + 1);
          break;
        case "repair":
          box(ctx, x - 1, y, 2, 6, def.light);
          box(ctx, x - 3, y + 2, 6, 2, def.light);
          break;
        default:
          break;
      }
    }
  }

  function drawPlayer(ctx, cfg, th) {
    const p = s.player;
    const feet = playerFeetY();
    const moving = p.mode === "ride" ? s.cars[p.shaft].moving : !!p.moving;

    if (s.effects.speed > 0 && moving) {
      ctx.globalAlpha = 0.35;
      box(ctx, p.x - p.facing * 10 - 4, feet - 16, 6, 2, "#69f0ae");
      box(ctx, p.x - p.facing * 14 - 4, feet - 8, 7, 2, "#69f0ae");
      ctx.globalAlpha = 1;
    }

    if (s.effects.cloak > 0) {
      ctx.globalAlpha = 0.42;
      drawCourier(ctx, p.x, feet, p.facing, moving);
      ctx.globalAlpha = 1;
      const shimmer = Math.floor(s.anim * 8) % 2 === 0;
      ctx.globalAlpha = 0.75;
      box(ctx, p.x - 6, feet - 28 + (shimmer ? 0 : 1), 12, 1, "#b48cff");
      box(ctx, p.x - 8, feet - 24, 16, 1, "#d9c8ff");
      box(ctx, p.x - 7, feet - 4, 14, 1, "#b48cff");
      ctx.globalAlpha = 1;
    } else if (!(p.invuln > 0 && !s.hitBeat && p.dashTime <= 0 && s.phase === "play" && Math.floor(s.anim * 18) % 2 === 0)) {
      drawCourier(ctx, p.x, feet, p.facing, moving);
    }

    if (p.dashTime > 0) {
      ctx.globalAlpha = 0.55;
      const dir = p.dashDir || p.facing || 1;
      box(ctx, p.x - dir * 12, feet - 18, dir * 10, 2, "#7fe9ff");
      box(ctx, p.x - dir * 16, feet - 10, dir * 12, 2, "#7fe9ff");
      ctx.globalAlpha = 1;
    }

    if (s.effects.speed > 0) {
      box(ctx, Math.round(p.x) - 4, Math.round(feet) - 2, 4, 2, "#69f0ae");
      box(ctx, Math.round(p.x) + 1, Math.round(feet) - 2, 4, 2, "#69f0ae");
    }

    if (s.effects.shield) {
      const pulse = 0.72 + 0.2 * Math.sin(s.anim * 7);
      ctx.globalAlpha = pulse;
      const ix = Math.round(p.x);
      const iy = Math.round(feet);
      box(ctx, ix - 13, iy - 30, 26, 2, "#7fe9ff");
      box(ctx, ix - 13, iy - 30, 2, 30, "#7fe9ff");
      box(ctx, ix + 11, iy - 30, 2, 30, "#7fe9ff");
      box(ctx, ix - 11, iy - 2, 22, 2, "#7fe9ff");
      box(ctx, ix - 14, iy - 19, 2, 6, "#e0fbff");
      box(ctx, ix + 12, iy - 19, 2, 6, "#e0fbff");
      ctx.globalAlpha = 1;
    }
    void cfg;
    void th;
  }

  function drawShadowBlob(ctx, x, gy) {
    ctx.globalAlpha = 0.35;
    box(ctx, x - 9, gy - 1, 18, 2, "#000000");
    ctx.globalAlpha = 1;
  }

  // ---------- Scene rendering ----------

  function drawRooms(ctx, cfg, th) {
    for (let f = 0; f < cfg.floors; f++) {
      const gy = floorY(f);
      const top = f === cfg.floors - 1 ? HUD_H : floorY(f + 1) + 4;
      const roomH = gy - top;
      if (roomH <= 0) continue;
      box(ctx, 8, top, W - 16, roomH, f % 2 === 0 ? th.wallA : th.wallB);

      if (th.carStyle === "brass") {
        // Lobby: warm brick bands, framed city windows, wall sconces.
        for (let y = top + 7; y < gy - 4; y += 10) {
          box(ctx, 8, y, W - 16, 1, th.brick);
          const off = (Math.floor((y - top) / 10) % 2) * 12;
          for (let x = 14 + off; x < W - 10; x += 24) {
            box(ctx, x, y, 1, 9, th.brick);
          }
        }
        for (let k = 0; k < 4; k++) {
          const wx = 96 + k * 32;
          if (wx > 214) continue;
          const wy = top + 9;
          box(ctx, wx - 1, wy - 1, 20, 15, th.brick);
          box(ctx, wx, wy, 18, 13, th.glass);
          const lit = (f * 3 + k) % 4 !== 1;
          if (lit) {
            box(ctx, wx + 1, wy + 5, 16, 7, th.glassDim);
            box(ctx, wx + 2, wy + 8, 4, 4, th.glassLit);
            box(ctx, wx + 8, wy + 6, 3, 6, th.glassLit);
            box(ctx, wx + 13, wy + 9, 3, 3, th.glassDim);
          } else {
            box(ctx, wx + 1, wy + 9, 16, 3, th.glassDim);
          }
          box(ctx, wx + 8, wy, 2, 13, th.brick);
          box(ctx, wx, wy + 6, 18, 1, th.brick);
        }
        // Sconces.
        for (const sx of [28, 292]) {
          box(ctx, sx, top + 12, 3, 6, "#3a2f22");
          box(ctx, sx - 1, top + 10, 5, 3, "#ffcf5a");
          ctx.globalAlpha = 0.16;
          box(ctx, sx - 4, top + 13, 11, 9, "#ffe27a");
          ctx.globalAlpha = 1;
        }
        if (f === 0) {
          // Lobby entrance mat, plant, and reception counter silhouette.
          box(ctx, 20, gy - 2, 28, 2, th.accent);
          box(ctx, 14, gy - 12, 6, 10, "#5a4634");
          box(ctx, 12, gy - 22, 10, 10, "#2f6a4a");
          box(ctx, 14, gy - 25, 6, 4, "#3f8a62");
          box(ctx, 286, gy - 14, 18, 12, "#3a2f22");
          box(ctx, 284, gy - 16, 22, 3, "#5a4634");
          box(ctx, 292, gy - 24, 6, 8, "#8fa3b8");
          box(ctx, 293, gy - 27, 4, 3, "#cfe0ef");
        }
      } else if (th.carStyle === "steel") {
        // Records Floor: archive shelves, hanging fluorescents, crates.
        box(ctx, 8, top + 3, W - 16, 2, th.brick);
        for (let x = 14; x < W - 28; x += 26) {
          const sw = 22;
          const sh = Math.min(24, roomH - 10);
          if (sh < 10) continue;
          box(ctx, x, top + 5, sw, sh, th.glass);
          box(ctx, x, top + 5, sw, 1, th.slabHi);
          box(ctx, x, top + 5 + Math.floor(sh / 2), sw, 1, th.brick);
          for (let k = 0; k < 4; k++) {
            const spineColor = (x + k + f) % 5 === 0 ? th.accent2 : (x + k) % 3 === 0 ? th.accent : th.slabHi;
            box(ctx, x + 2 + k * 5, top + 8, 3, 5, spineColor);
            box(ctx, x + 2 + k * 5, top + 8 + Math.floor(sh / 2), 3, 4, k % 2 === 0 ? th.slabHi : th.accent);
          }
        }
        // Hanging tube lamps.
        for (const lx of [86, 190]) {
          const flick = Math.floor(s.anim * 9 + lx) % 17 !== 0;
          box(ctx, lx, top + 2, 2, 3, th.slabDark);
          box(ctx, lx - 12, top + 5, 28, 2, flick ? "#d9fff0" : "#3a5a50");
          if (flick) {
            ctx.globalAlpha = 0.1;
            box(ctx, lx - 16, top + 7, 36, 7, "#bff6e0");
            ctx.globalAlpha = 1;
          }
        }
        if (f === 0) {
          // File crates near the entrance.
          box(ctx, 14, gy - 9, 14, 9, "#4a3a2a");
          box(ctx, 14, gy - 10, 14, 2, "#7a5a3a");
          box(ctx, 17, gy - 7, 8, 2, th.accent2);
        }
      } else if (th.carStyle === "glass") {
        // Penthouse: panoramic night windows, gold trim, velvet wainscot.
        box(ctx, 8, top + 4, W - 16, Math.max(10, roomH - 14), "#120a26");
        // Window panes with stars and distant skyline.
        for (let pane = 0; pane < 8; pane++) {
          const px = 12 + pane * 38;
          box(ctx, px, top + 5, 34, Math.max(8, roomH - 17), th.glass);
          for (let k = 0; k < 3; k++) {
            const sx = px + 3 + ((pane * 7 + k * 11) % 26);
            const sy = top + 8 + ((pane * 5 + k * 7) % Math.max(4, roomH - 28));
            const tw = (Math.floor(s.anim * 2 + pane + k) % 4) !== 0;
            if (tw) box(ctx, sx, sy, 1, 1, k === 0 ? th.accent2 : "#d9c8ff");
          }
          // Tiny distant skyline.
          for (let k = 0; k < 4; k++) {
            const bh = 3 + ((pane + k * 3) % 5);
            const bw = 4 + ((k + pane) % 3);
            const bx2 = px + 2 + k * 8;
            const baseY = gy - 9;
            if (bx2 + bw <= px + 34) {
              box(ctx, bx2, baseY - bh, bw, bh, "#1e1438");
              if ((pane + k) % 3 === 0) box(ctx, bx2 + 1, baseY - bh + 1, 1, 1, th.glassLit);
            }
          }
          box(ctx, px + 34, top + 4, 2, Math.max(8, roomH - 15), th.brick);
        }
        box(ctx, 8, top + 3, W - 16, 2, th.accent2);
        box(ctx, 8, gy - 9, W - 16, 9, th.brick);
        box(ctx, 8, gy - 9, W - 16, 1, th.accent);
        if (f === 0) {
          // Marble floor runner.
          box(ctx, 20, gy - 2, W - 40, 2, "#4a2a66");
          box(ctx, 26, gy - 2, W - 52, 1, th.accent);
        }
      } else if (th.carStyle === "harbor") {
        // Lantern Harbor: corrugated dock walls, portholes, hanging lanterns.
        for (let y = top + 5; y < gy - 6; y += 9) {
          box(ctx, 10, y, W - 20, 1, th.brick);
          for (let x = 18 + ((y - top) % 18); x < W - 14; x += 30) {
            box(ctx, x, y - 3, 1, 4, th.slabDark);
          }
        }
        for (let k = 0; k < 4; k++) {
          const px = 104 + k * 34;
          const py = top + 12;
          pixelCircle(ctx, px, py, 8, th.brick);
          pixelCircle(ctx, px, py, 6, th.glass);
          box(ctx, px - 5, py + 1, 10, 4, th.glassDim);
          box(ctx, px - 4, py + 2, 3, 1, th.glassLit);
          box(ctx, px + 1, py - 3, 2, 2, "#d9ecff");
          box(ctx, px - 6, py, 12, 1, th.brick);
          box(ctx, px, py - 6, 1, 12, th.brick);
        }
        for (const lx of [32, 286]) {
          box(ctx, lx, top + 2, 2, 7, th.slabDark);
          box(ctx, lx - 4, top + 9, 10, 3, "#3a2f22");
          box(ctx, lx - 2, top + 10, 6, 5, "#ffcf5a");
          ctx.globalAlpha = 0.16;
          box(ctx, lx - 7, top + 14, 16, 12, "#ffe27a");
          ctx.globalAlpha = 1;
        }
        if (f === 0) {
          box(ctx, 16, gy - 12, 18, 12, "#4a3a2a");
          box(ctx, 16, gy - 12, 18, 2, "#7a5a3a");
          box(ctx, 19, gy - 8, 12, 2, th.accent);
          pixelCircle(ctx, 286, gy - 8, 7, "#3a5a60");
          box(ctx, 280, gy - 15, 12, 2, "#86a6a0");
          box(ctx, 282, gy - 14, 2, 14, "#4f6a6a");
          box(ctx, 288, gy - 14, 2, 14, "#4f6a6a");
        }
      } else if (th.carStyle === "exchange") {
        // Halcyon Exchange: ticker boards, columns and brass chandeliers.
        box(ctx, 8, top + 4, W - 16, 2, th.brick);
        for (let k = 0; k < 3; k++) {
          const bx = 94 + k * 52;
          const by = top + 7;
          const bh = Math.max(10, Math.min(22, roomH - 18));
          box(ctx, bx - 1, by - 1, 34, bh + 2, th.slabDark);
          box(ctx, bx, by, 32, bh, th.glass);
          for (let row = 0; row < Math.floor((bh - 4) / 6); row++) {
            for (let col = 0; col < 8; col++) {
              if ((row * 7 + col * 3 + k + f) % 5 === 0) continue;
              const hBar = 2 + ((row * 3 + col + k + f) % 3);
              const colr =
                (row + col + k) % 3 === 0
                  ? th.accent2
                  : (row + col) % 2 === 0
                    ? th.accent
                    : th.slabHi;
              const up = (row + k) % 2 === 0;
              box(ctx, bx + 2 + col * 4, by + 2 + row * 6 + (up ? 2 - hBar : 0), 3, hBar, colr);
            }
          }
          box(ctx, bx - 1, by - 2, 34, 2, th.accent);
        }
        for (const cx of [30, 286]) {
          box(ctx, cx, top + 8, 8, Math.max(8, roomH - 16), th.brick);
          box(ctx, cx, top + 8, 2, Math.max(8, roomH - 16), th.slabHi);
          box(ctx, cx + 6, top + 8, 2, Math.max(8, roomH - 16), th.slabDark);
          box(ctx, cx - 2, top + 6, 12, 3, th.slabHi);
        }
        box(ctx, 156, top + 2, 2, 6, th.frameDark);
        box(ctx, 146, top + 8, 22, 2, th.frame);
        box(ctx, 148, top + 10, 3, 3, th.frameGlowMove);
        box(ctx, 158, top + 10, 3, 3, th.frameGlowMove);
        box(ctx, 165, top + 10, 3, 3, th.frameGlowMove);
        if (f === 0) {
          box(ctx, 14, gy - 10, 22, 10, "#263a2c");
          box(ctx, 14, gy - 10, 22, 2, th.accent);
          box(ctx, 18, gy - 6, 14, 2, th.slabHi);
        }
      } else if (th.carStyle === "tideworks") {
        // Tide Regulator: paddle wheels, copper pipes and glowing water.
        box(ctx, 8, top + 4, W - 16, 2, th.brick);
        for (let k = 0; k < 3; k++) {
          const wx = 108 + k * 52;
          const wy = top + Math.max(22, Math.floor(roomH / 2) + 2);
          pixelCircle(ctx, wx, wy, 14, th.brick);
          pixelCircle(ctx, wx, wy, 11, th.glass);
          pixelCircle(ctx, wx, wy, 4, th.slab);
          for (let p = 0; p < 6; p++) {
            const a = s.anim * 1.2 * (k % 2 === 0 ? 1 : -1) + (p / 6) * Math.PI * 2;
            const px = Math.round(wx + Math.cos(a) * 12);
            const py = Math.round(wy + Math.sin(a) * 12);
            box(ctx, px - 2, py - 2, 5, 4, th.accent);
          }
          box(ctx, wx - 15, wy - 2, 30, 1, th.slabHi);
          box(ctx, wx - 1, wy - 15, 2, 30, th.slabDark);
        }
        box(ctx, 10, top + 7, W - 20, 2, th.slab);
        for (let x = 22; x < W - 20; x += 28) {
          box(ctx, x, top + 6, 4, 4, th.accent);
          box(ctx, x + 1, top + 7, 2, 2, th.glassLit);
        }
        box(ctx, 14, gy - 7, W - 28, 2, th.accent);
        ctx.globalAlpha = 0.3;
        box(ctx, 14, gy - 6, W - 28, 4, th.accent);
        ctx.globalAlpha = 1;
        for (let x = 20; x < W - 20; x += 18) {
          const off = Math.floor(s.anim * 14 + x) % 18;
          box(ctx, x + off, gy - 5, 8, 1, th.glassLit);
        }
        if (f === 0) {
          box(ctx, 280, gy - 22, 16, 22, th.brick);
          box(ctx, 278, gy - 24, 20, 3, th.slabHi);
          box(ctx, 284, gy - 18, 8, 4, th.accent);
          box(ctx, 286, gy - 12, 4, 8, th.frameDark);
        }
      } else if (th.carStyle === "spire") {
        // Midnight Spire: storm windows, bronze bells and crimson banners.
        for (let k = 0; k < 5; k++) {
          const wx = 26 + k * 62;
          const wy = top + 7;
          const wh = Math.max(8, Math.min(roomH - 14, 26));
          box(ctx, wx - 1, wy - 1, 26, wh + 2, th.brick);
          box(ctx, wx, wy, 24, wh, th.glass);
          box(ctx, wx + 4, wy - 3, 16, 2, th.brick);
          box(ctx, wx + 8, wy - 5, 8, 2, th.brick);
          if (Math.floor(s.anim * 4 + k + f) % 7 === 0) {
            box(ctx, wx + 6, wy + 3, 2, 7, th.glassLit);
            box(ctx, wx + 8, wy + 9, 2, 5, th.glassLit);
            box(ctx, wx + 10, wy + 13, 2, 4, th.glassLit);
          } else {
            box(ctx, wx + 10, wy + 3, 1, wh - 7, th.glassDim);
            box(ctx, wx + 4, wy + 10, 16, 1, th.glassDim);
          }
        }
        const bx = 160;
        const by = top + 12;
        box(ctx, bx, top + 2, 2, 8, th.frameDark);
        box(ctx, bx - 5, by + 5, 12, 3, th.frame);
        box(ctx, bx - 7, by + 8, 16, 5, th.frame);
        box(ctx, bx - 8, by + 13, 18, 2, th.frameDark);
        box(ctx, bx - 1, by + 15, 4, 3, th.frameDark);
        const swing = Math.round(Math.sin(s.anim * 2 + f) * 1.5);
        box(ctx, bx + swing, by + 15, 2, Math.max(4, Math.min(14, gy - by - 20)), th.frameRail);
        for (const rx of [58, 262]) {
          box(ctx, rx, top + 5, 8, Math.min(20, roomH - 14), "#5a1f2e");
          box(ctx, rx, top + 5, 8, 2, th.accent2);
          box(ctx, rx + 3, top + 9, 2, 8, th.accent);
        }
      } else if (th.carStyle === "crown") {
        // Crown Clock: royal-blue panels, gold molding and clock faces.
        box(ctx, 8, top + 5, W - 16, 2, th.accent);
        box(ctx, 8, gy - 8, W - 16, 8, th.brick);
        box(ctx, 8, gy - 8, W - 16, 1, th.accent);
        for (let k = 0; k < 3; k++) {
          const cx = 112 + k * 50;
          const cy = top + Math.max(22, Math.floor(roomH / 2));
          pixelCircle(ctx, cx, cy, 13, th.slabDark);
          pixelCircle(ctx, cx, cy, 11, th.accent);
          pixelCircle(ctx, cx, cy, 9, th.glass);
          for (let t = 0; t < 12; t++) {
            const a = (t / 12) * Math.PI * 2;
            box(
              ctx,
              Math.round(cx + Math.cos(a) * 7) - 1,
              Math.round(cy + Math.sin(a) * 7) - 1,
              2,
              2,
              th.accent,
            );
          }
          box(ctx, cx - 1, cy - 5, 2, 6, th.accent2);
          box(ctx, cx, cy - 1, 5, 2, th.accent2);
          const handA = s.anim * 0.8 + k * 1.3;
          box(
            ctx,
            cx + Math.round(Math.cos(handA) * 6) - 1,
            cy + Math.round(Math.sin(handA) * 6) - 1,
            2,
            2,
            th.hudText,
          );
        }
        for (let k = 0; k < 4; k++) {
          const px = 36 + k * 83;
          box(ctx, px, top + 8, 10, Math.max(8, roomH - 20), th.brick);
          box(ctx, px, top + 8, 10, 2, th.accent);
          box(ctx, px + 4, top + 10, 2, Math.max(4, roomH - 24), th.slabHi);
        }
        const crownX = 160;
        box(ctx, crownX - 10, top + 4, 20, 4, th.accent);
        box(ctx, crownX - 10, top + 1, 4, 4, th.accent);
        box(ctx, crownX - 2, top, 4, 5, th.accent2);
        box(ctx, crownX + 6, top + 1, 4, 4, th.accent);
      } else {
        // Midnight Crown: giant engine gears, molten channels, crown above.
        box(ctx, 8, top + 4, W - 16, 2, th.accent);
        box(ctx, 8, gy - 10, W - 16, 10, th.brick);
        box(ctx, 8, gy - 10, W - 16, 1, th.accent2);
        for (let k = 0; k < 3; k++) {
          const gx = 104 + k * 56;
          const gyy = top + Math.max(24, Math.floor(roomH / 2) + 2);
          const dir = k % 2 === 0 ? 1 : -1;
          pixelCircle(ctx, gx, gyy, 16, th.brick);
          pixelCircle(ctx, gx, gyy, 12, th.accent);
          pixelCircle(ctx, gx, gyy, 9, th.glass);
          for (let t = 0; t < 8; t++) {
            const a = s.anim * 0.9 * dir + (t / 8) * Math.PI * 2;
            const px = Math.round(gx + Math.cos(a) * 17);
            const py = Math.round(gyy + Math.sin(a) * 17);
            box(ctx, px - 2, py - 2, 5, 5, th.accent2);
            box(
              ctx,
              Math.round(gx + Math.cos(a) * 9) - 1,
              Math.round(gyy + Math.sin(a) * 9) - 1,
              2,
              2,
              th.accent,
            );
          }
          pixelCircle(ctx, gx, gyy, 3, th.accent2);
        }
        const crownX = 160;
        box(ctx, crownX - 14, top + 5, 28, 5, th.accent2);
        box(ctx, crownX - 14, top + 1, 5, 5, th.accent2);
        box(ctx, crownX - 5, top, 5, 6, th.accent);
        box(ctx, crownX + 4, top, 5, 6, th.accent);
        box(ctx, crownX + 9, top + 1, 5, 5, th.accent2);
        ctx.globalAlpha = 0.12 + 0.06 * Math.sin(s.anim * 3);
        box(ctx, 8, top + 10, W - 16, Math.max(8, roomH - 24), th.accent);
        ctx.globalAlpha = 1;
        for (let x = 20; x < W - 20; x += 24) {
          box(ctx, x, gy - 7, 12, 2, th.accent);
          box(ctx, x + 2, gy - 7, 5, 1, th.accent2);
        }
      }
      if (th.clock) {
        // Clockwork Gallery: a giant gear clock set into each landing.
        const gx = 160;
        const gyy = top + Math.max(16, Math.floor(roomH / 2) - 2);
        pixelCircle(ctx, gx, gyy, 12, th.brick);
        pixelCircle(ctx, gx, gyy, 10, th.accent2);
        pixelCircle(ctx, gx, gyy, 8, th.glass);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + s.anim * 0.35 * (k % 2 === 0 ? 1 : -1);
          box(ctx, gx + Math.cos(a) * 10 - 1, gyy + Math.sin(a) * 10 - 1, 3, 3, th.glassDim);
        }
        box(ctx, gx - 1, gyy - 6, 2, 6, th.accent2);
        box(ctx, gx, gyy - 1, 5, 2, th.accent2);
      }
    }
  }

  function drawExterior(ctx, cfg, th) {
    box(ctx, 0, HUD_H, 8, H - HUD_H, th.exterior);
    box(ctx, W - 8, HUD_H, 8, H - HUD_H, th.exterior);
    box(ctx, 8, HUD_H, 2, H - HUD_H, th.slabDark);
    box(ctx, W - 10, HUD_H, 2, H - HUD_H, th.slabDark);
    for (let f = 0; f < cfg.floors; f++) {
      const gy = floorY(f);
      const lit = f % 2 === 0;
      box(ctx, 2, gy - 22, 4, 6, lit ? th.extWindow : th.extWindowDim);
      box(ctx, W - 6, gy - 22, 4, 6, lit ? th.extWindowDim : th.extWindow);
    }
  }

  function drawSlabs(ctx, cfg, th) {
    const shafts = cfg.shafts;
    for (let f = 0; f < cfg.floors; f++) {
      const gy = floorY(f);
      let prev = 8;
      for (const sh of shafts) {
        if (sh.x > prev) {
          box(ctx, prev, gy, sh.x - prev, 4, th.slab);
          box(ctx, prev, gy, sh.x - prev, 1, th.slabHi);
          box(ctx, prev, gy + 3, sh.x - prev, 1, th.slabDark);
        }
        prev = Math.max(prev, sh.x + sh.w);
      }
      if (prev < W - 8) {
        box(ctx, prev, gy, W - 8 - prev, 4, th.slab);
        box(ctx, prev, gy, W - 8 - prev, 1, th.slabHi);
        box(ctx, prev, gy + 3, W - 8 - prev, 1, th.slabDark);
      }
    }
    // Ground / foundation below the lobby floor.
    const groundY = floorY(0) + 4;
    box(ctx, 8, groundY, W - 16, H - groundY, th.bgOuter);
    if (th.carStyle === "brass") {
      for (let x = 16; x < W - 16; x += 24) box(ctx, x, groundY + 6, 12, 2, th.wallA);
      box(ctx, 26, floorY(0) + 1, 20, 3, th.accent);
    } else if (th.carStyle === "steel") {
      for (let x = 16; x < W - 16; x += 32) {
        box(ctx, x, groundY + 5, 20, 2, th.wallA);
        box(ctx, x + 3, groundY + 9, 2, 2, th.accent);
      }
    } else if (th.carStyle === "glass") {
      for (let x = 14; x < W - 14; x += 28) {
        box(ctx, x, groundY + 6, 16, 1, th.wallB);
        box(ctx, x + 4, groundY + 10, 8, 1, th.brick);
      }
      box(ctx, 20, floorY(0) + 1, W - 40, 2, "#4a2a66");
    } else if (th.carStyle === "harbor") {
      for (let x = 14; x < W - 14; x += 18) {
        const wave = Math.floor(s.anim * 6 + x) % 18;
        box(ctx, x + wave, groundY + 5, 9, 1, th.accent);
        box(ctx, x + ((wave + 9) % 18), groundY + 9, 6, 1, th.glassDim);
      }
      box(ctx, 22, floorY(0) + 1, W - 44, 2, th.slabDark);
    } else if (th.carStyle === "exchange") {
      for (let x = 12; x < W - 12; x += 20) {
        box(ctx, x, groundY + 4, 16, 8, (x / 20) % 2 === 0 ? th.wallA : th.brick);
        box(ctx, x + 4, groundY + 6, 8, 1, th.accent);
      }
      box(ctx, 22, floorY(0) + 1, W - 44, 2, th.accent);
    } else if (th.carStyle === "tideworks") {
      for (let x = 16; x < W - 16; x += 24) {
        box(ctx, x, groundY + 4, 16, 2, th.slabDark);
        const flow = Math.floor(s.anim * 10 + x) % 24;
        box(ctx, x + flow, groundY + 8, 10, 1, th.accent);
      }
      box(ctx, 20, floorY(0) + 1, W - 40, 2, th.accent);
    } else if (th.carStyle === "spire") {
      for (let x = 14; x < W - 14; x += 30) {
        box(ctx, x, groundY + 4, 20, 2, th.brick);
        box(ctx, x + 7, groundY + 7, 4, 3, th.accent);
      }
      box(ctx, 24, floorY(0) + 1, W - 48, 2, th.slabDark);
    } else if (th.carStyle === "crown") {
      for (let x = 12; x < W - 12; x += 18) {
        box(ctx, x, groundY + 4, 14, 3, x % 36 === 12 ? th.accent : th.brick);
      }
      box(ctx, 20, floorY(0) + 1, W - 40, 2, th.accent);
    } else {
      for (let x = 16; x < W - 16; x += 24) {
        box(ctx, x, groundY + 4, 14, 2, th.accent);
        box(ctx, x + 2, groundY + 8, 8, 1, th.accent2);
      }
      box(ctx, 22, floorY(0) + 1, W - 44, 2, th.accent2);
    }
  }

  function drawShafts(ctx, cfg, th) {
    const topY = HUD_H;
    const bottomY = floorY(0);
    for (const sh of cfg.shafts) {
      box(ctx, sh.x, topY, sh.w, bottomY - topY, th.shaft);
      box(ctx, sh.x + 2, topY, 2, bottomY - topY, th.shaftRail);
      box(ctx, sh.x + sh.w - 4, topY, 2, bottomY - topY, th.shaftRail);
      box(ctx, sh.x, topY, 1, bottomY - topY, th.shaftEdge);
      box(ctx, sh.x + sh.w - 1, topY, 1, bottomY - topY, th.shaftEdge);
      for (let f = 0; f < cfg.floors; f++) {
        box(ctx, sh.x, floorY(f) - 1, sh.w, 2, th.shaftEdge);
        box(ctx, sh.x + 3, floorY(f) - 8, 2, 6, th.shaftRail);
        box(ctx, sh.x + sh.w - 5, floorY(f) - 8, 2, 6, th.shaftRail);
        // floor number tick
        const numColor = th.carStyle === "brass" ? th.accent2 : th.accent;
        box(ctx, sh.x + 8, floorY(f) - 12, 8, 2, numColor);
        for (let t = 0; t < f; t++) box(ctx, sh.x + 9 + t * 2, floorY(f) - 16, 1, 2, numColor);
      }
    }
  }

  function drawCars(ctx, cfg, th) {
    for (const car of s.cars) {
      const cx = car.x;
      const top = Math.round(car.y) - 26;
      const moving = car.moving;
      // cable
      box(ctx, cx + 11, HUD_H, 2, Math.max(0, top - HUD_H), th.frameRail);

      if (th.carStyle === "brass") {
        // Brass lobby lift.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        box(ctx, cx + 1, top + 2, 22, 1, th.frameDark);
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 1, top + 23, 22, 3, th.slab);
        // decorative cage bars
        box(ctx, cx + 7, top + 5, 1, 17, th.frameDark);
        box(ctx, cx + 16, top + 5, 1, 17, th.frameDark);
        box(ctx, cx + 10, top + 5, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
        box(ctx, cx + 10, top + 19, 4, 2, th.frameDark);
      } else if (th.carStyle === "steel") {
        // Records Floor steel service lift with hazard stripes.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        for (let h = 0; h < 5; h++) {
          box(ctx, cx + 2 + h * 4, top, 2, 3, h % 2 === 0 ? th.frameDark : th.frame);
        }
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        // mesh grate
        for (let gy2 = top + 7; gy2 < top + 21; gy2 += 4) {
          box(ctx, cx + 4, gy2, 16, 1, th.frameDark);
        }
        box(ctx, cx + 1, top + 23, 22, 3, "#d9c34a");
        for (let s2 = 0; s2 < 4; s2++) {
          box(ctx, cx + 2 + s2 * 5, top + 23, 2, 3, "#1a1a1a");
        }
        box(ctx, cx + 10, top + 4, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
      } else if (th.carStyle === "glass") {
        // Penthouse glass lift.
        box(ctx, cx + 1, top, 22, 2, th.frame);
        box(ctx, cx + 3, top + 2, 18, 21, moving ? th.frameInnerMove : th.frameInner);
        ctx.globalAlpha = 0.35;
        box(ctx, cx + 4, top + 3, 16, 19, th.frame);
        ctx.globalAlpha = 1;
        box(ctx, cx + 1, top + 2, 2, 24, th.frameRail);
        box(ctx, cx + 21, top + 2, 2, 24, th.frameRail);
        // glass reflections
        box(ctx, cx + 6, top + 5, 1, 14, th.frameRail);
        box(ctx, cx + 9, top + 8, 1, 7, th.frameRail);
        box(ctx, cx + 16, top + 6, 1, 11, th.frameDark);
        box(ctx, cx + 1, top + 24, 22, 2, th.frameDark);
        box(ctx, cx + 10, top + 3, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
        // magenta undercarriage glow
        ctx.globalAlpha = 0.25;
        box(ctx, cx + 2, top + 26, 20, 3, th.frameGlow);
        ctx.globalAlpha = 1;
      } else if (th.carStyle === "harbor") {
        // Harbor freight lift: timber slats, lantern, iron hooks.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        box(ctx, cx + 1, top + 2, 22, 1, th.frameDark);
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        for (let h = 0; h < 4; h++) {
          box(ctx, cx + 4, top + 6 + h * 4, 16, 1, th.frameDark);
        }
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 1, top + 23, 22, 3, th.frameDark);
        box(ctx, cx + 9, top + 3, 6, 2, moving ? th.frameGlowMove : th.frameGlow);
        box(ctx, cx + 10, top + 8, 4, 5, "#ffcf5a");
        ctx.globalAlpha = 0.22;
        box(ctx, cx + 6, top + 6, 12, 12, "#ffe27a");
        ctx.globalAlpha = 1;
      } else if (th.carStyle === "exchange") {
        // Exchange brass cage lift with a lit ticker strip.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        for (let h = 0; h < 5; h++) {
          box(ctx, cx + 2 + h * 4, top, 2, 3, h % 2 === 0 ? th.frameDark : th.frame);
        }
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        for (let b = top + 6; b < top + 21; b += 5) {
          box(ctx, cx + 4, b, 16, 1, th.frameDark);
        }
        box(ctx, cx + 9, top + 3, 6, 2, moving ? th.frameGlowMove : th.frameGlow);
        box(ctx, cx + 9, top + 21, 6, 2, th.accent2);
        box(ctx, cx + 1, top + 23, 22, 3, th.slabDark);
      } else if (th.carStyle === "tideworks") {
        // Copper tank lift with a glowing water gauge.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        box(ctx, cx + 4, top + 3, 16, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 3, 23, th.frameRail);
        box(ctx, cx + 20, top + 3, 3, 23, th.frameRail);
        box(ctx, cx + 1, top + 23, 22, 3, th.slabDark);
        box(ctx, cx + 10, top + 6, 4, 14, th.accent);
        const gauge = 3 + (Math.floor(s.anim * 3 + cx) % 9);
        box(ctx, cx + 11, top + 18 - gauge, 2, gauge, th.glassLit);
        box(ctx, cx + 9, top + 21, 6, 2, th.frameDark);
        // bubbles
        const bub = Math.floor(s.anim * 9 + cx) % 12;
        box(ctx, cx + 12, top + 18 - bub, 1, 1, th.glassLit);
      } else if (th.carStyle === "spire") {
        // Bell-cage lift: iron ribs, bronze bell and crimson pennant.
        box(ctx, cx + 1, top, 22, 2, th.frame);
        box(ctx, cx + 5, top + 2, 14, 2, th.frameDark);
        box(ctx, cx + 3, top + 4, 18, 19, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        for (let b = top + 8; b < top + 22; b += 5) {
          box(ctx, cx + 4, b, 16, 1, th.frameDark);
        }
        box(ctx, cx + 9, top + 4, 6, 4, th.slabDark);
        box(ctx, cx + 11, top + 6, 2, 4, th.accent2);
        box(ctx, cx + 1, top + 23, 22, 3, th.slabDark);
        box(ctx, cx + 10, top + 12, 4, 6, th.accent);
        box(ctx, cx + 8, top + 18, 8, 2, th.accent2);
      } else if (th.carStyle === "crown") {
        // Royal clock lift: gold trim, crown crest and blue glass.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        box(ctx, cx + 1, top + 2, 22, 1, th.frameDark);
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        ctx.globalAlpha = 0.4;
        box(ctx, cx + 4, top + 4, 16, 18, th.frame);
        ctx.globalAlpha = 1;
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 1, top + 23, 22, 3, th.frame);
        // crown crest
        box(ctx, cx + 8, top + 8, 8, 2, th.accent);
        box(ctx, cx + 8, top + 6, 2, 2, th.accent);
        box(ctx, cx + 11, top + 5, 2, 3, th.accent2);
        box(ctx, cx + 14, top + 6, 2, 2, th.accent);
        box(ctx, cx + 10, top + 4, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
        box(ctx, cx + 10, top + 20, 4, 2, th.frameDark);
      } else {
        // Midnight Crown engine carriage: dark iron, gold seams, red core.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        box(ctx, cx + 1, top + 2, 22, 1, th.frameDark);
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 4, top + 6, 16, 2, th.frame);
        box(ctx, cx + 4, top + 18, 16, 2, th.frame);
        // crown emblem
        box(ctx, cx + 8, top + 10, 8, 2, th.frameGlow);
        box(ctx, cx + 8, top + 8, 2, 2, th.frameGlow);
        box(ctx, cx + 11, top + 7, 2, 3, th.frameGlowMove);
        box(ctx, cx + 14, top + 8, 2, 2, th.frameGlow);
        box(ctx, cx + 1, top + 23, 22, 3, th.slabDark);
        box(ctx, cx + 10, top + 3, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
        ctx.globalAlpha = 0.25;
        box(ctx, cx + 2, top + 25, 20, 4, th.frameGlow);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawDoors(ctx, cfg, th) {
    for (const d of s.doors) {
      const gy = floorY(d.floor);
      const x = d.x;
      const y = gy - 27;
      box(ctx, x - 11, y - 2, 22, 31, "#0b111c");
      if (d.delivered) {
        box(ctx, x - 9, y, 18, 27, th.doorDone);
        box(ctx, x - 9, y, 18, 2, th.doorDoneAccent);
        box(ctx, x - 9, y, 2, 27, th.doorDoneAccent);
        box(ctx, x + 7, y, 2, 27, th.doorDoneAccent);
        drawCheck(ctx, x - 5, y + 9, "#b9ffe0");
        if (d.vault) {
          box(ctx, x - 11, y - 2, 22, 1, "#ffe27a");
          box(ctx, x - 11, y + 27, 22, 1, "#ffe27a");
        }
      } else {
        const blink = Math.floor(s.anim * 4) % 2 === 0;
        box(ctx, x - 9, y, 18, 27, th.doorIdle);
        box(ctx, x - 9, y, 18, 2, blink ? th.doorAccent : th.slabHi);
        box(ctx, x - 9, y, 2, 27, blink ? th.doorAccent : th.slabHi);
        box(ctx, x + 7, y, 2, 27, blink ? th.doorAccent : th.slabHi);
        box(ctx, x - 3, y + 6, 6, 17, "#4a3a2a");
        if (th.carStyle === "steel") {
          box(ctx, x - 3, y + 10, 6, 2, th.doorAccent);
          box(ctx, x - 3, y + 15, 6, 2, th.doorAccent);
          box(ctx, x - 1, y + 19, 2, 2, "#ffe27a");
        } else if (th.carStyle === "glass") {
          box(ctx, x - 3, y + 8, 6, 12, "#241a3a");
          box(ctx, x - 1, y + 12, 2, 4, "#ffe27a");
        } else {
          box(ctx, x - 1, y + 12, 2, 2, "#ffe27a");
        }
        if (d.vault) {
          // Vault wheel emblem and gold frame.
          box(ctx, x - 11, y - 2, 22, 1, "#ffe27a");
          box(ctx, x - 11, y + 27, 22, 1, "#ffe27a");
          const wx = x;
          const wy = y + 5;
          box(ctx, wx - 4, wy, 8, 1, "#ffe27a");
          box(ctx, wx - 4, wy + 5, 8, 1, "#ffe27a");
          box(ctx, wx - 5, wy + 1, 1, 4, "#ffe27a");
          box(ctx, wx + 4, wy + 1, 1, 4, "#ffe27a");
          box(ctx, wx - 1, wy + 1, 2, 4, "#ffe27a");
        }
        const bob = Math.round(Math.sin(s.anim * 4 + x) * 1.5);
        drawPackageIcon(ctx, x - 5, y - 14 + bob, d.vault ? "#ffe27a" : th.doorAccent);
        if (d.vault) {
          box(ctx, x - 6, y - 16 + bob, 12, 1, "#ffe27a");
        }
        if (d.sealMax > 1) {
          const pips = Math.min(9, d.sealMax);
          for (let pi = 0; pi < pips; pi++) {
            box(ctx, x - pips * 2 + pi * 4, gy - 3, 3, 2, pi < d.seal ? "#7fe9ff" : "#33404f");
          }
        }
      }
    }
    void cfg;
  }

  function drawHud(ctx, cfg, th) {
    const q = cfg.doors.length;
    box(ctx, 0, 0, W, HUD_H, th.hudBg);
    box(ctx, 0, HUD_H - 1, W, 1, th.hudLine);
    box(ctx, 0, 0, W, 1, th.accent);

    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = th.hudText;
    ctx.font = "bold 8px monospace";
    ctx.fillText("PKG", 4, 7);
    for (let i = 0; i < q; i++) {
      const done = i < s.delivered;
      drawPackageIcon(ctx, 28 + i * 11, 6, done ? "#69f0ae" : "#5a4a32");
      if (done) {
        box(ctx, 31 + i * 11, 9, 2, 2, "#0b2a22");
        box(ctx, 33 + i * 11, 11, 2, 2, "#0b2a22");
      }
    }

    const sec = Math.max(0, Math.ceil(s.time));
    const urgent = sec <= 10 && s.phase === "play";
    const blink = urgent && Math.floor(s.anim * 6) % 2 === 0;
    ctx.fillStyle = urgent ? (blink ? "#ff5a4d" : "#ffb0a0") : th.hudText;
    ctx.fillText("TIME", 78, 7);
    ctx.fillStyle = urgent ? "#ffcf5a" : "#ffe27a";
    ctx.fillText(String(sec).padStart(2, "0"), 108, 7);
    box(ctx, 73, 9, 3, 5, th.hudSub);

    for (let i = 0; i < BASE_LIVES; i++) {
      const lx = 140 + i * 11;
      ctx.fillStyle = i < s.lives ? "#ffcf5a" : "#34404f";
      ctx.fillRect(lx, 8, 8, 4);
      ctx.fillRect(lx + 1, 6, 6, 2);
    }

    ctx.fillStyle = th.accent;
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`${tierLabelForCycle(s.cycle)} C${s.cycle}`, 174, 8);

    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(5, "0"), W - 4, 6);

    // Active bonus strip under the HUD.
    const fx = [];
    if (s.effects.cloak > 0) fx.push({ text: `CLOAK ${Math.ceil(s.effects.cloak)}`, color: PICKUP_TYPES.cloak.color });
    if (s.effects.speed > 0) fx.push({ text: `SPD ${Math.ceil(s.effects.speed)}`, color: PICKUP_TYPES.speed.color });
    if (s.effects.double > 0) fx.push({ text: `X2 ${Math.ceil(s.effects.double)}`, color: PICKUP_TYPES.double.color });
    if (s.effects.shield) fx.push({ text: "SHIELD", color: PICKUP_TYPES.shield.color });
    if (fx.length > 0) {
      let total = 0;
      for (const f of fx) total += f.text.length * 4.3 + 6;
      box(ctx, 6, HUD_H + 2, total + 6, 11, "#050a14");
      box(ctx, 6, HUD_H + 2, total + 6, 1, th.hudLine);
      let cx = 10;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "bold 7px monospace";
      for (const f of fx) {
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, cx, HUD_H + 5);
        cx += f.text.length * 4.3 + 6;
      }
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  function drawHint(ctx, cfg, th) {
    let hint = "D-PAD MOVE / RIDE LIFTS   A DELIVER";
    if (cfg.world === 2 && cfg.stage === 1) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: COURIER DASH";
    } else if (cfg.world === 2 && cfg.stage === 2) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: DASH   BEWARE MERCER";
    } else if (cfg.world === 2 && cfg.stage === 3) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: DASH   DODGE THE WARDEN";
    } else if (cfg.world === 3 && cfg.stage === 1) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: DASH, TAP B AGAIN TO CHAIN";
    } else if (cfg.world === 3 && cfg.stage === 2) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: CHAIN DASH   BEWARE WREN";
    } else if (cfg.world === 3 && cfg.stage === 3) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: CHAIN DASH   DODGE OSRIC";
    } else if (cfg.world === 4 && cfg.stage === 1) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: CHAIN DASH   SURVIVE THE GAUNTLET";
    } else if (cfg.world === 4 && cfg.stage === 2) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: CHAIN DASH   MERCER REMATCH";
    } else if (cfg.world === 4 && cfg.stage === 3) {
      hint = "D-PAD MOVE / RIDE   A DELIVER   B: CHAIN DASH   BEAT THE REGENT";
    } else if (cfg.theme.carStyle === "steel") {
      hint = "D-PAD MOVE / RIDE   A DELIVER   AVOID DOGS, CAMERAS & LASERS";
    } else if (cfg.theme.carStyle === "glass") {
      hint = "D-PAD MOVE / RIDE   A DELIVER   DODGE VOSS & THE LASER GRID";
    }
    ctx.fillStyle = th.hint;
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(hint, W / 2, 230);
    ctx.textAlign = "left";
  }

  function drawParticlesAndPopups(ctx) {
    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0.2, pt.life / pt.maxLife);
      box(ctx, pt.x, pt.y, pt.size, pt.size, pt.color);
    }
    ctx.globalAlpha = 1;
    for (const p of s.popups) {
      ctx.globalAlpha = Math.max(0.15, Math.min(1, p.life / 0.4));
      ctx.fillStyle = "#050810";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(p.text, p.x + 1, p.y + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  function renderScene(ctx) {
    const cfg = s.levelCfg;
    const th = cfg.theme;
    box(ctx, 0, 0, W, H, th.bgOuter);
    drawRooms(ctx, cfg, th);
    drawExterior(ctx, cfg, th);
    drawDoors(ctx, cfg, th);
    drawShafts(ctx, cfg, th);
    drawSlabs(ctx, cfg, th);
    drawCars(ctx, cfg, th);
    drawGridRails(ctx, cfg, th);
    for (const l of s.lasers) drawLaser(ctx, l, th);
    for (const b of s.gridBars) drawGridBars(ctx, b, th);
    for (const cam of s.cameras) drawCamera(ctx, cam, th);
    for (const g of s.guards) {
      drawShadowBlob(ctx, Math.round(g.x), floorY(g.floor));
      drawGuard(ctx, g, th);
    }
    for (const d of s.dogs) drawDog(ctx, d, th);
    drawBoss(ctx, cfg, th);
    drawPickups(ctx, cfg, th);
    drawPlayer(ctx, cfg, th);
    drawBolts(ctx);
    drawParticlesAndPopups(ctx);
    drawHud(ctx, cfg, th);
    drawHint(ctx, cfg, th);
  }

  // ---------- Banners and overlays ----------

  function drawIntroBanner(ctx) {
    const cfg = s.levelCfg;
    const th = cfg.theme;
    const a = Math.min(1, s.introTimer * 2.2);
    ctx.globalAlpha = Math.max(0.25, a);
    box(ctx, 24, 26, 272, 52, "#050a14");
    box(ctx, 24, 26, 272, 1, th.accent);
    box(ctx, 24, 77, 272, 1, th.accent);
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = th.accent;
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      `WORLD ${cfg.world}-${cfg.stage}  ·  ${quota()} PARCELS${s.cycle > 1 ? `  ·  ${tierLabelForCycle(s.cycle)} · CYCLE ${s.cycle}` : ""}`,
      W / 2,
      31,
    );
    ctx.fillStyle = th.accent2;
    ctx.font = "bold 13px monospace";
    ctx.fillText(cfg.stageName, W / 2, 42);
    ctx.fillStyle = th.hudSub;
    ctx.font = "bold 7px monospace";
    ctx.fillText(`${cfg.worldName}  ·  ${cfg.sub.toUpperCase()}`, W / 2, 62);
    ctx.textAlign = "left";
  }

  function drawClearCard(ctx) {
    const d = s.clearData;
    const th = s.levelCfg.theme;
    if (!d) return;
    ctx.globalAlpha = 0.42;
    box(ctx, 0, 0, W, H, "#020610");
    ctx.globalAlpha = 1;
    const accent = d.kind === "victory" ? "#ffcf5a" : d.kind === "world" ? "#ff6ad5" : "#69f0ae";
    box(ctx, 20, 30, 280, 180, "#050a14");
    box(ctx, 20, 30, 280, 2, accent);
    box(ctx, 20, 208, 280, 2, th.accent);

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = accent;
    ctx.font = "bold 14px monospace";
    ctx.fillText(d.title, W / 2, 39);
    ctx.fillStyle = th.hudText;
    ctx.font = "bold 8px monospace";
    ctx.fillText(d.subtitle, W / 2, 57);

    const lines = wrapTextLines(d.story, 60, 5);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "7px monospace";
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], W / 2, 70 + i * 9);
    }

    box(ctx, 32, 116, 256, 1, "#2a3a55");
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 8px monospace";
    for (let i = 0; i < d.stats.length; i++) {
      ctx.fillText(d.stats[i], W / 2, 123 + i * 11);
    }
    if (d.cycleLine) {
      ctx.fillStyle = s.cycle > 1 || d.kind === "victory" ? "#ff6ad5" : th.accent;
      ctx.font = "bold 8px monospace";
      ctx.fillText(d.cycleLine, W / 2, 147);
    }

    const skipAfter = d.kind === "victory" ? VICTORY_SKIP_DELAY : CLEAR_SKIP_DELAY;
    if (s.clearAge >= skipAfter) {
      const blink = Math.floor(s.anim * 5) % 2 === 0;
      ctx.fillStyle = blink ? accent : th.hudSub;
      ctx.font = "bold 7px monospace";
      ctx.fillText(d.footer, W / 2, 167);
    }
    ctx.fillStyle = th.hudSub;
    ctx.font = "bold 7px monospace";
    ctx.fillText(`SCORE ${Math.floor(s.score)}  ·  LIVES ${s.lives}  ·  TIME ${Math.max(0, Math.ceil(s.time))}s`, W / 2, 188);
    ctx.textAlign = "left";
  }

  function drawHitCard(ctx) {
    const hb = s.hitBeat;
    if (!hb) return;
    const defeat = hb.kind === "defeat";
    if (s.hitFlash > 0) {
      ctx.globalAlpha = 0.45 * (s.hitFlash / HIT_FLASH_TIME);
      box(ctx, 0, 0, W, H, "#fff0d0");
      ctx.globalAlpha = 1;
    }
    if (defeat) {
      const progress = 1 - hb.timer / hb.max;
      ctx.globalAlpha = 0.18 + progress * 0.28;
      box(ctx, 0, 0, W, H, "#12040a");
      ctx.globalAlpha = 1;
    }
    const accent = defeat ? "#ff5a4d" : "#ffb347";
    const w = 248;
    const x = (W - w) / 2;
    const y = 64;
    box(ctx, x, y, w, 74, "#050a14");
    box(ctx, x, y, w, 2, accent);
    box(ctx, x, y + 72, w, 2, defeat ? "#5a2630" : "#7a4a20");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = accent;
    ctx.font = "bold 14px monospace";
    ctx.fillText(defeat ? "COURIER DOWN" : "HIT!", W / 2, y + 8);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 9px monospace";
    ctx.fillText(hb.cause || "SECURITY", W / 2, y + 27);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    if (defeat) {
      ctx.fillText("NO LIVES LEFT · MIDNIGHT LOCKOUT", W / 2, y + 42);
      const lines = wrapTextLines(hb.message || OVER_MESSAGE, 46, 2);
      ctx.fillStyle = "#9fb0c8";
      ctx.font = "7px monospace";
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], W / 2, y + 54 + i * 8);
      }
    } else {
      const left = `${hb.livesAfter} ${hb.livesAfter === 1 ? "LIFE" : "LIVES"} LEFT`;
      ctx.fillText(`${left} · RESPAWNING AT LOBBY`, W / 2, y + 42);
      ctx.fillStyle = "#9fb0c8";
      ctx.font = "7px monospace";
      ctx.fillText("THE PARCELS ARE STILL SEALED · HOLD ON", W / 2, y + 55);
    }
    ctx.textAlign = "left";
  }

  function drawFlash(ctx) {
    if (s.flash <= 0) return;
    const text = s.flashText;
    const w = Math.max(120, Math.min(268, text.length * 6 + 18));
    const x = Math.round((W - w) / 2);
    const y = 24;
    ctx.globalAlpha = Math.min(1, s.flash * 2);
    box(ctx, x, y, w, 15, "#050a14");
    box(ctx, x, y, w, 1, s.flashColor);
    box(ctx, x, y + 14, w, 1, s.flashColor);
    ctx.fillStyle = s.flashColor;
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(text, W / 2, y + 3);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }

  function renderOverOverlay(ctx) {
    const cfg = s.levelCfg;
    ctx.globalAlpha = 0.68;
    box(ctx, 0, 0, W, H, "#040712");
    ctx.globalAlpha = 1;
    box(ctx, 34, 76, 252, 92, "#0a1226");
    box(ctx, 34, 76, 252, 2, "#ff5a4d");
    box(ctx, 34, 166, 252, 2, "#5a2630");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ff7a6a";
    ctx.font = "bold 15px monospace";
    ctx.fillText("MIDNIGHT LOCKOUT", W / 2, 84);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 8px monospace";
    const lines = wrapTextLines(s.message || OVER_MESSAGE, 46, 2);
    for (let i = 0; i < lines.length; i++) {
      ctx.fillText(lines[i], W / 2, 106 + i * 10);
    }
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      `SCORE ${Math.floor(s.score)}   STAGE ${cfg.world}-${cfg.stage}/${TOTAL_LEVELS}${s.cycle > 1 ? `   CYCLE ${s.cycle}` : ""}`,
      W / 2,
      132,
    );
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "bold 7px monospace";
    ctx.fillText("MARA NEEDS ONE MORE TRY", W / 2, 150);
    ctx.textAlign = "left";
  }

  function renderEnding(ctx) {
    renderScene(ctx);
    ctx.globalAlpha = 0.78;
    box(ctx, 0, 0, W, H, "#040712");
    ctx.globalAlpha = 1;
    box(ctx, 14, 18, 292, 204, "#0a1226");
    box(ctx, 14, 18, 292, 2, "#ffe27a");
    box(ctx, 14, 220, 292, 2, "#ff6ad5");
    box(ctx, 18, 22, 284, 1, "#2fa4a8");

    // Tiny clock emblem.
    ctx.globalAlpha = 1;
    pixelCircle(ctx, 38, 40, 9, "#ffe27a");
    pixelCircle(ctx, 38, 40, 7, "#0a1226");
    box(ctx, 37, 34, 2, 6, "#ffe27a");
    box(ctx, 38, 39, 4, 2, "#ffe27a");

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 14px monospace";
    ctx.fillText("MIDNIGHT CROWN SEALED", 54, 29);
    ctx.fillStyle = "#69f0ae";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`FOUR WORLDS CLEAR  ·  CYCLE ${s.cycle} COMPLETE`, 54, 47);

    // Epilogue lines.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "8px monospace";
    for (let i = 0; i < FINAL_EPILOGUE.length; i++) {
      ctx.fillText(FINAL_EPILOGUE[i], 28, 68 + i * 10);
    }

    box(ctx, 26, 118, 268, 1, "#3a4a5e");
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "bold 7px monospace";
    ctx.fillText("ROUTE: 1-1..1-3 · 2-1..2-3 · 3-1..3-3 · 4-1..4-3", 28, 123);

    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 10px monospace";
    ctx.fillText(`FINAL SCORE ${Math.floor(s.score)}`, 28, 137);
    ctx.fillStyle = "#69f0ae";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`CROWN KEY +${s.finalBonus}  ·  LIVES ${s.lives}`, 28, 153);

    ctx.fillStyle = "#ff6ad5";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`CYCLE ${s.cycle} CLEAR  ·  NEXT CYCLE ${nextCycle(s.cycle)} READY`, 28, 171);

    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 8px monospace";
    ctx.fillText("THE CITY SLEEPS. THE COURIER IS GONE.", 28, 189);
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "bold 7px monospace";
    ctx.fillText("MIDNIGHT COURIER  ·  TOWER, SPINE, HARBOR & SPIRE", 28, 205);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  // ---------- Title screen ----------

  function renderTitle(ctx) {
    const anim = s.anim;
    const th = THEME_LOBBY;
    // Night sky bands.
    const bands = th.titleSky;
    const bandH = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) {
      box(ctx, 0, i * bandH, W, bandH, bands[i]);
    }

    // Twinkling stars.
    for (const st of TITLE_STARS) {
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(anim * 2.2 + st.phase));
      ctx.globalAlpha = tw;
      box(ctx, st.x, st.y, st.big ? 2 : 1, st.big ? 2 : 1, st.gold ? "#ffe27a" : "#d9ecff");
    }
    ctx.globalAlpha = 1;

    // Slanted rain.
    ctx.globalAlpha = 0.2;
    for (let i = 0; i < 26; i++) {
      const y = (anim * 105 + i * 41) % 250 - 10;
      const x = (i * 59 + 11 + y * 0.18) % 330 - 8;
      box(ctx, x, y, 1, 5, "#a8d8ff");
    }
    ctx.globalAlpha = 1;

    // Clock-moon on the right.
    const clx = 270;
    const cly = 92;
    pixelCircle(ctx, clx, cly, 19, "#0a1024");
    pixelCircle(ctx, clx, cly, 17, "#ffcf5a");
    pixelCircle(ctx, clx, cly, 14, "#fff2c4");
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      box(ctx, clx + Math.cos(a) * 11 - 1, cly + Math.sin(a) * 11 - 1, 2, 2, "#7a5a2a");
    }
    // Hands near midnight with a ticking second hand.
    box(ctx, clx - 3, cly - 9, 2, 8, "#3a2a1a");
    box(ctx, clx - 1, cly - 11, 5, 2, "#3a2a1a");
    const secA = anim * 1.4 - Math.PI / 2;
    for (let k = 2; k <= 11; k += 1) {
      box(ctx, clx + Math.cos(secA) * k, cly + Math.sin(secA) * k, 2, 2, "#b23a5c");
    }
    box(ctx, clx - 2, cly - 2, 4, 4, "#3a2a1a");

    // Distant skyline.
    for (let i = 0; i < 8; i++) {
      const bw = 22 + ((i * 7) % 18);
      const bh = 26 + ((i * 13) % 34);
      const bx = 4 + i * 41;
      box(ctx, bx, 178 - bh, bw, bh, i % 2 === 0 ? "#0c1730" : "#0a1328");
      for (let wy = 178 - bh + 5; wy < 174; wy += 9) {
        for (let wx = bx + 4; wx < bx + bw - 3; wx += 8) {
          const lit = (wx * 3 + wy * 7 + i) % 5 === 0;
          if (lit) box(ctx, wx, wy, 2, 3, i % 3 === 0 ? "#ffcf5a" : "#69f0ae");
        }
      }
    }

    // Tower Nocturne silhouette (center).
    const tx = 122;
    box(ctx, tx, 116, 76, 62, "#0b1730");
    box(ctx, 132, 92, 56, 24, "#0c1a36");
    box(ctx, 144, 70, 32, 22, "#0d1d3c");
    box(ctx, 158, 56, 4, 14, "#0d1d3c");
    box(ctx, 150, 66, 20, 4, "#0d1d3c");
    box(ctx, tx, 116, 76, 2, "#2fa4a8");
    box(ctx, 132, 92, 56, 2, "#2fa4a8");
    box(ctx, 144, 70, 32, 2, "#2fa4a8");
    // Roof beacon.
    const beacon = Math.floor(anim * 2.4) % 2 === 0;
    box(ctx, 158, 52, 4, 4, beacon ? "#ff5a4d" : "#7a2a30");
    if (beacon) {
      ctx.globalAlpha = 0.25;
      box(ctx, 154, 48, 12, 12, "#ff5a4d");
      ctx.globalAlpha = 1;
    }

    // Tower windows.
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (c === 2) continue;
        const wx = tx + 8 + c * 13;
        const wy = 122 + r * 10;
        const flick = (c * 5 + r * 3) % 4 !== 0 && Math.floor(anim * 1.5 + c + r * 2) % 9 !== 0;
        box(ctx, wx, wy, 6, 5, flick ? ((c + r) % 3 === 0 ? "#ffcf5a" : "#2fa4a8") : "#0a1428");
      }
    }
    for (let c = 0; c < 4; c++) {
      const wx = 138 + c * 11;
      box(ctx, wx, 98, 5, 5, (c + Math.floor(anim * 1.2)) % 3 === 0 ? "#ffcf5a" : "#142c4a");
    }
    for (let c = 0; c < 3; c++) {
      const wx = 148 + c * 8;
      box(ctx, wx, 76, 4, 4, c === 1 ? "#ffe27a" : "#142c4a");
    }

    // Animated tower lifts inside the silhouette.
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? 136 : 176;
      box(ctx, sx, 100, 8, 78, "#060d1a");
      box(ctx, sx, 100, 1, 78, "#1e3352");
      box(ctx, sx + 7, 100, 1, 78, "#1e3352");
      const phase = anim * (0.8 + i * 0.15) + i * 2.1;
      const cy = 112 + Math.round((0.5 + 0.5 * Math.sin(phase)) * 50);
      box(ctx, sx + 1, cy, 6, 8, i === 0 ? "#ffcf5a" : "#7fe9ff");
      box(ctx, sx + 2, cy + 2, 4, 3, "#0b1730");
      ctx.globalAlpha = 0.3;
      box(ctx, sx, cy - 3, 8, 14, i === 0 ? "#ffcf5a" : "#7fe9ff");
      ctx.globalAlpha = 1;
    }

    // Rooftop ledge with Mara and her parcel.
    box(ctx, 0, 178, W, 4, "#060a16");
    box(ctx, 0, 178, W, 1, "#2a3a55");
    drawCourier(ctx, 60, 178, 1, false);
    const glow = 0.35 + 0.25 * Math.sin(anim * 5);
    ctx.globalAlpha = glow;
    box(ctx, 74, 154, 18, 18, "#ffe27a");
    ctx.globalAlpha = 1;
    drawPackageIcon(ctx, 78, 158, "#ffcf5a");

    // Logo panel.
    box(ctx, 16, 8, 288, 46, "#070d1e");
    box(ctx, 16, 8, 288, 1, "#ffcf5a");
    box(ctx, 16, 53, 288, 1, "#2fa4a8");
    box(ctx, 16, 8, 1, 46, "#3a4a5e");
    box(ctx, 303, 8, 1, 46, "#3a4a5e");
    drawPackageIcon(ctx, 28, 24, "#ffcf5a");
    drawPackageIcon(ctx, 282, 24, "#2fa4a8");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = "bold 21px monospace";
    ctx.fillStyle = "#0a1428";
    ctx.fillText("MIDNIGHT COURIER", W / 2 + 2, 17);
    ctx.fillStyle = "#1f7a80";
    ctx.fillText("MIDNIGHT COURIER", W / 2 + 1, 16);
    ctx.fillStyle = "#fff0b8";
    ctx.fillText("MIDNIGHT COURIER", W / 2, 15);
    ctx.fillStyle = "#2fa4a8";
    ctx.font = "bold 8px monospace";
    ctx.fillText("T O W E R   N O C T U R N E", W / 2, 39);

    // Tagline.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.fillText("TWELVE SEALED PARCELS. FOUR DISTRICTS. ONE MIDNIGHT.", W / 2, 60);

    const p = s.progress;
    const tierCycle = titleCycleNow();
    const tierLabel = tierLabelForCycle(tierCycle);
    box(ctx, 10, 64, 300, 74, "#070d1e");
    box(ctx, 10, 64, 300, 1, "#3a4a5e");
    box(ctx, 10, 137, 300, 1, "#3a4a5e");
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 7px monospace";
    ctx.fillText(`TIER: ${tierLabel}  ·  CYCLE ${tierCycle}`, W / 2, 67);

    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, p);
      const cleared = key === "ascend" ? p.highestAscend > 0 : p.cleared.includes(key);
      const selected = key === s.selectedTier;
      const cx = 12 + i * 75;
      box(ctx, cx, 77, 71, 56, selected ? "#14263a" : "#0b1424");
      box(ctx, cx, 77, 71, selected ? 2 : 1, selected ? "#ffcf5a" : "#2a3a55");
      if (selected) box(ctx, cx + 8, 128, 55, 2, "#ffcf5a");

      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = unlocked ? (selected ? "#fff0b8" : "#cfe0ef") : "#5f6b7c";
      ctx.font = "bold 8px monospace";
      ctx.fillText(tier.name, cx + 35.5, 83);

      let status = "LOCKED";
      let statusColor = "#ff7a6a";
      if (!unlocked) {
        status = "LOCKED";
        statusColor = "#ff7a6a";
      } else if (key === "ascend") {
        status = cleared ? "CLEARED" : "UNLOCKED";
        statusColor = cleared ? "#ffcf5a" : "#69f0ae";
      } else if (cleared) {
        status = "★ CLEARED";
        statusColor = "#ffcf5a";
      } else {
        status = "☆ OPEN";
        statusColor = "#69f0ae";
      }
      ctx.fillStyle = statusColor;
      ctx.font = "bold 6px monospace";
      ctx.fillText(status, cx + 35.5, 96);

      let detail = `CYCLE ${standardTierCycle(key)}`;
      if (key === "ascend") {
        if (cleared) detail = `BEST ∞ ${p.highestAscend}`;
        else if (unlocked) detail = `CYCLE ${ascendStartCycle(p)}`;
        else detail = "CYCLE 4+";
      }
      ctx.fillStyle = unlocked ? "#8fa3b8" : "#6b5560";
      ctx.font = "bold 6px monospace";
      ctx.fillText(detail, cx + 35.5, 110);
    }

    if (s.titleCheckpoint) {
      const cp = s.titleCheckpoint;
      const cpCfg = LEVELS[Math.max(0, Math.min(TOTAL_LEVELS - 1, cp.level - 1))];
      const contSel = continueFeasibleNow();
      const newCycle = tierCycleFor(s.selectedTier);
      box(ctx, 12, 182, 296, 25, "#070d1e");
      box(ctx, 12, 182, 296, 1, "#2a3a55");
      box(ctx, 12, 206, 296, 1, "#2a3a55");
      box(ctx, 16, 186, 140, 17, contSel ? "#1f4f55" : "#101a2c");
      box(ctx, 16, 186, 140, 1, contSel ? "#69f0ae" : "#2a3a55");
      box(ctx, 164, 186, 140, 17, !contSel ? "#4a3a1c" : "#101a2c");
      box(ctx, 164, 186, 140, 1, !contSel ? "#ffe27a" : "#2a3a55");
      ctx.textAlign = "center";
      ctx.font = "bold 7px monospace";
      ctx.fillStyle = contSel ? "#e8fff6" : "#8fa3b8";
      ctx.fillText(
        `CONTINUE ${cpCfg.world}-${cpCfg.stage}${cp.cycle > 1 ? ` · CYCLE ${cp.cycle}` : ""}`,
        86,
        191,
      );
      ctx.fillStyle = !contSel ? "#fff3c4" : "#8fa3b8";
      ctx.fillText(`NEW RUN · CYCLE ${newCycle}`, 234, 191);
    } else {
      // Story + controls panel.
      box(ctx, 12, 182, 296, 25, "#070d1e");
      box(ctx, 12, 182, 296, 1, "#2a3a55");
      box(ctx, 12, 206, 296, 1, "#2a3a55");
      ctx.fillStyle = "#cfe0ef";
      ctx.font = "bold 8px monospace";
      ctx.fillText("Mara carries sealed parcels through tower, spine,", W / 2, 185);
      ctx.fillText("harbor, and spire before the final midnight chime.", W / 2, 195);
    }

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffcf5a";
    ctx.font = "bold 7px monospace";
    if (s.titleCheckpoint) {
      ctx.fillText("L/R: TIER   U/D: CONTINUE / NEW RUN   A / START: GO", W / 2, 210);
    } else {
      ctx.fillText("L/R: TIER   A: DELIVER   B: DASH   A / START: GO", W / 2, 210);
    }

    // Press prompt.
    const press = Math.floor(anim * 2.2) % 2 === 0;
    ctx.fillStyle = press ? "#ffe27a" : "#9a7f4a";
    ctx.font = "bold 12px monospace";
    ctx.fillText("PRESS A / START", W / 2, 221);

    ctx.fillStyle = "#4f6382";
    ctx.font = "bold 6px monospace";
    ctx.fillText("ORIGINAL CARTRIDGE  ·  TOWER, SPINE, HARBOR & SPIRE", W / 2, 235);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  // ---------- Public render / state ----------

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    if (s.mode === "title") {
      renderTitle(ctx);
    } else if (s.mode === "won") {
      renderEnding(ctx);
    } else if (s.mode === "over") {
      renderScene(ctx);
      renderOverOverlay(ctx);
    } else {
      // Deterministic render-only shake while recovering from an impact.
      if (s.hitShake > 0 && typeof ctx.save === "function") {
        const amp = Math.max(0, Math.min(1, s.hitShake / HIT_SHAKE_TIME));
        ctx.save();
        ctx.translate(
          Math.round(Math.sin(s.anim * 95) * 3 * amp),
          Math.round(Math.cos(s.anim * 83) * 2 * amp),
        );
        renderScene(ctx);
        ctx.restore();
      } else {
        renderScene(ctx);
      }
      if (s.phase === "clear" && s.clearData) {
        drawClearCard(ctx);
      } else if (s.phase === "hit" && s.hitBeat) {
        drawHitCard(ctx);
      } else {
        if (s.introTimer > 0) drawIntroBanner(ctx);
        if (s.flash > 0) drawFlash(ctx);
      }
    }

    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function shownCycle() {
    if (s.mode === "title") return titleCycleNow();
    return s.cycle;
  }

  function getState() {
    let displayLevel = s.level;
    if (s.mode === "title") {
      displayLevel = continueFeasibleNow() ? s.titleCheckpoint.level : 1;
    }
    displayLevel = Math.max(1, Math.min(TOTAL_LEVELS, displayLevel));
    const cfg = LEVELS[displayLevel - 1] || LEVELS[0];
    const cycleShown = shownCycle();
    const tierKey = tierKeyForCycle(cycleShown);
    let label = "";
    if (s.mode === "title") {
      label = continueFeasibleNow()
        ? `CONTINUE ${cfg.world}-${cfg.stage}${cycleShown > 1 ? ` · CYCLE ${cycleShown}` : ""}`
        : `TOWER NOCTURNE · ${tierLabelForCycle(cycleShown)}`;
    } else if (s.mode === "won") {
      label = `CYCLE ${s.cycle} COMPLETE`;
    } else if (s.mode === "over") {
      label = "LOCKOUT";
    } else if (s.phase === "clear") {
      label =
        s.clearKind === "victory"
          ? "CAMPAIGN COMPLETE"
          : s.clearKind === "world"
            ? `WORLD ${cfg.world} CLEAR`
            : `STAGE ${cfg.world}-${cfg.stage} CLEAR`;
    } else if (s.phase === "hit") {
      label = s.hitBeat && s.hitBeat.kind === "defeat" ? "COURIER DOWN" : "HIT!";
    } else {
      const fx = [];
      if (s.effects.cloak > 0) fx.push("CLOAK");
      if (s.effects.speed > 0) fx.push("SPD");
      if (s.effects.double > 0) fx.push("X2");
      if (s.effects.shield) fx.push("SHIELD");
      label = `PKG ${s.delivered}/${quota()} · ${cfg.stageName}${fx.length ? ` · ${fx.join(" ")}` : ""}`;
    }
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: displayLevel,
      levels: TOTAL_LEVELS,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      cycle: cycleShown,
      tier: tierKey,
      tierKey,
      lives: s.lives,
      time: Math.max(0, Math.ceil(s.time)),
      label,
      message: s.message || "",
    };
  }

  function getCheckpoint() {
    if (s.mode === "title") {
      return s.titleCheckpoint ? { ...s.titleCheckpoint } : null;
    }
    if (s.mode === "won" && s.nextCheckpoint) {
      return { ...s.nextCheckpoint };
    }
    if (!s.stageCheckpoint) return null;
    return { ...s.stageCheckpoint };
  }

  function getDebugState() {
    return {
      cycle: s.cycle,
      tuning: {
        enemyHpMul: s.tuning.enemyHpMul,
        pressureMul: s.tuning.pressureMul,
        bonusMul: s.tuning.bonusMul,
        scoreMul: s.tuning.scoreMul,
      },
      stageSeed: stageSeed(s.seed, s.level, s.cycle),
      phase: s.phase,
      level: s.level,
      doorSeals: s.doors.map((d) => ({
        floor: d.floor,
        x: d.x,
        seal: d.seal,
        sealMax: d.sealMax,
        delivered: d.delivered,
      })),
      player: {
        x: s.player.x,
        floor: s.player.floor,
        mode: s.player.mode,
        shaft: s.player.shaft,
        dashCd: s.player.dashCd,
        dashTime: s.player.dashTime,
        invuln: s.player.invuln,
        chainWindow: s.player.chainWindow,
        chainUsed: s.player.chainUsed,
      },
      cars: s.cars.map((c) => ({
        shaft: c.shaft,
        x: c.x,
        w: c.w,
        floor: c.floor,
        targetFloor: c.targetFloor,
        moving: c.moving,
        y: c.y,
      })),
      shafts: s.levelCfg.shafts.map((sh) => ({ x: sh.x, w: sh.w })),
      guards: s.guards.map((g) => ({ speed: g.speed, x: g.x, floor: g.floor, lo: g.lo, hi: g.hi })),
      dogs: s.dogs.map((d) => ({ speed: d.speed, x: d.x, floor: d.floor, lo: d.lo, hi: d.hi })),
      cameras: s.cameras.map((c) => ({ speed: c.speed, charge: c.charge, floor: c.floor, x: c.x, beamX: c.beamX })),
      lasers: s.lasers.map((l) => ({ speed: l.speed, cycle: l.cycle, floor: l.floor, x: l.x, on: l.on })),
      gridBars: s.gridBars.map((b) => ({ speed: b.speed, x: b.x, floor: b.floor ?? s.levelCfg.floors - 1 })),
      boss: s.boss
        ? {
            name: s.boss.name,
            state: s.boss.state,
            floor: s.boss.floor,
            x: s.boss.x,
            speed: s.boss.speed,
            effectiveSpeed:
              (s.boss.enraged
                ? s.boss.speed * 1.3
                : s.boss.speed *
                  ((s.boss.maxPhases || 1) > 1 &&
                  (s.boss.phase || 1) === 2
                    ? 1.15
                    : 1)) * s.tuning.pressureMul,
            chargeSpeed: s.boss.chargeSpeed,
            boltCd: s.boss.boltCd,
            enraged: s.boss.enraged,
            phase: s.boss.phase || 1,
            maxPhases: s.boss.maxPhases || 1,
            stunResist:
              (1 + 0.12 * (s.tuning.enemyHpMul - 1)) *
              ((s.boss.maxPhases || 1) > 1
                ? 1 + 0.18 * ((s.boss.phase || 1) - 1)
                : 1),
          }
        : null,
      hitBeat: s.hitBeat
        ? { kind: s.hitBeat.kind, cause: s.hitBeat.cause, timer: s.hitBeat.timer, age: s.hitBeat.age }
        : null,
      clear: s.clearData
        ? { kind: s.clearKind, timer: s.clearTimer, age: s.clearAge, title: s.clearData.title }
        : null,
    };
  }

  reset(seed, { checkpoint, progress });
  return { reset, update, render, getState, getCheckpoint, startRun, getDebugState };
}
