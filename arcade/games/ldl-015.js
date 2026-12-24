// LDL-015 Sky Lancers
// "Sky Lancers — wind-rider Kestrel dueling the Clockwork Aviary."
//
// Three skies: Sunlit Cliffs (gentle updrafts + scout gliders), Storm Spire
// (storm gusts, lightning, moving clouds, armored vultures + dive-bombers),
// and Eclipse Roost (night eclipse + Storm Falcon boss with phases and escorts).
//
// Controls: D-pad Left/Right lean, A flaps (tap/hold), B dives as a strike.
// Fly above a rival and hit it while descending or diving to knock it out of
// the sky. Touching a rival/hazard/cloud from the side or below, or falling
// into the spike bank, costs a life (three lives; Feather Shield absorbs one
// hit). Collect floating feather orbs for powers. Clear all three skies to win.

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

const FLOOR_Y = 226;
const CEIL_Y = 36;
const SIDE_MARGIN = 16;

const GRAVITY = 330;
const MAX_FALL = 240;
const FLAP_VY = -152;
const FLAP_VY_RAPID = -170;
const FLAP_COOLDOWN = 0.17;
const DIVE_VY = 232;
const DIVE_TIME = 0.32;
const DIVE_COOLDOWN = 0.42;
const MAX_VX = 128;
const MAX_VX_RAPID = 150;
const DIVE_BOOST = 34;

const START_LIVES = 3;
const MAX_LIVES = 9;
const TOTAL_LEVELS = 3;
const PLAYER_HH = 6;

const SPAWN_X = 56;
const SPAWN_Y = 108;

const SHIELD_TIME = 11;
const RAPID_TIME = 9;
const TWIN_TIME = 10;
const X2_TIME = 12;
const SLOW_TIME = 8;

const ENDING_MESSAGE =
  "The Clockwork Aviary falls silent. Kestrel frees the four winds and rides the dawn home.";
const OVER_MESSAGE =
  "Wings clipped — the Clockwork Aviary still cages the clouds.";

// ---------------------------------------------------------------------------
// Sprites & palettes (original pixel art)
// ---------------------------------------------------------------------------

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

const SPR_VULTURE = [
  ".....aaaa.....",
  "...aaAAAAaa...",
  "..aAWWWWWWAa..",
  ".waWWWWWWWWWae",
  "WwwWWWWWWWWWo.",
  ".wwaWWWWWWWa..",
  "..aaWWWWWWa...",
  "....aa..aa....",
  "...oo....oo...",
  "..ooo....ooo..",
];

const SPR_BOMBER = [
  "aa..........aa",
  "aAAa..gg..aAAa",
  ".aWWaagGgaaWWa",
  "..aWWWWWWWWWa.",
  "ww.aWWWWWWa.ww",
  "WwWaaWWWWaawo.",
  ".ww..aa.aa..o.",
  ".....o...o....",
  "....oo...oo...",
  "...o.......o..",
];

