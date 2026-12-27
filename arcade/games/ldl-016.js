// LDL-016 Frontier Patrol — Wave 3 full campaign (4 worlds x 3 stages = 12)
// Ranger Vega answers distress beacons across four frontiers:
//   World 1 CINDER FRONTIER: Dust Basin (1-1), Canyon Relay (1-2), Night Ridge (1-3)
//   World 2 AURORA RIFT: Glacier Gate (2-1), Whiteout Pass (2-2), Rime Citadel (2-3)
//   World 3 VOLTAIC REACH: Thunder Mesa (3-1), Arc Ravine (3-2), Tempest Spire (3-3)
//   World 4 OBSIDIAN CITADEL: Iron Gate (4-1), Echo Hangar (4-2), Hollow Throne (4-3)
// Controls: D-pad fly/aim, A fire, B flip, X boost (World 2+ mastery verb),
//           Y Nova Pulse (World 3+ mastery verb, optional safe tutorial in 3-1).
// Wave 3.1: Cycles 1-99 via progression.js; Wave 3.2 transition/story beats.
// Pure module: no browser globals, timers, storage, or unseeded randomness;
// START/Home owned by shell.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { drawPixelArt } from "../engine/draw.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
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

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const WORLD_W = 640;
const MAX_FUEL = 100;
const TOTAL_LEVELS = 12;
const START_LIVES = 3;
const PAD_X = 60;
const CEILING = 30;
const SHIP_RADIUS = 7;
const BOSS_HULL_SCORE = 1500;
const BOSS_CORE_SCORE = 300;
const RIVAL_SCORE = 900;
const RIVAL_HIT_SCORE = 15;

const INTRO_TIME = 2.0;
const HIT_BEAT_TIME = 0.95;
const DYING_BEAT_TIME = 1.75;
const STAGE_CLEAR_TIME = 2.7;
const WORLD_CLEAR_TIME = 3.1;
const CAMPAIGN_CLEAR_TIME = 3.5;
const STAGE_SKIP_DELAY = 0.4;
const CAMPAIGN_SKIP_DELAY = 0.8;
const BOOST_TIME = 0.4;
const BOOST_COOLDOWN = 2.6;
const BOOST_SPEED = 268;
const PULSE_TIME = 0.45;
const PULSE_COOLDOWN = 5.5;
const PULSE_RADIUS = 86;

const WORLD_NAMES = {
  1: "CINDER FRONTIER",
  2: "AURORA RIFT",
  3: "VOLTAIC REACH",
  4: "OBSIDIAN CITADEL",
};

const EFFECT_DURATIONS = {
  rapid: 13,
  shield: 20,
  double: 14,
};

const CAUSE_TEXT = {
  "DRONE COLLISION": "A Cinder drone clipped the hull.",
  "SAUCER COLLISION": "A saucer patrol rammed the ship.",
  "BOMBER COLLISION": "A bomber crossed the flight path.",
  "WISP COLLISION": "A rime wisp burst against the hull.",
  "TURRET SHOT": "A ground turret found its mark.",
  "SAUCER SHOT": "A saucer cannon shot landed.",
  "BOMBER BOMB": "A bomber's charge went off too close.",
  "LIGHTNING STRIKE": "Storm lightning struck the ship.",
  "OBSTACLE IMPACT": "The ship clipped a rock formation.",
  "BOSS RAM": "The boss slammed into the hull.",
  "BOSS SHOT": "A boss cannon blast connected.",
  "RIVAL SHOT": "The Rime Ace landed a shot.",
  "RIVAL RAM": "The Rime Ace cut across the bow.",
  "ARC SHOT": "Arc Ace Kestrel landed a storm shot.",
  "ARC RAM": "Arc Ace Kestrel cut across the bow.",
  "STINGER COLLISION": "A storm stinger clipped the hull.",
  "SENTINEL COLLISION": "A citadel sentinel rammed the ship.",
  "SENTINEL SHOT": "A sentinel volley found its mark.",
  "STINGER SHOT": "A storm stinger's bolt caught the ship.",
  "OUT OF FUEL": "The fuel tanks ran dry.",
  "SHIP LOST": "The patrol ship went down.",
};

const PICKUP_COLORS = {
  rapid: { body: "#5a3b1e", edge: "#ffcf5a", icon: "#ffe27a", glyph: "R" },
  fuel: { body: "#1e4a36", edge: "#69f0ae", icon: "#c9ffe0", glyph: "F" },
  shield: { body: "#1c3a5a", edge: "#6bd5ff", icon: "#d4f4ff", glyph: "S" },
  repair: { body: "#5a2438", edge: "#ff8fb0", icon: "#ffe0ea", glyph: "+" },
  double: { body: "#3b2a5a", edge: "#c7a6ff", icon: "#efe4ff", glyph: "2" },
};

const TITLE_BADGE = [
  "................",
  "......gggg......",
  "....ggyyyygg....",
  "...gyywwwwyyg...",
  "..gyywwrrwwyyg..",
  "..gyywrrrrwyyg..",
  ".gyywrrrrrrwyyg.",
  ".gywrrryyrrrwyg.",
  ".gywrryyyyrrwyg.",
  ".gywrryyyyrrwyg.",
  ".gywrrryyrrrwyg.",
  "..gyywrrrrwyyg..",
  "..gyywwrrwwyyg..",
  "...gyywwwwyyg...",
  "....ggyyyygg....",
  "......gggg......",
];

const TITLE_BADGE_PALETTE = {
  g: "#ffcf5a",
  y: "#ffe27a",
  w: "#fff4d0",
  r: "#ff5a4d",
};

