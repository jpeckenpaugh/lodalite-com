// LDL-017 Fuse Factory
// Original demolition-puzzle cartridge: Sparky the demolition bot breaks open
// the Brassworks factory across three wings, freeing trapped workers and
// shutting down the runaway Furnace Heart.
//
// Controls profile: D-pad moves, A places a timed charge. Title screen waits
// for the shell to call startRun(); gameplay never reads START/Home/B.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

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
const CLEAR_TIME = 1.7;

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
    name: "Boiler Hall",
    short: "BOILER",
    kicker: "WING 1 / 3",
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
    name: "Conveyor Maze",
    short: "CONVEYOR",
    kicker: "WING 2 / 3",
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
    name: "Core Furnace",
    short: "CORE",
    kicker: "WING 3 / 3",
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
];

const LEVEL_COUNT = LEVELS.length;
const TITLE_STORY = [
  "The Brassworks is locked down - the night crew is trapped inside!",
  "Guide Sparky the demolition bot through 3 factory wings,",
  "blast the rubble and shut down the runaway Furnace Heart.",
];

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

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    runSeed: seed,
    mode: "title", // title | playing | won | over
    phase: "title", // title | intro | play | clear
    phaseTimer: 0,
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

  function isWalkableBase(cx, cy) {
    return baseAt(cx, cy) !== "#";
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
    const gained = Math.round(points * mult);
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
        } else if (ch === "<" || ch === ">" || ch === "^" || ch === "v" || ch === "s" || ch === "f" || ch === "p") {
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
    return { base, objs, drops, spawn, exit, crates, cages, bossCells };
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
        stepTimer: 0.35 + i * 0.27,
        fireTimer: 1.0 + i * 0.75 + s.rng.next() * 0.6,
        flash: 0,
        faceDx: b.axis === "x" ? (b.dir || 1) : 0,
        faceDy: b.axis === "y" ? (b.dir || 1) : 0,
        dead: false,
      };
    });
  }

  function startLevel(n) {
    const cfg = currentLevel();
    s.level = clamp(n, 1, LEVEL_COUNT);
    const levelCfg = currentLevel();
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
    s.levelWorkersFreed = 0;
    s.crateScore = levelCfg.crateScore;
    s.clearBonusEarned = 0;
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
      s.boss = {
        cells: grid.bossCells,
        minX: Math.min.apply(null, xs),
        minY: Math.min.apply(null, ys),
        hp: levelCfg.boss.maxHp,
        maxHp: levelCfg.boss.maxHp,
        shield: levelCfg.boss.maxShield,
        maxShield: levelCfg.boss.maxShield,
        exposed: false,
        exposeTimer: 0,
        attackTimer: 1.6,
        attackIndex: 0,
        hitFlash: 0,
        emberTimer: 0.2,
        dead: false,
      };
    }
    s.exitOpen = !(s.boss !== null);
    s.exitFlashCd = 0;
    s.beltTimer = BELT_INTERVAL;
    s.placeCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.levelTime = 0;
    s.phase = "intro";
    s.phaseTimer = INTRO_TIME;
    s.message = "";
    void cfg;
  }

  function beginRun() {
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
    s.totals = { workers: 0, crates: 0, bots: 0, pickups: 0, coins: 0 };
    startLevel(1);
  }

  function reset(newSeed = 1, options = {}) {
    s.runSeed = newSeed;
    s.rng = createRng(newSeed);
    s.mode = "title";
    s.phase = "title";
    s.phaseTimer = 0;
    s.level = 1;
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
    if (options && options.skipTitle === true) beginRun();
  }

  function startRun() {
    beginRun();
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
      if (!b.dead && b.cx === cx && b.cy === cy) destroyBot(b);
    }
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
        defeatBoss();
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
        b.exposeTimer = currentLevel().boss.exposeTime;
        setFlash("SHIELD BROKEN - CORE EXPOSED!", 1.4);
      } else {
        setFlash(`SHIELD STILL UP (${b.shield})`, 0.9);
      }
    }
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
    s.exitOpen = true;
    s.bossAttacks = [];
    const gained = addScore(1000);
    for (const c of b.cells) burstCell(c.x, c.y, "#ff7a3d", 10, 95);
    const center = cellCenter(b.minX + 1, b.minY + 1);
    addFloater(center.x, center.y - 18, `FURNACE HEART OFFLINE +${gained}`, "#fff2a8", 1.8);
    setFlash("FURNACE HEART OFFLINE - EXIT OPEN!", 1.8);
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
          if (!inBounds(nx, ny) || baseAt(nx, ny) === "#") break;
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
    const cfg = currentLevel();
    const pal = cfg.palette;
    if (s.effects.shieldCharges > 0) {
      s.effects.shieldCharges -= 1;
      p.invuln = 1.0;
      const c = playerCellFromPixel();
      burstCell(c.cx, c.cy, "#5ad1ff", 9, 70);
      addFloater(p.px, p.py - 18, "SHIELD ABSORBED!", "#5ad1ff", 1.0);
      setFlash("SHIELD ABSORBED!", 1.0);
      void pal;
      return;
    }
    const cell = playerCellFromPixel();
    burstCell(cell.cx, cell.cy, "#ff5a4d", 10, 72);
    s.lives -= 1;
    s.player.invuln = 2.0;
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
    setFlash(reason, 1.2);
    if (s.lives <= 0) {
      s.lives = 0;
      s.mode = "over";
      s.phase = "clear";
      s.message = "SPARKY SCRAPPED - THE BRASSWORKS STAYS SEALED";
    }
  }

  function updateCharges(dt) {
    for (const ch of s.charges) ch.fuse -= dt;
    const due = s.charges.filter((ch) => ch.fuse <= 0);
    if (due.length === 0) return;
    s.charges = s.charges.filter((ch) => ch.fuse > 0);
    const touched = detonate(due);
    const pc = playerCellFromPixel();
    for (const b of touched) {
      if (b.cx === pc.cx && b.cy === pc.cy) {
        hitPlayer("CAUGHT IN BLAST!");
        break;
      }
    }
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
    const offset = ((cx * 37 + cy * 23) % 100) / 100;
    const t = (s.levelTime + offset * def.period) % def.period;
    if (t < def.idle) return "idle";
    if (t < def.idle + def.warn) return "warn";
    return "active";
  }

  function checkHazards() {
    const pc = playerCellFromPixel();
    const b = baseAt(pc.cx, pc.cy);
    if (b === "s" || b === "f" || b === "p") {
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
        if (baseAt(nx, ny) === "#" || baseAt(nx, ny) === "E") continue;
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
      if (baseAt(x, y) === "#" || objAt(x, y) !== null) return false;
      x += dx;
      y += dy;
    }
    return x === tx && y === ty;
  }

  function fireBotShot(b, dx, dy) {
    const c = cellCenter(b.cx, b.cy);
    s.shots.push({
      x: c.x + dx * 9,
      y: c.y + dy * 9,
      vx: dx * BOT_SHOT_SPEED,
      vy: dy * BOT_SHOT_SPEED,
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
    for (const b of s.bots) {
      if (b.dead) continue;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);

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
          baseAt(nx, ny) === "#" ||
          objAt(nx, ny) !== null ||
          Boolean(chargeAt(nx, ny)) ||
          (nx === pc.cx && ny === pc.cy) ||
          s.bots.some((o) => o !== b && !o.dead && o.cx === nx && o.cy === ny);
        if (blocked) {
          b.dir *= -1;
          b.stepTimer = 0.28;
          if (b.axis === "x") b.faceDx = b.dir;
          else b.faceDy = b.dir;
        } else {
          b.cx = nx;
          b.cy = ny;
          b.faceDx = dx;
          b.faceDy = dy;
          b.stepTimer = BOT_STEP_TIME;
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
            b.fireTimer = 1.6 + s.rng.next() * 0.35;
            fired = true;
          }
        }
        if (!fired) {
          const dx = b.axis === "x" ? b.dir : 0;
          const dy = b.axis === "y" ? b.dir : 0;
          const nx = b.cx + dx;
          const ny = b.cy + dy;
          if (baseAt(nx, ny) !== "#" && objAt(nx, ny) === null) {
            fireBotShot(b, dx, dy);
            b.fireTimer = 2.3 + s.rng.next() * 0.5;
            fired = true;
          }
        }
        if (!fired) b.fireTimer = 0.6;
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
      if (!inBounds(pc.cx, pc.cy) || baseAt(pc.cx, pc.cy) === "#") {
        shot.dead = true;
        continue;
      }
      const obj = objAt(pc.cx, pc.cy);
      if (obj === "crate" || obj === "cage" || obj === "boss") {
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

    const cfg = currentLevel().boss;
    b.attackTimer -= dt;
    if (b.attackTimer <= 0) {
      b.attackTimer = cfg.attackInterval;
      // Telegraphed furnace bursts sweep a fixed pattern of floor cells around
      // the core so the fight stays learnable and fair.
      let target = null;
      const pattern = cfg.attackPattern;
      if (Array.isArray(pattern) && pattern.length > 0) {
        const pick = pattern[b.attackIndex % pattern.length];
        b.attackIndex += 1;
        if (pick && inBounds(pick[0], pick[1]) && baseAt(pick[0], pick[1]) !== "#") {
          target = { cx: pick[0], cy: pick[1] };
        }
      }
      if (!target) {
        const pc = playerCellFromPixel();
        if (inBounds(pc.cx, pc.cy) && baseAt(pc.cx, pc.cy) !== "#") target = pc;
      }
      if (target) {
        s.bossAttacks.push({ cx: target.cx, cy: target.cy, t: 0, warn: cfg.warn, active: cfg.active });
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
          hitPlayer("BURNED BY FURNACE HEART!");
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
    const gained = addScore(def.score);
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

  function endingMessage() {
    const crew = s.totals.workers;
    return `FURNACE HEART OFFLINE! Sparky frees ${crew} trapped worker${crew === 1 ? "" : "s"} and restores the Brassworks.`;
  }

  function levelClear() {
    if (s.mode !== "playing") return;
    const cfg = currentLevel();
    const bonus = cfg.clearBonus;
    s.clearBonusEarned = bonus;
    addScore(bonus);
    if (s.level >= s.levels) {
      s.mode = "won";
      s.phase = "clear";
      s.message = endingMessage();
      return;
    }
    s.phase = "clear";
    s.phaseTimer = CLEAR_TIME;
    s.message = `${cfg.name.toUpperCase()} CLEAR`;
  }

  function checkExit() {
    const p = s.player;
    if (p.prog < 1) return;
    if (p.cx !== s.exit.x || p.cy !== s.exit.y) return;
    if (!s.exitOpen) {
      if (s.exitFlashCd <= 0) {
        setFlash("SEALED - SHUT DOWN THE FURNACE HEART!", 1.2);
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
      return;
    }
    if (s.mode === "won" || s.mode === "over") return;

    if (s.phase === "intro") {
      s.phaseTimer -= step;
      updateFloaters(step);
      if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
      if (s.phaseTimer <= 0) {
        s.phase = "play";
        s.phaseTimer = 0;
      }
      return;
    }
    if (s.phase === "clear") {
      s.phaseTimer -= step;
      updateParticles(step);
      updateFloaters(step);
      updateFreed(step);
      updateBlasts(step);
      if (s.phaseTimer <= 0) {
        startLevel(s.level + 1);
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
        baseAt(c.cx, c.cy) !== "#" &&
        objAt(c.cx, c.cy) === null &&
        !chargeAt(c.cx, c.cy) &&
        !botAt(c.cx, c.cy)
      ) {
        s.charges.push({ cx: c.cx, cy: c.cy, fuse: CHARGE_FUSE, maxFuse: CHARGE_FUSE });
        s.placeCd = CHARGE_COOLDOWN;
        burstCell(c.cx, c.cy, "#ffdd55", 3, 20);
      }
    }

    updateCharges(step);
    if (s.mode !== "playing") return;

    updateBelts(step);
    if (s.mode !== "playing") return;

    updateBots(step);
    updateShots(step);
    if (s.mode !== "playing") return;

    updateBoss(step);
    if (s.mode !== "playing") return;

    updatePickups(step);
    updateCoins(step);
    updateFreed(step);
    checkHazards();
    if (s.mode !== "playing") return;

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
    if (p.invuln > 0 && Math.floor(s.clock * 18) % 2 === 0) return;
    const moving = p.prog < 1;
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
      // shield pips around the rim
      for (let i = 0; i < b.shield; i += 1) {
        fr(ctx, cx - 12 + i * 12, y - 5, 7, 3, "#5ad1ff");
      }
    }

    // boss HP bar floating above
    const bx = x + 2;
    const by = y - 12;
    fr(ctx, bx, by, w - 4, 5, "#1a0f10");
    const hpW = Math.round(((w - 8) * b.hp) / b.maxHp);
    for (let i = 0; i < hpW; i += 3) {
      fr(ctx, bx + 2 + i, by + 2, Math.min(3, hpW - i), 2, b.exposed ? "#ffe27a" : "#ff5a2a");
    }
    // shield pips bar
    if (!b.exposed) {
      for (let i = 0; i < b.maxShield; i += 1) {
        fr(ctx, bx + 2 + i * 8, by + 6, 6, 2, i < b.shield ? "#5ad1ff" : "#3a2a2a");
      }
    } else {
      fr(ctx, bx + 2, by + 6, w - 8, 2, "rgba(255,226,122,0.5)");
      void cfg;
    }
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

    // Wing name / status
    const title = cfg.name.toUpperCase();
    txt(ctx, title, 42, 3, pal.hudText, 8, "left", true);
    let status = `CRATES ${s.cratesCleared}/${s.cratesTotal}`;
    if (s.boss) {
      const b = s.boss;
      if (b.dead) status = "CORE OFFLINE - EXIT OPEN";
      else if (b.exposed) status = `CORE ${b.hp}/${b.maxHp} EXPOSED ${Math.ceil(b.exposeTimer)}s`;
      else status = `CORE ${b.hp}/${b.maxHp} SHIELD ${b.shield}/${b.maxShield}`;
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
    if (s.phase !== "intro" && s.phase !== "clear") return;
    const clearing = s.phase === "clear";
    const x = 24;
    const y = 68;
    const w = 272;
    const h = 106;
    ctx.globalAlpha = 0.93;
    fr(ctx, x, y, w, h, "#070b10");
    ctx.globalAlpha = 1;
    fr(ctx, x, y, w, 2, clearing ? pal.exitFrameHi : pal.accent);
    fr(ctx, x, y + h - 2, w, 2, clearing ? pal.exitFrameHi : pal.accent);
    fr(ctx, x, y, 2, h, clearing ? pal.exitFrameHi : pal.accent);
    fr(ctx, x + w - 2, y, 2, h, clearing ? pal.exitFrameHi : pal.accent);

    if (clearing) {
      txt(ctx, "WING CLEAR", W / 2, y + 9, pal.exitFrameHi, 8, "center", true);
      txt(ctx, cfg.name.toUpperCase(), W / 2, y + 22, pal.hudText, 16, "center", true);
      txt(ctx, `+${s.clearBonusEarned} CLEAR BONUS`, W / 2, y + 47, pal.accent, 10, "center", true);
      txt(
        ctx,
        `CREW RESCUED THIS WING ${s.levelWorkersFreed}/${s.cagesTotal}  -  TOTAL ${s.totals.workers}`,
        W / 2,
        y + 63,
        pal.hudText,
        8,
        "center",
        true
      );
      const next = LEVELS[s.level] ? LEVELS[s.level].name.toUpperCase() : "";
      if (next) txt(ctx, `NEXT WING: ${next}`, W / 2, y + 80, pal.hudDim, 8, "center", true);
      else txt(ctx, "BRASSWORKS RESTORED", W / 2, y + 80, pal.hudDim, 8, "center", true);
      return;
    }

    txt(ctx, cfg.kicker, W / 2, y + 9, pal.accent, 8, "center", true);
    txt(ctx, cfg.name.toUpperCase(), W / 2, y + 22, pal.hudText, 16, "center", true);
    const lines = cfg.introLines || [];
    for (let i = 0; i < lines.length; i += 1) {
      txt(ctx, lines[i], W / 2, y + 50 + i * 11, pal.hudText, 8, "center", true);
    }
    txt(ctx, "D-PAD  MOVE      A  PLACE CHARGE", W / 2, y + 86, pal.accent, 8, "center", true);
  }

  function drawEnding(ctx, pal) {
    if (s.mode !== "won") return;
    ctx.globalAlpha = 0.88;
    fr(ctx, 0, 24, W, H - 24, "#05080c");
    ctx.globalAlpha = 1;
    const x = 16;
    const y = 36;
    const w = 288;
    const h = 184;
    fr(ctx, x, y, w, h, "#0b1118");
    fr(ctx, x, y, w, 2, pal.exitFrameHi);
    fr(ctx, x, y + h - 2, w, 2, pal.exitFrameHi);
    fr(ctx, x, y, 2, h, pal.exitFrameHi);
    fr(ctx, x + w - 2, y, 2, h, pal.exitFrameHi);

    txt(ctx, "BRASSWORKS RESTORED!", W / 2, y + 10, pal.exitFrameHi, 15, "center", true);
    txt(ctx, "FURNACE HEART OFFLINE", W / 2, y + 30, pal.accent, 8, "center", true);
    txt(ctx, "The runaway core cools to a dull ember.", W / 2, y + 46, pal.hudText, 8, "center", true);
    txt(ctx, "Sparky leads the freed crew up the lift as the", W / 2, y + 57, pal.hudText, 8, "center", true);
    txt(ctx, "Brassworks lights flicker warmly back to life.", W / 2, y + 68, pal.hudText, 8, "center", true);

    txt(
      ctx,
      `SCORE ${String(Math.floor(s.score)).padStart(7, "0")}   CREW ${s.totals.workers}   TIME ${Math.floor(s.time)}s`,
      W / 2,
      y + 92,
      pal.accent,
      9,
      "center",
      true
    );
    txt(
      ctx,
      `CRATES ${s.totals.crates}   SENTRIES ${s.totals.bots}   POWER-UPS ${s.totals.pickups}`,
      W / 2,
      y + 106,
      pal.hudDim,
      8,
      "center",
      true
    );

    // Celebratory Sparky + freed worker pixel vignette
    drawSparkySprite(ctx, 54, y + 144, 2, 1, 0, { bob: Math.floor(s.clock * 2) % 2, blink: false });
    const wx = 262;
    const wy = y + 144;
    fr(ctx, wx - 9, wy - 10, 18, 5, "#3a6ba8");
    fr(ctx, wx - 7, wy - 5, 14, 11, "#ffd9ad");
    fr(ctx, wx - 4, wy - 2, 3, 3, "#2a1d14");
    fr(ctx, wx + 2, wy - 2, 3, 3, "#2a1d14");
    fr(ctx, wx - 3, wy + 4, 6, 2, "#8a3b2a");
    fr(ctx, wx - 11, wy + 6, 22, 8, "#4a7a54");
    const wave = Math.floor(s.clock * 8) % 2 === 0;
    fr(ctx, wx + 10, wy - (wave ? 4 : 0), 4, 9, "#ffd9ad");

    txt(ctx, "THANK YOU FOR PLAYING", W / 2, y + h - 16, pal.hudDim, 8, "center", true);
  }

  function drawGameOver(ctx, pal, cfg) {
    if (s.mode !== "over") return;
    ctx.globalAlpha = 0.86;
    fr(ctx, 0, 24, W, H - 24, "#12070a");
    ctx.globalAlpha = 1;
    const x = 26;
    const y = 54;
    const w = 268;
    const h = 140;
    fr(ctx, x, y, w, h, "#160d10");
    fr(ctx, x, y, w, 2, pal.exitLocked);
    fr(ctx, x, y + h - 2, w, 2, pal.exitLocked);
    fr(ctx, x, y, 2, h, pal.exitLocked);
    fr(ctx, x + w - 2, y, 2, h, pal.exitLocked);

    txt(ctx, "SPARKY SCRAPPED!", W / 2, y + 12, "#ff8475", 15, "center", true);
    txt(ctx, "The Brassworks stays sealed... for now.", W / 2, y + 34, pal.hudText, 8, "center", true);
    txt(ctx, "TIP: back off blast rays, watch hazard warnings,", W / 2, y + 50, pal.hudDim, 8, "center", true);
    txt(ctx, "and grab Shield or Speed Boots from crates.", W / 2, y + 61, pal.hudDim, 8, "center", true);
    txt(
      ctx,
      `WING ${s.level}/${s.levels}   SCORE ${String(Math.floor(s.score)).padStart(7, "0")}   CREW ${s.totals.workers}`,
      W / 2,
      y + 84,
      pal.accent,
      9,
      "center",
      true
    );
    const blink = Math.floor(s.clock * 3) % 2 === 0;
    txt(ctx, "PRESS A / START TO RETRY", W / 2, y + 110, blink ? pal.exitFrameHi : pal.hudDim, 9, "center", true);
    void cfg;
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
    txt(ctx, "LDL-017", 8, 6, "#5ba2a4", 7, "left", true);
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
      txt(ctx, TITLE_STORY[i], W / 2, 135 + i * 10, "#cfe0e3", 8, "center", true);
    }

    // Controls box
    fr(ctx, 30, 168, 260, 26, "#0a1218");
    fr(ctx, 30, 168, 260, 1, "#2b5e62");
    fr(ctx, 30, 193, 260, 1, "#2b5e62");
    txt(ctx, "D-PAD  MOVE      A  PLACE CHARGE", W / 2, 171, "#ffe27a", 9, "center", true);
    txt(ctx, "3 WINGS  ·  6 POWER-UPS  ·  3 LIVES", W / 2, 182, "#7fe3d4", 7, "center", true);

    // Press start prompt (blinking box, text always readable)
    const on = Math.floor(t * 2.2) % 2 === 0;
    fr(ctx, 82, 200, 156, 20, on ? "#ffc247" : "#2a2012");
    fr(ctx, 82, 200, 156, 2, "#fff2b8");
    fr(ctx, 82, 218, 156, 2, "#7a4d16");
    fr(ctx, 82, 200, 2, 20, "#fff2b8");
    fr(ctx, 236, 200, 2, 20, "#7a4d16");
    txt(ctx, "PRESS A / START", W / 2, 205, on ? "#241308" : "#ffc247", 11, "center", true);

    txt(ctx, "LDL-017  ·  DEMOLITION UNIT SPARKY  ·  THE BRASSWORKS", W / 2, 226, "#5b7f83", 7, "center", true);
  }

  function render(ctx) {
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
    if (cfg.id === "furnace" && s.boss && !s.boss.dead) {
      const g = 0.16 + Math.abs(Math.sin(s.clock * 3)) * 0.12;
      ctx.globalAlpha = g;
      fr(ctx, 0, 24, W, H - 24, "#ff5a2a");
      ctx.globalAlpha = 1;
    }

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
        if (DIR_VEC[b]) {
          drawBelt(ctx, x, y, b, pal);
        } else if (b === "s" || b === "f" || b === "p") {
          drawFloor(ctx, x, y, c, r, pal);
          drawHazard(ctx, x, y, c, r, b, pal);
        } else {
          drawFloor(ctx, x, y, c, r, pal);
        }
        const o = objAt(c, r);
        if (o === "crate") drawCrate(ctx, x, y, pal);
        else if (o === "cage") drawCage(ctx, x, y);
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
    if (s.mode !== "title" && s.player) drawPlayer(ctx, pal);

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

    // HUD / hints
    drawHud(ctx, pal, cfg);
    drawFooterHint(ctx, pal, cfg);
    drawToast(ctx);

    // Banners and endings
    drawBanner(ctx, pal, cfg);
    drawEnding(ctx, pal);
    drawGameOver(ctx, pal, cfg);

    drawHazardFloaters(ctx);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.globalAlpha = 1;
  }

  // ---------- State ----------

  function getLabel() {
    if (s.mode === "title") return "BRASSWORKS ON LOCKDOWN";
    if (s.mode === "won") return "BRASSWORKS RESTORED";
    if (s.mode === "over") return "SPARKY SCRAPPED";
    const cfg = currentLevel();
    if (s.boss) {
      const b = s.boss;
      if (b.dead) return "CORE OFFLINE - EXIT OPEN";
      if (b.exposed) return `CORE ${b.hp}/${b.maxHp} EXPOSED`;
      return `CORE ${b.hp}/${b.maxHp} SHIELD ${b.shield}/${b.maxShield}`;
    }
    return `${cfg.short} CRATES ${s.cratesCleared}/${s.cratesTotal} CREW ${s.levelWorkersFreed}/${s.cagesTotal}`;
  }

  function getState() {
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: s.level,
      levels: s.levels,
      lives: s.lives,
      time: Math.floor(s.time),
      label: getLabel(),
      message: s.message || "",
    };
  }

  reset(seed);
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
    render(ctx) {
      render(ctx);
    },
    getState() {
      return getState();
    },
  };
}
