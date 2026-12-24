// LDL-018 Midnight Courier — Wave 2 expansion
// Mara must deliver sealed parcels across Tower Nocturne before the clock
// strikes twelve. Three floors/blocks: Lobby & Lifts, Records Floor, and the
// Penthouse Vault. Core traversal is still the cross-section lift game.
// Controls: D-pad move / ride lifts, A interact / deliver.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 22;
const TOTAL_LEVELS = 3;
const BASE_LIVES = 3;
const WALK_SPEED = 82;
const ELEV_SPEED = 86;
const CALL_CD = 0.22;
const DELIVER_RADIUS = 14;

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;

const PICKUP_TYPES = {
  cloak: {
    name: "CLOAK",
    flash: "CLOAK ACTIVE — SECURITY BLIND!",
    color: "#b48cff",
    dark: "#4a2f86",
    light: "#f0e6ff",
    duration: 7,
  },
  speed: {
    name: "SPEED SHOES",
    flash: "SPEED SHOES!",
    color: "#69f0ae",
    dark: "#1f6a4a",
    light: "#e0fff0",
    duration: 10,
  },
  extra: {
    name: "EXTRA TIME",
    flash: "EXTRA TIME +15 SEC",
    color: "#ffe27a",
    dark: "#7a5a1f",
    light: "#fff8d0",
    duration: 0,
  },
  shield: {
    name: "PARCEL SHIELD",
    flash: "PARCEL SHIELD READY!",
    color: "#7fe9ff",
    dark: "#1f5f86",
    light: "#e0fbff",
    duration: 0,
  },
  double: {
    name: "SCORE X2",
    flash: "SCORE X2 ACTIVE!",
    color: "#ff9f5a",
    dark: "#8a4320",
    light: "#fff0dd",
    duration: 10,
  },
  repair: {
    name: "REPAIR",
    flash: "REPAIR KIT",
    color: "#8dffb0",
    dark: "#2a7045",
    light: "#e6fff0",
    duration: 0,
  },
};

const ENDING_MESSAGE =
  "Three sealed parcels delivered before midnight. The penthouse vault opens, Head of Security Voss is exposed, and Mara slips away as the clock strikes twelve.";

const ENDING_LINES = [
  "The final parcel clicks into the penthouse vault.",
  "Mara's sealed deeds expose Head of Security Voss",
  "and release Tower Nocturne from its midnight lock.",
  "Voss can only watch as the lifts fall silent.",
  "By the time the clock strikes twelve, the courier is gone.",
];

const TITLE_STARS = [];
for (let i = 0; i < 52; i++) {
  TITLE_STARS.push({
    x: (i * 73 + 17) % 312 + 4,
    y: (i * 47 + 11) % 128 + 6,
    phase: i * 0.73,
    big: i % 7 === 0,
    gold: i % 5 === 0,
  });
}

const THEME_LOBBY = {
  wallA: "#1a2433",
  wallB: "#182230",
  brick: "#202c3e",
  glass: "#0e1724",
  glassLit: "#ffcf5a",
  glassDim: "#243247",
  slab: "#5a6475",
  slabHi: "#7f8ea3",
  slabDark: "#2a3444",
  shaft: "#070c14",
  shaftRail: "#16202e",
  shaftEdge: "#2a3648",
  exterior: "#0d1420",
  extWindow: "#ffcf5a",
  extWindowDim: "#3a4a5e",
  accent: "#2fa4a8",
  accent2: "#ffcf5a",
  hudBg: "#060b14",
  hudLine: "#3a4a5e",
  hudText: "#cfe0ef",
  hudSub: "#8fa3b8",
  hint: "#7b8ea3",
  doorIdle: "#3a2f22",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#9c3b4c",
  guardCoatDark: "#712a38",
  guardCap: "#3b2a4a",
  guardSkin: "#f0c69a",
  frame: "#ffcf5a",
  frameDark: "#c9893a",
  frameInner: "#3a2a1a",
  frameInnerMove: "#2a1f14",
  frameRail: "#8fa3b8",
  frameGlow: "#69f0ae",
  frameGlowMove: "#ffdd55",
  carStyle: "brass",
  bgOuter: "#070d18",
  titleSky: ["#070b1c", "#0b1230", "#101a40", "#172456"],
  titleAccent: "#ffcf5a",
  titleAccent2: "#2fa4a8",
};

const THEME_RECORDS = {
  wallA: "#152a26",
  wallB: "#132420",
  brick: "#1c3831",
  glass: "#0a1815",
  glassLit: "#7cf0c0",
  glassDim: "#1f3b34",
  slab: "#4a6a60",
  slabHi: "#7fa897",
  slabDark: "#223a34",
  shaft: "#05100d",
  shaftRail: "#12261f",
  shaftEdge: "#24443a",
  exterior: "#060f0d",
  extWindow: "#69f0ae",
  extWindowDim: "#24443a",
  accent: "#69f0ae",
  accent2: "#ffcf5a",
  hudBg: "#04100c",
  hudLine: "#2e5a4c",
  hudText: "#d4f5e8",
  hudSub: "#75a696",
  hint: "#6f9c8d",
  doorIdle: "#20322c",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#4a5c7a",
  guardCoatDark: "#33425c",
  guardCap: "#1e2b40",
  guardSkin: "#e8be92",
  frame: "#9fb8c8",
  frameDark: "#5f7a8a",
  frameInner: "#1c2a33",
  frameInnerMove: "#142028",
  frameRail: "#c9dce6",
  frameGlow: "#69f0ae",
  frameGlowMove: "#ffdd55",
  carStyle: "steel",
  bgOuter: "#07110f",
  titleSky: ["#04100c", "#08201a", "#0c2f26", "#134236"],
  titleAccent: "#69f0ae",
  titleAccent2: "#ffcf5a",
};

const THEME_VAULT = {
  wallA: "#241a3a",
  wallB: "#201635",
  brick: "#31224e",
  glass: "#0f0a1e",
  glassLit: "#ff7ad9",
  glassDim: "#3b2a5e",
  slab: "#6a5a8a",
  slabHi: "#a892d8",
  slabDark: "#34284e",
  shaft: "#070413",
  shaftRail: "#1c1330",
  shaftEdge: "#3a2c5e",
  exterior: "#080512",
  extWindow: "#ff6ad5",
  extWindowDim: "#3a2c5e",
  accent: "#ff6ad5",
  accent2: "#ffe27a",
  hudBg: "#080414",
  hudLine: "#4a3370",
  hudText: "#f0e6ff",
  hudSub: "#a48cc8",
  hint: "#9a86bd",
  doorIdle: "#2e2040",
  doorDone: "#1f5a48",
  doorAccent: "#ffcf5a",
  doorDoneAccent: "#69f0ae",
  guardCoat: "#b23a5c",
  guardCoatDark: "#7a2440",
  guardCap: "#2a1638",
  guardSkin: "#f0c69a",
  frame: "#7fe9ff",
  frameDark: "#3a7fa8",
  frameInner: "#16203a",
  frameInnerMove: "#0f172c",
  frameRail: "#bff6ff",
  frameGlow: "#ff6ad5",
  frameGlowMove: "#ffe27a",
  carStyle: "glass",
  bgOuter: "#0b0716",
  titleSky: ["#080414", "#100a26", "#1a1040", "#26165c"],
  titleAccent: "#ff6ad5",
  titleAccent2: "#ffe27a",
};

const LEVELS = [
  {
    name: "LOBBY & LIFTS",
    sub: "Tower Nocturne — Ground Lobby",
    time: 80,
    floors: 3,
    bottomY: 208,
    floorGap: 56,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 64, w: 24 },
      { x: 224, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 118 },
      { floor: 1, x: 282 },
      { floor: 2, x: 146 },
    ],
    guards: [
      { floor: 0, lo: 138, hi: 202, x: 160, dir: 1, speed: 28 },
      { floor: 1, lo: 118, hi: 196, x: 182, dir: -1, speed: 31 },
    ],
    dogs: [],
    cameras: [],
    lasers: [],
    gridBars: [],
    boss: null,
    pickups: [
      { floor: 0, x: 32, type: "double", respawn: 16 },
      { floor: 1, x: 32, type: "extra", respawn: 16 },
      { floor: 2, x: 282, type: "shield", respawn: 18 },
    ],
    theme: THEME_LOBBY,
    fail: "LOBBY SEALED AT MIDNIGHT",
  },
  {
    name: "RECORDS FLOOR",
    sub: "Archive stacks & security wing",
    time: 105,
    floors: 4,
    bottomY: 212,
    floorGap: 42,
    start: { floor: 0, x: 28 },
    shafts: [
      { x: 48, w: 24 },
      { x: 148, w: 24 },
      { x: 246, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
      { shaft: 2, floor: 2 },
    ],
    doors: [
      { floor: 0, x: 94 },
      { floor: 1, x: 190 },
      { floor: 2, x: 34 },
      { floor: 3, x: 218 },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 140, x: 126, dir: 1, speed: 48 },
      { floor: 1, lo: 206, hi: 234, x: 220, dir: -1, speed: 54 },
      { floor: 3, lo: 176, hi: 194, x: 184, dir: -1, speed: 58 },
    ],
    dogs: [
      { floor: 0, lo: 190, hi: 236, x: 212, dir: -1, speed: 72, phase: 0 },
      { floor: 1, lo: 104, hi: 136, x: 116, dir: 1, speed: 80, phase: 1.1 },
      { floor: 3, lo: 104, hi: 136, x: 116, dir: 1, speed: 84, phase: 1.8 },
    ],
    cameras: [
      { floor: 1, x: 190, range: 20, speed: 1.8, phase: 0.3 },
      { floor: 2, x: 110, range: 26, speed: 2.0, phase: 1.2 },
      { floor: 3, x: 214, range: 22, speed: 2.2, phase: 0.6 },
    ],
    lasers: [
      { floor: 1, min: 84, max: 138, speed: 34, phase: 0, cycle: 2.4, onFrac: 0.68 },
      { floor: 2, min: 84, max: 138, speed: 38, phase: 1.0, cycle: 2.3, onFrac: 0.68 },
      { floor: 3, min: 84, max: 138, speed: 42, phase: 0.5, cycle: 2.2, onFrac: 0.68 },
    ],
    gridBars: [],
    boss: null,
    pickups: [
      { floor: 0, x: 288, type: "cloak", respawn: 16 },
      { floor: 1, x: 30, type: "speed", respawn: 16 },
      { floor: 1, x: 288, type: "extra", respawn: 16 },
      { floor: 2, x: 288, type: "shield", respawn: 18 },
      { floor: 3, x: 30, type: "double", respawn: 18 },
    ],
    theme: THEME_RECORDS,
    fail: "RECORDS SEALED AT MIDNIGHT",
  },
  {
    name: "PENTHOUSE VAULT",
    sub: "Tower summit — Head of Security",
    time: 120,
    floors: 3,
    bottomY: 210,
    floorGap: 54,
    start: { floor: 0, x: 30 },
    shafts: [
      { x: 56, w: 24 },
      { x: 232, w: 24 },
    ],
    cars: [
      { shaft: 0, floor: 0 },
      { shaft: 1, floor: 1 },
    ],
    doors: [
      { floor: 0, x: 96 },
      { floor: 1, x: 186 },
      { floor: 2, x: 156, vault: true },
    ],
    guards: [
      { floor: 0, lo: 112, hi: 152, x: 126, dir: 1, speed: 62, elite: true },
      { floor: 0, lo: 172, hi: 214, x: 196, dir: -1, speed: 66, elite: true },
    ],
    dogs: [],
    cameras: [{ floor: 1, x: 186, range: 30, speed: 2.1, phase: 0.5 }],
    lasers: [
      { floor: 0, min: 104, max: 212, speed: 48, phase: 0, cycle: 2.1, onFrac: 0.72 },
      { floor: 1, min: 94, max: 212, speed: 54, phase: 1.0, cycle: 2.0, onFrac: 0.72 },
    ],
    gridBars: [
      { floor: 2, min: 92, max: 218, speed: 44, phase: 0, glow: "#ff5ac8" },
      { floor: 2, min: 92, max: 218, speed: 58, phase: 1.4, glow: "#ff9f5a" },
      { floor: 2, min: 92, max: 218, speed: 36, phase: 2.9, glow: "#ff5ac8" },
    ],
    boss: {
      floor: 2,
      x: 156,
      lo: 96,
      hi: 216,
      dir: -1,
      speed: 44,
      patrolTime: 3.4,
      chargeWindup: 0.65,
      chargeTime: 1.15,
      chargeSpeed: 135,
      stunTime: 0.95,
    },
    pickups: [
      { floor: 0, x: 32, type: "extra", respawn: 16 },
      { floor: 0, x: 286, type: "repair", respawn: 18 },
      { floor: 1, x: 32, type: "cloak", respawn: 16 },
      { floor: 1, x: 286, type: "double", respawn: 18 },
      { floor: 2, x: 32, type: "shield", respawn: 18 },
      { floor: 2, x: 286, type: "speed", respawn: 18 },
    ],
    theme: THEME_VAULT,
    fail: "VAULT LOCKED AT MIDNIGHT",
  },
];

