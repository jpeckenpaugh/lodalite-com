// LDL-012 Deep Excavation — miner Flint beneath Undermine.
// Full campaign: 4 worlds / 12 stages.
//   World 1 UPPER UNDERMINE: Topsoil Tunnels (1-1), Crystal Seam (1-2),
//     Flooded Vault (1-3, Guardian Core).
//   World 2 THE DROWNED WORKS: Brine Sluice (2-1, safe B Pump intro),
//     Foreman Grask's Sump (2-2, named rival mini-boss),
//     Abyssal Reservoir (2-3, Abyssal Warden climax + reward + story).
//   World 3 OBSIDIAN GALLERY: Glassroot Gallery (3-1, safe X Charge intro),
//     Overseer Vale's Crucible (3-2, named rival), Molten Reliquary (3-3,
//     Cinder Colossus climax + ember key + story transition).
//   World 4 THE PRIMORDIAL VAULT: The Sunken Gauntlet (4-1, gauntlet),
//     Grask's Last Stand (4-2, rival rematch), The Primordial Engine (4-3,
//     multi-phase final boss + campaign epilogue + next cycle).
// Wave 3.1: Cycles 1-99 scale ore/rock/creature/boss durability, hazards,
//   bonuses and score, and mix the cycle into stage RNG.
// Controls: D-pad moves/digs, A Dig/Valve, B Sluice Pump (World 2+ mastery
//   verb: vents nearby floodwater and staggers creatures), X Seismic Charge
//   (World 3+ mastery verb: cracks adjacent rock/ore and staggers foes).
//   D-pad + A alone clears every stage. START/Home are shell-owned.
// Deterministic, pure module.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import {
  TIERS,
  TIER_KEYS,
  ascendStartCycle,
  cycleTuning,
  isTierUnlocked,
  mixCycleSeed,
  nextCycle,
  normalizeCycle,
  normalizeProgress,
  standardTierCycle,
  tierForKey,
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
const HUD_H = 20;
const COLS = 16;
const ROWS = 12;
const TILE_W = 20;
const TILE_H = 18;
const OY = HUD_H;
const START = { x: 1, y: 1 };
const NUM_LEVELS = 12;
const LEVEL_COUNT = NUM_LEVELS;
const WORLD1_LAST_INDEX = 2;
const NUM_WORLDS = 4;
const START_LIVES = 3;
const MAX_LIVES = 6;
const MAX_SCORE = 99999999;
const MOVE_TIME = 0.105;
const SPEED_MOVE_FACTOR = 0.62;
const BUFFER_TIME = 0.22;
const INVULN_TIME = 1.6;
const ROCK_WARN = 0.62;
const ROCK_FALL = 0.24;
const WORLDS = [
  { id: 1, name: "UPPER UNDERMINE" },
  { id: 2, name: "THE DROWNED WORKS" },
  { id: 3, name: "OBSIDIAN GALLERY" },
  { id: 4, name: "THE PRIMORDIAL VAULT" },
];
// Transition / story beat timings (seconds). Gameplay freezes during beats.
const LIFE_LOST_TIME = 0.95;
const DEFEAT_BEAT_TIME = 1.75;
const STAGE_CLEAR_TIME = 2.6;
const WORLD_CLEAR_TIME = 3.2;
const CAMPAIGN_CLEAR_TIME = 3.5;
const CLEAR_SKIP_DELAY = 0.4;
const CAMPAIGN_SKIP_DELAY = 0.8;
const SHAKE_TIME = 0.34;
const PUMP_COOLDOWN = 4.5;
const PUMP_RADIUS = 2;
const PUMP_STUN_TIME = 1.6;
const CHARGE_COOLDOWN = 4.2;
const CHARGE_RADIUS = 1;
const CHARGE_STUN_TIME = 1.5;

const WORLD1_CLEAR_TEXT =
  "The Flooded Vault drains and the lift rises into daylight. World 1 is " +
  "secured — but the guild's oldest maps mark a drowned lower works beneath " +
  "the vault. Flint rides the ore-lift down into the Drowned Works.";

const WORLD2_CLEAR_TEXT =
  "The Abyssal Warden shatters and the Abyssal Reservoir drains into the deep " +
  "sluice. The Drowned Works' lost ore rides the lift to daylight — but the " +
  "guild engine's hum points down, into the Obsidian Gallery.";

const WORLD3_CLEAR_TEXT =
  "The Cinder Colossus cools to black glass and the Molten Reliquary yields a " +
  "living ember key. Below the reliquary floor, the Primordial Vault grinds " +
  "open around its sleeping engine.";

const WORLD_CLEAR_INFO = {
  1: {
    subtitle: "UPPER UNDERMINE SECURED",
    text: WORLD1_CLEAR_TEXT,
    nextWorld: 2,
    nextName: "THE DROWNED WORKS",
    nextStage: "2-1 BRINE SLUICE · NEW VERB: B SLUICE PUMP",
    skip: "A / B SKIP — DESCEND TO THE DROWNED WORKS",
    wait: "FLINT RIDES THE ORE-LIFT DOWN...",
  },
  2: {
    subtitle: "THE DROWNED WORKS SECURED",
    text: WORLD2_CLEAR_TEXT,
    nextWorld: 3,
    nextName: "OBSIDIAN GALLERY",
    nextStage: "3-1 GLASSROOT GALLERY · NEW VERB: X SEISMIC CHARGE",
    skip: "A / B SKIP — DESCEND TO THE OBSIDIAN GALLERY",
    wait: "FLINT RIDES THE ORE-LIFT LOWER...",
  },
  3: {
    subtitle: "OBSIDIAN GALLERY SECURED",
    text: WORLD3_CLEAR_TEXT,
    nextWorld: 4,
    nextName: "THE PRIMORDIAL VAULT",
    nextStage: "4-1 THE SUNKEN GAUNTLET · GRASK RETURNS",
    skip: "A / B SKIP — DESCEND TO THE PRIMORDIAL VAULT",
    wait: "THE EMBER KEY OPENS THE VAULT LIFT...",
  },
};

const ENDING_MESSAGE =
  "The Primordial Engine falls silent and the Vault's deep roots unwind. " +
  "Flint carries the last ember key into daylight as Undermine's floods " +
  "recede and the guild bells ring. Far below, a new cycle hums awake.";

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

const SPR_RIVAL = [
  "....RRRR....",
  "...RrRRrR...",
  "..RRRRRRRR..",
  "..RggggggR..",
  "..RgYggYgR..",
  "..RggggggR..",
  "...RRRRRR...",
  "..ooOOOOoo..",
  ".oOOwOOwOOo.",
  ".oOOOOOOOOo.",
  "..oOOOOOOo..",
  "...oo..oo...",
  "..oo....oo..",
  ".oo......oo.",
];
const PAL_RIVAL = {
  R: "#d4552e",
  r: "#8a2f1c",
  g: "#2c3038",
  Y: "#ffd166",
  o: "#7a3b1f",
  O: "#b85a2a",
  w: "#ffe27a",
};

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

const PAL_OBSIDIAN = {
  bg: "#0b0712",
  hudBg: "#120a1a",
  hudLine: "#3a2242",
  hudBright: "#8a4a6a",
  text: "#f2e8ef",
  dim: "#b09ab0",
  accent: "#ff9e6b",
  danger: "#ff6b7a",
  good: "#7cf0c0",
  dirt: "#2f2438",
  dirtTop: "#4a3858",
  dirtBot: "#1a1322",
  dirtSide: "#241a2c",
  dirtSpeck: "#a07a9c",
  dirtDark: "#140e1a",
  floor: "#100a16",
  floorTop: "#1d1328",
  floorBot: "#08050c",
  floorCrack: "#2a1b36",
  bedrock: "#241c2a",
  bedrockTop: "#3d2f46",
  bedrockBot: "#120e18",
  bedrockEdge: "#ff9e6b",
  oreA: "#ffd0a0",
  oreB: "#ffb070",
  oreC: "#ff7a9c",
  oreD: "#b84a6a",
  oreGlow: "#fff2dc",
  springFrame: "#33283a",
  springRim: "#6a4a62",
  springDark: "#120b16",
  valveOn: "#5fd6a8",
  valveOnHi: "#c0ffe8",
  valveOff: "#d4607a",
  valveOffHi: "#ffb6c4",
  valveHub: "#ffd166",
  drainFrame: "#261e2e",
  drainInner: "#0a0610",
  drainGrate: "#9a7a94",
  drainWet: "#4a2a5c",
  exitReady: "#7cf0c0",
  exitReadyHi: "#e0fff8",
  exitDark: "#0b2420",
  exitLock: "#6a5678",
  exitLockHi: "#b8a4c8",
  bossA: "#ff7a4a",
  bossB: "#ffd166",
  bossGlow: "#fff2b0",
  bossDark: "#3a1818",
  bossDanger: "#ff5f6f",
  rock: "#7a6078",
  rockDark: "#3a2c3c",
  rockHi: "#c4a8c0",
  trim: "#08050c",
};

const PAL_OBSIDIAN_B = {
  ...PAL_OBSIDIAN,
  bg: "#120814",
  hudBg: "#1a0b18",
  hudLine: "#4a2840",
  hudBright: "#9c5078",
  accent: "#ffb347",
  good: "#8fe0c0",
  dirt: "#382434",
  dirtTop: "#563a4c",
  dirtBot: "#1f1320",
  dirtSpeck: "#b88aa4",
  oreB: "#ff8a70",
  oreC: "#ffd166",
  oreD: "#c98a3a",
  bossA: "#ff5f6b",
  bossB: "#ffb347",
};

const PAL_OBSIDIAN_C = {
  ...PAL_OBSIDIAN,
  bg: "#0c0508",
  hudBg: "#14070a",
  hudLine: "#45201f",
  hudBright: "#9c4a3a",
  accent: "#ffd166",
  danger: "#ff5f5f",
  dirt: "#402430",
  dirtTop: "#603848",
  dirtBot: "#221019",
  dirtSpeck: "#c08a90",
  oreA: "#ffe0b0",
  oreB: "#ff9e6b",
  oreC: "#ff6b8a",
  bossA: "#ff7043",
  bossB: "#ffd166",
};

const PAL_VAULT = {
  bg: "#050c0e",
  hudBg: "#071214",
  hudLine: "#17363a",
  hudBright: "#3f8a80",
  text: "#e4f6ef",
  dim: "#8fb3a8",
  accent: "#9cffe0",
  danger: "#ff6b8b",
  good: "#8cffc0",
  dirt: "#1e3434",
  dirtTop: "#31524c",
  dirtBot: "#102020",
  dirtSide: "#172a2a",
  dirtSpeck: "#7ab8a0",
  dirtDark: "#0b1818",
  floor: "#081414",
  floorTop: "#102828",
  floorBot: "#040b0c",
  floorCrack: "#183434",
  bedrock: "#14282a",
  bedrockTop: "#224644",
  bedrockBot: "#091617",
  bedrockEdge: "#ffd166",
  oreA: "#d6fff0",
  oreB: "#9cffe0",
  oreC: "#ffd166",
  oreD: "#c9963f",
  oreGlow: "#ffffff",
  springFrame: "#1c3436",
  springRim: "#3f6e6a",
  springDark: "#071212",
  valveOn: "#5fe0b0",
  valveOnHi: "#c0fff0",
  valveOff: "#d45b8f",
  valveOffHi: "#ffb0d0",
  valveHub: "#ffd166",
  drainFrame: "#162a2e",
  drainInner: "#040a0c",
  drainGrate: "#7aa6a0",
  drainWet: "#1a4f5c",
  exitReady: "#ffd166",
  exitReadyHi: "#fff6d0",
  exitDark: "#2a200c",
  exitLock: "#5d7a78",
  exitLockHi: "#a8c8c0",
  bossA: "#ffb347",
  bossB: "#9cffe0",
  bossGlow: "#ffffff",
  bossDark: "#103030",
  bossDanger: "#ff5f8f",
  rock: "#5a7a74",
  rockDark: "#2a3c3a",
  rockHi: "#b0d0c4",
  trim: "#040a0b",
};

const PAL_VAULT_B = {
  ...PAL_VAULT,
  bg: "#0d0808",
  hudBg: "#160c0b",
  hudLine: "#402424",
  hudBright: "#a0524a",
  accent: "#ffb347",
  good: "#ffd166",
  dirt: "#38282a",
  dirtTop: "#563c3c",
  dirtBot: "#1d1214",
  dirtSpeck: "#b89080",
  oreB: "#ffd166",
  oreC: "#ff8a6b",
  oreD: "#c05a3f",
  bossA: "#ff6b5f",
  bossB: "#ffd166",
};

const PAL_VAULT_C = {
  ...PAL_VAULT,
  bg: "#061014",
  hudBg: "#08181c",
  hudLine: "#1d4650",
  hudBright: "#4fa8a0",
  accent: "#ffe27a",
  good: "#9cffe0",
  dirt: "#203a44",
  dirtTop: "#355c66",
  dirtBot: "#10242a",
  dirtSpeck: "#84c4c4",
  oreA: "#ffffff",
  oreB: "#9cffe0",
  oreC: "#ffe27a",
  oreD: "#d4a43f",
  bossA: "#ffe27a",
  bossB: "#9cffe0",
  bossGlow: "#ffffff",
  bossDanger: "#ff5f9f",
};

