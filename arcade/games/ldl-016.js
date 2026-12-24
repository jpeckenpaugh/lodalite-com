// LDL-016 Frontier Patrol — Wave 2 expansion
// Ranger Vega answers distress beacons across the Cinder Frontier.
// Three sectors: Dust Basin, Canyon Relay, and Night Ridge (Warden boss).
// Controls: D-pad fly/aim, A fire, B flip.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { drawPixelArt } from "../engine/draw.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const WORLD_W = 640;
const MAX_FUEL = 100;
const TOTAL_LEVELS = 3;
const PAD_X = 60;
const CEILING = 30;
const SHIP_RADIUS = 7;
const BOSS_HULL_SCORE = 1500;
const BOSS_CORE_SCORE = 300;

const EFFECT_DURATIONS = {
  rapid: 13,
  shield: 20,
  double: 14,
};

const PICKUP_COLORS = {
  rapid: { body: "#5a3b1e", edge: "#ffcf5a", icon: "#ffe27a", glyph: "R" },
  fuel: { body: "#1e4a36", edge: "#69f0ae", icon: "#c9ffe0", glyph: "F" },
  shield: { body: "#1c3a5a", edge: "#6bd5ff", icon: "#d4f4ff", glyph: "S" },
  repair: { body: "#5a2438", edge: "#ff8fb0", icon: "#ffe0ea", glyph: "+" },
  double: { body: "#3b2a5a", edge: "#c7a6ff", icon: "#efe4ff", glyph: "2" },
};

const TITLE_BADGE = [
  "................",
  "......gggg......",
  "....ggyyyygg....",
  "...gyywwwwyyg...",
  "..gyywwrrwwyyg..",
  "..gyywrrrrwyyg..",
  ".gyywrrrrrrwyyg.",
  ".gywrrryyrrrwyg.",
  ".gywrryyyyrrwyg.",
  ".gywrryyyyrrwyg.",
  ".gywrrryyrrrwyg.",
  "..gyywrrrrwyyg..",
  "..gyywwrrwwyyg..",
  "...gyywwwwyyg...",
  "....ggyyyygg....",
  "......gggg......",
];

const TITLE_BADGE_PALETTE = {
  g: "#ffcf5a",
  y: "#ffe27a",
  w: "#fff4d0",
  r: "#ff5a4d",
};

const LEVELS = [
  {
    name: "DUST BASIN",
    short: "DUST",
    sector: "SECTOR 1 / 3",
    tagline: "DUNE SURVEY CORRIDOR",
    intro: [
      "Three survey teams are stranded in the dunes.",
      "Recover them and return to the landing pad.",
    ],
    theme: "dust",
    sky: ["#1b1230", "#341a42", "#5c2848", "#8f3f4b", "#c4654c", "#e8985a"],
    accent: "#ffcf5a",
    banner: "#ffe27a",
    fuelRate: 1.25,
    explorers: [170, 336, 512],
    boss: false,
    storm: false,
    startingStorm: 0,
    enemies: [
      { kind: "drone", x: 250, baseY: 70, speed: 44, phase: 0.2 },
      { kind: "drone", x: 410, baseY: 96, speed: 52, phase: 1.7 },
      { kind: "drone", x: 560, baseY: 72, speed: 48, phase: 3.1 },
    ],
    pickups: [
      { type: "rapid", x: 110, height: 60 },
      { type: "fuel", x: 268, height: 66 },
      { type: "shield", x: 438, height: 60 },
    ],
    dropPool: ["fuel", "rapid"],
    obstacles: [],
    ground: {
      base: "#6b3f26",
      crust: "#d98a4a",
      hi: "#f4b86a",
      mid: "#95552f",
      deep: "#4a2a1c",
      strataA: "#7c482b",
      strataB: "#b06a3c",
      rock: "#5a3322",
      rockHi: "#e0a05c",
    },
  },
  {
    name: "CANYON RELAY",
    short: "CANYON",
    sector: "SECTOR 2 / 3",
    tagline: "RELAY CANYON",
    intro: [
      "Turrets and bombers guard the relay canyon.",
      "Thread the rock arches and bring four explorers home.",
    ],
    theme: "canyon",
    sky: ["#071d2a", "#0f3544", "#1a5560", "#2d7c7a", "#5aa890", "#a7cfa4"],
    accent: "#ffb56a",
    banner: "#ffe27a",
    fuelRate: 1.85,
    explorers: [176, 310, 448, 588],
    boss: false,
    storm: false,
    startingStorm: 0,
    enemies: [
      { kind: "drone", x: 230, baseY: 62, speed: 50, phase: 0.4 },
      { kind: "drone", x: 470, baseY: 88, speed: 56, phase: 2.2 },
      { kind: "turret", x: 118 },
      { kind: "turret", x: 372 },
      { kind: "bomber", x: 210, baseY: 56, speed: 58, phase: 0.8 },
      { kind: "bomber", x: 505, baseY: 64, speed: 64, phase: 2.6 },
    ],
    pickups: [
      { type: "rapid", x: 132, height: 70 },
      { type: "fuel", x: 280, height: 74 },
      { type: "repair", x: 366, height: 66 },
      { type: "double", x: 442, height: 60 },
    ],
    dropPool: ["fuel", "rapid", "double", "repair"],
    obstacles: [
      { kind: "spire", x: 92, w: 22, h: 72 },
      { kind: "spire", x: 246, w: 22, h: 84 },
      { kind: "spire", x: 410, w: 24, h: 80 },
      { kind: "spire", x: 544, w: 22, h: 74 },
      { kind: "hang", x: 180, w: 34, top: 26, h: 40 },
      { kind: "hang", x: 334, w: 38, top: 26, h: 46 },
      { kind: "hang", x: 486, w: 32, top: 26, h: 40 },
    ],
    ground: {
      base: "#5a2a26",
      crust: "#d9773f",
      hi: "#ffb56a",
      mid: "#9a4b2e",
      deep: "#3a1c1c",
      strataA: "#7a3528",
      strataB: "#c05f35",
      rock: "#4b2424",
      rockHi: "#f29a58",
    },
  },
  {
    name: "NIGHT RIDGE",
    short: "NIGHT",
    sector: "SECTOR 3 / 3",
    tagline: "STORM RIDGE  //  WARDEN MOTHERSHIP",
    intro: [
      "The Warden mothership hunts the storm ridge.",
      "Rescue four explorers, break its glowing cores, and get clear.",
    ],
    theme: "night",
    sky: ["#05070f", "#080d1e", "#0f1834", "#17244a", "#223466", "#334a7e"],
    accent: "#8fd8ff",
    banner: "#ffe27a",
    fuelRate: 1.75,
    explorers: [148, 294, 436, 566],
    boss: true,
    storm: true,
    startingStorm: 3.4,
    enemies: [
      { kind: "drone", x: 220, baseY: 62, speed: 52, phase: 0.5 },
      { kind: "drone", x: 480, baseY: 88, speed: 58, phase: 2.0 },
      { kind: "saucer", x: 300, baseY: 78, speed: 46, phase: 1.0 },
      { kind: "saucer", x: 560, baseY: 66, speed: 50, phase: 2.9 },
      { kind: "bomber", x: 380, baseY: 54, speed: 62, phase: 0.2 },
    ],
    pickups: [
      { type: "rapid", x: 100, height: 64 },
      { type: "fuel", x: 240, height: 74 },
      { type: "shield", x: 340, height: 62 },
      { type: "repair", x: 500, height: 66 },
      { type: "double", x: 596, height: 58 },
    ],
    dropPool: ["fuel", "rapid", "shield", "double", "repair"],
    obstacles: [],
    ground: {
      base: "#1e2142",
      crust: "#4a4e86",
      hi: "#8b8fd0",
      mid: "#2f3260",
      deep: "#12142c",
      strataA: "#3c3f72",
      strataB: "#5c60a0",
      rock: "#262a52",
      rockHi: "#7f86cc",
    },
  },
];

function wrapX(x) {
  return ((x % WORLD_W) + WORLD_W) % WORLD_W;
}

