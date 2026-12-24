// LDL-006 Marsh Crossing
// Hop across drifting leaves and logs before daylight fades.
// Controls: D-pad hops one grid cell. No A/B actions.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;

const HUD_H = 22;
const ROW_H = 24;
const FAR_Y = HUD_H;                    // row 0 top
const WATER_Y = HUD_H + ROW_H;          // row 1 top = 46
const BANK_Y = WATER_Y + 7 * ROW_H;     // row 8 top = 214
const WATER_ROWS = 7;
const BOTTOM_ROW = 8;
const COL_STEP = 16;
const PLAYER_MIN_X = 9;
const PLAYER_MAX_X = W - 9;

const TIME_LIMIT = 60;
const CROSSINGS_TO_WIN = 3;
const START_LIVES = 3;
const HOP_COOLDOWN = 0.13;
const HOP_BUFFER = 0.12;
const STAND_TOLERANCE = 5;

const LANE_DEFS = [
  { dir: 1, speed: 22, count: 5, wMin: 38, wMax: 46, type: "leaf", hazard: false },
  { dir: -1, speed: 28, count: 4, wMin: 48, wMax: 58, type: "log", hazard: false },
  { dir: 1, speed: 48, count: 5, wMin: 32, wMax: 38, type: "leaf", hazard: true },
  { dir: -1, speed: 18, count: 4, wMin: 50, wMax: 60, type: "log", hazard: false },
  { dir: 1, speed: 36, count: 5, wMin: 38, wMax: 46, type: "leaf", hazard: false },
  { dir: -1, speed: 52, count: 5, wMin: 30, wMax: 36, type: "leaf", hazard: true },
  { dir: 1, speed: 24, count: 4, wMin: 50, wMax: 60, type: "log", hazard: false },
];

function isDown(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return !!input.down(bit);
  return !!((input.held || 0) & bit);
}

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  return !!((input.active ?? (input.held || 0) | (input.pressed || 0)) & bit);
}

function rowCenterY(row) {
  if (row === 0) return FAR_Y + ROW_H / 2;
  if (row === BOTTOM_ROW) return BANK_Y + ROW_H / 2;
  return WATER_Y + (row - 1) * ROW_H + ROW_H / 2;
}

