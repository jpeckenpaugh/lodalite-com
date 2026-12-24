// LDL-015 Sky Lancers
// Side-view aerial duel above a spiked cloud bank. D-pad Left/Right leans
// (accelerates) your sun-lancer. A flaps upward (tap or hold, short cooldown).
// B dives as a downward strike (short cooldown). Fly above a rival glider and
// strike while descending/diving to knock it out of the sky; touching one from
// the side or below, or touching the spike mist at the bottom, costs one of
// three lives and resets the duel positions. Defeat both rivals to win.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";

const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 22;

const FLOOR_Y = 224;
const CEIL_Y = 40;
const SIDE_MARGIN = 16;

const GRAVITY = 330;
const MAX_FALL = 240;
const FLAP_VY = -152;
const FLAP_COOLDOWN = 0.17;
const DIVE_VY = 232;
const DIVE_TIME = 0.32;
const DIVE_COOLDOWN = 0.42;
const MAX_VX = 128;
const DIVE_BOOST = 34;

const START_LIVES = 3;
const RIVAL_TOTAL = 2;
const PLAYER_HW = 8;
const PLAYER_HH = 6;
const HIT_DX = 16;
const HIT_DY = 11;

const SPAWN_X = 56;
const SPAWN_Y = 108;

const SPR_LANCER_A = [
  ".......gg....",
  "......gGGg...",
  ".....gWWWWg..",
  "ww..gWWWWWWe.",
  "WwwgWWWWWWWWo",
  ".WWgWWWWWWWo.",
  "..wwgWWWWW...",
  "....gg.ww....",
  ".....o..o....",
  "....oo..oo...",
];
const SPR_LANCER_B = [
  "......gg.....",
  ".....gGGg....",
  "....gWWWWg...",
  "...gWWWWWWe..",
  "wwgWWWWWWWWo.",
  "WwwgWWWWWWo..",
  ".WWwgWWWWW...",
  "..wwgg.ww....",
  ".....o..o....",
  "....oo..oo...",
];

const PAL_PLAYER = {
  g: "#173a5c",
  G: "#ffd76b",
  W: "#f7f3e3",
  w: "#bfe4ff",
  e: "#122033",
  o: "#ff9f43",
};
const PAL_RIVAL_1 = {
  g: "#2b1645",
  G: "#ff8fb0",
  W: "#a878ff",
  w: "#6d43d6",
  e: "#ffe27a",
  o: "#ffb347",
};
const PAL_RIVAL_2 = {
  g: "#3a1620",
  G: "#ffe27a",
  W: "#ff9266",
  w: "#c94c3a",
  e: "#fff1a8",
  o: "#ffd447",
};

const RIVAL_DEFS = [
  {
    homeX: 212,
    center: 98,
    amp: 26,
    omega: 1.35,
    phase: 0.4,
    speed: 58,
    homeDir: -1,
    palette: PAL_RIVAL_1,
    colors: ["#a878ff", "#6d43d6", "#ff8fb0", "#e6d8ff"],
  },
  {
    homeX: 264,
    center: 148,
    amp: 30,
    omega: 1.65,
    phase: 2.2,
    speed: 68,
    homeDir: -1,
    palette: PAL_RIVAL_2,
    colors: ["#ff9266", "#c94c3a", "#ffe27a", "#fff1a8"],
  },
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

function readAxisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") return input.axisX();
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & RIGHT ? 1 : 0) - (active & LEFT ? 1 : 0);
}