const LEVELS = [
  {
    name: "TOPSOIL TUNNELS",
    style: "topsoil",
    story: "Flint enters the Undermine. Six amber ore veins hide beneath Topsoil Tunnels — dig them out and keep the spring floods off your boots.",
    clearLine: "Topsoil Tunnels are cleared. Flint pockets the amber ore and heads for the Crystal Seam.",
    bannerTitle: "STRATUM 1-1 · TOPSOIL TUNNELS",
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
    clearLine: "The Crystal Seam's gem-ore is hauled out and the cave vermin scatter into the dark.",
    bannerTitle: "STRATUM 1-2 · CRYSTAL SEAM",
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
    clearLine: "The Guardian Core falls silent and the Flooded Vault drains. The lift rises toward daylight — and toward the Drowned Works below.",
    bannerTitle: "STRATUM 1-3 · FLOODED VAULT",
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
    boss: { name: "GUARDIAN CORE", x: 8, y: 5, hp: 3, interval: 2.5, warn: 0.82, range: 4 },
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
  {
    name: "BRINE SLUICE",
    style: "brine",
    story: "Below the vault, old copper sluices still trickle brine into the Drowned Works. Flint tests his sluice hammer here — B vents nearby floodwater and staggers creatures; A and the D-pad still clear the way.",
    clearLine: "Brine Sluice runs dry and its copper-veined ore is hauled out. Somewhere deeper in the Sump, a rival foreman has heard the pick.",
    bannerTitle: "WORLD 2-1 · BRINE SLUICE",
    bannerLines: [
      "NEW: B SLUICE PUMP vents nearby floodwater and staggers creatures.",
      "Eight ore veins. Two valves. D-pad + A alone still clears every stage.",
    ],
    time: 80,
    ore: 8,
    oreScore: 105,
    clearBonus: 550,
    waterRadius: 3,
    spreadInterval: 0.78,
    recedeInterval: 0.11,
    drainInterval: 0.24,
    map: [
      "================",
      "=....#...#....#=",
      "=.#O#..#..#O#..=",
      "=..#...#SV#....=",
      "=.O#..#..O#..#.=",
      "=..#..#.#.#..#.=",
      "=.#O#.#...#.#O#=",
      "=..#..D....D.#.=",
      "=..#O#....#O#..=",
      "=...#...#...#..=",
      "=....#.....E...=",
      "================",
    ],
    springs: [{ x: 8, y: 3, valve: { x: 9, y: 3 }, offset: 0.7 }],
    drains: [{ x: 6, y: 7 }, { x: 11, y: 7 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 13, y: 1, type: "lantern" },
      { x: 5, y: 9, type: "shield" },
      { x: 13, y: 8, type: "life" },
    ],
    enemies: [{ x: 7, y: 8, type: "crab" }],
    rocks: [],
    boss: null,
    rival: null,
    waterColors: [
      { bright: "#2bb8c9", deep: "#126273", wave: "#b8fbff", mid: "#63e0ea" },
      { bright: "#3f9be0", deep: "#1b4d7a", wave: "#b8e4ff", mid: "#67b6f5" },
    ],
    pal: {
      bg: "#061416",
      hudBg: "#07181a",
      hudLine: "#164a4a",
      hudBright: "#2f8a82",
      text: "#e2f6f0",
      dim: "#86b3aa",
      accent: "#ffcf6b",
      danger: "#ff8a6b",
      good: "#6ff0b0",
      dirt: "#2a4038",
      dirtTop: "#3d5f52",
      dirtBot: "#172a24",
      dirtSide: "#213830",
      dirtSpeck: "#7ab39a",
      dirtDark: "#122019",
      floor: "#0a1b1c",
      floorTop: "#123033",
      floorBot: "#051012",
      floorCrack: "#1b3f42",
      bedrock: "#1b2c2e",
      bedrockTop: "#2f4a4c",
      bedrockBot: "#0c1819",
      bedrockEdge: "#7ab8a8",
      oreA: "#ffe9a8",
      oreB: "#ffcf6b",
      oreC: "#d49a3f",
      oreD: "#96671e",
      oreGlow: "#fffbe0",
      springFrame: "#2a3d3a",
      springRim: "#5d8a80",
      springDark: "#0c1a1a",
      valveOn: "#54cfa0",
      valveOnHi: "#b6ffe2",
      valveOff: "#c9664f",
      valveOffHi: "#ffb6a0",
      valveHub: "#ffd166",
      drainFrame: "#243a3e",
      drainInner: "#071012",
      drainGrate: "#7aa6a0",
      drainWet: "#1a4f5a",
      exitReady: "#6ff0b0",
      exitReadyHi: "#e0fff8",
      exitDark: "#0b2420",
      exitLock: "#6f8f88",
      exitLockHi: "#b0cfc8",
      bossA: "#ff8a5c",
      bossB: "#ffd166",
      bossGlow: "#fff1a8",
      bossDark: "#2a1810",
      bossDanger: "#ff5f5f",
      rock: "#6f857c",
      rockDark: "#354540",
      rockHi: "#b6c9c0",
      trim: "#07100f",
    },
  },
  {
    name: "FOREMAN GRASK'S SUMP",
    style: "sump",
    story: "Foreman Grask rigged the Sump's valves and turned its creatures loose to keep the lower ore for himself. Out-dig the rival foreman, crack his rig, and unseal the sump door.",
    clearLine: "Foreman Grask's rig sputters out and he retreats up the old shaft. The Sump door grinds open onto the Abyssal Reservoir.",
    bannerTitle: "WORLD 2-2 · FOREMAN GRASK'S SUMP",
    bannerLines: [
      "RIVAL: FOREMAN GRASK moves through the Sump and slams telegraphed floor tiles.",
      "Drive him off with A (or stagger him with B), drain the springs, and unseal the exit.",
    ],
    time: 105,
    ore: 9,
    oreScore: 115,
    clearBonus: 900,
    waterRadius: 4,
    spreadInterval: 0.6,
    recedeInterval: 0.09,
    drainInterval: 0.22,
    map: [
      "================",
      "=....#...#....#=",
      "=.#O#..#..#O#..=",
      "=..#..SV.#.#...=",
      "=.O#..#..#..#O.=",
      "=..#..#SV#...#.=",
      "=.#O#.#..#.#O#.=",
      "=..#..D..#D..#.=",
      "=.#O#..#O#..#O.=",
      "=..#..SV..#....=",
      "=....#....#..E.=",
      "================",
    ],
    springs: [
      { x: 6, y: 3, valve: { x: 7, y: 3 }, offset: 0.9 },
      { x: 7, y: 5, valve: { x: 8, y: 5 }, offset: 1.25 },
      { x: 6, y: 9, valve: { x: 7, y: 9 }, offset: 1.6 },
    ],
    drains: [{ x: 6, y: 7 }, { x: 10, y: 7 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 13, y: 1, type: "lantern" },
      { x: 4, y: 4, type: "shield" },
      { x: 10, y: 4, type: "life" },
      { x: 14, y: 10, type: "x2" },
    ],
    enemies: [
      { x: 8, y: 6, type: "bat" },
      { x: 5, y: 8, type: "crab" },
      { x: 11, y: 8, type: "bat" },
    ],
    rocks: [
      { x: 7, y: 6 },
      { x: 8, y: 4 },
    ],
    boss: null,
    rival: { name: "FOREMAN GRASK", x: 10, y: 6, hp: 3, interval: 2.3, warn: 0.85, range: 4 },
    waterColors: [
      { bright: "#d08a3a", deep: "#6b3a12", wave: "#ffe0a8", mid: "#e8a850" },
      { bright: "#3a8fa0", deep: "#164552", wave: "#b6f0ff", mid: "#62c0d0" },
      { bright: "#c0662a", deep: "#5a2a10", wave: "#ffcf9a", mid: "#e09050" },
    ],
    pal: {
      bg: "#150b08",
      hudBg: "#1b0f0a",
      hudLine: "#4d2a1a",
      hudBright: "#a6643c",
      text: "#f4e4d2",
      dim: "#b39680",
      accent: "#ffb347",
      danger: "#ff6b5f",
      good: "#8fe08f",
      dirt: "#4a3226",
      dirtTop: "#6b4835",
      dirtBot: "#2b1c14",
      dirtSide: "#3a271d",
      dirtSpeck: "#b08060",
      dirtDark: "#1f130d",
      floor: "#1a100b",
      floorTop: "#2b1a12",
      floorBot: "#0d0805",
      floorCrack: "#3a2418",
      bedrock: "#33262a",
      bedrockTop: "#4f3a3c",
      bedrockBot: "#1a1214",
      bedrockEdge: "#c98a5a",
      oreA: "#ffd9a0",
      oreB: "#ffb347",
      oreC: "#d47a2a",
      oreD: "#8f4a14",
      oreGlow: "#fff2d0",
      springFrame: "#3a2c28",
      springRim: "#75594a",
      springDark: "#160e0b",
      valveOn: "#63c98c",
      valveOnHi: "#c0ffd8",
      valveOff: "#c44f44",
      valveOffHi: "#ffb0a0",
      valveHub: "#ffd166",
      drainFrame: "#2c2428",
      drainInner: "#0b0705",
      drainGrate: "#8f7a70",
      drainWet: "#3a3a52",
      exitReady: "#8fe08f",
      exitReadyHi: "#e6ffe6",
      exitDark: "#102418",
      exitLock: "#94755a",
      exitLockHi: "#d4b490",
      bossA: "#ff7043",
      bossB: "#ffd166",
      bossGlow: "#fff2b0",
      bossDark: "#3a1410",
      bossDanger: "#ff5f5f",
      rock: "#7a665a",
      rockDark: "#3c2f28",
      rockHi: "#c4ad9c",
      trim: "#0e0806",
    },
  },
  {
    name: "ABYSSAL RESERVOIR",
    style: "abyss",
    story: "At the bottom of the Drowned Works, the Abyssal Reservoir feeds every sluice above. Crack the Abyssal Warden, drain the reservoir, haul its twelve deep-ore veins, and claim the guild's lost engine.",
    clearLine: "The Abyssal Warden shatters! Its deep ore is yours and the lost guild engine rises from the reservoir floor.",
    bannerTitle: "WORLD 2-3 · ABYSSAL RESERVOIR",
    bannerLines: [
      "Twelve deep-ore veins. Four valves. Elite creatures and the ABYSSAL WARDEN.",
      "Crack the Warden to unseal the lift — then ride the reservoir prize home.",
    ],
    time: 120,
    ore: 12,
    oreScore: 125,
    clearBonus: 1500,
    waterRadius: 4,
    spreadInterval: 0.5,
    recedeInterval: 0.085,
    drainInterval: 0.2,
    map: [
      "================",
      "=....#O#...#O#.=",
      "=.O#..#VS#..#O#=",
      "=..#O#...#O#..#=",
      "=.#..#SV...#.#.=",
      "=..#...#G..#...=",
      "=.#O#.#VS#..#O.=",
      "=..#O.DD...#O#.=",
      "=.#..#SV...#.#.=",
      "=..#O..D..D...#=",
      "=.#O#..#..#..E.=",
      "================",
    ],
    springs: [
      { x: 8, y: 2, valve: { x: 7, y: 2 }, offset: 1.0 },
      { x: 6, y: 4, valve: { x: 7, y: 4 }, offset: 1.3 },
      { x: 8, y: 6, valve: { x: 7, y: 6 }, offset: 1.65 },
      { x: 6, y: 8, valve: { x: 7, y: 8 }, offset: 2.0 },
    ],
    drains: [{ x: 6, y: 7 }, { x: 7, y: 7 }, { x: 7, y: 9 }, { x: 10, y: 9 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 14, y: 1, type: "lantern" },
      { x: 2, y: 3, type: "shield" },
      { x: 6, y: 3, type: "x2" },
      { x: 10, y: 6, type: "life" },
      { x: 6, y: 10, type: "speed" },
    ],
    enemies: [
      { x: 9, y: 1, type: "bat", elite: true },
      { x: 5, y: 6, type: "crab", elite: true },
      { x: 8, y: 9, type: "bat", elite: true },
    ],
    rocks: [
      { x: 8, y: 4 },
      { x: 9, y: 8 },
      { x: 5, y: 9 },
    ],
    boss: { name: "ABYSSAL WARDEN", x: 8, y: 5, hp: 4, interval: 2.2, warn: 0.8, range: 4 },
    rival: null,
    waterColors: [
      { bright: "#6a7bff", deep: "#2a2f8a", wave: "#d0d6ff", mid: "#96a0ff" },
      { bright: "#2bb8c9", deep: "#126273", wave: "#b8fbff", mid: "#63e0ea" },
      { bright: "#a06bff", deep: "#4a2a8a", wave: "#e0d0ff", mid: "#c09cff" },
      { bright: "#3a8fe8", deep: "#1b3c8c", wave: "#b0d6ff", mid: "#6ab0f5" },
    ],
    pal: {
      bg: "#080a18",
      hudBg: "#0a0d20",
      hudLine: "#232c5c",
      hudBright: "#4a5bb8",
      text: "#e8ecff",
      dim: "#929cd4",
      accent: "#ffd166",
      danger: "#ff7a8a",
      good: "#6cf0d0",
      dirt: "#2a2f52",
      dirtTop: "#3f4675",
      dirtBot: "#171a33",
      dirtSide: "#212648",
      dirtSpeck: "#8a94d0",
      dirtDark: "#12152b",
      floor: "#0d1026",
      floorTop: "#181d3f",
      floorBot: "#070917",
      floorCrack: "#242b58",
      bedrock: "#1a1e3a",
      bedrockTop: "#2e3566",
      bedrockBot: "#0c0f22",
      bedrockEdge: "#8fa0ff",
      oreA: "#a8f0ff",
      oreB: "#6cd8ff",
      oreC: "#c9a0ff",
      oreD: "#7a5ad8",
      oreGlow: "#ffffff",
      springFrame: "#26305a",
      springRim: "#5463a0",
      springDark: "#0b0f24",
      valveOn: "#5fd6c0",
      valveOnHi: "#c0fff4",
      valveOff: "#d4607a",
      valveOffHi: "#ffb6c4",
      valveHub: "#ffd166",
      drainFrame: "#242a52",
      drainInner: "#070917",
      drainGrate: "#8090d0",
      drainWet: "#1d3f70",
      exitReady: "#6cf0d0",
      exitReadyHi: "#e0fff8",
      exitDark: "#0b2428",
      exitLock: "#5d6a9a",
      exitLockHi: "#a8b6e8",
      bossA: "#a06bff",
      bossB: "#6cf0ff",
      bossGlow: "#f0f8ff",
      bossDark: "#1a103a",
      bossDanger: "#ff5f8a",
      rock: "#5c6aa0",
      rockDark: "#2a3258",
      rockHi: "#b0beff",
      trim: "#070914",
    },
  },
  {
    name: "GLASSROOT GALLERY",
    style: "obsidian",
    story: "Beneath the Drowned Works the rock turns to black glass. In Glassroot Gallery, Flint tests a seismic charge — X cracks nearby rock and ore and staggers creatures; D-pad and A still clear every seam.",
    clearLine: "Glassroot Gallery's glass-ore is bagged and the root shafts settle. Ahead, smoke rises from Overseer Vale's Crucible.",
    bannerTitle: "WORLD 3-1 · GLASSROOT GALLERY",
    bannerLines: [
      "NEW: X SEISMIC CHARGE cracks nearby rock/ore and staggers foes.",
      "Eight glass-ore veins. Two valves. D-pad + A alone still clears.",
    ],
    time: 85,
    ore: 8,
    oreScore: 115,
    clearBonus: 600,
    waterRadius: 3,
    spreadInterval: 0.74,
    recedeInterval: 0.1,
    drainInterval: 0.23,
    verbHint: "charge",
    map: [
      "================",
      "=....#...#....#=",
      "=.#O#..#..#O#..=",
      "=..#..VS.#....#=",
      "=.O#..#..#..#O.=",
      "=..#..#VS.#....=",
      "=.#O#.#..#.#O#.=",
      "=..#..D..#D..#.=",
      "=..#O#....#O#..=",
      "=...#...#...#..=",
      "=....#.......E.=",
      "================",
    ],
    springs: [
      { x: 7, y: 3, valve: { x: 6, y: 3 }, offset: 0.85 },
      { x: 8, y: 5, valve: { x: 7, y: 5 }, offset: 1.25 },
    ],
    drains: [{ x: 6, y: 7 }, { x: 10, y: 7 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 13, y: 1, type: "lantern" },
      { x: 5, y: 4, type: "shield" },
      { x: 10, y: 4, type: "life" },
      { x: 2, y: 9, type: "x2" },
    ],
    enemies: [
      { x: 7, y: 1, type: "bat" },
      { x: 8, y: 8, type: "crab" },
      { x: 10, y: 9, type: "bat" },
    ],
    rocks: [
      { x: 8, y: 4 },
      { x: 8, y: 6 },
      { x: 5, y: 9 },
    ],
    boss: null,
    rival: null,
    waterColors: [
      { bright: "#ff8844", deep: "#7a2a12", wave: "#ffd0a0", mid: "#ffb070" },
      { bright: "#a06bff", deep: "#4a2a8a", wave: "#e0d0ff", mid: "#c09cff" },
    ],
    pal: PAL_OBSIDIAN,
  },
  {
    name: "OVERSEER VALE'S CRUCIBLE",
    style: "crucible",
    story: "Overseer Vale runs the Crucible's glass furnaces and has turned its creatures loose to keep the ember seam for herself. Out-dig the overseer, crack her rig, and open the road to the Molten Reliquary.",
    clearLine: "Overseer Vale's rig collapses in a shower of sparks and she retreats toward the Reliquary. The Crucible gate grinds open.",
    bannerTitle: "WORLD 3-2 · OVERSEER VALE'S CRUCIBLE",
    bannerLines: [
      "RIVAL: OVERSEER VALE stalks the Crucible and slams telegraphed tiles.",
      "Ten ore veins, three springs, elite creatures. A (or X / B) drives her off.",
    ],
    time: 110,
    ore: 10,
    oreScore: 120,
    clearBonus: 1000,
    waterRadius: 4,
    spreadInterval: 0.6,
    recedeInterval: 0.09,
    drainInterval: 0.22,
    map: [
      "================",
      "=..#...#...#...=",
      "=.#O#..#O#..#O#=",
      "=..#SV#.#.#SV#.=",
      "=.O#..#O#..#O#.=",
      "=..#..#...#..#.=",
      "=.#O#..#...#O#.=",
      "=..#.DSV.#.D.#.=",
      "=..#O#.....#O#.=",
      "=...SV#...#..#.=",
      "=....#.......E.=",
      "================",
    ],
    springs: [
      { x: 4, y: 3, valve: { x: 5, y: 3 }, offset: 0.95 },
      { x: 11, y: 3, valve: { x: 12, y: 3 }, offset: 1.35 },
      { x: 6, y: 7, valve: { x: 7, y: 7 }, offset: 1.75 },
      { x: 4, y: 9, valve: { x: 5, y: 9 }, offset: 2.05 },
    ],
    drains: [{ x: 5, y: 7 }, { x: 11, y: 7 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 13, y: 1, type: "lantern" },
      { x: 4, y: 1, type: "shield" },
      { x: 10, y: 4, type: "x2" },
      { x: 7, y: 9, type: "life" },
    ],
    enemies: [
      { x: 5, y: 1, type: "bat" },
      { x: 12, y: 1, type: "crab" },
      { x: 8, y: 5, type: "bat", elite: true },
      { x: 9, y: 9, type: "crab" },
    ],
    rocks: [
      { x: 7, y: 5 },
      { x: 8, y: 8 },
      { x: 8, y: 9 },
    ],
    boss: null,
    rival: { name: "OVERSEER VALE", x: 10, y: 6, hp: 4, interval: 2.1, warn: 0.8, range: 4 },
    waterColors: [
      { bright: "#ff9e4a", deep: "#7a3a12", wave: "#ffe0b0", mid: "#ffb870" },
      { bright: "#d05a8a", deep: "#5a1a3a", wave: "#ffc0dc", mid: "#ff86b0" },
      { bright: "#a06bff", deep: "#4a2a8a", wave: "#e0d0ff", mid: "#c09cff" },
    ],
    pal: PAL_OBSIDIAN_B,
  },
  {
    name: "MOLTEN RELIQUARY",
    style: "reliquary",
    story: "At the gallery's heart, the Molten Reliquary feeds heat into every furnace above. Cool the Cinder Colossus, haul its twelve glass-ore veins, and claim the living ember key.",
    clearLine: "The Cinder Colossus cools to black glass. The living ember key drops into Flint's pack as the reliquary floor opens downward.",
    bannerTitle: "WORLD 3-3 · MOLTEN RELIQUARY",
    bannerLines: [
      "Twelve glass-ore veins. Four valves. Elite creatures and the CINDER COLOSSUS.",
      "Cool the Colossus to unseal the lift — claim the ember key and descend.",
    ],
    time: 120,
    ore: 12,
    oreScore: 130,
    clearBonus: 1600,
    waterRadius: 4,
    spreadInterval: 0.5,
    recedeInterval: 0.085,
    drainInterval: 0.2,
    map: [
      "================",
      "=....#O#...#O#.=",
      "=.#O#..#VS#..#.=",
      "=..#O#...#O#..#=",
      "=.#..#SV...#.#.=",
      "=..#...#G..#O..=",
      "=.#O#.#VS#..#O.=",
      "=..#O.DD...#O#.=",
      "=.#..#SV...#.#.=",
      "=..#O..D..D...#=",
      "=.#O#........E.=",
      "================",
    ],
    springs: [
      { x: 9, y: 2, valve: { x: 8, y: 2 }, offset: 1.0 },
      { x: 6, y: 4, valve: { x: 7, y: 4 }, offset: 1.3 },
      { x: 8, y: 6, valve: { x: 7, y: 6 }, offset: 1.65 },
      { x: 6, y: 8, valve: { x: 7, y: 8 }, offset: 2.0 },
    ],
    drains: [{ x: 6, y: 7 }, { x: 7, y: 7 }, { x: 7, y: 9 }, { x: 10, y: 9 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 14, y: 1, type: "lantern" },
      { x: 10, y: 5, type: "shield" },
      { x: 9, y: 8, type: "x2" },
      { x: 2, y: 9, type: "life" },
    ],
    enemies: [
      { x: 10, y: 1, type: "bat", elite: true },
      { x: 12, y: 4, type: "bat" },
      { x: 9, y: 9, type: "crab", elite: true },
      { x: 10, y: 8, type: "crab" },
    ],
    rocks: [
      { x: 8, y: 3 },
      { x: 9, y: 7 },
      { x: 8, y: 8 },
    ],
    boss: { name: "CINDER COLOSSUS", x: 8, y: 5, hp: 5, interval: 2.1, warn: 0.8, range: 4 },
    rival: null,
    waterColors: [
      { bright: "#ff6b3a", deep: "#7a1e10", wave: "#ffd0a0", mid: "#ff9860" },
      { bright: "#ffb347", deep: "#8a4a12", wave: "#fff0c0", mid: "#ffd070" },
      { bright: "#a06bff", deep: "#4a2a8a", wave: "#e0d0ff", mid: "#c09cff" },
      { bright: "#ff5f8a", deep: "#6a1a3a", wave: "#ffc0d8", mid: "#ff86ac" },
    ],
    pal: PAL_OBSIDIAN_C,
  },
  {
    name: "THE SUNKEN GAUNTLET",
    style: "gauntlet",
    story: "The ember key wakes a rusted lift into the Primordial Vault. Its first gallery is a gauntlet of old mining traps: four springs, elite vermin, loose ceiling rock and twelve pale ore veins.",
    clearLine: "The Sunken Gauntlet falls quiet. Beyond the last bulkhead, someone has barricaded the vault door — familiar bootprints cross the dust.",
    bannerTitle: "WORLD 4-1 · THE SUNKEN GAUNTLET",
    bannerLines: [
      "Twelve pale-ore veins. Four valves. Elite creatures and heavy cave-ins.",
      "No rival yet — cut through the gauntlet and reach the vault bulkhead.",
    ],
    time: 115,
    ore: 12,
    oreScore: 135,
    clearBonus: 1700,
    waterRadius: 4,
    spreadInterval: 0.48,
    recedeInterval: 0.085,
    drainInterval: 0.2,
    map: [
      "================",
      "=.....#....#..O=",
      "=.#O#..#.#O#..#=",
      "=..#SV#.#.#SV#.=",
      "=.O#..#O#O#..#.=",
      "=..#..#.#..#..#=",
      "=.#O#..#.#O#O#.=",
      "=..#.DSV.#.D.#.=",
      "=.O#O#.....#O#.=",
      "=...SV#...#..#.=",
      "=....#.......E.=",
      "================",
    ],
    springs: [
      { x: 4, y: 3, valve: { x: 5, y: 3 }, offset: 1.0 },
      { x: 11, y: 3, valve: { x: 12, y: 3 }, offset: 1.3 },
      { x: 6, y: 7, valve: { x: 7, y: 7 }, offset: 1.65 },
      { x: 4, y: 9, valve: { x: 5, y: 9 }, offset: 2.0 },
    ],
    drains: [{ x: 5, y: 7 }, { x: 11, y: 7 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 13, y: 1, type: "lantern" },
      { x: 5, y: 5, type: "shield" },
      { x: 10, y: 5, type: "x2" },
      { x: 14, y: 9, type: "life" },
    ],
    enemies: [
      { x: 3, y: 1, type: "bat" },
      { x: 10, y: 1, type: "crab" },
      { x: 12, y: 4, type: "bat", elite: true },
      { x: 12, y: 5, type: "bat" },
      { x: 8, y: 9, type: "crab", elite: true },
    ],
    rocks: [
      { x: 7, y: 3 },
      { x: 8, y: 8 },
      { x: 7, y: 9 },
    ],
    boss: null,
    rival: null,
    waterColors: [
      { bright: "#3fd0a8", deep: "#125a4a", wave: "#c8fff0", mid: "#7ce8c8" },
      { bright: "#3a8fe8", deep: "#1b3c8c", wave: "#b0d6ff", mid: "#6ab0f5" },
      { bright: "#7a6ff0", deep: "#352b82", wave: "#d0c4ff", mid: "#a08cf7" },
      { bright: "#5fd0e0", deep: "#165a6a", wave: "#d0fbff", mid: "#8ce8f0" },
    ],
    pal: PAL_VAULT,
  },
  {
    name: "GRASK'S LAST STAND",
    style: "stand",
    story: "Foreman Grask beat Flint to the Vault and has rigged its door with every charge he has left. This time there is no shaft to retreat up — crack his rig and break the last barricade.",
    clearLine: "Foreman Grask's rig finally gives out. He drops his detonator and steps aside — the Primordial Engine's chamber lies open.",
    bannerTitle: "WORLD 4-2 · GRASK'S LAST STAND",
    bannerLines: [
      "REMATCH: FOREMAN GRASK is faster, tougher and guards the vault door.",
      "Eleven pale-ore veins, four springs and elite creatures. Drive him off for good.",
    ],
    time: 120,
    ore: 11,
    oreScore: 140,
    clearBonus: 2000,
    waterRadius: 4,
    spreadInterval: 0.46,
    recedeInterval: 0.08,
    drainInterval: 0.19,
    map: [
      "================",
      "=..#...#...#..#=",
      "=.#O#.#O#.#O#.#=",
      "=..#SV#..#..VS.=",
      "=.O#..#O#O#..#.=",
      "=..#..#.#..#..#=",
      "=.#O#.#....#O#.=",
      "=..#.DSV.#.D.#.=",
      "=.O#O#..#O#..#.=",
      "=...SV#...#..#.=",
      "=....#.......E.=",
      "================",
    ],
    springs: [
      { x: 4, y: 3, valve: { x: 5, y: 3 }, offset: 1.0 },
      { x: 13, y: 3, valve: { x: 12, y: 3 }, offset: 1.35 },
      { x: 6, y: 7, valve: { x: 7, y: 7 }, offset: 1.7 },
      { x: 4, y: 9, valve: { x: 5, y: 9 }, offset: 2.05 },
    ],
    drains: [{ x: 5, y: 7 }, { x: 11, y: 7 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 12, y: 1, type: "lantern" },
      { x: 12, y: 4, type: "shield" },
      { x: 10, y: 5, type: "x2" },
      { x: 14, y: 9, type: "life" },
    ],
    enemies: [
      { x: 5, y: 1, type: "bat", elite: true },
      { x: 9, y: 1, type: "crab" },
      { x: 12, y: 5, type: "bat" },
      { x: 13, y: 5, type: "crab", elite: true },
    ],
    rocks: [
      { x: 4, y: 5 },
      { x: 7, y: 5 },
      { x: 7, y: 8 },
    ],
    boss: null,
    rival: { name: "FOREMAN GRASK", x: 10, y: 6, hp: 5, interval: 1.9, warn: 0.75, range: 4 },
    waterColors: [
      { bright: "#e8a04a", deep: "#7a4a18", wave: "#ffe4b8", mid: "#ffc070" },
      { bright: "#ff6b5f", deep: "#6a1e18", wave: "#ffc8b8", mid: "#ff9070" },
      { bright: "#3fd0a8", deep: "#125a4a", wave: "#c8fff0", mid: "#7ce8c8" },
    ],
    pal: PAL_VAULT_B,
  },
  {
    name: "THE PRIMORDIAL ENGINE",
    style: "engine",
    story: "At the root of the Primordial Vault, the guild's first engine still turns — and it does not intend to stop. Crack its three phases, haul the fifteen core-ore veins and end the long dig.",
    clearLine: "The Primordial Engine falls silent. Its roots unwind and the Vault's last ore rises toward daylight.",
    bannerTitle: "WORLD 4-3 · THE PRIMORDIAL ENGINE",
    bannerLines: [
      "FINAL CORE: THE PRIMORDIAL ENGINE shifts through THREE phases.",
      "Fifteen core-ore veins, four valves, elite guards. A alone can finish the dig.",
    ],
    time: 135,
    ore: 15,
    oreScore: 150,
    clearBonus: 3000,
    waterRadius: 4,
    spreadInterval: 0.44,
    recedeInterval: 0.08,
    drainInterval: 0.18,
    map: [
      "================",
      "=....#O#...#O#.=",
      "=.O#..#VS#..#O#=",
      "=..#O#..#O#..#.=",
      "=.#..#SV...#.#.=",
      "=..#O..#G..#O..=",
      "=.#O#.#VS#..#O.=",
      "=..#O.DD...#O#.=",
      "=.#O#..VS..#.#.=",
      "=..#O..D..D...#=",
      "=.#O#........E.=",
      "================",
    ],
    springs: [
      { x: 8, y: 2, valve: { x: 7, y: 2 }, offset: 1.0 },
      { x: 6, y: 4, valve: { x: 7, y: 4 }, offset: 1.3 },
      { x: 8, y: 6, valve: { x: 7, y: 6 }, offset: 1.6 },
      { x: 8, y: 8, valve: { x: 7, y: 8 }, offset: 1.95 },
    ],
    drains: [{ x: 6, y: 7 }, { x: 7, y: 7 }, { x: 7, y: 9 }, { x: 10, y: 9 }],
    pickups: [
      { x: 2, y: 1, type: "speed" },
      { x: 14, y: 1, type: "lantern" },
      { x: 10, y: 5, type: "shield" },
      { x: 12, y: 3, type: "x2" },
      { x: 2, y: 9, type: "life" },
    ],
    enemies: [
      { x: 10, y: 1, type: "bat", elite: true },
      { x: 6, y: 5, type: "crab", elite: true },
      { x: 8, y: 9, type: "bat" },
      { x: 12, y: 8, type: "crab", elite: true },
    ],
    rocks: [
      { x: 7, y: 3 },
      { x: 9, y: 7 },
      { x: 6, y: 9 },
    ],
    boss: {
      name: "THE PRIMORDIAL ENGINE",
      x: 8,
      y: 5,
      hp: 6,
      interval: 2.0,
      warn: 0.78,
      range: 5,
      phases: 3,
    },
    rival: null,
    waterColors: [
      { bright: "#5fd6e8", deep: "#165a7a", wave: "#d0fbff", mid: "#8ce8f5" },
      { bright: "#3fd0a8", deep: "#125a4a", wave: "#c8fff0", mid: "#7ce8c8" },
      { bright: "#ffd166", deep: "#7a5a1a", wave: "#fff2c0", mid: "#ffe090" },
      { bright: "#a06bff", deep: "#4a2a8a", wave: "#e0d0ff", mid: "#c09cff" },
    ],
    pal: PAL_VAULT_C,
  },
];

const FAIL_MESSAGES = {
  flood: "The Undermine flood swept Flint out of the tunnels. The ore stays buried.",
  enemy: "Cave creatures drove Flint out of the Undermine. The shaft falls silent.",
  rock: "A falling ceiling rock ended Flint's shift in the Undermine.",
  boss: "The Guardian Core's shockwave sealed Flint out of the Flooded Vault.",
  rival: "Foreman Grask's slam drove Flint out of the Sump. The lower ore stays locked.",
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

function wrapLines(str, maxChars = 42) {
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

function mix32(n) {
  let x = (Number(n) || 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function fmtMul(value) {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, "");
}

// ---------------------------------------------------------------------------
// Game factory.
// ---------------------------------------------------------------------------

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let runSeed = seed;
  let progressState = normalizeProgress(progress);
  let selectedTierKey = "easy";
  let rng = createRng(runSeed);
  let state = "title";
  let level = 1;
  let levelIndex = 0;
  let score = 0;
  let lives = START_LIVES;
  let timeLeft = LEVELS[0].time;
  let message = "PRESS A / START";
  let elapsed = 0;
  let totalTime = 0;
  let titleTime = 0;
  let cfg = LEVELS[0];
  let world = 1;
  let stage = 1;
  let cycle = 1;
  let tuning = cycleTuning(1);
  let tiles = makeEmptyGrid();
  let water = new Uint8Array(COLS * ROWS);
  let springs = [];
  let drains = [];
  let ore = 0;
  let oreTotal = LEVELS[0].ore;
  let oreHp = new Int16Array(COLS * ROWS);
  let oreHpMax = 1;
  let pickups = [];
  let enemies = [];
  let rocks = [];
  let boss = null;
  let rival = null;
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
  let pumpCd = 0;
  let pumpFlash = 0;
  let chargeCd = 0;
  let chargeFlash = 0;
  let verbHintTimer = 0;
  let toast = null;
  let banner = null;
  let beat = null;
  let stageCheckpoint = null;
  let winCheckpoint = null;
  let restoredCheckpoint = null;
  let titleMenuSel = "new";
  let effSpread = 0.8;
  let effRecede = 0.11;
  let effDrain = 0.24;
  let effWaterRadius = 3;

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
    if (t === "O") return oreHp[idxOf(x, y)] <= 1;
    return t !== null && (t === "." || t === "#" || t === "E");
  };
  const canExit = () =>
    ore >= oreTotal && (!boss || !boss.alive) && (!rival || !rival.alive);

  const worldNameOf = (w) => (WORLDS[w - 1] ? WORLDS[w - 1].name : WORLDS[0].name);
  const stageNameOf = (idx) => (LEVELS[clampIndex(idx)] || LEVELS[0]).name;
  const clampIndex = (idx) => Math.max(0, Math.min(NUM_LEVELS - 1, idx));
  const scaledHp = (base) => Math.max(1, Math.ceil(base * tuning.enemyHpMul));
  const clampScore = (v) => Math.max(0, Math.min(MAX_SCORE, Math.floor(v)));
  const fmtMulSafe = (v) => fmtMul(v);

  function setCycle(value) {
    cycle = normalizeCycle(value, 1);
    tuning = cycleTuning(cycle);
  }

  function targetCycleForTier(key) {
    const tierKey = TIER_KEYS.includes(key) ? key : "easy";
    if (tierKey === "ascend") return ascendStartCycle(progressState);
    return standardTierCycle(tierKey) || 1;
  }

  function titleCycleForTier(key) {
    if (restoredCheckpoint && tierKeyForCycle(restoredCheckpoint.cycle) === key) {
      return restoredCheckpoint.cycle;
    }
    return targetCycleForTier(key);
  }

  // -- feedback helpers -----------------------------------------------------

  function addScore(base) {
    const mult = multTimer > 0 ? 2 : 1;
    const gained = clampScore(Math.round(base * mult * tuning.scoreMul));
    score = clampScore(score + gained);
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

  function loadLevel(index) {
    const safe = clampIndex(index);
    levelIndex = safe;
    cfg = LEVELS[safe];
    level = safe + 1;
    world = Math.floor(safe / 3) + 1;
    stage = (safe % 3) + 1;
    const cycleSeed = mixCycleSeed(runSeed, cycle);
    rng = createRng(
      (mix32(cycleSeed ^ Math.imul(world, 0x9e3779b9) ^ stage) || 1) >>> 0,
    );
    tiles = cfg.map.map((row) => row.split(""));
    water = new Uint8Array(COLS * ROWS);
    ore = 0;
    oreTotal = 0;
    oreHp = new Int16Array(COLS * ROWS);
    oreHpMax = Math.max(1, Math.ceil(tuning.enemyHpMul));
    // Higher cycles add deep bonus veins (objective scales with enemyHpMul).
    const extraOre = Math.max(0, Math.min(4, Math.ceil((tuning.enemyHpMul - 1) / 2)));
    if (extraOre > 0) {
      const candidates = [];
      for (let r = 1; r < ROWS - 1; r++) {
        for (let c = 1; c < COLS - 1; c++) {
          if (tiles[r][c] !== ".") continue;
          if (Math.abs(c - START.x) + Math.abs(r - START.y) <= 2) continue;
          if (c === 13 && r === 10) continue;
          candidates.push({ x: c, y: r });
        }
      }
      for (let n = 0; n < extraOre && candidates.length > 0; n++) {
        const pick = rng.int(0, candidates.length - 1);
        const cell = candidates.splice(pick, 1)[0];
        tiles[cell.y][cell.x] = "O";
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (tiles[r][c] === "O") {
          oreTotal += 1;
          oreHp[idxOf(c, r)] = oreHpMax;
        }
      }
    }
    effWaterRadius = cfg.waterRadius;
    effSpread = cfg.spreadInterval / tuning.pressureMul;
    effRecede = cfg.recedeInterval;
    effDrain = cfg.drainInterval / tuning.pressureMul;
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
      cooldown: (0.7 + i * 0.55) / tuning.pressureMul,
      impactFlash: 0,
      hp: scaledHp(1),
      maxHp: scaledHp(1),
    }));
    boss = cfg.boss
      ? {
          name: cfg.boss.name || "GUARDIAN CORE",
          x: cfg.boss.x,
          y: cfg.boss.y,
          hp: scaledHp(cfg.boss.hp),
          maxHp: scaledHp(cfg.boss.hp),
          alive: true,
          attackTimer: 1.8,
          telegraph: 0,
          pulse: 0,
          dangerTiles: [],
          hitFlash: 0,
          interval: cfg.boss.interval / tuning.pressureMul,
          warn: cfg.boss.warn / Math.sqrt(tuning.pressureMul),
          range: cfg.boss.range,
          phase: 1,
          phaseCount: Math.max(1, cfg.boss.phases || 1),
        }
      : null;
    rival = cfg.rival
      ? {
          name: cfg.rival.name || "FOREMAN GRASK",
          x: cfg.rival.x,
          y: cfg.rival.y,
          spawnX: cfg.rival.x,
          spawnY: cfg.rival.y,
          hp: scaledHp(cfg.rival.hp),
          maxHp: scaledHp(cfg.rival.hp),
          alive: true,
          hitFlash: 0,
          stun: 0,
          telegraph: 0,
          pulse: 0,
          dangerTiles: [],
          moveTimer: 0.5,
          attackTimer: 1.6,
          interval: cfg.rival.interval / tuning.pressureMul,
          warn: cfg.rival.warn / Math.sqrt(tuning.pressureMul),
          range: cfg.rival.range,
        }
      : null;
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
    pumpCd = 0;
    pumpFlash = 0;
    chargeCd = 0;
    chargeFlash = 0;
    verbHintTimer = cfg.verbHint ? 14 : 0;
    toast = null;
    beat = null;
    timeLeft = cfg.time;
    banner = makeIntroBanner(safe);
    message = cfg.story;
    stageCheckpoint = makeStageCheckpoint();
  }

  function makeEnemy(e, i) {
    const elite = !!e.elite;
    const type = e.type || "bat";
    const hp = scaledHp(elite ? 2 : 1);
    const baseDur = type === "bat" ? (elite ? 0.29 : 0.38) : elite ? 0.45 : 0.56;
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
      moveTimer: (0.25 + i * 0.17) / tuning.pressureMul,
      moveDur: Math.max(0.14, baseDur / tuning.pressureMul),
      stun: 0,
      flash: 0,
      dead: false,
    };
  }

  function makeStageCheckpoint() {
    return {
      v: 1,
      seed: runSeed,
      level: levelIndex + 1,
      world,
      stage,
      score,
      lives,
      cycle,
    };
  }

  function validateCheckpoint(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > NUM_LEVELS) return null;
    const def = LEVELS[levelN - 1];
    if (!def) return null;
    const worldN = Math.floor((levelN - 1) / 3) + 1;
    const stageN = ((levelN - 1) % 3) + 1;
    if (worldN < 1 || worldN > NUM_WORLDS) return null;
    if (Number(raw.world) !== worldN || Number(raw.stage) !== stageN) return null;
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > MAX_SCORE) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > MAX_LIVES) return null;
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: worldN,
      stage: stageN,
      score: Math.floor(scoreN),
      lives: livesN,
      cycle: normalizeCycle(raw.cycle, 1),
    };
  }

  function resetRunState(newSeed) {
    runSeed = newSeed;
    rng = createRng(runSeed);
    score = 0;
    lives = START_LIVES;
    level = 1;
    levelIndex = 0;
    cfg = LEVELS[0];
    world = 1;
    stage = 1;
    elapsed = 0;
    totalTime = 0;
    titleTime = 0;
    ore = 0;
    oreTotal = LEVELS[0].ore;
    oreHp = new Int16Array(COLS * ROWS);
    oreHpMax = 1;
    timeLeft = LEVELS[0].time;
    tiles = makeEmptyGrid();
    water = new Uint8Array(COLS * ROWS);
    springs = [];
    drains = [];
    pickups = [];
    enemies = [];
    rocks = [];
    boss = null;
    rival = null;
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
    pumpCd = 0;
    pumpFlash = 0;
    chargeCd = 0;
    chargeFlash = 0;
    verbHintTimer = 0;
    toast = null;
    banner = null;
    beat = null;
    stageCheckpoint = null;
    winCheckpoint = null;
    restoredCheckpoint = null;
    titleMenuSel = "new";
    effSpread = LEVELS[0].spreadInterval;
    effRecede = LEVELS[0].recedeInterval;
    effDrain = LEVELS[0].drainInterval;
    effWaterRadius = LEVELS[0].waterRadius;
    setCycle(1);
  }

  function applyCheckpoint(cp) {
    resetRunState(cp.seed);
    setCycle(cp.cycle);
    score = cp.score;
    lives = cp.lives;
    elapsed = 0;
    totalTime = 0;
    state = "playing";
    restoredCheckpoint = null;
    titleMenuSel = "new";
    loadLevel(cp.level - 1);
  }

  function startRun() {
    const key = TIER_KEYS.includes(selectedTierKey) ? selectedTierKey : "easy";
    if (
      restoredCheckpoint &&
      titleMenuSel === "continue" &&
      tierKeyForCycle(restoredCheckpoint.cycle) === key
    ) {
      const cp = restoredCheckpoint;
      applyCheckpoint(cp);
      return true;
    }
    if (!isTierUnlocked(key, progressState)) {
      const tier = tierForKey(key) || TIERS[0];
      message = `${tier.name} LOCKED — CLEAR THE PREVIOUS TIER`;
      return false;
    }
    const keepSeed = runSeed;
    resetRunState(keepSeed);
    setCycle(targetCycleForTier(key));
    state = "playing";
    loadLevel(0);
    return true;
  }

  function reset(newSeed = 1, options = {}) {
    const opts = options || {};
    progressState = normalizeProgress(opts.progress);
    resetRunState(newSeed);
    state = "title";
    levelIndex = 0;
    cfg = LEVELS[0];
    world = 1;
    stage = 1;
    restoredCheckpoint = validateCheckpoint(opts.checkpoint);
    if (restoredCheckpoint) {
      levelIndex = restoredCheckpoint.level - 1;
      cfg = LEVELS[levelIndex] || LEVELS[0];
      world = restoredCheckpoint.world;
      stage = restoredCheckpoint.stage;
      selectedTierKey = tierKeyForCycle(restoredCheckpoint.cycle);
      setCycle(restoredCheckpoint.cycle);
      titleMenuSel = "continue";
      message = "CONTINUE OR NEW RUN — PRESS A / START";
    } else {
      selectedTierKey = "easy";
      setCycle(targetCycleForTier(selectedTierKey));
      titleMenuSel = "new";
      message = "PRESS A / START";
    }
    if (opts.skipTitle === true) {
      if (restoredCheckpoint) {
        applyCheckpoint(restoredCheckpoint);
      } else {
        state = "playing";
        setCycle(targetCycleForTier(selectedTierKey));
        loadLevel(0);
      }
    }
  }

  // -- player damage / progress --------------------------------------------

  function fail(cause) {
    if (state !== "playing" || beat) return;
    lives = 0;
    startLifeBeat(cause, true);
  }

  function startLifeBeat(cause, final) {
    const cell = playerCell();
    hitFlash = final ? 0.6 : 0.45;
    const colors = final
      ? ["#ff8a6b", "#ffd166", "#ffffff", cfg.pal.danger]
      : [cfg.pal.danger, "#ffd166", "#ffb08a"];
    spawnBurst(cell.x, cell.y, colors, final ? 24 : 14, final ? 96 : 66);
    spawnFloater(cell.x, cell.y, final ? "FLINT DOWN" : "-1 LIFE", cfg.pal.danger);
    beat = {
      type: final ? "defeat" : "hit",
      timer: final ? DEFEAT_BEAT_TIME : LIFE_LOST_TIME,
      dur: final ? DEFEAT_BEAT_TIME : LIFE_LOST_TIME,
      cause: cause || "flood",
      causeLabel: String(cause || "flood").toUpperCase(),
      lives,
      hitStop: 0.12,
      emberTimer: 0.12,
    };
    if (final) {
      lives = 0;
      if (cause === "boss" && boss) {
        message = `${boss.name}'s shockwave sealed Flint out of ${cfg.name}.`;
      } else if (cause === "rival" && rival) {
        message = `${rival.name}'s slam drove Flint out of ${cfg.name}.`;
      } else {
        message = FAIL_MESSAGES[cause] || "Flint fell in the Undermine.";
      }
      beat.failMessage = message;
    } else {
      message = `${beat.causeLabel} HIT — ${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT`;
    }
  }

  function respawnPlayer() {
    player = makePlayer();
    bufferedDir = null;
    bufferTimer = 0;
    aBuffer = 0;
    lock = 0.32;
    invuln = INVULN_TIME;
    resetEnemiesToSpawns();
    if (rival && rival.alive) {
      rival.x = rival.spawnX;
      rival.y = rival.spawnY;
      rival.telegraph = 0;
      rival.pulse = 0;
      rival.dangerTiles = [];
      rival.stun = 0;
      rival.attackTimer = 1.4;
      rival.moveTimer = 0.6;
    }
  }

  function finishRun() {
    state = "won";
    beat = null;
    banner = null;
    toast = null;
    stageCheckpoint = null;
    message = ENDING_MESSAGE;
  }

  function startClearBeat(kind, bonus, pendingIndex) {
    const dur =
      kind === "campaign"
        ? CAMPAIGN_CLEAR_TIME
        : kind === "worldclear"
          ? WORLD_CLEAR_TIME
          : STAGE_CLEAR_TIME;
    beat = {
      type: kind,
      timer: dur,
      dur,
      bonus,
      pendingIndex,
      cascadeTimer: 0.1,
      world: kind === "worldclear" ? world : undefined,
    };
    banner = null;
    toast = null;
    if (kind === "campaign") {
      winCheckpoint = {
        v: 1,
        seed: runSeed,
        level: 1,
        world: 1,
        stage: 1,
        score: 0,
        lives: START_LIVES,
        cycle: nextCycle(cycle),
      };
      message = ENDING_MESSAGE;
    } else if (kind === "worldclear") {
      message = (WORLD_CLEAR_INFO[world] || WORLD_CLEAR_INFO[1]).text;
    } else {
      message = cfg.clearLine || `${cfg.name} cleared.`;
    }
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
    if (invuln > 0 || state !== "playing" || beat) return;
    lives -= 1;
    if (lives <= 0) {
      lives = 0;
      startLifeBeat(cause, true);
      return;
    }
    startLifeBeat(cause, false);
  }

  function collectOre(gx, gy) {
    ore += 1;
    const gained = addScore(cfg.oreScore || 100);
    spawnBurst(gx, gy, [cfg.pal.oreA, cfg.pal.oreB, cfg.pal.oreGlow], 12, 62);
    spawnFloater(gx, gy, `+${gained}`, cfg.pal.oreGlow);
    if (ore === oreTotal) {
      if (boss && boss.alive) {
        showToast(`ALL ORE FOUND — BREAK THE ${boss.name}!`, cfg.pal.accent);
      } else if (rival && rival.alive) {
        showToast(`ALL ORE FOUND — BEAT ${rival.name}!`, cfg.pal.accent);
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
      const i = idxOf(gx, gy);
      if (oreHp[i] > 1) {
        oreHp[i] -= 1;
        const chip = addScore(2);
        spawnBurst(gx, gy, [cfg.pal.oreC, cfg.pal.oreD, cfg.pal.oreSpeck || cfg.pal.dirtSpeck], 7, 46);
        spawnFloater(gx, gy, `+${chip}`, cfg.pal.oreB);
        return true;
      }
      tiles[gy][gx] = ".";
      oreHp[i] = 0;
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
        speedTimer = Math.max(speedTimer, 7 * tuning.bonusMul);
        break;
      case "lantern":
        lanternTimer = Math.max(lanternTimer, 10 * tuning.bonusMul);
        break;
      case "shield":
        shieldTimer = Math.max(shieldTimer, 9 * tuning.bonusMul);
        break;
      case "life":
        lives = Math.min(MAX_LIVES, lives + 1);
        break;
      case "x2":
        multTimer = Math.max(multTimer, 10 * tuning.bonusMul);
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
    if (state !== "playing" || beat) return;
    const timeBonus = Math.ceil(Math.max(0, timeLeft)) * 5;
    const total = addScore((cfg.clearBonus || 250) + timeBonus);
    const cell = playerCell();
    spawnBurst(cell.x, cell.y, [cfg.pal.accent, cfg.pal.oreGlow, cfg.pal.good, "#ffffff"], 20, 78);
    spawnFloater(cell.x, cell.y, `+${total}`, cfg.pal.accent);
    if (levelIndex >= NUM_LEVELS - 1) {
      startClearBeat("campaign", total, -1);
    } else if (levelIndex % 3 === 2) {
      startClearBeat("worldclear", total, levelIndex + 1);
    } else {
      startClearBeat("stageclear", total, levelIndex + 1);
    }
  }

  function playerCell() {
    if (player.moving && player.t > 0.45) return { x: player.toX, y: player.toY };
    return { x: player.cx, y: player.cy };
  }

  // -- World 2 mastery verb: Sluice Pump (B) ---------------------------------

  function tryPump(input) {
    if (world < 2 || pumpCd > 0 || state !== "playing" || beat) return false;
    if (!isHit(input, B)) return false;
    pumpCd = Math.max(1.2, PUMP_COOLDOWN / tuning.bonusMul);
    pumpFlash = 0.45;
    const cell = playerCell();
    let cleared = 0;
    for (let dy = -PUMP_RADIUS; dy <= PUMP_RADIUS; dy++) {
      for (let dx = -PUMP_RADIUS; dx <= PUMP_RADIUS; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > PUMP_RADIUS) continue;
        const nx = cell.x + dx;
        const ny = cell.y + dy;
        if (!inBounds(nx, ny)) continue;
        const idx = idxOf(nx, ny);
        if (water[idx] !== 0) {
          water[idx] = 0;
          cleared += 1;
          spawnBurst(nx, ny, [cfg.waterColors[0]?.wave || "#b8fbff", "#ffffff", cfg.pal.good], 4, 34);
        }
      }
    }
    let stunned = 0;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.abs(e.x - cell.x) + Math.abs(e.y - cell.y);
      if (d <= PUMP_RADIUS + 0.5) {
        e.stun = Math.max(e.stun, PUMP_STUN_TIME);
        e.moving = false;
        e.t = 0;
        e.px = e.x;
        e.py = e.y;
        stunned += 1;
      }
    }
    if (rival && rival.alive) {
      const d = Math.abs(rival.x - cell.x) + Math.abs(rival.y - cell.y);
      if (d <= PUMP_RADIUS + 1) {
        rival.stun = Math.max(rival.stun, PUMP_STUN_TIME + 0.4);
        rival.telegraph = 0;
        rival.pulse = 0;
        rival.dangerTiles = [];
        rival.attackTimer = Math.max(rival.attackTimer, 1.2);
        stunned += 1;
      }
    }
    if (boss && boss.alive) {
      const d = Math.abs(boss.x - cell.x) + Math.abs(boss.y - cell.y);
      if (d <= 1) {
        boss.telegraph = 0;
        boss.pulse = 0;
        boss.dangerTiles = [];
        boss.attackTimer = Math.max(boss.attackTimer, 1.1);
      }
    }
    const reward = cleared > 0 ? addScore(cleared * 5) : 0;
    spawnBurst(cell.x, cell.y, ["#8fe3ff", "#ffffff", cfg.pal.good], 10, 58);
    spawnFloater(
      cell.x,
      cell.y,
      reward > 0 ? `PUMP +${reward}` : stunned > 0 ? "PUMP STAGGER!" : "PUMP!",
      "#8fe3ff",
    );
    showToast(
      cleared > 0 ? "SLUICE PUMP — FLOOD VENTED!" : stunned > 0 ? "SLUICE PUMP — CREATURES STAGGERED!" : "SLUICE PUMP!",
      "#8fe3ff",
    );
    return true;
  }

  // -- World 3 mastery verb: Seismic Charge (X) ------------------------------

  function tryCharge(input) {
    if (world < 3 || chargeCd > 0 || state !== "playing" || beat) return false;
    if (!isHit(input, X)) return false;
    chargeCd = Math.max(1.2, CHARGE_COOLDOWN / tuning.bonusMul);
    chargeFlash = 0.45;
    const cell = playerCell();
    const targets = [
      { x: cell.x + 1, y: cell.y },
      { x: cell.x - 1, y: cell.y },
      { x: cell.x, y: cell.y + 1 },
      { x: cell.x, y: cell.y - 1 },
    ];
    let cracked = 0;
    for (const t of targets) {
      if (!inBounds(t.x, t.y)) continue;
      const tt = tileAt(t.x, t.y);
      if (tt === "#" || tt === "O") {
        if (digTile(t.x, t.y)) cracked += 1;
      }
    }
    let stunned = 0;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = Math.abs(e.x - cell.x) + Math.abs(e.y - cell.y);
      if (d <= CHARGE_RADIUS + 1) {
        e.stun = Math.max(e.stun, CHARGE_STUN_TIME);
        e.moving = false;
        e.t = 0;
        e.px = e.x;
        e.py = e.y;
        stunned += 1;
      }
    }
    if (rival && rival.alive) {
      const d = Math.abs(rival.x - cell.x) + Math.abs(rival.y - cell.y);
      if (d <= CHARGE_RADIUS + 1.5) {
        rival.stun = Math.max(rival.stun, CHARGE_STUN_TIME + 0.3);
        rival.telegraph = 0;
        rival.pulse = 0;
        rival.dangerTiles = [];
        rival.attackTimer = Math.max(rival.attackTimer, 1.2);
        stunned += 1;
      }
    }
    if (boss && boss.alive) {
      const d = Math.abs(boss.x - cell.x) + Math.abs(boss.y - cell.y);
      if (d <= CHARGE_RADIUS + 1.5) {
        boss.telegraph = 0;
        boss.pulse = 0;
        boss.dangerTiles = [];
        boss.attackTimer = Math.max(boss.attackTimer, 1.1);
        stunned += 1;
      }
    }
    const reward = addScore(cracked * 3);
    spawnBurst(cell.x, cell.y, ["#ffd166", "#ff9e6b", "#ffffff", cfg.pal.good], 12, 68);
    spawnFloater(
      cell.x,
      cell.y,
      reward > 0 ? `CHARGE +${reward}` : stunned > 0 ? "CHARGE STAGGER!" : "CHARGE!",
      "#ffd166",
    );
    showToast(
      cracked > 0
        ? "SEISMIC CHARGE — ROCK & ORE CRACKED!"
        : stunned > 0
          ? "SEISMIC CHARGE — CREATURES STAGGERED!"
          : "SEISMIC CHARGE!",
      "#ffd166",
    );
    return true;
  }

  // -- World 2-2 rival: Foreman Grask ----------------------------------------

  function buildRivalDanger() {
    const list = [];
    if (!rival) return list;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const md = Math.abs(dx) + Math.abs(dy);
        if (md < 1 || md > 2) continue;
        const x = rival.x + dx;
        const y = rival.y + dy;
        if (!inBounds(x, y)) continue;
        const t = tiles[y][x];
        if (t === "=" || t === "S" || t === "V" || t === "D" || t === "G" || t === "E" || t === "O" || t === "#") continue;
        list.push({ x, y });
      }
    }
    return list;
  }

  function moveRival() {
    if (!rival || !rival.alive) return;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const pc = playerCell();
    const options = [];
    for (const [dx, dy] of dirs) {
      const nx = rival.x + dx;
      const ny = rival.y + dy;
      if (!inBounds(nx, ny)) continue;
      if (tileAt(nx, ny) !== ".") continue;
      if (nx === pc.x && ny === pc.y) continue;
      if (boss && boss.alive && nx === boss.x && ny === boss.y) continue;
      if (enemies.some((e) => !e.dead && e.x === nx && e.y === ny)) continue;
      options.push({ x: nx, y: ny, d: Math.abs(nx - pc.x) + Math.abs(ny - pc.y) });
    }
    if (options.length === 0) return;
    options.sort((a, b) => a.d - b.d);
    const currentD = Math.abs(rival.x - pc.x) + Math.abs(rival.y - pc.y);
    const bestD = options[0].d;
    let pick;
    if (bestD < currentD) {
      const best = options.filter((o) => o.d === bestD);
      pick = best[rng.int(0, best.length - 1)];
    } else {
      pick = options[rng.int(0, options.length - 1)];
    }
    rival.x = pick.x;
    rival.y = pick.y;
  }

  function updateRival(dt) {
    if (!rival) return;
    if (rival.hitFlash > 0) rival.hitFlash -= dt;
    if (!rival.alive) return;
    if (rival.stun > 0) {
      rival.stun -= dt;
      return;
    }
    if (rival.telegraph > 0) {
      rival.telegraph -= dt;
      if (rival.telegraph <= 0) {
        rival.telegraph = 0;
        rival.pulse = 0.32;
        for (const t of rival.dangerTiles) {
          spawnBurst(t.x, t.y, [cfg.pal.bossA, cfg.pal.bossB, "#ffffff"], 2, 36);
        }
        const pc = playerCell();
        if (rival.dangerTiles.some((t) => t.x === pc.x && t.y === pc.y) && invuln <= 0) {
          hurtPlayer("rival");
          if (state !== "playing" || beat) return;
        }
        rival.attackTimer = rival.interval;
      }
      return;
    }
    if (rival.pulse > 0) {
      rival.pulse -= dt;
      if (rival.pulse <= 0) {
        rival.pulse = 0;
        rival.dangerTiles = [];
      }
    }
    rival.moveTimer -= dt;
    if (rival.moveTimer <= 0) {
      moveRival();
      rival.moveTimer = 0.95 / tuning.pressureMul;
    }
    rival.attackTimer -= dt;
    if (rival.attackTimer <= 0) {
      const pc = playerCell();
      if (Math.abs(pc.x - rival.x) + Math.abs(pc.y - rival.y) <= rival.range) {
        rival.dangerTiles = buildRivalDanger();
        rival.telegraph = rival.warn;
      } else {
        rival.attackTimer = 0.6;
      }
    }
  }

  function hitRival() {
    if (!rival || !rival.alive) return;
    rival.hp -= 1;
    rival.hitFlash = 0.35;
    rival.telegraph = 0;
    rival.pulse = 0;
    rival.dangerTiles = [];
    const gained = addScore(130);
    spawnFloater(rival.x, rival.y, `+${gained}`, "#ffd166");
    spawnBurst(rival.x, rival.y, [cfg.pal.bossA, cfg.pal.bossB, "#ffffff"], 12, 66);
    if (rival.hp <= 0) {
      rival.hp = 0;
      rival.alive = false;
      const bonus = addScore(420);
      spawnBurst(rival.x, rival.y, [cfg.pal.bossA, cfg.pal.bossB, "#ffffff", cfg.pal.accent], 28, 98);
      spawnFloater(rival.x, rival.y, `+${bonus}`, cfg.pal.accent);
      pickups.push({ x: rival.x, y: rival.y, type: "x2", taken: false, phase: 2.1 });
      showToast(
        rival.name === "FOREMAN GRASK"
          ? "FOREMAN GRASK DRIVEN OFF — SUMP UNSEALED!"
          : `${rival.name} DRIVEN OFF — EXIT UNSEALED!`,
        cfg.pal.accent,
      );
      message = cfg.clearLine || "Foreman Grask retreats up the old shaft.";
    } else {
      rival.stun = 0.9;
      rival.attackTimer = Math.max(rival.attackTimer, 1.3);
      showToast(`${rival.name} RIG ${rival.hp}/${rival.maxHp}`, cfg.pal.danger);
    }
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
      if (d >= effWaterRadius) continue;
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
          src.timer += effSpread;
          src.floodDepth = Math.min(effWaterRadius, src.floodDepth + 1);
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
          src.recedeTimer += effRecede;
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
        d.timer += effDrain;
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
            r.timer = ROCK_WARN / Math.sqrt(tuning.pressureMul);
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
          r.cooldown = 3.4 / tuning.pressureMul;
          r.impactFlash = 0.36;
          spawnBurst(r.x, r.y, [cfg.pal.rock, cfg.pal.rockDark, cfg.pal.rockHi], 12, 66);
          const pc = playerCell();
          if (pc.x === r.x && pc.y === r.y && invuln <= 0) {
            hurtPlayer("rock");
            if (state !== "playing" || beat) return;
          }
          // Rock durability (scaled by enemyHpMul): durable ceiling rock
          // re-shakes for another drop before collapsing into cooldown.
          if (r.hp > 1) {
            r.hp -= 1;
            r.state = "cooldown";
            r.cooldown = 0.55;
          } else {
            r.hp = r.maxHp;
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
    const phase = boss.phaseCount > 1 ? boss.phase : 1;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const md = Math.abs(dx) + Math.abs(dy);
        if (md < 1) continue;
        const inRing = md <= 2;
        const inCross = phase >= 2 && md === 3 && (dx === 0 || dy === 0);
        const inWide = phase >= 3 && md === 3;
        if (!inRing && !inCross && !inWide) continue;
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

  function bossAttackInterval() {
    const phase = boss.phaseCount > 1 ? boss.phase : 1;
    return boss.interval / (1 + 0.18 * (phase - 1));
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
          if (state !== "playing" || beat) return;
        }
      }
    } else if (boss.pulse > 0) {
      boss.pulse -= dt;
      if (boss.pulse <= 0) {
        boss.pulse = 0;
        boss.dangerTiles = [];
        boss.attackTimer = bossAttackInterval();
      }
    } else {
      boss.attackTimer -= dt;
      if (boss.attackTimer <= 0) {
        if (Math.abs(pc.x - boss.x) + Math.abs(pc.y - boss.y) <= boss.range) {
          boss.dangerTiles = buildBossDanger();
          const phase = boss.phaseCount > 1 ? boss.phase : 1;
          boss.telegraph = boss.warn / (1 + 0.08 * (phase - 1));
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
      showToast(`${boss.name} OFFLINE — EXIT UNSEALED!`, cfg.pal.accent);
      pickups.push({ x: boss.x, y: boss.y, type: "x2", taken: false, phase: 2.5 });
      if (lives < MAX_LIVES) {
        pickups.push({ x: boss.x, y: boss.y, type: "life", taken: false, phase: 3.1 });
      }
      message = cfg.clearLine || `${boss.name} defeated — exit unsealed!`;
    } else {
      const phaseSize = Math.max(1, Math.ceil(boss.maxHp / boss.phaseCount));
      const nextPhase = Math.min(
        boss.phaseCount,
        1 + Math.floor((boss.maxHp - boss.hp) / phaseSize),
      );
      if (nextPhase > boss.phase) {
        boss.phase = nextPhase;
        boss.hitFlash = 0.5;
        spawnBurst(
          boss.x,
          boss.y,
          [cfg.pal.bossA, cfg.pal.bossB, cfg.pal.bossGlow, "#ffffff"],
          22,
          88,
        );
        showToast(`${boss.name} — PHASE ${boss.phase}/${boss.phaseCount}!`, cfg.pal.accent);
      } else {
        showToast(`${boss.name} ARMOR ${boss.hp}/${boss.maxHp}`, cfg.pal.danger);
      }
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
    if (state !== "playing" || invuln > 0 || beat) return;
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
    if (state !== "playing" || beat) return false;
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
    if (rival && rival.alive) {
      const d = Math.abs(player.cx - rival.x) + Math.abs(player.cy - rival.y);
      if (d <= 1) {
        hitRival();
        return true;
      }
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
      oreHp[idxOf(player.cx, player.cy)] = 0;
      collectOre(player.cx, player.cy);
    } else if (t === "E") {
      if (canExit()) {
        finishLevel();
        return;
      }
      exitHint = 1.6;
      if (boss && boss.alive) exitHintText = `EXIT SEALED — BREAK THE ${boss.name}`;
      else if (rival && rival.alive) exitHintText = rival.name === "FOREMAN GRASK" ? "SUMP SEALED — BEAT FOREMAN GRASK" : `EXIT SEALED — BEAT ${rival.name}`;
      else if (ore < oreTotal) exitHintText = `NEED ${oreTotal - ore} MORE ORE`;
      else exitHintText = "EXIT STILL SEALED";
    }
    if (state === "playing" && !beat) {
      collectPickupsAt(player.cx, player.cy);
    }
  }

  function updateBeat(input, dt) {
    const b = beat;
    if (!b) return;
    if (b.hitStop > 0) b.hitStop = Math.max(0, b.hitStop - dt);
    if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt);
    b.timer -= dt;
    const elapsedBeat = b.dur - b.timer;
    const skippable =
      b.type === "stageclear" || b.type === "worldclear" || b.type === "campaign";
    const skipDelay = b.type === "campaign" ? CAMPAIGN_SKIP_DELAY : CLEAR_SKIP_DELAY;
    const skip =
      skippable && elapsedBeat >= skipDelay && (isHit(input, A) || isHit(input, B));
    if (b.type === "defeat" && b.timer > 0.08) {
      b.emberTimer = (b.emberTimer ?? 0.12) - dt;
      if (b.emberTimer <= 0) {
        b.emberTimer = 0.14;
        const cell = playerCell();
        spawnBurst(
          Math.max(0, Math.min(COLS - 1, cell.x + (rng.next() - 0.5) * 1.2)),
          Math.max(0, Math.min(ROWS - 1, cell.y + (rng.next() - 0.5) * 1.2)),
          ["#ff8a6b", "#ffd166", "#ffffff"],
          3,
          46,
        );
      }
    } else if (skippable && b.timer > 0.12) {
      b.cascadeTimer = (b.cascadeTimer ?? 0.1) - dt;
      if (b.cascadeTimer <= 0) {
        b.cascadeTimer = 0.12;
        spawnBurst(
          1 + rng.next() * (COLS - 2),
          1 + rng.next() * 7,
          [cfg.pal.accent, cfg.pal.oreGlow, cfg.pal.good, "#ffffff"],
          4,
          52,
        );
      }
    }
    updateParticles(dt);
    updateFloaters(dt);
    if (!skip && b.timer > 0) return;
    if (b.type === "hit") {
      beat = null;
      respawnPlayer();
      showToast("KNOCKED BACK TO THE SHAFT!", cfg.pal.danger);
      message = `${cfg.name} — ${cfg.bannerLines[0] || "keep digging."}`;
    } else if (b.type === "defeat") {
      beat = null;
      state = "over";
      message = b.failMessage || FAIL_MESSAGES[b.cause] || "Flint fell in the Undermine.";
    } else if (b.type === "stageclear" || b.type === "worldclear") {
      const pending = b.pendingIndex;
      beat = null;
      loadLevel(pending);
    } else if (b.type === "campaign") {
      beat = null;
      finishRun();
    }
  }

  // -- main update ----------------------------------------------------------

  function update(input, dtRaw) {
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    if (state === "title") {
      titleTime += dt;
      elapsed += dt;
      const left = isHit(input, LEFT);
      const right = isHit(input, RIGHT);
      if (left || right) {
        const delta = right && !left ? 1 : left && !right ? -1 : 0;
        if (delta !== 0) {
          const current = Math.max(0, TIER_KEYS.indexOf(selectedTierKey));
          const nextIndex = (current + delta + TIER_KEYS.length) % TIER_KEYS.length;
          selectedTierKey = TIER_KEYS[nextIndex];
          setCycle(titleCycleForTier(selectedTierKey));
        }
      } else if (restoredCheckpoint && (isHit(input, UP) || isHit(input, DOWN))) {
        titleMenuSel = titleMenuSel === "continue" ? "new" : "continue";
      }
      return;
    }
    if (state !== "playing") return;
    elapsed += dt;
    if (beat) {
      updateBeat(input, dt);
      return;
    }
    totalTime += dt;
    if (invuln > 0) invuln -= dt;
    if (hitFlash > 0) hitFlash -= dt;
    if (exitHint > 0) exitHint -= dt;
    if (lock > 0) lock -= dt;
    if (speedTimer > 0) speedTimer = Math.max(0, speedTimer - dt);
    if (lanternTimer > 0) lanternTimer = Math.max(0, lanternTimer - dt);
    if (shieldTimer > 0) shieldTimer = Math.max(0, shieldTimer - dt);
    if (multTimer > 0) multTimer = Math.max(0, multTimer - dt);
    if (pumpCd > 0) pumpCd = Math.max(0, pumpCd - dt);
    if (pumpFlash > 0) pumpFlash = Math.max(0, pumpFlash - dt);
    if (chargeCd > 0) chargeCd = Math.max(0, chargeCd - dt);
    if (chargeFlash > 0) chargeFlash = Math.max(0, chargeFlash - dt);
    if (verbHintTimer > 0) verbHintTimer = Math.max(0, verbHintTimer - dt);
    if (toast) {
      toast.timer -= dt;
      if (toast.timer <= 0) toast = null;
    }
    if (banner) {
      banner.timer -= dt;
      if (banner.timer <= 0) banner = null;
    }
    if (aBuffer > 0) aBuffer -= dt;

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      fail("time");
      return;
    }

    updateWater(dt);
    updateRocks(dt);
    if (beat || state !== "playing") return;
    updateBoss(dt);
    if (beat || state !== "playing") return;
    updateRival(dt);
    if (beat || state !== "playing") return;
    updateEnemies(dt);
    if (beat || state !== "playing") return;

    // World 2+ mastery verb: B Sluice Pump (optional; A-alone still clears).
    tryPump(input);
    if (beat || state !== "playing") return;

    // World 3+ mastery verb: X Seismic Charge (optional; A-alone still clears).
    tryCharge(input);
    if (beat || state !== "playing") return;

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
      if (state !== "playing" || beat) return;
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
        if (state !== "playing" || beat) return;
      } else {
        player.px = player.fromX + (player.toX - player.fromX) * player.t;
        player.py = player.fromY + (player.toY - player.fromY) * player.t;
      }
    }

    if (state !== "playing" || beat) return;

    if (!player.moving) {
      collectPickupsAt(player.cx, player.cy);
      if (tiles[player.cy][player.cx] === "E" && canExit()) {
        finishLevel();
        return;
      }
      // Try a buffered action once the miner has landed.
      if (aBuffer > 0) {
        if (tryAction()) aBuffer = 0;
        if (state !== "playing" || beat) return;
      }
    }

    checkEnemyHits();
    if (state !== "playing" || beat) return;

    // Water contact on the occupied cell (Flood Shield keeps Flint dry).
    if (invuln <= 0 && shieldTimer <= 0) {
      const cell = playerCell();
      if (water[idxOf(cell.x, cell.y)] !== 0) {
        spawnBurst(cell.x, cell.y, [cfg.waterColors[0]?.wave || "#9fe4ff", "#5fc7ff", "#bfeaff"], 10, 55);
        hurtPlayer("flood");
        if (state !== "playing" || beat) return;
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
    } else if (cfg.style === "brine") {
      if ((c + r) % 3 === 0) rect(ctx, x + 2, y + 12, TILE_W - 4, 1, p.dirtDark);
      if ((c * 5 + r) % 6 === 0) rect(ctx, x + 3, y + 7, 3, 1, p.oreB);
    } else if (cfg.style === "sump") {
      if ((c * 3 + r) % 5 === 0) rect(ctx, x + 4, y + 13, TILE_W - 8, 1, p.dirtDark);
      if ((c + r * 2) % 4 === 0) rect(ctx, x + 12, y + 5, 2, 2, p.dirtSpeck);
    } else if (cfg.style === "abyss") {
      if ((c * 7 + r * 3) % 5 === 0) {
        rect(ctx, x + 8, y + 4, 1, 4, p.oreD);
        rect(ctx, x + 7, y + 6, 3, 1, p.dirtTop);
      }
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
    } else if (cfg.style === "brine") {
      if ((c + r) % 4 === 0) rect(ctx, x + 3, y + 12, TILE_W - 6, 1, p.floorCrack);
      if ((c * 3 + r) % 5 === 0) rect(ctx, x + 14, y + 5, 2, 1, p.dim);
    } else if (cfg.style === "sump") {
      if ((c + r * 2) % 4 === 0) rect(ctx, x + 14, y + 12, 2, 2, p.dirt);
      if ((c * 5 + r) % 6 === 0) rect(ctx, x + 4, y + 4, 4, 1, p.floorCrack);
    } else if (cfg.style === "abyss") {
      if ((c * 3 + r * 5) % 7 === 0) rect(ctx, x + 13, y + 12, 1, 1, p.oreA);
      if ((c + r) % 3 === 0) rect(ctx, x + 5, y + 11, TILE_W - 10, 1, p.floorCrack);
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
    } else if (cfg.style === "brine") {
      if ((c + r) % 4 === 0) rect(ctx, x + 4, y + 11, TILE_W - 8, 1, p.dirtDark);
      if ((c * 3 + r) % 5 === 0) rect(ctx, x + 10, y + 5, 2, 2, p.oreB);
    } else if (cfg.style === "sump") {
      if ((c * 5 + r * 3) % 4 === 0) rect(ctx, x + 2, y + 8, TILE_W - 4, 1, p.dirtDark);
      if ((c + r) % 3 === 0) rect(ctx, x + 13, y + 4, 2, 2, p.bedrockEdge);
    } else if (cfg.style === "abyss") {
      if ((c * 3 + r) % 4 === 0) {
        rect(ctx, x + 8, y + 6, 1, 4, p.oreD);
        rect(ctx, x + 6, y + 8, 5, 1, p.oreB);
      }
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
    } else if (cfg.style === "brine") {
      // Copper-veined brine ore.
      rect(ctx, x + 5, y + 6, 10, 8, p.oreD);
      rect(ctx, x + 6, y + 5, 5, 4, p.oreA);
      rect(ctx, x + 10, y + 7, 4, 6, p.oreB);
      rect(ctx, x + 7, y + 9, 3, 3, p.oreC);
      rect(ctx, x + 6, y + 6, 2, 2, p.oreGlow);
      rect(ctx, x + 12, y + 12, 2, 2, p.oreD);
      if (glint) rect(ctx, x + 11, y + 6, 1, 1, "#ffffff");
      else rect(ctx, x + 8, y + 8, 1, 1, "#ffffff");
    } else if (cfg.style === "sump") {
      // Rusted amber-sump ore chunk.
      rect(ctx, x + 4, y + 6, 12, 8, p.oreD);
      rect(ctx, x + 5, y + 5, 6, 5, p.oreC);
      rect(ctx, x + 10, y + 7, 5, 6, p.oreB);
      rect(ctx, x + 7, y + 9, 4, 4, p.oreA);
      rect(ctx, x + 6, y + 6, 2, 2, p.oreGlow);
      rect(ctx, x + 12, y + 11, 2, 2, p.oreD);
      if (glint) rect(ctx, x + 11, y + 8, 1, 1, p.oreGlow);
      else rect(ctx, x + 8, y + 10, 1, 1, p.oreGlow);
    } else if (cfg.style === "abyss") {
      // Deep violet/cyan abyssal crystal ore.
      rect(ctx, x + 4, y + 8, 12, 6, p.oreD);
      rect(ctx, x + 5, y + 5, 4, 8, p.oreC);
      rect(ctx, x + 9, y + 3, 5, 10, p.oreB);
      rect(ctx, x + 12, y + 7, 3, 6, p.oreD);
      rect(ctx, x + 6, y + 6, 2, 4, p.oreA);
      rect(ctx, x + 10, y + 5, 2, 5, p.oreA);
      rect(ctx, x + 10, y + 9, 2, 2, p.oreGlow);
      if (glint) rect(ctx, x + 10, y + 5, 1, 1, p.oreGlow);
      else rect(ctx, x + 7, y + 8, 1, 1, p.oreGlow);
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
    // Ore durability (scaled by enemyHpMul at higher cycles): show cracks
    // and a compact hardness bar while the vein still needs more pick hits.
    const hp = oreHp[idxOf(c, r)];
    if (oreHpMax > 1) {
      const ratio = Math.max(0, Math.min(1, hp / oreHpMax));
      rect(ctx, x + 3, y + TILE_H - 4, TILE_W - 6, 1, p.dirtDark);
      rect(ctx, x + 3, y + TILE_H - 4, Math.max(1, Math.round((TILE_W - 6) * ratio)), 1, p.oreB);
      if (hp < oreHpMax) {
        rect(ctx, x + 9, y + 5, 1, 5, p.dirtDark);
        rect(ctx, x + 10, y + 9, 3, 1, p.dirtDark);
        rect(ctx, x + 6, y + 8, 3, 1, p.dirtDark);
      }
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
    const bossLock = (boss && boss.alive) || (rival && rival.alive);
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
      if (boss.phaseCount > 1) {
        text(ctx, `P${boss.phase}/${boss.phaseCount}`, x + TILE_W / 2, Math.max(OY + 1, pipY - 8), {
          color: p.bossB,
          size: 6,
          align: "center",
        });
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

  function drawRival(ctx) {
    if (!rival) return;
    const p = cfg.pal;
    const cx = rival.x * TILE_W + TILE_W / 2;
    const cy = OY + rival.y * TILE_H + TILE_H / 2;
    if (rival.alive && (rival.telegraph > 0 || rival.pulse > 0)) {
      for (const t of rival.dangerTiles) {
        const tx = t.x * TILE_W;
        const ty = OY + t.y * TILE_H;
        if (rival.telegraph > 0) {
          const blink = Math.floor(elapsed * 16) % 2 === 0;
          rect(ctx, tx + 1, ty + 1, TILE_W - 2, TILE_H - 2, blink ? "rgba(255,138,76,0.3)" : "rgba(255,180,80,0.14)");
          rect(ctx, tx + 2, ty + 2, TILE_W - 4, 1, p.bossDanger);
          rect(ctx, tx + 2, ty + TILE_H - 3, TILE_W - 4, 1, p.bossDanger);
          rect(ctx, tx + 2, ty + 2, 1, TILE_H - 4, p.bossDanger);
          rect(ctx, tx + TILE_W - 3, ty + 2, 1, TILE_H - 4, p.bossDanger);
        } else {
          rect(ctx, tx + 1, ty + 1, TILE_W - 2, TILE_H - 2, "rgba(255,140,80,0.4)");
        }
      }
    }
    if (!rival.alive) {
      // Wrecked rig remains on the Sump floor.
      rect(ctx, cx - 6, cy + 2, 12, 4, "#3a241c");
      rect(ctx, cx - 4, cy, 5, 3, "#7a3b1f");
      rect(ctx, cx + 1, cy + 1, 4, 2, "#b85a2a");
      return;
    }
    const bob = Math.round(Math.sin(elapsed * 5) * 1);
    const flash = rival.hitFlash > 0;
    const pal = flash
      ? { R: "#ffffff", r: "#ffd0b0", g: "#ffffff", Y: "#ffffff", o: "#ffffff", O: "#ffd0b0", w: "#ffffff" }
      : PAL_RIVAL;
    if (rival.stun > 0 && Math.floor(rival.stun * 18) % 2 === 0) {
      // flicker while staggered
    } else {
      drawSprite(ctx, SPR_RIVAL, pal, cx - 6, cy - 8 + bob);
      rect(ctx, cx - 1, cy - 5 + bob, 2, 2, "#fff6c2");
    }
    if (rival.stun > 0) {
      const sx = Math.round(cx + Math.sin(elapsed * 30) * 1.5);
      rect(ctx, sx - 2, cy - 14, 2, 2, "#ffe27a");
      rect(ctx, sx + 1, cy - 16, 2, 2, "#ffd166");
    }
    const pipY = Math.max(OY + 1, cy - 15);
    rect(ctx, cx - 9, pipY, 18, 2, p.hudLine);
    rect(ctx, cx - 9, pipY, Math.max(1, Math.round(18 * (rival.hp / rival.maxHp))), 2, p.bossA);
    if (rival.telegraph > 0 || rival.pulse > 0) {
      text(ctx, rival.name, cx, Math.max(OY + 12, cy - 24), {
        color: p.danger,
        size: 6,
        align: "center",
      });
    }
  }

  function drawPumpFx(ctx) {
    const cell = playerCell();
    const cx = cell.x * TILE_W + TILE_W / 2;
    const cy = OY + cell.y * TILE_H + TILE_H / 2;
    if (pumpFlash > 0) {
      const prog = 1 - Math.max(0, Math.min(1, pumpFlash / 0.45));
      const r = Math.round(6 + prog * (PUMP_RADIUS * TILE_W + 8));
      const col = pumpFlash > 0.22 ? "#b8fbff" : "#5fd6e8";
      rect(ctx, cx - r, cy - 1, r * 2, 2, col);
      rect(ctx, cx - 1, cy - r, 2, r * 2, col);
      const r2 = Math.max(2, r - 7);
      rect(ctx, cx - r2, cy - 1, r2 * 2, 2, "rgba(184,251,255,0.5)");
      rect(ctx, cx - 1, cy - r2, 2, r2 * 2, "rgba(184,251,255,0.5)");
    }
    if (chargeFlash > 0) {
      const prog = 1 - Math.max(0, Math.min(1, chargeFlash / 0.45));
      const r = Math.round(5 + prog * 26);
      const col = chargeFlash > 0.22 ? "#ffe27a" : "#ff9e6b";
      for (let i = 0; i < 4; i++) {
        const dx = i === 0 ? 1 : i === 1 ? -1 : 0;
        const dy = i === 2 ? 1 : i === 3 ? -1 : 0;
        rect(ctx, cx + dx * r - 2, cy + dy * r - 2, 4, 4, col);
        rect(ctx, cx + dx * (r - 5) - 1, cy + dy * (r - 5) - 1, 2, 2, cfg.pal.bossB);
      }
      rect(ctx, cx - r, cy - 1, r * 2, 2, "rgba(255,209,102,0.45)");
      rect(ctx, cx - 1, cy - r, 2, r * 2, "rgba(255,209,102,0.45)");
    }
    if (beat && (beat.type === "hit" || beat.type === "defeat")) {
      // Visible impact flash + debris halo around the downed miner.
      const e = beat.dur - beat.timer;
      const blink = Math.floor(e * 26) % 2 === 0;
      if (blink) {
        rect(ctx, cx - 11, cy - 10, 22, 20, "rgba(255,138,107,0.22)");
        rect(ctx, cx - 13, cy - 12, 26, 1, cfg.pal.danger);
        rect(ctx, cx - 13, cy + 11, 26, 1, cfg.pal.danger);
      }
      if (beat.type === "defeat") {
        text(ctx, "!", cx, cy - 18, {
          color: Math.floor(e * 12) % 2 === 0 ? "#ffffff" : cfg.pal.danger,
          size: 14,
          align: "center",
        });
      }
    }
  }

  function drawBeatOverlay(ctx) {
    if (!beat) return;
    const p = cfg.pal;
    const b = beat;
    const e = b.dur - b.timer;
    if (b.type === "hit" || b.type === "defeat") {
      const isFinal = b.type === "defeat";
      rect(ctx, 0, OY, W, H - OY, isFinal ? "rgba(20,6,4,0.5)" : "rgba(12,6,4,0.32)");
      const bw = Math.min(288, Math.max(220, (b.message || "").length * 4 + 40));
      const bx = W / 2 - bw / 2;
      const by = 68;
      const lines = isFinal ? wrapLines(message, 46).slice(0, 3) : [];
      const bh = 62 + lines.length * 10;
      drawPanel(ctx, bx, by, bw, bh, "rgba(20,9,8,0.93)", "#6b2e2e", isFinal ? p.danger : p.accent);
      const blink = Math.floor(e * 14) % 2 === 0;
      text(
        ctx,
        isFinal ? "FLINT DOWN" : `LIFE LOST — ${b.lives} ${b.lives === 1 ? "LIFE" : "LIVES"} LEFT`,
        W / 2,
        by + 8,
        { color: blink || !isFinal ? p.danger : "#ffd6b0", size: isFinal ? 15 : 12, align: "center" },
      );
      text(ctx, `CAUSE: ${b.causeLabel}`, W / 2, by + 27, {
        color: p.accent,
        size: 9,
        align: "center",
      });
      if (isFinal) {
        for (let i = 0; i < lines.length; i++) {
          text(ctx, lines[i], W / 2, by + 41 + i * 10, {
            color: p.text,
            size: 7,
            align: "center",
          });
        }
        text(ctx, "SHIFT FAILED — RETRY FROM STAGE CHECKPOINT", W / 2, by + bh - 14, {
          color: p.dim,
          size: 7,
          align: "center",
        });
      } else {
        text(ctx, "RESPAWNING AT THE SHAFT MOUTH...", W / 2, by + 42, {
          color: p.text,
          size: 8,
          align: "center",
        });
      }
      return;
    }
    if (b.type === "stageclear") {
      const nextIdx = clampIndex(b.pendingIndex);
      const nextCfg = LEVELS[nextIdx];
      const nw = Math.floor(nextIdx / 3) + 1;
      const ns = (nextIdx % 3) + 1;
      rect(ctx, 0, OY, W, H - OY, "rgba(4,8,10,0.36)");
      const bx = 18;
      const by = 52;
      const bw = 284;
      const bh = 132;
      drawPanel(ctx, bx, by, bw, bh, "rgba(9,14,15,0.93)", "#4b3a1e", p.accent);
      text(ctx, "STAGE CLEAR", W / 2, by + 8, { color: p.accent, size: 16, align: "center" });
      text(ctx, `W${world}-${stage} · ${cfg.name}`, W / 2, by + 29, {
        color: "#ffffff",
        size: 9,
        align: "center",
      });
      const story = wrapLines(cfg.clearLine || `${cfg.name} cleared.`, 48).slice(0, 3);
      for (let i = 0; i < story.length; i++) {
        text(ctx, story[i], W / 2, by + 45 + i * 10, {
          color: p.text,
          size: 7,
          align: "center",
        });
      }
      const statY = by + 82;
      text(ctx, `SCORE ${score} · CLEAR BONUS +${b.bonus}`, W / 2, statY, {
        color: p.accent,
        size: 9,
        align: "center",
      });
      text(ctx, `NEXT: W${nw}-${ns} · ${nextCfg.name}`, W / 2, statY + 15, {
        color: p.good,
        size: 8,
        align: "center",
      });
      if (cycle > 1) {
        text(ctx, `CYCLE ${cycle} · DEEP ORE NEEDS ${oreHpMax} PICKS`, W / 2, statY + 28, {
          color: p.accent,
          size: 6,
          align: "center",
        });
      }
      if (e >= CLEAR_SKIP_DELAY) {
        const blink = Math.floor(elapsed * 4) % 2 === 0;
        text(ctx, "A / B SKIP", W / 2, by + bh - 14, {
          color: blink ? "#e8fdff" : "#5f8898",
          size: 8,
          align: "center",
        });
      } else {
        text(ctx, "HAULING ORE TO THE LIFT...", W / 2, by + bh - 14, {
          color: "#7fa2b8",
          size: 7,
          align: "center",
        });
      }
      return;
    }
    if (b.type === "worldclear") {
      const clearedWorld = b.world ?? world;
      const info = WORLD_CLEAR_INFO[clearedWorld] || WORLD_CLEAR_INFO[1];
      rect(ctx, 0, OY, W, H - OY, "rgba(4,8,12,0.4)");
      const bx = 14;
      const by = 26;
      const bw = 292;
      const bh = 174;
      drawPanel(ctx, bx, by, bw, bh, "rgba(9,14,18,0.94)", "#6b4a2a", p.accent);
      text(ctx, `WORLD ${clearedWorld} CLEAR`, W / 2, by + 8, { color: p.accent, size: 18, align: "center" });
      text(ctx, info.subtitle, W / 2, by + 31, {
        color: p.good,
        size: 9,
        align: "center",
      });
      const story = wrapLines(info.text, 50).slice(0, 5);
      for (let i = 0; i < story.length; i++) {
        text(ctx, story[i], W / 2, by + 47 + i * 10, {
          color: p.text,
          size: 7,
          align: "center",
        });
      }
      text(ctx, `SCORE ${score} · CLEAR BONUS +${b.bonus} · LIVES ${lives}`, W / 2, by + 104, {
        color: p.accent,
        size: 9,
        align: "center",
      });
      if (cycle > 1) {
        text(ctx, `CYCLE ${cycle}`, W / 2, by + 118, { color: p.accent, size: 8, align: "center" });
      }
      text(ctx, `NEXT: WORLD ${info.nextWorld} — ${info.nextName}`, W / 2, by + 132, {
        color: "#8fe3ff",
        size: 8,
        align: "center",
      });
      text(ctx, info.nextStage, W / 2, by + 145, {
        color: "#cfe6ff",
        size: 7,
        align: "center",
      });
      if (e >= CLEAR_SKIP_DELAY) {
        const blink = Math.floor(elapsed * 4) % 2 === 0;
        text(ctx, info.skip, W / 2, by + bh - 14, {
          color: blink ? "#e8fdff" : "#5f8898",
          size: 7,
          align: "center",
        });
      } else {
        text(ctx, info.wait, W / 2, by + bh - 14, {
          color: "#7fa2b8",
          size: 7,
          align: "center",
        });
      }
      return;
    }
    if (b.type === "campaign") {
      rect(ctx, 0, OY, W, H - OY, "rgba(4,8,14,0.42)");
      const bx = 10;
      const by = 12;
      const bw = 300;
      const bh = 212;
      const next = nextCycle(cycle);
      const nextTuning = cycleTuning(next);
      drawPanel(ctx, bx, by, bw, bh, "rgba(8,12,22,0.95)", "#3f4a6a", p.accent);
      text(ctx, `CAMPAIGN COMPLETE — CYCLE ${cycle} CLEAR`, W / 2, by + 8, {
        color: p.accent,
        size: 13,
        align: "center",
      });
      text(ctx, "WORLD 4 CLEAR · THE PRIMORDIAL VAULT", W / 2, by + 26, {
        color: p.good,
        size: 8,
        align: "center",
      });
      const story = wrapLines(ENDING_MESSAGE, 52).slice(0, 5);
      for (let i = 0; i < story.length; i++) {
        text(ctx, story[i], W / 2, by + 42 + i * 10, {
          color: i === story.length - 1 ? "#c9b8ff" : p.text,
          size: 7,
          align: "center",
        });
      }
      text(
        ctx,
        `FINAL SCORE ${score} · TIME ${Math.floor(totalTime)}s · LIVES ${lives}`,
        W / 2,
        by + 112,
        { color: "#ffffff", size: 9, align: "center" },
      );
      text(ctx, `CLEAR BONUS +${b.bonus}`, W / 2, by + 127, {
        color: p.accent,
        size: 8,
        align: "center",
      });
      text(ctx, `CYCLE ${cycle} CLEAR — NEXT: CYCLE ${next}`, W / 2, by + 145, {
        color: p.accent,
        size: 10,
        align: "center",
      });
      text(
        ctx,
        `NEXT: ENEMY HP x${fmtMulSafe(nextTuning.enemyHpMul)} · PRESSURE x${fmtMulSafe(nextTuning.pressureMul)} · BONUS x${fmtMulSafe(nextTuning.bonusMul)}`,
        W / 2,
        by + 161,
        { color: "#8fe3ff", size: 6, align: "center" },
      );
      text(ctx, next > cycle ? `NEXT CYCLE START: W1-1 TOPSOIL TUNNELS` : "MAX CYCLE — DEEPER RECORD RUNS", W / 2, by + 174, {
        color: "#cfe6ff",
        size: 7,
        align: "center",
      });
      if (e >= CAMPAIGN_SKIP_DELAY) {
        const blink = Math.floor(elapsed * 4) % 2 === 0;
        text(ctx, `A / B SKIP — BEGIN CYCLE ${next}`, W / 2, by + bh - 13, {
          color: blink ? "#e8fdff" : "#5f8898",
          size: 8,
          align: "center",
        });
      } else {
        text(ctx, "THE GUILD BELLS RING OVER UNDERMINE...", W / 2, by + bh - 13, {
          color: "#7fa2b8",
          size: 7,
          align: "center",
        });
      }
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
    drawRival(ctx);

    for (const pcl of particles) {
      rect(ctx, Math.round(pcl.x), Math.round(pcl.y), pcl.size, pcl.size, pcl.color);
    }

    drawPlayer(ctx);
    drawPumpFx(ctx);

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
    text(ctx, `W${world}-${stage}`, 52, 6, { color: p.dim, size: 8, align: "left" });
    const hudTierLabel = tierLabelForCycle(cycle);
    const hudTier =
      tierKeyForCycle(cycle) === "ascend"
        ? hudTierLabel
        : `${hudTierLabel} C${cycle}`;
    text(ctx, hudTier, 84, 7, { color: p.accent, size: 6, align: "left" });

    // Life pips.
    for (let i = 0; i < MAX_LIVES; i++) {
      const on = i < lives;
      const px = 128 + i * 8;
      const py = 6;
      const c1 = on ? (i < START_LIVES ? "#8fd4ff" : "#ff9bc2") : "#2c3038";
      const c2 = on ? (i < START_LIVES ? "#4aa8e0" : "#d05f85") : "#22262d";
      rect(ctx, px + 1, py, 4, 1, c1);
      rect(ctx, px, py + 1, 6, 3, c2);
      rect(ctx, px + 1, py + 4, 4, 2, c2);
      rect(ctx, px + 2, py + 6, 2, 1, c1);
    }

    // Active bonus chips with countdown bars (duration scales with bonusMul).
    const effects = [];
    if (speedTimer > 0) effects.push({ label: "SPD", timer: speedTimer, max: 7 * tuning.bonusMul, color: "#8fe3ff" });
    if (lanternTimer > 0) effects.push({ label: "LNT", timer: lanternTimer, max: 10 * tuning.bonusMul, color: "#ffe27a" });
    if (shieldTimer > 0) effects.push({ label: "SHD", timer: shieldTimer, max: 9 * tuning.bonusMul, color: "#7ef2d0" });
    if (multTimer > 0) effects.push({ label: "x2", timer: multTimer, max: 10 * tuning.bonusMul, color: "#f5a6ff" });
    for (let i = 0; i < effects.length && i < 4; i++) {
      const ef = effects[i];
      const ex = 180 + i * 21;
      rect(ctx, ex, 4, 19, 12, "rgba(8,10,14,0.75)");
      rect(ctx, ex, 4, 19, 1, ef.color);
      text(ctx, ef.label, ex + 9, 5, { color: ef.color, size: 6, align: "center" });
      const ratio = Math.max(0, Math.min(1, ef.timer / ef.max));
      rect(ctx, ex + 1, 15, 17, 2, "#222a33");
      rect(ctx, ex + 1, 15, Math.max(1, Math.round(17 * ratio)), 2, ef.color);
    }

    // World 2+ Sluice Pump status chip on the top border row.
    if (world >= 2 && !beat) {
      const ready = pumpCd <= 0;
      rect(ctx, 5, 22, 80, 9, "rgba(6,12,16,0.8)");
      rect(ctx, 5, 22, 2, 9, ready ? "#8fe3ff" : "#395a66");
      text(
        ctx,
        ready ? "B SLUICE PUMP READY" : `B SLUICE PUMP ${pumpCd.toFixed(1)}s`,
        10,
        23,
        { color: ready ? "#d8fbff" : "#7fa2b8", size: 6, align: "left" },
      );
    }
    // World 3+ Seismic Charge status chip.
    if (world >= 3 && !beat) {
      const ready = chargeCd <= 0;
      rect(ctx, 88, 22, 88, 9, "rgba(14,10,6,0.8)");
      rect(ctx, 88, 22, 2, 9, ready ? "#ffd166" : "#6b5a36");
      text(
        ctx,
        ready ? "X SEISMIC CHARGE READY" : `X CHARGE ${chargeCd.toFixed(1)}s`,
        93,
        23,
        { color: ready ? "#fff2c4" : "#b8a47a", size: 6, align: "left" },
      );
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

    // Level intro banner (world/stage/cycle + story lines).
    if (banner && banner.timer > 0 && !beat) {
      const bw = 288;
      const extra = cycle > 1 ? 10 : 0;
      const bh = 34 + banner.lines.length * 11 + extra;
      const bx = W / 2 - bw / 2;
      const by = 64;
      rect(ctx, bx, by, bw, bh, "rgba(7,8,12,0.88)");
      rect(ctx, bx, by, bw, 1, banner.accent);
      rect(ctx, bx, by + bh - 1, bw, 1, banner.accent);
      rect(ctx, bx, by, 1, bh, banner.accent);
      rect(ctx, bx + bw - 1, by, 1, bh, banner.accent);
      text(ctx, banner.title, W / 2, by + 6, { color: banner.accent, size: 9, align: "center" });
      for (let i = 0; i < banner.lines.length; i++) {
        text(ctx, banner.lines[i], W / 2, by + 20 + i * 11, {
          color: p.text,
          size: 7,
          align: "center",
        });
      }
      if (cycle > 1) {
        text(
          ctx,
          `CYCLE ${cycle} — ENEMY HP x${fmtMulSafe(tuning.enemyHpMul)} · PRESSURE x${fmtMulSafe(tuning.pressureMul)} · BONUS x${fmtMulSafe(tuning.bonusMul)}`,
          W / 2,
          by + 22 + banner.lines.length * 11,
          { color: p.accent, size: 6, align: "center" },
        );
      }
    }

    // Safe tutorial prompt for a world's newly introduced mastery verb.
    if (
      cfg.verbHint &&
      verbHintTimer > 0 &&
      !banner &&
      !beat &&
      state === "playing"
    ) {
      const blink = Math.floor(elapsed * 4) % 2 === 0;
      const isCharge = cfg.verbHint === "charge";
      rect(ctx, 24, 40, 272, 22, isCharge ? "rgba(14,10,6,0.86)" : "rgba(6,12,16,0.86)");
      rect(ctx, 24, 40, 2, 22, isCharge ? "#ffd166" : "#8fe3ff");
      text(ctx, isCharge ? "NEW: X SEISMIC CHARGE" : "NEW: B SLUICE PUMP", W / 2, 44, {
        color: blink ? (isCharge ? "#fff6d0" : "#e8fdff") : isCharge ? "#ffd166" : "#8fe3ff",
        size: 8,
        align: "center",
      });
      text(
        ctx,
        isCharge
          ? "CRACKS NEARBY ROCK & ORE, STAGGERS FOES — A ALONE CLEARS"
          : "VENTS NEARBY FLOOD & STAGGERS CREATURES — A ALONE CLEARS",
        W / 2,
        54,
        { color: "#c8d8d8", size: 6, align: "center" },
      );
    }

    // Damage flash frame.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, OY, W, 2, p.danger);
      rect(ctx, 0, H - 3, W, 2, p.danger);
      rect(ctx, 0, OY, 2, H - OY, p.danger);
      rect(ctx, W - 2, OY, 2, H - OY, p.danger);
    }

    if (beat) drawBeatOverlay(ctx);
    if (state === "won") drawEndingOverlay(ctx);
    else if (state === "over") drawOverOverlay(ctx);
  }

  function drawEndingOverlay(ctx) {
    const p = cfg.pal;
    rect(ctx, 0, OY, W, H - OY, "rgba(4,8,12,0.62)");
    const bw = 284;
    const bh = 150;
    const bx = W / 2 - bw / 2;
    const by = 44;
    drawPanel(ctx, bx, by, bw, bh, "rgba(11,14,20,0.95)", "#6b4a2a", "#ffd166");
    text(ctx, "UNDERMINE SAVED!", W / 2, by + 9, { color: "#ffd166", size: 13, align: "center" });
    const story = wrapLines(ENDING_MESSAGE, 50).slice(0, 4);
    for (let i = 0; i < story.length; i++) {
      text(ctx, story[i], W / 2, by + 27 + i * 10, {
        color: p.text,
        size: 7,
        align: "center",
      });
    }
    const next = nextCycle(cycle);
    text(ctx, `FINAL SCORE ${score}  ·  LIVES ${lives}`, W / 2, by + 76, {
      color: "#ffe27a",
      size: 10,
      align: "center",
    });
    text(ctx, `CYCLE ${cycle} CLEAR — NEXT: CYCLE ${next}`, W / 2, by + 93, {
      color: "#8fe3ff",
      size: 8,
      align: "center",
    });
    text(ctx, `NEXT CYCLE START: W1-1 TOPSOIL TUNNELS`, W / 2, by + 108, {
      color: p.good,
      size: 7,
      align: "center",
    });
    text(ctx, "PRESS A / START TO DIG AGAIN", W / 2, by + 128, {
      color: Math.floor(elapsed * 2.5) % 2 === 0 ? "#ffe27a" : "#c9963f",
      size: 8,
      align: "center",
    });
  }

  function drawOverOverlay(ctx) {
    const p = cfg.pal;
    rect(ctx, 0, OY, W, H - OY, "rgba(6,4,4,0.55)");
    const bw = 272;
    const lines = wrapLines(message || FAIL_MESSAGES.flood, 48).slice(0, 3);
    const bh = 72 + lines.length * 10;
    const bx = W / 2 - bw / 2;
    const by = 66;
    drawPanel(ctx, bx, by, bw, bh, "rgba(18,9,9,0.94)", "#6b2e2e", p.danger);
    text(ctx, "SHIFT OVER", W / 2, by + 8, { color: p.danger, size: 12, align: "center" });
    for (let i = 0; i < lines.length; i++) {
      text(ctx, lines[i], W / 2, by + 25 + i * 10, {
        color: p.text,
        size: 7,
        align: "center",
      });
    }
    text(ctx, `W${world}-${stage} ${cfg.name}  ·  SCORE ${score}${cycle > 1 ? `  ·  CYCLE ${cycle}` : ""}`, W / 2, by + bh - 24, {
      color: p.accent,
      size: 7,
      align: "center",
    });
    text(ctx, "RETRY RESUMES THE STAGE CHECKPOINT", W / 2, by + bh - 12, {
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

    text(ctx, "UNDERMINE MINING GUILD", W / 2, 6, {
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

    text(ctx, "The old guild sealed Undermine for a reason.", W / 2, 95, {
      color: "#cdbfa8",
      size: 8,
      align: "center",
    });
    text(ctx, "Four worlds. Twelve strata. Rising floodwater. One stubborn miner.", W / 2, 105, {
      color: "#cdbfa8",
      size: 8,
      align: "center",
    });

    // Tier selector (Wave 3.5): four tiers with lock/clear/star state.
    const pInfo = progressState;
    const selKey = TIER_KEYS.includes(selectedTierKey) ? selectedTierKey : "easy";
    const ascendBest = pInfo.highestAscend || 0;
    const ascendNext = ascendStartCycle(pInfo);
    const selCycleLabel = tierLabelForCycle(cycle);
    drawPanel(ctx, 8, 108, 304, 46, "#0a0c0f", "#1d1410", "#6b4a2a");
    text(ctx, `TIER SELECT — LEFT/RIGHT · ${selCycleLabel}`, W / 2, 111, {
      color: "#ffe27a",
      size: 6,
      align: "center",
    });
    for (let i = 0; i < TIER_KEYS.length; i++) {
      const key = TIER_KEYS[i];
      const tier = TIERS[i];
      const unlocked = isTierUnlocked(key, pInfo);
      const cleared = key !== "ascend" && pInfo.cleared.includes(key);
      const selected = key === selKey;
      const bx = 10 + i * 76;
      const by = 120;
      const bw = 72;
      const bh = 30;
      rect(ctx, bx, by, bw, bh, selected ? "#16324a" : "#0d1118");
      const edge = selected ? "#8fe3ff" : "#2a3038";
      rect(ctx, bx, by, bw, 1, edge);
      rect(ctx, bx, by + bh - 1, bw, 1, edge);
      rect(ctx, bx, by, 1, bh, edge);
      rect(ctx, bx + bw - 1, by, 1, bh, edge);
      const nameColor = selected
        ? "#e8fdff"
        : !unlocked
          ? "#707884"
          : cleared
            ? "#ffe27a"
            : "#c8d8e0";
      text(ctx, tier.name, bx + bw / 2, by + 3, {
        color: nameColor,
        size: 7,
        align: "center",
      });
      let status = "OPEN ☆";
      if (!unlocked) status = "LOCKED";
      else if (key === "ascend") status = ascendBest > 0 ? `BEST ${ascendBest}` : "OPEN";
      else if (cleared) status = "CLEARED ★";
      const statusColor = !unlocked
        ? "#ff8a8a"
        : cleared
          ? "#ffd166"
          : key === "ascend" && ascendBest > 0
            ? "#8fe3ff"
            : "#9fc8d8";
      text(ctx, status, bx + bw / 2, by + 13, {
        color: statusColor,
        size: 6,
        align: "center",
      });
      const detail =
        key === "ascend"
          ? unlocked
            ? `NEXT C${ascendNext}`
            : "NEED PRO+"
          : `CYCLE ${standardTierCycle(key)}`;
      text(ctx, detail, bx + bw / 2, by + 22, {
        color: "#7f93a4",
        size: 5,
        align: "center",
      });
    }

    // Controls reminder.
    rect(ctx, W / 2 - 132, 157, 264, 16, "rgba(10,12,16,0.8)");
    rect(ctx, W / 2 - 132, 157, 264, 1, "#2c3a44");
    rect(ctx, W / 2 - 132, 172, 264, 1, "#2c3a44");
    text(ctx, "D-PAD MOVE / DIG    A DIG / VALVE", W / 2, 159, {
      color: "#dce9f2",
      size: 7,
      align: "center",
    });
    text(ctx, "B SLUICE PUMP · X SEISMIC CHARGE · 12 STAGES · 4 WORLDS", W / 2, 166, {
      color: "#9fc8d8",
      size: 5,
      align: "center",
    });

    const promptBlink = Math.floor(elapsed * 2.5) % 2 === 0;
    if (restoredCheckpoint) {
      text(ctx, "LEFT/RIGHT TIER · UP/DOWN MENU · A/START CONFIRM", W / 2, 177, {
        color: promptBlink ? "#fff3c4" : "#c9963f",
        size: 6,
        align: "center",
      });
    } else {
      text(ctx, "PRESS A / START", W / 2, 175, {
        color: promptBlink ? "#fff3c4" : "#c9963f",
        size: 9,
        align: "center",
      });
    }

    // Continue/New Run menu (with checkpoint), or compact strata motif.
    const px = 10;
    const py = 188;
    const pw = 300;
    const ph = 42;
    if (restoredCheckpoint) {
      const cp = restoredCheckpoint;
      const cpCfg = LEVELS[cp.level - 1] || LEVELS[0];
      const selContinue = titleMenuSel === "continue";
      drawPanel(ctx, px, py, pw, ph, "#0a0c0f", "#1d1410", "#6b4a2a");
      text(ctx, "CAMPAIGN CHECKPOINT FOUND", W / 2, py + 2, {
        color: "#ffe27a",
        size: 7,
        align: "center",
      });
      rect(ctx, px + 12, py + 12, pw - 24, 12, selContinue ? "#16324a" : "#0d1118");
      rect(ctx, px + 12, py + 12, 2, 12, selContinue ? "#8fe3ff" : "#33414f");
      text(
        ctx,
        `${selContinue ? ">" : " "} CONTINUE · ${tierLabelForCycle(cp.cycle)} · W${cp.world}-${cp.stage} ${cpCfg.name}`,
        W / 2,
        py + 14,
        { color: selContinue ? "#e8fdff" : "#8fa4b8", size: 6, align: "center" },
      );
      const newCycle = targetCycleForTier(selKey);
      const newTierLabel = tierLabelForCycle(newCycle);
      const newLocked = !isTierUnlocked(selKey, pInfo);
      rect(ctx, px + 12, py + 25, pw - 24, 12, !selContinue ? "#16324a" : "#0d1118");
      rect(ctx, px + 12, py + 25, 2, 12, !selContinue ? "#8fe3ff" : "#33414f");
      text(
        ctx,
        `${!selContinue ? ">" : " "} NEW RUN · ${newTierLabel} · ${newLocked ? "LOCKED" : `W1-1 ${LEVELS[0].name}`}`,
        W / 2,
        py + 27,
        { color: !selContinue ? "#e8fdff" : "#8fa4b8", size: 6, align: "center" },
      );
      text(ctx, "4 WORLDS · 12 STAGES · CYCLE 1-99", W / 2, 232, {
        color: "#6f6252",
        size: 5,
        align: "center",
      });
      return;
    }
    drawPanel(ctx, px, py, pw, ph, "#0a0c0f", "#1d1410", "#6b4a2a");

    const ix = px + 2;
    const iw = pw - 4;
    const bands = [
      { label: "1  UPPER UNDERMINE", y: 191, col: "#3a2a1c", edge: "#4f6b38", ink: "#ffe0a8" },
      { label: "2  THE DROWNED WORKS", y: 199, col: "#16303a", edge: "#2f6470", ink: "#b5f0fa" },
      { label: "3  OBSIDIAN GALLERY", y: 207, col: "#241322", edge: "#6b3e4e", ink: "#ffb0c8" },
      { label: "4  THE PRIMORDIAL VAULT", y: 215, col: "#0d1c2c", edge: "#27476b", ink: "#ffe2a0" },
    ];
    for (const band of bands) {
      rect(ctx, ix, band.y, iw, 7, band.col);
      rect(ctx, ix, band.y, iw, 1, band.edge);
      text(ctx, band.label, ix + iw - 5, band.y + 1, {
        color: band.ink,
        size: 5,
        align: "right",
      });
    }
    // Embedded ore and crystal glints in the strata.
    for (let i = 0; i < 9; i++) {
      const gx = ix + 40 + ((i * 37) % 176);
      const gy = 193 + ((i * 5) % 26);
      rect(ctx, gx, gy, 2, 2, i % 3 === 0 && flick ? "#fff3c4" : "#ffd447");
    }
    // Flint and lantern in the compact cutaway on the left.
    const flintBob = Math.round(Math.sin(elapsed * 2.2));
    const lanternPulse = Math.sin(elapsed * 4.5) * 0.5 + 0.5;
    const glowAlpha = 0.08 + lanternPulse * 0.1;
    rect(ctx, 14, 193 + flintBob, 28, 26, `rgba(255,226,122,${glowAlpha.toFixed(2)})`);
    drawSpriteScaled(ctx, SPR_MINER, PAL_MINER, 16, 198 + flintBob, 1);
    rect(ctx, 33, 200 + flintBob, 2, 4, "#6b4a1e");
    rect(ctx, 32, 204 + flintBob, 4, 5, "#ffd447");
    rect(ctx, 33, 205 + flintBob, 2, 3, "#fff6c2");
    // Animated water strip along the bottom of the panel.
    for (let i = 0; i < 16; i++) {
      const wx = 44 + i * 16;
      const wave = Math.floor(elapsed * 4 + i) % 3;
      rect(ctx, wx, 223 + wave, 11, 2, "#2f8fe8");
      if (i % 3 === 0) rect(ctx, wx + 2, 225 + wave, 5, 1, "#b0d8ff");
    }

    text(ctx, "LEFT/RIGHT CHOOSE TIER · A / START ENTER THE SHAFT", W / 2, 232, {
      color: "#6f6252",
      size: 5,
      align: "center",
    });
  }

  // -- public interface -----------------------------------------------------

  reset(seed, { checkpoint, progress });

  const render = (ctx) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    let shakeX = 0;
    let shakeY = 0;
    if (beat && (beat.type === "hit" || beat.type === "defeat")) {
      const e = beat.dur - beat.timer;
      if (e < SHAKE_TIME) {
        const mag = 4 * (1 - e / SHAKE_TIME);
        shakeX = Math.round(Math.sin(elapsed * 93) * mag);
        shakeY = Math.round(Math.cos(elapsed * 71) * mag);
      }
    }
    if (shakeX || shakeY) {
      clear(ctx, cfg.pal.bg);
      ctx.save();
      ctx.translate(shakeX, shakeY);
      drawPlayfield(ctx);
      ctx.restore();
    } else {
      drawPlayfield(ctx);
    }
  };

  const getState = () => {
    if (state === "title") {
      const cp = restoredCheckpoint;
      const w = cp ? cp.world : 1;
      const s = cp ? cp.stage : 1;
      const lv = cp ? cp.level : 1;
      const def = LEVELS[lv - 1] || LEVELS[0];
      return {
        state: "title",
        score: 0,
        level: lv,
        levels: NUM_LEVELS,
        world: w,
        stage: s,
        worldName: worldNameOf(w),
        stageName: def.name,
        lives: START_LIVES,
        time: LEVELS[0].time,
        cycle,
        tier: tierKeyForCycle(cycle),
        tierKey: tierKeyForCycle(cycle),
        tierLabel: tierLabelForCycle(cycle),
        selectedTier: selectedTierKey,
        label: cycle > 1 ? `CYCLE ${cycle}` : "DEEP EXCAVATION",
        message: message || "PRESS A / START",
        checkpointAvailable: Boolean(cp),
      };
    }
    let label;
    if (beat) {
      if (beat.type === "hit") label = "FLINT HIT — RESPAWNING";
      else if (beat.type === "defeat") label = "FLINT DOWN";
      else if (beat.type === "stageclear") label = "STAGE CLEAR";
      else if (beat.type === "worldclear") label = `WORLD ${beat.world ?? world} CLEAR`;
      else label = `CYCLE ${cycle} CLEAR`;
    } else if (state === "won") {
      label = "UNDERMINE SAVED";
    } else if (state === "over") {
      label = "SHIFT OVER";
    } else {
      label = `ORE ${ore}/${oreTotal}`;
      if (boss) {
        label += boss.alive
          ? ` · ${boss.name} ${boss.hp}/${boss.maxHp}${boss.phaseCount > 1 ? ` P${boss.phase}/${boss.phaseCount}` : ""}`
          : ` · ${boss.name} DOWN`;
      } else if (rival) {
        label += rival.alive
          ? ` · ${rival.name} ${rival.hp}/${rival.maxHp}`
          : ` · ${rival.name} DRIVEN OFF`;
      } else {
        label += ` · W${world}-${stage} ${cfg.name}`;
      }
    }
    return {
      state,
      score,
      level,
      levels: NUM_LEVELS,
      world,
      stage,
      worldName: worldNameOf(world),
      stageName: cfg.name,
      lives,
      time: Math.max(0, Math.round(timeLeft * 10) / 10),
      cycle,
      tier: tierKeyForCycle(cycle),
      tierKey: tierKeyForCycle(cycle),
      tierLabel: tierLabelForCycle(cycle),
      label,
      message: message || "",
      phase: beat ? beat.type : state === "playing" ? "play" : state,
      pumpReady: world >= 2 ? pumpCd <= 0 : false,
      chargeReady: world >= 3 ? chargeCd <= 0 : false,
      checkpointAvailable: Boolean(
        state === "won"
          ? winCheckpoint
          : beat && beat.type === "campaign"
            ? winCheckpoint
            : stageCheckpoint,
      ),
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return restoredCheckpoint ? { ...restoredCheckpoint } : null;
    }
    if (state === "won") {
      return winCheckpoint ? { ...winCheckpoint } : null;
    }
    if (beat && beat.type === "campaign") {
      return winCheckpoint ? { ...winCheckpoint } : null;
    }
    return stageCheckpoint ? { ...stageCheckpoint } : null;
  };

  return {
    reset,
    startRun,
    update(input, dt) {
      update(input, dt);
    },
    render,
    getState,
    getCheckpoint,
  };
}
