// LDL-006 Marsh Crossing
// Marsh Crossing - Pip's journey across Sunmarsh to Moonlit Grove.
// Controls: D-pad hops one grid cell. No A/B actions.
//
// Three stretches:
//   1. Lily Run       - classic drifting leaves and logs, 2 crossings.
//   2. Driftwood Bend - faster currents, turtles, surge lanes and heron shadows, 3 crossings.
//   3. Moonlit Marsh  - night palette, fast logs, thorned driftwood, pikes and herons, 3 crossings.
//
// Bonuses: lotus (score + multiplier), firefly (timed shield), feather (time),
// egg (extra life). Hazards: heron swoops, pike strikes, surge currents and
// thorned logs.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text, drawPixelArt } from "../engine/draw.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;

const HUD_H = 22;
const ROW_H = 24;
const FAR_Y = HUD_H; // row 0 top
const WATER_Y = HUD_H + ROW_H; // row 1 top = 46
const WATER_ROWS = 7;
const BANK_Y = WATER_Y + WATER_ROWS * ROW_H; // row 8 top = 214
const BOTTOM_ROW = 8; // bank row index
const COL_STEP = 16;
const PLAYER_MIN_X = 9;
const PLAYER_MAX_X = W - 9;
const PLATFORM_MARGIN = 12;
const STAND_TOLERANCE = 5;

const START_LIVES = 3;
const MAX_LIVES = 5;
const HOP_COOLDOWN = 0.13;
const HOP_BUFFER = 0.12;
const SHIELD_DURATION = 14;
const MULT_DURATION = 10;
const FEATHER_TIME = 8;
const MAX_TIME = 99;

// ---------------------------------------------------------------------------
// Palettes & level definitions

const PICKUP_COLORS = {
  lotusPetal: "#ff8fb3",
  lotusLight: "#ffd1e0",
  lotusCenter: "#ffe27a",
  firefly: "#fff38a",
  fireflyGlow: "#c8ff7a",
  feather: "#d7f4ff",
  featherBlue: "#9ad7ff",
  featherShaft: "#ffffff",
  egg: "#ffe27a",
  eggLight: "#fff7c2",
  eggSpeck: "#b07a3a",
};

const DAY_PALETTE = {
  hudBg: "#112820",
  hudLine: "#28533f",
  hudAccent: "#a8e6a0",
  hudText: "#f4f1d0",
  hudWarn: "#ff8a6b",
  hudDim: "#7fae91",
  bankBase: "#2c6e3f",
  bankTop: "#3f8f4f",
  bankShade: "#1d4c2c",
  bankLight: "#8fbd6a",
  bankMark: "#c8d88a",
  waterA: "#12566a",
  waterB: "#0f4c60",
  waterHazard: "#143a55",
  waterDeep: "#0d3a4d",
  streak: "#2d8aa0",
  surgeStreak: "#8fd8ef",
  farBase: "#2c6e3f",
  farTop: "#3f8f4f",
  farEdge: "#b6cf7a",
  farDetail: "#215a33",
  farLight: "#4fa35f",
  leafDark: "#1f5b39",
  leafMid: "#2e7d4b",
  leafLight: "#3a9259",
  leafHighlight: "#69c97f",
  leafVein: "#8fe59c",
  logDark: "#4a2c1c",
  logMid: "#7a4a2b",
  logLight: "#96603a",
  logHighlight: "#c58a55",
  logEnd: "#d7a66a",
  logBark: "#5e361f",
  turtleShell: "#3c7a5c",
  turtleDark: "#22513c",
  turtleLight: "#6ab58a",
  turtleSkin: "#7a9a52",
  heronShadow: "#0a1c26",
  heronBody: "#7f9aa6",
  heronWing: "#4c6a78",
  heronBeak: "#ffd166",
  pikeBody: "#3a7d70",
  pikeLight: "#9fe0c8",
  pikeFin: "#c45a4a",
  pikeEye: "#ffe27a",
  thorn: "#d65a3a",
  thornLight: "#ff9b6b",
  ambient: "#d7f0a0",
  heart: "#ff7a6b",
};

const DUSK_PALETTE = {
  hudBg: "#2a1f18",
  hudLine: "#5a4430",
  hudAccent: "#ffd27a",
  hudText: "#fff3d6",
  hudWarn: "#ff8a6b",
  hudDim: "#c0a67f",
  bankBase: "#6b6b2f",
  bankTop: "#8a8a3e",
  bankShade: "#4a4a1f",
  bankLight: "#d8c27a",
  bankMark: "#f0dfa0",
  waterA: "#1c4c4f",
  waterB: "#17434a",
  waterHazard: "#223a42",
  waterDeep: "#103238",
  streak: "#3f8a86",
  surgeStreak: "#ffd27a",
  farBase: "#5f5a2a",
  farTop: "#7f7638",
  farEdge: "#e0c27a",
  farDetail: "#3f3d1c",
  farLight: "#b8a85a",
  leafDark: "#4a4a22",
  leafMid: "#6b6b2f",
  leafLight: "#8a8a3e",
  leafHighlight: "#c8c26a",
  leafVein: "#e8e09a",
  logDark: "#3f2a1c",
  logMid: "#68452a",
  logLight: "#8a5c36",
  logHighlight: "#c08a55",
  logEnd: "#e0b076",
  logBark: "#4f3320",
  turtleShell: "#5a7040",
  turtleDark: "#344a28",
  turtleLight: "#9ab06a",
  turtleSkin: "#b09a5a",
  heronShadow: "#132326",
  heronBody: "#a08a70",
  heronWing: "#5e4c3a",
  heronBeak: "#ffcf66",
  pikeBody: "#4a7a5a",
  pikeLight: "#c8e6a8",
  pikeFin: "#c45a3a",
  pikeEye: "#ffe27a",
  thorn: "#e06a3a",
  thornLight: "#ffb07a",
  ambient: "#ffe6a8",
  heart: "#ff7a6b",
};

const NIGHT_PALETTE = {
  hudBg: "#0d0f24",
  hudLine: "#2a2a5a",
  hudAccent: "#9ad7ff",
  hudText: "#e8ecff",
  hudWarn: "#ff7a9a",
  hudDim: "#7a80b0",
  bankBase: "#25264a",
  bankTop: "#343665",
  bankShade: "#171832",
  bankLight: "#8d92c8",
  bankMark: "#b8bdf0",
  waterA: "#141b3d",
  waterB: "#101632",
  waterHazard: "#1d2452",
  waterDeep: "#0b1026",
  streak: "#3a4a8a",
  surgeStreak: "#9ad7ff",
  farBase: "#1f2140",
  farTop: "#2c2f5a",
  farEdge: "#8d92c8",
  farDetail: "#121428",
  farLight: "#5a5f99",
  leafDark: "#1e3f4f",
  leafMid: "#2c5c6e",
  leafLight: "#3f7c8f",
  leafHighlight: "#7fc8d8",
  leafVein: "#b8f0f8",
  logDark: "#2a2238",
  logMid: "#44365a",
  logLight: "#5c4a78",
  logHighlight: "#9a86c0",
  logEnd: "#c8b8e8",
  logBark: "#332a48",
  turtleShell: "#3a4a78",
  turtleDark: "#222e52",
  turtleLight: "#8a9ce0",
  turtleSkin: "#5a7a8a",
  heronShadow: "#060a18",
  heronBody: "#b0bce6",
  heronWing: "#6a76aa",
  heronBeak: "#ffe27a",
  pikeBody: "#3f8a9a",
  pikeLight: "#b0f0f0",
  pikeFin: "#c05a9a",
  pikeEye: "#fff38a",
  thorn: "#e06a9a",
  thornLight: "#ffb0d0",
  ambient: "#fff38a",
  heart: "#ff7a9a",
};

