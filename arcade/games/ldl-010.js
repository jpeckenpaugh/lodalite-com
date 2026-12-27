// LDL-010 Skyshield — Wave 3 campaign slice (Worlds 1-2, Cycles, story beats)
// Skyshield: the floating islands' last shield engineer.
// Steer the Aegis Reticle and keep the Drift Isles aloft.
// World 1 (Drift Isles): 1-1 Cloudbreak, 1-2 Thunder Run, 1-3 Solar Storm.
// World 2 (Aurora Reach): 2-1 Frostlight Gate (safe B tutorial),
//   2-2 Vesper's Gale (rival Vesper Kite), 2-3 Aurora Maw (Colossus climax).
// Controls: D-pad moves the reticle, A raises an interception field,
//   B fires a wide Surge Pulse (World 2 mastery verb; A alone still clears).

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text, drawPixelArt } from "../engine/draw.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
} from "../engine/progression.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 18;
const TOTAL_LEVELS = 6;
const CHECKPOINT_VERSION = 1;

// Transition / story beat timings (seconds). Gameplay freezes while a beat runs;
// clear/complete beats are skippable with A/B after their skip delay.
const LOSS_BEAT_TIME = 0.95;
const DEFEAT_BEAT_TIME = 1.8;
const CLEAR_BEAT_TIME = 2.75;
const WORLD_CLEAR_BEAT_TIME = 3.1;
const COMPLETE_BEAT_TIME = 3.5;
const CLEAR_PRE_DELAY = 0.28;
const CLEAR_SKIP_DELAY = 0.45;
const COMPLETE_SKIP_DELAY = 0.85;

const SURGE_COOLDOWN = 4.2;
const SURGE_RADIUS = 76;
const SURGE_LIFE = 0.5;

const RETICLE_SPEED = 146;
const RETICLE_MIN_X = 9;
const RETICLE_MAX_X = W - 9;
const RETICLE_MIN_Y = HUD_H + 9;
const RETICLE_MAX_Y = H - 10;

const BLAST_COOLDOWN = 0.44;
const BLAST_RADIUS = 50;
const BLAST_LIFE = 0.42;
const CHAIN_RADIUS = 30;
const CHAIN_LIFE = 0.26;
const MAX_CHAIN_DEPTH = 2;
const EXTEND_MULT = 1.42;
const RAPID_MULT = 0.48;
const SLOW_MULT = 0.55;
const TOKEN_PICK_RADIUS = 15;

const ISLAND_W = 46;
const ISLAND_HP = 3;

const EFFECTS = {
  extend: { name: "EXTENDED FIELD", short: "E", color: "#7fe9ff", duration: 12 },
  rapid: { name: "RAPID RECHARGE", short: "R", color: "#ffe27a", duration: 12 },
  slow: { name: "SLOW TIME", short: "T", color: "#c7a6ff", duration: 9 },
  double: { name: "SCORE X2", short: "2", color: "#a6ff9a", duration: 11 },
  repair: { name: "ISLAND REPAIRED", short: "+", color: "#8dffb0", duration: 0 },
  surge: { name: "SURGE READY", short: "B", color: "#bff6ff", duration: 0 },
};

const ISLAND_PALETTE_GREEN = {
  rock: "#3b3552",
  rockDark: "#2a2740",
  rockLight: "#5a5178",
  top: "#3d7a68",
  topLight: "#67c39a",
  topHi: "#a6efc4",
  edge: "#254f47",
  grass: "#8ee6b4",
  beacon: "#7fd4ff",
  beaconHi: "#d4f6ff",
  beaconBase: "#3f6fa8",
  glow: "rgba(90,200,255,0.18)",
  thruster: "#7fe3ff",
};

const ISLAND_PALETTE_STORM = {
  rock: "#312a4a",
  rockDark: "#211c36",
  rockLight: "#51477a",
  top: "#2c5a62",
  topLight: "#4b9a92",
  topHi: "#9be4d0",
  edge: "#18383f",
  grass: "#6fd0b4",
  beacon: "#b9a2ff",
  beaconHi: "#f0e6ff",
  beaconBase: "#4b3c88",
  glow: "rgba(160,130,255,0.20)",
  thruster: "#c7a6ff",
};

const ISLAND_PALETTE_EMBER = {
  rock: "#4a2a2a",
  rockDark: "#321b1e",
  rockLight: "#7a4638",
  top: "#7a4a28",
  topLight: "#c98a3a",
  topHi: "#ffe0a0",
  edge: "#4a2a18",
  grass: "#f0b25a",
  beacon: "#ffcf6a",
  beaconHi: "#fff4d0",
  beaconBase: "#8a4320",
  glow: "rgba(255,160,70,0.22)",
  thruster: "#ffb35c",
};

const ISLAND_PALETTE_AURORA = {
  rock: "#2c3558",
  rockDark: "#1c2442",
  rockLight: "#4f5e92",
  top: "#1f6a7a",
  topLight: "#49b8b4",
  topHi: "#b8fff0",
  edge: "#123f4e",
  grass: "#74e6cf",
  beacon: "#9ff2ff",
  beaconHi: "#f0ffff",
  beaconBase: "#2c5f8f",
  glow: "rgba(110,255,225,0.20)",
  thruster: "#9fffea",
};

const ISLAND_PALETTE_FROST = {
  rock: "#3a3158",
  rockDark: "#261f40",
  rockLight: "#6a5a94",
  top: "#6a6f9a",
  topLight: "#a9b4e2",
  topHi: "#eef2ff",
  edge: "#3b3f68",
  grass: "#d8e6ff",
  beacon: "#ffd4f2",
  beaconHi: "#ffffff",
  beaconBase: "#5b4a8a",
  glow: "rgba(215,180,255,0.20)",
  thruster: "#d9c4ff",
};

const ISLAND_PALETTE_NORTH = {
  rock: "#2b2548",
  rockDark: "#19152e",
  rockLight: "#52447e",
  top: "#3a2f6a",
  topLight: "#7f6cc4",
  topHi: "#e6dcff",
  edge: "#241c48",
  grass: "#b9a6ff",
  beacon: "#ffe27a",
  beaconHi: "#fffbe0",
  beaconBase: "#6a4a9a",
  glow: "rgba(190,150,255,0.24)",
  thruster: "#ffd98a",
};

const LEVELS = [
  {
    world: 1,
    stage: 1,
    worldName: "DRIFT ISLES",
    stageName: "CLOUDBREAK",
    name: "CLOUDBREAK",
    sub: "Meteor front over the Green Isles",
    clearStory: "Cloudbreak front scattered; the Green Isles hold their altitude.",
    introTime: 1.9,
    weather: "clouds",
    sky: ["#081a2c", "#0d2740", "#133654", "#1a4668", "#245d7c"],
    horizon: "#2f748c",
    cloud: "rgba(120,200,220,0.20)",
    cloud2: "rgba(170,230,240,0.14)",
    star: "#d9f4ff",
    star2: "#ffe7b0",
    accent: "#9ff2ff",
    banner: "#ffe27a",
    islands: [
      { x: 62, y: 196 },
      { x: 160, y: 202 },
      { x: 258, y: 190 },
    ],
    islandPalette: ISLAND_PALETTE_GREEN,
    tokenTimes: [1.5, 4.2, 7.0],
    tokenTypes: ["extend", "rapid", "repair"],
    fail: "The Green Isles fell from the sky.",
  },
  {
    world: 1,
    stage: 2,
    worldName: "DRIFT ISLES",
    stageName: "THUNDER RUN",
    name: "THUNDER RUN",
    sub: "Storm drones and splitting bolts",
    clearStory: "Thunder Run drones grounded; the Storm Isles answer the beacon.",
    introTime: 1.9,
    weather: "storm",
    sky: ["#100a24", "#1b1038", "#281750", "#362064", "#4a2c7c"],
    horizon: "#5c3a92",
    cloud: "rgba(90,70,160,0.32)",
    cloud2: "rgba(150,130,220,0.18)",
    star: "#c8d8ff",
    star2: "#e6dcff",
    accent: "#c7a6ff",
    banner: "#ffe27a",
    islands: [
      { x: 46, y: 194 },
      { x: 122, y: 202 },
      { x: 198, y: 186 },
      { x: 274, y: 198 },
    ],
    islandPalette: ISLAND_PALETTE_STORM,
    tokenTimes: [1.4, 3.6, 5.8, 7.8, 9.4],
    tokenTypes: ["slow", "double", "extend", "repair", "rapid"],
    fail: "Thunder Run scattered the Storm Isles.",
  },
  {
    world: 1,
    stage: 3,
    worldName: "DRIFT ISLES",
    stageName: "SOLAR STORM",
    name: "SOLAR STORM",
    sub: "Dreadnought Cinder-9 over the Ember Isles",
    clearStory: "Cinder Dreadnought breaks apart; sunlight returns to the Ember Isles.",
    bossType: "cinder",
    introTime: 2.1,
    weather: "solar",
    sky: ["#1c0810", "#341016", "#52181a", "#7a2418", "#a83a1c"],
    horizon: "#c25222",
    cloud: "rgba(255,120,50,0.18)",
    cloud2: "rgba(255,190,90,0.14)",
    star: "#ffd8a8",
    star2: "#fff0c8",
    accent: "#ffcf6a",
    banner: "#fff0a8",
    islands: [
      { x: 34, y: 198 },
      { x: 98, y: 190 },
      { x: 162, y: 202 },
      { x: 226, y: 188 },
      { x: 290, y: 196 },
    ],
    islandPalette: ISLAND_PALETTE_EMBER,
    tokenTimes: [1.5, 4.5, 7.5, 10.5, 13.5, 16.5, 19.5, 22.5],
    tokenTypes: ["double", "extend", "rapid", "slow", "repair", "double", "repair", "extend"],
    fail: "The Ember Isles were lost to the solar storm.",
  },
  {
    world: 2,
    stage: 1,
    worldName: "AURORA REACH",
    stageName: "FROSTLIGHT GATE",
    name: "FROSTLIGHT GATE",
    sub: "A calm aurora front opens the northern sky",
    clearStory: "Frostlight Gate opens; Wren's surge pulse steadies the aurora.",
    tip: "NEW: B = SURGE PULSE (WIDE FIELD) - A STILL CLEARS",
    introTime: 1.6,
    weather: "aurora",
    sky: ["#061222", "#0a2038", "#103450", "#175060", "#24706c"],
    horizon: "#3f9a8c",
    cloud: "rgba(110,240,220,0.18)",
    cloud2: "rgba(180,255,245,0.14)",
    star: "#d8fbff",
    star2: "#ffe9b0",
    accent: "#9fffe6",
    banner: "#ffe27a",
    islands: [
      { x: 42, y: 196 },
      { x: 112, y: 202 },
      { x: 196, y: 190 },
      { x: 270, y: 200 },
    ],
    islandPalette: ISLAND_PALETTE_AURORA,
    tokenTimes: [1.5, 4.4, 7.4, 10.4],
    tokenTypes: ["extend", "surge", "repair", "rapid"],
    fail: "Frostlight Gate dimmed and the Aurora Reach went silent.",
  },
  {
    world: 2,
    stage: 2,
    worldName: "AURORA REACH",
    stageName: "VESPER'S GALE",
    name: "VESPER'S GALE",
    sub: "Rival pilot Vesper Kite rides the Rime Harrier",
    clearStory: "Vesper Kite's Rime Harrier spins away; her gale breaks over the Reach.",
    bossType: "vesper",
    introTime: 1.7,
    weather: "frost",
    sky: ["#0c0a20", "#171238", "#241b58", "#362a78", "#503c98"],
    horizon: "#6a58b0",
    cloud: "rgba(150,140,235,0.24)",
    cloud2: "rgba(220,220,255,0.16)",
    star: "#e6ecff",
    star2: "#d8c8ff",
    accent: "#d9c4ff",
    banner: "#ffe27a",
    islands: [
      { x: 50, y: 196 },
      { x: 120, y: 202 },
      { x: 198, y: 190 },
      { x: 268, y: 200 },
    ],
    islandPalette: ISLAND_PALETTE_FROST,
    tokenTimes: [1.8, 5.4, 9.2, 12.5],
    tokenTypes: ["double", "rapid", "surge", "repair"],
    fail: "Vesper Kite tore the isles from the Aurora Reach.",
  },
  {
    world: 2,
    stage: 3,
    worldName: "AURORA REACH",
    stageName: "AURORA MAW",
    name: "AURORA MAW",
    sub: "The Northlight Colossus wakes beneath the aurora",
    clearStory: "The Northlight Colossus falls still; the aurora core brightens the Reach.",
    bossType: "colossus",
    introTime: 1.8,
    weather: "void",
    sky: ["#06081c", "#0c1034", "#141c54", "#1e2c74", "#2e4894"],
    horizon: "#5a78c8",
    cloud: "rgba(120,150,255,0.20)",
    cloud2: "rgba(190,220,255,0.14)",
    star: "#e8f0ff",
    star2: "#ffe7a8",
    accent: "#b8e6ff",
    banner: "#ffe27a",
    islands: [
      { x: 30, y: 198 },
      { x: 92, y: 190 },
      { x: 160, y: 202 },
      { x: 228, y: 188 },
      { x: 290, y: 196 },
    ],
    islandPalette: ISLAND_PALETTE_NORTH,
    tokenTimes: [1.8, 5.5, 9.0, 12.5, 16],
    tokenTypes: ["extend", "repair", "double", "slow", "surge"],
    fail: "The Aurora Maw swallowed the Reach and its isles.",
  },
];

const WORLD_CLEAR_STORY =
  "The Cinder Dreadnought is wrecked and sunlight returns to the Drift Isles. An aurora beacon calls Wren north to the Aurora Reach.";
const ENDING_STORY =
  "The Northlight Colossus breaks apart and the aurora core restores the Reach. Wren's shield holds; the Drift Isles drift on.";
const ENDING_STORY_MAX =
  "The Northlight Colossus breaks apart and the aurora core restores the Reach. Wren's shield holds; Cycle 99 mastered!";

const SHIELD_LOGO = [
  "................",
  "....dddddddd....",
  "...dssssssssd...",
  "..dssccccccssd..",
  ".dsscggggggcssd.",
  ".dscggaaaaagcsd.",
  "dscg:aaaaaa:gcsd",
  "dscg:aa##aa:gcsd",
  "dscg:aa##aa:gcsd",
  "dscg:aaaaaa:gcsd",
  "dscgaaaaaaaagcsd",
  ".dscgaaaaaagcsd.",
  ".dscggaaaaagcsd.",
  "..dscgggggcsd...",
  "...dssccccsd....",
  "....dsssssd.....",
  ".....dsssd......",
  "......ddd.......",
];

const SHIELD_LOGO_PALETTE = {
  d: "#163a5e",
  s: "#4fa6cc",
  c: "#bff6ff",
  g: "#2d7a8c",
  a: "#0d2a44",
  ":": "#e8ffff",
  "#": "#ffcf6a",
};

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

function axisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") {
    const v = input.axisX();
    if (v) return v < 0 ? -1 : 1;
  }
  const l = isDown(input, LEFT) || isHit(input, LEFT);
  const r = isDown(input, RIGHT) || isHit(input, RIGHT);
  return (r ? 1 : 0) - (l ? 1 : 0);
}

function axisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const u = isDown(input, UP) || isHit(input, UP);
  const d = isDown(input, DOWN) || isHit(input, DOWN);
  return (d ? 1 : 0) - (u ? 1 : 0);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist2 = (ax, ay, bx, by) => {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
};
const fmtMul = (value) => {
  const n = Math.round(Number(value) * 100) / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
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

function sanitizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== CHECKPOINT_VERSION) return null;
  const lvl = cp.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > TOTAL_LEVELS) return null;
  const seedNum = Number(cp.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(cp.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const elapsedNum = Number(cp.elapsed);
  const cfg = LEVELS[lvl - 1];
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: cfg.world,
    stage: cfg.stage,
    cycle: normalizeCycle(cp.cycle, 1),
    score: Math.floor(scoreNum),
    elapsed: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 100) / 100) : 0,
  };
}

function projectileLayers(enemyHpMul) {
  if (!(enemyHpMul > 1)) return 1;
  if (enemyHpMul >= 6) return 3;
  if (enemyHpMul >= 2) return 2;
  return 1;
}

const CAUSE_NAMES = {
  meteor: "METEOR",
  frostMeteor: "FROST METEOR",
  solarMeteor: "SOLAR METEOR",
  bolt: "SPLIT BOLT",
  shard: "STORM SHARD",
  bomb: "DRONE BOMB",
  missile: "HOMING MISSILE",
  comet: "AURORA COMET",
};

