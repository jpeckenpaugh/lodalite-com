// LDL-018 Midnight Courier
// Building cross-section lift game: carry three packages to marked doors before closing.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const FLOORS = 5;
const FLOOR_GAP = 41;
const TOP_FLOOR_Y = 58;
/* floor(f) = TOP_FLOOR_Y + f * FLOOR_GAP; floor 0 is the top floor. */
const WALK_SPEED = 82;
const ELEV_SPEED = 86;
const HUD_H = 22;
const START_TIME = 60;

const SHAFTS = [
  { x: 64, w: 24 },
  { x: 224, w: 24 },
];

const DOOR_DEFS = [
  { floor: 0, x: 150 },
  { floor: 2, x: 36 },
  { floor: 3, x: 290 },
];

const GUARD_DEFS = [
  { floor: 0, lo: 100, hi: 210, x: 150, dir: 1, speed: 36 },
  { floor: 1, lo: 100, hi: 210, x: 115, dir: -1, speed: 42 },
  { floor: 2, lo: 100, hi: 210, x: 190, dir: 1, speed: 38 },
];

function floorY(f) {
  return TOP_FLOOR_Y + f * FLOOR_GAP;
}

export function createGame({ seed = 1 } = {}) {
  const s = {
    rng: createRng(seed),
    mode: "playing",
    message: "",
    score: 0,
    lives: 3,
    time: START_TIME,
    delivered: 0,
    player: {
      x: 36,
      floor: 4,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln: 1.0,
      moving: false,
    },
    cars: [],
    doors: [],
    guards: [],
    particles: [],
    callCd: 0,
    flash: 0,
    flashText: "",
    anim: 0,
  };

  function reset(newSeed = 1) {
    s.rng = createRng(newSeed);
    s.mode = "playing";
    s.message = "";
    s.score = 0;
    s.lives = 3;
    s.time = START_TIME;
    s.delivered = 0;
    s.player = {
      x: 36,
      floor: 4,
      mode: "walk",
      shaft: 0,
      facing: 1,
      invuln: 1.0,
      moving: false,
    };
    s.cars = [
      { shaft: 0, x: SHAFTS[0].x, w: SHAFTS[0].w, y: floorY(4), floor: 4, targetFloor: 4, moving: false },
      { shaft: 1, x: SHAFTS[1].x, w: SHAFTS[1].w, y: floorY(2), floor: 2, targetFloor: 2, moving: false },
    ];
    s.doors = DOOR_DEFS.map((d) => ({ floor: d.floor, x: d.x, delivered: false }));
    s.guards = GUARD_DEFS.map((g) => ({ ...g }));
    s.particles = [];
    s.callCd = 0;
    s.flash = 0;
    s.flashText = "";
    s.anim = 0;
  }

  function setFlash(text, t = 1.1) {
    s.flashText = text;
    s.flash = t;
  }

  function burst(x, y, color, count = 8, speed = 55) {
    for (let i = 0; i < count; i++) {
      const a = s.rng.next() * Math.PI * 2;
      const sp = speed * (0.3 + s.rng.next() * 0.8);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.28 + s.rng.next() * 0.32,
        maxLife: 0.6,
        color,
        size: s.rng.next() < 0.35 ? 3 : 2,
      });
    }
  }

  function win() {
    if (s.mode !== "playing") return;
    s.mode = "won";
    s.message = "ALL DELIVERED";
    s.score += Math.floor(s.time) * 15;
  }

  function gameOver(msg) {
    if (s.mode !== "playing") return;
    s.mode = "over";
    s.message = msg;
  }

  function carAtFloor(car, floor) {
    return !car.moving && Math.abs(car.y - floorY(floor)) < 0.5;
  }

  function playerFeetY() {
    if (s.player.mode === "walk") return floorY(s.player.floor);
    return s.cars[s.player.shaft].y;
  }

  function hitPlayer(guard) {
    if (s.mode !== "playing" || s.player.invuln > 0) return;
    burst(guard.x, floorY(guard.floor) - 10, "#ffb347", 9, 60);
    s.lives -= 1;
    s.player.invuln = 1.9;
    setFlash("PATROL HIT!", 1.2);
    if (s.lives <= 0) {
      s.lives = 0;
      gameOver("COURIER DOWN");
      return;
    }
    // Return to the street entrance.
    s.player.x = 36;
    s.player.floor = 4;
    s.player.mode = "walk";
    s.player.shaft = 0;
    s.player.facing = 1;
  }

  function updateCars(dt) {
    for (const car of s.cars) {
      if (!car.moving) continue;
      const ty = floorY(car.targetFloor);
      if (car.y < ty - 0.5) {
        car.y = Math.min(ty, car.y + ELEV_SPEED * dt);
      } else if (car.y > ty + 0.5) {
        car.y = Math.max(ty, car.y - ELEV_SPEED * dt);
      }
      if (Math.abs(car.y - ty) < 0.5) {
        car.y = ty;
        car.floor = car.targetFloor;
        car.moving = false;
        if (s.player.mode === "ride" && s.player.shaft === car.shaft) {
          s.player.floor = car.floor;
        }
      }
    }
  }

  function updateGuards(dt) {
    for (const g of s.guards) {
      g.x += g.dir * g.speed * dt;
      if (g.x >= g.hi) {
        g.x = g.hi;
        g.dir = -1;
      } else if (g.x <= g.lo) {
        g.x = g.lo;
        g.dir = 1;
      }
    }
  }

  function checkGuards() {
    const p = s.player;
    if (p.invuln > 0) return;
    const py = playerFeetY();
    for (const g of s.guards) {
      const gy = floorY(g.floor);
      if (Math.abs(py - gy) < 14 && Math.abs(g.x - p.x) < 10) {
        hitPlayer(g);
        if (s.mode !== "playing") return;
      }
    }
  }

  function tryDeliver(input) {
    if (!input.hit(BUTTON_BITS.A)) return false;
    const p = s.player;
    if (p.mode !== "walk") return false;
    for (const d of s.doors) {
      if (d.delivered) continue;
      if (d.floor !== p.floor) continue;
      if (Math.abs(d.x - p.x) > 13) continue;
      d.delivered = true;
      s.delivered += 1;
      s.score += 400;
      burst(d.x, floorY(d.floor) - 16, "#ffdd55", 10, 55);
      burst(d.x, floorY(d.floor) - 16, "#69f0ae", 6, 40);
      setFlash(`PACKAGE ${s.delivered}/3 DELIVERED`, 1.2);
      if (s.delivered >= 3) win();
      return true;
    }
    return false;
  }

  function updatePlayer(input, dt) {
    const p = s.player;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    s.callCd = Math.max(0, s.callCd - dt);
    s.anim += dt;

    const ax = input.axisX();
    const ay = input.axisY();

    if (p.mode === "walk") {
      if (ax !== 0) p.facing = ax;
      p.moving = ax !== 0;

      // Horizontal walking with lift shafts blocked unless the car is at this floor.
      let nx = p.x + ax * WALK_SPEED * dt;
      for (const car of s.cars) {
        const sh = SHAFTS[car.shaft];
        const atFloor = carAtFloor(car, p.floor);
        if (!atFloor && nx > sh.x - 2 && nx < sh.x + sh.w + 2) {
          if (p.x <= sh.x + sh.w / 2) nx = Math.min(nx, sh.x - 2);
          else nx = Math.max(nx, sh.x + sh.w + 2);
        }
      }
      p.x = Math.max(14, Math.min(306, nx));

      // Is the courier standing on an idle lift car?
      let onCarIdx = -1;
      for (const car of s.cars) {
        const sh = SHAFTS[car.shaft];
        if (p.x > sh.x && p.x < sh.x + sh.w && carAtFloor(car, p.floor)) {
          onCarIdx = car.shaft;
          break;
        }
      }

      if (ay !== 0 && s.callCd <= 0) {
        if (onCarIdx >= 0) {
          // Step onto the car and ride in the chosen direction.
          const car = s.cars[onCarIdx];
          p.mode = "ride";
          p.shaft = onCarIdx;
          p.x = car.x + car.w / 2;
          const nf = Math.max(0, Math.min(FLOORS - 1, p.floor + Math.sign(ay)));
          if (nf !== car.floor) {
            car.targetFloor = nf;
            car.moving = true;
          }
          s.callCd = 0.22;
        } else {
          // Near a shaft doorway: call or board a lift.
          for (const car of s.cars) {
            const sh = SHAFTS[car.shaft];
            if (Math.abs(p.x - (sh.x + sh.w / 2)) < 22) {
              if (carAtFloor(car, p.floor)) {
                p.mode = "ride";
                p.shaft = car.shaft;
                p.x = sh.x + sh.w / 2;
                const nf = Math.max(0, Math.min(FLOORS - 1, p.floor + Math.sign(ay)));
                if (nf !== car.floor) {
                  car.targetFloor = nf;
                  car.moving = true;
                }
              } else {
                car.targetFloor = p.floor;
                car.moving = true;
                setFlash("LIFT CALLED", 0.7);
              }
              s.callCd = 0.28;
              break;
            }
          }
        }
      }

      if (p.mode === "walk" && !tryDeliver(input)) {
        checkGuards();
      }
    } else {
      // Riding a lift.
      p.moving = false;
      const car = s.cars[p.shaft];
      const sh = SHAFTS[p.shaft];
      p.x = sh.x + sh.w / 2;
      p.floor = car.floor;
      if (!car.moving) {
        p.floor = car.floor;
        if (ax !== 0) {
          // Step off to the side.
          p.mode = "walk";
          p.facing = ax;
          p.x = Math.max(14, Math.min(306, ax < 0 ? sh.x - 4 : sh.x + sh.w + 4));
        } else if (ay !== 0 && s.callCd <= 0) {
          const nf = Math.max(0, Math.min(FLOORS - 1, car.floor + Math.sign(ay)));
          if (nf !== car.floor) {
            car.targetFloor = nf;
            car.moving = true;
          }
          s.callCd = 0.22;
        }
      }
      checkGuards();
    }
  }

  function update(input, dt) {
    if (s.mode !== "playing") return;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - dt);

    s.time -= dt;
    if (s.time <= 0) {
      s.time = 0;
      gameOver("BUILDING CLOSED");
      return;
    }

    updateGuards(dt);
    updateCars(dt);
    updatePlayer(input, dt);
    if (s.mode !== "playing") return;

    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  // ---------- Rendering ----------

  function drawPackageIcon(ctx, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 10, 9);
    ctx.fillStyle = "#7a431d";
    ctx.fillRect(x + 4, y, 2, 9);
    ctx.fillRect(x, y + 3, 10, 2);
    ctx.fillStyle = "#ffe27a";
    ctx.fillRect(x + 1, y + 6, 3, 2);
  }

  function drawDoor(ctx, d) {
    const gy = floorY(d.floor);
    const x = d.x;
    const y = gy - 27;
    // back wall shadow
    ctx.fillStyle = "#0b111c";
    ctx.fillRect(x - 11, y - 2, 22, 31);
    if (d.delivered) {
      ctx.fillStyle = "#1f5a48";
      ctx.fillRect(x - 9, y, 18, 27);
      ctx.fillStyle = "#69f0ae";
      ctx.fillRect(x - 9, y, 18, 2);
      ctx.fillRect(x - 9, y, 2, 27);
      ctx.fillRect(x + 7, y, 2, 27);
      // check mark
      ctx.fillStyle = "#b9ffe0";
      ctx.fillRect(x - 5, y + 11, 3, 3);
      ctx.fillRect(x - 2, y + 14, 3, 3);
      ctx.fillRect(x + 1, y + 11, 3, 3);
      ctx.fillRect(x + 4, y + 8, 3, 3);
    } else {
      const blink = Math.floor(s.anim * 4) % 2 === 0;
      ctx.fillStyle = "#3a2f22";
      ctx.fillRect(x - 9, y, 18, 27);
      ctx.fillStyle = blink ? "#ffcf5a" : "#d99a3a";
      ctx.fillRect(x - 9, y, 18, 2);
      ctx.fillRect(x - 9, y, 2, 27);
      ctx.fillRect(x + 7, y, 2, 27);
      ctx.fillStyle = "#8a5a2a";
      ctx.fillRect(x - 3, y + 6, 6, 17);
      ctx.fillStyle = "#ffe27a";
      ctx.fillRect(x - 1, y + 12, 2, 2);
      // floating package marker
      drawPackageIcon(ctx, x - 5, y - 13 + (blink ? 0 : -1), "#ffcf5a");
    }
  }

  function drawGuard(ctx, g) {
    const gy = floorY(g.floor);
    const x = Math.round(g.x);
    // flashlight cone
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#ffe27a";
    if (g.dir > 0) ctx.fillRect(x + 6, gy - 12, 20, 5);
    else ctx.fillRect(x - 26, gy - 12, 20, 5);
    ctx.globalAlpha = 1;
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(x - 7, gy - 1, 14, 3);
    // legs
    ctx.fillStyle = "#222a38";
    const walk = Math.floor(s.anim * 7 + g.floor * 3) % 2 === 0;
    ctx.fillRect(x - 4, gy - 5, 3, 5);
    ctx.fillRect(x + 1, gy - 5, 3, 5);
    if (walk) {
      ctx.fillStyle = "#2f3a4c";
      ctx.fillRect(x - 5, gy - 2, 4, 2);
    }
    // coat
    ctx.fillStyle = "#9c3b4c";
    ctx.fillRect(x - 5, gy - 15, 10, 11);
    ctx.fillStyle = "#712a38";
    ctx.fillRect(x - 5, gy - 6, 10, 2);
    // arm + torch
    ctx.fillStyle = "#9c3b4c";
    ctx.fillRect(x + (g.dir > 0 ? 4 : -7), gy - 12, 3, 5);
    ctx.fillStyle = "#d9d2a8";
    ctx.fillRect(x + (g.dir > 0 ? 7 : -9), gy - 13, 2, 3);
    // head
    ctx.fillStyle = "#f0c69a";
    ctx.fillRect(x - 4, gy - 21, 8, 6);
    // cap
    ctx.fillStyle = "#3b2a4a";
    ctx.fillRect(x - 5, gy - 23, 10, 3);
    ctx.fillRect(x + (g.dir > 0 ? 3 : -6), gy - 21, 3, 1);
    // eye glint
    ctx.fillStyle = "#1a1a22";
    ctx.fillRect(x + (g.dir > 0 ? 1 : -2), gy - 19, 1, 1);
  }

  function drawCourier(ctx, x, feetY, facing, moving) {
    const ix = Math.round(x);
    const iy = Math.round(feetY);
    // shadow
    ctx.fillStyle = "rgba(0,0,0,0.4)";
    ctx.fillRect(ix - 7, iy - 1, 14, 3);
    // legs
    ctx.fillStyle = "#27364a";
    const step = moving && Math.floor(s.anim * 10) % 2 === 0;
    ctx.fillRect(ix - 4, iy - 6, 3, 6);
    ctx.fillRect(ix + 1, iy - 6, 3, 6);
    if (step) {
      ctx.fillStyle = "#1a2534";
      ctx.fillRect(ix - 5, iy - 2, 4, 2);
    }
    // jacket
    ctx.fillStyle = "#2fa4a8";
    ctx.fillRect(ix - 5, iy - 16, 10, 11);
    ctx.fillStyle = "#1f7a80";
    ctx.fillRect(ix - 5, iy - 8, 10, 3);
    // shirt zip
    ctx.fillStyle = "#cfe0ef";
    ctx.fillRect(ix - 1, iy - 15, 2, 8);
    // arms
    ctx.fillStyle = "#2fa4a8";
    ctx.fillRect(ix + (facing > 0 ? 4 : -7), iy - 14, 3, 6);
    ctx.fillStyle = "#ffd9ad";
    ctx.fillRect(ix + (facing > 0 ? 5 : -7), iy - 9, 2, 3);
    // head
    ctx.fillStyle = "#ffd9ad";
    ctx.fillRect(ix - 4, iy - 22, 8, 6);
    // cap
    ctx.fillStyle = "#1f7a80";
    ctx.fillRect(ix - 5, iy - 24, 10, 3);
    ctx.fillRect(ix + (facing > 0 ? 2 : -6), iy - 22, 4, 2);
    // eye
    ctx.fillStyle = "#1a1a22";
    ctx.fillRect(ix + (facing > 0 ? 2 : -3), iy - 20, 1, 2);
    // delivery backpack / package
    ctx.fillStyle = "#b56b2e";
    const bx = facing > 0 ? ix - 11 : ix + 6;
    ctx.fillRect(bx, iy - 18, 5, 10);
    ctx.fillStyle = "#e09a4c";
    ctx.fillRect(bx, iy - 18, 5, 2);
    ctx.fillStyle = "#ffe27a";
    ctx.fillRect(bx + 2, iy - 13, 2, 2);
  }

  function drawHud(ctx) {
    ctx.fillStyle = "#060b14";
    ctx.fillRect(0, 0, W, HUD_H);
    ctx.fillStyle = "#3a4a5e";
    ctx.fillRect(0, HUD_H - 1, W, 1);

    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    // Packages.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "bold 9px monospace";
    ctx.fillText("PKG", 5, 7);
    for (let i = 0; i < 3; i++) {
      const done = i < s.delivered;
      drawPackageIcon(ctx, 30 + i * 12, 6, done ? "#69f0ae" : "#5a4a32");
      if (done) {
        ctx.fillStyle = "#0b2a22";
        ctx.fillRect(32 + i * 12, 9, 2, 2);
        ctx.fillRect(35 + i * 12, 11, 2, 2);
      }
    }

    // Timer.
    const sec = Math.ceil(s.time);
    const urgent = sec <= 10 ? Math.floor(s.anim * 6) % 2 === 0 : false;
    ctx.fillStyle = urgent ? "#ff5a4d" : "#cfe0ef";
    ctx.fillText("TIME", 76, 7);
    ctx.fillStyle = urgent ? "#ffcf5a" : "#ffe27a";
    ctx.fillText(String(Math.max(0, sec)).padStart(2, "0"), 108, 7);
    // little clock
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(71, 9, 3, 5);

    // Lives.
    for (let i = 0; i < 3; i++) {
      const lx = 136 + i * 11;
      ctx.fillStyle = i < s.lives ? "#ffcf5a" : "#34404f";
      ctx.fillRect(lx, 8, 8, 4);
      ctx.fillRect(lx + 1, 6, 6, 2);
    }

    // Score.
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 10px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(5, "0"), W - 5, 6);
  }

  function render(ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#070d18";
    ctx.fillRect(0, 0, W, H);

    // Building interior wall bands.
    for (let f = 0; f < FLOORS; f++) {
      const yTop = f === 0 ? HUD_H : floorY(f - 1) + 4;
      const yBot = floorY(f);
      ctx.fillStyle = f % 2 === 0 ? "#1a2433" : "#182230";
      ctx.fillRect(8, yTop, W - 16, yBot - yTop);
      // brick lines
      ctx.fillStyle = f % 2 === 0 ? "#202c3e" : "#1e2939";
      for (let y = yTop + 8; y < yBot - 2; y += 10) {
        ctx.fillRect(8, y, W - 16, 1);
        for (let x = 16 + ((y / 10) % 2) * 12; x < W - 8; x += 24) {
          ctx.fillRect(x, y, 1, 8);
        }
      }
      // skyline windows / vents in wall
      ctx.fillStyle = "#0e1724";
      for (let wx = 100; wx < 220; wx += 30) {
        if (wx > 56 && wx < 96) continue;
        if (wx > 216 && wx < 256) continue;
        ctx.fillRect(wx, yTop + 5, 10, 8);
        ctx.fillStyle = f % 3 === 0 ? "#3a4a5e" : "#243247";
        ctx.fillRect(wx + 1, yTop + 6, 8, 2);
        ctx.fillStyle = "#0e1724";
      }
    }

    // Side exterior walls.
    ctx.fillStyle = "#0d1420";
    ctx.fillRect(0, HUD_H, 8, H - HUD_H);
    ctx.fillRect(W - 8, HUD_H, 8, H - HUD_H);
    ctx.fillStyle = "#263348";
    ctx.fillRect(8, HUD_H, 2, H - HUD_H);
    ctx.fillRect(W - 10, HUD_H, 2, H - HUD_H);
    // tiny exterior windows on edges
    for (let f = 0; f < FLOORS; f++) {
      const gy = floorY(f);
      ctx.fillStyle = f % 2 === 0 ? "#ffcf5a" : "#3a4a5e";
      ctx.fillRect(2, gy - 22, 4, 6);
      ctx.fillRect(W - 6, gy - 22, 4, 6);
    }

    // Target doors.
    for (const d of s.doors) drawDoor(ctx, d);

    // Shaft channels (behind slabs).
    for (const car of s.cars) {
      const sh = SHAFTS[car.shaft];
      ctx.fillStyle = "#070c14";
      ctx.fillRect(sh.x, HUD_H, sh.w, floorY(4) - HUD_H);
      ctx.fillStyle = "#16202e";
      ctx.fillRect(sh.x + 2, HUD_H, 2, floorY(4) - HUD_H);
      ctx.fillRect(sh.x + sh.w - 4, HUD_H, 2, floorY(4) - HUD_H);
      for (let f = 0; f < FLOORS; f++) {
        ctx.fillStyle = "#2a3648";
        ctx.fillRect(sh.x, floorY(f) - 1, sh.w, 2);
      }
    }

    // Floor slabs (gaps at shafts).
    const slabs = [
      [8, SHAFTS[0].x],
      [SHAFTS[0].x + SHAFTS[0].w, SHAFTS[1].x],
      [SHAFTS[1].x + SHAFTS[1].w, W - 8],
    ];
    for (let f = 0; f < FLOORS; f++) {
      const gy = floorY(f);
      for (const [x0, x1] of slabs) {
        ctx.fillStyle = "#5a6475";
        ctx.fillRect(x0, gy, x1 - x0, 4);
        ctx.fillStyle = "#2a3444";
        ctx.fillRect(x0, gy + 3, x1 - x0, 1);
        ctx.fillStyle = "#7f8ea3";
        ctx.fillRect(x0, gy, x1 - x0, 1);
      }
    }
    // street/foundation below bottom floor.
    ctx.fillStyle = "#0a101a";
    ctx.fillRect(8, floorY(4) + 4, W - 16, H - floorY(4) - 4);
    ctx.fillStyle = "#1a2433";
    for (let x = 16; x < W - 16; x += 24) ctx.fillRect(x, floorY(4) + 8, 12, 2);
    // entrance mat
    ctx.fillStyle = "#2fa4a8";
    ctx.fillRect(26, floorY(4) + 1, 20, 3);

    // Cars (frames).
    for (const car of s.cars) {
      const cx = car.x;
      const top = Math.round(car.y) - 26;
      // cable
      ctx.fillStyle = "#3a4a5e";
      ctx.fillRect(cx + 11, HUD_H, 2, Math.max(0, top - HUD_H));
      // frame
      ctx.fillStyle = "#ffcf5a";
      ctx.fillRect(cx + 1, top, 22, 3);
      ctx.fillStyle = "#c9893a";
      ctx.fillRect(cx + 1, top + 2, 22, 1);
      ctx.fillStyle = car.moving ? "#2a1f14" : "#3a2a1a";
      ctx.fillRect(cx + 3, top + 3, 18, 20);
      ctx.fillStyle = "#8fa3b8";
      ctx.fillRect(cx + 1, top + 3, 2, 23);
      ctx.fillRect(cx + 21, top + 3, 2, 23);
      ctx.fillStyle = "#5a6475";
      ctx.fillRect(cx + 1, top + 23, 22, 3);
      ctx.fillStyle = car.moving ? "#ffdd55" : "#69f0ae";
      ctx.fillRect(cx + 10, top + 5, 4, 2);
    }

    // Guards.
    for (const g of s.guards) drawGuard(ctx, g);

    // Courier.
    const p = s.player;
    if (!(p.invuln > 0 && Math.floor(s.anim * 18) % 2 === 0)) {
      const feet = playerFeetY();
      const moving = p.mode === "ride" ? s.cars[p.shaft].moving : !!p.moving;
      drawCourier(ctx, p.x, feet, p.facing, moving);
    }

    // Particles.
    for (const pt of s.particles) {
      ctx.globalAlpha = Math.max(0.2, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Subtle scanline / vignette border omitted for clarity.

    drawHud(ctx);

    if (s.flash > 0) {
      ctx.globalAlpha = Math.min(1, s.flash * 2);
      ctx.fillStyle = "#060b14";
      ctx.fillRect(70, 28, 180, 16);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(s.flashText, 160, 31);
      ctx.globalAlpha = 1;
    }

    // Hint line at bottom.
    ctx.fillStyle = "#7b8ea3";
    ctx.font = "bold 8px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("A DELIVER  UP/DOWN RIDE LIFTS", 160, 230);

    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function getState() {
    return {
      state: s.mode,
      score: Math.floor(s.score),
      lives: s.lives,
      time: Math.max(0, Math.ceil(s.time)),
      label: `PACKAGES ${s.delivered}/3  TIME ${Math.max(0, Math.ceil(s.time))}`,
      message: s.message,
    };
  }

  reset(seed);
  return { reset, update, render, getState };
}