// Lane order is top (row 1, next to far bank) to bottom (row 7, next to start bank).
const LEVELS = [
  {
    id: "lily-run",
    name: "Lily Run",
    tagline: "Sunmarsh shallows - gentle leaves and logs",
    timeLimit: 60,
    quota: 2,
    palette: DAY_PALETTE,
    lanes: [
      { dir: 1, speed: 20, count: 4, wMin: 44, wMax: 54, type: "leaf" },
      { dir: -1, speed: 24, count: 4, wMin: 46, wMax: 56, type: "log" },
      { dir: 1, speed: 30, count: 5, wMin: 34, wMax: 42, type: "leaf" },
      { dir: -1, speed: 18, count: 4, wMin: 48, wMax: 58, type: "log" },
      { dir: 1, speed: 26, count: 4, wMin: 46, wMax: 56, type: "log" },
      { dir: -1, speed: 34, count: 5, wMin: 34, wMax: 42, type: "leaf" },
      { dir: 1, speed: 22, count: 4, wMin: 46, wMax: 56, type: "log" },
    ],
    pickups: [
      { type: "lotus", lane: 5 },
      { type: "firefly", lane: 4 },
      { type: "feather", lane: 2 },
      { type: "egg", lane: 1 },
    ],
  },
  {
    id: "driftwood-bend",
    name: "Driftwood Bend",
    tagline: "Turtles, logs and heron shadows",
    timeLimit: 75,
    quota: 3,
    palette: DUSK_PALETTE,
    lanes: [
      { dir: -1, speed: 26, count: 4, wMin: 38, wMax: 46, type: "turtle" },
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 46,
        wMax: 56,
        type: "log",
        hazard: "surge",
        period: 7.4,
        warnDuration: 0.8,
        surgeDuration: 1.8,
        surgeMult: 1.65,
      },
      {
        dir: -1,
        speed: 30,
        count: 4,
        wMin: 36,
        wMax: 44,
        type: "turtle",
        hazard: "heron",
        period: 6.8,
        warnDuration: 0.95,
        strikeDuration: 0.55,
      },
      { dir: 1, speed: 48, count: 5, wMin: 34, wMax: 42, type: "log" },
      {
        dir: -1,
        speed: 28,
        count: 5,
        wMin: 36,
        wMax: 44,
        type: "leaf",
        hazard: "heron",
        period: 7.4,
        warnDuration: 0.95,
        strikeDuration: 0.55,
      },
      {
        dir: 1,
        speed: 42,
        count: 4,
        wMin: 44,
        wMax: 54,
        type: "log",
        hazard: "surge",
        period: 8.0,
        warnDuration: 0.8,
        surgeDuration: 1.8,
        surgeMult: 1.65,
      },
      { dir: -1, speed: 28, count: 4, wMin: 38, wMax: 46, type: "turtle" },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 3 },
      { type: "feather", lane: 2 },
      { type: "egg", lane: 0 },
    ],
  },
  {
    id: "moonlit-marsh",
    name: "Moonlit Marsh",
    tagline: "Night currents, pikes and herons",
    timeLimit: 90,
    quota: 3,
    palette: NIGHT_PALETTE,
    lanes: [
      {
        dir: 1,
        speed: 36,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "log",
        thorns: 1,
        hazard: "heron",
        period: 6.5,
        warnDuration: 0.85,
        strikeDuration: 0.5,
      },
      {
        dir: -1,
        speed: 32,
        count: 4,
        wMin: 36,
        wMax: 44,
        type: "turtle",
        hazard: "pike",
        period: 6.0,
        warnDuration: 0.8,
        strikeDuration: 0.36,
      },
      {
        dir: 1,
        speed: 58,
        count: 5,
        wMin: 34,
        wMax: 42,
        type: "log",
        hazard: "surge",
        period: 7.0,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      {
        dir: -1,
        speed: 44,
        count: 5,
        wMin: 32,
        wMax: 40,
        type: "leaf",
        hazard: "pike",
        period: 6.4,
        warnDuration: 0.8,
        strikeDuration: 0.36,
      },
      {
        dir: 1,
        speed: 38,
        count: 4,
        wMin: 40,
        wMax: 50,
        type: "log",
        thorns: 1,
        hazard: "heron",
        period: 6.8,
        warnDuration: 0.85,
        strikeDuration: 0.5,
      },
      {
        dir: -1,
        speed: 54,
        count: 5,
        wMin: 32,
        wMax: 40,
        type: "log",
        hazard: "surge",
        period: 7.2,
        warnDuration: 0.75,
        surgeDuration: 1.7,
        surgeMult: 1.75,
      },
      { dir: 1, speed: 40, count: 4, wMin: 36, wMax: 44, type: "turtle" },
    ],
    pickups: [
      { type: "lotus", lane: 6 },
      { type: "firefly", lane: 5 },
      { type: "lotus", lane: 3 },
      { type: "firefly", lane: 2 },
      { type: "feather", lane: 1 },
      { type: "egg", lane: 0 },
    ],
  },
];

const LEVEL_COUNT = LEVELS.length;

// ---------------------------------------------------------------------------
// Original title lettering / pixel art

