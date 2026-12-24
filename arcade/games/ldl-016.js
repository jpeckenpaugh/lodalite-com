// LDL-016 Frontier Patrol
// Side-view wrapping frontier rescue game. Original pixel art and mechanics.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const WORLD_W = 640;
const MAX_FUEL = 100;
const FUEL_RATE = 1.65;
const PAD_X = 60;
const EXPLORER_X = [172, 338, 516];
const DRONE_COUNT = 3;

function wrapX(x) {
  return ((x % WORLD_W) + WORLD_W) % WORLD_W;
}

function wrapDelta(x) {
  let d = ((x % WORLD_W) + WORLD_W) % WORLD_W;
  if (d > WORLD_W / 2) d -= WORLD_W;
  return d;
}

function groundYAt(x) {
  const wx = wrapX(x);
  return Math.round(198 + 10 * Math.sin(wx * 0.018) + 6 * Math.sin(wx * 0.047 + 1.3));
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    mode: "playing",
    message: "",
    time: 0,
    score: 0,
    lives: 3,
    fuel: MAX_FUEL,
    rescued: 0,
    carried: -1,
    ship: { x: PAD_X, y: 118, vx: 0, vy: 0, facing: 1, invuln: 0, fireCd: 0, flipLock: 0, thrust: 0 },
    explorers: [],
    bullets: [],
    drones: [],
    particles: [],
    flash: 0,
    flashText: "",
  };

  function reset(newSeed = 1) {
    s.seed = newSeed;
    s.rng = createRng(newSeed);
    s.mode = "playing";
    s.message = "";
    s.time = 0;
    s.score = 0;
    s.lives = 3;
    s.fuel = MAX_FUEL;
    s.rescued = 0;
    s.carried = -1;
    s.ship = { x: PAD_X, y: 118, vx: 0, vy: 0, facing: 1, invuln: 1.2, fireCd: 0, flipLock: 0, thrust: 0 };
    s.explorers = EXPLORER_X.map((x, i) => ({
      x,
      state: "waiting",
      phase: i * 1.9,
    }));
    s.bullets = [];
    s.drones = [];
    for (let i = 0; i < DRONE_COUNT; i++) {
      s.drones.push({
        x: wrapX(240 + i * 170),
        baseY: 62 + i * 26,
        y: 62 + i * 26,
        dir: i % 2 === 0 ? 1 : -1,
        speed: 46 + i * 9,
        phase: i * 1.4,
        alive: true,
        respawn: 0,
        hitFlash: 0,
      });
    }
    s.particles = [];
    s.flash = 0;
    s.flashText = "";
  }

  function setFlash(text, t = 1.1) {
    s.flashText = text;
    s.flash = t;
  }

  function burst(x, y, color, count = 8, speed = 70) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const v = speed * (0.35 + s.rng.next() * 0.75);
      s.particles.push({
        x: wrapX(x),
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: 0.35 + s.rng.next() * 0.35,
        maxLife: 0.7,
        color,
        size: s.rng.next() < 0.35 ? 2 : 1,
      });
    }
  }

  function win() {
    if (s.mode !== "playing") return;
    s.mode = "won";
    s.message = "FRONTIER SECURED";
    s.score += 500;
  }

  function gameOver(msg) {
    if (s.mode !== "playing") return;
    s.mode = "over";
    s.message = msg;
  }

  function damagePlayer() {
    if (s.mode !== "playing" || s.ship.invuln > 0) return;
    const ship = s.ship;
    burst(ship.x, ship.y, "#ffb347", 14, 105);
    burst(ship.x, ship.y, "#ff5a4d", 8, 80);
    if (s.carried >= 0) {
      const ex = s.explorers[s.carried];
      if (ex) ex.state = "waiting";
      s.carried = -1;
    }
    s.lives -= 1;
    s.score = Math.max(0, s.score - 25);
    ship.x = PAD_X;
    ship.y = 118;
    ship.vx = 0;
    ship.vy = 0;
    ship.facing = 1;
    ship.invuln = 2.1;
    ship.fireCd = 0.2;
    setFlash("SHIP HIT!", 1.2);
    if (s.lives <= 0) {
      s.lives = 0;
      gameOver("SHIP LOST");
    }
  }

  function updatePlaying(input, dt) {
    const ship = s.ship;
    s.time += dt;
    s.fuel -= FUEL_RATE * dt;
    ship.invuln = Math.max(0, ship.invuln - dt);
    ship.fireCd = Math.max(0, ship.fireCd - dt);
    ship.flipLock = Math.max(0, ship.flipLock - dt);
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);

    const dx = input.axisX();
    const dy = input.axisY();

    // B flips facing and momentum for a fast turnaround.
    if (input.hit(BUTTON_BITS.B)) {
      ship.facing = -ship.facing;
      ship.vx = -ship.vx * 0.75;
      ship.flipLock = 0.16;
      ship.fireCd = Math.max(ship.fireCd, 0.05);
    }

    if (dx !== 0 && ship.flipLock <= 0) ship.facing = dx;

    const targetVx = dx * 134;
    const targetVy = dy * 94;
    const accelX = dx !== 0 ? 620 : 430;
    const accelY = dy !== 0 ? 620 : 460;
    if (ship.vx < targetVx) ship.vx = Math.min(targetVx, ship.vx + accelX * dt);
    else if (ship.vx > targetVx) ship.vx = Math.max(targetVx, ship.vx - accelX * dt);
    if (ship.vy < targetVy) ship.vy = Math.min(targetVy, ship.vy + accelY * dt);
    else if (ship.vy > targetVy) ship.vy = Math.max(targetVy, ship.vy - accelY * dt);

    ship.x = wrapX(ship.x + ship.vx * dt);
    const ceiling = 30;
    const floor = groundYAt(ship.x) - 9;
    ship.y += ship.vy * dt;
    if (ship.y < ceiling) {
      ship.y = ceiling;
      ship.vy = Math.max(0, ship.vy);
    }
    if (ship.y > floor) {
      ship.y = floor;
      ship.vy = Math.min(0, ship.vy);
    }
    ship.thrust = (dx !== 0 || dy !== 0) ? 1 : 0;

    // Engine exhaust particles.
    if (ship.thrust && s.rng.chance(0.55)) {
      s.particles.push({
        x: wrapX(ship.x - ship.facing * 9),
        y: ship.y + (s.rng.next() - 0.5) * 3,
        vx: -ship.facing * (25 + s.rng.next() * 25),
        vy: ship.vy * 0.25 + (s.rng.next() - 0.5) * 16,
        life: 0.22,
        maxLife: 0.22,
        color: s.rng.chance(0.5) ? "#ffb347" : "#ff7a3d",
        size: 2,
      });
    }

    // Fire forward.
    if ((input.down(BUTTON_BITS.A) || input.hit(BUTTON_BITS.A)) && ship.fireCd <= 0) {
      ship.fireCd = 0.17;
      s.bullets.push({
        x: wrapX(ship.x + ship.facing * 13),
        y: ship.y,
        vx: ship.facing * 315,
        life: 1.3,
        dead: false,
      });
    }

    // Bullets.
    for (const b of s.bullets) {
      if (b.dead) continue;
      b.x = wrapX(b.x + b.vx * dt);
      b.life -= dt;
      if (b.life <= 0) {
        b.dead = true;
        continue;
      }
      for (const d of s.drones) {
        if (!d.alive) continue;
        const ddx = Math.abs(wrapDelta(b.x - d.x));
        if (ddx < 11 && Math.abs(b.y - d.y) < 9) {
          d.alive = false;
          d.respawn = 5.5 + s.rng.next() * 2.0;
          d.hitFlash = 0;
          b.dead = true;
          s.score += 150;
          burst(d.x, d.y, "#d94c7a", 10, 95);
          burst(d.x, d.y, "#ffdd55", 6, 70);
          setFlash("DRONE DOWN +150", 0.8);
          break;
        }
      }
    }
    s.bullets = s.bullets.filter((b) => !b.dead);

    // Drones.
    for (const d of s.drones) {
      if (!d.alive) {
        d.respawn -= dt;
        if (d.respawn <= 0) {
          d.alive = true;
          d.x = wrapX(s.ship.x + (s.rng.next() < 0.5 ? 1 : -1) * (220 + s.rng.next() * 80));
          d.baseY = 55 + s.rng.next() * 95;
          d.dir = s.rng.next() < 0.5 ? 1 : -1;
          d.speed = 44 + s.rng.next() * 26;
        }
        continue;
      }
      d.x = wrapX(d.x + d.dir * d.speed * dt);
      d.y = d.baseY + Math.sin(s.time * 1.7 + d.phase) * 17;

      const ddx = Math.abs(wrapDelta(ship.x - d.x));
      if (ddx < 13 && Math.abs(ship.y - d.y) < 10) {
        if (ship.invuln <= 0) {
          damagePlayer();
        }
        if (s.mode !== "playing") break;
        d.dir *= -1;
        d.x = wrapX(d.x + d.dir * 34);
      }
    }

    if (s.mode !== "playing") return;

    // Explorer pickup.
    if (s.carried < 0) {
      for (let i = 0; i < s.explorers.length; i++) {
        const ex = s.explorers[i];
        if (ex.state !== "waiting") continue;
        const gy = groundYAt(ex.x);
        const adx = Math.abs(wrapDelta(ship.x - ex.x));
        if (adx < 17 && ship.y > gy - 40 && ship.y < gy + 8) {
          ex.state = "carried";
          s.carried = i;
          s.score += 100;
          setFlash("EXPLORER ABOARD", 0.9);
          burst(ex.x, gy - 14, "#ffcf5a", 7, 50);
          break;
        }
      }
    }

    // Drop at landing pad.
    if (s.carried >= 0) {
      const padY = groundYAt(PAD_X);
      const adx = Math.abs(wrapDelta(ship.x - PAD_X));
      if (adx < 29 && ship.y > padY - 52 && ship.y < padY + 6) {
        const ex = s.explorers[s.carried];
        if (ex) ex.state = "rescued";
        s.carried = -1;
        s.rescued += 1;
        s.score += 500;
        s.fuel = Math.min(MAX_FUEL, s.fuel + 15);
        burst(PAD_X, padY - 12, "#69f0ae", 12, 70);
        setFlash("RESCUED! +500", 1.2);
        if (s.rescued >= 3) {
          win();
          return;
        }
      }
    }

    // Particles.
    for (const p of s.particles) {
      p.life -= dt;
      p.x = wrapX(p.x + p.vx * dt);
      p.y += p.vy * dt;
      p.vy += 60 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);

    // Fuel check.
    if (s.fuel <= 0) {
      s.fuel = 0;
      gameOver("OUT OF FUEL");
    }
  }

  function update(input, dt) {
    if (s.mode !== "playing") return;
    updatePlaying(input, dt);
  }

  function screenX(wx, camX) {
    return wrapX(wx - camX);
  }

  function drawShip(ctx, sx, sy, facing, isCarried) {
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    ctx.scale(facing, 1);
    // shadow/underside
    ctx.fillStyle = "#31465c";
    ctx.fillRect(-10, 2, 21, 4);
    // hull
    ctx.fillStyle = "#d9e6f2";
    ctx.fillRect(-8, -4, 15, 8);
    ctx.fillStyle = "#9fb4c7";
    ctx.fillRect(-8, 2, 15, 2);
    // nose
    ctx.fillStyle = "#ff5a4d";
    ctx.fillRect(6, -2, 5, 4);
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(9, -1, 2, 2);
    // cockpit
    ctx.fillStyle = "#49c6e5";
    ctx.fillRect(-2, -5, 4, 3);
    // wings
    ctx.fillStyle = "#7c95ab";
    ctx.fillRect(-5, -8, 8, 3);
    ctx.fillRect(-5, 5, 8, 3);
    // tail
    ctx.fillStyle = "#ffb347";
    ctx.fillRect(-10, -6, 3, 5);
    ctx.fillRect(-11, -2, 3, 4);
    if (s.ship.thrust) {
      ctx.fillStyle = "#ff8a3d";
      ctx.fillRect(-14, -2, 3, 4);
      ctx.fillStyle = "#ffe27a";
      ctx.fillRect(-13, -1, 2, 2);
    }
    // detail light
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-6, -3, 2, 2);
    ctx.restore();

    if (isCarried) {
      const wob = Math.round(Math.sin(s.time * 9) * 1.5);
      ctx.fillStyle = "#e8a23a";
      ctx.fillRect(Math.round(sx) - 3, Math.round(sy) + 12 + wob, 7, 8);
      ctx.fillStyle = "#ffe0b0";
      ctx.fillRect(Math.round(sx) - 2, Math.round(sy) + 9 + wob, 5, 4);
      ctx.fillStyle = "#d9e6f2";
      ctx.fillRect(Math.round(sx) - 4, Math.round(sy) + 13 + wob, 2, 5);
    }
  }

  function drawExplorer(ctx, x, y, phase, state, time) {
    const wave = state === "waiting" ? Math.round(Math.sin(time * 5 + phase) * 1.5) : 0;
    // legs
    ctx.fillStyle = "#5b3a29";
    ctx.fillRect(x - 4, y - 5, 2, 5);
    ctx.fillRect(x + 2, y - 5, 2, 5);
    // body jumpsuit
    ctx.fillStyle = "#e8a23a";
    ctx.fillRect(x - 5, y - 13, 10, 8);
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(x - 5, y - 13, 10, 2);
    // arms waving
    ctx.fillStyle = "#f4c27a";
    if (state === "waiting") {
      ctx.fillRect(x - 8, y - 18 + wave, 3, 6);
      ctx.fillRect(x + 5, y - 16 - wave, 3, 6);
    } else {
      ctx.fillRect(x - 7, y - 12, 2, 5);
      ctx.fillRect(x + 5, y - 12, 2, 5);
    }
    // head
    ctx.fillStyle = "#ffe0b0";
    ctx.fillRect(x - 3, y - 20, 6, 6);
    // cap
    ctx.fillStyle = "#d94c4c";
    ctx.fillRect(x - 4, y - 21, 8, 2);
    ctx.fillRect(x - 4, y - 19, 2, 2);
    // signal beacon
    if (state === "waiting") {
      const blink = Math.floor(time * 4) % 2 === 0;
      ctx.fillStyle = blink ? "#ffdd55" : "#b58a2a";
      ctx.fillRect(x - 1, y - 30, 2, 4);
      ctx.fillRect(x - 3, y - 28, 6, 2);
    }
  }

  function drawDrone(ctx, x, y, t, hitFlash) {
    // rotor blur
    ctx.fillStyle = "#7a2a56";
    ctx.fillRect(x - 10, y - 8, 20, 2);
    // wings
    ctx.fillStyle = "#d94c7a";
    ctx.fillRect(x - 9, y - 5, 18, 3);
    ctx.fillRect(x - 7, y + 3, 14, 2);
    // body
    ctx.fillStyle = "#5a1f45";
    ctx.fillRect(x - 5, y - 2, 10, 6);
    // eye sensor
    ctx.fillStyle = Math.floor(t * 8) % 2 === 0 ? "#ffdd55" : "#ff7a3d";
    ctx.fillRect(x - 2, y, 4, 2);
    ctx.fillStyle = "#ff5a4d";
    ctx.fillRect(x - 1, y, 2, 2);
    // antenna
    ctx.fillStyle = "#c66a97";
    ctx.fillRect(x + 5, y - 8, 1, 5);
  }

  function render(ctx) {
    ctx.imageSmoothingEnabled = false;

    // Sky.
    ctx.fillStyle = "#07131f";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "#0c2030";
    ctx.fillRect(0, 40, W, 60);
    ctx.fillStyle = "#15313f";
    ctx.fillRect(0, 100, W, 60);
    ctx.fillStyle = "#24454a";
    ctx.fillRect(0, 150, W, 55);

    const camX = wrapX(s.ship.x - 160);

    // Stars (parallax).
    for (let i = 0; i < 34; i++) {
      const sx = Math.floor((((i * 83.7 - camX * 0.22) % 640) + 640) % 640);
      if (sx >= W) continue;
      const sy = 8 + ((i * 29) % 92);
      ctx.fillStyle = i % 3 === 0 ? "#bcd7e8" : "#5d7f96";
      ctx.fillRect(sx, sy, 1, 1);
    }
    // Moon.
    const moonX = Math.floor((((520 - camX * 0.12) % 640) + 640) % 640) - 20;
    ctx.fillStyle = "#e8e1b8";
    ctx.fillRect(moonX, 26, 16, 16);
    ctx.fillStyle = "#c9c295";
    ctx.fillRect(moonX + 3, 30, 4, 4);
    ctx.fillRect(moonX + 10, 36, 3, 3);

    // Distant mesas (parallax).
    for (let i = 0; i < 5; i++) {
      const mx = Math.floor((((i * 146 - camX * 0.35) % 640) + 640) % 640) - 40;
      const mh = 34 + ((i * 17) % 22);
      ctx.fillStyle = "#1d3a42";
      ctx.fillRect(mx, 176 - mh, 86, mh + 10);
      ctx.fillRect(mx + 12, 176 - mh - 12, 46, 14);
      ctx.fillStyle = "#2b4e50";
      ctx.fillRect(mx + 12, 176 - mh - 12, 46, 3);
    }

    // Ground terrain strip.
    const step = 4;
    for (let sx = 0; sx < W; sx += step) {
      const gy = groundYAt(camX + sx);
      ctx.fillStyle = "#6b4a2f";
      ctx.fillRect(sx, gy, step + 1, H - gy);
      ctx.fillStyle = "#c98a4b";
      ctx.fillRect(sx, gy, step + 1, 2);
      ctx.fillStyle = "#8a613d";
      ctx.fillRect(sx, gy + 2, step + 1, 2);
    }
    // Ground texture strata.
    for (let i = 0; i < 26; i++) {
      const wx = i * 26 + 8;
      const sx = Math.floor(screenX(wx, camX));
      if (sx > -30 && sx < W + 30) {
        const gy = groundYAt(wx);
        ctx.fillStyle = i % 2 === 0 ? "#543824" : "#7c583a";
        ctx.fillRect(sx, gy + 12 + (i % 3) * 5, 10, 2);
        ctx.fillStyle = "#a4764d";
        ctx.fillRect(sx + 5, gy + 8, 3, 2);
      }
    }

    // Landing pad at PAD_X.
    const padY = groundYAt(PAD_X);
    for (const shift of [0, -WORLD_W]) {
      const sx = Math.round(screenX(PAD_X, camX)) + shift;
      if (sx < -40 || sx > W + 40) continue;
      ctx.fillStyle = "#3b4d61";
      ctx.fillRect(sx - 28, padY - 5, 56, 7);
      ctx.fillStyle = "#8fa3b8";
      ctx.fillRect(sx - 26, padY - 6, 52, 3);
      ctx.fillStyle = "#ffcf5a";
      for (let k = -24; k <= 20; k += 10) ctx.fillRect(sx + k, padY - 4, 5, 2);
      // landing beacon posts
      const blink = Math.floor(s.time * 4) % 2 === 0;
      ctx.fillStyle = "#7c95ab";
      ctx.fillRect(sx - 28, padY - 16, 3, 12);
      ctx.fillRect(sx + 25, padY - 16, 3, 12);
      ctx.fillStyle = blink ? "#69f0ae" : "#2f7a5a";
      ctx.fillRect(sx - 29, padY - 20, 5, 4);
      ctx.fillStyle = blink ? "#2f7a5a" : "#69f0ae";
      ctx.fillRect(sx + 24, padY - 20, 5, 4);
      // base flag
      ctx.fillStyle = "#d9e6f2";
      ctx.fillRect(sx + 16, padY - 28, 2, 22);
      ctx.fillStyle = "#49c6e5";
      ctx.fillRect(sx + 18, padY - 28, 10, 6);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sx + 21, padY - 26, 4, 2);
    }

    // Explorers.
    for (const ex of s.explorers) {
      if (ex.state === "carried") continue;
      const sx = Math.round(screenX(ex.x, camX));
      if (sx < -20 || sx > W + 20) continue;
      const gy = groundYAt(ex.x);
      if (ex.state === "rescued") {
        // Small rescue marker flag.
        ctx.fillStyle = "#69f0ae";
        ctx.fillRect(sx - 1, gy - 14, 2, 14);
        ctx.fillRect(sx + 1, gy - 14, 8, 5);
        continue;
      }
      drawExplorer(ctx, sx, gy, ex.phase, ex.state, s.time);
    }

    // Off-screen explorer direction arrows.
    for (const ex of s.explorers) {
      if (ex.state !== "waiting") continue;
      const d = wrapDelta(ex.x - s.ship.x);
      if (Math.abs(d) < 150) continue;
      const right = d > 0;
      const ax = right ? W - 12 : 6;
      const ay = 34;
      const blink = Math.floor(s.time * 5) % 2 === 0;
      ctx.fillStyle = blink ? "#ffdd55" : "#b58a2a";
      if (right) {
        ctx.fillRect(ax, ay, 2, 8);
        ctx.fillRect(ax + 2, ay + 2, 2, 4);
        ctx.fillRect(ax + 4, ay + 3, 2, 2);
      } else {
        ctx.fillRect(ax + 4, ay, 2, 8);
        ctx.fillRect(ax + 2, ay + 2, 2, 4);
        ctx.fillRect(ax, ay + 3, 2, 2);
      }
    }

    // Particles (behind ship).
    for (const p of s.particles) {
      const sx = Math.round(screenX(p.x, camX));
      if (sx < -4 || sx > W + 4) continue;
      ctx.globalAlpha = Math.max(0.2, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Bullets.
    for (const b of s.bullets) {
      const sx = Math.round(screenX(b.x, camX));
      if (sx < -8 || sx > W + 8) continue;
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(Math.round(sx - 3), Math.round(b.y - 1), 7, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(sx - 1), Math.round(b.y - 1), 3, 1);
    }

    // Drones.
    for (const d of s.drones) {
      if (!d.alive) {
        if (d.respawn < 0.8) {
          const sx = Math.round(screenX(240, camX));
          // subtle incoming warning drawn at edges below
        }
        continue;
      }
      const sx = Math.round(screenX(d.x, camX));
      if (sx < -20 || sx > W + 20) continue;
      drawDrone(ctx, sx, Math.round(d.y), s.time, d.hitFlash);
    }

    // Ship.
    const shipSX = Math.round(screenX(s.ship.x, camX));
    const blink = s.ship.invuln > 0 && Math.floor(s.time * 16) % 2 === 0;
    if (!blink) drawShip(ctx, shipSX, Math.round(s.ship.y), s.ship.facing, s.carried >= 0);

    // HUD.
    ctx.fillStyle = "#08121c";
    ctx.fillRect(0, 0, W, 22);
    ctx.fillStyle = "#2d465c";
    ctx.fillRect(0, 22, W, 1);

    // Fuel bar.
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(5, 6, 72, 10);
    ctx.fillStyle = "#0b1620";
    ctx.fillRect(6, 7, 70, 8);
    const fuelFrac = Math.max(0, Math.min(1, s.fuel / MAX_FUEL));
    const fuelW = Math.round(70 * fuelFrac);
    ctx.fillStyle = fuelFrac > 0.5 ? "#69f0ae" : fuelFrac > 0.22 ? "#ffdd55" : "#ff5a4d";
    ctx.fillRect(6, 7, fuelW, 8);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("FUEL", 81, 7);

    // Rescued indicator.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 9px monospace";
    ctx.fillText(`RESCUED ${s.rescued}/3`, 116, 7);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < s.rescued ? "#69f0ae" : "#31465c";
      ctx.fillRect(188 + i * 7, 8, 5, 7);
    }

    // Lives.
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < s.lives ? "#d9e6f2" : "#31465c";
      ctx.fillRect(218 + i * 11, 9, 8, 4);
      ctx.fillStyle = i < s.lives ? "#ff5a4d" : "#31465c";
      ctx.fillRect(225 + i * 11, 10, 2, 2);
    }

    // Score.
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(6, "0"), W - 5, 7);

    // Flash message.
    if (s.flash > 0) {
      ctx.globalAlpha = Math.min(1, s.flash * 2);
      ctx.fillStyle = "#08121c";
      ctx.fillRect(84, 28, 152, 16);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.fillText(s.flashText, 160, 31);
      ctx.globalAlpha = 1;
    }

    // Carrying hint.
    if (s.carried >= 0 && s.mode === "playing") {
      ctx.fillStyle = "#ffcf5a";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText("RETURN TO LANDING PAD", 160, 230);
    } else if (s.mode === "playing") {
      ctx.fillStyle = "#cfe0ef";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText("FLY LOW NEAR EXPLORERS TO RESCUE", 160, 230);
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    return {
      state: s.mode,
      score: Math.floor(s.score),
      lives: s.lives,
      time: Math.max(0, Math.ceil(s.fuel)),
      label: `FUEL ${Math.max(0, Math.ceil(s.fuel))} RESCUED ${s.rescued}/3`,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, update, render, getState };
}
