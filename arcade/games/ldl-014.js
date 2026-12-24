// LDL-014 Clocktower Climb
// Climb the inside of the clocktower in 60 seconds. D-pad Left/Right runs,
// Up/Down climbs ladders (or drops down them when standing at the top).
// A jumps; jumping is required to cross two platform gaps. Brass gears pace
// the ledges and loose cogs drop from the bell loft after a warning marker.
// Reach the bell at the top before the hour strikes. 3 lives, brief i-frames.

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
const HUD_H = 22;

const TIME_LIMIT = 60;
const START_LIVES = 3;

const RUN_SPEED = 86;
const CLIMB_SPEED = 64;
const JUMP_SPEED = 205;
const GRAVITY = 600;
const MAX_FALL = 300;
const COYOTE_TIME = 0.07;
const JUMP_BUFFER = 0.11;
const HIT_INVULN = 1.6;
const HIT_STUN = 0.2;
const PLAYER_HALF_W = 4;
const PLAYER_H = 14;

const BELL = { x: 136, y: 60 };

const PLATFORMS = [
  { x1: 0, x2: 320, top: 230, kind: "floor" },
  { x1: 24, x2: 146, top: 194, kind: "wood" },
  { x1: 172, x2: 304, top: 188, kind: "wood" },
  { x1: 206, x2: 304, top: 150, kind: "wood" },
  { x1: 150, x2: 244, top: 116, kind: "plank" },
  { x1: 34, x2: 132, top: 106, kind: "wood" },
  { x1: 74, x2: 196, top: 60, kind: "bell" },
];

const LADDERS = [
  { x: 72, y1: 194, y2: 230 },
  { x: 282, y1: 150, y2: 188 },
  { x: 222, y1: 116, y2: 150 },
  { x: 92, y1: 60, y2: 106 },
];

const GEAR_DEFS = [
  { x1: 94, x2: 134, y: 186, r: 8, speed: 40, dir: 1, frame: 0 },
  { x1: 238, x2: 270, y: 142, r: 8, speed: 52, dir: -1, frame: 3 },
  { x1: 166, x2: 206, y: 108, r: 8, speed: 46, dir: 1, frame: 5 },
];

const COG_COLS = [44, 100, 156, 212, 268];

const SPR_CLIMBER = [
  "...cccc...",
  "..cccccc..",
  "..cCCCCc..",
  "..ssssss..",
  "..sessse..",
  "..ssssss..",
  "...ssss...",
  "..rrrrrr..",
  ".tCCCCCCt.",
  ".tCCCCCCt.",
  "..CCCCCC..",
  "..CCCCCC..",
  "..pp..pp..",
  ".ppp..ppp.",
];
const PAL_CLIMBER = {
  c: "#2f8f7e",
  C: "#e7dcc0",
  s: "#eab98d",
  e: "#1b1712",
  r: "#e07a3f",
  t: "#c9b58f",
  p: "#4a3020",
};

// Precompute gear rotation frames at module load (no runtime randomness).
function makeGearFrames(size, teeth) {
  const frames = [];
  const radius = (size - 1) / 2;
  for (let f = 0; f < 8; f++) {
    const rot = (f * ((Math.PI * 2) / teeth)) / 8;
    const rows = [];
    for (let py = -radius; py <= radius; py++) {
      let row = "";
      for (let px = -radius; px <= radius; px++) {
        const r = Math.hypot(px, py);
        const rn = r / radius;
        const a = Math.atan2(py, px) + rot;
        let ch = ".";
        if (rn <= 0.95) {
          if (rn > 0.6) ch = Math.cos(a * teeth) > -0.12 ? "b" : ".";
          else if (rn > 0.2) ch = Math.cos(a * 4) > 0.2 ? "b" : ".";
          else ch = "h";
        }
        row += ch;
      }
      rows.push(row);
    }
    frames.push(rows);
  }
  return frames;
}
const GEAR_FRAMES = makeGearFrames(17, 8);
const COG_FRAMES = makeGearFrames(9, 6);
const PAL_GEAR = { b: "#d2a144", h: "#ffe9a8" };
const PAL_COG = { b: "#e07a4a", h: "#ffd6a0" };

