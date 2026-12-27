// LDL-008 Lantern Labyrinth
// Identity: lamplighter Wisp in the Hollow Library.
// Wave 3.2 full campaign: four worlds, twelve stages.
//   World 1 Hollow Library   - 1-1 Lantern Halls / 1-2 Whisper Vault / 1-3 Midnight Spire
//   World 2 Gloam Undercroft - 2-1 Dusk Landing (safe B Douse tutorial) / 2-2 Quill's Toll
//                              (rival Morrow Quill) / 2-3 Eclipse Lectern (Gloam Curator)
//   World 3 Cinder Scriptorium - 3-1 Ember Margin (safe X Cinder Step tutorial)
//                              3-2 The Redactor's Desk (rival Vesper Errata)
//                              3-3 The Burning Index (Cinder Abbot + Cinder Seal reward)
//   World 4 The Unwritten Archive - 4-1 The Blank Stacks (gauntlet)
//                              4-2 Quill's Rematch (Morrow Quill returns)
//                              4-3 The Last Page (multi-phase The Unwritten + epilogue)
// Controls: D-pad move, A Flare, B Douse (World 2 mastery), X Cinder Step
// (World 3 mastery, optional dash). Baseline D-pad + A clears all 12 stages.
// START/Home are owned by the console shell.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import { beep } from "../engine/audio.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  emptyProgress,
  normalizeProgress,
  normalizeTierKey,
  isTierUnlocked,
  tierKeyForCycle,
  tierLabelForCycle,
  standardTierCycle,
  ascendStartCycle,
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

const COLS = 19;
const ROWS = 13;
const TILE = 16;
const OX = Math.floor((W - COLS * TILE) / 2); // 8
const OY = 16;

const LEVELS_TOTAL = 12;
const CHECKPOINT_VERSION = 1;
const STAGE_SEED_MIX = 0x9e3779b9;

const START_LIVES = 3;
const MAX_LIVES = 5;
const PLAYER_SPEED = 82;
const PLAYER_RADIUS = 4.0;
const CORNER_ASSIST = 9;
const CORNER_NUDGE_SPEED = 130;
const LANE_SNAP_SPEED = 96;
const INPUT_BUFFER_TIME = 0.12;
const INVULN_TIME = 2.2;
const SHIELD_INVULN = 1.15;

const FLARE_COOLDOWN = 3.6;
const FLARE_COOLDOWN_AURA = 2.4;
const FLARE_RADIUS = 106;
const AURA_FLARE_MULT = 1.32;
const FLARE_STUN = 3.0;
const FLARE_FX_TIME = 0.42;

// B Douse: snuff the lantern briefly to slip past shadows unseen.
const DOUSE_TIME = 2.4;
const DOUSE_COOLDOWN = 4.2;
const DOUSE_FX_TIME = 0.42;
const DOUSE_VEIL_TIME = 1.4;
const RIVAL_STUN = 3.6;

// X Cinder Step: optional World 3 mastery verb - a short ember dash that
// ignores nothing (walls still stop it) and never replaces D-pad movement.
const CINDER_STEP_CD = 2.8;
const CINDER_STEP_TIME = 0.16;
const CINDER_STEP_SPEED = 300;
const CINDER_STEP_FX = 0.36;
const CINDER_STEP_GRACE = 0.22;

const AURA_TIME = 7.0;
const AURA_RADIUS = 46;
const SLOW_TIME = 6.0;
const MULT_TIME = 8.0;

const BANNER_TIME = 2.2;
const CLEAR_TIME = 2.4; // stage/wing clear card hold (2.0-3.0s band)
const WORLD_CLEAR_TIME = 2.8; // World 1 story-bearing clear beat (still 2.0-3.0s)
const FINAL_CLEAR_TIME = 3.6; // campaign-complete dawn beat before state = won
const CLEAR_SKIP_AFTER = 0.4;
const VICTORY_SKIP_AFTER = 0.8;
const HIT_BEAT_TIME = 1.0; // life-loss callout before respawn with invuln
const DEFEAT_BEAT_TIME = 1.8; // last-light beat before state = over
const HIT_FLASH_TIME = 0.2;
const HIT_DIM_TIME = 0.24;
const HIT_SHAKE_TIME = 0.22;
const CLEAR_FLASH_TIME = 0.45;
const OVER_MESSAGE = "Wisp's lantern gutters out, and the Hollow Library falls dark... for now.";
const WORLD1_CLEAR_MESSAGE =
  "The Heart Lantern blazes atop the Midnight Spire. Wisp's light wakes the Hollow Library, and the shadows melt back between the shelves.";
const WORLD2_CLEAR_MESSAGE =
  "The Gloam Curator bows into the dark! Wisp claims the Dawn Ember, Morrow Quill returns the stolen wicks, and the Gloam Undercroft glows. Beyond the shelves, the Cinder Scriptorium turns its first page...";
const WORLD3_CLEAR_MESSAGE =
  "The Cinder Abbot banks the furnace and lays down the Burning Index. Wisp takes the Cinder Seal, and embers settle into moonlit vellum. Beyond the last shelf, the Unwritten Archive opens its blank pages...";
const FINAL_WIN_MESSAGE =
  "The Unwritten is written back into the world! Every erased story returns to the shelves, and Wisp sets the Last Lantern where the blank book used to be. Dawn spills across all four wings. Campaign complete!";
const WIN_MESSAGE = FINAL_WIN_MESSAGE;

const tileCenterX = (c) => OX + c * TILE + TILE / 2;
const tileCenterY = (r) => OY + r * TILE + TILE / 2;

// --- Original pixel lettering (5x7 glyphs) for the title logo ---------------
const GLYPHS = {
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
};

