// LDL-007 Gravity Foundry
// World 1 (Foundry Station):
//   1-1 Scrap Line     - classic 10x16 alloy bay, clear 4 clusters/rows
//   1-2 Crucible Deck  - 6 clears, slag garbage rows + crusher stamp hazard
//   1-3 Core Mold      - 8 clears + 3 gold ingots, fast gravity, furnace heat
// World 2 (The Underforge):
//   2-1 Deep Vein      - 5 clears, prism alloy (wildcard) + X swap taught safely
//   2-2 Foreman's Duel - 7 clears, pressure seam + rival Foreman Hest quota
//   2-3 Heart Forge    - 8 clears + 2 gold ingots, warden pressure test + reward
// Identity: alloy smith on Foundry Station, smithing down into the Underforge.
// Controls: D-pad move + soft drop (Down), A rotate, B hard drop,
//           X swap current fragment with next (World 2; optional mastery verb).
//
// Bonus cells embedded in falling fragments:
//   $ gold ingot  - counts toward gold goals, bonus score, own alloy color
//   * clear orb   - detonates a 3x3 blast on lock (hard slag resists)
//   m multiplier  - x2 score for 16 seconds
//   r recycle     - clears and collapses the bottom row
//   s shield      - absorbs one feed-chute jam
//   p prism alloy - wildcard alloy cell that joins any color's cluster
//
// All mechanics, art, story and names are original.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text, drawPixelArt } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;
const X = BUTTON_BITS.X;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 10;
const ROWS = 16;
const CELL = 12;
const BX = 100;
const BY = 28;
const LEVELS_TOTAL = 6;
const CHECKPOINT_VERSION = 1;
const SOFT_DROP = 0.055;
const DAS_DELAY = 0.16;
const DAS_REPEAT = 0.055;

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  r = Math.max(0, Math.min(255, Math.round(r * factor)));
  g = Math.max(0, Math.min(255, Math.round(g * factor)));
  b = Math.max(0, Math.min(255, Math.round(b * factor)));
  return `rgb(${r},${g},${b})`;
}

function makePalette(color) {
  return { base: color, light: shade(color, 1.32), dark: shade(color, 0.58) };
}

// "X" normal alloy, "o" soft slag, "$" gold ingot, "*" clear orb,
// "m" score multiplier, "r" recycle token, "s" shield cell.
// All matrices are square so a single clockwise rotation works.
const SHAPES = [
  { name: "beam", color: "#6fe4ff", rows: ["oXXX", "....", "....", "...."] },
  { name: "plate", color: "#f2c14e", rows: ["Xo", "XX"] },
  { name: "tee", color: "#ff8247", rows: [".X.", "oXX", "..."] },
  { name: "zig", color: "#63d98a", rows: [".XX", "oX.", "..."] },
  { name: "zag", color: "#ff5f6d", rows: ["XX.", ".oX", "..."] },
  { name: "hook", color: "#6f9cff", rows: ["X..", "oXX", "..."] },
  { name: "bracket", color: "#e8d36a", rows: ["..X", "oXX", "..."] },
  // Mixed fragment shapes introduced on Crucible Deck and Core Mold.
  { name: "cube", color: "#c9a7ff", rows: ["XX", "XX"] },
  { name: "rod", color: "#9be36f", rows: ["XXXX", "....", "....", "...."] },
  { name: "crank", color: "#ff9bd2", rows: ["X..", "XX.", "..X"] },
  // Core Mold special relic piece (contains a gold ingot in its heart).
  { name: "relic", color: "#ffb347", rows: [".X.", "X$X", ".X."] },
  // Underforge fragments introduced in World 2.
  { name: "spire", color: "#b9f2d0", rows: [".X.", ".X.", "oX."] },
  { name: "coil", color: "#ffa6c9", rows: ["XX.", ".X.", ".XX"] },
];

const GOLD_CI = SHAPES.length;
const PALETTE = SHAPES.map((s) => makePalette(s.color));
PALETTE.push(makePalette("#ffd23f"));

const SLAG_PALETTE = { base: "#5b6570", light: "#8a96a3", dark: "#2f3640" };
const HARD_SLAG_PALETTE = { base: "#7c5a48", light: "#c08a68", dark: "#38231a" };
const GOLD_PALETTE = PALETTE[GOLD_CI];
const SPECIAL_PALETTES = {
  gold: GOLD_PALETTE,
  bomb: makePalette("#4fd2ff"),
  mult: makePalette("#ff6ad5"),
  recycle: makePalette("#6ee27a"),
  shield: makePalette("#9db4ff"),
  prism: makePalette("#e8fbff"),
};

const STAGE_SEED_MIX = 0x9e3779b9;

function stageSeed(runSeed, lvl) {
  let s = Number(runSeed);
  if (!Number.isFinite(s)) s = 1;
  let h = (Math.floor(s) >>> 0) ^ Math.imul(lvl | 0, STAGE_SEED_MIX);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

const LEVELS = [
  {
    name: "SCRAP LINE",
    subtitle: "INTAKE YARD",
    world: 1,
    stage: 1,
    worldName: "FOUNDRY STATION",
    stageName: "SCRAP LINE",
    target: 4,
    goldGoal: 0,
    gravity: 0.72,
    pool: [0, 1, 2, 3, 4, 5, 6],
    inject: { gold: 0.12, bomb: 0, mult: 0.04, recycle: 0, shield: 0 },
    goldPity: 6,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    objectiveText: "TARGET: 4 CLEARS  |  CLASSIC ALLOY BAY",
    desc: "Fuse 4-cell clusters or fill rows. Keep chute clear.",
    palette: {
      bg: "#0d131a",
      fieldBg: "#101923",
      boardBg: "#0b1118",
      grid: "#131d27",
      frame: "#3c4d5e",
      frameDark: "#0a0f15",
      field: "#1a2633",
      panel: "#18222c",
      panelEdge: "#3d5061",
      panelInner: "#2a3845",
      hud: "#151b23",
      hudLine: "#3c4a58",
      accent: "#ffb066",
      accent2: "#9fdfe8",
      gold: "#ffe27a",
      dim: "#7f96aa",
      girder: "#16232f",
      bolt: "#1c2c3a",
      floor: "#1b1512",
      floorGlow: "#b4532a",
      hot: "#ff9a3c",
    },
  },
  {
    name: "CRUCIBLE DECK",
    subtitle: "MOLTEN CASTING",
    world: 1,
    stage: 2,
    worldName: "FOUNDRY STATION",
    stageName: "CRUCIBLE DECK",
    target: 6,
    goldGoal: 0,
    gravity: 0.56,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    inject: { gold: 0.12, bomb: 0.14, mult: 0.08, recycle: 0.08, shield: 0.05 },
    goldPity: 7,
    garbageEveryPieces: 5,
    garbageGaps: 2,
    garbageHardChance: 0.18,
    crusherEvery: 4.5,
    heatRate: 0,
    heatClear: 0,
    objectiveText: "TARGET: 6 CLEARS  |  SLAG ROWS + CRUSHER",
    desc: "Mixed fragments. Watch slag rows and crusher stamps.",
    palette: {
      bg: "#190f0d",
      fieldBg: "#231310",
      boardBg: "#160b08",
      grid: "#2a1712",
      frame: "#7a4a30",
      frameDark: "#1b0d09",
      field: "#33190f",
      panel: "#24130f",
      panelEdge: "#7a452c",
      panelInner: "#3a2118",
      hud: "#1f100c",
      hudLine: "#7a452c",
      accent: "#ff9848",
      accent2: "#ffd36a",
      gold: "#ffe27a",
      dim: "#b48a6a",
      girder: "#301811",
      bolt: "#4a2618",
      floor: "#2a120a",
      floorGlow: "#ff6a2a",
      hot: "#ff5a1f",
    },
  },
  {
    name: "CORE MOLD",
    subtitle: "RELIC CORE",
    world: 1,
    stage: 3,
    worldName: "FOUNDRY STATION",
    stageName: "CORE MOLD",
    target: 8,
    goldGoal: 3,
    gravity: 0.38,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    inject: { gold: 0.12, bomb: 0.16, mult: 0.1, recycle: 0.1, shield: 0.08 },
    goldPity: 5,
    coreEvery: 6,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.22,
    crusherEvery: 0,
    heatStart: 40,
    heatRate: 8.0,
    heatClear: 14,
    objectiveText: "TARGET: 8 CLEARS + 3 GOLD INGOTS  |  VENT HEAT",
    desc: "Fast fall. Forge 3 gold ingots; clears vent heat.",
    palette: {
      bg: "#0c0a1c",
      fieldBg: "#110e28",
      boardBg: "#090716",
      grid: "#1b1740",
      frame: "#4b3e8c",
      frameDark: "#0a0818",
      field: "#17123a",
      panel: "#14102e",
      panelEdge: "#4b3e8c",
      panelInner: "#2a2258",
      hud: "#100c26",
      hudLine: "#4b3e8c",
      accent: "#ffd447",
      accent2: "#7fe8ff",
      gold: "#ffe680",
      dim: "#8d86c0",
      girder: "#181340",
      bolt: "#27205a",
      floor: "#0d0a22",
      floorGlow: "#7b4dff",
      hot: "#a06bff",
    },
  },
  {
    name: "DEEP VEIN",
    subtitle: "PRISM SEAM",
    world: 2,
    stage: 1,
    worldName: "THE UNDERFORGE",
    stageName: "DEEP VEIN",
    target: 5,
    goldGoal: 0,
    gravity: 0.5,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12],
    inject: { gold: 0.1, bomb: 0.11, mult: 0.08, recycle: 0.06, shield: 0.06, prism: 0.14 },
    goldPity: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 0,
    pressurePerLock: 0,
    pressureVent: 0,
    pressureClear: 0,
    pressureBurstRows: 0,
    objectiveText: "TARGET: 5 CLEARS  |  PRISM ALLOY + X SWAP",
    desc: "New prism alloy matches any color. X swaps with NEXT.",
    palette: {
      bg: "#06161a",
      fieldBg: "#082026",
      boardBg: "#051217",
      grid: "#0c2b33",
      frame: "#2f7b83",
      frameDark: "#031013",
      field: "#0a262d",
      panel: "#082028",
      panelEdge: "#2f7b83",
      panelInner: "#12414b",
      hud: "#06171d",
      hudLine: "#2f7b83",
      accent: "#7ff0e0",
      accent2: "#bfe9ff",
      gold: "#ffe98a",
      dim: "#7fa8b0",
      girder: "#0b2f38",
      bolt: "#15505c",
      floor: "#041318",
      floorGlow: "#2fd4c4",
      hot: "#5ff5e0",
      prism: "#e8fbff",
    },
  },
  {
    name: "FOREMAN'S DUEL",
    subtitle: "HEST'S TRIAL",
    world: 2,
    stage: 2,
    worldName: "THE UNDERFORGE",
    stageName: "FOREMAN'S DUEL",
    target: 7,
    goldGoal: 0,
    gravity: 0.44,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12],
    inject: { gold: 0.1, bomb: 0.13, mult: 0.09, recycle: 0.08, shield: 0.06, prism: 0.12 },
    goldPity: 7,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.45,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 2.2,
    pressurePerLock: 2.4,
    pressureVent: 26,
    pressureClear: 3,
    pressureBurstRows: 1,
    rivalEach: "Foreman Hest",
    rivalQuota: 8,
    rivalEveryLocks: 4,
    objectiveText: "TARGET: 7 CLEARS  |  OUT-FORGE FOREMAN HEST",
    desc: "Vent pressure with clears. Beat Hest's quota to the mold.",
    palette: {
      bg: "#1b1206",
      fieldBg: "#261908",
      boardBg: "#170e05",
      grid: "#36240d",
      frame: "#a8752f",
      frameDark: "#120b04",
      field: "#2e1e0a",
      panel: "#231607",
      panelEdge: "#a8752f",
      panelInner: "#4d3314",
      hud: "#1e1305",
      hudLine: "#a8752f",
      accent: "#ffc45c",
      accent2: "#ffe6a8",
      gold: "#ffe27a",
      dim: "#bf9a64",
      girder: "#33210b",
      bolt: "#5c3c16",
      floor: "#1c1105",
      floorGlow: "#ff9a3c",
      hot: "#ffb347",
      prism: "#e8fbff",
    },
  },
  {
    name: "HEART FORGE",
    subtitle: "WARDEN'S TRIAL",
    world: 2,
    stage: 3,
    worldName: "THE UNDERFORGE",
    stageName: "HEART FORGE",
    target: 8,
    goldGoal: 2,
    gravity: 0.38,
    pool: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12],
    inject: { gold: 0.1, bomb: 0.15, mult: 0.1, recycle: 0.09, shield: 0.08, prism: 0.12 },
    goldPity: 5,
    garbageEveryPieces: 0,
    garbageGaps: 2,
    garbageHardChance: 0.62,
    crusherEvery: 0,
    heatRate: 0,
    heatClear: 0,
    allowSwap: true,
    pressureRate: 3.2,
    pressurePerLock: 3.0,
    pressureVent: 28,
    pressureClear: 4,
    pressureBurstRows: 1,
    objectiveText: "TARGET: 8 CLEARS + 2 GOLD  |  HOLD THE HEART",
    desc: "Warden's pressure test: clear fast to vent the Heart Forge.",
    palette: {
      bg: "#1c0810",
      fieldBg: "#280b16",
      boardBg: "#170610",
      grid: "#3a1120",
      frame: "#a83b57",
      frameDark: "#12040a",
      field: "#31101d",
      panel: "#240914",
      panelEdge: "#a83b57",
      panelInner: "#541b2e",
      hud: "#1f0711",
      hudLine: "#a83b57",
      accent: "#ff8fa6",
      accent2: "#ffd0dc",
      gold: "#ffe27a",
      dim: "#c08699",
      girder: "#300d1a",
      bolt: "#5c1c31",
      floor: "#1a060d",
      floorGlow: "#ff4f7d",
      hot: "#ff6a8c",
      prism: "#e8fbff",
    },
  },
];

