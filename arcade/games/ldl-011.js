// LDL-011 Garden Siege
// Segmented pests zigzag down through the greenhouse beds toward three
// seedlings. Move the gardener with the D-pad and fire seed pellets upward
// with A (hold or tap). Hitting a middle joint splits a pest: the head keeps
// going and the tail becomes its own pest. Clear every pest segment before
// all three seedlings are eaten to win.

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

const PLAY_MIN_X = 12;
const PLAY_MAX_X = W - 12;
const PLAY_MIN_Y = 158;
const PLAY_MAX_Y = 200;
const PLAYER_SPEED = 112;

const LANE_MIN = 14;
const LANE_MAX = W - 14;
const GROUND_Y = 194;
const DROP_H = 10;
const DROP_TIME = 0.16;
const BODY_SPACING = 8;
const GROUND_SPEED = 26;
const FEAST_PAUSE = 0.9;

const BULLET_SPEED = 268;
const BULLET_MAX = 3;
const FIRE_COOLDOWN = 0.17;
const HIT_HALF_W = 7.5;
const HIT_HALF_H = 8.5;

const START_SEEDLINGS = 3;
const SEEDLING_X = [52, 160, 268];
const SEEDLING_Y = 232;

const SPR_PLAYER = [
  "....HHHHHH.....",
  "...HHHHHHHH....",
  "..HHhhhhhhHH...",
  "....ssssss.....",
  "...sesssses....",
  "...ssssssss....",
  "....sBBBBs.....",
  "...tBBBBBBt....",
  "..stBBBBBBts...",
  "..stBBBBBBts...",
  "..g.BBBBBB.g...",
  "....BBBBBB.....",
  "....pp..pp.....",
  "...ppp..ppp....",
];
const PAL_PLAYER = {
  H: "#e8c45a",
  h: "#b98b32",
  s: "#f0c39a",
  e: "#1b2317",
  B: "#2e8f7c",
  b: "#226b5c",
  t: "#4fbfa6",
  g: "#f4efe2",
  p: "#5a3a22",
};

const SPR_SEED_SPROUT = [
  "..l...l..",
  ".lLl.lLl.",
  "..lLlLl..",
  "...lLl...",
  "....l....",
  "....L....",
  "....L....",
  "....L....",
  "....L....",
];
const PAL_SEED_ALIVE = {
  l: "#5fd35f",
  L: "#2f8f45",
};

const SPR_SEED_DEAD = [
  ".........",
  ".........",
  "....b....",
  "...b.b...",
  "..b...b..",
  "....b....",
  "....b....",
  "....b....",
  "...bbb...",
];
const PAL_SEED_DEAD = {
  b: "#6b5236",
};

const SPR_HEAD = [
  "a..........a",
  ".a........a.",
  "..oooooooo..",
  ".oyyooooyyo.",
  "oyyooooooyyo",
  "oooooooooooo",
  "omoooooooomo",
  ".oooooooooo.",
  "..oo....oo..",
];
const PAL_HEAD = {
  o: "#7fdc4a",
  y: "#f7f7d8",
  m: "#f08a2e",
  a: "#f08a2e",
};
const PAL_HEAD_DARK = {
  o: "#4aa83e",
  a: "#c96a20",
};

const SPR_BODY = [
  ".oooooo.",
  "ooglygoo",
  "oglggglo",
  "oggggggo",
  "oggggggo",
  "ooglggoo",
  ".oooooo.",
];
const PAL_BODY = {
  o: "#1f4a25",
  g: "#7fdc4a",
  l: "#c6f27c",
  y: "#b56cff",
};

const SPR_PLANT_A = [
  "..g..",
  ".gGg.",
  "..s..",
  "g.s.g",
  ".gsg.",
];
const SPR_PLANT_B = [
  "..p..",
  ".pPp.",
  "..s..",
  ".gGg.",
  "..s..",
];
const SPR_PLANT_C = [
  "..g..",
  "..g..",
  "g.g.g",
  ".gGg.",
  "..s..",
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

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") return input.axisY();
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & DOWN ? 1 : 0) - (active & UP ? 1 : 0);
}