function buildQueue(levelIndex) {
  const q = [];
  if (levelIndex === 0) {
    // Slow aimed meteors, one island group, readable and forgiving.
    for (let i = 0; i < 10; i++) {
      q.push({ t: 0.55 + i * 0.84, kind: "meteor", speed: 42 });
    }
    return q;
  }
  if (levelIndex === 1) {
    // Faster meteors, splitting bolts, and bombing drones.
    for (let i = 0; i < 12; i++) {
      q.push({ t: 0.45 + i * 0.42, kind: "meteor", speed: 102 });
    }
    for (let i = 0; i < 6; i++) {
      q.push({ t: 1.4 + i * 1.75, kind: "bolt" });
    }
    for (let i = 0; i < 3; i++) {
      q.push({ t: 2.1 + i * 3.2, kind: "bomber" });
    }
    for (let i = 0; i < 5; i++) {
      q.push({ t: 5.9 + i * 0.68, kind: "meteor", speed: 112 });
    }
    q.sort((a, b) => a.t - b.t);
    return q;
  }
  if (levelIndex === 2) {
    // Cinder Dreadnought boss stage.
    return [];
  }
  if (levelIndex === 3) {
    // 2-1: gentle frost front with plenty of room to try the Surge Pulse.
    for (let i = 0; i < 9; i++) {
      q.push({ t: 0.8 + i * 1.05, kind: "meteor", speed: 48, frost: true });
    }
    q.push({ t: 5.2, kind: "bolt", frost: true });
    q.push({ t: 8.4, kind: "bolt", frost: true });
    q.sort((a, b) => a.t - b.t);
    return q;
  }
  if (levelIndex === 4) {
    // 2-2: light frost volley while Vesper Kite enters.
    for (let i = 0; i < 4; i++) {
      q.push({ t: 1.1 + i * 1.35, kind: "meteor", speed: 60, frost: true });
    }
    return q;
  }
  // 2-3: opening aurora comets before the Colossus arrives.
  q.push({ t: 1.3, kind: "meteor", speed: 64, frost: true });
  q.push({ t: 2.5, kind: "meteor", speed: 64, frost: true });
  return q;
}

