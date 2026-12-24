// LDL-004 Drift Sector — Drift Sector: salvage pilot Nova in the Kuiper scrapyard.
// Left/Right rotate, Up thrusts, Down brakes/reverses, A fires.
// Original pixel-art cartridge with title screen, three zones, salvage beacons,
// hunter drones, mines, gravity well and the Forged Core boss.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { beep } from "../engine/audio.js";

const W = 320;
const H = 240;
const X0 = 6;
const X1 = 314;
const Y0 = 26;
const Y1 = 227;
const FW = X1 - X0;
const FH = Y1 - Y0;
const SHIP_R = 6;
const ROT_SPEED = 3.5;
const THRUST = 158;
const RETRO = 58;
const MAX_SPEED = 215;
const FIRE_COOLDOWN = 0.22;
const RAPID_FACTOR = 0.45;
const BULLET_SPEED = 310;
const BULLET_LIFE = 0.85;
const SHIP_START_X = 160;
const SHIP_START_Y = 126;
const MAX_HULL = 3;

const LOGO_GLYPHS = {
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
};

const PICKUP_TYPES = {
  rapid: { label: "RAPID FIRE", short: "RAPID", color: "#ffe66d", dark: "#7a5a10" },
  shield: { label: "SHIELD ONLINE", short: "SHIELD", color: "#58d6ff", dark: "#134a73" },
  magnet: { label: "SALVAGE MAGNET", short: "MAG", color: "#ff8bd6", dark: "#6b2457" },
  twin: { label: "TWIN SHOT", short: "TWIN", color: "#ff9f4a", dark: "#733a0e" },
  slow: { label: "SLOW TIME", short: "SLOW", color: "#b8a8ff", dark: "#3b2f7a" },
  repair: { label: "HULL REPAIRED", short: "REPAIR", color: "#7dffb3", dark: "#146b5b" },
};
const PICKUP_KEYS = ["rapid", "shield", "magnet", "twin", "slow", "repair"];

const LEVELS = [
  {
    key: "debris",
    name: "DEBRIS BELT",
    tag: "ZONE 1 // OUTER KUIPER RING",
    subtitle: "KUIPER SCRAPYARD // OUTER RING",
    quota: 10,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 4, armored: 0, comets: 0 },
    rockSpeed: [14, 30],
    smallSpeed: [20, 40],
    armorSpeed: [10, 20],
    cometSpeed: [0, 0],
    mines: { initial: 0, max: 0, every: 0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: null,
    boss: null,
    beaconFirst: 2.6,
    beaconEvery: 6.4,
    maxPickups: 2,
    pickupCycle: ["rapid", "shield", "magnet", "twin", "slow", "repair"],
    introLines: [
      "BREAK THE DRIFTING DEBRIS AND HAUL",
      "EVERY SALVAGE CELL HOME TO NOVA.",
    ],
    objectiveLine: "CLEAR ALL ROCKS + COLLECT 10 SALVAGE",
    clearTitle: "SECTOR CLEARED",
    clearLine: "DEBRIS BELT STRIPPED CLEAN",
    nextLine: "NEXT: COMET RUN",
    pal: {
      bg: "#060914",
      field: "#070b18",
      starA: "#1a2742",
      starB: "#334b7d",
      streakA: "#0b1730",
      streakB: "#12264a",
      border: "#243b66",
      bracket: "#4b7fc2",
      rockDark: "#3a4767",
      rockMain: "#7d8fb5",
      rockLight: "#c2d0ee",
      rock2Dark: "#4a3b63",
      rock2Main: "#9a82c2",
      rock2Light: "#d8c8f2",
      armorDark: "#39465c",
      armorMain: "#8fa3bf",
      armorLight: "#e4eefc",
      armorGlow: "#ffb347",
      cometDark: "#2a5c7a",
      cometMain: "#8fe4ff",
      cometLight: "#e8fbff",
      cometTrail: "#3fa7d6",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#7d93bd",
      panel: "#0a1226",
      panelEdge: "#4b7fc2",
      accent: "#59e6ff",
      danger: "#ff5548",
      mineBody: "#2a3145",
      mineLight: "#ff5548",
      hunterDark: "#3a233f",
      hunterMain: "#c06bd6",
      hunterLight: "#ffd6ff",
      hunterEye: "#ff5548",
      wellA: "#4b2a6b",
      wellB: "#a45bff",
      wellCore: "#160a26",
    },
  },
  {
    key: "comet",
    name: "COMET RUN",
    tag: "ZONE 2 // TAIL OF HALLEY-9",
    subtitle: "TAIL OF HALLEY-9 // ICE LANE",
    quota: 12,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 2, small: 2, armored: 2, comets: 4 },
    rockSpeed: [16, 30],
    smallSpeed: [22, 40],
    armorSpeed: [12, 22],
    cometSpeed: [52, 80],
    mines: { initial: 3, max: 3, every: 0 },
    hunters: { count: 4, first: 2.6, every: 5.0 },
    gravity: null,
    boss: null,
    beaconFirst: 2.0,
    beaconEvery: 4.8,
    maxPickups: 2,
    pickupCycle: ["twin", "rapid", "slow", "shield", "magnet", "repair"],
    introLines: [
      "ICE COMETS STREAK THE LANE. MINES AND",
      "HUNTER DRONES GUARD THE SALVAGE.",
    ],
    objectiveLine: "CLEAR ROCKS + HAUL 12 SALVAGE + SCRAP 4 HUNTERS",
    clearTitle: "COMET RUN CLEARED",
    clearLine: "HUNTER PACK SCRAPPED",
    nextLine: "NEXT: FORGE SINGULARITY",
    pal: {
      bg: "#0a0716",
      field: "#110b22",
      starA: "#2a2350",
      starB: "#6b5bb5",
      streakA: "#1d2c55",
      streakB: "#4c3b86",
      border: "#46357d",
      bracket: "#ffb86b",
      rockDark: "#3c3a63",
      rockMain: "#8e8ac2",
      rockLight: "#dedcf7",
      rock2Dark: "#4d3560",
      rock2Main: "#a578c2",
      rock2Light: "#edd6f7",
      armorDark: "#4a3b2f",
      armorMain: "#b08a55",
      armorLight: "#ffe6b0",
      armorGlow: "#ffb347",
      cometDark: "#285b7d",
      cometMain: "#8fe4ff",
      cometLight: "#f0fdff",
      cometTrail: "#ff9f5a",
      hudHull: "#ffa07a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#a99bd6",
      panel: "#140a2a",
      panelEdge: "#b06bff",
      accent: "#ffb86b",
      danger: "#ff5a55",
      mineBody: "#2e2748",
      mineLight: "#ff5548",
      hunterDark: "#3a1e4a",
      hunterMain: "#e06bd6",
      hunterLight: "#ffd6ff",
      hunterEye: "#ff5548",
      wellA: "#3b2a6b",
      wellB: "#8a6bff",
      wellCore: "#120a2a",
    },
  },
  {
    key: "forge",
    name: "FORGE SINGULARITY",
    tag: "ZONE 3 // CORE OF THE KUIPER FORGE",
    subtitle: "CORE OF THE KUIPER FORGE",
    quota: 14,
    startX: 160,
    startY: 198,
    rocks: { large: 3, small: 2, armored: 3, comets: 2 },
    rockSpeed: [14, 26],
    smallSpeed: [18, 34],
    armorSpeed: [10, 18],
    cometSpeed: [50, 76],
    mines: { initial: 2, max: 3, every: 10.0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: { x: 160, y: 104, strength: 38, range: 175, coreR: 11 },
    boss: { hp: 26, orbitR: 44, orbitSpeed: 0.32 },
    beaconFirst: 1.6,
    beaconEvery: 4.6,
    maxPickups: 3,
    pickupCycle: ["repair", "shield", "rapid", "twin", "magnet", "slow"],
    introLines: [
      "THE FORGE CORE SPINS UP AT THE WELL.",
      "FIGHT ITS GRAVITY. SHATTER THE CORE.",
    ],
    objectiveLine: "CLEAR THE FIELD + HAUL 14 SALVAGE + KILL THE CORE",
    clearTitle: "FORGE SILENCED",
    clearLine: "KUIPER SCRAPYARD RECLAIMED",
    nextLine: "CONTRACT CLOSED",
    pal: {
      bg: "#120507",
      field: "#1a0808",
      starA: "#4a1c1c",
      starB: "#b5502a",
      streakA: "#35100e",
      streakB: "#702011",
      border: "#6b2418",
      bracket: "#ffb347",
      rockDark: "#4a2f2a",
      rockMain: "#9c6b4f",
      rockLight: "#f0c9a0",
      rock2Dark: "#3f3027",
      rock2Main: "#866a54",
      rock2Light: "#d6b79a",
      armorDark: "#3b2a26",
      armorMain: "#9a7a66",
      armorLight: "#ffd9b0",
      armorGlow: "#ff7a2a",
      cometDark: "#2e4f66",
      cometMain: "#8fd8ff",
      cometLight: "#ecfbff",
      cometTrail: "#ff7a2a",
      hudHull: "#ff9f8a",
      hudSalvage: "#ffd166",
      hudScore: "#ffe66d",
      hudDim: "#b88a78",
      panel: "#220b0b",
      panelEdge: "#ff7a2a",
      accent: "#ffb347",
      danger: "#ff4a3a",
      mineBody: "#33201f",
      mineLight: "#ff5548",
      hunterDark: "#3a1e1a",
      hunterMain: "#e06b4a",
      hunterLight: "#ffd6c2",
      hunterEye: "#ff5548",
      wellA: "#5a1a10",
      wellB: "#ff8a2a",
      wellCore: "#1a0202",
    },
  },
];

const SHIP_PARTS = [
  { x: -7, y: 0, s: 3, c: "#256a99" },
  { x: -6, y: -2, s: 3, c: "#256a99" },
  { x: -6, y: 2, s: 3, c: "#256a99" },
  { x: -2, y: -5, s: 4, c: "#2e9bd6" },
  { x: -2, y: 5, s: 4, c: "#2e9bd6" },
  { x: 0, y: 0, s: 6, c: "#5fd0ff" },
  { x: 4, y: 0, s: 5, c: "#9eeeff" },
  { x: 8, y: 0, s: 4, c: "#f2fdff" },
];

function r(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(
    Math.round(x),
    Math.round(y),
    Math.max(1, Math.round(w)),
    Math.max(1, Math.round(h)),
  );
}

