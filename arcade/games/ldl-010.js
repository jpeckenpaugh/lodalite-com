// LDL-010 Skyshield
// Steer a reticle and trigger interception fields to keep the floating
// islands aloft through three waves of incoming projectiles.
// Controls: D-pad reticle, A Intercept.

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
const HUD_H = 18;

const RETICLE_SPEED = 140;
const RETICLE_MIN_X = 9;
const RETICLE_MAX_X = W - 9;
const RETICLE_MIN_Y = HUD_H + 5;
const RETICLE_MAX_Y = H - 9;

const BLAST_COOLDOWN = 0.46;
const BLAST_RADIUS = 54;
const BLAST_LIFE = 0.42;
const CHAIN_RADIUS = 36;
const CHAIN_LIFE = 0.28;
const MAX_CHAIN_DEPTH = 3;

const START_SCORE = 0;
const TOTAL_WAVES = 3;

const ISLAND_DEFS = [
  { x: 46, y: 192 },
  { x: 122, y: 202 },
  { x: 198, y: 186 },
  { x: 274, y: 198 },
];

const WAVE_CONFIG = [
  { count: 8, interval: 1.05, speed: 48 },
  { count: 10, interval: 0.9, speed: 56 },
  { count: 13, interval: 0.78, speed: 64 },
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

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createGame({ seed = 1 } = {}) {
  let rng;
  let state;
  let score;
  let elapsed;
  let message;
  let wave;
  let waveActive;
  let waveDelay;
  let spawned;
  let spawnTimer;
  let reticle;
  let islands;
  let aliveIslands;
  let projectiles;
  let blasts;
  let particles;
  let floaters;
  let cooldown;
  let shake;
  let interceptions;
  let waveBanner;

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    state = "playing";
    score = START_SCORE;
    elapsed = 0;
    message = "";
    wave = 0;
    waveActive = false;
    waveDelay = 1.15;
    spawned = 0;
    spawnTimer = 0;
    reticle = { x: W / 2, y: 104 };
    islands = ISLAND_DEFS.map((d, i) => ({
      id: i,
      x: d.x,
      y: d.y,
      w: 46,
      h: 20,
      hp: 2,
      maxHp: 2,
      alive: true,
      hitFlash: 0,
      bobPhase: i * 1.4,
    }));
    aliveIslands = islands.length;
    projectiles = [];
    blasts = [];
    particles = [];
    floaters = [];
    cooldown = 0;
    shake = 0;
    interceptions = 0;
    waveBanner = 1.15;
  };

  const addExplosion = (x, y, color, count = 10, force = 80) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const sp = 14 + rng.next() * force;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 8,
        life: 0.25 + rng.next() * 0.32,
        color: i % 3 === 0 ? "#fff4c4" : color,
        size: i % 2 === 0 ? 3 : 2,
      });
    }
  };

  const addFloater = (x, y, label, color) => {
    floaters.push({ x, y, label, color, life: 0.65 });
  };

  const addBlast = (x, y, maxR, life, depth) => {
    blasts.push({ x, y, maxR, life, age: 0, depth });
  };

  const triggerBlast = () => {
    if (cooldown > 0 || state !== "playing") return;
    cooldown = BLAST_COOLDOWN;
    addBlast(reticle.x, reticle.y, BLAST_RADIUS, BLAST_LIFE, 0);
    // Small immediate spark at the reticle.
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2;
      particles.push({
        x: reticle.x,
        y: reticle.y,
        vx: Math.cos(ang) * 55,
        vy: Math.sin(ang) * 55,
        life: 0.18,
        color: "#bff6ff",
        size: 2,
      });
    }
  };

  const spawnProjectile = () => {
    const aliveList = islands.filter((isl) => isl.alive);
    if (aliveList.length === 0) return;
    const target = aliveList[rng.int(0, aliveList.length - 1)];
    const targetX = target.x + (rng.next() - 0.5) * 26;
    const targetY = target.y - 4 + (rng.next() - 0.5) * 6;
    const startX = clamp(targetX + (rng.next() - 0.5) * 150, 7, W - 7);
    const startY = -8;
    const dx = targetX - startX;
    const dy = targetY - startY;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = WAVE_CONFIG[wave].speed + (rng.next() - 0.5) * 10;
    projectiles.push({
      x: startX,
      y: startY,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      target,
      targetX,
      targetY,
      speed,
      dead: false,
      trailTimer: 0,
      wobble: rng.next() * Math.PI * 2,
    });
  };

  const damageIsland = (isl, x, y) => {
    if (!isl || !isl.alive) return;
    isl.hp -= 1;
    isl.hitFlash = 0.35;
    shake = Math.max(shake, 0.22);
    addExplosion(x, y, "#ffb35c", 12, 90);
    addExplosion(isl.x, isl.y, isl.hp > 0 ? "#ffd27a" : "#ff7a5c", isl.hp > 0 ? 10 : 20, 110);
    if (isl.hp <= 0) {
      isl.hp = 0;
      isl.alive = false;
      aliveIslands -= 1;
      addFloater(isl.x, isl.y - 22, "ISLAND LOST", "#ff8a7a");
      if (aliveIslands <= 0) {
        state = "over";
        message = "All floating islands were lost!";
      }
    } else {
      addFloater(isl.x, isl.y - 22, "HIT!", "#ffd27a");
    }
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    if (waveBanner > 0) waveBanner -= dt;
    if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
    if (shake > 0) shake = Math.max(0, shake - dt);
    for (const isl of islands) {
      if (isl.hitFlash > 0) isl.hitFlash -= dt;
    }

    // Particles / floaters.
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 60 * dt;
      p.vx *= 1 - 1.1 * dt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 20 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }

    // Reticle movement.
    let ax = axisX(input);
    let ay = axisY(input);
    if (ax !== 0 && ay !== 0) {
      ax *= 0.7071;
      ay *= 0.7071;
    }
    reticle.x = clamp(reticle.x + ax * RETICLE_SPEED * dt, RETICLE_MIN_X, RETICLE_MAX_X);
    reticle.y = clamp(reticle.y + ay * RETICLE_SPEED * dt, RETICLE_MIN_Y, RETICLE_MAX_Y);

    // Responsive interception trigger on press (or held once ready).
    if ((isHit(input, A) || isDown(input, A)) && cooldown <= 0) {
      triggerBlast();
    }

    // Wave timing / spawning.
    if (!waveActive) {
      if (waveDelay > 0) {
        waveDelay -= dt;
        if (waveDelay <= 0) {
          waveDelay = 0;
          waveActive = true;
          spawned = 0;
          spawnTimer = 0.2;
        }
      }
    } else {
      const cfg = WAVE_CONFIG[wave];
      if (spawned < cfg.count) {
        spawnTimer -= dt;
        if (spawnTimer <= 0) {
          spawnProjectile();
          spawned += 1;
          spawnTimer = cfg.interval * (0.82 + rng.next() * 0.36);
        }
      }
    }

    // Projectiles.
    for (const p of projectiles) {
      if (p.dead) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = 0.05;
        particles.push({
          x: p.x,
          y: p.y,
          vx: -p.vx * 0.08 + (rng.next() - 0.5) * 12,
          vy: -p.vy * 0.08 + 6,
          life: 0.24,
          color: "#ff9b5c",
          size: 2,
        });
      }
      if (p.y >= p.targetY) {
        p.dead = true;
        if (p.target && p.target.alive) {
          damageIsland(p.target, p.x, p.targetY);
        } else {
          addExplosion(p.x, p.targetY, "#ffb35c", 6, 50);
        }
        if (state !== "playing") return;
      }
    }

    // Blast lifetimes and projectile interception (with chain reactions).
    for (const b of blasts) b.age += dt;
    for (const p of projectiles) {
      if (p.dead) continue;
      for (const b of blasts) {
        if (b.age > b.life) continue;
        const grow = 0.78 + 0.22 * Math.min(1, b.age / 0.1);
        const r = b.maxR * grow;
        const dx = p.x - b.x;
        const dy = p.y - b.y;
        if (dx * dx + dy * dy <= r * r) {
          p.dead = true;
          const pts = 25 + (b.depth > 0 ? 10 : 0);
          score += pts;
          interceptions += 1;
          addExplosion(p.x, p.y, "#9ff2ff", 7, 65);
          addFloater(p.x, p.y - 6, `+${pts}`, b.depth > 0 ? "#ffe27a" : "#bff6ff");
          if (b.depth < MAX_CHAIN_DEPTH) {
            addBlast(p.x, p.y, CHAIN_RADIUS, CHAIN_LIFE, b.depth + 1);
          }
          break;
        }
      }
    }
    if (projectiles.some((p) => p.dead)) {
      projectiles = projectiles.filter((p) => !p.dead);
    }
    if (blasts.some((b) => b.age >= b.life)) {
      blasts = blasts.filter((b) => b.age < b.life);
    }

    if (state !== "playing") return;

    // Wave completion.
    if (waveActive && spawned >= WAVE_CONFIG[wave].count && projectiles.length === 0) {
      if (wave >= TOTAL_WAVES - 1) {
        score += 250;
        state = "won";
        message = "The sky is secure!";
        return;
      }
      wave += 1;
      waveActive = false;
      waveDelay = 1.15;
      waveBanner = 1.15;
      spawned = 0;
      blasts = [];
      score += 100;
    }
  };

  const drawIsland = (ctx, isl) => {
    const bob = Math.round(Math.sin(elapsed * 2 + isl.bobPhase) * 2);
    const x = Math.round(isl.x);
    const y = Math.round(isl.y) + bob;
    if (!isl.alive) {
      // Broken floating chunks and smoke.
      rect(ctx, x - 16, y + 2, 12, 6, "#3c3a52");
      rect(ctx, x - 12, y + 8, 8, 4, "#2a2a3e");
      rect(ctx, x + 6, y + 5, 14, 5, "#464158");
      rect(ctx, x + 12, y - 1, 8, 6, "#34344a");
      rect(ctx, x - 4, y + 10, 3, 3, "#232336");
      const puff = Math.floor(elapsed * 4 + isl.id) % 3;
      rect(ctx, x - 2 + puff * 3, y - 4 - puff * 3, 4, 3, "#4a4a60");
      return;
    }
    // Anti-grav glow beneath.
    const glowW = 26 + Math.round(Math.sin(elapsed * 3 + isl.id) * 3);
    ctx.save();
    ctx.fillStyle = "rgba(90,200,255,0.18)";
    ctx.beginPath();
    ctx.ellipse(x, y + 18, glowW * 0.7, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    rect(ctx, x - 10, y + 12, 20, 3, "rgba(120,220,255,0.25)");
    // Thrusters.
    const fl = 3 + (Math.floor(elapsed * 10 + isl.id * 2) % 2) * 2;
    rect(ctx, x - 13, y + 10, 4, fl, "#7fe3ff");
    rect(ctx, x + 9, y + 10, 4, fl, "#7fe3ff");

    // Underside rock (jagged).
    rect(ctx, x - 22, y + 1, 44, 7, "#3b3552");
    rect(ctx, x - 18, y + 8, 36, 4, "#2d2942");
    rect(ctx, x - 11, y + 12, 22, 3, "#232038");
    rect(ctx, x - 22, y + 1, 44, 2, "#5a5178");
    // Stone chunks.
    rect(ctx, x - 15, y + 5, 7, 4, "#4b4262");
    rect(ctx, x + 4, y + 5, 9, 4, "#463d5d");
    rect(ctx, x - 4, y + 9, 6, 4, "#352f4c");
    // Top meadow / platform surface.
    rect(ctx, x - 23, y - 7, 46, 8, "#3d7a68");
    rect(ctx, x - 22, y - 8, 44, 4, "#67c39a");
    rect(ctx, x - 19, y - 8, 38, 2, "#a6efc4");
    rect(ctx, x - 23, y - 1, 46, 2, "#254f47");
    // Tiny grass tufts.
    for (let i = 0; i < 4; i++) {
      const gx = x - 17 + i * 11 + ((isl.id * 3 + i) % 3);
      rect(ctx, gx, y - 10, 2, 3, "#8ee6b4");
      rect(ctx, gx + 2, y - 9, 1, 2, "#67c39a");
    }
    // Central beacon/crystal.
    rect(ctx, x - 3, y - 15, 6, 8, "#3f6fa8");
    rect(ctx, x - 2, y - 17, 4, 7, "#7fd4ff");
    rect(ctx, x - 1, y - 18, 2, 5, "#d4f6ff");
    rect(ctx, x - 5, y - 8, 10, 2, "#2c4970");
    // Damage cracks.
    if (isl.hp === 1) {
      rect(ctx, x - 9, y - 4, 2, 6, "#1c1a2c");
      rect(ctx, x - 7, y + 1, 5, 2, "#1c1a2c");
      rect(ctx, x + 5, y - 6, 2, 8, "#1c1a2c");
      rect(ctx, x + 2, y + 4, 4, 2, "#1c1a2c");
      rect(ctx, x - 2, y - 6, 6, 2, "#2d2942");
    }
    if (isl.hitFlash > 0) {
      rect(ctx, x - 22, y - 12, 44, 24, `rgba(255,200,120,${Math.min(0.5, isl.hitFlash * 1.4)})`);
    }
    // Small health pip bar above island.
    const pw = 20;
    const px = x - pw / 2;
    const py = y - 26;
    rect(ctx, px - 1, py - 1, pw + 2, 5, "#0c142c");
    rect(ctx, px, py, Math.round((pw * isl.hp) / isl.maxHp), 3, isl.hp > 1 ? "#7fe3a8" : "#ffcf6a");
  };

  const render = (ctx) => {
    clear(ctx, "#070d22");

    // Sky bands.
    rect(ctx, 0, HUD_H, W, 56, "#0a1430");
    rect(ctx, 0, HUD_H + 56, W, 52, "#0d1a3c");
    rect(ctx, 0, HUD_H + 108, W, 56, "#112248");
    rect(ctx, 0, HUD_H + 164, W, H - (HUD_H + 164), "#152a52");
    // Horizon haze.
    rect(ctx, 0, 214, W, 26, "#1a3560");
    rect(ctx, 0, 226, W, 14, "#1e3d69");

    // Stars.
    for (let i = 0; i < 46; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = HUD_H + 2 + ((i * 37 + 11) % 140);
      const tw = Math.sin(elapsed * 2.3 + i * 1.7);
      if (tw < -0.55) continue;
      rect(ctx, sx, sy, i % 7 === 0 ? 2 : 1, 1, i % 5 === 0 ? "#ffe6b0" : "#b6d2ff");
    }
    // Distant pixel clouds.
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 96 + elapsed * (3 + i)) % (W + 80)) - 40;
      const cy = 70 + i * 36;
      rect(ctx, Math.round(cx), cy, 46, 5, "rgba(60,100,160,0.22)");
      rect(ctx, Math.round(cx) + 10, cy - 4, 26, 4, "rgba(80,125,190,0.20)");
      rect(ctx, Math.round(cx) + 20, cy + 5, 36, 4, "rgba(40,75,135,0.22)");
    }
    // Moon / distant dome.
    rect(ctx, 250, 32, 22, 22, "#22355e");
    rect(ctx, 254, 32, 14, 2, "#304a7c");
    rect(ctx, 252, 36, 18, 12, "#2a426e");
    rect(ctx, 256, 38, 4, 4, "#1c2c4c");

    // Islands.
    for (const isl of islands) drawIsland(ctx, isl);

    // Ground fog layer at the bottom edge.
    for (let i = 0; i < 8; i++) {
      const fx = (i * 47 + elapsed * 5) % (W + 40) - 20;
      rect(ctx, Math.round(fx), 232, 34, 3, "rgba(120,180,230,0.14)");
    }

    // Incoming projectiles.
    for (const p of projectiles) {
      if (p.dead) continue;
      const px = Math.round(p.x);
      const py = Math.round(p.y);
      // Warning streak above.
      rect(ctx, px - 1, py - 8, 2, 5, "rgba(255,120,80,0.35)");
      // Glow.
      ctx.save();
      ctx.fillStyle = "rgba(255,120,60,0.22)";
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // Missile body.
      rect(ctx, px - 3, py - 4, 6, 8, "#ff7a4a");
      rect(ctx, px - 2, py - 5, 4, 9, "#ffcf6a");
      rect(ctx, px - 1, py - 4, 2, 4, "#fff4c8");
      rect(ctx, px - 2, py + 4, 4, 2, "#c94a32");
      // Side fins.
      rect(ctx, px - 4, py - 1, 1, 4, "#ff9b5c");
      rect(ctx, px + 3, py - 1, 1, 4, "#ff9b5c");
    }

    // Blasts.
    for (const b of blasts) {
      const t = Math.min(1, b.age / b.life);
      const grow = 0.78 + 0.22 * Math.min(1, b.age / 0.1);
      const ringR = b.maxR * (0.35 + 0.65 * Math.min(1, b.age / 0.24));
      const alpha = Math.max(0, 1 - t);
      ctx.save();
      if (b.depth === 0) {
        ctx.fillStyle = `rgba(120,235,255,${0.16 * alpha + 0.06})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.maxR * grow, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(190,250,255,${0.85 * alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = `rgba(255,230,140,${0.6 * alpha})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR * 0.62, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = `rgba(255,205,110,${0.2 * alpha})`;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.maxR * grow, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(255,225,150,${0.8 * alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b.x, b.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles.
    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }

    // Reticle.
    const rx = Math.round(reticle.x);
    const ry = Math.round(reticle.y);
    const ready = cooldown <= 0;
    const rcol = ready ? "#9ff2ff" : "#6b8aa8";
    const pulse = ready ? Math.floor(elapsed * 6) % 2 : 0;
    // Corner brackets.
    rect(ctx, rx - 11, ry - 11, 8, 2, rcol);
    rect(ctx, rx - 11, ry - 11, 2, 8, rcol);
    rect(ctx, rx + 4, ry - 11, 8, 2, rcol);
    rect(ctx, rx + 10, ry - 11, 2, 8, rcol);
    rect(ctx, rx - 11, ry + 4, 2, 8, rcol);
    rect(ctx, rx - 11, ry + 10, 8, 2, rcol);
    rect(ctx, rx + 4, ry + 10, 8, 2, rcol);
    rect(ctx, rx + 10, ry + 4, 2, 8, rcol);
    // Center dot and readiness glow.
    rect(ctx, rx - 2, ry - 2, 4, 4, ready ? "#e8ffff" : "#456078");
    rect(ctx, rx - 1, ry - 1, 2, 2, ready ? "#4fd8ff" : "#2b3f52");
    if (ready && pulse) {
      rect(ctx, rx - 15, ry, 3, 1, "#bff6ff");
      rect(ctx, rx + 13, ry, 3, 1, "#bff6ff");
      rect(ctx, rx, ry - 15, 1, 3, "#bff6ff");
      rect(ctx, rx, ry + 13, 1, 3, "#bff6ff");
    }
    // Cooldown arc indicator near reticle when recharging.
    if (!ready) {
      const frac = 1 - cooldown / BLAST_COOLDOWN;
      rect(ctx, rx - 12, ry + 15, 24, 3, "#12233c");
      rect(ctx, rx - 12, ry + 15, Math.round(24 * frac), 3, "#ffb35c");
    }

    // Floating labels.
    for (const f of floaters) {
      text(ctx, f.label, Math.round(f.x), Math.round(f.y), {
        color: f.color,
        size: 8,
        align: "center",
      });
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#070d20");
    rect(ctx, 0, HUD_H - 1, W, 1, "#2c4a7a");
    text(ctx, `SCORE ${score}`, 6, 5, { color: "#f4edcf", size: 8, align: "left" });
    text(ctx, `ISLANDS ${aliveIslands}/4  WAVE ${wave + 1}/${TOTAL_WAVES}`, W / 2 + 8, 5, {
      color: aliveIslands <= 1 ? "#ff9b8a" : "#9fe1ff",
      size: 8,
      align: "center",
    });
    // Cooldown mini-bar at far right.
    rect(ctx, 286, 5, 28, 8, "#12203a");
    if (ready) rect(ctx, 287, 6, 26, 6, "#7fe3ff");
    else rect(ctx, 287, 6, Math.round(26 * (1 - cooldown / BLAST_COOLDOWN)), 6, "#ffb35c");

    // Wave banners.
    if (!waveActive && waveDelay > 0) {
      rect(ctx, 96, 98, 128, 36, "rgba(6,11,28,0.82)");
      rect(ctx, 96, 98, 128, 1, "#3c6a9a");
      rect(ctx, 96, 133, 128, 1, "#3c6a9a");
      text(ctx, `WAVE ${wave + 1}`, W / 2, 104, { color: "#ffe27a", size: 16, align: "center" });
      text(ctx, "INTERCEPT", W / 2, 121, { color: "#9fe1ff", size: 8, align: "center" });
    } else if (waveBanner > 0) {
      text(ctx, `WAVE ${wave + 1}`, W / 2, 108, { color: "#ffe27a", size: 16, align: "center" });
    }

    // Low island warning frame.
    if (aliveIslands <= 1 && state === "playing" && Math.floor(elapsed * 4) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 1, "#c95745");
      rect(ctx, 0, H - 1, W, 1, "#c95745");
    }
  };

  const getState = () => ({
    state,
    score,
    time: Math.round(elapsed),
    label: `ISLANDS ${aliveIslands}/4 WAVE ${wave + 1}/${TOTAL_WAVES}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