function glowCircle(ctx, x, y, r, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ringCircle(ctx, x, y, r, color, width = 2) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function createGame({ seed = 1, checkpoint = null } = {}) {
  let rng;
  let baseSeed = seed;
  let currentSeed = seed;
  let lastSeed = seed;
  let nextId = 1;

  let state = "title";
  let phase = "intro";
  let phaseTimer = 0;
  let phaseAge = 0;
  let titleTime = 0;

  let score = 0;
  let elapsed = 0;
  let level = 0;
  let levels = TOTAL_LEVELS;
  let message = "";
  let interceptions = 0;
  let clearBonus = 0;
  let clearKind = "stage";
  let clearInfo = null;
  let lossInfo = null;
  let defeatInfo = null;
  let completeInfo = null;
  let pendingNext = 0;

  let titleCheckpoint = null;
  let titleChoice = "new";
  let stageCheckpoint = null;
  let cycle = 1;
  let tuning = cycleTuning(1);

  let levelTime = 0;
  let queue = [];
  let queueIndex = 0;
  let tokensSpawned = 0;
  let tokenSchedule = [];

  let reticle = { x: W / 2, y: 104 };
  let islands = [];
  let aliveIslands = 0;
  let projectiles = [];
  let bombers = [];
  let boss = null;
  let blasts = [];
  let particles = [];
  let floaters = [];
  let tokens = [];

  let effects = { extend: 0, rapid: 0, slow: 0, double: 0 };
  let cooldown = 0;
  let cooldownMax = BLAST_COOLDOWN;
  let surgeCooldown = 0;
  let shake = 0;

  const setCycle = (value) => {
    cycle = normalizeCycle(value, 1);
    tuning = cycleTuning(cycle);
  };

  const titleCycleNow = () =>
    titleCheckpoint && titleChoice === "continue" ? normalizeCycle(titleCheckpoint.cycle, 1) : 1;

  const palette = () => LEVELS[Math.max(0, Math.min(TOTAL_LEVELS - 1, level))];

  const addParticles = (x, y, color, count = 8, force = 70, upward = 8) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const sp = 12 + rng.next() * force;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - upward,
        life: 0.22 + rng.next() * 0.32,
        color: i % 3 === 0 ? "#fff4c4" : color,
        size: i % 2 === 0 ? 3 : 2,
      });
    }
    if (particles.length > 520) particles.splice(0, particles.length - 520);
  };

  const addExplosion = (x, y, color, count = 10, force = 80) => {
    addParticles(x, y, color, count, force, 8);
  };

  const addFloater = (x, y, label, color) => {
    floaters.push({ x: clamp(x, 22, W - 22), y, label, color, life: 0.8 });
  };

  const addBlast = (x, y, maxR, life, depth) => {
    blasts.push({ x, y, maxR, life, age: 0, depth, hitSet: new Set() });
  };

  const countAlive = () => {
    aliveIslands = islands.reduce((n, isl) => n + (isl.alive ? 1 : 0), 0);
    return aliveIslands;
  };

  const addScore = (base) => {
    const pts = Math.round(
      Math.max(0, Number(base) || 0) *
        (effects.double > 0 ? 2 : 1) *
        tuning.scoreMul
    );
    score += pts;
    return pts;
  };

  const aliveList = () => islands.filter((isl) => isl.alive);

  const captureCheckpoint = () => {
    const lv = LEVELS[Math.max(0, Math.min(TOTAL_LEVELS - 1, level))];
    return {
      v: CHECKPOINT_VERSION,
      seed: currentSeed,
      level: Math.max(0, Math.min(TOTAL_LEVELS - 1, level)) + 1,
      world: lv.world,
      stage: lv.stage,
      cycle,
      score: Math.floor(score),
      elapsed: Math.max(0, Math.round(elapsed * 100) / 100),
    };
  };

  const setupIslands = (idx) => {
    const lv = LEVELS[idx];
    const hpBase = lv.islandHp || ISLAND_HP;
    islands = lv.islands.map((d, i) => ({
      id: i,
      x: d.x,
      y: d.y,
      w: ISLAND_W,
      h: 20,
      hp: hpBase,
      maxHp: hpBase,
      alive: true,
      hitFlash: 0,
      bobPhase: i * 1.4 + idx * 0.7,
    }));
    aliveIslands = islands.length;
  };

  const BOSS_DEFS = {
    cinder: {
      name: "CINDER DREADNOUGHT",
      hp: 48,
      baseY: 62,
      amp: 62,
      speed: 0.5,
      ySpeed: 0.95,
      entry: 66,
      fireBase: 1.35,
      boltBase: 3.1,
      missileBase: 4.0,
      weakpoints: [
        { ox: -32, oy: 2 },
        { ox: 32, oy: 2 },
      ],
    },
    vesper: {
      name: "VESPER KITE",
      hp: 26,
      baseY: 58,
      amp: 96,
      speed: 0.88,
      ySpeed: 1.7,
      entry: 64,
      fireBase: 1.15,
      boltBase: 2.9,
      missileBase: 3.8,
      weakpoints: [{ ox: 0, oy: 0 }],
    },
    colossus: {
      name: "NORTHLIGHT COLOSSUS",
      hp: 46,
      baseY: 60,
      amp: 68,
      speed: 0.46,
      ySpeed: 0.8,
      entry: 62,
      fireBase: 1.25,
      boltBase: 2.8,
      missileBase: 3.8,
      weakpoints: [
        { ox: -34, oy: 2 },
        { ox: 34, oy: 2 },
      ],
    },
  };

  const createBoss = (idx) => {
    const lv = LEVELS[idx];
    const variant = lv.bossType || "cinder";
    const def = BOSS_DEFS[variant] || BOSS_DEFS.cinder;
    const hp = Math.max(1, Math.ceil(def.hp * tuning.enemyHpMul));
    return {
      id: nextId++,
      variant,
      name: def.name,
      frost: lv.world === 2,
      x: W / 2,
      y: -52,
      baseY: def.baseY,
      entered: false,
      hp,
      maxHp: hp,
      dead: false,
      moveT: 0,
      amp: def.amp,
      speed: def.speed,
      ySpeed: def.ySpeed,
      entry: def.entry,
      fireBase: def.fireBase,
      boltBase: def.boltBase,
      missileBase: def.missileBase,
      fireTimer: 1.0,
      boltTimer: 2.4,
      missileTimer: 3.6,
      hitFlash: 0,
      weakFlash: [0, 0],
      weakpoints: def.weakpoints.map((wp) => ({ ...wp })),
    };
  };

  const buildScaledQueue = (idx) => {
    const q = buildQueue(idx).map((item) => ({ ...item }));
    if (tuning.pressureMul > 1) {
      const extra = Math.floor((tuning.pressureMul - 1) * 10);
      const isW2 = LEVELS[idx].world === 2;
      for (let i = 0; i < extra; i++) {
        q.push({
          t: 2.2 + i * (1.55 / Math.max(1, tuning.pressureMul)),
          kind: "meteor",
          speed: 58 + i * 3,
          frost: isW2,
        });
      }
    }
    q.sort((a, b) => a.t - b.t);
    return q;
  };

  const startLevel = (idx) => {
    const safeIdx = Math.max(0, Math.min(TOTAL_LEVELS - 1, idx));
    level = safeIdx;
    const lv = LEVELS[safeIdx];
    rng = createRng(mixCycleSeed(stageSeed(currentSeed, safeIdx + 1), cycle));
    phase = "intro";
    phaseTimer = lv.introTime;
    phaseAge = 0;
    message = "";
    levelTime = 0;
    queue = buildScaledQueue(safeIdx);
    queueIndex = 0;
    tokensSpawned = 0;
    tokenSchedule = lv.tokenTimes.map((t, i) => ({
      t,
      type: lv.tokenTypes[i % lv.tokenTypes.length],
    }));
    if (cycle > 1) {
      const last = tokenSchedule.length ? tokenSchedule[tokenSchedule.length - 1].t : 6;
      const extraTypes = ["repair", "surge", "double"];
      const extraCount = tuning.bonusMul >= 4 ? 3 : 2;
      for (let i = 0; i < extraCount; i++) {
        tokenSchedule.push({
          t: last + 2.2 + i * 2.2,
          type: extraTypes[i % extraTypes.length],
        });
      }
    }
    setupIslands(safeIdx);
    projectiles = [];
    bombers = [];
    blasts = [];
    tokens = [];
    particles = [];
    floaters = [];
    cooldown = 0;
    cooldownMax = BLAST_COOLDOWN;
    surgeCooldown = 0;
    clearBonus = 0;
    clearKind = "stage";
    clearInfo = null;
    lossInfo = null;
    defeatInfo = null;
    completeInfo = null;
    pendingNext = 0;
    boss = lv.bossType ? createBoss(safeIdx) : null;
    reticle = { x: W / 2, y: 104 };
    stageCheckpoint = captureCheckpoint();
  };

  const clearTransient = () => {
    nextId = 1;
    titleTime = 0;
    phase = "intro";
    phaseTimer = 0;
    phaseAge = 0;
    message = "";
    interceptions = 0;
    clearBonus = 0;
    clearKind = "stage";
    clearInfo = null;
    lossInfo = null;
    defeatInfo = null;
    completeInfo = null;
    pendingNext = 0;
    levelTime = 0;
    queue = [];
    queueIndex = 0;
    tokensSpawned = 0;
    tokenSchedule = [];
    reticle = { x: W / 2, y: 104 };
    islands = [];
    aliveIslands = 0;
    projectiles = [];
    bombers = [];
    boss = null;
    blasts = [];
    particles = [];
    floaters = [];
    tokens = [];
    effects = { extend: 0, rapid: 0, slow: 0, double: 0 };
    cooldown = 0;
    cooldownMax = BLAST_COOLDOWN;
    surgeCooldown = 0;
    shake = 0;
  };

  const beginRun = (runSeed) => {
    setCycle(1);
    currentSeed = runSeed;
    state = "playing";
    score = 0;
    elapsed = 0;
    clearTransient();
    startLevel(0);
  };

  const restoreCheckpoint = (cp) => {
    setCycle(cp.cycle);
    currentSeed = cp.seed;
    state = "playing";
    score = cp.score;
    elapsed = cp.elapsed;
    clearTransient();
    score = cp.score;
    elapsed = cp.elapsed;
    startLevel(cp.level - 1);
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    lastSeed = baseSeed;
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    }
    currentSeed = cp ? cp.seed : baseSeed;
    rng = createRng(currentSeed);
    state = "title";
    score = cp ? cp.score : 0;
    elapsed = cp ? cp.elapsed : 0;
    clearTransient();
    score = cp ? cp.score : 0;
    elapsed = cp ? cp.elapsed : 0;
    setCycle(cp ? cp.cycle : 1);
    level = cp ? cp.level - 1 : 0;
    titleCheckpoint = cp;
    titleChoice = cp ? "continue" : "new";
    stageCheckpoint = cp;
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp);
      else beginRun(baseSeed);
      titleCheckpoint = null;
    }
  };

  const startRun = () => {
    if (titleCheckpoint && titleChoice === "continue") {
      restoreCheckpoint(titleCheckpoint);
    } else {
      beginRun(baseSeed);
    }
    titleCheckpoint = null;
  };

  const triggerBlast = () => {
    if (cooldown > 0 || state !== "playing" || phase !== "combat") return;
    const cd = effects.rapid > 0 ? BLAST_COOLDOWN * RAPID_MULT : BLAST_COOLDOWN;
    cooldown = cd;
    cooldownMax = cd;
    const radius = effects.extend > 0 ? BLAST_RADIUS * EXTEND_MULT : BLAST_RADIUS;
    addBlast(reticle.x, reticle.y, radius, BLAST_LIFE, 0);
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      particles.push({
        x: reticle.x,
        y: reticle.y,
        vx: Math.cos(ang) * 55,
        vy: Math.sin(ang) * 55,
        life: 0.18,
        color: "#bff6ff",
        size: 2,
      });
    }
  };

  const triggerSurge = () => {
    if (state !== "playing" || phase !== "combat") return;
    if (LEVELS[level].world !== 2) return;
    if (surgeCooldown > 0) return;
    surgeCooldown = SURGE_COOLDOWN;
    blasts.push({
      x: reticle.x,
      y: reticle.y,
      maxR: SURGE_RADIUS,
      life: SURGE_LIFE,
      age: 0,
      depth: 0,
      surge: true,
      hitSet: new Set(),
    });
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const sp = 42 + (i % 2) * 22;
      particles.push({
        x: reticle.x,
        y: reticle.y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        life: 0.3,
        color: i % 2 === 0 ? "#ffe27a" : "#bff6ff",
        size: 2,
      });
    }
    addFloater(reticle.x, reticle.y - 22, "SURGE PULSE!", "#ffe27a");
    shake = Math.max(shake, 0.14);
  };

  const damageIsland = (isl, x, y, cause) => {
    if (phase !== "combat") return;
    if (!isl || !isl.alive) return;
    isl.hp -= 1;
    isl.hitFlash = 0.35;
    shake = Math.max(shake, 0.22);
    addExplosion(x, y, "#ffb35c", 12, 90);
    if (isl.hp <= 0) {
      isl.hp = 0;
      isl.alive = false;
      countAlive();
      addExplosion(isl.x, isl.y, "#ff7a5c", 26, 130);
      addExplosion(isl.x, isl.y - 6, "#ffe27a", 14, 90);
      addFloater(isl.x, isl.y - 28, "ISLAND LOST", "#ff8a7a");
      shake = Math.max(shake, 0.42);
      const causeLabel = cause || "THE BARRAGE";
      if (aliveIslands <= 0) {
        phase = "defeat";
        phaseTimer = DEFEAT_BEAT_TIME;
        phaseAge = 0;
        defeatInfo = {
          cause: causeLabel,
          world: LEVELS[level].world,
          stage: LEVELS[level].stage,
          name: LEVELS[level].name,
          islands: islands.length,
        };
        message = `${LEVELS[level].fail} ${causeLabel} shattered the last island.`;
      } else {
        phase = "loss";
        phaseTimer = LOSS_BEAT_TIME;
        phaseAge = 0;
        lossInfo = {
          cause: causeLabel,
          remaining: aliveIslands,
          total: islands.length,
          x: isl.x,
          y: isl.y,
        };
      }
    } else {
      addExplosion(isl.x, isl.y, "#ffd27a", 10, 90);
      addFloater(isl.x, isl.y - 28, "HIT!", "#ffd27a");
    }
  };

  // ---------------------------------------------------------------- spawning

  const pressureSpeed = () => Math.min(1.45, 1 + (tuning.pressureMul - 1) * 0.45);
  const layerCount = () => projectileLayers(tuning.enemyHpMul);

  const spawnAimedFromTop = (speed, solar = false, frost = false) => {
    const alive = aliveList();
    if (!alive.length) return;
    const target = rng.pick(alive);
    const targetX = clamp(target.x + (rng.next() - 0.5) * 24, 12, W - 12);
    const targetY = target.y - 4;
    const startX = clamp(targetX + (rng.next() - 0.5) * 150, 8, W - 8);
    const startY = -10;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy) || 1;
    const sp = (speed || 48) * pressureSpeed();
    const layers = layerCount();
    projectiles.push({
      id: nextId++,
      kind: "meteor",
      solar,
      frost,
      x: startX,
      y: startY,
      vx: (dx / dist) * sp,
      vy: (dy / dist) * sp,
      target,
      targetX,
      targetY,
      speed: sp,
      layers,
      maxLayers: layers,
      dead: false,
      trailTimer: 0,
      wobble: rng.next() * Math.PI * 2,
    });
  };

  const spawnAimedFrom = (x, y, speed, frost = LEVELS[level].world === 2) => {
    const alive = aliveList();
    if (!alive.length) return;
    const target = rng.pick(alive);
    const targetX = clamp(target.x + (rng.next() - 0.5) * 18, 12, W - 12);
    const targetY = target.y - 4;
    const dx = targetX - x;
    const dy = targetY - y;
    const dist = Math.hypot(dx, dy) || 1;
    const sp = speed * pressureSpeed();
    const layers = layerCount();
    projectiles.push({
      id: nextId++,
      kind: "meteor",
      solar: !frost,
      frost,
      x,
      y,
      vx: (dx / dist) * sp,
      vy: (dy / dist) * sp,
      target,
      targetX,
      targetY,
      speed: sp,
      layers,
      maxLayers: layers,
      dead: false,
      trailTimer: 0,
      wobble: rng.next() * Math.PI * 2,
    });
  };

  const spawnSplitter = (frost = LEVELS[level].world === 2) => {
    const alive = aliveList();
    if (!alive.length) return;
    const target = rng.pick(alive);
    const targetX = clamp(target.x + (rng.next() - 0.5) * 20, 12, W - 12);
    const targetY = target.y - 4;
    const startX = clamp(targetX + (rng.next() - 0.5) * 120, 10, W - 10);
    const startY = -10;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = (level === 1 ? 56 : 64) * pressureSpeed();
    const layers = layerCount();
    projectiles.push({
      id: nextId++,
      kind: "bolt",
      frost,
      x: startX,
      y: startY,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      target,
      targetX,
      targetY,
      speed,
      layers,
      maxLayers: layers,
      splitY: 82 + rng.next() * 26 + (level === 2 ? 6 : 0),
      split: false,
      dead: false,
      trailTimer: 0,
      wobble: rng.next() * Math.PI * 2,
    });
  };

  const splitProjectile = (p) => {
    p.dead = true;
    addExplosion(p.x, p.y, p.frost ? "#9fffe6" : "#c7a6ff", 10, 70);
    const alive = aliveList();
    if (!alive.length) return;
    let firstTarget = null;
    for (let i = 0; i < 2; i++) {
      let target;
      if (i === 0 && p.target && p.target.alive) {
        target = p.target;
      } else {
        const opts = alive.filter((isl) => isl !== (i === 1 ? firstTarget : p.target));
        target = opts.length ? rng.pick(opts) : rng.pick(alive);
      }
      if (i === 0) firstTarget = target;
      const tx = clamp(target.x + (rng.next() - 0.5) * 22, 10, W - 10);
      const ty = target.y - 4;
      const sx = clamp(p.x + (i === 0 ? -6 : 6), 6, W - 6);
      const sy = p.y;
      const dx = tx - sx;
      const dy = ty - sy;
      const dist = Math.hypot(dx, dy) || 1;
      const speed = (78 + rng.next() * 14) * pressureSpeed();
      const layers = layerCount();
      projectiles.push({
        id: nextId++,
        kind: "shard",
        frost: p.frost,
        x: sx,
        y: sy,
        vx: (dx / dist) * speed,
        vy: (dy / dist) * speed,
        target,
        targetX: tx,
        targetY: ty,
        speed,
        layers,
        maxLayers: layers,
        dead: false,
        trailTimer: 0,
        wobble: rng.next() * Math.PI * 2,
      });
    }
  };

  const spawnHomingFromBoss = (side) => {
    const alive = aliveList();
    if (!alive.length || !boss) return;
    const target = rng.pick(alive);
    const layers = layerCount();
    const frost = boss.frost;
    projectiles.push({
      id: nextId++,
      kind: "missile",
      frost,
      x: boss.x + side * (boss.variant === "vesper" ? 22 : 46),
      y: boss.y + 10,
      vx: side * 34,
      vy: -8,
      target,
      targetX: target.x,
      targetY: target.y - 4,
      speed: 54 * pressureSpeed(),
      layers,
      maxLayers: layers,
      turn: 2.1,
      life: 9,
      dead: false,
      trailTimer: 0,
      wobble: rng.next() * Math.PI * 2,
    });
  };

  const spawnBomber = () => {
    const dir = rng.chance(0.5) ? 1 : -1;
    const hp = Math.max(1, Math.ceil(tuning.enemyHpMul));
    bombers.push({
      id: nextId++,
      kind: "bomber",
      frost: LEVELS[level].world === 2,
      x: dir > 0 ? -18 : W + 18,
      y: 58 + rng.int(0, 18),
      dir,
      speed: (38 + rng.next() * 10) * Math.min(1.3, pressureSpeed()),
      hp,
      maxHp: hp,
      bombTimer: 0.8 + rng.next() * 0.5,
      age: 0,
      flash: 0,
      bobPhase: rng.next() * Math.PI * 2,
      dead: false,
    });
  };

  const spawnBombFrom = (b) => {
    const alive = aliveList();
    if (!alive.length) return;
    const target = rng.pick(alive);
    const tx = clamp(target.x + (rng.next() - 0.5) * 10, 10, W - 10);
    const ty = target.y - 4;
    const sx = b.x;
    const sy = b.y + 8;
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = 88 * pressureSpeed();
    const layers = layerCount();
    projectiles.push({
      id: nextId++,
      kind: "bomb",
      frost: b.frost,
      x: sx,
      y: sy,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      target,
      targetX: tx,
      targetY: ty,
      speed,
      layers,
      maxLayers: layers,
      dead: false,
      trailTimer: 0,
      wobble: rng.next() * Math.PI * 2,
    });
  };

  const spawnFromQueue = (item) => {
    const frost = !!item.frost || LEVELS[level].world === 2;
    if (item.kind === "meteor") spawnAimedFromTop(item.speed || 48, false, frost);
    else if (item.kind === "bolt") spawnSplitter(frost);
    else if (item.kind === "bomber") spawnBomber();
  };

  // ---------------------------------------------------------------- powerups

  const spawnToken = (type) => {
    const baseX = rng.int(28, W - 28);
    tokens.push({
      type,
      baseX,
      x: baseX,
      y: HUD_H + 8,
      vy: 24 + rng.next() * 8,
      age: 0,
      phase: rng.next() * Math.PI * 2,
      dead: false,
    });
  };

  const applyPowerup = (type) => {
    const def = EFFECTS[type];
    if (!def) return;
    if (type === "surge") {
      surgeCooldown = 0;
      addFloater(reticle.x, reticle.y - 18, "SURGE RECHARGED", def.color);
      return;
    }
    if (type === "repair") {
      const heal = tuning.bonusMul >= 3 ? 2 : 1;
      const damaged = aliveList()
        .filter((isl) => isl.hp < isl.maxHp)
        .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (damaged) {
        damaged.hp = Math.min(damaged.maxHp, damaged.hp + heal);
        damaged.hitFlash = 0;
        addExplosion(damaged.x, damaged.y - 6, "#8dffb0", 12, 70);
        addFloater(damaged.x, damaged.y - 30, "ISLAND REPAIRED", "#8dffb0");
        return;
      }
      const fallen = islands.find((isl) => !isl.alive);
      if (fallen) {
        fallen.alive = true;
        fallen.hp = Math.min(fallen.maxHp, heal);
        fallen.hitFlash = 0;
        countAlive();
        addExplosion(fallen.x, fallen.y - 4, "#8dffb0", 18, 90);
        addFloater(fallen.x, fallen.y - 30, "ISLAND RESTORED", "#8dffb0");
        return;
      }
      const pts = addScore(Math.round(150 * tuning.bonusMul));
      addFloater(reticle.x, reticle.y - 16, `FULL REPAIR +${pts}`, "#8dffb0");
      return;
    }
    const dur = def.duration * Math.min(2, tuning.bonusMul);
    effects[type] = Math.max(effects[type] || 0, dur);
  };

  const collectToken = (t) => {
    if (t.dead) return;
    t.dead = true;
    applyPowerup(t.type);
    const pts = addScore(Math.round(50 * tuning.bonusMul));
    const def = EFFECTS[t.type];
    addExplosion(t.x, t.y, def.color, 10, 70);
    if (t.type !== "repair") {
      addFloater(t.x, t.y - 12, `${def.name} +${pts}`, def.color);
    }
  };

  // ------------------------------------------------------------------- boss

  const defeatBoss = () => {
    if (!boss || boss.dead) return;
    boss.dead = true;
    clearBonus = addScore(Math.round(1200 * tuning.bonusMul));
    const bossColor = boss.frost ? "#9fffe6" : "#ffcf6a";
    addExplosion(boss.x, boss.y, bossColor, 36, 160);
    addExplosion(boss.x - 34, boss.y, boss.frost ? "#ffe27a" : "#ff7a5c", 24, 140);
    addExplosion(boss.x + 34, boss.y, "#fff4c4", 24, 140);
    addFloater(boss.x, boss.y - 34, `${boss.name} DOWN +${clearBonus}`, "#ffe27a");
    shake = Math.max(shake, 0.55);
    for (const p of projectiles) addExplosion(p.x, p.y, p.frost ? "#9fffe6" : "#9ff2ff", 4, 40);
    projectiles = [];
    bombers = [];
    beginClear();
  };

  const hitBossWithBlast = (b, rad) => {
    if (!boss || boss.dead || b.hitSet.has("boss")) return;
    const weakpoints = boss.weakpoints;
    const coreDmg = b.surge ? 5 : 4;
    const bodyDmg = b.surge ? 2 : 1;
    for (let i = 0; i < weakpoints.length; i++) {
      const wp = weakpoints[i];
      const wx = boss.x + wp.ox;
      const wy = boss.y + wp.oy;
      if (dist2(b.x, b.y, wx, wy) <= (rad * 0.85 + 5) * (rad * 0.85 + 5)) {
        b.hitSet.add("boss");
        boss.hp -= coreDmg;
        boss.hitFlash = 0.14;
        boss.weakFlash[i] = 0.24;
        const pts = addScore(80);
        addExplosion(wx, wy, "#ffe27a", 12, 100);
        addFloater(wx, wy - 16, `CORE +${pts}`, "#fff0a8");
        shake = Math.max(shake, 0.16);
        if (boss.hp <= 0) defeatBoss();
        return;
      }
    }
    const halfW = boss.variant === "vesper" ? 26 : 50;
    const left = boss.x - halfW;
    const right = boss.x + halfW;
    const top = boss.y - (boss.variant === "vesper" ? 14 : 18);
    const bottom = boss.y + (boss.variant === "vesper" ? 12 : 18);
    const nx = clamp(b.x, left, right);
    const ny = clamp(b.y, top, bottom);
    if (dist2(b.x, b.y, nx, ny) <= rad * rad) {
      b.hitSet.add("boss");
      boss.hp -= bodyDmg;
      boss.hitFlash = 0.1;
      const pts = addScore(20);
      addExplosion(b.x, b.y, boss.frost ? "#9fffe6" : "#ffb35c", 5, 50);
      addFloater(b.x, b.y - 10, `+${pts}`, "#ffcf6a");
      shake = Math.max(shake, 0.1);
      if (boss.hp <= 0) defeatBoss();
    }
  };

  const updateBossEntry = (dt) => {
    if (!boss || boss.dead) return;
    if (boss.y < boss.baseY) {
      boss.y = Math.min(boss.baseY, boss.y + boss.entry * dt);
      boss.x = W / 2;
      if (boss.y >= boss.baseY) boss.entered = true;
    } else {
      boss.entered = true;
    }
  };

  const updateBoss = (edt) => {
    if (!boss || boss.dead) return;
    if (!boss.entered) return;
    boss.moveT += edt;
    const phase2 = boss.hp <= boss.maxHp * 0.5;
    boss.x = W / 2 + Math.sin(boss.moveT * boss.speed) * boss.amp;
    boss.y = boss.baseY + Math.sin(boss.moveT * boss.ySpeed) * 5;
    boss.hitFlash = Math.max(0, boss.hitFlash - edt);
    boss.weakFlash[0] = Math.max(0, boss.weakFlash[0] - edt);
    boss.weakFlash[1] = Math.max(0, boss.weakFlash[1] - edt);

    const rate = phase2 ? 0.74 : 1;
    const pressure = Math.max(1, tuning.pressureMul);
    const frost = boss.frost;
    const variant = boss.variant;

    boss.fireTimer -= edt;
    if (boss.fireTimer <= 0) {
      if (variant === "vesper") {
        spawnAimedFrom(boss.x - 12, boss.y + 10, phase2 ? 96 : 86, frost);
        if (phase2) spawnAimedFrom(boss.x + 12, boss.y + 10, 96, frost);
      } else {
        spawnAimedFrom(boss.x - 32, boss.y + 12, phase2 ? 94 : 84, frost);
        if (phase2) spawnAimedFrom(boss.x + 32, boss.y + 12, 94, frost);
        if (variant === "colossus" && phase2) {
          spawnAimedFrom(boss.x, boss.y + 14, 90, frost);
        }
      }
      boss.fireTimer = (boss.fireBase * rate + rng.next() * 0.22) / pressure;
    }
    boss.boltTimer -= edt;
    if (boss.boltTimer <= 0) {
      spawnSplitter(frost);
      if (phase2 && rng.chance(0.35)) spawnSplitter(frost);
      boss.boltTimer = (boss.boltBase * rate + rng.next() * 0.3) / pressure;
    }
    boss.missileTimer -= edt;
    if (boss.missileTimer <= 0) {
      const side = rng.chance(0.5) ? 1 : -1;
      spawnHomingFromBoss(side);
      if (phase2 && rng.chance(0.35)) spawnHomingFromBoss(-side);
      boss.missileTimer = (boss.missileBase * rate + rng.next() * 0.4) / pressure;
    }
  };

  // --------------------------------------------------------------- gameplay

  const beginClear = () => {
    if (state !== "playing") return;
    if (phase !== "combat" && phase !== "intro") return;
    const finalStage = level >= TOTAL_LEVELS - 1;
    for (const p of projectiles) addExplosion(p.x, p.y, p.frost ? "#9fffe6" : "#ffcf6a", 4, 40);
    projectiles = [];
    bombers = [];
    blasts = [];
    tokens = [];
    if (finalStage) {
      // Aurora Core reward: restore every isle to full strength.
      for (const isl of islands) {
        isl.alive = true;
        isl.hp = isl.maxHp;
        isl.hitFlash = 0;
      }
      countAlive();
    }
    const hpSum = islands.reduce((s, isl) => s + (isl.alive ? isl.hp : 0), 0);
    let bonusBase = 200 * (level + 1) + aliveIslands * 100 + hpSum * 20;
    if (finalStage) bonusBase += 1500;
    clearBonus = addScore(Math.round(bonusBase * tuning.bonusMul));
    shake = Math.max(shake, 0.2);
    if (finalStage) {
      phase = "complete";
      phaseTimer = COMPLETE_BEAT_TIME;
      phaseAge = 0;
      clearKind = "complete";
      completeInfo = {
        level,
        bonus: clearBonus,
        reward: "AURORA CORE",
        score,
        elapsed,
        interceptions,
        cycle,
        nextCycle: nextCycle(cycle),
        maxCycle: cycle >= 99,
        islands: islands.length,
      };
      message = "";
      return;
    }
    const lv = LEVELS[level];
    if (level === 2) {
      phase = "clear";
      phaseTimer = WORLD_CLEAR_BEAT_TIME;
      phaseAge = 0;
      clearKind = "world";
      pendingNext = 3;
      clearInfo = {
        kind: "world",
        level,
        bonus: clearBonus,
        story: WORLD_CLEAR_STORY,
        title: "WORLD 1 CLEAR",
        subtitle: `1-3 ${lv.name}`,
        nextLabel: "NEXT: WORLD 2 - AURORA REACH 2-1 FROSTLIGHT GATE",
        score,
        cycle,
      };
    } else {
      const next = LEVELS[level + 1];
      phase = "clear";
      phaseTimer = CLEAR_BEAT_TIME;
      phaseAge = 0;
      clearKind = "stage";
      pendingNext = level + 1;
      clearInfo = {
        kind: "stage",
        level,
        bonus: clearBonus,
        story: lv.clearStory,
        title: "STAGE CLEAR",
        subtitle: `${lv.world}-${lv.stage} ${lv.name}`,
        nextLabel: `NEXT: ${next.world}-${next.stage} ${next.name}`,
        score,
        cycle,
      };
    }
  };

  const tickEffects = (dt) => {
    for (const key of Object.keys(effects)) {
      if (effects[key] > 0) {
        effects[key] = Math.max(0, effects[key] - dt);
      }
    }
  };

  const updateVisuals = (dt) => {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      p.vx *= 1 - 1.1 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 18 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }
    for (const isl of islands) {
      if (isl.hitFlash > 0) isl.hitFlash = Math.max(0, isl.hitFlash - dt);
    }
  };

  const moveReticle = (input, dt) => {
    let ax = axisX(input);
    let ay = axisY(input);
    if (ax !== 0 && ay !== 0) {
      ax *= 0.7071;
      ay *= 0.7071;
    }
    reticle.x = clamp(reticle.x + ax * RETICLE_SPEED * dt, RETICLE_MIN_X, RETICLE_MAX_X);
    reticle.y = clamp(reticle.y + ay * RETICLE_SPEED * dt, RETICLE_MIN_Y, RETICLE_MAX_Y);
  };

  const updateTokens = (dt) => {
    while (tokensSpawned < tokenSchedule.length && levelTime >= tokenSchedule[tokensSpawned].t) {
      spawnToken(tokenSchedule[tokensSpawned].type);
      tokensSpawned += 1;
    }
    for (const t of tokens) {
      if (t.dead) continue;
      t.age += dt;
      t.y += t.vy * dt;
      t.x = clamp(t.baseX + Math.sin(t.age * 2.2 + t.phase) * 12, 12, W - 12);
      if (t.y > H + 14) {
        t.dead = true;
        continue;
      }
      if (dist2(t.x, t.y, reticle.x, reticle.y) <= TOKEN_PICK_RADIUS * TOKEN_PICK_RADIUS) {
        collectToken(t);
      }
    }
  };

  const projectileCause = (p) => {
    if (!p) return "THE BARRAGE";
    if (p.kind === "meteor") {
      return p.solar ? "SOLAR METEOR" : p.frost ? "FROST METEOR" : "METEOR";
    }
    if (p.kind === "bolt") return "SPLIT BOLT";
    if (p.kind === "shard") return p.frost ? "FROST SHARD" : "STORM SHARD";
    if (p.kind === "bomb") return "DRONE BOMB";
    if (p.kind === "missile") return p.frost ? "FROST MISSILE" : "HOMING MISSILE";
    return CAUSE_NAMES[p.kind] || "THE BARRAGE";
  };

  const updateProjectiles = (edt) => {
    const maxMissileSpeed = 74 * Math.max(1, Math.min(1.25, pressureSpeed()));
    for (const p of projectiles) {
      if (p.dead) continue;
      if (phase !== "combat") return;

      if (p.kind === "missile") {
        p.life -= edt;
        if (p.life <= 0) {
          p.dead = true;
          continue;
        }
        if (!p.target || !p.target.alive) {
          let best = null;
          let bestD = Infinity;
          for (const isl of islands) {
            if (!isl.alive) continue;
            const d = dist2(p.x, p.y, isl.x, isl.y);
            if (d < bestD) {
              bestD = d;
              best = isl;
            }
          }
          if (best) p.target = best;
        }
        if (p.target && p.target.alive) {
          p.targetX = p.target.x;
          p.targetY = p.target.y - 4;
          const desired = Math.atan2(p.targetY - p.y, p.targetX - p.x);
          const current = Math.atan2(p.vy, p.vx);
          let diff = desired - current;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const maxTurn = p.turn * edt;
          const angle = current + clamp(diff, -maxTurn, maxTurn);
          p.speed = Math.min(maxMissileSpeed, p.speed + 12 * edt);
          p.vx = Math.cos(angle) * p.speed;
          p.vy = Math.sin(angle) * p.speed;
        }
        p.x += p.vx * edt;
        p.y += p.vy * edt;
        p.trailTimer -= edt;
        if (p.trailTimer <= 0) {
          p.trailTimer = 0.05;
          particles.push({
            x: p.x,
            y: p.y,
            vx: -p.vx * 0.08 + Math.sin(p.wobble + elapsed * 12) * 10,
            vy: -p.vy * 0.08 + 8,
            life: 0.24,
            color: p.frost ? "#9fffe6" : "#ff9b5c",
            size: 2,
          });
        }
        if (p.y > H + 24 || p.x < -34 || p.x > W + 34) {
          p.dead = true;
          continue;
        }
        const tgt = p.target && p.target.alive ? p.target : null;
        const hit =
          (tgt && dist2(p.x, p.y, tgt.x, tgt.y) <= 15 * 15) || p.y >= p.targetY;
        if (hit) {
          p.dead = true;
          if (tgt) damageIsland(tgt, p.x, p.targetY, projectileCause(p));
          else addExplosion(p.x, p.y, p.frost ? "#9fffe6" : "#ffb35c", 6, 50);
          if (state !== "playing" || phase !== "combat") return;
        }
        continue;
      }

      p.x += p.vx * edt;
      p.y += p.vy * edt;
      p.trailTimer -= edt;
      if (p.trailTimer <= 0) {
        p.trailTimer = 0.055;
        const trailColor =
          p.kind === "bolt"
            ? p.frost
              ? "#9fffe6"
              : "#c7a6ff"
            : p.kind === "shard"
              ? p.frost
                ? "#bff6ff"
                : "#9ff2ff"
              : p.kind === "bomb"
                ? "#ffcf6a"
                : p.frost
                  ? "#9fffe6"
                  : "#ff9b5c";
        particles.push({
          x: p.x,
          y: p.y,
          vx: -p.vx * 0.07 + Math.sin(p.wobble + elapsed * 9) * 8,
          vy: -p.vy * 0.07 + 8,
          life: 0.22,
          color: trailColor,
          size: 2,
        });
      }
      if (p.kind === "bolt" && !p.split && p.y >= p.splitY) {
        splitProjectile(p);
        continue;
      }
      if (p.y > H + 20 || p.x < -24 || p.x > W + 24) {
        p.dead = true;
        continue;
      }
      if (p.y >= p.targetY) {
        p.dead = true;
        if (p.target && p.target.alive) {
          damageIsland(p.target, p.x, p.targetY, projectileCause(p));
        } else {
          addExplosion(p.x, p.targetY, p.frost ? "#9fffe6" : "#ffb35c", 6, 50);
        }
        if (state !== "playing" || phase !== "combat") return;
      }
    }
  };

  const updateBombers = (edt) => {
    const pressure = Math.max(1, tuning.pressureMul);
    for (const b of bombers) {
      if (b.dead) continue;
      b.age += edt;
      b.x += b.dir * b.speed * edt;
      if (b.flash > 0) b.flash = Math.max(0, b.flash - edt);
      b.bombTimer -= edt;
      if (b.bombTimer <= 0 && b.x > 16 && b.x < W - 16) {
        spawnBombFrom(b);
        b.bombTimer = (1.3 + rng.next() * 0.5) / pressure;
      }
      if (b.x < -30 || b.x > W + 30) b.dead = true;
    }
  };

  const interceptProjectile = (p, b) => {
    let base =
      p.kind === "meteor"
        ? p.solar
          ? 45
          : 35
        : p.kind === "bolt"
          ? 55
          : p.kind === "shard"
            ? 22
            : p.kind === "bomb"
              ? 25
              : p.kind === "missile"
                ? 60
                : 25;
    if (b.surge) base = Math.round(base * 1.5);
    const pts = addScore(base + (b.depth > 0 ? 10 : 0));
    interceptions += 1;
    const color =
      p.kind === "bolt"
        ? p.frost
          ? "#9fffe6"
          : "#c7a6ff"
        : p.kind === "missile"
          ? p.frost
            ? "#bff6ff"
            : "#ffd0a0"
          : p.kind === "bomb"
            ? "#ffcf6a"
            : p.solar
              ? "#ffe27a"
              : p.frost
                ? "#9fffe6"
                : "#9ff2ff";
    addExplosion(p.x, p.y, color, p.kind === "missile" ? 12 : 7, 70);
    addFloater(
      p.x,
      p.y - 7,
      b.surge ? `SURGE +${pts}` : `+${pts}`,
      b.surge ? "#ffe27a" : b.depth > 0 ? "#ffe27a" : "#bff6ff"
    );
    if (b.depth < MAX_CHAIN_DEPTH && !b.surge) {
      addBlast(p.x, p.y, CHAIN_RADIUS, CHAIN_LIFE, b.depth + 1);
    }
  };

  const updateBlasts = (dt) => {
    for (const b of blasts) b.age += dt;
    const count = blasts.length;
    for (let bi = 0; bi < count; bi++) {
      const b = blasts[bi];
      if (b.age > b.life) continue;
      const grow = b.surge ? 0.55 + 0.45 * Math.min(1, b.age / 0.16) : 0.78 + 0.22 * Math.min(1, b.age / 0.1);
      const rad = b.maxR * grow;

      for (const t of tokens) {
        if (!t.dead && dist2(t.x, t.y, b.x, b.y) <= (rad + 4) * (rad + 4)) {
          collectToken(t);
        }
      }

      if (boss && !boss.dead) {
        hitBossWithBlast(b, rad);
        if (state !== "playing" || phase !== "combat") return;
      }

      for (const bm of bombers) {
        if (bm.dead) continue;
        const key = `b${bm.id}`;
        if (b.hitSet.has(key)) continue;
        if (dist2(bm.x, bm.y, b.x, b.y) <= (rad + 12) * (rad + 12)) {
          b.hitSet.add(key);
          bm.hp -= b.surge ? 2 : 1;
          bm.flash = 0.22;
          if (bm.hp <= 0) {
            bm.dead = true;
            const pts = addScore(Math.round(150 * tuning.bonusMul));
            addExplosion(bm.x, bm.y, bm.frost ? "#9fffe6" : "#ffb35c", 16, 110);
            addFloater(bm.x, bm.y - 14, `DRONE DOWN +${pts}`, "#ffe27a");
            shake = Math.max(shake, 0.2);
          } else {
            const pts = addScore(20);
            addExplosion(bm.x, bm.y, "#9ff2ff", 4, 40);
            addFloater(bm.x, bm.y - 12, `+${pts}`, "#bff6ff");
          }
        }
      }

      for (const p of projectiles) {
        if (p.dead) continue;
        if (dist2(p.x, p.y, b.x, b.y) <= (rad + 3) * (rad + 3)) {
          const key = `p${p.id}`;
          if (b.hitSet.has(key)) continue;
          b.hitSet.add(key);
          if ((p.layers || 1) > 1) {
            p.layers -= 1;
            const pts = addScore(5);
            addExplosion(p.x, p.y, p.frost ? "#bff6ff" : "#ffcf6a", 4, 45);
            addFloater(p.x, p.y - 8, `ARMOR +${pts}`, p.frost ? "#9fffe6" : "#ffcf6a");
            shake = Math.max(shake, 0.08);
          } else {
            p.dead = true;
            interceptProjectile(p, b);
          }
        }
      }
    }
  };

  const finishComplete = () => {
    if (state !== "playing" || phase !== "complete") return;
    const info = completeInfo;
    const nextC = info ? info.nextCycle : nextCycle(cycle);
    const maxed = info ? info.maxCycle : cycle >= 99;
    state = "won";
    message = maxed
      ? ENDING_STORY_MAX
      : `Cycle ${cycle} cleared - Cycle ${nextC} awaits! ${ENDING_STORY}`;
    phaseAge = 0;
    stageCheckpoint = null;
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);

    if (state === "title") {
      titleTime += dt;
      if (
        titleCheckpoint &&
        (isHit(input, LEFT) ||
          isHit(input, RIGHT) ||
          isHit(input, UP) ||
          isHit(input, DOWN))
      ) {
        titleChoice = titleChoice === "continue" ? "new" : "continue";
      }
      return;
    }
    if (state !== "playing") return;

    elapsed += dt;
    tickEffects(dt);
    if (shake > 0) shake = Math.max(0, shake - dt);
    if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
    if (surgeCooldown > 0) surgeCooldown = Math.max(0, surgeCooldown - dt);
    updateVisuals(dt);

    if (phase === "loss") {
      phaseAge += dt;
      phaseTimer -= dt;
      if (phaseTimer <= 0) {
        phase = "combat";
        lossInfo = null;
      }
      return;
    }

    if (phase === "defeat") {
      phaseAge += dt;
      phaseTimer -= dt;
      if (phaseTimer <= 0) {
        state = "over";
        if (!message) {
          message = `${LEVELS[level].fail} The last island fell to ${defeatInfo ? defeatInfo.cause : "the barrage"}.`;
        }
      }
      return;
    }

    if (phase === "clear") {
      phaseAge += dt;
      phaseTimer -= dt;
      if (
        phaseAge >= CLEAR_SKIP_DELAY &&
        (isHit(input, A) || isHit(input, B))
      ) {
        phaseTimer = 0;
      }
      if (phaseTimer <= 0) {
        const next = pendingNext > 0 ? pendingNext : level + 1;
        pendingNext = 0;
        clearInfo = null;
        startLevel(next);
      }
      return;
    }

    if (phase === "complete") {
      phaseAge += dt;
      phaseTimer -= dt;
      if (
        phaseAge >= COMPLETE_SKIP_DELAY &&
        (isHit(input, A) || isHit(input, B))
      ) {
        phaseTimer = 0;
      }
      if (phaseTimer <= 0) finishComplete();
      return;
    }

    moveReticle(input, dt);

    if (phase === "intro") {
      phaseTimer -= dt;
      phaseAge += dt;
      if (boss) updateBossEntry(dt);
      if (phaseTimer <= 0) {
        phase = "combat";
        phaseAge = 0;
        levelTime = 0;
      }
      return;
    }

    if (phase !== "combat") return;

    // Combat phase.
    if (boss) updateBossEntry(dt);
    if ((isHit(input, A) || isDown(input, A)) && cooldown <= 0) triggerBlast();
    if (LEVELS[level].world === 2 && (isHit(input, B) || isDown(input, B))) {
      triggerSurge();
    }

    levelTime += dt;
    while (queueIndex < queue.length && levelTime >= queue[queueIndex].t) {
      spawnFromQueue(queue[queueIndex]);
      queueIndex += 1;
    }

    updateTokens(dt);

    const edt = dt * (effects.slow > 0 ? SLOW_MULT : 1);
    updateBoss(edt);
    if (state !== "playing" || phase !== "combat") return;

    updateProjectiles(edt);
    if (state !== "playing" || phase !== "combat") return;

    updateBombers(edt);
    if (state !== "playing" || phase !== "combat") return;
    updateBlasts(dt);
    if (state !== "playing" || phase !== "combat") return;

    if (projectiles.some((p) => p.dead)) projectiles = projectiles.filter((p) => !p.dead);
    if (bombers.some((b) => b.dead)) bombers = bombers.filter((b) => !b.dead);
    if (blasts.some((b) => b.age >= b.life)) blasts = blasts.filter((b) => b.age < b.life);
    if (tokens.some((t) => t.dead)) tokens = tokens.filter((t) => !t.dead);

    if (!boss && queueIndex >= queue.length && projectiles.length === 0 && bombers.length === 0) {
      beginClear();
    }
  };

  // ---------------------------------------------------------------- rendering

  const drawIsland = (ctx, isl, pal) => {
    const bob = Math.round(Math.sin(elapsed * 2 + isl.bobPhase) * 2);
    const x = Math.round(isl.x);
    const y = Math.round(isl.y) + bob;
    const ip = pal.islandPalette;

    if (!isl.alive) {
      rect(ctx, x - 16, y + 2, 12, 6, ip.rockDark);
      rect(ctx, x - 12, y + 8, 8, 4, ip.rockDark);
      rect(ctx, x + 6, y + 5, 14, 5, ip.rock);
      rect(ctx, x + 12, y - 1, 8, 6, ip.rock);
      rect(ctx, x - 4, y + 10, 3, 3, ip.rockDark);
      const puff = Math.floor(elapsed * 4 + isl.id) % 3;
      rect(ctx, x - 2 + puff * 3, y - 4 - puff * 3, 4, 3, "#5a5a70");
      return;
    }

    const glowW = 26 + Math.round(Math.sin(elapsed * 3 + isl.id) * 3);
    ctx.save();
    ctx.fillStyle = ip.glow;
    ctx.beginPath();
    ctx.arc(x, y + 18, glowW * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    rect(ctx, x - 10, y + 12, 20, 3, ip.glow);

    const fl = 3 + (Math.floor(elapsed * 10 + isl.id * 2) % 2) * 2;
    rect(ctx, x - 13, y + 10, 4, fl, ip.thruster);
    rect(ctx, x + 9, y + 10, 4, fl, ip.thruster);

    // Jagged underside.
    rect(ctx, x - 22, y + 1, 44, 7, ip.rock);
    rect(ctx, x - 18, y + 8, 36, 4, ip.rockDark);
    rect(ctx, x - 11, y + 12, 22, 3, ip.rockDark);
    rect(ctx, x - 22, y + 1, 44, 2, ip.rockLight);
    rect(ctx, x - 15, y + 5, 7, 4, ip.rockLight);
    rect(ctx, x + 4, y + 5, 9, 4, ip.rock);
    rect(ctx, x - 4, y + 9, 6, 4, ip.rockDark);

    // Surface.
    rect(ctx, x - 23, y - 7, 46, 8, ip.top);
    rect(ctx, x - 22, y - 8, 44, 4, ip.topLight);
    rect(ctx, x - 19, y - 8, 38, 2, ip.topHi);
    rect(ctx, x - 23, y - 1, 46, 2, ip.edge);
    for (let i = 0; i < 4; i++) {
      const gx = x - 17 + i * 11 + ((isl.id * 3 + i) % 3);
      rect(ctx, gx, y - 10, 2, 3, ip.grass);
      rect(ctx, gx + 2, y - 9, 1, 2, ip.topLight);
    }

    // Beacon tower.
    rect(ctx, x - 3, y - 15, 6, 8, ip.beaconBase);
    rect(ctx, x - 2, y - 17, 4, 7, ip.beacon);
    rect(ctx, x - 1, y - 18, 2, 5, ip.beaconHi);
    rect(ctx, x - 5, y - 8, 10, 2, ip.beaconBase);

    // Damage cracks grow as hp drops.
    if (isl.hp === 2) {
      rect(ctx, x - 9, y - 4, 2, 4, "#14121f");
      rect(ctx, x + 5, y - 5, 2, 5, "#14121f");
      rect(ctx, x - 7, y + 1, 4, 2, "#14121f");
    } else if (isl.hp <= 1) {
      rect(ctx, x - 12, y - 5, 2, 7, "#14121f");
      rect(ctx, x - 10, y + 1, 5, 2, "#14121f");
      rect(ctx, x + 5, y - 6, 2, 8, "#14121f");
      rect(ctx, x + 2, y + 4, 4, 2, "#14121f");
      rect(ctx, x - 2, y - 7, 6, 2, "#14121f");
      rect(ctx, x + 11, y - 2, 3, 4, "#14121f");
    }
    if (isl.hitFlash > 0) {
      rect(ctx, x - 22, y - 12, 44, 24, `rgba(255,200,120,${Math.min(0.5, isl.hitFlash * 1.4)})`);
    }

    // Health pips.
    const pw = 20;
    const px = x - pw / 2;
    const py = y - 27;
    rect(ctx, px - 1, py - 1, pw + 2, 5, "#0c142c");
    rect(ctx, px, py, Math.round((pw * isl.hp) / isl.maxHp), 3, isl.hp > 1 ? "#7fe3a8" : "#ffcf6a");
  };

  const drawBackground = (ctx, pal, animT) => {
    clear(ctx, pal.sky[0]);
    for (let i = 0; i < 5; i++) {
      rect(ctx, 0, HUD_H + i * 45, W, 46, pal.sky[i]);
    }
    rect(ctx, 0, 220, W, 20, pal.horizon);

    // Stars (twinkle deterministically).
    const starCount =
      pal.weather === "storm"
        ? 20
        : pal.weather === "solar"
          ? 14
          : pal.weather === "aurora" || pal.weather === "void"
            ? 32
            : pal.weather === "frost"
              ? 26
              : 40;
    for (let i = 0; i < starCount; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = HUD_H + 2 + ((i * 37 + 11) % 140);
      const tw = Math.sin(animT * 2.3 + i * 1.7);
      if (tw < -0.55) continue;
      rect(ctx, sx, sy, i % 7 === 0 ? 2 : 1, 1, i % 5 === 0 ? pal.star2 : pal.star);
    }

    // Moon for the first two barrages; blazing sun for Solar Storm.
    if (pal.weather === "clouds") {
      rect(ctx, 250, 32, 22, 22, "#22355e");
      rect(ctx, 254, 32, 14, 2, "#304a7c");
      rect(ctx, 252, 36, 18, 12, "#2a426e");
      rect(ctx, 256, 38, 4, 4, "#1c2c4c");
    } else if (pal.weather === "storm") {
      rect(ctx, 244, 30, 24, 24, "#2a2258");
      rect(ctx, 248, 30, 16, 2, "#443a82");
      rect(ctx, 246, 35, 20, 12, "#33296c");
      rect(ctx, 250, 38, 5, 5, "#1c1740");
    } else if (pal.weather === "aurora") {
      // Pale moon behind the aurora ribbons.
      rect(ctx, 248, 32, 20, 20, "#2c4a66");
      rect(ctx, 252, 32, 12, 2, "#5a88a8");
      rect(ctx, 250, 36, 16, 12, "#3a6282");
      rect(ctx, 254, 38, 4, 4, "#1f3550");
    } else if (pal.weather === "frost") {
      rect(ctx, 248, 30, 22, 22, "#4a3f7c");
      rect(ctx, 252, 30, 14, 2, "#8a7ec4");
      rect(ctx, 250, 35, 18, 12, "#6456a0");
      rect(ctx, 254, 38, 5, 5, "#2c2454");
      rect(ctx, 256, 28, 2, 4, "#eef2ff");
      rect(ctx, 254, 30, 6, 2, "#eef2ff");
    } else if (pal.weather === "void") {
      const pulse = 0.5 + 0.5 * Math.sin(animT * 2.8);
      glowCircle(ctx, 262, 52, 30 + pulse * 5, "rgba(150,120,255,0.16)");
      ringCircle(ctx, 262, 52, 18 + pulse * 3, "rgba(184,230,255,0.45)", 2);
      ringCircle(ctx, 262, 52, 10 + pulse * 2, "rgba(255,226,122,0.55)", 2);
      rect(ctx, 258, 48, 8, 8, "#f4ecff");
      rect(ctx, 260, 50, 4, 4, "#ffe27a");
    } else {
      const pulse = 0.5 + 0.5 * Math.sin(animT * 2.4);
      glowCircle(ctx, 264, 52, 34 + pulse * 4, "rgba(255,170,70,0.18)");
      glowCircle(ctx, 264, 52, 22 + pulse * 2, "rgba(255,220,120,0.28)");
      ctx.save();
      ctx.fillStyle = "#ffd66e";
      ctx.beginPath();
      ctx.arc(264, 52, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      rect(ctx, 258, 45, 6, 3, "#fff4c4");
      rect(ctx, 260, 49, 4, 8, "#fff0b0");
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + animT * 0.25;
        const r1 = 18 + (i % 2) * 3;
        const r2 = 30 + pulse * 5;
        rect(
          ctx,
          Math.round(264 + Math.cos(ang) * (r1 + r2) * 0.5),
          Math.round(52 + Math.sin(ang) * (r1 + r2) * 0.5),
          3,
          2,
          "rgba(255,210,110,0.45)"
        );
      }
    }

    // Drifting clouds / storm banks / ember haze.
    const cloudCount = pal.weather === "storm" ? 7 : 5;
    for (let i = 0; i < cloudCount; i++) {
      const speed = pal.weather === "storm" ? 8 + i * 2 : 3 + i;
      const cx = ((i * 82 + animT * speed) % (W + 90)) - 50;
      const cy = 66 + ((i * 41) % 124);
      rect(ctx, Math.round(cx), cy, 58, 6, pal.cloud);
      rect(ctx, Math.round(cx) + 12, cy - 4, 30, 4, pal.cloud2);
      rect(ctx, Math.round(cx) + 24, cy + 6, 42, 4, pal.cloud);
    }

    if (pal.weather === "aurora" || pal.weather === "void") {
      // Drifting aurora curtains.
      for (let i = 0; i < 4; i++) {
        const baseX = 40 + i * 72;
        const phase = animT * (0.5 + i * 0.12) + i * 1.7;
        const topY = 42 + Math.round(Math.sin(phase) * 8) + i * 8;
        for (let k = 0; k < 5; k++) {
          const bandX = Math.round(baseX + Math.sin(phase + k * 0.5) * 18);
          const bandY = topY + k * 8;
          const col =
            i % 2 === 0
              ? `rgba(110,255,220,${(0.16 - k * 0.02).toFixed(2)})`
              : `rgba(170,150,255,${(0.16 - k * 0.02).toFixed(2)})`;
          rect(ctx, bandX, bandY, 54 - k * 6, 5, col);
        }
      }
    }
    if (pal.weather === "frost") {
      // Slow drifting snow.
      for (let i = 0; i < 26; i++) {
        const sx = (i * 53 + Math.sin(animT * 0.8 + i) * 18 + W) % W;
        const sy = HUD_H + ((i * 37 + animT * (12 + (i % 4) * 4)) % 210);
        rect(ctx, Math.round(sx), Math.round(sy), i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1, "rgba(235,240,255,0.45)");
      }
    }

    if (pal.weather === "storm") {
      // Rain streaks.
      for (let i = 0; i < 34; i++) {
        const rx = (i * 47 + animT * 46) % (W + 20) - 10;
        const ry = HUD_H + ((i * 31 + animT * 170) % 220);
        rect(ctx, Math.round(rx), Math.round(ry), 1, 5, "rgba(180,210,255,0.24)");
      }
      // Periodic lightning flash.
      const cycle = animT % 4.2;
      const flash = cycle < 0.1 || (cycle > 0.2 && cycle < 0.27);
      if (flash) {
        rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(200,220,255,0.10)");
        rect(ctx, 34, 54, 2, 20, "#e8ecff");
        rect(ctx, 36, 74, 8, 2, "#e8ecff");
        rect(ctx, 44, 76, 2, 16, "#e8ecff");
        rect(ctx, 46, 92, 7, 2, "#e8ecff");
      }
    } else if (pal.weather === "solar") {
      // Rising embers and solar wind.
      for (let i = 0; i < 20; i++) {
        const ex = (i * 61 + Math.sin(animT + i) * 14 + W) % W;
        const ey = H - ((i * 29 + animT * (20 + (i % 5) * 5)) % 220);
        rect(ctx, Math.round(ex), Math.round(ey), i % 3 === 0 ? 2 : 1, 2, i % 2 ? "#ffb35c" : "#ffe27a");
      }
    }

    // Bottom fog.
    for (let i = 0; i < 8; i++) {
      const fx = ((i * 47 + animT * 5) % (W + 40)) - 20;
      rect(ctx, Math.round(fx), 230, 34, 3, pal.cloud2);
    }
  };

  const drawToken = (ctx, t) => {
    const def = EFFECTS[t.type];
    const x = Math.round(t.x);
    const y = Math.round(t.y);
    const bob = Math.round(Math.sin(t.age * 5 + t.phase) * 2);
    const yy = y + bob;
    const pulse = 0.5 + 0.5 * Math.sin(t.age * 6 + t.phase);
    glowCircle(ctx, x, yy, 12 + pulse * 2, "rgba(255,255,255,0.10)");
    rect(ctx, x - 5, yy - 8, 10, 16, "#0a1428");
    rect(ctx, x - 8, yy - 5, 16, 10, "#0a1428");
    rect(ctx, x - 6, yy - 7, 12, 14, def.color);
    rect(ctx, x - 8, yy - 4, 16, 8, def.color);
    rect(ctx, x - 4, yy - 6, 8, 12, "#f4ffff");
    rect(ctx, x - 5, yy - 3, 10, 6, def.color);
    text(ctx, def.short, x, yy - 4, { color: "#08101e", size: 8, align: "center" });
    // Small glint.
    if (pulse > 0.5) rect(ctx, x + 6, yy - 9, 2, 2, "#ffffff");
  };

  const drawProjectile = (ctx, p) => {
    const px = Math.round(p.x);
    const py = Math.round(p.y);
    const isFrost = !!p.frost;
    if (p.kind === "meteor") {
      const col = isFrost ? "#8fe8ff" : p.solar ? "#ffe27a" : "#ff7a4a";
      const bright = isFrost ? "#f0ffff" : p.solar ? "#fff4c8" : "#ffcf6a";
      rect(ctx, px - 1, py - 9, 2, 5, isFrost ? "rgba(140,230,255,0.35)" : "rgba(255,140,80,0.35)");
      glowCircle(ctx, px, py, 8, isFrost ? "rgba(140,230,255,0.25)" : p.solar ? "rgba(255,210,110,0.25)" : "rgba(255,120,60,0.22)");
      rect(ctx, px - 3, py - 4, 6, 8, col);
      rect(ctx, px - 2, py - 5, 4, 9, bright);
      rect(ctx, px - 1, py - 4, 2, 4, "#fff4c8");
      rect(ctx, px - 2, py + 4, 4, 2, isFrost ? "#3a8ab0" : p.solar ? "#c97a2a" : "#c94a32");
      rect(ctx, px - 4, py - 1, 1, 4, bright);
      rect(ctx, px + 3, py - 1, 1, 4, bright);
    } else if (p.kind === "bolt") {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 16 + p.wobble);
      glowCircle(ctx, px, py, 9, isFrost ? `rgba(140,255,230,${0.18 + pulse * 0.1})` : `rgba(190,150,255,${0.18 + pulse * 0.1})`);
      rect(ctx, px - 4, py - 3, 8, 6, isFrost ? "#3a9a9a" : "#7c55d6");
      rect(ctx, px - 3, py - 6, 6, 12, isFrost ? "#7fe8d8" : "#b58cff");
      rect(ctx, px - 2, py - 7, 4, 14, isFrost ? "#d8fff8" : "#e0cfff");
      rect(ctx, px - 1, py - 4, 2, 7, "#ffffff");
      rect(ctx, px - 6, py - 1, 2, 3, isFrost ? "#9fffe6" : "#c7a6ff");
      rect(ctx, px + 4, py - 1, 2, 3, isFrost ? "#9fffe6" : "#c7a6ff");
    } else if (p.kind === "shard") {
      glowCircle(ctx, px, py, 6, isFrost ? "rgba(160,255,235,0.20)" : "rgba(160,220,255,0.18)");
      rect(ctx, px - 2, py - 4, 4, 8, isFrost ? "#5fc8c8" : "#6fb6e8");
      rect(ctx, px - 1, py - 5, 2, 10, isFrost ? "#e0fff8" : "#c7f2ff");
      rect(ctx, px - 3, py - 1, 1, 3, isFrost ? "#9fffe6" : "#9ff2ff");
      rect(ctx, px + 2, py - 1, 1, 3, isFrost ? "#9fffe6" : "#9ff2ff");
    } else if (p.kind === "missile") {
      glowCircle(ctx, px, py, 8, isFrost ? "rgba(140,230,255,0.20)" : "rgba(255,120,80,0.20)");
      rect(ctx, px - 3, py - 5, 6, 10, isFrost ? "#3a7ab0" : "#d94f3a");
      rect(ctx, px - 2, py - 6, 4, 11, isFrost ? "#7fd8ff" : "#ff9b6a");
      rect(ctx, px - 1, py - 5, 2, 4, "#fff0c8");
      rect(ctx, px - 5, py + 1, 2, 5, isFrost ? "#9fffe6" : "#ffb35c");
      rect(ctx, px + 3, py + 1, 2, 5, isFrost ? "#9fffe6" : "#ffb35c");
      rect(ctx, px - 2, py + 5, 4, 3, isFrost ? "#c8fffa" : "#ffe27a");
      const side = p.vx < 0 ? -1 : 1;
      rect(ctx, px + side * 4, py - 2, 2, 4, isFrost ? "#bff6ff" : "#ffcf6a");
    } else if (p.kind === "bomb") {
      glowCircle(ctx, px, py, 7, isFrost ? "rgba(140,230,255,0.18)" : "rgba(255,200,100,0.18)");
      rect(ctx, px - 3, py - 4, 6, 8, isFrost ? "#2a4a66" : "#3a3550");
      rect(ctx, px - 2, py - 5, 4, 10, isFrost ? "#4f7f9a" : "#5d5878");
      rect(ctx, px - 1, py - 6, 2, 3, isFrost ? "#9fffe6" : "#ffcf6a");
      rect(ctx, px - 1, py - 8, 2, 2, "#fff4c4");
      rect(ctx, px - 5, py - 2, 2, 4, isFrost ? "#5fc8d8" : "#ff7a4a");
      rect(ctx, px + 3, py - 2, 2, 4, isFrost ? "#5fc8d8" : "#ff7a4a");
    }
    if ((p.layers || 1) > 1) {
      const n = p.layers;
      for (let i = 0; i < n; i++) {
        rect(ctx, px - n * 2 + i * 4, py - 13, 3, 2, i === 0 ? "#ffffff" : isFrost ? "#9fffe6" : "#ffcf6a");
      }
    }
  };

  const drawBomber = (ctx, b) => {
    if (b.dead) return;
    const x = Math.round(b.x);
    const y = Math.round(b.y + Math.sin(b.age * 4 + b.bobPhase) * 2);
    const rotor = Math.floor(elapsed * 16 + b.id) % 2;
    glowCircle(ctx, x, y, 18, "rgba(255,120,90,0.12)");
    // Rotor mast and blades.
    rect(ctx, x - 2, y - 11, 4, 4, "#4a4664");
    rect(ctx, x - (rotor ? 15 : 7), y - 12, rotor ? 30 : 14, 2, "#a9b8d8");
    rect(ctx, x - 1, y - 10, 2, 2, "#dfe8ff");
    // Wings.
    rect(ctx, x - 16, y - 3, 32, 4, "#2a2942");
    rect(ctx, x - 16, y - 3, 6, 4, "#443f66");
    rect(ctx, x + 10, y - 3, 6, 4, "#443f66");
    // Hull.
    rect(ctx, x - 8, y - 5, 16, 10, "#3d3a5c");
    rect(ctx, x - 6, y - 7, 12, 4, "#5a5682");
    rect(ctx, x - 5, y + 3, 10, 4, "#28263f");
    rect(ctx, x - 2, y - 6, 4, 4, "#9ff2ff");
    // Red sensor eye.
    const blink = Math.floor(elapsed * 6 + b.id) % 2 === 0;
    rect(ctx, x - 1, y + 1, 3, 2, blink ? "#ff5c4a" : "#8a2c2c");
    // Engine glow.
    rect(ctx, x - 3, y + 7, 3, 2, "#ffb35c");
    rect(ctx, x + 1, y + 7, 3, 2, "#ffb35c");
    // Bomb bay hatch.
    rect(ctx, x - 2, y + 7, 4, 2, "#12111e");
    if (b.flash > 0) {
      rect(ctx, x - 15, y - 10, 30, 20, `rgba(200,245,255,${Math.min(0.5, b.flash * 2)})`);
    }
    // HP pips.
    rect(ctx, x - 6, y - 17, 12, 3, "#0c142c");
    rect(ctx, x - 5, y - 16, Math.round(10 * (b.hp / b.maxHp)), 1, "#ffcf6a");
  };

  const drawBoss = (ctx) => {
    if (!boss) return;
    if (boss.dead) return;
    const x = Math.round(boss.x);
    const y = Math.round(boss.y);
    const bob = Math.round(Math.sin(boss.moveT * 2.4) * 1);
    const yy = y + bob;
    const phase2 = boss.hp <= boss.maxHp * 0.5;

    if (boss.variant === "vesper") {
      // Rival airship: sleeker Rime Harrier with a single core.
      glowCircle(ctx, x, yy + 4, 34, "rgba(190,160,255,0.16)");
      const flame = 4 + (Math.floor(elapsed * 14) % 2) * 3;
      rect(ctx, x - 20, yy + 10, 5, flame, "#d9c4ff");
      rect(ctx, x + 15, yy + 10, 5, flame, "#d9c4ff");
      rect(ctx, x - 34, yy - 7, 68, 4, "#3a2c6e");
      rect(ctx, x - 42, yy - 4, 16, 8, "#5a489a");
      rect(ctx, x + 26, yy - 4, 16, 8, "#5a489a");
      rect(ctx, x - 46, yy - 2, 6, 5, "#a88ae8");
      rect(ctx, x + 40, yy - 2, 6, 5, "#a88ae8");
      rect(ctx, x - 26, yy - 16, 52, 26, "#2c2458");
      rect(ctx, x - 20, yy - 22, 40, 8, "#51418e");
      rect(ctx, x - 12, yy - 26, 24, 6, "#8a72cc");
      rect(ctx, x - 26, yy - 16, 52, 3, "#6a56b0");
      rect(ctx, x - 4, yy - 34, 8, 10, "#b9a2ff");
      rect(ctx, x - 2, yy - 38, 4, 6, "#eee6ff");
      rect(ctx, x - 12, yy - 20, 24, 3, phase2 ? "#ff7a9a" : "#ffe27a");
      rect(ctx, x - 8, yy + 8, 16, 4, "#1c163c");
      for (let i = -2; i <= 2; i++) {
        rect(ctx, x + i * 9, yy - 12, 2, 18, i % 2 === 0 ? "#211a46" : "#423474");
      }
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 8);
      glowCircle(ctx, x, yy - 2, 14 + pulse * 3, "rgba(255,160,200,0.28)");
      rect(ctx, x - 8, yy - 10, 16, 16, "#241a48");
      rect(ctx, x - 6, yy - 8, 12, 12, phase2 ? "#ff8aa8" : "#ffe27a");
      rect(ctx, x - 3, yy - 5, 6, 6, "#ffffff");
      if (boss.hitFlash > 0) {
        rect(ctx, x - 44, yy - 36, 88, 56, `rgba(220,200,255,${Math.min(0.42, boss.hitFlash * 2.6)})`);
      }
      return;
    }

    if (boss.variant === "colossus") {
      // Aurora Maw: broad Northlight Colossus with twin gold cores.
      glowCircle(ctx, x, yy + 6, 58, "rgba(150,130,255,0.14)");
      const flame = 6 + (Math.floor(elapsed * 11) % 2) * 4;
      for (const ex of [-44, -22, 22, 44]) {
        rect(ctx, x + ex - 3, yy + 16, 6, flame, "#8a7aff");
        rect(ctx, x + ex - 1, yy + 16, 2, flame + 2, "#b8e6ff");
      }
      rect(ctx, x - 62, yy - 6, 124, 12, "#211a44");
      rect(ctx, x - 62, yy - 6, 124, 3, "#4c3f8a");
      rect(ctx, x - 66, yy - 2, 8, 7, "#6a58b8");
      rect(ctx, x + 58, yy - 2, 8, 7, "#6a58b8");
      rect(ctx, x - 56, yy + 6, 14, 7, "#171232");
      rect(ctx, x + 42, yy + 6, 14, 7, "#171232");
      rect(ctx, x - 52, yy - 16, 104, 30, "#2a2358");
      rect(ctx, x - 46, yy - 22, 92, 7, "#443a80");
      rect(ctx, x - 36, yy - 28, 72, 7, "#6252aa");
      rect(ctx, x - 26, yy - 34, 52, 7, "#8a76d8");
      rect(ctx, x - 52, yy - 16, 104, 3, "#5344a0");
      rect(ctx, x - 50, yy + 12, 100, 4, "#171232");
      rect(ctx, x - 12, yy - 40, 24, 7, "#3a2f78");
      rect(ctx, x - 8, yy - 45, 16, 6, "#6f5cc0");
      rect(ctx, x - 10, yy - 40, 20, 3, phase2 ? "#ff7aa8" : "#ffe27a");
      for (let i = -4; i <= 4; i++) {
        rect(ctx, x + i * 11, yy - 12, 2, 22, i % 2 === 0 ? "#1c1640" : "#382d6e");
      }
      rect(ctx, x - 14, yy + 8, 28, 4, "#120e28");
      for (let i = 0; i < 4; i++) {
        rect(ctx, x - 12 + i * 7, yy + 9, 4, 2, phase2 ? "#ff7aa8" : "#b8e6ff");
      }
    }

    if (boss.variant === "colossus") {
      for (let i = 0; i < boss.weakpoints.length; i++) {
        const wp = boss.weakpoints[i];
        const wx = Math.round(boss.x + wp.ox);
        const wy = Math.round(boss.y + wp.oy + bob);
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7 + i * 2);
        const flash = boss.weakFlash[i] > 0;
        glowCircle(ctx, wx, wy, 13 + pulse * 2, flash ? "rgba(255,255,255,0.6)" : "rgba(255,220,130,0.32)");
        rect(ctx, wx - 9, wy - 9, 18, 18, "#120e28");
        rect(ctx, wx - 7, wy - 7, 14, 14, flash ? "#ffffff" : phase2 ? "#ff7aa8" : "#ffe27a");
        rect(ctx, wx - 4, wy - 4, 8, 8, flash ? "#ffffff" : "#fffbe0");
        rect(ctx, wx - 2, wy - 2, 4, 4, flash ? "#fffbe0" : "#ffcf6a");
        ringCircle(ctx, wx, wy, 11, flash ? "#ffffff" : "#ffe27a", 1);
      }
      if (boss.hitFlash > 0) {
        rect(ctx, x - 62, yy - 46, 124, 66, `rgba(220,210,255,${Math.min(0.42, boss.hitFlash * 2.6)})`);
      }
      return;
    }

    // Engine glow and exhaust.
    glowCircle(ctx, x, yy + 6, 54, "rgba(255,120,60,0.10)");
    const flame = 5 + (Math.floor(elapsed * 12) % 2) * 3;
    for (const ex of [-38, -20, 20, 38]) {
      rect(ctx, x + ex - 3, yy + 16, 6, flame, "#ff7a3a");
      rect(ctx, x + ex - 1, yy + 16, 2, flame + 2, "#ffe27a");
    }

    // Outer wings.
    rect(ctx, x - 58, yy - 5, 116, 10, "#3a1a26");
    rect(ctx, x - 58, yy - 5, 116, 3, "#6b2c32");
    rect(ctx, x - 60, yy - 2, 6, 7, "#8a3a30");
    rect(ctx, x + 54, yy - 2, 6, 7, "#8a3a30");
    rect(ctx, x - 52, yy + 5, 12, 6, "#2a1320");
    rect(ctx, x + 40, yy + 5, 12, 6, "#2a1320");
    rect(ctx, x - 54, yy + 11, 6, 4, "#ff9b4a");
    rect(ctx, x + 48, yy + 11, 6, 4, "#ff9b4a");

    // Main armored hull.
    rect(ctx, x - 46, yy - 14, 92, 28, "#4a1f2a");
    rect(ctx, x - 42, yy - 18, 84, 6, "#7a2f2e");
    rect(ctx, x - 34, yy - 22, 68, 6, "#a8432e");
    rect(ctx, x - 28, yy - 26, 56, 6, "#d1603a");
    rect(ctx, x - 46, yy - 14, 92, 3, "#8a3a3a");
    rect(ctx, x - 44, yy + 12, 88, 4, "#2e141f");

    // Bridge and antennae.
    rect(ctx, x - 14, yy - 32, 28, 8, "#5a2630");
    rect(ctx, x - 10, yy - 36, 20, 6, "#7a3438");
    rect(ctx, x - 6, yy - 40, 12, 5, "#b4523a");
    rect(ctx, x - 8, yy - 34, 16, 3, phase2 ? "#ff5c4a" : "#ffcf6a");
    rect(ctx, x - 22, yy - 26, 3, 8, "#d1603a");
    rect(ctx, x + 19, yy - 26, 3, 8, "#d1603a");

    // Armor plate seams.
    for (let i = -3; i <= 3; i++) {
      rect(ctx, x + i * 11, yy - 10, 2, 20, i % 2 === 0 ? "#381622" : "#612630");
    }
    // Core vents.
    rect(ctx, x - 12, yy + 7, 24, 4, "#1c0c14");
    for (let i = 0; i < 4; i++) {
      rect(ctx, x - 10 + i * 7, yy + 8, 4, 2, phase2 ? "#ff7a4a" : "#ffcf6a");
    }

    // Weakpoint cores.
    for (let i = 0; i < boss.weakpoints.length; i++) {
      const wp = boss.weakpoints[i];
      const wx = Math.round(boss.x + wp.ox);
      const wy = Math.round(boss.y + wp.oy + bob);
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 7 + i * 2);
      const flash = boss.weakFlash[i] > 0;
      glowCircle(ctx, wx, wy, 13 + pulse * 2, flash ? "rgba(255,255,255,0.6)" : "rgba(255,170,80,0.30)");
      rect(ctx, wx - 9, wy - 9, 18, 18, "#1c0c14");
      rect(ctx, wx - 7, wy - 7, 14, 14, flash ? "#ffffff" : phase2 ? "#ff6a4a" : "#ffb35c");
      rect(ctx, wx - 4, wy - 4, 8, 8, flash ? "#ffffff" : "#fff4c4");
      rect(ctx, wx - 2, wy - 2, 4, 4, flash ? "#fff4c4" : "#ff7a3a");
      ringCircle(ctx, wx, wy, 11, flash ? "#ffffff" : "#ffcf6a", 1);
    }

    if (boss.hitFlash > 0) {
      rect(ctx, x - 58, yy - 40, 116, 64, `rgba(255,220,160,${Math.min(0.42, boss.hitFlash * 2.6)})`);
    }
  };

  const drawBlasts = (ctx) => {
    for (const b of blasts) {
      const t = Math.min(1, b.age / b.life);
      const grow = b.surge
        ? 0.55 + 0.45 * Math.min(1, b.age / 0.16)
        : 0.78 + 0.22 * Math.min(1, b.age / 0.1);
      const ringR = b.maxR * (0.35 + 0.65 * Math.min(1, b.age / (b.surge ? 0.3 : 0.24)));
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      if (b.surge) {
        ctx.fillStyle = `rgba(190,250,255,${0.12 * alpha + 0.05})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.maxR * grow, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,226,122,${0.9 * alpha})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(190,250,255,${0.75 * alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR * 0.78, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,255,255,${0.5 * alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR * 0.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (b.depth === 0) {
        ctx.fillStyle = `rgba(120,235,255,${0.16 * alpha + 0.06})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.maxR * grow, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(190,250,255,${0.85 * alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,230,140,${0.6 * alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255,205,110,${0.2 * alpha})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.maxR * grow, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,225,150,${0.8 * alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const drawReticle = (ctx) => {
    const rx = Math.round(reticle.x);
    const ry = Math.round(reticle.y);
    const ready = cooldown <= 0;
    const extended = effects.extend > 0 ? 4 : 0;
    const rcol = effects.rapid > 0 ? (ready ? "#ffe27a" : "#a8894a") : ready ? "#9ff2ff" : "#6b8aa8";
    const half = 11 + extended;
    const pulse = ready ? Math.floor(elapsed * 6) % 2 : 0;

    if (effects.extend > 0) {
      ringCircle(ctx, rx, ry, BLAST_RADIUS * EXTEND_MULT * 0.86, "rgba(127,233,255,0.16)", 1);
    }
    if (LEVELS[level].world === 2 && surgeCooldown <= 0) {
      const sp = Math.floor(elapsed * 5) % 2;
      ringCircle(ctx, rx, ry, 15 + sp * 2, "rgba(255,226,122,0.28)", 1);
    }

    rect(ctx, rx - half, ry - half, 8, 2, rcol);
    rect(ctx, rx - half, ry - half, 2, 8, rcol);
    rect(ctx, rx + half - 8, ry - half, 8, 2, rcol);
    rect(ctx, rx + half - 2, ry - half, 2, 8, rcol);
    rect(ctx, rx - half, ry + half - 2, 2, 8, rcol);
    rect(ctx, rx - half, ry + half - 8, 8, 2, rcol);
    rect(ctx, rx + half - 8, ry + half - 2, 8, 2, rcol);
    rect(ctx, rx + half - 2, ry + half - 8, 2, 8, rcol);
    rect(ctx, rx - 2, ry - 2, 4, 4, ready ? "#e8ffff" : "#456078");
    rect(ctx, rx - 1, ry - 1, 2, 2, ready ? (effects.rapid > 0 ? "#ffcf6a" : "#4fd8ff") : "#2b3f52");
    if (ready && pulse) {
      rect(ctx, rx - half - 4, ry, 3, 1, rcol);
      rect(ctx, rx + half + 1, ry, 3, 1, rcol);
      rect(ctx, rx, ry - half - 4, 1, 3, rcol);
      rect(ctx, rx, ry + half + 1, 1, 3, rcol);
    }
    if (!ready) {
      const frac = cooldownMax > 0 ? 1 - cooldown / cooldownMax : 1;
      rect(ctx, rx - 12, ry + 16, 24, 3, "#12233c");
      rect(ctx, rx - 12, ry + 16, Math.round(24 * frac), 3, effects.rapid > 0 ? "#ffe27a" : "#ffb35c");
    }
  };

  const drawHud = (ctx, pal) => {
    const lv = LEVELS[level];
    rect(ctx, 0, 0, W, HUD_H, "#070d20");
    rect(ctx, 0, HUD_H - 1, W, 1, "#2c4a7a");
    text(ctx, `SCORE ${score}`, 4, 5, { color: "#f4edcf", size: 8, align: "left" });
    const hudMid = `W${lv.world}-${lv.stage} ISLES ${aliveIslands}/${islands.length || 0}${
      cycle > 1 ? ` CYCLE ${cycle}` : ""
    }`;
    text(ctx, hudMid, W / 2 - 8, 5, {
      color: aliveIslands <= 1 && state === "playing" ? "#ff9b8a" : "#9fe1ff",
      size: 7,
      align: "center",
    });
    const readyFrac = cooldownMax > 0 ? clamp(1 - cooldown / cooldownMax, 0, 1) : 1;
    const world2 = lv.world === 2;
    const surgeFrac = clamp(1 - surgeCooldown / SURGE_COOLDOWN, 0, 1);
    text(ctx, "A", 226, 6, { color: "#9fe1ff", size: 6, align: "left" });
    rect(ctx, 234, 4, 22, 10, "#12203a");
    rect(ctx, 235, 5, Math.round(20 * readyFrac), 8, readyFrac >= 1 ? "#7fe3ff" : "#ffb35c");
    text(ctx, "B", 260, 6, { color: world2 ? "#ffe27a" : "#4a5a78", size: 6, align: "left" });
    rect(ctx, 268, 4, 46, 10, "#12203a");
    if (world2) {
      rect(ctx, 269, 5, Math.round(44 * surgeFrac), 8, surgeFrac >= 1 ? "#ffe27a" : "#9a7a3a");
    }

    // Effect chips along the bottom.
    const keys = ["extend", "rapid", "slow", "double"].filter((k) => effects[k] > 0);
    let cx = 4;
    for (const key of keys) {
      const def = EFFECTS[key];
      const remain = effects[key];
      const dur = def.duration * Math.min(2, tuning.bonusMul);
      rect(ctx, cx, H - 13, 44, 10, "rgba(6,12,28,0.82)");
      rect(ctx, cx, H - 13, 44, 1, def.color);
      rect(ctx, cx, H - 4, 44, 1, def.color);
      text(ctx, `${def.short} ${Math.ceil(remain)}s`, cx + 22, H - 12, {
        color: def.color,
        size: 7,
        align: "center",
      });
      rect(ctx, cx + 1, H - 5, Math.round(42 * clamp(remain / Math.max(0.01, dur), 0, 1)), 1, def.color);
      cx += 48;
    }

    if (boss && !boss.dead) {
      text(ctx, boss.name, W / 2, 22, {
        color: boss.hp <= boss.maxHp * 0.5 ? "#ff9b9a" : "#ffd27a",
        size: 7,
        align: "center",
      });
      rect(ctx, 69, 32, 182, 8, "#160b14");
      const frac = clamp(boss.hp / boss.maxHp, 0, 1);
      const barCol = boss.frost
        ? boss.hp <= boss.maxHp * 0.5
          ? "#ff7aa8"
          : "#9fffe6"
        : boss.hp <= boss.maxHp * 0.5
          ? "#ff7a4a"
          : "#ffcf6a";
      rect(ctx, 70, 33, Math.round(180 * frac), 6, barCol);
      rect(ctx, 70, 33, Math.round(180 * frac), 2, "#fff0c8");
    }
  };

  const wrapLines = (str, maxChars) => {
    const words = String(str || "").split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = "";
    for (const w of words) {
      if (!cur) cur = w;
      else if ((cur + " " + w).length <= maxChars) cur += " " + w;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [""];
  };

  const drawBanner = (ctx, pal) => {
    if (phase === "intro") {
      const lv = LEVELS[level];
      const stats = [];
      if (lv.tip) stats.push({ text: lv.tip, color: "#ffe27a" });
      if (cycle > 1) {
        const nt = cycleTuning(cycle);
        stats.push({
          text: `CYCLE ${cycle}: HP x${fmtMul(nt.enemyHpMul)} PRESSURE x${fmtMul(nt.pressureMul)} SCORE x${fmtMul(nt.scoreMul)}`,
          color: "#ffcf6a",
        });
      } else if (!lv.tip) {
        stats.push({ text: "D-PAD AIM  A INTERCEPT  (B SURGE IN WORLD 2)", color: "#9fb8d0" });
      }
      const h = stats.length ? 84 : 72;
      const y = 70;
      rect(ctx, 36, y, 248, h, "rgba(6,11,28,0.88)");
      rect(ctx, 36, y, 248, 1, pal.accent);
      rect(ctx, 36, y + h - 1, 248, 1, pal.accent);
      text(ctx, `WORLD ${lv.world} · STAGE ${lv.worldName}`, W / 2, y + 6, {
        color: pal.banner,
        size: 7,
        align: "center",
      });
      text(ctx, lv.name, W / 2, y + 17, {
        color: "#f4edcf",
        size: 17,
        align: "center",
      });
      text(ctx, lv.sub, W / 2, y + 42, {
        color: pal.accent,
        size: 7,
        align: "center",
      });
      for (let i = 0; i < stats.length; i++) {
        text(ctx, stats[i].text, W / 2, y + 55 + i * 11, {
          color: stats[i].color,
          size: 6,
          align: "center",
        });
      }
    } else if (phase === "clear" && clearInfo) {
      if (phaseAge < CLEAR_PRE_DELAY) return;
      const info = clearInfo;
      const x = 36;
      const y = 60;
      const w = 248;
      const h = 118;
      rect(ctx, x, y, w, h, "rgba(6,11,28,0.90)");
      rect(ctx, x, y, w, 2, pal.accent);
      rect(ctx, x, y + h - 2, w, 2, pal.accent);
      text(ctx, info.title, W / 2, y + 8, {
        color: pal.banner,
        size: info.kind === "world" ? 15 : 13,
        align: "center",
      });
      text(ctx, info.subtitle, W / 2, y + 27, {
        color: "#f4edcf",
        size: 8,
        align: "center",
      });
      const bonusLine = `${info.cycle > 1 ? `CYCLE ${info.cycle}  ` : ""}+${info.bonus} BONUS  SCORE ${info.score}`;
      text(ctx, bonusLine, W / 2, y + 40, {
        color: "#ffe27a",
        size: 8,
        align: "center",
      });
      rect(ctx, 72, y + 51, 176, 1, "#2c4a7a");
      const storyLines = wrapLines(info.story, 54);
      for (let i = 0; i < Math.min(2, storyLines.length); i++) {
        text(ctx, storyLines[i], W / 2, y + 56 + i * 10, {
          color: "#d8ecff",
          size: 7,
          align: "center",
        });
      }
      text(ctx, info.nextLabel, W / 2, y + 79, {
        color: pal.accent,
        size: 7,
        align: "center",
      });
      const duration = info.kind === "world" ? WORLD_CLEAR_BEAT_TIME : CLEAR_BEAT_TIME;
      const progress = clamp(phaseTimer / duration, 0, 1);
      rect(ctx, 86, y + 93, 148, 5, "#12233c");
      rect(ctx, 86, y + 93, Math.round(148 * progress), 5, pal.accent);
      const canSkip = phaseAge >= CLEAR_SKIP_DELAY;
      text(ctx, canSkip ? "A / B SKIP" : "STAGE DISTANCE CLOSING...", W / 2, y + 102, {
        color: canSkip ? "#ffe27a" : "#9fb8d0",
        size: 6,
        align: "center",
      });
    }
  };

  const drawCompleteBeat = (ctx) => {
    if (phase !== "complete" || !completeInfo) return;
    const info = completeInfo;
    const pal = palette();
    const pulse = 0.5 + 0.5 * Math.sin(phaseAge * 3.2);
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(5,8,22,0.74)");
    // Aurora rings behind the completion card.
    const glowR = 74 + Math.floor(pulse * 22);
    ringCircle(ctx, 160, 122, glowR, "rgba(159,255,230,0.12)", 5);
    ringCircle(ctx, 160, 122, glowR - 16, "rgba(255,226,122,0.12)", 3);
    for (let i = 0; i < 18; i++) {
      const t = (phaseAge * (0.28 + (i % 4) * 0.07) + i * 0.117) % 1;
      const ex = 24 + Math.floor((i * 53 + phaseAge * 7) % 272);
      const ey = 196 - Math.floor(t * 140);
      rect(ctx, ex, ey, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? "#ffe27a" : "#9fffe6");
    }
    const x = 20;
    const y = 32;
    const w = 280;
    const h = 178;
    rect(ctx, x, y, w, h, "rgba(10,16,32,0.95)");
    rect(ctx, x, y, w, 2, "#ffe27a");
    rect(ctx, x, y + h - 2, w, 2, pal.accent);
    const heading = info.maxCycle
      ? `CYCLE ${info.cycle} MASTERED`
      : info.cycle > 1
        ? `CYCLE ${info.cycle} CLEAR`
        : "CAMPAIGN COMPLETE";
    text(ctx, heading, W / 2, y + 8, {
      color: "#ffe27a",
      size: heading.length > 17 ? 13 : 15,
      align: "center",
    });
    text(
      ctx,
      info.maxCycle ? "AURORA REACH RESTORED - CYCLE 99 MASTERED" : "WORLD 2 CLEAR - AURORA REACH RESTORED",
      W / 2,
      y + 26,
      { color: "#9fffe6", size: 7, align: "center" }
    );
    const cycleLine = info.maxCycle
      ? "DRIFT ISLES ETERNAL - THE SKY HOLDS"
      : `CYCLE ${info.cycle} CLEAR - NEXT: CYCLE ${info.nextCycle}`;
    text(ctx, cycleLine, W / 2, y + 37, { color: "#b8e6ff", size: 8, align: "center" });
    rect(ctx, W / 2 - 100, y + 49, 200, 1, "#2c4a7a");
    const epi = info.maxCycle
      ? [
          "The Northlight Colossus breaks apart. The aurora core",
          "restores every isle; Wren's shield holds the Reach forever.",
        ]
      : [
          "The Northlight Colossus breaks apart. The aurora core",
          "restores every isle; Wren's shield holds the Reach.",
        ];
    text(ctx, epi[0], W / 2, y + 55, { color: "#e8f4ff", size: 7, align: "center" });
    text(ctx, epi[1], W / 2, y + 66, { color: "#e8f4ff", size: 7, align: "center" });
    rect(ctx, W / 2 - 100, y + 78, 200, 1, "#2c4a7a");
    text(ctx, `CAMPAIGN ${TOTAL_LEVELS}/${TOTAL_LEVELS} STAGES  |  SCORE ${info.score}`, W / 2, y + 83, {
      color: "#bff6ff",
      size: 7,
      align: "center",
    });
    text(
      ctx,
      `INTERCEPTIONS ${info.interceptions}  TIME ${Math.floor(info.elapsed)}s  ISLES ${info.islands}/${info.islands}`,
      W / 2,
      y + 94,
      { color: "#bff6ff", size: 7, align: "center" }
    );
    text(ctx, `AURORA CORE +${info.bonus} BONUS - ALL ISLES RESTORED`, W / 2, y + 106, {
      color: "#ffe27a",
      size: 7,
      align: "center",
    });
    const nextT = cycleTuning(info.nextCycle);
    const tuneLine = info.maxCycle
      ? "MAX CYCLE REACHED - THE DRIFT ISLES STAND ETERNAL"
      : `NEXT CYCLE ${info.nextCycle}: HP x${fmtMul(nextT.enemyHpMul)}  PRESSURE x${fmtMul(nextT.pressureMul)}  SCORE x${fmtMul(nextT.scoreMul)}`;
    text(ctx, tuneLine, W / 2, y + 119, { color: "#ffd8a8", size: 6, align: "center" });
    const prog = clamp(phaseTimer / COMPLETE_BEAT_TIME, 0, 1);
    rect(ctx, W / 2 - 100, y + 133, 200, 5, "#12233c");
    rect(ctx, W / 2 - 100, y + 133, Math.round(200 * prog), 5, "#ffe27a");
    const canSkip = phaseAge >= COMPLETE_SKIP_DELAY;
    text(ctx, canSkip ? "A / B SKIP" : "AURORA LIGHT RISING...", W / 2, y + 145, {
      color: canSkip ? "#ffe27a" : "#9fb8d0",
      size: 7,
      align: "center",
    });
  };

  const drawLossBeat = (ctx) => {
    if (phase !== "loss" || !lossInfo) return;
    const pal = palette();
    const t = clamp(phaseAge / LOSS_BEAT_TIME, 0, 1);
    const flash = Math.max(0, 1 - phaseAge / 0.35);
    rect(ctx, 0, HUD_H, W, H - HUD_H, `rgba(255,120,70,${(0.16 * (1 - t) + flash * 0.22).toFixed(2)})`);
    // Deterministic debris thrown from the lost island.
    const srcX = Math.round(lossInfo.x);
    const srcY = Math.round(lossInfo.y);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + 0.3;
      const sp = 24 + (i % 4) * 16;
      const dx = Math.round(srcX + Math.cos(ang) * sp * phaseAge);
      const dy = Math.round(srcY + Math.sin(ang) * sp * phaseAge + 26 * phaseAge * phaseAge);
      rect(ctx, dx, dy, i % 3 === 0 ? 4 : 2, i % 3 === 0 ? 3 : 2, i % 2 === 0 ? "#ff9b6a" : pal.islandPalette.rockLight);
    }
    const x = 42;
    const y = 84;
    const w = 236;
    const h = 80;
    rect(ctx, x, y, w, h, "rgba(8,12,24,0.92)");
    rect(ctx, x, y, w, 2, "#ff8a7a");
    rect(ctx, x, y + h - 2, w, 2, "#ff8a7a");
    text(ctx, "ISLAND DOWN!", W / 2, y + 7, { color: "#ff9b8a", size: 14, align: "center" });
    text(ctx, `CAUSE: ${lossInfo.cause}`, W / 2, y + 26, { color: "#ffd8c8", size: 8, align: "center" });
    text(
      ctx,
      `${lossInfo.remaining}/${lossInfo.total} ISLES STILL ALOFT - HOLD THE FIELD!`,
      W / 2,
      y + 39,
      { color: "#ffe27a", size: 8, align: "center" }
    );
    text(ctx, "SHIELD RE-ALIGNING...", W / 2, y + 53, { color: "#9fb8d0", size: 6, align: "center" });
    const prog = clamp(phaseTimer / LOSS_BEAT_TIME, 0, 1);
    rect(ctx, x + 34, y + 64, w - 68, 5, "#2a1a22");
    rect(ctx, x + 34, y + 64, Math.round((w - 68) * prog), 5, "#ff8a7a");
  };

  const drawDefeatBeat = (ctx) => {
    if (phase !== "defeat" || !defeatInfo) return;
    const pal = palette();
    const t = clamp(phaseAge / DEFEAT_BEAT_TIME, 0, 1);
    const flash = Math.max(0, 1 - phaseAge / 0.35);
    rect(ctx, 0, HUD_H, W, H - HUD_H, `rgba(120,20,24,${(0.20 + 0.14 * (1 - t) + flash * 0.20).toFixed(2)})`);
    const blink = Math.floor(phaseAge * 10) % 2 === 0;
    rect(ctx, 0, HUD_H, W, 2, blink ? "#ff6a5a" : "#7a2a2a");
    rect(ctx, 0, H - 2, W, 2, blink ? "#ff6a5a" : "#7a2a2a");
    for (let i = 0; i < 18; i++) {
      const sx = (i * 47 + 13) % W;
      const sy = HUD_H + 4 + ((i * 31 + Math.floor(phaseAge * 90)) % 190);
      rect(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#ffcf6a" : "#ff8a6a");
    }
    const x = 30;
    const y = 60;
    const w = 260;
    const h = 116;
    rect(ctx, x, y, w, h, "rgba(10,8,18,0.94)");
    rect(ctx, x, y, w, 2, "#ff6a5a");
    rect(ctx, x, y + h - 2, w, 2, "#ff6a5a");
    text(ctx, "ALL ISLES LOST", W / 2, y + 8, { color: "#ff9b8a", size: 16, align: "center" });
    text(ctx, `STAGE ${defeatInfo.world}-${defeatInfo.stage} ${defeatInfo.name}`, W / 2, y + 28, {
      color: "#f4edcf",
      size: 8,
      align: "center",
    });
    rect(ctx, W / 2 - 90, y + 40, 180, 1, "#5a2a32");
    text(ctx, `CAUSE: ${defeatInfo.cause}`, W / 2, y + 46, { color: "#ffd8c8", size: 8, align: "center" });
    text(ctx, `${defeatInfo.islands}/${defeatInfo.islands} ISLES FELL - THE SKY GOES DARK`, W / 2, y + 59, {
      color: "#ffcf6a",
      size: 7,
      align: "center",
    });
    text(ctx, "DRIFTWATCH SIGNAL LOST... REFIT AND RETRY", W / 2, y + 72, {
      color: pal.accent,
      size: 7,
      align: "center",
    });
    const prog = clamp(phaseTimer / DEFEAT_BEAT_TIME, 0, 1);
    rect(ctx, x + 40, y + 88, w - 80, 5, "#2a1a22");
    rect(ctx, x + 40, y + 88, Math.round((w - 80) * prog), 5, "#ff6a5a");
    text(ctx, "SIGNAL FADING...", W / 2, y + 98, { color: "#c08699", size: 6, align: "center" });
  };

  const renderTitle = (ctx) => {
    // Night-to-dawn sky.
    clear(ctx, "#081020");
    rect(ctx, 0, 0, W, 60, "#0a1628");
    rect(ctx, 0, 60, W, 50, "#0d2038");
    rect(ctx, 0, 110, W, 50, "#12304a");
    rect(ctx, 0, 160, W, 45, "#1a4058");
    rect(ctx, 0, 205, W, 35, "#23566a");

    for (let i = 0; i < 46; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = 4 + ((i * 37 + 11) % 150);
      const tw = Math.sin(titleTime * 2.1 + i * 1.6);
      if (tw < -0.5) continue;
      rect(ctx, sx, sy, i % 8 === 0 ? 2 : 1, 1, i % 5 === 0 ? "#ffe7b0" : "#cfe6ff");
    }
    for (let i = 0; i < 5; i++) {
      const cx = ((i * 76 + titleTime * (5 + i * 2)) % (W + 80)) - 40;
      const cy = 70 + ((i * 43) % 120);
      rect(ctx, Math.round(cx), cy, 54, 6, "rgba(120,200,220,0.16)");
      rect(ctx, Math.round(cx) + 14, cy - 4, 26, 4, "rgba(170,230,240,0.12)");
      rect(ctx, Math.round(cx) + 22, cy + 6, 38, 4, "rgba(120,200,220,0.12)");
    }
    // Aurora ribbons hint at World 2.
    for (let i = 0; i < 3; i++) {
      const phase = titleTime * (0.45 + i * 0.12) + i * 1.9;
      const baseX = 34 + i * 96;
      const topY = 58 + Math.round(Math.sin(phase) * 7) + i * 7;
      for (let k = 0; k < 4; k++) {
        rect(ctx, Math.round(baseX + Math.sin(phase + k * 0.5) * 14), topY + k * 7, 46 - k * 6, 4, i % 2 === 0 ? "rgba(110,255,220,0.12)" : "rgba(170,150,255,0.12)");
      }
    }

    // Logo shield emblem, gently hovering.
    const emblemY = 11 + Math.round(Math.sin(titleTime * 1.8) * 2);
    glowCircle(ctx, 160, emblemY + 18, 26, "rgba(120,225,255,0.12)");
    drawPixelArt(ctx, SHIELD_LOGO, SHIELD_LOGO_PALETTE, 144, emblemY, 2);
    // Pulsing reticle ring around the emblem.
    const pulseR = 24 + ((titleTime * 8) % 8);
    ringCircle(ctx, 160, emblemY + 18, pulseR, "rgba(159,242,255,0.20)", 1);

    // Logo lettering with shadow and accent underline.
    text(ctx, "DRIFTWATCH ARCHIVE", W / 2, 3, {
      color: "#5d86b0",
      size: 7,
      align: "center",
    });
    text(ctx, "SKYSHIELD", W / 2 + 2, 52, { color: "#081426", size: 26, align: "center" });
    text(ctx, "SKYSHIELD", W / 2, 50, { color: "#eafcff", size: 26, align: "center" });
    rect(ctx, 84, 79, 152, 2, "#ffcf6a");
    rect(ctx, 108, 82, 104, 1, "#4fa6cc");
    text(ctx, "THE FLOATING ISLES' LAST SHIELD ENGINEER", W / 2, 88, {
      color: "#ffcf6a",
      size: 8,
      align: "center",
    });

    // Story beat.
    text(ctx, "The sky breaks over the Drift Isles, then the Aurora Reach.", W / 2, 101, {
      color: "#d8ecff",
      size: 7,
      align: "center",
    });
    text(ctx, "Wren mans the Aegis Reticle to keep every island aloft.", W / 2, 111, {
      color: "#d8ecff",
      size: 7,
      align: "center",
    });

    // Controls box.
    rect(ctx, 56, 121, 208, 37, "rgba(6,12,28,0.72)");
    rect(ctx, 56, 121, 208, 1, "#3c6a9a");
    rect(ctx, 56, 157, 208, 1, "#3c6a9a");
    text(ctx, "D-PAD AIM   A INTERCEPT   B SURGE (W2)", W / 2, 125, {
      color: "#9fe1ff",
      size: 7,
      align: "center",
    });
    text(ctx, "B: WIDE SURGE PULSE - OPTIONAL MASTERY VERB", W / 2, 136, {
      color: "#ffe27a",
      size: 6,
      align: "center",
    });
    text(ctx, "6 STAGES · 2 WORLDS · 1 CAMPAIGN · CYCLES", W / 2, 147, {
      color: "#7fa8cc",
      size: 6,
      align: "center",
    });

    const tc = titleCycleNow();
    const tt = cycleTuning(tc);
    if (tc > 1) {
      text(
        ctx,
        `CYCLE ${tc}: HP x${fmtMul(tt.enemyHpMul)} PRESSURE x${fmtMul(tt.pressureMul)} SCORE x${fmtMul(tt.scoreMul)}`,
        W / 2,
        163,
        { color: "#ffe27a", size: 6, align: "center" }
      );
    } else {
      text(ctx, "WORLD 1 DRIFT ISLES  >  WORLD 2 AURORA REACH", W / 2, 163, {
        color: "#7fa8cc",
        size: 6,
        align: "center",
      });
    }

    // Prompt or Continue/New Run menu.
    const blink = Math.floor(titleTime * 2.2) % 2 === 0;
    if (titleCheckpoint) {
      const cpCfg = LEVELS[titleCheckpoint.level - 1];
      const cpCycle = normalizeCycle(titleCheckpoint.cycle, 1);
      const contSel = titleChoice === "continue";
      rect(ctx, 18, 176, 138, 16, contSel ? "#33280f" : "#101a28");
      rect(ctx, 18, 176, 138, 1, contSel ? "#ffe27a" : "#3c6a9a");
      rect(ctx, 164, 176, 138, 16, !contSel ? "#33280f" : "#101a28");
      rect(ctx, 164, 176, 138, 1, !contSel ? "#ffe27a" : "#3c6a9a");
      const contLabel =
        cpCycle > 1
          ? `CONTINUE ${cpCfg.world}-${cpCfg.stage} C${cpCycle}`
          : `CONTINUE ${cpCfg.world}-${cpCfg.stage}`;
      text(ctx, contLabel, 87, 180, {
        color: contSel ? "#ffe27a" : "#7fa8cc",
        size: 7,
        align: "center",
      });
      text(ctx, "NEW RUN", 233, 180, {
        color: !contSel ? "#ffe27a" : "#7fa8cc",
        size: 7,
        align: "center",
      });
      text(ctx, "A / START CONFIRM  |  D-PAD TOGGLE", W / 2, 197, {
        color: blink ? "#fff4c8" : "#ffcf6a",
        size: 7,
        align: "center",
      });
    } else {
      text(ctx, "PRESS A / START", W / 2, 178, {
        color: blink ? "#fff4c8" : "#ffcf6a",
        size: 12,
        align: "center",
      });
    }

    // Decorative skyline of the Drift Isles along the bottom.
    const sky = [
      { x: 34, y: 218, s: 1 },
      { x: 120, y: 225, s: 1 },
      { x: 196, y: 214, s: 1 },
      { x: 280, y: 222, s: 1 },
    ];
    for (let i = 0; i < sky.length; i++) {
      const isl = sky[i];
      const bob = Math.round(Math.sin(titleTime * 2 + i * 1.4) * 2);
      const x = isl.x;
      const y = isl.y + bob;
      rect(ctx, x - 20, y + 2, 40, 6, "#2b3550");
      rect(ctx, x - 15, y + 8, 30, 4, "#202a42");
      rect(ctx, x - 8, y + 12, 16, 3, "#182136");
      rect(ctx, x - 22, y - 6, 44, 8, "#2f6a64");
      rect(ctx, x - 20, y - 7, 40, 3, "#67b598");
      rect(ctx, x - 2, y - 14, 4, 8, "#7fd4ff");
      rect(ctx, x - 1, y - 16, 2, 4, "#d4f6ff");
      rect(ctx, x - 13, y + 13, 3, 4, "#7fe3ff");
      rect(ctx, x + 10, y + 13, 3, 4, "#7fe3ff");
    }
  };

  const renderEnding = (ctx) => {
    clear(ctx, "#12304a");
    rect(ctx, 0, 0, W, 80, "#153654");
    rect(ctx, 0, 80, W, 70, "#1f4a66");
    rect(ctx, 0, 150, W, 50, "#356f7a");
    rect(ctx, 0, 200, W, 40, "#5a9a8a");
    // Dawn sun.
    glowCircle(ctx, 258, 64, 36, "rgba(255,220,140,0.20)");
    glowCircle(ctx, 258, 64, 22, "rgba(255,235,170,0.35)");
    ctx.save();
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath();
    ctx.arc(258, 64, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    for (let i = 0; i < 26; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = 4 + ((i * 37 + 11) % 110);
      const tw = Math.sin(titleTime * 2 + i);
      if (tw < -0.3) continue;
      rect(ctx, sx, sy, 1, 1, i % 4 === 0 ? "#ffe7b0" : "#d8f0ff");
    }
    // Intact isles drifting in light.
    const pts = [
      { x: 44, y: 192 },
      { x: 112, y: 200 },
      { x: 178, y: 188 },
      { x: 240, y: 198 },
      { x: 286, y: 182 },
    ];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const bob = Math.round(Math.sin(elapsed * 2 + i * 1.2) * 2);
      const x = p.x;
      const y = p.y + bob;
      rect(ctx, x - 20, y + 2, 40, 6, "#3b4f58");
      rect(ctx, x - 14, y + 8, 28, 4, "#2c3e48");
      rect(ctx, x - 22, y - 6, 44, 8, "#3f8a70");
      rect(ctx, x - 20, y - 7, 40, 3, "#8ee6b4");
      rect(ctx, x - 2, y - 15, 4, 8, "#7fd4ff");
      rect(ctx, x - 1, y - 17, 2, 4, "#e8ffff");
      rect(ctx, x - 13, y + 13, 3, 4, "#7fe3ff");
      rect(ctx, x + 10, y + 13, 3, 4, "#7fe3ff");
    }
    rect(ctx, 0, 0, W, H, "rgba(6,14,28,0.32)");
    const heading = cycle > 1 ? `CYCLE ${cycle} CLEARED` : "SKY SECURED";
    text(ctx, heading, W / 2, 34, { color: "#fff4c8", size: cycle > 1 ? 18 : 22, align: "center" });
    rect(ctx, 92, 62, 136, 2, "#ffcf6a");
    text(ctx, "The Aurora Reach glows; the Drift Isles drift on.", W / 2, 76, {
      color: "#e8f6ff",
      size: 8,
      align: "center",
    });
    text(ctx, "Wren's shield holds over every isle.", W / 2, 91, {
      color: "#c8e6f4",
      size: 8,
      align: "center",
    });
    text(ctx, "FINAL SCORE", W / 2, 118, { color: "#ffe27a", size: 8, align: "center" });
    text(ctx, String(score), W / 2, 129, { color: "#ffffff", size: 20, align: "center" });
    text(ctx, `INTERCEPTIONS ${interceptions}`, W / 2, 156, {
      color: "#bff6ff",
      size: 8,
      align: "center",
    });
    const nextC = nextCycle(cycle);
    text(
      ctx,
      cycle > 1 ? `CYCLE ${cycle} COMPLETE - NEXT: CYCLE ${nextC}` : `6 STAGES CLEARED - NEXT: CYCLE ${nextC}`,
      W / 2,
      172,
      { color: "#ffe27a", size: 7, align: "center" }
    );
  };

  const renderField = (ctx) => {
    const pal = palette();
    ctx.save();
    if (shake > 0) {
      const sx = Math.round((Math.sin(elapsed * 90) * 0.5) * Math.min(4, shake * 12));
      const sy = Math.round((Math.cos(elapsed * 77) * 0.5) * Math.min(3, shake * 9));
      ctx.translate(sx, sy);
    }

    drawBackground(ctx, pal, elapsed);

    for (const isl of islands) drawIsland(ctx, isl, pal);
    for (const t of tokens) if (!t.dead) drawToken(ctx, t);
    for (const b of bombers) drawBomber(ctx, b);
    drawBoss(ctx);
    for (const p of projectiles) if (!p.dead) drawProjectile(ctx, p);
    drawBlasts(ctx);

    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }

    if (state === "playing" && phase !== "clear" && phase !== "complete") drawReticle(ctx);

    for (const f of floaters) {
      text(ctx, f.label, Math.round(f.x), Math.round(f.y), {
        color: f.color,
        size: 8,
        align: "center",
      });
    }

    ctx.restore();

    drawHud(ctx, pal);
    if (state === "playing") {
      drawBanner(ctx, pal);
      if (phase === "complete") drawCompleteBeat(ctx);
      if (phase === "loss") drawLossBeat(ctx);
      if (phase === "defeat") drawDefeatBeat(ctx);
    }

    if (aliveIslands <= 1 && state === "playing" && Math.floor(elapsed * 4) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 1, "#c95745");
      rect(ctx, 0, H - 1, W, 1, "#c95745");
    }
  };

  const render = (ctx) => {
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
  };

  const getState = () => {
    let displayLevel = level;
    if (state === "title") {
      displayLevel =
        titleCheckpoint && titleChoice === "continue" ? titleCheckpoint.level - 1 : 0;
    }
    const safeLevel = Math.max(0, Math.min(TOTAL_LEVELS - 1, displayLevel));
    const cfg = LEVELS[safeLevel];
    const displayCycle = state === "title" ? titleCycleNow() : cycle;
    const displayScore =
      state === "title"
        ? titleCheckpoint && titleChoice === "continue"
          ? titleCheckpoint.score
          : 0
        : score;
    let label = "";
    if (state === "title") {
      label =
        titleCheckpoint && titleChoice === "continue"
          ? `CONTINUE ${cfg.world}-${cfg.stage}${displayCycle > 1 ? ` C${displayCycle}` : ""}`
          : `STAGE 1-1/${TOTAL_LEVELS}`;
    } else if (state === "won") {
      label = displayCycle > 1 ? `CYCLE ${displayCycle} CLEAR` : "SKY SECURED";
    } else if (state === "over") {
      label = "ISLES LOST";
    } else {
      label = `W${cfg.world}-${cfg.stage} ISLES ${aliveIslands}/${islands.length || 0}`;
      if (displayCycle > 1) label += ` CYCLE ${displayCycle}`;
      if (phase === "loss") label = `ISLAND DOWN ${aliveIslands}/${islands.length || 0}`;
      if (phase === "defeat") label = "SIGNAL LOST";
      if (phase === "clear") label = clearKind === "world" ? "WORLD 1 CLEAR" : "STAGE CLEAR";
      if (phase === "complete") label = "CAMPAIGN COMPLETE";
    }
    return {
      state,
      score: displayScore,
      level: safeLevel + 1,
      levels: TOTAL_LEVELS,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.stageName || cfg.name,
      cycle: displayCycle,
      lives: state === "title" ? 3 : aliveIslands,
      time: Math.round(state === "title" ? 0 : elapsed),
      label,
      message: message || "",
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won") {
      return {
        v: CHECKPOINT_VERSION,
        seed: currentSeed,
        level: 1,
        world: LEVELS[0].world,
        stage: LEVELS[0].stage,
        cycle: nextCycle(cycle),
        score: 0,
        elapsed: 0,
      };
    }
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  };

  reset(seed, { checkpoint });

  return { reset, startRun, update, render, getState, getCheckpoint };
}
