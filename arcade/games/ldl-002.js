// LDL-002 Crystal Cascade - Lumina Caverns.
// D-pad Left/Right moves the lamplighter paddle, A launches or boosts the ball.
// Original crystal-breaker cartridge with a title screen, three themed caverns,
// crystal bonus pickups, armored clusters, icicle hazards, and a Prism Core.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const TOP = 28;
const SIDE = 8;
const PADDLE_Y = 214;
const BASE_PADDLE_W = 54;
const WIDE_PADDLE_W = 82;
const PADDLE_H = 8;
const PADDLE_SPEED = 235;
const BALL_R = 4;
const BOOST_MULT = 1.55;
const BOOST_TIME = 0.45;
const BOOST_COOLDOWN = 1.25;
const LEVEL_COUNT = 3;
const MAX_LIVES = 5;

const COLS = 8;
const BRICK_W = 28;
const BRICK_H = 13;
const BRICK_GAP_X = 4;
const BRICK_GAP_Y = 4;
const BRICK_X0 = 34;
const BRICK_Y0 = 42;

const ENDING_MESSAGE = "THE LANTERNS BLAZE AGAIN - LUMINA CAVERNS RESTORED";
const OVER_MESSAGE = "THE LAST LANTERN FADES - TRY AGAIN";

const PICKUP_TYPES = ["wide", "multi", "laser", "slow", "mult", "life"];
const PICKUPS = {
  wide: { label: "W", name: "WIDE PADDLE", color: "#5fe6ff", light: "#e0fcff" },
  multi: { label: "M", name: "MULTI-BALL", color: "#ffd166", light: "#fff6cf" },
  laser: { label: "L", name: "SHATTER SHOT", color: "#ff6fb5", light: "#ffe0f2" },
  slow: { label: "S", name: "SLOW CASCADE", color: "#8ab4ff", light: "#e4efff" },
  mult: { label: "X", name: "SCORE x2", color: "#7dffb2", light: "#e0ffec" },
  life: { label: "+", name: "EXTRA LANTERN", color: "#ff7b7b", light: "#ffe4e4" },
};

