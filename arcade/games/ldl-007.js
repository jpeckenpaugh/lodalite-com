// LDL-007 Gravity Foundry
// Rotate and drop metal fragments. Complete rows or fuse four connected
// matching alloy cells. Clear 8 rows/clusters before the feed chute jams.
// Controls: D-pad move + soft drop (Down), A rotate, B hard drop.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 10;
const ROWS = 16;
const CELL = 12;
const BX = 100;
const BY = 28;
const TARGET_CLEARS = 8;
const NORMAL_DROP = 0.72;
const SOFT_DROP = 0.055;
const DAS_DELAY = 0.16;
const DAS_REPEAT = 0.055;

// "X" = alloy cell, "o" = inert slag cell (never fuses, still fills rows).
const SHAPES = [
  { name: "beam", color: "#6fe4ff", rows: ["oXXX", "....", "....", "...."] },
  { name: "plate", color: "#f2c14e", rows: ["Xo", "XX"] },
  { name: "tee", color: "#ff8247", rows: [".X.", "oXX", "..."] },
  { name: "zig", color: "#63d98a", rows: [".XX", "oX.", "..."] },
  { name: "zag", color: "#ff5f6d", rows: ["XX.", ".oX", "..."] },
  { name: "hook", color: "#6f9cff", rows: ["X..", "oXX", "..."] },
  { name: "bracket", color: "#e8d36a", rows: ["..X", "oXX", "..."] },
];

const PALETTE = SHAPES.map((s) => makePalette(s.color));

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255;
  let g = (n >> 8) & 255;
  let b = n & 255;
  r = Math.max(0, Math.min(255, Math.round(r * factor)));
  g = Math.max(0, Math.min(255, Math.round(g * factor)));
  b = Math.max(0, Math.min(255, Math.round(b * factor)));
  return `rgb(${r},${g},${b})`;
}

function makePalette(color) {
  return { base: color, light: shade(color, 1.32), dark: shade(color, 0.58) };
}

const SLAG_PALETTE = { base: "#5b6570", light: "#8a96a3", dark: "#2f3640" };

function parseShape(index) {
  const rows = SHAPES[index].rows;
  const n = rows.length;
  const matrix = [];
  for (let r = 0; r < n; r++) {
    const row = [];
    for (let c = 0; c < n; c++) {
      const ch = rows[r][c];
      row.push(ch === "X" ? 1 : ch === "o" ? 2 : 0);
    }
    matrix.push(row);
  }
  return matrix;
}

function rotateCW(m) {
  const n = m.length;
  const out = [];
  for (let r = 0; r < n; r++) out.push(new Array(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) out[c][n - 1 - r] = m[r][c];
  }
  return out;
}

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