const ANVIL_ART = [
  "....................",
  "........oooo........",
  ".......oOOOOo.......",
  "......oOOOOOOo......",
  ".....oOOOOOOOOo.....",
  "....oOOOOOOOOOOo....",
  "..oooooooooooooooo..",
  ".oOOOOOOOOOOOOOOOOo.",
  "..oooooooooooooooo..",
  ".......oOOOOo.......",
  ".......oOOOOo.......",
  "......oOOOOOOo......",
  ".....oOOOOOOOOo.....",
  "....oOOOOOOOOOOo....",
  "....................",
  "....................",
];

function parseShape(index) {
  const rows = SHAPES[index].rows;
  const n = rows.length;
  const matrix = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) {
      const ch = rows[r][c];
      row.push(
        ch === "X"
          ? 1
          : ch === "o"
            ? 2
            : ch === "$"
              ? 3
              : ch === "*"
                ? 4
                : ch === "m"
                  ? 5
                  : ch === "r"
                    ? 6
                    : ch === "s"
                      ? 7
                      : ch === "p"
                        ? 8
                        : 0
      );
    }
    matrix.push(row);
  }
  return matrix;
}

function cloneMatrix(m) {
  return m.map((row) => row.slice());
}

function rotateCW(m) {
  const n = m.length;
  const out = [];
  for (let r = 0; r < n; r++) out.push(new Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
  }
  return out;
}

function matrixCell(v, shapeIndex) {
  if (v === 2) return { ci: shapeIndex, slag: true, hard: false, hot: false, special: null };
  if (v === 3) return { ci: GOLD_CI, slag: false, hard: false, hot: false, special: "gold" };
  if (v === 4) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "bomb" };
  if (v === 5) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "mult" };
  if (v === 6) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "recycle" };
  if (v === 7) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "shield" };
  if (v === 8) return { ci: shapeIndex, slag: false, hard: false, hot: false, special: "prism" };
  return { ci: shapeIndex, slag: false, hard: false, hot: false, special: null };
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
  const shieldNum = Number(cp.shield);
  const elapsedNum = Number(cp.elapsed);
  const cfg = LEVELS[lvl - 1];
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    score: Math.floor(scoreNum),
    lives: Math.max(1, Math.min(9, Math.floor(livesNum))),
    shield: Number.isFinite(shieldNum) ? Math.max(0, Math.min(2, Math.floor(shieldNum))) : 0,
    elapsed: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 100) / 100) : 0,
  };
}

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

