// LDL-020 Iron Outpost
// Top-down arena defense. Commander Vega protects generator Kestrel-9
// from the Rustclaw Legion across three escalating assaults.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 15;
const ROWS = 11;
const TILE = 20;
const PLAY_X = 10;
const PLAY_Y = 20;
const PLAY_W = COLS * TILE;
const PLAY_H = ROWS * TILE;
const PLAYER_STEP = 0.115;
const BASE_FIRE_CD = 0.34;
const RAPID_FIRE_CD = 0.13;
const PLAYER_SHELL_SPEED = 230;
const GEN_MAX_HP = 100;
const BOSS_MAX_HP = 26;
const LEVEL_COUNT = 3;

const DIR_VECS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

const DEFAULT_SPAWNS = [
  [1, 0],
  [7, 0],
  [13, 0],
];

const PICKUP_KINDS = ["armor", "rapid", "pierce", "repair", "shield", "x2"];

const PICKUP_META = {
  armor: { color: "#9fb7c9", label: "ARMOR PLATE" },
  rapid: { color: "#ffcf5a", label: "RAPID FIRE" },
  pierce: { color: "#66f0ff", label: "PIERCING SHELL" },
  repair: { color: "#6df08a", label: "REPAIR KIT" },
  shield: { color: "#5fd7ff", label: "SHIELD" },
  x2: { color: "#ff7ad9", label: "SCORE x2" },
};

const ENEMY_LABEL = {
  scout: "SCOUT",
  artillery: "ARTILLERY",
  heavy: "HEAVY",
  kamikaze: "KAMIKAZE",
};

const LEVELS = [
  {
    name: "OUTER BUNKERS",
    intro: "Rustclaw scout tanks probe the bunker line. Hold the approaches and keep Kestrel-9 online.",
    clearLine: "The outer bunker line holds. Kestrel-9 still hums with power.",
    total: 8,
    maxActive: 2,
    spawnInterval: 1.15,
    script: ["scout", "scout", "scout", "scout", "scout", "scout", "scout", "scout"],
    spawnPoints: DEFAULT_SPAWNS,
    playerSpawn: [7, 8],
    mines: [],
    ambientLaser: null,
    ambientMortar: null,
    map: [
      "...............",
      "..BB.......BB..",
      "...............",
      ".S.BB.....BB.S.",
      "...............",
      "..BB.CB.BB.BB..",
      "...............",
      "....B.....B....",
      "..B.......C.B..",
      "....B.....B....",
      "......GGG......",
    ],
    palette: {
      bg: "#070b0e",
      frame: "#46586e",
      floorA: "#242c26",
      floorB: "#2b352d",
      floorLine: "#1a211d",
      floorMark: "#313d33",
      brickDark: "#5a2c17",
      brickMid: "#7a3f22",
      brickLight: "#b56b3a",
      brickTop: "#d68a4e",
      steelDark: "#28323f",
      steelMid: "#3e4c60",
      steelLight: "#6e829c",
      steelCore: "#52647a",
      crateDark: "#6e4d19",
      crateMid: "#b8862f",
      crateLight: "#ffd166",
      fuelDark: "#1a4a47",
      fuelMid: "#2f7f7a",
      fuelLight: "#6fe0d0",
      accent: "#ffcf5a",
      danger: "#ff5a4d",
    },
  },
  {
    name: "SUPPLY YARD",
    intro: "Artillery and kamikaze tanks strike from the yard. Shell fuel cells to refuel Kestrel-9; watch for mines.",
    clearLine: "Supply yard secured. Fuel lines are stable and the Legion is falling back.",
    total: 10,
    maxActive: 3,
    spawnInterval: 1.2,
    script: ["scout", "artillery", "scout", "kamikaze", "artillery", "scout", "kamikaze", "artillery", "scout", "kamikaze"],
    spawnPoints: DEFAULT_SPAWNS,
    playerSpawn: [7, 8],
    mines: [
      [4, 2],
      [10, 2],
      [7, 5],
    ],
    ambientLaser: null,
    ambientMortar: null,
    map: [
      "...............",
      "..BB..F...BB...",
      "...............",
      ".CC..B...B..FF.",
      "....B...B......",
      "..BB.......BB..",
      ".....C.....C...",
      ".S.BB.....BB.S.",
      "...............",
      "..FF.......BB..",
      "......GGG......",
    ],
    palette: {
      bg: "#080d10",
      frame: "#5c6a55",
      floorA: "#2d3330",
      floorB: "#373e39",
      floorLine: "#1d2320",
      floorMark: "#4a554a",
      brickDark: "#5e261f",
      brickMid: "#8a3d32",
      brickLight: "#c9694f",
      brickTop: "#e58d72",
      steelDark: "#2c343c",
      steelMid: "#4a5560",
      steelLight: "#8ca0ad",
      steelCore: "#64717d",
      crateDark: "#6e4d19",
      crateMid: "#b8862f",
      crateLight: "#ffd166",
      fuelDark: "#143d3b",
      fuelMid: "#2f7f7a",
      fuelLight: "#6fe0d0",
      accent: "#ffb347",
      danger: "#ff5a4d",
    },
  },
  {
    name: "CORE BASTION",
    intro: "The Rustclaw Colossus guards the core. Shoot its glowing weak vent, dodge lasers and mortar fire.",
    clearLine: "The Colossus is scrap. Kestrel-9's core burns steady and the outpost stands.",
    total: 9,
    maxActive: 4,
    spawnInterval: 2.4,
    script: ["boss", "scout", "artillery", "heavy", "kamikaze", "scout", "heavy", "artillery", "kamikaze"],
    spawnPoints: DEFAULT_SPAWNS,
    playerSpawn: [7, 8],
    mines: [
      [4, 5],
      [10, 5],
    ],
    ambientLaser: { first: 3.4, interval: 4.2 },
    ambientMortar: { first: 4.4, interval: 5.8, damage: 5 },
    map: [
      "...............",
      ".S..B.....B..S.",
      "..B.........B..",
      ".....S...S.....",
      "..C.B.....B.C..",
      "...............",
      "..BB.......BB..",
      ".....B...B.....",
      "..C..B...B..C..",
      "....S.....S....",
      "......GGG......",
    ],
    palette: {
      bg: "#06050c",
      frame: "#5b4a72",
      floorA: "#1b1928",
      floorB: "#242134",
      floorLine: "#100f18",
      floorMark: "#3a2f52",
      brickDark: "#392548",
      brickMid: "#5a3d6e",
      brickLight: "#8f68ab",
      brickTop: "#b08bcc",
      steelDark: "#222536",
      steelMid: "#3a3f52",
      steelLight: "#7c86a8",
      steelCore: "#505875",
      crateDark: "#6f4228",
      crateMid: "#b97a3f",
      crateLight: "#f2b066",
      fuelDark: "#4a1c42",
      fuelMid: "#7a2f6a",
      fuelLight: "#ff7ad9",
      accent: "#ff6fd8",
      danger: "#ff5a4d",
    },
  },
];

// Tiny original 5x7 pixel glyphs for the title logo.
const LOGO_GLYPHS = {
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  N: ["#...#", "##..#", "#.#.#", "#.#.#", "#..##", "#...#", "#...#"],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
};

function dirFromVec(dx, dy) {
  if (dx < 0) return 2;
  if (dx > 0) return 3;
  if (dy < 0) return 0;
  return 1;
}

function cellCenter(cx, cy) {
  return {
    x: PLAY_X + cx * TILE + TILE / 2,
    y: PLAY_Y + cy * TILE + TILE / 2,
  };
}

function genCenter() {
  return { x: PLAY_X + 7.5 * TILE, y: PLAY_Y + 10 * TILE + 8 };
}

function isDestructible(tile) {
  return tile === "B" || tile === "C" || tile === "F";
}

