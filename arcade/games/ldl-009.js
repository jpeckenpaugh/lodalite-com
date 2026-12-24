// LDL-009 Star Swarm — Stingwing Squadron vs the Hive
// Three sectors: Outer Drift (classic swarm), Hive Belt (shielded bugs,
// shooters, curved dive-bombers), and Queen's Nest (multi-stage Queen Hive).
// Controls: D-pad move, A fire. START/Home are handled by the shell.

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
const TAU = Math.PI * 2;

const PLAYER_MIN_X = 14;
const PLAYER_MAX_X = W - 14;
const PLAYER_MIN_Y = 172;
const PLAYER_MAX_Y = 226;
const PLAYER_SPEED_X = 126;
const PLAYER_SPEED_Y = 86;
const FIRE_COOLDOWN = 0.15;
const RAPID_COOLDOWN = 0.065;
const BULLET_SPEED = 270;
const START_LIVES = 3;
const INVULN_TIME = 1.6;
const COL_SPACING = 26;
const ROW_SPACING = 22;
const COLS = 8;
const FORMATION_BASE_Y = 34;
const LINE_LIMIT_Y = 162;
const NUM_LEVELS = 3;
const BOSS_HIT_X = 30;
const BOSS_HIT_Y = 22;
const BOSS_HP = 120;

const ENDING_TEXT =
  "The Queen's Nest falls silent. The Hive scatters into starlight, " +
  "the Outer Drift breathes free, and Stingwing Squadron turns for home.";

const ENEMY_DEFS = {
  hornet: {
    hp: 1, score: 120, hitX: 9, hitY: 8, diveDurMul: 0.96,
    body: "#b47cff", dark: "#5a2f99", light: "#ecd8ff",
  },
  beetle: {
    hp: 1, score: 90, hitX: 10, hitY: 8, diveDurMul: 1.04,
    body: "#ffab4d", dark: "#8a4518", light: "#ffe3b3",
  },
  moth: {
    hp: 1, score: 70, hitX: 10, hitY: 8, diveDurMul: 1.0,
    body: "#5fe0b5", dark: "#1a7360", light: "#d4fff1",
  },
  shield: {
    hp: 2, score: 170, hitX: 10, hitY: 8, diveDurMul: 1.12, shielded: true,
    body: "#7fd0ff", dark: "#245a9a", light: "#e6f7ff",
  },
  scout: {
    hp: 1, score: 80, hitX: 7, hitY: 7,
    body: "#67f0d0", dark: "#0f625c", light: "#dcfff8",
  },
  darter: {
    hp: 1, score: 150, hitX: 9, hitY: 8,
    body: "#ff6f7d", dark: "#7a1f3a", light: "#ffe0e4",
  },
  shooter: {
    hp: 2, score: 220, hitX: 11, hitY: 8,
    body: "#f6d65a", dark: "#7c5a12", light: "#fff6c9",
  },
  escort: {
    hp: 1, score: 140, hitX: 8, hitY: 7,
    body: "#ff8fe0", dark: "#6e1d64", light: "#ffe2f8",
  },
};

const POWERUPS = {
  twin: { label: "T", name: "TWIN FIRE", color: "#7fe8ff", dark: "#1a5c7a", glow: "#3fa8d8", duration: 12 },
  rapid: { label: "R", name: "RAPID FIRE", color: "#ffcf5c", dark: "#7a4a12", glow: "#d8902a", duration: 10 },
  wingman: { label: "W", name: "WINGMAN", color: "#9dff8a", dark: "#226030", glow: "#4eb85a", duration: 15 },
  shield: { label: "S", name: "SHIELD", color: "#8fc0ff", dark: "#24447e", glow: "#4f80d8", duration: 10 },
  double: { label: "x2", name: "SCORE x2", color: "#ffe27a", dark: "#7a6018", glow: "#d8b03a", duration: 10 },
  slow: { label: "SL", name: "SLOW FIELD", color: "#d39bff", dark: "#542878", glow: "#9a5ad8", duration: 5 },
};

const POWER_POOLS = [
  ["twin", "shield", "double", "rapid"],
  ["twin", "rapid", "wingman", "shield", "double", "slow"],
  ["wingman", "twin", "rapid", "shield", "double", "slow"],
];

const LEVEL_DEFS = [
  {
    id: "outer-drift",
    name: "OUTER DRIFT",
    tagline: "Scout the rim. Break the first swarm.",
    introLine: "The Hive's scout brood sweeps the Outer Drift.",
    clearLine: "Outer Drift secured. The Hive Beacon points inward.",
    theme: {
      bg: "#050812",
      bands: [[52, 26, "#0a0f24"], [128, 20, "#0a1228"], [190, 50, "#080d1c"]],
      starColors: ["#8fd8ff", "#ffe7b0", "#c9d4ee"],
      starCount: 56, starSpeed: 1,
      accent: "#9fe1ff", gold: "#ffe27a",
      hud: "#080e1e", hudLine: "#2a4370",
      planet: "#0d1936", planetInner: "#172a55", planetEdge: "#294477",
      guide: "#12203a", guideDash: "#1b3154",
      panel: "rgba(6,10,24,0.84)",
    },
    waves: [
      {
        formation: { rows: 2, partialTop: false, kinds: ["hornet", "beetle"], baseY: 34 },
        speed: 0.82, amp: 32, descentRate: 1.15,
        maxDivers: 1, diveMin: 1.95, diveMax: 0.45, diveDur: 2.15,
        free: [], dropChance: 0.14,
      },
      {
        formation: { rows: 3, partialTop: true, kinds: ["hornet", "beetle", "moth"], baseY: 36 },
        speed: 0.92, amp: 34, descentRate: 1.35,
        maxDivers: 2, diveMin: 1.55, diveMax: 0.45, diveDur: 2.05,
        free: [{ kind: "scout", count: 1, delay: 2.8, gap: 0.9 }], dropChance: 0.17,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["hornet", "beetle", "moth"], baseY: 38 },
        speed: 1.02, amp: 36, descentRate: 1.55,
        maxDivers: 2, diveMin: 1.25, diveMax: 0.4, diveDur: 1.95,
        free: [{ kind: "scout", count: 2, delay: 2.0, gap: 0.9 }], dropChance: 0.2,
      },
    ],
  },
  {
    id: "hive-belt",
    name: "HIVE BELT",
    tagline: "Shields up. Cut through the amber swarm.",
    introLine: "Shielded broods, hover-wasps and dive-bombers guard the Belt.",
    clearLine: "Hive Belt broken. The Queen's Nest lies ahead.",
    theme: {
      bg: "#100812",
      bands: [[28, 24, "#21101a"], [96, 26, "#1d1220"], [158, 34, "#160e18"], [204, 36, "#1d1012"]],
      starColors: ["#ffd08a", "#ff9e7a", "#ffe9c9", "#c78bff"],
      starCount: 52, starSpeed: 1.35,
      accent: "#ffb86b", gold: "#ffe27a",
      hud: "#180b12", hudLine: "#6b3241",
      planet: "#5a2318", planetInner: "#8f3a1e", planetEdge: "#ff9c5a",
      guide: "#2a1520", guideDash: "#4a2634",
      panel: "rgba(24,10,16,0.86)",
    },
    waves: [
      {
        formation: { rows: 2, partialTop: true, kinds: ["shield", "beetle"], baseY: 32 },
        speed: 1.0, amp: 38, descentRate: 1.5,
        maxDivers: 2, diveMin: 1.35, diveMax: 0.45, diveDur: 1.85,
        free: [
          { kind: "shooter", count: 1, delay: 2.2, gap: 1.5 },
          { kind: "darter", count: 2, delay: 1.2, gap: 1.3 },
        ],
        dropChance: 0.24,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["shield", "hornet", "moth"], baseY: 34 },
        speed: 1.12, amp: 40, descentRate: 1.7,
        maxDivers: 3, diveMin: 1.1, diveMax: 0.4, diveDur: 1.7,
        free: [
          { kind: "shooter", count: 1, delay: 1.9, gap: 1.4 },
          { kind: "darter", count: 2, delay: 1.3, gap: 1.15 },
          { kind: "scout", count: 2, delay: 2.6, gap: 0.55 },
        ],
        dropChance: 0.28,
      },
      {
        formation: { rows: 3, partialTop: true, kinds: ["shield", "hornet", "beetle"], baseY: 36 },
        speed: 1.25, amp: 42, descentRate: 1.9,
        maxDivers: 3, diveMin: 0.95, diveMax: 0.35, diveDur: 1.55,
        free: [
          { kind: "shooter", count: 2, delay: 1.5, gap: 2.0 },
          { kind: "darter", count: 3, delay: 0.9, gap: 0.95 },
          { kind: "scout", count: 2, delay: 2.3, gap: 0.5 },
        ],
        dropChance: 0.32,
      },
    ],
  },
  {
    id: "queens-nest",
    name: "QUEEN'S NEST",
    tagline: "Silence the Hive Mother and her brood.",
    introLine: "The Queen wakes inside her glowing brood sacs.",
    clearLine: "The Queen falls. The swarm scatters into starlight.",
    theme: {
      bg: "#080616",
      bands: [[24, 26, "#160a2a"], [88, 28, "#12102e"], [150, 36, "#101828"], [210, 30, "#0c141c"]],
      starColors: ["#b9ff9e", "#d9a0ff", "#7fe8c8", "#ffe6a8"],
      starCount: 64, starSpeed: 0.75,
      accent: "#b6ff8f", gold: "#ffe27a",
      hud: "#0d0a1c", hudLine: "#3d5a35",
      planet: "#123022", planetInner: "#2f6a43", planetEdge: "#84e07a",
      guide: "#1d2a22", guideDash: "#2f4634",
      panel: "rgba(8,10,22,0.88)",
    },
    waves: [
      { boss: true, dropChance: 0.22 },
    ],
  },
];

