// LDL-004 Drift Sector — original inertia/salvage cartridge.
// Left/Right rotate, Up thrusts, Down brakes/reverses, A fires.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const X0 = 6;
const X1 = 314;
const Y0 = 24;
const Y1 = 232;
const FW = X1 - X0;
const FH = Y1 - Y0;
const SHIP_R = 6;
const ROT_SPEED = 3.5;
const THRUST = 158;
const RETRO = 58;
const MAX_SPEED = 215;
const FIRE_COOLDOWN = 0.22;
const BULLET_SPEED = 310;
const BULLET_LIFE = 0.85;
const SHIP_START_X = 160;
const SHIP_START_Y = 126;

const ROCK_COLORS = {
  dark: "#3a4767",
  main: "#7d8fb5",
  light: "#c2d0ee",
};
const ROCK_COLORS_2 = {
  dark: "#4a3b63",
  main: "#9a82c2",
  light: "#d8c8f2",
};

function r(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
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

  let state = "playing";
  let score = 0;
  let hull = 3;
  let message = "";
  let collected = 0;
  let salvageTotal = 0;
  let animTime = 0;

  let ship = { x: SHIP_START_X, y: SHIP_START_Y, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, invuln: 0 };
  let fireCooldown = 0;
  let asteroids = [];
  let bullets = [];
  let salvage = [];
  let particles = [];
  let gameRng = rng;

  function makeAsteroidShape(radius) {
    const points = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (gameRng.next() - 0.5) * 0.35;
      const d = radius * (0.45 + gameRng.next() * 0.4);
      points.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        s: radius >= 13 ? 5 : 3,
        light: i % 3 === 0,
      });
    }
    return points;
  }

  function addAsteroid(x, y, size, vx, vy) {
    const radius = size === 2 ? 16 : 8;
    const variant = gameRng.next() < 0.5 ? ROCK_COLORS : ROCK_COLORS_2;
    asteroids.push({
      x,
      y,
      vx,
      vy,
      size,
      r: radius,
      rot: gameRng.next() * Math.PI * 2,
      spin: (gameRng.next() * 2 - 1) * 1.3,
      shape: makeAsteroidShape(radius),
      variant,
    });
  }

  function pickSpawnPoint(radius) {
    for (let attempt = 0; attempt < 120; attempt++) {
      const x = X0 + radius + 2 + gameRng.next() * (FW - radius * 2 - 4);
      const y = Y0 + radius + 2 + gameRng.next() * (FH - radius * 2 - 4);
      if (dist2(x, y, SHIP_START_X, SHIP_START_Y) < 70 * 70) continue;
      let ok = true;
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const need = radius + a.r + 8;
        if (dist2(x, y, a.x, a.y) < need * need) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, y };
    }
    return { x: X0 + 40 + gameRng.next() * (FW - 80), y: Y0 + 40 + gameRng.next() * (FH - 80) };
  }

  function reset(seedValue = 1) {
    rng = createRng(seedValue);
    gameRng = rng;
    state = "playing";
    score = 0;
    hull = 3;
    message = "";
    collected = 0;
    salvageTotal = 0;
    animTime = 0;
    ship = { x: SHIP_START_X, y: SHIP_START_Y, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, invuln: 0 };
    fireCooldown = 0;
    asteroids = [];
    bullets = [];
    salvage = [];
    particles = [];

    // 3 large + 4 small rocks. Each large yields 2 smalls => 10 salvage total.
    for (let i = 0; i < 7; i++) {
      const size = i < 3 ? 2 : 1;
      const radius = size === 2 ? 16 : 8;
      const pos = pickSpawnPoint(radius);
      const a = gameRng.next() * Math.PI * 2;
      const sp = size === 2 ? 14 + gameRng.next() * 16 : 20 + gameRng.next() * 20;
      addAsteroid(pos.x, pos.y, size, Math.cos(a) * sp, Math.sin(a) * sp);
      salvageTotal += size === 2 ? 2 : 1;
    }
  }

  function spawnParticles(x, y, colors, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + gameRng.next() * 0.5;
      const sp = speed * (0.4 + gameRng.next() * 0.8);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.28 + gameRng.next() * 0.25,
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function breakAsteroid(ast, index, bulletAngle) {
    asteroids.splice(index, 1);
    if (ast.size === 2) {
      score += 20;
      const px = Math.cos(bulletAngle + Math.PI / 2);
      const py = Math.sin(bulletAngle + Math.PI / 2);
      for (let s = -1; s <= 1; s += 2) {
        const vx = ast.vx + px * s * 28 + ((gameRng.next() - 0.5) * 18);
        const vy = ast.vy + py * s * 28 + ((gameRng.next() - 0.5) * 18);
        addAsteroid(ast.x + px * s * 7, ast.y + py * s * 7, 1, vx, vy);
      }
      spawnParticles(ast.x, ast.y, [ast.variant.light, ast.variant.main, "#ffd166"], 8, 85);
    } else {
      score += 10;
      salvage.push({
        x: ast.x,
        y: ast.y,
        vx: ast.vx * 0.35,
        vy: ast.vy * 0.35,
        phase: gameRng.next() * Math.PI * 2,
      });
      spawnParticles(ast.x, ast.y, ["#7dffb3", "#d8fff0", ast.variant.light], 9, 90);
    }
  }

  function damageHull(sourceX, sourceY) {
    if (ship.invuln > 0) return;
    hull--;
    ship.invuln = 1.5;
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
    spawnParticles(ship.x, ship.y, ["#ff8b6b", "#ffd166", "#ff5548"], 8, 100);
    if (hull <= 0) {
      hull = 0;
      state = "over";
      message = "HULL BREACHED";
    }
  }

  function updateGame(input, dt) {
    if (state !== "playing") return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    animTime += step;

    ship.invuln = Math.max(0, ship.invuln - step);
    fireCooldown = Math.max(0, fireCooldown - step);

    // Rotation and thrust.
    const ax = input.axisX();
    const ay = input.axisY();
    ship.angle += ax * ROT_SPEED * step;
    ship.thrusting = ay < 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * THRUST * step;
      ship.vy += Math.sin(ship.angle) * THRUST * step;
    }
    // Base drift damping.
    const drag = Math.max(0, 1 - 0.42 * step);
    ship.vx *= drag;
    ship.vy *= drag;
    // Brake / gentle reverse.
    if (ay > 0) {
      const brake = Math.max(0, 1 - 2.4 * step);
      ship.vx *= brake;
      ship.vy *= brake;
      ship.vx -= Math.cos(ship.angle) * RETRO * step;
      ship.vy -= Math.sin(ship.angle) * RETRO * step;
    }
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
      ship.vx = (ship.vx / speed) * MAX_SPEED;
      ship.vy = (ship.vy / speed) * MAX_SPEED;
    }
    ship.x += ship.vx * step;
    ship.y += ship.vy * step;
    wrapEntity(ship);

    // Fire.
    if (input.hit(BUTTON_BITS.A) && fireCooldown <= 0) {
      const dx = Math.cos(ship.angle);
      const dy = Math.sin(ship.angle);
      bullets.push({
        x: ship.x + dx * 9,
        y: ship.y + dy * 9,
        vx: dx * BULLET_SPEED + ship.vx * 0.25,
        vy: dy * BULLET_SPEED + ship.vy * 0.25,
        life: BULLET_LIFE,
      });
      fireCooldown = FIRE_COOLDOWN;
      spawnParticles(ship.x + dx * 9, ship.y + dy * 9, ["#fff3b0", "#ffb347"], 2, 25);
    }

    // Bullets.
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * step;
      b.y += b.vy * step;
      wrapEntity(b);
      b.life -= step;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }
      const angle = Math.atan2(b.vy, b.vx);
      let hit = false;
      for (let j = asteroids.length - 1; j >= 0; j--) {
        const a = asteroids[j];
        if (dist2(b.x, b.y, a.x, a.y) <= (a.r + 2) * (a.r + 2)) {
          bullets.splice(i, 1);
          breakAsteroid(a, j, angle);
          hit = true;
          break;
        }
      }
      if (hit) continue;
    }

    // Asteroids.
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      a.x += a.vx * step;
      a.y += a.vy * step;
      wrapEntity(a);
      a.rot += a.spin * step;
    }

    // Salvage.
    for (let i = salvage.length - 1; i >= 0; i--) {
      const s = salvage[i];
      s.x += s.vx * step;
      s.y += s.vy * step;
      wrapEntity(s);
      if (dist2(s.x, s.y, ship.x, ship.y) <= 15 * 15) {
        salvage.splice(i, 1);
        collected++;
        score += 25;
        spawnParticles(s.x, s.y, ["#7dffb3", "#e8fff5", "#3df2c8"], 7, 70);
        if (collected >= salvageTotal && asteroids.length === 0) {
          state = "won";
          score += hull * 50;
          message = "SECTOR CLEARED";
          return;
        }
      }
    }

    // Particles.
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

    // Ship collisions with rocks.
    if (ship.invuln <= 0) {
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const hitR = a.r + SHIP_R;
        if (dist2(ship.x, ship.y, a.x, a.y) <= hitR * hitR) {
          damageHull(a.x, a.y);
          if (state === "over") return;
          break;
        }
      }
    }
  }

  function drawShip(ctx) {
    if (ship.invuln > 0 && Math.floor(animTime * 18) % 2 === 0) {
      // Shield shimmer pixels.
      const cos = Math.cos(ship.angle);
      const sin = Math.sin(ship.angle);
      const pts = [
        { x: 11, y: 0 },
        { x: -11, y: 0 },
        { x: 0, y: -9 },
        { x: 0, y: 9 },
      ];
      for (let i = 0; i < pts.length; i++) {
        const wx = ship.x + pts[i].x * cos - pts[i].y * sin;
        const wy = ship.y + pts[i].x * sin + pts[i].y * cos;
        r(ctx, wx - 1, wy - 1, 3, 3, "#7dffb3");
      }
    }
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    const parts = [
      { x: -7, y: 0, s: 3, c: "#256a99" },
      { x: -6, y: -2, s: 3, c: "#256a99" },
      { x: -6, y: 2, s: 3, c: "#256a99" },
      { x: -2, y: -5, s: 4, c: "#2e9bd6" },
      { x: -2, y: 5, s: 4, c: "#2e9bd6" },
      { x: 0, y: 0, s: 6, c: "#5fd0ff" },
      { x: 4, y: 0, s: 5, c: "#9eeeff" },
      { x: 8, y: 0, s: 4, c: "#f2fdff" },
    ];
    if (!(ship.invuln > 0 && Math.floor(animTime * 18) % 2 === 0)) {
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const wx = ship.x + p.x * cos - p.y * sin;
        const wy = ship.y + p.x * sin + p.y * cos;
        r(ctx, wx - p.s / 2, wy - p.s / 2, p.s, p.s, p.c);
      }
      // Cockpit.
      const cx = ship.x + 0 * cos - 0 * sin;
      const cy = ship.y + 0 * sin + 0 * cos;
      r(ctx, cx - 1, cy - 1, 3, 3, "#123a6b");
    }
    if (ship.thrusting) {
      const flick = Math.floor(animTime * 30) % 2 === 0 ? 4 : 2;
      const fx = ship.x - cos * (9 + flick);
      const fy = ship.y - sin * (9 + flick);
      r(ctx, fx - 2, fy - 2, 4, 4, "#ffb347");
      r(ctx, fx - 1, fy - 1, 2, 2, "#fff3b0");
    }
  }

  function drawAsteroid(ctx, a) {
    const cos = Math.cos(a.rot);
    const sin = Math.sin(a.rot);
    const pal = a.variant;
    for (let i = 0; i < a.shape.length; i++) {
      const p = a.shape[i];
      const wx = a.x + p.x * cos - p.y * sin;
      const wy = a.y + p.x * sin + p.y * cos;
      r(ctx, wx - p.s / 2, wy - p.s / 2, p.s, p.s, pal.dark);
    }
    for (let i = 0; i < a.shape.length; i++) {
      const p = a.shape[i];
      const wx = a.x + p.x * cos - p.y * sin;
      const wy = a.y + p.x * sin + p.y * cos;
      const s = Math.max(2, p.s - 2);
      r(ctx, wx - s / 2, wy - s / 2, s, s, pal.main);
      if (p.light) r(ctx, wx - 1, wy - s / 2, 2, 2, pal.light);
    }
    // Core block.
    r(ctx, a.x - 2, a.y - 2, 4, 4, pal.dark);
    r(ctx, a.x - 1, a.y - 1, 2, 2, a.size === 2 ? "#ffd166" : pal.light);
  }

  function render(ctx) {
    r(ctx, 0, 0, W, H, "#060914");

    // Starfield inside the sector.
    for (let i = 0; i < 56; i++) {
      const sx = X0 + ((i * 89 + 11) % FW);
      const sy = Y0 + ((i * 47 + 19) % FH);
      r(ctx, sx, sy, i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1, i % 4 === 0 ? "#334b7d" : "#1a2742");
    }

    // Sector border (wraps).
    r(ctx, X0 - 2, Y0 - 2, FW + 4, 2, "#243b66");
    r(ctx, X0 - 2, Y1, FW + 4, 2, "#243b66");
    r(ctx, X0 - 2, Y0, 2, FH, "#243b66");
    r(ctx, X1, Y0, 2, FH, "#243b66");
    // Corner brackets.
    r(ctx, X0 - 2, Y0 - 2, 10, 2, "#4b7fc2");
    r(ctx, X0 - 2, Y0 - 2, 2, 10, "#4b7fc2");
    r(ctx, X1 - 8, Y0 - 2, 10, 2, "#4b7fc2");
    r(ctx, X1, Y0 - 2, 2, 10, "#4b7fc2");
    r(ctx, X0 - 2, Y1, 10, 2, "#4b7fc2");
    r(ctx, X0 - 2, Y1 - 8, 2, 10, "#4b7fc2");
    r(ctx, X1 - 8, Y1, 10, 2, "#4b7fc2");
    r(ctx, X1, Y1 - 8, 2, 10, "#4b7fc2");

    // HUD.
    txt(ctx, `HULL ${hull}`, 8, 7, "#ff9f8a", 11, "left");
    txt(ctx, `SALVAGE ${collected}/${salvageTotal}`, W / 2, 7, "#7dffb3", 11, "center");
    txt(ctx, `SCORE ${score}`, W - 8, 7, "#ffe66d", 11, "right");

    // Salvage pickups.
    for (let i = 0; i < salvage.length; i++) {
      const s = salvage[i];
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

    // Asteroids.
    for (let i = 0; i < asteroids.length; i++) drawAsteroid(ctx, asteroids[i]);

    // Bullets.
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      r(ctx, b.x - 2, b.y - 2, 4, 4, "#ff9f1c");
      r(ctx, b.x - 1, b.y - 1, 2, 2, "#fff3b0");
    }

    // Ship.
    drawShip(ctx);

    // Particles.
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }

    // Idle fuel/energy style readout strip (decorative).
    r(ctx, X0, Y1 + 4, FW, 2, "#112036");
  }

  reset(seed);

  return {
    reset(seedValue = 1) {
      reset(seedValue);
    },
    update(input, dt) {
      updateGame(input, dt);
    },
    render,
    getState() {
      return {
        state,
        score,
        lives: hull,
        label: `HULL ${hull}  SALVAGE ${collected}/${salvageTotal}`,
        message,
      };
    },
  };
}
