// LDL-003 Orbital Defense — Helios Mining Outpost.
// D-pad strafes/nudges the interceptor, A fires. Hold the outpost across three
// Cinder Swarm sectors: Dock Ring, Relay Belt, and Core Reactor.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const TOP_HUD = 24;
const BASE_LINE = 196;
const LEVEL_COUNT = 3;

const SHIP_MIN_X = 16;
const SHIP_MAX_X = 304;
const SHIP_MIN_Y = 170;
const SHIP_MAX_Y = 200;
const SHIP_SPEED_X = 156;
const SHIP_SPEED_Y = 108;
const BASE_FIRE_CD = 0.24;
const RAPID_FIRE_CD = 0.095;
const BULLET_SPEED = 330;

const START_LIVES = 3;
const MAX_LIVES = 5;
const SHIELD_TIME = 8;
const RAPID_TIME = 8;
const TWIN_TIME = 9;
const X2_TIME = 10;
const CLEAR_TIME = 1.7;
const INTRO_BANNER_TIME = 1.3;

const LASER_LANES = [52, 106, 160, 214, 268];

const POWER_DEFS = {
  rapid: { name: "RAPID FIRE", color: "#ffd166", icon: "R" },
  twin: { name: "TWIN SHOT", color: "#8fe8ff", icon: "T" },
  shield: { name: "AEGIS SCREEN", color: "#7dffcf", icon: "S" },
  repair: { name: "OUTPOST REPAIR", color: "#ff8fa3", icon: "+" },
  x2: { name: "SCORE x2", color: "#ffb84d", icon: "2" },
};
const POWER_ORDER = ["rapid", "twin", "shield", "repair", "x2"];

