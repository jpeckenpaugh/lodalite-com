// LDL-012 Deep Excavation
// Dig through a 16x12 underground grid with the D-pad (each step into dirt
// carves a tunnel), collect all six ore chunks, then reach the lift tile.
// Two springs flood connected tunnels on a timer. Press A next to a valve
// wheel to close or reopen its spring; closed springs slowly recede, and
// drain grates swallow water that reaches them. Water contact costs one of
// three lives and returns the miner to the starting shaft. Timer: 75s.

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
const HUD_H = 20;
const COLS = 16;
const ROWS = 12;
const TILE_W = 20;
const TILE_H = 18;
const OY = HUD_H;

const START = { x: 1, y: 1 };
const EXIT = { x: 14, y: 10 };
const ORE_TOTAL = 6;
const TIME_LIMIT = 75;
const START_LIVES = 3;
const MOVE_TIME = 0.105;
const WATER_RADIUS = 6;
const SPREAD_INTERVAL = 0.55;
const RECEDE_INTERVAL = 0.11;

// '#' dirt  '.' tunnel floor  'O' ore  'S' spring  'V' valve  'D' drain  'E' exit
const MAP = [
  "################",
  "#....###########",
  "#.#O#########O##",
  "#.######O#######",
  "#...######.#####",
  "##########VS####",
  "#####.O####..###",
  "####SV#####.#D##",
  "####..##########",
  "##O#..##D#######",
  "##########O###E#",
  "################",
];

const SPRINGS = [
  { id: 1, x: 4, y: 7, valve: { x: 5, y: 7 }, timerOffset: 0.55 },
  { id: 2, x: 11, y: 5, valve: { x: 10, y: 5 }, timerOffset: 0.85 },
];
const DRAIN_DEFS = [
  { x: 8, y: 9 },
  { x: 13, y: 7 },
];
const DRAIN_INTERVAL = 0.24;

const SPR_MINER = [
  "....YYYY....",
  "...YYYYYY...",
  "..YYyYYyYY..",
  "..ssssssss..",
  "..sesssses..",
  "..ssssssss..",
  "....ssss....",
  "...bBBBBb...",
  "..bBBBBBBb..",
  "..bBLBBLBb..",
  "..bbBBBBbb..",
  "...BBBBBB...",
  "...pp..pp...",
  "..ppp..ppp..",
];
const PAL_MINER = {
  Y: "#f2c94c",
  y: "#b98b2a",
  s: "#eab98d",
  e: "#1a1410",
  B: "#2f6fb0",
  b: "#1f4a7a",
  L: "#8fd4ff",
  p: "#4a3220",
};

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

function readAxisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") return input.axisX();
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & RIGHT ? 1 : 0) - (active & LEFT ? 1 : 0);
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") return input.axisY();
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & DOWN ? 1 : 0) - (active & UP ? 1 : 0);
}