function wrapLines(str, maxChars) {
  const words = String(str || "").split(" ");
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > maxChars && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    seed,
    rng: createRng(seed),
    mode: "title",
    message: "",
    score: 0,
    lives: 3,
    armor: 0,
    levelIndex: 0,
    levelName: LEVELS[0].name,
    time: 0,
    titleTime: 0,
    phase: "intro",
    phaseTimer: 0,
    clearBonus: 0,
    kills: 0,
    defeated: 0,
    spawned: 0,
    scriptIdx: 0,
    spawnPointIdx: 0,
    spawnTimer: 0,
    genHp: GEN_MAX_HP,
    genFlash: 0,
    tiles: [],
    player: null,
    enemies: [],
    shells: [],
    particles: [],
    pickups: [],
    mines: [],
    strikes: [],
    lasers: [],
    boss: null,
    bossDefeated: false,
    dropCounter: 0,
    nextId: 1,
    flash: 0,
    flashText: "",
    rapidTimer: 0,
    pierceTimer: 0,
    shieldTimer: 0,
    x2Timer: 0,
    laserTimer: 0,
    mortarTimer: 0,
  };

  function clearTransient() {
    s.enemies = [];
    s.shells = [];
    s.particles = [];
    s.pickups = [];
    s.mines = [];
    s.strikes = [];
    s.lasers = [];
    s.boss = null;
    s.bossDefeated = false;
    s.flash = 0;
    s.flashText = "";
    s.rapidTimer = 0;
    s.pierceTimer = 0;
    s.shieldTimer = 0;
    s.x2Timer = 0;
    s.genFlash = 0;
  }

  function enterTitle() {
    clearTransient();
    s.mode = "title";
    s.message = "";
    s.score = 0;
    s.lives = 3;
    s.armor = 0;
    s.levelIndex = 0;
    s.levelName = LEVELS[0].name;
    s.time = 0;
    s.titleTime = 0;
    s.phase = "intro";
    s.phaseTimer = 0;
    s.clearBonus = 0;
    s.kills = 0;
    s.defeated = 0;
    s.spawned = 0;
    s.scriptIdx = 0;
    s.spawnPointIdx = 0;
    s.spawnTimer = 0;
    s.genHp = GEN_MAX_HP;
    s.tiles = [];
    s.player = null;
    s.dropCounter = 0;
    s.nextId = 1;
  }

  function reset(newSeed = 1, options = {}) {
    s.seed = newSeed;
    s.rng = createRng(newSeed);
    if (options && options.skipTitle === true) {
      beginRun();
    } else {
      enterTitle();
    }
  }

  function startRun() {
    s.rng = createRng(s.seed);
    beginRun();
  }

  function beginRun() {
    clearTransient();
    s.mode = "playing";
    s.message = "";
    s.score = 0;
    s.lives = 3;
    s.armor = 0;
    s.time = 0;
    s.levelIndex = 0;
    s.kills = 0;
    s.defeated = 0;
    s.spawned = 0;
    s.scriptIdx = 0;
    s.spawnPointIdx = 0;
    s.dropCounter = 0;
    s.nextId = 1;
    loadLevel(0);
  }

  function loadLevel(idx) {
    const lv = LEVELS[idx];
    s.levelIndex = idx;
    s.levelName = lv.name;
    s.tiles = lv.map.map((row) => row.split(""));
    s.enemies = [];
    s.shells = [];
    s.pickups = [];
    s.strikes = [];
    s.lasers = [];
    s.particles = [];
    s.boss = null;
    s.bossDefeated = false;
    s.phase = "intro";
    s.phaseTimer = 1.8;
    s.clearBonus = 0;
    s.kills = 0;
    s.defeated = 0;
    s.spawned = 0;
    s.scriptIdx = 0;
    s.spawnPointIdx = 0;
    s.spawnTimer = 0.35;
    s.genHp = GEN_MAX_HP;
    s.genFlash = 0;
    s.flash = 0;
    s.flashText = "";
    s.rapidTimer = 0;
    s.pierceTimer = 0;
    s.shieldTimer = 0;
    s.x2Timer = 0;
    s.laserTimer = lv.ambientLaser ? lv.ambientLaser.first : 0;
    s.mortarTimer = lv.ambientMortar ? lv.ambientMortar.first : 0;
    s.mines = [];
    for (const m of lv.mines || []) {
      const cx = m[0];
      const cy = m[1];
      if (s.tiles[cy] && s.tiles[cy][cx] === ".") {
        const c = cellCenter(cx, cy);
        s.mines.push({ cx, cy, x: c.x, y: c.y, armTimer: 0.55, dead: false });
      }
    }
    const ps = lv.playerSpawn || [7, 8];
    const c = cellCenter(ps[0], ps[1]);
    s.player = {
      cx: ps[0],
      cy: ps[1],
      tx: ps[0],
      ty: ps[1],
      prog: 1,
      px: c.x,
      py: c.y,
      dir: 0,
      invuln: 1.6,
      fireCd: 0,
      alive: true,
    };
  }

  // ---------- Helpers ----------

  function tileAt(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return "S";
    return s.tiles[cy] ? s.tiles[cy][cx] : "S";
  }

  function setFlash(text, t = 0.9) {
    s.flashText = text;
    s.flash = t;
  }

  function addScore(base) {
    return s.x2Timer > 0 ? base * 2 : base;
  }

  function burst(x, y, color, count = 8, speed = 70) {
    if (s.particles.length > 230) return;
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = speed * (0.3 + s.rng.next() * 0.8);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.25 + s.rng.next() * 0.35,
        maxLife: 0.6,
        color,
        size: s.rng.next() < 0.35 ? 3 : 2,
      });
    }
  }

  function playerCells() {
    const p = s.player;
    if (!p || !p.alive) return [];
    const cells = [[p.cx, p.cy]];
    if (p.prog < 1) cells.push([p.tx, p.ty]);
    return cells;
  }

  function enemyCells(e) {
    const cells = [[e.cx, e.cy]];
    if (e.prog < 1) cells.push([e.tx, e.ty]);
    return cells;
  }

  function canPlayerEnter(nx, ny) {
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return false;
    if (tileAt(nx, ny) !== ".") return false;
    for (const e of s.enemies) {
      if (!e.alive) continue;
      for (const [ex, ey] of enemyCells(e)) {
        if (ex === nx && ey === ny) return false;
      }
    }
    return true;
  }

  function canEnemyEnter(enemy, nx, ny) {
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return false;
    if (tileAt(nx, ny) !== ".") return false;
    const p = s.player;
    if (p && p.alive) {
      if ((p.cx === nx && p.cy === ny) || (p.prog < 1 && p.tx === nx && p.ty === ny)) return false;
    }
    for (const e of s.enemies) {
      if (!e.alive || e === enemy) continue;
      for (const [ex, ey] of enemyCells(e)) {
        if (ex === nx && ey === ny) return false;
      }
    }
    return true;
  }

  function activeCount() {
    let n = s.boss && s.boss.alive ? 1 : 0;
    for (const e of s.enemies) {
      if (e.alive) n++;
    }
    return n;
  }

  function nearGenerator(x, y, pad = 4) {
    return (
      x > PLAY_X + 6 * TILE - pad &&
      x < PLAY_X + 9 * TILE + pad &&
      y > PLAY_Y + 10 * TILE - 18 - pad &&
      y < PLAY_Y + PLAY_H + pad
    );
  }

  // ---------- Damage / state changes ----------

  function overGame(msg) {
    if (s.mode !== "playing") return;
    s.mode = "over";
    s.message = msg;
  }

  function finishRun() {
    if (s.mode !== "playing") return;
    const endBonus = s.lives * 100 + s.armor * 50;
    if (endBonus > 0) s.score += addScore(endBonus);
    s.mode = "won";
    s.message =
      "OUTPOST HELD! Cmdr. Vega destroys the Rustclaw Colossus and saves generator Kestrel-9. The Rustclaw Legion retreats.";
  }

  function damageGenerator(amount) {
    if (s.mode !== "playing" || s.phase !== "combat") return;
    s.genHp = Math.max(0, s.genHp - amount);
    s.genFlash = 0.24;
    const gx = PLAY_X + 7.5 * TILE;
    const gy = PLAY_Y + 9.8 * TILE;
    burst(gx, gy, "#ff5a4d", 6, 55);
    burst(gx, gy, "#49c6e5", 4, 45);
    setFlash("GENERATOR HIT!", 0.55);
    if (s.genHp <= 0) {
      burst(gx, gy - 8, "#ffb347", 20, 100);
      burst(gx, gy - 8, "#ff5a4d", 14, 80);
      overGame("GENERATOR DOWN — Kestrel-9 falls to the Rustclaw Legion.");
    }
  }

  function respawnPlayer() {
    const lv = LEVELS[s.levelIndex];
    const ps = lv.playerSpawn || [7, 8];
    const c = cellCenter(ps[0], ps[1]);
    const p = s.player;
    p.cx = ps[0];
    p.cy = ps[1];
    p.tx = ps[0];
    p.ty = ps[1];
    p.prog = 1;
    p.px = c.x;
    p.py = c.y;
    p.dir = 0;
    p.fireCd = 0;
    p.invuln = 2.2;
  }

  function damagePlayer() {
    const p = s.player;
    if (!p || !p.alive || s.mode !== "playing") return false;
    if (p.invuln > 0) return false;
    if (s.shieldTimer > 0) {
      p.invuln = 0.6;
      burst(p.px, p.py, "#5fd7ff", 9, 55);
      burst(p.px, p.py, "#ffffff", 4, 40);
      setFlash("SHIELD ABSORBED", 0.7);
      return true;
    }
    if (s.armor > 0) {
      s.armor -= 1;
      p.invuln = 1.2;
      burst(p.px, p.py, "#9fb7c9", 9, 55);
      setFlash("ARMOR PLATE BROKEN", 0.8);
      return true;
    }
    s.lives -= 1;
    p.invuln = 2.0;
    burst(p.px, p.py, "#7fd6b4", 10, 70);
    burst(p.px, p.py, "#ff5a4d", 8, 60);
    setFlash("TANK HIT!", 1.0);
    if (s.lives <= 0) {
      s.lives = 0;
      p.alive = false;
      burst(p.px, p.py, "#ffb347", 18, 95);
      overGame("TANK LOST — Cmdr. Vega's tank is destroyed defending Kestrel-9.");
      return true;
    }
    respawnPlayer();
    return true;
  }

  function breakTile(cx, cy, tile, owner) {
    s.tiles[cy][cx] = ".";
    const c = cellCenter(cx, cy);
    if (tile === "C") {
      burst(c.x, c.y, "#ffd166", 8, 65);
      burst(c.x, c.y, "#b8862f", 5, 50);
      if (owner === "player") {
        s.score += addScore(25);
        dropPickup(c.x, c.y);
        setFlash("SUPPLY CRATE — PICKUP DROPPED!", 0.8);
      }
    } else if (tile === "F") {
      burst(c.x, c.y, "#6fe0d0", 9, 70);
      burst(c.x, c.y, "#ffcf5a", 6, 55);
      if (owner === "player") {
        const healed = Math.min(GEN_MAX_HP - s.genHp, 8);
        s.genHp += healed;
        s.score += addScore(50);
        const g = genCenter();
        if (healed > 0) {
          burst(g.x, g.y - 8, "#6df08a", 8, 55);
          setFlash(`FUEL CELL REFUEL +${healed} GEN`, 0.9);
        } else {
          setFlash("FUEL CELL +50", 0.7);
        }
        if (s.rng.chance(0.3)) dropPickup(c.x, c.y);
      }
    } else {
      burst(c.x, c.y, "#c97a4a", 7, 60);
      burst(c.x, c.y, "#7a3f22", 4, 45);
    }
  }

  function dropPickup(x, y, kind) {
    if (s.pickups.length >= 9) return;
    const k = kind || s.rng.pick(PICKUP_KINDS);
    s.pickups.push({
      x: Math.max(PLAY_X + 10, Math.min(PLAY_X + PLAY_W - 10, x)),
      y: Math.max(PLAY_Y + 10, Math.min(PLAY_Y + PLAY_H - 10, y)),
      kind: k,
      age: 0,
      life: 15,
    });
  }

  function collectPickup(p) {
    const meta = PICKUP_META[p.kind];
    const pl = s.player;
    const px = pl ? pl.px : p.x;
    const py = pl ? pl.py : p.y;
    let msg = meta.label;
    if (p.kind === "armor") {
      s.armor = Math.min(3, s.armor + 1);
      msg = `ARMOR PLATE +1 (${s.armor}/3)`;
    } else if (p.kind === "rapid") {
      s.rapidTimer = Math.min(20, s.rapidTimer + 10);
      msg = "RAPID FIRE ONLINE";
    } else if (p.kind === "pierce") {
      s.pierceTimer = Math.min(20, s.pierceTimer + 10);
      msg = "PIERCING SHELL LOADED";
    } else if (p.kind === "repair") {
      const healed = Math.min(GEN_MAX_HP - s.genHp, 25);
      s.genHp += healed;
      msg = healed > 0 ? `REPAIR KIT +${healed} GEN` : "REPAIR KIT +200";
      if (healed === 0) s.score += addScore(200);
      if (healed > 0) {
        const g = genCenter();
        burst(g.x, g.y - 8, "#6df08a", 9, 55);
      }
    } else if (p.kind === "shield") {
      s.shieldTimer = Math.min(16, s.shieldTimer + 8);
      msg = "SHIELD ONLINE";
    } else if (p.kind === "x2") {
      s.x2Timer = Math.min(20, s.x2Timer + 10);
      msg = "SCORE x2 ACTIVE";
    }
    s.score += addScore(50);
    burst(px, py, meta.color, 9, 60);
    setFlash(msg, 0.9);
  }

  function maybeDrop(e) {
    s.dropCounter += 1;
    const chanceByKind =
      e.kind === "heavy" ? 0.62 : e.kind === "artillery" ? 0.5 : e.kind === "kamikaze" ? 0.32 : 0.28;
    const chance = chanceByKind + s.levelIndex * 0.05;
    if (s.dropCounter % 3 === 0 || s.rng.chance(chance)) {
      dropPickup(e.px, e.py);
    }
  }

  function killEnemy(e, credited) {
    if (!e.alive) return;
    e.alive = false;
    s.defeated += 1;
    const base = e.kind === "heavy" ? 400 : e.kind === "artillery" ? 300 : e.kind === "kamikaze" ? 250 : 200;
    burst(e.px, e.py, "#ffb347", 10, 80);
    burst(e.px, e.py, "#ff5a4d", 8, 60);
    burst(e.px, e.py, "#cfe0ef", 4, 45);
    if (credited) {
      s.kills += 1;
      const gained = addScore(base);
      s.score += gained;
      setFlash(`${ENEMY_LABEL[e.kind] || "TANK"} DESTROYED +${gained}`, 0.65);
      maybeDrop(e);
    }
    s.spawnTimer = Math.max(s.spawnTimer, 0.45);
  }

  function explodeKamikaze(e) {
    if (!e.alive) return;
    e.alive = false;
    s.defeated += 1;
    burst(e.px, e.py, "#ffb347", 14, 95);
    burst(e.px, e.py, "#ff5a4d", 10, 75);
    burst(e.px, e.py, "#fff3c4", 5, 50);
    setFlash("KAMIKAZE BLAST!", 0.75);
    if (nearGenerator(e.px, e.py, 8)) {
      damageGenerator(10);
      if (s.mode !== "playing") return;
    }
    const p = s.player;
    if (p && p.alive) {
      const dx = p.px - e.px;
      const dy = p.py - e.py;
      if (dx * dx + dy * dy < 24 * 24) {
        damagePlayer();
      }
    }
    s.spawnTimer = Math.max(s.spawnTimer, 0.45);
  }

  function hurtEnemy(e, dmg, credited) {
    if (!e.alive) return;
    e.hp -= dmg;
    e.flash = 0.14;
    if (e.hp <= 0) {
      killEnemy(e, credited);
    } else {
      burst(e.px, e.py, "#ffcf5a", 4, 45);
    }
  }

  function bossWeakPoint(b) {
    return {
      x: b.x + (b.weakSlot === 0 ? -11 : 11),
      y: b.y + 11,
    };
  }

  function killBoss() {
    const b = s.boss;
    if (!b || !b.alive) return;
    b.alive = false;
    s.bossDefeated = true;
    s.defeated += 1;
    s.kills += 1;
    const gained = addScore(1500);
    s.score += gained;
    burst(b.x, b.y, "#ffb347", 28, 120);
    burst(b.x, b.y, "#ff5a4d", 22, 100);
    burst(b.x, b.y, "#fff3c4", 12, 70);
    setFlash(`RUSTCLAW COLOSSUS DESTROYED +${gained}`, 1.4);
    dropPickup(b.x, b.y - 6, "repair");
    dropPickup(b.x - 16, b.y, "x2");
    dropPickup(b.x + 16, b.y, "shield");
    for (const sh of s.shells) {
      if (sh.owner !== "player") sh.dead = true;
    }
    s.spawnTimer = Math.max(s.spawnTimer, 0.8);
  }

  // ---------- Hazards ----------

  function spawnMortar(x, y, dmg = 6, warn = 1.15, radius = 18) {
    if (s.strikes.length >= 7) return;
    const tx = Math.max(PLAY_X + 8, Math.min(PLAY_X + PLAY_W - 8, x));
    const ty = Math.max(PLAY_Y + 8, Math.min(PLAY_Y + PLAY_H - 8, y));
    s.strikes.push({ x: tx, y: ty, timer: warn, maxTimer: warn, radius, dmg });
  }

  function explodeStrike(st) {
    burst(st.x, st.y, "#ffcf5a", 12, 85);
    burst(st.x, st.y, "#ff8a3d", 9, 60);
    burst(st.x, st.y, "#fff3c4", 4, 45);
    const p = s.player;
    if (p && p.alive) {
      const dx = p.px - st.x;
      const dy = p.py - st.y;
      const r = st.radius + 3;
      if (dx * dx + dy * dy < r * r) {
        damagePlayer();
        if (s.mode !== "playing") return;
      }
    }
    if (nearGenerator(st.x, st.y, 4)) {
      damageGenerator(st.dmg);
    }
  }

  function spawnLaser() {
    if (s.lasers.length >= 2) return;
    const axis = s.rng.chance(0.55) ? "h" : "v";
    const idx = axis === "h" ? s.rng.int(1, 8) : s.rng.int(1, 13);
    if (s.lasers.some((l) => l.axis === axis && l.idx === idx)) return;
    s.lasers.push({ axis, idx, phase: "warn", timer: 0.9, fireTime: 0.65 });
  }

  function explodeMine(m, byPlayer) {
    if (m.dead) return;
    m.dead = true;
    burst(m.x, m.y, "#ffcf5a", 12, 85);
    burst(m.x, m.y, "#ff5a4d", 9, 65);
    burst(m.x, m.y, "#3a3f4a", 5, 45);
    if (byPlayer) {
      s.score += addScore(25);
      setFlash("MINE CLEARED +25", 0.5);
    }
    // Blast hurts nearby Rustclaw tanks (except the player).
    for (const e of s.enemies) {
      if (!e.alive) continue;
      const dx = e.px - m.x;
      const dy = e.py - m.y;
      if (dx * dx + dy * dy < 26 * 26) {
        hurtEnemy(e, 1, byPlayer);
      }
    }
    if (s.boss && s.boss.alive) {
      const dx = s.boss.x - m.x;
      const dy = s.boss.y - m.y;
      if (dx * dx + dy * dy < 34 * 34) {
        s.boss.hp -= 1;
        s.boss.flash = 0.14;
        if (s.boss.hp <= 0) killBoss();
      }
    }
    const p = s.player;
    if (p && p.alive) {
      const dx = p.px - m.x;
      const dy = p.py - m.y;
      if (dx * dx + dy * dy < 19 * 19) {
        damagePlayer();
        if (s.mode !== "playing") return;
      }
    }
    if (nearGenerator(m.x, m.y, 8)) {
      damageGenerator(5);
    }
  }

  // ---------- Spawning ----------

  function spawnEnemyAt(kind, cx, cy) {
    if (tileAt(cx, cy) !== ".") return false;
    const p = s.player;
    if (p && p.alive) {
      if ((p.cx === cx && p.cy === cy) || (p.prog < 1 && p.tx === cx && p.ty === cy)) return false;
    }
    for (const e of s.enemies) {
      if (!e.alive) continue;
      if ((e.cx === cx && e.cy === cy) || (e.prog < 1 && e.tx === cx && e.ty === cy)) return false;
    }
    const c = cellCenter(cx, cy);
    const hp = kind === "heavy" ? 2 : kind === "artillery" ? 2 : 1;
    const speed = kind === "kamikaze" ? 0.12 : kind === "heavy" ? 0.23 : kind === "artillery" ? 0.25 : 0.16;
    s.enemies.push({
      id: s.nextId++,
      kind,
      cx,
      cy,
      tx: cx,
      ty: cy,
      prog: 1,
      px: c.x,
      py: c.y,
      dir: 1,
      hp,
      maxHp: hp,
      speed,
      fireCd: kind === "artillery" ? 1.2 + s.rng.next() * 0.5 : kind === "kamikaze" ? 99 : 0.9 + s.rng.next() * 0.7,
      thinkCd: 0.18 + s.rng.next() * 0.18,
      alive: true,
      flash: 0,
      shieldFlash: 0,
    });
    burst(c.x, c.y, "#ff8a3d", 4, 40);
    return true;
  }

  function spawnBoss() {
    const b = {
      alive: true,
      hp: BOSS_MAX_HP,
      maxHp: BOSS_MAX_HP,
      x: PLAY_X + PLAY_W / 2,
      y: PLAY_Y + 44,
      baseY: PLAY_Y + 44,
      vx: 36,
      weakSlot: 0,
      weakTimer: 2.2,
      cannonCd: 1.6,
      mortarCd: 3.2,
      flash: 0,
      pulse: 0,
      phase2: false,
    };
    s.boss = b;
    s.spawnTimer = LEVELS[s.levelIndex].spawnInterval;
    setFlash("RUSTCLAW COLOSSUS!", 1.3);
    burst(b.x, b.y, "#ff8a3d", 16, 90);
  }

  function spawnNext() {
    const lv = LEVELS[s.levelIndex];
    if (s.scriptIdx >= lv.script.length) return false;
    const kind = lv.script[s.scriptIdx];
    if (kind === "boss") {
      if (!s.boss && !s.bossDefeated) spawnBoss();
      s.scriptIdx += 1;
      s.spawned += 1;
      s.spawnPointIdx += 1;
      return true;
    }
    const pts = lv.spawnPoints || DEFAULT_SPAWNS;
    for (let t = 0; t < pts.length; t++) {
      const pt = pts[(s.spawnPointIdx + t) % pts.length];
      if (!spawnEnemyAt(kind, pt[0], pt[1])) continue;
      s.spawnPointIdx = (s.spawnPointIdx + t + 1) % pts.length;
      s.scriptIdx += 1;
      s.spawned += 1;
      return true;
    }
    return false;
  }

  // ---------- Player ----------

  function firePlayerShell(p) {
    const d = DIR_VECS[p.dir];
    const mx = p.px + d[0] * 11;
    const my = p.py + d[1] * 11;
    const piercing = s.pierceTimer > 0;
    s.shells.push({
      x: mx,
      y: my,
      vx: d[0] * PLAYER_SHELL_SPEED,
      vy: d[1] * PLAYER_SHELL_SPEED,
      owner: "player",
      dmg: 1,
      pierce: piercing ? 2 : 0,
      hits: [],
      heavy: false,
      dead: false,
    });
    burst(mx, my, piercing ? "#66f0ff" : "#ffe27a", 3, 28);
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    if (!p || !p.alive) return;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);

    if (p.prog < 1) {
      p.prog += dt / PLAYER_STEP;
      if (p.prog >= 1) {
        p.prog = 1;
        p.cx = p.tx;
        p.cy = p.ty;
      }
    }

    if (p.prog >= 1) {
      const ax = input && typeof input.axisX === "function" ? input.axisX() : 0;
      const ay = input && typeof input.axisY === "function" ? input.axisY() : 0;
      let dx = 0;
      let dy = 0;
      if (ax !== 0) dx = ax > 0 ? 1 : -1;
      else if (ay !== 0) dy = ay > 0 ? 1 : -1;
      if (dx !== 0 || dy !== 0) {
        p.dir = dirFromVec(dx, dy);
        const nx = p.cx + dx;
        const ny = p.cy + dy;
        if (canPlayerEnter(nx, ny)) {
          p.tx = nx;
          p.ty = ny;
          p.prog = 0;
        }
      }
      const fireHeld =
        input && typeof input.down === "function" && input.down(BUTTON_BITS.A);
      const fireHit =
        input && typeof input.hit === "function" && input.hit(BUTTON_BITS.A);
      if ((fireHeld || fireHit) && p.fireCd <= 0) {
        p.fireCd = s.rapidTimer > 0 ? RAPID_FIRE_CD : BASE_FIRE_CD;
        firePlayerShell(p);
      }
    }

    if (p.prog < 1) {
      const a = cellCenter(p.cx, p.cy);
      const b = cellCenter(p.tx, p.ty);
      const t = Math.max(0, Math.min(1, p.prog));
      p.px = a.x + (b.x - a.x) * t;
      p.py = a.y + (b.y - a.y) * t;
    } else {
      const c = cellCenter(p.cx, p.cy);
      p.px = c.x;
      p.py = c.y;
    }
  }

  // ---------- Enemy behavior ----------

  function generatorDirs(e) {
    if (e.cy < 9) {
      if (e.cx < 4) {
        return [
          [1, 0],
          [0, 1],
          [0, -1],
          [-1, 0],
        ];
      }
      if (e.cx > 10) {
        return [
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 0],
        ];
      }
      const toward = e.cx < 7 ? [1, 0] : e.cx > 7 ? [-1, 0] : null;
      const dirs = [[0, 1]];
      if (toward) dirs.push(toward, [-toward[0], 0]);
      else dirs.push([1, 0], [-1, 0]);
      dirs.push([0, -1]);
      return dirs;
    }
    const toward = e.cx < 7 ? [1, 0] : e.cx > 7 ? [-1, 0] : null;
    if (toward) return [toward, [0, 1], [0, -1], [-toward[0], 0]];
    return [
      [0, 1],
      [1, 0],
      [-1, 0],
      [0, -1],
    ];
  }

  function tryMoveDir(e, dx, dy) {
    if (dx === 0 && dy === 0) return false;
    if (!canEnemyEnter(e, e.cx + dx, e.cy + dy)) return false;
    e.dir = dirFromVec(dx, dy);
    e.tx = e.cx + dx;
    e.ty = e.cy + dy;
    e.prog = 0;
    e.thinkCd = 0;
    return true;
  }

  function fireEnemyShell(e, dir, override) {
    const o = override || {};
    const d = DIR_VECS[dir];
    const speed = o.speed || (e.kind === "heavy" ? 95 : 114);
    const dmg = o.dmg || (e.kind === "heavy" ? 11 : 8);
    const heavy = o.heavy !== undefined ? o.heavy : e.kind === "heavy";
    const mx = e.px + d[0] * 11;
    const my = e.py + d[1] * 11;
    s.shells.push({
      x: mx,
      y: my,
      vx: d[0] * speed,
      vy: d[1] * speed,
      owner: "enemy",
      dmg,
      pierce: 0,
      hits: [],
      heavy,
      dead: false,
    });
    burst(mx, my, "#ff8a3d", 3, 28);
  }

  function fireBossShell(b, target, speed) {
    let dx = target.x - b.x;
    let dy = target.y - b.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    dx /= len;
    dy /= len;
    const ox = b.x + dx * 20;
    const oy = b.y + dy * 12;
    s.shells.push({
      x: ox,
      y: oy,
      vx: dx * speed,
      vy: dy * speed,
      owner: "enemy",
      dmg: 10,
      pierce: 0,
      hits: [],
      heavy: true,
      dead: false,
    });
    burst(ox, oy, "#ff8a3d", 4, 40);
  }

  function decideLine(e) {
    const p = s.player;
    if (e.cy === 9 && e.cx >= 6 && e.cx <= 8) {
      e.dir = 1;
      if (e.fireCd <= 0) {
        fireEnemyShell(e, 1);
        e.fireCd = (e.kind === "heavy" ? 1.7 : 1.25) + s.rng.next() * 0.5;
      }
      e.thinkCd = 0.16;
      return;
    }

    if (e.fireCd <= 0) {
      if (p && p.alive) {
        const dx = p.cx - e.cx;
        const dy = p.cy - e.cy;
        if ((dx === 0 || dy === 0) && Math.abs(dx) + Math.abs(dy) <= 8 && s.rng.chance(0.35)) {
          e.dir = dx === 0 ? (dy > 0 ? 1 : 0) : dx > 0 ? 3 : 2;
          fireEnemyShell(e, e.dir);
          e.fireCd = (e.kind === "heavy" ? 2.0 : 1.5) + s.rng.next() * 0.6;
          e.thinkCd = 0.24;
          return;
        }
      }
      if (e.cx >= 6 && e.cx <= 8 && e.cy >= 3 && e.cy < 9 && s.rng.chance(0.45)) {
        e.dir = 1;
        fireEnemyShell(e, 1);
        e.fireCd = (e.kind === "heavy" ? 1.9 : 1.25) + s.rng.next() * 0.5;
        e.thinkCd = 0.22;
        return;
      }
    }

    const dirs = generatorDirs(e);
    for (const [dx, dy] of dirs) {
      if (tryMoveDir(e, dx, dy)) return;
    }

    if (e.fireCd <= 0) {
      for (const [dx, dy] of dirs) {
        if (dx === 0 && dy === 0) continue;
        if (isDestructible(tileAt(e.cx + dx, e.cy + dy))) {
          e.dir = dirFromVec(dx, dy);
          fireEnemyShell(e, e.dir);
          e.fireCd = (e.kind === "heavy" ? 1.8 : 1.1) + s.rng.next() * 0.4;
          e.thinkCd = 0.22;
          return;
        }
      }
    }
    e.thinkCd = 0.2;
  }

  function decideArtillery(e) {
    if (e.fireCd <= 0) {
      if (s.rng.chance(0.62)) {
        const g = genCenter();
        const p = s.player;
        const targetGen = s.rng.chance(0.55) || !p || !p.alive;
        let tx = g.x;
        let ty = g.y;
        if (!targetGen) {
          tx = p.px + s.rng.int(-8, 8);
          ty = p.py + s.rng.int(-8, 8);
        } else {
          tx = g.x + s.rng.int(-12, 12);
          ty = g.y + s.rng.int(-2, 2);
        }
        spawnMortar(tx, ty, 6, 1.15, 17);
        burst(e.px, e.py - 8, "#ffcf5a", 4, 35);
        e.fireCd = 2.1 + s.rng.next() * 0.7;
        e.thinkCd = 0.28;
        return;
      }
      let dir = 1;
      const p = s.player;
      if (p && p.alive && Math.abs(p.cx - e.cx) <= 1) dir = p.cy > e.cy ? 1 : 0;
      e.dir = dir;
      fireEnemyShell(e, dir, { speed: 98, dmg: 9, heavy: false });
      e.fireCd = 1.9 + s.rng.next() * 0.6;
      e.thinkCd = 0.25;
      return;
    }

    if (e.cy >= 3) {
      e.dir = 1;
      e.thinkCd = 0.3;
      return;
    }

    const dirs = generatorDirs(e);
    for (const [dx, dy] of dirs) {
      if (tryMoveDir(e, dx, dy)) return;
    }
    if (e.fireCd <= 0) {
      for (const [dx, dy] of dirs) {
        if (dx === 0 && dy === 0) continue;
        if (isDestructible(tileAt(e.cx + dx, e.cy + dy))) {
          e.dir = dirFromVec(dx, dy);
          fireEnemyShell(e, e.dir, { speed: 98, dmg: 9, heavy: false });
          e.fireCd = 1.7 + s.rng.next() * 0.4;
          e.thinkCd = 0.22;
          return;
        }
      }
    }
    e.thinkCd = 0.2;
  }

  function decideKamikaze(e) {
    const p = s.player;
    let tx = 7;
    let ty = 9;
    if (p && p.alive && Math.abs(p.cx - e.cx) + Math.abs(p.cy - e.cy) <= 6) {
      tx = p.cx;
      ty = p.cy;
    }
    const dx = tx - e.cx;
    const dy = ty - e.cy;
    const opts = [];
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx !== 0) opts.push([Math.sign(dx), 0]);
      if (dy !== 0) opts.push([0, Math.sign(dy)]);
    } else {
      if (dy !== 0) opts.push([0, Math.sign(dy)]);
      if (dx !== 0) opts.push([Math.sign(dx), 0]);
    }
    opts.push([0, 1], [-1, 0], [1, 0], [0, -1]);
    for (const [mx, my] of opts) {
      if (mx === 0 && my === 0) continue;
      if (tryMoveDir(e, mx, my)) {
        e.thinkCd = 0.02;
        return;
      }
    }
    // Cornered: detonate rather than sit forever.
    explodeKamikaze(e);
  }

  function enemyDecide(e) {
    if (e.kind === "artillery") decideArtillery(e);
    else if (e.kind === "kamikaze") decideKamikaze(e);
    else decideLine(e);
  }

  function updateEnemies(dt) {
    for (const e of s.enemies) {
      if (!e.alive) continue;
      e.fireCd -= dt;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.shieldFlash > 0) e.shieldFlash = Math.max(0, e.shieldFlash - dt);

      if (e.prog < 1) {
        e.prog += dt / e.speed;
        if (e.prog >= 1) {
          e.prog = 1;
          e.cx = e.tx;
          e.cy = e.ty;
          e.thinkCd = e.kind === "kamikaze" ? 0.02 : 0.14 + s.rng.next() * 0.12;
        }
      }

      if (e.prog < 1) {
        const a = cellCenter(e.cx, e.cy);
        const b = cellCenter(e.tx, e.ty);
        const t = Math.max(0, Math.min(1, e.prog));
        e.px = a.x + (b.x - a.x) * t;
        e.py = a.y + (b.y - a.y) * t;
      } else {
        const c = cellCenter(e.cx, e.cy);
        e.px = c.x;
        e.py = c.y;
        e.thinkCd -= dt;
        if (e.thinkCd <= 0) enemyDecide(e);
      }

      if (!e.alive) continue;

      if (e.kind === "kamikaze" && s.mode === "playing") {
        const p = s.player;
        if (p && p.alive) {
          const dx = p.px - e.px;
          const dy = p.py - e.py;
          if (dx * dx + dy * dy < 15 * 15) {
            explodeKamikaze(e);
            if (s.mode !== "playing") return;
            continue;
          }
        }
        if (e.py >= PLAY_Y + 9 * TILE - 4 && e.px > PLAY_X + 6 * TILE - 8 && e.px < PLAY_X + 9 * TILE + 8) {
          explodeKamikaze(e);
          if (s.mode !== "playing") return;
          continue;
        }
      }
    }
  }

  function updateBoss(dt) {
    const b = s.boss;
    if (!b || !b.alive) return;
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
    b.pulse += dt;

    b.x += b.vx * dt;
    const minX = PLAY_X + 48;
    const maxX = PLAY_X + PLAY_W - 48;
    if (b.x < minX) {
      b.x = minX;
      b.vx = Math.abs(b.vx);
    } else if (b.x > maxX) {
      b.x = maxX;
      b.vx = -Math.abs(b.vx);
    }
    b.y = b.baseY + Math.sin(b.pulse * 1.6) * 4;

    b.weakTimer -= dt;
    if (b.weakTimer <= 0) {
      b.weakSlot = 1 - b.weakSlot;
      b.weakTimer = b.phase2 ? 1.9 : 2.4;
      const w = bossWeakPoint(b);
      burst(w.x, w.y, "#ffe27a", 4, 30);
    }

    if (!b.phase2 && b.hp <= b.maxHp * 0.5) {
      b.phase2 = true;
      b.vx = b.vx > 0 ? 48 : -48;
      setFlash("COLOSSUS ENRAGED!", 1.1);
      burst(b.x, b.y, "#ff5a4d", 16, 95);
    }

    b.cannonCd -= dt;
    if (b.cannonCd <= 0) {
      const p = s.player;
      const g = genCenter();
      const target =
        p && p.alive && s.rng.chance(0.65) ? { x: p.px, y: p.py } : { x: g.x, y: g.y };
      fireBossShell(b, target, b.phase2 ? 88 : 78);
      if (b.phase2) {
        fireBossShell(
          b,
          { x: target.x + (s.rng.chance(0.5) ? -22 : 22), y: target.y },
          84
        );
      }
      b.cannonCd = b.phase2 ? 1.75 : 2.15;
    }

    b.mortarCd -= dt;
    if (b.mortarCd <= 0) {
      const shots = b.phase2 ? 3 : 2;
      const p = s.player;
      const g = genCenter();
      for (let i = 0; i < shots; i++) {
        if (i === 0) {
          spawnMortar(g.x + s.rng.int(-16, 16), g.y + s.rng.int(-3, 3), 6, 1.25, 17);
        } else if (i === 1 && p && p.alive) {
          spawnMortar(p.px + s.rng.int(-10, 10), p.py + s.rng.int(-10, 10), 6, 1.3, 16);
        } else {
          spawnMortar(
            PLAY_X + 40 + s.rng.int(0, PLAY_W - 80),
            PLAY_Y + 70 + s.rng.int(0, 110),
            6,
            1.35,
            16
          );
        }
      }
      b.mortarCd = b.phase2 ? 4.0 : 5.0;
    }
  }

  // ---------- Hazards update ----------

  function updateHazards(dt) {
    const lv = LEVELS[s.levelIndex];

    // Mines.
    for (const m of s.mines) {
      if (m.dead) continue;
      if (m.armTimer > 0) m.armTimer = Math.max(0, m.armTimer - dt);
      const p = s.player;
      if (m.armTimer <= 0 && p && p.alive) {
        const dx = p.px - m.x;
        const dy = p.py - m.y;
        if (dx * dx + dy * dy < 14 * 14) {
          explodeMine(m, false);
          if (s.mode !== "playing") return;
        }
      }
    }
    s.mines = s.mines.filter((m) => !m.dead);

    // Mortar strikes.
    for (const st of s.strikes) {
      st.timer -= dt;
      if (st.timer <= 0 && !st.dead) {
        st.dead = true;
        explodeStrike(st);
        if (s.mode !== "playing") return;
      }
    }
    s.strikes = s.strikes.filter((st) => !st.dead);

    // Lasers.
    for (const l of s.lasers) {
      if (l.dead) continue;
      l.timer -= dt;
      if (l.phase === "warn" && l.timer <= 0) {
        l.phase = "fire";
        l.timer = l.fireTime;
      } else if (l.phase === "fire") {
        const p = s.player;
        if (p && p.alive) {
          if (l.axis === "h") {
            const by = PLAY_Y + l.idx * TILE + TILE / 2;
            if (Math.abs(p.py - by) <= 9) {
              burst(p.px, p.py, "#ff5fd2", 6, 55);
              damagePlayer();
              if (s.mode !== "playing") return;
            }
          } else {
            const bx = PLAY_X + l.idx * TILE + TILE / 2;
            if (Math.abs(p.px - bx) <= 9 && p.py < PLAY_Y + 10 * TILE) {
              burst(p.px, p.py, "#ff5fd2", 6, 55);
              damagePlayer();
              if (s.mode !== "playing") return;
            }
          }
        }
        if (l.timer <= 0) l.dead = true;
      }
    }
    s.lasers = s.lasers.filter((l) => !l.dead);

    // Ambient laser grid (Core Bastion).
    if (lv.ambientLaser) {
      s.laserTimer -= dt;
      if (s.laserTimer <= 0) {
        spawnLaser();
        const fast = s.boss && s.boss.alive && s.boss.phase2;
        s.laserTimer = lv.ambientLaser.interval * (fast ? 0.7 : 1) + s.rng.next() * 0.4;
      }
    }

    // Ambient mortar barrage (Core Bastion).
    if (lv.ambientMortar) {
      s.mortarTimer -= dt;
      if (s.mortarTimer <= 0) {
        const g = genCenter();
        const p = s.player;
        const hitGen = s.rng.chance(0.55) || !p || !p.alive;
        if (hitGen) {
          spawnMortar(g.x + s.rng.int(-14, 14), g.y + s.rng.int(-2, 2), lv.ambientMortar.damage, 1.25, 17);
        } else {
          spawnMortar(p.px + s.rng.int(-14, 14), p.py + s.rng.int(-14, 14), lv.ambientMortar.damage, 1.25, 17);
        }
        s.mortarTimer = lv.ambientMortar.interval + s.rng.next() * 0.8;
      }
    }
  }

  function updatePickups(dt) {
    const p = s.player;
    for (const pk of s.pickups) {
      if (pk.dead) continue;
      pk.age += dt;
      if (pk.age >= pk.life) {
        pk.dead = true;
        continue;
      }
      if (p && p.alive) {
        const dx = p.px - pk.x;
        const dy = p.py - pk.y;
        if (Math.abs(dx) < 13 && Math.abs(dy) < 13) {
          pk.dead = true;
          collectPickup(pk);
        }
      }
    }
    s.pickups = s.pickups.filter((pk) => !pk.dead);
  }

  // ---------- Shells ----------

  function updateShells(dt) {
    outer: for (const sh of s.shells) {
      if (sh.dead) continue;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;

      if (sh.x < PLAY_X || sh.x > PLAY_X + PLAY_W || sh.y < PLAY_Y || sh.y > PLAY_Y + PLAY_H) {
        sh.dead = true;
        continue;
      }

      const cx = Math.floor((sh.x - PLAY_X) / TILE);
      const cy = Math.floor((sh.y - PLAY_Y) / TILE);
      const tile = tileAt(cx, cy);
      if (isDestructible(tile)) {
        breakTile(cx, cy, tile, sh.owner);
        if (sh.owner === "player" && sh.pierce > 0) {
          sh.pierce -= 1;
        } else {
          sh.dead = true;
          continue;
        }
      } else if (tile === "S") {
        sh.dead = true;
        burst(sh.x, sh.y, "#cfe0ef", 3, 35);
        continue;
      } else if (tile === "G") {
        sh.dead = true;
        if (sh.owner === "enemy") {
          damageGenerator(sh.dmg || 8);
          if (s.mode !== "playing") return;
        } else {
          burst(sh.x, sh.y, "#cfe0ef", 3, 35);
        }
        continue;
      }

      // Player shells clear mines.
      if (sh.owner === "player") {
        for (const m of s.mines) {
          if (m.dead) continue;
          if (Math.abs(m.x - sh.x) < 10 && Math.abs(m.y - sh.y) < 10) {
            if (sh.pierce > 0) sh.pierce -= 1;
            else sh.dead = true;
            explodeMine(m, true);
            if (s.mode !== "playing") return;
            if (sh.dead) continue outer;
            break;
          }
        }
      }

      // Player shells can intercept enemy shells.
      if (sh.owner === "player") {
        for (const other of s.shells) {
          if (other.dead || other.owner === "player") continue;
          if (Math.abs(other.x - sh.x) < 6 && Math.abs(other.y - sh.y) < 6) {
            other.dead = true;
            sh.dead = true;
            burst((sh.x + other.x) / 2, (sh.y + other.y) / 2, "#ffe27a", 5, 45);
            continue outer;
          }
        }
      }

      // Boss collision.
      if (sh.owner === "player" && s.boss && s.boss.alive) {
        const b = s.boss;
        if (!sh.hits.includes("boss") && Math.abs(sh.x - b.x) < 25 && Math.abs(sh.y - b.y) < 17) {
          const w = bossWeakPoint(b);
          const dx = sh.x - w.x;
          const dy = sh.y - w.y;
          const weak = dx * dx + dy * dy < 10 * 10;
          const dmg = weak ? 3 : 1;
          b.hp -= dmg;
          b.flash = 0.15;
          sh.hits.push("boss");
          burst(sh.x, sh.y, weak ? "#fff3a0" : "#ffcf5a", weak ? 8 : 4, weak ? 65 : 40);
          if (weak) {
            const bonus = addScore(25);
            s.score += bonus;
            setFlash("WEAK POINT HIT!", 0.55);
          }
          if (b.hp <= 0) killBoss();
          if (sh.pierce > 0 && s.boss && s.boss.alive) {
            sh.pierce -= 1;
          } else {
            sh.dead = true;
          }
          if (s.mode !== "playing") return;
          if (sh.dead) continue;
        }
      }

      if (sh.owner === "player") {
        for (const e of s.enemies) {
          if (!e.alive) continue;
          if (Math.abs(e.px - sh.x) < 11 && Math.abs(e.py - sh.y) < 11) {
            if (sh.hits.includes(e.id)) continue;
            sh.hits.push(e.id);
            if (e.kind === "heavy" && sh.pierce <= 0) {
              const f = DIR_VECS[e.dir];
              const dot = sh.vx * f[0] + sh.vy * f[1];
              if (dot < -1) {
                e.shieldFlash = 0.22;
                burst(sh.x, sh.y, "#a9e4ff", 5, 45);
                sh.dead = true;
                continue;
              }
            }
            hurtEnemy(e, 1, true);
            if (sh.pierce > 0) {
              sh.pierce -= 1;
            } else {
              sh.dead = true;
            }
            break;
          }
        }
        if (sh.dead) continue;
      } else {
        const p = s.player;
        if (p && p.alive && Math.abs(p.px - sh.x) < 9 && Math.abs(p.py - sh.y) < 9) {
          sh.dead = true;
          damagePlayer();
          if (s.mode !== "playing") return;
          continue;
        }
      }
    }
    s.shells = s.shells.filter((sh) => !sh.dead);
  }

  // ---------- Particles / progression ----------

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function checkLevelClear() {
    if (s.mode !== "playing" || s.phase !== "combat") return;
    const lv = LEVELS[s.levelIndex];
    if (s.scriptIdx < lv.script.length) return;
    if (activeCount() > 0) return;
    s.phase = "clear";
    s.phaseTimer = 2.4;
    const hpBonus = Math.floor(s.genHp) * 3;
    const bonus = addScore(250 + s.levelIndex * 150 + hpBonus);
    s.clearBonus = bonus;
    s.score += bonus;
    const g = genCenter();
    burst(g.x, g.y - 8, "#69f0ae", 14, 75);
    burst(g.x, g.y - 8, "#49c6e5", 10, 60);
  }

  function advanceAfterClear() {
    if (s.levelIndex + 1 < LEVEL_COUNT) {
      loadLevel(s.levelIndex + 1);
    } else {
      finishRun();
    }
  }

  // ---------- Update ----------

  function update(input, dt) {
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
    if (s.mode === "title") {
      s.titleTime += step;
      return;
    }
    if (s.mode !== "playing") return;

    s.time += step;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
    if (s.genFlash > 0) s.genFlash = Math.max(0, s.genFlash - step);

    if (s.phase === "intro") {
      s.phaseTimer -= step;
      updateParticles(step);
      if (s.phaseTimer <= 0) {
        s.phase = "combat";
        s.phaseTimer = 0;
        s.spawnTimer = 0.35;
      }
      return;
    }

    if (s.phase === "clear") {
      s.phaseTimer -= step;
      updateParticles(step);
      if (s.phaseTimer <= 0) {
        advanceAfterClear();
      }
      return;
    }

    s.rapidTimer = Math.max(0, s.rapidTimer - step);
    s.pierceTimer = Math.max(0, s.pierceTimer - step);
    s.shieldTimer = Math.max(0, s.shieldTimer - step);
    s.x2Timer = Math.max(0, s.x2Timer - step);

    const lv = LEVELS[s.levelIndex];
    s.spawnTimer -= step;
    if (s.spawnTimer <= 0 && s.scriptIdx < lv.script.length && activeCount() < lv.maxActive) {
      if (spawnNext()) {
        if (lv.script[s.scriptIdx - 1] !== "boss") s.spawnTimer = lv.spawnInterval;
      } else {
        s.spawnTimer = 0.25;
      }
    }

    updatePlayer(input, step);
    updateEnemies(step);
    if (s.mode !== "playing") return;
    updateBoss(step);
    updateHazards(step);
    if (s.mode !== "playing") return;
    updateShells(step);
    if (s.mode !== "playing") return;
    updatePickups(step);
    updateParticles(step);
    checkLevelClear();
  }

  // ---------- Rendering helpers ----------

  function fill(ctx, x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }

  function frame(ctx, x, y, w, h, color, thickness = 1) {
    fill(ctx, x, y, w, thickness, color);
    fill(ctx, x, y + h - thickness, w, thickness, color);
    fill(ctx, x, y, thickness, h, color);
    fill(ctx, x + w - thickness, y, thickness, h, color);
  }

  function label(ctx, str, x, y, color, size = 8, align = "left", bold = false, baseline = "top") {
    ctx.fillStyle = color;
    ctx.font = `${bold ? "bold " : ""}${size}px monospace`;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.fillText(String(str), Math.round(x), Math.round(y));
  }

  // ---------- Playfield rendering ----------

  function drawFloor(ctx, lv) {
    const pal = lv.palette;
    fill(ctx, 0, 0, W, H, pal.bg);
    fill(ctx, PLAY_X, PLAY_Y, PLAY_W, PLAY_H, pal.floorA);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if ((r + c) % 2 === 0) {
          fill(ctx, PLAY_X + c * TILE, PLAY_Y + r * TILE, TILE, TILE, pal.floorB);
        }
      }
    }
    fill(ctx, 0, 0, W, PLAY_Y, pal.bg);

    // Ground marks and theme-specific detail.
    if (s.levelIndex === 1) {
      // Supply Yard hazard stripes along edges.
      for (let i = 0; i < 14; i++) {
        const x = PLAY_X + 6 + i * 21;
        fill(ctx, x, PLAY_Y + PLAY_H - 7, 10, 3, "#c99a2e");
        fill(ctx, x + 4, PLAY_Y + PLAY_H - 7, 3, 3, "#3a3222");
      }
      fill(ctx, PLAY_X + 6, PLAY_Y + 4, 88, 3, "#c99a2e");
      fill(ctx, PLAY_X + PLAY_W - 94, PLAY_Y + 4, 88, 3, "#c99a2e");
    } else if (s.levelIndex === 2) {
      // Core Bastion conduit lines.
      fill(ctx, PLAY_X + 6, PLAY_Y + 52, PLAY_W - 12, 1, "#4b3a6b");
      fill(ctx, PLAY_X + 6, PLAY_Y + 112, PLAY_W - 12, 1, "#4b3a6b");
      fill(ctx, PLAY_X + 6, PLAY_Y + 172, PLAY_W - 12, 1, "#4b3a6b");
      for (let i = 0; i < 8; i++) {
        const x = PLAY_X + 20 + i * 36;
        fill(ctx, x, PLAY_Y + 52, 4, 4, pal.accent);
        fill(ctx, x + 16, PLAY_Y + 112, 4, 4, pal.accent);
        fill(ctx, x, PLAY_Y + 172, 4, 4, pal.accent);
      }
    }

    fill(ctx, PLAY_X, PLAY_Y, 1, PLAY_H, pal.floorLine);
    for (let i = 1; i <= COLS; i++) {
      fill(ctx, PLAY_X + i * TILE, PLAY_Y, 1, PLAY_H, pal.floorLine);
    }
    for (let j = 0; j <= ROWS; j++) {
      fill(ctx, PLAY_X, PLAY_Y + j * TILE, PLAY_W, 1, pal.floorLine);
    }

    for (let i = 0; i < 24; i++) {
      const x = PLAY_X + ((i * 67 + 13) % (PLAY_W - 16)) + 4;
      const y = PLAY_Y + ((i * 43 + 9) % (PLAY_H - 16)) + 4;
      fill(ctx, x, y, 4, 2, pal.floorMark);
    }

    // Outer frame trim.
    fill(ctx, 0, PLAY_Y, PLAY_X, PLAY_H, pal.bg);
    fill(ctx, PLAY_X + PLAY_W, PLAY_Y, PLAY_X, PLAY_H, pal.bg);
    fill(ctx, 0, PLAY_Y + PLAY_H, W, H - PLAY_Y - PLAY_H, pal.bg);
    fill(ctx, PLAY_X - 3, PLAY_Y - 3, PLAY_W + 6, 3, pal.frame);
    fill(ctx, PLAY_X - 3, PLAY_Y + PLAY_H, PLAY_W + 6, 3, pal.frame);
    fill(ctx, PLAY_X - 3, PLAY_Y, 3, PLAY_H, pal.frame);
    fill(ctx, PLAY_X + PLAY_W, PLAY_Y, 3, PLAY_H, pal.frame);
    for (let i = 0; i < 7; i++) {
      fill(ctx, PLAY_X + 12 + i * 44, PLAY_Y + PLAY_H + 3, 8, 4, pal.frame);
    }
  }

  function drawBrick(ctx, x, y, pal) {
    fill(ctx, x + 1, y + 1, TILE - 2, TILE - 2, pal.brickMid);
    fill(ctx, x + 2, y + 2, TILE - 4, 5, pal.brickLight);
    fill(ctx, x + 2, y + 9, TILE - 4, 4, pal.brickLight);
    fill(ctx, x + 2, y + 15, TILE - 4, 3, pal.brickLight);
    fill(ctx, x + 2, y + 2, TILE - 4, 2, pal.brickTop);
    fill(ctx, x + 4, y + 9, 6, 2, pal.brickTop);
    fill(ctx, x + 11, y + 15, 5, 2, pal.brickTop);
    fill(ctx, x + 9, y + 7, 2, 3, pal.brickDark);
    fill(ctx, x + 5, y + 13, 2, 3, pal.brickDark);
    fill(ctx, x + 14, y + 13, 2, 3, pal.brickDark);
    fill(ctx, x + 1, y + TILE - 3, TILE - 2, 2, pal.brickDark);
  }

  function drawSteel(ctx, x, y, pal) {
    fill(ctx, x, y, TILE, TILE, pal.steelMid);
    fill(ctx, x, y, TILE, 2, pal.steelLight);
    fill(ctx, x, y, 2, TILE, pal.steelLight);
    fill(ctx, x, y + TILE - 2, TILE, 2, pal.steelDark);
    fill(ctx, x + TILE - 2, y, 2, TILE, pal.steelDark);
    fill(ctx, x + 4, y + 4, 2, 2, pal.steelDark);
    fill(ctx, x + TILE - 6, y + 4, 2, 2, pal.steelDark);
    fill(ctx, x + 4, y + TILE - 6, 2, 2, pal.steelDark);
    fill(ctx, x + TILE - 6, y + TILE - 6, 2, 2, pal.steelDark);
    fill(ctx, x + 7, y + 7, 6, 6, pal.steelCore);
    fill(ctx, x + 8, y + 8, 2, 2, pal.steelLight);
  }

  function drawCrate(ctx, x, y, pal) {
    fill(ctx, x + 1, y + 1, TILE - 2, TILE - 2, pal.crateDark);
    fill(ctx, x + 2, y + 2, TILE - 4, TILE - 5, pal.crateMid);
    fill(ctx, x + 2, y + 2, TILE - 4, 2, pal.crateLight);
    fill(ctx, x + 3, y + 9, TILE - 6, 2, pal.crateDark);
    fill(ctx, x + 9, y + 3, 2, TILE - 6, pal.crateDark);
    fill(ctx, x + 8, y + 8, 4, 4, pal.crateLight);
    fill(ctx, x + 4, y + 4, 2, 2, pal.crateDark);
    fill(ctx, x + 14, y + 4, 2, 2, pal.crateDark);
    fill(ctx, x + 4, y + 14, 2, 2, pal.crateDark);
    fill(ctx, x + 14, y + 14, 2, 2, pal.crateDark);
  }

  function drawFuel(ctx, x, y, pal) {
    fill(ctx, x + 2, y + 1, TILE - 4, TILE - 2, pal.fuelDark);
    fill(ctx, x + 3, y + 3, TILE - 6, TILE - 6, pal.fuelMid);
    fill(ctx, x + 5, y + 3, 3, TILE - 6, pal.fuelLight);
    fill(ctx, x + 11, y + 3, 2, TILE - 6, pal.fuelDark);
    fill(ctx, x + 3, y + 8, TILE - 6, 3, "#ffcf5a");
    fill(ctx, x + 5, y + 8, 2, 3, "#2a2418");
    fill(ctx, x + 10, y + 8, 2, 3, "#2a2418");
    fill(ctx, x + 15, y + 8, 2, 3, "#2a2418");
    fill(ctx, x + 8, y + 1, 4, 2, pal.fuelLight);
    const pulse = Math.floor(s.time * 5) % 2 === 0;
    fill(ctx, x + 8, y + 13, 4, 3, pulse ? pal.fuelLight : "#ffffff");
  }

  function drawGenerator(ctx, pal) {
    const gx = PLAY_X + 6 * TILE;
    const gy = PLAY_Y + 10 * TILE;
    const gw = 3 * TILE;
    const gh = TILE;
    fill(ctx, gx, gy, gw, gh, pal.steelDark);
    fill(ctx, gx, gy + gh - 3, gw, 3, pal.steelLight);
    for (let i = 0; i < 3; i++) {
      const px = gx + i * TILE;
      fill(ctx, px + 1, gy + 1, TILE - 2, gh - 4, pal.steelMid);
      fill(ctx, px + 1, gy + 1, TILE - 2, 2, pal.steelLight);
      fill(ctx, px + 3, gy + 6, TILE - 6, 2, pal.steelDark);
      fill(ctx, px + 3, gy + 13, TILE - 6, 2, pal.steelDark);
      if (i !== 1) {
        fill(ctx, px + 4, gy + 5, 3, 10, "#d9a13a");
        fill(ctx, px + 4, gy + 8, 3, 2, "#3a2a1a");
        fill(ctx, px + 4, gy + 13, 3, 2, "#3a2a1a");
      }
    }
    const pulse = Math.floor(s.time * 5) % 2 === 0;
    const hpFrac = s.genHp / GEN_MAX_HP;
    const coreCol =
      s.genFlash > 0
        ? "#ff5a4d"
        : hpFrac > 0.5
          ? "#49c6e5"
          : hpFrac > 0.25
            ? "#ffdd55"
            : "#ff7a3d";
    fill(ctx, gx + 24, gy + 4, 12, 11, "#101820");
    fill(ctx, gx + 26, gy + 6, 8, 7, coreCol);
    fill(ctx, gx + 28, gy + 8, 4, 3, pulse ? "#e8fbff" : "#bff3ff");
    fill(ctx, gx + 20, gy + 5, 3, 9, "#8fa3b8");
    fill(ctx, gx + 37, gy + 5, 3, 9, "#8fa3b8");

    const barW = 60;
    const barX = PLAY_X + 7 * TILE - barW / 2;
    const barY = gy - 11;
    fill(ctx, barX - 1, barY - 1, barW + 2, 7, "#0b1016");
    fill(ctx, barX, barY, barW, 5, "#3a4a5e");
    fill(ctx, barX, barY, Math.round(barW * Math.max(0, hpFrac)), 5,
      hpFrac > 0.55 ? "#69f0ae" : hpFrac > 0.25 ? "#ffdd55" : "#ff5a4d");
    fill(ctx, barX, barY, Math.round(barW * Math.max(0, hpFrac)), 1, "#ffffff");
  }

  function drawTank(ctx, cx, cy, dir, body, dark, light, invulnBlink) {
    if (invulnBlink) return;
    const x = Math.round(cx);
    const y = Math.round(cy);
    const vertical = dir === 0 || dir === 1;
    fill(ctx, x - 8, y + 6, 16, 3, "rgba(0,0,0,0.35)");
    if (vertical) {
      fill(ctx, x - 8, y - 7, 4, 14, dark);
      fill(ctx, x + 4, y - 7, 4, 14, dark);
      fill(ctx, x - 7, y - 5, 2, 2, light);
      fill(ctx, x - 7, y + 2, 2, 2, light);
      fill(ctx, x + 5, y - 5, 2, 2, light);
      fill(ctx, x + 5, y + 2, 2, 2, light);
    } else {
      fill(ctx, x - 7, y - 8, 14, 4, dark);
      fill(ctx, x - 7, y + 4, 14, 4, dark);
      fill(ctx, x - 5, y - 7, 2, 2, light);
      fill(ctx, x + 2, y - 7, 2, 2, light);
      fill(ctx, x - 5, y + 5, 2, 2, light);
      fill(ctx, x + 2, y + 5, 2, 2, light);
    }
    fill(ctx, x - 4, y - 6, 8, 12, body);
    if (vertical) {
      fill(ctx, x - 4, y - 6, 8, 12, body);
    } else {
      fill(ctx, x - 6, y - 4, 12, 8, body);
    }
    fill(ctx, x - 5, y - 5, 10, 10, body);
    fill(ctx, x - 4, y - 5, 7, 2, light);
    fill(ctx, x - 3, y - 3, 6, 6, body);
    fill(ctx, x - 2, y - 3, 4, 2, light);
    if (dir === 0) fill(ctx, x - 1, y - 11, 3, 9, dark);
    else if (dir === 1) fill(ctx, x - 1, y + 2, 3, 9, dark);
    else if (dir === 2) fill(ctx, x - 11, y - 1, 9, 3, dark);
    else fill(ctx, x + 2, y - 1, 9, 3, dark);
    if (dir === 0) fill(ctx, x, y - 11, 1, 4, light);
    else if (dir === 1) fill(ctx, x, y + 7, 1, 4, light);
    else if (dir === 2) fill(ctx, x - 11, y, 4, 1, light);
    else fill(ctx, x + 7, y, 4, 1, light);
    fill(ctx, x - 1, y - 1, 2, 2, "#ffe27a");
  }

  function drawEnemy(ctx, e) {
    const blink =
      (e.kind === "kamikaze" && Math.floor(s.time * 14 + e.id) % 2 === 0) || e.flash > 0;
    let body = "#b5473d";
    let dark = "#5e221e";
    let light = "#e87a6a";
    if (e.kind === "artillery") {
      body = "#8a4a9a";
      dark = "#44204c";
      light = "#c47ad6";
    } else if (e.kind === "heavy") {
      body = "#3f6a9a";
      dark = "#1f354e";
      light = "#8fc4f0";
    } else if (e.kind === "kamikaze") {
      body = "#d9652a";
      dark = "#7a2f12";
      light = blink ? "#fff3c4" : "#ffb056";
    }
    drawTank(ctx, e.px, e.py, e.dir, blink && e.kind !== "kamikaze" ? "#ffd9a8" : body, dark, light, false);

    if (e.kind === "kamikaze") {
      const cx = Math.round(e.px);
      const cy = Math.round(e.py);
      fill(ctx, cx - 3, cy - 3, 6, 6, blink ? "#ffffff" : "#ffdd55");
      fill(ctx, cx - 1, cy - 1, 2, 2, "#ff5a4d");
      fill(ctx, cx - 8, cy - 8, 2, 2, "#ff8a3d");
      fill(ctx, cx + 6, cy - 8, 2, 2, "#ff8a3d");
      fill(ctx, cx - 8, cy + 6, 2, 2, "#ff8a3d");
      fill(ctx, cx + 6, cy + 6, 2, 2, "#ff8a3d");
    }

    if (e.kind === "heavy") {
      const cx = Math.round(e.px);
      const cy = Math.round(e.py);
      const f = DIR_VECS[e.dir];
      const col = e.shieldFlash > 0 ? "#ffffff" : "#a9e4ff";
      const ox = f[0] * 11;
      const oy = f[1] * 11;
      if (f[0] !== 0) {
        fill(ctx, cx + ox - 1, cy - 8, 3, 16, col);
        fill(ctx, cx + ox - (f[0] > 0 ? 4 : 0), cy - 9, 4, 4, col);
        fill(ctx, cx + ox - (f[0] > 0 ? 4 : 0), cy + 5, 4, 4, col);
      } else {
        fill(ctx, cx - 8, cy + oy - 1, 16, 3, col);
        fill(ctx, cx - 9, cy + oy - (f[1] > 0 ? 4 : 0), 4, 4, col);
        fill(ctx, cx + 5, cy + oy - (f[1] > 0 ? 4 : 0), 4, 4, col);
      }
    }

    if (e.maxHp > 1) {
      const cx = Math.round(e.px);
      const cy = Math.round(e.py) - 15;
      for (let i = 0; i < e.maxHp; i++) {
        fill(ctx, cx - e.maxHp * 2 + i * 4, cy, 3, 2, i < e.hp ? "#ffdd55" : "#3b3030");
      }
    }
  }

  function drawPlayer(ctx) {
    const p = s.player;
    if (!p || !p.alive) return;
    const blink = p.invuln > 0 && Math.floor(s.time * 18) % 2 === 0;
    const rapid = s.rapidTimer > 0;
    const body = rapid ? "#58b89a" : "#4a9a80";
    const light = s.pierceTimer > 0 ? "#aef6ff" : "#7fd6b4";
    drawTank(ctx, p.px, p.py, p.dir, body, "#24483e", light, blink && s.shieldTimer <= 0);
    const x = Math.round(p.px);
    const y = Math.round(p.py);
    if (s.armor > 0) {
      fill(ctx, x - 7, y - 7, 2, 2, "#c9d8e6");
      fill(ctx, x + 5, y - 7, 2, 2, "#c9d8e6");
      fill(ctx, x - 7, y + 5, 2, 2, "#c9d8e6");
      fill(ctx, x + 5, y + 5, 2, 2, "#c9d8e6");
    }
    if (s.rapidTimer > 0) {
      fill(ctx, x - 1, y - 12, 3, 3, "#ffcf5a");
    }
    if (s.pierceTimer > 0) {
      fill(ctx, x - 2, y - 2, 4, 4, "#66f0ff");
    }
    if (s.shieldTimer > 0) {
      const col = Math.floor(s.time * 8) % 2 === 0 ? "#5fd7ff" : "#d9fbff";
      fill(ctx, x - 11, y - 11, 22, 2, col);
      fill(ctx, x - 11, y + 9, 22, 2, col);
      fill(ctx, x - 11, y - 9, 2, 18, col);
      fill(ctx, x + 9, y - 9, 2, 18, col);
      fill(ctx, x - 9, y - 13, 6, 2, "#a8efff");
      fill(ctx, x + 3, y - 13, 6, 2, "#a8efff");
      fill(ctx, x - 9, y + 11, 6, 2, "#a8efff");
      fill(ctx, x + 3, y + 11, 6, 2, "#a8efff");
    }
  }

  function drawBoss(ctx, b) {
    if (!b || !b.alive) return;
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    const flash = b.flash > 0;
    const body = flash ? "#ffd9b0" : b.phase2 ? "#9a3426" : "#862f22";
    const dark = "#4a1a14";
    const light = b.phase2 ? "#ffb06a" : "#d87850";
    fill(ctx, x - 22, y + 12, 44, 4, "rgba(0,0,0,0.4)");
    // treads
    fill(ctx, x - 24, y - 14, 6, 28, dark);
    fill(ctx, x + 18, y - 14, 6, 28, dark);
    for (let i = 0; i < 5; i++) {
      fill(ctx, x - 23, y - 12 + i * 6, 4, 2, light);
      fill(ctx, x + 19, y - 12 + i * 6, 4, 2, light);
    }
    // hull
    fill(ctx, x - 18, y - 13, 36, 26, body);
    fill(ctx, x - 16, y - 15, 32, 4, light);
    fill(ctx, x - 15, y - 12, 30, 3, "#b5553a");
    fill(ctx, x - 18, y + 8, 36, 5, dark);
    fill(ctx, x - 14, y - 4, 28, 10, "#6b261c");
    fill(ctx, x - 10, y - 9, 20, 6, light);
    // twin siege cannons pointing down
    fill(ctx, x - 12, y + 8, 6, 11, dark);
    fill(ctx, x + 6, y + 8, 6, 11, dark);
    fill(ctx, x - 11, y + 14, 4, 4, light);
    fill(ctx, x + 7, y + 14, 4, 4, light);
    // turret core
    const pulse = Math.floor(s.time * 6) % 2 === 0;
    fill(ctx, x - 8, y - 6, 16, 12, body);
    fill(ctx, x - 6, y - 4, 12, 8, "#4a1a14");
    fill(ctx, x - 4, y - 2, 8, 4, b.phase2 ? "#ff5a4d" : "#ffb347");
    fill(ctx, x - 2, y - 1, 4, 2, pulse ? "#fff8d8" : "#ffe27a");
    // weak vents
    const w = bossWeakPoint(b);
    const active = pulse ? "#fff8c4" : "#ffe27a";
    const wx = Math.round(w.x);
    const wy = Math.round(w.y);
    const otherX = Math.round(b.x + (b.weakSlot === 0 ? 11 : -11));
    fill(ctx, otherX - 4, wy - 4, 8, 8, "#3a1410");
    fill(ctx, otherX - 2, wy - 2, 4, 4, "#7a3020");
    fill(ctx, wx - 6, wy - 6, 12, 12, "#8a3a1e");
    fill(ctx, wx - 4, wy - 4, 8, 8, active);
    fill(ctx, wx - 2, wy - 2, 4, 4, "#ffffff");
    fill(ctx, wx - 7, wy - 1, 1, 3, "#ffe27a");
    fill(ctx, wx + 6, wy - 1, 1, 3, "#ffe27a");
  }

  function drawMine(ctx, m) {
    const x = Math.round(m.x);
    const y = Math.round(m.y);
    const blink = Math.floor(s.time * 8 + m.cx) % 2 === 0;
    fill(ctx, x - 6, y - 6, 12, 12, "#20242c");
    fill(ctx, x - 4, y - 4, 8, 8, "#3a404a");
    fill(ctx, x - 7, y - 1, 2, 2, "#59606b");
    fill(ctx, x + 5, y - 1, 2, 2, "#59606b");
    fill(ctx, x - 1, y - 7, 2, 2, "#59606b");
    fill(ctx, x - 1, y + 5, 2, 2, "#59606b");
    fill(ctx, x - 2, y - 2, 4, 4, m.armTimer > 0 ? "#8a6b2e" : blink ? "#ff5a4d" : "#7a2a24");
    fill(ctx, x - 1, y - 1, 2, 2, blink ? "#ffd9a0" : "#3a2020");
  }

  function drawPickup(ctx, p) {
    const meta = PICKUP_META[p.kind];
    const bob = Math.round(Math.sin(p.age * 4) * 2);
    const x = Math.round(p.x);
    const y = Math.round(p.y) + bob;
    const blink = p.life - p.age < 3 && Math.floor(p.age * 12) % 2 === 0;
    const col = blink ? "#ffffff" : meta.color;
    const glow = Math.floor(p.age * 6) % 2 === 0 ? 14 : 16;
    fill(ctx, x - glow / 2, y - glow / 2, glow, glow, "rgba(255,255,255,0.14)");
    fill(ctx, x - 7, y - 7, 14, 14, "#0c1218");
    fill(ctx, x - 6, y - 6, 12, 12, col);
    if (p.kind === "armor") {
      fill(ctx, x - 4, y - 4, 8, 8, "#3f4f60");
      fill(ctx, x - 3, y - 3, 6, 2, "#e8f2fb");
      fill(ctx, x - 4, y - 1, 2, 4, "#c9d8e6");
      fill(ctx, x + 2, y - 1, 2, 4, "#c9d8e6");
    } else if (p.kind === "rapid") {
      fill(ctx, x - 1, y - 5, 4, 4, "#3a2a0c");
      fill(ctx, x - 3, y - 1, 5, 3, "#3a2a0c");
      fill(ctx, x - 1, y + 2, 3, 4, "#3a2a0c");
    } else if (p.kind === "pierce") {
      fill(ctx, x - 1, y - 5, 2, 10, "#123a44");
      fill(ctx, x - 4, y - 1, 8, 2, "#123a44");
      fill(ctx, x - 1, y - 4, 2, 2, "#ffffff");
    } else if (p.kind === "repair") {
      fill(ctx, x - 4, y - 1, 8, 3, "#0c3a1c");
      fill(ctx, x - 1, y - 4, 3, 8, "#0c3a1c");
    } else if (p.kind === "shield") {
      fill(ctx, x - 4, y - 4, 8, 2, "#123a4a");
      fill(ctx, x - 4, y + 2, 8, 2, "#123a4a");
      fill(ctx, x - 4, y - 2, 2, 4, "#123a4a");
      fill(ctx, x + 2, y - 2, 2, 4, "#123a4a");
    } else {
      label(ctx, "2X", x, y - 5, "#3a0c2a", 7, "center", true, "top");
    }
  }

  function drawShells(ctx) {
    for (const sh of s.shells) {
      if (sh.dead) continue;
      const x = Math.round(sh.x);
      const y = Math.round(sh.y);
      const enemy = sh.owner !== "player";
      if (sh.pierce > 0) {
        fill(ctx, x - 4, y - 4, 8, 8, "rgba(102,240,255,0.35)");
      }
      if (enemy) {
        fill(ctx, x - (sh.heavy ? 4 : 3), y - (sh.heavy ? 4 : 3), sh.heavy ? 8 : 6, sh.heavy ? 8 : 6, "#ff6a3d");
        fill(ctx, x - 1, y - 1, 2, 2, "#fff0c4");
        if (Math.abs(sh.vx) > Math.abs(sh.vy)) {
          fill(ctx, x - 6, y - 2, 12, 4, "rgba(255,106,61,0.35)");
        } else {
          fill(ctx, x - 2, y - 6, 4, 12, "rgba(255,106,61,0.35)");
        }
      } else {
        const col = sh.pierce > 0 ? "#66f0ff" : "#ffe27a";
        if (Math.abs(sh.vx) > Math.abs(sh.vy)) {
          fill(ctx, x - 4, y - 2, 8, 4, col);
          fill(ctx, x - 2, y - 1, 4, 2, "#ffffff");
        } else {
          fill(ctx, x - 2, y - 4, 4, 8, col);
          fill(ctx, x - 1, y - 2, 2, 4, "#ffffff");
        }
      }
    }
  }

  function drawStrikes(ctx, lv) {
    for (const st of s.strikes) {
      const x = Math.round(st.x);
      const y = Math.round(st.y);
      const r = st.radius;
      const pulse = Math.floor(s.time * 12) % 2 === 0;
      const col = pulse ? "#ff5a4d" : "#ffcf5a";
      const frac = Math.max(0, Math.min(1, st.timer / st.maxTimer));
      // corner brackets
      fill(ctx, x - r, y - r, 7, 2, col);
      fill(ctx, x - r, y - r, 2, 7, col);
      fill(ctx, x + r - 7, y - r, 7, 2, col);
      fill(ctx, x + r - 2, y - r, 2, 7, col);
      fill(ctx, x - r, y + r - 2, 7, 2, col);
      fill(ctx, x - r, y + r - 7, 2, 7, col);
      fill(ctx, x + r - 7, y + r - 2, 7, 2, col);
      fill(ctx, x + r - 2, y + r - 7, 2, 7, col);
      fill(ctx, x - 1, y - 7, 2, 14, col);
      fill(ctx, x - 7, y - 1, 14, 2, col);
      const inner = Math.max(2, Math.round(r * 2 * frac));
      fill(ctx, x - inner / 2, y - inner / 2, inner, inner, "rgba(255,90,77,0.18)");
      fill(ctx, x - 2, y - 2, 4, 4, pulse ? "#ff8a3d" : "#fff3c4");
    }
  }

  function drawLasers(ctx) {
    for (const l of s.lasers) {
      if (l.phase === "warn") {
        const pulse = Math.floor(s.time * 14) % 2 === 0;
        const col = pulse ? "#ff5fd2" : "#ffb0ee";
        if (l.axis === "h") {
          const y = PLAY_Y + l.idx * TILE + TILE / 2;
          for (let x = PLAY_X; x < PLAY_X + PLAY_W; x += 14) {
            fill(ctx, x, y - 1, 9, 2, col);
          }
          fill(ctx, PLAY_X, y - 4, 4, 8, col);
          fill(ctx, PLAY_X + PLAY_W - 4, y - 4, 4, 8, col);
        } else {
          const x = PLAY_X + l.idx * TILE + TILE / 2;
          for (let y = PLAY_Y; y < PLAY_Y + 10 * TILE; y += 14) {
            fill(ctx, x - 1, y, 2, 9, col);
          }
          fill(ctx, x - 4, PLAY_Y, 8, 4, col);
        }
      } else {
        const pulse = Math.floor(s.time * 20) % 2 === 0;
        if (l.axis === "h") {
          const y = PLAY_Y + l.idx * TILE + TILE / 2;
          fill(ctx, PLAY_X, y - 6, PLAY_W, 12, "rgba(255,95,210,0.35)");
          fill(ctx, PLAY_X, y - 2, PLAY_W, 4, pulse ? "#ff8ae3" : "#ff5fd2");
          fill(ctx, PLAY_X, y - 1, PLAY_W, 2, "#ffffff");
          fill(ctx, PLAY_X, y - 8, 5, 16, "#d9fbff");
          fill(ctx, PLAY_X + PLAY_W - 5, y - 8, 5, 16, "#d9fbff");
        } else {
          const x = PLAY_X + l.idx * TILE + TILE / 2;
          const h = 10 * TILE;
          fill(ctx, x - 6, PLAY_Y, 12, h, "rgba(255,95,210,0.35)");
          fill(ctx, x - 2, PLAY_Y, 4, h, pulse ? "#ff8ae3" : "#ff5fd2");
          fill(ctx, x - 1, PLAY_Y, 2, h, "#ffffff");
          fill(ctx, x - 8, PLAY_Y, 16, 5, "#d9fbff");
        }
      }
    }
  }

  function drawHud(ctx, lv) {
    const pal = lv.palette;
    fill(ctx, 0, 0, W, PLAY_Y, "#081016");
    fill(ctx, 0, PLAY_Y - 1, W, 1, pal.frame);

    label(ctx, "GEN", 4, 5, "#cfe0ef", 7, "left", true);
    fill(ctx, 23, 4, 46, 7, "#2a3644");
    const frac = Math.max(0, s.genHp / GEN_MAX_HP);
    fill(ctx, 24, 5, Math.round(44 * frac), 5,
      frac > 0.55 ? "#69f0ae" : frac > 0.25 ? "#ffdd55" : "#ff5a4d");
    fill(ctx, 24, 5, Math.round(44 * frac), 1, "#ffffff");
    label(ctx, `${Math.ceil(s.genHp)}%`, 72, 5, "#cfe0ef", 7, "left", true);
    label(ctx, `L${s.levelIndex + 1}`, 96, 5, pal.accent, 7, "left", true);
    label(ctx, `${s.defeated}/${lv.total}`, 112, 5, "#ffe27a", 7, "left", true);

    for (let i = 0; i < 3; i++) {
      const lx = 137 + i * 9;
      fill(ctx, lx, 6, 7, 6, i < s.lives ? "#7fd6b4" : "#34404f");
      fill(ctx, lx + 2, 4, 2, 3, i < s.lives ? "#7fd6b4" : "#34404f");
      fill(ctx, lx + 3, 8, 1, 2, i < s.lives ? "#24483e" : "#2a3440");
    }
    for (let i = 0; i < 3; i++) {
      const ax = 168 + i * 7;
      const has = i < s.armor;
      fill(ctx, ax, 5, 5, 7, has ? "#b9cfe2" : "#2c3844");
      if (has) fill(ctx, ax + 1, 6, 3, 2, "#ffffff");
    }

    label(ctx, String(Math.floor(s.score)).padStart(6, "0"), W - 4, 4, "#ffdd55", 9, "right", true);

    // Second HUD line: bonus timers or level name.
    let bx = 4;
    const badges = [];
    if (s.rapidTimer > 0) badges.push(["RAPID " + Math.ceil(s.rapidTimer), "#ffcf5a"]);
    if (s.pierceTimer > 0) badges.push(["PIERCE " + Math.ceil(s.pierceTimer), "#66f0ff"]);
    if (s.shieldTimer > 0) badges.push(["SHLD " + Math.ceil(s.shieldTimer), "#5fd7ff"]);
    if (s.x2Timer > 0) badges.push(["x2 " + Math.ceil(s.x2Timer), "#ff7ad9"]);
    if (badges.length === 0) {
      label(ctx, lv.name, 4, 12, pal.accent, 6, "left", true);
    } else {
      for (const [txt, col] of badges) {
        const w = txt.length * 4 + 5;
        if (bx + w > W - 4) break;
        fill(ctx, bx, 11, w, 7, "#111a24");
        fill(ctx, bx, 11, 2, 7, col);
        label(ctx, txt, bx + 3, 11, col, 6, "left", true);
        bx += w + 3;
      }
    }
    if (s.boss && s.boss.alive) {
      const b = s.boss;
      label(ctx, "RUSTCLAW COLOSSUS", W / 2, 12, "#ff9a7a", 6, "center", true);
      fill(ctx, W / 2 - 46, 19, 92, 4, "#2a1418");
      fill(ctx, W / 2 - 45, 20, Math.round(90 * Math.max(0, b.hp / b.maxHp)), 2,
        b.phase2 ? "#ff5a4d" : "#ffb347");
    }
  }

  function drawFlash(ctx) {
    if (s.flash <= 0 || s.phase !== "combat") return;
    const text = s.flashText;
    if (!text) return;
    const w = Math.min(280, Math.max(112, text.length * 5 + 18));
    const x = Math.round((W - w) / 2);
    ctx.globalAlpha = Math.min(1, s.flash * 2.2);
    fill(ctx, x, 36, w, 14, "#0a1016");
    frame(ctx, x, 36, w, 14, "#5d6f82");
    label(ctx, text, W / 2, 39, "#ffe27a", 7, "center", true);
    ctx.globalAlpha = 1;
  }

  function renderScene(ctx) {
    const lv = LEVELS[s.levelIndex];
    const pal = lv.palette;
    drawFloor(ctx, lv);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = s.tiles[r] ? s.tiles[r][c] : "S";
        const x = PLAY_X + c * TILE;
        const y = PLAY_Y + r * TILE;
        if (t === "B") drawBrick(ctx, x, y, pal);
        else if (t === "S") drawSteel(ctx, x, y, pal);
        else if (t === "C") drawCrate(ctx, x, y, pal);
        else if (t === "F") drawFuel(ctx, x, y, pal);
      }
    }

    drawGenerator(ctx, pal);
    for (const m of s.mines) {
      if (!m.dead) drawMine(ctx, m);
    }
    drawStrikes(ctx, lv);
    for (const pk of s.pickups) drawPickup(ctx, pk);
    if (s.boss) drawBoss(ctx, s.boss);
    for (const e of s.enemies) {
      if (e.alive) drawEnemy(ctx, e);
    }
    drawPlayer(ctx);
    drawShells(ctx);
    drawLasers(ctx);

    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0.2, pt.life / pt.maxLife);
      fill(ctx, Math.round(pt.x), Math.round(pt.y), pt.size, pt.size, pt.color);
    }
    ctx.globalAlpha = 1;

    frame(ctx, PLAY_X - 3, PLAY_Y - 3, PLAY_W + 6, PLAY_H + 6, pal.frame);
    drawHud(ctx, lv);
    drawFlash(ctx);
  }

  // ---------- Banners ----------

  function drawIntroBanner(ctx, lv) {
    const pal = lv.palette;
    const x = 18;
    const y = 62;
    const w = 284;
    const h = 110;
    ctx.globalAlpha = 0.94;
    fill(ctx, x, y, w, h, "#080d14");
    ctx.globalAlpha = 1;
    frame(ctx, x, y, w, h, pal.frame, 2);
    fill(ctx, x + 8, y + 8, 6, 6, pal.accent);
    fill(ctx, x + w - 14, y + 8, 6, 6, pal.accent);
    fill(ctx, x + 8, y + h - 14, 6, 6, pal.accent);
    fill(ctx, x + w - 14, y + h - 14, 6, 6, pal.accent);
    label(ctx, `ASSAULT ${s.levelIndex + 1} / ${LEVEL_COUNT}`, W / 2, y + 12, "#cfe0ef", 8, "center", true);
    label(ctx, lv.name, W / 2, y + 26, pal.accent, 14, "center", true);
    fill(ctx, x + 40, y + 45, w - 80, 1, pal.frame);
    const lines = wrapLines(lv.intro, 46);
    for (let i = 0; i < Math.min(2, lines.length); i++) {
      label(ctx, lines[i], W / 2, y + 54 + i * 11, "#e2edf5", 8, "center");
    }
    const pulse = Math.floor(s.time * 3) % 2 === 0;
    label(ctx, "GET READY", W / 2, y + h - 20, pulse ? "#ffe27a" : "#ffffff", 9, "center", true);
  }

  function drawClearBanner(ctx, lv) {
    const pal = lv.palette;
    const x = 18;
    const y = 62;
    const w = 284;
    const h = 112;
    ctx.globalAlpha = 0.94;
    fill(ctx, x, y, w, h, "#080d14");
    ctx.globalAlpha = 1;
    frame(ctx, x, y, w, h, "#69f0ae", 2);
    fill(ctx, x + 8, y + 8, 6, 6, pal.accent);
    fill(ctx, x + w - 14, y + 8, 6, 6, pal.accent);
    label(ctx, `ASSAULT ${s.levelIndex + 1} REPELLED`, W / 2, y + 12, "#69f0ae", 11, "center", true);
    label(ctx, lv.name, W / 2, y + 28, pal.accent, 10, "center", true);
    const lines = wrapLines(lv.clearLine, 46);
    for (let i = 0; i < Math.min(2, lines.length); i++) {
      label(ctx, lines[i], W / 2, y + 44 + i * 11, "#e2edf5", 8, "center");
    }
    label(ctx, `CLEAR BONUS +${s.clearBonus}`, W / 2, y + 70, "#ffe27a", 10, "center", true);
    label(ctx, `GEN ${Math.ceil(s.genHp)}%   SCORE ${Math.floor(s.score)}`, W / 2, y + 84, "#cfe0ef", 8, "center");
    const pulse = Math.floor(s.time * 3) % 2 === 0;
    const footer = s.levelIndex + 1 < LEVEL_COUNT ? `ADVANCING TO ASSAULT ${s.levelIndex + 2}` : "KESTREL-9 HOLDS";
    label(ctx, footer, W / 2, y + h - 17, pulse ? "#ffe27a" : "#ffffff", 8, "center", true);
  }

  // ---------- Title screen ----------

  function drawLogoWord(ctx, word, centerX, y, scale, main, light, deep, shadow) {
    const glyphW = 5;
    const gap = 1;
    const total = word.length * (glyphW + gap) * scale - gap * scale;
    const startX = Math.round(centerX - total / 2);
    for (let pass = 0; pass < 2; pass++) {
      const off = pass === 0 ? 2 : 0;
      for (let ci = 0; ci < word.length; ci++) {
        const glyph = LOGO_GLYPHS[word[ci]];
        if (!glyph) continue;
        const gx = startX + ci * (glyphW + gap) * scale + off;
        for (let row = 0; row < glyph.length; row++) {
          const line = glyph[row];
          for (let col = 0; col < glyphW; col++) {
            if (line[col] !== "#") continue;
            const px = gx + col * scale;
            const py = y + row * scale + off;
            let color;
            if (pass === 0) color = shadow;
            else if (row === 0) color = light;
            else if (row >= 5) color = deep;
            else color = main;
            fill(ctx, px, py, scale, scale, color);
          }
        }
      }
    }
  }

  function renderTitle(ctx) {
    const t = s.titleTime;
    const pal = LEVELS[0].palette;
    fill(ctx, 0, 0, W, H, "#070a10");
    fill(ctx, 0, 0, W, 100, "#0c1220");
    fill(ctx, 0, 100, W, 60, "#101a2a");
    fill(ctx, 0, 160, W, 80, "#0a0f16");

    // Star/dust field (deterministic from index, not RNG).
    for (let i = 0; i < 46; i++) {
      const x = (i * 73 + 17) % W;
      const y = (i * 29 + 5) % 92;
      const tw = (i * 7 + Math.floor(t * 2.5)) % 5;
      if (tw === 0) fill(ctx, x, y, 2, 2, "#8fb0cc");
      else fill(ctx, x, y, 1, 1, tw < 3 ? "#5c7794" : "#33465a");
    }

    // Top tag line.
    fill(ctx, 0, 0, W, 14, "#060a10");
    fill(ctx, 0, 14, W, 1, "#2c3d52");
    label(ctx, "LDL-020  //  KESTREL-9 DEFENSE", 6, 4, "#9fb7c9", 7, "left", true);
    label(ctx, "3 ASSAULTS", W - 6, 4, "#ffb347", 7, "right", true);

    // Logo flanking mini tanks.
    const flankBob = Math.round(Math.sin(t * 1.8) * 1);
    drawTank(ctx, 46, 30 + flankBob, 3, "#4a9a80", "#24483e", "#7fd6b4", false);
    drawTank(ctx, 274, 30 - flankBob, 2, "#b5473d", "#5e221e", "#e87a6a", false);

    drawLogoWord(ctx, "IRON", W / 2, 19, 3, "#ffb347", "#fff1c9", "#c9692f", "#5e2410");
    drawLogoWord(ctx, "OUTPOST", W / 2, 42, 3, "#a9c1d6", "#f2fbff", "#6e8aa3", "#26384a");

    // Subtitle ribbon.
    const subW = 172;
    fill(ctx, (W - subW) / 2, 68, subW, 13, "#101a26");
    fill(ctx, (W - subW) / 2, 68, subW, 1, pal.accent);
    fill(ctx, (W - subW) / 2, 80, subW, 1, pal.accent);
    label(ctx, "KESTREL-9 DEFENSE", W / 2, 70, "#ffe27a", 8, "center", true);
    label(ctx, "HOLD THE LINE. PROTECT THE GENERATOR.", W / 2, 83, "#9fb7c9", 6, "center", true);

    // Title art panel: outpost, generator core, and two tanks.
    const ax = 22;
    const ay = 93;
    const aw = 276;
    const ah = 60;
    fill(ctx, ax, ay, aw, ah, "#0b111c");
    fill(ctx, ax, ay + 36, aw, ah - 36, "#18241f");
    fill(ctx, ax, ay + 35, aw, 1, "#2f473c");
    frame(ctx, ax, ay, aw, ah, "#34465a", 1);
    // distant bunker silhouettes
    fill(ctx, ax + 6, ay + 22, 40, 16, "#162231");
    fill(ctx, ax + 10, ay + 16, 12, 8, "#162231");
    fill(ctx, ax + 26, ay + 18, 14, 6, "#162231");
    fill(ctx, ax + aw - 48, ay + 24, 42, 14, "#162231");
    fill(ctx, ax + aw - 40, ay + 17, 10, 9, "#162231");
    fill(ctx, ax + aw - 26, ay + 20, 12, 6, "#162231");
    // lit windows
    const winBlink = (i) => (Math.floor(t * 2 + i) % 3 === 0 ? "#ffcf5a" : "#7a5b2c");
    fill(ctx, ax + 12, ay + 27, 3, 3, winBlink(0));
    fill(ctx, ax + 22, ay + 27, 3, 3, winBlink(1));
    fill(ctx, ax + aw - 38, ay + 28, 3, 3, winBlink(2));
    fill(ctx, ax + aw - 22, ay + 28, 3, 3, winBlink(3));

    // Kestrel-9 generator in the middle of the art panel.
    const gx = ax + aw / 2;
    const gy = ay + 34;
    const pulse = Math.sin(t * 4) * 0.5 + 0.5;
    fill(ctx, gx - 22, gy - 9, 44, 16, "#2b3a4c");
    fill(ctx, gx - 20, gy - 11, 40, 3, "#6e829c");
    fill(ctx, gx - 24, gy + 5, 48, 3, "#141d27");
    fill(ctx, gx - 8, gy - 5, 16, 12, "#101820");
    fill(ctx, gx - 6, gy - 3, 12, 8, pulse > 0.5 ? "#49c6e5" : "#7fe2ff");
    fill(ctx, gx - 3, gy - 1, 6, 4, "#e8fbff");
    if (pulse > 0.55) {
      fill(ctx, gx - 13, gy - 8, 3, 2, "#6fe0d0");
      fill(ctx, gx + 10, gy - 8, 3, 2, "#6fe0d0");
    }
    fill(ctx, gx - 30, gy - 2, 4, 10, "#3e4c60");
    fill(ctx, gx + 26, gy - 2, 4, 10, "#3e4c60");
    label(ctx, "KESTREL-9", gx, ay + 4, "#7fd6b4", 6, "center", true);

    // Vega's guarding tank and patrolling Rustclaw tanks.
    const vegaBob = Math.round(Math.sin(t * 3) * 1);
    drawTank(ctx, ax + 48, ay + 38 + vegaBob, 3, "#4a9a80", "#24483e", "#7fd6b4", false);
    const enemyX = ax + aw - 58 + Math.sin(t * 0.9) * 10;
    drawTank(ctx, enemyX, ay + 39, 2, "#b5473d", "#5e221e", "#e87a6a", false);
    const e2x = ax + aw - 98 + Math.sin(t * 0.9 + 1.5) * 5;
    drawTank(ctx, e2x, ay + 43, 2, "#8a4a9a", "#44204c", "#c47ad6", false);

    // Story lines.
    label(ctx, "The Rustclaw Legion surrounds generator Kestrel-9.", W / 2, 156, "#e2edf5", 8, "center");
    label(ctx, "Cmdr. Vega must hold the outpost through 3 assaults", W / 2, 167, "#e2edf5", 8, "center");
    label(ctx, "and topple the Rustclaw Colossus.", W / 2, 178, "#e2edf5", 8, "center");

    // Controls strip.
    const cy = 190;
    fill(ctx, 64, cy, 92, 14, "#0d1620");
    frame(ctx, 64, cy, 92, 14, "#46586e", 1);
    label(ctx, "D-PAD  DRIVE", 110, cy + 4, "#cfe0ef", 8, "center", true);
    fill(ctx, 164, cy, 92, 14, "#0d1620");
    frame(ctx, 164, cy, 92, 14, "#46586e", 1);
    label(ctx, "A  FIRE", 210, cy + 4, "#ffcf5a", 8, "center", true);

    // Prompt.
    const promptPulse = Math.floor(t * 3) % 2 === 0;
    const promptCol = promptPulse ? "#ffe27a" : "#ffffff";
    label(ctx, "PRESS A / START", W / 2, 209, promptCol, 11, "center", true);
    fill(ctx, 90, 215, 6, 2, promptCol);
    fill(ctx, 86, 213, 2, 6, promptCol);
    fill(ctx, 224, 215, 6, 2, promptCol);
    fill(ctx, 232, 213, 2, 6, promptCol);

    label(ctx, "3 ASSAULTS  /  6 POWER-UPS  /  ONE GENERATOR", W / 2, 228, "#6f8ba3", 6, "center", true);
  }

  // ---------- End screens ----------

  function renderEnd(ctx) {
    renderScene(ctx);
    ctx.fillStyle = "rgba(4,7,11,0.8)";
    ctx.fillRect(0, 0, W, H);
    const won = s.mode === "won";
    const accent = won ? "#69f0ae" : "#ff5a4d";
    const px = 26;
    const py = 34;
    const pw = 268;
    const ph = 172;
    fill(ctx, px, py, pw, ph, "#0a1118");
    frame(ctx, px, py, pw, ph, accent, 2);
    fill(ctx, px + 8, py + 8, 6, 6, accent);
    fill(ctx, px + pw - 14, py + 8, 6, 6, accent);
    fill(ctx, px + 8, py + ph - 14, 6, 6, accent);
    fill(ctx, px + pw - 14, py + ph - 14, 6, 6, accent);

    const tankLost = !won && /TANK LOST/i.test(s.message);
    label(ctx, won ? "OUTPOST SECURED" : tankLost ? "TANK LOST" : "GENERATOR DOWN", W / 2, py + 12, accent, 14, "center", true);
    label(ctx, won ? "VICTORY" : "DEFEAT", W / 2, py + 31, "#e2edf5", 9, "center", true);
    fill(ctx, px + 28, py + 45, pw - 56, 1, "#34465a");

    const story = won
      ? [
          "The Rustclaw Colossus lies in ruins.",
          "Generator Kestrel-9 still burns bright.",
          "Cmdr. Vega and the Iron Outpost hold",
          "the line; the Rustclaw Legion retreats.",
        ]
      : [
          "Kestrel-9 goes dark as the Rustclaw",
          "Legion overruns the Iron Outpost.",
          "Cmdr. Vega vows to rebuild the line",
          "and reclaim the outpost another day.",
        ];
    for (let i = 0; i < story.length; i++) {
      label(ctx, story[i], W / 2, py + 55 + i * 11, "#cfe0ef", 8, "center");
    }
    fill(ctx, px + 28, py + 105, pw - 56, 1, "#34465a");
    label(ctx, `SCORE ${Math.floor(s.score)}`, W / 2, py + 113, "#ffe27a", 11, "center", true);
    label(ctx, `ASSAULT ${s.levelIndex + 1}/${LEVEL_COUNT}  ·  ${s.levelName}`, W / 2, py + 129, "#9fb7c9", 7, "center");
    const pulse = Math.floor(s.time * 3) % 2 === 0;
    label(ctx, "PRESS A / START TO RETRY", W / 2, py + ph - 22, pulse ? "#ffe27a" : "#ffffff", 8, "center", true);
  }

  // ---------- Main render ----------

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;
    if (s.mode === "title") {
      renderTitle(ctx);
      return;
    }
    if (s.mode === "won" || s.mode === "over") {
      renderEnd(ctx);
      return;
    }
    renderScene(ctx);
    if (s.phase === "intro") drawIntroBanner(ctx, LEVELS[s.levelIndex]);
    else if (s.phase === "clear") drawClearBanner(ctx, LEVELS[s.levelIndex]);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    const lv = LEVELS[s.levelIndex];
    const status =
      s.mode === "title"
        ? "KESTREL-9 DEFENSE"
        : `${lv.name} FOES ${s.defeated}/${lv.total} GEN ${Math.ceil(s.genHp)}%`;
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: s.levelIndex + 1,
      levels: LEVEL_COUNT,
      lives: s.lives,
      generator: Math.max(0, Math.ceil(s.genHp)),
      time: Math.round(s.time * 10) / 10,
      label: status,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, startRun, update, render, getState };
}
