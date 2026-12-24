// LDL-019 Dust Circuit
// Side-view dirt motocross: throttle, brake, air lean, boost heat, ramps and clean landings.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const FINISH_X = 3800;
const TERRAIN_MAX = 4100;
const SAMPLE_STEP = 2;
const START_X = 60;
const RACE_TIME = 45;
const GRAVITY = 560;
const BASE_MAX_SPEED = 152;
const BOOST_MAX_SPEED = 234;
const OVERHEAT_MAX_SPEED = 82;

const SEGMENTS = [
  { type: "smooth", x0: 0, x1: 260, y0: 192, y1: 192 },
  { type: "smooth", x0: 260, x1: 420, y0: 192, y1: 200 },
  { type: "smooth", x0: 420, x1: 560, y0: 200, y1: 166 },
  { type: "smooth", x0: 560, x1: 700, y0: 166, y1: 200 },
  { type: "smooth", x0: 700, x1: 820, y0: 200, y1: 200 },
  { type: "linear", x0: 820, x1: 930, y0: 200, y1: 152 },
  { type: "linear", x0: 930, x1: 932, y0: 152, y1: 202 },
  { type: "smooth", x0: 932, x1: 1100, y0: 202, y1: 198 },
  { type: "smooth", x0: 1100, x1: 1240, y0: 198, y1: 210 },
  { type: "smooth", x0: 1240, x1: 1400, y0: 210, y1: 186 },
  { type: "smooth", x0: 1400, x1: 1520, y0: 186, y1: 202 },
  { type: "linear", x0: 1520, x1: 1650, y0: 202, y1: 150 },
  { type: "linear", x0: 1650, x1: 1652, y0: 150, y1: 204 },
  { type: "smooth", x0: 1652, x1: 1850, y0: 204, y1: 192 },
  { type: "smooth", x0: 1850, x1: 2000, y0: 192, y1: 178 },
  { type: "smooth", x0: 2000, x1: 2160, y0: 178, y1: 206 },
  { type: "smooth", x0: 2160, x1: 2320, y0: 206, y1: 194 },
  { type: "linear", x0: 2320, x1: 2440, y0: 194, y1: 158 },
  { type: "linear", x0: 2440, x1: 2442, y0: 158, y1: 200 },
  { type: "smooth", x0: 2442, x1: 2640, y0: 200, y1: 196 },
  { type: "smooth", x0: 2640, x1: 2820, y0: 196, y1: 170 },
  { type: "smooth", x0: 2820, x1: 3000, y0: 170, y1: 204 },
  { type: "smooth", x0: 3000, x1: 3140, y0: 204, y1: 196 },
  { type: "linear", x0: 3140, x1: 3280, y0: 196, y1: 148 },
  { type: "linear", x0: 3280, x1: 3282, y0: 148, y1: 202 },
  { type: "smooth", x0: 3282, x1: 3480, y0: 202, y1: 194 },
  { type: "smooth", x0: 3480, x1: 3620, y0: 194, y1: 198 },
  { type: "smooth", x0: 3620, x1: 3820, y0: 198, y1: 190 },
  { type: "smooth", x0: 3820, x1: 4100, y0: 190, y1: 190 },
];

const RAMP_LIPS = [930, 1650, 2440, 3280];

const TERRAIN = (() => {
  const count = Math.floor(TERRAIN_MAX / SAMPLE_STEP) + 1;
  const arr = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = i * SAMPLE_STEP;
    let y = 192;
    for (const seg of SEGMENTS) {
      if (x >= seg.x0 && x <= seg.x1) {
        const t = seg.x1 === seg.x0 ? 0 : (x - seg.x0) / (seg.x1 - seg.x0);
        const e = seg.type === "smooth" ? (1 - Math.cos(Math.PI * t)) / 2 : t;
        y = seg.y0 + (seg.y1 - seg.y0) * e;
        break;
      }
    }
    arr[i] = y;
  }
  return arr;
})();

function terrainY(x) {
  const cx = Math.max(0, Math.min(TERRAIN_MAX, x));
  const fi = cx / SAMPLE_STEP;
  const i0 = Math.floor(fi);
  const i1 = Math.min(TERRAIN.length - 1, i0 + 1);
  const t = fi - i0;
  return TERRAIN[i0] + (TERRAIN[i1] - TERRAIN[i0]) * t;
}