function stageSeed(runSeed, lvl, cycle = 1) {
  let s = Number(runSeed);
  if (!Number.isFinite(s)) s = 1;
  let h = (Math.floor(s) >>> 0) ^ Math.imul(lvl | 0, STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return mixCycleSeed((h >>> 0) || 1, cycle);
}

const LEVELS = [
  {
    id: "lantern-halls",
    world: 1,
    stage: 1,
    worldName: "HOLLOW LIBRARY",
    stageName: "LANTERN HALLS",
    tip: "A FLARE · LIGHT EVERY BEACON",
    name: "Lantern Halls",
    short: "HALLS",
    intro: "Relight the five study beacons before the shelved shadows wake.",
    clearLine: "Warm light returns to the Halls. Far below, the Whisper Vault stirs...",
    palette: {
      bg: "#070a14",
      floorA: "#11172b",
      floorB: "#141b33",
      floorLine: "#1b2542",
      floorAccent: "#2a3a66",
      floorAccent2: "#8a6a3a",
      wallTop: "#2b3354",
      wallFace: "#222944",
      wallSide: "#1a2036",
      wallEdge: "#4a578c",
      wallShadow: "#131829",
      wallAccent: "#b98a4a",
      hudBg: "#0a0f1f",
      hudLine: "#394570",
      hudText: "#f4e8cc",
      hudDim: "#9eb0d8",
      accent: "#ffd67a",
      accent2: "#ff9d57",
      accentSoft: "#ffeab0",
      logoTop: "#fff2b8",
      logoBottom: "#ffb24f",
      logoShadow: "#5c3414",
    },
    map: [
      "###################",
      "#.....#...........#",
      "#####.#.###.#####.#",
      "#.............#...#",
      "#.#############.#.#",
      "#.#.......#.......#",
      "#.#.#####.#.#####.#",
      "#.......#...#...#.#",
      "#.#####.###.#.###.#",
      "#.#...#.......#...#",
      "#.#.#.###.#.#.#.###",
      "#...#.....#.#.....#",
      "###################",
    ],
    start: [1, 11],
    beacons: [
      [1, 1],
      [16, 1],
      [6, 5],
      [4, 9],
      [14, 11],
    ],
    gates: [
      { c: 6, r: 1, requires: [0] },
      { c: 14, r: 3, requires: [1] },
      { c: 10, r: 5, requires: [2] },
      { c: 8, r: 7, requires: [3] },
      { c: 14, r: 10, requires: [4] },
    ],
    pickups: [
      { type: "mote", c: 3, r: 1 },
      { type: "mote", c: 11, r: 5 },
      { type: "oil", c: 9, r: 9 },
      { type: "ward", c: 15, r: 7 },
    ],
    shadows: [
      { type: "patrol", spawn: [17, 1], speed: 22, patrol: [[1, 1], [16, 1], [14, 7], [1, 11]] },
      { type: "patrol", spawn: [16, 11], speed: 23, patrol: [[16, 11], [14, 11], [4, 9], [1, 11]] },
      { type: "patrol", spawn: [9, 5], speed: 22, patrol: [[6, 5], [9, 9], [14, 7], [16, 1]] },
    ],
    boss: null,
  },
  {
    id: "whisper-vault",
    world: 1,
    stage: 2,
    worldName: "HOLLOW LIBRARY",
    stageName: "WHISPER VAULT",
    tip: "A FLARE · LIGHT EVERY BEACON",
    name: "Whisper Vault",
    short: "VAULT",
    intro: "Six beacons hum behind paired seals. Stalkers and blinking shades guard the stacks.",
    clearLine: "The Vault falls quiet. Above, the Midnight Spire cracks with violet lightning...",
    palette: {
      bg: "#051014",
      floorA: "#0c1f23",
      floorB: "#0f262b",
      floorLine: "#15343a",
      floorAccent: "#23545c",
      floorAccent2: "#3c5a78",
      wallTop: "#194148",
      wallFace: "#14343a",
      wallSide: "#0f272c",
      wallEdge: "#2e6f78",
      wallShadow: "#0a1b1f",
      wallAccent: "#7ff2e0",
      hudBg: "#071418",
      hudLine: "#21515a",
      hudText: "#dff7f4",
      hudDim: "#86b8bc",
      accent: "#8ff8e8",
      accent2: "#b092ff",
      accentSoft: "#d8fffa",
      logoTop: "#e8fffb",
      logoBottom: "#5cd8cc",
      logoShadow: "#0f3c44",
    },
    map: [
      "###################",
      "#.....#.....#.....#",
      "#.###.#.#.#.#.###.#",
      "#.................#",
      "#.###.#.#.#.#.###.#",
      "#.....#.....#.....#",
      "###.#####.#####.###",
      "#.....#.....#.....#",
      "#.###.#.#.#.#.###.#",
      "#.................#",
      "#.###.#.#.#.#.###.#",
      "#.....#.....#.....#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [9, 9],
      [9, 3],
      [1, 1],
      [17, 1],
      [1, 11],
      [17, 11],
    ],
    gates: [
      { c: 6, r: 3, requires: [0, 1] },
      { c: 12, r: 3, requires: [1, 2] },
      { c: 3, r: 6, requires: [0, 2] },
      { c: 15, r: 6, requires: [2, 3] },
      { c: 6, r: 9, requires: [2, 4] },
      { c: 12, r: 9, requires: [3, 5] },
    ],
    pickups: [
      { type: "mote", c: 7, r: 11 },
      { type: "mote", c: 3, r: 1 },
      { type: "mote", c: 15, r: 1 },
      { type: "mote", c: 15, r: 7 },
      { type: "oil", c: 9, r: 5 },
      { type: "ward", c: 15, r: 3 },
      { type: "hush", c: 3, r: 9 },
      { type: "gild", c: 15, r: 11 },
    ],
    shadows: [
      { type: "patrol", spawn: [3, 7], speed: 24, patrol: [[3, 7], [3, 9], [1, 11], [5, 9]] },
      { type: "stalker", spawn: [9, 1], speed: 34 },
      { type: "stalker", spawn: [17, 3], speed: 36 },
      { type: "blinker", spawn: [11, 1], speed: 30, blinkPeriod: 4.6, blinkActiveFor: 1.7 },
      { type: "blinker", spawn: [1, 3], speed: 31, blinkPeriod: 4.2, blinkActiveFor: 1.6 },
      { type: "blinker", spawn: [17, 9], speed: 32, blinkPeriod: 5.0, blinkActiveFor: 1.8 },
    ],
    boss: null,
  },
  {
    id: "midnight-spire",
    world: 1,
    stage: 3,
    worldName: "HOLLOW LIBRARY",
    stageName: "MIDNIGHT SPIRE",
    tip: "A FLARE · BEWARE THE SHADOW WARDEN",
    name: "Midnight Spire",
    short: "SPIRE",
    intro: "Seven beacons crown the Spire. Count-seals open with light while shifting doors blink. The Shadow Warden waits in the Hub.",
    clearLine: "The Heart Lantern wakes atop the Spire and floods the Hollow Library with dawn.",
    palette: {
      bg: "#100714",
      floorA: "#221226",
      floorB: "#28162d",
      floorLine: "#351c3c",
      floorAccent: "#5a2b5f",
      floorAccent2: "#7a3148",
      wallTop: "#4d2950",
      wallFace: "#3a1e3f",
      wallSide: "#2b1530",
      wallEdge: "#8a4a88",
      wallShadow: "#1a0c1f",
      wallAccent: "#ffae5e",
      hudBg: "#120a18",
      hudLine: "#5a2f60",
      hudText: "#ffe6e0",
      hudDim: "#c9a6cc",
      accent: "#ffae5e",
      accent2: "#ff6b8a",
      accentSoft: "#ffe0b8",
      logoTop: "#ffe0b8",
      logoBottom: "#ff7e6b",
      logoShadow: "#4a1830",
    },
    map: [
      "###################",
      "#.....#.....#.....#",
      "#..#....#.#....#..#",
      "#.....#.....#.....#",
      "###.#####.#####.###",
      "#.....#.....#.....#",
      "#.#.#..........#..#",
      "#.....#.....#.....#",
      "###.#####.#####.###",
      "#.....#.....#.....#",
      "#..#....###....#..#",
      "#.....#.....#.....#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [1, 1],
      [9, 1],
      [17, 1],
      [1, 7],
      [17, 7],
      [1, 9],
      [17, 11],
    ],
    gates: [
      { c: 9, r: 4, minLit: 1 },
      { c: 6, r: 6, minLit: 2 },
      { c: 12, r: 6, minLit: 3 },
      { c: 3, r: 4, minLit: 4 },
      { c: 15, r: 4, minLit: 5 },
      { c: 12, r: 2, phase: true, period: 5.4, openFor: 2.6, offset: 0.0 },
      { c: 15, r: 8, phase: true, period: 5.0, openFor: 2.4, offset: 2.8 },
      { c: 6, r: 10, phase: true, period: 4.6, openFor: 2.2, offset: 0.4 },
    ],
    pickups: [
      { type: "mote", c: 3, r: 1 },
      { type: "mote", c: 15, r: 1 },
      { type: "mote", c: 3, r: 5 },
      { type: "mote", c: 15, r: 9 },
      { type: "mote", c: 9, r: 7 },
      { type: "oil", c: 9, r: 3 },
      { type: "ward", c: 7, r: 9 },
      { type: "hush", c: 15, r: 11 },
      { type: "gild", c: 3, r: 3 },
      { type: "ember", c: 15, r: 5 },
    ],
    shadows: [
      { type: "patrol", spawn: [15, 9], speed: 24, patrol: [[15, 9], [13, 11], [17, 11]] },
      { type: "patrol", spawn: [17, 5], speed: 25, patrol: [[17, 5], [15, 5], [17, 7], [13, 7]] },
      { type: "stalker", spawn: [9, 2], speed: 34 },
      { type: "stalker", spawn: [3, 6], speed: 36 },
      { type: "blinker", spawn: [1, 11], speed: 31, blinkPeriod: 4.8, blinkActiveFor: 1.8 },
      { type: "blinker", spawn: [17, 3], speed: 32, blinkPeriod: 4.4, blinkActiveFor: 1.7 },
    ],
    boss: { spawn: [9, 6], hp: 4, speed: 22 },
    rival: null,
  },
  {
    id: "dusk-landing",
    world: 2,
    stage: 1,
    worldName: "THE GLOAM UNDERCROFT",
    stageName: "DUSK LANDING",
    tip: "B DOUSE HIDES YOU · A FLARE SCATTERS SHADOWS",
    name: "Dusk Landing",
    short: "DUSK",
    intro: "New verb: B Douse snuffs your lantern to slip past shadows unseen. Relight five dusk beacons to open the undercroft way.",
    clearLine: "The landing glows. A sly figure slips ahead toward the toll bridge - Morrow Quill, the Wick Thief.",
    palette: {
      bg: "#080b19",
      floorA: "#111630",
      floorB: "#151b3a",
      floorLine: "#1e274f",
      floorAccent: "#35689a",
      floorAccent2: "#8f7ae0",
      wallTop: "#2b3363",
      wallFace: "#20284e",
      wallSide: "#151b3a",
      wallEdge: "#5b6ec2",
      wallShadow: "#0c1026",
      wallAccent: "#8ef0e0",
      hudBg: "#0a0e20",
      hudLine: "#3d4a86",
      hudText: "#e6ecff",
      hudDim: "#9aa8dc",
      accent: "#9ff0e8",
      accent2: "#c4a8ff",
      accentSoft: "#e4fffb",
      logoTop: "#f0fffb",
      logoBottom: "#79d8e8",
      logoShadow: "#18305a",
    },
    map: [
      "###################",
      "#.....#.....#.....#",
      "#.###.#.###.#.###.#",
      "#.#...........#...#",
      "#.#.#########.#.#.#",
      "#...#.......#.#.#.#",
      "###.#.#####.#.#.#.#",
      "#...#.#...#.#...#.#",
      "#.#####.#.#.#####.#",
      "#.......#.#.......#",
      "#.#####.#.#######.#",
      "#.......#.........#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [9, 1],
      [1, 3],
      [17, 3],
      [1, 11],
      [17, 11],
    ],
    gates: [
      { c: 6, r: 1, requires: [0] },
      { c: 8, r: 2, requires: [0, 1] },
      { c: 12, r: 1, requires: [2] },
      { c: 2, r: 4, requires: [1, 3] },
      { c: 16, r: 4, requires: [2, 4] },
    ],
    pickups: [
      { type: "mote", c: 3, r: 1 },
      { type: "mote", c: 15, r: 1 },
      { type: "oil", c: 9, r: 5 },
      { type: "ward", c: 15, r: 7 },
      { type: "hush", c: 1, r: 9 },
      { type: "veil", c: 9, r: 9 },
      { type: "gild", c: 15, r: 11 },
    ],
    shadows: [
      { type: "patrol", spawn: [3, 7], speed: 20, patrol: [[3, 7], [7, 7], [7, 5], [3, 5]] },
      { type: "patrol", spawn: [15, 9], speed: 21, patrol: [[15, 9], [17, 9], [17, 11], [13, 11]] },
      { type: "blinker", spawn: [9, 3], speed: 25, blinkPeriod: 5.2, blinkActiveFor: 1.6 },
    ],
    boss: null,
    rival: null,
  },
  {
    id: "quills-toll",
    world: 2,
    stage: 2,
    worldName: "THE GLOAM UNDERCROFT",
    stageName: "QUILL'S TOLL",
    tip: "A FLARE REPELS MORROW QUILL · B DOUSE HIDES",
    name: "Quill's Toll",
    short: "TOLL",
    intro: "Morrow Quill, the Wick Thief, hunts lit beacons and snuffs them. Flare to repel him and keep all six burning together.",
    clearLine: "Morrow Quill drops his snuffer and flees. Ahead, the Eclipse Lectern waits.",
    palette: {
      bg: "#1a0f16",
      floorA: "#2a1824",
      floorB: "#301c2a",
      floorLine: "#402637",
      floorAccent: "#7a4c68",
      floorAccent2: "#d89a5a",
      wallTop: "#5a3650",
      wallFace: "#42263a",
      wallSide: "#2c1828",
      wallEdge: "#a36a8e",
      wallShadow: "#1c0f1a",
      wallAccent: "#ffcf8a",
      hudBg: "#190e16",
      hudLine: "#5c3650",
      hudText: "#ffe9dc",
      hudDim: "#c9a3b8",
      accent: "#ffd08a",
      accent2: "#d8a0ff",
      accentSoft: "#fff0cc",
      logoTop: "#fff0d4",
      logoBottom: "#ff9a7a",
      logoShadow: "#4a1c28",
    },
    map: [
      "###################",
      "#.......#.........#",
      "#.#####.#.#######.#",
      "#.#.....#.......#.#",
      "#.#.#####.#####.#.#",
      "#.#.......#...#.#.#",
      "#.#######.#.#.#.#.#",
      "#.......#.#.#...#.#",
      "#######.#.#.#####.#",
      "#.......#.#.......#",
      "#.#######.#######.#",
      "#.................#",
      "###################",
    ],
    start: [1, 11],
    beacons: [
      [1, 1],
      [9, 1],
      [17, 1],
      [1, 9],
      [17, 9],
      [9, 10],
    ],
    gates: [
      { c: 8, r: 1, phase: true, period: 5.4, openFor: 2.6, offset: 0 },
      { c: 8, r: 3, phase: true, period: 4.8, openFor: 2.2, offset: 1.5 },
      { c: 16, r: 3, phase: true, period: 5.0, openFor: 2.3, offset: 2.6 },
    ],
    pickups: [
      { type: "mote", c: 3, r: 1 },
      { type: "mote", c: 15, r: 1 },
      { type: "mote", c: 3, r: 9 },
      { type: "mote", c: 15, r: 9 },
      { type: "oil", c: 9, r: 5 },
      { type: "ward", c: 15, r: 5 },
      { type: "hush", c: 9, r: 7 },
      { type: "gild", c: 9, r: 11 },
      { type: "veil", c: 15, r: 11 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [5, 5],
        speed: 23,
        patrol: [[5, 5], [9, 5], [9, 3], [3, 3], [3, 5]],
      },
      {
        type: "patrol",
        spawn: [3, 7],
        speed: 24,
        patrol: [[3, 7], [7, 7], [7, 5], [1, 5], [1, 7]],
      },
      { type: "stalker", spawn: [11, 3], speed: 32 },
      { type: "stalker", spawn: [17, 5], speed: 33 },
      { type: "blinker", spawn: [15, 3], speed: 27, blinkPeriod: 4.8, blinkActiveFor: 1.7 },
    ],
    boss: null,
    rival: { name: "Morrow Quill", short: "QUILL", spawn: [17, 11], speed: 31, snuffTime: 2.6 },
  },
  {
    id: "eclipse-lectern",
    world: 2,
    stage: 3,
    worldName: "THE GLOAM UNDERCROFT",
    stageName: "ECLIPSE LECTERN",
    tip: "A FLARE STUNS THE CURATOR · B DOUSE BREAKS ITS GAZE",
    name: "Eclipse Lectern",
    short: "LECT",
    intro: "The Gloam Curator eclipses lit beacons. Flare to stun it; B Douse hides from its gaze. Relight all six and banish the Curator.",
    clearLine: "The Gloam Curator bows into the dark. Wisp claims the Dawn Ember, and the way to the Cinder Scriptorium opens...",
    palette: {
      bg: "#130914",
      floorA: "#251226",
      floorB: "#2c162e",
      floorLine: "#3b1d3f",
      floorAccent: "#743477",
      floorAccent2: "#c27a4e",
      wallTop: "#552a58",
      wallFace: "#3e1f42",
      wallSide: "#29132c",
      wallEdge: "#a45aa6",
      wallShadow: "#180b1a",
      wallAccent: "#ffc47a",
      hudBg: "#160a18",
      hudLine: "#5c2f60",
      hudText: "#ffe7ed",
      hudDim: "#cfa6cb",
      accent: "#ffbe7a",
      accent2: "#ff7fae",
      accentSoft: "#ffe4c6",
      logoTop: "#ffe6c4",
      logoBottom: "#ff7f8e",
      logoShadow: "#4a1834",
    },
    map: [
      "###################",
      "#.......#.........#",
      "#.###.#.#.#.#####.#",
      "#...#.#...#.....#.#",
      "###.#.#####.###.#.#",
      "#...#.......#...#.#",
      "#.#####.###.#.###.#",
      "#.......#...#.#...#",
      "#.#####.#.###.#.#.#",
      "#.#...#.#.....#.#.#",
      "#.#.#.#.#####.#.#.#",
      "#...#...........#.#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [1, 1],
      [17, 1],
      [1, 5],
      [17, 5],
      [1, 11],
      [17, 11],
    ],
    gates: [
      { c: 8, r: 1, phase: true, period: 5.6, openFor: 2.6, offset: 0 },
      { c: 10, r: 2, phase: true, period: 5.0, openFor: 2.4, offset: 1.7 },
      { c: 16, r: 3, phase: true, period: 4.8, openFor: 2.2, offset: 3.0 },
    ],
    pickups: [
      { type: "mote", c: 3, r: 3 },
      { type: "mote", c: 15, r: 3 },
      { type: "mote", c: 3, r: 9 },
      { type: "mote", c: 15, r: 9 },
      { type: "oil", c: 9, r: 5 },
      { type: "ward", c: 9, r: 3 },
      { type: "hush", c: 9, r: 9 },
      { type: "gild", c: 9, r: 1 },
      { type: "veil", c: 5, r: 11 },
      { type: "ember", c: 17, r: 7 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [5, 1],
        speed: 24,
        patrol: [[3, 1], [7, 1], [7, 3], [3, 3]],
      },
      {
        type: "patrol",
        spawn: [13, 1],
        speed: 25,
        patrol: [[11, 1], [15, 1], [15, 5], [11, 5]],
      },
      {
        type: "patrol",
        spawn: [3, 7],
        speed: 25,
        patrol: [[3, 7], [7, 7], [7, 9], [3, 9]],
      },
      { type: "stalker", spawn: [9, 3], speed: 34 },
      { type: "stalker", spawn: [13, 9], speed: 35 },
      { type: "blinker", spawn: [1, 7], speed: 30, blinkPeriod: 4.8, blinkActiveFor: 1.8 },
      { type: "blinker", spawn: [17, 9], speed: 31, blinkPeriod: 4.4, blinkActiveFor: 1.7 },
    ],
    boss: { name: "GLOAM CURATOR", spawn: [9, 7], hp: 5, speed: 25, eclipse: true, eclipsePeriod: 7.0 },
    rival: null,
    requireBoss: true,
  },
  {
    id: "ember-margin",
    world: 3,
    stage: 1,
    worldName: "CINDER SCRIPTORIUM",
    stageName: "EMBER MARGIN",
    tip: "X CINDER STEP DASHES · A FLARE · B DOUSE",
    name: "Ember Margin",
    short: "MARGIN",
    intro: "New verb: X Cinder Step dashes in a burst of embers. Relight seven embers to open the Scriptorium index.",
    clearLine: "The ember margin glows. Deeper in the Scriptorium, a red pen scratches out the next title...",
    palette: {
      bg: "#130c0a",
      floorA: "#241410",
      floorB: "#2a1914",
      floorLine: "#3a231a",
      floorAccent: "#5c3322",
      floorAccent2: "#b06a3a",
      wallTop: "#44261c",
      wallFace: "#331d16",
      wallSide: "#25130e",
      wallEdge: "#a55a36",
      wallShadow: "#1a0d09",
      wallAccent: "#ffb066",
      hudBg: "#1a0d0a",
      hudLine: "#5c3020",
      hudText: "#ffe8d2",
      hudDim: "#c9a28e",
      accent: "#ffc06a",
      accent2: "#ff6a4a",
      accentSoft: "#ffe8b8",
      logoTop: "#fff0c8",
      logoBottom: "#ff8a4a",
      logoShadow: "#4a1a0a",
    },
    map: [
      "###################",
      "#.....#.....#.....#",
      "#.#.#.#.#.#.#.#.#.#",
      "#.....#.....#.....#",
      "#.....#.....#.....#",
      "###################",
      "#.................#",
      "###################",
      "#.....#.....#.....#",
      "#.#.#.#.#.#.#.#.#.#",
      "#.....#.....#.....#",
      "#.....#.....#.....#",
      "###################",
    ],
    start: [9, 6],
    beacons: [
      [3, 6],
      [15, 6],
      [3, 3],
      [9, 3],
      [15, 3],
      [3, 9],
      [15, 9],
    ],
    gates: [
      { c: 3, r: 5, requires: [0] },
      { c: 9, r: 5, requires: [0, 1] },
      { c: 15, r: 5, requires: [1] },
      { c: 3, r: 7, requires: [2] },
      { c: 9, r: 7, requires: [5, 6] },
      { c: 15, r: 7, requires: [4] },
    ],
    pickups: [
      { type: "mote", c: 1, r: 1 },
      { type: "mote", c: 17, r: 1 },
      { type: "mote", c: 1, r: 3 },
      { type: "mote", c: 17, r: 3 },
      { type: "oil", c: 1, r: 4 },
      { type: "ward", c: 17, r: 4 },
      { type: "hush", c: 1, r: 8 },
      { type: "gild", c: 9, r: 9 },
      { type: "ember", c: 9, r: 1 },
      { type: "veil", c: 9, r: 11 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [1, 1],
        speed: 22,
        patrol: [[1, 1], [5, 1], [5, 4], [1, 4]],
      },
      {
        type: "patrol",
        spawn: [13, 1],
        speed: 22,
        patrol: [[13, 1], [17, 1], [17, 4], [13, 4]],
      },
      {
        type: "patrol",
        spawn: [1, 11],
        speed: 22,
        patrol: [[1, 11], [5, 11], [5, 8], [1, 8]],
      },
      {
        type: "patrol",
        spawn: [13, 11],
        speed: 22,
        patrol: [[13, 11], [17, 11], [17, 8], [13, 8]],
      },
      { type: "blinker", spawn: [9, 1], speed: 26, blinkPeriod: 4.8, blinkActiveFor: 1.7 },
    ],
    boss: null,
    rival: null,
  },
  {
    id: "redactors-desk",
    world: 3,
    stage: 2,
    worldName: "CINDER SCRIPTORIUM",
    stageName: "THE REDACTOR'S DESK",
    tip: "A FLARE REPELS VESPER ERRATA · X CINDER STEP · B DOUSE",
    name: "Redactor's Desk",
    short: "REDACT",
    intro: "Vesper Errata, the Redactor, hunts lit embers and blots them out. Flare to repel her and keep all seven burning.",
    clearLine: "Vesper Errata drops her red pen and retreats. At the heart of the Scriptorium, the Cinder Abbot stokes the Index.",
    palette: {
      bg: "#140a10",
      floorA: "#2a141c",
      floorB: "#301822",
      floorLine: "#44202e",
      floorAccent: "#7a2f44",
      floorAccent2: "#d88a5a",
      wallTop: "#552a3a",
      wallFace: "#3e1e2c",
      wallSide: "#2a121c",
      wallEdge: "#b0506e",
      wallShadow: "#1c0c12",
      wallAccent: "#ff9a86",
      hudBg: "#1a0c12",
      hudLine: "#5c2a3e",
      hudText: "#ffe6e6",
      hudDim: "#cfa2b0",
      accent: "#ff9e7a",
      accent2: "#ff5a7a",
      accentSoft: "#ffe4cc",
      logoTop: "#fff0e0",
      logoBottom: "#ff6a6a",
      logoShadow: "#4a1424",
    },
    map: [
      "###################",
      "#......##.##......#",
      "#..##..#...#..##..#",
      "#......##.##......#",
      "#########.#########",
      "#......##.##......#",
      "#..##..#...#..##..#",
      "#......##.##......#",
      "#########.#########",
      "#......##.##......#",
      "#..##..#...#..##..#",
      "#......##.##......#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [9, 9],
      [2, 2],
      [16, 2],
      [5, 6],
      [16, 6],
      [2, 10],
      [16, 10],
    ],
    gates: [
      { c: 7, r: 2, requires: [0], latch: true },
      { c: 11, r: 2, requires: [0], latch: true },
      { c: 7, r: 6, requires: [1], latch: true },
      { c: 11, r: 6, requires: [2], latch: true },
      { c: 7, r: 10, requires: [3], latch: true },
      { c: 11, r: 10, requires: [4], latch: true },
    ],
    pickups: [
      { type: "mote", c: 1, r: 1 },
      { type: "mote", c: 6, r: 1 },
      { type: "mote", c: 12, r: 1 },
      { type: "mote", c: 17, r: 1 },
      { type: "oil", c: 1, r: 3 },
      { type: "ward", c: 17, r: 3 },
      { type: "hush", c: 1, r: 5 },
      { type: "gild", c: 17, r: 5 },
      { type: "ember", c: 1, r: 7 },
      { type: "veil", c: 17, r: 7 },
      { type: "mote", c: 1, r: 9 },
      { type: "gild", c: 17, r: 9 },
      { type: "mote", c: 1, r: 11 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [1, 1],
        speed: 20,
        patrol: [[1, 1], [6, 1], [6, 3], [1, 3]],
      },
      {
        type: "patrol",
        spawn: [12, 1],
        speed: 20,
        patrol: [[12, 1], [17, 1], [17, 3], [12, 3]],
      },
      {
        type: "patrol",
        spawn: [12, 5],
        speed: 21,
        patrol: [[12, 5], [17, 5], [17, 7], [12, 7]],
      },
      { type: "blinker", spawn: [9, 5], speed: 23, blinkPeriod: 4.6, blinkActiveFor: 1.7 },
    ],
    boss: null,
    rival: {
      name: "Vesper Errata",
      short: "ERRATA",
      repelLabel: "REDACTOR",
      style: "redactor",
      spawn: [9, 2],
      speed: 26,
      snuffTime: 3.4,
    },
  },
  {
    id: "burning-index",
    world: 3,
    stage: 3,
    worldName: "CINDER SCRIPTORIUM",
    stageName: "THE BURNING INDEX",
    tip: "A FLARE STUNS THE CINDER ABBOT · X CINDER STEP EVADES",
    name: "Burning Index",
    short: "INDEX",
    intro: "The Cinder Abbot guards the Burning Index and its furnace heart flares twice. Relight all seven embers and douse the Abbot.",
    clearLine: "The Cinder Abbot banks the furnace and lays down the Index. Wisp claims the Cinder Seal; beyond the shelves, the Unwritten Archive opens...",
    palette: {
      bg: "#120c06",
      floorA: "#2a1c0c",
      floorB: "#322310",
      floorLine: "#4a3418",
      floorAccent: "#8a5a24",
      floorAccent2: "#e0a040",
      wallTop: "#5a3a1a",
      wallFace: "#402810",
      wallSide: "#2c1a0a",
      wallEdge: "#d08a3a",
      wallShadow: "#1a0f06",
      wallAccent: "#ffd070",
      hudBg: "#1a1008",
      hudLine: "#6a4420",
      hudText: "#fff0d0",
      hudDim: "#d8b48a",
      accent: "#ffd060",
      accent2: "#ff7a3a",
      accentSoft: "#fff2c0",
      logoTop: "#fff6d8",
      logoBottom: "#ff9a3a",
      logoShadow: "#4a2a0a",
    },
    map: [
      "###################",
      "#.......#.#.......#",
      "#..##...#.#..##...#",
      "#..##...#.#..##...#",
      "#.......#.#.......#",
      "###.#####.#####.###",
      "#.................#",
      "###.#####.#####.###",
      "#.......#.#.......#",
      "#..##...#.#..##...#",
      "#..##...#.#..##...#",
      "#.......#.#.......#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [9, 9],
      [2, 2],
      [6, 2],
      [12, 2],
      [16, 2],
      [2, 10],
      [16, 10],
    ],
    gates: [
      { c: 3, r: 5, requires: [0] },
      { c: 15, r: 5, requires: [0] },
      { c: 3, r: 7, requires: [1, 2] },
      { c: 15, r: 7, requires: [3, 4] },
    ],
    pickups: [
      { type: "mote", c: 1, r: 1 },
      { type: "mote", c: 7, r: 1 },
      { type: "mote", c: 11, r: 1 },
      { type: "mote", c: 17, r: 1 },
      { type: "oil", c: 1, r: 4 },
      { type: "ward", c: 17, r: 4 },
      { type: "hush", c: 7, r: 3 },
      { type: "gild", c: 11, r: 3 },
      { type: "ember", c: 1, r: 11 },
      { type: "veil", c: 17, r: 11 },
      { type: "mote", c: 7, r: 11 },
      { type: "gild", c: 11, r: 11 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [1, 1],
        speed: 21,
        patrol: [[1, 1], [7, 1], [7, 4], [1, 4]],
      },
      {
        type: "patrol",
        spawn: [11, 1],
        speed: 21,
        patrol: [[11, 1], [17, 1], [17, 4], [11, 4]],
      },
      { type: "stalker", spawn: [9, 2], speed: 26 },
      { type: "blinker", spawn: [9, 4], speed: 25, blinkPeriod: 4.8, blinkActiveFor: 1.8 },
    ],
    boss: {
      name: "CINDER ABBOT",
      spawn: [9, 6],
      hp: 5,
      speed: 21,
      style: "cinder",
      phases: 2,
      phaseNames: ["CINDER ABBOT", "FURNACE HEART"],
    },
    rival: null,
    requireBoss: true,
  },
  {
    id: "blank-stacks",
    world: 4,
    stage: 1,
    worldName: "THE UNWRITTEN ARCHIVE",
    stageName: "THE BLANK STACKS",
    tip: "A FLARE · X CINDER STEP · B DOUSE · GAUNTLET",
    name: "Blank Stacks",
    short: "STACKS",
    intro: "The Unwritten Archive: a gauntlet of blank shelves where shadows spring from every erased line. Relight eight beacons across the stacks.",
    clearLine: "Light climbs the blank stacks. At the far desk, a familiar snuffer-pole taps the floor...",
    palette: {
      bg: "#0b0d1c",
      floorA: "#161a36",
      floorB: "#1b2040",
      floorLine: "#2a315a",
      floorAccent: "#4a58a0",
      floorAccent2: "#b8c8ff",
      wallTop: "#303a6a",
      wallFace: "#232b52",
      wallSide: "#171d38",
      wallEdge: "#8a9ae0",
      wallShadow: "#10142a",
      wallAccent: "#c8d8ff",
      hudBg: "#0e1228",
      hudLine: "#3a4678",
      hudText: "#eef2ff",
      hudDim: "#a2b0dc",
      accent: "#c0d4ff",
      accent2: "#d8b4ff",
      accentSoft: "#f4f8ff",
      logoTop: "#ffffff",
      logoBottom: "#9fb8ff",
      logoShadow: "#1a2450",
    },
    map: [
      "###################",
      "###################",
      "#.................#",
      "###.#####.#####.###",
      "###.#####.#####.###",
      "###.#####.#####.###",
      "#.................#",
      "###.#####.#####.###",
      "###.#####.#####.###",
      "###.#####.#####.###",
      "#.................#",
      "###################",
      "###################",
    ],
    start: [9, 10],
    beacons: [
      [1, 10],
      [17, 10],
      [9, 6],
      [1, 6],
      [17, 6],
      [1, 2],
      [17, 2],
      [9, 2],
    ],
    gates: [
      { c: 3, r: 8, requires: [0] },
      { c: 9, r: 8, requires: [0, 1] },
      { c: 15, r: 8, requires: [1] },
      { c: 3, r: 4, requires: [3] },
      { c: 9, r: 4, phase: true, period: 5.0, openFor: 2.4, offset: 0 },
      { c: 15, r: 4, requires: [4] },
    ],
    pickups: [
      { type: "mote", c: 4, r: 10 },
      { type: "mote", c: 13, r: 10 },
      { type: "mote", c: 5, r: 6 },
      { type: "mote", c: 13, r: 6 },
      { type: "mote", c: 5, r: 2 },
      { type: "mote", c: 13, r: 2 },
      { type: "oil", c: 4, r: 6 },
      { type: "ward", c: 15, r: 6 },
      { type: "hush", c: 6, r: 10 },
      { type: "gild", c: 12, r: 10 },
      { type: "ember", c: 6, r: 2 },
      { type: "veil", c: 12, r: 2 },
      { type: "gild", c: 16, r: 6 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [1, 10],
        speed: 23,
        patrol: [[1, 10], [17, 10]],
      },
      {
        type: "patrol",
        spawn: [1, 6],
        speed: 24,
        patrol: [[1, 6], [17, 6]],
      },
      {
        type: "patrol",
        spawn: [1, 2],
        speed: 25,
        patrol: [[1, 2], [17, 2]],
      },
      { type: "stalker", spawn: [15, 10], speed: 30 },
      { type: "stalker", spawn: [3, 6], speed: 30 },
      { type: "blinker", spawn: [5, 10], speed: 27, blinkPeriod: 4.6, blinkActiveFor: 1.7 },
      { type: "blinker", spawn: [11, 6], speed: 27, blinkPeriod: 4.4, blinkActiveFor: 1.6 },
    ],
    boss: null,
    rival: null,
  },
  {
    id: "quills-rematch",
    world: 4,
    stage: 2,
    worldName: "THE UNWRITTEN ARCHIVE",
    stageName: "QUILL'S REMATCH",
    tip: "A FLARE REPELS MORROW QUILL · X CINDER STEP · B DOUSE",
    name: "Quill's Rematch",
    short: "REMATCH",
    intro: "Morrow Quill returns for one last toll, faster and bolder. Flare to repel the Wick Thief and keep seven beacons burning.",
    clearLine: "Morrow Quill tumbles back, his snuffer spent. He points toward the heart of the Archive: 'The Unwritten is turning the last page.'",
    palette: {
      bg: "#081212",
      floorA: "#102222",
      floorB: "#142a28",
      floorLine: "#1e3a36",
      floorAccent: "#386a5c",
      floorAccent2: "#c8a060",
      wallTop: "#244842",
      wallFace: "#19342f",
      wallSide: "#0f2220",
      wallEdge: "#5a9a88",
      wallShadow: "#081414",
      wallAccent: "#ffd080",
      hudBg: "#0a1818",
      hudLine: "#2e5a50",
      hudText: "#e8fff4",
      hudDim: "#9cc4b4",
      accent: "#ffe0a0",
      accent2: "#8ef0c8",
      accentSoft: "#fff4d8",
      logoTop: "#f4fff0",
      logoBottom: "#6ad8b0",
      logoShadow: "#123a32",
    },
    map: [
      "###################",
      "#.................#",
      "#.#######.#######.#",
      "#.#.............#.#",
      "#.#.###########.#.#",
      "#.#.###########.#.#",
      "#...###########...#",
      "#.#.###########.#.#",
      "#.#.###########.#.#",
      "#.#.............#.#",
      "#.#######.#######.#",
      "#.................#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [1, 11],
      [17, 11],
      [1, 1],
      [17, 1],
      [9, 3],
      [15, 6],
      [9, 9],
    ],
    gates: [
      { c: 9, r: 2, requires: [0], latch: true },
      { c: 9, r: 10, requires: [1], latch: true },
      { c: 2, r: 6, phase: true, period: 4.8, openFor: 2.3, offset: 0 },
      { c: 16, r: 6, requires: [2], latch: true },
    ],
    pickups: [
      { type: "mote", c: 5, r: 1 },
      { type: "mote", c: 13, r: 1 },
      { type: "mote", c: 5, r: 11 },
      { type: "mote", c: 13, r: 11 },
      { type: "oil", c: 1, r: 6 },
      { type: "ward", c: 17, r: 6 },
      { type: "hush", c: 3, r: 3 },
      { type: "gild", c: 12, r: 3 },
      { type: "ember", c: 3, r: 9 },
      { type: "veil", c: 6, r: 9 },
      { type: "gild", c: 12, r: 9 },
      { type: "mote", c: 8, r: 1 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [5, 1],
        speed: 23,
        patrol: [[1, 1], [17, 1]],
      },
      {
        type: "patrol",
        spawn: [1, 5],
        speed: 23,
        patrol: [[1, 1], [1, 11]],
      },
      {
        type: "patrol",
        spawn: [3, 3],
        speed: 24,
        patrol: [[3, 3], [15, 3], [15, 9], [3, 9]],
      },
      { type: "stalker", spawn: [12, 3], speed: 30 },
      { type: "stalker", spawn: [15, 8], speed: 31 },
      { type: "blinker", spawn: [8, 9], speed: 28, blinkPeriod: 4.6, blinkActiveFor: 1.7 },
    ],
    boss: null,
    rival: {
      name: "Morrow Quill",
      short: "QUILL",
      repelLabel: "WICK THIEF",
      style: "quill",
      spawn: [3, 6],
      speed: 31,
      snuffTime: 2.4,
    },
  },
  {
    id: "last-page",
    world: 4,
    stage: 3,
    worldName: "THE UNWRITTEN ARCHIVE",
    stageName: "THE LAST PAGE",
    tip: "A FLARE SEPARATES THE UNWRITTEN'S PHASES · X CINDER STEP",
    name: "The Last Page",
    short: "LAST",
    intro: "The Unwritten turns the final page, three phases of erasure deep. Flare it between phases, relight all eight beacons, and write the ending.",
    clearLine: "The Unwritten is written back into the world! Every erased story returns to the shelves, and dawn spills across all four wings.",
    palette: {
      bg: "#100e1c",
      floorA: "#211d34",
      floorB: "#282240",
      floorLine: "#3a3260",
      floorAccent: "#6a5aa8",
      floorAccent2: "#ffe090",
      wallTop: "#4a3e82",
      wallFace: "#352c60",
      wallSide: "#221c40",
      wallEdge: "#b8a8ff",
      wallShadow: "#141028",
      wallAccent: "#ffe8a0",
      hudBg: "#15122a",
      hudLine: "#5a4a98",
      hudText: "#fff6ff",
      hudDim: "#c8b8e8",
      accent: "#ffe090",
      accent2: "#b8a0ff",
      accentSoft: "#fff8dc",
      logoTop: "#fffbe8",
      logoBottom: "#d8b0ff",
      logoShadow: "#30205a",
    },
    map: [
      "###################",
      "#........#........#",
      "#.######.#.######.#",
      "#.#....#.#.#....#.#",
      "#.#.##.#.#.#.##.#.#",
      "#....#.#...#..#...#",
      "####.#.#####.##.###",
      "#....#.....#..#...#",
      "#.######.#.#.##.#.#",
      "#........#.#....#.#",
      "#.########.######.#",
      "#.................#",
      "###################",
    ],
    start: [9, 11],
    beacons: [
      [1, 11],
      [17, 11],
      [1, 1],
      [8, 1],
      [10, 1],
      [17, 1],
      [3, 5],
      [15, 5],
    ],
    gates: [
      { c: 7, r: 1, phase: true, period: 4.8, openFor: 2.3, offset: 0.6 },
      { c: 11, r: 1, phase: true, period: 4.6, openFor: 2.2, offset: 2.0 },
      { c: 1, r: 2, phase: true, period: 5.4, openFor: 2.5, offset: 2.8 },
      { c: 17, r: 2, phase: true, period: 5.2, openFor: 2.4, offset: 1.0 },
    ],
    pickups: [
      { type: "mote", c: 3, r: 11 },
      { type: "mote", c: 15, r: 11 },
      { type: "mote", c: 3, r: 1 },
      { type: "mote", c: 15, r: 1 },
      { type: "mote", c: 6, r: 3 },
      { type: "mote", c: 13, r: 7 },
      { type: "oil", c: 3, r: 3 },
      { type: "ward", c: 15, r: 3 },
      { type: "hush", c: 6, r: 7 },
      { type: "gild", c: 10, r: 7 },
      { type: "ember", c: 3, r: 9 },
      { type: "veil", c: 15, r: 9 },
      { type: "gild", c: 4, r: 5 },
      { type: "ward", c: 16, r: 5 },
      { type: "ember", c: 12, r: 5 },
    ],
    shadows: [
      {
        type: "patrol",
        spawn: [1, 1],
        speed: 22,
        patrol: [[1, 1], [6, 1]],
      },
      {
        type: "patrol",
        spawn: [12, 1],
        speed: 22,
        patrol: [[12, 1], [17, 1]],
      },
      { type: "stalker", spawn: [4, 5], speed: 29 },
      { type: "blinker", spawn: [6, 3], speed: 26, blinkPeriod: 4.6, blinkActiveFor: 1.7 },
      { type: "blinker", spawn: [14, 3], speed: 26, blinkPeriod: 4.4, blinkActiveFor: 1.6 },
    ],
    boss: {
      name: "THE UNWRITTEN",
      spawn: [9, 7],
      hp: 6,
      speed: 21,
      style: "unwritten",
      eclipse: true,
      eclipseFromPhase: 2,
      eclipsePeriod: 6.8,
      phases: 3,
      phaseNames: ["THE UNWRITTEN", "BLANK TIDE", "LAST ERASURE"],
    },
    rival: null,
    requireBoss: true,
  },
];

// --- Input helpers -----------------------------------------------------------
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

function axisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") {
    const v = input.axisX();
    if (v) return v < 0 ? -1 : 1;
  }
  const l = isDown(input, LEFT) || isHit(input, LEFT);
  const r = isDown(input, RIGHT) || isHit(input, RIGHT);
  return (r ? 1 : 0) - (l ? 1 : 0);
}

function axisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const u = isDown(input, UP) || isHit(input, UP);
  const d = isDown(input, DOWN) || isHit(input, DOWN);
  return (d ? 1 : 0) - (u ? 1 : 0);
}

