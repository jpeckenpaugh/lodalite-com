// LDL-012 Deep Excavation — miner Flint beneath Undermine.
// A three-stratum dig-and-drain adventure:
//   1. Topsoil Tunnels  — gentle springs, six amber ore veins, two valves.
//   2. Crystal Seam     — faster flood, cave bats and crabs, falling ceiling rock.
//   3. Flooded Vault    — four valves, elite creatures, and the Guardian Core
//                         sealing the exit until the core is cracked.
// D-pad moves and digs through dirt. A swings the pick: it turns adjacent
// valves, drives off adjacent cave creatures, cracks the core, or digs an
// adjacent dirt/ore tile. Bonuses: Drill Speed, Lantern Reveal, Flood Shield,
// Extra Life and Score x2. Three lives; water, creatures, rocks and the core
// shockwave cost a life and respawn Flint at the shaft mouth. Timer per level.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 20;
const COLS = 16;
const ROWS = 12;
const TILE_W = 20;
const TILE_H = 18;
const OY = HUD_H;
const START = { x: 1, y: 1 };
const LEVEL_COUNT = 3;
const START_LIVES = 3;
const MAX_LIVES = 6;
const MOVE_TIME = 0.105;
const SPEED_MOVE_FACTOR = 0.62;
const BUFFER_TIME = 0.22;
const INVULN_TIME = 1.6;
const ROCK_WARN = 0.62;
const ROCK_FALL = 0.24;

const ENDING_MESSAGE =
  "Flint cracks the Guardian Core, hauls the vault's last ore into the lift, and rises into daylight. The guild bells ring across Undermine — the Deep Excavation is complete!";

// ---------------------------------------------------------------------------
// Original 5x7 pixel lettering for the title logo.
// ---------------------------------------------------------------------------

const GLYPHS = {
  D: ["1111.", "1...1", "1...1", "1...1", "1...1", "1...1", "1111."],
  E: ["11111", "1....", "1....", "1111.", "1....", "1....", "11111"],
  P: ["1111.", "1...1", "1...1", "1111.", "1....", "1....", "1...."],
  X: ["1...1", "1...1", ".1.1.", "..1..", ".1.1.", "1...1", "1...1"],
  C: [".1111", "1....", "1....", "1....", "1....", "1....", ".1111"],
  A: [".111.", "1...1", "1...1", "11111", "1...1", "1...1", "1...1"],
  V: ["1...1", "1...1", "1...1", "1...1", "1...1", ".1.1.", "..1.."],
  T: ["11111", "..1..", "..1..", "..1..", "..1..", "..1..", "..1.."],
  I: ["11111", "..1..", "..1..", "..1..", "..1..", "..1..", "11111"],
  O: [".111.", "1...1", "1...1", "1...1", "1...1", "1...1", ".111."],
  N: ["1...1", "11..1", "11..1", "1.1.1", "1..11", "1..11", "1...1"],
};

function drawPixelLogo(ctx, word, centerX, y, scale, main, hi, shadow) {
  const gap = scale;
  const wordW = word.length * 5 * scale + (word.length - 1) * gap;
  const startX = Math.round(centerX - wordW / 2);
  for (let pass = 0; pass < 2; pass++) {
    const off = pass === 0 ? 2 : 0;
    for (let i = 0; i < word.length; i++) {
      const glyph = GLYPHS[word[i]];
      if (!glyph) continue;
      const gx = startX + i * (5 * scale + gap) + off;
      for (let r = 0; r < glyph.length; r++) {
        const row = glyph[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] !== "1") continue;
          const color = pass === 0 ? shadow : r <= 1 ? hi : main;
          rect(ctx, gx + c * scale, y + r * scale + off, scale, scale, color);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Original pixel art sprites.
// ---------------------------------------------------------------------------

const SPR_MINER = [
  "....YYYY....",
  "...YYYYYY...",
  "..YYyYYyYY..",
  "..ssssssss..",
  "..sesssses..",
  "..ssssssss..",
  "....ssss....",
  "...bBBBBb...",
  "..bBBBBBBb..",
  "..bBLBBLBb..",
  "..bbBBBBbb..",
  "...BBBBBB...",
  "...pp..pp...",
  "..ppp..ppp..",
];
const PAL_MINER = {
  Y: "#f2c94c",
  y: "#b98b2a",
  s: "#eab98d",
  e: "#1a1410",
  B: "#2f6fb0",
  b: "#1f4a7a",
  L: "#8fd4ff",
  p: "#4a3220",
};

const BAT_SPR = [
  ".b.......b.",
  "bBb.....bBb",
  "bBBb...bBBb",
  ".bBBb.bBBb.",
  "..bBBBBBb..",
  "..BBrBrBB..",
  "...BBBBB...",
  "....b.b....",
];
const CRAB_SPR = [
  "b.........b",
  ".b.......b.",
  "..BBBBBBB..",
  ".BBrBBBrBB.",
  "BBBBBBBBBBB",
  ".BbBBBBBbB.",
  "..b.b.b.b..",
];

const SPR_SPEED = [
  ".....cc....",
  "....cWWc...",
  "...cWWc....",
  "..cWWcc....",
  "..cWWWWWc..",
  "....cWWc...",
  "...cWWc....",
  "..cWWc.....",
  "..cWc......",
  ".cWc.......",
  ".cc........",
];
const SPR_LANTERN = [
  "....yyy....",
  "...y...y...",
  "..yYYYYyy..",
  ".yYWWWWWYy.",
  ".yYWWWWWYy.",
  ".yYWWWWWYy.",
  ".yYWWWWWYy.",
  "..yYYYYYy..",
  "...yyyyy...",
  "...wwwww...",
  "...........",
];
const SPR_SHIELD = [
  "....ccc....",
  "..ccCCCcc..",
  ".cCCWWWCCc.",
  ".cCCWWWCCc.",
  ".cCCCCCCCc.",
  ".cCCCCCCCc.",
  "..cCCCCCc..",
  "...cCCCc...",
  "....ccc....",
  "...c...c...",
  "...........",
];
const SPR_LIFE = [
  "..rr...rr..",
  ".rRRr.rRRr.",
  "rRRRRrRRRRr",
  "rRRRRRRRRRr",
  "rRRRRRRRRRr",
  ".rRRRRRRRr.",
  "..rRRRRRr..",
  "...rRRRr...",
  "....rRr....",
  ".....r.....",
  "...........",
];

const PICKUP_COLORS = {
  speed: { c: "#2c9cff", W: "#d6f4ff", glow: "#8fe3ff", label: "DRILL SPEED!" },
  lantern: { y: "#b98b2a", Y: "#ffd447", W: "#fff6c2", w: "#6b4a1e", glow: "#ffe27a", label: "LANTERN REVEAL!" },
  shield: { c: "#1f8f9c", C: "#5ff2c8", W: "#e6fff8", glow: "#7ef2d0", label: "FLOOD SHIELD!" },
  life: { r: "#c23b5a", R: "#ff7a9c", glow: "#ff9bc2", label: "EXTRA LIFE!" },
  x2: { glow: "#f5a6ff", label: "SCORE x2!" },
};

const PICKUP_SPRITES = {
  speed: [SPR_SPEED, { c: "#2c9cff", W: "#d6f4ff" }],
  lantern: [SPR_LANTERN, { y: "#b98b2a", Y: "#ffd447", W: "#fff6c2", w: "#6b4a1e" }],
  shield: [SPR_SHIELD, { c: "#1f8f9c", C: "#5ff2c8", W: "#e6fff8" }],
  life: [SPR_LIFE, { r: "#c23b5a", R: "#ff7a9c" }],
};

// ---------------------------------------------------------------------------
// Three strata with original maps, palettes and hazards.
// ---------------------------------------------------------------------------

const LEVELS = [
  {
    name: "TOPSOIL TUNNELS",
    style: "topsoil",
    story: "Flint enters the Undermine. Six amber ore veins hide beneath Topsoil Tunnels — dig them out and keep the spring floods off your boots.",
    bannerTitle: "STRATUM 1 · TOPSOIL TUNNELS",
    bannerLines: [
      "Six amber ore veins. Two valves, two drains, gentle springs.",
      "Dig every ore, then ride the lift at the far corner.",
    ],
    time: 75,
    ore: 6,
    oreScore: 100,
    clearBonus: 250,
    waterRadius: 3,
    spreadInterval: 0.8,
    recedeInterval: 0.11,
    drainInterval: 0.24,
    map: [
      "================",
      "=....===========",
      "=.#O#########O#=",
      "=.######O######=",
      "=...######.####=",
      "=#########VS###=",
      "=####.O####..##=",
      "=###SV#####.#D#=",
      "=###..#########=",
      "=#O#..##D######=",
      "=#########O###E=",
      "================",
    ],
    springs: [
      { x: 11, y: 5, valve: { x: 10, y: 5 }, offset: 0.55 },
      { x: 4, y: 7, valve: { x: 5, y: 7 }, offset: 0.85 },
    ],
    drains: [{ x: 13, y: 7 }, { x: 8, y: 9 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 2, y: 4, type: "lantern" },
      { x: 5, y: 6, type: "shield" },
    ],
    enemies: [],
    rocks: [],
    boss: null,
    waterColors: [
      { bright: "#2f9be0", deep: "#1b5f9c", wave: "#9fe4ff", mid: "#63c4f2" },
      { bright: "#2d86d6", deep: "#1a548f", wave: "#8ad7ff", mid: "#56b5e8" },
    ],
    pal: {
      bg: "#0e0b09",
      hudBg: "#170f12",
      hudLine: "#40262f",
      hudBright: "#6b3e4e",
      text: "#e6dcc8",
      dim: "#9c8a7a",
      accent: "#ffd447",
      danger: "#ff8a6b",
      good: "#5fd38a",
      dirt: "#5b3d28",
      dirtTop: "#7a5438",
      dirtBot: "#432b1b",
      dirtSide: "#4a3020",
      dirtSpeck: "#9c7148",
      dirtDark: "#3a2418",
      floor: "#18130f",
      floorTop: "#261d16",
      floorBot: "#100c09",
      floorCrack: "#231a13",
      bedrock: "#3a3d3f",
      bedrockTop: "#5a5e60",
      bedrockBot: "#24272a",
      bedrockEdge: "#6b7072",
      oreA: "#ffe27a",
      oreB: "#ffd447",
      oreC: "#d4911f",
      oreD: "#a86a16",
      oreGlow: "#fff1a8",
      springFrame: "#3d3932",
      springRim: "#6b6458",
      springDark: "#1a1714",
      valveOn: "#58c27a",
      valveOnHi: "#a6f0b8",
      valveOff: "#b85a4e",
      valveOffHi: "#f0a69c",
      valveHub: "#f2d16b",
      drainFrame: "#252a31",
      drainInner: "#0c0f13",
      drainGrate: "#7d8794",
      drainWet: "#1d3f59",
      exitReady: "#5fd38a",
      exitReadyHi: "#d6ffe2",
      exitDark: "#102019",
      exitLock: "#c9963f",
      exitLockHi: "#e8c27a",
      bossA: "#ff8a5c",
      bossB: "#ffd166",
      bossGlow: "#fff1a8",
      bossDark: "#3a1a12",
      bossDanger: "#ff5f5f",
      rock: "#7a6a58",
      rockDark: "#3f352c",
      rockHi: "#b8a68f",
      trim: "#281a13",
    },
  },
  {
    name: "CRYSTAL SEAM",
    style: "crystal",
    story: "Deeper in, the Crystal Seam hums with gems, loose ceiling rock and cave vermin. The springs climb faster here — turn the valves and watch the ceiling.",
    bannerTitle: "STRATUM 2 · CRYSTAL SEAM",
    bannerLines: [
      "Eight gem-ore seams. Faster flood, three valves, cave bats and crabs.",
      "Loose rock cracks above the tunnels — don't stand under the dust.",
    ],
    time: 85,
    ore: 8,
    oreScore: 110,
    clearBonus: 450,
    waterRadius: 4,
    spreadInterval: 0.58,
    recedeInterval: 0.09,
    drainInterval: 0.22,
    map: [
      "================",
      "=....###...###.=",
      "=.O#..#O#.#O#..=",
      "=#..##.VS.##..#=",
      "=.#O#..#.#O#.#.=",
      "=..##SV...##O##=",
      "=#..###.##.VS..=",
      "=#O#..D..#D#..#=",
      "=#..#.#.O.#..D#=",
      "=#..##..##..#..=",
      "=##..##..##...E=",
      "================",
    ],
    springs: [
      { x: 8, y: 3, valve: { x: 7, y: 3 }, offset: 0.95 },
      { x: 5, y: 5, valve: { x: 6, y: 5 }, offset: 1.35 },
      { x: 12, y: 6, valve: { x: 11, y: 6 }, offset: 1.75 },
    ],
    drains: [{ x: 6, y: 7 }, { x: 10, y: 7 }, { x: 13, y: 8 }],
    pickups: [
      { x: 4, y: 1, type: "life" },
      { x: 10, y: 1, type: "lantern" },
      { x: 6, y: 4, type: "speed" },
      { x: 5, y: 8, type: "shield" },
      { x: 12, y: 10, type: "x2" },
    ],
    enemies: [
      { x: 9, y: 3, type: "bat" },
      { x: 8, y: 5, type: "crab" },
      { x: 3, y: 10, type: "crab" },
    ],
    rocks: [
      { x: 9, y: 5 },
      { x: 7, y: 7 },
      { x: 10, y: 9 },
    ],
    boss: null,
    waterColors: [
      { bright: "#2bb8c9", deep: "#126273", wave: "#b8fbff", mid: "#63e0ea" },
      { bright: "#3a8fe8", deep: "#1b4c8c", wave: "#a9d6ff", mid: "#67b6f5" },
      { bright: "#7a6ff0", deep: "#352b82", wave: "#d0c4ff", mid: "#a08cf7" },
    ],
    pal: {
      bg: "#06141a",
      hudBg: "#07131a",
      hudLine: "#143a45",
      hudBright: "#2ba0b5",
      text: "#d6f4ff",
      dim: "#7da5b5",
      accent: "#67e8f9",
      danger: "#ff7a9c",
      good: "#5ff2c8",
      dirt: "#24404c",
      dirtTop: "#356573",
      dirtBot: "#152832",
      dirtSide: "#1d3540",
      dirtSpeck: "#6fb3c0",
      dirtDark: "#102029",
      floor: "#0b171e",
      floorTop: "#132832",
      floorBot: "#071016",
      floorCrack: "#1a333e",
      bedrock: "#1b2f3a",
      bedrockTop: "#2d4d5c",
      bedrockBot: "#0f1c24",
      bedrockEdge: "#4e8fa0",
      oreA: "#8ff5ff",
      oreB: "#5ce1e6",
      oreC: "#a78bfa",
      oreD: "#6d4dd8",
      oreGlow: "#ffffff",
      springFrame: "#263e4a",
      springRim: "#437a8c",
      springDark: "#0e1a22",
      valveOn: "#4dd7b0",
      valveOnHi: "#b0ffe8",
      valveOff: "#d45b8f",
      valveOffHi: "#ffb0d0",
      valveHub: "#ffe27a",
      drainFrame: "#24343f",
      drainInner: "#081016",
      drainGrate: "#7aa2b3",
      drainWet: "#174b5e",
      exitReady: "#5ff2c8",
      exitReadyHi: "#e0fff8",
      exitDark: "#0b2422",
      exitLock: "#5a8ea0",
      exitLockHi: "#a9d9e6",
      bossA: "#ff6b9d",
      bossB: "#67e8f9",
      bossGlow: "#e0ffff",
      bossDark: "#2a1230",
      bossDanger: "#ff5f7a",
      rock: "#5a7a88",
      rockDark: "#283d48",
      rockHi: "#a4c6d4",
      trim: "#0a1b22",
    },
  },
  {
    name: "FLOODED VAULT",
    style: "vault",
    story: "The ancient vault floods from four springs while the Guardian Core guards its treasure. Crack the core, shut the valves, haul ten ore and unseal the lift.",
    bannerTitle: "STRATUM 3 · FLOODED VAULT",
    bannerLines: [
      "Ten vault ore. Four valves. Elite bats and armored crabs.",
      "Crack the Guardian Core beside the vault — the lift stays sealed until it falls.",
    ],
    time: 110,
    ore: 10,
    oreScore: 120,
    clearBonus: 800,
    waterRadius: 4,
    spreadInterval: 0.48,
    recedeInterval: 0.085,
    drainInterval: 0.2,
    map: [
      "================",
      "=....#O#...#O..=",
      "=.O#..#VS#..#O#=",
      "=..#O#...#O#..#=",
      "=#..#SV...##.##=",
      "=.#.#...G..VS.#=",
      "=#...#...#.#...=",
      "=.##O##VS#O##D#=",
      "=#..OD...#.D..#=",
      "=..#O#..#.D#..#=",
      "=.#..#..#..#..E=",
      "================",
    ],
    springs: [
      { x: 8, y: 2, valve: { x: 7, y: 2 }, offset: 1.0 },
      { x: 5, y: 4, valve: { x: 6, y: 4 }, offset: 1.35 },
      { x: 12, y: 5, valve: { x: 11, y: 5 }, offset: 1.7 },
      { x: 8, y: 7, valve: { x: 7, y: 7 }, offset: 2.2 },
    ],
    drains: [{ x: 13, y: 7 }, { x: 5, y: 8 }, { x: 11, y: 8 }, { x: 10, y: 9 }],
    pickups: [
      { x: 13, y: 1, type: "lantern" },
      { x: 6, y: 6, type: "speed" },
      { x: 10, y: 8, type: "shield" },
      { x: 14, y: 6, type: "x2" },
      { x: 12, y: 10, type: "life" },
    ],
    enemies: [
      { x: 9, y: 1, type: "bat", elite: true },
      { x: 13, y: 6, type: "crab", elite: true },
      { x: 7, y: 10, type: "bat", elite: true },
    ],
    rocks: [
      { x: 7, y: 8 },
      { x: 9, y: 9 },
    ],
    boss: { x: 8, y: 5, hp: 3, interval: 2.5, warn: 0.82, range: 4 },
    waterColors: [
      { bright: "#2f8fe8", deep: "#173f7a", wave: "#b0d8ff", mid: "#5aa8f0" },
      { bright: "#7a6ff0", deep: "#352b82", wave: "#d0c4ff", mid: "#a08cf7" },
      { bright: "#2bb8c9", deep: "#126273", wave: "#b8fbff", mid: "#63e0ea" },
      { bright: "#3fc9a8", deep: "#166657", wave: "#b8ffe9", mid: "#6fe6c8" },
    ],
    pal: {
      bg: "#08121c",
      hudBg: "#081420",
      hudLine: "#1b3b55",
      hudBright: "#3f74a0",
      text: "#e6f0ff",
      dim: "#8aa4bd",
      accent: "#ffd166",
      danger: "#ff7a6b",
      good: "#5ef2a0",
      dirt: "#29384a",
      dirtTop: "#3f556d",
      dirtBot: "#17222f",
      dirtSide: "#1f2d3c",
      dirtSpeck: "#5d7d9a",
      dirtDark: "#111a24",
      floor: "#0b1420",
      floorTop: "#142438",
      floorBot: "#060d16",
      floorCrack: "#1b3048",
      bedrock: "#1d2a3b",
      bedrockTop: "#314966",
      bedrockBot: "#0d1724",
      bedrockEdge: "#c9a24a",
      oreA: "#b7ffda",
      oreB: "#5ef2a0",
      oreC: "#ffd166",
      oreD: "#d4911f",
      oreGlow: "#ffffff",
      springFrame: "#2a3a4c",
      springRim: "#547394",
      springDark: "#0c1420",
      valveOn: "#4ad6a0",
      valveOnHi: "#b6ffdf",
      valveOff: "#d46a5b",
      valveOffHi: "#ffb6a6",
      valveHub: "#ffd166",
      drainFrame: "#263548",
      drainInner: "#060c14",
      drainGrate: "#7690ac",
      drainWet: "#1b3a5c",
      exitReady: "#ffd166",
      exitReadyHi: "#fff6d0",
      exitDark: "#2a200c",
      exitLock: "#5d6f83",
      exitLockHi: "#9fb4c8",
      bossA: "#ff7043",
      bossB: "#ffd166",
      bossGlow: "#fff2b0",
      bossDark: "#3a1410",
      bossDanger: "#ff5f5f",
      rock: "#51657a",
      rockDark: "#253242",
      rockHi: "#9cb4c8",
      trim: "#0a1420",
    },
  },
];

const FAIL_MESSAGES = {
  flood: "The Undermine flood swept Flint out of the tunnels. The ore stays buried.",
  enemy: "Cave creatures drove Flint out of the Undermine. The shaft falls silent.",
  rock: "A falling ceiling rock ended Flint's shift in the Undermine.",
  boss: "The Guardian Core's shockwave sealed Flint out of the Flooded Vault.",
  time: "The shift horn sounded — Flint ran out of time in the Undermine.",
};

// ---------------------------------------------------------------------------
// Input helpers.
// ---------------------------------------------------------------------------

function isDown(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return !!input.down(bit);
  return !!((input.held || 0) & bit);
}

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  if (typeof input.pressed === "number") return !!(input.pressed & bit);
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return !!(active & bit);
}

function readAxisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") return input.axisX();
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & RIGHT ? 1 : 0) - (active & LEFT ? 1 : 0);
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") return input.axisY();
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & DOWN ? 1 : 0) - (active & UP ? 1 : 0);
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
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      rect(ctx, x + c * scale, y + r * scale, scale, scale, col);
    }
  }
}

