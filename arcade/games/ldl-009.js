// LDL-009 Star Swarm
// Survive three waves of mechanical insects. D-pad moves the ship within the
// lower band, A fires. Shoot diving insects for bonus points.
// Controls: D-pad move, A Fire.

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

const PLAYER_MIN_X = 14;
const PLAYER_MAX_X = W - 14;
const PLAYER_MIN_Y = 172;
const PLAYER_MAX_Y = 226;
const PLAYER_SPEED_X = 126;
const PLAYER_SPEED_Y = 86;
const FIRE_COOLDOWN = 0.15;
const BULLET_SPEED = 270;
const START_LIVES = 3;
const INVULN_TIME = 1.6;
const COL_SPACING = 26;
const ROW_SPACING = 22;
const COLS = 8;
const FORMATION_BASE_Y = 34;
const LINE_LIMIT_Y = 162;
const TOTAL_WAVES = 3;

const TYPES = [
  { name: "hornet", score: 120, body: "#b47cff", dark: "#5a2f99", light: "#ecd8ff" },
  { name: "beetle", score: 90, body: "#ffab4d", dark: "#8a4518", light: "#ffe3b3" },
  { name: "moth", score: 70, body: "#5fe0b5", dark: "#1a7360", light: "#d4fff1" },
];

const WAVE_ROWS = [
  { rows: 2, partialTop: false },
  { rows: 3, partialTop: true },
  { rows: 3, partialTop: false },
];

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

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let lives;
  let elapsed;
  let message;
  let wave;
  let pendingWave;
  let waveDelay;
  let bannerTimer;
  let enemies;
  let bullets;
  let particles;
  let floaters;
  let stars;
  let player;
  let invuln;
  let fireCd;
  let formTime;
  let descent;
  let formX;
  let formY;
  let maxRow;
  let diveTimer;
  let diveSeq;

  const makeStars = () => {
    const list = [];
    for (let i = 0; i < 56; i++) {
      list.push({
        x: Math.floor(rng.next() * W),
        y: Math.floor(rng.next() * H),
        speed: 4 + rng.next() * 12,
        phase: rng.next() * Math.PI * 2,
        size: rng.next() < 0.25 ? 2 : 1,
        color: rng.next() < 0.3 ? "#8fd8ff" : rng.next() < 0.5 ? "#ffe7b0" : "#c9d4ee",
      });
    }
    return list;
  };

  const waveLayout = (waveIndex) => {
    const cfg = WAVE_ROWS[waveIndex];
    const slots = [];
    for (let r = 0; r < cfg.rows; r++) {
      if (cfg.partialTop && r === 0) {
        for (const c of [2, 3, 4, 5]) slots.push({ gridRow: r, gridCol: c, type: r });
      } else {
        for (let c = 0; c < COLS; c++) slots.push({ gridRow: r, gridCol: c, type: r });
      }
    }
    return slots;
  };

  const updateFormationOrigin = () => {
    const speed = 0.82 + wave * 0.13;
    const amp = 30 + wave * 3;
    formX = W / 2 + Math.sin(formTime * speed) * amp;
    formY = FORMATION_BASE_Y + wave * 4 + descent;
  };

  const slotX = (gridCol) => formX + (gridCol - (COLS - 1) / 2) * COL_SPACING;
  const slotY = (gridRow) => formY + gridRow * ROW_SPACING;

  const spawnWave = (waveIndex) => {
    wave = waveIndex;
    updateFormationOrigin();
    const slots = waveLayout(waveIndex);
    enemies = slots.map((s, i) => {
      const x = slotX(s.gridCol);
      const y = slotY(s.gridRow);
      return {
        id: `${waveIndex}-${i}`,
        gridRow: s.gridRow,
        gridCol: s.gridCol,
        type: s.type,
        x,
        y,
        alive: true,
        state: "formation",
        phase: (s.gridCol * 0.9 + s.gridRow * 1.7 + waveIndex) % 6.283,
        diveT: 0,
        diveDur: 2.15,
        startX: x,
        startY: y,
        ctrl1X: x,
        ctrl1Y: y,
        ctrl2X: x,
        ctrl2Y: y,
        endX: x,
        endY: H + 8,
        returnT: 0,
        returnDur: 0.75,
        returnStartX: x,
        returnStartY: y,
      };
    });
    maxRow = 0;
    for (const e of enemies) maxRow = Math.max(maxRow, e.gridRow);
    diveTimer = 1.15 + rng.next() * 0.45;
    bannerTimer = 1.0;
    bullets = [];
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    message = "";
    wave = 0;
    pendingWave = 0;
    waveDelay = 0;
    bannerTimer = 0;
    enemies = [];
    bullets = [];
    particles = [];
    floaters = [];
    stars = makeStars();
    player = { x: W / 2, y: 208, tilt: 0, thrust: 0 };
    invuln = 0;
    fireCd = 0;
    formTime = 0;
    descent = 0;
    maxRow = 1;
    diveTimer = 1.2;
    diveSeq = 0;
    // Initialize formation origin deterministically before first wave spawn.
    formX = W / 2;
    formY = FORMATION_BASE_Y;
    spawnWave(0);
  };

  const spawnExplosion = (x, y, color, count = 9, force = 70) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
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

  const addFloater = (x, y, label, color) => {
    floaters.push({ x, y, label, color, life: 0.7 });
  };

  const loseLife = () => {
    if (invuln > 0 || state !== "playing") return;
    lives -= 1;
    invuln = INVULN_TIME;
    spawnExplosion(player.x, player.y - 6, "#7fe3ff", 14, 90);
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = "Swarm overwhelmed your ship.";
    }
  };

  const startDive = (e) => {
    if (!e || e.state !== "formation") return;
    const side = e.gridCol < COLS / 2 ? -1 : 1;
    e.state = "diving";
    e.diveT = 0;
    e.diveDur = 2.2 - wave * 0.12;
    e.startX = e.x;
    e.startY = e.y;
    e.ctrl1X = e.x + side * (42 + rng.next() * 24);
    e.ctrl1Y = e.y + 28 + rng.next() * 16;
    e.ctrl2X = player.x - side * (34 + rng.next() * 22);
    e.ctrl2Y = 150 + rng.next() * 22;
    e.endX = clamp(player.x + (rng.next() - 0.5) * 26, 16, W - 16);
    e.endY = H + 14;
    diveSeq++;
  };

  const updateEnemyPosition = (e, dt) => {
    if (e.state === "formation") {
      e.x = slotX(e.gridCol);
      e.y = slotY(e.gridRow);
      return;
    }
    if (e.state === "diving") {
      e.diveT += dt / e.diveDur;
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
      const x =
        u * u * u * e.startX +
        3 * u * u * t * e.ctrl1X +
        3 * u * t * t * e.ctrl2X +
        t * t * t * e.endX;
      const y =
        u * u * u * e.startY +
        3 * u * u * t * e.ctrl1Y +
        3 * u * t * t * e.ctrl2Y +
        t * t * t * e.endY;
      e.x = x;
      e.y = y;
      return;
    }
    // returning
    e.returnT += dt / e.returnDur;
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

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    if (invuln > 0) invuln -= dt;
    if (fireCd > 0) fireCd -= dt;
    if (bannerTimer > 0) bannerTimer -= dt;

    // Stars drift.
    for (const s of stars) {
      s.y += s.speed * dt;
      if (s.y >= H) {
        s.y -= H;
        s.x = Math.floor(rng.next() * W);
      }
    }

    // Particles and floating score labels.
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

    // Player movement inside lower band.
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
      bullets.push({ x: player.x, y: player.y - 11, vy: -BULLET_SPEED });
      fireCd = FIRE_COOLDOWN;
    }

    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.y += b.vy * dt;
      if (b.y < 18) bullets.splice(i, 1);
    }

    // Wave transition countdown.
    if (waveDelay > 0) {
      waveDelay -= dt;
      if (waveDelay <= 0) {
        waveDelay = 0;
        formTime = 0;
        descent = 0;
        spawnWave(pendingWave);
      }
      return;
    }

    // Formation drift and enemy motion.
    formTime += dt;
    const descendRate = 1.15 + wave * 0.35;
    descent += descendRate * dt;
    updateFormationOrigin();

    for (const e of enemies) {
      if (!e.alive) continue;
      updateEnemyPosition(e, dt);
    }

    // Diving scheduler.
    let divers = 0;
    for (const e of enemies) if (e.alive && e.state === "diving") divers++;
    const maxDivers = 1 + wave;
    if (divers < maxDivers) {
      diveTimer -= dt;
      if (diveTimer <= 0) {
        const candidates = enemies.filter((e) => e.alive && e.state === "formation");
        if (candidates.length > 0) {
          const pick = candidates[rng.int(0, candidates.length - 1)];
          startDive(pick);
        }
        diveTimer = Math.max(0.65, 1.95 - wave * 0.38) + rng.next() * 0.5;
      }
    }

    // Enemy collision with player.
    for (const e of enemies) {
      if (!e.alive) continue;
      if (e.state !== "diving" && e.state !== "returning") continue;
      const dx = Math.abs(e.x - player.x);
      const dy = Math.abs(e.y - (player.y - 2));
      if (dx < 12 && dy < 11) {
        if (invuln <= 0) {
          loseLife();
          // Interrupt the dive and reset the insect to formation.
          e.state = "returning";
          e.returnT = 0;
          e.returnDur = 0.65;
          e.returnStartX = e.x;
          e.returnStartY = e.y;
          if (state !== "playing") return;
        }
      }
    }

    // Bullet collisions.
    for (let bi = bullets.length - 1; bi >= 0; bi--) {
      const b = bullets[bi];
      let hit = false;
      for (const e of enemies) {
        if (!e.alive) continue;
        if (Math.abs(b.x - e.x) <= 9 && Math.abs(b.y - e.y) <= 8) {
          hit = true;
          e.alive = false;
          const type = TYPES[e.type] || TYPES[0];
          const bonus = e.state === "diving";
          const pts = type.score + (bonus ? 100 : 0);
          score += pts;
          spawnExplosion(e.x, e.y, type.body, 10, 85);
          addFloater(e.x, e.y - 6, `+${pts}`, bonus ? "#ffe27a" : type.light);
          break;
        }
      }
      if (hit) bullets.splice(bi, 1);
    }

    if (enemies.some((e) => !e.alive)) {
      enemies = enemies.filter((e) => e.alive);
    }

    if (state !== "playing") return;

    // Check formation reaching the player line.
    if (enemies.length > 0) {
      const bottomY = formY + maxRow * ROW_SPACING;
      if (bottomY >= LINE_LIMIT_Y) {
        state = "over";
        message = "The swarm broke the line!";
        return;
      }
    }

    // Wave cleared?
    if (enemies.length === 0) {
      if (wave >= TOTAL_WAVES - 1) {
        score += 500;
        state = "won";
        message = "Swarm scattered!";
        return;
      }
      pendingWave = wave + 1;
      waveDelay = 1.15;
      bullets = [];
      addFloater(W / 2, 140, "WAVE CLEAR", "#9ff2ff");
    }
  };

  const drawShip = (ctx) => {
    if (invuln > 0 && Math.floor(invuln * 22) % 2 === 0) return;
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    const tilt = Math.round(player.tilt * 2);
    // Engine flame.
    const flameLen = 5 + (Math.floor(player.thrust * 3) % 3);
    rect(ctx, x - 4, y + 7, 3, flameLen, "#ff9b4a");
    rect(ctx, x + 1, y + 7, 3, flameLen, "#ff9b4a");
    rect(ctx, x - 3, y + 7, 2, Math.max(2, flameLen - 2), "#ffe27a");
    rect(ctx, x + 1, y + 7, 2, Math.max(2, flameLen - 2), "#ffe27a");
    // Wings.
    rect(ctx, x - 11 + tilt, y + 1, 6, 5, "#2a4d86");
    rect(ctx, x + 5 + tilt, y + 1, 6, 5, "#2a4d86");
    rect(ctx, x - 9 + tilt, y + 2, 4, 2, "#4f82c8");
    rect(ctx, x + 5 + tilt, y + 2, 4, 2, "#4f82c8");
    // Fuselage.
    rect(ctx, x - 5, y - 5, 10, 13, "#3f6fae");
    rect(ctx, x - 4, y - 8, 8, 5, "#6fb6e8");
    rect(ctx, x - 2, y - 11, 4, 4, "#bfeaff");
    rect(ctx, x - 3, y - 4, 6, 7, "#5b96d0");
    rect(ctx, x - 2, y - 2, 4, 4, "#9fe8ff");
    rect(ctx, x - 1, y - 1, 2, 2, "#2d6b9c");
    // Wing lights.
    rect(ctx, x - 10 + tilt, y + 3, 2, 2, "#ffe27a");
    rect(ctx, x + 8 + tilt, y + 3, 2, 2, "#ffe27a");
    // Thruster housing.
    rect(ctx, x - 4, y + 6, 8, 2, "#1d3860");
  };

  const drawInsect = (ctx, e) => {
    const x = Math.round(e.x);
    const y = Math.round(e.y);
    const type = TYPES[e.type] || TYPES[0];
    const flap = Math.floor((elapsed * 16 + e.phase) % 2) === 0;
    const wingY = flap ? -7 : -4;
    if (e.state === "diving") {
      // Thin dive streak under the insect.
      rect(ctx, x - 1, y + 7, 2, 5, "rgba(255,200,120,0.45)");
    }
    if (type.name === "hornet") {
      // Sleek striped wasp.
      rect(ctx, x - 3, y - 4, 2, 8, type.dark);
      rect(ctx, x + 1, y - 4, 2, 8, type.dark);
      rect(ctx, x - 2, y - 5, 4, 9, type.body);
      rect(ctx, x - 2, y - 5, 2, 4, type.light);
      rect(ctx, x - 1, y - 1, 2, 1, type.dark);
      rect(ctx, x - 1, y + 2, 2, 1, type.dark);
      // Wings.
      rect(ctx, x - 8, y + wingY, 5, 3, type.dark);
      rect(ctx, x + 3, y + wingY, 5, 3, type.dark);
      rect(ctx, x - 7, y + wingY, 4, 2, type.light);
      rect(ctx, x + 3, y + wingY, 4, 2, type.light);
      // Antennae and eyes.
      rect(ctx, x - 2, y - 8, 1, 3, type.light);
      rect(ctx, x + 1, y - 8, 1, 3, type.light);
      rect(ctx, x - 2, y - 4, 1, 1, "#1a0d2e");
      rect(ctx, x + 1, y - 4, 1, 1, "#1a0d2e");
    } else if (type.name === "beetle") {
      // Armored beetle with pincers.
      rect(ctx, x - 6, y - 3, 12, 8, type.dark);
      rect(ctx, x - 5, y - 4, 10, 8, type.body);
      rect(ctx, x - 4, y - 3, 8, 3, type.light);
      rect(ctx, x - 1, y - 3, 2, 8, type.dark);
      rect(ctx, x - 4, y + 4, 2, 2, type.dark);
      rect(ctx, x + 2, y + 4, 2, 2, type.dark);
      // Pincers.
      rect(ctx, x - 4, y - 7, 2, 3, type.light);
      rect(ctx, x + 2, y - 7, 2, 3, type.light);
      rect(ctx, x - 4, y - 8, 1, 1, type.dark);
      rect(ctx, x + 3, y - 8, 1, 1, type.dark);
      // Wing casings.
      rect(ctx, x - 8, y + wingY, 3, 3, type.dark);
      rect(ctx, x + 5, y + wingY, 3, 3, type.dark);
      rect(ctx, x - 4, y - 2, 2, 1, "#2a1408");
      rect(ctx, x + 2, y - 2, 2, 1, "#2a1408");
    } else {
      // Wide-winged moth.
      rect(ctx, x - 2, y - 5, 4, 10, type.dark);
      rect(ctx, x - 1, y - 4, 2, 8, type.body);
      rect(ctx, x - 1, y - 6, 1, 2, type.light);
      rect(ctx, x, y - 6, 1, 2, type.light);
      rect(ctx, x - 8, y + wingY, 6, 5, type.dark);
      rect(ctx, x + 2, y + wingY, 6, 5, type.dark);
      rect(ctx, x - 7, y + wingY, 5, 3, type.body);
      rect(ctx, x + 2, y + wingY, 5, 3, type.body);
      rect(ctx, x - 6, y + wingY + 1, 2, 1, type.light);
      rect(ctx, x + 4, y + wingY + 1, 2, 1, type.light);
      rect(ctx, x - 2, y - 2, 1, 1, "#0c2c25");
      rect(ctx, x + 1, y - 2, 1, 1, "#0c2c25");
    }
  };

  const render = (ctx) => {
    clear(ctx, "#050812");

    // Subtle nebula bands.
    rect(ctx, 0, 52, W, 26, "#0a0f24");
    rect(ctx, 0, 128, W, 20, "#0a1228");
    rect(ctx, 0, 190, W, 50, "#080d1c");

    // Stars.
    for (const s of stars) {
      const tw = Math.sin(elapsed * 2 + s.phase) > -0.4;
      if (!tw) continue;
      rect(ctx, s.x, Math.round(s.y), s.size, s.size, s.color);
    }

    // Distant planet rim / horizon.
    ctx.save();
    ctx.fillStyle = "#0d1936";
    ctx.beginPath();
    ctx.arc(272, 244, 62, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#172a55";
    ctx.beginPath();
    ctx.arc(272, 244, 58, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    rect(ctx, 210, 186, 124, 1, "#294477");

    // Player band lower guide line (subtle).
    rect(ctx, 0, 166, W, 1, "#12203a");
    for (let i = 0; i < 20; i++) {
      rect(ctx, i * 16 + 2, 166, 4, 1, "#1b3154");
    }

    // Enemies.
    for (const e of enemies) if (e.alive) drawInsect(ctx, e);

    // Bullets.
    for (const b of bullets) {
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      rect(ctx, bx - 1, by - 4, 2, 7, "#ffe27a");
      rect(ctx, bx - 1, by - 1, 2, 3, "#ffffff");
      rect(ctx, bx - 2, by - 2, 1, 3, "rgba(255,220,120,0.45)");
      rect(ctx, bx + 1, by - 2, 1, 3, "rgba(255,220,120,0.45)");
    }

    drawShip(ctx);

    // Particles.
    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }

    // Floating score text.
    for (const f of floaters) {
      text(ctx, f.label, Math.round(f.x), Math.round(f.y), {
        color: f.color,
        size: 8,
        align: "center",
      });
    }

    // HUD.
    rect(ctx, 0, 0, W, 18, "#080e1e");
    rect(ctx, 0, 17, W, 1, "#2a4370");
    text(ctx, `SCORE ${score}`, 6, 5, { color: "#f4edcf", size: 8, align: "left" });
    text(ctx, `WAVE ${wave + 1}/${TOTAL_WAVES}`, W / 2, 5, { color: "#9fe1ff", size: 8, align: "center" });
    // Mini ship life icons.
    for (let i = 0; i < START_LIVES; i++) {
      const lx = 276 + i * 12;
      const alive = i < lives;
      const c = alive ? "#7fe3ff" : "#2a354a";
      rect(ctx, lx, 6, 6, 5, c);
      rect(ctx, lx + 1, 4, 4, 2, alive ? "#c8f4ff" : "#2a354a");
      rect(ctx, lx + 2, 11, 2, 2, alive ? "#ff9b4a" : "#2a354a");
    }

    // Wave banner / transition.
    if (waveDelay > 0) {
      rect(ctx, 92, 96, 136, 38, "rgba(6,10,24,0.82)");
      rect(ctx, 92, 96, 136, 1, "#3b6a9a");
      rect(ctx, 92, 133, 136, 1, "#3b6a9a");
      text(ctx, `WAVE ${pendingWave + 1}`, W / 2, 106, { color: "#ffe27a", size: 16, align: "center" });
      text(ctx, "GET READY", W / 2, 122, { color: "#9fe1ff", size: 8, align: "center" });
    } else if (bannerTimer > 0) {
      const alpha = Math.min(1, bannerTimer / 0.35);
      text(ctx, `WAVE ${wave + 1}`, W / 2, 108, {
        color: alpha > 0.5 ? "#ffe27a" : "#8f7a3a",
        size: 16,
        align: "center",
      });
    }

    // Invulnerability shimmer border.
    if (invuln > 0 && state === "playing") {
      const a = Math.floor(elapsed * 10) % 2 === 0;
      if (a) {
        rect(ctx, 0, 18, W, 1, "#4f9fd8");
        rect(ctx, 0, 239, W, 1, "#4f9fd8");
      }
    }
  };

  const getState = () => ({
    state,
    score,
    lives,
    time: Math.round(elapsed),
    label: `WAVE ${Math.min(wave + 1, TOTAL_WAVES)}/${TOTAL_WAVES}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
