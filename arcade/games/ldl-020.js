// LDL-020 Iron Outpost
// Top-down arena defense: protect the generator from an eight-tank assault.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const COLS = 15;
const ROWS = 11;
const TILE = 20;
const PLAY_X = 10;
const PLAY_Y = 20;
const PLAY_W = COLS * TILE;
const PLAY_H = ROWS * TILE;
const PLAYER_STEP = 0.115;
const ENEMY_STEP = 0.16;
const TOTAL_ENEMIES = 8;
const MAX_ACTIVE = 2;
const GEN_MAX_HP = 100;
const GEN_DAMAGE = 10;
const GEN_CELLS = [
  [6, 10],
  [7, 10],
  [8, 10],
];

const MAP = [
  "...............",
  "..BB.......BB..",
  "...............",
  ".S.BB.....BB.S.",
  "...............",
  "..BB.BB.BB.BB..",
  "...............",
  "....B.....B....",
  "..B.........B..",
  "....B.....B....",
  "......GGG......",
];

const DIR_VECS = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

function dirFromVec(dx, dy) {
  if (dx < 0) return 2;
  if (dx > 0) return 3;
  if (dy < 0) return 0;
  return 1;
}

function cellCenter(cx, cy) {
  return {
    x: PLAY_X + cx * TILE + TILE / 2,
    y: PLAY_Y + cy * TILE + TILE / 2,
  };
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    mode: "playing",
    message: "",
    score: 0,
    lives: 3,
    kills: 0,
    spawned: 0,
    spawnIdx: 0,
    spawnTimer: 0,
    genHp: GEN_MAX_HP,
    genFlash: 0,
    tiles: [],
    player: null,
    enemies: [],
    shells: [],
    particles: [],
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
    s.kills = 0;
    s.spawned = 0;
    s.spawnIdx = 0;
    s.spawnTimer = 0.35;
    s.genHp = GEN_MAX_HP;
    s.genFlash = 0;
    s.tiles = MAP.map((row) => row.split(""));
    s.enemies = [];
    s.shells = [];
    s.particles = [];
    s.flash = 0;
    s.flashText = "";
    s.time = 0;
    const c = cellCenter(7, 8);
    s.player = {
      cx: 7,
      cy: 8,
      tx: 7,
      ty: 8,
      prog: 1,
      px: c.x,
      py: c.y,
      dir: 0,
      invuln: 1.2,
      fireCd: 0,
      alive: true,
    };
  }

  function tileAt(cx, cy) {
    if (cx < 0 || cy < 0 || cx >= COLS || cy >= ROWS) return "S";
    return s.tiles[cy][cx];
  }

  function setFlash(text, t = 1.0) {
    s.flashText = text;
    s.flash = t;
  }

  function burst(x, y, color, count = 8, speed = 70) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = speed * (0.3 + s.rng.next() * 0.8);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.25 + s.rng.next() * 0.35,
        maxLife: 0.6,
        color,
        size: s.rng.next() < 0.35 ? 3 : 2,
      });
    }
  }

  function playerCell() {
    return { cx: s.player.cx, cy: s.player.cy };
  }

  function enemyCells(enemy) {
    const cells = [[enemy.cx, enemy.cy]];
    if (enemy.prog < 1) cells.push([enemy.tx, enemy.ty]);
    return cells;
  }

  function canPlayerEnter(nx, ny) {
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return false;
    if (tileAt(nx, ny) !== ".") return false;
    for (const e of s.enemies) {
      if (!e.alive) continue;
      for (const [ex, ey] of enemyCells(e)) {
        if (ex === nx && ey === ny) return false;
      }
    }
    return true;
  }

  function canEnemyEnter(enemy, nx, ny) {
    if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) return false;
    if (tileAt(nx, ny) !== ".") return false;
    const p = s.player;
    if (p.alive) {
      if ((p.cx === nx && p.cy === ny) || (p.prog < 1 && p.tx === nx && p.ty === ny)) return false;
    }
    for (const e of s.enemies) {
      if (!e.alive || e === enemy) continue;
      for (const [ex, ey] of enemyCells(e)) {
        if (ex === nx && ey === ny) return false;
      }
    }
    return true;
  }

  function finishGame(msg, bonus = 0) {
    if (s.mode !== "playing") return;
    s.mode = "won";
    s.message = msg;
    s.score += bonus;
  }

  function overGame(msg) {
    if (s.mode !== "playing") return;
    s.mode = "over";
    s.message = msg;
  }

  function damageGenerator(amount) {
    if (s.mode !== "playing") return;
    s.genHp = Math.max(0, s.genHp - amount);
    s.genFlash = 0.22;
    const gx = PLAY_X + 7.5 * TILE;
    const gy = PLAY_Y + 9.8 * TILE;
    burst(gx, gy, "#ff5a4d", 6, 55);
    burst(gx, gy, "#49c6e5", 4, 45);
    setFlash("GENERATOR HIT!", 0.6);
    if (s.genHp <= 0) {
      burst(gx, gy - 8, "#ffb347", 20, 100);
      burst(gx, gy - 8, "#ff5a4d", 14, 80);
      overGame("GENERATOR DOWN");
    }
  }

  function killEnemy(e) {
    if (!e.alive) return;
    e.alive = false;
    s.kills += 1;
    s.score += 200;
    burst(e.px, e.py, "#ffb347", 10, 80);
    burst(e.px, e.py, "#ff5a4d", 8, 60);
    burst(e.px, e.py, "#cfe0ef", 4, 45);
    s.spawnTimer = Math.max(s.spawnTimer, 0.75);
    setFlash("TANK DESTROYED +200", 0.7);
    if (s.kills >= TOTAL_ENEMIES) {
      finishGame("OUTPOST HELD", 400 + Math.floor(s.genHp) * 2);
    }
  }

  function hitPlayer() {
    const p = s.player;
    if (s.mode !== "playing" || p.invuln > 0) return;
    burst(p.px, p.py, "#7fd6b4", 10, 70);
    burst(p.px, p.py, "#ff5a4d", 8, 60);
    s.lives -= 1;
    p.invuln = 2.0;
    setFlash("TANK HIT!", 1.1);
    if (s.lives <= 0) {
      s.lives = 0;
      overGame("TANK LOST");
      return;
    }
    const c = cellCenter(7, 8);
    p.cx = 7;
    p.cy = 8;
    p.tx = 7;
    p.ty = 8;
    p.prog = 1;
    p.px = c.x;
    p.py = c.y;
    p.dir = 0;
  }

  function spawnEnemy() {
    const spawnPoints = [
      [1, 0],
      [7, 0],
      [13, 0],
    ];
    for (let tries = 0; tries < 3; tries++) {
      const pt = spawnPoints[s.spawnIdx % 3];
      s.spawnIdx += 1;
      let free = tileAt(pt[0], pt[1]) === ".";
      if (free) {
        // Never spawn on top of another tank or the player.
        if (s.player.cx === pt[0] && s.player.cy === pt[1]) free = false;
        for (const e of s.enemies) {
          if (!e.alive) continue;
          if ((e.cx === pt[0] && e.cy === pt[1]) || (e.tx === pt[0] && e.ty === pt[1])) free = false;
        }
      }
      if (!free) continue;
      const c = cellCenter(pt[0], pt[1]);
      const hue = s.spawned % 2;
      s.enemies.push({
        cx: pt[0],
        cy: pt[1],
        tx: pt[0],
        ty: pt[1],
        prog: 1,
        px: c.x,
        py: c.y,
        dir: 1,
        fireCd: 1.0 + s.rng.next() * 0.7,
        thinkCd: 0.25 + s.rng.next() * 0.2,
        alive: true,
        hue,
      });
      s.spawned += 1;
      return true;
    }
    return false;
  }

  function fireShell(owner, px, py, dir) {
    const [dx, dy] = DIR_VECS[dir];
    const speed = owner === "player" ? 225 : 112;
    const mx = px + dx * 10;
    const my = py + dy * 10;
    s.shells.push({
      x: mx,
      y: my,
      vx: dx * speed,
      vy: dy * speed,
      owner,
      dead: false,
    });
    burst(mx, my, owner === "player" ? "#ffe27a" : "#ff8a3d", 3, 28);
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    if (!p.alive) return;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    p.fireCd = Math.max(0, p.fireCd - dt);

    if (p.prog < 1) {
      p.prog += dt / PLAYER_STEP;
      if (p.prog >= 1) {
        p.prog = 1;
        p.cx = p.tx;
        p.cy = p.ty;
      }
    }

    if (p.prog >= 1) {
      const ax = input.axisX();
      const ay = input.axisY();
      let dx = 0;
      let dy = 0;
      if (ax !== 0) dx = Math.sign(ax);
      else if (ay !== 0) dy = Math.sign(ay);
      if (dx !== 0 || dy !== 0) {
        p.dir = dirFromVec(dx, dy);
        const nx = p.cx + dx;
        const ny = p.cy + dy;
        if (canPlayerEnter(nx, ny)) {
          p.tx = nx;
          p.ty = ny;
          p.prog = 0;
        }
      }
      if ((input.down(BUTTON_BITS.A) || input.hit(BUTTON_BITS.A)) && p.fireCd <= 0) {
        p.fireCd = 0.34;
        fireShell("player", p.px, p.py, p.dir);
      }
    }

    if (p.prog < 1) {
      const a = cellCenter(p.cx, p.cy);
      const b = cellCenter(p.tx, p.ty);
      const t = Math.max(0, Math.min(1, p.prog));
      p.px = a.x + (b.x - a.x) * t;
      p.py = a.y + (b.y - a.y) * t;
    } else {
      const c = cellCenter(p.cx, p.cy);
      p.px = c.x;
      p.py = c.y;
    }
  }

  function enemyDecide(e) {
    // Directly above the generator: fire down into it.
    if (e.cy === 9 && e.cx >= 6 && e.cx <= 8) {
      e.dir = 1;
      if (e.fireCd <= 0) {
        fireShell("enemy", e.px, e.py, 1);
        e.fireCd = 1.2 + s.rng.next() * 0.5;
      }
      e.thinkCd = 0.16;
      return;
    }

    // Opportunistic shots at the player or down the generator column.
    if (e.fireCd <= 0) {
      const pc = playerCell();
      const dx = pc.cx - e.cx;
      const dy = pc.cy - e.cy;
      if ((dx === 0 || dy === 0) && Math.abs(dx) + Math.abs(dy) <= 8 && s.rng.chance(0.35)) {
        e.dir = dx === 0 ? (dy > 0 ? 1 : 0) : dx > 0 ? 3 : 2;
        fireShell("enemy", e.px, e.py, e.dir);
        e.fireCd = 1.5 + s.rng.next() * 0.6;
        e.thinkCd = 0.26;
        return;
      }
      if (e.cx >= 6 && e.cx <= 8 && e.cy >= 3 && e.cy < 9 && s.rng.chance(0.45)) {
        e.dir = 1;
        fireShell("enemy", e.px, e.py, 1);
        e.fireCd = 1.25 + s.rng.next() * 0.5;
        e.thinkCd = 0.24;
        return;
      }
    }

    // Choose a direction toward the generator approach row.
    let dirs;
    if (e.cy < 9) {
      if (e.cx < 4) {
        dirs = [
          [1, 0],
          [0, 1],
          [0, -1],
          [-1, 0],
        ];
      } else if (e.cx > 10) {
        dirs = [
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 0],
        ];
      } else {
        const toward = e.cx < 7 ? [1, 0] : e.cx > 7 ? [-1, 0] : null;
        dirs = [[0, 1]];
        if (toward) dirs.push(toward, [-toward[0], 0]);
        else dirs.push([1, 0], [-1, 0]);
        dirs.push([0, -1]);
      }
    } else {
      const toward = e.cx < 7 ? [1, 0] : e.cx > 7 ? [-1, 0] : null;
      if (toward) dirs = [toward, [0, 1], [0, -1], [-toward[0], 0]];
      else dirs = [[0, 1], [1, 0], [-1, 0], [0, -1]];
    }

    for (const [dx, dy] of dirs) {
      if (dx === 0 && dy === 0) continue;
      if (canEnemyEnter(e, e.cx + dx, e.cy + dy)) {
        e.dir = dirFromVec(dx, dy);
        e.tx = e.cx + dx;
        e.ty = e.cy + dy;
        e.prog = 0;
        e.thinkCd = 0;
        return;
      }
    }

    // Blocked: blast a brick in the way.
    if (e.fireCd <= 0) {
      for (const [dx, dy] of dirs) {
        if (dx === 0 && dy === 0) continue;
        if (tileAt(e.cx + dx, e.cy + dy) === "B") {
          e.dir = dirFromVec(dx, dy);
          fireShell("enemy", e.px, e.py, e.dir);
          e.fireCd = 1.05 + s.rng.next() * 0.4;
          e.thinkCd = 0.22;
          return;
        }
      }
    }
    e.thinkCd = 0.2;
  }

  function updateEnemies(dt) {
    for (const e of s.enemies) {
      if (!e.alive) continue;
      e.fireCd -= dt;
      if (e.prog < 1) {
        e.prog += dt / ENEMY_STEP;
        if (e.prog >= 1) {
          e.prog = 1;
          e.cx = e.tx;
          e.cy = e.ty;
          e.thinkCd = 0.14 + s.rng.next() * 0.12;
        }
      }
      if (e.prog < 1) {
        const a = cellCenter(e.cx, e.cy);
        const b = cellCenter(e.tx, e.ty);
        const t = Math.max(0, Math.min(1, e.prog));
        e.px = a.x + (b.x - a.x) * t;
        e.py = a.y + (b.y - a.y) * t;
      } else {
        const c = cellCenter(e.cx, e.cy);
        e.px = c.x;
        e.py = c.y;
        e.thinkCd -= dt;
        if (e.thinkCd <= 0) enemyDecide(e);
      }
    }
  }

  function updateShells(dt) {
    for (const sh of s.shells) {
      if (sh.dead) continue;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;

      // Playfield bounds.
      if (sh.x < PLAY_X || sh.x > PLAY_X + PLAY_W || sh.y < PLAY_Y || sh.y > PLAY_Y + PLAY_H) {
        sh.dead = true;
        continue;
      }

      // Tile collision.
      const cx = Math.floor((sh.x - PLAY_X) / TILE);
      const cy = Math.floor((sh.y - PLAY_Y) / TILE);
      const tile = tileAt(cx, cy);
      if (tile === "B") {
        s.tiles[cy][cx] = ".";
        sh.dead = true;
        const c = cellCenter(cx, cy);
        burst(c.x, c.y, "#c97a4a", 7, 60);
        burst(c.x, c.y, "#7a3f22", 4, 45);
        if (sh.owner === "player") s.score += 10;
        continue;
      } else if (tile === "S") {
        sh.dead = true;
        burst(sh.x, sh.y, "#cfe0ef", 3, 35);
        continue;
      } else if (tile === "G") {
        sh.dead = true;
        if (sh.owner === "enemy") damageGenerator(GEN_DAMAGE);
        else burst(sh.x, sh.y, "#cfe0ef", 3, 35);
        if (s.mode !== "playing") return;
        continue;
      }

      // Tank collisions.
      if (sh.owner === "player") {
        let hit = false;
        for (const e of s.enemies) {
          if (!e.alive) continue;
          if (Math.abs(e.px - sh.x) < 10 && Math.abs(e.py - sh.y) < 10) {
            sh.dead = true;
            killEnemy(e);
            hit = true;
            break;
          }
        }
        if (hit) {
          if (s.mode !== "playing") return;
          continue;
        }
      } else {
        const p = s.player;
        if (p.alive && Math.abs(p.px - sh.x) < 9 && Math.abs(p.py - sh.y) < 9) {
          sh.dead = true;
          if (p.invuln <= 0) hitPlayer();
          if (s.mode !== "playing") return;
          continue;
        }
      }

      // Player shells can intercept enemy shells.
      if (sh.owner === "player") {
        for (const other of s.shells) {
          if (other.dead || other.owner !== "enemy") continue;
          if (Math.abs(other.x - sh.x) < 5 && Math.abs(other.y - sh.y) < 5) {
            other.dead = true;
            sh.dead = true;
            burst((sh.x + other.x) / 2, (sh.y + other.y) / 2, "#ffe27a", 5, 45);
            break;
          }
        }
      }
    }
    s.shells = s.shells.filter((sh) => !sh.dead);
  }

  function update(input, dt) {
    if (s.mode !== "playing") return;
    s.time += dt;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);
    if (s.genFlash > 0) s.genFlash = Math.max(0, s.genFlash - dt);

    // Spawning.
    s.spawnTimer -= dt;
    const active = s.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0);
    if (active < MAX_ACTIVE && s.spawned < TOTAL_ENEMIES && s.spawnTimer <= 0) {
      if (spawnEnemy()) {
        s.spawnTimer = 1.1;
      } else {
        s.spawnTimer = 0.25;
      }
    }

    updatePlayer(input, dt);
    updateEnemies(dt);
    if (s.mode !== "playing") return;
    updateShells(dt);
    if (s.mode !== "playing") return;

    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  // ---------- Rendering ----------

  function drawFloor(ctx) {
    ctx.fillStyle = "#242c26";
    ctx.fillRect(PLAY_X, PLAY_Y, PLAY_W, PLAY_H);
    // grid and dust patches
    ctx.fillStyle = "#2b352d";
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if ((r + c) % 2 === 0) ctx.fillRect(PLAY_X + c * TILE, PLAY_Y + r * TILE, TILE, TILE);
      }
    }
    ctx.fillStyle = "#1d241f";
    for (let i = 0; i <= COLS; i++) ctx.fillRect(PLAY_X + i * TILE, PLAY_Y, 1, PLAY_H);
    for (let j = 0; j <= ROWS; j++) ctx.fillRect(PLAY_X, PLAY_Y + j * TILE, PLAY_W, 1);
    // Little ground marks
    ctx.fillStyle = "#313d33";
    for (let i = 0; i < 22; i++) {
      const x = PLAY_X + ((i * 67 + 13) % (PLAY_W - 16)) + 4;
      const y = PLAY_Y + ((i * 43 + 9) % (PLAY_H - 16)) + 4;
      ctx.fillRect(x, y, 4, 2);
    }
  }

  function drawBrick(ctx, x, y) {
    ctx.fillStyle = "#7a3f22";
    ctx.fillRect(x + 1, y + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = "#b56b3a";
    ctx.fillRect(x + 2, y + 2, TILE - 4, 5);
    ctx.fillRect(x + 2, y + 9, TILE - 4, 4);
    ctx.fillRect(x + 2, y + 15, TILE - 4, 3);
    ctx.fillStyle = "#d68a4e";
    ctx.fillRect(x + 2, y + 2, TILE - 4, 2);
    ctx.fillRect(x + 4, y + 9, 6, 2);
    ctx.fillRect(x + 11, y + 15, 5, 2);
    ctx.fillStyle = "#5a2c17";
    ctx.fillRect(x + 9, y + 7, 2, 3);
    ctx.fillRect(x + 5, y + 13, 2, 3);
    ctx.fillRect(x + 14, y + 13, 2, 3);
  }

  function drawSteel(ctx, x, y) {
    ctx.fillStyle = "#3e4c60";
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = "#6e829c";
    ctx.fillRect(x, y, TILE, 2);
    ctx.fillRect(x, y, 2, TILE);
    ctx.fillStyle = "#28323f";
    ctx.fillRect(x, y + TILE - 2, TILE, 2);
    ctx.fillRect(x + TILE - 2, y, 2, TILE);
    ctx.fillStyle = "#19212b";
    ctx.fillRect(x + 4, y + 4, 2, 2);
    ctx.fillRect(x + TILE - 6, y + 4, 2, 2);
    ctx.fillRect(x + 4, y + TILE - 6, 2, 2);
    ctx.fillRect(x + TILE - 6, y + TILE - 6, 2, 2);
    ctx.fillStyle = "#52647a";
    ctx.fillRect(x + 7, y + 7, 6, 6);
  }

  function drawGenerator(ctx) {
    const gx = PLAY_X + 6 * TILE;
    const gy = PLAY_Y + 10 * TILE;
    const gw = 3 * TILE;
    const gh = TILE;
    // hazard base
    ctx.fillStyle = "#1a2128";
    ctx.fillRect(gx, gy, gw, gh);
    ctx.fillStyle = "#5a6475";
    ctx.fillRect(gx, gy + gh - 3, gw, 3);
    // three panels
    for (let i = 0; i < 3; i++) {
      const px = gx + i * TILE;
      ctx.fillStyle = "#2f3d4e";
      ctx.fillRect(px + 1, gy + 1, TILE - 2, gh - 4);
      ctx.fillStyle = "#485b70";
      ctx.fillRect(px + 1, gy + 1, TILE - 2, 2);
      ctx.fillStyle = "#1b2530";
      ctx.fillRect(px + 3, gy + 6, TILE - 6, 2);
      ctx.fillRect(px + 3, gy + 13, TILE - 6, 2);
      if (i !== 1) {
        // side vents with hazard stripes
        ctx.fillStyle = "#d9a13a";
        ctx.fillRect(px + 4, gy + 5, 3, 10);
        ctx.fillStyle = "#3a2a1a";
        ctx.fillRect(px + 4, gy + 8, 3, 2);
        ctx.fillRect(px + 4, gy + 13, 3, 2);
      }
    }
    // central reactor core
    const pulse = Math.floor(s.time * 5) % 2 === 0;
    const hpFrac = s.genHp / GEN_MAX_HP;
    const coreCol = s.genFlash > 0 ? "#ff5a4d" : hpFrac > 0.5 ? "#49c6e5" : hpFrac > 0.25 ? "#ffdd55" : "#ff7a3d";
    ctx.fillStyle = "#101820";
    ctx.fillRect(gx + 24, gy + 4, 12, 11);
    ctx.fillStyle = coreCol;
    ctx.fillRect(gx + 26, gy + 6, 8, 7);
    ctx.fillStyle = pulse ? "#e8fbff" : "#bff3ff";
    ctx.fillRect(gx + 28, gy + 8, 4, 3);
    // side coils
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(gx + 20, gy + 5, 3, 9);
    ctx.fillRect(gx + 37, gy + 5, 3, 9);

    // Health bar above the generator.
    const barW = 60;
    const barX = PLAY_X + 7 * TILE - barW / 2;
    const barY = gy - 14;
    ctx.fillStyle = "#0b1016";
    ctx.fillRect(barX - 1, barY - 1, barW + 2, 7);
    ctx.fillStyle = "#3a4a5e";
    ctx.fillRect(barX, barY, barW, 5);
    ctx.fillStyle = hpFrac > 0.55 ? "#69f0ae" : hpFrac > 0.25 ? "#ffdd55" : "#ff5a4d";
    ctx.fillRect(barX, barY, Math.round(barW * Math.max(0, hpFrac)), 5);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(barX, barY, Math.round(barW * Math.max(0, hpFrac)), 1);
  }

  function drawTank(ctx, cx, cy, dir, body, dark, light, invulnBlink) {
    if (invulnBlink) return;
    const x = Math.round(cx);
    const y = Math.round(cy);
    const vertical = dir === 0 || dir === 1;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x - 8, y + 6, 16, 3);
    // treads
    ctx.fillStyle = dark;
    if (vertical) {
      ctx.fillRect(x - 8, y - 7, 4, 14);
      ctx.fillRect(x + 4, y - 7, 4, 14);
    } else {
      ctx.fillRect(x - 7, y - 8, 14, 4);
      ctx.fillRect(x - 7, y + 4, 14, 4);
    }
    // tread notches
    ctx.fillStyle = light;
    if (vertical) {
      ctx.fillRect(x - 7, y - 5, 2, 2);
      ctx.fillRect(x - 7, y + 2, 2, 2);
      ctx.fillRect(x + 5, y - 5, 2, 2);
      ctx.fillRect(x + 5, y + 2, 2, 2);
    } else {
      ctx.fillRect(x - 5, y - 7, 2, 2);
      ctx.fillRect(x + 2, y - 7, 2, 2);
      ctx.fillRect(x - 5, y + 5, 2, 2);
      ctx.fillRect(x + 2, y + 5, 2, 2);
    }
    // hull
    ctx.fillStyle = body;
    if (vertical) ctx.fillRect(x - 4, y - 6, 8, 12);
    else ctx.fillRect(x - 6, y - 4, 12, 8);
    ctx.fillRect(x - 5, y - 5, 10, 10);
    ctx.fillStyle = light;
    ctx.fillRect(x - 4, y - 5, 7, 2);
    // turret
    ctx.fillStyle = body;
    ctx.fillRect(x - 3, y - 3, 6, 6);
    ctx.fillStyle = light;
    ctx.fillRect(x - 2, y - 3, 4, 2);
    // barrel
    ctx.fillStyle = dark;
    if (dir === 0) ctx.fillRect(x - 1, y - 11, 3, 9);
    else if (dir === 1) ctx.fillRect(x - 1, y + 2, 3, 9);
    else if (dir === 2) ctx.fillRect(x - 11, y - 1, 9, 3);
    else ctx.fillRect(x + 2, y - 1, 9, 3);
    ctx.fillStyle = light;
    if (dir === 0) ctx.fillRect(x, y - 11, 1, 4);
    else if (dir === 1) ctx.fillRect(x, y + 7, 1, 4);
    else if (dir === 2) ctx.fillRect(x - 11, y, 4, 1);
    else ctx.fillRect(x + 7, y, 4, 1);
    // light dot
    ctx.fillStyle = "#ffe27a";
    ctx.fillRect(x - 1, y - 1, 2, 2);
  }

  function drawHud(ctx) {
    ctx.fillStyle = "#0a1016";
    ctx.fillRect(0, 0, W, PLAY_Y);
    ctx.fillStyle = "#34465a";
    ctx.fillRect(0, PLAY_Y - 1, W, 1);

    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    // Generator HP bar.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.fillText("GEN", 4, 6);
    ctx.fillStyle = "#3a4a5e";
    ctx.fillRect(24, 6, 54, 8);
    const frac = s.genHp / GEN_MAX_HP;
    ctx.fillStyle = frac > 0.55 ? "#69f0ae" : frac > 0.25 ? "#ffdd55" : "#ff5a4d";
    ctx.fillRect(25, 7, Math.round(52 * Math.max(0, frac)), 6);
    ctx.fillStyle = "#cfe0ef";
    ctx.fillText(`${Math.ceil(s.genHp)}%`, 82, 6);

    // Enemy counter.
    ctx.fillStyle = "#ffcf5a";
    ctx.fillText(`ENEMY ${s.kills}/${TOTAL_ENEMIES}`, 116, 6);

    // Lives.
    for (let i = 0; i < 3; i++) {
      const lx = 180 + i * 10;
      ctx.fillStyle = i < s.lives ? "#7fd6b4" : "#34404f";
      ctx.fillRect(lx, 7, 8, 6);
      ctx.fillStyle = i < s.lives ? "#24483e" : "#2a3440";
      ctx.fillRect(lx + 3, 5, 2, 3);
    }

    // Score.
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(6, "0"), W - 4, 6);
  }

  function render(ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#070b0f";
    ctx.fillRect(0, 0, W, H);

    drawFloor(ctx);

    // Map tiles.
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = s.tiles[r][c];
        if (t === "B") drawBrick(ctx, PLAY_X + c * TILE, PLAY_Y + r * TILE);
        else if (t === "S") drawSteel(ctx, PLAY_X + c * TILE, PLAY_Y + r * TILE);
      }
    }

    drawGenerator(ctx);

    // Playfield frame.
    ctx.strokeStyle = "#46586e";
    ctx.lineWidth = 1;
    ctx.strokeRect(PLAY_X - 0.5, PLAY_Y - 0.5, PLAY_W + 1, PLAY_H + 1);

    // Enemy tanks.
    for (const e of s.enemies) {
      if (!e.alive) continue;
      const body = e.hue === 0 ? "#b5473d" : "#8a4a9a";
      const dark = e.hue === 0 ? "#5e221e" : "#44204c";
      const light = e.hue === 0 ? "#e87a6a" : "#c47ad6";
      drawTank(ctx, e.px, e.py, e.dir, body, dark, light, false);
    }

    // Player tank.
    const p = s.player;
    if (p.alive) {
      const blink = p.invuln > 0 && Math.floor(s.time * 18) % 2 === 0;
      drawTank(ctx, p.px, p.py, p.dir, "#4a9a80", "#24483e", "#7fd6b4", blink);
    }

    // Shells.
    for (const sh of s.shells) {
      if (sh.dead) continue;
      const x = Math.round(sh.x);
      const y = Math.round(sh.y);
      ctx.fillStyle = sh.owner === "player" ? "#ffe27a" : "#ff8a3d";
      if (sh.vx === 0) {
        ctx.fillRect(x - 2, y - 4, 4, 8);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - 1, y - 2, 2, 4);
      } else {
        ctx.fillRect(x - 4, y - 2, 8, 4);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x - 2, y - 1, 4, 2);
      }
    }

    // Particles.
    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0.2, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    drawHud(ctx);

    if (s.flash > 0) {
      ctx.globalAlpha = Math.min(1, s.flash * 2);
      ctx.fillStyle = "#0a1016";
      ctx.fillRect(82, 28, 156, 15);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(s.flashText, 160, 31);
      ctx.globalAlpha = 1;
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    return {
      state: s.mode,
      score: Math.floor(s.score),
      lives: s.lives,
      label: `GEN ${Math.ceil(s.genHp)}% ENEMIES ${s.kills}/${TOTAL_ENEMIES}`,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, update, render, getState };
}
