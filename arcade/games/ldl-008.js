// LDL-008 Lantern Labyrinth
// Light all five beacons while shadows hunt the halls. Each beacon opens a
// shortcut gate. A Flare scatters and stuns nearby shadows.
// Controls: D-pad move, A Flare.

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

const MAP = [
  "###################",
  "#.....#...........#",
  "#####.#.###.#####.#",
  "#.............#...#",
  "#.#############.#.#",
  "#.#.......#.......#",
  "#.#.#####.#.#####.#",
  "#.......#...#...#.#",
  "#.#####.###.#.###.#",
  "#.#...#.......#...#",
  "#.#.#.###.#.#.#.###",
  "#...#.....#.#.....#",
  "###################",
];
const COLS = 19;
const ROWS = 13;
const TILE = 16;
const OX = Math.floor((W - COLS * TILE) / 2); // 8
const OY = 16;

const PLAYER_SPEED = 80;
const PLAYER_RADIUS = 4.5;
const START_TILE = [1, 11];
const START_LIVES = 3;
const FLARE_COOLDOWN = 4.0;
const FLARE_RADIUS = 106;
const FLARE_STUN = 2.7;
const FLARE_FX_TIME = 0.42;
const INVULN_TIME = 1.6;

const BEACON_TILES = [
  [1, 1],
  [16, 1],
  [6, 5],
  [4, 9],
  [14, 11],
];

const GATE_TILES = [
  [6, 1],
  [14, 3],
  [10, 5],
  [8, 7],
  [14, 10],
];

const SHADOW_SPAWNS = [
  [17, 1],
  [16, 11],
  [9, 5],
];

