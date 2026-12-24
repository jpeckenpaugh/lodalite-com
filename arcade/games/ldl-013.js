// LDL-013 Prism Hopper — Hue and the Floating Mosaics
// Hop across floating isometric mosaics. Landing cycles the landed tile AND its
// four orthogonal neighbors through three colors. Restore each mosaic's target
// pattern before the move budget runs out.
//
// Three mosaics:
//   1. DAWN TILES   — 5x5 two-color checkerboard, gentle move budget.
//   2. PRISM REEF   — 6x6 three-color diagonal bands, drifting board, brine
//                     hazard tiles, tide pulse tiles, patrolling shadow blotch.
//   3. STAR MOSAIC  — 6x6 three-color diamond rings, void hazard tiles, blight
//                     pulse tiles, homing shadow blotch, and the Prism Warden.
//
// D-pad hop mapping (isometric; documented here and on the canvas legend):
//   UP    -> up-right    (c,   r-1)
//   RIGHT -> down-right  (c+1, r  )
//   DOWN  -> down-left   (c,   r+1)
//   LEFT  -> up-left     (c-1, r  )
// Only the D-pad is used; taps are buffered while a hop is in the air.
//
// Bonuses: Starlight (+4 moves), Wildcard Hop (next hop paints target),
// Shield (blocks a hazard or blotch), Score x2 (10s), Reveal (hints).
// The scramble is built from a closed walk avoiding hazard tiles; replaying
// that walk twice restores the target because every landing is +1 mod 3.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 22;
const PANEL_Y = 186;
const HOP_TIME = 0.13;
const LEVELS_COUNT = 3;

const TITLE_STORY = [
  "Star-sprite Hue glides across the floating mosaics.",
  "Land to shift a tile and its four neighbors' colors.",
  "Restore three mosaics and banish the Prism Warden.",
];

const ENDING_LINES = [
  "The Prism Warden dissolves into dawn light.",
  "Dawn Tiles, Prism Reef, and Star Mosaic glow as one.",
  "Hue's glider hums home across a sky made whole.",
];

const ENDING_MESSAGE =
  "All three floating mosaics shine again! Hue banished the Prism Warden and restored the sky's prism light.";

