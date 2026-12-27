// LDL-015 Sky Lancers
// "Sky Lancers — wind-rider Kestrel dueling the Clockwork Aviary."
//
// Twelve skies across four worlds: World 1 Clockwork Skies (Sunlit Cliffs,
// Storm Spire, Eclipse Roost), World 2 Monsoon Reach (Jade Terraces, Cyclone
// Gate, Sovereign Rookery), World 3 Aurora Stratosphere (Frostline Ridge,
// Rimefall Aerie, Aurora Throne) and World 4 Zenith Stronghold (Thunder
// Gauntlet, Sable's Last Stand, Zenith Rookery). World 2 introduces the X Talon
// Dash mastery verb; World 3 adds Y Talon Ward. Both are optional; D-pad + A/B
// clears the full campaign. Clear all twelve stages to advance Cycles.
//
// Controls: D-pad Left/Right lean, A flaps (tap/hold), B dives as a strike,
// X talons forward as a short dueling dash (World 2+; optional mastery),
// Y raises Talon Ward (World 3+; guarded pulse, optional mastery). Fly above a
// rival and hit it while descending or diving to knock it out of the sky.
// Touching a rival/hazard/cloud from the side or below, or falling into the
// spike bank, costs a life (three lives; Feather Shield absorbs one hit).
// Collect floating feather orbs for powers.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  emptyProgress,
  normalizeProgress,
  normalizeTierKey,
  tierKeyForCycle,
  tierLabelForCycle,
  isTierUnlocked,
  ascendStartCycle,
  standardTierCycle,
} from "../engine/progression.js";

const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;
const X = BUTTON_BITS.X;
const Y = BUTTON_BITS.Y;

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
const TALON_SPEED = 255;
const TALON_TIME = 0.22;
const TALON_COOLDOWN = 0.95;
const TALON_RANGE_X = 52;
const TALON_RANGE_Y = 20;
const WARD_TIME = 0.5;
const WARD_COOLDOWN = 2.4;
const WARD_RADIUS = 48;
const WARD_INVULN = 0.8;

const START_LIVES = 3;
const MAX_LIVES = 9;
const TOTAL_LEVELS = 12;
const PLAYER_HH = 6;

const HIT_HOLD_TIME = 1.35;
const DYING_TIME = 1.7;
const STAGE_CLEAR_TIME = 2.8;
const WORLD_CLEAR_TIME = 3.1;
const CAMPAIGN_CLEAR_TIME = 3.5;
const CLEAR_SKIP_DELAY = 0.4;
const CAMPAIGN_SKIP_DELAY = 0.8;

const WORLD_NAMES = {
  1: "CLOCKWORK SKIES",
  2: "MONSOON REACH",
  3: "AURORA STRATOSPHERE",
  4: "ZENITH STRONGHOLD",
};

// World-clear cards for Worlds 1-3. World 4 ends in the campaign beat.
const WORLD_CLEARS = {
  1: {
    title: "WORLD 1 CLEAR",
    subtitle: "CLOCKWORK SKIES FREED",
    lines: [
      "The Clockwork Aviary falls silent on all three winds.",
      "Kestrel frees Sunlit Cliffs, Storm Spire and Eclipse Roost.",
      "Far south, storm clouds gather over Monsoon Reach.",
    ],
    nextLine: "NEXT: WORLD 2 — MONSOON REACH · 2-1 JADE TERRACES",
    verbLine: "NEW VERB: X TALON DASH",
    accent: "#a8f0c4",
    prompt: "A / B / X  FLY SOUTH",
    wait: "THE STORM GATHERS...",
    message: "World 1 clear — the Clockwork Aviary falls silent.",
  },
  2: {
    title: "WORLD 2 CLEAR",
    subtitle: "MONSOON REACH CLEARED",
    lines: [
      "The Monsoon Matriarch falls and the storm eye closes.",
      "Jade Terraces, Cyclone Gate and Sovereign Rookery breathe free.",
      "Beyond the monsoon, the air thins into the Aurora Stratosphere.",
    ],
    nextLine: "NEXT: WORLD 3 — AURORA STRATOSPHERE · 3-1 FROSTLINE RIDGE",
    verbLine: "NEW VERB: Y TALON WARD",
    accent: "#c9f0ff",
    prompt: "A / B / X / Y  ASCEND",
    wait: "THE AIR THINS...",
    message: "World 2 clear — the storm eye closes; the monsoon winds bow to Kestrel.",
  },
  3: {
    title: "WORLD 3 CLEAR",
    subtitle: "AURORA STRATOSPHERE CLEARED",
    lines: [
      "The Aurora Archon falls; her Aurora Key opens the storm stair.",
      "Frostline Ridge, Rimefall Aerie and Aurora Throne shine clear.",
      "Ahead waits the Zenith Stronghold — the Aviary's final rookery.",
    ],
    nextLine: "NEXT: WORLD 4 — ZENITH STRONGHOLD · 4-1 THUNDER GAUNTLET",
    verbLine: "GAUNTLET, REMATCH & THE CLOCKWORK SOVEREIGN",
    accent: "#ffb86b",
    prompt: "A / B / X / Y  ENTER THE STRONGHOLD",
    wait: "THE STRONGHOLD LOOMS...",
    message: "World 3 clear — the Aurora Archon falls and the Aurora Key opens the storm stair.",
  },
};

const SPAWN_X = 56;
const SPAWN_Y = 108;

const SHIELD_TIME = 11;
const RAPID_TIME = 9;
const TWIN_TIME = 10;
const X2_TIME = 12;
const SLOW_TIME = 8;

const ENDING_MESSAGE =
  "The Clockwork Sovereign falls; the Aviary's cage breaks and four skies open to Kestrel.";
const OVER_MESSAGE =
  "Wings clipped — the storm still cages the clouds.";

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
const PAL_SABLE = {
  a: "#0d2a26",
  A: "#1f6b56",
  W: "#8ff0c4",
  w: "#3fae86",
  g: "#ffe17a",
  G: "#fff6c4",
  e: "#ff8f5a",
  o: "#d9b04a",
};
const PAL_SABLE_HURT = {
  a: "#f4fff8",
  A: "#ffffff",
  W: "#ffffff",
  w: "#e2fff0",
  g: "#ffffff",
  G: "#ffffff",
  e: "#ffffff",
  o: "#fff6d8",
};
const PAL_MATRIARCH = {
  a: "#1c1038",
  A: "#5a2f8a",
  W: "#7fe7ff",
  w: "#2f7fa8",
  g: "#ffd76b",
  G: "#fff4d0",
  e: "#ff5d7a",
  o: "#ffb347",
};
const PAL_MATRIARCH_HURT = {
  a: "#f2fbff",
  A: "#ffffff",
  W: "#ffffff",
  w: "#d8f4ff",
  g: "#ffffff",
  G: "#ffffff",
  e: "#ffffff",
  o: "#fff4e0",
};
const PAL_W2_ESCORT = {
  a: "#0e2430",
  A: "#2f6a78",
  W: "#a8e6d8",
  w: "#4f9aa8",
  g: "#ffd76b",
  G: "#fff4c4",
  e: "#ff8f6b",
  o: "#c99444",
};
const PAL_FROST_SCOUT = {
  g: "#0f2a45",
  G: "#bfefff",
  W: "#e8fbff",
  w: "#8fc9e8",
  e: "#ffe17a",
  o: "#7fd0ff",
};
const PAL_FROST_SCOUT_2 = {
  g: "#1a2a5a",
  G: "#ffe4a8",
  W: "#d6e8ff",
  w: "#7fa0e0",
  e: "#fff1a8",
  o: "#a8c8ff",
};
const PAL_FROST_VULTURE = {
  a: "#12243c",
  A: "#5a86a8",
  W: "#d8f2ff",
  w: "#8fc0dc",
  e: "#ffd447",
  o: "#9fd8f0",
};
const PAL_FROST_VULTURE_HURT = {
  a: "#f2fbff",
  A: "#ffffff",
  W: "#ffffff",
  w: "#e2f4ff",
  e: "#ffffff",
  o: "#fff4e0",
};
const PAL_VESPER = {
  a: "#10203c",
  A: "#2f5f8a",
  W: "#bfeaff",
  w: "#4f8ab8",
  g: "#ffe17a",
  G: "#fff6d8",
  e: "#ff7fa8",
  o: "#ffcf6b",
};
const PAL_VESPER_HURT = {
  a: "#f2fbff",
  A: "#ffffff",
  W: "#ffffff",
  w: "#d8f0ff",
  g: "#ffffff",
  G: "#ffffff",
  e: "#ffffff",
  o: "#fff4e0",
};
const PAL_ARCHON = {
  a: "#14143a",
  A: "#3f4fa8",
  W: "#9fe8ff",
  w: "#4f6fc8",
  g: "#ffe17a",
  G: "#fff6d8",
  e: "#ff7fb0",
  o: "#ffcf6b",
};
const PAL_ARCHON_HURT = {
  a: "#f2fbff",
  A: "#ffffff",
  W: "#ffffff",
  w: "#d8ecff",
  g: "#ffffff",
  G: "#ffffff",
  e: "#ffffff",
  o: "#fff4e0",
};
const PAL_GATE_SCOUT = {
  g: "#2a1a2e",
  G: "#ffb86b",
  W: "#e8c0d8",
  w: "#8a5a8a",
  e: "#ffd76b",
  o: "#ff9f43",
};
const PAL_GATE_VULTURE = {
  a: "#241826",
  A: "#6a4a5a",
  W: "#d8b8c8",
  w: "#8a6878",
  e: "#ffd447",
  o: "#c98a6a",
};
const PAL_GATE_BOMBER = {
  a: "#3a1620",
  A: "#b84a3a",
  W: "#ffb07a",
  w: "#ff8a5a",
  e: "#fff1a8",
  o: "#ffe27a",
  g: "#ffd447",
  G: "#fff1a8",
};
const PAL_SABLE_STORM = {
  a: "#12222c",
  A: "#1f5a66",
  W: "#ffe17a",
  w: "#2f8a8a",
  g: "#ff9f5a",
  G: "#fff1c4",
  e: "#ff6b4a",
  o: "#ffb347",
};
const PAL_SABLE_ESCORT = {
  a: "#1a2630",
  A: "#3f6a78",
  W: "#ffd76b",
  w: "#8a8a5a",
  e: "#ff8f5a",
  o: "#d9b04a",
};
const PAL_SOVEREIGN = {
  a: "#1a0c2a",
  A: "#5a2a7a",
  W: "#ffd76b",
  w: "#b07a2a",
  g: "#ff6b4a",
  G: "#fff1c4",
  e: "#ff5d7a",
  o: "#ffb347",
};
const PAL_SOVEREIGN_HURT = {
  a: "#fff6e8",
  A: "#ffffff",
  W: "#ffffff",
  w: "#fff0d0",
  g: "#ffffff",
  G: "#ffffff",
  e: "#ffffff",
  o: "#fff4e0",
};
const PAL_ZENITH_ESCORT = {
  g: "#1a1028",
  G: "#ffd76b",
  W: "#c9a7ff",
  w: "#7a5aa8",
  e: "#ff6b4a",
  o: "#c98a5a",
};

const SPR_SOVEREIGN_A = [
  "..gg........gg..",
  ".gGGg..aa..gGGg.",
  "gGWWGgaAAagGWWGg",
  ".gWWWWWWWWWWWWg.",
  "..gWWWWWWWWWWg..",
  "..agWWWWWWWWga..",
  "...agWWWWWWga...",
  "....aWWWWWWa....",
  "....agWWWWga....",
  "....oo.aa.oo....",
  "...oo..aa..oo...",
  "..oo...gg...oo..",
];
const SPR_SOVEREIGN_B = [
  "...gg......gg...",
  "..gGGg.aa.gGGg..",
  ".gGWWGgAAgGWWGg.",
  "..gWWWWWWWWWWg..",
  "...gWWWWWWWWg...",
  "..agWWWWWWWWga..",
  "..agWWWWWWWWga..",
  "....gWWWWWWg....",
  "....agWWWWga....",
  "....oo.aa.oo....",
  "...oo..aa..oo...",
  "..oo...gg...oo..",
];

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

const ENEMY_SCORE = { scout: 100, vulture: 150, bomber: 200, rival: 700, boss: 1000 };

// ---------------------------------------------------------------------------
// Sky / level definitions
// ---------------------------------------------------------------------------