function slopeAt(x) {
  const a = terrainY(x - 2);
  const b = terrainY(x + 2);
  return (b - a) / 4;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    mode: "playing",
    message: "",
    score: 0,
    time: 0,
    timer: RACE_TIME,
    x: START_X,
    y: terrainY(START_X),
    vx: 0,
    vy: 0,
    onGround: true,
    angle: 0,
    heat: 0,
    overheat: 0,
    boost: false,
    wobble: 0,
    airTime: 0,
    maxX: START_X,
    particles: [],
    flash: 0,
    flashText: "",
    camX: 0,
    accelerating: false,
    braking: false,
  };

  function reset(newSeed = 1) {
    s.rng = createRng(newSeed);
    s.mode = "playing";
    s.message = "";
    s.score = 0;
    s.time = 0;
    s.timer = RACE_TIME;
    s.x = START_X;
    s.y = terrainY(START_X);
    s.vx = 0;
    s.vy = 0;
    s.onGround = true;
    s.angle = Math.atan(slopeAt(START_X));
    s.heat = 0;
    s.overheat = 0;
    s.boost = false;
    s.wobble = 0;
    s.airTime = 0;
    s.maxX = START_X;
    s.particles = [];
    s.flash = 0;
    s.flashText = "";
    s.camX = 0;
    s.accelerating = false;
    s.braking = false;
  }

  function setFlash(text, t = 0.9) {
    s.flashText = text;
    s.flash = t;
  }

  function spawnDust(color, count = 1, speed = 35) {
    for (let i = 0; i < count; i++) {
      s.particles.push({
        x: s.x - 8 + (s.rng.next() - 0.5) * 6,
        y: s.y - 2,
        vx: -s.vx * 0.16 - 20 + (s.rng.next() - 0.5) * speed,
        vy: -18 - s.rng.next() * 26,
        life: 0.26 + s.rng.next() * 0.3,
        maxLife: 0.56,
        color,
        size: s.rng.next() < 0.4 ? 3 : 2,
        grav: 110,
      });
    }
  }

  function finishRace() {
    if (s.mode !== "playing") return;
    s.mode = "won";
    s.message = "COURSE CLEARED";
    s.score += 800 + Math.floor(Math.max(0, s.timer)) * 25;
    spawnDust("#ffdd55", 12, 90);
  }

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.grav || 80) * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function updatePlaying(input, dt) {
    s.time += dt;
    s.timer -= dt;
    if (s.timer <= 0) {
      s.timer = 0;
      s.mode = "over";
      s.message = "TIME UP";
      return;
    }
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);

    const ax = input.axisX();
    const ay = input.axisY();
    const accelInput = ax > 0 || ay < 0; // Right or Up accelerates
    const brakeInput = ax < 0 || ay > 0; // Left or Down brakes
    const boostHeld = input.down(BUTTON_BITS.A) || input.hit(BUTTON_BITS.A);
    s.accelerating = accelInput;
    s.braking = brakeInput;

    // Engine heat / boost.
    if (s.overheat > 0) {
      s.overheat -= dt;
      s.boost = false;
      if (s.overheat <= 0) {
        s.overheat = 0;
        s.heat = Math.min(s.heat, 30);
      }
    } else if (s.onGround && boostHeld && s.heat < 100) {
      s.boost = true;
      s.heat = Math.min(100, s.heat + 38 * dt);
      if (s.heat >= 100) {
        s.heat = 100;
        s.overheat = 2.6;
        s.boost = false;
        setFlash("OVERHEAT!", 1.2);
        spawnDust("#ff7a3d", 8, 65);
        spawnDust("#ffe27a", 4, 50);
      }
    } else {
      s.boost = false;
      s.heat = Math.max(0, s.heat - 13 * dt);
    }

    if (s.overheat > 0 && s.rng.chance(0.28)) {
      spawnDust(s.rng.chance(0.5) ? "#ff7a3d" : "#ffdd55", 1, 45);
    }

    if (s.onGround) {
      const slope = clamp(slopeAt(s.x), -0.72, 0.72);
      let maxSpd = s.overheat > 0 ? OVERHEAT_MAX_SPEED : s.boost ? BOOST_MAX_SPEED : BASE_MAX_SPEED;
      if (s.wobble > 0) maxSpd *= 0.8;

      if (brakeInput) {
        s.vx -= 300 * dt;
      } else if (s.boost) {
        s.vx += 290 * dt;
      } else if (accelInput) {
        s.vx += 170 * dt;
      } else {
        s.vx -= 42 * dt;
      }
      // Slope gravity assist / resistance.
      s.vx += slope * 145 * dt;
      if (s.vx < 0) s.vx = 0;
      if (s.vx > maxSpd) s.vx = Math.max(maxSpd, s.vx - 240 * dt);
      if (s.vx > maxSpd) s.vx = maxSpd;

      // Wobble reduces control briefly.
      if (s.wobble > 0) {
        s.wobble = Math.max(0, s.wobble - dt);
      }

      if (s.vx > 12 && (accelInput || s.boost) && s.rng.chance(s.boost ? 0.75 : 0.35)) {
        spawnDust(s.boost ? (s.rng.chance(0.5) ? "#ffb347" : "#d9a066") : "#c99a5b", 1, 30);
      }

      s.angle = Math.atan(slope);
      const dx = s.vx * dt;
      const newX = s.x + dx;

      // Cross the finish line.
      if (newX >= FINISH_X) {
        s.x = FINISH_X;
        s.y = terrainY(FINISH_X);
        updateParticles(dt);
        finishRace();
        return;
      }

      const predictedY = s.y + slope * dx;
      const groundNew = terrainY(newX);

      if (groundNew > predictedY + 1.2 && slope < -0.12) {
        // Launch off a ramp lip.
        s.onGround = false;
        s.x = newX;
        s.y = predictedY;
        s.vy = slope * s.vx * 1.08;
        s.airTime = 0;
        spawnDust("#d9a066", 3, 40);
      } else if (groundNew > predictedY + 6) {
        // Roll off a drop.
        s.onGround = false;
        s.x = newX;
        s.y = predictedY;
        s.vy = slope * s.vx;
        s.airTime = 0;
      } else {
        s.x = Math.max(16, newX);
        s.y = groundNew;
        s.vy = 0;
        s.angle = Math.atan(clamp(slopeAt(s.x), -0.95, 0.95));
      }
    } else {
      // Airborne.
      // Left/Right lean: Right nose down, Left nose up.
      if (ax !== 0) s.angle += ax * 2.7 * dt;
      s.angle = clamp(s.angle, -1.25, 1.25);
      s.vy += GRAVITY * dt;
      s.vx = Math.max(0, s.vx - s.vx * 0.06 * dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.airTime += dt;

      if (s.x >= FINISH_X) {
        s.x = FINISH_X;
        s.y = Math.min(s.y, terrainY(FINISH_X));
        updateParticles(dt);
        finishRace();
        return;
      }

      if (s.x < 0) s.x = 0;
      const gy = terrainY(s.x);
      if (s.y >= gy) {
        const gSlope = slopeAt(s.x);
        const groundAng = Math.atan(clamp(gSlope, -0.9, 0.9));
        let diff = s.angle - groundAng;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const absDiff = Math.abs(diff);
        const wasAir = s.airTime;
        s.y = gy;
        s.vy = 0;
        s.onGround = true;
        s.angle = groundAng;

        if (absDiff <= 0.38) {
          // Clean landing.
          if (wasAir > 0.12) {
            s.score += 10 + Math.min(40, Math.round(wasAir * 80));
          }
          s.wobble = 0;
          s.vx = Math.min(s.vx, BOOST_MAX_SPEED);
          if (wasAir > 0.15) {
            spawnDust("#c99a5b", 3, 38);
            setFlash("CLEAN LANDING +" + (10 + Math.min(40, Math.round(wasAir * 80))), 0.7);
          }
        } else {
          // Rough landing: lose speed and wobble.
          const factor = Math.max(0.42, 1 - absDiff * 0.62);
          s.vx *= factor;
          s.wobble = Math.min(0.9, 0.35 + absDiff * 0.45);
          s.score = Math.max(0, s.score - 5);
          spawnDust("#a8764a", 5, 60);
          if (absDiff > 1.12 && s.vx > 70) {
            s.vx *= 0.55;
            s.wobble = 1.0;
            setFlash("WIPEOUT!", 0.9);
            spawnDust("#c99a5b", 8, 80);
          } else {
            setFlash("ROUGH LANDING", 0.7);
          }
        }
        s.airTime = 0;
      }
    }

    // Progress score.
    if (s.x > s.maxX) {
      const gain = Math.floor((s.x - s.maxX) / 2);
      if (gain > 0) {
        s.score += gain;
        s.maxX += gain * 2;
      }
    }

    updateParticles(dt);
  }

  function update(input, dt) {
    if (s.mode !== "playing") return;
    updatePlaying(input, dt);
    s.camX = clamp(s.x - 100, 0, TERRAIN_MAX - W);
  }

  // ---------- Rendering ----------

  function drawBackground(ctx, camX) {
    // Desert sky bands.
    ctx.fillStyle = "#18213a";
    ctx.fillRect(0, 0, W, 70);
    ctx.fillStyle = "#2b2c4a";
    ctx.fillRect(0, 70, W, 40);
    ctx.fillStyle = "#55364b";
    ctx.fillRect(0, 110, W, 40);
    ctx.fillStyle = "#8f4c47";
    ctx.fillRect(0, 150, W, 40);
    ctx.fillStyle = "#c06d4a";
    ctx.fillRect(0, 190, W, 30);

    // Low sun.
    const sunX = Math.round(250 - camX * 0.04);
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(sunX, 112, 26, 26);
    ctx.fillStyle = "#ffe27a";
    ctx.fillRect(sunX + 4, 116, 14, 14);
    ctx.fillStyle = "#f0a94a";
    ctx.fillRect(sunX, 128, 26, 4);

    // Distant mesas (slow parallax).
    for (let i = 0; i < 6; i++) {
      const span = 720;
      let mx = Math.floor((((i * 152 - camX * 0.22) % span) + span) % span) - 90;
      const mh = 34 + ((i * 23) % 30);
      ctx.fillStyle = "#4a3347";
      ctx.fillRect(mx, 205 - mh, 100, mh);
      ctx.fillRect(mx + 16, 205 - mh - 12, 54, 14);
      ctx.fillStyle = "#5f4050";
      ctx.fillRect(mx + 16, 205 - mh - 12, 54, 3);
    }
    for (let i = 0; i < 8; i++) {
      const span = 640;
      let mx = Math.floor((((i * 118 - camX * 0.4) % span) + span) % span) - 60;
      const mh = 18 + ((i * 17) % 28);
      ctx.fillStyle = "#3b2a3e";
      ctx.fillRect(mx, 216 - mh, 80, mh);
      ctx.fillRect(mx + 14, 216 - mh - 7, 40, 8);
    }
  }

  function drawFinish(ctx, camX) {
    const sx = Math.round(FINISH_X - camX);
    if (sx < -40 || sx > W + 40) return;
    const gy = terrainY(FINISH_X);
    // checkerboard banner
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillStyle = (row + col) % 2 === 0 ? "#f4f4f4" : "#14161e";
        ctx.fillRect(sx - 12 + col * 6, gy - 58 + row * 6, 6, 6);
      }
    }
    ctx.fillStyle = "#d9e6f2";
    ctx.fillRect(sx - 16, gy - 70, 3, 70);
    ctx.fillRect(sx + 8, gy - 70, 3, 70);
    ctx.fillStyle = "#ff5a4d";
    ctx.fillRect(sx - 18, gy - 76, 31, 10);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("FINISH", sx - 2, gy - 74);
    // ground checker
    for (let k = 0; k < 6; k++) {
      ctx.fillStyle = k % 2 === 0 ? "#f4f4f4" : "#14161e";
      ctx.fillRect(sx - 12 + k * 4, gy + 1, 4, 4);
    }
  }

  function drawTerrain(ctx, camX) {
    const step = 4;
    for (let sx = 0; sx < W; sx += step) {
      const wx = camX + sx;
      const gy = Math.round(terrainY(wx));
      const slope = slopeAt(wx);
      // Deep dirt base.
      ctx.fillStyle = "#6b412a";
      ctx.fillRect(sx, gy, step + 1, H - gy);
      // Strata bands.
      ctx.fillStyle = "#7d4d31";
      ctx.fillRect(sx, gy + 26, step + 1, 8);
      ctx.fillStyle = "#5c3622";
      ctx.fillRect(sx, gy + 58, step + 1, 6);
      // Surface layer.
      const isRamp = slope < -0.24;
      ctx.fillStyle = isRamp ? "#f0b04a" : "#c98a4b";
      ctx.fillRect(sx, gy, step + 1, 4);
      ctx.fillStyle = isRamp ? "#ffcf5a" : "#e0a45e";
      ctx.fillRect(sx, gy, step + 1, 1);
      ctx.fillStyle = "#9c6538";
      ctx.fillRect(sx, gy + 4, step + 1, 2);
      // Ramp guide chevrons appear as darker dashes on ramps.
      if (isRamp && Math.floor(wx / 18) % 2 === 0) {
        ctx.fillStyle = "#8a5a2a";
        ctx.fillRect(sx, gy + 1, 2, 2);
      }
    }

    // Roadside details / rocks.
    for (let i = 0; i < 40; i++) {
      const wx = i * 105 + 40;
      const sx = Math.round(wx - camX);
      if (sx < -20 || sx > W + 20) continue;
      const gy = Math.round(terrainY(wx));
      const kind = i % 4;
      if (kind === 0) {
        // boulder
        ctx.fillStyle = "#8a6a52";
        ctx.fillRect(sx, gy - 6, 9, 6);
        ctx.fillStyle = "#b08a6a";
        ctx.fillRect(sx + 1, gy - 6, 4, 2);
      } else if (kind === 1) {
        // scrub bush
        ctx.fillStyle = "#6b7a3a";
        ctx.fillRect(sx, gy - 5, 7, 5);
        ctx.fillStyle = "#8f9f4a";
        ctx.fillRect(sx + 1, gy - 6, 3, 3);
      } else if (kind === 2) {
        // marker post
        ctx.fillStyle = "#d9e6f2";
        ctx.fillRect(sx, gy - 12, 2, 12);
        ctx.fillStyle = "#ffcf5a";
        ctx.fillRect(sx - 2, gy - 14, 6, 4);
      } else {
        // small stones
        ctx.fillStyle = "#5c3622";
        ctx.fillRect(sx, gy - 2, 4, 2);
        ctx.fillRect(sx + 7, gy - 3, 3, 3);
      }
    }

    // Ramp lip warning flags.
    for (const lip of RAMP_LIPS) {
      const sx = Math.round(lip - camX);
      if (sx < -24 || sx > W + 24) continue;
      const gy = Math.round(terrainY(lip - 4));
      ctx.fillStyle = "#f4f4f4";
      ctx.fillRect(sx, gy - 20, 2, 20);
      ctx.fillStyle = "#ff5a4d";
      ctx.fillRect(sx + 2, gy - 20, 10, 6);
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(sx + 4, gy - 18, 5, 2);
      // arrow pointing up-ramp
      ctx.fillStyle = "#fff3b0";
      ctx.fillRect(sx - 12, gy - 1, 10, 2);
      ctx.fillRect(sx - 7, gy - 4, 2, 2);
      ctx.fillRect(sx - 5, gy - 6, 2, 2);
    }

    drawFinish(ctx, camX);
  }

  function drawBike(ctx, sx, sy, angle, wobble) {
    const groundY = terrainY(s.x);
    // Ground shadow.
    const shadowX = Math.round(s.x - s.camX);
    const shadowY = Math.round(groundY);
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#000000";
    ctx.fillRect(shadowX - 12, shadowY - 1, 24, 4);
    ctx.globalAlpha = 1;

    const wob = wobble > 0 ? Math.sin(s.time * 40) * 0.15 * wobble : 0;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy) - 12);
    ctx.rotate(angle + wob);

    // Rear wheel.
    ctx.fillStyle = "#16181f";
    ctx.fillRect(-14, 3, 7, 9);
    ctx.fillStyle = "#0e1016";
    ctx.fillRect(-12, 0, 4, 12);
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(-11, 4, 3, 3);

    // Front wheel.
    ctx.fillStyle = "#16181f";
    ctx.fillRect(6, 3, 7, 9);
    ctx.fillStyle = "#0e1016";
    ctx.fillRect(8, 0, 4, 12);
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(8, 4, 3, 3);

    // Forks and handlebars.
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(6, -4, 2, 8);
    ctx.fillRect(4, -8, 2, 5);
    ctx.fillStyle = "#2b303a";
    ctx.fillRect(2, -10, 7, 2);

    // Engine block and exhaust.
    ctx.fillStyle = "#3a4a5e";
    ctx.fillRect(-5, 0, 8, 5);
    ctx.fillStyle = "#cfe0ef";
    ctx.fillRect(-8, -2, 8, 2);
    ctx.fillStyle = "#6e7f96";
    ctx.fillRect(-12, -2, 4, 2);

    // Frame / tank / fender.
    ctx.fillStyle = "#e04a3a";
    ctx.fillRect(-6, -7, 11, 5);
    ctx.fillStyle = "#ff8a3d";
    ctx.fillRect(-4, -8, 6, 2);
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(1, -6, 3, 3);
    ctx.fillStyle = "#e04a3a";
    ctx.fillRect(3, -2, 7, 2);
    ctx.fillStyle = "#b83227";
    ctx.fillRect(-9, -5, 4, 2);

    // Rider leg and boot.
    ctx.fillStyle = "#27364a";
    ctx.fillRect(-4, -3, 5, 5);
    ctx.fillStyle = "#16181f";
    ctx.fillRect(-1, 1, 4, 2);

    // Rider torso.
    ctx.fillStyle = "#2fa4a8";
    ctx.fillRect(-2, -14, 7, 8);
    ctx.fillStyle = "#1f7a80";
    ctx.fillRect(-2, -8, 7, 2);
    ctx.fillStyle = "#cfe0ef";
    ctx.fillRect(2, -13, 2, 5);

    // Arm to handlebars.
    ctx.fillStyle = "#2fa4a8";
    ctx.fillRect(3, -13, 4, 3);
    ctx.fillStyle = "#ffd9ad";
    ctx.fillRect(5, -10, 3, 3);

    // Helmet.
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(0, -20, 8, 6);
    ctx.fillRect(-1, -18, 2, 4);
    ctx.fillStyle = "#ffe27a";
    ctx.fillRect(2, -20, 4, 2);
    ctx.fillStyle = "#16181f";
    ctx.fillRect(5, -17, 4, 2);
    ctx.fillStyle = "#d9a13a";
    ctx.fillRect(0, -21, 6, 2);

    ctx.restore();

    // Boost / overheat exhaust flame.
    if (s.boost) {
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(Math.round(sx) - 22, Math.round(sy) - 7, 6, 4);
      ctx.fillStyle = "#ff7a3d";
      ctx.fillRect(Math.round(sx) - 27, Math.round(sy) - 6, 6, 2);
    } else if (s.overheat > 0) {
      const f = Math.floor(s.time * 20) % 2 === 0;
      ctx.fillStyle = f ? "#ff5a4d" : "#ffb347";
      ctx.fillRect(Math.round(sx) - 19, Math.round(sy) - 8, 4, 3);
    }
  }

  function drawHud(ctx, camX) {
    ctx.fillStyle = "#0d1320";
    ctx.fillRect(0, 0, W, 22);
    ctx.fillStyle = "#33415a";
    ctx.fillRect(0, 21, W, 1);

    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    // Timer.
    const sec = Math.max(0, Math.ceil(s.timer));
    ctx.fillStyle = sec <= 10 ? (Math.floor(s.time * 6) % 2 === 0 ? "#ff5a4d" : "#ffcf5a") : "#e8f0f8";
    ctx.font = "bold 10px monospace";
    ctx.fillText(`TIME ${String(sec).padStart(2, "0")}`, 5, 6);

    // Heat bar.
    ctx.font = "bold 7px monospace";
    ctx.fillStyle = s.overheat > 0 ? "#ff5a4d" : "#9fb4c8";
    ctx.fillText(s.overheat > 0 ? "OVERHEAT" : `HEAT ${Math.round(s.heat)}%`, 60, 2);
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(60, 11, 64, 7);
    ctx.fillStyle = "#0b1018";
    ctx.fillRect(61, 12, 62, 5);
    const heatW = Math.round((62 * s.heat) / 100);
    const flick = s.overheat > 0 && Math.floor(s.time * 12) % 2 === 0;
    ctx.fillStyle = flick ? "#ffffff" : s.heat < 55 ? "#69f0ae" : s.heat < 85 ? "#ffdd55" : "#ff5a4d";
    ctx.fillRect(61, 12, heatW, 5);
    // heat limit tick
    ctx.fillStyle = "#e8f0f8";
    ctx.fillRect(108, 10, 1, 9);

    // Distance bar.
    const distPct = Math.max(0, Math.min(100, Math.floor((s.x / FINISH_X) * 100)));
    ctx.fillStyle = "#9fb4c8";
    ctx.fillText(`DIST ${distPct}%`, 130, 2);
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(130, 11, 54, 7);
    ctx.fillStyle = "#0b1018";
    ctx.fillRect(131, 12, 52, 5);
    ctx.fillStyle = "#49c6e5";
    ctx.fillRect(131, 12, Math.round((52 * Math.min(s.x, FINISH_X)) / FINISH_X), 5);
    // finish tick
    ctx.fillStyle = "#f4f4f4";
    ctx.fillRect(180, 10, 2, 9);

    // Score.
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(6, "0"), W - 5, 7);

    // Speed indicator bottom-right.
    const kmh = Math.round(s.vx * 0.55);
    ctx.fillStyle = "rgba(8,14,24,0.7)";
    ctx.fillRect(W - 58, H - 20, 54, 16);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${kmh} KPH`, W - 7, H - 16);

    // Off-screen finish direction arrow near the end.
    if (s.mode === "playing") {
      const fsx = FINISH_X - camX;
      if (fsx > W - 16) {
        const blink = Math.floor(s.time * 5) % 2 === 0;
        ctx.fillStyle = blink ? "#ffdd55" : "#b58a2a";
        ctx.fillRect(W - 14, 30, 8, 2);
        ctx.fillRect(W - 10, 32, 4, 2);
        ctx.fillRect(W - 8, 34, 2, 2);
        ctx.fillRect(W - 10, 36, 4, 2);
        ctx.fillRect(W - 14, 38, 8, 2);
      }
    }

    if (s.flash > 0) {
      ctx.globalAlpha = Math.min(1, s.flash * 2.2);
      ctx.fillStyle = "#0d1320";
      ctx.fillRect(90, 27, 140, 15);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(s.flashText, 160, 30);
      ctx.globalAlpha = 1;
    }
  }

  function render(ctx) {
    ctx.imageSmoothingEnabled = false;
    drawBackground(ctx, s.camX);
    drawTerrain(ctx, s.camX);

    // Particles behind bike.
    for (const p of s.particles) {
      const sx = Math.round(p.x - s.camX);
      if (sx < -6 || sx > W + 6) continue;
      ctx.globalAlpha = Math.max(0.15, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;

    const sx = s.x - s.camX;
    drawBike(ctx, sx, s.y, s.angle, s.wobble);

    drawHud(ctx, s.camX);

    if (s.mode === "playing") {
      // Small control reminder along bottom-left.
      ctx.fillStyle = "rgba(8,14,24,0.65)";
      ctx.fillRect(4, H - 20, 158, 16);
      ctx.fillStyle = "#9fb4c8";
      ctx.font = "bold 7px monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("RIGHT/UP GAS  LEFT/DOWN BRAKE", 8, H - 17);
    }

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    const distPct = Math.max(0, Math.min(100, Math.floor((s.x / FINISH_X) * 100)));
    return {
      state: s.mode,
      score: Math.floor(s.score),
      time: Math.max(0, Math.ceil(s.timer)),
      label: `TIME ${Math.max(0, Math.ceil(s.timer))}  HEAT ${Math.round(s.heat)}%  DIST ${distPct}%`,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, update, render, getState };
}