function drawSprite(ctx, rows, palette, x, y, scale = 1, flip = false) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      const cx = flip ? row.length - 1 - c : c;
      rect(ctx, x + cx * scale, y + r * scale, scale, scale, col);
    }
  }
}

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let lives;
  let message;
  let elapsed;
  let player;
  let rivals;
  let particles;
  let invuln;
  let flapCooldown;
  let diveCooldown;
  let flapAnim;
  let diveHoldLock;
  let hitFlash;

  const rivalsAlive = () => {
    let n = 0;
    for (const r of rivals) if (r.alive) n += 1;
    return n;
  };

  const rivalY = (r) => r.center + Math.sin(r.t * r.omega + r.phase) * r.amp;

  const spawnFeathers = (x, y, colors, count, power) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.3 + rng.next() * 0.9);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 15,
        life: 0.35 + rng.next() * 0.4,
        maxLife: 0.75,
        color: rng.pick(colors),
        size: rng.int(1, 3),
      });
    }
    if (particles.length > 140) particles.splice(0, particles.length - 140);
  };

  const resetRound = (invulnTime) => {
    player.x = SPAWN_X;
    player.y = SPAWN_Y;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.diving = false;
    player.diveTimer = 0;
    invuln = invulnTime;
    flapCooldown = 0;
    diveCooldown = 0;
    flapAnim = 0;
    diveHoldLock = 0;
    for (const r of rivals) {
      if (!r.alive) continue;
      r.x = r.homeX;
      r.dir = r.homeDir;
      r.t = 0;
      r.y = rivalY(r);
    }
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    lives = START_LIVES;
    message = "";
    elapsed = 0;
    particles = [];
    hitFlash = 0;
    invuln = 1;
    flapCooldown = 0;
    diveCooldown = 0;
    flapAnim = 0;
    diveHoldLock = 0;
    player = {
      x: SPAWN_X,
      y: SPAWN_Y,
      vx: 0,
      vy: 0,
      facing: 1,
      diving: false,
      diveTimer: 0,
    };
    rivals = RIVAL_DEFS.map((def) => ({
      ...def,
      x: def.homeX,
      y: def.center + Math.sin(def.phase) * def.amp,
      dir: def.homeDir,
      t: 0,
      alive: true,
    }));
  };

  const loseLife = () => {
    const oldX = player.x;
    const oldY = player.y;
    lives -= 1;
    hitFlash = 0.5;
    spawnFeathers(oldX, oldY, ["#bfe4ff", "#f7f3e3", "#ffd76b", "#ff9f43"], 12, 80);
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = "Wings clipped - the sky belongs to the rivals.";
      return;
    }
    resetRound(1.45);
  };

  const killRival = (rival) => {
    rival.alive = false;
    score += 100;
    spawnFeathers(rival.x, rival.y, rival.colors, 18, 100);
    player.vy = -122;
    player.diving = false;
    player.diveTimer = 0;
    invuln = Math.max(invuln, 0.4);
    flapAnim = 0.12;
    if (rivalsAlive() === 0) {
      score += 150 + lives * 50;
      state = "won";
      message = "Rivals routed - the skies are clear!";
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;

    if (invuln > 0) invuln -= dt;
    if (flapCooldown > 0) flapCooldown -= dt;
    if (diveCooldown > 0) diveCooldown -= dt;
    if (flapAnim > 0) flapAnim -= dt;
    if (diveHoldLock > 0) diveHoldLock -= dt;
    if (hitFlash > 0) hitFlash -= dt;

    // Rivals patrol horizontally (bouncing at the arena walls) and bob on a
    // smooth sine arc so a descending lancer can aim strikes from above.
    for (const r of rivals) {
      if (!r.alive) continue;
      r.t += dt;
      r.x += r.dir * r.speed * dt;
      if (r.x < 30) {
        r.x = 30;
        r.dir = 1;
      } else if (r.x > W - 30) {
        r.x = W - 30;
        r.dir = -1;
      }
      r.y = rivalY(r);
    }

    // ---- Player input ----
    const ax = readAxisX(input);
    if (ax > 0) player.facing = 1;
    else if (ax < 0) player.facing = -1;

    if (ax !== 0) {
      player.vx += (ax * MAX_VX - player.vx) * Math.min(1, dt * 8);
    } else {
      player.vx -= player.vx * Math.min(1, dt * 2.6);
    }

    // A: flap (tap or hold with a short cooldown). Holding A must not cancel a
    // dive, so held-A flapping pauses briefly after B; a fresh A tap can still
    // abort the dive. Flapping cancels an active dive.
    const wantFlap = isHit(input, A) || (isDown(input, A) && diveHoldLock <= 0);
    if (wantFlap && flapCooldown <= 0) {
      player.vy = Math.min(player.vy, FLAP_VY);
      flapCooldown = FLAP_COOLDOWN;
      flapAnim = 0.12;
      player.diving = false;
      player.diveTimer = 0;
      particles.push({
        x: player.x - player.facing * 9,
        y: player.y + 4,
        vx: -player.facing * (14 + rng.next() * 20),
        vy: 22 + rng.next() * 22,
        life: 0.28 + rng.next() * 0.2,
        maxLife: 0.5,
        color: rng.chance(0.5) ? "#bfe4ff" : "#f7f3e3",
        size: rng.int(1, 2),
      });
    }

    // B: dive strike (edge-triggered burst with cooldown).
    if (isHit(input, B) && diveCooldown <= 0 && !player.diving) {
      player.vy = DIVE_VY;
      player.diving = true;
      player.diveTimer = DIVE_TIME;
      diveCooldown = DIVE_COOLDOWN;
      diveHoldLock = DIVE_TIME;
      player.vx = Math.max(-MAX_VX - 12, Math.min(MAX_VX + 12, player.vx + player.facing * DIVE_BOOST));
      flapAnim = 0;
      spawnFeathers(player.x, player.y - 4, ["#ffd76b", "#fff1a8", "#bfe4ff"], 3, 34);
    }

    // Vertical motion.
    if (player.diving) {
      player.diveTimer -= dt;
      player.vy = DIVE_VY;
      if (player.diveTimer <= 0) {
        player.diving = false;
        player.vy = DIVE_VY * 0.72;
      }
    } else {
      player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Side walls.
    if (player.x < SIDE_MARGIN) {
      player.x = SIDE_MARGIN;
      if (player.vx < 0) player.vx = 0;
    } else if (player.x > W - SIDE_MARGIN) {
      player.x = W - SIDE_MARGIN;
      if (player.vx > 0) player.vx = 0;
    }

    // Ceiling.
    if (player.y < CEIL_Y) {
      player.y = CEIL_Y;
      if (player.vy < 0) player.vy = 0;
    }

    // Ground: spiked mist below FLOOR_Y.
    let justReset = false;
    if (player.y + PLAYER_HH >= FLOOR_Y) {
      player.y = FLOOR_Y - PLAYER_HH;
      if (invuln <= 0) {
        loseLife();
        if (state !== "playing") return;
        justReset = true;
      } else if (player.vy > 0) {
        player.vy = -105; // invulnerable bounce off the mist
        player.diving = false;
        player.diveTimer = 0;
      }
    }

    // ---- Rival collisions ----
    if (!justReset && invuln <= 0) {
      for (const r of rivals) {
        if (!r.alive) continue;
        const dx = r.x - player.x;
        const dy = r.y - player.y; // positive => rival is below player
        if (Math.abs(dx) >= HIT_DX || Math.abs(dy) >= HIT_DY) continue;
        const strikingFromAbove =
          (dy > 4 && (player.vy > 20 || player.diving)) || (dy > 10 && player.vy > -40);
        if (strikingFromAbove) {
          killRival(r);
          if (state !== "playing") return;
        } else {
          loseLife();
          if (state !== "playing") return;
          justReset = true;
          break;
        }
      }
    }

    // Particles (feathers, puffs).
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 42 * dt;
      p.vx -= p.vx * Math.min(1, dt * 1.1);
    }
    particles = particles.filter((p) => p.life > 0);
  };

  const drawSky = (ctx) => {
    const bands = [
      "#191437",
      "#221948",
      "#33205c",
      "#4b2868",
      "#6b336e",
      "#90426e",
      "#b95867",
      "#d47760",
    ];
    for (let i = 0; i < bands.length; i++) {
      rect(ctx, 0, HUD_H + i * 26, W, 26, bands[i]);
    }
    // Stars in the darker upper sky.
    for (let i = 0; i < 34; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = HUD_H + 2 + ((i * 37 + 5) % 92);
      const tw = Math.floor(elapsed * 2 + i * 0.6) % 5 === 0;
      rect(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, i % 4 === 0 ? "#ffd9c2" : tw ? "#f2ecff" : "#8f8ec4");
    }

    // Moon.
    const mx = 268;
    const my = 58;
    for (let dy = -16; dy <= 16; dy++) {
      const hw = Math.round(Math.sqrt(Math.max(0, 256 - dy * dy)));
      rect(ctx, mx - hw, my + dy, hw * 2, 1, "#f6dfae");
    }
    rect(ctx, mx - 8, my - 7, 5, 4, "#d8b784");
    rect(ctx, mx + 3, my + 1, 5, 4, "#d8b784");
    rect(ctx, mx - 2, my + 7, 3, 2, "#d8b784");
    rect(ctx, mx + 7, my - 9, 2, 2, "#d8b784");

    // Far peaks.
    const drawPeak = (cx, base, height, halfBase, color) => {
      for (let dy = 0; dy < height; dy++) {
        const hw = Math.round(((dy + 1) / height) * halfBase);
        rect(ctx, cx - hw, base - height + dy, hw * 2, 1, color);
      }
    };
    drawPeak(46, FLOOR_Y, 34, 46, "#241a40");
    drawPeak(128, FLOOR_Y, 46, 52, "#20173a");
    drawPeak(206, FLOOR_Y, 28, 42, "#241a40");
    drawPeak(296, FLOOR_Y, 40, 48, "#20173a");
    drawPeak(84, FLOOR_Y, 22, 36, "#2f1e4f");
    drawPeak(252, FLOOR_Y, 26, 40, "#2f1e4f");

    // Drifting wind streaks.
    for (let i = 0; i < 5; i++) {
      const speed = 18 + (i % 3) * 9;
      const span = W + 80;
      let wx = (i * 71 + elapsed * speed) % span;
      wx -= 40;
      const wy = 52 + i * 34;
      rect(ctx, Math.round(wx), wy, 24 + (i % 3) * 8, 1, "rgba(255,235,220,0.16)");
      rect(ctx, Math.round(wx) + 8, wy + 2, 12, 1, "rgba(255,235,220,0.1)");
    }
  };

  const drawGround = (ctx) => {
    rect(ctx, 0, FLOOR_Y, W, H - FLOOR_Y, "#1a0f28");
    // Jagged spike mist row; tips line up with the FLOOR_Y danger line.
    for (let k = 0; k < 10; k++) {
      const cx = 16 + k * 32 + (k % 2 === 0 ? 0 : 4);
      const col = k % 2 === 0 ? "#5a2563" : "#7a2f62";
      for (let dy = 0; dy < 15; dy++) {
        const hw = Math.round((dy / 14) * 17) + 1;
        rect(ctx, cx - hw, FLOOR_Y + dy, hw * 2, 1, col);
      }
      rect(ctx, cx - 1, FLOOR_Y, 3, 2, "#b4547f");
      rect(ctx, cx - 4, FLOOR_Y + 5, 3, 1, "#c46a92");
    }
    rect(ctx, 0, FLOOR_Y + 14, W, H - FLOOR_Y - 14, "#190e26");
    for (let i = 0; i < 8; i++) {
      const mx = (i * 47 + Math.floor(elapsed * 14)) % (W + 30) - 15;
      rect(ctx, mx, FLOOR_Y + 16 + (i % 3) * 2, 18, 2, "#3a1c48");
      rect(ctx, mx + 5, FLOOR_Y + 15 + (i % 3) * 2, 8, 1, "#6a2c60");
    }
  };

  const render = (ctx) => {
    clear(ctx, "#191437");
    drawSky(ctx);
    drawGround(ctx);

    // Rivals.
    for (const r of rivals) {
      if (!r.alive) continue;
      const frame = Math.floor(r.t * 10 + r.phase) % 2 === 0 ? SPR_LANCER_A : SPR_LANCER_B;
      const px = Math.round(r.x) - 13;
      const py = Math.round(r.y) - 10;
      // Soft shadow below in the mist direction.
      rect(ctx, px + 8, py + 22, 10, 2, "rgba(10,6,22,0.25)");
      drawSprite(ctx, frame, r.palette, px, py, 2, r.dir < 0);
      // Hostile eye glint.
      const eyeX = r.dir < 0 ? px + 8 : px + 16;
      rect(ctx, eyeX, py + 9 + (Math.floor(r.t * 4) % 2), 2, 2, "#fff1a8");
    }

    // Player.
    const blink = invuln > 0 && Math.floor(invuln * 20) % 2 === 0;
    if (!blink) {
      const useFlapFrame = flapAnim > 0;
      const frame = useFlapFrame ? SPR_LANCER_B : SPR_LANCER_A;
      const px = Math.round(player.x) - 13;
      const py = Math.round(player.y) - 10;
      if (player.diving) {
        // Speed streaks while diving.
        for (let i = 0; i < 3; i++) {
          const sx = px + 4 + i * 8;
          rect(ctx, sx, py - 12 - i * 3, 2, 9, "rgba(255,241,168,0.45)");
          rect(ctx, sx, py - 20 - i * 2, 1, 5, "rgba(191,228,255,0.35)");
        }
      }
      drawSprite(ctx, frame, PAL_PLAYER, px, py, 2, player.facing < 0);
      // Sun crest glint.
      const crestX = player.facing < 0 ? px + 12 : px + 12;
      rect(ctx, crestX, py + 2, 2, 2, Math.floor(elapsed * 6) % 2 === 0 ? "#fff1a8" : "#ffd76b");
    }

    // Feathers and particles.
    for (const p of particles) {
      const s = p.life < 0.12 ? 1 : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), s + 1, s, p.color);
    }

    // Hit flash frame.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, "#ff8a6b");
      rect(ctx, 0, H - 2, W, 2, "#ff8a6b");
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#0f1026");
    rect(ctx, 0, HUD_H - 2, W, 2, "#333a6e");
    rect(ctx, 0, HUD_H - 1, W, 1, "#5664b4");
    const alive = rivalsAlive();
    text(ctx, `RIVALS ${alive}/${RIVAL_TOTAL}`, 6, 12, {
      color: alive > 0 ? "#ffd76b" : "#a5f7ec",
      size: 8,
      align: "left",
    });
    // Life pips.
    for (let i = 0; i < START_LIVES; i++) {
      const on = i < lives;
      const px = 182 + i * 10;
      rect(ctx, px + 1, 5, 5, 1, on ? "#bfe4ff" : "#29304d");
      rect(ctx, px, 6, 7, 4, on ? "#6fb6ee" : "#29304d");
      rect(ctx, px + 2, 10, 3, 2, on ? "#3e7fc0" : "#29304d");
    }
    text(ctx, `SCORE ${score}`, W - 6, 12, { color: "#f4f1d0", size: 8, align: "right" });
    text(ctx, `LIVES ${lives}`, 144, 12, { color: lives <= 1 ? "#ff9b7a" : "#b9c4f0", size: 8, align: "center" });
  };

  const getState = () => ({
    state,
    score,
    lives,
    label: `RIVALS ${rivalsAlive()}/${RIVAL_TOTAL}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