const SHADOW_PATROLS = [
  [
    [1, 1],
    [16, 1],
    [14, 7],
    [1, 11],
  ],
  [
    [16, 11],
    [14, 11],
    [4, 9],
    [1, 11],
  ],
  [
    [6, 5],
    [9, 9],
    [14, 7],
    [16, 1],
  ],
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

const tileCenterX = (c) => OX + c * TILE + TILE / 2;
const tileCenterY = (r) => OY + r * TILE + TILE / 2;

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let lives;
  let elapsed;
  let message;
  let litCount;
  let beacons;
  let gates;
  let player;
  let invuln;
  let flareCd;
  let flareFx;
  let flareFxX;
  let flareFxY;
  let shadows;
  let respawnFlash;
  let gateFlash;

  const isWall = (c, r) => {
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return true;
    for (const g of gates) {
      if (g.c === c && g.r === r) return !g.open;
    }
    return MAP[r][c] === "#";
  };

  const blockedAt = (x, y, radius = PLAYER_RADIUS) => {
    const minC = Math.floor((x - radius - OX) / TILE);
    const maxC = Math.floor((x + radius - OX) / TILE);
    const minR = Math.floor((y - radius - OY) / TILE);
    const maxR = Math.floor((y + radius - OY) / TILE);
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (isWall(c, r)) return true;
      }
    }
    return false;
  };

  const makeShadow = (i) => {
    const [c, r] = SHADOW_SPAWNS[i];
    return {
      index: i,
      x: tileCenterX(c),
      y: tileCenterY(r),
      tileC: c,
      tileR: r,
      path: [],
      moving: null,
      stun: 0,
      repath: 0,
      wp: 0,
      patrol: SHADOW_PATROLS[i],
    };
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    message = "";
    litCount = 0;
    beacons = BEACON_TILES.map(([c, r], i) => ({
      c,
      r,
      x: tileCenterX(c),
      y: tileCenterY(r),
      lit: false,
      gateIndex: i,
      pulse: 0,
    }));
    gates = GATE_TILES.map(([c, r], i) => ({
      c,
      r,
      x: tileCenterX(c),
      y: tileCenterY(r),
      open: false,
      index: i,
      flash: 0,
    }));
    player = {
      x: tileCenterX(START_TILE[0]),
      y: tileCenterY(START_TILE[1]),
      facingX: 0,
      facingY: 1,
    };
    invuln = 0;
    flareCd = 0;
    flareFx = 0;
    flareFxX = 0;
    flareFxY = 0;
    gateFlash = 0;
    respawnFlash = 0.2;
    shadows = SHADOW_SPAWNS.map((_, i) => makeShadow(i));
  };

  const bfsPath = (sc, sr, tc, tr) => {
    if (sc === tc && sr === tr) return [];
    const prev = new Map();
    const startKey = sr * COLS + sc;
    const targetKey = tr * COLS + tc;
    const queue = [[sc, sr]];
    let head = 0;
    prev.set(startKey, -1);
    let found = false;
    const dirs = [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ];
    while (head < queue.length) {
      const [c, r] = queue[head++];
      const key = r * COLS + c;
      if (key === targetKey) {
        found = true;
        break;
      }
      for (const [dc, dr] of dirs) {
        const nc = c + dc;
        const nr = r + dr;
        if (isWall(nc, nr)) continue;
        const nk = nr * COLS + nc;
        if (prev.has(nk)) continue;
        prev.set(nk, key);
        queue.push([nc, nr]);
      }
    }
    if (!found) return [];
    const out = [];
    let key = targetKey;
    const start = startKey;
    while (key !== start && key !== -1) {
      const c = key % COLS;
      const r = Math.floor(key / COLS);
      out.push([c, r]);
      key = prev.get(key);
    }
    out.reverse();
    return out;
  };

  const chooseShadowTarget = (s) => {
    const pTileC = Math.floor((player.x - OX) / TILE);
    const pTileR = Math.floor((player.y - OY) / TILE);
    const dist = Math.hypot(pTileC - s.tileC, pTileR - s.tileR);
    if (dist <= (litCount >= 3 ? 6.5 : 5.5)) {
      return [pTileC, pTileR];
    }
    const wp = s.patrol[s.wp % s.patrol.length];
    if (wp[0] === s.tileC && wp[1] === s.tileR) {
      s.wp = (s.wp + 1) % s.patrol.length;
    }
    const nextWp = s.patrol[s.wp % s.patrol.length];
    return [nextWp[0], nextWp[1]];
  };

  const recomputeShadowPath = (s) => {
    const [tc, tr] = chooseShadowTarget(s);
    s.path = bfsPath(s.tileC, s.tileR, tc, tr);
    s.repath = 0.3;
  };

  const resetShadows = () => {
    for (let i = 0; i < shadows.length; i++) shadows[i] = makeShadow(i);
  };

  const loseLife = () => {
    lives -= 1;
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = "The shadows claimed your lantern.";
      return;
    }
    player.x = tileCenterX(START_TILE[0]);
    player.y = tileCenterY(START_TILE[1]);
    player.facingX = 0;
    player.facingY = 1;
    invuln = INVULN_TIME;
    respawnFlash = 0.3;
    resetShadows();
  };

  const igniteBeacon = (b) => {
    b.lit = true;
    b.pulse = 0.5;
    litCount += 1;
    score += 100;
    const gate = gates[b.gateIndex];
    if (gate && !gate.open) {
      gate.open = true;
      gate.flash = 0.6;
      gateFlash = 0.25;
    }
    if (litCount >= beacons.length) {
      state = "won";
      message = "Every beacon burns bright!";
    }
  };

  const tryFlare = () => {
    if (flareCd > 0) return;
    flareCd = FLARE_COOLDOWN;
    flareFx = FLARE_FX_TIME;
    flareFxX = player.x;
    flareFxY = player.y;
    for (const s of shadows) {
      const dx = s.x - player.x;
      const dy = s.y - player.y;
      const d = Math.hypot(dx, dy);
      if (d <= FLARE_RADIUS) {
        s.stun = FLARE_STUN;
        // Scatter slightly away from the flash where walkable.
        const dist = d || 1;
        const kx = s.x + (dx / dist) * 12;
        const ky = s.y + (dy / dist) * 12;
        if (!blockedAt(kx, ky, 5)) {
          s.x = kx;
          s.y = ky;
          s.moving = null;
          s.tileC = Math.floor((s.x - OX) / TILE);
          s.tileR = Math.floor((s.y - OY) / TILE);
          // Snap scatter destination to a tile center for clean pathing.
          const cc = Math.floor((s.x - OX) / TILE);
          const rr = Math.floor((s.y - OY) / TILE);
          if (!isWall(cc, rr)) {
            s.tileC = cc;
            s.tileR = rr;
            s.x = tileCenterX(cc);
            s.y = tileCenterY(rr);
          }
          s.path = [];
        }
      }
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    if (invuln > 0) invuln -= dt;
    if (respawnFlash > 0) respawnFlash -= dt;
    if (gateFlash > 0) gateFlash -= dt;
    for (const b of beacons) if (b.pulse > 0) b.pulse -= dt;
    for (const g of gates) if (g.flash > 0) g.flash -= dt;
    if (flareCd > 0) flareCd = Math.max(0, flareCd - dt);
    if (flareFx > 0) flareFx -= dt;

    // Flare action is immediate and responsive.
    if (isHit(input, A) || (isDown(input, A) && flareCd <= 0)) {
      tryFlare();
    }

    // Player movement with axis-separated wall sliding.
    const ax = axisX(input);
    const ay = axisY(input);
    if (ax !== 0) {
      player.facingX = ax;
      player.facingY = 0;
      const nx = player.x + ax * PLAYER_SPEED * dt;
      if (!blockedAt(nx, player.y)) player.x = nx;
    }
    if (ay !== 0) {
      player.facingY = ay;
      player.facingX = 0;
      const ny = player.y + ay * PLAYER_SPEED * dt;
      if (!blockedAt(player.x, ny)) player.y = ny;
    }

    // Beacon touch.
    for (const b of beacons) {
      if (b.lit) continue;
      if (Math.hypot(player.x - b.x, player.y - b.y) <= 11) {
        igniteBeacon(b);
        if (state !== "playing") return;
      }
    }

    // Shadows.
    for (const s of shadows) {
      if (s.stun > 0) {
        s.stun -= dt;
        s.moving = null;
        s.path = [];
        continue;
      }
      if (s.repath > 0) s.repath -= dt;
      let budget = (Math.hypot(player.x - s.x, player.y - s.y) <= 116 ? 37 : 26) * dt;
      budget += litCount * 1.2 * dt;
      let guard = 0;
      while (budget > 0 && guard < 3) {
        guard++;
        if (!s.moving) {
          if (s.path.length === 0 || s.repath <= 0) recomputeShadowPath(s);
          if (s.path.length === 0) break;
          const [nc, nr] = s.path.shift();
          s.moving = { c: nc, r: nr };
          s.fromX = s.x;
          s.fromY = s.y;
        }
        const tx = tileCenterX(s.moving.c);
        const ty = tileCenterY(s.moving.r);
        const dx = tx - s.x;
        const dy = ty - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= budget + 0.0001) {
          s.x = tx;
          s.y = ty;
          s.tileC = s.moving.c;
          s.tileR = s.moving.r;
          s.moving = null;
          budget -= dist;
        } else {
          s.x += (dx / dist) * budget;
          s.y += (dy / dist) * budget;
          budget = 0;
        }
      }
      // If idle at a tile center with no path, recompute next frame.
      if (!s.moving && s.path.length === 0) recomputeShadowPath(s);
    }

    // Shadow collision.
    if (invuln <= 0) {
      for (const s of shadows) {
        if (s.stun > 0) continue;
        if (Math.hypot(player.x - s.x, player.y - s.y) <= 10.5) {
          loseLife();
          break;
        }
      }
    }
  };

  const drawGlow = (ctx, x, y, r, color) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawHeart = (ctx, x, y, full) => {
    const c = full ? "#ffcf6a" : "#3a3144";
    rect(ctx, x + 1, y, 5, 1, c);
    rect(ctx, x, y + 1, 7, 2, c);
    rect(ctx, x, y + 3, 7, 1, c);
    rect(ctx, x + 1, y + 4, 5, 1, c);
    rect(ctx, x + 2, y + 5, 3, 1, c);
    rect(ctx, x + 3, y + 6, 1, 1, c);
  };

  const render = (ctx) => {
    clear(ctx, "#0a0d1a");

    // Maze floor + walls.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = OX + c * TILE;
        const y = OY + r * TILE;
        const ch = MAP[r][c];
        if (ch === "#") {
          const border = r === 0 || c === 0 || r === ROWS - 1 || c === COLS - 1;
          rect(ctx, x, y, TILE, TILE, border ? "#1c2138" : "#252b47");
          rect(ctx, x + 1, y + 1, TILE - 2, TILE - 3, border ? "#262c4a" : "#323a60");
          rect(ctx, x + 1, y + 1, TILE - 2, 2, border ? "#3a4468" : "#485587");
          rect(ctx, x + 1, y + TILE - 4, TILE - 2, 2, "#161a2f");
          const hash = (c * 7 + r * 13) % 5;
          if (hash === 0) rect(ctx, x + 4, y + 8, 6, 1, "#1b2038");
          else if (hash === 1) rect(ctx, x + 10, y + 5, 1, 5, "#1b2038");
          else if (hash === 2) rect(ctx, x + 5, y + 6, 2, 2, "#3d4a75");
        } else {
          const base = (c + r) % 2 === 0 ? "#12182c" : "#151c33";
          rect(ctx, x, y, TILE, TILE, base);
          const speck = (c * 11 + r * 17) % 6;
          if (speck === 0) rect(ctx, x + 4, y + 11, 1, 1, "#1f2947");
          else if (speck === 1) rect(ctx, x + 11, y + 4, 2, 1, "#1c2540");
        }
      }
    }
    // Soft edge around maze.
    rect(ctx, OX - 2, OY - 1, COLS * TILE + 4, 1, "#2d3558");
    rect(ctx, OX + COLS * TILE, OY, 2, ROWS * TILE, "#13182b");
    rect(ctx, OX - 2, OY + ROWS * TILE, COLS * TILE + 4, 1, "#2d3558");

    // Gates.
    for (const g of gates) {
      const x = g.x;
      const y = g.y;
      if (g.open) {
        const glow = g.flash > 0 ? "#9ff2ff" : "#3d5870";
        rect(ctx, x - 7, y - 7, 14, 14, "#101627");
        rect(ctx, x - 7, y - 7, 14, 2, glow);
        rect(ctx, x - 7, y + 5, 14, 2, glow);
        rect(ctx, x - 7, y - 7, 2, 14, glow);
        rect(ctx, x + 5, y - 7, 2, 14, glow);
        if (g.flash > 0) {
          rect(ctx, x - 5, y - 5, 10, 10, "rgba(120,240,255,0.25)");
        }
      } else {
        rect(ctx, x - 7, y - 7, 14, 14, "#1b1a26");
        rect(ctx, x - 7, y - 7, 14, 2, "#5b4a3a");
        rect(ctx, x - 7, y + 5, 14, 2, "#5b4a3a");
        // Locked bars.
        for (let i = -1; i <= 1; i++) {
          rect(ctx, x + i * 4 - 1, y - 7, 2, 14, "#c28845");
          rect(ctx, x + i * 4 - 1, y - 7, 2, 2, "#ffd48a");
        }
        rect(ctx, x - 3, y - 2, 6, 4, "#7a4d28");
        rect(ctx, x - 1, y - 1, 2, 2, "#ffd48a");
      }
    }

    // Beacons.
    for (const b of beacons) {
      const x = b.x;
      const y = b.y;
      const bob = b.lit ? Math.round(Math.sin(elapsed * 4 + b.c) * 1) : 0;
      // Pedestal.
      rect(ctx, x - 6, y + 6, 12, 3, "#302b48");
      rect(ctx, x - 4, y + 4, 8, 2, "#49416b");
      if (b.lit) {
        drawGlow(ctx, x, y - 1, 15 + Math.sin(elapsed * 5 + b.r) * 1.5, "rgba(255,200,90,0.16)");
        drawGlow(ctx, x, y - 1, 9, "rgba(255,220,120,0.28)");
        rect(ctx, x - 4, y - 5 + bob, 8, 9, "#3a2c20");
        rect(ctx, x - 3, y - 6 + bob, 6, 10, "#ffd267");
        rect(ctx, x - 2, y - 4 + bob, 4, 5, "#fff3b0");
        rect(ctx, x - 3, y - 7 + bob, 6, 1, "#8f5d2c");
        rect(ctx, x - 1, y - 8 + bob, 2, 1, "#ffd267");
      } else {
        rect(ctx, x - 4, y - 4, 8, 8, "#2a2940");
        rect(ctx, x - 3, y - 5, 6, 9, "#55507a");
        rect(ctx, x - 2, y - 3, 4, 4, "#2f3554");
        rect(ctx, x - 1, y - 2, 2, 2, "#7b6a9a");
        rect(ctx, x - 3, y - 6, 6, 1, "#77709c");
      }
    }

    // Flare ring.
    if (flareFx > 0) {
      const t = 1 - flareFx / FLARE_FX_TIME;
      const rad = 10 + (FLARE_RADIUS - 10) * t;
      ctx.save();
      ctx.strokeStyle = `rgba(255,224,140,${0.7 * (1 - t * 0.6)})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(flareFxX, flareFxY, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(255,255,220,${0.45 * (1 - t)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(flareFxX, flareFxY, rad * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Shadows.
    for (const s of shadows) {
      const bob = Math.round(Math.sin(elapsed * 5 + s.index * 2.1) * 1);
      const sx = Math.round(s.x);
      const sy = Math.round(s.y) + bob;
      if (s.stun > 0) {
        // Dazed, dimmer shadow with orbiting sparks.
        drawGlow(ctx, sx, sy, 13, "rgba(120,150,220,0.16)");
        rect(ctx, sx - 6, sy - 2, 12, 8, "#241f3c");
        rect(ctx, sx - 5, sy - 5, 10, 4, "#2f2a50");
        rect(ctx, sx - 7, sy + 6, 4, 2, "#1a1730");
        rect(ctx, sx + 3, sy + 6, 4, 2, "#1a1730");
        rect(ctx, sx - 3, sy - 2, 2, 1, "#8fe8ff");
        rect(ctx, sx + 1, sy - 2, 2, 1, "#8fe8ff");
        for (let k = 0; k < 3; k++) {
          const ang = elapsed * 6 + k * 2.1 + s.index;
          const px = sx + Math.round(Math.cos(ang) * 9);
          const py = sy - 9 + Math.round(Math.sin(ang) * 3);
          rect(ctx, px, py, 2, 2, "#ffe27a");
        }
      } else {
        drawGlow(ctx, sx, sy, 12, "rgba(120,60,180,0.22)");
        // Wispy cloak body.
        rect(ctx, sx - 5, sy - 5, 10, 9, "#120d22");
        rect(ctx, sx - 6, sy - 3, 12, 5, "#221743");
        rect(ctx, sx - 7, sy + 1, 3, 5, "#120d22");
        rect(ctx, sx + 4, sy + 1, 3, 5, "#120d22");
        rect(ctx, sx - 3, sy + 4, 2, 3, "#1a1233");
        rect(ctx, sx + 2, sy + 4, 2, 3, "#1a1233");
        rect(ctx, sx - 4, sy - 6, 8, 2, "#4b3485");
        // Eyes.
        const look = player.x < s.x ? -1 : 1;
        rect(ctx, sx - 4, sy - 3, 3, 2, "#c8b4ff");
        rect(ctx, sx + 1, sy - 3, 3, 2, "#c8b4ff");
        rect(ctx, sx - 3 + (look > 0 ? 1 : 0), sy - 3, 1, 2, "#1a0f30");
        rect(ctx, sx + 2 + (look > 0 ? 1 : 0), sy - 3, 1, 2, "#1a0f30");
      }
    }

    // Player lantern bearer.
    if (!(invuln > 0 && Math.floor(invuln * 22) % 2 === 0)) {
      const px = Math.round(player.x);
      const py = Math.round(player.y);
      rect(ctx, px - 5, py + 6, 10, 2, "rgba(0,0,0,0.28)");
      // Cloak / body.
      rect(ctx, px - 4, py - 1, 8, 7, "#3a5c9a");
      rect(ctx, px - 3, py - 3, 6, 3, "#4b74bd");
      rect(ctx, px - 4, py + 3, 8, 3, "#2a4374");
      // Head.
      rect(ctx, px - 3, py - 7, 6, 5, "#f0d1a8");
      rect(ctx, px - 4, py - 9, 8, 3, "#365692");
      rect(ctx, px - 5, py - 7, 2, 4, "#365692");
      rect(ctx, px + 3, py - 7, 2, 4, "#365692");
      // Eyes toward facing.
      const fx = player.facingX || 0;
      rect(ctx, px - 2 + (fx > 0 ? 1 : 0), py - 4, 1, 1, "#1a2233");
      rect(ctx, px + 1 + (fx > 0 ? 1 : 0), py - 4, 1, 1, "#1a2233");
      // Lantern held out.
      const side = fx < 0 ? -1 : 1;
      const lx = px + side * 6;
      const ly = py - 1;
      rect(ctx, lx - 1, ly - 4, 1, 3, "#7a6a55");
      rect(ctx, lx - 2, ly - 1, 4, 5, "#3a2c20");
      rect(ctx, lx - 1, ly, 2, 3, "#ffd56b");
      rect(ctx, lx - 1, ly, 2, 1, "#fff3c0");
      drawGlow(ctx, lx, ly + 1, 8, "rgba(255,214,110,0.25)");
      // Respawn pulse.
      if (respawnFlash > 0) {
        const rr = 8 + (1 - respawnFlash / 0.3) * 16;
        ctx.save();
        ctx.strokeStyle = `rgba(160,230,255,${respawnFlash / 0.3})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px, py, rr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Top HUD.
    rect(ctx, 0, 0, W, 16, "#0c1020");
    rect(ctx, 0, 15, W, 1, "#303a66");
    text(ctx, `SCORE ${score}`, 6, 4, { color: "#f2e6c8", size: 8, align: "left" });
    text(ctx, `BEACONS ${litCount}/5`, W / 2, 4, { color: "#ffd67a", size: 8, align: "center" });
    text(ctx, `TIME ${Math.floor(elapsed)}`, W - 6, 4, { color: "#9fb4d8", size: 8, align: "right" });

    // Bottom strip: flare meter + lives + gate note.
    rect(ctx, 0, 224, W, 16, "#0c1020");
    rect(ctx, 0, 224, W, 1, "#303a66");
    text(ctx, "FLARE", 8, 228, { color: "#9fb4d8", size: 8, align: "left" });
    const ready = flareCd <= 0;
    rect(ctx, 48, 228, 92, 8, "#1e2640");
    rect(ctx, 49, 229, 90, 6, "#11182b");
    const ratio = ready ? 1 : 1 - flareCd / FLARE_COOLDOWN;
    const fillW = Math.round(90 * Math.max(0, Math.min(1, ratio)));
    if (fillW > 0) {
      const pulse = ready && Math.floor(elapsed * 5) % 2 === 0;
      rect(ctx, 49, 229, fillW, 6, ready ? (pulse ? "#9ff2ff" : "#6bd3e8") : "#3a7a96");
      rect(ctx, 49, 229, fillW, 2, ready ? "#e0ffff" : "#5a9ab5");
    }
    if (ready) {
      text(ctx, "READY", 150, 228, { color: "#9ff2ff", size: 8, align: "left" });
    } else {
      text(ctx, `${flareCd.toFixed(1)}s`, 150, 228, { color: "#6f86a8", size: 8, align: "left" });
    }
    for (let i = 0; i < START_LIVES; i++) {
      drawHeart(ctx, 274 + i * 10, 229, i < lives);
    }
    if (gateFlash > 0) {
      rect(ctx, 190, 226, 72, 12, "#2a5d74");
      text(ctx, "GATE OPEN", 226, 228, { color: "#c8fbff", size: 8, align: "center" });
    }
  };

  const getState = () => ({
    state,
    score,
    lives,
    time: Math.round(elapsed),
    label: `BEACONS ${litCount}/5`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