const PIXEL_FONT = {
  M: ["#...#", "##.##", "#.#.#", "#...#", "#...#", "#...#", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  G: [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
};

function buildLogoRows(word) {
  const glyphs = [];
  for (const ch of word) {
    const g = PIXEL_FONT[ch];
    if (g) glyphs.push(g);
  }
  if (glyphs.length === 0) return [];
  const rows = [];
  for (let r = 0; r < 7; r++) {
    rows.push(glyphs.map((g) => g[r]).join("."));
  }
  return rows;
}

const LOGO_MARSH = buildLogoRows("MARSH");
const LOGO_CROSSING = buildLogoRows("CROSSING");

const PIP_TITLE_ART = [
  "..gg......gg..",
  ".gggg....gggg.",
  ".gwwg....gwwg.",
  ".gwkw....gwkw.",
  ".gggg....gggg.",
  "..gggggggggg..",
  ".gggggggggggg.",
  "ggggyyyyyygggg",
  "ggggyyyyyygggg",
  ".gggggggggggg.",
  "..gg.gggg.gg..",
  "..pp.pppp.pp..",
];

const PIP_TITLE_PALETTE = {
  g: "#4fae5b",
  w: "#f4fff0",
  k: "#102018",
  y: "#d8e88c",
  p: "#2c6e3f",
};

// ---------------------------------------------------------------------------
// Small helpers

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function isDown(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return !!input.down(bit);
  return !!((input.held || 0) & bit);
}

function isHit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return !!input.hit(bit);
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return !!(active & bit);
}

function rowCenterY(row) {
  if (row === 0) return FAR_Y + ROW_H / 2;
  if (row === BOTTOM_ROW) return BANK_Y + ROW_H / 2;
  return WATER_Y + (row - 1) * ROW_H + ROW_H / 2;
}

export function createGame({ seed = 1 } = {}) {
  let baseSeed = seed;
  let rng;
  let state = "title";
  let level = 1;
  const levels = LEVEL_COUNT;
  let levelName = LEVELS[0].name;
  let quota = LEVELS[0].quota;
  let score = 0;
  let lives = START_LIVES;
  let crossings = 0;
  let timeLeft = LEVELS[0].timeLimit;
  let lanes = [];
  let player = { row: BOTTOM_ROW, x: W / 2 };
  let cooldown = 0;
  let bufferedDir = null;
  let bufferTimer = 0;
  let invuln = 0;
  let hopPulse = 0;
  let facing = 1;
  let elapsed = 0;
  let message = "";
  let overReason = "";
  let shieldTime = 0;
  let mult = 1;
  let multTime = 0;
  let floaters = [];
  let banner = null;
  let flashText = "";
  let flashColor = "#ffffff";
  let flashTime = 0;

  // -------------------------------------------------------------------------
  // Setup

  const buildLanes = (def) => {
    const built = [];
    const pal = def.palette;

    for (let i = 0; i < WATER_ROWS; i++) {
      const laneDef = def.lanes[i];
      const y = WATER_Y + i * ROW_H + ROW_H / 2;
      const span = W + laneDef.wMax + PLATFORM_MARGIN * 2;
      const spacing = span / laneDef.count;
      const gap = 8;

      let thornSet = new Set();
      if (laneDef.thorns && laneDef.type === "log") {
        const indices = [];
        for (let k = 0; k < laneDef.count; k++) indices.push(k);
        for (let k = indices.length - 1; k > 0; k--) {
          const j = rng.int(0, k);
          const tmp = indices[k];
          indices[k] = indices[j];
          indices[j] = tmp;
        }
        thornSet = new Set(indices.slice(0, Math.min(laneDef.thorns, laneDef.count)));
      }

      const platforms = [];
      let lanePhase = 0;
      for (let k = 0; k < laneDef.count; k++) {
        const w = rng.int(laneDef.wMin, laneDef.wMax);
        const slack = Math.max(0, Math.floor(spacing - w - gap));
        const x = k * spacing + (slack > 0 ? rng.int(0, slack) : 0);
        const thorny = laneDef.type === "log" && thornSet.has(k);
        platforms.push({
          x,
          w,
          y,
          vx: laneDef.dir * laneDef.speed,
          type: laneDef.type,
          thorny,
          pickup: null,
        });
        lanePhase += x * 0.013;
      }

      let hazardState = null;
      if (laneDef.hazard) {
        const kind = laneDef.hazard;
        hazardState = {
          type: kind,
          phase: "idle",
          timer: 2.6 + rng.next() * 1.7 + (6 - i) * 0.08,
          period: laneDef.period ?? 6.8,
          warnDuration: laneDef.warnDuration ?? 0.85,
          strikeDuration: laneDef.strikeDuration ?? 0.5,
          surgeDuration: laneDef.surgeDuration ?? 1.8,
          surgeMult: laneDef.surgeMult ?? 1.7,
          dir: laneDef.dir,
          targetX: W / 2,
          hitDone: false,
        };
      }

      built.push({
        ...laneDef,
        y,
        span,
        platforms,
        phase: lanePhase,
        index: i,
        curSpeed: laneDef.speed,
        hazardState,
        palette: pal,
      });
    }

    // Attach bonuses to safe platforms on the requested lanes.
    for (const spec of def.pickups || []) {
      const lane = built[spec.lane];
      if (!lane) continue;
      const options = lane.platforms.filter((p) => !p.thorny && !p.pickup);
      if (options.length === 0) continue;
      const pad = rng.pick(options);
      pad.pickup = {
        type: spec.type,
        collected: false,
        bob: rng.next() * Math.PI * 2,
      };
    }

    return built;
  };

  const setupLevel = (n, opts = {}) => {
    const def = LEVELS[n - 1];
    level = n;
    levelName = def.name;
    quota = def.quota;
    timeLeft = def.timeLimit;
    crossings = 0;
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    invuln = 0;
    hopPulse = 0;
    facing = 1;
    shieldTime = 0;
    mult = 1;
    multTime = 0;
    floaters = [];
    flashText = "";
    flashTime = 0;
    overReason = "";
    player = { row: BOTTOM_ROW, x: W / 2 };
    lanes = buildLanes(def);

    let kicker = `STRETCH ${n} / ${levels}`;
    if (opts.clearedName) {
      kicker = `${opts.clearedName.toUpperCase()} CLEAR!  +${opts.clearBonus}`;
    }
    banner = {
      timer: opts.clearedName ? 2.2 : 1.9,
      duration: opts.clearedName ? 2.2 : 1.9,
      kicker,
      title: def.name.toUpperCase(),
      subtitle: def.tagline,
      cleared: !!opts.clearedName,
    };
    message = `Stretch ${n} of ${levels}: ${def.name} - ${def.tagline}.`;
  };

  const beginRun = () => {
    rng = createRng(baseSeed);
    score = 0;
    lives = START_LIVES;
    level = 1;
    crossings = 0;
    timeLeft = LEVELS[0].timeLimit;
    elapsed = 0;
    message = "";
    overReason = "";
    floaters = [];
    banner = null;
    flashText = "";
    flashTime = 0;
    shieldTime = 0;
    mult = 1;
    multTime = 0;
    state = "playing";
    setupLevel(1, { initial: true });
  };

  const reset = (newSeed = 1, options = {}) => {
    baseSeed = newSeed;
    rng = createRng(newSeed);
    state = "title";
    level = 1;
    levelName = LEVELS[0].name;
    quota = LEVELS[0].quota;
    score = 0;
    lives = START_LIVES;
    crossings = 0;
    timeLeft = LEVELS[0].timeLimit;
    lanes = [];
    player = { row: BOTTOM_ROW, x: W / 2 };
    cooldown = 0;
    bufferedDir = null;
    bufferTimer = 0;
    invuln = 0;
    hopPulse = 0;
    facing = 1;
    elapsed = 0;
    message = "";
    overReason = "";
    shieldTime = 0;
    mult = 1;
    multTime = 0;
    floaters = [];
    banner = null;
    flashText = "";
    flashTime = 0;

    if (options && options.skipTitle === true) {
      beginRun();
    }
  };

  const startRun = () => {
    beginRun();
  };

  // -------------------------------------------------------------------------
  // Gameplay helpers

  const addFloater = (x, y, label, color, life = 1.05) => {
    floaters.push({
      x: clamp(x, 22, W - 22),
      y,
      text: label,
      color,
      life,
      maxLife: life,
    });
  };

  const showFlash = (label, color) => {
    flashText = label;
    flashColor = color || "#ffffff";
    flashTime = 1.25;
  };

  const platformAt = (laneIndex, x) => {
    const lane = lanes[laneIndex];
    if (!lane) return null;
    for (const p of lane.platforms) {
      if (x >= p.x - STAND_TOLERANCE && x <= p.x + p.w + STAND_TOLERANCE) return p;
    }
    return null;
  };

  const respawn = () => {
    player.row = BOTTOM_ROW;
    player.x = W / 2;
    cooldown = 0.2;
    bufferedDir = null;
    bufferTimer = 0;
    hopPulse = 0;
    facing = 1;
  };

  const takeHit = (reason, kind = "hazard") => {
    if (state !== "playing") return;
    if (kind === "hazard" && invuln > 0) return;
    const hitX = player.x;
    const hitY = rowCenterY(player.row) - 10;

    if (shieldTime > 0) {
      shieldTime = 0;
      addFloater(hitX, hitY, "SHIELD!", "#b8f0ff", 1.15);
      showFlash("SHIELD SAVED PIP!", "#b8f0ff");
      respawn();
      invuln = 1.1;
      return;
    }

    lives -= 1;
    if (kind === "water") {
      addFloater(hitX, hitY, "SPLASH!", "#b8f0ff", 0.9);
    } else {
      addFloater(hitX, hitY, "OUCH!", "#ffb07a", 0.9);
    }

    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = reason;
      overReason = reason;
      return;
    }

    invuln = 1.1;
    respawn();
    showFlash(reason, "#ffb07a");
  };

  const collectPickup = (lane, pad) => {
    const pickup = pad.pickup;
    if (!pickup || pickup.collected) return;
    pickup.collected = true;
    const cx = pad.x + pad.w / 2;
    const cy = lane.y - 12;

    if (pickup.type === "lotus") {
      const pts = 50 * mult;
      score += pts;
      mult = Math.min(5, mult + 1);
      multTime = MULT_DURATION;
      addFloater(cx, cy, `+${pts} LOTUS`, PICKUP_COLORS.lotusLight);
      showFlash(mult > 1 ? `LOTUS! SCORE x${mult}` : "LOTUS!", PICKUP_COLORS.lotusLight);
    } else if (pickup.type === "firefly") {
      shieldTime = SHIELD_DURATION;
      score += 25 * mult;
      addFloater(cx, cy, "SHIELD!", PICKUP_COLORS.firefly);
      showFlash("FIREFLY SHIELD!", PICKUP_COLORS.firefly);
    } else if (pickup.type === "feather") {
      timeLeft = Math.min(MAX_TIME, timeLeft + FEATHER_TIME);
      score += 25 * mult;
      addFloater(cx, cy, `+${FEATHER_TIME}s`, PICKUP_COLORS.feather);
      showFlash(`FEATHER +${FEATHER_TIME}s`, PICKUP_COLORS.feather);
    } else if (pickup.type === "egg") {
      if (lives < MAX_LIVES) {
        lives += 1;
        addFloater(cx, cy, "+1 LIFE", PICKUP_COLORS.egg);
        showFlash("LUCKY EGG: +1 LIFE", PICKUP_COLORS.egg);
      } else {
        const pts = 200 * mult;
        score += pts;
        addFloater(cx, cy, `+${pts} EGG`, PICKUP_COLORS.egg);
        showFlash("LUCKY EGG BONUS!", PICKUP_COLORS.egg);
      }
    }
  };

  const completeCrossing = () => {
    crossings += 1;
    const pal = LEVELS[level - 1].palette;
    const pts = 100 * mult;
    score += pts;
    addFloater(W / 2, FAR_Y + 12, `+${pts}`, pal.hudAccent);

    cooldown = HOP_COOLDOWN;
    hopPulse = 0.14;
    facing = 1;
    bufferedDir = null;
    bufferTimer = 0;

    if (crossings >= quota) {
      const clearedLevel = level;
      const clearedDef = LEVELS[clearedLevel - 1];
      const clearBonus = 200 * clearedLevel;
      score += clearBonus * mult;

      if (clearedLevel >= levels) {
        const finalBonus = 500 * mult;
        score += finalBonus;
        state = "won";
        message =
          "Pip reaches Moonlit Grove! The fireflies crown Pip Warden of Sunmarsh. Journey complete!";
        addFloater(W / 2, BANK_Y + 10, `+${clearBonus * mult} CLEAR`, "#ffe27a", 1.4);
        return;
      }

      setupLevel(clearedLevel + 1, {
        clearedName: clearedDef.name,
        clearBonus,
      });
      return;
    }

    // Return to the start bank for another crossing.
    player.row = BOTTOM_ROW;
    player.x = W / 2;
  };

  const hop = (dir) => {
    const { dc, dr } = dir;
    if (dc !== 0 && dr !== 0) return;
    if (dc !== 0) facing = dc;
    const targetRow = player.row + dr;
    if (targetRow < 0 || targetRow > BOTTOM_ROW) return;
    const targetX = clamp(player.x + dc * COL_STEP, PLAYER_MIN_X, PLAYER_MAX_X);

    if (targetRow === BOTTOM_ROW) {
      player.x = targetX;
      player.row = BOTTOM_ROW;
      hopPulse = 0.12;
      cooldown = HOP_COOLDOWN;
      return;
    }

    if (targetRow === 0) {
      if (player.row !== 1) return;
      completeCrossing();
      return;
    }

    // Target is a water lane (1..7).
    player.x = targetX;
    player.row = targetRow;
    const laneIndex = targetRow - 1;
    const pad = platformAt(laneIndex, player.x);
    if (!pad) {
      takeHit("Splash! The current took you.", "water");
      return;
    }
    if (pad.thorny) {
      takeHit("Thorned driftwood!", "hazard");
      return;
    }
    hopPulse = 0.12;
    cooldown = HOP_COOLDOWN;
    if (pad.pickup && !pad.pickup.collected) {
      collectPickup(lanes[laneIndex], pad);
    }
  };

  const readDir = (input) => {
    if (isHit(input, UP)) return { dc: 0, dr: -1 };
    if (isHit(input, DOWN)) return { dc: 0, dr: 1 };
    if (isHit(input, LEFT)) return { dc: -1, dr: 0 };
    if (isHit(input, RIGHT)) return { dc: 1, dr: 0 };
    if (isDown(input, UP)) return { dc: 0, dr: -1 };
    if (isDown(input, DOWN)) return { dc: 0, dr: 1 };
    if (isDown(input, LEFT)) return { dc: -1, dr: 0 };
    if (isDown(input, RIGHT)) return { dc: 1, dr: 0 };
    return null;
  };

  const updateHazards = (dt) => {
    for (const lane of lanes) {
      lane.curSpeed = lane.speed;
      const h = lane.hazardState;
      if (!h) continue;

      if (h.type === "surge") {
        if (h.phase === "idle") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "warn";
            h.timer = h.warnDuration;
          }
        } else if (h.phase === "warn") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "surge";
            h.timer = h.surgeDuration;
            lane.curSpeed = lane.speed * h.surgeMult;
          }
        } else {
          h.timer -= dt;
          lane.curSpeed = lane.speed * h.surgeMult;
          if (h.timer <= 0) {
            h.phase = "idle";
            h.timer = h.period;
            lane.curSpeed = lane.speed;
          }
        }
      } else if (h.type === "heron") {
        if (h.phase === "idle") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "warn";
            h.timer = h.warnDuration;
          }
        } else if (h.phase === "warn") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "strike";
            h.timer = h.strikeDuration;
            h.hitDone = false;
          }
        } else {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "idle";
            h.timer = h.period;
          }
        }
      } else if (h.type === "pike") {
        if (h.phase === "idle") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "warn";
            h.timer = h.warnDuration;
            h.targetX = Math.round(clamp(player.x, 22, W - 22));
            h.hitDone = false;
          }
        } else if (h.phase === "warn") {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "strike";
            h.timer = h.strikeDuration;
            h.hitDone = false;
          }
        } else {
          h.timer -= dt;
          if (h.timer <= 0) {
            h.phase = "idle";
            h.timer = h.period;
          }
        }
      }
    }
  };

  const movePlatforms = (dt) => {
    for (const lane of lanes) {
      const speed = lane.curSpeed || lane.speed;
      for (const p of lane.platforms) {
        p.x += lane.dir * speed * dt;
        if (lane.dir > 0 && p.x > W + PLATFORM_MARGIN) {
          p.x -= lane.span;
        } else if (lane.dir < 0 && p.x + p.w < -PLATFORM_MARGIN) {
          p.x += lane.span;
        }
      }
    }
  };

  const carryPlayer = (dt) => {
    if (player.row < 1 || player.row > WATER_ROWS) return;
    const laneIndex = player.row - 1;
    const lane = lanes[laneIndex];
    if (!lane) return;
    const pad = platformAt(laneIndex, player.x);
    if (!pad) {
      takeHit("Splash! The current took you.", "water");
      return;
    }
    const speed = lane.curSpeed || lane.speed;
    player.x += lane.dir * speed * dt;
    if (player.x < PLAYER_MIN_X - 2 || player.x > PLAYER_MAX_X + 2) {
      takeHit("Swept off the marsh edge!", "water");
      return;
    }
    if (pad.thorny && invuln <= 0) {
      takeHit("Thorned driftwood!", "hazard");
      return;
    }
    if (pad.pickup && !pad.pickup.collected) {
      collectPickup(lane, pad);
    }
  };

  const processInput = (input) => {
    const dir = readDir(input);
    if (dir) {
      if (cooldown <= 0) {
        hop(dir);
      } else if (
        isHit(input, UP) ||
        isHit(input, DOWN) ||
        isHit(input, LEFT) ||
        isHit(input, RIGHT)
      ) {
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
  };

  const checkHazardHits = () => {
    for (const lane of lanes) {
      const h = lane.hazardState;
      if (!h || h.phase !== "strike" || h.hitDone) continue;
      const row = lane.index + 1;
      if (player.row !== row) continue;
      if (h.type === "heron") {
        h.hitDone = true;
        takeHit("Heron swoop!", "hazard");
        if (state !== "playing") return;
      } else if (h.type === "pike") {
        if (Math.abs(player.x - h.targetX) <= 14) {
          h.hitDone = true;
          takeHit("Pike strike!", "hazard");
          if (state !== "playing") return;
        }
      }
    }
  };

  const updatePlaying = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    elapsed += dt;

    if (banner && banner.timer > 0) {
      banner.timer -= dt;
      if (banner.timer <= 0) banner = null;
      return;
    }

    if (cooldown > 0) cooldown = Math.max(0, cooldown - dt);
    if (bufferTimer > 0) bufferTimer = Math.max(0, bufferTimer - dt);
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (hopPulse > 0) hopPulse = Math.max(0, hopPulse - dt);
    if (flashTime > 0) {
      flashTime -= dt;
      if (flashTime <= 0) {
        flashTime = 0;
        flashText = "";
      }
    }
    if (floaters.length > 0) {
      for (const f of floaters) f.life -= dt;
      floaters = floaters.filter((f) => f.life > 0);
    }

    if (shieldTime > 0) {
      shieldTime -= dt;
      if (shieldTime <= 0) {
        shieldTime = 0;
        showFlash("SHIELD FADED", "#ffb07a");
      }
    }
    if (mult > 1) {
      multTime -= dt;
      if (multTime <= 0) {
        mult = 1;
        multTime = 0;
      }
    }

    updateHazards(dt);
    movePlatforms(dt);
    carryPlayer(dt);
    if (state !== "playing") return;

    processInput(input);
    if (state !== "playing") return;
    if (banner && banner.timer > 0) return;

    checkHazardHits();
    if (state !== "playing") return;

    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      state = "over";
      if (level === 1) {
        message = "Daylight faded over Sunmarsh.";
      } else if (level === 2) {
        message = "Dusk turned to dark over Driftwood Bend.";
      } else {
        message = "The moon slipped behind the clouds.";
      }
      overReason = message;
    }
  };

  const update = (input, dtRaw) => {
    if (state === "title") {
      const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
      elapsed += dt;
      return;
    }
    if (state === "playing") {
      updatePlaying(input, dtRaw);
    }
  };

  // -------------------------------------------------------------------------
  // Drawing helpers

  const drawHeart = (ctx, x, y, color) => {
    rect(ctx, x + 1, y, 5, 1, color);
    rect(ctx, x, y + 1, 7, 2, color);
    rect(ctx, x, y + 3, 7, 1, color);
    rect(ctx, x + 1, y + 4, 5, 1, color);
    rect(ctx, x + 2, y + 5, 3, 1, color);
    rect(ctx, x + 3, y + 6, 1, 1, color);
  };

  const drawLeaf = (ctx, x, y, w, pal, animateSeed) => {
    const px = Math.round(x);
    const py = Math.round(y);
    rect(ctx, px + 4, py - 6, Math.max(2, w - 8), 12, pal.leafDark);
    rect(ctx, px + 2, py - 5, Math.max(2, w - 4), 10, pal.leafMid);
    rect(ctx, px, py - 3, w, 6, pal.leafLight);
    rect(ctx, px + 4, py - 4, Math.max(2, w - 8), 2, pal.leafHighlight);
    rect(ctx, px + 6, py + 1, Math.max(2, w - 12), 1, pal.leafDark);
    rect(ctx, px + 5, py, Math.max(2, w - 10), 1, pal.leafVein);
    const glint = Math.floor(elapsed * 4 + animateSeed) % 3;
    const gx = px + 7 + glint * 4;
    if (gx < px + w - 4) rect(ctx, gx, py - 3, 2, 1, pal.leafHighlight);
  };

  const drawLog = (ctx, x, y, w, pal, thorny) => {
    const px = Math.round(x);
    const py = Math.round(y);
    rect(ctx, px + 2, py - 6, Math.max(2, w - 4), 12, pal.logDark);
    rect(ctx, px + 1, py - 5, Math.max(2, w - 2), 10, pal.logMid);
    rect(ctx, px, py - 3, w, 6, pal.logLight);
    rect(ctx, px + 2, py - 4, Math.max(2, w - 4), 2, pal.logHighlight);
    rect(ctx, px + 3, py - 3, 3, 6, pal.logEnd);
    rect(ctx, px + w - 6, py - 3, 3, 6, pal.logEnd);
    rect(ctx, px + 4, py - 1, 1, 2, pal.logMid);
    rect(ctx, px + w - 5, py - 1, 1, 2, pal.logMid);
    for (let i = 0; i < 3; i++) {
      const bx = Math.round(px + w * 0.25 + i * (w * 0.18));
      rect(ctx, bx, py - 1, Math.max(3, Math.floor(w * 0.12)), 1, pal.logBark);
    }
    if (thorny) {
      // Clearly marked thorned driftwood.
      rect(ctx, px + 3, py - 7, Math.max(2, w - 6), 1, pal.thorn);
      rect(ctx, px + 3, py + 6, Math.max(2, w - 6), 1, pal.thorn);
      for (let sx = px + 5; sx < px + w - 5; sx += 9) {
        rect(ctx, sx, py - 9, 2, 2, pal.thornLight);
        rect(ctx, sx + 2, py - 8, 2, 2, pal.thorn);
        rect(ctx, sx, py + 7, 2, 2, pal.thornLight);
        rect(ctx, sx + 2, py + 6, 2, 2, pal.thorn);
      }
    }
  };

  const drawTurtle = (ctx, x, y, w, pal, dir) => {
    const px = Math.round(x);
    const py = Math.round(y);
    const bob = Math.floor(elapsed * 4 + Math.round(px * 0.1)) % 2;
    const by = py + bob;
    // Back flipper / tail.
    const tailX = dir > 0 ? px + 1 : px + w - 5;
    rect(ctx, tailX, by + 1, 4, 3, pal.turtleSkin);
    // Shell.
    rect(ctx, px + 4, by - 6, Math.max(2, w - 8), 12, pal.turtleDark);
    rect(ctx, px + 2, by - 5, Math.max(2, w - 4), 10, pal.turtleShell);
    rect(ctx, px, by - 3, w, 6, pal.turtleShell);
    rect(ctx, px + 5, by - 4, Math.max(2, w - 10), 2, pal.turtleLight);
    // Shell plates.
    for (let k = 1; k <= 3; k++) {
      const sx = px + Math.round((w * k) / 4);
      rect(ctx, sx, by - 4, 1, 8, pal.turtleDark);
    }
    rect(ctx, px + 8, by - 1, Math.max(2, w - 16), 1, pal.turtleLight);
    // Head on the leading side.
    const headX = dir > 0 ? px + w - 8 : px + 1;
    rect(ctx, headX, by - 4, 7, 6, pal.turtleSkin);
    rect(ctx, headX + 2, by - 3, 3, 2, pal.turtleLight);
    const eyeX = dir > 0 ? headX + 4 : headX + 1;
    rect(ctx, eyeX, by - 3, 2, 2, "#102018");
    // Front flippers.
    const flipX = dir > 0 ? px + 6 : px + w - 11;
    rect(ctx, flipX, by + 4, 5, 3, pal.turtleSkin);
    rect(ctx, flipX + 1, by + 3, 3, 1, pal.turtleLight);
  };

  const drawPickup = (ctx, pickup, cx, cy) => {
    const bob = Math.sin(elapsed * 3.2 + pickup.bob) * 2;
    const px = Math.round(cx);
    const py = Math.round(cy + bob);
    const c = PICKUP_COLORS;

    if (pickup.type === "lotus") {
      rect(ctx, px - 5, py - 1, 3, 4, c.lotusPetal);
      rect(ctx, px + 2, py - 1, 3, 4, c.lotusPetal);
      rect(ctx, px - 2, py - 4, 4, 4, c.lotusPetal);
      rect(ctx, px - 2, py + 1, 4, 3, c.lotusPetal);
      rect(ctx, px - 1, py - 3, 2, 2, c.lotusLight);
      rect(ctx, px - 1, py - 1, 2, 2, c.lotusCenter);
      if (Math.floor(elapsed * 5 + pickup.bob) % 2 === 0) {
        rect(ctx, px - 5, py - 3, 1, 1, c.lotusLight);
        rect(ctx, px + 4, py - 3, 1, 1, c.lotusLight);
      }
    } else if (pickup.type === "firefly") {
      rect(ctx, px - 3, py - 3, 6, 6, "rgba(255,243,138,0.35)");
      rect(ctx, px - 2, py - 2, 4, 4, c.fireflyGlow);
      rect(ctx, px - 1, py - 1, 2, 2, c.firefly);
      if (Math.floor(elapsed * 12 + pickup.bob) % 2 === 0) {
        rect(ctx, px - 4, py - 3, 2, 1, c.featherShaft);
        rect(ctx, px + 2, py - 3, 2, 1, c.featherShaft);
      } else {
        rect(ctx, px - 3, py - 4, 2, 1, c.featherShaft);
        rect(ctx, px + 1, py - 4, 2, 1, c.featherShaft);
      }
    } else if (pickup.type === "feather") {
      rect(ctx, px - 1, py - 5, 2, 7, c.feather);
      rect(ctx, px - 3, py - 3, 3, 3, c.featherBlue);
      rect(ctx, px + 1, py - 2, 3, 3, c.feather);
      rect(ctx, px - 2, py + 2, 1, 3, c.featherShaft);
      rect(ctx, px - 3, py - 4, 1, 1, c.featherShaft);
    } else if (pickup.type === "egg") {
      rect(ctx, px - 1, py - 5, 2, 1, c.eggLight);
      rect(ctx, px - 2, py - 4, 4, 2, c.egg);
      rect(ctx, px - 3, py - 2, 6, 5, c.egg);
      rect(ctx, px - 2, py + 3, 4, 1, c.eggSpeck);
      rect(ctx, px - 1, py - 2, 1, 1, c.eggSpeck);
      rect(ctx, px + 1, py, 1, 1, c.eggSpeck);
      rect(ctx, px, py + 2, 1, 1, c.eggLight);
    }
  };

  const drawPikeStrike = (ctx, lane, pal) => {
    const h = lane.hazardState;
    if (!h || h.type !== "pike" || h.phase !== "strike") return;
    const tx = Math.round(h.targetX);
    const p = clamp(1 - h.timer / Math.max(0.01, h.strikeDuration), 0, 1);
    let rise = Math.min(1, p * 4);
    if (p > 0.75) rise *= Math.max(0, (1 - p) / 0.25);
    const tipY = Math.round(lane.y - 2 - rise * 17);

    rect(ctx, tx - 4, tipY, 8, 10, pal.pikeBody);
    rect(ctx, tx - 5, tipY + 6, 10, 10, pal.pikeBody);
    rect(ctx, tx - 2, tipY + 1, 3, 14, pal.pikeLight);
    // Jaws.
    rect(ctx, tx - 4, tipY - 3, 2, 4, pal.pikeFin);
    rect(ctx, tx + 2, tipY - 3, 2, 4, pal.pikeFin);
    // Eye.
    rect(ctx, tx - 1, tipY + 3, 2, 2, pal.pikeEye);
    // Side fins.
    rect(ctx, tx - 8, tipY + 8, 3, 3, pal.pikeFin);
    rect(ctx, tx + 5, tipY + 8, 3, 3, pal.pikeFin);
    // Splash.
    rect(ctx, tx - 10, lane.y + 6, 4, 1, pal.pikeLight);
    rect(ctx, tx + 6, lane.y + 5, 4, 1, pal.pikeLight);
    rect(ctx, tx - 2, lane.y + 8, 4, 1, pal.pikeFin);
  };

  const drawHeronStrike = (ctx, lane, pal) => {
    const h = lane.hazardState;
    if (!h || h.type !== "heron" || h.phase !== "strike") return;
    const p = clamp(1 - h.timer / Math.max(0.01, h.strikeDuration), 0, 1);
    const x = Math.round(h.dir > 0 ? -46 + p * (W + 92) : W + 46 - p * (W + 92));
    const y = Math.round(lane.y - 19);
    const facing = h.dir > 0 ? 1 : -1;
    const flap = Math.floor(elapsed * 16) % 2;

    // Sweeping shadow on the lane.
    rect(ctx, x - 18, lane.y + 1, 36, 5, "rgba(0,0,0,0.35)");
    rect(ctx, x - 10, lane.y, 20, 7, "rgba(0,0,0,0.25)");

    // Body.
    rect(ctx, x - 12, y, 24, 8, pal.heronBody);
    rect(ctx, x - 8, y - 2, 16, 4, pal.heronBody);
    // Wings.
    if (flap) {
      rect(ctx, x - 10, y - 10, 18, 9, pal.heronWing);
      rect(ctx, x + 2, y - 9, 6, 3, pal.heronBody);
    } else {
      rect(ctx, x - 12, y + 6, 20, 8, pal.heronWing);
      rect(ctx, x + 2, y + 3, 6, 3, pal.heronBody);
    }
    // Neck, head and beak.
    const hx = facing > 0 ? x + 13 : x - 21;
    rect(ctx, hx, y - 5, 8, 7, pal.heronBody);
    rect(ctx, facing > 0 ? hx + 8 : hx - 6, y - 3, 6, 2, pal.heronBeak);
    rect(ctx, facing > 0 ? hx + 4 : hx + 2, y - 4, 2, 2, "#101820");
    // Trailing legs.
    const legx = facing > 0 ? x - 18 : x + 10;
    rect(ctx, legx, y + 7, 8, 1, pal.heronBeak);
    rect(ctx, legx + (facing > 0 ? 6 : 0), y + 8, 2, 2, pal.heronBeak);
  };

  const drawPlayer = (ctx, pal) => {
    if (invuln > 0 && Math.floor(invuln * 24) % 2 === 0) return;
    const cx = Math.round(player.x);
    const squeeze = hopPulse > 0 ? 2 : 0;
    const cy = Math.round(rowCenterY(player.row)) - (hopPulse > 0 ? 1 : 0);

    // Shield bubble.
    if (shieldTime > 0) {
      const pulse = Math.floor(elapsed * 8) % 2;
      rect(ctx, cx - 9, cy - 12, 18, 2, "rgba(184,240,255,0.55)");
      rect(ctx, cx - 11, cy - 10, 2, 20, "rgba(184,240,255,0.55)");
      rect(ctx, cx + 9, cy - 10, 2, 20, "rgba(184,240,255,0.55)");
      rect(ctx, cx - 9, cy + 10, 18, 2, "rgba(184,240,255,0.55)");
      if (pulse) {
        rect(ctx, cx - 7, cy - 11, 4, 1, "#e8fbff");
        rect(ctx, cx + 4, cy + 10, 4, 1, "#e8fbff");
      }
    }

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
    // Eyes.
    const look = facing >= 0 ? 1 : 0;
    rect(ctx, cx - 4, cy - 8 + squeeze, 3, 3, "#f4fff0");
    rect(ctx, cx + 1, cy - 8 + squeeze, 3, 3, "#f4fff0");
    rect(ctx, cx - 3 + look, cy - 7 + squeeze, 1, 2, "#102018");
    rect(ctx, cx + 2 + look, cy - 7 + squeeze, 1, 2, "#102018");
    // Crest.
    rect(ctx, cx - 2, cy - 9 + squeeze, 1, 1, "#2c6e3f");
    rect(ctx, cx + 1, cy - 9 + squeeze, 1, 1, "#2c6e3f");
    // Mouth.
    rect(ctx, cx - 1, cy + 1, 3, 1, "#1e5532");
    // Front feet paddles.
    rect(ctx, cx - 4, cy + 6, 2, 2, "#2c6e3f");
    rect(ctx, cx + 2, cy + 6, 2, 2, "#2c6e3f");
  };

  const drawBanks = (ctx, def, pal) => {
    // Far bank.
    rect(ctx, 0, FAR_Y, W, ROW_H, pal.farBase);
    rect(ctx, 0, FAR_Y, W, 3, pal.farTop);
    rect(ctx, 0, FAR_Y + ROW_H - 2, W, 2, pal.farEdge);
    for (let k = 0; k < 20; k++) {
      const rx = (k * 37 + 11) % W;
      const rh = 4 + ((k * 5) % 4);
      rect(ctx, rx, FAR_Y + 3, 2, rh, pal.farDetail);
      rect(ctx, rx + 12, FAR_Y + 10 + (k % 3), 1, 4, pal.farLight);
      rect(ctx, (rx + 19) % W, FAR_Y + 16, 3, 1, pal.farEdge);
    }
    // Level-specific far bank accents.
    if (def.id === "lily-run") {
      for (let k = 0; k < 6; k++) {
        const fx = 28 + k * 52;
        rect(ctx, fx, FAR_Y + 12, 3, 3, PICKUP_COLORS.lotusPetal);
        rect(ctx, fx + 1, FAR_Y + 13, 1, 1, PICKUP_COLORS.lotusCenter);
      }
    } else if (def.id === "driftwood-bend") {
      rect(ctx, 14, FAR_Y + 13, 34, 3, pal.logMid);
      rect(ctx, 14, FAR_Y + 13, 34, 1, pal.logHighlight);
      rect(ctx, W - 52, FAR_Y + 15, 36, 3, pal.logMid);
      rect(ctx, W - 52, FAR_Y + 15, 36, 1, pal.logHighlight);
    } else {
      // Moonlit Marsh: small moon and stars on the far bank band.
      rect(ctx, W - 42, FAR_Y + 5, 8, 8, "#d8e8ff");
      rect(ctx, W - 39, FAR_Y + 4, 6, 10, pal.farBase);
      for (let k = 0; k < 5; k++) {
        rect(ctx, 22 + k * 16, FAR_Y + 6 + (k % 2) * 4, 1, 1, "#e8ecff");
      }
    }
    // Goal marker.
    rect(ctx, W / 2 - 9, FAR_Y + 6, 2, 12, pal.bankMark);
    rect(ctx, W / 2 + 7, FAR_Y + 6, 2, 12, pal.bankMark);
    rect(ctx, W / 2 - 9, FAR_Y + 6, 18, 2, pal.bankMark);
    rect(ctx, W / 2 - 4, FAR_Y + 10, 8, 4, pal.bankMark);
    if (def.id === "moonlit-marsh") {
      rect(ctx, W / 2 - 2, FAR_Y + 11, 4, 2, "#fff38a");
    } else {
      rect(ctx, W / 2 - 2, FAR_Y + 11, 4, 2, pal.farBase);
    }

    // Bottom start bank.
    rect(ctx, 0, BANK_Y, W, H - BANK_Y, pal.bankBase);
    rect(ctx, 0, BANK_Y, W, 3, pal.bankTop);
    rect(ctx, 0, BANK_Y + 3, W, 2, pal.bankShade);
    for (let k = 0; k < 18; k++) {
      const sx = (k * 41 + 7) % W;
      const sy = BANK_Y + 7 + ((k * 11) % 14);
      rect(ctx, sx, sy, 3, 2, pal.bankTop);
      rect(ctx, (sx + 9) % W, sy + 4, 2, 1, pal.bankLight);
    }
    // Start pad markings.
    rect(ctx, W / 2 - 12, BANK_Y + 17, 24, 2, pal.bankMark);
    rect(ctx, W / 2 - 8, BANK_Y + 13, 16, 2, pal.bankMark);
  };

  const drawHazardWarnings = (ctx, pal) => {
    for (const lane of lanes) {
      const h = lane.hazardState;
      if (!h) continue;
      const laneY = WATER_Y + lane.index * ROW_H;

      if (h.type === "heron" && h.phase === "warn") {
        const p = clamp(1 - h.timer / Math.max(0.01, h.warnDuration), 0, 1);
        const sx = Math.round(h.dir > 0 ? -20 + p * (W + 40) : W + 20 - p * (W + 40));
        rect(ctx, sx - 14, lane.y - 3, 28, 6, "rgba(0,0,0,0.35)");
        rect(ctx, sx - 8, lane.y - 5, 16, 10, "rgba(0,0,0,0.28)");
        if (Math.floor(elapsed * 10) % 2 === 0) {
          text(ctx, "!", 7, lane.y - 5, { color: pal.hudWarn, size: 10, align: "left" });
          text(ctx, "!", W - 7, lane.y - 5, { color: pal.hudWarn, size: 10, align: "right" });
        }
      }

      if (h.type === "pike" && (h.phase === "warn" || h.phase === "strike")) {
        const tx = Math.round(h.targetX);
        if (h.phase === "warn") {
          const p = clamp(1 - h.timer / Math.max(0.01, h.warnDuration), 0, 1);
          const rad = 4 + Math.floor(p * 10);
          rect(ctx, tx - rad, lane.y - 4, rad * 2, 2, pal.pikeLight);
          rect(ctx, tx - rad + 3, lane.y - 5, Math.max(2, rad * 2 - 6), 1, pal.surgeStreak);
          const b = Math.floor(elapsed * 9) % 3;
          rect(ctx, tx - 6, lane.y - 1 - b * 2, 2, 2, pal.pikeLight);
          rect(ctx, tx + 4, lane.y - 3 - ((b + 1) % 3) * 2, 2, 2, pal.pikeLight);
          rect(ctx, tx - 1, lane.y + 2, 3, 5, pal.pikeFin);
          rect(ctx, tx, lane.y - 7, 2, 2, pal.pikeEye);
        } else {
          rect(ctx, tx - 10, lane.y + 5, 20, 2, pal.pikeLight);
          rect(ctx, tx - 6, lane.y + 3, 12, 2, pal.surgeStreak);
        }
      }

      if (h.type === "surge" && (h.phase === "warn" || h.phase === "surge")) {
        const active = h.phase === "surge";
        const col = active
          ? pal.surgeStreak
          : Math.floor(elapsed * 8) % 2 === 0
            ? pal.surgeStreak
            : pal.streak;
        const scroll = (elapsed * (active ? 120 : 50) * h.dir) % 56;
        for (let k = 0; k < 5; k++) {
          let ax = (k * 68 + scroll) % (W + 68);
          if (ax < 0) ax += W + 68;
          ax -= 34;
          const x = Math.round(ax);
          if (h.dir > 0) {
            rect(ctx, x, lane.y - 4, 2, 2, col);
            rect(ctx, x + 2, lane.y - 2, 2, 4, col);
            rect(ctx, x, lane.y + 2, 2, 2, col);
          } else {
            rect(ctx, x + 2, lane.y - 4, 2, 2, col);
            rect(ctx, x, lane.y - 2, 2, 4, col);
            rect(ctx, x + 2, lane.y + 2, 2, 2, col);
          }
        }
      }
    }
  };

  const drawWater = (ctx, pal) => {
    for (let i = 0; i < WATER_ROWS; i++) {
      const lane = lanes[i];
      const ly = WATER_Y + i * ROW_H;
      const base = i % 2 === 0 ? pal.waterA : pal.waterB;
      rect(ctx, 0, ly, W, ROW_H, base);
      rect(ctx, 0, ly + ROW_H - 1, W, 1, pal.waterDeep);

      const h = lane.hazardState;
      if (h && h.type === "heron") {
        if (h.phase === "warn") {
          const alpha = Math.floor(elapsed * 10) % 2 === 0 ? 0.18 : 0.28;
          rect(ctx, 0, ly, W, ROW_H, `rgba(0,0,0,${alpha})`);
        } else if (h.phase === "strike") {
          rect(ctx, 0, ly, W, ROW_H, "rgba(0,0,0,0.38)");
        }
      }
      if (h && h.type === "surge" && h.phase === "surge") {
        rect(ctx, 0, ly, W, ROW_H, "rgba(154,215,255,0.10)");
      }

      const speed = lane.curSpeed || lane.speed;
      const surge = h && h.type === "surge" && h.phase === "surge";
      const span = W + 60;
      for (let k = 0; k < 9; k++) {
        let sx =
          (k * 47 +
            lane.phase * 25 +
            lane.dir * elapsed * (lane.speed * 0.65 + (surge ? 82 : 0))) %
          span;
        if (sx < 0) sx += span;
        sx -= 30;
        const sy = ly + 4 + ((k * 7 + i * 5) % (ROW_H - 8));
        rect(
          ctx,
          Math.round(sx),
          sy,
          surge ? 14 : 7,
          1,
          surge ? pal.surgeStreak : pal.streak
        );
      }

      // Surge/tide curls on hazard lanes.
      if (lane.hazard && speed > 0) {
        for (let k = 0; k < 2; k++) {
          const cx = Math.round(
            (((k * 150 + lane.dir * elapsed * 44 + lane.phase * 30) % (W + 20)) + W + 20) %
              (W + 20) -
              10
          );
          rect(ctx, cx, ly + 18, 5, 1, pal.pikeLight);
          rect(ctx, cx + 5, ly + 17, 2, 1, pal.pikeLight);
        }
      }
    }
  };

  const drawPlayfield = (ctx) => {
    const def = LEVELS[level - 1];
    const pal = def.palette;

    clear(ctx, pal.waterDeep);
    drawWater(ctx, pal);
    drawBanks(ctx, def, pal);

    // Platforms and pickups.
    for (const lane of lanes) {
      for (const p of lane.platforms) {
        if (p.type === "log") {
          drawLog(ctx, p.x, lane.y, p.w, pal, p.thorny);
        } else if (p.type === "turtle") {
          drawTurtle(ctx, p.x, lane.y, p.w, pal, lane.dir);
        } else {
          drawLeaf(ctx, p.x, lane.y, p.w, pal, lane.index + p.x * 0.02);
        }
        if (p.pickup && !p.pickup.collected) {
          drawPickup(ctx, p.pickup, p.x + p.w / 2, lane.y - 12);
        }
      }
    }

    drawHazardWarnings(ctx, pal);
    for (const lane of lanes) drawPikeStrike(ctx, lane, pal);
    drawPlayer(ctx, pal);
    for (const lane of lanes) drawHeronStrike(ctx, lane, pal);

    // Level ambient motes.
    const moteCount = level === 3 ? 10 : 5;
    for (let k = 0; k < moteCount; k++) {
      const mx = Math.round((k * 73 + 19 + lanePhaseForAmbient(k) + elapsed * (k % 2 ? 5 : -4)) % W);
      const wrappedX = mx < 0 ? mx + W : mx;
      const my = WATER_Y + 8 + ((k * 29 + Math.floor(elapsed * 8 + k) % 9) % (WATER_ROWS * ROW_H - 16));
      const twinkle = Math.floor(elapsed * 5 + k) % 2 === 0;
      rect(ctx, wrappedX, my, twinkle ? 2 : 1, twinkle ? 2 : 1, pal.ambient);
    }

    // Floating pickup / score feedback.
    for (const f of floaters) {
      const age = 1 - f.life / f.maxLife;
      const fy = Math.round(f.y - age * 14);
      text(ctx, f.text, f.x, fy, { color: f.color, size: 7, align: "center" });
    }

    // HUD.
    rect(ctx, 0, 0, W, HUD_H, pal.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, pal.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, pal.hudAccent);

    text(ctx, `SCORE ${score}`, 6, 4, { color: pal.hudText, size: 8, align: "left" });
    text(ctx, `${level}/${levels} ${levelName.toUpperCase()}`, W / 2, 4, {
      color: pal.hudAccent,
      size: 8,
      align: "center",
    });
    const urgent = timeLeft <= 10;
    text(ctx, `TIME ${Math.ceil(timeLeft)}`, W - 6, 4, {
      color: urgent ? pal.hudWarn : pal.hudText,
      size: 8,
      align: "right",
    });
    text(ctx, `CROSSINGS ${crossings}/${quota}`, 6, 13, {
      color: pal.hudAccent,
      size: 7,
      align: "left",
    });

    let status = "";
    if (shieldTime > 0) status += `SHIELD ${Math.ceil(shieldTime)}s`;
    if (mult > 1) {
      if (status) status += "  ";
      status += `x${mult} LOTUS`;
    }
    if (status) {
      text(ctx, status, W / 2, 13, { color: pal.hudText, size: 7, align: "center" });
    }

    const heartStart = W - 10 - lives * 10;
    for (let i = 0; i < lives; i++) {
      drawHeart(ctx, heartStart + i * 10, 12, pal.heart);
    }

    if (urgent && state === "playing" && Math.floor(elapsed * 4) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, pal.hudWarn);
    }

    if (flashTime > 0 && state === "playing" && flashText) {
      const plateW = Math.min(W - 12, Math.max(80, flashText.length * 5 + 12));
      rect(ctx, W / 2 - plateW / 2, BANK_Y + 8, plateW, 12, "rgba(0,0,0,0.45)");
      text(ctx, flashText, W / 2, BANK_Y + 10, { color: flashColor, size: 7, align: "center" });
    }

    // Level intro / clear banner.
    if (banner && banner.timer > 0 && state === "playing") {
      rect(ctx, 0, 88, W, 56, "rgba(5,12,18,0.84)");
      rect(ctx, 0, 88, W, 2, pal.hudAccent);
      rect(ctx, 0, 142, W, 2, pal.hudAccent);
      rect(ctx, 14, 96, 20, 1, pal.hudAccent);
      rect(ctx, W - 34, 96, 20, 1, pal.hudAccent);
      rect(ctx, 14, 134, 20, 1, pal.hudAccent);
      rect(ctx, W - 34, 134, 20, 1, pal.hudAccent);
      text(ctx, banner.kicker, W / 2, 93, { color: pal.hudAccent, size: 7, align: "center" });
      text(ctx, banner.title, W / 2, 105, { color: pal.hudText, size: 14, align: "center" });
      text(ctx, banner.subtitle, W / 2, 125, { color: pal.hudDim, size: 7, align: "center" });
    }

    if (state === "over") {
      rect(ctx, 0, 0, W, H, "rgba(4,8,14,0.58)");
      rect(ctx, 0, 86, W, 62, "rgba(5,12,18,0.86)");
      rect(ctx, 0, 86, W, 2, pal.hudWarn);
      rect(ctx, 0, 146, W, 2, pal.hudWarn);
      text(ctx, "JOURNEY'S END", W / 2, 94, { color: pal.hudWarn, size: 14, align: "center" });
      text(ctx, overReason || message, W / 2, 114, { color: pal.hudText, size: 8, align: "center" });
      text(ctx, `SCORE ${score}  -  STRETCH ${level}/${levels}`, W / 2, 130, {
        color: pal.hudDim,
        size: 7,
        align: "center",
      });
    }
  };

  // Deterministic ambient offset helper (keeps the ambient motes spread out).
  function lanePhaseForAmbient(k) {
    return ((k * 31) % 23) + 5;
  }

  // -------------------------------------------------------------------------
  // Title screen

  const drawTitle = (ctx) => {
    const t = elapsed;
    clear(ctx, "#081c24");

    // Sky bands from sunlit marsh to moonlight.
    rect(ctx, 0, 0, W, 42, "#081c24");
    rect(ctx, 0, 42, W, 30, "#0c2b31");
    rect(ctx, 0, 72, W, 26, "#113c3c");
    rect(ctx, 0, 98, W, 22, "#175048");
    rect(ctx, 0, 120, W, 32, "#0e3d4a");
    rect(ctx, 0, 152, W, H - 152, "#092a33");

    // Sun on the left, crescent moon on the right.
    rect(ctx, 40, 94, 28, 12, "#ffb45a");
    rect(ctx, 34, 100, 40, 8, "#ffb45a");
    rect(ctx, 42, 96, 24, 6, "#ffd27a");
    rect(ctx, 48, 98, 12, 2, "#ffe9a8");
    rect(ctx, 250, 30, 14, 14, "#d8e8ff");
    rect(ctx, 253, 29, 10, 16, "#0c2b31");
    for (let k = 0; k < 8; k++) {
      const sx = 212 + ((k * 37) % 96);
      const sy = 12 + ((k * 19) % 46);
      if (Math.floor(t * 2 + k) % 4 !== 0) rect(ctx, sx, sy, 1, 1, "#c8d8f0");
    }

    // Distant banks and reeds.
    for (let k = 0; k < 12; k++) {
      const bx = k * 28 - 6;
      const bh = 5 + ((k * 7) % 7);
      rect(ctx, bx, 118 - bh, 20, bh, "#0b2f36");
    }
    for (let k = 0; k < 9; k++) {
      const rx = 8 + k * 37;
      rect(ctx, rx, 108, 2, 16, "#1d5a4a");
      rect(ctx, rx - 2, 112, 2, 2, "#1d5a4a");
      rect(ctx, rx + 2, 116, 2, 2, "#1d5a4a");
    }

    // Water ripples.
    for (let k = 0; k < 16; k++) {
      const span = W + 30;
      let rx = (k * 29 + t * (k % 2 === 0 ? 9 : -6)) % span;
      if (rx < 0) rx += span;
      rx -= 15;
      const ry = 124 + ((k * 11) % 27);
      rect(ctx, Math.round(rx), ry, k % 3 === 0 ? 12 : 8, 1, k % 4 === 0 ? "#3f8a86" : "#1d5f6a");
    }

    // Lily pads and Pip.
    drawLeaf(ctx, 198, 137, 62, DAY_PALETTE, 2);
    drawLeaf(ctx, 44, 143, 42, DAY_PALETTE, 5);
    drawLeaf(ctx, 118, 147, 34, DAY_PALETTE, 7);
    const pipBob = Math.round(Math.sin(t * 2.4) * 1);
    drawPixelArt(ctx, PIP_TITLE_ART, PIP_TITLE_PALETTE, 214, 103 + pipBob, 2);

    // Fireflies drifting over the marsh.
    for (let k = 0; k < 10; k++) {
      const fx = 24 + ((k * 67 + Math.sin(t * 1.1 + k) * 16) % 270);
      const fy = 92 + ((k * 23 + Math.cos(t * 1.4 + k * 2) * 10) % 56);
      const glow = Math.floor(t * 6 + k) % 2 === 0;
      rect(ctx, Math.round(fx) - 1, Math.round(fy) - 1, 4, 4, "rgba(255,243,138,0.28)");
      rect(ctx, Math.round(fx), Math.round(fy), 2, 2, glow ? "#fff38a" : "#c8ff7a");
    }

    // Title logo.
    if (LOGO_MARSH.length > 0) {
      drawPixelArt(ctx, LOGO_MARSH, { "#": "#071712" }, 89, 8, 5);
      drawPixelArt(ctx, LOGO_MARSH, { "#": "#f4e6a8" }, 87, 6, 5);
    }
    if (LOGO_CROSSING.length > 0) {
      drawPixelArt(ctx, LOGO_CROSSING, { "#": "#071712" }, 91, 44, 3);
      drawPixelArt(ctx, LOGO_CROSSING, { "#": "#b8f0c8" }, 89, 42, 3);
    }

    text(ctx, "PIP'S JOURNEY ACROSS SUNMARSH TO MOONLIT GROVE", W / 2, 66, {
      color: "#d8e88c",
      size: 7,
      align: "center",
    });

    // Story and controls.
    rect(ctx, 14, 154, W - 28, 38, "rgba(5,14,18,0.55)");
    text(ctx, "Pip the frog must cross Sunmarsh to Moonlit Grove.", W / 2, 158, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });
    text(ctx, "Ride leaves, logs and turtles. Grab lotus, fireflies,", W / 2, 170, {
      color: "#e8e6c8",
      size: 7,
      align: "center",
    });
    text(ctx, "feathers and eggs. Beware herons, pikes and fast currents!", W / 2, 182, {
      color: "#e8e6c8",
      size: 7,
      align: "center",
    });

    text(ctx, "D-PAD: HOP     START: PAUSE", W / 2, 198, {
      color: "#a8e6a0",
      size: 7,
      align: "center",
    });

    // Press START prompt (start is the shell's title confirm for D-pad profiles).
    const pulse = Math.floor(t * 2) % 2 === 0;
    rect(ctx, 95, 209, 130, 21, "rgba(5,14,18,0.8)");
    rect(ctx, 95, 209, 130, 1, "#a8e6a0");
    rect(ctx, 95, 229, 130, 1, "#a8e6a0");
    rect(ctx, 95, 209, 1, 21, "#a8e6a0");
    rect(ctx, 224, 209, 1, 21, "#a8e6a0");
    text(ctx, "PRESS START", W / 2, 214, {
      color: pulse ? "#fff7c2" : "#ffe27a",
      size: 11,
      align: "center",
    });
  };

  // -------------------------------------------------------------------------
  // Ending / win screen

  const drawEnding = (ctx) => {
    const t = elapsed;
    clear(ctx, "#081226");
    rect(ctx, 0, 0, W, 64, "#0a1430");
    rect(ctx, 0, 64, W, 48, "#0d1c3a");
    rect(ctx, 0, 112, W, 34, "#122a48");
    rect(ctx, 0, 146, W, 44, "#0e3140");
    rect(ctx, 0, 190, W, H - 190, "#1a2a46");

    // Moon and stars.
    rect(ctx, 262, 106, 18, 18, "#d8e8ff");
    rect(ctx, 266, 104, 14, 22, "#122a48");
    for (let k = 0; k < 18; k++) {
      const sx = 14 + ((k * 47) % 292);
      const sy = 94 + ((k * 19) % 54);
      rect(ctx, sx, sy, 1, 1, k % 2 === 0 ? "#c8d8f0" : "#8a9cd0");
    }

    // Grove silhouette.
    for (let k = 0; k < 16; k++) {
      const tx = k * 22 - 8;
      const th = 12 + ((k * 11) % 18);
      rect(ctx, tx, 152 - th, 14, th, "#132c3a");
      rect(ctx, tx + 3, 152 - th - 5, 8, 6, "#132c3a");
    }

    // Water and lily pads.
    for (let k = 0; k < 12; k++) {
      const rx = (k * 31 + t * 6) % W;
      const ry = 158 + ((k * 9) % 28);
      rect(ctx, Math.round(rx), ry, 10, 1, "#2a5a70");
    }
    drawLeaf(ctx, 146, 178, 50, NIGHT_PALETTE, 3);
    drawLeaf(ctx, 36, 184, 38, NIGHT_PALETTE, 6);

    // Pip on the Moonlit Grove bank.
    drawPixelArt(ctx, PIP_TITLE_ART, PIP_TITLE_PALETTE, 42, 196, 2);

    // Fireflies.
    for (let k = 0; k < 12; k++) {
      const fx = 90 + ((k * 53 + Math.sin(t * 1.3 + k) * 14) % 210);
      const fy = 108 + ((k * 17 + Math.cos(t * 1.5 + k) * 8) % 68);
      const glow = Math.floor(t * 6 + k) % 2 === 0;
      rect(ctx, Math.round(fx), Math.round(fy), 2, 2, glow ? "#fff38a" : "#c8ff7a");
    }

    // Ending story panel.
    rect(ctx, 20, 9, W - 40, 88, "rgba(6,10,24,0.82)");
    rect(ctx, 20, 9, W - 40, 2, "#9ad7ff");
    rect(ctx, 20, 95, W - 40, 2, "#9ad7ff");
    rect(ctx, 20, 9, 2, 88, "#9ad7ff");
    rect(ctx, W - 22, 9, 2, 88, "#9ad7ff");
    text(ctx, "MOONLIT GROVE", W / 2, 17, { color: "#e8ecff", size: 14, align: "center" });
    text(ctx, "JOURNEY COMPLETE", W / 2, 36, { color: "#9ad7ff", size: 8, align: "center" });
    text(ctx, "Pip leaps ashore as the fireflies wake.", W / 2, 50, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });
    text(ctx, "The marsh spirits crown Pip Warden of Sunmarsh", W / 2, 62, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });
    text(ctx, "and Moonlit Grove. A new lantern glows.", W / 2, 74, {
      color: "#f4f1d0",
      size: 7,
      align: "center",
    });

    text(ctx, `FINAL SCORE ${score}`, W / 2, 222, {
      color: "#ffe27a",
      size: 10,
      align: "center",
    });
  };

  const render = (ctx) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    if (state === "won") {
      drawEnding(ctx);
      return;
    }
    drawPlayfield(ctx);
  };

  const getState = () => ({
    state,
    score,
    level,
    levels,
    lives,
    time: Math.max(0, Math.round(timeLeft * 10) / 10),
    label: `CROSSINGS ${crossings}/${quota}`,
    message: message || "",
  });

  reset(seed);

  return { reset, startRun, update, render, getState };
}
