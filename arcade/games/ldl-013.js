// LDL-013 Prism Hopper
// Hop across a floating 5x5 isometric mosaic. Each landing cycles the landed
// tile AND its four orthogonal neighbors through three colors. Restore the
// 2-color checkerboard target before the 36-move budget runs out.
//
// D-pad hop mapping (isometric; documented here and in the on-canvas legend):
//   UP    -> up-right    (c,   r-1)
//   RIGHT -> down-right  (c+1, r  )
//   DOWN  -> down-left   (c,   r+1)
//   LEFT  -> up-left     (c-1, r  )
// Only D-pad is used; taps are buffered while a hop is in the air.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 22;

const N = 5;
const TILE_COUNT = N * N;
const MOVE_BUDGET = 36;
const HOP_TIME = 0.13;

const HALF_W = 26;
const HALF_H = 14;
const SIDE = 7;
const ORIGIN_X = W / 2;
const ORIGIN_Y = 48;

// Palette index 0 and 1 are the two target colors; 2 is the "off" color.
const COLOR_DEFS = [
  { top: "#ff6b8a", side: "#b33e5c", dark: "#7d2740", light: "#ffc0cf" },
  { top: "#35d4c2", side: "#1b8f87", dark: "#12605c", light: "#a5f7ec" },
  { top: "#9a6bff", side: "#5d3ab8", dark: "#3f2585", light: "#d4beff" },
];

const SPR_HOPPER = [
  "....tt....",
  "...tTTt...",
  "..tTTTTt..",
  ".tTwwTTTt.",
  ".tTwTTTTt.",
  "tTTTeeTTTt",
  "tTTTeeTTTt",
  ".tTTTTTTt.",
  "..tttttt..",
  "..o....o..",
  ".oo....oo.",
];
const PAL_HOPPER = {
  t: "#124e59",
  T: "#37d6c4",
  w: "#e2fff9",
  e: "#1b1638",
  o: "#ffb347",
};

const DIRS = {
  up: { dc: 0, dr: -1, bit: UP },
  right: { dc: 1, dr: 0, bit: RIGHT },
  down: { dc: 0, dr: 1, bit: DOWN },
  left: { dc: -1, dr: 0, bit: LEFT },
};
const DIR_ORDER = ["up", "right", "down", "left"];

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  return !!((input.active ?? ((input.held || 0) | (input.pressed || 0))) & bit);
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