const LOGO_GLYPHS = {
  S: ["11111", "10000", "11111", "00001", "11111"],
  T: ["11111", "00100", "00100", "00100", "00100"],
  A: ["01110", "10001", "11111", "10001", "10001"],
  R: ["11110", "10001", "11110", "10010", "10001"],
  W: ["10001", "10001", "10101", "10101", "01010"],
  M: ["10001", "11011", "10101", "10001", "10001"],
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
const dist2 = (x1, y1, x2, y2) => {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
};

export function createGame({ seed = 1 } = {}) {
  let rng;
  let currentSeed = seed;
  let state = "title";
  let stagePhase = "intro";
  let score = 0;
  let lives = START_LIVES;
  let elapsed = 0;
  let totalTime = 0;
  let titleTime = 0;
  let levelIndex = 0;
  let levelDef = LEVEL_DEFS[0];
  let waveIndex = 0;
  let waveCfg = null;
  let message = "";
  let player = { x: W / 2, y: 208, tilt: 0, thrust: 0 };
  let invuln = 0;
  let fireCd = 0;
  let enemies = [];
  let pBullets = [];
  let eBullets = [];
  let pickups = [];
  let particles = [];
  let floaters = [];
  let pendingSpawns = [];
  let background = { stars: [], asteroids: [], cells: [] };
  let boss = null;
  let bossStage = 1;
  let formTime = 0;
  let descent = 0;
  let formX = W / 2;
  let formY = FORMATION_BASE_Y;
  let diveTimer = 1.2;
  let introTimer = 0;
  let waveClearTimer = 0;
  let levelClearTimer = 0;
  let levelClearBonus = 0;
  let levelClearFinal = false;
  let pendingWaveIndex = 0;
  let pendingNextLevel = 1;
  let bannerTimer = 0;
  let bossBannerTimer = 0;
  let twinTimer = 0;
  let rapidTimer = 0;
  let wingmanTimer = 0;
  let shieldTimer = 0;
  let doubleTimer = 0;
  let slowTimer = 0;
  let killCounter = 0;

  const makeBackground = (idx) => {
    const def = LEVEL_DEFS[idx] || LEVEL_DEFS[0];
    const th = def.theme;
    const starList = [];
    for (let i = 0; i < th.starCount; i++) {
      starList.push({
        x: Math.floor(rng.next() * W),
        y: Math.floor(rng.next() * H),
        speed: (4 + rng.next() * 12) * th.starSpeed,
        phase: rng.next() * TAU,
        size: rng.next() < 0.25 ? 2 : 1,
        color: th.starColors[rng.int(0, th.starColors.length - 1)],
      });
    }
    const asteroids = [];
    if (idx === 1) {
      const rockColors = [
        ["#4a2220", "#6b3426"],
        ["#5a2a1e", "#8a4a2a"],
        ["#3a1a1c", "#5a3028"],
      ];
      for (let i = 0; i < 12; i++) {
        const col = rockColors[rng.int(0, rockColors.length - 1)];
        asteroids.push({
          x: Math.floor(rng.next() * W),
          y: Math.floor(rng.next() * H),
          w: 4 + rng.int(0, 6),
          h: 4 + rng.int(0, 4),
          speed: 5 + rng.next() * 12,
          phase: rng.next() * TAU,
          color: col[0],
          light: col[1],
        });
      }
    }
    const cells = [];
    if (idx === 2) {
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 9; c++) {
          if (rng.chance(0.45)) continue;
          cells.push({
            x: c * 36 + (r % 2) * 18 + rng.int(-4, 4),
            y: 28 + r * 34 + rng.int(-4, 4),
            phase: rng.next() * TAU,
          });
        }
      }
    }
    background = { stars: starList, asteroids, cells };
    return background;
  };

  const driftBackground = (dt) => {
    for (const s of background.stars) {
      s.y += s.speed * dt;
      if (s.y >= H) {
        s.y -= H;
        s.x = Math.floor(rng.next() * W);
      }
    }
    for (const a of background.asteroids) {
      a.y += a.speed * dt;
      if (a.y >= H + 12) {
        a.y = -12;
      }
    }
  };

  const spawnExplosion = (x, y, color, count = 9, force = 70) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * TAU;
      const sp = 18 + rng.next() * force;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        life: 0.28 + rng.next() * 0.32,
        maxLife: 0.6,
        color: i % 3 === 0 ? "#fff4cc" : color,
        size: i % 2 === 0 ? 2 : 1,
      });
    }
  };

  const spawnRing = (x, y, color, count = 10, speed = 55) => {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * TAU;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        life: 0.34,
        maxLife: 0.34,
        color,
        size: 2,
      });
    }
  };

  const addFloater = (x, y, label, color) => {
    floaters.push({ x, y, label, color, life: 0.85 });
  };

  const applyPickup = (type) => {
    const pu = POWERUPS[type];
    if (!pu) return;
    if (type === "twin") twinTimer = Math.max(twinTimer, pu.duration);
    else if (type === "rapid") rapidTimer = Math.max(rapidTimer, pu.duration);
    else if (type === "wingman") wingmanTimer = Math.max(wingmanTimer, pu.duration);
    else if (type === "shield") shieldTimer = Math.max(shieldTimer, pu.duration);
    else if (type === "double") doubleTimer = Math.max(doubleTimer, pu.duration);
    else if (type === "slow") slowTimer = Math.max(slowTimer, pu.duration);
    const mult = doubleTimer > 0 ? 2 : 1;
    const pts = 50 * mult;
    score += pts;
    addFloater(player.x, player.y - 26, `${pu.name}! +${pts}`, pu.color);
    spawnRing(player.x, player.y - 2, pu.color, 12, 70);
  };

  const spawnPickup = (x, y, forcedType) => {
    if (pickups.length >= 4) return;
    const pool = POWER_POOLS[Math.min(levelIndex, POWER_POOLS.length - 1)];
    const type = forcedType || pool[rng.int(0, pool.length - 1)];
    const bx = clamp(x, 14, W - 14);
    pickups.push({
      type,
      x: bx,
      baseX: bx,
      y: clamp(y, 24, H - 20),
      age: 0,
      phase: rng.next() * TAU,
      vy: 28,
      life: 9.5,
    });
  };

  const maybeDrop = (x, y) => {
    killCounter += 1;
    if (pickups.length >= 4) return;
    const chance = (waveCfg && waveCfg.dropChance) || (0.14 + levelIndex * 0.04);
    const guaranteed = killCounter % 6 === 0;
    if (guaranteed || rng.chance(chance)) {
      spawnPickup(x, y);
    }
  };

  const hurtPlayer = () => {
    if (state !== "playing" || invuln > 0) return false;
    if (shieldTimer > 0) {
      shieldTimer = 0;
      invuln = Math.max(invuln, 0.8);
      spawnRing(player.x, player.y - 2, "#8fc0ff", 14, 80);
      addFloater(player.x, player.y - 24, "SHIELD BROKE", "#bfe0ff");
      return true;
    }
    lives -= 1;
    invuln = INVULN_TIME;
    spawnExplosion(player.x, player.y - 6, "#7fe3ff", 14, 90);
    addFloater(player.x, player.y - 24, lives > 0 ? "HIT!" : "DOWN", "#ff8a8a");
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = levelIndex === 2
        ? "The Queen's brood overwhelms Stingwing Squadron."
        : "Stingwing Squadron is lost — the Hive advances.";
    }
    return true;
  };

  const fireEnemyShot = (x, y, count, spread, speed, tone = "seed") => {
    const baseAng = Math.atan2(player.y - 2 - y, player.x - x);
    for (let i = 0; i < count; i++) {
      const a = baseAng + (i - (count - 1) / 2) * spread;
      eBullets.push({
        x, y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 4,
        tone,
      });
    }
  };

  const fireAimedFan = (from, count, spread, speed) => {
    fireEnemyShot(from.x, from.y + 10, count, spread, speed, "orb");
  };

  const fireRing = (from, count, speed, offset = 0) => {
    for (let i = 0; i < count; i++) {
      const a = offset + (i / count) * TAU;
      eBullets.push({
        x: from.x,
        y: from.y + 2,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 4,
        tone: "orb",
      });
    }
  };

  const updateFormationOrigin = () => {
    const speed = (waveCfg && waveCfg.speed) || 0.82;
    const amp = (waveCfg && waveCfg.amp) || 32;
    const baseY = (waveCfg && waveCfg.formation && waveCfg.formation.baseY) || FORMATION_BASE_Y;
    formX = W / 2 + Math.sin(formTime * speed) * amp;
    formY = baseY + descent;
  };

  const slotX = (gridCol) => formX + (gridCol - (COLS - 1) / 2) * COL_SPACING;
  const slotY = (gridRow) => formY + gridRow * ROW_SPACING;

  const buildSwoop = (e, dur) => {
    e.state = "swoop";
    e.swoopT = 0;
    e.swoopDur = dur;
    e.startX = e.x;
    e.startY = e.y;
    const side = e.x < player.x ? 1 : -1;
    e.ctrl1X = clamp(e.x + side * (40 + rng.next() * 30), 8, W - 8);
    e.ctrl1Y = e.y + 34 + rng.next() * 24;
    e.ctrl2X = clamp(player.x - side * (22 + rng.next() * 30), 8, W - 8);
    e.ctrl2Y = 120 + rng.next() * 36;
    e.endX = clamp(player.x + (rng.next() - 0.5) * 60, 12, W - 12);
    e.endY = H + 16;
  };

  const spawnEscort = (kind = "escort") => {
    if (!boss || !boss.alive) return;
    const def = ENEMY_DEFS[kind] || ENEMY_DEFS.escort;
    const e = {
      kind,
      def,
      hp: def.hp,
      maxHp: def.hp,
      alive: true,
      state: "orbit",
      bossEscort: true,
      phase: rng.next() * TAU,
      t: 0,
      hitFlash: 0,
      shieldFlash: 0,
      angle: rng.next() * TAU,
      orbitSpeed: (rng.chance(0.5) ? 1 : -1) * (0.9 + rng.next() * 0.7),
      orbitRx: 56 + rng.next() * 36,
      orbitRy: 16 + rng.next() * 14,
      fireTimer: 2.6 + rng.next() * 2.2,
      diveTimer: 4.0 + rng.next() * 3.0,
      x: boss.x,
      y: boss.y + 10,
    };
    enemies.push(e);
    spawnRing(e.x, e.y, def.body, 5, 35);
  };

  const spawnBoss = () => {
    boss = {
      x: W / 2,
      y: 92,
      baseY: 92,
      hp: BOSS_HP,
      maxHp: BOSS_HP,
      alive: true,
      t: 0,
      hitFlash: 0,
      attackTimer: 1.7,
      patternIdx: 0,
      ringOffset: 0,
      escortTimer: 0.8,
    };
    bossStage = 1;
    bossBannerTimer = 1.5;
    spawnEscort("escort");
    spawnEscort("escort");
    spawnEscort("escort");
  };

  const spawnFreeEnemy = (kind) => {
    const def = ENEMY_DEFS[kind] || ENEMY_DEFS.scout;
    const e = {
      kind,
      def,
      hp: def.hp,
      maxHp: def.hp,
      alive: true,
      state: "zigzag",
      phase: rng.next() * TAU,
      t: 0,
      hitFlash: 0,
      shieldFlash: 0,
      x: rng.int(28, W - 28),
      y: -12,
    };
    if (kind === "scout") {
      e.state = "zigzag";
      e.baseX = e.x;
      e.amp = 24 + rng.next() * 14;
      e.freq = 2.1 + rng.next() * 1.1;
      e.vy = 54 + levelIndex * 8 + rng.next() * 16;
    } else if (kind === "darter") {
      e.x = rng.int(24, W - 24);
      e.y = -12;
      buildSwoop(e, 2.0 - levelIndex * 0.05);
    } else if (kind === "shooter") {
      e.state = "hover";
      e.x = rng.int(34, W - 34);
      e.baseX = e.x;
      e.y = -12;
      e.targetY = 58 + rng.next() * 46;
      e.amp = 26 + rng.next() * 22;
      e.freq = 1.4 + rng.next() * 1.1;
      e.hoverT = 0;
      e.fireInterval = 1.55 - levelIndex * 0.12 + rng.next() * 0.5;
      e.fireTimer = 1.0 + rng.next() * 0.8;
      e.stayTime = 15 + rng.next() * 5;
    }
    enemies.push(e);
  };

  const spawnWave = (idx) => {
    waveIndex = idx;
    waveCfg = levelDef.waves[idx] || levelDef.waves[0];
    formTime = 0;
    descent = 0;
    formX = W / 2;
    formY = (waveCfg.formation && waveCfg.formation.baseY) || FORMATION_BASE_Y;
    pBullets = [];
    eBullets = [];
    pendingSpawns = [];
    enemies = [];
    updateFormationOrigin();
    if (waveCfg.boss) {
      spawnBoss();
      stagePhase = "combat";
      bannerTimer = 0;
      return;
    }
    const form = waveCfg.formation;
    if (form) {
      for (let r = 0; r < form.rows; r++) {
        const kind = form.kinds[r] || form.kinds[form.kinds.length - 1] || "hornet";
        const cols = form.partialTop && r === 0 ? [2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7];
        for (const c of cols) {
          const def = ENEMY_DEFS[kind] || ENEMY_DEFS.hornet;
          enemies.push({
            kind,
            def,
            hp: def.hp,
            maxHp: def.hp,
            alive: true,
            state: "formation",
            gridRow: r,
            gridCol: c,
            x: slotX(c),
            y: slotY(r),
            phase: rng.next() * TAU,
            hitFlash: 0,
            shieldFlash: 0,
            diveT: 0,
            diveDur: waveCfg.diveDur || 2.1,
            startX: 0,
            startY: 0,
            ctrl1X: 0,
            ctrl1Y: 0,
            ctrl2X: 0,
            ctrl2Y: 0,
            endX: 0,
            endY: 0,
            returnT: 0,
            returnDur: 0.75,
            returnStartX: 0,
            returnStartY: 0,
          });
        }
      }
    }
    if (waveCfg.free) {
      for (const group of waveCfg.free) {
        const baseDelay = group.delay ?? 0.8;
        const gap = group.gap ?? 0.75;
        for (let i = 0; i < group.count; i++) {
          pendingSpawns.push({ kind: group.kind, delay: baseDelay + i * gap });
        }
      }
    }
    diveTimer = Math.max(0.6, (waveCfg.diveMin || 1.8) * 0.55);
    bannerTimer = 0.9;
    stagePhase = "combat";
  };

  const beginLevel = (idx) => {
    levelIndex = idx;
    levelDef = LEVEL_DEFS[idx];
    waveIndex = 0;
    waveCfg = null;
    stagePhase = "intro";
    introTimer = 2.4;
    waveClearTimer = 0;
    levelClearTimer = 0;
    levelClearBonus = 0;
    levelClearFinal = false;
    enemies = [];
    pBullets = [];
    eBullets = [];
    pickups = [];
    particles = [];
    floaters = [];
    pendingSpawns = [];
    boss = null;
    bossStage = 1;
    bossBannerTimer = 0;
    bannerTimer = 0;
    formTime = 0;
    descent = 0;
    formX = W / 2;
    formY = FORMATION_BASE_Y;
    diveTimer = 1.2;
    makeBackground(idx);
    player.x = W / 2;
    player.y = 208;
    player.tilt = 0;
    invuln = Math.max(invuln, 1.1);
    fireCd = 0;
    message = `${levelDef.name} — ${levelDef.introLine}`;
  };

  const startLevelClear = () => {
    const final = levelIndex >= NUM_LEVELS - 1;
    const base = final ? 1200 : 400 + levelIndex * 300;
    const mult = doubleTimer > 0 ? 2 : 1;
    const bonus = base * mult;
    score += bonus;
    levelClearBonus = bonus;
    levelClearFinal = final;
    stagePhase = "levelclear";
    levelClearTimer = final ? 2.9 : 2.5;
    pendingNextLevel = final ? -1 : levelIndex + 1;
    enemies = [];
    pendingSpawns = [];
    eBullets = [];
    pBullets = [];
    boss = null;
    message = final ? "The Queen's Nest falls silent." : `${levelDef.name} cleared!`;
    addFloater(W / 2, 118, `SECTOR CLEAR +${bonus}`, "#ffe27a");
  };

  const finishWin = () => {
    state = "won";
    message = ENDING_TEXT;
  };

  const startRun = () => {
    rng = createRng(currentSeed);
    state = "playing";
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    totalTime = 0;
    titleTime = 0;
    killCounter = 0;
    twinTimer = 0;
    rapidTimer = 0;
    wingmanTimer = 0;
    shieldTimer = 0;
    doubleTimer = 0;
    slowTimer = 0;
    invuln = 1.2;
    fireCd = 0;
    bannerTimer = 0;
    bossBannerTimer = 0;
    enemies = [];
    pBullets = [];
    eBullets = [];
    pickups = [];
    particles = [];
    floaters = [];
    pendingSpawns = [];
    boss = null;
    bossStage = 1;
    player = { x: W / 2, y: 208, tilt: 0, thrust: 0 };
    message = "";
    beginLevel(0);
  };

  const reset = (newSeed = 1, options = {}) => {
    currentSeed = newSeed;
    rng = createRng(currentSeed);
    state = "title";
    titleTime = 0;
    elapsed = 0;
    totalTime = 0;
    score = 0;
    lives = START_LIVES;
    levelIndex = 0;
    levelDef = LEVEL_DEFS[0];
    waveIndex = 0;
    waveCfg = null;
    stagePhase = "intro";
    message = "";
    invuln = 0;
    fireCd = 0;
    killCounter = 0;
    twinTimer = 0;
    rapidTimer = 0;
    wingmanTimer = 0;
    shieldTimer = 0;
    doubleTimer = 0;
    slowTimer = 0;
    bannerTimer = 0;
    bossBannerTimer = 0;
    enemies = [];
    pBullets = [];
    eBullets = [];
    pickups = [];
    particles = [];
    floaters = [];
    pendingSpawns = [];
    boss = null;
    bossStage = 1;
    formTime = 0;
    descent = 0;
    formX = W / 2;
    formY = FORMATION_BASE_Y;
    player = { x: W / 2, y: 208, tilt: 0, thrust: 0 };
    makeBackground(0);
    if (options && options.skipTitle === true) {
      startRun();
    }
  };

  const startDive = (e) => {
    if (!e || e.state !== "formation") return;
    const side = e.gridCol < COLS / 2 ? -1 : 1;
    e.state = "diving";
    e.diveT = 0;
    e.diveDur = (waveCfg.diveDur || 2.1) * (e.def.diveDurMul || 1);
    e.startX = e.x;
    e.startY = e.y;
    e.ctrl1X = e.x + side * (42 + rng.next() * 24);
    e.ctrl1Y = e.y + 28 + rng.next() * 16;
    e.ctrl2X = player.x - side * (34 + rng.next() * 22);
    e.ctrl2Y = 150 + rng.next() * 22;
    e.endX = clamp(player.x + (rng.next() - 0.5) * 26, 16, W - 16);
    e.endY = H + 14;
  };

  const updateEnemyPosition = (e, dtWorld) => {
    if (e.state === "formation") {
      e.x = slotX(e.gridCol);
      e.y = slotY(e.gridRow);
      return;
    }
    if (e.state === "diving") {
      e.diveT += dtWorld / e.diveDur;
      if (e.diveT >= 1) {
        e.diveT = 1;
        e.x = e.endX;
        e.y = e.endY;
        e.state = "returning";
        e.returnT = 0;
        e.returnStartX = e.x;
        e.returnStartY = e.y;
        return;
      }
      const t = e.diveT;
      const u = 1 - t;
      e.x =
        u * u * u * e.startX +
        3 * u * u * t * e.ctrl1X +
        3 * u * t * t * e.ctrl2X +
        t * t * t * e.endX;
      e.y =
        u * u * u * e.startY +
        3 * u * u * t * e.ctrl1Y +
        3 * u * t * t * e.ctrl2Y +
        t * t * t * e.endY;
      return;
    }
    // returning to formation slot
    e.returnT += dtWorld / e.returnDur;
    if (e.returnT >= 1) {
      e.returnT = 1;
      e.state = "formation";
      e.x = slotX(e.gridCol);
      e.y = slotY(e.gridRow);
      return;
    }
    const t = e.returnT;
    const smooth = t * t * (3 - 2 * t);
    e.x = e.returnStartX + (slotX(e.gridCol) - e.returnStartX) * smooth;
    e.y = e.returnStartY + (slotY(e.gridRow) - e.returnStartY) * smooth;
  };

  const updateSwoop = (e, wsDt) => {
    e.swoopT += wsDt / e.swoopDur;
    if (e.swoopT >= 1) {
      e.alive = false;
      return;
    }
    const t = e.swoopT;
    const u = 1 - t;
    e.x =
      u * u * u * e.startX +
      3 * u * u * t * e.ctrl1X +
      3 * u * t * t * e.ctrl2X +
      t * t * t * e.endX;
    e.y =
      u * u * u * e.startY +
      3 * u * u * t * e.ctrl1Y +
      3 * u * t * t * e.ctrl2Y +
      t * t * t * e.endY;
  };

  const updateFreeEnemy = (e, wsDt, dt) => {
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.shieldFlash > 0) e.shieldFlash -= dt;
    if (e.bossEscort) {
      if (!boss || !boss.alive) {
        e.alive = false;
        return;
      }
      if (e.state === "orbit") {
        e.t += wsDt;
        e.angle += e.orbitSpeed * wsDt;
        e.x = clamp(boss.x + Math.cos(e.angle) * e.orbitRx, 14, W - 14);
        e.y = clamp(boss.y + 8 + Math.sin(e.angle) * e.orbitRy, 24, 150);
        if (bossStage >= 2) {
          e.fireTimer -= wsDt;
          if (e.fireTimer <= 0) {
            fireEnemyShot(e.x, e.y + 6, 1, 0, 88);
            e.fireTimer = 2.6 + rng.next() * 1.8;
          }
        }
        e.diveTimer -= wsDt;
        if (e.diveTimer <= 0) {
          buildSwoop(e, 1.95);
        }
      } else if (e.state === "swoop") {
        updateSwoop(e, wsDt);
      }
      return;
    }
    if (e.kind === "scout") {
      e.t += wsDt;
      e.y += e.vy * wsDt;
      e.x = clamp(e.baseX + Math.sin(e.t * e.freq + e.phase) * e.amp, 10, W - 10);
      if (e.y > H + 14) e.alive = false;
      return;
    }
    if (e.state === "swoop") {
      updateSwoop(e, wsDt);
      return;
    }
    if (e.state === "hover") {
      if (e.y < e.targetY) {
        e.y = Math.min(e.targetY, e.y + 58 * wsDt);
      } else {
        e.hoverT += wsDt;
        e.x = clamp(e.baseX + Math.sin(e.hoverT * e.freq + e.phase) * e.amp, 24, W - 24);
        e.fireTimer -= wsDt;
        if (e.fireTimer <= 0) {
          fireEnemyShot(e.x, e.y + 8, 1, 0, 92 + levelIndex * 6);
          e.fireTimer = e.fireInterval;
        }
        if (e.hoverT > e.stayTime) e.state = "retreat";
      }
      return;
    }
    if (e.state === "retreat") {
      e.y -= 64 * wsDt;
      if (e.y < -20) e.alive = false;
    }
  };

  const killEnemy = (e) => {
    e.alive = false;
    const def = e.def;
    const isDive = e.state === "diving" || e.state === "swoop";
    const raw = def.score + (isDive ? 100 : 0);
    const mult = doubleTimer > 0 ? 2 : 1;
    const pts = raw * mult;
    score += pts;
    spawnExplosion(e.x, e.y, def.body, 9, 80);
    addFloater(e.x, e.y - 6, `+${pts}`, isDive ? "#ffe27a" : def.light);
    maybeDrop(e.x, e.y);
  };

  const updateBoss = (dt, wsDt) => {
    if (!boss || !boss.alive) return;
    boss.t += wsDt;
    if (boss.hitFlash > 0) boss.hitFlash -= dt;
    const ratio = boss.hp / boss.maxHp;
    const newStage = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
    if (newStage !== bossStage) {
      bossStage = newStage;
      boss.attackTimer = Math.min(boss.attackTimer, 0.7);
      boss.escortTimer = Math.min(boss.escortTimer, 0.2);
      addFloater(
        boss.x,
        boss.y - 42,
        bossStage === 2 ? "QUEEN ENRAGED!" : "QUEEN FRENZY!",
        bossStage === 2 ? "#ffcf5c" : "#ff6ad5",
      );
      spawnRing(boss.x, boss.y, bossStage === 2 ? "#ffcf5c" : "#ff6ad5", 16, 85);
      boss.ringOffset += 0.4;
    }
    const swaySpeed = bossStage === 1 ? 0.7 : bossStage === 2 ? 1.0 : 1.35;
    const amp = bossStage === 1 ? 44 : bossStage === 2 ? 58 : 70;
    boss.x = W / 2 + Math.sin(boss.t * swaySpeed) * amp;
    boss.y = boss.baseY + Math.sin(boss.t * 1.7) * 5 + (bossStage === 3 ? 5 : 0);

    boss.attackTimer -= wsDt;
    if (boss.attackTimer <= 0) {
      if (bossStage === 1) {
        fireAimedFan(boss, 3, 0.26, 88);
        boss.attackTimer = 1.75 + rng.next() * 0.35;
      } else if (bossStage === 2) {
        if (boss.patternIdx++ % 2 === 0) {
          fireRing(boss, 10, 76, boss.ringOffset);
          boss.ringOffset += 0.31;
        } else {
          fireAimedFan(boss, 5, 0.2, 96);
        }
        boss.attackTimer = 1.35 + rng.next() * 0.25;
      } else {
        if (boss.patternIdx++ % 2 === 0) {
          fireRing(boss, 12, 88, boss.ringOffset);
          boss.ringOffset += 0.4;
          fireAimedFan(boss, 3, 0.22, 102);
        } else {
          fireAimedFan(boss, 5, 0.18, 108);
        }
        boss.attackTimer = 1.0 + rng.next() * 0.2;
      }
    }

    boss.escortTimer -= wsDt;
    if (boss.escortTimer <= 0) {
      const cap = bossStage === 1 ? 3 : bossStage === 2 ? 5 : 7;
      let count = 0;
      for (const e of enemies) if (e.alive && e.bossEscort) count++;
      if (count < cap) {
        const kind = bossStage >= 3 && rng.chance(0.45) ? "shield" : "escort";
        spawnEscort(kind);
      }
      boss.escortTimer = bossStage === 1 ? 3.8 : bossStage === 2 ? 2.8 : 2.0;
    }
  };

  const hurtBoss = (dmg) => {
    if (!boss || !boss.alive) return;
    boss.hp -= dmg;
    boss.hitFlash = 0.1;
    spawnExplosion(
      boss.x + (rng.next() - 0.5) * 36,
      boss.y + (rng.next() - 0.5) * 22,
      "#ff6ad5",
      3,
      45,
    );
    if (boss.hp > 0) return;
    boss.hp = 0;
    boss.alive = false;
    const mult = doubleTimer > 0 ? 2 : 1;
    const pts = 1500 * mult;
    score += pts;
    addFloater(boss.x, boss.y - 10, `+${pts}`, "#ffe27a");
    spawnExplosion(boss.x, boss.y, "#ff6ad5", 26, 130);
    spawnExplosion(boss.x - 18, boss.y + 8, "#b6ff8f", 14, 100);
    spawnExplosion(boss.x + 18, boss.y + 8, "#ffe27a", 14, 100);
    for (const e of enemies) {
      if (e.alive && e.bossEscort) {
        e.alive = false;
        spawnExplosion(e.x, e.y, e.def.body, 8, 70);
      }
    }
    enemies = [];
    eBullets = [];
    boss = null;
    startLevelClear();
  };

  const onWaveCleared = () => {
    if (stagePhase !== "combat") return;
    const waveCount = levelDef.waves.length;
    if (waveIndex + 1 < waveCount) {
      const mult = doubleTimer > 0 ? 2 : 1;
      const bonus = (60 + levelIndex * 40) * mult;
      score += bonus;
      addFloater(W / 2, 132, `WAVE CLEAR +${bonus}`, "#9ff2ff");
      pendingWaveIndex = waveIndex + 1;
      stagePhase = "wavegap";
      waveClearTimer = 1.4;
      eBullets = [];
      pBullets = [];
      message = `Wave ${waveIndex + 1} clear!`;
    } else {
      startLevelClear();
    }
  };

  const updateCombat = (dt) => {
    if (stagePhase !== "combat") return;
    const wsDt = dt * (slowTimer > 0 ? 0.5 : 1);

    // Pending free-enemy spawns.
    for (let i = pendingSpawns.length - 1; i >= 0; i--) {
      const s = pendingSpawns[i];
      s.delay -= dt;
      if (s.delay <= 0) {
        pendingSpawns.splice(i, 1);
        spawnFreeEnemy(s.kind);
      }
    }

    // Formation drift and descent while formation members remain.
    let aliveFormation = 0;
    for (const e of enemies) {
      if (e.alive && e.gridRow != null) aliveFormation++;
    }
    if (aliveFormation > 0) {
      formTime += wsDt;
      const descentRate = (waveCfg && waveCfg.descentRate) || 1.15;
      descent += descentRate * wsDt;
      updateFormationOrigin();
    }

    for (const e of enemies) {
      if (!e.alive) continue;
      if (e.gridRow != null) {
        updateEnemyPosition(e, wsDt);
        if (e.hitFlash > 0) e.hitFlash -= dt;
        if (e.shieldFlash > 0) e.shieldFlash -= dt;
      } else {
        updateFreeEnemy(e, wsDt, dt);
      }
    }

    updateBoss(dt, wsDt);

    // Dive scheduler for formation members.
    if (waveCfg && !waveCfg.boss) {
      let divers = 0;
      for (const e of enemies) if (e.alive && e.state === "diving") divers++;
      const maxDivers = waveCfg.maxDivers || 1;
      if (divers < maxDivers) {
        diveTimer -= wsDt;
        if (diveTimer <= 0) {
          const candidates = enemies.filter(
            (e) => e.alive && e.state === "formation" && e.gridRow != null,
          );
          if (candidates.length > 0) {
            startDive(candidates[rng.int(0, candidates.length - 1)]);
          }
          diveTimer =
            Math.max(0.55, (waveCfg.diveMin || 1.75) - 0.05) +
            rng.next() * (waveCfg.diveMax || 0.45);
        }
      }
    }

    // Enemy projectiles.
    for (let i = eBullets.length - 1; i >= 0; i--) {
      const eb = eBullets[i];
      eb.x += eb.vx * wsDt;
      eb.y += eb.vy * wsDt;
      if (eb.x < -12 || eb.x > W + 12 || eb.y < -12 || eb.y > H + 12) {
        eBullets.splice(i, 1);
        continue;
      }
      if (dist2(eb.x, eb.y, player.x, player.y - 2) <= 42) {
        eBullets.splice(i, 1);
        hurtPlayer();
        if (state !== "playing") return;
      }
    }

    // Player bullet collisions with boss and enemies.
    for (let bi = pBullets.length - 1; bi >= 0; bi--) {
      const b = pBullets[bi];
      let consumed = false;
      if (
        boss && boss.alive &&
        Math.abs(b.x - boss.x) <= BOSS_HIT_X &&
        Math.abs(b.y - (boss.y + 2)) <= BOSS_HIT_Y
      ) {
        consumed = true;
        pBullets.splice(bi, 1);
        hurtBoss(1);
        if (stagePhase !== "combat" || state !== "playing") return;
        continue;
      }
      for (const e of enemies) {
        if (!e.alive) continue;
        const def = e.def;
        if (Math.abs(b.x - e.x) <= def.hitX && Math.abs(b.y - e.y) <= def.hitY) {
          consumed = true;
          e.hp -= 1;
          e.hitFlash = 0.12;
          e.shieldFlash = 0.18;
          if (e.hp <= 0) {
            killEnemy(e);
          } else {
            spawnExplosion(b.x, b.y, def.light, 3, 35);
            if (def.hp > 1) addFloater(e.x, e.y - 12, "ARMOR", "#bfeaff");
          }
          break;
        }
      }
      if (consumed) pBullets.splice(bi, 1);
    }

    if (enemies.some((e) => !e.alive)) {
      enemies = enemies.filter((e) => e.alive);
    }

    // Enemy collisions with the player.
    for (const e of enemies) {
      if (!e.alive) continue;
      const formationMember = e.gridRow != null;
      if (formationMember) {
        if (e.state !== "diving" && e.state !== "returning") continue;
      }
      if (Math.abs(e.x - player.x) < 12 && Math.abs(e.y - (player.y - 2)) < 11) {
        if (invuln > 0) continue;
        const hurt = hurtPlayer();
        if (!hurt) continue;
        if (formationMember) {
          e.state = "returning";
          e.returnT = 0;
          e.returnDur = 0.65;
          e.returnStartX = e.x;
          e.returnStartY = e.y;
        } else {
          e.alive = false;
          spawnExplosion(e.x, e.y, e.def.body, 8, 75);
        }
        if (state !== "playing") return;
      }
    }

    if (enemies.some((e) => !e.alive)) {
      enemies = enemies.filter((e) => e.alive);
    }

    if (state !== "playing") return;

    // Formation breach check.
    let maxRow = -1;
    for (const e of enemies) {
      if (e.alive && e.gridRow != null) maxRow = Math.max(maxRow, e.gridRow);
    }
    if (maxRow >= 0) {
      const bottomY = formY + maxRow * ROW_SPACING;
      if (bottomY >= LINE_LIMIT_Y) {
        state = "over";
        message = "The swarm broke the line!";
        return;
      }
    }

    // Non-boss wave clear check.
    if (!(waveCfg && waveCfg.boss)) {
      if (enemies.length === 0 && pendingSpawns.length === 0) {
        onWaveCleared();
      }
    }
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    if (state === "title") {
      titleTime += dt;
      driftBackground(dt);
      return;
    }
    if (state !== "playing") return;
    elapsed += dt;
    totalTime += dt;
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (fireCd > 0) fireCd = Math.max(0, fireCd - dt);
    if (twinTimer > 0) twinTimer = Math.max(0, twinTimer - dt);
    if (rapidTimer > 0) rapidTimer = Math.max(0, rapidTimer - dt);
    if (wingmanTimer > 0) wingmanTimer = Math.max(0, wingmanTimer - dt);
    if (shieldTimer > 0) shieldTimer = Math.max(0, shieldTimer - dt);
    if (doubleTimer > 0) doubleTimer = Math.max(0, doubleTimer - dt);
    if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    if (bossBannerTimer > 0) bossBannerTimer = Math.max(0, bossBannerTimer - dt);

    driftBackground(dt);

    // Particles and floating labels.
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - 1.2 * dt;
      p.vy *= 1 - 1.2 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 22 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }

    // Pickups drift, expire, and collect.
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.age += dt;
      p.life -= dt;
      p.x = clamp(p.baseX + Math.sin(p.age * 3 + p.phase) * 8, 12, W - 12);
      p.y += p.vy * dt;
      let removed = false;
      if (p.y > H + 12 || p.life <= 0) {
        pickups.splice(i, 1);
        removed = true;
      } else if (dist2(p.x, p.y, player.x, player.y - 2) <= 196) {
        pickups.splice(i, 1);
        removed = true;
        applyPickup(p.type);
      }
      if (removed) continue;
    }

    // Player movement in the lower band.
    const ax = axisX(input);
    const ay = axisY(input);
    if (ax !== 0) {
      player.x = clamp(player.x + ax * PLAYER_SPEED_X * dt, PLAYER_MIN_X, PLAYER_MAX_X);
    }
    if (ay !== 0) {
      player.y = clamp(player.y + ay * PLAYER_SPEED_Y * dt, PLAYER_MIN_Y, PLAYER_MAX_Y);
    }
    player.tilt += (ax - player.tilt) * Math.min(1, 10 * dt);
    player.thrust = (player.thrust + dt * 9) % 1000;

    // Firing.
    if ((isHit(input, A) || isDown(input, A)) && fireCd <= 0) {
      const rapid = rapidTimer > 0;
      fireCd = rapid ? RAPID_COOLDOWN : FIRE_COOLDOWN;
      const bx = player.x;
      const by = player.y - 11;
      if (twinTimer > 0) {
        pBullets.push({ x: bx - 5, y: by, vy: -BULLET_SPEED, tone: "twin" });
        pBullets.push({ x: bx + 5, y: by, vy: -BULLET_SPEED, tone: "twin" });
      } else {
        pBullets.push({ x: bx, y: by, vy: -BULLET_SPEED, tone: "main" });
      }
      if (wingmanTimer > 0) {
        pBullets.push({ x: bx - 22, y: player.y - 4, vy: -BULLET_SPEED * 0.95, tone: "wing" });
        pBullets.push({ x: bx + 22, y: player.y - 4, vy: -BULLET_SPEED * 0.95, tone: "wing" });
      }
    }
    for (let i = pBullets.length - 1; i >= 0; i--) {
      const b = pBullets[i];
      b.y += b.vy * dt;
      if (b.y < 16) pBullets.splice(i, 1);
    }

    // Stage phase transitions and combat.
    if (stagePhase === "intro") {
      introTimer -= dt;
      if (introTimer <= 0) {
        introTimer = 0;
        spawnWave(0);
      }
    } else if (stagePhase === "wavegap") {
      waveClearTimer -= dt;
      if (waveClearTimer <= 0) {
        waveClearTimer = 0;
        spawnWave(pendingWaveIndex);
      }
    } else if (stagePhase === "levelclear") {
      levelClearTimer -= dt;
      if (levelClearTimer <= 0) {
        levelClearTimer = 0;
        if (levelClearFinal) {
          finishWin();
        } else {
          beginLevel(pendingNextLevel);
        }
        return;
      }
    } else if (stagePhase === "combat") {
      updateCombat(dt);
    }
  };

  // ---------- Drawing helpers ----------

  const drawStingwing = (ctx, cx, cy, s, tilt, thrust, twin, rapid) => {
    const R = (rx, ry, rw, rh, c) => rect(ctx, cx + rx * s, cy + ry * s, rw * s, rh * s, c);
    const flameLen = 5 + (Math.floor(thrust * 3) % 3) + (rapid ? 2 : 0);
    // Engine flames.
    R(-4, 7, 3, flameLen, "#ff9b4a");
    R(1, 7, 3, flameLen, "#ff9b4a");
    R(-3, 7, 2, Math.max(2, flameLen - 2), "#ffe27a");
    R(1, 7, 2, Math.max(2, flameLen - 2), "#ffe27a");
    // Wings.
    R(-11 + tilt, 1, 6, 5, "#2a4d86");
    R(5 + tilt, 1, 6, 5, "#2a4d86");
    R(-9 + tilt, 2, 4, 2, "#4f82c8");
    R(5 + tilt, 2, 4, 2, "#4f82c8");
    // Fuselage.
    R(-5, -5, 10, 13, "#3f6fae");
    R(-4, -8, 8, 5, "#6fb6e8");
    R(-2, -11, 4, 4, "#bfeaff");
    R(-3, -4, 6, 7, "#5b96d0");
    R(-2, -2, 4, 4, "#9fe8ff");
    R(-1, -1, 2, 2, "#2d6b9c");
    // Wing lights and thruster housing.
    R(-10 + tilt, 3, 2, 2, "#ffe27a");
    R(8 + tilt, 3, 2, 2, "#ffe27a");
    R(-4, 6, 8, 2, "#1d3860");
    if (twin) {
      R(-7, -6, 2, 4, "#7fe8ff");
      R(5, -6, 2, 4, "#7fe8ff");
      R(-7, -8, 2, 2, "#e6fbff");
      R(5, -8, 2, 2, "#e6fbff");
    }
    if (rapid) {
      R(-2, -12, 4, 1, "#ffffff");
    }
  };

  const drawInsect = (ctx, e, t) => {
    const type = e.def || ENEMY_DEFS[e.kind] || ENEMY_DEFS.hornet;
    const s = e.scale || 1;
    const cx = Math.round(e.x);
    const cy = Math.round(e.y);
    const R = (rx, ry, rw, rh, c) => rect(ctx, cx + rx * s, cy + ry * s, rw * s, rh * s, c);
    const flap = Math.floor((t * 16 + (e.phase || 0)) % 2) === 0;
    const wingY = flap ? -7 : -4;

    if (e.state === "diving" || e.state === "swoop") {
      if (s === 1) rect(ctx, cx - 1, cy + 7, 2, 6, "rgba(255,190,120,0.42)");
    }

    if (e.kind === "hornet" || e.kind === "escort") {
      if (e.kind === "escort") {
        R(-2, -4, 4, 8, type.dark);
        R(-1, -4, 2, 8, type.body);
        R(-1, -2, 2, 1, type.light);
        R(-7, wingY, 5, 3, type.dark);
        R(2, wingY, 5, 3, type.dark);
        R(-6, wingY, 4, 2, type.light);
        R(2, wingY, 4, 2, type.light);
        R(-1, -6, 2, 2, type.light);
        R(-2, -1, 1, 1, "#2a0828");
        R(1, -1, 1, 1, "#2a0828");
      } else {
        // Sleek striped hornet wasp.
        R(-3, -4, 2, 8, type.dark);
        R(1, -4, 2, 8, type.dark);
        R(-2, -5, 4, 9, type.body);
        R(-2, -5, 2, 4, type.light);
        R(-1, -1, 2, 1, type.dark);
        R(-1, 2, 2, 1, type.dark);
        R(-8, wingY, 5, 3, type.dark);
        R(3, wingY, 5, 3, type.dark);
        R(-7, wingY, 4, 2, type.light);
        R(3, wingY, 4, 2, type.light);
        R(-2, -8, 1, 3, type.light);
        R(1, -8, 1, 3, type.light);
        R(-2, -4, 1, 1, "#1a0d2e");
        R(1, -4, 1, 1, "#1a0d2e");
      }
    } else if (e.kind === "beetle") {
      // Armored beetle with pincers.
      R(-6, -3, 12, 8, type.dark);
      R(-5, -4, 10, 8, type.body);
      R(-4, -3, 8, 3, type.light);
      R(-1, -3, 2, 8, type.dark);
      R(-4, 4, 2, 2, type.dark);
      R(2, 4, 2, 2, type.dark);
      R(-4, -7, 2, 3, type.light);
      R(2, -7, 2, 3, type.light);
      R(-4, -8, 1, 1, type.dark);
      R(3, -8, 1, 1, type.dark);
      R(-8, wingY, 3, 3, type.dark);
      R(5, wingY, 3, 3, type.dark);
      R(-4, -2, 2, 1, "#2a1408");
      R(2, -2, 2, 1, "#2a1408");
    } else if (e.kind === "moth") {
      // Wide-winged moth.
      R(-2, -5, 4, 10, type.dark);
      R(-1, -4, 2, 8, type.body);
      R(-1, -6, 1, 2, type.light);
      R(0, -6, 1, 2, type.light);
      R(-8, wingY, 6, 5, type.dark);
      R(2, wingY, 6, 5, type.dark);
      R(-7, wingY, 5, 3, type.body);
      R(2, wingY, 5, 3, type.body);
      R(-6, wingY + 1, 2, 1, type.light);
      R(4, wingY + 1, 2, 1, type.light);
      R(-2, -2, 1, 1, "#0c2c25");
      R(1, -2, 1, 1, "#0c2c25");
    } else if (e.kind === "shield") {
      // Shielded armored bug.
      R(-7, -3, 14, 8, type.dark);
      R(-6, -4, 12, 8, type.body);
      R(-4, -4, 8, 3, type.light);
      R(-1, -3, 2, 8, type.dark);
      R(-5, 4, 2, 2, type.dark);
      R(3, 4, 2, 2, type.dark);
      R(-4, -7, 2, 3, type.light);
      R(2, -7, 2, 3, type.light);
      R(-5, -2, 2, 1, "#0a1730");
      R(3, -2, 2, 1, "#0a1730");
      R(-9, wingY, 3, 3, type.dark);
      R(6, wingY, 3, 3, type.dark);
      if (e.hp > 1) {
        const a = t * 4 + (e.phase || 0);
        for (let i = 0; i < 6; i++) {
          const ang = a + (i * TAU) / 6;
          const sx = Math.round(Math.cos(ang) * 12);
          const sy = Math.round(Math.sin(ang) * 10);
          R(sx - 1, sy - 1, 2, 2, e.shieldFlash > 0 ? "#ffffff" : "#7fe8ff");
        }
      } else {
        R(-2, -2, 1, 4, type.light);
        R(1, 0, 2, 1, type.light);
      }
    } else if (e.kind === "scout") {
      // Small scout drone.
      R(-2, -4, 4, 8, type.dark);
      R(-3, -2, 6, 5, type.body);
      R(-1, -3, 2, 6, type.light);
      R(-7, wingY + 1, 4, 2, type.dark);
      R(3, wingY + 1, 4, 2, type.dark);
      R(-1, -1, 2, 2, "#062620");
      R(-1, 5, 2, 2, "#ffcf5c");
    } else if (e.kind === "darter") {
      // Curved dive-bomber with swept wings.
      R(-1, -6, 2, 4, type.dark);
      R(-3, -2, 6, 7, type.dark);
      R(-2, -2, 4, 8, type.body);
      R(-1, 4, 2, 3, type.light);
      R(-9, -1, 6, 3, type.dark);
      R(3, -1, 6, 3, type.dark);
      R(-7, 0, 4, 2, type.body);
      R(3, 0, 4, 2, type.body);
      R(-1, -1, 2, 2, "#ffe0e4");
    } else {
      // Shooter hover-wasp.
      R(-2, -5, 4, 10, type.dark);
      R(-1, -4, 2, 9, type.body);
      R(-1, -6, 2, 2, type.light);
      R(-8, wingY, 6, 4, type.dark);
      R(2, wingY, 6, 4, type.dark);
      R(-7, wingY, 5, 2, type.light);
      R(2, wingY, 5, 2, type.light);
      R(-4, -2, 8, 5, type.dark);
      R(-3, -1, 6, 4, type.body);
      R(-2, -1, 1, 2, "#2a1408");
      R(1, -1, 1, 2, "#2a1408");
      R(-1, 5, 2, 3, e.fireTimer < 0.35 ? "#fff6c9" : type.dark);
    }
    if (e.hitFlash > 0) {
      R(-7, -6, 2, 2, "#ffffff");
      R(5, -6, 2, 2, "#ffffff");
      R(-1, 5, 2, 2, "#ffffff");
    }
  };

  const drawQueen = (ctx, b, t) => {
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    const R = (rx, ry, rw, rh, c) => rect(ctx, x + rx, y + ry, rw, rh, c);
    const body = bossStage === 1 ? "#7a2f9c" : bossStage === 2 ? "#9a2478" : "#b81f55";
    const dark = bossStage === 1 ? "#3a145a" : bossStage === 2 ? "#4a103c" : "#5a0f2a";
    const light = bossStage === 1 ? "#e4b5ff" : bossStage === 2 ? "#ffb0dc" : "#ffb8b0";
    const eye = bossStage === 3 ? "#ffef7a" : "#ff6ad5";
    const wing = Math.floor((t * 18) % 2) === 0;
    const wy = wing ? -16 : -9;
    // Large wings.
    R(-34, wy, 18, 9, dark);
    R(-32, wy + 2, 14, 5, body);
    R(16, wy, 18, 9, dark);
    R(18, wy + 2, 14, 5, body);
    R(-28, wy + 1, 4, 2, light);
    R(24, wy + 1, 4, 2, light);
    // Hive belly.
    R(-22, -4, 44, 24, dark);
    R(-20, -8, 40, 24, body);
    R(-16, -10, 32, 22, body);
    R(-12, -8, 24, 4, light);
    for (let i = 0; i < 3; i++) {
      const cxp = -13 + i * 11;
      R(cxp, 0, 8, 7, "#2a0f38");
      R(cxp + 2, 1, 4, 4, eye);
    }
    R(-14, 10, 28, 6, dark);
    R(-8, 12, 16, 4, "#ffcf5c");
    // Thorax and head.
    R(-12, -22, 24, 14, dark);
    R(-10, -24, 20, 14, body);
    R(-8, -26, 16, 10, light);
    // Crown spikes.
    R(-10, -32, 3, 6, "#ffe27a");
    R(-1, -34, 2, 8, "#ffe27a");
    R(7, -32, 3, 6, "#ffe27a");
    // Eyes.
    R(-8, -20, 5, 4, eye);
    R(3, -20, 5, 4, eye);
    R(-6, -19, 2, 2, "#ffffff");
    R(4, -19, 2, 2, "#ffffff");
    // Mandibles and antennae.
    R(-7, -10, 3, 6, "#ffe27a");
    R(4, -10, 3, 6, "#ffe27a");
    R(-10, -30, 2, 6, dark);
    R(8, -30, 2, 6, dark);
    // Leg spikes.
    R(-28, 4, 6, 3, dark);
    R(-27, 10, 6, 3, dark);
    R(22, 4, 6, 3, dark);
    R(21, 10, 6, 3, dark);
    if (bossStage === 3) {
      const sp = Math.floor(t * 12) % 4;
      R(-30, 10 + sp, 4, 2, "#ffef7a");
      R(26, 6 + sp, 4, 2, "#ff6ad5");
    }
    if (b.hitFlash > 0) {
      R(-6, -14, 12, 4, "#ffffff");
      R(-18, 2, 8, 4, "#ffffff");
      R(10, 2, 8, 4, "#ffffff");
    }
  };

  const drawWingman = (ctx, wx, wy, flap) => {
    const x = Math.round(wx);
    const y = Math.round(wy);
    rect(ctx, x - 5, y - 3, 10, 6, "#1d5a48");
    rect(ctx, x - 4, y - 4, 8, 6, "#52d68a");
    rect(ctx, x - 2, y - 2, 4, 4, "#d8ffe7");
    rect(ctx, x - 1, y - 1, 2, 2, "#0f3a2c");
    rect(ctx, x - 6, y - 1, 2, 2, "#9dff8a");
    rect(ctx, x + 4, y - 1, 2, 2, "#9dff8a");
    rect(ctx, x - 2, y + 3, 4, flap ? 3 : 2, "#ffcf5c");
  };

  const drawPlayer = (ctx) => {
    const px = Math.round(player.x);
    const py = Math.round(player.y);
    const hidden = invuln > 0 && Math.floor(invuln * 22) % 2 === 0 && state === "playing";
    if (wingmanTimer > 0) {
      const flap = Math.floor(elapsed * 20) % 2 === 0;
      const bobL = Math.sin(elapsed * 5) * 1.5;
      const bobR = Math.sin(elapsed * 5 + Math.PI) * 1.5;
      drawWingman(ctx, px - 22, py + 5 + bobL, flap);
      drawWingman(ctx, px + 22, py + 5 + bobR, flap);
    }
    if (!hidden) {
      drawStingwing(ctx, px, py, 1, Math.round(player.tilt * 2), player.thrust, twinTimer > 0, rapidTimer > 0);
    }
    if (shieldTimer > 0) {
      const pulse = Math.floor(elapsed * 10) % 2 === 0;
      const ringCol = pulse ? "#d6efff" : "#5a9fff";
      for (let i = 0; i < 12; i++) {
        const a = elapsed * 1.5 + (i * TAU) / 12;
        const sx = Math.round(px + Math.cos(a) * 16);
        const sy = Math.round(py - 2 + Math.sin(a) * 15);
        rect(ctx, sx - 1, sy - 1, 2, 2, ringCol);
      }
      rect(ctx, px - 17, py - 3, 2, 2, "#8fc0ff");
      rect(ctx, px + 15, py - 3, 2, 2, "#8fc0ff");
    }
  };

  const drawBackground = (ctx, idx, t, inTitle) => {
    const def = LEVEL_DEFS[idx] || LEVEL_DEFS[0];
    const th = def.theme;
    clear(ctx, th.bg);
    for (const band of th.bands) {
      rect(ctx, 0, band[0], W, band[1], band[2]);
    }
    if (idx === 0) {
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(272, 244, 62, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(272, 244, 58, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      rect(ctx, 210, 186, 124, 1, th.planetEdge);
      // Distant small moon.
      rect(ctx, 44, 47, 12, 3, "#16294d");
      rect(ctx, 42, 45, 3, 7, "#16294d");
      rect(ctx, 47, 45, 8, 2, "#223a66");
    } else if (idx === 1) {
      // Ringed amber planet in the upper-left.
      const px = 62;
      const py = 80;
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, 26, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px - 5, py - 4, 19, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - 40, py + 3, 80, 4, "rgba(255,156,90,0.5)");
      rect(ctx, px - 34, py + 10, 68, 2, "rgba(255,200,140,0.35)");
      rect(ctx, px - 30, py - 10, 60, 2, "rgba(255,156,90,0.28)");
      rect(ctx, px - 14, py - 6, 26, 2, "#b8552a");
      rect(ctx, px - 10, py + 6, 22, 2, "#6b2a1a");
      for (const a of background.asteroids) {
        const ax = Math.round(a.x);
        const ay = Math.round(a.y);
        rect(ctx, ax, ay, a.w, a.h, a.color);
        rect(ctx, ax + 2, ay + 1, Math.max(2, a.w - 4), Math.max(2, a.h - 3), a.light);
        rect(ctx, ax + a.w - 2, ay + a.h - 3, 2, 2, "#1c0c10");
      }
      rect(ctx, 0, 140, W, 1, "#3a1c22");
    } else {
      // Queen's Nest: brood moon, honeycomb cells, pulsing pods.
      const px = 282;
      const py = 96;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, 36, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px, py, 29, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - 20, py - 8, 40, 3, th.planetEdge);
      rect(ctx, px - 24, py + 4, 48, 3, "#4f9a58");
      rect(ctx, px - 10, py + 12, 20, 3, "#245c38");
      rect(ctx, px - 5, py - 5, 10, 10, pulse > 0.5 ? "#b6ff8f" : "#7fce78");
      rect(ctx, px - 2, py - 2, 4, 4, "#f0ffe0");
      for (const c of background.cells) {
        const cx = Math.round(c.x);
        const cy = Math.round(c.y);
        const glow = Math.sin(t * 1.8 + c.phase) > 0.55;
        rect(ctx, cx, cy, 12, 10, glow ? "#2c5a3e" : "#1a3428");
        rect(ctx, cx + 2, cy + 2, 8, 6, glow ? "#183224" : "#11241c");
        if (glow) rect(ctx, cx + 4, cy + 4, 4, 2, "#7fd08a");
      }
      rect(ctx, 0, 52, 22, 60, "#12241c");
      rect(ctx, 4, 60, 14, 44, "#1c3a2a");
      rect(ctx, 8, 68, 6, 28, pulse > 0.5 ? "#6fc27a" : "#2f6a43");
      rect(ctx, W - 22, 40, 22, 54, "#12241c");
      rect(ctx, W - 18, 48, 14, 38, "#1c3a2a");
      rect(ctx, W - 14, 56, 6, 22, pulse > 0.5 ? "#6fc27a" : "#2f6a43");
      rect(ctx, 0, 224, W, 16, "#0a1a14");
    }

    for (const s of background.stars) {
      const tw = Math.sin(t * 2 + s.phase) > -0.45;
      if (!tw) continue;
      rect(ctx, Math.round(s.x), Math.round(s.y), s.size, s.size, s.color);
    }

    if (!inTitle) {
      rect(ctx, 0, 166, W, 1, th.guide);
      for (let i = 0; i < 20; i++) {
        rect(ctx, i * 16 + 2, 166, 4, 1, th.guideDash);
      }
    }
  };

  const drawPickups = (ctx) => {
    for (const p of pickups) {
      const pu = POWERUPS[p.type];
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      const pulse = Math.floor(elapsed * 8 + p.phase) % 2 === 0;
      rect(ctx, x - 8, y - 3, 2, 6, pu.glow);
      rect(ctx, x + 6, y - 3, 2, 6, pu.glow);
      rect(ctx, x - 3, y - 8, 6, 2, pu.glow);
      rect(ctx, x - 3, y + 6, 6, 2, pu.glow);
      rect(ctx, x - 6, y - 6, 12, 12, "#0c1220");
      rect(ctx, x - 5, y - 5, 10, 10, pu.dark);
      rect(ctx, x - 4, y - 4, 8, 8, pu.color);
      if (pulse) rect(ctx, x - 4, y - 4, 8, 1, "#ffffff");
      text(ctx, pu.label, x, y - 4, {
        color: "#101624",
        size: pu.label.length > 1 ? 7 : 9,
        align: "center",
      });
    }
  };

  const drawHUD = (ctx) => {
    const th = levelDef.theme;
    rect(ctx, 0, 0, W, 18, th.hud);
    rect(ctx, 0, 17, W, 1, th.hudLine);
    text(ctx, `SCORE ${score}`, 6, 5, {
      color: doubleTimer > 0 ? "#ffe27a" : "#f4edcf",
      size: 8,
      align: "left",
    });
    text(ctx, `SECTOR ${levelIndex + 1}/${NUM_LEVELS}`, W / 2, 5, {
      color: th.accent,
      size: 8,
      align: "center",
    });
    for (let i = 0; i < START_LIVES; i++) {
      const lx = 276 + i * 12;
      const alive = i < lives;
      const c = alive ? "#7fe3ff" : "#2a354a";
      rect(ctx, lx, 6, 6, 5, c);
      rect(ctx, lx + 1, 4, 4, 2, alive ? "#c8f4ff" : "#2a354a");
      rect(ctx, lx + 2, 11, 2, 2, alive ? "#ff9b4a" : "#2a354a");
    }

    // Active power-up timers.
    const tags = [];
    if (twinTimer > 0) tags.push(["TWIN", twinTimer, POWERUPS.twin.color]);
    if (rapidTimer > 0) tags.push(["RAPID", rapidTimer, POWERUPS.rapid.color]);
    if (wingmanTimer > 0) tags.push(["WING", wingmanTimer, POWERUPS.wingman.color]);
    if (shieldTimer > 0) tags.push(["SHLD", shieldTimer, POWERUPS.shield.color]);
    if (doubleTimer > 0) tags.push(["x2", doubleTimer, POWERUPS.double.color]);
    if (slowTimer > 0) tags.push(["SLOW", slowTimer, POWERUPS.slow.color]);
    for (let i = 0; i < tags.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const tx = 6 + col * 104;
      const ty = 21 + row * 9;
      const tag = tags[i];
      rect(ctx, tx, ty, 100, 8, "rgba(8,12,24,0.72)");
      rect(ctx, tx, ty, 3, 8, tag[2]);
      text(ctx, `${tag[0]} ${Math.ceil(tag[1])}s`, tx + 6, ty + 1, {
        color: tag[2],
        size: 7,
        align: "left",
      });
    }

    // Boss health bar.
    if (boss && boss.alive) {
      const bx = 64;
      const by = 41;
      const bw = 192;
      const bh = 6;
      rect(ctx, bx - 2, by - 2, bw + 4, bh + 4, "#120a1c");
      rect(ctx, bx, by, bw, bh, "#2a1838");
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      const bc = bossStage === 1 ? "#c56bff" : bossStage === 2 ? "#ff6ad5" : "#ff5a4a";
      rect(ctx, bx, by, Math.round(bw * ratio), bh, bc);
      rect(ctx, Math.round(bx + bw * 0.33), by - 1, 1, bh + 2, "#ffe27a");
      rect(ctx, Math.round(bx + bw * 0.66), by - 1, 1, bh + 2, "#ffe27a");
      text(ctx, "QUEEN HIVE", 6, 40, { color: bc, size: 7, align: "left" });
      text(ctx, `STG ${bossStage}`, W - 6, 40, { color: "#ffe27a", size: 7, align: "right" });
    }
  };

  const drawBanners = (ctx) => {
    const th = levelDef.theme;
    if (stagePhase === "intro") {
      rect(ctx, 24, 78, 272, 76, th.panel);
      rect(ctx, 24, 78, 272, 1, th.accent);
      rect(ctx, 24, 153, 272, 1, th.accent);
      text(ctx, `SECTOR ${levelIndex + 1}/${NUM_LEVELS}`, W / 2, 86, {
        color: th.gold, size: 9, align: "center",
      });
      text(ctx, levelDef.name, W / 2, 98, {
        color: "#ffffff", size: 20, align: "center",
      });
      text(ctx, levelDef.tagline, W / 2, 124, {
        color: th.accent, size: 8, align: "center",
      });
      if (Math.floor(introTimer * 4) % 2 === 0) {
        text(ctx, "GET READY", W / 2, 138, {
          color: th.gold, size: 8, align: "center",
        });
      }
    } else if (stagePhase === "wavegap") {
      rect(ctx, 92, 96, 136, 46, th.panel);
      rect(ctx, 92, 96, 136, 1, th.accent);
      rect(ctx, 92, 141, 136, 1, th.accent);
      text(ctx, "WAVE CLEAR", W / 2, 105, {
        color: th.gold, size: 14, align: "center",
      });
      text(ctx, `NEXT: WAVE ${pendingWaveIndex + 1}`, W / 2, 124, {
        color: th.accent, size: 8, align: "center",
      });
    } else if (stagePhase === "levelclear") {
      rect(ctx, 28, 78, 264, 82, th.panel);
      rect(ctx, 28, 78, 264, 1, th.accent);
      rect(ctx, 28, 159, 264, 1, th.accent);
      text(ctx, `SECTOR ${levelIndex + 1} CLEARED`, W / 2, 87, {
        color: th.gold, size: 16, align: "center",
      });
      text(ctx, levelDef.name, W / 2, 107, {
        color: "#ffffff", size: 11, align: "center",
      });
      text(ctx, `BONUS +${levelClearBonus}`, W / 2, 123, {
        color: th.accent, size: 10, align: "center",
      });
      text(ctx, levelDef.clearLine, W / 2, 140, {
        color: "#cfe6ff", size: 7, align: "center",
      });
    } else if (stagePhase === "combat" && bannerTimer > 0 && waveCfg && !waveCfg.boss) {
      const color = bannerTimer > 0.4 ? th.gold : "#8f7a3a";
      text(ctx, `WAVE ${waveIndex + 1}/${levelDef.waves.length}`, W / 2, 148, {
        color, size: 10, align: "center",
      });
    }
    if (bossBannerTimer > 0 && boss && boss.alive) {
      text(ctx, "QUEEN HIVE", W / 2, 112, {
        color: "#ff8fe0", size: 18, align: "center",
      });
    }
  };

  const drawWon = (ctx) => {
    rect(ctx, 0, 0, W, H, "rgba(4,6,18,0.78)");
    rect(ctx, 20, 22, 280, 196, "rgba(8,12,28,0.92)");
    rect(ctx, 20, 22, 280, 1, "#ffe27a");
    rect(ctx, 20, 217, 280, 1, "#ffe27a");
    text(ctx, "HIVE SILENCED", W / 2, 34, {
      color: "#ffe27a", size: 22, align: "center",
    });
    text(ctx, "ALL 3 SECTORS CLEARED", W / 2, 64, {
      color: "#b6ff8f", size: 9, align: "center",
    });
    text(ctx, "The Queen's Nest falls silent. The Hive", W / 2, 86, {
      color: "#e6f4ff", size: 9, align: "center",
    });
    text(ctx, "scatters into starlight, and the Outer Drift", W / 2, 100, {
      color: "#e6f4ff", size: 9, align: "center",
    });
    text(ctx, "breathes free. Stingwing Squadron turns home.", W / 2, 114, {
      color: "#e6f4ff", size: 9, align: "center",
    });
    text(ctx, `FINAL SCORE ${score}`, W / 2, 142, {
      color: "#ffe27a", size: 14, align: "center",
    });
    text(ctx, "STINGWING SQUADRON — MISSION COMPLETE", W / 2, 170, {
      color: "#9fe1ff", size: 8, align: "center",
    });
    drawStingwing(ctx, 160, 198, 1, 0, elapsed * 4, false, false);
  };

  const drawOver = (ctx) => {
    rect(ctx, 0, 0, W, H, "rgba(10,4,12,0.62)");
    rect(ctx, 34, 76, 252, 90, "rgba(12,8,22,0.9)");
    rect(ctx, 34, 76, 252, 1, "#ff6a7a");
    rect(ctx, 34, 165, 252, 1, "#ff6a7a");
    text(ctx, "STINGWING LOST", W / 2, 88, {
      color: "#ff8a9a", size: 18, align: "center",
    });
    const l1 = levelIndex === 2
      ? "The Queen's brood overwhelms the squadron."
      : "The Hive breaks the Stingwing line.";
    const l2 = levelIndex === 2
      ? "The Hive keeps its Nest — for now."
      : "The Outer Drift falls dark.";
    text(ctx, l1, W / 2, 114, { color: "#e6f4ff", size: 8, align: "center" });
    text(ctx, l2, W / 2, 127, { color: "#e6f4ff", size: 8, align: "center" });
    text(ctx, `SCORE ${score}  ·  SECTOR ${levelIndex + 1}/${NUM_LEVELS}`, W / 2, 146, {
      color: "#ffe27a", size: 8, align: "center",
    });
  };

  const drawLogoCentered = (ctx, str, y, scale, colors) => {
    const glyphW = 5 * scale;
    const gap = Math.floor(scale * 0.6);
    const spaceW = 2 * scale;
    let total = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === " ") total += spaceW;
      else total += glyphW + gap;
    }
    total -= gap;
    let cx = Math.round((W - total) / 2);
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === " ") {
        cx += spaceW;
        continue;
      }
      const g = LOGO_GLYPHS[ch];
      if (!g) {
        cx += glyphW + gap;
        continue;
      }
      for (let r = 0; r < g.length; r++) {
        const row = g[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] !== "1") continue;
          rect(ctx, cx + c * scale + 2, y + r * scale + 2, scale, scale, "#170e30");
          rect(ctx, cx + c * scale, y + r * scale, scale, scale, colors[Math.min(r, colors.length - 1)]);
        }
      }
      cx += glyphW + gap;
    }
  };

  const titleInsect = (kind, x, y, scale, phase) => ({
    kind,
    def: ENEMY_DEFS[kind],
    x,
    y,
    scale,
    phase,
    state: "formation",
    hp: 1,
    maxHp: 1,
    hitFlash: 0,
    shieldFlash: 0,
  });

  const drawTitle = (ctx) => {
    const th = LEVEL_DEFS[0].theme;
    drawBackground(ctx, 0, titleTime, true);

    // Hive moon silhouette behind the scene.
    const pulse = Math.floor(titleTime * 2) % 2 === 0;
    rect(ctx, 226, 86, 52, 42, "#1a0c2e");
    rect(ctx, 222, 92, 60, 30, "#1a0c2e");
    rect(ctx, 232, 84, 40, 46, "#1a0c2e");
    rect(ctx, 232, 92, 14, 10, "#2c1448");
    rect(ctx, 258, 90, 12, 10, "#2c1448");
    rect(ctx, 244, 104, 16, 8, "#2c1448");
    rect(ctx, 236, 110, 12, 8, "#2c1448");
    rect(ctx, 260, 110, 12, 8, "#2c1448");
    const eyeCol = pulse ? "#ff6ad5" : "#c54bb0";
    rect(ctx, 238, 100, 28, 6, eyeCol);
    rect(ctx, 245, 97, 14, 12, "#1a0c2e");
    rect(ctx, 249, 98, 6, 10, eyeCol);
    rect(ctx, 250, 100, 2, 5, "#3a1240");

    // Tracer fire between ship and swarm.
    for (let i = 0; i < 4; i++) {
      const tx = 94 + i * 20;
      const ty = 86 + Math.round(Math.sin(titleTime * 8 + i) * 2);
      rect(ctx, tx, ty, 8, 2, "#ffe27a");
      rect(ctx, tx + 2, ty, 4, 1, "#ffffff");
    }

    // Stingwing hero ship.
    drawStingwing(ctx, 60, 108 + Math.round(Math.sin(titleTime * 2.2) * 2), 2, 0, titleTime * 4, false, false);

    // Swarm trio + scout.
    drawInsect(ctx, titleInsect("hornet", 190, 86 + Math.round(Math.sin(titleTime * 2.6) * 2), 2, 0.2), titleTime);
    drawInsect(ctx, titleInsect("beetle", 236, 108 + Math.round(Math.sin(titleTime * 2.2 + 1.4) * 2), 2, 1.1), titleTime);
    drawInsect(ctx, titleInsect("moth", 278, 84 + Math.round(Math.sin(titleTime * 2.4 + 2.5) * 2), 2, 2.0), titleTime);
    drawInsect(ctx, titleInsect("scout", 154, 122 + Math.round(Math.sin(titleTime * 3.1) * 2), 1, 0.7), titleTime);

    // Logo.
    drawLogoCentered(ctx, "STAR SWARM", 14, 4, ["#f4fdff", "#aef0ff", "#67cfff", "#8a8cff", "#d48cff"]);

    // Sparkles around the logo.
    const sparks = [[44, 18], [276, 20], [36, 34], [286, 34], [108, 10], [214, 10]];
    for (let i = 0; i < sparks.length; i++) {
      if (Math.sin(titleTime * 3 + i * 1.3) > 0.1) {
        const sx = sparks[i][0];
        const sy = sparks[i][1];
        rect(ctx, sx - 1, sy, 3, 1, "#ffe27a");
        rect(ctx, sx, sy - 1, 1, 3, "#ffe27a");
      }
    }

    text(ctx, "STINGWING SQUADRON vs THE HIVE", W / 2, 44, {
      color: "#ffe27a", size: 9, align: "center",
    });
    rect(ctx, 70, 56, 180, 1, "#2a4370");

    // Story and controls.
    text(ctx, "The Hive has swallowed the Outer Drift. Three sectors", W / 2, 146, {
      color: "#cfe6ff", size: 8, align: "center",
    });
    text(ctx, "stand between Stingwing Squadron and the Queen's Nest.", W / 2, 158, {
      color: "#cfe6ff", size: 8, align: "center",
    });
    text(ctx, "D-PAD MOVE   ·   A FIRE", W / 2, 176, {
      color: "#9fe1ff", size: 10, align: "center",
    });
    text(ctx, "3 SECTORS · 6 POWER-UPS · 3 LIVES", W / 2, 192, {
      color: "#7fa2c8", size: 8, align: "center",
    });

    // Blinking prompt.
    const blink = Math.floor(titleTime * 2) % 2 === 0;
    text(ctx, "PRESS A / START", W / 2, 216, {
      color: blink ? "#ffe27a" : "#8f7a3a", size: 13, align: "center",
    });
    text(ctx, "STAR SWARM", 8, H - 12, { color: "#415a80", size: 7, align: "left" });
  };

  const render = (ctx) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    drawBackground(ctx, levelIndex, elapsed, false);

    if (boss && boss.alive) drawQueen(ctx, boss, elapsed);
    for (const e of enemies) {
      if (e.alive) drawInsect(ctx, e, elapsed);
    }

    // Player bullets.
    for (const b of pBullets) {
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      if (b.tone === "wing") {
        rect(ctx, bx - 1, by - 3, 2, 6, "#9dff8a");
        rect(ctx, bx - 1, by - 1, 2, 2, "#ffffff");
      } else {
        rect(ctx, bx - 1, by - 4, 2, 7, "#ffe27a");
        rect(ctx, bx - 1, by - 1, 2, 3, "#ffffff");
        rect(ctx, bx - 2, by - 2, 1, 3, "rgba(255,220,120,0.45)");
        rect(ctx, bx + 1, by - 2, 1, 3, "rgba(255,220,120,0.45)");
        if (b.tone === "twin") rect(ctx, bx - 2, by - 3, 4, 1, "#bff6ff");
      }
    }

    // Enemy bullets.
    for (const eb of eBullets) {
      const ex = Math.round(eb.x);
      const ey = Math.round(eb.y);
      const c = eb.tone === "orb" ? "#ff6ad5" : "#ff5a7a";
      const core = eb.tone === "orb" ? "#ffe6ff" : "#ffe1e8";
      rect(ctx, ex - 2, ey - 2, 4, 4, c);
      rect(ctx, ex - 1, ey - 3, 2, 6, c);
      rect(ctx, ex - 3, ey - 1, 6, 2, c);
      rect(ctx, ex - 1, ey - 1, 2, 2, core);
    }

    drawPickups(ctx);
    drawPlayer(ctx);

    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }
    for (const f of floaters) {
      text(ctx, f.label, Math.round(f.x), Math.round(f.y), {
        color: f.color,
        size: 8,
        align: "center",
      });
    }

    if (state === "won") {
      drawWon(ctx);
      return;
    }
    if (state === "over") {
      drawOver(ctx);
      return;
    }

    drawHUD(ctx);
    drawBanners(ctx);

    if (slowTimer > 0) {
      const col = Math.floor(elapsed * 8) % 2 === 0 ? "#d39bff" : "#8a5ac8";
      rect(ctx, 4, 170, 8, 1, col);
      rect(ctx, W - 12, 170, 8, 1, col);
      rect(ctx, 4, 236, 8, 1, col);
      rect(ctx, W - 12, 236, 8, 1, col);
    }
    if (invuln > 0 && state === "playing") {
      const a = Math.floor(elapsed * 10) % 2 === 0;
      if (a) {
        rect(ctx, 0, 18, W, 1, "#4f9fd8");
        rect(ctx, 0, 239, W, 1, "#4f9fd8");
      }
    }
  };

  const getState = () => {
    let label = "";
    if (state === "title") {
      label = "STINGWING SQUADRON";
    } else if (state === "playing") {
      if (stagePhase === "intro") {
        label = `SECTOR ${levelIndex + 1}/${NUM_LEVELS}`;
      } else if (waveCfg && waveCfg.boss) {
        label = `QUEEN STAGE ${bossStage}`;
      } else {
        const total = levelDef.waves.length;
        label = `SECTOR ${levelIndex + 1} · WAVE ${Math.min(waveIndex + 1, total)}/${total}`;
      }
    } else if (state === "won") {
      label = "HIVE SILENCED";
    } else {
      label = "STINGWING LOST";
    }
    return {
      state,
      score,
      level: levelIndex + 1,
      levels: NUM_LEVELS,
      lives,
      time: Math.round(totalTime),
      label,
      message: message || "",
    };
  };

  reset(seed);

  return { reset, startRun, update, render, getState };
}
