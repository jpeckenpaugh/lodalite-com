// LDL-011 Garden Siege
// Gardener Fern defends the glasshouse from the Gloombug brood.
// D-pad moves Fern; A fires seed pellets. Hit middle joints to split segmented
// crawlers, dodge burrowers and armored beetles, pop falling sap, and bring
// down the Grub Queen in the midnight Glasshouse.
// Three beds: Sprout Row -> Mushroom Hollow -> The Glasshouse.
// Controls: D-pad move, A Fire. START pauses and Home exits (shell-owned).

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
const HUD_H = 24;
const TRAY_Y = 206;

const PLAY_MIN_X = 12;
const PLAY_MAX_X = W - 12;
const PLAY_MIN_Y = 160;
const PLAY_MAX_Y = 202;
const PLAYER_SPEED = 112;

const LANE_MIN = 14;
const LANE_MAX = W - 14;
const GROUND_Y = 190;
const DROP_H = 10;
const DROP_TIME = 0.16;
const BODY_SPACING = 8;
const GROUND_SPEED = 26;
const FEAST_PAUSE = 0.9;

const BULLET_SPEED = 268;
const BASE_BULLET_CAP = 3;
const BASE_FIRE_COOLDOWN = 0.17;
const HIT_HALF_W = 8;
const HIT_HALF_H = 8.5;

const SEEDLING_Y = 232;
const LEVEL_COUNT = 3;

const LEVELS = [
  {
    id: "sprout",
    name: "SPROUT ROW",
    short: "SPROUT ROW",
    introStory: "Gloombug scouts probe the morning sprout beds.",
    seedX: [52, 160, 268],
    bloomSpots: [{ x: 248, y: 118 }],
    startBlooms: 1,
    maxBlooms: 1,
    bloomInterval: 19,
    dropChance: 0.08,
    accent: "#9be564",
    bannerBg: "#10261c",
    hudBg: "#0b1711",
    hudLine: "#254b35",
    hudLine2: "#3f7a55",
    hudText: "#f4f1d0",
    hudMuted: "#7ea98b",
    trayBg: "#1b120c",
    trayEdge: "#3d2a1b",
    trayEdge2: "#2b1c12",
    slotBg: "#251a12",
    slotTop: "#3a2a1c",
    seedPal: { l: "#5fd35f", L: "#2f8f45" },
  },
  {
    id: "mushroom",
    name: "MUSHROOM HOLLOW",
    short: "HOLLOW",
    introStory: "Shielded joints and burrowers lurk under the caps.",
    seedX: [46, 122, 198, 274],
    bloomSpots: [{ x: 64, y: 142 }, { x: 256, y: 142 }, { x: 160, y: 128 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 15,
    dropChance: 0.1,
    accent: "#d9a0ff",
    bannerBg: "#1d1429",
    hudBg: "#140d1c",
    hudLine: "#3c2b55",
    hudLine2: "#6d4d91",
    hudText: "#f4e9ff",
    hudMuted: "#a08bbf",
    trayBg: "#1d1622",
    trayEdge: "#4a3a5c",
    trayEdge2: "#332843",
    slotBg: "#281f30",
    slotTop: "#3f3150",
    seedPal: { l: "#e8c15a", L: "#9b6a34" },
  },
  {
    id: "glasshouse",
    name: "THE GLASSHOUSE",
    short: "GLASSHOUSE",
    introStory: "Midnight. The Grub Queen rises beneath the glass!",
    seedX: [36, 96, 156, 216, 276],
    bloomSpots: [{ x: 48, y: 128 }, { x: 272, y: 128 }, { x: 160, y: 112 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 14,
    dropChance: 0.12,
    accent: "#8fe7ff",
    bannerBg: "#0a1c2a",
    hudBg: "#06131d",
    hudLine: "#1d4a63",
    hudLine2: "#3f8aa8",
    hudText: "#e6f8ff",
    hudMuted: "#7ba8bd",
    trayBg: "#0b1a24",
    trayEdge: "#2f6078",
    trayEdge2: "#1c4054",
    slotBg: "#102832",
    slotTop: "#28546a",
    seedPal: { l: "#79e6c8", L: "#2d8b78" },
  },
];

const PICKUP_DEFS = [
  { type: "triple", name: "TRIPLE SPORE", tag: "TRIPLE", color: "#9cf06b", dur: 10 },
  { type: "rapid", name: "RAPID FIRE", tag: "RAPID", color: "#ffd166", dur: 10 },
  { type: "shield", name: "LEAF SHIELD", tag: "SHIELD", color: "#6ee7b7", dur: 9 },
  { type: "honey", name: "HONEY SLOW", tag: "HONEY", color: "#ffb347", dur: 8 },
  { type: "double", name: "SCORE X2", tag: "X2", color: "#7fe3ff", dur: 10 },
  { type: "repair", name: "SEEDLING REPAIRED", tag: "REPAIR", color: "#ff9ecb", dur: 0 },
];
const PICKUP_MAP = {};
for (const p of PICKUP_DEFS) PICKUP_MAP[p.type] = p;

// ---------------------------------------------------------------------------
// Pixel art (original art, authored for this cartridge)
// ---------------------------------------------------------------------------

const SPR_PLAYER = [
  "....HHHHHH.....",
  "...HHHHHHHH....",
  "..HHhhhhhhHH...",
  "....ssssss.....",
  "...sesssses....",
  "...ssssssss....",
  "....sBBBBs.....",
  "...tBBBBBBt....",
  "..stBBBBBBts...",
  "..stBBBBBBts...",
  "..g.BBBBBB.g...",
  "....BBBBBB.....",
  "....pp..pp.....",
  "...ppp..ppp....",
];
const PAL_PLAYER = {
  H: "#e8c45a",
  h: "#b98b32",
  s: "#f0c39a",
  e: "#1b2317",
  B: "#2e8f7c",
  b: "#226b5c",
  t: "#4fbfa6",
  g: "#f4efe2",
  p: "#5a3a22",
};

const SPR_SEED_SPROUT = [
  "..l...l..",
  ".lLl.lLl.",
  "..lLlLl..",
  "...lLl...",
  "....l....",
  "....L....",
  "....L....",
  "....L....",
  "....L....",
];
const PAL_SEED_ALIVE = { l: "#5fd35f", L: "#2f8f45" };

const SPR_SEED_DEAD = [
  ".........",
  ".........",
  "....b....",
  "...b.b...",
  "..b...b..",
  "....b....",
  "....b....",
  "....b....",
  "...bbb...",
];
const PAL_SEED_DEAD = { b: "#6b5236" };

const SPR_HEAD = [
  "a..........a",
  ".a........a.",
  "..oooooooo..",
  ".oyyooooyyo.",
  "oyyooooooyyo",
  "oooooooooooo",
  "omoooooooomo",
  ".oooooooooo.",
  "..oo....oo..",
];
const PAL_HEAD = { o: "#7fdc4a", y: "#f7f7d8", m: "#f08a2e", a: "#f08a2e" };
const PAL_HEAD_L2 = { o: "#9a63d6", y: "#fff0c2", m: "#ff9a3c", a: "#ffc15a" };
const PAL_HEAD_ARMOR = { o: "#6f8ba1", y: "#e6f4ff", m: "#ffd166", a: "#d3e6f2" };
const PAL_HEAD_FLASH = { o: "#fff6d4", y: "#ffffff", m: "#ffd9a0", a: "#fff0c0" };

const SPR_BODY = [
  ".oooooo.",
  "ooglygoo",
  "oglggglo",
  "oggggggo",
  "oggggggo",
  "ooglggoo",
  ".oooooo.",
];
const PAL_BODY = { o: "#1f4a25", g: "#7fdc4a", l: "#c6f27c", y: "#b56cff" };
const PAL_BODY_L2 = { o: "#2c1640", g: "#9a63d6", l: "#e2c6ff", y: "#ffc15a" };
const PAL_BODY_ARMOR = { o: "#22303d", g: "#6f8ba1", l: "#d3e6f2", y: "#ffd166" };
const PAL_BODY_FLASH = { o: "#fff6d4", g: "#ffffff", l: "#ffffff", y: "#ffd9a0" };

const SPR_PLANT_A = ["..g..", ".gGg.", "..s..", "g.s.g", ".gsg."];
const SPR_PLANT_B = ["..p..", ".pPp.", "..s..", ".gGg.", "..s.."];
const SPR_PLANT_C = ["..g..", "..g..", "g.g.g", ".gGg.", "..s.."];

const SPR_BEETLE = [
  "..h..........h..",
  "..hh........hh..",
  "...bbbbbbbbbb...",
  "..bBBBBBBBBBBb..",
  ".bBBllBBBBllBBb.",
  ".bBBlBBBBBBBlBb.",
  ".bBBBBBBBBBBBBb.",
  ".bBBBBssssBBBBb.",
  "..bBBBBBBBBBBb..",
  "...bbBBBBBBbb...",
  "....l.l..l.l....",
  "...l..l..l..l...",
];
const PAL_BEETLE = { b: "#172a3a", B: "#5b86b0", l: "#d5ecfa", s: "#2c4660", h: "#f1e4b5" };
const PAL_BEETLE_L2 = { b: "#2a1a2e", B: "#8a5fa8", l: "#f0d9ff", s: "#4d2f63", h: "#ffe2a8" };
const PAL_BEETLE_FLASH = { b: "#fff2cc", B: "#ffffff", l: "#ffffff", s: "#ffd9a0", h: "#ffffff" };

const SPR_BURROWER = [
  "..c........c..",
  ".cc..pppp..cc.",
  "..c.pPPPPp.c..",
  "....pPllPp....",
  "...pPPPPPPp...",
  "...pPpPPpPp...",
  "....pPPPPp....",
  "...cc.pp.cc...",
  "..c...pp...c..",
];
const PAL_BURROWER = { p: "#6e3a4a", P: "#c9798c", l: "#ffe9b0", c: "#f1e4c0" };
const PAL_BURROWER_FLASH = { p: "#fff2cc", P: "#ffffff", l: "#ffffff", c: "#ffffff" };

const SPR_APHID = [
  "w.......w",
  ".ww...ww.",
  "..aAAAa..",
  ".aAAAAAa.",
  ".aAeAeAa.",
  "..aAAAa..",
  "...aaa...",
  "....a....",
];
const PAL_APHID = { w: "#d8f6ff", a: "#1f5a48", A: "#8ff0b5", e: "#16261f" };
const PAL_APHID_NIGHT = { w: "#cfe9ff", a: "#273c7a", A: "#9fd6ff", e: "#0a1220" };
const PAL_APHID_FLASH = { w: "#ffffff", a: "#fff2cc", A: "#ffffff", e: "#ffffff" };

const SPR_QUEEN_HEAD = [
  "..c....c.c....c...",
  ".ccc..ccccc..ccc..",
  "..qqqqqqqqqqqqqq..",
  ".qQQQQQQQQQQQQQQq.",
  "qQQQQQQQQQQQQQQQQq",
  "qQQQeeQQQQQQeeQQQq",
  "qQQQeeQQQQQQeeQQQq",
  "qQQQQQQQQQQQQQQQQq",
  "qQQQQppQQQQppQQQQq",
  ".qQQQQmmmmmmQQQQq.",
  "..qQQQQmmmmQQQQq..",
  "...qqQQQQQQQQqq...",
  "....qqqqqqqqqq....",
  "....q.q....q.q....",
  "....q.q....q.q....",
];
const PAL_QUEEN = {
  Q: "#efe0ff",
  q: "#4a3566",
  c: "#ffd166",
  e: "#ff4f8b",
  m: "#ff9a3c",
  p: "#ffb3c7",
  l: "#fff6ff",
};
const PAL_QUEEN_ENRAGED = {
  Q: "#ffd0dc",
  q: "#6e1d3e",
  c: "#fff0a0",
  e: "#fff05a",
  m: "#ff6b3c",
  p: "#ff8fae",
  l: "#ffffff",
};
const PAL_QUEEN_FLASH = {
  Q: "#ffffff",
  q: "#fff3c4",
  c: "#ffffff",
  e: "#ffffff",
  m: "#ffffff",
  p: "#ffffff",
  l: "#ffffff",
};

const SPR_QUEEN_BODY = [
  ".qqqqqqqqqq.",
  "qQQQQQQQQQQq",
  "qQppQQQQppQq",
  "qQQQQQQQQQQq",
  "qQQQQQQQQQQq",
  ".qQQQQQQQQq.",
  "..qqqqqqqq..",
];

const SPR_MUSHROOM = [
  "......rrrrrrrr......",
  "....rrRRRRRRRRrr....",
  "...rRRRWWWRRWWWRr...",
  "..rRRRRRRRRRRRRRRr..",
  ".rRRWWWWRRRRRRWWWRr.",
  ".rRRRRRRRRRRRRRRRRr.",
  "..rRRRRRRRRRRRRRRr..",
  "...rrRRRRRRRRRRrr...",
  ".....ssssssssss.....",
  "......sSSSSSSs......",
  "......sSSSSSSs......",
  "......ssssssss......",
  ".....ssssssssss.....",
  "....ssssssssssss....",
];
const MUSHROOM_PALS = [
  { r: "#6e2626", R: "#d9534f", W: "#fff0d0", s: "#e8d8b0", S: "#b8a078" },
  { r: "#3b2a5e", R: "#8a63c9", W: "#e8dcff", s: "#bda9d6", S: "#8d76ad" },
  { r: "#6b3d17", R: "#e08a3a", W: "#ffe7b0", s: "#d9c39a", S: "#a8895c" },
];
const MUSHROOM_FLASH = { r: "#fff2cc", R: "#ffffff", W: "#ffffff", s: "#ffe9c0", S: "#ffe0b0" };

const SPR_BLOOM = [
  "....p....",
  "...pPp...",
  "..pPyPp..",
  "..pPyPp..",
  "...pPp...",
  "....s....",
  "....S....",
  "....S....",
  "...sSs...",
  "..l.S.l..",
  "...lll...",
];
const PAL_BLOOM = {
  p: "#b45a1c",
  P: "#ffd166",
  y: "#fff6c2",
  s: "#3f8a4a",
  S: "#2f6b3a",
  l: "#7fdc8a",
};

// 5x7 pixel glyphs for the title logo, banners, and ending.
const GLYPHS = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  ",": ["00000", "00000", "00000", "00000", "00100", "00100", "01000"],
  "'": ["00100", "00100", "00000", "00000", "00000", "00000", "00000"],
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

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
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & RIGHT ? 1 : 0) - (active & LEFT ? 1 : 0);
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & DOWN ? 1 : 0) - (active & UP ? 1 : 0);
}

function drawSprite(ctx, rows, palette, x, y, flip = false, scale = 1) {
  const s = scale;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === "." || ch === " ") continue;
      const col = palette[ch];
      if (!col) continue;
      const cx = flip ? row.length - 1 - c : c;
      rect(ctx, x + cx * s, y + r * s, s, s, col);
    }
  }
}

