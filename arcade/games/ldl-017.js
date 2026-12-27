// LDL-017 Fuse Factory
// Original demolition-puzzle cartridge: Sparky the demolition bot breaks open
// the Brassworks factory and descends into the Deepforge, freeing trapped
// workers, shutting down the Furnace Heart, and toppling the Cinder Crown.
//
// Wave 3 full campaign: four worlds x three stages (12 stages total).
//   1-1 Boiler Hall / 1-2 Conveyor Maze / 1-3 Core Furnace
//   2-1 Slag Vault  / 2-2 Rig Yard      / 2-3 Cinder Pit
//   3-1 Ratchet Row / 3-2 Flywheel Gallery / 3-3 Mainspring Vault
//   4-1 Gatehouse Gauntlet / 4-2 Ascender Ring / 4-3 Iron Heart
// Controls profile: D-pad moves, A places a timed charge, B remotely detonates
// all live charges early (safe mastery tutorial in 2-1). Worlds 3-4 deepen the
// verbs with blast relays/gates, arc coils, plasma vents, and a three-phase
// final boss; no extra face buttons are required. Title screen waits for the
// shell to call startRun(); gameplay never reads START/Home.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  TIER_KEYS,
  isTierUnlocked,
  ascendStartCycle,
  normalizeProgress,
  standardTierCycle,
  tierForKey,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 13;
const ROWS = 9;
const TILE = 24;
const GRID_X = 4;
const GRID_Y = 24;

const BASE_MOVE_TIME = 0.135;
const BOOTS_MOVE_TIME = 0.082;
const CHARGE_FUSE = 1.8;
const CHARGE_COOLDOWN = 0.22;
const BLAST_TIME = 0.38;
const BASE_MAX_CHARGES = 2;
const BASE_BLAST_RANGE = 2;
const BELT_INTERVAL = 0.55;
const BOT_STEP_TIME = 0.62;
const BOT_SHOT_SPEED = 94;
const INTRO_TIME = 1.8;
const INTRO_SKIP_DELAY = 0.4;
const RESPAWN_BEAT_TIME = 0.9;
const DEFEAT_BEAT_TIME = 1.8;
const CLEAR_CARD_TIME = 2.6;
const WORLD_CLEAR_CARD_TIME = 3.0;
const CLEAR_SKIP_DELAY = 0.45;
const COMPLETE_BEAT_TIME = 3.5;
const COMPLETE_SKIP_DELAY = 0.85;
const SHAKE_TIME = 0.38;
const IMPACT_FLASH_TIME = 0.32;
const CHECKPOINT_VERSION = 1;
const STAGE_SEED_MIX = 0x9e3779b9;

const DIRS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

const DIR_VEC = {
  ">": [1, 0],
  "<": [-1, 0],
  "^": [0, -1],
  v: [0, 1],
};

const HAZARD_DEFS = {
  s: { period: 3.2, idle: 1.9, warn: 0.65, hit: "SCALDED BY STEAM!" },
  f: { period: 2.8, idle: 1.35, warn: 0.55, hit: "BURNED BY A FURNACE JET!" },
  p: { period: 3.6, idle: 2.1, warn: 0.85, hit: "CRUSHED BY THE PRESS!" },
  e: { period: 2.7, idle: 1.25, warn: 0.6, hit: "ZAPPED BY AN ARC COIL!" },
  z: { period: 3.0, idle: 1.5, warn: 0.65, hit: "SEARED BY A PLASMA VENT!" },
};

const PICKUP_DEFS = {
  radius: { label: "BLAST +1", short: "R", color: "#ff9f43", score: 150, time: 0 },
  fuse: { label: "EXTRA FUSE", short: "F", color: "#ffe066", score: 150, time: 0 },
  shield: { label: "SHIELD", short: "S", color: "#5ad1ff", score: 150, time: 0 },
  boots: { label: "SPEED BOOTS", short: "B", color: "#7dff9a", score: 150, time: 12 },
  x2: { label: "SCORE X2", short: "2", color: "#ff7ad9", score: 200, time: 12 },
  magnet: { label: "COIN MAGNET", short: "M", color: "#b48cff", score: 200, time: 12 },
};
const PICKUP_KEYS = ["radius", "fuse", "shield", "boots", "x2", "magnet"];

const BASE_PALETTE = {
  bg: "#0b1016",
  floorA: "#242d33",
  floorB: "#1f282d",
  floorEdge: "#151c20",
  floorMark: "#2e3a40",
  wall: "#46555c",
  wallHi: "#6e8288",
  wallLo: "#263136",
  rivet: "#161d21",
  pipe: "#9c7a3c",
  pipeHi: "#d6ad5c",
  accent: "#ffb347",
  accentDim: "#8a5a24",
  hudBg: "#0a0d12",
  hudLine: "#33424c",
  hudText: "#d8e6ea",
  hudDim: "#738892",
  crate: "#9a5a26",
  crateHi: "#d98b3d",
  crateLo: "#5e3416",
  crateBand: "#ffd98a",
  crateBolt: "#2e1a0c",
  exitFrame: "#2f7a5a",
  exitFrameHi: "#69f0ae",
  exitDoor: "#0d1f1b",
  exitArrow: "#ffe27a",
  exitLocked: "#7a2f2a",
  belt: "#1b2228",
  beltRail: "#3b4a52",
  beltMark: "#6fd6c8",
  steam: "#d8f6ff",
  steamDim: "#7bc4d8",
  furnace: "#ff7a3d",
  furnaceHi: "#ffe27a",
  crusher: "#8592a0",
  crusherHi: "#c8d3dd",
};

function palette(overrides) {
  return Object.assign({}, BASE_PALETTE, overrides || {});
}

const LEVELS = [
  {
    id: "boiler",
    world: 1,
    stage: 1,
    worldName: "THE BRASSWORKS",
    stageName: "Boiler Hall",
    name: "Boiler Hall",
    short: "BOILER",
    kicker: "WORLD 1 / STAGE 1",
    introLines: [
      "The old boiler wing still feeds the Brassworks.",
      "Sparky: \"Hang on, crew - I'm cutting a path through!\"",
    ],
    hint: "BLAST A PATH TO THE EXIT",
    map: [
      "#############",
      "#.....#...cE#",
      "#.#.c.#.#..c#",
      "#...........#",
      "#.##..#..##.#",
      "#..wc...c...#",
      "#.#..c#.#c..#",
      "#S....#.....#",
      "#############",
    ],
    bots: [],
    boss: null,
    crateScore: 50,
    clearBonus: 300,
    guaranteedDrops: ["fuse", "radius", "shield"],
    extraDropChance: 0.35,
    palette: palette({
      bg: "#0d1518",
      floorA: "#26332f",
      floorB: "#212c29",
      floorEdge: "#161e1c",
      floorMark: "#33443d",
      wall: "#4b5c53",
      wallHi: "#7d9485",
      wallLo: "#27322d",
      rivet: "#121916",
      pipe: "#a67c3d",
      pipeHi: "#e0b565",
      accent: "#ffb347",
      accentDim: "#7d5322",
      hudBg: "#0a1012",
      hudLine: "#35453f",
      hudText: "#e6f0e8",
      hudDim: "#7b8f86",
    }),
  },
  {
    id: "conveyor",
    world: 1,
    stage: 2,
    worldName: "THE BRASSWORKS",
    stageName: "Conveyor Maze",
    name: "Conveyor Maze",
    short: "CONVEYOR",
    kicker: "WORLD 1 / STAGE 2",
    introLines: [
      "Belts drag crates. Steam vents scald. Sentries patrol.",
      "Ride the belts, scrap the sentries, and free the crew.",
    ],
    hint: "BELTS PUSH - AVOID STEAM & SENTRY FIRE",
    map: [
      "#############",
      "#...>..s..cE#",
      "#.#cv#..#c.##",
      "#...v.cv....#",
      "#.#..#>...#.#",
      "#c..sC>>.sw.#",
      "#..w.c.##.#.#",
      "#S..........#",
      "#############",
    ],
    bots: [
      { x: 6, y: 7, axis: "x", min: 6, max: 10, dir: 1 },
      { x: 11, y: 4, axis: "y", min: 3, max: 5, dir: -1 },
    ],
    boss: null,
    crateScore: 75,
    clearBonus: 500,
    guaranteedDrops: ["boots", "x2", "magnet", "shield"],
    extraDropChance: 0.45,
    palette: palette({
      bg: "#0a1320",
      floorA: "#1e2d3d",
      floorB: "#192736",
      floorEdge: "#111c27",
      floorMark: "#2b4054",
      wall: "#36506b",
      wallHi: "#6f93b8",
      wallLo: "#1c2c3d",
      rivet: "#0d1721",
      pipe: "#c47a3c",
      pipeHi: "#ffb069",
      accent: "#54e0cf",
      accentDim: "#216f6c",
      hudBg: "#08111b",
      hudLine: "#2c4a61",
      hudText: "#e2f1f8",
      hudDim: "#7896ab",
      crate: "#8a5328",
      crateHi: "#cf8b46",
      crateLo: "#4d2b12",
      crateBand: "#ffe3a3",
      belt: "#121c27",
      beltRail: "#33546a",
      beltMark: "#54e0cf",
    }),
  },
  {
    id: "furnace",
    world: 1,
    stage: 3,
    worldName: "THE BRASSWORKS",
    stageName: "Core Furnace",
    name: "Core Furnace",
    short: "CORE",
    kicker: "WORLD 1 / STAGE 3",
    introLines: [
      "The Furnace Heart shields the exit and vents fire.",
      "Break its shield, expose the core, and blast it!",
    ],
    hint: "BREAK THE SHIELD - EXPOSE & BLAST THE CORE",
    map: [
      "#############",
      "#..f..#..f.c#",
      "#.##..BB.#..#",
      "#..#c.BB.#c.#",
      "#..p.....s..#",
      "#w#.c#..#.c.#",
      "#...s.w#...w#",
      "#S...c.....E#",
      "#############",
    ],
    bots: [{ x: 8, y: 6, axis: "x", min: 8, max: 10, dir: 1 }],
    boss: {
      name: "FURNACE HEART",
      maxHp: 6,
      maxShield: 2,
      exposeTime: 5.5,
      attackInterval: 2.9,
      warn: 0.9,
      active: 0.5,
      attackPattern: [
        [5, 4],
        [5, 3],
        [6, 4],
        [7, 4],
        [7, 5],
        [5, 2],
      ],
    },
    crateScore: 100,
    clearBonus: 1000,
    guaranteedDrops: ["radius", "fuse", "x2", "magnet"],
    extraDropChance: 0.5,
    palette: palette({
      bg: "#140a0c",
      floorA: "#332021",
      floorB: "#2b1a1b",
      floorEdge: "#1c1011",
      floorMark: "#4a2a28",
      wall: "#57302b",
      wallHi: "#a35840",
      wallLo: "#2c1715",
      rivet: "#150b0a",
      pipe: "#b06a35",
      pipeHi: "#ffb15e",
      accent: "#ff8845",
      accentDim: "#7a3a1e",
      hudBg: "#12080a",
      hudLine: "#5a2c25",
      hudText: "#ffe8dc",
      hudDim: "#b08070",
      exitFrame: "#5a4a2a",
      exitFrameHi: "#ffd86a",
      exitDoor: "#1f1408",
      exitArrow: "#fff2a8",
      exitLocked: "#a3392c",
      belt: "#1a1011",
      beltRail: "#5a3129",
      beltMark: "#ff8845",
      steam: "#ffd9a8",
      steamDim: "#c97245",
      furnace: "#ff5a2a",
      furnaceHi: "#fff0a0",
    }),
  },
  {
    id: "slagvault",
    world: 2,
    stage: 1,
    worldName: "THE DEEPFORGE",
    stageName: "Slag Vault",
    name: "Slag Vault",
    short: "VAULT",
    kicker: "WORLD 2 / STAGE 1",
    introLines: [
      "Below the Brassworks, the Deepforge slag vault still glows.",
      "Sparky: \"New trick - B snaps every live charge at once!\"",
    ],
    hint: "B DETONATES ALL LIVE CHARGES - SAFE PRACTICE VAULT",
    map: [
      "#############",
      "#.....#...cE#",
      "#.c#..#.#..c#",
      "#...c.....#.#",
      "#.##..#c...c#",
      "#.w.c..s..#.#",
      "#..#.c.#.c..#",
      "#S...c...w..#",
      "#############",
    ],
    bots: [],
    boss: null,
    crateScore: 80,
    clearBonus: 400,
    guaranteedDrops: ["radius", "fuse", "shield", "boots"],
    extraDropChance: 0.4,
    palette: palette({
      bg: "#10121a",
      floorA: "#2a2c3d",
      floorB: "#222433",
      floorEdge: "#151724",
      floorMark: "#3a3d55",
      wall: "#4d4a6d",
      wallHi: "#8a82b3",
      wallLo: "#28263c",
      rivet: "#14131f",
      pipe: "#b07a3c",
      pipeHi: "#e6b56b",
      accent: "#ffca5a",
      accentDim: "#8a6424",
      hudBg: "#0c0e16",
      hudLine: "#3c3a58",
      hudText: "#ece8ff",
      hudDim: "#8f8bb0",
      exitFrame: "#3a6a7a",
      exitFrameHi: "#7df0ff",
      exitDoor: "#0e1e24",
      exitArrow: "#ffe27a",
      exitLocked: "#7a3a4a",
      belt: "#171a26",
      beltRail: "#3f4560",
      beltMark: "#ffca5a",
      steam: "#d8f0ff",
      steamDim: "#7a9fbf",
      furnace: "#ff7a5a",
      furnaceHi: "#ffe89a",
    }),
  },
  {
    id: "rig",
    world: 2,
    stage: 2,
    worldName: "THE DEEPFORGE",
    stageName: "Rig Yard",
    name: "Rig Yard",
    short: "RIG",
    kicker: "WORLD 2 / STAGE 2",
    introLines: [
      "Deepforge Rig Boss RIVET MARSHAL guards the lift with a plated rig.",
      "Crack the shield, blast the core, and use B for snappy combos!",
    ],
    hint: "MINI-BOSS: RIVET MARSHAL - BREAK SHIELD, BLAST CORE",
    map: [
      "#############",
      "#..c..#..c..#",
      "#.##..BB.#..#",
      "#..#c.BB.#c.#",
      "#..s.....p..#",
      "#w#.c#..#.c.#",
      "#..>..w#...w#",
      "#S...c....cE#",
      "#############",
    ],
    bots: [
      { x: 4, y: 4, axis: "x", min: 4, max: 8, dir: 1 },
      { x: 9, y: 7, axis: "x", min: 6, max: 9, dir: -1 },
    ],
    boss: {
      name: "RIVET MARSHAL",
      mini: true,
      maxHp: 4,
      maxShield: 1,
      exposeTime: 5.0,
      attackInterval: 3.2,
      warn: 0.85,
      active: 0.45,
      attackPattern: [
        [4, 4],
        [5, 4],
        [6, 4],
        [7, 4],
        [8, 4],
        [4, 1],
        [5, 1],
        [10, 5],
        [9, 6],
      ],
    },
    crateScore: 90,
    clearBonus: 600,
    guaranteedDrops: ["radius", "fuse", "shield", "x2"],
    extraDropChance: 0.45,
    palette: palette({
      bg: "#15120c",
      floorA: "#353120",
      floorB: "#2c2819",
      floorEdge: "#1d1a0f",
      floorMark: "#4b452b",
      wall: "#5e5638",
      wallHi: "#a3965f",
      wallLo: "#302b18",
      rivet: "#16130a",
      pipe: "#c07a38",
      pipeHi: "#ffc070",
      accent: "#ffb84d",
      accentDim: "#8a5a20",
      hudBg: "#110e09",
      hudLine: "#5c4c2a",
      hudText: "#fff0d6",
      hudDim: "#b0a070",
      exitFrame: "#55703a",
      exitFrameHi: "#b8ff6a",
      exitDoor: "#16200d",
      exitArrow: "#fff2a8",
      exitLocked: "#a3392c",
      belt: "#1b1810",
      beltRail: "#5a4a2a",
      beltMark: "#ffb84d",
      steam: "#ffe9c0",
      steamDim: "#bf9960",
      furnace: "#ff7a3d",
      furnaceHi: "#ffe27a",
    }),
  },
  {
    id: "deepcore",
    world: 2,
    stage: 3,
    worldName: "THE DEEPFORGE",
    stageName: "Cinder Pit",
    name: "Cinder Pit",
    short: "CINDER",
    kicker: "WORLD 2 / STAGE 3",
    introLines: [
      "The CINDER CROWN feeds on Deepforge heat and shields its core.",
      "Break the crown, blast the ember heart, and claim the Eternal Ember!",
    ],
    hint: "BOSS: CINDER CROWN - BREAK SHIELD, BLAST CORE, B DETONATES",
    map: [
      "#############",
      "#.....c.....#",
      "#..f..BB..f.#",
      "#..c..BB..c.#",
      "#.....p.....#",
      "#.c..#..#.c.#",
      "#....s..s...#",
      "#S.c...c...E#",
      "#############",
    ],
    bots: [
      { x: 7, y: 4, axis: "x", min: 7, max: 11, dir: 1 },
      { x: 8, y: 1, axis: "x", min: 7, max: 10, dir: -1 },
    ],
    boss: {
      name: "CINDER CROWN",
      maxHp: 6,
      maxShield: 2,
      exposeTime: 6.0,
      attackInterval: 2.6,
      warn: 0.85,
      active: 0.5,
      attackPattern: [
        [4, 4],
        [5, 4],
        [6, 4],
        [7, 4],
        [8, 4],
        [9, 4],
        [10, 4],
        [8, 1],
        [9, 1],
        [8, 5],
        [9, 6],
        [6, 7],
        [7, 7],
      ],
    },
    crateScore: 120,
    clearBonus: 1200,
    rewardName: "ETERNAL EMBER",
    rewardBonus: 2000,
    guaranteedDrops: ["radius", "fuse", "x2", "magnet", "shield"],
    extraDropChance: 0.5,
    palette: palette({
      bg: "#140b16",
      floorA: "#352138",
      floorB: "#2b1a2e",
      floorEdge: "#1c101e",
      floorMark: "#4d2c52",
      wall: "#5e3360",
      wallHi: "#b06aaa",
      wallLo: "#301832",
      rivet: "#150b16",
      pipe: "#bf6a45",
      pipeHi: "#ff9a8a",
      accent: "#ff6ad5",
      accentDim: "#7a2a68",
      hudBg: "#110812",
      hudLine: "#5c2a58",
      hudText: "#ffe4fb",
      hudDim: "#b07aa8",
      exitFrame: "#2a6a6a",
      exitFrameHi: "#7affd6",
      exitDoor: "#0d1f1f",
      exitArrow: "#fff2a8",
      exitLocked: "#a3395c",
      belt: "#1a101c",
      beltRail: "#5a2a54",
      beltMark: "#ff6ad5",
      steam: "#ffd8f4",
      steamDim: "#c070b0",
      furnace: "#ff4a8a",
      furnaceHi: "#fff0c0",
      crusher: "#a086a8",
      crusherHi: "#e0cce8",
    }),
  },
  {
    id: "ratchet",
    world: 3,
    stage: 1,
    worldName: "THE GEARWORKS",
    stageName: "Ratchet Row",
    name: "Ratchet Row",
    short: "RATCHET",
    kicker: "WORLD 3 / STAGE 1",
    introLines: [
      "Beyond the Deepforge, the Gearworks ticks toward lock-down.",
      "Sparky: \"Blast the relay nodes to raise the gear gates!\"",
    ],
    hint: "BLAST ALL RELAYS TO OPEN GATES - AVOID ARC COILS",
    map: [
      "#############",
      "#S....#...gE#",
      "#.c#..#..#.g#",
      "#..e..c..#.c#",
      "#.##..#.r#..#",
      "#..c.....#c.#",
      "#.#..r#..#..#",
      "#....c....w.#",
      "#############",
    ],
    bots: [{ x: 7, y: 1, axis: "x", min: 7, max: 9, dir: 1 }],
    boss: null,
    crateScore: 110,
    clearBonus: 700,
    guaranteedDrops: ["radius", "fuse", "shield", "boots", "x2"],
    extraDropChance: 0.45,
    palette: palette({
      bg: "#0b1516",
      floorA: "#233a36",
      floorB: "#1d312e",
      floorEdge: "#121f1d",
      floorMark: "#30504a",
      wall: "#41605a",
      wallHi: "#83b6a6",
      wallLo: "#223531",
      rivet: "#0e1a18",
      pipe: "#b07a3c",
      pipeHi: "#e6b56b",
      accent: "#ffca5a",
      accentDim: "#8a6424",
      hudBg: "#081112",
      hudLine: "#2f4c47",
      hudText: "#e6f7ef",
      hudDim: "#7fa39a",
      exitFrame: "#2d6a63",
      exitFrameHi: "#7dffe0",
      exitDoor: "#0d1f1d",
      exitArrow: "#ffe27a",
      exitLocked: "#7a3a4a",
      belt: "#131e1d",
      beltRail: "#3a5651",
      beltMark: "#7dffe0",
      steam: "#d8fbff",
      steamDim: "#7bc4d8",
      furnace: "#ff8a4a",
      furnaceHi: "#ffe89a",
      crusher: "#93a8a0",
      crusherHi: "#d6e8df",
    }),
  },
  {
    id: "flywheel",
    world: 3,
    stage: 2,
    worldName: "THE GEARWORKS",
    stageName: "Flywheel Gallery",
    name: "Flywheel Gallery",
    short: "FLYWHEEL",
    kicker: "WORLD 3 / STAGE 2",
    introLines: [
      "Gearworks Governor GRINDSPUR spins the great flywheels as armor.",
      "Snap the relay, break the shield, and blast the core!",
    ],
    hint: "RIVAL: GOVERNOR GRINDSPUR - RELAY OPENS THE GATE",
    map: [
      "#############",
      "#..c..#..c..#",
      "#.##..BB.#..#",
      "#..#c.BB.#c.#",
      "#..e.....p..#",
      "#.#.r#..#.g.#",
      "#..>..c..#.g#",
      "#S..w.....gE#",
      "#############",
    ],
    bots: [{ x: 8, y: 1, axis: "x", min: 7, max: 9, dir: 1 }],
    boss: {
      name: "GOVERNOR GRINDSPUR",
      mini: true,
      maxHp: 4,
      maxShield: 1,
      exposeTime: 5.0,
      attackInterval: 3.0,
      warn: 0.8,
      active: 0.45,
      attackPattern: [
        [4, 4],
        [5, 4],
        [6, 4],
        [7, 4],
        [8, 4],
        [4, 1],
        [5, 1],
        [10, 4],
        [11, 4],
        [2, 7],
        [8, 7],
      ],
    },
    crateScore: 120,
    clearBonus: 900,
    guaranteedDrops: ["radius", "fuse", "shield", "x2", "magnet"],
    extraDropChance: 0.5,
    palette: palette({
      bg: "#11120b",
      floorA: "#35331f",
      floorB: "#2c2a1a",
      floorEdge: "#1c1b10",
      floorMark: "#4d482a",
      wall: "#5e5633",
      wallHi: "#aa9a5c",
      wallLo: "#302b17",
      rivet: "#151209",
      pipe: "#bf7a36",
      pipeHi: "#ffc070",
      accent: "#ffd166",
      accentDim: "#8a6424",
      hudBg: "#0d0e08",
      hudLine: "#544a28",
      hudText: "#fff4d6",
      hudDim: "#b3a273",
      exitFrame: "#4f6a3a",
      exitFrameHi: "#b8ff6a",
      exitDoor: "#141f0c",
      exitArrow: "#fff2a8",
      exitLocked: "#a3392c",
      belt: "#18170f",
      beltRail: "#5a4a2a",
      beltMark: "#ffd166",
      steam: "#fff0c8",
      steamDim: "#c9a066",
      furnace: "#ff7a3d",
      furnaceHi: "#ffe27a",
      crusher: "#9a947c",
      crusherHi: "#e0d8b8",
    }),
  },
  {
    id: "mainspring",
    world: 3,
    stage: 3,
    worldName: "THE GEARWORKS",
    stageName: "Mainspring Vault",
    name: "Mainspring Vault",
    short: "MAINSPRING",
    kicker: "WORLD 3 / STAGE 3",
    introLines: [
      "The MAINSPRING COLOSSUS winds the vault shut around its core.",
      "Break its shield, blast the core, and claim the Golden Escapement!",
    ],
    hint: "BOSS: MAINSPRING COLOSSUS - BREAK SHIELD, BLAST CORE, B DETONATES",
    map: [
      "#############",
      "#..e.....e..#",
      "#..c.BB..c..#",
      "#....BB.....#",
      "#.c..s..s..c#",
      "#..#..c..#..#",
      "#..>..p...w.#",
      "#S....c....E#",
      "#############",
    ],
    bots: [{ x: 8, y: 2, axis: "x", min: 7, max: 11, dir: 1 }],
    boss: {
      name: "MAINSPRING COLOSSUS",
      maxHp: 7,
      maxShield: 2,
      exposeTime: 5.5,
      attackInterval: 2.4,
      warn: 0.85,
      active: 0.5,
      attackPattern: [
        [3, 4],
        [4, 4],
        [6, 4],
        [7, 4],
        [8, 4],
        [7, 2],
        [10, 2],
        [11, 2],
        [2, 7],
        [4, 7],
        [8, 7],
        [10, 4],
      ],
    },
    crateScore: 140,
    clearBonus: 1400,
    rewardName: "GOLDEN ESCAPEMENT",
    rewardBonus: 3000,
    guaranteedDrops: ["radius", "fuse", "x2", "magnet", "shield", "boots"],
    extraDropChance: 0.55,
    palette: palette({
      bg: "#0b1218",
      floorA: "#213747",
      floorB: "#1b2d3b",
      floorEdge: "#111d27",
      floorMark: "#2d4c60",
      wall: "#3c5a70",
      wallHi: "#7fb2cc",
      wallLo: "#203342",
      rivet: "#0d1721",
      pipe: "#c47a3c",
      pipeHi: "#ffb069",
      accent: "#6fe0c8",
      accentDim: "#2a756b",
      hudBg: "#081017",
      hudLine: "#2c4a5e",
      hudText: "#e2f4fb",
      hudDim: "#7d9eb2",
      exitFrame: "#3a6a7a",
      exitFrameHi: "#7df0ff",
      exitDoor: "#0e1e24",
      exitArrow: "#ffe27a",
      exitLocked: "#7a3a4a",
      belt: "#121b24",
      beltRail: "#33546a",
      beltMark: "#6fe0c8",
      steam: "#d8f6ff",
      steamDim: "#7bc4d8",
      furnace: "#ff7a4a",
      furnaceHi: "#ffe89a",
      crusher: "#8ea8b6",
      crusherHi: "#d0e6f2",
    }),
  },
  {
    id: "gatehouse",
    world: 4,
    stage: 1,
    worldName: "THE IRON SPIRE",
    stageName: "Gatehouse Gauntlet",
    name: "Gatehouse Gauntlet",
    short: "GATEHOUSE",
    kicker: "WORLD 4 / STAGE 1",
    introLines: [
      "The Iron Spire's gatehouse locks down with relays and sentries.",
      "New plasma vents burn on a rhythm - blast every relay to enter.",
    ],
    hint: "GAUNTLET: BLAST RELAYS, READ PLASMA VENTS, B FOR SNAP COMBO",
    map: [
      "#############",
      "#S...e...c..#",
      "#.#c.#.#r#..#",
      "#..r...z..c.#",
      "#.##..#.##..#",
      "#.c..r....#.#",
      "#..#..s..#.g#",
      "#....c....gE#",
      "#############",
    ],
    bots: [
      { x: 1, y: 5, axis: "x", min: 1, max: 4, dir: 1 },
      { x: 6, y: 1, axis: "x", min: 6, max: 8, dir: -1 },
    ],
    boss: null,
    crateScore: 150,
    clearBonus: 1000,
    guaranteedDrops: ["radius", "fuse", "shield", "boots", "x2", "magnet"],
    extraDropChance: 0.55,
    palette: palette({
      bg: "#0d1018",
      floorA: "#2a2f42",
      floorB: "#232738",
      floorEdge: "#151824",
      floorMark: "#3a4160",
      wall: "#4d5474",
      wallHi: "#949cc8",
      wallLo: "#282d43",
      rivet: "#131522",
      pipe: "#a87a4a",
      pipeHi: "#e8bc82",
      accent: "#ff9f6a",
      accentDim: "#8a4a2a",
      hudBg: "#090b12",
      hudLine: "#3c4360",
      hudText: "#e9edff",
      hudDim: "#8a92b5",
      exitFrame: "#3a5a7a",
      exitFrameHi: "#7de0ff",
      exitDoor: "#0e1826",
      exitArrow: "#ffe27a",
      exitLocked: "#8a3a4a",
      belt: "#141826",
      beltRail: "#424a6a",
      beltMark: "#ff9f6a",
      steam: "#ffe8dc",
      steamDim: "#c98a72",
      furnace: "#ff6a4a",
      furnaceHi: "#ffe89a",
      crusher: "#9ca6c0",
      crusherHi: "#e2e8ff",
    }),
  },
  {
    id: "ascender",
    world: 4,
    stage: 2,
    worldName: "THE IRON SPIRE",
    stageName: "Ascender Ring",
    name: "Ascender Ring",
    short: "ASCENDER",
    kicker: "WORLD 4 / STAGE 2",
    introLines: [
      "The Cinder Crown rekindles on the Spire's ascender ring!",
      "Rematch the old rival, snap both relays, and clear the lift.",
    ],
    hint: "REMATCH: CINDER CROWN REKINDLED - RELAYS UNSEAL THE LIFT",
    map: [
      "#############",
      "#..z.....z..#",
      "#..c.BB..c..#",
      "#....BB.....#",
      "#.c..r..r..c#",
      "#..#..c..#..#",
      "#..e..p...w.#",
      "#S....c....E#",
      "#############",
    ],
    bots: [{ x: 8, y: 2, axis: "x", min: 7, max: 11, dir: 1 }],
    boss: {
      name: "CINDER CROWN REKINDLED",
      maxHp: 5,
      maxShield: 2,
      exposeTime: 5.2,
      attackInterval: 2.3,
      warn: 0.8,
      active: 0.5,
      attackPattern: [
        [3, 4],
        [4, 4],
        [6, 4],
        [7, 4],
        [8, 4],
        [7, 2],
        [10, 2],
        [11, 2],
        [2, 7],
        [4, 7],
        [8, 7],
        [10, 4],
      ],
    },
    crateScore: 170,
    clearBonus: 1600,
    guaranteedDrops: ["radius", "fuse", "x2", "magnet", "shield", "boots"],
    extraDropChance: 0.55,
    palette: palette({
      bg: "#150c12",
      floorA: "#38202f",
      floorB: "#2e1a27",
      floorEdge: "#1d1019",
      floorMark: "#522b42",
      wall: "#653352",
      wallHi: "#b86a9a",
      wallLo: "#331a2a",
      rivet: "#160b12",
      pipe: "#c06a40",
      pipeHi: "#ff9a7a",
      accent: "#ff7ad9",
      accentDim: "#7a2a68",
      hudBg: "#110810",
      hudLine: "#5c2a50",
      hudText: "#ffe4f8",
      hudDim: "#b07aa8",
      exitFrame: "#2a6a6a",
      exitFrameHi: "#7affd6",
      exitDoor: "#0d1f1f",
      exitArrow: "#fff2a8",
      exitLocked: "#a3395c",
      belt: "#1b1019",
      beltRail: "#5c2c4c",
      beltMark: "#ff7ad9",
      steam: "#ffd8f4",
      steamDim: "#c070b0",
      furnace: "#ff4a8a",
      furnaceHi: "#fff0c0",
      crusher: "#a086a8",
      crusherHi: "#e0cce8",
    }),
  },
  {
    id: "ironheart",
    world: 4,
    stage: 3,
    worldName: "THE IRON SPIRE",
    stageName: "Iron Heart",
    name: "Iron Heart",
    short: "IRON HEART",
    kicker: "WORLD 4 / STAGE 3",
    introLines: [
      "At the Spire's summit, the IRON MONARCH guards the Spire Heart.",
      "Three phases, three shields - break through and wake the foundry!",
    ],
    hint: "FINAL BOSS: IRON MONARCH - 3 PHASES, BREAK SHIELD, B DETONATES",
    map: [
      "#############",
      "#..z.....z..#",
      "#..c.BB..c..#",
      "#....BB.....#",
      "#.c..z.z..c.#",
      "#..#..e..#..#",
      "#..s..p...w.#",
      "#S....c....E#",
      "#############",
    ],
    bots: [{ x: 8, y: 2, axis: "x", min: 7, max: 11, dir: 1 }],
    boss: {
      name: "IRON MONARCH",
      maxHp: 4,
      maxShield: 2,
      exposeTime: 5.0,
      attackInterval: 2.6,
      warn: 0.85,
      active: 0.5,
      attackPattern: [
        [3, 4],
        [4, 4],
        [6, 4],
        [7, 4],
        [8, 4],
        [6, 2],
        [7, 2],
        [10, 2],
      ],
      phases: [
        {
          name: "IRON MONARCH",
          maxHp: 4,
          maxShield: 2,
          exposeTime: 5.0,
          attackInterval: 2.6,
          warn: 0.85,
          active: 0.5,
          attackPattern: [
            [3, 4],
            [4, 4],
            [6, 4],
            [7, 4],
            [8, 4],
            [7, 2],
            [10, 2],
            [11, 2],
          ],
        },
        {
          name: "IRON MONARCH - CROWN PHASE",
          maxHp: 5,
          maxShield: 3,
          exposeTime: 4.6,
          attackInterval: 2.2,
          warn: 0.75,
          active: 0.5,
          attackPattern: [
            [2, 4],
            [4, 4],
            [6, 4],
            [8, 4],
            [10, 4],
            [5, 1],
            [9, 1],
            [2, 7],
            [4, 7],
            [8, 7],
            [10, 7],
          ],
        },
        {
          name: "IRON MONARCH - CORE PHASE",
          maxHp: 6,
          maxShield: 3,
          exposeTime: 4.2,
          attackInterval: 1.85,
          warn: 0.68,
          active: 0.5,
          attackPattern: [
            [1, 4],
            [2, 4],
            [4, 4],
            [6, 4],
            [8, 4],
            [10, 4],
            [11, 4],
            [2, 7],
            [4, 7],
            [6, 7],
            [8, 7],
            [10, 7],
            [5, 1],
            [7, 1],
            [9, 1],
            [7, 2],
            [10, 2],
          ],
        },
      ],
    },
    crateScore: 200,
    clearBonus: 2000,
    rewardName: "SPIRE HEART",
    rewardBonus: 5000,
    guaranteedDrops: ["radius", "fuse", "x2", "magnet", "shield", "boots"],
    extraDropChance: 0.6,
    palette: palette({
      bg: "#100a14",
      floorA: "#32243c",
      floorB: "#291d31",
      floorEdge: "#1a1120",
      floorMark: "#4b345e",
      wall: "#5c3d72",
      wallHi: "#b384d6",
      wallLo: "#2e1d3d",
      rivet: "#140b1a",
      pipe: "#b86a48",
      pipeHi: "#ffa278",
      accent: "#ffd166",
      accentDim: "#8a5c24",
      hudBg: "#0c0710",
      hudLine: "#5a3468",
      hudText: "#fbe6ff",
      hudDim: "#ae86b8",
      exitFrame: "#6a3a6a",
      exitFrameHi: "#ff9af0",
      exitDoor: "#1e0e20",
      exitArrow: "#fff2a8",
      exitLocked: "#a3395c",
      belt: "#1a101f",
      beltRail: "#5a2a5a",
      beltMark: "#ffd166",
      steam: "#ffd8f4",
      steamDim: "#c070b0",
      furnace: "#ff4a6a",
      furnaceHi: "#fff0c0",
      crusher: "#a890b8",
      crusherHi: "#e6d4f4",
    }),
  },
];