export function createGame({ seed = 1 } = {}) {
  let rng;
  let lanes;
  let player;
  let state;
  let score;
  let lives;
  let crossings;
  let timeLeft;
  let cooldown;
  let bufferedDir;
  let bufferTimer;
  let invuln;
  let hopPulse;
  let facing;
  let elapsed;
  let message;

  const reset = (newSeed = 1) => {
    rng = createRng(newSeed);
    lanes = [];
    for (let i = 0; i < WATER_ROWS; i++) {
      const def = LANE_DEFS[i];
      const y = WATER_Y + i * ROW_H + ROW_H / 2;
      const spacing = W / def.count;
      const platforms = [];
      let lanePhase = 0;
      for (let k = 0; k < def.count; k++) {
        const w = rng.int(def.wMin, def.wMax);
        const slack = Math.max(1, Math.floor(spacing - w));
        const x = k * spacing + rng.int(0, slack);
        platforms.push({ x, w, y, vx: def.dir * def.speed, type: def.type });
        lanePhase += x * 0.013;
      }
      lanes.push({ ...def, y, platforms, phase: lanePhase, index: i });
    }
    player = { row: BOTTOM_ROW, x: W / 2 };
    state = "playing";
    score = 0;
    lives = START_LIVES;
    crossings = 0;
    timeLeft = TIME_LIMIT;
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    invuln = 0;
    hopPulse = 0;
    facing = 1;
    elapsed = 0;
    message = "";
  };

  const platformAt = (laneIndex, x) => {
    const lane = lanes[laneIndex];
    if (!lane) return null;
    for (const p of lane.platforms) {
      if (x >= p.x - STAND_TOLERANCE && x <= p.x + p.w + STAND_TOLERANCE) return p;
    }
    return null;
  };

  const loseLife = (reason) => {
    lives -= 1;
    bufferedDir = null;
    bufferTimer = 0;
    cooldown = 0;
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = reason;
      return;
    }
    player.row = BOTTOM_ROW;
    player.x = W / 2;
    invuln = 0.55;
    cooldown = 0.2;
    hopPulse = 0;
    facing = 1;
  };

  const hop = (dir) => {
    const { dc, dr } = dir;
    if (dc !== 0) facing = dc;
    const targetRow = player.row + dr;
    if (targetRow > BOTTOM_ROW || targetRow < 0) {
      if (dc === 0) return; // cannot hop further down/up out of bounds
    }
    const targetX = Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, player.x + dc * COL_STEP));

    if (targetRow === BOTTOM_ROW) {
      // Bank: free horizontal shuffling.
      player.x = targetX;
      player.row = BOTTOM_ROW;
      hopPulse = 0.12;
      return;
    }

    if (targetRow === 0) {
      if (player.row !== 1) return;
      // Reached the far bank!
      crossings += 1;
      score += 100;
      player.row = BOTTOM_ROW;
      player.x = W / 2;
      cooldown = HOP_COOLDOWN;
      hopPulse = 0.14;
      facing = 1;
      bufferedDir = null;
      if (crossings >= CROSSINGS_TO_WIN) {
        state = "won";
        message = "Far bank reached!";
      }
      return;
    }

    // Target is a water lane (1..7).
    if (dr !== 0) {
      // Vertical hop keeps x; horizontal on same lane shifts x.
      player.x = targetX;
      player.row = targetRow;
    } else {
      player.x = targetX;
    }

    const laneIndex = targetRow - 1;
    const pad = platformAt(laneIndex, player.x);
    if (pad) {
      hopPulse = 0.12;
      cooldown = HOP_COOLDOWN;
    } else {
      loseLife("Splash! The current took you.");
    }
  };

  const readDir = (input) => {
    if (isHit(input, UP)) return { dc: 0, dr: -1 };
    if (isHit(input, DOWN)) return { dc: 0, dr: 1 };
    if (isHit(input, LEFT)) return { dc: -1, dr: 0 };
    if (isHit(input, RIGHT)) return { dc: 1, dr: 0 };
    // Held direction after cooldown for continuous hopping.
    if (isDown(input, UP)) return { dc: 0, dr: -1 };
    if (isDown(input, DOWN)) return { dc: 0, dr: 1 };
    if (isDown(input, LEFT)) return { dc: -1, dr: 0 };
    if (isDown(input, RIGHT)) return { dc: 1, dr: 0 };
    return null;
  };

  const update = (input, dtRaw) => {
    if (state !== "playing") return;
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    elapsed += dt;
    timeLeft -= dt;

    // Move drifting platforms.
    for (const lane of lanes) {
      for (const p of lane.platforms) {
        p.x += p.vx * dt;
        if (p.vx > 0 && p.x > W + 14) p.x -= W + p.w + 28;
        if (p.vx < 0 && p.x + p.w < -14) p.x += W + p.w + 28;
      }
    }

    if (cooldown > 0) cooldown -= dt;
    if (bufferTimer > 0) bufferTimer -= dt;
    if (invuln > 0) invuln -= dt;
    if (hopPulse > 0) hopPulse -= dt;

    // Carry the player on the current leaf/log.
    if (player.row >= 1 && player.row <= WATER_ROWS) {
      const lane = lanes[player.row - 1];
      const pad = platformAt(player.row - 1, player.x);
      if (!pad) {
        loseLife("Splash! The current took you.");
      } else {
        player.x += lane.dir * lane.speed * dt;
        if (player.x < PLAYER_MIN_X - 2 || player.x > PLAYER_MAX_X + 2) {
          loseLife("Swept off the marsh edge!");
        }
      }
    }

    if (state === "playing") {
      // Buffer taps so quick presses during the short cooldown are never lost.
      const dir = readDir(input);
      if (dir) {
        if (cooldown <= 0) {
          hop(dir);
        } else if (isHit(input, UP) || isHit(input, DOWN) || isHit(input, LEFT) || isHit(input, RIGHT)) {
          bufferedDir = dir;
          bufferTimer = HOP_BUFFER;
        }
      }
      if (state === "playing" && cooldown <= 0 && bufferedDir && bufferTimer > 0) {
        const dirB = bufferedDir;
        bufferedDir = null;
        bufferTimer = 0;
        hop(dirB);
      }
    }

    if (state === "playing" && timeLeft <= 0) {
      timeLeft = 0;
      state = "over";
      message = "Daylight faded over the marsh.";
    }
  };

  const drawHeart = (x, y, full) => {
    const c = full ? "#ff7a6b" : "#463b3b";
    rect(ctxRef, x + 1, y, 5, 1, c);
    rect(ctxRef, x, y + 1, 7, 2, c);
    rect(ctxRef, x, y + 3, 7, 1, c);
    rect(ctxRef, x + 1, y + 4, 5, 1, c);
    rect(ctxRef, x + 2, y + 5, 3, 1, c);
    rect(ctxRef, x + 3, y + 6, 1, 1, c);
  };

  let ctxRef = null;

  const drawLeaf = (ctx, x, y, w, animate) => {
    const px = Math.round(x);
    const py = Math.round(y);
    // Pixel oval leaf with pointed ends.
    rect(ctx, px + 4, py - 6, w - 8, 12, "#1f5b39");
    rect(ctx, px + 2, py - 5, w - 4, 10, "#2e7d4b");
    rect(ctx, px, py - 3, w, 6, "#3a9259");
    rect(ctx, px + 4, py - 4, w - 8, 2, "#69c97f");
    rect(ctx, px + 6, py + 1, w - 12, 1, "#1f5b39");
    // Leaf vein.
    rect(ctx, px + 5, py, w - 10, 1, "#8fe59c");
    if (animate) {
      const glint = (Math.floor(animate * 6) % 2) * 3;
      rect(ctx, px + 8 + glint, py - 3, 2, 1, "#c8ffd0");
    }
  };

  const drawLog = (ctx, x, y, w) => {
    const px = Math.round(x);
    const py = Math.round(y);
    rect(ctx, px + 2, py - 6, w - 4, 12, "#4a2c1c");
    rect(ctx, px + 1, py - 5, w - 2, 10, "#7a4a2b");
    rect(ctx, px, py - 3, w, 6, "#96603a");
    rect(ctx, px + 2, py - 4, w - 4, 2, "#c58a55");
    // End rings.
    rect(ctx, px + 3, py - 3, 3, 6, "#d7a66a");
    rect(ctx, px + w - 6, py - 3, 3, 6, "#d7a66a");
    rect(ctx, px + 4, py - 1, 1, 2, "#7a4a2b");
    rect(ctx, px + w - 5, py - 1, 1, 2, "#7a4a2b");
    // Bark lines.
    for (let i = 0; i < 3; i++) {
      const bx = Math.round(px + w * 0.25 + i * (w * 0.18));
      rect(ctx, bx, py - 1, Math.max(3, Math.floor(w * 0.12)), 1, "#5e361f");
    }
  };

  const drawPlayer = (ctx) => {
    if (invuln > 0 && Math.floor(invuln * 24) % 2 === 0) return;
    const cx = Math.round(player.x);
    const squeeze = hopPulse > 0 ? 2 : 0;
    const cy = Math.round(rowCenterY(player.row)) - (hopPulse > 0 ? 1 : 0);
    // Soft shadow.
    rect(ctx, cx - 5, cy + 7, 10, 1, "rgba(0,0,0,0.25)");
    // Hind legs.
    rect(ctx, cx - 6, cy + 4, 3, 4, "#2c6e3f");
    rect(ctx, cx + 3, cy + 4, 3, 4, "#2c6e3f");
    // Body.
    rect(ctx, cx - 5, cy - 2 + squeeze, 10, 8 - squeeze, "#46a85a");
    rect(ctx, cx - 4, cy - 5 + squeeze, 8, 4, "#57bd68");
    rect(ctx, cx - 3, cy - 3 + squeeze, 6, 3, "#8be08c");
    rect(ctx, cx - 4, cy + 2, 8, 3, "#d8e88c");
    rect(ctx, cx - 5, cy + 1, 10, 1, "#2f7e45");
    // Eyes (bulging, look toward facing).
    const look = facing >= 0 ? 1 : 0;
    rect(ctx, cx - 4, cy - 8 + squeeze, 3, 3, "#f4fff0");
    rect(ctx, cx + 1, cy - 8 + squeeze, 3, 3, "#f4fff0");
    rect(ctx, cx - 3 + look, cy - 7 + squeeze, 1, 2, "#102018");
    rect(ctx, cx + 2 + look, cy - 7 + squeeze, 1, 2, "#102018");
    // Antennae / crest.
    rect(ctx, cx - 2, cy - 9 + squeeze, 1, 1, "#2c6e3f");
    rect(ctx, cx + 1, cy - 9 + squeeze, 1, 1, "#2c6e3f");
    // Mouth.
    rect(ctx, cx - 1, cy + 1, 3, 1, "#1e5532");
    // Front feet paddles.
    rect(ctx, cx - 4, cy + 6, 2, 2, "#2c6e3f");
    rect(ctx, cx + 2, cy + 6, 2, 2, "#2c6e3f");
  };

  const render = (ctx) => {
    ctxRef = ctx;
    clear(ctx, "#0c1f26");

    // Water lanes.
    for (let i = 0; i < WATER_ROWS; i++) {
      const lane = lanes[i];
      const ly = WATER_Y + i * ROW_H;
      const base = lane.hazard ? "#143a55" : i % 2 === 0 ? "#12566a" : "#0f4c60";
      rect(ctx, 0, ly, W, ROW_H, base);
      if (lane.hazard) {
        rect(ctx, 0, ly, W, 2, "#1d4d70");
        rect(ctx, 0, ly + ROW_H - 2, W, 2, "#0d2a3f");
      }
      // Flow streaks.
      for (let k = 0; k < 9; k++) {
        const span = W + 40;
        let sx = (k * 43 + lane.phase * 20 + lane.dir * elapsed * lane.speed * 0.7) % span;
        if (sx < 0) sx += span;
        sx -= 20;
        const sy = ly + 4 + ((k * 7 + i * 3) % (ROW_H - 8));
        rect(ctx, Math.round(sx), sy, lane.hazard ? 10 : 7, 1, lane.hazard ? "#4f9bc4" : "#2d8aa0");
      }
      if (lane.hazard) {
        // Little current curls.
        for (let k = 0; k < 3; k++) {
          const cx = Math.round((k * 110 + lane.dir * elapsed * 44 + lane.phase * 30) % (W + 20)) - 10;
          if (cx < 0) continue;
          rect(ctx, cx, ly + 18, 5, 1, "#8fd8ef");
          rect(ctx, cx + 5, ly + 17, 2, 1, "#8fd8ef");
        }
      }
    }

    // Platforms.
    for (let i = 0; i < WATER_ROWS; i++) {
      const lane = lanes[i];
      for (const p of lane.platforms) {
        if (p.type === "log") drawLog(ctx, p.x, lane.y, p.w);
        else drawLeaf(ctx, p.x, lane.y, p.w, lane.hazard ? elapsed : 0);
      }
    }

    // Top far bank.
    rect(ctx, 0, FAR_Y, W, ROW_H, "#2c6e3f");
    rect(ctx, 0, FAR_Y, W, 3, "#3f8f4f");
    rect(ctx, 0, FAR_Y + ROW_H - 2, W, 2, "#b6cf7a");
    for (let k = 0; k < 20; k++) {
      const rx = (k * 37 + 11) % W;
      const rh = 4 + ((k * 5) % 4);
      rect(ctx, rx, FAR_Y + 3, 2, rh, "#215a33");
      rect(ctx, rx + 12, FAR_Y + 10 + (k % 3), 1, 4, "#4fa35f");
      rect(ctx, (rx + 19) % W, FAR_Y + 16, 3, 1, "#8fbd6a");
    }
    // Goal posts / marker on far bank.
    rect(ctx, W / 2 - 9, FAR_Y + 6, 2, 12, "#d8c27a");
    rect(ctx, W / 2 + 7, FAR_Y + 6, 2, 12, "#d8c27a");
    rect(ctx, W / 2 - 9, FAR_Y + 6, 18, 2, "#f4e6a8");
    rect(ctx, W / 2 - 4, FAR_Y + 10, 8, 4, "#f4e6a8");
    rect(ctx, W / 2 - 2, FAR_Y + 11, 4, 2, "#2c6e3f");

    // Bottom start bank.
    rect(ctx, 0, BANK_Y, W, H - BANK_Y, "#2c6e3f");
    rect(ctx, 0, BANK_Y, W, 3, "#3f8f4f");
    rect(ctx, 0, BANK_Y + 3, W, 2, "#1d4c2c");
    for (let k = 0; k < 18; k++) {
      const sx = (k * 41 + 7) % W;
      const sy = BANK_Y + 7 + ((k * 11) % 14);
      rect(ctx, sx, sy, 3, 2, "#3d8a4d");
      rect(ctx, (sx + 9) % W, sy + 4, 2, 1, "#8fbd6a");
    }
    // Start pad markings.
    rect(ctx, W / 2 - 12, BANK_Y + 16, 24, 2, "#c8d88a");
    rect(ctx, W / 2 - 8, BANK_Y + 12, 16, 2, "#c8d88a");

    drawPlayer(ctx);

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, "#112820");
    rect(ctx, 0, HUD_H - 2, W, 2, "#28533f");
    rect(ctx, 0, HUD_H - 1, W, 1, "#4b8a66");
    text(ctx, `SCORE ${score}`, 6, 7, { color: "#f4f1d0", size: 8, align: "left" });
    text(ctx, `CROSSINGS ${crossings}/3`, W / 2, 7, { color: "#a8e6a0", size: 8, align: "center" });
    const urgent = timeLeft <= 10;
    text(ctx, `TIME ${Math.ceil(timeLeft)}`, W - 6, 7, {
      color: urgent ? "#ff8a6b" : "#ffe27a",
      size: 8,
      align: "right",
    });
    for (let i = 0; i < START_LIVES; i++) {
      drawHeart(ctx, 210 + i * 10, 5, i < lives);
    }

    // Daylight warning flash on the far bank when time is low.
    if (urgent && state === "playing" && Math.floor(elapsed * 4) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, "#ff9b6b");
    }
    if (invuln > 0 && state === "playing") {
      text(ctx, "RESET", W / 2, BANK_Y + 14, { color: "#ffe27a", size: 8, align: "center" });
    }
  };

  const getState = () => ({
    state,
    score,
    lives,
    time: Math.max(0, Math.round(timeLeft * 10) / 10),
    label: `CROSSINGS ${crossings}/${CROSSINGS_TO_WIN}`,
    message: message || "",
  });

  reset(seed);

  return { reset, update, render, getState };
}