const LEVELS = [
  {
    id: "dawn",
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
];

const BOSS_NAME = "PRISM WARDEN";

const PICKUP_STYLES = {
  moves: { label: "STARLIGHT +4 MOVES", color: "#ffe066", light: "#fff8cc" },
  wild: { label: "WILDCARD READY", color: "#ff7ad9", light: "#d6f6ff" },
  shield: { label: "SHIELD UP", color: "#6cc8ff", light: "#d6f6ff" },
  x2: { label: "SCORE x2", color: "#ff9f43", light: "#fff0c8" },
  hint: { label: "REVEAL HINTS", color: "#a5f7ec", light: "#ffffff" },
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

export function createGame({ seed = 1 } = {}) {
  let rng = createRng(seed);
  let seedValue = seed;

  let state = "title";
  let phase = "play";
  let level = 1;
  let score = 0;
  let movesLeft = 0;
  let matched = 0;
  let total = 25;
  let n = 5;
  let cfg = LEVELS[0];

  let target = [];
  let colors = [];
  let hazardSet = new Set();
  let pulseTiles = [];
  let blotches = [];
  let boss = null;
  let pickups = [];

  let player = { c: 2, r: 2 };
  let hop = { active: false, fromC: 2, fromR: 2, toC: 2, toR: 2, t: 0 };
  let queuedDir = null;
  let lastDir = null;
  let landTimer = 0;

  let animTime = 0;
  let runTime = 0;
  let introTimer = 0;
  let clearTimer = 0;
  let clearBonusShown = 0;
  let ending = false;
  let warnedBossMosaic = false;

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

  const applyCycle = (c, r) => {
    for (const cell of affectedCells(c, r)) {
      const i = tileIndex(cell.c, cell.r);
      colors[i] = (colors[i] + 1) % 3;
    }
  };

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
    const gain = Math.round(base * (multTimer > 0 ? 2 : 1));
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
      const excursions = rng.int(cfg.scrambleExcursions[0], cfg.scrambleExcursions[1]);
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
          moves += 1;
        }
        for (let s = steps.length - 1; s >= 0; s--) {
          const st = steps[s];
          applyCycle(st.fromC, st.fromR);
          moves += 1;
        }
      }
      if (moves === 0) {
        applyCycle(startC(), startR());
      }
      attempts += 1;
      if (attempts >= 16 && countMatched() === total) break;
    } while (countMatched() === total && attempts < 16);
    if (countMatched() === total) applyCycle(startC(), startR());
    matched = countMatched();
  };

  const buildLevel = (index) => {
    cfg = LEVELS[Math.max(0, Math.min(LEVELS_COUNT - 1, index))];
    n = cfg.n;
    total = n * n;
    ending = false;
    phase = "play";
    introTimer = 0;
    clearTimer = 0;
    clearBonusShown = 0;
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
    movesLeft = cfg.moveBudget;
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
      interval: cfg.pulseInterval,
      timer: 2.2 + i * 1.5 + rng.next() * 1.2,
    }));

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
        moveEvery: cfg.blotchMoveEvery,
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
        boss = {
          c: cell.c,
          r: cell.r,
          hp: cfg.boss.hp,
          maxHp: cfg.boss.hp,
          alive: true,
          timer: cfg.boss.moveEvery * 0.9,
          moveEvery: cfg.boss.moveEvery,
          hitFlash: 0,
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
  };

  const reset = (newSeed = 1, options = {}) => {
    seedValue = newSeed;
    rng = createRng(seedValue);
    score = 0;
    level = 1;
    animTime = 0;
    runTime = 0;
    message = "";
    buildLevel(0);
    phase = "play";
    introTimer = 0;
    clearTimer = 0;
    if (options && options.skipTitle === true) {
      state = "playing";
    } else {
      state = "title";
      animTime = 0;
    }
  };

  const startRun = () => {
    rng = createRng(seedValue);
    score = 0;
    level = 1;
    animTime = 0;
    runTime = 0;
    message = "";
    buildLevel(0);
    state = "playing";
    phase = "play";
    introTimer = 2.4;
    clearTimer = 0;
    queuedDir = null;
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
      spawnSpark(cell.c, cell.r, colors[tileIndex(cell.c, cell.r)] ?? 0, true);
    }
    movesLeft = Math.max(0, movesLeft - 1);
    notice(
      sourceKind === "boss"
        ? "WARDEN BLAST! TILES SCRAMBLED, -1 MOVE"
        : "BLOTCH LASH! TILES SCRAMBLED, -1 MOVE",
      "#ff9b7a"
    );
    const p = centerOf(player.c, player.r);
    spawnBurst(p.x, p.y, [cfg.palette.blotch, cfg.palette.blotchEye], 9, 50);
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
      case "moves":
        movesLeft += 4;
        notice(style.label, style.light);
        break;
      case "wild":
        wildcard = true;
        notice(style.label, style.light);
        break;
      case "shield":
        shield = 1;
        notice(style.label, style.light);
        break;
      case "x2":
        multTimer = 10;
        notice(style.label, style.light);
        break;
      case "hint":
        hintTimer = 8;
        notice(style.label, style.light);
        break;
      default:
        movesLeft += 4;
        notice(style.label, style.light);
    }
  };

  const strikeBoss = () => {
    if (!boss || !boss.alive) return;
    boss.hp -= 1;
    boss.hitFlash = 0.5;
    const pos = centerOf(boss.c, boss.r);
    const gain = addScore(80);
    spawnFloater(pos.x, pos.y - 18, `+${gain}`, "#ffd166");
    spawnBurst(pos.x, pos.y, [cfg.palette.bannerAccent, "#ffd166", "#ffffff"], 14, 70);
    if (boss.hp <= 0) {
      boss.alive = false;
      addScore(150);
      wildcard = true;
      movesLeft += 3;
      notice("PRISM WARDEN BANISHED! +3 MOVES, WILD READY", "#ffd166");
      spawnBurst(pos.x, pos.y, ["#ffd166", "#ff5da2", "#6fa8ff", "#ffffff"], 26, 90);
    } else {
      notice(`WARDEN STRUCK! ${boss.hp} HP LEFT`, "#ffd166");
      relocateBossFar();
    }
  };

  const resolveBoard = () => {
    matched = countMatched();
    if (matched === total && (!boss || !boss.alive)) {
      beginClear();
      return;
    }
    if (boss && boss.alive && matched === total && !warnedBossMosaic) {
      warnedBossMosaic = true;
      notice("MOSAIC RESTORED! BANISH THE WARDEN TO WIN", "#ffe27a");
    }
    if (movesLeft <= 0) {
      state = "over";
      message = `Out of moves on ${cfg.name}. ${matched}/${total} tiles matched.`;
      hop.active = false;
      queuedDir = null;
    }
  };

  const beginClear = () => {
    phase = "clear";
    ending = level >= LEVELS_COUNT;
    clearTimer = ending ? 2.8 : 1.7;
    queuedDir = null;
    hop.active = false;
    hop.t = 0;
    const mult = multTimer > 0 ? 2 : 1;
    const base = cfg.clearBonus + movesLeft * 20;
    clearBonusShown = base * mult;
    score += clearBonusShown;
    const mid = centerOf((n - 1) / 2, (n - 1) / 2);
    spawnBurst(
      mid.x,
      mid.y,
      [cfg.tiles[0].light, cfg.tiles[1].light, cfg.tiles[2].light, "#ffffff"],
      22,
      85
    );
  };

  const finishBanner = () => {
    if (ending) {
      state = "won";
      phase = "play";
      message = ENDING_MESSAGE;
      return;
    }
    level += 1;
    buildLevel(level - 1);
    phase = "play";
    introTimer = 2.4;
    clearTimer = 0;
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

    let newlyMatched = 0;
    for (const cell of affectedCells(c, r)) {
      const i = tileIndex(cell.c, cell.r);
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
        spawnBurst(landPos.x, landPos.y, [cfg.palette.hazard, "#0a0a1f"], 8, 45);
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
      if (state !== "playing" || phase !== "play") return;
    }
  };

  const tickBlotches = (dt) => {
    for (const b of blotches.slice()) {
      if (state !== "playing" || phase !== "play") return;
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
      }
    }
  };

  const tickBoss = (dt) => {
    if (!boss || !boss.alive) return;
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
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    animTime += dt;

    if (state === "title") return;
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

    if (phase === "clear") {
      clearTimer -= dt;
      if (pressedDir) clearTimer = 0;
      if (clearTimer <= 0) finishBanner();
      return;
    }
    if (phase !== "play") return;

    if (hop.active) {
      hop.t += dt / HOP_TIME;
      if (hop.t >= 1) landHop();
    }
    if (state !== "playing" || phase !== "play") return;

    if (hop.active) {
      if (pressedDir) queuedDir = pressedDir;
    } else {
      const want = pressedDir || queuedDir;
      queuedDir = null;
      if (want) startHop(want);
    }

    tickPulseTiles(dt);
    if (state !== "playing" || phase !== "play") return;
    tickBlotches(dt);
    if (state !== "playing" || phase !== "play") return;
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

    if (cfg.theme === "dawn") {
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

    text(ctx, "D-PAD: DIAGONAL HOPS", 52, 194, {
      color: pal.panelText,
      size: 8,
      align: "left",
    });
    text(ctx, "U:NE  R:SE  D:SW  L:NW", 52, 207, {
      color: pal.panelDim,
      size: 7,
      align: "left",
    });

    const status = [];
    if (wildcard) status.push("WILD READY");
    if (shield > 0) status.push("SHIELD ON");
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

    text(ctx, `${level}/${LEVELS_COUNT} ${cfg.short}`, W - 8, 194, {
      color: pal.bannerAccent,
      size: 7,
      align: "right",
    });
    if (boss && boss.alive) {
      text(ctx, `${BOSS_NAME} ${boss.hp}HP`, W - 8, 206, {
        color: pal.accent,
        size: 7,
        align: "right",
      });
    } else if (boss && !boss.alive) {
      text(ctx, "WARDEN GONE", W - 8, 206, {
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
    const denom = Math.max(cfg.moveBudget, movesLeft, 1);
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
    text(ctx, `MOVES ${movesLeft}`, 6, 7, {
      color: movesLeft <= 6 ? "#ff9b7a" : pal.accent,
      size: 8,
      align: "left",
    });
    text(ctx, `MATCH ${matched}/${total}`, W / 2, 7, {
      color: matched === total ? pal.bannerAccent : pal.panelText,
      size: 8,
      align: "center",
    });
    const tags = [];
    if (wildcard) tags.push("WILD");
    if (shield > 0) tags.push("SHLD");
    if (multTimer > 0) tags.push("x2");
    if (hintTimer > 0) tags.push("HINT");
    text(ctx, tags.length > 0 ? tags.join(" ") : `LV ${level}/${LEVELS_COUNT}`, W - 6, 7, {
      color: tags.length > 0 ? pal.bannerAccent : pal.panelDim,
      size: 8,
      align: "right",
    });
  };

  const drawNotice = (ctx) => {
    if (noticeTimer <= 0 || !noticeText || phase !== "play") return;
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
    if (phase !== "play" || introTimer <= 0) return;
    const pal = cfg.palette;
    const bx = 16;
    const bw = W - 32;
    const by = 27;
    const bh = 42;
    rect(ctx, bx, by, bw, bh, pal.bannerBg);
    rect(ctx, bx, by, bw, 1, pal.bannerEdge);
    rect(ctx, bx, by + bh - 1, bw, 1, pal.bannerEdge);
    rect(ctx, bx, by, 1, bh, pal.bannerEdge);
    rect(ctx, bx + bw - 1, by, 1, bh, pal.bannerEdge);
    text(ctx, cfg.name, W / 2, by + 4, {
      color: pal.bannerAccent,
      size: 11,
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
  };

  const drawBanner = (ctx) => {
    if (phase !== "clear") return;
    const pal = cfg.palette;
    const bx = 30;
    const bw = W - 60;
    const by = 52;
    const bh = 130;
    rect(ctx, 0, 0, W, H, "rgba(4,5,16,0.62)");
    rect(ctx, bx, by, bw, bh, pal.bannerBg);
    rect(ctx, bx, by, bw, 2, pal.bannerEdge);
    rect(ctx, bx, by + bh - 2, bw, 2, pal.bannerEdge);
    rect(ctx, bx, by, 2, bh, pal.bannerEdge);
    rect(ctx, bx + bw - 2, by, 2, bh, pal.bannerEdge);

    if (ending) {
      text(ctx, "THE SKY SHINES WHOLE!", W / 2, by + 8, {
        color: pal.bannerAccent,
        size: 12,
        align: "center",
      });
      for (let i = 0; i < ENDING_LINES.length; i++) {
        text(ctx, ENDING_LINES[i], W / 2, by + 29 + i * 11, {
          color: pal.panelText,
          size: 7,
          align: "center",
        });
      }
      text(ctx, "PRISM WARDEN BANISHED!", W / 2, by + 68, {
        color: pal.accent,
        size: 8,
        align: "center",
      });
      text(ctx, `+ ${clearBonusShown} CLEAR BONUS`, W / 2, by + 83, {
        color: "#ffe066",
        size: 9,
        align: "center",
      });
      text(ctx, "D-PAD: CONTINUE", W / 2, by + 105, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
    } else {
      text(ctx, "MOSAIC RESTORED!", W / 2, by + 8, {
        color: pal.bannerAccent,
        size: 13,
        align: "center",
      });
      text(ctx, cfg.name, W / 2, by + 27, {
        color: pal.panelText,
        size: 8,
        align: "center",
      });
      text(ctx, cfg.clearLines[0] || "", W / 2, by + 43, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
      text(ctx, cfg.clearLines[1] || "", W / 2, by + 54, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
      text(ctx, `+ ${clearBonusShown} CLEAR BONUS`, W / 2, by + 70, {
        color: "#ffe066",
        size: 9,
        align: "center",
      });
      const nextCfg = LEVELS[level];
      text(ctx, `NEXT: ${nextCfg ? nextCfg.name : ""}`, W / 2, by + 88, {
        color: pal.bannerAccent,
        size: 8,
        align: "center",
      });
      text(ctx, "D-PAD: CONTINUE", W / 2, by + 106, {
        color: pal.panelDim,
        size: 7,
        align: "center",
      });
    }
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
      text(ctx, "SKY RESTORED!", W / 2, by + 10, {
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
      text(ctx, `FINAL SCORE ${score}`, W / 2, by + 78, {
        color: "#ffe066",
        size: 10,
        align: "center",
      });
      text(ctx, "Hue's prism light returns to every floating tile.", W / 2, by + 102, {
        color: pal.bannerAccent,
        size: 7,
        align: "center",
      });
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
      text(ctx, `${cfg.name} — ${matched}/${total} RESTORED`, W / 2, by + 32, {
        color: pal.panelText,
        size: 8,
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
      text(ctx, TITLE_STORY[i], W / 2, 96 + i * 11, {
        color: "#e4dcff",
        size: 7,
        align: "center",
      });
    }

    // Hue hopping between a row of floating prism tiles
    const hopT = (Math.sin(time * 1.7) + 1) / 2;
    const tileXs = [96, 136, 176, 216];
    const tileCols = [0, 1, 2, 1];
    for (let i = 0; i < tileXs.length; i++) {
      const tx = tileXs[i];
      const ty = 156 + Math.round(Math.sin(time * 2 + i * 0.8) * 2);
      const def = LEVELS[0].tiles[tileCols[i]];
      fillDiamond(ctx, tx, ty + 4, 15, 8, def.side, def.dark);
      fillDiamond(ctx, tx, ty, 15, 8, def.top);
      rect(ctx, tx - 8, ty - 1, 8, 2, def.light);
      const glint = Math.floor(time * 3 + i) % 2 === 0;
      rect(ctx, tx - 1, ty - 1, 2, 2, glint ? "#fffbe6" : def.light);
    }
    const seg = hopT * (tileXs.length - 1);
    const segIdx = Math.min(tileXs.length - 2, Math.floor(seg));
    const localT = seg - segIdx;
    const hx = tileXs[segIdx] + (tileXs[segIdx + 1] - tileXs[segIdx]) * localT;
    const hyBase = 150;
    const hopArc = -Math.sin(Math.PI * localT) * 14;
    const shadowW = 6;
    rect(ctx, Math.round(hx) - shadowW, 160, shadowW * 2, 2, "rgba(6,8,22,0.5)");
    drawSpriteScaled(
      ctx,
      SPR_HOPPER,
      PAL_HOPPER,
      Math.round(hx) - 10,
      Math.round(hyBase + hopArc) - 22,
      2
    );
    if (localT > 0.35 && localT < 0.65) {
      rect(ctx, Math.round(hx) - 15, Math.round(hyBase + hopArc) - 12, 3, 3, "#a5f7ec");
      rect(ctx, Math.round(hx) + 12, Math.round(hyBase + hopArc) - 12, 3, 3, "#a5f7ec");
    }

    // controls strip
    rect(ctx, 40, 182, W - 80, 14, "rgba(8,6,24,0.8)");
    rect(ctx, 40, 182, W - 80, 1, "#47539a");
    rect(ctx, 40, 195, W - 80, 1, "#47539a");
    text(ctx, "D-PAD: DIAGONAL HOPS    START: PAUSE", W / 2, 185, {
      color: "#d8e0ff",
      size: 7,
      align: "center",
    });

    // PRESS START prompt (A is hidden on the D-pad-only profile)
    const promptBlink = Math.floor(time * 2.4) % 2 === 0;
    const promptShadow = promptBlink ? "#3b1550" : "#14524e";
    text(ctx, "PRESS START", W / 2 + 2, 210 + 2, {
      color: "#05040f",
      size: 15,
      align: "center",
    });
    text(ctx, "PRESS START", W / 2, 210, {
      color: promptShadow,
      size: 15,
      align: "center",
    });
    text(ctx, "PRESS START", W / 2, 209, {
      color: promptBlink ? "#ffe27a" : "#9ff5ea",
      size: 15,
      align: "center",
    });

    text(ctx, "D-PAD ONLY  ·  THREE MOSAICS  ·  ONE PRISM WARDEN", W / 2, 230, {
      color: "#8f86c8",
      size: 6,
      align: "center",
    });
  };

  const render = (ctx) => {
    if (!ctx) return;
    if (state === "title") renderTitle(ctx);
    else renderWorld(ctx);
  };

  const getState = () => ({
    state,
    score,
    level,
    levels: LEVELS_COUNT,
    time: Math.floor(runTime),
    label:
      state === "title"
        ? "PRESS START"
        : state === "won"
          ? "COMPLETE"
          : state === "over"
            ? "SCRAMBLED"
            : `MOVES ${movesLeft}`,
    message: state === "won" || state === "over" ? message : "",
  });

  reset(seed);
  return { reset, update, render, getState, startRun };
}