const LEVELS = [
  {
    id: "1-1",
    level: 1,
    world: 1,
    stage: 1,
    worldName: "CINDER FRONTIER",
    name: "DUST BASIN",
    short: "DUST",
    sector: "WORLD 1  STAGE 1 / 3",
    tagline: "DUNE SURVEY CORRIDOR",
    intro: [
      "Three survey teams are stranded in the dunes.",
      "Recover them and return to the landing pad.",
    ],
    theme: "dust",
    sky: ["#1b1230", "#341a42", "#5c2848", "#8f3f4b", "#c4654c", "#e8985a"],
    accent: "#ffcf5a",
    banner: "#ffe27a",
    fuelRate: 1.25,
    explorers: [170, 336, 512],
    boss: false,
    storm: false,
    startingStorm: 0,
    enemies: [
      { kind: "drone", x: 250, baseY: 70, speed: 44, phase: 0.2 },
      { kind: "drone", x: 410, baseY: 96, speed: 52, phase: 1.7 },
      { kind: "drone", x: 560, baseY: 72, speed: 48, phase: 3.1 },
    ],
    pickups: [
      { type: "rapid", x: 110, height: 60 },
      { type: "fuel", x: 268, height: 66 },
      { type: "shield", x: 438, height: 60 },
    ],
    dropPool: ["fuel", "rapid"],
    obstacles: [],
    ground: {
      base: "#6b3f26",
      crust: "#d98a4a",
      hi: "#f4b86a",
      mid: "#95552f",
      deep: "#4a2a1c",
      strataA: "#7c482b",
      strataB: "#b06a3c",
      rock: "#5a3322",
      rockHi: "#e0a05c",
    },
  },
  {
    id: "1-2",
    level: 2,
    world: 1,
    stage: 2,
    worldName: "CINDER FRONTIER",
    name: "CANYON RELAY",
    short: "CANYON",
    sector: "WORLD 1  STAGE 2 / 3",
    tagline: "RELAY CANYON",
    intro: [
      "Turrets and bombers guard the relay canyon.",
      "Thread the rock arches and bring four explorers home.",
    ],
    theme: "canyon",
    sky: ["#071d2a", "#0f3544", "#1a5560", "#2d7c7a", "#5aa890", "#a7cfa4"],
    accent: "#ffb56a",
    banner: "#ffe27a",
    fuelRate: 1.85,
    explorers: [176, 310, 448, 588],
    boss: false,
    storm: false,
    startingStorm: 0,
    enemies: [
      { kind: "drone", x: 230, baseY: 62, speed: 50, phase: 0.4 },
      { kind: "drone", x: 470, baseY: 88, speed: 56, phase: 2.2 },
      { kind: "turret", x: 118 },
      { kind: "turret", x: 372 },
      { kind: "bomber", x: 210, baseY: 56, speed: 58, phase: 0.8 },
      { kind: "bomber", x: 505, baseY: 64, speed: 64, phase: 2.6 },
    ],
    pickups: [
      { type: "rapid", x: 132, height: 70 },
      { type: "fuel", x: 280, height: 74 },
      { type: "repair", x: 366, height: 66 },
      { type: "double", x: 442, height: 60 },
    ],
    dropPool: ["fuel", "rapid", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 92, w: 22, h: 72 },
      { kind: "spire", x: 246, w: 22, h: 84 },
      { kind: "spire", x: 410, w: 24, h: 80 },
      { kind: "spire", x: 544, w: 22, h: 74 },
      { kind: "hang", x: 180, w: 34, top: 26, h: 40 },
      { kind: "hang", x: 334, w: 38, top: 26, h: 46 },
      { kind: "hang", x: 486, w: 32, top: 26, h: 40 },
    ],
    ground: {
      base: "#5a2a26",
      crust: "#d9773f",
      hi: "#ffb56a",
      mid: "#9a4b2e",
      deep: "#3a1c1c",
      strataA: "#7a3528",
      strataB: "#c05f35",
      rock: "#4b2424",
      rockHi: "#f29a58",
    },
  },
  {
    id: "1-3",
    level: 3,
    world: 1,
    stage: 3,
    worldName: "CINDER FRONTIER",
    name: "NIGHT RIDGE",
    short: "NIGHT",
    sector: "WORLD 1  STAGE 3 / 3",
    tagline: "STORM RIDGE  //  WARDEN MOTHERSHIP",
    bossName: "WARDEN",
    bossHp: 100,
    bossWeakHp: 15,
    bossTheme: "warden",
    intro: [
      "The Warden mothership hunts the storm ridge.",
      "Rescue four explorers, break its glowing cores, and get clear.",
    ],
    theme: "night",
    sky: ["#05070f", "#080d1e", "#0f1834", "#17244a", "#223466", "#334a7e"],
    accent: "#8fd8ff",
    banner: "#ffe27a",
    fuelRate: 1.75,
    explorers: [148, 294, 436, 566],
    boss: true,
    storm: true,
    startingStorm: 3.4,
    enemies: [
      { kind: "drone", x: 220, baseY: 62, speed: 52, phase: 0.5 },
      { kind: "drone", x: 480, baseY: 88, speed: 58, phase: 2.0 },
      { kind: "saucer", x: 300, baseY: 78, speed: 46, phase: 1.0 },
      { kind: "saucer", x: 560, baseY: 66, speed: 50, phase: 2.9 },
      { kind: "bomber", x: 380, baseY: 54, speed: 62, phase: 0.2 },
    ],
    pickups: [
      { type: "rapid", x: 100, height: 64 },
      { type: "fuel", x: 240, height: 74 },
      { type: "shield", x: 340, height: 62 },
      { type: "repair", x: 500, height: 66 },
      { type: "double", x: 596, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [],
    ground: {
      base: "#1e2142",
      crust: "#4a4e86",
      hi: "#8b8fd0",
      mid: "#2f3260",
      deep: "#12142c",
      strataA: "#3c3f72",
      strataB: "#5c60a0",
      rock: "#262a52",
      rockHi: "#7f86cc",
    },
  },
  {
    id: "2-1",
    level: 4,
    world: 2,
    stage: 1,
    worldName: "AURORA RIFT",
    name: "GLACIER GATE",
    short: "GLACIER",
    sector: "WORLD 2  STAGE 1 / 3",
    tagline: "AURORA RIFT  //  BOOST TRAINING RUN",
    intro: [
      "Aurora Rift ahead: ice storms and Rime patrols.",
      "New thrusters online. Tap X to BOOST.",
    ],
    theme: "frost",
    sky: ["#071426", "#0d2438", "#143a4c", "#1f5a66", "#4a8c8a", "#b8e6dc"],
    accent: "#8ff2ff",
    banner: "#ffe27a",
    fuelRate: 1.5,
    explorers: [152, 322, 486],
    boss: false,
    rival: false,
    storm: false,
    startingStorm: 0,
    tutorialBoost: true,
    enemies: [
      { kind: "drone", x: 240, baseY: 70, speed: 48, phase: 0.3 },
      { kind: "drone", x: 430, baseY: 92, speed: 54, phase: 1.9 },
      { kind: "saucer", x: 330, baseY: 60, speed: 44, phase: 0.8 },
      { kind: "wisp", x: 555, baseY: 78, speed: 58, phase: 2.6 },
    ],
    pickups: [
      { type: "rapid", x: 116, height: 62 },
      { type: "fuel", x: 264, height: 68 },
      { type: "shield", x: 402, height: 60 },
      { type: "double", x: 566, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double"],
    obstacles: [
      { kind: "spire", x: 110, w: 22, h: 68 },
      { kind: "spire", x: 390, w: 24, h: 74 },
      { kind: "hang", x: 250, w: 34, top: 26, h: 38 },
      { kind: "hang", x: 520, w: 32, top: 26, h: 36 },
    ],
    ground: {
      base: "#2a4a5e",
      crust: "#9fd8e8",
      hi: "#e8fbff",
      mid: "#4a7388",
      deep: "#152c3c",
      strataA: "#3a6076",
      strataB: "#6a9fb2",
      rock: "#31566a",
      rockHi: "#c9f4ff",
    },
  },
  {
    id: "2-2",
    level: 5,
    world: 2,
    stage: 2,
    worldName: "AURORA RIFT",
    name: "WHITEOUT PASS",
    short: "WHITEOUT",
    sector: "WORLD 2  STAGE 2 / 3",
    tagline: "WHITEOUT PASS  //  RIME ACE VARGA",
    intro: [
      "Varga the Rime Ace patrols Whiteout Pass.",
      "Rescue the crews and break the ace's interceptor.",
    ],
    theme: "whiteout",
    sky: ["#0a1420", "#152a3a", "#254458", "#3e6478", "#7a9a9e", "#d8ece4"],
    accent: "#ffd166",
    banner: "#ff8fa3",
    fuelRate: 1.65,
    explorers: [168, 336, 506],
    boss: false,
    rival: true,
    rivalName: "RIME ACE",
    rivalHp: 56,
    rivalSpeed: 46,
    rivalFire: 1.75,
    storm: false,
    startingStorm: 0,
    enemies: [
      { kind: "drone", x: 230, baseY: 64, speed: 52, phase: 0.4 },
      { kind: "drone", x: 470, baseY: 88, speed: 58, phase: 2.2 },
      { kind: "turret", x: 128 },
      { kind: "turret", x: 392 },
      { kind: "bomber", x: 290, baseY: 54, speed: 60, phase: 1.1 },
      { kind: "wisp", x: 572, baseY: 72, speed: 60, phase: 2.9 },
      { kind: "saucer", x: 420, baseY: 94, speed: 46, phase: 0.9 },
    ],
    pickups: [
      { type: "rapid", x: 122, height: 70 },
      { type: "fuel", x: 272, height: 74 },
      { type: "repair", x: 372, height: 66 },
      { type: "shield", x: 448, height: 62 },
      { type: "double", x: 580, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 96, w: 22, h: 74 },
      { kind: "spire", x: 250, w: 22, h: 80 },
      { kind: "spire", x: 430, w: 24, h: 78 },
      { kind: "spire", x: 560, w: 22, h: 72 },
      { kind: "hang", x: 182, w: 34, top: 26, h: 40 },
      { kind: "hang", x: 350, w: 36, top: 26, h: 44 },
      { kind: "hang", x: 500, w: 32, top: 26, h: 40 },
    ],
    ground: {
      base: "#3a4c5c",
      crust: "#b8d8e4",
      hi: "#f0fcff",
      mid: "#5c7688",
      deep: "#1c2a36",
      strataA: "#4a6274",
      strataB: "#7fa0b0",
      rock: "#3c5668",
      rockHi: "#d8f4ff",
    },
  },
  {
    id: "2-3",
    level: 6,
    world: 2,
    stage: 3,
    worldName: "AURORA RIFT",
    name: "RIME CITADEL",
    short: "CITADEL",
    sector: "WORLD 2  STAGE 3 / 3",
    tagline: "RIME CITADEL  //  LEVIATHAN RELIC",
    intro: [
      "The Rime Leviathan guards the frozen citadel.",
      "Rescue four crews, break its core pods, and end the storm.",
    ],
    theme: "citadel",
    sky: ["#08101c", "#0e1c2c", "#172e42", "#234a60", "#3a7080", "#8ac8c8"],
    accent: "#8ff2ff",
    banner: "#ffe27a",
    fuelRate: 1.75,
    explorers: [142, 292, 434, 562],
    boss: true,
    bossName: "LEVIATHAN",
    bossHp: 120,
    bossWeakHp: 18,
    bossTheme: "rime",
    rival: false,
    storm: true,
    startingStorm: 4.0,
    enemies: [
      { kind: "drone", x: 220, baseY: 60, speed: 54, phase: 0.5 },
      { kind: "saucer", x: 310, baseY: 80, speed: 46, phase: 1.0 },
      { kind: "wisp", x: 480, baseY: 68, speed: 60, phase: 2.1 },
      { kind: "bomber", x: 380, baseY: 54, speed: 64, phase: 0.2 },
      { kind: "turret", x: 540 },
    ],
    pickups: [
      { type: "rapid", x: 102, height: 64 },
      { type: "fuel", x: 238, height: 74 },
      { type: "shield", x: 340, height: 62 },
      { type: "repair", x: 478, height: 66 },
      { type: "double", x: 594, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [],
    ground: {
      base: "#1c3244",
      crust: "#6aa8bc",
      hi: "#c9f4ff",
      mid: "#2f5568",
      deep: "#0e1c28",
      strataA: "#28485a",
      strataB: "#4a7e92",
      rock: "#234254",
      rockHi: "#9fe0ee",
    },
  },
  {
    id: "3-1",
    level: 7,
    world: 3,
    stage: 1,
    worldName: "VOLTAIC REACH",
    name: "THUNDER MESA",
    short: "THUNDER",
    sector: "WORLD 3  STAGE 1 / 3",
    tagline: "VOLTAIC REACH  //  NOVA PULSE TRAINING",
    intro: [
      "Voltaic Reach crackles with storm energy.",
      "New mod online. Tap Y for NOVA PULSE.",
    ],
    theme: "thunder",
    sky: ["#0c0a24", "#161038", "#25184e", "#3a2470", "#5b3a96", "#9a7ad0"],
    accent: "#b58cff",
    banner: "#ffe27a",
    fuelRate: 1.6,
    explorers: [158, 330, 492],
    boss: false,
    rival: false,
    storm: false,
    startingStorm: 0,
    tutorialPulse: true,
    enemies: [
      { kind: "drone", x: 242, baseY: 66, speed: 52, phase: 0.3 },
      { kind: "saucer", x: 350, baseY: 88, speed: 46, phase: 1.1 },
      { kind: "wisp", x: 470, baseY: 72, speed: 60, phase: 2.3 },
      { kind: "stinger", x: 588, baseY: 60, speed: 70, phase: 0.9 },
    ],
    pickups: [
      { type: "rapid", x: 112, height: 64 },
      { type: "fuel", x: 262, height: 70 },
      { type: "shield", x: 402, height: 62 },
      { type: "double", x: 566, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 104, w: 22, h: 70 },
      { kind: "spire", x: 392, w: 24, h: 76 },
      { kind: "hang", x: 254, w: 34, top: 26, h: 38 },
      { kind: "hang", x: 520, w: 32, top: 26, h: 38 },
    ],
    ground: {
      base: "#2a2450",
      crust: "#9a82e0",
      hi: "#e0d4ff",
      mid: "#4c3f86",
      deep: "#161230",
      strataA: "#3a306a",
      strataB: "#6550a8",
      rock: "#332a62",
      rockHi: "#c9b8ff",
    },
  },
  {
    id: "3-2",
    level: 8,
    world: 3,
    stage: 2,
    worldName: "VOLTAIC REACH",
    name: "ARC RAVINE",
    short: "ARC",
    sector: "WORLD 3  STAGE 2 / 3",
    tagline: "ARC RAVINE  //  ARC ACE KESTREL",
    intro: [
      "Kestrel, the Arc Ace, rules the lightning ravine.",
      "Recover the crews and break the ace's storm wing.",
    ],
    theme: "arc",
    sky: ["#06161e", "#0b2832", "#123e44", "#1c5c5a", "#358a7c", "#a8dcc4"],
    accent: "#7df0ff",
    banner: "#ff8fa3",
    fuelRate: 1.7,
    explorers: [168, 338, 506],
    boss: false,
    rival: true,
    rivalName: "ARC ACE KESTREL",
    rivalHp: 66,
    rivalSpeed: 52,
    rivalFire: 1.55,
    storm: true,
    startingStorm: 3.8,
    enemies: [
      { kind: "drone", x: 230, baseY: 64, speed: 54, phase: 0.4 },
      { kind: "drone", x: 470, baseY: 88, speed: 60, phase: 2.2 },
      { kind: "turret", x: 126 },
      { kind: "turret", x: 396 },
      { kind: "bomber", x: 292, baseY: 54, speed: 62, phase: 1.1 },
      { kind: "stinger", x: 560, baseY: 72, speed: 72, phase: 2.9 },
      { kind: "saucer", x: 420, baseY: 94, speed: 48, phase: 0.9 },
    ],
    pickups: [
      { type: "rapid", x: 120, height: 70 },
      { type: "fuel", x: 270, height: 74 },
      { type: "repair", x: 372, height: 66 },
      { type: "shield", x: 448, height: 62 },
      { type: "double", x: 580, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 94, w: 22, h: 74 },
      { kind: "spire", x: 248, w: 22, h: 82 },
      { kind: "spire", x: 432, w: 24, h: 78 },
      { kind: "spire", x: 562, w: 22, h: 72 },
      { kind: "hang", x: 180, w: 34, top: 26, h: 40 },
      { kind: "hang", x: 350, w: 36, top: 26, h: 44 },
      { kind: "hang", x: 500, w: 32, top: 26, h: 40 },
    ],
    ground: {
      base: "#184048",
      crust: "#64c8c0",
      hi: "#d8fff4",
      mid: "#2c6c68",
      deep: "#0a2228",
      strataA: "#225258",
      strataB: "#3e8c84",
      rock: "#1e4c50",
      rockHi: "#9fe8dc",
    },
  },
  {
    id: "3-3",
    level: 9,
    world: 3,
    stage: 3,
    worldName: "VOLTAIC REACH",
    name: "TEMPEST SPIRE",
    short: "TEMPEST",
    sector: "WORLD 3  STAGE 3 / 3",
    tagline: "TEMPEST SPIRE  //  STORMCROWN",
    intro: [
      "Stormcrown gathers lightning atop Tempest Spire.",
      "Rescue four crews, break its storm pods, and clear the reach.",
    ],
    theme: "tempest",
    sky: ["#0a0718", "#130c2c", "#211446", "#34205e", "#4c347c", "#8a70b8"],
    accent: "#c7a6ff",
    banner: "#ffe27a",
    fuelRate: 1.8,
    explorers: [142, 290, 432, 564],
    boss: true,
    bossName: "STORMCROWN",
    bossHp: 140,
    bossWeakHp: 20,
    bossTheme: "storm",
    rival: false,
    storm: true,
    startingStorm: 3.4,
    enemies: [
      { kind: "drone", x: 220, baseY: 60, speed: 56, phase: 0.5 },
      { kind: "saucer", x: 310, baseY: 80, speed: 48, phase: 1.0 },
      { kind: "stinger", x: 470, baseY: 68, speed: 72, phase: 2.1 },
      { kind: "bomber", x: 380, baseY: 54, speed: 64, phase: 0.2 },
      { kind: "wisp", x: 560, baseY: 74, speed: 62, phase: 1.7 },
      { kind: "turret", x: 540 },
    ],
    pickups: [
      { type: "rapid", x: 102, height: 64 },
      { type: "fuel", x: 238, height: 74 },
      { type: "shield", x: 340, height: 62 },
      { type: "repair", x: 478, height: 66 },
      { type: "double", x: 594, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [],
    ground: {
      base: "#261c46",
      crust: "#7a68c8",
      hi: "#d8d0ff",
      mid: "#44357a",
      deep: "#120c24",
      strataA: "#34285c",
      strataB: "#5a489a",
      rock: "#2c2252",
      rockHi: "#b8a8f0",
    },
  },
  {
    id: "4-1",
    level: 10,
    world: 4,
    stage: 1,
    worldName: "OBSIDIAN CITADEL",
    name: "IRON GATE",
    short: "IRON",
    sector: "WORLD 4  STAGE 1 / 3",
    tagline: "OBSIDIAN CITADEL  //  IRON GAUNTLET",
    intro: [
      "The Obsidian Citadel's Iron Gate bristles with sentinels.",
      "Run the gauntlet, recover the crews, and reach the keep.",
    ],
    theme: "iron",
    sky: ["#120c12", "#241418", "#3c1e1e", "#5a2a24", "#8a3c2a", "#d0764a"],
    accent: "#ff9a5c",
    banner: "#ffe27a",
    fuelRate: 1.75,
    explorers: [154, 320, 486],
    boss: false,
    rival: false,
    storm: true,
    startingStorm: 4.2,
    gauntlet: true,
    enemies: [
      { kind: "sentinel", x: 240, baseY: 64, speed: 34, phase: 0.4 },
      { kind: "sentinel", x: 452, baseY: 86, speed: 36, phase: 2.1 },
      { kind: "turret", x: 120 },
      { kind: "turret", x: 380 },
      { kind: "drone", x: 300, baseY: 90, speed: 58, phase: 1.2 },
      { kind: "saucer", x: 360, baseY: 56, speed: 50, phase: 0.8 },
      { kind: "bomber", x: 534, baseY: 60, speed: 64, phase: 2.7 },
      { kind: "stinger", x: 590, baseY: 82, speed: 74, phase: 1.6 },
      { kind: "wisp", x: 190, baseY: 48, speed: 62, phase: 3.1 },
    ],
    pickups: [
      { type: "rapid", x: 110, height: 66 },
      { type: "fuel", x: 232, height: 72 },
      { type: "shield", x: 342, height: 64 },
      { type: "repair", x: 436, height: 68 },
      { type: "double", x: 574, height: 60 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 90, w: 22, h: 72 },
      { kind: "spire", x: 270, w: 22, h: 80 },
      { kind: "spire", x: 458, w: 24, h: 76 },
      { kind: "spire", x: 586, w: 22, h: 70 },
      { kind: "hang", x: 164, w: 34, top: 26, h: 40 },
      { kind: "hang", x: 368, w: 36, top: 26, h: 42 },
      { kind: "hang", x: 516, w: 32, top: 26, h: 38 },
    ],
    ground: {
      base: "#2e2228",
      crust: "#c07a54",
      hi: "#ffb87a",
      mid: "#543a3c",
      deep: "#160e12",
      strataA: "#402e34",
      strataB: "#7a5050",
      rock: "#3a2a30",
      rockHi: "#e8a070",
    },
  },
  {
    id: "4-2",
    level: 11,
    world: 4,
    stage: 2,
    worldName: "OBSIDIAN CITADEL",
    name: "ECHO HANGAR",
    short: "ECHO",
    sector: "WORLD 4  STAGE 2 / 3",
    tagline: "ECHO HANGAR  //  ARC ACE REMATCH",
    intro: [
      "Kestrel returns with a rebuilt storm wing.",
      "Clear the hangar crews and finish the rematch.",
    ],
    theme: "hangar",
    sky: ["#0e1018", "#1a1e2c", "#2a3044", "#3e465c", "#5c647c", "#a0a8bc"],
    accent: "#ff7a5c",
    banner: "#8ff2ff",
    fuelRate: 1.8,
    explorers: [160, 332, 498],
    boss: false,
    rival: true,
    rivalName: "ARC ACE KESTREL",
    rivalHp: 88,
    rivalSpeed: 58,
    rivalFire: 1.3,
    rematch: true,
    storm: true,
    startingStorm: 4.0,
    enemies: [
      { kind: "sentinel", x: 236, baseY: 62, speed: 36, phase: 0.5 },
      { kind: "sentinel", x: 474, baseY: 88, speed: 38, phase: 2.2 },
      { kind: "turret", x: 128 },
      { kind: "turret", x: 398 },
      { kind: "drone", x: 320, baseY: 90, speed: 58, phase: 1.3 },
      { kind: "stinger", x: 558, baseY: 72, speed: 74, phase: 2.8 },
      { kind: "bomber", x: 292, baseY: 52, speed: 64, phase: 0.9 },
      { kind: "saucer", x: 420, baseY: 94, speed: 50, phase: 1.8 },
    ],
    pickups: [
      { type: "rapid", x: 118, height: 70 },
      { type: "fuel", x: 268, height: 74 },
      { type: "repair", x: 370, height: 66 },
      { type: "shield", x: 448, height: 62 },
      { type: "double", x: 580, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 94, w: 22, h: 74 },
      { kind: "spire", x: 250, w: 22, h: 82 },
      { kind: "spire", x: 430, w: 24, h: 78 },
      { kind: "spire", x: 564, w: 22, h: 72 },
      { kind: "hang", x: 180, w: 34, top: 26, h: 40 },
      { kind: "hang", x: 350, w: 36, top: 26, h: 44 },
      { kind: "hang", x: 502, w: 32, top: 26, h: 40 },
    ],
    ground: {
      base: "#30323e",
      crust: "#9aa2b8",
      hi: "#e8ecff",
      mid: "#4c5064",
      deep: "#14161e",
      strataA: "#3e4254",
      strataB: "#666c84",
      rock: "#383c4c",
      rockHi: "#c8d0e4",
    },
  },
  {
    id: "4-3",
    level: 12,
    world: 4,
    stage: 3,
    worldName: "OBSIDIAN CITADEL",
    name: "HOLLOW THRONE",
    short: "THRONE",
    sector: "WORLD 4  STAGE 3 / 3",
    tagline: "HOLLOW THRONE  //  OBSIDIAN REGENT",
    intro: [
      "The Obsidian Regent waits in the hollow throne.",
      "Rescue the last crews and end the Regent's cycle.",
    ],
    theme: "throne",
    sky: ["#08060c", "#140a12", "#24101a", "#3a1622", "#5c2030", "#9a3c4c"],
    accent: "#ff6b8a",
    banner: "#ffe27a",
    fuelRate: 1.85,
    explorers: [136, 284, 430, 560],
    boss: true,
    bossName: "OBSIDIAN REGENT",
    bossHp: 190,
    bossWeakHp: 26,
    bossTheme: "obsidian",
    bossPhases: 3,
    final: true,
    rival: false,
    storm: true,
    startingStorm: 3.0,
    enemies: [
      { kind: "sentinel", x: 220, baseY: 62, speed: 36, phase: 0.5 },
      { kind: "sentinel", x: 470, baseY: 88, speed: 38, phase: 2.1 },
      { kind: "saucer", x: 310, baseY: 80, speed: 50, phase: 1.0 },
      { kind: "stinger", x: 500, baseY: 68, speed: 74, phase: 2.4 },
      { kind: "bomber", x: 380, baseY: 54, speed: 66, phase: 0.2 },
      { kind: "wisp", x: 570, baseY: 74, speed: 64, phase: 1.7 },
      { kind: "turret", x: 546 },
    ],
    pickups: [
      { type: "rapid", x: 102, height: 64 },
      { type: "fuel", x: 236, height: 74 },
      { type: "shield", x: 338, height: 62 },
      { type: "repair", x: 476, height: 66 },
      { type: "double", x: 596, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [],
    ground: {
      base: "#241820",
      crust: "#8a4a5c",
      hi: "#ffb0c0",
      mid: "#44303c",
      deep: "#0e080c",
      strataA: "#34222c",
      strataB: "#663e4c",
      rock: "#2e1e28",
      rockHi: "#e090a4",
    },
  },
];

const CLEAR_STORIES = {
  "1-1": "Dust Basin teams recovered. The pad beacons burn steady.",
  "1-2": "Canyon Relay secured. Four crews are clear of the arches.",
  "1-3": "The Warden breaks. A cold aurora flares beyond Night Ridge.",
  "2-1": "Glacier Gate swept. The new boost thrusters hold the line.",
  "2-2": "Varga's Rime Ace breaks off. The crews clear Whiteout Pass.",
  "3-1": "Thunder Mesa swept. Nova Pulse readings steady the storm sky.",
  "3-2": "Kestrel's storm wing breaks off. Arc Ravine falls quiet.",
  "4-1": "Iron Gate gauntlet cleared. The citadel keep lies open.",
  "4-2": "Kestrel's rematch ended. Echo Hangar is clear of the storm wing.",
};

const WORLD1_STORY =
  "The Warden breaks apart over Night Ridge and Ranger Vega brings the last " +
  "team home. Dawn breaks on the Cinder Frontier, but a frozen aurora signal " +
  "calls from beyond the ridge. World 2: AURORA RIFT awaits.";

const WORLD_STORIES = {
  1: WORLD1_STORY,
  2:
    "The Rime Leviathan falls and the Aurora Rift opens. Ranger Vega brings " +
    "the last crews home, but a violet storm signal burns across the ice. " +
    "World 3: VOLTAIC REACH awaits.",
  3:
    "Stormcrown shatters and the Voltaic Reach clears. Through the calm, the " +
    "beacon points to a black stronghold on the horizon: the Obsidian Regent's " +
    "citadel. World 4: OBSIDIAN CITADEL awaits.",
};

const CAMPAIGN_STORY =
  "The Obsidian Regent's three phases collapse and the Hollow Throne falls " +
  "silent. Ranger Vega lifts the beacon, the four frontiers breathe free, " +
  "and every stranded crew finally goes home. Epilogue: the patrol flies on " +
  "into the next cycle.";

function wrapX(x) {
  return ((x % WORLD_W) + WORLD_W) % WORLD_W;
}

function wrapDelta(x) {
  let d = ((x % WORLD_W) + WORLD_W) % WORLD_W;
  if (d > WORLD_W / 2) d -= WORLD_W;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function groundYAt(levelNum, x) {
  const wx = wrapX(x);
  if (levelNum === 2) {
    return Math.round(196 + 11 * Math.sin(wx * 0.021 + 0.4) + 6 * Math.sin(wx * 0.059 + 0.8));
  }
  if (levelNum === 3) {
    return Math.round(194 + 13 * Math.sin(wx * 0.024 + 2.1) + 7 * Math.sin(wx * 0.068 + 0.3));
  }
  if (levelNum === 4) {
    return Math.round(197 + 9 * Math.sin(wx * 0.018 + 1.4) + 5 * Math.sin(wx * 0.052 + 0.6));
  }
  if (levelNum === 5) {
    return Math.round(195 + 12 * Math.sin(wx * 0.022 + 0.7) + 6 * Math.sin(wx * 0.06 + 2.4));
  }
  if (levelNum === 6) {
    return Math.round(194 + 10 * Math.sin(wx * 0.026 + 3.0) + 6 * Math.sin(wx * 0.071 + 1.2));
  }
  if (levelNum === 7) {
    return Math.round(196 + 11 * Math.sin(wx * 0.02 + 0.9) + 5 * Math.sin(wx * 0.057 + 1.8));
  }
  if (levelNum === 8) {
    return Math.round(194 + 13 * Math.sin(wx * 0.023 + 2.4) + 6 * Math.sin(wx * 0.064 + 0.5));
  }
  if (levelNum === 9) {
    return Math.round(195 + 12 * Math.sin(wx * 0.025 + 1.2) + 6 * Math.sin(wx * 0.07 + 2.9));
  }
  if (levelNum === 10) {
    return Math.round(194 + 10 * Math.sin(wx * 0.021 + 0.3) + 5 * Math.sin(wx * 0.055 + 1.4));
  }
  if (levelNum === 11) {
    return Math.round(196 + 9 * Math.sin(wx * 0.019 + 2.8) + 5 * Math.sin(wx * 0.061 + 0.7));
  }
  if (levelNum === 12) {
    return Math.round(193 + 12 * Math.sin(wx * 0.027 + 1.7) + 6 * Math.sin(wx * 0.073 + 2.2));
  }
  return Math.round(198 + 8 * Math.sin(wx * 0.016) + 5 * Math.sin(wx * 0.043 + 1.1));
}

function fmtMul(n) {
  return Number.isInteger(n) ? String(n) : Number(n).toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function mix32(n) {
  let x = (Number(n) || 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function wrapLines(str, maxChars = 44) {
  const words = String(str || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    if (!line) line = w;
    else if ((line + " " + w).length <= maxChars) line += " " + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function box(ctx, x, y, w, h, color) {
  if (!(w > 0) || !(h > 0)) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawText(ctx, str, x, y, color = "#fff", size = 8, align = "left", bold = true) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? "bold " : ""}${size}px monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(String(str), Math.round(x), Math.round(y));
}

function drawPixelDisc(ctx, cx, cy, radius, color, innerColor = null) {
  const r = Math.round(radius);
  for (let dy = -r; dy <= r; dy += 2) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    if (half <= 0) continue;
    box(ctx, cx - half, cy + dy, half * 2, 2, color);
    if (innerColor && Math.abs(dy) < r * 0.58) {
      const ih = Math.floor(half * 0.58);
      box(ctx, cx - ih, cy + dy, ih * 2, 2, innerColor);
    }
  }
}

function bossPalette(theme) {
  if (theme === "rime") {
    return {
      glowA: "#8ff2ff", glowB: "#e8ffff",
      pylon: "#1a3548", hull: "#24485e", hullMid: "#326a84",
      hullTop: "#6aa8c0", dark: "#10283a",
      eye: "#8ff2ff", eyeDim: "#2a4454", pupil: "#ffd166", pupilDim: "#4a5a66",
      maw: "#ff8a5a", pod: "#5fc8e8", podHi: "#c9f4ff", podCore: "#ffffff",
      dead: "#22404f", podDead: "#35505e", podDeadDark: "#162c3a",
      antenna: "#4a88a0", antennaTip: "#ffd166",
    };
  }
  if (theme === "storm") {
    return {
      glowA: "#b58cff", glowB: "#7df0ff",
      pylon: "#2a1e54", hull: "#3d2a70", hullMid: "#5a3e9c",
      hullTop: "#8a6ad0", dark: "#20163e",
      eye: "#e0d4ff", eyeDim: "#3a3354", pupil: "#ffe27a", pupilDim: "#5a5370",
      maw: "#7df0ff", pod: "#7df0ff", podHi: "#c9f4ff", podCore: "#ffffff",
      dead: "#2e264c", podDead: "#3a3354", podDeadDark: "#1a1630",
      antenna: "#5a3e9c", antennaTip: "#ffdd55",
    };
  }
  if (theme === "obsidian") {
    return {
      glowA: "#ff6b8a", glowB: "#ffb347",
      pylon: "#2e2028", hull: "#3c2c34", hullMid: "#5e404c",
      hullTop: "#96566a", dark: "#1a1014",
      eye: "#ff6b8a", eyeDim: "#4a2a34", pupil: "#ffe27a", pupilDim: "#6a4a54",
      maw: "#ffb347", pod: "#ff8a5a", podHi: "#ffd166", podCore: "#ffffff",
      dead: "#3a2c32", podDead: "#4a3a40", podDeadDark: "#22181c",
      antenna: "#6a4a54", antennaTip: "#ffdd55",
    };
  }
  return {
    glowA: "#8fd8ff", glowB: "#c7a6ff",
    pylon: "#2b2450", hull: "#3c3168", hullMid: "#5a4a94",
    hullTop: "#7a68b8", dark: "#241c3e",
    eye: "#b78cff", eyeDim: "#3a334f", pupil: "#ffe27a", pupilDim: "#5a5370",
    maw: "#ff6b8a", pod: "#ff6b8a", podHi: "#ff9ab0", podCore: "#ffe27a",
    dead: "#3a334f", podDead: "#3a334f", podDeadDark: "#1a1430",
    antenna: "#5a4a94", antennaTip: "#ffdd55",
  };
}

function bossRequired(cfg) {
  if (!cfg.boss) return false;
  // The World 1 Warden remains an optional set-piece; later world bosses
  // (including the three-phase Obsidian Regent) must be broken to clear.
  return cfg.world >= 2 || Boolean(cfg.final);
}

function bossBarColors(theme) {
  if (theme === "rime") return { bg: "#163648", fill: "#8ff2ff", text: "#e8fbff" };
  if (theme === "storm") return { bg: "#241a44", fill: "#b58cff", text: "#efe4ff" };
  if (theme === "obsidian") return { bg: "#2e1a22", fill: "#ff6b8a", text: "#ffe4ea" };
  return { bg: "#241a32", fill: "#ff6b8a", text: "#ffe8f0" };
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    progress: normalizeProgress(progress ?? emptyProgress()),
    selectedTier: "easy",
    cycle: 1,
    tuning: cycleTuning(1),
    mode: "title",
    phase: "title",
    message: "",
    time: 0,
    titleTime: 0,
    runTime: 0,
    score: 0,
    lives: START_LIVES,
    fuel: MAX_FUEL,
    level: 1,
    rescued: 0,
    carried: -1,
    runRescuedTotal: 0,
    runStagesCleared: 0,
    pulseFx: 0,
    ship: {
      x: PAD_X,
      y: 120,
      vx: 0,
      vy: 0,
      facing: 1,
      invuln: 0,
      fireCd: 0,
      flipLock: 0,
      thrust: 0,
      boostCd: 0,
      boostTimer: 0,
      pulseCd: 0,
      pulseTimer: 0,
    },
    effects: { rapid: 0, shield: 0, double: 0 },
    explorers: [],
    enemies: [],
    bullets: [],
    enemyBullets: [],
    pickups: [],
    particles: [],
    obstacles: [],
    boss: null,
    rival: null,
    rivalDead: false,
    bossKilled: false,
    introTimer: 0,
    beat: null,
    beatCounter: 0,
    flash: 0,
    flashText: "",
    stormTimer: 0,
    lightning: null,
    tutorialTimer: 0,
    tutorialDone: false,
    boostedOnce: false,
    restoredCheckpoint: null,
    stageCheckpoint: null,
    pendingNextCheckpoint: null,
    titleMenuSel: "new",
  };

  const checkpointTierNow = () =>
    s.restoredCheckpoint ? tierKeyForCycle(s.restoredCheckpoint.cycle) : null;

  const continueMatchesSelected = () =>
    Boolean(s.restoredCheckpoint) && s.selectedTier === checkpointTierNow();

  const titleContinuesNow = () =>
    continueMatchesSelected() && s.titleMenuSel === "continue";

  const cycleForTier = (tierKey) => {
    const key = normalizeTierKey(tierKey) || "easy";
    if (key === "ascend") return ascendStartCycle(s.progress);
    return standardTierCycle(key) || 1;
  };

  const titleCycleNow = () =>
    titleContinuesNow()
      ? normalizeCycle(s.restoredCheckpoint.cycle)
      : cycleForTier(s.selectedTier);

  function createShip() {
    return {
      x: PAD_X,
      y: groundYAt(s.level, PAD_X) - 62,
      vx: 0,
      vy: 0,
      facing: 1,
      invuln: 1.6,
      fireCd: 0,
      flipLock: 0,
      thrust: 0,
      boostCd: 0,
      boostTimer: 0,
      pulseCd: 0,
      pulseTimer: 0,
    };
  }

  function setFlash(str, t = 1.0) {
    s.flashText = str;
    s.flash = t;
  }

  function addScore(points, bonusScale = 1) {
    const mult = s.effects.double > 0 ? 2 : 1;
    const gained = Math.round(points * mult * bonusScale * s.tuning.scoreMul);
    s.score += gained;
    return gained;
  }

  function burst(x, y, color, count = 8, speed = 70, lifeSpan = 0.7) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const v = speed * (0.35 + s.rng.next() * 0.75);
      s.particles.push({
        x: wrapX(x),
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.35 + s.rng.next() * 0.35,
        maxLife: lifeSpan,
        color,
        size: s.rng.next() < 0.35 ? 2 : 1,
      });
    }
  }

  function shards(x, y, count = 16, speed = 110) {
    const cols = ["#ffe27a", "#ff8a5c", "#d9e6f2", "#7c95ab", "#49c6e5", "#ff5a4d"];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + 0.37 * s.rng.next();
      const sp = speed * (0.45 + s.rng.next() * 0.8);
      s.particles.push({
        x: wrapX(x),
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.55 + s.rng.next() * 0.35,
        maxLife: 0.95,
        color: cols[i % cols.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x = wrapX(p.x + p.vx * dt);
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function createEnemy(spec, idx = 0) {
    const kind = spec.kind;
    const baseHp = kind === "drone" || kind === "wisp" || kind === "stinger" ? 1 : kind === "sentinel" ? 3 : 2;
    const hp = Math.max(1, Math.round(baseHp * s.tuning.enemyHpMul));
    const base = {
      kind,
      x: wrapX(spec.x ?? 300),
      baseY: spec.baseY ?? 72,
      y: spec.baseY ?? 72,
      dir: spec.dir ?? (idx % 2 === 0 ? 1 : -1),
      speed: spec.speed ?? 48,
      phase: spec.phase ?? idx * 1.3,
      hp,
      maxHp: hp,
      alive: true,
      respawn: 0,
      hitFlash: 0,
      fireCd: (1.2 + (idx % 3) * 0.35) / s.tuning.pressureMul,
      dropCd: (1.4 + (idx % 2) * 0.4) / s.tuning.pressureMul,
    };
    if (kind === "turret") {
      base.x = wrapX(spec.x);
      base.dir = -1;
      base.speed = 0;
      base.fireCd = (1.4 + (idx % 2) * 0.5) / s.tuning.pressureMul;
    }
    return base;
  }

  function createBoss(cfg) {
    const hp = Math.max(1, Math.round((cfg.bossHp || 100) * s.tuning.enemyHpMul));
    const whp = Math.max(1, Math.round((cfg.bossWeakHp || 15) * s.tuning.enemyHpMul));
    return {
      x: 430,
      y: 72,
      dir: 1,
      name: cfg.bossName || "WARDEN",
      theme: cfg.bossTheme || "warden",
      hp,
      maxHp: hp,
      maxPhase: Math.max(1, cfg.bossPhases || 1),
      phase: 1,
      dead: false,
      hitFlash: 0,
      fireCd: 1.3 / s.tuning.pressureMul,
      spawnCd: 5.5 / s.tuning.pressureMul,
      weak: [
        { dx: -21, dy: 3, hp: whp, maxHp: whp, alive: true, flash: 0 },
        { dx: 21, dy: 3, hp: whp, maxHp: whp, alive: true, flash: 0 },
      ],
    };
  }

  function createRival(cfg) {
    const hp = Math.max(1, Math.round((cfg.rivalHp || 56) * s.tuning.enemyHpMul));
    const arcAce = String(cfg.rivalName || "").includes("ARC");
    return {
      kind: "rival",
      name: cfg.rivalName || "RIME ACE",
      rematch: Boolean(cfg.rematch),
      shotSource: arcAce ? "ARC SHOT" : "RIVAL SHOT",
      ramSource: arcAce ? "ARC RAM" : "RIVAL RAM",
      x: 420,
      y: 70,
      baseY: 70,
      dir: 1,
      speed: (cfg.rivalSpeed || 46) * (cfg.rematch ? 1.06 : 1),
      phase: 0.4,
      hp,
      maxHp: hp,
      hitFlash: 0,
      fireCd: (cfg.rivalFire || 1.1) / s.tuning.pressureMul,
      baseFire: cfg.rivalFire || 1.75,
      alive: true,
    };
  }

  function setupLevel(levelNum, showIntro) {
    const clampedLevel = Math.max(1, Math.min(TOTAL_LEVELS, levelNum | 0));
    s.level = clampedLevel;
    const cfg = LEVELS[clampedLevel - 1];
    const stageSeed =
      mix32((Number(s.seed) || 0) ^ Math.imul(cfg.world, 0x9e3779b9) ^ cfg.stage) || 1;
    s.rng = createRng(mixCycleSeed(stageSeed, s.cycle));
    s.tuning = cycleTuning(s.cycle);
    s.ship = createShip();
    s.ship.invuln = 1.6;
    s.explorers = cfg.explorers.map((x, i) => ({
      x,
      state: "waiting",
      phase: i * 1.9,
    }));
    s.rescued = 0;
    s.carried = -1;
    s.fuel = MAX_FUEL;
    s.effects = { rapid: 0, shield: 0, double: 0 };
    s.enemies = cfg.enemies.map((spec, i) => createEnemy(spec, i));
    s.bullets = [];
    s.enemyBullets = [];
    s.particles = [];
    s.obstacles = cfg.obstacles.map((o) => {
      if (o.kind === "hang") {
        return { kind: "hang", x: o.x, w: o.w, top: o.top, h: o.h };
      }
      const gy = groundYAt(s.level, o.x);
      return { kind: "spire", x: o.x, w: o.w, top: gy - o.h, h: o.h };
    });
    s.pickups = cfg.pickups.map((p, idx) => {
      const baseY = groundYAt(s.level, p.x) - p.height;
      return {
        type: p.type,
        x: p.x,
        baseY,
        y: baseY,
        phase: idx * 1.2,
        life: 0,
        taken: false,
      };
    });
    s.boss = cfg.boss ? createBoss(cfg) : null;
    s.rival = cfg.rival ? createRival(cfg) : null;
    s.rivalDead = false;
    s.bossKilled = false;
    s.introTimer = showIntro ? INTRO_TIME : 0;
    s.beat = null;
    s.phase = showIntro ? "intro" : "play";
    s.flash = 0;
    s.flashText = "";
    s.stormTimer = cfg.startingStorm;
    s.lightning = null;
    s.tutorialTimer = cfg.tutorialBoost || cfg.tutorialPulse ? 14 : 0;
    s.tutorialDone = !(cfg.tutorialBoost || cfg.tutorialPulse);
    s.boostedOnce = false;
    s.pulseFx = 0;
    s.pendingNextCheckpoint = null;
    s.stageCheckpoint = {
      v: 1,
      seed: Number(s.seed) || 1,
      level: s.level,
      world: cfg.world,
      stage: cfg.stage,
      cycle: s.cycle,
      score: Math.floor(s.score),
      lives: Math.max(1, Math.min(START_LIVES, s.lives | 0)),
    };
  }

  function resetRunBasics() {
    s.message = "";
    s.time = 0;
    s.runTime = 0;
    s.score = 0;
    s.lives = START_LIVES;
    s.fuel = MAX_FUEL;
    s.rescued = 0;
    s.carried = -1;
    s.runRescuedTotal = 0;
    s.runStagesCleared = 0;
    s.pulseFx = 0;
    s.bossKilled = false;
    s.rivalDead = false;
    s.beat = null;
    s.pendingNextCheckpoint = null;
    s.stageCheckpoint = null;
    s.flash = 0;
    s.flashText = "";
  }

  function validateCheckpoint(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > TOTAL_LEVELS) return null;
    const def = LEVELS[levelN - 1];
    if (!def) return null;
    if (Number(raw.world) !== def.world || Number(raw.stage) !== def.stage) return null;
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > 99999999) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > START_LIVES) return null;
    const cycleN = normalizeCycle(raw.cycle);
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: def.world,
      stage: def.stage,
      cycle: cycleN,
      score: Math.floor(scoreN),
      lives: livesN,
    };
  }

  function applyCheckpoint(cp) {
    s.seed = cp.seed;
    s.cycle = normalizeCycle(cp.cycle);
    s.tuning = cycleTuning(s.cycle);
    s.selectedTier = tierKeyForCycle(s.cycle);
    resetRunBasics();
    s.score = cp.score;
    s.lives = cp.lives;
    s.mode = "playing";
    s.restoredCheckpoint = null;
    s.titleMenuSel = "new";
    setupLevel(cp.level, true);
  }

  function beginNewRun(startCycle = cycleForTier(s.selectedTier)) {
    s.cycle = normalizeCycle(startCycle);
    s.tuning = cycleTuning(s.cycle);
    s.selectedTier = tierKeyForCycle(s.cycle);
    s.restoredCheckpoint = null;
    s.titleMenuSel = "new";
    resetRunBasics();
    s.mode = "playing";
    setupLevel(1, true);
  }

  function stepTitleTier(delta) {
    if (!delta) return false;
    const currentIndex = Math.max(0, TIER_KEYS.indexOf(s.selectedTier));
    const nextKey = TIER_KEYS[(currentIndex + delta + TIER_KEYS.length) % TIER_KEYS.length];
    if (!nextKey || !isTierUnlocked(nextKey, s.progress)) return false;
    s.selectedTier = nextKey;
    if (s.restoredCheckpoint && s.selectedTier !== checkpointTierNow()) {
      s.titleMenuSel = "new";
    }
    return true;
  }

  function toggleTitleChoice() {
    if (!s.restoredCheckpoint || !continueMatchesSelected()) return false;
    s.titleMenuSel = s.titleMenuSel === "continue" ? "new" : "continue";
    return true;
  }

  function reset(newSeed = 1, options = {}) {
    const opts = options || {};
    const cp = validateCheckpoint(opts.checkpoint);
    const rawProgress = Object.prototype.hasOwnProperty.call(opts, "progress")
      ? opts.progress
      : emptyProgress();
    s.progress = normalizeProgress(rawProgress);
    s.seed = newSeed;
    s.cycle = cp ? cp.cycle : 1;
    s.tuning = cycleTuning(s.cycle);
    s.titleTime = 0;
    s.time = 0;
    resetRunBasics();
    s.mode = "title";
    s.phase = "title";
    s.level = cp ? cp.level : 1;
    s.restoredCheckpoint = cp;
    s.titleMenuSel = cp ? "continue" : "new";
    s.selectedTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    s.rng = createRng(mixCycleSeed(mix32((Number(newSeed) || 0) ^ 0x5bd1e995) || 1, s.cycle));
    if (opts.skipTitle === true) {
      if (cp) applyCheckpoint(cp);
      else beginNewRun(cycleForTier(s.selectedTier));
    }
  }

  function startRun() {
    const cp = s.restoredCheckpoint;
    const canContinue = Boolean(cp) && s.selectedTier === checkpointTierNow() && s.titleMenuSel === "continue";
    if (canContinue) {
      applyCheckpoint({ ...cp });
    } else {
      if (!isTierUnlocked(s.selectedTier, s.progress)) return false;
      beginNewRun(cycleForTier(s.selectedTier));
    }
    s.restoredCheckpoint = null;
    s.titleMenuSel = "new";
    return true;
  }

  function startBeat(kind, total, extra = {}) {
    s.beatCounter += 1;
    s.phase = kind;
    s.beat = {
      kind,
      timer: total,
      total,
      elapsed: 0,
      id: s.beatCounter,
      ...extra,
    };
  }

  function finishOver() {
    s.mode = "over";
    s.phase = "over";
    if (s.beat) s.beat.timer = 0;
  }

  function finishCampaign() {
    s.mode = "won";
    s.phase = "won";
    s.stageCheckpoint = null;
    const next = nextCycle(s.cycle);
    s.message =
      `${CAMPAIGN_STORY} Final score ${Math.floor(s.score)}. ` +
      `Cycle ${s.cycle} complete. Next: Cycle ${next}.`;
  }

  function damagePlayer(source = "SHIP LOST") {
    if (s.mode !== "playing" || s.phase !== "play") return false;
    const ship = s.ship;
    if (ship.invuln > 0 || ship.boostTimer > 0) return false;
    const cause = CAUSE_TEXT[source] ? source : "SHIP LOST";
    if (s.effects.shield > 0) {
      s.effects.shield = 0;
      ship.invuln = 1.35;
      burst(ship.x, ship.y, "#6bd5ff", 16, 95);
      burst(ship.x, ship.y, "#ffffff", 8, 65);
      setFlash("SHIELD ABSORBED", 0.9);
      return false;
    }
    burst(ship.x, ship.y, "#ffb347", 14, 105);
    burst(ship.x, ship.y, "#ff5a4d", 8, 80);
    shards(ship.x, ship.y, 12, 90);
    if (s.carried >= 0) {
      const ex = s.explorers[s.carried];
      if (ex) ex.state = "waiting";
      s.carried = -1;
    }
    s.lives -= 1;
    s.score = Math.max(0, s.score - 25);
    ship.vx = 0;
    ship.vy = 0;
    ship.facing = 1;
    ship.fireCd = 0;
    ship.flipLock = 0;
    ship.thrust = 0;
    ship.boostTimer = 0;
    ship.boostCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.enemyBullets = [];
    if (s.lives <= 0) {
      s.lives = 0;
      const line = CAUSE_TEXT[cause] || CAUSE_TEXT["SHIP LOST"];
      s.message = `SHIP LOST - ${source === "OUT OF FUEL" ? "Out of fuel" : line}`;
      burst(ship.x, ship.y, "#ffffff", 12, 125);
      shards(ship.x, ship.y, 18, 130);
      startBeat("dying", DYING_BEAT_TIME, {
        cause,
        lives: 0,
        x: ship.x,
        y: ship.y,
        message: s.message,
      });
    } else {
      startBeat("hit", HIT_BEAT_TIME, {
        cause,
        lives: s.lives,
        x: ship.x,
        y: ship.y,
      });
    }
    return true;
  }

  function respawnShip() {
    const ship = s.ship;
    ship.x = PAD_X;
    ship.y = groundYAt(s.level, PAD_X) - 62;
    ship.vx = 0;
    ship.vy = 0;
    ship.facing = 1;
    ship.invuln = 2.1;
    ship.fireCd = 0.2;
    ship.flipLock = 0;
    ship.boostTimer = 0;
    s.fuel = Math.max(s.fuel, 60);
    s.enemyBullets = [];
    s.beat = null;
    s.phase = "play";
    setFlash(`RESPAWN - ${s.lives} ${s.lives === 1 ? "LIFE" : "LIVES"} LEFT`, 1.1);
  }

  function stageObjectivesDone() {
    if (s.carried >= 0) return false;
    if (s.rescued < s.explorers.length) return false;
    const cfg = LEVELS[s.level - 1];
    if (cfg.rival && !s.rivalDead) return false;
    if (bossRequired(cfg) && !s.bossKilled) return false;
    return true;
  }

  function finishLevel() {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const cfg = LEVELS[s.level - 1];
    const clearBonus = Math.round(500 * s.level * s.tuning.bonusMul);
    const gained = addScore(clearBonus);
    s.runStagesCleared = Math.min(TOTAL_LEVELS, s.runStagesCleared + 1);
    s.flash = 0;
    s.flashText = "";
    s.enemyBullets = [];
    s.bullets = [];
    if (cfg.final || s.level >= TOTAL_LEVELS) {
      const fuelBonus = addScore(Math.floor(Math.max(0, s.fuel)) * 5, s.tuning.bonusMul);
      s.stageCheckpoint = null;
      s.pendingNextCheckpoint = {
        v: 1,
        seed: Number(s.seed) || 1,
        level: 1,
        world: 1,
        stage: 1,
        cycle: nextCycle(s.cycle),
        score: 0,
        lives: START_LIVES,
      };
      startBeat("campaignclear", CAMPAIGN_CLEAR_TIME, {
        bonus: gained + fuelBonus,
        nextCycleValue: nextCycle(s.cycle),
      });
      return;
    }
    if (cfg.stage === 3) {
      const nextDef = LEVELS[Math.min(TOTAL_LEVELS - 1, s.level)];
      startBeat("worldclear", WORLD_CLEAR_TIME, {
        bonus: gained,
        world: cfg.world,
        worldName: cfg.worldName,
        story: WORLD_STORIES[cfg.world] || "The frontier is secure.",
        nextWorld: nextDef.world,
        nextWorldName: nextDef.worldName,
        nextName: nextDef.name,
      });
    } else {
      startBeat("clear", STAGE_CLEAR_TIME, {
        bonus: gained,
        nextName: LEVELS[s.level].name,
      });
    }
  }

  function obstacleAt(x, y, pad = 0) {
    for (const o of s.obstacles) {
      if (Math.abs(wrapDelta(x - o.x)) <= o.w / 2 + pad && y >= o.top - pad && y <= o.top + o.h + pad) {
        return o;
      }
    }
    return null;
  }

  function spawnDrop(x, y, yRange = 0) {
    const cfg = LEVELS[s.level - 1];
    if (!cfg.dropPool || cfg.dropPool.length === 0) return;
    if (s.pickups.length >= 9) return;
    const type = s.rng.pick(cfg.dropPool);
    const py = Math.max(34, Math.min(170, y + (s.rng.next() - 0.5) * yRange));
    s.pickups.push({
      type,
      x: wrapX(x + (s.rng.next() - 0.5) * 18),
      baseY: py,
      y: py,
      phase: s.rng.next() * 6,
      life: 13,
      taken: false,
    });
  }

  function damageEnemy(e, dmg = 1) {
    if (!e.alive) return;
    e.hp -= dmg;
    e.hitFlash = 0.12;
    if (e.hp > 0) return;
    e.alive = false;
    e.hp = 0;
    e.hitFlash = 0;
    if (e.kind === "turret") {
      e.respawn = 0;
    } else {
      e.respawn = (5.6 + s.rng.next() * 2.4) / s.tuning.pressureMul;
    }
    const points =
      e.kind === "drone" ? 150 :
      e.kind === "saucer" ? 250 :
      e.kind === "bomber" ? 220 :
      e.kind === "wisp" ? 200 :
      e.kind === "stinger" ? 260 :
      e.kind === "sentinel" ? 380 : 200;
    const gained = addScore(points, s.tuning.bonusMul);
    const eY = e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y;
    const color =
      e.kind === "turret" ? "#ffb56a" :
      e.kind === "saucer" ? "#9fd4ff" :
      e.kind === "bomber" ? "#ff8a5a" :
      e.kind === "wisp" ? "#b8f6ff" :
      e.kind === "stinger" ? "#b58cff" :
      e.kind === "sentinel" ? "#ff9a5c" : "#d94c7a";
    burst(e.x, eY, color, 10, 95);
    burst(e.x, eY, "#ffdd55", 6, 70);
    const label =
      e.kind === "saucer" ? "SAUCER DOWN" :
      e.kind === "bomber" ? "BOMBER DOWN" :
      e.kind === "turret" ? "TURRET DOWN" :
      e.kind === "wisp" ? "WISP DOWN" :
      e.kind === "stinger" ? "STINGER DOWN" :
      e.kind === "sentinel" ? "SENTINEL DOWN" : "DRONE DOWN";
    setFlash(`${label} +${gained}`, 0.85);
    if (s.rng.chance(Math.min(0.85, (e.kind === "turret" ? 0.6 : 0.24) * s.tuning.pressureMul))) {
      spawnDrop(e.x, eY, 22);
    }
  }

  function killBoss() {
    const boss = s.boss;
    if (!boss || boss.dead) return;
    const cfg = LEVELS[s.level - 1];
    boss.dead = true;
    boss.hp = 0;
    s.bossKilled = true;
    for (const w of boss.weak) w.alive = false;
    const gained = addScore(BOSS_HULL_SCORE, s.tuning.bonusMul);
    const pal = bossPalette(boss.theme);
    burst(boss.x, boss.y, "#ffdd55", 24, 125);
    burst(boss.x, boss.y, pal.glowA, 20, 100);
    burst(boss.x, boss.y, pal.glowB, 12, 90);
    burst(boss.x, boss.y, "#ffffff", 14, 85);
    setFlash(`${boss.name} DOWN +${gained}`, 1.6);
    if (stageObjectivesDone()) finishLevel();
  }

  function hitBoss(b) {
    const boss = s.boss;
    if (!boss || boss.dead) return false;
    const coreColor = bossPalette(boss.theme).pod;
    for (const w of boss.weak) {
      if (!w.alive) continue;
      if (Math.abs(wrapDelta(b.x - (boss.x + w.dx))) < 8 && Math.abs(b.y - (boss.y + w.dy)) < 8) {
        w.hp -= 3;
        w.flash = 0.14;
        boss.hitFlash = 0.1;
        boss.hp = Math.max(0, boss.hp - 4);
        burst(boss.x + w.dx, boss.y + w.dy, coreColor, 4, 45);
        if (w.hp <= 0) {
          w.alive = false;
          w.hp = 0;
          const gained = addScore(BOSS_CORE_SCORE, s.tuning.bonusMul);
          burst(boss.x + w.dx, boss.y + w.dy, "#ffdd55", 12, 90);
          setFlash(`${boss.name} CORE DOWN +${gained}`, 1.0);
        }
        if (boss.hp <= 0) killBoss();
        return true;
      }
    }
    if (Math.abs(wrapDelta(b.x - boss.x)) < 27 && Math.abs(b.y - boss.y) < 11) {
      boss.hp = Math.max(0, boss.hp - 1);
      boss.hitFlash = 0.08;
      burst(b.x, b.y, "#ffdd55", 3, 40);
      if (boss.hp <= 0) killBoss();
      return true;
    }
    return false;
  }

  function killRival() {
    const r = s.rival;
    if (!r || !r.alive) return;
    r.alive = false;
    r.hp = 0;
    s.rivalDead = true;
    const gained = addScore(RIVAL_SCORE, s.tuning.bonusMul);
    burst(r.x, r.y, "#ff8a5a", 20, 115);
    burst(r.x, r.y, "#ffe27a", 14, 90);
    burst(r.x, r.y, "#8ff2ff", 12, 80);
    shards(r.x, r.y, 12, 105);
    setFlash(`${r.name} DOWN +${gained}`, 1.5);
    spawnDrop(r.x, r.y, 26);
    if (stageObjectivesDone()) finishLevel();
  }

  function hitRival(b) {
    const r = s.rival;
    if (!r || !r.alive) return false;
    if (Math.abs(wrapDelta(b.x - r.x)) < 24 && Math.abs(b.y - r.y) < 13) {
      r.hp -= 1;
      r.hitFlash = 0.1;
      burst(b.x, b.y, "#ffd166", 3, 42);
      if (r.hp <= 0) {
        killRival();
      }
      return true;
    }
    return false;
  }

  function updateRival(dt) {
    const r = s.rival;
    if (!r || !r.alive) return;
    const ship = s.ship;
    const press = s.tuning.pressureMul;
    r.hitFlash = Math.max(0, r.hitFlash - dt);
    r.x = wrapX(r.x + r.dir * r.speed * press * dt);
    r.y = r.baseY + Math.sin(s.time * 1.15 + r.phase) * 18;
    r.fireCd -= dt;
    if (r.fireCd <= 0) {
      const dx = wrapDelta(ship.x - r.x);
      if (Math.abs(dx) < 260) {
        r.fireCd = ((r.baseFire || 1.75) + s.rng.next() * 0.5) / press;
        const dy = ship.y - (r.y + 6);
        const dist = Math.hypot(dx, dy) || 1;
        const sp = 104 * press;
        const spread = r.rematch ? [-0.22, 0, 0.22] : [-0.16, 0.16];
        for (const off of spread) {
          const base = Math.atan2(dy, dx) + off;
          s.enemyBullets.push({
            x: r.x,
            y: r.y + 6,
            vx: (Math.cos(base) * sp),
            vy: (Math.sin(base) * sp),
            gravity: 0,
            kind: "rival",
            source: r.shotSource || "RIVAL SHOT",
            life: 3.2,
            dead: false,
          });
        }
      } else {
        r.fireCd = 0.25;
      }
    }
    if (Math.abs(wrapDelta(ship.x - r.x)) < 24 && Math.abs(ship.y - r.y) < 13 && ship.invuln <= 0) {
      damagePlayer(r.ramSource || "RIVAL RAM");
    }
  }

  function fireAimed(x, y, speed, kind = "orb", gravity = 0, life = 3.3, source = "SAUCER SHOT") {
    const ship = s.ship;
    const dx = wrapDelta(ship.x - x);
    const dy = ship.y - y;
    const dist = Math.hypot(dx, dy) || 1;
    s.enemyBullets.push({
      x: wrapX(x),
      y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      gravity,
      kind,
      source,
      life,
      dead: false,
    });
  }

  function updateEnemyBullets(dt) {
    const ship = s.ship;
    for (const b of s.enemyBullets) {
      if (b.dead) continue;
      b.life -= dt;
      b.vy += (b.gravity || 0) * dt;
      b.x = wrapX(b.x + b.vx * dt);
      b.y += b.vy * dt;
      if (b.life <= 0 || b.y > H + 12 || b.y < -30) {
        b.dead = true;
        continue;
      }
      if (b.kind === "bomb") {
        const gy = groundYAt(s.level, b.x);
        if (b.y >= gy - 3) {
          b.dead = true;
          burst(b.x, gy - 4, "#ff8a5a", 12, 85);
          burst(b.x, gy - 4, "#ffdd55", 6, 60);
          if (Math.abs(wrapDelta(ship.x - b.x)) < 24 && ship.y > gy - 46 && ship.invuln <= 0) {
            damagePlayer("BOMBER BOMB");
            if (s.phase !== "play") return;
          }
          continue;
        }
      }
      if (obstacleAt(b.x, b.y, 0)) {
        b.dead = true;
        burst(b.x, b.y, "#ffcf5a", 3, 38);
        continue;
      }
      if (Math.abs(wrapDelta(ship.x - b.x)) < SHIP_RADIUS + 1 && Math.abs(ship.y - b.y) < SHIP_RADIUS + 1) {
        b.dead = true;
        if (ship.invuln <= 0) {
          burst(b.x, b.y, b.kind === "bomb" ? "#ff8a5a" : b.kind === "rival" ? "#ffd166" : "#ff6b8a", 8, 65);
          damagePlayer(b.source || (b.kind === "rival" ? "RIVAL SHOT" : "SAUCER SHOT"));
          if (s.phase !== "play") return;
        }
      }
    }
    s.enemyBullets = s.enemyBullets.filter((b) => !b.dead);
  }

  function respawnEnemy(e) {
    e.alive = true;
    e.hp = e.maxHp;
    e.hitFlash = 0;
    e.x = wrapX(s.ship.x + (s.rng.next() < 0.5 ? 1 : -1) * (190 + s.rng.next() * 90));
    e.baseY = 54 + s.rng.next() * 86;
    e.y = e.baseY;
    e.dir = s.rng.next() < 0.5 ? 1 : -1;
    const baseSpeed =
      e.kind === "drone" ? 46 :
      e.kind === "saucer" ? 44 :
      e.kind === "wisp" ? 62 :
      e.kind === "stinger" ? 68 :
      e.kind === "sentinel" ? 30 : 58;
    e.speed = baseSpeed + s.rng.next() * 12;
    e.phase = s.rng.next() * 6;
    if (e.kind === "saucer") e.fireCd = (1.2 + s.rng.next() * 0.8) / s.tuning.pressureMul;
    if (e.kind === "bomber") e.dropCd = (1.2 + s.rng.next() * 0.4) / s.tuning.pressureMul;
    if (e.kind === "wisp" || e.kind === "stinger") e.fireCd = (1.4 + s.rng.next() * 0.7) / s.tuning.pressureMul;
    if (e.kind === "sentinel") e.fireCd = (1.1 + s.rng.next() * 0.6) / s.tuning.pressureMul;
  }

  function updateEnemies(dt, cfg) {
    const ship = s.ship;
    const press = s.tuning.pressureMul;
    for (const e of s.enemies) {
      if (!e.alive) {
        if (e.kind !== "turret" && e.respawn > 0) {
          e.respawn -= dt;
          if (e.respawn <= 0) respawnEnemy(e);
        }
        continue;
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.kind === "drone") {
        e.x = wrapX(e.x + e.dir * e.speed * press * dt);
        e.y = e.baseY + Math.sin(s.time * 1.7 + e.phase) * 17;
        if (Math.abs(wrapDelta(ship.x - e.x)) < 13 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer("DRONE COLLISION");
          if (s.phase !== "play") return;
          e.dir *= -1;
          e.x = wrapX(e.x + e.dir * 34);
        }
      } else if (e.kind === "saucer") {
        e.x = wrapX(e.x + e.dir * e.speed * press * dt);
        e.y = e.baseY + Math.sin(s.time * 1.25 + e.phase) * 11;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && Math.abs(wrapDelta(ship.x - e.x)) < 250) {
          e.fireCd = (1.75 + s.rng.next() * 0.7) / press;
          fireAimed(e.x, e.y + 7, 86 * press, "orb");
        }
        if (Math.abs(wrapDelta(ship.x - e.x)) < 16 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer("SAUCER COLLISION");
          if (s.phase !== "play") return;
          e.dir *= -1;
        }
      } else if (e.kind === "wisp" || e.kind === "stinger") {
        const isStinger = e.kind === "stinger";
        const spd = e.speed * press * (isStinger ? 1.2 : 1);
        e.x = wrapX(e.x + e.dir * spd * dt);
        const wob = isStinger ? 2.9 : 2.4;
        e.y = e.baseY + Math.sin(s.time * wob + e.phase) * (isStinger ? 26 : 22) + Math.sin(s.time * 5.1 + e.phase) * 5;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && Math.abs(wrapDelta(ship.x - e.x)) < 220) {
          e.fireCd = ((isStinger ? 1.85 : 2.15) + s.rng.next() * 0.6) / press;
          fireAimed(e.x, e.y + 4, (isStinger ? 102 : 94) * press, "orb", 0, 3.3, isStinger ? "STINGER SHOT" : undefined);
        }
        if (Math.abs(wrapDelta(ship.x - e.x)) < 12 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer(isStinger ? "STINGER COLLISION" : "WISP COLLISION");
          if (s.phase !== "play") return;
          burst(e.x, e.y, isStinger ? "#b58cff" : "#b8f6ff", 8, 70);
          e.dir *= -1;
        }
      } else if (e.kind === "sentinel") {
        e.x = wrapX(e.x + e.dir * e.speed * press * 0.7 * dt);
        e.y = e.baseY + Math.sin(s.time * 0.85 + e.phase) * 10;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && Math.abs(wrapDelta(ship.x - e.x)) < 250) {
          e.fireCd = (1.75 + s.rng.next() * 0.55) / press;
          const dxS = wrapDelta(ship.x - e.x);
          const dyS = ship.y - (e.y + 5);
          const distS = Math.hypot(dxS, dyS) || 1;
          const spS = 88 * press;
          for (const off of [-0.13, 0.13]) {
            const a = Math.atan2(dyS, dxS) + off;
            s.enemyBullets.push({
              x: e.x,
              y: e.y + 5,
              vx: Math.cos(a) * spS,
              vy: Math.sin(a) * spS,
              gravity: 0,
              kind: "orb",
              source: "SENTINEL SHOT",
              life: 3.2,
              dead: false,
            });
          }
        }
        if (Math.abs(wrapDelta(ship.x - e.x)) < 18 && Math.abs(ship.y - e.y) < 11 && ship.invuln <= 0) {
          damagePlayer("SENTINEL COLLISION");
          if (s.phase !== "play") return;
          e.dir *= -1;
        }
      } else if (e.kind === "bomber") {
        e.x = wrapX(e.x + e.dir * e.speed * press * dt);
        e.y = e.baseY + Math.sin(s.time * 0.9 + e.phase) * 7;
        e.dropCd -= dt;
        if (e.dropCd <= 0 && Math.abs(wrapDelta(ship.x - e.x)) < 195) {
          e.dropCd = (2.0 + s.rng.next() * 0.8) / press;
          s.enemyBullets.push({
            x: e.x,
            y: e.y + 8,
            vx: e.dir * 8,
            vy: 30 * press,
            gravity: 85 * press,
            kind: "bomb",
            source: "BOMBER BOMB",
            life: 5,
            dead: false,
          });
        }
        if (Math.abs(wrapDelta(ship.x - e.x)) < 17 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer("BOMBER COLLISION");
          if (s.phase !== "play") return;
          e.dir *= -1;
        }
      } else if (e.kind === "turret") {
        const gy = groundYAt(s.level, e.x);
        e.y = gy - 10;
        const dxT = wrapDelta(ship.x - e.x);
        const dyT = ship.y - (gy - 11);
        e.barrel = Math.atan2(dyT, dxT);
        e.fireCd -= dt;
        if (e.fireCd <= 0 && Math.abs(dxT) < 245) {
          e.fireCd = (2.05 + s.rng.next() * 0.55) / press;
          const dist = Math.hypot(dxT, dyT) || 1;
          const sp = 82 * press;
          s.enemyBullets.push({
            x: e.x,
            y: gy - 12,
            vx: (dxT / dist) * sp,
            vy: (dyT / dist) * sp,
            gravity: 0,
            kind: "orb",
            source: "TURRET SHOT",
            life: 3.2,
            dead: false,
          });
        }
      }
    }
  }

  function updateBoss(dt) {
    const boss = s.boss;
    if (!boss || boss.dead) return;
    const ship = s.ship;
    const press = s.tuning.pressureMul;
    boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    for (const w of boss.weak) w.flash = Math.max(0, w.flash - dt);
    if (boss.maxPhase > 1) {
      const frac = Math.max(0, boss.hp / boss.maxHp);
      const nextPhase = Math.max(
        1,
        Math.min(boss.maxPhase, 1 + Math.floor((1 - frac) * boss.maxPhase)),
      );
      if (nextPhase > boss.phase) {
        boss.phase = nextPhase;
        const pal = bossPalette(boss.theme);
        burst(boss.x, boss.y, pal.glowA, 18, 120);
        burst(boss.x, boss.y, pal.podHi, 12, 95);
        setFlash(`${boss.name} PHASE ${boss.phase}`, 1.2);
        boss.fireCd = Math.min(boss.fireCd, 0.45);
      }
    }
    const phase = boss.phase;
    boss.x = wrapX(boss.x + boss.dir * 34 * press * (1 + 0.16 * (phase - 1)) * dt);
    boss.y = 72 + Math.sin(s.time * (0.75 + 0.18 * (phase - 1))) * 12;
    boss.fireCd -= dt;
    if (boss.fireCd <= 0) {
      const bx = boss.x;
      const by = boss.y + 10;
      const sp = 84 * press;
      if (boss.maxPhase > 1 && phase >= 3) {
        boss.fireCd = (1.05 + s.rng.next() * 0.25) / press;
        const aim = Math.atan2(ship.y - by, wrapDelta(ship.x - bx));
        for (let k = 0; k < 10; k += 1) {
          const a = aim + (k / 10) * Math.PI * 2;
          s.enemyBullets.push({
            x: bx,
            y: by,
            vx: Math.cos(a) * sp * 0.92,
            vy: Math.sin(a) * sp * 0.92,
            gravity: 0,
            kind: "orb",
            source: "BOSS SHOT",
            life: 3.6,
            dead: false,
          });
        }
      } else {
        boss.fireCd = ((boss.maxPhase > 1 && phase === 2 ? 1.2 : 1.5) + s.rng.next() * 0.35) / press;
        const base = Math.atan2(ship.y - by, wrapDelta(ship.x - bx));
        const fan = boss.maxPhase > 1 && phase === 2 ? [-0.32, -0.16, 0, 0.16, 0.32] : [-0.24, 0, 0.24];
        for (const off of fan) {
          const a = base + off;
          s.enemyBullets.push({
            x: bx,
            y: by,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            gravity: 0,
            kind: "orb",
            source: "BOSS SHOT",
            life: 3.4,
            dead: false,
          });
        }
      }
    }
    boss.spawnCd -= dt;
    if (boss.spawnCd <= 0) {
      boss.spawnCd = ((boss.maxPhase > 1 && phase >= 2 ? 4.8 : 6.5) + s.rng.next() * 1.5) / press;
      const active = s.enemies.filter((e) => e.alive && e.kind !== "turret").length;
      if (active < 6) {
        let kind = s.rng.chance(0.5) ? "drone" : "saucer";
        if (boss.theme === "obsidian" && phase >= 2) {
          kind = s.rng.chance(0.5) ? "sentinel" : "stinger";
        } else if (boss.theme === "storm") {
          kind = s.rng.chance(0.5) ? "stinger" : "drone";
        }
        const e = createEnemy(
          {
            kind,
            x: wrapX(boss.x + (s.rng.next() - 0.5) * 50),
            baseY: 60 + s.rng.next() * 48,
            speed: (kind === "sentinel" ? 32 : 48) + s.rng.next() * 12,
            phase: s.rng.next() * 6,
          },
          s.enemies.length
        );
        s.enemies.push(e);
        burst(e.x, e.baseY, bossPalette(boss.theme).glowA, 5, 45);
      }
    }
    if (
      Math.abs(wrapDelta(ship.x - boss.x)) < 29 &&
      Math.abs(ship.y - boss.y) < 14 &&
      ship.invuln <= 0
    ) {
      damagePlayer("BOSS RAM");
    }
  }

  function collectPickup(p) {
    p.taken = true;
    const ship = s.ship;
    const bonus = s.tuning.bonusMul;
    let label = "";
    let color = "#ffdd55";
    switch (p.type) {
      case "rapid": {
        s.effects.rapid = EFFECT_DURATIONS.rapid * bonus;
        const gained = addScore(50, bonus);
        label = `RAPID BLASTERS +${gained}`;
        color = "#ffcf5a";
        break;
      }
      case "fuel": {
        s.fuel = Math.min(MAX_FUEL, s.fuel + 35 * bonus);
        const gained = addScore(50, bonus);
        label = `FUEL CANISTER +${gained}`;
        color = "#69f0ae";
        break;
      }
      case "shield": {
        s.effects.shield = EFFECT_DURATIONS.shield * bonus;
        const gained = addScore(50, bonus);
        label = `SHIP SHIELD +${gained}`;
        color = "#6bd5ff";
        break;
      }
      case "repair": {
        if (s.lives < 3) {
          s.lives += 1;
          label = "HULL REPAIRED +1 LIFE";
        } else {
          const gained = addScore(300, bonus);
          s.fuel = Math.min(MAX_FUEL, s.fuel + 15 * bonus);
          label = `FULL HULL +${gained}`;
        }
        color = "#ff8fb0";
        break;
      }
      case "double": {
        s.effects.double = EFFECT_DURATIONS.double * bonus;
        const gained = addScore(50, bonus);
        label = `SCORE X2 +${gained}`;
        color = "#c7a6ff";
        break;
      }
      default:
        label = "SUPPLY CRATE";
        break;
    }
    burst(p.x, p.y, color, 12, 75);
    burst(p.x, p.y, "#ffffff", 5, 55);
    burst(ship.x, ship.y, color, 4, 40);
    setFlash(label, 1.0);
  }

  function updateLightning(dt) {
    const cfg = LEVELS[s.level - 1];
    if (!cfg.storm) return;
    const ship = s.ship;
    const press = s.tuning.pressureMul;
    if (!s.lightning) {
      s.stormTimer -= dt;
      if (s.stormTimer <= 0) {
        s.lightning = {
          x: Math.floor(s.rng.next() * WORLD_W),
          timer: 0.95,
          struck: false,
          strike: 0,
        };
        s.stormTimer = (4.2 + s.rng.next() * 2.2) / press;
      }
      return;
    }
    const L = s.lightning;
    if (!L.struck) {
      L.timer -= dt;
      if (L.timer <= 0) {
        L.struck = true;
        L.strike = 0.3;
        const gy = groundYAt(s.level, L.x);
        burst(L.x, gy - 8, "#cfe6ff", 16, 110);
        burst(L.x, gy - 8, "#ffe27a", 8, 80);
        if (Math.abs(wrapDelta(ship.x - L.x)) < 15 && ship.invuln <= 0) {
          damagePlayer("LIGHTNING STRIKE");
        }
      }
    } else {
      L.strike -= dt;
      if (L.strike <= 0) s.lightning = null;
    }
  }

  function hitAnySkip(input) {
    if (!input || typeof input.hit !== "function") return false;
    return (
      input.hit(BUTTON_BITS.A) ||
      input.hit(BUTTON_BITS.B) ||
      input.hit(BUTTON_BITS.X) ||
      input.hit(BUTTON_BITS.Y)
    );
  }

  function updatePlaying(input, dt) {
    s.time += dt;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);

    if (s.phase === "hit" || s.phase === "dying") {
      const b = s.beat;
      if (b) {
        b.timer = Math.max(0, b.timer - dt);
        b.elapsed = b.total - b.timer;
      }
      updateParticles(dt);
      if (b && b.timer <= 0) {
        if (s.phase === "hit") respawnShip();
        else finishOver();
      }
      return;
    }

    if (
      s.phase === "clear" ||
      s.phase === "worldclear" ||
      s.phase === "campaignclear"
    ) {
      const b = s.beat;
      if (b) {
        b.timer = Math.max(0, b.timer - dt);
        b.elapsed = b.total - b.timer;
      }
      updateParticles(dt);
      const delay = s.phase === "campaignclear" ? CAMPAIGN_SKIP_DELAY : STAGE_SKIP_DELAY;
      const elapsed = b ? b.elapsed : 999;
      const skip = elapsed >= delay && hitAnySkip(input);
      if ((b && b.timer <= 0) || skip) {
        if (s.phase === "campaignclear") {
          finishCampaign();
        } else {
          setupLevel(s.level + 1, true);
        }
      }
      return;
    }

    if (s.phase === "intro") {
      s.introTimer = Math.max(0, s.introTimer - dt);
      updateParticles(dt);
      if (s.introTimer <= 0) s.phase = "play";
      return;
    }
    if (s.phase !== "play") return;

    const cfg = LEVELS[s.level - 1];
    const ship = s.ship;
    const bonus = s.tuning.bonusMul;
    s.runTime += dt;
    s.fuel -= cfg.fuelRate * dt;

    if (s.tutorialTimer > 0) s.tutorialTimer = Math.max(0, s.tutorialTimer - dt);

    for (const key of Object.keys(s.effects)) {
      if (s.effects[key] > 0) s.effects[key] = Math.max(0, s.effects[key] - dt);
    }
    ship.invuln = Math.max(0, ship.invuln - dt);
    ship.fireCd = Math.max(0, ship.fireCd - dt);
    ship.flipLock = Math.max(0, ship.flipLock - dt);
    ship.boostCd = Math.max(0, ship.boostCd - dt);
    ship.pulseCd = Math.max(0, ship.pulseCd - dt);
    if (ship.boostTimer > 0) {
      ship.boostTimer = Math.max(0, ship.boostTimer - dt);
    }
    if (ship.pulseTimer > 0) {
      ship.pulseTimer = Math.max(0, ship.pulseTimer - dt);
    }
    if (s.pulseFx > 0) s.pulseFx = Math.max(0, s.pulseFx - dt);

    const dx = typeof input?.axisX === "function" ? input.axisX() : 0;
    const dy = typeof input?.axisY === "function" ? input.axisY() : 0;
    const hitB = typeof input?.hit === "function" ? input.hit(BUTTON_BITS.B) : false;
    const hitX = typeof input?.hit === "function" ? input.hit(BUTTON_BITS.X) : false;
    const hitY = typeof input?.hit === "function" ? input.hit(BUTTON_BITS.Y) : false;
    const fireHeld = typeof input?.down === "function" ? input.down(BUTTON_BITS.A) : false;
    const fireHit = typeof input?.hit === "function" ? input.hit(BUTTON_BITS.A) : false;
    const ax = clamp(Number(dx) || 0, -1, 1);
    const ay = clamp(Number(dy) || 0, -1, 1);

    // X = BOOST, the World 2+ mastery verb (safe tool, never required).
    if (hitX && cfg.world >= 2 && ship.boostCd <= 0 && ship.boostTimer <= 0) {
      ship.boostTimer = BOOST_TIME;
      ship.boostCd = BOOST_COOLDOWN;
      ship.invuln = Math.max(ship.invuln, BOOST_TIME + 0.12);
      ship.vx = ship.facing * BOOST_SPEED;
      ship.vy *= 0.4;
      s.boostedOnce = true;
      s.tutorialDone = true;
      burst(ship.x - ship.facing * 10, ship.y, "#8ff2ff", 10, 95);
      burst(ship.x - ship.facing * 10, ship.y, "#ffffff", 5, 65);
      setFlash("BOOST!", 0.6);
    }
    // Y = NOVA PULSE, the World 3+ mastery verb: clears nearby shots, chips
    // nearby foes and grants a short ward. Optional; D-pad + A still clears.
    if (hitY && cfg.world >= 3 && ship.pulseCd <= 0 && ship.pulseTimer <= 0) {
      ship.pulseTimer = PULSE_TIME;
      ship.pulseCd = PULSE_COOLDOWN;
      ship.invuln = Math.max(ship.invuln, PULSE_TIME + 0.15);
      s.pulseFx = PULSE_TIME * 1.1;
      s.tutorialDone = true;
      burst(ship.x, ship.y, "#b58cff", 12, 100);
      burst(ship.x, ship.y, "#7df0ff", 8, 75);
      burst(ship.x, ship.y, "#ffffff", 5, 55);
      s.enemyBullets = s.enemyBullets.filter(
        (b) => Math.hypot(wrapDelta(b.x - ship.x), b.y - ship.y) > PULSE_RADIUS,
      );
      for (const e of s.enemies) {
        if (!e.alive) continue;
        const ey = e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y;
        if (Math.hypot(wrapDelta(e.x - ship.x), ey - ship.y) <= PULSE_RADIUS) {
          damageEnemy(e, 2);
        }
      }
      if (s.rival && s.rival.alive && Math.hypot(wrapDelta(s.rival.x - ship.x), s.rival.y - ship.y) <= PULSE_RADIUS) {
        s.rival.hp -= 2;
        s.rival.hitFlash = 0.12;
        if (s.rival.hp <= 0) killRival();
      }
      if (s.phase === "play" && s.boss && !s.boss.dead && Math.hypot(wrapDelta(s.boss.x - ship.x), s.boss.y - ship.y) <= PULSE_RADIUS + 8) {
        s.boss.hp = Math.max(0, s.boss.hp - 2);
        s.boss.hitFlash = 0.1;
        if (s.boss.hp <= 0) killBoss();
      }
      if (s.phase !== "play") return;
      setFlash("NOVA PULSE!", 0.65);
    }
    const boosting = ship.boostTimer > 0;

    // B flips facing and momentum for a fast turnaround.
    if (hitB && !boosting) {
      ship.facing = -ship.facing;
      ship.vx = -ship.vx * 0.75;
      ship.flipLock = 0.16;
      ship.fireCd = Math.max(ship.fireCd, 0.05);
    }
    if (ax !== 0 && ship.flipLock <= 0 && !boosting) ship.facing = ax > 0 ? 1 : -1;

    const targetVx = boosting ? ship.facing * BOOST_SPEED : ax * 134;
    const targetVy = boosting ? ay * 60 : ay * 94;
    const accelX = boosting ? 1500 : ax !== 0 ? 620 : 430;
    const accelY = ay !== 0 ? 620 : 460;
    if (ship.vx < targetVx) ship.vx = Math.min(targetVx, ship.vx + accelX * dt);
    else if (ship.vx > targetVx) ship.vx = Math.max(targetVx, ship.vx - accelX * dt);
    if (ship.vy < targetVy) ship.vy = Math.min(targetVy, ship.vy + accelY * dt);
    else if (ship.vy > targetVy) ship.vy = Math.max(targetVy, ship.vy - accelY * dt);

    ship.x = wrapX(ship.x + ship.vx * dt);
    const floor = groundYAt(s.level, ship.x) - 9;
    ship.y += ship.vy * dt;
    if (ship.y < CEILING) {
      ship.y = CEILING;
      ship.vy = Math.max(0, ship.vy);
    }
    if (ship.y > floor) {
      ship.y = floor;
      ship.vy = Math.min(0, ship.vy);
    }
    ship.thrust = ax !== 0 || ay !== 0 || boosting ? 1 : 0;

    if (obstacleAt(ship.x, ship.y, 6) && ship.invuln <= 0) {
      damagePlayer("OBSTACLE IMPACT");
      if (s.phase !== "play") return;
    }

    // Engine exhaust particles.
    if ((ship.thrust || boosting) && s.rng.chance(boosting ? 0.95 : 0.55)) {
      s.particles.push({
        x: wrapX(ship.x - ship.facing * 9),
        y: ship.y + (s.rng.next() - 0.5) * 3,
        vx: -ship.facing * (boosting ? 90 : 25 + s.rng.next() * 25),
        vy: ship.vy * 0.25 + (s.rng.next() - 0.5) * 16,
        life: boosting ? 0.3 : 0.22,
        maxLife: boosting ? 0.3 : 0.22,
        color: boosting ? (s.rng.chance(0.5) ? "#8ff2ff" : "#ffffff") : s.rng.chance(0.5) ? "#ffb347" : "#ff7a3d",
        size: 2,
      });
    }

    // Fire forward.
    if ((fireHeld || fireHit) && ship.fireCd <= 0) {
      ship.fireCd = s.effects.rapid > 0 ? 0.09 : 0.17;
      s.bullets.push({
        x: wrapX(ship.x + ship.facing * 13),
        y: ship.y,
        vx: ship.facing * (s.effects.rapid > 0 ? 340 : 315),
        life: 1.3,
        dead: false,
      });
    }

    // Player bullets.
    for (const b of s.bullets) {
      if (b.dead) continue;
      b.x = wrapX(b.x + b.vx * dt);
      b.life -= dt;
      if (b.life <= 0) {
        b.dead = true;
        continue;
      }
      if (s.obstacles.length > 0 && obstacleAt(b.x, b.y, 0)) {
        b.dead = true;
        burst(b.x, b.y, "#ffcf5a", 3, 36);
        continue;
      }
      if (s.boss && !s.boss.dead && hitBoss(b)) {
        b.dead = true;
        if (s.phase !== "play") return;
        continue;
      }
      if (s.rival && s.rival.alive && hitRival(b)) {
        b.dead = true;
        if (s.phase !== "play") return;
        continue;
      }
      for (const e of s.enemies) {
        if (!e.alive) continue;
        const ey = e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y;
        const rx = e.kind === "turret" ? 9 : 11;
        const ry = e.kind === "turret" ? 12 : 9;
        if (Math.abs(wrapDelta(b.x - e.x)) < rx && Math.abs(b.y - ey) < ry) {
          b.dead = true;
          damageEnemy(e, 1);
          break;
        }
      }
    }
    s.bullets = s.bullets.filter((b) => !b.dead);
    if (s.phase !== "play") return;

    // Boost ram: scatter enemies while the boost field is active.
    if (boosting) {
      for (const e of s.enemies) {
        if (!e.alive) continue;
        const ey = e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y;
        if (Math.abs(wrapDelta(ship.x - e.x)) < 17 && Math.abs(ship.y - ey) < 13) {
          damageEnemy(e, 1);
        }
      }
    }

    // Enemies and hazards.
    updateEnemies(dt, cfg);
    if (s.phase !== "play") return;
    updateBoss(dt);
    if (s.phase !== "play") return;
    updateRival(dt);
    if (s.phase !== "play") return;
    updateEnemyBullets(dt);
    if (s.phase !== "play") return;
    updateLightning(dt);
    if (s.phase !== "play") return;

    // Explorer pickup.
    if (s.carried < 0) {
      for (let i = 0; i < s.explorers.length; i++) {
        const ex = s.explorers[i];
        if (ex.state !== "waiting") continue;
        const gy = groundYAt(s.level, ex.x);
        const adx = Math.abs(wrapDelta(ship.x - ex.x));
        if (adx < 17 && ship.y > gy - 40 && ship.y < gy + 8) {
          ex.state = "carried";
          s.carried = i;
          const gained = addScore(100, bonus);
          setFlash(`EXPLORER ABOARD +${gained}`, 0.9);
          burst(ex.x, gy - 14, "#ffcf5a", 7, 50);
          break;
        }
      }
    }

    // Drop at landing pad.
    if (s.carried >= 0) {
      const padY = groundYAt(s.level, PAD_X);
      const adx = Math.abs(wrapDelta(ship.x - PAD_X));
      if (adx < 29 && ship.y > padY - 52 && ship.y < padY + 6) {
        const ex = s.explorers[s.carried];
        if (ex) ex.state = "rescued";
        s.carried = -1;
        s.rescued += 1;
        s.runRescuedTotal += 1;
        const gained = addScore(500, bonus);
        s.fuel = Math.min(MAX_FUEL, s.fuel + 15 * bonus);
        burst(PAD_X, padY - 12, "#69f0ae", 12, 70);
        burst(PAD_X, padY - 12, "#ffffff", 5, 45);
        setFlash(`RESCUED! +${gained}`, 1.2);
        if (stageObjectivesDone()) {
          finishLevel();
          return;
        }
        if (s.rescued >= s.explorers.length) {
          if (cfg.rival && !s.rivalDead) {
            setFlash(`${cfg.rematch ? "ARC ACE REMATCH" : cfg.rivalName || "RIVAL"} STILL FLYING`, 1.3);
          }
          if (bossRequired(cfg) && !s.bossKilled) {
            setFlash(`DESTROY THE ${cfg.bossName || "BOSS"}`, 1.3);
          }
        }
      }
    }

    // Pickups.
    for (const p of s.pickups) {
      if (p.taken) continue;
      p.y = p.baseY + Math.sin(s.time * 2.4 + p.phase) * 3;
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.taken = true;
          continue;
        }
      }
      if (Math.abs(wrapDelta(ship.x - p.x)) < 15 && Math.abs(ship.y - p.y) < 14) {
        collectPickup(p);
      }
    }
    s.pickups = s.pickups.filter((p) => !p.taken);

    updateParticles(dt);

    // Fuel check.
    if (s.fuel <= 0) {
      s.fuel = 0;
      damagePlayer("OUT OF FUEL");
    }
  }

  function update(input, dt) {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (s.mode === "title") {
      s.titleTime += d;
      s.time += d;
      if (input && typeof input.hit === "function") {
        const hitLeft = input.hit(BUTTON_BITS.LEFT);
        const hitRight = input.hit(BUTTON_BITS.RIGHT);
        const hitUp = input.hit(BUTTON_BITS.UP);
        const hitDown = input.hit(BUTTON_BITS.DOWN);
        if (hitLeft) stepTitleTier(-1);
        else if (hitRight) stepTitleTier(1);
        if (hitUp || hitDown) {
          if (s.restoredCheckpoint) toggleTitleChoice();
          else stepTitleTier(hitUp ? -1 : 1);
        }
        if (input.hit(BUTTON_BITS.X) || input.hit(BUTTON_BITS.Y)) toggleTitleChoice();
      }
      return;
    }
    if (s.mode !== "playing") return;
    updatePlaying(input || {}, d);
  }

  // -------------------------------------------------------------------------
  // Rendering helpers
  // -------------------------------------------------------------------------

  function drawShipSprite(ctx, sx, sy, facing, thrusting) {
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    ctx.scale(facing, 1);
    // shadow/underside
    box(ctx, -10, 2, 21, 4, "#31465c");
    // hull
    box(ctx, -8, -4, 15, 8, "#d9e6f2");
    box(ctx, -8, 2, 15, 2, "#9fb4c7");
    // nose
    box(ctx, 6, -2, 5, 4, "#ff5a4d");
    box(ctx, 9, -1, 2, 2, "#ffcf5a");
    // cockpit
    box(ctx, -2, -5, 4, 3, "#49c6e5");
    // wings
    box(ctx, -5, -8, 8, 3, "#7c95ab");
    box(ctx, -5, 5, 8, 3, "#7c95ab");
    // tail
    box(ctx, -10, -6, 3, 5, "#ffb347");
    box(ctx, -11, -2, 3, 4, "#ffb347");
    if (thrusting) {
      box(ctx, -14, -2, 3, 4, "#ff8a3d");
      box(ctx, -13, -1, 2, 2, "#ffe27a");
    }
    // detail light
    box(ctx, -6, -3, 2, 2, "#ffffff");
    ctx.restore();
  }

  function drawShip(ctx, sx, sy, facing, isCarried) {
    const boosting = s.ship.boostTimer > 0;
    const thrusting = s.ship.thrust || boosting || s.mode === "won" || s.mode === "over";
    drawShipSprite(ctx, sx, sy, facing, thrusting);
    if (boosting) {
      const ext = 12 + (Math.floor(s.time * 30) % 3) * 4;
      box(ctx, sx - facing * 12 - (facing > 0 ? 0 : ext), sy - 2, ext, 4, "#8ff2ff");
      box(ctx, sx - facing * 12 - (facing > 0 ? 4 : ext - 4), sy - 1, Math.max(4, ext - 6), 2, "#ffffff");
      box(ctx, sx - 19, sy - 9, 3, 2, "#b8f6ff");
      box(ctx, sx + 16, sy - 9, 3, 2, "#b8f6ff");
      box(ctx, sx - 19, sy + 7, 3, 2, "#b8f6ff");
      box(ctx, sx + 16, sy + 7, 3, 2, "#b8f6ff");
    }
    if (s.effects.shield > 0) {
      const pulse = Math.floor(s.time * 8) % 2 === 0;
      const c = pulse ? "#6bd5ff" : "#c9f2ff";
      box(ctx, sx - 16, sy - 9, 4, 4, c);
      box(ctx, sx + 12, sy - 9, 4, 4, c);
      box(ctx, sx - 18, sy - 3, 3, 6, c);
      box(ctx, sx + 15, sy - 3, 3, 6, c);
      box(ctx, sx - 13, sy + 9, 5, 3, c);
      box(ctx, sx + 8, sy + 9, 5, 3, c);
      box(ctx, sx - 5, sy - 13, 10, 2, c);
      box(ctx, sx - 5, sy + 11, 10, 2, c);
    }
    if (isCarried) {
      const wob = Math.round(Math.sin(s.time * 9) * 1.5);
      box(ctx, sx - 3, sy + 12 + wob, 7, 8, "#e8a23a");
      box(ctx, sx - 2, sy + 9 + wob, 5, 4, "#ffe0b0");
      box(ctx, sx - 4, sy + 13 + wob, 2, 5, "#d9e6f2");
    }
  }

  function drawExplorer(ctx, x, y, phase, state, time) {
    const wave = state === "waiting" ? Math.round(Math.sin(time * 5 + phase) * 1.5) : 0;
    // legs
    box(ctx, x - 4, y - 5, 2, 5, "#5b3a29");
    box(ctx, x + 2, y - 5, 2, 5, "#5b3a29");
    // body jumpsuit
    box(ctx, x - 5, y - 13, 10, 8, "#e8a23a");
    box(ctx, x - 5, y - 13, 10, 2, "#ffcf5a");
    // arms waving
    box(ctx, x - 8, y - 18 + wave, 3, 6, "#f4c27a");
    box(ctx, x + 5, y - 16 - wave, 3, 6, "#f4c27a");
    // head
    box(ctx, x - 3, y - 20, 6, 6, "#ffe0b0");
    // cap
    box(ctx, x - 4, y - 21, 8, 2, "#d94c4c");
    box(ctx, x - 4, y - 19, 2, 2, "#d94c4c");
    // signal beacon
    if (state === "waiting") {
      const blink = Math.floor(time * 4) % 2 === 0;
      box(ctx, x - 1, y - 30, 2, 4, blink ? "#ffdd55" : "#b58a2a");
      box(ctx, x - 3, y - 28, 6, 2, blink ? "#ffdd55" : "#b58a2a");
    }
  }

  function drawDrone(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    box(ctx, x - 10, y - 8, 20, 2, "#7a2a56");
    box(ctx, x - 9, y - 5, 18, 3, flash ? "#ffffff" : "#d94c7a");
    box(ctx, x - 7, y + 3, 14, 2, flash ? "#ffd0e0" : "#d94c7a");
    box(ctx, x - 5, y - 2, 10, 6, flash ? "#ffe8f0" : "#5a1f45");
    box(ctx, x - 2, y, 4, 2, Math.floor(t * 8) % 2 === 0 ? "#ffdd55" : "#ff7a3d");
    box(ctx, x - 1, y, 2, 2, "#ff5a4d");
    box(ctx, x + 5, y - 8, 1, 5, "#c66a97");
  }

  function drawSaucer(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    // glow / beam
    if (Math.floor(t * 6) % 3 !== 0) {
      box(ctx, x - 5, y + 8, 10, 2, "#3e7d8f");
      box(ctx, x - 3, y + 10, 6, 2, "#2d5c6c");
    }
    // dome
    box(ctx, x - 5, y - 9, 10, 5, flash ? "#ffffff" : "#9fd4ff");
    box(ctx, x - 3, y - 8, 4, 2, "#d4f4ff");
    // saucer rim
    box(ctx, x - 13, y - 4, 26, 3, flash ? "#ffffff" : "#9aa8c7");
    box(ctx, x - 15, y - 1, 30, 5, flash ? "#ffffff" : "#5c6a8a");
    box(ctx, x - 11, y + 4, 22, 2, flash ? "#ffd0e0" : "#d94c7a");
    // running lights
    const blink = Math.floor(t * 7) % 2 === 0;
    box(ctx, x - 11, y + 1, 4, 2, blink ? "#ffdd55" : "#ff7a3d");
    box(ctx, x + 7, y + 1, 4, 2, blink ? "#ff7a3d" : "#ffdd55");
    box(ctx, x - 1, y + 1, 2, 3, "#49c6e5");
  }

  function drawBomber(ctx, x, y, t, hitFlash, dropCd) {
    const flash = hitFlash > 0;
    // twin engines
    box(ctx, x - 16, y - 4, 7, 6, flash ? "#ffe8e0" : "#5a2a2a");
    box(ctx, x + 9, y - 4, 7, 6, flash ? "#ffe8e0" : "#5a2a2a");
    box(ctx, x - 18, y - 3, 3, 4, Math.floor(t * 12) % 2 === 0 ? "#ffb347" : "#ff7a3d");
    box(ctx, x + 15, y - 3, 3, 4, Math.floor(t * 12) % 2 === 0 ? "#ff7a3d" : "#ffb347");
    // wings
    box(ctx, x - 14, y - 1, 28, 3, flash ? "#ffffff" : "#a34a3a");
    // hull
    box(ctx, x - 9, y - 7, 18, 9, flash ? "#ffffff" : "#7a3b3b");
    box(ctx, x - 7, y - 9, 10, 3, flash ? "#ffe8e0" : "#9a4a44");
    // cockpit
    box(ctx, x + 1, y - 6, 4, 3, "#ffcf5a");
    // belly bay
    box(ctx, x - 2, y + 2, 6, 3, "#3a1c1c");
    if (dropCd < 0.45) {
      box(ctx, x, y + 5, 2, 3, "#ffdd55");
    }
  }

  function drawTurret(ctx, x, gy, barrel, t, hitFlash) {
    const flash = hitFlash > 0;
    // base
    box(ctx, x - 9, gy - 5, 18, 5, flash ? "#ffffff" : "#3a3038");
    box(ctx, x - 7, gy - 9, 14, 4, flash ? "#ffe8e0" : "#6a5a62");
    box(ctx, x - 5, gy - 12, 10, 3, flash ? "#ffffff" : "#ffcf5a");
    // barrel pixels aimed at the ship
    const bx = x;
    const by = gy - 11;
    const a = Number.isFinite(barrel) ? barrel : 0;
    for (let k = 3; k <= 14; k += 2) {
      const px = bx + Math.cos(a) * k;
      const py = by + Math.sin(a) * k;
      box(ctx, px - 1, py - 1, 3, 3, k > 11 ? (Math.floor(t * 6) % 2 === 0 ? "#ffe27a" : "#ff8a3d") : "#c96a4d");
    }
    box(ctx, x - 2, gy - 13, 4, 4, "#ff5a4d");
  }

  function drawWisp(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    const pulse = Math.floor(t * 10) % 2 === 0;
    box(ctx, x - 6, y - 6, 12, 2, flash ? "#ffffff" : "#3d8fb0");
    box(ctx, x - 8, y - 2, 16, 4, flash ? "#ffffff" : pulse ? "#8ff2ff" : "#5fc8e8");
    box(ctx, x - 4, y + 2, 8, 2, flash ? "#ffffff" : "#2f6f8a");
    box(ctx, x - 3, y - 9, 6, 3, flash ? "#ffffff" : "#c9f4ff");
    box(ctx, x - 2, y - 3, 4, 4, pulse ? "#ffffff" : "#e8fbff");
    box(ctx, x - 1, y - 2, 2, 2, "#1a5c7a");
    box(ctx, x - 10, y - 1, 2, 2, "#b8f6ff");
    box(ctx, x + 8, y - 1, 2, 2, "#b8f6ff");
  }

  function drawStinger(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    const pulse = Math.floor(t * 11) % 2 === 0;
    // swept storm wings
    box(ctx, x - 13, y - 2, 26, 3, flash ? "#ffffff" : "#5a3e9c");
    box(ctx, x - 9, y - 6, 18, 4, flash ? "#ffffff" : "#8a6ad0");
    // body
    box(ctx, x - 5, y - 4, 10, 8, flash ? "#ffffff" : "#b58cff");
    box(ctx, x - 2, y - 2, 4, 5, pulse ? "#ffffff" : "#e0d4ff");
    // tail stinger
    box(ctx, x - 15, y - 1, 4, 2, flash ? "#ffffff" : "#7df0ff");
    box(ctx, x + 10, y - 1, 4, 2, "#ffdd55");
    box(ctx, x - 2, y + 4, 4, 3, "#3d2a70");
    // sparks
    if (pulse) {
      box(ctx, x - 16, y + 2, 3, 1, "#7df0ff");
      box(ctx, x + 13, y + 2, 3, 1, "#7df0ff");
    }
  }

  function drawSentinel(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    const pulse = Math.floor(t * 7) % 2 === 0;
    // armor shell
    box(ctx, x - 14, y - 7, 28, 14, flash ? "#ffffff" : "#3a2a30");
    box(ctx, x - 12, y - 10, 24, 4, flash ? "#ffffff" : "#7a5050");
    box(ctx, x - 10, y + 6, 20, 3, flash ? "#ffe8e0" : "#241a20");
    // plating
    box(ctx, x - 11, y - 5, 6, 9, flash ? "#ffe8e0" : "#5e404c");
    box(ctx, x + 5, y - 5, 6, 9, flash ? "#ffe8e0" : "#5e404c");
    // eye slit
    box(ctx, x - 4, y - 4, 8, 5, "#1a1014");
    box(ctx, x - 2, y - 3, 4, 3, pulse ? "#ffb347" : "#ff6b8a");
    box(ctx, x - 1, y - 2, 2, 1, "#ffffff");
    // side cannons
    box(ctx, x - 17, y - 2, 4, 4, "#8a5a68");
    box(ctx, x + 13, y - 2, 4, 4, "#8a5a68");
    // underlight
    box(ctx, x - 6, y + 3, 12, 2, pulse ? "#ff9a5c" : "#7a3a34");
  }

  function drawRival(ctx, r, sx, sy) {
    const flash = r.hitFlash > 0;
    const t = s.time;
    const eng = Math.floor(t * 16) % 2 === 0 ? 7 : 4;
    // Twin engines.
    box(ctx, sx - 24, sy - 3, eng, 6, "#ff7a3d");
    box(ctx, sx + 17, sy - 3, eng, 6, "#ff7a3d");
    box(ctx, sx - 26, sy - 2, 3, 4, "#ffe27a");
    box(ctx, sx + 23, sy - 2, 3, 4, "#ffe27a");
    // Swept wings.
    box(ctx, sx - 20, sy - 1, 40, 4, flash ? "#ffffff" : "#7a2a3e");
    box(ctx, sx - 14, sy - 6, 28, 5, flash ? "#ffffff" : "#a33a52");
    // Hull.
    box(ctx, sx - 11, sy - 5, 22, 10, flash ? "#ffffff" : "#c94a5c");
    box(ctx, sx - 7, sy - 9, 14, 5, flash ? "#ffffff" : "#e8a23a");
    // Nose and cockpit.
    box(ctx, sx + 9, sy - 2, 6, 4, "#ffd166");
    box(ctx, sx - 3, sy - 4, 6, 4, "#49c6e5");
    // Tail fin.
    box(ctx, sx - 14, sy - 8, 5, 6, flash ? "#ffffff" : "#ffd166");
    box(ctx, sx - 13, sy - 11, 3, 4, "#8ff2ff");
    // Markings.
    box(ctx, sx - 18, sy, 4, 2, "#8ff2ff");
    box(ctx, sx + 14, sy, 4, 2, "#8ff2ff");
  }

  function drawBoss(ctx, boss, sx, sy) {
    const flash = boss.hitFlash > 0;
    const alive = !boss.dead;
    const rime = boss.theme === "rime";
    const storm = boss.theme === "storm";
    const obsidian = boss.theme === "obsidian";
    const pal = bossPalette(boss.theme);
    // engine glow
    box(ctx, sx - 26, sy + 11, 8, 3, Math.floor(s.time * 10) % 2 === 0 ? pal.glowA : pal.glowB);
    box(ctx, sx + 18, sy + 11, 8, 3, Math.floor(s.time * 10) % 2 === 0 ? pal.glowB : pal.glowA);
    // side pylons
    box(ctx, sx - 31, sy - 3, 12, 7, flash ? "#ffffff" : pal.pylon);
    box(ctx, sx + 19, sy - 3, 12, 7, flash ? "#ffffff" : pal.pylon);
    // hull
    box(ctx, sx - 24, sy - 7, 48, 14, flash ? "#ffffff" : pal.hull);
    box(ctx, sx - 17, sy - 11, 34, 5, flash ? "#ffffff" : pal.hullMid);
    box(ctx, sx - 13, sy - 13, 26, 3, flash ? "#ffffff" : pal.hullTop);
    box(ctx, sx - 22, sy + 5, 44, 4, flash ? "#ffe8f0" : pal.dark);
    // plating lights
    const blink = Math.floor(s.time * 5) % 2 === 0;
    box(ctx, sx - 15, sy - 4, 3, 2, blink ? pal.glowA : pal.dark);
    box(ctx, sx + 12, sy - 4, 3, 2, blink ? pal.dark : pal.glowA);
    // central eye
    box(ctx, sx - 4, sy - 6, 8, 8, pal.dark);
    box(ctx, sx - 2, sy - 4, 4, 4, alive ? pal.eye : pal.eyeDim);
    box(ctx, sx - 1, sy - 3, 2, 2, alive ? pal.pupil : pal.pupilDim);
    // maw
    box(ctx, sx - 7, sy + 9, 14, 3, pal.dark);
    if (alive) box(ctx, sx - 3, sy + 10, 6, 2, pal.maw);
    if (rime) {
      // ice crystal spines along the crown
      box(ctx, sx - 24, sy - 15, 3, 7, pal.hullTop);
      box(ctx, sx + 21, sy - 15, 3, 7, pal.hullTop);
      box(ctx, sx - 16, sy - 17, 2, 5, pal.podHi);
      box(ctx, sx + 14, sy - 17, 2, 5, pal.podHi);
    } else if (storm) {
      // Stormcrown lightning horns.
      const horn = Math.floor(s.time * 9) % 2 === 0 ? pal.glowA : pal.glowB;
      box(ctx, sx - 26, sy - 14, 3, 8, pal.hullTop);
      box(ctx, sx + 23, sy - 14, 3, 8, pal.hullTop);
      box(ctx, sx - 22, sy - 19, 2, 5, horn);
      box(ctx, sx + 20, sy - 19, 2, 5, horn);
      box(ctx, sx - 10, sy - 16, 20, 3, pal.hullTop);
      box(ctx, sx - 3, sy - 20, 6, 4, horn);
    } else if (obsidian) {
      // Regent crown and phase halo (3 notches for its three phases).
      box(ctx, sx - 20, sy - 18, 40, 5, flash ? "#ffffff" : pal.hullTop);
      for (let k = -1; k <= 1; k += 1) {
        const lit = boss.maxPhase > 1 && boss.phase > k + 1;
        box(ctx, sx + k * 13 - 2, sy - 25, 4, 8, lit ? pal.glowB : pal.hullTop);
        box(ctx, sx + k * 13 - 1, sy - 27, 2, 3, lit ? "#ffffff" : pal.antennaTip);
      }
      box(ctx, sx - 30, sy + 2, 6, 4, pal.dark);
      box(ctx, sx + 24, sy + 2, 6, 4, pal.dark);
    }
    // weak point pods
    for (const w of boss.weak) {
      const wx = sx + w.dx;
      const wy = sy + w.dy;
      const wf = w.flash > 0;
      if (w.alive) {
        const pulse = Math.floor(s.time * 8) % 2 === 0;
        box(ctx, wx - 6, wy - 5, 12, 11, pal.dark);
        box(ctx, wx - 4, wy - 4, 8, 9, wf ? "#ffffff" : pulse ? pal.pod : pal.podHi);
        box(ctx, wx - 2, wy - 2, 4, 5, wf ? "#ffffff" : pal.podCore);
        box(ctx, wx - 1, wy - 1, 2, 2, "#ffffff");
      } else {
        box(ctx, wx - 6, wy - 5, 12, 11, pal.dark);
        box(ctx, wx - 4, wy - 4, 8, 9, pal.podDead);
        box(ctx, wx - 2, wy - 1, 4, 2, pal.podDeadDark);
        box(ctx, wx - 1, wy - 4, 2, 8, pal.podDeadDark);
      }
    }
    // antenna
    box(ctx, sx - 1, sy - 19, 2, 7, pal.antenna);
    box(ctx, sx - 3, sy - 21, 6, 3, blink ? pal.antennaTip : pal.maw);
  }

  function drawPickup(ctx, p, sx, sy) {
    if (p.life > 0 && p.life < 3 && Math.floor(s.time * 10) % 2 === 0) return;
    const info = PICKUP_COLORS[p.type] || PICKUP_COLORS.rapid;
    const pulse = Math.floor(s.time * 6) % 2 === 0;
    const bob = Math.round(sy);
    // floating marker and glow
    box(ctx, sx - 9, bob - 9, 18, 18, pulse ? info.edge : "#ffffff");
    box(ctx, sx - 8, bob - 8, 16, 16, info.body);
    box(ctx, sx - 6, bob - 6, 12, 12, "#0b1620");
    box(ctx, sx - 6, bob - 6, 12, 2, info.edge);
    box(ctx, sx - 8, bob - 6, 2, 12, info.body);
    box(ctx, sx + 6, bob - 6, 2, 12, info.body);
    drawText(ctx, info.glyph, sx, bob - 6, info.icon, 9, "center");
    // little thruster sparkle under crate
    box(ctx, sx - 1, bob + 11, 2, 3, pulse ? info.edge : info.body);
    box(ctx, sx - 4, bob + 14, 8, 1, info.body);
  }

  function drawTitleShip(ctx, t) {
    const shipX = 22 + ((t * 32) % 276);
    const shipY = 106 + Math.sin(t * 2.2) * 4;
    drawShipSprite(ctx, Math.round(shipX), Math.round(shipY), 1, true);
    if (Math.floor(t * 12) % 2 === 0) {
      box(ctx, shipX - 19, shipY - 3, 4, 4, "#ffb347");
      box(ctx, shipX - 16, shipY - 2, 2, 2, "#ffe27a");
    }
  }

  function drawBeaconTower(ctx, x, gy, t) {
    box(ctx, x - 10, gy - 16, 20, 16, "#2a2238");
    box(ctx, x - 8, gy - 26, 16, 10, "#3a3048");
    box(ctx, x - 3, gy - 44, 6, 18, "#4a3c5a");
    box(ctx, x - 6, gy - 49, 12, 5, "#5a4a6a");
    const pulse = Math.floor(t * 3) % 2 === 0;
    box(ctx, x - 4, gy - 43, 8, 4, pulse ? "#ffe27a" : "#ff9a4d");
    box(ctx, x + 5, gy - 42, 18, 2, pulse ? "#ffcf5a" : "#7a5a3a");
    box(ctx, x + 20, gy - 46, 12, 2, pulse ? "#ffcf5a" : "#7a5a3a");
    box(ctx, x + 30, gy - 50, 8, 2, pulse ? "#ffcf5a" : "#7a5a3a");
    box(ctx, x - 8, gy - 12, 4, 4, "#ffcf5a");
  }

  function renderTitle(ctx) {
    const t = s.titleTime;
    const bands = ["#0b1026", "#181638", "#352046", "#662e47", "#a34b49", "#d98452"];
    for (let i = 0; i < bands.length; i++) box(ctx, 0, i * 24, W, 25, bands[i]);

    // Stars.
    for (let i = 0; i < 32; i++) {
      const sx = (i * 97 + 13) % W;
      const sy = 4 + ((i * 37) % 62);
      if ((i + Math.floor(t * 1.5)) % 11 === 0) continue;
      box(ctx, sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, i % 3 === 0 ? "#ffe6b0" : "#b9c6e8");
    }
    // Setting sun over the frontier.
    drawPixelDisc(ctx, 242, 86, 31, "#ffd27a", "#ffe6a8");
    box(ctx, 206, 101, 72, 2, "#e8985a");
    box(ctx, 210, 106, 62, 2, "#d98452");

    // Distant mesas.
    for (let i = 0; i < 6; i++) {
      const mx = ((i * 74 + 8) % 360) - 24;
      const h = 16 + ((i * 7) % 14);
      box(ctx, mx, 144 - h, 58, h + 4, "#5a2a3e");
      box(ctx, mx + 10, 144 - h - 6, 32, 6, "#6e3548");
      box(ctx, mx + 10, 144 - h - 6, 32, 2, "#8a4554");
      box(ctx, mx + 18, 144 - h - 10, 12, 4, "#8a4554");
    }
    // Horizon strip.
    box(ctx, 0, 144, W, 16, "#3a2030");
    box(ctx, 0, 144, W, 2, "#b86543");
    box(ctx, 0, 146, W, 2, "#8a4a36");
    drawBeaconTower(ctx, 44, 146, t);
    drawTitleShip(ctx, t);

    // Title panel.
    box(ctx, 0, 158, W, 82, "#08121c");
    box(ctx, 0, 158, W, 2, "#31516b");
    box(ctx, 0, 238, W, 2, "#1c3246");

    // Badges and logo.
    drawPixelArt(ctx, TITLE_BADGE, TITLE_BADGE_PALETTE, 18, 16, 2);
    drawPixelArt(ctx, TITLE_BADGE, TITLE_BADGE_PALETTE, 270, 16, 2);
    const tcTop = titleCycleNow();
    if (tcTop > 1) {
      const tt = cycleTuning(tcTop);
      drawText(
        ctx,
        `CYCLE ${tcTop} ${tierLabelForCycle(tcTop)} // ENEMY x${fmtMul(tt.enemyHpMul)} BONUS x${fmtMul(tt.bonusMul)} SCORE x${fmtMul(tt.scoreMul)}`,
        160,
        5,
        "#ffcf5a",
        6,
        "center",
      );
    } else {
      drawText(ctx, "CINDER FRONTIER BEACON SERVICE // EASY C1", 160, 5, "#ffcf5a", 7, "center");
    }
    drawText(ctx, "FRONTIER", 162, 15, "#6b2638", 23, "center");
    drawText(ctx, "FRONTIER", 160, 13, "#fff3d6", 23, "center");
    drawText(ctx, "PATROL", 162, 39, "#8a2f2a", 25, "center");
    drawText(ctx, "PATROL", 160, 37, "#ffcf5a", 25, "center");
    drawText(ctx, "RANGER VEGA  //  FOUR-FRONTIER CAMPAIGN", 160, 70, "#ffe6b0", 8, "center");
    drawText(ctx, "SELECT TIER  < LEFT / RIGHT >", 160, 91, "#8fc9d8", 7, "center");

    // Four tier cards: Easy, Medium, Pro+, Ascend.
    const cardY = 160;
    const cardW = 74;
    const cardH = 36;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, s.progress);
      const cleared = s.progress.cleared.includes(key);
      const isSelected = key === s.selectedTier;
      const cx = 6 + i * 77;
      const bg = isSelected ? "#143044" : unlocked ? "#0a1a24" : "#080f16";
      const border = isSelected
        ? "#ffe27a"
        : unlocked
          ? cleared
            ? "#ffd166"
            : "#2f6b5a"
          : "#26313a";
      box(ctx, cx, cardY, cardW, cardH, bg);
      box(ctx, cx, cardY, cardW, 2, border);
      box(ctx, cx, cardY + cardH - 2, cardW, 2, border);
      box(ctx, cx, cardY, 2, cardH, border);
      box(ctx, cx + cardW - 2, cardY, 2, cardH, border);
      const nameColor = isSelected ? "#fff3b0" : unlocked ? "#c8f5ff" : "#5f7080";
      drawText(ctx, tier.name, cx + cardW / 2, cardY + 2, nameColor, 7, "center");
      if (key === "ascend") {
        drawText(
          ctx,
          unlocked ? "∞" : "×",
          cx + cardW / 2,
          cardY + 11,
          unlocked ? (isSelected ? "#ffe27a" : "#c8f5ff") : "#44515e",
          unlocked ? 10 : 9,
          "center",
        );
      } else {
        drawText(
          ctx,
          cleared ? "★" : "☆",
          cx + cardW / 2,
          cardY + 11,
          cleared ? "#ffd166" : unlocked ? "#7f96aa" : "#44515e",
          10,
          "center",
        );
      }
      let status = "LOCKED";
      let statusColor = "#5f7080";
      if (unlocked) {
        if (key === "ascend") {
          status = `BEST ${s.progress.highestAscend > 0 ? s.progress.highestAscend : "-"}`;
        } else {
          status = cleared ? "CLEARED" : "READY";
        }
        statusColor = isSelected ? "#ffe27a" : "#8fe3ff";
      }
      drawText(ctx, status, cx + cardW / 2, cardY + 21, statusColor, 6, "center");
      const tierCycle =
        key === "ascend" ? ascendStartCycle(s.progress) : standardTierCycle(key) || 1;
      drawText(
        ctx,
        `CYCLE ${tierCycle}`,
        cx + cardW / 2,
        cardY + 29,
        unlocked ? "#9fdfe8" : "#44515e",
        6,
        "center",
      );
    }

    const tc = titleCycleNow();
    const selLocked = !titleContinuesNow() && !isTierUnlocked(s.selectedTier, s.progress);
    drawText(
      ctx,
      `SELECTED ${tierLabelForCycle(tc)}  //  CYCLE ${tc}`,
      160,
      199,
      selLocked ? "#ff8a7a" : "#ffd166",
      7,
      "center",
    );

    const blink = Math.floor(t * 2.5) % 2 === 0;
    if (s.restoredCheckpoint) {
      const cp = s.restoredCheckpoint;
      const cpDef = LEVELS[cp.level - 1] || LEVELS[0];
      const cpCycle = normalizeCycle(cp.cycle);
      const contFeasible = continueMatchesSelected();
      const contSel = titleContinuesNow();
      box(ctx, 12, 210, 146, 13, contSel ? "#382a12" : "#101820");
      box(ctx, 12, 210, 146, 1, contSel ? "#ffe27a" : contFeasible ? "#2f4254" : "#1b242c");
      box(ctx, 162, 210, 146, 13, !contSel ? "#382a12" : "#101820");
      box(ctx, 162, 210, 146, 1, !contSel ? "#ffe27a" : "#2f4254");
      drawText(
        ctx,
        `CONTINUE C${cpCycle} W${cp.world}-${cp.stage}`,
        85,
        213,
        contSel ? "#ffe27a" : contFeasible ? "#9fb4c8" : "#44515e",
        7,
        "center",
      );
      const newCycle = cycleForTier(s.selectedTier);
      const newLocked = !isTierUnlocked(s.selectedTier, s.progress);
      const newLabel = newLocked
        ? `NEW RUN ${tierLabelForCycle(newCycle)} LOCKED`
        : `NEW RUN ${tierLabelForCycle(newCycle)} C${newCycle}`;
      drawText(
        ctx,
        newLabel,
        235,
        213,
        newLocked ? "#ff8a7a" : !contSel ? "#ffe27a" : "#9fb4c8",
        7,
        "center",
      );
      drawText(
        ctx,
        `A / START GO   < > TIER   U/D RUN   ${cpDef.name}`,
        160,
        226,
        blink ? "#ffe27a" : "#c9a85a",
        6,
        "center",
      );
    } else {
      drawText(ctx, "D-PAD fly/aim  A fire  B flip  X boost (W2)  Y pulse (W3)", 160, 210, "#9fd4ff", 6, "center");
      drawText(ctx, "Crates: R Rapid  F Fuel  S Shield  + Repair  2 Double", 160, 220, "#ffcf5a", 6, "center");
      drawText(ctx, "PRESS A / START  |  < > TIER", 160, 227, blink ? "#ffe27a" : "#c9a85a", 8, "center");
    }
  }

  function drawSunOrMoon(ctx, cfg, camX) {
    if (cfg.theme === "dust") {
      const sx = 242 - ((camX * 0.05) % 18);
      drawPixelDisc(ctx, sx, 82, 28, "#ffd27a", "#ffe6a8");
      box(ctx, sx - 42, 94, 84, 2, "#e8985a");
      box(ctx, sx - 36, 99, 72, 2, "#c4654c");
    } else if (cfg.theme === "canyon") {
      drawPixelDisc(ctx, 56, 42, 18, "#fff0c8", "#fffbe8");
      for (let i = 0; i < 4; i++) {
        const cx = (((i * 118 + 40 - camX * 0.12 - s.time * (4 + i)) % 420) + 420) % 420 - 50;
        box(ctx, cx, 34 + i * 17, 52, 5, "#c7ead8");
        box(ctx, cx + 8, 30 + i * 17, 30, 4, "#e4f6e8");
      }
    } else if (cfg.theme === "frost") {
      drawPixelDisc(ctx, 246, 52, 22, "#dff8ff", "#ffffff");
      box(ctx, 224, 62, 44, 2, "#9fe0ee");
      for (let b = 0; b < 3; b += 1) {
        for (let i = 0; i < 9; i += 1) {
          const ax = (((i * 44 - camX * 0.08 + s.time * (5 + b * 3) + b * 37) % (W + 80)) + W + 80) % (W + 80) - 40;
          const ay = 48 + b * 14 + Math.sin(i * 1.7 + b + s.time * 0.8) * 5;
          box(ctx, ax, ay, 34, 2, b === 0 ? "#59c8c8" : b === 1 ? "#8ff2ff" : "#c9f4ff");
          box(ctx, ax + 8, ay - 2, 16, 2, b === 1 ? "#b8f6ff" : "#e8fbff");
        }
      }
    } else if (cfg.theme === "whiteout") {
      drawPixelDisc(ctx, 70, 54, 18, "#e8f4f4", "#ffffff");
      for (let i = 0; i < 34; i += 1) {
        const sx = (((i * 47 + s.time * (120 + (i % 4) * 20) - camX * 0.25) % (W + 60)) + W + 60) % (W + 60) - 30;
        const sy = 26 + ((i * 29 + s.time * 70) % 150);
        box(ctx, sx, sy, 3, 1, i % 3 === 0 ? "#ffffff" : "#c9e6ee");
        if (i % 4 === 0) box(ctx, sx - 2, sy + 2, 2, 1, "#9fc4d0");
      }
    } else if (cfg.theme === "citadel") {
      drawPixelDisc(ctx, 252, 42, 22, "#d4eef4", "#f4ffff");
      box(ctx, 242, 34, 9, 4, "#a8c8d4");
      box(ctx, 259, 50, 8, 4, "#a8c8d4");
      // Citadel searchlights sweeping the sky.
      for (let i = 0; i < 3; i += 1) {
        const bx = 48 + i * 112;
        const sweep = Math.sin(s.time * 0.6 + i * 1.8) * 22;
        box(ctx, bx, 96, 2, 4, "#8ff2ff");
        for (let k = 0; k < 6; k += 1) {
          box(ctx, bx + sweep * (k / 6), 96 - k * 9, 2, 8, k % 2 === 0 ? "#2f7284" : "#4a98a8");
        }
      }
      for (let i = 0; i < 20; i += 1) {
        const sx = (((i * 53 + s.time * 40 - camX * 0.2) % (W + 40)) + W + 40) % (W + 40) - 20;
        const sy = 30 + ((i * 31 + s.time * 55) % 150);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#c9f4ff" : "#7fbcc8");
      }
    } else if (cfg.theme === "thunder") {
      drawPixelDisc(ctx, 250, 44, 22, "#9a82e0", "#d8ccff");
      for (let i = 0; i < 6; i += 1) {
        const cx = (((i * 112 - camX * 0.12 - s.time * (5 + (i % 3) * 3)) % 460) + 460) % 460 - 70;
        box(ctx, cx, 18 + (i % 3) * 13, 92, 9, "#1c1440");
        box(ctx, cx + 16, 12 + (i % 3) * 13, 54, 8, "#2e2060");
        box(ctx, cx + 30, 8 + (i % 3) * 13, 24, 6, "#402c80");
      }
      if (Math.floor(s.time * 3) % 3 === 0) {
        const bx = 70 + ((Math.floor(s.time * 3) * 53) % 200);
        for (let k = 0; k < 8; k += 1) {
          box(ctx, bx + Math.round(Math.sin(k * 1.7) * 6), 28 + k * 9, 2, 8, k % 2 ? "#c7a6ff" : "#f0e4ff");
        }
      }
    } else if (cfg.theme === "arc") {
      drawPixelDisc(ctx, 246, 44, 20, "#b8fff0", "#f0fffc");
      for (let b = 0; b < 2; b += 1) {
        for (let i = 0; i < 7; i += 1) {
          const ax = (((i * 52 - camX * 0.1 + s.time * (16 + b * 8) + b * 29) % (W + 80)) + W + 80) % (W + 80) - 40;
          const ay = 40 + b * 22 + Math.sin(i * 1.9 + b + s.time * 2) * 6;
          box(ctx, ax, ay, 28, 2, b === 0 ? "#7df0ff" : "#c9f4ff");
          box(ctx, ax + 8, ay - 2, 12, 2, "#ffffff");
        }
      }
      for (let i = 0; i < 5; i += 1) {
        const cx = (((i * 126 - camX * 0.14 - s.time * (7 + i)) % 480) + 480) % 480 - 70;
        box(ctx, cx, 20 + (i % 2) * 18, 82, 8, "#0c3038");
        box(ctx, cx + 14, 14 + (i % 2) * 18, 44, 6, "#185058");
      }
    } else if (cfg.theme === "tempest") {
      // Swirling storm eye over the spire.
      drawPixelDisc(ctx, 244, 48, 26, "#2a1c54", null);
      drawPixelDisc(ctx, 244, 48, 19, "#4c347c", null);
      drawPixelDisc(ctx, 244, 48, 11, "#8a70b8", "#e0d4ff");
      drawPixelDisc(ctx, 244, 48, 5, "#e8ffff", "#ffffff");
      for (let i = 0; i < 8; i += 1) {
        const a = i * 0.9 + s.time * 0.6;
        const rad = 30 + (i % 3) * 6;
        box(ctx, 244 + Math.cos(a) * rad, 48 + Math.sin(a) * rad * 0.7, 12, 2, "#3a2868");
      }
      for (let i = 0; i < 34; i += 1) {
        const rx = (((i * 41 + s.time * 130 - camX * 0.2) % (W + 40)) + W + 40) % (W + 40) - 20;
        const ry = (i * 29 + s.time * 210) % 180;
        box(ctx, rx, ry, 1, 4, i % 3 === 0 ? "#b58cff" : "#5c4a9a");
      }
    } else if (cfg.theme === "iron") {
      drawPixelDisc(ctx, 248, 52, 24, "#d0764a", "#ffb87a");
      // Smelter chimneys and furnace glow.
      for (let i = 0; i < 5; i += 1) {
        const cx = (((i * 118 - camX * 0.12 - s.time * (6 + i)) % 460) + 460) % 460 - 70;
        box(ctx, cx, 28 + (i % 3) * 14, 88, 7, "#2a1818");
        box(ctx, cx + 14, 22 + (i % 3) * 14, 48, 6, "#462626");
      }
      for (let i = 0; i < 18; i += 1) {
        const ex = (((i * 61 + s.time * 26 - camX * 0.3) % (W + 30)) + W + 30) % (W + 30) - 15;
        const ey = 160 - ((i * 23 + s.time * 38) % 120);
        box(ctx, ex, ey, 2, 2, i % 2 === 0 ? "#ffb87a" : "#ff7a3d");
      }
    } else if (cfg.theme === "hangar") {
      // Hangar floodlights and girder ceiling glow.
      drawPixelDisc(ctx, 250, 46, 18, "#a0a8bc", "#e8ecff");
      for (let i = 0; i < 7; i += 1) {
        const lx = (((i * 66 - camX * 0.16) % 420) + 420) % 420 - 40;
        const on = (i + Math.floor(s.time * 2)) % 5 !== 0;
        box(ctx, lx, 24, 4, 8, "#3e465c");
        box(ctx, lx - 4, 32, 12, 4, on ? "#ffb347" : "#5c647c");
        if (on) {
          ctx.globalAlpha = 0.16;
          box(ctx, lx - 10, 36, 24, 42, "#ffdc9a");
          ctx.globalAlpha = 1;
        }
      }
      for (let i = 0; i < 16; i += 1) {
        const sx = (((i * 57 + s.time * 20 - camX * 0.2) % (W + 20)) + W + 20) % (W + 20) - 10;
        const sy = 44 + ((i * 31 + s.time * 30) % 128);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#8ff2ff" : "#c8d0e4");
      }
    } else if (cfg.theme === "throne") {
      // Eclipse ring over the Hollow Throne.
      drawPixelDisc(ctx, 246, 48, 27, "#5c2030", null);
      drawPixelDisc(ctx, 246, 48, 23, "#1a0a12", null);
      drawPixelDisc(ctx, 252, 43, 3, "#ff6b8a", "#ffd0d8");
      const pulse = Math.floor(s.time * 3) % 2 === 0;
      for (let i = 0; i < 10; i += 1) {
        const a = i * 0.63 + s.time * 0.4;
        box(ctx, 246 + Math.cos(a) * 30, 48 + Math.sin(a) * 30, 3, 3, pulse ? "#ffb347" : "#ff6b8a");
      }
      for (let i = 0; i < 5; i += 1) {
        const cx = (((i * 126 - camX * 0.14 - s.time * (5 + i)) % 480) + 480) % 480 - 70;
        box(ctx, cx, 20 + (i % 3) * 14, 86, 8, "#140810");
        box(ctx, cx + 16, 14 + (i % 3) * 14, 48, 6, "#2a101c");
      }
    } else {
      drawPixelDisc(ctx, 250, 40, 22, "#cbd8f2", "#eef3ff");
      box(ctx, 240, 32, 10, 5, "#aebcd8");
      box(ctx, 258, 48, 8, 5, "#aebcd8");
      // Storm clouds across the moon and ridge.
      for (let i = 0; i < 6; i++) {
        const cx = (((i * 103 - camX * 0.14 - s.time * (6 + (i % 3) * 3)) % 460) + 460) % 460 - 70;
        box(ctx, cx, 18 + (i % 3) * 14, 96, 9, "#162241");
        box(ctx, cx + 14, 12 + (i % 3) * 14, 58, 8, "#22305a");
        box(ctx, cx + 28, 8 + (i % 3) * 14, 26, 6, "#2c3d6c");
      }
      // Rain.
      for (let i = 0; i < 30; i++) {
        const rx = (((i * 43 + s.time * 115) % (W + 40)) + W + 40) % (W + 40) - 20;
        const ry = (i * 31 + s.time * 190) % 180;
        box(ctx, rx, ry, 1, 4, i % 3 === 0 ? "#6f8fc0" : "#3f5d80");
      }
    }
  }

  function drawParallax(ctx, cfg, camX) {
    if (cfg.theme === "dust") {
      // Far mesas.
      for (let i = 0; i < 6; i++) {
        const mx = ((((i * 146 - camX * 0.28) % 760) + 760) % 760) - 60;
        const mh = 30 + ((i * 19) % 22);
        const base = 176;
        box(ctx, mx, base - mh, 96, mh, "#5a2a44");
        box(ctx, mx + 14, base - mh - 12, 58, 12, "#6b334c");
        box(ctx, mx + 14, base - mh - 12, 36, 2, "#8a4556");
      }
      // Near mesas.
      for (let i = 0; i < 5; i++) {
        const mx = ((((i * 176 - camX * 0.45) % 900) + 900) % 900) - 90;
        const mh = 22 + ((i * 13) % 16);
        const base = 188;
        box(ctx, mx, base - mh, 112, mh + 10, "#3c1e34");
        box(ctx, mx + 18, base - mh - 8, 68, 8, "#4c263e");
        box(ctx, mx + 18, base - mh - 8, 48, 2, "#6a3348");
      }
      // Blowing dust motes.
      for (let i = 0; i < 22; i++) {
        const dx = ((((i * 67 - camX * 0.6 + s.time * (8 + (i % 5) * 2)) % W) + W) % W);
        const dy = 118 + ((i * 17) % 46);
        box(ctx, dx, dy, 2, 1, i % 2 === 0 ? "#f0b67a" : "#e8a66a");
      }
    } else if (cfg.theme === "canyon") {
      // Distant red buttes.
      for (let i = 0; i < 5; i++) {
        const mx = ((((i * 152 - camX * 0.25) % 780) + 780) % 780) - 60;
        const mh = 36 + ((i * 17) % 26);
        const base = 178;
        box(ctx, mx, base - mh, 90, mh, "#6a3540");
        box(ctx, mx + 16, base - mh - 9, 50, 9, "#7f4247");
        box(ctx, mx + 16, base - mh - 9, 32, 2, "#a45b52");
        box(ctx, mx + 28, base - mh - 15, 22, 6, "#7f4247");
      }
      // Near canyon walls + relay towers.
      for (let i = 0; i < 4; i++) {
        const mx = ((((i * 190 - camX * 0.42) % 880) + 880) % 880) - 90;
        const mh = 26 + ((i * 11) % 18);
        const base = 190;
        box(ctx, mx, base - mh, 104, mh + 10, "#40242f");
        box(ctx, mx + 14, base - mh - 7, 64, 7, "#54303a");
        box(ctx, mx + 14, base - mh - 7, 44, 2, "#7a4444");
      }
      const tx = wrapX(220 - camX * 0.4);
      if (tx < W + 20) {
        const ty = 106;
        box(ctx, tx, ty, 3, 44, "#c9d6d8");
        box(ctx, tx - 4, ty + 8, 11, 2, "#c9d6d8");
        box(ctx, tx - 8, ty + 18, 19, 2, "#9fb6ba");
        const blink = Math.floor(s.time * 3) % 2 === 0;
        box(ctx, tx - 2, ty - 4, 7, 5, blink ? "#ff5a4d" : "#7a2a2a");
        box(ctx, tx - 8, ty - 10, 19, 2, blink ? "#ffcf5a" : "#6a5230");
        box(ctx, tx - 14, ty - 16, 31, 2, blink ? "#ffcf5a" : "#6a5230");
      }
    } else if (cfg.theme === "frost") {
      // Distant glacier peaks.
      for (let i = 0; i < 5; i += 1) {
        const mx = ((((i * 158 - camX * 0.22) % 790) + 790) % 790) - 70;
        const mh = 42 + ((i * 17) % 26);
        const base = 182;
        box(ctx, mx, base - mh, 74, mh, "#3c7484");
        box(ctx, mx + 12, base - mh - 14, 50, 14, "#5c98a4");
        box(ctx, mx + 22, base - mh - 24, 30, 10, "#94d4dc");
        box(ctx, mx + 22, base - mh - 24, 30, 2, "#e8fbff");
      }
      // Ice shelves with crystal spires.
      for (let i = 0; i < 4; i += 1) {
        const mx = ((((i * 196 - camX * 0.44) % 880) + 880) % 880) - 90;
        const mh = 20 + ((i * 11) % 14);
        const base = 192;
        box(ctx, mx, base - mh, 118, mh + 10, "#22485a");
        box(ctx, mx + 16, base - mh - 6, 72, 6, "#3a6c7c");
        box(ctx, mx + 24, base - mh - 18, 8, 12, "#8fdce8");
        box(ctx, mx + 26, base - mh - 24, 4, 6, "#e8fbff");
      }
      for (let i = 0; i < 26; i += 1) {
        const sx = (((i * 59 + s.time * (14 + (i % 4) * 4) - camX * 0.5) % (W + 20)) + W + 20) % (W + 20) - 10;
        const sy = 108 + ((i * 17 + s.time * (12 + (i % 3) * 4)) % 82);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#ffffff" : "#c9f4ff");
      }
    } else if (cfg.theme === "whiteout") {
      // Jagged ice wall in the blizzard haze.
      for (let i = 0; i < 5; i += 1) {
        const mx = ((((i * 170 - camX * 0.24) % 820) + 820) % 820) - 70;
        const mh = 36 + ((i * 21) % 28);
        const base = 186;
        box(ctx, mx, base - mh, 86, mh, "#345468");
        box(ctx, mx + 10, base - mh - 10, 58, 10, "#52788c");
        box(ctx, mx + 10, base - mh - 10, 40, 2, "#9fc4d0");
      }
      // Near pass walls.
      for (let i = 0; i < 4; i += 1) {
        const mx = ((((i * 204 - camX * 0.46) % 900) + 900) % 900) - 90;
        const mh = 24 + ((i * 13) % 16);
        const base = 196;
        box(ctx, mx, base - mh, 124, mh + 12, "#223848");
        box(ctx, mx + 18, base - mh - 6, 78, 6, "#365668");
      }
      for (let i = 0; i < 44; i += 1) {
        const sx = (((i * 37 + s.time * (120 + (i % 5) * 24) - camX * 0.7) % (W + 60)) + W + 60) % (W + 60) - 30;
        const sy = 30 + ((i * 23 + s.time * (60 + (i % 3) * 18)) % 164);
        box(ctx, sx, sy, 4, 1, i % 3 === 0 ? "#ffffff" : "#c9e6ee");
        if (i % 5 === 0) box(ctx, sx - 2, sy + 2, 2, 1, "#9fc4d0");
      }
    } else if (cfg.theme === "citadel") {
      // Distant frozen wall.
      for (let sx = 0; sx <= W; sx += 10) {
        const h = Math.round(30 + 18 * Math.sin((sx + camX * 0.22) * 0.04 + 1.1) + 9 * Math.sin((sx + camX * 0.22) * 0.1));
        box(ctx, sx, 188 - h, 11, h + 10, "#163648");
        box(ctx, sx + 2, 188 - h, 3, 2, "#8fe0ee");
      }
      // Citadel towers along the near ridge.
      for (let i = 0; i < 4; i += 1) {
        const tx = ((((i * 190 - camX * 0.42) % 860) + 860) % 860) - 80;
        const th = 40 + ((i * 15) % 22);
        const base = 194;
        box(ctx, tx, base - th, 26, th + 8, "#1c3a4c");
        box(ctx, tx + 4, base - th - 10, 18, 10, "#2a5266");
        box(ctx, tx + 8, base - th - 18, 10, 8, "#3a6e84");
        box(ctx, tx + 11, base - th - 26, 4, 8, "#6aa8c0");
        box(ctx, tx + 2, base - th + 8, 5, 4, Math.floor(s.time * 3 + i) % 2 === 0 ? "#8ff2ff" : "#275668");
        box(ctx, tx + 17, base - th + 8, 5, 4, Math.floor(s.time * 3 + i) % 2 === 0 ? "#275668" : "#ffd166");
        box(ctx, tx + 11, base - th - 30, 4, 4, Math.floor(s.time * 5) % 2 === 0 ? "#ffd166" : "#7a5a2a");
      }
      for (let i = 0; i < 24; i += 1) {
        const sx = (((i * 61 + s.time * 22 - camX * 0.5) % (W + 20)) + W + 20) % (W + 20) - 10;
        const sy = 104 + ((i * 19 + s.time * (16 + (i % 3) * 4)) % 88);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#c9f4ff" : "#7fbcc8");
      }
    } else if (cfg.theme === "thunder") {
      // Storm-swept mesa and lightning rods.
      for (let i = 0; i < 5; i += 1) {
        const mx = ((((i * 152 - camX * 0.24) % 780) + 780) % 780) - 60;
        const mh = 34 + ((i * 17) % 24);
        const base = 182;
        box(ctx, mx, base - mh, 92, mh, "#2c2058");
        box(ctx, mx + 14, base - mh - 10, 58, 10, "#42307c");
        box(ctx, mx + 14, base - mh - 10, 38, 2, "#7a62c0");
        box(ctx, mx + 44, base - mh - 30, 3, 22, "#8a70c8");
        box(ctx, mx + 42, base - mh - 34, 7, 5, Math.floor(s.time * 4 + i) % 2 === 0 ? "#ffe27a" : "#5a4890");
      }
      for (let i = 0; i < 30; i += 1) {
        const rx = (((i * 43 + s.time * 125 - camX * 0.5) % (W + 40)) + W + 40) % (W + 40) - 20;
        const ry = (i * 31 + s.time * 205) % 184;
        box(ctx, rx, ry, 1, 4, i % 3 === 0 ? "#b58cff" : "#5a4890");
      }
    } else if (cfg.theme === "arc") {
      // Electric pylons and teal ravine walls.
      for (let i = 0; i < 4; i += 1) {
        const mx = ((((i * 190 - camX * 0.3) % 860) + 860) % 860) - 80;
        const mh = 30 + ((i * 15) % 24);
        const base = 186;
        box(ctx, mx, base - mh, 104, mh + 12, "#143c44");
        box(ctx, mx + 18, base - mh - 8, 62, 8, "#225c60");
        box(ctx, mx + 18, base - mh - 8, 42, 2, "#5cc8c0");
        box(ctx, mx + 52, base - mh - 34, 4, 28, "#7df0ff");
        box(ctx, mx + 44, base - mh - 30, 20, 2, "#5cc8c0");
        const arc = Math.floor(s.time * 8 + i) % 3 === 0;
        if (arc) box(ctx, mx + 48, base - mh - 26, 12, 2, "#e8ffff");
      }
      for (let i = 0; i < 26; i += 1) {
        const sx = (((i * 59 + s.time * (26 + (i % 4) * 8) - camX * 0.6) % (W + 20)) + W + 20) % (W + 20) - 10;
        const sy = 100 + ((i * 17 + s.time * 18) % 90);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#ffffff" : "#7df0ff");
      }
    } else if (cfg.theme === "tempest") {
      // Jagged storm spires under the vortex.
      for (let sx = 0; sx <= W; sx += 10) {
        const h = Math.round(34 + 22 * Math.sin((sx + camX * 0.24) * 0.04 + 0.8) + 10 * Math.sin((sx + camX * 0.24) * 0.11));
        box(ctx, sx, 188 - h, 11, h + 10, "#241a4c");
        box(ctx, sx + 2, 188 - h, 3, 3, "#b58cff");
      }
      for (let i = 0; i < 4; i += 1) {
        const tx = ((((i * 200 - camX * 0.44) % 880) + 880) % 880) - 80;
        const th = 52 + ((i * 17) % 26);
        const base = 194;
        box(ctx, tx, base - th, 24, th + 8, "#30225e");
        box(ctx, tx + 6, base - th - 14, 12, 14, "#4c3488");
        box(ctx, tx + 10, base - th - 24, 4, 10, "#8a70d0");
        box(ctx, tx + 9, base - th - 28, 6, 5, Math.floor(s.time * 5 + i) % 2 === 0 ? "#7df0ff" : "#3a2c70");
      }
      for (let i = 0; i < 40; i += 1) {
        const sx = (((i * 37 + s.time * 150 - camX * 0.7) % (W + 60)) + W + 60) % (W + 60) - 30;
        const sy = 28 + ((i * 23 + s.time * 85) % 164);
        box(ctx, sx, sy, 2, 4, i % 3 === 0 ? "#d8ccff" : "#6c58b0");
      }
    } else if (cfg.theme === "iron") {
      // Citadel curtain wall, furnaces and gate towers.
      for (let sx = 0; sx <= W; sx += 12) {
        const h = Math.round(28 + 12 * Math.sin((sx + camX * 0.22) * 0.05 + 0.6));
        box(ctx, sx, 188 - h, 13, h + 10, "#2c1c20");
        box(ctx, sx + 2, 188 - h, 5, 4, sx % 24 === 0 ? "#3c2828" : "#2c1c20");
      }
      for (let i = 0; i < 4; i += 1) {
        const tx = ((((i * 196 - camX * 0.42) % 880) + 880) % 880) - 80;
        const th = 44 + ((i * 15) % 24);
        const base = 194;
        box(ctx, tx, base - th, 30, th + 8, "#241418");
        box(ctx, tx + 4, base - th - 10, 22, 10, "#3a2224");
        box(ctx, tx + 8, base - th - 18, 14, 8, "#523030");
        box(ctx, tx + 11, base - th - 26, 8, 8, "#7a4444");
        box(ctx, tx + 12, base - th - 30, 6, 4, Math.floor(s.time * 4 + i) % 2 === 0 ? "#ffb87a" : "#6a3a2a");
        box(ctx, tx + 6, base - th + 12, 6, 8, Math.floor(s.time * 6 + i) % 2 === 0 ? "#ff7a3d" : "#7a3020");
      }
      for (let i = 0; i < 24; i += 1) {
        const ex = (((i * 61 + s.time * 28 - camX * 0.5) % (W + 20)) + W + 20) % (W + 20) - 10;
        const ey = 104 + ((i * 19 + s.time * (18 + (i % 3) * 5)) % 86);
        box(ctx, ex, ey, 2, 2, i % 3 === 0 ? "#ffb87a" : "#c0603a");
      }
    } else if (cfg.theme === "hangar") {
      // Steel hangar ribs and gantry catwalks.
      for (let i = 0; i < 5; i += 1) {
        const gx = ((((i * 160 - camX * 0.26) % 820) + 820) % 820) - 70;
        box(ctx, gx, 106, 16, 86, "#222836");
        box(ctx, gx + 2, 106, 3, 86, "#3e465c");
        box(ctx, gx + 2, 132, 76, 4, "#2e3648");
        box(ctx, gx + 10, 130, 12, 6, i % 2 === 0 ? "#ffb347" : "#5c647c");
        box(ctx, gx - 4, 156, 82, 3, "#3a4258");
        box(ctx, gx, 186, 76, 8, "#1c202c");
      }
      for (let i = 0; i < 30; i += 1) {
        const sx = (((i * 47 + s.time * 34 - camX * 0.6) % (W + 20)) + W + 20) % (W + 20) - 10;
        const sy = 110 + ((i * 21 + s.time * (14 + (i % 3) * 4)) % 80);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#8ff2ff" : "#a0a8bc");
      }
    } else if (cfg.theme === "throne") {
      // Obsidian keep and the Hollow Throne silhouette.
      for (let sx = 0; sx <= W; sx += 10) {
        const h = Math.round(38 + 22 * Math.sin((sx + camX * 0.24) * 0.038 + 1.4) + 11 * Math.sin((sx + camX * 0.24) * 0.1));
        box(ctx, sx, 188 - h, 11, h + 10, "#1c0e16");
        box(ctx, sx + 2, 188 - h, 3, 2, "#8a3044");
      }
      for (let i = 0; i < 4; i += 1) {
        const tx = ((((i * 198 - camX * 0.42) % 880) + 880) % 880) - 80;
        const th = 50 + ((i * 19) % 26);
        const base = 194;
        box(ctx, tx, base - th, 28, th + 8, "#2a1822");
        box(ctx, tx + 5, base - th - 12, 18, 12, "#422432");
        box(ctx, tx + 9, base - th - 22, 10, 10, "#64384c");
        box(ctx, tx + 11, base - th - 32, 6, 10, "#9a5068");
        const lit = Math.floor(s.time * 4 + i) % 2 === 0;
        box(ctx, tx + 4, base - th + 10, 5, 4, lit ? "#ff6b8a" : "#4a2634");
        box(ctx, tx + 19, base - th + 10, 5, 4, lit ? "#4a2634" : "#ffb347");
        box(ctx, tx + 12, base - th - 36, 4, 4, lit ? "#ffdd55" : "#6a4a2a");
      }
      for (let i = 0; i < 26; i += 1) {
        const sx = (((i * 59 + s.time * 24 - camX * 0.5) % (W + 20)) + W + 20) % (W + 20) - 10;
        const sy = 104 + ((i * 19 + s.time * (16 + (i % 3) * 4)) % 88);
        box(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#ffb0c0" : "#7a3a4c");
      }
    } else {
      // Far jagged ridge.
      for (let sx = 0; sx <= W; sx += 8) {
        const h = Math.round(30 + 20 * Math.sin((sx + camX * 0.25) * 0.035 + 0.4) + 10 * Math.sin((sx + camX * 0.25) * 0.09));
        box(ctx, sx, 186 - h, 9, h + 10, "#131d3c");
      }
      // Near jagged ridge.
      for (let sx = 0; sx <= W; sx += 10) {
        const h = Math.round(20 + 16 * Math.sin((sx + camX * 0.48) * 0.05 + 1.8) + 7 * Math.sin((sx + camX * 0.48) * 0.13));
        box(ctx, sx, 192 - h, 11, h + 12, "#0b1228");
        if (sx % 40 === 10) box(ctx, sx + 2, 192 - h - 2, 4, 2, "#3d5a96");
      }
      // Distant beacons on the ridge.
      const bx = wrapX(310 - camX * 0.4);
      if (bx < W) {
        const blink = Math.floor(s.time * 4) % 2 === 0;
        box(ctx, bx, 142, 2, 20, "#7f8ab8");
        box(ctx, bx - 2, 138, 6, 5, blink ? "#8fd8ff" : "#2f477a");
      }
    }
  }

  function drawGround(ctx, cfg, camX) {
    const g = cfg.ground;
    for (let sx = 0; sx < W; sx += 4) {
      const gy = groundYAt(s.level, camX + sx);
      box(ctx, sx, gy, 5, H - gy, g.base);
      box(ctx, sx, gy + 2, 5, 2, g.mid);
      box(ctx, sx, gy, 5, 1, g.hi);
      box(ctx, sx, gy + 1, 5, 1, g.crust);
    }
    for (let i = 0; i < 26; i++) {
      const wx = i * 26 + 8;
      const sx = Math.round(wrapX(wx - camX));
      if (sx < -30 || sx > W + 30) continue;
      const gy = groundYAt(s.level, wx);
      box(ctx, sx, gy + 12 + (i % 3) * 5, 10, 2, i % 2 === 0 ? g.strataA : g.strataB);
      box(ctx, sx + 5, gy + 8, 3, 2, g.rockHi);
      if (cfg.theme === "night") {
        if (i % 3 === 0) {
          box(ctx, sx + 16, gy + 16, 3, 4, i % 2 === 0 ? "#6bd5ff" : "#b58cff");
          box(ctx, sx + 17, gy + 14, 1, 2, "#d4f4ff");
        }
        if (i % 4 === 1) {
          box(ctx, sx - 8, gy - 4, 3, 5, g.rock);
          box(ctx, sx - 7, gy - 6, 1, 2, g.rockHi);
        }
      } else if (cfg.theme === "dust") {
        if (i % 3 === 0) {
          box(ctx, sx + 14, gy - 5, 2, 5, "#4a2a1c");
          box(ctx, sx + 12, gy - 3, 2, 3, "#5a3322");
          box(ctx, sx + 16, gy - 4, 2, 4, "#5a3322");
        } else if (i % 4 === 1) {
          box(ctx, sx - 6, gy - 3, 5, 3, "#7c482b");
          box(ctx, sx - 4, gy - 4, 2, 1, "#d98a4a");
        }
      } else if (cfg.theme === "canyon") {
        if (i % 3 === 1) {
          box(ctx, sx + 16, gy - 7, 3, 7, g.rock);
          box(ctx, sx + 17, gy - 10, 1, 3, g.rockHi);
        }
        if (i % 5 === 2) {
          box(ctx, sx - 9, gy + 20, 8, 2, g.strataB);
        }
      } else if (cfg.theme === "frost") {
        if (i % 3 === 0) {
          box(ctx, sx + 14, gy - 6, 3, 6, "#8fdce8");
          box(ctx, sx + 15, gy - 9, 1, 3, "#ffffff");
          box(ctx, sx + 12, gy - 3, 2, 3, "#5c98a4");
        }
        if (i % 5 === 2) {
          box(ctx, sx - 8, gy - 3, 7, 3, "#b8e6f0");
          box(ctx, sx - 6, gy - 4, 3, 1, "#ffffff");
        }
      } else if (cfg.theme === "whiteout") {
        if (i % 3 === 1) {
          box(ctx, sx + 15, gy - 8, 3, 8, g.rock);
          box(ctx, sx + 16, gy - 11, 1, 3, g.rockHi);
        }
        if (i % 4 === 0) {
          box(ctx, sx - 9, gy - 2, 9, 2, "#d8f4ff");
        }
      } else if (cfg.theme === "citadel") {
        if (i % 4 === 0) {
          box(ctx, sx + 14, gy - 7, 4, 7, "#6aa8c0");
          box(ctx, sx + 15, gy - 10, 2, 3, "#d4f4ff");
        }
        if (i % 3 === 1) {
          box(ctx, sx - 8, gy + 14, 12, 3, "#1c3a4c");
          box(ctx, sx - 4, gy + 12, 4, 2, "#8ff2ff");
        }
      } else if (cfg.theme === "thunder" || cfg.theme === "tempest") {
        if (i % 3 === 0) {
          box(ctx, sx + 14, gy - 8, 3, 8, "#7a68c8");
          box(ctx, sx + 15, gy - 12, 1, 4, Math.floor(s.time * 5 + i) % 2 === 0 ? "#e0d4ff" : "#8a70d0");
        }
        if (i % 4 === 1) {
          box(ctx, sx - 8, gy - 2, 7, 2, "#6550a8");
          box(ctx, sx - 5, gy - 3, 2, 1, "#c9b8ff");
        }
      } else if (cfg.theme === "arc") {
        if (i % 3 === 1) {
          box(ctx, sx + 15, gy - 7, 3, 7, "#3e8c84");
          box(ctx, sx + 16, gy - 10, 1, 3, Math.floor(s.time * 6 + i) % 2 === 0 ? "#d8fff4" : "#7df0ff");
        }
        if (i % 5 === 2) {
          box(ctx, sx - 9, gy + 18, 9, 2, "#3e8c84");
        }
      } else if (cfg.theme === "iron" || cfg.theme === "hangar" || cfg.theme === "throne") {
        if (i % 4 === 0) {
          box(ctx, sx + 14, gy - 7, 4, 7, cfg.theme === "hangar" ? "#9aa2b8" : "#8a4a5c");
          box(ctx, sx + 15, gy - 10, 2, 3, cfg.theme === "throne" ? "#ffb0c0" : "#ffb87a");
        }
        if (i % 3 === 1) {
          box(ctx, sx - 9, gy + 12, 12, 3, "#1c141c");
          const on = Math.floor(s.time * 5 + i) % 2 === 0;
          box(ctx, sx - 4, gy + 10, 4, 2, cfg.theme === "hangar" ? (on ? "#8ff2ff" : "#3e465c") : on ? "#ff7a3d" : "#5a2a24");
        }
      }
    }
  }

  function drawPad(ctx, cfg, camX) {
    const sx = Math.round(wrapX(PAD_X - camX));
    if (sx < -50 || sx > W + 50) return;
    const padY = groundYAt(s.level, PAD_X);
    const accent = cfg.accent;
    // Outpost base + antenna left of the pad.
    box(ctx, sx - 42, padY - 17, 15, 17, "#31465c");
    box(ctx, sx - 43, padY - 19, 17, 4, "#5f7891");
    box(ctx, sx - 38, padY - 12, 6, 5, accent);
    box(ctx, sx - 36, padY - 31, 2, 12, "#8fa3b8");
    const blink = Math.floor(s.time * 4) % 2 === 0;
    box(ctx, sx - 38, padY - 34, 6, 4, blink ? accent : "#3b4d61");
    // Landing pad deck.
    box(ctx, sx - 28, padY - 5, 56, 7, "#3b4d61");
    box(ctx, sx - 26, padY - 6, 52, 3, "#8fa3b8");
    for (let k = -24; k <= 20; k += 10) box(ctx, sx + k, padY - 4, 5, 2, accent);
    // Beacon posts.
    box(ctx, sx - 28, padY - 16, 3, 12, "#7c95ab");
    box(ctx, sx + 25, padY - 16, 3, 12, "#7c95ab");
    box(ctx, sx - 29, padY - 20, 5, 4, blink ? "#69f0ae" : "#2f7a5a");
    box(ctx, sx + 24, padY - 20, 5, 4, blink ? "#2f7a5a" : "#69f0ae");
    // Flag showing sector number.
    box(ctx, sx + 16, padY - 28, 2, 22, "#d9e6f2");
    box(ctx, sx + 18, padY - 28, 12, 7, cfg.accent);
    drawText(ctx, String(s.level), sx + 24, padY - 27, "#08121c", 7, "center");
    // Pad label.
    drawText(ctx, "PAD", sx, padY - 15, "#cfe0ef", 7, "center");
  }

  function drawExplorers(ctx, camX) {
    for (const ex of s.explorers) {
      if (ex.state === "carried") continue;
      const sx = Math.round(wrapX(ex.x - camX));
      if (sx < -20 || sx > W + 20) continue;
      const gy = groundYAt(s.level, ex.x);
      if (ex.state === "rescued") {
        box(ctx, sx - 1, gy - 14, 2, 14, "#69f0ae");
        box(ctx, sx + 1, gy - 14, 8, 5, "#69f0ae");
        continue;
      }
      drawExplorer(ctx, sx, gy, ex.phase, ex.state, s.time);
    }
    // Off-screen waiting explorer indicators.
    for (const ex of s.explorers) {
      if (ex.state !== "waiting") continue;
      const d = wrapDelta(ex.x - s.ship.x);
      if (Math.abs(d) < 150) continue;
      const right = d > 0;
      const ax = right ? W - 12 : 6;
      const ay = 34;
      const blink = Math.floor(s.time * 5) % 2 === 0;
      const c = blink ? "#ffdd55" : "#b58a2a";
      if (right) {
        box(ctx, ax, ay, 2, 8, c);
        box(ctx, ax + 2, ay + 2, 2, 4, c);
        box(ctx, ax + 4, ay + 3, 2, 2, c);
      } else {
        box(ctx, ax + 4, ay, 2, 8, c);
        box(ctx, ax + 2, ay + 2, 2, 4, c);
        box(ctx, ax, ay + 3, 2, 2, c);
      }
    }
  }

  function drawObstacles(ctx, cfg, camX) {
    for (const o of s.obstacles) {
      const sx = Math.round(wrapX(o.x - camX));
      if (sx < -o.w - 20 || sx > W + o.w + 20) continue;
      const g = cfg.ground;
      if (o.kind === "spire") {
        const top = Math.round(o.top);
        const half = o.w / 2;
        box(ctx, sx - half, top + 6, o.w, o.h - 6, g.rock);
        box(ctx, sx - half + 3, top + 2, o.w - 6, 8, g.rock);
        box(ctx, sx - half + 6, top, o.w - 12, 4, g.rock);
        box(ctx, sx - half + 4, top + 1, o.w - 8, 2, g.rockHi);
        box(ctx, sx - half, top + 10, 3, o.h - 16, g.rockHi);
        for (let k = 0; k < 3; k++) {
          box(ctx, sx - half + 5 + (k % 2) * 4, top + 20 + k * 16, o.w - 10, 2, g.strataB);
        }
        box(ctx, sx - 2, top + 4, 4, 2, "#ffb56a");
      } else {
        const top = o.top;
        const bottom = top + o.h;
        const half = o.w / 2;
        box(ctx, sx - half, top, o.w, 8, g.rock);
        box(ctx, sx - half + 4, top + 8, o.w - 8, o.h - 14, g.rock);
        box(ctx, sx - half + 10, top + o.h - 6, o.w - 20, 6, g.rock);
        box(ctx, sx - half, top, o.w, 2, g.rockHi);
        box(ctx, sx - half + 2, top + 8, 2, o.h - 14, g.rockHi);
        for (let k = 1; k <= 2; k++) {
          box(ctx, sx - half + 6, top + k * 12 + 2, o.w - 12, 2, g.strataA);
        }
        box(ctx, sx - 2, bottom - 3, 4, 3, g.rockHi);
      }
    }
  }

  function drawPickups(ctx, camX) {
    for (const p of s.pickups) {
      if (p.taken) continue;
      const sx = Math.round(wrapX(p.x - camX));
      if (sx < -20 || sx > W + 20) continue;
      drawPickup(ctx, p, sx, p.y);
    }
  }

  function drawParticles(ctx, camX) {
    for (const p of s.particles) {
      const sx = Math.round(wrapX(p.x - camX));
      if (sx < -4 || sx > W + 4) continue;
      ctx.globalAlpha = Math.max(0.2, p.life / p.maxLife);
      box(ctx, sx, p.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function drawPulseFx(ctx, camX) {
    if (s.pulseFx <= 0) return;
    const sx = Math.round(wrapX(s.ship.x - camX));
    const sy = Math.round(s.ship.y);
    const elapsed = Math.max(0, PULSE_TIME * 1.1 - s.pulseFx);
    const frac = clamp(elapsed / (PULSE_TIME * 1.1), 0, 1);
    const radius = Math.round(10 + frac * PULSE_RADIUS);
    const alpha = 1 - frac;
    ctx.globalAlpha = Math.max(0.15, alpha);
    const col = frac < 0.5 ? "#e0d4ff" : "#7df0ff";
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2 + frac * 0.8;
      const px = sx + Math.cos(a) * radius;
      const py = sy + Math.sin(a) * radius * 0.85;
      if (py < 24 || py > H) continue;
      box(ctx, px - 1, py - 1, i % 4 === 0 ? 3 : 2, 2, col);
    }
    if (frac < 0.35) {
      drawPixelDisc(ctx, sx, sy, Math.max(3, Math.round((1 - frac / 0.35) * 18)), "#b58cff", "#e0d4ff");
    }
    ctx.globalAlpha = 1;
  }

  function drawBullets(ctx, camX) {
    for (const b of s.bullets) {
      const sx = Math.round(wrapX(b.x - camX));
      if (sx < -8 || sx > W + 8) continue;
      box(ctx, sx - 3, b.y - 1, 7, 2, s.effects.rapid > 0 ? "#ffcf5a" : "#ffdd55");
      box(ctx, sx - 1, b.y - 1, 3, 1, "#ffffff");
    }
  }

  function drawEnemies(ctx, camX) {
    for (const e of s.enemies) {
      if (!e.alive) continue;
      if (e.kind === "turret") {
        const sx = Math.round(wrapX(e.x - camX));
        if (sx < -24 || sx > W + 24) continue;
        const gy = groundYAt(s.level, e.x);
        drawTurret(ctx, sx, gy, e.barrel, s.time, e.hitFlash);
        continue;
      }
      const sx = Math.round(wrapX(e.x - camX));
      if (sx < -24 || sx > W + 24) continue;
      if (e.kind === "drone") {
        drawDrone(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      } else if (e.kind === "saucer") {
        drawSaucer(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      } else if (e.kind === "bomber") {
        drawBomber(ctx, sx, Math.round(e.y), s.time, e.hitFlash, e.dropCd);
      } else if (e.kind === "wisp") {
        drawWisp(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      } else if (e.kind === "stinger") {
        drawStinger(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      } else if (e.kind === "sentinel") {
        drawSentinel(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      }
    }
  }

  function drawEnemyBullets(ctx, camX) {
    for (const b of s.enemyBullets) {
      const sx = Math.round(wrapX(b.x - camX));
      if (sx < -10 || sx > W + 10) continue;
      const sy = Math.round(b.y);
      if (b.kind === "bomb") {
        const blink = Math.floor(s.time * 10) % 2 === 0;
        box(ctx, sx - 3, sy - 4, 6, 8, "#2b2338");
        box(ctx, sx - 4, sy - 2, 8, 4, "#463a5a");
        box(ctx, sx - 2, sy - 5, 4, 2, "#6a5a7a");
        box(ctx, sx - 1, sy - 1, 2, 2, blink ? "#ff5a4d" : "#ffdd55");
        box(ctx, sx - 3, sy + 4, 2, 2, "#ff8a5a");
        box(ctx, sx + 1, sy + 4, 2, 2, "#ff8a5a");
      } else {
        const pulse = Math.floor(s.time * 12) % 2 === 0;
        const outer = b.kind === "rival" ? "#ffd166" : "#ff6b8a";
        box(ctx, sx - 4, sy - 2, 8, 4, outer);
        box(ctx, sx - 2, sy - 4, 4, 8, outer);
        box(ctx, sx - 2, sy - 2, 4, 4, pulse ? "#ffdd55" : "#ffffff");
        box(ctx, sx - 1, sy - 1, 2, 2, "#ffffff");
      }
    }
  }

  function drawLightning(ctx, camX) {
    const L = s.lightning;
    if (!L) return;
    const sx = Math.round(wrapX(L.x - camX));
    if (sx < -20 || sx > W + 20) return;
    const gy = groundYAt(s.level, L.x);
    if (!L.struck) {
      const blink = Math.floor(s.time * 12) % 2 === 0;
      const c = blink ? "#ffdd55" : "#ff8a3d";
      for (let y = 26; y < gy - 6; y += 12) box(ctx, sx, y, 2, 6, c);
      box(ctx, sx - 5, gy - 10, 12, 2, c);
      box(ctx, sx - 2, gy - 14, 6, 4, c);
      drawText(ctx, "!", sx, 26, c, 9, "center");
    } else {
      const top = 22;
      const steps = 10;
      let prevX = sx;
      let prevY = top;
      ctx.globalAlpha = 0.22;
      box(ctx, 0, 0, W, H, "#dff1ff");
      ctx.globalAlpha = 1;
      for (let i = 1; i <= steps; i++) {
        const ny = top + ((gy - top) * i) / steps;
        const nx = sx + (i === steps ? 0 : Math.round(Math.sin(i * 3.7 + L.x) * 7 * (1 - i / 14)));
        const minY = Math.min(prevY, ny);
        const maxY = Math.max(prevY, ny);
        box(ctx, nx - 1, minY, 3, maxY - minY + 1, "#e8f4ff");
        box(ctx, nx, minY, 1, maxY - minY + 1, "#ffffff");
        if (i === 4 || i === 7) {
          box(ctx, nx + 2, ny, 7, 2, "#bfe0ff");
          box(ctx, nx + 8, ny + 2, 5, 2, "#bfe0ff");
        }
        prevX = nx;
        prevY = ny;
      }
      box(ctx, sx - 12, gy - 6, 24, 3, "#e8f4ff");
      box(ctx, sx - 7, gy - 10, 14, 4, "#ffe27a");
    }
  }

  function drawHUD(ctx, cfg) {
    box(ctx, 0, 0, W, 22, "#08121c");
    box(ctx, 0, 22, W, 1, "#2d465c");

    // Fuel bar.
    box(ctx, 4, 6, 54, 10, "#8fa3b8");
    box(ctx, 5, 7, 52, 8, "#0b1620");
    const fuelFrac = clamp(s.fuel / MAX_FUEL, 0, 1);
    const fuelW = Math.round(52 * fuelFrac);
    const fuelColor = fuelFrac > 0.5 ? "#69f0ae" : fuelFrac > 0.22 ? "#ffdd55" : "#ff5a4d";
    box(ctx, 5, 7, fuelW, 8, fuelColor);

    // World-stage and rescue counts.
    drawText(ctx, `W${cfg.world}-${cfg.stage}`, 61, 8, cfg.accent, 7, "left");
    drawText(ctx, `R${s.rescued}/${s.explorers.length}`, 92, 8, "#cfe0ef", 7, "left");

    // Lives.
    for (let i = 0; i < 3; i++) {
      const on = i < s.lives;
      box(ctx, 120 + i * 11, 9, 8, 4, on ? "#d9e6f2" : "#31465c");
      box(ctx, 127 + i * 11, 10, 2, 2, on ? "#ff5a4d" : "#31465c");
    }

    // Active bonus icons with remaining-time pips.
    const effects = [
      { key: "rapid", letter: "R", color: "#ffcf5a" },
      { key: "shield", letter: "S", color: "#6bd5ff" },
      { key: "double", letter: "2", color: "#c7a6ff" },
    ];
    effects.forEach((fx, i) => {
      const x = 156 + i * 15;
      const active = s.effects[fx.key] > 0;
      box(ctx, x, 5, 12, 12, active ? fx.color : "#1b2b3a");
      box(ctx, x + 1, 6, 10, 10, active ? "#0b1620" : "#12202e");
      drawText(ctx, fx.letter, x + 6, 6, active ? fx.color : "#31465c", 7, "center");
      if (active) {
        const frac = clamp(s.effects[fx.key] / (EFFECT_DURATIONS[fx.key] || 1), 0, 1);
        box(ctx, x, 18, 12, 2, "#12202e");
        box(ctx, x, 18, Math.round(12 * frac), 2, fx.color);
      }
    });

    // World 2+ mastery verb (X boost) readiness.
    if (cfg.world >= 2) {
      const ready = s.ship.boostCd <= 0 && s.ship.boostTimer <= 0;
      const active = s.ship.boostTimer > 0;
      const col = active ? "#ffffff" : ready ? "#8ff2ff" : "#316476";
      box(ctx, 203, 5, 14, 12, active ? "#8ff2ff" : ready ? "#1c4a5a" : "#122832");
      box(ctx, 204, 6, 12, 10, active ? "#0b2a36" : ready ? "#0b1e28" : "#0c1a22");
      drawText(ctx, "X", 210, 6, active ? "#ffffff" : ready ? "#c9f4ff" : "#316476", 7, "center");
      if (!ready && !active) {
        const frac = clamp(1 - s.ship.boostCd / BOOST_COOLDOWN, 0, 1);
        box(ctx, 203, 18, 14, 2, "#12202e");
        box(ctx, 203, 18, Math.round(14 * frac), 2, "#5fc8e8");
      } else if (ready) {
        box(ctx, 203, 18, 14, 2, "#8ff2ff");
      }
    }
    // World 3+ mastery verb (Y Nova Pulse) readiness.
    if (cfg.world >= 3) {
      const ready = s.ship.pulseCd <= 0 && s.ship.pulseTimer <= 0;
      const active = s.ship.pulseTimer > 0;
      box(ctx, 219, 5, 14, 12, active ? "#c7a6ff" : ready ? "#3a2a64" : "#1a162e");
      box(ctx, 220, 6, 12, 10, active ? "#2a1c48" : ready ? "#160f2e" : "#0e0c1c");
      drawText(ctx, "Y", 226, 6, active ? "#ffffff" : ready ? "#e0d4ff" : "#4a3e72", 7, "center");
      if (!ready && !active) {
        const frac = clamp(1 - s.ship.pulseCd / PULSE_COOLDOWN, 0, 1);
        box(ctx, 219, 18, 14, 2, "#1a162e");
        box(ctx, 219, 18, Math.round(14 * frac), 2, "#b58cff");
      } else if (ready) {
        box(ctx, 219, 18, 14, 2, "#c7a6ff");
      }
    }

    // Tier / cycle chip and score.
    const tierChip = `CYCLE ${s.cycle} ${tierLabelForCycle(s.cycle)}`;
    drawText(ctx, tierChip, 236, 9, "#ffcf5a", 5, "left");
    drawText(ctx, String(Math.floor(s.score)).padStart(6, "0"), W - 4, 7, "#ffdd55", 9, "right");

    // Boss / rival health bar.
    const boss = s.boss;
    const rival = s.rival;
    let flashY = 28;
    if (boss && !boss.dead) {
      flashY = 42;
      const bc = bossBarColors(boss.theme);
      box(ctx, 60, 26, 200, 12, "#08121c");
      box(ctx, 61, 27, 198, 10, bc.bg);
      const frac = clamp(boss.hp / boss.maxHp, 0, 1);
      box(
        ctx,
        62,
        28,
        Math.round(196 * frac),
        8,
        frac > 0.35 ? bc.fill : "#ff5a4d",
      );
      drawText(ctx, boss.name, 66, 29, bc.text, 7, "left");
      if (boss.maxPhase > 1) {
        drawText(ctx, `PHASE ${boss.phase}/${boss.maxPhase}`, 190, 29, "#ffe27a", 7, "center");
      }
      for (let i = 0; i < boss.weak.length; i++) {
        const w = boss.weak[i];
        box(ctx, 234 + i * 10, 29, 7, 6, w.alive ? "#ffdd55" : "#4a4260");
        box(ctx, 236 + i * 10, 31, 3, 2, w.alive ? "#ffffff" : "#2a2438");
      }
    } else if (rival && rival.alive) {
      flashY = 42;
      box(ctx, 76, 26, 168, 12, "#08121c");
      box(ctx, 77, 27, 166, 10, "#3a2a18");
      const frac = clamp(rival.hp / rival.maxHp, 0, 1);
      box(ctx, 78, 28, Math.round(164 * frac), 8, frac > 0.35 ? "#ffd166" : "#ff7a4d");
      drawText(ctx, rival.name, 82, 29, "#fff3d6", 7, "left");
      drawText(ctx, rival.rematch ? "REMATCH" : "RIVAL", 238, 29, "#ffb347", 7, "right");
    }

    // Flash message.
    if (s.flash > 0) {
      const fw = Math.max(110, s.flashText.length * 6 + 18);
      ctx.globalAlpha = Math.min(1, s.flash * 2);
      box(ctx, 160 - fw / 2, flashY, fw, 15, "#08121c");
      box(ctx, 160 - fw / 2, flashY, fw, 1, "#31465c");
      drawText(ctx, s.flashText, 160, flashY + 4, "#ffe27a", 8, "center");
      ctx.globalAlpha = 1;
    }

    // Bottom hint.
    if (s.mode === "playing" && s.phase === "play") {
      if (s.carried >= 0) {
        drawText(ctx, "RETURN TO LANDING PAD", 160, 229, "#ffcf5a", 8, "center");
      } else if (cfg.id === "1-3") {
        drawText(ctx, "RESCUE THE TEAM - BREAK THE WARDEN'S CORES", 160, 229, "#cfe0ef", 7, "center");
      } else if (cfg.id === "2-2") {
        drawText(ctx, "RESCUE THE TEAM - BREAK THE RIME ACE", 160, 229, "#cfe0ef", 8, "center");
      } else if (cfg.id === "2-3") {
        drawText(ctx, "RESCUE THE TEAM - BREAK THE LEVIATHAN", 160, 229, "#cfe0ef", 8, "center");
      } else if (cfg.id === "2-1") {
        drawText(ctx, "FLY LOW NEAR EXPLORERS - X BOOST WHEN READY", 160, 229, "#cfe0ef", 7, "center");
      } else if (cfg.tutorialPulse) {
        drawText(ctx, "FLY LOW NEAR EXPLORERS - Y NOVA PULSE WHEN READY", 160, 229, "#cfe0ef", 7, "center");
      } else if (cfg.rival) {
        drawText(ctx, `RESCUE THE TEAM - BREAK ${cfg.rivalName || "THE RIVAL"}`, 160, 229, "#cfe0ef", 7, "center");
      } else if (bossRequired(cfg)) {
        drawText(ctx, `RESCUE THE TEAM - BREAK THE ${cfg.bossName || "BOSS"}`, 160, 229, "#cfe0ef", 7, "center");
      } else if (cfg.gauntlet) {
        drawText(ctx, "RESCUE THE TEAM - RUN THE IRON GAUNTLET", 160, 229, "#cfe0ef", 8, "center");
      } else {
        drawText(ctx, "FLY LOW NEAR EXPLORERS TO RESCUE", 160, 229, "#cfe0ef", 8, "center");
      }
    }
  }

  function drawTutorialPrompt(ctx) {
    const cfg = LEVELS[s.level - 1];
    if (!(cfg.tutorialBoost || cfg.tutorialPulse) || s.tutorialDone || s.tutorialTimer <= 0 || s.phase !== "play") return;
    const pulse = Math.floor(s.time * 5) % 2 === 0;
    const isPulse = Boolean(cfg.tutorialPulse);
    const col = pulse ? (isPulse ? "#c7a6ff" : "#8ff2ff") : "#e8fbff";
    box(ctx, 50, 40, 220, 20, "#08121c");
    box(ctx, 50, 40, 220, 1, col);
    box(ctx, 50, 59, 220, 1, col);
    drawText(ctx, isPulse ? "NEW VERB: PRESS Y FOR NOVA PULSE" : "NEW VERB: PRESS X TO BOOST", 160, 46, col, 9, "center");
  }

  function drawIntroBanner(ctx, cfg) {
    ctx.globalAlpha = 0.88;
    box(ctx, 0, 76, W, 88, "#08121c");
    ctx.globalAlpha = 1;
    box(ctx, 0, 76, W, 2, cfg.accent);
    box(ctx, 0, 162, W, 2, cfg.accent);
    drawText(ctx, cfg.sector, 160, 84, cfg.accent, 8, "center");
    drawText(ctx, cfg.name, 160, 97, cfg.banner, 20, "center");
    drawText(ctx, cfg.tagline, 160, 121, "#cfe0ef", 7, "center");
    cfg.intro.forEach((line, i) => {
      drawText(ctx, line, 160, 133 + i * 11, "#dbe8f5", 8, "center");
    });
    const blink = Math.floor(s.time * 5) % 2 === 0;
    const footer = `CYCLE ${s.cycle} ${tierLabelForCycle(s.cycle)}  //  GET READY`;
    drawText(ctx, footer, 160, 153, blink ? cfg.banner : "#8a744a", 7, "center");
  }

  function drawCardPanel(ctx, x, y, w, h, border, fill = "#08121c") {
    box(ctx, x + 2, y + 2, w, h, "#02040a");
    box(ctx, x, y, w, h, fill);
    box(ctx, x, y, w, 2, border);
    box(ctx, x, y + h - 2, w, 2, border);
    box(ctx, x, y, 2, h, border);
    box(ctx, x + w - 2, y, 2, h, border);
    box(ctx, x + 4, y + 4, w - 8, 1, "#1d3a57");
    box(ctx, x + 4, y + h - 5, w - 8, 1, "#122036");
  }

  function drawDeathFx(ctx, beat, camX) {
    const sx = Math.round(wrapX(beat.x - camX));
    const sy = Math.round(beat.y);
    const elapsed = Math.max(0, beat.elapsed || 0);
    const big = beat.kind === "dying";
    for (let ring = 0; ring < 2; ring++) {
      const rt = clamp((elapsed - ring * 0.12) / 0.55, 0, 1);
      if (rt <= 0) continue;
      const rad = 6 + rt * (big ? 46 : 34);
      const col = ring === 0 ? (rt < 0.55 ? "#ffe27a" : "#ff8a5c") : "#8ff2ff";
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2 + ring * 0.2 + rt * 0.5;
        const px = sx + Math.cos(a) * rad;
        const py = sy + Math.sin(a) * rad * 0.82;
        if (py < 24 || py > H) continue;
        box(ctx, px - 1, py - 1, 2, 2, col);
      }
    }
    const flashDur = big ? 0.55 : 0.42;
    if (elapsed < flashDur) {
      const k = 1 - elapsed / flashDur;
      const rad = Math.max(2, Math.round(k * (big ? 20 : 15)));
      drawPixelDisc(ctx, sx, sy, rad, "#ff9f6b", "#fff3b0");
      drawPixelDisc(ctx, sx, sy, Math.max(1, rad - 4), "#fff3b0", "#ffffff");
    }
    // Visible wreck / debris.
    const fall = Math.min(24, elapsed * 34);
    if (elapsed < (big ? 1.5 : 0.8)) {
      box(ctx, sx - 8, sy + fall - 2, 16, 5, "#6d7a8a");
      box(ctx, sx - 4, sy + fall - 5, 8, 4, "#c9d6e2");
      box(ctx, sx + 9, sy + fall, 5, 3, "#ff7a3d");
      if (Math.floor(elapsed * 16) % 2 === 0) {
        box(ctx, sx - 3, sy + fall - 1, 3, 3, "#ffdd55");
      }
    }
    // Smoke puffs.
    for (let i = 0; i < 4; i++) {
      const st = Math.max(0, elapsed * 1.2 - i * 0.1);
      if (st <= 0) continue;
      const px = Math.round(sx + Math.sin(i * 2.1 + beat.x) * 11 + (i - 1.5) * 4);
      const py = Math.round(sy - st * 22 - i * 2);
      const sz = i % 2 === 0 ? 4 : 3;
      box(ctx, px, py, sz, sz, i % 2 === 0 ? "#6e4a42" : "#3a2622");
    }
  }

  function drawHitCallout(ctx, beat) {
    if (!beat) return;
    const causeLine = CAUSE_TEXT[beat.cause] || CAUSE_TEXT["SHIP LOST"];
    if (beat.kind === "hit") {
      drawCardPanel(ctx, 36, 78, 248, 64, "#ff7a6b");
      drawText(ctx, "SHIP HIT!", 161, 86, "#2b0d08", 16, "center");
      drawText(ctx, "SHIP HIT!", 160, 85, "#ffd6c2", 16, "center");
      drawText(ctx, beat.cause, 160, 106, "#ffe27a", 8, "center");
      drawText(ctx, causeLine, 160, 117, "#dcecff", 7, "center");
      drawText(
        ctx,
        `${beat.lives} ${beat.lives === 1 ? "LIFE" : "LIVES"} LEFT - RESPAWNING`,
        160,
        129,
        "#ff9f9f",
        8,
        "center",
      );
    } else {
      drawCardPanel(ctx, 18, 74, 284, 82, "#ff5548", "#0b0308");
      drawText(ctx, "SHIP LOST", 161, 83, "#000000", 18, "center");
      drawText(ctx, "SHIP LOST", 160, 82, "#ff8a7a", 18, "center");
      drawText(ctx, beat.cause, 160, 103, "#ffe27a", 8, "center");
      drawText(ctx, causeLine, 160, 116, "#dcecff", 8, "center");
      drawText(ctx, "NO LIVES LEFT - PATROL DOWN", 160, 135, "#ff9f9f", 8, "center");
    }
  }

  function drawClearCard(ctx) {
    const beat = s.beat;
    if (!beat) return;
    const cfg = LEVELS[s.level - 1];
    const elapsed = beat.elapsed || 0;
    const canSkip = elapsed >= STAGE_SKIP_DELAY;
    const pulse = Math.floor(s.time * 4) % 2 === 0;
    const x = 12;
    const y = 92;
    const w = 296;
    const h = 100;
    drawCardPanel(ctx, x, y, w, h, cfg.accent, "#08121c");
    drawText(ctx, "STAGE CLEAR", 161, 100, "#1a1208", 18, "center");
    drawText(ctx, "STAGE CLEAR", 160, 99, "#ffe27a", 18, "center");
    drawText(ctx, `${cfg.id} ${cfg.name}`, 160, 120, cfg.accent, 10, "center");
    const story = CLEAR_STORIES[cfg.id] || "The sector is secure.";
    wrapLines(story, 46).slice(0, 2).forEach((line, i) => {
      drawText(ctx, line, 160, 136 + i * 10, "#dcecff", 8, "center");
    });
    drawText(
      ctx,
      `SCORE ${Math.floor(s.score)}   BONUS +${beat.bonus}${s.cycle > 1 ? `   CYCLE ${s.cycle}` : ""}`,
      160,
      160,
      "#ffdd55",
      8,
      "center",
    );
    drawText(ctx, `NEXT: ${beat.nextName}`, 160, 171, "#9fd4ff", 8, "center");
    if (canSkip) {
      drawText(ctx, "A / B / X  CONTINUE", 160, 184, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      drawText(ctx, "SECURING THE SECTOR...", 160, 184, "#7f9cc4", 7, "center");
    }
  }

  function drawWorldClearCard(ctx) {
    const beat = s.beat;
    if (!beat) return;
    const elapsed = beat.elapsed || 0;
    const canSkip = elapsed >= STAGE_SKIP_DELAY;
    const pulse = Math.floor(s.time * 4) % 2 === 0;
    const worldN = beat.world || 1;
    const nextWorld = beat.nextWorld || worldN + 1;
    const nextWorldName = beat.nextWorldName || "AURORA RIFT";
    const story = beat.story || WORLD_STORIES[worldN] || "The frontier is secure.";
    drawCardPanel(ctx, 12, 78, 296, 120, "#ffcf5a", "#08121c");
    drawText(ctx, `WORLD ${worldN} CLEAR`, 161, 86, "#1a1208", 18, "center");
    drawText(ctx, `WORLD ${worldN} CLEAR`, 160, 85, "#ffe27a", 18, "center");
    drawText(ctx, `${beat.worldName || ""} SECURED`, 160, 107, "#8fe8ff", 9, "center");
    wrapLines(story, 48).slice(0, 4).forEach((line, i) => {
      drawText(ctx, line, 160, 122 + i * 10, "#dcecff", 8, "center");
    });
    drawText(
      ctx,
      `SCORE ${Math.floor(s.score)}  BONUS +${beat.bonus}${s.cycle > 1 ? `  CYCLE ${s.cycle}` : ""}`,
      160,
      165,
      "#ffdd55",
      8,
      "center",
    );
    drawText(ctx, `NEXT: WORLD ${nextWorld} - ${nextWorldName} // ${beat.nextName || ""}`, 160, 177, "#9fd4ff", 7, "center");
    if (canSkip) {
      drawText(ctx, `A / B / X  ENTER ${nextWorldName}`, 160, 190, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      drawText(ctx, "THE FRONTIER CALLS...", 160, 190, "#7f9cc4", 7, "center");
    }
  }

  function drawCampaignClearCard(ctx) {
    const beat = s.beat;
    if (!beat) return;
    const elapsed = beat.elapsed || 0;
    const canSkip = elapsed >= CAMPAIGN_SKIP_DELAY;
    const pulse = Math.floor(s.time * 4) % 2 === 0;
    const next = nextCycle(s.cycle);
    const nt = cycleTuning(next);
    drawCardPanel(ctx, 12, 58, 296, 142, "#8ff2ff", "#08121c");
    drawText(ctx, `CYCLE ${s.cycle} CLEAR`, 161, 65, "#0c2028", 18, "center");
    drawText(ctx, `CYCLE ${s.cycle} CLEAR`, 160, 64, "#ffe27a", 18, "center");
    drawText(ctx, "OBSIDIAN CITADEL SECURED - CAMPAIGN COMPLETE", 160, 87, "#8ff2ff", 8, "center");
    wrapLines(CAMPAIGN_STORY, 48).slice(0, 4).forEach((line, i) => {
      drawText(ctx, line, 160, 101 + i * 10, "#dcecff", 8, "center");
    });
    drawText(
      ctx,
      `SCORE ${Math.floor(s.score)}  LIVES ${s.lives}  TIME ${Math.floor(s.runTime)}s`,
      160,
      145,
      "#ffdd55",
      8,
      "center",
    );
    drawText(
      ctx,
      `RESCUED ${s.runRescuedTotal}  STAGES ${s.runStagesCleared}/${TOTAL_LEVELS}  BONUS +${beat.bonus}`,
      160,
      156,
      "#9fd4ff",
      7,
      "center",
    );
    drawText(
      ctx,
      `NEXT: CYCLE ${next}  ENEMY x${fmtMul(nt.enemyHpMul)} BONUS x${fmtMul(nt.bonusMul)} SCORE x${fmtMul(nt.scoreMul)}`,
      160,
      169,
      "#7dffcf",
      7,
      "center",
    );
    if (canSkip) {
      drawText(ctx, "A / B / X / Y  FINISH", 160, 186, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      drawText(ctx, "THE SIGNAL REPEATS BEYOND THE CITADEL...", 160, 186, "#7f9cc4", 7, "center");
    }
  }

  function drawWinBanner(ctx) {
    const next = nextCycle(s.cycle);
    const nt = cycleTuning(next);
    drawCardPanel(ctx, 12, 54, 296, 146, "#ffcf5a", "#08121c");
    drawText(ctx, "FRONTIER SECURED", 161, 62, "#1a1208", 18, "center");
    drawText(ctx, "FRONTIER SECURED", 160, 61, "#ffe27a", 18, "center");
    drawText(ctx, `CYCLE ${s.cycle} COMPLETE - OBSIDIAN CITADEL HELD`, 160, 83, "#8ff2ff", 8, "center");
    wrapLines(CAMPAIGN_STORY, 48).slice(0, 4).forEach((line, i) => {
      drawText(ctx, line, 160, 98 + i * 10, "#dcecff", 8, "center");
    });
    drawText(
      ctx,
      `FINAL SCORE ${Math.floor(s.score)}  RESCUED ${s.runRescuedTotal}  TIME ${Math.floor(s.runTime)}s`,
      160,
      144,
      "#ffdd55",
      8,
      "center",
    );
    drawText(
      ctx,
      `NEXT CYCLE ${next}: ENEMY x${fmtMul(nt.enemyHpMul)} BONUS x${fmtMul(nt.bonusMul)} SCORE x${fmtMul(nt.scoreMul)}`,
      160,
      158,
      "#ff9f6b",
      7,
      "center",
    );
    const blink = Math.floor(s.time * 4) % 2 === 0;
    drawText(ctx, `A / START  BEGIN CYCLE ${next}`, 160, 178, blink ? "#fff3b0" : "#ffb347", 8, "center");
  }

  function drawOverBanner(ctx) {
    drawCardPanel(ctx, 18, 86, 284, 62, "#ff5548", "#0b0308");
    drawText(ctx, "RANGER DOWN", 161, 94, "#000000", 18, "center");
    drawText(ctx, "RANGER DOWN", 160, 93, "#ff8a7a", 18, "center");
    const msg = s.message || "SHIP LOST - The patrol ship went down.";
    wrapLines(msg, 46).slice(0, 2).forEach((line, i) => {
      drawText(ctx, line, 160, 115 + i * 10, "#ffd6ce", 8, "center");
    });
    drawText(ctx, "RETRY TO RE-ENTER THE STAGE", 160, 136, "#ff9f9f", 8, "center");
  }

  function renderPlayfield(ctx) {
    const cfg = LEVELS[s.level - 1];
    const camX = wrapX(s.ship.x - 160);
    const bands = cfg.sky;
    const bandH = Math.ceil(178 / bands.length);
    for (let i = 0; i < bands.length; i++) {
      box(ctx, 0, i * bandH, W, bandH + 1, bands[i]);
    }
    drawSunOrMoon(ctx, cfg, camX);
    drawParallax(ctx, cfg, camX);
    drawGround(ctx, cfg, camX);
    drawPad(ctx, cfg, camX);
    drawExplorers(ctx, camX);
    drawObstacles(ctx, cfg, camX);
    drawPickups(ctx, camX);
    drawLightning(ctx, camX);
    drawParticles(ctx, camX);
    drawPulseFx(ctx, camX);
    drawBullets(ctx, camX);
    drawEnemies(ctx, camX);
    if (s.rival && s.rival.alive) {
      const rsx = Math.round(wrapX(s.rival.x - camX));
      if (rsx > -34 && rsx < W + 34) {
        drawRival(ctx, s.rival, rsx, Math.round(s.rival.y));
      }
    }
    if (s.boss && !s.boss.dead) {
      const bsx = Math.round(wrapX(s.boss.x - camX));
      if (bsx > -48 && bsx < W + 48) {
        drawBoss(ctx, s.boss, bsx, Math.round(s.boss.y));
      }
    }
    drawEnemyBullets(ctx, camX);

    const beat = s.beat;
    const deathBeat = beat && (beat.kind === "hit" || beat.kind === "dying");
    if (deathBeat) {
      drawDeathFx(ctx, beat, camX);
    } else {
      const shipSX = Math.round(wrapX(s.ship.x - camX));
      const blink =
        s.ship.invuln > 0 &&
        Math.floor(s.time * 16) % 2 === 0 &&
        s.phase === "play";
      if (!blink) {
        drawShip(ctx, shipSX, Math.round(s.ship.y), s.ship.facing, s.carried >= 0);
      }
    }
  }

  function render(ctx, alpha) {
    void alpha;
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    if (s.mode === "title") {
      renderTitle(ctx);
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      return;
    }
    const cfg = LEVELS[s.level - 1];
    let shakeX = 0;
    let shakeY = 0;
    const beat = s.beat;
    if (beat && (beat.kind === "hit" || beat.kind === "dying") && s.phase !== "clear") {
      const el = Math.max(0, beat.elapsed || 0);
      if (el < 0.34) {
        const amp = (1 - el / 0.34) * 4.5;
        shakeX = Math.round(Math.sin(el * 94) * amp);
        shakeY = Math.round(Math.cos(el * 73) * amp);
      }
    }
    ctx.save();
    if (shakeX || shakeY) ctx.translate(shakeX, shakeY);
    renderPlayfield(ctx);
    ctx.restore();

    drawHUD(ctx, cfg);
    drawTutorialPrompt(ctx);

    if (s.mode === "playing") {
      if (s.phase === "intro") drawIntroBanner(ctx, cfg);
      else if (s.phase === "hit" || s.phase === "dying") drawHitCallout(ctx, s.beat);
      else if (s.phase === "clear") drawClearCard(ctx);
      else if (s.phase === "worldclear") drawWorldClearCard(ctx);
      else if (s.phase === "campaignclear") drawCampaignClearCard(ctx);
    } else if (s.mode === "won") {
      drawWinBanner(ctx);
    } else if (s.mode === "over") {
      drawOverBanner(ctx);
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    const cfg = LEVELS[Math.max(0, Math.min(TOTAL_LEVELS - 1, s.level - 1))];
    const displayCycle = normalizeCycle(s.mode === "title" ? titleCycleNow() : s.cycle);
    const displayTierKey = tierKeyForCycle(displayCycle);
    let label = "";
    if (s.mode === "title") {
      label = "RANGER VEGA // FOUR-FRONTIER PATROL";
    } else if (s.mode === "won") {
      label = "OBSIDIAN CITADEL SECURED";
    } else if (s.mode === "over") {
      label = s.message || "RANGER DOWN";
    } else if (s.phase === "hit") {
      label = "SHIP HIT - RESPAWNING";
    } else if (s.phase === "dying") {
      label = "SHIP LOST";
    } else if (s.phase === "clear") {
      label = "STAGE CLEAR";
    } else if (s.phase === "worldclear") {
      label = `WORLD ${cfg.world} CLEAR`;
    } else if (s.phase === "campaignclear") {
      label = `CYCLE ${s.cycle} CLEAR`;
    } else {
      label = `W${cfg.world}-${cfg.stage} ${cfg.short} RESCUED ${s.rescued}/${s.explorers.length}`;
    }
    const fuel = Math.max(0, Math.ceil(s.fuel));
    const hasCheckpoint =
      s.mode === "title"
        ? Boolean(s.restoredCheckpoint)
        : s.mode === "won" || s.phase === "campaignclear"
          ? Boolean(s.pendingNextCheckpoint)
          : Boolean(s.stageCheckpoint);
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: s.level,
      levels: TOTAL_LEVELS,
      world: cfg.world,
      stage: cfg.stage,
      cycle: displayCycle,
      tier: displayTierKey,
      tierKey: displayTierKey,
      tierLabel: tierLabelForCycle(displayCycle),
      worldName: cfg.worldName,
      stageName: cfg.name,
      name: cfg.name,
      lives: s.lives,
      time: Math.floor(s.runTime),
      fuel,
      label,
      message: s.message,
      phase: s.phase,
      verbReady:
        cfg.world === 2 && s.phase === "play" && s.ship.boostCd <= 0 && s.ship.boostTimer <= 0
          ? "boost"
          : null,
      boostActive: s.ship.boostTimer > 0,
      boostReady: cfg.world >= 2 && s.ship.boostCd <= 0 && s.ship.boostTimer <= 0,
      pulseReady: cfg.world >= 3 && s.ship.pulseCd <= 0 && s.ship.pulseTimer <= 0,
      pulseActive: s.ship.pulseTimer > 0,
      yVerbReady:
        cfg.world >= 3 && s.phase === "play" && s.ship.pulseCd <= 0 && s.ship.pulseTimer <= 0
          ? "pulse"
          : null,
      tutorialDone: s.tutorialDone,
      checkpointAvailable: hasCheckpoint,
      beat: s.beat
        ? {
            kind: s.beat.kind,
            elapsed: Math.round((s.beat.elapsed || 0) * 1000) / 1000,
            timer: Math.round(Math.max(0, s.beat.timer) * 1000) / 1000,
            total: s.beat.total,
            cause: s.beat.cause || "",
            lives: s.beat.lives == null ? null : s.beat.lives,
            bonus: s.beat.bonus == null ? null : s.beat.bonus,
          }
        : null,
      ship: {
        x: Math.round(s.ship.x * 10) / 10,
        y: Math.round(s.ship.y * 10) / 10,
        facing: s.ship.facing,
        boostCd: Math.round(s.ship.boostCd * 100) / 100,
        boostTimer: Math.round(s.ship.boostTimer * 100) / 100,
        pulseCd: Math.round(s.ship.pulseCd * 100) / 100,
        pulseTimer: Math.round(s.ship.pulseTimer * 100) / 100,
      },
      explorers: s.explorers.map((e) => ({ x: e.x, state: e.state })),
      boss:
        s.boss && !s.boss.dead
          ? {
              x: s.boss.x,
              y: s.boss.y,
              hp: s.boss.hp,
              maxHp: s.boss.maxHp,
              name: s.boss.name,
              phase: s.boss.phase,
              maxPhase: s.boss.maxPhase,
            }
          : null,
      rival:
        s.rival && s.rival.alive
          ? {
              x: s.rival.x,
              y: s.rival.y,
              hp: s.rival.hp,
              maxHp: s.rival.maxHp,
              name: s.rival.name,
              rematch: Boolean(s.rival.rematch),
            }
          : null,
      threats: s.enemyBullets.map((b) => ({
        x: Math.round(b.x),
        y: Math.round(b.y),
        vx: Math.round(b.vx),
        vy: Math.round(b.vy),
      })),
      lightning: s.lightning
        ? { x: s.lightning.x, timer: s.lightning.timer, struck: s.lightning.struck }
        : null,
      pickups: s.pickups
        .filter((p) => !p.taken)
        .map((p) => ({ x: p.x, y: p.y, type: p.type })),
      enemies: s.enemies
        .filter((e) => e.alive)
        .map((e) => ({
          x: e.x,
          y: e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y,
          kind: e.kind,
        })),
    };
  }

  function getCheckpoint() {
    if (s.mode === "title") {
      return s.restoredCheckpoint ? { ...s.restoredCheckpoint } : null;
    }
    if (s.mode === "won" || s.phase === "campaignclear") {
      return s.pendingNextCheckpoint ? { ...s.pendingNextCheckpoint } : null;
    }
    const cfg = LEVELS[Math.max(0, Math.min(TOTAL_LEVELS - 1, s.level - 1))];
    if (!s.stageCheckpoint && s.mode !== "over") return null;
    const entryLives =
      s.stageCheckpoint && Number.isInteger(s.stageCheckpoint.lives)
        ? s.stageCheckpoint.lives
        : Math.max(1, Math.min(START_LIVES, s.lives | 0));
    return {
      v: 1,
      seed: Number(s.seed) || 1,
      level: s.level,
      world: cfg.world,
      stage: cfg.stage,
      cycle: s.cycle,
      score: Math.floor(s.score),
      lives: Math.max(1, Math.min(START_LIVES, entryLives)),
    };
  }

  reset(seed, { checkpoint, progress });
  return { reset, startRun, update, render, getState, getCheckpoint };
}