// Dim clock face backdrop (generated once).
function makeClockFace() {
  const size = 23;
  const c = (size - 1) / 2;
  const rows = [];
  for (let y = 0; y < size; y++) {
    let row = "";
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      const d = Math.hypot(dx, dy);
      let ch = ".";
      if (d <= 11.0) {
        if (d > 9.6) ch = "r";
        else if (d > 8.3 && d <= 9.6) ch = ".";
        else {
          ch = "f";
          const cardinal = (Math.abs(dx) < 0.7 && Math.abs(dy) > 5.6) || (Math.abs(dy) < 0.7 && Math.abs(dx) > 5.6);
          const diagonal =
            Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.6 && Math.abs(dx) > 4.6 && Math.abs(dx) < 6.2;
          if (cardinal || diagonal) ch = "t";
        }
      }
      row += ch;
    }
    rows.push(row);
  }
  return rows;
}
const CLOCK_FACE = makeClockFace();
const PAL_CLOCK = { r: "#3b3056", f: "#221b35", t: "#5a4a85" };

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

function drawSprite(ctx, rows, palette, x, y, scale = 1) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      rect(ctx, x + c * scale, y + r * scale, scale, scale, col);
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
  let player;
  let gears;
  let warnings;
  let cogs;
  let particles;
  let invuln;
  let stun;
  let jumpBuffer;
  let coyote;
  let cogTimer;
  let hitFlash;
  let lastTier;
  let minFeetY;
  let bellRing;

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    lives = START_LIVES;
    timeLeft = TIME_LIMIT;
    message = "";
    elapsed = 0;
    player = {
      x: 44,
      y: 230,
      vx: 0,
      vy: 0,
      onGround: true,
      climbing: null,
    };
    gears = GEAR_DEFS.map((g) => ({ ...g, x: g.x1 }));
    warnings = [];
    cogs = [];
    particles = [];
    invuln = 0;
    stun = 0;
    jumpBuffer = 0;
    coyote = 0;
    cogTimer = 1.7;
    hitFlash = 0;
    lastTier = 0;
    minFeetY = player.y;
    bellRing = 0;
  };

  const spawnSparks = (x, y, colors, count, power) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.3 + rng.next() * 0.9);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        life: 0.25 + rng.next() * 0.3,
        color: rng.pick(colors),
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 100) particles.splice(0, particles.length - 100);
  };

  const hurtPlayer = (sourceX) => {
    if (invuln > 0 || state !== "playing") return;
    lives -= 1;
    hitFlash = 0.4;
    stun = HIT_STUN;
    invuln = HIT_INVULN;
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = "The clocktower claimed you.";
      return;
    }
    const away = player.x >= sourceX ? 1 : -1;
    player.x = Math.max(6, Math.min(W - 6, player.x + away * 9));
    player.y -= 2;
    player.onGround = false;
    player.climbing = null;
    player.vy = -92;
    spawnSparks(player.x, player.y - 7, ["#ffd447", "#ff8a6b", "#fff1a8"], 8, 60);
  };

  const platformUnder = (x, feetY) => {
    let best = null;
    for (const p of PLATFORMS) {
      if (x + 2 > p.x1 && x - 2 < p.x2 && Math.abs(feetY - p.top) <= 0.75) {
        if (!best || p.top < best.top) best = p;
      }
    }
    return best;
  };

  const platformLanding = (x, prevY, newY) => {
    let best = null;
    for (const p of PLATFORMS) {
      if (x + 2 > p.x1 && x - 2 < p.x2 && prevY <= p.top + 0.01 && newY >= p.top) {
        if (!best || p.top < best.top) best = p;
      }
    }
    return best;
  };

  const ladderAt = (x, feetY, mode) => {
    for (const l of LADDERS) {
      if (Math.abs(x - l.x) > 7) continue;
      if (mode === "bottom" && Math.abs(feetY - l.y2) <= 1.5) return l;
      if (mode === "top" && Math.abs(feetY - l.y1) <= 1.5) return l;
    }
    return null;
  };

  const bellHit = () => {
    return (
      player.y <= BELL.y + 0.6 &&
      player.y > 34 &&
      player.x + PLAYER_HALF_W > 124 &&
      player.x - PLAYER_HALF_W < 148
    );
  };

  const winGame = () => {
    state = "won";
    bellRing = 1;
    score += 300 + Math.ceil(Math.max(0, timeLeft)) * 20;
    message = "Bell rung! The tower is yours.";
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    timeLeft -= dt;

    if (invuln > 0) invuln -= dt;
    if (stun > 0) stun -= dt;
    if (hitFlash > 0) hitFlash -= dt;
    if (coyote > 0) coyote -= dt;

    // Gears patrol their ledges.
    for (const g of gears) {
      g.x += g.dir * g.speed * dt;
      if (g.x < g.x1) {
        g.x = g.x1;
        g.dir = 1;
      } else if (g.x > g.x2) {
        g.x = g.x2;
        g.dir = -1;
      }
      g.frame += g.dir * dt * 12;
    }

    // Loose cogs: warning marker first, then drop straight down the shaft.
    cogTimer -= dt;
    if (cogTimer <= 0) {
      cogTimer = 2.2 + rng.next() * 0.4;
      warnings.push({ x: rng.pick(COG_COLS), timer: 0.55 });
    }
    for (const w of warnings) w.timer -= dt;
    for (const w of warnings) {
      if (w.timer <= 0) {
        cogs.push({ x: w.x, y: HUD_H + 8, vy: 82, frame: rng.next() * 8, dir: rng.chance(0.5) ? 1 : -1 });
      }
    }
    warnings = warnings.filter((w) => w.timer > 0);
    for (const c of cogs) {
      c.y += c.vy * dt;
      c.frame += c.dir * dt * 14;
      if (c.y > 232) {
        c.dead = true;
        spawnSparks(c.x, 228, ["#d2a144", "#ffe9a8", "#8a6226"], 5, 46);
      }
    }

    // ---- Player input ----
    if (stun <= 0 && isHit(input, A)) jumpBuffer = JUMP_BUFFER;
    const holdUp = stun <= 0 && (isDown(input, UP) || isHit(input, UP));
    const holdDown = stun <= 0 && (isDown(input, DOWN) || isHit(input, DOWN));
    const axisX = stun > 0 ? 0 : readAxisX(input);

    // ---- Climbing ----
    if (player.climbing) {
      const lad = player.climbing;
      if (stun > 0) {
        player.climbing = null;
        player.onGround = false;
        player.vy = 0;
      } else if (jumpBuffer > 0) {
        // Jump off the ladder.
        player.climbing = null;
        player.onGround = false;
        player.vy = -JUMP_SPEED;
        player.vx = axisX * RUN_SPEED;
        jumpBuffer = 0;
        coyote = 0;
      } else {
        const dx = lad.x - player.x;
        if (Math.abs(dx) > 0.1) {
          const step = Math.min(Math.abs(dx), 150 * dt);
          player.x += Math.sign(dx) * step;
        }
        const dirY = (holdDown ? 1 : 0) - (holdUp ? 1 : 0);
        player.y += dirY * CLIMB_SPEED * dt;
        player.vy = 0;
        if (player.y <= lad.y1) {
          player.y = lad.y1;
          player.x = lad.x;
          player.climbing = null;
          player.onGround = true;
          player.vy = 0;
        } else if (player.y >= lad.y2) {
          player.y = lad.y2;
          player.x = lad.x;
          player.climbing = null;
          player.onGround = true;
          player.vy = 0;
        }
      }
    }

    // ---- Standing, running, jumping, falling ----
    if (!player.climbing) {
      if (player.onGround) {
        const support = platformUnder(player.x, player.y);
        if (!support) {
          player.onGround = false;
          coyote = COYOTE_TIME;
        } else {
          player.y = support.top;
          if (stun <= 0) {
            if (holdUp) {
              const lad = ladderAt(player.x, player.y, "bottom");
              if (lad) {
                player.climbing = lad;
                player.onGround = false;
                player.vy = 0;
                player.y -= 0.5;
              }
            } else if (holdDown) {
              const lad = ladderAt(player.x, player.y, "top");
              if (lad) {
                player.climbing = lad;
                player.onGround = false;
                player.vy = 0;
                player.x = lad.x;
                player.y += 0.5;
              }
            }
          }
        }
      }

      if (!player.climbing) {
        if (jumpBuffer > 0 && stun <= 0 && (player.onGround || coyote > 0)) {
          player.vy = -JUMP_SPEED;
          player.onGround = false;
          player.climbing = null;
          jumpBuffer = 0;
          coyote = 0;
          spawnSparks(player.x, player.y, ["#c9b58f", "#8f806a"], 3, 26);
        }

        player.vx = axisX * RUN_SPEED;
        player.x += player.vx * dt;
        player.x = Math.max(6, Math.min(W - 6, player.x));

        if (player.onGround) {
          const support = platformUnder(player.x, player.y);
          if (!support) {
            player.onGround = false;
            coyote = COYOTE_TIME;
          } else {
            player.y = support.top;
          }
        }

        if (!player.onGround) {
          const prevY = player.y;
          player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);
          player.y += player.vy * dt;
          if (player.vy >= 0) {
            const landed = platformLanding(player.x, prevY, player.y);
            if (landed) {
              const fallSpeed = player.vy;
              player.y = landed.top;
              player.vy = 0;
              player.onGround = true;
              coyote = 0;
              if (fallSpeed > 120) {
                spawnSparks(player.x, player.y, ["#c9b58f", "#8f806a"], 4, 30);
              }
            }
          }
        }
      }
    }

    if (jumpBuffer > 0) jumpBuffer -= dt;

    // ---- Progress score for gaining new height ----
    if (player.y < minFeetY) minFeetY = player.y;
    const tier = Math.max(0, Math.floor((230 - minFeetY) / 12));
    if (tier > lastTier) {
      score += (tier - lastTier) * 15;
      lastTier = tier;
    }

    // ---- Bell ----
    if (bellHit()) {
      winGame();
      return;
    }

    // ---- Hazard collisions ----
    if (invuln <= 0) {
      for (const g of gears) {
        const nx = Math.max(player.x - PLAYER_HALF_W, Math.min(g.x, player.x + PLAYER_HALF_W));
        const ny = Math.max(player.y - PLAYER_H, Math.min(g.y, player.y));
        const dx = g.x - nx;
        const dy = g.y - ny;
        if (dx * dx + dy * dy <= 7.2 * 7.2) {
          hurtPlayer(g.x);
          break;
        }
      }
      if (invuln <= 0) {
        for (const c of cogs) {
          if (c.dead) continue;
          if (
            Math.abs(c.x - player.x) < 4 + PLAYER_HALF_W &&
            c.y + 4 > player.y - PLAYER_H &&
            c.y - 4 < player.y
          ) {
            c.dead = true;
            spawnSparks(c.x, c.y, ["#e07a4a", "#ffd6a0", "#8a6226"], 6, 55);
            hurtPlayer(c.x);
            break;
          }
        }
      }
    }
    cogs = cogs.filter((c) => !c.dead);

    // Particles update.
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
    }
    particles = particles.filter((p) => p.life > 0);

    // Timer.
    if (state === "playing" && timeLeft <= 0) {
      timeLeft = 0;
      state = "over";
      message = "The hour struck - out of time.";
    }
  };

  const drawPlatform = (ctx, p) => {
    const w = p.x2 - p.x1;
    const y = p.top;
    const h = p.kind === "floor" ? 10 : 7;
    rect(ctx, p.x1, y + 2, w, h, "#24160f");
    rect(ctx, p.x1, y, w, 3, p.kind === "bell" ? "#c9a26a" : "#d09a56");
    rect(ctx, p.x1, y + 3, w, 2, "#8f5f32");
    rect(ctx, p.x1, y + 5, w, 2, "#5a3a20");
    for (let x = p.x1 + 12; x < p.x2 - 4; x += 18) {
      rect(ctx, x, y, 1, h, "#4a2f1a");
      rect(ctx, x + 6, y, 6, 1, "#f0c684");
    }
    rect(ctx, p.x1, y, 2, h, "#3a4050");
    rect(ctx, p.x2 - 2, y, 2, h, "#3a4050");
    rect(ctx, p.x1 + 2, y + h, 3, 2, "#2a2f3a");
    rect(ctx, p.x2 - 5, y + h, 3, 2, "#2a2f3a");
  };

  const drawLadder = (ctx, l) => {
    rect(ctx, l.x - 7, l.y1, 2, l.y2 - l.y1, "#8f5f32");
    rect(ctx, l.x + 5, l.y1, 2, l.y2 - l.y1, "#8f5f32");
    rect(ctx, l.x - 7, l.y1, 1, l.y2 - l.y1, "#c48c52");
    rect(ctx, l.x + 5, l.y1, 1, l.y2 - l.y1, "#c48c52");
    for (let y = l.y1 + 4; y < l.y2; y += 5) {
      rect(ctx, l.x - 6, y, 12, 2, "#d6a25c");
      rect(ctx, l.x - 6, y + 1, 12, 1, "#8f5f32");
    }
  };

  const drawBell = (ctx) => {
    const bx = BELL.x + (bellRing > 0 ? Math.round(Math.sin(elapsed * 20 + 1)) * 2 : 0);
    // Support bracket.
    rect(ctx, bx - 13, 30, 26, 3, "#3a4050");
    rect(ctx, bx - 10, 33, 3, 4, "#2a2f3a");
    rect(ctx, bx + 7, 33, 3, 4, "#2a2f3a");
    // Crown loop.
    rect(ctx, bx - 2, 33, 4, 3, "#8a6226");
    rect(ctx, bx - 1, 34, 2, 1, "#ffe9a8");
    // Bell dome.
    rect(ctx, bx - 4, 36, 8, 3, "#c9973b");
    rect(ctx, bx - 3, 36, 3, 2, "#ffe9a8");
    rect(ctx, bx - 7, 39, 14, 4, "#d2a144");
    rect(ctx, bx - 5, 39, 3, 4, "#ffe9a8");
    rect(ctx, bx - 9, 43, 18, 5, "#c9973b");
    rect(ctx, bx - 7, 43, 3, 5, "#ffe9a8");
    rect(ctx, bx - 11, 48, 22, 4, "#d2a144");
    rect(ctx, bx - 9, 48, 3, 4, "#fff1b8");
    rect(ctx, bx - 11, 52, 22, 3, "#8a6226");
    rect(ctx, bx - 2, 55, 4, 4, "#8a6226");
    rect(ctx, bx - 3, 58, 6, 2, "#ffe9a8");
    // Sparkle glint.
    if (Math.floor(elapsed * 3) % 2 === 0) rect(ctx, bx - 8, 45, 2, 2, "#ffffff");
  };

  const render = (ctx) => {
    clear(ctx, "#120e1c");

    // Stone wall bands.
    const wall = ["#120e1c", "#151021", "#171226", "#1a142b"];
    for (let i = 0; i < 10; i++) {
      rect(ctx, 0, HUD_H + i * 22, W, 22, wall[i % wall.length]);
    }
    // Brick seams.
    for (let row = 0; row < 10; row++) {
      const y = HUD_H + row * 22;
      rect(ctx, 0, y, W, 1, "#201830");
      const off = row % 2 === 0 ? 0 : 20;
      for (let x = off; x < W; x += 40) rect(ctx, x, y, 1, 22, "#1c152b");
    }
    // Side pillars.
    rect(ctx, 0, HUD_H, 10, H - HUD_H, "#1d1528");
    rect(ctx, 10, HUD_H, 2, H - HUD_H, "#2e213c");
    rect(ctx, W - 10, HUD_H, 10, H - HUD_H, "#1d1528");
    rect(ctx, W - 12, HUD_H, 2, H - HUD_H, "#2e213c");
    for (let y = HUD_H + 16; y < H; y += 34) {
      rect(ctx, 0, y, 12, 2, "#2a1f38");
      rect(ctx, W - 12, y, 12, 2, "#2a1f38");
    }

    // Big clock face behind everything.
    drawSprite(ctx, CLOCK_FACE, PAL_CLOCK, 160 - 34, 40, 3);
    // Hands (minute + second) drawn as pixel lines.
    const cx = 160;
    const cy = 74;
    const drawHand = (angle, len, color, thick) => {
      for (let i = 2; i < len; i++) {
        const px = Math.round(cx + Math.sin(angle) * i);
        const py = Math.round(cy - Math.cos(angle) * i);
        rect(ctx, px, py, thick, thick, color);
      }
    };
    drawHand(-0.9 + elapsed * 0.015, 14, "#8f7fc4", 2);
    drawHand(0.5 + elapsed * 0.1, 21, "#6f61a0", 1);
    drawHand(elapsed * 1.6, 23, "#b4544e", 1);
    rect(ctx, cx - 2, cy - 2, 4, 4, "#c9a26a");

    // Hanging chains.
    for (let i = 0; i < 6; i++) {
      const chx = 30 + i * 52;
      const chy = HUD_H + ((i * 7) % 9);
      rect(ctx, chx, chy, 1, 8 + (i % 3) * 3, "#322848");
      rect(ctx, chx, chy + 4, 2, 2, "#43365e");
    }

    // Platform ladders first so platforms overlap their tops.
    for (const l of LADDERS) drawLadder(ctx, l);

    // Warning markers at the bell loft before cogs fall.
    for (const w of warnings) {
      const blink = Math.floor(w.timer * 16) % 2 === 0;
      const col = blink ? "#ffd447" : "#ff8a5b";
      rect(ctx, w.x - 1, HUD_H + 2, 3, 4, col);
      rect(ctx, w.x - 3, HUD_H + 6, 7, 2, col);
      rect(ctx, w.x - 5, HUD_H + 8, 11, 2, col);
    }

    // Bell and bell platform area.
    drawBell(ctx);

    // Gears on ledges.
    for (const g of gears) {
      const f = ((Math.floor(g.frame) % 8) + 8) % 8;
      drawSprite(ctx, GEAR_FRAMES[f], PAL_GEAR, Math.round(g.x) - 8, Math.round(g.y) - 8);
    }

    // Platforms.
    for (const p of PLATFORMS) drawPlatform(ctx, p);

    // Falling cogs (in front of platforms so collisions stay readable).
    for (const c of cogs) {
      const f = ((Math.floor(c.frame) % 8) + 8) % 8;
      rect(ctx, Math.round(c.x) - 1, Math.round(c.y) - 12, 2, 8, "rgba(224,122,74,0.35)");
      drawSprite(ctx, COG_FRAMES[f], PAL_COG, Math.round(c.x) - 4, Math.round(c.y) - 4);
    }

    // Particles.
    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }

    // Player.
    const blink = invuln > 0 && Math.floor(invuln * 18) % 2 === 0;
    if (!blink) {
      const px = Math.round(player.x) - 5;
      const py = Math.round(player.y) - PLAYER_H;
      const climbBob = player.climbing ? (Math.floor(elapsed * 8) % 2) : 0;
      drawSprite(ctx, SPR_CLIMBER, PAL_CLIMBER, px, py + (climbBob ? 1 : 0));
      if (player.climbing) {
        // Little alternating hand nubs on the ladder rungs.
        const handY = py + 8 + (climbBob ? 2 : 0);
        rect(ctx, px - 1, handY, 2, 2, "#eab98d");
        rect(ctx, px + 9, handY + (climbBob ? -2 : 2), 2, 2, "#eab98d");
      }
    }

    // Hit flash.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, "#ff8a6b");
      rect(ctx, 0, H - 2, W, 2, "#ff8a6b");
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#130f1d");
    rect(ctx, 0, HUD_H - 2, W, 2, "#3c2e57");
    rect(ctx, 0, HUD_H - 1, W, 1, "#66528f");
    const secs = Math.ceil(Math.max(0, timeLeft));
    const urgent = timeLeft <= 10;
    text(ctx, `TIME ${secs}`, 6, 12, {
      color: urgent && Math.floor(elapsed * 6) % 2 === 0 ? "#ff8a6b" : "#ffe27a",
      size: 8,
      align: "left",
    });
    // Life pips in the middle.
    for (let i = 0; i < START_LIVES; i++) {
      const on = i < lives;
      const px = 136 + i * 10;
      rect(ctx, px, 6, 6, 6, on ? "#e07a3f" : "#2b2438");
      rect(ctx, px + 1, 5, 4, 8, on ? "#e07a3f" : "#2b2438");
      rect(ctx, px + 2, 7, 2, 2, on ? "#ffd6a0" : "#2b2438");
    }
    text(ctx, `LIVES ${lives}`, W - 6, 12, {
      color: lives <= 1 ? "#ff9b7a" : "#e6dcc8",
      size: 8,
      align: "right",
    });
  };

  const getState = () => ({
    state,
    score,
    lives,
    time: Math.max(0, Math.round(timeLeft * 10) / 10),
    label: `TIME ${Math.ceil(Math.max(0, timeLeft))}  LIVES ${lives}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