const SPR_BOSS_A = [
  "..aa........aa..",
  ".aAAa..gg..aAAa.",
  "aAWWaa.gGg.aaWWa",
  ".aWWWaWWWWaWWWa.",
  "..aWWWWWWWWWWa..",
  "..aaWWWWWWWWaae.",
  "...aaWWWWWWaa...",
  "....aWWWWWWa....",
  "....aaWWWWaa....",
  "....oo.aa.oo....",
  "...oo..aa..oo...",
  "..oo...oo...oo..",
];
const SPR_BOSS_B = [
  "...aa......aa...",
  "..aAAa.gg.aAAa..",
  "..aAWWa.gGg.aWWa",
  "...aWWaWWWWaWWa.",
  "....aWWWWWWWWa..",
  "...aaWWWWWWWWaae",
  "....aaWWWWWWaa..",
  ".....aWWWWWWa...",
  "....aaWWWWaa....",
  "....oo.aa.oo....",
  "...oo..aa..oo...",
  "..oo...oo...oo..",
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
const PAL_ESCORT = {
  g: "#1a1030",
  G: "#ffb86b",
  W: "#8b74c4",
  w: "#594391",
  e: "#ff6b4a",
  o: "#d08a3a",
};
const PAL_VULTURE = {
  a: "#10202c",
  A: "#47647a",
  W: "#b9ccd8",
  w: "#6f8fa6",
  e: "#ffd447",
  o: "#d08a3a",
};
const PAL_VULTURE_HURT = {
  a: "#d9e7ef",
  A: "#f5fbff",
  W: "#ffffff",
  w: "#e3eff6",
  e: "#ffffff",
  o: "#ffe9a8",
};
const PAL_BOMBER = {
  a: "#3a1620",
  A: "#a83232",
  W: "#ff9266",
  w: "#ffb347",
  e: "#fff1a8",
  o: "#ffe27a",
  g: "#ffd447",
  G: "#fff1a8",
};
const PAL_BOMBER_HURT = {
  a: "#fff1e0",
  A: "#ffffff",
  W: "#ffffff",
  w: "#ffe8d0",
  e: "#ffffff",
  o: "#fff7d0",
  g: "#fff7d0",
  G: "#ffffff",
};
const PAL_BOSS = {
  a: "#2a1238",
  A: "#5b2a7a",
  W: "#c9a7ff",
  w: "#8a5cc4",
  g: "#ffd447",
  G: "#fff1a8",
  e: "#ff6b4a",
  o: "#ffb347",
};
const PAL_BOSS_HURT = {
  a: "#fff4e0",
  A: "#ffffff",
  W: "#ffffff",
  w: "#ffe9d0",
  g: "#ffffff",
  G: "#ffffff",
  e: "#ffffff",
  o: "#fff4e0",
};

const PLAYER_COLORS = ["#bfe4ff", "#f7f3e3", "#ffd76b", "#ff9f43"];

// ---------------------------------------------------------------------------
// Pickups
// ---------------------------------------------------------------------------

const PICKUP_DEFS = {
  shield: {
    name: "FEATHER SHIELD",
    glyph: "S",
    color: "#8fe8ff",
    dark: "#2f7fa8",
    halo: "rgba(143,232,255,0.28)",
    colors: ["#8fe8ff", "#e8fbff", "#5fb8e6"],
  },
  rapid: {
    name: "RAPID FLAP",
    glyph: "R",
    color: "#ffd76b",
    dark: "#b07a2a",
    halo: "rgba(255,215,107,0.28)",
    colors: ["#ffd76b", "#fff1a8", "#ff9f43"],
  },
  twin: {
    name: "TWIN LANCE",
    glyph: "T",
    color: "#ff9bd2",
    dark: "#9a4a86",
    halo: "rgba(255,155,210,0.28)",
    colors: ["#ff9bd2", "#ffe3f4", "#c96bff"],
  },
  x2: {
    name: "SCORE x2",
    glyph: "2",
    color: "#b6f36b",
    dark: "#4f8a3a",
    halo: "rgba(182,243,107,0.28)",
    colors: ["#b6f36b", "#f4ffd9", "#6fd04a"],
  },
  slow: {
    name: "SLOW RIVALS",
    glyph: "~",
    color: "#8fb4ff",
    dark: "#3f55a8",
    halo: "rgba(143,180,255,0.28)",
    colors: ["#8fb4ff", "#e0ebff", "#5f7fe0"],
  },
  life: {
    name: "EXTRA LIFE",
    glyph: "+",
    color: "#7dffb0",
    dark: "#2f8a5a",
    halo: "rgba(125,255,176,0.28)",
    colors: ["#7dffb0", "#e6fff0", "#3fbf7a"],
  },
};

const PICKUP_WEIGHTS = [
  [["shield", 30], ["rapid", 30], ["x2", 24], ["twin", 6], ["slow", 5], ["life", 5]],
  [["shield", 24], ["rapid", 22], ["twin", 18], ["slow", 12], ["x2", 14], ["life", 10]],
  [["shield", 18], ["rapid", 18], ["twin", 20], ["slow", 12], ["x2", 14], ["life", 18]],
];

const ENEMY_SCORE = { scout: 100, vulture: 150, bomber: 200, boss: 1000 };

// ---------------------------------------------------------------------------
// Sky / level definitions
// ---------------------------------------------------------------------------

const LEVELS = [
  {
    key: "sunlit",
    kind: "cliffs",
    weather: "sun",
    name: "SUNLIT CLIFFS",
    subtitle: "Warm winds, watchful scouts",
    introStory: "Two clockwork scouts patrol the golden cliffs.",
    clearStory: "The scouts scatter on the warm breeze.",
    objective: "DEFEAT BOTH SCOUTS",
    skyBands: ["#2f6ea5", "#3f86b8", "#5aa2c9", "#7fbfd6", "#a8d6d8", "#e8d8a8", "#f4c685", "#ee9f70"],
    accent: "#ffd76b",
    hudBg: "#132033",
    hudLine: "#3f6684",
    floorMain: "#8a4a34",
    floorDark: "#3a1c1c",
    spikeA: "#a5523a",
    spikeB: "#c76a45",
    peakColors: ["#b86b4c", "#a75a43", "#cc8a62", "#8f4a3a"],
    peakShade: "#6f3a30",
    cloudColor: "#fff4dc",
    cloudDark: "#d8a98c",
    cloudHighlight: "#ffffff",
    updraftTint: "rgba(255,241,184,0.09)",
    updraftEdge: "rgba(255,241,184,0.35)",
    updraftStreak: "#fff1b8",
    warnColor: "#ffd76b",
    boltGlow: "rgba(255,241,184,0.55)",
    shadow: "rgba(70,32,26,0.28)",
    pickupInterval: 5.6,
    dropChance: 0.38,
    updrafts: [
      { x: 64, w: 36, top: 104, bottom: FLOOR_Y, lift: 390 },
      { x: 214, w: 44, top: 118, bottom: FLOOR_Y, lift: 400 },
    ],
    clouds: [],
    lightning: null,
    gusts: null,
    startOrbs: [
      { x: 150, y: 82, type: "shield" },
      { x: 246, y: 118, type: "rapid" },
    ],
    enemies: [
      {
        type: "scout", homeX: 212, center: 98, amp: 26, omega: 1.35, phase: 0.4,
        speed: 58, dir: -1, palette: PAL_RIVAL_1, colors: ["#a878ff", "#6d43d6", "#ff8fb0", "#e6d8ff"],
      },
      {
        type: "scout", homeX: 264, center: 146, amp: 28, omega: 1.55, phase: 2.2,
        speed: 66, dir: -1, palette: PAL_RIVAL_2, colors: ["#ff9266", "#c94c3a", "#ffe27a", "#fff1a8"],
      },
    ],
  },
  {
    key: "storm",
    kind: "spires",
    weather: "storm",
    name: "STORM SPIRE",
    subtitle: "Thunder rolls, the Aviary hunts",
    introStory: "Shielded vultures and dive-bombers ride the squall.",
    clearStory: "The storm breaks around the spire.",
    objective: "DEFEAT 3 RIVALS · DODGE LIGHTNING",
    skyBands: ["#0d1230", "#141b42", "#1c2654", "#243266", "#2c4174", "#34527f", "#3e6288", "#4b7191"],
    accent: "#7fe7ff",
    hudBg: "#0b1024",
    hudLine: "#2a4a76",
    floorMain: "#1a2744",
    floorDark: "#0b1020",
    spikeA: "#3d5c8a",
    spikeB: "#5b82b5",
    peakColors: ["#1a2444", "#202c52", "#15203c", "#243258"],
    peakShade: "#0e1730",
    cloudColor: "#5a6f9c",
    cloudDark: "#2b3a60",
    cloudHighlight: "#7f96c4",
    updraftTint: "rgba(127,231,255,0.10)",
    updraftEdge: "rgba(127,231,255,0.38)",
    updraftStreak: "#a8f0ff",
    warnColor: "#ffe36b",
    boltGlow: "rgba(150,230,255,0.6)",
    shadow: "rgba(4,8,22,0.35)",
    pickupInterval: 4.8,
    dropChance: 0.45,
    updrafts: [
      { x: 38, w: 42, top: 100, bottom: FLOOR_Y, lift: 470 },
      { x: 142, w: 40, top: 112, bottom: FLOOR_Y, lift: 450 },
      { x: 246, w: 44, top: 96, bottom: FLOOR_Y, lift: 480 },
    ],
    clouds: [
      { x: 86, baseY: 70, w: 50, h: 20, vx: 28, phase: 0.5 },
      { x: 218, baseY: 132, w: 44, h: 18, vx: -34, phase: 2.4 },
    ],
    lightning: { interval: 4.4, warn: 0.85, active: 0.22, count: 1 },
    gusts: { interval: 6.2, strength: 78, duration: 1.5 },
    startOrbs: [
      { x: 150, y: 86, type: "twin" },
      { x: 246, y: 104, type: "shield" },
      { x: 90, y: 146, type: "slow" },
    ],
    enemies: [
      {
        type: "scout", homeX: 240, center: 88, amp: 22, omega: 1.7, phase: 0.5,
        speed: 78, dir: -1, palette: PAL_RIVAL_1, colors: ["#a878ff", "#6d43d6", "#ff8fb0", "#e6d8ff"],
      },
      {
        type: "vulture", homeX: 206, center: 136, amp: 20, omega: 1.15, phase: 1.2,
        speed: 46, dir: -1, hp: 2, palette: PAL_VULTURE, colors: ["#b9ccd8", "#6f8fa6", "#d08a3a", "#ffd447"],
      },
      {
        type: "bomber", homeX: 264, baseY: 72, amp: 7, speed: 74, dir: -1,
        bombTimer: 2.0, phase: 0.8, palette: PAL_BOMBER,
        colors: ["#ff9266", "#c94c3a", "#ffd447", "#fff1a8"],
      },
    ],
  },
  {
    key: "eclipse",
    kind: "roost",
    weather: "eclipse",
    name: "ECLIPSE ROOST",
    subtitle: "Night of the Storm Falcon",
    introStory: "The Storm Falcon guards the eclipse with two glide escorts.",
    clearStory: "The eclipse breaks; the Roost is silent.",
    objective: "DEFEAT THE STORM FALCON & ESCORTS",
    skyBands: ["#090716", "#0f0b24", "#171033", "#211442", "#2d184e", "#3c1c54", "#4d2056", "#5a254f"],
    accent: "#ffb86b",
    hudBg: "#0b0818",
    hudLine: "#4a346c",
    floorMain: "#1a1230",
    floorDark: "#0a0716",
    spikeA: "#3a2358",
    spikeB: "#5c367e",
    peakColors: ["#1a1330", "#22183c", "#150f28", "#281c44"],
    peakShade: "#0e0a1c",
    cloudColor: "#3b2e60",
    cloudDark: "#211940",
    cloudHighlight: "#5b468c",
    updraftTint: "rgba(201,167,255,0.10)",
    updraftEdge: "rgba(201,167,255,0.38)",
    updraftStreak: "#d9c4ff",
    warnColor: "#ffcf7a",
    boltGlow: "rgba(255,184,107,0.6)",
    shadow: "rgba(2,2,12,0.4)",
    pickupInterval: 4.2,
    dropChance: 0.52,
    updrafts: [
      { x: 46, w: 42, top: 100, bottom: FLOOR_Y, lift: 450 },
      { x: 232, w: 42, top: 108, bottom: FLOOR_Y, lift: 445 },
    ],
    clouds: [
      { x: 70, baseY: 116, w: 46, h: 18, vx: 32, phase: 1.1 },
      { x: 212, baseY: 70, w: 50, h: 20, vx: -26, phase: 3.0 },
    ],
    // The Storm Falcon itself calls the lightning in Eclipse Roost.
    lightning: null,
    gusts: { interval: 5.8, strength: 82, duration: 1.4 },
    startOrbs: [
      { x: 150, y: 98, type: "shield" },
      { x: 92, y: 150, type: "twin" },
      { x: 246, y: 112, type: "slow" },
    ],
    enemies: [
      {
        type: "boss", homeX: 238, homeY: 92, speed: 36, dir: -1,
        hp: 12, phase: 0.3, palette: PAL_BOSS,
        colors: ["#c9a7ff", "#5b2a7a", "#ffd447", "#ff6b4a"],
      },
      {
        type: "scout", homeX: 162, center: 72, amp: 18, omega: 1.85, phase: 0.6,
        speed: 68, dir: 1, palette: PAL_ESCORT, colors: ["#8b74c4", "#594391", "#ffb86b", "#ff6b4a"],
      },
      {
        type: "scout", homeX: 272, center: 132, amp: 20, omega: 1.6, phase: 2.6,
        speed: 74, dir: -1, palette: PAL_ESCORT, colors: ["#8b74c4", "#594391", "#ffb86b", "#ff6b4a"],
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function mod(n, m) {
  return ((n % m) + m) % m;
}
function smooth(t) {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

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
      const ch = row[c];
      if (ch === "." || ch === " ") continue;
      const col = palette[ch];
      if (!col) continue;
      const cx = flip ? row.length - 1 - c : c;
      rect(ctx, x + cx * scale, y + r * scale, scale, scale, col);
    }
  }
}

function drawDisc(ctx, cx, cy, r, color) {
  if (r <= 0) return;
  for (let dy = -r; dy <= r; dy++) {
    const hw = Math.round(Math.sqrt(Math.max(0, r * r - dy * dy)));
    if (hw <= 0) continue;
    rect(ctx, cx - hw, cy + dy, hw * 2, 1, color);
  }
}

function drawTriangle(ctx, cx, baseY, height, halfBase, color) {
  for (let dy = 0; dy < height; dy++) {
    const hw = Math.round(((dy + 1) / height) * halfBase);
    rect(ctx, cx - hw, baseY - height + dy, hw * 2, 1, color);
  }
}

function drawCloudPuff(ctx, x, y, w, h, body, shade, highlight) {
  rect(ctx, x, y + h * 0.38, w, h * 0.62, shade);
  rect(ctx, x + w * 0.1, y + h * 0.18, w * 0.8, h * 0.55, body);
  rect(ctx, x + w * 0.16, y + h * 0.04, w * 0.32, h * 0.55, body);
  rect(ctx, x + w * 0.46, y, w * 0.32, h * 0.6, body);
  rect(ctx, x + w * 0.68, y + h * 0.16, w * 0.22, h * 0.46, body);
  rect(ctx, x + w * 0.2, y + h * 0.12, w * 0.2, Math.max(2, h * 0.12), highlight);
  rect(ctx, x + w * 0.5, y + h * 0.08, w * 0.14, Math.max(2, h * 0.1), highlight);
  rect(ctx, x + w * 0.04, y + h * 0.84, w * 0.92, Math.max(2, h * 0.16), shade);
}

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export function createGame({ seed = 1 } = {}) {
  let rng;
  let baseSeed = seed;
  let state = "title";
  let phase = "title";
  let level = 1;
  let score = 0;
  let lives = START_LIVES;
  let message = "";
  let elapsed = 0; // run time, seconds
  let titleT = 0;

  let player;
  let enemies;
  let pickups;
  let particles;
  let floatTexts;
  let updrafts;
  let clouds;
  let strikes;
  let cfg = LEVELS[0];

  let invuln;
  let flapCooldown;
  let diveCooldown;
  let flapAnim;
  let diveHoldLock;
  let hitFlash;

  let shieldTime = 0;
  let rapidTime = 0;
  let twinTime = 0;
  let x2Time = 0;
  let slowTime = 0;

  let pickupTimer = 0;
  let stormTimer = 0;
  let gustTimer = 0;
  let gustActive = 0;
  let gustDir = 1;

  let introTimer = 0;
  let clearTimer = 0;
  let clearBonus = 0;

  let toastText = "";
  let toastColor = "#ffffff";
  let toastLife = 0;

  const scoreMult = () => (x2Time > 0 ? 2 : 1);

  const addFloat = (x, y, txt, color) => {
    floatTexts.push({ x, y, text: txt, color, life: 0.95, maxLife: 0.95 });
    if (floatTexts.length > 14) floatTexts.splice(0, floatTexts.length - 14);
  };

  const showToast = (txt, color) => {
    toastText = txt;
    toastColor = color || "#ffffff";
    toastLife = 1.5;
  };

  const makePlayer = () => ({
    x: SPAWN_X,
    y: SPAWN_Y,
    vx: 0,
    vy: 0,
    facing: 1,
    diving: false,
    diveTimer: 0,
  });

  const spawnFeathers = (x, y, colors, count, power) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.3 + rng.next() * 0.9);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 15,
        life: 0.35 + rng.next() * 0.45,
        maxLife: 0.8,
        color: rng.pick(colors),
        size: rng.int(1, 3),
        grav: 42,
      });
    }
    if (particles.length > 170) particles.splice(0, particles.length - 170);
  };

  const makePickup = (x, y, type, phaseIndex) => ({
    x: clamp(x, 26, W - 26),
    baseY: clamp(y, 56, FLOOR_Y - 40),
    type,
    phase: (phaseIndex * 1.7) % 6.283,
  });

  const pickWeightedType = () => {
    const weights = PICKUP_WEIGHTS[clamp(level - 1, 0, TOTAL_LEVELS - 1)];
    let total = 0;
    for (const w of weights) total += w[1];
    let roll = rng.next() * total;
    for (const w of weights) {
      roll -= w[1];
      if (roll <= 0) return w[0];
    }
    return weights[0][0];
  };

  const spawnPickup = (x, y, type) => {
    if (pickups.length >= 4) return;
    pickups.push(makePickup(x, y, type || pickWeightedType(), rng.next() * 6));
  };

  const aliveCount = () => {
    let n = 0;
    for (const e of enemies) if (e.alive) n += 1;
    return n;
  };

  const bossOf = () => {
    for (const e of enemies) if (e.type === "boss" && e.alive) return e;
    return null;
  };

  // -- Enemy factories ------------------------------------------------------

  const makeEnemy = (def, index) => {
    const e = {
      ...def,
      alive: true,
      hurt: 0,
      invuln: 0,
      hitFlash: 0,
      t: 0,
      dir0: def.dir ?? -1,
      dir: def.dir ?? -1,
      x: def.homeX,
      y: 0,
      hp: def.hp || 1,
      maxHp: def.hp || 1,
      colors: def.colors || ["#ffd76b", "#ff9f43", "#fff1a8"],
    };
    if (def.type === "boss") {
      e.homeY = def.homeY ?? 92;
      e.y = e.homeY;
      e.phaseNum = 1;
      e.attackTimer = 2.6;
      e.swoop = false;
      e.swoopT = 0;
      e.sx = 0;
      e.sy = 0;
      e.tx = 0;
      e.ty = 0;
      e.escortsSpawned = 0;
    } else if (def.type === "bomber") {
      e.baseY = def.baseY ?? 72;
      e.y = e.baseY + Math.sin(def.phase || 0) * (def.amp || 0);
      e.swoopState = "none";
      e.swoopT = 0;
      e.bombTimer = def.bombTimer ?? 2.0;
      e.tx = def.homeX;
      e.ty = e.baseY;
    } else {
      e.center = def.center ?? 100;
      e.amp = def.amp ?? 20;
      e.omega = def.omega ?? 1.4;
      e.phase = def.phase ?? index * 1.3;
      e.speed = def.speed ?? 60;
      e.y = e.center + Math.sin(e.phase) * e.amp;
    }
    e.escort = def.escort === true;
    return e;
  };

  const makeEscort = (boss) => {
    const n = boss.escortsSpawned + 1;
    const def = {
      type: "scout",
      escort: true,
      homeX: boss.x < W / 2 ? 268 : 62,
      center: n === 1 ? 78 : 118,
      amp: 18,
      omega: 1.9 + n * 0.15,
      phase: rng.next() * 6.283,
      speed: 70 + n * 6,
      dir: boss.x < W / 2 ? 1 : -1,
      palette: PAL_ESCORT,
      colors: ["#8b74c4", "#594391", "#ffb86b", "#ff6b4a"],
    };
    const e = makeEnemy(def, enemies.length);
    e.x = clamp(boss.x + (boss.x < W / 2 ? 42 : -42), 34, W - 34);
    e.y = clamp(boss.y + 8, 56, FLOOR_Y - 44);
    e.t = rng.next() * 2;
    enemies.push(e);
    addFloat(e.x, e.y - 16, "ESCORT!", "#ffb86b");
  };

  // -- Level setup ----------------------------------------------------------

  const resetPlayer = () => {
    player = makePlayer();
    invuln = 0.9;
    flapCooldown = 0;
    diveCooldown = 0;
    flapAnim = 0;
    diveHoldLock = 0;
  };

  const startLevel = (n) => {
    level = n;
    cfg = LEVELS[level - 1];
    phase = "intro";
    introTimer = 1.7;
    clearTimer = 0;
    clearBonus = 0;

    enemies = cfg.enemies.map((d, i) => makeEnemy(d, i));
    pickups = cfg.startOrbs.map((o, i) => makePickup(o.x, o.y, o.type, i));
    updrafts = cfg.updrafts.map((u) => ({ ...u }));
    clouds = cfg.clouds.map((c) => ({ ...c, y: c.baseY }));
    strikes = [];
    particles = [];
    floatTexts = [];

    pickupTimer = cfg.pickupInterval;
    stormTimer = cfg.lightning ? cfg.lightning.interval * 0.7 : Infinity;
    gustTimer = cfg.gusts ? cfg.gusts.interval * 0.85 : Infinity;
    gustActive = 0;
    gustDir = 1;
    hitFlash = 0;
    toastLife = 0;
    resetPlayer();
    message = cfg.introStory;
  };

  const reset = (newSeed = 1, options = {}) => {
    baseSeed = newSeed;
    rng = createRng(newSeed);
    score = 0;
    lives = START_LIVES;
    level = 1;
    elapsed = 0;
    titleT = 0;
    shieldTime = 0;
    rapidTime = 0;
    twinTime = 0;
    x2Time = 0;
    slowTime = 0;
    particles = [];
    floatTexts = [];
    updrafts = [];
    clouds = [];
    strikes = [];
    enemies = [];
    pickups = [];
    toastText = "";
    toastColor = "#ffffff";
    toastLife = 0;
    introTimer = 0;
    clearTimer = 0;
    clearBonus = 0;
    hitFlash = 0;
    invuln = 0;
    flapCooldown = 0;
    diveCooldown = 0;
    flapAnim = 0;
    diveHoldLock = 0;
    player = makePlayer();
    cfg = LEVELS[0];
    phase = "title";
    if (options && options.skipTitle === true) {
      state = "playing";
      startLevel(1);
    } else {
      state = "title";
      message = "Kestrel vs. the Clockwork Aviary";
    }
  };

  const startRun = () => {
    rng = createRng(baseSeed);
    score = 0;
    lives = START_LIVES;
    level = 1;
    elapsed = 0;
    shieldTime = 0;
    rapidTime = 0;
    twinTime = 0;
    x2Time = 0;
    slowTime = 0;
    particles = [];
    floatTexts = [];
    toastLife = 0;
    message = "";
    state = "playing";
    startLevel(1);
  };

  // -- Damage / pickups / scoring ------------------------------------------

  const breakShield = (srcX, srcY) => {
    shieldTime = 0;
    invuln = 1.0;
    hitFlash = 0.25;
    player.diving = false;
    player.diveTimer = 0;
    const away = player.x < srcX ? -1 : 1;
    player.vx = away * 80;
    player.vy = -95;
    spawnFeathers(player.x, player.y, PICKUP_DEFS.shield.colors, 12, 95);
    addFloat(player.x, player.y - 18, "SHIELD BROKEN", "#8fe8ff");
    showToast("FEATHER SHIELD BROKEN", "#8fe8ff");
  };

  const loseLife = () => {
    lives -= 1;
    hitFlash = 0.5;
    spawnFeathers(player.x, player.y, PLAYER_COLORS, 14, 90);
    if (lives <= 0) {
      lives = 0;
      state = "over";
      message = OVER_MESSAGE;
      return true;
    }
    resetRound(1.45);
    return true;
  };

  // Returns true when the player was sent back to spawn (skip other hits).
  const hurtPlayer = (srcX, srcY) => {
    if (invuln > 0) return false;
    if (shieldTime > 0) {
      breakShield(srcX, srcY);
      return false;
    }
    return loseLife();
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
    strikes = [];
    gustActive = 0;
    for (const e of enemies) {
      if (!e.alive) continue;
      e.t = 0;
      e.dir = e.dir0;
      e.x = e.homeX;
      e.hurt = 0;
      if (e.type === "boss") {
        e.y = e.homeY;
        e.swoop = false;
        e.swoopT = 0;
        e.attackTimer = 2.2;
        e.invuln = 0.6;
      } else if (e.type === "bomber") {
        e.y = e.baseY;
        e.swoopState = "none";
        e.swoopT = 0;
        e.bombTimer = 1.8;
      } else {
        e.y = e.center + Math.sin(e.phase) * e.amp;
      }
    }
  };

  const scatterEscorts = (boss) => {
    for (const e of enemies) {
      if (!e.alive || e === boss) continue;
      e.alive = false;
      spawnFeathers(e.x, e.y, e.colors, 12, 95);
      addFloat(e.x, e.y - 12, "SCATTER!", "#ffb86b");
    }
  };

  const killEnemy = (e, fromDive) => {
    if (!e.alive) return;
    e.alive = false;
    const base = ENEMY_SCORE[e.type] || 100;
    const diveBonus = fromDive && e.type !== "boss";
    const pts = Math.round(base * (diveBonus ? 1.5 : 1) * scoreMult());
    score += pts;
    const isBoss = e.type === "boss";
    addFloat(
      e.x,
      e.y - 14,
      isBoss ? `+${pts} TYRANT!` : diveBonus ? `+${pts} DIVE!` : `+${pts}`,
      isBoss ? "#ffb86b" : diveBonus ? "#fff1a8" : "#ffd76b"
    );
    spawnFeathers(e.x, e.y, e.colors, isBoss ? 38 : 18, isBoss ? 150 : 105);
    hitFlash = Math.max(hitFlash, isBoss ? 0.5 : 0.2);

    if (isBoss) {
      showToast("STORM FALCON DOWN!", "#ffb86b");
      scatterEscorts(e);
      spawnPickup(e.x - 14, e.y, "life");
      spawnPickup(e.x + 14, e.y + 6, "shield");
    } else if (rng.chance(cfg.dropChance)) {
      spawnPickup(e.x, e.y, null);
    }
  };

  const damageEnemy = (e, fromDive) => {
    const mult = scoreMult();
    if (e.type === "boss") {
      const dmg = 1 + (twinTime > 0 ? 1 : 0);
      e.hp = Math.max(0, e.hp - dmg);
      e.invuln = 0.55;
      e.hitFlash = 0.25;
      score += 50 * mult;
      spawnFeathers(e.x, e.y, ["#ffd447", "#c9a7ff", "#ffffff"], 8, 80);
      addFloat(e.x, e.y - 24, dmg > 1 ? "TWIN HIT!" : "HIT!", "#fff1a8");
      if (e.hp <= 0) {
        killEnemy(e, false);
      }
      return;
    }
    if (e.type === "vulture") {
      const dmg = (player.diving ? 2 : 1) + (twinTime > 0 ? 1 : 0);
      e.hp -= dmg;
      e.hurt = 0.4;
      if (e.hp <= 0) {
        killEnemy(e, fromDive);
      } else {
        score += 25 * mult;
        spawnFeathers(e.x, e.y, ["#b9ccd8", "#ffd447", "#ffffff"], 10, 80);
        addFloat(e.x, e.y - 14, "ARMOR CRACKED", "#ffe36b");
      }
      return;
    }
    killEnemy(e, fromDive);
  };

  const collectPickup = (p) => {
    const def = PICKUP_DEFS[p.type] || PICKUP_DEFS.shield;
    const mult = scoreMult();
    let msg = def.name;
    if (p.type === "shield") shieldTime = SHIELD_TIME;
    else if (p.type === "rapid") rapidTime = RAPID_TIME;
    else if (p.type === "twin") twinTime = TWIN_TIME;
    else if (p.type === "x2") x2Time = X2_TIME;
    else if (p.type === "slow") slowTime = SLOW_TIME;
    else if (p.type === "life") {
      if (lives < MAX_LIVES) {
        lives += 1;
        msg = "+1 LIFE";
      } else {
        msg = "LIVES FULL";
      }
    }
    const pts = 50 * mult;
    score += pts;
    spawnFeathers(p.x, p.baseY, def.colors, 12, 85);
    addFloat(p.x, p.baseY - 14, `${msg} +${pts}`, def.color);
    showToast(msg, def.color);
  };

  // -- Hazards --------------------------------------------------------------

  const spawnStrike = (x, warn = 0.82) => {
    const themeLightning = cfg.lightning || { warn: 0.82, active: 0.22 };
    strikes.push({
      x: clamp(x, 22, W - 22),
      warn,
      warnMax: warn,
      active: 0,
      activeTime: themeLightning.active,
      seed: rng.next() * 20,
      hit: false,
    });
    if (strikes.length > 8) strikes.shift();
  };

  const startSwoop = (e) => {
    e.swoop = true;
    e.swoopT = 0;
    e.sx = e.x;
    e.sy = e.y;
    e.tx = clamp(player.x, 40, W - 40);
    e.ty = clamp(player.y + 10, 88, FLOOR_Y - 42);
    e.dir = e.tx >= e.x ? 1 : -1;
    spawnFeathers(e.x, e.y, ["#ffd447", "#ff6b4a", "#c9a7ff"], 8, 65);
  };

  // -- Player hit / collision check ----------------------------------------

  const isStrikeFromAbove = (dy) => {
    if (dy > 4 && (player.vy > 15 || player.diving)) return true;
    return dy > 10 && player.vy > -40;
  };

  const hitBoxFor = (e) => {
    if (e.type === "boss") return { dx: 19, dy: 14, dyUp: 5 };
    if (e.type === "vulture") return { dx: 17, dy: 12, dyUp: 4 };
    return { dx: 15, dy: 11, dyUp: 4 };
  };

  // -- Main update ----------------------------------------------------------

  const updateCombat = (input, dt) => {
    elapsed += dt;
    if (invuln > 0) invuln -= dt;
    if (flapCooldown > 0) flapCooldown -= dt;
    if (diveCooldown > 0) diveCooldown -= dt;
    if (flapAnim > 0) flapAnim -= dt;
    if (diveHoldLock > 0) diveHoldLock -= dt;
    if (hitFlash > 0) hitFlash -= dt;
    if (toastLife > 0) toastLife -= dt;

    if (shieldTime > 0) shieldTime = Math.max(0, shieldTime - dt);
    if (rapidTime > 0) rapidTime = Math.max(0, rapidTime - dt);
    if (twinTime > 0) twinTime = Math.max(0, twinTime - dt);
    if (x2Time > 0) x2Time = Math.max(0, x2Time - dt);
    if (slowTime > 0) slowTime = Math.max(0, slowTime - dt);
    const worldDt = dt * (slowTime > 0 ? 0.5 : 1);

    // ---- Storm gust timer ----
    if (cfg.gusts) {
      gustTimer -= worldDt;
      if (gustActive > 0) {
        gustActive -= dt;
      } else if (gustTimer <= 0) {
        gustActive = cfg.gusts.duration;
        gustDir = rng.chance(0.5) ? 1 : -1;
        gustTimer = cfg.gusts.interval;
        showToast(gustDir > 0 ? "STORM GUST >>" : "<< STORM GUST", "#bfe4ff");
      }
    }

    // ---- Storm lightning spawn timer ----
    if (cfg.lightning) {
      stormTimer -= worldDt;
      if (stormTimer <= 0) {
        for (let i = 0; i < cfg.lightning.count; i++) {
          const skew = (rng.next() - 0.5) * 30;
          spawnStrike(player.x + skew, cfg.lightning.warn);
        }
        stormTimer = cfg.lightning.interval * (0.85 + rng.next() * 0.3);
      }
    }

    // ---- Moving storm clouds ----
    for (const c of clouds) {
      c.x += c.vx * worldDt;
      if (c.x < 18) {
        c.x = 18;
        c.vx = Math.abs(c.vx);
      } else if (c.x + c.w > W - 18) {
        c.x = W - 18 - c.w;
        c.vx = -Math.abs(c.vx);
      }
      c.y = c.baseY + Math.sin(elapsed * 1.3 + c.phase) * 3;
    }

    // ---- Updrafts visual/ambient (lift applied during player motion) ----
    // (No state mutation needed here beyond elapsed.)

    // ---- Lightning strikes ----
    let justReset = false;
    for (let i = strikes.length - 1; i >= 0; i--) {
      const s = strikes[i];
      if (s.warn > 0) {
        s.warn -= worldDt;
        if (s.warn <= 0) {
          s.active = s.activeTime;
          hitFlash = Math.max(hitFlash, 0.18);
        }
        continue;
      }
      if (s.active > 0) {
        s.active -= worldDt;
        if (!s.hit && Math.abs(player.x - s.x) < 10 && player.y > HUD_H - 4 && player.y < FLOOR_Y) {
          s.hit = true;
          if (invuln <= 0) {
            const sentBack = hurtPlayer(s.x, player.y);
            if (state !== "playing") return;
            if (sentBack) {
              justReset = true;
              break;
            }
          }
        }
        if (s.active <= 0) strikes.splice(i, 1);
      } else {
        strikes.splice(i, 1);
      }
    }

    // ---- Cloud collision ----
    if (!justReset && invuln <= 0) {
      for (const c of clouds) {
        if (
          player.x > c.x + 4 &&
          player.x < c.x + c.w - 4 &&
          player.y > c.y + 3 &&
          player.y < c.y + c.h - 3
        ) {
          const sentBack = hurtPlayer(c.x + c.w / 2, c.y + c.h / 2);
          if (state !== "playing") return;
          if (sentBack) {
            justReset = true;
            break;
          }
        }
      }
    }

    // ---- Enemies ----
    for (const e of enemies) {
      if (!e.alive) continue;
      if (e.hurt > 0) e.hurt -= dt;
      if (e.invuln > 0) e.invuln -= dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      if (e.type === "scout" || e.type === "vulture") {
        e.t += worldDt;
        e.x += e.dir * e.speed * worldDt;
        if (e.x < 28) {
          e.x = 28;
          e.dir = 1;
        } else if (e.x > W - 28) {
          e.x = W - 28;
          e.dir = -1;
        }
        e.y = e.center + Math.sin(e.t * e.omega + e.phase) * e.amp;
      } else if (e.type === "bomber") {
        e.t += worldDt;
        if (e.swoopState === "none") {
          e.x += e.dir * e.speed * worldDt;
          if (e.x < 28) {
            e.x = 28;
            e.dir = 1;
          } else if (e.x > W - 28) {
            e.x = W - 28;
            e.dir = -1;
          }
          e.y = e.baseY + Math.sin(e.t * 1.6 + (e.phase || 0)) * (e.amp || 0);
          e.bombTimer -= worldDt;
          if (e.bombTimer <= 0) {
            e.swoopState = "down";
            e.swoopT = 0;
            e.tx = clamp(player.x, 32, W - 32);
            e.ty = clamp(player.y + 18, 100, FLOOR_Y - 34);
            addFloat(e.x, e.y - 16, "DIVE!", "#ff9266");
          }
        } else if (e.swoopState === "down") {
          e.swoopT += worldDt;
          const dx = e.tx - e.x;
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), 90 * worldDt);
          e.y += Math.min(155 * worldDt, Math.max(0, e.ty - e.y));
          if (e.y >= e.ty - 0.5 || e.swoopT > 1.25) e.swoopState = "up";
        } else {
          e.y -= 88 * worldDt;
          e.x += e.dir * e.speed * 0.8 * worldDt;
          if (e.x < 28) {
            e.x = 28;
            e.dir = 1;
          } else if (e.x > W - 28) {
            e.x = W - 28;
            e.dir = -1;
          }
          if (e.y <= e.baseY) {
            e.y = e.baseY;
            e.swoopState = "none";
            e.bombTimer = 2.3 + rng.next() * 1.4;
          }
        }
      } else if (e.type === "boss") {
        e.t += worldDt;
        const third = e.maxHp / 3;
        const newPhase = e.hp > e.maxHp - third ? 1 : e.hp > third ? 2 : 3;
        if (newPhase !== e.phaseNum) {
          e.phaseNum = newPhase;
          e.attackTimer = Math.min(e.attackTimer, 0.9);
          spawnFeathers(e.x, e.y, ["#ffd447", "#ff6b4a", "#c9a7ff"], 16, 100);
          addFloat(e.x, e.y - 24, newPhase === 2 ? "ROOST STIRS!" : "ECLIPSE FURY!", "#ffb86b");
          if (e.escortsSpawned < 2) makeEscort(e);
        }
        if (!e.swoop) {
          const speed = 32 + e.phaseNum * 11;
          e.x += e.dir * speed * worldDt;
          if (e.x < 70) {
            e.x = 70;
            e.dir = 1;
          } else if (e.x > W - 70) {
            e.x = W - 70;
            e.dir = -1;
          }
          e.y =
            e.homeY +
            Math.sin(e.t * 1.7) * (12 + e.phaseNum * 3) +
            (e.phaseNum === 3 ? Math.sin(e.t * 3.1) * 4 : 0);
          e.attackTimer -= worldDt;
          if (e.attackTimer <= 0) {
            if (e.phaseNum === 1) {
              const skew = (rng.next() - 0.5) * 26;
              spawnStrike(player.x + skew, 0.8);
              e.attackTimer = 4.2;
            } else if (e.phaseNum === 2) {
              if (rng.chance(0.5)) {
                startSwoop(e);
              } else {
                const skew = (rng.next() - 0.5) * 32;
                spawnStrike(player.x + skew, 0.78);
                e.attackTimer = 3.2;
              }
            } else {
              if (rng.chance(0.45)) {
                startSwoop(e);
              } else {
                spawnStrike(player.x, 0.72);
                spawnStrike(clamp(player.x + (rng.chance(0.5) ? 40 : -40), 24, W - 24), 0.9);
                e.attackTimer = 2.6;
              }
            }
          }
        } else {
          e.swoopT += worldDt;
          if (e.swoopT < 0.7) {
            const k = smooth(e.swoopT / 0.7);
            e.x = lerp(e.sx, e.tx, k);
            e.y = lerp(e.sy, e.ty, k);
          } else if (e.swoopT < 1.0) {
            e.x = e.tx;
            e.y = e.ty;
          } else if (e.swoopT < 1.9) {
            const k = smooth((e.swoopT - 1.0) / 0.9);
            e.x = lerp(e.tx, e.homeX, k);
            e.y = lerp(e.ty, e.homeY + Math.sin(e.t * 1.7) * 10, k);
          } else {
            e.swoop = false;
            e.attackTimer = e.phaseNum === 3 ? 2.2 : e.phaseNum === 2 ? 2.9 : 3.6;
          }
        }
      }
    }

    // ---- Player input & motion ----
    const ax = readAxisX(input);
    if (ax > 0) player.facing = 1;
    else if (ax < 0) player.facing = -1;

    const maxVx = rapidTime > 0 ? MAX_VX_RAPID : MAX_VX;
    if (ax !== 0) {
      player.vx += (ax * maxVx - player.vx) * Math.min(1, dt * 8);
    } else {
      player.vx -= player.vx * Math.min(1, dt * 2.6);
    }

    // Storm gust push.
    if (gustActive > 0 && cfg.gusts) {
      player.vx += gustDir * cfg.gusts.strength * dt;
      player.vx = clamp(player.vx, -178, 178);
    }

    // A: flap (tap or hold with cooldown). Rapid Flap halves cooldown, lifts more.
    const wantFlap = isHit(input, A) || (isDown(input, A) && diveHoldLock <= 0);
    const cooldown = rapidTime > 0 ? FLAP_COOLDOWN * 0.5 : FLAP_COOLDOWN;
    const flapPower = rapidTime > 0 ? FLAP_VY_RAPID : FLAP_VY;
    if (wantFlap && flapCooldown <= 0) {
      player.vy = Math.min(player.vy, flapPower);
      flapCooldown = cooldown;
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
        color: rapidTime > 0 ? "#ffd76b" : rng.chance(0.5) ? "#bfe4ff" : "#f7f3e3",
        size: rng.int(1, 2),
        grav: 42,
      });
    }

    // B: dive strike (edge-triggered burst with cooldown).
    if (isHit(input, B) && diveCooldown <= 0 && !player.diving) {
      player.vy = DIVE_VY;
      player.diving = true;
      player.diveTimer = DIVE_TIME;
      diveCooldown = twinTime > 0 ? DIVE_COOLDOWN * 0.78 : DIVE_COOLDOWN;
      diveHoldLock = DIVE_TIME;
      player.vx = Math.max(
        -MAX_VX_RAPID - 12,
        Math.min(MAX_VX_RAPID + 12, player.vx + player.facing * DIVE_BOOST)
      );
      flapAnim = 0;
      spawnFeathers(
        player.x,
        player.y - 4,
        twinTime > 0 ? ["#ff9bd2", "#ffe3f4", "#ffd76b"] : ["#ffd76b", "#fff1a8", "#bfe4ff"],
        twinTime > 0 ? 6 : 3,
        38
      );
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

    // Updraft lift.
    for (const u of updrafts) {
      if (player.x >= u.x && player.x <= u.x + u.w && player.y >= u.top && player.y <= u.bottom + 6) {
        const scale = player.diving ? 0.35 : 1;
        player.vy = Math.max(-195, player.vy - u.lift * scale * dt);
      }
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

    // Floor: spike bank below FLOOR_Y.
    if (player.y + PLAYER_HH >= FLOOR_Y) {
      player.y = FLOOR_Y - PLAYER_HH;
      if (invuln <= 0) {
        loseLife();
        if (state !== "playing") return;
        justReset = true;
      } else if (player.vy > 0) {
        player.vy = -105;
        player.diving = false;
        player.diveTimer = 0;
      }
    }

    // ---- Rival collisions ----
    if (!justReset && invuln <= 0) {
      for (const e of enemies) {
        if (!e.alive) continue;
        if (e.hurt > 0 || e.invuln > 0) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y; // positive => rival is below player
        const hb = hitBoxFor(e);
        if (Math.abs(dx) >= hb.dx || Math.abs(dy) >= hb.dy) continue;
        if (dy > hb.dyUp && isStrikeFromAbove(dy)) {
          damageEnemy(e, player.diving);
          if (state !== "playing") return;
          player.vy = -122;
          player.diving = false;
          player.diveTimer = 0;
          invuln = Math.max(invuln, 0.35);
          flapAnim = 0.12;
        } else {
          const sentBack = hurtPlayer(e.x, e.y);
          if (state !== "playing") return;
          if (sentBack) {
            justReset = true;
            break;
          }
          invuln = Math.max(invuln, 0.35);
        }
      }
    }

    // ---- Pickups ----
    pickupTimer -= dt;
    if (pickupTimer <= 0 && pickups.length < 3) {
      spawnPickup(42 + rng.next() * (W - 84), 64 + rng.next() * 108, null);
      pickupTimer = cfg.pickupInterval * (0.82 + rng.next() * 0.36);
    }
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      const py = p.baseY + Math.sin(elapsed * 3 + p.phase) * 3;
      if (Math.abs(player.x - p.x) < 14 && Math.abs(player.y - py) < 14) {
        collectPickup(p);
        pickups.splice(i, 1);
      }
    }

    // ---- Particles & floating text ----
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.grav ?? 42) * dt;
      p.vx -= p.vx * Math.min(1, dt * 1.1);
    }
    particles = particles.filter((p) => p.life > 0);

    for (const f of floatTexts) {
      f.life -= dt;
      f.y -= 15 * dt;
    }
    floatTexts = floatTexts.filter((f) => f.life > 0);

    // ---- Level clear check ----
    if (aliveCount() === 0 && phase === "combat") {
      phase = "clear";
      clearTimer = 1.7;
      clearBonus = 150 + level * 100 + lives * 50;
      score += clearBonus;
      message = `${cfg.name} cleared!`;
      showToast(`SKY CLEARED +${clearBonus}`, cfg.accent);
      for (let i = 0; i < 16; i++) {
        particles.push({
          x: 40 + rng.next() * (W - 80),
          y: 40 + rng.next() * 80,
          vx: (rng.next() - 0.5) * 50,
          vy: 20 + rng.next() * 40,
          life: 0.6 + rng.next() * 0.6,
          maxLife: 1.2,
          color: rng.pick([cfg.accent, "#fff1d0", "#f7f3e3", "#bfe4ff"]),
          size: rng.int(1, 3),
          grav: 24,
        });
      }
    }
  };

  // -- Update ---------------------------------------------------------------

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number.isFinite(dtRaw) ? dtRaw : 1 / 60, 0), 0.05);

    if (state === "title") {
      titleT += dt;
      return;
    }
    if (state !== "playing") return;

    if (phase === "intro") {
      titleT += dt;
      introTimer -= dt;
      if (introTimer <= 0) {
        phase = "combat";
        message = "";
      }
      return;
    }

    if (phase === "clear") {
      clearTimer -= dt;
      for (const p of particles) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += (p.grav ?? 42) * dt;
        p.vx -= p.vx * Math.min(1, dt * 1.1);
      }
      particles = particles.filter((p) => p.life > 0);
      if (clearTimer <= 0) {
        if (level < TOTAL_LEVELS) {
          startLevel(level + 1);
        } else {
          state = "won";
          message = ENDING_MESSAGE;
        }
      }
      return;
    }

    if (phase === "combat") {
      updateCombat(input, dt);
    }
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  const drawSkyBackground = (ctx, theme) => {
    const bands = theme.skyBands;
    const bh = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) {
      rect(ctx, 0, i * bh, W, bh + 1, bands[i]);
    }

    if (theme.weather === "sun") {
      // Warm sun with soft rings and slow rays.
      drawDisc(ctx, 256, 56, 28, "rgba(255,236,176,0.20)");
      drawDisc(ctx, 256, 56, 22, "#ffe6a8");
      drawDisc(ctx, 256, 56, 16, "#fff6d8");
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + elapsed * 0.06;
        const sx = 256 + Math.cos(ang) * 33;
        const sy = 56 + Math.sin(ang) * 33;
        rect(ctx, sx - 2, sy - 1, 4, 2, "rgba(255,240,190,0.45)");
      }
      for (let i = 0; i < 3; i++) {
        const w = 66 - i * 10;
        const x = mod(i * 137 + 30 - elapsed * (6 + i * 4), W + 140) - 60;
        const y = 54 + i * 30;
        drawCloudPuff(ctx, x, y, w, 18, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
      for (let i = 0; i < 4; i++) {
        const wx = mod(i * 97 + elapsed * (22 + i * 5), W + 80) - 40;
        const wy = 48 + i * 34;
        rect(ctx, wx, wy, 26 + (i % 3) * 8, 1, "rgba(255,250,230,0.10)");
      }
    } else if (theme.weather === "storm") {
      // Storm ceiling + slanting rain.
      const flash = Math.pow(Math.max(0, Math.sin(elapsed * 0.7 + 0.4)), 26);
      if (flash > 0.02) rect(ctx, 0, 0, W, H, `rgba(190,230,255,${(0.08 * flash).toFixed(3)})`);
      for (let i = 0; i < 5; i++) {
        const cx = mod(i * 92 + elapsed * (3 + i * 2), W + 120) - 60;
        drawCloudPuff(ctx, cx, HUD_H + 2 + (i % 2) * 10, 86, 24, "#3c4f7c", "#26355a", "#5a73a6");
      }
      for (let i = 0; i < 46; i++) {
        const sp = 170 + (i % 5) * 28;
        const yy = HUD_H + mod(i * 53 + elapsed * sp, H - HUD_H + 20);
        const xx = mod(i * 89 - elapsed * 60 - yy * 0.25, W + 30) - 15;
        rect(ctx, xx, yy, 1, 6, i % 3 === 0 ? "rgba(180,230,255,0.34)" : "rgba(150,190,255,0.20)");
        rect(ctx, xx + 1, yy + 3, 1, 3, "rgba(190,230,255,0.16)");
      }
      for (let i = 0; i < 2; i++) {
        const w = 80 - i * 14;
        const x = mod(i * 163 + elapsed * (12 + i * 5), W + 120) - 60;
        drawCloudPuff(ctx, x, 84 + i * 32, w, 20, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
    } else {
      // Eclipse night: stars + dark eclipse ring.
      for (let i = 0; i < 48; i++) {
        const sx = (i * 73 + 17) % W;
        const sy = HUD_H + 2 + ((i * 37 + 5) % 120);
        const tw = Math.floor(elapsed * 2 + i * 0.6) % 5 === 0;
        rect(
          ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1,
          i % 5 === 0 ? "#ffcf9a" : tw ? "#f2ecff" : "#8f8ec4"
        );
      }
      drawDisc(ctx, 254, 58, 30, "rgba(255,184,107,0.14)");
      drawDisc(ctx, 254, 58, 24, "rgba(255,200,130,0.24)");
      drawDisc(ctx, 254, 58, 20, "#ffcf7a");
      drawDisc(ctx, 255, 59, 17, "#0c0818");
      rect(ctx, 238, 41, 3, 3, "#fff6d8");
      rect(ctx, 236, 43, 2, 2, "#ffcf7a");
      for (let i = 0; i < 3; i++) {
        const w = 64 - i * 8;
        const x = mod(i * 149 + 20 - elapsed * (4 + i * 3), W + 140) - 60;
        drawCloudPuff(ctx, x, 96 + i * 28, w, 16, "#2c2150", "#1c1438", "#47346f");
      }
      for (let i = 0; i < 3; i++) {
        const wx = mod(i * 113 + elapsed * (14 + i * 4), W + 80) - 40;
        const wy = 50 + i * 36;
        rect(ctx, wx, wy, 22 + (i % 2) * 10, 1, "rgba(201,167,255,0.12)");
      }
    }

    // ---- Level-specific backdrop silhouettes ----
    if (theme.kind === "cliffs") {
      const drawMesa = (cx, w, h, topW, color, cap) => {
        const base = FLOOR_Y;
        rect(ctx, cx - topW / 2, base - h, topW, 4, cap);
        rect(ctx, cx - topW / 2 - 4, base - h + 4, topW + 8, 6, color);
        rect(ctx, cx - w / 2, base - h + 10, w, h - 10, color);
        rect(ctx, cx - w / 2, base - h + 10, w, 2, theme.peakShade);
        for (let k = 0; k < 4; k++) {
          const lx = cx - w / 2 + 8 + k * ((w - 16) / 4);
          rect(ctx, lx, base - h + 18, 3, h - 26, theme.peakShade);
        }
        rect(ctx, cx - w / 2 - 2, base - h + 14, 6, h - 20, color);
        rect(ctx, cx + w / 2 - 4, base - h + 16, 6, h - 22, color);
      };
      drawMesa(46, 82, 44, 38, theme.peakColors[2], theme.peakColors[3]);
      drawMesa(144, 108, 62, 54, theme.peakColors[1], theme.peakColors[0]);
      drawMesa(258, 94, 48, 46, theme.peakColors[3], theme.peakColors[1]);
      drawMesa(200, 70, 30, 34, theme.peakColors[2], theme.peakColors[0]);
    } else if (theme.kind === "spires") {
      const cols = theme.peakColors;
      drawTriangle(ctx, 34, FLOOR_Y, 62, 44, cols[0]);
      drawTriangle(ctx, 92, FLOOR_Y, 88, 52, cols[1]);
      drawTriangle(ctx, 158, FLOOR_Y, 54, 46, cols[3]);
      drawTriangle(ctx, 222, FLOOR_Y, 78, 48, cols[0]);
      drawTriangle(ctx, 292, FLOOR_Y, 66, 46, cols[2]);
      // Storm spire tower with a beacon.
      rect(ctx, 104, FLOOR_Y - 104, 18, 104, cols[3]);
      rect(ctx, 108, FLOOR_Y - 118, 10, 16, cols[1]);
      rect(ctx, 112, FLOOR_Y - 130, 2, 14, theme.accent);
      drawTriangle(ctx, 113, FLOOR_Y - 118, 12, 12, cols[1]);
      const beacon = Math.floor(elapsed * 3) % 2 === 0;
      rect(ctx, 110, FLOOR_Y - 102, 6, 3, beacon ? theme.accent : "#3c6280");
      for (let k = 0; k < 4; k++) {
        rect(ctx, 108, FLOOR_Y - 84 + k * 18, 4, 5, "rgba(127,231,255,0.35)");
      }
    } else {
      // Eclipse Roost: giant clockwork gear rising behind obsidian spires.
      const gx = 160;
      const gy = FLOOR_Y - 36;
      drawDisc(ctx, gx, gy, 46, theme.peakColors[0]);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + elapsed * 0.03;
        const tx = gx + Math.cos(ang) * 48;
        const ty = gy + Math.sin(ang) * 48;
        rect(ctx, tx - 4, ty - 4, 8, 8, theme.peakColors[0]);
      }
      drawDisc(ctx, gx, gy, 33, theme.skyBands[4]);
      drawDisc(ctx, gx, gy, 22, theme.peakColors[1]);
      drawDisc(ctx, gx, gy, 9, "#0a0716");
      drawTriangle(ctx, 38, FLOOR_Y, 66, 42, theme.peakColors[1]);
      drawTriangle(ctx, 90, FLOOR_Y, 48, 40, theme.peakColors[2]);
      drawTriangle(ctx, 236, FLOOR_Y, 72, 44, theme.peakColors[2]);
      drawTriangle(ctx, 288, FLOOR_Y, 54, 44, theme.peakColors[1]);
      // Roost spires with amber slit windows.
      rect(ctx, 150, FLOOR_Y - 58, 20, 58, theme.peakColors[3]);
      drawTriangle(ctx, 160, FLOOR_Y - 58, 22, 16, theme.peakColors[3]);
      rect(ctx, 157, FLOOR_Y - 46, 3, 8, "rgba(255,184,107,0.55)");
      rect(ctx, 162, FLOOR_Y - 46, 3, 8, "rgba(255,184,107,0.4)");
    }
  };

  const drawDangerFloor = (ctx, theme) => {
    rect(ctx, 0, FLOOR_Y, W, H - FLOOR_Y, theme.floorDark);
    for (let k = 0; k < 10; k++) {
      const cx = 16 + k * 32 + (k % 2 === 0 ? 0 : 4);
      const col = k % 2 === 0 ? theme.spikeA : theme.spikeB;
      for (let dy = 0; dy < 13; dy++) {
        const hw = Math.round((dy / 12) * 16) + 1;
        rect(ctx, cx - hw, FLOOR_Y + dy, hw * 2, 1, col);
      }
      rect(ctx, cx - 1, FLOOR_Y, 3, 2, theme.accent);
      rect(ctx, cx - 4, FLOOR_Y + 5, 3, 1, theme.cloudHighlight);
    }
    rect(ctx, 0, FLOOR_Y + 13, W, H - FLOOR_Y - 13, theme.floorDark);
    for (let i = 0; i < 9; i++) {
      const mx = mod(i * 47 + Math.floor(elapsed * 14), W + 30) - 15;
      rect(ctx, mx, FLOOR_Y + 15 + (i % 3) * 2, 18, 2, theme.floorMain);
      rect(ctx, mx + 5, FLOOR_Y + 14 + (i % 3) * 2, 8, 1, theme.spikeA);
    }
  };

  const drawUpdrafts = (ctx, theme) => {
    for (const u of updrafts) {
      const top = Math.max(u.top, HUD_H);
      const h = u.bottom - top;
      rect(ctx, u.x, top, u.w, h, theme.updraftTint);
      rect(ctx, u.x, top, 1, h, theme.updraftEdge);
      rect(ctx, u.x + u.w - 1, top, 1, h, theme.updraftEdge);
      for (let i = 0; i < 7; i++) {
        const yy = u.bottom - mod(elapsed * 64 + i * (h / 7) + u.x, h);
        if (yy < top) continue;
        const xx = u.x + 5 + ((i * 13 + u.x) % Math.max(1, u.w - 12));
        const ww = 5 + (i % 3) * 3;
        rect(ctx, xx, yy, ww, 1, theme.updraftStreak);
        rect(ctx, xx + 2, yy - 2, Math.max(2, ww - 4), 1, theme.updraftStreak);
      }
      rect(ctx, u.x + Math.floor(u.w / 2) - 4, top - 2, 8, 1, theme.accent);
      rect(ctx, u.x + Math.floor(u.w / 2) - 2, top - 4, 4, 2, theme.accent);
    }
  };

  const drawHazardClouds = (ctx, theme) => {
    for (const c of clouds) {
      const x = c.x;
      const y = c.y;
      rect(ctx, x + 3, y + 2, c.w - 6, c.h - 4, theme.cloudDark);
      rect(ctx, x, y + Math.floor(c.h * 0.4), c.w, Math.floor(c.h * 0.5), theme.cloudDark);
      rect(ctx, x + 5, y + 3, c.w - 12, Math.max(4, Math.floor(c.h * 0.44)), theme.cloudColor);
      rect(ctx, x + Math.floor(c.w * 0.2), y + 1, Math.floor(c.w * 0.32), Math.floor(c.h * 0.55), theme.cloudColor);
      rect(ctx, x + Math.floor(c.w * 0.48), y - 1, Math.floor(c.w * 0.28), Math.floor(c.h * 0.58), theme.cloudColor);
      rect(ctx, x + Math.floor(c.w * 0.24), y + 2, Math.floor(c.w * 0.2), 2, theme.cloudHighlight);
      const blink = Math.floor(elapsed * 5 + c.phase) % 4 === 0;
      rect(
        ctx,
        x + Math.floor(c.w / 2) - 2,
        y + Math.floor(c.h * 0.42),
        4,
        blink ? 1 : 3,
        theme.accent
      );
      // Danger humps under cloud hint at the live collision box.
      rect(ctx, x + 8, y + c.h - 2, c.w - 16, 1, theme.cloudHighlight);
    }
  };

  const drawStrikes = (ctx, theme) => {
    for (const s of strikes) {
      if (s.warn > 0) {
        const topY = HUD_H + 2;
        rect(ctx, s.x - 11, topY + 2, 22, 6, theme.cloudDark);
        rect(ctx, s.x - 6, topY, 12, 4, theme.cloudColor);
        const blink = Math.floor(elapsed * 18) % 2 === 0;
        rect(ctx, s.x - 1, topY + 10, 2, FLOOR_Y - topY - 12, blink ? theme.warnColor : "rgba(255,235,140,0.22)");
        const pulse = 4 + Math.floor((s.warn * 18) % 4);
        rect(ctx, s.x - pulse, FLOOR_Y - 2, pulse * 2, 2, theme.warnColor);
        text(ctx, "!", s.x, topY + 16, { color: theme.warnColor, size: 10, align: "center" });
      } else if (s.active > 0) {
        const topY = HUD_H + 2;
        const flicker = 0.6 + 0.4 * Math.sin(elapsed * 60);
        rect(ctx, s.x - 14, topY, 28, 4, theme.accent);
        rect(ctx, s.x - 8, topY + 4, 16, 3, "#fff1a8");
        let xx = s.x;
        for (let y = topY + 6; y < FLOOR_Y; y += 6) {
          const w = 4 + (Math.floor(y / 6) % 2) * 2;
          rect(ctx, xx - w, y, w * 2, 7, theme.boltGlow);
          rect(ctx, xx - 1, y, 2, 7, "#fffbe8");
          xx = clamp(xx + Math.sin(y * 0.23 + s.seed) * 6, s.x - 10, s.x + 10);
        }
        rect(ctx, s.x - 13, FLOOR_Y - 4, 26, 4, "#fff1a8");
        rect(ctx, s.x - 18, FLOOR_Y - 2, 36, 2, flicker > 0.6 ? theme.accent : "#fffbe8");
      }
    }
  };

  const drawPickups = (ctx) => {
    for (const p of pickups) {
      const py = p.baseY + Math.sin(elapsed * 3 + p.phase) * 3;
      const def = PICKUP_DEFS[p.type] || PICKUP_DEFS.shield;
      const r = 9 + (Math.floor(elapsed * 5 + p.phase) % 2);
      // Halo cross.
      rect(ctx, p.x - r, py - 1, r * 2, 2, def.halo);
      rect(ctx, p.x - 1, py - r, 2, r * 2, def.halo);
      // Orb.
      drawDisc(ctx, p.x, py, 8, def.dark);
      drawDisc(ctx, p.x, py, 7, def.color);
      drawDisc(ctx, p.x, py, 4, "#fff9ec");
      text(ctx, def.glyph, p.x, py - 4, { color: "#181a2e", size: 8, align: "center" });
      // Orbiting sparkles.
      const ang = elapsed * 4 + p.phase;
      rect(ctx, p.x + Math.cos(ang) * 11 - 1, py + Math.sin(ang) * 8 - 1, 2, 2, "#fff9ec");
      rect(ctx, p.x - Math.cos(ang) * 11 - 1, py - Math.sin(ang) * 8 - 1, 1, 1, def.color);
    }
  };

  const drawEnemies = (ctx, theme) => {
    for (const e of enemies) {
      if (!e.alive) continue;
      const shadowY = Math.min(FLOOR_Y - 3, e.y + 22);
      if (e.type === "scout") {
        const frame = Math.floor(e.t * 10 + (e.phase || 0)) % 2 === 0 ? SPR_LANCER_A : SPR_LANCER_B;
        const px = Math.round(e.x) - 13;
        const py = Math.round(e.y) - 10;
        rect(ctx, e.x - 5, shadowY, 10, 2, theme.shadow);
        drawSprite(ctx, frame, e.palette, px, py, 2, e.dir < 0);
        const eyeX = e.dir < 0 ? px + 8 : px + 16;
        rect(ctx, eyeX, py + 9 + (Math.floor(e.t * 4) % 2), 2, 2, "#fff1a8");
      } else if (e.type === "vulture") {
        const px = Math.round(e.x) - 14;
        const py = Math.round(e.y) - 10;
        rect(ctx, e.x - 7, shadowY, 14, 2, theme.shadow);
        const pal = e.hurt > 0 && Math.floor(e.hurt * 24) % 2 === 0 ? PAL_VULTURE_HURT : e.palette;
        drawSprite(ctx, SPR_VULTURE, pal, px, py, 2, e.dir < 0);
        if (e.hp > 1) {
          // Remaining armor bubble.
          const pulse = Math.floor(elapsed * 6) % 2;
          const c = pulse ? "#ffe36b" : "#8fb4ff";
          rect(ctx, px + 4, py - 5, 20, 1, c);
          rect(ctx, px + 4, py + 24, 20, 1, c);
          rect(ctx, px - 4, py + 6, 1, 10, c);
          rect(ctx, px + 27, py + 6, 1, 10, c);
          rect(ctx, px, py - 3, 3, 1, c);
          rect(ctx, px + 25, py - 3, 3, 1, c);
          rect(ctx, px, py + 22, 3, 1, c);
          rect(ctx, px + 25, py + 22, 3, 1, c);
        }
      } else if (e.type === "bomber") {
        const px = Math.round(e.x) - 14;
        const py = Math.round(e.y) - 10;
        rect(ctx, e.x - 7, shadowY, 14, 2, theme.shadow);
        const pal = e.hurt > 0 && Math.floor(e.hurt * 24) % 2 === 0 ? PAL_BOMBER_HURT : e.palette;
        drawSprite(ctx, SPR_BOMBER, pal, px, py, 2, e.dir < 0);
        // Engine flame while swooping.
        if (e.swoopState === "down") {
          const fl = 4 + (Math.floor(elapsed * 20) % 4);
          rect(ctx, e.x - 2, py + 20, 4, fl, "#ffd447");
          rect(ctx, e.x - 1, py + 20 + fl, 2, 3, "#ff6b4a");
        }
        // Telegraph marker.
        const telegraph = e.swoopState !== "none" || (e.bombTimer !== undefined && e.bombTimer < 0.55);
        if (telegraph && Math.floor(elapsed * 14) % 2 === 0) {
          rect(ctx, e.x - 5, py - 14, 10, 8, "rgba(20,10,20,0.65)");
          text(ctx, "!", e.x, py - 12, { color: "#ff9266", size: 9, align: "center" });
        }
      } else if (e.type === "boss") {
        const px = Math.round(e.x) - 16;
        const py = Math.round(e.y) - 12;
        const frame = Math.floor(e.t * 5 + (e.swoop ? 3 : 0)) % 2 === 0 ? SPR_BOSS_A : SPR_BOSS_B;
        const hurtFlash = e.hitFlash > 0 && Math.floor(e.hitFlash * 24) % 2 === 0;
        const pal = hurtFlash ? PAL_BOSS_HURT : e.palette;
        rect(ctx, e.x - 13, Math.min(FLOOR_Y - 4, e.y + 26), 26, 3, theme.shadow);
        if (e.phaseNum === 3 && !hurtFlash) {
          const pulse = Math.floor(elapsed * 8) % 2;
          rect(ctx, px - 4 - pulse, py + 6, 2, 12, "rgba(255,107,74,0.5)");
          rect(ctx, px + 34 + pulse, py + 6, 2, 12, "rgba(255,107,74,0.5)");
        }
        if (e.swoop) {
          for (let i = 0; i < 3; i++) {
            rect(ctx, px + 8 + i * 8, py - 10 - i * 2, 2, 12, "rgba(255,184,107,0.45)");
          }
        }
        drawSprite(ctx, frame, pal, px, py, 2, e.dir < 0);
        // Glowing eyes.
        if (!hurtFlash) {
          rect(ctx, px + 13, py + 15, 4, 3, "#ff6b4a");
          rect(ctx, px + 14, py + 16, 2, 1, "#fff1a8");
        }
        // Boss HP bar above sprite.
        const bw = 38;
        const bx = Math.round(e.x) - bw / 2;
        const by = Math.max(HUD_H + 2, py - 9);
        rect(ctx, bx - 1, by - 1, bw + 2, 6, "rgba(8,6,20,0.75)");
        rect(ctx, bx, by, bw, 4, "#2a1c44");
        const frac = Math.max(0, e.hp / e.maxHp);
        const barCol = e.phaseNum === 3 ? "#ff6b4a" : e.phaseNum === 2 ? "#ffb86b" : "#ffd447";
        rect(ctx, bx, by, Math.round(bw * frac), 4, barCol);
        rect(ctx, bx, by, Math.round(bw * frac), 1, "#fff1d0");
        // Phase pips.
        text(ctx, `PH ${e.phaseNum}`, e.x, by - 10, { color: "#ffb86b", size: 7, align: "center" });
      }
    }
  };

  const drawPlayer = (ctx, theme) => {
    const blink = invuln > 0 && Math.floor(invuln * 20) % 2 === 0;
    const px = Math.round(player.x) - 13;
    const py = Math.round(player.y) - 10;

    if (!blink) {
      if (rapidTime > 0) {
        const dir = player.facing < 0 ? 1 : -1;
        for (let i = 0; i < 3; i++) {
          const tx = player.x + dir * (12 + i * 5);
          const ty = player.y - 4 + i * 4;
          rect(ctx, tx - 3, ty, 6, 1, "rgba(255,215,107,0.55)");
        }
      }
      if (player.diving) {
        for (let i = 0; i < 3; i++) {
          const sx = px + 4 + i * 8;
          rect(ctx, sx, py - 12 - i * 3, 2, 9, "rgba(255,241,168,0.45)");
          rect(ctx, sx, py - 20 - i * 2, 1, 5, "rgba(191,228,255,0.35)");
        }
      }
      const frame = flapAnim > 0 ? SPR_LANCER_B : SPR_LANCER_A;
      drawSprite(ctx, frame, PAL_PLAYER, px, py, 2, player.facing < 0);
      // Sun crest glint.
      rect(ctx, px + 12, py + 2, 2, 2, Math.floor(elapsed * 6) % 2 === 0 ? "#fff1a8" : "#ffd76b");
      // Twin lance accents.
      if (twinTime > 0) {
        const lx = player.x + player.facing * 12;
        rect(ctx, lx - 4, player.y - 4, 10, 1, "#ff9bd2");
        rect(ctx, lx - 4, player.y + 3, 10, 1, "#ff9bd2");
        rect(ctx, lx + 4, player.y - 4, 2, 2, "#ffe3f4");
        rect(ctx, lx + 4, player.y + 2, 2, 2, "#ffe3f4");
      }
    }

    // Feather Shield bubble.
    if (shieldTime > 0) {
      const pulse = Math.floor(elapsed * 6) % 2;
      const col = shieldTime < 2 && pulse === 0 ? "rgba(143,232,255,0.35)" : "#8fe8ff";
      const r = 17 + pulse;
      // Octagonal-ish ring segments.
      rect(ctx, player.x - r + 5, player.y - r, r * 2 - 10, 1, col);
      rect(ctx, player.x - r + 5, player.y + r, r * 2 - 10, 1, col);
      rect(ctx, player.x - r, player.y - r + 5, 1, r * 2 - 10, col);
      rect(ctx, player.x + r, player.y - r + 5, 1, r * 2 - 10, col);
      rect(ctx, player.x - r + 2, player.y - r + 2, 3, 1, col);
      rect(ctx, player.x + r - 5, player.y - r + 2, 3, 1, col);
      rect(ctx, player.x - r + 2, player.y + r - 3, 3, 1, col);
      rect(ctx, player.x + r - 5, player.y + r - 3, 3, 1, col);
      const ang = elapsed * 3;
      rect(ctx, player.x + Math.cos(ang) * r - 1, player.y + Math.sin(ang) * r - 1, 2, 2, "#e8fbff");
    }
  };

  const drawHud = (ctx) => {
    const theme = cfg;
    rect(ctx, 0, 0, W, HUD_H, theme.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, theme.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, theme.accent);

    // Row 1: level name + score.
    text(ctx, `L${level}/${TOTAL_LEVELS} ${theme.name}`, 5, 4, {
      color: theme.accent,
      size: 7,
      align: "left",
    });
    const multText = x2Time > 0 ? ` x2` : "";
    text(ctx, `SCORE ${score}${multText}`, W - 5, 3, {
      color: x2Time > 0 ? "#b6f36b" : "#fff1d0",
      size: 8,
      align: "right",
    });

    // Row 2: status + lives.
    const boss = bossOf();
    if (boss) {
      text(ctx, `ROOST ${boss.hp}/${boss.maxHp}`, 5, 13, { color: "#ffb86b", size: 7, align: "left" });
      const bw = 86;
      const bx = 105;
      rect(ctx, bx - 1, 13, bw + 2, 7, "#1a1030");
      rect(ctx, bx, 14, bw, 5, "#2a1c44");
      const frac = Math.max(0, boss.hp / boss.maxHp);
      const col = boss.phaseNum === 3 ? "#ff6b4a" : boss.phaseNum === 2 ? "#ffb86b" : "#ffd447";
      rect(ctx, bx, 14, Math.round(bw * frac), 5, col);
      rect(ctx, bx, 14, Math.round(bw * frac), 1, "#fff1d0");
    } else {
      const alive = aliveCount();
      text(ctx, `FOES ${alive}`, 5, 13, {
        color: alive > 0 ? "#ffd76b" : "#a5f7ec",
        size: 7,
        align: "left",
      });
    }
    text(ctx, `LIVES ${lives}`, W - 5, 13, {
      color: lives <= 1 ? "#ff9b7a" : "#dbe4ff",
      size: 7,
      align: "right",
    });

    // Active power-up chips below the bar.
    const chips = [];
    if (shieldTime > 0) chips.push([PICKUP_DEFS.shield.color, `SHLD ${Math.ceil(shieldTime)}`]);
    if (rapidTime > 0) chips.push([PICKUP_DEFS.rapid.color, `RAPID ${Math.ceil(rapidTime)}`]);
    if (twinTime > 0) chips.push([PICKUP_DEFS.twin.color, `TWIN ${Math.ceil(twinTime)}`]);
    if (x2Time > 0) chips.push([PICKUP_DEFS.x2.color, `x2 ${Math.ceil(x2Time)}`]);
    if (slowTime > 0) chips.push([PICKUP_DEFS.slow.color, `SLOW ${Math.ceil(slowTime)}`]);
    if (chips.length > 0) {
      let cx = 5;
      rect(ctx, 0, HUD_H, W, 11, "rgba(8,10,24,0.36)");
      for (const chip of chips) {
        rect(ctx, cx, HUD_H + 4, 4, 4, chip[0]);
        text(ctx, chip[1], cx + 6, HUD_H + 2, { color: chip[0], size: 7, align: "left" });
        cx += 8 + chip[1].length * 5;
      }
    }

    // Storm gust indicator.
    if (gustActive > 0) {
      const gx = gustDir > 0 ? W - 6 : 6;
      text(ctx, gustDir > 0 ? "GUST >>>" : "<<< GUST", gx, HUD_H + 15, {
        color: "#bfe4ff",
        size: 7,
        align: gustDir > 0 ? "right" : "left",
      });
    }

    // Toast.
    if (toastLife > 0) {
      const fade = toastLife < 0.25 && Math.floor(toastLife * 20) % 2 === 0;
      if (!fade) {
        const tw = Math.min(W - 20, toastText.length * 6 + 18);
        const tx = Math.round((W - tw) / 2);
        rect(ctx, tx, 50, tw, 15, "rgba(8,10,24,0.82)");
        rect(ctx, tx, 50, tw, 1, toastColor);
        rect(ctx, tx, 64, tw, 1, toastColor);
        text(ctx, toastText, W / 2, 54, { color: toastColor, size: 8, align: "center" });
      }
    }
  };

  const drawPlayfield = (ctx) => {
    const theme = cfg;
    clear(ctx, theme.skyBands[0]);
    drawSkyBackground(ctx, theme);
    drawDangerFloor(ctx, theme);
    drawUpdrafts(ctx, theme);
    drawHazardClouds(ctx, theme);

    // Gust streaks.
    if (gustActive > 0) {
      for (let i = 0; i < 10; i++) {
        const sp = 190 + (i % 4) * 40;
        const yy = 40 + i * 18;
        const xx = mod(i * 61 + gustDir * elapsed * sp, W + 80) - 40;
        rect(ctx, xx, yy, 30 + (i % 3) * 12, 1, "rgba(220,240,255,0.30)");
        rect(ctx, xx + 8, yy + 2, 16, 1, "rgba(220,240,255,0.18)");
      }
    }

    drawPickups(ctx);
    drawEnemies(ctx, theme);
    drawPlayer(ctx, theme);
    drawStrikes(ctx, theme);

    // Particles & floating text.
    for (const p of particles) {
      const s = p.life < 0.12 ? 1 : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), s + 1, s, p.color);
    }
    for (const f of floatTexts) {
      const fadeBlink = f.life < 0.2 && Math.floor(f.life * 24) % 2 === 0;
      if (!fadeBlink) {
        text(ctx, f.text, f.x, f.y, { color: f.color, size: 8, align: "center" });
      }
    }

    // Hit flash frame.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, "#ff8a6b");
      rect(ctx, 0, H - 2, W, 2, "#ff8a6b");
    }

    drawHud(ctx);
  };

  const drawIntroBanner = (ctx) => {
    const theme = cfg;
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(6,8,20,0.55)");
    rect(ctx, 22, 62, W - 44, 118, "rgba(12,16,34,0.94)");
    rect(ctx, 22, 62, W - 44, 2, theme.accent);
    rect(ctx, 22, 178, W - 44, 2, theme.accent);
    rect(ctx, 22, 62, 2, 118, theme.hudLine);
    rect(ctx, W - 24, 62, 2, 118, theme.hudLine);
    text(ctx, `SKY ${level} OF ${TOTAL_LEVELS}`, W / 2, 72, {
      color: theme.accent,
      size: 8,
      align: "center",
    });
    text(ctx, theme.name, W / 2, 86, { color: "#fff4d8", size: 16, align: "center" });
    text(ctx, theme.subtitle, W / 2, 110, { color: theme.accent, size: 8, align: "center" });
    text(ctx, theme.introStory, W / 2, 128, { color: "#dfe7ff", size: 8, align: "center" });
    text(ctx, theme.objective, W / 2, 143, { color: "#aab6dc", size: 7, align: "center" });
    if (Math.floor(elapsed * 3) % 2 === 0) {
      text(ctx, "GET READY", W / 2, 158, { color: theme.accent, size: 8, align: "center" });
    }
  };

  const drawClearBanner = (ctx) => {
    const theme = cfg;
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(6,8,20,0.45)");
    rect(ctx, 26, 70, W - 52, 104, "rgba(12,16,34,0.94)");
    rect(ctx, 26, 70, W - 52, 2, theme.accent);
    rect(ctx, 26, 172, W - 52, 2, theme.accent);
    text(ctx, "SKY CLEARED", W / 2, 80, { color: theme.accent, size: 16, align: "center" });
    text(ctx, theme.name, W / 2, 102, { color: "#fff4d8", size: 9, align: "center" });
    text(ctx, `BONUS +${clearBonus}`, W / 2, 118, { color: "#ffd76b", size: 10, align: "center" });
    if (level < TOTAL_LEVELS) {
      text(ctx, `NEXT: ${LEVELS[level].name}`, W / 2, 138, {
        color: "#dfe7ff",
        size: 8,
        align: "center",
      });
    } else {
      text(ctx, "THE CLOCKWORK AVIARY FALLS SILENT", W / 2, 138, {
        color: "#dfe7ff",
        size: 8,
        align: "center",
      });
    }
    text(ctx, theme.clearStory, W / 2, 154, { color: theme.accent, size: 7, align: "center" });
  };

  const renderTitle = (ctx) => {
    const bands = ["#14102e", "#1c1640", "#2a1c56", "#3d246a", "#5a2f78", "#84407a", "#b95c72", "#e3886a"];
    const bh = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) rect(ctx, 0, i * bh, W, bh + 1, bands[i]);
    // Stars.
    for (let i = 0; i < 42; i++) {
      const sx = (i * 73 + 11) % W;
      const sy = 4 + ((i * 37 + 5) % 100);
      const tw = Math.floor(titleT * 2 + i * 0.6) % 5 === 0;
      rect(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, i % 4 === 0 ? "#ffd9c2" : tw ? "#f2ecff" : "#8f8ec4");
    }
    // Moon + sun glow.
    drawDisc(ctx, 270, 48, 24, "rgba(255,220,160,0.16)");
    drawDisc(ctx, 270, 48, 17, "#ffe6a8");
    drawDisc(ctx, 270, 48, 12, "#fff6dc");
    // Drifting title clouds.
    for (let i = 0; i < 3; i++) {
      const x = mod(i * 151 + 30 - titleT * (8 + i * 4), W + 140) - 60;
      drawCloudPuff(ctx, x, 92 + i * 24, 74 - i * 10, 18, "#5a3a78", "#3d2860", "#8f6aac");
    }
    // Canyon silhouettes at bottom.
    for (let i = 0; i < 4; i++) {
      const cx = 30 + i * 88;
      const h = 26 + (i % 2) * 16;
      rect(ctx, cx - 38, H - h, 76, h, "#241a44");
      rect(ctx, cx - 30, H - h - 5, 60, 5, "#2f2354");
      rect(ctx, cx - 38, H - h, 76, 2, "#4b3676");
    }
    rect(ctx, 0, H - 10, W, 10, "#1a1236");
    // Drifting feathers.
    for (let i = 0; i < 6; i++) {
      const fx = mod(i * 61 + titleT * (16 + i * 3), W + 40) - 20;
      const fy = 100 + ((i * 29) % 80) + Math.sin(titleT * 2 + i) * 6;
      rect(ctx, fx, fy, 3, 1, i % 2 ? "#ffd9c2" : "#bfe4ff");
      rect(ctx, fx + 1, fy + 1, 2, 1, "rgba(255,255,255,0.45)");
    }

    // Eyebrow.
    text(ctx, "LDL-015  ·  WIND RIDER", W / 2, 12, { color: "#ffd9a8", size: 8, align: "center" });

    // Logo lettering with pixel shadow.
    const drawLogo = (str, y, size, color, shadow, accent) => {
      for (let ox = -2; ox <= 2; ox += 2) {
        for (let oy = -2; oy <= 2; oy += 2) {
          text(ctx, str, W / 2 + ox, y + oy, { color: oy > 0 ? shadow : accent, size, align: "center" });
        }
      }
      text(ctx, str, W / 2 + 3, y + 3, { color: shadow, size, align: "center" });
      text(ctx, str, W / 2, y, { color, size, align: "center" });
    };
    drawLogo("SKY", 24, 32, "#fff6dc", "#3a1c4a", "#e3886a");
    drawLogo("LANCERS", 54, 32, "#ffd76b", "#3a1c4a", "#c95b5b");
    // Wing flourishes beside logo.
    for (let i = 0; i < 4; i++) {
      rect(ctx, 22 - i * 5, 52 + i * 4, 22 + i * 4, 2, i % 2 ? "#ffd76b" : "#f7f3e3");
      rect(ctx, W - 22 - (18 + i * 4), 52 + i * 4, 22 + i * 4, 2, i % 2 ? "#ffd76b" : "#f7f3e3");
    }
    text(ctx, "Kestrel vs. the Clockwork Aviary", W / 2, 92, {
      color: "#ffe9c4",
      size: 9,
      align: "center",
    });

    // Story.
    text(ctx, "The Clockwork Aviary has caged the four winds.", W / 2, 107, {
      color: "#e6e6ff",
      size: 7,
      align: "center",
    });
    text(ctx, "Ride updrafts, dive from above, and free all three skies!", W / 2, 119, {
      color: "#e6e6ff",
      size: 7,
      align: "center",
    });

    // Kestrel & rival skirmish art line.
    const bob = Math.sin(titleT * 2.2) * 5;
    const bob2 = Math.sin(titleT * 2.6 + 1.2) * 5;
    const kx = 42;
    const ky = 140 + bob;
    drawSprite(ctx, Math.floor(titleT * 8) % 2 === 0 ? SPR_LANCER_A : SPR_LANCER_B, PAL_PLAYER, kx, ky, 2, false);
    rect(ctx, kx - 12, ky + 6, 12, 1, "rgba(191,228,255,0.5)");
    rect(ctx, kx - 18, ky + 9, 12, 1, "rgba(191,228,255,0.3)");
    const ry = 138 + bob2;
    drawSprite(ctx, Math.floor(titleT * 8 + 1) % 2 === 0 ? SPR_VULTURE : SPR_BOMBER, PAL_VULTURE, 246, ry, 2, true);
    // Feather orb between them.
    const ox = 160;
    const oy = 148 + Math.sin(titleT * 3) * 4;
    drawDisc(ctx, ox, oy, 9, "#2f7fa8");
    drawDisc(ctx, ox, oy, 7, "#8fe8ff");
    drawDisc(ctx, ox, oy, 4, "#fff9ec");
    text(ctx, "S", ox, oy - 4, { color: "#181a2e", size: 8, align: "center" });
    for (let i = 0; i < 4; i++) {
      const fx = 100 + i * 16 + Math.sin(titleT * 3 + i) * 5;
      const fy = 152 + Math.cos(titleT * 2.4 + i * 1.3) * 6;
      rect(ctx, fx, fy, 3, 1, i % 2 ? "#ffd76b" : "#ff9bd2");
    }

    // Controls panel.
    rect(ctx, 28, 174, W - 56, 24, "rgba(12,10,32,0.78)");
    rect(ctx, 28, 174, W - 56, 1, "#ffd76b");
    rect(ctx, 28, 197, W - 56, 1, "#ffd76b");
    text(ctx, "D-PAD lean    A FLAP    B DIVE", W / 2, 178, {
      color: "#fff4d8",
      size: 8,
      align: "center",
    });
    text(ctx, "Strike rivals from above · Shield, Rapid, Twin, x2, Slow orbs", W / 2, 189, {
      color: "#bfc9f0",
      size: 6,
      align: "center",
    });

    // Prompt.
    const promptOn = Math.floor(titleT * 2.2) % 2 === 0;
    text(ctx, "PRESS A / START", W / 2, 205, {
      color: promptOn ? "#fff1a8" : "#b98a5a",
      size: 12,
      align: "center",
    });
    // Blinking arrows beside prompt.
    if (promptOn) {
      rect(ctx, 56, 211, 6, 2, "#ffd76b");
      rect(ctx, 59, 209, 4, 6, "#ffd76b");
      rect(ctx, W - 62, 211, 6, 2, "#ffd76b");
      rect(ctx, W - 63, 209, 4, 6, "#ffd76b");
    }
    text(ctx, "3 SKIES · SUNLIT CLIFFS · STORM SPIRE · ECLIPSE ROOST", W / 2, 227, {
      color: "#9f9bd0",
      size: 6,
      align: "center",
    });
  };

  const renderEnding = (ctx) => {
    const bands = ["#140f2e", "#1e1644", "#32205e", "#4c2a6e", "#74406f", "#a8585f", "#e0885e", "#f6c378"];
    const bh = Math.ceil(H / bands.length);
    for (let i = 0; i < bands.length; i++) rect(ctx, 0, i * bh, W, bh + 1, bands[i]);
    for (let i = 0; i < 36; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = 4 + ((i * 31 + 3) % 92);
      rect(ctx, sx, sy, 1, 1, i % 3 === 0 ? "#ffe3b0" : "#b9a9e0");
    }
    // Rising dawn sun.
    drawDisc(ctx, 160, 176, 46, "rgba(255,214,140,0.22)");
    drawDisc(ctx, 160, 176, 32, "#ffcf7a");
    drawDisc(ctx, 160, 176, 22, "#fff1c4");
    // Far hills.
    drawTriangle(ctx, 40, H, 62, 90, "#241a44");
    drawTriangle(ctx, 270, H, 70, 100, "#241a44");
    drawTriangle(ctx, 160, H, 38, 130, "#2c2052");
    // Kestrel + feathers.
    const bob = Math.sin(elapsed * 2.4) * 3;
    drawSprite(ctx, SPR_LANCER_A, PAL_PLAYER, 130, 84 + bob, 3, false);
    rect(ctx, 111, 96 + bob, 12, 1, "rgba(191,228,255,0.5)");
    for (let i = 0; i < 8; i++) {
      const fx = mod(i * 47 + elapsed * 14, W + 20) - 10;
      const fy = 60 + ((i * 33) % 130) + Math.sin(elapsed * 2 + i) * 4;
      rect(ctx, fx, fy, 4, 1, i % 2 ? "#ffe3b0" : "#bfe4ff");
    }

    rect(ctx, 24, 16, W - 48, 202, "rgba(10,10,28,0.72)");
    rect(ctx, 24, 16, W - 48, 2, "#ffd76b");
    rect(ctx, 24, 216, W - 48, 2, "#ffd76b");
    text(ctx, "VICTORY", W / 2, 26, { color: "#ffd76b", size: 11, align: "center" });
    text(ctx, "SKIES FREED", W / 2, 44, { color: "#fff6dc", size: 24, align: "center" });
    text(ctx, "The Clockwork Aviary falls silent.", W / 2, 116, {
      color: "#ffe9c4",
      size: 9,
      align: "center",
    });
    text(ctx, "Kestrel rides the dawn wind home,", W / 2, 131, {
      color: "#f2e6ff",
      size: 8,
      align: "center",
    });
    text(ctx, "and the four skies breathe free again.", W / 2, 144, {
      color: "#f2e6ff",
      size: 8,
      align: "center",
    });
    text(ctx, `FINAL SCORE ${score}`, W / 2, 166, { color: "#ffd76b", size: 11, align: "center" });
    text(ctx, `LIVES LEFT ${lives}  ·  3 SKIES CLEARED`, W / 2, 184, {
      color: "#dbe4ff",
      size: 8,
      align: "center",
    });
    text(ctx, "SKY LANCERS — Kestrel's oath kept.", W / 2, 202, {
      color: "#ffb86b",
      size: 8,
      align: "center",
    });
  };

  const render = (ctx) => {
    if (state === "title") {
      clear(ctx, "#14102e");
      renderTitle(ctx);
      return;
    }
    if (state === "won") {
      clear(ctx, "#140f2e");
      renderEnding(ctx);
      return;
    }
    drawPlayfield(ctx);

    if (phase === "intro") {
      drawIntroBanner(ctx);
    } else if (phase === "clear") {
      drawClearBanner(ctx);
    }

    if (state === "over") {
      rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(8,6,20,0.66)");
      rect(ctx, 30, 82, W - 60, 78, "rgba(14,10,30,0.94)");
      rect(ctx, 30, 82, W - 60, 2, "#ff8a6b");
      rect(ctx, 30, 158, W - 60, 2, "#ff8a6b");
      text(ctx, "WINGS CLIPPED", W / 2, 94, { color: "#ff9b7a", size: 16, align: "center" });
      text(ctx, "The Aviary still hums above the clouds...", W / 2, 122, {
        color: "#e6e6ff",
        size: 8,
        align: "center",
      });
      text(ctx, `SCORE ${score} · SKY ${level}/${TOTAL_LEVELS}`, W / 2, 138, {
        color: "#ffd76b",
        size: 8,
        align: "center",
      });
    }
  };

  // -- Public state ---------------------------------------------------------

  const getState = () => {
    const boss = state === "playing" ? bossOf() : null;
    let label = "";
    if (state === "title") label = "TITLE";
    else if (state === "won") label = "SKIES FREED";
    else if (state === "over") label = "DOWNED";
    else if (phase === "intro") label = cfg.name;
    else if (phase === "clear") label = "SKY CLEARED";
    else if (boss) label = `ROOST ${boss.hp}/${boss.maxHp}`;
    else label = `FOES ${aliveCount()}`;
    return {
      state,
      score,
      lives,
      level,
      levels: TOTAL_LEVELS,
      time: Math.floor(elapsed),
      label,
      message: message || "",
    };
  };

  reset(seed);

  return { reset, startRun, update, render, getState };
}