const DRONE_STYLES = [
  { main: "#ff6bd6", dark: "#8f2c7a", eye: "#ffe66d" },
  { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
  { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
  { main: "#8dff7a", dark: "#2f8f42", eye: "#f2ffcf" },
];

const LEVELS = [
  {
    name: "DOCK RING",
    tagline: "CLEAR THE DESCENDING DRONE FORMATION",
    clearBonus: 150,
    mode: "formation",
    bg: "#040713",
    bgMid: "#071023",
    bgLow: "#0a1730",
    starDim: "#1b2948",
    starBright: "#4a66a8",
    accent: "#8fe8ff",
    accent2: "#ffd166",
    line: "#2b5b7d",
    ring: "#15325a",
    base: "#080e1d",
    baseTop: "#1d3a57",
    tower: "#223554",
    towerMid: "#2d486d",
    towerLight: "#3d6491",
    towerDark: "#16243c",
    window: "#7dffcf",
    windowDim: "#2e6e5f",
    styles: DRONE_STYLES,
    cols: 4,
    rows: 4,
    cellW: 34,
    cellH: 18,
    startX: 92,
    startY: 40,
    dropStep: 11,
    formSpeed: 36,
    formRamp: 4.5,
    killRamp: 0.5,
    formMax: 104,
    enemyKind(col, row) {
      return "drone";
    },
    fireInterval: 1.45,
    fireChance: 0.62,
    shotSpeed: 98,
    doubleChance: 0,
    dropChance: 0.16,
    supplyInterval: 13,
  },
  {
    name: "RELAY BELT",
    tagline: "BREAK THE SHIELDED CRUISERS",
    clearBonus: 250,
    mode: "formation",
    bg: "#060918",
    bgMid: "#0a1428",
    bgLow: "#101c34",
    starDim: "#1c3250",
    starBright: "#5fd8cc",
    accent: "#49f2d0",
    accent2: "#ffb84d",
    line: "#1f6b75",
    ring: "#123a4a",
    base: "#060f1c",
    baseTop: "#16384a",
    tower: "#163544",
    towerMid: "#20566a",
    towerLight: "#2e7f92",
    towerDark: "#0b1e2b",
    window: "#ffd166",
    windowDim: "#6b5a1c",
    styles: [
      { main: "#49f2d0", dark: "#176b63", eye: "#eafffb" },
      { main: "#a86bff", dark: "#5a2b99", eye: "#f2e6ff" },
      { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
      { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
    ],
    cols: 4,
    rows: 3,
    cellW: 36,
    cellH: 19,
    startX: 88,
    startY: 40,
    dropStep: 14,
    formSpeed: 52,
    formRamp: 6.5,
    killRamp: 0.8,
    formMax: 150,
    enemyKind(col, row) {
      return row === 0 || (row === 1 && col % 2 === 0) ? "cruiser" : "drone";
    },
    divers: 4,
    diverDelay: 1.4,
    diverInterval: 2.1,
    diverSpeed: 76,
    fireInterval: 1.08,
    fireChance: 0.78,
    shotSpeed: 118,
    doubleChance: 0.28,
    dropChance: 0.22,
    supplyInterval: 11,
  },
  {
    name: "CORE REACTOR",
    tagline: "DESTROY THE CINDER CARRIER",
    clearBonus: 400,
    mode: "boss",
    bg: "#120609",
    bgMid: "#1e090b",
    bgLow: "#2a0d0d",
    starDim: "#3a1e1e",
    starBright: "#ff8a5c",
    accent: "#ff9f6b",
    accent2: "#ffd166",
    line: "#7a3126",
    ring: "#3a1410",
    base: "#0d0508",
    baseTop: "#3a1410",
    tower: "#2e1114",
    towerMid: "#4a1c1c",
    towerLight: "#6e2b25",
    towerDark: "#1a080a",
    window: "#ffb347",
    windowDim: "#7a3b20",
    styles: [
      { main: "#ff6b4a", dark: "#8f2a1c", eye: "#ffe0d0" },
      { main: "#ffb347", dark: "#995c1b", eye: "#fff3b0" },
      { main: "#ff4d6d", dark: "#8f1d33", eye: "#ffd6de" },
      { main: "#c9d4ff", dark: "#4f5d8f", eye: "#f2f5ff" },
    ],
    bossHp: 30,
    bossSpeed: 34,
    bossFireInterval: 1.55,
    bossShotSpeed: 112,
    spawnInterval: 3.5,
    spawnMax: 5,
    swarmVyMin: 30,
    swarmVyMax: 46,
    asteroidInterval: 3.1,
    asteroidVyMin: 58,
    asteroidVyMax: 92,
    laserInterval: 4.6,
    laserWarn: 0.95,
    laserFire: 0.44,
    dropChance: 0.26,
    supplyInterval: 9.5,
  },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function makePlayer() {
  return {
    x: W / 2,
    y: 194,
    invuln: 0,
    fireCooldown: 0,
    rapidTimer: 0,
    twinTimer: 0,
    shieldTimer: 0,
    x2Timer: 0,
  };
}

export function createGame({ seed = 1 } = {}) {
  let currentSeed = seed;
  let rng = createRng(seed);

  let state = "title";
  let phase = "play";
  let cfg = LEVELS[0];
  let level = 1;
  let score = 0;
  let lives = START_LIVES;
  let runTime = 0;
  let animTime = 0;
  let message = "";

  let player = makePlayer();
  let formation = null;
  let divers = [];
  let diversToSpawn = 0;
  let diverSpawnTimer = 0;
  let swarm = [];
  let boss = null;
  let bossSpawnTimer = 0;
  let asteroids = [];
  let asteroidTimer = 0;
  let laser = null;
  let pickups = [];
  let bullets = [];
  let enemyShots = [];
  let flashes = [];
  let floaters = [];

  let phaseTimer = 0;
  let shootTimer = 0;
  let supplyTimer = 0;
  let supplyBag = [];

  let bannerTitle = "";
  let bannerSub = "";
  let bannerColor = "#ffd166";
  let bannerTimer = 0;
  let noticeText = "";
  let noticeColor = "#ffffff";
  let noticeTimer = 0;

  function addFlash(x, y, color, count = 6) {
    const n = Math.max(1, count | 0);
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + 0.37;
      const sp = 26 + i * (44 / n);
      flashes.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 8,
        life: 0.28,
        color,
      });
    }
  }

  function addFloater(x, y, str, color) {
    floaters.push({ x, y, text: str, color, life: 0.75 });
  }

  function setBanner(title, sub, time, color) {
    bannerTitle = title;
    bannerSub = sub;
    bannerColor = color;
    bannerTimer = time;
  }

  function setNotice(str, color) {
    noticeText = str;
    noticeColor = color;
    noticeTimer = 0.95;
  }

  function award(base) {
    const mult = player.x2Timer > 0 ? 2 : 1;
    const gained = base * mult;
    score += gained;
    return gained;
  }

  function resetAll(seedValue) {
    currentSeed = seedValue;
    rng = createRng(seedValue);
    state = "title";
    phase = "play";
    level = 1;
    cfg = LEVELS[0];
    score = 0;
    lives = START_LIVES;
    runTime = 0;
    animTime = 0;
    message = "";

    player = makePlayer();
    formation = null;
    divers = [];
    diversToSpawn = 0;
    diverSpawnTimer = 0;
    swarm = [];
    boss = null;
    bossSpawnTimer = 0;
    asteroids = [];
    asteroidTimer = 0;
    laser = null;
    pickups = [];
    bullets = [];
    enemyShots = [];
    flashes = [];
    floaters = [];

    phaseTimer = 0;
    shootTimer = 0;
    supplyTimer = 0;
    supplyBag = [];

    bannerTitle = "";
    bannerSub = "";
    bannerColor = "#ffd166";
    bannerTimer = 0;
    noticeText = "";
    noticeColor = "#ffffff";
    noticeTimer = 0;
  }

  function nextSupplyType() {
    if (supplyBag.length === 0) {
      supplyBag = POWER_ORDER.slice();
      for (let i = supplyBag.length - 1; i > 0; i -= 1) {
        const j = rng.int(0, i);
        const tmp = supplyBag[i];
        supplyBag[i] = supplyBag[j];
        supplyBag[j] = tmp;
      }
    }
    return supplyBag.pop();
  }

  function startLevel(n) {
    level = n;
    cfg = LEVELS[level - 1];
    phase = "play";
    phaseTimer = 0;

    bullets = [];
    enemyShots = [];
    flashes = [];
    floaters = [];
    pickups = [];
    divers = [];
    swarm = [];
    asteroids = [];
    boss = null;
    laser = null;
    formation = null;
    diversToSpawn = 0;
    diverSpawnTimer = 0;
    bossSpawnTimer = 0;
    asteroidTimer = 0;
    supplyBag = [];

    player.x = W / 2;
    player.y = 194;
    player.invuln = 1.0;
    player.fireCooldown = 0;

    supplyTimer = Math.min(7, cfg.supplyInterval * 0.65);

    if (cfg.mode === "formation") {
      const enemies = [];
      for (let row = 0; row < cfg.rows; row += 1) {
        for (let col = 0; col < cfg.cols; col += 1) {
          const kind = cfg.enemyKind(col, row);
          const hp = kind === "cruiser" ? 2 : 1;
          enemies.push({
            kind,
            hp,
            maxHp: hp,
            col,
            row,
            alive: true,
          });
        }
      }
      formation = {
        x: cfg.startX,
        y: cfg.startY,
        dir: 1,
        descents: 0,
        cols: cfg.cols,
        rows: cfg.rows,
        cellW: cfg.cellW,
        cellH: cfg.cellH,
        enemies,
      };
      shootTimer = cfg.fireInterval;
      if (cfg.divers) {
        diversToSpawn = cfg.divers;
        diverSpawnTimer = cfg.diverDelay;
      }
    } else {
      boss = {
        x: W / 2,
        y: 64,
        hp: cfg.bossHp,
        maxHp: cfg.bossHp,
        dir: 1,
        fireTimer: 1.4,
        turretSide: -1,
        flash: 0,
      };
      bossSpawnTimer = 1.8;
      asteroidTimer = 2.2;
      laser = {
        state: "idle",
        x: W / 2,
        timer: cfg.laserInterval * 0.7,
        hit: false,
      };
    }

    setBanner(
      cfg.name,
      `SECTOR ${level}/${LEVEL_COUNT} - ${cfg.tagline}`,
      INTRO_BANNER_TIME,
      cfg.accent,
    );
  }

  function reset(seedValue = 1, options = {}) {
    currentSeed = seedValue;
    resetAll(seedValue);
    if (options && options.skipTitle === true) {
      state = "playing";
      startLevel(1);
    }
  }

  function startRun() {
    resetAll(currentSeed);
    state = "playing";
    startLevel(1);
  }

  function spawnPickup(x, y, type) {
    pickups.push({
      x: clamp(x, 16, W - 16),
      y,
      vy: 56,
      type,
    });
  }

  function maybeDrop(x, y, scale = 1) {
    if (rng.next() < cfg.dropChance * scale) {
      spawnPickup(x, y, rng.pick(POWER_ORDER));
    }
  }

  function applyPickup(p) {
    const def = POWER_DEFS[p.type];
    let extra = "";
    if (p.type === "rapid") {
      player.rapidTimer = Math.max(player.rapidTimer, RAPID_TIME);
    } else if (p.type === "twin") {
      player.twinTimer = Math.max(player.twinTimer, TWIN_TIME);
    } else if (p.type === "shield") {
      player.shieldTimer = Math.max(player.shieldTimer, SHIELD_TIME);
    } else if (p.type === "x2") {
      player.x2Timer = Math.max(player.x2Timer, X2_TIME);
    } else if (p.type === "repair") {
      if (lives < MAX_LIVES) {
        lives += 1;
        extra = " +1 HULL";
      } else {
        award(250);
        extra = " +250";
      }
    }
    const gained = award(25);
    addFlash(p.x, p.y, def.color, 8);
    addFloater(p.x, p.y - 8, `+${gained}`, def.color);
    setNotice(`${def.name}${extra}`, def.color);
  }

  function damagePlayer(source) {
    if (state !== "playing" || phase !== "play") return false;
    if (player.invuln > 0) return false;
    if (player.shieldTimer > 0) {
      player.invuln = 0.35;
      addFlash(player.x, player.y, "#7dffcf", 8);
      addFloater(player.x, player.y - 16, "AEGIS", "#7dffcf");
      return true;
    }
    lives -= 1;
    player.invuln = 1.45;
    addFlash(player.x, player.y, "#ff7a6b", 10);
    addFloater(player.x, player.y - 16, "HULL -1", "#ff9f9f");
    if (lives <= 0) {
      lives = 0;
      triggerOver("OUTPOST LOST");
    }
    return true;
  }

  function triggerOver(reason) {
    if (state !== "playing") return;
    state = "over";
    phase = "done";
    message = reason;
    bannerTimer = 0;
    noticeTimer = 0;
  }

  function clearLevel() {
    if (state !== "playing" || phase !== "play") return;
    phase = "clear";
    phaseTimer = CLEAR_TIME;
    const gained = award(cfg.clearBonus);
    setBanner(`${cfg.name} CLEAR`, `SECTOR BONUS +${gained}`, CLEAR_TIME, cfg.accent2);
    enemyShots = [];
    pickups = [];
    if (laser) laser.state = "idle";
  }

  function winGame() {
    state = "won";
    phase = "done";
    score += 500;
    message = "HELIOS ENDURES - The Cinder Swarm is broken and the miners are safe.";
    bannerTimer = 0;
    noticeTimer = 0;
  }

  function advanceLevel() {
    if (level < LEVEL_COUNT) {
      startLevel(level + 1);
    } else {
      winGame();
    }
  }

  function formationBox(e) {
    const f = formation;
    const cx = f.x + e.col * f.cellW + f.cellW / 2;
    const cy = f.y + e.row * f.cellH + f.cellH / 2;
    const hw = e.kind === "cruiser" ? 11 : 9;
    const hh = e.kind === "cruiser" ? 8 : 6;
    return {
      cx,
      cy,
      left: cx - hw,
      right: cx + hw,
      top: cy - hh,
      bottom: cy + hh,
    };
  }

  function formationScore(kind) {
    if (kind === "cruiser") return 25 + level * 10;
    return 10 + (level - 1) * 5;
  }

  function formationMove(step) {
    if (!formation) return;
    const f = formation;
    let minCol = f.cols;
    let maxCol = -1;
    let maxRow = -1;
    let aliveCount = 0;
    for (let i = 0; i < f.enemies.length; i += 1) {
      const e = f.enemies[i];
      if (!e.alive) continue;
      aliveCount += 1;
      if (e.col < minCol) minCol = e.col;
      if (e.col > maxCol) maxCol = e.col;
      if (e.row > maxRow) maxRow = e.row;
    }
    if (aliveCount === 0) return;

    const killed = f.enemies.length - aliveCount;
    const speed = Math.min(
      cfg.formMax,
      cfg.formSpeed + f.descents * cfg.formRamp + killed * cfg.killRamp,
    );
    const margin = 14;
    const leftEdge = f.x + minCol * f.cellW;
    const rightEdge = f.x + (maxCol + 1) * f.cellW;
    const move = speed * step * f.dir;
    if (
      (f.dir < 0 && leftEdge + move < margin) ||
      (f.dir > 0 && rightEdge + move > W - margin)
    ) {
      f.dir = -f.dir;
      f.y += cfg.dropStep;
      f.descents += 1;
      const bottom = f.y + (maxRow + 1) * f.cellH - 2;
      if (bottom >= BASE_LINE) {
        addFlash(f.x + f.cellW, BASE_LINE, "#ff7a6b", 10);
        triggerOver("OUTPOST BREACHED");
      }
    } else {
      f.x += move;
    }
  }

  function formationFire(step) {
    if (!formation) return;
    shootTimer -= step;
    if (shootTimer > 0) return;
    shootTimer = cfg.fireInterval;
    const alive = [];
    for (let i = 0; i < formation.enemies.length; i += 1) {
      if (formation.enemies[i].alive) alive.push(formation.enemies[i]);
    }
    if (alive.length === 0) return;
    if (rng.next() >= cfg.fireChance) return;
    const pick = alive[Math.min(alive.length - 1, Math.floor(rng.next() * alive.length))];
    const box = formationBox(pick);
    const spd = cfg.shotSpeed + Math.min(28, formation.descents * 3);
    enemyShots.push({
      x: box.cx,
      y: box.bottom + 2,
      vx: 0,
      vy: spd,
      kind: "drone",
    });
    if (
      cfg.doubleChance &&
      alive.length > 3 &&
      rng.next() < cfg.doubleChance
    ) {
      const pick2 = alive[Math.min(alive.length - 1, Math.floor(rng.next() * alive.length))];
      const box2 = formationBox(pick2);
      enemyShots.push({
        x: box2.cx,
        y: box2.bottom + 2,
        vx: 0,
        vy: spd,
        kind: "drone",
      });
    }
  }

  function spawnDiver() {
    const baseX = rng.int(42, W - 42);
    divers.push({
      x: baseX,
      baseX,
      y: TOP_HUD - 6,
      age: 0,
      phase: rng.next() * Math.PI * 2,
      amp: 22 + rng.next() * 16,
      vy: cfg.diverSpeed + rng.next() * 16,
      hp: 1,
      maxHp: 1,
    });
  }

  function updateDivers(step) {
    if (cfg.mode === "formation" && cfg.divers) {
      if (diversToSpawn > 0) {
        diverSpawnTimer -= step;
        if (diverSpawnTimer <= 0) {
          spawnDiver();
          diversToSpawn -= 1;
          diverSpawnTimer = cfg.diverInterval;
        }
      }
    }
    for (let i = divers.length - 1; i >= 0; i -= 1) {
      const d = divers[i];
      d.age += step;
      d.y += d.vy * step;
      d.x = clamp(d.baseX + Math.sin(d.age * 3.2 + d.phase) * d.amp, 14, W - 14);
      if (d.y > H + 12) {
        divers.splice(i, 1);
        continue;
      }
      if (
        Math.abs(d.x - player.x) <= 12 &&
        Math.abs(d.y - player.y) <= 10
      ) {
        addFlash(d.x, d.y, "#ffb347", 6);
        divers.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("diver");
          if (state !== "playing") return;
        }
      }
    }
  }

  function spawnSwarmEnemy() {
    if (!boss) return;
    const kind = rng.next() < 0.55 ? "drone" : "cruiser";
    const hp = kind === "cruiser" ? 2 : 1;
    swarm.push({
      x: clamp(boss.x + rng.next() * 36 - 18, 24, W - 24),
      y: boss.y + 18,
      vx: rng.next() * 44 - 22,
      vy: cfg.swarmVyMin + rng.next() * (cfg.swarmVyMax - cfg.swarmVyMin),
      age: rng.next() * 3,
      phase: rng.next() * Math.PI * 2,
      kind,
      hp,
      maxHp: hp,
    });
  }

  function updateBoss(step) {
    if (!boss) return;
    const hpFrac = Math.max(0, boss.hp) / boss.maxHp;
    boss.x += cfg.bossSpeed * boss.dir * step;
    const minX = 64;
    const maxX = W - 64;
    if (boss.x < minX) {
      boss.x = minX;
      boss.dir = 1;
    } else if (boss.x > maxX) {
      boss.x = maxX;
      boss.dir = -1;
    }
    boss.y = 62 + Math.sin(animTime * 1.4) * 3;
    if (boss.flash > 0) boss.flash = Math.max(0, boss.flash - step);

    boss.fireTimer -= step;
    if (boss.fireTimer <= 0) {
      boss.fireTimer = Math.max(0.72, cfg.bossFireInterval - (1 - hpFrac) * 0.55);
      const side = boss.turretSide;
      boss.turretSide = -side;
      const tx = boss.x + side * 24;
      const ty = boss.y + 13;
      const dx = player.x - tx;
      const dy = player.y - ty;
      const len = Math.hypot(dx, dy) || 1;
      const spd = cfg.bossShotSpeed + (1 - hpFrac) * 35;
      const pushShot = (angle) => {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const ax = (dx / len) * c - (dy / len) * s;
        const ay = (dx / len) * s + (dy / len) * c;
        enemyShots.push({
          x: tx,
          y: ty,
          vx: ax * spd,
          vy: ay * spd,
          kind: "boss",
        });
      };
      pushShot(0);
      if (hpFrac < 0.6) {
        pushShot(-0.22);
        pushShot(0.22);
      }
      addFlash(tx, ty, "#ffb347", 3);
    }

    bossSpawnTimer -= step;
    if (bossSpawnTimer <= 0) {
      const room = cfg.spawnMax - swarm.length;
      if (room > 0) {
        spawnSwarmEnemy();
        if (room > 1) spawnSwarmEnemy();
      }
      bossSpawnTimer = Math.max(2.4, cfg.spawnInterval - (1 - hpFrac) * 0.9);
    }
  }

  function updateSwarm(step) {
    for (let i = swarm.length - 1; i >= 0; i -= 1) {
      const e = swarm[i];
      e.age += step;
      e.x += e.vx * step + Math.sin(e.age * 2.2 + e.phase) * 18 * step;
      if (e.x < 16) {
        e.x = 16;
        e.vx = Math.abs(e.vx);
      } else if (e.x > W - 16) {
        e.x = W - 16;
        e.vx = -Math.abs(e.vx);
      }
      e.y += e.vy * step;
      if (e.y >= BASE_LINE - 2) {
        addFlash(e.x, BASE_LINE, "#ff7a6b", 8);
        swarm.splice(i, 1);
        triggerOver("OUTPOST BREACHED");
        return;
      }
      if (Math.abs(e.x - player.x) <= 11 && Math.abs(e.y - player.y) <= 10) {
        addFlash(e.x, e.y, "#ffb347", 6);
        swarm.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("swarm");
          if (state !== "playing") return;
        }
      }
    }
  }

  function updateAsteroids(step) {
    asteroidTimer -= step;
    if (asteroidTimer <= 0 && boss) {
      asteroidTimer = cfg.asteroidInterval;
      asteroids.push({
        x: rng.int(28, W - 28),
        y: TOP_HUD - 8,
        vy: cfg.asteroidVyMin + rng.next() * (cfg.asteroidVyMax - cfg.asteroidVyMin),
        r: rng.int(6, 8),
        hp: 2,
        maxHp: 2,
        rot: rng.next() * 6,
      });
    }
    for (let i = asteroids.length - 1; i >= 0; i -= 1) {
      const a = asteroids[i];
      a.y += a.vy * step;
      a.rot += step * 2.4;
      if (a.y + a.r >= BASE_LINE) {
        addFlash(a.x, BASE_LINE, "#ffb347", 5);
        asteroids.splice(i, 1);
        continue;
      }
      if (
        Math.abs(a.x - player.x) <= a.r + 6 &&
        Math.abs(a.y - player.y) <= a.r + 6
      ) {
        addFlash(a.x, a.y, "#ffb347", 7);
        asteroids.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("asteroid");
          if (state !== "playing") return;
        }
      }
    }
  }

  function updateLaser(step) {
    if (!laser) return;
    if (laser.state === "idle") {
      laser.timer -= step;
      if (laser.timer <= 0) {
        laser.x = LASER_LANES[rng.int(0, LASER_LANES.length - 1)];
        laser.state = "warn";
        laser.timer = cfg.laserWarn;
        laser.hit = false;
      }
    } else if (laser.state === "warn") {
      laser.timer -= step;
      if (laser.timer <= 0) {
        laser.state = "fire";
        laser.timer = cfg.laserFire;
      }
    } else if (laser.state === "fire") {
      laser.timer -= step;
      if (
        !laser.hit &&
        player.invuln <= 0 &&
        Math.abs(player.x - laser.x) <= 13
      ) {
        laser.hit = true;
        if (damagePlayer("laser") && state !== "playing") return;
      }
      if (laser.timer <= 0) {
        laser.state = "idle";
        const hpFrac = boss ? Math.max(0, boss.hp) / boss.maxHp : 0;
        laser.timer = Math.max(3.2, cfg.laserInterval - (1 - hpFrac) * 0.8);
      }
    }
  }

  function damageFormation(e, box) {
    e.hp -= 1;
    const style = cfg.styles[e.row % cfg.styles.length];
    if (e.hp > 0) {
      addFlash(box.cx, box.cy, "#ffd166", 4);
      addFloater(box.cx, box.cy - 8, "ARMOR", "#ffd166");
      return;
    }
    e.alive = false;
    addFlash(box.cx, box.cy, style.main, 7);
    const gained = award(formationScore(e.kind));
    addFloater(box.cx, box.cy - 8, `+${gained}`, cfg.accent2);
    maybeDrop(box.cx, box.cy);
  }

  function damageDiver(d) {
    addFlash(d.x, d.y, "#ffb347", 7);
    const gained = award(40);
    addFloater(d.x, d.y - 8, `+${gained}`, cfg.accent2);
    maybeDrop(d.x, d.y, 0.85);
  }

  function damageSwarm(e) {
    e.hp -= 1;
    const style = cfg.styles[(e.kind === "cruiser" ? 1 : 0)];
    if (e.hp > 0) {
      addFlash(e.x, e.y, "#ffd166", 4);
      return;
    }
    const gained = award(e.kind === "cruiser" ? 45 : 20);
    addFlash(e.x, e.y, style.main, 7);
    addFloater(e.x, e.y - 8, `+${gained}`, cfg.accent2);
    maybeDrop(e.x, e.y);
  }

  function damageAsteroid(a) {
    a.hp -= 1;
    if (a.hp > 0) {
      addFlash(a.x, a.y, "#9b8770", 4);
      return;
    }
    addFlash(a.x, a.y, "#ffb347", 7);
    const gained = award(15);
    addFloater(a.x, a.y - 8, `+${gained}`, cfg.accent2);
  }

  function defeatBoss() {
    if (!boss) return;
    const gained = award(600);
    addFloater(boss.x, boss.y - 22, `+${gained}`, cfg.accent2);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      addFlash(
        boss.x + Math.cos(a) * 26,
        boss.y + Math.sin(a) * 14,
        i % 2 === 0 ? "#ffd166" : "#ff6b4a",
        8,
      );
    }
    for (let i = 0; i < swarm.length; i += 1) {
      const e = swarm[i];
      addFlash(e.x, e.y, "#ff9f6b", 6);
      award(e.kind === "cruiser" ? 45 : 20);
    }
    swarm = [];
    asteroids = [];
    enemyShots = [];
    boss = null;
    laser = null;
    clearLevel();
  }

  function damageBoss(box) {
    if (!boss) return;
    boss.hp -= 1;
    boss.flash = 0.1;
    addFlash(box.x, box.y, boss.hp > 0 ? "#ffd166" : "#ff6b4a", 4);
    if (boss.hp <= 0) {
      boss.hp = 0;
      defeatBoss();
    }
  }

  function updatePlayerBullets(step) {
    for (let i = bullets.length - 1; i >= 0; i -= 1) {
      const b = bullets[i];
      b.x += (b.vx || 0) * step;
      b.y += b.vy * step;
      if (b.y < TOP_HUD - 6 || b.x < -6 || b.x > W + 6) {
        bullets.splice(i, 1);
        continue;
      }

      let hit = false;

      if (formation) {
        const f = formation;
        for (let j = 0; j < f.enemies.length; j += 1) {
          const e = f.enemies[j];
          if (!e.alive) continue;
          const box = formationBox(e);
          if (
            b.x >= box.left - 2 &&
            b.x <= box.right + 2 &&
            b.y >= box.top - 5 &&
            b.y <= box.bottom + 4
          ) {
            damageFormation(e, box);
            hit = true;
            break;
          }
        }
      }

      if (!hit) {
        for (let j = divers.length - 1; j >= 0; j -= 1) {
          const d = divers[j];
          if (Math.abs(b.x - d.x) <= 9 && Math.abs(b.y - d.y) <= 7) {
            damageDiver(d);
            divers.splice(j, 1);
            hit = true;
            break;
          }
        }
      }

      if (!hit) {
        for (let j = swarm.length - 1; j >= 0; j -= 1) {
          const e = swarm[j];
          const hw = e.kind === "cruiser" ? 11 : 9;
          const hh = e.kind === "cruiser" ? 8 : 6;
          if (Math.abs(b.x - e.x) <= hw && Math.abs(b.y - e.y) <= hh) {
            damageSwarm(e);
            if (e.hp <= 0) swarm.splice(j, 1);
            hit = true;
            break;
          }
        }
      }

      if (!hit && boss) {
        if (
          Math.abs(b.x - boss.x) <= 37 &&
          Math.abs(b.y - boss.y) <= 20
        ) {
          damageBoss({ x: b.x, y: b.y });
          hit = true;
        }
      }

      if (!hit) {
        for (let j = asteroids.length - 1; j >= 0; j -= 1) {
          const a = asteroids[j];
          if (Math.abs(b.x - a.x) <= a.r && Math.abs(b.y - a.y) <= a.r) {
            damageAsteroid(a);
            if (a.hp <= 0) asteroids.splice(j, 1);
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        bullets.splice(i, 1);
        if (state !== "playing" || phase !== "play") return;
      }
    }
  }

  function updateEnemyShots(step) {
    for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
      const s = enemyShots[i];
      s.x += (s.vx || 0) * step;
      s.y += s.vy * step;
      if (s.y > H + 10 || s.y < TOP_HUD - 12 || s.x < -10 || s.x > W + 10) {
        enemyShots.splice(i, 1);
        continue;
      }
      if (
        Math.abs(s.x - player.x) <= 6 &&
        Math.abs(s.y - player.y) <= 7
      ) {
        enemyShots.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("shot");
          if (state !== "playing") return;
        }
      }
    }
  }

  function updateVisuals(step) {
    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const f = flashes[i];
      f.life -= step;
      if (f.life <= 0) {
        flashes.splice(i, 1);
        continue;
      }
      f.x += f.vx * step;
      f.y += f.vy * step;
      f.vy += 80 * step;
    }
    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const ft = floaters[i];
      ft.life -= step;
      if (ft.life <= 0) {
        floaters.splice(i, 1);
        continue;
      }
      ft.y -= 20 * step;
    }
  }

  function checkLevelClear() {
    if (state !== "playing" || phase !== "play") return;
    if (cfg.mode === "formation") {
      let anyAlive = false;
      if (formation) {
        for (let i = 0; i < formation.enemies.length; i += 1) {
          if (formation.enemies[i].alive) {
            anyAlive = true;
            break;
          }
        }
      }
      const diversWaiting = diversToSpawn > 0 || divers.length > 0;
      if (!anyAlive && !diversWaiting) clearLevel();
    }
  }

  function fireShot() {
    const rapid = player.rapidTimer > 0;
    const twin = player.twinTimer > 0;
    player.fireCooldown = rapid ? RAPID_FIRE_CD : BASE_FIRE_CD;
    if (twin) {
      bullets.push({ x: player.x - 6, y: player.y - 9, vx: 0, vy: -BULLET_SPEED, rapid });
      bullets.push({ x: player.x + 6, y: player.y - 9, vx: 0, vy: -BULLET_SPEED, rapid });
    } else {
      bullets.push({ x: player.x, y: player.y - 10, vx: 0, vy: -BULLET_SPEED, rapid });
    }
  }

  function updateGame(input, dt) {
    const step = clamp(Number(dt) || 0, 0, 0.05);
    if (state === "title") {
      animTime += step;
      return;
    }
    if (state === "won" || state === "over") {
      return;
    }
    if (state !== "playing" || step <= 0) return;

    animTime += step;
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - step);
    if (noticeTimer > 0) noticeTimer = Math.max(0, noticeTimer - step);
    updateVisuals(step);

    if (phase === "clear") {
      phaseTimer -= step;
      if (phaseTimer <= 0) advanceLevel();
      return;
    }
    if (phase !== "play") return;

    runTime += step;

    player.rapidTimer = Math.max(0, player.rapidTimer - step);
    player.twinTimer = Math.max(0, player.twinTimer - step);
    player.shieldTimer = Math.max(0, player.shieldTimer - step);
    player.x2Timer = Math.max(0, player.x2Timer - step);
    player.invuln = Math.max(0, player.invuln - step);
    player.fireCooldown = Math.max(0, player.fireCooldown - step);

    const ax = input && typeof input.axisX === "function" ? input.axisX() : 0;
    const ay = input && typeof input.axisY === "function" ? input.axisY() : 0;
    player.x = clamp(player.x + ax * SHIP_SPEED_X * step, SHIP_MIN_X, SHIP_MAX_X);
    player.y = clamp(player.y + ay * SHIP_SPEED_Y * step, SHIP_MIN_Y, SHIP_MAX_Y);

    const firing =
      input &&
      ((typeof input.down === "function" && input.down(BUTTON_BITS.A)) ||
        (typeof input.hit === "function" && input.hit(BUTTON_BITS.A)));
    if (firing && player.fireCooldown <= 0) fireShot();

    if (formation) {
      formationMove(step);
      if (state !== "playing") return;
      formationFire(step);
    }

    if (diversToSpawn > 0 || divers.length > 0) {
      updateDivers(step);
      if (state !== "playing") return;
    }

    if (boss) {
      updateBoss(step);
      updateSwarm(step);
      if (state !== "playing") return;
      updateAsteroids(step);
      if (state !== "playing") return;
      updateLaser(step);
      if (state !== "playing") return;
    }

    supplyTimer -= step;
    if (supplyTimer <= 0) {
      supplyTimer = cfg.supplyInterval + rng.next() * 1.5;
      spawnPickup(rng.int(36, W - 36), TOP_HUD + 2, nextSupplyType());
    }

    updatePlayerBullets(step);
    if (state !== "playing" || phase !== "play") return;

    for (let i = pickups.length - 1; i >= 0; i -= 1) {
      const p = pickups[i];
      p.y += p.vy * step;
      if (p.y > H + 10) {
        pickups.splice(i, 1);
        continue;
      }
      if (Math.abs(p.x - player.x) <= 13 && Math.abs(p.y - player.y) <= 13) {
        pickups.splice(i, 1);
        applyPickup(p);
      }
    }

    if (formation) {
      let touched = false;
      for (let i = 0; i < formation.enemies.length; i += 1) {
        const e = formation.enemies[i];
        if (!e.alive) continue;
        const box = formationBox(e);
        const padX = e.kind === "cruiser" ? 5 : 3;
        const padY = e.kind === "cruiser" ? 3 : 2;
        if (
          Math.abs(player.x - box.cx) <= 6 + padX &&
          Math.abs(player.y - box.cy) <= 7 + padY
        ) {
          touched = true;
          break;
        }
      }
      if (touched && player.invuln <= 0) {
        damagePlayer("collision");
        if (state !== "playing") return;
      }
    }

    updateEnemyShots(step);
    if (state !== "playing") return;

    checkLevelClear();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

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

  function disc(ctx, cx, cy, radius, color) {
    const rr = Math.max(0, Math.floor(radius));
    const c = Math.round(cx);
    const cyi = Math.round(cy);
    for (let dy = -rr; dy <= rr; dy += 1) {
      const dx = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
      r(ctx, c - dx, cyi + dy, dx * 2 + 1, 1, color);
    }
  }

  function drawDrone(ctx, cx, cy, style) {
    const x = Math.round(cx);
    const y = Math.round(cy);
    r(ctx, x - 6, y - 4, 12, 8, style.dark);
    r(ctx, x - 4, y - 5, 8, 4, style.main);
    r(ctx, x - 5, y - 1, 10, 3, style.main);
    r(ctx, x - 2, y - 2, 4, 3, style.eye);
    r(ctx, x - 1, y - 1, 2, 1, style.dark);
    r(ctx, x - 9, y - 1, 3, 4, style.main);
    r(ctx, x + 6, y - 1, 3, 4, style.main);
    r(ctx, x - 8, y + 3, 2, 2, style.dark);
    r(ctx, x + 6, y + 3, 2, 2, style.dark);
    r(ctx, x - 5, y - 7, 2, 2, style.main);
    r(ctx, x + 3, y - 7, 2, 2, style.main);
    r(ctx, x - 2, y + 4, 4, 2, style.dark);
  }

  function drawCruiser(ctx, cx, cy, style, hp, maxHp, accent) {
    const x = Math.round(cx);
    const y = Math.round(cy);
    r(ctx, x - 10, y - 5, 20, 10, style.dark);
    r(ctx, x - 12, y - 2, 24, 4, style.main);
    r(ctx, x - 8, y - 8, 16, 4, style.main);
    r(ctx, x - 8, y + 4, 16, 3, style.dark);
    r(ctx, x - 3, y - 3, 6, 5, style.eye);
    r(ctx, x - 2, y - 2, 3, 3, style.dark);
    r(ctx, x - 5, y + 5, 3, 2, style.main);
    r(ctx, x + 2, y + 5, 3, 2, style.main);
    if (hp >= maxHp) {
      r(ctx, x - 12, y - 8, 3, 2, accent);
      r(ctx, x + 9, y - 8, 3, 2, accent);
      r(ctx, x - 13, y - 1, 2, 4, accent);
      r(ctx, x + 11, y - 1, 2, 4, accent);
      r(ctx, x - 4, y - 10, 8, 1, accent);
    } else {
      r(ctx, x - 6, y - 4, 2, 2, "#0b1020");
      r(ctx, x + 4, y + 1, 2, 2, "#0b1020");
      r(ctx, x + 1, y - 6, 2, 2, accent);
    }
  }

  function drawDiver(ctx, d, style, accent) {
    const x = Math.round(d.x);
    const y = Math.round(d.y);
    r(ctx, x - 8, y - 1, 16, 4, style.dark);
    r(ctx, x - 3, y - 7, 6, 12, style.main);
    r(ctx, x - 6, y + 2, 12, 3, style.main);
    r(ctx, x - 1, y - 4, 2, 4, style.eye);
    r(ctx, x - 8, y + 3, 3, 3, style.dark);
    r(ctx, x + 5, y + 3, 3, 3, style.dark);
    r(ctx, x - 2, y - 9, 4, 3, accent);
    r(ctx, x - 1, y - 12, 2, 4, accent);
  }

  function drawSwarmEnemy(ctx, e) {
    const style = cfg.styles[e.kind === "cruiser" ? 1 : 0];
    if (e.kind === "cruiser") {
      drawCruiser(ctx, e.x, e.y, style, e.hp, e.maxHp, cfg.accent);
    } else {
      drawDrone(ctx, e.x, e.y, style);
    }
  }

  function drawBoss(ctx) {
    if (!boss) return;
    const x = Math.round(boss.x);
    const y = Math.round(boss.y);
    const flash = boss.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    const eng = Math.floor(animTime * 18) % 2 === 0 ? 9 : 6;
    r(ctx, x - 46 - eng, y - 5, eng, 9, "#ff7a3d");
    r(ctx, x + 38, y - 5, eng, 9, "#ff7a3d");
    r(ctx, x - 48, y - 2, 6, 4, "#ffd166");
    r(ctx, x + 42, y - 2, 6, 4, "#ffd166");

    r(ctx, x - 42, y - 10, 84, 14, "#3a1014");
    r(ctx, x - 46, y - 4, 92, 8, "#5a1818");
    r(ctx, x - 38, y - 15, 76, 8, "#7a2420");
    r(ctx, x - 30, y - 18, 60, 6, "#a33a2c");
    r(ctx, x - 24, y - 12, 48, 18, flash ? "#ffd6c2" : "#c94832");
    r(ctx, x - 20, y + 6, 40, 8, "#6e211e");

    r(ctx, x - 10, y - 8, 20, 14, "#2a0b0e");
    const corePulse = Math.floor(animTime * 6) % 2 === 0;
    r(ctx, x - 6, y - 5, 12, 8, corePulse ? "#ffd166" : "#ff7a3d");
    r(ctx, x - 3, y - 3, 6, 4, "#fff3b0");

    r(ctx, x - 18, y - 14, 8, 4, "#ffb347");
    r(ctx, x + 10, y - 14, 8, 4, "#ffb347");
    r(ctx, x - 16, y - 13, 4, 2, "#2a0b0e");
    r(ctx, x + 12, y - 13, 4, 2, "#2a0b0e");

    const firing = boss.fireTimer < 0.35;
    const turretCol = firing ? "#fff3b0" : "#ffb347";
    r(ctx, x - 30, y + 8, 12, 8, "#2a0b0e");
    r(ctx, x - 27, y + 10, 6, 6, turretCol);
    r(ctx, x - 25, y + 15, 2, 5, "#ff9f6b");
    r(ctx, x + 18, y + 8, 12, 8, "#2a0b0e");
    r(ctx, x + 21, y + 10, 6, 6, turretCol);
    r(ctx, x + 23, y + 15, 2, 5, "#ff9f6b");

    for (let i = 0; i < 5; i += 1) {
      const lit = (Math.floor(animTime * 5) + i) % 3 === 0;
      r(ctx, x - 40 + i * 19, y - 6, 2, 2, lit ? "#ffd166" : "#7a2420");
    }

    if (boss.hp <= boss.maxHp * 0.5) {
      r(ctx, x - 14, y - 16, 4, 2, "#2a0b0e");
      r(ctx, x + 8, y - 4, 6, 2, "#2a0b0e");
    }
    if (boss.hp <= boss.maxHp * 0.25) {
      const puff = Math.floor(animTime * 8) % 3;
      r(ctx, x - 18 + puff * 2, y - 22 - puff * 2, 4, 4, "#6e2b25");
      r(ctx, x + 10 - puff * 2, y - 20 - puff, 3, 3, "#5a1818");
    }
  }

  function drawAsteroid(ctx, a) {
    const x = Math.round(a.x);
    const y = Math.round(a.y);
    const rad = a.r;
    r(ctx, x - Math.round(rad * 0.5), y - rad, Math.round(rad), rad * 2, "#6b5a4a");
    r(ctx, x - rad, y - Math.round(rad * 0.5), rad * 2, rad, "#6b5a4a");
    r(ctx, x - Math.round(rad * 0.6), y - Math.round(rad * 0.6), Math.round(rad * 0.8), Math.round(rad * 0.7), "#9b8770");
    r(ctx, x - 2, y - 2, 4, 4, "#4a3b30");
    r(ctx, x + 2, y + 2, 3, 3, "#4a3b30");
    if (a.hp < a.maxHp) {
      r(ctx, x - 4, y, 2, 3, "#2a0b0e");
      r(ctx, x + 1, y - 4, 3, 2, "#2a0b0e");
    }
  }

  function drawPickup(ctx, p) {
    const def = POWER_DEFS[p.type];
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const pulse = Math.floor(animTime * 8) % 2 === 0;
    r(ctx, x - 8, y - 6, 16, 12, "#050912");
    r(ctx, x - 9, y - 3, 2, 6, def.color);
    r(ctx, x + 7, y - 3, 2, 6, def.color);
    r(ctx, x - 8, y - 7, 16, 2, def.color);
    r(ctx, x - 8, y + 5, 16, 2, def.color);
    r(ctx, x - 6, y - 4, 12, 8, pulse ? "#122036" : "#0b1428");
    txt(ctx, def.icon, x, y - 5, def.color, 9, "center");
    if (pulse) {
      r(ctx, x - 1, y - 10, 2, 2, def.color);
      r(ctx, x - 5, y + 8, 2, 2, def.color);
      r(ctx, x + 3, y + 8, 2, 2, def.color);
    }
  }

  function drawPlayer(ctx) {
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    const blink = player.invuln > 0 && Math.floor(animTime * 18) % 2 === 0;

    if (!blink) {
      r(ctx, x - 8, y + 1, 5, 5, "#2aa8d8");
      r(ctx, x + 3, y + 1, 5, 5, "#2aa8d8");
      r(ctx, x - 9, y + 4, 3, 2, "#1a7196");
      r(ctx, x + 6, y + 4, 3, 2, "#1a7196");
      r(ctx, x - 3, y - 5, 6, 10, "#9eeeff");
      r(ctx, x - 2, y - 8, 4, 4, "#f2fdff");
      r(ctx, x - 1, y - 10, 2, 2, "#ffffff");
      r(ctx, x - 1, y - 3, 2, 4, "#123a6b");
      r(ctx, x - 2, y + 5, 4, 2, "#2b7ca8");
      if (player.twinTimer > 0) {
        r(ctx, x - 9, y, 3, 3, "#8fe8ff");
        r(ctx, x + 6, y, 3, 3, "#8fe8ff");
      }
      if (player.rapidTimer > 0) {
        r(ctx, x - 1, y - 12, 2, 3, "#ffd166");
      }
      const flame = Math.floor(animTime * 24) % 2 === 0 ? 4 : 2;
      r(ctx, x - 2, y + 7, 4, flame, player.rapidTimer > 0 ? "#ffd166" : "#ffb347");
      r(ctx, x - 1, y + 7 + flame, 2, 2, "#ff6b3d");
    } else {
      r(ctx, x - 10, y - 4, 3, 2, "#3df2c8");
      r(ctx, x + 7, y - 4, 3, 2, "#3df2c8");
      r(ctx, x - 10, y + 4, 3, 2, "#3df2c8");
      r(ctx, x + 7, y + 4, 3, 2, "#3df2c8");
      r(ctx, x - 1, y - 9, 2, 2, "#b8fff0");
      r(ctx, x - 1, y + 8, 2, 2, "#b8fff0");
    }

    if (player.shieldTimer > 0) {
      const col = player.shieldTimer < 1.5 && Math.floor(animTime * 14) % 2 === 0 ? "#ffffff" : "#7dffcf";
      for (let i = 0; i < 18; i += 1) {
        const a = (i / 18) * Math.PI * 2 + animTime * 0.8;
        const bx = x + Math.cos(a) * 16;
        const by = y - 1 + Math.sin(a) * 14;
        r(ctx, bx - 1, by - 1, 2, 2, col);
      }
      r(ctx, x - 16, y - 1, 2, 2, col);
      r(ctx, x + 14, y - 1, 2, 2, col);
    }
  }

  function drawLaser(ctx) {
    if (!laser || laser.state === "idle") return;
    const x = Math.round(laser.x);
    if (laser.state === "warn") {
      const blink = Math.floor(animTime * 14) % 2 === 0;
      const col = blink ? "#ffd166" : "#ff5548";
      for (let y = TOP_HUD + 2; y < BASE_LINE; y += 10) {
        r(ctx, x - 1, y, 2, 6, col);
      }
      r(ctx, x - 10, BASE_LINE - 2, 20, 2, col);
      r(ctx, x - 1, TOP_HUD + 1, 2, 2, col);
      const pct = clamp(laser.timer / cfg.laserWarn, 0, 1);
      r(ctx, x - 12, BASE_LINE - 6, Math.round(24 * (1 - pct)), 2, "#ffd166");
    } else if (laser.state === "fire") {
      const flick = Math.floor(animTime * 30) % 2 === 0;
      r(ctx, x - 9, TOP_HUD, 18, BASE_LINE - TOP_HUD, "#ff3b30");
      r(ctx, x - 6, TOP_HUD, 12, BASE_LINE - TOP_HUD, "#ff7a3d");
      r(ctx, x - 3, TOP_HUD, 6, BASE_LINE - TOP_HUD, flick ? "#fff3b0" : "#ffd166");
      r(ctx, x - 2, TOP_HUD, 4, BASE_LINE - TOP_HUD, "#ffffff");
      for (let y = TOP_HUD + 8; y < BASE_LINE; y += 22) {
        const off = (Math.floor(animTime * 20 + y) % 3) - 1;
        r(ctx, x - 12 + off * 3, y, 4, 3, "#ffb347");
      }
    }
  }

  function drawDockRingBg(ctx) {
    const th = cfg;
    for (let a = 0; a < Math.PI * 2; a += 0.055) {
      const seg = Math.floor(a * 10 + animTime * 0.6) % 5;
      if (seg === 0) continue;
      const x = 160 + Math.cos(a) * 148;
      const y = 134 + Math.sin(a) * 52;
      r(ctx, x, y, 2, 2, th.ring);
      if (seg === 2) r(ctx, x, y, 3, 2, th.line);
    }
    for (let a = 0; a < Math.PI * 2; a += 0.09) {
      if (Math.floor(a * 8) % 3 === 0) continue;
      const x = 160 + Math.cos(a) * 96;
      const y = 126 + Math.sin(a) * 32;
      r(ctx, x, y, 2, 1, "#122846");
    }
    r(ctx, 0, 104, 10, 94, th.baseTop);
    r(ctx, 10, 120, 4, 58, th.ring);
    r(ctx, 310, 104, 10, 94, th.baseTop);
    r(ctx, 306, 120, 4, 58, th.ring);
    const blink = Math.floor(animTime * 2) % 2 === 0;
    r(ctx, 3, 112, 4, 3, blink ? th.window : th.windowDim);
    r(ctx, 313, 112, 4, 3, blink ? th.windowDim : th.window);
    r(ctx, 2, 170, 6, 3, th.towerMid);
    r(ctx, 312, 170, 6, 3, th.towerMid);
  }

  function drawRelayBeltBg(ctx) {
    const th = cfg;
    for (let k = 0; k < 4; k += 1) {
      const y = 98 + k * 28;
      for (let s = 0; s < 6; s += 1) {
        const x = ((s * 64 + animTime * (10 + k * 8) + k * 23) % (W + 60)) - 30;
        r(ctx, x, y, 26 - k * 2, 2, k % 2 ? th.ring : th.line);
      }
    }
    for (let i = 0; i < 3; i += 1) {
      const bx = 52 + i * 108;
      const by = 164;
      r(ctx, bx - 2, by, 4, 20, th.baseTop);
      r(ctx, bx - 8, by - 4, 16, 4, th.towerMid);
      r(ctx, bx - 1, by - 18, 2, 14, th.towerLight);
      const pulse = (animTime * 1.5 + i * 0.35) % 1;
      if (pulse < 0.7) {
        const rr = 6 + pulse * 18;
        r(ctx, bx - 1 - rr, by - 19, 2, 2, th.accent);
        r(ctx, bx + 1 + rr, by - 19, 2, 2, th.accent);
      }
      r(ctx, bx - 1, by - 20, 2, 2, th.accent2);
    }
  }

  function drawReactorBg(ctx) {
    const th = cfg;
    const pulseR = 46 + Math.sin(animTime * 3) * 2;
    disc(ctx, 160, 64, pulseR, th.ring);
    disc(ctx, 160, 64, 32, "#5a1a12");
    disc(ctx, 160, 64, 18, "#8f2a18");
    disc(ctx, 160, 64, 8, Math.floor(animTime * 4) % 2 ? "#ffb347" : "#ff7a3d");
    r(ctx, 14, TOP_HUD, 8, H - TOP_HUD, "#1c080b");
    r(ctx, 298, TOP_HUD, 8, H - TOP_HUD, "#1c080b");
    for (let y = 40; y < 210; y += 36) {
      r(ctx, 12, y, 12, 4, th.towerMid);
      r(ctx, 296, y, 12, 4, th.towerMid);
    }
    for (let i = 0; i < 16; i += 1) {
      const ex = (i * 67 + 19) % W;
      const ey = TOP_HUD + ((i * 37 + animTime * (14 + (i % 5) * 3)) % 164);
      r(ctx, ex, ey, 2, 2, i % 3 === 0 ? "#ff9f6b" : "#7a3126");
    }
  }

  function drawBackground(ctx) {
    const th = cfg;
    r(ctx, 0, 0, W, H, th.bg);
    r(ctx, 0, 120, W, 50, th.bgMid);
    r(ctx, 0, 170, W, 42, th.bgLow);
    for (let i = 0; i < 58; i += 1) {
      const sx = (i * 97 + 13 + level * 41) % W;
      const sy = TOP_HUD + 4 + ((i * 53 + 7) % 162);
      const bright = (i + Math.floor(animTime * 2)) % 11 === 0;
      r(
        ctx,
        sx,
        sy,
        bright ? 2 : 1,
        bright ? 2 : 1,
        bright ? th.starBright : th.starDim,
      );
    }
    if (level === 1) drawDockRingBg(ctx);
    else if (level === 2) drawRelayBeltBg(ctx);
    else drawReactorBg(ctx);
  }

  function drawBase(ctx) {
    const th = cfg;
    for (let x = 10; x < W - 10; x += 16) {
      r(ctx, x, BASE_LINE, 9, 2, th.line);
      if (Math.floor(animTime * 4 + x / 16) % 4 === 0) {
        r(ctx, x + 3, BASE_LINE - 1, 3, 2, th.accent);
      }
    }
    r(ctx, 0, 212, W, 28, th.base);
    r(ctx, 0, 212, W, 2, th.baseTop);

    if (level === 1) {
      for (let i = 0; i < 5; i += 1) {
        const bx = 22 + i * 62;
        r(ctx, bx, 204, 20, 8, th.tower);
        r(ctx, bx + 7, 197, 6, 8, th.towerMid);
        r(ctx, bx + 6, 194, 8, 3, th.towerLight);
        const lit = (Math.floor(animTime * 2) + i) % 3 === 0;
        r(ctx, bx + 8, 199, 3, 3, lit ? th.window : th.windowDim);
        r(ctx, bx + 2, 208, 4, 4, th.towerDark);
        r(ctx, bx + 14, 208, 4, 4, th.towerDark);
      }
      r(ctx, 140, 205, 40, 7, th.tower);
      r(ctx, 156, 199, 8, 6, th.towerMid);
      r(ctx, 159, 222, 4, 12, th.towerMid);
      r(ctx, 154, 226, 12, 4, th.towerLight);
    } else if (level === 2) {
      for (let i = 0; i < 4; i += 1) {
        const bx = 30 + i * 82;
        r(ctx, bx, 202, 16, 10, th.tower);
        r(ctx, bx + 6, 194, 4, 10, th.towerMid);
        r(ctx, bx + 1, 190, 14, 4, th.towerLight);
        r(ctx, bx + 6, 190, 4, 4, th.accent);
        const lit = (Math.floor(animTime * 2) + i) % 3 !== 0;
        r(ctx, bx + 3, 205, 3, 3, lit ? th.window : th.windowDim);
        r(ctx, bx + 10, 205, 3, 3, lit ? th.windowDim : th.window);
      }
      r(ctx, 144, 204, 32, 8, th.tower);
      r(ctx, 158, 196, 4, 10, th.towerMid);
      r(ctx, 150, 228, 20, 4, th.towerMid);
    } else {
      disc(ctx, 160, 240, 32, th.tower);
      disc(ctx, 160, 240, 23, th.towerMid);
      const core = Math.floor(animTime * 4) % 2 === 0 ? "#ffb347" : "#ff7a3d";
      disc(ctx, 160, 240, 13, core);
      disc(ctx, 160, 240, 5, "#fff3b0");
      r(ctx, 28, 202, 22, 12, th.tower);
      r(ctx, 30, 198, 18, 5, th.towerMid);
      r(ctx, 270, 202, 22, 12, th.tower);
      r(ctx, 272, 198, 18, 5, th.towerMid);
      r(ctx, 32, 206, 4, 3, th.window);
      r(ctx, 282, 206, 4, 3, th.windowDim);
      r(ctx, 0, 226, W, 4, th.towerMid);
      for (let x = 0; x < W; x += 24) {
        r(ctx, x, 214, 10, 4, th.towerDark);
        r(ctx, x + 12, 214, 10, 4, th.tower);
      }
    }
  }

  function drawHud(ctx) {
    const th = cfg;
    r(ctx, 0, 0, W, TOP_HUD, "#050912");
    r(ctx, 0, TOP_HUD - 2, W, 2, th.line);
    txt(ctx, `SCORE ${String(score).padStart(6, "0")}`, 6, 3, "#8fe8ff", 9, "left");
    txt(ctx, `S${level} ${th.name}`, W / 2, 3, th.accent, 9, "center");
    txt(ctx, `HULL ${lives}`, W - 6, 3, "#ff9f9f", 9, "right");

    const effects = [
      ["rapidTimer", "RAPID", "#ffd166"],
      ["twinTimer", "TWIN", "#8fe8ff"],
      ["shieldTimer", "AEGIS", "#7dffcf"],
      ["x2Timer", "x2", "#ffb84d"],
    ];
    let ex = 6;
    let any = false;
    for (let i = 0; i < effects.length; i += 1) {
      const [key, name, color] = effects[i];
      const t = player[key];
      if (t <= 0) continue;
      const label = `${name} ${t.toFixed(1)}`;
      txt(ctx, label, ex, 14, color, 8, "left");
      ex += label.length * 5 + 7;
      any = true;
    }
    if (!any) {
      txt(ctx, "D-PAD MOVE   A FIRE", 6, 14, "#40558f", 8, "left");
    }
    for (let i = 0; i < Math.min(lives, MAX_LIVES); i += 1) {
      r(ctx, W - 12 - i * 9, 16, 6, 3, "#8fe8ff");
      r(ctx, W - 8 - i * 9, 15, 2, 2, "#f2fdff");
    }

    if (boss && state === "playing") {
      const bw = 190;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, boss.hp)) / boss.maxHp);
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#2b0d0d");
      r(ctx, bx, by, fill, 5, fill > bw * 0.5 ? "#ff5548" : "#ffb347");
      txt(ctx, "CARRIER", bx - 6, by - 1, "#ff9f6b", 8, "right");
    }
  }

  function drawBanner(ctx) {
    if (bannerTimer <= 0) return;
    r(ctx, 0, 82, W, 46, "#040713");
    r(ctx, 0, 82, W, 2, bannerColor);
    r(ctx, 0, 126, W, 2, bannerColor);
    txt(ctx, bannerTitle, W / 2 + 2, 92, "#000000", 16, "center");
    txt(ctx, bannerTitle, W / 2, 90, bannerColor, 16, "center");
    txt(ctx, bannerSub, W / 2, 112, "#dcecff", 9, "center");
  }

  function renderPlayfield(ctx) {
    drawBackground(ctx);
    drawBase(ctx);

    if (laser) drawLaser(ctx);

    for (let i = 0; i < pickups.length; i += 1) drawPickup(ctx, pickups[i]);

    for (let i = 0; i < asteroids.length; i += 1) drawAsteroid(ctx, asteroids[i]);

    if (formation) {
      const f = formation;
      for (let i = 0; i < f.enemies.length; i += 1) {
        const e = f.enemies[i];
        if (!e.alive) continue;
        const box = formationBox(e);
        const style = cfg.styles[e.row % cfg.styles.length];
        if (e.kind === "cruiser") {
          drawCruiser(ctx, box.cx, box.cy, style, e.hp, e.maxHp, cfg.accent);
        } else {
          drawDrone(ctx, box.cx, box.cy, style);
        }
      }
    }

    for (let i = 0; i < divers.length; i += 1) {
      const style = cfg.styles[(i + 1) % cfg.styles.length];
      drawDiver(ctx, divers[i], style, cfg.accent);
    }

    for (let i = 0; i < swarm.length; i += 1) drawSwarmEnemy(ctx, swarm[i]);

    drawBoss(ctx);

    for (let i = 0; i < bullets.length; i += 1) {
      const b = bullets[i];
      r(ctx, b.x - 2, b.y - 2, 4, 8, b.rapid ? "#ffb347" : "#ff9f1c");
      r(ctx, b.x - 1, b.y - 5, 2, 8, "#fff3b0");
    }

    for (let i = 0; i < enemyShots.length; i += 1) {
      const s = enemyShots[i];
      if (s.kind === "boss") {
        r(ctx, s.x - 3, s.y - 4, 6, 8, "#ff4d6d");
        r(ctx, s.x - 1, s.y - 2, 2, 4, "#fff3b0");
      } else {
        r(ctx, s.x - 2, s.y - 3, 4, 7, "#ff5548");
        r(ctx, s.x - 1, s.y - 1, 2, 4, "#ffd166");
      }
    }

    drawPlayer(ctx);

    for (let i = 0; i < flashes.length; i += 1) {
      const f = flashes[i];
      const s = f.life > 0.14 ? 3 : 2;
      r(ctx, f.x - s / 2, f.y - s / 2, s, s, f.color);
    }

    for (let i = 0; i < floaters.length; i += 1) {
      const ft = floaters[i];
      txt(ctx, ft.text, ft.x + 1, ft.y + 1, "#040713", 8, "center");
      txt(ctx, ft.text, ft.x, ft.y, ft.color, 8, "center");
    }

    drawBanner(ctx);

    if (noticeTimer > 0) {
      const w = Math.min(286, noticeText.length * 6 + 18);
      r(ctx, W / 2 - w / 2, 148, w, 14, "#040713");
      r(ctx, W / 2 - w / 2, 148, w, 1, noticeColor);
      r(ctx, W / 2 - w / 2, 161, w, 1, noticeColor);
      txt(ctx, noticeText, W / 2, 151, noticeColor, 9, "center");
    }

    drawHud(ctx);
  }

  function renderTitle(ctx) {
    r(ctx, 0, 0, W, H, "#050814");
    r(ctx, 0, 112, W, 44, "#070d20");
    r(ctx, 0, 156, W, 46, "#0a1329");
    r(ctx, 0, 202, W, 38, "#0d1934");

    for (let i = 0; i < 84; i += 1) {
      const sx = (i * 89 + 17) % W;
      const sy = (i * 43 + 7) % 156;
      const tw = (i * 3 + Math.floor(animTime * 2)) % 13 === 0;
      r(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, tw ? "#ffd166" : i % 5 === 0 ? "#40558f" : "#1b2948");
    }

    // Helios sun glow behind the title.
    disc(ctx, 160, 52, 74, "#1e0a0c");
    disc(ctx, 160, 52, 58, "#35100d");
    disc(ctx, 160, 52, 44, "#5a1e10");
    for (let a = 0; a < Math.PI * 2; a += 0.16) {
      const off = (animTime * 0.35) % (Math.PI * 2);
      const x = 160 + Math.cos(a + off) * 66;
      const y = 52 + Math.sin(a + off) * 24;
      if (Math.floor((a + off) * 10) % 3 !== 0) r(ctx, x, y, 2, 2, "#7a2b12");
    }

    // Horizon planet and outpost skyline.
    disc(ctx, 160, 292, 104, "#0b1a33");
    r(ctx, 0, 226, 58, 14, "#071023");
    r(ctx, 262, 228, 58, 12, "#071023");
    const blink = Math.floor(animTime * 2) % 2 === 0;
    for (let i = 0; i < 4; i += 1) {
      const bx = 6 + i * 13;
      r(ctx, bx, 218 - (i % 2) * 5, 8, 10 + (i % 2) * 5, "#0d1934");
      r(ctx, bx + 2, 221 - (i % 2) * 5, 2, 2, (i + (blink ? 1 : 0)) % 3 === 0 ? "#ffd166" : "#3d6491");
      const rx = 268 + i * 12;
      r(ctx, rx, 220 - ((i + 1) % 2) * 4, 8, 8 + ((i + 1) % 2) * 4, "#0d1934");
      r(ctx, rx + 2, 223 - ((i + 1) % 2) * 4, 2, 2, (i + (blink ? 0 : 1)) % 3 === 0 ? "#ffd166" : "#3d6491");
    }

    // Title lettering.
    txt(ctx, "ORBITAL", W / 2 + 3, 27, "#2b0d08", 34, "center");
    txt(ctx, "ORBITAL", W / 2, 24, "#ffb347", 34, "center");
    r(ctx, 42, 62, 236, 2, "#7a2b12");
    txt(ctx, "DEFENSE", W / 2 + 2, 66, "#082235", 26, "center");
    txt(ctx, "DEFENSE", W / 2, 64, "#8fe8ff", 26, "center");
    r(ctx, 36, 32, 10, 2, "#ffd166");
    r(ctx, 274, 32, 10, 2, "#ffd166");
    r(ctx, 36, 32, 2, 8, "#ffd166");
    r(ctx, 282, 32, 2, 8, "#ffd166");

    // Outpost badge.
    r(ctx, 72, 91, 176, 13, "#081226");
    r(ctx, 72, 91, 176, 1, "#ff9f6b");
    r(ctx, 72, 103, 176, 1, "#ff9f6b");
    txt(ctx, "HELIOS MINING OUTPOST", W / 2, 93, "#ffd6a0", 9, "center");

    txt(ctx, "Protect the Helios outpost from the Cinder Swarm.", W / 2, 109, "#dcecff", 9, "center");
    txt(ctx, "The Cinder Swarm descends on the three sectors.", W / 2, 122, "#8fa9d6", 8, "center");
    txt(ctx, "Hold the line and keep the miners alive.", W / 2, 132, "#8fa9d6", 8, "center");

    // Animated Cinder squadron.
    for (let i = 0; i < 5; i += 1) {
      const sx = 40 + i * 60 + Math.sin(animTime * 2 + i * 0.9) * 7;
      const sy = 148 + Math.sin(animTime * 3 + i * 1.7) * 3;
      drawDrone(ctx, sx, sy, DRONE_STYLES[(i + level) % DRONE_STYLES.length]);
    }

    // Controls and drop legend.
    r(ctx, 34, 162, 252, 32, "#081226");
    r(ctx, 34, 162, 252, 1, "#1d3a57");
    r(ctx, 34, 193, 252, 1, "#1d3a57");
    txt(ctx, "D-PAD  MOVE     A  FIRE", W / 2, 167, "#cfe8ff", 9, "center");
    txt(ctx, "DROPS  R RAPID  T TWIN  S SHIELD  + REPAIR  2 x2", W / 2, 180, "#7dffcf", 8, "center");

    // Title prompt.
    const promptCol = Math.floor(animTime * 2.5) % 2 === 0 ? "#fff3b0" : "#ffb347";
    txt(ctx, "PRESS A / START", W / 2 + 2, 205, "#2b0d08", 13, "center");
    txt(ctx, "PRESS A / START", W / 2, 203, promptCol, 13, "center");

    txt(ctx, "LDL-003  //  HELIOS DEFENSE GRID", W / 2, 227, "#40558f", 8, "center");
  }

  function renderWon(ctx) {
    r(ctx, 0, 0, W, H, "#07101f");
    r(ctx, 0, 108, W, 48, "#101a30");
    r(ctx, 0, 156, W, 34, "#1c1a2c");
    r(ctx, 0, 190, W, 50, "#2a181e");

    for (let i = 0; i < 54; i += 1) {
      const sx = (i * 83 + 11) % W;
      const sy = (i * 47 + 5) % 140;
      const tw = (i * 5 + Math.floor(animTime * 2)) % 11 === 0;
      r(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, tw ? "#ffd166" : i % 4 === 0 ? "#4a66a8" : "#1b2948");
    }

    // Sunrise behind Helios Outpost.
    disc(ctx, 160, 250, 72, "#2e1214");
    disc(ctx, 160, 250, 58, "#6e2716");
    disc(ctx, 160, 250, 44, "#b84523");
    disc(ctx, 160, 250, 30, "#ffb347");
    disc(ctx, 160, 250, 16, "#fff3b0");

    txt(ctx, "HELIOS ENDURES", W / 2 + 2, 20, "#3a120c", 22, "center");
    txt(ctx, "HELIOS ENDURES", W / 2, 18, "#ffd166", 22, "center");
    txt(ctx, "CINDER CARRIER DESTROYED", W / 2, 46, "#8fe8ff", 10, "center");
    r(ctx, 72, 58, 176, 1, "#ff9f6b");

    txt(ctx, "The Cinder Swarm is broken above the Core Reactor.", W / 2, 67, "#dcecff", 9, "center");
    txt(ctx, "Mining crews return to the Dock Ring and Relay Belt.", W / 2, 81, "#dcecff", 9, "center");
    txt(ctx, "Helios Outpost burns bright once more.", W / 2, 95, "#dcecff", 9, "center");

    txt(ctx, `FINAL SCORE ${score}`, W / 2, 120, "#ffb347", 13, "center");
    txt(ctx, "SECTORS HELD 3/3", W / 2, 139, "#7dffcf", 9, "center");
    txt(ctx, "RUN COMPLETE  //  A / START RETRY", W / 2, 156, "#8fa9d6", 8, "center");

    // Outpost silhouette against the sunrise.
    r(ctx, 0, 218, W, 22, "#080e1d");
    r(ctx, 0, 218, W, 2, "#1d3a57");
    for (let i = 0; i < 5; i += 1) {
      const bx = 22 + i * 62;
      r(ctx, bx, 204, 20, 14, "#16243c");
      r(ctx, bx + 7, 196, 6, 10, "#223554");
      r(ctx, bx + 6, 192, 8, 4, "#2d486d");
      const lit = (Math.floor(animTime * 2) + i) % 3 !== 0;
      r(ctx, bx + 8, 199, 3, 3, lit ? "#ffd166" : "#7a3b20");
      r(ctx, bx + 2, 210, 4, 4, "#0d1934");
      r(ctx, bx + 14, 210, 4, 4, "#0d1934");
    }
    r(ctx, 140, 208, 40, 10, "#16243c");
    r(ctx, 156, 200, 8, 10, "#223554");
    const blink = Math.floor(animTime * 3) % 2 === 0;
    r(ctx, 159, 194, 2, 6, "#2d486d");
    r(ctx, 158, 192, 4, 3, blink ? "#ffd166" : "#7a3b20");

    // Victors fly home.
    const shipX = 238 + Math.sin(animTime * 1.4) * 12;
    const shipY = 176 + Math.sin(animTime * 2.2) * 4;
    r(ctx, shipX - 7, shipY + 2, 5, 3, "#2aa8d8");
    r(ctx, shipX + 2, shipY + 2, 5, 3, "#2aa8d8");
    r(ctx, shipX - 3, shipY - 4, 6, 9, "#9eeeff");
    r(ctx, shipX - 1, shipY - 7, 2, 4, "#ffffff");
    r(ctx, shipX - 1, shipY + 5, 2, 4, "#ffb347");
  }

  function render(ctx) {
    if (state === "title") {
      renderTitle(ctx);
      return;
    }
    if (state === "won") {
      renderWon(ctx);
      return;
    }
    renderPlayfield(ctx);
    if (state === "over") {
      r(ctx, 0, 82, W, 54, "#0b0308");
      r(ctx, 0, 82, W, 2, "#ff5548");
      r(ctx, 0, 134, W, 2, "#ff5548");
      txt(ctx, message || "OUTPOST LOST", W / 2 + 2, 94, "#000000", 18, "center");
      txt(ctx, message || "OUTPOST LOST", W / 2, 92, "#ff8a7a", 18, "center");
      txt(ctx, "THE CINDER SWARM BREAKS THROUGH", W / 2, 118, "#ffd6c2", 9, "center");
    }
  }

  function getState() {
    return {
      state,
      score,
      level,
      levels: LEVEL_COUNT,
      lives,
      time: Math.floor(runTime),
      label: state === "title" ? "HELIOS OUTPOST" : `${cfg.name} ${level}/${LEVEL_COUNT}`,
      message: state === "won" || state === "over" ? message : "",
      phase,
      effects: {
        rapid: Math.round(player.rapidTimer * 100) / 100,
        twin: Math.round(player.twinTimer * 100) / 100,
        shield: Math.round(player.shieldTimer * 100) / 100,
        x2: Math.round(player.x2Timer * 100) / 100,
      },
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
      updateGame(input, dt);
    },
    render,
    getState,
  };
}
