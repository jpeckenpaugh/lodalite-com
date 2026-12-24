// LDL-001 Pulse Court — original paddle-duel cartridge.
// D-pad Up/Down moves the paddle, A triggers a Pulse, B cycles the gate gap.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const TOP = 26;
const BOTTOM = 232;
const BALL_R = 4;
const PLAYER_X = 292;
const CPU_X = 18;
const PADDLE_W = 8;
const PADDLE_H = 38;
const PULSE_H = 62;
const PLAYER_SPEED = 205;
const CPU_SPEED = 118;
const GATE_X = 158;
const GATE_W = 4;
const GAP_HALF = 30;
const GATE_LANES = [56, 99, 142, 185];
const MAX_SCORE = 5;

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
  let message = "";
  let playerScore = 0;
  let cpuScore = 0;
  let returns = 0;

  let playerY = H / 2;
  let cpuY = H / 2;
  let pulseTimer = 0;
  let pulseCooldown = 0;
  let gateY = 120;
  let gateDir = 1;
  let gateCooldown = 0;

  let serveTimer = 0;
  let serveDir = 1; // +1 toward player (right), -1 toward CPU (left)
  const ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 185 };
  let animTime = 0;

  function prepareServe(side) {
    serveDir = side;
    serveTimer = 0.85;
    ball.speed = 185;
    ball.vx = 0;
    ball.vy = 0;
    // Start just clear of the gate and off the idle paddle's center band.
    ball.x = side > 0 ? GATE_X + GATE_W + BALL_R + 2 : GATE_X - BALL_R - 2;
    const sign = rng.next() < 0.5 ? -1 : 1;
    ball.y = H / 2 + sign * (38 + rng.next() * 36);
  }

  function reset(seedValue = 1) {
    rng = createRng(seedValue);
    state = "playing";
    score = 0;
    message = "";
    playerScore = 0;
    cpuScore = 0;
    returns = 0;
    playerY = H / 2;
    cpuY = H / 2;
    pulseTimer = 0;
    pulseCooldown = 0;
    gateY = 120;
    gateDir = 1;
    gateCooldown = 0;
    animTime = 0;
    prepareServe(1);
  }

  function resetServe(side) {
    prepareServe(side);
  }

  function launchServe() {
    const angle = (rng.next() * 2 - 1) * 0.32;
    ball.vx = Math.cos(angle) * ball.speed * serveDir;
    ball.vy = Math.sin(angle) * ball.speed;
  }

  function awardPoint(who) {
    if (who === "player") {
      playerScore++;
      score += 100;
    } else {
      cpuScore++;
    }
    if (playerScore >= MAX_SCORE) {
      state = "won";
      message = "PLAYER WINS";
      return;
    }
    if (cpuScore >= MAX_SCORE) {
      state = "over";
      message = "CPU WINS";
      return;
    }
    resetServe(who === "player" ? -1 : 1);
  }

  function returnFromPlayer(boosted) {
    const half = boosted ? PULSE_H / 2 : PADDLE_H / 2;
    const offset = clamp((ball.y - playerY) / half, -1, 1);
    const angleLimit = boosted ? 1.02 : 0.92;
    const angle = offset * angleLimit;
    ball.speed = Math.min(345, ball.speed * 1.045 + 6 + (boosted ? 26 : 0));
    ball.x = PLAYER_X - BALL_R;
    ball.vx = -Math.cos(angle) * ball.speed;
    ball.vy = Math.sin(angle) * ball.speed;
    returns++;
    score += 5;
  }

  function updateGame(input, dt) {
    if (state !== "playing") return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    animTime += step;

    pulseTimer = Math.max(0, pulseTimer - step);
    pulseCooldown = Math.max(0, pulseCooldown - step);
    gateCooldown = Math.max(0, gateCooldown - step);

    // Player paddle movement.
    const ay = input.axisY();
    playerY = clamp(playerY + ay * PLAYER_SPEED * step, TOP + PULSE_H / 2, BOTTOM - PULSE_H / 2);

    // B cycles the moving gate to the next lane.
    if (input.hit(BUTTON_BITS.B) && gateCooldown <= 0) {
      let nearest = 0;
      let best = Infinity;
      for (let i = 0; i < GATE_LANES.length; i++) {
        const d = Math.abs(GATE_LANES[i] - gateY);
        if (d < best) {
          best = d;
          nearest = i;
        }
      }
      gateY = GATE_LANES[(nearest + 1) % GATE_LANES.length];
      gateDir = -gateDir;
      gateCooldown = 0.16;
    }

    // A activates a short expanded Pulse / stronger return.
    if (input.hit(BUTTON_BITS.A) && pulseCooldown <= 0) {
      pulseTimer = 0.3;
      pulseCooldown = 0.95;
      // Active parry: catch a ball arriving in the pulse envelope.
      if (serveTimer <= 0 && ball.vx > 0) {
        const nearX = ball.x + BALL_R >= PLAYER_X - 26 && ball.x - BALL_R <= PLAYER_X + PADDLE_W;
        if (nearX && Math.abs(ball.y - playerY) <= PULSE_H / 2 + 8) {
          returnFromPlayer(true);
        }
      }
    }

    // Moving gate gap (ping-pong between the lanes).
    gateY += gateDir * 46 * step;
    if (gateY <= GATE_LANES[0]) {
      gateY = GATE_LANES[0];
      gateDir = 1;
    } else if (gateY >= GATE_LANES[GATE_LANES.length - 1]) {
      gateY = GATE_LANES[GATE_LANES.length - 1];
      gateDir = -1;
    }

    // CPU paddle tracks the ball with lag and drifts home when the ball leaves.
    let cpuTarget = H / 2;
    if (serveTimer <= 0 && ball.vx < 0) {
      cpuTarget = ball.y;
    } else if (serveTimer <= 0) {
      cpuTarget = H / 2 + (ball.y - H / 2) * 0.25;
    }
    const diff = cpuTarget - cpuY;
    if (Math.abs(diff) > 4) {
      cpuY += clamp(diff, -CPU_SPEED * step, CPU_SPEED * step);
    }
    cpuY = clamp(cpuY, TOP + PADDLE_H / 2, BOTTOM - PADDLE_H / 2);

    // Serve wait or ball motion.
    if (serveTimer > 0) {
      serveTimer -= step;
      if (serveTimer <= 0) {
        serveTimer = 0;
        launchServe();
      }
      return;
    }

    ball.x += ball.vx * step;
    ball.y += ball.vy * step;

    // Top/bottom wall bounces.
    if (ball.y - BALL_R < TOP) {
      ball.y = TOP + BALL_R;
      ball.vy = Math.abs(ball.vy);
    } else if (ball.y + BALL_R > BOTTOM) {
      ball.y = BOTTOM - BALL_R;
      ball.vy = -Math.abs(ball.vy);
    }

    // Gate collision: middle blocks unless the ball fits through the moving gap.
    if (ball.x + BALL_R >= GATE_X && ball.x - BALL_R <= GATE_X + GATE_W) {
      const inGap = Math.abs(ball.y - gateY) < GAP_HALF - BALL_R;
      if (!inGap) {
        const side = ball.y < gateY ? -1 : 1;
        const incoming = ball.vx >= 0 ? 1 : -1;
        const outDir = -incoming;
        if (incoming > 0) ball.x = GATE_X - BALL_R - 0.5;
        else ball.x = GATE_X + GATE_W + BALL_R + 0.5;
        let ang = Math.atan2(ball.vy, Math.abs(ball.vx));
        ang = clamp(ang + side * 0.22, -0.88, 0.88);
        ball.vx = outDir * Math.cos(ang) * ball.speed;
        ball.vy = Math.sin(ang) * ball.speed;
      }
    }

    // Player paddle (right side).
    if (ball.vx > 0 && ball.x + BALL_R >= PLAYER_X && ball.x - BALL_R <= PLAYER_X + PADDLE_W) {
      const half = pulseTimer > 0 ? PULSE_H / 2 : PADDLE_H / 2;
      if (ball.y + BALL_R >= playerY - half && ball.y - BALL_R <= playerY + half) {
        returnFromPlayer(pulseTimer > 0);
      }
    }

    // CPU paddle (left side).
    if (ball.vx < 0 && ball.x - BALL_R <= CPU_X + PADDLE_W && ball.x + BALL_R >= CPU_X) {
      if (ball.y + BALL_R >= cpuY - PADDLE_H / 2 && ball.y - BALL_R <= cpuY + PADDLE_H / 2) {
        const offset = clamp((ball.y - cpuY) / (PADDLE_H / 2), -1, 1);
        const angle = offset * 0.82;
        ball.speed = Math.min(345, ball.speed * 1.04 + 5);
        ball.x = CPU_X + PADDLE_W + BALL_R;
        ball.vx = Math.cos(angle) * ball.speed;
        ball.vy = Math.sin(angle) * ball.speed;
      }
    }

    // Goals.
    if (ball.x < -8) {
      awardPoint("player");
    } else if (ball.x > W + 8) {
      awardPoint("cpu");
    }
  }

  function render(ctx) {
    r(ctx, 0, 0, W, H, "#070b18");

    // Court walls and goal zones.
    r(ctx, 8, TOP - 3, W - 16, 3, "#1e3a5c");
    r(ctx, 8, BOTTOM, W - 16, 3, "#1e3a5c");
    r(ctx, 8, TOP, 2, BOTTOM - TOP, "#12233d");
    r(ctx, W - 10, TOP, 2, BOTTOM - TOP, "#12233d");

    // Subtle court markings.
    for (let y = TOP + 8; y < BOTTOM - 4; y += 16) {
      r(ctx, 46, y, 2, 6, "#142544");
      r(ctx, W - 48, y, 2, 6, "#142544");
    }
    r(ctx, W / 2 - 1, TOP + 6, 2, 3, "#16294a");
    r(ctx, W / 2 - 1, BOTTOM - 9, 2, 3, "#16294a");

    // Central gate and gap.
    const gapTop = gateY - GAP_HALF;
    const gapBottom = gateY + GAP_HALF;
    r(ctx, GATE_X - 1, TOP, GATE_W + 2, gapTop - TOP, "#3b2b8c");
    r(ctx, GATE_X - 1, gapBottom, GATE_W + 2, BOTTOM - gapBottom, "#3b2b8c");
    r(ctx, GATE_X, TOP, GATE_W, gapTop - TOP, "#8d7bff");
    r(ctx, GATE_X, gapBottom, GATE_W, BOTTOM - gapBottom, "#8d7bff");
    // Bright emitter caps at the gap edges.
    r(ctx, GATE_X - 3, gapTop - 3, GATE_W + 6, 3, "#d6ccff");
    r(ctx, GATE_X - 3, gapBottom, GATE_W + 6, 3, "#d6ccff");
    // Gate node pips.
    for (let y = TOP + 10; y < BOTTOM - 4; y += 22) {
      if (y > gapTop - 6 && y < gapBottom + 6) continue;
      r(ctx, GATE_X + 1, y, 2, 4, "#e8e1ff");
    }

    // Player paddle (right), expanded during Pulse.
    const pPulse = pulseTimer > 0;
    const pHeight = pPulse ? PULSE_H : PADDLE_H;
    const pTop = playerY - pHeight / 2;
    if (pPulse) {
      r(ctx, PLAYER_X - 3, pTop - 3, PADDLE_W + 6, pHeight + 6, "#145a52");
      r(ctx, PLAYER_X - 1, pTop - 1, PADDLE_W + 2, pHeight + 2, "#3df2c8");
      r(ctx, PLAYER_X + 2, pTop + 1, 4, pHeight - 2, "#d6fff7");
      // Pulse brackets.
      r(ctx, PLAYER_X - 8, pTop + 4, 3, 8, "#b8fff0");
      r(ctx, PLAYER_X - 8, pTop + pHeight - 12, 3, 8, "#b8fff0");
    } else {
      r(ctx, PLAYER_X, pTop, PADDLE_W, pHeight, "#139c85");
      r(ctx, PLAYER_X + 1, pTop + 2, 5, pHeight - 4, "#3df2c8");
      r(ctx, PLAYER_X + 3, pTop + 5, 2, pHeight - 10, "#c8fff4");
    }

    // CPU paddle (left).
    const cTop = cpuY - PADDLE_H / 2;
    r(ctx, CPU_X, cTop, PADDLE_W, PADDLE_H, "#9c2f4c");
    r(ctx, CPU_X + 2, cTop + 2, 5, PADDLE_H - 4, "#ff6b8a");
    r(ctx, CPU_X + 3, cTop + 5, 2, PADDLE_H - 10, "#ffd0da");

    // Energy ball, or serve charge at center.
    if (serveTimer > 0) {
      const pulse = 1 + Math.round((Math.sin(animTime * 12) + 1) * 1.5);
      r(ctx, ball.x - 4 - pulse, ball.y - 2, 8 + pulse * 2, 4, "#5b3e00");
      r(ctx, ball.x - 2, ball.y - 4 - pulse, 4, 8 + pulse * 2, "#5b3e00");
      r(ctx, ball.x - 4, ball.y - 4, 8, 8, "#ffb347");
      r(ctx, ball.x - 2, ball.y - 2, 4, 4, "#ffe66d");
    } else {
      // Motion trail pips.
      const len = Math.hypot(ball.vx, ball.vy) || 1;
      const nx = ball.vx / len;
      const ny = ball.vy / len;
      for (let i = 1; i <= 3; i++) {
        const tx = ball.x - nx * i * 7;
        const ty = ball.y - ny * i * 7;
        const s = 4 - i;
        r(ctx, tx - s / 2, ty - s / 2, s, s, i === 1 ? "#b86b13" : "#6b420c");
      }
      r(ctx, ball.x - 4, ball.y - 2, 8, 4, "#ff9f1c");
      r(ctx, ball.x - 2, ball.y - 4, 4, 8, "#ff9f1c");
      r(ctx, ball.x - 3, ball.y - 3, 6, 6, "#ffe66d");
      r(ctx, ball.x - 1, ball.y - 1, 2, 2, "#fffbe0");
    }

    // HUD.
    txt(ctx, `PLAYER ${playerScore}`, 14, 7, "#3df2c8", 11, "left");
    txt(ctx, `CPU ${cpuScore}`, W - 14, 7, "#ff6b8a", 11, "right");
    // Pulse meter.
    const ready = pulseCooldown <= 0 && pulseTimer <= 0;
    const meterW = 46;
    const meterX = W / 2 - meterW / 2;
    r(ctx, meterX - 1, 8, meterW + 2, 8, "#13233d");
    if (pulseTimer > 0) {
      r(ctx, meterX, 9, meterW, 6, "#ffd166");
    } else if (pulseCooldown > 0) {
      r(ctx, meterX, 9, meterW * (1 - pulseCooldown / 0.95), 6, "#2b6f8f");
    } else {
      r(ctx, meterX, 9, meterW, 6, "#3df2c8");
    }
    if (pulseCooldown > 0) {
      txt(ctx, "PULSE", W / 2, 19, "#3f6784", 8, "center");
    } else if (ready) {
      txt(ctx, "PULSE", W / 2, 19, "#9ff3e4", 8, "center");
    }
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
        label: `PLAYER ${playerScore}  CPU ${cpuScore}`,
        message,
      };
    },
  };
}
