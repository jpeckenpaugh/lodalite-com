// LDL-003 Orbital Defense — original formation-defense cartridge.
// D-pad moves/nudges the ship, A fires.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";

const W = 320;
const H = 240;
const TOP_HUD = 22;
const BASE_LINE = 190;
const SHIP_SPEED_X = 152;
const SHIP_SPEED_Y = 105;
const SHIP_MIN_X = 16;
const SHIP_MAX_X = 304;
const SHIP_MIN_Y = 178;
const SHIP_MAX_Y = 214;
const BULLET_SPEED = 300;
const FIRE_COOLDOWN = 0.26;

const COLS = 6;
const ROWS = 4;
const CELL_W = 26;
const CELL_H = 15;
const DRONE_HW = 9;
const DRONE_HH = 6;
const FORM_MARGIN = 14;
const START_X = 82;
const START_Y = 48;
const DROP_STEP = 10;

const ROW_STYLE = [
  { main: "#ff6bd6", dark: "#8f2c7a", eye: "#ffe66d" },
  { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
  { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
  { main: "#8dff7a", dark: "#2f8f42", eye: "#f2ffcf" },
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
  let player = { x: W / 2, y: 204, invuln: 0 };
  let fireCooldown = 0;
  let bullets = [];
  let enemyShots = [];
  let flashes = [];
  let drones = [];
  let remaining = 0;
  let formX = START_X;
  let formY = START_Y;
  let formDir = 1;
  let descents = 0;
  let droneFireTimer = 1.0;
  let animTime = 0;

  function reset(seedValue = 1) {
    rng = createRng(seedValue);
    state = "playing";
    score = 0;
    lives = 3;
    message = "";
    player = { x: W / 2, y: 204, invuln: 0 };
    fireCooldown = 0;
    bullets = [];
    enemyShots = [];
    flashes = [];
    drones = [];
    for (let ry = 0; ry < ROWS; ry++) {
      for (let cx = 0; cx < COLS; cx++) {
        drones.push({ col: cx, row: ry, alive: true });
      }
    }
    remaining = drones.length;
    formX = START_X;
    formY = START_Y;
    formDir = 1;
    descents = 0;
    droneFireTimer = 1.0;
    animTime = 0;
  }

  function droneBox(d) {
    const cx = formX + d.col * CELL_W + CELL_W / 2;
    const cy = formY + d.row * CELL_H + CELL_H / 2;
    return { cx, cy, left: cx - DRONE_HW, right: cx + DRONE_HW, top: cy - DRONE_HH, bottom: cy + DRONE_HH };
  }

  function addFlash(x, y, color) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      flashes.push({
        x,
        y,
        vx: Math.cos(a) * (35 + i * 6),
        vy: Math.sin(a) * (35 + i * 6),
        life: 0.24,
        color,
      });
    }
  }

  function formationSpeed() {
    const killed = drones.length - remaining;
    return Math.min(118, 40 + descents * 4 + killed * 0.55);
  }

  function updateGame(input, dt) {
    if (state !== "playing") return;
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) return;
    animTime += step;

    fireCooldown = Math.max(0, fireCooldown - step);
    player.invuln = Math.max(0, player.invuln - step);

    // Ship movement inside the lower defense band.
    const ax = input.axisX();
    const ay = input.axisY();
    player.x = clamp(player.x + ax * SHIP_SPEED_X * step, SHIP_MIN_X, SHIP_MAX_X);
    player.y = clamp(player.y + ay * SHIP_SPEED_Y * step, SHIP_MIN_Y, SHIP_MAX_Y);

    // Fire.
    if (input.hit(BUTTON_BITS.A) && fireCooldown <= 0) {
      bullets.push({ x: player.x, y: player.y - 8, vy: -BULLET_SPEED });
      fireCooldown = FIRE_COOLDOWN;
    }

    // Flashes.
    for (let i = flashes.length - 1; i >= 0; i--) {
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

    // Move formation: sweep, then step down and reverse at the edge.
    let minCol = COLS;
    let maxCol = -1;
    let maxRow = -1;
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      if (!d.alive) continue;
      if (d.col < minCol) minCol = d.col;
      if (d.col > maxCol) maxCol = d.col;
      if (d.row > maxRow) maxRow = d.row;
    }
    if (remaining > 0 && maxCol >= 0) {
      const leftEdge = formX + minCol * CELL_W;
      const rightEdge = formX + (maxCol + 1) * CELL_W;
      const move = formationSpeed() * step * formDir;
      if (
        (formDir < 0 && leftEdge + move < FORM_MARGIN) ||
        (formDir > 0 && rightEdge + move > W - FORM_MARGIN)
      ) {
        formDir = -formDir;
        formY += DROP_STEP;
        descents++;
        // Check base line breach with the new lower position.
        const bottom = formY + (maxRow + 1) * CELL_H - 2;
        if (bottom >= BASE_LINE) {
          state = "over";
          message = "OUTPOST BREACHED";
          return;
        }
      } else {
        formX += move;
      }
    }

    // Player bullets.
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.y += b.vy * step;
      if (b.y < TOP_HUD) {
        bullets.splice(i, 1);
        continue;
      }
      let hit = false;
      for (let j = 0; j < drones.length; j++) {
        const d = drones[j];
        if (!d.alive) continue;
        const box = droneBox(d);
        if (b.x >= box.left - 2 && b.x <= box.right + 2 && b.y >= box.top - 6 && b.y <= box.bottom + 4) {
          d.alive = false;
          remaining--;
          bullets.splice(i, 1);
          const style = ROW_STYLE[d.row % ROW_STYLE.length];
          addFlash(box.cx, box.cy, style.main);
          score += 10;
          hit = true;
          if (remaining <= 0) {
            state = "won";
            score += lives * 50;
            message = "FORMATION CLEARED";
            return;
          }
          break;
        }
      }
      if (hit) continue;
    }

    // Enemy fire.
    droneFireTimer -= step;
    if (droneFireTimer <= 0) {
      droneFireTimer = Math.max(0.62, 1.0 - descents * 0.03);
      const alive = [];
      for (let i = 0; i < drones.length; i++) {
        if (drones[i].alive) alive.push(drones[i]);
      }
      if (alive.length > 0 && rng.next() < 0.85) {
        const d = alive[Math.min(alive.length - 1, Math.floor(rng.next() * alive.length))];
        const box = droneBox(d);
        const speed = Math.min(165, 100 + descents * 5 + rng.next() * 18);
        enemyShots.push({ x: box.cx, y: box.bottom + 2, vy: speed });
        // Occasional paired shot from outer rows late in the wave.
        if (descents >= 4 && alive.length > 4 && rng.next() < 0.25) {
          const d2 = alive[Math.min(alive.length - 1, Math.floor(rng.next() * alive.length))];
          const box2 = droneBox(d2);
          enemyShots.push({ x: box2.cx, y: box2.bottom + 2, vy: speed });
        }
      }
    }

    // Move enemy shots and test ship hits.
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.y += s.vy * step;
      if (s.y > H + 6) {
        enemyShots.splice(i, 1);
        continue;
      }
      const overlap = Math.abs(s.x - player.x) <= 7 && Math.abs(s.y - (player.y - 1)) <= 7;
      if (overlap) {
        enemyShots.splice(i, 1);
        if (player.invuln <= 0) {
          lives--;
          player.invuln = 1.35;
          addFlash(player.x, player.y, "#ff7a6b");
          if (lives <= 0) {
            lives = 0;
            state = "over";
            message = "SHIP LOST";
            return;
          }
        }
      }
    }

    // Touching the formation also damages the ship (prevents hiding inside it).
    if (player.invuln <= 0) {
      for (let j = 0; j < drones.length; j++) {
        const d = drones[j];
        if (!d.alive) continue;
        const box = droneBox(d);
        if (
          player.x + 6 >= box.left &&
          player.x - 6 <= box.right &&
          player.y - 6 <= box.bottom &&
          player.y + 6 >= box.top
        ) {
          lives--;
          player.invuln = 1.35;
          addFlash(player.x, player.y, "#ff7a6b");
          if (lives <= 0) {
            lives = 0;
            state = "over";
            message = "SHIP LOST";
            return;
          }
          break;
        }
      }
    }
  }

  function drawDrone(ctx, cx, cy, row) {
    const st = ROW_STYLE[row % ROW_STYLE.length];
    const x = Math.round(cx);
    const y = Math.round(cy);
    // Mechanical insect silhouette.
    r(ctx, x - 6, y - 4, 12, 8, st.dark);
    r(ctx, x - 4, y - 5, 8, 4, st.main);
    r(ctx, x - 5, y - 1, 10, 3, st.main);
    // Eye cluster.
    r(ctx, x - 2, y - 2, 4, 3, st.eye);
    r(ctx, x - 1, y - 1, 2, 1, st.dark);
    // Side fins / wings.
    if (row % 2 === 0) {
      r(ctx, x - 9, y - 1, 3, 4, st.main);
      r(ctx, x + 6, y - 1, 3, 4, st.main);
      r(ctx, x - 8, y + 3, 2, 2, st.dark);
      r(ctx, x + 6, y + 3, 2, 2, st.dark);
    } else {
      r(ctx, x - 9, y, 4, 2, st.main);
      r(ctx, x + 5, y, 4, 2, st.main);
      r(ctx, x - 7, y + 3, 2, 3, st.dark);
      r(ctx, x + 5, y + 3, 2, 3, st.dark);
    }
    // Antennae.
    r(ctx, x - 5, y - 7, 2, 2, st.main);
    r(ctx, x + 3, y - 7, 2, 2, st.main);
    // Belly node.
    r(ctx, x - 2, y + 4, 4, 2, st.dark);
    r(ctx, x - 1, y + 4, 2, 2, st.eye);
  }

  function render(ctx) {
    r(ctx, 0, 0, W, H, "#040713");

    // Starfield.
    for (let i = 0; i < 44; i++) {
      const sx = (i * 97 + 13) % W;
      const sy = TOP_HUD + 4 + ((i * 53 + 7) % 170);
      const bright = i % 7 === 0;
      r(ctx, sx, sy, bright ? 2 : 1, bright ? 2 : 1, bright ? "#40558f" : "#1b2948");
    }

    // HUD bar.
    r(ctx, 0, TOP_HUD, W, 2, "#16325c");
    txt(ctx, `SCORE ${score}`, 8, 6, "#8fe8ff", 11, "left");
    txt(ctx, "WAVE 1", W / 2, 6, "#ffd166", 11, "center");
    txt(ctx, `LIVES ${lives}`, W - 8, 6, "#ff9f9f", 11, "right");

    // Defense line and outpost silhouette.
    for (let x = 12; x < W - 12; x += 16) {
      r(ctx, x, BASE_LINE, 9, 2, "#2b5b7d");
    }
    r(ctx, 0, 222, W, 18, "#080e1d");
    r(ctx, 0, 222, W, 2, "#1d3a57");
    // Mining outpost towers.
    for (let i = 0; i < 6; i++) {
      const bx = 28 + i * 54;
      r(ctx, bx, 214, 18, 8, "#223554");
      r(ctx, bx + 7, 206, 4, 8, "#2d486d");
      r(ctx, bx + 6, 203, 6, 3, "#3d6491");
      const lit = (Math.floor(animTime * 2) + i) % 3 === 0;
      r(ctx, bx + 8, 208, 2, 2, lit ? "#7dffcf" : "#2e6e5f");
      r(ctx, bx + 2, 217, 3, 3, "#16243c");
      r(ctx, bx + 13, 217, 3, 3, "#16243c");
    }
    r(ctx, 128, 228, 64, 5, "#263c5e");
    r(ctx, 152, 226, 16, 3, "#3c648f");
    r(ctx, 158, 231, 4, 9, "#2e4a70");

    // Drones.
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      if (!d.alive) continue;
      const box = droneBox(d);
      drawDrone(ctx, box.cx, box.cy, d.row);
    }

    // Flashes.
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i];
      const s = f.life > 0.12 ? 3 : 2;
      r(ctx, f.x - s / 2, f.y - s / 2, s, s, f.color);
    }

    // Player bullets.
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      r(ctx, b.x - 2, b.y - 2, 4, 8, "#ff9f1c");
      r(ctx, b.x - 1, b.y - 5, 2, 8, "#fff3b0");
    }
    // Enemy shots.
    for (let i = 0; i < enemyShots.length; i++) {
      const s = enemyShots[i];
      r(ctx, s.x - 2, s.y - 3, 4, 7, "#ff5548");
      r(ctx, s.x - 1, s.y - 1, 2, 4, "#ffd166");
    }

    // Player ship.
    const blink = player.invuln > 0 && Math.floor(animTime * 18) % 2 === 0;
    if (!blink) {
      const px = Math.round(player.x);
      const py = Math.round(player.y);
      // Wings.
      r(ctx, px - 8, py + 1, 5, 5, "#2aa8d8");
      r(ctx, px + 3, py + 1, 5, 5, "#2aa8d8");
      r(ctx, px - 9, py + 4, 3, 2, "#1a7196");
      r(ctx, px + 6, py + 4, 3, 2, "#1a7196");
      // Body.
      r(ctx, px - 3, py - 5, 6, 10, "#9eeeff");
      r(ctx, px - 2, py - 8, 4, 4, "#f2fdff");
      r(ctx, px - 1, py - 10, 2, 2, "#ffffff");
      // Cockpit and tail.
      r(ctx, px - 1, py - 3, 2, 4, "#123a6b");
      r(ctx, px - 2, py + 5, 4, 2, "#2b7ca8");
      // Thruster.
      const flame = Math.floor(animTime * 24) % 2 === 0 ? 4 : 2;
      r(ctx, px - 2, py + 7, 4, flame, "#ffb347");
      r(ctx, px - 1, py + 7 + flame, 2, 2, "#ff6b3d");
    } else {
      // Shield shimmer pixels.
      const px = Math.round(player.x);
      const py = Math.round(player.y);
      r(ctx, px - 10, py - 4, 3, 2, "#3df2c8");
      r(ctx, px + 7, py - 4, 3, 2, "#3df2c8");
      r(ctx, px - 10, py + 4, 3, 2, "#3df2c8");
      r(ctx, px + 7, py + 4, 3, 2, "#3df2c8");
      r(ctx, px - 1, py - 9, 2, 2, "#b8fff0");
      r(ctx, px - 1, py + 8, 2, 2, "#b8fff0");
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
        lives,
        label: `WAVE 1  ${score}`,
        message,
      };
    },
  };
}