export function createGame({ seed = 1 } = {}) {
  let rng;
  let board;
  let piece;
  let nextShape;
  let dropTimer;
  let dasDir;
  let dasTimer;
  let state;
  let score;
  let clears;
  let elapsed;
  let message;
  let lockFlash;
  let particles;
  let lastRotateKick;

  const emptyRow = () => new Array(COLS).fill(null);

  const makeBoard = () => {
    const b = [];
    for (let r = 0; r < ROWS; r++) b.push(emptyRow());
    return b;
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    board = makeBoard();
    piece = null;
    state = "playing";
    score = 0;
    clears = 0;
    elapsed = 0;
    message = "";
    dropTimer = 0;
    dasDir = 0;
    dasTimer = 0;
    lockFlash = 0;
    particles = [];
    lastRotateKick = 0;
    nextShape = rng.int(0, SHAPES.length - 1);
    spawnPiece();
  };

  const collides = (matrix, px, py) => {
    const n = matrix.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!matrix[r][c]) continue;
        const gx = px + c;
        const gy = py + r;
        if (gx < 0 || gx >= COLS || gy >= ROWS) return true;
        if (gy >= 0 && board[gy][gx]) return true;
      }
    }
    return false;
  };

  function spawnPiece() {
    if (state !== "playing") return;
    const idx = nextShape;
    nextShape = rng.int(0, SHAPES.length - 1);
    const matrix = parseShape(idx);
    const n = matrix.length;
    // Trim horizontal bounds for centering.
    let minC = n;
    let maxC = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    const width = maxC - minC + 1;
    let startX = Math.floor((COLS - width) / 2) - minC;
    // Trim leading empty rows so the piece appears at the top edge.
    let minR = n;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) minR = Math.min(minR, r);
      }
    }
    const startY = -minR;
    const candidate = { shapeIndex: idx, matrix, x: startX, y: startY };
    if (collides(matrix, startX, startY)) {
      piece = null;
      state = "over";
      message = "Feed chute jammed!";
      return;
    }
    piece = candidate;
    dropTimer = 0;
  }

  const canMove = (dx, dy, matrix = null) => {
    if (!piece) return false;
    const m = matrix || piece.matrix;
    return !collides(m, piece.x + dx, piece.y + dy);
  };

  const tryMove = (dx) => {
    if (!piece) return false;
    if (canMove(dx, 0)) {
      piece.x += dx;
      return true;
    }
    return false;
  };

  const tryRotate = () => {
    if (!piece) return;
    const rotated = rotateCW(piece.matrix);
    const kicks = [0, -1, 1, -2, 2];
    for (const dx of kicks) {
      if (!collides(rotated, piece.x + dx, piece.y)) {
        piece.matrix = rotated;
        piece.x += dx;
        lastRotateKick = dx === 0 ? 0 : dx;
        return;
      }
    }
  };

  const spawnClearParticles = (removedKeys, wasCluster) => {
    let count = 0;
    for (const key of removedKeys) {
      if (count >= 28) break;
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      const t1 = ((r * 31 + c * 17 + count * 13) % 97) / 97;
      const t2 = ((r * 13 + c * 29 + count * 7) % 89) / 89;
      const t3 = ((r * 7 + c * 11 + count * 23) % 83) / 83;
      particles.push({
        x: BX + c * CELL + 6,
        y: BY + r * CELL + 6,
        vx: (t1 - 0.5) * 70,
        vy: -20 - t2 * 55,
        life: 0.34 + t3 * 0.18,
        color: wasCluster ? "#9ff7ff" : "#ffd27a",
      });
      count++;
    }
  };

  const resolveClears = () => {
    const fullFlags = new Array(ROWS).fill(false);
    let fullRows = 0;
    for (let r = 0; r < ROWS; r++) {
      let full = true;
      for (let c = 0; c < COLS; c++) {
        if (!board[r][c]) {
          full = false;
          break;
        }
      }
      if (full) {
        fullFlags[r] = true;
        fullRows++;
      }
    }

    // 4-connected same-color alloy clusters (slag cells do not join clusters).
    const visited = new Set();
    const clusterCells = new Set();
    let clusters = 0;
    let clusterBonus = 0;
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (!cell || cell.slag) continue;
        const startKey = r * COLS + c;
        if (visited.has(startKey)) continue;
        const stack = [[r, c]];
        const comp = [];
        visited.add(startKey);
        while (stack.length) {
          const [cr, cc] = stack.pop();
          comp.push([cr, cc]);
          for (const [dr, dc] of dirs) {
            const nr = cr + dr;
            const nc = cc + dc;
            if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
            const nk = nr * COLS + nc;
            if (visited.has(nk)) continue;
            const other = board[nr][nc];
            if (!other || other.slag || other.ci !== cell.ci) continue;
            visited.add(nk);
            stack.push([nr, nc]);
          }
        }
        if (comp.length >= 4) {
          clusters++;
          clusterBonus += comp.length * 15;
          for (const [cr, cc] of comp) clusterCells.add(cr * COLS + cc);
        }
      }
    }

    if (fullRows === 0 && clusters === 0) return false;

    const removed = new Set();
    for (let r = 0; r < ROWS; r++) {
      if (fullFlags[r]) {
        for (let c = 0; c < COLS; c++) removed.add(r * COLS + c);
      }
    }
    for (const key of clusterCells) removed.add(key);

    // Clear cluster cells on rows that remain, then drop full rows.
    for (const key of clusterCells) {
      const r = Math.floor(key / COLS);
      const c = key % COLS;
      if (!fullFlags[r]) board[r][c] = null;
    }
    const kept = [];
    for (let r = 0; r < ROWS; r++) if (!fullFlags[r]) kept.push(board[r]);
    const nextBoard = [];
    for (let r = 0; r < fullRows; r++) nextBoard.push(emptyRow());
    for (const row of kept) nextBoard.push(row);
    board = nextBoard;

    const total = fullRows + clusters;
    clears += total;
    score += fullRows * 200 + clusters * 120 + clusterBonus;
    lockFlash = 0.22;
    spawnClearParticles(removed, clusters > 0);
    if (clears >= TARGET_CLEARS) {
      state = "won";
      message = "Foundry quota met!";
    }
    return true;
  };

  const lockPiece = () => {
    if (!piece || state !== "playing") return;
    const { matrix, x, y, shapeIndex } = piece;
    const n = matrix.length;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const v = matrix[r][c];
        if (!v) continue;
        const gy = y + r;
        const gx = x + c;
        if (gy >= 0 && gy < ROWS && gx >= 0 && gx < COLS) {
          board[gy][gx] = { ci: shapeIndex, slag: v === 2 };
        }
      }
    }
    piece = null;
    resolveClears();
    if (state === "playing") spawnPiece();
  };

  const hardDrop = () => {
    if (!piece) return;
    let dist = 0;
    while (canMove(0, 1)) {
      piece.y++;
      dist++;
    }
    score += dist * 2;
    lockPiece();
  };

  const stepGravity = (soft) => {
    if (!piece) return;
    if (canMove(0, 1)) {
      piece.y++;
      if (soft) score += 1;
    } else {
      lockPiece();
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    if (lockFlash > 0) lockFlash -= dt;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    if (!piece) return;

    // Horizontal movement with tap + auto-repeat.
    let horizontalHandled = false;
    if (isHit(input, LEFT)) {
      tryMove(-1);
      dasDir = -1;
      dasTimer = DAS_DELAY;
      horizontalHandled = true;
    } else if (isHit(input, RIGHT)) {
      tryMove(1);
      dasDir = 1;
      dasTimer = DAS_DELAY;
      horizontalHandled = true;
    }
    if (!horizontalHandled) {
      const dir = isDown(input, LEFT) ? -1 : isDown(input, RIGHT) ? 1 : 0;
      if (dir === 0) {
        dasDir = 0;
      } else if (dir !== dasDir) {
        dasDir = dir;
        tryMove(dir);
        dasTimer = DAS_DELAY;
      } else {
        dasTimer -= dt;
        if (dasTimer <= 0) {
          tryMove(dir);
          dasTimer = DAS_REPEAT;
        }
      }
    }
    if (!piece) return;

    // Rotation.
    if (isHit(input, A)) tryRotate();

    // Hard drop ends the current piece immediately.
    if (isHit(input, B)) {
      hardDrop();
      return;
    }

    // Soft drop / gravity.
    const soft = isDown(input, DOWN) || isHit(input, DOWN);
    const interval = soft ? SOFT_DROP : NORMAL_DROP;
    dropTimer += dt;
    let guard = 0;
    while (piece && state === "playing" && dropTimer >= interval && guard < 4) {
      dropTimer -= interval;
      guard++;
      stepGravity(soft);
    }
    if (dropTimer > interval) dropTimer = 0;
  };

  const drawBlock = (ctx, px, py, size, pal, slag, ghost) => {
    if (ghost) {
      rect(ctx, px + 1, py + 1, size - 2, size - 2, "rgba(255,255,255,0.10)");
      rect(ctx, px + 1, py + 1, size - 2, 1, "rgba(255,255,255,0.22)");
      return;
    }
    const p = slag ? SLAG_PALETTE : pal;
    rect(ctx, px, py, size, size, "#0a0d12");
    rect(ctx, px + 1, py + 1, size - 2, size - 2, p.dark);
    rect(ctx, px + 1, py + 1, size - 3, size - 3, p.base);
    rect(ctx, px + 1, py + 1, size - 3, 2, p.light);
    rect(ctx, px + 1, py + 1, 2, size - 3, p.light);
    rect(ctx, px + 3, py + 3, Math.max(2, size - 7), 1, p.light);
    if (slag) {
      // Dark rivet / slag notch.
      rect(ctx, px + size - 4, py + size - 4, 2, 2, "#1a1f26");
    } else if (size >= 12) {
      rect(ctx, px + Math.floor(size / 2) - 1, py + Math.floor(size / 2) - 1, 2, 2, p.light);
    }
  };

  const drawMiniPiece = (ctx, shapeIndex, centerX, topY, size) => {
    const matrix = parseShape(shapeIndex);
    const n = matrix.length;
    let minR = n;
    let maxR = -1;
    let minC = n;
    let maxC = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (matrix[r][c]) {
          minR = Math.min(minR, r);
          maxR = Math.max(maxR, r);
          minC = Math.min(minC, c);
          maxC = Math.max(maxC, c);
        }
      }
    }
    const w = (maxC - minC + 1) * size;
    const startX = Math.round(centerX - w / 2) - minC * size;
    const pal = PALETTE[shapeIndex];
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        const v = matrix[r][c];
        if (!v) continue;
        drawBlock(ctx, startX + c * size, topY + (r - minR) * size, size, pal, v === 2, false);
      }
    }
  };

  const render = (ctx) => {
    clear(ctx, "#0d131a");

    // Background foundry girders and pipes.
    rect(ctx, 0, 24, W, H - 24, "#101923");
    for (let i = 0; i < 5; i++) {
      const px = 12 + i * 68;
      rect(ctx, px, 24, 3, H - 24, "#16232f");
      for (let ry = 34; ry < H; ry += 28) rect(ctx, px - 2, ry, 7, 5, "#1c2c3a");
    }
    // Warm furnace glow at the bottom corners.
    rect(ctx, 0, 224, W, 16, "#1b1512");
    rect(ctx, 0, 232, 90, 8, "#382015");
    rect(ctx, 230, 232, 90, 8, "#382015");
    rect(ctx, 10, 236, 54, 3, "#b4532a");
    rect(ctx, 256, 236, 54, 3, "#b4532a");

    // Top HUD.
    rect(ctx, 0, 0, W, 23, "#151b23");
    rect(ctx, 0, 22, W, 1, "#3c4a58");
    text(ctx, `SCORE ${score}`, 8, 8, { color: "#f2ecd2", size: 8, align: "left" });
    text(ctx, `LINES ${Math.min(clears, TARGET_CLEARS)}/${TARGET_CLEARS}`, W / 2, 8, {
      color: clears >= TARGET_CLEARS - 2 ? "#ffd06a" : "#9fdfe8",
      size: 8,
      align: "center",
    });
    text(ctx, `TIME ${Math.floor(elapsed)}`, W - 8, 8, { color: "#8697a8", size: 8, align: "right" });

    // Left panel: foundry quota.
    rect(ctx, 6, 28, 84, 192, "#18222c");
    rect(ctx, 6, 28, 84, 2, "#3d5061");
    rect(ctx, 6, 29, 2, 190, "#3d5061");
    rect(ctx, 88, 30, 2, 190, "#2a3845");
    rect(ctx, 8, 216, 82, 2, "#2a3845");
    text(ctx, "GRAVITY", 48, 46, { color: "#ffb066", size: 8, align: "center" });
    text(ctx, "FOUNDRY", 48, 58, { color: "#ffb066", size: 8, align: "center" });
    rect(ctx, 18, 68, 60, 1, "#3d5061");
    text(ctx, "CLEARS", 48, 86, { color: "#9fdfe8", size: 8, align: "center" });
    text(ctx, `${Math.min(clears, TARGET_CLEARS)}/${TARGET_CLEARS}`, 48, 100, {
      color: "#ffe27a",
      size: 16,
      align: "center",
    });
    // Progress pips.
    for (let i = 0; i < TARGET_CLEARS; i++) {
      const px = 16 + (i % 4) * 16;
      const py = 118 + Math.floor(i / 4) * 14;
      rect(ctx, px, py, 10, 8, i < clears ? "#ffcf5a" : "#263746");
      rect(ctx, px, py, 10, 1, i < clears ? "#fff0a8" : "#33475a");
    }
    rect(ctx, 14, 152, 68, 1, "#3d5061");
    text(ctx, "LINES OR", 48, 166, { color: "#7f96aa", size: 8, align: "center" });
    text(ctx, "ALLOY x4", 48, 178, { color: "#7f96aa", size: 8, align: "center" });
    text(ctx, "CLUSTERS", 48, 190, { color: "#7f96aa", size: 8, align: "center" });
    text(ctx, "A ROTATE", 48, 208, { color: "#c8d3de", size: 8, align: "center" });

    // Right panel: next fragment + controls.
    rect(ctx, 230, 28, 84, 192, "#18222c");
    rect(ctx, 230, 28, 84, 2, "#3d5061");
    rect(ctx, 230, 29, 2, 190, "#3d5061");
    rect(ctx, 312, 29, 2, 190, "#2a3845");
    rect(ctx, 232, 216, 82, 2, "#2a3845");
    text(ctx, "NEXT", 272, 44, { color: "#9fdfe8", size: 8, align: "center" });
    rect(ctx, 242, 54, 60, 58, "#0e151d");
    rect(ctx, 242, 54, 60, 1, "#33475a");
    rect(ctx, 242, 111, 60, 1, "#33475a");
    rect(ctx, 242, 54, 1, 58, "#33475a");
    rect(ctx, 301, 54, 1, 58, "#33475a");
    if (state === "playing" && nextShape != null) {
      drawMiniPiece(ctx, nextShape, 272, 68, 10);
    }
    text(ctx, "CHUTE", 272, 134, { color: "#7f96aa", size: 8, align: "center" });
    const jamDanger = piece && piece.y <= 1;
    rect(ctx, 252, 144, 40, 10, "#0e151d");
    rect(ctx, 254, 146, 36, 6, jamDanger ? "#c94f45" : "#3f8f5c");
    if (jamDanger && Math.floor(elapsed * 8) % 2 === 0) {
      rect(ctx, 254, 146, 36, 2, "#ff8a7a");
    }
    text(ctx, "A ROTATE", 272, 180, { color: "#c8d3de", size: 8, align: "center" });
    text(ctx, "B DROP", 272, 194, { color: "#c8d3de", size: 8, align: "center" });
    text(ctx, "MOVE", 272, 168, { color: "#7f96aa", size: 8, align: "center" });

    // Playfield frame.
    rect(ctx, 94, 23, 132, 202, "#3c4d5e");
    rect(ctx, 96, 25, 128, 198, "#0a0f15");
    rect(ctx, 99, 27, 122, 194, "#1a2633");
    rect(ctx, BX, BY, COLS * CELL, ROWS * CELL, "#0b1118");

    // Grid lines.
    for (let c = 1; c < COLS; c++) {
      rect(ctx, BX + c * CELL, BY, 1, ROWS * CELL, "#131d27");
    }
    for (let r = 1; r < ROWS; r++) {
      rect(ctx, BX, BY + r * CELL, COLS * CELL, 1, "#131d27");
    }

    // Settled blocks.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        drawBlock(ctx, BX + c * CELL, BY + r * CELL, CELL, PALETTE[cell.ci], cell.slag, false);
      }
    }

    // Ghost + active piece.
    if (piece && state === "playing") {
      const pal = PALETTE[piece.shapeIndex];
      const n = piece.matrix.length;
      let ghostY = piece.y;
      while (!collides(piece.matrix, piece.x, ghostY + 1)) ghostY++;
      if (ghostY > piece.y) {
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            if (!piece.matrix[r][c]) continue;
            const gy = ghostY + r;
            if (gy < 0 || gy >= ROWS) continue;
            drawBlock(ctx, BX + (piece.x + c) * CELL, BY + gy * CELL, CELL, pal, false, true);
          }
        }
      }
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const v = piece.matrix[r][c];
          if (!v) continue;
          const gy = piece.y + r;
          if (gy < 0) continue;
          drawBlock(
            ctx,
            BX + (piece.x + c) * CELL,
            BY + gy * CELL,
            CELL,
            pal,
            v === 2,
            false
          );
        }
      }
    }

    // Clear flash.
    if (lockFlash > 0) {
      rect(ctx, BX, BY, COLS * CELL, ROWS * CELL, "rgba(255,240,180,0.12)");
    }

    // Particles.
    for (const p of particles) {
      const s = p.life > 0.2 ? 3 : 2;
      rect(ctx, Math.round(p.x), Math.round(p.y), s, s, p.color);
    }

    // Spark decoration along top of board frame.
    for (let i = 0; i < 6; i++) {
      const sx = 102 + i * 21;
      rect(ctx, sx, 24, 3, 2, "#6b8094");
    }
  };

  const getState = () => ({
    state,
    score,
    time: Math.round(elapsed),
    label: `LINES ${Math.min(clears, TARGET_CLEARS)}/${TARGET_CLEARS}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