const LEVELS = [
  {
    world: 1,
    stage: 1,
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
    world: 1,
    stage: 2,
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
    world: 1,
    stage: 3,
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
  {
    world: 2,
    stage: 1,
    key: "terraces",
    kind: "terraces",
    weather: "monsoon",
    name: "JADE TERRACES",
    subtitle: "After the rain, a new wing-technique",
    introStory: "Try the new X TALON DASH on the training wisp; the ridge scouts are watching.",
    clearStory: "The ridge scouts scatter into the monsoon mist.",
    objective: "DEFEAT 3 RIDGE SCOUTS · TRY X TALON",
    tutorialTalon: true,
    skyBands: ["#0f3a44", "#15505a", "#1f6d72", "#2f8c86", "#55b39d", "#8fd6b1", "#c9ecc2", "#f2f3c8"],
    accent: "#a8f0c4",
    hudBg: "#0c2030",
    hudLine: "#2f6a78",
    floorMain: "#3f7a5a",
    floorDark: "#12261f",
    spikeA: "#4f8f68",
    spikeB: "#79bf8a",
    peakColors: ["#245c5a", "#2f7068", "#1c4b4c", "#3a8578"],
    peakShade: "#123438",
    cloudColor: "#d8f3e8",
    cloudDark: "#5f9e96",
    cloudHighlight: "#ffffff",
    updraftTint: "rgba(168,240,196,0.10)",
    updraftEdge: "rgba(168,240,196,0.38)",
    updraftStreak: "#d8ffe8",
    warnColor: "#ffe36b",
    boltGlow: "rgba(168,240,196,0.55)",
    shadow: "rgba(8,32,28,0.30)",
    pickupInterval: 4.6,
    dropChance: 0.48,
    updrafts: [
      { x: 48, w: 40, top: 104, bottom: FLOOR_Y, lift: 435 },
      { x: 140, w: 42, top: 114, bottom: FLOOR_Y, lift: 445 },
      { x: 238, w: 44, top: 100, bottom: FLOOR_Y, lift: 455 },
    ],
    clouds: [
      { x: 104, baseY: 96, w: 42, h: 15, vx: 26, phase: 0.6 },
    ],
    lightning: null,
    gusts: { interval: 6.2, strength: 68, duration: 1.3 },
    startOrbs: [
      { x: 150, y: 84, type: "shield" },
      { x: 244, y: 112, type: "rapid" },
      { x: 88, y: 146, type: "twin" },
    ],
    enemies: [
      {
        type: "scout", homeX: 228, center: 88, amp: 24, omega: 1.5, phase: 0.5,
        speed: 72, dir: -1, palette: PAL_RIVAL_1, colors: ["#a878ff", "#6d43d6", "#ff8fb0", "#e6d8ff"],
      },
      {
        type: "vulture", homeX: 246, center: 136, amp: 18, omega: 1.2, phase: 1.7,
        speed: 50, dir: -1, hp: 2, palette: PAL_VULTURE, colors: ["#b9ccd8", "#6f8fa6", "#d08a3a", "#ffd447"],
      },
      {
        type: "scout", homeX: 268, center: 104, amp: 26, omega: 1.7, phase: 3.2,
        speed: 78, dir: -1, palette: PAL_RIVAL_2, colors: ["#ff9266", "#c94c3a", "#ffe27a", "#fff1a8"],
      },
    ],
  },
  {
    world: 2,
    stage: 2,
    key: "gate",
    kind: "gate",
    weather: "aurora",
    name: "CYCLONE GATE",
    subtitle: "Sable the Gale guards the pass",
    introStory: "Rival Wind-Captain Sable blocks the gate with two armored vultures.",
    clearStory: "Sable's banner tumbles into the rain; the Cyclone Gate opens.",
    objective: "DEFEAT SABLE THE GALE & HER VULTURES",
    skyBands: ["#081a2c", "#0c263c", "#12374e", "#1a4c60", "#246578", "#338590", "#57a8a6", "#9bd6c4"],
    accent: "#8ff0c4",
    hudBg: "#071624",
    hudLine: "#245666",
    floorMain: "#1f4c52",
    floorDark: "#081820",
    spikeA: "#2f5f6a",
    spikeB: "#4f8f92",
    peakColors: ["#0f2c3c", "#153a4c", "#0b2231", "#1c4a5c"],
    peakShade: "#071722",
    cloudColor: "#4f7f8c",
    cloudDark: "#22454f",
    cloudHighlight: "#8fd6cc",
    updraftTint: "rgba(143,240,196,0.10)",
    updraftEdge: "rgba(143,240,196,0.38)",
    updraftStreak: "#c8fff0",
    warnColor: "#ffe36b",
    boltGlow: "rgba(143,240,196,0.6)",
    shadow: "rgba(3,14,20,0.38)",
    pickupInterval: 4.2,
    dropChance: 0.52,
    updrafts: [
      { x: 42, w: 42, top: 96, bottom: FLOOR_Y, lift: 470 },
      { x: 244, w: 44, top: 104, bottom: FLOOR_Y, lift: 475 },
    ],
    clouds: [
      { x: 76, baseY: 112, w: 46, h: 17, vx: 30, phase: 1.0 },
      { x: 212, baseY: 68, w: 48, h: 18, vx: -28, phase: 2.8 },
    ],
    lightning: { interval: 5.2, warn: 0.85, active: 0.22, count: 1 },
    gusts: { interval: 5.8, strength: 80, duration: 1.4 },
    startOrbs: [
      { x: 150, y: 92, type: "shield" },
      { x: 92, y: 146, type: "twin" },
      { x: 246, y: 110, type: "slow" },
    ],
    enemies: [
      {
        type: "rival", homeX: 232, homeY: 88, speed: 42, dir: -1,
        hp: 8, phase: 0.4, name: "SABLE", hudName: "SABLE",
        defeatToast: "SABLE DOWN!", phase2Msg: "SABLE: GALE STEP!", phase3Msg: "SABLE: LAST WIND!",
        palette: PAL_SABLE, hurtPalette: PAL_SABLE_HURT,
        colors: ["#8ff0c4", "#1f6b56", "#ffe17a", "#fff6c4"],
      },
      {
        type: "vulture", homeX: 172, center: 116, amp: 18, omega: 1.3, phase: 0.9,
        speed: 52, dir: 1, hp: 2, palette: PAL_VULTURE, colors: ["#b9ccd8", "#6f8fa6", "#d08a3a", "#ffd447"],
      },
      {
        type: "vulture", homeX: 274, center: 138, amp: 20, omega: 1.45, phase: 2.5,
        speed: 56, dir: -1, hp: 2, palette: PAL_W2_ESCORT, colors: ["#a8e6d8", "#4f9aa8", "#ffd76b", "#ff8f6b"],
      },
    ],
  },
  {
    world: 2,
    stage: 3,
    key: "rookery",
    kind: "rookery",
    weather: "cyclone",
    name: "SOVEREIGN ROOKERY",
    subtitle: "Eye of the Monsoon Matriarch",
    introStory: "The Monsoon Matriarch rises from the storm eye with two glide escorts.",
    clearStory: "The storm eye closes; the monsoon winds bow to Kestrel.",
    objective: "DEFEAT THE MONSOON MATRIARCH",
    skyBands: ["#0d0a24", "#14103a", "#1c164e", "#282064", "#382c78", "#4b3a8a", "#66509a", "#8a6aa8"],
    accent: "#7fe7ff",
    hudBg: "#0a081e",
    hudLine: "#3f3a78",
    floorMain: "#23305e",
    floorDark: "#090818",
    spikeA: "#364a86",
    spikeB: "#5572b4",
    peakColors: ["#141436", "#1c1c4a", "#10102c", "#242458"],
    peakShade: "#08081a",
    cloudColor: "#534a8c",
    cloudDark: "#28234e",
    cloudHighlight: "#8a7fc8",
    updraftTint: "rgba(127,231,255,0.10)",
    updraftEdge: "rgba(127,231,255,0.38)",
    updraftStreak: "#b8f2ff",
    warnColor: "#ffe36b",
    boltGlow: "rgba(127,231,255,0.6)",
    shadow: "rgba(3,3,14,0.42)",
    pickupInterval: 4.0,
    dropChance: 0.56,
    updrafts: [
      { x: 44, w: 42, top: 100, bottom: FLOOR_Y, lift: 455 },
      { x: 234, w: 42, top: 108, bottom: FLOOR_Y, lift: 460 },
    ],
    clouds: [
      { x: 72, baseY: 114, w: 46, h: 18, vx: 32, phase: 1.2 },
      { x: 206, baseY: 66, w: 50, h: 19, vx: -26, phase: 3.0 },
    ],
    lightning: null,
    gusts: { interval: 5.6, strength: 84, duration: 1.4 },
    startOrbs: [
      { x: 150, y: 96, type: "shield" },
      { x: 92, y: 148, type: "twin" },
      { x: 244, y: 110, type: "slow" },
    ],
    enemies: [
      {
        type: "boss", homeX: 238, homeY: 90, speed: 38, dir: -1,
        hp: 14, phase: 0.3, name: "MONSOON MATRIARCH", hudName: "MATRIARCH",
        defeatToast: "MATRIARCH DOWN!", phase2Msg: "STORM EYE OPENS!", phase3Msg: "MONSOON FURY!",
        palette: PAL_MATRIARCH, hurtPalette: PAL_MATRIARCH_HURT,
        colors: ["#7fe7ff", "#5a2f8a", "#ffd76b", "#ff5d7a"],
      },
      {
        type: "scout", homeX: 164, center: 74, amp: 18, omega: 1.85, phase: 0.7,
        speed: 70, dir: 1, palette: PAL_W2_ESCORT, colors: ["#a8e6d8", "#4f9aa8", "#ffd76b", "#ff8f6b"],
      },
      {
        type: "scout", homeX: 272, center: 132, amp: 20, omega: 1.65, phase: 2.6,
        speed: 76, dir: -1, palette: PAL_W2_ESCORT, colors: ["#a8e6d8", "#4f9aa8", "#ffd76b", "#ff8f6b"],
      },
    ],
  },
  {
    world: 3,
    stage: 1,
    key: "frost",
    kind: "ridge",
    weather: "frost",
    name: "FROSTLINE RIDGE",
    subtitle: "Thin air, keen ice, a new ward",
    introStory: "Icy ridge scouts guard the climb; try Y TALON WARD on the ward wisp.",
    clearStory: "The frost scouts wheel away and the ridge falls quiet.",
    objective: "DEFEAT 3 FROST SCOUTS · TRY Y WARD",
    tutorialWard: true,
    skyBands: ["#173b5e", "#22547a", "#327196", "#4a94b0", "#74b8c9", "#a7d6dd", "#d6ecea", "#f4f6ee"],
    accent: "#a8e6ff",
    hudBg: "#0a1d32",
    hudLine: "#3f6f96",
    floorMain: "#5f8ca3",
    floorDark: "#122235",
    spikeA: "#7fb3c8",
    spikeB: "#b6e0ec",
    peakColors: ["#2f5f7c", "#3f7a96", "#244a64", "#5c9ab2"],
    peakShade: "#163348",
    cloudColor: "#e8f6ff",
    cloudDark: "#8fb8d0",
    cloudHighlight: "#ffffff",
    updraftTint: "rgba(168,230,255,0.10)",
    updraftEdge: "rgba(168,230,255,0.38)",
    updraftStreak: "#d8f4ff",
    warnColor: "#ffe36b",
    boltGlow: "rgba(168,230,255,0.55)",
    shadow: "rgba(8,22,38,0.30)",
    pickupInterval: 4.4,
    dropChance: 0.50,
    updrafts: [
      { x: 42, w: 40, top: 100, bottom: FLOOR_Y, lift: 445 },
      { x: 140, w: 42, top: 112, bottom: FLOOR_Y, lift: 450 },
      { x: 238, w: 44, top: 98, bottom: FLOOR_Y, lift: 462 },
    ],
    clouds: [
      { x: 100, baseY: 92, w: 42, h: 15, vx: 24, phase: 0.7 },
    ],
    lightning: null,
    gusts: { interval: 5.6, strength: 74, duration: 1.3 },
    startOrbs: [
      { x: 150, y: 86, type: "shield" },
      { x: 244, y: 112, type: "rapid" },
      { x: 88, y: 146, type: "twin" },
    ],
    enemies: [
      {
        type: "scout", homeX: 226, center: 86, amp: 24, omega: 1.5, phase: 0.4,
        speed: 72, dir: -1, palette: PAL_FROST_SCOUT,
        colors: ["#bfefff", "#8fc9e8", "#e8fbff", "#7fd0ff"],
      },
      {
        type: "scout", homeX: 252, center: 134, amp: 20, omega: 1.3, phase: 1.8,
        speed: 54, dir: 1, palette: PAL_FROST_SCOUT_2,
        colors: ["#d6e8ff", "#7fa0e0", "#ffe4a8", "#a8c8ff"],
      },
      {
        type: "scout", homeX: 204, center: 112, amp: 26, omega: 1.7, phase: 3.1,
        speed: 80, dir: -1, palette: PAL_FROST_SCOUT,
        colors: ["#bfefff", "#8fc9e8", "#e8fbff", "#7fd0ff"],
      },
    ],
  },
  {
    world: 3,
    stage: 2,
    key: "aerie",
    kind: "aerie",
    weather: "blizzard",
    name: "RIMEFALL AERIE",
    subtitle: "Rime-Captain Vesper bars the climb",
    introStory: "Rime-Captain Vesper and her frost vultures guard the frozen aerie.",
    clearStory: "Vesper's ice banner shatters; Rimefall Aerie opens to the stratosphere.",
    objective: "DEFEAT RIME-CAPTAIN VESPER & HER VULTURES",
    skyBands: ["#101a36", "#172648", "#20345c", "#2c4672", "#3d5d88", "#567a9e", "#7ea0b8", "#b6ced8"],
    accent: "#c9f0ff",
    hudBg: "#081124",
    hudLine: "#3c5a86",
    floorMain: "#4a6a8a",
    floorDark: "#0b1528",
    spikeA: "#6f96b8",
    spikeB: "#a9cde2",
    peakColors: ["#1f3354", "#2a4368", "#182a48", "#36547c"],
    peakShade: "#0c1830",
    cloudColor: "#cfe0f2",
    cloudDark: "#6f86a6",
    cloudHighlight: "#ffffff",
    updraftTint: "rgba(201,240,255,0.10)",
    updraftEdge: "rgba(201,240,255,0.38)",
    updraftStreak: "#e8fbff",
    warnColor: "#ffe36b",
    boltGlow: "rgba(201,240,255,0.6)",
    shadow: "rgba(4,10,24,0.36)",
    pickupInterval: 4.0,
    dropChance: 0.54,
    updrafts: [
      { x: 42, w: 42, top: 96, bottom: FLOOR_Y, lift: 465 },
      { x: 140, w: 40, top: 108, bottom: FLOOR_Y, lift: 455 },
      { x: 244, w: 44, top: 100, bottom: FLOOR_Y, lift: 470 },
    ],
    clouds: [
      { x: 72, baseY: 108, w: 46, h: 17, vx: 34, phase: 1.0 },
      { x: 212, baseY: 70, w: 48, h: 18, vx: -30, phase: 2.8 },
    ],
    lightning: { interval: 5.0, warn: 0.82, active: 0.22, count: 1 },
    gusts: { interval: 5.2, strength: 86, duration: 1.4 },
    startOrbs: [
      { x: 150, y: 92, type: "shield" },
      { x: 92, y: 146, type: "twin" },
      { x: 246, y: 110, type: "slow" },
    ],
    enemies: [
      {
        type: "rival", homeX: 232, homeY: 88, speed: 44, dir: -1,
        hp: 10, phase: 0.4, name: "VESPER", hudName: "VESPER",
        defeatToast: "VESPER DOWN!", phase2Msg: "VESPER: RIME EDGE!", phase3Msg: "VESPER: WHITEOUT!",
        palette: PAL_VESPER, hurtPalette: PAL_VESPER_HURT,
        colors: ["#bfeaff", "#4f8ab8", "#ffe17a", "#ffffff"],
      },
      {
        type: "vulture", homeX: 170, center: 118, amp: 18, omega: 1.3, phase: 0.8,
        speed: 54, dir: 1, hp: 2, palette: PAL_FROST_VULTURE, hurtPalette: PAL_FROST_VULTURE_HURT,
        colors: ["#d8f2ff", "#8fc0dc", "#9fd8f0", "#ffd447"],
      },
      {
        type: "vulture", homeX: 272, center: 138, amp: 20, omega: 1.45, phase: 2.5,
        speed: 58, dir: -1, hp: 2, palette: PAL_FROST_VULTURE, hurtPalette: PAL_FROST_VULTURE_HURT,
        colors: ["#d8f2ff", "#8fc0dc", "#9fd8f0", "#ffd447"],
      },
    ],
  },
  {
    world: 3,
    stage: 3,
    key: "throne",
    kind: "throne",
    weather: "stratosphere",
    name: "AURORA THRONE",
    subtitle: "Crown of the Aurora Archon",
    introStory: "The Aurora Archon unfolds her ice-crystal wings above the stratosphere throne.",
    clearStory: "The Archon's crown cracks; her Aurora Key falls to Kestrel, opening the way to the Zenith Stronghold.",
    objective: "DEFEAT THE AURORA ARCHON",
    skyBands: ["#0a0c2c", "#111840", "#1a2458", "#253474", "#354a92", "#4e6bb0", "#7b94c8", "#c4d6e8"],
    accent: "#8fe8ff",
    hudBg: "#070a22",
    hudLine: "#3a4a88",
    floorMain: "#2f3f7a",
    floorDark: "#080b20",
    spikeA: "#4c60a8",
    spikeB: "#7c94d8",
    peakColors: ["#141a44", "#1d2860", "#10143a", "#2a3878"],
    peakShade: "#080c24",
    cloudColor: "#8fa4d8",
    cloudDark: "#3c4a82",
    cloudHighlight: "#d8e8ff",
    updraftTint: "rgba(143,232,255,0.10)",
    updraftEdge: "rgba(143,232,255,0.38)",
    updraftStreak: "#c8f4ff",
    warnColor: "#ffe17a",
    boltGlow: "rgba(143,232,255,0.6)",
    shadow: "rgba(3,4,18,0.42)",
    pickupInterval: 3.9,
    dropChance: 0.56,
    updrafts: [
      { x: 44, w: 42, top: 100, bottom: FLOOR_Y, lift: 455 },
      { x: 234, w: 42, top: 108, bottom: FLOOR_Y, lift: 460 },
    ],
    clouds: [
      { x: 72, baseY: 114, w: 46, h: 18, vx: 32, phase: 1.2 },
      { x: 206, baseY: 66, w: 50, h: 19, vx: -26, phase: 3.0 },
    ],
    lightning: null,
    gusts: { interval: 5.4, strength: 86, duration: 1.4 },
    startOrbs: [
      { x: 150, y: 96, type: "shield" },
      { x: 92, y: 148, type: "twin" },
      { x: 244, y: 110, type: "slow" },
    ],
    enemies: [
      {
        type: "boss", homeX: 238, homeY: 90, speed: 40, dir: -1,
        hp: 16, phase: 0.3, name: "AURORA ARCHON", hudName: "ARCHON",
        defeatToast: "ARCHON DOWN!", phase2Msg: "FROST CROWN OPENS!", phase3Msg: "AURORA FURY!",
        palette: PAL_ARCHON, hurtPalette: PAL_ARCHON_HURT,
        colors: ["#9fe8ff", "#3f4fa8", "#ffe17a", "#ff7fb0"],
      },
      {
        type: "scout", homeX: 164, center: 74, amp: 18, omega: 1.85, phase: 0.7,
        speed: 70, dir: 1, palette: PAL_FROST_SCOUT,
        colors: ["#bfefff", "#8fc9e8", "#e8fbff", "#7fd0ff"],
      },
      {
        type: "scout", homeX: 272, center: 132, amp: 20, omega: 1.65, phase: 2.6,
        speed: 76, dir: -1, palette: PAL_FROST_SCOUT_2,
        colors: ["#d6e8ff", "#7fa0e0", "#ffe4a8", "#a8c8ff"],
      },
    ],
  },
  {
    world: 4,
    stage: 1,
    key: "gauntlet",
    kind: "gauntlet",
    weather: "tempest",
    name: "THUNDER GAUNTLET",
    subtitle: "Storm the Zenith Stronghold gate",
    introStory: "The Stronghold gate spits sentinels and dive-bombers through the storm wall.",
    clearStory: "The gate sentinels fall; the inner ramparts lie ahead.",
    objective: "RUN THE GAUNTLET · DEFEAT 5 SENTINELS",
    skyBands: ["#1a1426", "#241a34", "#332242", "#473050", "#5e415e", "#7a5568", "#9b6f72", "#c7987e"],
    accent: "#ffb86b",
    hudBg: "#0d0a18",
    hudLine: "#5a436c",
    floorMain: "#5a4650",
    floorDark: "#120e1c",
    spikeA: "#7a5e66",
    spikeB: "#b08a80",
    peakColors: ["#2a2238", "#392e4c", "#1e182c", "#4b3c5e"],
    peakShade: "#120e1e",
    cloudColor: "#7a688c",
    cloudDark: "#3b304c",
    cloudHighlight: "#b6a0c8",
    updraftTint: "rgba(255,184,107,0.10)",
    updraftEdge: "rgba(255,184,107,0.38)",
    updraftStreak: "#ffe0b8",
    warnColor: "#ffe36b",
    boltGlow: "rgba(255,200,140,0.6)",
    shadow: "rgba(6,4,14,0.40)",
    pickupInterval: 3.8,
    dropChance: 0.58,
    updrafts: [
      { x: 44, w: 42, top: 98, bottom: FLOOR_Y, lift: 465 },
      { x: 224, w: 44, top: 102, bottom: FLOOR_Y, lift: 470 },
    ],
    clouds: [
      { x: 86, baseY: 70, w: 48, h: 18, vx: 30, phase: 0.8 },
      { x: 208, baseY: 128, w: 44, h: 17, vx: -32, phase: 2.4 },
    ],
    lightning: { interval: 4.6, warn: 0.82, active: 0.22, count: 1 },
    gusts: { interval: 5.6, strength: 86, duration: 1.4 },
    startOrbs: [
      { x: 150, y: 90, type: "shield" },
      { x: 92, y: 146, type: "twin" },
      { x: 244, y: 108, type: "rapid" },
    ],
    enemies: [
      {
        type: "scout", homeX: 228, center: 88, amp: 22, omega: 1.6, phase: 0.4,
        speed: 76, dir: -1, palette: PAL_GATE_SCOUT,
        colors: ["#e8c0d8", "#8a5a8a", "#ffb86b", "#ff9f43"],
      },
      {
        type: "vulture", homeX: 196, center: 132, amp: 18, omega: 1.3, phase: 1.1,
        speed: 56, dir: 1, hp: 2, palette: PAL_GATE_VULTURE,
        colors: ["#d8b8c8", "#8a6878", "#c98a6a", "#ffd447"],
      },
      {
        type: "bomber", homeX: 256, baseY: 70, amp: 7, speed: 78, dir: -1,
        bombTimer: 1.9, phase: 0.8, palette: PAL_GATE_BOMBER,
        colors: ["#ffb07a", "#b84a3a", "#ffd447", "#fff1a8"],
      },
      {
        type: "scout", homeX: 264, center: 116, amp: 20, omega: 1.7, phase: 3.0,
        speed: 82, dir: -1, palette: PAL_GATE_SCOUT,
        colors: ["#e8c0d8", "#8a5a8a", "#ffb86b", "#ff9f43"],
      },
      {
        type: "vulture", homeX: 178, center: 84, amp: 20, omega: 1.4, phase: 2.2,
        speed: 58, dir: 1, hp: 2, palette: PAL_GATE_VULTURE,
        colors: ["#d8b8c8", "#8a6878", "#c98a6a", "#ffd447"],
      },
    ],
  },
  {
    world: 4,
    stage: 2,
    key: "rematch",
    kind: "rampart",
    weather: "gale",
    name: "SABLE'S LAST STAND",
    subtitle: "Rematch on the storm ramparts",
    introStory: "Sable the Gale returns with storm-forged wings and two honor vultures.",
    clearStory: "Sable yields the ramparts; only the Zenith Rookery's crown remains.",
    objective: "REMATCH: DEFEAT SABLE THE GALE",
    skyBands: ["#0a1c2a", "#102c3a", "#183e4c", "#225460", "#307078", "#4a9094", "#78b2aa", "#bad8c6"],
    accent: "#ffd76b",
    hudBg: "#081820",
    hudLine: "#2f6a72",
    floorMain: "#2c5a62",
    floorDark: "#08141c",
    spikeA: "#3f6f78",
    spikeB: "#6fa6a2",
    peakColors: ["#12303c", "#1a404c", "#0c2430", "#24525c"],
    peakShade: "#081820",
    cloudColor: "#8fb8b4",
    cloudDark: "#3a5f66",
    cloudHighlight: "#d8f0e8",
    updraftTint: "rgba(255,215,107,0.10)",
    updraftEdge: "rgba(255,215,107,0.38)",
    updraftStreak: "#ffe9b8",
    warnColor: "#ffe36b",
    boltGlow: "rgba(255,215,107,0.55)",
    shadow: "rgba(4,14,18,0.40)",
    pickupInterval: 3.8,
    dropChance: 0.58,
    updrafts: [
      { x: 42, w: 42, top: 96, bottom: FLOOR_Y, lift: 470 },
      { x: 240, w: 44, top: 104, bottom: FLOOR_Y, lift: 475 },
    ],
    clouds: [
      { x: 76, baseY: 112, w: 46, h: 17, vx: 32, phase: 1.0 },
      { x: 212, baseY: 68, w: 48, h: 18, vx: -30, phase: 2.8 },
    ],
    lightning: { interval: 5.2, warn: 0.82, active: 0.22, count: 1 },
    gusts: { interval: 5.0, strength: 92, duration: 1.5 },
    startOrbs: [
      { x: 150, y: 92, type: "shield" },
      { x: 92, y: 148, type: "twin" },
      { x: 246, y: 110, type: "slow" },
    ],
    enemies: [
      {
        type: "rival", homeX: 232, homeY: 86, speed: 46, dir: -1,
        hp: 12, phase: 0.4, name: "SABLE", hudName: "SABLE",
        defeatToast: "SABLE YIELDS!", phase2Msg: "SABLE: GALE STORM!", phase3Msg: "SABLE: LAST STAND!",
        palette: PAL_SABLE_STORM, hurtPalette: PAL_SABLE_HURT,
        colors: ["#ffe17a", "#2f6b7a", "#fff1c4", "#ff8f5a"],
      },
      {
        type: "vulture", homeX: 172, center: 116, amp: 18, omega: 1.3, phase: 0.9,
        speed: 54, dir: 1, hp: 2, palette: PAL_W2_ESCORT,
        colors: ["#a8e6d8", "#4f9aa8", "#ffd76b", "#ff8f6b"],
      },
      {
        type: "vulture", homeX: 274, center: 138, amp: 20, omega: 1.45, phase: 2.5,
        speed: 58, dir: -1, hp: 2, palette: PAL_SABLE_ESCORT,
        colors: ["#ffd76b", "#8a8a5a", "#d9b04a", "#ff8f5a"],
      },
    ],
  },
  {
    world: 4,
    stage: 3,
    key: "zenith",
    kind: "stronghold",
    weather: "zenith",
    name: "ZENITH ROOKERY",
    subtitle: "Crown of the Clockwork Sovereign",
    introStory: "The Clockwork Sovereign rises over the final rookery, its three-phase crown wheeling.",
    clearStory: "The Sovereign's great gear-heart stops; the Aviary's cage of storms breaks open.",
    objective: "DEFEAT THE CLOCKWORK SOVEREIGN",
    skyBands: ["#08060f", "#110b1c", "#1b1029", "#28163a", "#3c1e4e", "#582a62", "#7e3c72", "#b8667a"],
    accent: "#ffd76b",
    hudBg: "#080512",
    hudLine: "#4a3460",
    floorMain: "#3a2548",
    floorDark: "#080510",
    spikeA: "#5a3668",
    spikeB: "#8a5a94",
    peakColors: ["#1a1230", "#251a40", "#120c22", "#332350"],
    peakShade: "#080512",
    cloudColor: "#6a4a80",
    cloudDark: "#332048",
    cloudHighlight: "#a888c0",
    updraftTint: "rgba(255,215,107,0.10)",
    updraftEdge: "rgba(255,215,107,0.38)",
    updraftStreak: "#ffe6c0",
    warnColor: "#ffe36b",
    boltGlow: "rgba(255,200,140,0.65)",
    shadow: "rgba(2,2,10,0.46)",
    pickupInterval: 3.6,
    dropChance: 0.60,
    updrafts: [
      { x: 44, w: 42, top: 100, bottom: FLOOR_Y, lift: 455 },
      { x: 234, w: 42, top: 108, bottom: FLOOR_Y, lift: 460 },
    ],
    clouds: [
      { x: 72, baseY: 114, w: 46, h: 18, vx: 32, phase: 1.2 },
      { x: 206, baseY: 66, w: 50, h: 19, vx: -26, phase: 3.0 },
    ],
    lightning: { interval: 5.0, warn: 0.8, active: 0.22, count: 1 },
    gusts: { interval: 5.2, strength: 90, duration: 1.5 },
    startOrbs: [
      { x: 150, y: 96, type: "shield" },
      { x: 92, y: 148, type: "twin" },
      { x: 244, y: 110, type: "slow" },
    ],
    enemies: [
      {
        type: "boss", homeX: 240, homeY: 88, speed: 42, dir: -1,
        hp: 22, phase: 0.3, name: "CLOCKWORK SOVEREIGN", hudName: "SOVEREIGN",
        defeatToast: "SOVEREIGN FALLS!", phase2Msg: "CROWN II: GEARS OF STORM!", phase3Msg: "CROWN III: LAST CAGE!",
        palette: PAL_SOVEREIGN, hurtPalette: PAL_SOVEREIGN_HURT,
        spriteA: SPR_SOVEREIGN_A, spriteB: SPR_SOVEREIGN_B,
        colors: ["#ffd76b", "#5a2a7a", "#fff1c4", "#ff6b4a"],
      },
      {
        type: "scout", homeX: 164, center: 74, amp: 18, omega: 1.85, phase: 0.7,
        speed: 74, dir: 1, palette: PAL_ZENITH_ESCORT,
        colors: ["#c9a7ff", "#7a5aa8", "#ffd76b", "#ff6b4a"],
      },
      {
        type: "scout", homeX: 272, center: 132, amp: 20, omega: 1.65, phase: 2.6,
        speed: 80, dir: -1, palette: PAL_ZENITH_ESCORT,
        colors: ["#c9a7ff", "#7a5aa8", "#ffd76b", "#ff6b4a"],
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
function mix32(v) {
  let h = v >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
function fmtMul(v) {
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}
function tierCycleTag(c) {
  const n = normalizeCycle(c);
  const label = tierLabelForCycle(n);
  return n >= 4 ? label : `${label} C${n}`;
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

export function createGame({ seed = 1, checkpoint = null, skipTitle = false, progress = null } = {}) {
  let rng;
  let baseSeed = seed;
  let state = "title";
  let phase = "title";
  let level = 1;
  let world = 1;
  let stage = 1;
  let cycle = 1;
  let tuning = cycleTuning(1);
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
  let screenShake = 0;

  let talonCooldown = 0;
  let talonTimer = 0;
  let talonStamp = 0;
  let wardCooldown = 0;
  let wardTimer = 0;
  let wardStamp = 0;
  let tutorialTarget = null;
  let tutorialDone = false;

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
  let phaseTimer = 0;
  let beatTotal = 0;
  let clearBonus = 0;
  let hitCause = "";

  let stageCheckpoint = null;
  let pendingNextCheckpoint = null;
  let restoredCheckpoint = null;
  let titleMenuSel = "new";
  let progressSnapshot = emptyProgress();
  let selectedTierKey = "easy";

  let noticeText = "";
  let noticeColor = "#ffffff";
  let noticeTimer = 0;

  let toastText = "";
  let toastColor = "#ffffff";
  let toastLife = 0;

  const scoreMult = () => (x2Time > 0 ? 2 : 1);
  const pressure = () => tuning.pressureMul;
  const enemyHpFor = (base) => Math.max(1, Math.round(base * tuning.enemyHpMul));
  const clearBonusFor = (base) =>
    Math.round(base * tuning.bonusMul * tuning.scoreMul);

  const addFloat = (x, y, txt, color) => {
    floatTexts.push({ x, y, text: txt, color, life: 0.95, maxLife: 0.95 });
    if (floatTexts.length > 14) floatTexts.splice(0, floatTexts.length - 14);
  };

  const showToast = (txt, color) => {
    toastText = txt;
    toastColor = color || "#ffffff";
    toastLife = 1.5;
  };

  const showNotice = (txt, color, time = 3.2) => {
    noticeText = txt;
    noticeColor = color || "#ffffff";
    noticeTimer = time;
  };

  const makePlayer = () => ({
    x: SPAWN_X,
    y: SPAWN_Y,
    vx: 0,
    vy: 0,
    facing: 1,
    diving: false,
    diveTimer: 0,
    talon: false,
    talonTimer: 0,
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
    const weights = PICKUP_WEIGHTS[clamp(level - 1, 0, PICKUP_WEIGHTS.length - 1)];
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
    for (const e of enemies) {
      if ((e.type === "boss" || e.type === "rival") && e.alive) return e;
    }
    return null;
  };

  // -- Enemy factories ------------------------------------------------------

  const makeEnemy = (def, index) => {
    const baseHp = def.hp || 1;
    const hp = enemyHpFor(baseHp);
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
      hp,
      maxHp: hp,
      talonStamp: -1,
      colors: def.colors || ["#ffd76b", "#ff9f43", "#fff1a8"],
    };
    if (def.type === "boss" || def.type === "rival") {
      e.homeY = def.homeY ?? 92;
      e.y = e.homeY;
      e.phaseNum = 1;
      e.attackTimer = (def.type === "rival" ? 2.4 : 2.6) / pressure();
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
      e.bombTimer = (def.bombTimer ?? 2.0) / pressure();
      e.tx = def.homeX;
      e.ty = e.baseY;
    } else {
      e.center = def.center ?? 100;
      e.amp = def.amp ?? 20;
      e.omega = def.omega ?? 1.4;
      e.phase = def.phase ?? index * 1.3;
      e.speed = (def.speed ?? 60) * pressure();
      e.y = e.center + Math.sin(e.phase) * e.amp;
    }
    e.escort = def.escort === true;
    return e;
  };

  const makeEscort = (boss) => {
    const n = boss.escortsSpawned + 1;
    const w4 = world >= 4;
    const w3 = world === 3;
    const w2 = world === 2;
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
      palette: w4 ? PAL_ZENITH_ESCORT : w3 ? PAL_FROST_SCOUT : w2 ? PAL_W2_ESCORT : PAL_ESCORT,
      colors: w4
        ? ["#c9a7ff", "#7a5aa8", "#ffd76b", "#ff6b4a"]
        : w3
          ? ["#bfefff", "#8fc9e8", "#e8fbff", "#7fd0ff"]
          : w2
            ? ["#a8e6d8", "#4f9aa8", "#ffd76b", "#ff8f6b"]
            : ["#8b74c4", "#594391", "#ffb86b", "#ff6b4a"],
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
    talonCooldown = 0;
    talonTimer = 0;
    wardCooldown = 0;
    wardTimer = 0;
  };

  const startLevel = (n) => {
    level = clamp(n, 1, TOTAL_LEVELS);
    cfg = LEVELS[level - 1];
    world = cfg.world;
    stage = cfg.stage;
    tuning = cycleTuning(cycle);
    phase = "intro";
    introTimer = level === 4 || level === 7 ? 2.2 : 1.7;
    phaseTimer = 0;
    beatTotal = 0;
    clearBonus = 0;
    hitCause = "";
    pendingNextCheckpoint = null;
    screenShake = 0;
    hitFlash = 0;
    tutorialTarget = null;
    tutorialDone = false;
    noticeTimer = 0;
    noticeText = "";

    const stageSeed = (mix32(((baseSeed >>> 0) ^ Math.imul(world * 10 + stage, 0x9e3779b9)) >>> 0) || 1) >>> 0;
    rng = createRng(mixCycleSeed(stageSeed, cycle));

    enemies = cfg.enemies.map((d, i) => makeEnemy(d, i));
    pickups = cfg.startOrbs.map((o, i) => makePickup(o.x, o.y, o.type, i));
    updrafts = cfg.updrafts.map((u) => ({ ...u }));
    clouds = cfg.clouds.map((c) => ({ ...c, y: c.baseY }));
    strikes = [];
    particles = [];
    floatTexts = [];

    if (cfg.tutorialTalon || cfg.tutorialWard) {
      const isWard = Boolean(cfg.tutorialWard);
      tutorialTarget = {
        x: 176,
        y: 98,
        t: 0,
        timer: isWard ? 13 : 11,
        alive: true,
        radius: 15,
        verb: isWard ? "Y" : "X",
        label: isWard ? "WARD WISP" : "TRAINING WISP",
      };
      if (isWard) {
        showNotice("NEW VERB: Y TALON WARD — PULSE THE WARD WISP", "#ffe17a", 4.2);
      } else {
        showNotice("NEW VERB: X TALON DASH — SLASH THE TRAINING WISP", "#a8f0c4", 4.2);
      }
    }

    pickupTimer = cfg.pickupInterval;
    stormTimer = cfg.lightning ? (cfg.lightning.interval * 0.7) / pressure() : Infinity;
    gustTimer = cfg.gusts ? (cfg.gusts.interval * 0.85) / pressure() : Infinity;
    gustActive = 0;
    gustDir = 1;
    toastLife = 0;
    resetPlayer();
    message = cfg.introStory;

    stageCheckpoint = {
      v: 1,
      seed: baseSeed,
      level,
      world,
      stage,
      cycle,
      score,
      lives,
    };
  };

  const validateCheckpoint = (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > TOTAL_LEVELS) return null;
    const def = LEVELS[levelN - 1];
    if (Number(raw.world) !== def.world || Number(raw.stage) !== def.stage) return null;
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > 99999999) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > MAX_LIVES) return null;
    const cycleN = raw.cycle == null ? 1 : normalizeCycle(raw.cycle);
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: def.world,
      stage: def.stage,
      cycle: cycleN,
      score: Math.floor(scoreN),
      lives: livesN,
    };
  };

  const applyCheckpoint = (cp) => {
    baseSeed = cp.seed;
    cycle = normalizeCycle(cp.cycle == null ? 1 : cp.cycle);
    selectedTierKey = tierKeyForCycle(cycle);
    tuning = cycleTuning(cycle);
    score = cp.score;
    lives = cp.lives;
    state = "playing";
    restoredCheckpoint = null;
    pendingNextCheckpoint = null;
    startLevel(cp.level);
  };

  const resetAll = (seedValue) => {
    baseSeed = seedValue;
    rng = createRng(seedValue);
    state = "title";
    phase = "title";
    level = 1;
    world = 1;
    stage = 1;
    cycle = 1;
    tuning = cycleTuning(1);
    cfg = LEVELS[0];
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    titleT = 0;
    message = "";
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
    noticeText = "";
    noticeColor = "#ffffff";
    noticeTimer = 0;
    introTimer = 0;
    phaseTimer = 0;
    beatTotal = 0;
    clearBonus = 0;
    hitCause = "";
    hitFlash = 0;
    screenShake = 0;
    invuln = 0;
    flapCooldown = 0;
    diveCooldown = 0;
    flapAnim = 0;
    diveHoldLock = 0;
    talonCooldown = 0;
    talonTimer = 0;
    talonStamp = 0;
    wardCooldown = 0;
    wardTimer = 0;
    wardStamp = 0;
    tutorialTarget = null;
    tutorialDone = false;
    player = makePlayer();
    stageCheckpoint = null;
    pendingNextCheckpoint = null;
    restoredCheckpoint = null;
    titleMenuSel = "new";
  };

  const startCycleForTier = (tierKey) => {
    const key = normalizeTierKey(tierKey) || "easy";
    if (key === "ascend") return ascendStartCycle(progressSnapshot);
    return standardTierCycle(key) || 1;
  };

  const canContinueCheckpoint = () =>
    Boolean(restoredCheckpoint) &&
    tierKeyForCycle(restoredCheckpoint.cycle) === selectedTierKey &&
    isTierUnlocked(selectedTierKey, progressSnapshot);

  const reset = (newSeed = 1, options = {}) => {
    const opts = options || {};
    resetAll(newSeed);
    progressSnapshot = normalizeProgress(opts.progress);
    const cp = validateCheckpoint(opts.checkpoint);
    restoredCheckpoint = cp;
    selectedTierKey = cp ? tierKeyForCycle(cp.cycle) : "easy";
    if (cp) {
      level = cp.level;
      world = cp.world;
      stage = cp.stage;
      cycle = cp.cycle;
      tuning = cycleTuning(cp.cycle);
      cfg = LEVELS[cp.level - 1];
      score = cp.score;
      lives = cp.lives;
      titleMenuSel = "continue";
    } else {
      titleMenuSel = "new";
    }
    if (opts.skipTitle === true) {
      if (cp) {
        applyCheckpoint(cp);
      } else {
        if (!isTierUnlocked(selectedTierKey, progressSnapshot)) {
          selectedTierKey = "easy";
        }
        state = "playing";
        cycle = startCycleForTier(selectedTierKey);
        tuning = cycleTuning(cycle);
        startLevel(1);
      }
    } else {
      state = "title";
      message = "Kestrel vs. the Clockwork Aviary";
    }
  };

  const startRun = () => {
    const key = normalizeTierKey(selectedTierKey) || "easy";
    if (!isTierUnlocked(key, progressSnapshot)) return;
    if (restoredCheckpoint && titleMenuSel === "continue" && canContinueCheckpoint()) {
      const cp = restoredCheckpoint;
      resetAll(cp.seed);
      applyCheckpoint(cp);
      selectedTierKey = key;
      return;
    }
    const runSeed = baseSeed;
    const startCycle = startCycleForTier(key);
    resetAll(runSeed);
    selectedTierKey = key;
    titleMenuSel = "new";
    cycle = startCycle;
    tuning = cycleTuning(cycle);
    state = "playing";
    startLevel(1);
  };

  // -- Damage / pickups / scoring ------------------------------------------

  const breakShield = (srcX, srcY) => {
    shieldTime = 0;
    invuln = 1.0;
    hitFlash = 0.25;
    screenShake = Math.max(screenShake, 0.18);
    player.diving = false;
    player.diveTimer = 0;
    player.talon = false;
    player.talonTimer = 0;
    const away = player.x < srcX ? -1 : 1;
    player.vx = away * 80;
    player.vy = -95;
    spawnFeathers(player.x, player.y, PICKUP_DEFS.shield.colors, 12, 95);
    addFloat(player.x, player.y - 18, "SHIELD BROKEN", "#8fe8ff");
    showToast("FEATHER SHIELD BROKEN", "#8fe8ff");
  };

  const spawnExplosion = (x, y, colors, count, power) => {
    spawnFeathers(x, y, colors, count, power);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * power * (0.5 + (i % 3) * 0.25),
        vy: Math.sin(a) * power * (0.5 + (i % 3) * 0.25) - 20,
        life: 0.45 + (i % 4) * 0.08,
        maxLife: 0.8,
        color: i % 2 === 0 ? "#fff1a8" : "#ff8a4a",
        size: 2 + (i % 2),
        grav: 36,
      });
    }
    if (particles.length > 190) particles.splice(0, particles.length - 190);
  };

  const loseLife = (cause) => {
    lives -= 1;
    hitFlash = 0.6;
    screenShake = Math.max(screenShake, 0.55);
    hitCause = cause || "STRUCK IN THE SKY";
    player.diving = false;
    player.diveTimer = 0;
    player.talon = false;
    player.talonTimer = 0;
    player.vx *= 0.25;
    player.vy = Math.max(player.vy, -40);
    spawnExplosion(player.x, player.y, PLAYER_COLORS.concat(["#ff8a4a", "#fff1a8"]), 22, 125);
    if (lives <= 0) {
      lives = 0;
      phase = "dying";
      phaseTimer = DYING_TIME;
      beatTotal = DYING_TIME;
      message = `KESTREL DOWN: ${hitCause}`;
      return true;
    }
    phase = "hit";
    phaseTimer = HIT_HOLD_TIME;
    beatTotal = HIT_HOLD_TIME;
    message = `${hitCause} — ${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT`;
    return true;
  };

  // Returns true when the player was sent back to spawn (skip other hits).
  const hurtPlayer = (srcX, srcY, cause) => {
    if (invuln > 0) return false;
    if (shieldTime > 0) {
      breakShield(srcX, srcY);
      return false;
    }
    return loseLife(cause);
  };

  const resetRound = (invulnTime) => {
    player.x = SPAWN_X;
    player.y = SPAWN_Y;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.diving = false;
    player.diveTimer = 0;
    player.talon = false;
    player.talonTimer = 0;
    invuln = invulnTime;
    flapCooldown = 0;
    diveCooldown = 0;
    flapAnim = 0;
    diveHoldLock = 0;
    talonCooldown = Math.min(talonCooldown, 0.4);
    wardTimer = 0;
    wardCooldown = Math.max(wardCooldown, 0.6);
    strikes = [];
    gustActive = 0;
    for (const e of enemies) {
      if (!e.alive) continue;
      e.t = 0;
      e.dir = e.dir0;
      e.x = e.homeX;
      e.hurt = 0;
      if (e.type === "boss" || e.type === "rival") {
        e.y = e.homeY;
        e.swoop = false;
        e.swoopT = 0;
        e.attackTimer = 2.2 / pressure();
        e.invuln = 0.6;
      } else if (e.type === "bomber") {
        e.y = e.baseY;
        e.swoopState = "none";
        e.swoopT = 0;
        e.bombTimer = 1.8 / pressure();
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
    const base = e.scoreValue || ENEMY_SCORE[e.type] || 100;
    const isBig = e.type === "boss" || e.type === "rival";
    const diveBonus = fromDive && !isBig;
    const pts = Math.round(base * (diveBonus ? 1.5 : 1) * scoreMult() * tuning.scoreMul);
    score += pts;
    addFloat(
      e.x,
      e.y - 14,
      isBig ? `+${pts} ${e.type === "rival" ? "RIVAL!" : "TYRANT!"}` : diveBonus ? `+${pts} DIVE!` : `+${pts}`,
      isBig ? "#ffb86b" : diveBonus ? "#fff1a8" : "#ffd76b"
    );
    spawnExplosion(e.x, e.y, e.colors, isBig ? 40 : 18, isBig ? 155 : 108);
    hitFlash = Math.max(hitFlash, isBig ? 0.5 : 0.2);
    if (isBig) screenShake = Math.max(screenShake, 0.4);

    if (isBig) {
      showToast(e.defeatToast || "BOSS DOWN!", e.type === "rival" ? "#8ff0c4" : "#ffb86b");
      scatterEscorts(e);
      spawnPickup(e.x - 14, e.y, "life");
      spawnPickup(e.x + 14, e.y + 6, "shield");
    } else if (rng.chance(cfg.dropChance)) {
      spawnPickup(e.x, e.y, null);
    }
  };

  const damageEnemy = (e, fromDive, fromTalon = false) => {
    if (!e.alive) return;
    const mult = scoreMult();
    const isBig = e.type === "boss" || e.type === "rival";
    const dmgBase = fromTalon ? 1 + (e.type === "vulture" ? 1 : 0) : player.diving ? 2 : 1;
    const dmg = dmgBase + (twinTime > 0 ? 1 : 0);
    e.hp = Math.max(0, e.hp - dmg);
    e.hurt = 0.4;
    e.hitFlash = 0.25;
    if (isBig) e.invuln = 0.55;
    if (e.hp <= 0) {
      killEnemy(e, fromDive || player.diving);
      return;
    }
    const pts = Math.round((isBig ? 50 : 25) * mult * tuning.scoreMul);
    score += pts;
    const burstColors = isBig
      ? [e.colors[0] || "#ffd447", "#ffffff", "#ffd76b"]
      : e.type === "vulture"
        ? ["#b9ccd8", "#ffd447", "#ffffff"]
        : [e.colors[0] || "#ffd76b", "#fff1a8", "#ffffff"];
    spawnFeathers(e.x, e.y, burstColors, isBig ? 8 : 10, 80);
    const label = fromTalon
      ? "TALON HIT!"
      : isBig
        ? dmg > 1
          ? "TWIN HIT!"
          : "HIT!"
        : e.type === "vulture"
          ? "ARMOR CRACKED"
          : dmg > 1
            ? "TWIN HIT!"
            : "HIT!";
    addFloat(e.x, e.y - (isBig ? 24 : 14), label, "#fff1a8");
  };

  const collectPickup = (p) => {
    const def = PICKUP_DEFS[p.type] || PICKUP_DEFS.shield;
    const mult = scoreMult();
    const bonus = tuning.bonusMul;
    let msg = def.name;
    if (p.type === "shield") shieldTime = SHIELD_TIME * bonus;
    else if (p.type === "rapid") rapidTime = RAPID_TIME * bonus;
    else if (p.type === "twin") twinTime = TWIN_TIME * bonus;
    else if (p.type === "x2") x2Time = X2_TIME * bonus;
    else if (p.type === "slow") slowTime = SLOW_TIME * bonus;
    else if (p.type === "life") {
      if (lives < MAX_LIVES) {
        lives += 1;
        msg = "+1 LIFE";
      } else {
        msg = "LIVES FULL";
      }
    }
    const pts = Math.round(50 * mult * tuning.scoreMul);
    score += pts;
    spawnFeathers(p.x, p.baseY, def.colors, 12, 85);
    addFloat(p.x, p.baseY - 14, `${msg} +${pts}`, def.color);
    showToast(msg, def.color);
  };

  const updateParticles = (dt) => {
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
  };

  const slashTutorialTarget = () => {
    if (!tutorialTarget || !tutorialTarget.alive) return;
    tutorialTarget.alive = false;
    tutorialDone = true;
    const isWard = tutorialTarget.verb === "Y";
    const pts = Math.round((isWard ? 140 : 120) * scoreMult() * tuning.scoreMul);
    score += pts;
    const colors = isWard
      ? ["#ffe17a", "#fff6d8", "#8fe8ff"]
      : ["#a8f0c4", "#e8fff0", "#ffd76b"];
    spawnExplosion(tutorialTarget.x, tutorialTarget.y, colors, 14, 88);
    const msg = isWard ? "WARD MASTERED!" : "TALON MASTERED!";
    addFloat(tutorialTarget.x, tutorialTarget.y - 16, `${msg} +${pts}`, isWard ? "#ffe17a" : "#a8f0c4");
    showToast(msg, isWard ? "#ffe17a" : "#a8f0c4");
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
    if (e.type === "boss" || e.type === "rival") return { dx: 19, dy: 14, dyUp: 5 };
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
    if (noticeTimer > 0) noticeTimer -= dt;
    if (screenShake > 0) screenShake = Math.max(0, screenShake - dt);
    if (talonCooldown > 0) talonCooldown -= dt;
    if (wardCooldown > 0) wardCooldown -= dt;
    if (wardTimer > 0) wardTimer -= dt;
    if (talonTimer > 0) {
      talonTimer -= dt;
      if (talonTimer <= 0) {
        player.talon = false;
        player.talonTimer = 0;
      }
    }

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
        gustTimer = cfg.gusts.interval / pressure();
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
        stormTimer = (cfg.lightning.interval * (0.85 + rng.next() * 0.3)) / pressure();
      }
    }

    // ---- Moving storm clouds ----
    for (const c of clouds) {
      c.x += c.vx * pressure() * worldDt;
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
            const sentBack = hurtPlayer(s.x, player.y, "LIGHTNING STRIKE");
            if (phase !== "combat") return;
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
          const sentBack = hurtPlayer(c.x + c.w / 2, c.y + c.h / 2, "STORM CLOUD");
          if (phase !== "combat") return;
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
          const p = pressure();
          e.x += Math.sign(dx) * Math.min(Math.abs(dx), 90 * p * worldDt);
          e.y += Math.min(155 * p * worldDt, Math.max(0, e.ty - e.y));
          if (e.y >= e.ty - 0.5 || e.swoopT > 1.25) e.swoopState = "up";
        } else {
          e.y -= 88 * pressure() * worldDt;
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
            e.bombTimer = (2.3 + rng.next() * 1.4) / pressure();
          }
        }
      } else if (e.type === "boss" || e.type === "rival") {
        e.t += worldDt;
        const p = pressure();
        const third = e.maxHp / 3;
        const newPhase = e.hp > e.maxHp - third ? 1 : e.hp > third ? 2 : 3;
        if (newPhase !== e.phaseNum) {
          e.phaseNum = newPhase;
          e.attackTimer = Math.min(e.attackTimer, 0.9 / p);
          spawnFeathers(e.x, e.y, e.colors, 16, 100);
          const msg =
            newPhase === 2
              ? e.phase2Msg || "ROOST STIRS!"
              : e.phase3Msg || "ECLIPSE FURY!";
          addFloat(e.x, e.y - 24, msg, "#ffb86b");
          if (e.escortsSpawned < 2) makeEscort(e);
        }
        if (!e.swoop) {
          const speed = (e.type === "rival" ? 38 : 32 + e.phaseNum * 11) * p;
          e.x += e.dir * speed * worldDt;
          const margin = e.type === "rival" ? 78 : 70;
          if (e.x < margin) {
            e.x = margin;
            e.dir = 1;
          } else if (e.x > W - margin) {
            e.x = W - margin;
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
              e.attackTimer = (e.type === "rival" ? 3.4 : 4.2) / p;
            } else if (e.phaseNum === 2) {
              if (rng.chance(0.5)) {
                startSwoop(e);
              } else {
                const skew = (rng.next() - 0.5) * 32;
                spawnStrike(player.x + skew, 0.78);
                e.attackTimer = (e.type === "rival" ? 2.8 : 3.2) / p;
              }
            } else {
              if (rng.chance(0.45)) {
                startSwoop(e);
              } else {
                spawnStrike(player.x, 0.72);
                spawnStrike(clamp(player.x + (rng.chance(0.5) ? 40 : -40), 24, W - 24), 0.9);
                e.attackTimer = 2.6 / p;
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
            e.attackTimer = (e.phaseNum === 3 ? 2.2 : e.phaseNum === 2 ? 2.9 : 3.6) / p;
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

    // X: Talon Dash (World 2 mastery verb) — forward duel slash with brief guard.
    if (world >= 2 && isHit(input, X) && talonCooldown <= 0 && !player.talon) {
      player.talon = true;
      player.talonTimer = TALON_TIME;
      talonTimer = TALON_TIME;
      talonStamp += 1;
      talonCooldown = TALON_COOLDOWN;
      player.diving = false;
      player.diveTimer = 0;
      player.vx = player.facing * TALON_SPEED;
      player.vy = Math.min(player.vy, -18);
      invuln = Math.max(invuln, 0.3);
      flapAnim = 0;
      addFloat(player.x, player.y - 18, "TALON!", "#a8f0c4");
      spawnFeathers(
        player.x + player.facing * 12,
        player.y,
        ["#a8f0c4", "#e8fff0", "#ffd76b"],
        6,
        46
      );
    }

    // Y: Talon Ward (World 3 mastery verb) — guarded pulse that deflects a hit
    // and batters nearby rivals. Optional; A/B alone still clears the campaign.
    if (world >= 3 && isHit(input, Y) && wardCooldown <= 0 && wardTimer <= 0) {
      wardTimer = WARD_TIME;
      wardCooldown = WARD_COOLDOWN;
      wardStamp += 1;
      invuln = Math.max(invuln, WARD_INVULN);
      player.diving = false;
      player.diveTimer = 0;
      addFloat(player.x, player.y - 20, "WARD!", "#ffe17a");
      spawnFeathers(player.x, player.y, ["#ffe17a", "#fff6d8", "#8fe8ff"], 12, 70);
      for (const e of enemies) {
        if (!e.alive || e.wardStamp === wardStamp) continue;
        if ((e.type === "boss" || e.type === "rival") && e.invuln > 0) continue;
        const ex = e.x - player.x;
        const ey = e.y - player.y;
        if (Math.sqrt(ex * ex + ey * ey) <= WARD_RADIUS) {
          e.wardStamp = wardStamp;
          damageEnemy(e, false, false);
        }
      }
      if (tutorialTarget && tutorialTarget.alive && tutorialTarget.verb === "Y") {
        const tx = tutorialTarget.x - player.x;
        const ty = tutorialTarget.y - player.y;
        if (Math.sqrt(tx * tx + ty * ty) <= WARD_RADIUS + 18) {
          slashTutorialTarget();
        }
      }
    }

    // Vertical motion.
    if (player.talon) {
      player.vx = player.facing * TALON_SPEED;
      player.vy = Math.min(55, player.vy + GRAVITY * 0.18 * dt);
    } else if (player.diving) {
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

    // Talon slash hits along the dash path.
    if (player.talon && world >= 2) {
      for (const e of enemies) {
        if (!e.alive || e.talonStamp === talonStamp) continue;
        if ((e.type === "boss" || e.type === "rival") && e.invuln > 0) continue;
        const dx = (e.x - player.x) * player.facing;
        const dy = e.y - player.y;
        if (dx >= -8 && dx <= TALON_RANGE_X && Math.abs(dy) <= TALON_RANGE_Y) {
          e.talonStamp = talonStamp;
          damageEnemy(e, false, true);
        }
      }
      if (tutorialTarget && tutorialTarget.alive && tutorialTarget.verb !== "Y") {
        const dx = (tutorialTarget.x - player.x) * player.facing;
        const dy = tutorialTarget.y - player.y;
        if (dx >= -10 && dx <= 46 && Math.abs(dy) <= 24) {
          slashTutorialTarget();
        }
      }
    }

    // Floor: spike bank below FLOOR_Y.
    if (player.y + PLAYER_HH >= FLOOR_Y) {
      player.y = FLOOR_Y - PLAYER_HH;
      if (invuln <= 0) {
        loseLife("SPIKE BANK");
        if (phase !== "combat") return;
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
          if (phase !== "combat") return;
          player.vy = -122;
          player.diving = false;
          player.diveTimer = 0;
          invuln = Math.max(invuln, 0.35);
          flapAnim = 0.12;
        } else {
          const cause =
            e.type === "bomber"
              ? "DIVE-BOMBER RAM"
              : e.type === "vulture"
                ? "VULTURE STRIKE"
                : e.type === "rival"
                  ? `${e.name || "RIVAL"} STRIKE`
                  : e.type === "boss"
                    ? `${e.name || "BOSS"} STRIKE`
                    : "RIVAL COLLISION";
          const sentBack = hurtPlayer(e.x, e.y, cause);
          if (phase !== "combat") return;
          if (sentBack) {
            justReset = true;
            break;
          }
          invuln = Math.max(invuln, 0.35);
        }
      }
    }

    // ---- Tutorial wisp (World 2-1 safe verb intro) ----
    if (tutorialTarget && tutorialTarget.alive) {
      tutorialTarget.t += worldDt;
      tutorialTarget.timer -= dt;
      tutorialTarget.x = 176 + Math.sin(tutorialTarget.t * 1.2) * 34;
      tutorialTarget.y = 96 + Math.sin(tutorialTarget.t * 1.6 + 0.5) * 18;
      if (tutorialTarget.timer <= 0) {
        tutorialTarget.alive = false;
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
    updateParticles(dt);

    // ---- Level clear check ----
    if (aliveCount() === 0 && phase === "combat") {
      clearBonus = clearBonusFor(150 + level * 100 + lives * 50);
      score += clearBonus;
      beatTotal = 0;
      if (level === TOTAL_LEVELS) {
        phase = "campaignclear";
        phaseTimer = CAMPAIGN_CLEAR_TIME;
        beatTotal = CAMPAIGN_CLEAR_TIME;
        const next = nextCycle(cycle);
        pendingNextCheckpoint = {
          v: 1,
          seed: baseSeed,
          level: 1,
          world: 1,
          stage: 1,
          cycle: next,
          score,
          lives: Math.max(1, lives),
        };
        message = `Cycle ${cycle} clear — ${cfg.clearStory}`;
        showToast(`CAMPAIGN CLEAR +${clearBonus}`, cfg.accent);
      } else if (stage === 3) {
        const clearInfo = WORLD_CLEARS[world];
        phase = "worldclear";
        phaseTimer = WORLD_CLEAR_TIME;
        beatTotal = WORLD_CLEAR_TIME;
        message = (clearInfo && clearInfo.message) || `World ${world} clear — ${cfg.clearStory}`;
        showToast(`WORLD ${world} CLEAR +${clearBonus}`, cfg.accent);
      } else {
        phase = "clear";
        phaseTimer = STAGE_CLEAR_TIME;
        beatTotal = STAGE_CLEAR_TIME;
        message = `${cfg.name} cleared!`;
        showToast(`SKY CLEARED +${clearBonus}`, cfg.accent);
      }
      for (let i = 0; i < 18; i++) {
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
      if (input) {
        const dx = (isHit(input, RIGHT) ? 1 : 0) - (isHit(input, LEFT) ? 1 : 0);
        if (dx !== 0) {
          const idx = TIERS.findIndex((t) => t.key === selectedTierKey);
          const cur = idx >= 0 ? idx : 0;
          selectedTierKey = TIERS[(cur + dx + TIERS.length) % TIERS.length].key;
        }
        if (restoredCheckpoint) {
          const feasible = canContinueCheckpoint();
          const toggle =
            isHit(input, UP) ||
            isHit(input, DOWN) ||
            isHit(input, X) ||
            isHit(input, Y);
          if (toggle && feasible) {
            titleMenuSel = titleMenuSel === "continue" ? "new" : "continue";
          }
          if (!feasible) titleMenuSel = "new";
        }
      }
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

    if (phase === "hit" || phase === "dying") {
      updateParticles(dt);
      if (hitFlash > 0) hitFlash -= dt;
      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt);
      if (toastLife > 0) toastLife -= dt;
      if (noticeTimer > 0) noticeTimer -= dt;
      phaseTimer -= dt;
      if (phaseTimer <= 0) {
        if (phase === "hit") {
          resetRound(1.45);
          phase = "combat";
          hitCause = "";
          message = "";
        } else {
          state = "over";
          message = OVER_MESSAGE;
        }
      }
      return;
    }

    if (phase === "clear" || phase === "worldclear" || phase === "campaignclear") {
      updateParticles(dt);
      if (hitFlash > 0) hitFlash -= dt;
      if (screenShake > 0) screenShake = Math.max(0, screenShake - dt);
      if (toastLife > 0) toastLife -= dt;
      if (noticeTimer > 0) noticeTimer -= dt;
      phaseTimer -= dt;
      const beatElapsed = beatTotal - phaseTimer;
      const hitAny =
        isHit(input, A) || isHit(input, B) || isHit(input, X) || isHit(input, Y);
      const skipDelay = phase === "campaignclear" ? CAMPAIGN_SKIP_DELAY : CLEAR_SKIP_DELAY;
      const skip = hitAny && beatElapsed >= skipDelay;
      if (phaseTimer <= 0 || skip) {
        if (phase === "clear" || phase === "worldclear") {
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
    } else if (theme.weather === "monsoon") {
      // Rain-washed teal sky with slanting monsoon streaks and mist curtains.
      for (let i = 0; i < 34; i++) {
        const sp = 150 + (i % 4) * 26;
        const yy = HUD_H + mod(i * 61 + elapsed * sp, H - HUD_H + 16);
        const xx = mod(i * 97 + elapsed * 26 - yy * 0.2, W + 30) - 15;
        rect(ctx, xx, yy, 1, 5, i % 3 === 0 ? "rgba(200,255,236,0.32)" : "rgba(160,230,214,0.18)");
      }
      for (let i = 0; i < 4; i++) {
        const mx = mod(i * 113 + elapsed * (4 + i * 2), W + 100) - 50;
        rect(ctx, mx, 70 + i * 30, 44 + i * 8, 1, "rgba(220,255,244,0.14)");
      }
      for (let i = 0; i < 3; i++) {
        const w = 70 - i * 10;
        const x = mod(i * 149 + 24 - elapsed * (7 + i * 3), W + 140) - 60;
        drawCloudPuff(ctx, x, 54 + i * 28, w, 17, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
    } else if (theme.weather === "aurora") {
      // Deep polar night with ribbon aurora and bright rain-swept stars.
      for (let i = 0; i < 40; i++) {
        const sx = (i * 71 + 13) % W;
        const sy = HUD_H + 2 + ((i * 41 + 7) % 108);
        const tw = Math.floor(elapsed * 2 + i * 0.5) % 5 === 0;
        rect(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, i % 4 === 0 ? "#a8f0c4" : tw ? "#f2fbff" : "#7f9ec4");
      }
      for (let band = 0; band < 3; band++) {
        for (let x = 0; x < W; x += 4) {
          const yy =
            50 +
            band * 20 +
            Math.sin(x * 0.025 + elapsed * (0.5 + band * 0.16) + band * 1.7) * 12;
          const h = 5 + Math.sin(x * 0.04 + elapsed * 0.8 + band) * 2;
          rect(
            ctx,
            x,
            yy,
            4,
            Math.max(2, h),
            band === 0
              ? "rgba(143,240,196,0.16)"
              : band === 1
                ? "rgba(127,231,255,0.14)"
                : "rgba(201,167,255,0.11)"
          );
        }
      }
      for (let i = 0; i < 2; i++) {
        const w = 88 - i * 16;
        const x = mod(i * 173 + elapsed * (9 + i * 4), W + 120) - 60;
        drawCloudPuff(ctx, x, 108 + i * 26, w, 18, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
    } else if (theme.weather === "cyclone") {
      // Storm eye vortex spinning over the rookery.
      for (let i = 0; i < 44; i++) {
        const sx = (i * 73 + 19) % W;
        const sy = HUD_H + 2 + ((i * 37 + 11) % 120);
        const tw = Math.floor(elapsed * 2 + i * 0.7) % 6 === 0;
        rect(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, i % 5 === 0 ? "#7fe7ff" : tw ? "#f2ecff" : "#7f79c4");
      }
      const ex = 160;
      const ey = 96;
      for (let ring = 0; ring < 5; ring++) {
        const r = 24 + ring * 15;
        for (let k = 0; k < 22; k++) {
          const a = (k / 22) * Math.PI * 2 + elapsed * (0.35 - ring * 0.04);
          rect(
            ctx,
            ex + Math.cos(a) * r,
            ey + Math.sin(a) * r * 0.55,
            4,
            2,
            ring % 2 === 0 ? "rgba(127,231,255,0.20)" : "rgba(138,106,168,0.24)"
          );
        }
      }
      for (let i = 0; i < 3; i++) {
        const w = 76 - i * 12;
        const x = mod(i * 151 + elapsed * (14 + i * 5), W + 140) - 60;
        drawCloudPuff(ctx, x, 52 + i * 28, w, 18, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
    } else if (theme.weather === "frost") {
      // High-altitude frost haze, pale sun dog and drifting snow.
      drawDisc(ctx, 62, 54, 18, "rgba(232,246,255,0.16)");
      drawDisc(ctx, 62, 54, 10, "#e8fbff");
      drawDisc(ctx, 62, 54, 5, "#ffffff");
      for (let i = 0; i < 38; i++) {
        const sp = 16 + (i % 5) * 7;
        const yy = HUD_H + mod(i * 47 + elapsed * sp, H - HUD_H + 10);
        const xx = mod(i * 83 + Math.sin(elapsed * 0.6 + i) * 14, W + 20) - 10;
        const sz = i % 4 === 0 ? 2 : 1;
        rect(ctx, xx, yy, sz, sz, i % 3 === 0 ? "rgba(255,255,255,0.55)" : "rgba(200,235,255,0.32)");
      }
      for (let i = 0; i < 3; i++) {
        const w = 72 - i * 12;
        const x = mod(i * 139 + elapsed * (6 + i * 3), W + 140) - 60;
        drawCloudPuff(ctx, x, 58 + i * 32, w, 16, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
      for (let i = 0; i < 5; i++) {
        const wy = 52 + i * 28;
        const wx = mod(i * 71 + elapsed * (18 + i * 4), W + 60) - 30;
        rect(ctx, wx, wy, 38 + (i % 3) * 10, 1, "rgba(232,250,255,0.14)");
      }
    } else if (theme.weather === "blizzard") {
      // Driving whiteout snow and pale aurora bands.
      for (let band = 0; band < 2; band++) {
        for (let x = 0; x < W; x += 6) {
          const yy = 46 + band * 22 + Math.sin(x * 0.03 + elapsed * (0.5 + band * 0.2) + band * 2.1) * 10;
          rect(ctx, x, yy, 6, 4, band === 0 ? "rgba(201,240,255,0.13)" : "rgba(168,200,255,0.10)");
        }
      }
      for (let i = 0; i < 30; i++) {
        const sp = 70 + (i % 6) * 16;
        const yy = HUD_H + mod(i * 43 + elapsed * sp, H - HUD_H + 20);
        const xx = mod(i * 91 - elapsed * sp * 1.7 - yy * 0.4, W + 60) - 30;
        rect(ctx, xx, yy, 1, 4, i % 4 === 0 ? "rgba(240,252,255,0.50)" : "rgba(201,232,255,0.28)");
      }
      for (let i = 0; i < 4; i++) {
        const w = 96 - i * 10;
        const x = mod(i * 127 + elapsed * (26 + i * 6), W + 160) - 80;
        drawCloudPuff(ctx, x, 50 + i * 26, w, 18, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
      for (let i = 0; i < 18; i++) {
        const yy = HUD_H + mod(i * 53 + elapsed * 150, H - HUD_H + 12);
        const xx = mod(i * 103 - elapsed * 190 - yy * 0.5, W + 40) - 20;
        rect(ctx, xx, yy, 8, 1, "rgba(240,252,255,0.18)");
      }
    } else if (theme.weather === "stratosphere") {
      // Edge of space: high stars, planet-limb glow and crystal wisps.
      for (let i = 0; i < 58; i++) {
        const sx = (i * 67 + 11) % W;
        const sy = HUD_H + 2 + ((i * 43 + 9) % 128);
        const tw = Math.floor(elapsed * 2 + i * 0.5) % 6 === 0;
        const sz = tw ? 2 : 1;
        rect(ctx, sx, sy, sz, sz, i % 6 === 0 ? "#ffe17a" : tw ? "#ffffff" : "#9fb0e8");
      }
      drawDisc(ctx, 250, 64, 30, "rgba(143,232,255,0.12)");
      drawDisc(ctx, 250, 64, 18, "rgba(180,240,255,0.35)");
      drawDisc(ctx, 250, 64, 12, "#d8f8ff");
      for (let i = 0; i < 12; i++) {
        const yy = 150 + i * 5;
        const half = 80 + i * 12;
        rect(ctx, 160 - half, yy, half * 2, 4, i % 2 === 0 ? "rgba(123,148,200,0.13)" : "rgba(196,214,232,0.10)");
      }
      for (let i = 0; i < 3; i++) {
        const w = 58 - i * 8;
        const x = mod(i * 157 + elapsed * (8 + i * 3), W + 120) - 60;
        drawCloudPuff(ctx, x, 82 + i * 30, w, 13, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
      const mete = mod(elapsed * 55, 420) - 80;
      rect(ctx, 290 - mete, 38 + mete * 0.22, 12, 1, "rgba(255,255,255,0.55)");
      rect(ctx, 302 - mete, 41 + mete * 0.22, 8, 1, "rgba(200,235,255,0.30)");
    } else if (theme.weather === "tempest") {
      // Stronghold storm wall: rolling smoke, lightning flash, slanting rain.
      const flash = Math.pow(Math.max(0, Math.sin(elapsed * 0.8 + 1.1)), 32);
      if (flash > 0.02) rect(ctx, 0, 0, W, H, `rgba(255,214,170,${(0.10 * flash).toFixed(3)})`);
      for (let i = 0; i < 5; i++) {
        const cx = mod(i * 97 + elapsed * (5 + i * 3), W + 140) - 70;
        drawCloudPuff(ctx, cx, HUD_H + 2 + (i % 2) * 12, 96, 26, "#4a3c5c", "#2c2238", "#7a688c");
      }
      for (let i = 0; i < 38; i++) {
        const sp = 190 + (i % 5) * 26;
        const yy = HUD_H + mod(i * 57 + elapsed * sp, H - HUD_H + 20);
        const xx = mod(i * 83 - elapsed * 78 - yy * 0.3, W + 30) - 15;
        rect(ctx, xx, yy, 1, 5, i % 3 === 0 ? "rgba(255,214,170,0.34)" : "rgba(200,170,220,0.20)");
      }
      for (let i = 0; i < 2; i++) {
        const w = 84 - i * 14;
        const x = mod(i * 173 + elapsed * (16 + i * 5), W + 120) - 60;
        drawCloudPuff(ctx, x, 92 + i * 34, w, 20, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
    } else if (theme.weather === "gale") {
      // Rampart gale: fast wind ribbons and torn cloud banks.
      for (let i = 0; i < 26; i++) {
        const sp = 120 + (i % 5) * 34;
        const yy = HUD_H + 6 + ((i * 37) % 150);
        const xx = mod(i * 67 + elapsed * sp, W + 100) - 50;
        rect(ctx, xx, yy, 20 + (i % 4) * 9, 1, i % 3 === 0 ? "rgba(255,215,107,0.30)" : "rgba(216,240,232,0.20)");
        if (i % 4 === 0) rect(ctx, xx + 8, yy + 3, 12, 1, "rgba(216,240,232,0.12)");
      }
      for (let i = 0; i < 4; i++) {
        const w = 84 - i * 10;
        const x = mod(i * 131 + elapsed * (22 + i * 6), W + 150) - 70;
        drawCloudPuff(ctx, x, 54 + i * 28, w, 16, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
      }
      for (let ring = 0; ring < 3; ring++) {
        const r = 28 + ring * 17;
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2 - elapsed * (0.5 + ring * 0.12);
          rect(ctx, 160 + Math.cos(a) * r, 128 + Math.sin(a) * r * 0.42, 5, 2, ring % 2 === 0 ? "rgba(255,215,107,0.16)" : "rgba(168,220,208,0.16)");
        }
      }
    } else if (theme.weather === "zenith") {
      // Final stronghold night: crimson-gold storm halo and clockwork stars.
      const flash = Math.pow(Math.max(0, Math.sin(elapsed * 0.9 + 0.3)), 40);
      if (flash > 0.02) rect(ctx, 0, 0, W, H, `rgba(255,200,140,${(0.10 * flash).toFixed(3)})`);
      for (let i = 0; i < 44; i++) {
        const sx = (i * 71 + 13) % W;
        const sy = HUD_H + 2 + ((i * 39 + 7) % 112);
        const tw = Math.floor(elapsed * 2 + i * 0.6) % 5 === 0;
        const sz = tw ? 2 : 1;
        rect(ctx, sx, sy, sz, sz, i % 5 === 0 ? "#ffd76b" : tw ? "#fff4d8" : "#a878b8");
      }
      drawDisc(ctx, 160, 72, 42, "rgba(255,107,74,0.12)");
      drawDisc(ctx, 160, 72, 30, "rgba(255,170,100,0.20)");
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + elapsed * 0.08;
        rect(ctx, 160 + Math.cos(a) * 35 - 2, 72 + Math.sin(a) * 35 - 2, 4, 4, "rgba(255,215,107,0.34)");
      }
      drawDisc(ctx, 160, 72, 14, "#3c1e4e");
      drawDisc(ctx, 160, 72, 7, "#ffd76b");
      for (let i = 0; i < 4; i++) {
        const w = 92 - i * 14;
        const x = mod(i * 149 + elapsed * (12 + i * 5), W + 150) - 70;
        drawCloudPuff(ctx, x, 90 + i * 24, w, 17, theme.cloudColor, theme.cloudDark, theme.cloudHighlight);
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
    } else if (theme.kind === "terraces") {
      // Stepped jade rice terraces with watch-lantern posts.
      const cols = theme.peakColors;
      for (let step = 0; step < 4; step++) {
        const y = FLOOR_Y - 14 - step * 12;
        const x = 20 + step * 26;
        const w = W - 40 - step * 52;
        rect(ctx, x, y, w, 12, step % 2 === 0 ? cols[0] : cols[1]);
        rect(ctx, x, y, w, 2, cols[3]);
        rect(ctx, x + 8, y + 4, w - 16, 1, theme.peakShade);
      }
      rect(ctx, 48, FLOOR_Y - 62, 10, 48, cols[3]);
      rect(ctx, 44, FLOOR_Y - 68, 18, 6, cols[1]);
      rect(ctx, 52, FLOOR_Y - 78, 2, 10, theme.accent);
      rect(ctx, 260, FLOOR_Y - 54, 10, 40, cols[3]);
      rect(ctx, 256, FLOOR_Y - 60, 18, 6, cols[1]);
      rect(ctx, 264, FLOOR_Y - 70, 2, 10, theme.accent);
    } else if (theme.kind === "gate") {
      // Cyclone Gate: paired storm pylons framing a spinning vortex arch.
      const cols = theme.peakColors;
      const cx = 160;
      const cy = 118;
      for (let r = 34; r >= 16; r -= 9) {
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2 + elapsed * 0.25;
          rect(ctx, cx + Math.cos(a) * r - 2, cy + Math.sin(a) * r * 0.8 - 1, 4, 2, r % 18 === 34 % 18 ? cols[3] : cols[0]);
        }
      }
      rect(ctx, 74, FLOOR_Y - 126, 22, 126, cols[1]);
      rect(ctx, 70, FLOOR_Y - 136, 30, 10, cols[3]);
      rect(ctx, 82, FLOOR_Y - 152, 2, 16, theme.accent);
      rect(ctx, 224, FLOOR_Y - 126, 22, 126, cols[1]);
      rect(ctx, 220, FLOOR_Y - 136, 30, 10, cols[3]);
      rect(ctx, 236, FLOOR_Y - 152, 2, 16, theme.accent);
      for (let k = 0; k < 4; k++) {
        rect(ctx, 82, FLOOR_Y - 96 + k * 20, 6, 5, "rgba(127,231,255,0.35)");
        rect(ctx, 232, FLOOR_Y - 96 + k * 20, 6, 5, "rgba(127,231,255,0.35)");
      }
      drawTriangle(ctx, 38, FLOOR_Y, 54, 36, cols[2]);
      drawTriangle(ctx, 284, FLOOR_Y, 60, 38, cols[2]);
    } else if (theme.kind === "rookery") {
      // Sovereign Rookery: crag spires ringing the storm eye nest.
      const cols = theme.peakColors;
      drawDisc(ctx, 160, FLOOR_Y - 40, 56, cols[0]);
      drawDisc(ctx, 160, FLOOR_Y - 40, 40, theme.skyBands[4]);
      drawDisc(ctx, 160, FLOOR_Y - 40, 24, cols[1]);
      drawDisc(ctx, 160, FLOOR_Y - 40, 10, "#090818");
      drawTriangle(ctx, 42, FLOOR_Y, 82, 44, cols[1]);
      drawTriangle(ctx, 96, FLOOR_Y, 56, 40, cols[2]);
      drawTriangle(ctx, 228, FLOOR_Y, 74, 44, cols[2]);
      drawTriangle(ctx, 282, FLOOR_Y, 88, 46, cols[1]);
      // Crown nest spires.
      rect(ctx, 132, FLOOR_Y - 76, 14, 76, cols[3]);
      drawTriangle(ctx, 139, FLOOR_Y - 76, 18, 12, cols[3]);
      rect(ctx, 174, FLOOR_Y - 76, 14, 76, cols[3]);
      drawTriangle(ctx, 181, FLOOR_Y - 76, 18, 12, cols[3]);
      const glow = Math.floor(elapsed * 3) % 2 === 0;
      rect(ctx, 135, FLOOR_Y - 62, 8, 4, glow ? theme.accent : "#2f2a5c");
      rect(ctx, 177, FLOOR_Y - 62, 8, 4, glow ? theme.accent : "#2f2a5c");
    } else if (theme.kind === "ridge") {
      // Frostline Ridge: icy sawtooth peaks and a frozen wind arch.
      const cols = theme.peakColors;
      drawTriangle(ctx, 38, FLOOR_Y, 74, 42, cols[2]);
      drawTriangle(ctx, 104, FLOOR_Y, 104, 52, cols[0]);
      drawTriangle(ctx, 176, FLOOR_Y, 68, 44, cols[3]);
      drawTriangle(ctx, 250, FLOOR_Y, 92, 50, cols[1]);
      drawTriangle(ctx, 300, FLOOR_Y, 58, 34, cols[2]);
      drawTriangle(ctx, 104, FLOOR_Y - 78, 26, 30, "#e8f6ff");
      drawTriangle(ctx, 250, FLOOR_Y - 70, 22, 24, "#e8f6ff");
      drawTriangle(ctx, 176, FLOOR_Y - 50, 18, 18, "#e8f6ff");
      rect(ctx, 132, FLOOR_Y - 58, 8, 58, cols[1]);
      rect(ctx, 180, FLOOR_Y - 58, 8, 58, cols[1]);
      rect(ctx, 132, FLOOR_Y - 66, 56, 8, cols[3]);
      rect(ctx, 140, FLOOR_Y - 58, 4, 10, "#d8f4ff");
      rect(ctx, 176, FLOOR_Y - 58, 4, 10, "#d8f4ff");
      const shimmer = Math.floor(elapsed * 3) % 2 === 0;
      rect(ctx, 156, FLOOR_Y - 64, 8, 3, shimmer ? theme.accent : "#8fc9e8");
    } else if (theme.kind === "aerie") {
      // Rimefall Aerie: frozen crags, icicle pillars and an aurora halo.
      const cols = theme.peakColors;
      drawTriangle(ctx, 42, FLOOR_Y, 88, 46, cols[2]);
      drawTriangle(ctx, 92, FLOOR_Y, 60, 38, cols[0]);
      drawTriangle(ctx, 236, FLOOR_Y, 70, 42, cols[1]);
      drawTriangle(ctx, 286, FLOOR_Y, 98, 48, cols[3]);
      for (let k = 0; k < 5; k++) {
        const px = 124 + k * 18;
        const ph = 42 + (k % 3) * 16;
        rect(ctx, px, FLOOR_Y - ph, 12, ph, cols[3]);
        drawTriangle(ctx, px + 6, FLOOR_Y - ph, 16, 10, cols[1]);
        rect(ctx, px + 3, FLOOR_Y - ph + 8, 3, 8, "rgba(201,240,255,0.55)");
      }
      for (let k = 0; k < 9; k++) {
        const ix = 112 + k * 12;
        const ih = 8 + ((k * 7) % 12);
        for (let dy = 0; dy < ih; dy++) {
          const hw = Math.max(1, Math.round((1 - dy / ih) * 4));
          rect(ctx, ix - hw, 60 + dy, hw * 2, 1, "rgba(232,251,255,0.45)");
        }
      }
      drawDisc(ctx, 160, 54, 22, "rgba(201,240,255,0.18)");
      drawDisc(ctx, 160, 54, 12, "rgba(232,251,255,0.36)");
    } else if (theme.kind === "throne") {
      // Aurora Throne: crystal crown dais and orbiting ice rings.
      const cols = theme.peakColors;
      drawDisc(ctx, 160, FLOOR_Y - 42, 52, cols[0]);
      drawDisc(ctx, 160, FLOOR_Y - 42, 38, theme.skyBands[4]);
      drawDisc(ctx, 160, FLOOR_Y - 42, 22, cols[1]);
      for (let ring = 0; ring < 2; ring++) {
        const r = 44 + ring * 16;
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2 + elapsed * (0.18 - ring * 0.05);
          rect(
            ctx,
            160 + Math.cos(a) * r,
            FLOOR_Y - 42 + Math.sin(a) * r * 0.35,
            4,
            2,
            ring === 0 ? "rgba(143,232,255,0.42)" : "rgba(255,225,122,0.28)"
          );
        }
      }
      for (let k = 0; k < 5; k++) {
        const h = 40 + (k === 2 ? 30 : k === 1 || k === 3 ? 16 : 0);
        const x = 132 + k * 12;
        rect(ctx, x, FLOOR_Y - h, 8, h, cols[3]);
        drawTriangle(ctx, x + 4, FLOOR_Y - h, 10, 7, cols[1]);
        rect(ctx, x + 3, FLOOR_Y - h + 6, 2, 6, theme.accent);
      }
      drawTriangle(ctx, 40, FLOOR_Y, 58, 36, cols[2]);
      drawTriangle(ctx, 282, FLOOR_Y, 64, 38, cols[2]);
    } else if (theme.kind === "gauntlet") {
      // Thunder Gauntlet: chained stronghold gate pylons and braziers.
      const cols = theme.peakColors;
      const px1 = 76;
      const px2 = 222;
      rect(ctx, px1, FLOOR_Y - 114, 22, 114, cols[1]);
      rect(ctx, px2, FLOOR_Y - 114, 22, 114, cols[1]);
      rect(ctx, px1 - 4, FLOOR_Y - 124, 30, 10, cols[3]);
      rect(ctx, px2 - 4, FLOOR_Y - 124, 30, 10, cols[3]);
      rect(ctx, px1 + 2, FLOOR_Y - 136, 18, 12, cols[0]);
      rect(ctx, px2 + 2, FLOOR_Y - 136, 18, 12, cols[0]);
      for (let k = 0; k < 5; k++) {
        const gx = 112 + k * 20;
        const gh = 30 + (k % 2) * 10;
        rect(ctx, gx, HUD_H + 30, 8, gh, cols[2]);
        drawTriangle(ctx, gx + 4, HUD_H + 30 + gh + 8, 8, 4, cols[2]);
      }
      rect(ctx, 100, HUD_H + 24, 120, 6, cols[3]);
      const flame = Math.floor(elapsed * 8) % 2 === 0;
      rect(ctx, px1 + 7, FLOOR_Y - 156, 8, 8, flame ? "#ffb86b" : "#ffd76b");
      rect(ctx, px1 + 9, FLOOR_Y - 162, 4, 6, "#fff1c4");
      rect(ctx, px2 + 7, FLOOR_Y - 156, 8, 8, flame ? "#ffd76b" : "#ffb86b");
      rect(ctx, px2 + 9, FLOOR_Y - 162, 4, 6, "#fff1c4");
      for (let k = 0; k < 6; k++) {
        rect(ctx, 100 + k * 18, HUD_H + 36 + (k % 2) * 3, 12, 2, "rgba(255,184,107,0.35)");
      }
      drawTriangle(ctx, 38, FLOOR_Y, 54, 34, cols[2]);
      drawTriangle(ctx, 284, FLOOR_Y, 60, 36, cols[2]);
    } else if (theme.kind === "rampart") {
      // Sable's rampart: battlement wall with wind-vane spires.
      const cols = theme.peakColors;
      rect(ctx, 22, FLOOR_Y - 62, W - 44, 62, cols[1]);
      for (let k = 0; k < 12; k++) {
        rect(ctx, 24 + k * 23, FLOOR_Y - 72, 14, 12, cols[3]);
      }
      rect(ctx, 22, FLOOR_Y - 54, W - 44, 4, cols[2]);
      rect(ctx, 22, FLOOR_Y - 34, W - 44, 3, theme.peakShade);
      for (const gx of [86, 160, 234]) {
        rect(ctx, gx - 16, FLOOR_Y - 34, 32, 34, cols[2]);
        drawDisc(ctx, gx, FLOOR_Y - 34, 16, cols[2]);
        rect(ctx, gx - 9, FLOOR_Y - 26, 18, 26, theme.peakShade);
      }
      rect(ctx, 146, FLOOR_Y - 96, 10, 26, cols[3]);
      rect(ctx, 164, FLOOR_Y - 96, 10, 26, cols[3]);
      drawTriangle(ctx, 151, FLOOR_Y - 96, 12, 7, cols[3]);
      drawTriangle(ctx, 169, FLOOR_Y - 96, 12, 7, cols[3]);
      rect(ctx, 149, FLOOR_Y - 110, 22, 2, theme.accent);
      const sway = Math.floor(elapsed * 4) % 2 === 0 ? 1 : -1;
      rect(ctx, 159 + sway, FLOOR_Y - 118, 4, 8, theme.accent);
      drawTriangle(ctx, 46, FLOOR_Y - 62, 28, 18, cols[0]);
      drawTriangle(ctx, 280, FLOOR_Y - 62, 30, 18, cols[0]);
    } else if (theme.kind === "stronghold") {
      // Zenith Stronghold: gear-winged rookery crown over the final cage.
      const cols = theme.peakColors;
      const gx = 160;
      const gy = FLOOR_Y - 58;
      drawDisc(ctx, gx, gy, 64, cols[0]);
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2 + elapsed * 0.04;
        rect(ctx, gx + Math.cos(ang) * 68 - 4, gy + Math.sin(ang) * 68 - 4, 8, 8, cols[1]);
      }
      drawDisc(ctx, gx, gy, 46, theme.skyBands[4]);
      drawDisc(ctx, gx, gy, 31, cols[2]);
      drawDisc(ctx, gx, gy, 17, theme.accent);
      drawDisc(ctx, gx, gy, 9, theme.skyBands[0]);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 - elapsed * 0.12;
        rect(ctx, gx + Math.cos(ang) * 19, gy + Math.sin(ang) * 19, 3, 3, cols[3]);
      }
      rect(ctx, 120, FLOOR_Y - 108, 14, 50, cols[3]);
      rect(ctx, 186, FLOOR_Y - 108, 14, 50, cols[3]);
      drawTriangle(ctx, 127, FLOOR_Y - 108, 20, 12, cols[1]);
      drawTriangle(ctx, 193, FLOOR_Y - 108, 20, 12, cols[1]);
      rect(ctx, 124, FLOOR_Y - 94, 6, 8, "rgba(255,215,107,0.55)");
      rect(ctx, 190, FLOOR_Y - 94, 6, 8, "rgba(255,215,107,0.55)");
      drawTriangle(ctx, 38, FLOOR_Y, 82, 42, cols[1]);
      drawTriangle(ctx, 88, FLOOR_Y, 50, 34, cols[2]);
      drawTriangle(ctx, 234, FLOOR_Y, 56, 36, cols[2]);
      drawTriangle(ctx, 286, FLOOR_Y, 86, 44, cols[1]);
      const pulse = Math.floor(elapsed * 3) % 2 === 0;
      rect(ctx, 152, FLOOR_Y - 80, 16, 3, pulse ? theme.accent : "#7e3c72");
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
    if (tutorialTarget && tutorialTarget.alive) {
      const tx = Math.round(tutorialTarget.x);
      const ty = Math.round(tutorialTarget.y);
      const pulse = Math.floor(elapsed * 6) % 2;
      const isWard = tutorialTarget.verb === "Y";
      const halo = isWard ? "rgba(255,225,122,0.55)" : "rgba(168,240,196,0.5)";
      rect(ctx, tx - 18, ty - pulse, 36, 1, halo);
      rect(ctx, tx - 18, ty + pulse, 36, 1, halo);
      rect(ctx, tx - pulse, ty - 18, 1, 36, halo);
      rect(ctx, tx + pulse, ty - 18, 1, 36, halo);
      drawDisc(ctx, tx, ty, 9, isWard ? "#8a6a2a" : "#1f6d72");
      drawDisc(ctx, tx, ty, 7, isWard ? "#ffd76b" : "#a8f0c4");
      drawDisc(ctx, tx, ty, 3, "#f4fff8");
      text(ctx, tutorialTarget.verb || "X", tx, ty - 4, { color: isWard ? "#3a2410" : "#0c2030", size: 8, align: "center" });
      text(ctx, tutorialTarget.label || "TRAINING WISP", tx, ty - 26, {
        color: isWard ? "#ffe17a" : "#a8f0c4",
        size: 6,
        align: "center",
      });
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
        const pal = e.hurt > 0 && Math.floor(e.hurt * 24) % 2 === 0 ? e.hurtPalette || PAL_VULTURE_HURT : e.palette;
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
        const pal = e.hurt > 0 && Math.floor(e.hurt * 24) % 2 === 0 ? e.hurtPalette || PAL_BOMBER_HURT : e.palette;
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
      } else if (e.type === "boss" || e.type === "rival") {
        const px = Math.round(e.x) - 16;
        const py = Math.round(e.y) - 12;
        const frameA = e.spriteA || SPR_BOSS_A;
        const frameB = e.spriteB || SPR_BOSS_B;
        const frame = Math.floor(e.t * 5 + (e.swoop ? 3 : 0)) % 2 === 0 ? frameA : frameB;
        const hurtFlash = e.hitFlash > 0 && Math.floor(e.hitFlash * 24) % 2 === 0;
        const pal = hurtFlash
          ? e.hurtPalette || (e.type === "rival" ? PAL_SABLE_HURT : PAL_BOSS_HURT)
          : e.palette;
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
          rect(ctx, px + 13, py + 15, 4, 3, e.type === "rival" ? "#ffe17a" : "#ff6b4a");
          rect(ctx, px + 14, py + 16, 2, 1, "#fff1a8");
        }
        // Boss/rival HP bar above sprite.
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
      if (player.talon) {
        const dir = player.facing;
        const bx = Math.round(player.x);
        const by = Math.round(player.y);
        for (let i = 0; i < 4; i++) {
          const len = 26 - i * 4;
          const off = dir * (16 + i * 4);
          rect(ctx, bx + off - (dir < 0 ? len : 0), by - 10 + i * 6, len, 2, i % 2 ? "#a8f0c4" : "#e8fff0");
          rect(ctx, bx + off - (dir < 0 ? len : 0) + 4, by - 12 + i * 6, Math.max(6, len - 10), 1, "rgba(168,240,196,0.5)");
        }
        rect(ctx, bx + dir * 30 - 3, by - 2, 6, 4, "rgba(255,255,255,0.55)");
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

    // Talon Ward pulse ring.
    if (wardTimer > 0) {
      const k = clamp(1 - wardTimer / WARD_TIME, 0, 1);
      const r = 14 + k * 30;
      const col = k < 0.5 ? "#ffe17a" : "#8fe8ff";
      const segs = 12;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2 + elapsed * 2.4;
        rect(ctx, player.x + Math.cos(a) * r - 2, player.y + Math.sin(a) * r * 0.8 - 2, 4, 4, col);
        if (i % 2 === 0) {
          const r2 = r + 5;
          rect(ctx, player.x + Math.cos(a + 0.4) * r2 - 1, player.y + Math.sin(a + 0.4) * r2 * 0.8 - 1, 2, 2, "#fff6d8");
        }
      }
      rect(ctx, player.x - r, player.y - 1, r * 2, 2, "rgba(255,225,122,0.22)");
      rect(ctx, player.x - 1, player.y - r * 0.8, 2, r * 1.6, "rgba(143,232,255,0.22)");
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

    // Row 1: world-stage name + tier/cycle badge + score.
    text(ctx, `W${world}-${stage} ${theme.name} · ${tierCycleTag(cycle)}`, 5, 4, {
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
      text(ctx, `${boss.hudName || "ROOST"} ${boss.hp}/${boss.maxHp}`, 5, 13, {
        color: boss.type === "rival" ? "#8ff0c4" : "#ffb86b",
        size: 7,
        align: "left",
      });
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
    if (world >= 3) {
      chips.push([
        wardCooldown <= 0 ? "#ffe17a" : "#9a94b8",
        wardCooldown <= 0 ? "Y WARD" : `Y WARD ${Math.ceil(wardCooldown)}`,
      ]);
    }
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

    // Verb / tutorial notice.
    if (noticeTimer > 0 && noticeText) {
      const tw = Math.min(W - 20, noticeText.length * 5 + 16);
      const tx = Math.round((W - tw) / 2);
      rect(ctx, tx, 70, tw, 14, "rgba(8,10,24,0.82)");
      rect(ctx, tx, 70, tw, 1, noticeColor);
      rect(ctx, tx, 83, tw, 1, noticeColor);
      text(ctx, noticeText, W / 2, 73, { color: noticeColor, size: 7, align: "center" });
    }
  };

  const drawCrashFx = (ctx) => {
    const progress = beatTotal > 0 ? clamp(1 - phaseTimer / beatTotal, 0, 1) : 0;
    const cx = Math.round(player.x);
    const cy = Math.round(player.y);
    const r = 8 + progress * 30;
    const pulse = Math.floor(elapsed * 20) % 2;
    drawDisc(ctx, cx, cy, Math.max(3, 15 - progress * 9), pulse ? "rgba(255,241,168,0.75)" : "rgba(255,138,74,0.65)");
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const r0 = 10 + progress * 18;
      const r1 = 18 + progress * 32;
      rect(ctx, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.75, Math.max(1, r1 - r0), 2, i % 2 ? "#ff8a4a" : "#fff1a8");
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + progress * 2;
      rect(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.8, 2, 2, "#ffffff");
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
    if (phase === "hit" || phase === "dying") drawCrashFx(ctx);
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

  const drawPlayfieldShaken = (ctx) => {
    if (screenShake > 0) {
      const amp = Math.min(4, screenShake * 9);
      const sx = Math.round(Math.sin(elapsed * 74) * amp);
      const sy = Math.round(Math.cos(elapsed * 61) * amp);
      ctx.save();
      ctx.translate(sx, sy);
      drawPlayfield(ctx);
      ctx.restore();
    } else {
      drawPlayfield(ctx);
    }
  };

  const drawIntroBanner = (ctx) => {
    const theme = cfg;
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(6,8,20,0.55)");
    rect(ctx, 18, 50, W - 36, 136, "rgba(12,16,34,0.94)");
    rect(ctx, 18, 50, W - 36, 2, theme.accent);
    rect(ctx, 18, 184, W - 36, 2, theme.accent);
    rect(ctx, 18, 50, 2, 136, theme.hudLine);
    rect(ctx, W - 20, 50, 2, 136, theme.hudLine);
    text(
      ctx,
      `WORLD ${world} · ${WORLD_NAMES[world]} · ${tierCycleTag(cycle)}`,
      W / 2,
      58,
      { color: theme.accent, size: 7, align: "center" }
    );
    text(ctx, `STAGE ${world}-${stage} OF ${TOTAL_LEVELS}`, W / 2, 70, {
      color: "#dfe7ff",
      size: 8,
      align: "center",
    });
    text(ctx, theme.name, W / 2, 82, { color: "#fff4d8", size: 15, align: "center" });
    text(ctx, theme.subtitle, W / 2, 106, { color: theme.accent, size: 8, align: "center" });
    text(ctx, theme.introStory, W / 2, 122, {
      color: "#dfe7ff",
      size: theme.introStory.length > 58 ? 6 : 7,
      align: "center",
    });
    text(ctx, theme.objective, W / 2, 136, { color: "#aab6dc", size: 7, align: "center" });
    if (level === 4) {
      text(ctx, "NEW VERB: X TALON DASH — OPTIONAL DUEL MASTERY", W / 2, 150, {
        color: "#a8f0c4",
        size: 7,
        align: "center",
      });
    } else if (level === 7) {
      text(ctx, "NEW VERB: Y TALON WARD — OPTIONAL DUEL MASTERY", W / 2, 150, {
        color: "#ffe17a",
        size: 7,
        align: "center",
      });
    } else if (cycle > 1) {
      text(ctx, `CYCLE ${cycle}: ENEMY HP x${fmtMul(tuning.enemyHpMul)} BONUS x${fmtMul(tuning.bonusMul)}`, W / 2, 150, {
        color: "#ffd76b",
        size: 7,
        align: "center",
      });
    }
    if (Math.floor(elapsed * 3) % 2 === 0) {
      text(ctx, "GET READY", W / 2, 166, { color: theme.accent, size: 8, align: "center" });
    }
  };

  const drawClearBanner = (ctx) => {
    const theme = cfg;
    const beatElapsed = beatTotal - phaseTimer;
    const canSkip = beatElapsed >= CLEAR_SKIP_DELAY;
    const nextCfg = LEVELS[clamp(level, 0, TOTAL_LEVELS - 1)];
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(6,8,20,0.45)");
    rect(ctx, 22, 62, W - 44, 130, "rgba(12,16,34,0.94)");
    rect(ctx, 22, 62, W - 44, 2, theme.accent);
    rect(ctx, 22, 190, W - 44, 2, theme.accent);
    text(ctx, "STAGE CLEAR", W / 2, 72, { color: theme.accent, size: 16, align: "center" });
    text(ctx, `W${world}-${stage} ${theme.name}`, W / 2, 94, { color: "#fff4d8", size: 9, align: "center" });
    text(ctx, theme.clearStory, W / 2, 110, { color: "#dfe7ff", size: 7, align: "center" });
    text(ctx, `SCORE ${score}  ·  BONUS +${clearBonus}  ·  LIVES ${lives}`, W / 2, 126, {
      color: "#ffd76b",
      size: 8,
      align: "center",
    });
    text(ctx, `${tierLabelForCycle(cycle)} · CYCLE ${cycle}`, W / 2, 140, { color: "#ffb86b", size: 8, align: "center" });
    text(ctx, `NEXT: W${nextCfg.world}-${nextCfg.stage} ${nextCfg.name}`, W / 2, 152, {
      color: "#dfe7ff",
      size: 8,
      align: "center",
    });
    const hint = canSkip ? "A / B / X / Y  NEXT" : "FINAL EXPLOSIONS...";
    text(ctx, hint, W / 2, 172, {
      color: canSkip ? "#fff1a8" : "#7f9cc4",
      size: 8,
      align: "center",
    });
  };

  const drawWorldClearBanner = (ctx) => {
    const theme = cfg;
    const info = WORLD_CLEARS[world] || WORLD_CLEARS[1];
    const beatElapsed = beatTotal - phaseTimer;
    const canSkip = beatElapsed >= CLEAR_SKIP_DELAY;
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(6,8,20,0.58)");
    rect(ctx, 18, 38, W - 36, 164, "rgba(12,16,34,0.94)");
    rect(ctx, 18, 38, W - 36, 2, theme.accent);
    rect(ctx, 18, 200, W - 36, 2, theme.accent);
    text(ctx, info.title, W / 2, 48, { color: "#ffd76b", size: 17, align: "center" });
    text(ctx, info.subtitle, W / 2, 70, { color: theme.accent, size: 10, align: "center" });
    text(ctx, info.lines[0], W / 2, 90, { color: "#f2e6ff", size: 7, align: "center" });
    text(ctx, info.lines[1], W / 2, 103, { color: "#f2e6ff", size: 7, align: "center" });
    text(ctx, info.lines[2], W / 2, 116, { color: "#ffd6a0", size: 7, align: "center" });
    text(ctx, `SCORE ${score}  ·  BONUS +${clearBonus}  ·  LIVES ${lives}`, W / 2, 134, {
      color: "#ffd76b",
      size: 8,
      align: "center",
    });
    text(ctx, `${tierLabelForCycle(cycle)} · CYCLE ${cycle}`, W / 2, 148, { color: "#ffb86b", size: 8, align: "center" });
    text(ctx, info.nextLine, W / 2, 162, {
      color: info.accent,
      size: 8,
      align: "center",
    });
    text(ctx, info.verbLine, W / 2, 175, { color: "#dfe7ff", size: 7, align: "center" });
    text(ctx, canSkip ? info.prompt : info.wait, W / 2, 189, {
      color: canSkip ? "#fff1a8" : "#7f9cc4",
      size: 8,
      align: "center",
    });
  };

  const drawCampaignClearBanner = (ctx) => {
    const beatElapsed = beatTotal - phaseTimer;
    const canSkip = beatElapsed >= CAMPAIGN_SKIP_DELAY;
    const next = nextCycle(cycle);
    const nextTune = cycleTuning(next);
    rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(6,8,20,0.60)");
    rect(ctx, 16, 34, W - 32, 172, "rgba(12,16,34,0.94)");
    rect(ctx, 16, 34, W - 32, 2, "#ffd76b");
    rect(ctx, 16, 204, W - 32, 2, "#ffd76b");
    text(ctx, `${tierLabelForCycle(cycle)} CYCLE ${cycle} CLEAR`, W / 2, 44, { color: "#ffd76b", size: 13, align: "center" });
    text(ctx, "FOUR WORLDS FREED — THE WINDS ANSWER", W / 2, 64, { color: "#7fe7ff", size: 9, align: "center" });
    text(ctx, "The Clockwork Sovereign falls and the Aviary's cage breaks.", W / 2, 84, {
      color: "#f2e6ff",
      size: 7,
      align: "center",
    });
    text(ctx, "Kestrel frees all four worlds, from Sunlit Cliffs to the Zenith.", W / 2, 97, {
      color: "#f2e6ff",
      size: 7,
      align: "center",
    });
    text(ctx, "The four winds breathe dawn — yet far storms stir again.", W / 2, 110, {
      color: "#ffd6a0",
      size: 7,
      align: "center",
    });
    text(ctx, `SCORE ${score} · LIVES ${lives} · WORLDS 4/4 · STAGES ${TOTAL_LEVELS}/${TOTAL_LEVELS}`, W / 2, 128, {
      color: "#ffd76b",
      size: 7,
      align: "center",
    });
    text(ctx, `CYCLE ${cycle} CLEAR  //  NEXT: CYCLE ${next} ${tierLabelForCycle(next)}`, W / 2, 142, {
      color: "#8ff0c4",
      size: 7,
      align: "center",
    });
    text(
      ctx,
      `NEXT CYCLE ${next}: ENEMY HP x${fmtMul(nextTune.enemyHpMul)} · PRESSURE x${fmtMul(nextTune.pressureMul)}`,
      W / 2,
      158,
      { color: "#ffb86b", size: 7, align: "center" }
    );
    text(
      ctx,
      `BONUS x${fmtMul(nextTune.bonusMul)} · SCORE x${fmtMul(nextTune.scoreMul)}`,
      W / 2,
      170,
      { color: "#ffb86b", size: 7, align: "center" }
    );
    text(ctx, canSkip ? "A / B / X / Y  CONTINUE" : "KESTREL RESTS ON THE DAWN...", W / 2, 188, {
      color: canSkip ? "#fff1a8" : "#7f9cc4",
      size: 8,
      align: "center",
    });
  };

  const drawCrashCallout = (ctx) => {
    const failing = phase === "dying";
    const progress = beatTotal > 0 ? clamp(1 - phaseTimer / beatTotal, 0, 1) : 0;
    rect(ctx, 30, 132, W - 60, 66, "rgba(10,8,24,0.86)");
    rect(ctx, 30, 132, W - 60, 2, failing ? "#ff6b6b" : "#ff8a6b");
    rect(ctx, 30, 196, W - 60, 2, failing ? "#ff6b6b" : "#ff8a6b");
    text(ctx, failing ? "KESTREL DOWN" : "WING HIT!", W / 2, 140, {
      color: failing ? "#ff9b7a" : "#ffd76b",
      size: 12,
      align: "center",
    });
    text(ctx, hitCause || "STRUCK IN THE SKY", W / 2, 157, {
      color: "#fff1d0",
      size: 8,
      align: "center",
    });
    text(
      ctx,
      failing ? "NO LIVES LEFT — FINAL DEFEAT" : `LIVES ${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT`,
      W / 2,
      170,
      { color: failing ? "#ffb86b" : "#dfe7ff", size: 9, align: "center" }
    );
    rect(ctx, 50, 184, W - 100, 4, "#2a1c44");
    rect(ctx, 50, 184, Math.round((W - 100) * progress), 4, failing ? "#ff6b6b" : "#ffd76b");
    text(ctx, failing ? "THE STORM CLOSES IN" : "RESPAWNING...", W / 2, 190, {
      color: "#9fb0d8",
      size: 6,
      align: "center",
    });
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
    drawDisc(ctx, 270, 42, 22, "rgba(255,220,160,0.16)");
    drawDisc(ctx, 270, 42, 15, "#ffe6a8");
    drawDisc(ctx, 270, 42, 10, "#fff6dc");
    // Drifting title clouds.
    for (let i = 0; i < 3; i++) {
      const x = mod(i * 151 + 30 - titleT * (8 + i * 4), W + 140) - 60;
      drawCloudPuff(ctx, x, 86 + i * 24, 74 - i * 10, 18, "#5a3a78", "#3d2860", "#8f6aac");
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
      const fy = 96 + ((i * 29) % 70) + Math.sin(titleT * 2 + i) * 6;
      rect(ctx, fx, fy, 3, 1, i % 2 ? "#ffd9c2" : "#bfe4ff");
      rect(ctx, fx + 1, fy + 1, 2, 1, "rgba(255,255,255,0.45)");
    }

    // Eyebrow shows the selected tier / cycle.
    const selectedCycle = startCycleForTier(selectedTierKey);
    text(ctx, `${tierCycleTag(selectedCycle)} · WIND RIDER`, W / 2, 7, {
      color: "#ffd9a8",
      size: 8,
      align: "center",
    });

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
    drawLogo("SKY", 18, 27, "#fff6dc", "#3a1c4a", "#e3886a");
    drawLogo("LANCERS", 45, 27, "#ffd76b", "#3a1c4a", "#c95b5b");
    // Wing flourishes beside logo.
    for (let i = 0; i < 4; i++) {
      rect(ctx, 18 - i * 4, 40 + i * 4, 18 + i * 3, 2, i % 2 ? "#ffd76b" : "#f7f3e3");
      rect(ctx, W - 18 - (14 + i * 3), 40 + i * 4, 18 + i * 3, 2, i % 2 ? "#ffd76b" : "#f7f3e3");
    }
    text(ctx, "Kestrel vs. the Clockwork Aviary", W / 2, 76, {
      color: "#ffe9c4",
      size: 8,
      align: "center",
    });

    // Story.
    text(ctx, "The Clockwork Aviary has caged the four winds.", W / 2, 88, {
      color: "#e6e6ff",
      size: 7,
      align: "center",
    });
    text(ctx, "Free W1-2, climb Aurora Stratosphere, storm the Zenith Stronghold!", W / 2, 99, {
      color: "#e6e6ff",
      size: 6,
      align: "center",
    });

    // Tier selector: EASY / MEDIUM / PRO+ / ASCEND with locks, stars, bests.
    rect(ctx, 8, 109, W - 16, 62, "rgba(10,10,30,0.84)");
    rect(ctx, 8, 109, W - 16, 1, "#ffd76b");
    rect(ctx, 8, 170, W - 16, 1, "#ffd76b");
    text(ctx, "TIER SELECT · LEFT / RIGHT · A / START", W / 2, 112, {
      color: "#ffd9a8",
      size: 6,
      align: "center",
    });
    const colW = 70;
    const colGap = 4;
    const colStart = 14;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const bx = colStart + i * (colW + colGap);
      const cx = bx + colW / 2;
      const selected = key === selectedTierKey;
      const unlocked = isTierUnlocked(key, progressSnapshot);
      const cleared = progressSnapshot.cleared.includes(key);
      const best = progressSnapshot.bestByTier[key] || null;
      const locked = !unlocked;

      rect(ctx, bx, 121, colW, 46, selected ? (locked ? "#381c2e" : "#14304a") : "#0c1024");
      rect(ctx, bx, 121, colW, selected ? 2 : 1, selected ? (locked ? "#ff6b6b" : "#ffd76b") : "#2a3458");
      rect(ctx, bx, 166, colW, 1, selected ? (locked ? "#ff6b6b" : "#8fe8ff") : "#2a3458");
      const nameColor = selected ? (locked ? "#ff9b7a" : "#fff3b0") : locked ? "#6f7aa2" : "#dfe7ff";
      text(ctx, tier.name, cx, 125, {
        color: nameColor,
        size: key === "ascend" ? 7 : 8,
        align: "center",
      });

      let status = "LOCKED";
      let statusColor = "#7f6a8a";
      let extra = "";
      let extraColor = "#7f9cc4";
      if (key === "ascend") {
        if (!locked) {
          const startCycle = ascendStartCycle(progressSnapshot);
          status = `C${startCycle}`;
          statusColor = selected ? "#fff3b0" : "#ffd76b";
          extra = `BEST ${progressSnapshot.highestAscend}`;
          extraColor = "#8ff0c4";
        } else {
          extra = `C${tier.baseCycle}`;
        }
      } else if (!locked) {
        if (cleared) {
          status = "★ CLEARED";
          statusColor = "#ffd76b";
          extra = best ? `C${tier.baseCycle} BEST ${best.score}` : `C${tier.baseCycle} CLEAR`;
          extraColor = "#8ff0c4";
        } else {
          status = "☆ OPEN";
          statusColor = "#8fe8ff";
          extra = `C${tier.baseCycle}`;
          extraColor = "#bfc9f0";
        }
      } else {
        extra = `C${tier.baseCycle}`;
      }
      text(ctx, status, cx, 138, {
        color: statusColor,
        size: key === "ascend" && !locked ? 7 : 6,
        align: "center",
      });
      text(ctx, extra, cx, 151, {
        color: extraColor,
        size: 5,
        align: "center",
      });
    }

    // Controls panel.
    rect(ctx, 16, 175, W - 32, 18, "rgba(12,10,32,0.78)");
    rect(ctx, 16, 175, W - 32, 1, "#ffd76b");
    rect(ctx, 16, 192, W - 32, 1, "#ffd76b");
    text(ctx, "D-PAD LEAN  A FLAP  B DIVE  X TALON  Y WARD", W / 2, 177, {
      color: "#fff4d8",
      size: 6,
      align: "center",
    });
    text(ctx, "X TALON W2 · Y WARD W3 · 12 STAGES / 4 WORLDS", W / 2, 185, {
      color: "#bfc9f0",
      size: 5,
      align: "center",
    });

    // Prompt / continue menu.
    const promptOn = Math.floor(titleT * 2.2) % 2 === 0;
    const selectedUnlocked = isTierUnlocked(selectedTierKey, progressSnapshot);
    if (restoredCheckpoint) {
      const cp = restoredCheckpoint;
      const cpDef = LEVELS[cp.level - 1];
      const contFeasible = canContinueCheckpoint();
      const selContinue = titleMenuSel === "continue" && contFeasible;
      const selNew = !selContinue;
      rect(ctx, 36, 195, W - 72, 11, selContinue ? "#14304a" : "#0c1024");
      rect(ctx, 36, 195, W - 72, 1, selContinue ? "#8fe8ff" : "#2a3458");
      text(
        ctx,
        `${selContinue ? ">" : " "} CONTINUE ${tierCycleTag(cp.cycle)} W${cp.world}-${cp.stage} ${cpDef.name}`,
        W / 2,
        197,
        { color: selContinue ? "#fff3b0" : contFeasible ? "#7f9cc4" : "#5b6488", size: 6, align: "center" }
      );
      rect(ctx, 36, 207, W - 72, 11, selNew && selectedUnlocked ? "#14304a" : "#0c1024");
      rect(ctx, 36, 207, W - 72, 1, selNew && selectedUnlocked ? "#8fe8ff" : "#2a3458");
      const newLabel = selectedUnlocked
        ? `${selNew ? ">" : " "} NEW RUN ${tierCycleTag(startCycleForTier(selectedTierKey))} · W1-1`
        : `${selNew ? ">" : " "} NEW RUN — LOCKED TIER`;
      text(ctx, newLabel, W / 2, 209, {
        color: !selectedUnlocked ? "#7f6a8a" : selNew ? "#fff3b0" : "#7f9cc4",
        size: 6,
        align: "center",
      });
      text(ctx, selectedUnlocked ? "PRESS A / START · UP/DOWN NEW/CONTINUE" : "LOCKED — LEFT/RIGHT TO CHOOSE", W / 2, 222, {
        color: selectedUnlocked ? (promptOn ? "#fff1a8" : "#b98a5a") : "#ff9b7a",
        size: 7,
        align: "center",
      });
      text(ctx, "12 STAGES · FOUR WORLDS · ZENITH STRONGHOLD", W / 2, 233, {
        color: "#9f9bd0",
        size: 5,
        align: "center",
      });
    } else {
      text(ctx, "PRESS A / START", W / 2, 197, {
        color: selectedUnlocked ? (promptOn ? "#fff1a8" : "#b98a5a") : "#7f6a8a",
        size: 11,
        align: "center",
      });
      // Blinking arrows beside prompt.
      if (promptOn && selectedUnlocked) {
        rect(ctx, 56, 203, 6, 2, "#ffd76b");
        rect(ctx, 59, 201, 4, 6, "#ffd76b");
        rect(ctx, W - 62, 203, 6, 2, "#ffd76b");
        rect(ctx, W - 63, 201, 4, 6, "#ffd76b");
      }
      if (!selectedUnlocked) {
        text(ctx, "LOCKED — LEFT/RIGHT TO CHOOSE AN UNLOCKED TIER", W / 2, 213, {
          color: "#ff9b7a",
          size: 6,
          align: "center",
        });
      }
      text(ctx, "12 STAGES · 4 WORLDS · SUNLIT CLIFFS TO ZENITH STRONGHOLD", W / 2, 227, {
        color: "#9f9bd0",
        size: 5,
        align: "center",
      });
    }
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
    text(ctx, "VICTORY", W / 2, 24, { color: "#ffd76b", size: 11, align: "center" });
    text(ctx, "FOUR WORLDS FREED", W / 2, 40, { color: "#fff6dc", size: 20, align: "center" });
    text(ctx, "The Clockwork Aviary's storm cage breaks open.", W / 2, 108, {
      color: "#ffe9c4",
      size: 8,
      align: "center",
    });
    text(ctx, "The Clockwork Sovereign falls; the Aurora Key turns free.", W / 2, 122, {
      color: "#f2e6ff",
      size: 8,
      align: "center",
    });
    text(ctx, "Kestrel rides the dawn wind home; four skies breathe again.", W / 2, 136, {
      color: "#f2e6ff",
      size: 8,
      align: "center",
    });
    text(ctx, `FINAL SCORE ${score}`, W / 2, 154, { color: "#ffd76b", size: 11, align: "center" });
    const next = nextCycle(cycle);
    const nextTune = cycleTuning(next);
    text(
      ctx,
      `LIVES ${lives} · ${TOTAL_LEVELS} STAGES · WORLDS 4/4 · ${tierLabelForCycle(cycle)} · CYCLE ${cycle} CLEAR`,
      W / 2,
      170,
      { color: "#dbe4ff", size: 7, align: "center" }
    );
    text(
      ctx,
      `NEXT CYCLE ${next}: ENEMY HP x${fmtMul(nextTune.enemyHpMul)} · BONUS x${fmtMul(nextTune.bonusMul)} · SCORE x${fmtMul(nextTune.scoreMul)}`,
      W / 2,
      183,
      { color: "#ffb86b", size: 6, align: "center" }
    );
    text(ctx, "SKY LANCERS — Kestrel's oath kept.", W / 2, 197, {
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
    drawPlayfieldShaken(ctx);

    if (phase === "intro") {
      drawIntroBanner(ctx);
    } else if (phase === "hit" || phase === "dying") {
      drawCrashCallout(ctx);
    } else if (phase === "clear") {
      drawClearBanner(ctx);
    } else if (phase === "worldclear") {
      drawWorldClearBanner(ctx);
    } else if (phase === "campaignclear") {
      drawCampaignClearBanner(ctx);
    }

    if (state === "over") {
      rect(ctx, 0, HUD_H, W, H - HUD_H, "rgba(8,6,20,0.66)");
      rect(ctx, 30, 82, W - 60, 86, "rgba(14,10,30,0.94)");
      rect(ctx, 30, 82, W - 60, 2, "#ff8a6b");
      rect(ctx, 30, 166, W - 60, 2, "#ff8a6b");
      text(ctx, "WINGS CLIPPED", W / 2, 92, { color: "#ff9b7a", size: 16, align: "center" });
      text(ctx, hitCause ? `LAST HIT: ${hitCause}` : OVER_MESSAGE, W / 2, 116, {
        color: "#e6e6ff",
        size: 7,
        align: "center",
      });
      text(ctx, `SCORE ${score} · W${world}-${stage} / ${TOTAL_LEVELS} · ${tierCycleTag(cycle)}`, W / 2, 134, {
        color: "#ffd76b",
        size: 8,
        align: "center",
      });
      text(ctx, "A / START RETRY · SAVED STAGE CHECKPOINT", W / 2, 150, {
        color: "#9fb0d8",
        size: 6,
        align: "center",
      });
    }
  };

  // -- Public state ---------------------------------------------------------

  const getState = () => {
    const boss = state === "playing" ? bossOf() : null;
    let label = "";
    if (state === "title") label = "TITLE";
    else if (state === "won") label = `CYCLE ${cycle} CLEARED`;
    else if (state === "over") label = "DOWNED";
    else if (phase === "intro") label = `W${world}-${stage} ${cfg.name}`;
    else if (phase === "hit") label = "WING HIT";
    else if (phase === "dying") label = "KESTREL DOWN";
    else if (phase === "clear") label = "STAGE CLEAR";
    else if (phase === "worldclear") label = `WORLD ${world} CLEAR`;
    else if (phase === "campaignclear") label = `CYCLE ${cycle} CLEAR`;
    else if (boss) label = `${boss.hudName || "ROOST"} ${boss.hp}/${boss.maxHp}`;
    else label = `FOES ${aliveCount()}`;
    const tierKey = tierKeyForCycle(cycle);
    return {
      state,
      score,
      lives,
      level,
      levels: TOTAL_LEVELS,
      world,
      stage,
      cycle,
      tier: tierKey,
      tierKey,
      tierLabel: tierLabelForCycle(cycle),
      worldName: WORLD_NAMES[world] || WORLD_NAMES[1],
      stageName: cfg ? cfg.name : LEVELS[0].name,
      time: Math.floor(elapsed),
      label,
      message: message || "",
      phase,
      verbReady: world >= 2 ? "talon" : null,
      wardReady: world >= 3 ? "ward" : null,
      tutorialDone: cfg && (cfg.tutorialTalon || cfg.tutorialWard) ? tutorialDone : null,
      checkpointAvailable: Boolean(
        state === "title"
          ? restoredCheckpoint
          : state === "won" || phase === "campaignclear"
            ? pendingNextCheckpoint
            : stageCheckpoint
      ),
      effects: {
        shield: Math.round(shieldTime * 100) / 100,
        rapid: Math.round(rapidTime * 100) / 100,
        twin: Math.round(twinTime * 100) / 100,
        x2: Math.round(x2Time * 100) / 100,
        slow: Math.round(slowTime * 100) / 100,
        talonCooldown: Math.round(talonCooldown * 100) / 100,
        wardCooldown: Math.round(wardCooldown * 100) / 100,
        wardTimer: Math.round(wardTimer * 100) / 100,
      },
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return restoredCheckpoint ? { ...restoredCheckpoint } : null;
    }
    if (state === "won" || phase === "campaignclear") {
      return pendingNextCheckpoint ? { ...pendingNextCheckpoint } : null;
    }
    return stageCheckpoint ? { ...stageCheckpoint } : null;
  };

  reset(seed, { checkpoint, skipTitle, progress });

  return { reset, startRun, update, render, getState, getCheckpoint };
}