const LEVEL_COUNT = LEVELS.length;
const TITLE_STORY = [
  "The Brassworks locks down with the night crew trapped inside!",
  "Sparky blasts through the Deepforge, the Gearworks, and the",
  "Iron Spire - where the Iron Monarch hoards the Spire Heart.",
];

const CLEAR_STORY = {
  1: "Boiler Hall vented; the trapped crew hears Sparky's drill.",
  2: "Conveyor Maze jammed; sentries scrap and the crew slips free.",
  3: "Furnace Heart cooled - but the floor cracks open into the Deepforge!",
  4: "Slag Vault cleared; Sparky snaps charges with B like a pro.",
  5: "Rivet Marshal yields the lift; the Deepforge foreman backs off.",
  6: "Cinder Crown dims; the Eternal Ember warms Sparky's core.",
  7: "Ratchet Row unlocked; the Gearworks relays answer Sparky's charges.",
  8: "Governor Grindspur jams; the flywheel gallery spins free again.",
  9: "Mainspring Colossus unwinds; the Golden Escapement opens the Iron Spire!",
  10: "Gatehouse Gauntlet breached; every relay hums and the Spire lifts rise.",
  11: "Cinder Crown rekindled and doused; the Ascender Ring reaches the summit.",
  12: "Iron Monarch falls; the Spire Heart restarts and the foundry wakes to dawn.",
};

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

function cellCenter(cx, cy) {
  return {
    x: GRID_X + cx * TILE + TILE / 2,
    y: GRID_Y + cy * TILE + TILE / 2,
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function readAxisX(input) {
  if (input && typeof input.axisX === "function") return input.axisX();
  return 0;
}

function readAxisY(input) {
  if (input && typeof input.axisY === "function") return input.axisY();
  return 0;
}

function readA(input) {
  if (!input) return false;
  const hit = typeof input.hit === "function" && input.hit(BUTTON_BITS.A);
  const down = typeof input.down === "function" && input.down(BUTTON_BITS.A);
  return Boolean(hit || down);
}

function readHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return Boolean(input.hit(bit));
  const pressed = Number(input.pressed) || 0;
  const active = Number(input.active) || 0;
  return Boolean((pressed || active) & bit);
}

function readB(input) {
  return readHit(input, BUTTON_BITS.B);
}

function cloneCheckpoint(cp) {
  if (!cp) return null;
  return {
    v: cp.v,
    seed: cp.seed,
    level: cp.level,
    world: cp.world,
    stage: cp.stage,
    cycle: cp.cycle,
    score: cp.score,
    lives: cp.lives,
    time: cp.time,
    workers: cp.workers,
    crates: cp.crates,
    bots: cp.bots,
    pickups: cp.pickups,
    coins: cp.coins,
  };
}

function sanitizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== CHECKPOINT_VERSION) return null;
  const lvl = cp.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > LEVEL_COUNT) return null;
  if (cp.world !== undefined) {
    if (!Number.isInteger(cp.world) || cp.world < 1 || cp.world > 4) return null;
  }
  if (cp.stage !== undefined) {
    if (!Number.isInteger(cp.stage) || cp.stage < 1 || cp.stage > 3) return null;
  }
  const seedNum = Number(cp.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(cp.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const livesNum = Number(cp.lives);
  if (!Number.isFinite(livesNum) || livesNum < 1) return null;
  const timeNum = Number(cp.time);
  const safeCount = (value) => {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  };
  const cfg = LEVELS[lvl - 1];
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    cycle: normalizeCycle(cp.cycle, 1),
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(9, Math.floor(livesNum))),
    time: Number.isFinite(timeNum) && timeNum > 0 ? Math.round(timeNum * 100) / 100 : 0,
    workers: safeCount(cp.workers),
    crates: safeCount(cp.crates),
    bots: safeCount(cp.bots),
    pickups: safeCount(cp.pickups),
    coins: safeCount(cp.coins),
  };
}