// ---------- Small input helpers (only D-pad + A are ever read) ----------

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
  const l = isDown(input, LEFT) || isHit(input, LEFT);
  const r = isDown(input, RIGHT) || isHit(input, RIGHT);
  return (r ? 1 : 0) - (l ? 1 : 0);
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const u = isDown(input, UP) || isHit(input, UP);
  const d = isDown(input, DOWN) || isHit(input, DOWN);
  return (d ? 1 : 0) - (u ? 1 : 0);
}

function box(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function pixelCircle(ctx, cx, cy, r, color) {
  const rr = Math.max(0, Math.round(r));
  for (let dy = -rr; dy <= rr; dy++) {
    const half = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
    box(ctx, cx - half, cy + dy, half * 2 + 1, 1, color);
  }
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    mode: "title",
    phase: "title",
    anim: 0,
    score: 0,
    lives: BASE_LIVES,
    time: 0,
    level: 1,
    delivered: 0,
    message: "",
    levelCfg: LEVELS[0],
    player: {
      x: 30,
      floor: 0,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln: 0,
      moving: false,
    },
    cars: [],
    doors: [],
    guards: [],
    dogs: [],
    cameras: [],
    lasers: [],
    gridBars: [],
    pickups: [],
    bolts: [],
    particles: [],
    popups: [],
    boss: null,
    effects: { cloak: 0, speed: 0, double: 0, shield: false },
    introTimer: 0,
    clearTimer: 0,
    clearBonus: 0,
    finalBonus: 0,
    callCd: 0,
    flash: 0,
    flashText: "",
    flashColor: "#ffe27a",
  };

  function floorY(f) {
    const cfg = s.levelCfg;
    return cfg.bottomY - f * cfg.floorGap;
  }

  function initTitle() {
    s.mode = "title";
    s.phase = "title";
    s.anim = 0;
    s.score = 0;
    s.lives = BASE_LIVES;
    s.time = 0;
    s.level = 1;
    s.delivered = 0;
    s.message = "";
    s.levelCfg = LEVELS[0];
    s.player = {
      x: LEVELS[0].start.x,
      floor: LEVELS[0].start.floor,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln: 0,
      moving: false,
    };
    s.cars = [];
    s.doors = [];
    s.guards = [];
    s.dogs = [];
    s.cameras = [];
    s.lasers = [];
    s.gridBars = [];
    s.pickups = [];
    s.bolts = [];
    s.particles = [];
    s.popups = [];
    s.boss = null;
    s.effects = { cloak: 0, speed: 0, double: 0, shield: false };
    s.introTimer = 0;
    s.clearTimer = 0;
    s.clearBonus = 0;
    s.finalBonus = 0;
    s.callCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.flashColor = "#ffe27a";
  }

  function loadLevel(n, opts = {}) {
    s.level = n;
    const cfg = LEVELS[n - 1];
    s.levelCfg = cfg;
    s.delivered = 0;
    s.time = cfg.time;
    s.message = "";
    s.phase = "play";
    s.introTimer = opts.skipIntro ? 0 : 1.6;
    s.clearTimer = 0;
    s.clearBonus = 0;
    s.callCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.flashColor = cfg.theme.accent2;
    s.particles = [];
    s.popups = [];
    s.bolts = [];
    s.effects = { cloak: 0, speed: 0, double: 0, shield: false };

    s.player = {
      x: cfg.start.x,
      floor: cfg.start.floor,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln: 1.0,
      moving: false,
    };

    s.cars = cfg.cars.map((c, i) => {
      const sh = cfg.shafts[c.shaft ?? i];
      const f = c.floor;
      return {
        shaft: c.shaft ?? i,
        x: sh.x,
        w: sh.w,
        y: floorY(f),
        floor: f,
        targetFloor: f,
        moving: false,
      };
    });
    s.doors = cfg.doors.map((d) => ({
      floor: d.floor,
      x: d.x,
      delivered: false,
      vault: !!d.vault,
    }));
    s.guards = cfg.guards.map((g, i) => ({
      ...g,
      dir: g.dir ?? 1,
      phase: i * 0.37,
    }));
    s.dogs = cfg.dogs.map((d, i) => ({
      ...d,
      dir: d.dir ?? 1,
      phase: d.phase ?? i * 0.8,
      sniffing: false,
    }));
    s.cameras = cfg.cameras.map((c) => ({
      ...c,
      charge: 0,
      cd: 0,
      beamX: c.x,
      detecting: false,
    }));
    s.lasers = cfg.lasers.map((l) => ({ ...l, x: l.min, on: true }));
    s.gridBars = cfg.gridBars.map((b, i) => ({
      ...b,
      x: b.min,
      y: floorY(Number.isFinite(b.floor) ? b.floor : cfg.floors - 1),
      idx: i,
    }));
    s.pickups = cfg.pickups.map((p, i) => ({
      ...p,
      idx: i,
      active: true,
      respawnTimer: 0,
    }));
    s.boss = cfg.boss
      ? {
          ...cfg.boss,
          state: "patrol",
          timer: cfg.boss.patrolTime,
          boltCd: 1.8,
          enraged: false,
        }
      : null;
  }

  function beginRun(runSeed, skipIntro) {
    s.rng = createRng(runSeed);
    s.seed = runSeed;
    s.mode = "playing";
    s.phase = "play";
    s.anim = 0;
    s.score = 0;
    s.lives = BASE_LIVES;
    s.delivered = 0;
    s.message = "";
    s.finalBonus = 0;
    loadLevel(1, { skipIntro: !!skipIntro });
  }

  function reset(newSeed = 1, options = {}) {
    s.seed = newSeed;
    s.rng = createRng(newSeed);
    if (options && options.skipTitle === true) {
      beginRun(newSeed, true);
    } else {
      initTitle();
    }
  }

  function startRun() {
    if (s.mode !== "title") return;
    beginRun(s.seed, false);
  }

  function quota() {
    return s.levelCfg.doors.length;
  }

  function playerFeetY() {
    if (s.player.mode === "walk") return floorY(s.player.floor);
    return s.cars[s.player.shaft].y;
  }

  function setFlash(text, t = 1.1, color = "#ffe27a") {
    s.flashText = text;
    s.flash = t;
    s.flashColor = color;
  }

  function addPopup(text, x, y, color) {
    s.popups.push({
      text,
      x: Math.max(18, Math.min(W - 18, x)),
      y,
      color,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  function burst(x, y, color, count = 8, speed = 55) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = speed * (0.3 + s.rng.next() * 0.8);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.28 + s.rng.next() * 0.32,
        maxLife: 0.6,
        color,
        size: s.rng.next() < 0.35 ? 3 : 2,
      });
    }
  }

  function addScore(base) {
    const mult = s.effects.double > 0 ? 2 : 1;
    const gained = Math.floor(base * mult);
    s.score += gained;
    return gained;
  }

  function gameOver(msg) {
    if (s.mode !== "playing") return;
    s.mode = "over";
    s.phase = "over";
    s.message = msg;
    s.player.moving = false;
  }

  function finishLevel() {
    if (s.mode !== "playing" || s.level >= TOTAL_LEVELS) return;
    const bonus = 500 + Math.floor(s.time) * 10;
    s.score += bonus;
    s.clearBonus = bonus;
    s.phase = "clear";
    s.clearTimer = 1.9;
    s.message = "FLOOR CLEAR";
    s.player.moving = false;
    burst(s.player.x, playerFeetY() - 16, "#ffe27a", 14, 75);
  }

  function win() {
    if (s.mode !== "playing") return;
    const bonus = 1000;
    s.score += bonus;
    s.finalBonus = bonus;
    s.mode = "won";
    s.phase = "won";
    s.message = ENDING_MESSAGE;
    s.player.moving = false;
    burst(s.player.x, playerFeetY() - 18, "#ffe27a", 18, 85);
    burst(s.player.x, playerFeetY() - 18, "#69f0ae", 12, 65);
  }

  function carAtFloor(car, floor) {
    return !car.moving && Math.abs(car.y - floorY(floor)) < 0.5;
  }

  function damagePlayer(reason) {
    if (s.mode !== "playing" || s.phase !== "play") return false;
    const p = s.player;
    if (p.invuln > 0 || s.effects.cloak > 0) return false;

    if (s.effects.shield) {
      s.effects.shield = false;
      p.invuln = 1.3;
      burst(p.x, playerFeetY() - 12, "#7fe9ff", 12, 65);
      setFlash("PARCEL SHIELD BROKE!", 1.1, "#7fe9ff");
      addPopup("SHIELD!", p.x, playerFeetY() - 28, "#7fe9ff");
      return true;
    }

    const cfg = s.levelCfg;
    s.lives -= 1;
    p.invuln = 2.0;
    burst(p.x, playerFeetY() - 12, "#ffb347", 12, 70);
    setFlash(reason, 1.25, "#ff7a6a");
    if (s.lives <= 0) {
      s.lives = 0;
      gameOver("COURIER DOWN");
      return true;
    }
    addPopup("-1 LIFE", p.x, playerFeetY() - 28, "#ff7a6a");
    // Back to the entrance lift lobby.
    p.x = cfg.start.x;
    p.floor = cfg.start.floor;
    p.mode = "walk";
    p.shaft = 0;
    p.facing = 1;
    p.moving = false;
    p.invuln = 2.0;
    return true;
  }

  // ---------- Effects and pickups ----------

  function updateEffects(dt) {
    if (s.effects.cloak > 0) s.effects.cloak = Math.max(0, s.effects.cloak - dt);
    if (s.effects.speed > 0) s.effects.speed = Math.max(0, s.effects.speed - dt);
    if (s.effects.double > 0) s.effects.double = Math.max(0, s.effects.double - dt);
    if (s.player.invuln > 0) s.player.invuln = Math.max(0, s.player.invuln - dt);
  }

  function collectPickup(pk) {
    const def = PICKUP_TYPES[pk.type];
    const py = floorY(pk.floor) - 16;
    pk.active = false;
    pk.respawnTimer = pk.respawn ?? 16;

    burst(pk.x, py, def.color, 10, 58);
    addScore(150);
    addPopup(def.name, pk.x, py - 10, def.color);
    setFlash(def.flash, 1.05, def.color);

    if (pk.type === "cloak") {
      s.effects.cloak = Math.max(s.effects.cloak, def.duration);
    } else if (pk.type === "speed") {
      s.effects.speed = Math.max(s.effects.speed, def.duration);
    } else if (pk.type === "double") {
      s.effects.double = Math.max(s.effects.double, def.duration);
    } else if (pk.type === "shield") {
      s.effects.shield = true;
    } else if (pk.type === "extra") {
      s.time += 15;
      addPopup("+15 SEC", pk.x, py - 22, def.color);
    } else if (pk.type === "repair") {
      if (s.lives < BASE_LIVES) {
        s.lives += 1;
        addPopup("+1 LIFE", pk.x, py - 22, def.color);
      } else {
        addScore(250);
        addPopup("REPAIR +250", pk.x, py - 22, def.color);
      }
    }
  }

  function checkPickups() {
    const p = s.player;
    const py = playerFeetY();
    for (const pk of s.pickups) {
      if (!pk.active) continue;
      if (Math.abs(p.x - pk.x) > 13) continue;
      if (Math.abs(py - floorY(pk.floor)) > 10) continue;
      collectPickup(pk);
    }
  }

  // ---------- Lifts ----------

  function updateCars(dt) {
    const elevSpeed = ELEV_SPEED * (s.effects.speed > 0 ? 1.2 : 1);
    for (const car of s.cars) {
      if (!car.moving) continue;
      const ty = floorY(car.targetFloor);
      if (car.y < ty - 0.5) {
        car.y = Math.min(ty, car.y + elevSpeed * dt);
      } else if (car.y > ty + 0.5) {
        car.y = Math.max(ty, car.y - elevSpeed * dt);
      }
      if (Math.abs(car.y - ty) < 0.5) {
        car.y = ty;
        car.floor = car.targetFloor;
        car.moving = false;
        if (s.player.mode === "ride" && s.player.shaft === car.shaft) {
          s.player.floor = car.floor;
        }
      }
    }
  }

  function stepFloorFrom(floor, ay) {
    // axisY is -1 for UP and +1 for DOWN; floors increase upward.
    const nf = floor - Math.sign(ay);
    return Math.max(0, Math.min(s.levelCfg.floors - 1, nf));
  }

  function boardOrRide(car, ay) {
    const p = s.player;
    p.mode = "ride";
    p.shaft = car.shaft;
    p.x = car.x + car.w / 2;
    const nf = stepFloorFrom(p.floor, ay);
    if (nf !== car.floor) {
      car.targetFloor = nf;
      car.moving = true;
    }
  }

  // ---------- Player movement ----------

  function tryDeliver(input) {
    if (!isHit(input, A)) return false;
    const p = s.player;
    if (p.mode !== "walk") return false;
    for (const d of s.doors) {
      if (d.delivered) continue;
      if (d.floor !== p.floor) continue;
      if (Math.abs(d.x - p.x) > DELIVER_RADIUS) continue;
      d.delivered = true;
      s.delivered += 1;
      const q = quota();
      const gained = addScore(300 + s.level * 100);
      burst(d.x, floorY(d.floor) - 16, "#ffdd55", 10, 58);
      burst(d.x, floorY(d.floor) - 16, "#69f0ae", 6, 42);
      addPopup(`+${gained}`, d.x, floorY(d.floor) - 36, "#ffe27a");
      if (s.levelCfg.boss && s.delivered === q - 1 && s.boss && !s.boss.enraged) {
        s.boss.enraged = true;
        s.boss.timer = Math.min(s.boss.timer, 1.4);
        if (s.boss.boltCd > 0.8) s.boss.boltCd = 0.8;
        setFlash(`PACKAGE ${s.delivered}/${q} — VOSS ALERTED!`, 1.5, "#ff7a6a");
      } else {
        setFlash(`PACKAGE ${s.delivered}/${q} DELIVERED`, 1.2, "#ffe27a");
      }
      if (s.delivered >= q) {
        if (s.level < TOTAL_LEVELS) finishLevel();
        else win();
      }
      return true;
    }
    return false;
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    const cfg = s.levelCfg;
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    const speedMul = s.effects.speed > 0 ? 1.55 : 1;

    if (p.mode === "walk") {
      if (ax !== 0) p.facing = ax;
      p.moving = ax !== 0;

      let nx = p.x + ax * WALK_SPEED * speedMul * dt;
      for (const car of s.cars) {
        const sh = cfg.shafts[car.shaft];
        const atFloor = carAtFloor(car, p.floor);
        if (!atFloor && nx > sh.x - 2 && nx < sh.x + sh.w + 2) {
          if (p.x <= sh.x + sh.w / 2) nx = Math.min(nx, sh.x - 2);
          else nx = Math.max(nx, sh.x + sh.w + 2);
        }
      }
      p.x = Math.max(14, Math.min(306, nx));

      let onCarIdx = -1;
      for (const car of s.cars) {
        const sh = cfg.shafts[car.shaft];
        if (p.x > sh.x && p.x < sh.x + sh.w && carAtFloor(car, p.floor)) {
          onCarIdx = car.shaft;
          break;
        }
      }

      if (ay !== 0 && s.callCd <= 0) {
        if (onCarIdx >= 0) {
          boardOrRide(s.cars[onCarIdx], ay);
          s.callCd = CALL_CD;
        } else {
          for (const car of s.cars) {
            const sh = cfg.shafts[car.shaft];
            if (Math.abs(p.x - (sh.x + sh.w / 2)) < 22) {
              if (carAtFloor(car, p.floor)) {
                boardOrRide(car, ay);
              } else {
                car.targetFloor = p.floor;
                car.moving = true;
                setFlash("LIFT CALLED", 0.7, cfg.theme.accent);
              }
              s.callCd = 0.28;
              break;
            }
          }
        }
      }
    } else {
      // Riding a lift.
      p.moving = false;
      const car = s.cars[p.shaft];
      const sh = cfg.shafts[car.shaft];
      p.x = sh.x + sh.w / 2;
      p.floor = car.floor;
      if (!car.moving) {
        if (ax !== 0) {
          p.mode = "walk";
          p.facing = ax;
          p.x = Math.max(14, Math.min(306, ax < 0 ? sh.x - 4 : sh.x + sh.w + 4));
          p.moving = true;
        } else if (ay !== 0 && s.callCd <= 0) {
          const nf = stepFloorFrom(car.floor, ay);
          if (nf !== car.floor) {
            car.targetFloor = nf;
            car.moving = true;
          }
          s.callCd = CALL_CD;
        }
      }
    }

    if (s.mode === "playing" && s.phase === "play") {
      tryDeliver(input);
    }
  }

  // ---------- Enemies and hazards ----------

  function updateHazards(dt) {
    const cfg = s.levelCfg;

    // Guards and elite patrols.
    for (const g of s.guards) {
      g.x += g.dir * g.speed * dt;
      if (g.x >= g.hi) {
        g.x = g.hi;
        g.dir = -1;
      } else if (g.x <= g.lo) {
        g.x = g.lo;
        g.dir = 1;
      }
    }

    // Guard dogs: patrol fast with a brief sniff pause each cycle.
    for (const d of s.dogs) {
      d.phase += dt;
      const cycle = (d.cycle ?? 2.8) + (d.lo % 5) * 0.11;
      const mod = ((d.phase % cycle) + cycle) % cycle;
      d.sniffing = mod > cycle - 0.55;
      if (!d.sniffing) {
        d.x += d.dir * d.speed * dt;
        if (d.x >= d.hi) {
          d.x = d.hi;
          d.dir = -1;
        } else if (d.x <= d.lo) {
          d.x = d.lo;
          d.dir = 1;
        }
      }
    }

    // Cameras sweep their beams across the walkway.
    for (const cam of s.cameras) {
      if (cam.cd > 0) cam.cd = Math.max(0, cam.cd - dt);
      cam.beamX = cam.x + Math.sin(s.anim * cam.speed + cam.phase) * cam.range;
    }

    // Scanner lasers sweep along floor corridors and pulse on/off.
    for (const l of s.lasers) {
      const span = l.max - l.min;
      const p = ((s.anim * l.speed + l.phase * 40) % (span * 2) + span * 2) % (span * 2);
      l.x = span <= 0 ? l.min : p <= span ? l.min + p : l.max - (p - span);
      const period = l.cycle ?? 2.4;
      const shift = l.phase * 0.7;
      l.on = ((s.anim + shift) % period + period) % period < period * (l.onFrac ?? 0.7);
    }

    // Penthouse moving laser grid: sweeping beams across the vault floor.
    for (const b of s.gridBars) {
      const span = b.max - b.min;
      const p = ((s.anim * b.speed + (b.phase ?? 0) * 40) % (span * 2) + span * 2) % (span * 2);
      b.x = span <= 0 ? b.min : p <= span ? b.min + p : b.max - (p - span);
      b.y = floorY(Number.isFinite(b.floor) ? b.floor : cfg.floors - 1);
    }

    if (s.boss) updateBoss(dt);

    // Boss stun bolts.
    for (const bolt of s.bolts) {
      bolt.x += bolt.dir * bolt.speed * dt;
      bolt.life -= dt;
      if (bolt.x < 82 || bolt.x > 230) bolt.life = 0;
    }
    if (s.bolts.length) s.bolts = s.bolts.filter((b) => b.life > 0);

    // Pickup respawns.
    for (const pk of s.pickups) {
      if (pk.active) continue;
      pk.respawnTimer -= dt;
      if (pk.respawnTimer <= 0) {
        pk.active = true;
        pk.respawnTimer = 0;
      }
    }
  }

  function updateBoss(dt) {
    const b = s.boss;
    if (!b) return;
    b.speed = b.enraged ? 58 : 44;

    if (b.state === "patrol") {
      b.x += b.dir * b.speed * dt;
      if (b.x <= b.lo) {
        b.x = b.lo;
        b.dir = 1;
      } else if (b.x >= b.hi) {
        b.x = b.hi;
        b.dir = -1;
      }
      b.timer -= dt;
      b.boltCd -= dt;
      if (b.timer <= 0) {
        b.state = "windup";
        b.timer = b.chargeWindup;
        const p = s.player;
        if (Math.abs(playerFeetY() - floorY(b.floor)) < 18) {
          b.dir = p.x < b.x ? -1 : 1;
        }
      }
      if (b.boltCd <= 0) {
        const p = s.player;
        const sameFloor = Math.abs(playerFeetY() - floorY(b.floor)) < 18;
        const inHall = p.x > 84 && p.x < 228;
        if (sameFloor && inHall) {
          const dir = b.dir;
          s.bolts.push({
            x: b.x + dir * 13,
            y: floorY(b.floor) - 12,
            floor: b.floor,
            dir,
            speed: b.enraged ? 112 : 88,
            life: 1.15,
          });
          b.boltCd = b.enraged ? 2.0 : 2.8;
        } else {
          b.boltCd = 0.25;
        }
      }
    } else if (b.state === "windup") {
      b.timer -= dt;
      if (b.timer <= 0) {
        b.state = "charge";
        b.timer = b.chargeTime;
      }
    } else if (b.state === "charge") {
      b.timer -= dt;
      b.x += b.dir * b.chargeSpeed * dt;
      if (b.x <= b.lo) {
        b.x = b.lo;
        b.state = "stun";
        b.timer = b.stunTime;
        burst(b.x, floorY(b.floor) - 16, "#ffcf5a", 8, 55);
      } else if (b.x >= b.hi) {
        b.x = b.hi;
        b.state = "stun";
        b.timer = b.stunTime;
        burst(b.x, floorY(b.floor) - 16, "#ffcf5a", 8, 55);
      } else if (b.timer <= 0) {
        b.state = "stun";
        b.timer = b.stunTime;
      }
    } else {
      b.timer -= dt;
      if (b.timer <= 0) {
        b.state = "patrol";
        b.timer = b.enraged ? 2.6 : 3.4;
      }
    }
  }

  function checkHazards(dt) {
    if (s.mode !== "playing" || s.phase !== "play") return;
    const p = s.player;
    const py = playerFeetY();
    const hidden = s.effects.cloak > 0;

    if (!hidden && p.invuln <= 0) {
      for (const g of s.guards) {
        if (Math.abs(py - floorY(g.floor)) < 14 && Math.abs(g.x - p.x) < (g.elite ? 11 : 10)) {
          if (damagePlayer(g.elite ? "ELITE PATROL HIT!" : "PATROL HIT!")) return;
        }
      }
      for (const d of s.dogs) {
        if (Math.abs(py - floorY(d.floor)) < 12 && Math.abs(d.x - p.x) < 9) {
          if (damagePlayer("GUARD DOG!")) return;
        }
      }
      for (const l of s.lasers) {
        if (!l.on) continue;
        if (Math.abs(py - floorY(l.floor)) < 14 && Math.abs(l.x - p.x) < 5) {
          if (damagePlayer("SCANNER LASER!")) return;
        }
      }
      for (const b of s.gridBars) {
        const barFloor = Number.isFinite(b.floor) ? b.floor : s.levelCfg.floors - 1;
        if (Math.abs(py - floorY(barFloor)) < 14 && Math.abs(b.x - p.x) < 5) {
          if (damagePlayer("LASER GRID!")) return;
        }
      }
      if (s.boss) {
        const b = s.boss;
        if (
          Math.abs(py - floorY(b.floor)) < 16 &&
          Math.abs(b.x - p.x) < (b.state === "charge" ? 15 : 12)
        ) {
          if (damagePlayer(b.state === "charge" ? "VOSS CHARGE!" : "SECURITY CHIEF!")) return;
        }
        for (const bolt of s.bolts) {
          if (Math.abs(py - floorY(bolt.floor)) < 14 && Math.abs(bolt.x - p.x) < 9) {
            bolt.life = 0;
            if (damagePlayer("VOSS TASER!")) return;
          }
        }
      }
    }

    for (const cam of s.cameras) {
      const onFloor = Math.abs(py - floorY(cam.floor)) < 14;
      const inBeam = Math.abs(p.x - cam.beamX) < 12;
      cam.detecting = !hidden && p.invuln <= 0 && onFloor && inBeam && cam.cd <= 0;
      if (!hidden && p.invuln <= 0 && onFloor && inBeam && cam.cd <= 0) {
        cam.charge += dt;
        if (cam.charge >= 0.55) {
          cam.charge = 0;
          cam.cd = 2.6;
          s.time -= 4;
          burst(cam.beamX, floorY(cam.floor) - 10, "#ff5a4d", 10, 60);
          setFlash("CAMERA ALARM! -4 SEC", 1.2, "#ff7a6a");
          addPopup("-4 SEC", cam.beamX, floorY(cam.floor) - 26, "#ff7a6a");
          if (s.time <= 0) {
            s.time = 0;
            gameOver(s.levelCfg.fail);
            return;
          }
        }
      } else {
        cam.charge = Math.max(0, cam.charge - dt * 1.6);
      }
    }
  }

  // ---------- Update ----------

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }
    if (s.particles.length) s.particles = s.particles.filter((p) => p.life > 0);
  }

  function updatePopups(dt) {
    for (const p of s.popups) {
      p.life -= dt;
      p.y -= 18 * dt;
    }
    if (s.popups.length) s.popups = s.popups.filter((p) => p.life > 0);
  }

  function update(input, dt) {
    const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;

    if (s.mode === "title") {
      // Title animation only; gameplay input is ignored.
      s.anim += step;
      return;
    }

    if (s.mode !== "playing") {
      s.anim += step;
      updateParticles(step);
      updatePopups(step);
      if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
      return;
    }

    s.anim += step;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
    updateParticles(step);
    updatePopups(step);

    if (s.phase === "clear") {
      s.clearTimer -= step;
      if (s.clearTimer <= 0) loadLevel(s.level + 1, { skipIntro: false });
      return;
    }

    if (s.phase !== "play") return;

    if (s.introTimer > 0) s.introTimer = Math.max(0, s.introTimer - step);
    s.callCd = Math.max(0, s.callCd - step);
    s.time -= step;
    if (s.time <= 0) {
      s.time = 0;
      gameOver(s.levelCfg.fail);
      return;
    }

    updateEffects(step);
    updateHazards(step);
    if (s.mode !== "playing") return;
    updateCars(step);
    updatePlayer(input, step);
    if (s.mode !== "playing" || s.phase !== "play") return;

    checkPickups();
    checkHazards(step);
    if (s.mode !== "playing") return;
  }

  // ---------- Rendering helpers ----------

  function drawPackageIcon(ctx, x, y, color) {
    box(ctx, x, y, 10, 9, color);
    box(ctx, x + 4, y, 2, 9, "#7a431d");
    box(ctx, x, y + 3, 10, 2, "#7a431d");
    box(ctx, x + 1, y + 6, 3, 2, "#ffe27a");
  }

  function drawCheck(ctx, x, y, color) {
    box(ctx, x, y, 2, 2, color);
    box(ctx, x + 2, y + 2, 2, 2, color);
    box(ctx, x + 4, y, 2, 2, color);
    box(ctx, x + 6, y - 2, 2, 2, color);
  }

  function drawCourier(ctx, x, feetY, facing, moving) {
    const ix = Math.round(x);
    const iy = Math.round(feetY);
    ctx.globalAlpha = 0.4;
    box(ctx, ix - 7, iy - 1, 14, 3, "#000000");
    ctx.globalAlpha = 1;
    // legs
    box(ctx, ix - 4, iy - 6, 3, 6, "#27364a");
    box(ctx, ix + 1, iy - 6, 3, 6, "#27364a");
    const step = moving && Math.floor(s.anim * 10) % 2 === 0;
    if (step) box(ctx, ix - 5, iy - 2, 4, 2, "#1a2534");
    // jacket
    box(ctx, ix - 5, iy - 16, 10, 11, "#2fa4a8");
    box(ctx, ix - 5, iy - 8, 10, 3, "#1f7a80");
    box(ctx, ix - 1, iy - 15, 2, 8, "#cfe0ef");
    // courier badge
    box(ctx, ix + (facing > 0 ? 2 : -4), iy - 14, 2, 2, "#ffe27a");
    // arm
    box(ctx, ix + (facing > 0 ? 4 : -7), iy - 14, 3, 6, "#2fa4a8");
    box(ctx, ix + (facing > 0 ? 5 : -7), iy - 9, 2, 3, "#ffd9ad");
    // head
    box(ctx, ix - 4, iy - 22, 8, 6, "#ffd9ad");
    // cap
    box(ctx, ix - 5, iy - 24, 10, 3, "#1f7a80");
    box(ctx, ix + (facing > 0 ? 2 : -6), iy - 22, 4, 2, "#1f7a80");
    // eye
    box(ctx, ix + (facing > 0 ? 2 : -3), iy - 20, 1, 2, "#1a1a22");
    // parcel backpack
    const bx = facing > 0 ? ix - 11 : ix + 6;
    box(ctx, bx, iy - 18, 5, 10, "#b56b2e");
    box(ctx, bx, iy - 18, 5, 2, "#e09a4c");
    box(ctx, bx + 2, iy - 13, 2, 2, "#ffe27a");
  }

  function drawGuard(ctx, g, th) {
    const gy = floorY(g.floor);
    const x = Math.round(g.x);
    // flashlight cone
    ctx.globalAlpha = 0.2;
    box(ctx, g.dir > 0 ? x + 6 : x - 26, gy - 12, 20, 5, g.elite ? "#ff9f9f" : "#ffe27a");
    ctx.globalAlpha = 1;
    // shadow
    ctx.globalAlpha = 0.35;
    box(ctx, x - 7, gy - 1, 14, 3, "#000000");
    ctx.globalAlpha = 1;
    // legs
    const walk = Math.floor(s.anim * 7 + g.floor * 3) % 2 === 0;
    box(ctx, x - 4, gy - 5, 3, 5, "#222a38");
    box(ctx, x + 1, gy - 5, 3, 5, "#222a38");
    if (walk) box(ctx, x - 5, gy - 2, 4, 2, "#2f3a4c");
    // coat
    const coat = g.elite ? "#b23a5c" : th.guardCoat;
    const coatDark = g.elite ? "#7a2440" : th.guardCoatDark;
    box(ctx, x - 5, gy - 15, 10, 11, coat);
    box(ctx, x - 5, gy - 6, 10, 2, coatDark);
    if (g.elite) {
      // shoulder plates + crimson sash
      box(ctx, x - 7, gy - 15, 3, 3, "#ffcf5a");
      box(ctx, x + 4, gy - 15, 3, 3, "#ffcf5a");
      box(ctx, x - 1, gy - 14, 2, 8, "#ffcf5a");
    }
    // arm + torch
    box(ctx, x + (g.dir > 0 ? 4 : -7), gy - 12, 3, 5, coat);
    box(ctx, x + (g.dir > 0 ? 7 : -9), gy - 13, 2, 3, "#d9d2a8");
    // head
    box(ctx, x - 4, gy - 21, 8, 6, g.elite ? "#e8be92" : th.guardSkin);
    // cap
    const cap = g.elite ? "#2a1638" : th.guardCap;
    box(ctx, x - 5, gy - 23, 10, 3, cap);
    box(ctx, x + (g.dir > 0 ? 3 : -6), gy - 21, 3, 1, cap);
    if (g.elite) {
      box(ctx, x - 5, gy - 22, 10, 1, "#ffcf5a");
      box(ctx, x + (g.dir > 0 ? 1 : -3), gy - 19, 3, 1, "#ff5a4d");
    } else {
      box(ctx, x + (g.dir > 0 ? 1 : -2), gy - 19, 1, 1, "#1a1a22");
    }
  }

  function drawDog(ctx, d, th) {
    const gy = floorY(d.floor);
    const x = Math.round(d.x);
    const dir = d.dir;
    ctx.globalAlpha = 0.35;
    box(ctx, x - 9, gy - 1, 18, 2, "#000000");
    ctx.globalAlpha = 1;
    const trot = !d.sniffing && Math.floor(s.anim * 12 + d.x * 0.05) % 2 === 0;
    const hy = d.sniffing ? 2 : 0;
    // tail
    const tx = dir > 0 ? x - 11 : x + 8;
    box(ctx, tx, gy - 12 + (trot ? 0 : -2), 3, 2, "#2a2330");
    box(ctx, tx + (dir > 0 ? -2 : 2), gy - 14 + (trot ? 1 : -1), 2, 2, "#2a2330");
    // body
    box(ctx, x - 8, gy - 11, 16, 7, "#3b2f3a");
    box(ctx, x - 7, gy - 12, 14, 2, "#51404c");
    // security vest / harness
    box(ctx, x - 5, gy - 10, 10, 5, "#7a2a3e");
    box(ctx, x - 4, gy - 9, 8, 1, "#ffcf5a");
    // legs
    box(ctx, x - 6, gy - 5, 2, 5, "#2a2330");
    box(ctx, x + 4, gy - 5, 2, 5, "#2a2330");
    if (trot) {
      box(ctx, x - 3, gy - 4, 2, 4, "#2a2330");
      box(ctx, x + 1, gy - 4, 2, 4, "#2a2330");
    }
    // head
    const hx = dir > 0 ? x + 7 : x - 15;
    box(ctx, hx, gy - 13 + hy, 8, 7, "#463642");
    box(ctx, hx + (dir > 0 ? 6 : -2), gy - 10 + hy, 4, 3, "#5a4653");
    // ear
    box(ctx, hx + (dir > 0 ? 1 : 4), gy - 16 + hy, 3, 3, "#2a2330");
    // eye + collar
    box(ctx, hx + (dir > 0 ? 4 : 2), gy - 11 + hy, 1, 1, "#ff5a4d");
    box(ctx, hx + (dir > 0 ? 0 : 3), gy - 8 + hy, 5, 1, "#ffcf5a");
    if (d.sniffing) {
      box(ctx, hx + (dir > 0 ? 8 : -3), gy - 8 + hy, 2, 2, "#ffcf5a");
    }
    if (th.carStyle === "steel") {
      // Records Floor dogs have a tiny scanner tag blink.
      if (Math.floor(s.anim * 5 + d.x * 0.02) % 2 === 0) {
        box(ctx, x - 1, gy - 16, 2, 2, "#69f0ae");
      }
    }
  }

  function drawCamera(ctx, cam, th) {
    const gy = floorY(cam.floor);
    const mountY = gy - 34;
    const x = Math.round(cam.x);
    const bx = cam.beamX;

    // Beam cone.
    const hidden = s.effects.cloak > 0;
    const alert = cam.cd > 0;
    const detecting = cam.detecting || cam.charge > 0;
    const beamColor = hidden ? "#5f7aa8" : alert || detecting ? "#ff5a4d" : "#ffe27a";
    ctx.globalAlpha = hidden ? 0.1 : alert || detecting ? 0.3 : 0.17;
    for (let k = 0; k < 8; k++) {
      const t = (k + 1) / 8;
      const yy = mountY + 4 + (gy - 2 - (mountY + 4)) * t;
      const cx = x + (bx - x) * t;
      const half = 3 + t * 8;
      box(ctx, cx - half, yy, half * 2, 2, beamColor);
    }
    ctx.globalAlpha = hidden ? 0.25 : 0.75;
    box(ctx, bx - 9, gy - 2, 18, 2, beamColor);
    ctx.globalAlpha = 1;

    // Bracket and housing.
    box(ctx, x - 2, mountY - 9, 4, 8, th.slabDark);
    box(ctx, x - 8, mountY - 5, 16, 10, "#202838");
    box(ctx, x - 7, mountY - 4, 14, 2, th.slabHi);
    box(ctx, x - 3, mountY - 2, 6, 5, "#0a1018");
    box(ctx, x - 1, mountY - 1, 2, 3, beamColor);
    // Detection little bar.
    const chargeW = Math.min(1, cam.charge / 0.55) * 10;
    if (cam.cd > 0) {
      box(ctx, x - 6, mountY - 11, 12, 3, "#5a2028");
      box(ctx, x - 5, mountY - 10, 10, 1, "#ff5a4d");
    } else if (chargeW > 0.5) {
      box(ctx, x - 5, mountY - 11, 10, 3, "#1a2433");
      box(ctx, x - 5, mountY - 10, chargeW, 1, "#ffcf5a");
    }
  }

  function drawLaser(ctx, l, th) {
    const gy = floorY(l.floor);
    const x = Math.round(l.x);
    const top = gy - 26;
    // emitters
    box(ctx, x - 3, top - 3, 6, 3, th.slabHi);
    box(ctx, x - 3, gy - 1, 6, 2, th.slabDark);
    if (l.on) {
      ctx.globalAlpha = 0.25;
      box(ctx, x - 3, top, 6, 26, "#ff3b3b");
      ctx.globalAlpha = 1;
      box(ctx, x - 1, top, 2, 26, "#ff5a4d");
      box(ctx, x - 1, top, 1, 26, "#ffd0c0");
      box(ctx, x - 2, top - 1, 4, 2, "#ffcf5a");
      box(ctx, x - 2, gy - 2, 4, 2, "#ffcf5a");
    } else {
      ctx.globalAlpha = 0.35;
      for (let yy = top; yy < gy; yy += 4) {
        box(ctx, x, yy, 1, 2, "#7a3a4a");
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawGridBars(ctx, b, th) {
    const gy = Math.round(b.y);
    const x = Math.round(b.x);
    const top = gy - 26;
    // floor + ceiling emitter rails for the moving grid.
    ctx.globalAlpha = 0.25;
    box(ctx, x - 3, top, 6, 26, b.glow);
    ctx.globalAlpha = 1;
    box(ctx, x - 1, top, 2, 26, b.glow);
    box(ctx, x - 1, top, 1, 26, "#fff0f8");
    box(ctx, x - 3, top - 3, 6, 3, th.slabHi);
    box(ctx, x - 3, gy - 1, 6, 2, th.slabDark);
    box(ctx, x - 2, top - 2, 4, 1, b.glow);
    box(ctx, x - 2, gy - 1, 4, 1, b.glow);
  }

  function drawGridRails(ctx, cfg, th) {
    if (!cfg.gridBars || cfg.gridBars.length === 0) return;
    const g = cfg.gridBars[0];
    const barFloor = Number.isFinite(g.floor) ? g.floor : cfg.floors - 1;
    const gy = floorY(barFloor);
    const y = gy - 27;
    ctx.globalAlpha = 0.7;
    box(ctx, g.min - 8, y, g.max - g.min + 16, 2, th.slabDark);
    box(ctx, g.min - 8, y, g.max - g.min + 16, 1, th.brick);
    box(ctx, g.min - 10, y - 2, 6, 6, th.slabHi);
    box(ctx, g.max + 4, y - 2, 6, 6, th.slabHi);
    box(ctx, g.min - 8, y - 1, 2, 4, th.accent);
    box(ctx, g.max + 6, y - 1, 2, 4, th.accent);
    ctx.globalAlpha = 1;
  }

  function drawBoss(ctx, cfg, th) {
    const b = s.boss;
    if (!b) return;
    const gy = floorY(b.floor);
    const x = Math.round(b.x);
    const enraged = b.enraged;
    const charging = b.state === "charge";
    const windup = b.state === "windup";
    const stunned = b.state === "stun";
    const walk = b.state === "patrol" && Math.floor(s.anim * 8) % 2 === 0;
    const flash = (windup || enraged) && Math.floor(s.anim * 14) % 2 === 0;

    // Shadow
    ctx.globalAlpha = 0.4;
    box(ctx, x - 10, gy - 1, 20, 3, "#000000");
    ctx.globalAlpha = 1;

    // Charge streaks / aura
    if (charging) {
      ctx.globalAlpha = 0.4;
      for (let k = 1; k <= 3; k++) {
        box(ctx, x - b.dir * (16 + k * 7), gy - 28 + k * 5, 10, 2, "#ff5a4d");
      }
      ctx.globalAlpha = 1;
    }
    if (enraged) {
      ctx.globalAlpha = 0.22 + 0.1 * Math.sin(s.anim * 12);
      box(ctx, x - 12, gy - 38, 24, 38, "#ff3b5a");
      ctx.globalAlpha = 1;
    }

    // Legs / boots
    box(ctx, x - 6, gy - 10, 5, 10, "#1a1226");
    box(ctx, x + 1, gy - 10, 5, 10, "#1a1226");
    if (walk) {
      box(ctx, x - 8, gy - 2, 6, 2, "#0e0a18");
      box(ctx, x + 2, gy - 2, 6, 2, "#0e0a18");
    } else {
      box(ctx, x - 7, gy - 2, 5, 2, "#0e0a18");
      box(ctx, x + 2, gy - 2, 5, 2, "#0e0a18");
    }

    // Long security coat
    const coat = flash ? "#ffd0d0" : enraged ? "#7a1f3a" : "#5a2440";
    const coatDark = enraged ? "#4a1024" : "#3a1630";
    box(ctx, x - 8, gy - 26, 16, 17, coat);
    box(ctx, x - 9, gy - 16, 18, 7, coatDark);
    box(ctx, x - 1, gy - 25, 2, 15, "#ffcf5a");
    // crimson sash
    box(ctx, x - 8, gy - 24, 3, 11, "#b23a5c");
    box(ctx, x - 7, gy - 21, 3, 2, "#ffcf5a");
    // shoulders
    box(ctx, x - 10, gy - 27, 20, 4, coatDark);
    box(ctx, x - 11, gy - 28, 4, 3, "#ffcf5a");
    box(ctx, x + 7, gy - 28, 4, 3, "#ffcf5a");
    // arms
    const armSide = b.dir > 0 ? 1 : -1;
    box(ctx, x + armSide * 10, gy - 24, 3, 9, coat);
    box(ctx, x + armSide * 10, gy - 16, 3, 3, "#e8be92");

    // Head
    box(ctx, x - 5, gy - 33, 10, 7, "#e8be92");
    // Peak cap
    box(ctx, x - 7, gy - 36, 14, 4, "#2a1638");
    box(ctx, x - 7, gy - 33, 14, 1, "#ffcf5a");
    box(ctx, x + (b.dir > 0 ? 6 : -9), gy - 32, 4, 2, "#2a1638");
    // eyes / visor glint
    box(ctx, x + (b.dir > 0 ? 1 : -4), gy - 30, 3, 1, enraged || windup ? "#ff3b3b" : "#1a1a22");
    // Stun stars
    if (stunned) {
      for (let k = 0; k < 3; k++) {
        const ang = s.anim * 6 + k * 2.1;
        const sx = x + Math.cos(ang) * 9;
        const sy = gy - 40 + Math.sin(ang) * 3;
        box(ctx, sx, sy, 2, 2, "#ffe27a");
      }
    }
    if (windup) {
      box(ctx, x + b.dir * 13, gy - 30, 3, 8, "#ff5a4d");
      box(ctx, x + b.dir * 13, gy - 37, 3, 4, "#ff5a4d");
    }

    // Name tag
    const label = enraged ? "VOSS — ALERTED!" : "HEAD OF SECURITY";
    const labelColor = enraged ? "#ff7a6a" : "#ffcf5a";
    box(ctx, x - 28, gy - 48, 56, 9, "#050810");
    ctx.fillStyle = labelColor;
    ctx.font = "bold 6px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(label, x, gy - 47);
    void cfg;
    void th;
  }

  function drawBolts(ctx) {
    for (const bolt of s.bolts) {
      const x = Math.round(bolt.x);
      const y = Math.round(floorY(bolt.floor) - 12);
      ctx.globalAlpha = 0.35;
      box(ctx, x - 5, y - 5, 10, 10, "#ff9f5a");
      ctx.globalAlpha = 1;
      box(ctx, x - 3, y - 3, 6, 6, "#ffcf5a");
      box(ctx, x - 1, y - 1, 2, 2, "#fff8e0");
      box(ctx, x - 5, y - 1, 2, 2, "#ff5a4d");
      box(ctx, x + 3, y - 1, 2, 2, "#ff5a4d");
    }
  }

  function drawPickups(ctx, cfg, th) {
    for (const pk of s.pickups) {
      if (!pk.active) continue;
      const gy = floorY(pk.floor);
      const def = PICKUP_TYPES[pk.type];
      const bob = Math.round(Math.sin(s.anim * 3 + pk.idx * 1.7) * 2);
      const x = pk.x;
      const y = gy - 22 + bob;

      ctx.globalAlpha = 0.2 + 0.08 * Math.sin(s.anim * 4 + pk.idx);
      box(ctx, x - 12, y - 5, 24, 21, def.color);
      ctx.globalAlpha = 1;
      ctx.globalAlpha = 0.32;
      box(ctx, x - 8, gy - 1, 16, 2, "#000000");
      ctx.globalAlpha = 1;

      // Briefcase handle
      box(ctx, x - 4, y - 5, 8, 2, def.color);
      box(ctx, x - 5, y - 4, 2, 2, def.color);
      box(ctx, x + 3, y - 4, 2, 2, def.color);
      // Briefcase body
      box(ctx, x - 7, y - 3, 14, 11, def.dark);
      box(ctx, x - 7, y - 3, 14, 2, def.color);
      box(ctx, x - 6, y - 1, 12, 8, def.color);
      box(ctx, x - 5, y, 10, 6, def.dark);
      // Icon
      switch (pk.type) {
        case "cloak":
          box(ctx, x - 3, y + 1, 2, 4, def.light);
          box(ctx, x - 1, y, 4, 2, def.light);
          box(ctx, x + 1, y + 2, 2, 3, def.light);
          break;
        case "speed":
          box(ctx, x, y, 2, 2, def.light);
          box(ctx, x - 2, y + 2, 3, 2, def.light);
          box(ctx, x - 2, y + 3, 2, 2, def.light);
          box(ctx, x - 1, y + 5, 2, 1, def.light);
          break;
        case "extra":
          box(ctx, x - 3, y, 6, 6, def.light);
          box(ctx, x - 1, y + 1, 2, 3, def.dark);
          box(ctx, x, y + 3, 2, 1, def.dark);
          break;
        case "shield":
          box(ctx, x - 4, y, 8, 2, def.light);
          box(ctx, x - 3, y + 2, 6, 2, def.light);
          box(ctx, x - 2, y + 4, 4, 1, def.light);
          box(ctx, x - 1, y + 5, 2, 1, def.light);
          break;
        case "double":
          ctx.fillStyle = def.light;
          ctx.font = "bold 7px monospace";
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText("x2", x, y + 1);
          break;
        case "repair":
          box(ctx, x - 1, y, 2, 6, def.light);
          box(ctx, x - 3, y + 2, 6, 2, def.light);
          break;
        default:
          break;
      }
    }
  }

  function drawPlayer(ctx, cfg, th) {
    const p = s.player;
    const feet = playerFeetY();
    const moving = p.mode === "ride" ? s.cars[p.shaft].moving : !!p.moving;

    if (s.effects.speed > 0 && moving) {
      ctx.globalAlpha = 0.35;
      box(ctx, p.x - p.facing * 10 - 4, feet - 16, 6, 2, "#69f0ae");
      box(ctx, p.x - p.facing * 14 - 4, feet - 8, 7, 2, "#69f0ae");
      ctx.globalAlpha = 1;
    }

    if (s.effects.cloak > 0) {
      ctx.globalAlpha = 0.42;
      drawCourier(ctx, p.x, feet, p.facing, moving);
      ctx.globalAlpha = 1;
      const shimmer = Math.floor(s.anim * 8) % 2 === 0;
      ctx.globalAlpha = 0.75;
      box(ctx, p.x - 6, feet - 28 + (shimmer ? 0 : 1), 12, 1, "#b48cff");
      box(ctx, p.x - 8, feet - 24, 16, 1, "#d9c8ff");
      box(ctx, p.x - 7, feet - 4, 14, 1, "#b48cff");
      ctx.globalAlpha = 1;
    } else if (!(p.invuln > 0 && Math.floor(s.anim * 18) % 2 === 0)) {
      drawCourier(ctx, p.x, feet, p.facing, moving);
    }

    if (s.effects.speed > 0) {
      box(ctx, Math.round(p.x) - 4, Math.round(feet) - 2, 4, 2, "#69f0ae");
      box(ctx, Math.round(p.x) + 1, Math.round(feet) - 2, 4, 2, "#69f0ae");
    }

    if (s.effects.shield) {
      const pulse = 0.72 + 0.2 * Math.sin(s.anim * 7);
      ctx.globalAlpha = pulse;
      const ix = Math.round(p.x);
      const iy = Math.round(feet);
      box(ctx, ix - 13, iy - 30, 26, 2, "#7fe9ff");
      box(ctx, ix - 13, iy - 30, 2, 30, "#7fe9ff");
      box(ctx, ix + 11, iy - 30, 2, 30, "#7fe9ff");
      box(ctx, ix - 11, iy - 2, 22, 2, "#7fe9ff");
      box(ctx, ix - 14, iy - 19, 2, 6, "#e0fbff");
      box(ctx, ix + 12, iy - 19, 2, 6, "#e0fbff");
      ctx.globalAlpha = 1;
    }
    void cfg;
    void th;
  }

  function drawShadowBlob(ctx, x, gy) {
    ctx.globalAlpha = 0.35;
    box(ctx, x - 9, gy - 1, 18, 2, "#000000");
    ctx.globalAlpha = 1;
  }

  // ---------- Scene rendering ----------

  function drawRooms(ctx, cfg, th) {
    for (let f = 0; f < cfg.floors; f++) {
      const gy = floorY(f);
      const top = f === cfg.floors - 1 ? HUD_H : floorY(f + 1) + 4;
      const roomH = gy - top;
      if (roomH <= 0) continue;
      box(ctx, 8, top, W - 16, roomH, f % 2 === 0 ? th.wallA : th.wallB);

      if (th.carStyle === "brass") {
        // Lobby: warm brick bands, framed city windows, wall sconces.
        for (let y = top + 7; y < gy - 4; y += 10) {
          box(ctx, 8, y, W - 16, 1, th.brick);
          const off = (Math.floor((y - top) / 10) % 2) * 12;
          for (let x = 14 + off; x < W - 10; x += 24) {
            box(ctx, x, y, 1, 9, th.brick);
          }
        }
        for (let k = 0; k < 4; k++) {
          const wx = 96 + k * 32;
          if (wx > 214) continue;
          const wy = top + 9;
          box(ctx, wx - 1, wy - 1, 20, 15, th.brick);
          box(ctx, wx, wy, 18, 13, th.glass);
          const lit = (f * 3 + k) % 4 !== 1;
          if (lit) {
            box(ctx, wx + 1, wy + 5, 16, 7, th.glassDim);
            box(ctx, wx + 2, wy + 8, 4, 4, th.glassLit);
            box(ctx, wx + 8, wy + 6, 3, 6, th.glassLit);
            box(ctx, wx + 13, wy + 9, 3, 3, th.glassDim);
          } else {
            box(ctx, wx + 1, wy + 9, 16, 3, th.glassDim);
          }
          box(ctx, wx + 8, wy, 2, 13, th.brick);
          box(ctx, wx, wy + 6, 18, 1, th.brick);
        }
        // Sconces.
        for (const sx of [28, 292]) {
          box(ctx, sx, top + 12, 3, 6, "#3a2f22");
          box(ctx, sx - 1, top + 10, 5, 3, "#ffcf5a");
          ctx.globalAlpha = 0.16;
          box(ctx, sx - 4, top + 13, 11, 9, "#ffe27a");
          ctx.globalAlpha = 1;
        }
        if (f === 0) {
          // Lobby entrance mat, plant, and reception counter silhouette.
          box(ctx, 20, gy - 2, 28, 2, th.accent);
          box(ctx, 14, gy - 12, 6, 10, "#5a4634");
          box(ctx, 12, gy - 22, 10, 10, "#2f6a4a");
          box(ctx, 14, gy - 25, 6, 4, "#3f8a62");
          box(ctx, 286, gy - 14, 18, 12, "#3a2f22");
          box(ctx, 284, gy - 16, 22, 3, "#5a4634");
          box(ctx, 292, gy - 24, 6, 8, "#8fa3b8");
          box(ctx, 293, gy - 27, 4, 3, "#cfe0ef");
        }
      } else if (th.carStyle === "steel") {
        // Records Floor: archive shelves, hanging fluorescents, crates.
        box(ctx, 8, top + 3, W - 16, 2, th.brick);
        for (let x = 14; x < W - 28; x += 26) {
          const sw = 22;
          const sh = Math.min(24, roomH - 10);
          if (sh < 10) continue;
          box(ctx, x, top + 5, sw, sh, th.glass);
          box(ctx, x, top + 5, sw, 1, th.slabHi);
          box(ctx, x, top + 5 + Math.floor(sh / 2), sw, 1, th.brick);
          for (let k = 0; k < 4; k++) {
            const spineColor = (x + k + f) % 5 === 0 ? th.accent2 : (x + k) % 3 === 0 ? th.accent : th.slabHi;
            box(ctx, x + 2 + k * 5, top + 8, 3, 5, spineColor);
            box(ctx, x + 2 + k * 5, top + 8 + Math.floor(sh / 2), 3, 4, k % 2 === 0 ? th.slabHi : th.accent);
          }
        }
        // Hanging tube lamps.
        for (const lx of [86, 190]) {
          const flick = Math.floor(s.anim * 9 + lx) % 17 !== 0;
          box(ctx, lx, top + 2, 2, 3, th.slabDark);
          box(ctx, lx - 12, top + 5, 28, 2, flick ? "#d9fff0" : "#3a5a50");
          if (flick) {
            ctx.globalAlpha = 0.1;
            box(ctx, lx - 16, top + 7, 36, 7, "#bff6e0");
            ctx.globalAlpha = 1;
          }
        }
        if (f === 0) {
          // File crates near the entrance.
          box(ctx, 14, gy - 9, 14, 9, "#4a3a2a");
          box(ctx, 14, gy - 10, 14, 2, "#7a5a3a");
          box(ctx, 17, gy - 7, 8, 2, th.accent2);
        }
      } else {
        // Penthouse: panoramic night windows, gold trim, velvet wainscot.
        box(ctx, 8, top + 4, W - 16, Math.max(10, roomH - 14), "#120a26");
        // Window panes with stars and distant skyline.
        for (let pane = 0; pane < 8; pane++) {
          const px = 12 + pane * 38;
          box(ctx, px, top + 5, 34, Math.max(8, roomH - 17), th.glass);
          for (let k = 0; k < 3; k++) {
            const sx = px + 3 + ((pane * 7 + k * 11) % 26);
            const sy = top + 8 + ((pane * 5 + k * 7) % Math.max(4, roomH - 28));
            const tw = (Math.floor(s.anim * 2 + pane + k) % 4) !== 0;
            if (tw) box(ctx, sx, sy, 1, 1, k === 0 ? th.accent2 : "#d9c8ff");
          }
          // Tiny distant skyline.
          for (let k = 0; k < 4; k++) {
            const bh = 3 + ((pane + k * 3) % 5);
            const bw = 4 + ((k + pane) % 3);
            const bx2 = px + 2 + k * 8;
            const baseY = gy - 9;
            if (bx2 + bw <= px + 34) {
              box(ctx, bx2, baseY - bh, bw, bh, "#1e1438");
              if ((pane + k) % 3 === 0) box(ctx, bx2 + 1, baseY - bh + 1, 1, 1, th.glassLit);
            }
          }
          box(ctx, px + 34, top + 4, 2, Math.max(8, roomH - 15), th.brick);
        }
        box(ctx, 8, top + 3, W - 16, 2, th.accent2);
        box(ctx, 8, gy - 9, W - 16, 9, th.brick);
        box(ctx, 8, gy - 9, W - 16, 1, th.accent);
        if (f === 0) {
          // Marble floor runner.
          box(ctx, 20, gy - 2, W - 40, 2, "#4a2a66");
          box(ctx, 26, gy - 2, W - 52, 1, th.accent);
        }
      }
    }
  }

  function drawExterior(ctx, cfg, th) {
    box(ctx, 0, HUD_H, 8, H - HUD_H, th.exterior);
    box(ctx, W - 8, HUD_H, 8, H - HUD_H, th.exterior);
    box(ctx, 8, HUD_H, 2, H - HUD_H, th.slabDark);
    box(ctx, W - 10, HUD_H, 2, H - HUD_H, th.slabDark);
    for (let f = 0; f < cfg.floors; f++) {
      const gy = floorY(f);
      const lit = f % 2 === 0;
      box(ctx, 2, gy - 22, 4, 6, lit ? th.extWindow : th.extWindowDim);
      box(ctx, W - 6, gy - 22, 4, 6, lit ? th.extWindowDim : th.extWindow);
    }
  }

  function drawSlabs(ctx, cfg, th) {
    const shafts = cfg.shafts;
    for (let f = 0; f < cfg.floors; f++) {
      const gy = floorY(f);
      let prev = 8;
      for (const sh of shafts) {
        if (sh.x > prev) {
          box(ctx, prev, gy, sh.x - prev, 4, th.slab);
          box(ctx, prev, gy, sh.x - prev, 1, th.slabHi);
          box(ctx, prev, gy + 3, sh.x - prev, 1, th.slabDark);
        }
        prev = Math.max(prev, sh.x + sh.w);
      }
      if (prev < W - 8) {
        box(ctx, prev, gy, W - 8 - prev, 4, th.slab);
        box(ctx, prev, gy, W - 8 - prev, 1, th.slabHi);
        box(ctx, prev, gy + 3, W - 8 - prev, 1, th.slabDark);
      }
    }
    // Ground / foundation below the lobby floor.
    const groundY = floorY(0) + 4;
    box(ctx, 8, groundY, W - 16, H - groundY, th.bgOuter);
    if (th.carStyle === "brass") {
      for (let x = 16; x < W - 16; x += 24) box(ctx, x, groundY + 6, 12, 2, th.wallA);
      box(ctx, 26, floorY(0) + 1, 20, 3, th.accent);
    } else if (th.carStyle === "steel") {
      for (let x = 16; x < W - 16; x += 32) {
        box(ctx, x, groundY + 5, 20, 2, th.wallA);
        box(ctx, x + 3, groundY + 9, 2, 2, th.accent);
      }
    } else {
      for (let x = 14; x < W - 14; x += 28) {
        box(ctx, x, groundY + 6, 16, 1, th.wallB);
        box(ctx, x + 4, groundY + 10, 8, 1, th.brick);
      }
      box(ctx, 20, floorY(0) + 1, W - 40, 2, "#4a2a66");
    }
  }

  function drawShafts(ctx, cfg, th) {
    const topY = HUD_H;
    const bottomY = floorY(0);
    for (const sh of cfg.shafts) {
      box(ctx, sh.x, topY, sh.w, bottomY - topY, th.shaft);
      box(ctx, sh.x + 2, topY, 2, bottomY - topY, th.shaftRail);
      box(ctx, sh.x + sh.w - 4, topY, 2, bottomY - topY, th.shaftRail);
      box(ctx, sh.x, topY, 1, bottomY - topY, th.shaftEdge);
      box(ctx, sh.x + sh.w - 1, topY, 1, bottomY - topY, th.shaftEdge);
      for (let f = 0; f < cfg.floors; f++) {
        box(ctx, sh.x, floorY(f) - 1, sh.w, 2, th.shaftEdge);
        box(ctx, sh.x + 3, floorY(f) - 8, 2, 6, th.shaftRail);
        box(ctx, sh.x + sh.w - 5, floorY(f) - 8, 2, 6, th.shaftRail);
        // floor number tick
        const numColor = th.carStyle === "brass" ? th.accent2 : th.accent;
        box(ctx, sh.x + 8, floorY(f) - 12, 8, 2, numColor);
        for (let t = 0; t < f; t++) box(ctx, sh.x + 9 + t * 2, floorY(f) - 16, 1, 2, numColor);
      }
    }
  }

  function drawCars(ctx, cfg, th) {
    for (const car of s.cars) {
      const cx = car.x;
      const top = Math.round(car.y) - 26;
      const moving = car.moving;
      // cable
      box(ctx, cx + 11, HUD_H, 2, Math.max(0, top - HUD_H), th.frameRail);

      if (th.carStyle === "brass") {
        // Brass lobby lift.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        box(ctx, cx + 1, top + 2, 22, 1, th.frameDark);
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 1, top + 23, 22, 3, th.slab);
        // decorative cage bars
        box(ctx, cx + 7, top + 5, 1, 17, th.frameDark);
        box(ctx, cx + 16, top + 5, 1, 17, th.frameDark);
        box(ctx, cx + 10, top + 5, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
        box(ctx, cx + 10, top + 19, 4, 2, th.frameDark);
      } else if (th.carStyle === "steel") {
        // Records Floor steel service lift with hazard stripes.
        box(ctx, cx + 1, top, 22, 3, th.frame);
        for (let h = 0; h < 5; h++) {
          box(ctx, cx + 2 + h * 4, top, 2, 3, h % 2 === 0 ? th.frameDark : th.frame);
        }
        box(ctx, cx + 3, top + 3, 18, 20, moving ? th.frameInnerMove : th.frameInner);
        box(ctx, cx + 1, top + 3, 2, 23, th.frameRail);
        box(ctx, cx + 21, top + 3, 2, 23, th.frameRail);
        // mesh grate
        for (let gy2 = top + 7; gy2 < top + 21; gy2 += 4) {
          box(ctx, cx + 4, gy2, 16, 1, th.frameDark);
        }
        box(ctx, cx + 1, top + 23, 22, 3, "#d9c34a");
        for (let s2 = 0; s2 < 4; s2++) {
          box(ctx, cx + 2 + s2 * 5, top + 23, 2, 3, "#1a1a1a");
        }
        box(ctx, cx + 10, top + 4, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
      } else {
        // Penthouse glass lift.
        box(ctx, cx + 1, top, 22, 2, th.frame);
        box(ctx, cx + 3, top + 2, 18, 21, moving ? th.frameInnerMove : th.frameInner);
        ctx.globalAlpha = 0.35;
        box(ctx, cx + 4, top + 3, 16, 19, th.frame);
        ctx.globalAlpha = 1;
        box(ctx, cx + 1, top + 2, 2, 24, th.frameRail);
        box(ctx, cx + 21, top + 2, 2, 24, th.frameRail);
        // glass reflections
        box(ctx, cx + 6, top + 5, 1, 14, th.frameRail);
        box(ctx, cx + 9, top + 8, 1, 7, th.frameRail);
        box(ctx, cx + 16, top + 6, 1, 11, th.frameDark);
        box(ctx, cx + 1, top + 24, 22, 2, th.frameDark);
        box(ctx, cx + 10, top + 3, 4, 2, moving ? th.frameGlowMove : th.frameGlow);
        // magenta undercarriage glow
        ctx.globalAlpha = 0.25;
        box(ctx, cx + 2, top + 26, 20, 3, th.frameGlow);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawDoors(ctx, cfg, th) {
    for (const d of s.doors) {
      const gy = floorY(d.floor);
      const x = d.x;
      const y = gy - 27;
      box(ctx, x - 11, y - 2, 22, 31, "#0b111c");
      if (d.delivered) {
        box(ctx, x - 9, y, 18, 27, th.doorDone);
        box(ctx, x - 9, y, 18, 2, th.doorDoneAccent);
        box(ctx, x - 9, y, 2, 27, th.doorDoneAccent);
        box(ctx, x + 7, y, 2, 27, th.doorDoneAccent);
        drawCheck(ctx, x - 5, y + 9, "#b9ffe0");
        if (d.vault) {
          box(ctx, x - 11, y - 2, 22, 1, "#ffe27a");
          box(ctx, x - 11, y + 27, 22, 1, "#ffe27a");
        }
      } else {
        const blink = Math.floor(s.anim * 4) % 2 === 0;
        box(ctx, x - 9, y, 18, 27, th.doorIdle);
        box(ctx, x - 9, y, 18, 2, blink ? th.doorAccent : th.slabHi);
        box(ctx, x - 9, y, 2, 27, blink ? th.doorAccent : th.slabHi);
        box(ctx, x + 7, y, 2, 27, blink ? th.doorAccent : th.slabHi);
        box(ctx, x - 3, y + 6, 6, 17, "#4a3a2a");
        if (th.carStyle === "steel") {
          box(ctx, x - 3, y + 10, 6, 2, th.doorAccent);
          box(ctx, x - 3, y + 15, 6, 2, th.doorAccent);
          box(ctx, x - 1, y + 19, 2, 2, "#ffe27a");
        } else if (th.carStyle === "glass") {
          box(ctx, x - 3, y + 8, 6, 12, "#241a3a");
          box(ctx, x - 1, y + 12, 2, 4, "#ffe27a");
        } else {
          box(ctx, x - 1, y + 12, 2, 2, "#ffe27a");
        }
        if (d.vault) {
          // Vault wheel emblem and gold frame.
          box(ctx, x - 11, y - 2, 22, 1, "#ffe27a");
          box(ctx, x - 11, y + 27, 22, 1, "#ffe27a");
          const wx = x;
          const wy = y + 5;
          box(ctx, wx - 4, wy, 8, 1, "#ffe27a");
          box(ctx, wx - 4, wy + 5, 8, 1, "#ffe27a");
          box(ctx, wx - 5, wy + 1, 1, 4, "#ffe27a");
          box(ctx, wx + 4, wy + 1, 1, 4, "#ffe27a");
          box(ctx, wx - 1, wy + 1, 2, 4, "#ffe27a");
        }
        const bob = Math.round(Math.sin(s.anim * 4 + x) * 1.5);
        drawPackageIcon(ctx, x - 5, y - 14 + bob, d.vault ? "#ffe27a" : th.doorAccent);
        if (d.vault) {
          box(ctx, x - 6, y - 16 + bob, 12, 1, "#ffe27a");
        }
      }
    }
    void cfg;
  }

  function drawHud(ctx, cfg, th) {
    const q = cfg.doors.length;
    box(ctx, 0, 0, W, HUD_H, th.hudBg);
    box(ctx, 0, HUD_H - 1, W, 1, th.hudLine);
    box(ctx, 0, 0, W, 1, th.accent);

    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = th.hudText;
    ctx.font = "bold 8px monospace";
    ctx.fillText("PKG", 4, 7);
    for (let i = 0; i < q; i++) {
      const done = i < s.delivered;
      drawPackageIcon(ctx, 28 + i * 11, 6, done ? "#69f0ae" : "#5a4a32");
      if (done) {
        box(ctx, 31 + i * 11, 9, 2, 2, "#0b2a22");
        box(ctx, 33 + i * 11, 11, 2, 2, "#0b2a22");
      }
    }

    const sec = Math.max(0, Math.ceil(s.time));
    const urgent = sec <= 10 && s.phase === "play";
    const blink = urgent && Math.floor(s.anim * 6) % 2 === 0;
    ctx.fillStyle = urgent ? (blink ? "#ff5a4d" : "#ffb0a0") : th.hudText;
    ctx.fillText("TIME", 78, 7);
    ctx.fillStyle = urgent ? "#ffcf5a" : "#ffe27a";
    ctx.fillText(String(sec).padStart(2, "0"), 108, 7);
    box(ctx, 73, 9, 3, 5, th.hudSub);

    for (let i = 0; i < BASE_LIVES; i++) {
      const lx = 140 + i * 11;
      ctx.fillStyle = i < s.lives ? "#ffcf5a" : "#34404f";
      ctx.fillRect(lx, 8, 8, 4);
      ctx.fillRect(lx + 1, 6, 6, 2);
    }

    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(5, "0"), W - 4, 6);

    // Active bonus strip under the HUD.
    const fx = [];
    if (s.effects.cloak > 0) fx.push({ text: `CLOAK ${Math.ceil(s.effects.cloak)}`, color: PICKUP_TYPES.cloak.color });
    if (s.effects.speed > 0) fx.push({ text: `SPD ${Math.ceil(s.effects.speed)}`, color: PICKUP_TYPES.speed.color });
    if (s.effects.double > 0) fx.push({ text: `X2 ${Math.ceil(s.effects.double)}`, color: PICKUP_TYPES.double.color });
    if (s.effects.shield) fx.push({ text: "SHIELD", color: PICKUP_TYPES.shield.color });
    if (fx.length > 0) {
      let total = 0;
      for (const f of fx) total += f.text.length * 4.3 + 6;
      box(ctx, 6, HUD_H + 2, total + 6, 11, "#050a14");
      box(ctx, 6, HUD_H + 2, total + 6, 1, th.hudLine);
      let cx = 10;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = "bold 7px monospace";
      for (const f of fx) {
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, cx, HUD_H + 5);
        cx += f.text.length * 4.3 + 6;
      }
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  function drawHint(ctx, cfg, th) {
    let hint = "D-PAD MOVE / RIDE LIFTS   A DELIVER";
    if (cfg.theme.carStyle === "steel") hint = "D-PAD MOVE / RIDE   A DELIVER   AVOID DOGS, CAMERAS & LASERS";
    else if (cfg.theme.carStyle === "glass") hint = "D-PAD MOVE / RIDE   A DELIVER   DODGE VOSS & THE LASER GRID";
    ctx.fillStyle = th.hint;
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(hint, W / 2, 230);
    ctx.textAlign = "left";
  }

  function drawParticlesAndPopups(ctx) {
    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0.2, pt.life / pt.maxLife);
      box(ctx, pt.x, pt.y, pt.size, pt.size, pt.color);
    }
    ctx.globalAlpha = 1;
    for (const p of s.popups) {
      ctx.globalAlpha = Math.max(0.15, Math.min(1, p.life / 0.4));
      ctx.fillStyle = "#050810";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(p.text, p.x + 1, p.y + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  function renderScene(ctx) {
    const cfg = s.levelCfg;
    const th = cfg.theme;
    box(ctx, 0, 0, W, H, th.bgOuter);
    drawRooms(ctx, cfg, th);
    drawExterior(ctx, cfg, th);
    drawDoors(ctx, cfg, th);
    drawShafts(ctx, cfg, th);
    drawSlabs(ctx, cfg, th);
    drawCars(ctx, cfg, th);
    drawGridRails(ctx, cfg, th);
    for (const l of s.lasers) drawLaser(ctx, l, th);
    for (const b of s.gridBars) drawGridBars(ctx, b, th);
    for (const cam of s.cameras) drawCamera(ctx, cam, th);
    for (const g of s.guards) {
      drawShadowBlob(ctx, Math.round(g.x), floorY(g.floor));
      drawGuard(ctx, g, th);
    }
    for (const d of s.dogs) drawDog(ctx, d, th);
    drawBoss(ctx, cfg, th);
    drawPickups(ctx, cfg, th);
    drawPlayer(ctx, cfg, th);
    drawBolts(ctx);
    drawParticlesAndPopups(ctx);
    drawHud(ctx, cfg, th);
    drawHint(ctx, cfg, th);
  }

  // ---------- Banners and overlays ----------

  function drawIntroBanner(ctx) {
    const cfg = s.levelCfg;
    const th = cfg.theme;
    const a = Math.min(1, s.introTimer * 2.2);
    ctx.globalAlpha = Math.max(0.25, a);
    box(ctx, 30, 28, 260, 48, "#050a14");
    box(ctx, 30, 28, 260, 1, th.accent);
    box(ctx, 30, 75, 260, 1, th.accent);
    ctx.globalAlpha = 1;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = th.accent;
    ctx.font = "bold 8px monospace";
    ctx.fillText(`FLOOR ${s.level} / ${TOTAL_LEVELS}  ·  ${quota()} PARCELS`, W / 2, 33);
    ctx.fillStyle = th.accent2;
    ctx.font = "bold 13px monospace";
    ctx.fillText(cfg.name, W / 2, 44);
    ctx.fillStyle = th.hudSub;
    ctx.font = "bold 7px monospace";
    ctx.fillText(cfg.sub.toUpperCase(), W / 2, 62);
    ctx.textAlign = "left";
  }

  function drawClearBanner(ctx) {
    const cfg = s.levelCfg;
    const th = cfg.theme;
    const next = LEVELS[s.level];
    ctx.globalAlpha = 0.4;
    box(ctx, 0, 0, W, H, "#020610");
    ctx.globalAlpha = 1;
    box(ctx, 38, 66, 244, 94, "#050a14");
    box(ctx, 38, 66, 244, 2, "#69f0ae");
    box(ctx, 38, 158, 244, 2, th.accent);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#69f0ae";
    ctx.font = "bold 15px monospace";
    ctx.fillText("FLOOR CLEAR!", W / 2, 75);
    ctx.fillStyle = th.hudText;
    ctx.font = "bold 9px monospace";
    ctx.fillText(cfg.name, W / 2, 98);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 9px monospace";
    ctx.fillText(`TIME BONUS +${s.clearBonus}`, W / 2, 114);
    ctx.fillStyle = th.accent;
    ctx.font = "bold 7px monospace";
    ctx.fillText(`NEXT: FLOOR ${s.level + 1} — ${next ? next.name : ""}`, W / 2, 132);
    ctx.fillStyle = th.hudSub;
    ctx.fillText(`SCORE ${Math.floor(s.score)}   LIVES ${s.lives}`, W / 2, 143);
    ctx.textAlign = "left";
  }

  function drawFlash(ctx) {
    if (s.flash <= 0) return;
    const text = s.flashText;
    const w = Math.max(120, Math.min(268, text.length * 6 + 18));
    const x = Math.round((W - w) / 2);
    const y = 24;
    ctx.globalAlpha = Math.min(1, s.flash * 2);
    box(ctx, x, y, w, 15, "#050a14");
    box(ctx, x, y, w, 1, s.flashColor);
    box(ctx, x, y + 14, w, 1, s.flashColor);
    ctx.fillStyle = s.flashColor;
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(text, W / 2, y + 3);
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
  }

  function renderOverOverlay(ctx) {
    ctx.globalAlpha = 0.68;
    box(ctx, 0, 0, W, H, "#040712");
    ctx.globalAlpha = 1;
    box(ctx, 44, 82, 232, 78, "#0a1226");
    box(ctx, 44, 82, 232, 2, "#ff5a4d");
    box(ctx, 44, 158, 232, 2, "#5a2630");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ff7a6a";
    ctx.font = "bold 15px monospace";
    ctx.fillText("MIDNIGHT LOCKOUT", W / 2, 91);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 9px monospace";
    ctx.fillText(s.message || "GAME OVER", W / 2, 116);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`SCORE ${Math.floor(s.score)}   FLOOR ${s.level}/${TOTAL_LEVELS}`, W / 2, 134);
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "bold 7px monospace";
    ctx.fillText("MARA NEEDS ONE MORE TRY", W / 2, 147);
    ctx.textAlign = "left";
  }

  function renderEnding(ctx) {
    renderScene(ctx);
    ctx.globalAlpha = 0.78;
    box(ctx, 0, 0, W, H, "#040712");
    ctx.globalAlpha = 1;
    box(ctx, 14, 20, 292, 200, "#0a1226");
    box(ctx, 14, 20, 292, 2, "#ffe27a");
    box(ctx, 14, 218, 292, 2, "#ff6ad5");
    box(ctx, 18, 24, 284, 1, "#2fa4a8");

    // Tiny clock emblem.
    ctx.globalAlpha = 1;
    pixelCircle(ctx, 38, 42, 9, "#ffe27a");
    pixelCircle(ctx, 38, 42, 7, "#0a1226");
    box(ctx, 37, 36, 2, 6, "#ffe27a");
    box(ctx, 38, 41, 4, 2, "#ffe27a");

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 14px monospace";
    ctx.fillText("PARCELS DELIVERED", 54, 31);
    ctx.fillStyle = "#69f0ae";
    ctx.font = "bold 8px monospace";
    ctx.fillText("TOWER NOCTURNE — 12:00 AM", 54, 49);

    // Story beat.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "8px monospace";
    for (let i = 0; i < ENDING_LINES.length; i++) {
      ctx.fillText(ENDING_LINES[i], 30, 74 + i * 12);
    }

    box(ctx, 28, 138, 264, 1, "#3a4a5e");
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "bold 7px monospace";
    ctx.fillText("ROUTE: LOBBY & LIFTS > RECORDS FLOOR > PENTHOUSE VAULT", 30, 146);

    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 10px monospace";
    ctx.fillText(`FINAL SCORE ${Math.floor(s.score)}`, 30, 163);
    ctx.fillStyle = "#69f0ae";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`ENDING BONUS +${s.finalBonus}   LIVES ${s.lives}`, 30, 178);

    ctx.fillStyle = "#ff6ad5";
    ctx.font = "bold 8px monospace";
    ctx.fillText("THE CITY SLEEPS. THE COURIER IS GONE.", 30, 197);
    ctx.fillStyle = "#8fa3b8";
    ctx.font = "bold 7px monospace";
    ctx.fillText("LDL-018  MIDNIGHT COURIER", 30, 208);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  // ---------- Title screen ----------

  function renderTitle(ctx) {
    const anim = s.anim;
    const th = THEME_LOBBY;
    // Night sky bands.
    const bands = th.titleSky;
    const bandH = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) {
      box(ctx, 0, i * bandH, W, bandH, bands[i]);
    }

    // Twinkling stars.
    for (const st of TITLE_STARS) {
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(anim * 2.2 + st.phase));
      ctx.globalAlpha = tw;
      box(ctx, st.x, st.y, st.big ? 2 : 1, st.big ? 2 : 1, st.gold ? "#ffe27a" : "#d9ecff");
    }
    ctx.globalAlpha = 1;

    // Slanted rain.
    ctx.globalAlpha = 0.2;
    for (let i = 0; i < 26; i++) {
      const y = (anim * 105 + i * 41) % 250 - 10;
      const x = (i * 59 + 11 + y * 0.18) % 330 - 8;
      box(ctx, x, y, 1, 5, "#a8d8ff");
    }
    ctx.globalAlpha = 1;

    // Clock-moon on the right.
    const clx = 270;
    const cly = 92;
    pixelCircle(ctx, clx, cly, 19, "#0a1024");
    pixelCircle(ctx, clx, cly, 17, "#ffcf5a");
    pixelCircle(ctx, clx, cly, 14, "#fff2c4");
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      box(ctx, clx + Math.cos(a) * 11 - 1, cly + Math.sin(a) * 11 - 1, 2, 2, "#7a5a2a");
    }
    // Hands near midnight with a ticking second hand.
    box(ctx, clx - 3, cly - 9, 2, 8, "#3a2a1a");
    box(ctx, clx - 1, cly - 11, 5, 2, "#3a2a1a");
    const secA = anim * 1.4 - Math.PI / 2;
    for (let k = 2; k <= 11; k += 1) {
      box(ctx, clx + Math.cos(secA) * k, cly + Math.sin(secA) * k, 2, 2, "#b23a5c");
    }
    box(ctx, clx - 2, cly - 2, 4, 4, "#3a2a1a");

    // Distant skyline.
    for (let i = 0; i < 8; i++) {
      const bw = 22 + ((i * 7) % 18);
      const bh = 26 + ((i * 13) % 34);
      const bx = 4 + i * 41;
      box(ctx, bx, 178 - bh, bw, bh, i % 2 === 0 ? "#0c1730" : "#0a1328");
      for (let wy = 178 - bh + 5; wy < 174; wy += 9) {
        for (let wx = bx + 4; wx < bx + bw - 3; wx += 8) {
          const lit = (wx * 3 + wy * 7 + i) % 5 === 0;
          if (lit) box(ctx, wx, wy, 2, 3, i % 3 === 0 ? "#ffcf5a" : "#69f0ae");
        }
      }
    }

    // Tower Nocturne silhouette (center).
    const tx = 122;
    box(ctx, tx, 116, 76, 62, "#0b1730");
    box(ctx, 132, 92, 56, 24, "#0c1a36");
    box(ctx, 144, 70, 32, 22, "#0d1d3c");
    box(ctx, 158, 56, 4, 14, "#0d1d3c");
    box(ctx, 150, 66, 20, 4, "#0d1d3c");
    box(ctx, tx, 116, 76, 2, "#2fa4a8");
    box(ctx, 132, 92, 56, 2, "#2fa4a8");
    box(ctx, 144, 70, 32, 2, "#2fa4a8");
    // Roof beacon.
    const beacon = Math.floor(anim * 2.4) % 2 === 0;
    box(ctx, 158, 52, 4, 4, beacon ? "#ff5a4d" : "#7a2a30");
    if (beacon) {
      ctx.globalAlpha = 0.25;
      box(ctx, 154, 48, 12, 12, "#ff5a4d");
      ctx.globalAlpha = 1;
    }

    // Tower windows.
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        if (c === 2) continue;
        const wx = tx + 8 + c * 13;
        const wy = 122 + r * 10;
        const flick = (c * 5 + r * 3) % 4 !== 0 && Math.floor(anim * 1.5 + c + r * 2) % 9 !== 0;
        box(ctx, wx, wy, 6, 5, flick ? ((c + r) % 3 === 0 ? "#ffcf5a" : "#2fa4a8") : "#0a1428");
      }
    }
    for (let c = 0; c < 4; c++) {
      const wx = 138 + c * 11;
      box(ctx, wx, 98, 5, 5, (c + Math.floor(anim * 1.2)) % 3 === 0 ? "#ffcf5a" : "#142c4a");
    }
    for (let c = 0; c < 3; c++) {
      const wx = 148 + c * 8;
      box(ctx, wx, 76, 4, 4, c === 1 ? "#ffe27a" : "#142c4a");
    }

    // Animated tower lifts inside the silhouette.
    for (let i = 0; i < 2; i++) {
      const sx = i === 0 ? 136 : 176;
      box(ctx, sx, 100, 8, 78, "#060d1a");
      box(ctx, sx, 100, 1, 78, "#1e3352");
      box(ctx, sx + 7, 100, 1, 78, "#1e3352");
      const phase = anim * (0.8 + i * 0.15) + i * 2.1;
      const cy = 112 + Math.round((0.5 + 0.5 * Math.sin(phase)) * 50);
      box(ctx, sx + 1, cy, 6, 8, i === 0 ? "#ffcf5a" : "#7fe9ff");
      box(ctx, sx + 2, cy + 2, 4, 3, "#0b1730");
      ctx.globalAlpha = 0.3;
      box(ctx, sx, cy - 3, 8, 14, i === 0 ? "#ffcf5a" : "#7fe9ff");
      ctx.globalAlpha = 1;
    }

    // Rooftop ledge with Mara and her parcel.
    box(ctx, 0, 178, W, 4, "#060a16");
    box(ctx, 0, 178, W, 1, "#2a3a55");
    drawCourier(ctx, 60, 178, 1, false);
    const glow = 0.35 + 0.25 * Math.sin(anim * 5);
    ctx.globalAlpha = glow;
    box(ctx, 74, 154, 18, 18, "#ffe27a");
    ctx.globalAlpha = 1;
    drawPackageIcon(ctx, 78, 158, "#ffcf5a");

    // Logo panel.
    box(ctx, 16, 8, 288, 46, "#070d1e");
    box(ctx, 16, 8, 288, 1, "#ffcf5a");
    box(ctx, 16, 53, 288, 1, "#2fa4a8");
    box(ctx, 16, 8, 1, 46, "#3a4a5e");
    box(ctx, 303, 8, 1, 46, "#3a4a5e");
    drawPackageIcon(ctx, 28, 24, "#ffcf5a");
    drawPackageIcon(ctx, 282, 24, "#2fa4a8");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.font = "bold 21px monospace";
    ctx.fillStyle = "#0a1428";
    ctx.fillText("MIDNIGHT COURIER", W / 2 + 2, 17);
    ctx.fillStyle = "#1f7a80";
    ctx.fillText("MIDNIGHT COURIER", W / 2 + 1, 16);
    ctx.fillStyle = "#fff0b8";
    ctx.fillText("MIDNIGHT COURIER", W / 2, 15);
    ctx.fillStyle = "#2fa4a8";
    ctx.font = "bold 8px monospace";
    ctx.fillText("T O W E R   N O C T U R N E", W / 2, 39);

    // Tagline.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.fillText("THREE SEALED PARCELS. ONE MIDNIGHT TOWER.", W / 2, 60);

    // Story + controls panel.
    box(ctx, 12, 182, 296, 25, "#070d1e");
    box(ctx, 12, 182, 296, 1, "#2a3a55");
    box(ctx, 12, 206, 296, 1, "#2a3a55");
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.fillText("Mara must deliver three sealed parcels across Tower Nocturne", W / 2, 185);
    ctx.fillText("before the clock strikes twelve. Ride lifts. Dodge security.", W / 2, 195);

    ctx.fillStyle = "#ffcf5a";
    ctx.font = "bold 8px monospace";
    ctx.fillText("D-PAD: MOVE / RIDE LIFTS    A: INTERACT / DELIVER", W / 2, 210);

    // Press prompt.
    const press = Math.floor(anim * 2.2) % 2 === 0;
    ctx.fillStyle = press ? "#ffe27a" : "#9a7f4a";
    ctx.font = "bold 12px monospace";
    ctx.fillText("PRESS A / START", W / 2, 221);

    ctx.fillStyle = "#4f6382";
    ctx.font = "bold 6px monospace";
    ctx.fillText("LDL-018  ·  ORIGINAL CARTRIDGE  ·  TOWER NOCTURNE AT MIDNIGHT", W / 2, 235);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  // ---------- Public render / state ----------

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.globalAlpha = 1;

    if (s.mode === "title") {
      renderTitle(ctx);
    } else if (s.mode === "won") {
      renderEnding(ctx);
    } else if (s.mode === "over") {
      renderScene(ctx);
      renderOverOverlay(ctx);
    } else {
      renderScene(ctx);
      if (s.phase === "clear") drawClearBanner(ctx);
      else if (s.introTimer > 0) drawIntroBanner(ctx);
      if (s.flash > 0) drawFlash(ctx);
    }

    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    let label = "TOWER NOCTURNE";
    if (s.mode === "title") {
      label = "TOWER NOCTURNE";
    } else if (s.mode === "won") {
      label = "ALL PARCELS DELIVERED";
    } else if (s.mode === "over") {
      label = "LOCKOUT";
    } else if (s.phase === "clear") {
      label = `FLOOR ${s.level} CLEAR`;
    } else {
      const fx = [];
      if (s.effects.cloak > 0) fx.push("CLOAK");
      if (s.effects.speed > 0) fx.push("SPD");
      if (s.effects.double > 0) fx.push("X2");
      if (s.effects.shield) fx.push("SHIELD");
      label = `PKG ${s.delivered}/${quota()}${s.levelCfg.name ? ` · ${s.levelCfg.name}` : ""}${
        fx.length ? ` · ${fx.join(" ")}` : ""
      }`;
    }
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: s.level,
      levels: TOTAL_LEVELS,
      lives: s.lives,
      time: Math.max(0, Math.ceil(s.time)),
      label,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, update, render, getState, startRun };
}