export function createGame({ seed = 1, checkpoint = null } = {}) {
  let currentSeed = seed;
  let baseSeed = seed;
  let rng;
  let state;
  let level;
  let levelCfg;
  let board;
  let piece;
  let nextPiece;
  let score;
  let lives;
  let shield;
  let clears;
  let goldCollected;
  let chain;
  let multTimer;
  let elapsed;
  let levelElapsed;
  let titleTime;
  let dropTimer;
  let dasDir;
  let dasTimer;
  let particles;
  let floaters;
  let lockFlash;
  let flashMsg;
  let banner;
  let pendingLevel;
  let message;
  let blueprintsMade;
  let goldPity;
  let locksSinceGarbage;
  let crusher;
  let crusherTimer;
  let heat;
  let pressure;
  let rival;
  let rivalLocks;
  let swapUsed;
  let titleCheckpoint;
  let titleChoice;
  let stageCheckpoint;

  const emptyRow = () => new Array(COLS).fill(null);

  const makeBoard = () => {
    const b = [];
    for (let r = 0; r < ROWS; r++) b.push(emptyRow());
    return b;
  };

  const multNow = () => (multTimer > 0 ? 2 : 1);

  const currentCfg = () => LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, level - 1))];

  const addFloater = (px, py, msg, color) => {
    floaters.push({ x: px, y: py, text: msg, color, life: 0.8, maxLife: 0.8 });
  };

  const addCellFloater = (gx, gy, msg, color) => {
    addFloater(BX + gx * CELL + CELL / 2, BY + gy * CELL, msg, color);
  };

  const addScore = (amount) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    score += Math.round(amount);
  };

  const pushBurst = (px, py, color, count, salt = 0) => {
    for (let i = 0; i < count; i++) {
      const n1 = (salt * 31 + i * 17 + 5) % 41;
      const n2 = (salt * 13 + i * 29 + 11) % 37;
      const n3 = (salt * 7 + i * 23 + 3) % 43;
      const t1 = (n1 + 0.5) / 41;
      const t2 = (n2 + 0.5) / 37;
      const t3 = (n3 + 0.5) / 43;
      particles.push({
        x: px,
        y: py,
        vx: (t1 - 0.5) * 95,
        vy: -18 - t2 * 68,
        life: 0.28 + t3 * 0.24,
        maxLife: 0.52,
        color,
        size: 2 + (i % 2),
      });
    }
  };

  const spawnClearParticles = (removedKeys, wasCluster) => {
    let count = 0;
    for (const key of removedKeys) {
      if (count >= 30) break;
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      const t1 = ((r * 31 + c * 17 + count * 13) % 97) / 97;
      const t2 = ((r * 13 + c * 29 + count * 7) % 89) / 89;
      const t3 = ((r * 7 + c * 11 + count * 23) % 83) / 83;
      particles.push({
        x: BX + c * CELL + 6,
        y: BY + r * CELL + 6,
        vx: (t1 - 0.5) * 80,
        vy: -20 - t2 * 58,
        life: 0.32 + t3 * 0.2,
        maxLife: 0.52,
        color: wasCluster ? "#9ff7ff" : "#ffd27a",
        size: count % 3 === 0 ? 3 : 2,
      });
      count++;
    }
  };

  const updateEffects = (dt) => {
    if (lockFlash > 0) lockFlash = Math.max(0, lockFlash - dt);
    if (multTimer > 0) multTimer = Math.max(0, multTimer - dt);
    if (flashMsg) {
      flashMsg.timer -= dt;
      if (flashMsg.timer <= 0) flashMsg = null;
    }
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 18 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
  };

  const flash = (msg, color = "#ffe27a", time = 1.3) => {
    flashMsg = { text: msg, color, timer: time, maxTimer: time };
  };

  const collides = (matrix, px, py) => {
    const n = matrix.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!matrix[r][c]) continue;
        const gx = px + c;
        const gy = py + r;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
        if (gy >= 0 && board[gy][gx]) return true;
      }
    }
    return false;
  };

  const pieceOccupies = (gx, gy) => {
    if (!piece) return false;
    const n = piece.matrix.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!piece.matrix[r][c]) continue;
        if (piece.x + c === gx && piece.y + r === gy) return true;
      }
    }
    return false;
  };

  const setSpecialCell = (matrix, code) => {
    const cells = [];
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix.length; c++) {
        if (matrix[r][c] === 1) cells.push([r, c]);
      }
    }
    if (cells.length === 0) return false;
    const pick = cells[rng.int(0, cells.length - 1)];
    matrix[pick[0]][pick[1]] = code;
    return true;
  };

  const makeBlueprint = () => {
    const cfg = levelCfg;
    const made = blueprintsMade;
    blueprintsMade++;
    let shapeIndex;
    let forcedSpecial = 0;
    const coreNow = Boolean(cfg.coreEvery) && made > 0 && made % cfg.coreEvery === cfg.coreEvery - 1;
    if (coreNow) {
      shapeIndex = 10;
    } else {
      shapeIndex = rng.pick(cfg.pool);
    }
    const matrix = parseShape(shapeIndex);
    if (shapeIndex === 10) {
      goldPity = 0;
      return { shapeIndex, matrix };
    }

    // Gold pity guarantees ingots keep appearing even on unlucky seeds.
    if (goldPity >= cfg.goldPity) {
      forcedSpecial = 3;
    } else {
      let roll = rng.next();
      const inj = cfg.inject;
      if (roll < inj.gold) forcedSpecial = 3;
      else if ((roll -= inj.gold) < inj.bomb) forcedSpecial = 4;
      else if ((roll -= inj.bomb) < inj.mult) forcedSpecial = 5;
      else if ((roll -= inj.mult) < inj.recycle) forcedSpecial = 6;
      else if ((roll -= inj.recycle) < inj.shield) forcedSpecial = 7;
      else if ((roll -= inj.shield) < (inj.prism || 0)) forcedSpecial = 8;
    }

    if (forcedSpecial && setSpecialCell(matrix, forcedSpecial)) {
      if (forcedSpecial === 3) goldPity = 0;
      else goldPity++;
    } else {
      goldPity++;
    }
    return { shapeIndex, matrix };
  };

  const clearTopRows = (count) => {
    const removed = new Set();
    const limit = Math.min(ROWS, count);
    for (let r = 0; r < limit; r++) {
      for (let c = 0; c < COLS; c++) {
        if (board[r][c]) {
          board[r][c] = null;
          removed.add(r * COLS + c);
        }
      }
    }
    if (removed.size > 0) spawnClearParticles(removed, false);
  };

  const handleChuteJam = () => {
    if (state !== "playing") return;
    if (shield > 0) {
      shield -= 1;
      clearTopRows(3);
      addScore(50);
      flash("SHIELD RECYCLED THE JAM!", "#b7c8ff");
      spawnPiece();
      return;
    }
    lives -= 1;
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = `Feed chute jammed on ${levelCfg.name}. Foundry Station goes cold... for now.`;
      pushBurst(BX + 60, BY + 20, "#ff8a7a", 18, 9);
      return;
    }
    clearTopRows(4);
    flash(`CHUTE JAM! ${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT`, "#ff8a7a", 1.8);
    spawnPiece();
  };

  const blueprintSpawn = (bp) => {
    const matrix = cloneMatrix(bp.matrix);
    const n = matrix.length;
    let minC = n;
    let maxC = -1;
    let minR = n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
          if (r < minR) minR = r;
        }
      }
    }
    const width = maxC - minC + 1;
    const startX = Math.floor((COLS - width) / 2) - minC;
    const startY = -minR;
    if (collides(matrix, startX, startY)) return null;
    return { shapeIndex: bp.shapeIndex, matrix, x: startX, y: startY };
  };

  function spawnPiece() {
    if (state !== "playing") return;
    if (!nextPiece) nextPiece = makeBlueprint();
    const bp = nextPiece;
    const placed = blueprintSpawn(bp);
    if (!placed) {
      piece = null;
      handleChuteJam();
      return;
    }
    piece = placed;
    nextPiece = makeBlueprint();
    dropTimer = 0;
    swapUsed = false;
  }

  const trySwap = () => {
    if (!levelCfg.allowSwap || !piece || !nextPiece || swapUsed) return false;
    const placed = blueprintSpawn(nextPiece);
    if (!placed) {
      flash("NO ROOM TO SWAP", "#ff8a7a", 1.0);
      return false;
    }
    const held = { shapeIndex: piece.shapeIndex, matrix: cloneMatrix(piece.matrix) };
    const oldShape = nextPiece.shapeIndex;
    nextPiece = held;
    piece = placed;
    swapUsed = true;
    dropTimer = 0;
    addFloater(BX + 60, BY + 12, "SWAPPED", "#bfe9ff");
    pushBurst(BX + 60, BY + 8, PALETTE[oldShape] ? PALETTE[oldShape].base : "#bfe9ff", 8, (level | 0) + 51);
    return true;
  };

  const canMove = (dx, dy, matrix = null) => {
    if (!piece) return false;
    const m = matrix || piece.matrix;
    return !collides(m, piece.x + dx, piece.y + dy);
  };

  const tryMove = (dx) => {
    if (!piece) return false;
    if (canMove(dx, 0)) {
      piece.x += dx;
      return true;
    }
    return false;
  };

  const tryRotate = () => {
    if (!piece) return;
    const rotated = rotateCW(piece.matrix);
    const kicks = [0, -1, 1, -2, 2];
    for (const dx of kicks) {
      if (!collides(rotated, piece.x + dx, piece.y)) {
        piece.matrix = rotated;
        piece.x += dx;
        return;
      }
    }
  };

  const makeGarbageRow = (gaps, hardChance, hot) => {
    const row = emptyRow();
    const gapCols = new Set();
    let guard = 0;
    while (gapCols.size < gaps && guard < 50) {
      gapCols.add(rng.int(0, COLS - 1));
      guard++;
    }
    for (let c = 0; c < COLS; c++) {
      if (gapCols.has(c)) continue;
      const hard = hardChance > 0 && rng.chance(hardChance);
      row[c] = { ci: 0, slag: true, hard, hot: !!hot, special: null };
    }
    return row;
  };

  const pushGarbageRow = (gaps, hardChance, hot) => {
    for (let r = 0; r < ROWS - 1; r++) board[r] = board[r + 1];
    board[ROWS - 1] = makeGarbageRow(gaps, hardChance, hot);
    if (piece) piece.y -= 1;
  };

  const crusherTargetRow = (col) => {
    for (let r = 0; r < ROWS; r++) {
      if (board[r][col]) return r - 1;
    }
    return ROWS - 1;
  };

  const updateCrusher = (dt) => {
    if (!levelCfg.crusherEvery) return;
    if (!crusher) {
      crusherTimer -= dt;
      if (crusherTimer <= 0) {
        crusher = { col: rng.int(0, COLS - 1), y: 0 };
        flash("CRUSHER ARMING!", "#ff8a6a", 1.1);
      }
      return;
    }
    crusher.y += dt * 13;
    const target = crusherTargetRow(crusher.col);
    if (target < 0) {
      if (crusher.y >= 1) {
        flash("CRUSHER BLOCKED!", levelCfg.palette.gold, 1.1);
        crusher = null;
        crusherTimer = levelCfg.crusherEvery;
      }
      return;
    }
    if (crusher.y >= target) {
      if (pieceOccupies(crusher.col, target)) {
        crusher.y = Math.max(0, target - 0.05);
        return;
      }
      if (!board[target][crusher.col] || !board[target][crusher.col].hard) {
        board[target][crusher.col] = {
          ci: 0,
          slag: true,
          hard: true,
          hot: false,
          special: null,
        };
        spawnClearParticles(new Set([target * COLS + crusher.col]), false);
        addCellFloater(crusher.col, target, "STAMP", "#ff9a7a");
        flash("CRUSHER STAMP!", "#ff8a6a", 1.2);
      }
      crusher = null;
      crusherTimer = levelCfg.crusherEvery;
    }
  };

  const triggerHeatSurge = () => {
    heat = 30;
    pushGarbageRow(levelCfg.garbageGaps, levelCfg.garbageHardChance, true);
    flash("FURNACE SURGE! VENT WITH CLEARS!", "#ffb04a", 1.8);
    pushBurst(BX + 60, BY + ROWS * CELL - 8, "#ff9a3c", 22, 21);
    for (let c = 0; c < COLS; c++) {
      if (board[ROWS - 1][c]) {
        pushBurst(BX + c * CELL + 6, BY + (ROWS - 1) * CELL + 6, "#ffd06a", 2, c + 31);
      }
    }
  };

  const triggerPressureBurst = () => {
    const cfg = levelCfg;
    const rows = Math.max(1, cfg.pressureBurstRows || 1);
    for (let i = 0; i < rows; i++) {
      pushGarbageRow(cfg.garbageGaps || 2, cfg.garbageHardChance || 0.4, false);
    }
    pressure = 44;
    flash("SEAM BURST! VENT WITH CLEARS!", "#ff7a96", 1.8);
    pushBurst(BX + 60, BY + ROWS * CELL - 8, "#ff7a96", 20, 27);
  };

  const maybeHazardAfterLock = () => {
    const cfg = levelCfg;
    if (cfg.garbageEveryPieces > 0) {
      locksSinceGarbage++;
      if (locksSinceGarbage >= cfg.garbageEveryPieces) {
        locksSinceGarbage = 0;
        pushGarbageRow(cfg.garbageGaps, cfg.garbageHardChance, false);
        flash("SLAG SURGE!", "#ff9a6a", 1.3);
        pushBurst(BX + 60, BY + ROWS * CELL - 6, "#b9876a", 14, 17);
      }
    }
    if (cfg.pressurePerLock > 0 && state === "playing" && !banner) {
      pressure += cfg.pressurePerLock;
      if (pressure >= 100) triggerPressureBurst();
    }
    if (cfg.rivalQuota > 0 && state === "playing" && !banner) {
      rivalLocks++;
      const every = cfg.rivalEveryLocks || 4;
      if (rivalLocks >= every) {
        rivalLocks = 0;
        rival++;
        const rivalName = cfg.rivalEach || "RIVAL";
        if (rival >= cfg.rivalQuota) {
          rival = 0;
          pushGarbageRow(cfg.garbageGaps || 2, Math.max(0.35, cfg.garbageHardChance || 0), false);
          flash(`${rivalName.toUpperCase()} STAMPS THE MOLD!`, "#ffc45c", 1.5);
          pushBurst(BX + 60, BY + ROWS * CELL - 6, "#ffc45c", 12, 19);
        } else {
          flash(`${rivalName.toUpperCase()} FORGES ${rival}/${cfg.rivalQuota}`, "#ffc45c", 0.85);
        }
      }
    }
  };

  const checkLevelComplete = () => {
    if (state !== "playing" || banner) return;
    const target = levelCfg.target;
    const goldGoal = levelCfg.goldGoal || 0;
    if (clears < target || goldCollected < goldGoal) return;
    let clearBonus = 500 * level + lives * 100;
    if (level === 6) {
      // Heart Forge reward: Warden's Temper (extra life, shield, big bonus).
      clearBonus += 2000;
      shield = Math.min(2, shield + 1);
      lives = Math.min(5, lives + 1);
    }
    addScore(clearBonus);
    if (level >= LEVELS_TOTAL) {
      state = "won";
      message =
        "Underforge Warden yields! Heart Forge tempered and Smith Vera claims the Warden's Temper. A signal rises from the Sky Crucible... Chapter complete!";
      stageCheckpoint = null;
      pushBurst(BX + 60, BY + 96, "#ffe27a", 30, 41);
      return;
    }
    pendingLevel = level + 1;
    const nextCfg = LEVELS[level];
    if (level === 3) {
      banner = {
        kind: "clear",
        title: "WORLD 1 CLEAR",
        subtitle: "CORE FORGED!",
        lines: [
          `+${clearBonus} BONUS  |  FOUNDRY STATION LIVES`,
          "The Underforge wakes below. Descend to 2-1 DEEP VEIN.",
        ],
        timer: 3.0,
        duration: 3.0,
        skippable: true,
        age: 0,
      };
    } else {
      banner = {
        kind: "clear",
        title: "STAGE CLEAR",
        subtitle: `${levelCfg.world}-${levelCfg.stage} ${levelCfg.name}`,
        lines: [
          `+${clearBonus} BONUS`,
          `NEXT: ${nextCfg.world}-${nextCfg.stage} ${nextCfg.name} - ${nextCfg.subtitle}`,
        ],
        timer: 2.2,
        duration: 2.2,
        skippable: true,
        age: 0,
      };
    }
    pushBurst(BX + 60, BY + 96, "#ffe27a", 24, 23);
  };

  const resolveClears = (extra) => {
    const bonusClears = extra && extra.bonusClears ? extra.bonusClears : 0;
    const quotaBonus = extra && extra.quotaClears ? extra.quotaClears : 0;
    const extraRemoved = extra && extra.removedKeys ? extra.removedKeys : new Set();

    const fullFlags = new Array(ROWS).fill(false);
    let fullRows = 0;
    for (let r = 0; r < ROWS; r++) {
      let full = true;
      for (let c = 0; c < COLS; c++) {
        if (!board[r][c]) {
          full = false;
          break;
        }
      }
      if (full) {
        fullFlags[r] = true;
        fullRows++;
      }
    }

    const clusterCells = new Set();
    let clusters = 0;
    let clusterBonus = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    // Prism cells are wildcards: they join a cluster of any single alloy color.
    const colorsPresent = new Set();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (!cell || cell.slag || cell.hard) continue;
        if (cell.special === "prism") continue;
        colorsPresent.add(cell.ci);
      }
    }
    for (const color of colorsPresent) {
      const visited = new Set();
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const seedCell = board[r][c];
          if (!seedCell || seedCell.slag || seedCell.hard) continue;
          if (seedCell.special === "prism" || seedCell.ci !== color) continue;
          const startKey = r * COLS + c;
          if (visited.has(startKey)) continue;
          const stack = [[r, c]];
          const comp = [];
          visited.add(startKey);
          while (stack.length) {
            const cur = stack.pop();
            const cr = cur[0];
            const cc = cur[1];
            comp.push([cr, cc]);
            for (const d of dirs) {
              const nr = cr + d[0];
              const nc = cc + d[1];
              if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
              const nk = nr * COLS + nc;
              if (visited.has(nk)) continue;
              const other = board[nr][nc];
              if (!other || other.slag || other.hard) continue;
              const isPrism = other.special === "prism";
              if (!isPrism && other.ci !== color) continue;
              visited.add(nk);
              stack.push([nr, nc]);
            }
          }
          if (comp.length >= 4) {
            clusters++;
            clusterBonus += comp.length * 15;
            for (const pos of comp) clusterCells.add(pos[0] * COLS + pos[1]);
          }
        }
      }
    }

    if (fullRows === 0 && clusters === 0 && bonusClears === 0) {
      chain = 0;
      return false;
    }

    const removed = new Set(extraRemoved);
    for (let r = 0; r < ROWS; r++) {
      if (fullFlags[r]) {
        for (let c = 0; c < COLS; c++) removed.add(r * COLS + c);
      }
    }
    for (const key of clusterCells) removed.add(key);

    for (const key of clusterCells) {
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      if (!fullFlags[r]) board[r][c] = null;
    }
    if (fullRows > 0) {
      const kept = [];
      for (let r = 0; r < ROWS; r++) if (!fullFlags[r]) kept.push(board[r]);
      const nextBoard = [];
      for (let r = 0; r < fullRows; r++) nextBoard.push(emptyRow());
      for (const row of kept) nextBoard.push(row);
      board = nextBoard;
    }

    const total = fullRows + clusters + bonusClears;
    const quotaGain = fullRows + clusters + quotaBonus;
    clears += quotaGain;
    chain += 1;
    const mult = multNow();
    let raw = 0;
    if (fullRows > 0) raw += fullRows * 200 + Math.max(0, fullRows - 1) * 150;
    if (clusters > 0) raw += clusters * 120 + clusterBonus;
    if (chain > 1) raw += (chain - 1) * 75;
    const gained = Math.round(raw * mult);
    addScore(gained);
    lockFlash = 0.22;
    spawnClearParticles(removed, clusters > 0);
    if (fullRows > 0 || clusters > 0) {
      addFloater(BX + 60, BY + 24, `+${gained}`, "#fff0a8");
    }
    if (chain > 1) {
      addFloater(BX + 60, BY + 42, `CHAIN x${chain}`, "#ffd06a");
    }
    if (levelCfg.heatRate > 0) {
      heat = Math.max(0, heat - (levelCfg.heatClear + total * 4));
    }
    if (levelCfg.pressureRate > 0 || levelCfg.pressurePerLock > 0) {
      pressure = Math.max(0, pressure - (levelCfg.pressureVent || 0) - total * (levelCfg.pressureClear || 0));
    }
    if (levelCfg.rivalQuota > 0 && rival > 0 && (fullRows > 0 || clusters > 0)) {
      rival = Math.max(0, rival - 1);
    }
    return true;
  };

  const lockPiece = () => {
    if (!piece || state !== "playing") return;
    const shapeIndex = piece.shapeIndex;
    const matrix = piece.matrix;
    const n = matrix.length;
    const px = piece.x;
    const py = piece.y;
    const bombs = [];
    let recyclePickup = false;
    let quotaClears = 0;
    let baseBonus = 0;
    let gotGold = 0;
    const extraRemoved = new Set();

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = matrix[r][c];
        if (!v) continue;
        const gy = py + r;
        const gx = px + c;
        if (gy < 0 || gy >= ROWS || gx < 0 || gx >= COLS) continue;
        if (v === 3) {
          board[gy][gx] = { ci: GOLD_CI, slag: false, hard: false, hot: false, special: "gold" };
          goldCollected++;
          gotGold++;
          baseBonus += 150 + level * 25;
          addCellFloater(gx, gy, "+INGOT", "#ffe27a");
        } else if (v === 4) {
          bombs.push([gy, gx]);
        } else if (v === 5) {
          multTimer = Math.max(multTimer, 16);
          baseBonus += 100;
          addCellFloater(gx, gy, "x2 MULT", "#ff8ae0");
          pushBurst(BX + gx * CELL + 6, BY + gy * CELL + 6, "#ff8ae0", 8, gx + gy + 5);
        } else if (v === 6) {
          recyclePickup = true;
          baseBonus += 80;
          addCellFloater(gx, gy, "RECYCLE", "#8dff9f");
        } else if (v === 7) {
          shield = Math.min(2, shield + 1);
          baseBonus += 100;
          addCellFloater(gx, gy, "SHIELD+1", "#b7c8ff");
        } else if (v === 8) {
          board[gy][gx] = { ci: shapeIndex, slag: false, hard: false, hot: false, special: "prism" };
          baseBonus += 30;
        } else {
          board[gy][gx] = {
            ci: shapeIndex,
            slag: v === 2,
            hard: false,
            hot: false,
            special: null,
          };
        }
      }
    }

    if (gotGold > 0) {
      addFloater(BX + 60, BY + 12, "INGOT SECURED", "#ffe27a");
    }

    // Clear orbs detonate after the fragment settles.
    let bonusClears = 0;
    for (const bomb of bombs) {
      const br = bomb[0];
      const bc = bomb[1];
      bonusClears += 1;
      let hitCount = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const rr = br + dr;
          const cc = bc + dc;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS) continue;
          const cell = board[rr][cc];
          if (cell && !cell.hard) {
            board[rr][cc] = null;
            extraRemoved.add(rr * COLS + cc);
            hitCount++;
          }
        }
      }
      baseBonus += 180 + hitCount * 12;
      addCellFloater(bc, br, "ORB BLAST", "#8fe9ff");
      pushBurst(BX + bc * CELL + 6, BY + br * CELL + 6, "#8fe9ff", 12, bc * 3 + br + 7);
    }

    if (recyclePickup) {
      let count = 0;
      const rr = ROWS - 1;
      for (let c = 0; c < COLS; c++) {
        if (board[rr][c]) {
          extraRemoved.add(rr * COLS + c);
          board[rr][c] = null;
          count++;
        }
      }
      if (count > 0) {
        for (let r = ROWS - 1; r > 0; r--) board[r] = board[r - 1];
        board[0] = emptyRow();
        bonusClears += 1;
        quotaClears += 1;
        baseBonus += 120 + count * 10;
        addFloater(BX + 60, BY + ROWS * CELL - 16, "BOTTOM ROW RECYCLED", "#8dff9f");
        pushBurst(BX + 60, BY + ROWS * CELL - 6, "#8dff9f", 14, 33);
      }
    }

    if (baseBonus > 0) addScore(baseBonus * multNow());

    piece = null;
    resolveClears({ bonusClears, quotaClears, removedKeys: extraRemoved });
    checkLevelComplete();
    if (banner || state !== "playing") return;
    maybeHazardAfterLock();
    if (banner || state !== "playing") return;
    spawnPiece();
  };

  const hardDrop = () => {
    if (!piece) return;
    let dist = 0;
    while (canMove(0, 1)) {
      piece.y++;
      dist++;
    }
    addScore(dist * 2);
    lockPiece();
  };

  const stepGravity = (soft) => {
    if (!piece) return;
    if (canMove(0, 1)) {
      piece.y++;
      if (soft) addScore(1);
    } else {
      lockPiece();
    }
  };

  const captureCheckpoint = () => ({
    v: CHECKPOINT_VERSION,
    seed: currentSeed,
    level,
    world: levelCfg.world,
    stage: levelCfg.stage,
    score,
    lives,
    shield,
    elapsed: Math.round(elapsed * 100) / 100,
  });

  function enterLevel(n, showIntro) {
    level = Math.max(1, Math.min(LEVELS_TOTAL, n));
    levelCfg = LEVELS[level - 1];
    rng = createRng(stageSeed(currentSeed, level));
    board = makeBoard();
    piece = null;
    nextPiece = null;
    clears = 0;
    goldCollected = 0;
    chain = 0;
    heat = levelCfg.heatStart || 0;
    pressure = 0;
    rival = 0;
    rivalLocks = 0;
    swapUsed = false;
    levelElapsed = 0;
    dropTimer = 0;
    dasDir = 0;
    dasTimer = 0;
    lockFlash = 0;
    blueprintsMade = 0;
    goldPity = 0;
    locksSinceGarbage = 0;
    crusher = null;
    crusherTimer = levelCfg.crusherEvery || 0;
    particles = [];
    floaters = [];
    flashMsg = null;
    multTimer = 0;
    banner = null;
    pendingLevel = 0;
    message = "";
    nextPiece = makeBlueprint();
    spawnPiece();
    if (showIntro && state === "playing") {
      const targetLine =
        levelCfg.goldGoal > 0
          ? `TARGET: ${levelCfg.target} CLEARS + ${levelCfg.goldGoal} GOLD INGOTS`
          : levelCfg.objectiveText;
      banner = {
        kind: "intro",
        title: `${levelCfg.world}-${levelCfg.stage} ${levelCfg.name}`,
        subtitle: levelCfg.subtitle,
        lines: [levelCfg.desc, targetLine],
        timer: 2.0,
        duration: 2.0,
        skippable: true,
        age: 0,
      };
    }
    stageCheckpoint = captureCheckpoint();
  }

  const restoreCheckpoint = (cp, showIntro) => {
    currentSeed = cp.seed;
    score = cp.score;
    lives = cp.lives;
    shield = cp.shield;
    chain = 0;
    multTimer = 0;
    elapsed = cp.elapsed;
    particles = [];
    floaters = [];
    banner = null;
    pendingLevel = 0;
    message = "";
    flashMsg = null;
    state = "playing";
    enterLevel(cp.level, showIntro);
  };

  const beginRun = (showIntro, runSeed = baseSeed) => {
    currentSeed = runSeed;
    rng = createRng(currentSeed);
    score = 0;
    lives = 3;
    shield = 0;
    chain = 0;
    multTimer = 0;
    elapsed = 0;
    particles = [];
    floaters = [];
    banner = null;
    pendingLevel = 0;
    message = "";
    flashMsg = null;
    state = "playing";
    enterLevel(1, showIntro);
  };

  const startRun = () => {
    if (titleCheckpoint && titleChoice === "continue") {
      restoreCheckpoint(titleCheckpoint, true);
    } else {
      beginRun(true, baseSeed);
    }
    titleCheckpoint = null;
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    } else if (opts.skipTitle === true) {
      cp = sanitizeCheckpoint(stageCheckpoint);
    }
    currentSeed = cp ? cp.seed : baseSeed;
    titleTime = 0;
    rng = createRng(currentSeed);
    state = "title";
    level = cp ? cp.level : 1;
    levelCfg = LEVELS[level - 1] || LEVELS[0];
    board = makeBoard();
    piece = null;
    nextPiece = null;
    score = 0;
    lives = 3;
    shield = 0;
    clears = 0;
    goldCollected = 0;
    chain = 0;
    multTimer = 0;
    elapsed = 0;
    levelElapsed = 0;
    dropTimer = 0;
    dasDir = 0;
    dasTimer = 0;
    particles = [];
    floaters = [];
    lockFlash = 0;
    flashMsg = null;
    banner = null;
    pendingLevel = 0;
    message = "";
    blueprintsMade = 0;
    goldPity = 0;
    locksSinceGarbage = 0;
    crusher = null;
    crusherTimer = 0;
    heat = 0;
    pressure = 0;
    rival = 0;
    rivalLocks = 0;
    swapUsed = false;
    titleCheckpoint = cp;
    titleChoice = cp ? "continue" : "new";
    stageCheckpoint = cp;
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(false, baseSeed);
    }
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    if (state === "title") {
      titleTime += dt;
      if (
        titleCheckpoint &&
        (isHit(input, LEFT) || isHit(input, RIGHT) || isHit(input, UP) || isHit(input, DOWN) || isHit(input, X))
      ) {
        titleChoice = titleChoice === "continue" ? "new" : "continue";
      }
      return;
    }
    if (state !== "playing") return;

    elapsed += dt;
    levelElapsed += dt;
    updateEffects(dt);

    if (banner) {
      banner.age = (banner.age || 0) + dt;
      if (
        banner.skippable &&
        banner.age > 0.35 &&
        (isHit(input, A) || isHit(input, B) || isHit(input, X))
      ) {
        banner.timer = 0;
      } else {
        banner.timer -= dt;
      }
      if (banner.timer <= 0) {
        const ended = banner;
        banner = null;
        if (ended.kind === "clear") {
          const next = pendingLevel || level + 1;
          pendingLevel = 0;
          if (next > LEVELS_TOTAL) {
            state = "won";
          } else {
            enterLevel(next, true);
          }
        }
      }
      return;
    }

    if (levelCfg.heatRate > 0) {
      heat += levelCfg.heatRate * dt;
      if (heat >= 100) triggerHeatSurge();
    }
    if (levelCfg.pressureRate > 0) {
      pressure += levelCfg.pressureRate * dt;
      if (pressure >= 100) triggerPressureBurst();
    }
    updateCrusher(dt);
    if (state !== "playing" || banner) return;
    if (!piece) return;

    let horizontalHandled = false;
    if (isHit(input, LEFT)) {
      tryMove(-1);
      dasDir = -1;
      dasTimer = DAS_DELAY;
      horizontalHandled = true;
    } else if (isHit(input, RIGHT)) {
      tryMove(1);
      dasDir = 1;
      dasTimer = DAS_DELAY;
      horizontalHandled = true;
    }
    if (!horizontalHandled) {
      const dir = isDown(input, LEFT) ? -1 : isDown(input, RIGHT) ? 1 : 0;
      if (dir === 0) {
        dasDir = 0;
      } else if (dir !== dasDir) {
        dasDir = dir;
        tryMove(dir);
        dasTimer = DAS_DELAY;
      } else {
        dasTimer -= dt;
        if (dasTimer <= 0) {
          tryMove(dir);
          dasTimer = DAS_REPEAT;
        }
      }
    }
    if (!piece) return;

    if (isHit(input, A)) tryRotate();
    if (isHit(input, X)) trySwap();

    if (isHit(input, B)) {
      hardDrop();
      return;
    }

    const soft = isDown(input, DOWN) || isHit(input, DOWN);
    const interval = soft ? SOFT_DROP : levelCfg.gravity;
    dropTimer += dt;
    let guard = 0;
    while (piece && state === "playing" && !banner && dropTimer >= interval && guard < 4) {
      dropTimer -= interval;
      guard++;
      stepGravity(soft);
    }
    if (dropTimer > interval) dropTimer = 0;
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  const drawBlock = (ctx, px, py, size, cell, ghost, animate = 0) => {
    if (ghost) {
      rect(ctx, px + 1, py + 1, size - 2, size - 2, "rgba(255,255,255,0.10)");
      rect(ctx, px + 1, py + 1, size - 2, 1, "rgba(255,255,255,0.22)");
      return;
    }
    let p;
    if (cell.hard) p = HARD_SLAG_PALETTE;
    else if (cell.slag) p = SLAG_PALETTE;
    else if (cell.special && SPECIAL_PALETTES[cell.special]) p = SPECIAL_PALETTES[cell.special];
    else p = PALETTE[cell.ci] || PALETTE[0];

    rect(ctx, px, py, size, size, "#0a0d12");
    rect(ctx, px + 1, py + 1, size - 2, size - 2, p.dark);
    rect(ctx, px + 1, py + 1, size - 3, size - 3, p.base);
    rect(ctx, px + 1, py + 1, size - 3, 2, p.light);
    rect(ctx, px + 1, py + 1, 2, size - 3, p.light);
    rect(ctx, px + 3, py + 3, Math.max(2, size - 7), 1, p.light);

    if (cell.hard) {
      // Indestructible slag cage: rivets and cross-bar.
      rect(ctx, px + size - 4, py + size - 4, 2, 2, "#1a1f26");
      rect(ctx, px + 3, py + size - 4, Math.max(2, size - 6), 1, "#e0a477");
      rect(ctx, px + 3, py + 4, 1, size - 7, "#e0a477");
    } else if (cell.slag) {
      rect(ctx, px + size - 4, py + size - 4, 2, 2, "#1a1f26");
    } else if (cell.special === "gold") {
      rect(ctx, px + 2, py + size - 5, size - 4, 2, "#fff3a8");
      rect(ctx, px + 3, py + 3, 2, 2, "#fffbe0");
    } else if (cell.special === "bomb") {
      rect(ctx, px + 3, py + 3, size - 6, size - 6, "#0b2230");
      rect(ctx, px + 4, py + 4, size - 8, size - 8, "#bff4ff");
      rect(ctx, px + 5, py + 5, 2, 2, "#ffffff");
    } else if (cell.special === "mult") {
      text(ctx, "x2", px + size / 2, py + Math.max(1, Math.floor(size / 2) - 3), {
        color: "#fff0ff",
        size: Math.max(6, Math.min(8, size - 4)),
        align: "center",
      });
    } else if (cell.special === "recycle") {
      rect(ctx, px + Math.floor(size / 2) - 1, py + 3, 2, size - 7, "#eafff0");
      rect(ctx, px + 3, py + size - 6, size - 6, 2, "#eafff0");
      rect(ctx, px + Math.floor(size / 2) - 3, py + size - 7, 6, 1, "#eafff0");
    } else if (cell.special === "shield") {
      rect(ctx, px + Math.floor(size / 2) - 1, py + 3, 2, size - 6, "#f2f6ff");
      rect(ctx, px + 3, py + Math.floor(size / 2) - 1, size - 6, 2, "#f2f6ff");
    } else if (cell.special === "prism") {
      // Faceted prism ore: bright core with cool diagonal glints.
      rect(ctx, px + Math.floor(size / 2) - 1, py + 2, 2, size - 4, "#ffffff");
      rect(ctx, px + 2, py + Math.floor(size / 2) - 1, size - 4, 2, "#7ff0e0");
      rect(ctx, px + 3, py + 3, 2, 2, "#ffffff");
      rect(ctx, px + size - 5, py + size - 5, 2, 2, "#8ab8ff");
    } else if (size >= 12) {
      rect(ctx, px + Math.floor(size / 2) - 1, py + Math.floor(size / 2) - 1, 2, 2, p.light);
    }

    if (cell.hot) {
      const pulse = Math.floor(animate * 6) % 2 === 0 ? "#ffd06a" : "#ff7a2a";
      rect(ctx, px + 1, py + 1, size - 2, 2, pulse);
      rect(ctx, px + 1, py + size - 3, size - 2, 1, pulse);
    }
  };

  const drawMiniBlueprint = (ctx, bp, centerX, topY, size) => {
    if (!bp) return;
    const matrix = bp.matrix;
    const n = matrix.length;
    let minR = n;
    let maxR = -1;
    let minC = n;
    let maxC = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }
    if (maxR < 0) return;
    const w = (maxC - minC + 1) * size;
    const h = (maxR - minR + 1) * size;
    const startX = Math.round(centerX - w / 2) - minC * size;
    const baseY = Math.round(topY + (54 - h) / 2);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const v = matrix[r][c];
        if (!v) continue;
        drawBlock(
          ctx,
          startX + c * size,
          baseY + (r - minR) * size,
          size,
          matrixCell(v, bp.shapeIndex),
          false,
          0
        );
      }
    }
  };

  const drawLevelBackground = (ctx) => {
    const p = levelCfg.palette;
    clear(ctx, p.bg);
    rect(ctx, 0, 24, W, H - 24, p.fieldBg);

    if (level === 1) {
      for (let i = 0; i < 5; i++) {
        const px = 12 + i * 68;
        rect(ctx, px, 24, 3, H - 24, p.girder);
        for (let ry = 34; ry < H; ry += 28) rect(ctx, px - 2, ry, 7, 5, p.bolt);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 232, 90, 8, "#382015");
      rect(ctx, 230, 232, 90, 8, "#382015");
      rect(ctx, 10, 236, 54, 3, p.floorGlow);
      rect(ctx, 256, 236, 54, 3, p.floorGlow);
    } else if (level === 2) {
      // Crucible Deck: chains, molten channels and flickering furnace pits.
      for (let i = 0; i < 4; i++) {
        const px = 18 + i * 88;
        rect(ctx, px, 24, 5, H - 24, p.girder);
        rect(ctx, px + 1, 24, 1, H - 24, p.bolt);
        for (let ry = 38; ry < 214; ry += 22) {
          rect(ctx, px - 2, ry, 9, 4, p.bolt);
          rect(ctx, px, ry + 1, 5, 1, p.panelEdge);
        }
      }
      const glow = 0.5 + 0.5 * Math.abs(Math.sin(elapsed * 1.7));
      const glowH = 6 + Math.floor(glow * 6);
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 240 - glowH, W, glowH, "#4a1d0c");
      rect(ctx, 14, 230, 86, 4, p.floorGlow);
      rect(ctx, 220, 230, 86, 4, p.floorGlow);
      rect(ctx, 44, 226 + (Math.floor(elapsed * 4) % 5), 18, 2, p.hot);
      rect(ctx, 264, 226 + (Math.floor(elapsed * 3 + 2) % 5), 22, 2, p.hot);
      // Animated bubbles in the pit.
      for (let i = 0; i < 5; i++) {
        const bx = 30 + i * 62;
        const by = 238 - ((Math.floor(elapsed * 14) + i * 11) % 14);
        rect(ctx, bx, by, 2, 2, p.hot);
      }
    } else if (level === 3) {
      // Core Mold: violet relic chamber with a pulsing core halo.
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.2);
      rect(ctx, 0, 24, W, H - 24, p.fieldBg);
      for (let i = 0; i < 6; i++) {
        const px = 8 + i * 60;
        rect(ctx, px, 24, 2, H - 24, p.girder);
        for (let ry = 40; ry < 216; ry += 32) rect(ctx, px - 3, ry, 8, 2, p.bolt);
      }
      const haloR = 28 + Math.floor(pulse * 6);
      rect(ctx, 160 - haloR, 122 - haloR, haloR * 2, haloR * 2, "rgba(80,60,180,0.16)");
      rect(ctx, 160 - haloR + 8, 122 - haloR + 8, haloR * 2 - 16, haloR * 2 - 16, "rgba(123,77,255,0.14)");
      for (let i = 0; i < 7; i++) {
        const mx = 20 + ((i * 71 + Math.floor(elapsed * 9)) % 290);
        const my = 32 + ((i * 47 + Math.floor(elapsed * 5)) % 185);
        rect(ctx, mx, my, 2, 2, i % 2 === 0 ? p.gold : p.accent2);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 234, W, 2, p.floorGlow);
      rect(ctx, 20, 228, 60, 2, p.accent);
      rect(ctx, 240, 228, 60, 2, p.accent);
    } else if (level === 4) {
      // Deep Vein: crystal strata, mine struts and prismatic glints.
      for (let i = 0; i < 5; i++) {
        const px = 10 + i * 72;
        rect(ctx, px, 24, 4, H - 24, p.girder);
        rect(ctx, px + 1, 24, 1, H - 24, p.bolt);
        for (let ry = 44; ry < 218; ry += 36) rect(ctx, px - 2, ry, 8, 3, p.bolt);
      }
      const shimmer = Math.floor(elapsed * 3) % 4;
      for (let i = 0; i < 9; i++) {
        const cx = 16 + ((i * 61) % 288);
        const cy = 38 + ((i * 43) % 170);
        const len = 6 + (i % 3) * 4;
        rect(ctx, cx, cy, 2, len, i % 2 === 0 ? p.accent : p.accent2);
        rect(ctx, cx - 1, cy + (shimmer + i) % len, 4, 2, i % 3 === 0 ? p.prism : p.accent);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 226, W, 2, p.floorGlow);
      rect(ctx, 18, 232, 90, 2, p.accent2);
      rect(ctx, 212, 232, 90, 2, p.accent2);
    } else if (level === 5) {
      // Foreman's Duel: brass riveted trial floor with rival banners.
      for (let i = 0; i < 4; i++) {
        const px = 22 + i * 86;
        rect(ctx, px, 24, 6, 170, p.girder);
        rect(ctx, px + 1, 24, 1, 170, p.bolt);
        rect(ctx, px - 3, 54, 12, 4, p.panelEdge);
        rect(ctx, px - 3, 150, 12, 4, p.panelEdge);
      }
      for (let i = 0; i < 3; i++) {
        const bx = 30 + i * 104;
        rect(ctx, bx, 196, 32, 20, p.panel);
        rect(ctx, bx, 196, 32, 2, p.accent);
        rect(ctx, bx + 14, 200, 4, 12, p.accent2);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 228, W, 2, p.floorGlow);
      const beat = Math.floor(elapsed * 4) % 2;
      rect(ctx, 120 + beat * 6, 232, 20, 3, p.accent);
      rect(ctx, 180 - beat * 6, 232, 20, 3, p.hot);
    } else {
      // Heart Forge: pulsing red core chamber with pressure pipes.
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
      for (let i = 0; i < 6; i++) {
        const px = 12 + i * 58;
        rect(ctx, px, 24, 3, H - 24, p.girder);
        for (let ry = 40; ry < 218; ry += 30) rect(ctx, px - 2, ry, 7, 4, p.bolt);
      }
      const haloR = 26 + Math.floor(pulse * 10);
      rect(ctx, 160 - haloR, 122 - haloR, haloR * 2, haloR * 2, "rgba(255,90,140,0.13)");
      rect(ctx, 160 - haloR + 10, 122 - haloR + 10, haloR * 2 - 20, haloR * 2 - 20, "rgba(255,170,190,0.12)");
      rect(ctx, 156, 118, 8, 8, p.hot);
      rect(ctx, 158, 120, 4, 4, "#ffe0e8");
      for (let i = 0; i < 4; i++) {
        const py = 46 + i * 42;
        rect(ctx, 6, py, 88, 2, p.panelEdge);
        rect(ctx, 226, py, 88, 2, p.panelEdge);
      }
      rect(ctx, 0, 224, W, 16, p.floor);
      rect(ctx, 0, 231, W, 3, p.floorGlow);
      rect(ctx, 30, 227, 60, 2, p.hot);
      rect(ctx, 230, 227, 60, 2, p.hot);
    }
  };

  const drawPanelFrame = (ctx, x, y, w, h) => {
    const p = levelCfg.palette;
    rect(ctx, x, y, w, h, p.panel);
    rect(ctx, x, y, w, 2, p.panelEdge);
    rect(ctx, x, y + 1, 2, h - 2, p.panelEdge);
    rect(ctx, x + w - 2, y + 1, 2, h - 2, p.panelInner);
    rect(ctx, x + 2, y + h - 2, w - 4, 2, p.panelInner);
  };

  const drawHud = (ctx) => {
    const p = levelCfg.palette;
    rect(ctx, 0, 0, W, 23, p.hud);
    rect(ctx, 0, 22, W, 1, p.hudLine);
    text(ctx, `SCORE ${score}`, 6, 8, { color: "#f2ecd2", size: 8, align: "left" });
    text(ctx, `STAGE ${levelCfg.world}-${levelCfg.stage}  ${level}/${LEVELS_TOTAL}`, W / 2, 8, {
      color: p.accent2,
      size: 8,
      align: "center",
    });
    text(ctx, `LIVES ${lives}  T ${Math.floor(elapsed)}`, W - 6, 8, {
      color: lives <= 1 ? "#ff8a7a" : p.dim,
      size: 8,
      align: "right",
    });
  };

  const drawLeftPanel = (ctx) => {
    const p = levelCfg.palette;
    drawPanelFrame(ctx, 6, 28, 84, 192);
    text(ctx, levelCfg.name, 48, 40, { color: p.accent, size: 8, align: "center" });
    text(ctx, levelCfg.subtitle, 48, 52, { color: p.dim, size: 7, align: "center" });
    rect(ctx, 16, 63, 64, 1, p.panelEdge);

    text(ctx, "CLEARS", 48, 72, { color: p.accent2, size: 8, align: "center" });
    text(ctx, `${Math.min(clears, levelCfg.target)}/${levelCfg.target}`, 48, 84, {
      color: p.gold,
      size: 16,
      align: "center",
    });
    for (let i = 0; i < levelCfg.target; i++) {
      const px = 16 + (i % 4) * 16;
      const py = 106 + Math.floor(i / 4) * 13;
      rect(ctx, px, py, 10, 8, i < clears ? p.gold : "#263746");
      rect(ctx, px, py, 10, 1, i < clears ? "#fff0a8" : p.panelInner);
    }

    let cursorY = 138;
    if (levelCfg.goldGoal > 0) {
      text(
        ctx,
        `INGOTS ${Math.min(goldCollected, levelCfg.goldGoal)}/${levelCfg.goldGoal}`,
        48,
        cursorY,
        { color: p.gold, size: 7, align: "center" }
      );
      cursorY += 14;
    }
    text(ctx, `CHAIN ${chain}`, 48, cursorY, {
      color: chain > 1 ? p.accent2 : p.dim,
      size: 7,
      align: "center",
    });
    cursorY += 12;
    if (multTimer > 0) {
      text(ctx, `x2 MULT ${Math.ceil(multTimer)}s`, 48, cursorY, {
        color: "#ff8ae0",
        size: 7,
        align: "center",
      });
    } else {
      text(ctx, "NO MULT", 48, cursorY, { color: p.dim, size: 7, align: "center" });
    }
    cursorY += 12;
    if (shield > 0) {
      text(ctx, `SHIELD x${shield}`, 48, cursorY, { color: "#b7c8ff", size: 7, align: "center" });
    } else {
      text(ctx, "NO SHIELD", 48, cursorY, { color: p.dim, size: 7, align: "center" });
    }

    rect(ctx, 14, 184, 68, 1, p.panelEdge);
    if (level === 1) {
      text(ctx, "FUSE 4 ALLOY", 48, 192, { color: p.dim, size: 7, align: "center" });
      text(ctx, "OR FILL ROW", 48, 204, { color: p.dim, size: 7, align: "center" });
    } else if (level === 2) {
      const leftToSlag = Math.max(0, levelCfg.garbageEveryPieces - locksSinceGarbage);
      text(ctx, `SLAG IN ${leftToSlag}`, 48, 192, {
        color: leftToSlag <= 2 ? p.accent : p.dim,
        size: 7,
        align: "center",
      });
      if (crusher) {
        text(ctx, "CRUSHER LIVE", 48, 204, { color: "#ff8a6a", size: 7, align: "center" });
      } else {
        text(ctx, `CRUSH ${Math.max(0, Math.ceil(crusherTimer))}s`, 48, 204, {
          color: p.dim,
          size: 7,
          align: "center",
        });
      }
    } else if (level === 3) {
      text(ctx, "HEAT", 48, 190, { color: heat > 70 ? "#ff9a3c" : p.accent2, size: 7, align: "center" });
      rect(ctx, 14, 200, 68, 9, "#0e0b20");
      const heatW = Math.round((Math.min(100, heat) / 100) * 64);
      const heatColor = heat > 70 ? "#ff6a2a" : heat > 40 ? "#ffb047" : p.accent2;
      rect(ctx, 16, 202, heatW, 5, heatColor);
      rect(ctx, 16, 202, heatW, 1, "#fff0c0");
    } else {
      const hasPressure = levelCfg.pressureRate > 0 || levelCfg.pressurePerLock > 0;
      if (hasPressure) {
        text(ctx, "PRESSURE", 48, 188, {
          color: pressure > 70 ? "#ff7a96" : p.accent2,
          size: 7,
          align: "center",
        });
        rect(ctx, 14, 197, 68, 9, "#120810");
        const pressW = Math.round((Math.min(100, pressure) / 100) * 64);
        const pressColor = pressure > 70 ? "#ff4f7d" : pressure > 40 ? "#ffb347" : p.accent;
        rect(ctx, 16, 199, pressW, 5, pressColor);
        rect(ctx, 16, 199, pressW, 1, "#fff0f4");
        if (levelCfg.rivalQuota > 0) {
          const rivalName = (levelCfg.rivalEach || "RIVAL").split(" ")[0].toUpperCase();
          text(ctx, `${rivalName} ${rival}/${levelCfg.rivalQuota}`, 48, 209, {
            color: "#ffc45c",
            size: 6,
            align: "center",
          });
        }
      } else {
        text(ctx, "X = SWAP", 48, 192, { color: p.accent2, size: 7, align: "center" });
        text(ctx, "PRISM MATCH", 48, 204, { color: p.dim, size: 7, align: "center" });
      }
    }
  };

  const drawRightPanel = (ctx) => {
    const p = levelCfg.palette;
    drawPanelFrame(ctx, 230, 28, 84, 192);
    text(ctx, "NEXT", 272, 40, { color: p.accent2, size: 8, align: "center" });
    rect(ctx, 242, 50, 60, 54, "#0e151d");
    rect(ctx, 242, 50, 60, 1, p.panelEdge);
    rect(ctx, 242, 103, 60, 1, p.panelEdge);
    rect(ctx, 242, 50, 1, 54, p.panelEdge);
    rect(ctx, 301, 50, 1, 54, p.panelEdge);
    if (state === "playing" && nextPiece) {
      drawMiniBlueprint(ctx, nextPiece, 272, 50, 10);
    }

    text(ctx, "BONUS", 272, 112, { color: p.dim, size: 7, align: "center" });
    const legend = [
      { color: GOLD_PALETTE.base, label: "GOLD INGOT" },
      { color: SPECIAL_PALETTES.bomb.base, label: "CLEAR ORB" },
      { color: SPECIAL_PALETTES.mult.base, label: "x2 MULT" },
      { color: SPECIAL_PALETTES.recycle.base, label: "RECYCLE" },
      { color: SPECIAL_PALETTES.shield.base, label: "SHIELD" },
      { color: SPECIAL_PALETTES.prism.base, label: "PRISM ALLOY" },
    ];
    const showLegend =
      level === 1
        ? [legend[0], legend[2]]
        : level >= 4
          ? [legend[5], legend[0], legend[1], legend[3], legend[4]]
          : legend.slice(0, 5);
    for (let i = 0; i < showLegend.length; i++) {
      const row = showLegend[i];
      const ly = 124 + i * 11;
      rect(ctx, 240, ly, 7, 7, row.color);
      rect(ctx, 240, ly, 7, 1, "#ffffff");
      text(ctx, row.label, 251, ly, { color: "#d7e0e8", size: 7, align: "left" });
    }

    if (levelCfg.allowSwap) {
      text(ctx, "D-PAD MOVE", 272, 178, { color: p.dim, size: 7, align: "center" });
      text(ctx, "A ROTATE", 272, 188, { color: "#c8d3de", size: 7, align: "center" });
      text(ctx, "B DROP", 272, 198, { color: "#c8d3de", size: 7, align: "center" });
      text(ctx, "X SWAP", 272, 208, { color: p.accent2, size: 7, align: "center" });
    } else {
      text(ctx, "D-PAD MOVE", 272, 182, { color: p.dim, size: 7, align: "center" });
      text(ctx, "A ROTATE", 272, 194, { color: "#c8d3de", size: 7, align: "center" });
      text(ctx, "B DROP", 272, 206, { color: "#c8d3de", size: 7, align: "center" });
    }
  };

  const drawBoardFrame = (ctx) => {
    const p = levelCfg.palette;
    rect(ctx, 94, 23, 132, 202, p.frame);
    rect(ctx, 96, 25, 128, 198, p.frameDark);
    rect(ctx, 99, 27, 122, 194, p.field);
    rect(ctx, BX, BY, COLS * CELL, ROWS * CELL, p.boardBg);
    for (let c = 1; c < COLS; c++) {
      rect(ctx, BX + c * CELL, BY, 1, ROWS * CELL, p.grid);
    }
    for (let r = 1; r < ROWS; r++) {
      rect(ctx, BX, BY + r * CELL, COLS * CELL, 1, p.grid);
    }
  };

  const drawPlayfield = (ctx) => {
    const p = levelCfg.palette;
    const animate = elapsed + levelElapsed;
    drawBoardFrame(ctx);

    // Crusher warning beam behind settled blocks.
    if (crusher) {
      const cx = BX + crusher.col * CELL;
      const blink = Math.floor(elapsed * 9) % 2 === 0;
      rect(ctx, cx, BY, CELL, ROWS * CELL, blink ? "rgba(255,90,60,0.16)" : "rgba(255,90,60,0.07)");
    }

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        drawBlock(ctx, BX + c * CELL, BY + r * CELL, CELL, cell, false, animate);
      }
    }

    if (crusher) {
      const cx = BX + crusher.col * CELL;
      const cy = BY + Math.floor(crusher.y * CELL);
      if (cy + CELL > BY && cy < BY + ROWS * CELL) {
        rect(ctx, cx, Math.max(BY, cy), CELL, CELL, "#241315");
        rect(ctx, cx + 1, Math.max(BY, cy) + 1, CELL - 2, CELL - 2, "#c8573a");
        rect(ctx, cx + 2, Math.max(BY, cy) + 2, CELL - 4, 3, "#ffb066");
        rect(ctx, cx + 2, Math.max(BY, cy) + CELL - 5, CELL - 4, 2, "#ff5a3a");
        rect(ctx, cx + 5, Math.max(BY, cy) + 5, 2, 2, "#ffe0a8");
      }
    }

    if (piece && state === "playing") {
      const n = piece.matrix.length;
      const shapeIndex = piece.shapeIndex;
      let ghostY = piece.y;
      while (!collides(piece.matrix, piece.x, ghostY + 1)) ghostY++;
      if (ghostY > piece.y) {
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            if (!piece.matrix[r][c]) continue;
            const gy = ghostY + r;
            if (gy < 0 || gy >= ROWS) continue;
            drawBlock(
              ctx,
              BX + (piece.x + c) * CELL,
              BY + gy * CELL,
              CELL,
              matrixCell(piece.matrix[r][c], shapeIndex),
              true,
              animate
            );
          }
        }
      }
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const v = piece.matrix[r][c];
          if (!v) continue;
          const gy = piece.y + r;
          if (gy < 0 || gy >= ROWS) continue;
          drawBlock(
            ctx,
            BX + (piece.x + c) * CELL,
            BY + gy * CELL,
            CELL,
            matrixCell(v, shapeIndex),
            false,
            animate
          );
        }
      }
    }

    if (lockFlash > 0) {
      rect(ctx, BX, BY, COLS * CELL, ROWS * CELL, "rgba(255,240,180,0.12)");
    }
  };

  const drawEffects = (ctx) => {
    for (const p of particles) {
      const s = p.size || 2;
      rect(ctx, Math.round(p.x), Math.round(p.y), s, s, p.color);
    }
    for (const f of floaters) {
      const alpha = f.life > 0.2 ? 1 : 0;
      if (!alpha) continue;
      text(ctx, f.text, f.x, f.y, { color: f.color, size: 7, align: "center" });
    }
  };

  const drawBottomStrip = (ctx) => {
    const p = levelCfg.palette;
    if (flashMsg) {
      const w = 224;
      rect(ctx, (W - w) / 2, 224, w, 15, "rgba(8,10,14,0.82)");
      text(ctx, flashMsg.text, W / 2, 228, {
        color: flashMsg.color,
        size: 8,
        align: "center",
      });
    } else {
      const hints = [
        "ALLOY 4-FUSE OR FULL ROW",
        "WATCH SLAG + CRUSHER",
        "FORGE 3 INGOTS / VENT HEAT",
        "X SWAPS NEXT / PRISM MATCHES ANY",
        "BEAT HEST'S QUOTA / VENT PRESSURE",
        "WARDEN TRIAL / CLEAR TO VENT HEART",
      ];
      text(ctx, hints[Math.max(0, Math.min(hints.length - 1, level - 1))], W / 2, 229, {
        color: p.dim,
        size: 7,
        align: "center",
      });
    }
  };

  const drawBanner = (ctx) => {
    if (!banner) return;
    const p = levelCfg.palette;
    rect(ctx, 0, 24, W, H - 24, "rgba(4,6,10,0.66)");
    rect(ctx, 38, 64, 244, 116, "#0c1018");
    rect(ctx, 38, 64, 244, 2, p.accent);
    rect(ctx, 38, 178, 244, 2, p.accent);
    rect(ctx, 40, 66, 2, 112, p.panelEdge);
    rect(ctx, 278, 66, 2, 112, p.panelEdge);
    text(ctx, banner.title, W / 2, 78, { color: p.accent, size: 16, align: "center" });
    text(ctx, banner.subtitle, W / 2, 100, { color: p.accent2, size: 10, align: "center" });
    rect(ctx, 88, 115, 144, 1, p.panelEdge);
    for (let i = 0; i < banner.lines.length; i++) {
      text(ctx, banner.lines[i], W / 2, 126 + i * 14, {
        color: i === 0 ? "#e8eef5" : p.gold,
        size: 7,
        align: "center",
      });
    }
    const progress = Math.max(0, Math.min(1, banner.timer / banner.duration));
    rect(ctx, 78, 164, 164, 5, "#1c2430");
    rect(ctx, 78, 164, Math.round(164 * progress), 5, p.accent);
    if (banner.skippable) {
      text(ctx, "A / B / X SKIP", W / 2, 171, { color: p.dim, size: 6, align: "center" });
    }
  };

  const drawTitle = (ctx) => {
    const t = titleTime;
    clear(ctx, "#0d131a");
    rect(ctx, 0, 0, W, H, "#0d131a");
    // Layered foundry hall.
    for (let i = 0; i < 6; i++) {
      const px = 10 + i * 58;
      rect(ctx, px, 0, 4, H, "#111b25");
      rect(ctx, px - 1, 34 + (i % 3) * 40, 6, 4, "#1c2c3a");
      rect(ctx, px - 1, 156 - (i % 2) * 34, 6, 4, "#1c2c3a");
    }
    // Furnace glow along the bottom.
    rect(ctx, 0, 214, W, 26, "#1b1512");
    rect(ctx, 0, 228, 110, 12, "#382015");
    rect(ctx, 210, 228, 110, 12, "#382015");
    const glow = 0.5 + 0.5 * Math.sin(t * 2.1);
    rect(ctx, 14, 232 + Math.floor(glow * 2), 80, 4, "#b4532a");
    rect(ctx, 226, 232 + Math.floor((1 - glow) * 2), 80, 4, "#b4532a");
    rect(ctx, 52, 224, 36, 2, "#ff8a3c");
    rect(ctx, 232, 224, 36, 2, "#ff8a3c");

    // Animated falling alloy fragments and rising embers.
    const fallCols = ["#6fe4ff", "#f2c14e", "#ff8247", "#63d98a", "#6f9cff", "#ffd23f"];
    for (let i = 0; i < 14; i++) {
      const speed = 0.11 + (i % 5) * 0.035;
      const progress = (t * speed + i * 0.173) % 1;
      const fx = 18 + ((i * 53) % 284);
      const fy = Math.floor(progress * 206) - 8;
      const size = i % 3 === 0 ? 6 : 4;
      rect(ctx, fx, fy, size, size, "#0a0f15");
      rect(ctx, fx + 1, fy + 1, size - 2, size - 2, fallCols[i % fallCols.length]);
    }
    for (let i = 0; i < 16; i++) {
      const rise = (t * (0.18 + (i % 4) * 0.05) + i * 0.093) % 1;
      const ex = 14 + ((i * 67) % 292);
      const ey = 232 - Math.floor(rise * 70);
      rect(ctx, ex, ey, 2, 2, i % 3 === 0 ? "#ffd06a" : "#c85a2a");
    }

    // Dark readable plate for the story block.
    rect(ctx, 14, 144, 292, 92, "rgba(8,12,18,0.78)");
    rect(ctx, 14, 144, 292, 1, "#2f4254");
    rect(ctx, 14, 235, 292, 1, "#2f4254");

    // Emblem: original alloy-smith anvil.
    drawPixelArt(ctx, ANVIL_ART, { o: "#5b2a18", O: "#ffb066" }, 147, 14, 3);
    rect(ctx, 130, 16, 60, 2, "#3c4d5e");

    // Logo lettering with chunky shadow.
    const logoY1 = 68;
    const logoY2 = 96;
    text(ctx, "GRAVITY", W / 2 + 2, logoY1 + 2, { color: "#3a1d12", size: 28, align: "center" });
    text(ctx, "GRAVITY", W / 2, logoY1, { color: "#ffb066", size: 28, align: "center" });
    text(ctx, "FOUNDRY", W / 2 + 2, logoY2 + 2, { color: "#3a1d12", size: 28, align: "center" });
    text(ctx, "FOUNDRY", W / 2, logoY2, { color: "#ffe27a", size: 28, align: "center" });
    rect(ctx, 84, 127, 152, 2, "#b4532a");
    rect(ctx, 104, 130, 112, 1, "#ffb066");
    text(ctx, "ALLOY SMITH OF FOUNDRY STATION", W / 2, 134, {
      color: "#9fdfe8",
      size: 7,
      align: "center",
    });

    text(ctx, "Foundry Station's furnaces have gone cold.", W / 2, 149, {
      color: "#e8eef5",
      size: 7,
      align: "center",
    });
    text(ctx, "As station smith, fuse falling alloy fragments,", W / 2, 160, {
      color: "#c9d5e0",
      size: 7,
      align: "center",
    });
    text(ctx, "relight the Core, then follow the Underforge seam below.", W / 2, 171, {
      color: "#c9d5e0",
      size: 7,
      align: "center",
    });
    text(ctx, "6 STAGES  |  FOUNDRY STATION  -  THE UNDERFORGE", W / 2, 183, {
      color: "#ffd06a",
      size: 7,
      align: "center",
    });
    text(ctx, "D-PAD MOVE  A ROTATE  B DROP  X SWAP (WORLD 2)", W / 2, 195, {
      color: "#9fb0c0",
      size: 7,
      align: "center",
    });
    const blink = Math.floor(t * 2.5) % 2 === 0;
    if (titleCheckpoint) {
      const cpCfg = LEVELS[titleCheckpoint.level - 1];
      const contSel = titleChoice === "continue";
      rect(ctx, 24, 203, 134, 14, contSel ? "#382a12" : "#101820");
      rect(ctx, 24, 203, 134, 1, contSel ? "#ffe27a" : "#2f4254");
      rect(ctx, 164, 203, 132, 14, !contSel ? "#382a12" : "#101820");
      rect(ctx, 164, 203, 132, 1, !contSel ? "#ffe27a" : "#2f4254");
      text(ctx, `CONTINUE ${cpCfg.world}-${cpCfg.stage}`, 91, 207, {
        color: contSel ? "#ffe27a" : "#7f96aa",
        size: 7,
        align: "center",
      });
      text(ctx, "NEW RUN", 230, 207, {
        color: !contSel ? "#ffe27a" : "#7f96aa",
        size: 7,
        align: "center",
      });
      text(ctx, "A / START CONFIRM  |  D-PAD / X TOGGLE", W / 2, 222, {
        color: blink ? "#ffe27a" : "#ffb066",
        size: 7,
        align: "center",
      });
    } else {
      text(ctx, "PRESS A / START", W / 2, 219, {
        color: blink ? "#ffe27a" : "#ffb066",
        size: 11,
        align: "center",
      });
    }
    text(ctx, "GRAVITY FOUNDRY", 6, 6, { color: "#5f7488", size: 7, align: "left" });
    text(ctx, "FOUNDRY STATION", W - 6, 6, { color: "#5f7488", size: 7, align: "right" });
  };

  const drawEnding = (ctx, won) => {
    const p = levelCfg.palette;
    rect(ctx, 0, 24, W, H - 24, "rgba(4,6,10,0.72)");
    rect(ctx, 34, 52, 252, 144, "#0c1018");
    rect(ctx, 34, 52, 252, 2, won ? p.accent : "#ff8a7a");
    rect(ctx, 34, 194, 252, 2, won ? p.accent : "#ff8a7a");
    if (won) {
      text(ctx, "UNDERFORGE CALMED!", W / 2, 64, { color: p.gold, size: 14, align: "center" });
      text(ctx, "CHAPTER COMPLETE - HEART FORGE TEMPERED", W / 2, 86, {
        color: p.accent2,
        size: 7,
        align: "center",
      });
      text(ctx, "The Warden yields and Smith Vera earns the Warden's Temper.", W / 2, 104, {
        color: "#e8eef5",
        size: 7,
        align: "center",
      });
      text(ctx, "Foreman Hest salutes the cooled Heart Forge. Deep below,", W / 2, 118, {
        color: "#c9d5e0",
        size: 7,
        align: "center",
      });
      text(ctx, "a warmer signal rises from the Sky Crucible... next chapter.", W / 2, 132, {
        color: "#c9d5e0",
        size: 7,
        align: "center",
      });
      text(ctx, `BONUS +2000  |  WARDEN'S TEMPER: +1 LIFE +1 SHIELD`, W / 2, 150, {
        color: p.accent,
        size: 7,
        align: "center",
      });
      text(ctx, `FINAL SCORE ${score}`, W / 2, 168, {
        color: p.gold,
        size: 10,
        align: "center",
      });
    } else {
      text(ctx, "CHUTE JAMMED", W / 2, 72, { color: "#ff8a7a", size: 16, align: "center" });
      text(ctx, `STAGE ${levelCfg.world}-${levelCfg.stage} - ${levelCfg.name}`, W / 2, 98, {
        color: "#e8eef5",
        size: 8,
        align: "center",
      });
      text(ctx, "The alloy stack reached the feed chute.", W / 2, 120, {
        color: "#c9d5e0",
        size: 8,
        align: "center",
      });
      text(ctx, "Refit the foundry and try the stage again.", W / 2, 136, {
        color: "#c9d5e0",
        size: 8,
        align: "center",
      });
      text(ctx, `SCORE ${score}`, W / 2, 164, {
        color: p.gold,
        size: 10,
        align: "center",
      });
    }
  };

  const render = (ctx, alpha) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    drawLevelBackground(ctx);
    drawHud(ctx);
    drawLeftPanel(ctx);
    drawRightPanel(ctx);
    drawPlayfield(ctx);
    drawEffects(ctx);
    drawBottomStrip(ctx);
    drawBanner(ctx);
    if (state === "won" || state === "over") drawEnding(ctx, state === "won");
  };

  const getState = () => {
    let displayLevel = level;
    if (state === "title") {
      displayLevel = titleCheckpoint && titleChoice === "continue" ? titleCheckpoint.level : 1;
    }
    const cfg = LEVELS[Math.max(0, Math.min(LEVELS_TOTAL - 1, displayLevel - 1))] || LEVELS[0];
    let label = "";
    if (state === "title") {
      label = titleCheckpoint && titleChoice === "continue"
        ? `CONTINUE ${cfg.world}-${cfg.stage}`
        : `STAGE 1-1/${LEVELS_TOTAL}`;
    } else {
      if (cfg.goldGoal > 0) {
        label = `CLEARS ${Math.min(clears, cfg.target)}/${cfg.target} GOLD ${Math.min(goldCollected, cfg.goldGoal)}/${cfg.goldGoal}`;
      } else {
        label = `CLEARS ${Math.min(clears, cfg.target)}/${cfg.target}`;
      }
      if (cfg.rivalQuota > 0) {
        label += ` HEST ${rival}/${cfg.rivalQuota}`;
      }
    }
    return {
      state,
      score,
      level: displayLevel,
      levels: LEVELS_TOTAL,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName,
      lives,
      time: Math.floor(elapsed),
      label,
      message: message || "",
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won") return null;
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  };

  reset(seed, { checkpoint });

  return { reset, startRun, update, render, getState, getCheckpoint };
}