function rgba(hex, alpha) {
  const h = String(hex || "#ffffff").replace("#", "");
  const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
  const n = parseInt(full, 16);
  if (!Number.isFinite(n)) return `rgba(255,255,255,${alpha})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function drawText(ctx, str, x, y, opts = {}) {
  if (!ctx || typeof ctx.fillText !== "function") return;
  text(ctx, str, x, y, opts);
}

function fillCircle(ctx, x, y, r, color) {
  if (!ctx) return;
  if (
    typeof ctx.beginPath === "function" &&
    typeof ctx.arc === "function" &&
    typeof ctx.fill === "function"
  ) {
    ctx.save?.();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore?.();
  } else {
    rect(ctx, Math.round(x - r), Math.round(y - r), Math.round(r * 2), Math.round(r * 2), color);
  }
}

function strokeCircle(ctx, x, y, r, color, lineWidth = 1) {
  if (!ctx) return;
  if (
    typeof ctx.beginPath === "function" &&
    typeof ctx.arc === "function" &&
    typeof ctx.stroke === "function"
  ) {
    ctx.save?.();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore?.();
  }
}

function wrapText(str, maxChars) {
  const words = String(str || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    if (!cur) cur = word;
    else if ((cur + " " + word).length <= maxChars) cur += " " + word;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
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
  const cfg = LEVELS[lvl - 1];
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    cycle: normalizeCycle(cp.cycle),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(MAX_LIVES, Math.floor(livesNum))),
  };
}

export function createGame({ seed = 1, checkpoint = null, progress: initialProgress } = {}) {
  let rng;
  let runSeed = seed;
  let baseSeed = seed;
  let currentSeed = seed;
  let state = "title";
  let score = 0;
  let lives = START_LIVES;
  let elapsed = 0;
  let levelTime = 0;
  let titleTime = 0;
  let message = "";
  let levelIndex = 0;

  let grid = LEVELS[0].map;
  let startTile = LEVELS[0].start;
  let beacons = [];
  let gates = [];
  let gateGrid = new Map();
  let pickups = [];
  let preparedShadows = [];
  let shadows = [];
  let boss = null;
  let bossCfg = null;
  let rival = null;
  let rivalCfg = null;

  let player = { x: 0, y: 0, facingX: 0, facingY: 1 };
  let litCount = 0;
  let invuln = 0;
  let flareCd = 0;
  let flareCdMax = FLARE_COOLDOWN;
  let flareFx = 0;
  let flareFxX = 0;
  let flareFxY = 0;
  let flareFxR = FLARE_RADIUS;
  let respawnFlash = 0;
  let gateFlash = 0;
  let douse = 0;
  let douseCd = 0;
  let douseFx = 0;

  let cinderCd = 0;
  let cinderDash = 0;
  let cinderDirX = 0;
  let cinderDirY = 1;
  let cinderFx = 0;
  let cinderGrace = 0;

  let shield = false;
  let aura = 0;
  let slow = 0;
  let multTimer = 0;

  let titleCheckpoint = null;
  let titleChoice = "new";
  let titleTierKey = "easy";
  let progress = normalizeProgress(initialProgress === undefined ? emptyProgress() : initialProgress);
  let stageCheckpoint = null;
  let cycle = 1;
  let tuning = cycleTuning(1);

  let floats = [];
  let bursts = [];
  let banner = null;
  let clearing = false;
  let clearTimer = 0;
  let clearKind = "stage";
  let clearAge = 0;
  let hitBeat = null;
  let hitFlash = 0;
  let hitDim = 0;
  let hitShake = 0;
  let clearFlash = 0;
  let sparks = [];
  let titleMotes = [];

  const moveBuffer = { x: 0, y: 0, timer: 0 };
  let lastRawAx = 0;
  let lastRawAy = 0;

  const currentLevel = () => LEVELS[levelIndex] || LEVELS[0];
  const activeMult = () => (multTimer > 0 ? 2 : 1);

  // --- Cycle scaling helpers -------------------------------------------------
  const refreshTuning = () => {
    cycle = normalizeCycle(cycle);
    tuning = cycleTuning(cycle);
  };
  const tierStartCycle = (tierOrKey = titleTierKey) => {
    const key = normalizeTierKey(tierOrKey) || "easy";
    if (key === "ascend") return ascendStartCycle(progress);
    return standardTierCycle(key) || 1;
  };
  const checkpointTierKey = () =>
    titleCheckpoint ? tierKeyForCycle(titleCheckpoint.cycle) : null;
  const canContinueCheckpoint = () =>
    !!(titleCheckpoint && titleTierKey === checkpointTierKey());
  const scoreGain = (base) => Math.round(base * activeMult() * tuning.scoreMul);
  const startLivesForCycleNumber = (c) => {
    const t = cycleTuning(normalizeCycle(c));
    let b = t.bonusMul;
    let n = 0;
    while (b >= 2 && n < MAX_LIVES - START_LIVES) {
      n += 1;
      b /= 2;
    }
    return Math.min(MAX_LIVES, START_LIVES + n);
  };
  const startLivesForCycle = () => {
    let b = tuning.bonusMul;
    let n = 0;
    while (b >= 2 && n < MAX_LIVES - START_LIVES) {
      n += 1;
      b /= 2;
    }
    return Math.min(MAX_LIVES, START_LIVES + n);
  };
  const flareRadiusScale = () => 1 + 0.12 * (tuning.bonusMul - 1);
  const flareCooldownDiv = () => 1 + 0.1 * (tuning.bonusMul - 1);
  const flareStunScale = () => 1 + 0.15 * (tuning.bonusMul - 1);
  const douseTimeNow = () => DOUSE_TIME * (1 + 0.18 * (tuning.bonusMul - 1));
  const douseCooldownNow = () => DOUSE_COOLDOWN / (1 + 0.12 * (tuning.bonusMul - 1));
  const douseVeilTimeNow = () => DOUSE_VEIL_TIME * (1 + 0.18 * (tuning.bonusMul - 1));
  const auraTimeNow = () => AURA_TIME * (1 + 0.2 * (tuning.bonusMul - 1));
  const slowTimeNow = () => SLOW_TIME * (1 + 0.2 * (tuning.bonusMul - 1));
  const multTimeNow = () => MULT_TIME * (1 + 0.2 * (tuning.bonusMul - 1));
  const cinderCooldownNow = () => CINDER_STEP_CD / (1 + 0.12 * (tuning.bonusMul - 1));
  const shieldInvulnNow = () => SHIELD_INVULN * (1 + 0.15 * (tuning.bonusMul - 1));
  const enemySpeedMul = () =>
    1 + (tuning.pressureMul - 1) * 0.9 + (tuning.enemyHpMul - 1) * 0.02;
  const enemyDetectMul = () =>
    1 + (tuning.pressureMul - 1) * 1.0 + (tuning.enemyHpMul - 1) * 0.03;
  const enemyDrainMul = () =>
    1 + (tuning.pressureMul - 1) * 0.8 + (tuning.enemyHpMul - 1) * 0.02;
  const enemyStunResist = () => 1 + 0.12 * (tuning.enemyHpMul - 1);
  const stunScale = () => flareStunScale() / enemyStunResist();
  const bossHpFor = (baseHp) =>
    Math.max(baseHp, Math.round(baseHp * (1 + 0.25 * (tuning.enemyHpMul - 1))));
  const shownCycle = () =>
    state === "title"
      ? canContinueCheckpoint() && titleChoice === "continue"
        ? normalizeCycle(titleCheckpoint.cycle)
        : tierStartCycle()
      : cycle;
  const clearMoveBuffer = () => {
    moveBuffer.x = 0;
    moveBuffer.y = 0;
    moveBuffer.timer = 0;
    lastRawAx = 0;
    lastRawAy = 0;
    cinderDash = 0;
  };

  // --- FX / feedback ---------------------------------------------------------
  const addFloat = (x, y, str, color = "#ffd67a", size = 8) => {
    floats.push({ x, y, text: str, color, size, timer: 0.95, max: 0.95 });
    if (floats.length > 14) floats.shift();
  };

  const addBurst = (x, y, color = "#ffd67a") => {
    bursts.push({ x, y, color, timer: 0.45, max: 0.45 });
    if (bursts.length > 12) bursts.shift();
  };

  const rng01 = () => (rng && typeof rng.next === "function" ? rng.next() : 0.5);

  const spawnSparks = (x, y, count, opts = {}) => {
    const {
      power = 60,
      colors = ["#ffd66b", "#fff3b0", "#ffb24f"],
      sizeMax = 2,
      life = 0.55,
      gravity = 30,
      kind = "spark",
      spread = 0,
      baseVy = 0,
    } = opts;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / Math.max(1, count) + rng01() * 0.9;
      const sp = power * (0.3 + rng01() * 0.85);
      const maxLife = life * (0.65 + rng01() * 0.5);
      sparks.push({
        x,
        y,
        vx: Math.cos(ang) * sp + spread * (rng01() - 0.5),
        vy: Math.sin(ang) * sp * 0.72 + baseVy + (rng01() - 0.5) * power * 0.2,
        life: maxLife,
        max: maxLife,
        size: 1 + Math.floor(rng01() * Math.max(1, sizeMax)),
        color: colors[i % colors.length],
        gravity,
        kind,
      });
    }
    if (sparks.length > 90) sparks.splice(0, sparks.length - 90);
  };

  const updateSparks = (dt) => {
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i];
      p.life -= dt;
      if (p.life <= 0) {
        sparks.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const drag = Math.max(0, 1 - 1.5 * dt);
      p.vx *= drag;
      if (p.kind !== "shard") p.vy *= drag;
    }
  };

  // --- Gate rules ------------------------------------------------------------
  const gateOpenRaw = (g) => {
    if (g.latched) return true;
    if (g.phase) {
      const cyc = (((levelTime + g.offset) % g.period) + g.period) % g.period;
      return cyc < g.openFor;
    }
    if (g.minLit != null) return litCount >= g.minLit;
    if (g.requires) return g.requires.every((bi) => beacons[bi] && beacons[bi].lit);
    return true;
  };

  const syncGates = (announce) => {
    for (const g of gates) {
      const now = gateOpenRaw(g);
      if (now === g.open) continue;
      if (now) {
        if (g.latch) g.latched = true;
        g.flash = g.phase ? 0.18 : 0.5;
        if (!g.phase) {
          gateFlash = 0.35;
          if (announce) {
            const pal = currentLevel().palette;
            addFloat(g.x, g.y - 11, "GATE OPEN", pal.accent, 7);
            addBurst(g.x, g.y, pal.accent);
            beep(740, 0.06, { slide: 980 });
          }
        }
      }
      g.open = now;
    }
  };

  // --- Collision / BFS -------------------------------------------------------
  const isWallTile = (c, r) => {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
    const g = gateGrid.get(r * COLS + c);
    if (g) return !g.open;
    return grid[r][c] === "#";
  };

  const lineOfSight = (x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 1) return true;
    const steps = Math.ceil(dist / 4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = Math.floor((x1 + dx * t - OX) / TILE);
      const r = Math.floor((y1 + dy * t - OY) / TILE);
      if (isWallTile(c, r)) return false;
    }
    return true;
  };

  const blockedAt = (x, y, radius = PLAYER_RADIUS, actorX = player.x, actorY = player.y) => {
    const minC = Math.floor((x - radius - OX) / TILE);
    const maxC = Math.floor((x + radius - OX) / TILE);
    const minR = Math.floor((y - radius - OY) / TILE);
    const maxR = Math.floor((y + radius - OY) / TILE);
    const ac = Math.floor((actorX - OX) / TILE);
    const ar = Math.floor((actorY - OY) / TILE);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
        const g = gateGrid.get(r * COLS + c);
        if (g) {
          if (!g.open) {
            // Never trap an actor inside a closing gate.
            if (ac === c && ar === r) continue;
            return true;
          }
          continue;
        }
        if (grid[r][c] === "#") return true;
      }
    }
    return false;
  };

  // --- Forgiving movement ----------------------------------------------------
  const nudgePerpendicular = (axis, delta) => {
    if (delta === 0) return false;
    const nx = axis === "x" ? player.x + delta : player.x;
    const ny = axis === "y" ? player.y + delta : player.y;
    if (blockedAt(nx, ny, PLAYER_RADIUS)) return false;
    player.x = nx;
    player.y = ny;
    return true;
  };

  const snapToCorridorCenter = (axis, maxDelta) => {
    const c = Math.floor((player.x - OX) / TILE);
    const r = Math.floor((player.y - OY) / TILE);
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return;
    if (axis === "y") {
      // Moving vertically: walls on both sides mean a one-tile corridor.
      if (!isWallTile(c - 1, r) || !isWallTile(c + 1, r)) return;
      const diff = tileCenterX(c) - player.x;
      if (Math.abs(diff) < 0.01) return;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), maxDelta);
      nudgePerpendicular("x", step);
    } else {
      // Moving horizontally: walls above and below align to row center.
      if (!isWallTile(c, r - 1) || !isWallTile(c, r + 1)) return;
      const diff = tileCenterY(r) - player.y;
      if (Math.abs(diff) < 0.01) return;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), maxDelta);
      nudgePerpendicular("y", step);
    }
  };

  const movePlayerAxis = (axis, sign, dt, allowAssist) => {
    if (!sign) return;
    const step = PLAYER_SPEED * dt;
    const curX = player.x;
    const curY = player.y;
    const nx = axis === "x" ? curX + sign * step : curX;
    const ny = axis === "y" ? curY + sign * step : curY;
    if (!blockedAt(nx, ny, PLAYER_RADIUS)) {
      player.x = nx;
      player.y = ny;
      if (allowAssist) snapToCorridorCenter(axis, LANE_SNAP_SPEED * dt);
      return;
    }
    if (!allowAssist) return;
    // Corner correction: probe perpendicular offsets for an opening along the
    // intended direction, then smoothly nudge toward it (validated per step).
    let chosen = 0;
    const laneCenter = axis === "x" ? tileCenterY(Math.floor((curY - OY) / TILE)) : tileCenterX(Math.floor((curX - OX) / TILE));
    const curPerp = axis === "x" ? curY : curX;
    const preferPositive = laneCenter >= curPerp;
    for (let d = 1; d <= CORNER_ASSIST && chosen === 0; d++) {
      const offsets = preferPositive ? [d, -d] : [-d, d];
      for (const off of offsets) {
        const ox = axis === "x" ? curX : curX + off;
        const oy = axis === "y" ? curY : curY + off;
        if (blockedAt(ox, oy, PLAYER_RADIUS)) continue;
        const fx = axis === "x" ? ox + sign * step : ox;
        const fy = axis === "y" ? oy + sign * step : oy;
        if (blockedAt(fx, fy, PLAYER_RADIUS)) continue;
        chosen = off;
        break;
      }
    }
    if (chosen !== 0) {
      const delta = Math.sign(chosen) * Math.min(Math.abs(chosen), CORNER_NUDGE_SPEED * dt);
      nudgePerpendicular(axis === "x" ? "y" : "x", delta);
    }
    snapToCorridorCenter(axis, LANE_SNAP_SPEED * dt);
  };

  const bfsPath = (sc, sr, tc, tr) => {
    if (sc === tc && sr === tr) return [];
    const prev = new Map();
    const startKey = sr * COLS + sc;
    const targetKey = tr * COLS + tc;
    const queue = [[sc, sr]];
    let head = 0;
    prev.set(startKey, -1);
    let found = false;
    const dirs = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ];
    while (head < queue.length) {
      const [c, r] = queue[head++];
      const key = r * COLS + c;
      if (key === targetKey) {
        found = true;
        break;
      }
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (isWallTile(nc, nr)) continue;
        const nk = nr * COLS + nc;
        if (prev.has(nk)) continue;
        prev.set(nk, key);
        queue.push([nc, nr]);
      }
    }
    if (!found) return [];
    const out = [];
    let key = targetKey;
    while (key !== startKey && key !== -1) {
      const c = key % COLS;
      const r = Math.floor(key / COLS);
      out.push([c, r]);
      key = prev.get(key);
    }
    out.reverse();
    return out;
  };

  // --- Shadows / boss setup --------------------------------------------------
  const makeShadow = (cfg, i) => {
    const [c, r] = cfg.spawn;
    return {
      index: i,
      type: cfg.type,
      x: tileCenterX(c),
      y: tileCenterY(r),
      tileC: c,
      tileR: r,
      spawn: [c, r],
      path: [],
      moving: null,
      stun: 0,
      repath: 0,
      wp: cfg.startWp || 0,
      patrol: cfg.patrol || null,
      speed: (cfg.speed || 26) * enemySpeedMul(),
      flash: 0,
      blinkPeriod: cfg.blinkPeriod || 4.6,
      blinkActiveFor: cfg.blinkActiveFor || 1.7,
      blinkOffset: cfg.blinkOffset || 0,
      blinkActive: false,
    };
  };

  const resetShadows = () => {
    shadows = preparedShadows.map((cfg, i) => makeShadow(cfg, i));
  };

  const resetBossPos = () => {
    if (!boss || boss.defeated) return;
    const [bc, br] = boss.spawn;
    boss.x = tileCenterX(bc);
    boss.y = tileCenterY(br);
    boss.tileC = bc;
    boss.tileR = br;
    boss.path = [];
    boss.moving = null;
    boss.stun = 0;
    boss.repath = 0;
    boss.mode = "stalk";
    boss.patternTimer = 2.6;
    boss.hitFlash = 0;
    boss.teleportFx = 0;
    boss.eclipseTimer = boss.eclipsePeriod;
    boss.eclipsing = false;
  };

  const resetRivalPos = () => {
    if (!rival) return;
    const [rc, rr] = rival.spawn;
    rival.x = tileCenterX(rc);
    rival.y = tileCenterY(rr);
    rival.tileC = rc;
    rival.tileR = rr;
    rival.path = [];
    rival.moving = null;
    rival.repath = 0;
    rival.stun = 0;
    rival.flash = 0;
    rival.snuffTimer = 0;
    rival.target = null;
  };

  // --- Level loading ---------------------------------------------------------
  const loadLevel = (index, showBanner = true) => {
    const idx = Math.max(0, Math.min(LEVELS_TOTAL - 1, Number.isFinite(index) ? Math.floor(index) : 0));
    const level = LEVELS[idx];
    levelIndex = idx;
    clearMoveBuffer();
    rng = createRng(stageSeed(currentSeed, idx + 1, cycle));
    grid = level.map;
    startTile = level.start;
    levelTime = 0;
    litCount = 0;
    message = "";
    clearing = false;
    clearTimer = 0;
    clearKind = "stage";
    clearAge = 0;
    gateFlash = 0;
    invuln = 1.4;
    respawnFlash = 0.25;
    flareCd = 0;
    flareCdMax = FLARE_COOLDOWN;
    flareFx = 0;
    douse = 0;
    douseCd = 0;
    douseFx = 0;
    cinderCd = 0;
    cinderDash = 0;
    cinderDirX = 0;
    cinderDirY = 1;
    cinderFx = 0;
    cinderGrace = 0;
    floats = [];
    bursts = [];
    sparks = [];
    hitBeat = null;
    hitFlash = 0;
    hitDim = 0;
    hitShake = 0;
    clearFlash = 0;

    beacons = level.beacons.map(([c, r]) => ({
      c,
      r,
      x: tileCenterX(c),
      y: tileCenterY(r),
      lit: false,
      pulse: 0,
    }));

    gateGrid = new Map();
    gates = level.gates.map((cfg) => {
      const g = {
        c: cfg.c,
        r: cfg.r,
        x: tileCenterX(cfg.c),
        y: tileCenterY(cfg.r),
        requires: cfg.requires || null,
        minLit: cfg.minLit != null ? cfg.minLit : null,
        phase: !!cfg.phase,
        period: cfg.period || 5,
        openFor: cfg.openFor || 2.4,
        offset: cfg.offset || 0,
        latch: !!cfg.latch,
        latched: false,
        open: false,
        flash: 0,
      };
      gateGrid.set(g.r * COLS + g.c, g);
      return g;
    });
    for (const g of gates) g.open = gateOpenRaw(g);

    pickups = (level.pickups || []).map((p, i) => ({
      type: p.type,
      c: p.c,
      r: p.r,
      x: tileCenterX(p.c),
      y: tileCenterY(p.r),
      collected: false,
      index: i,
    }));

    preparedShadows = (level.shadows || []).map((cfg) => {
      const p = {
        type: cfg.type,
        spawn: [cfg.spawn[0], cfg.spawn[1]],
        speed: cfg.speed,
        patrol: cfg.patrol ? cfg.patrol.map((wp) => [wp[0], wp[1]]) : null,
        startWp: 0,
      };
      if (cfg.type === "blinker") {
        p.blinkPeriod = cfg.blinkPeriod || 4.6;
        p.blinkActiveFor = cfg.blinkActiveFor || 1.7;
        p.blinkOffset = rng.next() * p.blinkPeriod;
      } else if (cfg.type === "patrol" && p.patrol) {
        p.startWp = rng.int(0, p.patrol.length - 1);
      }
      return p;
    });
    resetShadows();

    bossCfg = level.boss || null;
    if (bossCfg) {
      const [bc, br] = bossCfg.spawn;
      const hpScaled = bossHpFor(bossCfg.hp);
      const eclipseBase = bossCfg.eclipsePeriod || 7;
      const eclipseScaled = eclipseBase / enemyDrainMul();
      const phaseCount = Math.max(1, Math.floor(bossCfg.phases || 1));
      const phaseNames =
        Array.isArray(bossCfg.phaseNames) && bossCfg.phaseNames.length
          ? bossCfg.phaseNames.slice()
          : [bossCfg.name || "SHADOW WARDEN"];
      boss = {
        name: bossCfg.name || "SHADOW WARDEN",
        hp: hpScaled,
        maxHp: hpScaled,
        speed: bossCfg.speed * enemySpeedMul(),
        spawn: [bc, br],
        x: tileCenterX(bc),
        y: tileCenterY(br),
        tileC: bc,
        tileR: br,
        path: [],
        moving: null,
        stun: 0,
        repath: 0,
        mode: "stalk",
        patternTimer: 2.8,
        enraged: false,
        defeated: false,
        hitFlash: 0,
        teleportFx: 0,
        eclipse: !!bossCfg.eclipse,
        eclipsePeriod: eclipseScaled,
        eclipseTimer: eclipseScaled,
        baseEclipsePeriod: eclipseScaled,
        eclipseFromPhase: Math.max(1, Math.floor(bossCfg.eclipseFromPhase || 1)),
        eclipsing: false,
        phase: 1,
        phaseCount,
        phaseNames,
        style: bossCfg.style || "gloam",
      };
    } else {
      boss = null;
    }

    rivalCfg = level.rival || null;
    if (rivalCfg) {
      const [rc, rr] = rivalCfg.spawn;
      rival = {
        name: rivalCfg.name || "RIVAL",
        short: rivalCfg.short || (rivalCfg.name || "RIVAL").split(" ")[0],
        repelLabel: rivalCfg.repelLabel || "WICK THIEF",
        style: rivalCfg.style || "quill",
        speed: (rivalCfg.speed || 30) * enemySpeedMul(),
        snuffTime: (rivalCfg.snuffTime || 2.6) / enemyDrainMul(),
        spawn: [rc, rr],
        x: tileCenterX(rc),
        y: tileCenterY(rr),
        tileC: rc,
        tileR: rr,
        path: [],
        moving: null,
        repath: 0,
        stun: 0,
        flash: 0,
        snuffTimer: 0,
        target: null,
      };
    } else {
      rival = null;
    }

    player.x = tileCenterX(startTile[0]);
    player.y = tileCenterY(startTile[1]);
    player.facingX = 0;
    player.facingY = 1;

    if (showBanner) {
      const scaleNote =
        cycle > 1
          ? `CYCLE ${cycle} · SHADOWS +${Math.round((enemySpeedMul() - 1) * 100)}% · BONUS x${tuning.bonusMul}`
          : null;
      banner = {
        kind: "intro",
        title: `${level.world}-${level.stage}  ${level.name.toUpperCase()}`,
        subtitle: `${level.worldName}  ·  ${level.beacons.length} BEACONS${cycle > 1 ? `  ·  CYCLE ${cycle}` : ""}`,
        line: level.intro,
        footer: scaleNote || level.tip || "A FLARE · LIGHT EVERY BEACON",
        timer: BANNER_TIME,
        max: BANNER_TIME,
        age: 0,
        skippable: true,
      };
    } else {
      banner = null;
    }

    stageCheckpoint = {
      v: CHECKPOINT_VERSION,
      seed: currentSeed,
      level: idx + 1,
      world: level.world,
      stage: level.stage,
      cycle,
      score: Math.max(0, Math.floor(score)),
      lives: Math.max(1, Math.min(MAX_LIVES, Math.floor(lives))),
    };
  };

  const makeTitleMotes = () => {
    const gen = createRng(`${baseSeed}:title`);
    const out = [];
    for (let i = 0; i < 26; i++) {
      out.push({
        x: gen.next() * W,
        y: 6 + gen.next() * 118,
        vx: (gen.next() - 0.5) * 10,
        tw: 0.6 + gen.next() * 1.5,
        ph: gen.next() * Math.PI * 2,
        amp: 1 + gen.next() * 3,
        size: gen.chance(0.3) ? 2 : 1,
        col: gen.chance(0.5) ? "rgba(255,220,140,0.55)" : "rgba(160,210,255,0.45)",
      });
    }
    return out;
  };

  const restoreCheckpoint = (cp, showIntro) => {
    cycle = normalizeCycle(cp.cycle);
    refreshTuning();
    currentSeed = cp.seed;
    rng = createRng(stageSeed(currentSeed, cp.level, cycle));
    score = cp.score;
    lives = cp.lives;
    elapsed = 0;
    message = "";
    shield = false;
    aura = 0;
    slow = 0;
    multTimer = 0;
    douse = 0;
    douseCd = 0;
    douseFx = 0;
    cinderCd = 0;
    cinderDash = 0;
    cinderFx = 0;
    cinderGrace = 0;
    floats = [];
    bursts = [];
    banner = null;
    clearing = false;
    clearTimer = 0;
    state = "playing";
    clearMoveBuffer();
    loadLevel(cp.level - 1, showIntro !== false);
  };

  const beginRun = (showIntro = true, seedValue = baseSeed, startCycle = 1) => {
    cycle = normalizeCycle(startCycle);
    refreshTuning();
    currentSeed = seedValue;
    rng = createRng(currentSeed);
    score = 0;
    lives = startLivesForCycle();
    elapsed = 0;
    message = "";
    shield = false;
    aura = 0;
    slow = 0;
    multTimer = 0;
    douse = 0;
    douseCd = 0;
    douseFx = 0;
    cinderCd = 0;
    cinderDash = 0;
    cinderFx = 0;
    cinderGrace = 0;
    floats = [];
    bursts = [];
    banner = null;
    clearing = false;
    clearTimer = 0;
    state = "playing";
    clearMoveBuffer();
    loadLevel(0, showIntro !== false);
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    runSeed = baseSeed;
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    }
    if (Object.prototype.hasOwnProperty.call(opts, "progress")) {
      progress = normalizeProgress(opts.progress === undefined ? emptyProgress() : opts.progress);
    }
    titleTierKey = cp ? tierKeyForCycle(cp.cycle) : "easy";
    currentSeed = cp ? cp.seed : baseSeed;
    cycle = cp ? normalizeCycle(cp.cycle) : tierStartCycle(titleTierKey);
    refreshTuning();
    titleTime = 0;
    titleMotes = makeTitleMotes();
    score = cp ? cp.score : 0;
    lives = cp ? cp.lives : startLivesForCycle();
    elapsed = 0;
    message = "";
    shield = false;
    aura = 0;
    slow = 0;
    multTimer = 0;
    douse = 0;
    douseCd = 0;
    douseFx = 0;
    cinderCd = 0;
    cinderDash = 0;
    cinderFx = 0;
    cinderGrace = 0;
    floats = [];
    bursts = [];
    banner = null;
    clearing = false;
    clearTimer = 0;
    rival = null;
    rivalCfg = null;
    boss = null;
    bossCfg = null;
    clearMoveBuffer();
    state = "title";
    titleCheckpoint = cp;
    titleChoice = cp ? "continue" : "new";
    stageCheckpoint = cp;
    loadLevel(cp ? cp.level - 1 : 0, false);
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(false, baseSeed, tierStartCycle(titleTierKey));
    }
  };

  const startRun = () => {
    if (state !== "title") return false;
    const key = normalizeTierKey(titleTierKey) || "easy";
    const cp = titleCheckpoint;
    const continueSelected = !!(canContinueCheckpoint() && titleChoice === "continue");
    if (!continueSelected && !isTierUnlocked(key, progress)) return false;
    if (continueSelected) {
      restoreCheckpoint(cp, true);
    } else {
      beginRun(true, baseSeed, tierStartCycle(key));
    }
    titleCheckpoint = null;
    return true;
  };

  // --- Player actions / damage ----------------------------------------------
  const scatterShadow = (s, dx, dy) => {
    const dist = Math.hypot(dx, dy) || 1;
    const kx = s.x + (dx / dist) * 14;
    const ky = s.y + (dy / dist) * 14;
    let tx = s.tileC;
    let ty = s.tileR;
    if (!blockedAt(kx, ky, 4, s.x, s.y)) {
      const cc = Math.max(0, Math.min(COLS - 1, Math.floor((kx - OX) / TILE)));
      const rr = Math.max(0, Math.min(ROWS - 1, Math.floor((ky - OY) / TILE)));
      if (!isWallTile(cc, rr)) {
        tx = cc;
        ty = rr;
      }
    }
    s.x = tileCenterX(tx);
    s.y = tileCenterY(ty);
    s.tileC = tx;
    s.tileR = ty;
    s.moving = null;
    s.path = [];
    s.repath = 0.1;
  };

  const teleportBossAway = () => {
    if (!boss) return;
    const pc = Math.max(0, Math.min(COLS - 1, Math.floor((player.x - OX) / TILE)));
    const pr = Math.max(0, Math.min(ROWS - 1, Math.floor((player.y - OY) / TILE)));
    const startKey = pr * COLS + pc;
    const dist = new Map([[startKey, 0]]);
    const q = [[pc, pr]];
    let bestKey = startKey;
    let bestD = 0;
    let head = 0;
    const dirs = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ];
    while (head < q.length) {
      const [c, r] = q[head++];
      const d = dist.get(r * COLS + c) || 0;
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (isWallTile(nc, nr)) continue;
        const nk = nr * COLS + nc;
        if (dist.has(nk)) continue;
        dist.set(nk, d + 1);
        if (d + 1 > bestD) {
          bestD = d + 1;
          bestKey = nk;
        }
        q.push([nc, nr]);
      }
    }
    const bc = bestKey % COLS;
    const br = Math.floor(bestKey / COLS);
    boss.tileC = bc;
    boss.tileR = br;
    boss.x = tileCenterX(bc);
    boss.y = tileCenterY(br);
    boss.path = [];
    boss.moving = null;
    boss.repath = 0;
    boss.teleportFx = 0.5;
  };

  const socketName = () => {
    const name = boss && boss.name ? boss.name : "WARDEN";
    const parts = String(name).trim().split(/\s+/);
    return (parts[parts.length - 1] || "WARDEN").toUpperCase();
  };

  const maybeClear = () => {
    if (clearing) return;
    if (litCount < beacons.length) return;
    const level = currentLevel();
    if (level.requireBoss && boss && !boss.defeated) {
      addFloat(player.x, player.y - 22, `BANISH THE ${socketName()}!`, "#ffd67a", 8);
      return;
    }
    startClear();
  };

  const hitBoss = () => {
    if (!boss || boss.defeated) return;
    const pal = currentLevel().palette;
    const label = socketName();
    boss.hp -= 1;
    boss.hitFlash = 0.35;
    boss.stun = 1.0 / enemyStunResist();
    boss.path = [];
    boss.moving = null;
    boss.repath = 0;
    boss.eclipseTimer = boss.eclipsePeriod;
    boss.eclipsing = false;
    const bonus = scoreGain(200);
    score += bonus;
    addFloat(boss.x, boss.y - 22, `${label} HIT +${bonus}`, "#ffb0d0", 8);
    addBurst(boss.x, boss.y - 4, "#c8b4ff");
    beep(240, 0.08, { slide: 140 });
    if (boss.hp <= 0) {
      boss.hp = 0;
      boss.defeated = true;
      boss.stun = 0;
      boss.eclipsing = false;
      const b = scoreGain(1000);
      score += b;
      addFloat(boss.x, boss.y - 26, `${label} BANISHED +${b}`, pal.accentSoft, 9);
      addBurst(boss.x, boss.y - 4, pal.accent);
      addBurst(boss.x + 4, boss.y - 8, "#c8b4ff");
      for (const s of shadows) {
        s.stun = Math.max(s.stun, 1.5);
        s.path = [];
        s.moving = null;
      }
      beep(880, 0.16, { slide: 1320 });
      maybeClear();
    } else {
      const nextPhase =
        boss.phaseCount > 1
          ? Math.min(
              boss.phaseCount,
              1 + Math.floor(((boss.maxHp - boss.hp) * boss.phaseCount) / boss.maxHp)
            )
          : 1;
      if (nextPhase > boss.phase) {
        boss.phase = nextPhase;
        boss.enraged = true;
        teleportBossAway();
        boss.patternTimer = 1.5;
        boss.mode = "sweep";
        boss.eclipsePeriod = boss.baseEclipsePeriod / (1 + 0.18 * (boss.phase - 1));
        boss.eclipseTimer = boss.eclipsePeriod;
        boss.eclipsing = false;
        const phaseName = boss.phaseNames[boss.phase - 1] || boss.name;
        addFloat(
          boss.x,
          boss.y - 26,
          `PHASE ${boss.phase}/${boss.phaseCount} · ${phaseName}`,
          "#ff9a8a",
          8
        );
        addBurst(boss.x, boss.y - 4, pal.accent);
        addBurst(boss.x + 4, boss.y - 8, "#ff8a8a");
        spawnSparks(boss.x, boss.y - 4, 10, {
          power: 65,
          colors: ["#ffd67a", "#ff8a7a", "#ffffff"],
          sizeMax: 2,
          life: 0.6,
          gravity: 12,
          kind: "spark",
        });
        beep(160, 0.16, { slide: 90 });
      } else if (boss.phaseCount <= 1 && boss.hp <= 2 && !boss.enraged) {
        boss.enraged = true;
        teleportBossAway();
        boss.patternTimer = 1.6;
        boss.mode = "sweep";
        addFloat(boss.x, boss.y - 24, `${label} ENRAGED!`, "#ff8a8a", 9);
        beep(160, 0.16, { slide: 90 });
      }
    }
  };

  const tryFlare = () => {
    if (flareCd > 0) return;
    douse = 0;
    const auraOn = aura > 0;
    flareCdMax = (auraOn ? FLARE_COOLDOWN_AURA : FLARE_COOLDOWN) / flareCooldownDiv();
    flareCd = flareCdMax;
    flareFx = FLARE_FX_TIME;
    flareFxX = player.x;
    flareFxY = player.y;
    flareFxR = FLARE_RADIUS * flareRadiusScale() * (auraOn ? AURA_FLARE_MULT : 1);
    const radius = flareFxR;
    const stunDur = FLARE_STUN * stunScale();
    beep(520, 0.09, { slide: 190, gain: 0.03 });
    for (const s of shadows) {
      const dx = s.x - player.x;
      const dy = s.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d <= radius && lineOfSight(player.x, player.y, s.x, s.y)) {
        s.stun = Math.max(s.stun, stunDur);
        scatterShadow(s, dx || player.facingX || 1, dy || player.facingY || 0);
      }
    }
    if (boss && !boss.defeated) {
      if (
        Math.hypot(boss.x - player.x, boss.y - player.y) <= radius &&
        lineOfSight(player.x, player.y, boss.x, boss.y)
      ) {
        hitBoss();
      }
    }
    if (rival && rival.stun <= 0) {
      if (
        Math.hypot(rival.x - player.x, rival.y - player.y) <= radius &&
        lineOfSight(player.x, player.y, rival.x, rival.y)
      ) {
        rival.stun = Math.max(rival.stun, RIVAL_STUN * stunScale());
        rival.flash = 0.35;
        rival.snuffTimer = 0;
        rival.target = null;
        rival.path = [];
        rival.moving = null;
        rival.repath = 0;
        const rb = scoreGain(150);
        score += rb;
        const repelLabel = rival.repelLabel || "WICK THIEF";
        addFloat(rival.x, rival.y - 18, `${repelLabel} REPELLED +${rb}`, "#ffd67a", 8);
        addBurst(rival.x, rival.y, "#ffd67a");
        beep(700, 0.08, { slide: 1000 });
      }
    }
  };

  const tryDouse = () => {
    if (douse > 0 || douseCd > 0) return;
    douse = douseTimeNow();
    douseCd = douseCooldownNow();
    douseFx = DOUSE_FX_TIME;
    addFloat(player.x, player.y - 14, "DOUSED", "#b8a8ff", 7);
    addBurst(player.x, player.y, "#b8a8ff");
    beep(260, 0.08, { slide: 180, gain: 0.025 });
  };

  const tryCinderStep = (input) => {
    if (cinderCd > 0 || cinderDash > 0) return;
    let dx = axisX(input);
    let dy = axisY(input);
    if (dx !== 0 && dy !== 0) {
      if (player.facingX !== 0) {
        dx = player.facingX;
        dy = 0;
      } else {
        dx = 0;
        dy = player.facingY;
      }
    }
    if (dx === 0 && dy === 0) {
      dx = player.facingX;
      dy = player.facingY;
    }
    if (dx === 0 && dy === 0) dy = 1;
    cinderDirX = Math.sign(dx);
    cinderDirY = Math.sign(dy);
    cinderDash = CINDER_STEP_TIME;
    cinderCd = cinderCooldownNow();
    cinderFx = CINDER_STEP_FX;
    cinderGrace = CINDER_STEP_GRACE;
    douse = 0;
    addFloat(player.x, player.y - 14, "CINDER STEP", "#ffbe7a", 7);
    addBurst(player.x, player.y, "#ffbe7a");
    spawnSparks(player.x, player.y + 2, 6, {
      power: 42,
      colors: ["#ffe9a6", "#ffb24f", "#ff7a4a"],
      sizeMax: 2,
      life: 0.35,
      gravity: 8,
      kind: "spark",
    });
    beep(480, 0.06, { slide: 720, gain: 0.025 });
  };

  const stepCinderDash = (dt) => {
    if (cinderDash <= 0) return;
    let budget = CINDER_STEP_SPEED * dt;
    while (budget > 0 && cinderDash > 0) {
      const s = Math.min(2, budget);
      const nx = player.x + cinderDirX * s;
      const ny = player.y + cinderDirY * s;
      if (blockedAt(nx, ny, PLAYER_RADIUS)) {
        cinderDash = 0;
        break;
      }
      player.x = nx;
      player.y = ny;
      budget -= s;
    }
    if (cinderDash > 0) {
      if (cinderDirX !== 0) snapToCorridorCenter("x", LANE_SNAP_SPEED * dt * 1.5);
      else snapToCorridorCenter("y", LANE_SNAP_SPEED * dt * 1.5);
      cinderDash = Math.max(0, cinderDash - dt);
      if (Math.floor(elapsed * 60) % 3 === 0) {
        spawnSparks(
          player.x - cinderDirX * 4,
          player.y - cinderDirY * 4,
          1,
          {
            power: 14,
            colors: ["#ffd67a", "#ff9a4a"],
            sizeMax: 1,
            life: 0.28,
            gravity: 0,
            kind: "spark",
          }
        );
      }
    } else {
      cinderDash = 0;
    }
  };

  const startClear = () => {
    if (clearing) return;
    const level = currentLevel();
    const pal = level.palette;
    const isFinal = levelIndex >= LEVELS_TOTAL - 1;
    const isWorldClear = level.stage === 3 && !isFinal;
    const duration = isFinal ? FINAL_CLEAR_TIME : isWorldClear ? WORLD_CLEAR_TIME : CLEAR_TIME;
    clearing = true;
    clearKind = isFinal ? "victory" : isWorldClear ? "world" : "stage";
    clearTimer = duration;
    clearAge = 0;
    clearFlash = CLEAR_FLASH_TIME;
    hitBeat = null;
    const bonus = scoreGain(200 * (levelIndex + 1));
    score += bonus;
    addFloat(player.x, player.y - 16, `CLEAR BONUS +${bonus}`, pal.accent, 9);
    // Let the beacon light resolve outward while play is frozen under the card.
    for (const b of beacons) {
      spawnSparks(b.x, b.y - 2, 5, {
        power: 34,
        colors: [pal.accentSoft, pal.accent, "#ffe27a"],
        sizeMax: 2,
        life: 0.85,
        gravity: 8,
        kind: "spark",
      });
    }
    spawnSparks(player.x, player.y - 2, 12, {
      power: 58,
      colors: [pal.accentSoft, pal.accent, "#fff3b0"],
      sizeMax: 3,
      life: 0.8,
      gravity: 14,
      kind: "spark",
    });
    if (isFinal) {
      // Last Lantern reward resolves as the final page turns.
      score += scoreGain(4000);
      lives = Math.min(MAX_LIVES, lives + 1);
      shield = true;
    } else if (isWorldClear && level.world === 2) {
      // Dawn Ember reward from the Gloam Undercroft guardian.
      score += scoreGain(2000);
      lives = Math.min(MAX_LIVES, lives + 1);
      shield = true;
    } else if (isWorldClear && level.world === 3) {
      // Cinder Seal reward from the Cinder Abbot.
      score += scoreGain(2500);
      lives = Math.min(MAX_LIVES, lives + 1);
      shield = true;
      aura = Math.max(aura, auraTimeNow());
    }
    const stageLabel = level.stageName || level.name.toUpperCase();
    const stats = [`BEACONS ${litCount}/${beacons.length} · SCORE ${score} · BONUS +${bonus}`];
    if (isFinal) {
      stats.push(`STAGE ${level.world}-${level.stage} CLEAR · LIVES ${lives} · TIME ${Math.floor(elapsed)}s`);
      stats.push(`CYCLE ${cycle} · LAST LANTERN +4000 · +1 LIFE · SHIELD`);
    } else if (isWorldClear && level.world === 2) {
      stats.push(`STAGE ${level.world}-${level.stage} CLEAR · LIVES ${lives} · TIME ${Math.floor(elapsed)}s`);
      stats.push(`CYCLE ${cycle} · DAWN EMBER +2000 · +1 LIFE · SHIELD`);
    } else if (isWorldClear && level.world === 3) {
      stats.push(`STAGE ${level.world}-${level.stage} CLEAR · LIVES ${lives} · TIME ${Math.floor(elapsed)}s`);
      stats.push(`CYCLE ${cycle} · CINDER SEAL +2500 · +1 LIFE · SHIELD · AURA`);
    } else {
      stats.push(`STAGE ${level.world}-${level.stage} CLEAR · CYCLE ${cycle} · TIME ${Math.floor(elapsed)}s`);
    }
    let title;
    let subtitle;
    let body;
    if (isFinal) {
      title = "DAWN UNWRITTEN";
      subtitle = `WORLD 4 CLEAR · ${stageLabel} · CAMPAIGN COMPLETE`;
      body = FINAL_WIN_MESSAGE;
    } else if (isWorldClear && level.world === 1) {
      title = "WING CLEAR";
      subtitle = `WORLD 1 CLEAR · ${stageLabel} · STAGE ${level.world}-${level.stage}`;
      body = WORLD1_CLEAR_MESSAGE;
    } else if (isWorldClear && level.world === 2) {
      title = "DAWN BREAKS";
      subtitle = `WORLD 2 CLEAR · ${stageLabel} · WING CLEAR`;
      body = WORLD2_CLEAR_MESSAGE;
    } else if (isWorldClear && level.world === 3) {
      title = "SCRIPTORIUM CLEAR";
      subtitle = `WORLD 3 CLEAR · ${stageLabel} · STAGE ${level.world}-${level.stage}`;
      body = WORLD3_CLEAR_MESSAGE;
    } else {
      title = "WING CLEAR";
      subtitle = `${stageLabel} · STAGE ${level.world}-${level.stage}`;
      body = level.clearLine;
    }
    banner = {
      kind: isFinal ? "victory" : "clear",
      title,
      subtitle,
      line: body,
      stats,
      cycleLine: isFinal ? `CYCLE ${cycle} CLEAR — NEXT: CYCLE ${nextCycle(cycle)}` : null,
      footer: isFinal ? "A / B TO SKIP · DAWN HOLDS" : "A / B TO SKIP · PRESS ON, LAMPLIGHTER",
      timer: duration,
      max: duration,
      age: 0,
      skippable: true,
    };
    beep(880, 0.12, { slide: 1180 });
    if (isFinal) beep(1040, 0.18, { slide: 1560, gain: 0.03 });
  };

  const finishClear = () => {
    clearing = false;
    clearTimer = 0;
    clearAge = 0;
    clearKind = "stage";
    if (levelIndex >= LEVELS_TOTAL - 1) {
      const finishedCycle = cycle;
      state = "won";
      banner = null;
      stageCheckpoint = {
        v: CHECKPOINT_VERSION,
        seed: currentSeed,
        level: 1,
        world: LEVELS[0].world,
        stage: LEVELS[0].stage,
        cycle: nextCycle(finishedCycle),
        score: Math.max(0, Math.floor(score)),
        lives: Math.max(
          1,
          Math.min(
            MAX_LIVES,
            Math.max(lives, startLivesForCycleNumber(nextCycle(finishedCycle)))
          )
        ),
      };
      message =
        finishedCycle > 1
          ? `Cycle ${finishedCycle} complete! ${FINAL_WIN_MESSAGE}`
          : FINAL_WIN_MESSAGE;
      beep(523, 0.14, { slide: 784 });
      beep(659, 0.18, { slide: 1046 });
      return;
    }
    loadLevel(levelIndex + 1, true);
  };

  const igniteBeacon = (b) => {
    if (b.lit) return;
    const pal = currentLevel().palette;
    douse = 0;
    b.lit = true;
    b.pulse = 0.6;
    litCount += 1;
    const pts = scoreGain(100);
    score += pts;
    addFloat(b.x, b.y - 16, `BEACON +${pts}`, pal.accent, 8);
    addBurst(b.x, b.y - 2, pal.accent);
    beep(660, 0.08, { slide: 880 });
    syncGates(true);
    maybeClear();
  };

  const collectPickup = (p) => {
    if (p.collected) return;
    p.collected = true;
    let label = "";
    let color = "#ffd67a";
    let pts = 0;
    if (p.type === "mote") {
      pts = scoreGain(50);
      score += pts;
      label = `SUN MOTE +${pts}`;
      color = "#ffe27a";
      beep(980, 0.05, { gain: 0.025 });
    } else if (p.type === "oil") {
      aura = Math.max(aura, auraTimeNow());
      pts = scoreGain(25);
      score += pts;
      label = "STAR OIL · BRIGHT AURA";
      color = "#ffd67a";
      for (const s of shadows) {
        const dx = s.x - player.x;
        const dy = s.y - player.y;
        if (Math.hypot(dx, dy) <= 78 && lineOfSight(player.x, player.y, s.x, s.y)) {
          s.stun = Math.max(s.stun, 1.5);
          scatterShadow(s, dx || 1, dy || 0);
        }
      }
      beep(760, 0.1, { slide: 1200 });
    } else if (p.type === "ward") {
      pts = scoreGain(25);
      score += pts;
      const had = shield;
      shield = true;
      label = had ? `WARD +${pts}` : `WARD · SHIELD UP +${pts}`;
      color = "#8fe8ff";
      beep(620, 0.09, { slide: 920 });
    } else if (p.type === "hush") {
      slow = Math.max(slow, slowTimeNow());
      pts = scoreGain(25);
      score += pts;
      label = "HUSH BELL · SLOW SHADOWS";
      color = "#b8c8ff";
      beep(300, 0.12, { slide: 180 });
    } else if (p.type === "gild") {
      multTimer = Math.max(multTimer, multTimeNow());
      pts = scoreGain(25);
      score += pts;
      label = "GILDED WICK · x2 SCORE";
      color = "#ffe27a";
      beep(1040, 0.08, { slide: 1320 });
    } else if (p.type === "ember") {
      pts = scoreGain(50);
      score += pts;
      if (lives < MAX_LIVES) {
        lives += 1;
        label = "EMBER HEART · +1 LIFE";
      } else {
        label = `EMBER HEART +${pts}`;
      }
      color = "#ff9b8a";
      beep(880, 0.12, { slide: 1180 });
    } else if (p.type === "veil") {
      pts = scoreGain(25);
      score += pts;
      douseCd = 0;
      if (douse <= 0) {
        douse = douseVeilTimeNow();
        douseFx = DOUSE_FX_TIME;
      }
      label = "DUSK VEIL · HIDDEN!";
      color = "#c4a8ff";
      beep(420, 0.1, { slide: 640 });
    }
    addFloat(p.x, p.y - 14, label, color, 8);
    addBurst(p.x, p.y, color);
  };

  const respawnAfterHit = () => {
    player.x = tileCenterX(startTile[0]);
    player.y = tileCenterY(startTile[1]);
    player.facingX = 0;
    player.facingY = 1;
    clearMoveBuffer();
    invuln = INVULN_TIME;
    respawnFlash = 0.3;
    flareCd = 0;
    flareFx = 0;
    douse = 0;
    douseCd = 0;
    douseFx = 0;
    cinderDash = 0;
    cinderGrace = 0;
    resetShadows();
    resetBossPos();
    resetRivalPos();
  };

  const loseLife = (attacker) => {
    if (hitBeat) return;
    lives -= 1;
    const level = currentLevel();
    const px = player.x;
    const py = player.y;
    banner = null;
    clearMoveBuffer();
    hitFlash = HIT_FLASH_TIME;
    hitDim = HIT_DIM_TIME;
    hitShake = HIT_SHAKE_TIME;
    const bossHit = !!(boss && attacker === boss);
    const cause = bossHit && boss.name ? boss.name : bossHit ? "SHADOW WARDEN" : "shadow";
    spawnSparks(px, py - 2, 18, {
      power: 78,
      colors: ["#ffd66b", "#fff3b0", "#ffb24f", "#ff8a7a", "#3a2c20"],
      sizeMax: 3,
      life: 0.85,
      gravity: 70,
      kind: "shard",
      baseVy: -12,
    });
    spawnSparks(px, py - 2, 12, {
      power: 110,
      colors: ["#ffe9a6", "#ffd67a", "#ffffff"],
      sizeMax: 2,
      life: 0.45,
      gravity: 0,
      kind: "spark",
    });
    const stageLabel = level.stageName || level.name.toUpperCase();
    if (lives <= 0) {
      lives = 0;
      hitBeat = {
        kind: "defeat",
        timer: DEFEAT_BEAT_TIME,
        max: DEFEAT_BEAT_TIME,
        age: 0,
        cause,
        stage: stageLabel,
        livesAfter: 0,
      };
      message = OVER_MESSAGE;
      spawnSparks(px, py - 2, 14, {
        power: 120,
        colors: ["#ff8a7a", "#ffd67a", "#b79ed8"],
        sizeMax: 3,
        life: 1.1,
        gravity: 42,
        kind: "shard",
        baseVy: -18,
      });
      beep(140, 0.3, { slide: 60 });
      return;
    }
    hitBeat = {
      kind: "life",
      timer: HIT_BEAT_TIME,
      max: HIT_BEAT_TIME,
      age: 0,
      cause,
      stage: stageLabel,
      livesAfter: lives,
    };
    beep(180, 0.16, { slide: 90 });
  };

  const onPlayerHit = (attacker) => {
    if (invuln > 0 || hitBeat || clearing) return;
    if (shield) {
      shield = false;
      invuln = shieldInvulnNow();
      addFloat(player.x, player.y - 14, "WARD BROKEN", "#8fe8ff", 8);
      addBurst(player.x, player.y, "#8fe8ff");
      beep(300, 0.1, { slide: 170 });
      if (attacker && attacker === boss) {
        boss.stun = Math.max(boss.stun, 0.8);
        boss.moving = null;
        boss.path = [];
        boss.repath = 0;
      } else if (attacker) {
        attacker.stun = Math.max(attacker.stun || 0, 1.2);
        scatterShadow(attacker, attacker.x - player.x, attacker.y - player.y);
      }
      return;
    }
    loseLife(attacker);
  };

  // --- Shadow and boss AI ----------------------------------------------------
  const recomputeShadowPath = (s) => {
    const pTileC = Math.max(0, Math.min(COLS - 1, Math.floor((player.x - OX) / TILE)));
    const pTileR = Math.max(0, Math.min(ROWS - 1, Math.floor((player.y - OY) / TILE)));
    let tc = pTileC;
    let tr = pTileR;
    const distTile = Math.hypot(pTileC - s.tileC, pTileR - s.tileR);
    const detect = enemyDetectMul();
    if (s.type === "patrol") {
      if (distTile <= (4.6 + litCount * 0.35) * detect) {
        tc = pTileC;
        tr = pTileR;
      } else {
        let wp = s.patrol[s.wp % s.patrol.length];
        if (wp[0] === s.tileC && wp[1] === s.tileR) {
          s.wp = (s.wp + 1) % s.patrol.length;
          wp = s.patrol[s.wp % s.patrol.length];
        }
        tc = wp[0];
        tr = wp[1];
      }
    } else if (s.type === "stalker") {
      // Stalkers are fast, but only once they catch the lantern's scent.
      if (distTile > 9 * detect) {
        tc = s.spawn[0];
        tr = s.spawn[1];
      }
    } else if (s.type === "blinker") {
      // Blinkers lurk in the dark until the lamplighter comes close.
      if (distTile > 8.5 * detect) {
        s.path = [];
        s.repath = 0.3;
        return;
      }
    }
    s.path = bfsPath(s.tileC, s.tileR, tc, tr);
    s.repath = s.type === "stalker" ? 0.22 : s.type === "blinker" ? 0.25 : 0.38;
  };

  const moveAlongPath = (obj, speed, dt) => {
    let budget = speed * dt;
    let guard = 0;
    while (budget > 0 && guard < 4) {
      guard++;
      if (!obj.moving) {
        if (obj.path.length === 0) break;
        const [nc, nr] = obj.path.shift();
        obj.moving = { c: nc, r: nr };
      }
      const tx = tileCenterX(obj.moving.c);
      const ty = tileCenterY(obj.moving.r);
      const dx = tx - obj.x;
      const dy = ty - obj.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= budget + 0.0001) {
        obj.x = tx;
        obj.y = ty;
        obj.tileC = obj.moving.c;
        obj.tileR = obj.moving.r;
        obj.moving = null;
        budget -= dist;
      } else if (dist > 0) {
        obj.x += (dx / dist) * budget;
        obj.y += (dy / dist) * budget;
        budget = 0;
      } else {
        obj.moving = null;
      }
    }
  };

  const updateShadows = (dt) => {
    for (const s of shadows) {
      if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);
      if (s.stun > 0) {
        s.stun = Math.max(0, s.stun - dt);
        s.moving = null;
        s.path = [];
        continue;
      }
      if (douse > 0) {
        s.moving = null;
        s.path = [];
        s.repath = 0;
        continue;
      }
      if (s.type === "blinker") {
        const cyc = (((levelTime + s.blinkOffset) % s.blinkPeriod) + s.blinkPeriod) % s.blinkPeriod;
        const active = cyc < s.blinkActiveFor;
        if (active && !s.blinkActive) {
          s.flash = 0.25;
          s.repath = 0;
        }
        s.blinkActive = active;
        if (!active) {
          s.moving = null;
          s.path = [];
          continue;
        }
      }
      if (s.repath > 0) s.repath -= dt;
      const distP = Math.hypot(player.x - s.x, player.y - s.y);
      let speed = s.speed + litCount * 0.9;
      if (s.type === "patrol" && distP <= 116 * enemyDetectMul()) speed += 8;
      if (slow > 0) speed *= 0.5;
      if (aura > 0 && distP <= 44) speed *= 0.55;
      if (!s.moving && (s.path.length === 0 || s.repath <= 0)) recomputeShadowPath(s);
      if (!s.moving && s.path.length === 0) continue;
      moveAlongPath(s, speed, dt);
    }
  };

  const snuffBeacon = (b) => {
    if (!b || !b.lit) return;
    b.lit = false;
    b.pulse = 0.6;
    litCount = Math.max(0, litCount - 1);
    addFloat(b.x, b.y - 16, "SNUFFED!", "#ff8a9c", 8);
    addBurst(b.x, b.y - 2, "#b47aff");
    beep(220, 0.12, { slide: 120 });
    syncGates(true);
  };

  const triggerEclipse = () => {
    if (!boss || boss.defeated) return;
    const pal = currentLevel().palette;
    let target = null;
    let best = Infinity;
    for (const b of beacons) {
      if (!b.lit) continue;
      const d = Math.hypot(b.x - boss.x, b.y - boss.y);
      if (d < best) {
        best = d;
        target = b;
      }
    }
    if (!target) {
      addFloat(boss.x, boss.y - 28, "ECLIPSE FIZZLES", pal.hudDim, 7);
      return;
    }
    target.lit = false;
    target.pulse = 0.6;
    litCount = Math.max(0, litCount - 1);
    addFloat(target.x, target.y - 16, "ECLIPSED!", "#ff8ac8", 8);
    addBurst(target.x, target.y - 2, "#b47aff");
    beep(180, 0.12, { slide: 110 });
    syncGates(true);
  };

  const updateRival = (dt) => {
    if (!rival) return;
    if (rival.flash > 0) rival.flash = Math.max(0, rival.flash - dt);
    if (rival.stun > 0) {
      rival.stun = Math.max(0, rival.stun - dt);
      rival.moving = null;
      rival.path = [];
      rival.snuffTimer = 0;
      rival.target = null;
      return;
    }
    if (rival.repath > 0) rival.repath -= dt;
    let target = null;
    let best = Infinity;
    for (let i = 0; i < beacons.length; i++) {
      const b = beacons[i];
      if (!b.lit) continue;
      const d = Math.hypot(b.x - rival.x, b.y - rival.y);
      if (d < best) {
        best = d;
        target = i;
      }
    }
    if (target === null) {
      rival.snuffTimer = 0;
      rival.target = null;
      const [sc, sr] = rival.spawn;
      const sx = tileCenterX(sc);
      const sy = tileCenterY(sr);
      if (!rival.moving && rival.path.length === 0 && Math.hypot(sx - rival.x, sy - rival.y) <= 1) return;
      if (!rival.moving && (rival.path.length === 0 || rival.repath <= 0)) {
        rival.path = bfsPath(rival.tileC, rival.tileR, sc, sr);
        rival.repath = 0.4;
      }
      if (!rival.moving && rival.path.length === 0) {
        const dx = sx - rival.x;
        const dy = sy - rival.y;
        const d = Math.hypot(dx, dy);
        if (d > 0.001) {
          const step = Math.min(d, rival.speed * 0.6 * dt);
          rival.x += (dx / d) * step;
          rival.y += (dy / d) * step;
          if (step >= d) {
            rival.x = sx;
            rival.y = sy;
            rival.tileC = sc;
            rival.tileR = sr;
          }
        }
        return;
      }
      moveAlongPath(rival, rival.speed * 0.6, dt);
      return;
    }
    if (rival.target !== target) {
      rival.target = target;
      rival.snuffTimer = 0;
      rival.repath = 0;
    }
    const b = beacons[target];
    const distB = Math.hypot(b.x - rival.x, b.y - rival.y);
    if (distB <= 10) {
      rival.moving = null;
      rival.path = [];
      rival.snuffTimer += dt;
      if (rival.snuffTimer >= rival.snuffTime) {
        snuffBeacon(b);
        rival.snuffTimer = 0;
        rival.target = null;
        rival.repath = 0;
      }
      return;
    }
    let speed = rival.speed;
    if (slow > 0) speed *= 0.6;
    if (!rival.moving && (rival.path.length === 0 || rival.repath <= 0)) {
      rival.path = bfsPath(rival.tileC, rival.tileR, b.c, b.r);
      rival.repath = 0.3;
    }
    if (!rival.moving && rival.path.length === 0) {
      const dx = b.x - rival.x;
      const dy = b.y - rival.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d < 20) {
        const step = Math.min(d, speed * dt);
        rival.x += (dx / d) * step;
        rival.y += (dy / d) * step;
        if (step >= d) {
          rival.x = b.x;
          rival.y = b.y;
          rival.tileC = b.c;
          rival.tileR = b.r;
        }
      }
      return;
    }
    if (!rival.moving && rival.path.length === 0) return;
    moveAlongPath(rival, speed, dt);
  };

  const updateBoss = (dt) => {
    if (!boss || boss.defeated) return;
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    if (boss.teleportFx > 0) boss.teleportFx = Math.max(0, boss.teleportFx - dt);
    if (boss.stun > 0) {
      boss.stun = Math.max(0, boss.stun - dt);
      boss.moving = null;
      boss.path = [];
      boss.eclipsing = false;
      return;
    }
    if (douse > 0) {
      boss.moving = null;
      boss.path = [];
      boss.repath = 0;
      boss.eclipsing = false;
      return;
    }
    if (!boss.eclipse || (boss.phase || 1) < (boss.eclipseFromPhase || 1)) {
      boss.eclipsing = false;
    } else {
      const wasEclipsing = boss.eclipsing;
      boss.eclipseTimer -= dt;
      boss.eclipsing = boss.eclipseTimer <= 1.2 && boss.eclipseTimer > 0;
      if (boss.eclipsing && !wasEclipsing) {
        addFloat(boss.x, boss.y - 30, "ECLIPSE!", "#ff8ac8", 8);
        beep(220, 0.1, { slide: 130 });
      }
      if (boss.eclipseTimer <= 0) {
        triggerEclipse();
        boss.eclipseTimer = boss.eclipsePeriod;
        boss.eclipsing = false;
      }
    }
    if (boss.repath > 0) boss.repath -= dt;
    boss.patternTimer -= dt;
    const phaseExtra = Math.max(0, (boss.phase || 1) - 1);
    if (boss.patternTimer <= 0) {
      if (boss.mode === "sweep") {
        boss.mode = "stalk";
        boss.patternTimer = Math.max(1.2, (boss.enraged ? 2.2 : 3.6) - phaseExtra * 0.35);
      } else {
        boss.mode = "sweep";
        boss.patternTimer = Math.max(0.75, (boss.enraged ? 1.35 : 1.05) - phaseExtra * 0.15);
      }
    }
    const distP = Math.hypot(player.x - boss.x, player.y - boss.y);
    let speed = boss.speed + (boss.enraged ? 5 : 0) + phaseExtra * 2 + litCount * 0.4;
    if (boss.mode === "sweep") speed *= 1.75;
    if (slow > 0) speed *= 0.55;
    if (aura > 0 && distP <= 52) speed *= 0.8;
    if (!boss.moving && (boss.path.length === 0 || boss.repath <= 0)) {
      const pc = Math.max(0, Math.min(COLS - 1, Math.floor((player.x - OX) / TILE)));
      const pr = Math.max(0, Math.min(ROWS - 1, Math.floor((player.y - OY) / TILE)));
      boss.path = bfsPath(boss.tileC, boss.tileR, pc, pr);
      boss.repath = 0.3;
    }
    if (!boss.moving && boss.path.length === 0) return;
    moveAlongPath(boss, speed, dt);
  };

  const checkCollisions = () => {
    if (invuln > 0 || douse > 0 || hitBeat || clearing || cinderGrace > 0) return;
    for (const s of shadows) {
      if (s.stun > 0) continue;
      if (s.type === "blinker" && !s.blinkActive) continue;
      if (Math.hypot(player.x - s.x, player.y - s.y) <= 10) {
        onPlayerHit(s);
        if (invuln > 0 || hitBeat || state !== "playing") return;
      }
    }
    if (boss && !boss.defeated && boss.stun <= 0) {
      if (Math.hypot(player.x - boss.x, player.y - boss.y) <= 12) {
        onPlayerHit(boss);
      }
    }
  };

  // --- Update loop -----------------------------------------------------------
  const updateTitle = (dt, input) => {
    titleTime += dt;
    const tierKeys = TIERS.map((tier) => tier.key);
    const curIdx = Math.max(0, tierKeys.indexOf(titleTierKey));
    let nextIdx = curIdx;
    if (isHit(input, LEFT)) nextIdx = (curIdx + tierKeys.length - 1) % tierKeys.length;
    if (isHit(input, RIGHT)) nextIdx = (curIdx + 1) % tierKeys.length;
    if (nextIdx !== curIdx) {
      titleTierKey = tierKeys[nextIdx];
      if (titleCheckpoint) {
        titleChoice = canContinueCheckpoint() ? "continue" : "new";
      } else {
        titleChoice = "new";
      }
      cycle = normalizeCycle(
        canContinueCheckpoint() && titleChoice === "continue"
          ? titleCheckpoint.cycle
          : tierStartCycle(titleTierKey)
      );
      refreshTuning();
    }
    if (titleCheckpoint && (isHit(input, UP) || isHit(input, DOWN) || isHit(input, X))) {
      if (canContinueCheckpoint()) {
        titleChoice = titleChoice === "continue" ? "new" : "continue";
        cycle = normalizeCycle(
          titleChoice === "continue" ? titleCheckpoint.cycle : tierStartCycle(titleTierKey)
        );
        refreshTuning();
      } else {
        titleChoice = "new";
      }
    }
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    if (state === "title") {
      updateTitle(dt, input);
      return;
    }
    if (state !== "playing") return;

    elapsed += dt;
    if (!hitBeat) levelTime += dt;

    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (respawnFlash > 0) respawnFlash = Math.max(0, respawnFlash - dt);
    if (gateFlash > 0) gateFlash = Math.max(0, gateFlash - dt);
    if (flareCd > 0) flareCd = Math.max(0, flareCd - dt);
    if (flareFx > 0) flareFx = Math.max(0, flareFx - dt);
    if (douse > 0) douse = Math.max(0, douse - dt);
    if (douseCd > 0) douseCd = Math.max(0, douseCd - dt);
    if (douseFx > 0) douseFx = Math.max(0, douseFx - dt);
    if (cinderCd > 0) cinderCd = Math.max(0, cinderCd - dt);
    if (cinderFx > 0) cinderFx = Math.max(0, cinderFx - dt);
    if (cinderGrace > 0) cinderGrace = Math.max(0, cinderGrace - dt);
    if (aura > 0) aura = Math.max(0, aura - dt);
    if (slow > 0) slow = Math.max(0, slow - dt);
    if (multTimer > 0) multTimer = Math.max(0, multTimer - dt);
    if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt);
    if (hitDim > 0) hitDim = Math.max(0, hitDim - dt);
    if (hitShake > 0) hitShake = Math.max(0, hitShake - dt);
    if (clearFlash > 0) clearFlash = Math.max(0, clearFlash - dt);
    for (const b of beacons) if (b.pulse > 0) b.pulse = Math.max(0, b.pulse - dt);
    for (const g of gates) if (g.flash > 0) g.flash = Math.max(0, g.flash - dt);
    if (boss) {
      if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dt);
      if (boss.teleportFx > 0) boss.teleportFx = Math.max(0, boss.teleportFx - dt);
    }
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.timer -= dt;
      f.y -= 16 * dt;
      if (f.timer <= 0) floats.splice(i, 1);
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.timer -= dt;
      if (b.timer <= 0) bursts.splice(i, 1);
    }
    updateSparks(dt);

    // Life-loss / last-light beat: hold the playfield (Wisp stays visible in
    // the shatter light) before respawning or entering the result overlay.
    if (hitBeat) {
      hitBeat.age += dt;
      hitBeat.timer = Math.max(0, hitBeat.timer - dt);
      if (hitBeat.timer <= 0) {
        const finished = hitBeat;
        hitBeat = null;
        if (finished.kind === "defeat") {
          state = "over";
          message = OVER_MESSAGE;
          beep(98, 0.24, { slide: 70, gain: 0.03 });
        } else {
          respawnAfterHit();
          spawnSparks(player.x, player.y - 2, 8, {
            power: 42,
            colors: ["#ffe9a6", "#ffd67a", "#fff3b0"],
            sizeMax: 2,
            life: 0.5,
            gravity: 6,
            kind: "spark",
          });
        }
      }
      return;
    }

    // Clear / victory card beat: light particles resolve and play is frozen
    // until the card finishes or is skipped with A/B after its skip delay.
    if (clearing) {
      syncGates(false);
      clearAge += dt;
      clearTimer = Math.max(0, clearTimer - dt);
      const skipAfter = clearKind === "victory" ? VICTORY_SKIP_AFTER : CLEAR_SKIP_AFTER;
      if (clearAge >= skipAfter && (isHit(input, A) || isHit(input, B))) {
        clearTimer = 0;
      }
      if (banner) {
        banner.age = clearAge;
        banner.timer = clearTimer;
      }
      if (clearTimer <= 0) finishClear();
      return;
    }

    let skipBanner = false;
    if (banner) {
      banner.age = (banner.age || 0) + dt;
      if (
        banner.skippable &&
        banner.age > 0.3 &&
        (isHit(input, A) || isHit(input, B) || isHit(input, X))
      ) {
        banner.timer = 0;
        skipBanner = true;
      } else {
        banner.timer -= dt;
      }
      if (banner && banner.timer <= 0) banner = null;
    }

    syncGates(false);

    if (!skipBanner) {
      if (isHit(input, A) || (isDown(input, A) && flareCd <= 0)) tryFlare();
      if (isHit(input, B)) tryDouse();
      if (isHit(input, X)) tryCinderStep(input);
      if (clearing || hitBeat) return;
    }

    const rawAx = axisX(input);
    const rawAy = axisY(input);
    const rawNonzero = rawAx !== 0 || rawAy !== 0;
    const dirEdge =
      isHit(input, LEFT) ||
      isHit(input, RIGHT) ||
      isHit(input, UP) ||
      isHit(input, DOWN);
    if (rawNonzero && (rawAx !== lastRawAx || rawAy !== lastRawAy || dirEdge)) {
      moveBuffer.x = rawAx;
      moveBuffer.y = rawAy;
      moveBuffer.timer = INPUT_BUFFER_TIME;
    }
    lastRawAx = rawAx;
    lastRawAy = rawAy;
    let ax = rawAx;
    let ay = rawAy;
    if (!rawNonzero && moveBuffer.timer > 0) {
      ax = moveBuffer.x;
      ay = moveBuffer.y;
    }
    if (moveBuffer.timer > 0) moveBuffer.timer = Math.max(0, moveBuffer.timer - dt);

    if (cinderDash > 0) {
      if (cinderDirX !== 0) {
        player.facingX = cinderDirX;
        player.facingY = 0;
      } else if (cinderDirY !== 0) {
        player.facingY = cinderDirY;
        player.facingX = 0;
      }
      stepCinderDash(dt);
    } else {
      if (ax !== 0) {
        player.facingX = ax;
        player.facingY = 0;
      }
      if (ay !== 0) {
        player.facingY = ay;
        player.facingX = 0;
      }
      const singleAxis = ax !== 0 ? ay === 0 : ay !== 0;
      if (ax !== 0) movePlayerAxis("x", ax, dt, singleAxis);
      if (ay !== 0) movePlayerAxis("y", ay, dt, singleAxis);
    }

    for (const b of beacons) {
      if (b.lit) continue;
      if (Math.hypot(player.x - b.x, player.y - b.y) <= 11) {
        igniteBeacon(b);
        if (clearing) return;
      }
    }

    for (const p of pickups) {
      if (p.collected) continue;
      if (Math.hypot(player.x - p.x, player.y - p.y) <= 11) collectPickup(p);
    }

    updateShadows(dt);
    updateRival(dt);
    if (boss && !boss.defeated) updateBoss(dt);
    checkCollisions();
  };

  // --- Rendering helpers -----------------------------------------------------
  const drawGlow = (ctx, x, y, r, color) => {
    fillCircle(ctx, x, y, r, color);
  };

  const drawHeart = (ctx, x, y, full) => {
    const c = full ? "#ffcf6a" : "#3a3144";
    rect(ctx, x + 1, y, 5, 1, c);
    rect(ctx, x, y + 1, 7, 2, c);
    rect(ctx, x, y + 3, 7, 1, c);
    rect(ctx, x + 1, y + 4, 5, 1, c);
    rect(ctx, x + 2, y + 5, 3, 1, c);
    rect(ctx, x + 3, y + 6, 1, 1, c);
  };

  const drawFloorTile = (ctx, pal, lvl, r, c) => {
    const x = OX + c * TILE;
    const y = OY + r * TILE;
    const alt = (c + r) % 2 === 0;
    rect(ctx, x, y, TILE, TILE, alt ? pal.floorA : pal.floorB);
    if (lvl === 0) {
      rect(ctx, x, y + 11, TILE, 1, pal.floorLine);
      const seam = (c * 5 + r * 3) % 2 === 0 ? 4 : 11;
      rect(ctx, x + seam, y + 11, 1, 5, pal.floorLine);
      if ((c * 11 + r * 17) % 7 === 0) rect(ctx, x + 5, y + 4, 2, 1, pal.floorAccent);
      if ((c * 7 + r * 13) % 11 === 0) rect(ctx, x + 10, y + 7, 1, 1, pal.floorAccent2);
    } else if (lvl === 1) {
      if ((c + r * 2) % 5 === 0) {
        rect(ctx, x + 7, y + 6, 2, 2, pal.floorAccent);
        rect(ctx, x + 7, y + 10, 2, 1, pal.floorAccent);
      }
      if ((c * 13 + r * 7) % 9 === 0) rect(ctx, x + 4, y + 11, 5, 1, pal.floorLine);
      if ((c * 5 + r * 11) % 13 === 0) rect(ctx, x + 11, y + 4, 1, 1, pal.floorAccent2);
    } else if (lvl === 2) {
      if ((c * 7 + r * 5) % 8 === 0) {
        rect(ctx, x + 6, y + 6, 1, 1, pal.floorAccent);
        rect(ctx, x + 9, y + 9, 1, 1, pal.floorAccent);
        rect(ctx, x + 7, y + 8, 1, 1, pal.floorAccent2);
      }
      if ((c * 3 + r * 7) % 11 === 0) rect(ctx, x + 11, y + 4, 2, 1, pal.floorAccent2);
      if ((c + r) % 3 === 0) rect(ctx, x + 3, y + 12, 7, 1, pal.floorLine);
    } else if (lvl === 3) {
      if ((c + r * 3) % 6 === 0) {
        rect(ctx, x + 7, y + 5, 2, 2, pal.floorAccent);
        rect(ctx, x + 5, y + 6, 1, 1, pal.floorAccent2);
      }
      if ((c * 5 + r * 11) % 9 === 0) rect(ctx, x + 12, y + 3, 1, 4, pal.floorLine);
      if ((c + r) % 4 === 0) rect(ctx, x + 3, y + 12, 5, 1, pal.floorLine);
    } else if (lvl === 4) {
      rect(ctx, x, y + 7, TILE, 1, pal.floorLine);
      rect(ctx, x + ((c * 5 + r * 3) % 12), y + 7, 1, 2, pal.floorAccent2);
      if ((c + r * 2) % 5 === 0) rect(ctx, x + 4, y + 3, 2, 1, pal.floorAccent);
      if ((c * 7 + r) % 11 === 0) rect(ctx, x + 11, y + 11, 2, 2, pal.floorAccent2);
    } else {
      if ((c * 3 + r * 5) % 10 === 0) {
        rect(ctx, x + 5, y + 5, 1, 5, pal.floorAccent);
        rect(ctx, x + 4, y + 6, 3, 1, pal.floorAccent);
      }
      if ((c + r * 2) % 7 === 0) rect(ctx, x + 9, y + 9, 3, 1, pal.floorAccent2);
      if ((c * 11 + r * 7) % 13 === 0) rect(ctx, x + 3, y + 12, 6, 1, pal.floorLine);
    }
    rect(ctx, x, y, TILE, 1, "rgba(0,0,0,0.12)");
    rect(ctx, x, y, 1, TILE, "rgba(0,0,0,0.10)");
  };

  const drawWallTile = (ctx, pal, lvl, r, c) => {
    const x = OX + c * TILE;
    const y = OY + r * TILE;
    const border = r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1;
    const hash = (c * 7 + r * 13 + lvl * 5) % 7;
    rect(ctx, x, y, TILE, TILE, border ? pal.wallSide : pal.wallFace);
    rect(ctx, x + 1, y + 1, TILE - 2, TILE - 3, border ? pal.wallFace : pal.wallTop);
    rect(ctx, x + 1, y + 1, TILE - 2, 2, pal.wallEdge);
    rect(ctx, x + 1, y + TILE - 4, TILE - 2, 2, pal.wallShadow);
    if (lvl === 0) {
      if (hash === 0) rect(ctx, x + 4, y + 8, 6, 1, pal.wallShadow);
      else if (hash === 1) rect(ctx, x + 10, y + 5, 1, 5, pal.wallShadow);
      else if (hash === 2) rect(ctx, x + 5, y + 6, 2, 2, pal.wallAccent);
      else if (hash === 3) rect(ctx, x + 10, y + 8, 4, 1, pal.wallEdge);
    } else if (lvl === 1) {
      if (hash === 0) {
        rect(ctx, x + 7, y + 5, 2, 6, pal.wallAccent);
        rect(ctx, x + 5, y + 7, 6, 2, pal.wallAccent);
      } else if (hash === 1) rect(ctx, x + 5, y + 6, 5, 1, pal.floorAccent);
      else if (hash === 2) {
        rect(ctx, x + 6, y + 9, 1, 1, pal.wallAccent);
        rect(ctx, x + 9, y + 6, 1, 1, pal.floorAccent2);
      }
    } else if (lvl === 2) {
      if (hash === 0) {
        rect(ctx, x + 4, y + 6, 5, 1, pal.wallAccent);
        rect(ctx, x + 8, y + 7, 1, 4, pal.wallAccent);
      } else if (hash === 1) rect(ctx, x + 9, y + 5, 1, 5, pal.wallEdge);
      else if (hash === 2) rect(ctx, x + 5, y + 9, 4, 1, pal.accent2);
      else if (hash === 3) rect(ctx, x + 11, y + 6, 2, 2, pal.wallEdge);
    } else if (lvl === 3) {
      if (hash === 0) {
        rect(ctx, x + 5, y + 5, 5, 1, pal.wallAccent);
        rect(ctx, x + 7, y + 6, 1, 3, pal.wallAccent);
        rect(ctx, x + 6, y + 9, 3, 1, pal.wallAccent);
      } else if (hash === 1) rect(ctx, x + 4, y + 9, 6, 1, pal.wallEdge);
      else if (hash === 2) rect(ctx, x + 10, y + 5, 1, 1, pal.wallAccent);
      else if (hash === 3) rect(ctx, x + 5, y + 6, 1, 4, pal.floorAccent);
    } else if (lvl === 4) {
      if (hash === 0) {
        rect(ctx, x + 3, y + 6, 2, 6, pal.wallEdge);
        rect(ctx, x + 11, y + 6, 2, 6, pal.wallEdge);
      } else if (hash === 1) {
        rect(ctx, x + 5, y + 5, 6, 1, pal.wallAccent);
        rect(ctx, x + 7, y + 4, 2, 2, pal.accent2);
      } else if (hash === 2) rect(ctx, x + 5, y + 9, 5, 1, pal.wallShadow);
      else if (hash === 3) rect(ctx, x + 6, y + 6, 2, 2, pal.wallAccent);
    } else {
      if (hash === 0) {
        rect(ctx, x + 5, y + 6, 6, 1, pal.wallAccent);
        rect(ctx, x + 7, y + 8, 2, 3, pal.accent2);
      } else if (hash === 1) {
        rect(ctx, x + 10, y + 5, 1, 6, pal.wallEdge);
        rect(ctx, x + 9, y + 7, 3, 1, pal.wallEdge);
      } else if (hash === 2) rect(ctx, x + 4, y + 9, 3, 2, pal.wallAccent);
      else if (hash === 3) rect(ctx, x + 6, y + 6, 4, 1, pal.accent2);
    }
  };

  const drawGate = (ctx, g, pal, lvl) => {
    const gx = g.x;
    const gy = g.y;
    if (g.phase) {
      if (g.open) {
        rect(ctx, gx - 7, gy - 7, 14, 14, "rgba(120,240,255,0.07)");
        rect(ctx, gx - 7, gy - 7, 14, 2, pal.accent);
        rect(ctx, gx - 7, gy + 5, 14, 2, pal.accent);
        rect(ctx, gx - 7, gy - 7, 2, 14, pal.accent);
        rect(ctx, gx + 5, gy - 7, 2, 14, pal.accent);
        if (g.flash > 0) rect(ctx, gx - 4, gy - 4, 8, 8, rgba(pal.accent, 0.25));
      } else {
        rect(ctx, gx - 7, gy - 7, 14, 14, "#140a1e");
        rect(ctx, gx - 7, gy - 7, 14, 2, pal.accent2);
        rect(ctx, gx - 7, gy + 5, 14, 2, pal.accent2);
        rect(ctx, gx - 7, gy - 7, 2, 14, pal.accent2);
        rect(ctx, gx + 5, gy - 7, 2, 14, pal.accent2);
        const pulse = Math.sin(levelTime * 7 + g.r) * 1.4;
        for (let i = -1; i <= 1; i++) {
          rect(ctx, gx + i * 4 - 1, gy - 4 + Math.round(pulse), 2, 9, i === 0 ? pal.accent : pal.accent2);
        }
        rect(ctx, gx - 5, gy - 4, 10, 8, "rgba(255,107,138,0.22)");
      }
      return;
    }
    if (g.open) {
      const glow = g.flash > 0 ? pal.accentSoft : pal.accent;
      rect(ctx, gx - 7, gy - 7, 14, 14, "rgba(10,14,26,0.45)");
      rect(ctx, gx - 7, gy - 7, 14, 2, glow);
      rect(ctx, gx - 7, gy + 5, 14, 2, glow);
      rect(ctx, gx - 7, gy - 7, 2, 14, glow);
      rect(ctx, gx + 5, gy - 7, 2, 14, glow);
      if (g.flash > 0) rect(ctx, gx - 5, gy - 5, 10, 10, rgba(pal.accent, 0.28));
      return;
    }
    rect(ctx, gx - 7, gy - 7, 14, 14, "#191a2a");
    rect(ctx, gx - 7, gy - 7, 14, 2, lvl === 0 ? "#5b4a3a" : lvl === 1 ? pal.wallEdge : pal.wallAccent);
    rect(ctx, gx - 7, gy + 5, 14, 2, lvl === 0 ? "#5b4a3a" : lvl === 1 ? pal.wallEdge : pal.wallAccent);
    if (g.requires) {
      // Resonance gems above the lock bars.
      const barCol = lvl >= 3 ? pal.wallEdge : "#b98a4a";
      const barHi = lvl >= 3 ? pal.accentSoft : "#ffe0a0";
      for (let k = 0; k < g.requires.length; k++) {
        const req = g.requires[k];
        const lit = beacons[req] && beacons[req].lit;
        const gemX = gx - 4 + k * 5;
        rect(ctx, gemX, gy - 5, 3, 3, lit ? pal.accent : "#2e3a4a");
        if (lit) rect(ctx, gemX, gy - 5, 1, 1, pal.accentSoft);
      }
      for (let i = -1; i <= 1; i++) {
        rect(ctx, gx + i * 4 - 1, gy - 1, 2, 6, barCol);
        rect(ctx, gx + i * 4 - 1, gy - 1, 2, 1, barHi);
      }
      rect(ctx, gx - 5, gy + 1, 10, 2, lvl >= 3 ? pal.wallSide : "#6b4a2a");
    } else if (g.minLit != null) {
      rect(ctx, gx - 6, gy - 6, 12, 12, "#2a1530");
      for (let i = -1; i <= 1; i++) {
        rect(ctx, gx + i * 4 - 1, gy - 5, 1, 10, pal.accent2);
      }
      const ok = Math.min(litCount, g.minLit);
      drawText(ctx, `${ok}/${g.minLit}`, gx, gy - 4, {
        size: 7,
        align: "center",
        color: litCount >= g.minLit ? pal.accentSoft : pal.accent,
      });
      rect(ctx, gx - 6, gy - 6, 12, 1, pal.wallAccent);
      rect(ctx, gx - 6, gy + 5, 12, 1, pal.wallAccent);
    } else {
      // Lantern Halls brass-barred study door with a keyhole.
      for (let i = -1; i <= 1; i++) {
        rect(ctx, gx + i * 4 - 1, gy - 6, 2, 12, "#c28845");
        rect(ctx, gx + i * 4 - 1, gy - 6, 2, 2, "#ffd48a");
      }
      rect(ctx, gx - 3, gy - 2, 6, 4, "#7a4d28");
      rect(ctx, gx - 1, gy - 1, 2, 2, "#ffd48a");
    }
    if (g.flash > 0) rect(ctx, gx - 5, gy - 5, 10, 10, rgba(pal.accent, 0.28));
  };

  // Local alias avoids shadowing the palette argument name.
  const drawPickup = (ctx, p, idx) => {
    const bob = Math.round(Math.sin(elapsed * 4 + idx * 1.7) * 1.5);
    const x = p.x;
    const y = p.y + bob;
    const pulse = 0.5 + Math.sin(elapsed * 5 + idx) * 0.5;
    let glowCol = "rgba(255,226,122,0.16)";
    if (p.type === "oil") glowCol = `rgba(255,214,120,${0.16 + pulse * 0.08})`;
    else if (p.type === "ward") glowCol = `rgba(143,232,255,${0.14 + pulse * 0.08})`;
    else if (p.type === "hush") glowCol = `rgba(184,168,255,${0.14 + pulse * 0.08})`;
    else if (p.type === "ember") glowCol = `rgba(255,140,130,${0.14 + pulse * 0.08})`;
    else if (p.type === "veil") glowCol = `rgba(160,130,255,${0.16 + pulse * 0.1})`;
    fillCircle(ctx, x, y, 10 + pulse * 1.5, glowCol);
    if (p.type === "mote") {
      rect(ctx, x - 1, y - 5, 2, 10, "#ffe27a");
      rect(ctx, x - 5, y - 1, 10, 2, "#ffe27a");
      rect(ctx, x - 2, y - 2, 4, 4, "#fff7cc");
      rect(ctx, x - 1, y - 1, 2, 2, "#ffffff");
    } else if (p.type === "oil") {
      rect(ctx, x - 2, y - 6, 4, 2, "#e8d28a");
      rect(ctx, x - 4, y - 4, 8, 8, "#3a6ea8");
      rect(ctx, x - 3, y - 3, 6, 6, "#8fe8ff");
      rect(ctx, x - 1, y - 4, 2, 8, "#fff3b0");
      rect(ctx, x - 3, y - 1, 6, 2, "#fff3b0");
      rect(ctx, x - 4, y - 4, 8, 1, "#1f4f80");
    } else if (p.type === "ward") {
      rect(ctx, x - 4, y - 5, 8, 2, "#8fe8ff");
      rect(ctx, x - 5, y - 3, 10, 5, "#5cc8e8");
      rect(ctx, x - 4, y + 2, 8, 2, "#3a8fb8");
      rect(ctx, x - 2, y + 4, 4, 1, "#2a6f98");
      rect(ctx, x - 1, y - 3, 2, 5, "#e8ffff");
    } else if (p.type === "hush") {
      rect(ctx, x - 1, y - 6, 2, 2, "#d8d0ff");
      rect(ctx, x - 4, y - 4, 8, 3, "#b8a8e8");
      rect(ctx, x - 5, y - 1, 10, 3, "#9a88d8");
      rect(ctx, x - 1, y + 2, 2, 2, "#ffe27a");
      rect(ctx, x - 3, y - 3, 2, 1, "#f0eaff");
    } else if (p.type === "gild") {
      rect(ctx, x - 5, y + 3, 10, 2, "#c88a2a");
      rect(ctx, x - 4, y - 2, 2, 5, "#ffd67a");
      rect(ctx, x - 1, y - 4, 2, 7, "#ffe9a6");
      rect(ctx, x + 2, y - 2, 2, 5, "#ffd67a");
      rect(ctx, x - 4, y + 1, 8, 2, "#ffb84d");
      rect(ctx, x - 1, y - 6, 2, 2, "#fff7cc");
    } else if (p.type === "ember") {
      rect(ctx, x - 4, y - 4, 3, 3, "#ff8a7a");
      rect(ctx, x + 1, y - 4, 3, 3, "#ff8a7a");
      rect(ctx, x - 5, y - 2, 10, 4, "#ff9b8a");
      rect(ctx, x - 3, y + 2, 6, 2, "#ff6b6b");
      rect(ctx, x - 1, y + 4, 2, 1, "#ffd67a");
      rect(ctx, x - 1, y - 2, 2, 2, "#ffe9a6");
    } else if (p.type === "veil") {
      rect(ctx, x - 5, y - 4, 6, 8, "#6b58c8");
      rect(ctx, x - 2, y - 5, 7, 8, "#a48cff");
      rect(ctx, x + 1, y - 3, 4, 4, "#d8ccff");
      rect(ctx, x - 3, y - 2, 2, 1, "#f4f0ff");
      rect(ctx, x + 2, y + 3, 2, 2, "#ffe27a");
    }
    if (Math.floor(elapsed * 6 + idx) % 3 === 0) {
      rect(ctx, x + 6, y - 6, 1, 1, "#ffffff");
      rect(ctx, x - 7, y + 4, 1, 1, "rgba(255,255,255,0.7)");
    }
  };

  const drawBeacon = (ctx, b, pal) => {
    const x = b.x;
    const y = b.y;
    const bob = b.lit ? Math.round(Math.sin(elapsed * 4 + b.c) * 1) : 0;
    rect(ctx, x - 6, y + 6, 12, 3, pal.wallSide);
    rect(ctx, x - 4, y + 4, 8, 2, pal.wallEdge);
    if (b.lit) {
      drawGlow(ctx, x, y - 1, 15 + Math.sin(elapsed * 5 + b.r) * 1.5, rgba(pal.accent, 0.17));
      drawGlow(ctx, x, y - 1, 9, rgba("#ffd267", 0.28));
      rect(ctx, x - 4, y - 5 + bob, 8, 9, "#3a2c20");
      rect(ctx, x - 3, y - 6 + bob, 6, 10, "#ffd267");
      rect(ctx, x - 2, y - 4 + bob, 4, 5, "#fff3b0");
      rect(ctx, x - 3, y - 7 + bob, 6, 1, "#8f5d2c");
      rect(ctx, x - 1, y - 8 + bob, 2, 1, "#ffd267");
      if (b.pulse > 0) {
        const rad = 10 + (1 - b.pulse / 0.6) * 14;
        strokeCircle(ctx, x, y - 1, rad, rgba(pal.accent, b.pulse / 0.6), 2);
      }
    } else {
      rect(ctx, x - 4, y - 4, 8, 8, pal.wallSide);
      rect(ctx, x - 3, y - 5, 6, 9, "#4a506e");
      rect(ctx, x - 2, y - 3, 4, 4, pal.wallShadow);
      rect(ctx, x - 1, y - 2, 2, 2, "#7b7fa0");
      rect(ctx, x - 3, y - 6, 6, 1, "#8a90b4");
    }
  };

  const drawDazedShadow = (ctx, s) => {
    const bob = Math.round(Math.sin(elapsed * 5 + s.index * 2.1) * 1);
    const sx = Math.round(s.x);
    const sy = Math.round(s.y) + bob;
    drawGlow(ctx, sx, sy, 13, "rgba(120,150,220,0.16)");
    rect(ctx, sx - 6, sy - 2, 12, 8, "#241f3c");
    rect(ctx, sx - 5, sy - 5, 10, 4, "#2f2a50");
    rect(ctx, sx - 7, sy + 6, 4, 2, "#1a1730");
    rect(ctx, sx + 3, sy + 6, 4, 2, "#1a1730");
    rect(ctx, sx - 3, sy - 2, 2, 1, "#8fe8ff");
    rect(ctx, sx + 1, sy - 2, 2, 1, "#8fe8ff");
    for (let k = 0; k < 3; k++) {
      const ang = elapsed * 6 + k * 2.1 + s.index;
      const px = sx + Math.round(Math.cos(ang) * 9);
      const py = sy - 9 + Math.round(Math.sin(ang) * 3);
      rect(ctx, px, py, 2, 2, "#ffe27a");
    }
  };

  const drawPatrolShadow = (ctx, s) => {
    const bob = Math.round(Math.sin(elapsed * 5 + s.index * 2.1) * 1);
    const sx = Math.round(s.x);
    const sy = Math.round(s.y) + bob;
    drawGlow(ctx, sx, sy, 12, "rgba(120,60,180,0.22)");
    rect(ctx, sx - 5, sy - 5, 10, 9, "#120d22");
    rect(ctx, sx - 6, sy - 3, 12, 5, "#221743");
    rect(ctx, sx - 7, sy + 1, 3, 5, "#120d22");
    rect(ctx, sx + 4, sy + 1, 3, 5, "#120d22");
    rect(ctx, sx - 3, sy + 4, 2, 3, "#1a1233");
    rect(ctx, sx + 2, sy + 4, 2, 3, "#1a1233");
    rect(ctx, sx - 4, sy - 6, 8, 2, "#4b3485");
    const look = player.x < s.x ? -1 : 1;
    rect(ctx, sx - 4, sy - 3, 3, 2, "#c8b4ff");
    rect(ctx, sx + 1, sy - 3, 3, 2, "#c8b4ff");
    rect(ctx, sx - 3 + (look > 0 ? 1 : 0), sy - 3, 1, 2, "#1a0f30");
    rect(ctx, sx + 2 + (look > 0 ? 1 : 0), sy - 3, 1, 2, "#1a0f30");
  };

  const drawStalkerShadow = (ctx, s) => {
    const bob = Math.round(Math.sin(elapsed * 7 + s.index * 1.7) * 1);
    const sx = Math.round(s.x);
    const sy = Math.round(s.y) + bob;
    const dir = Math.sin(elapsed * 8 + s.index) > 0 ? 1 : -1;
    drawGlow(ctx, sx, sy, 12, "rgba(220,70,130,0.18)");
    // Lean trailing wisp.
    rect(ctx, sx - dir * 8, sy + 1, 5, 2, "rgba(120,40,90,0.5)");
    rect(ctx, sx - dir * 11, sy - 1, 4, 2, "rgba(120,40,90,0.3)");
    rect(ctx, sx - 4, sy - 7, 8, 11, "#180c20");
    rect(ctx, sx - 6, sy - 4, 12, 6, "#2c1236");
    rect(ctx, sx - 7, sy + 2, 3, 6, "#140a1c");
    rect(ctx, sx + 4, sy + 2, 3, 6, "#140a1c");
    rect(ctx, sx - 2, sy + 6, 2, 3, "#200f2c");
    rect(ctx, sx + 1, sy + 6, 2, 3, "#200f2c");
    // Horn/crest and hot eyes.
    rect(ctx, sx - 3, sy - 9, 2, 3, "#8a3a6a");
    rect(ctx, sx + 1, sy - 9, 2, 3, "#8a3a6a");
    rect(ctx, sx - 4, sy - 4, 3, 2, "#ff7b9c");
    rect(ctx, sx + 1, sy - 4, 3, 2, "#ff7b9c");
    rect(ctx, sx - 3 + (dir > 0 ? 1 : 0), sy - 4, 1, 2, "#3a0a22");
    rect(ctx, sx + 2 - (dir > 0 ? 1 : 0), sy - 4, 1, 2, "#3a0a22");
  };

  const drawBlinkerShadow = (ctx, s) => {
    const cyc = (((levelTime + s.blinkOffset) % s.blinkPeriod) + s.blinkPeriod) % s.blinkPeriod;
    const active = cyc < s.blinkActiveFor;
    const remainingDim = s.blinkPeriod - cyc;
    const warning = !active && remainingDim < 0.65;
    const sx = Math.round(s.x);
    const sy = Math.round(s.y) + (active ? Math.round(Math.sin(elapsed * 9 + s.index) * 1) : 0);
    if (!active) {
      // Dormant in the dark: faint shimmer, then a warning pulse before it wakes.
      const flicker = yFlicker(elapsed * 12 + s.index);
      const alpha = warning ? 0.22 + flicker * 0.3 : 0.06 + flicker * 0.05;
      rect(ctx, sx - 4, sy - 4, 8, 8, `rgba(150,220,255,${alpha})`);
      rect(ctx, sx - 3, sy - 2, 2, 1, `rgba(200,250,255,${alpha * 2.4})`);
      rect(ctx, sx + 1, sy - 2, 2, 1, `rgba(200,250,255,${alpha * 2.4})`);
      if (warning) {
        rect(ctx, sx - 1, sy - 9, 2, 2, "rgba(180,240,255,0.8)");
        rect(ctx, sx - 5, sy - 5, 2, 2, "rgba(180,240,255,0.6)");
        rect(ctx, sx + 3, sy - 5, 2, 2, "rgba(180,240,255,0.6)");
      }
      return;
    }
    const flicker = 0.75 + yFlicker(elapsed * 18 + s.index) * 0.25;
    drawGlow(ctx, sx, sy, 14, `rgba(110,220,255,${0.22 * flicker})`);
    rect(ctx, sx - 5, sy - 6, 10, 11, `rgba(26,58,78,${0.9 * flicker})`);
    rect(ctx, sx - 6, sy - 3, 12, 6, `rgba(48,122,148,${0.85 * flicker})`);
    rect(ctx, sx - 7, sy + 2, 3, 5, "#173848");
    rect(ctx, sx + 4, sy + 2, 3, 5, "#173848");
    rect(ctx, sx - 4, sy - 8, 8, 2, "#7fefff");
    rect(ctx, sx - 4, sy - 4, 3, 3, "#d8ffff");
    rect(ctx, sx + 1, sy - 4, 3, 3, "#d8ffff");
    rect(ctx, sx - 3, sy - 3, 1, 2, "#0f2e40");
    rect(ctx, sx + 2, sy - 3, 1, 2, "#0f2e40");
    if (s.flash > 0) strokeCircle(ctx, sx, sy, 9 + (1 - s.flash / 0.25) * 8, "rgba(143,232,255,0.6)", 2);
  };

  const yFlicker = (v) => (Math.sin(v) > 0 ? 1 : 0);

  const drawBoss = (ctx) => {
    if (!boss || boss.defeated) return;
    const bx = Math.round(boss.x);
    const by = Math.round(boss.y) + Math.round(Math.sin(elapsed * 3 + 1) * 1);
    const style = boss.style || "gloam";
    const theme =
      style === "cinder"
        ? {
            body: "#2a120a",
            armor: "#6a2a12",
            cloth: "#8a3a18",
            clothHi: "#b04a1c",
            crown: "#ffb04a",
            crownDim: "#d07a2a",
            limb: "#3a160c",
            foot: "#220c06",
            face: "#1a0804",
            eye: "#ffd070",
            eyeRage: "#ff5a3a",
            core: "#ff8a2a",
            aura: "rgba(255,120,40,0.18)",
            auraRage: "rgba(255,80,30,0.20)",
            sweep: "rgba(255,150,50,0.14)",
            eclipse: "rgba(255,170,80,0.14)",
            teleport: "rgba(255,170,90,0.7)",
          }
        : style === "unwritten"
          ? {
              body: "#1c1832",
              armor: "#4a4078",
              cloth: "#6a5aa8",
              clothHi: "#8a7ac8",
              crown: "#fff0b0",
              crownDim: "#d8c070",
              limb: "#2a2448",
              foot: "#141028",
              face: "#100c20",
              eye: "#fff2b0",
              eyeRage: "#ff9ad0",
              core: "#ffe090",
              aura: "rgba(190,170,255,0.18)",
              auraRage: "rgba(255,140,200,0.18)",
              sweep: "rgba(255,220,140,0.14)",
              eclipse: "rgba(200,180,255,0.16)",
              teleport: "rgba(220,200,255,0.7)",
            }
          : {
              body: "#170d22",
              armor: "#2a1438",
              cloth: "#3a1c4e",
              clothHi: "#4c2564",
              crown: "#7a3f93",
              crownDim: "#6a347f",
              limb: "#120a1a",
              foot: "#0f0716",
              face: "#0d0714",
              eye: "#ffb0d0",
              eyeRage: "#ff6b6b",
              core: "#d06bff",
              aura: "rgba(150,70,220,0.18)",
              auraRage: "rgba(255,80,110,0.16)",
              sweep: "rgba(255,90,120,0.12)",
              eclipse: "rgba(255,120,200,0.12)",
              teleport: "rgba(190,150,255,0.7)",
            };
    if (boss.teleportFx > 0) {
      strokeCircle(ctx, bx, by, 14 + (1 - boss.teleportFx / 0.5) * 18, theme.teleport, 2);
    }
    drawGlow(ctx, bx, by, 22, boss.enraged ? theme.auraRage : theme.aura);
    if (boss.mode === "sweep" && boss.stun <= 0) {
      drawGlow(ctx, bx, by, 28, theme.sweep);
    }
    if (boss.eclipsing && boss.stun <= 0) {
      const rad = 20 + Math.sin(elapsed * 9) * 2;
      fillCircle(ctx, bx, by - 6, 22, theme.eclipse);
      strokeCircle(ctx, bx, by - 6, rad, style === "cinder" ? "rgba(255,190,90,0.7)" : "rgba(255,140,210,0.7)", 2);
      for (let k = 0; k < 6; k++) {
        const ang = elapsed * 4 + (k * Math.PI) / 3;
        rect(
          ctx,
          bx + Math.round(Math.cos(ang) * (rad + 3)),
          by - 6 + Math.round(Math.sin(ang) * (rad + 3) * 0.55),
          2,
          2,
          style === "cinder" ? "#ffd070" : "#ff9ed6"
        );
      }
    }
    rect(ctx, bx - 10, by - 8, 20, 18, theme.body);
    rect(ctx, bx - 12, by - 3, 24, 11, theme.armor);
    rect(ctx, bx - 13, by + 5, 7, 10, theme.limb);
    rect(ctx, bx + 6, by + 5, 7, 10, theme.limb);
    rect(ctx, bx - 8, by + 12, 6, 4, theme.foot);
    rect(ctx, bx + 2, by + 12, 6, 4, theme.foot);
    rect(ctx, bx - 9, by - 16, 18, 10, theme.cloth);
    rect(ctx, bx - 7, by - 20, 14, 5, theme.clothHi);
    rect(ctx, bx - 10, by - 24, 3, 6, theme.crownDim);
    rect(ctx, bx - 3, by - 26, 3, 7, theme.crown);
    rect(ctx, bx + 2, by - 26, 3, 7, theme.crown);
    rect(ctx, bx + 7, by - 24, 3, 6, theme.crownDim);
    rect(ctx, bx - 7, by - 12, 14, 9, theme.face);
    const eyeCol = boss.stun > 0 ? "#8fe8ff" : boss.enraged ? theme.eyeRage : theme.eye;
    rect(ctx, bx - 5, by - 9, 4, 2, eyeCol);
    rect(ctx, bx + 1, by - 9, 4, 2, eyeCol);
    if (boss.enraged) {
      rect(ctx, bx - 6, by - 10, 2, 1, theme.eyeRage);
      rect(ctx, bx + 5, by - 10, 2, 1, theme.eyeRage);
    }
    rect(ctx, bx - 2, by + 1, 4, 5, boss.stun > 0 ? "#8fe8ff" : theme.core);
    rect(ctx, bx - 1, by + 2, 2, 2, "#ffffff");
    if (boss.mode === "sweep" && boss.stun <= 0) {
      rect(ctx, bx - 14, by - 2, 3, 2, theme.eyeRage);
      rect(ctx, bx + 11, by - 6, 3, 2, theme.eyeRage);
      rect(ctx, bx - 16, by + 5, 2, 2, theme.eyeRage);
    }
    if (style === "cinder") {
      for (let k = 0; k < 4; k++) {
        const fy = by - 28 - ((elapsed * 18 + k * 7) % 12);
        const fx = bx - 8 + k * 5 + Math.round(Math.sin(elapsed * 7 + k) * 1.5);
        rect(ctx, fx, Math.round(fy), 2, 2, k % 2 ? "#ffb04a" : "#ff7a3a");
      }
    } else if (style === "unwritten") {
      for (let k = 0; k < 5; k++) {
        const ang = elapsed * 1.8 + (k * Math.PI * 2) / 5;
        const fx = bx + Math.round(Math.cos(ang) * 19);
        const fy = by - 14 + Math.round(Math.sin(ang) * 8);
        rect(ctx, fx, fy, 4, 3, "rgba(255,246,210,0.85)");
        rect(ctx, fx + 1, fy + 3, 2, 1, theme.crownDim);
      }
    }
    if (boss.phaseCount > 1) {
      const pipW = boss.phaseCount * 5 - 2;
      for (let i = 0; i < boss.phaseCount; i++) {
        rect(
          ctx,
          bx - Math.round(pipW / 2) + i * 5,
          by - 33,
          3,
          2,
          i < boss.phase ? theme.crown : "rgba(40,32,60,0.85)"
        );
      }
    }
    if (boss.hitFlash > 0) {
      rect(ctx, bx - 12, by - 22, 24, 32, "rgba(255,255,255,0.42)");
    }
    if (boss.stun > 0) {
      for (let k = 0; k < 4; k++) {
        const ang = elapsed * 7 + k * 1.6;
        rect(
          ctx,
          bx + Math.round(Math.cos(ang) * 16),
          by - 24 + Math.round(Math.sin(ang) * 4),
          2,
          2,
          "#9ff2ff"
        );
      }
    }
  };

  const drawRival = (ctx) => {
    if (!rival) return;
    const rx = Math.round(rival.x);
    const ry = Math.round(rival.y) + (rival.stun > 0 ? 0 : Math.round(Math.sin(elapsed * 5) * 1));
    const redactor = rival.style === "redactor";
    drawGlow(ctx, rx, ry, 14, redactor ? "rgba(255,110,120,0.16)" : "rgba(255,180,110,0.14)");
    if (redactor) {
      // Redactor's long crimson red pen and inkwell.
      rect(ctx, rx + 4, ry - 15, 2, 21, "#b83a4a");
      rect(ctx, rx + 3, ry - 18, 4, 4, "#ffb0b8");
      rect(ctx, rx + 1, ry - 13, 8, 2, "#7a1f30");
      rect(ctx, rx - 7, ry + 4, 5, 5, "#2a1424");
      rect(ctx, rx - 6, ry + 3, 3, 2, "#ff5a6a");
    } else {
      // Long snuffer pole and bell jar.
      rect(ctx, rx + 4, ry - 13, 2, 19, "#8a6a48");
      rect(ctx, rx + 1, ry - 16, 8, 4, "#5a3a3a");
      rect(ctx, rx + 2, ry - 15, 6, 2, "#d8a060");
      rect(ctx, rx + 3, ry - 19, 4, 3, "#402830");
    }
    // Cloak and hood.
    const cloakA = redactor ? "#5a1c2e" : "#4a2840";
    const cloakB = redactor ? "#441422" : "#3a1e34";
    const cloakC = redactor ? "#7a283e" : "#6a3a52";
    const cloakD = redactor ? "#a03a54" : "#8a5068";
    rect(ctx, rx - 4, ry - 2, 8, 10, cloakA);
    rect(ctx, rx - 6, ry + 2, 12, 5, cloakB);
    rect(ctx, rx - 5, ry - 7, 10, 6, cloakC);
    rect(ctx, rx - 3, ry - 9, 6, 3, cloakD);
    rect(ctx, rx - 2, ry - 4, 4, 3, redactor ? "#f0d8c8" : "#f0cfa8");
    rect(ctx, rx - 1, ry - 3, 1, 1, "#2a1420");
    rect(ctx, rx + 1, ry - 3, 1, 1, "#2a1420");
    rect(ctx, rx - 3, ry + 7, 2, 2, "#1c0f1c");
    rect(ctx, rx + 1, ry + 7, 2, 2, "#1c0f1c");
    if (rival.stun > 0) {
      strokeCircle(ctx, rx, ry, 13, "rgba(190,230,255,0.75)", 2);
      for (let k = 0; k < 3; k++) {
        const ang = elapsed * 7 + k * 2.1;
        rect(
          ctx,
          rx + Math.round(Math.cos(ang) * 10),
          ry - 12 + Math.round(Math.sin(ang) * 3),
          2,
          2,
          "#ffe27a"
        );
      }
    }
    if (
      rival.stun <= 0 &&
      rival.target != null &&
      rival.snuffTimer > 0 &&
      beacons[rival.target] &&
      beacons[rival.target].lit
    ) {
      const b = beacons[rival.target];
      const frac = Math.min(1, rival.snuffTimer / rival.snuffTime);
      strokeCircle(ctx, b.x, b.y - 2, 13 + frac * 4, "rgba(255,130,160,0.68)", 2);
      rect(ctx, b.x - 12, b.y - 21, 24, 3, "#2a1420");
      rect(ctx, b.x - 11, b.y - 20, Math.max(1, Math.round(22 * frac)), 1, "#ff8a9c");
      drawText(ctx, "SNUFFING", b.x, b.y - 28, {
        size: 6,
        align: "center",
        color: "#ffc0cc",
      });
    }
    if (rival.flash > 0) {
      rect(ctx, rx - 8, ry - 16, 20, 26, "rgba(255,255,255,0.36)");
    }
  };

  const drawPlayer = (ctx, pal) => {
    if (!player) return;
    const px = Math.round(player.x);
    const py = Math.round(player.y);
    if (aura > 0) {
      const rad = AURA_RADIUS - 4 + Math.sin(elapsed * 5) * 2;
      fillCircle(ctx, px, py, AURA_RADIUS, "rgba(255,216,120,0.07)");
      fillCircle(ctx, px, py, AURA_RADIUS * 0.62, "rgba(255,230,160,0.09)");
      strokeCircle(ctx, px, py, rad, "rgba(255,214,110,0.38)", 1);
    }
    if (cinderDash > 0 || cinderFx > 0) {
      const k = cinderDash > 0 ? 1 : Math.max(0, cinderFx / CINDER_STEP_FX);
      for (let i = 1; i <= 4; i++) {
        const tx = px - cinderDirX * i * 5;
        const ty = py - cinderDirY * i * 5;
        rect(ctx, tx - 3, ty - 1, 6, 8, `rgba(255,170,90,${0.2 * k * (1 - i / 5)})`);
        if (i < 3) rect(ctx, tx - 1, ty - 5, 2, 2, `rgba(255,226,140,${0.45 * k * (1 - i / 4)})`);
      }
    }
    if (invuln > 0 && Math.floor(invuln * 22) % 2 === 0) {
      if (shield) strokeCircle(ctx, px, py, 12, "rgba(143,232,255,0.75)", 2);
      return;
    }
    // Ground shadow.
    rect(ctx, px - 5, py + 7, 10, 2, "rgba(0,0,0,0.3)");
    // Cloak and boots.
    rect(ctx, px - 5, py + 3, 10, 4, "#25547d");
    rect(ctx, px - 3, py + 6, 3, 2, "#193b58");
    rect(ctx, px + 1, py + 6, 3, 2, "#193b58");
    rect(ctx, px - 4, py - 1, 8, 7, "#2f6a9a");
    rect(ctx, px - 3, py - 3, 6, 3, "#3f84bd");
    // Hood.
    rect(ctx, px - 4, py - 8, 8, 5, "#3a78b0");
    rect(ctx, px - 5, py - 7, 2, 5, "#306694");
    rect(ctx, px + 3, py - 7, 2, 5, "#306694");
    rect(ctx, px - 2, py - 9, 4, 2, "#4f95d0");
    // Face.
    rect(ctx, px - 3, py - 5, 6, 4, "#f0d1a8");
    rect(ctx, px - 2, py - 4, 1, 1, "#172030");
    rect(ctx, px + 1, py - 4, 1, 1, "#172030");
    // Golden scarf.
    rect(ctx, px - 3, py - 1, 6, 1, "#ffcf6a");
    // Lantern held out.
    const side = player.facingX < 0 ? -1 : 1;
    const lx = px + side * 7;
    const ly = py - 1;
    const lightOut = !!hitBeat;
    rect(ctx, lx - side * 2, ly - 5, 1, 4, "#8a7355");
    rect(ctx, lx - 2, ly - 3, 5, 1, "#8a6a3a");
    rect(ctx, lx - 2, ly - 2, 5, 6, "#3a2c20");
    rect(ctx, lx - 1, ly - 1, 3, 4, douse > 0 ? "#6a5aa8" : lightOut ? "#2c2638" : "#ffd66b");
    rect(ctx, lx - 1, ly - 1, 3, 1, douse > 0 ? "#b8a8ff" : lightOut ? "#4a4058" : "#fff3c0");
    if (lightOut) {
      // The lantern is cracked and dark; keep Wisp's silhouette readable while
      // shards of light scatter outward.
      fillCircle(ctx, px, py, 11, "rgba(8,10,20,0.22)");
      rect(ctx, lx - 2, ly + 1, 1, 1, "#ffd66b");
      rect(ctx, lx + 2, ly + 2, 1, 1, "#ffb24f");
    } else if (douse > 0) {
      fillCircle(ctx, px, py, 12, "rgba(120,100,220,0.14)");
      strokeCircle(ctx, px, py, 11 + Math.sin(elapsed * 6), "rgba(180,160,255,0.65)", 1);
      fillCircle(ctx, lx, ly + 1, 4, "rgba(160,140,255,0.14)");
    } else {
      fillCircle(ctx, lx, ly + 1, 8 + Math.sin(elapsed * 6), "rgba(255,214,110,0.16)");
    }
    if (douseFx > 0) {
      const k = 1 - douseFx / DOUSE_FX_TIME;
      strokeCircle(ctx, px, py, 10 + k * 18, rgba("#b8a8ff", 0.7 * (1 - k)), 2);
    }
    if (shield) {
      fillCircle(ctx, px, py, 11, "rgba(120,220,255,0.08)");
      strokeCircle(ctx, px, py, 12 + Math.sin(elapsed * 6), "rgba(143,232,255,0.75)", 2);
    }
    if (respawnFlash > 0) {
      const rr = 8 + (1 - respawnFlash / 0.3) * 16;
      strokeCircle(ctx, px, py, rr, `rgba(160,230,255,${respawnFlash / 0.3})`, 2);
    }
  };

  const drawHud = (ctx, pal) => {
    const level = currentLevel();
    rect(ctx, 0, 0, W, 16, pal.hudBg);
    rect(ctx, 0, 15, W, 1, pal.hudLine);
    drawText(ctx, `SCORE ${score}`, 6, 4, { color: pal.hudText, size: 8, align: "left" });
    const centerLabel = `${tierLabelForCycle(cycle)} · CYCLE ${cycle} · W${level.world}-${level.stage} ${level.short} ${litCount}/${beacons.length}`;
    drawText(ctx, centerLabel, W / 2, 4, {
      color: pal.accent,
      size: 8,
      align: "center",
    });
    drawText(ctx, `TIME ${Math.floor(elapsed)}`, W - 6, 4, { color: pal.hudDim, size: 8, align: "right" });

    if (boss && !boss.defeated) {
      const bw = 116;
      const bx0 = Math.round((W - bw) / 2);
      const by0 = 18;
      rect(ctx, bx0 - 2, by0 - 1, bw + 4, 11, "rgba(8,10,20,0.82)");
      rect(ctx, bx0, by0, bw, 3, "#2a172a");
      const fill = Math.max(0, Math.min(bw, Math.round((bw * boss.hp) / boss.maxHp)));
      const barCol = boss.eclipsing ? "#ff7fbe" : boss.enraged ? "#ff6b8a" : "#c98cff";
      if (fill > 0) rect(ctx, bx0, by0, fill, 3, barCol);
      if (boss.phaseCount > 1) {
        for (let p = 1; p < boss.phaseCount; p++) {
          rect(ctx, bx0 + Math.round((bw * p) / boss.phaseCount), by0, 1, 3, "rgba(8,10,20,0.85)");
        }
      }
      const bossLabel =
        boss.eclipse && (boss.phase || 1) >= (boss.eclipseFromPhase || 1) && boss.eclipsing
          ? `${boss.name} · ECLIPSE`
          : boss.phaseCount > 1
            ? `${boss.name} · PHASE ${boss.phase}/${boss.phaseCount}`
            : boss.name;
      drawText(ctx, bossLabel, W / 2, by0 + 4, {
        size: 6,
        align: "center",
        color: boss.enraged || boss.eclipsing ? "#ffb8c8" : "#e0c8ff",
      });
    } else if (rival) {
      const status = rival.stun > 0 ? "STUNNED" : rival.snuffTimer > 0 ? "SNUFFING" : "HUNTING";
      rect(ctx, 6, 18, 94, 10, "rgba(8,10,20,0.78)");
      rect(ctx, 6, 18, 94, 1, "#7a4a5a");
      drawText(ctx, `${rival.short.toUpperCase()} · ${status}`, 10, 20, {
        size: 6,
        align: "left",
        color: rival.stun > 0 ? "#9ff2ff" : "#ffcf9a",
      });
    }

    // Bottom strip.
    rect(ctx, 0, 224, W, 16, pal.hudBg);
    rect(ctx, 0, 224, W, 1, pal.hudLine);
    drawText(ctx, "FLARE", 3, 228, { color: pal.hudDim, size: 7, align: "left" });
    const ready = flareCd <= 0;
    rect(ctx, 24, 228, 35, 8, pal.hudLine);
    rect(ctx, 25, 229, 33, 6, pal.wallShadow);
    const ratio = ready ? 1 : 1 - flareCd / Math.max(0.01, flareCdMax);
    const fillW = Math.round(33 * Math.max(0, Math.min(1, ratio)));
    if (fillW > 0) {
      const pulse = ready && Math.floor(elapsed * 5) % 2 === 0;
      rect(ctx, 25, 229, fillW, 6, ready ? (pulse ? pal.accentSoft : pal.accent) : pal.wallEdge);
      rect(ctx, 25, 229, fillW, 2, ready ? rgba("#ffffff", 0.4) : pal.wallEdge);
    }

    const douseLabel = douse > 0 ? "HIDDEN" : "DOUSE";
    const douseLabelCol = douse > 0 ? "#d8ccff" : douseCd <= 0 ? pal.accent2 : pal.hudDim;
    drawText(ctx, douseLabel, 62, 228, { color: douseLabelCol, size: 7, align: "left" });
    rect(ctx, 88, 228, 31, 8, pal.hudLine);
    rect(ctx, 89, 229, 29, 6, pal.wallShadow);
    let douseRatio = 0;
    let douseFillCol = pal.wallEdge;
    if (douse > 0) {
      douseRatio = douse / douseTimeNow();
      douseFillCol = "#c4a8ff";
    } else if (douseCd > 0) {
      douseRatio = 1 - douseCd / douseCooldownNow();
      douseFillCol = "#6a62b8";
    } else {
      douseRatio = 1;
      douseFillCol = Math.floor(elapsed * 5) % 2 === 0 ? "#e4dcff" : "#b8a8ff";
    }
    const douseFillW = Math.round(29 * Math.max(0, Math.min(1, douseRatio)));
    if (douseFillW > 0) {
      rect(ctx, 89, 229, douseFillW, 6, douseFillCol);
      rect(ctx, 89, 229, douseFillW, 2, rgba("#ffffff", 0.35));
    }

    const stepLabel = cinderDash > 0 ? "STEP!" : "STEP";
    const stepLabelCol = cinderDash > 0 ? "#ffe0a0" : cinderCd <= 0 ? "#ffb066" : pal.hudDim;
    drawText(ctx, stepLabel, 122, 228, { color: stepLabelCol, size: 7, align: "left" });
    rect(ctx, 144, 228, 26, 8, pal.hudLine);
    rect(ctx, 145, 229, 24, 6, pal.wallShadow);
    let stepRatio = 1;
    let stepFillCol = "#ffb066";
    if (cinderDash > 0) {
      stepRatio = 1;
      stepFillCol = "#fff0b0";
    } else if (cinderCd > 0) {
      stepRatio = 1 - cinderCd / Math.max(0.01, cinderCooldownNow());
      stepFillCol = "#a8642e";
    } else {
      stepFillCol = Math.floor(elapsed * 5) % 2 === 0 ? "#ffe0a0" : "#ffb066";
    }
    const stepFillW = Math.round(24 * Math.max(0, Math.min(1, stepRatio)));
    if (stepFillW > 0) {
      rect(ctx, 145, 229, stepFillW, 6, stepFillCol);
      rect(ctx, 145, 229, stepFillW, 2, rgba("#ffffff", 0.35));
    }

    // Buff icons / bars.
    let buffX = 174;
    if (shield) {
      rect(ctx, buffX + 1, 228, 6, 2, "#8fe8ff");
      rect(ctx, buffX, 230, 8, 3, "#5cc8e8");
      rect(ctx, buffX + 2, 233, 4, 2, "#3a8fb8");
      buffX += 12;
    }
    if (aura > 0) {
      rect(ctx, buffX + 3, 227, 2, 8, "#ffd67a");
      rect(ctx, buffX, 230, 8, 2, "#ffd67a");
      rect(ctx, buffX + 3, 229, 2, 2, "#fff7cc");
      rect(ctx, buffX + 10, 230, 12, 4, pal.hudLine);
      rect(ctx, buffX + 10, 230, Math.max(1, Math.round(12 * (aura / auraTimeNow()))), 4, "#ffd67a");
      buffX += 25;
    }
    if (slow > 0) {
      rect(ctx, buffX + 1, 228, 6, 2, "#d8d0ff");
      rect(ctx, buffX, 230, 8, 3, "#b8a8e8");
      rect(ctx, buffX + 3, 233, 2, 2, "#ffe27a");
      rect(ctx, buffX + 10, 230, 12, 4, pal.hudLine);
      rect(ctx, buffX + 10, 230, Math.max(1, Math.round(12 * (slow / slowTimeNow()))), 4, "#b8a8ff");
      buffX += 25;
    }
    if (multTimer > 0) {
      drawText(ctx, "x2", buffX, 227, { color: "#ffe27a", size: 8, align: "left" });
      rect(ctx, buffX + 11, 230, 12, 4, pal.hudLine);
      rect(ctx, buffX + 11, 230, Math.max(1, Math.round(12 * (multTimer / multTimeNow()))), 4, "#ffe27a");
      buffX += 25;
    }

    // Hearts (right aligned).
    const slots = Math.max(START_LIVES, Math.min(MAX_LIVES, lives));
    const startX = 314 - slots * 9;
    for (let i = 0; i < slots; i++) {
      drawHeart(ctx, startX + i * 9, 228, i < lives);
    }
  };

  const drawBanner = (ctx, pal) => {
    if (!banner) return;
    const isVictory = banner.kind === "victory";
    const isClear = banner.kind === "clear" || isVictory;
    const age = banner.age || 0;
    const fadeIn = banner.kind === "intro" ? 0.35 : 0.55;
    const alpha = Math.max(0, Math.min(1, Math.min(banner.timer / 0.3, age / 0.2 + fadeIn)));
    const maxChars = isVictory ? 47 : 48;
    const lines = Array.isArray(banner.lines)
      ? banner.lines.slice(0, 6)
      : wrapText(banner.line, maxChars).slice(0, isVictory ? 6 : 5);
    const stats = Array.isArray(banner.stats) ? banner.stats.slice(0, 3) : [];
    const cycleLine = banner.cycleLine || "";
    const px = 24;
    const pw = W - 48;
    const bodyStep = isVictory ? 9 : 10;
    const bodyStart = 40;
    let cursor = bodyStart + lines.length * bodyStep;
    const statsStart = stats.length ? cursor + 2 : cursor;
    if (stats.length) cursor = statsStart + stats.length * 9;
    const cycleStart = cycleLine ? cursor + 3 : cursor;
    if (cycleLine) cursor = cycleStart + 11;
    const footerY = cursor + 2;
    const ph = footerY + 12;
    const py = Math.max(20, Math.min(H - ph - 22, Math.round((H - ph) / 2) - 2));
    rect(ctx, px, py, pw, ph, `rgba(6,10,22,${0.84 * alpha + 0.1})`);
    rect(ctx, px, py, pw, 2, rgba(pal.accent, alpha));
    rect(ctx, px, py + ph - 2, pw, 2, rgba(pal.accent, alpha));
    rect(ctx, px, py, 2, ph, rgba(pal.accent, alpha));
    rect(ctx, px + pw - 2, py, 2, ph, rgba(pal.accent, alpha));
    drawText(ctx, banner.title, W / 2, py + 8, {
      size: isVictory ? 13 : 14,
      align: "center",
      color: rgba(isClear ? pal.accentSoft : pal.hudText, alpha),
    });
    drawText(ctx, banner.subtitle, W / 2, py + 25, {
      size: 8,
      align: "center",
      color: rgba(pal.accent, alpha),
    });
    for (let i = 0; i < lines.length; i++) {
      drawText(ctx, lines[i], W / 2, py + bodyStart + i * bodyStep, {
        size: isVictory ? 7 : 8,
        align: "center",
        color: rgba(pal.hudText, alpha * 0.92),
      });
    }
    if (stats.length) {
      rect(ctx, px + 14, py + statsStart - 2, pw - 28, 1, rgba(pal.hudLine, alpha * 0.8));
      for (let i = 0; i < stats.length; i++) {
        drawText(ctx, stats[i], W / 2, py + statsStart + i * 9, {
          size: 7,
          align: "center",
          color: rgba(pal.hudDim, alpha),
        });
      }
    }
    if (cycleLine) {
      rect(ctx, px + 10, py + cycleStart - 1, pw - 20, 11, rgba(pal.accent, 0.16 * alpha));
      drawText(ctx, cycleLine, W / 2, py + cycleStart + 1, {
        size: 8,
        align: "center",
        color: rgba(pal.accentSoft, alpha),
      });
    }
    const footer =
      banner.footer || (isClear ? "PRESS ON, LAMPLIGHTER" : "A FLARE · B DOUSE");
    drawText(ctx, footer, W / 2, py + footerY, {
      size: 7,
      align: "center",
      color: rgba(pal.hudDim, alpha),
    });
  };

  const drawSparks = (ctx) => {
    for (const p of sparks) {
      const k = Math.max(0, Math.min(1, p.life / p.max));
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      if (p.kind === "shard") {
        const bx = Math.round(p.x - p.vx * 0.022);
        const by = Math.round(p.y - p.vy * 0.022);
        rect(ctx, bx, by, Math.max(1, p.size - 1), Math.max(1, p.size - 1), rgba(p.color, 0.55 * k));
        rect(ctx, px, py, p.size, p.size, rgba(p.color, 0.35 + 0.65 * k));
        rect(ctx, px, py, Math.max(1, p.size - 1), Math.max(1, p.size - 1), rgba("#ffffff", 0.55 * k));
      } else {
        rect(ctx, px, py, p.size, p.size, rgba(p.color, 0.25 + 0.75 * k));
        if (k > 0.45) {
          rect(ctx, px - 1, py, p.size + 2, 1, rgba(p.color, 0.25 * k));
          rect(ctx, px, py - 1, 1, p.size + 2, rgba(p.color, 0.25 * k));
        }
      }
    }
  };

  const drawHitCard = (ctx, pal) => {
    if (!hitBeat) return;
    const defeat = hitBeat.kind === "defeat";
    const age = hitBeat.age || 0;
    const alpha = Math.max(
      0,
      Math.min(1, (age / 0.1 + 0.3) * Math.min(1, (hitBeat.timer + 0.12) / 0.18))
    );
    const level = currentLevel();
    const stage = hitBeat.stage || level.stageName || level.name.toUpperCase();
    const sourceLines = defeat
      ? [
          `The ${hitBeat.cause || "shadow"} snuffs Wisp's last lantern in ${stage}.`,
          "The Hollow Library falls dark... for now.",
        ]
      : ["Wisp's lantern scatters into shards of light."];
    const wrapped = [];
    for (const ln of sourceLines) {
      for (const w of wrapText(ln, defeat ? 44 : 48)) wrapped.push(w);
    }
    const bodyStart = defeat ? 42 : 40;
    const cursor = bodyStart + wrapped.length * 10;
    const footerY = cursor + 2;
    const ph = footerY + 12;
    const py = Math.max(20, Math.round((H - ph) / 2) - 4);
    const px = 18;
    const pw = W - 36;
    rect(ctx, px, py, pw, ph, `rgba(7,8,16,${0.88 * alpha})`);
    rect(ctx, px, py, pw, 2, rgba("#ff9b8a", alpha));
    rect(ctx, px, py + ph - 2, pw, 2, rgba("#ff9b8a", alpha));
    rect(ctx, px, py, 2, ph, rgba("#ff9b8a", alpha));
    rect(ctx, px + pw - 2, py, 2, ph, rgba("#ff9b8a", alpha));
    const title = defeat
      ? "LAST LIGHT SHATTERED"
      : `LANTERN SHATTERED — ${hitBeat.livesAfter} ${hitBeat.livesAfter === 1 ? "life" : "lives"} left`;
    drawText(ctx, title, W / 2, py + 8, {
      size: defeat ? 13 : 10,
      align: "center",
      color: rgba("#ffd0a8", alpha),
    });
    drawText(ctx, "SHADOW STRIKE — light lost", W / 2, py + 26, {
      size: 8,
      align: "center",
      color: rgba("#ff9b8a", alpha),
    });
    for (let i = 0; i < wrapped.length; i++) {
      drawText(ctx, wrapped[i], W / 2, py + bodyStart + i * 10, {
        size: 8,
        align: "center",
        color: rgba(pal.hudText, alpha * 0.92),
      });
    }
    const footer = defeat
      ? "The lamp must be relit from the wing entrance..."
      : "Wisp will rekindle at the wing entrance...";
    drawText(ctx, footer, W / 2, py + footerY, {
      size: 7,
      align: "center",
      color: rgba(pal.hudDim, alpha),
    });
  };

  const drawArtBand = (ctx, t) => {
    rect(ctx, 0, 82, W, 48, "#0b1326");
    rect(ctx, 0, 126, W, 4, "#16203c");
    rect(ctx, 0, 130, W, 1, "#24355a");

    // Central shelf stack.
    rect(ctx, 102, 86, 132, 40, "#0e1830");
    rect(ctx, 98, 82, 140, 4, "#24355a");
    rect(ctx, 98, 124, 140, 4, "#1b2948");
    rect(ctx, 131, 86, 2, 40, "#1c2c4e");
    rect(ctx, 165, 86, 2, 40, "#1c2c4e");
    rect(ctx, 199, 86, 2, 40, "#1c2c4e");
    const bookCols = ["#3b4d7a", "#5a3b6a", "#7a5a3b", "#2f5a5a", "#4b3b7a"];
    for (let seg = 0; seg < 3; seg++) {
      const sx = 105 + seg * 34;
      for (let k = 0; k < 5; k++) {
        const bw = 3 + ((k * 3 + seg) % 2);
        const bh = 8 + ((k * 5 + seg * 3) % 7);
        const col = bookCols[(k + seg * 2) % bookCols.length];
        rect(ctx, sx + k * 5, 122 - bh, bw, bh, col);
        rect(ctx, sx + k * 5, 122 - bh, bw, 1, "rgba(255,255,255,0.14)");
      }
    }

    // Four beacon flames on the shelf (one for each world).
    for (let i = 0; i < 4; i++) {
      const bx = 116 + i * 32;
      const by = 100 + Math.round(Math.sin(t * 2.4 + i * 1.7) * 1);
      const glow = 11 + Math.sin(t * 5 + i) * 2;
      fillCircle(ctx, bx, by, glow, "rgba(255,210,110,0.16)");
      rect(ctx, bx - 4, by + 4, 8, 2, "#2a3554");
      rect(ctx, bx - 3, by - 4, 6, 8, "#3a2c20");
      rect(ctx, bx - 2, by - 3, 4, 6, "#ffd267");
      rect(ctx, bx - 2, by - 3, 4, 2, i === 1 ? "#d8b0ff" : i === 2 ? "#ff9a5a" : "#fff3b0");
      rect(ctx, bx - 1, by - 1, 2, 3, "#fff3b0");
      rect(ctx, bx - 1, by - 6, 2, 2, "#ffb24f");
    }

    // Wisp and lantern beam.
    drawTitleWisp(ctx, 38, 72, t);
    const lx = 38 + 38;
    const ly = 72 + 36 + Math.round(Math.sin(t * 2.4));
    for (let i = 0; i < 5; i++) {
      rect(ctx, lx + 6 + i * 10, ly - i * 3, 16, 2, `rgba(255,220,140,${0.11 - i * 0.017})`);
      rect(ctx, lx + 9 + i * 11, ly + i * 2, 14, 1, `rgba(255,220,140,${0.09 - i * 0.014})`);
    }

    // Shadow Warden silhouette lurking at the right stacks.
    const sway = Math.round(Math.sin(t * 1.5) * 1);
    rect(ctx, 250 + sway, 92, 30, 34, "#0b0714");
    rect(ctx, 244 + sway, 100, 10, 20, "#0b0714");
    rect(ctx, 276 + sway, 100, 10, 20, "#0b0714");
    rect(ctx, 256 + sway, 84, 18, 10, "#140b22");
    rect(ctx, 252 + sway, 78, 4, 8, "#1d1030");
    rect(ctx, 262 + sway, 74, 5, 10, "#1d1030");
    rect(ctx, 273 + sway, 78, 4, 8, "#1d1030");
    rect(ctx, 258 + sway, 92, 4, 2, t % 2 < 1.4 ? "#ff7b9c" : "#a84a70");
    rect(ctx, 268 + sway, 92, 4, 2, t % 2 < 1.4 ? "#ff7b9c" : "#a84a70");
    fillCircle(ctx, 265 + sway, 104, 20, "rgba(130,60,190,0.10)");

    // Floor vignette under the art.
    rect(ctx, 0, 128, W, 2, "rgba(0,0,0,0.35)");
  };

  const drawTitleWisp = (ctx, x, y, t) => {
    const bob = Math.round(Math.sin(t * 2.4) * 1);
    const oy = y + bob;
    fillCircle(ctx, x + 38, oy + 36, 18 + Math.sin(t * 6) * 2, "rgba(255,210,110,0.10)");
    rect(ctx, x + 6, oy + 50, 28, 4, "rgba(0,0,0,0.35)");
    // Cloak.
    rect(ctx, x + 12, oy + 24, 16, 22, "#2c5a8a");
    rect(ctx, x + 9, oy + 34, 22, 12, "#234873");
    rect(ctx, x + 9, oy + 44, 6, 6, "#1a3558");
    rect(ctx, x + 25, oy + 44, 6, 6, "#1a3558");
    rect(ctx, x + 18, oy + 30, 4, 16, "#3a78b0");
    // Hood.
    rect(ctx, x + 12, oy + 10, 16, 16, "#3a6ea8");
    rect(ctx, x + 9, oy + 16, 5, 12, "#315e93");
    rect(ctx, x + 26, oy + 16, 5, 12, "#315e93");
    rect(ctx, x + 15, oy + 6, 10, 6, "#4f88c6");
    // Face.
    rect(ctx, x + 15, oy + 18, 10, 9, "#f0d1a8");
    rect(ctx, x + 17, oy + 21, 2, 2, "#1a2233");
    rect(ctx, x + 21, oy + 21, 2, 2, "#1a2233");
    rect(ctx, x + 19, oy + 25, 2, 1, "#b57e5c");
    // Scarf.
    rect(ctx, x + 14, oy + 27, 12, 2, "#ffcf6a");
    // Arm + lantern.
    rect(ctx, x + 28, oy + 30, 10, 4, "#2c5a8a");
    rect(ctx, x + 37, oy + 16, 2, 16, "#7a664f");
    rect(ctx, x + 34, oy + 28, 8, 2, "#8a6a3a");
    rect(ctx, x + 34, oy + 30, 8, 12, "#3a2c20");
    rect(ctx, x + 35, oy + 32, 6, 8, "#ffd66b");
    rect(ctx, x + 36, oy + 33, 4, 5, "#fff3b0");
    fillCircle(ctx, x + 38, oy + 36, 11, "rgba(255,220,130,0.18)");
  };

  const drawLogoWord = (ctx, word, cx, y, scale, colorTop, colorBottom, shadow) => {
    const gap = Math.max(2, Math.round(scale * 0.75));
    const adv = 5 * scale + gap;
    const totalW = word.length * adv - gap;
    let x = Math.round(cx - totalW / 2);
    for (const ch of word) {
      const glyph = GLYPHS[ch];
      if (glyph) {
        for (let r = 0; r < 7; r++) {
          for (let c = 0; c < 5; c++) {
            if (glyph[r][c] !== "#") continue;
            if (shadow) rect(ctx, x + c * scale + 2, y + r * scale + 2, scale, scale, shadow);
            rect(ctx, x + c * scale, y + r * scale, scale, scale, r < 2 ? colorTop : colorBottom);
          }
        }
      }
      x += adv;
    }
  };

  const renderTitle = (ctx) => {
    const t = titleTime;
    const titleCycle = shownCycle();
    const titleTuning = cycleTuning(titleCycle);
    rect(ctx, 0, 0, W, H, "#070b16");
    rect(ctx, 0, 0, W, 84, "#0a1022");
    rect(ctx, 0, 72, W, 62, "#0c162e");
    rect(ctx, 0, 132, W, 108, "#070c19");
    rect(ctx, 0, 0, 16, H, "#080d1c");
    rect(ctx, W - 16, 0, 16, H, "#080d1c");

    for (const m of titleMotes) {
      const x = (((m.x + t * m.vx) % W) + W) % W;
      const y = m.y + Math.sin(t * m.tw + m.ph) * m.amp;
      if (y < 80) rect(ctx, x, y, m.size, m.size, m.col);
      else if (y < 132) rect(ctx, x, y, 1, 1, "rgba(255,225,150,0.22)");
    }

    drawArtBand(ctx, t);

    drawLogoWord(ctx, "LANTERN", W / 2, 13, 4, "#fff2b8", "#ffb24f", "#5c3414");
    drawLogoWord(ctx, "LABYRINTH", W / 2, 46, 3, "#d8f8ff", "#6bd0e8", "#12344a");

    drawText(ctx, "A LAMPLIGHTER WISP TALE", W / 2, 5, {
      size: 7,
      align: "center",
      color: "#8fa8cc",
    });
    if (titleCycle > 1) {
      drawText(ctx, `CYCLE ${titleCycle}`, 8, 5, {
        size: 7,
        align: "left",
        color: "#ffd67a",
      });
    }
    drawText(ctx, "Light every beacon. Outshine the dark.", W / 2, 71, {
      size: 8,
      align: "center",
      color: "#ffd67a",
    });

    const titleTier = normalizeTierKey(titleTierKey) || "easy";
    const tierStart = tierStartCycle(titleTier);
    const highestAscend = progress.highestAscend;
    const cpTier = checkpointTierKey();
    const contFeasible = !!(titleCheckpoint && cpTier === titleTier);
    const pulse = Math.floor(t * 2.4) % 2 === 0;

    drawText(ctx, "Wisp must relight twelve stages across the Hollow Library,", W / 2, 132, {
      size: 7,
      align: "center",
      color: "#d7e2ff",
    });
    drawText(ctx, "the Gloam Undercroft, the Cinder Scriptorium, and the Unwritten Archive.", W / 2, 142, {
      size: 7,
      align: "center",
      color: "#d7e2ff",
    });

    // Tier selector: EASY / MEDIUM / PRO+ / ASCEND with locks, stars, best Ascend.
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const bx = 16 + i * 72;
      const by = 152;
      const bw = 70;
      const bh = 17;
      const selected = key === titleTier;
      const unlocked = isTierUnlocked(key, progress) || (titleCheckpoint && key === cpTier);
      const clearedStandard = key !== "ascend" && progress.cleared.includes(key);
      const bg = selected ? "#262247" : "#0f1930";
      const edge = selected ? "#ffe9a6" : unlocked ? "#3c5a88" : "#3a2c44";
      rect(ctx, bx, by, bw, bh, bg);
      rect(ctx, bx, by, bw, 1, edge);
      rect(ctx, bx, by + bh - 1, bw, 1, selected ? "#ffe9a6" : unlocked ? "#243b5c" : "#2a2034");
      drawText(ctx, tier.name, bx + bw / 2, by + 2, {
        size: 7,
        align: "center",
        color: selected ? "#fff3c4" : unlocked ? "#d7e2ff" : "#6d7a9a",
      });
      let status = "OPEN";
      let statusCol = "#9fd8ff";
      if (!unlocked) {
        status = "LOCKED";
        statusCol = "#a07f9a";
      } else if (key === "ascend") {
        status = highestAscend > 0 ? `★ ASC ${highestAscend}` : `START ${tierStart}`;
        statusCol = highestAscend > 0 ? "#ffd67a" : "#c4a8ff";
      } else if (clearedStandard) {
        status = "★ CLEARED";
        statusCol = "#ffd67a";
      }
      drawText(ctx, status, bx + bw / 2, by + 9, {
        size: 6,
        align: "center",
        color: statusCol,
      });
    }

    drawText(
      ctx,
      `CYCLE ${titleCycle} · ${tierLabelForCycle(titleCycle)} · HIGHEST ASCEND ${highestAscend}`,
      W / 2,
      172,
      {
        size: 7,
        align: "center",
        color: titleCycle > 1 ? "#ffb8d8" : "#ffd67a",
      }
    );

    rect(ctx, 16, 182, 288, 12, "#101a30");
    rect(ctx, 16, 182, 288, 1, "#2e4a72");
    rect(ctx, 16, 193, 288, 1, "#2e4a72");
    drawText(ctx, "D-PAD MOVE  A FLARE  B DOUSE  X CINDER STEP", W / 2, 184, {
      size: 8,
      align: "center",
      color: "#9ff2ff",
    });

    if (titleCheckpoint) {
      const cp = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, titleCheckpoint.level - 1))];
      const contSel = contFeasible && titleChoice === "continue";
      rect(ctx, 16, 198, 140, 14, contSel ? "#2e244e" : "#101a30");
      rect(ctx, 16, 198, 140, 1, contSel ? "#c4a8ff" : contFeasible ? "#2e4a72" : "#3a2c44");
      rect(ctx, 16, 211, 140, 1, contSel ? "#c4a8ff" : contFeasible ? "#2e4a72" : "#3a2c44");
      rect(ctx, 164, 198, 140, 14, !contSel ? "#2e244e" : "#101a30");
      rect(ctx, 164, 198, 140, 1, !contSel ? "#c4a8ff" : "#2e4a72");
      rect(ctx, 164, 211, 140, 1, !contSel ? "#c4a8ff" : "#2e4a72");
      const contLabel = contFeasible
        ? `CONTINUE ${cp.world}-${cp.stage}${titleCheckpoint.cycle > 1 ? ` CYCLE ${titleCheckpoint.cycle}` : ""}`
        : "CONTINUE LOCKED";
      drawText(ctx, contLabel, 86, 202, {
        size: 8,
        align: "center",
        color: contSel ? "#e4dcff" : contFeasible ? "#7f8fb8" : "#6d6a88",
      });
      drawText(ctx, "NEW RUN", 234, 202, {
        size: 8,
        align: "center",
        color: !contSel ? "#e4dcff" : "#7f8fb8",
      });
      drawText(ctx, "A / START CONFIRM · LEFT/RIGHT TIER · UP/X MODE", W / 2, 215, {
        size: 7,
        align: "center",
        color: pulse ? "#ffe9a6" : "#c4a8ff",
      });
      drawText(ctx, "HOLLOW LIBRARY ARCHIVE", W / 2, 229, {
        size: 7,
        align: "center",
        color: "#6d82a8",
      });
    } else {
      drawText(ctx, "PRESS A / START", W / 2 + 1, 199, {
        size: 13,
        align: "center",
        color: "#3a2a12",
      });
      drawText(ctx, "PRESS A / START", W / 2, 198, {
        size: 13,
        align: "center",
        color: pulse ? "#ffe9a6" : "#ffcf5c",
      });
      drawText(ctx, "LEFT / RIGHT SELECT TIER", W / 2, 216, {
        size: 7,
        align: "center",
        color: "#c4a8ff",
      });
      drawText(ctx, "HOLLOW LIBRARY ARCHIVE", W / 2, 229, {
        size: 7,
        align: "center",
        color: "#6d82a8",
      });
    }
  };

  const renderEnding = (ctx) => {
    const t = elapsed;
    rect(ctx, 0, 0, W, H, "#100e1c");
    rect(ctx, 0, 0, W, 80, "#1c1838");
    rect(ctx, 0, 80, W, 80, "#2a2450");
    rect(ctx, 0, 160, W, 80, "#3a2e5c");
    fillCircle(ctx, W / 2, 116, 128, "rgba(255,232,160,0.12)");
    // Four wing lanterns flanking Wisp, one for each relit world.
    const wingCols = ["#ffd267", "#c4a8ff", "#ff9a5a", "#fff3c0"];
    const wingXs = [34, 82, 238, 286];
    for (let i = 0; i < 4; i++) {
      const bx = wingXs[i];
      const by = 96 + Math.round(Math.sin(t * 3 + i * 1.3) * 1);
      const glowCol = i === 1 ? "rgba(196,168,255,0.18)" : i === 2 ? "rgba(255,154,90,0.18)" : "rgba(255,224,140,0.18)";
      fillCircle(ctx, bx, by, 11, glowCol);
      rect(ctx, bx - 3, by - 4, 6, 8, "#322a4a");
      rect(ctx, bx - 2, by - 3, 4, 6, wingCols[i]);
      rect(ctx, bx - 1, by - 1, 2, 3, "#fffbe8");
      rect(ctx, bx - 4, by + 4, 8, 2, "#241e3a");
      rect(ctx, bx - 1, by - 8, 2, 3, "rgba(255,246,210,0.7)");
    }
    drawTitleWisp(ctx, 122, 88, t);
    drawText(ctx, "DAWN UNWRITTEN", W / 2, 10, {
      size: 13,
      align: "center",
      color: "#fff3c4",
    });
    drawText(ctx, "CAMPAIGN COMPLETE · ALL FOUR WORLDS RELIT", W / 2, 25, {
      size: 7,
      align: "center",
      color: "#c8b8ff",
    });
    drawText(ctx, "The Unwritten is written back into the world!", W / 2, 38, {
      size: 7,
      align: "center",
      color: "#fff6e8",
    });
    drawText(ctx, "Every erased story returns to the shelves. Vesper Errata", W / 2, 48, {
      size: 7,
      align: "center",
      color: "#fff6e8",
    });
    drawText(ctx, "and Morrow Quill close the blank book as Wisp sets the", W / 2, 58, {
      size: 7,
      align: "center",
      color: "#fff6e8",
    });
    drawText(ctx, "Last Lantern where the empty pages used to be.", W / 2, 68, {
      size: 7,
      align: "center",
      color: "#fff6e8",
    });
    drawText(ctx, "LAST LANTERN · +1 LIFE · SHIELD · +4000", W / 2, 80, {
      size: 7,
      align: "center",
      color: "#ffd67a",
    });
    drawText(ctx, `FINAL SCORE ${score}`, W / 2, 158, {
      size: 11,
      align: "center",
      color: "#ffe090",
    });
    drawText(
      ctx,
      `TIME ${Math.floor(elapsed)}s · LIVES ${lives} · CYCLE ${cycle}`,
      W / 2,
      174,
      {
        size: 8,
        align: "center",
        color: "#e8e0ff",
      }
    );
    drawText(ctx, "Lamplighter Wisp · Keeper of the Last Flame", W / 2, 189, {
      size: 7,
      align: "center",
      color: "#9fd8ff",
    });
    drawText(
      ctx,
      `Campaign complete · World 4 cleared${cycle > 1 ? ` · CYCLE ${cycle}` : ""}`,
      W / 2,
      203,
      {
        size: 7,
        align: "center",
        color: "#d8c8ff",
      }
    );
    drawText(ctx, `CYCLE ${cycle} COMPLETE · NEXT CYCLE ${nextCycle(cycle)}`, W / 2, 217, {
      size: 8,
      align: "center",
      color: "#ffe090",
    });
    drawText(ctx, "All stories relit · the next cycle awaits", W / 2, 230, {
      size: 7,
      align: "center",
      color: "#a8b8dc",
    });
  };

  const renderOver = (ctx) => {
    const level = currentLevel();
    rect(ctx, 0, 0, W, H, "#08070c");
    rect(ctx, 0, 0, W, 90, "#0d0a14");
    rect(ctx, 0, 150, W, 90, "#0a0710");
    fillCircle(ctx, W / 2, 100, 30, "rgba(120,90,150,0.10)");
    rect(ctx, W / 2 - 6, 96, 12, 16, "#221c2c");
    rect(ctx, W / 2 - 4, 99, 8, 10, "#4a3b55");
    rect(ctx, W / 2 - 2, 101, 4, 5, "#7a6688");
    rect(ctx, W / 2 - 1, 94, 2, 2, "#3a2c44");
    rect(ctx, W / 2 - 4, 86, 2, 4, "rgba(140,130,160,0.35)");
    rect(ctx, W / 2 + 2, 82, 2, 4, "rgba(140,130,160,0.25)");
    drawText(ctx, "THE LIBRARY DARKENS", W / 2, 30, {
      size: 15,
      align: "center",
      color: "#b79ed8",
    });
    drawText(ctx, "Wisp's lantern gutters out... for now.", W / 2, 54, {
      size: 8,
      align: "center",
      color: "#8fa8cc",
    });
    drawText(ctx, `SCORE ${score}  ·  WORLD ${level.world}-${level.stage} ${level.short}${cycle > 1 ? ` · CYCLE ${cycle}` : ""}`, W / 2, 182, {
      size: 10,
      align: "center",
      color: "#d7c2e8",
    });
    drawText(ctx, "Press A / START to relight the lantern", W / 2, 204, {
      size: 8,
      align: "center",
      color: "#9fb4d8",
    });
    drawText(ctx, "Every story deserves another lamp.", W / 2, 220, {
      size: 8,
      align: "center",
      color: "#6d82a8",
    });
  };

  const render = (ctx, alpha) => {
    void alpha;
    if (!ctx) return;
    if (state === "title") {
      renderTitle(ctx);
      return;
    }
    if (state === "won") {
      renderEnding(ctx);
      return;
    }
    if (state === "over") {
      renderOver(ctx);
      return;
    }

    const level = currentLevel();
    const pal = level.palette;
    clear(ctx, pal.bg);
    const shakeK = hitShake > 0 ? hitShake / HIT_SHAKE_TIME : 0;
    const shakeX = shakeK > 0 ? Math.round(Math.sin(elapsed * 82) * 3 * shakeK) : 0;
    const shakeY = shakeK > 0 ? Math.round(Math.cos(elapsed * 67) * 2 * shakeK) : 0;
    const canShake = (shakeX !== 0 || shakeY !== 0) && typeof ctx.translate === "function";
    if (canShake) {
      ctx.save?.();
      ctx.translate(shakeX, shakeY);
    }

    // Floor and walls.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] === "#") continue;
        drawFloorTile(ctx, pal, levelIndex, r, c);
      }
    }

    // Subtle outer frame.
    rect(ctx, OX - 2, OY - 1, COLS * TILE + 4, 1, pal.hudLine);
    rect(ctx, OX + COLS * TILE, OY, 2, ROWS * TILE, pal.wallSide);
    rect(ctx, OX - 2, OY + ROWS * TILE, COLS * TILE + 4, 1, pal.hudLine);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (grid[r][c] !== "#") continue;
        // Skip decorative border draw for gate tiles (gates always open/close themselves).
        if (gateGrid.has(r * COLS + c)) continue;
        drawWallTile(ctx, pal, levelIndex, r, c);
      }
    }

    // Gates.
    for (const g of gates) drawGate(ctx, g, pal, levelIndex);

    // Beacons.
    for (const b of beacons) drawBeacon(ctx, b, pal);

    // Pickups.
    for (const p of pickups) {
      if (!p.collected) drawPickup(ctx, p, p.index);
    }

    // Bursts (pickup / beacon feedback).
    for (const b of bursts) {
      const k = 1 - b.timer / b.max;
      const rad = 4 + k * 18;
      strokeCircle(ctx, b.x, b.y, rad, rgba(b.color, Math.max(0, 0.65 * (1 - k))), 2);
      if (k < 0.5) {
        rect(ctx, b.x - 2, b.y - 2, 4, 4, rgba("#ffffff", 0.5 * (1 - k)));
      }
    }

    // Flare ring.
    if (flareFx > 0) {
      const k = 1 - flareFx / FLARE_FX_TIME;
      const rad = 10 + (flareFxR - 10) * k;
      strokeCircle(ctx, flareFxX, flareFxY, rad, `rgba(255,224,140,${0.7 * (1 - k * 0.6)})`, 3);
      strokeCircle(ctx, flareFxX, flareFxY, rad * 0.72, `rgba(255,255,220,${0.45 * (1 - k)})`, 1);
    }

    // Shadows.
    for (const s of shadows) {
      if (s.stun > 0) {
        drawDazedShadow(ctx, s);
      } else if (s.type === "blinker") {
        drawBlinkerShadow(ctx, s);
      } else if (s.type === "stalker") {
        drawStalkerShadow(ctx, s);
      } else {
        drawPatrolShadow(ctx, s);
      }
    }

    // Boss and rival.
    drawBoss(ctx);
    drawRival(ctx);

    // Player.
    drawPlayer(ctx, pal);

    // Lantern shards / beacon light sparks.
    drawSparks(ctx);

    // Floating feedback text.
    for (const f of floats) {
      drawText(ctx, f.text, Math.round(f.x), Math.round(f.y), {
        size: f.size || 8,
        align: "center",
        color: rgba(f.color, Math.max(0, Math.min(1, f.timer / 0.35 + 0.25))),
      });
    }

    if (canShake) ctx.restore?.();

    // Impact / light-out / clear light treatment over the playfield (HUD stays crisp).
    if (hitDim > 0) {
      rect(ctx, 0, 16, W, H - 32, `rgba(4,6,14,${0.32 * (hitDim / HIT_DIM_TIME)})`);
    }
    if (hitBeat && hitBeat.kind === "defeat") {
      const progress = 1 - hitBeat.timer / hitBeat.max;
      rect(ctx, 0, 16, W, H - 32, `rgba(4,5,12,${0.22 + progress * 0.24})`);
    }
    if (hitFlash > 0) {
      rect(ctx, 0, 16, W, H - 32, `rgba(255,233,176,${0.48 * (hitFlash / HIT_FLASH_TIME)})`);
    }
    if (clearFlash > 0) {
      rect(ctx, 0, 16, W, H - 32, `rgba(255,232,176,${0.3 * (clearFlash / CLEAR_FLASH_TIME)})`);
    }

    drawHud(ctx, pal);
    drawBanner(ctx, pal);
    drawHitCard(ctx, pal);
  };

  const getState = () => {
    let displayLevel = levelIndex + 1;
    if (state === "title") {
      displayLevel = titleCheckpoint && titleChoice === "continue" ? titleCheckpoint.level : 1;
    }
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, displayLevel - 1))] || LEVELS[0];
    let label = "";
    if (state === "title") {
      label =
        titleCheckpoint && titleChoice === "continue"
          ? `CONTINUE ${cfg.world}-${cfg.stage}`
          : `STAGE 1-1/${LEVELS_TOTAL}`;
    } else {
      label = `BEACONS ${litCount}/${beacons.length}`;
      if (rival) {
        const rLabel = rival.stun > 0 ? "STUNNED" : rival.snuffTimer > 0 ? "SNUFFING" : "HUNTING";
        label += ` · ${rival.short.toUpperCase()} ${rLabel}`;
      }
    }
    const outCycle = shownCycle();
    const outTierKey = tierKeyForCycle(outCycle);
    const out = {
      state,
      score,
      level: displayLevel,
      levels: LEVELS_TOTAL,
      cycle: outCycle,
      tier: outTierKey,
      tierKey: outTierKey,
      tierLabel: tierLabelForCycle(outCycle),
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      lives,
      time: Math.round(elapsed),
      label,
      message: message || "",
      levelName: cfg.name,
      beacons: litCount,
      shield: !!shield,
      aura: Number(aura.toFixed(2)),
      slow: Number(slow.toFixed(2)),
      multiplier: activeMult(),
      douse: Number(douse.toFixed(2)),
      douseCd: Number(douseCd.toFixed(2)),
      cinderDash: Number(cinderDash.toFixed(2)),
      cinderCd: Number(cinderCd.toFixed(2)),
      playerX: Math.round(player.x),
      playerY: Math.round(player.y),
    };
    if (state !== "title") {
      out.bossHp = boss && !boss.defeated ? boss.hp : boss ? 0 : undefined;
      if (out.bossHp === undefined) delete out.bossHp;
      if (boss && !boss.defeated) {
        out.bossMode = boss.mode;
        out.bossName = boss.name;
        out.bossPhase = boss.phase;
        out.bossPhases = boss.phaseCount;
        if (boss.eclipse) out.eclipseIn = Number(Math.max(0, boss.eclipseTimer).toFixed(2));
      }
      if (rival) {
        out.rival = rival.short;
        out.rivalStun = Number(rival.stun.toFixed(2));
        out.rivalSnuff = Number(rival.snuffTimer.toFixed(2));
      }
    }
    return out;
  };

  const getCheckpoint = () => {
    if (state === "title") return titleCheckpoint ? { ...titleCheckpoint } : null;
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  };

  const getDebugState = () => ({
    playerX: player.x,
    playerY: player.y,
    levelIndex,
    cycle,
    tuning: {
      enemyHpMul: tuning.enemyHpMul,
      pressureMul: tuning.pressureMul,
      bonusMul: tuning.bonusMul,
      scoreMul: tuning.scoreMul,
    },
    enemySpeedMul: enemySpeedMul(),
    enemyDetectMul: enemyDetectMul(),
    enemyDrainMul: enemyDrainMul(),
    invuln,
    flareCd,
    douse,
    douseCd,
    cinderCd,
    cinderDash,
    cinderGrace,
    cinderFx,
    aura,
    slow,
    multTimer,
    shield,
    beacons: beacons.map((b) => ({ c: b.c, r: b.r, x: b.x, y: b.y, lit: b.lit })),
    clearing,
    clearKind,
    clearAge,
    clearTimer,
    hitBeat: hitBeat ? { ...hitBeat } : null,
    banner: banner ? { kind: banner.kind, title: banner.title, timer: banner.timer, age: banner.age || 0 } : null,
    shadows: shadows.map((s) => ({
      x: s.x,
      y: s.y,
      type: s.type,
      stun: s.stun,
      active: s.type === "blinker" ? s.blinkActive : true,
      tileC: s.tileC,
      tileR: s.tileR,
    })),
    boss: boss
      ? {
          x: boss.x,
          y: boss.y,
          hp: boss.hp,
          mode: boss.mode,
          stun: boss.stun,
          enraged: boss.enraged,
          defeated: boss.defeated,
          eclipseTimer: boss.eclipseTimer,
          eclipsing: boss.eclipsing,
          phase: boss.phase,
          phaseCount: boss.phaseCount,
          style: boss.style,
          speed: boss.speed,
          eclipsePeriod: boss.eclipsePeriod,
          eclipseFromPhase: boss.eclipseFromPhase,
        }
      : null,
    rival: rival
      ? {
          x: rival.x,
          y: rival.y,
          stun: rival.stun,
          snuffTimer: rival.snuffTimer,
          target: rival.target,
          style: rival.style,
          repelLabel: rival.repelLabel,
          speed: rival.speed,
          snuffTime: rival.snuffTime,
        }
      : null,
    gates: gates.map((g) => ({ c: g.c, r: g.r, open: g.open, phase: g.phase })),
  });

  reset(seed, { checkpoint });

  return { reset, startRun, update, render, getState, getCheckpoint, getDebugState };
}
