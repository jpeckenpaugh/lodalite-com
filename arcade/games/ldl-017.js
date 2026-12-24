// LDL-017 Fuse Factory
// Grid puzzle: place timed charges, chain blasts, open a route to the exit.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 13;
const ROWS = 9;
const TILE = 24;
const GRID_X = 4;
const GRID_Y = 24;
const SPAWN_CX = 1;
const SPAWN_CY = 7;
const MOVE_TIME = 0.135;
const CHARGE_FUSE = 1.8;
const BLAST_TIME = 0.38;
const MAX_CHARGES = 2;

const INITIAL_MAP = [
  "#############",
  "#.....#...cE#",
  "#.#.c.#.#..c#",
  "#...........#",
  "#.##..#..##.#",
  "#...c...c...#",
  "#.#..c#.#c..#",
  "#.....#.....#",
  "#############",
];

const DIRS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

function cellCenter(cx, cy) {
  return {
    x: GRID_X + cx * TILE + TILE / 2,
    y: GRID_Y + cy * TILE + TILE / 2,
  };
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    mode: "playing",
    message: "",
    score: 0,
    lives: 3,
    tiles: [],
    totalCrates: 0,
    destroyed: 0,
    charges: [],
    blasts: [],
    particles: [],
    player: {
      cx: SPAWN_CX,
      cy: SPAWN_CY,
      tx: SPAWN_CX,
      ty: SPAWN_CY,
      prog: 1,
      px: 0,
      py: 0,
      dir: 0,
      invuln: 0,
    },
    placeCd: 0,
    flash: 0,
    flashText: "",
    time: 0,
  };

  function reset(newSeed = 1) {
    s.rng = createRng(newSeed);
    s.mode = "playing";
    s.message = "";
    s.score = 0;
    s.lives = 3;
    s.tiles = INITIAL_MAP.map((row) => row.split(""));
    s.totalCrates = 0;
    for (const row of s.tiles) for (const t of row) if (t === "c") s.totalCrates++;
    s.destroyed = 0;
    s.charges = [];
    s.blasts = [];
    s.particles = [];
    s.placeCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.time = 0;
    const c = cellCenter(SPAWN_CX, SPAWN_CY);
    s.player = {
      cx: SPAWN_CX,
      cy: SPAWN_CY,
      tx: SPAWN_CX,
      ty: SPAWN_CY,
      prog: 1,
      px: c.x,
      py: c.y,
      dir: 0,
      invuln: 1.0,
    };
  }

  function tileAt(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return "#";
    return s.tiles[cy][cx];
  }

  function tileAtPixel(px, py) {
    const cx = Math.floor((px - GRID_X) / TILE);
    const cy = Math.floor((py - GRID_Y) / TILE);
    return { cx, cy, tile: tileAt(cx, cy) };
  }

  function chargeAt(cx, cy) {
    return s.charges.find((ch) => ch.cx === cx && ch.cy === cy) || null;
  }

  function setFlash(text, t = 1.0) {
    s.flashText = text;
    s.flash = t;
  }

  function burstCell(cx, cy, color, count = 6, spread = 46) {
    const c = cellCenter(cx, cy);
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = spread * (0.3 + s.rng.next() * 0.8);
      s.particles.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: 0.3 + s.rng.next() * 0.35,
        maxLife: 0.65,
        color,
        size: s.rng.next() < 0.4 ? 3 : 2,
      });
    }
  }

  function addBlastCell(cx, cy, cells) {
    cells.push({ cx, cy });
    let existing = null;
    for (const b of s.blasts) {
      if (b.cx === cx && b.cy === cy) {
        existing = b;
        break;
      }
    }
    if (existing) {
      existing.life = BLAST_TIME;
      existing.maxLife = BLAST_TIME;
      existing.seed = (existing.seed + 1) % 7;
    } else {
      s.blasts.push({
        cx,
        cy,
        life: BLAST_TIME,
        maxLife: BLAST_TIME,
        seed: s.blasts.length % 7,
      });
    }
  }

  function detonate(initialCharges) {
    const queue = initialCharges.slice();
    const touched = [];
    let guard = 0;
    while (queue.length > 0 && guard < 32) {
      guard++;
      const ch = queue.shift();
      addBlastCell(ch.cx, ch.cy, touched);
      burstCell(ch.cx, ch.cy, "#ffb347", 5, 50);
      for (const [dx, dy] of DIRS) {
        for (let r = 1; r <= 2; r++) {
          const nx = ch.cx + dx * r;
          const ny = ch.cy + dy * r;
          const tile = tileAt(nx, ny);
          if (tile === "#") break;
          addBlastCell(nx, ny, touched);
          if (tile === "c") {
            s.tiles[ny][nx] = ".";
            s.destroyed++;
            s.score += 50;
            burstCell(nx, ny, "#e09a4c", 7, 60);
            break;
          }
          // Chain-detonate any live charge caught in the ray.
          const idx = s.charges.findIndex((o) => o.cx === nx && o.cy === ny);
          if (idx >= 0) {
            const other = s.charges.splice(idx, 1)[0];
            s.score += 100;
            burstCell(nx, ny, "#ffdd55", 4, 40);
            queue.push(other);
          }
        }
      }
    }
    return touched;
  }

  function hitPlayer() {
    if (s.mode !== "playing" || s.player.invuln > 0) return;
    const p = s.player;
    burstCell(Math.floor((p.px - GRID_X) / TILE), Math.floor((p.py - GRID_Y) / TILE), "#ff5a4d", 10, 70);
    s.lives -= 1;
    s.player.invuln = 2.0;
    const c = cellCenter(SPAWN_CX, SPAWN_CY);
    s.player.cx = SPAWN_CX;
    s.player.cy = SPAWN_CY;
    s.player.tx = SPAWN_CX;
    s.player.ty = SPAWN_CY;
    s.player.prog = 1;
    s.player.px = c.x;
    s.player.py = c.y;
    s.player.dir = 0;
    setFlash("CAUGHT IN BLAST!", 1.2);
    if (s.lives <= 0) {
      s.lives = 0;
      s.mode = "over";
      s.message = "BLASTED OUT";
    }
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);

    if (p.prog < 1) {
      p.prog += dt / MOVE_TIME;
      if (p.prog >= 1) {
        p.prog = 1;
        p.cx = p.tx;
        p.cy = p.ty;
        const c = cellCenter(p.cx, p.cy);
        p.px = c.x;
        p.py = c.y;
        if (tileAt(p.cx, p.cy) === "E") {
          s.mode = "won";
          s.message = "ROUTE CLEARED";
          s.score += 500;
          return;
        }
      } else {
        const a = cellCenter(p.cx, p.cy);
        const b = cellCenter(p.tx, p.ty);
        p.px = a.x + (b.x - a.x) * p.prog;
        p.py = a.y + (b.y - a.y) * p.prog;
      }
    }

    if (p.prog >= 1) {
      let dx = input.axisX();
      let dy = input.axisY();
      if (dx !== 0 && dy !== 0) dx = 0; // diagonal favors vertical
      if (dx !== 0 || dy !== 0) {
        const nx = p.cx + Math.sign(dx);
        const ny = p.cy + Math.sign(dy);
        const tile = tileAt(nx, ny);
        if ((tile === "." || tile === "E") && !chargeAt(nx, ny)) {
          p.tx = nx;
          p.ty = ny;
          p.prog = 0;
          p.dir = dx !== 0 ? (dx > 0 ? 3 : 2) : (dy > 0 ? 1 : 0);
        } else {
          // Face the attempted direction for readability.
          p.dir = dx !== 0 ? (dx > 0 ? 3 : 2) : (dy > 0 ? 1 : 0);
        }
      }
    }

    // Pixel position follows movement interpolation at all times.
    if (p.prog < 1) {
      const a = cellCenter(p.cx, p.cy);
      const b = cellCenter(p.tx, p.ty);
      p.px = a.x + (b.x - a.x) * p.prog;
      p.py = a.y + (b.y - a.y) * p.prog;
    } else {
      const c = cellCenter(p.cx, p.cy);
      p.px = c.x;
      p.py = c.y;
    }
  }

  function updateCharges(dt) {
    for (const ch of s.charges) ch.fuse -= dt;
    const due = s.charges.filter((ch) => ch.fuse <= 0);
    if (due.length === 0) return;
    s.charges = s.charges.filter((ch) => ch.fuse > 0);
    const touched = detonate(due);
    const cell = tileAtPixel(s.player.px, s.player.py);
    for (const b of touched) {
      if (b.cx === cell.cx && b.cy === cell.cy) {
        hitPlayer();
        break;
      }
    }
  }

  function updateBlastsAndParticles(dt) {
    for (const b of s.blasts) b.life -= dt;
    s.blasts = s.blasts.filter((b) => b.life > 0);
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 140 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function update(input, dt) {
    if (s.mode !== "playing") return;
    s.time += dt;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);
    s.placeCd = Math.max(0, s.placeCd - dt);

    updatePlayer(input, dt);
    if (s.mode !== "playing") return;

    // Place charge.
    if ((input.hit(BUTTON_BITS.A) || input.down(BUTTON_BITS.A)) && s.placeCd <= 0) {
      if (s.charges.length < MAX_CHARGES) {
        // Use the cell nearest the player's current center.
        const cx = Math.floor((s.player.px - GRID_X) / TILE);
        const cy = Math.floor((s.player.py - GRID_Y) / TILE);
        const tile = tileAt(cx, cy);
        if ((tile === "." || tile === "E") && !chargeAt(cx, cy)) {
          s.charges.push({ cx, cy, fuse: CHARGE_FUSE, maxFuse: CHARGE_FUSE });
          s.placeCd = 0.22;
          burstCell(cx, cy, "#ffdd55", 3, 20);
        }
      }
    }

    updateCharges(dt);
    if (s.mode !== "playing") return;
    updateBlastsAndParticles(dt);
  }

  // ---------- Rendering ----------

  function drawFloorTile(ctx, x, y, cx, cy) {
    ctx.fillStyle = (cx + cy) % 2 === 0 ? "#242b36" : "#202631";
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = "#1a2029";
    ctx.fillRect(x, y + TILE - 1, TILE, 1);
    ctx.fillRect(x + TILE - 1, y, 1, TILE);
    // subtle factory floor marks
    ctx.fillStyle = "#2c3542";
    ctx.fillRect(x + 3, y + 3, 2, 2);
    ctx.fillRect(x + TILE - 6, y + TILE - 6, 2, 2);
  }

  function drawWallTile(ctx, x, y, cx, cy) {
    ctx.fillStyle = "#46546a";
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = "#657a94";
    ctx.fillRect(x, y, TILE, 3);
    ctx.fillRect(x, y, 3, TILE);
    ctx.fillStyle = "#2a3342";
    ctx.fillRect(x, y + TILE - 3, TILE, 3);
    ctx.fillRect(x + TILE - 3, y, 3, TILE);
    // rivets
    ctx.fillStyle = "#1b222d";
    ctx.fillRect(x + 5, y + 5, 2, 2);
    ctx.fillRect(x + TILE - 7, y + 5, 2, 2);
    ctx.fillRect(x + 5, y + TILE - 7, 2, 2);
    ctx.fillRect(x + TILE - 7, y + TILE - 7, 2, 2);
    // pipe/machinery accent on some pillars
    if (cx % 2 === 1 && cy % 2 === 1) {
      ctx.fillStyle = "#8a6a3a";
      ctx.fillRect(x + TILE / 2 - 3, y + 7, 6, 10);
      ctx.fillStyle = "#d9a14a";
      ctx.fillRect(x + TILE / 2 - 3, y + 7, 2, 10);
      ctx.fillStyle = "#3a2a1a";
      ctx.fillRect(x + TILE / 2 - 1, y + 10, 2, 2);
    }
  }

  function drawCrateTile(ctx, x, y) {
    ctx.fillStyle = "#7a431d";
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = "#b56b2e";
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = "#e09a4c";
    ctx.fillRect(x + 2, y + 2, TILE - 4, 3);
    ctx.fillRect(x + 2, y + 2, 3, TILE - 4);
    ctx.fillStyle = "#8a4f20";
    ctx.fillRect(x + 2, y + TILE - 6, TILE - 4, 3);
    ctx.fillRect(x + TILE - 6, y + 2, 3, TILE - 4);
    // cross straps
    ctx.fillStyle = "#f2c26b";
    for (let i = 4; i < TILE - 4; i++) {
      const o = Math.floor((i * (TILE - 9)) / (TILE - 8));
      ctx.fillRect(x + i, y + 4 + o, 2, 2);
      ctx.fillRect(x + TILE - i - 1, y + 4 + o, 2, 2);
    }
    // corner bolts
    ctx.fillStyle = "#3a2412";
    ctx.fillRect(x + 3, y + 3, 2, 2);
    ctx.fillRect(x + TILE - 5, y + 3, 2, 2);
    ctx.fillRect(x + 3, y + TILE - 5, 2, 2);
    ctx.fillRect(x + TILE - 5, y + TILE - 5, 2, 2);
  }

  function drawExitTile(ctx, x, y) {
    const pulse = Math.floor(s.time * 4) % 2 === 0;
    ctx.fillStyle = "#0d1f1b";
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = pulse ? "#2f7a5a" : "#245e46";
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = "#69f0ae";
    ctx.fillRect(x + 4, y + 4, TILE - 8, 3);
    ctx.fillRect(x + 4, y + 4, 3, TILE - 8);
    ctx.fillRect(x + TILE - 7, y + 4, 3, TILE - 8);
    ctx.fillStyle = "#0b1a16";
    ctx.fillRect(x + 6, y + 8, TILE - 12, TILE - 10);
    // up arrow to indicate exit goal
    ctx.fillStyle = pulse ? "#ffe27a" : "#d9b955";
    ctx.fillRect(x + 11, y + 11, 2, 7);
    ctx.fillRect(x + 9, y + 13, 6, 2);
    ctx.fillRect(x + 8, y + 15, 8, 2);
    ctx.fillRect(x + 10, y + 15, 4, 2);
  }

  function drawPlayer(ctx, px, py) {
    const p = s.player;
    if (p.invuln > 0 && Math.floor(s.time * 18) % 2 === 0) return;
    const x = Math.round(px);
    const y = Math.round(py);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x - 8, y + 8, 16, 3);
    // boots
    ctx.fillStyle = "#2b2118";
    ctx.fillRect(x - 5, y + 5, 4, 4);
    ctx.fillRect(x + 1, y + 5, 4, 4);
    // overalls / body
    ctx.fillStyle = "#3d6fa8";
    ctx.fillRect(x - 6, y - 4, 12, 10);
    ctx.fillStyle = "#ff8a3d";
    ctx.fillRect(x - 5, y - 5, 10, 5);
    ctx.fillStyle = "#2f5a8a";
    ctx.fillRect(x - 2, y - 4, 4, 8);
    // arms
    ctx.fillStyle = "#ffd9ad";
    ctx.fillRect(x - 8, y - 2, 2, 5);
    ctx.fillRect(x + 6, y - 2, 2, 5);
    // head
    ctx.fillStyle = "#ffe0b0";
    ctx.fillRect(x - 4, y - 12, 8, 7);
    // eye direction hint
    ctx.fillStyle = "#2b2118";
    const eyeX = p.dir === 2 ? x - 3 : p.dir === 3 ? x + 2 : x - 1;
    ctx.fillRect(eyeX, y - 9, 1, 2);
    // yellow hardhat
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(x - 6, y - 15, 12, 4);
    ctx.fillRect(x - 4, y - 17, 8, 3);
    ctx.fillStyle = "#d9a13a";
    ctx.fillRect(x - 6, y - 13, 12, 1);
    // helmet lamp
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x - 1, y - 16, 2, 2);
  }

  function drawCharge(ctx, ch) {
    const c = cellCenter(ch.cx, ch.cy);
    const x = Math.round(c.x);
    const y = Math.round(c.y);
    const urgency = 1 - ch.fuse / ch.maxFuse;
    const blinkRate = 6 + urgency * 18;
    const on = Math.floor(s.time * blinkRate) % 2 === 0;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(x - 8, y + 6, 16, 3);
    // body (rounded pixel bomb)
    ctx.fillStyle = "#14171d";
    ctx.fillRect(x - 8, y - 6, 16, 12);
    ctx.fillRect(x - 6, y - 8, 12, 16);
    ctx.fillStyle = "#2c3442";
    ctx.fillRect(x - 6, y - 7, 12, 4);
    ctx.fillRect(x - 8, y - 4, 3, 7);
    ctx.fillStyle = "#4a5568";
    ctx.fillRect(x - 5, y - 6, 4, 2);
    // fuse cap
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(x - 2, y - 11, 4, 4);
    // spark
    ctx.fillStyle = on ? "#ffdd55" : "#ff5a4d";
    ctx.fillRect(x + 1, y - 14, 3, 3);
    if (on) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 2, y - 13, 1, 1);
    }
    // LED
    ctx.fillStyle = on ? "#ff5a4d" : "#7a2a2a";
    ctx.fillRect(x - 1, y - 1, 3, 3);
  }

  function drawBlast(ctx, b) {
    const x = GRID_X + b.cx * TILE;
    const y = GRID_Y + b.cy * TILE;
    const frac = Math.max(0, b.life / b.maxLife);
    const tick = Math.floor(s.time * 24 + b.seed) % 3;
    // outer flame
    ctx.fillStyle = frac > 0.5 ? "#ff7a3d" : "#c9442a";
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    // mid
    ctx.fillStyle = "#ffb347";
    const inset = 3 + (tick % 2);
    ctx.fillRect(x + inset, y + inset, TILE - inset * 2, TILE - inset * 2);
    // hot core
    ctx.fillStyle = tick === 0 ? "#fff3b0" : "#ffe27a";
    ctx.fillRect(x + 7, y + 7, TILE - 14, TILE - 14);
    ctx.fillStyle = "#8a2a1a";
    ctx.fillRect(x + 2, y + 2, 3, 3);
    ctx.fillRect(x + TILE - 5, y + TILE - 5, 3, 3);
  }

  function drawHud(ctx) {
    ctx.fillStyle = "#0b0e14";
    ctx.fillRect(0, 0, W, 24);
    ctx.fillStyle = "#3a4a5e";
    ctx.fillRect(0, 23, W, 1);

    // Lives (hardhat icons).
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("LIVES", 5, 7);
    for (let i = 0; i < 3; i++) {
      const lx = 40 + i * 12;
      ctx.fillStyle = i < s.lives ? "#ffcf5a" : "#3a4250";
      ctx.fillRect(lx, 8, 8, 3);
      ctx.fillRect(lx + 1, 6, 6, 2);
      ctx.fillStyle = i < s.lives ? "#ffe0b0" : "#2a323e";
      ctx.fillRect(lx + 1, 11, 6, 3);
    }

    // Crates cleared.
    ctx.fillStyle = "#cfe0ef";
    ctx.fillText("CRATES", 84, 7);
    ctx.fillStyle = "#e09a4c";
    ctx.fillRect(126, 7, 9, 9);
    ctx.fillStyle = "#7a431d";
    ctx.fillRect(128, 9, 5, 5);
    ctx.fillStyle = "#cfe0ef";
    ctx.fillText(`${s.destroyed}/${s.totalCrates}`, 140, 7);

    // Charges available dots.
    ctx.fillStyle = "#cfe0ef";
    ctx.fillText("FUSE", 180, 7);
    for (let i = 0; i < MAX_CHARGES; i++) {
      ctx.fillStyle = i < s.charges.length ? "#ff5a4d" : i < MAX_CHARGES ? "#3a4250" : "#3a4250";
      ctx.fillRect(208 + i * 8, 8, 5, 7);
    }

    // Score.
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(5, "0"), W - 5, 6);
  }

  function render(ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#12161f";
    ctx.fillRect(0, 0, W, H);

    // Floor and tiles.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const x = GRID_X + c * TILE;
        const y = GRID_Y + r * TILE;
        const t = s.tiles[r][c];
        if (t === "#") {
          drawWallTile(ctx, x, y, c, r);
        } else if (t === "E") {
          drawExitTile(ctx, x, y);
        } else {
          drawFloorTile(ctx, x, y, c, r);
          if (t === "c") drawCrateTile(ctx, x, y);
        }
      }
    }

    // Outer frame edge highlight.
    ctx.strokeStyle = "#32404f";
    ctx.strokeRect(0.5, 24.5, W - 1, H - 25);

    // Charges.
    for (const ch of s.charges) drawCharge(ctx, ch);

    // Player.
    drawPlayer(ctx, s.player.px, s.player.py);

    // Particles.
    for (const p of s.particles) {
      ctx.globalAlpha = Math.max(0.2, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Explosions above characters.
    for (const b of s.blasts) drawBlast(ctx, b);

    drawHud(ctx);

    if (s.flash > 0) {
      ctx.globalAlpha = Math.min(1, s.flash * 2);
      ctx.fillStyle = "#0b0e14";
      ctx.fillRect(74, 30, 172, 16);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(s.flashText, 160, 33);
      ctx.globalAlpha = 1;
    }

    // Footer hint.
    ctx.fillStyle = "#7b8ea3";
    ctx.font = "bold 8px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("CLEAR THE CRATE AND REACH THE EXIT", 160, 232);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    return {
      state: s.mode,
      score: Math.floor(s.score),
      lives: s.lives,
      label: `LIVES ${s.lives} CRATES ${s.destroyed}/${s.totalCrates}`,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, update, render, getState };
}