function wrapDelta(x) {
  let d = ((x % WORLD_W) + WORLD_W) % WORLD_W;
  if (d > WORLD_W / 2) d -= WORLD_W;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function groundYAt(levelNum, x) {
  const wx = wrapX(x);
  if (levelNum === 2) {
    return Math.round(196 + 11 * Math.sin(wx * 0.021 + 0.4) + 6 * Math.sin(wx * 0.059 + 0.8));
  }
  if (levelNum === 3) {
    return Math.round(194 + 13 * Math.sin(wx * 0.024 + 2.1) + 7 * Math.sin(wx * 0.068 + 0.3));
  }
  return Math.round(198 + 8 * Math.sin(wx * 0.016) + 5 * Math.sin(wx * 0.043 + 1.1));
}

function box(ctx, x, y, w, h, color) {
  if (!(w > 0) || !(h > 0)) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawText(ctx, str, x, y, color = "#fff", size = 8, align = "left", bold = true) {
  ctx.fillStyle = color;
  ctx.font = `${bold ? "bold " : ""}${size}px monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(String(str), Math.round(x), Math.round(y));
}

function drawPixelDisc(ctx, cx, cy, radius, color, innerColor = null) {
  const r = Math.round(radius);
  for (let dy = -r; dy <= r; dy += 2) {
    const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
    if (half <= 0) continue;
    box(ctx, cx - half, cy + dy, half * 2, 2, color);
    if (innerColor && Math.abs(dy) < r * 0.58) {
      const ih = Math.floor(half * 0.58);
      box(ctx, cx - ih, cy + dy, ih * 2, 2, innerColor);
    }
  }
}

function endingLines(bossDown) {
  if (bossDown) {
    return [
      "The Warden breaks apart over Night Ridge.",
      "Ranger Vega brings the last team home as dawn",
      "breaks across the Cinder Frontier.",
    ];
  }
  return [
    "Ranger Vega brings the last team home through the storm.",
    "The Warden retreats into the dark, and the Cinder",
    "Frontier beacons burn bright again.",
  ];
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    mode: "title",
    message: "",
    time: 0,
    titleTime: 0,
    runTime: 0,
    score: 0,
    lives: 3,
    fuel: MAX_FUEL,
    level: 1,
    rescued: 0,
    carried: -1,
    ship: { x: PAD_X, y: 120, vx: 0, vy: 0, facing: 1, invuln: 0, fireCd: 0, flipLock: 0, thrust: 0 },
    effects: { rapid: 0, shield: 0, double: 0 },
    explorers: [],
    enemies: [],
    bullets: [],
    enemyBullets: [],
    pickups: [],
    particles: [],
    obstacles: [],
    boss: null,
    bossKilled: false,
    introTimer: 0,
    clearTimer: 0,
    clearInfo: null,
    flash: 0,
    flashText: "",
    stormTimer: 0,
    lightning: null,
  };

  function createShip() {
    return {
      x: PAD_X,
      y: groundYAt(1, PAD_X) - 62,
      vx: 0,
      vy: 0,
      facing: 1,
      invuln: 1.4,
      fireCd: 0,
      flipLock: 0,
      thrust: 0,
    };
  }

  function setFlash(str, t = 1.0) {
    s.flashText = str;
    s.flash = t;
  }

  function addScore(points) {
    const mult = s.effects.double > 0 ? 2 : 1;
    const gained = Math.round(points * mult);
    s.score += gained;
    return gained;
  }

  function burst(x, y, color, count = 8, speed = 70) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const v = speed * (0.35 + s.rng.next() * 0.75);
      s.particles.push({
        x: wrapX(x),
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.35 + s.rng.next() * 0.35,
        maxLife: 0.7,
        color,
        size: s.rng.next() < 0.35 ? 2 : 1,
      });
    }
  }

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x = wrapX(p.x + p.vx * dt);
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function createEnemy(spec, idx = 0) {
    const kind = spec.kind;
    const hp = kind === "drone" ? 1 : 2;
    const base = {
      kind,
      x: wrapX(spec.x ?? 300),
      baseY: spec.baseY ?? 72,
      y: spec.baseY ?? 72,
      dir: spec.dir ?? (idx % 2 === 0 ? 1 : -1),
      speed: spec.speed ?? 48,
      phase: spec.phase ?? idx * 1.3,
      hp,
      maxHp: hp,
      alive: true,
      respawn: 0,
      hitFlash: 0,
      fireCd: 1.2 + (idx % 3) * 0.35,
      dropCd: 1.4 + (idx % 2) * 0.4,
    };
    if (kind === "turret") {
      base.x = wrapX(spec.x);
      base.dir = -1;
      base.speed = 0;
      base.fireCd = 1.4 + (idx % 2) * 0.5;
    }
    return base;
  }

  function createBoss() {
    return {
      x: 430,
      y: 72,
      dir: 1,
      hp: 100,
      maxHp: 100,
      dead: false,
      hitFlash: 0,
      fireCd: 1.3,
      spawnCd: 5.5,
      weak: [
        { dx: -21, dy: 3, hp: 15, maxHp: 15, alive: true, flash: 0 },
        { dx: 21, dy: 3, hp: 15, maxHp: 15, alive: true, flash: 0 },
      ],
    };
  }

  function setupLevel(levelNum, showIntro) {
    s.level = levelNum;
    const cfg = LEVELS[levelNum - 1];
    s.ship = createShip();
    s.ship.invuln = 1.6;
    s.explorers = cfg.explorers.map((x, i) => ({
      x,
      state: "waiting",
      phase: i * 1.9,
    }));
    s.rescued = 0;
    s.carried = -1;
    s.fuel = MAX_FUEL;
    s.effects = { rapid: 0, shield: 0, double: 0 };
    s.enemies = cfg.enemies.map((spec, i) => createEnemy(spec, i));
    s.bullets = [];
    s.enemyBullets = [];
    s.particles = [];
    s.obstacles = cfg.obstacles.map((o) => {
      if (o.kind === "hang") {
        return { kind: "hang", x: o.x, w: o.w, top: o.top, h: o.h };
      }
      const gy = groundYAt(levelNum, o.x);
      return { kind: "spire", x: o.x, w: o.w, top: gy - o.h, h: o.h };
    });
    s.pickups = cfg.pickups.map((p, idx) => {
      const baseY = groundYAt(levelNum, p.x) - p.height;
      return {
        type: p.type,
        x: p.x,
        baseY,
        y: baseY,
        phase: idx * 1.2,
        life: 0,
        taken: false,
      };
    });
    s.boss = cfg.boss ? createBoss() : null;
    s.bossKilled = false;
    s.introTimer = showIntro ? 1.9 : 0;
    s.clearTimer = 0;
    s.clearInfo = null;
    s.flash = 0;
    s.flashText = "";
    s.stormTimer = cfg.startingStorm;
    s.lightning = null;
  }

  function reset(newSeed = 1, options = {}) {
    s.seed = newSeed;
    s.rng = createRng(newSeed);
    s.mode = "title";
    s.message = "";
    s.time = 0;
    s.titleTime = 0;
    s.runTime = 0;
    s.score = 0;
    s.lives = 3;
    s.fuel = MAX_FUEL;
    s.level = 1;
    s.rescued = 0;
    s.carried = -1;
    s.bossKilled = false;
    setupLevel(1, false);
    s.score = 0;
    s.lives = 3;
    s.message = "";
    if (options && options.skipTitle === true) {
      s.mode = "playing";
      s.introTimer = 0;
    } else {
      s.mode = "title";
      s.introTimer = 0;
    }
  }

  function startRun() {
    s.rng = createRng(s.seed);
    s.mode = "playing";
    s.message = "";
    s.time = 0;
    s.runTime = 0;
    s.score = 0;
    s.lives = 3;
    s.bossKilled = false;
    setupLevel(1, true);
    s.mode = "playing";
    s.flash = 0;
    s.flashText = "";
  }

  function gameOver(msg) {
    if (s.mode !== "playing") return;
    s.mode = "over";
    s.message = msg;
  }

  function win() {
    if (s.mode !== "playing") return;
    s.mode = "won";
    s.clearTimer = 0;
    s.clearInfo = null;
    s.message = endingLines(s.boss ? s.bossKilled : true).join(" ");
  }

  function damagePlayer() {
    if (s.mode !== "playing" || s.ship.invuln > 0 || s.introTimer > 0 || s.clearTimer > 0) return;
    const ship = s.ship;
    if (s.effects.shield > 0) {
      s.effects.shield = 0;
      ship.invuln = 1.35;
      burst(ship.x, ship.y, "#6bd5ff", 16, 95);
      burst(ship.x, ship.y, "#ffffff", 8, 65);
      setFlash("SHIELD ABSORBED", 0.9);
      return;
    }
    burst(ship.x, ship.y, "#ffb347", 14, 105);
    burst(ship.x, ship.y, "#ff5a4d", 8, 80);
    if (s.carried >= 0) {
      const ex = s.explorers[s.carried];
      if (ex) ex.state = "waiting";
      s.carried = -1;
    }
    s.lives -= 1;
    s.score = Math.max(0, s.score - 25);
    ship.x = PAD_X;
    ship.y = groundYAt(s.level, PAD_X) - 62;
    ship.vx = 0;
    ship.vy = 0;
    ship.facing = 1;
    ship.invuln = 2.1;
    ship.fireCd = 0.2;
    ship.flipLock = 0;
    setFlash("SHIP HIT!", 1.2);
    if (s.lives <= 0) {
      s.lives = 0;
      gameOver("SHIP LOST");
    }
  }

  function finishLevel() {
    const clearBonus = 500 * s.level;
    addScore(clearBonus);
    if (s.level >= TOTAL_LEVELS) {
      addScore(Math.floor(Math.max(0, s.fuel)) * 5);
      win();
      return;
    }
    const cfg = LEVELS[s.level - 1];
    s.clearTimer = 2.2;
    s.clearInfo = {
      name: cfg.name,
      bonus: clearBonus,
      nextName: LEVELS[s.level].name,
    };
    s.flash = 0;
    s.flashText = "";
  }

  function obstacleAt(x, y, pad = 0) {
    for (const o of s.obstacles) {
      if (Math.abs(wrapDelta(x - o.x)) <= o.w / 2 + pad && y >= o.top - pad && y <= o.top + o.h + pad) {
        return o;
      }
    }
    return null;
  }

  function spawnDrop(x, y, yRange = 0) {
    const cfg = LEVELS[s.level - 1];
    if (!cfg.dropPool || cfg.dropPool.length === 0) return;
    if (s.pickups.length >= 9) return;
    const type = s.rng.pick(cfg.dropPool);
    const py = Math.max(34, Math.min(170, y + (s.rng.next() - 0.5) * yRange));
    s.pickups.push({
      type,
      x: wrapX(x + (s.rng.next() - 0.5) * 18),
      baseY: py,
      y: py,
      phase: s.rng.next() * 6,
      life: 13,
      taken: false,
    });
  }

  function damageEnemy(e, dmg = 1) {
    if (!e.alive) return;
    e.hp -= dmg;
    e.hitFlash = 0.12;
    if (e.hp > 0) return;
    e.alive = false;
    e.hp = 0;
    e.hitFlash = 0;
    if (e.kind === "turret") {
      e.respawn = 0;
    } else {
      e.respawn = 5.6 + s.rng.next() * 2.4;
    }
    const points = e.kind === "drone" ? 150 : e.kind === "saucer" ? 250 : e.kind === "bomber" ? 220 : 200;
    const gained = addScore(points);
    const eY = e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y;
    const color = e.kind === "turret" ? "#ffb56a" : e.kind === "saucer" ? "#9fd4ff" : e.kind === "bomber" ? "#ff8a5a" : "#d94c7a";
    burst(e.x, eY, color, 10, 95);
    burst(e.x, eY, "#ffdd55", 6, 70);
    const label = e.kind === "saucer" ? "SAUCER DOWN" : e.kind === "bomber" ? "BOMBER DOWN" : e.kind === "turret" ? "TURRET DOWN" : "DRONE DOWN";
    setFlash(`${label} +${gained}`, 0.85);
    if (s.rng.chance(e.kind === "turret" ? 0.6 : 0.24)) {
      spawnDrop(e.x, eY, 22);
    }
  }

  function killBoss() {
    const boss = s.boss;
    if (!boss || boss.dead) return;
    boss.dead = true;
    boss.hp = 0;
    s.bossKilled = true;
    for (const w of boss.weak) w.alive = false;
    const gained = addScore(BOSS_HULL_SCORE);
    burst(boss.x, boss.y, "#ffdd55", 24, 125);
    burst(boss.x, boss.y, "#ff6b8a", 20, 100);
    burst(boss.x, boss.y, "#8fd8ff", 14, 85);
    setFlash(`WARDEN DOWN +${gained}`, 1.6);
  }

  function hitBoss(b) {
    const boss = s.boss;
    if (!boss || boss.dead) return false;
    for (const w of boss.weak) {
      if (!w.alive) continue;
      if (Math.abs(wrapDelta(b.x - (boss.x + w.dx))) < 8 && Math.abs(b.y - (boss.y + w.dy)) < 8) {
        w.hp -= 3;
        w.flash = 0.14;
        boss.hitFlash = 0.1;
        boss.hp = Math.max(0, boss.hp - 4);
        burst(boss.x + w.dx, boss.y + w.dy, "#ff6b8a", 4, 45);
        if (w.hp <= 0) {
          w.alive = false;
          w.hp = 0;
          const gained = addScore(BOSS_CORE_SCORE);
          burst(boss.x + w.dx, boss.y + w.dy, "#ffdd55", 12, 90);
          setFlash(`WARDEN CORE DOWN +${gained}`, 1.0);
        }
        if (boss.hp <= 0) killBoss();
        return true;
      }
    }
    if (Math.abs(wrapDelta(b.x - boss.x)) < 27 && Math.abs(b.y - boss.y) < 11) {
      boss.hp = Math.max(0, boss.hp - 1);
      boss.hitFlash = 0.08;
      burst(b.x, b.y, "#ffdd55", 3, 40);
      if (boss.hp <= 0) killBoss();
      return true;
    }
    return false;
  }

  function fireAimed(x, y, speed, kind = "orb", gravity = 0, life = 3.3) {
    const ship = s.ship;
    const dx = wrapDelta(ship.x - x);
    const dy = ship.y - y;
    const dist = Math.hypot(dx, dy) || 1;
    s.enemyBullets.push({
      x: wrapX(x),
      y,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      gravity,
      kind,
      life,
      dead: false,
    });
  }

  function updateEnemyBullets(dt) {
    const ship = s.ship;
    for (const b of s.enemyBullets) {
      if (b.dead) continue;
      b.life -= dt;
      b.vy += (b.gravity || 0) * dt;
      b.x = wrapX(b.x + b.vx * dt);
      b.y += b.vy * dt;
      if (b.life <= 0 || b.y > H + 12 || b.y < -30) {
        b.dead = true;
        continue;
      }
      if (b.kind === "bomb") {
        const gy = groundYAt(s.level, b.x);
        if (b.y >= gy - 3) {
          b.dead = true;
          burst(b.x, gy - 4, "#ff8a5a", 12, 85);
          burst(b.x, gy - 4, "#ffdd55", 6, 60);
          if (Math.abs(wrapDelta(ship.x - b.x)) < 24 && ship.y > gy - 46 && ship.invuln <= 0) {
            damagePlayer();
            if (s.mode !== "playing") return;
          }
          continue;
        }
      }
      if (obstacleAt(b.x, b.y, 0)) {
        b.dead = true;
        burst(b.x, b.y, "#ffcf5a", 3, 38);
        continue;
      }
      if (Math.abs(wrapDelta(ship.x - b.x)) < SHIP_RADIUS + 1 && Math.abs(ship.y - b.y) < SHIP_RADIUS + 1) {
        b.dead = true;
        if (ship.invuln <= 0) {
          burst(b.x, b.y, b.kind === "bomb" ? "#ff8a5a" : "#ff6b8a", 8, 65);
          damagePlayer();
          if (s.mode !== "playing") return;
        }
      }
    }
    s.enemyBullets = s.enemyBullets.filter((b) => !b.dead);
  }

  function respawnEnemy(e) {
    e.alive = true;
    e.hp = e.maxHp;
    e.hitFlash = 0;
    e.x = wrapX(s.ship.x + (s.rng.next() < 0.5 ? 1 : -1) * (190 + s.rng.next() * 90));
    e.baseY = 54 + s.rng.next() * 86;
    e.y = e.baseY;
    e.dir = s.rng.next() < 0.5 ? 1 : -1;
    const baseSpeed = e.kind === "drone" ? 46 : e.kind === "saucer" ? 44 : 58;
    e.speed = baseSpeed + s.rng.next() * 12;
    e.phase = s.rng.next() * 6;
    if (e.kind === "saucer") e.fireCd = 1.2 + s.rng.next() * 0.8;
    if (e.kind === "bomber") e.dropCd = 1.2 + s.rng.next() * 0.4;
  }

  function updateEnemies(dt, cfg) {
    const ship = s.ship;
    for (const e of s.enemies) {
      if (!e.alive) {
        if (e.kind !== "turret" && e.respawn > 0) {
          e.respawn -= dt;
          if (e.respawn <= 0) respawnEnemy(e);
        }
        continue;
      }
      e.hitFlash = Math.max(0, e.hitFlash - dt);

      if (e.kind === "drone") {
        e.x = wrapX(e.x + e.dir * e.speed * dt);
        e.y = e.baseY + Math.sin(s.time * 1.7 + e.phase) * 17;
        if (Math.abs(wrapDelta(ship.x - e.x)) < 13 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer();
          if (s.mode !== "playing") return;
          e.dir *= -1;
          e.x = wrapX(e.x + e.dir * 34);
        }
      } else if (e.kind === "saucer") {
        e.x = wrapX(e.x + e.dir * e.speed * dt);
        e.y = e.baseY + Math.sin(s.time * 1.25 + e.phase) * 11;
        e.fireCd -= dt;
        if (e.fireCd <= 0 && Math.abs(wrapDelta(ship.x - e.x)) < 250) {
          e.fireCd = 1.75 + s.rng.next() * 0.7;
          fireAimed(e.x, e.y + 7, 86, "orb");
        }
        if (Math.abs(wrapDelta(ship.x - e.x)) < 16 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer();
          if (s.mode !== "playing") return;
          e.dir *= -1;
        }
      } else if (e.kind === "bomber") {
        e.x = wrapX(e.x + e.dir * e.speed * dt);
        e.y = e.baseY + Math.sin(s.time * 0.9 + e.phase) * 7;
        e.dropCd -= dt;
        if (e.dropCd <= 0 && Math.abs(wrapDelta(ship.x - e.x)) < 195) {
          e.dropCd = 2.0 + s.rng.next() * 0.8;
          s.enemyBullets.push({
            x: e.x,
            y: e.y + 8,
            vx: e.dir * 8,
            vy: 30,
            gravity: 85,
            kind: "bomb",
            life: 5,
            dead: false,
          });
        }
        if (Math.abs(wrapDelta(ship.x - e.x)) < 17 && Math.abs(ship.y - e.y) < 10 && ship.invuln <= 0) {
          damagePlayer();
          if (s.mode !== "playing") return;
          e.dir *= -1;
        }
      } else if (e.kind === "turret") {
        const gy = groundYAt(s.level, e.x);
        e.y = gy - 10;
        const dxT = wrapDelta(ship.x - e.x);
        const dyT = ship.y - (gy - 11);
        e.barrel = Math.atan2(dyT, dxT);
        e.fireCd -= dt;
        if (e.fireCd <= 0 && Math.abs(dxT) < 245) {
          e.fireCd = 2.05 + s.rng.next() * 0.55;
          const dist = Math.hypot(dxT, dyT) || 1;
          const sp = 82;
          s.enemyBullets.push({
            x: e.x,
            y: gy - 12,
            vx: (dxT / dist) * sp,
            vy: (dyT / dist) * sp,
            gravity: 0,
            kind: "orb",
            life: 3.2,
            dead: false,
          });
        }
      }
    }
  }

  function updateBoss(dt) {
    const boss = s.boss;
    if (!boss || boss.dead) return;
    const ship = s.ship;
    boss.hitFlash = Math.max(0, boss.hitFlash - dt);
    for (const w of boss.weak) w.flash = Math.max(0, w.flash - dt);
    boss.x = wrapX(boss.x + boss.dir * 34 * dt);
    boss.y = 72 + Math.sin(s.time * 0.75) * 12;
    boss.fireCd -= dt;
    if (boss.fireCd <= 0) {
      boss.fireCd = 1.5 + s.rng.next() * 0.35;
      const bx = boss.x;
      const by = boss.y + 10;
      const base = Math.atan2(ship.y - by, wrapDelta(ship.x - bx));
      for (const off of [-0.24, 0, 0.24]) {
        const a = base + off;
        s.enemyBullets.push({
          x: bx,
          y: by,
          vx: Math.cos(a) * 84,
          vy: Math.sin(a) * 84,
          gravity: 0,
          kind: "orb",
          life: 3.4,
          dead: false,
        });
      }
    }
    boss.spawnCd -= dt;
    if (boss.spawnCd <= 0) {
      boss.spawnCd = 6.5 + s.rng.next() * 1.5;
      const active = s.enemies.filter((e) => e.alive && e.kind !== "turret").length;
      if (active < 6) {
        const kind = s.rng.chance(0.5) ? "drone" : "saucer";
        const e = createEnemy(
          {
            kind,
            x: wrapX(boss.x + (s.rng.next() - 0.5) * 50),
            baseY: 60 + s.rng.next() * 48,
            speed: 48 + s.rng.next() * 12,
            phase: s.rng.next() * 6,
          },
          s.enemies.length
        );
        s.enemies.push(e);
        burst(e.x, e.baseY, "#ff6b8a", 5, 45);
      }
    }
    if (
      Math.abs(wrapDelta(ship.x - boss.x)) < 29 &&
      Math.abs(ship.y - boss.y) < 14 &&
      ship.invuln <= 0
    ) {
      damagePlayer();
    }
  }

  function collectPickup(p) {
    p.taken = true;
    const ship = s.ship;
    let label = "";
    let color = "#ffdd55";
    switch (p.type) {
      case "rapid": {
        s.effects.rapid = EFFECT_DURATIONS.rapid;
        const gained = addScore(50);
        label = `RAPID BLASTERS +${gained}`;
        color = "#ffcf5a";
        break;
      }
      case "fuel": {
        s.fuel = Math.min(MAX_FUEL, s.fuel + 35);
        const gained = addScore(50);
        label = `FUEL CANISTER +${gained}`;
        color = "#69f0ae";
        break;
      }
      case "shield": {
        s.effects.shield = EFFECT_DURATIONS.shield;
        const gained = addScore(50);
        label = `SHIP SHIELD +${gained}`;
        color = "#6bd5ff";
        break;
      }
      case "repair": {
        if (s.lives < 3) {
          s.lives += 1;
          label = "HULL REPAIRED +1 LIFE";
        } else {
          const gained = addScore(300);
          s.fuel = Math.min(MAX_FUEL, s.fuel + 15);
          label = `FULL HULL +${gained}`;
        }
        color = "#ff8fb0";
        break;
      }
      case "double": {
        s.effects.double = EFFECT_DURATIONS.double;
        const gained = addScore(50);
        label = `SCORE X2 +${gained}`;
        color = "#c7a6ff";
        break;
      }
      default:
        label = "SUPPLY CRATE";
        break;
    }
    burst(p.x, p.y, color, 12, 75);
    burst(p.x, p.y, "#ffffff", 5, 55);
    burst(ship.x, ship.y, color, 4, 40);
    setFlash(label, 1.0);
  }

  function updateLightning(dt) {
    const cfg = LEVELS[s.level - 1];
    if (!cfg.storm) return;
    const ship = s.ship;
    if (!s.lightning) {
      s.stormTimer -= dt;
      if (s.stormTimer <= 0) {
        s.lightning = {
          x: Math.floor(s.rng.next() * WORLD_W),
          timer: 0.95,
          struck: false,
          strike: 0,
        };
        s.stormTimer = 4.2 + s.rng.next() * 2.2;
      }
      return;
    }
    const L = s.lightning;
    if (!L.struck) {
      L.timer -= dt;
      if (L.timer <= 0) {
        L.struck = true;
        L.strike = 0.3;
        const gy = groundYAt(s.level, L.x);
        burst(L.x, gy - 8, "#cfe6ff", 16, 110);
        burst(L.x, gy - 8, "#ffe27a", 8, 80);
        if (Math.abs(wrapDelta(ship.x - L.x)) < 15 && ship.invuln <= 0) {
          damagePlayer();
        }
      }
    } else {
      L.strike -= dt;
      if (L.strike <= 0) s.lightning = null;
    }
  }

  function updatePlaying(input, dt) {
    s.time += dt;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);

    if (s.clearTimer > 0) {
      s.clearTimer -= dt;
      updateParticles(dt);
      if (s.clearTimer <= 0 && s.mode === "playing") {
        setupLevel(s.level + 1, true);
      }
      return;
    }
    if (s.introTimer > 0) {
      s.introTimer = Math.max(0, s.introTimer - dt);
      updateParticles(dt);
      return;
    }

    const cfg = LEVELS[s.level - 1];
    const ship = s.ship;
    s.runTime += dt;
    s.fuel -= cfg.fuelRate * dt;

    for (const key of Object.keys(s.effects)) {
      if (s.effects[key] > 0) s.effects[key] = Math.max(0, s.effects[key] - dt);
    }
    ship.invuln = Math.max(0, ship.invuln - dt);
    ship.fireCd = Math.max(0, ship.fireCd - dt);
    ship.flipLock = Math.max(0, ship.flipLock - dt);

    const dx = typeof input?.axisX === "function" ? input.axisX() : 0;
    const dy = typeof input?.axisY === "function" ? input.axisY() : 0;
    const hitB = typeof input?.hit === "function" ? input.hit(BUTTON_BITS.B) : false;
    const fireHeld = typeof input?.down === "function" ? input.down(BUTTON_BITS.A) : false;
    const fireHit = typeof input?.hit === "function" ? input.hit(BUTTON_BITS.A) : false;
    const ax = clamp(Number(dx) || 0, -1, 1);
    const ay = clamp(Number(dy) || 0, -1, 1);

    // B flips facing and momentum for a fast turnaround.
    if (hitB) {
      ship.facing = -ship.facing;
      ship.vx = -ship.vx * 0.75;
      ship.flipLock = 0.16;
      ship.fireCd = Math.max(ship.fireCd, 0.05);
    }
    if (ax !== 0 && ship.flipLock <= 0) ship.facing = ax > 0 ? 1 : -1;

    const targetVx = ax * 134;
    const targetVy = ay * 94;
    const accelX = ax !== 0 ? 620 : 430;
    const accelY = ay !== 0 ? 620 : 460;
    if (ship.vx < targetVx) ship.vx = Math.min(targetVx, ship.vx + accelX * dt);
    else if (ship.vx > targetVx) ship.vx = Math.max(targetVx, ship.vx - accelX * dt);
    if (ship.vy < targetVy) ship.vy = Math.min(targetVy, ship.vy + accelY * dt);
    else if (ship.vy > targetVy) ship.vy = Math.max(targetVy, ship.vy - accelY * dt);

    ship.x = wrapX(ship.x + ship.vx * dt);
    const floor = groundYAt(s.level, ship.x) - 9;
    ship.y += ship.vy * dt;
    if (ship.y < CEILING) {
      ship.y = CEILING;
      ship.vy = Math.max(0, ship.vy);
    }
    if (ship.y > floor) {
      ship.y = floor;
      ship.vy = Math.min(0, ship.vy);
    }
    ship.thrust = ax !== 0 || ay !== 0 ? 1 : 0;

    if (obstacleAt(ship.x, ship.y, 6) && ship.invuln <= 0) {
      damagePlayer();
      if (s.mode !== "playing") return;
    }

    // Engine exhaust particles.
    if (ship.thrust && s.rng.chance(0.55)) {
      s.particles.push({
        x: wrapX(ship.x - ship.facing * 9),
        y: ship.y + (s.rng.next() - 0.5) * 3,
        vx: -ship.facing * (25 + s.rng.next() * 25),
        vy: ship.vy * 0.25 + (s.rng.next() - 0.5) * 16,
        life: 0.22,
        maxLife: 0.22,
        color: s.rng.chance(0.5) ? "#ffb347" : "#ff7a3d",
        size: 2,
      });
    }

    // Fire forward.
    if ((fireHeld || fireHit) && ship.fireCd <= 0) {
      ship.fireCd = s.effects.rapid > 0 ? 0.09 : 0.17;
      s.bullets.push({
        x: wrapX(ship.x + ship.facing * 13),
        y: ship.y,
        vx: ship.facing * (s.effects.rapid > 0 ? 340 : 315),
        life: 1.3,
        dead: false,
      });
    }

    // Player bullets.
    for (const b of s.bullets) {
      if (b.dead) continue;
      b.x = wrapX(b.x + b.vx * dt);
      b.life -= dt;
      if (b.life <= 0) {
        b.dead = true;
        continue;
      }
      if (s.obstacles.length > 0 && obstacleAt(b.x, b.y, 0)) {
        b.dead = true;
        burst(b.x, b.y, "#ffcf5a", 3, 36);
        continue;
      }
      if (s.boss && !s.boss.dead && hitBoss(b)) {
        b.dead = true;
        continue;
      }
      for (const e of s.enemies) {
        if (!e.alive) continue;
        const ey = e.kind === "turret" ? groundYAt(s.level, e.x) - 12 : e.y;
        const rx = e.kind === "turret" ? 9 : 11;
        const ry = e.kind === "turret" ? 12 : 9;
        if (Math.abs(wrapDelta(b.x - e.x)) < rx && Math.abs(b.y - ey) < ry) {
          b.dead = true;
          damageEnemy(e, 1);
          break;
        }
      }
    }
    s.bullets = s.bullets.filter((b) => !b.dead);

    // Enemies and hazards.
    updateEnemies(dt, cfg);
    if (s.mode !== "playing") return;
    updateBoss(dt);
    if (s.mode !== "playing") return;
    updateEnemyBullets(dt);
    if (s.mode !== "playing") return;
    updateLightning(dt);
    if (s.mode !== "playing") return;

    // Explorer pickup.
    if (s.carried < 0) {
      for (let i = 0; i < s.explorers.length; i++) {
        const ex = s.explorers[i];
        if (ex.state !== "waiting") continue;
        const gy = groundYAt(s.level, ex.x);
        const adx = Math.abs(wrapDelta(ship.x - ex.x));
        if (adx < 17 && ship.y > gy - 40 && ship.y < gy + 8) {
          ex.state = "carried";
          s.carried = i;
          const gained = addScore(100);
          setFlash(`EXPLORER ABOARD +${gained}`, 0.9);
          burst(ex.x, gy - 14, "#ffcf5a", 7, 50);
          break;
        }
      }
    }

    // Drop at landing pad.
    if (s.carried >= 0) {
      const padY = groundYAt(s.level, PAD_X);
      const adx = Math.abs(wrapDelta(ship.x - PAD_X));
      if (adx < 29 && ship.y > padY - 52 && ship.y < padY + 6) {
        const ex = s.explorers[s.carried];
        if (ex) ex.state = "rescued";
        s.carried = -1;
        s.rescued += 1;
        const gained = addScore(500);
        s.fuel = Math.min(MAX_FUEL, s.fuel + 15);
        burst(PAD_X, padY - 12, "#69f0ae", 12, 70);
        burst(PAD_X, padY - 12, "#ffffff", 5, 45);
        setFlash(`RESCUED! +${gained}`, 1.2);
        if (s.rescued >= s.explorers.length) {
          finishLevel();
          return;
        }
      }
    }

    // Pickups.
    for (const p of s.pickups) {
      if (p.taken) continue;
      p.y = p.baseY + Math.sin(s.time * 2.4 + p.phase) * 3;
      if (p.life > 0) {
        p.life -= dt;
        if (p.life <= 0) {
          p.taken = true;
          continue;
        }
      }
      if (Math.abs(wrapDelta(ship.x - p.x)) < 15 && Math.abs(ship.y - p.y) < 14) {
        collectPickup(p);
      }
    }
    s.pickups = s.pickups.filter((p) => !p.taken);

    updateParticles(dt);

    // Fuel check.
    if (s.fuel <= 0) {
      s.fuel = 0;
      gameOver("OUT OF FUEL");
    }
  }

  function update(input, dt) {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (s.mode === "title") {
      s.titleTime += d;
      s.time += d;
      return;
    }
    if (s.mode !== "playing") return;
    updatePlaying(input || {}, d);
  }

  // -------------------------------------------------------------------------
  // Rendering helpers
  // -------------------------------------------------------------------------

  function drawShipSprite(ctx, sx, sy, facing, thrusting) {
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    ctx.scale(facing, 1);
    // shadow/underside
    box(ctx, -10, 2, 21, 4, "#31465c");
    // hull
    box(ctx, -8, -4, 15, 8, "#d9e6f2");
    box(ctx, -8, 2, 15, 2, "#9fb4c7");
    // nose
    box(ctx, 6, -2, 5, 4, "#ff5a4d");
    box(ctx, 9, -1, 2, 2, "#ffcf5a");
    // cockpit
    box(ctx, -2, -5, 4, 3, "#49c6e5");
    // wings
    box(ctx, -5, -8, 8, 3, "#7c95ab");
    box(ctx, -5, 5, 8, 3, "#7c95ab");
    // tail
    box(ctx, -10, -6, 3, 5, "#ffb347");
    box(ctx, -11, -2, 3, 4, "#ffb347");
    if (thrusting) {
      box(ctx, -14, -2, 3, 4, "#ff8a3d");
      box(ctx, -13, -1, 2, 2, "#ffe27a");
    }
    // detail light
    box(ctx, -6, -3, 2, 2, "#ffffff");
    ctx.restore();
  }

  function drawShip(ctx, sx, sy, facing, isCarried) {
    const thrusting = s.ship.thrust || s.mode === "won" || s.mode === "over";
    drawShipSprite(ctx, sx, sy, facing, thrusting);
    if (s.effects.shield > 0) {
      const pulse = Math.floor(s.time * 8) % 2 === 0;
      const c = pulse ? "#6bd5ff" : "#c9f2ff";
      box(ctx, sx - 16, sy - 9, 4, 4, c);
      box(ctx, sx + 12, sy - 9, 4, 4, c);
      box(ctx, sx - 18, sy - 3, 3, 6, c);
      box(ctx, sx + 15, sy - 3, 3, 6, c);
      box(ctx, sx - 13, sy + 9, 5, 3, c);
      box(ctx, sx + 8, sy + 9, 5, 3, c);
      box(ctx, sx - 5, sy - 13, 10, 2, c);
      box(ctx, sx - 5, sy + 11, 10, 2, c);
    }
    if (isCarried) {
      const wob = Math.round(Math.sin(s.time * 9) * 1.5);
      box(ctx, sx - 3, sy + 12 + wob, 7, 8, "#e8a23a");
      box(ctx, sx - 2, sy + 9 + wob, 5, 4, "#ffe0b0");
      box(ctx, sx - 4, sy + 13 + wob, 2, 5, "#d9e6f2");
    }
  }

  function drawExplorer(ctx, x, y, phase, state, time) {
    const wave = state === "waiting" ? Math.round(Math.sin(time * 5 + phase) * 1.5) : 0;
    // legs
    box(ctx, x - 4, y - 5, 2, 5, "#5b3a29");
    box(ctx, x + 2, y - 5, 2, 5, "#5b3a29");
    // body jumpsuit
    box(ctx, x - 5, y - 13, 10, 8, "#e8a23a");
    box(ctx, x - 5, y - 13, 10, 2, "#ffcf5a");
    // arms waving
    box(ctx, x - 8, y - 18 + wave, 3, 6, "#f4c27a");
    box(ctx, x + 5, y - 16 - wave, 3, 6, "#f4c27a");
    // head
    box(ctx, x - 3, y - 20, 6, 6, "#ffe0b0");
    // cap
    box(ctx, x - 4, y - 21, 8, 2, "#d94c4c");
    box(ctx, x - 4, y - 19, 2, 2, "#d94c4c");
    // signal beacon
    if (state === "waiting") {
      const blink = Math.floor(time * 4) % 2 === 0;
      box(ctx, x - 1, y - 30, 2, 4, blink ? "#ffdd55" : "#b58a2a");
      box(ctx, x - 3, y - 28, 6, 2, blink ? "#ffdd55" : "#b58a2a");
    }
  }

  function drawDrone(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    box(ctx, x - 10, y - 8, 20, 2, "#7a2a56");
    box(ctx, x - 9, y - 5, 18, 3, flash ? "#ffffff" : "#d94c7a");
    box(ctx, x - 7, y + 3, 14, 2, flash ? "#ffd0e0" : "#d94c7a");
    box(ctx, x - 5, y - 2, 10, 6, flash ? "#ffe8f0" : "#5a1f45");
    box(ctx, x - 2, y, 4, 2, Math.floor(t * 8) % 2 === 0 ? "#ffdd55" : "#ff7a3d");
    box(ctx, x - 1, y, 2, 2, "#ff5a4d");
    box(ctx, x + 5, y - 8, 1, 5, "#c66a97");
  }

  function drawSaucer(ctx, x, y, t, hitFlash) {
    const flash = hitFlash > 0;
    // glow / beam
    if (Math.floor(t * 6) % 3 !== 0) {
      box(ctx, x - 5, y + 8, 10, 2, "#3e7d8f");
      box(ctx, x - 3, y + 10, 6, 2, "#2d5c6c");
    }
    // dome
    box(ctx, x - 5, y - 9, 10, 5, flash ? "#ffffff" : "#9fd4ff");
    box(ctx, x - 3, y - 8, 4, 2, "#d4f4ff");
    // saucer rim
    box(ctx, x - 13, y - 4, 26, 3, flash ? "#ffffff" : "#9aa8c7");
    box(ctx, x - 15, y - 1, 30, 5, flash ? "#ffffff" : "#5c6a8a");
    box(ctx, x - 11, y + 4, 22, 2, flash ? "#ffd0e0" : "#d94c7a");
    // running lights
    const blink = Math.floor(t * 7) % 2 === 0;
    box(ctx, x - 11, y + 1, 4, 2, blink ? "#ffdd55" : "#ff7a3d");
    box(ctx, x + 7, y + 1, 4, 2, blink ? "#ff7a3d" : "#ffdd55");
    box(ctx, x - 1, y + 1, 2, 3, "#49c6e5");
  }

  function drawBomber(ctx, x, y, t, hitFlash, dropCd) {
    const flash = hitFlash > 0;
    // twin engines
    box(ctx, x - 16, y - 4, 7, 6, flash ? "#ffe8e0" : "#5a2a2a");
    box(ctx, x + 9, y - 4, 7, 6, flash ? "#ffe8e0" : "#5a2a2a");
    box(ctx, x - 18, y - 3, 3, 4, Math.floor(t * 12) % 2 === 0 ? "#ffb347" : "#ff7a3d");
    box(ctx, x + 15, y - 3, 3, 4, Math.floor(t * 12) % 2 === 0 ? "#ff7a3d" : "#ffb347");
    // wings
    box(ctx, x - 14, y - 1, 28, 3, flash ? "#ffffff" : "#a34a3a");
    // hull
    box(ctx, x - 9, y - 7, 18, 9, flash ? "#ffffff" : "#7a3b3b");
    box(ctx, x - 7, y - 9, 10, 3, flash ? "#ffe8e0" : "#9a4a44");
    // cockpit
    box(ctx, x + 1, y - 6, 4, 3, "#ffcf5a");
    // belly bay
    box(ctx, x - 2, y + 2, 6, 3, "#3a1c1c");
    if (dropCd < 0.45) {
      box(ctx, x, y + 5, 2, 3, "#ffdd55");
    }
  }

  function drawTurret(ctx, x, gy, barrel, t, hitFlash) {
    const flash = hitFlash > 0;
    // base
    box(ctx, x - 9, gy - 5, 18, 5, flash ? "#ffffff" : "#3a3038");
    box(ctx, x - 7, gy - 9, 14, 4, flash ? "#ffe8e0" : "#6a5a62");
    box(ctx, x - 5, gy - 12, 10, 3, flash ? "#ffffff" : "#ffcf5a");
    // barrel pixels aimed at the ship
    const bx = x;
    const by = gy - 11;
    const a = Number.isFinite(barrel) ? barrel : 0;
    for (let k = 3; k <= 14; k += 2) {
      const px = bx + Math.cos(a) * k;
      const py = by + Math.sin(a) * k;
      box(ctx, px - 1, py - 1, 3, 3, k > 11 ? (Math.floor(t * 6) % 2 === 0 ? "#ffe27a" : "#ff8a3d") : "#c96a4d");
    }
    box(ctx, x - 2, gy - 13, 4, 4, "#ff5a4d");
  }

  function drawBoss(ctx, boss, sx, sy) {
    const flash = boss.hitFlash > 0;
    const alive = !boss.dead;
    // engine glow
    box(ctx, sx - 26, sy + 11, 8, 3, Math.floor(s.time * 10) % 2 === 0 ? "#8fd8ff" : "#c7a6ff");
    box(ctx, sx + 18, sy + 11, 8, 3, Math.floor(s.time * 10) % 2 === 0 ? "#c7a6ff" : "#8fd8ff");
    // side pylons
    box(ctx, sx - 31, sy - 3, 12, 7, flash ? "#ffffff" : "#2b2450");
    box(ctx, sx + 19, sy - 3, 12, 7, flash ? "#ffffff" : "#2b2450");
    // hull
    box(ctx, sx - 24, sy - 7, 48, 14, flash ? "#ffffff" : "#3c3168");
    box(ctx, sx - 17, sy - 11, 34, 5, flash ? "#ffffff" : "#5a4a94");
    box(ctx, sx - 13, sy - 13, 26, 3, flash ? "#ffffff" : "#7a68b8");
    box(ctx, sx - 22, sy + 5, 44, 4, flash ? "#ffe8f0" : "#241c3e");
    // plating lights
    const blink = Math.floor(s.time * 5) % 2 === 0;
    box(ctx, sx - 15, sy - 4, 3, 2, blink ? "#8fd8ff" : "#3e5f9a");
    box(ctx, sx + 12, sy - 4, 3, 2, blink ? "#3e5f9a" : "#8fd8ff");
    // central eye
    box(ctx, sx - 4, sy - 6, 8, 8, "#241c3e");
    box(ctx, sx - 2, sy - 4, 4, 4, alive ? "#b78cff" : "#3a334f");
    box(ctx, sx - 1, sy - 3, 2, 2, alive ? "#ffe27a" : "#5a5370");
    // moteur / maw
    box(ctx, sx - 7, sy + 9, 14, 3, "#1a1430");
    if (alive) box(ctx, sx - 3, sy + 10, 6, 2, "#ff6b8a");
    // weak point pods
    for (const w of boss.weak) {
      const wx = sx + w.dx;
      const wy = sy + w.dy;
      const wf = w.flash > 0;
      if (w.alive) {
        const pulse = Math.floor(s.time * 8) % 2 === 0;
        box(ctx, wx - 6, wy - 5, 12, 11, "#241c3e");
        box(ctx, wx - 4, wy - 4, 8, 9, wf ? "#ffffff" : pulse ? "#ff6b8a" : "#ff9ab0");
        box(ctx, wx - 2, wy - 2, 4, 5, wf ? "#ffffff" : "#ffe27a");
        box(ctx, wx - 1, wy - 1, 2, 2, "#ffffff");
      } else {
        box(ctx, wx - 6, wy - 5, 12, 11, "#241c3e");
        box(ctx, wx - 4, wy - 4, 8, 9, "#3a334f");
        box(ctx, wx - 2, wy - 1, 4, 2, "#1a1430");
        box(ctx, wx - 1, wy - 4, 2, 8, "#1a1430");
      }
    }
    // antenna
    box(ctx, sx - 1, sy - 19, 2, 7, "#5a4a94");
    box(ctx, sx - 3, sy - 21, 6, 3, blink ? "#ffdd55" : "#ff6b8a");
  }

  function drawPickup(ctx, p, sx, sy) {
    if (p.life > 0 && p.life < 3 && Math.floor(s.time * 10) % 2 === 0) return;
    const info = PICKUP_COLORS[p.type] || PICKUP_COLORS.rapid;
    const pulse = Math.floor(s.time * 6) % 2 === 0;
    const bob = Math.round(sy);
    // floating marker and glow
    box(ctx, sx - 9, bob - 9, 18, 18, pulse ? info.edge : "#ffffff");
    box(ctx, sx - 8, bob - 8, 16, 16, info.body);
    box(ctx, sx - 6, bob - 6, 12, 12, "#0b1620");
    box(ctx, sx - 6, bob - 6, 12, 2, info.edge);
    box(ctx, sx - 8, bob - 6, 2, 12, info.body);
    box(ctx, sx + 6, bob - 6, 2, 12, info.body);
    drawText(ctx, info.glyph, sx, bob - 6, info.icon, 9, "center");
    // little thruster sparkle under crate
    box(ctx, sx - 1, bob + 11, 2, 3, pulse ? info.edge : info.body);
    box(ctx, sx - 4, bob + 14, 8, 1, info.body);
  }

  function drawTitleShip(ctx, t) {
    const shipX = 22 + ((t * 32) % 276);
    const shipY = 106 + Math.sin(t * 2.2) * 4;
    drawShipSprite(ctx, Math.round(shipX), Math.round(shipY), 1, true);
    if (Math.floor(t * 12) % 2 === 0) {
      box(ctx, shipX - 19, shipY - 3, 4, 4, "#ffb347");
      box(ctx, shipX - 16, shipY - 2, 2, 2, "#ffe27a");
    }
  }

  function drawBeaconTower(ctx, x, gy, t) {
    box(ctx, x - 10, gy - 16, 20, 16, "#2a2238");
    box(ctx, x - 8, gy - 26, 16, 10, "#3a3048");
    box(ctx, x - 3, gy - 44, 6, 18, "#4a3c5a");
    box(ctx, x - 6, gy - 49, 12, 5, "#5a4a6a");
    const pulse = Math.floor(t * 3) % 2 === 0;
    box(ctx, x - 4, gy - 43, 8, 4, pulse ? "#ffe27a" : "#ff9a4d");
    box(ctx, x + 5, gy - 42, 18, 2, pulse ? "#ffcf5a" : "#7a5a3a");
    box(ctx, x + 20, gy - 46, 12, 2, pulse ? "#ffcf5a" : "#7a5a3a");
    box(ctx, x + 30, gy - 50, 8, 2, pulse ? "#ffcf5a" : "#7a5a3a");
    box(ctx, x - 8, gy - 12, 4, 4, "#ffcf5a");
  }

  function renderTitle(ctx) {
    const t = s.titleTime;
    const bands = ["#0b1026", "#181638", "#352046", "#662e47", "#a34b49", "#d98452"];
    for (let i = 0; i < bands.length; i++) box(ctx, 0, i * 24, W, 25, bands[i]);

    // Stars.
    for (let i = 0; i < 32; i++) {
      const sx = (i * 97 + 13) % W;
      const sy = 4 + ((i * 37) % 62);
      if ((i + Math.floor(t * 1.5)) % 11 === 0) continue;
      box(ctx, sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, i % 3 === 0 ? "#ffe6b0" : "#b9c6e8");
    }
    // Setting sun over the frontier.
    drawPixelDisc(ctx, 242, 86, 31, "#ffd27a", "#ffe6a8");
    box(ctx, 206, 101, 72, 2, "#e8985a");
    box(ctx, 210, 106, 62, 2, "#d98452");

    // Distant mesas.
    for (let i = 0; i < 6; i++) {
      const mx = ((i * 74 + 8) % 360) - 24;
      const h = 16 + ((i * 7) % 14);
      box(ctx, mx, 144 - h, 58, h + 4, "#5a2a3e");
      box(ctx, mx + 10, 144 - h - 6, 32, 6, "#6e3548");
      box(ctx, mx + 10, 144 - h - 6, 32, 2, "#8a4554");
      box(ctx, mx + 18, 144 - h - 10, 12, 4, "#8a4554");
    }
    // Horizon strip.
    box(ctx, 0, 144, W, 16, "#3a2030");
    box(ctx, 0, 144, W, 2, "#b86543");
    box(ctx, 0, 146, W, 2, "#8a4a36");
    drawBeaconTower(ctx, 44, 146, t);
    drawTitleShip(ctx, t);

    // Title panel.
    box(ctx, 0, 158, W, 82, "#08121c");
    box(ctx, 0, 158, W, 2, "#31516b");
    box(ctx, 0, 238, W, 2, "#1c3246");

    // Badges and logo.
    drawPixelArt(ctx, TITLE_BADGE, TITLE_BADGE_PALETTE, 18, 16, 2);
    drawPixelArt(ctx, TITLE_BADGE, TITLE_BADGE_PALETTE, 270, 16, 2);
    drawText(ctx, "CINDER FRONTIER BEACON SERVICE", 160, 5, "#ffcf5a", 7, "center");
    drawText(ctx, "FRONTIER", 162, 15, "#6b2638", 23, "center");
    drawText(ctx, "FRONTIER", 160, 13, "#fff3d6", 23, "center");
    drawText(ctx, "PATROL", 162, 39, "#8a2f2a", 25, "center");
    drawText(ctx, "PATROL", 160, 37, "#ffcf5a", 25, "center");
    drawText(ctx, "RANGER VEGA  //  CINDER FRONTIER", 160, 70, "#ffe6b0", 8, "center");

    // Story.
    drawText(ctx, "Distress beacons flare across the Cinder Frontier.", 160, 163, "#dbe8f5", 8, "center");
    drawText(ctx, "Fly three sectors with Ranger Vega, recover stranded", 160, 174, "#dbe8f5", 8, "center");
    drawText(ctx, "explorers, and bring them home before fuel runs dry.", 160, 185, "#dbe8f5", 8, "center");
    box(ctx, 40, 197, 240, 1, "#2d465c");
    drawText(ctx, "D-PAD fly / aim    A fire    B flip", 160, 201, "#9fd4ff", 8, "center");
    drawText(ctx, "Crates: R Rapid  F Fuel  S Shield  + Repair  2 Double", 160, 213, "#ffcf5a", 7, "center");
    const blink = Math.floor(t * 2.5) % 2 === 0;
    drawText(ctx, "PRESS A / START", 160, 224, blink ? "#ffe27a" : "#c9a85a", 11, "center");
  }

  function drawSunOrMoon(ctx, cfg, camX) {
    if (cfg.theme === "dust") {
      const sx = 242 - ((camX * 0.05) % 18);
      drawPixelDisc(ctx, sx, 82, 28, "#ffd27a", "#ffe6a8");
      box(ctx, sx - 42, 94, 84, 2, "#e8985a");
      box(ctx, sx - 36, 99, 72, 2, "#c4654c");
    } else if (cfg.theme === "canyon") {
      drawPixelDisc(ctx, 56, 42, 18, "#fff0c8", "#fffbe8");
      for (let i = 0; i < 4; i++) {
        const cx = (((i * 118 + 40 - camX * 0.12 - s.time * (4 + i)) % 420) + 420) % 420 - 50;
        box(ctx, cx, 34 + i * 17, 52, 5, "#c7ead8");
        box(ctx, cx + 8, 30 + i * 17, 30, 4, "#e4f6e8");
      }
    } else {
      drawPixelDisc(ctx, 250, 40, 22, "#cbd8f2", "#eef3ff");
      box(ctx, 240, 32, 10, 5, "#aebcd8");
      box(ctx, 258, 48, 8, 5, "#aebcd8");
      // Storm clouds across the moon and ridge.
      for (let i = 0; i < 6; i++) {
        const cx = (((i * 103 - camX * 0.14 - s.time * (6 + (i % 3) * 3)) % 460) + 460) % 460 - 70;
        box(ctx, cx, 18 + (i % 3) * 14, 96, 9, "#162241");
        box(ctx, cx + 14, 12 + (i % 3) * 14, 58, 8, "#22305a");
        box(ctx, cx + 28, 8 + (i % 3) * 14, 26, 6, "#2c3d6c");
      }
      // Rain.
      for (let i = 0; i < 30; i++) {
        const rx = (((i * 43 + s.time * 115) % (W + 40)) + W + 40) % (W + 40) - 20;
        const ry = (i * 31 + s.time * 190) % 180;
        box(ctx, rx, ry, 1, 4, i % 3 === 0 ? "#6f8fc0" : "#3f5d80");
      }
    }
  }

  function drawParallax(ctx, cfg, camX) {
    if (cfg.theme === "dust") {
      // Far mesas.
      for (let i = 0; i < 6; i++) {
        const mx = ((((i * 146 - camX * 0.28) % 760) + 760) % 760) - 60;
        const mh = 30 + ((i * 19) % 22);
        const base = 176;
        box(ctx, mx, base - mh, 96, mh, "#5a2a44");
        box(ctx, mx + 14, base - mh - 12, 58, 12, "#6b334c");
        box(ctx, mx + 14, base - mh - 12, 36, 2, "#8a4556");
      }
      // Near mesas.
      for (let i = 0; i < 5; i++) {
        const mx = ((((i * 176 - camX * 0.45) % 900) + 900) % 900) - 90;
        const mh = 22 + ((i * 13) % 16);
        const base = 188;
        box(ctx, mx, base - mh, 112, mh + 10, "#3c1e34");
        box(ctx, mx + 18, base - mh - 8, 68, 8, "#4c263e");
        box(ctx, mx + 18, base - mh - 8, 48, 2, "#6a3348");
      }
      // Blowing dust motes.
      for (let i = 0; i < 22; i++) {
        const dx = ((((i * 67 - camX * 0.6 + s.time * (8 + (i % 5) * 2)) % W) + W) % W);
        const dy = 118 + ((i * 17) % 46);
        box(ctx, dx, dy, 2, 1, i % 2 === 0 ? "#f0b67a" : "#e8a66a");
      }
    } else if (cfg.theme === "canyon") {
      // Distant red buttes.
      for (let i = 0; i < 5; i++) {
        const mx = ((((i * 152 - camX * 0.25) % 780) + 780) % 780) - 60;
        const mh = 36 + ((i * 17) % 26);
        const base = 178;
        box(ctx, mx, base - mh, 90, mh, "#6a3540");
        box(ctx, mx + 16, base - mh - 9, 50, 9, "#7f4247");
        box(ctx, mx + 16, base - mh - 9, 32, 2, "#a45b52");
        box(ctx, mx + 28, base - mh - 15, 22, 6, "#7f4247");
      }
      // Near canyon walls + relay towers.
      for (let i = 0; i < 4; i++) {
        const mx = ((((i * 190 - camX * 0.42) % 880) + 880) % 880) - 90;
        const mh = 26 + ((i * 11) % 18);
        const base = 190;
        box(ctx, mx, base - mh, 104, mh + 10, "#40242f");
        box(ctx, mx + 14, base - mh - 7, 64, 7, "#54303a");
        box(ctx, mx + 14, base - mh - 7, 44, 2, "#7a4444");
      }
      const tx = wrapX(220 - camX * 0.4);
      if (tx < W + 20) {
        const ty = 106;
        box(ctx, tx, ty, 3, 44, "#c9d6d8");
        box(ctx, tx - 4, ty + 8, 11, 2, "#c9d6d8");
        box(ctx, tx - 8, ty + 18, 19, 2, "#9fb6ba");
        const blink = Math.floor(s.time * 3) % 2 === 0;
        box(ctx, tx - 2, ty - 4, 7, 5, blink ? "#ff5a4d" : "#7a2a2a");
        box(ctx, tx - 8, ty - 10, 19, 2, blink ? "#ffcf5a" : "#6a5230");
        box(ctx, tx - 14, ty - 16, 31, 2, blink ? "#ffcf5a" : "#6a5230");
      }
    } else {
      // Far jagged ridge.
      for (let sx = 0; sx <= W; sx += 8) {
        const h = Math.round(30 + 20 * Math.sin((sx + camX * 0.25) * 0.035 + 0.4) + 10 * Math.sin((sx + camX * 0.25) * 0.09));
        box(ctx, sx, 186 - h, 9, h + 10, "#131d3c");
      }
      // Near jagged ridge.
      for (let sx = 0; sx <= W; sx += 10) {
        const h = Math.round(20 + 16 * Math.sin((sx + camX * 0.48) * 0.05 + 1.8) + 7 * Math.sin((sx + camX * 0.48) * 0.13));
        box(ctx, sx, 192 - h, 11, h + 12, "#0b1228");
        if (sx % 40 === 10) box(ctx, sx + 2, 192 - h - 2, 4, 2, "#3d5a96");
      }
      // Distant beacons on the ridge.
      const bx = wrapX(310 - camX * 0.4);
      if (bx < W) {
        const blink = Math.floor(s.time * 4) % 2 === 0;
        box(ctx, bx, 142, 2, 20, "#7f8ab8");
        box(ctx, bx - 2, 138, 6, 5, blink ? "#8fd8ff" : "#2f477a");
      }
    }
  }

  function drawGround(ctx, cfg, camX) {
    const g = cfg.ground;
    for (let sx = 0; sx < W; sx += 4) {
      const gy = groundYAt(s.level, camX + sx);
      box(ctx, sx, gy, 5, H - gy, g.base);
      box(ctx, sx, gy + 2, 5, 2, g.mid);
      box(ctx, sx, gy, 5, 1, g.hi);
      box(ctx, sx, gy + 1, 5, 1, g.crust);
    }
    for (let i = 0; i < 26; i++) {
      const wx = i * 26 + 8;
      const sx = Math.round(wrapX(wx - camX));
      if (sx < -30 || sx > W + 30) continue;
      const gy = groundYAt(s.level, wx);
      box(ctx, sx, gy + 12 + (i % 3) * 5, 10, 2, i % 2 === 0 ? g.strataA : g.strataB);
      box(ctx, sx + 5, gy + 8, 3, 2, g.rockHi);
      if (cfg.theme === "night") {
        if (i % 3 === 0) {
          box(ctx, sx + 16, gy + 16, 3, 4, i % 2 === 0 ? "#6bd5ff" : "#b58cff");
          box(ctx, sx + 17, gy + 14, 1, 2, "#d4f4ff");
        }
        if (i % 4 === 1) {
          box(ctx, sx - 8, gy - 4, 3, 5, g.rock);
          box(ctx, sx - 7, gy - 6, 1, 2, g.rockHi);
        }
      } else if (cfg.theme === "dust") {
        if (i % 3 === 0) {
          box(ctx, sx + 14, gy - 5, 2, 5, "#4a2a1c");
          box(ctx, sx + 12, gy - 3, 2, 3, "#5a3322");
          box(ctx, sx + 16, gy - 4, 2, 4, "#5a3322");
        } else if (i % 4 === 1) {
          box(ctx, sx - 6, gy - 3, 5, 3, "#7c482b");
          box(ctx, sx - 4, gy - 4, 2, 1, "#d98a4a");
        }
      } else if (cfg.theme === "canyon") {
        if (i % 3 === 1) {
          box(ctx, sx + 16, gy - 7, 3, 7, g.rock);
          box(ctx, sx + 17, gy - 10, 1, 3, g.rockHi);
        }
        if (i % 5 === 2) {
          box(ctx, sx - 9, gy + 20, 8, 2, g.strataB);
        }
      }
    }
  }

  function drawPad(ctx, cfg, camX) {
    const sx = Math.round(wrapX(PAD_X - camX));
    if (sx < -50 || sx > W + 50) return;
    const padY = groundYAt(s.level, PAD_X);
    const accent = cfg.accent;
    // Outpost base + antenna left of the pad.
    box(ctx, sx - 42, padY - 17, 15, 17, "#31465c");
    box(ctx, sx - 43, padY - 19, 17, 4, "#5f7891");
    box(ctx, sx - 38, padY - 12, 6, 5, accent);
    box(ctx, sx - 36, padY - 31, 2, 12, "#8fa3b8");
    const blink = Math.floor(s.time * 4) % 2 === 0;
    box(ctx, sx - 38, padY - 34, 6, 4, blink ? accent : "#3b4d61");
    // Landing pad deck.
    box(ctx, sx - 28, padY - 5, 56, 7, "#3b4d61");
    box(ctx, sx - 26, padY - 6, 52, 3, "#8fa3b8");
    for (let k = -24; k <= 20; k += 10) box(ctx, sx + k, padY - 4, 5, 2, accent);
    // Beacon posts.
    box(ctx, sx - 28, padY - 16, 3, 12, "#7c95ab");
    box(ctx, sx + 25, padY - 16, 3, 12, "#7c95ab");
    box(ctx, sx - 29, padY - 20, 5, 4, blink ? "#69f0ae" : "#2f7a5a");
    box(ctx, sx + 24, padY - 20, 5, 4, blink ? "#2f7a5a" : "#69f0ae");
    // Flag showing sector number.
    box(ctx, sx + 16, padY - 28, 2, 22, "#d9e6f2");
    box(ctx, sx + 18, padY - 28, 12, 7, cfg.accent);
    drawText(ctx, String(s.level), sx + 24, padY - 27, "#08121c", 7, "center");
    // Pad label.
    drawText(ctx, "PAD", sx, padY - 15, "#cfe0ef", 7, "center");
  }

  function drawExplorers(ctx, camX) {
    for (const ex of s.explorers) {
      if (ex.state === "carried") continue;
      const sx = Math.round(wrapX(ex.x - camX));
      if (sx < -20 || sx > W + 20) continue;
      const gy = groundYAt(s.level, ex.x);
      if (ex.state === "rescued") {
        box(ctx, sx - 1, gy - 14, 2, 14, "#69f0ae");
        box(ctx, sx + 1, gy - 14, 8, 5, "#69f0ae");
        continue;
      }
      drawExplorer(ctx, sx, gy, ex.phase, ex.state, s.time);
    }
    // Off-screen waiting explorer indicators.
    for (const ex of s.explorers) {
      if (ex.state !== "waiting") continue;
      const d = wrapDelta(ex.x - s.ship.x);
      if (Math.abs(d) < 150) continue;
      const right = d > 0;
      const ax = right ? W - 12 : 6;
      const ay = 34;
      const blink = Math.floor(s.time * 5) % 2 === 0;
      const c = blink ? "#ffdd55" : "#b58a2a";
      if (right) {
        box(ctx, ax, ay, 2, 8, c);
        box(ctx, ax + 2, ay + 2, 2, 4, c);
        box(ctx, ax + 4, ay + 3, 2, 2, c);
      } else {
        box(ctx, ax + 4, ay, 2, 8, c);
        box(ctx, ax + 2, ay + 2, 2, 4, c);
        box(ctx, ax, ay + 3, 2, 2, c);
      }
    }
  }

  function drawObstacles(ctx, cfg, camX) {
    for (const o of s.obstacles) {
      const sx = Math.round(wrapX(o.x - camX));
      if (sx < -o.w - 20 || sx > W + o.w + 20) continue;
      const g = cfg.ground;
      if (o.kind === "spire") {
        const top = Math.round(o.top);
        const half = o.w / 2;
        box(ctx, sx - half, top + 6, o.w, o.h - 6, g.rock);
        box(ctx, sx - half + 3, top + 2, o.w - 6, 8, g.rock);
        box(ctx, sx - half + 6, top, o.w - 12, 4, g.rock);
        box(ctx, sx - half + 4, top + 1, o.w - 8, 2, g.rockHi);
        box(ctx, sx - half, top + 10, 3, o.h - 16, g.rockHi);
        for (let k = 0; k < 3; k++) {
          box(ctx, sx - half + 5 + (k % 2) * 4, top + 20 + k * 16, o.w - 10, 2, g.strataB);
        }
        box(ctx, sx - 2, top + 4, 4, 2, "#ffb56a");
      } else {
        const top = o.top;
        const bottom = top + o.h;
        const half = o.w / 2;
        box(ctx, sx - half, top, o.w, 8, g.rock);
        box(ctx, sx - half + 4, top + 8, o.w - 8, o.h - 14, g.rock);
        box(ctx, sx - half + 10, top + o.h - 6, o.w - 20, 6, g.rock);
        box(ctx, sx - half, top, o.w, 2, g.rockHi);
        box(ctx, sx - half + 2, top + 8, 2, o.h - 14, g.rockHi);
        for (let k = 1; k <= 2; k++) {
          box(ctx, sx - half + 6, top + k * 12 + 2, o.w - 12, 2, g.strataA);
        }
        box(ctx, sx - 2, bottom - 3, 4, 3, g.rockHi);
      }
    }
  }

  function drawPickups(ctx, camX) {
    for (const p of s.pickups) {
      if (p.taken) continue;
      const sx = Math.round(wrapX(p.x - camX));
      if (sx < -20 || sx > W + 20) continue;
      drawPickup(ctx, p, sx, p.y);
    }
  }

  function drawParticles(ctx, camX) {
    for (const p of s.particles) {
      const sx = Math.round(wrapX(p.x - camX));
      if (sx < -4 || sx > W + 4) continue;
      ctx.globalAlpha = Math.max(0.2, p.life / p.maxLife);
      box(ctx, sx, p.y, p.size, p.size, p.color);
    }
    ctx.globalAlpha = 1;
  }

  function drawBullets(ctx, camX) {
    for (const b of s.bullets) {
      const sx = Math.round(wrapX(b.x - camX));
      if (sx < -8 || sx > W + 8) continue;
      box(ctx, sx - 3, b.y - 1, 7, 2, s.effects.rapid > 0 ? "#ffcf5a" : "#ffdd55");
      box(ctx, sx - 1, b.y - 1, 3, 1, "#ffffff");
    }
  }

  function drawEnemies(ctx, camX) {
    for (const e of s.enemies) {
      if (!e.alive) continue;
      if (e.kind === "turret") {
        const sx = Math.round(wrapX(e.x - camX));
        if (sx < -24 || sx > W + 24) continue;
        const gy = groundYAt(s.level, e.x);
        drawTurret(ctx, sx, gy, e.barrel, s.time, e.hitFlash);
        continue;
      }
      const sx = Math.round(wrapX(e.x - camX));
      if (sx < -24 || sx > W + 24) continue;
      if (e.kind === "drone") {
        drawDrone(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      } else if (e.kind === "saucer") {
        drawSaucer(ctx, sx, Math.round(e.y), s.time, e.hitFlash);
      } else if (e.kind === "bomber") {
        drawBomber(ctx, sx, Math.round(e.y), s.time, e.hitFlash, e.dropCd);
      }
    }
  }

  function drawEnemyBullets(ctx, camX) {
    for (const b of s.enemyBullets) {
      const sx = Math.round(wrapX(b.x - camX));
      if (sx < -10 || sx > W + 10) continue;
      const sy = Math.round(b.y);
      if (b.kind === "bomb") {
        const blink = Math.floor(s.time * 10) % 2 === 0;
        box(ctx, sx - 3, sy - 4, 6, 8, "#2b2338");
        box(ctx, sx - 4, sy - 2, 8, 4, "#463a5a");
        box(ctx, sx - 2, sy - 5, 4, 2, "#6a5a7a");
        box(ctx, sx - 1, sy - 1, 2, 2, blink ? "#ff5a4d" : "#ffdd55");
        box(ctx, sx - 3, sy + 4, 2, 2, "#ff8a5a");
        box(ctx, sx + 1, sy + 4, 2, 2, "#ff8a5a");
      } else {
        const pulse = Math.floor(s.time * 12) % 2 === 0;
        box(ctx, sx - 4, sy - 2, 8, 4, "#ff6b8a");
        box(ctx, sx - 2, sy - 4, 4, 8, "#ff6b8a");
        box(ctx, sx - 2, sy - 2, 4, 4, pulse ? "#ffdd55" : "#ffffff");
        box(ctx, sx - 1, sy - 1, 2, 2, "#ffffff");
      }
    }
  }

  function drawLightning(ctx, camX) {
    const L = s.lightning;
    if (!L) return;
    const sx = Math.round(wrapX(L.x - camX));
    if (sx < -20 || sx > W + 20) return;
    const gy = groundYAt(s.level, L.x);
    if (!L.struck) {
      const blink = Math.floor(s.time * 12) % 2 === 0;
      const c = blink ? "#ffdd55" : "#ff8a3d";
      for (let y = 26; y < gy - 6; y += 12) box(ctx, sx, y, 2, 6, c);
      box(ctx, sx - 5, gy - 10, 12, 2, c);
      box(ctx, sx - 2, gy - 14, 6, 4, c);
      drawText(ctx, "!", sx, 26, c, 9, "center");
    } else {
      const top = 22;
      const steps = 10;
      let prevX = sx;
      let prevY = top;
      ctx.globalAlpha = 0.22;
      box(ctx, 0, 0, W, H, "#dff1ff");
      ctx.globalAlpha = 1;
      for (let i = 1; i <= steps; i++) {
        const ny = top + ((gy - top) * i) / steps;
        const nx = sx + (i === steps ? 0 : Math.round(Math.sin(i * 3.7 + L.x) * 7 * (1 - i / 14)));
        const minY = Math.min(prevY, ny);
        const maxY = Math.max(prevY, ny);
        box(ctx, nx - 1, minY, 3, maxY - minY + 1, "#e8f4ff");
        box(ctx, nx, minY, 1, maxY - minY + 1, "#ffffff");
        if (i === 4 || i === 7) {
          box(ctx, nx + 2, ny, 7, 2, "#bfe0ff");
          box(ctx, nx + 8, ny + 2, 5, 2, "#bfe0ff");
        }
        prevX = nx;
        prevY = ny;
      }
      box(ctx, sx - 12, gy - 6, 24, 3, "#e8f4ff");
      box(ctx, sx - 7, gy - 10, 14, 4, "#ffe27a");
    }
  }

  function drawHUD(ctx, cfg) {
    box(ctx, 0, 0, W, 22, "#08121c");
    box(ctx, 0, 22, W, 1, "#2d465c");

    // Fuel bar.
    box(ctx, 4, 6, 54, 10, "#8fa3b8");
    box(ctx, 5, 7, 52, 8, "#0b1620");
    const fuelFrac = clamp(s.fuel / MAX_FUEL, 0, 1);
    const fuelW = Math.round(52 * fuelFrac);
    const fuelColor = fuelFrac > 0.5 ? "#69f0ae" : fuelFrac > 0.22 ? "#ffdd55" : "#ff5a4d";
    box(ctx, 5, 7, fuelW, 8, fuelColor);
    drawText(ctx, "FUEL", 60, 8, "#cfe0ef", 7, "left");

    // Sector and rescue counts.
    drawText(ctx, `S${s.level}/${TOTAL_LEVELS}`, 85, 8, cfg.accent, 7, "left");
    drawText(ctx, `R${s.rescued}/${s.explorers.length}`, 107, 8, "#cfe0ef", 7, "left");

    // Lives.
    for (let i = 0; i < 3; i++) {
      const on = i < s.lives;
      box(ctx, 132 + i * 11, 9, 8, 4, on ? "#d9e6f2" : "#31465c");
      box(ctx, 139 + i * 11, 10, 2, 2, on ? "#ff5a4d" : "#31465c");
    }

    // Active bonus icons with remaining-time pips.
    const effects = [
      { key: "rapid", letter: "R", color: "#ffcf5a" },
      { key: "shield", letter: "S", color: "#6bd5ff" },
      { key: "double", letter: "2", color: "#c7a6ff" },
    ];
    effects.forEach((fx, i) => {
      const x = 168 + i * 15;
      const active = s.effects[fx.key] > 0;
      box(ctx, x, 5, 12, 12, active ? fx.color : "#1b2b3a");
      box(ctx, x + 1, 6, 10, 10, active ? "#0b1620" : "#12202e");
      drawText(ctx, fx.letter, x + 6, 6, active ? fx.color : "#31465c", 7, "center");
      if (active) {
        const frac = clamp(s.effects[fx.key] / (EFFECT_DURATIONS[fx.key] || 1), 0, 1);
        box(ctx, x, 18, 12, 2, "#12202e");
        box(ctx, x, 18, Math.round(12 * frac), 2, fx.color);
      }
    });

    // Score.
    drawText(ctx, String(Math.floor(s.score)).padStart(6, "0"), W - 4, 7, "#ffdd55", 9, "right");

    // Boss health bar.
    const boss = s.boss;
    let flashY = 28;
    if (boss && !boss.dead) {
      flashY = 42;
      box(ctx, 60, 26, 200, 12, "#08121c");
      box(ctx, 61, 27, 198, 10, "#241a32");
      const frac = clamp(boss.hp / boss.maxHp, 0, 1);
      box(ctx, 62, 28, Math.round(196 * frac), 8, frac > 0.35 ? "#ff6b8a" : "#ff5a4d");
      drawText(ctx, "WARDEN", 66, 29, "#ffe8f0", 7, "left");
      for (let i = 0; i < boss.weak.length; i++) {
        const w = boss.weak[i];
        box(ctx, 234 + i * 10, 29, 7, 6, w.alive ? "#ffdd55" : "#4a4260");
        box(ctx, 236 + i * 10, 31, 3, 2, w.alive ? "#ffffff" : "#2a2438");
      }
    }

    // Flash message.
    if (s.flash > 0) {
      const fw = Math.max(110, s.flashText.length * 6 + 18);
      ctx.globalAlpha = Math.min(1, s.flash * 2);
      box(ctx, 160 - fw / 2, flashY, fw, 15, "#08121c");
      box(ctx, 160 - fw / 2, flashY, fw, 1, "#31465c");
      drawText(ctx, s.flashText, 160, flashY + 4, "#ffe27a", 8, "center");
      ctx.globalAlpha = 1;
    }

    // Bottom hint.
    if (s.mode === "playing") {
      if (s.carried >= 0) {
        drawText(ctx, "RETURN TO LANDING PAD", 160, 229, "#ffcf5a", 8, "center");
      } else if (s.level === 3) {
        drawText(ctx, "RESCUE THE TEAM - BREAK THE WARDEN'S CORES", 160, 229, "#cfe0ef", 8, "center");
      } else {
        drawText(ctx, "FLY LOW NEAR EXPLORERS TO RESCUE", 160, 229, "#cfe0ef", 8, "center");
      }
    }
  }

  function drawIntroBanner(ctx, cfg) {
    ctx.globalAlpha = 0.88;
    box(ctx, 0, 76, W, 88, "#08121c");
    ctx.globalAlpha = 1;
    box(ctx, 0, 76, W, 2, cfg.accent);
    box(ctx, 0, 162, W, 2, cfg.accent);
    drawText(ctx, cfg.sector, 160, 84, cfg.accent, 8, "center");
    drawText(ctx, cfg.name, 160, 97, cfg.banner, 20, "center");
    drawText(ctx, cfg.tagline, 160, 121, "#cfe0ef", 7, "center");
    cfg.intro.forEach((line, i) => {
      drawText(ctx, line, 160, 133 + i * 11, "#dbe8f5", 8, "center");
    });
    const blink = Math.floor(s.time * 5) % 2 === 0;
    drawText(ctx, "GET READY", 160, 153, blink ? cfg.banner : "#8a744a", 7, "center");
  }

  function drawClearBanner(ctx) {
    const info = s.clearInfo;
    if (!info) return;
    const cfg = LEVELS[s.level - 1];
    ctx.globalAlpha = 0.9;
    box(ctx, 0, 80, W, 80, "#08121c");
    ctx.globalAlpha = 1;
    box(ctx, 0, 80, W, 2, cfg.accent);
    box(ctx, 0, 160, W, 2, cfg.accent);
    const blink = Math.floor(s.time * 5) % 2 === 0;
    drawText(ctx, "SECTOR CLEAR", 160, 89, cfg.banner, 18, "center");
    drawText(ctx, info.name, 160, 112, "#ffffff", 10, "center");
    drawText(ctx, `CLEAR BONUS +${info.bonus}`, 160, 127, "#ffdd55", 9, "center");
    drawText(ctx, `NEXT: ${info.nextName}`, 160, 143, blink ? "#9fd4ff" : "#587a9a", 8, "center");
  }

  function drawWinBanner(ctx) {
    const lines = endingLines(s.boss ? s.bossKilled : true);
    ctx.globalAlpha = 0.9;
    box(ctx, 0, 84, W, 88, "#08121c");
    ctx.globalAlpha = 1;
    box(ctx, 0, 84, W, 2, "#ffcf5a");
    box(ctx, 0, 170, W, 2, "#ffcf5a");
    drawText(ctx, "FRONTIER SECURED", 160, 92, "#ffe27a", 18, "center");
    if (s.bossKilled) {
      drawText(ctx, "WARDEN DOWN", 160, 112, "#ff8fb0", 8, "center");
    } else {
      drawText(ctx, "STORM CLEARED", 160, 112, "#8fd8ff", 8, "center");
    }
    lines.forEach((line, i) => {
      drawText(ctx, line, 160, 124 + i * 10, "#dbe8f5", 8, "center");
    });
    const blink = Math.floor(s.time * 4) % 2 === 0;
    drawText(ctx, "ALL SECTORS CLEAR", 160, 155, blink ? "#69f0ae" : "#3f8f6a", 8, "center");
  }

  function drawOverBanner(ctx) {
    ctx.globalAlpha = 0.9;
    box(ctx, 0, 96, W, 48, "#1b0b12");
    ctx.globalAlpha = 1;
    box(ctx, 0, 96, W, 2, "#ff5a4d");
    box(ctx, 0, 142, W, 2, "#ff5a4d");
    drawText(ctx, "RANGER DOWN", 160, 106, "#ff8a7a", 18, "center");
    drawText(ctx, s.message || "SHIP LOST", 160, 128, "#ffd6ce", 9, "center");
  }

  function render(ctx) {
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    if (s.mode === "title") {
      renderTitle(ctx);
      return;
    }
    const cfg = LEVELS[s.level - 1];
    const camX = wrapX(s.ship.x - 160);

    // Sky bands.
    const bands = cfg.sky;
    const bandH = Math.ceil(178 / bands.length);
    for (let i = 0; i < bands.length; i++) {
      box(ctx, 0, i * bandH, W, bandH + 1, bands[i]);
    }
    drawSunOrMoon(ctx, cfg, camX);
    drawParallax(ctx, cfg, camX);
    drawGround(ctx, cfg, camX);
    drawPad(ctx, cfg, camX);
    drawExplorers(ctx, camX);
    drawObstacles(ctx, cfg, camX);
    drawPickups(ctx, camX);
    drawLightning(ctx, camX);
    drawParticles(ctx, camX);
    drawBullets(ctx, camX);
    drawEnemies(ctx, camX);
    if (s.boss && !s.boss.dead) {
      const bsx = Math.round(wrapX(s.boss.x - camX));
      if (bsx > -48 && bsx < W + 48) {
        drawBoss(ctx, s.boss, bsx, Math.round(s.boss.y));
      }
    }
    drawEnemyBullets(ctx, camX);

    // Ship.
    const shipSX = Math.round(wrapX(s.ship.x - camX));
    const blink = s.ship.invuln > 0 && Math.floor(s.time * 16) % 2 === 0;
    if (!blink) drawShip(ctx, shipSX, Math.round(s.ship.y), s.ship.facing, s.carried >= 0);

    drawHUD(ctx, cfg);

    if (s.mode === "playing") {
      if (s.clearTimer > 0) drawClearBanner(ctx);
      else if (s.introTimer > 0) drawIntroBanner(ctx, cfg);
    } else if (s.mode === "won") {
      drawWinBanner(ctx);
    } else if (s.mode === "over") {
      drawOverBanner(ctx);
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    const cfg = LEVELS[Math.max(0, Math.min(TOTAL_LEVELS - 1, s.level - 1))];
    let label = "";
    if (s.mode === "title") label = "RANGER VEGA // CINDER FRONTIER";
    else if (s.mode === "won") label = "CINDER FRONTIER SECURED";
    else if (s.mode === "over") label = s.message || "RANGER DOWN";
    else label = `S${s.level}/${TOTAL_LEVELS} ${cfg.short} RESCUED ${s.rescued}/${s.explorers.length}`;
    const fuel = Math.max(0, Math.ceil(s.fuel));
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: s.level,
      levels: TOTAL_LEVELS,
      lives: s.lives,
      time: fuel,
      fuel,
      label,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, startRun, update, render, getState };
}
