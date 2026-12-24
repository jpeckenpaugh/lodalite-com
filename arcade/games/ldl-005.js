// LDL-005 Circuit Crawler — Circuit Crawler: data-spark Amp in the mainframe.
// D-pad steers, A surges. Link all lit terminals across three sectors and purge
// the Firewall Core. Original pixel-art cartridge with title, story, pickups,
// walls, gates and patrolling firewall packets.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { beep } from "../engine/audio.js";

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
const MAX_ENEMIES = 6;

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

const LEVELS = [
  {
    name: "BOOT SECTOR",
    subtitle: "COLD BOOT GRID",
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
    boss: { x: 11, y: 7, w: 2, h: 2 },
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
];

const SNAKE_START = [
  { x: 5, y: 8 },
  { x: 4, y: 8 },
  { x: 3, y: 8 },
  { x: 2, y: 8 },
];

const ENDING_LINE = "FIREWALL CORE PURGED — AMP RESTORES THE MAINFRAME GRID";
const ENDING_LINES = [
  "THE FIREWALL CORE COLLAPSES INTO STARLIGHT.",
  "AMP RE-ROUTES THE MAINFRAME — EVERY NODE PULSES CLEAN.",
  "MISSION COMPLETE // MAINFRAME RESTORED",
];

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

export function createGame({ seed = 1 } = {}) {
  let rng = createRng(seed);
  let baseSeed = seed;

  let state = "title";
  let phase = "play";
  let score = 0;
  let lives = 1;
  let message = "";
  let elapsed = 0;
  let levelIndex = 0;
  let config = LEVELS[0];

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

  let toastText = "";
  let toastTimer = 0;

  let bannerKind = "";
  let bannerTimer = 0;
  let bannerTitle = "";
  let bannerLines = [];
  let bannerNextLevel = null;
  let titleTime = 0;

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
    const quota = config.quota;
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
    const interval = Number.isFinite(def.interval) ? def.interval : 0.65;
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
    if (enemies.length >= MAX_ENEMIES) return;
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

  function spawnSafeBurst(colors, count) {
    if (snake.length > 0) spawnBurst(snake[0].x, snake[0].y, colors, count);
  }

  function loadLevel(index, showBanner) {
    levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
    config = LEVELS[levelIndex];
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
    pickupTimer = config.pickupFirst;
    pickups = [];
    particles = [];
    toastText = "";
    toastTimer = 0;
    bannerNextLevel = null;

    spawnEnemies();
    placeTerminals();

    if (showBanner) {
      phase = "banner";
      bannerKind = "intro";
      bannerTimer = 1.45;
      bannerTitle = `SECTOR ${levelIndex + 1}: ${config.name}`;
      bannerLines = config.introLines.slice();
    } else {
      phase = "play";
      bannerKind = "";
      bannerTimer = 0;
      bannerTitle = "";
      bannerLines = [];
    }
    message = "";
  }

  function startRunInternal(showBanner = false) {
    rng = createRng(baseSeed);
    state = "playing";
    score = 0;
    lives = 1;
    message = "";
    elapsed = 0;
    levelIndex = 0;
    titleTime = 0;
    loadLevel(0, showBanner);
  }

  function reset(seedValue = 1, options = {}) {
    if (seedValue && typeof seedValue === "object") {
      options = seedValue;
      seedValue = 1;
    }
    const opts = options && typeof options === "object" ? options : {};
    baseSeed = seedValue === undefined ? 1 : seedValue;
    rng = createRng(baseSeed);

    state = opts.skipTitle === true ? "playing" : "title";
    phase = "play";
    score = 0;
    lives = 1;
    message = "";
    elapsed = 0;
    levelIndex = 0;
    config = LEVELS[0];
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
    toastText = "";
    toastTimer = 0;
    bannerKind = "";
    bannerTimer = 0;
    bannerTitle = "";
    bannerLines = [];
    bannerNextLevel = null;

    if (state === "playing") {
      startRunInternal(false);
    }
  }

  function startRun() {
    startRunInternal(false);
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
    spawnBurst(cellX, cellY, ["#ff8b6b", "#ffd166"], 14);
    beep(140, 0.2, { slide: 60 });
    if (lives > 1) {
      lives -= 1;
      respawnSnake();
      invulnTimer = 1.8;
      toastText = "SPARE SPARK REBOOT";
      toastTimer = 1.4;
      return false;
    }
    state = "over";
    phase = "play";
    message = reason;
    queue = [];
    moveAcc = 0;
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
    if (invulnTimer > 0 || state !== "playing") return;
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
    let bonus = 75 * (levelIndex + 1);
    if (x2Timer > 0) bonus *= 2;
    let label = info.label;
    if (p.type === "shield") {
      if (shieldActive) {
        bonus += 100 * (levelIndex + 1);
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
        bonus += 200 * (levelIndex + 1);
        label = "SPARE SPARK MAX";
      }
    }
    score += bonus;
    toastText = `${label} +${bonus}`;
    toastTimer = 1.45;
    spawnBurst(p.x, p.y, [info.color, info.edge, "#ffffff"], 14);
    beep(p.type === "life" ? 1040 : 780, 0.08, { slide: p.type === "life" ? 1320 : 1040 });
  }

  function completeLevel() {
    phase = "banner";
    bannerKind = "clear";
    bannerTimer = 1.5;
    queue = [];
    moveAcc = 0;
    const clearBonus = 250 * (levelIndex + 1) + snake.length * 5;
    score += clearBonus;
    spawnSafeBurst(config.pal.particle, 16);
    if (levelIndex >= LEVELS.length - 1) {
      state = "won";
      message = ENDING_LINE;
      bannerNextLevel = null;
      bannerTitle = "CORE PURGED";
      bannerLines = [config.clearLine, `+${clearBonus} BONUS`];
      beep(880, 0.14, { slide: 1320 });
    } else {
      bannerNextLevel = levelIndex + 1;
      bannerTitle = "SECTOR CLEAR";
      bannerLines = [config.clearLine, `+${clearBonus} BONUS`];
      beep(740, 0.11, { slide: 1100 });
    }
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
      for (let g = 1; g < config.grow; g++) {
        const tail = snake[snake.length - 1];
        snake.push({ x: tail.x, y: tail.y });
      }
      active.collected = true;
      lit++;
      activeIndex++;
      const mult = (surgeTimer > 0 ? 2 : 1) * (x2Timer > 0 ? 2 : 1);
      const gain = 100 * (levelIndex + 1) * mult;
      score += gain;
      spawnBurst(nx, ny, config.pal.particle, 12);
      beep(660, 0.07, { slide: 990 });
      if (lit >= config.quota) {
        completeLevel();
        return;
      }
      if (levelIndex === 2 && lit > 0 && lit % 3 === 0) {
        spawnGuardPacket();
      }
      if (lit > 0 && lit % 3 === 0 && pickups.length === 0) {
        spawnPickup();
      }
    }

    // Floating data chip pickup.
    const p = pickupAt(nx, ny);
    if (p) {
      const idx = pickups.indexOf(p);
      if (idx >= 0) pickups.splice(idx, 1);
      collectPickup(p);
    }

    // Enemy packet occupying the new head cell.
    if (state === "playing" && invulnTimer <= 0) {
      const e = enemyAt(nx, ny);
      if (e) {
        hitByEnemy(e);
        if (state !== "playing") return;
      }
    }

    const moveMult = x2Timer > 0 ? 2 : 1;
    if (surgeTimer > 0) score += 2 * moveMult;
    if (turboTimer > 0) score += 4 * moveMult;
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
    const timeScale = slowTimer > 0 ? 0.45 : 1;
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

  function updatePlaying(input, dt) {
    const step = clampStep(dt);
    if (step <= 0) return;
    animTime += step;
    elapsed += step;

    if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - step);
    updateParticles(step);

    if (state !== "playing") return;

    if (phase === "banner") {
      bannerTimer -= step;
      if (bannerTimer <= 0) {
        if (bannerNextLevel !== null) {
          const next = bannerNextLevel;
          bannerNextLevel = null;
          loadLevel(next, true);
        } else {
          phase = "play";
          bannerKind = "";
          bannerTimer = 0;
          bannerTitle = "";
          bannerLines = [];
        }
      }
      return;
    }

    surgeTimer = Math.max(0, surgeTimer - step);
    surgeCooldown = Math.max(0, surgeCooldown - step);
    slowTimer = Math.max(0, slowTimer - step);
    x2Timer = Math.max(0, x2Timer - step);
    turboTimer = Math.max(0, turboTimer - step);
    invulnTimer = Math.max(0, invulnTimer - step);

    if (input.hit(BUTTON_BITS.A) && surgeCooldown <= 0) {
      surgeTimer = SURGE_TIME;
      surgeCooldown = SURGE_COOLDOWN;
      spawnSafeBurst(["#ffd166", "#fff3b0"], 10);
      toastText = "SURGE!";
      toastTimer = 0.8;
      beep(520, 0.09, { slide: 980 });
    }

    if (input.hit(BUTTON_BITS.UP)) queueDir(0, -1);
    if (input.hit(BUTTON_BITS.DOWN)) queueDir(0, 1);
    if (input.hit(BUTTON_BITS.LEFT)) queueDir(-1, 0);
    if (input.hit(BUTTON_BITS.RIGHT)) queueDir(1, 0);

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

    const speedMul = (surgeTimer > 0 ? SURGE_MULT : 1) * (turboTimer > 0 ? TURBO_FACTOR : 1);
    moveAcc += step * speedMul;
    let guard = 0;
    while (moveAcc >= config.moveInterval && state === "playing" && phase === "play" && guard < 8) {
      moveAcc -= config.moveInterval;
      guard++;
      stepSnake();
    }
    if (state !== "playing" || phase !== "play") {
      moveAcc = 0;
      return;
    }

    updateEnemies(step);
  }

  function updateTitle(dt) {
    const step = clampStep(dt);
    if (step <= 0) return;
    titleTime += step;
    animTime += step;
  }

  function renderHud(ctx) {
    const pal = config.pal;
    r(ctx, 0, 0, W, OY - 2, pal.hudBg);
    r(ctx, 0, OY - 2, W, 2, pal.border);

    // Row 1: score and spare sparks.
    txt(ctx, `SCORE ${String(score).padStart(6, "0")}`, OX, 4, pal.hudText, 11, "left");
    txt(ctx, `SPARK x${lives}`, W - OX, 5, pal.hudDim, 10, "right");

    // Row 2: sector name, terminal quota, surge meter.
    txt(ctx, `${levelIndex + 1}/${LEVELS.length} ${config.name}`, OX, 19, pal.hudDim, 9, "left");
    const termX = 170;
    txt(ctx, `TERM ${lit}/${config.quota}`, termX, 19, pal.hudText, 9, "left");
    const barW = 64;
    const barX = W - OX - barW;
    const barY = 20;
    txt(ctx, "SURGE", barX - 34, 20, pal.hudDim, 8, "left");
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
    if (shieldActive) badges.push({ text: "SHIELD", color: "#58d6ff" });
    if (slowTimer > 0) badges.push({ text: `CLOCK ${slowTimer.toFixed(1)}`, color: "#a8a6ff" });
    if (x2Timer > 0) badges.push({ text: `x2 ${x2Timer.toFixed(1)}`, color: "#ffd166" });
    if (turboTimer > 0) badges.push({ text: `TURBO ${turboTimer.toFixed(1)}`, color: "#ff9f4a" });
    if (invulnTimer > 0 && !shieldActive) badges.push({ text: "PHASE", color: "#ffffff" });
    if (badges.length === 0) {
      txt(ctx, "AMP ONLINE // LINK THE LIT TERMINAL", OX, ey, pal.hudDim, 8, "left");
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

    // Firewall Core boss (2x2 glowing block).
    if (bossCells.length > 0) {
      const pulse = 0.5 + 0.5 * Math.sin(animTime * 6);
      for (let i = 0; i < bossCells.length; i++) {
        const c = bossCells[i];
        const x = OX + c.x * GRID;
        const y = OY + c.y * GRID;
        r(ctx, x, y, GRID, GRID, pal.boss);
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, "#3a0c14");
        r(ctx, x + 2, y + 2, GRID - 4, GRID - 4, pulse > 0.5 ? "#ff5a6e" : pal.boss);
        r(ctx, x + 4, y + 4, GRID - 8, GRID - 8, pal.bossHot);
      }
      const bx = OX + config.boss.x * GRID + config.boss.w * GRID / 2;
      const by = OY + config.boss.y * GRID + config.boss.h * GRID / 2;
      r(ctx, bx - 7, by - 7, 14, 14, "#1a0508");
      r(ctx, bx - 5, by - 5, 10, 10, pulse > 0.4 ? "#ff2a3d" : "#ffd166");
      r(ctx, bx - 3, by - 3, 6, 6, "#fff3b0");
      r(ctx, bx - 1, by - 1, 2, 2, "#7a0a1a");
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
        if (levelIndex === 2) {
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

  function renderBanner(ctx) {
    const pal = config.pal;
    r(ctx, 0, 0, W, H, "rgba(2,6,12,0.68)");
    const bw = 280;
    const bh = 108;
    const bx = (W - bw) / 2;
    const by = OY + (FIELD_H - bh) / 2;
    r(ctx, bx, by, bw, bh, "#040c10");
    r(ctx, bx, by, bw, 2, pal.borderHi);
    r(ctx, bx, by + bh - 2, bw, 2, pal.borderHi);
    r(ctx, bx, by, 2, bh, pal.borderHi);
    r(ctx, bx + bw - 2, by, 2, bh, pal.borderHi);
    txt(ctx, bannerTitle, W / 2, by + 12, pal.hudText, 14, "center");
    const lineColor = bannerKind === "clear" ? "#ffd166" : pal.hudDim;
    for (let i = 0; i < bannerLines.length; i++) {
      txt(ctx, bannerLines[i], W / 2, by + 40 + i * 18, lineColor, i === 0 ? 10 : 10, "center");
    }
    if (bannerKind === "clear") {
      txt(ctx, "NEXT NODE LOADING...", W / 2, by + 84, pal.hudDim, 8, "center");
    } else {
      txt(ctx, "GET READY", W / 2, by + 84, pal.hudDim, 8, "center");
    }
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
    for (let i = 0; i < 6; i++) {
      const y = 30 + i * 36;
      const sx = Math.floor((t * (35 + i * 11) + i * 53) % (W + 40)) - 20;
      r(ctx, sx, y, 8, 2, i % 2 === 0 ? "#3cffb8" : "#ffd166");
      r(ctx, sx + 8, y, 2, 8, i % 2 === 0 ? "#1b5e4c" : "#6b4b12");
      r(ctx, sx - 4, y - 2, 4, 6, "#0e2f26");
    }

    // Title logo, with chunky offset shadow.
    txt(ctx, "CIRCUIT", W / 2 + 2, 18 + 2, "#7a2c10", 30, "center");
    txt(ctx, "CIRCUIT", W / 2, 18, "#58d6ff", 30, "center");
    txt(ctx, "CIRCUIT", W / 2, 16, "#c8f5ff", 30, "center");
    txt(ctx, "CRAWLER", W / 2 + 2, 48 + 2, "#7a2c10", 27, "center");
    txt(ctx, "CRAWLER", W / 2, 48, "#ffd166", 27, "center");
    txt(ctx, "CRAWLER", W / 2, 46, "#fff3b0", 27, "center");

    // Circuit trace into Amp and crawling spark body.
    const ampX = W / 2 - 18;
    const ampY = 86;
    const trailShift = Math.floor(t * 8) % 4;
    for (let i = 0; i < 4; i++) {
      const tx = ampX - 14 - i * 10;
      const ty = ampY + 16 + (i % 2 === 0 ? 0 : 4);
      r(ctx, tx, ty, 8, 6, i % 2 === 0 ? "#23c78a" : "#2ee6a0");
      r(ctx, tx + 2, ty + 2, 4, 2, "#9dffdc");
    }
    r(ctx, 16, ampY + 22, ampX - 18, 2, "#1b5e4c");
    r(ctx, 16, ampY + 22, 6 + trailShift * 3, 2, "#3cffb8");
    drawSpr(ctx, AMP_ROWS, AMP_PALETTE, ampX, ampY, 3);
    r(ctx, ampX - 2, ampY + 6, 2, 2, "#58d6ff");
    r(ctx, ampX + 36, ampY + 6, 2, 2, "#58d6ff");

    txt(ctx, "DATA-SPARK AMP // MAINFRAME RUN", W / 2, 122, "#7dffcf", 10, "center");
    txt(ctx, "Amp wakes inside a corrupted mainframe.", W / 2, 139, "#d6fff5", 9, "center");
    txt(ctx, "Link every lit terminal, dodge firewalls, purge the Core.", W / 2, 152, "#d6fff5", 9, "center");
    txt(ctx, "D-PAD STEER   A SURGE", W / 2, 171, "#ffd166", 10, "center");
    txt(ctx, "CHIPS: SHIELD / CLOCK / x2 / 1UP / OVERCLOCK", W / 2, 186, "#8fc9b7", 8, "center");

    const blink = Math.floor(t * 2.5) % 2 === 0;
    if (blink) {
      r(ctx, 86, 204, 148, 20, "#0a2a22");
      r(ctx, 86, 204, 148, 1, "#3cffb8");
      r(ctx, 86, 223, 148, 1, "#3cffb8");
      txt(ctx, "PRESS A / START", W / 2, 208, "#ffffff", 12, "center");
    }
    txt(ctx, "LDL-005 // 3 SECTORS", W / 2, 228, "#4f8a7a", 8, "center");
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
    txt(ctx, "CORE PURGED", W / 2 + 2, 27, "#7a2c10", 26, "center");
    txt(ctx, "CORE PURGED", W / 2, 25, "#3cffb8", 26, "center");
    const bob = Math.round(Math.sin(t * 3) * 2);
    drawSpr(ctx, AMP_ROWS, AMP_PALETTE, W / 2 - 18, 70 + bob, 3);
    r(ctx, W / 2 - 34, 102 + bob, 16, 4, "#23c78a");
    r(ctx, W / 2 + 18, 102 + bob, 16, 4, "#23c78a");
    for (let i = 0; i < ENDING_LINES.length; i++) {
      txt(ctx, ENDING_LINES[i], W / 2, 124 + i * 17, i === 2 ? "#ffd166" : "#d6fff5", 9, "center");
    }
    txt(ctx, `FINAL SCORE ${String(score).padStart(6, "0")}`, W / 2, 188, "#58d6ff", 12, "center");
    txt(ctx, "MAINFRAME RESTORED // RUN COMPLETE", W / 2, 212, "#8fc9b7", 9, "center");
  }

  function renderOver(ctx) {
    renderField(ctx);
    r(ctx, 0, 0, W, H, "rgba(8,2,4,0.66)");
    const bx = 52;
    const by = 82;
    r(ctx, bx, by, W - bx * 2, 76, "#10040a");
    r(ctx, bx, by, W - bx * 2, 2, "#ff5a6e");
    r(ctx, bx, by + 74, W - bx * 2, 2, "#ff5a6e");
    txt(ctx, "SIGNAL LOST", W / 2, by + 10, "#ff8b6b", 16, "center");
    txt(ctx, message || "CIRCUIT SHORTED", W / 2, by + 34, "#ffd166", 10, "center");
    txt(ctx, `SCORE ${String(score).padStart(6, "0")}  SECTOR ${levelIndex + 1}/${LEVELS.length}`, W / 2, by + 52, "#d6fff5", 9, "center");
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
    if (state === "over") {
      renderOver(ctx);
      return;
    }
    if (phase === "banner" && bannerTimer > 0) {
      renderBanner(ctx);
    }
  }

  function getState() {
    const isTitle = state === "title";
    return {
      state,
      score,
      level: isTitle ? 1 : levelIndex + 1,
      levels: LEVELS.length,
      lives: isTitle ? 1 : lives,
      time: Math.round(elapsed * 10) / 10,
      label: isTitle
        ? ""
        : `${config.name} TERM ${lit}/${config.quota}${levelIndex === 2 ? ` CORE ${Math.max(0, 100 - Math.round((lit / config.quota) * 100))}%` : ""}`,
      message: isTitle ? "" : message,
    };
  }

  reset(seed);

  const api = {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      startRun();
    },
    update(input, dt) {
      if (state === "title") {
        updateTitle(dt);
        return;
      }
      if (state === "won" || state === "over") return;
      updatePlaying(input, dt);
    },
    render,
    getState,
  };
  return api;
}