function drawSprite(ctx, rows, palette, x, y, flip = false) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === "." || ch === " ") continue;
      const col = palette[ch];
      if (!col) continue;
      const cx = flip ? row.length - 1 - c : c;
      rect(ctx, x + cx, y + r, 1, 1, col);
    }
  }
}

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let message;
  let player;
  let bullets;
  let chains;
  let seedlings;
  let particles;
  let fireCooldown;
  let dangerFlash;
  let elapsed;
  let nextChainId;

  const aliveSeedlings = () => {
    let n = 0;
    for (const s of seedlings) if (s.alive) n += 1;
    return n;
  };

  const spawnBurst = (x, y, colors, count, power = 60) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.35 + rng.next() * 0.9);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 18,
        life: 0.3 + rng.next() * 0.35,
        maxLife: 0.65,
        color: rng.pick(colors),
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 140) particles.splice(0, particles.length - 140);
  };

  const makeChain = (x, y, count, dir, zigTimer, speed) => {
    const segs = [];
    for (let i = 0; i < count; i++) {
      segs.push({ x: x - dir * i * BODY_SPACING, y });
    }
    return {
      id: nextChainId++,
      segs,
      dir,
      speed,
      zigTimer,
      dropping: false,
      dropTime: 0,
      dropFrom: y,
      dropTo: y,
      ground: false,
      feastTimer: 0,
      dead: false,
      wiggle: rng.next() * 4,
    };
  };

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = 0;
    message = "";
    elapsed = 0;
    fireCooldown = 0;
    dangerFlash = 0;
    nextChainId = 1;
    player = { x: W / 2, y: 194 };
    bullets = [];
    particles = [];
    seedlings = SEEDLING_X.map((x) => ({ x, y: SEEDLING_Y, alive: true, eatFlash: 0 }));
    chains = [];
    chains.push(makeChain(88, 46, 7, 1, 0.46 + rng.next() * 0.1, 44 + rng.int(0, 4)));
    chains.push(makeChain(246, 64, 5, -1, 0.62 + rng.next() * 0.12, 42 + rng.int(0, 4)));
  };

  const startDrop = (chain) => {
    const head = chain.segs[0];
    if (!head) return;
    if (head.y >= GROUND_Y - 0.01) {
      head.y = GROUND_Y;
      chain.ground = true;
      chain.dropping = false;
      return;
    }
    chain.dropping = true;
    chain.dropTime = 0;
    chain.dropFrom = head.y;
    chain.dropTo = Math.min(GROUND_Y, head.y + DROP_H);
  };

  const eatSeedling = (chain, seed) => {
    seed.alive = false;
    seed.eatFlash = 0.6;
    // The pest stays in the garden after feeding, so it still has to be shot.
    chain.feastTimer = FEAST_PAUSE;
    dangerFlash = 0.5;
    spawnBurst(seed.x, seed.y - 20, ["#9ee36b", "#5fd35f", "#f4e6a8", "#7a5a36"], 14, 75);
    for (const other of chains) {
      if (other !== chain && other.segs.length && !other.ground) {
        other.zigTimer = Math.min(other.zigTimer, 0.16);
      }
    }
    if (aliveSeedlings() === 0) {
      state = "over";
      message = "The greenhouse was overrun.";
    }
  };

  const updateChain = (chain, dt) => {
    const head = chain.segs[0];
    if (!head) {
      chain.dead = true;
      return;
    }
    chain.wiggle += dt * 8;

    if (chain.ground) {
      let target = null;
      let best = Infinity;
      for (const s of seedlings) {
        if (!s.alive) continue;
        const d = Math.abs(s.x - head.x);
        if (d < best) {
          best = d;
          target = s;
        }
      }
      if (!target) {
        chain.dead = true;
        return;
      }
      const dirTo = Math.sign(target.x - head.x) || chain.dir;
      chain.dir = dirTo;
      head.y = GROUND_Y;
      if (chain.feastTimer > 0) {
        chain.feastTimer -= dt;
      } else {
        head.x += dirTo * GROUND_SPEED * dt;
        if (Math.abs(target.x - head.x) < 10) {
          head.x = target.x;
          eatSeedling(chain, target);
        }
      }
    } else if (chain.dropping) {
      chain.dropTime += dt;
      const t = Math.min(1, chain.dropTime / DROP_TIME);
      head.y = chain.dropFrom + (chain.dropTo - chain.dropFrom) * t;
      if (t >= 1) {
        chain.dropping = false;
        chain.dir *= -1;
        if (head.y >= GROUND_Y - 0.01) {
          head.y = GROUND_Y;
          chain.ground = true;
        } else {
          chain.zigTimer = 0.4 + rng.next() * 0.28;
        }
      }
    } else {
      chain.zigTimer -= dt;
      head.x += chain.dir * chain.speed * dt;
      let hitEdge = false;
      if (head.x < LANE_MIN) {
        head.x = LANE_MIN;
        hitEdge = true;
      } else if (head.x > LANE_MAX) {
        head.x = LANE_MAX;
        hitEdge = true;
      }
      if (hitEdge || chain.zigTimer <= 0) startDrop(chain);
    }

    // Rope-follow body: every trailing segment stays a fixed spacing behind
    // the one in front, which also keeps split-off pieces intact.
    for (let i = 1; i < chain.segs.length; i++) {
      const prev = chain.segs[i - 1];
      const cur = chain.segs[i];
      const dx = prev.x - cur.x;
      const dy = prev.y - cur.y;
      const d = Math.hypot(dx, dy);
      if (d > BODY_SPACING) {
        const k = (d - BODY_SPACING) / d;
        cur.x += dx * k;
        cur.y += dy * k;
      }
      if (cur.y > GROUND_Y + 2) cur.y = GROUND_Y + 2;
      cur.x = Math.max(LANE_MIN - 4, Math.min(LANE_MAX + 4, cur.x));
    }
  };

  const hitSegment = (bullet) => {
    let best = null;
    let bestD = Infinity;
    for (const chain of chains) {
      if (chain.dead) continue;
      for (let i = 0; i < chain.segs.length; i++) {
        const seg = chain.segs[i];
        const dx = bullet.x - seg.x;
        const dy = bullet.y - seg.y;
        if (Math.abs(dx) <= HIT_HALF_W && Math.abs(dy) <= HIT_HALF_H) {
          const d = dx * dx + dy * dy;
          if (d < bestD) {
            bestD = d;
            best = { chain, index: i, seg };
          }
        }
      }
    }
    return best;
  };

  const destroyJoint = (chain, index) => {
    const seg = chain.segs[index];
    chain.segs.splice(index, 1);
    score += 10;
    spawnBurst(seg.x, seg.y, ["#c6f27c", "#7fdc4a", "#b56cff"], 5, 50);

    if (index === 0) {
      // Head shot: the next segment simply becomes the new head.
      if (chain.segs.length === 0) chain.dead = true;
      return;
    }

    const tail = chain.segs.slice(index);
    chain.segs = chain.segs.slice(0, index);
    if (tail.length > 0) {
      tail[0].y = Math.min(tail[0].y, GROUND_Y);
      chains.push({
        id: nextChainId++,
        segs: tail,
        dir: -chain.dir,
        speed: chain.speed,
        zigTimer: 0.32 + rng.next() * 0.22,
        dropping: false,
        dropTime: 0,
        dropFrom: tail[0].y,
        dropTo: tail[0].y,
        ground: chain.ground,
        feastTimer: 0,
        dead: false,
        wiggle: rng.next() * 4,
      });
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;

    if (fireCooldown > 0) fireCooldown -= dt;
    if (dangerFlash > 0) dangerFlash -= dt;
    for (const s of seedlings) if (s.eatFlash > 0) s.eatFlash -= dt;

    // Player movement (axis includes taps).
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    player.x += ax * PLAYER_SPEED * dt;
    player.y += ay * PLAYER_SPEED * dt;
    player.x = Math.max(PLAY_MIN_X, Math.min(PLAY_MAX_X, player.x));
    player.y = Math.max(PLAY_MIN_Y, Math.min(PLAY_MAX_Y, player.y));

    // Fire upward while A is held or tapped, respecting cooldown and cap.
    const wantsFire = isHit(input, A) || isDown(input, A);
    if (wantsFire && fireCooldown <= 0 && bullets.length < BULLET_MAX) {
      bullets.push({ x: player.x, y: player.y - 8, vy: -BULLET_SPEED });
      fireCooldown = FIRE_COOLDOWN;
    }

    for (const chain of chains) updateChain(chain, dt);
    chains = chains.filter((c) => !c.dead && c.segs.length > 0);

    // Bullets advance and test against every pest segment.
    for (const b of bullets) {
      b.y += b.vy * dt;
      const hit = hitSegment(b);
      if (hit) {
        b.dead = true;
        destroyJoint(hit.chain, hit.index);
      }
      if (b.y < HUD_H + 2) b.dead = true;
    }
    bullets = bullets.filter((b) => !b.dead);
    chains = chains.filter((c) => !c.dead && c.segs.length > 0);

    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 150 * dt;
    }
    particles = particles.filter((p) => p.life > 0);

    if (state === "playing" && chains.length === 0) {
      const alive = aliveSeedlings();
      if (alive > 0) {
        score += 50 + alive * 25;
        state = "won";
        message = `Garden saved with ${alive} seedling${alive === 1 ? "" : "s"}!`;
      }
    }
  };

  const drawSeedling = (ctx, s) => {
    const bx = s.x;
    const by = s.y;
    // Soil mound.
    rect(ctx, bx - 10, by - 4, 20, 4, "#3a2416");
    rect(ctx, bx - 7, by - 6, 14, 2, "#523420");
    if (s.alive) {
      const sway = Math.floor(elapsed * 3 + bx * 0.05) % 2;
      drawSprite(ctx, SPR_SEED_SPROUT, PAL_SEED_ALIVE, bx - 4 + (sway ? 1 : 0), by - 28);
      rect(ctx, bx - 1, by - 30, 3, 3, "#f4ef9a");
      rect(ctx, bx, by - 29, 1, 1, "#e08a3a");
      // leaf highlights
      rect(ctx, bx - 3, by - 25, 2, 1, "#9cf08a");
      rect(ctx, bx + 2, by - 27, 2, 1, "#9cf08a");
    } else {
      drawSprite(ctx, SPR_SEED_DEAD, PAL_SEED_DEAD, bx - 4, by - 26);
      if (s.eatFlash > 0 && Math.floor(s.eatFlash * 20) % 2 === 0) {
        rect(ctx, bx - 8, by - 18, 16, 2, "#ffb36b");
      }
    }
  };

  const drawPest = (ctx, chain) => {
    const segs = chain.segs;
    const bob = Math.round(Math.sin(chain.wiggle + elapsed * 5) * 1);
    // Draw body from tail toward head so the head sits on top.
    for (let i = segs.length - 1; i >= 1; i--) {
      const s = segs[i];
      const x = Math.round(s.x) - 4;
      const y = Math.round(s.y) - 3 + ((i % 2 === 0) ? bob : -bob);
      drawSprite(ctx, SPR_BODY, PAL_BODY, x, y);
    }
    const head = segs[0];
    const hx = Math.round(head.x) - 6;
    const hy = Math.round(head.y) - 4 + bob;
    drawSprite(ctx, SPR_HEAD, PAL_HEAD, hx, hy, chain.dir < 0);
    if (!chain.ground) {
      // Antennae tips pulse while prowling.
      rect(ctx, hx + (chain.dir < 0 ? 9 : 1), hy - 2, 1, 1, "#ffd76b");
    }
  };

  const render = (ctx) => {
    clear(ctx, "#0d1a13");

    // Greenhouse bed backdrop: subtle lane stripes and plant grid.
    for (let row = 0; row < 7; row++) {
      const ly = HUD_H + row * 22;
      rect(ctx, 0, ly, W, 22, row % 2 === 0 ? "#13251a" : "#15291d");
      rect(ctx, 0, ly + 21, W, 1, "#1d3827");
    }
    const plantPalette = { g: "#2b5c3c", G: "#3f7d50", s: "#234c32", p: "#5a3f6e", P: "#8a63a6" };
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 24 + col * 52 + ((row % 2) ? 6 : 0);
        const py = 42 + row * 22;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    // A few dark bed borders to frame the lanes.
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 172, "#213f2b");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 172, "#213f2b");

    // Seedling tray.
    const trayY = 206;
    rect(ctx, 0, trayY, W, H - trayY, "#1b120c");
    rect(ctx, 0, trayY, W, 2, "#3d2a1b");
    rect(ctx, 0, trayY + 2, W, 1, "#2b1c12");
    for (let i = 0; i < 3; i++) {
      const cx = SEEDLING_X[i];
      rect(ctx, cx - 26, trayY + 8, 52, 22, "#251a12");
      rect(ctx, cx - 26, trayY + 8, 52, 1, "#3a2a1c");
    }

    // Seedlings.
    for (const s of seedlings) drawSeedling(ctx, s);

    // Player gardener.
    const px = Math.round(player.x) - 7;
    const py = Math.round(player.y) - 7;
    rect(ctx, px + 2, py + 13, 10, 2, "rgba(0,0,0,0.35)");
    drawSprite(ctx, SPR_PLAYER, PAL_PLAYER, px, py);
    if (fireCooldown > FIRE_COOLDOWN - 0.06) {
      rect(ctx, px + 6, py - 5, 2, 4, "#ffe27a");
      rect(ctx, px + 5, py - 7, 4, 2, "#fff6c2");
    }

    // Pests.
    for (const chain of chains) drawPest(ctx, chain);

    // Bullets: glowing seed pellets.
    for (const b of bullets) {
      const bx = Math.round(b.x) - 1;
      const by = Math.round(b.y) - 3;
      rect(ctx, bx - 1, by + 1, 4, 4, "rgba(255,240,120,0.25)");
      rect(ctx, bx, by, 2, 6, "#fff3a0");
      rect(ctx, bx, by + 1, 2, 2, "#ffd84a");
    }

    // Particles.
    for (const p of particles) {
      const size = p.life < 0.15 ? Math.max(1, p.size - 1) : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), size, size, p.color);
    }

    // Chomp / danger flash on tray edge.
    if (dangerFlash > 0 && Math.floor(dangerFlash * 24) % 2 === 0) {
      rect(ctx, 0, trayY, W, 2, "#ff8a5b");
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#0b1711");
    rect(ctx, 0, HUD_H - 2, W, 2, "#254b35");
    rect(ctx, 0, HUD_H - 1, W, 1, "#3f7a55");
    text(ctx, `SCORE ${score}`, 6, 12, { color: "#f4f1d0", size: 8, align: "left" });
    const alive = aliveSeedlings();
    const seedColor = alive <= 1 ? "#ff9b7a" : "#a8e6a0";
    text(ctx, `SEEDLINGS ${alive}/3`, W / 2, 12, { color: seedColor, size: 8, align: "center" });
    // Tiny seed-pip indicators on the right.
    for (let i = 0; i < START_SEEDLINGS; i++) {
      const ix = W - 34 + i * 10;
      const on = i < alive;
      rect(ctx, ix, 6, 5, 5, on ? "#7fe06a" : "#2a3a2f");
      rect(ctx, ix + 1, 5, 3, 2, on ? "#b7f59a" : "#2a3a2f");
      rect(ctx, ix + 2, 11, 1, 2, on ? "#4a9a46" : "#2a3a2f");
    }
  };

  const getState = () => {
    const alive = aliveSeedlings();
    return {
      state,
      score,
      lives: alive,
      label: `SEEDLINGS ${alive}/${START_SEEDLINGS}`,
      message: message || "",
    };
  };

  reset(seed);

  return { reset, update, render, getState };
}