const targetColor = (c, r) => ((c + r) % 2 === 0 ? 0 : 1);
const tileIndex = (c, r) => r * N + c;
const centerOf = (c, r) => ({
  x: ORIGIN_X + (c - r) * HALF_W,
  y: ORIGIN_Y + (c + r) * HALF_H,
});

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let message;
  let elapsed;
  let colors;
  let player;
  let hop;
  let queuedDir;
  let movesLeft;
  let landTimer;
  let particles;
  let lastDir;
  let matched;
  let scrambleMoves;

  const fillDiamond = (ctx, cx, cy, hw, hh, colorLeft, colorRight = null) => {
    for (let dy = -hh; dy <= hh; dy++) {
      const t = 1 - Math.abs(dy) / hh;
      const w = Math.round(hw * t);
      if (w <= 0) continue;
      rect(ctx, cx - w, cy + dy, w * 2, 1, colorLeft);
      if (colorRight) rect(ctx, cx, cy + dy, w, 1, colorRight);
    }
  };

  const affectedCells = (c, r) => {
    const cells = [{ c, r }];
    if (c > 0) cells.push({ c: c - 1, r });
    if (c < N - 1) cells.push({ c: c + 1, r });
    if (r > 0) cells.push({ c, r: r - 1 });
    if (r < N - 1) cells.push({ c, r: r + 1 });
    return cells;
  };

  const applyCycle = (c, r) => {
    for (const cell of affectedCells(c, r)) {
      const i = tileIndex(cell.c, cell.r);
      colors[i] = (colors[i] + 1) % 3;
    }
  };

  const countMatched = () => {
    let n = 0;
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (colors[tileIndex(c, r)] === targetColor(c, r)) n += 1;
      }
    }
    return n;
  };

  // Scramble with a closed walk from the center tile, simplified in
  // gameplay: outbound, outbound, retrace. Landing operations are color
  // cycles (order 3), so replaying the same closed walk twice restores the
  // target. With 2-3 excursions the scramble is always solvable in 16-24
  // hops, comfortably inside the 36-move budget.
  const scramble = () => {
    let attempts = 0;
    do {
      colors = new Array(TILE_COUNT);
      for (let r = 0; r < N; r++) {
        for (let c = 0; c < N; c++) colors[tileIndex(c, r)] = targetColor(c, r);
      }
      scrambleMoves = 0;
      const excursions = rng.int(2, 3);
      for (let e = 0; e < excursions; e++) {
        let c = 2;
        let r = 2;
        const steps = [];
        for (let s = 0; s < 2; s++) {
          const opts = [];
          for (const name of DIR_ORDER) {
            const d = DIRS[name];
            const nc = c + d.dc;
            const nr = r + d.dr;
            if (nc >= 0 && nc < N && nr >= 0 && nr < N) opts.push({ dc: d.dc, dr: d.dr, nc, nr });
          }
          const chosen = rng.pick(opts);
          steps.push(chosen);
          c = chosen.nc;
          r = chosen.nr;
          applyCycle(c, r);
          scrambleMoves += 1;
        }
        // Retrace the two hops back to the center tile.
        for (let s = steps.length - 1; s >= 0; s--) {
          c = steps[s].nc - steps[s].dc;
          r = steps[s].nr - steps[s].dr;
          applyCycle(c, r);
          scrambleMoves += 1;
        }
      }
      attempts += 1;
    } while (countMatched() === TILE_COUNT && attempts < 12);
    if (countMatched() === TILE_COUNT) applyCycle(2, 2);
    matched = countMatched();
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    message = "";
    elapsed = 0;
    movesLeft = MOVE_BUDGET;
    landTimer = 0;
    queuedDir = null;
    lastDir = null;
    particles = [];
    player = { c: 2, r: 2 };
    hop = { active: false, fromC: 2, fromR: 2, toC: 2, toR: 2, t: 0 };
    scramble();
  };

  const spawnSpark = (c, r, colorIndex) => {
    const p = centerOf(c, r);
    const def = COLOR_DEFS[colorIndex];
    for (let i = 0; i < 2; i++) {
      const ang = -Math.PI / 2 + (rng.next() - 0.5) * 2.2;
      const spd = 22 + rng.next() * 30;
      particles.push({
        x: p.x + (rng.next() - 0.5) * 20,
        y: p.y + (rng.next() - 0.5) * 8,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.28 + rng.next() * 0.22,
        color: i === 0 ? def.light : def.top,
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 90) particles.splice(0, particles.length - 90);
  };

  const startHop = (dirName) => {
    const dir = DIRS[dirName];
    if (!dir || movesLeft <= 0) return false;
    const tc = player.c + dir.dc;
    const tr = player.r + dir.dr;
    if (tc < 0 || tc >= N || tr < 0 || tr >= N) return false; // no off-edge hops
    hop.active = true;
    hop.fromC = player.c;
    hop.fromR = player.r;
    hop.toC = tc;
    hop.toR = tr;
    hop.t = 0;
    movesLeft -= 1;
    lastDir = dirName;
    return true;
  };

  const landHop = () => {
    player.c = hop.toC;
    player.r = hop.toR;
    hop.active = false;
    hop.t = 0;
    landTimer = 0.08;

    let newlyMatched = 0;
    for (const cell of affectedCells(player.c, player.r)) {
      const i = tileIndex(cell.c, cell.r);
      const before = colors[i] === targetColor(cell.c, cell.r);
      colors[i] = (colors[i] + 1) % 3;
      const after = colors[i] === targetColor(cell.c, cell.r);
      if (!before && after) newlyMatched += 1;
      spawnSpark(cell.c, cell.r, colors[i]);
    }
    matched = countMatched();
    if (newlyMatched > 0) score += newlyMatched * 10;

    if (matched === TILE_COUNT) {
      const bonus = 50 + movesLeft * 20;
      score += bonus;
      state = "won";
      message = `Pattern restored with ${movesLeft} moves left!`;
    } else if (movesLeft <= 0) {
      state = "over";
      message = "Out of moves - the mosaic is still scrambled.";
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    if (landTimer > 0) landTimer -= dt;

    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 55 * dt;
    }
    particles = particles.filter((p) => p.life > 0);

    let pressedDir = null;
    for (const name of DIR_ORDER) {
      if (isHit(input, DIRS[name].bit)) {
        pressedDir = name;
        break;
      }
    }

    if (hop.active) {
      hop.t += dt / HOP_TIME;
      if (hop.t >= 1) landHop();
    }

    if (state !== "playing") return;

    if (hop.active) {
      if (pressedDir) queuedDir = pressedDir;
    } else {
      const want = pressedDir || queuedDir;
      queuedDir = null;
      if (want) startHop(want);
    }
  };

  const drawTile = (ctx, c, r) => {
    const { x, y } = centerOf(c, r);
    const col = colors[tileIndex(c, r)];
    const def = COLOR_DEFS[col];
    const ok = col === targetColor(c, r);
    const hw = HALF_W - 1;
    const hh = HALF_H - 1;

    // Prism sides (bottom diamond shifted down; front later tiles overdraw).
    fillDiamond(ctx, x, y + SIDE, hw, hh, def.side, def.dark);
    // Top face.
    fillDiamond(ctx, x, y, hw, hh, def.top);
    // Bevel highlight on the upper-left rim and shade on the lower-right rim.
    for (let i = 0; i <= 8; i++) {
      rect(ctx, x - hw + i, y - Math.round(i * (hh / hw)), 2, 1, def.light);
    }
    rect(ctx, x + 4, y + hh - 3, hw - 8, 1, def.side);
    rect(ctx, x - 3, y - 4, 3, 1, def.light);

    if (ok) {
      // Matched tile: soft white glint.
      const pulse = Math.floor(elapsed * 3 + c + r) % 2;
      rect(ctx, x - 1, y - 2, 2, 2, pulse ? "#fffbe6" : "#ffeeb0");
      rect(ctx, x - 3, y - 1, 1, 1, pulse ? "#ffeeb0" : "#fffbe6");
    } else {
      // Mismatched tile: dark diamond notch marks it as needing a change.
      rect(ctx, x - 2, y - 2, 4, 1, "#0c0e24");
      rect(ctx, x - 3, y - 1, 6, 2, "#0c0e24");
      rect(ctx, x - 2, y + 1, 4, 1, "#0c0e24");
      rect(ctx, x - 1, y - 1, 2, 2, def.light);
    }
  };

  const drawSelectedOutline = (ctx, c, r) => {
    const { x, y } = centerOf(c, r);
    const pulse = Math.floor(elapsed * 6) % 2 === 0;
    const col = pulse ? "#fff8cc" : "#ffd76b";
    const lx = x - HALF_W + 1;
    const rx = x + HALF_W - 1;
    const ty = y - HALF_H + 1;
    const by = y + HALF_H - 1;
    for (let i = 0; i <= HALF_W - 2; i++) {
      const yy = Math.round((i * (HALF_H - 2)) / (HALF_W - 2));
      for (let t = 0; t < 2; t++) {
        rect(ctx, lx + i, ty + (HALF_H - 2) - yy + t, 1, 1, col);
        rect(ctx, rx - i, ty + (HALF_H - 2) - yy + t, 1, 1, col);
        rect(ctx, lx + i, by - (HALF_H - 2) + yy - t, 1, 1, col);
        rect(ctx, rx - i, by - (HALF_H - 2) + yy - t, 1, 1, col);
      }
    }
    // Bright corner studs at the four diamond points.
    rect(ctx, x - 2, ty - 1, 4, 3, col);
    rect(ctx, x - 2, by - 1, 4, 3, col);
    rect(ctx, lx - 1, y - 1, 3, 3, col);
    rect(ctx, rx - 1, y - 1, 3, 3, col);
  };

  const drawMiniDiamond = (ctx, cx, cy, color) => {
    rect(ctx, cx - 1, cy - 2, 2, 1, color);
    rect(ctx, cx - 3, cy - 1, 6, 1, color);
    rect(ctx, cx - 4, cy, 8, 1, color);
    rect(ctx, cx - 3, cy + 1, 6, 1, color);
    rect(ctx, cx - 1, cy + 2, 2, 1, color);
  };

  const render = (ctx) => {
    clear(ctx, "#0a0a1f");

    // Sky bands.
    const bands = ["#0a0a1f", "#0d0c28", "#111031", "#15123a", "#1a1642"];
    for (let i = 0; i < bands.length; i++) {
      rect(ctx, 0, HUD_H + i * 18, W, 18, bands[i]);
    }
    rect(ctx, 0, HUD_H + bands.length * 18, W, H - HUD_H - bands.length * 18, "#1d1846");

    // Static twinkling star field.
    for (let i = 0; i < 46; i++) {
      const sx = (i * 67 + 13) % W;
      const sy = HUD_H + ((i * 41 + 7) % 160);
      const tw = (Math.floor(elapsed * 2 + i * 0.7) % 4) === 0;
      rect(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, i % 5 === 0 ? "#8fa8ff" : tw ? "#e8ecff" : "#5f6da8");
    }

    // Floating slab under the mosaic.
    const slabCy = ORIGIN_Y + 4 * HALF_H + 18;
    fillDiamond(ctx, ORIGIN_X, slabCy + 8, HALF_W * 5 + 4, HALF_H * 5 + 4, "#070818");
    fillDiamond(ctx, ORIGIN_X, slabCy, HALF_W * 5 + 4, HALF_H * 5 + 4, "#12153a", "#0b0d28");
    // Dangling crystal bits under the slab.
    for (let i = 0; i < 5; i++) {
      const dx = ORIGIN_X - 76 + i * 38;
      const len = 5 + ((i * 3) % 6);
      rect(ctx, dx, slabCy + 36 + (i % 2) * 8, 2, len, "#252a63");
      rect(ctx, dx, slabCy + 36 + (i % 2) * 8 + len, 2, 1, "#4b57a8");
    }

    // Tiles back-to-front by (c + r).
    for (let sum = 0; sum <= 8; sum++) {
      for (let c = 0; c < N; c++) {
        const r = sum - c;
        if (r < 0 || r >= N) continue;
        drawTile(ctx, c, r);
      }
    }

    // Highlight the tile the hopper is on (or hopping toward).
    const activeC = hop.active ? hop.toC : player.c;
    const activeR = hop.active ? hop.toR : player.r;
    drawSelectedOutline(ctx, activeC, activeR);

    // Particles behind the hopper.
    for (const p of particles) {
      const size = p.life < 0.12 ? 1 : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), size, size, p.color);
    }

    // Hopper position (interpolated screen arc while hopping).
    const from = centerOf(hop.active ? hop.fromC : player.c, hop.active ? hop.fromR : player.r);
    let hx = from.x;
    let hy = from.y;
    let lift = 0;
    if (hop.active) {
      const to = centerOf(hop.toC, hop.toR);
      const t = Math.min(1, hop.t);
      hx = from.x + (to.x - from.x) * t;
      hy = from.y + (to.y - from.y) * t;
      lift = -Math.sin(Math.PI * t) * 13;
    } else {
      // Idle breathing bob plus landing squash.
      hy += Math.round(Math.sin(elapsed * 4) * 1);
    }
    const squash = landTimer > 0 ? 1 : 0;

    // Shadow on the mosaic.
    const shadowW = hop.active ? 5 : 6;
    rect(ctx, Math.round(hx) - shadowW, Math.round(hy) + 2, shadowW * 2, 2, "rgba(6,8,22,0.55)");
    rect(ctx, Math.round(hx) - shadowW + 2, Math.round(hy) + 1, shadowW * 2 - 4, 1, "rgba(6,8,22,0.4)");

    // Hopper sprite (10x11), feet resting near the tile center.
    const sprX = Math.round(hx) - 5;
    const sprY = Math.round(hy) - 10 + Math.round(lift) + squash;
    drawSprite(ctx, SPR_HOPPER, PAL_HOPPER, sprX, sprY);
    if (hop.active && hop.t > 0.35 && hop.t < 0.65) {
      // Spread glider frills mid-hop so the jump reads clearly.
      rect(ctx, sprX - 2, sprY + 5, 2, 2, "#a5f7ec");
      rect(ctx, sprX + 10, sprY + 5, 2, 2, "#a5f7ec");
    }
    if (lastDir === "left" || lastDir === "up") {
      rect(ctx, sprX - 1, sprY + 4, 1, 2, "#ffb347");
    } else if (lastDir) {
      rect(ctx, sprX + 10, sprY + 4, 1, 2, "#ffb347");
    }

    // Bottom legend panel.
    rect(ctx, 0, 186, W, H - 186, "rgba(8,9,26,0.88)");
    rect(ctx, 0, 186, W, 1, "#2a3163");
    rect(ctx, 0, 187, W, 1, "#171c42");
    text(ctx, "TARGET", 10, 200, { color: "#b8c4ff", size: 8, align: "left" });
    // 2x2 checker swatches showing the target pattern.
    drawMiniDiamond(ctx, 20, 212, COLOR_DEFS[0].top);
    drawMiniDiamond(ctx, 32, 212, COLOR_DEFS[1].top);
    drawMiniDiamond(ctx, 20, 222, COLOR_DEFS[1].top);
    drawMiniDiamond(ctx, 32, 222, COLOR_DEFS[0].top);
    rect(ctx, 44, 203, 1, 26, "#2a3163");
    text(ctx, "UP=UP-RIGHT  RIGHT=DOWN-RIGHT", 52, 205, { color: "#9fb0e0", size: 8, align: "left" });
    text(ctx, "DOWN=DOWN-LEFT  LEFT=UP-LEFT", 52, 223, { color: "#9fb0e0", size: 8, align: "left" });
    text(ctx, "LAND CYCLES NEARBY", W - 8, 223, { color: "#ffd76b", size: 8, align: "right" });
    // Progress bar for remaining moves.
    const bx = 52;
    const bw = W - bx - 10;
    rect(ctx, bx, 232, bw, 3, "#20264f");
    const frac = Math.max(0, movesLeft / MOVE_BUDGET);
    rect(ctx, bx, 232, Math.round(bw * frac), 3, movesLeft <= 8 ? "#ff8a6b" : "#5fd3c2");

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#080a1c");
    rect(ctx, 0, HUD_H - 2, W, 2, "#262d5c");
    rect(ctx, 0, HUD_H - 1, W, 1, "#47539a");
    text(ctx, `MOVES ${movesLeft}`, 6, 12, {
      color: movesLeft <= 8 ? "#ff9b7a" : "#ffe27a",
      size: 8,
      align: "left",
    });
    text(ctx, `MATCH ${matched}/${TILE_COUNT}`, W / 2, 12, {
      color: matched === TILE_COUNT ? "#a5f7ec" : "#d8e0ff",
      size: 8,
      align: "center",
    });
    // Small hopper pip icon on the right of the HUD.
    rect(ctx, W - 26, 7, 5, 5, "#37d6c4");
    rect(ctx, W - 25, 6, 3, 2, "#9ff5ea");
    rect(ctx, W - 22, 10, 2, 2, "#ffb347");
    rect(ctx, W - 27, 10, 2, 2, "#ffb347");
  };

  const getState = () => ({
    state,
    score,
    label: `MOVES ${movesLeft}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