function drawPanel(ctx, x, y, w, h, fill, edge, accent) {
  rect(ctx, x, y, w, h, fill);
  rect(ctx, x, y, w, 1, accent || edge);
  rect(ctx, x, y + h - 1, w, 1, edge);
  rect(ctx, x, y, 1, h, edge);
  rect(ctx, x + w - 1, y, 1, h, edge);
}

// ---------------------------------------------------------------------------
// Game factory.
// ---------------------------------------------------------------------------

export function createGame({ seed = 1 } = {}) {
  let runSeed = seed;
  let rng = createRng(runSeed);
  let state = "title";
  let level = 1;
  let score = 0;
  let lives = START_LIVES;
  let timeLeft = LEVELS[0].time;
  let message = "PRESS A / START";
  let elapsed = 0;
  let cfg = LEVELS[0];
  let tiles = makeEmptyGrid();
  let water = new Uint8Array(COLS * ROWS);
  let springs = [];
  let drains = [];
  let ore = 0;
  let oreTotal = LEVELS[0].ore;
  let pickups = [];
  let enemies = [];
  let rocks = [];
  let boss = null;
  let player = makePlayer();
  let particles = [];
  let floaters = [];
  let bufferedDir = null;
  let bufferTimer = 0;
  let aBuffer = 0;
  let aPrevHeld = false;
  let lock = 0;
  let invuln = 0;
  let hitFlash = 0;
  let exitHint = 0;
  let exitHintText = "";
  let lastValvePulse = -10;
  let speedTimer = 0;
  let lanternTimer = 0;
  let shieldTimer = 0;
  let multTimer = 0;
  let toast = null;
  let banner = null;
  let pendingIntro = null;
  let transition = null;

  function makeEmptyGrid() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill("="));
  }

  function makePlayer() {
    return {
      cx: START.x,
      cy: START.y,
      px: START.x,
      py: START.y,
      fromX: START.x,
      fromY: START.y,
      toX: START.x,
      toY: START.y,
      moving: false,
      t: 0,
      faceX: 1,
    };
  }

  const idxOf = (x, y) => y * COLS + x;
  const inBounds = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
  const tileAt = (x, y) => (inBounds(x, y) ? tiles[y][x] : null);
  const isFloorTile = (t) => t === "." || t === "E";
  const walkableTarget = (x, y) => {
    const t = tileAt(x, y);
    return t !== null && (t === "." || t === "#" || t === "O" || t === "E");
  };
  const canExit = () => ore >= oreTotal && (!boss || !boss.alive);

  // -- feedback helpers -----------------------------------------------------

  function addScore(base) {
    const mult = multTimer > 0 ? 2 : 1;
    const gained = Math.round(base * mult);
    score += gained;
    return gained;
  }

  function showToast(msg, color) {
    toast = { text: msg, color: color || cfg.pal.accent, timer: 1.25, max: 1.25 };
  }

  function spawnBurst(gx, gy, colors, count, power = 50) {
    const px = gx * TILE_W + TILE_W / 2;
    const py = OY + gy * TILE_H + TILE_H / 2;
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.35 + rng.next() * 0.85);
      particles.push({
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        life: 0.25 + rng.next() * 0.28,
        color: rng.pick(colors),
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 140) particles.splice(0, particles.length - 140);
  }

  function spawnFloater(gx, gy, label, color) {
    floaters.push({
      x: gx * TILE_W + TILE_W / 2,
      y: OY + gy * TILE_H + 2,
      text: label,
      color,
      life: 0.85,
      max: 0.85,
    });
    if (floaters.length > 24) floaters.splice(0, floaters.length - 24);
  }

  function updateParticles(dt) {
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 130 * dt;
    }
    particles = particles.filter((p) => p.life > 0);
  }

  function updateFloaters(dt) {
    for (const f of floaters) {
      f.life -= dt;
      f.y -= 15 * dt;
    }
    floaters = floaters.filter((f) => f.life > 0);
  }

  // -- level lifecycle ------------------------------------------------------

  function makeIntroBanner(index) {
    const c = LEVELS[index];
    return {
      kind: "intro",
      title: c.bannerTitle,
      lines: c.bannerLines.slice(),
      accent: c.pal.accent,
      timer: 2.3,
      duration: 2.3,
    };
  }

  function loadLevel(index, opts = {}) {
    const safe = Math.max(0, Math.min(LEVEL_COUNT - 1, index));
    cfg = LEVELS[safe];
    level = safe + 1;
    tiles = cfg.map.map((row) => row.split(""));
    water = new Uint8Array(COLS * ROWS);
    ore = 0;
    oreTotal = 0;
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (tiles[r][c] === "O") oreTotal += 1;
      }
    }
    springs = cfg.springs.map((s, i) => ({
      id: i + 1,
      x: s.x,
      y: s.y,
      valve: { x: s.valve.x, y: s.valve.y },
      on: true,
      timer: s.offset,
      recedeTimer: 0,
      floodDepth: 0,
      pulse: 0,
    }));
    drains = cfg.drains.map((d, i) => ({
      x: d.x,
      y: d.y,
      timer: 0.35 + i * 0.12,
      flash: 0,
    }));
    pickups = cfg.pickups.map((p, i) => ({
      x: p.x,
      y: p.y,
      type: p.type,
      taken: false,
      phase: i * 1.37,
    }));
    enemies = cfg.enemies.map((e, i) => makeEnemy(e, i));
    rocks = cfg.rocks.map((r, i) => ({
      x: r.x,
      y: r.y,
      state: "idle",
      timer: 0,
      cooldown: 0.7 + i * 0.55,
      impactFlash: 0,
    }));
    boss = cfg.boss
      ? {
          x: cfg.boss.x,
          y: cfg.boss.y,
          hp: cfg.boss.hp,
          maxHp: cfg.boss.hp,
          alive: true,
          attackTimer: 1.8,
          telegraph: 0,
          pulse: 0,
          dangerTiles: [],
          hitFlash: 0,
          interval: cfg.boss.interval,
          warn: cfg.boss.warn,
          range: cfg.boss.range,
        }
      : null;
    player = makePlayer();
    particles = [];
    floaters = [];
    bufferedDir = null;
    bufferTimer = 0;
    aBuffer = 0;
    lock = 0;
    invuln = 0;
    hitFlash = 0;
    exitHint = 0;
    exitHintText = "";
    lastValvePulse = -10;
    speedTimer = 0;
    lanternTimer = 0;
    shieldTimer = 0;
    multTimer = 0;
    toast = null;
    timeLeft = cfg.time;
    message = "";
    if (opts.clearFrom) {
      banner = {
        kind: "clear",
        title: "STRATUM CLEAR!",
        lines: [`${opts.bonusText || ""}`.trim(), `NEXT: ${cfg.name}`],
        accent: "#ffd166",
        timer: 0.95,
        duration: 0.95,
      };
      pendingIntro = makeIntroBanner(safe);
      transition = { mode: "clear", timer: 0.95 };
    } else {
      banner = makeIntroBanner(safe);
      pendingIntro = null;
      transition = null;
    }
  }

  function makeEnemy(e, i) {
    const elite = !!e.elite;
    const type = e.type || "bat";
    const hp = elite ? 2 : 1;
    return {
      x: e.x,
      y: e.y,
      spawnX: e.x,
      spawnY: e.y,
      px: e.x,
      py: e.y,
      fromX: e.x,
      fromY: e.y,
      toX: e.x,
      toY: e.y,
      moving: false,
      t: 0,
      type,
      elite,
      hp,
      maxHp: hp,
      dirX: 0,
      dirY: 0,
      moveTimer: 0.25 + i * 0.17,
      moveDur: type === "bat" ? (elite ? 0.29 : 0.38) : elite ? 0.45 : 0.56,
      stun: 0,
      flash: 0,
      dead: false,
    };
  }

  function startRun() {
    rng = createRng(runSeed);
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    loadLevel(0);
    state = "playing";
    message = "";
  }

  function reset(newSeed = 1, options = {}) {
    runSeed = newSeed;
    rng = createRng(runSeed);
    score = 0;
    lives = START_LIVES;
    level = 1;
    cfg = LEVELS[0];
    elapsed = 0;
    ore = 0;
    oreTotal = LEVELS[0].ore;
    timeLeft = LEVELS[0].time;
    tiles = makeEmptyGrid();
    water = new Uint8Array(COLS * ROWS);
    springs = [];
    drains = [];
    pickups = [];
    enemies = [];
    rocks = [];
    boss = null;
    player = makePlayer();
    particles = [];
    floaters = [];
    bufferedDir = null;
    bufferTimer = 0;
    aBuffer = 0;
    aPrevHeld = false;
    lock = 0;
    invuln = 0;
    hitFlash = 0;
    exitHint = 0;
    exitHintText = "";
    lastValvePulse = -10;
    speedTimer = 0;
    lanternTimer = 0;
    shieldTimer = 0;
    multTimer = 0;
    toast = null;
    banner = null;
    pendingIntro = null;
    transition = null;
    if (options && options.skipTitle === true) {
      loadLevel(0);
      state = "playing";
      message = "";
    } else {
      state = "title";
      message = "PRESS A / START";
    }
  }

  // -- player damage / progress --------------------------------------------

  function fail(cause) {
    if (state !== "playing") return;
    state = "over";
    message = FAIL_MESSAGES[cause] || FAIL_MESSAGES.flood;
  }

  function resetEnemiesToSpawns() {
    for (const e of enemies) {
      if (e.dead) continue;
      e.x = e.spawnX;
      e.y = e.spawnY;
      e.px = e.spawnX;
      e.py = e.spawnY;
      e.fromX = e.spawnX;
      e.fromY = e.spawnY;
      e.toX = e.spawnX;
      e.toY = e.spawnY;
      e.moving = false;
      e.t = 0;
      e.dirX = 0;
      e.dirY = 0;
      e.moveTimer = 0.45;
      e.stun = Math.max(e.stun, 0.3);
      e.flash = 0;
    }
  }

  function hurtPlayer(cause) {
    if (invuln > 0 || state !== "playing" || transition) return;
    lives -= 1;
    hitFlash = 0.45;
    const cell = playerCell();
    spawnFloater(cell.x, cell.y, "-1 LIFE", cfg.pal.danger);
    spawnBurst(cell.x, cell.y, [cfg.pal.danger, "#ffd166", "#ffb08a"], 12, 60);
    if (lives <= 0) {
      lives = 0;
      fail(cause);
      return;
    }
    player.cx = START.x;
    player.cy = START.y;
    player.px = START.x;
    player.py = START.y;
    player.fromX = START.x;
    player.fromY = START.y;
    player.toX = START.x;
    player.toY = START.y;
    player.moving = false;
    player.t = 0;
    bufferedDir = null;
    bufferTimer = 0;
    aBuffer = 0;
    lock = 0.32;
    invuln = INVULN_TIME;
    resetEnemiesToSpawns();
    showToast("KNOCKED BACK TO THE SHAFT!", cfg.pal.danger);
  }

  function collectOre(gx, gy) {
    ore += 1;
    const gained = addScore(cfg.oreScore || 100);
    spawnBurst(gx, gy, [cfg.pal.oreA, cfg.pal.oreB, cfg.pal.oreGlow], 12, 62);
    spawnFloater(gx, gy, `+${gained}`, cfg.pal.oreGlow);
    if (ore === oreTotal) {
      if (boss && boss.alive) {
        showToast("ALL ORE FOUND — BREAK THE GUARDIAN CORE!", cfg.pal.accent);
      } else {
        showToast("ALL ORE FOUND — REACH THE LIFT!", cfg.pal.good);
      }
    }
  }

  function digTile(gx, gy) {
    const t = tileAt(gx, gy);
    if (t === "#") {
      tiles[gy][gx] = ".";
      const gained = addScore(2);
      spawnBurst(gx, gy, [cfg.pal.dirt, cfg.pal.dirtTop, cfg.pal.dirtSpeck], 6, 38);
      if (gained > 2) spawnFloater(gx, gy, `+${gained}`, cfg.pal.text);
      return true;
    }
    if (t === "O") {
      tiles[gy][gx] = ".";
      collectOre(gx, gy);
      return true;
    }
    return false;
  }

  function applyPickup(p) {
    p.taken = true;
    const info = PICKUP_COLORS[p.type] || PICKUP_COLORS.speed;
    const gained = addScore(40);
    spawnBurst(p.x, p.y, [info.glow, "#ffffff", cfg.pal.accent], 14, 66);
    spawnFloater(p.x, p.y, `+${gained}`, info.glow);
    switch (p.type) {
      case "speed":
        speedTimer = Math.max(speedTimer, 7);
        break;
      case "lantern":
        lanternTimer = Math.max(lanternTimer, 10);
        break;
      case "shield":
        shieldTimer = Math.max(shieldTimer, 9);
        break;
      case "life":
        lives = Math.min(MAX_LIVES, lives + 1);
        break;
      case "x2":
        multTimer = Math.max(multTimer, 10);
        break;
      default:
        break;
    }
    showToast(info.label, info.glow);
  }

  function collectPickupsAt(cx, cy) {
    for (const p of pickups) {
      if (!p.taken && p.x === cx && p.y === cy) applyPickup(p);
    }
  }

  function finishLevel() {
    if (state !== "playing" || transition) return;
    const timeBonus = Math.ceil(Math.max(0, timeLeft)) * 5;
    const total = addScore((cfg.clearBonus || 250) + timeBonus);
    spawnBurst(14, 10, [cfg.pal.accent, cfg.pal.oreGlow, "#ffffff"], 18, 78);
    spawnFloater(14, 10, `+${total}`, cfg.pal.accent);
    if (level >= LEVEL_COUNT) {
      state = "won";
      message = ENDING_MESSAGE;
      banner = null;
      transition = null;
      return;
    }
    const nextIndex = level;
    const bonusText = `+${total} CLEAR BONUS`;
    loadLevel(nextIndex, { clearFrom: true, bonusText });
    state = "playing";
    message = "";
  }

  function playerCell() {
    if (player.moving && player.t > 0.45) return { x: player.toX, y: player.toY };
    return { x: player.cx, y: player.cy };
  }

  // -- water simulation -----------------------------------------------------

  function computeDistances(src) {
    const dist = new Int8Array(COLS * ROWS).fill(-1);
    const queue = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = src.x + dx;
      const ny = src.y + dy;
      if (!inBounds(nx, ny)) continue;
      const i = idxOf(nx, ny);
      if (!isFloorTile(tiles[ny][nx])) continue;
      if (water[i] !== 0 && water[i] !== src.id) continue;
      dist[i] = 1;
      queue.push(i);
    }
    let head = 0;
    while (head < queue.length) {
      const i = queue[head++];
      const d = dist[i];
      if (d >= cfg.waterRadius) continue;
      const x = i % COLS;
      const y = (i / COLS) | 0;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (dist[ni] !== -1) continue;
        if (!isFloorTile(tiles[ny][nx])) continue;
        if (water[ni] !== 0 && water[ni] !== src.id) continue;
        dist[ni] = d + 1;
        queue.push(ni);
      }
    }
    return dist;
  }

  function updateWater(dt) {
    for (const src of springs) {
      if (src.pulse > 0) src.pulse -= dt;
      if (src.on) {
        src.timer -= dt;
        if (src.timer <= 0) {
          src.timer += cfg.spreadInterval;
          src.floodDepth = Math.min(cfg.waterRadius, src.floodDepth + 1);
          const dist = computeDistances(src);
          for (let i = 0; i < dist.length; i++) {
            if (
              dist[i] > 0 &&
              dist[i] <= src.floodDepth &&
              water[i] === 0 &&
              isFloorTile(tiles[(i / COLS) | 0][i % COLS])
            ) {
              water[i] = src.id;
            }
          }
        }
      } else {
        src.recedeTimer -= dt;
        if (src.recedeTimer <= 0) {
          src.recedeTimer += cfg.recedeInterval;
          let bestIdx = -1;
          let bestD = -1;
          for (let i = 0; i < water.length; i++) {
            if (water[i] !== src.id) continue;
            const x = i % COLS;
            const y = (i / COLS) | 0;
            const d = Math.abs(x - src.x) + Math.abs(y - src.y);
            if (d > bestD) {
              bestD = d;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) water[bestIdx] = 0;
        }
      }
    }
    const drainDirs = [
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
    ];
    for (const d of drains) {
      if (d.flash > 0) d.flash -= dt;
      d.timer -= dt;
      if (d.timer <= 0) {
        d.timer += cfg.drainInterval;
        for (const [dx, dy] of drainDirs) {
          const nx = d.x + dx;
          const ny = d.y + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (water[ni] !== 0) {
            water[ni] = 0;
            d.flash = 0.4;
            break;
          }
        }
      }
    }
  }

  // -- falling ceiling rocks ------------------------------------------------

  function updateRocks(dt) {
    for (const r of rocks) {
      if (r.impactFlash > 0) r.impactFlash -= dt;
      if (r.state === "idle") {
        if (r.cooldown > 0) r.cooldown -= dt;
        if (r.cooldown <= 0) {
          const near =
            Math.max(Math.abs(player.px - r.x), Math.abs(player.py - r.y)) <= 2.15;
          if (near && isFloorTile(tileAt(r.x, r.y))) {
            r.state = "shake";
            r.timer = ROCK_WARN;
            spawnBurst(r.x, r.y - 1, [cfg.pal.rockHi, cfg.pal.dirtSpeck, cfg.pal.rockDark], 4, 26);
          }
        }
      } else if (r.state === "shake") {
        r.timer -= dt;
        if (r.timer <= 0) {
          r.state = "fall";
          r.timer = ROCK_FALL;
        }
      } else if (r.state === "fall") {
        r.timer -= dt;
        if (r.timer <= 0) {
          r.state = "cooldown";
          r.cooldown = 3.4;
          r.impactFlash = 0.36;
          spawnBurst(r.x, r.y, [cfg.pal.rock, cfg.pal.rockDark, cfg.pal.rockHi], 12, 66);
          const pc = playerCell();
          if (pc.x === r.x && pc.y === r.y && invuln <= 0) {
            hurtPlayer("rock");
            if (state !== "playing") return;
          }
        }
      } else if (r.state === "cooldown") {
        r.cooldown -= dt;
        if (r.cooldown <= 0) r.state = "idle";
      }
    }
  }

  // -- Guardian Core boss ---------------------------------------------------

  function buildBossDanger() {
    const list = [];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const md = Math.abs(dx) + Math.abs(dy);
        if (md < 1 || md > 2) continue;
        const x = boss.x + dx;
        const y = boss.y + dy;
        if (!inBounds(x, y)) continue;
        const t = tiles[y][x];
        if (t === "=" || t === "S" || t === "V" || t === "D" || t === "G") continue;
        list.push({ x, y });
      }
    }
    return list;
  }

  function updateBoss(dt) {
    if (!boss) return;
    if (boss.hitFlash > 0) boss.hitFlash -= dt;
    if (!boss.alive) return;
    const pc = playerCell();
    if (boss.telegraph > 0) {
      boss.telegraph -= dt;
      if (boss.telegraph <= 0) {
        boss.telegraph = 0;
        boss.pulse = 0.32;
        for (const t of boss.dangerTiles) {
          spawnBurst(t.x, t.y, [cfg.pal.bossA, cfg.pal.bossB, cfg.pal.bossGlow], 2, 34);
        }
        if (boss.dangerTiles.some((t) => t.x === pc.x && t.y === pc.y) && invuln <= 0) {
          hurtPlayer("boss");
          if (state !== "playing") return;
        }
      }
    } else if (boss.pulse > 0) {
      boss.pulse -= dt;
      if (boss.pulse <= 0) {
        boss.pulse = 0;
        boss.dangerTiles = [];
        boss.attackTimer = boss.interval;
      }
    } else {
      boss.attackTimer -= dt;
      if (boss.attackTimer <= 0) {
        if (Math.abs(pc.x - boss.x) + Math.abs(pc.y - boss.y) <= boss.range) {
          boss.dangerTiles = buildBossDanger();
          boss.telegraph = boss.warn;
        } else {
          boss.attackTimer = 0.55;
        }
      }
    }
  }

  function hitBoss() {
    if (!boss || !boss.alive) return;
    boss.hp -= 1;
    boss.hitFlash = 0.35;
    const gained = addScore(150);
    spawnFloater(boss.x, boss.y, `+${gained}`, "#ffd166");
    spawnBurst(boss.x, boss.y, [cfg.pal.bossA, cfg.pal.bossB, cfg.pal.bossGlow], 14, 72);
    if (boss.hp <= 0) {
      boss.hp = 0;
      boss.alive = false;
      boss.telegraph = 0;
      boss.pulse = 0;
      boss.dangerTiles = [];
      tiles[boss.y][boss.x] = ".";
      const bonus = addScore(300);
      spawnBurst(boss.x, boss.y, [cfg.pal.bossA, cfg.pal.bossB, cfg.pal.bossGlow, "#ffffff"], 26, 96);
      spawnFloater(boss.x, boss.y, `+${bonus}`, cfg.pal.accent);
      showToast("GUARDIAN CORE OFFLINE — VAULT UNSEALED!", cfg.pal.accent);
      pickups.push({ x: boss.x, y: boss.y, type: "x2", taken: false, phase: 2.5 });
    } else {
      showToast(`GUARDIAN CORE ARMOR ${boss.hp}/${boss.maxHp}`, cfg.pal.danger);
      boss.telegraph = 0;
      boss.pulse = 0;
      boss.dangerTiles = [];
      boss.attackTimer = Math.max(boss.attackTimer, 1.15);
    }
  }

  // -- cave creatures -------------------------------------------------------

  function chooseEnemyMove(e) {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = e.x + dx;
      const ny = e.y + dy;
      if (!inBounds(nx, ny)) continue;
      if (!isFloorTile(tiles[ny][nx])) continue;
      if (e.type === "crab" && water[idxOf(nx, ny)] !== 0) continue;
      if (enemies.some((o) => o !== e && !o.dead && o.x === nx && o.y === ny)) continue;
      options.push({ x: nx, y: ny, dx, dy });
    }
    if (options.length === 0) {
      e.moveTimer = 0.3;
      return;
    }
    const revX = -e.dirX;
    const revY = -e.dirY;
    const nonReverse = options.filter((o) => !(o.dx === revX && o.dy === revY));
    const choices = nonReverse.length > 0 ? nonReverse : options;
    const forward = choices.find((o) => o.dx === e.dirX && o.dy === e.dirY);
    const pick = forward && rng.chance(0.62) ? forward : rng.pick(choices);
    if (!pick) {
      e.moveTimer = 0.3;
      return;
    }
    e.dirX = pick.dx;
    e.dirY = pick.dy;
    e.fromX = e.x;
    e.fromY = e.y;
    e.toX = pick.x;
    e.toY = pick.y;
    e.t = 0;
    e.moving = true;
    e.moveTimer = 0;
  }

  function updateEnemies(dt) {
    for (const e of enemies) {
      if (e.flash > 0) e.flash -= dt;
      if (e.stun > 0) {
        e.stun -= dt;
        continue;
      }
      if (e.moving) {
        e.t += dt / e.moveDur;
        if (e.t >= 1) {
          e.t = 0;
          e.moving = false;
          e.x = e.toX;
          e.y = e.toY;
          e.px = e.x;
          e.py = e.y;
          e.moveTimer = 0.03;
        } else {
          e.px = e.fromX + (e.toX - e.fromX) * e.t;
          e.py = e.fromY + (e.toY - e.fromY) * e.t;
        }
      } else {
        e.moveTimer -= dt;
        if (e.moveTimer <= 0) chooseEnemyMove(e);
      }
    }
    checkEnemyHits();
  }

  function checkEnemyHits() {
    if (state !== "playing" || invuln > 0) return;
    for (const e of enemies) {
      if (e.dead || e.stun > 0) continue;
      if (Math.abs(player.px - e.px) < 0.58 && Math.abs(player.py - e.py) < 0.58) {
        hurtPlayer("enemy");
        return;
      }
    }
  }

  function adjacentEnemy() {
    let best = null;
    let bestD = 99;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.abs(e.px - player.px) + Math.abs(e.py - player.py);
      if (d <= 1.45 && d < bestD) {
        best = e;
        bestD = d;
      }
    }
    return best;
  }

  function hitEnemy(e) {
    if (!e || e.dead) return;
    e.hp -= 1;
    e.flash = 0.25;
    const gained = addScore(e.elite ? 150 : 80);
    spawnFloater(e.x, e.y, `+${gained}`, "#ffd166");
    spawnBurst(e.x, e.y, ["#ff8a6b", "#ffd166", "#ffffff"], 10, 56);
    if (e.hp <= 0) {
      e.dead = true;
      spawnBurst(e.x, e.y, ["#ff8a6b", "#ffd166", cfg.pal.accent, "#ffffff"], 16, 74);
      showToast(
        e.elite ? "ELITE CAVE CREATURE DRIVEN OFF!" : "CAVE CREATURE DRIVEN OFF!",
        cfg.pal.accent
      );
      enemies = enemies.filter((o) => !o.dead);
    } else {
      e.stun = 1.25;
      e.moving = false;
      e.t = 0;
      e.px = e.x;
      e.py = e.y;
      const bonus = addScore(25);
      spawnFloater(e.x, e.y, `+${bonus}`, cfg.pal.danger);
      showToast("ELITE ARMOR CRACKED — STUNNED!", cfg.pal.danger);
    }
  }

  // -- player actions -------------------------------------------------------

  const hitDir = (input) => {
    if (isHit(input, UP)) return { x: 0, y: -1 };
    if (isHit(input, DOWN)) return { x: 0, y: 1 };
    if (isHit(input, LEFT)) return { x: -1, y: 0 };
    if (isHit(input, RIGHT)) return { x: 1, y: 0 };
    return null;
  };

  const heldDir = (input) => {
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    if (ax !== 0) return { x: Math.sign(ax), y: 0 };
    if (ay !== 0) return { x: 0, y: Math.sign(ay) };
    return null;
  };

  function tryStartMove(dir) {
    if (!dir) return false;
    const tx = player.cx + dir.x;
    const ty = player.cy + dir.y;
    if (!walkableTarget(tx, ty)) return false;
    player.fromX = player.cx;
    player.fromY = player.cy;
    player.toX = tx;
    player.toY = ty;
    player.moving = true;
    player.t = 0;
    if (dir.x !== 0) player.faceX = dir.x;
    return true;
  }

  function adjacentValve() {
    const cell = playerCell();
    for (const src of springs) {
      const d = Math.abs(cell.x - src.valve.x) + Math.abs(cell.y - src.valve.y);
      if (d === 1) return src;
    }
    return null;
  }

  function toggleValve(src) {
    src.on = !src.on;
    src.pulse = 0.35;
    lastValvePulse = elapsed;
    if (src.on) {
      src.floodDepth = 0;
      src.timer = 0.35;
    } else {
      src.recedeTimer = 0;
    }
    const gained = addScore(15);
    spawnBurst(src.valve.x, src.valve.y, src.on ? ["#a6f0b8", "#58c27a"] : ["#f0a69c", "#b85a4e"], 8, 44);
    spawnFloater(src.valve.x, src.valve.y, `+${gained}`, src.on ? "#8fe3ff" : "#ffb08a");
    showToast(src.on ? "VALVE OPEN — FLOW ON" : "VALVE CLOSED — DRAINING", src.on ? cfg.pal.danger : cfg.pal.good);
  }

  function adjacentDigTarget() {
    const order = [];
    if (player.faceX !== 0) order.push({ x: player.faceX, y: 0 });
    else order.push({ x: 0, y: 1 });
    const rest = [
      { x: 0, y: -1 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 1, y: 0 },
    ];
    for (const d of rest) {
      if (!order.some((o) => o.x === d.x && o.y === d.y)) order.push(d);
    }
    for (const d of order) {
      const tx = player.cx + d.x;
      const ty = player.cy + d.y;
      const t = tileAt(tx, ty);
      if (t === "#" || t === "O") return { x: tx, y: ty };
    }
    return null;
  }

  function tryAction() {
    if (state !== "playing" || transition) return false;
    const src = adjacentValve();
    if (src) {
      toggleValve(src);
      return true;
    }
    const enemy = adjacentEnemy();
    if (enemy) {
      hitEnemy(enemy);
      return true;
    }
    if (boss && boss.alive) {
      const d = Math.abs(player.cx - boss.x) + Math.abs(player.cy - boss.y);
      if (d === 1) {
        hitBoss();
        return true;
      }
    }
    const dig = adjacentDigTarget();
    if (dig) {
      if (digTile(dig.x, dig.y)) {
        if (player.faceX === 0) player.faceX = 0;
        return true;
      }
    }
    return false;
  }

  function arrive() {
    player.cx = player.toX;
    player.cy = player.toY;
    player.px = player.cx;
    player.py = player.cy;
    player.moving = false;
    player.t = 0;
    const t = tiles[player.cy][player.cx];
    if (t === "#") {
      tiles[player.cy][player.cx] = ".";
      addScore(2);
      spawnBurst(player.cx, player.cy, [cfg.pal.dirt, cfg.pal.dirtTop, cfg.pal.dirtSpeck], 5, 36);
    } else if (t === "O") {
      tiles[player.cy][player.cx] = ".";
      collectOre(player.cx, player.cy);
    } else if (t === "E") {
      if (canExit()) {
        finishLevel();
        return;
      }
      exitHint = 1.6;
      if (boss && boss.alive) exitHintText = "VAULT SEALED — BREAK THE CORE";
      else if (ore < oreTotal) exitHintText = `NEED ${oreTotal - ore} MORE ORE`;
      else exitHintText = "VAULT STILL SEALED";
    }
    if (state === "playing" && !transition) {
      collectPickupsAt(player.cx, player.cy);
    }
  }

  // -- main update ----------------------------------------------------------

  function update(input, dtRaw) {
    if (state === "title") {
      elapsed += Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
      return;
    }
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;

    if (transition && transition.mode === "clear") {
      transition.timer -= dt;
      if (banner) {
        banner.timer -= dt;
        if (banner.timer <= 0) banner = null;
      }
      updateParticles(dt);
      updateFloaters(dt);
      if (transition.timer <= 0) {
        transition = null;
        if (pendingIntro) {
          banner = pendingIntro;
          pendingIntro = null;
        }
      }
      return;
    }

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      fail("time");
      return;
    }
    if (invuln > 0) invuln -= dt;
    if (hitFlash > 0) hitFlash -= dt;
    if (exitHint > 0) exitHint -= dt;
    if (lock > 0) lock -= dt;
    if (speedTimer > 0) speedTimer = Math.max(0, speedTimer - dt);
    if (lanternTimer > 0) lanternTimer = Math.max(0, lanternTimer - dt);
    if (shieldTimer > 0) shieldTimer = Math.max(0, shieldTimer - dt);
    if (multTimer > 0) multTimer = Math.max(0, multTimer - dt);
    if (toast) {
      toast.timer -= dt;
      if (toast.timer <= 0) toast = null;
    }
    if (banner) {
      banner.timer -= dt;
      if (banner.timer <= 0) banner = null;
    }
    if (aBuffer > 0) aBuffer -= dt;

    updateWater(dt);
    updateRocks(dt);
    if (state !== "playing") return;
    updateBoss(dt);
    if (state !== "playing") return;
    updateEnemies(dt);
    if (state !== "playing") return;

    // Edge-triggered pick swing (buffered briefly so it fires on tile arrival).
    const aHit = isHit(input, A);
    const aHeld = isDown(input, A);
    if (aHit && !aPrevHeld) aBuffer = BUFFER_TIME;
    aPrevHeld = aHit || aHeld;

    if (player.moving) {
      if (bufferTimer > 0) bufferTimer -= dt;
      const hd = hitDir(input);
      if (hd) {
        bufferedDir = hd;
        bufferTimer = 0.16;
      }
    }

    if (aBuffer > 0 && !player.moving && lock <= 0) {
      if (tryAction()) aBuffer = 0;
      if (state !== "playing" || transition) return;
    }

    if (lock <= 0 && !player.moving) {
      let dir = bufferedDir && bufferTimer > 0 ? bufferedDir : null;
      bufferedDir = null;
      bufferTimer = 0;
      if (!dir) dir = hitDir(input) || heldDir(input);
      if (dir) tryStartMove(dir);
    }

    if (lock <= 0 && player.moving) {
      const moveTime = MOVE_TIME * (speedTimer > 0 ? SPEED_MOVE_FACTOR : 1);
      player.t += dt / moveTime;
      if (player.t >= 1) {
        player.t = 1;
        arrive();
        if (state !== "playing" || transition) return;
      } else {
        player.px = player.fromX + (player.toX - player.fromX) * player.t;
        player.py = player.fromY + (player.toY - player.fromY) * player.t;
      }
    }

    if (state !== "playing" || transition) return;

    if (!player.moving) {
      collectPickupsAt(player.cx, player.cy);
      if (tiles[player.cy][player.cx] === "E" && canExit()) {
        finishLevel();
        return;
      }
      // Try a buffered action once the miner has landed.
      if (aBuffer > 0) {
        if (tryAction()) aBuffer = 0;
        if (state !== "playing" || transition) return;
      }
    }

    checkEnemyHits();
    if (state !== "playing") return;

    // Water contact on the occupied cell (Flood Shield keeps Flint dry).
    if (invuln <= 0 && shieldTimer <= 0) {
      const cell = playerCell();
      if (water[idxOf(cell.x, cell.y)] !== 0) {
        spawnBurst(cell.x, cell.y, [cfg.waterColors[0]?.wave || "#9fe4ff", "#5fc7ff", "#bfeaff"], 10, 55);
        hurtPlayer("flood");
        if (state !== "playing") return;
      }
    }

    updateParticles(dt);
    updateFloaters(dt);
  }

  // -- rendering: playfield -------------------------------------------------

  function drawDirt(ctx, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    rect(ctx, x, y, TILE_W, TILE_H, p.dirt);
    rect(ctx, x, y, TILE_W, 2, p.dirtTop);
    rect(ctx, x, y + TILE_H - 2, TILE_W, 2, p.dirtBot);
    rect(ctx, x + TILE_W - 1, y, 1, TILE_H, p.dirtSide);
    const h = (c * 17 + r * 31 + c * r * 3) % 11;
    rect(ctx, x + 3 + (h % 6), y + 5 + (h % 4), 2, 1, p.dirtSpeck);
    rect(ctx, x + 11 - (h % 5), y + 10 + ((h * 3) % 4), 2, 2, p.dirtDark);
    rect(ctx, x + 6 + ((h * 5) % 7), y + 12, 1, 1, p.dirtSpeck);
    if (cfg.style === "topsoil") {
      if ((c + r * 2) % 4 === 0) rect(ctx, x + 4, y + 3, 1, 3, "#5d7a3e");
      if ((c * 3 + r) % 5 === 0) rect(ctx, x + 13, y + 12, 2, 1, p.dirtDark);
    } else if (cfg.style === "crystal") {
      if ((c * 7 + r * 13) % 5 === 0) {
        rect(ctx, x + 8, y + 7, 1, 2, p.dirtSpeck);
        rect(ctx, x + 7, y + 8, 3, 1, p.dirtTop);
      }
    } else if (cfg.style === "vault") {
      if ((c + r) % 3 === 0) rect(ctx, x + 2, y + 11, TILE_W - 4, 1, p.dirtDark);
      if ((c * 3 + r * 5) % 7 === 0) rect(ctx, x + 4, y + 6, 2, 1, p.dirtSpeck);
    }
  }

  function drawFloor(ctx, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    rect(ctx, x, y, TILE_W, TILE_H, p.floor);
    rect(ctx, x, y, TILE_W, 1, p.floorTop);
    rect(ctx, x, y + TILE_H - 1, TILE_W, 1, p.floorBot);
    const h = (c * 13 + r * 23) % 5;
    rect(ctx, x + 2 + h * 3, y + 8 + (h % 3), 5, 1, p.floorCrack);
    rect(ctx, x + 12 - h * 2, y + 4, 3, 1, p.floorCrack);
    if (cfg.style === "crystal") {
      if ((c * 3 + r * 7) % 7 === 0 && Math.floor(elapsed * 2.5 + c) % 3 === 0) {
        rect(ctx, x + 13, y + 12, 1, 1, p.oreA);
      }
    } else if (cfg.style === "vault") {
      rect(ctx, x + 3, y + 14, TILE_W - 6, 1, p.floorCrack);
      if ((c + r) % 4 === 0) rect(ctx, x + 10, y + 2, 1, 1, p.dim);
    } else if (cfg.style === "topsoil") {
      if ((c * 5 + r) % 6 === 0) rect(ctx, x + 15, y + 11, 3, 2, p.floorCrack);
    }
  }

  function drawBedrock(ctx, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    rect(ctx, x, y, TILE_W, TILE_H, p.bedrock);
    rect(ctx, x, y, TILE_W, 2, p.bedrockTop);
    rect(ctx, x, y + TILE_H - 2, TILE_W, 2, p.bedrockBot);
    rect(ctx, x, y, 1, TILE_H, p.bedrockBot);
    rect(ctx, x + TILE_W - 1, y, 1, TILE_H, p.bedrockEdge);
    const h = (c * 19 + r * 7) % 9;
    rect(ctx, x + 4 + (h % 7), y + 5 + (h % 3), 3, 1, p.bedrockTop);
    rect(ctx, x + 12 - (h % 5), y + 12, 2, 1, p.bedrockBot);
    if (cfg.style === "crystal" && (c * 5 + r * 9) % 4 === 0) {
      rect(ctx, x + 8, y + 7, 1, 3, p.oreB);
      rect(ctx, x + 7, y + 8, 3, 1, p.oreA);
    } else if (cfg.style === "vault") {
      rect(ctx, x + 2, y + 9, TILE_W - 4, 1, p.dirtDark);
      if ((c + r) % 4 === 0) rect(ctx, x + 9, y + 14, 2, 2, p.bedrockEdge);
    } else if (cfg.style === "topsoil") {
      if ((c + r * 2) % 5 === 0) rect(ctx, x + 3, y + 12, 2, 2, p.floorCrack);
    }
  }

  function drawOre(ctx, c, r) {
    const p = cfg.pal;
    drawDirt(ctx, c, r);
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const glint = Math.floor(elapsed * 4 + c + r) % 2;
    if (cfg.style === "crystal") {
      // Cyan/violet crystal cluster.
      rect(ctx, x + 4, y + 8, 12, 6, p.oreD);
      rect(ctx, x + 5, y + 5, 4, 8, p.oreC);
      rect(ctx, x + 8, y + 3, 5, 10, p.oreB);
      rect(ctx, x + 12, y + 7, 3, 6, p.oreD);
      rect(ctx, x + 6, y + 6, 2, 4, p.oreA);
      rect(ctx, x + 9, y + 4, 2, 5, p.oreA);
      rect(ctx, x + 9, y + 9, 2, 2, p.oreGlow);
      if (glint) rect(ctx, x + 9, y + 5, 1, 1, p.oreGlow);
      else rect(ctx, x + 6, y + 7, 1, 1, p.oreGlow);
    } else if (cfg.style === "vault") {
      // Emerald and gold vault ore.
      rect(ctx, x + 4, y + 6, 12, 8, p.oreD);
      rect(ctx, x + 5, y + 5, 5, 5, p.oreB);
      rect(ctx, x + 10, y + 7, 5, 6, p.oreC);
      rect(ctx, x + 7, y + 9, 4, 4, p.oreA);
      rect(ctx, x + 6, y + 6, 2, 2, p.oreGlow);
      rect(ctx, x + 12, y + 11, 2, 2, p.oreD);
      if (glint) rect(ctx, x + 11, y + 8, 1, 1, p.oreGlow);
      else rect(ctx, x + 8, y + 10, 1, 1, p.oreGlow);
    } else {
      // Amber/gold topsoil nugget.
      rect(ctx, x + 5, y + 5, 10, 9, p.oreC);
      rect(ctx, x + 6, y + 4, 4, 4, p.oreA);
      rect(ctx, x + 10, y + 6, 4, 6, p.oreB);
      rect(ctx, x + 7, y + 8, 3, 4, p.oreGlow);
      rect(ctx, x + 11, y + 11, 2, 2, p.oreD);
      if (glint) rect(ctx, x + 7, y + 5, 1, 1, "#ffffff");
      else rect(ctx, x + 11, y + 7, 1, 1, "#ffffff");
    }
  }

  function drawWater(ctx, c, r, owner) {
    const wc = cfg.waterColors[(owner - 1) % cfg.waterColors.length] || cfg.waterColors[0];
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const wave = (c + r + Math.floor(elapsed * 3.5)) % 3;
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, wc.deep);
    rect(ctx, x + 2, y + 2, TILE_W - 4, 4, wc.bright);
    if (wave === 0) {
      rect(ctx, x + 4, y + 4, 5, 1, wc.wave);
      rect(ctx, x + 11, y + 9, 4, 1, wc.mid);
      rect(ctx, x + 6, y + 13, 6, 1, wc.mid);
    } else if (wave === 1) {
      rect(ctx, x + 8, y + 4, 5, 1, wc.wave);
      rect(ctx, x + 3, y + 9, 4, 1, wc.mid);
      rect(ctx, x + 10, y + 13, 4, 1, wc.mid);
    } else {
      rect(ctx, x + 3, y + 4, 4, 1, wc.wave);
      rect(ctx, x + 9, y + 9, 6, 1, wc.mid);
      rect(ctx, x + 4, y + 13, 5, 1, wc.mid);
    }
  }

  function drawSpring(ctx, src, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const wc = cfg.waterColors[0];
    rect(ctx, x, y, TILE_W, TILE_H, p.springFrame);
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, p.springRim);
    rect(ctx, x + 3, y + 3, TILE_W - 6, TILE_H - 6, p.springDark);
    const flow = src.on ? Math.floor(elapsed * 6 + src.id) % 2 : 0;
    rect(ctx, x + 4, y + 4, TILE_W - 8, TILE_H - 8, src.on ? wc.bright : "#27465c");
    if (src.on) {
      rect(ctx, x + 5 + flow * 4, y + 7, 4, 1, wc.wave);
      rect(ctx, x + 11 - flow * 3, y + 11, 3, 1, wc.mid);
      rect(ctx, x + 8, y + 5, 2, 5, wc.mid);
    } else {
      rect(ctx, x + 7, y + 8, 6, 2, "#3a5f78");
    }
  }

  function drawValve(ctx, src, c, r) {
    const p = cfg.pal;
    const cx = c * TILE_W + TILE_W / 2;
    const cy = OY + r * TILE_H + TILE_H / 2;
    rect(ctx, cx - 7, cy - 7, 14, 14, p.springDark);
    const ring = src.on ? p.valveOn : p.valveOff;
    const hi = src.on ? p.valveOnHi : p.valveOffHi;
    const pulse = src.pulse > 0 && Math.floor(src.pulse * 20) % 2 === 0;
    rect(ctx, cx - 6, cy - 6, 12, 12, pulse ? hi : ring);
    rect(ctx, cx - 4, cy - 4, 8, 8, p.springDark);
    rect(ctx, cx - 5, cy - 1, 3, 2, hi);
    rect(ctx, cx + 2, cy - 1, 3, 2, hi);
    rect(ctx, cx - 1, cy - 5, 2, 3, hi);
    rect(ctx, cx - 1, cy + 2, 2, 3, hi);
    rect(ctx, cx - 2, cy - 2, 4, 4, p.valveHub);
  }

  function drawDrain(ctx, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    let wet = false;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = c + dx;
      const ny = r + dy;
      if (inBounds(nx, ny) && water[idxOf(nx, ny)] !== 0) wet = true;
    }
    const drain = drains.find((d) => d.x === c && d.y === r);
    if (drain && drain.flash > 0) wet = true;
    rect(ctx, x, y, TILE_W, TILE_H, p.drainFrame);
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, p.drainInner);
    rect(ctx, x + 2, y + 2, TILE_W - 4, TILE_H - 4, wet ? p.drainWet : p.drainInner);
    for (let i = 0; i < 4; i++) {
      rect(ctx, x + 3, y + 4 + i * 3, TILE_W - 6, 1, p.drainGrate);
    }
    rect(ctx, x + 3, y + 3, 1, TILE_H - 6, p.drainGrate);
    rect(ctx, x + TILE_W - 4, y + 3, 1, TILE_H - 6, p.drainGrate);
    if (wet) {
      const bub = Math.floor(elapsed * 5) % 2;
      rect(ctx, x + 6 + bub * 4, y + 6, 2, 2, cfg.waterColors[0].wave);
      rect(ctx, x + 12 - bub * 3, y + 11, 2, 1, cfg.waterColors[0].mid);
    }
  }

  function drawExit(ctx, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const bossLock = boss && boss.alive;
    const ready = canExit();
    const pulse = ready && Math.floor(elapsed * 5) % 2 === 0;
    rect(ctx, x, y, TILE_W, TILE_H, p.exitDark);
    rect(ctx, x + 2, y + 1, TILE_W - 4, TILE_H - 2, ready ? p.exitReady : bossLock ? p.exitLock : p.exitLock);
    rect(ctx, x + 4, y + 3, TILE_W - 8, TILE_H - 5, pulse ? "#0d1a14" : p.exitDark);
    const barColor = ready ? p.exitReadyHi : p.exitLockHi;
    rect(ctx, x + 5, y + 5, TILE_W - 10, 2, barColor);
    rect(ctx, x + 5, y + 9, TILE_W - 10, 2, barColor);
    rect(ctx, x + 5, y + 13, TILE_W - 10, 2, ready ? p.exitReady : p.exitLock);
    rect(ctx, x + 9, y + 2, 2, TILE_H - 4, ready ? p.exitReadyHi : p.springDark);
    if (bossLock) {
      // Chained vault seal.
      rect(ctx, x + 3, y + 7, TILE_W - 6, 2, p.bossDanger);
      rect(ctx, x + 7, y + 3, 2, TILE_H - 6, p.bossDanger);
      rect(ctx, x + 9, y + 8, 4, 4, p.exitLockHi);
    } else if (ready) {
      rect(ctx, x + 8, y + 7, 3, 3, p.oreGlow);
    }
  }

  function drawCoreTile(ctx, c, r) {
    const p = cfg.pal;
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    if (!boss || !boss.alive) {
      drawFloor(ctx, c, r);
      return;
    }
    rect(ctx, x, y, TILE_W, TILE_H, p.springDark);
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, p.bossDark);
    const beat = 0.5 + 0.5 * Math.sin(elapsed * 5.2);
    const hot = boss.hitFlash > 0 ? "#ffffff" : boss.pulse > 0 ? p.bossDanger : p.bossA;
    rect(ctx, x + 5, y + 4, 10, 10, p.bossDark);
    rect(ctx, x + 6, y + 3, 8, 12, beat > 0.5 ? p.bossA : p.bossB);
    rect(ctx, x + 4, y + 6, 12, 6, p.bossA);
    rect(ctx, x + 7, y + 5, 6, 8, hot);
    rect(ctx, x + 8, y + 7, 4, 4, p.bossGlow);
    rect(ctx, x + 9 + (beat > 0.5 ? 1 : 0), y + 8, 2, 2, p.bossDark);
    rect(ctx, x + 5, y + 2, 2, 2, p.bossB);
    rect(ctx, x + 13, y + 2, 2, 2, p.bossB);
    rect(ctx, x + 5, y + 14, 2, 2, p.bossB);
    rect(ctx, x + 13, y + 14, 2, 2, p.bossB);
  }

  function drawRockHazards(ctx) {
    const p = cfg.pal;
    for (const r of rocks) {
      const x = r.x * TILE_W;
      const y = OY + r.y * TILE_H;
      const cx = x + TILE_W / 2;
      // Ceiling crack marker over the drop cell.
      rect(ctx, cx - 4, y + 1, 2, 1, "rgba(255,138,107,0.7)");
      rect(ctx, cx - 1, y + 2, 2, 2, "rgba(255,138,107,0.6)");
      rect(ctx, cx + 3, y + 1, 2, 1, "rgba(255,138,107,0.7)");
      if (r.impactFlash > 0) {
        const k = r.impactFlash / 0.36;
        rect(ctx, cx - 7, y + 9, 14, 3, p.rockDark);
        rect(ctx, cx - 5, y + 6 + Math.round((1 - k) * 4), 10, 5, p.rock);
        rect(ctx, cx - 2, y + 7, 3, 2, p.rockHi);
      }
      if (r.state === "shake") {
        const jitter = Math.floor(elapsed * 30) % 2 === 0 ? -1 : 1;
        const originY = OY + (r.y - 2) * TILE_H + 5;
        rect(ctx, cx - 4 + jitter, originY, 8, 7, p.rock);
        rect(ctx, cx - 2 + jitter, originY + 1, 4, 2, p.rockHi);
        rect(ctx, cx - 4 + jitter, originY + 6, 8, 1, p.rockDark);
        rect(ctx, x + 3, y + 3, 2, 1, p.rockHi);
        rect(ctx, x + 9, y + 4, 2, 1, p.rockHi);
        rect(ctx, x + 12, y + 2, 2, 1, p.rockHi);
      } else if (r.state === "fall") {
        const prog = 1 - Math.max(0, Math.min(1, r.timer / ROCK_FALL));
        const fallY = OY + (r.y - 2 + prog) * TILE_H + 5;
        rect(ctx, cx - 4, Math.round(fallY), 8, 7, p.rock);
        rect(ctx, cx - 2, Math.round(fallY) + 1, 4, 2, p.rockHi);
        rect(ctx, cx - 4, Math.round(fallY) + 6, 8, 1, p.rockDark);
        rect(ctx, cx - 7, y + 13, 14, 2, "rgba(0,0,0,0.35)");
      }
    }
  }

  function drawPickups(ctx) {
    for (const p of pickups) {
      if (p.taken) continue;
      const cx = Math.round(p.x * TILE_W + TILE_W / 2);
      const cy = Math.round(OY + p.y * TILE_H + TILE_H / 2 + Math.sin(elapsed * 4 + p.phase) * 1.4);
      const info = PICKUP_COLORS[p.type] || PICKUP_COLORS.speed;
      const glowPulse = Math.floor(elapsed * 5 + p.phase) % 2;
      rect(ctx, cx - 8, cy - 2, 16, 4, "rgba(255,255,255,0.06)");
      rect(ctx, cx - 2, cy - 8, 4, 16, "rgba(255,255,255,0.06)");
      if (glowPulse) rect(ctx, cx - 7, cy - 7, 2, 2, info.glow);
      else rect(ctx, cx + 5, cy + 5, 2, 2, info.glow);
      if (p.type === "x2") {
        rect(ctx, cx - 5, cy - 5, 10, 10, "#f5a6ff");
        rect(ctx, cx - 4, cy - 4, 8, 8, "#6a2c7a");
        rect(ctx, cx - 3, cy - 5, 6, 1, "#ffd6ff");
        text(ctx, "x2", cx, cy - 4, { color: "#ffe27a", size: 7, align: "center" });
      } else {
        const pair = PICKUP_SPRITES[p.type];
        if (pair) {
          const rows = pair[0];
          const maxW = rows.reduce((m, row) => Math.max(m, row.length), 0);
          drawSprite(
            ctx,
            rows,
            pair[1],
            Math.round(cx - maxW / 2),
            Math.round(cy - rows.length / 2)
          );
        }
      }
    }
  }

  function drawEnemies(ctx) {
    for (const e of enemies) {
      if (e.dead) continue;
      const sx = Math.round(e.px * TILE_W + TILE_W / 2);
      const sy = Math.round(OY + e.py * TILE_H + TILE_H / 2);
      if (e.stun > 0 && Math.floor(e.stun * 20) % 2 === 0) continue;
      if (e.elite) {
        const aura = e.type === "bat" ? "rgba(255,95,143,0.22)" : "rgba(255,209,102,0.22)";
        rect(ctx, sx - 8, sy - 7, 16, 14, aura);
        rect(ctx, sx - 6, sy - 9, 2, 2, "#ffd166");
        rect(ctx, sx + 4, sy - 9, 2, 2, "#ffd166");
      }
      const bob = e.type === "bat" ? Math.round(Math.sin(elapsed * 10 + e.x) * 1.5) : 0;
      if (e.type === "bat") {
        const palette = e.flash > 0
          ? { B: "#ffffff", b: "#ffd6e6", r: "#ff5f8f" }
          : e.elite
            ? { B: "#e35d9a", b: "#5a1230", r: "#fff1a8" }
            : { B: "#7b6cf6", b: "#2c225c", r: "#ffd166" };
        drawSprite(ctx, BAT_SPR, palette, sx - 5, sy - 4 + bob);
      } else {
        const palette = e.flash > 0
          ? { B: "#ffffff", b: "#ffe0c2", r: "#ff5f8f" }
          : e.elite
            ? { B: "#ffb347", b: "#6b3212", r: "#fff1a8" }
            : { B: "#e07a4f", b: "#6b2f1e", r: "#ffd166" };
        drawSprite(ctx, CRAB_SPR, palette, sx - 5, sy - 3);
      }
      if (e.elite && e.hp < e.maxHp) {
        rect(ctx, sx - 4, sy - 11, 8, 1, "#ffd166");
        rect(ctx, sx - 4, sy - 11, Math.max(2, Math.round(8 * (e.hp / e.maxHp))), 1, "#ff5f8f");
      }
    }
  }

  function drawLanternReveal(ctx) {
    if (lanternTimer <= 0) return;
    const pulse = Math.floor(elapsed * 6) % 2 === 0;
    const glow = pulse ? "#ffe27a" : "#fff6c2";
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = tiles[r][c];
        let reveal = t === "O" || t === "E" || t === "G";
        if (!reveal && (t === "V" || t === "S")) {
          reveal = springs.some((s) => (s.x === c && s.y === r) || (s.valve.x === c && s.valve.y === r));
        }
        if (!reveal) {
          reveal = pickups.some((p) => !p.taken && p.x === c && p.y === r);
        }
        if (!reveal) continue;
        const x = c * TILE_W;
        const y = OY + r * TILE_H;
        rect(ctx, x + 1, y + 1, 6, 1, glow);
        rect(ctx, x + 1, y + 1, 1, 6, glow);
        rect(ctx, x + TILE_W - 7, y + 1, 6, 1, glow);
        rect(ctx, x + TILE_W - 2, y + 1, 1, 6, glow);
        rect(ctx, x + 1, y + TILE_H - 2, 6, 1, glow);
        rect(ctx, x + 1, y + TILE_H - 7, 1, 6, glow);
        rect(ctx, x + TILE_W - 7, y + TILE_H - 2, 6, 1, glow);
        rect(ctx, x + TILE_W - 2, y + TILE_H - 7, 1, 6, glow);
      }
    }
  }

  function drawBossOverlay(ctx) {
    if (!boss) return;
    const p = cfg.pal;
    const x = boss.x * TILE_W;
    const y = OY + boss.y * TILE_H;
    if (boss.alive) {
      // Boss health pips above the core tile.
      const pipY = Math.max(OY + 1, y - 4);
      for (let i = 0; i < boss.maxHp; i++) {
        rect(ctx, x + 2 + i * 6, pipY, 5, 2, i < boss.hp ? p.bossB : p.hudLine);
      }
      if (boss.telegraph > 0 || boss.pulse > 0) {
        for (const t of boss.dangerTiles) {
          const tx = t.x * TILE_W;
          const ty = OY + t.y * TILE_H;
          if (boss.telegraph > 0) {
            const blink = Math.floor(elapsed * 16) % 2 === 0;
            rect(ctx, tx + 1, ty + 1, TILE_W - 2, TILE_H - 2, blink ? "rgba(255,95,95,0.28)" : "rgba(255,138,76,0.14)");
            rect(ctx, tx + 2, ty + 2, TILE_W - 4, 1, p.bossDanger);
            rect(ctx, tx + 2, ty + TILE_H - 3, TILE_W - 4, 1, p.bossDanger);
            rect(ctx, tx + 2, ty + 2, 1, TILE_H - 4, p.bossDanger);
            rect(ctx, tx + TILE_W - 3, ty + 2, 1, TILE_H - 4, p.bossDanger);
          } else {
            rect(ctx, tx + 1, ty + 1, TILE_W - 2, TILE_H - 2, "rgba(255,209,102,0.45)");
            rect(ctx, tx + 4, ty + 4, TILE_W - 8, TILE_H - 8, "rgba(255,95,95,0.55)");
          }
        }
      }
    } else {
      // Broken core remains: treasure glint with a subtle vault glow.
      const glint = Math.floor(elapsed * 4) % 2;
      rect(ctx, x + 5, y + 6, 10, 6, p.bossDark);
      rect(ctx, x + 7, y + 7, 3, 3, p.bossB);
      rect(ctx, x + 11, y + 8, 2, 2, glint ? p.oreGlow : p.oreC);
    }
  }

  function drawPlayer(ctx) {
    const sx = Math.round(player.px * TILE_W + TILE_W / 2);
    const bob = player.moving ? Math.round(Math.sin(player.t * Math.PI) * -2) : 0;
    const sy = Math.round(OY + player.py * TILE_H + TILE_H / 2) + bob;
    if (lanternTimer > 0) {
      rect(ctx, sx - 16, sy - 13, 32, 26, "rgba(255,226,122,0.07)");
      rect(ctx, sx - 12, sy - 16, 24, 32, "rgba(255,226,122,0.05)");
    }
    if (speedTimer > 0) {
      const streak = Math.floor(elapsed * 12) % 2;
      const dir = player.faceX < 0 ? 1 : -1;
      rect(ctx, sx + dir * 9, sy - 4 + streak * 4, 4, 1, "#8fe3ff");
      rect(ctx, sx + dir * 11, sy + 1 - streak * 3, 3, 1, "#5cc4ff");
    }
    const blink = invuln > 0 && Math.floor(invuln * 18) % 2 === 0;
    if (!blink) {
      rect(ctx, sx - 5, sy + 7, 10, 2, "rgba(0,0,0,0.35)");
      drawSprite(ctx, SPR_MINER, PAL_MINER, sx - 6 - (player.faceX < 0 ? 1 : 0), sy - 8);
      rect(ctx, sx - 1 + player.faceX, sy - 5, 2, 2, "#fff6c2");
    }
    if (shieldTimer > 0) {
      const pulse = Math.floor(elapsed * 8) % 2 === 0;
      const col = pulse ? "#7ef2d0" : "#bffcf0";
      rect(ctx, sx - 9, sy - 10, 18, 1, col);
      rect(ctx, sx - 9, sy + 9, 18, 1, col);
      rect(ctx, sx - 10, sy - 9, 1, 18, col);
      rect(ctx, sx + 9, sy - 9, 1, 18, col);
      rect(ctx, sx - 7, sy - 12, 4, 1, "rgba(126,242,208,0.5)");
      rect(ctx, sx + 4, sy + 11, 4, 1, "rgba(126,242,208,0.5)");
    }
  }

  function drawPlayfield(ctx) {
    const p = cfg.pal;
    clear(ctx, p.bg);
    rect(ctx, 0, OY, W, ROWS * TILE_H, p.floorBot);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = tiles[r][c];
        if (t === "#") drawDirt(ctx, c, r);
        else if (t === "O") drawOre(ctx, c, r);
        else if (t === "E") drawExit(ctx, c, r);
        else if (t === "S") {
          const src = springs.find((s) => s.x === c && s.y === r) || springs[0];
          if (src) drawSpring(ctx, src, c, r);
          else drawFloor(ctx, c, r);
        } else if (t === "V") {
          const src = springs.find((s) => s.valve.x === c && s.valve.y === r) || springs[0];
          if (src) drawValve(ctx, src, c, r);
          else drawFloor(ctx, c, r);
        } else if (t === "D") drawDrain(ctx, c, r);
        else if (t === "G") drawCoreTile(ctx, c, r);
        else if (t === "=") drawBedrock(ctx, c, r);
        else drawFloor(ctx, c, r);
      }
    }

    // Water overlay on flooded floor cells.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const w = water[idxOf(c, r)];
        if (w !== 0 && isFloorTile(tiles[r][c])) drawWater(ctx, c, r, w);
      }
    }

    drawBossOverlay(ctx);
    drawRockHazards(ctx);
    drawLanternReveal(ctx);
    drawPickups(ctx);
    drawEnemies(ctx);

    for (const pcl of particles) {
      rect(ctx, Math.round(pcl.x), Math.round(pcl.y), pcl.size, pcl.size, pcl.color);
    }

    drawPlayer(ctx);

    for (const f of floaters) {
      const alpha = Math.max(0, Math.min(1, f.life / f.max));
      if (alpha <= 0) continue;
      text(ctx, f.text, Math.round(f.x), Math.round(f.y), {
        color: f.color,
        size: 8,
        align: "center",
      });
    }

    // Inline valve confirmation bubble.
    if (elapsed - lastValvePulse < 0.75) {
      const src = springs.find((s) => s.pulse > 0);
      if (src) {
        const label = src.on ? "FLOW ON" : "FLOW OFF";
        const lx = Math.max(38, Math.min(W - 38, src.valve.x * TILE_W + TILE_W / 2));
        const boxY = Math.min(H - 19, OY + src.valve.y * TILE_H + TILE_H + 1);
        rect(ctx, lx - 30, boxY, 60, 12, "rgba(12,10,8,0.85)");
        text(ctx, label, lx, boxY + 2, {
          color: src.on ? "#8fe3ff" : "#ffb08a",
          size: 8,
          align: "center",
        });
      }
    }

    // Exit hint when the lift is used too early.
    if (exitHint > 0 && state === "playing") {
      const msg = exitHintText || `NEED ${Math.max(0, oreTotal - ore)} MORE ORE`;
      const bw = Math.max(110, msg.length * 5 + 14);
      rect(ctx, W / 2 - bw / 2, 62, bw, 16, "rgba(10,8,6,0.88)");
      rect(ctx, W / 2 - bw / 2, 62, bw, 1, p.accent);
      rect(ctx, W / 2 - bw / 2, 77, bw, 1, p.accent);
      text(ctx, msg, W / 2, 66, { color: p.accent, size: 8, align: "center" });
    }

    // Bottom trim.
    rect(ctx, 0, OY + ROWS * TILE_H, W, H - (OY + ROWS * TILE_H), p.trim);

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, p.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, p.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, p.hudBright);
    text(ctx, `ORE ${ore}/${oreTotal}`, 6, 6, { color: p.accent, size: 8, align: "left" });
    text(ctx, `LV ${level}/${LEVEL_COUNT}`, 68, 6, { color: p.dim, size: 8, align: "left" });

    // Life pips.
    for (let i = 0; i < MAX_LIVES; i++) {
      const on = i < lives;
      const px = 112 + i * 9;
      const py = 6;
      const c1 = on ? (i < START_LIVES ? "#8fd4ff" : "#ff9bc2") : "#2c3038";
      const c2 = on ? (i < START_LIVES ? "#4aa8e0" : "#d05f85") : "#22262d";
      rect(ctx, px + 1, py, 5, 1, c1);
      rect(ctx, px, py + 1, 7, 3, c2);
      rect(ctx, px + 1, py + 4, 5, 2, c2);
      rect(ctx, px + 2, py + 6, 3, 1, c1);
    }

    // Active bonus chips with countdown bars.
    const effects = [];
    if (speedTimer > 0) effects.push({ label: "SPD", timer: speedTimer, max: 7, color: "#8fe3ff" });
    if (lanternTimer > 0) effects.push({ label: "LNT", timer: lanternTimer, max: 10, color: "#ffe27a" });
    if (shieldTimer > 0) effects.push({ label: "SHD", timer: shieldTimer, max: 9, color: "#7ef2d0" });
    if (multTimer > 0) effects.push({ label: "x2", timer: multTimer, max: 10, color: "#f5a6ff" });
    for (let i = 0; i < effects.length; i++) {
      const ef = effects[i];
      const ex = 172 + i * 24;
      rect(ctx, ex, 4, 21, 12, "rgba(8,10,14,0.75)");
      rect(ctx, ex, 4, 21, 1, ef.color);
      text(ctx, ef.label, ex + 10, 5, { color: ef.color, size: 7, align: "center" });
      const ratio = Math.max(0, Math.min(1, ef.timer / ef.max));
      rect(ctx, ex + 1, 15, 19, 2, "#222a33");
      rect(ctx, ex + 1, 15, Math.max(1, Math.round(19 * ratio)), 2, ef.color);
    }

    const urgent = timeLeft <= 12;
    text(ctx, `TIME ${Math.ceil(Math.max(0, timeLeft))}`, W - 6, 6, {
      color: urgent ? p.danger : p.text,
      size: 8,
      align: "right",
    });

    // Score readout on the small bottom trim? Keep trim clean; show score in toast area if needed.

    // Toast.
    if (toast && toast.timer > 0) {
      const tw = Math.min(W - 24, Math.max(86, toast.text.length * 5 + 16));
      const ty = 26;
      rect(ctx, W / 2 - tw / 2, ty, tw, 14, "rgba(8,8,10,0.86)");
      rect(ctx, W / 2 - tw / 2, ty, tw, 1, toast.color);
      rect(ctx, W / 2 - tw / 2, ty + 13, tw, 1, toast.color);
      text(ctx, toast.text, W / 2, ty + 3, { color: toast.color, size: 8, align: "center" });
    }

    // Level intro / clear banner.
    if (banner && banner.timer > 0) {
      const bw = 280;
      const bh = 50;
      const bx = W / 2 - bw / 2;
      const by = 74;
      const blink = banner.kind === "clear" && Math.floor(elapsed * 10) % 2 === 0;
      rect(ctx, bx, by, bw, bh, "rgba(7,8,12,0.86)");
      rect(ctx, bx, by, bw, 1, blink ? "#ffffff" : banner.accent);
      rect(ctx, bx, by + bh - 1, bw, 1, banner.accent);
      rect(ctx, bx, by, 1, bh, banner.accent);
      rect(ctx, bx + bw - 1, by, 1, bh, banner.accent);
      text(ctx, banner.title, W / 2, by + 7, { color: banner.accent, size: 10, align: "center" });
      for (let i = 0; i < banner.lines.length; i++) {
        text(ctx, banner.lines[i], W / 2, by + 22 + i * 11, {
          color: p.text,
          size: 7,
          align: "center",
        });
      }
    }

    // Damage flash frame.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, OY, W, 2, p.danger);
      rect(ctx, 0, H - 3, W, 2, p.danger);
      rect(ctx, 0, OY, 2, H - OY, p.danger);
      rect(ctx, W - 2, OY, 2, H - OY, p.danger);
    }

    if (state === "won") drawEndingOverlay(ctx);
    else if (state === "over") drawOverOverlay(ctx);
  }

  function drawEndingOverlay(ctx) {
    const p = cfg.pal;
    rect(ctx, 0, OY, W, H - OY, "rgba(4,8,12,0.6)");
    const bw = 276;
    const bh = 118;
    const bx = W / 2 - bw / 2;
    const by = 56;
    drawPanel(ctx, bx, by, bw, bh, "rgba(11,14,20,0.94)", "#6b4a2a", "#ffd166");
    text(ctx, "UNDERMINE SAVED!", W / 2, by + 10, { color: "#ffd166", size: 13, align: "center" });
    text(ctx, "Flint cracks the Guardian Core and rides the lift into daylight.", W / 2, by + 31, {
      color: p.text,
      size: 7,
      align: "center",
    });
    text(ctx, "The guild bells ring across all three strata.", W / 2, by + 43, {
      color: p.text,
      size: 7,
      align: "center",
    });
    text(ctx, `FINAL SCORE ${score}`, W / 2, by + 62, { color: "#ffe27a", size: 10, align: "center" });
    text(ctx, `LIVES LEFT ${lives}`, W / 2, by + 78, { color: p.good, size: 8, align: "center" });
    text(ctx, "PRESS A / START TO DIG AGAIN", W / 2, by + 96, {
      color: Math.floor(elapsed * 2.5) % 2 === 0 ? "#ffe27a" : "#c9963f",
      size: 8,
      align: "center",
    });
  }

  function drawOverOverlay(ctx) {
    const p = cfg.pal;
    rect(ctx, 0, OY, W, H - OY, "rgba(6,4,4,0.55)");
    const bw = 240;
    const bh = 66;
    const bx = W / 2 - bw / 2;
    const by = 84;
    drawPanel(ctx, bx, by, bw, bh, "rgba(18,9,9,0.94)", "#6b2e2e", p.danger);
    text(ctx, "SHIFT OVER", W / 2, by + 9, { color: p.danger, size: 12, align: "center" });
    text(ctx, `STRATUM ${level}/${LEVEL_COUNT}  ·  SCORE ${score}`, W / 2, by + 29, {
      color: p.text,
      size: 8,
      align: "center",
    });
    text(ctx, "RETRY TO REDIG THE UNDERMINE", W / 2, by + 44, {
      color: p.dim,
      size: 7,
      align: "center",
    });
  }

  // -- rendering: title screen ---------------------------------------------

  function drawTitle(ctx) {
    clear(ctx, "#080a0c");
    rect(ctx, 0, 0, W, 74, "#0b0e12");
    rect(ctx, 0, 74, W, 62, "#0d1014");
    rect(ctx, 0, 136, W, 104, "#090b0e");

    // Stalactite silhouette along the cave ceiling.
    for (let i = 0; i < 16; i++) {
      const x = i * 20 + ((i * 7) % 5);
      const hgt = 3 + ((i * 5 + 2) % 6);
      rect(ctx, x, 0, 6, hgt, "#12161b");
      rect(ctx, x + 2, hgt, 2, 2, "#12161b");
    }

    // Drifting dust motes.
    for (let i = 0; i < 20; i++) {
      const mx = ((i * 53 + Math.sin(elapsed * 0.45 + i * 1.7) * 16 + elapsed * (i % 2 ? 5 : -4)) % W + W) % W;
      const my = 22 + ((i * 37) % 132) + Math.sin(elapsed * 1.1 + i) * 4;
      const shade = i % 3 === 0 ? "#6b5b3e" : i % 3 === 1 ? "#4c5c66" : "#554433";
      rect(ctx, Math.round(mx), Math.round(my), 1, 1, shade);
    }

    text(ctx, "LDL-012  ·  UNDERMINE MINING GUILD", W / 2, 6, {
      color: "#9c8a6c",
      size: 7,
      align: "center",
    });

    // Original blocky logo lettering.
    drawPixelLogo(ctx, "DEEP", W / 2, 18, 4, "#ffd166", "#fff3c4", "#3b2410");
    drawPixelLogo(ctx, "EXCAVATION", W / 2, 49, 3, "#ffe4a3", "#fff8dc", "#3b2410");

    // Flanking emblem: drill-bit star on the left, ore chunk on the right.
    const flick = Math.floor(elapsed * 5) % 2 === 0;
    rect(ctx, 42, 30, 10, 10, "#2b1d12");
    rect(ctx, 46, 34, 2, 2, flick ? "#fff1a8" : "#ffd447");
    rect(ctx, 44, 32, 2, 2, "#ffd447");
    rect(ctx, 48, 32, 2, 2, "#d4911f");
    rect(ctx, 44, 36, 2, 2, "#d4911f");
    rect(ctx, 48, 36, 2, 2, "#ffd447");
    rect(ctx, 268, 32, 10, 8, "#2b1d12");
    rect(ctx, 270, 30, 4, 4, "#ffe27a");
    rect(ctx, 275, 33, 3, 5, "#ffd447");
    rect(ctx, 272, 36, 4, 2, "#d4911f");

    text(ctx, "FLINT BENEATH UNDERMINE", W / 2, 76, {
      color: "#ffe27a",
      size: 10,
      align: "center",
    });

    // Divider.
    rect(ctx, W / 2 - 110, 90, 96, 1, "#3b2d20");
    rect(ctx, W / 2 + 14, 90, 96, 1, "#3b2d20");
    rect(ctx, W / 2 - 4, 88, 8, 4, "#b98b2a");
    rect(ctx, W / 2 - 2, 89, 4, 2, "#ffe27a");

    text(ctx, "The old guild sealed Undermine for a reason.", W / 2, 97, {
      color: "#cdbfa8",
      size: 8,
      align: "center",
    });
    text(ctx, "Three strata. Rising floodwater. One stubborn miner.", W / 2, 108, {
      color: "#cdbfa8",
      size: 8,
      align: "center",
    });

    // Controls reminder.
    rect(ctx, W / 2 - 132, 122, 264, 17, "rgba(10,12,16,0.8)");
    rect(ctx, W / 2 - 132, 122, 264, 1, "#2c3a44");
    rect(ctx, W / 2 - 132, 138, 264, 1, "#2c3a44");
    text(ctx, "D-PAD MOVE / DIG     A DIG / VALVE", W / 2, 126, {
      color: "#dce9f2",
      size: 8,
      align: "center",
    });

    // Start prompt.
    const promptBlink = Math.floor(elapsed * 2.5) % 2 === 0;
    text(ctx, "PRESS A / START", W / 2, 147, {
      color: promptBlink ? "#fff3c4" : "#c9963f",
      size: 11,
      align: "center",
    });

    // Underground strata cross-section scene.
    const px = 12;
    const py = 166;
    const pw = 296;
    const ph = 62;
    drawPanel(ctx, px, py, pw, ph, "#0a0c0f", "#1d1410", "#6b4a2a");

    const ix = px + 2;
    const iw = pw - 4;
    // Band 1: Topsoil Tunnels.
    rect(ctx, ix, py + 2, iw, 20, "#3a2a1c");
    rect(ctx, ix, py + 2, iw, 2, "#4f6b38");
    rect(ctx, ix, py + 4, iw, 1, "#5b3d28");
    // Band 2: Crystal Seam.
    rect(ctx, ix, py + 22, iw, 20, "#16303a");
    rect(ctx, ix, py + 22, iw, 2, "#2f6470");
    // Band 3: Flooded Vault.
    rect(ctx, ix, py + 42, iw, ph - 44, "#0d1c2c");
    rect(ctx, ix, py + 42, iw, 2, "#27476b");
    rect(ctx, ix, py + ph - 4, iw, 2, "#1b4f6e");

    // Band labels.
    text(ctx, "1  TOPSOIL TUNNELS", ix + iw - 6, py + 6, { color: "#ffe0a8", size: 6, align: "right" });
    text(ctx, "2  CRYSTAL SEAM", ix + iw - 6, py + 26, { color: "#b5f0fa", size: 6, align: "right" });
    text(ctx, "3  FLOODED VAULT", ix + iw - 6, py + 46, { color: "#ffe2a0", size: 6, align: "right" });

    // Embedded ore and crystal glints in the strata.
    for (let i = 0; i < 9; i++) {
      const gx = ix + 14 + ((i * 31) % (iw - 28));
      const gy = py + 10 + ((i * 7) % 10);
      rect(ctx, gx, gy, 2, 2, i % 3 === 0 && flick ? "#fff3c4" : "#ffd447");
    }
    for (let i = 0; i < 9; i++) {
      const gx = ix + 18 + ((i * 37 + 11) % (iw - 34));
      const gy = py + 29 + ((i * 5) % 11);
      rect(ctx, gx, gy, 2, 3, i % 2 ? "#8ff5ff" : "#a78bfa");
      rect(ctx, gx, gy, 1, 1, "#ffffff");
    }
    for (let i = 0; i < 8; i++) {
      const gx = ix + 16 + ((i * 41 + 23) % (iw - 32));
      const gy = py + 49 + ((i * 5) % 10);
      rect(ctx, gx, gy, 2, 2, i % 2 ? "#ffd166" : "#5ef2a0");
    }

    // Tunnel arch and Flint in the cutaway.
    rect(ctx, 30, py + 20, 58, ph - 22, "#07090b");
    rect(ctx, 34, py + 16, 50, 6, "#07090b");
    rect(ctx, 40, py + 12, 38, 6, "#07090b");
    const lanternPulse = Math.sin(elapsed * 4.5) * 0.5 + 0.5;
    const glowAlpha = 0.08 + lanternPulse * 0.1;
    rect(ctx, 60, py + 18, 26, 22, `rgba(255,226,122,${glowAlpha.toFixed(2)})`);
    rect(ctx, 64, py + 14, 18, 32, `rgba(255,226,122,${(glowAlpha * 0.7).toFixed(2)})`);
    const flintBob = Math.round(Math.sin(elapsed * 2.2));
    // Lantern hanging near Flint.
    rect(ctx, 76, py + 29 + flintBob, 2, 5, "#6b4a1e");
    rect(ctx, 74, py + 34 + flintBob, 6, 7, "#ffd447");
    rect(ctx, 75, py + 35 + flintBob, 4, 5, "#fff6c2");
    drawSpriteScaled(ctx, SPR_MINER, PAL_MINER, 42, py + 24 + flintBob, 2);

    // Animated cave bats drifting through the seam.
    for (let i = 0; i < 3; i++) {
      const bx = 110 + ((i * 55 + elapsed * (13 + i * 3)) % 168);
      const by = py + 8 + i * 15 + Math.round(Math.sin(elapsed * 5 + i * 2) * 2);
      const col = i === 1 ? "#6fa3b5" : "#a58a5e";
      rect(ctx, bx, by, 2, 2, col);
      rect(ctx, bx - 3, by - 1, 3, 1, col);
      rect(ctx, bx + 2, by - 1, 3, 1, col);
      rect(ctx, bx - 5, by - 2, 2, 1, col);
      rect(ctx, bx + 4, by - 2, 2, 1, col);
    }

    // Animated water in the vault band.
    for (let i = 0; i < 16; i++) {
      const wx = ix + 120 + i * 10;
      const wave = Math.floor(elapsed * 4 + i) % 3;
      rect(ctx, wx, py + 53 + wave, 8, 2, "#2f8fe8");
      if (i % 3 === 0) rect(ctx, wx + 2, py + 55 + wave, 4, 1, "#b0d8ff");
    }
    // Drips.
    for (let i = 0; i < 3; i++) {
      const drop = ((elapsed * 22 + i * 19) % 26);
      rect(ctx, 92 + i * 88, py + 8 + drop, 1, 3, "#bfeaff");
    }

    text(ctx, "PRESS A / START TO ENTER THE SHAFT", W / 2, 232, {
      color: "#6f6252",
      size: 5,
      align: "center",
    });
  }

  // -- public interface -----------------------------------------------------

  reset(seed);

  return {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      startRun();
    },
    update(input, dt) {
      update(input, dt);
    },
    render(ctx) {
      if (!ctx) return;
      if (state === "title") {
        drawTitle(ctx);
      } else {
        drawPlayfield(ctx);
      }
    },
    getState() {
      if (state === "title") {
        return {
          state: "title",
          score: 0,
          level: 1,
          levels: LEVEL_COUNT,
          lives: START_LIVES,
          time: LEVELS[0].time,
          label: "DEEP EXCAVATION",
          message: "PRESS A / START",
        };
      }
      let label = `ORE ${ore}/${oreTotal}`;
      if (boss) {
        label += boss.alive ? `  CORE ${boss.hp}/${boss.maxHp}` : "  VAULT OPEN";
      }
      return {
        state,
        score,
        level,
        levels: LEVEL_COUNT,
        lives,
        time: Math.max(0, Math.round(timeLeft * 10) / 10),
        label,
        message: message || "",
      };
    },
  };
}
