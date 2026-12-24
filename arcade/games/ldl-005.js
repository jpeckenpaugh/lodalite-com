// LDL-005 Circuit Crawler — original grid-current cartridge.
// D-pad steers (buffered turns), A surges for a brief speed and score boost.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const GRID = 12;
const COLS = 24;
const ROWS = 16;
const OX = 16;
const OY = 36;
const FIELD_W = COLS * GRID;
const FIELD_H = ROWS * GRID;

const MOVE_INTERVAL = 0.145;
const SURGE_MULT = 1.75;
const SURGE_TIME = 2.2;
const SURGE_COOLDOWN = 5.0;
const TERMINAL_COUNT = 8;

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

export function createGame({ seed = 1 } = {}) {
  let rng = createRng(seed);

  let state = "playing";
  let score = 0;
  let message = "";
  let lit = 0;
  let snake = [];
  let dir = { x: 1, y: 0 };
  let queue = [];
  let terminals = [];
  let activeIndex = 0;
  let moveAcc = 0;
  let surgeTimer = 0;
  let surgeCooldown = 0;
  let animTime = 0;
  let particles = [];

  function cellKey(x, y) {
    return `${x},${y}`;
  }

  function placeTerminals() {
    terminals = [];
    const used = new Set();
    for (let i = 0; i < snake.length; i++) used.add(cellKey(snake[i].x, snake[i].y));
    const head = snake[0];
    for (let t = 0; t < TERMINAL_COUNT; t++) {
      let placed = null;
      for (let attempt = 0; attempt < 250; attempt++) {
        const x = 1 + Math.floor(rng.next() * (COLS - 2));
        const y = 1 + Math.floor(rng.next() * (ROWS - 2));
        const key = cellKey(x, y);
        if (used.has(key)) continue;
        const headDist = Math.abs(x - head.x) + Math.abs(y - head.y);
        if (headDist < 3) continue;
        let farEnough = true;
        for (let k = 0; k < terminals.length; k++) {
          const tm = terminals[k];
          const d = Math.abs(tm.x - x) + Math.abs(tm.y - y);
          if (d < 3) {
            farEnough = false;
            break;
          }
        }
        if (!farEnough) continue;
        placed = { x, y, collected: false };
        break;
      }
      if (!placed) {
        // Deterministic fallback scan for any free cell.
        for (let y = 1; y < ROWS - 1 && !placed; y++) {
          for (let x = 1; x < COLS - 1; x++) {
            if (!used.has(cellKey(x, y))) {
              placed = { x, y, collected: false };
              break;
            }
          }
        }
      }
      if (placed) {
        terminals.push(placed);
        used.add(cellKey(placed.x, placed.y));
      }
    }
  }

  function reset(seedValue = 1) {
    rng = createRng(seedValue);
    state = "playing";
    score = 0;
    message = "";
    lit = 0;
    snake = [
      { x: 5, y: 8 },
      { x: 4, y: 8 },
      { x: 3, y: 8 },
      { x: 2, y: 8 },
    ];
    dir = { x: 1, y: 0 };
    queue = [];
    activeIndex = 0;
    moveAcc = 0;
    surgeTimer = 0;
    surgeCooldown = 0;
    animTime = 0;
    particles = [];
    placeTerminals();
  }

  function queueDir(dx, dy) {
    const last = queue.length > 0 ? queue[queue.length - 1] : dir;
    if (last.x === dx && last.y === dy) return;
    if (last.x === -dx && last.y === -dy) return;
    if (queue.length >= 2) return;
    queue.push({ x: dx, y: dy });
  }

  function spawnBurst(cellX, cellY, colors, count) {
    const cx = OX + cellX * GRID + GRID / 2;
    const cy = OY + cellY * GRID + GRID / 2;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.next() * 0.5;
      const sp = 30 + rng.next() * 60;
      particles.push({
        x: cx,
        y: cy,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.3 + rng.next() * 0.2,
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function stepSnake() {
    // Apply one buffered turn per cell step.
    while (queue.length > 0) {
      const cand = queue.shift();
      if (cand.x === -dir.x && cand.y === -dir.y) continue;
      if (cand.x === dir.x && cand.y === dir.y) continue;
      dir = cand;
      break;
    }

    const head = snake[0];
    const nx = head.x + dir.x;
    const ny = head.y + dir.y;

    // Wall collision.
    if (nx < 0 || nx >= COLS || ny < 0 || ny >= ROWS) {
      state = "over";
      message = "CIRCUIT SHORTED";
      spawnBurst(head.x, head.y, ["#ff8b6b", "#ffd166"], 12);
      return;
    }

    const active = activeIndex < terminals.length ? terminals[activeIndex] : null;
    const ate = active !== null && nx === active.x && ny === active.y;

    // Self collision: the tail cell vacates unless we are growing.
    const checkLen = ate ? snake.length : snake.length - 1;
    for (let i = 0; i < checkLen; i++) {
      if (snake[i].x === nx && snake[i].y === ny) {
        state = "over";
        message = "CURRENT LOOPED";
        spawnBurst(nx, ny, ["#ff8b6b", "#ffd166"], 12);
        return;
      }
    }

    snake.unshift({ x: nx, y: ny });
    if (!ate) {
      snake.pop();
    } else {
      // Grow by two segments at the tail.
      const tail = snake[snake.length - 1];
      snake.push({ x: tail.x, y: tail.y });
      snake.push({ x: tail.x, y: tail.y });
      active.collected = true;
      lit++;
      activeIndex++;
      const mult = surgeTimer > 0 ? 2 : 1;
      score += 100 * mult;
      spawnBurst(nx, ny, ["#ffe66d", "#7dffcf", "#ffffff"], 12);
      if (lit >= terminals.length) {
        state = "won";
        score += 200 + snake.length * 5;
        message = "CIRCUIT COMPLETE";
        return;
      }
    }

    if (surgeTimer > 0) score += 2;
  }

  function updateGame(input, dt) {
    if (state !== "playing") return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    animTime += step;

    surgeTimer = Math.max(0, surgeTimer - step);
    surgeCooldown = Math.max(0, surgeCooldown - step);

    if (input.hit(BUTTON_BITS.A) && surgeCooldown <= 0) {
      surgeTimer = SURGE_TIME;
      surgeCooldown = SURGE_COOLDOWN;
    }

    if (input.hit(BUTTON_BITS.UP)) queueDir(0, -1);
    if (input.hit(BUTTON_BITS.DOWN)) queueDir(0, 1);
    if (input.hit(BUTTON_BITS.LEFT)) queueDir(-1, 0);
    if (input.hit(BUTTON_BITS.RIGHT)) queueDir(1, 0);

    // Particles are visual only.
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= step;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vx *= Math.max(0, 1 - 1.5 * step);
      p.vy *= Math.max(0, 1 - 1.5 * step);
    }

    const speedMul = surgeTimer > 0 ? SURGE_MULT : 1;
    moveAcc += step * speedMul;
    let guard = 0;
    while (moveAcc >= MOVE_INTERVAL && state === "playing" && guard < 4) {
      moveAcc -= MOVE_INTERVAL;
      guard++;
      stepSnake();
    }
    if (state !== "playing") moveAcc = 0;
  }

  function render(ctx) {
    r(ctx, 0, 0, W, H, "#04110d");

    // Playfield background and faint circuit grid.
    r(ctx, OX, OY, FIELD_W, FIELD_H, "#071c16");
    for (let cx = 0; cx <= COLS; cx++) {
      r(ctx, OX + cx * GRID, OY, 1, FIELD_H, cx % 4 === 0 ? "#0e2f26" : "#0a241d");
    }
    for (let cy = 0; cy <= ROWS; cy++) {
      r(ctx, OX, OY + cy * GRID, FIELD_W, 1, cy % 4 === 0 ? "#0e2f26" : "#0a241d");
    }
    // Node dots at intersections.
    for (let cy = 0; cy <= ROWS; cy += 2) {
      for (let cx = 0; cx <= COLS; cx += 2) {
        r(ctx, OX + cx * GRID - 1, OY + cy * GRID - 1, 2, 2, "#15443a");
      }
    }

    // Field border brackets.
    const fx = OX;
    const fy = OY;
    const fw = FIELD_W;
    const fh = FIELD_H;
    r(ctx, fx - 2, fy - 2, fw + 4, 2, "#1b5e4c");
    r(ctx, fx - 2, fy + fh, fw + 4, 2, "#1b5e4c");
    r(ctx, fx - 2, fy, 2, fh, "#1b5e4c");
    r(ctx, fx + fw, fy, 2, fh, "#1b5e4c");
    r(ctx, fx - 2, fy - 2, 12, 3, "#3cffb8");
    r(ctx, fx - 2, fy - 2, 3, 12, "#3cffb8");
    r(ctx, fx + fw - 10, fy - 2, 12, 3, "#3cffb8");
    r(ctx, fx + fw - 1, fy - 2, 3, 12, "#3cffb8");
    r(ctx, fx - 2, fy + fh - 1, 12, 3, "#3cffb8");
    r(ctx, fx - 2, fy + fh - 10, 3, 12, "#3cffb8");
    r(ctx, fx + fw - 10, fy + fh - 1, 12, 3, "#3cffb8");
    r(ctx, fx + fw - 1, fy + fh - 10, 3, 12, "#3cffb8");

    // Terminal sockets.
    const activePulse = 0.5 + 0.5 * Math.sin(animTime * 8);
    for (let i = 0; i < terminals.length; i++) {
      const tm = terminals[i];
      const cx = OX + tm.x * GRID + GRID / 2;
      const cy = OY + tm.y * GRID + GRID / 2;
      if (i < activeIndex || tm.collected) {
        // Completed socket.
        r(ctx, cx - 4, cy - 4, 8, 8, "#0f3d32");
        r(ctx, cx - 2, cy - 2, 4, 4, "#2ee6a0");
        r(ctx, cx - 1, cy - 1, 2, 2, "#9dffdc");
      } else if (i === activeIndex) {
        // Active lit terminal.
        const grow = Math.round(activePulse * 2);
        r(ctx, cx - 6 - grow, cy - 6 - grow, 12 + grow * 2, 12 + grow * 2, "#4a3509");
        r(ctx, cx - 5, cy - 5, 10, 10, "#ff8a2a");
        r(ctx, cx - 3, cy - 3, 6, 6, "#ffe66d");
        r(ctx, cx - 1, cy - 1, 2, 2, "#fffbe0");
        // Pulsing corner brackets.
        const b = 8 + grow;
        r(ctx, cx - b, cy - b, 3, 2, "#fff3b0");
        r(ctx, cx - b, cy - b, 2, 3, "#fff3b0");
        r(ctx, cx + b - 2, cy - b, 3, 2, "#fff3b0");
        r(ctx, cx + b - 2, cy - b, 2, 3, "#fff3b0");
        r(ctx, cx - b, cy + b - 2, 3, 2, "#fff3b0");
        r(ctx, cx - b, cy + b - 2, 2, 3, "#fff3b0");
        r(ctx, cx + b - 3, cy + b - 2, 3, 2, "#fff3b0");
        r(ctx, cx + b - 2, cy + b - 3, 2, 3, "#fff3b0");
      } else {
        // Upcoming dim socket.
        r(ctx, cx - 4, cy - 4, 8, 8, "#0e3330");
        r(ctx, cx - 2, cy - 2, 4, 4, "#1c5c55");
        r(ctx, cx - 1, cy - 1, 1, 1, "#2b8c7f");
      }
    }

    // Particles.
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }

    // Snake / growing current, drawn tail to head.
    const surging = surgeTimer > 0;
    const bodyA = surging ? "#ffb347" : "#23c78a";
    const bodyB = surging ? "#ffd166" : "#2ee6a0";
    const headCol = surging ? "#fff6c9" : "#e8fff8";
    const flow = Math.floor(animTime * 10) % 3;
    for (let i = snake.length - 1; i >= 0; i--) {
      const seg = snake[i];
      const x = OX + seg.x * GRID;
      const y = OY + seg.y * GRID;
      // Connectors to the next segment in the chain (closer to head).
      if (i > 0) {
        const nxt = snake[i - 1];
        if (nxt.x === seg.x && Math.abs(nxt.y - seg.y) === 1) {
          const top = Math.min(seg.y, nxt.y);
          r(ctx, x + 4, OY + top * GRID + GRID / 2 - 2, 4, GRID, bodyA);
        } else if (nxt.y === seg.y && Math.abs(nxt.x - seg.x) === 1) {
          const left = Math.min(seg.x, nxt.x);
          r(ctx, OX + left * GRID + GRID / 2 - 2, y + 4, GRID, 4, bodyA);
        }
      }
      if (i === 0) {
        // Head cell.
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, surging ? "#ff9f1c" : "#19a873");
        r(ctx, x + 2, y + 2, GRID - 4, GRID - 4, headCol);
        r(ctx, x + 4, y + 4, 4, 4, surging ? "#ff6b3d" : "#0f6b4b");
        // Direction eyes.
        if (dir.x > 0) r(ctx, x + 8, y + 4, 2, 1, "#06382a");
        if (dir.x < 0) r(ctx, x + 2, y + 4, 2, 1, "#06382a");
        if (dir.y > 0) r(ctx, x + 4, y + 8, 1, 2, "#06382a");
        if (dir.y < 0) r(ctx, x + 4, y + 2, 1, 2, "#06382a");
      } else {
        r(ctx, x + 1, y + 1, GRID - 2, GRID - 2, i % 2 === 0 ? bodyA : bodyB);
        r(ctx, x + 3, y + 3, GRID - 6, GRID - 6, surging ? "#ffe29a" : "#67ffd3");
        if ((i + flow) % 3 === 0) {
          r(ctx, x + 5, y + 5, 2, 2, surging ? "#ffffff" : "#d6fff5");
        }
      }
    }

    // Sparks while surging around the head.
    if (surging && snake.length > 0) {
      const h = snake[0];
      const hx = OX + h.x * GRID + GRID / 2;
      const hy = OY + h.y * GRID + GRID / 2;
      const jitter = Math.floor(animTime * 20) % 4;
      r(ctx, hx - 10 + jitter, hy - 9, 2, 2, "#ffd166");
      r(ctx, hx + 8, hy - 8 + jitter, 2, 2, "#fff3b0");
      r(ctx, hx - 9, hy + 8, 2, 2, "#ffd166");
      r(ctx, hx + 9 - jitter, hy + 7, 2, 2, "#fff3b0");
    }

    // HUD: terminals label and surge meter.
    txt(ctx, `TERMINALS ${lit}/${terminals.length}`, OX, 9, "#7dffcf", 11, "left");
    txt(ctx, "SURGE", 184, 10, "#8fc9b7", 9, "left");
    const barX = 226;
    const barW = 78;
    r(ctx, barX - 1, 8, barW + 2, 10, "#0d2a22");
    if (surgeTimer > 0) {
      r(ctx, barX, 9, Math.max(2, Math.round(barW * (surgeTimer / SURGE_TIME))), 8, "#ffd166");
      txt(ctx, "SURGE!", barX + barW / 2, 8, "#3a2400", 9, "center");
    } else if (surgeCooldown > 0) {
      const pct = 1 - surgeCooldown / SURGE_COOLDOWN;
      r(ctx, barX, 9, Math.max(1, Math.round(barW * pct)), 8, "#1f7a63");
    } else {
      const readyPulse = Math.floor(animTime * 4) % 2 === 0;
      r(ctx, barX, 9, barW, 8, readyPulse ? "#3cffb8" : "#2ee6a0");
    }
    // Tiny A label by bar.
    r(ctx, barX - 12, 10, 8, 7, "#123c34");
    txt(ctx, "A", barX - 8, 8, "#9dffdc", 8, "center");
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
        label: `TERMINALS ${lit}/${terminals.length || TERMINAL_COUNT}`,
        message,
      };
    },
  };
}