function txt(ctx, str, x, y, color, size = 10, align = "left") {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(str, Math.round(x), Math.round(y));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapEntity(e, margin = 0) {
  if (e.x < X0 - margin) e.x += FW;
  else if (e.x > X1 + margin) e.x -= FW;
  if (e.y < Y0 - margin) e.y += FH;
  else if (e.y > Y1 + margin) e.y -= FH;
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createGame({ seed = 1 } = {}) {
  let rng = createRng(seed);
  let baseSeed = seed;

  let state = "title";
  let phase = "play";
  let score = 0;
  let hull = MAX_HULL;
  let message = "";
  let elapsed = 0;
  let levelIndex = 0;
  let config = LEVELS[0];
  let pal = config.pal;
  let collected = 0;
  let quota = config.quota;
  let salvageTotal = 0;

  let ship = {
    x: SHIP_START_X,
    y: SHIP_START_Y,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    thrusting: false,
    invuln: 0,
  };
  let fireCooldown = 0;
  let asteroids = [];
  let bullets = [];
  let enemyShots = [];
  let salvage = [];
  let pickups = [];
  let mines = [];
  let hunters = [];
  let particles = [];
  let explosions = [];
  let floaters = [];
  let gravity = null;
  let boss = null;
  let bossSpawned = false;
  let bossDefeated = false;
  let huntersTotal = 0;
  let huntersSpawned = 0;
  let huntersKilled = 0;
  let hunterTimer = 0;
  let mineTimer = 0;
  let beaconTimer = 0;
  let pickupIndex = 0;
  let rapidTimer = 0;
  let twinTimer = 0;
  let magnetTimer = 0;
  let slowTimer = 0;
  let shieldCharges = 0;
  let toastText = "";
  let toastTimer = 0;
  let bannerKind = "";
  let bannerTimer = 0;
  let bannerTitle = "";
  let bannerSub = "";
  let bannerLines = [];
  let bannerBonus = 0;
  let animTime = 0;
  let titleTime = 0;

  function clearCollections() {
    asteroids = [];
    bullets = [];
    enemyShots = [];
    salvage = [];
    pickups = [];
    mines = [];
    hunters = [];
    particles = [];
    explosions = [];
    floaters = [];
  }

  function resetPowerups() {
    rapidTimer = 0;
    twinTimer = 0;
    magnetTimer = 0;
    slowTimer = 0;
    shieldCharges = 0;
  }

  function makeAsteroidShape(radius) {
    const points = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const d = radius * (0.45 + rng.next() * 0.4);
      points.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        s: radius >= 13 ? 5 : 3,
        light: i % 3 === 0,
      });
    }
    return points;
  }

  function addAsteroid(x, y, size, vx, vy, kind = "rock") {
    let radius = 8;
    let hp = 1;
    let variant = 0;
    if (kind === "rock") {
      radius = size === 2 ? 16 : 8;
      variant = rng.next() < 0.5 ? 0 : 1;
    } else if (kind === "armored") {
      radius = 13;
      hp = 3;
      variant = 2;
    } else if (kind === "comet") {
      radius = 8;
      hp = 1;
      variant = 3;
    }
    asteroids.push({
      x,
      y,
      vx,
      vy,
      size,
      kind,
      r: radius,
      hp,
      maxHp: hp,
      rot: rng.next() * Math.PI * 2,
      spin: (rng.next() * 2 - 1) * (kind === "comet" ? 2.6 : 1.3),
      shape: makeAsteroidShape(radius),
      variant,
      hitFlash: 0,
    });
  }

  function pickSpawnPoint(radius, away = 70) {
    const margin = radius + 3;
    const sx = ship ? ship.x : SHIP_START_X;
    const sy = ship ? ship.y : SHIP_START_Y;
    for (let attempt = 0; attempt < 160; attempt++) {
      const x = X0 + margin + rng.next() * Math.max(4, FW - margin * 2);
      const y = Y0 + margin + rng.next() * Math.max(4, FH - margin * 2);
      if (dist2(x, y, sx, sy) < away * away) continue;
      let ok = true;
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const need = radius + a.r + 8;
        if (dist2(x, y, a.x, a.y) < need * need) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (let i = 0; i < mines.length; i++) {
        const m = mines[i];
        const need = radius + 16;
        if (dist2(x, y, m.x, m.y) < need * need) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (gravity && dist2(x, y, gravity.x, gravity.y) < (radius + 14) * (radius + 14)) {
        continue;
      }
      if (ok) return { x, y };
    }
    return {
      x: X0 + 40 + rng.next() * Math.max(1, FW - 80),
      y: Y0 + 40 + rng.next() * Math.max(1, FH - 80),
    };
  }

  function placeRock(kind, size, speedRange) {
    const radius = kind === "armored" ? 13 : size === 2 ? 16 : 8;
    const pos = pickSpawnPoint(radius, 72);
    const a = rng.next() * Math.PI * 2;
    const sp = speedRange[0] + rng.next() * Math.max(0, speedRange[1] - speedRange[0]);
    addAsteroid(pos.x, pos.y, size, Math.cos(a) * sp, Math.sin(a) * sp, kind);
    if (kind === "rock" && size === 2) salvageTotal += 2;
    else if (kind === "armored") salvageTotal += 2;
    else salvageTotal += 1;
  }

  function spawnParticles(x, y, colors, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.next() * 0.5;
      const sp = speed * (0.4 + rng.next() * 0.8);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.28 + rng.next() * 0.25,
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function spawnExplosion(x, y, colors, count, speed, radius) {
    explosions.push({ x, y, t: 0, max: 0.36, radius, colors });
    spawnParticles(x, y, colors, count, speed);
  }

  function addFloater(text, x, y, color) {
    floaters.push({ x, y, vy: 18, life: 0.8, max: 0.8, text, color });
  }

  function spawnPickup(type, x, y, vx = 0, vy = 0, life = 14) {
    pickups.push({
      type,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      phase: rng.next() * Math.PI * 2,
    });
  }

  function maybeDropPickup(x, y, chance) {
    if (pickups.length >= 4) return;
    if (rng.next() < chance) {
      const type = PICKUP_KEYS[rng.int(0, PICKUP_KEYS.length - 1)];
      const a = rng.next() * Math.PI * 2;
      const sp = 12 + rng.next() * 16;
      spawnPickup(type, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 13);
    }
  }

  function spawnBeacon() {
    const cycle = config.pickupCycle;
    const type = cycle[pickupIndex % cycle.length];
    pickupIndex += 1;
    const pos = pickSpawnPoint(12, 52);
    const a = rng.next() * Math.PI * 2;
    const sp = 14 + rng.next() * 18;
    spawnPickup(type, pos.x, pos.y, Math.cos(a) * sp, Math.sin(a) * sp, 15);
  }

  function spawnMine(x, y, drift = true) {
    const a = rng.next() * Math.PI * 2;
    const sp = drift ? 8 + rng.next() * 14 : 0;
    mines.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      r: 7,
      phase: rng.next() * Math.PI * 2,
      hitFlash: 0,
    });
  }

  function spawnHunter() {
    const pos = pickSpawnPoint(12, 96);
    const a = rng.next() * Math.PI * 2;
    hunters.push({
      x: pos.x,
      y: pos.y,
      vx: Math.cos(a) * 20,
      vy: Math.sin(a) * 20,
      r: 10,
      hp: 2,
      maxHp: 2,
      angle: a,
      fireTimer: 0.9 + rng.next() * 0.9,
      hitFlash: 0,
      phase: rng.next() * Math.PI * 2,
    });
    huntersSpawned += 1;
  }

  function spawnBoss() {
    bossSpawned = true;
    const gc = gravity || { x: W / 2, y: 110 };
    let a = Math.atan2(ship.y - gc.y, ship.x - gc.x) + Math.PI;
    if (!Number.isFinite(a)) a = 0;
    const orbitR = config.boss.orbitR;
    const bx = clamp(gc.x + Math.cos(a) * orbitR, X0 + 30, X1 - 30);
    const by = clamp(gc.y + Math.sin(a) * orbitR, Y0 + 26, Y1 - 26);
    boss = {
      x: bx,
      y: by,
      r: 22,
      hp: config.boss.hp,
      maxHp: config.boss.hp,
      orbitA: a,
      orbitR,
      orbitSpeed: config.boss.orbitSpeed,
      fireTimer: 1.7,
      hitFlash: 0,
      spawnTimer: 1.6,
      phase: rng.next() * Math.PI * 2,
      shotFlip: 0,
    };
    toastText = "WARNING // FORGED CORE";
    toastTimer = 2.0;
    beep(110, 0.28, { slide: 70, gain: 0.045, type: "sawtooth" });
  }

  function loadLevel(index, showBanner) {
    levelIndex = index;
    config = LEVELS[index];
    pal = config.pal;
    phase = "play";
    collected = 0;
    quota = config.quota;
    salvageTotal = 0;
    clearCollections();
    gravity = config.gravity ? { ...config.gravity } : null;
    boss = null;
    bossSpawned = false;
    bossDefeated = false;
    huntersTotal = config.hunters.count;
    huntersSpawned = 0;
    huntersKilled = 0;
    hunterTimer = config.hunters.count > 0 ? config.hunters.first : 0;
    mineTimer = config.mines.every > 0 ? config.mines.every : 0;
    beaconTimer = config.beaconFirst;
    pickupIndex = 0;
    resetPowerups();
    fireCooldown = 0;
    toastText = "";
    toastTimer = 0;
    bannerKind = showBanner ? "intro" : "";
    bannerTimer = showBanner ? 2.6 : 0;
    bannerTitle = config.name;
    bannerSub = config.subtitle;
    bannerLines = config.introLines.slice();
    bannerBonus = 0;
    message = "";
    ship = {
      x: config.startX,
      y: config.startY,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrusting: false,
      invuln: 1.5,
    };

    const rc = config.rocks;
    for (let i = 0; i < rc.large; i++) placeRock("rock", 2, config.rockSpeed);
    for (let i = 0; i < rc.small; i++) placeRock("rock", 1, config.smallSpeed);
    for (let i = 0; i < rc.armored; i++) placeRock("armored", 2, config.armorSpeed);
    for (let i = 0; i < rc.comets; i++) placeRock("comet", 1, config.cometSpeed);

    for (let i = 0; i < config.mines.initial; i++) {
      const pos = pickSpawnPoint(9, 84);
      spawnMine(pos.x, pos.y, true);
    }
  }

  function startRunInternal(showIntroBanner) {
    rng = createRng(baseSeed);
    state = "playing";
    score = 0;
    hull = MAX_HULL;
    message = "";
    elapsed = 0;
    levelIndex = 0;
    titleTime = 0;
    animTime = 0;
    bannerKind = "";
    bannerTimer = 0;
    bannerTitle = "";
    bannerSub = "";
    bannerLines = [];
    bannerBonus = 0;
    loadLevel(0, showIntroBanner);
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
    hull = MAX_HULL;
    message = "";
    elapsed = 0;
    levelIndex = 0;
    config = LEVELS[0];
    pal = config.pal;
    collected = 0;
    quota = config.quota;
    salvageTotal = 0;
    clearCollections();
    gravity = null;
    boss = null;
    bossSpawned = false;
    bossDefeated = false;
    huntersTotal = 0;
    huntersSpawned = 0;
    huntersKilled = 0;
    hunterTimer = 0;
    mineTimer = 0;
    beaconTimer = 0;
    pickupIndex = 0;
    resetPowerups();
    fireCooldown = 0;
    toastText = "";
    toastTimer = 0;
    bannerKind = "";
    bannerTimer = 0;
    bannerTitle = "";
    bannerSub = "";
    bannerLines = [];
    bannerBonus = 0;
    animTime = 0;
    titleTime = 0;
    ship = {
      x: SHIP_START_X,
      y: SHIP_START_Y,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrusting: false,
      invuln: 0,
    };

    if (state === "playing") startRunInternal(false);
  }

  function startRun() {
    startRunInternal(true);
  }

  function slowFactor() {
    return slowTimer > 0 ? 0.42 : 1;
  }

  function applyWellPull(e, mult, step) {
    if (!gravity) return;
    const dx = gravity.x - e.x;
    const dy = gravity.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d <= 0.001 || d > gravity.range) return;
    const pull = gravity.strength * mult * (1 - d / gravity.range);
    e.vx += (dx / d) * pull * step;
    e.vy += (dy / d) * pull * step;
  }

  function dropSalvage(x, y, vx, vy) {
    salvage.push({
      x,
      y,
      vx,
      vy,
      phase: rng.next() * Math.PI * 2,
    });
  }

  function breakAsteroid(ast, index, bulletAngle) {
    asteroids.splice(index, 1);
    const bx = Math.cos(bulletAngle + Math.PI / 2);
    const by = Math.sin(bulletAngle + Math.PI / 2);
    if (ast.kind === "rock" && ast.size === 2) {
      score += 20;
      for (let s = -1; s <= 1; s += 2) {
        const vx = ast.vx + bx * s * 28 + (rng.next() - 0.5) * 18;
        const vy = ast.vy + by * s * 28 + (rng.next() - 0.5) * 18;
        addAsteroid(ast.x + bx * s * 7, ast.y + by * s * 7, 1, vx, vy, "rock");
      }
      spawnParticles(ast.x, ast.y, [pal.rockLight, pal.rockMain, "#ffd166"], 8, 85);
      beep(180, 0.05, { gain: 0.02 });
    } else if (ast.kind === "armored") {
      score += 30;
      for (let s = -1; s <= 1; s += 2) {
        dropSalvage(
          ast.x + bx * s * 4,
          ast.y + by * s * 4,
          ast.vx * 0.3 + bx * s * 24,
          ast.vy * 0.3 + by * s * 24,
        );
      }
      spawnParticles(ast.x, ast.y, [pal.armorLight, pal.armorGlow, "#ffd166", pal.armorMain], 14, 105);
      spawnExplosion(ast.x, ast.y, [pal.armorGlow, pal.armorLight], 8, 90, 20);
      addFloater("+30", ast.x, ast.y - 10, pal.armorLight);
      maybeDropPickup(ast.x, ast.y, 0.4);
      beep(150, 0.1, { slide: 80, gain: 0.035 });
    } else if (ast.kind === "comet") {
      score += 15;
      dropSalvage(ast.x, ast.y, ast.vx * 0.28, ast.vy * 0.28);
      spawnParticles(ast.x, ast.y, [pal.cometLight, pal.cometMain, pal.cometTrail], 12, 105);
      addFloater("+15", ast.x, ast.y - 10, pal.cometLight);
      maybeDropPickup(ast.x, ast.y, 0.26);
      beep(420, 0.05, { slide: 620, gain: 0.025 });
    } else {
      score += 10;
      dropSalvage(ast.x, ast.y, ast.vx * 0.35, ast.vy * 0.35);
      spawnParticles(ast.x, ast.y, ["#7dffb3", "#d8fff0", pal.rockLight], 9, 90);
      maybeDropPickup(ast.x, ast.y, 0.1);
      beep(260, 0.04, { gain: 0.02 });
    }
  }

  function detonateMine(index, byPlayer) {
    const m = mines[index];
    if (!m) return;
    mines.splice(index, 1);
    const blast = 27;
    const inBlast = dist2(ship.x, ship.y, m.x, m.y) <= blast * blast;
    spawnExplosion(m.x, m.y, ["#ffd166", "#ff8b6b", pal.mineLight, "#fff3b0"], 16, 130, 26);
    beep(95, 0.16, { slide: 50, gain: 0.045, type: "sawtooth" });
    if (byPlayer) {
      score += 15;
      addFloater("+15", m.x, m.y - 10, "#ffd166");
      maybeDropPickup(m.x, m.y, 0.28);
    }
    if (inBlast) damageHull(m.x, m.y);
  }

  function destroyHunter(index) {
    const h = hunters[index];
    if (!h) return;
    hunters.splice(index, 1);
    huntersKilled += 1;
    score += 60;
    spawnExplosion(h.x, h.y, [pal.hunterLight, pal.hunterMain, "#ffd166", "#ff8b6b"], 16, 120, 24);
    addFloater("+60", h.x, h.y - 10, pal.hunterLight);
    maybeDropPickup(h.x, h.y, 0.55);
    beep(210, 0.12, { slide: 90, gain: 0.04 });
  }

  function damageBoss(dmg, bx, by) {
    if (!boss || bossDefeated || boss.spawnTimer > 0) return;
    boss.hp -= dmg;
    boss.hitFlash = 0.1;
    score += 5;
    spawnParticles(bx, by, ["#ffd166", "#ff8b6b", "#fff3b0", pal.armorLight], 4, 65);
    if (boss.hp <= 0) {
      boss.hp = 0;
      bossDefeated = true;
      score += 300;
      addFloater("+300", boss.x, boss.y - 20, "#ffd166");
      spawnExplosion(boss.x, boss.y, ["#fff3b0", "#ffd166", "#ff8b6b", pal.wellB], 34, 150, 52);
      spawnPickup("repair", boss.x, boss.y, 0, 0, 16);
      if (pickups.length < 4) spawnPickup("magnet", boss.x + 8, boss.y - 8, -10, 8, 16);
      beep(90, 0.4, { slide: 40, gain: 0.06, type: "sawtooth" });
    } else {
      beep(300, 0.035, { gain: 0.018 });
    }
  }

  function damageHull(sourceX, sourceY) {
    if (ship.invuln > 0 || state !== "playing") return;
    let nx = ship.x - sourceX;
    let ny = ship.y - sourceY;
    const d = Math.hypot(nx, ny);
    if (d > 0.001) {
      nx /= d;
      ny /= d;
    } else {
      nx = -Math.cos(ship.angle);
      ny = -Math.sin(ship.angle);
    }
    if (shieldCharges > 0) {
      shieldCharges -= 1;
      ship.invuln = 1.5;
      ship.x += nx * 6;
      ship.y += ny * 6;
      wrapEntity(ship);
      ship.vx += nx * 90;
      ship.vy += ny * 90;
      spawnParticles(ship.x, ship.y, ["#58d6ff", "#e8fbff", "#9eeeff"], 12, 110);
      spawnExplosion(ship.x, ship.y, ["#58d6ff", "#e8fbff"], 6, 70, 18);
      toastText = "SHIELD ABSORBED";
      toastTimer = 1.25;
      beep(240, 0.12, { slide: 130, gain: 0.035 });
      return;
    }
    hull -= 1;
    ship.invuln = 1.8;
    ship.x += nx * 8;
    ship.y += ny * 8;
    wrapEntity(ship);
    ship.vx += nx * 150;
    ship.vy += ny * 150;
    const sp = Math.hypot(ship.vx, ship.vy);
    if (sp > MAX_SPEED) {
      ship.vx = (ship.vx / sp) * MAX_SPEED;
      ship.vy = (ship.vy / sp) * MAX_SPEED;
    }
    spawnParticles(ship.x, ship.y, ["#ff8b6b", "#ffd166", "#ff5548"], 10, 105);
    beep(150, 0.16, { slide: 64, gain: 0.045, type: "sawtooth" });
    if (hull <= 0) {
      hull = 0;
      state = "over";
      message = "HULL BREACHED // NOVA ADRIFT";
      spawnExplosion(ship.x, ship.y, ["#fff3b0", "#ffd166", "#ff8b6b", "#ff5548"], 28, 140, 40);
    }
  }

  function collectPickup(p, index) {
    pickups.splice(index, 1);
    const def = PICKUP_TYPES[p.type];
    let bonus = 50;
    if (p.type === "rapid") rapidTimer = Math.max(rapidTimer, 8);
    else if (p.type === "shield") shieldCharges = Math.min(2, shieldCharges + 1);
    else if (p.type === "magnet") magnetTimer = Math.max(magnetTimer, 9);
    else if (p.type === "twin") twinTimer = Math.max(twinTimer, 9);
    else if (p.type === "slow") slowTimer = Math.max(slowTimer, 5);
    else if (p.type === "repair") {
      if (hull < MAX_HULL) hull += 1;
      else bonus += 100;
    }
    score += bonus;
    toastText = def.label;
    toastTimer = 1.5;
    addFloater(def.label, ship.x, ship.y - 14, def.color);
    spawnParticles(p.x, p.y, [def.color, "#ffffff", def.dark], 11, 90);
    spawnExplosion(p.x, p.y, [def.color, "#ffffff"], 6, 75, 20);
    beep(760, 0.08, { slide: 1200, gain: 0.035 });
  }

  function fireWeapon() {
    const dx = Math.cos(ship.angle);
    const dy = Math.sin(ship.angle);
    const px = -dy;
    const py = dx;
    if (twinTimer > 0) {
      for (let s = -1; s <= 1; s += 2) {
        const ang = ship.angle + s * 0.12;
        bullets.push({
          x: ship.x + dx * 8 + px * s * 4,
          y: ship.y + dy * 8 + py * s * 4,
          vx: Math.cos(ang) * BULLET_SPEED + ship.vx * 0.25,
          vy: Math.sin(ang) * BULLET_SPEED + ship.vy * 0.25,
          life: BULLET_LIFE,
        });
      }
    } else {
      bullets.push({
        x: ship.x + dx * 9,
        y: ship.y + dy * 9,
        vx: dx * BULLET_SPEED + ship.vx * 0.25,
        vy: dy * BULLET_SPEED + ship.vy * 0.25,
        life: BULLET_LIFE,
      });
    }
    fireCooldown = rapidTimer > 0 ? FIRE_COOLDOWN * RAPID_FACTOR : FIRE_COOLDOWN;
    spawnParticles(ship.x + dx * 9, ship.y + dy * 9, ["#fff3b0", "#ffb347"], 2, 25);
    beep(640, 0.025, { gain: 0.012 });
  }

  function updateBullets(step, f) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * step;
      b.y += b.vy * step;
      applyWellPull(b, 0.32, step);
      wrapEntity(b);
      b.life -= step;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }
      const angle = Math.atan2(b.vy, b.vx);
      let removed = false;
      for (let j = asteroids.length - 1; j >= 0; j--) {
        const a = asteroids[j];
        if (dist2(b.x, b.y, a.x, a.y) <= (a.r + 2) * (a.r + 2)) {
          bullets.splice(i, 1);
          removed = true;
          if (a.hp > 1) {
            a.hp -= 1;
            a.hitFlash = 0.12;
            score += 5;
            spawnParticles(b.x, b.y, [pal.armorLight, pal.armorGlow, "#ffffff"], 5, 70);
            beep(340, 0.03, { slide: 260, gain: 0.018 });
          } else {
            breakAsteroid(a, j, angle);
          }
          break;
        }
      }
      if (removed) continue;
      for (let j = mines.length - 1; j >= 0; j--) {
        const m = mines[j];
        if (dist2(b.x, b.y, m.x, m.y) <= (m.r + 3) * (m.r + 3)) {
          bullets.splice(i, 1);
          removed = true;
          detonateMine(j, true);
          break;
        }
      }
      if (removed) {
        if (state !== "playing") return;
        continue;
      }
      for (let j = hunters.length - 1; j >= 0; j--) {
        const h = hunters[j];
        if (dist2(b.x, b.y, h.x, h.y) <= (h.r + 2) * (h.r + 2)) {
          bullets.splice(i, 1);
          removed = true;
          if (h.hp > 1) {
            h.hp -= 1;
            h.hitFlash = 0.12;
            score += 5;
            spawnParticles(b.x, b.y, [pal.hunterLight, pal.hunterEye], 5, 70);
            beep(380, 0.03, { slide: 280, gain: 0.018 });
          } else {
            destroyHunter(j);
          }
          break;
        }
      }
      if (removed) continue;
      if (
        boss &&
        !bossDefeated &&
        boss.spawnTimer <= 0 &&
        dist2(b.x, b.y, boss.x, boss.y) <= (boss.r + 2) * (boss.r + 2)
      ) {
        bullets.splice(i, 1);
        damageBoss(1, b.x, b.y);
      }
    }
  }

  function updateEnemyShots(step, f) {
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.x += s.vx * step * f;
      s.y += s.vy * step * f;
      wrapEntity(s);
      s.life -= step;
      if (s.life <= 0) {
        enemyShots.splice(i, 1);
        continue;
      }
      if (ship.invuln <= 0 && dist2(s.x, s.y, ship.x, ship.y) <= (s.r + SHIP_R) * (s.r + SHIP_R)) {
        enemyShots.splice(i, 1);
        damageHull(s.x, s.y);
        if (state !== "playing") return;
      }
    }
  }

  function updateMines(step, f) {
    for (let i = mines.length - 1; i >= 0; i--) {
      const m = mines[i];
      m.x += m.vx * step * f;
      m.y += m.vy * step * f;
      wrapEntity(m);
      m.hitFlash = Math.max(0, m.hitFlash - step);
      const triggerR = 18;
      if (dist2(ship.x, ship.y, m.x, m.y) <= triggerR * triggerR) {
        detonateMine(i, false);
        if (state !== "playing") return;
      }
    }
  }

  function fireHunterShot(h) {
    const dx = ship.x - h.x;
    const dy = ship.y - h.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d;
    const ny = dy / d;
    enemyShots.push({
      x: h.x + nx * 10,
      y: h.y + ny * 10,
      vx: nx * 92,
      vy: ny * 92,
      life: 4.2,
      r: 3,
      boss: false,
    });
    beep(220, 0.04, { gain: 0.014 });
  }

  function updateHunters(step, f) {
    for (let i = 0; i < hunters.length; i++) {
      const h = hunters[i];
      h.hitFlash = Math.max(0, h.hitFlash - step);
      const dx = ship.x - h.x;
      const dy = ship.y - h.y;
      const d = Math.hypot(dx, dy) || 1;
      h.angle = Math.atan2(dy, dx);
      let ax = 0;
      let ay = 0;
      if (d > 98) {
        ax = (dx / d) * 88;
        ay = (dy / d) * 88;
      } else if (d < 54) {
        ax = -(dx / d) * 62;
        ay = -(dy / d) * 62;
      } else {
        const side = Math.sin(h.phase + animTime * 0.8) >= 0 ? 1 : -1;
        ax = (-dy / d) * side * 58;
        ay = (dx / d) * side * 58;
      }
      h.vx += ax * step * f;
      h.vy += ay * step * f;
      const drag = Math.max(0, 1 - 1.35 * step * f);
      h.vx *= drag;
      h.vy *= drag;
      const sp = Math.hypot(h.vx, h.vy);
      if (sp > 74) {
        h.vx = (h.vx / sp) * 74;
        h.vy = (h.vy / sp) * 74;
      }
      h.x += h.vx * step * f;
      h.y += h.vy * step * f;
      wrapEntity(h);
      h.fireTimer -= step * f;
      if (h.fireTimer <= 0) {
        fireHunterShot(h);
        h.fireTimer = 1.8 + rng.next() * 0.8;
      }
    }
  }

  function updateBoss(step, f) {
    if (!boss || bossDefeated) return;
    boss.hitFlash = Math.max(0, boss.hitFlash - step);
    if (boss.spawnTimer > 0) {
      boss.spawnTimer -= step;
      return;
    }
    const gc = gravity || { x: W / 2, y: 110 };
    boss.orbitA += boss.orbitSpeed * step * f;
    boss.x = clamp(gc.x + Math.cos(boss.orbitA) * boss.orbitR, X0 + 26, X1 - 26);
    boss.y = clamp(gc.y + Math.sin(boss.orbitA) * boss.orbitR, Y0 + 24, Y1 - 24);
    boss.fireTimer -= step * f;
    if (boss.fireTimer <= 0) {
      const enraged = boss.hp <= boss.maxHp * 0.5;
      const base = Math.atan2(ship.y - boss.y, ship.x - boss.x);
      const offs = enraged ? [-0.3, 0, 0.3] : [-0.16, 0.16];
      for (let i = 0; i < offs.length; i++) {
        const a = base + offs[i];
        enemyShots.push({
          x: boss.x + Math.cos(a) * 18,
          y: boss.y + Math.sin(a) * 18,
          vx: Math.cos(a) * 96,
          vy: Math.sin(a) * 96,
          life: 4.4,
          r: 4,
          boss: true,
        });
      }
      boss.shotFlip ^= 1;
      if (enraged && boss.shotFlip === 0) {
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + boss.phase;
          enemyShots.push({
            x: boss.x + Math.cos(a) * 18,
            y: boss.y + Math.sin(a) * 18,
            vx: Math.cos(a) * 72,
            vy: Math.sin(a) * 72,
            life: 3.8,
            r: 3,
            boss: true,
          });
        }
      }
      boss.fireTimer = enraged ? 1.15 : 1.6;
      beep(130, 0.08, { slide: 90, gain: 0.026, type: "sawtooth" });
    }
    // Radial burst visual sparks around the core during spawn.
  }

  function updatePickups(step, f) {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= step;
      if (p.life <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      if (magnetTimer > 0) {
        const dx = ship.x - p.x;
        const dy = ship.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 115) {
          p.x += (dx / d) * 120 * step;
          p.y += (dy / d) * 120 * step;
        } else {
          p.x += p.vx * step;
          p.y += p.vy * step;
          wrapEntity(p);
        }
      } else {
        p.x += p.vx * step;
        p.y += p.vy * step;
        wrapEntity(p);
      }
      if (dist2(p.x, p.y, ship.x, ship.y) <= 16 * 16) {
        collectPickup(p, i);
      }
    }
  }

  function updateSalvage(step) {
    for (let i = salvage.length - 1; i >= 0; i--) {
      const s = salvage[i];
      if (magnetTimer > 0) {
        const dx = ship.x - s.x;
        const dy = ship.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 115) {
          s.x += (dx / d) * 135 * step;
          s.y += (dy / d) * 135 * step;
        } else {
          s.x += s.vx * step;
          s.y += s.vy * step;
          wrapEntity(s);
        }
      } else {
        s.x += s.vx * step;
        s.y += s.vy * step;
        wrapEntity(s);
      }
      if (dist2(s.x, s.y, ship.x, ship.y) <= 15 * 15) {
        salvage.splice(i, 1);
        collected += 1;
        score += 25;
        addFloater("+25", s.x, s.y - 8, "#7dffb3");
        spawnParticles(s.x, s.y, ["#7dffb3", "#e8fff5", "#3df2c8"], 7, 70);
        beep(540, 0.045, { slide: 780, gain: 0.024 });
      }
    }
  }

  function updateEffects(step) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= step;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
    }
    for (let i = explosions.length - 1; i >= 0; i--) {
      const e = explosions[i];
      e.t += step;
      if (e.t >= e.max) {
        explosions.splice(i, 1);
      }
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i];
      fl.life -= step;
      if (fl.life <= 0) {
        floaters.splice(i, 1);
        continue;
      }
      fl.y -= fl.vy * step;
    }
  }

  function triggerLevelClear() {
    phase = "clear";
    const last = levelIndex >= LEVELS.length - 1;
    bannerBonus = 100 * (levelIndex + 1) + hull * 25;
    score += bannerBonus;
    bannerKind = "clear";
    bannerTimer = 2.4;
    bannerTitle = last ? "FORGE SILENCED" : config.clearTitle;
    bannerSub = last ? "CONTRACT COMPLETE" : config.clearLine;
    bannerLines = last
      ? ["THE FORGED CORE IS SCRAP.", "NOVA TURNS FOR HOME."]
      : [config.clearLine, config.nextLine];
    message = bannerTitle;
    addFloater(`+${bannerBonus}`, ship.x, ship.y - 18, pal.hudScore);
    spawnExplosion(ship.x, ship.y, [pal.accent, "#ffffff", pal.hudScore], 10, 85, 26);
    beep(660, 0.12, { slide: 990, gain: 0.04 });
  }

  function finishClear() {
    if (levelIndex >= LEVELS.length - 1) {
      state = "won";
      phase = "play";
      bannerKind = "";
      bannerTimer = 0;
      message = "CONTRACT CLOSED // NOVA RETURNS TO PORT";
      return;
    }
    levelIndex += 1;
    loadLevel(levelIndex, true);
  }

  function checkObjective() {
    if (state !== "playing" || phase !== "play") return;
    if (config.boss && !bossSpawned && asteroids.length === 0) {
      spawnBoss();
    }
    if (collected < quota) return;
    if (asteroids.length > 0) return;
    if (config.boss) {
      if (!bossDefeated) return;
      triggerLevelClear();
      return;
    }
    if (config.hunters.count > 0) {
      if (huntersSpawned < config.hunters.count) return;
      if (hunters.length > 0) return;
    }
    triggerLevelClear();
  }

  function updatePlay(input, step) {
    const f = slowFactor();

    ship.invuln = Math.max(0, ship.invuln - step);
    fireCooldown = Math.max(0, fireCooldown - step);
    rapidTimer = Math.max(0, rapidTimer - step);
    twinTimer = Math.max(0, twinTimer - step);
    magnetTimer = Math.max(0, magnetTimer - step);
    slowTimer = Math.max(0, slowTimer - step);
    toastTimer = Math.max(0, toastTimer - step);
    if (bannerKind === "intro") {
      bannerTimer -= step;
      if (bannerTimer <= 0) {
        bannerKind = "";
        bannerTimer = 0;
      }
    }

    // Rotation and thrust.
    const ax = input.axisX();
    const ay = input.axisY();
    ship.angle += ax * ROT_SPEED * step;
    ship.thrusting = ay < 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * THRUST * step;
      ship.vy += Math.sin(ship.angle) * THRUST * step;
    }
    if (ay > 0) {
      const brake = Math.max(0, 1 - 2.4 * step);
      ship.vx *= brake;
      ship.vy *= brake;
      ship.vx -= Math.cos(ship.angle) * RETRO * step;
      ship.vy -= Math.sin(ship.angle) * RETRO * step;
    }
    // Gravity well tugs the ship toward its core.
    applyWellPull(ship, 1, step);
    // Base drift damping.
    const drag = Math.max(0, 1 - 0.42 * step);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
      ship.vx = (ship.vx / speed) * MAX_SPEED;
      ship.vy = (ship.vy / speed) * MAX_SPEED;
    }
    ship.x += ship.vx * step;
    ship.y += ship.vy * step;
    wrapEntity(ship);

    // Fire.
    const fireHeld =
      input.hit(BUTTON_BITS.A) ||
      (typeof input.down === "function" && input.down(BUTTON_BITS.A));
    if (fireHeld && fireCooldown <= 0) fireWeapon();

    // Beacon spawns.
    beaconTimer -= step;
    if (beaconTimer <= 0) {
      if (pickups.length < config.maxPickups) {
        spawnBeacon();
        beaconTimer = config.beaconEvery;
      } else {
        beaconTimer = 0.8;
      }
    }

    // Hunter waves.
    if (config.hunters.count > 0 && huntersSpawned < config.hunters.count) {
      hunterTimer -= step;
      if (hunterTimer <= 0) {
        spawnHunter();
        hunterTimer = config.hunters.every;
      }
    }

    // Mine respawns.
    if (config.mines.every > 0 && mines.length < config.mines.max) {
      mineTimer -= step;
      if (mineTimer <= 0) {
        const pos = pickSpawnPoint(9, 88);
        spawnMine(pos.x, pos.y, true);
        mineTimer = config.mines.every;
      }
    }

    // Asteroids drift and rotate (slowed by Slow Time).
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      a.x += a.vx * step * f;
      a.y += a.vy * step * f;
      wrapEntity(a);
      a.rot += a.spin * step * f;
      a.hitFlash = Math.max(0, a.hitFlash - step);
    }

    updateMines(step, f);
    if (state !== "playing") return;
    updateHunters(step, f);
    updateBoss(step, f);
    updateBullets(step, f);
    if (state !== "playing") return;
    updateEnemyShots(step, f);
    if (state !== "playing") return;
    updateSalvage(step);
    updatePickups(step, f);
    updateEffects(step);

    // Ship collisions.
    if (ship.invuln <= 0) {
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const hitR = a.r + SHIP_R;
        if (dist2(ship.x, ship.y, a.x, a.y) <= hitR * hitR) {
          damageHull(a.x, a.y);
          break;
        }
      }
    }
    if (state === "playing" && ship.invuln <= 0) {
      for (let i = 0; i < hunters.length; i++) {
        const h = hunters[i];
        if (dist2(ship.x, ship.y, h.x, h.y) <= (h.r + SHIP_R) * (h.r + SHIP_R)) {
          damageHull(h.x, h.y);
          break;
        }
      }
    }
    if (state === "playing" && ship.invuln <= 0 && gravity) {
      const coreR = gravity.coreR + 3;
      if (dist2(ship.x, ship.y, gravity.x, gravity.y) <= coreR * coreR) {
        damageHull(gravity.x, gravity.y);
      }
    }
    if (
      state === "playing" &&
      ship.invuln <= 0 &&
      boss &&
      !bossDefeated &&
      boss.spawnTimer <= 0 &&
      dist2(ship.x, ship.y, boss.x, boss.y) <= (boss.r + SHIP_R) * (boss.r + SHIP_R)
    ) {
      damageHull(boss.x, boss.y);
    }
    if (state !== "playing") return;

    checkObjective();
  }

  function updatePlaying(input, dt) {
    if (state !== "playing") return;
    const step = clamp(Number(dt) || 0, 0, 0.05);
    if (step <= 0) return;
    animTime += step;
    elapsed += step;
    if (phase === "clear") {
      updateEffects(step);
      bannerTimer -= step;
      if (bannerTimer <= 0) finishClear();
      return;
    }
    updatePlay(input, step);
  }

  function updateTitle(dt) {
    const step = clamp(Number(dt) || 0, 0, 0.05);
    if (step <= 0) return;
    titleTime += step;
    animTime += step;
  }

  // ----- Drawing helpers -----

  function drawShipSprite(ctx, x, y, angle, thrusting, scale, time) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (thrusting) {
      const flick = Math.floor(time * 30) % 2 === 0 ? 4 : 2;
      const fx = x - cos * (9 + flick) * scale;
      const fy = y - sin * (9 + flick) * scale;
      const s = Math.max(2, Math.round(4 * scale));
      r(ctx, fx - s / 2, fy - s / 2, s, s, "#ffb347");
      const s2 = Math.max(1, Math.round(2 * scale));
      r(ctx, fx - s2 / 2, fy - s2 / 2, s2, s2, "#fff3b0");
    }
    for (let i = 0; i < SHIP_PARTS.length; i++) {
      const p = SHIP_PARTS[i];
      const wx = x + (p.x * cos - p.y * sin) * scale;
      const wy = y + (p.x * sin + p.y * cos) * scale;
      const s = Math.max(1, Math.round(p.s * scale));
      r(ctx, wx - s / 2, wy - s / 2, s, s, p.c);
    }
    const cs = Math.max(2, Math.round(3 * scale));
    r(ctx, x - cs / 2, y - cs / 2, cs, cs, "#123a6b");
  }

  function drawShip(ctx) {
    const blink = ship.invuln > 0 && Math.floor(animTime * 18) % 2 === 0;
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    if (ship.invuln > 0) {
      const pts = [
        { x: 12, y: 0 },
        { x: -12, y: 0 },
        { x: 0, y: -10 },
        { x: 0, y: 10 },
      ];
      for (let i = 0; i < pts.length; i++) {
        const wx = ship.x + pts[i].x * cos - pts[i].y * sin;
        const wy = ship.y + pts[i].x * sin + pts[i].y * cos;
        r(ctx, wx - 1, wy - 1, 3, 3, "#7dffb3");
      }
    }
    if (shieldCharges > 0) {
      const ringR = shieldCharges > 1 ? 15 : 13;
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = animTime * 2.4 + (i / count) * Math.PI * 2;
        const wx = ship.x + Math.cos(a) * ringR;
        const wy = ship.y + Math.sin(a) * ringR;
        r(ctx, wx - 1, wy - 1, 2, 2, i % 2 === 0 ? "#58d6ff" : "#e8fbff");
      }
    }
    if (!blink) drawShipSprite(ctx, ship.x, ship.y, ship.angle, ship.thrusting, 1, animTime);
  }

  function rockVariantPalette(variant) {
    if (variant === 0) {
      return { dark: pal.rockDark, main: pal.rockMain, light: pal.rockLight, core: "#ffd166" };
    }
    if (variant === 1) {
      return { dark: pal.rock2Dark, main: pal.rock2Main, light: pal.rock2Light, core: pal.rock2Light };
    }
    if (variant === 2) {
      return { dark: pal.armorDark, main: pal.armorMain, light: pal.armorLight, core: pal.armorGlow };
    }
    return { dark: pal.cometDark, main: pal.cometMain, light: pal.cometLight, core: pal.cometLight };
  }

  function drawAsteroid(ctx, a) {
    const vp = rockVariantPalette(a.variant);
    if (a.kind === "comet") {
      const sp = Math.hypot(a.vx, a.vy) || 1;
      const nx = a.vx / sp;
      const ny = a.vy / sp;
      for (let t = 1; t <= 5; t++) {
        const tx = a.x - nx * (7 + t * 5);
        const ty = a.y - ny * (7 + t * 5);
        const size = Math.max(1, 5 - t);
        r(ctx, tx - size / 2, ty - size / 2, size, size, t < 3 ? pal.cometMain : pal.cometTrail);
        if (t < 2) r(ctx, tx - 1, ty - 1, 2, 2, pal.cometLight);
      }
    }
    const cos = Math.cos(a.rot);
    const sin = Math.sin(a.rot);
    const passCount = a.kind === "armored" ? 2 : 1;
    for (let pass = 0; pass < passCount; pass++) {
      for (let i = 0; i < a.shape.length; i++) {
        const p = a.shape[i];
        const wx = a.x + p.x * cos - p.y * sin;
        const wy = a.y + p.x * sin + p.y * cos;
        if (pass === 0) {
          const s = a.kind === "armored" ? p.s + 2 : p.s;
          r(ctx, wx - s / 2, wy - s / 2, s, s, vp.dark);
        } else {
          const s = Math.max(2, p.s - 2);
          r(ctx, wx - s / 2, wy - s / 2, s, s, vp.main);
          if (p.light) r(ctx, wx - 1, wy - s / 2, 2, 2, vp.light);
        }
      }
    }
    // Core block.
    r(ctx, a.x - 2, a.y - 2, 4, 4, vp.dark);
    r(ctx, a.x - 1, a.y - 1, 2, 2, vp.core);
    if (a.kind === "armored") {
      // Armor clamps and damage cracks.
      const vx = Math.cos(a.rot) * 9;
      const vy = Math.sin(a.rot) * 9;
      r(ctx, a.x + vx - 2, a.y + vy - 2, 4, 4, pal.armorGlow);
      r(ctx, a.x - vx - 2, a.y - vy - 2, 4, 4, pal.armorDark);
      if (a.hp < a.maxHp) {
        r(ctx, a.x - 5, a.y - 5, 2, 2, pal.armorGlow);
        r(ctx, a.x + 4, a.y + 3, 2, 2, pal.armorGlow);
      }
      if (a.hp <= 1) {
        r(ctx, a.x - 6, a.y + 2, 2, 2, "#fff3b0");
        r(ctx, a.x + 2, a.y - 6, 2, 2, "#fff3b0");
      }
    }
    if (a.hitFlash > 0) {
      r(ctx, a.x - a.r * 0.6, a.y - 2, a.r * 1.2, 4, "#ffffff");
      r(ctx, a.x - 2, a.y - a.r * 0.6, 4, a.r * 1.2, "#ffffff");
    }
  }

  function drawMine(ctx, m) {
    const blink = Math.floor(animTime * 7 + m.phase) % 2 === 0;
    const near = dist2(ship.x, ship.y, m.x, m.y) <= 30 * 30;
    r(ctx, m.x - 4, m.y - 4, 8, 8, pal.mineBody);
    r(ctx, m.x - 2, m.y - 2, 4, 4, "#4a5168");
    // Spikes.
    r(ctx, m.x - 8, m.y - 1, 3, 2, pal.mineBody);
    r(ctx, m.x + 5, m.y - 1, 3, 2, pal.mineBody);
    r(ctx, m.x - 1, m.y - 8, 2, 3, pal.mineBody);
    r(ctx, m.x - 1, m.y + 5, 2, 3, pal.mineBody);
    // Blinker.
    r(ctx, m.x - 1, m.y - 1, 3, 3, blink ? pal.mineLight : "#7a2a2a");
    if (blink) r(ctx, m.x, m.y, 1, 1, "#fff3b0");
    if (near) {
      // Trigger warning ring dots.
      for (let i = 0; i < 4; i++) {
        const a = animTime * 4 + (i / 4) * Math.PI * 2;
        r(ctx, m.x + Math.cos(a) * 19 - 1, m.y + Math.sin(a) * 19 - 1, 2, 2, pal.mineLight);
      }
    }
    if (m.hitFlash > 0) r(ctx, m.x - 5, m.y - 5, 10, 10, "#ffffff");
  }

  function drawHunter(ctx, h) {
    const cos = Math.cos(h.angle);
    const sin = Math.sin(h.angle);
    const parts = [
      { x: -7, y: 0, s: 4, c: pal.hunterDark },
      { x: -4, y: -6, s: 5, c: pal.hunterMain },
      { x: -4, y: 6, s: 5, c: pal.hunterMain },
      { x: -1, y: 0, s: 8, c: pal.hunterDark },
      { x: 2, y: 0, s: 6, c: pal.hunterMain },
      { x: 5, y: 0, s: 4, c: pal.hunterLight },
      { x: 2, y: 0, s: 3, c: pal.hunterEye },
    ];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const wx = h.x + p.x * cos - p.y * sin;
      const wy = h.y + p.x * sin + p.y * cos;
      r(ctx, wx - p.s / 2, wy - p.s / 2, p.s, p.s, h.hitFlash > 0 ? "#ffffff" : p.c);
    }
    // Engine flicker.
    const fx = h.x - cos * 10;
    const fy = h.y - sin * 10;
    r(ctx, fx - 1, fy - 1, 2, 2, Math.floor(animTime * 20 + h.phase) % 2 === 0 ? "#ffb347" : "#ff5548");
    if (h.hp < h.maxHp) {
      r(ctx, h.x - 6, h.y - h.r - 5, 3, 2, "#ff5548");
    }
  }

  function drawBoss(ctx) {
    if (!boss || bossDefeated) return;
    const t = animTime;
    if (boss.spawnTimer > 0) {
      const p = 1 - boss.spawnTimer / 1.6;
      for (let i = 0; i < 10; i++) {
        const a = t * 3 + (i / 10) * Math.PI * 2;
        const rad = 18 + (1 - p) * 26;
        r(ctx, boss.x + Math.cos(a) * rad - 1, boss.y + Math.sin(a) * rad - 1, 3, 3, pal.wellB);
      }
      txt(ctx, "!", boss.x, boss.y - 7, pal.danger, 14, "center");
      return;
    }
    const hpFrac = boss.hp / boss.maxHp;
    // Outer jagged forged shell.
    const count = 12;
    for (let i = 0; i < count; i++) {
      const a = boss.orbitA * 2 + (i / count) * Math.PI * 2;
      const rad = boss.r + (i % 2 === 0 ? 3 : -1);
      const px = boss.x + Math.cos(a) * rad;
      const py = boss.y + Math.sin(a) * rad;
      const s = i % 2 === 0 ? 7 : 5;
      r(ctx, px - s / 2, py - s / 2, s, s, i % 3 === 0 ? pal.armorMain : pal.armorDark);
    }
    // Inner rotating hull plates.
    for (let i = 0; i < 8; i++) {
      const a = -boss.orbitA * 3 + (i / 8) * Math.PI * 2;
      const px = boss.x + Math.cos(a) * 16;
      const py = boss.y + Math.sin(a) * 16;
      r(ctx, px - 3, py - 3, 6, 6, pal.armorMain);
      if (i % 2 === 0) r(ctx, px - 1, py - 1, 2, 2, pal.armorLight);
    }
    // Core.
    const pulse = Math.floor(t * 6) % 2 === 0 ? 1 : 0;
    r(ctx, boss.x - 10, boss.y - 10, 20, 20, pal.armorDark);
    r(ctx, boss.x - 8, boss.y - 8, 16, 16, pal.wellB);
    r(ctx, boss.x - 6 - pulse, boss.y - 6 - pulse, 12 + pulse * 2, 12 + pulse * 2, pal.armorGlow);
    r(ctx, boss.x - 3, boss.y - 3, 6, 6, "#fff3b0");
    if (hpFrac < 0.5) {
      r(ctx, boss.x - 14, boss.y - 4, 5, 2, pal.danger);
      r(ctx, boss.x + 9, boss.y + 2, 5, 2, pal.danger);
      r(ctx, boss.x - 2, boss.y - 15, 2, 5, pal.danger);
    }
    if (boss.hitFlash > 0) {
      r(ctx, boss.x - 16, boss.y - 3, 32, 6, "#ffffff");
    }
    // Boss health bar inside field top.
    const bw = 84;
    const bx = W / 2 - bw / 2;
    const by = Y0 + 4;
    r(ctx, bx - 1, by - 1, bw + 2, 7, pal.bg);
    r(ctx, bx, by, bw, 5, "#3a1515");
    r(ctx, bx, by, Math.max(0, bw * hpFrac), 5, hpFrac > 0.5 ? pal.wellB : pal.danger);
    txt(ctx, "FORGED CORE", W / 2, by + 7, pal.armorLight, 7, "center");
  }

  function drawGravityWell(ctx) {
    if (!gravity) return;
    const gx = gravity.x;
    const gy = gravity.y;
    const t = animTime;
    // Swirling accretion dots.
    for (let ring = 0; ring < 3; ring++) {
      const rad = 22 + ring * 12;
      const dots = 4 + ring * 2;
      for (let i = 0; i < dots; i++) {
        const a = t * (1.2 - ring * 0.25) * (ring % 2 === 0 ? 1 : -1) + (i / dots) * Math.PI * 2;
        const px = gx + Math.cos(a) * rad;
        const py = gy + Math.sin(a) * rad;
        r(ctx, px - 1, py - 1, 2, 2, ring === 0 ? pal.wellB : ring === 1 ? pal.armorGlow : pal.wellA);
      }
    }
    // Pull rings.
    r(ctx, gx - 30, gy - 1, 60, 2, pal.wellA);
    r(ctx, gx - 1, gy - 24, 2, 48, pal.wellA);
    r(ctx, gx - 18, gy - 18, 3, 3, pal.wellA);
    r(ctx, gx + 15, gy - 18, 3, 3, pal.wellA);
    r(ctx, gx - 18, gy + 15, 3, 3, pal.wellA);
    r(ctx, gx + 15, gy + 15, 3, 3, pal.wellA);
    // Core.
    r(ctx, gx - gravity.coreR, gy - gravity.coreR, gravity.coreR * 2, gravity.coreR * 2, pal.wellCore);
    r(ctx, gx - gravity.coreR - 2, gy - 2, gravity.coreR * 2 + 4, 4, pal.wellB);
    r(ctx, gx - 2, gy - gravity.coreR - 2, 4, gravity.coreR * 2 + 4, pal.wellB);
    r(ctx, gx - 6, gy - 6, 12, 12, pal.wellCore);
    const pulse = Math.floor(t * 4) % 2 === 0;
    r(ctx, gx - 4, gy - 4, 8, 8, pulse ? pal.armorGlow : pal.wellB);
    r(ctx, gx - 2, gy - 2, 4, 4, "#fff3b0");
  }

  function drawSalvage(ctx, s) {
    const pulse = Math.floor((Math.sin(animTime * 6 + s.phase) + 1) * 2);
    r(ctx, s.x - 2, s.y - 5, 4, 10, "#146b5b");
    r(ctx, s.x - 5, s.y - 2, 10, 4, "#146b5b");
    r(ctx, s.x - 2, s.y - 4, 4, 8, "#46e6b0");
    r(ctx, s.x - 4, s.y - 2, 8, 4, "#46e6b0");
    r(ctx, s.x - 1, s.y - 1, 3, 3, "#e8fff5");
    if (pulse > 0) {
      r(ctx, s.x - 7, s.y - 1, 2, 2, "#7dffb3");
      r(ctx, s.x + 5, s.y - 1, 2, 2, "#7dffb3");
    }
  }

  function drawPickupIcon(ctx, type, x, y, color) {
    if (type === "rapid") {
      r(ctx, x - 1, y - 5, 3, 4, color);
      r(ctx, x - 3, y - 1, 4, 3, color);
      r(ctx, x - 1, y + 2, 3, 4, color);
    } else if (type === "shield") {
      r(ctx, x - 4, y - 4, 8, 2, color);
      r(ctx, x - 4, y + 2, 8, 2, color);
      r(ctx, x - 4, y - 2, 2, 4, color);
      r(ctx, x + 2, y - 2, 2, 4, color);
    } else if (type === "magnet") {
      r(ctx, x - 4, y - 5, 2, 7, color);
      r(ctx, x + 2, y - 5, 2, 7, color);
      r(ctx, x - 4, y + 2, 8, 2, color);
    } else if (type === "twin") {
      r(ctx, x - 4, y - 5, 2, 10, color);
      r(ctx, x + 2, y - 5, 2, 10, color);
      r(ctx, x - 1, y - 1, 2, 2, "#ffffff");
    } else if (type === "slow") {
      r(ctx, x - 4, y - 5, 8, 2, color);
      r(ctx, x - 2, y - 3, 4, 2, color);
      r(ctx, x - 1, y - 1, 2, 2, color);
      r(ctx, x - 2, y + 1, 4, 2, color);
      r(ctx, x - 4, y + 3, 8, 2, color);
    } else {
      r(ctx, x - 1, y - 5, 2, 10, color);
      r(ctx, x - 4, y - 2, 8, 2, color);
      r(ctx, x - 2, y - 1, 4, 2, color);
    }
  }

  function drawPickup(ctx, p) {
    const def = PICKUP_TYPES[p.type];
    const bob = Math.round(Math.sin(animTime * 4 + p.phase) * 2);
    if (p.life < 3 && Math.floor(animTime * 8 + p.phase) % 2 === 0) return;
    const x = p.x;
    const y = p.y + bob;
    // Beacon diamond housing.
    r(ctx, x - 2, y - 9, 4, 18, def.dark);
    r(ctx, x - 9, y - 2, 18, 4, def.dark);
    r(ctx, x - 4, y - 6, 8, 12, def.dark);
    r(ctx, x - 6, y - 4, 12, 8, def.dark);
    r(ctx, x - 3, y - 7, 6, 14, def.color);
    r(ctx, x - 7, y - 3, 14, 6, def.color);
    r(ctx, x - 4, y - 4, 8, 8, def.dark);
    drawPickupIcon(ctx, p.type, x, y, def.color);
    // Orbiting beacon pips.
    const a = animTime * 2 + p.phase;
    r(ctx, x + Math.cos(a) * 12 - 1, y + Math.sin(a) * 12 - 1, 2, 2, def.color);
    r(ctx, x + Math.cos(a + Math.PI) * 12 - 1, y + Math.sin(a + Math.PI) * 12 - 1, 2, 2, "#ffffff");
  }

  function drawBullets(ctx) {
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      r(ctx, b.x - 2, b.y - 2, 4, 4, "#ff9f1c");
      r(ctx, b.x - 3, b.y - 1, 1, 2, "#ffb347");
      r(ctx, b.x + 2, b.y - 1, 1, 2, "#ffb347");
      r(ctx, b.x - 1, b.y - 1, 2, 2, "#fff3b0");
    }
    for (let i = 0; i < enemyShots.length; i++) {
      const s = enemyShots[i];
      const pulse = Math.floor(animTime * 16 + i) % 2 === 0;
      if (s.boss) {
        r(ctx, s.x - 3, s.y - 3, 6, 6, "#ff5a3a");
        r(ctx, s.x - 2, s.y - 2, 4, 4, pulse ? "#ffd166" : "#fff3b0");
        r(ctx, s.x - 1, s.y - 1, 2, 2, "#ffffff");
      } else {
        r(ctx, s.x - 2, s.y - 2, 4, 4, pal.hunterEye);
        r(ctx, s.x - 1, s.y - 1, 2, 2, pulse ? "#ffe66d" : "#ffd6d6");
      }
    }
  }

  function drawParticles(ctx) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }
    for (let i = 0; i < explosions.length; i++) {
      const e = explosions[i];
      const frac = clamp(e.t / e.max, 0, 1);
      const rad = 4 + frac * e.radius;
      const col = e.colors[(Math.floor(e.t * 30) + i) % e.colors.length];
      const dots = 8;
      for (let d = 0; d < dots; d++) {
        const a = (d / dots) * Math.PI * 2 + i * 0.4;
        const px = e.x + Math.cos(a) * rad;
        const py = e.y + Math.sin(a) * rad;
        r(ctx, px - 1, py - 1, 2, 2, col);
      }
    }
    for (let i = 0; i < floaters.length; i++) {
      const fl = floaters[i];
      const col = fl.life < 0.25 ? pal.hudDim : fl.color;
      txt(ctx, fl.text, fl.x, fl.y, col, 8, "center");
    }
  }

  function drawBackground(ctx) {
    const p = pal;
    r(ctx, 0, 0, W, H, p.bg);
    r(ctx, X0, Y0, FW, FH, p.field);
    if (levelIndex === 0) {
      for (let i = 0; i < 56; i++) {
        const sx = X0 + ((i * 89 + 11) % FW);
        const sy = Y0 + ((i * 47 + 29) % FH);
        let col = i % 4 === 0 ? p.starB : p.starA;
        if (i % 11 === 0 && Math.floor(animTime * 3 + i) % 3 === 0) col = p.accent;
        const s = i % 9 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      // Faint salvage-lane guide ticks.
      for (let i = 0; i < 5; i++) {
        const gx = X0 + 30 + i * 62;
        r(ctx, gx, Y0 + 8, 1, 5, p.streakB);
        r(ctx, gx, Y1 - 13, 1, 5, p.streakB);
      }
    } else if (levelIndex === 1) {
      // Comet-run lanes and fast icy streaks.
      for (let i = 0; i < 8; i++) {
        const len = 62 + (i % 3) * 34;
        const xx = X0 + ((i * 53 + animTime * (12 + (i % 4) * 5)) % Math.max(1, FW - len));
        const yy = Y0 + 18 + ((i * 31) % (FH - 36));
        r(ctx, xx, yy, len, 2, p.streakA);
        r(ctx, xx + Math.floor(len * 0.25), yy + 2, Math.floor(len * 0.5), 1, p.streakB);
      }
      for (let i = 0; i < 44; i++) {
        const sx = X0 + ((i * 71 + 23) % FW);
        const sy = Y0 + ((i * 53 + 11) % FH);
        let col = i % 5 === 0 ? p.starB : p.starA;
        if (i % 13 === 0 && Math.floor(animTime * 4 + i) % 2 === 0) col = p.accent;
        const s = i % 10 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      for (let i = 0; i < 10; i++) {
        const speed = 42 + (i % 4) * 16;
        const sx = X0 + ((i * 67 + animTime * speed) % (FW - 7));
        const sy = Y0 + ((i * 41 + animTime * speed * 0.55) % (FH - 9));
        r(ctx, sx, sy, 2, 6, p.bracket);
        r(ctx, sx + 2, sy - 3, 1, 4, p.accent);
      }
    } else {
      // Forge heat, cracks and rising embers.
      for (let i = 0; i < 7; i++) {
        const x = X0 + 16 + i * 46 + ((i % 3) * 7);
        for (let y = Y0; y < Y1; y += 28) {
          const seg = 10 + ((i * 13 + y) % 16);
          r(ctx, x, y, 1, seg, p.streakA);
          r(ctx, x + 1, y + seg - 3, 1, 3, p.streakB);
        }
      }
      for (let i = 0; i < 26; i++) {
        const sx = X0 + ((i * 71 + Math.floor(Math.sin(animTime * 0.8 + i) * 8) + FW) % FW);
        const sy = Y1 - ((i * 37 + animTime * (12 + (i % 4) * 9)) % FH);
        const col = i % 3 === 0 ? p.starB : p.starA;
        const s = i % 7 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      for (let i = 0; i < 5; i++) {
        const y = Y0 + 22 + i * 40;
        r(ctx, X0 + 10, y, FW - 20, 1, p.streakA);
      }
    }

    // Sector border (wraps).
    r(ctx, X0 - 2, Y0 - 2, FW + 4, 2, p.border);
    r(ctx, X0 - 2, Y1, FW + 4, 2, p.border);
    r(ctx, X0 - 2, Y0, 2, FH, p.border);
    r(ctx, X1, Y0, 2, FH, p.border);
    // Corner brackets.
    r(ctx, X0 - 2, Y0 - 2, 10, 2, p.bracket);
    r(ctx, X0 - 2, Y0 - 2, 2, 10, p.bracket);
    r(ctx, X1 - 8, Y0 - 2, 10, 2, p.bracket);
    r(ctx, X1, Y0 - 2, 2, 10, p.bracket);
    r(ctx, X0 - 2, Y1, 10, 2, p.bracket);
    r(ctx, X0 - 2, Y1 - 8, 2, 10, p.bracket);
    r(ctx, X1 - 8, Y1, 10, 2, p.bracket);
    r(ctx, X1, Y1 - 8, 2, 10, p.bracket);
  }

  function objectiveLabel() {
    if (config.boss) {
      if (bossDefeated) return `CORE DOWN  SALVAGE ${collected}/${quota}`;
      if (boss && bossSpawned) {
        return `CORE ${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}  SALVAGE ${collected}/${quota}`;
      }
      return `SALVAGE ${collected}/${quota}  ROCKS ${asteroids.length}`;
    }
    if (config.hunters.count > 0) {
      return `SALVAGE ${collected}/${quota}  HUNTERS ${huntersKilled}/${config.hunters.count}`;
    }
    return `SALVAGE ${collected}/${quota}  ROCKS ${asteroids.length}`;
  }

  function renderHud(ctx) {
    const p = pal;
    r(ctx, 0, 0, W, Y0 - 2, p.bg);
    txt(ctx, `HULL ${hull}`, 8, 4, p.hudHull, 11, "left");
    txt(ctx, `SALVAGE ${collected}/${quota}`, W / 2, 4, p.hudSalvage, 11, "center");
    txt(ctx, `SCORE ${score}`, W - 8, 4, p.hudScore, 11, "right");
    txt(ctx, `${levelIndex + 1}/${LEVELS.length} ${config.name}`, 8, 15, p.hudDim, 8, "left");
    txt(ctx, objectiveLabel(), W - 8, 15, p.hudDim, 8, "right");
    r(ctx, 0, Y0 - 2, W, 2, p.border);
    r(ctx, X0 - 2, Y0 - 6, 14, 2, p.bracket);
    r(ctx, X1 - 12, Y0 - 6, 14, 2, p.bracket);

    // Bottom status strip.
    r(ctx, 0, Y1 + 2, W, 11, p.bg);
    const parts = [];
    if (shieldCharges > 0) parts.push(`SHIELD x${shieldCharges}`);
    if (rapidTimer > 0) parts.push(`RAPID ${Math.ceil(rapidTimer)}`);
    if (twinTimer > 0) parts.push(`TWIN ${Math.ceil(twinTimer)}`);
    if (magnetTimer > 0) parts.push(`MAG ${Math.ceil(magnetTimer)}`);
    if (slowTimer > 0) parts.push(`SLOW ${Math.ceil(slowTimer)}`);
    if (parts.length > 0) {
      txt(ctx, parts.join("  "), W / 2, Y1 + 4, p.accent, 8, "center");
    } else {
      txt(ctx, "L/R ROTATE  UP THRUST  DOWN BRAKE  A FIRE", W / 2, Y1 + 4, p.hudDim, 8, "center");
    }
  }

  function renderBanner(ctx) {
    if (!bannerKind || bannerTimer <= 0) return;
    const p = pal;
    if (bannerKind === "intro") {
      const bx = 18;
      const by = 70;
      const bw = W - 36;
      const bh = 88;
      r(ctx, bx, by, bw, bh, p.panel);
      r(ctx, bx, by, bw, 2, p.panelEdge);
      r(ctx, bx, by + bh - 2, bw, 2, p.panelEdge);
      r(ctx, bx, by + 2, 2, bh - 4, p.accent);
      r(ctx, bx + bw - 2, by + 2, 2, bh - 4, p.accent);
      txt(ctx, config.tag, W / 2, by + 8, p.accent, 8, "center");
      txt(ctx, bannerTitle, W / 2 + 2, by + 20, p.bg, 18, "center");
      txt(ctx, bannerTitle, W / 2, by + 18, p.hudScore, 18, "center");
      txt(ctx, bannerSub, W / 2, by + 42, p.hudDim, 8, "center");
      txt(ctx, bannerLines[0] || "", W / 2, by + 56, "#ffffff", 8, "center");
      txt(ctx, bannerLines[1] || "", W / 2, by + 67, "#ffffff", 8, "center");
      txt(ctx, config.objectiveLine, W / 2, by + 78, p.hudSalvage, 7, "center");
    } else if (bannerKind === "clear") {
      const bx = 26;
      const by = 76;
      const bw = W - 52;
      const bh = 82;
      r(ctx, bx, by, bw, bh, p.panel);
      r(ctx, bx, by, bw, 2, p.hudScore);
      r(ctx, bx, by + bh - 2, bw, 2, p.hudScore);
      r(ctx, bx, by + 2, 2, bh - 4, p.accent);
      r(ctx, bx + bw - 2, by + 2, 2, bh - 4, p.accent);
      txt(ctx, "SECTOR REPORT", W / 2, by + 8, p.accent, 8, "center");
      txt(ctx, bannerTitle, W / 2 + 2, by + 20, p.bg, 17, "center");
      txt(ctx, bannerTitle, W / 2, by + 18, p.hudScore, 17, "center");
      txt(ctx, bannerSub, W / 2, by + 41, p.hudSalvage, 9, "center");
      txt(ctx, bannerLines[1] || "", W / 2, by + 56, p.hudDim, 8, "center");
      txt(ctx, `SECTOR BONUS +${bannerBonus}`, W / 2, by + 69, "#ffffff", 9, "center");
    }
  }

  function drawField(ctx) {
    drawBackground(ctx);
    if (gravity) drawGravityWell(ctx);
    for (let i = 0; i < salvage.length; i++) drawSalvage(ctx, salvage[i]);
    for (let i = 0; i < pickups.length; i++) drawPickup(ctx, pickups[i]);
    for (let i = 0; i < mines.length; i++) drawMine(ctx, mines[i]);
    for (let i = 0; i < asteroids.length; i++) drawAsteroid(ctx, asteroids[i]);
    for (let i = 0; i < hunters.length; i++) drawHunter(ctx, hunters[i]);
    drawBoss(ctx);
    drawBullets(ctx);
    drawShip(ctx);
    drawParticles(ctx);
    // Decorative fuel/energy readout strip.
    r(ctx, X0, Y1 + 4, FW, 1, pal.streakA);
  }

  function renderField(ctx) {
    drawField(ctx);
    renderHud(ctx);
    if (state === "playing") {
      if (bannerKind === "intro" || bannerKind === "clear") renderBanner(ctx);
      if (toastTimer > 0 && toastText) {
        const tw = Math.min(250, toastText.length * 6 + 22);
        const tx = W / 2 - tw / 2;
        const ty = Y1 - 20;
        r(ctx, tx, ty, tw, 15, pal.panel);
        r(ctx, tx, ty, tw, 1, pal.accent);
        r(ctx, tx, ty + 14, tw, 1, pal.accent);
        txt(ctx, toastText, W / 2, ty + 4, pal.accent, 9, "center");
      }
    }
  }

  function drawLogo(ctx, baseY, scale) {
    const text = "DRIFT SECTOR";
    const glyphW = 5 * scale;
    const gap = scale;
    const spaceGap = 3 * scale;
    let total = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === " ") total += spaceGap + gap;
      else total += glyphW + gap;
    }
    total -= gap;
    let x = Math.round((W - total) / 2);
    const rowColors = ["#f2fdff", "#bdf4ff", "#7de8ff", "#4fcdf2", "#36b6e6", "#2a9fd6", "#248fc4"];
    // Shadow pass first for readability.
    for (let pass = 0; pass < 2; pass++) {
      let cx = x;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === " ") {
          cx += spaceGap + gap;
          continue;
        }
        const glyph = LOGO_GLYPHS[ch];
        if (!glyph) {
          cx += glyphW + gap;
          continue;
        }
        for (let gy = 0; gy < 7; gy++) {
          for (let gx = 0; gx < 5; gx++) {
            if (glyph[gy][gx] !== "1") continue;
            if (pass === 0) {
              r(ctx, cx + gx * scale + 2, baseY + gy * scale + 2, scale, scale, "#0b2c4a");
            } else {
              const col = rowColors[gy] || "#7de8ff";
              r(ctx, cx + gx * scale, baseY + gy * scale, scale, scale, col);
            }
          }
        }
        cx += glyphW + gap;
      }
    }
    // Accent bars and bolts beside the logo.
    r(ctx, 18, baseY + 7 * scale + 4, 30, 2, pal.bracket);
    r(ctx, 24, baseY + 7 * scale + 7, 18, 1, pal.accent);
    r(ctx, W - 48, baseY + 7 * scale + 4, 30, 2, pal.bracket);
    r(ctx, W - 42, baseY + 7 * scale + 7, 18, 1, pal.accent);
  }

  const TITLE_AST_SHAPE = [
    [-15, -6, 6],
    [-8, -14, 7],
    [3, -16, 6],
    [13, -8, 7],
    [16, 3, 6],
    [9, 12, 7],
    [-3, 15, 6],
    [-14, 8, 7],
    [-2, -2, 8],
    [6, 6, 7],
  ];

  function drawTitleAsteroid(ctx, cx, cy, rot, scale) {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (let i = 0; i < TITLE_AST_SHAPE.length; i++) {
      const p = TITLE_AST_SHAPE[i];
      const wx = cx + (p[0] * cos - p[1] * sin) * scale;
      const wy = cy + (p[0] * sin + p[1] * cos) * scale;
      const s = Math.max(2, Math.round(p[2] * scale * 0.85));
      r(ctx, wx - s / 2, wy - s / 2, s, s, "#33456b");
    }
    for (let i = 0; i < TITLE_AST_SHAPE.length; i++) {
      const p = TITLE_AST_SHAPE[i];
      const wx = cx + (p[0] * cos - p[1] * sin) * scale;
      const wy = cy + (p[0] * sin + p[1] * cos) * scale;
      const s = Math.max(2, Math.round(p[2] * scale * 0.55));
      r(ctx, wx - s / 2, wy - s / 2, s, s, i % 3 === 0 ? "#c2d0ee" : "#6d82ad");
    }
    r(ctx, cx - 2, cy - 2, 5, 5, "#ffb347");
    r(ctx, cx - 1, cy - 1, 3, 3, "#fff3b0");
  }

  function renderTitle(ctx) {
    const t = titleTime;
    r(ctx, 0, 0, W, H, "#040710");
    // Deep space starfield.
    for (let i = 0; i < 70; i++) {
      const sx = (i * 79 + 13) % W;
      const sy = (i * 53 + 7) % H;
      let col = i % 5 === 0 ? "#2b4a7d" : i % 3 === 0 ? "#1a2d52" : "#13223d";
      if (i % 9 === 0 && Math.floor(t * 2.5 + i) % 3 === 0) col = "#7de8ff";
      const s = i % 11 === 0 ? (Math.floor(t * 3 + i) % 2 === 0 ? 2 : 1) : 1;
      r(ctx, sx, sy, s, s, col);
    }
    // Distant scrapyard planet arc.
    for (let row = 0; row < 34; row++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 74 * 74 - (34 - row) * (34 - row))) * 1.6);
      r(ctx, W / 2 - half, 180 + row, half * 2, 1, row < 5 ? "#0d1c33" : "#0a1527");
    }
    r(ctx, 34, 196, 252, 2, "#122b4a");
    // Distant drifting rocks.
    drawTitleAsteroid(ctx, 274 + Math.round(Math.sin(t * 0.7) * 3), 142, t * 0.25, 0.52);
    drawTitleAsteroid(ctx, 44, 152 + Math.round(Math.sin(t * 0.9 + 1) * 2), -t * 0.3, 0.36);

    // Hero art: Nova's salvage ship and a drifting beacon.
    const shipX = 64 + Math.round(Math.sin(t * 1.1) * 4);
    const shipY = 92 + Math.round(Math.sin(t * 1.7) * 3);
    const shipAngle = -0.16 + Math.sin(t * 0.8) * 0.06;
    drawShipSprite(ctx, shipX, shipY, shipAngle, true, 3, t);
    const beaconX = 148 + Math.round(Math.sin(t * 1.3 + 0.5) * 5);
    const beaconY = 86 + Math.round(Math.sin(t * 1.8) * 4);
    // Tether dots between ship and beacon.
    for (let i = 1; i <= 3; i++) {
      const f = i / 4;
      r(
        ctx,
        shipX + 32 + (beaconX - shipX - 32) * f,
        shipY - 2 + (beaconY - shipY + 2) * f,
        2,
        2,
        i % 2 === 0 ? "#7dffb3" : "#2a7a66",
      );
    }
    r(ctx, beaconX - 2, beaconY - 8, 4, 16, "#146b5b");
    r(ctx, beaconX - 8, beaconY - 2, 16, 4, "#146b5b");
    r(ctx, beaconX - 4, beaconY - 4, 8, 8, "#46e6b0");
    r(ctx, beaconX - 2, beaconY - 2, 4, 4, "#e8fff5");
    const ba = t * 2.2;
    r(ctx, beaconX + Math.cos(ba) * 13 - 1, beaconY + Math.sin(ba) * 13 - 1, 2, 2, "#7dffb3");
    r(ctx, beaconX + Math.cos(ba + Math.PI) * 13 - 1, beaconY + Math.sin(ba + Math.PI) * 13 - 1, 2, 2, "#7dffb3");

    drawTitleAsteroid(ctx, 256, 94 + Math.round(Math.sin(t * 0.8) * 2), 0.4 + t * 0.2, 1.05);

    // Original logo lettering.
    drawLogo(ctx, 18, 3);
    txt(ctx, "KUIPER SCRAPYARD SALVAGE CO.", W / 2, 49, "#7de8ff", 9, "center");
    r(ctx, 72, 62, 176, 1, "#244b72");

    // Tagline and story.
    txt(ctx, "SALVAGE PILOT NOVA // LAST CONTRACT", W / 2, 68, "#ffe66d", 9, "center");
    txt(ctx, "NOVA TAKES ONE LAST HAUL THROUGH THE", W / 2, 122, "#d6e8ff", 8, "center");
    txt(ctx, "KUIPER SCRAPYARD. BREAK DEBRIS, CLAIM", W / 2, 134, "#d6e8ff", 8, "center");
    txt(ctx, "SALVAGE, AND SILENCE THE FORGED CORE.", W / 2, 146, "#d6e8ff", 8, "center");

    // Controls panel.
    r(ctx, 34, 162, 252, 28, "#0a1628");
    r(ctx, 34, 162, 252, 1, "#2c5a8a");
    r(ctx, 34, 189, 252, 1, "#2c5a8a");
    txt(ctx, "L/R ROTATE  UP THRUST  DOWN BRAKE", W / 2, 166, "#9ec7e8", 8, "center");
    txt(ctx, "A: FIRE  //  COLLECT DRIFTING BEACONS", W / 2, 177, "#7dffb3", 8, "center");

    txt(ctx, "3 ZONES: DEBRIS BELT / COMET RUN / FORGE SINGULARITY", W / 2, 194, "#5f86b3", 7, "center");

    // Prompt.
    const promptOn = Math.floor(t * 2) % 2 === 0;
    r(ctx, 70, 208, 180, 20, "#102a3f");
    r(ctx, 70, 208, 180, 1, "#59e6ff");
    r(ctx, 70, 227, 180, 1, "#59e6ff");
    txt(ctx, "PRESS A / START", W / 2, 212, promptOn ? "#ffffff" : "#59e6ff", 13, "center");
    txt(ctx, "LDL-004  //  DRIFT SECTOR", W / 2, 232, "#4f7aa3", 7, "center");
  }

  function formatTime(sec) {
    const total = Math.max(0, Math.floor(sec));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderEnding(ctx) {
    const t = animTime;
    r(ctx, 0, 0, W, H, "#050b16");
    for (let i = 0; i < 64; i++) {
      const sx = (i * 83 + 17) % W;
      const sy = (i * 47 + 11) % H;
      let col = i % 4 === 0 ? "#2b4a7d" : "#162847";
      if (i % 8 === 0 && Math.floor(t * 2.5 + i) % 3 === 0) col = "#ffd166";
      r(ctx, sx, sy, i % 12 === 0 ? 2 : 1, i % 12 === 0 ? 2 : 1, col);
    }
    // Forge remnant fading below.
    for (let ring = 3; ring >= 1; ring--) {
      const rad = 18 + ring * 12;
      const dots = 6 + ring * 2;
      for (let i = 0; i < dots; i++) {
        const a = (i / dots) * Math.PI * 2 + t * 0.2 * ring;
        r(ctx, W / 2 + Math.cos(a) * rad - 1, 204 + Math.sin(a) * rad * 0.35 - 1, 2, 2, ring === 1 ? "#ffb347" : "#5a2e28");
      }
    }
    txt(ctx, "CONTRACT CLOSED", W / 2 + 2, 18, "#0b2c4a", 21, "center");
    txt(ctx, "CONTRACT CLOSED", W / 2, 16, "#7de8ff", 21, "center");
    txt(ctx, "KUIPER SCRAPYARD // SALVAGE RUN COMPLETE", W / 2, 44, "#ffd166", 8, "center");
    r(ctx, 58, 56, 204, 1, "#244b72");

    const shipY = 78 + Math.round(Math.sin(t * 2.4) * 3);
    drawShipSprite(ctx, W / 2, shipY, -Math.PI / 2, true, 3, t);
    // Towed salvage pods behind Nova.
    for (let i = 0; i < 3; i++) {
      const px = W / 2 - 16 + i * 16;
      const py = shipY + 32 + Math.round(Math.sin(t * 2.4 + i) * 1);
      r(ctx, px - 3, py - 3, 6, 6, "#146b5b");
      r(ctx, px - 2, py - 2, 4, 4, "#7dffb3");
    }

    txt(ctx, "THE FORGED CORE FALLS SILENT.", W / 2, 122, "#ffffff", 10, "center");
    txt(ctx, "NOVA HAULS THE LAST SALVAGE HOME", W / 2, 137, "#d6e8ff", 9, "center");
    txt(ctx, "ACROSS THE KUIPER SCRAPYARD.", W / 2, 150, "#d6e8ff", 9, "center");

    const rank = hull >= MAX_HULL ? "GOLD WRENCH" : hull === 2 ? "SILVER TETHER" : "BRONZE HAUL";
    r(ctx, 36, 170, 248, 38, "#0a1628");
    r(ctx, 36, 170, 248, 1, "#2c5a8a");
    r(ctx, 36, 207, 248, 1, "#2c5a8a");
    txt(ctx, `FINAL SCORE ${String(score).padStart(6, "0")}`, W / 2, 176, "#ffe66d", 12, "center");
    txt(ctx, `TIME ${formatTime(elapsed)}  HULL ${hull}/${MAX_HULL}  RANK ${rank}`, W / 2, 194, "#7dffb3", 8, "center");
    txt(ctx, "THREE ZONES CLEARED // NOVA RETURNS TO PORT", W / 2, 218, "#59e6ff", 8, "center");
    txt(ctx, "LDL-004  //  DRIFT SECTOR", W / 2, 232, "#4f7aa3", 7, "center");
  }

  function renderOver(ctx) {
    r(ctx, 0, 0, W, H, "rgba(8,2,6,0.72)");
    const bx = 42;
    const by = 76;
    const bw = W - 84;
    const bh = 92;
    r(ctx, bx, by, bw, bh, "#10060b");
    r(ctx, bx, by, bw, 2, pal.danger);
    r(ctx, bx, by + bh - 2, bw, 2, pal.danger);
    r(ctx, bx, by + 2, 2, bh - 4, pal.hudHull);
    r(ctx, bx + bw - 2, by + 2, 2, bh - 4, pal.hudHull);
    txt(ctx, "HULL BREACHED", W / 2, by + 12, "#ff8b6b", 18, "center");
    txt(ctx, "NOVA ADRIFT IN THE KUIPER BELT", W / 2, by + 38, "#ffd166", 9, "center");
    txt(ctx, message || "HULL BREACHED", W / 2, by + 52, "#d6e8ff", 8, "center");
    txt(ctx, `SCORE ${String(score).padStart(6, "0")}  ZONE ${levelIndex + 1}/${LEVELS.length}`, W / 2, by + 68, "#ffffff", 10, "center");
    txt(ctx, "PRESS A / START TO RETRY", W / 2, by + bh + 10, "#7de8ff", 9, "center");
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
    if (state === "over") {
      renderField(ctx);
      renderOver(ctx);
      return;
    }
    renderField(ctx);
  }

  function getState() {
    const isTitle = state === "title";
    return {
      state,
      score,
      level: isTitle ? 1 : levelIndex + 1,
      levels: LEVELS.length,
      lives: isTitle ? MAX_HULL : hull,
      time: isTitle ? 0 : Math.round(elapsed * 10) / 10,
      label: isTitle ? "" : `${config.name} ${objectiveLabel()}`,
      message: isTitle ? "" : message,
    };
  }

  reset(seed);

  return {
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
}