function drawPixelTextRaw(ctx, str, startX, y, scale, color) {
  const step = 6 * scale;
  for (let i = 0; i < str.length; i++) {
    const glyph = GLYPHS[str[i]] || GLYPHS[" "];
    for (let r = 0; r < 7; r++) {
      const row = glyph[r];
      for (let c = 0; c < 5; c++) {
        if (row[c] === "1") rect(ctx, startX + i * step + c * scale, y + r * scale, scale, scale, color);
      }
    }
  }
}

function drawPixelText(ctx, str, x, y, scale, color, align = "left", shadow = null) {
  const s = String(str).toUpperCase();
  const total = s.length * 6 * scale - scale;
  const startX = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  if (shadow) drawPixelTextRaw(ctx, s, startX + scale, y + scale, scale, shadow);
  drawPixelTextRaw(ctx, s, startX, y, scale, color);
}

function drawMound(ctx, x, y) {
  rect(ctx, x - 6, y, 12, 4, "#4a3324");
  rect(ctx, x - 4, y - 2, 8, 2, "#6b4a32");
  rect(ctx, x - 2, y - 3, 4, 1, "#8a6444");
  rect(ctx, x + 2, y + 1, 2, 1, "#332216");
}

export function createGame({ seed = 1 } = {}) {
  let runSeed = seed;
  let titleRng;
  let rng;
  let titleSparks = [];
  let titleTime = 0;
  let animTime = 0;

  let state = "title";
  let level = 1;
  let levelPhase = "intro";
  let score = 0;
  let elapsed = 0;
  let message = "";
  let introTimer = 0;
  let clearTimer = 0;
  let clearBonusInfo = null;

  let player = { x: W / 2, y: 196 };
  let seedlings = [];
  let bullets = [];
  let chains = [];
  let bugs = [];
  let hazards = [];
  let mushrooms = [];
  let blooms = [];
  let pickups = [];
  let particles = [];
  let floaters = [];
  let boss = null;

  let fireCooldown = 0;
  let dangerFlash = 0;
  let shieldFlash = 0;
  let nextChainId = 1;
  let bloomTimer = 0;
  let active = { triple: 0, rapid: 0, shield: 0, honey: 0, double: 0 };

  const currentConfig = () => LEVELS[clamp(level, 1, LEVEL_COUNT) - 1];
  const aliveSeedlings = () => {
    let n = 0;
    for (const s of seedlings) if (s.alive) n += 1;
    return n;
  };
  const totalSeedlings = () => seedlings.length || currentConfig().seedX.length;
  const slowFactor = () => (active.honey > 0 ? 0.52 : 1);
  const scoreMult = () => (active.double > 0 ? 2 : 1);

  const addScore = (amount) => {
    const gained = Math.max(0, Math.round(amount)) * scoreMult();
    score += gained;
    return gained;
  };

  const spawnBurst = (x, y, colors, count, power = 60) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.35 + rng.next() * 0.9);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 18,
        life: 0.3 + rng.next() * 0.35,
        maxLife: 0.65,
        color: rng.pick(colors),
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 180) particles.splice(0, particles.length - 180);
  };

  const addFloater = (x, y, label, color) => {
    floaters.push({
      x: clamp(x, 42, W - 42),
      y: Math.max(HUD_H + 10, y),
      text: label,
      color: color || "#fff3a0",
      life: 1.15,
      maxLife: 1.15,
      vy: -22,
    });
    if (floaters.length > 12) floaters.shift();
  };

  const nearestAliveSeed = (x) => {
    let best = null;
    let bestD = Infinity;
    for (const s of seedlings) {
      if (!s.alive) continue;
      const d = Math.abs(s.x - x);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  };

  // -------------------------------------------------------------------------
  // Setup / level building
  // -------------------------------------------------------------------------

  const makeSeedlings = (cfg) =>
    cfg.seedX.map((sx, i) => ({
      x: sx,
      y: SEEDLING_Y,
      alive: true,
      eatFlash: 0,
      reviveFlash: 0,
      seedPhase: (i * 1.37 + level * 0.61) % 6.283,
    }));

  const makeChain = (x, y, count, dir, zigTimer, speed, opts = {}) => {
    const segs = [];
    for (let i = 0; i < count; i++) {
      const armored = !!(opts.armorEvery && i > 0 && i % opts.armorEvery === 0);
      segs.push({
        x: x - dir * i * BODY_SPACING,
        y,
        hp: armored ? 2 : 1,
        maxHp: armored ? 2 : 1,
        armored,
        flash: 0,
      });
    }
    return {
      id: nextChainId++,
      segs,
      dir,
      speed,
      zigTimer,
      dropping: false,
      dropTime: 0,
      dropFrom: y,
      dropTo: y,
      ground: false,
      feastTimer: 0,
      dead: false,
      wiggle: rng.next() * 4,
      tint: opts.tint || "green",
    };
  };

  const makeBeetle = (x, y, cfg) => ({
    kind: "beetle",
    x,
    y,
    hp: 3,
    maxHp: 3,
    dir: rng.chance(0.5) ? 1 : -1,
    speed: 27 + rng.int(0, 4),
    wobble: rng.next() * 6.283,
    phase: rng.next() * 6.283,
    ground: false,
    feastTimer: 0,
    flash: 0,
    dead: false,
    tint: cfg.id === "mushroom" ? "l2" : "l1",
  });

  const makeBurrower = (x, y, cfg, dir = 1) => ({
    kind: "burrower",
    x,
    y,
    hp: 2,
    maxHp: 2,
    dir: dir || (rng.chance(0.5) ? 1 : -1),
    speed: 31 + rng.int(0, 4),
    state: "surface",
    stateTimer: 1.15 + rng.next() * 0.45,
    burrowDur: 0.62,
    burrowFromX: x,
    burrowFromY: y,
    burrowToX: x,
    targetY: y,
    dustTimer: 0,
    phase: rng.next() * 6.283,
    ground: false,
    feastTimer: 0,
    flash: 0,
    dead: false,
  });

  const makeAphid = (x, y, vxBase, cfg) => ({
    kind: "aphid",
    x,
    y,
    hp: 1,
    maxHp: 1,
    vx: vxBase || 0,
    vy: 38 + rng.int(0, 8),
    speed: 46 + rng.int(0, 6),
    phase: rng.next() * 6.283,
    state: "air",
    ground: false,
    feastTimer: 0,
    flash: 0,
    dead: false,
    tint: cfg.id === "glasshouse" ? "night" : "day",
  });

  const makeBoss = () => {
    const b = {
      kind: "boss",
      x: W / 2,
      y: 64,
      dir: 1,
      hp: 36,
      maxHp: 36,
      speed: 34,
      wiggle: 0,
      attackTimer: 2.0,
      pattern: 0,
      hitFlash: 0,
      dropStage: 0,
      enraged: false,
      dead: false,
      segs: [],
    };
    for (let i = 0; i < 5; i++) {
      b.segs.push({ x: b.x - 10 - i * 10, y: b.y });
    }
    return b;
  };

  const spawnBloom = (spot) => {
    blooms.push({
      x: clamp(spot.x, 20, W - 20),
      y: clamp(spot.y, HUD_H + 26, TRAY_Y - 42),
      phase: rng.next() * 6.283,
      age: 0,
      dead: false,
    });
  };

  const startLevel = (n) => {
    level = clamp(n, 1, LEVEL_COUNT);
    const cfg = currentConfig();
    seedlings = makeSeedlings(cfg);
    player = { x: W / 2, y: 196 };
    bullets = [];
    chains = [];
    bugs = [];
    hazards = [];
    mushrooms = [];
    blooms = [];
    pickups = [];
    particles = [];
    floaters = [];
    boss = null;
    fireCooldown = 0;
    dangerFlash = 0;
    shieldFlash = 0;
    nextChainId = 1;
    active = { triple: 0, rapid: 0, shield: 0, honey: 0, double: 0 };
    levelPhase = "intro";
    introTimer = 1.65;
    clearTimer = 0;
    clearBonusInfo = null;
    message = `${cfg.name}: ${cfg.introStory}`;

    // Initial blooms.
    for (let i = 0; i < cfg.startBlooms && i < cfg.bloomSpots.length; i++) {
      spawnBloom(cfg.bloomSpots[i]);
    }
    bloomTimer = cfg.bloomInterval;

    if (cfg.id === "sprout") {
      // Classic opening: two segmented crawlers with simple zigzags.
      chains.push(makeChain(88, 46, 7, 1, 0.46 + rng.next() * 0.1, 44 + rng.int(0, 4)));
      chains.push(makeChain(246, 64, 5, -1, 0.62 + rng.next() * 0.12, 42 + rng.int(0, 4)));
    } else if (cfg.id === "mushroom") {
      // Faster crawlers with shielded joints, plus burrowers and an armored beetle.
      chains.push(makeChain(82, 42, 6, 1, 0.42 + rng.next() * 0.08, 53 + rng.int(0, 4), { armorEvery: 2, tint: "l2" }));
      chains.push(makeChain(244, 58, 5, -1, 0.55 + rng.next() * 0.1, 50 + rng.int(0, 4), { armorEvery: 3, tint: "l2" }));
      bugs.push(makeBeetle(176, 48, cfg));
      bugs.push(makeBurrower(96, 76, cfg, 1));
      bugs.push(makeBurrower(264, 88, cfg, -1));
      // Toadstool screens that absorb seed pellets (shoot or route around them).
      mushrooms.push({ x: 74, y: 112, hp: 2, maxHp: 2, r: 11, variant: 0, hitFlash: 0, dead: false });
      mushrooms.push({ x: 244, y: 100, hp: 2, maxHp: 2, r: 11, variant: 1, hitFlash: 0, dead: false });
      mushrooms.push({ x: 160, y: 84, hp: 2, maxHp: 2, r: 11, variant: 2, hitFlash: 0, dead: false });
    } else {
      // Midnight Glasshouse: the Grub Queen and her brood.
      boss = makeBoss();
      bugs.push(makeAphid(44, 44, 16, cfg));
      bugs.push(makeAphid(276, 44, -16, cfg));
    }
  };

  const resetTitleState = (seedValue) => {
    runSeed = seedValue === undefined ? 1 : seedValue;
    titleRng = createRng(String(runSeed) + ":title");
    titleTime = 0;
    titleSparks = [];
    for (let i = 0; i < 18; i++) {
      titleSparks.push({
        x: titleRng.int(0, W),
        y: titleRng.int(28, 160),
        phase: titleRng.next() * 6.283,
        speed: 0.45 + titleRng.next() * 1.3,
        color: titleRng.pick(["#ffe9a6", "#9fe3aa", "#8fe7ff", "#ffd166"]),
      });
    }
    state = "title";
    level = 1;
    levelPhase = "intro";
    score = 0;
    elapsed = 0;
    message = "";
    animTime = 0;
    introTimer = 0;
    clearTimer = 0;
    clearBonusInfo = null;
    player = { x: W / 2, y: 196 };
    seedlings = makeSeedlings(LEVELS[0]);
    bullets = [];
    chains = [];
    bugs = [];
    hazards = [];
    mushrooms = [];
    blooms = [];
    pickups = [];
    particles = [];
    floaters = [];
    boss = null;
    fireCooldown = 0;
    dangerFlash = 0;
    shieldFlash = 0;
    nextChainId = 1;
    bloomTimer = 0;
    active = { triple: 0, rapid: 0, shield: 0, honey: 0, double: 0 };
    rng = createRng(runSeed);
  };

  const startRun = () => {
    rng = createRng(runSeed);
    state = "playing";
    score = 0;
    elapsed = 0;
    message = "";
    animTime = 0;
    level = 1;
    startLevel(1);
  };

  const reset = (seedValue = 1, options = {}) => {
    resetTitleState(seedValue);
    if (options && options.skipTitle === true) startRun();
  };

  // -------------------------------------------------------------------------
  // Pickups & bonuses
  // -------------------------------------------------------------------------

  const choosePickupType = () => {
    const hasDead = seedlings.some((s) => !s.alive);
    const pool = PICKUP_DEFS.filter((p) => p.type !== "repair" || hasDead);
    return rng.pick(pool).type;
  };

  const spawnPickup = (x, y, forcedType = null) => {
    const type = forcedType || choosePickupType();
    if (pickups.length >= 6) pickups.shift();
    const p = {
      x: clamp(x, 16, W - 16),
      y: clamp(y, HUD_H + 8, TRAY_Y - 12),
      vy: 28 + rng.int(0, 8),
      type,
      phase: rng.next() * 6.283,
      age: 0,
      dead: false,
    };
    pickups.push(p);
    return p;
  };

  const applyPickup = (p) => {
    const def = PICKUP_MAP[p.type];
    if (!def) return;
    p.dead = true;
    addScore(50);
    let label = `${def.name}!`;
    if (p.type === "triple") active.triple = Math.max(active.triple, def.dur);
    else if (p.type === "rapid") active.rapid = Math.max(active.rapid, def.dur);
    else if (p.type === "shield") {
      active.shield = Math.max(active.shield, def.dur);
      shieldFlash = 0.6;
    } else if (p.type === "honey") active.honey = Math.max(active.honey, def.dur);
    else if (p.type === "double") active.double = Math.max(active.double, def.dur);
    else if (p.type === "repair") {
      const deadSeed = seedlings.find((s) => !s.alive);
      if (deadSeed) {
        deadSeed.alive = true;
        deadSeed.eatFlash = 0;
        deadSeed.reviveFlash = 0.9;
        spawnBurst(deadSeed.x, deadSeed.y - 16, ["#9cf06b", "#fff3a0", "#6ee7b7"], 14, 80);
        label = "SEEDLING REPAIRED!";
      } else {
        addScore(400);
        label = "GARDEN BONUS +400!";
      }
    }
    spawnBurst(p.x, p.y, [def.color, "#fff6c2", "#ffffff"], 12, 70);
    addFloater(p.x, p.y - 8, label, def.color);
  };

  // -------------------------------------------------------------------------
  // Spawning & damage helpers
  // -------------------------------------------------------------------------

  const dropFromPest = (x, y, chance) => {
    if (rng.chance(chance)) spawnPickup(x, y);
  };

  const killBug = (bug, opts = {}) => {
    if (!bug || bug.dead) return;
    bug.dead = true;
    if (!opts.silent) {
      let pts = 25;
      if (bug.kind === "beetle") pts = 60;
      else if (bug.kind === "burrower") pts = 45;
      addScore(pts);
      const colors =
        bug.kind === "beetle"
          ? ["#5b86b0", "#d5ecfa", "#f1e4b5"]
          : bug.kind === "burrower"
          ? ["#c9798c", "#ffe9b0", "#6e3a4a"]
          : ["#8ff0b5", "#d8f6ff", "#1f5a48"];
      spawnBurst(bug.x, bug.y, colors, bug.kind === "aphid" ? 7 : 12, 70);
      if (bug.kind !== "aphid") addFloater(bug.x, bug.y - 8, `+${pts}`, "#fff3a0");
      dropFromPest(bug.x, bug.y, bug.kind === "aphid" ? 0.08 : 0.35);
    }
  };

  const hitBugDamage = (bug, hitX, hitY) => {
    if (!bug || bug.dead) return;
    if (bug.hp > 1) {
      bug.hp -= 1;
      bug.flash = 0.13;
      addScore(5);
      spawnBurst(hitX, hitY, ["#fff3a0", "#ffd166", "#ffffff"], 5, 60);
    } else {
      killBug(bug);
    }
  };

  const hitMushroom = (m, hitX, hitY) => {
    if (!m || m.dead) return;
    m.hp -= 1;
    m.hitFlash = 0.14;
    const pal = MUSHROOM_PALS[m.variant % MUSHROOM_PALS.length];
    if (m.hp <= 0) {
      m.dead = true;
      addScore(20);
      spawnBurst(m.x, m.y, [pal.R, pal.W, pal.s, "#8a6a48"], 14, 70);
      addFloater(m.x, m.y - 8, "+20", "#ffe9a6");
      if (rng.chance(0.28)) spawnPickup(m.x, m.y);
    } else {
      addScore(5);
      spawnBurst(hitX, hitY, [pal.W, pal.R, "#fff3a0"], 4, 45);
    }
  };

  const hitBloom = (bl) => {
    if (!bl || bl.dead) return;
    bl.dead = true;
    addScore(10);
    spawnBurst(bl.x, bl.y, ["#ffd166", "#fff6c2", "#b45a1c", "#7fdc8a"], 10, 60);
    const p = spawnPickup(bl.x, bl.y);
    addFloater(bl.x, bl.y - 10, "BLOOM!", "#ffe9a6");
    return p;
  };

  const destroyJoint = (chain, index) => {
    if (!chain || chain.dead || index < 0 || index >= chain.segs.length) return;
    const seg = chain.segs[index];
    chain.segs.splice(index, 1);
    addScore(seg.armored ? 15 : 10);
    const colors = seg.armored
      ? ["#6f8ba1", "#d3e6f2", "#ffd166"]
      : chain.tint === "l2"
      ? ["#9a63d6", "#e2c6ff", "#ffc15a"]
      : ["#c6f27c", "#7fdc4a", "#b56cff"];
    spawnBurst(seg.x, seg.y, colors, seg.armored ? 8 : 5, 50);
    const cfg = currentConfig();
    dropFromPest(seg.x, seg.y, cfg.dropChance);

    if (chain.segs.length === 0) {
      chain.dead = true;
      addScore(20);
      return;
    }

    if (index === 0) {
      // Head shot: next segment becomes the new head.
      return;
    }

    const tail = chain.segs.slice(index);
    chain.segs = chain.segs.slice(0, index);
    if (tail.length > 0) {
      tail[0].y = Math.min(tail[0].y, GROUND_Y);
      chains.push({
        id: nextChainId++,
        segs: tail,
        dir: -chain.dir,
        speed: chain.speed,
        zigTimer: 0.32 + rng.next() * 0.22,
        dropping: false,
        dropTime: 0,
        dropFrom: tail[0].y,
        dropTo: tail[0].y,
        ground: chain.ground,
        feastTimer: 0,
        dead: false,
        wiggle: rng.next() * 4,
        tint: chain.tint,
      });
    }
  };

  const hitChainSeg = (chain, index, hitX, hitY) => {
    const seg = chain.segs[index];
    if (!seg) return;
    if (seg.hp > 1) {
      seg.hp -= 1;
      seg.flash = 0.14;
      addScore(3);
      spawnBurst(hitX, hitY, ["#d3e6f2", "#ffd166", "#ffffff"], 5, 55);
      return;
    }
    destroyJoint(chain, index);
  };

  const eatSeedling = (source, seed) => {
    if (!seed || !seed.alive) return;
    seed.alive = false;
    seed.eatFlash = 0.7;
    dangerFlash = 0.5;
    addFloater(seed.x, seed.y - 30, "SEEDLING LOST!", "#ff8a6b");
    spawnBurst(seed.x, seed.y - 20, ["#9ee36b", "#5fd35f", "#f4e6a8", "#7a5a36"], 14, 75);
    for (const other of chains) {
      if (other !== source && other.segs.length && !other.ground) {
        other.zigTimer = Math.min(other.zigTimer, 0.16);
      }
    }
    if (source && typeof source.feastTimer === "number") source.feastTimer = FEAST_PAUSE;
    if (aliveSeedlings() === 0) {
      state = "over";
      message = `The Gloombug brood overran ${currentConfig().name}. Fern will replant at dawn.`;
    }
  };

  const repelWithShield = (x, y, label) => {
    shieldFlash = 0.35;
    addScore(10);
    spawnBurst(x, y, ["#6ee7b7", "#b8ffe0", "#9cf06b", "#fff3a0"], 10, 75);
    if (label) addFloater(x, y - 8, label, "#8ff5c8");
  };

  const attemptEatChain = (chain, seed) => {
    if (active.shield > 0) {
      repelWithShield(seed.x, seed.y - 18, "SHIELD!");
      chain.feastTimer = 0.9;
      destroyJoint(chain, 0);
      return;
    }
    eatSeedling(chain, seed);
  };

  const attemptEatBug = (bug, seed) => {
    if (active.shield > 0) {
      repelWithShield(seed.x, seed.y - 18, "SHIELD!");
      killBug(bug);
      return;
    }
    eatSeedling(bug, seed);
  };

  // -------------------------------------------------------------------------
  // Enemy updates
  // -------------------------------------------------------------------------

  const startDrop = (chain) => {
    const head = chain.segs[0];
    if (!head) return;
    if (head.y >= GROUND_Y - 0.01) {
      head.y = GROUND_Y;
      chain.ground = true;
      chain.dropping = false;
      return;
    }
    chain.dropping = true;
    chain.dropTime = 0;
    chain.dropFrom = head.y;
    chain.dropTo = Math.min(GROUND_Y, head.y + DROP_H);
  };

  const updateChain = (chain, dtE, dtReal) => {
    if (chain.dead) return;
    for (const s of chain.segs) if (s.flash > 0) s.flash = Math.max(0, s.flash - dtReal);
    const head = chain.segs[0];
    if (!head) {
      chain.dead = true;
      return;
    }
    chain.wiggle += dtE * 8;

    if (chain.ground) {
      const target = nearestAliveSeed(head.x);
      if (!target) {
        chain.dead = true;
        return;
      }
      const dirTo = Math.sign(target.x - head.x) || chain.dir;
      chain.dir = dirTo;
      head.y = GROUND_Y;
      if (chain.feastTimer > 0) {
        chain.feastTimer -= dtE;
      } else {
        head.x += dirTo * GROUND_SPEED * dtE;
        if (Math.abs(target.x - head.x) < 10) {
          head.x = target.x;
          attemptEatChain(chain, target);
          if (chain.dead) return;
        }
      }
    } else if (chain.dropping) {
      chain.dropTime += dtE;
      const t = Math.min(1, chain.dropTime / DROP_TIME);
      head.y = chain.dropFrom + (chain.dropTo - chain.dropFrom) * t;
      if (t >= 1) {
        chain.dropping = false;
        chain.dir *= -1;
        if (head.y >= GROUND_Y - 0.01) {
          head.y = GROUND_Y;
          chain.ground = true;
        } else {
          chain.zigTimer = 0.4 + rng.next() * 0.28;
        }
      }
    } else {
      chain.zigTimer -= dtE;
      head.x += chain.dir * chain.speed * dtE;
      let hitEdge = false;
      if (head.x < LANE_MIN) {
        head.x = LANE_MIN;
        hitEdge = true;
      } else if (head.x > LANE_MAX) {
        head.x = LANE_MAX;
        hitEdge = true;
      }
      if (hitEdge || chain.zigTimer <= 0) startDrop(chain);
    }

    for (let i = 1; i < chain.segs.length; i++) {
      const prev = chain.segs[i - 1];
      const cur = chain.segs[i];
      const dx = prev.x - cur.x;
      const dy = prev.y - cur.y;
      const d = Math.hypot(dx, dy);
      if (d > BODY_SPACING) {
        const k = (d - BODY_SPACING) / d;
        cur.x += dx * k;
        cur.y += dy * k;
      }
      if (cur.y > GROUND_Y + 2) cur.y = GROUND_Y + 2;
      cur.x = Math.max(LANE_MIN - 4, Math.min(LANE_MAX + 4, cur.x));
    }
  };

  const updateGroundBug = (bug, dtE, speed) => {
    const target = nearestAliveSeed(bug.x);
    if (!target) {
      bug.dead = true;
      return;
    }
    const dirTo = Math.sign(target.x - bug.x) || bug.dir;
    bug.dir = dirTo;
    if (bug.feastTimer > 0) {
      bug.feastTimer -= dtE;
      return;
    }
    bug.x += dirTo * speed * dtE;
    if (Math.abs(target.x - bug.x) < 9) {
      bug.x = target.x;
      attemptEatBug(bug, target);
    }
  };

  const updateBug = (bug, dtE, dtReal) => {
    if (bug.dead) return;
    if (bug.flash > 0) bug.flash = Math.max(0, bug.flash - dtReal);
    const cfg = currentConfig();

    if (bug.kind === "beetle") {
      if (bug.ground) {
        updateGroundBug(bug, dtE, bug.speed * 0.85);
        return;
      }
      bug.wobble += dtE * 3.2;
      bug.x += (Math.sin(bug.wobble * 0.9) * 22 + bug.dir * 10) * dtE;
      if (bug.x < LANE_MIN + 10) {
        bug.x = LANE_MIN + 10;
        bug.dir = 1;
      } else if (bug.x > LANE_MAX - 10) {
        bug.x = LANE_MAX - 10;
        bug.dir = -1;
      }
      bug.y += bug.speed * dtE;
      if (bug.y >= GROUND_Y) {
        bug.y = GROUND_Y;
        bug.ground = true;
        bug.state = "ground";
        spawnBurst(bug.x, bug.y + 4, ["#7a5a3e", "#a88a6a"], 5, 35);
      }
      return;
    }

    if (bug.kind === "burrower") {
      if (bug.ground) {
        updateGroundBug(bug, dtE, bug.speed * 1.05);
        return;
      }
      if (bug.state === "burrow") {
        bug.stateTimer -= dtE;
        const t = clamp(1 - bug.stateTimer / bug.burrowDur, 0, 1);
        bug.x = lerp(bug.burrowFromX, bug.burrowToX, t);
        bug.y = lerp(bug.burrowFromY, bug.targetY, t);
        bug.dustTimer -= dtE;
        if (bug.dustTimer <= 0) {
          bug.dustTimer = 0.11;
          particles.push({
            x: bug.x + Math.sin(bug.phase + t * 9) * 5,
            y: bug.y,
            vx: (bug.phase % 1 === 0 ? 1 : -1) * (8 + (t * 20) % 12),
            vy: -22 - (t * 30) % 18,
            life: 0.22,
            maxLife: 0.22,
            color: "#8a6444",
            size: 1,
          });
          if (particles.length > 180) particles.splice(0, particles.length - 180);
        }
        if (bug.stateTimer <= 0) {
          bug.x = bug.burrowToX;
          bug.y = bug.targetY;
          if (bug.y >= GROUND_Y - 0.01) {
            bug.y = GROUND_Y;
            bug.ground = true;
            bug.state = "ground";
          } else {
            bug.state = "surface";
            bug.stateTimer = 0.9 + rng.next() * 0.35;
          }
          spawnBurst(bug.x, bug.y, ["#8a6444", "#c9a070", "#4a3324"], 8, 45);
        }
        return;
      }
      // Surface state.
      bug.stateTimer -= dtE;
      bug.phase += dtE * 4;
      bug.x += bug.dir * bug.speed * dtE;
      if (bug.x < LANE_MIN + 8) {
        bug.x = LANE_MIN + 8;
        bug.dir = 1;
      } else if (bug.x > LANE_MAX - 8) {
        bug.x = LANE_MAX - 8;
        bug.dir = -1;
      }
      if (bug.stateTimer <= 0) {
        bug.state = "burrow";
        bug.burrowDur = 0.62;
        bug.stateTimer = bug.burrowDur;
        bug.burrowFromX = bug.x;
        bug.burrowFromY = bug.y;
        const target = nearestAliveSeed(bug.x);
        const tx = target ? target.x : bug.x;
        bug.burrowToX = clamp(tx + rng.int(-10, 10), LANE_MIN + 10, LANE_MAX - 10);
        bug.targetY = Math.min(GROUND_Y, bug.y + 30);
        bug.dustTimer = 0;
        spawnBurst(bug.x, bug.y, ["#8a6444", "#6b4a32", "#c9a070"], 6, 35);
      }
      return;
    }

    if (bug.kind === "aphid") {
      if (bug.ground) {
        updateGroundBug(bug, dtE, bug.speed * 1.12);
        return;
      }
      bug.phase += dtE * 9;
      bug.x += (Math.sin(bug.phase) * 38 + bug.vx) * dtE;
      bug.y += bug.vy * dtE;
      if (bug.x < LANE_MIN + 5) {
        bug.x = LANE_MIN + 5;
        bug.vx = Math.abs(bug.vx) + 8;
      } else if (bug.x > LANE_MAX - 5) {
        bug.x = LANE_MAX - 5;
        bug.vx = -Math.abs(bug.vx) - 8;
      }
      if (bug.y >= GROUND_Y) {
        bug.y = GROUND_Y;
        bug.ground = true;
        bug.state = "ground";
        spawnBurst(bug.x, bug.y + 3, ["#d8f6ff", "#8ff0b5"], 4, 30);
      }
    }
  };

  const liveAphids = () => {
    let n = 0;
    for (const b of bugs) if (!b.dead && b.kind === "aphid") n += 1;
    return n;
  };

  const spawnAphidsFromBoss = (count, cfg) => {
    if (liveAphids() >= 6) return false;
    for (let i = 0; i < count; i++) {
      const ax = clamp(boss.x + (i === 0 ? -8 : 10), LANE_MIN + 12, LANE_MAX - 12);
      const ay = boss.y + 8;
      bugs.push(makeAphid(ax, ay, i % 2 === 0 ? -20 : 20, cfg));
      spawnBurst(ax, ay, ["#8ff0b5", "#ffe9a6", "#ffb3c7"], 4, 45);
    }
    return true;
  };

  const spawnSapVolley = (count) => {
    const alive = seedlings.filter((s) => s.alive);
    if (alive.length === 0) return;
    for (let i = 0; i < count; i++) {
      const seed = alive[(rng.int(0, alive.length - 1) + i) % alive.length];
      const sx = boss ? boss.x : seed.x;
      const sy = boss ? boss.y + 9 : HUD_H + 8;
      hazards.push({
        kind: "sap",
        x: sx,
        y: sy,
        startX: sx,
        startY: sy,
        y0: sy,
        targetX: seed.x,
        vy: boss && boss.enraged ? 88 : 70,
        wobble: rng.next() * 6.283,
        dead: false,
      });
      if (boss) spawnBurst(sx, sy, ["#ffd166", "#ff9a3c", "#fff6c2"], 4, 45);
    }
  };

  const popHazard = (h, byBullet) => {
    if (!h || h.dead) return;
    h.dead = true;
    if (byBullet) addScore(15);
    spawnBurst(h.x, h.y, ["#c084fc", "#ffd166", "#fff6c2", "#7a5a36"], 8, 65);
  };

  const updateBoss = (dtE, dtReal) => {
    if (!boss || boss.dead) return;
    const cfg = currentConfig();
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dtReal);
    boss.wiggle += dtE * 3;
    const speed = boss.speed * (boss.enraged ? 1.25 : 1);
    boss.x += boss.dir * speed * dtE;
    if (boss.x > 250) {
      boss.x = 250;
      boss.dir = -1;
    } else if (boss.x < 70) {
      boss.x = 70;
      boss.dir = 1;
    }
    boss.y = 64 + Math.sin(boss.wiggle * 0.9) * 7;

    // Segments follow the queen's head like a rope.
    for (let i = 0; i < boss.segs.length; i++) {
      const prev = i === 0 ? boss : boss.segs[i - 1];
      const seg = boss.segs[i];
      const dx = prev.x - seg.x;
      const dy = prev.y - seg.y;
      const d = Math.hypot(dx, dy);
      const spacing = 10;
      if (d > spacing) {
        const k = (d - spacing) / d;
        seg.x += dx * k;
        seg.y += dy * k;
      }
      seg.x = clamp(seg.x, 20, W - 20);
      seg.y = clamp(seg.y, HUD_H + 14, 120);
    }

    const slowTimer = active.honey > 0 ? 0.72 : 1;
    boss.attackTimer -= dtE * slowTimer * (boss.enraged ? 1.35 : 1);
    if (boss.attackTimer <= 0) {
      let did = false;
      if (boss.pattern === 0) {
        did = spawnAphidsFromBoss(boss.enraged ? 2 : 1, cfg);
        if (!did) {
          spawnSapVolley(boss.enraged ? 3 : 2);
          did = true;
        }
      } else {
        spawnSapVolley(boss.enraged ? 3 : 2);
      }
      boss.pattern = (boss.pattern + 1) % 2;
      boss.attackTimer = (boss.enraged ? 2.15 : 2.95) + rng.next() * 0.25;
    }
  };

  const hitBoss = (dmg, hitX, hitY) => {
    if (!boss || boss.dead) return;
    boss.hp -= dmg;
    boss.hitFlash = 0.1;
    addScore(5);
    spawnBurst(hitX, hitY, ["#ffd166", "#ff9ecb", "#ffffff", "#efe0ff"], 4, 55);
    const thresholds = [0.75, 0.5, 0.25];
    const ratio = Math.max(0, boss.hp) / boss.maxHp;
    while (boss.dropStage < thresholds.length && ratio <= thresholds[boss.dropStage]) {
      spawnPickup(boss.x + rng.int(-18, 18), boss.y + 12);
      boss.dropStage += 1;
      spawnBurst(boss.x, boss.y + 8, ["#ffd166", "#fff6c2", "#9cf06b"], 10, 60);
    }
    if (!boss.enraged && boss.hp <= boss.maxHp * 0.5) {
      boss.enraged = true;
      dangerFlash = 0.5;
      addFloater(boss.x, boss.y - 16, "GRUB QUEEN ENRAGED!", "#ff7ab0");
      spawnBurst(boss.x, boss.y, ["#ff5c8a", "#ffd166", "#ffffff"], 16, 90);
    }
    if (boss.hp <= 0) killBoss();
  };

  const killBoss = () => {
    if (!boss || boss.dead) return;
    const deadBoss = boss;
    deadBoss.dead = true;
    boss = null;
    addScore(500);
    addFloater(deadBoss.x, deadBoss.y - 12, "GRUB QUEEN DOWN! +500", "#ffe9a6");
    spawnBurst(deadBoss.x, deadBoss.y, ["#efe0ff", "#ff5c8a", "#ffd166", "#8fe7ff"], 36, 130);
    for (const seg of deadBoss.segs) spawnBurst(seg.x, seg.y, ["#efe0ff", "#ffb3c7"], 6, 80);
    // Shockwave clears the remaining brood and sap.
    for (const chain of chains) {
      if (chain.dead) continue;
      for (const seg of chain.segs) spawnBurst(seg.x, seg.y, ["#9a63d6", "#e2c6ff"], 3, 50);
      chain.segs = [];
      chain.dead = true;
    }
    for (const bug of bugs) {
      if (bug.dead) continue;
      bug.dead = true;
      spawnBurst(bug.x, bug.y, ["#8ff0b5", "#d8f6ff"], 5, 70);
    }
    for (const h of hazards) {
      if (h.dead) continue;
      h.dead = true;
      spawnBurst(h.x, h.y, ["#c084fc", "#ffd166"], 4, 55);
    }
    hazards = [];
    bullets = [];
  };

  // -------------------------------------------------------------------------
  // Bullets
  // -------------------------------------------------------------------------

  const resolveBullet = (b) => {
    let best = null;
    let bestD = Infinity;
    const consider = (kind, ref, idx, x, y, hw, hh) => {
      const dx = b.x - x;
      const dy = b.y - y;
      if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) {
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = { kind, ref, idx };
        }
      }
    };

    for (const h of hazards) {
      if (h.dead) continue;
      consider("hazard", h, -1, h.x, h.y, 7, 8);
    }
    if (boss && !boss.dead) {
      consider("boss", boss, -1, boss.x, boss.y, 14, 10);
      for (let i = 0; i < boss.segs.length; i++) {
        const seg = boss.segs[i];
        consider("boss", boss, i, seg.x, seg.y, 9, 6);
      }
    }
    for (const bug of bugs) {
      if (bug.dead) continue;
      if (bug.kind === "burrower" && bug.state === "burrow") continue;
      const hw = bug.kind === "aphid" ? 7 : 8;
      const hh = bug.kind === "aphid" ? 7 : 7;
      consider("bug", bug, -1, bug.x, bug.y, hw, hh);
    }
    for (const chain of chains) {
      if (chain.dead) continue;
      for (let i = 0; i < chain.segs.length; i++) {
        const seg = chain.segs[i];
        consider("chain", chain, i, seg.x, seg.y, HIT_HALF_W, HIT_HALF_H);
      }
    }
    for (const m of mushrooms) {
      if (m.dead) continue;
      consider("mushroom", m, -1, m.x, m.y, m.r + 1, 9);
    }
    for (const bl of blooms) {
      if (bl.dead) continue;
      consider("bloom", bl, -1, bl.x, bl.y, 6, 9);
    }

    if (!best) return false;
    b.dead = true;
    if (best.kind === "hazard") {
      popHazard(best.ref, true);
    } else if (best.kind === "boss") {
      hitBoss(1, b.x, b.y);
    } else if (best.kind === "bug") {
      hitBugDamage(best.ref, b.x, b.y);
    } else if (best.kind === "chain") {
      hitChainSeg(best.ref, best.idx, b.x, b.y);
    } else if (best.kind === "mushroom") {
      hitMushroom(best.ref, b.x, b.y);
    } else if (best.kind === "bloom") {
      hitBloom(best.ref);
    }
    return true;
  };

  // -------------------------------------------------------------------------
  // Level flow
  // -------------------------------------------------------------------------

  const hasEnemies = () => {
    if (boss && !boss.dead) return true;
    for (const c of chains) if (!c.dead && c.segs.length > 0) return true;
    for (const b of bugs) if (!b.dead) return true;
    return false;
  };

  const clearLevel = () => {
    if (state !== "playing" || levelPhase !== "play") return;
    const cfg = currentConfig();
    const alive = aliveSeedlings();
    const total = totalSeedlings();
    const baseRaw = 100 + level * 50;
    const seedRaw = alive * 25;
    const perfectRaw = alive === total ? 50 : 0;
    const victoryRaw = level >= LEVEL_COUNT ? 500 : 0;
    const mult = scoreMult();
    const before = score;
    addScore(baseRaw);
    addScore(seedRaw);
    if (perfectRaw) addScore(perfectRaw);
    if (victoryRaw) addScore(victoryRaw);
    clearBonusInfo = {
      base: baseRaw * mult,
      seedPts: seedRaw * mult,
      perfect: perfectRaw * mult,
      victory: victoryRaw * mult,
      alive,
      total,
      gained: score - before,
    };
    hazards = [];
    bullets = [];
    for (const b of bugs) b.dead = true;
    for (const c of chains) {
      c.segs = [];
      c.dead = true;
    }
    if (level >= LEVEL_COUNT) {
      state = "won";
      message = `Grub Queen defeated! Fern's glasshouse blooms again at dawn. Final score ${Math.floor(score)}.`;
    } else {
      levelPhase = "clear";
      clearTimer = 2.0;
      message = `${cfg.name} cleared! ${alive} seedling${alive === 1 ? "" : "s"} saved.`;
    }
  };

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------

  const update = (input, dtRaw) => {
    const dtNum = Number.isFinite(dtRaw) ? dtRaw : 1 / 60;
    const dt = clamp(dtNum, 0, 0.05);

    if (state === "title") {
      titleTime += dt;
      return;
    }
    if (state === "won" || state === "over") {
      animTime += dt;
      return;
    }
    if (state !== "playing") return;

    animTime += dt;

    const updateParticles = (step) => {
      for (const p of particles) {
        p.life -= step;
        p.x += p.vx * step;
        p.y += p.vy * step;
        p.vy += 150 * step;
      }
      particles = particles.filter((p) => p.life > 0);
      for (const f of floaters) {
        f.life -= step;
        f.y += f.vy * step;
      }
      floaters = floaters.filter((f) => f.life > 0);
    };

    if (levelPhase === "intro") {
      introTimer -= dt;
      for (const bl of blooms) bl.age += dt;
      updateParticles(dt);
      if (introTimer <= 0) levelPhase = "play";
      return;
    }

    if (levelPhase === "clear") {
      clearTimer -= dt;
      updateParticles(dt);
      if (clearTimer <= 0) {
        if (level < LEVEL_COUNT) {
          startLevel(level + 1);
        } else {
          state = "won";
        }
      }
      return;
    }

    elapsed += dt;
    if (fireCooldown > 0) fireCooldown -= dt;
    if (dangerFlash > 0) dangerFlash -= dt;
    if (shieldFlash > 0) shieldFlash -= dt;

    for (const key of ["triple", "rapid", "shield", "honey", "double"]) {
      if (active[key] > 0) {
        active[key] = Math.max(0, active[key] - dt);
      }
    }

    for (const s of seedlings) {
      if (s.eatFlash > 0) s.eatFlash -= dt;
      if (s.reviveFlash > 0) s.reviveFlash -= dt;
    }

    // Player movement (D-pad only).
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    player.x += ax * PLAYER_SPEED * dt;
    player.y += ay * PLAYER_SPEED * dt;
    player.x = clamp(player.x, PLAY_MIN_X, PLAY_MAX_X);
    player.y = clamp(player.y, PLAY_MIN_Y, PLAY_MAX_Y);

    // Fire with A (hold or tap).
    const wantsFire = isHit(input, A) || isDown(input, A);
    if (wantsFire && fireCooldown <= 0) {
      let cap = BASE_BULLET_CAP;
      if (active.rapid > 0) cap += 4;
      if (active.triple > 0) cap += 3;
      const cooldown = BASE_FIRE_COOLDOWN * (active.rapid > 0 ? 0.45 : 1);
      if (active.triple > 0) {
        if (bullets.length === 0 || bullets.length + 3 <= cap) {
          bullets.push({ x: player.x, y: player.y - 8, vx: 0, vy: -BULLET_SPEED, dead: false });
          bullets.push({ x: player.x, y: player.y - 8, vx: -68, vy: -BULLET_SPEED, dead: false });
          bullets.push({ x: player.x, y: player.y - 8, vx: 68, vy: -BULLET_SPEED, dead: false });
          fireCooldown = cooldown;
        }
      } else if (bullets.length < cap) {
        bullets.push({ x: player.x, y: player.y - 8, vx: 0, vy: -BULLET_SPEED, dead: false });
        fireCooldown = cooldown;
      }
    }

    const dtE = dt * slowFactor();

    for (const chain of chains) updateChain(chain, dtE, dt);
    for (const bug of bugs) updateBug(bug, dtE, dt);
    updateBoss(dtE, dt);
    if (state !== "playing") {
      // A seedling was eaten this frame; keep state frozen cleanly.
      chains = chains.filter((c) => !c.dead && c.segs.length > 0);
      bugs = bugs.filter((b) => !b.dead);
      updateParticles(dt);
      return;
    }

    // Falling sap/hazards.
    for (const h of hazards) {
      if (h.dead) continue;
      h.wobble += dtE * 4;
      h.y += h.vy * dtE;
      const p = clamp((h.y - h.y0) / (TRAY_Y - 6 - h.y0), 0, 1);
      h.x = h.startX + (h.targetX - h.startX) * p + Math.sin(h.wobble) * 5 * (1 - p * 0.5);
      if (h.y >= TRAY_Y - 4) {
        h.dead = true;
        const target = nearestAliveSeed(h.targetX);
        if (active.shield > 0) {
          repelWithShield(h.x, TRAY_Y - 10, "SAP BLOCKED!");
        } else if (target && Math.abs(target.x - h.targetX) < 16) {
          eatSeedling(h, target);
        } else {
          spawnBurst(h.x, TRAY_Y - 6, ["#c084fc", "#ffd166", "#7a5a36"], 8, 55);
        }
      }
    }
    hazards = hazards.filter((h) => !h.dead);
    if (state !== "playing") {
      updateParticles(dt);
      return;
    }

    // Mushrooms cool down their hit flash; blooms bob.
    for (const m of mushrooms) if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
    for (const bl of blooms) bl.age += dt;

    // Periodic bloom spawns.
    if (blooms.length < currentConfig().maxBlooms) {
      bloomTimer -= dt;
      if (bloomTimer <= 0) {
        const free = currentConfig().bloomSpots.filter(
          (spot) => !blooms.some((b) => !b.dead && Math.abs(b.x - spot.x) < 4 && Math.abs(b.y - spot.y) < 4)
        );
        if (free.length > 0) spawnBloom(rng.pick(free));
        bloomTimer = currentConfig().bloomInterval;
      }
    } else {
      bloomTimer = currentConfig().bloomInterval;
    }

    // Bullets advance and resolve collisions.
    for (const b of bullets) {
      if (b.dead) continue;
      b.x += (b.vx || 0) * dt;
      b.y += b.vy * dt;
      if (b.x < 4 || b.x > W - 4 || b.y < HUD_H + 2) {
        b.dead = true;
        continue;
      }
      resolveBullet(b);
    }
    bullets = bullets.filter((b) => !b.dead);
    chains = chains.filter((c) => !c.dead && c.segs.length > 0);
    bugs = bugs.filter((b) => !b.dead);
    mushrooms = mushrooms.filter((m) => !m.dead);
    blooms = blooms.filter((bl) => !bl.dead);

    // Pickups drift down and are caught by Fern.
    for (const p of pickups) {
      if (p.dead) continue;
      p.age += dt;
      p.y += p.vy * dt;
      p.x += Math.sin(p.age * 3.4 + p.phase) * 9 * dt;
      if (Math.abs(p.x - player.x) <= 13 && Math.abs(p.y - player.y) <= 13) {
        applyPickup(p);
        continue;
      }
      if (p.y > TRAY_Y + 2 || p.age > 14) {
        p.dead = true;
        spawnBurst(p.x, TRAY_Y - 2, ["#cfd6a0", "#8a9a70"], 4, 30);
      }
    }
    pickups = pickups.filter((p) => !p.dead);

    updateParticles(dt);

    if (state === "playing" && levelPhase === "play" && !hasEnemies()) {
      clearLevel();
    }
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  const drawSproutBackground = (ctx, cfg) => {
    clear(ctx, "#0d1a13");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 21) {
      rect(ctx, 0, y, W, 21, row % 2 === 0 ? "#13251a" : "#15291d");
      rect(ctx, 0, y + 20, W, 1, "#1d3827");
    }
    // Soft morning sunbeams.
    rect(ctx, 38, HUD_H, 16, TRAY_Y - HUD_H, "rgba(255,240,150,0.035)");
    rect(ctx, 132, HUD_H, 10, TRAY_Y - HUD_H, "rgba(255,240,150,0.028)");
    rect(ctx, 232, HUD_H, 18, TRAY_Y - HUD_H, "rgba(255,240,150,0.03)");
    const plantPalette = { g: "#2b5c3c", G: "#3f7d50", s: "#234c32", p: "#5a3f6e", P: "#8a63a6" };
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 24 + col * 52 + (row % 2 ? 6 : 0);
        const py = 42 + row * 21;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#213f2b");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#213f2b");
    rect(ctx, 0, HUD_H, W, 2, "rgba(255,247,200,0.10)");
  };

  const drawHollowBackground = (ctx) => {
    clear(ctx, "#161020");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#1c152a" : "#20182f");
      rect(ctx, 0, y + 21, W, 1, "#30244a");
    }
    // Distant giant toadstools in silhouette.
    const darkCap = { r: "#2a1f3c", R: "#3a2b52", W: "#4c3a68", s: "#241a30", S: "#2f2340" };
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 2, 76, false, 2);
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 258, 66, false, 2);
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 126, 50, false, 2);
    // Drifting spores.
    for (let i = 0; i < 14; i++) {
      const sx = (i * 61 + 17 + Math.sin(animTime * 0.5 + i * 1.3) * 12 + W) % W;
      const sy = HUD_H + ((i * 43 + animTime * (5 + (i % 3) * 3)) % (TRAY_Y - HUD_H - 10));
      const bright = (i + Math.floor(animTime * 2)) % 4 === 0;
      rect(ctx, Math.round(sx), Math.round(sy), bright ? 2 : 1, bright ? 2 : 1, bright ? "#c7a0ff" : "#6d4d91");
    }
    const plantPalette = { g: "#3a2f5a", G: "#5a4a7e", s: "#2a2342", p: "#8a5ac0", P: "#b98ae8" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row + col * 2) % 3;
        const px = 20 + col * 62 + (row % 2 ? 10 : 0);
        const py = 40 + row * 40;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    // Low mist.
    rect(ctx, 0, 168, W, 10, "rgba(160,120,200,0.07)");
    rect(ctx, 0, 184, W, 8, "rgba(160,120,200,0.05)");
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#3c2b55");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#3c2b55");
  };

  const drawGlasshouseBackground = (ctx) => {
    clear(ctx, "#06121f");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 18) {
      rect(ctx, 0, y, W, 18, row % 2 === 0 ? "#071527" : "#081a2e");
      rect(ctx, 0, y + 17, W, 1, "#0d2740");
    }
    // Stars.
    for (let i = 0; i < 34; i++) {
      const sx = (i * 53 + 19) % W;
      const sy = HUD_H + ((i * 37) % 122);
      const twinkle = (i * 7 + Math.floor(animTime * 2.5)) % 13 === 0;
      if (twinkle || i % 3 === 0) {
        rect(ctx, sx, sy, twinkle ? 2 : 1, twinkle ? 2 : 1, twinkle ? "#fff2b0" : "#8fc4e8");
      }
    }
    // Moon with crater shading and halo.
    rect(ctx, 248, 46, 12, 46, "rgba(150,210,255,0.04)");
    for (let dy = -13; dy <= 13; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 169 - dy * dy)));
      rect(ctx, 264 - half, 58 + dy, half * 2, 1, "#dcecff");
    }
    for (let dy = -11; dy <= 11; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 121 - dy * dy)));
      rect(ctx, 262 - half, 56 + dy, half * 2, 1, "#cfe4ff");
    }
    rect(ctx, 258, 52, 5, 3, "#b4cce8");
    rect(ctx, 266, 62, 4, 4, "#b4cce8");
    rect(ctx, 255, 63, 3, 2, "#b4cce8");

    // Glasshouse mullions and crossbars.
    for (let x = 0; x <= W; x += 40) {
      rect(ctx, x, HUD_H, 2, TRAY_Y - HUD_H, "rgba(120,200,230,0.13)");
    }
    for (const y of [86, 148]) {
      rect(ctx, 0, y, W, 2, "rgba(120,200,230,0.13)");
      rect(ctx, 0, y + 2, W, 1, "rgba(0,0,0,0.2)");
    }
    // Moonlight shafts.
    rect(ctx, 204, HUD_H, 22, TRAY_Y - HUD_H, "rgba(170,220,255,0.035)");
    rect(ctx, 164, HUD_H, 12, TRAY_Y - HUD_H, "rgba(170,220,255,0.025)");

    // Hanging vines with tiny lanterns.
    const vineXs = [28, 62, 256, 292];
    for (let i = 0; i < vineXs.length; i++) {
      const vx = vineXs[i];
      const len = 26 + (i % 2) * 12;
      for (let y = 0; y < len; y += 4) {
        rect(ctx, vx + (Math.floor(y / 4) % 2 ? 1 : -1), HUD_H + y, 2, 4, "#1f4a46");
      }
      const ly = HUD_H + len;
      const glow = (Math.floor(animTime * 3 + i) % 2) === 0;
      rect(ctx, vx - 2, ly, 5, 5, glow ? "#ffd166" : "#e0a94a");
      rect(ctx, vx - 1, ly + 1, 3, 3, "#fff3b0");
      rect(ctx, vx + 1, ly - 3, 1, 3, "#1f4a46");
    }
    // Moonlit plants.
    const plantPalette = { g: "#1f4a5e", G: "#2f6f84", s: "#163a4a", p: "#3f5fa0", P: "#6f8fd8" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 18 + col * 62 + (row % 2 ? 12 : 0);
        const py = 42 + row * 39;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#143a50");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#143a50");
  };

  const drawTray = (ctx, cfg) => {
    rect(ctx, 0, TRAY_Y, W, H - TRAY_Y, cfg.trayBg);
    rect(ctx, 0, TRAY_Y, W, 2, cfg.trayEdge);
    rect(ctx, 0, TRAY_Y + 2, W, 1, cfg.trayEdge2);
    for (const s of seedlings) {
      rect(ctx, s.x - 26, TRAY_Y + 8, 52, 24, cfg.slotBg);
      rect(ctx, s.x - 26, TRAY_Y + 8, 52, 1, cfg.slotTop);
    }
  };

  const drawBackground = (ctx, cfg) => {
    if (cfg.id === "sprout") drawSproutBackground(ctx, cfg);
    else if (cfg.id === "mushroom") drawHollowBackground(ctx);
    else drawGlasshouseBackground(ctx);
    drawTray(ctx, cfg);
  };

  const drawSeedling = (ctx, s, cfg) => {
    const bx = s.x;
    const by = s.y;
    rect(ctx, bx - 10, by - 4, 20, 4, "#3a2416");
    rect(ctx, bx - 7, by - 6, 14, 2, "#523420");
    if (s.alive) {
      const sway = Math.floor(animTime * 3 + s.seedPhase) % 2;
      // Short stem from the soil up into the leaves.
      rect(ctx, bx - 1, by - 12, 2, 9, cfg.seedPal.L);
      rect(ctx, bx - 1, by - 12, 1, 5, cfg.seedPal.l);
      drawSprite(ctx, SPR_SEED_SPROUT, cfg.seedPal, bx - 4 + sway, by - 21);
      rect(ctx, bx - 1, by - 23, 3, 3, "#f4ef9a");
      rect(ctx, bx, by - 22, 1, 1, "#e08a3a");
      rect(ctx, bx - 3, by - 15, 2, 1, "#9cf08a");
      rect(ctx, bx + 2, by - 17, 2, 1, "#9cf08a");
      if (s.reviveFlash > 0 && Math.floor(s.reviveFlash * 18) % 2 === 0) {
        rect(ctx, bx - 8, by - 22, 16, 2, "#fff3a0");
      }
    } else {
      drawSprite(ctx, SPR_SEED_DEAD, PAL_SEED_DEAD, bx - 4, by - 20);
      rect(ctx, bx - 1, by - 12, 2, 9, "#4a3624");
      if (s.eatFlash > 0 && Math.floor(s.eatFlash * 20) % 2 === 0) {
        rect(ctx, bx - 8, by - 16, 16, 2, "#ffb36b");
      }
    }
  };

  const drawChains = (ctx, cfg) => {
    for (const chain of chains) {
      if (chain.dead || chain.segs.length === 0) continue;
      const segs = chain.segs;
      const bob = Math.round(Math.sin(chain.wiggle + animTime * 5) * 1);
      let bodyPal = PAL_BODY;
      let headPal = PAL_HEAD;
      if (chain.tint === "l2") {
        bodyPal = PAL_BODY_L2;
        headPal = PAL_HEAD_L2;
      }
      for (let i = segs.length - 1; i >= 1; i--) {
        const s = segs[i];
        const x = Math.round(s.x) - 4;
        const y = Math.round(s.y) - 3 + (i % 2 === 0 ? bob : -bob);
        let pal = s.flash > 0 ? PAL_BODY_FLASH : s.armored ? PAL_BODY_ARMOR : bodyPal;
        drawSprite(ctx, SPR_BODY, pal, x, y);
        if (s.armored && s.flash <= 0) {
          // Riveted shell cap marks a shielded joint.
          rect(ctx, x + 1, y, 6, 1, "#d3e6f2");
          rect(ctx, x + 3, y + 3, 1, 1, "#ffd166");
          rect(ctx, x + 4, y + 3, 1, 1, "#ffd166");
        }
      }
      const head = segs[0];
      const hx = Math.round(head.x) - 6;
      const hy = Math.round(head.y) - 4 + bob;
      let hPal = headPal;
      if (head.flash > 0) hPal = PAL_HEAD_FLASH;
      else if (head.armored) hPal = PAL_HEAD_ARMOR;
      drawSprite(ctx, SPR_HEAD, hPal, hx, hy, chain.dir < 0);
      if (head.armored && head.flash <= 0) {
        rect(ctx, hx + 2, hy - 1, 8, 2, "#d3e6f2");
        rect(ctx, hx + 5, hy - 2, 2, 1, "#ffd166");
      }
      if (!chain.ground) {
        rect(ctx, hx + (chain.dir < 0 ? 9 : 1), hy - 2, 1, 1, "#ffd76b");
      }
    }
  };

  const drawBugs = (ctx) => {
    for (const bug of bugs) {
      if (bug.dead) continue;
      if (bug.kind === "beetle") {
        const pal = bug.flash > 0 ? PAL_BEETLE_FLASH : bug.tint === "l2" ? PAL_BEETLE_L2 : PAL_BEETLE;
        const x = Math.round(bug.x) - 8;
        const y = Math.round(bug.y) - 6;
        rect(ctx, x + 2, y + 12, 12, 2, "rgba(0,0,0,0.28)");
        drawSprite(ctx, SPR_BEETLE, pal, x, y, bug.dir < 0);
        if (bug.hp < bug.maxHp && bug.flash <= 0) {
          rect(ctx, x + 7, y + 4, 1, 3, "#0d1722");
        }
      } else if (bug.kind === "burrower") {
        if (bug.state === "burrow") {
          const bob = Math.round(Math.sin(animTime * 14 + bug.phase) * 1);
          drawMound(ctx, Math.round(bug.x), Math.round(bug.y) + bob);
          const flicker = Math.floor(animTime * 12) % 2 === 0;
          if (flicker) rect(ctx, Math.round(bug.x) - 1, Math.round(bug.y) - 7, 2, 3, "#ffd166");
        } else {
          const pal = bug.flash > 0 ? PAL_BURROWER_FLASH : PAL_BURROWER;
          const x = Math.round(bug.x) - 7;
          const y = Math.round(bug.y) - 5 + Math.round(Math.sin(bug.phase) * 1);
          drawSprite(ctx, SPR_BURROWER, pal, x, y, bug.dir < 0);
          if (bug.hp < bug.maxHp && bug.flash <= 0) {
            rect(ctx, x + 5, y + 2, 1, 2, "#3a1c24");
          }
        }
      } else if (bug.kind === "aphid") {
        const pal =
          bug.flash > 0 ? PAL_APHID_FLASH : bug.tint === "night" ? PAL_APHID_NIGHT : PAL_APHID;
        const x = Math.round(bug.x) - 4;
        const y = Math.round(bug.y) - 4 + Math.round(Math.sin(bug.phase * 1.4) * 1);
        drawSprite(ctx, SPR_APHID, pal, x, y, bug.vx < 0);
        if (!bug.ground) {
          rect(ctx, x + 1, y - 1, 2, 1, "#ffffff");
          rect(ctx, x + 6, y - 1, 2, 1, "#ffffff");
        }
      }
    }
  };

  const drawBoss = (ctx) => {
    if (!boss || boss.dead) return;
    const flash = boss.hitFlash > 0;
    const pal = flash ? PAL_QUEEN_FLASH : boss.enraged ? PAL_QUEEN_ENRAGED : PAL_QUEEN;
    const bob = Math.round(Math.sin(boss.wiggle * 1.7) * 1);
    for (let i = boss.segs.length - 1; i >= 0; i--) {
      const seg = boss.segs[i];
      drawSprite(ctx, SPR_QUEEN_BODY, pal, Math.round(seg.x) - 6, Math.round(seg.y) - 3 + (i % 2 ? 1 : 0));
    }
    const hx = Math.round(boss.x) - 9;
    const hy = Math.round(boss.y) - 7 + bob;
    rect(ctx, hx + 3, hy + 18, 12, 2, "rgba(0,0,0,0.32)");
    drawSprite(ctx, SPR_QUEEN_HEAD, pal, hx, hy, boss.dir < 0);
    if (boss.enraged && !flash) {
      const sparkle = Math.floor(animTime * 10) % 2 === 0;
      rect(ctx, hx + (boss.dir < 0 ? 3 : 14), hy - 3, 2, 2, sparkle ? "#fff05a" : "#ff7ab0");
      rect(ctx, hx + 8, hy - 2, 2, 1, "#ff7ab0");
    }
  };

  const drawMushrooms = (ctx) => {
    for (const m of mushrooms) {
      if (m.dead) continue;
      const pal = m.hitFlash > 0 ? MUSHROOM_FLASH : MUSHROOM_PALS[m.variant % MUSHROOM_PALS.length];
      rect(ctx, Math.round(m.x) - 10, Math.round(m.y) + 8, 20, 3, "rgba(0,0,0,0.28)");
      drawSprite(ctx, SPR_MUSHROOM, pal, Math.round(m.x) - 10, Math.round(m.y) - 7, false, 1);
      if (m.hp < m.maxHp && m.hitFlash <= 0) {
        rect(ctx, Math.round(m.x) - 2, Math.round(m.y) - 4, 1, 5, "#2a1a1a");
        rect(ctx, Math.round(m.x) - 1, Math.round(m.y), 3, 1, "#2a1a1a");
      }
    }
  };

  const drawBlooms = (ctx) => {
    for (const bl of blooms) {
      if (bl.dead) continue;
      const bx = Math.round(bl.x);
      const by = Math.round(bl.y) + Math.round(Math.sin(bl.age * 3.2 + bl.phase) * 1);
      const pulse = Math.floor(bl.age * 4 + bl.phase) % 2 === 0;
      if (pulse) {
        rect(ctx, bx - 8, by - 6, 16, 12, "rgba(255,225,120,0.16)");
        rect(ctx, bx - 6, by - 8, 12, 16, "rgba(255,225,120,0.16)");
      }
      rect(ctx, bx - 1, by - 10, 2, 2, pulse ? "#fff6c2" : "#ffd166");
      rect(ctx, bx - 3, by + 6, 6, 2, "#2c1a12");
      drawSprite(ctx, SPR_BLOOM, PAL_BLOOM, bx - 4, by - 5);
      rect(ctx, bx - 1, by - 1, 2, 2, "#fff8cc");
    }
  };

  const drawHazards = (ctx) => {
    for (const h of hazards) {
      if (h.dead) continue;
      const hx = Math.round(h.x);
      const hy = Math.round(h.y);
      // Splash warning over the targeted seed tray.
      if (h.y > 130) {
        const blink = Math.floor(animTime * 12) % 2 === 0;
        const tx = Math.round(clamp(h.targetX, 14, W - 14));
        rect(ctx, tx - 4, TRAY_Y - 10, 8, 2, blink ? "#ffd166" : "#8a5ac0");
        rect(ctx, tx - 1, TRAY_Y - 14, 2, 4, blink ? "#ffd166" : "#8a5ac0");
      }
      rect(ctx, hx - 1, hy - 10, 2, 6, "rgba(192,132,252,0.45)");
      rect(ctx, hx - 3, hy - 4, 6, 7, "#7b3fb0");
      rect(ctx, hx - 2, hy - 3, 4, 5, "#c084fc");
      rect(ctx, hx - 1, hy - 2, 2, 2, "#fff6c2");
      rect(ctx, hx - 4, hy - 1, 2, 2, "#ffd166");
    }
  };

  const drawPickups = (ctx) => {
    for (const p of pickups) {
      if (p.dead) continue;
      const def = PICKUP_MAP[p.type];
      if (!def) continue;
      const px = Math.round(p.x);
      const py = Math.round(p.y) + Math.round(Math.sin(p.age * 4 + p.phase) * 1);
      const pulse = Math.floor(p.age * 5) % 2 === 0;
      rect(ctx, px - 7, py - 7, 14, 14, "rgba(255,255,255,0.10)");
      rect(ctx, px - 6, py - 6, 12, 12, pulse ? "#fff6c2" : def.color);
      rect(ctx, px - 5, py - 5, 10, 10, "#0e1c18");
      rect(ctx, px - 4, py - 4, 8, 8, "rgba(255,255,255,0.06)");
      // Icon.
      if (p.type === "triple") {
        rect(ctx, px - 4, py - 1, 2, 2, def.color);
        rect(ctx, px - 1, py - 4, 2, 2, def.color);
        rect(ctx, px + 2, py - 1, 2, 2, def.color);
      } else if (p.type === "rapid") {
        rect(ctx, px, py - 4, 2, 3, def.color);
        rect(ctx, px - 2, py - 1, 3, 3, def.color);
        rect(ctx, px - 1, py + 2, 2, 2, def.color);
      } else if (p.type === "shield") {
        rect(ctx, px - 3, py - 2, 7, 2, def.color);
        rect(ctx, px - 2, py, 5, 2, def.color);
        rect(ctx, px - 1, py + 2, 3, 2, def.color);
      } else if (p.type === "honey") {
        rect(ctx, px - 1, py - 4, 2, 2, def.color);
        rect(ctx, px - 2, py - 2, 4, 4, def.color);
        rect(ctx, px - 1, py + 2, 2, 1, def.color);
      } else if (p.type === "double") {
        rect(ctx, px - 4, py - 3, 2, 7, def.color);
        rect(ctx, px + 2, py - 3, 2, 7, def.color);
        rect(ctx, px - 2, py - 1, 1, 2, def.color);
        rect(ctx, px, py + 1, 1, 2, def.color);
      } else if (p.type === "repair") {
        rect(ctx, px - 1, py - 4, 2, 8, def.color);
        rect(ctx, px - 4, py - 1, 8, 2, def.color);
      }
    }
  };

  const drawShieldAura = (ctx) => {
    if (active.shield <= 0) return;
    const alpha = shieldFlash > 0 ? 0.5 : 0.28 + 0.08 * Math.sin(animTime * 5);
    rect(ctx, 0, TRAY_Y - 2, W, 2, `rgba(110,231,183,${alpha.toFixed(3)})`);
    rect(ctx, 0, TRAY_Y, W, 3, "rgba(110,231,183,0.12)");
    for (const s of seedlings) {
      if (!s.alive) continue;
      for (let k = 0; k < 3; k++) {
        const ang = animTime * 2.4 + k * 2.094 + s.x * 0.03;
        const lx = s.x + Math.cos(ang) * 13;
        const ly = s.y - 14 + Math.sin(ang) * 4;
        rect(ctx, Math.round(lx) - 2, Math.round(ly), 4, 2, "#6ee7b7");
        rect(ctx, Math.round(lx) - 1, Math.round(ly) - 1, 2, 1, "#c8ffe6");
      }
    }
    if (shieldFlash > 0) {
      const bright = Math.floor(shieldFlash * 20) % 2 === 0;
      if (bright) rect(ctx, 0, TRAY_Y - 3, W, 3, "#b8ffe0");
    }
  };

  const drawHoneyAura = (ctx) => {
    if (active.honey <= 0) return;
    rect(ctx, 0, HUD_H, W, TRAY_Y - HUD_H - 4, "rgba(255,180,60,0.05)");
    for (let i = 0; i < 7; i++) {
      const x = (i * 47 + 23 + Math.sin(animTime * 0.7 + i) * 8 + W) % W;
      const y = HUD_H + ((i * 37 + animTime * 18) % (TRAY_Y - HUD_H - 12));
      rect(ctx, Math.round(x), Math.round(y), 2, 3, "rgba(255,190,80,0.55)");
      rect(ctx, Math.round(x), Math.round(y), 1, 1, "#fff0b0");
    }
  };

  const drawPlayer = (ctx) => {
    const px = Math.round(player.x) - 7;
    const py = Math.round(player.y) - 7;
    rect(ctx, px + 2, py + 13, 10, 2, "rgba(0,0,0,0.35)");
    drawSprite(ctx, SPR_PLAYER, PAL_PLAYER, px, py);
    if (fireCooldown > BASE_FIRE_COOLDOWN * (active.rapid > 0 ? 0.45 : 1) - 0.06) {
      rect(ctx, px + 6, py - 5, 2, 4, active.triple > 0 ? "#9cf06b" : "#ffe27a");
      rect(ctx, px + 5, py - 7, 4, 2, "#fff6c2");
    }
    if (active.honey > 0) rect(ctx, px + 3, py + 14, 8, 1, "#ffb347");
  };

  const drawBullets = (ctx) => {
    for (const b of bullets) {
      if (b.dead) continue;
      const bx = Math.round(b.x) - 1;
      const by = Math.round(b.y) - 3;
      rect(ctx, bx - 1, by + 1, 4, 4, "rgba(255,240,120,0.25)");
      rect(ctx, bx, by, 2, 6, active.triple > 0 ? "#d7ff9a" : "#fff3a0");
      rect(ctx, bx, by + 1, 2, 2, active.triple > 0 ? "#8fe05a" : "#ffd84a");
    }
  };

  const drawParticles = (ctx) => {
    for (const p of particles) {
      const size = p.life < 0.15 ? Math.max(1, p.size - 1) : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), size, size, p.color);
    }
  };

  const drawFloaters = (ctx) => {
    for (const f of floaters) {
      const alpha = f.life > 0 ? Math.min(1, f.life / 0.3) : 0;
      if (alpha <= 0) continue;
      text(ctx, f.text, f.x + 1, f.y + 1, {
        color: "rgba(8,18,14,0.7)",
        size: 7,
        align: "center",
      });
      text(ctx, f.text, f.x, f.y, {
        color: f.color,
        size: 7,
        align: "center",
      });
    }
  };

  const drawHUD = (ctx, cfg) => {
    const alive = aliveSeedlings();
    const total = totalSeedlings();
    rect(ctx, 0, 0, W, HUD_H, cfg.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, cfg.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, cfg.hudLine2);

    text(ctx, `SCORE ${Math.floor(score)}`, 5, 4, {
      color: active.double > 0 ? "#7fe3ff" : cfg.hudText,
      size: 8,
      align: "left",
    });
    const seedColor = alive <= 1 ? "#ff9b7a" : cfg.seedPal.l;
    text(ctx, `SEEDLINGS ${alive}/${total}`, W / 2, 4, {
      color: seedColor,
      size: 8,
      align: "center",
    });
    const pipStart = W - 8 - total * 8;
    for (let i = 0; i < total; i++) {
      const ix = pipStart + i * 8;
      const on = i < alive;
      rect(ctx, ix, 6, 5, 5, on ? cfg.seedPal.l : "#2a3a3f");
      rect(ctx, ix + 1, 5, 3, 2, on ? "#d8ffc0" : "#2a3a3f");
      rect(ctx, ix + 2, 11, 1, 2, on ? cfg.seedPal.L : "#2a3a3f");
    }

    // Second row: active power-up timers, or the bed name.
    let drewBuff = false;
    let cx = 5;
    for (const def of PICKUP_DEFS) {
      if (def.type === "repair") continue;
      const t = active[def.type] || 0;
      if (t <= 0) continue;
      const label = `${def.tag} ${Math.ceil(t)}s`;
      text(ctx, label, cx, 14, { color: def.color, size: 7, align: "left" });
      cx += label.length * 4.3 + 6;
      drewBuff = true;
    }
    if (!drewBuff) {
      text(ctx, `BED ${level}/${LEVEL_COUNT}  ${cfg.name}`, 5, 14, {
        color: cfg.hudMuted,
        size: 7,
        align: "left",
      });
    }

    if (boss && !boss.dead) {
      const bw = 120;
      const bx = (W - bw) / 2;
      const by = HUD_H + 4;
      rect(ctx, bx - 2, by - 2, bw + 4, 9, "#08121a");
      rect(ctx, bx - 1, by - 1, bw + 2, 7, "#3a2540");
      const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
      const fw = Math.max(0, Math.round((bw - 2) * ratio));
      rect(ctx, bx, by, bw - 2, 5, "#2a1c2c");
      if (fw > 0) {
        rect(ctx, bx, by, fw, 5, boss.enraged ? "#ff5c8a" : "#ff9ecb");
        rect(ctx, bx, by, fw, 2, "#ffe0ef");
      }
      text(ctx, "GRUB QUEEN", W / 2, HUD_H + 13, {
        color: boss.enraged ? "#ff7ab0" : "#ffd6ea",
        size: 7,
        align: "center",
      });
    }
  };

  const drawBanner = (ctx) => {
    const cfg = currentConfig();
    const isIntro = levelPhase === "intro";
    const panelY = 76;
    const panelH = isIntro ? 68 : 72;
    rect(ctx, 18, panelY + 3, 284, panelH, "rgba(0,0,0,0.35)");
    rect(ctx, 20, panelY, 280, panelH, cfg.bannerBg);
    rect(ctx, 20, panelY, 280, 2, cfg.accent);
    rect(ctx, 20, panelY + panelH - 2, 280, 2, cfg.accent);
    rect(ctx, 20, panelY, 2, panelH, cfg.accent);
    rect(ctx, 298, panelY, 2, panelH, cfg.accent);
    rect(ctx, 24, panelY + 4, 2, 2, "#fff6c2");
    rect(ctx, 294, panelY + 4, 2, 2, "#fff6c2");
    rect(ctx, 24, panelY + panelH - 6, 2, 2, "#fff6c2");
    rect(ctx, 294, panelY + panelH - 6, 2, 2, "#fff6c2");

    if (isIntro) {
      drawPixelText(ctx, `BED ${level}/${LEVEL_COUNT}`, W / 2, panelY + 8, 1, cfg.accent, "center");
      drawPixelText(ctx, cfg.name, W / 2, panelY + 19, 2, "#fff5cf", "center", "#12241c");
      text(ctx, cfg.introStory, W / 2, panelY + 39, {
        color: "#e8e0c0",
        size: 7,
        align: "center",
      });
      if (Math.floor(animTime * 4) % 2 === 0) {
        text(ctx, "GET READY", W / 2, panelY + 51, {
          color: cfg.accent,
          size: 7,
          align: "center",
        });
      }
    } else {
      const info = clearBonusInfo || { base: 0, seedPts: 0, perfect: 0, victory: 0, gained: 0 };
      drawPixelText(ctx, "BED CLEAR!", W / 2, panelY + 7, 2, "#fff3a0", "center", "#12241c");
      text(ctx, cfg.name, W / 2, panelY + 25, {
        color: cfg.accent,
        size: 8,
        align: "center",
      });
      let line = `CLEAR +${info.base}  SEEDS +${info.seedPts}`;
      if (info.perfect) line += `  PERFECT +${info.perfect}`;
      if (info.victory) line += `  VICTORY +${info.victory}`;
      text(ctx, line, W / 2, panelY + 38, { color: "#f4efd0", size: 7, align: "center" });
      if (level < LEVEL_COUNT) {
        const next = LEVELS[level].name;
        text(ctx, `NEXT: BED ${level + 1}/${LEVEL_COUNT} - ${next}`, W / 2, panelY + 51, {
          color: cfg.accent,
          size: 7,
          align: "center",
        });
      } else if (info.victory) {
        text(ctx, "GRUB QUEEN DEFEATED!", W / 2, panelY + 51, {
          color: "#ffd166",
          size: 7,
          align: "center",
        });
      }
    }
  };

  const drawTitle = (ctx) => {
    clear(ctx, "#081218");
    // Dusk sky bands.
    const bands = ["#081218", "#0a1a1c", "#0d2320", "#102b24", "#122e26"];
    for (let i = 0; i < bands.length; i++) rect(ctx, 0, i * 16, W, 16, bands[i]);
    rect(ctx, 0, 80, W, H - 80, "#102c24");

    // Drifting fireflies behind the scene.
    for (const s of titleSparks) {
      const x = clamp((s.x + Math.sin(titleTime * s.speed + s.phase) * 10 + W) % W, 0, W - 3);
      const y = clamp(s.y + Math.sin(titleTime * s.speed * 0.8 + s.phase * 1.7) * 5, 1, 160);
      const twinkle = Math.floor(titleTime * 2.4 + s.phase) % 2 === 0;
      rect(ctx, Math.round(x), Math.round(y), twinkle ? 2 : 1, twinkle ? 2 : 1, s.color);
      if (twinkle) rect(ctx, Math.round(x) - 1, Math.round(y), 1, 1, "rgba(255,255,255,0.4)");
    }

    // Glasshouse scene frame.
    rect(ctx, 17, 66, 286, 96, "rgba(0,0,0,0.3)");
    rect(ctx, 18, 65, 284, 95, "#0b201c");
    for (let row = 0; row < 5; row++) {
      rect(ctx, 20, 67 + row * 16, 280, 16, row % 2 === 0 ? "#0c231e" : "#0e2720");
    }
    // Glass panes.
    for (let x = 52; x < 300; x += 36) {
      rect(ctx, x, 67, 1, 70, "#144034");
    }
    rect(ctx, 20, 108, 280, 1, "#144034");
    // Moon inside scene.
    for (let dy = -9; dy <= 9; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 81 - dy * dy)));
      rect(ctx, 266 - half, 86 + dy, half * 2, 1, "#e8f2c8");
    }
    rect(ctx, 262, 82, 4, 3, "#c4d4a8");
    rect(ctx, 269, 90, 3, 2, "#c4d4a8");
    // Stars in the glass.
    rect(ctx, 88, 76, 1, 1, "#fff2b0");
    rect(ctx, 118, 90, 2, 2, "#b8e6ff");
    rect(ctx, 190, 74, 1, 1, "#fff2b0");
    rect(ctx, 204, 98, 1, 1, "#b8e6ff");

    // Scene ground bed.
    rect(ctx, 20, 132, 280, 26, "#17311f");
    rect(ctx, 20, 132, 280, 2, "#2c5a38");
    rect(ctx, 20, 152, 280, 6, "#241a12");
    for (let i = 0; i < 14; i++) {
      const gx = 24 + i * 20;
      rect(ctx, gx, 130 - (i % 2), 2, 3, "#2f6b3a");
      rect(ctx, gx + 4, 131, 1, 2, "#3f8a4a");
    }
    // Background plants.
    const tp = { g: "#235a3c", G: "#397a52", s: "#1c4830", p: "#5a3f6e", P: "#8a63a6" };
    drawSprite(ctx, SPR_PLANT_A, tp, 100, 124);
    drawSprite(ctx, SPR_PLANT_B, tp, 182, 123);
    drawSprite(ctx, SPR_PLANT_C, tp, 208, 124);
    // Seedlings in the title bed.
    const pal = { l: "#5fd35f", L: "#2f8f45" };
    for (let i = 0; i < 3; i++) {
      const sx = 134 + i * 26;
      const sway = Math.floor(titleTime * 2.6 + i) % 2;
      rect(ctx, sx - 1, 140, 2, 12, pal.L);
      drawSprite(ctx, SPR_SEED_SPROUT, pal, sx - 4 + sway, 132);
      rect(ctx, sx - 1, 130, 3, 3, "#f4ef9a");
      rect(ctx, sx, 131, 1, 1, "#e08a3a");
    }
    // Fern on the left.
    const fernBob = Math.sin(titleTime * 2.2) > 0.3 ? 1 : 0;
    rect(ctx, 50, 143, 26, 3, "rgba(0,0,0,0.3)");
    drawSprite(ctx, SPR_PLAYER, PAL_PLAYER, 48, 116 + fernBob, false, 2);
    rect(ctx, 44, 112, 4, 5, "rgba(255,220,120,0.25)");
    rect(ctx, 45, 113, 2, 3, "#ffe27a");
    // Gloombug crawler descending through the glass on the right.
    const gb = Math.round(Math.sin(titleTime * 1.6) * 2);
    const chainX = [280, 264, 246];
    const chainY = [75, 82, 92];
    for (let i = 2; i >= 0; i--) {
      drawSprite(ctx, SPR_BODY, PAL_BODY, chainX[i], chainY[i] + gb, true, 2);
    }
    drawSprite(ctx, SPR_HEAD, PAL_HEAD, 214, 104 + gb, true, 2);
    rect(ctx, 210, 108 + gb, 2, 2, "#ffd76b");
    // Fireflies inside the scene.
    for (let i = 0; i < 5; i++) {
      const fx = 64 + i * 46 + Math.sin(titleTime * 1.1 + i * 1.7) * 6;
      const fy = 116 + Math.sin(titleTime * 1.5 + i * 2.1) * 8;
      const on = (i + Math.floor(titleTime * 2)) % 3 !== 0;
      if (on) {
        rect(ctx, Math.round(fx), Math.round(fy), 2, 2, "#ffe9a6");
        rect(ctx, Math.round(fx) - 1, Math.round(fy) + 1, 1, 1, "#fff6c2");
      }
    }
    // Scene border.
    rect(ctx, 18, 65, 284, 2, "#3f8a6a");
    rect(ctx, 18, 158, 284, 2, "#3f8a6a");
    rect(ctx, 18, 65, 2, 95, "#3f8a6a");
    rect(ctx, 300, 65, 2, 95, "#3f8a6a");
    rect(ctx, 20, 67, 2, 2, "#9be564");
    rect(ctx, 298, 67, 2, 2, "#9be564");

    // Logo.
    drawPixelText(ctx, "GARDEN SIEGE", W / 2, 9, 3, "#fff0a8", "center", "#4a2c1a");
    // little leaves flanking the logo
    rect(ctx, 42, 22, 5, 2, "#7fdc4a");
    rect(ctx, 38, 20, 4, 2, "#5fbf3f");
    rect(ctx, 273, 22, 5, 2, "#7fdc4a");
    rect(ctx, 278, 20, 4, 2, "#5fbf3f");
    text(ctx, "SPLIT THE PESTS. SAVE THE GLASSHOUSE.", W / 2, 35, {
      color: "#9fe3aa",
      size: 8,
      align: "center",
    });
    text(ctx, "Gardener Fern guards the glasshouse", W / 2, 47, {
      color: "#e9e2c4",
      size: 7,
      align: "center",
    });
    text(ctx, "from the Gloombug brood. Save the seedlings!", W / 2, 56, {
      color: "#e9e2c4",
      size: 7,
      align: "center",
    });

    // Controls row with key caps.
    const keyW = (label) => label.length * 5.2 + 9;
    const moveW = 28;
    const fireW = 26;
    const totalW = keyW("D-PAD") + 5 + moveW + 14 + keyW("A") + 5 + fireW;
    let kx = Math.round((W - totalW) / 2);
    const ky = 165;
    rect(ctx, kx, ky, Math.round(keyW("D-PAD")), 14, "#173b2f");
    rect(ctx, kx, ky, Math.round(keyW("D-PAD")), 1, "#63d6a0");
    rect(ctx, kx, ky + 13, Math.round(keyW("D-PAD")), 1, "#0b1e17");
    text(ctx, "D-PAD", kx + keyW("D-PAD") / 2, ky + 4, { color: "#eafff2", size: 7, align: "center" });
    kx += Math.round(keyW("D-PAD")) + 5;
    text(ctx, "MOVE", kx, ky + 4, { color: "#cfe3c8", size: 7, align: "left" });
    kx += moveW + 14;
    rect(ctx, kx, ky, Math.round(keyW("A")), 14, "#3a2c10");
    rect(ctx, kx, ky, Math.round(keyW("A")), 1, "#ffd166");
    rect(ctx, kx, ky + 13, Math.round(keyW("A")), 1, "#1e1608");
    text(ctx, "A", kx + keyW("A") / 2, ky + 4, { color: "#fff6c2", size: 7, align: "center" });
    kx += Math.round(keyW("A")) + 5;
    text(ctx, "FIRE", kx, ky + 4, { color: "#cfe3c8", size: 7, align: "left" });

    text(ctx, "Shoot golden blooms for power-ups!", W / 2, 182, {
      color: "#c7d68a",
      size: 7,
      align: "center",
    });

    // Prompt plate.
    const blink = Math.floor(titleTime * 2.4) % 2 === 0;
    const plateHalf = 94;
    rect(ctx, W / 2 - plateHalf, 194, plateHalf * 2, 25, "#0b1b16");
    rect(ctx, W / 2 - plateHalf, 194, plateHalf * 2, 2, blink ? "#9be564" : "#4f8f68");
    rect(ctx, W / 2 - plateHalf, 217, plateHalf * 2, 2, blink ? "#9be564" : "#4f8f68");
    rect(ctx, W / 2 - plateHalf, 194, 2, 25, blink ? "#9be564" : "#4f8f68");
    rect(ctx, W / 2 + plateHalf - 2, 194, 2, 25, blink ? "#9be564" : "#4f8f68");
    text(ctx, "PRESS A / START", W / 2, 201, {
      color: blink ? "#fff3a0" : "#ffe08a",
      size: 10,
      align: "center",
    });

    text(ctx, "FERN vs. THE GLOOMBUG BROOD", W / 2, 225, {
      color: "#6fae90",
      size: 7,
      align: "center",
    });
  };

  const drawEndPanel = (ctx) => {
    const won = state === "won";
    rect(ctx, 0, 0, W, H, won ? "rgba(4,12,14,0.45)" : "rgba(12,4,8,0.55)");
    const py = won ? 38 : 66;
    const ph = won ? 166 : 106;
    const accent = won ? "#8fe7ff" : "#ff8a7a";
    rect(ctx, 20, py + 3, 280, ph, "rgba(0,0,0,0.4)");
    rect(ctx, 22, py, 276, ph, won ? "#0a1e24" : "#1a0e14");
    rect(ctx, 22, py, 276, 2, accent);
    rect(ctx, 22, py + ph - 2, 276, 2, accent);
    rect(ctx, 22, py, 2, ph, accent);
    rect(ctx, 296, py, 2, ph, accent);

    if (won) {
      // Sunrise motif.
      for (let dy = 0; dy < 6; dy++) {
        const half = 6 + dy * 3;
        rect(ctx, W / 2 - half, py + 22 + dy, half * 2, 2, dy < 2 ? "#fff0a8" : "#ffb347");
      }
      drawPixelText(ctx, "DAWN BREAKS", W / 2, py + 8, 2, "#fff3a0", "center", "#173a34");
      text(ctx, "The Grub Queen retreats into the soil.", W / 2, py + 42, {
        color: "#e8f4e0",
        size: 8,
        align: "center",
      });
      text(ctx, "Fern's lanterns glow over five safe seedlings,", W / 2, py + 56, {
        color: "#e8f4e0",
        size: 8,
        align: "center",
      });
      text(ctx, "and the glasshouse wakes to a new morning.", W / 2, py + 70, {
        color: "#e8f4e0",
        size: 8,
        align: "center",
      });
      rect(ctx, 54, py + 88, 212, 1, "#2f6a5a");
      drawPixelText(ctx, "GARDEN SAVED", W / 2, py + 96, 1, "#8fe7ff", "center");
      text(ctx, `FINAL SCORE ${Math.floor(score)}`, W / 2, py + 112, {
        color: "#ffe9a6",
        size: 10,
        align: "center",
      });
      if (clearBonusInfo) {
        text(ctx, `CLEAR BONUS +${clearBonusInfo.gained}`, W / 2, py + 128, {
          color: "#9fe3aa",
          size: 7,
          align: "center",
        });
      }
      text(ctx, "Fern will keep watch. The beds are safe.", W / 2, py + 144, {
        color: "#b9d8cf",
        size: 7,
        align: "center",
      });
    } else {
      drawPixelText(ctx, "GARDEN OVERRUN", W / 2, py + 10, 2, "#ffb09a", "center", "#2c1010");
      text(ctx, `The Gloombug brood stripped ${currentConfig().name}.`, W / 2, py + 34, {
        color: "#f4e1d8",
        size: 8,
        align: "center",
      });
      text(ctx, "Fern will replant at dawn and try again.", W / 2, py + 49, {
        color: "#f4e1d8",
        size: 8,
        align: "center",
      });
      rect(ctx, 54, py + 66, 212, 1, "#5a2a2a");
      text(ctx, `SCORE ${Math.floor(score)}   BED ${level}/${LEVEL_COUNT}`, W / 2, py + 77, {
        color: "#ffd6a8",
        size: 9,
        align: "center",
      });
    }
  };

  const render = (ctx) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    const cfg = currentConfig();
    drawBackground(ctx, cfg);

    // Toadstools.
    drawMushrooms(ctx);
    // Seedlings.
    for (const s of seedlings) drawSeedling(ctx, s, cfg);
    // Honey tint under entities.
    drawHoneyAura(ctx);
    // Boss, pests, hazards, blooms, pickups.
    drawBoss(ctx);
    drawChains(ctx, cfg);
    drawBugs(ctx);
    drawHazards(ctx);
    drawBlooms(ctx);
    drawPickups(ctx);
    // Player and shots.
    drawPlayer(ctx);
    drawBullets(ctx);
    // Shield aura over the tray.
    drawShieldAura(ctx);
    // Particles and floating feedback.
    drawParticles(ctx);
    drawFloaters(ctx);

    // Danger flash on the tray edge.
    if (dangerFlash > 0 && Math.floor(dangerFlash * 24) % 2 === 0) {
      rect(ctx, 0, TRAY_Y, W, 2, "#ff8a5b");
    }

    drawHUD(ctx, cfg);

    if (state === "playing" && (levelPhase === "intro" || levelPhase === "clear")) {
      drawBanner(ctx);
    }
    if (state === "won" || state === "over") {
      drawEndPanel(ctx);
    }
  };

  const getState = () => {
    const alive = seedlings.length ? aliveSeedlings() : LEVELS[0].seedX.length;
    const total = totalSeedlings();
    let label;
    if (state === "title") label = "GLOOMBUG BROOD";
    else if (state === "won") label = "GARDEN SAVED";
    else if (state === "over") label = "SEEDLINGS LOST";
    else if (levelPhase === "intro") label = `${currentConfig().short} READY`;
    else if (levelPhase === "clear") label = `${currentConfig().short} CLEAR`;
    else label = `SEEDLINGS ${alive}/${total}`;
    return {
      state,
      score: Math.floor(score),
      level,
      levels: LEVEL_COUNT,
      lives: alive,
      time: Number(elapsed.toFixed(1)),
      label,
      message: message || "",
    };
  };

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
    render,
    getState() {
      return getState();
    },
  };
}
