// LDL-002 Crystal Cascade — original crystal-breaker cartridge.
// D-pad Left/Right moves the paddle, A launches or boosts the ball.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const TOP = 28;
const SIDE = 8;
const PADDLE_Y = 214;
const PADDLE_W = 54;
const PADDLE_H = 8;
const PADDLE_SPEED = 235;
const BALL_R = 4;
const BASE_SPEED = 168;
const BOOST_MULT = 1.55;
const BOOST_TIME = 0.45;
const BOOST_COOLDOWN = 1.25;

const COLS = 8;
const ROWS = 4;
const BRICK_W = 28;
const BRICK_H = 13;
const BRICK_GAP_X = 4;
const BRICK_GAP_Y = 4;
const BRICK_X0 = 34;
const BRICK_Y0 = 42;

const ROW_PALETTE = [
  { main: "#39c6e8", light: "#b6f5ff", dark: "#17617f" },
  { main: "#6675ff", light: "#c4cbff", dark: "#313a99" },
  { main: "#e85ab6", light: "#ffc0e8", dark: "#842b68" },
  { main: "#e8b13d", light: "#ffe9ad", dark: "#856017" },
];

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

export function createGame({ seed = 1 } = {}) {
  let rng = createRng(seed);

  let state = "playing";
  let score = 0;
  let lives = 3;
  let message = "";
  let remaining = 0;
  let paddleX = (W - PADDLE_W) / 2;
  let waiting = true;
  let boostTimer = 0;
  let boostCooldown = 0;
  let animTime = 0;
  let particles = [];
  let bricks = [];

  const ball = { x: W / 2, y: PADDLE_Y - BALL_R - 1, ux: 0, uy: -1, speed: BASE_SPEED };

  function reset(seedValue = 1) {
    rng = createRng(seedValue);
    state = "playing";
    score = 0;
    lives = 3;
    message = "";
    paddleX = (W - PADDLE_W) / 2;
    waiting = true;
    boostTimer = 0;
    boostCooldown = 0;
    animTime = 0;
    particles = [];
    bricks = [];
    for (let ry = 0; ry < ROWS; ry++) {
      for (let cx = 0; cx < COLS; cx++) {
        bricks.push({
          col: cx,
          row: ry,
          x: BRICK_X0 + cx * (BRICK_W + BRICK_GAP_X),
          y: BRICK_Y0 + ry * (BRICK_H + BRICK_GAP_Y),
          alive: true,
        });
      }
    }
    remaining = bricks.length;
    ball.x = paddleX + PADDLE_W / 2;
    ball.y = PADDLE_Y - BALL_R - 1;
    ball.ux = 0;
    ball.uy = -1;
    ball.speed = BASE_SPEED;
  }

  function resetWaiting() {
    waiting = true;
    boostTimer = 0;
    ball.x = paddleX + PADDLE_W / 2;
    ball.y = PADDLE_Y - BALL_R - 1;
    ball.ux = 0;
    ball.uy = -1;
    ball.speed = BASE_SPEED;
  }

  function launch() {
    const angle = (rng.next() * 2 - 1) * 0.44;
    ball.ux = Math.sin(angle);
    ball.uy = -Math.cos(angle);
    ball.x = paddleX + PADDLE_W / 2;
    ball.y = PADDLE_Y - BALL_R - 1;
    ball.speed = BASE_SPEED;
    waiting = false;
  }

  function spawnParticles(x, y, palette) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + (rng.next() - 0.5) * 0.6;
      const sp = 40 + rng.next() * 70;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: 0.32 + rng.next() * 0.16,
        color: i % 2 === 0 ? palette.light : palette.main,
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function hitBrick(brick) {
    brick.alive = false;
    remaining--;
    const boosted = boostTimer > 0;
    score += boosted ? 20 : 10;
    const pal = ROW_PALETTE[brick.row % ROW_PALETTE.length];
    spawnParticles(brick.x + BRICK_W / 2, brick.y + BRICK_H / 2, pal);
    if (remaining <= 0) {
      state = "won";
      score += lives * 50;
      message = "CASCADE CLEARED";
      return true;
    }
    return false;
  }

  function updateGame(input, dt) {
    if (state !== "playing") return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    animTime += step;

    boostTimer = Math.max(0, boostTimer - step);
    boostCooldown = Math.max(0, boostCooldown - step);

    // Move paddle.
    const ax = input.axisX();
    paddleX = clamp(paddleX + ax * PADDLE_SPEED * step, SIDE, W - SIDE - PADDLE_W);

    // Launch or boost.
    if (input.hit(BUTTON_BITS.A)) {
      if (waiting) {
        launch();
        boostCooldown = Math.min(boostCooldown, 0.25);
      } else if (boostCooldown <= 0) {
        boostTimer = BOOST_TIME;
        boostCooldown = BOOST_COOLDOWN;
      }
    }

    // Update particles.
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

    if (waiting) {
      ball.x = paddleX + PADDLE_W / 2;
      ball.y = PADDLE_Y - BALL_R - 1;
      return;
    }

    const mult = boostTimer > 0 ? BOOST_MULT : 1;
    const dist = ball.speed * mult * step;
    ball.x += ball.ux * dist;
    ball.y += ball.uy * dist;

    // Side and top walls.
    if (ball.x - BALL_R < SIDE) {
      ball.x = SIDE + BALL_R;
      ball.ux = Math.abs(ball.ux);
    } else if (ball.x + BALL_R > W - SIDE) {
      ball.x = W - SIDE - BALL_R;
      ball.ux = -Math.abs(ball.ux);
    }
    if (ball.y - BALL_R < TOP) {
      ball.y = TOP + BALL_R;
      ball.uy = Math.abs(ball.uy);
    }

    // Paddle bounce.
    if (
      ball.uy > 0 &&
      ball.y + BALL_R >= PADDLE_Y &&
      ball.y - BALL_R <= PADDLE_Y + PADDLE_H &&
      ball.x + BALL_R >= paddleX &&
      ball.x - BALL_R <= paddleX + PADDLE_W
    ) {
      const offset = clamp((ball.x - (paddleX + PADDLE_W / 2)) / (PADDLE_W / 2), -1, 1);
      const angle = offset * 1.05;
      ball.ux = Math.sin(angle);
      ball.uy = -Math.cos(angle);
      ball.y = PADDLE_Y - BALL_R;
      ball.speed = Math.min(268, ball.speed + 4);
    }

    // Brick collisions (one clear per step; seams resolve cleanly next step).
    for (let i = 0; i < bricks.length; i++) {
      const b = bricks[i];
      if (!b.alive) continue;
      const cx = clamp(ball.x, b.x, b.x + BRICK_W);
      const cy = clamp(ball.y, b.y, b.y + BRICK_H);
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      if (dx * dx + dy * dy > BALL_R * BALL_R) continue;

      const centerX = b.x + BRICK_W / 2;
      const centerY = b.y + BRICK_H / 2;
      const ox = Math.min(ball.x + BALL_R - b.x, b.x + BRICK_W - (ball.x - BALL_R));
      const oy = Math.min(ball.y + BALL_R - b.y, b.y + BRICK_H - (ball.y - BALL_R));
      if (ox < oy) {
        if (ball.x < centerX) {
          ball.x -= ox;
          ball.ux = -Math.abs(ball.ux);
        } else {
          ball.x += ox;
          ball.ux = Math.abs(ball.ux);
        }
      } else {
        if (ball.y < centerY) {
          ball.y -= oy;
          ball.uy = -Math.abs(ball.uy);
        } else {
          ball.y += oy;
          ball.uy = Math.abs(ball.uy);
        }
      }
      if (hitBrick(b)) return;
      break;
    }

    // Lost ball.
    if (ball.y - BALL_R > H) {
      lives--;
      if (lives <= 0) {
        lives = 0;
        state = "over";
        message = "BALLS LOST";
      } else {
        resetWaiting();
      }
    }
  }

  function render(ctx) {
    r(ctx, 0, 0, W, H, "#080b1c");

    // Faint backdrop specks.
    for (let i = 0; i < 34; i++) {
      const sx = (i * 97 + 31) % W;
      const sy = 30 + ((i * 53 + 17) % 190);
      r(ctx, sx, sy, 2, 2, i % 3 === 0 ? "#18234d" : "#10183a");
    }

    // Side rails and top boundary.
    r(ctx, SIDE - 2, TOP, 2, H - TOP - 2, "#1a2b58");
    r(ctx, W - SIDE, TOP, 2, H - TOP - 2, "#1a2b58");
    r(ctx, SIDE, TOP, W - SIDE * 2, 2, "#243f7a");

    // Crystals.
    for (let i = 0; i < bricks.length; i++) {
      const b = bricks[i];
      if (!b.alive) continue;
      const pal = ROW_PALETTE[b.row % ROW_PALETTE.length];
      const x = b.x;
      const y = b.y;
      // Shadow.
      r(ctx, x + 2, y + 2, BRICK_W - 2, BRICK_H, "#050817");
      // Dark body silhouette.
      r(ctx, x + 4, y, 20, 2, pal.dark);
      r(ctx, x + 2, y + 2, 24, 9, pal.dark);
      r(ctx, x + 4, y + 11, 20, 2, pal.dark);
      // Main facet.
      r(ctx, x + 5, y + 1, 18, 2, pal.main);
      r(ctx, x + 3, y + 3, 22, 7, pal.main);
      r(ctx, x + 5, y + 10, 18, 2, pal.main);
      // Highlights.
      r(ctx, x + 7, y + 2, 5, 2, pal.light);
      r(ctx, x + 5, y + 4, 3, 4, pal.light);
      r(ctx, x + 9, y + 1, 2, 1, pal.light);
      // Lower-right shadow facet.
      r(ctx, x + 20, y + 4, 4, 5, pal.dark);
      r(ctx, x + 18, y + 10, 4, 1, pal.dark);
    }

    // Particles.
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }

    // Paddle.
    r(ctx, paddleX + 2, PADDLE_Y + 2, PADDLE_W - 4, 3, "#04060f");
    r(ctx, paddleX + 3, PADDLE_Y, PADDLE_W - 6, PADDLE_H, "#1a7f9e");
    r(ctx, paddleX, PADDLE_Y + 2, PADDLE_W, PADDLE_H - 3, "#37b8e0");
    r(ctx, paddleX + 4, PADDLE_Y + 1, PADDLE_W - 8, 3, "#9eecff");
    r(ctx, paddleX + 2, PADDLE_Y + 3, 4, 3, "#ffd166");
    r(ctx, paddleX + PADDLE_W - 6, PADDLE_Y + 3, 4, 3, "#ffd166");
    // Center guide dot.
    r(ctx, paddleX + PADDLE_W / 2 - 1, PADDLE_Y + 5, 2, 2, "#e8ffff");

    // Ball.
    if (waiting) {
      const pulse = Math.round((Math.sin(animTime * 9) + 1) * 1.5);
      r(ctx, ball.x - 4 - pulse, ball.y - 2, 8 + pulse * 2, 4, "#174c75");
      r(ctx, ball.x - 2, ball.y - 4 - pulse, 4, 8 + pulse * 2, "#174c75");
      r(ctx, ball.x - 4, ball.y - 2, 8, 4, "#ffb347");
      r(ctx, ball.x - 2, ball.y - 4, 4, 8, "#ffb347");
      r(ctx, ball.x - 2, ball.y - 2, 4, 4, "#fff3c4");
      if (Math.floor(animTime * 3) % 2 === 0) {
        txt(ctx, "A  LAUNCH", W / 2, 166, "#a8ecff", 10, "center");
      }
    } else {
      const boosted = boostTimer > 0;
      if (boosted) {
        // Trail behind the ball along its direction of travel.
        for (let i = 1; i <= 4; i++) {
          const tx = ball.x - ball.ux * i * 7;
          const ty = ball.y - ball.uy * i * 7;
          const s = 6 - i;
          r(ctx, tx - s / 2, ty - s / 2, s, s, i < 3 ? "#ff9f1c" : "#8f4f0a");
        }
      }
      // Octagonal energy ball.
      r(ctx, ball.x - 4, ball.y - 2, 8, 4, "#ff9f1c");
      r(ctx, ball.x - 2, ball.y - 4, 4, 8, "#ff9f1c");
      r(ctx, ball.x - 3, ball.y - 3, 6, 6, boosted ? "#fff3b0" : "#ffe66d");
      r(ctx, ball.x - 1, ball.y - 1, 2, 2, "#fffbe8");
    }

    // HUD.
    txt(ctx, `SCORE ${score}`, 12, 8, "#b6f5ff", 11, "left");
    txt(ctx, "LIVES", W - 70, 8, "#7fa8c9", 10, "right");
    for (let i = 0; i < 3; i++) {
      const lx = W - 62 + i * 18;
      if (i < lives) {
        r(ctx, lx, 9, 10, 2, "#ff9f1c");
        r(ctx, lx + 2, 7, 6, 6, "#ffb347");
        r(ctx, lx + 4, 9, 2, 2, "#fff3c4");
        r(ctx, lx + 2, 11, 6, 2, "#ff9f1c");
      } else {
        r(ctx, lx, 10, 10, 2, "#1c2946");
        r(ctx, lx + 2, 8, 6, 6, "#131d34");
      }
    }
    // Boost cooldown bar.
    const barX = 116;
    const barW = 48;
    r(ctx, barX - 1, 10, barW + 2, 6, "#111b38");
    if (boostTimer > 0) {
      r(ctx, barX, 11, barW, 4, "#ffd166");
    } else if (boostCooldown > 0) {
      r(ctx, barX, 11, barW * (1 - boostCooldown / BOOST_COOLDOWN), 4, "#2c7ea8");
    } else {
      r(ctx, barX, 11, barW, 4, "#3df2c8");
    }
    txt(ctx, "A", barX - 8, 8, "#6b8fb0", 9, "right");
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
        lives,
        label: `SCORE ${score}  LIVES ${lives}`,
        message,
      };
    },
  };
}