export function createGame({ seed = 1, checkpoint = null, progress } = {}) {
  const s = {
    rng: createRng(seed),
    baseSeed: seed,
    runSeed: seed,
    mode: "title", // title | playing | won | over
    phase: "title", // title | intro | play | respawn | defeat | clear | complete
    phaseTimer: 0,
    phaseAge: 0,
    cycle: 1,
    tuning: cycleTuning(1),
    level: 1,
    levels: LEVEL_COUNT,
    score: 0,
    lives: 3,
    time: 0,
    levelTime: 0,
    clock: 0,
    titleTime: 0,
    message: "",
    flash: 0,
    flashText: "",
    titleCheckpoint: null,
    titleChoice: "new",
    titleTier: "easy",
    progress: normalizeProgress(progress),
    stageCheckpoint: null,
    beat: null,
    shakeTimer: 0,
    shakeDuration: SHAKE_TIME,
    impactFlash: 0,
    tutorialDone: false,
    rewardEarned: 0,
    lastCause: "",
    base: [],
    objs: [],
    drops: [],
    spawn: { x: 1, y: 7 },
    exit: { x: 11, y: 1 },
    exitOpen: true,
    exitFlashCd: 0,
    cratesTotal: 0,
    cratesCleared: 0,
    cagesTotal: 0,
    cagesFreed: 0,
    relaysTotal: 0,
    relaysDone: 0,
    gatesOpen: true,
    levelWorkersFreed: 0,
    crateScore: 50,
    clearBonusEarned: 0,
    player: {
      cx: 1,
      cy: 7,
      tx: 1,
      ty: 7,
      prog: 1,
      px: 16,
      py: 196,
      dir: 0,
      invuln: 0,
    },
    effects: {
      radius: 0,
      maxCharges: BASE_MAX_CHARGES,
      shieldCharges: 0,
      bootsTimer: 0,
      x2Timer: 0,
      magnetTimer: 0,
    },
    totals: { workers: 0, crates: 0, bots: 0, pickups: 0, coins: 0 },
    charges: [],
    blasts: [],
    particles: [],
    floaters: [],
    pickups: [],
    coins: [],
    freed: [],
    bots: [],
    shots: [],
    boss: null,
    bossAttacks: [],
    beltTimer: BELT_INTERVAL,
    placeCd: 0,
  };

  function currentLevel() {
    return LEVELS[clamp(s.level, 1, LEVEL_COUNT) - 1] || LEVELS[0];
  }

  function setCycle(value) {
    s.cycle = normalizeCycle(value, 1);
    s.tuning = cycleTuning(s.cycle);
  }

  function startCycleForTier(tierKey) {
    const key = tierKey || "easy";
    if (key === "ascend") return ascendStartCycle(s.progress);
    return standardTierCycle(key) || 1;
  }

  function titleCycleNow() {
    if (s.titleCheckpoint && s.titleChoice === "continue") {
      return normalizeCycle(s.titleCheckpoint.cycle, 1);
    }
    return startCycleForTier(s.titleTier);
  }

  function moveTitleTier(direction) {
    const idx = Math.max(0, TIER_KEYS.indexOf(s.titleTier));
    const nextIdx = (idx + direction + TIER_KEYS.length) % TIER_KEYS.length;
    s.titleTier = TIER_KEYS[nextIdx];
    if (s.titleCheckpoint && s.titleTier !== tierKeyForCycle(s.titleCheckpoint.cycle)) {
      s.titleChoice = "new";
    }
  }

  function captureCheckpoint() {
    return {
      v: CHECKPOINT_VERSION,
      seed: Number.isFinite(Number(s.runSeed)) ? Math.floor(Number(s.runSeed)) >>> 0 : 1,
      level: s.level,
      world: currentLevel().world,
      stage: currentLevel().stage,
      cycle: s.cycle,
      score: Math.floor(s.score),
      lives: Math.max(1, Math.min(9, Math.floor(s.lives))),
      time: Math.round(s.time * 100) / 100,
      workers: s.totals.workers,
      crates: s.totals.crates,
      bots: s.totals.bots,
      pickups: s.totals.pickups,
      coins: s.totals.coins,
    };
  }

  function bossDisplayName() {
    const cfg = currentLevel();
    return (cfg.boss && cfg.boss.name) || "FURNACE HEART";
  }

  // ---------- Grid helpers ----------

  function inBounds(cx, cy) {
    return cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS;
  }

  function baseAt(cx, cy) {
    if (!inBounds(cx, cy) || !s.base[cy]) return "#";
    return s.base[cy][cx];
  }

  function objAt(cx, cy) {
    if (!inBounds(cx, cy) || !s.objs[cy]) return null;
    return s.objs[cy][cx];
  }

  function chargeAt(cx, cy) {
    return s.charges.find((ch) => ch.cx === cx && ch.cy === cy) || null;
  }

  function botAt(cx, cy) {
    return s.bots.find((b) => !b.dead && b.cx === cx && b.cy === cy) || null;
  }

  function baseBlocks(cx, cy) {
    const b = baseAt(cx, cy);
    return b === "#" || (b === "g" && !s.gatesOpen);
  }

  function isWalkableBase(cx, cy) {
    return !baseBlocks(cx, cy);
  }

  function canPlayerEnter(cx, cy) {
    if (!isWalkableBase(cx, cy)) return false;
    if (objAt(cx, cy) !== null) return false;
    if (chargeAt(cx, cy)) return false;
    if (botAt(cx, cy)) return false;
    return true;
  }

  function pixelCell(px, py) {
    return {
      cx: Math.floor((px - GRID_X) / TILE),
      cy: Math.floor((py - GRID_Y) / TILE),
    };
  }

  function playerCellFromPixel() {
    return pixelCell(s.player.px, s.player.py);
  }

  // ---------- Feedback helpers ----------

  function setFlash(text, t = 1.0) {
    s.flashText = text;
    s.flash = t;
  }

  function addFloater(x, y, text, color = "#ffe27a", life = 0.85) {
    s.floaters.push({ x, y, text, color, life, maxLife: life, vy: -24 });
  }

  function addScore(points) {
    const mult = s.effects.x2Timer > 0 ? 2 : 1;
    const gained = Math.round(points * mult * s.tuning.scoreMul);
    s.score += gained;
    return gained;
  }

  function burstCell(cx, cy, color, count = 6, spread = 46, gravity = 140) {
    const c = cellCenter(cx, cy);
    for (let i = 0; i < count; i += 1) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = spread * (0.3 + s.rng.next() * 0.8);
      const life = 0.3 + s.rng.next() * 0.35;
      s.particles.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life,
        maxLife: life,
        color,
        size: s.rng.next() < 0.4 ? 3 : 2,
        gravity,
      });
    }
  }

  function spawnCoinsAtCell(cx, cy, count) {
    const c = cellCenter(cx, cy);
    for (let i = 0; i < count; i += 1) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = 18 + s.rng.next() * 34;
      s.coins.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 10,
        age: 0,
        value: 10,
      });
    }
  }

  // ---------- Level construction ----------

  function parseMap(cfg) {
    const base = [];
    const objs = [];
    const drops = [];
    const crates = [];
    const cages = [];
    const relays = [];
    const bossCells = [];
    let spawn = { x: 1, y: 7 };
    let exit = { x: 11, y: 1 };
    for (let y = 0; y < ROWS; y += 1) {
      base[y] = [];
      objs[y] = [];
      drops[y] = [];
      const row = cfg.map[y] || "";
      for (let x = 0; x < COLS; x += 1) {
        const ch = row[x] || "#";
        let b = ".";
        let o = null;
        if (ch === "#") b = "#";
        else if (ch === "S") spawn = { x, y };
        else if (ch === "E") {
          b = "E";
          exit = { x, y };
        } else if (ch === "c") {
          o = "crate";
          crates.push({ x, y });
        } else if (ch === "C") {
          b = ">";
          o = "crate";
          crates.push({ x, y });
        } else if (ch === "w") {
          o = "cage";
          cages.push({ x, y });
        } else if (ch === "B") {
          o = "boss";
          bossCells.push({ x, y });
        } else if (ch === "r") {
          o = "relay";
          relays.push({ x, y });
        } else if (ch === "g") {
          b = "g";
        } else if (
          ch === "<" ||
          ch === ">" ||
          ch === "^" ||
          ch === "v" ||
          ch === "s" ||
          ch === "f" ||
          ch === "p" ||
          ch === "e" ||
          ch === "z"
        ) {
          b = ch;
        }
        base[y][x] = b;
        objs[y][x] = o;
        drops[y][x] = null;
      }
    }
    // Assign crate drops deterministically from seeded RNG.
    for (let i = 0; i < crates.length; i += 1) {
      const cr = crates[i];
      let type = null;
      const guaranteed = cfg.guaranteedDrops || [];
      if (i < guaranteed.length) type = guaranteed[i];
      else if (s.rng.chance(cfg.extraDropChance ?? 0.35)) type = s.rng.pick(PICKUP_KEYS);
      if (type) drops[cr.y][cr.x] = type;
    }
    return { base, objs, drops, spawn, exit, crates, cages, relays, bossCells };
  }

  function makePlayer(spawn) {
    const c = cellCenter(spawn.x, spawn.y);
    return {
      cx: spawn.x,
      cy: spawn.y,
      tx: spawn.x,
      ty: spawn.y,
      prog: 1,
      px: c.x,
      py: c.y,
      dir: 0,
      invuln: 1.2,
    };
  }

  function makeBots(cfg) {
    const p = s.tuning.pressureMul;
    const armor = Math.max(1, Math.ceil(s.tuning.enemyHpMul));
    return (cfg.bots || []).map((b, i) => {
      const c = cellCenter(b.x, b.y);
      return {
        cx: b.x,
        cy: b.y,
        px: c.x,
        py: c.y,
        axis: b.axis,
        min: b.min,
        max: b.max,
        dir: b.dir || 1,
        hp: armor,
        maxHp: armor,
        hurtFlash: 0,
        stepTimer: Math.max(0.22, (0.35 + i * 0.27) / p),
        fireTimer: Math.max(0.45, (1.0 + i * 0.75 + s.rng.next() * 0.6) / p),
        flash: 0,
        faceDx: b.axis === "x" ? (b.dir || 1) : 0,
        faceDy: b.axis === "y" ? (b.dir || 1) : 0,
        dead: false,
      };
    });
  }

  function bossPhaseDefs(cfg) {
    if (!cfg) return [];
    if (Array.isArray(cfg.phases) && cfg.phases.length > 0) return cfg.phases;
    return [cfg];
  }

  function scaledBossStats(def) {
    const base = def || {};
    return {
      maxHp: Math.max(1, Math.ceil((base.maxHp ?? 1) * s.tuning.enemyHpMul)),
      maxShield: Math.max(1, Math.ceil((base.maxShield ?? 1) * s.tuning.enemyHpMul)),
    };
  }

  function bossPhaseDef(b) {
    const cfg = currentLevel().boss;
    if (!cfg) return {};
    const phase = Math.max(0, Math.min(b.phase || 0, (b.phaseCount || 1) - 1));
    return bossPhaseDefs(cfg)[phase] || cfg;
  }

  function startLevel(n) {
    s.level = clamp(n, 1, LEVEL_COUNT);
    const levelCfg = currentLevel();
    s.rng = createRng(mixCycleSeed(stageSeed(s.runSeed, s.level), s.cycle));
    const grid = parseMap(levelCfg);
    s.base = grid.base;
    s.objs = grid.objs;
    s.drops = grid.drops;
    s.spawn = grid.spawn;
    s.exit = grid.exit;
    s.cratesTotal = grid.crates.length;
    s.cratesCleared = 0;
    s.cagesTotal = grid.cages.length;
    s.cagesFreed = 0;
    s.relaysTotal = grid.relays.length;
    s.relaysDone = 0;
    s.gatesOpen = s.relaysTotal === 0;
    s.levelWorkersFreed = 0;
    s.crateScore = levelCfg.crateScore;
    s.clearBonusEarned = 0;
    s.rewardEarned = 0;
    s.player = makePlayer(grid.spawn);
    s.effects = {
      radius: 0,
      maxCharges: BASE_MAX_CHARGES,
      shieldCharges: 0,
      bootsTimer: 0,
      x2Timer: 0,
      magnetTimer: 0,
    };
    s.charges = [];
    s.blasts = [];
    s.particles = [];
    s.floaters = [];
    s.pickups = [];
    s.coins = [];
    s.freed = [];
    s.shots = [];
    s.bossAttacks = [];
    s.bots = makeBots(levelCfg);
    s.boss = null;
    if (levelCfg.boss && grid.bossCells.length) {
      const xs = grid.bossCells.map((c) => c.x);
      const ys = grid.bossCells.map((c) => c.y);
      const defs = bossPhaseDefs(levelCfg.boss);
      const stats = scaledBossStats(defs[0]);
      s.boss = {
        name: levelCfg.boss.name || defs[0].name || "CORE",
        cells: grid.bossCells,
        minX: Math.min.apply(null, xs),
        minY: Math.min.apply(null, ys),
        hp: stats.maxHp,
        maxHp: stats.maxHp,
        shield: stats.maxShield,
        maxShield: stats.maxShield,
        phase: 0,
        phaseCount: defs.length,
        exposed: false,
        exposeTimer: 0,
        attackTimer: 1.6 / s.tuning.pressureMul,
        attackIndex: 0,
        hitFlash: 0,
        emberTimer: 0.2,
        dead: false,
      };
    }
    s.exitOpen = !(s.boss !== null) && s.gatesOpen;
    s.exitFlashCd = 0;
    s.beltTimer = BELT_INTERVAL;
    s.placeCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.levelTime = 0;
    s.beat = null;
    s.phase = "intro";
    s.phaseTimer = INTRO_TIME;
    s.phaseAge = 0;
    s.shakeTimer = 0;
    s.impactFlash = 0;
    s.tutorialDone = false;
    s.message = "";
    s.lastCause = "";
    s.stageCheckpoint = captureCheckpoint();
  }

  function beginRun(runSeed = s.baseSeed, showIntro = true, startCycle = 1) {
    s.runSeed = Number.isFinite(Number(runSeed)) ? Math.floor(Number(runSeed)) >>> 0 : 1;
    setCycle(startCycle);
    s.rng = createRng(s.runSeed);
    s.mode = "playing";
    s.score = 0;
    s.lives = 3;
    s.level = 1;
    s.levels = LEVEL_COUNT;
    s.time = 0;
    s.levelTime = 0;
    s.clock = 0;
    s.titleTime = 0;
    s.message = "";
    s.flash = 0;
    s.flashText = "";
    s.beat = null;
    s.shakeTimer = 0;
    s.impactFlash = 0;
    s.totals = { workers: 0, crates: 0, bots: 0, pickups: 0, coins: 0 };
    startLevel(1);
    if (!showIntro) {
      s.phase = "play";
      s.phaseTimer = 0;
      s.phaseAge = 0;
    }
  }

  function restoreCheckpoint(cp, showIntro = true) {
    setCycle(cp.cycle);
    s.runSeed = cp.seed;
    s.rng = createRng(s.runSeed);
    s.mode = "playing";
    s.score = cp.score;
    s.lives = cp.lives;
    s.time = cp.time;
    s.levels = LEVEL_COUNT;
    s.clock = 0;
    s.titleTime = 0;
    s.message = "";
    s.flash = 0;
    s.flashText = "";
    s.beat = null;
    s.shakeTimer = 0;
    s.impactFlash = 0;
    s.totals = {
      workers: cp.workers,
      crates: cp.crates,
      bots: cp.bots,
      pickups: cp.pickups,
      coins: cp.coins,
    };
    startLevel(cp.level);
    if (!showIntro) {
      s.phase = "play";
      s.phaseTimer = 0;
      s.phaseAge = 0;
    }
  }

  function reset(newSeed = 1, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    s.baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) >>> 0 : 1;
    s.progress = normalizeProgress(opts.progress);
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    } else if (opts.skipTitle === true) {
      cp = sanitizeCheckpoint(s.stageCheckpoint);
    }
    s.runSeed = cp ? cp.seed : s.baseSeed;
    s.rng = createRng(s.runSeed);
    s.mode = "title";
    s.phase = "title";
    s.phaseTimer = 0;
    s.phaseAge = 0;
    setCycle(cp ? cp.cycle : 1);
    s.level = cp ? cp.level : 1;
    s.levels = LEVEL_COUNT;
    s.score = 0;
    s.lives = 3;
    s.time = 0;
    s.levelTime = 0;
    s.clock = 0;
    s.titleTime = 0;
    s.message = "";
    s.flash = 0;
    s.flashText = "";
    s.beat = null;
    s.shakeTimer = 0;
    s.impactFlash = 0;
    s.tutorialDone = false;
    s.rewardEarned = 0;
    s.lastCause = "";
    s.totals = { workers: 0, crates: 0, bots: 0, pickups: 0, coins: 0 };
    s.base = [];
    s.objs = [];
    s.drops = [];
    s.charges = [];
    s.blasts = [];
    s.particles = [];
    s.floaters = [];
    s.pickups = [];
    s.coins = [];
    s.freed = [];
    s.bots = [];
    s.shots = [];
    s.boss = null;
    s.bossAttacks = [];
    s.titleCheckpoint = cp ? cloneCheckpoint(cp) : null;
    s.titleChoice = cp ? "continue" : "new";
    s.titleTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    s.stageCheckpoint = cp ? cloneCheckpoint(cp) : null;
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(s.baseSeed, false);
    }
  }

  function startRun() {
    if (s.titleCheckpoint && s.titleChoice === "continue") {
      const cpTier = tierKeyForCycle(s.titleCheckpoint.cycle);
      if (!isTierUnlocked(cpTier, s.progress)) return;
      restoreCheckpoint(s.titleCheckpoint, true);
      s.titleCheckpoint = null;
      return;
    }
    if (!isTierUnlocked(s.titleTier, s.progress)) return;
    beginRun(s.baseSeed, true, startCycleForTier(s.titleTier));
    s.titleCheckpoint = null;
  }

  // ---------- Blast / damage logic ----------

  function addBlastCell(cx, cy, cells, seen) {
    const key = cy * COLS + cx;
    if (seen.has(key)) {
      const existing = s.blasts.find((b) => b.cx === cx && b.cy === cy);
      if (existing) {
        existing.life = BLAST_TIME;
        existing.maxLife = BLAST_TIME;
        existing.seed = (existing.seed + 1) % 7;
        return;
      }
    }
    seen.add(key);
    cells.push({ cx, cy });
    const existing = s.blasts.find((b) => b.cx === cx && b.cy === cy);
    if (existing) {
      existing.life = BLAST_TIME;
      existing.maxLife = BLAST_TIME;
      existing.seed = (existing.seed + 1) % 7;
    } else {
      s.blasts.push({
        cx,
        cy,
        life: BLAST_TIME,
        maxLife: BLAST_TIME,
        seed: s.blasts.length % 7,
      });
    }
  }

  function destroyBotsAt(cx, cy) {
    if (s.bots.length === 0) return;
    for (const b of s.bots.slice()) {
      if (!b.dead && b.cx === cx && b.cy === cy) damageBot(b);
    }
  }

  function damageBot(b) {
    if (b.dead) return;
    const cfg = currentLevel();
    const c = cellCenter(b.cx, b.cy);
    b.hp -= 1;
    b.hurtFlash = 0.22;
    if (b.hp > 0) {
      burstCell(b.cx, b.cy, cfg.palette.accent, 5, 52);
      addFloater(c.x, c.y - 7, `ARMOR ${b.hp}/${b.maxHp}`, cfg.palette.accent, 0.75);
      return;
    }
    destroyBot(b);
  }

  function destroyBot(b) {
    if (b.dead) return;
    b.dead = true;
    const cfg = currentLevel();
    const c = cellCenter(b.cx, b.cy);
    const gained = addScore(150);
    s.totals.bots += 1;
    burstCell(b.cx, b.cy, cfg.palette.accent, 9, 78);
    addFloater(c.x, c.y - 7, `SENTRY DOWN +${gained}`, cfg.palette.accent, 1.0);
    spawnCoinsAtCell(b.cx, b.cy, 2);
    s.bots = s.bots.filter((o) => !o.dead);
  }

  function destroyCrate(cx, cy) {
    if (objAt(cx, cy) !== "crate") return;
    const cfg = currentLevel();
    const pal = cfg.palette;
    s.objs[cy][cx] = null;
    s.cratesCleared += 1;
    s.totals.crates += 1;
    const gained = addScore(s.crateScore);
    const c = cellCenter(cx, cy);
    addFloater(c.x, c.y - 6, `+${gained}`, pal.crateBand, 0.8);
    burstCell(cx, cy, pal.crateHi, 8, 66);
    spawnCoinsAtCell(cx, cy, 3);
    const drop = s.drops[cy][cx];
    if (drop) {
      s.drops[cy][cx] = null;
      s.pickups.push({ cx, cy, x: c.x, y: c.y, type: drop, bob: s.rng.next() * 3 });
    }
  }

  function destroyCage(cx, cy) {
    if (objAt(cx, cy) !== "cage") return;
    const cfg = currentLevel();
    s.objs[cy][cx] = null;
    s.cagesFreed += 1;
    s.levelWorkersFreed += 1;
    s.totals.workers += 1;
    const gained = addScore(250);
    const c = cellCenter(cx, cy);
    addFloater(c.x, c.y - 8, `WORKER FREED +${gained}`, "#9dffb0", 1.2);
    setFlash("WORKER FREED!", 0.9);
    burstCell(cx, cy, "#9dffb0", 10, 70);
    spawnCoinsAtCell(cx, cy, 4);
    s.freed.push({ x: c.x, y: c.y, life: 1.5, maxLife: 1.5 });
    void cfg;
  }

  function destroyRelay(cx, cy) {
    if (objAt(cx, cy) !== "relay") return;
    const cfg = currentLevel();
    const pal = cfg.palette;
    s.objs[cy][cx] = null;
    s.relaysDone += 1;
    const gained = addScore(300);
    const c = cellCenter(cx, cy);
    addFloater(c.x, c.y - 8, `RELAY LIVE +${gained}`, pal.accent, 1.2);
    burstCell(cx, cy, pal.accent, 11, 82);
    spawnCoinsAtCell(cx, cy, 3);
    if (s.relaysDone >= s.relaysTotal) {
      s.gatesOpen = true;
      setFlash("ALL RELAYS LIVE - GEAR GATES OPEN!", 1.6);
      s.shakeTimer = SHAKE_TIME;
      s.shakeDuration = SHAKE_TIME;
      if (!s.boss || s.boss.dead) s.exitOpen = true;
    } else {
      setFlash(`RELAY ${s.relaysDone}/${s.relaysTotal} LIVE`, 0.9);
    }
  }

  function damageBoss() {
    const b = s.boss;
    if (!b || b.dead) return;
    b.hitFlash = 0.3;
    const px = cellCenter(b.minX + 1, b.minY + 1).x;
    const py = cellCenter(b.minX + 1, b.minY + 1).y;
    if (b.exposed) {
      b.hp -= 1;
      const gained = addScore(250);
      addFloater(px, py - 14, `CORE HIT +${gained}`, "#ffe27a", 1.0);
      burstCell(b.minX, b.minY, "#ffe27a", 12, 88);
      burstCell(b.minX + 1, b.minY, "#ff9f43", 8, 70);
      if (b.hp <= 0) {
        b.hp = 0;
        if (b.phase + 1 < b.phaseCount) {
          advanceBossPhase(b);
        } else {
          defeatBoss();
        }
      } else {
        setFlash(`CORE HIT! HP ${b.hp}/${b.maxHp}`, 0.9);
      }
    } else if (b.shield > 0) {
      b.shield -= 1;
      addScore(40);
      addFloater(px, py - 14, "SHIELD HIT", "#5ad1ff", 0.9);
      burstCell(b.minX, b.minY, "#5ad1ff", 8, 68);
      if (b.shield <= 0) {
        b.exposed = true;
        b.exposeTimer = bossPhaseDef(b).exposeTime || 5.0;
        setFlash("SHIELD BROKEN - CORE EXPOSED!", 1.4);
      } else {
        setFlash(`SHIELD STILL UP (${b.shield})`, 0.9);
      }
    }
  }

  function advanceBossPhase(b) {
    b.phase += 1;
    const def = bossPhaseDef(b);
    const stats = scaledBossStats(def);
    b.maxHp = stats.maxHp;
    b.hp = stats.maxHp;
    b.maxShield = stats.maxShield;
    b.shield = stats.maxShield;
    b.exposed = false;
    b.exposeTimer = 0;
    b.attackTimer = 1.25 / s.tuning.pressureMul;
    b.attackIndex = 0;
    b.hitFlash = 0.5;
    s.bossAttacks = [];
    const gained = addScore(500);
    for (const c of b.cells) burstCell(c.x, c.y, "#ffd166", 12, 95);
    const center = cellCenter(b.minX + 1, b.minY + 1);
    const phaseName = def.name || `PHASE ${b.phase + 1}`;
    addFloater(center.x, center.y - 18, `PHASE ${b.phase + 1}/${b.phaseCount} +${gained}`, "#ffe27a", 1.7);
    setFlash(`PHASE ${b.phase + 1}/${b.phaseCount}: ${phaseName.toUpperCase()}!`, 1.6);
    s.shakeTimer = SHAKE_TIME;
    s.shakeDuration = SHAKE_TIME;
    s.impactFlash = IMPACT_FLASH_TIME;
  }

  function defeatBoss() {
    const b = s.boss;
    if (!b || b.dead) return;
    b.dead = true;
    b.exposed = false;
    b.shield = 0;
    for (const c of b.cells) {
      if (s.objs[c.y][c.x] === "boss") s.objs[c.y][c.x] = null;
    }
    s.exitOpen = s.gatesOpen;
    s.bossAttacks = [];
    const gained = addScore(1000);
    for (const c of b.cells) burstCell(c.x, c.y, "#ff7a3d", 10, 95);
    const center = cellCenter(b.minX + 1, b.minY + 1);
    const bossName = bossDisplayName();
    addFloater(center.x, center.y - 18, `${bossName} OFFLINE +${gained}`, "#fff2a8", 1.8);
    setFlash(`${bossName} OFFLINE - EXIT OPEN!`, 1.8);
    s.shakeTimer = SHAKE_TIME;
    s.shakeDuration = SHAKE_TIME;
    s.impactFlash = IMPACT_FLASH_TIME;
  }

  function detonate(initialCharges) {
    const queue = initialCharges.slice();
    const touched = [];
    const seen = new Set();
    let guard = 0;
    let hitBoss = false;
    const range = BASE_BLAST_RANGE + s.effects.radius;

    while (queue.length > 0 && guard < 64) {
      guard += 1;
      const ch = queue.shift();
      addBlastCell(ch.cx, ch.cy, touched, seen);
      burstCell(ch.cx, ch.cy, "#ffb347", 5, 50);
      destroyBotsAt(ch.cx, ch.cy);

      for (const [dx, dy] of DIRS) {
        for (let r = 1; r <= range; r += 1) {
          const nx = ch.cx + dx * r;
          const ny = ch.cy + dy * r;
          if (!inBounds(nx, ny) || baseBlocks(nx, ny)) break;
          addBlastCell(nx, ny, touched, seen);
          destroyBotsAt(nx, ny);
          const obj = objAt(nx, ny);
          if (obj === "crate") {
            destroyCrate(nx, ny);
            break;
          }
          if (obj === "cage") {
            destroyCage(nx, ny);
            break;
          }
          if (obj === "relay") {
            destroyRelay(nx, ny);
            break;
          }
          if (obj === "boss") {
            hitBoss = true;
            break;
          }
          // Chain-detonate any live charge caught in the ray.
          const idx = s.charges.findIndex((o) => o.cx === nx && o.cy === ny);
          if (idx >= 0) {
            const other = s.charges.splice(idx, 1)[0];
            addScore(100);
            const cc = cellCenter(nx, ny);
            addFloater(cc.x, cc.y - 6, "CHAIN +100", "#ffe27a", 0.8);
            burstCell(nx, ny, "#ffdd55", 4, 40);
            queue.push(other);
          }
        }
      }
    }

    if (hitBoss && s.boss && !s.boss.dead) damageBoss();

    // Blasts also burn away sentry bolts in the affected cells.
    if (s.shots.length > 0) {
      s.shots = s.shots.filter((shot) => {
        const pc = pixelCell(shot.x, shot.y);
        return !seen.has(pc.cy * COLS + pc.cx);
      });
    }
    return touched;
  }

  function hitPlayer(reason = "CAUGHT IN BLAST!") {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const p = s.player;
    if (p.invuln > 0) return;
    if (s.effects.shieldCharges > 0) {
      s.effects.shieldCharges -= 1;
      p.invuln = 1.0;
      const c = playerCellFromPixel();
      burstCell(c.cx, c.cy, "#5ad1ff", 9, 70);
      addFloater(p.px, p.py - 18, "SHIELD ABSORBED!", "#5ad1ff", 1.0);
      setFlash("SHIELD ABSORBED!", 1.0);
      return;
    }
    const cell = playerCellFromPixel();
    p.cx = cell.cx;
    p.cy = cell.cy;
    p.tx = cell.cx;
    p.ty = cell.cy;
    p.prog = 1;
    p.invuln = 0;
    burstCell(cell.cx, cell.cy, "#ff5a4d", 16, 92);
    burstCell(cell.cx, cell.cy, "#ffe27a", 8, 58);
    s.lives -= 1;
    if (s.lives < 0) s.lives = 0;
    const final = s.lives <= 0;
    const duration = final ? DEFEAT_BEAT_TIME : RESPAWN_BEAT_TIME;
    s.lastCause = reason;
    s.shakeTimer = SHAKE_TIME;
    s.shakeDuration = SHAKE_TIME;
    s.impactFlash = IMPACT_FLASH_TIME;
    s.flash = 0;
    s.flashText = "";
    s.beat = {
      kind: final ? "defeat" : "respawn",
      age: 0,
      timer: duration,
      duration,
      cause: reason,
      lives: s.lives,
      final,
      px: p.px,
      py: p.py,
    };
    s.phase = final ? "defeat" : "respawn";
    s.phaseTimer = duration;
    s.phaseAge = 0;
    if (final) {
      s.message = `SPARKY SCRAPPED - ${currentLevel().worldName} STAYS SEALED`;
    } else {
      s.message = `${reason} ${s.lives} ${s.lives === 1 ? "LIFE" : "LIVES"} LEFT`;
    }
  }

  function finishRespawn() {
    const spawn = s.spawn;
    const c = cellCenter(spawn.x, spawn.y);
    s.player.cx = spawn.x;
    s.player.cy = spawn.y;
    s.player.tx = spawn.x;
    s.player.ty = spawn.y;
    s.player.prog = 1;
    s.player.px = c.x;
    s.player.py = c.y;
    s.player.dir = 0;
    s.player.invuln = 1.8;
    s.beat = null;
    s.phase = "play";
    s.phaseTimer = 0;
    s.phaseAge = 0;
    s.message = "";
    s.shots = [];
    s.bossAttacks = [];
  }

  function finishDefeat() {
    const cause = s.beat ? s.beat.cause : s.lastCause;
    s.beat = null;
    s.mode = "over";
    s.phase = "clear";
    s.phaseTimer = 0;
    s.phaseAge = 0;
    s.message = `SPARKY SCRAPPED - ${cause} ${currentLevel().worldName} STAYS SEALED`;
  }

  function blastHitsPlayer(touched) {
    const pc = playerCellFromPixel();
    for (const b of touched) {
      if (b.cx === pc.cx && b.cy === pc.cy) {
        hitPlayer("CAUGHT IN BLAST!");
        return true;
      }
    }
    return false;
  }

  function updateCharges(dt) {
    for (const ch of s.charges) ch.fuse -= dt;
    const due = s.charges.filter((ch) => ch.fuse <= 0);
    if (due.length === 0) return;
    s.charges = s.charges.filter((ch) => ch.fuse > 0);
    const touched = detonate(due);
    blastHitsPlayer(touched);
  }

  function remoteDetonate() {
    if (s.charges.length === 0) return false;
    const live = s.charges.slice();
    const count = live.length;
    s.charges = [];
    const c = playerCellFromPixel();
    const gained = addScore(35 * count);
    addFloater(c.cx >= 0 ? cellCenter(c.cx, c.cy).x : s.player.px, s.player.py - 20, `REMOTE x${count} +${gained}`, "#ffe27a", 1.0);
    setFlash(count > 1 ? `REMOTE DETONATE x${count}!` : "REMOTE DETONATE!", 0.8);
    const touched = detonate(live);
    blastHitsPlayer(touched);
    return true;
  }

  // ---------- Player ----------

  function moveTime() {
    return s.effects.bootsTimer > 0 ? BOOTS_MOVE_TIME : BASE_MOVE_TIME;
  }

  function faceDir(dx, dy) {
    const p = s.player;
    if (dx !== 0) p.dir = dx > 0 ? 3 : 2;
    else if (dy !== 0) p.dir = dy > 0 ? 1 : 0;
  }

  function tryMovePlayer(dx, dy) {
    const p = s.player;
    if (p.prog < 1) return false;
    faceDir(dx, dy);
    const nx = p.cx + dx;
    const ny = p.cy + dy;
    if (!canPlayerEnter(nx, ny)) return false;
    p.tx = nx;
    p.ty = ny;
    p.prog = 0;
    return true;
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);

    if (p.prog < 1) {
      p.prog += dt / moveTime();
      if (p.prog >= 1) {
        p.prog = 1;
        p.cx = p.tx;
        p.cy = p.ty;
      }
    }

    if (p.prog >= 1) {
      let ax = readAxisX(input);
      let ay = readAxisY(input);
      if (ax !== 0 && ay !== 0) ax = 0; // diagonal favors vertical, as before
      if (ax !== 0 || ay !== 0) {
        tryMovePlayer(Math.sign(ax), Math.sign(ay));
      }
    }

    if (p.prog < 1) {
      const a = cellCenter(p.cx, p.cy);
      const b = cellCenter(p.tx, p.ty);
      p.px = a.x + (b.x - a.x) * p.prog;
      p.py = a.y + (b.y - a.y) * p.prog;
    } else {
      const c = cellCenter(p.cx, p.cy);
      p.px = c.x;
      p.py = c.y;
    }
  }

  // ---------- Hazards / belts / bots / boss / pickups ----------

  function hazardStateAt(cx, cy, type) {
    const def = HAZARD_DEFS[type];
    if (!def) return "idle";
    const p = s.tuning.pressureMul;
    let period = def.period / p;
    let idle = def.idle / p;
    let warn = def.warn / p;
    if (p > 1) {
      period = Math.max(1.0, period);
      idle = Math.max(0.45, idle);
      warn = Math.max(0.25, warn);
      if (idle + warn > period - 0.15) {
        const k = (period - 0.15) / (idle + warn);
        idle *= k;
        warn *= k;
      }
    }
    const offset = ((cx * 37 + cy * 23) % 100) / 100;
    const t = (s.levelTime + offset * period) % period;
    if (t < idle) return "idle";
    if (t < idle + warn) return "warn";
    return "active";
  }

  function checkHazards() {
    const pc = playerCellFromPixel();
    const b = baseAt(pc.cx, pc.cy);
    if (b === "s" || b === "f" || b === "p" || b === "e" || b === "z") {
      if (hazardStateAt(pc.cx, pc.cy, b) === "active") {
        hitPlayer(HAZARD_DEFS[b].hit);
      }
    }
  }

  function updateBelts(dt) {
    s.beltTimer -= dt;
    if (s.beltTimer > 0) return;
    s.beltTimer += BELT_INTERVAL;
    const pc = playerCellFromPixel();
    const moved = new Set();

    // Crates ride conveyor tiles.
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        if (objAt(c, r) !== "crate") continue;
        const dir = DIR_VEC[baseAt(c, r)];
        if (!dir) continue;
        const key = `${c},${r}`;
        if (moved.has(key)) continue;
        const nx = c + dir[0];
        const ny = r + dir[1];
        if (!inBounds(nx, ny)) continue;
        const nkey = `${nx},${ny}`;
        if (baseBlocks(nx, ny) || baseAt(nx, ny) === "E") continue;
        if (objAt(nx, ny) !== null) continue;
        if (chargeAt(nx, ny)) continue;
        if (botAt(nx, ny)) continue;
        if (moved.has(nkey)) continue;
        const p = s.player;
        const playerThere =
          (pc.cx === nx && pc.cy === ny) ||
          (p.cx === nx && p.cy === ny) ||
          (p.prog < 1 && p.tx === nx && p.ty === ny);
        if (playerThere) {
          hitPlayer("CRUSHED BY A CRATE!");
          continue;
        }
        s.objs[r][c] = null;
        s.objs[ny][nx] = "crate";
        s.drops[ny][nx] = s.drops[r][c];
        s.drops[r][c] = null;
        moved.add(nkey);
      }
    }

    // Player standing on a belt is carried one cell.
    const p = s.player;
    if (p.prog >= 1) {
      const dir = DIR_VEC[baseAt(p.cx, p.cy)];
      if (dir) {
        const nx = p.cx + dir[0];
        const ny = p.cy + dir[1];
        if (canPlayerEnter(nx, ny)) {
          p.tx = nx;
          p.ty = ny;
          p.prog = 0;
          faceDir(dir[0], dir[1]);
        }
      }
    }
  }

  function botLineClear(bx, by, dx, dy, tx, ty) {
    let x = bx + dx;
    let y = by + dy;
    let guard = 0;
    while ((x !== tx || y !== ty) && guard < 20) {
      guard += 1;
      if (baseBlocks(x, y) || objAt(x, y) !== null) return false;
      x += dx;
      y += dy;
    }
    return x === tx && y === ty;
  }

  function fireBotShot(b, dx, dy) {
    const c = cellCenter(b.cx, b.cy);
    const speed = BOT_SHOT_SPEED * Math.min(2, 1 + (s.tuning.pressureMul - 1) * 0.35);
    s.shots.push({
      x: c.x + dx * 9,
      y: c.y + dy * 9,
      vx: dx * speed,
      vy: dy * speed,
      life: 3.2,
      dead: false,
    });
    b.flash = 0.15;
    b.faceDx = dx;
    b.faceDy = dy;
  }

  function updateBots(dt) {
    if (s.bots.length === 0) return;
    const pc = playerCellFromPixel();
    const pressure = s.tuning.pressureMul;
    const stepTime = Math.max(0.22, BOT_STEP_TIME / pressure);
    const blockPause = Math.max(0.12, 0.28 / pressure);
    for (const b of s.bots) {
      if (b.dead) continue;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
      if (b.hurtFlash > 0) b.hurtFlash = Math.max(0, b.hurtFlash - dt);

      b.stepTimer -= dt;
      if (b.stepTimer <= 0) {
        const dx = b.axis === "x" ? b.dir : 0;
        const dy = b.axis === "y" ? b.dir : 0;
        const nx = b.cx + dx;
        const ny = b.cy + dy;
        const inRange =
          b.axis === "x" ? nx >= b.min && nx <= b.max : ny >= b.min && ny <= b.max;
        const blocked =
          !inRange ||
          baseBlocks(nx, ny) ||
          objAt(nx, ny) !== null ||
          Boolean(chargeAt(nx, ny)) ||
          (nx === pc.cx && ny === pc.cy) ||
          s.bots.some((o) => o !== b && !o.dead && o.cx === nx && o.cy === ny);
        if (blocked) {
          b.dir *= -1;
          b.stepTimer = blockPause;
          if (b.axis === "x") b.faceDx = b.dir;
          else b.faceDy = b.dir;
        } else {
          b.cx = nx;
          b.cy = ny;
          b.faceDx = dx;
          b.faceDy = dy;
          b.stepTimer = stepTime;
        }
      }

      const c = cellCenter(b.cx, b.cy);
      const k = Math.min(1, dt * 10);
      b.px += (c.x - b.px) * k;
      b.py += (c.y - b.py) * k;

      b.fireTimer -= dt;
      if (b.fireTimer <= 0) {
        let fired = false;
        if (pc.cx === b.cx || pc.cy === b.cy) {
          const dx = Math.sign(pc.cx - b.cx);
          const dy = Math.sign(pc.cy - b.cy);
          if ((dx !== 0 || dy !== 0) && botLineClear(b.cx, b.cy, dx, dy, pc.cx, pc.cy)) {
            fireBotShot(b, dx, dy);
            b.fireTimer = Math.max(0.4, (1.6 + s.rng.next() * 0.35) / pressure);
            fired = true;
          }
        }
        if (!fired) {
          const dx = b.axis === "x" ? b.dir : 0;
          const dy = b.axis === "y" ? b.dir : 0;
          const nx = b.cx + dx;
          const ny = b.cy + dy;
          if (!baseBlocks(nx, ny) && objAt(nx, ny) === null) {
            fireBotShot(b, dx, dy);
            b.fireTimer = Math.max(0.5, (2.3 + s.rng.next() * 0.5) / pressure);
            fired = true;
          }
        }
        if (!fired) b.fireTimer = Math.max(0.3, 0.6 / pressure);
      }
    }
  }

  function updateShots(dt) {
    if (s.shots.length === 0) return;
    for (const shot of s.shots) {
      shot.life -= dt;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      const pc = pixelCell(shot.x, shot.y);
      if (!inBounds(pc.cx, pc.cy) || baseBlocks(pc.cx, pc.cy)) {
        shot.dead = true;
        continue;
      }
      const obj = objAt(pc.cx, pc.cy);
      if (obj === "crate" || obj === "cage" || obj === "relay" || obj === "boss") {
        shot.dead = true;
        continue;
      }
      const p = s.player;
      const dx = p.px - shot.x;
      const dy = p.py - shot.y;
      if (dx * dx + dy * dy < 64) {
        shot.dead = true;
        hitPlayer("HIT BY SENTRY FIRE!");
      }
    }
    s.shots = s.shots.filter((shot) => !shot.dead && shot.life > 0);
  }

  function updateBoss(dt) {
    const b = s.boss;
    if (!b || b.dead) return;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    if (b.exposed) {
      b.exposeTimer -= dt;
      if (b.exposeTimer <= 0) {
        b.exposed = false;
        b.shield = b.maxShield;
        setFlash("CORE SHIELD REBOOTED!", 1.1);
      }
    }

    b.emberTimer -= dt;
    if (b.emberTimer <= 0) {
      b.emberTimer = 0.22;
      const ox = b.minX + (s.rng.chance(0.5) ? 0 : 1);
      const oy = b.minY + (s.rng.chance(0.5) ? 0 : 1);
      const c = cellCenter(ox, oy);
      s.particles.push({
        x: c.x + (s.rng.next() - 0.5) * 16,
        y: c.y + 4,
        vx: (s.rng.next() - 0.5) * 14,
        vy: -22 - s.rng.next() * 22,
        life: 0.5,
        maxLife: 0.5,
        color: b.exposed ? "#ffe27a" : "#ff7a3d",
        size: 2,
        gravity: 20,
      });
    }

    const cfg = bossPhaseDef(b);
    const pressure = s.tuning.pressureMul;
    b.attackTimer -= dt;
    if (b.attackTimer <= 0) {
      b.attackTimer = Math.max(0.85, (cfg.attackInterval || 2.6) / pressure);
      // Telegraphed furnace bursts sweep a fixed pattern of floor cells around
      // the core so the fight stays learnable and fair.
      let target = null;
      const pattern = cfg.attackPattern;
      if (Array.isArray(pattern) && pattern.length > 0) {
        const pick = pattern[b.attackIndex % pattern.length];
        b.attackIndex += 1;
        if (pick && inBounds(pick[0], pick[1]) && !baseBlocks(pick[0], pick[1])) {
          target = { cx: pick[0], cy: pick[1] };
        }
      }
      if (!target) {
        const pc = playerCellFromPixel();
        if (inBounds(pc.cx, pc.cy) && !baseBlocks(pc.cx, pc.cy)) target = pc;
      }
      if (target) {
        s.bossAttacks.push({
          cx: target.cx,
          cy: target.cy,
          t: 0,
          warn: Math.max(0.32, (cfg.warn || 0.85) / pressure),
          active: Math.max(0.28, (cfg.active || 0.5) / Math.sqrt(pressure)),
        });
      }
    }

    for (const atk of s.bossAttacks) {
      const was = atk.t;
      atk.t += dt;
      if (was < atk.warn && atk.t >= atk.warn) {
        burstCell(atk.cx, atk.cy, "#ff7a3d", 6, 65);
      }
      if (atk.t >= atk.warn && atk.t < atk.warn + atk.active) {
        const pc = playerCellFromPixel();
        if (pc.cx === atk.cx && pc.cy === atk.cy) {
          hitPlayer(`BURNED BY ${bossDisplayName()}!`);
        }
      }
    }
    s.bossAttacks = s.bossAttacks.filter((a) => a.t < a.warn + a.active + 0.15);
  }

  function collectPickup(pk) {
    const def = PICKUP_DEFS[pk.type];
    if (!def) return;
    const e = s.effects;
    if (pk.type === "radius") e.radius = Math.min(2, e.radius + 1);
    else if (pk.type === "fuse") e.maxCharges = Math.min(5, e.maxCharges + 1);
    else if (pk.type === "shield") e.shieldCharges = Math.min(2, e.shieldCharges + 1);
    else if (pk.type === "boots") e.bootsTimer = Math.max(e.bootsTimer, def.time);
    else if (pk.type === "x2") e.x2Timer = Math.max(e.x2Timer, def.time);
    else if (pk.type === "magnet") e.magnetTimer = Math.max(e.magnetTimer, def.time);
    const gained = addScore(Math.round(def.score * s.tuning.bonusMul));
    s.totals.pickups += 1;
    const c = cellCenter(pk.cx, pk.cy);
    addFloater(c.x, c.y - 9, `${def.label}! +${gained}`, def.color, 1.15);
    setFlash(`${def.label}!`, 0.9);
    burstCell(pk.cx, pk.cy, def.color, 10, 80);
  }

  function updatePickups(dt) {
    if (s.pickups.length === 0) return;
    const p = s.player;
    const magnet = s.effects.magnetTimer > 0;
    for (const pk of s.pickups) {
      pk.bob += dt;
      if (magnet) {
        const dx = p.px - pk.x;
        const dy = p.py - pk.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 120 * 120) {
          const d = Math.sqrt(d2) || 1;
          const step = Math.min(d, 175 * dt);
          pk.x += (dx / d) * step;
          pk.y += (dy / d) * step;
        }
      }
      const dx = p.px - pk.x;
      const dy = p.py - pk.y;
      if (dx * dx + dy * dy < 11 * 11) {
        pk.dead = true;
        collectPickup(pk);
      }
    }
    s.pickups = s.pickups.filter((pk) => !pk.dead);
  }

  function updateCoins(dt) {
    if (s.coins.length === 0) return;
    const p = s.player;
    const magnet = s.effects.magnetTimer > 0;
    const minX = GRID_X + 6;
    const maxX = GRID_X + COLS * TILE - 6;
    const minY = GRID_Y + 6;
    const maxY = H - 6;
    for (const coin of s.coins) {
      coin.age += dt;
      coin.vx *= Math.max(0, 1 - 4.5 * dt);
      coin.vy *= Math.max(0, 1 - 4.5 * dt);
      coin.x = clamp(coin.x + coin.vx * dt, minX, maxX);
      coin.y = clamp(coin.y + coin.vy * dt, minY, maxY);
      if (magnet) {
        const dx = p.px - coin.x;
        const dy = p.py - coin.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < 115 * 115) {
          const d = Math.sqrt(d2) || 1;
          const step = Math.min(d, 190 * dt);
          coin.x += (dx / d) * step;
          coin.y += (dy / d) * step;
        }
      }
      const dx = p.px - coin.x;
      const dy = p.py - coin.y;
      if (dx * dx + dy * dy < 9 * 9) {
        coin.dead = true;
        const gained = addScore(coin.value);
        s.totals.coins += gained;
      }
    }
    s.coins = s.coins.filter((coin) => !coin.dead && coin.age < 15);
  }

  function updateFreed(dt) {
    if (s.freed.length === 0) return;
    for (const f of s.freed) {
      f.life -= dt;
      f.y -= 11 * dt;
    }
    s.freed = s.freed.filter((f) => f.life > 0);
  }

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity ?? 140) * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function updateFloaters(dt) {
    for (const f of s.floaters) {
      f.life -= dt;
      f.y += f.vy * dt;
    }
    s.floaters = s.floaters.filter((f) => f.life > 0);
  }

  function updateBlasts(dt) {
    for (const b of s.blasts) b.life -= dt;
    s.blasts = s.blasts.filter((b) => b.life > 0);
  }

  // ---------- Level flow ----------

  function endingMessage(beat) {
    const crew = s.totals.workers;
    const cycleNow = beat ? beat.cycle : s.cycle;
    const nextC = beat ? beat.nextCycle : nextCycle(s.cycle);
    const maxed = cycleNow >= 99;
    return maxed
      ? `IRON MONARCH FALLS! Sparky frees ${crew} worker${crew === 1 ? "" : "s"}, claims the Spire Heart and wakes all four factory worlds. Cycle 99 mastered!`
      : `IRON MONARCH FALLS! Sparky frees ${crew} worker${crew === 1 ? "" : "s"}, claims the Spire Heart and wakes the foundry. Cycle ${cycleNow} cleared - Cycle ${nextC} awaits!`;
  }

  function levelClear() {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const cfg = currentLevel();
    const bonus = Math.round(cfg.clearBonus * s.tuning.bonusMul);
    s.clearBonusEarned = bonus;
    addScore(bonus);
    if (s.level >= s.levels) {
      const rewardBonus = Math.round((cfg.rewardBonus || 2000) * s.tuning.bonusMul);
      s.rewardEarned = rewardBonus;
      s.clearBonusEarned += rewardBonus;
      addScore(rewardBonus);
      const nextC = nextCycle(s.cycle);
      s.beat = {
        kind: "complete",
        age: 0,
        timer: COMPLETE_BEAT_TIME,
        duration: COMPLETE_BEAT_TIME,
        skipDelay: COMPLETE_SKIP_DELAY,
        skippable: true,
        cycle: s.cycle,
        nextCycle: nextC,
        maxCycle: s.cycle >= 99,
        rewardName: cfg.rewardName || "ETERNAL EMBER",
        rewardBonus,
        clearBonus: s.clearBonusEarned,
        world: cfg.world,
        stage: cfg.stage,
        worldName: cfg.worldName,
        stageName: cfg.stageName,
        stats: {
          score: Math.floor(s.score),
          time: Math.floor(s.time),
          lives: s.lives,
          workers: s.totals.workers,
          crates: s.totals.crates,
          bots: s.totals.bots,
          pickups: s.totals.pickups,
          coins: s.totals.coins,
        },
      };
      s.phase = "complete";
      s.phaseTimer = COMPLETE_BEAT_TIME;
      s.phaseAge = 0;
      s.message = "";
      const c = cellCenter(s.exit.x, s.exit.y);
      burstCell(s.exit.x, s.exit.y, "#ffe27a", 18, 95);
      burstCell(s.exit.x, s.exit.y, "#ff7ad9", 12, 72);
      addFloater(c.x, c.y - 18, `${cfg.rewardName || "REWARD"} CLAIMED!`, "#fff2a8", 2.0);
      s.shakeTimer = SHAKE_TIME;
      s.shakeDuration = SHAKE_TIME;
      s.impactFlash = IMPACT_FLASH_TIME;
      return;
    }
    const isWorldClear = cfg.stage === 3;
    const duration = isWorldClear ? WORLD_CLEAR_CARD_TIME : CLEAR_CARD_TIME;
    const nextCfg = LEVELS[s.level];
    const nextLabel = nextCfg
      ? `NEXT: ${nextCfg.world}-${nextCfg.stage} ${nextCfg.stageName.toUpperCase()}`
      : "";
    s.beat = {
      kind: isWorldClear ? "world" : "clear",
      age: 0,
      timer: duration,
      duration,
      skipDelay: CLEAR_SKIP_DELAY,
      skippable: true,
      level: s.level,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      cycle: s.cycle,
      clearBonus: s.clearBonusEarned,
      story: CLEAR_STORY[s.level] || "",
      nextLabel,
      nextWorld: isWorldClear && nextCfg ? nextCfg.worldName : "",
      stats: {
        score: Math.floor(s.score),
        time: Math.floor(s.time),
        workers: s.totals.workers,
        crates: s.totals.crates,
        bots: s.totals.bots,
        pickups: s.totals.pickups,
        levelWorkers: s.levelWorkersFreed,
        cagesTotal: s.cagesTotal,
        cratesCleared: s.cratesCleared,
        cratesTotal: s.cratesTotal,
        lives: s.lives,
      },
    };
    s.phase = "clear";
    s.phaseTimer = duration;
    s.phaseAge = 0;
    s.message = isWorldClear ? `${cfg.worldName} CLEAR` : `${cfg.stageName.toUpperCase()} CLEAR`;
    burstCell(s.exit.x, s.exit.y, cfg.palette.exitFrameHi, 16, 80);
  }

  function checkExit() {
    const p = s.player;
    if (p.prog < 1) return;
    if (p.cx !== s.exit.x || p.cy !== s.exit.y) return;
    if (!s.exitOpen) {
      if (s.exitFlashCd <= 0) {
        if (s.boss && !s.boss.dead) setFlash(`SEALED - SHUT DOWN ${bossDisplayName()}!`, 1.2);
        else if (!s.gatesOpen) setFlash(`SEALED - BLAST THE RELAYS (${s.relaysDone}/${s.relaysTotal})!`, 1.2);
        else setFlash("SEALED - FIND ANOTHER WAY!", 1.2);
        s.exitFlashCd = 1.4;
      }
      return;
    }
    levelClear();
  }

  function update(input, dt) {
    let step = Number.isFinite(dt) ? dt : 0;
    if (step < 0) step = 0;
    if (step > 0.1) step = 0.1; // keep physics stable if a big frame slips in
    s.clock += step;

    if (s.mode === "title") {
      s.titleTime += step;
      if (readHit(input, BUTTON_BITS.LEFT)) moveTitleTier(-1);
      else if (readHit(input, BUTTON_BITS.RIGHT)) moveTitleTier(1);
      if (
        s.titleCheckpoint &&
        (readHit(input, BUTTON_BITS.UP) || readHit(input, BUTTON_BITS.DOWN))
      ) {
        s.titleChoice = s.titleChoice === "continue" ? "new" : "continue";
      }
      return;
    }
    if (s.mode === "won" || s.mode === "over") return;

    if (s.shakeTimer > 0) s.shakeTimer = Math.max(0, s.shakeTimer - step);
    if (s.impactFlash > 0) s.impactFlash = Math.max(0, s.impactFlash - step);

    if (s.phase === "intro") {
      s.phaseAge += step;
      s.phaseTimer -= step;
      updateFloaters(step);
      if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
      if (
        s.phaseAge >= INTRO_SKIP_DELAY &&
        (readHit(input, BUTTON_BITS.A) || readHit(input, BUTTON_BITS.B))
      ) {
        s.phaseTimer = 0;
      }
      if (s.phaseTimer <= 0) {
        s.phase = "play";
        s.phaseTimer = 0;
        s.phaseAge = 0;
        if (s.level === 4 && !s.tutorialDone) {
          setFlash("NEW: PRESS B TO DETONATE ALL LIVE CHARGES!", 2.1);
        } else if (s.level === 7) {
          setFlash("NEW: BLAST EVERY RELAY NODE TO OPEN THE GEAR GATES!", 2.4);
        } else if (s.level === 10) {
          setFlash("NEW: PLASMA VENTS BURN ON A RHYTHM - READ THE WARNING!", 2.4);
        }
      }
      return;
    }

    if (s.phase === "respawn" || s.phase === "defeat") {
      if (s.beat) {
        s.beat.age += step;
        s.beat.timer -= step;
      }
      updateParticles(step);
      updateFloaters(step);
      updateFreed(step);
      updateBlasts(step);
      if (s.phase === "respawn") {
        if (!s.beat || s.beat.timer <= 0) finishRespawn();
      } else if (!s.beat || s.beat.timer <= 0) {
        finishDefeat();
      }
      return;
    }

    if (s.phase === "clear" || s.phase === "complete") {
      const beat = s.beat;
      if (!beat) {
        s.phase = "play";
        return;
      }
      beat.age += step;
      const wantsSkip =
        beat.skippable &&
        beat.age >= beat.skipDelay &&
        (readHit(input, BUTTON_BITS.A) || readHit(input, BUTTON_BITS.B));
      if (wantsSkip) beat.timer = 0;
      else beat.timer -= step;
      updateParticles(step);
      updateFloaters(step);
      updateFreed(step);
      updateBlasts(step);
      if (beat.timer <= 0) {
        const ended = beat;
        s.beat = null;
        if (ended.kind === "complete") {
          s.mode = "won";
          s.phase = "clear";
          s.phaseTimer = 0;
          s.phaseAge = 0;
          s.message = endingMessage(ended);
        } else {
          startLevel((ended.level || s.level) + 1);
        }
      }
      return;
    }

    // ---- phase === "play" ----
    s.time += step;
    s.levelTime += step;
    s.placeCd = Math.max(0, s.placeCd - step);
    s.exitFlashCd = Math.max(0, s.exitFlashCd - step);
    if (s.effects.bootsTimer > 0) s.effects.bootsTimer = Math.max(0, s.effects.bootsTimer - step);
    if (s.effects.x2Timer > 0) s.effects.x2Timer = Math.max(0, s.effects.x2Timer - step);
    if (s.effects.magnetTimer > 0) s.effects.magnetTimer = Math.max(0, s.effects.magnetTimer - step);
    if (s.flash > 0) s.flash = Math.max(0, s.flash - step);

    updatePlayer(input, step);

    // Place a timed charge on the player's current cell.
    if (readA(input) && s.placeCd <= 0 && s.charges.length < s.effects.maxCharges) {
      const c = pixelCell(s.player.px, s.player.py);
      if (
        inBounds(c.cx, c.cy) &&
        !baseBlocks(c.cx, c.cy) &&
        objAt(c.cx, c.cy) === null &&
        !chargeAt(c.cx, c.cy) &&
        !botAt(c.cx, c.cy)
      ) {
        s.charges.push({ cx: c.cx, cy: c.cy, fuse: CHARGE_FUSE, maxFuse: CHARGE_FUSE });
        s.placeCd = CHARGE_COOLDOWN;
        burstCell(c.cx, c.cy, "#ffdd55", 3, 20);
        if (s.level === 4 && !s.tutorialDone) {
          s.tutorialDone = true;
          setFlash("PRESS B TO SNAP THE FUSE EARLY!", 1.6);
        } else if (s.level === 7 && !s.tutorialDone) {
          s.tutorialDone = true;
          setFlash("BLAST THE RELAY NODES TO UNLOCK THE GATES!", 1.8);
        }
      }
    }

    // Mastery verb (World 2): B remotely detonates every live charge.
    if (currentLevel().world >= 2 && readB(input) && s.charges.length > 0) {
      remoteDetonate();
      if (s.mode !== "playing" || s.phase !== "play") return;
    }

    updateCharges(step);
    if (s.mode !== "playing" || s.phase !== "play") return;

    updateBelts(step);
    if (s.mode !== "playing" || s.phase !== "play") return;

    updateBots(step);
    if (s.mode !== "playing" || s.phase !== "play") return;
    updateShots(step);
    if (s.mode !== "playing" || s.phase !== "play") return;

    updateBoss(step);
    if (s.mode !== "playing" || s.phase !== "play") return;

    updatePickups(step);
    updateCoins(step);
    updateFreed(step);
    checkHazards();
    if (s.mode !== "playing" || s.phase !== "play") return;

    updateBlasts(step);
    updateParticles(step);
    updateFloaters(step);

    checkExit();
  }

  // ---------- Rendering ----------

  function fr(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  function txt(ctx, str, x, y, color, size = 9, align = "left", bold = true) {
    ctx.fillStyle = color;
    ctx.font = `${bold ? "bold " : ""}${size}px monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.fillText(String(str), Math.round(x), Math.round(y));
  }

  function drawFloor(ctx, x, y, cx, cy, pal) {
    fr(ctx, x, y, TILE, TILE, (cx + cy) % 2 === 0 ? pal.floorA : pal.floorB);
    fr(ctx, x, y + TILE - 1, TILE, 1, pal.floorEdge);
    fr(ctx, x + TILE - 1, y, 1, TILE, pal.floorEdge);
    fr(ctx, x + 3, y + 3, 2, 2, pal.floorMark);
    fr(ctx, x + TILE - 6, y + TILE - 6, 2, 2, pal.floorMark);
    if ((cx + cy * 3) % 4 === 0) {
      fr(ctx, x + 9, y + 5, 6, 1, pal.floorEdge);
      fr(ctx, x + 9, y + 7, 6, 1, pal.floorEdge);
    }
  }

  function drawWall(ctx, x, y, cx, cy, pal, cfg) {
    fr(ctx, x, y, TILE, TILE, pal.wall);
    fr(ctx, x, y, TILE, 3, pal.wallHi);
    fr(ctx, x, y, 3, TILE, pal.wallHi);
    fr(ctx, x, y + TILE - 3, TILE, 3, pal.wallLo);
    fr(ctx, x + TILE - 3, y, 3, TILE, pal.wallLo);
    fr(ctx, x + 5, y + 5, 2, 2, pal.rivet);
    fr(ctx, x + TILE - 7, y + 5, 2, 2, pal.rivet);
    fr(ctx, x + 5, y + TILE - 7, 2, 2, pal.rivet);
    fr(ctx, x + TILE - 7, y + TILE - 7, 2, 2, pal.rivet);

    if (cfg.id === "boiler" && cx % 2 === 1 && cy % 2 === 1) {
      fr(ctx, x + 9, y + 6, 6, 11, pal.pipe);
      fr(ctx, x + 9, y + 6, 2, 11, pal.pipeHi);
      fr(ctx, x + 10, y + 10, 4, 2, pal.rivet);
      fr(ctx, x + 10, y + 14, 4, 2, pal.rivet);
    } else if (cfg.id === "conveyor" && (cx + cy) % 2 === 0) {
      fr(ctx, x + 6, y + 10, 12, 5, pal.wallLo);
      fr(ctx, x + 8, y + 8, 8, 2, pal.pipe);
      fr(ctx, x + 8, y + 15, 8, 2, pal.pipe);
      fr(ctx, x + 11, y + 11, 2, 2, pal.wallHi);
    } else if (cfg.id === "furnace" && (cx * 7 + cy * 5) % 3 === 0) {
      fr(ctx, x + 7, y + 8, 10, 2, pal.wallLo);
      fr(ctx, x + 7, y + 12, 10, 2, pal.wallLo);
      fr(ctx, x + 8, y + 9, 8, 1, pal.furnace);
      fr(ctx, x + 8, y + 13, 8, 1, pal.furnaceHi);
    } else if (cfg.id === "slagvault" && (cx + cy) % 2 === 0) {
      fr(ctx, x + 6, y + 7, 12, 2, pal.wallLo);
      fr(ctx, x + 8, y + 11, 8, 3, pal.accentDim);
      fr(ctx, x + 9, y + 12, 6, 1, pal.accent);
      fr(ctx, x + 6, y + 16, 12, 2, pal.wallLo);
    } else if (cfg.id === "rig" && (cx * 5 + cy * 3) % 3 === 0) {
      fr(ctx, x + 8, y + 8, 8, 8, pal.wallLo);
      fr(ctx, x + 10, y + 6, 4, 12, pal.pipe);
      fr(ctx, x + 6, y + 10, 12, 4, pal.pipeHi);
      fr(ctx, x + 11, y + 11, 2, 2, pal.rivet);
    } else if (cfg.id === "deepcore" && (cx + cy) % 2 === 1) {
      fr(ctx, x + 6, y + 8, 12, 2, pal.wallLo);
      fr(ctx, x + 8, y + 12, 8, 2, pal.accentDim);
      fr(ctx, x + 10, y + 6, 4, 3, pal.accent);
      fr(ctx, x + 11, y + 7, 2, 1, pal.furnaceHi);
      fr(ctx, x + 10, y + 15, 4, 2, pal.wallLo);
    } else if (cfg.id === "ratchet" && (cx + cy) % 2 === 0) {
      fr(ctx, x + 7, y + 7, 10, 10, pal.wallLo);
      fr(ctx, x + 10, y + 10, 4, 4, pal.accentDim);
      fr(ctx, x + 11, y + 4, 2, 6, pal.pipe);
      fr(ctx, x + 6, y + 11, 12, 2, pal.pipeHi);
    } else if (cfg.id === "flywheel" && (cx * 3 + cy) % 3 === 0) {
      fr(ctx, x + 6, y + 6, 12, 12, pal.wallLo);
      fr(ctx, x + 9, y + 9, 6, 6, pal.accentDim);
      fr(ctx, x + 11, y + 8, 2, 8, pal.pipe);
      fr(ctx, x + 8, y + 11, 8, 2, pal.pipeHi);
    } else if (cfg.id === "mainspring" && (cx + cy) % 2 === 1) {
      fr(ctx, x + 5, y + 6, 14, 2, pal.wallLo);
      fr(ctx, x + 5, y + 10, 14, 2, pal.pipe);
      fr(ctx, x + 5, y + 14, 14, 2, pal.wallLo);
      fr(ctx, x + 16, y + 7, 2, 8, pal.accent);
    } else if (cfg.id === "gatehouse" && (cx + cy) % 2 === 0) {
      fr(ctx, x + 4, y + 5, TILE - 8, TILE - 10, pal.wallLo);
      fr(ctx, x + 6, y + 7, TILE - 12, 2, pal.wallHi);
      fr(ctx, x + 10, y + 8, 4, 8, pal.wallLo);
      fr(ctx, x + 11, y + 6, 2, 12, pal.pipe);
    } else if (cfg.id === "ascender" && (cx * 5 + cy * 3) % 3 === 0) {
      fr(ctx, x + 6, y + 6, 12, 12, pal.wallLo);
      fr(ctx, x + 11, y + 4, 2, 16, pal.pipeHi);
      fr(ctx, x + 7, y + 11, 10, 2, pal.accent);
      fr(ctx, x + 9, y + 8, 2, 8, pal.accentDim);
    } else if (cfg.id === "ironheart" && (cx + cy) % 2 === 1) {
      fr(ctx, x + 5, y + 5, 14, 14, pal.wallLo);
      fr(ctx, x + 8, y + 8, 8, 8, pal.accentDim);
      fr(ctx, x + 10, y + 10, 4, 4, pal.accent);
      fr(ctx, x + 11, y + 11, 2, 2, pal.furnaceHi);
      fr(ctx, x + 4, y + 11, 16, 2, pal.wallLo);
    }
  }

  function drawBelt(ctx, x, y, ch, pal) {
    fr(ctx, x, y, TILE, TILE, pal.belt);
    fr(ctx, x, y + TILE - 1, TILE, 1, pal.floorEdge);
    const horizontal = ch === ">" || ch === "<";
    if (horizontal) {
      fr(ctx, x, y + 3, TILE, 2, pal.beltRail);
      fr(ctx, x, y + TILE - 5, TILE, 2, pal.beltRail);
    } else {
      fr(ctx, x + 3, y, 2, TILE, pal.beltRail);
      fr(ctx, x + TILE - 5, y, 2, TILE, pal.beltRail);
    }
    const phase = (s.clock * 26) % 12;
    const sign = ch === ">" || ch === "v" ? 1 : -1;
    for (let i = 0; i < 2; i += 1) {
      let off = (i * 12 + phase) % TILE;
      if (sign < 0) off = TILE - off;
      const ox = Math.floor(clamp(off, 4, TILE - 6));
      if (ch === ">") {
        fr(ctx, x + ox, y + 11, 4, 2, pal.beltMark);
        fr(ctx, x + ox + 2, y + 9, 2, 2, pal.beltMark);
        fr(ctx, x + ox + 2, y + 13, 2, 2, pal.beltMark);
      } else if (ch === "<") {
        fr(ctx, x + ox, y + 11, 4, 2, pal.beltMark);
        fr(ctx, x + ox, y + 9, 2, 2, pal.beltMark);
        fr(ctx, x + ox, y + 13, 2, 2, pal.beltMark);
      } else if (ch === "v") {
        fr(ctx, x + 11, y + ox, 2, 4, pal.beltMark);
        fr(ctx, x + 9, y + ox + 2, 2, 2, pal.beltMark);
        fr(ctx, x + 13, y + ox + 2, 2, 2, pal.beltMark);
      } else {
        fr(ctx, x + 11, y + ox, 2, 4, pal.beltMark);
        fr(ctx, x + 9, y + ox, 2, 2, pal.beltMark);
        fr(ctx, x + 13, y + ox, 2, 2, pal.beltMark);
      }
    }
  }

  function drawHazard(ctx, x, y, cx, cy, type, pal) {
    const state = hazardStateAt(cx, cy, type);
    const pulse = Math.floor(s.clock * 10) % 2 === 0;
    // Base housing
    fr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, pal.floorEdge);
    fr(ctx, x + 4, y + 4, TILE - 8, TILE - 8, "#14191e");
    if (type === "s") {
      fr(ctx, x + 4, y + 6, TILE - 8, 2, pal.steamDim);
      fr(ctx, x + 4, y + 11, TILE - 8, 2, pal.steamDim);
      fr(ctx, x + 4, y + 16, TILE - 8, 2, pal.steamDim);
      if (state === "warn") {
        fr(ctx, x + 2, y + 2, TILE - 4, 2, pulse ? pal.steam : pal.accent);
        fr(ctx, x + 2, y + TILE - 4, TILE - 4, 2, pulse ? pal.steam : pal.accent);
      } else if (state === "active") {
        const wob = Math.floor(s.clock * 18) % 3;
        fr(ctx, x + 3, y + 2 + wob, TILE - 6, TILE - 4, pal.steam);
        fr(ctx, x + 6, y + 1 - wob, TILE - 12, TILE - 2, "#ffffff");
        fr(ctx, x + 8, y + 5, 2, 2, pal.steamDim);
        fr(ctx, x + 14, y + 12, 2, 2, pal.steamDim);
      }
    } else if (type === "f") {
      fr(ctx, x + 5, y + 7, TILE - 10, TILE - 10, "#0d0a0a");
      fr(ctx, x + 7, y + 16, TILE - 14, 2, pal.furnace);
      if (state === "warn") {
        fr(ctx, x + 2, y + 2, TILE - 4, 2, pulse ? pal.furnaceHi : pal.furnace);
        fr(ctx, x + 2, y + TILE - 4, TILE - 4, 2, pulse ? pal.furnaceHi : pal.furnace);
        fr(ctx, x + 10, y + 10, 4, 4, pal.furnace);
      } else if (state === "active") {
        const wob = Math.floor(s.clock * 20) % 3;
        fr(ctx, x + 4, y + 1 + wob, TILE - 8, TILE - 2, pal.furnace);
        fr(ctx, x + 6, y + 4, TILE - 12, TILE - 6, pal.furnaceHi);
        fr(ctx, x + 9, y + 7 + wob, 6, TILE - 14, "#fff7d6");
        fr(ctx, x + 8, y + 2, 2, 3, pal.furnaceHi);
        fr(ctx, x + 14, y + 5, 2, 3, pal.furnaceHi);
      }
    } else if (type === "p") {
      fr(ctx, x + 4, y + 2, 2, TILE - 4, pal.crusher);
      fr(ctx, x + TILE - 6, y + 2, 2, TILE - 4, pal.crusher);
      if (state === "idle") {
        fr(ctx, x + 4, y + 4, TILE - 8, 6, pal.crusher);
        fr(ctx, x + 6, y + 5, TILE - 12, 2, pal.crusherHi);
      } else if (state === "warn") {
        const py = y + 4 + (pulse ? 2 : 0);
        fr(ctx, x + 4, py, TILE - 8, 7, pal.crusher);
        fr(ctx, x + 6, py + 1, TILE - 12, 2, pulse ? pal.accent : pal.furnaceHi);
        fr(ctx, x + 2, y + 2, TILE - 4, 1, pal.accent);
      } else {
        fr(ctx, x + 4, y + 8, TILE - 8, TILE - 12, pal.crusher);
        fr(ctx, x + 6, y + 9, TILE - 12, 2, pal.crusherHi);
        fr(ctx, x + 7, y + TILE - 5, 2, 3, pal.crusherHi);
        fr(ctx, x + 11, y + TILE - 5, 2, 3, pal.crusherHi);
        fr(ctx, x + 15, y + TILE - 5, 2, 3, pal.crusherHi);
        fr(ctx, x + 4, y + 12, TILE - 8, 2, pal.accent);
      }
    } else if (type === "e") {
      // Arc coil: twin brass prongs with a waiting spark gap.
      fr(ctx, x + 5, y + 5, 3, 12, pal.pipe);
      fr(ctx, x + TILE - 8, y + 5, 3, 12, pal.pipe);
      fr(ctx, x + 6, y + 4, 2, 3, pal.pipeHi);
      fr(ctx, x + TILE - 8, y + 4, 2, 3, pal.pipeHi);
      fr(ctx, x + 5, y + TILE - 7, TILE - 10, 3, pal.floorEdge);
      if (state === "warn") {
        fr(ctx, x + 2, y + 2, TILE - 4, 2, pulse ? pal.steam : pal.accent);
        fr(ctx, x + 11, y + 9, 2, 5, pulse ? pal.accent : pal.steam);
      } else if (state === "active") {
        const zig = Math.floor(s.clock * 24) % 2;
        fr(ctx, x + 7, y + 2, 2, 4, pal.steam);
        fr(ctx, x + 9 + zig, y + 6, 4, 2, "#ffffff");
        fr(ctx, x + (zig ? 13 : 7), y + 8, 2, 4, pal.steam);
        fr(ctx, x + 10, y + 12, 3, 3, pal.steamDim);
        fr(ctx, x + 5, y + 1, TILE - 10, 2, pal.steam);
      }
    } else if (type === "z") {
      // Plasma vent: dark emitter ring with a magenta-white flare.
      fr(ctx, x + 4, y + TILE - 8, TILE - 8, 4, pal.floorEdge);
      fr(ctx, x + 7, y + TILE - 10, TILE - 14, 3, pal.accentDim);
      fr(ctx, x + 9, y + 10, 6, 4, pal.accentDim);
      if (state === "warn") {
        fr(ctx, x + 2, y + 2, TILE - 4, 2, pulse ? pal.accent : pal.furnaceHi);
        fr(ctx, x + 2, y + TILE - 4, TILE - 4, 2, pulse ? pal.furnaceHi : pal.accent);
        fr(ctx, x + 10, y + 8, 4, 4, pal.accent);
      } else if (state === "active") {
        const wob = Math.floor(s.clock * 20) % 3;
        fr(ctx, x + 8, y + 1 + wob, 8, TILE - 3, pal.accent);
        fr(ctx, x + 10, y + 3, 4, TILE - 10, "#fff0ff");
        fr(ctx, x + 6, y + 4 + wob, 2, 6, pal.furnaceHi);
        fr(ctx, x + 16, y + 11, 2, 5, pal.furnaceHi);
      }
    }
  }

  function drawCrate(ctx, x, y, pal) {
    fr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, pal.crateLo);
    fr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, pal.crate);
    fr(ctx, x + 2, y + 2, TILE - 4, 3, pal.crateHi);
    fr(ctx, x + 2, y + 2, 3, TILE - 4, pal.crateHi);
    fr(ctx, x + 2, y + TILE - 6, TILE - 4, 3, pal.crateLo);
    fr(ctx, x + TILE - 6, y + 2, 3, TILE - 4, pal.crateLo);
    // cross straps
    for (let i = 4; i < TILE - 4; i += 1) {
      const o = Math.floor((i * (TILE - 9)) / (TILE - 8));
      fr(ctx, x + i, y + 4 + o, 2, 2, pal.crateBand);
      fr(ctx, x + TILE - i - 1, y + 4 + o, 2, 2, pal.crateBand);
    }
    fr(ctx, x + 3, y + 3, 2, 2, pal.crateBolt);
    fr(ctx, x + TILE - 5, y + 3, 2, 2, pal.crateBolt);
    fr(ctx, x + 3, y + TILE - 5, 2, 2, pal.crateBolt);
    fr(ctx, x + TILE - 5, y + TILE - 5, 2, 2, pal.crateBolt);
  }

  function drawWorkerHead(ctx, x, y) {
    fr(ctx, x + 2, y + 2, 10, 3, "#3a6ba8"); // blue cap
    fr(ctx, x + 1, y + 5, 12, 2, "#2c5285");
    fr(ctx, x + 3, y + 5, 8, 7, "#ffd9ad"); // face
    fr(ctx, x + 4, y + 7, 2, 2, "#2a1d14");
    fr(ctx, x + 8, y + 7, 2, 2, "#2a1d14");
    fr(ctx, x + 5, y + 10, 4, 1, "#8a3b2a");
    fr(ctx, x + 2, y + 12, 10, 4, "#4a7a54"); // shoulders
  }

  function drawCage(ctx, x, y) {
    fr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, "#232a30");
    fr(ctx, x + 3, y + 3, TILE - 6, TILE - 6, "#171c21");
    drawWorkerHead(ctx, x + 4, y + 5);
    // bars
    for (let i = 3; i < TILE - 2; i += 5) {
      fr(ctx, x + i, y + 2, 2, TILE - 4, "#9fb2bd");
      fr(ctx, x + i, y + 2, 1, TILE - 4, "#d7e5ea");
    }
    fr(ctx, x + 2, y + 2, TILE - 4, 2, "#c0d0d8");
    fr(ctx, x + 2, y + TILE - 4, TILE - 4, 2, "#59686f");
    // lock
    fr(ctx, x + 10, y + 12, 5, 5, "#ffcf5a");
    fr(ctx, x + 11, y + 13, 2, 2, "#5a3a12");
  }

  function drawRelay(ctx, x, y, pal) {
    const pulse = Math.floor(s.clock * 6) % 2 === 0;
    fr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, pal.floorEdge);
    fr(ctx, x + 4, y + 4, TILE - 8, TILE - 8, "#16202a");
    fr(ctx, x + 6, y + 15, TILE - 12, 5, pal.pipe);
    fr(ctx, x + 7, y + 16, TILE - 14, 2, pal.pipeHi);
    fr(ctx, x + 9, y + 5, 6, 10, pal.accentDim);
    fr(ctx, x + 10, y + 6, 4, 8, pal.accent);
    fr(ctx, x + 11, y + 7, 2, 3, pulse ? "#ffffff" : pal.accentDim);
    fr(ctx, x + 7, y + 9, 2, 2, pal.pipe);
    fr(ctx, x + TILE - 9, y + 9, 2, 2, pal.pipe);
    // little lightning bolt emblem
    fr(ctx, x + 12, y + 9, 2, 3, "#ffffff");
    fr(ctx, x + 10, y + 11, 2, 2, "#ffffff");
  }

  function drawGate(ctx, x, y, pal) {
    if (s.gatesOpen) {
      drawFloor(ctx, x, y, Math.floor((x - GRID_X) / TILE), Math.floor((y - GRID_Y) / TILE), pal);
      fr(ctx, x + 1, y + 2, 3, TILE - 4, pal.wallLo);
      fr(ctx, x + TILE - 4, y + 2, 3, TILE - 4, pal.wallLo);
      fr(ctx, x + 2, y + 4, 2, 2, pal.accent);
      fr(ctx, x + TILE - 4, y + 4, 2, 2, pal.accent);
      return;
    }
    fr(ctx, x, y, TILE, TILE, pal.wallLo);
    fr(ctx, x, y, TILE, 3, pal.wall);
    fr(ctx, x, y + TILE - 3, TILE, 3, pal.wallLo);
    for (let i = 4; i < TILE - 3; i += 5) {
      fr(ctx, x + i, y + 3, 2, TILE - 6, pal.wallHi);
      fr(ctx, x + i, y + 3, 1, TILE - 6, pal.accent);
    }
    fr(ctx, x + 3, y + TILE / 2 - 1, TILE - 6, 2, pal.accentDim);
    fr(ctx, x + 10, y + 10, 4, 4, pal.accent);
    fr(ctx, x + 11, y + 11, 2, 2, pal.rivet);
  }

  function drawExit(ctx, x, y, pal, open) {
    const pulse = Math.floor(s.clock * 4) % 2 === 0;
    fr(ctx, x, y, TILE, TILE, open ? pal.exitDoor : "#1b1113");
    fr(ctx, x + 2, y + 2, TILE - 4, TILE - 4, open ? (pulse ? pal.exitFrame : pal.floorEdge) : "#2a1c1c");
    fr(ctx, x + 4, y + 4, TILE - 8, 3, open ? pal.exitFrameHi : pal.exitLocked);
    fr(ctx, x + 4, y + 4, 3, TILE - 8, open ? pal.exitFrameHi : pal.exitLocked);
    fr(ctx, x + TILE - 7, y + 4, 3, TILE - 8, open ? pal.exitFrameHi : pal.exitLocked);
    fr(ctx, x + 6, y + 8, TILE - 12, TILE - 10, open ? pal.exitDoor : "#160d0e");
    if (open) {
      const c = pulse ? pal.exitArrow : pal.accent;
      fr(ctx, x + 11, y + 10, 2, 8, c);
      fr(ctx, x + 9, y + 12, 6, 2, c);
      fr(ctx, x + 8, y + 14, 8, 2, c);
      fr(ctx, x + 10, y + 16, 4, 2, c);
    } else {
      // chained/locked door
      fr(ctx, x + 6, y + 15, TILE - 12, 2, pal.exitLocked);
      fr(ctx, x + 7, y + 9, 2, TILE - 12, pal.exitLocked);
      fr(ctx, x + 13, y + 9, 2, TILE - 12, pal.exitLocked);
      fr(ctx, x + 10, y + 13, 4, 5, pal.exitArrow);
      fr(ctx, x + 11, y + 14, 2, 2, "#3a2410");
    }
  }

  function drawPickup(ctx, pk) {
    const def = PICKUP_DEFS[pk.type];
    if (!def) return;
    const bob = Math.sin(pk.bob * 4 + pk.cx) * 2;
    const x = Math.round(pk.x);
    const y = Math.round(pk.y + bob - 2);
    const pulse = Math.floor(s.clock * 6) % 2 === 0;
    ctx.globalAlpha = 0.28;
    fr(ctx, x - 8, y - 8, 16, 16, def.color);
    ctx.globalAlpha = 1;
    fr(ctx, x - 7, y - 6, 14, 12, "#10151b");
    fr(ctx, x - 6, y - 5, 12, 10, def.color);
    fr(ctx, x - 4, y - 4, 8, 2, pulse ? "#ffffff" : "#fff3c4");
    txt(ctx, def.short, x, y - 4, "#14181e", 8, "center", true);
    fr(ctx, x - 8, y, 2, 2, def.color);
    fr(ctx, x + 6, y, 2, 2, def.color);
  }

  function drawCharge(ctx, ch) {
    const c = cellCenter(ch.cx, ch.cy);
    const x = Math.round(c.x);
    const y = Math.round(c.y);
    const urgency = clamp(1 - ch.fuse / ch.maxFuse, 0, 1);
    const blinkRate = 6 + urgency * 18;
    const on = Math.floor(s.clock * blinkRate) % 2 === 0;
    fr(ctx, x - 8, y + 6, 16, 3, "rgba(0,0,0,0.4)");
    fr(ctx, x - 8, y - 6, 16, 12, "#14171d");
    fr(ctx, x - 6, y - 8, 12, 16, "#14171d");
    fr(ctx, x - 6, y - 7, 12, 4, "#2c3442");
    fr(ctx, x - 8, y - 4, 3, 7, "#2c3442");
    fr(ctx, x - 5, y - 6, 4, 2, "#4a5568");
    fr(ctx, x - 2, y - 11, 4, 4, "#8fa3b8");
    fr(ctx, x + 1, y - 14, 3, 3, on ? "#ffdd55" : "#ff5a4d");
    if (on) fr(ctx, x + 2, y - 13, 1, 1, "#ffffff");
    fr(ctx, x - 1, y - 1, 3, 3, on ? "#ff5a4d" : "#7a2a2a");
    // Fuse progress pips
    const pips = 3;
    for (let i = 0; i < pips; i += 1) {
      const lit = urgency * pips > i;
      fr(ctx, x - 4 + i * 3, y + 3, 2, 2, lit ? "#ffdd55" : "#3a4250");
    }
  }

  function drawBlast(ctx, b, pal) {
    const x = GRID_X + b.cx * TILE;
    const y = GRID_Y + b.cy * TILE;
    const frac = Math.max(0, b.life / b.maxLife);
    const tick = Math.floor(s.clock * 24 + b.seed) % 3;
    fr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, frac > 0.5 ? pal.furnace : "#c9442a");
    const inset = 3 + (tick % 2);
    fr(ctx, x + inset, y + inset, TILE - inset * 2, TILE - inset * 2, "#ffb347");
    fr(ctx, x + 7, y + 7, TILE - 14, TILE - 14, tick === 0 ? "#fff3b0" : "#ffe27a");
    fr(ctx, x + 2, y + 2, 3, 3, "#8a2a1a");
    fr(ctx, x + TILE - 5, y + TILE - 5, 3, 3, "#8a2a1a");
  }

  function drawSparkySprite(ctx, cx, cy, scale, dir, t, opts = {}) {
    const sc = scale;
    const bob = opts.bob ?? 0;
    const x = Math.round(cx);
    const y = Math.round(cy + bob);
    const r = (dx, dy, w, h, color) => {
      fr(ctx, x + dx * sc, y + dy * sc, w * sc, h * sc, color);
    };
    // shadow
    ctx.globalAlpha = 0.34;
    r(-8, 9, 16, 3, "#000000");
    ctx.globalAlpha = 1;
    // treads / feet
    r(-6, 5, 5, 4, "#20262f");
    r(1, 5, 5, 4, "#20262f");
    r(-5, 6, 3, 1, "#5a6875");
    r(2, 6, 3, 1, "#5a6875");
    r(-6, 8, 5, 1, "#3b4550");
    r(1, 8, 5, 1, "#3b4550");
    // arms
    r(-8, -2, 2, 5, "#76828f");
    r(6, -2, 2, 5, "#76828f");
    r(-8, 2, 2, 2, "#ff8a3d");
    r(6, 2, 2, 2, "#ff8a3d");
    // body
    r(-6, -5, 12, 10, "#2f6f86");
    r(-6, -5, 12, 3, "#58b4c8");
    r(-6, 3, 12, 2, "#1d4452");
    r(-3, -2, 6, 5, "#ffcf5a");
    r(-1, -1, 2, 2, "#25303a");
    r(-5, 0, 2, 2, "#bfe8f2");
    r(3, 0, 2, 2, "#bfe8f2");
    // exhaust pipe / backpack
    r(5, -4, 2, 3, "#b87333");
    r(6, -5, 2, 2, "#e0a45a");
    // head
    r(-5, -12, 10, 7, "#3a4754");
    r(-4, -10, 8, 5, "#1a2129");
    const look = dir === 2 ? -1 : dir === 3 ? 1 : 0;
    const eyeY = dir === 0 ? -10 : dir === 1 ? -8 : -9;
    const blink = opts.blink ?? (Math.floor(t * 1.4) % 11 === 0);
    if (!blink) {
      r(-3 + look, eyeY, 2, 2, "#7ff6ff");
      r(1 + look, eyeY, 2, 2, "#7ff6ff");
      r(-3 + look, eyeY, 1, 1, "#eaffff");
      r(1 + look, eyeY, 1, 1, "#eaffff");
    } else {
      r(-3 + look, eyeY + 1, 2, 1, "#3d95a3");
      r(1 + look, eyeY + 1, 2, 1, "#3d95a3");
    }
    // hardhat
    r(-7, -14, 14, 2, "#ffcf5a");
    r(-5, -17, 10, 3, "#ffcf5a");
    r(-3, -17, 6, 1, "#ffe89a");
    r(-7, -13, 14, 1, "#c78f2a");
    r(-1, -16, 2, 3, "#fff7cc");
    // little head bolt
    r(4, -11, 1, 1, "#93a4b4");
  }

  function drawPlayer(ctx, pal) {
    const p = s.player;
    if (s.phase === "play" && p.invuln > 0 && Math.floor(s.clock * 18) % 2 === 0) return;
    const moving = s.phase === "play" && p.prog < 1;
    const bob = moving ? -1 : 0;
    if (s.effects.bootsTimer > 0 && moving) {
      const c = playerCellFromPixel();
      const bx = c.cx;
      const by = c.cy;
      void bx;
      void by;
      // cyan speed streaks behind Sparky
      ctx.globalAlpha = 0.65;
      const dx = p.tx >= p.cx ? -1 : 1;
      fr(ctx, p.px + dx * 11, p.py - 4, 5, 2, "#7dff9a");
      fr(ctx, p.px + dx * 12, p.py + 1, 4, 2, "#7dff9a");
      ctx.globalAlpha = 1;
    }
    drawSparkySprite(ctx, p.px, p.py, 1, p.dir, s.clock, { bob });

    if (s.effects.shieldCharges > 0) {
      const pulse = 0.45 + Math.abs(Math.sin(s.clock * 6)) * 0.25;
      ctx.globalAlpha = pulse;
      const x = Math.round(p.px);
      const y = Math.round(p.py + bob);
      fr(ctx, x - 11, y - 13, 22, 2, "#5ad1ff");
      fr(ctx, x - 11, y + 10, 22, 2, "#5ad1ff");
      fr(ctx, x - 12, y - 11, 2, 21, "#5ad1ff");
      fr(ctx, x + 10, y - 11, 2, 21, "#5ad1ff");
      fr(ctx, x - 8, y - 18, 6, 2, "#9be8ff");
      fr(ctx, x + 2, y + 13, 7, 2, "#9be8ff");
      ctx.globalAlpha = 1;
    }
    if (s.effects.x2Timer > 0) {
      const spark = Math.floor(s.clock * 8) % 2 === 0;
      if (spark) {
        fr(ctx, p.px + 8, p.py - 20, 2, 4, "#ff7ad9");
        fr(ctx, p.px + 7, p.py - 19, 4, 2, "#ff7ad9");
      }
    }
  }

  function drawBot(ctx, b, pal) {
    const x = Math.round(b.px);
    const y = Math.round(b.py);
    const scan = Math.floor(s.clock * 6 + b.cx) % 2 === 0;
    fr(ctx, x - 8, y + 7, 16, 3, "rgba(0,0,0,0.35)");
    // treads
    fr(ctx, x - 7, y + 4, 14, 5, "#222930");
    fr(ctx, x - 6, y + 5, 3, 2, "#4d5963");
    fr(ctx, x - 1, y + 5, 3, 2, "#4d5963");
    fr(ctx, x + 4, y + 5, 2, 2, "#4d5963");
    // body
    fr(ctx, x - 6, y - 4, 12, 9, "#6d7d88");
    fr(ctx, x - 6, y - 4, 12, 2, "#a7bac4");
    fr(ctx, x - 5, y + 1, 10, 2, "#3d4851");
    fr(ctx, x - 4, y - 2, 3, 3, pal.accent);
    // head dome
    fr(ctx, x - 4, y - 9, 8, 6, "#4a5661");
    fr(ctx, x - 3, y - 8, 6, 3, "#11171d");
    // eye lens
    const ex = x + (scan ? 0 : -1);
    fr(ctx, ex - 1, y - 7, 3, 2, "#ff5a4d");
    fr(ctx, ex, y - 7, 1, 1, "#ffe2a8");
    // antenna
    fr(ctx, x + 1, y - 12, 1, 3, "#8f9da8");
    fr(ctx, x, y - 13, 3, 1, pal.accent);
    // gun barrel in facing direction
    const fdx = b.faceDx || 0;
    const fdy = b.faceDy || 0;
    if (fdx !== 0) {
      fr(ctx, x + (fdx > 0 ? 6 : -11), y - 1, 5, 3, "#2b343c");
      if (b.flash > 0) fr(ctx, x + (fdx > 0 ? 11 : -14), y - 2, 3, 5, "#ffe27a");
    } else if (fdy !== 0) {
      fr(ctx, x - 1, y + (fdy > 0 ? 4 : -11), 3, 5, "#2b343c");
      if (b.flash > 0) fr(ctx, x - 2, y + (fdy > 0 ? 9 : -14), 5, 3, "#ffe27a");
    } else {
      fr(ctx, x + 5, y - 1, 4, 3, "#2b343c");
    }
  }

  function drawShot(ctx, shot) {
    const x = Math.round(shot.x);
    const y = Math.round(shot.y);
    fr(ctx, x - 2, y - 2, 4, 4, "#ff5a4d");
    fr(ctx, x - 1, y - 1, 2, 2, "#fff0a0");
    const tx = x - Math.round(shot.vx * 0.035);
    const ty = y - Math.round(shot.vy * 0.035);
    fr(ctx, tx - 1, ty - 1, 2, 2, "#ff9f43");
  }

  function drawBoss(ctx, pal, cfg) {
    const b = s.boss;
    if (!b || b.dead) return;
    const x = GRID_X + b.minX * TILE;
    const y = GRID_Y + b.minY * TILE;
    const w = TILE * 2;
    const h = TILE * 2;
    const pulse = Math.floor(s.clock * 5) % 2 === 0;
    const flash = b.hitFlash > 0 && Math.floor(s.clock * 30) % 2 === 0;

    // housing
    fr(ctx, x + 2, y + 2, w - 4, h - 4, "#2a1718");
    fr(ctx, x + 4, y + 4, w - 8, h - 8, "#4b2b2a");
    fr(ctx, x + 4, y + 4, w - 8, 4, pal.wallHi);
    fr(ctx, x + 4, y + h - 8, w - 8, 4, pal.wallLo);
    fr(ctx, x + 2, y + 8, 4, 12, pal.pipe);
    fr(ctx, x + w - 6, y + 8, 4, 12, pal.pipe);
    fr(ctx, x + 2, y + h - 18, 4, 10, pal.pipeHi);
    fr(ctx, x + w - 6, y + h - 18, 4, 10, pal.pipeHi);

    // core cavity
    const cx = x + w / 2;
    const cy = y + h / 2;
    fr(ctx, cx - 14, cy - 12, 28, 24, "#140b0c");
    fr(ctx, cx - 12, cy - 10, 24, 20, "#2a1010");

    if (b.exposed) {
      const r = pulse ? 9 : 7;
      fr(ctx, cx - r - 4, cy - r - 2, (r + 4) * 2, (r + 2) * 2, "#ff7a3d");
      fr(ctx, cx - r, cy - r, r * 2, r * 2, "#ffe27a");
      fr(ctx, cx - 4, cy - 4, 8, 8, "#fffbe6");
      fr(ctx, cx - 1, cy - 12, 2, 24, "#fff2a8");
      fr(ctx, cx - 12, cy - 1, 24, 2, "#fff2a8");
    } else {
      const r = pulse ? 8 : 6;
      fr(ctx, cx - r, cy - r, r * 2, r * 2, "#ff5a2a");
      fr(ctx, cx - r + 3, cy - r + 3, r * 2 - 6, r * 2 - 6, "#ffb347");
      fr(ctx, cx - 2, cy - 2, 4, 4, "#fff0a0");
    }
    if (flash) {
      ctx.globalAlpha = 0.55;
      fr(ctx, x + 4, y + 4, w - 8, h - 8, "#ffffff");
      ctx.globalAlpha = 1;
    }

    // shield bubble
    if (!b.exposed && b.shield > 0) {
      const a = 0.35 + Math.abs(Math.sin(s.clock * 4)) * 0.25;
      ctx.globalAlpha = a;
      fr(ctx, x, y + 2, w, 3, "#5ad1ff");
      fr(ctx, x, y + h - 5, w, 3, "#5ad1ff");
      fr(ctx, x + 1, y, 3, h, "#5ad1ff");
      fr(ctx, x + w - 4, y, 3, h, "#5ad1ff");
      fr(ctx, x + 8, y - 2, 8, 2, "#b9f3ff");
      fr(ctx, x + w - 14, y - 2, 8, 2, "#b9f3ff");
      ctx.globalAlpha = 1;
    }

    // boss HP bar floating above
    const bx = x + 2;
    const by = y - 12;
    fr(ctx, bx, by, w - 4, 5, "#1a0f10");
    const hpW = Math.round(((w - 8) * b.hp) / b.maxHp);
    for (let i = 0; i < hpW; i += 3) {
      fr(ctx, bx + 2 + i, by + 2, Math.min(3, hpW - i), 2, b.exposed ? "#ffe27a" : "#ff5a2a");
    }
    // shield bar (stays readable at high cycles)
    if (!b.exposed) {
      const barW = w - 8;
      const fill = Math.round((barW * b.shield) / Math.max(1, b.maxShield));
      fr(ctx, bx + 2, by + 6, barW, 2, "#3a2a2a");
      fr(ctx, bx + 2, by + 6, fill, 2, "#5ad1ff");
    } else {
      fr(ctx, bx + 2, by + 6, w - 8, 2, "rgba(255,226,122,0.5)");
    }
    if (b.phaseCount > 1) {
      for (let i = 0; i < b.phaseCount; i += 1) {
        fr(ctx, bx + 2 + i * 9, by + 10, 6, 2, i <= b.phase ? "#ffe27a" : "#3a2a3a");
      }
    }
    void cfg;
  }

  function drawBossAttackWarnings(ctx) {
    for (const atk of s.bossAttacks) {
      if (atk.t >= atk.warn) continue;
      const x = GRID_X + atk.cx * TILE;
      const y = GRID_Y + atk.cy * TILE;
      const blink = Math.floor(s.clock * 14) % 2 === 0;
      const c = blink ? "#ff7a3d" : "#ffe27a";
      fr(ctx, x + 2, y + 2, TILE - 4, 2, c);
      fr(ctx, x + 2, y + TILE - 4, TILE - 4, 2, c);
      fr(ctx, x + 2, y + 2, 2, TILE - 4, c);
      fr(ctx, x + TILE - 4, y + 2, 2, TILE - 4, c);
      fr(ctx, x + 11, y + 9, 2, 5, c);
      fr(ctx, x + 11, y + 15, 2, 2, c);
    }
  }

  function drawBossAttackBursts(ctx) {
    for (const atk of s.bossAttacks) {
      if (atk.t < atk.warn) continue;
      const x = GRID_X + atk.cx * TILE;
      const y = GRID_Y + atk.cy * TILE;
      const wob = Math.floor(s.clock * 22) % 3;
      fr(ctx, x + 1, y + 1, TILE - 2, TILE - 2, "#ff5a2a");
      fr(ctx, x + 4, y + 3 + wob, TILE - 8, TILE - 6, "#ffb347");
      fr(ctx, x + 8, y + 7, 8, TILE - 14, "#fff7d6");
    }
  }

  function drawHazardFloaters(ctx) {
    // unused placeholder; hazard animations are tile-based
  }

  function drawParticles(ctx) {
    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0.15, Math.min(1, p.life / p.maxLife));
      fr(ctx, p.x, p.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function drawFreed(ctx) {
    for (const f of s.freed) {
      const a = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = a;
      const x = Math.round(f.x);
      const y = Math.round(f.y);
      fr(ctx, x - 5, y - 8, 10, 3, "#3a6ba8");
      fr(ctx, x - 4, y - 5, 8, 7, "#ffd9ad");
      fr(ctx, x - 3, y - 3, 2, 2, "#2a1d14");
      fr(ctx, x + 1, y - 3, 2, 2, "#2a1d14");
      fr(ctx, x - 2, y + 1, 4, 1, "#8a3b2a");
      fr(ctx, x - 6, y + 2, 12, 5, "#4a7a54");
      // waving arm
      const wave = Math.floor(s.clock * 8) % 2 === 0;
      fr(ctx, x + 6, y - (wave ? 4 : 0), 2, 5, "#ffd9ad");
      ctx.globalAlpha = 1;
    }
  }

  function drawFloaters(ctx) {
    for (const f of s.floaters) {
      const a = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = a;
      txt(ctx, f.text, f.x, f.y, "#0a0c10", 8, "center", true);
      txt(ctx, f.text, f.x, f.y - 1, f.color, 8, "center", true);
      ctx.globalAlpha = 1;
    }
  }

  function drawHud(ctx, pal, cfg) {
    fr(ctx, 0, 0, W, 24, pal.hudBg);
    fr(ctx, 0, 23, W, 1, pal.hudLine);
    // Lives: hardhat icons
    for (let i = 0; i < 3; i += 1) {
      const lx = 5 + i * 11;
      const on = i < s.lives;
      fr(ctx, lx, 10, 8, 3, on ? "#ffcf5a" : "#3a4250");
      fr(ctx, lx + 1, 7, 6, 3, on ? "#ffcf5a" : "#3a4250");
      fr(ctx, lx + 2, 13, 4, 3, on ? "#ffe0b0" : "#2a323e");
      if (on) fr(ctx, lx + 3, 8, 2, 1, "#fff7cc");
    }

    // Stage name / status
    const title = cfg.stageName.toUpperCase();
    txt(ctx, title, 42, 3, pal.hudText, 8, "left", true);
    if (s.cycle > 1) {
      txt(ctx, `CYCLE ${s.cycle}`, 122, 4, pal.hudText, 7, "left", true);
    }
    let status = `CRATES ${s.cratesCleared}/${s.cratesTotal}`;
    if (s.boss) {
      const b = s.boss;
      const bn = (b.name || "CORE").toUpperCase();
      const pTag = b.phaseCount > 1 ? ` P${b.phase + 1}/${b.phaseCount}` : "";
      if (b.dead) status = `${bn} OFFLINE - EXIT ${s.exitOpen ? "OPEN" : "SEALED"}`;
      else if (b.exposed) status = `${bn}${pTag} ${b.hp}/${b.maxHp} EXPOSED ${Math.ceil(b.exposeTimer)}s`;
      else status = `${bn}${pTag} ${b.hp}/${b.maxHp} SHIELD ${b.shield}/${b.maxShield}`;
    } else if (s.relaysTotal > 0 && !s.gatesOpen) {
      status = `CRATES ${s.cratesCleared}/${s.cratesTotal} RELAYS ${s.relaysDone}/${s.relaysTotal}`;
    } else if (s.bots.length > 0) {
      status = `CRATES ${s.cratesCleared}/${s.cratesTotal} SENTRIES ${s.bots.length}`;
    } else {
      status = `CRATES ${s.cratesCleared}/${s.cratesTotal} CREW ${s.levelWorkersFreed}/${s.cagesTotal}`;
    }
    txt(ctx, status, 42, 12, pal.accent, 7, "left", true);

    // Score
    txt(ctx, String(Math.floor(s.score)).padStart(7, "0"), W - 5, 3, pal.accent, 11, "right", true);

    // Active effect chips along the second HUD line, right-aligned.
    const parts = [];
    if (s.effects.radius > 0) parts.push({ t: `R+${s.effects.radius}`, c: PICKUP_DEFS.radius.color });
    if (s.effects.maxCharges > BASE_MAX_CHARGES) {
      parts.push({ t: `F+${s.effects.maxCharges - BASE_MAX_CHARGES}`, c: PICKUP_DEFS.fuse.color });
    }
    if (s.effects.shieldCharges > 0) parts.push({ t: `SH${s.effects.shieldCharges}`, c: PICKUP_DEFS.shield.color });
    if (s.effects.bootsTimer > 0) {
      parts.push({ t: `SPD${Math.ceil(s.effects.bootsTimer)}`, c: PICKUP_DEFS.boots.color });
    }
    if (s.effects.x2Timer > 0) {
      parts.push({ t: `X2 ${Math.ceil(s.effects.x2Timer)}`, c: PICKUP_DEFS.x2.color });
    }
    if (s.effects.magnetTimer > 0) {
      parts.push({ t: `MAG${Math.ceil(s.effects.magnetTimer)}`, c: PICKUP_DEFS.magnet.color });
    }
    let rx = W - 5;
    for (let i = parts.length - 1; i >= 0; i -= 1) {
      const part = parts[i];
      const w = part.t.length * 5 + 5;
      rx -= w;
      txt(ctx, part.t, rx + 2, 12, part.c, 7, "left", true);
      rx -= 2;
    }
  }

  function drawFooterHint(ctx, pal, cfg) {
    fr(ctx, 0, 228, W, 12, "rgba(4,7,10,0.72)");
    txt(ctx, cfg.hint, W / 2, 230, pal.hudDim, 7, "center", true);
  }

  function drawToast(ctx) {
    if (s.flash <= 0) return;
    ctx.globalAlpha = Math.min(1, s.flash * 2.4);
    fr(ctx, 46, 28, 228, 15, "rgba(7,10,14,0.88)");
    fr(ctx, 46, 28, 228, 1, "#ffcf5a");
    txt(ctx, s.flashText, W / 2, 31, "#ffe27a", 8, "center", true);
    ctx.globalAlpha = 1;
  }

  function drawBanner(ctx, pal, cfg) {
    if (s.mode !== "playing") return;
    if (s.phase !== "intro") return;
    const x = 24;
    const y = 64;
    const w = 272;
    const h = 110;
    ctx.globalAlpha = 0.93;
    fr(ctx, x, y, w, h, "#070b10");
    ctx.globalAlpha = 1;
    fr(ctx, x, y, w, 2, pal.accent);
    fr(ctx, x, y + h - 2, w, 2, pal.accent);
    fr(ctx, x, y, 2, h, pal.accent);
    fr(ctx, x + w - 2, y, 2, h, pal.accent);

    txt(ctx, cfg.kicker, W / 2, y + 8, pal.accent, 8, "center", true);
    txt(ctx, cfg.stageName.toUpperCase(), W / 2, y + 20, pal.hudText, 15, "center", true);
    if (s.cycle > 1) {
      txt(ctx, `CYCLE ${s.cycle}`, W / 2, y + 38, pal.accentDim, 6, "center", true);
    }
    const lines = cfg.introLines || [];
    for (let i = 0; i < lines.length; i += 1) {
      txt(ctx, lines[i], W / 2, y + 47 + i * 11, pal.hudText, 7, "center", true);
    }
    const controls =
      cfg.world >= 2
        ? "D-PAD MOVE   A CHARGE   B DETONATE"
        : "D-PAD MOVE   A PLACE CHARGE";
    txt(ctx, controls, W / 2, y + 80, pal.accent, 7, "center", true);
    if (s.phaseAge >= INTRO_SKIP_DELAY) {
      txt(ctx, "A / B SKIP", W / 2, y + 94, pal.hudDim, 6, "center", true);
    }
  }

  function drawBeatCard(ctx, pal, cfg) {
    const beat = s.beat;
    if (!beat) return;
    if (beat.kind === "respawn" || beat.kind === "defeat") {
      const final = beat.kind === "defeat";
      const pulse = 0.5 + 0.5 * Math.sin(beat.age * 14);
      const accent = final ? "#ff6a5a" : "#ffb066";
      const wash = 0.1 + pulse * 0.12;
      ctx.globalAlpha = wash;
      fr(ctx, 0, 24, W, H - 24, final ? "#ff3028" : "#ff7a3d");
      ctx.globalAlpha = 1;
      // deterministic expanding sparks / debris around the hit point
      const sx = Math.round(beat.px ?? 160);
      const sy = Math.round(beat.py ?? 120);
      const sparkCols = ["#ffe27a", "#ff8a6a", "#ff5a4a", "#fff2c8"];
      for (let i = 0; i < 18; i += 1) {
        const a = i * 2.399 + 0.4;
        const d = 6 + ((beat.age * (70 + (i % 4) * 22) + i * 9) % 38);
        const px = sx + Math.cos(a) * d;
        const py = sy + Math.sin(a) * d * 0.8;
        if (px > 4 && px < W - 4 && py > 26 && py < H - 4) {
          fr(ctx, px, py, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2, sparkCols[i % sparkCols.length]);
        }
      }
      const ringR = 6 + Math.floor((beat.age * 80) % 26);
      fr(ctx, sx - ringR, sy - 1, ringR * 2, 2, "rgba(255,220,150,0.45)");
      fr(ctx, sx - 1, sy - ringR, 2, ringR * 2, "rgba(255,220,150,0.45)");
      // readable callout card (playfield stays visible around it)
      const cardX = 26;
      const cardY = 66;
      const cardW = 268;
      const cardH = 110;
      fr(ctx, cardX, cardY, cardW, cardH, "rgba(10,12,18,0.94)");
      fr(ctx, cardX, cardY, cardW, 2, accent);
      fr(ctx, cardX, cardY + cardH - 2, cardW, 2, accent);
      fr(ctx, cardX + 2, cardY + 2, 2, cardH - 4, "#2a3542");
      fr(ctx, cardX + cardW - 4, cardY + 2, 2, cardH - 4, "#2a3542");
      txt(ctx, final ? "SPARKY SCRAPPED!" : "SPARKY DOWN!", W / 2, cardY + 8, accent, 14, "center", true);
      txt(
        ctx,
        `STAGE ${cfg.world}-${cfg.stage} ${cfg.stageName.toUpperCase()}`,
        W / 2,
        cardY + 27,
        pal.hudText,
        7,
        "center",
        true
      );
      txt(ctx, `CAUSE: ${beat.cause}`, W / 2, cardY + 42, "#ffd9d0", 7, "center", true);
      txt(
        ctx,
        final
          ? "NO LIVES LEFT - FINAL DEFEAT"
          : `${beat.lives} ${beat.lives === 1 ? "LIFE" : "LIVES"} LEFT - REBOOTING SPARKY...`,
        W / 2,
        cardY + 56,
        accent,
        8,
        "center",
        true
      );
      const prog = clamp(beat.timer / beat.duration, 0, 1);
      fr(ctx, W / 2 - 82, cardY + 76, 164, 5, "#1c2430");
      fr(ctx, W / 2 - 82, cardY + 76, Math.round(164 * prog), 5, accent);
      txt(
        ctx,
        final ? `${cfg.worldName} GOES DARK...` : "EMERGENCY REBOOT...",
        W / 2,
        cardY + 90,
        accent,
        6,
        "center",
        true
      );
      return;
    }
    if (beat.kind === "clear" || beat.kind === "world") {
      const isWorld = beat.kind === "world";
      const accent = isWorld ? pal.exitFrameHi : pal.accent;
      ctx.globalAlpha = 0.5;
      fr(ctx, 0, 24, W, H - 24, "#04080c");
      ctx.globalAlpha = 1;
      const x = 18;
      const y = 46;
      const w = 284;
      const h = 146;
      fr(ctx, x, y, w, h, "rgba(9,13,20,0.94)");
      fr(ctx, x, y, w, 2, accent);
      fr(ctx, x, y + h - 2, w, 2, accent);
      fr(ctx, x, y, 2, h, accent);
      fr(ctx, x + w - 2, y, 2, h, accent);
      const kicker = isWorld
        ? `WORLD ${beat.world} CLEAR${beat.cycle > 1 ? `  ·  CYCLE ${beat.cycle}` : ""}`
        : `STAGE ${beat.world}-${beat.stage} CLEAR${beat.cycle > 1 ? `  ·  CYCLE ${beat.cycle}` : ""}`;
      txt(ctx, kicker, W / 2, y + 8, accent, 8, "center", true);
      txt(ctx, beat.stageName.toUpperCase(), W / 2, y + 20, pal.hudText, 14, "center", true);
      fr(ctx, W / 2 - 86, y + 38, 172, 1, pal.hudLine);
      txt(ctx, beat.story, W / 2, y + 44, "#e8f0f4", 7, "center", true);
      if (isWorld) {
        const desc = beat.nextWorld
          ? `${beat.worldName} SAFE - THE WAY OPENS INTO ${beat.nextWorld}`
          : "";
        if (desc) txt(ctx, desc, W / 2, y + 55, pal.exitFrameHi, 6, "center", true);
      }
      txt(
        ctx,
        `SCORE ${String(beat.stats.score).padStart(7, "0")}   +${beat.clearBonus} BONUS`,
        W / 2,
        y + 66,
        pal.accent,
        8,
        "center",
        true
      );
      txt(
        ctx,
        `CREW THIS STAGE ${beat.stats.levelWorkers}/${beat.stats.cagesTotal}  TOTAL ${beat.stats.workers}  TIME ${beat.stats.time}s`,
        W / 2,
        y + 79,
        pal.hudText,
        6,
        "center",
        true
      );
      txt(ctx, beat.nextLabel, W / 2, y + 93, pal.exitFrameHi, 7, "center", true);
      const prog = clamp(beat.timer / beat.duration, 0, 1);
      fr(ctx, W / 2 - 88, y + 111, 176, 5, "#1c2430");
      fr(ctx, W / 2 - 88, y + 111, Math.round(176 * prog), 5, accent);
      const canSkip = beat.age >= beat.skipDelay;
      txt(ctx, canSkip ? "A / B SKIP" : "HOLD...", W / 2, y + 121, canSkip ? pal.accent : pal.hudDim, 6, "center", true);
      return;
    }
    if (beat.kind === "complete") {
      ctx.globalAlpha = 0.55;
      fr(ctx, 0, 24, W, H - 24, "#0a0612");
      ctx.globalAlpha = 1;
      const pulse = 0.5 + 0.5 * Math.sin(beat.age * 3.4);
      const glowR = 54 + Math.floor(pulse * 20);
      ctx.globalAlpha = 0.12;
      fr(ctx, W / 2 - glowR, 120 - glowR, glowR * 2, glowR * 2, "#ff7ad9");
      fr(ctx, W / 2 - glowR + 16, 120 - glowR + 16, glowR * 2 - 32, glowR * 2 - 32, "#ffe27a");
      ctx.globalAlpha = 1;
      // deterministic rising embers
      for (let i = 0; i < 20; i += 1) {
        const t = (beat.age * (0.32 + (i % 4) * 0.08) + i * 0.117) % 1;
        const ex = 22 + Math.floor((i * 53 + beat.age * 8) % 276);
        const ey = 202 - Math.floor(t * 152);
        const sz = i % 3 === 0 ? 3 : 2;
        fr(ctx, ex, ey, sz, sz, i % 3 === 0 ? "#ffe27a" : i % 3 === 1 ? "#ff8a6a" : "#ffd0ec");
      }
      const x = 18;
      const y = 36;
      const w = 284;
      const h = 172;
      fr(ctx, x, y, w, h, "rgba(12,8,20,0.95)");
      fr(ctx, x, y, w, 2, "#ffd06a");
      fr(ctx, x, y + h - 2, w, 2, pal.accent);
      fr(ctx, x + 2, y + 2, 2, h - 4, "#4a2a46");
      fr(ctx, x + w - 4, y + 2, 2, h - 4, "#4a2a46");
      const heading = beat.maxCycle
        ? `CYCLE ${beat.cycle} MASTERED`
        : beat.cycle > 1
          ? `CYCLE ${beat.cycle} COMPLETE`
          : "CAMPAIGN COMPLETE";
      txt(ctx, heading, W / 2, y + 8, "#ffe27a", 15, "center", true);
      txt(
        ctx,
        `IRON MONARCH OFFLINE  ·  ${beat.rewardName} CLAIMED`,
        W / 2,
        y + 27,
        pal.accent,
        7,
        "center",
        true
      );
      fr(ctx, W / 2 - 100, y + 39, 200, 1, "#4a2a46");
      txt(
        ctx,
        "The Iron Monarch falls. Sparky claims the Spire Heart and",
        W / 2,
        y + 45,
        "#e8eef5",
        7,
        "center",
        true
      );
      txt(
        ctx,
        "all four factory worlds wake to dawn as the freed crews ride home.",
        W / 2,
        y + 56,
        "#e8eef5",
        7,
        "center",
        true
      );
      txt(
        ctx,
        `REWARD: ${beat.rewardName}  +${beat.rewardBonus}  |  CLEAR BONUS +${beat.clearBonus}`,
        W / 2,
        y + 69,
        pal.accent,
        6,
        "center",
        true
      );
      fr(ctx, W / 2 - 100, y + 81, 200, 1, "#3a2a3a");
      txt(
        ctx,
        `SCORE ${String(beat.stats.score).padStart(7, "0")}  CREW ${beat.stats.workers}  TIME ${beat.stats.time}s  LIVES ${beat.stats.lives}`,
        W / 2,
        y + 86,
        "#c8fdff",
        7,
        "center",
        true
      );
      txt(
        ctx,
        `CRATES ${beat.stats.crates}  SENTRIES ${beat.stats.bots}  POWER-UPS ${beat.stats.pickups}`,
        W / 2,
        y + 98,
        "#c8fdff",
        7,
        "center",
        true
      );
      const nextC = beat.nextCycle;
      const nextT = cycleTuning(nextC);
      if (beat.maxCycle) {
        txt(ctx, "MAX CYCLE REACHED - THE FACTORY STANDS TEMPERED", W / 2, y + 115, "#ffe27a", 7, "center", true);
      } else {
        txt(
          ctx,
          `NEXT: CYCLE ${nextC} - STRONGER MACHINES, FULLER BONUSES`,
          W / 2,
          y + 115,
          "#ffe27a",
          7,
          "center",
          true
        );
        txt(
          ctx,
          `MACHINERY x${fmtMul(nextT.enemyHpMul)}  PRESSURE x${fmtMul(nextT.pressureMul)}  SCORE x${fmtMul(nextT.scoreMul)}`,
          W / 2,
          y + 127,
          "#9fdfe8",
          6,
          "center",
          true
        );
      }
      const prog = clamp(beat.timer / beat.duration, 0, 1);
      fr(ctx, W / 2 - 100, y + 143, 200, 5, "#241c2c");
      fr(ctx, W / 2 - 100, y + 143, Math.round(200 * prog), 5, pal.accent);
      const canSkip = beat.age >= beat.skipDelay;
      txt(
        ctx,
        canSkip ? "A / B SKIP" : "ENDING...",
        W / 2,
        y + 153,
        canSkip ? "#ffe27a" : pal.hudDim,
        7,
        "center",
        true
      );
    }
  }

  function drawEnding(ctx, pal) {
    if (s.mode !== "won") return;
    ctx.globalAlpha = 0.88;
    fr(ctx, 0, 24, W, H - 24, "#05080c");
    ctx.globalAlpha = 1;
    const x = 16;
    const y = 34;
    const w = 288;
    const h = 186;
    fr(ctx, x, y, w, h, "#0b1118");
    fr(ctx, x, y, w, 2, pal.exitFrameHi);
    fr(ctx, x, y + h - 2, w, 2, pal.exitFrameHi);
    fr(ctx, x, y, 2, h, pal.exitFrameHi);
    fr(ctx, x + w - 2, y, 2, h, pal.exitFrameHi);

    const nextC = nextCycle(s.cycle);
    const nextT = cycleTuning(nextC);
    const heading = s.cycle > 1 ? `CYCLE ${s.cycle} CLEARED!` : "ALL FOUR FACTORY WORLDS FREE!";
    txt(ctx, heading, W / 2, y + 8, pal.exitFrameHi, 14, "center", true);
    txt(ctx, "IRON MONARCH FALLS - SPIRE HEART RESTORED", W / 2, y + 27, pal.accent, 7, "center", true);
    txt(ctx, "The Iron Monarch falls and the Spire Heart restarts.", W / 2, y + 42, pal.hudText, 7, "center", true);
    txt(ctx, "Brassworks, Deepforge, Gearworks and Spire wake to dawn", W / 2, y + 53, pal.hudText, 7, "center", true);
    txt(ctx, "as Sparky and the freed crews ride the lifts home together.", W / 2, y + 64, pal.hudText, 7, "center", true);

    txt(
      ctx,
      `SCORE ${String(Math.floor(s.score)).padStart(7, "0")}   CREW ${s.totals.workers}   TIME ${Math.floor(s.time)}s`,
      W / 2,
      y + 82,
      pal.accent,
      8,
      "center",
      true
    );
    txt(
      ctx,
      `CRATES ${s.totals.crates}   SENTRIES ${s.totals.bots}   POWER-UPS ${s.totals.pickups}`,
      W / 2,
      y + 94,
      pal.hudDim,
      7,
      "center",
      true
    );
    const nextLine =
      s.cycle >= 99
        ? "CYCLE 99 MASTERED - THE FACTORY STANDS TEMPERED"
        : `CYCLE ${s.cycle} COMPLETE  |  NEXT: CYCLE ${nextC}`;
    txt(ctx, nextLine, W / 2, y + 110, pal.exitFrameHi, 8, "center", true);
    if (s.cycle < 99) {
      txt(
        ctx,
        `NEXT CYCLE ${nextC}: MACHINERY x${fmtMul(nextT.enemyHpMul)}  PRESSURE x${fmtMul(nextT.pressureMul)}  SCORE x${fmtMul(nextT.scoreMul)}`,
        W / 2,
        y + 122,
        pal.accent,
        6,
        "center",
        true
      );
    }

    // Celebratory Sparky + freed worker pixel vignette
    drawSparkySprite(ctx, 54, y + 158, 2, 1, 0, { bob: Math.floor(s.clock * 2) % 2, blink: false });
    const wx = 262;
    const wy = y + 158;
    fr(ctx, wx - 9, wy - 10, 18, 5, "#3a6ba8");
    fr(ctx, wx - 7, wy - 5, 14, 11, "#ffd9ad");
    fr(ctx, wx - 4, wy - 2, 3, 3, "#2a1d14");
    fr(ctx, wx + 2, wy - 2, 3, 3, "#2a1d14");
    fr(ctx, wx - 3, wy + 4, 6, 2, "#8a3b2a");
    fr(ctx, wx - 11, wy + 6, 22, 8, "#4a7a54");
    const wave = Math.floor(s.clock * 8) % 2 === 0;
    fr(ctx, wx + 10, wy - (wave ? 4 : 0), 4, 9, "#ffd9ad");

    txt(ctx, "THANK YOU FOR PLAYING", W / 2, y + h - 14, pal.hudDim, 7, "center", true);
  }

  function drawGameOver(ctx, pal, cfg) {
    if (s.mode !== "over") return;
    ctx.globalAlpha = 0.86;
    fr(ctx, 0, 24, W, H - 24, "#12070a");
    ctx.globalAlpha = 1;
    const x = 26;
    const y = 50;
    const w = 268;
    const h = 148;
    fr(ctx, x, y, w, h, "#160d10");
    fr(ctx, x, y, w, 2, pal.exitLocked);
    fr(ctx, x, y + h - 2, w, 2, pal.exitLocked);
    fr(ctx, x, y, 2, h, pal.exitLocked);
    fr(ctx, x + w - 2, y, 2, h, pal.exitLocked);

    txt(ctx, "SPARKY SCRAPPED!", W / 2, y + 10, "#ff8475", 15, "center", true);
    txt(
      ctx,
      `${cfg.worldName} STAYS SEALED... FOR NOW`,
      W / 2,
      y + 30,
      pal.hudText,
      7,
      "center",
      true
    );
    txt(ctx, "TIP: back off blast rays, read hazard warnings, blast", W / 2, y + 46, pal.hudDim, 7, "center", true);
    txt(ctx, "relays to open gates, and use B to snap charges early.", W / 2, y + 57, pal.hudDim, 7, "center", true);
    txt(
      ctx,
      `STAGE ${cfg.world}-${cfg.stage} ${cfg.stageName.toUpperCase()}  ${s.cycle > 1 ? `CYCLE ${s.cycle}  ` : ""}SCORE ${String(Math.floor(s.score)).padStart(7, "0")}`,
      W / 2,
      y + 78,
      pal.accent,
      8,
      "center",
      true
    );
    txt(
      ctx,
      `CREW ${s.totals.workers}  LIVES ${s.lives}  TIME ${Math.floor(s.time)}s`,
      W / 2,
      y + 92,
      pal.hudDim,
      7,
      "center",
      true
    );
    const blink = Math.floor(s.clock * 3) % 2 === 0;
    txt(ctx, "PRESS A / START TO RETRY", W / 2, y + 118, blink ? pal.exitFrameHi : pal.hudDim, 9, "center", true);
  }

  function drawTitle(ctx) {
    const t = s.titleTime;
    // Backdrop
    fr(ctx, 0, 0, W, H, "#0b1218");
    fr(ctx, 0, 0, W, 70, "#0d171f");
    for (let i = 0; i < 8; i += 1) {
      fr(ctx, 0, 6 + i * 8, W, 1, i % 2 === 0 ? "#111f29" : "#0f1a23");
    }
    // distant girders
    for (let i = 0; i < 6; i += 1) {
      const gx = 14 + i * 58;
      fr(ctx, gx, 0, 4, 132, "#13222c");
      fr(ctx, gx, 62, 4, 3, "#1c303c");
    }
    // top tags
    txt(ctx, "THE BRASSWORKS", 8, 6, "#5ba2a4", 7, "left", true);
    txt(ctx, "ORIGINAL CARTRIDGE", W - 8, 6, "#4d7f83", 7, "right", true);

    // Logo with extrusion
    const logoY = 17 + Math.round(Math.sin(t * 1.8) * 1);
    txt(ctx, "FUSE FACTORY", W / 2 + 3, logoY + 4, "#2b120b", 31, "center", true);
    txt(ctx, "FUSE FACTORY", W / 2 + 2, logoY + 3, "#6e2e12", 31, "center", true);
    txt(ctx, "FUSE FACTORY", W / 2 + 1, logoY + 2, "#b4541c", 31, "center", true);
    txt(ctx, "FUSE FACTORY", W / 2, logoY, "#ffc247", 31, "center", true);
    // highlight cap
    ctx.globalAlpha = 0.35;
    txt(ctx, "FUSE FACTORY", W / 2, logoY - 1, "#fff2b8", 31, "center", true);
    ctx.globalAlpha = 1;

    // Animated sparks around logo
    for (let i = 0; i < 6; i += 1) {
      const phase = (t * 1.2 + i * 0.73) % 1;
      const sx = 20 + ((i * 53) % 280);
      const sy = 20 + Math.floor((i * 29) % 40) - Math.floor(phase * 10);
      if ((i + Math.floor(t * 6)) % 3 === 0) {
        fr(ctx, sx, sy, 2, 2, i % 2 === 0 ? "#ffe27a" : "#ff9f43");
      }
    }

    // Subtitle
    txt(ctx, "SPARKY & THE BRASSWORKS", W / 2, 54, "#7fe3d4", 10, "center", true);
    fr(ctx, 84, 66, 152, 1, "#2e6d70");
    fr(ctx, 94, 65, 24, 2, "#7fe3d4");
    fr(ctx, 202, 65, 24, 2, "#7fe3d4");

    // Scene band
    const sy = 72;
    fr(ctx, 0, sy, W, 58, "#0e1a20");
    fr(ctx, 0, sy, W, 2, "#1b2f37");
    fr(ctx, 0, sy + 56, W, 2, "#081014");
    // pipes
    fr(ctx, 14, sy + 8, W - 28, 4, "#3a4a4c");
    fr(ctx, 14, sy + 8, W - 28, 1, "#718585");
    for (let i = 0; i < 9; i += 1) {
      fr(ctx, 26 + i * 32, sy + 6, 6, 8, "#7a5a2c");
      fr(ctx, 27 + i * 32, sy + 7, 2, 6, "#c79b4e");
    }
    // big background furnace arch
    const fx = 128;
    const fy = sy + 14;
    fr(ctx, fx - 4, fy, 72, 42, "#202b2d");
    fr(ctx, fx, fy + 4, 64, 38, "#2f3d3e");
    fr(ctx, fx + 5, fy + 9, 54, 33, "#0f1719");
    const glow = 0.78 + Math.abs(Math.sin(t * 3.2)) * 0.22;
    ctx.globalAlpha = glow;
    fr(ctx, fx + 10, fy + 14, 44, 28, "#b8411a");
    fr(ctx, fx + 15, fy + 19, 34, 23, "#ff7a3d");
    fr(ctx, fx + 20, fy + 24, 24, 18, "#ffd25a");
    fr(ctx, fx + 25, fy + 28, 14, 14, "#fff5c4");
    ctx.globalAlpha = 1;
    // furnace bars
    for (let i = 0; i < 4; i += 1) fr(ctx, fx + 14 + i * 10, fy + 14, 2, 28, "#202b2d");
    fr(ctx, fx + 10, fy + 28, 44, 2, "#202b2d");

    // Smoke puffs above furnace
    for (let i = 0; i < 4; i += 1) {
      const p = (t * 0.45 + i * 0.25) % 1;
      const pxx = 158 + Math.round(Math.sin((p + i) * 5) * 7);
      const pyy = sy + 12 - Math.floor(p * 12);
      ctx.globalAlpha = (1 - p) * 0.55;
      fr(ctx, pxx - 5, pyy - 3, 10, 5, "#a9c3c9");
      fr(ctx, pxx - 2, pyy - 5, 5, 2, "#cfe2e5");
      ctx.globalAlpha = 1;
    }

    // Conveyor belt strip
    fr(ctx, 0, sy + 48, W, 8, "#1a2328");
    fr(ctx, 0, sy + 48, W, 1, "#40565e");
    const beltOff = Math.floor((t * 26) % 24);
    for (let i = -1; i < 15; i += 1) {
      const bx = i * 24 + beltOff;
      fr(ctx, bx + 4, sy + 50, 3, 4, "#73939a");
      fr(ctx, bx + 7, sy + 51, 2, 2, "#73939a");
    }
    // moving crates/bolts on conveyor
    for (let i = 0; i < 3; i += 1) {
      const cx = ((i * 118 + 38 + Math.floor(t * 14)) % 340) - 10;
      if (cx > 200 || cx < 100) {
        fr(ctx, cx, sy + 41, 10, 8, "#8a5328");
        fr(ctx, cx + 1, sy + 42, 8, 3, "#d98b3d");
        fr(ctx, cx + 4, sy + 42, 2, 6, "#ffd98a");
      }
    }

    // Sparky hero (left) with a big lit charge
    drawSparkySprite(ctx, 54, sy + 30 + Math.round(Math.sin(t * 2.2) * 1), 1.85, 3, t, {
      bob: 0,
      blink: Math.floor(t * 1.7) % 7 === 0,
    });
    // big charge beside Sparky
    const chx = 92;
    const chy = sy + 38;
    fr(ctx, chx - 8, chy - 6, 16, 12, "#14171d");
    fr(ctx, chx - 6, chy - 8, 12, 16, "#14171d");
    fr(ctx, chx - 6, chy - 7, 12, 4, "#384252");
    fr(ctx, chx - 2, chy - 11, 4, 4, "#8fa3b8");
    fr(ctx, chx + 1, chy - 14, 3, 3, Math.floor(t * 14) % 2 === 0 ? "#ffdd55" : "#ff5a4d");
    fr(ctx, chx - 1, chy - 1, 3, 3, Math.floor(t * 10) % 2 === 0 ? "#ff5a4d" : "#7a2a2a");

    // Trapped workers behind cage (right)
    const gx = 232;
    const gy = sy + 12;
    fr(ctx, gx, gy, 64, 36, "#171e22");
    fr(ctx, gx + 2, gy + 2, 60, 32, "#101619");
    drawWorkerHead(ctx, gx + 10, gy + 5);
    drawWorkerHead(ctx, gx + 34, gy + 9);
    for (let i = 4; i < 62; i += 10) {
      fr(ctx, gx + i, gy + 1, 2, 34, "#93a7b1");
      fr(ctx, gx + i, gy + 1, 1, 34, "#d3e0e5");
    }
    fr(ctx, gx, gy, 64, 2, "#c0d0d8");
    fr(ctx, gx, gy + 34, 64, 2, "#4d5b61");
    fr(ctx, gx + 28, gy + 16, 8, 8, "#ffcf5a");
    fr(ctx, gx + 30, gy + 18, 4, 3, "#5a3a12");
    // little freed sign / arrow pointing out
    const blink2 = Math.floor(t * 3) % 2 === 0;
    if (blink2) {
      fr(ctx, gx + 66, gy + 8, 8, 2, "#9dffb0");
      fr(ctx, gx + 72, gy + 6, 2, 6, "#9dffb0");
    }

    // Story lines
    for (let i = 0; i < TITLE_STORY.length; i += 1) {
      txt(ctx, TITLE_STORY[i], W / 2, 133 + i * 9, "#cfe0e3", 7, "center", true);
    }

    // Controls / tier selector box
    const tc = titleCycleNow();
    const tt = cycleTuning(tc);
    const selectedTierKey = s.titleTier;
    const selectedTier = tierForKey(selectedTierKey) || TIERS[0];
    const selectedLocked = !isTierUnlocked(selectedTierKey, s.progress);
    const selectedStart = startCycleForTier(selectedTierKey);
    const selectedLabel = tierLabelForCycle(selectedStart);
    fr(ctx, 18, 161, 284, 40, "#0a1218");
    fr(ctx, 18, 161, 284, 1, "#2b5e62");
    fr(ctx, 18, 200, 284, 1, "#2b5e62");
    txt(ctx, "D-PAD MOVE  ·  A PLACE CHARGE  ·  B DETONATE", W / 2, 163, "#ffe27a", 6, "center", true);
    txt(
      ctx,
      selectedLocked
        ? `TIER ${selectedTier.name}  LOCKED - CLEAR PREVIOUS TIER`
        : `TIER ${selectedLabel}  ·  CYCLE ${tc}  ·  LEFT / RIGHT`,
      W / 2,
      171,
      selectedLocked ? "#ff8a7a" : "#7fe3d4",
      5,
      "center",
      true
    );
    for (let i = 0; i < TIERS.length; i += 1) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, s.progress);
      const cleared = s.progress.cleared.includes(key);
      const selected = key === selectedTierKey;
      const cx = 20 + i * 70;
      const cy = 178;
      const cw = 66;
      const ch = 21;
      const fill = selected
        ? unlocked
          ? "#382a12"
          : "#2a1418"
        : unlocked
          ? "#101820"
          : "#140c10";
      const border = selected
        ? unlocked
          ? "#ffe27a"
          : "#ff8a7a"
        : unlocked
          ? "#2f4254"
          : "#4a2a33";
      fr(ctx, cx, cy, cw, ch, fill);
      fr(ctx, cx, cy, cw, 1, border);
      fr(ctx, cx, cy + ch - 1, cw, 1, border);
      fr(ctx, cx, cy, 1, ch, selected ? border : fill);
      fr(ctx, cx + cw - 1, cy, 1, ch, selected ? border : fill);
      const nameColor = !unlocked
        ? "#7a5a62"
        : selected
          ? "#ffe27a"
          : "#cfe0e3";
      txt(ctx, tier.name, cx + cw / 2, cy + 2, nameColor, 7, "center", true);
      let sub = "";
      let subColor = "#7f96aa";
      if (!unlocked) {
        sub = "LOCKED";
        subColor = "#a35a62";
      } else if (key === "ascend") {
        const best = s.progress.highestAscend;
        const next = ascendStartCycle(s.progress);
        sub = best > 0 ? `BEST ${best}  NEXT ${next}` : `NEXT ${next}`;
        subColor = selected ? "#ffe27a" : "#7fe3d4";
      } else {
        sub = cleared ? "***" : "---";
        subColor = cleared ? "#ffd166" : "#5b7f83";
      }
      txt(ctx, sub, cx + cw / 2, cy + 12, subColor, 5, "center", true);
    }
    if (tc > 1) {
      txt(
        ctx,
        `MACHINERY x${fmtMul(tt.enemyHpMul)}  PRESSURE x${fmtMul(tt.pressureMul)}  SCORE x${fmtMul(tt.scoreMul)}`,
        W / 2,
        197,
        "#9fdfe8",
        5,
        "center",
        true
      );
    } else {
      txt(ctx, "12 STAGES  ·  4 WORLDS  ·  3 LIVES  ·  6 POWER-UPS", W / 2, 197, "#7fe3d4", 5, "center", true);
    }

    // Press start prompt or Continue/New Run menu
    const on = Math.floor(t * 2.2) % 2 === 0;
    if (s.titleCheckpoint) {
      const cpCfg = LEVELS[clamp(s.titleCheckpoint.level, 1, LEVEL_COUNT) - 1];
      const cpCycle = normalizeCycle(s.titleCheckpoint.cycle, 1);
      const contSel = s.titleChoice === "continue";
      fr(ctx, 24, 204, 134, 14, contSel ? "#382a12" : "#101820");
      fr(ctx, 24, 204, 134, 1, contSel ? "#ffe27a" : "#2f4254");
      fr(ctx, 164, 204, 132, 14, !contSel ? "#382a12" : "#101820");
      fr(ctx, 164, 204, 132, 1, !contSel ? "#ffe27a" : "#2f4254");
      const contLabel =
        cpCycle > 1
          ? `CONTINUE ${cpCfg.world}-${cpCfg.stage} ${tierLabelForCycle(cpCycle)}`
          : `CONTINUE ${cpCfg.world}-${cpCfg.stage} ${cpCfg.stageName.toUpperCase()}`;
      txt(ctx, contLabel, 91, 208, contSel ? "#ffe27a" : "#7f96aa", 6, "center", true);
      txt(ctx, "NEW RUN", 230, 208, !contSel ? "#ffe27a" : "#7f96aa", 7, "center", true);
      txt(ctx, "A / START CONFIRM  |  UP / DOWN TOGGLE", W / 2, 222, on ? "#ffe27a" : "#ffc247", 6, "center", true);
    } else {
      fr(ctx, 82, 203, 156, 20, on ? "#ffc247" : "#2a2012");
      fr(ctx, 82, 203, 156, 2, "#fff2b8");
      fr(ctx, 82, 221, 156, 2, "#7a4d16");
      fr(ctx, 82, 203, 2, 20, "#fff2b8");
      fr(ctx, 236, 203, 2, 20, "#7a4d16");
      txt(ctx, "PRESS A / START", W / 2, 208, on ? "#241308" : "#ffc247", 11, "center", true);
    }

    txt(ctx, "SPARKY  ·  BRASSWORKS > DEEPFORGE > GEARWORKS > IRON SPIRE", W / 2, 230, "#5b7f83", 6, "center", true);
  }

  function render(ctx, alpha) {
    void alpha;
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    if (s.mode === "title") {
      drawTitle(ctx);
      return;
    }

    const cfg = currentLevel();
    const pal = cfg.palette;
    fr(ctx, 0, 0, W, H, pal.bg);

    // subtle side pipes / level glow in the 4px margins
    fr(ctx, 0, 24, 4, H - 24, pal.floorEdge);
    fr(ctx, W - 4, 24, 4, H - 24, pal.floorEdge);
    if (cfg.boss && s.boss && !s.boss.dead) {
      const g = 0.12 + Math.abs(Math.sin(s.clock * 3)) * 0.1;
      ctx.globalAlpha = g;
      fr(ctx, 0, 24, W, H - 24, pal.furnace);
      ctx.globalAlpha = 1;
    }

    let shakeX = 0;
    let shakeY = 0;
    if (s.shakeTimer > 0) {
      const ratio = clamp(s.shakeTimer / Math.max(0.01, s.shakeDuration), 0, 1);
      const amp = Math.max(1, Math.round(4 * ratio));
      shakeX = Math.round(Math.sin(s.clock * 92) * amp);
      shakeY = Math.round(Math.cos(s.clock * 71) * amp * 0.6);
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);

    // Floor / walls / objects
    for (let r = 0; r < ROWS; r += 1) {
      for (let c = 0; c < COLS; c += 1) {
        const x = GRID_X + c * TILE;
        const y = GRID_Y + r * TILE;
        const b = baseAt(c, r);
        if (b === "#") {
          drawWall(ctx, x, y, c, r, pal, cfg);
          continue;
        }
        if (b === "E") {
          drawFloor(ctx, x, y, c, r, pal);
          drawExit(ctx, x, y, pal, s.exitOpen);
          continue;
        }
        if (b === "g") {
          drawGate(ctx, x, y, pal);
        } else if (DIR_VEC[b]) {
          drawBelt(ctx, x, y, b, pal);
        } else if (b === "s" || b === "f" || b === "p" || b === "e" || b === "z") {
          drawFloor(ctx, x, y, c, r, pal);
          drawHazard(ctx, x, y, c, r, b, pal);
        } else {
          drawFloor(ctx, x, y, c, r, pal);
        }
        const o = objAt(c, r);
        if (o === "crate") drawCrate(ctx, x, y, pal);
        else if (o === "cage") drawCage(ctx, x, y);
        else if (o === "relay") drawRelay(ctx, x, y, pal);
      }
    }

    // Grid frame
    ctx.strokeStyle = pal.hudLine;
    ctx.strokeRect(4.5, 24.5, W - 8, H - 24);
    ctx.globalAlpha = 1;

    // Boss telegraphs on the floor
    drawBossAttackWarnings(ctx);

    // Pickups / coins on the floor
    for (const pk of s.pickups) drawPickup(ctx, pk);
    for (const coin of s.coins) {
      const x = Math.round(coin.x);
      const y = Math.round(coin.y);
      const spin = Math.floor(s.clock * 8 + coin.x) % 2 === 0;
      fr(ctx, x - 3, y - 3, spin ? 6 : 4, 6, "#ffcf5a");
      fr(ctx, x - 1, y - 1, 2, 2, "#8a5a16");
      fr(ctx, x - 3, y - 3, 1, 1, "#fff2b8");
    }

    // Charges
    for (const ch of s.charges) drawCharge(ctx, ch);

    // Bots
    for (const b of s.bots) drawBot(ctx, b, pal);

    // Boss
    drawBoss(ctx, pal, cfg);

    // Player
    if (s.player) drawPlayer(ctx, pal);

    // Sentry shots
    for (const shot of s.shots) drawShot(ctx, shot);

    // Particles + freed workers
    drawParticles(ctx);
    drawFreed(ctx);

    // Active furnace attack bursts + blasts above characters
    drawBossAttackBursts(ctx);
    for (const b of s.blasts) drawBlast(ctx, b, pal);

    // Floating score pops
    drawFloaters(ctx);
    ctx.restore();

    // Impact flash wash (keeps playfield visible)
    if (s.impactFlash > 0) {
      const a = clamp(s.impactFlash / IMPACT_FLASH_TIME, 0, 1);
      ctx.globalAlpha = a * 0.22;
      fr(ctx, 0, 24, W, H - 24, "#fff2d0");
      ctx.globalAlpha = a * 0.16;
      fr(ctx, 0, 24, W, H - 24, "#ff5a3d");
      ctx.globalAlpha = 1;
    }

    // HUD / hints
    drawHud(ctx, pal, cfg);
    drawFooterHint(ctx, pal, cfg);
    drawToast(ctx);

    // Intro banner, transition beats, endings
    if (s.phase === "intro") drawBanner(ctx, pal, cfg);
    if (s.beat) drawBeatCard(ctx, pal, cfg);
    drawEnding(ctx, pal);
    drawGameOver(ctx, pal, cfg);

    drawHazardFloaters(ctx);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.globalAlpha = 1;
  }

  // ---------- State ----------

  function getLabel() {
    if (s.mode === "title") {
      if (s.titleCheckpoint && s.titleChoice === "continue") {
        const cpCfg = LEVELS[clamp(s.titleCheckpoint.level, 1, LEVEL_COUNT) - 1];
        const cpC = normalizeCycle(s.titleCheckpoint.cycle, 1);
        return `CONTINUE ${cpCfg.world}-${cpCfg.stage}${cpC > 1 ? ` C${cpC}` : ""}`;
      }
      return "STAGE 1-1/12";
    }
    if (s.mode === "won") {
      return s.cycle > 1 ? `CAMPAIGN COMPLETE CYCLE ${s.cycle}` : "ALL FOUR WORLDS FREE";
    }
    if (s.mode === "over") return "SPARKY SCRAPPED";
    if (s.phase === "respawn") return `SPARKY DOWN - ${s.lives} ${s.lives === 1 ? "LIFE" : "LIVES"} LEFT`;
    if (s.phase === "defeat") return "SPARKY SCRAPPED";
    const cfg = currentLevel();
    let label;
    if (s.boss) {
      const b = s.boss;
      const bn = (b.name || "CORE").toUpperCase();
      const pTag = b.phaseCount > 1 ? ` P${b.phase + 1}/${b.phaseCount}` : "";
      if (b.dead) label = `${bn} OFFLINE - EXIT ${s.exitOpen ? "OPEN" : "SEALED"}`;
      else if (b.exposed) label = `${bn}${pTag} ${b.hp}/${b.maxHp} EXPOSED`;
      else label = `${bn}${pTag} ${b.hp}/${b.maxHp} SHIELD ${b.shield}/${b.maxShield}`;
    } else if (s.phase === "clear" || s.phase === "complete") {
      label = `${cfg.stageName.toUpperCase()} CLEAR`;
    } else {
      label = `${cfg.short} CRATES ${s.cratesCleared}/${s.cratesTotal} CREW ${s.levelWorkersFreed}/${s.cagesTotal}`;
      if (s.relaysTotal > 0 && !s.gatesOpen) {
        label = `${cfg.short} RELAYS ${s.relaysDone}/${s.relaysTotal} CRATES ${s.cratesCleared}/${s.cratesTotal}`;
      } else if (s.bots.length > 0) label = `${cfg.short} CRATES ${s.cratesCleared}/${s.cratesTotal} SENTRIES ${s.bots.length}`;
    }
    if (s.cycle > 1) label += ` CYCLE ${s.cycle}`;
    return label;
  }

  function getState() {
    let displayLevel = s.level;
    if (s.mode === "title") {
      displayLevel =
        s.titleCheckpoint && s.titleChoice === "continue" ? s.titleCheckpoint.level : 1;
    }
    displayLevel = clamp(displayLevel, 1, LEVEL_COUNT);
    const cfg = LEVELS[displayLevel - 1] || LEVELS[0];
    const displayCycle = s.mode === "title" ? titleCycleNow() : s.cycle;
    const tierKey = tierKeyForCycle(displayCycle);
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: displayLevel,
      levels: LEVEL_COUNT,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      cycle: displayCycle,
      tier: tierKey,
      tierKey,
      tierLabel: tierLabelForCycle(displayCycle),
      lives: s.lives,
      time: Math.floor(s.time),
      label: getLabel(),
      message: s.message || "",
    };
  }

  function getCheckpoint() {
    if (s.mode === "title") {
      return s.titleCheckpoint ? cloneCheckpoint(s.titleCheckpoint) : null;
    }
    if (s.mode === "won") {
      const first = LEVELS[0];
      return {
        v: CHECKPOINT_VERSION,
        seed: Number.isFinite(Number(s.runSeed)) ? Math.floor(Number(s.runSeed)) >>> 0 : 1,
        level: 1,
        world: first.world,
        stage: first.stage,
        cycle: nextCycle(s.cycle),
        score: 0,
        lives: 3,
        time: 0,
        workers: 0,
        crates: 0,
        bots: 0,
        pickups: 0,
        coins: 0,
      };
    }
    if (!s.stageCheckpoint) return null;
    return cloneCheckpoint(s.stageCheckpoint);
  }

  reset(seed, { checkpoint, progress });
  return {
    reset(newSeed = 1, options = {}) {
      reset(newSeed, options);
    },
    startRun() {
      startRun();
    },
    update(input, dt) {
      update(input, dt);
    },
    render(ctx, alpha) {
      render(ctx, alpha);
    },
    getState() {
      return getState();
    },
    getCheckpoint() {
      return getCheckpoint();
    },
  };
}