function drawSprite(ctx, rows, palette, x, y) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      rect(ctx, x + c, y + r, 1, 1, col);
    }
  }
}

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let lives;
  let timeLeft;
  let message;
  let elapsed;
  let tiles;
  let water;
  let springs;
  let drains;
  let ore;
  let player;
  let particles;
  let bufferedDir;
  let bufferTimer;
  let aBuffer;
  let lock;
  let invuln;
  let hitFlash;
  let exitHint;
  let lastValvePulse;

  const idxOf = (x, y) => y * COLS + x;
  const inBounds = (x, y) => x >= 0 && x < COLS && y >= 0 && y < ROWS;
  const tileAt = (x, y) => (inBounds(x, y) ? tiles[y][x] : null);
  const isFloorTile = (t) => t === "." || t === "E";
  const walkableTarget = (x, y) => {
    const t = tileAt(x, y);
    return t !== null && (t === "." || t === "#" || t === "O" || t === "E");
  };

  const spawnBurst = (gx, gy, colors, count, power = 50) => {
    const px = gx * TILE_W + TILE_W / 2;
    const py = gy * TILE_H + OY + TILE_H / 2;
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.35 + rng.next() * 0.85);
      particles.push({
        x: px,
        y: py,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        life: 0.25 + rng.next() * 0.28,
        maxLife: 0.55,
        color: rng.pick(colors),
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 120) particles.splice(0, particles.length - 120);
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    lives = START_LIVES;
    timeLeft = TIME_LIMIT;
    message = "";
    elapsed = 0;
    bufferedDir = null;
    bufferTimer = 0;
    aBuffer = 0;
    lock = 0;
    invuln = 0;
    hitFlash = 0;
    exitHint = 0;
    lastValvePulse = 0;
    particles = [];
    ore = 0;
    tiles = MAP.map((row) => row.split(""));
    water = new Uint8Array(COLS * ROWS);
    springs = SPRINGS.map((s) => ({
      ...s,
      on: true,
      timer: s.timerOffset,
      recedeTimer: 0,
      floodDepth: 0,
      pulse: 0,
    }));
    drains = DRAIN_DEFS.map((d) => ({ ...d, timer: 0.5, flash: 0 }));
    player = {
      cx: START.x,
      cy: START.y,
      px: START.x,
      py: START.y,
      fromX: START.x,
      fromY: START.y,
      toX: START.x,
      toY: START.y,
      moving: false,
      t: 0,
      faceX: 1,
    };
  };

  // BFS depth field from a spring through open floor tiles. Dirt, ore, valves,
  // drains and the other spring's water all block the flow.
  const computeDistances = (src) => {
    const dist = new Int8Array(COLS * ROWS).fill(-1);
    const queue = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dy] of dirs) {
      const nx = src.x + dx;
      const ny = src.y + dy;
      if (!inBounds(nx, ny)) continue;
      const i = idxOf(nx, ny);
      if (!isFloorTile(tiles[ny][nx])) continue;
      if (water[i] !== 0 && water[i] !== src.id) continue;
      dist[i] = 1;
      queue.push(i);
    }
    let head = 0;
    while (head < queue.length) {
      const i = queue[head++];
      const d = dist[i];
      if (d >= WATER_RADIUS) continue;
      const x = i % COLS;
      const y = (i / COLS) | 0;
      for (const [dx, dy] of dirs) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = idxOf(nx, ny);
        if (dist[ni] !== -1) continue;
        if (!isFloorTile(tiles[ny][nx])) continue;
        if (water[ni] !== 0 && water[ni] !== src.id) continue;
        dist[ni] = d + 1;
        queue.push(ni);
      }
    }
    return dist;
  };

  const updateWater = (dt) => {
    for (const src of springs) {
      if (src.pulse > 0) src.pulse -= dt;
      if (src.on) {
        src.timer -= dt;
        if (src.timer <= 0) {
          src.timer += SPREAD_INTERVAL;
          src.floodDepth = Math.min(WATER_RADIUS, src.floodDepth + 1);
          const dist = computeDistances(src);
          for (let i = 0; i < dist.length; i++) {
            if (dist[i] > 0 && dist[i] <= src.floodDepth && water[i] === 0 && isFloorTile(tiles[(i / COLS) | 0][i % COLS])) {
              water[i] = src.id;
            }
          }
        }
      } else {
        src.recedeTimer -= dt;
        if (src.recedeTimer <= 0) {
          src.recedeTimer += RECEDE_INTERVAL;
          // Evaporate the farthest owned water tile first.
          let bestIdx = -1;
          let bestD = -1;
          for (let i = 0; i < water.length; i++) {
            if (water[i] !== src.id) continue;
            const x = i % COLS;
            const y = (i / COLS) | 0;
            const d = Math.abs(x - src.x) + Math.abs(y - src.y);
            if (d > bestD) {
              bestD = d;
              bestIdx = i;
            }
          }
          if (bestIdx >= 0) water[bestIdx] = 0;
        }
      }
    }
    // Drains swallow one adjacent water tile on a short timer.
    const drainDirs = [
      [0, -1],
      [-1, 0],
      [1, 0],
      [0, 1],
    ];
    for (const d of drains) {
      if (d.flash > 0) d.flash -= dt;
      d.timer -= dt;
      if (d.timer <= 0) {
        d.timer += DRAIN_INTERVAL;
        for (const [dx, dy] of drainDirs) {
          const nx = d.x + dx;
          const ny = d.y + dy;
          if (!inBounds(nx, ny)) continue;
          const ni = idxOf(nx, ny);
          if (water[ni] !== 0) {
            water[ni] = 0;
            d.flash = 0.4;
            break;
          }
        }
      }
    }
  };

  const hurtPlayer = () => {
    if (invuln > 0 || state !== "playing") return;
    lives -= 1;
    hitFlash = 0.45;
    bufferedDir = null;
    bufferTimer = 0;
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = "The flood swept the shaft.";
      return;
    }
    player.cx = START.x;
    player.cy = START.y;
    player.px = START.x;
    player.py = START.y;
    player.fromX = START.x;
    player.fromY = START.y;
    player.toX = START.x;
    player.toY = START.y;
    player.moving = false;
    player.t = 0;
    lock = 0.35;
    invuln = 1.6;
  };

  const hitDir = (input) => {
    if (isHit(input, UP)) return { x: 0, y: -1 };
    if (isHit(input, DOWN)) return { x: 0, y: 1 };
    if (isHit(input, LEFT)) return { x: -1, y: 0 };
    if (isHit(input, RIGHT)) return { x: 1, y: 0 };
    return null;
  };

  const heldDir = (input) => {
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    if (ax !== 0) return { x: Math.sign(ax), y: 0 };
    if (ay !== 0) return { x: 0, y: Math.sign(ay) };
    return null;
  };

  const tryStartMove = (dir) => {
    if (!dir) return false;
    const tx = player.cx + dir.x;
    const ty = player.cy + dir.y;
    if (!walkableTarget(tx, ty)) return false;
    player.fromX = player.cx;
    player.fromY = player.cy;
    player.toX = tx;
    player.toY = ty;
    player.moving = true;
    player.t = 0;
    if (dir.x !== 0) player.faceX = dir.x;
    return true;
  };

  const playerCell = () => {
    if (player.moving && player.t > 0.45) return { x: player.toX, y: player.toY };
    return { x: player.cx, y: player.cy };
  };

  const adjacentValve = () => {
    const cell = playerCell();
    for (const src of springs) {
      const d = Math.abs(cell.x - src.valve.x) + Math.abs(cell.y - src.valve.y);
      if (d === 1) return src;
    }
    return null;
  };

  const arrive = () => {
    player.cx = player.toX;
    player.cy = player.toY;
    player.px = player.cx;
    player.py = player.cy;
    player.moving = false;
    player.t = 0;
    const t = tiles[player.cy][player.cx];
    if (t === "#") {
      tiles[player.cy][player.cx] = ".";
      score += 2;
      spawnBurst(player.cx, player.cy, ["#7a5438", "#5b3d28", "#9c7148"], 5, 36);
    } else if (t === "O") {
      tiles[player.cy][player.cx] = ".";
      ore += 1;
      score += 100;
      spawnBurst(player.cx, player.cy, ["#ffe27a", "#ffd447", "#fff1a8"], 12, 62);
    } else if (t === "E") {
      if (ore >= ORE_TOTAL) {
        const bonus = 200 + Math.ceil(timeLeft) * 5;
        score += bonus;
        state = "won";
        message = "All ore hauled to the lift!";
      } else {
        exitHint = 1.2;
      }
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    timeLeft -= dt;
    if (invuln > 0) invuln -= dt;
    if (hitFlash > 0) hitFlash -= dt;
    if (exitHint > 0) exitHint -= dt;
    if (lock > 0) lock -= dt;

    updateWater(dt);

    // Buffer A presses so a valve can be toggled on arrival.
    if (isHit(input, A)) aBuffer = 0.18;
    if (aBuffer > 0) {
      aBuffer -= dt;
      const src = adjacentValve();
      if (src && lock <= 0) {
        src.on = !src.on;
        src.pulse = 0.35;
        lastValvePulse = elapsed;
        if (src.on) {
          src.floodDepth = 0;
          src.timer = 0.35;
        } else {
          src.recedeTimer = 0;
        }
        aBuffer = 0;
      }
    }

    // Buffer a tapped D-pad direction while stepping between tiles.
    if (player.moving) {
      if (bufferTimer > 0) bufferTimer -= dt;
      const hd = hitDir(input);
      if (hd) {
        bufferedDir = hd;
        bufferTimer = 0.16;
      }
    }

    if (lock <= 0) {
      if (player.moving) {
        player.t += dt / MOVE_TIME;
        if (player.t >= 1) {
          arrive();
          if (state !== "playing") return;
        } else {
          player.px = player.fromX + (player.toX - player.fromX) * player.t;
          player.py = player.fromY + (player.toY - player.fromY) * player.t;
        }
      }
      if (state === "playing" && !player.moving) {
        let dir = bufferedDir && bufferTimer > 0 ? bufferedDir : null;
        bufferedDir = null;
        bufferTimer = 0;
        if (!dir) dir = hitDir(input) || heldDir(input);
        if (dir) tryStartMove(dir);
      }
    }

    // Water contact check on the cell the miner currently occupies.
    if (state === "playing" && invuln <= 0) {
      const cell = playerCell();
      if (water[idxOf(cell.x, cell.y)] !== 0) {
        hurtPlayer();
        spawnBurst(cell.x, cell.y, ["#5fc7ff", "#2f9be0", "#bfeaff"], 10, 55);
      }
    }

    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 130 * dt;
    }
    particles = particles.filter((p) => p.life > 0);

    if (state === "playing" && timeLeft <= 0) {
      timeLeft = 0;
      state = "over";
      message = "The shift horn sounded - out of time.";
    }
  };

  const drawDirt = (ctx, c, r) => {
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    rect(ctx, x, y, TILE_W, TILE_H, "#5b3d28");
    rect(ctx, x, y, TILE_W, 2, "#7a5438");
    rect(ctx, x, y + TILE_H - 2, TILE_W, 2, "#432b1b");
    rect(ctx, x + TILE_W - 1, y, 1, TILE_H, "#4a3020");
    const h = (c * 17 + r * 31 + c * r * 3) % 11;
    rect(ctx, x + 3 + (h % 6), y + 5 + (h % 4), 2, 1, "#7a5438");
    rect(ctx, x + 11 - (h % 5), y + 10 + ((h * 3) % 4), 2, 2, "#4a3020");
    rect(ctx, x + 6 + ((h * 5) % 7), y + 12, 1, 1, "#9c7148");
  };

  const drawOre = (ctx, c, r) => {
    drawDirt(ctx, c, r);
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const glint = Math.floor(elapsed * 4 + c + r) % 2;
    rect(ctx, x + 5, y + 5, 10, 9, "#d4911f");
    rect(ctx, x + 6, y + 4, 4, 4, "#ffe27a");
    rect(ctx, x + 10, y + 6, 4, 6, "#ffd447");
    rect(ctx, x + 7, y + 8, 3, 4, "#fff1a8");
    rect(ctx, x + 11, y + 11, 2, 2, "#a86a16");
    if (glint) rect(ctx, x + 7, y + 5, 1, 1, "#ffffff");
    else rect(ctx, x + 11, y + 7, 1, 1, "#ffffff");
  };

  const drawFloor = (ctx, c, r) => {
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    rect(ctx, x, y, TILE_W, TILE_H, "#18130f");
    rect(ctx, x, y, TILE_W, 1, "#261d16");
    rect(ctx, x, y + TILE_H - 1, TILE_W, 1, "#100c09");
    // Brick cracks.
    const h = (c * 13 + r * 23) % 5;
    rect(ctx, x + 2 + h * 3, y + 8 + (h % 3), 5, 1, "#231a13");
    rect(ctx, x + 12 - h * 2, y + 4, 3, 1, "#231a13");
  };

  const drawWater = (ctx, c, r, owner) => {
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const bright = owner === 1 ? "#2f9be0" : "#2d86d6";
    const deep = owner === 1 ? "#1b5f9c" : "#1a548f";
    const wave = (c + r + Math.floor(elapsed * 3.5)) % 3;
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, deep);
    rect(ctx, x + 2, y + 2, TILE_W - 4, 4, bright);
    if (wave === 0) {
      rect(ctx, x + 4, y + 4, 5, 1, "#9fe4ff");
      rect(ctx, x + 11, y + 9, 4, 1, "#63c4f2");
      rect(ctx, x + 6, y + 13, 6, 1, "#63c4f2");
    } else if (wave === 1) {
      rect(ctx, x + 8, y + 4, 5, 1, "#9fe4ff");
      rect(ctx, x + 3, y + 9, 4, 1, "#63c4f2");
      rect(ctx, x + 10, y + 13, 4, 1, "#63c4f2");
    } else {
      rect(ctx, x + 3, y + 4, 4, 1, "#9fe4ff");
      rect(ctx, x + 9, y + 9, 6, 1, "#63c4f2");
      rect(ctx, x + 4, y + 13, 5, 1, "#63c4f2");
    }
  };

  const drawSpring = (ctx, src, c, r) => {
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    rect(ctx, x, y, TILE_W, TILE_H, "#2a2622");
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, "#3d3932");
    rect(ctx, x + 3, y + 3, TILE_W - 6, TILE_H - 6, "#0f2233");
    const flow = src.on ? Math.floor(elapsed * 6 + src.id) % 2 : 0;
    rect(ctx, x + 4, y + 4, TILE_W - 8, TILE_H - 8, src.on ? "#2f9be0" : "#27465c");
    if (src.on) {
      rect(ctx, x + 5 + flow * 4, y + 7, 4, 1, "#aeeaff");
      rect(ctx, x + 11 - flow * 3, y + 11, 3, 1, "#7bd2ff");
      rect(ctx, x + 8, y + 5, 2, 5, "#8fdcff");
    } else {
      rect(ctx, x + 7, y + 8, 6, 2, "#3a5f78");
    }
  };

  const drawValve = (ctx, src, c, r) => {
    const cx = c * TILE_W + TILE_W / 2;
    const cy = OY + r * TILE_H + TILE_H / 2;
    rect(ctx, cx - 7, cy - 7, 14, 14, "#221d1a");
    const ring = src.on ? "#58c27a" : "#b85a4e";
    const hi = src.on ? "#a6f0b8" : "#f0a69c";
    const pulse = src.pulse > 0 && Math.floor(src.pulse * 20) % 2 === 0;
    rect(ctx, cx - 6, cy - 6, 12, 12, pulse ? hi : ring);
    rect(ctx, cx - 4, cy - 4, 8, 8, "#241e1b");
    // Spokes and hub.
    rect(ctx, cx - 5, cy - 1, 3, 2, hi);
    rect(ctx, cx + 2, cy - 1, 3, 2, hi);
    rect(ctx, cx - 1, cy - 5, 2, 3, hi);
    rect(ctx, cx - 1, cy + 2, 2, 3, hi);
    rect(ctx, cx - 2, cy - 2, 4, 4, "#f2d16b");
  };

  const drawDrain = (ctx, c, r) => {
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    let wet = false;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = c + dx;
      const ny = r + dy;
      if (inBounds(nx, ny) && water[idxOf(nx, ny)] !== 0) wet = true;
    }
    const drain = drains.find((d) => d.x === c && d.y === r);
    if (drain && drain.flash > 0) wet = true;
    rect(ctx, x, y, TILE_W, TILE_H, "#252a31");
    rect(ctx, x + 1, y + 1, TILE_W - 2, TILE_H - 2, "#12161b");
    rect(ctx, x + 2, y + 2, TILE_W - 4, TILE_H - 4, wet ? "#1d3f59" : "#0c0f13");
    for (let i = 0; i < 4; i++) {
      rect(ctx, x + 3, y + 4 + i * 3, TILE_W - 6, 1, "#7d8794");
    }
    rect(ctx, x + 3, y + 3, 1, TILE_H - 6, "#5a6470");
    rect(ctx, x + TILE_W - 4, y + 3, 1, TILE_H - 6, "#5a6470");
    if (wet) {
      const bub = Math.floor(elapsed * 5) % 2;
      rect(ctx, x + 6 + bub * 4, y + 6, 2, 2, "#8fe3ff");
      rect(ctx, x + 12 - bub * 3, y + 11, 2, 1, "#63c4f2");
    }
  };

  const drawExit = (ctx, c, r) => {
    const x = c * TILE_W;
    const y = OY + r * TILE_H;
    const ready = ore >= ORE_TOTAL;
    const pulse = ready && Math.floor(elapsed * 5) % 2 === 0;
    rect(ctx, x, y, TILE_W, TILE_H, "#1b1510");
    rect(ctx, x + 2, y + 1, TILE_W - 4, TILE_H - 2, ready ? "#5fd38a" : "#c9963f");
    rect(ctx, x + 4, y + 3, TILE_W - 8, TILE_H - 5, pulse ? "#0d1a14" : "#102019");
    rect(ctx, x + 5, y + 5, TILE_W - 10, 2, ready ? "#a6f0b8" : "#e8c27a");
    rect(ctx, x + 5, y + 9, TILE_W - 10, 2, ready ? "#a6f0b8" : "#e8c27a");
    rect(ctx, x + 5, y + 13, TILE_W - 10, 2, ready ? "#3eae6a" : "#9c7130");
    rect(ctx, x + 9, y + 2, 2, TILE_H - 4, ready ? "#d6ffe2" : "#5a3d1c");
  };

  const render = (ctx) => {
    clear(ctx, "#0e0b09");
    rect(ctx, 0, OY, W, ROWS * TILE_H, "#15100c");

    // Floor tiles first, then dirt/ore/special fixtures.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = tiles[r][c];
        if (t === "#") drawDirt(ctx, c, r);
        else if (t === "O") drawOre(ctx, c, r);
        else if (t === "E") drawExit(ctx, c, r);
        else if (t === "S") drawSpring(ctx, springs.find((s) => s.x === c && s.y === r) || springs[0], c, r);
        else if (t === "V") drawValve(ctx, springs.find((s) => s.valve.x === c && s.valve.y === r) || springs[0], c, r);
        else if (t === "D") drawDrain(ctx, c, r);
        else drawFloor(ctx, c, r);
      }
    }

    // Water overlay on flooded floor cells.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const w = water[idxOf(c, r)];
        if (w !== 0 && isFloorTile(tiles[r][c])) drawWater(ctx, c, r, w);
      }
    }

    // Particles under the miner.
    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }

    // Miner.
    const blink = invuln > 0 && Math.floor(invuln * 18) % 2 === 0;
    if (!blink) {
      const sx = Math.round(player.px * TILE_W + TILE_W / 2);
      const bob = player.moving ? Math.round(Math.sin(player.t * Math.PI) * -2) : 0;
      const sy = Math.round(OY + player.py * TILE_H + TILE_H / 2) + bob;
      rect(ctx, sx - 5, sy + 7, 10, 2, "rgba(0,0,0,0.35)");
      drawSprite(ctx, SPR_MINER, PAL_MINER, sx - 6 - (player.faceX < 0 ? 1 : 0), sy - 8);
      // Headlamp glint.
      rect(ctx, sx - 1 + player.faceX, sy - 5, 2, 2, "#fff6c2");
    }

    // Small "A" badge above a valve the miner can reach.
    const near = adjacentValve();
    if (near && state === "playing") {
      const bx = near.valve.x * TILE_W + TILE_W - 10;
      const by = OY + near.valve.y * TILE_H + TILE_H - 10 + (Math.floor(elapsed * 4) % 2);
      rect(ctx, bx, by, 10, 10, "#ffe27a");
      rect(ctx, bx + 1, by + 1, 8, 8, "#2a2214");
      text(ctx, "A", bx + 5, by + 1, { color: "#ffe27a", size: 8, align: "center" });
    }

    // Exit hint when stepping onto the lift without all ore.
    if (exitHint > 0 && state === "playing") {
      const msg = `NEED ${ORE_TOTAL - ore} MORE ORE`;
      rect(ctx, W / 2 - 48, 108, 96, 16, "rgba(10,8,6,0.85)");
      rect(ctx, W / 2 - 48, 108, 96, 1, "#ffd447");
      text(ctx, msg, W / 2, 112, {
        color: "#ffd447",
        size: 8,
        align: "center",
      });
    }

    // Damage flash frame.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, OY, W, 2, "#ff8a6b");
      rect(ctx, 0, H - 3, W, 2, "#ff8a6b");
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#170f12");
    rect(ctx, 0, HUD_H - 2, W, 2, "#40262f");
    rect(ctx, 0, HUD_H - 1, W, 1, "#6b3e4e");
    text(ctx, `ORE ${ore}/${ORE_TOTAL}`, 6, 10, { color: "#ffd447", size: 8, align: "left" });
    text(ctx, `LIVES ${lives}`, 122, 10, { color: lives <= 1 ? "#ff9b7a" : "#e6dcc8", size: 8, align: "center" });
    // Life pips.
    for (let i = 0; i < START_LIVES; i++) {
      const on = i < lives;
      const px = 174 + i * 9;
      rect(ctx, px + 1, 5, 5, 1, on ? "#8fd4ff" : "#2c3038");
      rect(ctx, px, 6, 7, 3, on ? "#4aa8e0" : "#2c3038");
      rect(ctx, px + 2, 9, 3, 2, on ? "#2f79b0" : "#2c3038");
    }
    const urgent = timeLeft <= 12;
    text(ctx, `TIME ${Math.ceil(Math.max(0, timeLeft))}`, W - 6, 10, {
      color: urgent ? "#ff8a6b" : "#bfeaff",
      size: 8,
      align: "right",
    });
    if (lastValvePulse > 0 && elapsed - lastValvePulse < 0.6) {
      // Brief confirmation where the valve sits.
      const src = springs.find((s) => elapsed - lastValvePulse < 0.6 && s.pulse > 0);
      if (src) {
        const label = src.on ? "FLOW ON" : "FLOW OFF";
        const lx = Math.max(34, Math.min(W - 34, src.valve.x * TILE_W + TILE_W / 2));
        const boxY = Math.min(H - 16, OY + src.valve.y * TILE_H + TILE_H + 1);
        rect(ctx, lx - 30, boxY, 60, 12, "rgba(12,10,8,0.85)");
        text(ctx, label, lx, boxY + 2, {
          color: src.on ? "#8fe3ff" : "#ffb08a",
          size: 8,
          align: "center",
        });
      }
    }

    // Bottom trim.
    rect(ctx, 0, OY + ROWS * TILE_H, W, H - (OY + ROWS * TILE_H), "#281a13");
  };

  const getState = () => ({
    state,
    score,
    lives,
    time: Math.max(0, Math.round(timeLeft * 10) / 10),
    label: `ORE ${ore}/${ORE_TOTAL}  TIME ${Math.ceil(Math.max(0, timeLeft))}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