const LEVELS = [
  {
    name: "QUARTZ GALLERIA",
    subtitle: "Where the guild's first lanterns still burn.",
    hazardHint: "CLASSIC GRID - FIND THE BONUS CRYSTALS",
    clearLine: "The quartz gallery glows again.",
    grid: [
      "111S1111",
      "22222222",
      "3333S333",
      "44444444",
    ],
    palette: [
      { main: "#39c6e8", light: "#c5f8ff", dark: "#17617f" },
      { main: "#6675ff", light: "#c4cbff", dark: "#313a99" },
      { main: "#57e3b0", light: "#c8ffe9", dark: "#1f7a5c" },
      { main: "#e8b13d", light: "#ffe9ad", dark: "#856017" },
    ],
    armorPal: { main: "#9fb6cc", light: "#f0f9ff", dark: "#465c72" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8f6b", light: "#ffe9df", dark: "#7e2e3b" },
    theme: {
      bg: "#040a14", bg2: "#071523", bg3: "#0b2037",
      speck1: "#123657", speck2: "#0e2a45",
      wall: "#174a66", wallDark: "#0f3147", topLine: "#2a6b88",
      accent: "#5fe6ff", accent2: "#ffd166", hud: "#d7f8ff", hudDim: "#77a9bd",
      paddleLight: "#b6f5ff", hudBg: "#040a14",
    },
    baseSpeed: 168,
    maxSpeed: 280,
    icicles: false,
    deflector: false,
    core: null,
    dropChance: 0.1,
  },
  {
    name: "AMETHYST DEEP",
    subtitle: "Armored clusters. Falling icicles. Deeper dark.",
    hazardHint: "ARMORED CRYSTALS + ICICLE SHARDS",
    clearLine: "The amethyst depths fall quiet.",
    grid: [
      "1AA22AA1",
      "12233221",
      "S2A33A2S",
      "12233221",
      "11.22.11",
    ],
    palette: [
      { main: "#9a6bff", light: "#e3d4ff", dark: "#4b2a94" },
      { main: "#c65cf0", light: "#f7ccff", dark: "#6f2791" },
      { main: "#ff6fb5", light: "#ffd0e8", dark: "#8f2f62" },
      { main: "#5b7cff", light: "#c9d4ff", dark: "#283b99" },
    ],
    armorPal: { main: "#a99bd0", light: "#f2ecff", dark: "#4d3f70" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8f6b", light: "#ffe9df", dark: "#7e2e3b" },
    theme: {
      bg: "#090414", bg2: "#110a22", bg3: "#1d1039",
      speck1: "#3a2166", speck2: "#2a1850",
      wall: "#5a3a8f", wallDark: "#39235f", topLine: "#8058bd",
      accent: "#d59bff", accent2: "#ff9bd2", hud: "#f1e2ff", hudDim: "#a98cc9",
      paddleLight: "#f0d7ff", hudBg: "#090414",
    },
    baseSpeed: 184,
    maxSpeed: 296,
    icicles: true,
    deflector: false,
    core: null,
    dropChance: 0.12,
  },
  {
    name: "PRISM CORE",
    subtitle: "The Prism Core shields the heart of the cavern.",
    hazardHint: "PRISM CORE + MOVING DEFLECTOR",
    clearLine: "The Prism Core shatters into dawn.",
    grid: [
      "1AA22AA1",
      "12A..A21",
      "S23..32S",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#ff7a59", light: "#ffd4c7", dark: "#953323" },
      { main: "#f25ac2", light: "#ffc7ee", dark: "#852268" },
      { main: "#ffc857", light: "#fff0bf", dark: "#986c14" },
      { main: "#4fdcff", light: "#d0f7ff", dark: "#176a85" },
    ],
    armorPal: { main: "#d79a86", light: "#ffe9df", dark: "#6f3a42" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff6f91", light: "#fff0f5", dark: "#7e2045" },
    theme: {
      bg: "#0f050d", bg2: "#1a0a17", bg3: "#2d1225",
      speck1: "#5a2147", speck2: "#421b35",
      wall: "#8a365e", wallDark: "#5f2142", topLine: "#b8557f",
      accent: "#ff9e7a", accent2: "#ffd166", hud: "#ffe9e2", hudDim: "#c48a9d",
      paddleLight: "#ffd9c9", hudBg: "#0f050d",
    },
    baseSpeed: 202,
    maxSpeed: 320,
    icicles: false,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 8,
    },
    dropChance: 0.15,
  },
];

function r(ctx, x, y, w, h, color) {
  if (!(w > 0) || !(h > 0)) return;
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

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function drawSpire(ctx, cx, baseY, height, halfW, pal, phase, time) {
  const pulse = Math.sin(time * 3 + phase);
  for (let i = 0; i < height; i++) {
    const y = baseY - 1 - i;
    const frac = i / height;
    const w = Math.max(2, Math.round(halfW * 2 * (1 - frac)));
    const x = cx - Math.floor(w / 2);
    let color = pal.main;
    if (i > height * 0.72) color = pal.light;
    else if (i % 4 === 3) color = pal.dark;
    r(ctx, x, y, w, 1, color);
    r(ctx, x + w - Math.max(1, Math.round(w * 0.22)), y, Math.max(1, Math.round(w * 0.22)), 1, pal.dark);
    if (i > 2 && i % 5 === 2) {
      r(ctx, x + Math.max(1, Math.floor(w * 0.22)), y, Math.max(1, Math.floor(w * 0.18)), 1, pal.light);
    }
    if (i % 7 === 1 && pulse > 0.15) {
      r(ctx, cx, y, 1, 1, "#ffffff");
    }
  }
}

function drawMiner(ctx, x, y, dir, bodyColor) {
  // Legs and boots.
  r(ctx, x + 3, y + 14, 2, 5, "#1b2740");
  r(ctx, x + 7, y + 14, 2, 5, "#1b2740");
  r(ctx, x + 2, y + 18, 4, 1, "#0a101c");
  r(ctx, x + 7, y + 18, 4, 1, "#0a101c");
  // Torso and belt.
  r(ctx, x + 2, y + 8, 8, 5, bodyColor);
  r(ctx, x + 2, y + 11, 8, 2, "#14273a");
  r(ctx, x + 4, y + 9, 4, 1, "#ffb347");
  // Head and helmet lamp.
  r(ctx, x + 3, y + 4, 6, 4, "#d9946a");
  r(ctx, x + 2, y + 1, 8, 2, "#ffd166");
  r(ctx, x + 1, y + 3, 10, 2, "#f0a93b");
  r(ctx, x + 5, y + 1, 2, 2, "#fff8d6");
  // Eye glint facing direction.
  r(ctx, x + (dir > 0 ? 7 : 3), y + 5, 1, 1, "#2a1a18");
  // Arm reaching out.
  if (dir > 0) r(ctx, x + 10, y + 8, 2, 5, "#c9855c");
  else r(ctx, x, y + 8, 2, 5, "#c9855c");
}

function drawLanternProp(ctx, x, y, phase, time) {
  const glow = (Math.sin(time * 5 + phase) + 1) / 2;
  r(ctx, x - 2, y + 2, 12, 7, glow > 0.55 ? "#3a2f14" : "#2a2210");
  r(ctx, x + 2, y - 2, 4, 2, "#7a4a00");
  r(ctx, x + 1, y, 6, 2, "#ffd166");
  r(ctx, x, y + 2, 8, 5, "#ffb347");
  r(ctx, x + 2, y + 2, 2, 3, "#fffbe0");
  r(ctx, x + 1, y + 7, 6, 1, "#e09a2b");
}

function drawLanternIcon(ctx, x, y, lit) {
  if (lit) {
    r(ctx, x + 4, y, 2, 1, "#7a4a00");
    r(ctx, x + 2, y + 1, 6, 2, "#ffd166");
    r(ctx, x + 1, y + 3, 8, 4, "#ffb347");
    r(ctx, x + 3, y + 3, 2, 3, "#fff3c4");
    r(ctx, x + 2, y + 7, 6, 2, "#e09a2b");
    r(ctx, x + 1, y + 9, 8, 1, "#7a4a00");
  } else {
    r(ctx, x + 4, y, 2, 1, "#172238");
    r(ctx, x + 2, y + 1, 6, 2, "#1c2c45");
    r(ctx, x + 1, y + 3, 8, 4, "#142036");
    r(ctx, x + 2, y + 7, 6, 2, "#101a2c");
  }
}

function drawDiamond(ctx, cx, cy, size, main, light, dark) {
  for (let i = 0; i < size; i++) {
    const w = (size - i) * 2;
    const x = cx - w / 2;
    r(ctx, x, cy - size + i, w, 1, i < size / 2 ? light : main);
    r(ctx, x + w - Math.max(1, Math.floor(w * 0.25)), cy - size + i, Math.max(1, Math.floor(w * 0.25)), 1, dark);
  }
  for (let i = 0; i < size; i++) {
    const w = (i + 1) * 2;
    const x = cx - w / 2;
    r(ctx, x, cy + i, w, 1, i > size / 2 ? dark : main);
  }
}

export function createGame({ seed = 1 } = {}) {
  let rng = createRng(seed);
  let runSeed = seed;

  let state = "title";
  let score = 0;
  let lives = 3;
  let level = 1;
  let message = "PRESS A / START";
  let animTime = 0;

  let paddleX = (W - BASE_PADDLE_W) / 2;
  let waiting = true;
  let balls = [];
  let bricks = [];
  let remaining = 0;
  let particles = [];
  let pickups = [];
  let bolts = [];
  let shards = [];
  let shardWarn = null;
  let shardTimer = 0;
  let icicles = [];
  let deflector = null;

  let boostTimer = 0;
  let boostCooldown = 0;
  let wideTimer = 0;
  let laserTimer = 0;
  let laserFireTimer = 0;
  let slowTimer = 0;
  let multTimer = 0;
  let chillTimer = 0;
  let pendingMulti = 0;
  let effectToast = null;

  let introTimer = 0;
  let clearTimer = 0;
  let clearBonus = 0;

  function currentCfg() {
    return LEVELS[Math.max(0, Math.min(LEVEL_COUNT - 1, level - 1))];
  }

  function currentPaddleW() {
    return wideTimer > 0 ? WIDE_PADDLE_W : BASE_PADDLE_W;
  }

  function spawnParticles(x, y, pal, count = 6, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.7;
      const sp = (35 + rng.next() * 80) * speedScale;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.3 + rng.next() * 0.24,
        color: i % 2 === 0 ? pal.light : pal.main,
        size: i % 4 === 0 ? 3 : 2,
      });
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
      p.vy += 110 * step;
    }
  }

  function resetBallWaiting() {
    waiting = true;
    const pw = currentPaddleW();
    const cfg = currentCfg();
    const bx = paddleX + pw / 2;
    const by = PADDLE_Y - BALL_R - 1;
    balls = [{ x: bx, y: by, ux: 0, uy: -1, speed: cfg.baseSpeed }];
  }

  function loadLevel(index, showIntro) {
    const safeIndex = Math.max(0, Math.min(LEVEL_COUNT - 1, index));
    level = safeIndex + 1;
    const cfg = LEVELS[safeIndex];

    bricks = [];
    remaining = 0;
    for (let ry = 0; ry < cfg.grid.length; ry++) {
      const rowStr = cfg.grid[ry];
      for (let cx = 0; cx < COLS; cx++) {
        const ch = rowStr[cx] || ".";
        if (ch === "." || ch === " ") continue;
        let kind = "normal";
        let hp = 1;
        let palIndex = 0;
        let drop = false;
        if (ch === "A") {
          kind = "armored";
          hp = 2;
        } else if (ch === "S") {
          kind = "special";
          hp = 1;
          drop = true;
        } else {
          const parsed = parseInt(ch, 10);
          palIndex = Number.isFinite(parsed) ? Math.max(0, parsed - 1) : 0;
        }
        bricks.push({
          col: cx,
          row: ry,
          x: BRICK_X0 + cx * (BRICK_W + BRICK_GAP_X),
          y: BRICK_Y0 + ry * (BRICK_H + BRICK_GAP_Y),
          w: BRICK_W,
          h: BRICK_H,
          alive: true,
          kind,
          hp,
          maxHp: hp,
          palIndex,
          drop,
          flash: 0,
        });
        remaining++;
      }
    }
    if (cfg.core) {
      bricks.push({
        col: -1,
        row: -1,
        x: cfg.core.x,
        y: cfg.core.y,
        w: cfg.core.w,
        h: cfg.core.h,
        alive: true,
        kind: "core",
        hp: cfg.core.hp,
        maxHp: cfg.core.hp,
        palIndex: 0,
        drop: true,
        flash: 0,
      });
      remaining++;
    }

    particles = [];
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    effectToast = null;
    boostTimer = 0;
    boostCooldown = 0;
    wideTimer = 0;
    laserTimer = 0;
    laserFireTimer = 0;
    slowTimer = 0;
    multTimer = 0;
    chillTimer = 0;
    pendingMulti = 0;
    clearTimer = 0;
    clearBonus = 0;
    introTimer = showIntro ? 1.5 : 0;

    if (cfg.icicles) {
      icicles = [];
      for (let i = 0; i < 6; i++) {
        icicles.push({
          x: 48 + i * 45 + (i % 2 === 0 ? 0 : 5),
          len: 7 + ((i * 5 + 3) % 7),
          phase: i * 0.7,
        });
      }
      shardTimer = 2.2;
    } else {
      icicles = [];
      shardTimer = 0;
    }

    if (cfg.deflector) {
      deflector = {
        x: (W - 38) / 2,
        y: 156,
        w: 38,
        h: 6,
        dir: 1,
        speed: 62,
        flash: 0,
      };
    } else {
      deflector = null;
    }

    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    resetBallWaiting();
    message = "";
  }

  function startRunInternal() {
    rng = createRng(runSeed);
    score = 0;
    lives = 3;
    animTime = 0;
    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    loadLevel(0, true);
    state = "playing";
    message = "";
  }

  function reset(seedValue = 1, options = {}) {
    runSeed = seedValue;
    rng = createRng(runSeed);
    score = 0;
    lives = 3;
    level = 1;
    animTime = 0;
    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    particles = [];
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    icicles = [];
    deflector = null;
    bricks = [];
    remaining = 0;
    boostTimer = 0;
    boostCooldown = 0;
    wideTimer = 0;
    laserTimer = 0;
    laserFireTimer = 0;
    slowTimer = 0;
    multTimer = 0;
    chillTimer = 0;
    pendingMulti = 0;
    effectToast = null;
    introTimer = 0;
    clearTimer = 0;
    clearBonus = 0;
    message = "PRESS A / START";

    if (options && options.skipTitle === true) {
      loadLevel(0, false);
      state = "playing";
      message = "";
    } else {
      state = "title";
      balls = [];
    }
  }

  function launch() {
    if (!waiting) return;
    const cfg = currentCfg();
    const baseAngle = (rng.next() * 2 - 1) * 0.44;
    const count = 1 + Math.min(2, pendingMulti);
    const angles = count === 1
      ? [baseAngle]
      : count === 2
        ? [baseAngle - 0.36, baseAngle + 0.36]
        : [baseAngle - 0.5, baseAngle, baseAngle + 0.5];
    const pw = currentPaddleW();
    const bx = paddleX + pw / 2;
    const by = PADDLE_Y - BALL_R - 1;
    balls = [];
    for (let i = 0; i < angles.length; i++) {
      const ang = clamp(angles[i], -0.8, 0.8);
      balls.push({
        x: bx,
        y: by,
        ux: Math.sin(ang),
        uy: -Math.cos(ang),
        speed: cfg.baseSpeed,
      });
    }
    waiting = false;
    pendingMulti = 0;
    boostCooldown = Math.min(boostCooldown, 0.25);
    spawnParticles(bx, by, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 4, 0.7);
  }

  function spawnPickup(x, y, forcedType) {
    const type = forcedType || rng.pick(PICKUP_TYPES);
    pickups.push({
      x,
      x0: clamp(x, SIDE + 8, W - SIDE - 8),
      y,
      type,
      vy: 58 + level * 6,
      t: 0,
      phase: rng.next() * Math.PI * 2,
    });
  }

  function maybeDrop(br) {
    if (br.kind === "core") {
      spawnPickup(br.x + br.w * 0.3, br.y + br.h * 0.5, "life");
      spawnPickup(br.x + br.w * 0.7, br.y + br.h * 0.5);
      return;
    }
    if (br.kind === "special" || br.drop) {
      spawnPickup(br.x + br.w / 2, br.y + br.h / 2);
      return;
    }
    const cfg = currentCfg();
    let chance = cfg.dropChance;
    if (br.kind === "armored") chance += 0.32;
    if (rng.chance(chance)) {
      spawnPickup(br.x + br.w / 2, br.y + br.h / 2);
    }
  }

  function brickPalette(br, cfg) {
    if (br.kind === "armored") return cfg.armorPal;
    if (br.kind === "special") return cfg.specialPal;
    if (br.kind === "core") return cfg.corePal;
    return cfg.palette[br.palIndex % cfg.palette.length];
  }

  function beginClear() {
    if (clearTimer > 0) return;
    const bonus = 100 * level + lives * 25;
    clearBonus = bonus;
    score += bonus;
    clearTimer = 1.6;
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    message = `${currentCfg().name} CLEARED`;
    const cfg = currentCfg();
    spawnParticles(W / 2, 90, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 14, 1.4);
  }

  function damageBrick(br, source, hitX, hitY) {
    if (!br.alive) return false;
    const cfg = currentCfg();
    const pal = brickPalette(br, cfg);
    br.hp--;
    br.flash = 0.14;
    if (br.hp > 0) {
      spawnParticles(hitX, hitY, pal, 3, 0.7);
      if (source === "bolt") score += 2;
      return false;
    }
    br.alive = false;
    remaining = Math.max(0, remaining - 1);
    const base = br.kind === "core" ? 150 : br.kind === "armored" ? 30 : br.kind === "special" ? 20 : 10;
    const mult = (multTimer > 0 ? 2 : 1) * (boostTimer > 0 ? 2 : 1);
    score += base * level * mult;
    spawnParticles(
      br.x + br.w / 2,
      br.y + br.h / 2,
      pal,
      br.kind === "core" ? 18 : br.kind === "armored" ? 10 : 6,
      br.kind === "core" ? 1.5 : 1,
    );
    if (br.kind === "core") {
      effectToast = { text: "PRISM CORE SHATTERED!", color: cfg.theme.accent2, timer: 1.3 };
    }
    maybeDrop(br);
    if (remaining <= 0) {
      beginClear();
      return true;
    }
    return true;
  }

  function applyPickup(p) {
    const def = PICKUPS[p.type];
    const cfg = currentCfg();
    if (p.type === "wide") {
      wideTimer = Math.max(wideTimer, 12);
    } else if (p.type === "multi") {
      if (waiting) {
        pendingMulti = Math.min(2, pendingMulti + 2);
      } else if (balls.length > 0) {
        const src = balls[0];
        const add = Math.min(2, 3 - balls.length);
        const baseAngle = Math.atan2(src.ux, -src.uy);
        for (let i = 0; i < add; i++) {
          const sign = i === 0 ? -1 : 1;
          const ang = clamp(baseAngle + sign * 0.5, -0.82, 0.82);
          balls.push({
            x: src.x + sign * 5,
            y: src.y,
            ux: Math.sin(ang),
            uy: -Math.cos(ang),
            speed: src.speed,
          });
        }
      }
    } else if (p.type === "laser") {
      laserTimer = Math.max(laserTimer, 8);
      laserFireTimer = 0.08;
    } else if (p.type === "slow") {
      slowTimer = Math.max(slowTimer, 8);
    } else if (p.type === "mult") {
      multTimer = Math.max(multTimer, 10);
    } else if (p.type === "life") {
      lives = Math.min(MAX_LIVES, lives + 1);
    }
    score += 25 * level;
    effectToast = { text: def.name, color: def.light, timer: 1.4 };
    spawnParticles(p.x, p.y, { main: def.color, light: def.light }, 8, 1);
    // Extra sparkle above the paddle.
    spawnParticles(paddleX + currentPaddleW() / 2, PADDLE_Y - 4, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 5, 0.8);
  }

  function loseLife() {
    lives--;
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = OVER_MESSAGE;
      balls = [];
      pickups = [];
      shards = [];
      shardWarn = null;
      bolts = [];
      return;
    }
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    pendingMulti = 0;
    boostTimer = 0;
    const pw = currentPaddleW();
    paddleX = clamp(paddleX, SIDE, W - SIDE - pw);
    resetBallWaiting();
  }

  function stepBall(b, step) {
    const cfg = currentCfg();
    const speedFactor = (slowTimer > 0 ? 0.72 : 1) * (boostTimer > 0 ? BOOST_MULT : 1);
    const dist = b.speed * speedFactor * step;
    const substeps = Math.max(1, Math.ceil(dist / 3.5));
    const sd = dist / substeps;
    for (let s = 0; s < substeps; s++) {
      b.x += b.ux * sd;
      b.y += b.uy * sd;

      // Side and top walls.
      if (b.x - BALL_R < SIDE) {
        b.x = SIDE + BALL_R;
        b.ux = Math.abs(b.ux);
      } else if (b.x + BALL_R > W - SIDE) {
        b.x = W - SIDE - BALL_R;
        b.ux = -Math.abs(b.ux);
      }
      if (b.y - BALL_R < TOP) {
        b.y = TOP + BALL_R;
        b.uy = Math.abs(b.uy);
      }

      // Paddle bounce.
      const pw = currentPaddleW();
      if (
        b.uy > 0 &&
        b.y + BALL_R >= PADDLE_Y &&
        b.y - BALL_R <= PADDLE_Y + PADDLE_H &&
        b.x + BALL_R >= paddleX &&
        b.x - BALL_R <= paddleX + pw
      ) {
        const offset = clamp((b.x - (paddleX + pw / 2)) / (pw / 2), -1, 1);
        const angle = offset * 1.05;
        b.ux = Math.sin(angle);
        b.uy = -Math.cos(angle);
        b.y = PADDLE_Y - BALL_R;
        b.speed = Math.min(cfg.maxSpeed, b.speed + 3);
      }

      // Moving prism deflector (one-way top surface turns descending balls back up).
      if (deflector && b.uy > 0 && b.y <= deflector.y + deflector.h) {
        const cx = clamp(b.x, deflector.x, deflector.x + deflector.w);
        const cy = clamp(b.y, deflector.y, deflector.y + deflector.h);
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy <= BALL_R * BALL_R) {
          b.y = deflector.y - BALL_R;
          const off = clamp((b.x - (deflector.x + deflector.w / 2)) / (deflector.w / 2), -1, 1);
          const ux = clamp(b.ux + off * 0.35, -0.85, 0.85);
          b.ux = ux;
          b.uy = -Math.sqrt(Math.max(0.05, 1 - ux * ux));
          deflector.flash = 0.16;
          spawnParticles(b.x, deflector.y, { main: cfg.theme.accent2, light: "#fff8d6" }, 4, 0.7);
        }
      }

      // Brick collisions, one brick per substep.
      for (let i = 0; i < bricks.length; i++) {
        const br = bricks[i];
        if (!br.alive) continue;
        const cx = clamp(b.x, br.x, br.x + br.w);
        const cy = clamp(b.y, br.y, br.y + br.h);
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy > BALL_R * BALL_R) continue;

        const ox = Math.min(b.x + BALL_R - br.x, br.x + br.w - (b.x - BALL_R));
        const oy = Math.min(b.y + BALL_R - br.y, br.y + br.h - (b.y - BALL_R));
        if (ox < oy) {
          if (b.x < br.x + br.w / 2) {
            b.x -= ox;
            b.ux = -Math.abs(b.ux);
          } else {
            b.x += ox;
            b.ux = Math.abs(b.ux);
          }
        } else {
          if (b.y < br.y + br.h / 2) {
            b.y -= oy;
            b.uy = -Math.abs(b.uy);
          } else {
            b.y += oy;
            b.uy = Math.abs(b.uy);
          }
        }
        damageBrick(br, "ball", b.x, b.y);
        if (clearTimer > 0) return "cleared";
        break;
      }

      if (b.y - BALL_R > H) return "lost";
    }
    return "ok";
  }

  function updateDeflector(step) {
    if (!deflector) return;
    deflector.flash = Math.max(0, deflector.flash - step);
    deflector.x += deflector.dir * deflector.speed * step;
    const minX = SIDE + 4;
    const maxX = W - SIDE - 4 - deflector.w;
    if (deflector.x <= minX) {
      deflector.x = minX;
      deflector.dir = 1;
    } else if (deflector.x >= maxX) {
      deflector.x = maxX;
      deflector.dir = -1;
    }
  }

  function updateIcicles(step, cfg) {
    if (!cfg.icicles) return;
    shardTimer -= step;
    if (shardTimer <= 0 && !shardWarn && shards.length < 3 && icicles.length > 0) {
      const pick = icicles[rng.int(0, icicles.length - 1)];
      shardWarn = { x: pick.x, t: 0.55 };
      shardTimer = 2.5 + rng.next() * 1.8;
    }
    if (shardWarn) {
      shardWarn.t -= step;
      if (shardWarn.t <= 0) {
        shards.push({ x: shardWarn.x, y: TOP + 5, vy: 160 + (level - 1) * 14, len: 12 });
        shardWarn = null;
      }
    }
    const pw = currentPaddleW();
    for (let i = shards.length - 1; i >= 0; i--) {
      const sh = shards[i];
      sh.y += sh.vy * step;
      if (
        sh.y + sh.len >= PADDLE_Y &&
        sh.y <= PADDLE_Y + PADDLE_H &&
        sh.x + 3 >= paddleX &&
        sh.x - 3 <= paddleX + pw
      ) {
        chillTimer = Math.max(chillTimer, 1.3);
        effectToast = { text: "CHILLED!", color: "#bfefff", timer: 1.0 };
        spawnParticles(sh.x, PADDLE_Y, { main: "#9fe8ff", light: "#f0fdff" }, 6, 0.8);
        shards.splice(i, 1);
        continue;
      }
      if (sh.y > H + 10) shards.splice(i, 1);
    }
  }

  function updateBolts(step) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      bolt.y += bolt.vy * step;
      bolt.life -= step;
      if (bolt.y < TOP - 4 || bolt.life <= 0) {
        bolts.splice(i, 1);
        continue;
      }
      let hit = false;
      for (let j = 0; j < bricks.length; j++) {
        const br = bricks[j];
        if (!br.alive) continue;
        if (
          bolt.x + 2 >= br.x &&
          bolt.x - 2 <= br.x + br.w &&
          bolt.y <= br.y + br.h &&
          bolt.y + 7 >= br.y
        ) {
          damageBrick(br, "bolt", bolt.x, br.y + br.h / 2);
          hit = true;
          break;
        }
      }
      if (hit || clearTimer > 0) bolts.splice(i, 1);
    }
  }

  function updatePickups(step) {
    const pw = currentPaddleW();
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.t += step;
      p.y += p.vy * step;
      p.x = p.x0 + Math.sin(p.t * 4.2 + p.phase) * 3;
      if (
        p.x + 7 >= paddleX &&
        p.x - 7 <= paddleX + pw &&
        p.y + 7 >= PADDLE_Y &&
        p.y - 7 <= PADDLE_Y + PADDLE_H
      ) {
        applyPickup(p);
        pickups.splice(i, 1);
        continue;
      }
      if (p.y - 10 > H) pickups.splice(i, 1);
    }
  }

  function updateGame(input, dt) {
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
    if (step <= 0) return;

    if (state === "title") {
      animTime += step;
      return;
    }
    if (state !== "playing") return;

    animTime += step;
    updateParticles(step);

    if (introTimer > 0) {
      introTimer = Math.max(0, introTimer - step);
      const pw = currentPaddleW();
      if (balls.length > 0) {
        balls[0].x = paddleX + pw / 2;
        balls[0].y = PADDLE_Y - BALL_R - 1;
      }
      return;
    }

    if (clearTimer > 0) {
      clearTimer -= step;
      if (clearTimer <= 0) {
        clearTimer = 0;
        if (level < LEVEL_COUNT) {
          loadLevel(level, true);
          state = "playing";
          message = "";
        } else {
          state = "won";
          message = ENDING_MESSAGE;
          balls = [];
          pickups = [];
          shards = [];
          bolts = [];
          const cfg = currentCfg();
          spawnParticles(W / 2, 100, { main: cfg.theme.accent2, light: "#fff8d6" }, 18, 1.5);
          updateParticles(0);
        }
      }
      return;
    }

    const cfg = currentCfg();

    // Timed effects and boost.
    const wasWide = wideTimer > 0;
    wideTimer = Math.max(0, wideTimer - step);
    if (wasWide && wideTimer <= 0) {
      const center = paddleX + WIDE_PADDLE_W / 2;
      paddleX = clamp(center - BASE_PADDLE_W / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    }
    laserTimer = Math.max(0, laserTimer - step);
    slowTimer = Math.max(0, slowTimer - step);
    multTimer = Math.max(0, multTimer - step);
    chillTimer = Math.max(0, chillTimer - step);
    boostTimer = Math.max(0, boostTimer - step);
    boostCooldown = Math.max(0, boostCooldown - step);
    if (effectToast) {
      effectToast.timer -= step;
      if (effectToast.timer <= 0) effectToast = null;
    }
    for (let i = 0; i < bricks.length; i++) {
      if (bricks[i].flash > 0) bricks[i].flash = Math.max(0, bricks[i].flash - step);
    }

    // Paddle movement.
    const pw = currentPaddleW();
    const ax = input.axisX();
    const paddleSpeed = PADDLE_SPEED * (chillTimer > 0 ? 0.42 : 1);
    paddleX = clamp(paddleX + ax * paddleSpeed * step, SIDE, W - SIDE - pw);

    // Launch or boost.
    if (input.hit(BUTTON_BITS.A)) {
      if (waiting) {
        launch();
      } else if (boostCooldown <= 0) {
        boostTimer = BOOST_TIME;
        boostCooldown = BOOST_COOLDOWN;
      }
    }

    // Shatter shots while the laser effect is active.
    if (laserTimer > 0) {
      laserFireTimer -= step;
      if (laserFireTimer <= 0) {
        laserFireTimer += 0.5;
        const leftX = paddleX + 8;
        const rightX = paddleX + pw - 8;
        bolts.push({ x: leftX, y: PADDLE_Y - 5, vy: -285, life: 1.05 });
        bolts.push({ x: rightX, y: PADDLE_Y - 5, vy: -285, life: 1.05 });
      }
    } else {
      laserFireTimer = 0;
    }

    updateDeflector(step);
    updateIcicles(step, cfg);

    if (waiting) {
      if (balls.length > 0) {
        balls[0].x = paddleX + pw / 2;
        balls[0].y = PADDLE_Y - BALL_R - 1;
      }
    } else {
      let lost = false;
      for (let i = balls.length - 1; i >= 0; i--) {
        const res = stepBall(balls[i], step);
        if (res === "cleared") return;
        if (res === "lost") {
          balls.splice(i, 1);
          lost = true;
        }
      }
      if (lost && balls.length === 0) {
        loseLife();
        if (state !== "playing") return;
      }
    }

    if (clearTimer > 0) return;

    updateBolts(step);
    if (clearTimer > 0) return;

    updatePickups(step);
  }

  function drawBrick(ctx, br, pal, cfg) {
    const x = br.x;
    const y = br.y;
    const w = br.w;
    const h = br.h;
    r(ctx, x + 2, y + 2, w - 2, h - 2, "#04060f");
    // Stair-stepped crystal silhouette.
    r(ctx, x + 4, y, w - 8, 2, pal.dark);
    r(ctx, x + 2, y + 2, w - 4, h - 4, pal.dark);
    r(ctx, x + 4, y + h - 2, w - 8, 2, pal.dark);
    r(ctx, x + 5, y + 1, w - 10, 2, pal.main);
    r(ctx, x + 3, y + 3, w - 6, h - 6, pal.main);
    r(ctx, x + 5, y + h - 3, w - 10, 2, pal.main);
    r(ctx, x + 7, y + 2, 5, 2, pal.light);
    r(ctx, x + 5, y + 4, 3, 4, pal.light);
    r(ctx, x + 9, y + 1, 2, 1, pal.light);
    r(ctx, x + w - 8, y + 4, 4, 5, pal.dark);
    r(ctx, x + w - 10, y + h - 3, 4, 1, pal.dark);

    if (br.kind === "special") {
      const pulse = Math.floor(animTime * 5) % 3;
      const c = pulse === 0 ? "#ffffff" : pal.light;
      r(ctx, x + w / 2 - 1, y + 4, 2, 5, c);
      r(ctx, x + w / 2 - 3, y + 6, 6, 1, c);
      r(ctx, x + w / 2 - 2, y + 5, 4, 3, "#fffbe8");
    } else if (br.kind === "armored") {
      // Metal corner clamps.
      r(ctx, x + 2, y + 2, 4, 3, pal.dark);
      r(ctx, x + w - 6, y + 2, 4, 3, pal.dark);
      r(ctx, x + 2, y + h - 5, 4, 3, pal.dark);
      r(ctx, x + w - 6, y + h - 5, 4, 3, pal.dark);
      r(ctx, x + 3, y + 3, 2, 1, pal.light);
      r(ctx, x + w - 5, y + h - 4, 2, 1, pal.light);
      if (br.hp < br.maxHp) {
        r(ctx, x + w / 2 - 3, y + 2, 1, 4, "#141a26");
        r(ctx, x + w / 2 - 2, y + 6, 2, 2, "#141a26");
        r(ctx, x + w / 2 - 2, y + 8, 4, 1, "#141a26");
        r(ctx, x + w / 2, y + 9, 1, 3, "#141a26");
      }
    }
    if (br.flash > 0) {
      r(ctx, x + 6, y + 3, w - 12, 2, "#ffffff");
      r(ctx, x + 8, y + 6, w - 16, 2, "#ffffff");
    }
  }

  function drawCore(ctx, br, pal) {
    const x = br.x;
    const y = br.y;
    const w = br.w;
    const h = br.h;
    const pulse = 0.5 + 0.5 * Math.sin(animTime * 6);
    // Shadow and outer heart.
    r(ctx, x + 6, y + 4, w - 4, h - 2, "#04060f");
    r(ctx, x + 8, y, w - 16, 2, pal.dark);
    r(ctx, x + 4, y + 2, w - 8, 5, pal.dark);
    r(ctx, x + 2, y + 7, w - 4, 9, pal.dark);
    r(ctx, x + 6, y + 16, w - 12, 6, pal.dark);
    r(ctx, x + 12, y + 22, w - 24, 5, pal.dark);
    r(ctx, x + 18, y + 27, w - 36, 3, pal.dark);
    // Main facets.
    r(ctx, x + 10, y + 2, w - 20, 2, pal.main);
    r(ctx, x + 6, y + 4, w - 12, 4, pal.main);
    r(ctx, x + 4, y + 8, w - 8, 8, pal.main);
    r(ctx, x + 8, y + 16, w - 16, 5, pal.main);
    r(ctx, x + 14, y + 21, w - 28, 4, pal.main);
    r(ctx, x + 20, y + 25, w - 40, 2, pal.main);
    // Highlight shards.
    r(ctx, x + 12, y + 5, 7, 2, pal.light);
    r(ctx, x + 8, y + 8, 3, 5, pal.light);
    r(ctx, x + w - 18, y + 11, 4, 7, pal.dark);
    r(ctx, x + 14, y + 20, 4, 2, pal.light);
    // Pulsing prism heart.
    const heart = pulse > 0.5 ? "#fff8d6" : "#ffd166";
    r(ctx, x + w / 2 - 4, y + 9, 8, 2, heart);
    r(ctx, x + w / 2 - 6, y + 11, 12, 5, heart);
    r(ctx, x + w / 2 - 4, y + 16, 8, 2, "#ffffff");
    r(ctx, x + w / 2 - 2, y + 12, 4, 3, "#ffffff");
    // Cracks as armor weakens.
    if (br.hp <= br.maxHp * 0.66) {
      r(ctx, x + 13, y + 4, 1, 5, "#40102a");
      r(ctx, x + 14, y + 8, 3, 1, "#40102a");
      r(ctx, x + 16, y + 9, 1, 4, "#40102a");
    }
    if (br.hp <= br.maxHp * 0.33) {
      r(ctx, x + w - 16, y + 6, 1, 5, "#40102a");
      r(ctx, x + w - 19, y + 10, 4, 1, "#40102a");
      r(ctx, x + w - 18, y + 11, 1, 5, "#40102a");
      r(ctx, x + w - 15, y + 16, 1, 4, "#40102a");
    }
    if (br.flash > 0) {
      r(ctx, x + 10, y + 6, w - 20, 3, "#ffffff");
      r(ctx, x + 8, y + 14, w - 16, 3, "#ffffff");
    }
  }

  function drawTitle(ctx) {
    // Cavern backdrop.
    r(ctx, 0, 0, W, H, "#060b1a");
    r(ctx, 0, 0, W, 64, "#080f22");
    r(ctx, 0, 64, W, 70, "#0a1430");
    r(ctx, 0, 134, W, 106, "#060a16");
    r(ctx, 0, 138, W, 102, "#050914");
    r(ctx, 0, 134, W, 4, "#0f1f37");
    r(ctx, 0, 138, W, 2, "#1b3a5c");
    r(ctx, 0, 174, W, 1, "#0b172a");
    r(ctx, 0, 206, W, 1, "#0b172a");

    // Deep glow behind the crystal cluster.
    r(ctx, 82, 82, 156, 58, "#0b1d38");
    r(ctx, 100, 87, 120, 48, "#0d2444");
    r(ctx, 122, 92, 76, 40, "#103052");
    r(ctx, 140, 99, 40, 29, "#153a5e");

    // Cave ceiling corners.
    r(ctx, 0, 0, 38, 8, "#040810");
    r(ctx, 0, 8, 28, 8, "#050a14");
    r(ctx, 0, 16, 18, 8, "#050a14");
    r(ctx, 0, 24, 10, 9, "#040810");
    r(ctx, W - 38, 0, 38, 8, "#040810");
    r(ctx, W - 28, 8, 28, 8, "#050a14");
    r(ctx, W - 18, 16, 18, 8, "#050a14");
    r(ctx, W - 10, 24, 10, 9, "#040810");

    // Twinkling cave specks.
    for (let i = 0; i < 26; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = 8 + ((i * 59 + 23) % 118);
      const tw = Math.sin(animTime * 2.2 + i * 1.3) > 0.1;
      const sz = i % 4 === 0 ? 2 : 1;
      r(ctx, sx, sy, sz, sz, tw ? (i % 2 === 0 ? "#21536f" : "#1a3f5e") : "#122a44");
    }

    // Floor rubble sparkles.
    for (let i = 0; i < 14; i++) {
      const fx = 10 + ((i * 47 + 19) % 298);
      const fy = 142 + ((i * 13 + 7) % 90);
      r(ctx, fx, fy, 2, 1, i % 3 === 0 ? "#2a6d86" : "#16304a");
    }

    const cyan = { main: "#2fb8d8", light: "#c5f8ff", dark: "#17617f" };
    const blue = { main: "#6675ff", light: "#c4cbff", dark: "#313a99" };
    const pink = { main: "#e85ab6", light: "#ffc0e8", dark: "#842b68" };
    const gold = { main: "#e8b13d", light: "#ffe9ad", dark: "#856017" };
    const mint = { main: "#57e3b0", light: "#c8ffe9", dark: "#1f7a5c" };

    // Lantern miners on the cavern floor.
    drawMiner(ctx, 44, 117, 1, "#2f8f9a");
    drawMiner(ctx, 263, 117, -1, "#b05a3c");
    drawLanternProp(ctx, 64, 124, 0, animTime);
    drawLanternProp(ctx, 246, 124, 1.7, animTime);

    // Crystal cluster.
    drawSpire(ctx, 119, 136, 22, 8, gold, 0.8, animTime);
    drawSpire(ctx, 150, 136, 30, 8, mint, 2.4, animTime);
    drawSpire(ctx, 203, 136, 25, 8, mint, 1.9, animTime);
    drawSpire(ctx, 135, 136, 35, 10, blue, 1.3, animTime);
    drawSpire(ctx, 187, 136, 39, 11, pink, 2.1, animTime);
    drawSpire(ctx, 160, 136, 47, 14, cyan, 0, animTime);
    // Dark base rocks.
    r(ctx, 104, 134, 112, 4, "#050914");
    r(ctx, 118, 133, 84, 1, "#0f2138");
    r(ctx, 144, 132, 32, 1, "#1a3a54");

    // Logo with layered pixel shadow.
    txt(ctx, "CRYSTAL", 162, 12, "#071421", 27, "center");
    txt(ctx, "CRYSTAL", 161, 11, "#2a7e99", 27, "center");
    txt(ctx, "CRYSTAL", 159, 9, "#c9fbff", 27, "center");
    txt(ctx, "CASCADE", 162, 40, "#1d0f04", 27, "center");
    txt(ctx, "CASCADE", 161, 39, "#b97b1c", 27, "center");
    txt(ctx, "CASCADE", 159, 37, "#ffe08a", 27, "center");

    // Subtitle with flanking gems.
    drawDiamond(ctx, 92, 76, 4, "#5fe6ff", "#e0fcff", "#17617f");
    drawDiamond(ctx, 228, 76, 4, "#ff8fcf", "#ffe0f2", "#842b68");
    txt(ctx, "LUMINA CAVERNS", W / 2, 69, "#ffd6f0", 11, "center");

    // Tagline and story.
    txt(ctx, "KEEP THE LANTERNS BURNING", W / 2, 145, "#e8fbff", 10, "center");
    txt(ctx, "The guild's lanterns are fading in the crystal deep.", W / 2, 160, "#9fc2d8", 8, "center");
    txt(ctx, "Shatter three crystal caverns and restore the light.", W / 2, 171, "#9fc2d8", 8, "center");

    // Controls and feature line.
    txt(ctx, "LEFT/RIGHT move  -  A launch / boost", W / 2, 186, "#ffd166", 9, "center");
    txt(ctx, "3 CAVERNS  /  6 CRYSTAL BONUSES  /  3 LANTERNS", W / 2, 198, "#6f9ab5", 8, "center");

    // Prompt pulses between gold and white, always visible.
    const promptColor = Math.floor(animTime * 2.4) % 2 === 0 ? "#ffe08a" : "#ffffff";
    txt(ctx, "PRESS A / START", W / 2, 213, promptColor, 12, "center");
    txt(ctx, "LDL-002  LUMINA MINERS GUILD", W / 2, 230, "#3f607c", 7, "center");
  }

  function drawBackground(ctx, cfg) {
    const th = cfg.theme;
    r(ctx, 0, 0, W, H, th.bg);
    r(ctx, 0, TOP, W, H - TOP, th.bg2);

    if (level === 1) {
      r(ctx, 0, 92, W, 2, th.bg3);
      r(ctx, 0, 150, W, 2, th.bg3);
      r(ctx, 0, 194, W, 1, th.bg3);
      for (let i = 0; i < 30; i++) {
        const sx = 12 + ((i * 67 + 13) % 296);
        const sy = 34 + ((i * 47 + 11) % 168);
        const sz = i % 5 === 0 ? 2 : 1;
        r(ctx, sx, sy, sz, sz, i % 3 === 0 ? th.speck1 : th.speck2);
      }
      // Quartz side veins.
      for (let i = 0; i < 4; i++) {
        const vy = 72 + i * 38;
        r(ctx, SIDE - 5, vy, 4, 10, th.wallDark);
        r(ctx, SIDE - 4, vy + 2, 2, 6, th.wall);
        r(ctx, W - SIDE + 1, vy, 4, 10, th.wallDark);
        r(ctx, W - SIDE + 2, vy + 2, 2, 6, th.wall);
      }
    } else if (level === 2) {
      r(ctx, 0, TOP, W, 56, th.bg3);
      for (let i = 0; i < 26; i++) {
        const sx = 12 + ((i * 71 + 29) % 296);
        const sy = 32 + ((i * 53 + 17) % 174);
        const glow = Math.sin(animTime * 2.5 + i * 0.9) > 0.2;
        const sz = i % 4 === 0 ? 2 : 1;
        r(ctx, sx, sy, sz, sz, glow ? th.speck1 : th.speck2);
      }
      // Hanging cave rocks near the edges.
      for (let i = 0; i < 5; i++) {
        const h = 6 + ((i * 3) % 8);
        const x = SIDE + 1 + i * 3;
        r(ctx, x, TOP + 2, 21 - i * 4, h, th.wallDark);
        const x2 = W - SIDE - 22 + i * 4;
        r(ctx, x2, TOP + 2, 21 - i * 4, h, th.wallDark);
      }
    } else {
      // Prism Core: concentric glow and slanted prism rays.
      r(ctx, 96, 50, 128, 56, th.bg3);
      r(ctx, 112, 54, 96, 48, "#3a142c");
      r(ctx, 128, 58, 64, 40, "#4a1a36");
      for (let i = 0; i < 9; i++) {
        const off = i * 12;
        r(ctx, 18 + off, 88 + off * 0.2, 5, 42, i % 2 === 0 ? "#26101f" : "#321527");
        r(ctx, W - 23 - off, 88 + off * 0.2, 5, 42, i % 2 === 0 ? "#321527" : "#26101f");
      }
      for (let i = 0; i < 24; i++) {
        const sx = 12 + ((i * 73 + 41) % 296);
        const sy = 32 + ((i * 43 + 9) % 174);
        const gl = Math.sin(animTime * 3 + i) > 0.35;
        r(ctx, sx, sy, 2, 2, gl ? th.speck1 : th.speck2);
      }
    }

    // Playfield rails and ceiling boundary.
    r(ctx, SIDE - 2, TOP, 2, H - TOP - 2, th.wallDark);
    r(ctx, W - SIDE, TOP, 2, H - TOP - 2, th.wallDark);
    r(ctx, SIDE - 1, TOP, 1, H - TOP - 2, th.wall);
    r(ctx, W - SIDE - 1, TOP, 1, H - TOP - 2, th.wall);
    r(ctx, SIDE, TOP, W - SIDE * 2, 2, th.topLine);
    // Small lantern sconces on the walls.
    for (let i = 0; i < 2; i++) {
      const sy = 92 + i * 82;
      const flick = Math.sin(animTime * 6 + i * 2) > 0 ? "#ffd166" : "#d99a2b";
      r(ctx, SIDE - 2, sy, 2, 6, th.wallDark);
      r(ctx, SIDE - 1, sy + 1, 1, 4, flick);
      r(ctx, W - SIDE, sy, 2, 6, th.wallDark);
      r(ctx, W - SIDE - 1, sy + 1, 1, 4, flick);
    }
  }

  function drawDeflector(ctx, cfg) {
    if (!deflector) return;
    const th = cfg.theme;
    const d = deflector;
    r(ctx, d.x + 2, d.y + 2, d.w, d.h, "#05060e");
    r(ctx, d.x, d.y, d.w, d.h, d.flash > 0 ? "#ffffff" : th.accent2);
    r(ctx, d.x + 2, d.y + 1, d.w - 4, 2, d.flash > 0 ? "#fffbe8" : "#ffb347");
    r(ctx, d.x + 4, d.y + 4, d.w - 8, 1, th.wallDark);
    // Moving prism chevrons.
    const shift = Math.floor((animTime * 22) % 12);
    for (let i = 0; i < 3; i++) {
      const px = d.x + 5 + ((i * 12 + shift) % Math.max(6, d.w - 10));
      r(ctx, px, d.y + 2, 3, 2, th.accent);
    }
  }

  function drawIcicles(ctx, cfg) {
    if (!cfg.icicles) return;
    const th = cfg.theme;
    for (let i = 0; i < icicles.length; i++) {
      const ic = icicles[i];
      // Ceiling icicle stepped taper.
      for (let k = 0; k < ic.len; k++) {
        const w = Math.max(2, Math.round(6 * (1 - k / ic.len)));
        const x = ic.x - Math.floor(w / 2);
        r(ctx, x, TOP + 1 + k, w, 1, k < 2 ? "#7e6bb5" : (k % 2 === 0 ? "#bfeaff" : "#8ab4ff"));
        r(ctx, x + w - 1, TOP + 1 + k, 1, 1, "#4f63a8");
      }
      const tw = Math.sin(animTime * 4 + ic.phase);
      if (tw > 0.55) r(ctx, ic.x, TOP + 3, 1, 2, "#ffffff");
    }
    if (shardWarn) {
      const t = 0.5 + 0.5 * Math.sin(animTime * 22);
      const col = t > 0.5 ? "#ffe08a" : "#ff8f6b";
      r(ctx, shardWarn.x - 1, TOP + 4, 3, 3, col);
      for (let y = TOP + 12; y < 150; y += 10) {
        if (Math.floor((y + animTime * 45) / 6) % 2 === 0) r(ctx, shardWarn.x, y, 1, 4, col);
      }
      txt(ctx, "!", shardWarn.x, TOP + 10, col, 9, "center");
    }
    for (let i = 0; i < shards.length; i++) {
      const sh = shards[i];
      for (let k = 0; k < sh.len; k++) {
        const frac = k / sh.len;
        const w = Math.max(2, Math.round(7 * frac));
        const x = sh.x - Math.floor(w / 2);
        r(ctx, x, sh.y + k, w, 1, frac > 0.7 ? "#e8fbff" : (k % 2 === 0 ? "#9fe8ff" : "#6f9fe8"));
        r(ctx, x + w - 1, sh.y + k, 1, 1, "#4a6ab5");
      }
      r(ctx, sh.x - 1, sh.y - 2, 2, 2, "#bfefff");
    }
  }

  function drawPickups(ctx) {
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      const def = PICKUPS[p.type];
      const bob = Math.floor(Math.sin(p.t * 8 + p.phase) * 2);
      const cx = Math.round(p.x);
      const cy = Math.round(p.y) + bob;
      // Halo.
      r(ctx, cx - 8, cy - 3, 16, 6, "#0d1b2e");
      r(ctx, cx - 3, cy - 8, 6, 16, "#0d1b2e");
      // Faceted floating crystal.
      r(ctx, cx - 2, cy - 7, 4, 2, def.light);
      r(ctx, cx - 4, cy - 5, 8, 2, def.color);
      r(ctx, cx - 6, cy - 3, 12, 6, def.color);
      r(ctx, cx - 4, cy + 3, 8, 2, def.darkHalo || "#3b2c4e");
      r(ctx, cx - 2, cy + 5, 4, 2, "#2a2038");
      r(ctx, cx - 3, cy - 4, 3, 3, def.light);
      r(ctx, cx + 2, cy, 3, 4, "#3b2c4e");
      // Glyph badge.
      r(ctx, cx - 3, cy - 3, 6, 6, "#0a1220");
      txt(ctx, def.label, cx, cy - 4, def.light, 8, "center");
    }
  }

  function drawHud(ctx, cfg) {
    const th = cfg.theme;
    r(ctx, 0, 0, W, TOP - 2, th.hudBg);
    r(ctx, 0, TOP - 2, W, 1, th.wallDark);
    txt(ctx, `SCORE ${score}`, 7, 8, th.hud, 10, "left");

    // Boost cooldown bar.
    const barX = 105;
    const barW = 44;
    txt(ctx, "A", barX - 8, 9, th.hudDim, 8, "right");
    r(ctx, barX - 1, 9, barW + 2, 7, "#0a1020");
    if (boostTimer > 0) {
      r(ctx, barX, 10, barW, 5, th.accent2);
    } else if (boostCooldown > 0) {
      r(ctx, barX, 10, barW * (1 - boostCooldown / BOOST_COOLDOWN), 5, th.wall);
    } else {
      r(ctx, barX, 10, barW, 5, th.accent);
    }

    // Level chip.
    txt(ctx, `LV ${level}/${LEVEL_COUNT}`, 160, 9, th.accent, 9, "left");

    // Lives lanterns.
    const slots = Math.max(3, lives);
    const slotW = 13;
    const startX = W - 14;
    for (let i = 0; i < slots; i++) {
      const lx = startX - i * slotW;
      drawLanternIcon(ctx, lx, 7, i < lives);
    }
    const leftmost = startX - (slots - 1) * slotW;
    txt(ctx, "LIVES", leftmost - 5, 9, th.hudDim, 8, "right");

    // Active effect chips along the bottom.
    const chips = [];
    if (wideTimer > 0) chips.push({ label: "W", frac: wideTimer / 12, color: PICKUPS.wide.color });
    if (laserTimer > 0) chips.push({ label: "L", frac: laserTimer / 8, color: PICKUPS.laser.color });
    if (slowTimer > 0) chips.push({ label: "S", frac: slowTimer / 8, color: PICKUPS.slow.color });
    if (multTimer > 0) chips.push({ label: "X2", frac: multTimer / 10, color: PICKUPS.mult.color });
    if (chillTimer > 0) chips.push({ label: "ICE", frac: chillTimer / 1.3, color: "#bfefff" });
    if (pendingMulti > 0) chips.push({ label: "M+", frac: 1, color: PICKUPS.multi.color });
    const totalW = chips.length * 34 - 2;
    let cx = Math.round((W - totalW) / 2);
    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i];
      r(ctx, cx, 226, 32, 10, "#060a14");
      r(ctx, cx + 1, 227, 30, 8, "#101a2c");
      r(ctx, cx + 2, 228, 28 * clamp(chip.frac, 0, 1), 2, chip.color);
      txt(ctx, chip.label, cx + 15, 229, chip.color, 7, "center");
      cx += 34;
    }
  }

  function drawPaddle(ctx, cfg) {
    const th = cfg.theme;
    const pw = currentPaddleW();
    r(ctx, paddleX + 2, PADDLE_Y + 2, pw - 4, 3, "#04060f");
    r(ctx, paddleX + 3, PADDLE_Y, pw - 6, PADDLE_H, th.wallDark);
    r(ctx, paddleX, PADDLE_Y + 2, pw, PADDLE_H - 3, th.accent);
    r(ctx, paddleX + 4, PADDLE_Y + 1, pw - 8, 3, th.paddleLight);
    r(ctx, paddleX + 2, PADDLE_Y + 3, 4, 3, th.accent2);
    r(ctx, paddleX + pw - 6, PADDLE_Y + 3, 4, 3, th.accent2);
    r(ctx, paddleX + pw / 2 - 1, PADDLE_Y + 5, 2, 2, "#f2ffff");
    if (wideTimer > 0) {
      r(ctx, paddleX - 2, PADDLE_Y + 4, 2, 3, PICKUPS.wide.color);
      r(ctx, paddleX + pw, PADDLE_Y + 4, 2, 3, PICKUPS.wide.color);
    }
    if (laserTimer > 0) {
      r(ctx, paddleX + 6, PADDLE_Y - 3, 4, 4, "#ff6fb5");
      r(ctx, paddleX + 7, PADDLE_Y - 4, 2, 2, "#fff0fa");
      r(ctx, paddleX + pw - 10, PADDLE_Y - 3, 4, 4, "#ff6fb5");
      r(ctx, paddleX + pw - 9, PADDLE_Y - 4, 2, 2, "#fff0fa");
    }
    if (chillTimer > 0) {
      const frost = Math.floor(animTime * 8) % 2 === 0 ? "#bfefff" : "#7fc8ef";
      r(ctx, paddleX + 5, PADDLE_Y, pw - 10, 2, frost);
      r(ctx, paddleX + 10, PADDLE_Y + 4, 4, 2, "#e8fbff");
      r(ctx, paddleX + pw - 14, PADDLE_Y + 4, 4, 2, "#e8fbff");
    }
  }

  function drawBalls(ctx) {
    const cfg = currentCfg();
    if (waiting && balls.length > 0) {
      const b = balls[0];
      const pulse = Math.round((Math.sin(animTime * 9) + 1) * 1.5);
      r(ctx, b.x - 4 - pulse, b.y - 2, 8 + pulse * 2, 4, "#174c75");
      r(ctx, b.x - 2, b.y - 4 - pulse, 4, 8 + pulse * 2, "#174c75");
      r(ctx, b.x - 4, b.y - 2, 8, 4, "#ffb347");
      r(ctx, b.x - 2, b.y - 4, 4, 8, "#ffb347");
      r(ctx, b.x - 2, b.y - 2, 4, 4, "#fff3c4");
      if (state === "playing" && introTimer <= 0 && clearTimer <= 0 && Math.floor(animTime * 3) % 2 === 0) {
        txt(ctx, "A  LAUNCH", W / 2, 166, cfg.theme.paddleLight, 10, "center");
      }
      return;
    }
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (boostTimer > 0) {
        for (let k = 1; k <= 4; k++) {
          const tx = b.x - b.ux * k * 7;
          const ty = b.y - b.uy * k * 7;
          const sz = 6 - k;
          r(ctx, tx - sz / 2, ty - sz / 2, sz, sz, k < 3 ? "#ff9f1c" : "#8f4f0a");
        }
      } else if (slowTimer > 0) {
        for (let k = 1; k <= 2; k++) {
          const tx = b.x - b.ux * k * 5;
          const ty = b.y - b.uy * k * 5;
          r(ctx, tx - 1, ty - 1, 2, 2, "#8ab4ff");
        }
      }
      const main = slowTimer > 0 ? "#7fc8ef" : "#ff9f1c";
      const inner = slowTimer > 0 ? "#f0fdff" : (boostTimer > 0 ? "#fff3b0" : "#ffe66d");
      r(ctx, b.x - 4, b.y - 2, 8, 4, main);
      r(ctx, b.x - 2, b.y - 4, 4, 8, main);
      r(ctx, b.x - 3, b.y - 3, 6, 6, inner);
      r(ctx, b.x - 1, b.y - 1, 2, 2, "#fffbe8");
    }
  }

  function drawBanner(ctx, cfg, title, titleColor, lines) {
    const x = 32;
    const y = 74;
    const w = 256;
    const h = 88;
    r(ctx, x + 3, y + 3, w, h, "#03050c");
    r(ctx, x, y, w, h, "#070d1b");
    r(ctx, x, y, w, 2, cfg.theme.accent);
    r(ctx, x, y + h - 2, w, 2, cfg.theme.accent);
    r(ctx, x, y, 2, h, cfg.theme.wallDark);
    r(ctx, x + w - 2, y, 2, h, cfg.theme.wallDark);
    drawDiamond(ctx, x + 14, y + 15, 4, cfg.theme.accent, "#ffffff", cfg.theme.wallDark);
    drawDiamond(ctx, x + w - 14, y + 15, 4, cfg.theme.accent2, "#fff8d6", "#7a4a00");
    txt(ctx, title, W / 2, y + 11, titleColor, 15, "center");
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      txt(ctx, ln.text, W / 2, y + ln.y, ln.color, ln.size || 8, "center");
    }
  }

  function drawBanners(ctx, cfg) {
    if (state === "playing" && introTimer > 0) {
      drawBanner(ctx, cfg, `CAVERN ${level} / ${LEVEL_COUNT}`, "#ffffff", [
        { text: cfg.name, y: 30, color: cfg.theme.accent2, size: 12 },
        { text: cfg.subtitle, y: 47, color: cfg.theme.hudDim, size: 8 },
        { text: cfg.hazardHint, y: 64, color: cfg.theme.accent, size: 8 },
      ]);
    } else if (state === "playing" && clearTimer > 0) {
      drawBanner(ctx, cfg, "CAVERN CLEAR!", cfg.theme.accent2, [
        { text: cfg.clearLine, y: 36, color: cfg.theme.hud, size: 8 },
        { text: `+${clearBonus} BONUS`, y: 55, color: cfg.theme.accent2, size: 10 },
      ]);
    } else if (state === "won") {
      drawBanner(ctx, cfg, "LUMINA SHINES AGAIN!", cfg.theme.accent2, [
        { text: "The guild's lanterns blaze through every cavern.", y: 34, color: cfg.theme.hud, size: 8 },
        { text: "The Crystal Cascade is yours.", y: 46, color: cfg.theme.hud, size: 8 },
        { text: `FINAL SCORE ${score}`, y: 62, color: cfg.theme.accent, size: 10 },
      ]);
    } else if (state === "over") {
      drawBanner(ctx, cfg, "THE LANTERNS FADE", "#ff9ec2", [
        { text: "The cascade falls silent in the deep.", y: 34, color: cfg.theme.hudDim, size: 8 },
        { text: "Relight the caverns and try again.", y: 46, color: cfg.theme.hudDim, size: 8 },
        { text: `SCORE ${score}  -  CAVERN ${level}/${LEVEL_COUNT}`, y: 62, color: cfg.theme.hud, size: 9 },
      ]);
    }
  }

  function drawToast(ctx) {
    if (!effectToast) return;
    const text = effectToast.text;
    const w = Math.max(84, text.length * 6 + 20);
    const x = Math.round((W - w) / 2);
    const y = 178;
    const bar = clamp(effectToast.timer / 1.4, 0, 1);
    r(ctx, x, y, w, 18, "#040812");
    r(ctx, x, y, w, 1, effectToast.color);
    r(ctx, x, y + 17, w, 1, effectToast.color);
    r(ctx, x + 3, y + 15, (w - 6) * bar, 1, effectToast.color);
    txt(ctx, text, W / 2, y + 4, effectToast.color, 9, "center");
  }

  function renderPlayfield(ctx) {
    const cfg = currentCfg();
    const th = cfg.theme;
    drawBackground(ctx, cfg);
    drawIcicles(ctx, cfg);

    // Crystals and core.
    for (let i = 0; i < bricks.length; i++) {
      const br = bricks[i];
      if (!br.alive) continue;
      if (br.kind === "core") {
        drawCore(ctx, br, cfg.corePal);
      } else {
        drawBrick(ctx, br, brickPalette(br, cfg), cfg);
      }
    }

    drawDeflector(ctx, cfg);
    drawPickups(ctx);

    // Shatter bolts.
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      r(ctx, b.x - 2, b.y - 2, 4, 7, "#ff6fb5");
      r(ctx, b.x - 1, b.y - 2, 2, 9, "#ffe0f2");
      r(ctx, b.x - 1, b.y + 2, 2, 5, "#ffffff");
    }

    // Particles.
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }

    drawPaddle(ctx, cfg);
    drawBalls(ctx);

    // HUD is drawn last so crystals never cover it.
    drawHud(ctx, cfg);
    drawToast(ctx);
    drawBanners(ctx, cfg);
  }

  reset(seed);

  return {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      startRunInternal();
    },
    update(input, dt) {
      updateGame(input, dt);
    },
    render(ctx) {
      if (!ctx) return;
      if (state === "title") {
        drawTitle(ctx);
      } else {
        renderPlayfield(ctx);
      }
    },
    getState() {
      return {
        state,
        score,
        level,
        levels: LEVEL_COUNT,
        lives,
        label: `LV ${level}/${LEVEL_COUNT}  SCORE ${score}  LIVES ${lives}`,
        message,
      };
    },
  };
}
