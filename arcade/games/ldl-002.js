// LDL-002 Crystal Cascade - four crystal worlds across twelve stages:
// Lumina Caverns (W1), Aurora Abyss (W2), Cinder Geode (W3), Eclipse Sanctum (W4).
// D-pad Left/Right moves the lamplighter paddle, A launches or boosts the ball,
// B raises a Prism Ward that catches one falling ball and shatters icicle shards,
// X is an optional mastery Surge that chips the lowest crystals and clears shards.
// Original crystal-breaker cartridge with a title screen, crystal bonus pickups,
// armored clusters, icicle hazards, rival/elite/final cores, cycles, checkpoints,
// multi-phase final boss, and campaign story beats.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  tierKeyForCycle,
  tierLabelForCycle,
  standardTierCycle,
  ascendStartCycle,
} from "../engine/progression.js";

const W = 320;
const H = 240;
const TOP = 28;
const SIDE = 8;
const PADDLE_Y = 214;
const WARD_Y = 228;
const BASE_PADDLE_W = 54;
const WIDE_PADDLE_W = 82;
const PADDLE_H = 8;
const PADDLE_SPEED = 235;
const BALL_R = 4;
const BOOST_MULT = 1.55;
const BOOST_TIME = 0.45;
const BOOST_COOLDOWN = 1.25;
const LEVEL_COUNT = 12;
const MAX_LIVES = 5;
const CHECKPOINT_VERSION = 1;

// Prism Ward (B): optional mastery/defense verb introduced safely in 2-1.
const WARD_TIME = 1.0;
const WARD_COOLDOWN = 4.5;

// Prism Surge (X): optional mastery verb introduced safely in 3-1.
// Chips the lowest crystals and clears the nearest falling shards; never required.
const SURGE_COOLDOWN = 7.0;
const SURGE_CHIP_LIMIT = 2;
const SURGE_SHARD_CLEAR = 2;

// Transition / story beat timings (seconds). Gameplay freezes during beats.
const BALL_LOST_BEAT = 0.95;
const DEFEAT_BEAT = 1.75;
const STAGE_CLEAR_BEAT = 2.6;
const WORLD_CLEAR_BEAT = 3.1;
const COMPLETE_BEAT = 3.5;
const CLEAR_SKIP_DELAY = 0.45;
const COMPLETE_SKIP_DELAY = 0.8;
const INTRO_TIME = 1.5;

const COLS = 8;
const BRICK_W = 28;
const BRICK_H = 13;
const BRICK_GAP_X = 4;
const BRICK_GAP_Y = 4;
const BRICK_X0 = 34;
const BRICK_Y0 = 42;

const ENDING_MESSAGE = "THE ECLIPSE ARCHON FALLS - FOUR WORLDS SHINE; THE DAWN LANTERN BURNS";
const WORLD1_CLEAR_MESSAGE = "LUMINA CAVERNS RESTORED - THE AURORA ABYSS AWAITS";
const WORLD2_CLEAR_MESSAGE = "AURORA ABYSS RESTORED - THE CINDER GEODE AWAKENS BELOW";
const WORLD3_CLEAR_MESSAGE = "CINDER GEODE COOLED - THE ECLIPSE SANCTUM DESCENDS";
const OVER_MESSAGE = "THE LAST LANTERN FADES - TRY AGAIN";

const PICKUP_TYPES = ["wide", "multi", "laser", "slow", "mult", "life"];
const PICKUPS = {
  wide: { label: "W", name: "WIDE PADDLE", color: "#5fe6ff", light: "#e0fcff" },
  multi: { label: "M", name: "MULTI-BALL", color: "#ffd166", light: "#fff6cf" },
  laser: { label: "L", name: "SHATTER SHOT", color: "#ff6fb5", light: "#ffe0f2" },
  slow: { label: "S", name: "SLOW CASCADE", color: "#8ab4ff", light: "#e4efff" },
  mult: { label: "X", name: "SCORE x2", color: "#7dffb2", light: "#e0ffec" },
  life: { label: "+", name: "EXTRA LANTERN", color: "#ff7b7b", light: "#ffe4e4" },
  dawn: { label: "D", name: "DAWN LANTERN", color: "#fff0a8", light: "#ffffff" },
};

const LEVELS = [
  {
    name: "QUARTZ GALLERIA",
    world: 1,
    stage: 1,
    worldName: "LUMINA CAVERNS",
    stageName: "QUARTZ GALLERIA",
    subtitle: "Where the guild's first lanterns still burn.",
    hazardHint: "CLASSIC GRID - FIND THE BONUS CRYSTALS",
    clearLine: "The quartz gallery glows again.",
    grid: [
      "111S1111",
      "22222222",
      "3333S333",
      "44444444",
    ],
    palette: [
      { main: "#39c6e8", light: "#c5f8ff", dark: "#17617f" },
      { main: "#6675ff", light: "#c4cbff", dark: "#313a99" },
      { main: "#57e3b0", light: "#c8ffe9", dark: "#1f7a5c" },
      { main: "#e8b13d", light: "#ffe9ad", dark: "#856017" },
    ],
    armorPal: { main: "#9fb6cc", light: "#f0f9ff", dark: "#465c72" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8f6b", light: "#ffe9df", dark: "#7e2e3b" },
    theme: {
      bg: "#040a14", bg2: "#071523", bg3: "#0b2037",
      speck1: "#123657", speck2: "#0e2a45",
      wall: "#174a66", wallDark: "#0f3147", topLine: "#2a6b88",
      accent: "#5fe6ff", accent2: "#ffd166", hud: "#d7f8ff", hudDim: "#77a9bd",
      paddleLight: "#b6f5ff", hudBg: "#040a14",
    },
    baseSpeed: 168,
    maxSpeed: 280,
    icicles: false,
    deflector: false,
    core: null,
    dropChance: 0.1,
  },
  {
    name: "AMETHYST DEEP",
    world: 1,
    stage: 2,
    worldName: "LUMINA CAVERNS",
    stageName: "AMETHYST DEEP",
    subtitle: "Armored clusters. Falling icicles. Deeper dark.",
    hazardHint: "ARMORED CRYSTALS + ICICLE SHARDS",
    clearLine: "The amethyst depths fall quiet.",
    grid: [
      "1AA22AA1",
      "12233221",
      "S2A33A2S",
      "12233221",
      "11.22.11",
    ],
    palette: [
      { main: "#9a6bff", light: "#e3d4ff", dark: "#4b2a94" },
      { main: "#c65cf0", light: "#f7ccff", dark: "#6f2791" },
      { main: "#ff6fb5", light: "#ffd0e8", dark: "#8f2f62" },
      { main: "#5b7cff", light: "#c9d4ff", dark: "#283b99" },
    ],
    armorPal: { main: "#a99bd0", light: "#f2ecff", dark: "#4d3f70" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8f6b", light: "#ffe9df", dark: "#7e2e3b" },
    theme: {
      bg: "#090414", bg2: "#110a22", bg3: "#1d1039",
      speck1: "#3a2166", speck2: "#2a1850",
      wall: "#5a3a8f", wallDark: "#39235f", topLine: "#8058bd",
      accent: "#d59bff", accent2: "#ff9bd2", hud: "#f1e2ff", hudDim: "#a98cc9",
      paddleLight: "#f0d7ff", hudBg: "#090414",
    },
    baseSpeed: 184,
    maxSpeed: 296,
    icicles: true,
    deflector: false,
    core: null,
    dropChance: 0.12,
  },
  {
    name: "PRISM CORE",
    world: 1,
    stage: 3,
    worldName: "LUMINA CAVERNS",
    stageName: "PRISM CORE",
    subtitle: "The Prism Core shields the heart of the cavern.",
    hazardHint: "PRISM CORE + MOVING DEFLECTOR",
    clearLine: "The Prism Core shatters into dawn.",
    grid: [
      "1AA22AA1",
      "12A..A21",
      "S23..32S",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#ff7a59", light: "#ffd4c7", dark: "#953323" },
      { main: "#f25ac2", light: "#ffc7ee", dark: "#852268" },
      { main: "#ffc857", light: "#fff0bf", dark: "#986c14" },
      { main: "#4fdcff", light: "#d0f7ff", dark: "#176a85" },
    ],
    armorPal: { main: "#d79a86", light: "#ffe9df", dark: "#6f3a42" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff6f91", light: "#fff0f5", dark: "#7e2045" },
    theme: {
      bg: "#0f050d", bg2: "#1a0a17", bg3: "#2d1225",
      speck1: "#5a2147", speck2: "#421b35",
      wall: "#8a365e", wallDark: "#5f2142", topLine: "#b8557f",
      accent: "#ff9e7a", accent2: "#ffd166", hud: "#ffe9e2", hudDim: "#c48a9d",
      paddleLight: "#ffd9c9", hudBg: "#0f050d",
    },
    baseSpeed: 202,
    maxSpeed: 320,
    icicles: false,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 8,
      kind: "core",
      name: "PRISM CORE",
    },
    dropChance: 0.15,
  },
  {
    name: "TIDAL GALLERY",
    world: 2,
    stage: 1,
    worldName: "AURORA ABYSS",
    stageName: "TIDAL GALLERY",
    subtitle: "A calm tide cave to learn the Prism Ward.",
    hazardHint: "NEW: B RAISES A PRISM WARD - CATCHES ONE BALL",
    clearLine: "Tidal Gallery settles; the Prism Ward holds the tide.",
    tutorialB: true,
    grid: [
      "111S1111",
      "12222221",
      "2S1221S2",
      ".221122.",
    ],
    palette: [
      { main: "#2fd0c0", light: "#c8fff8", dark: "#166f68" },
      { main: "#4f8cff", light: "#cfe0ff", dark: "#23479a" },
      { main: "#ff8a7a", light: "#ffd9d2", dark: "#964237" },
      { main: "#f2c14e", light: "#fff0c2", dark: "#8a6214" },
    ],
    armorPal: { main: "#7fb6c8", light: "#eefcff", dark: "#3b6370" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8f6b", light: "#ffe9df", dark: "#7e2e3b" },
    theme: {
      bg: "#031318", bg2: "#062028", bg3: "#0a3038",
      speck1: "#165a63", speck2: "#0e4048",
      wall: "#1c6f78", wallDark: "#104850", topLine: "#36a0a8",
      accent: "#4ff0d8", accent2: "#ffe066", hud: "#d9fff8", hudDim: "#7fb8b8",
      paddleLight: "#d0fff8", hudBg: "#031318",
    },
    baseSpeed: 176,
    maxSpeed: 288,
    icicles: false,
    deflector: false,
    core: null,
    dropChance: 0.16,
  },
  {
    name: "MIRROR GROTTO",
    world: 2,
    stage: 2,
    worldName: "AURORA ABYSS",
    stageName: "MIRROR GROTTO",
    subtitle: "Vesper the shard-thief guards the mirror seam.",
    hazardHint: "RIVAL: VESPER + ICICLES + DEFLECTOR",
    clearLine: "Vesper yields the mirror shard and slips into the dark.",
    grid: [
      "1AA22AA1",
      "12A..A21",
      "1S2..2S1",
      "221AA122",
      "11.22.11",
    ],
    palette: [
      { main: "#a98cff", light: "#ece0ff", dark: "#513c99" },
      { main: "#63e6b0", light: "#d2fff0", dark: "#25795a" },
      { main: "#ff7fb0", light: "#ffd9e8", dark: "#94375f" },
      { main: "#9fb6d6", light: "#eef5ff", dark: "#4a5d7a" },
    ],
    armorPal: { main: "#b1a3cf", light: "#f5efff", dark: "#574a78" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#d59bff", light: "#f8ecff", dark: "#5e2a94" },
    theme: {
      bg: "#0a0716", bg2: "#140d26", bg3: "#22173d",
      speck1: "#4a3670", speck2: "#332552",
      wall: "#6a5299", wallDark: "#43336b", topLine: "#9378c9",
      accent: "#c9a7ff", accent2: "#7dffd0", hud: "#f3ecff", hudDim: "#a797c7",
      paddleLight: "#f0e4ff", hudBg: "#0a0716",
    },
    baseSpeed: 192,
    maxSpeed: 304,
    icicles: true,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 5,
      kind: "rival",
      name: "VESPER",
    },
    dropChance: 0.14,
  },
  {
    name: "RADIANT THRONE",
    world: 2,
    stage: 3,
    worldName: "AURORA ABYSS",
    stageName: "RADIANT THRONE",
    subtitle: "The Aurora Sovereign guards the dawn lantern.",
    hazardHint: "BOSS: AURORA SOVEREIGN + STORM OF SHARDS",
    clearLine: "The Aurora Sovereign falls; the dawn lantern burns anew.",
    grid: [
      "1AA22AA1",
      "12A..A21",
      "SA2..2AS",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#ffd166", light: "#fff3c4", dark: "#966814" },
      { main: "#ff7a6b", light: "#ffd4cc", dark: "#953328" },
      { main: "#f25ac2", light: "#ffc7ee", dark: "#852268" },
      { main: "#6fe0ff", light: "#d6f8ff", dark: "#1c6f8f" },
    ],
    armorPal: { main: "#d79a86", light: "#ffe9df", dark: "#6f3a42" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ffcf6b", light: "#fff5d6", dark: "#96411f" },
    theme: {
      bg: "#170812", bg2: "#26101c", bg3: "#3a1626",
      speck1: "#6a2c45", speck2: "#4d2036",
      wall: "#a14a63", wallDark: "#6d2f44", topLine: "#d9798a",
      accent: "#ffcf6b", accent2: "#ff8fa8", hud: "#fff0e0", hudDim: "#c79a9f",
      paddleLight: "#ffe8c9", hudBg: "#170812",
    },
    baseSpeed: 204,
    maxSpeed: 326,
    icicles: true,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 10,
      kind: "boss",
      name: "AURORA SOVEREIGN",
    },
    dropChance: 0.17,
  },
  {
    name: "CINDER THRESHOLD",
    world: 3,
    stage: 1,
    worldName: "CINDER GEODE",
    stageName: "CINDER THRESHOLD",
    subtitle: "Ember-lit ledges above the sleeping caldera.",
    hazardHint: "NEW: X PRISM SURGE - CHIPS LOW CRYSTALS (OPTIONAL)",
    clearLine: "Cinder Threshold cools; the surge hums in your lantern.",
    tutorialX: true,
    grid: [
      "1S1221S1",
      "12A22A21",
      "2S1331S2",
      ".221122.",
    ],
    palette: [
      { main: "#e86a3a", light: "#ffd2b8", dark: "#8c2f14" },
      { main: "#f2b84b", light: "#fff0c2", dark: "#8f5e10" },
      { main: "#c94a5e", light: "#ffc9d2", dark: "#7a1f31" },
      { main: "#8a7a9c", light: "#e8e0f2", dark: "#483c5c" },
    ],
    armorPal: { main: "#b08a72", light: "#ffeadb", dark: "#5e3c2a" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff7b3c", light: "#ffe6d1", dark: "#8a3410" },
    theme: {
      bg: "#140604", bg2: "#240b08", bg3: "#3a140c",
      speck1: "#7a2c1a", speck2: "#571c12",
      wall: "#8f3a22", wallDark: "#5c2214", topLine: "#c15a34",
      accent: "#ff8a4c", accent2: "#ffd166", hud: "#ffe8d6", hudDim: "#c99178",
      paddleLight: "#ffd9b8", hudBg: "#140604",
    },
    baseSpeed: 190,
    maxSpeed: 302,
    icicles: false,
    deflector: true,
    core: null,
    dropChance: 0.14,
  },
  {
    name: "OBSIDIAN FORGE",
    world: 3,
    stage: 2,
    worldName: "CINDER GEODE",
    stageName: "OBSIDIAN FORGE",
    subtitle: "Pyra the Slagwright hammers the geode's molten seams.",
    hazardHint: "ELITE: PYRA THE SLAGWRIGHT + SHARDS + DEFLECTOR",
    clearLine: "Pyra's forge dims; her hammer sinks into the slag.",
    grid: [
      "1AA22AA1",
      "12A..A21",
      "S2A..2AS",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#7a5aa8", light: "#e0d0ff", dark: "#3b2860" },
      { main: "#ff7a4a", light: "#ffd6c2", dark: "#8f3214" },
      { main: "#9aa8c4", light: "#eef5ff", dark: "#4a5874" },
      { main: "#d94f8a", light: "#ffcce2", dark: "#84204c" },
    ],
    armorPal: { main: "#8f8aa8", light: "#f2eeff", dark: "#45405e" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff5c6c", light: "#ffe0e4", dark: "#8a2030" },
    theme: {
      bg: "#0c0608", bg2: "#180b10", bg3: "#281018",
      speck1: "#5a2130", speck2: "#3e1622",
      wall: "#6e2a3e", wallDark: "#471a29", topLine: "#99405c",
      accent: "#ff6f91", accent2: "#ffb347", hud: "#ffe3e8", hudDim: "#c48a99",
      paddleLight: "#ffd0da", hudBg: "#0c0608",
    },
    baseSpeed: 202,
    maxSpeed: 318,
    icicles: true,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 7,
      kind: "elite",
      name: "PYRA THE SLAGWRIGHT",
    },
    dropChance: 0.15,
  },
  {
    name: "MOLTEN HEART",
    world: 3,
    stage: 3,
    worldName: "CINDER GEODE",
    stageName: "MOLTEN HEART",
    subtitle: "The Cinder Colossus guards the geode's molten core.",
    hazardHint: "BOSS: CINDER COLOSSUS + SHARD STORM + DEFLECTOR",
    clearLine: "The Cinder Colossus crumbles; embers reveal a deeper eclipse.",
    grid: [
      "2AA11AA2",
      "12A..A21",
      "SA2..2AS",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#ffb347", light: "#fff0cf", dark: "#966214" },
      { main: "#ff5c5c", light: "#ffd0d0", dark: "#8f2222" },
      { main: "#d97a4a", light: "#ffe0c9", dark: "#7e3518" },
      { main: "#f2c14e", light: "#fff3c4", dark: "#8a6214" },
    ],
    armorPal: { main: "#b58a6e", light: "#ffe8d6", dark: "#613c2a" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8a3c", light: "#fff0d6", dark: "#8f3a10" },
    theme: {
      bg: "#180706", bg2: "#2a0d09", bg3: "#42150d",
      speck1: "#8a3220", speck2: "#642216",
      wall: "#a8432b", wallDark: "#6f2919", topLine: "#d96b41",
      accent: "#ffb347", accent2: "#ff5c5c", hud: "#fff0e0", hudDim: "#d4a38d",
      paddleLight: "#ffe1c2", hudBg: "#180706",
    },
    baseSpeed: 208,
    maxSpeed: 328,
    icicles: true,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 12,
      kind: "boss",
      name: "CINDER COLOSSUS",
    },
    dropChance: 0.17,
  },
  {
    name: "UMBRAL GATE",
    world: 4,
    stage: 1,
    worldName: "ECLIPSE SANCTUM",
    stageName: "UMBRAL GATE",
    subtitle: "The final sanctum opens on a gauntlet of starless crystal.",
    hazardHint: "GAUNTLET: DENSE ARMOR + DEFLECTOR - X SURGE READY",
    clearLine: "Umbral Gate yields; the sanctum's inner hall echoes.",
    tutorialX: true,
    grid: [
      "1AA22AA1",
      "2SA22AS2",
      "12A33A21",
      "2SA22AS2",
      "11.22.11",
    ],
    palette: [
      { main: "#7f6cff", light: "#ded8ff", dark: "#3b2f99" },
      { main: "#b8bedc", light: "#f4f6ff", dark: "#5c6284" },
      { main: "#4fd8ff", light: "#d0f7ff", dark: "#1c6f85" },
      { main: "#e8c15c", light: "#fff2c4", dark: "#8a6414" },
    ],
    armorPal: { main: "#8f92b8", light: "#f0f1ff", dark: "#484b70" },
    specialPal: { main: "#ffe08a", light: "#fff6d6", dark: "#8f6a00" },
    corePal: { main: "#8f7cff", light: "#ebe4ff", dark: "#44348f" },
    theme: {
      bg: "#050510", bg2: "#09091c", bg3: "#12102e",
      speck1: "#2c2660", speck2: "#1d1846",
      wall: "#3d3580", wallDark: "#27215a", topLine: "#5c50b0",
      accent: "#9d8cff", accent2: "#ffe08a", hud: "#ece8ff", hudDim: "#9a92c9",
      paddleLight: "#e0d8ff", hudBg: "#050510",
    },
    baseSpeed: 212,
    maxSpeed: 330,
    icicles: false,
    deflector: true,
    core: null,
    dropChance: 0.16,
  },
  {
    name: "HALL OF ECHOES",
    world: 4,
    stage: 2,
    worldName: "ECLIPSE SANCTUM",
    stageName: "HALL OF ECHOES",
    subtitle: "Vesper returns, remade in the sanctum's mirrored dark.",
    hazardHint: "REMATCH: VESPER ASCENDANT + SHARDS + DEFLECTOR",
    clearLine: "Vesper's echo fades; a stolen shard drifts toward the apex.",
    grid: [
      "A112211A",
      "12A..A21",
      "S2A..2AS",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#5fd8e8", light: "#d6fbff", dark: "#1f6f7a" },
      { main: "#c07aff", light: "#f0dcff", dark: "#5e2c94" },
      { main: "#b0b8d4", light: "#f2f5ff", dark: "#565d7a" },
      { main: "#ff7a8a", light: "#ffd6dc", dark: "#8f2c3c" },
    ],
    armorPal: { main: "#9fa8c8", light: "#f0f4ff", dark: "#4c5476" },
    specialPal: { main: "#ffd166", light: "#fff8d6", dark: "#8f5e00" },
    corePal: { main: "#ff8fd0", light: "#ffe4f4", dark: "#8f2c6c" },
    theme: {
      bg: "#06060f", bg2: "#0d0c22", bg3: "#1a163c",
      speck1: "#40367a", speck2: "#2c245e",
      wall: "#5a4a9f", wallDark: "#392f6e", topLine: "#7f6cc8",
      accent: "#7de8ff", accent2: "#ff9bd2", hud: "#eef2ff", hudDim: "#a3a3cc",
      paddleLight: "#d9f6ff", hudBg: "#06060f",
    },
    baseSpeed: 216,
    maxSpeed: 334,
    icicles: true,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 9,
      kind: "elite",
      name: "VESPER ASCENDANT",
    },
    dropChance: 0.16,
  },
  {
    name: "ECLIPSE APEX",
    world: 4,
    stage: 3,
    worldName: "ECLIPSE SANCTUM",
    stageName: "ECLIPSE APEX",
    subtitle: "The Eclipse Archon guards the last light of the cascade.",
    hazardHint: "FINAL BOSS: ECLIPSE ARCHON - THREE PHASES",
    clearLine: "The Eclipse Archon shatters; the Dawn Lantern flares across four worlds.",
    finalBoss: true,
    grid: [
      "1SA22AS1",
      "12A..A21",
      "SA2..2AS",
      "123AA321",
      "11.22.11",
    ],
    palette: [
      { main: "#e8c15c", light: "#fff2c4", dark: "#8a6414" },
      { main: "#6f5ad9", light: "#dcd4ff", dark: "#35288f" },
      { main: "#5fd8e8", light: "#d6fbff", dark: "#1f6f7a" },
      { main: "#d95a7a", light: "#ffd0da", dark: "#8a2038" },
    ],
    armorPal: { main: "#8f8ab0", light: "#f0edff", dark: "#48426a" },
    specialPal: { main: "#ffe08a", light: "#fff6d6", dark: "#8f6a00" },
    corePal: { main: "#c9a7ff", light: "#f4e8ff", dark: "#5a3c9c" },
    theme: {
      bg: "#03040c", bg2: "#070917", bg3: "#10122c",
      speck1: "#2a2860", speck2: "#191842",
      wall: "#4a3f8f", wallDark: "#2e2860", topLine: "#6c5fc0",
      accent: "#ffe08a", accent2: "#7de8ff", hud: "#fff4d6", hudDim: "#b0a9cc",
      paddleLight: "#fff0c9", hudBg: "#03040c",
    },
    baseSpeed: 222,
    maxSpeed: 342,
    icicles: true,
    deflector: true,
    core: {
      x: BRICK_X0 + 3 * (BRICK_W + BRICK_GAP_X),
      y: BRICK_Y0 + 1 * (BRICK_H + BRICK_GAP_Y),
      w: BRICK_W * 2 + BRICK_GAP_X,
      h: BRICK_H * 2 + BRICK_GAP_Y,
      hp: 16,
      kind: "final",
      name: "ECLIPSE ARCHON",
    },
    dropChance: 0.18,
  },
];

const CCD_CYCLE_OVERRIDES = Object.freeze({});
function tuningFor(cycleValue) {
  return cycleTuning(cycleValue, CCD_CYCLE_OVERRIDES);
}

function stageMixSeed(runSeedValue, stageLevel, stageCycle) {
  return mixCycleSeed(`${runSeedValue}|${stageLevel}`, stageCycle);
}

function parseCheckpointCycle(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 99) {
    return 1;
  }
  return normalizeCycle(value, 1);
}

function normalizeCheckpoint(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.v !== CHECKPOINT_VERSION) return null;
  if (typeof raw.level !== "number" || !Number.isInteger(raw.level)) return null;
  if (raw.level < 1 || raw.level > LEVEL_COUNT) return null;
  const level = raw.level;
  const world = Math.floor((level - 1) / 3) + 1;
  const stage = ((level - 1) % 3) + 1;
  if (raw.world !== undefined && raw.world !== world) return null;
  if (raw.stage !== undefined && raw.stage !== stage) return null;
  const seed = raw.seed;
  const seedOk =
    (typeof seed === "number" && Number.isFinite(seed)) ||
    (typeof seed === "string" && seed.length > 0 && seed.length <= 64);
  if (!seedOk) return null;
  if (typeof raw.score !== "number" || !Number.isFinite(raw.score) || raw.score < 0) {
    return null;
  }
  const lives = raw.lives === undefined ? 3 : raw.lives;
  if (typeof lives !== "number" || !Number.isInteger(lives) || lives < 1 || lives > MAX_LIVES) {
    return null;
  }
  const rawStats =
    raw.stats && typeof raw.stats === "object" && !Array.isArray(raw.stats) ? raw.stats : {};
  const stat = (v, max = 1e9) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return 0;
    return Math.min(max, Math.floor(v));
  };
  return {
    v: CHECKPOINT_VERSION,
    world,
    stage,
    level,
    cycle: parseCheckpointCycle(raw.cycle),
    seed,
    score: Math.min(1e9, Math.floor(raw.score)),
    lives,
    stats: {
      stagesCleared: stat(rawStats.stagesCleared, LEVEL_COUNT),
      bonusPoints: stat(rawStats.bonusPoints),
      pickupsCollected: stat(rawStats.pickupsCollected),
    },
  };
}

function cloneCheckpoint(cp) {
  if (!cp) return null;
  return {
    v: CHECKPOINT_VERSION,
    world: cp.world,
    stage: cp.stage,
    level: cp.level,
    cycle: parseCheckpointCycle(cp.cycle),
    seed: cp.seed,
    score: cp.score,
    lives: cp.lives,
    stats: {
      stagesCleared: cp.stats.stagesCleared,
      bonusPoints: cp.stats.bonusPoints,
      pickupsCollected: cp.stats.pickupsCollected,
    },
  };
}

function r(ctx, x, y, w, h, color) {
  if (!(w > 0) || !(h > 0)) return;
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function txt(ctx, str, x, y, color, size = 10, align = "left") {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(String(str), Math.round(x), Math.round(y));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtMul(value) {
  const n = Math.round(Number(value) * 100) / 100;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function drawSpire(ctx, cx, baseY, height, halfW, pal, phase, time) {
  const pulse = Math.sin(time * 3 + phase);
  for (let i = 0; i < height; i++) {
    const y = baseY - 1 - i;
    const frac = i / height;
    const w = Math.max(2, Math.round(halfW * 2 * (1 - frac)));
    const x = cx - Math.floor(w / 2);
    let color = pal.main;
    if (i > height * 0.72) color = pal.light;
    else if (i % 4 === 3) color = pal.dark;
    r(ctx, x, y, w, 1, color);
    r(ctx, x + w - Math.max(1, Math.round(w * 0.22)), y, Math.max(1, Math.round(w * 0.22)), 1, pal.dark);
    if (i > 2 && i % 5 === 2) {
      r(ctx, x + Math.max(1, Math.floor(w * 0.22)), y, Math.max(1, Math.floor(w * 0.18)), 1, pal.light);
    }
    if (i % 7 === 1 && pulse > 0.15) {
      r(ctx, cx, y, 1, 1, "#ffffff");
    }
  }
}

function drawMiner(ctx, x, y, dir, bodyColor) {
  // Legs and boots.
  r(ctx, x + 3, y + 14, 2, 5, "#1b2740");
  r(ctx, x + 7, y + 14, 2, 5, "#1b2740");
  r(ctx, x + 2, y + 18, 4, 1, "#0a101c");
  r(ctx, x + 7, y + 18, 4, 1, "#0a101c");
  // Torso and belt.
  r(ctx, x + 2, y + 8, 8, 5, bodyColor);
  r(ctx, x + 2, y + 11, 8, 2, "#14273a");
  r(ctx, x + 4, y + 9, 4, 1, "#ffb347");
  // Head and helmet lamp.
  r(ctx, x + 3, y + 4, 6, 4, "#d9946a");
  r(ctx, x + 2, y + 1, 8, 2, "#ffd166");
  r(ctx, x + 1, y + 3, 10, 2, "#f0a93b");
  r(ctx, x + 5, y + 1, 2, 2, "#fff8d6");
  // Eye glint facing direction.
  r(ctx, x + (dir > 0 ? 7 : 3), y + 5, 1, 1, "#2a1a18");
  // Arm reaching out.
  if (dir > 0) r(ctx, x + 10, y + 8, 2, 5, "#c9855c");
  else r(ctx, x, y + 8, 2, 5, "#c9855c");
}

function drawLanternProp(ctx, x, y, phase, time) {
  const glow = (Math.sin(time * 5 + phase) + 1) / 2;
  r(ctx, x - 2, y + 2, 12, 7, glow > 0.55 ? "#3a2f14" : "#2a2210");
  r(ctx, x + 2, y - 2, 4, 2, "#7a4a00");
  r(ctx, x + 1, y, 6, 2, "#ffd166");
  r(ctx, x, y + 2, 8, 5, "#ffb347");
  r(ctx, x + 2, y + 2, 2, 3, "#fffbe0");
  r(ctx, x + 1, y + 7, 6, 1, "#e09a2b");
}

function drawLanternIcon(ctx, x, y, lit) {
  if (lit) {
    r(ctx, x + 4, y, 2, 1, "#7a4a00");
    r(ctx, x + 2, y + 1, 6, 2, "#ffd166");
    r(ctx, x + 1, y + 3, 8, 4, "#ffb347");
    r(ctx, x + 3, y + 3, 2, 3, "#fff3c4");
    r(ctx, x + 2, y + 7, 6, 2, "#e09a2b");
    r(ctx, x + 1, y + 9, 8, 1, "#7a4a00");
  } else {
    r(ctx, x + 4, y, 2, 1, "#172238");
    r(ctx, x + 2, y + 1, 6, 2, "#1c2c45");
    r(ctx, x + 1, y + 3, 8, 4, "#142036");
    r(ctx, x + 2, y + 7, 6, 2, "#101a2c");
  }
}

function drawDiamond(ctx, cx, cy, size, main, light, dark) {
  for (let i = 0; i < size; i++) {
    const w = (size - i) * 2;
    const x = cx - w / 2;
    r(ctx, x, cy - size + i, w, 1, i < size / 2 ? light : main);
    r(ctx, x + w - Math.max(1, Math.floor(w * 0.25)), cy - size + i, Math.max(1, Math.floor(w * 0.25)), 1, dark);
  }
  for (let i = 0; i < size; i++) {
    const w = (i + 1) * 2;
    const x = cx - w / 2;
    r(ctx, x, cy + i, w, 1, i > size / 2 ? dark : main);
  }
}

export function createGame({ seed = 1, progress: initialProgress, checkpoint = null } = {}) {
  let rng = createRng(seed);
  let runSeed = seed;
  let cycle = 1;
  let tuning = tuningFor(1);
  let progress = emptyProgress();
  let selectedTierKey = "easy";
  let postWinCheckpoint = null;
  let pendingCheckpoint = null;
  let stageSnapshot = null;
  let titleChoice = "new";
  let hasRun = false;

  let state = "title";
  let score = 0;
  let lives = 3;
  let level = 1;
  let message = "PRESS A / START";
  let animTime = 0;
  let runTime = 0;
  let stagesCleared = 0;
  let bonusPoints = 0;
  let pickupsCollected = 0;

  let paddleX = (W - BASE_PADDLE_W) / 2;
  let waiting = true;
  let balls = [];
  let bricks = [];
  let remaining = 0;
  let particles = [];
  let pickups = [];
  let bolts = [];
  let shards = [];
  let shardWarn = null;
  let shardTimer = 0;
  let icicles = [];
  let deflector = null;

  let boostTimer = 0;
  let boostCooldown = 0;
  let wideTimer = 0;
  let laserTimer = 0;
  let laserFireTimer = 0;
  let slowTimer = 0;
  let multTimer = 0;
  let chillTimer = 0;
  let pendingMulti = 0;
  let effectToast = null;
  let wardTimer = 0;
  let wardCooldown = 0;
  let wardFlash = 0;
  let surgeCooldown = 0;
  let surgeFlash = 0;
  let finalPhase = 1;

  let introTimer = 0;
  let clearTimer = 0;
  let clearTotal = 0;
  let clearKind = "stage";
  let clearBonus = 0;
  let clearReward = 0;

  let loseTimer = 0;
  let loseTotal = BALL_LOST_BEAT;
  let loseX = W / 2;
  let loseY = H - 8;
  let loseCause = "";
  let loseLives = 0;

  let defeatTimer = 0;
  let defeatTotal = DEFEAT_BEAT;
  let defeatX = W / 2;
  let defeatY = H - 8;
  let defeatCause = "";

  let completeTimer = 0;
  let completeTotal = COMPLETE_BEAT;
  let completeReward = 0;
  let tutorialTimer = 0;

  function refreshTuning() {
    tuning = tuningFor(cycle);
  }

  function checkpointTierKey(cp) {
    return cp ? tierKeyForCycle(parseCheckpointCycle(cp.cycle)) : null;
  }

  function targetCycleForKey(tierKey) {
    if (tierKey === "ascend") return ascendStartCycle(progress);
    const base = standardTierCycle(tierKey);
    return base === null ? 1 : base;
  }

  function selectedMatchesCheckpoint() {
    return !!pendingCheckpoint && selectedTierKey === checkpointTierKey(pendingCheckpoint);
  }

  function syncTitleCycle() {
    if (selectedMatchesCheckpoint()) {
      cycle = parseCheckpointCycle(pendingCheckpoint.cycle);
    } else {
      cycle = targetCycleForKey(selectedTierKey);
    }
    refreshTuning();
  }

  function moveSelectedTier(direction) {
    const index = TIERS.findIndex((tier) => tier.key === selectedTierKey);
    const delta = direction < 0 ? -1 : 1;
    const nextIndex = (Math.max(0, index) + delta + TIERS.length) % TIERS.length;
    selectedTierKey = TIERS[nextIndex].key;
    if (pendingCheckpoint) {
      titleChoice = selectedMatchesCheckpoint() ? "continue" : "new";
    }
    syncTitleCycle();
  }

  function currentCfg() {
    return LEVELS[Math.max(0, Math.min(LEVEL_COUNT - 1, level - 1))];
  }

  function currentPaddleW() {
    return wideTimer > 0 ? WIDE_PADDLE_W : BASE_PADDLE_W;
  }

  function scaledHp(baseHp) {
    return Math.max(1, Math.ceil(baseHp * tuning.enemyHpMul));
  }

  function effectivePressure(cfg) {
    const phaseBoost = cfg && cfg.finalBoss ? 1 + 0.2 * Math.max(0, finalPhase - 1) : 1;
    return tuning.pressureMul * phaseBoost;
  }

  function writeStageSnapshot() {
    const cf = currentCfg();
    stageSnapshot = {
      v: CHECKPOINT_VERSION,
      world: cf.world,
      stage: cf.stage,
      level,
      cycle,
      seed: runSeed,
      score: Math.min(1e9, Math.max(0, Math.floor(score))),
      lives: clamp(Math.floor(lives), 1, MAX_LIVES),
      stats: {
        stagesCleared,
        bonusPoints,
        pickupsCollected,
      },
    };
  }

  function writeNextCycleCheckpoint() {
    postWinCheckpoint = {
      v: CHECKPOINT_VERSION,
      world: 1,
      stage: 1,
      level: 1,
      cycle: nextCycle(cycle),
      seed: runSeed,
      score: 0,
      lives: 3,
      stats: {
        stagesCleared: 0,
        bonusPoints: 0,
        pickupsCollected: 0,
      },
    };
  }

  function spawnParticles(x, y, pal, count = 6, speedScale = 1) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.7;
      const sp = (35 + rng.next() * 80) * speedScale;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 18,
        life: 0.3 + rng.next() * 0.24,
        color: i % 2 === 0 ? pal.light : pal.main,
        size: i % 4 === 0 ? 3 : 2,
      });
    }
  }

  function updateParticles(step) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= step;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += 110 * step;
    }
  }

  function resetBallWaiting() {
    waiting = true;
    const pw = currentPaddleW();
    const cfg = currentCfg();
    const bx = paddleX + pw / 2;
    const by = PADDLE_Y - BALL_R - 1;
    balls = [{ x: bx, y: by, ux: 0, uy: -1, speed: cfg.baseSpeed }];
  }

  function loadLevel(index, showIntro) {
    const safeIndex = Math.max(0, Math.min(LEVEL_COUNT - 1, index));
    level = safeIndex + 1;
    const cfg = LEVELS[safeIndex];
    rng = createRng(stageMixSeed(runSeed, level, cycle));
    runTime = 0;

    bricks = [];
    remaining = 0;
    for (let ry = 0; ry < cfg.grid.length; ry++) {
      const rowStr = cfg.grid[ry];
      for (let cx = 0; cx < COLS; cx++) {
        const ch = rowStr[cx] || ".";
        if (ch === "." || ch === " ") continue;
        let kind = "normal";
        let baseHp = 1;
        let palIndex = 0;
        let drop = false;
        if (ch === "A") {
          kind = "armored";
          baseHp = 2;
        } else if (ch === "S") {
          kind = "special";
          baseHp = 1;
          drop = true;
        } else {
          const parsed = parseInt(ch, 10);
          palIndex = Number.isFinite(parsed) ? Math.max(0, parsed - 1) : 0;
        }
        const hp = scaledHp(baseHp);
        bricks.push({
          col: cx,
          row: ry,
          x: BRICK_X0 + cx * (BRICK_W + BRICK_GAP_X),
          y: BRICK_Y0 + ry * (BRICK_H + BRICK_GAP_Y),
          w: BRICK_W,
          h: BRICK_H,
          alive: true,
          kind,
          hp,
          maxHp: hp,
          palIndex,
          drop,
          flash: 0,
        });
        remaining++;
      }
    }
    if (cfg.core) {
      const coreHp = scaledHp(cfg.core.hp);
      bricks.push({
        col: -1,
        row: -1,
        x: cfg.core.x,
        y: cfg.core.y,
        w: cfg.core.w,
        h: cfg.core.h,
        alive: true,
        kind: cfg.core.kind || "core",
        name: cfg.core.name || "PRISM CORE",
        hp: coreHp,
        maxHp: coreHp,
        palIndex: 0,
        drop: true,
        flash: 0,
      });
      remaining++;
    }

    particles = [];
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    effectToast = null;
    boostTimer = 0;
    boostCooldown = 0;
    wideTimer = 0;
    laserTimer = 0;
    laserFireTimer = 0;
    slowTimer = 0;
    multTimer = 0;
    chillTimer = 0;
    pendingMulti = 0;
    wardTimer = 0;
    wardCooldown = 0;
    wardFlash = 0;
    surgeCooldown = 0;
    surgeFlash = 0;
    finalPhase = 1;
    clearTimer = 0;
    clearTotal = 0;
    clearBonus = 0;
    clearReward = 0;
    loseTimer = 0;
    defeatTimer = 0;
    completeTimer = 0;
    introTimer = showIntro ? INTRO_TIME : 0;
    tutorialTimer = (cfg.tutorialB || cfg.tutorialX) ? 5.0 : 0;

    if (cfg.icicles) {
      icicles = [];
      for (let i = 0; i < 6; i++) {
        icicles.push({
          x: 48 + i * 45 + (i % 2 === 0 ? 0 : 5),
          len: 7 + ((i * 5 + 3) % 7),
          phase: i * 0.7,
        });
      }
      shardTimer = Math.max(0.4, 2.2 / effectivePressure(cfg));
    } else {
      icicles = [];
      shardTimer = 0;
    }

    if (cfg.deflector) {
      deflector = {
        x: (W - 38) / 2,
        y: 156,
        w: 38,
        h: 6,
        dir: 1,
        speed: 62,
        flash: 0,
      };
    } else {
      deflector = null;
    }

    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    resetBallWaiting();
    writeStageSnapshot();
    message = "";
  }

  function clearTransientState() {
    particles = [];
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    icicles = [];
    deflector = null;
    bricks = [];
    remaining = 0;
    boostTimer = 0;
    boostCooldown = 0;
    wideTimer = 0;
    laserTimer = 0;
    laserFireTimer = 0;
    slowTimer = 0;
    multTimer = 0;
    chillTimer = 0;
    pendingMulti = 0;
    effectToast = null;
    wardTimer = 0;
    wardCooldown = 0;
    wardFlash = 0;
    surgeCooldown = 0;
    surgeFlash = 0;
    finalPhase = 1;
    introTimer = 0;
    clearTimer = 0;
    clearTotal = 0;
    clearKind = "stage";
    clearBonus = 0;
    clearReward = 0;
    loseTimer = 0;
    defeatTimer = 0;
    completeTimer = 0;
    tutorialTimer = 0;
  }

  function startRunInternal() {
    if (selectedMatchesCheckpoint() && titleChoice === "continue") {
      restoreFromCheckpoint(pendingCheckpoint);
      return true;
    }
    if (!isTierUnlocked(selectedTierKey, progress)) return false;
    cycle = targetCycleForKey(selectedTierKey);
    refreshTuning();
    rng = createRng(mixCycleSeed(runSeed, cycle));
    score = 0;
    lives = 3;
    level = 1;
    animTime = 0;
    runTime = 0;
    stagesCleared = 0;
    bonusPoints = 0;
    pickupsCollected = 0;
    clearTransientState();
    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    hasRun = true;
    pendingCheckpoint = null;
    postWinCheckpoint = null;
    titleChoice = "new";
    stageSnapshot = null;
    loadLevel(0, true);
    state = "playing";
    message = "";
    return true;
  }

  function restoreFromCheckpoint(cp) {
    runSeed = cp.seed;
    cycle = parseCheckpointCycle(cp.cycle);
    selectedTierKey = tierKeyForCycle(cycle);
    refreshTuning();
    score = cp.score;
    lives = cp.lives;
    level = cp.level;
    animTime = 0;
    runTime = 0;
    stagesCleared = cp.stats.stagesCleared;
    bonusPoints = cp.stats.bonusPoints;
    pickupsCollected = cp.stats.pickupsCollected;
    clearTransientState();
    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    hasRun = true;
    pendingCheckpoint = null;
    postWinCheckpoint = null;
    titleChoice = "new";
    stageSnapshot = null;
    loadLevel(cp.level - 1, true);
    state = "playing";
    message = "";
  }

  function reset(seedValue = 1, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    const cp = normalizeCheckpoint(opts.checkpoint);
    progress = normalizeProgress(opts.progress !== undefined ? opts.progress : emptyProgress());
    runSeed = seedValue;
    selectedTierKey = cp ? checkpointTierKey(cp) : "easy";
    cycle = cp ? parseCheckpointCycle(cp.cycle) : targetCycleForKey(selectedTierKey);
    refreshTuning();
    rng = createRng(runSeed);
    score = 0;
    lives = 3;
    level = cp ? cp.level : 1;
    animTime = 0;
    runTime = 0;
    stagesCleared = 0;
    bonusPoints = 0;
    pickupsCollected = 0;
    paddleX = clamp((W - BASE_PADDLE_W) / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    clearTransientState();
    hasRun = false;
    pendingCheckpoint = cp ? cloneCheckpoint(cp) : null;
    postWinCheckpoint = null;
    stageSnapshot = null;
    titleChoice = cp ? "continue" : "new";
    message = "PRESS A / START";

    if (opts.skipTitle === true) {
      if (cp) {
        restoreFromCheckpoint(cp);
      } else {
        startRunInternal();
      }
    } else {
      state = "title";
      balls = [];
    }
  }

  function getCheckpoint() {
    if (state === "title") {
      return pendingCheckpoint ? cloneCheckpoint(pendingCheckpoint) : null;
    }
    if ((state === "won" || (state === "playing" && completeTimer > 0)) && postWinCheckpoint) {
      return cloneCheckpoint(postWinCheckpoint);
    }
    if (!hasRun || !stageSnapshot) return null;
    return cloneCheckpoint(stageSnapshot);
  }

  function launch() {
    if (!waiting) return;
    const cfg = currentCfg();
    const baseAngle = (rng.next() * 2 - 1) * 0.44;
    const count = 1 + Math.min(2, pendingMulti);
    const angles = count === 1
      ? [baseAngle]
      : count === 2
        ? [baseAngle - 0.36, baseAngle + 0.36]
        : [baseAngle - 0.5, baseAngle, baseAngle + 0.5];
    const pw = currentPaddleW();
    const bx = paddleX + pw / 2;
    const by = PADDLE_Y - BALL_R - 1;
    balls = [];
    for (let i = 0; i < angles.length; i++) {
      const ang = clamp(angles[i], -0.8, 0.8);
      balls.push({
        x: bx,
        y: by,
        ux: Math.sin(ang),
        uy: -Math.cos(ang),
        speed: cfg.baseSpeed,
      });
    }
    waiting = false;
    pendingMulti = 0;
    boostCooldown = Math.min(boostCooldown, 0.25);
    spawnParticles(bx, by, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 4, 0.7);
  }

  function spawnPickup(x, y, forcedType) {
    const type = forcedType || rng.pick(PICKUP_TYPES);
    pickups.push({
      x,
      x0: clamp(x, SIDE + 8, W - SIDE - 8),
      y,
      type,
      vy: 58 + level * 6,
      t: 0,
      phase: rng.next() * Math.PI * 2,
    });
  }

  function maybeDrop(br) {
    if (br.kind === "core") {
      spawnPickup(br.x + br.w * 0.3, br.y + br.h * 0.5, "life");
      spawnPickup(br.x + br.w * 0.7, br.y + br.h * 0.5);
      return;
    }
    if (br.kind === "rival") {
      spawnPickup(br.x + br.w * 0.3, br.y + br.h * 0.5, "life");
      spawnPickup(br.x + br.w * 0.7, br.y + br.h * 0.5);
      return;
    }
    if (br.kind === "elite") {
      spawnPickup(br.x + br.w * 0.25, br.y + br.h * 0.5, "life");
      spawnPickup(br.x + br.w * 0.5, br.y + br.h * 0.5);
      spawnPickup(br.x + br.w * 0.75, br.y + br.h * 0.5);
      return;
    }
    if (br.kind === "boss" || br.kind === "final") {
      spawnPickup(br.x + br.w * 0.25, br.y + br.h * 0.5, "life");
      spawnPickup(br.x + br.w * 0.5, br.y + br.h * 0.5, "dawn");
      spawnPickup(br.x + br.w * 0.75, br.y + br.h * 0.5);
      if (br.kind === "final") {
        spawnPickup(br.x + br.w * 0.4, br.y + br.h * 0.5);
      }
      return;
    }
    if (br.kind === "special" || br.drop) {
      spawnPickup(br.x + br.w / 2, br.y + br.h / 2);
      return;
    }
    const cfg = currentCfg();
    let chance = cfg.dropChance;
    if (br.kind === "armored") chance += 0.32;
    if (rng.chance(chance)) {
      spawnPickup(br.x + br.w / 2, br.y + br.h / 2);
    }
  }

  function brickPalette(br, cfg) {
    if (br.kind === "armored") return cfg.armorPal;
    if (br.kind === "special") return cfg.specialPal;
    if (
      br.kind === "core" ||
      br.kind === "rival" ||
      br.kind === "elite" ||
      br.kind === "boss" ||
      br.kind === "final"
    ) return cfg.corePal;
    return cfg.palette[br.palIndex % cfg.palette.length];
  }

  function beginClear() {
    if (clearTimer > 0 || completeTimer > 0) return;
    const cfg = currentCfg();
    const bonus = Math.max(
      1,
      Math.round((100 * level + lives * 25) * tuning.bonusMul * tuning.scoreMul),
    );
    clearBonus = bonus;
    score += bonus;
    bonusPoints += bonus;
    stagesCleared += 1;
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    wardTimer = 0;
    spawnParticles(W / 2, 90, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 16, 1.4);

    if (level >= LEVEL_COUNT) {
      const reward = Math.max(1, Math.round(500 * tuning.bonusMul * tuning.scoreMul));
      clearReward = reward;
      completeReward = reward;
      score += reward;
      bonusPoints += reward;
      writeNextCycleCheckpoint();
      clearKind = "complete";
      completeTotal = COMPLETE_BEAT;
      completeTimer = completeTotal;
      message = "";
      spawnParticles(W / 2, 70, { main: "#fff3c4", light: "#ffffff" }, 20, 1.6);
      return;
    }

    if (level === 3) {
      clearKind = "world";
      clearTotal = WORLD_CLEAR_BEAT;
      clearTimer = clearTotal;
      message = WORLD1_CLEAR_MESSAGE;
    } else if (cfg.stage === 3) {
      clearKind = "world";
      clearTotal = WORLD_CLEAR_BEAT;
      clearTimer = clearTotal;
      message =
        cfg.world === 2
          ? WORLD2_CLEAR_MESSAGE
          : cfg.world === 3
            ? WORLD3_CLEAR_MESSAGE
            : WORLD1_CLEAR_MESSAGE;
    } else {
      clearKind = "stage";
      clearTotal = STAGE_CLEAR_BEAT;
      clearTimer = clearTotal;
      message = `${cfg.name} CLEARED`;
    }
  }

  function damageBrick(br, source, hitX, hitY) {
    if (!br.alive) return false;
    const cfg = currentCfg();
    const pal = brickPalette(br, cfg);
    const bigCore =
      br.kind === "core" ||
      br.kind === "rival" ||
      br.kind === "elite" ||
      br.kind === "boss" ||
      br.kind === "final";
    br.hp--;
    br.flash = 0.14;
    if (br.hp > 0) {
      spawnParticles(hitX, hitY, pal, bigCore ? 5 : 3, 0.7);
      if (source === "bolt") score += Math.max(1, Math.round(2 * tuning.scoreMul));
      return false;
    }
    br.alive = false;
    remaining = Math.max(0, remaining - 1);
    const base =
      br.kind === "final" ? 400 : br.kind === "boss" ? 250 : br.kind === "elite" ? 220 :
      br.kind === "rival" ? 200 : br.kind === "core" ? 150 :
      br.kind === "armored" ? 30 : br.kind === "special" ? 20 : 10;
    const mult = (multTimer > 0 ? 2 : 1) * (boostTimer > 0 ? 2 : 1);
    score += Math.round(base * level * mult * tuning.scoreMul);
    spawnParticles(
      br.x + br.w / 2,
      br.y + br.h / 2,
      pal,
      bigCore ? 20 : br.kind === "armored" ? 10 : 6,
      bigCore ? 1.5 : 1,
    );
    if (br.kind === "core") {
      effectToast = { text: "PRISM CORE SHATTERED!", color: cfg.theme.accent2, timer: 1.3 };
    } else if (br.kind === "rival") {
      effectToast = { text: "VESPER YIELDS THE SEAM!", color: cfg.theme.accent2, timer: 1.4 };
    } else if (br.kind === "elite") {
      const eliteText =
        br.name === "PYRA THE SLAGWRIGHT"
          ? "PYRA YIELDS THE FORGE!"
          : br.name === "VESPER ASCENDANT"
            ? "VESPER ASCENDANT SHATTERED!"
            : `${br.name} SHATTERED!`;
      effectToast = { text: eliteText, color: cfg.theme.accent2, timer: 1.5 };
    } else if (br.kind === "boss") {
      const bossText =
        br.name === "AURORA SOVEREIGN"
          ? "AURORA SOVEREIGN SHATTERED!"
          : `${br.name || "BOSS"} SHATTERED!`;
      effectToast = { text: bossText, color: cfg.theme.accent2, timer: 1.5 };
    } else if (br.kind === "final") {
      effectToast = { text: "THE ECLIPSE ARCHON FALLS!", color: cfg.theme.accent2, timer: 1.7 };
    }
    maybeDrop(br);
    if (remaining <= 0) {
      beginClear();
      return true;
    }
    return true;
  }

  function applyPickup(p) {
    const def = PICKUPS[p.type];
    const cfg = currentCfg();
    const potency = Math.max(1, tuning.bonusMul);
    if (p.type === "wide") {
      wideTimer = Math.max(wideTimer, 12 * potency);
    } else if (p.type === "multi") {
      if (waiting) {
        pendingMulti = Math.min(2, pendingMulti + 2);
      } else if (balls.length > 0) {
        const src = balls[0];
        const add = Math.min(2, 3 - balls.length);
        const baseAngle = Math.atan2(src.ux, -src.uy);
        for (let i = 0; i < add; i++) {
          const sign = i === 0 ? -1 : 1;
          const ang = clamp(baseAngle + sign * 0.5, -0.82, 0.82);
          balls.push({
            x: src.x + sign * 5,
            y: src.y,
            ux: Math.sin(ang),
            uy: -Math.cos(ang),
            speed: src.speed,
          });
        }
      }
    } else if (p.type === "laser") {
      laserTimer = Math.max(laserTimer, 8 * potency);
      laserFireTimer = 0.08;
    } else if (p.type === "slow") {
      slowTimer = Math.max(slowTimer, 8 * potency);
    } else if (p.type === "mult") {
      multTimer = Math.max(multTimer, 10 * potency);
    } else if (p.type === "life" || p.type === "dawn") {
      lives = Math.min(MAX_LIVES, lives + 1);
    }
    pickupsCollected += 1;
    score += Math.max(1, Math.round(25 * level * tuning.bonusMul * tuning.scoreMul));
    effectToast = { text: def.name, color: def.light, timer: 1.4 };
    spawnParticles(p.x, p.y, { main: def.color, light: def.light }, 8, 1);
    // Extra sparkle above the paddle.
    spawnParticles(paddleX + currentPaddleW() / 2, PADDLE_Y - 4, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 5, 0.8);
  }

  function loseLife(impactX, impactY) {
    lives--;
    balls = [];
    pickups = [];
    bolts = [];
    shards = [];
    shardWarn = null;
    pendingMulti = 0;
    boostTimer = 0;
    wardTimer = 0;
    wardFlash = 0;
    effectToast = null;
    const cfg = currentCfg();
    const ix = clamp(Number.isFinite(impactX) ? impactX : W / 2, SIDE + 4, W - SIDE - 4);
    const iy = clamp(Number.isFinite(impactY) ? impactY : H - 5, TOP + 8, H - 4);
    spawnParticles(ix, iy, { main: cfg.theme.accent2, light: "#fffbe8" }, 12, 1.15);

    if (lives <= 0) {
      lives = 0;
      defeatX = ix;
      defeatY = iy;
      defeatTotal = DEFEAT_BEAT;
      defeatTimer = defeatTotal;
      defeatCause = "THE LAST BALL FELL PAST THE PADDLE - NO LANTERNS LEFT";
      message = "LAST LANTERN SHATTERED";
      return;
    }

    loseX = ix;
    loseY = iy;
    loseLives = lives;
    loseCause = "THE BALL SLIPPED PAST YOUR PADDLE";
    loseTotal = BALL_LOST_BEAT;
    loseTimer = loseTotal;
    message = `BALL LOST - ${lives} ${lives === 1 ? "LANTERN" : "LANTERNS"} LEFT`;
    const pw = currentPaddleW();
    paddleX = clamp(paddleX, SIDE, W - SIDE - pw);
  }

  function stepBall(b, step) {
    const cfg = currentCfg();
    const speedFactor = (slowTimer > 0 ? 0.72 : 1) * (boostTimer > 0 ? BOOST_MULT : 1);
    const dist = b.speed * speedFactor * step;
    const substeps = Math.max(1, Math.ceil(dist / 3.5));
    const sd = dist / substeps;
    for (let s = 0; s < substeps; s++) {
      b.x += b.ux * sd;
      b.y += b.uy * sd;

      // Side and top walls.
      if (b.x - BALL_R < SIDE) {
        b.x = SIDE + BALL_R;
        b.ux = Math.abs(b.ux);
      } else if (b.x + BALL_R > W - SIDE) {
        b.x = W - SIDE - BALL_R;
        b.ux = -Math.abs(b.ux);
      }
      if (b.y - BALL_R < TOP) {
        b.y = TOP + BALL_R;
        b.uy = Math.abs(b.uy);
      }

      // Paddle bounce.
      const pw = currentPaddleW();
      if (
        b.uy > 0 &&
        b.y + BALL_R >= PADDLE_Y &&
        b.y - BALL_R <= PADDLE_Y + PADDLE_H &&
        b.x + BALL_R >= paddleX &&
        b.x - BALL_R <= paddleX + pw
      ) {
        const offset = clamp((b.x - (paddleX + pw / 2)) / (pw / 2), -1, 1);
        const angle = offset * 1.05;
        b.ux = Math.sin(angle);
        b.uy = -Math.cos(angle);
        b.y = PADDLE_Y - BALL_R;
        b.speed = Math.min(cfg.maxSpeed, b.speed + 3);
      }

      // Prism Ward (B): catches one descending ball at the ward line.
      if (
        wardTimer > 0 &&
        b.uy > 0 &&
        b.y + BALL_R >= WARD_Y &&
        b.y - BALL_R <= WARD_Y + 5
      ) {
        b.y = WARD_Y - BALL_R;
        const off = clamp((b.x - W / 2) / (W / 2), -1, 1);
        const wardAngle = off * 0.78;
        b.ux = Math.sin(wardAngle);
        b.uy = -Math.cos(wardAngle);
        wardTimer = 0;
        wardFlash = 0.32;
        effectToast = { text: "PRISM WARD SAVE!", color: "#d6fff8", timer: 1.1 };
        spawnParticles(b.x, WARD_Y, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 10, 1.1);
      }

      // Moving prism deflector (one-way top surface turns descending balls back up).
      if (deflector && b.uy > 0 && b.y <= deflector.y + deflector.h) {
        const cx = clamp(b.x, deflector.x, deflector.x + deflector.w);
        const cy = clamp(b.y, deflector.y, deflector.y + deflector.h);
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy <= BALL_R * BALL_R) {
          b.y = deflector.y - BALL_R;
          const off = clamp((b.x - (deflector.x + deflector.w / 2)) / (deflector.w / 2), -1, 1);
          const ux = clamp(b.ux + off * 0.35, -0.85, 0.85);
          b.ux = ux;
          b.uy = -Math.sqrt(Math.max(0.05, 1 - ux * ux));
          deflector.flash = 0.16;
          spawnParticles(b.x, deflector.y, { main: cfg.theme.accent2, light: "#fff8d6" }, 4, 0.7);
        }
      }

      // Brick collisions, one brick per substep.
      for (let i = 0; i < bricks.length; i++) {
        const br = bricks[i];
        if (!br.alive) continue;
        const cx = clamp(b.x, br.x, br.x + br.w);
        const cy = clamp(b.y, br.y, br.y + br.h);
        const dx = b.x - cx;
        const dy = b.y - cy;
        if (dx * dx + dy * dy > BALL_R * BALL_R) continue;

        const ox = Math.min(b.x + BALL_R - br.x, br.x + br.w - (b.x - BALL_R));
        const oy = Math.min(b.y + BALL_R - br.y, br.y + br.h - (b.y - BALL_R));
        if (ox < oy) {
          if (b.x < br.x + br.w / 2) {
            b.x -= ox;
            b.ux = -Math.abs(b.ux);
          } else {
            b.x += ox;
            b.ux = Math.abs(b.ux);
          }
        } else {
          if (b.y < br.y + br.h / 2) {
            b.y -= oy;
            b.uy = -Math.abs(b.uy);
          } else {
            b.y += oy;
            b.uy = Math.abs(b.uy);
          }
        }
        damageBrick(br, "ball", b.x, b.y);
        if (clearTimer > 0 || completeTimer > 0) return "cleared";
        break;
      }

      if (b.y - BALL_R > H) return "lost";
    }
    return "ok";
  }

  function updateDeflector(step) {
    if (!deflector) return;
    deflector.flash = Math.max(0, deflector.flash - step);
    const deflectorSpeed = Math.min(260, deflector.speed * effectivePressure(currentCfg()));
    deflector.x += deflector.dir * deflectorSpeed * step;
    const minX = SIDE + 4;
    const maxX = W - SIDE - 4 - deflector.w;
    if (deflector.x <= minX) {
      deflector.x = minX;
      deflector.dir = 1;
    } else if (deflector.x >= maxX) {
      deflector.x = maxX;
      deflector.dir = -1;
    }
  }

  function updateIcicles(step, cfg) {
    if (!cfg.icicles) return;
    const pressure = Math.max(1, effectivePressure(cfg));
    shardTimer -= step;
    if (shardTimer <= 0 && !shardWarn && shards.length < 3 && icicles.length > 0) {
      const pick = icicles[rng.int(0, icicles.length - 1)];
      shardWarn = { x: pick.x, t: Math.max(0.25, 0.55 / pressure) };
      shardTimer = Math.max(0.45, (2.5 + rng.next() * 1.8) / pressure);
    }
    if (shardWarn) {
      shardWarn.t -= step;
      if (shardWarn.t <= 0) {
        const fallSpeed = Math.min(520, (160 + (level - 1) * 14) * pressure);
        shards.push({ x: shardWarn.x, y: TOP + 5, vy: fallSpeed, len: 12 });
        shardWarn = null;
      }
    }
    const pw = currentPaddleW();
    for (let i = shards.length - 1; i >= 0; i--) {
      const sh = shards[i];
      sh.y += sh.vy * step;
      if (wardTimer > 0 && sh.y >= WARD_Y - 2 && sh.y - 10 <= WARD_Y + 4) {
        effectToast = { text: "WARD SHATTERED SHARD!", color: "#d6fff8", timer: 1.0 };
        spawnParticles(sh.x, WARD_Y, { main: "#9fe8ff", light: "#f0fdff" }, 7, 0.9);
        wardFlash = 0.22;
        shards.splice(i, 1);
        continue;
      }
      if (
        sh.y + sh.len >= PADDLE_Y &&
        sh.y <= PADDLE_Y + PADDLE_H &&
        sh.x + 3 >= paddleX &&
        sh.x - 3 <= paddleX + pw
      ) {
        chillTimer = Math.max(chillTimer, 1.3);
        effectToast = { text: "CHILLED!", color: "#bfefff", timer: 1.0 };
        spawnParticles(sh.x, PADDLE_Y, { main: "#9fe8ff", light: "#f0fdff" }, 6, 0.8);
        shards.splice(i, 1);
        continue;
      }
      if (sh.y > H + 10) shards.splice(i, 1);
    }
  }

  function updateBolts(step) {
    for (let i = bolts.length - 1; i >= 0; i--) {
      const bolt = bolts[i];
      if (!bolt) continue;
      bolt.y += bolt.vy * step;
      bolt.life -= step;
      if (bolt.y < TOP - 4 || bolt.life <= 0) {
        bolts.splice(i, 1);
        continue;
      }
      let hit = false;
      for (let j = 0; j < bricks.length; j++) {
        const br = bricks[j];
        if (!br.alive) continue;
        if (
          bolt.x + 2 >= br.x &&
          bolt.x - 2 <= br.x + br.w &&
          bolt.y <= br.y + br.h &&
          bolt.y + 7 >= br.y
        ) {
          damageBrick(br, "bolt", bolt.x, br.y + br.h / 2);
          hit = true;
          break;
        }
      }
      if (clearTimer > 0 || completeTimer > 0) return;
      if (hit) bolts.splice(i, 1);
    }
  }

  function updatePickups(step) {
    const pw = currentPaddleW();
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.t += step;
      p.y += p.vy * step;
      p.x = p.x0 + Math.sin(p.t * 4.2 + p.phase) * 3;
      if (
        p.x + 7 >= paddleX &&
        p.x - 7 <= paddleX + pw &&
        p.y + 7 >= PADDLE_Y &&
        p.y - 7 <= PADDLE_Y + PADDLE_H
      ) {
        applyPickup(p);
        pickups.splice(i, 1);
        continue;
      }
      if (p.y - 10 > H) pickups.splice(i, 1);
    }
  }

  function performSurge() {
    const cfg = currentCfg();
    const pw = currentPaddleW();
    surgeCooldown = SURGE_COOLDOWN;
    surgeFlash = 0.32;
    spawnParticles(
      paddleX + pw / 2,
      PADDLE_Y - 8,
      { main: cfg.theme.accent, light: cfg.theme.paddleLight },
      10,
      1.2,
    );
    let cleared = 0;
    while (cleared < SURGE_SHARD_CLEAR && shards.length > 0) {
      let idx = 0;
      for (let i = 1; i < shards.length; i++) {
        if (shards[i].y > shards[idx].y) idx = i;
      }
      const s = shards[idx];
      spawnParticles(s.x, s.y, { main: "#9fe8ff", light: "#ffffff" }, 5, 0.8);
      shards.splice(idx, 1);
      cleared++;
    }
    const targets = bricks
      .filter((br) => br.alive)
      .sort((a, b) => (b.y - a.y) || (a.x - b.x))
      .slice(0, SURGE_CHIP_LIMIT);
    let hits = 0;
    for (let i = 0; i < targets.length; i++) {
      const br = targets[i];
      if (!br.alive) continue;
      damageBrick(br, "surge", br.x + br.w / 2, br.y + br.h / 2);
      hits++;
      if (clearTimer > 0 || completeTimer > 0) break;
    }
    if (clearTimer <= 0 && completeTimer <= 0) {
      effectToast = {
        text: hits > 0 || cleared > 0 ? "PRISM SURGE!" : "PRISM SURGE READY",
        color: "#ffe08a",
        timer: 1.1,
      };
    }
  }

  function updateGame(input, dt) {
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
    if (step <= 0) return;

    if (state === "title") {
      animTime += step;
      if (input.hit(BUTTON_BITS.LEFT)) {
        moveSelectedTier(-1);
      } else if (input.hit(BUTTON_BITS.RIGHT)) {
        moveSelectedTier(1);
      }
      if (pendingCheckpoint) {
        const toggle =
          input.hit(BUTTON_BITS.UP) ||
          input.hit(BUTTON_BITS.DOWN) ||
          input.hit(BUTTON_BITS.X) ||
          input.hit(BUTTON_BITS.Y);
        if (toggle) {
          titleChoice = titleChoice === "continue" ? "new" : "continue";
        }
      }
      return;
    }
    if (state !== "playing") return;

    animTime += step;
    runTime += step;
    updateParticles(step);

    if (introTimer > 0) {
      introTimer = Math.max(0, introTimer - step);
      const pw = currentPaddleW();
      if (balls.length > 0) {
        balls[0].x = paddleX + pw / 2;
        balls[0].y = PADDLE_Y - BALL_R - 1;
      }
      return;
    }

    if (loseTimer > 0) {
      loseTimer = Math.max(0, loseTimer - step);
      wardFlash = Math.max(0, wardFlash - step);
      if (loseTimer <= 0) {
        loseTimer = 0;
        resetBallWaiting();
        message = "";
      }
      return;
    }

    if (defeatTimer > 0) {
      defeatTimer = Math.max(0, defeatTimer - step);
      if (defeatTimer <= 0) {
        defeatTimer = 0;
        state = "over";
        message = OVER_MESSAGE;
        balls = [];
        pickups = [];
        shards = [];
        shardWarn = null;
        bolts = [];
      }
      return;
    }

    if (clearTimer > 0) {
      clearTimer -= step;
      const elapsed = clearTotal - clearTimer;
      const skip =
        elapsed >= CLEAR_SKIP_DELAY &&
        (input.hit(BUTTON_BITS.A) || input.hit(BUTTON_BITS.B));
      if (clearTimer <= 0 || skip) {
        clearTimer = 0;
        if (level < LEVEL_COUNT) {
          loadLevel(level, true);
          state = "playing";
          message = "";
        }
      }
      return;
    }

    if (completeTimer > 0) {
      completeTimer -= step;
      const elapsed = completeTotal - completeTimer;
      const skip =
        elapsed >= COMPLETE_SKIP_DELAY &&
        (input.hit(BUTTON_BITS.A) || input.hit(BUTTON_BITS.B));
      if (completeTimer <= 0 || skip) {
        completeTimer = 0;
        const nextC = nextCycle(cycle);
        message =
          cycle > 1
            ? `${ENDING_MESSAGE} Cycle ${cycle} cleared; Cycle ${nextC} awaits.`
            : ENDING_MESSAGE;
        state = "won";
        balls = [];
        pickups = [];
        shards = [];
        shardWarn = null;
        bolts = [];
        const cfg = currentCfg();
        spawnParticles(W / 2, 100, { main: cfg.theme.accent2, light: "#fff8d6" }, 18, 1.5);
      }
      return;
    }

    const cfg = currentCfg();

    // Timed effects and boost.
    const wasWide = wideTimer > 0;
    wideTimer = Math.max(0, wideTimer - step);
    if (wasWide && wideTimer <= 0) {
      const center = paddleX + WIDE_PADDLE_W / 2;
      paddleX = clamp(center - BASE_PADDLE_W / 2, SIDE, W - SIDE - BASE_PADDLE_W);
    }
    laserTimer = Math.max(0, laserTimer - step);
    slowTimer = Math.max(0, slowTimer - step);
    multTimer = Math.max(0, multTimer - step);
    chillTimer = Math.max(0, chillTimer - step);
    boostTimer = Math.max(0, boostTimer - step);
    boostCooldown = Math.max(0, boostCooldown - step);
    wardTimer = Math.max(0, wardTimer - step);
    wardCooldown = Math.max(0, wardCooldown - step);
    wardFlash = Math.max(0, wardFlash - step);
    surgeCooldown = Math.max(0, surgeCooldown - step);
    surgeFlash = Math.max(0, surgeFlash - step);
    tutorialTimer = Math.max(0, tutorialTimer - step);
    if (effectToast) {
      effectToast.timer -= step;
      if (effectToast.timer <= 0) effectToast = null;
    }
    for (let i = 0; i < bricks.length; i++) {
      if (bricks[i].flash > 0) bricks[i].flash = Math.max(0, bricks[i].flash - step);
    }

    // Final boss escalation: three deterministic phases with visible transitions.
    if (cfg.finalBoss) {
      let finalCore = null;
      for (let i = 0; i < bricks.length; i++) {
        const br = bricks[i];
        if (br.alive && br.kind === "final") {
          finalCore = br;
          break;
        }
      }
      if (finalCore) {
        const ratio = finalCore.hp / finalCore.maxHp;
        const phase = ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3;
        if (phase > finalPhase) {
          finalPhase = phase;
          shardTimer = Math.min(shardTimer, phase === 2 ? 0.65 : 0.45);
          spawnParticles(
            finalCore.x + finalCore.w / 2,
            finalCore.y + finalCore.h / 2,
            { main: cfg.theme.accent2, light: "#ffffff" },
            14,
            1.4,
          );
          effectToast = {
            text: phase === 2 ? "ARCHON PHASE 2 - ECLIPSE WINGS!" : "ARCHON PHASE 3 - TOTAL ECLIPSE!",
            color: "#ffe08a",
            timer: 1.5,
          };
        }
      }
    }

    // Paddle movement.
    const pw = currentPaddleW();
    const ax = input.axisX();
    const paddleSpeed = PADDLE_SPEED * (chillTimer > 0 ? 0.42 : 1);
    paddleX = clamp(paddleX + ax * paddleSpeed * step, SIDE, W - SIDE - pw);

    // Prism Ward (B): optional defense tool introduced in World 2-1.
    if (input.hit(BUTTON_BITS.B) && wardCooldown <= 0 && wardTimer <= 0) {
      wardTimer = WARD_TIME;
      wardCooldown = WARD_COOLDOWN;
      wardFlash = 0.28;
      effectToast = { text: "PRISM WARD RAISED", color: "#d6fff8", timer: 1.0 };
      spawnParticles(paddleX + pw / 2, WARD_Y, { main: cfg.theme.accent, light: cfg.theme.paddleLight }, 6, 0.9);
    }

    // Prism Surge (X): optional mastery tool introduced safely in World 3-1.
    if (input.hit(BUTTON_BITS.X) && surgeCooldown <= 0) {
      performSurge();
      if (clearTimer > 0 || completeTimer > 0) return;
    }

    // Launch or boost.
    if (input.hit(BUTTON_BITS.A)) {
      if (waiting) {
        launch();
      } else if (boostCooldown <= 0) {
        boostTimer = BOOST_TIME;
        boostCooldown = BOOST_COOLDOWN;
      }
    }

    // Shatter shots while the laser effect is active.
    if (laserTimer > 0) {
      laserFireTimer -= step;
      if (laserFireTimer <= 0) {
        laserFireTimer += 0.5;
        const leftX = paddleX + 8;
        const rightX = paddleX + pw - 8;
        bolts.push({ x: leftX, y: PADDLE_Y - 5, vy: -285, life: 1.05 });
        bolts.push({ x: rightX, y: PADDLE_Y - 5, vy: -285, life: 1.05 });
      }
    } else {
      laserFireTimer = 0;
    }

    updateDeflector(step);
    updateIcicles(step, cfg);

    if (waiting) {
      if (balls.length > 0) {
        balls[0].x = paddleX + pw / 2;
        balls[0].y = PADDLE_Y - BALL_R - 1;
      }
    } else {
      let lostBall = null;
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        const bx = b.x;
        const by = Math.min(H - 4, b.y);
        const res = stepBall(b, step);
        if (res === "cleared") return;
        if (res === "lost") {
          balls.splice(i, 1);
          lostBall = { x: bx, y: by };
        }
      }
      if (lostBall && balls.length === 0) {
        loseLife(lostBall.x, lostBall.y);
        return;
      }
    }

    if (clearTimer > 0 || completeTimer > 0) return;

    updateBolts(step);
    if (clearTimer > 0 || completeTimer > 0) return;

    updatePickups(step);
  }

  function drawBrick(ctx, br, pal, cfg) {
    const x = br.x;
    const y = br.y;
    const w = br.w;
    const h = br.h;
    r(ctx, x + 2, y + 2, w - 2, h - 2, "#04060f");
    // Stair-stepped crystal silhouette.
    r(ctx, x + 4, y, w - 8, 2, pal.dark);
    r(ctx, x + 2, y + 2, w - 4, h - 4, pal.dark);
    r(ctx, x + 4, y + h - 2, w - 8, 2, pal.dark);
    r(ctx, x + 5, y + 1, w - 10, 2, pal.main);
    r(ctx, x + 3, y + 3, w - 6, h - 6, pal.main);
    r(ctx, x + 5, y + h - 3, w - 10, 2, pal.main);
    r(ctx, x + 7, y + 2, 5, 2, pal.light);
    r(ctx, x + 5, y + 4, 3, 4, pal.light);
    r(ctx, x + 9, y + 1, 2, 1, pal.light);
    r(ctx, x + w - 8, y + 4, 4, 5, pal.dark);
    r(ctx, x + w - 10, y + h - 3, 4, 1, pal.dark);

    if (br.kind === "special") {
      const pulse = Math.floor(animTime * 5) % 3;
      const c = pulse === 0 ? "#ffffff" : pal.light;
      r(ctx, x + w / 2 - 1, y + 4, 2, 5, c);
      r(ctx, x + w / 2 - 3, y + 6, 6, 1, c);
      r(ctx, x + w / 2 - 2, y + 5, 4, 3, "#fffbe8");
    } else if (br.kind === "armored") {
      // Metal corner clamps.
      r(ctx, x + 2, y + 2, 4, 3, pal.dark);
      r(ctx, x + w - 6, y + 2, 4, 3, pal.dark);
      r(ctx, x + 2, y + h - 5, 4, 3, pal.dark);
      r(ctx, x + w - 6, y + h - 5, 4, 3, pal.dark);
      r(ctx, x + 3, y + 3, 2, 1, pal.light);
      r(ctx, x + w - 5, y + h - 4, 2, 1, pal.light);
      if (br.hp < br.maxHp) {
        r(ctx, x + w / 2 - 3, y + 2, 1, 4, "#141a26");
        r(ctx, x + w / 2 - 2, y + 6, 2, 2, "#141a26");
        r(ctx, x + w / 2 - 2, y + 8, 4, 1, "#141a26");
        r(ctx, x + w / 2, y + 9, 1, 3, "#141a26");
      }
    }
    if (br.flash > 0) {
      r(ctx, x + 6, y + 3, w - 12, 2, "#ffffff");
      r(ctx, x + 8, y + 6, w - 16, 2, "#ffffff");
    }
  }

  function drawCore(ctx, br, pal) {
    const x = br.x;
    const y = br.y;
    const w = br.w;
    const h = br.h;
    const pulse = 0.5 + 0.5 * Math.sin(animTime * 6);
    // Shadow and outer heart.
    r(ctx, x + 6, y + 4, w - 4, h - 2, "#04060f");
    r(ctx, x + 8, y, w - 16, 2, pal.dark);
    r(ctx, x + 4, y + 2, w - 8, 5, pal.dark);
    r(ctx, x + 2, y + 7, w - 4, 9, pal.dark);
    r(ctx, x + 6, y + 16, w - 12, 6, pal.dark);
    r(ctx, x + 12, y + 22, w - 24, 5, pal.dark);
    r(ctx, x + 18, y + 27, w - 36, 3, pal.dark);
    // Main facets.
    r(ctx, x + 10, y + 2, w - 20, 2, pal.main);
    r(ctx, x + 6, y + 4, w - 12, 4, pal.main);
    r(ctx, x + 4, y + 8, w - 8, 8, pal.main);
    r(ctx, x + 8, y + 16, w - 16, 5, pal.main);
    r(ctx, x + 14, y + 21, w - 28, 4, pal.main);
    r(ctx, x + 20, y + 25, w - 40, 2, pal.main);
    // Highlight shards.
    r(ctx, x + 12, y + 5, 7, 2, pal.light);
    r(ctx, x + 8, y + 8, 3, 5, pal.light);
    r(ctx, x + w - 18, y + 11, 4, 7, pal.dark);
    r(ctx, x + 14, y + 20, 4, 2, pal.light);
    // Pulsing prism heart.
    const heart = pulse > 0.5 ? "#fff8d6" : "#ffd166";
    r(ctx, x + w / 2 - 4, y + 9, 8, 2, heart);
    r(ctx, x + w / 2 - 6, y + 11, 12, 5, heart);
    r(ctx, x + w / 2 - 4, y + 16, 8, 2, "#ffffff");
    r(ctx, x + w / 2 - 2, y + 12, 4, 3, "#ffffff");
    // Cracks as armor weakens.
    if (br.hp <= br.maxHp * 0.66) {
      r(ctx, x + 13, y + 4, 1, 5, "#40102a");
      r(ctx, x + 14, y + 8, 3, 1, "#40102a");
      r(ctx, x + 16, y + 9, 1, 4, "#40102a");
    }
    if (br.hp <= br.maxHp * 0.33) {
      r(ctx, x + w - 16, y + 6, 1, 5, "#40102a");
      r(ctx, x + w - 19, y + 10, 4, 1, "#40102a");
      r(ctx, x + w - 18, y + 11, 1, 5, "#40102a");
      r(ctx, x + w - 15, y + 16, 1, 4, "#40102a");
    }
    if (br.flash > 0) {
      r(ctx, x + 10, y + 6, w - 20, 3, "#ffffff");
      r(ctx, x + 8, y + 14, w - 16, 3, "#ffffff");
    }
    if (br.kind === "boss") {
      if (br.name === "CINDER COLOSSUS") {
        // Molten slab shoulders and ember eyes.
        r(ctx, x - 4, y + 8, 8, 12, "#7e2e12");
        r(ctx, x + w - 4, y + 8, 8, 12, "#7e2e12");
        r(ctx, x - 6, y + 18, 12, 5, "#a8432b");
        r(ctx, x + w - 6, y + 18, 12, 5, "#a8432b");
        r(ctx, x + 8, y - 4, w - 16, 5, "#ffb347");
        r(ctx, x + 14, y - 7, 6, 4, "#fff0c2");
        r(ctx, x + w - 20, y - 7, 6, 4, "#fff0c2");
        r(ctx, x + 16, y + 12, 6, 4, "#ffd166");
        r(ctx, x + w - 22, y + 12, 6, 4, "#ffd166");
        r(ctx, x + 18, y + 13, 2, 2, "#401000");
        r(ctx, x + w - 20, y + 13, 2, 2, "#401000");
      } else {
        // Radiant crown spikes above the Aurora Sovereign core.
        r(ctx, x + 14, y - 5, 4, 6, "#fff3c4");
        r(ctx, x + w / 2 - 2, y - 8, 4, 9, "#ffe08a");
        r(ctx, x + w - 18, y - 5, 4, 6, "#fff3c4");
        r(ctx, x + 12, y - 1, w - 24, 2, "#ffd166");
      }
    } else if (br.kind === "rival") {
      // Vesper's mirrored mask glints across the core.
      r(ctx, x + 18, y + 12, 6, 3, "#fff0ff");
      r(ctx, x + w - 24, y + 12, 6, 3, "#fff0ff");
      r(ctx, x + 20, y + 13, 2, 2, "#2a1440");
      r(ctx, x + w - 22, y + 13, 2, 2, "#2a1440");
    } else if (br.kind === "elite") {
      if (br.name === "PYRA THE SLAGWRIGHT") {
        // Slagwright's horned forge mask and hammer vents.
        r(ctx, x + 10, y - 6, 5, 8, "#ffb347");
        r(ctx, x + w - 15, y - 6, 5, 8, "#ffb347");
        r(ctx, x + 8, y - 2, w - 16, 3, "#ff7a4a");
        r(ctx, x + 16, y + 11, 7, 4, "#ffe0c9");
        r(ctx, x + w - 23, y + 11, 7, 4, "#ffe0c9");
        r(ctx, x + 18, y + 12, 3, 2, "#5c1a08");
        r(ctx, x + w - 21, y + 12, 3, 2, "#5c1a08");
        r(ctx, x + w / 2 - 5, y + 19, 10, 3, "#ffd166");
      } else if (br.name === "VESPER ASCENDANT") {
        // Mirrored masks with ascended wing glints.
        r(ctx, x + 18, y + 12, 6, 3, "#fff0ff");
        r(ctx, x + w - 24, y + 12, 6, 3, "#fff0ff");
        r(ctx, x + 20, y + 13, 2, 2, "#2a1440");
        r(ctx, x + w - 22, y + 13, 2, 2, "#2a1440");
        r(ctx, x - 5, y + 6, 7, 12, "#c07aff");
        r(ctx, x + w - 2, y + 6, 7, 12, "#c07aff");
        r(ctx, x - 7, y + 10, 4, 8, "#5fd8e8");
        r(ctx, x + w + 3, y + 10, 4, 8, "#5fd8e8");
        r(ctx, x + w / 2 - 3, y - 6, 6, 5, "#ffd6f4");
      } else {
        r(ctx, x + 14, y - 4, 5, 6, "#ffe08a");
        r(ctx, x + w - 19, y - 4, 5, 6, "#ffe08a");
        r(ctx, x + 18, y + 12, 5, 3, "#fff0ff");
        r(ctx, x + w - 23, y + 12, 5, 3, "#fff0ff");
      }
    } else if (br.kind === "final") {
      const phase = br.hp > br.maxHp * 0.66 ? 1 : br.hp > br.maxHp * 0.33 ? 2 : 3;
      // Eclipse Archon: dark sun ring, crown, phase wings and blazing eyes.
      r(ctx, x + w / 2 - 12, y - 12, 24, 3, "#ffe08a");
      r(ctx, x + w / 2 - 17, y - 9, 34, 3, "#c9a7ff");
      r(ctx, x + w / 2 - 20, y - 6, 40, 2, "#5a3c9c");
      r(ctx, x + 10, y - 3, 6, 6, "#ffe08a");
      r(ctx, x + w - 16, y - 3, 6, 6, "#ffe08a");
      r(ctx, x + w / 2 - 4, y - 8, 8, 9, "#fff0c9");
      if (phase >= 2) {
        r(ctx, x - 12, y + 4, 12, 16, "#6f5ad9");
        r(ctx, x - 16, y + 9, 6, 13, "#5fd8e8");
        r(ctx, x + w, y + 4, 12, 16, "#6f5ad9");
        r(ctx, x + w + 10, y + 9, 6, 13, "#5fd8e8");
        r(ctx, x + 12, y + 9, 8, 4, "#7de8ff");
        r(ctx, x + w - 20, y + 9, 8, 4, "#7de8ff");
      }
      if (phase >= 3) {
        r(ctx, x + 6, y + 16, 8, 6, "#ffe08a");
        r(ctx, x + w - 14, y + 16, 8, 6, "#ffe08a");
        r(ctx, x + w / 2 - 8, y + 10, 16, 3, "#ffffff");
        r(ctx, x + 14, y + 3, 1, 6, "#40102a");
        r(ctx, x + w - 15, y + 3, 1, 6, "#40102a");
      }
      r(ctx, x + 16, y + 12, 6, 3, phase >= 3 ? "#ffffff" : "#ffe08a");
      r(ctx, x + w - 22, y + 12, 6, 3, phase >= 3 ? "#ffffff" : "#ffe08a");
      r(ctx, x + 18, y + 13, 2, 2, "#2a1440");
      r(ctx, x + w - 20, y + 13, 2, 2, "#2a1440");
    }
  }

  function drawTierSelector(ctx) {
    const px = 8;
    const py = 170;
    const pw = 304;
    const ph = 36;
    r(ctx, px, py, pw, ph, "#030812");
    r(ctx, px, py, pw, 1, "#2a5b7a");
    r(ctx, px, py + ph - 1, pw, 1, "#2a5b7a");
    const cellW = 72;
    const cellH = 30;
    const gap = 3;
    const startX = 11;
    const cellY = py + 3;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const x = startX + i * (cellW + gap);
      const unlocked = isTierUnlocked(tier.key, progress);
      const selected = selectedTierKey === tier.key;
      const cleared =
        tier.key === "ascend" ? progress.highestAscend > 0 : progress.cleared.includes(tier.key);
      const best = progress.bestByTier ? progress.bestByTier[tier.key] : null;
      const bg = selected ? "#12314a" : unlocked ? "#091625" : "#0a0d16";
      const border = selected ? "#ffe08a" : unlocked ? "#2b6f8d" : "#1c2636";
      const nameColor = selected ? "#ffffff" : unlocked ? "#c9f3ff" : "#5f7188";
      r(ctx, x, cellY, cellW, cellH, bg);
      r(ctx, x, cellY, cellW, 1, border);
      r(ctx, x, cellY + cellH - 1, cellW, 1, border);
      r(ctx, x, cellY, 1, cellH, border);
      r(ctx, x + cellW - 1, cellY, 1, cellH, border);
      if (selected) {
        r(ctx, x + cellW / 2 - 8, cellY - 1, 16, 1, "#ffe08a");
      }
      const cx = x + cellW / 2;
      txt(ctx, tier.name, cx, cellY + 2, nameColor, 7, "center");
      if (!unlocked) {
        txt(ctx, "LOCKED", cx, cellY + 12, "#ff8fa3", 6, "center");
        const lockLine =
          tier.key === "ascend" ? `BEST ${progress.highestAscend}` : "CLEAR PREV";
        txt(ctx, lockLine, cx, cellY + 21, "#7c8da4", 6, "center");
      } else if (tier.key === "ascend") {
        txt(ctx, `BEST ${progress.highestAscend}`, cx, cellY + 12, "#ffe08a", 6, "center");
        txt(
          ctx,
          `START C${ascendStartCycle(progress)}`,
          cx,
          cellY + 21,
          selected ? "#ffffff" : "#9ff3e4",
          6,
          "center"
        );
      } else {
        const stateLine = cleared ? "★ CLEARED" : "☆ OPEN";
        txt(ctx, stateLine, cx, cellY + 12, cleared ? "#ffe08a" : "#9ff3e4", 6, "center");
        const bestLine = best ? `BEST ${best.score}` : `CYCLE ${tier.baseCycle}`;
        txt(ctx, bestLine, cx, cellY + 21, selected ? "#d9fbff" : "#7c9bb0", 6, "center");
      }
    }
  }

  function drawTitle(ctx) {
    // Cavern backdrop.
    r(ctx, 0, 0, W, H, "#060b1a");
    r(ctx, 0, 0, W, 64, "#080f22");
    r(ctx, 0, 64, W, 70, "#0a1430");
    r(ctx, 0, 134, W, 106, "#060a16");
    r(ctx, 0, 138, W, 102, "#050914");
    r(ctx, 0, 134, W, 4, "#0f1f37");
    r(ctx, 0, 138, W, 2, "#1b3a5c");
    r(ctx, 0, 174, W, 1, "#0b172a");
    r(ctx, 0, 206, W, 1, "#0b172a");

    // Deep glow behind the crystal cluster.
    r(ctx, 82, 82, 156, 58, "#0b1d38");
    r(ctx, 100, 87, 120, 48, "#0d2444");
    r(ctx, 122, 92, 76, 40, "#103052");
    r(ctx, 140, 99, 40, 29, "#153a5e");

    // Cave ceiling corners.
    r(ctx, 0, 0, 38, 8, "#040810");
    r(ctx, 0, 8, 28, 8, "#050a14");
    r(ctx, 0, 16, 18, 8, "#050a14");
    r(ctx, 0, 24, 10, 9, "#040810");
    r(ctx, W - 38, 0, 38, 8, "#040810");
    r(ctx, W - 28, 8, 28, 8, "#050a14");
    r(ctx, W - 18, 16, 18, 8, "#050a14");
    r(ctx, W - 10, 24, 10, 9, "#040810");

    // Twinkling cave specks.
    for (let i = 0; i < 26; i++) {
      const sx = (i * 73 + 17) % W;
      const sy = 8 + ((i * 59 + 23) % 118);
      const tw = Math.sin(animTime * 2.2 + i * 1.3) > 0.1;
      const sz = i % 4 === 0 ? 2 : 1;
      r(ctx, sx, sy, sz, sz, tw ? (i % 2 === 0 ? "#21536f" : "#1a3f5e") : "#122a44");
    }

    // Floor rubble sparkles.
    for (let i = 0; i < 14; i++) {
      const fx = 10 + ((i * 47 + 19) % 298);
      const fy = 142 + ((i * 13 + 7) % 90);
      r(ctx, fx, fy, 2, 1, i % 3 === 0 ? "#2a6d86" : "#16304a");
    }

    const cyan = { main: "#2fb8d8", light: "#c5f8ff", dark: "#17617f" };
    const blue = { main: "#6675ff", light: "#c4cbff", dark: "#313a99" };
    const pink = { main: "#e85ab6", light: "#ffc0e8", dark: "#842b68" };
    const gold = { main: "#e8b13d", light: "#ffe9ad", dark: "#856017" };
    const mint = { main: "#57e3b0", light: "#c8ffe9", dark: "#1f7a5c" };

    // Lantern miners on the cavern floor.
    drawMiner(ctx, 44, 117, 1, "#2f8f9a");
    drawMiner(ctx, 263, 117, -1, "#b05a3c");
    drawLanternProp(ctx, 64, 124, 0, animTime);
    drawLanternProp(ctx, 246, 124, 1.7, animTime);

    // Crystal cluster.
    drawSpire(ctx, 119, 136, 22, 8, gold, 0.8, animTime);
    drawSpire(ctx, 150, 136, 30, 8, mint, 2.4, animTime);
    drawSpire(ctx, 203, 136, 25, 8, mint, 1.9, animTime);
    drawSpire(ctx, 135, 136, 35, 10, blue, 1.3, animTime);
    drawSpire(ctx, 187, 136, 39, 11, pink, 2.1, animTime);
    drawSpire(ctx, 160, 136, 47, 14, cyan, 0, animTime);
    // Dark base rocks.
    r(ctx, 104, 134, 112, 4, "#050914");
    r(ctx, 118, 133, 84, 1, "#0f2138");
    r(ctx, 144, 132, 32, 1, "#1a3a54");

    // Logo with layered pixel shadow.
    txt(ctx, "CRYSTAL", 162, 12, "#071421", 27, "center");
    txt(ctx, "CRYSTAL", 161, 11, "#2a7e99", 27, "center");
    txt(ctx, "CRYSTAL", 159, 9, "#c9fbff", 27, "center");
    txt(ctx, "CASCADE", 162, 40, "#1d0f04", 27, "center");
    txt(ctx, "CASCADE", 161, 39, "#b97b1c", 27, "center");
    txt(ctx, "CASCADE", 159, 37, "#ffe08a", 27, "center");

    // Subtitle with flanking gems.
    drawDiamond(ctx, 34, 76, 4, "#5fe6ff", "#e0fcff", "#17617f");
    drawDiamond(ctx, 286, 76, 4, "#ff8fcf", "#ffe0f2", "#842b68");
    txt(ctx, "LUMINA + AURORA + CINDER + ECLIPSE", W / 2, 69, "#ffd6f0", 10, "center");

    // Tagline, story, and controls.
    txt(ctx, "KEEP THE LANTERNS BURNING", W / 2, 141, "#e8fbff", 9, "center");
    txt(ctx, "Four crystal worlds fade; shatter twelve stages and relight the dawn.", W / 2, 152, "#9fc2d8", 7, "center");
    txt(ctx, "LEFT/RIGHT move - A launch/boost - B Ward - X Surge", W / 2, 162, "#ffd166", 7, "center");

    drawTierSelector(ctx);

    const blink = Math.floor(animTime * 2.4) % 2 === 0;
    const selectedUnlocked = isTierUnlocked(selectedTierKey, progress);
    const matchingCheckpoint = selectedMatchesCheckpoint();
    if (pendingCheckpoint && matchingCheckpoint) {
      const cp = pendingCheckpoint;
      const cont = titleChoice === "continue";
      const tc = parseCheckpointCycle(cp.cycle);
      txt(
        ctx,
        `${tierLabelForCycle(tc)} CYCLE ${tc}  SAVE: W${cp.world}-${cp.stage}  SCORE ${cp.score}`,
        W / 2,
        208,
        "#7ce9ff",
        6,
        "center"
      );
      const bx = 28;
      const by = 216;
      const bw = 264;
      const bh = 22;
      r(ctx, bx, by, bw, bh, "#07141f");
      const bcol = blink ? "#5fe6ff" : "#1d4a5a";
      r(ctx, bx, by, bw, 2, bcol);
      r(ctx, bx, by + bh - 2, bw, 2, bcol);
      r(ctx, bx, by, 2, bh, bcol);
      r(ctx, bx + bw - 2, by, 2, bh, bcol);
      const blockedNew = !cont && !selectedUnlocked;
      txt(
        ctx,
        blockedNew
          ? "TIER LOCKED"
          : `PRESS A / START: ${cont ? "CONTINUE" : "NEW RUN"}`,
        W / 2,
        by + 3,
        blockedNew ? "#ff8fa3" : blink ? "#ffe08a" : "#9ff3e4",
        8,
        "center"
      );
      txt(
        ctx,
        blockedNew
          ? "CLEAR PREVIOUS TIER FIRST"
          : `UP/DOWN OR X/Y: ${cont ? "NEW RUN" : "CONTINUE"}`,
        W / 2,
        by + 14,
        blockedNew ? "#c97f90" : cont ? "#7ce9ff" : "#ffd166",
        6,
        "center"
      );
    } else {
      const promptColor = blink ? "#ffe08a" : "#ffffff";
      const bx = 46;
      const by = 216;
      const bw = 228;
      const bh = 22;
      r(ctx, bx, by, bw, bh, "#07141f");
      const bcol = blink ? "#5fe6ff" : "#1d4a5a";
      r(ctx, bx, by, bw, 2, bcol);
      r(ctx, bx, by + bh - 2, bw, 2, bcol);
      r(ctx, bx, by, 2, bh, bcol);
      r(ctx, bx + bw - 2, by, 2, bh, bcol);
      if (!selectedUnlocked) {
        const tier = TIERS.find((item) => item.key === selectedTierKey);
        txt(ctx, `${tier ? tier.name : "TIER"} LOCKED`, W / 2, by + 3, "#ff8fa3", 9, "center");
        txt(ctx, "CLEAR PREVIOUS TIER FIRST", W / 2, by + 14, "#c97f90", 6, "center");
      } else {
        txt(ctx, "PRESS A / START", W / 2, by + 3, promptColor, 9, "center");
        const cycleLine =
          cycle >= 4
            ? tierLabelForCycle(cycle)
            : `${tierLabelForCycle(cycle)} CYCLE ${cycle} - FOUR CRYSTAL WORLDS`;
        txt(ctx, cycleLine, W / 2, by + 14, "#9ff3e4", 6, "center");
      }
    }
  }

  function drawBackground(ctx, cfg) {
    const th = cfg.theme;
    r(ctx, 0, 0, W, H, th.bg);
    r(ctx, 0, TOP, W, H - TOP, th.bg2);

    if (cfg.world === 1 && cfg.stage === 1) {
      r(ctx, 0, 92, W, 2, th.bg3);
      r(ctx, 0, 150, W, 2, th.bg3);
      r(ctx, 0, 194, W, 1, th.bg3);
      for (let i = 0; i < 30; i++) {
        const sx = 12 + ((i * 67 + 13) % 296);
        const sy = 34 + ((i * 47 + 11) % 168);
        const sz = i % 5 === 0 ? 2 : 1;
        r(ctx, sx, sy, sz, sz, i % 3 === 0 ? th.speck1 : th.speck2);
      }
      // Quartz side veins.
      for (let i = 0; i < 4; i++) {
        const vy = 72 + i * 38;
        r(ctx, SIDE - 5, vy, 4, 10, th.wallDark);
        r(ctx, SIDE - 4, vy + 2, 2, 6, th.wall);
        r(ctx, W - SIDE + 1, vy, 4, 10, th.wallDark);
        r(ctx, W - SIDE + 2, vy + 2, 2, 6, th.wall);
      }
    } else if (cfg.world === 1 && cfg.stage === 2) {
      r(ctx, 0, TOP, W, 56, th.bg3);
      for (let i = 0; i < 26; i++) {
        const sx = 12 + ((i * 71 + 29) % 296);
        const sy = 32 + ((i * 53 + 17) % 174);
        const glow = Math.sin(animTime * 2.5 + i * 0.9) > 0.2;
        const sz = i % 4 === 0 ? 2 : 1;
        r(ctx, sx, sy, sz, sz, glow ? th.speck1 : th.speck2);
      }
      // Hanging cave rocks near the edges.
      for (let i = 0; i < 5; i++) {
        const h = 6 + ((i * 3) % 8);
        const x = SIDE + 1 + i * 3;
        r(ctx, x, TOP + 2, 21 - i * 4, h, th.wallDark);
        const x2 = W - SIDE - 22 + i * 4;
        r(ctx, x2, TOP + 2, 21 - i * 4, h, th.wallDark);
      }
    } else if (cfg.world === 1 && cfg.stage === 3) {
      // Prism Core: concentric glow and slanted prism rays.
      r(ctx, 96, 50, 128, 56, th.bg3);
      r(ctx, 112, 54, 96, 48, "#3a142c");
      r(ctx, 128, 58, 64, 40, "#4a1a36");
      for (let i = 0; i < 9; i++) {
        const off = i * 12;
        r(ctx, 18 + off, 88 + off * 0.2, 5, 42, i % 2 === 0 ? "#26101f" : "#321527");
        r(ctx, W - 23 - off, 88 + off * 0.2, 5, 42, i % 2 === 0 ? "#321527" : "#26101f");
      }
      for (let i = 0; i < 24; i++) {
        const sx = 12 + ((i * 73 + 41) % 296);
        const sy = 32 + ((i * 43 + 9) % 174);
        const gl = Math.sin(animTime * 3 + i) > 0.35;
        r(ctx, sx, sy, 2, 2, gl ? th.speck1 : th.speck2);
      }
    } else if (cfg.world === 2 && cfg.stage === 1) {
      // Tidal Gallery: gentle tide bands and drifting foam specks.
      for (let i = 0; i < 6; i++) {
        const y = TOP + 16 + i * 32;
        const sway = Math.round(Math.sin(animTime * 1.6 + i) * 6);
        r(ctx, 16 + sway, y, W - 32, 1, th.bg3);
        r(ctx, 34 - sway, y + 9, W - 68, 1, th.speck2);
      }
      for (let i = 0; i < 26; i++) {
        const sx = 12 + ((i * 67 + 23) % 296);
        const sy = 32 + ((i * 41 + 13) % 176);
        const gl = Math.sin(animTime * 2.2 + i * 0.8) > 0.1;
        r(ctx, sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, gl ? th.speck1 : th.speck2);
      }
    } else if (cfg.world === 2 && cfg.stage === 2) {
      // Mirror Grotto: mirrored vertical pillars and glints.
      for (let i = 0; i < 7; i++) {
        const x = 22 + i * 44;
        const shimmer = Math.sin(animTime * 2.4 + i * 1.1) > 0.3;
        r(ctx, x, TOP + 4, 4, H - TOP - 16, th.bg3);
        r(ctx, x + 1, TOP + 12, 2, H - TOP - 32, shimmer ? th.speck1 : th.speck2);
      }
      for (let i = 0; i < 22; i++) {
        const sx = 12 + ((i * 73 + 17) % 296);
        const sy = 32 + ((i * 39 + 21) % 176);
        const gl = Math.sin(animTime * 3 + i) > 0.45;
        r(ctx, sx, sy, 2, 2, gl ? "#ffffff" : th.speck2);
      }
    } else if (cfg.world === 3 && cfg.stage === 1) {
      // Cinder Threshold: slow lava seams and drifting ember motes.
      r(ctx, 0, 104, W, 2, th.bg3);
      r(ctx, 0, 168, W, 2, th.bg3);
      for (let i = 0; i < 7; i++) {
        const y = TOP + 14 + i * 27;
        const sway = Math.round(Math.sin(animTime * 1.4 + i * 0.8) * 8);
        r(ctx, 18 + sway, y, W - 36, 1, i % 2 === 0 ? th.speck2 : th.bg3);
      }
      for (let i = 0; i < 28; i++) {
        const sx = 12 + ((i * 67 + 29) % 296);
        const sy = 34 + ((i * 43 + 17) % 176);
        const rise = (animTime * (10 + (i % 4) * 3) + i * 11) % 22;
        const gl = Math.sin(animTime * 2.8 + i * 1.1) > 0.05;
        r(ctx, sx, sy - rise * 0.4, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, gl ? th.speck1 : th.speck2);
      }
    } else if (cfg.world === 3 && cfg.stage === 2) {
      // Obsidian Forge: furnace ribs and hammer-sparks.
      for (let i = 0; i < 6; i++) {
        const x = 14 + i * 58;
        r(ctx, x, TOP + 4, 6, H - TOP - 16, th.bg3);
        r(ctx, x + 2, TOP + 14, 2, H - TOP - 36, i % 2 === 0 ? th.speck1 : th.speck2);
        r(ctx, x - 4, TOP + 28, 14, 3, th.bg3);
      }
      for (let i = 0; i < 24; i++) {
        const sx = 12 + ((i * 71 + 13) % 296);
        const sy = 34 + ((i * 47 + 31) % 172);
        const spark = Math.sin(animTime * 4 + i * 1.7) > 0.35;
        r(ctx, sx, sy, 2, 2, spark ? th.accent2 : th.speck2);
      }
    } else if (cfg.world === 3 && cfg.stage === 3) {
      // Molten Heart: caldera rings and rising heat spokes.
      r(ctx, 88, 44, 144, 76, th.bg3);
      r(ctx, 104, 48, 112, 68, th.speck2);
      r(ctx, 120, 52, 80, 60, th.speck1);
      r(ctx, 136, 56, 48, 52, th.bg3);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 - animTime * 0.3;
        const x = Math.round(W / 2 + Math.cos(a) * 66);
        const y = Math.round(82 + Math.sin(a) * 44);
        r(ctx, x - 2, y - 2, 4, 4, i % 2 === 0 ? th.accent : th.accent2);
      }
      for (let i = 0; i < 24; i++) {
        const sx = 12 + ((i * 73 + 19) % 296);
        const sy = 32 + ((i * 41 + 11) % 176);
        const gl = Math.sin(animTime * 3 + i) > 0.2;
        r(ctx, sx, sy, 2, 2, gl ? th.speck1 : th.speck2);
      }
    } else if (cfg.world === 4 && cfg.stage === 1) {
      // Umbral Gate: tall starless arch and gate bars.
      r(ctx, SIDE + 2, TOP + 2, 14, H - TOP - 4, th.bg3);
      r(ctx, W - SIDE - 16, TOP + 2, 14, H - TOP - 4, th.bg3);
      r(ctx, SIDE + 2, TOP + 2, 38, 4, th.speck2);
      r(ctx, W - SIDE - 40, TOP + 2, 38, 4, th.speck2);
      for (let i = 0; i < 8; i++) {
        const y = 42 + i * 22;
        r(ctx, SIDE + 18, y, 10, 2, i % 2 === 0 ? th.speck1 : th.speck2);
        r(ctx, W - SIDE - 28, y, 10, 2, i % 2 === 0 ? th.speck1 : th.speck2);
      }
      for (let i = 0; i < 26; i++) {
        const sx = 12 + ((i * 67 + 41) % 296);
        const sy = 32 + ((i * 39 + 13) % 178);
        const gl = Math.sin(animTime * 2.1 + i * 0.9) > 0.25;
        r(ctx, sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, gl ? th.speck1 : th.speck2);
      }
    } else if (cfg.world === 4 && cfg.stage === 2) {
      // Hall of Echoes: mirrored arch echoes and glints on both walls.
      for (let i = 0; i < 6; i++) {
        const x = 18 + i * 54;
        const shimmer = Math.sin(animTime * 2.2 + i * 1.2) > 0.2;
        r(ctx, x, TOP + 8, 3, H - TOP - 24, th.bg3);
        r(ctx, x + 1, TOP + 18, 1, H - TOP - 42, shimmer ? th.speck1 : th.speck2);
        const mirrorX = W - x - 4;
        r(ctx, mirrorX, TOP + 8, 3, H - TOP - 24, th.bg3);
        r(ctx, mirrorX + 1, TOP + 18, 1, H - TOP - 42, shimmer ? th.speck1 : th.speck2);
      }
      for (let i = 0; i < 6; i++) {
        const y = TOP + 22 + i * 30;
        r(ctx, W / 2 - 26 + i * 3, y, 52 - i * 6, 1, i % 2 === 0 ? th.speck1 : th.bg3);
      }
      for (let i = 0; i < 22; i++) {
        const sx = 12 + ((i * 73 + 23) % 296);
        const sy = 32 + ((i * 47 + 19) % 176);
        const gl = Math.sin(animTime * 3 + i) > 0.4;
        r(ctx, sx, sy, 2, 2, gl ? "#ffffff" : th.speck2);
      }
    } else if (cfg.world === 4 && cfg.stage === 3) {
      // Eclipse Apex: a black sun with a pulsing pale corona.
      r(ctx, 92, 42, 136, 80, th.bg3);
      r(ctx, 108, 46, 104, 72, th.speck2);
      r(ctx, 124, 52, 72, 60, th.speck1);
      r(ctx, 140, 58, 40, 48, "#02030a");
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + animTime * 0.22;
        const x1 = Math.round(W / 2 + Math.cos(a) * 40);
        const y1 = Math.round(82 + Math.sin(a) * 28);
        const x2 = Math.round(W / 2 + Math.cos(a) * 62);
        const y2 = Math.round(82 + Math.sin(a) * 44);
        r(ctx, x1, y1, Math.max(2, x2 - x1), 2, i % 3 === 0 ? th.accent : th.accent2);
      }
      for (let i = 0; i < 28; i++) {
        const sx = 12 + ((i * 71 + 37) % 296);
        const sy = 32 + ((i * 43 + 11) % 176);
        const gl = Math.sin(animTime * 3.2 + i * 1.1) > 0.2;
        r(ctx, sx, sy, 2, 2, gl ? "#fff3c4" : th.speck2);
      }
    } else {
      // Radiant Throne: dawn rays and a warm halo behind the sovereign.
      r(ctx, 84, 46, 152, 72, th.bg3);
      r(ctx, 104, 52, 112, 60, th.speck2);
      r(ctx, 124, 58, 72, 48, th.speck1);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + animTime * 0.35;
        const x1 = Math.round(W / 2 + Math.cos(a) * 58);
        const y1 = Math.round(82 + Math.sin(a) * 34);
        const x2 = Math.round(W / 2 + Math.cos(a) * 132);
        const y2 = Math.round(82 + Math.sin(a) * 86);
        const col = i % 2 === 0 ? th.bg3 : th.speck2;
        for (let k = 0; k < 5; k++) {
          const t = k / 5;
          r(ctx, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 4, 2, col);
        }
      }
      for (let i = 0; i < 26; i++) {
        const sx = 12 + ((i * 71 + 37) % 296);
        const sy = 32 + ((i * 43 + 11) % 174);
        const gl = Math.sin(animTime * 3.2 + i * 1.2) > 0.25;
        r(ctx, sx, sy, 2, 2, gl ? "#fff3c4" : th.speck2);
      }
    }

    // Playfield rails and ceiling boundary.
    r(ctx, SIDE - 2, TOP, 2, H - TOP - 2, th.wallDark);
    r(ctx, W - SIDE, TOP, 2, H - TOP - 2, th.wallDark);
    r(ctx, SIDE - 1, TOP, 1, H - TOP - 2, th.wall);
    r(ctx, W - SIDE - 1, TOP, 1, H - TOP - 2, th.wall);
    r(ctx, SIDE, TOP, W - SIDE * 2, 2, th.topLine);
    // Small lantern sconces on the walls.
    for (let i = 0; i < 2; i++) {
      const sy = 92 + i * 82;
      const flick = Math.sin(animTime * 6 + i * 2) > 0 ? "#ffd166" : "#d99a2b";
      r(ctx, SIDE - 2, sy, 2, 6, th.wallDark);
      r(ctx, SIDE - 1, sy + 1, 1, 4, flick);
      r(ctx, W - SIDE, sy, 2, 6, th.wallDark);
      r(ctx, W - SIDE - 1, sy + 1, 1, 4, flick);
    }
  }

  function drawDeflector(ctx, cfg) {
    if (!deflector) return;
    const th = cfg.theme;
    const d = deflector;
    r(ctx, d.x + 2, d.y + 2, d.w, d.h, "#05060e");
    r(ctx, d.x, d.y, d.w, d.h, d.flash > 0 ? "#ffffff" : th.accent2);
    r(ctx, d.x + 2, d.y + 1, d.w - 4, 2, d.flash > 0 ? "#fffbe8" : "#ffb347");
    r(ctx, d.x + 4, d.y + 4, d.w - 8, 1, th.wallDark);
    // Moving prism chevrons.
    const shift = Math.floor((animTime * 22) % 12);
    for (let i = 0; i < 3; i++) {
      const px = d.x + 5 + ((i * 12 + shift) % Math.max(6, d.w - 10));
      r(ctx, px, d.y + 2, 3, 2, th.accent);
    }
  }

  function drawIcicles(ctx, cfg) {
    if (!cfg.icicles) return;
    const th = cfg.theme;
    for (let i = 0; i < icicles.length; i++) {
      const ic = icicles[i];
      // Ceiling icicle stepped taper.
      for (let k = 0; k < ic.len; k++) {
        const w = Math.max(2, Math.round(6 * (1 - k / ic.len)));
        const x = ic.x - Math.floor(w / 2);
        r(ctx, x, TOP + 1 + k, w, 1, k < 2 ? "#7e6bb5" : (k % 2 === 0 ? "#bfeaff" : "#8ab4ff"));
        r(ctx, x + w - 1, TOP + 1 + k, 1, 1, "#4f63a8");
      }
      const tw = Math.sin(animTime * 4 + ic.phase);
      if (tw > 0.55) r(ctx, ic.x, TOP + 3, 1, 2, "#ffffff");
    }
    if (shardWarn) {
      const t = 0.5 + 0.5 * Math.sin(animTime * 22);
      const col = t > 0.5 ? "#ffe08a" : "#ff8f6b";
      r(ctx, shardWarn.x - 1, TOP + 4, 3, 3, col);
      for (let y = TOP + 12; y < 150; y += 10) {
        if (Math.floor((y + animTime * 45) / 6) % 2 === 0) r(ctx, shardWarn.x, y, 1, 4, col);
      }
      txt(ctx, "!", shardWarn.x, TOP + 10, col, 9, "center");
    }
    for (let i = 0; i < shards.length; i++) {
      const sh = shards[i];
      for (let k = 0; k < sh.len; k++) {
        const frac = k / sh.len;
        const w = Math.max(2, Math.round(7 * frac));
        const x = sh.x - Math.floor(w / 2);
        r(ctx, x, sh.y + k, w, 1, frac > 0.7 ? "#e8fbff" : (k % 2 === 0 ? "#9fe8ff" : "#6f9fe8"));
        r(ctx, x + w - 1, sh.y + k, 1, 1, "#4a6ab5");
      }
      r(ctx, sh.x - 1, sh.y - 2, 2, 2, "#bfefff");
    }
  }

  function drawPickups(ctx) {
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      const def = PICKUPS[p.type];
      const bob = Math.floor(Math.sin(p.t * 8 + p.phase) * 2);
      const cx = Math.round(p.x);
      const cy = Math.round(p.y) + bob;
      // Halo.
      r(ctx, cx - 8, cy - 3, 16, 6, "#0d1b2e");
      r(ctx, cx - 3, cy - 8, 6, 16, "#0d1b2e");
      // Faceted floating crystal.
      r(ctx, cx - 2, cy - 7, 4, 2, def.light);
      r(ctx, cx - 4, cy - 5, 8, 2, def.color);
      r(ctx, cx - 6, cy - 3, 12, 6, def.color);
      r(ctx, cx - 4, cy + 3, 8, 2, def.darkHalo || "#3b2c4e");
      r(ctx, cx - 2, cy + 5, 4, 2, "#2a2038");
      r(ctx, cx - 3, cy - 4, 3, 3, def.light);
      r(ctx, cx + 2, cy, 3, 4, "#3b2c4e");
      // Glyph badge.
      r(ctx, cx - 3, cy - 3, 6, 6, "#0a1220");
      txt(ctx, def.label, cx, cy - 4, def.light, 8, "center");
    }
  }

  function drawHud(ctx, cfg) {
    const th = cfg.theme;
    r(ctx, 0, 0, W, TOP - 2, th.hudBg);
    r(ctx, 0, TOP - 2, W, 1, th.wallDark);
    txt(ctx, `SCORE ${score}`, 6, 6, th.hud, 8, "left");

    const tierLabel = tierLabelForCycle(cycle);
    const stageTag =
      cycle > 1
        ? `W${cfg.world}-${cfg.stage} ${tierLabel} CYCLE ${cycle}`
        : `W${cfg.world}-${cfg.stage} ${tierLabel}`;
    txt(ctx, stageTag, W / 2, 6, cycle > 1 ? "#ffe08a" : th.accent, 8, "center");

    // Lives lanterns.
    const slots = Math.max(3, lives);
    const slotW = 11;
    const startX = W - 10;
    for (let i = 0; i < slots; i++) {
      const lx = startX - i * slotW;
      drawLanternIcon(ctx, lx, 3, i < lives);
    }
    const leftmost = startX - (slots - 1) * slotW;
    txt(ctx, "LIVES", leftmost - 4, 6, th.hudDim, 7, "right");

    // Boost (A) and Prism Ward (B) cooldown bars.
    const barW = 26;
    txt(ctx, "A", 66, 17, th.hudDim, 7, "right");
    const aX = 70;
    r(ctx, aX - 1, 16, barW + 2, 7, "#0a1020");
    if (boostTimer > 0) {
      r(ctx, aX, 17, barW, 5, th.accent2);
    } else if (boostCooldown > 0) {
      r(ctx, aX, 17, barW * (1 - boostCooldown / BOOST_COOLDOWN), 5, th.wall);
    } else {
      r(ctx, aX, 17, barW, 5, th.accent);
    }

    const bX = 132;
    txt(ctx, "B", 128, 17, wardTimer > 0 ? "#d6fff8" : th.hudDim, 7, "right");
    r(ctx, bX - 1, 16, barW + 2, 7, "#0a1020");
    if (wardTimer > 0) {
      r(ctx, bX, 17, barW, 5, "#9ff3e4");
    } else if (wardCooldown > 0) {
      r(ctx, bX, 17, barW * (1 - wardCooldown / WARD_COOLDOWN), 5, th.wall);
    } else {
      r(ctx, bX, 17, barW, 5, th.accent);
    }
    txt(ctx, "WARD", 163, 17, wardTimer > 0 ? "#d6fff8" : th.hudDim, 6, "left");

    const xX = 196;
    txt(ctx, "X", 192, 17, surgeFlash > 0 ? "#ffe08a" : th.hudDim, 7, "right");
    r(ctx, xX - 1, 16, barW + 2, 7, "#0a1020");
    if (surgeFlash > 0) {
      r(ctx, xX, 17, barW, 5, "#ffe08a");
    } else if (surgeCooldown > 0) {
      r(ctx, xX, 17, barW * (1 - surgeCooldown / SURGE_COOLDOWN), 5, th.wall);
    } else {
      r(ctx, xX, 17, barW, 5, th.accent2);
    }
    txt(ctx, "SURGE", 227, 17, surgeFlash > 0 ? "#ffe08a" : th.hudDim, 6, "left");

    // Active effect chips along the bottom.
    const potency = Math.max(1, tuning.bonusMul);
    const chips = [];
    if (wideTimer > 0) chips.push({ label: "W", frac: wideTimer / (12 * potency), color: PICKUPS.wide.color });
    if (laserTimer > 0) chips.push({ label: "L", frac: laserTimer / (8 * potency), color: PICKUPS.laser.color });
    if (slowTimer > 0) chips.push({ label: "S", frac: slowTimer / (8 * potency), color: PICKUPS.slow.color });
    if (multTimer > 0) chips.push({ label: "X2", frac: multTimer / (10 * potency), color: PICKUPS.mult.color });
    if (chillTimer > 0) chips.push({ label: "ICE", frac: chillTimer / 1.3, color: "#bfefff" });
    if (pendingMulti > 0) chips.push({ label: "M+", frac: 1, color: PICKUPS.multi.color });
    const totalW = chips.length * 34 - 2;
    let cx = Math.round((W - totalW) / 2);
    for (let i = 0; i < chips.length; i++) {
      const chip = chips[i];
      r(ctx, cx, 226, 32, 10, "#060a14");
      r(ctx, cx + 1, 227, 30, 8, "#101a2c");
      r(ctx, cx + 2, 228, 28 * clamp(chip.frac, 0, 1), 2, chip.color);
      txt(ctx, chip.label, cx + 15, 229, chip.color, 7, "center");
      cx += 34;
    }
  }

  function drawPaddle(ctx, cfg) {
    const th = cfg.theme;
    const pw = currentPaddleW();
    r(ctx, paddleX + 2, PADDLE_Y + 2, pw - 4, 3, "#04060f");
    r(ctx, paddleX + 3, PADDLE_Y, pw - 6, PADDLE_H, th.wallDark);
    r(ctx, paddleX, PADDLE_Y + 2, pw, PADDLE_H - 3, th.accent);
    r(ctx, paddleX + 4, PADDLE_Y + 1, pw - 8, 3, th.paddleLight);
    r(ctx, paddleX + 2, PADDLE_Y + 3, 4, 3, th.accent2);
    r(ctx, paddleX + pw - 6, PADDLE_Y + 3, 4, 3, th.accent2);
    r(ctx, paddleX + pw / 2 - 1, PADDLE_Y + 5, 2, 2, "#f2ffff");
    if (wideTimer > 0) {
      r(ctx, paddleX - 2, PADDLE_Y + 4, 2, 3, PICKUPS.wide.color);
      r(ctx, paddleX + pw, PADDLE_Y + 4, 2, 3, PICKUPS.wide.color);
    }
    if (laserTimer > 0) {
      r(ctx, paddleX + 6, PADDLE_Y - 3, 4, 4, "#ff6fb5");
      r(ctx, paddleX + 7, PADDLE_Y - 4, 2, 2, "#fff0fa");
      r(ctx, paddleX + pw - 10, PADDLE_Y - 3, 4, 4, "#ff6fb5");
      r(ctx, paddleX + pw - 9, PADDLE_Y - 4, 2, 2, "#fff0fa");
    }
    if (chillTimer > 0) {
      const frost = Math.floor(animTime * 8) % 2 === 0 ? "#bfefff" : "#7fc8ef";
      r(ctx, paddleX + 5, PADDLE_Y, pw - 10, 2, frost);
      r(ctx, paddleX + 10, PADDLE_Y + 4, 4, 2, "#e8fbff");
      r(ctx, paddleX + pw - 14, PADDLE_Y + 4, 4, 2, "#e8fbff");
    }
  }

  function drawWard(ctx, cfg) {
    if (wardTimer <= 0 && wardFlash <= 0) return;
    const th = cfg.theme;
    if (wardTimer > 0) {
      r(ctx, SIDE + 2, WARD_Y - 3, W - SIDE * 2 - 4, 6, "#0b2f38");
      r(ctx, SIDE + 4, WARD_Y - 1, W - SIDE * 2 - 8, 3, th.accent);
      if (Math.floor(animTime * 18) % 2 === 0) {
        r(ctx, SIDE + 10, WARD_Y - 2, W - SIDE * 2 - 20, 1, "#ffffff");
      }
      r(ctx, SIDE + 1, WARD_Y - 5, 3, 10, th.paddleLight);
      r(ctx, W - SIDE - 4, WARD_Y - 5, 3, 10, th.paddleLight);
    } else {
      const w = Math.max(8, Math.round((W - SIDE * 2 - 8) * clamp(wardFlash / 0.32, 0, 1)));
      r(ctx, W / 2 - w / 2, WARD_Y - 1, w, 2, th.paddleLight);
    }
  }

  function drawSurge(ctx, cfg) {
    if (surgeFlash <= 0) return;
    const prog = clamp(1 - surgeFlash / 0.32, 0, 1);
    const cx = Math.round(paddleX + currentPaddleW() / 2);
    const cy = Math.round(PADDLE_Y - 8 - prog * 30);
    const half = Math.round(14 + prog * 52);
    r(ctx, cx - half, cy, half * 2, 2, cfg.theme.accent2);
    r(ctx, cx - Math.max(2, half - 8), cy - 2, Math.max(4, (half - 8) * 2), 1, "#ffffff");
    r(ctx, cx - 2, cy - 6, 4, 2, cfg.theme.accent);
  }

  function drawBalls(ctx) {
    const cfg = currentCfg();
    if (waiting && balls.length > 0) {
      const b = balls[0];
      const pulse = Math.round((Math.sin(animTime * 9) + 1) * 1.5);
      r(ctx, b.x - 4 - pulse, b.y - 2, 8 + pulse * 2, 4, "#174c75");
      r(ctx, b.x - 2, b.y - 4 - pulse, 4, 8 + pulse * 2, "#174c75");
      r(ctx, b.x - 4, b.y - 2, 8, 4, "#ffb347");
      r(ctx, b.x - 2, b.y - 4, 4, 8, "#ffb347");
      r(ctx, b.x - 2, b.y - 2, 4, 4, "#fff3c4");
      if (
        state === "playing" &&
        introTimer <= 0 &&
        clearTimer <= 0 &&
        completeTimer <= 0 &&
        loseTimer <= 0 &&
        defeatTimer <= 0 &&
        Math.floor(animTime * 3) % 2 === 0
      ) {
        txt(ctx, "A  LAUNCH", W / 2, 166, cfg.theme.paddleLight, 10, "center");
      }
      return;
    }
    for (let i = 0; i < balls.length; i++) {
      const b = balls[i];
      if (boostTimer > 0) {
        for (let k = 1; k <= 4; k++) {
          const tx = b.x - b.ux * k * 7;
          const ty = b.y - b.uy * k * 7;
          const sz = 6 - k;
          r(ctx, tx - sz / 2, ty - sz / 2, sz, sz, k < 3 ? "#ff9f1c" : "#8f4f0a");
        }
      } else if (slowTimer > 0) {
        for (let k = 1; k <= 2; k++) {
          const tx = b.x - b.ux * k * 5;
          const ty = b.y - b.uy * k * 5;
          r(ctx, tx - 1, ty - 1, 2, 2, "#8ab4ff");
        }
      }
      const main = slowTimer > 0 ? "#7fc8ef" : "#ff9f1c";
      const inner = slowTimer > 0 ? "#f0fdff" : (boostTimer > 0 ? "#fff3b0" : "#ffe66d");
      r(ctx, b.x - 4, b.y - 2, 8, 4, main);
      r(ctx, b.x - 2, b.y - 4, 4, 8, main);
      r(ctx, b.x - 3, b.y - 3, 6, 6, inner);
      r(ctx, b.x - 1, b.y - 1, 2, 2, "#fffbe8");
    }
  }

  function drawBanner(ctx, cfg, title, titleColor, lines) {
    const x = 32;
    const y = 74;
    const w = 256;
    const h = 88;
    r(ctx, x + 3, y + 3, w, h, "#03050c");
    r(ctx, x, y, w, h, "#070d1b");
    r(ctx, x, y, w, 2, cfg.theme.accent);
    r(ctx, x, y + h - 2, w, 2, cfg.theme.accent);
    r(ctx, x, y, 2, h, cfg.theme.wallDark);
    r(ctx, x + w - 2, y, 2, h, cfg.theme.wallDark);
    drawDiamond(ctx, x + 14, y + 15, 4, cfg.theme.accent, "#ffffff", cfg.theme.wallDark);
    drawDiamond(ctx, x + w - 14, y + 15, 4, cfg.theme.accent2, "#fff8d6", "#7a4a00");
    txt(ctx, title, W / 2, y + 11, titleColor, 15, "center");
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      txt(ctx, ln.text, W / 2, y + ln.y, ln.color, ln.size || 8, "center");
    }
  }

  function drawCardPanel(ctx, cfg, x, y, w, h, frameColor) {
    ctx.fillStyle = "rgba(4,8,16,0.84)";
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    r(ctx, x, y, w, 2, frameColor);
    r(ctx, x, y + h - 2, w, 2, frameColor);
    r(ctx, x, y, 2, h, frameColor);
    r(ctx, x + w - 2, y, 2, h, frameColor);
    r(ctx, x + 10, y + 22, w - 20, 1, cfg.theme.wallDark);
  }

  function drawImpactBurst(ctx, x, y, color, life, total) {
    const prog = clamp(1 - life / Math.max(0.01, total), 0, 1);
    const rad = Math.max(5, Math.round(6 + prog * 42));
    r(ctx, x - rad, y - 1, rad * 2, 2, color);
    r(ctx, x - 1, y - rad, 2, rad * 2, color);
    if (prog < 0.72) {
      const r2 = Math.max(3, Math.round(rad * 0.55));
      r(ctx, x - r2, y - 1, r2 * 2, 2, "#ffffff");
      r(ctx, x - 1, y - r2, 2, r2 * 2, "#ffffff");
    }
    if (prog < 0.35) {
      const r3 = Math.max(2, Math.round(8 * (1 - prog / 0.35)));
      r(ctx, x - r3, y - r3, r3 * 2, r3 * 2, color);
      r(ctx, x - 2, y - 2, 4, 4, "#ffffff");
    }
  }

  function drawBeatProgress(ctx, cfg, x, y, w, frac, color) {
    r(ctx, x - 1, y - 1, w + 2, 5, "#0a1020");
    r(ctx, x, y, Math.max(1, Math.round(w * clamp(frac, 0, 1))), 3, color || cfg.theme.accent);
  }

  function drawLoseBeat(ctx, cfg) {
    const th = cfg.theme;
    drawImpactBurst(ctx, loseX, loseY, th.accent2, loseTimer, loseTotal);
    const x = 24;
    const y = 128;
    const w = 272;
    const h = 72;
    drawCardPanel(ctx, cfg, x, y, w, h, th.accent2);
    txt(ctx, "BALL LOST!", W / 2, y + 8, "#ffd166", 13, "center");
    txt(ctx, loseCause, W / 2, y + 28, th.hud, 8, "center");
    txt(
      ctx,
      `${loseLives} ${loseLives === 1 ? "LANTERN" : "LANTERNS"} LEFT - RESPAWNING...`,
      W / 2,
      y + 42,
      th.accent,
      8,
      "center"
    );
    drawBeatProgress(ctx, cfg, x + 24, y + 57, w - 48, 1 - loseTimer / loseTotal, th.accent2);
  }

  function drawDefeatBeat(ctx, cfg) {
    const th = cfg.theme;
    drawImpactBurst(ctx, defeatX, defeatY, th.accent2, defeatTimer, defeatTotal);
    const x = 20;
    const y = 114;
    const w = 280;
    const h = 84;
    drawCardPanel(ctx, cfg, x, y, w, h, "#ff7b8f");
    txt(ctx, "THE LAST LANTERN FADES", W / 2, y + 8, "#ff9ec2", 12, "center");
    txt(ctx, defeatCause, W / 2, y + 29, th.hud, 8, "center");
    txt(ctx, "0 LANTERNS LEFT - THE CAVERNS FALL DARK", W / 2, y + 43, th.hudDim, 8, "center");
    drawBeatProgress(ctx, cfg, x + 24, y + 63, w - 48, 1 - defeatTimer / defeatTotal, "#ff7b8f");
  }

  function drawClearCard(ctx, cfg) {
    const th = cfg.theme;
    const elapsed = clearTotal - clearTimer;
    const skippable = elapsed >= CLEAR_SKIP_DELAY;
    const x = 16;
    const y = 34;
    const w = 288;
    const h = 174;
    const frame = clearKind === "world" ? th.accent2 : th.accent;
    drawCardPanel(ctx, cfg, x, y, w, h, frame);
    const kicker =
      clearKind === "world"
        ? cycle > 1 ? `CYCLE ${cycle} - WORLD ${cfg.world} CLEAR` : `WORLD ${cfg.world} CLEAR`
        : cycle > 1 ? `CYCLE ${cycle} - STAGE CLEAR` : "STAGE CLEAR";
    txt(ctx, kicker, W / 2, y + 7, "#ffd166", 8, "center");
    if (clearKind === "world") {
      let headline = "LUMINA SHINES AGAIN!";
      let line1 = `${cfg.name} cleared - the guild's lanterns blaze.`;
      let line2 = "World 1 restored; a new abyss calls from below.";
      let nextWorld = "WORLD 2: AURORA ABYSS";
      let nextLine = "NEXT: 2-1 TIDAL GALLERY - LEARN THE PRISM WARD";
      let nextColor = "#c9a7ff";
      if (cfg.world === 2) {
        headline = "AURORA BURNS BRIGHT!";
        line1 = `${cfg.name} cleared - the sovereign's dawn breaks below.`;
        line2 = "World 2 restored; embers glow beneath the abyss.";
        nextWorld = "WORLD 3: CINDER GEODE";
        nextLine = "NEXT: 3-1 CINDER THRESHOLD - PRISM SURGE (X)";
        nextColor = "#ffb347";
      } else if (cfg.world === 3) {
        headline = "CINDER GEODE COOLS!";
        line1 = `${cfg.name} cleared - the colossus crumbles to embers.`;
        line2 = "World 3 restored; an eclipse swallows the last light.";
        nextWorld = "WORLD 4: ECLIPSE SANCTUM";
        nextLine = "NEXT: 4-1 UMBRAL GATE - THE FINAL GAUNTLET";
        nextColor = "#9d8cff";
      }
      txt(ctx, headline, W / 2, y + 26, frame, 13, "center");
      txt(ctx, line1, W / 2, y + 48, th.hud, 8, "center");
      txt(ctx, line2, W / 2, y + 61, th.hudDim, 8, "center");
      txt(ctx, `SCORE ${score}  +${clearBonus} BONUS  LIVES ${lives}`, W / 2, y + 80, th.accent2, 9, "center");
      txt(ctx, nextWorld, W / 2, y + 98, nextColor, 10, "center");
      txt(ctx, nextLine, W / 2, y + 113, th.accent, 7, "center");
      if (cycle > 1) {
        txt(ctx, `CYCLE ${cycle} CONTINUES INTO WORLD ${cfg.world + 1}`, W / 2, y + 127, "#ffe08a", 8, "center");
      }
    } else {
      txt(ctx, `${cfg.world}-${cfg.stage} ${cfg.stageName}`, W / 2, y + 26, frame, 13, "center");
      txt(ctx, cfg.clearLine, W / 2, y + 48, th.hud, 8, "center");
      txt(ctx, `SCORE ${score}  +${clearBonus} BONUS  LIVES ${lives}`, W / 2, y + 68, th.accent2, 9, "center");
      const nextCfg = LEVELS[Math.min(LEVEL_COUNT - 1, level)];
      txt(ctx, `NEXT: ${nextCfg.world}-${nextCfg.stage} ${nextCfg.stageName}`, W / 2, y + 88, th.accent, 9, "center");
      if (cycle > 1) {
        txt(ctx, `CYCLE ${cycle} - BONUS x${fmtMul(tuning.bonusMul)} SCORE x${fmtMul(tuning.scoreMul)}`, W / 2, y + 104, "#ffe08a", 8, "center");
      }
    }
    const blink = Math.floor(animTime * 2.6) % 2 === 0;
    txt(
      ctx,
      skippable ? "PRESS A / B TO CONTINUE" : (clearKind === "world" ? "THE LANTERNS BLAZE..." : "STAGE CLEARED..."),
      W / 2,
      y + h - 22,
      skippable ? (blink ? "#ffe08a" : "#ffffff") : th.hudDim,
      9,
      "center"
    );
  }

  function drawCompleteBeat(ctx, cfg) {
    const th = cfg.theme;
    const elapsed = completeTotal - completeTimer;
    const skippable = elapsed >= COMPLETE_SKIP_DELAY;
    const nextC = nextCycle(cycle);
    const maxed = nextC === cycle;
    const nextTuning = cycleTuning(nextC, CCD_CYCLE_OVERRIDES);
    const x = 14;
    const y = 26;
    const w = 292;
    const h = 188;
    drawCardPanel(ctx, cfg, x, y, w, h, th.accent2);
    txt(ctx, cycle > 1 ? `CYCLE ${cycle} COMPLETE` : "CAMPAIGN COMPLETE", W / 2, y + 7, "#ffd166", 9, "center");
    txt(ctx, "FOUR WORLDS RESTORED", W / 2, y + 25, th.accent2, 14, "center");
    txt(ctx, "The Eclipse Archon shatters; Vesper's stolen shard returns", W / 2, y + 51, th.hud, 8, "center");
    txt(ctx, "to the Dawn Lantern. Lumina, Aurora, Cinder and Eclipse shine.", W / 2, y + 64, th.hud, 8, "center");
    txt(ctx, `DAWN LANTERN REWARD +${completeReward}`, W / 2, y + 82, "#ffe08a", 9, "center");
    txt(
      ctx,
      `SCORE ${score}  STAGES ${stagesCleared}/${LEVEL_COUNT}  PICKUPS ${pickupsCollected}`,
      W / 2,
      y + 99,
      th.accent,
      8,
      "center"
    );
    txt(ctx, `BONUS PTS ${bonusPoints}  LANTERNS ${lives}`, W / 2, y + 112, th.hudDim, 8, "center");
    const cycleLine = maxed
      ? "MAX CYCLE REACHED - THE LANTERNS BURN FOREVER"
      : cycle > 1
        ? `CYCLE ${cycle} CLEAR - NEXT: CYCLE ${nextC}`
        : `CYCLE 1 CLEAR - NEXT: CYCLE ${nextC}`;
    txt(ctx, cycleLine, W / 2, y + 130, "#9ff3e4", 9, "center");
    if (!maxed) {
      txt(
        ctx,
        `NEXT CYCLE: DURABILITY x${fmtMul(nextTuning.enemyHpMul)}  PRESSURE x${fmtMul(nextTuning.pressureMul)}  SCORE x${fmtMul(nextTuning.scoreMul)}`,
        W / 2,
        y + 145,
        th.hudDim,
        7,
        "center"
      );
    }
    const blink = Math.floor(animTime * 2.6) % 2 === 0;
    txt(
      ctx,
      skippable ? "PRESS A / B FOR RESULTS" : "VICTORY - THE DAWN LANTERN BURNS...",
      W / 2,
      y + h - 20,
      skippable ? (blink ? "#ffe08a" : "#ffffff") : th.hudDim,
      8,
      "center"
    );
  }

  function drawBanners(ctx, cfg) {
    if (state === "playing" && introTimer > 0) {
      const introTitle =
        cycle > 1
          ? `${tierLabelForCycle(cycle)} CYCLE ${cycle} - W${cfg.world}-${cfg.stage}`
          : `WORLD ${cfg.world}-${cfg.stage} / ${LEVEL_COUNT}`;
      drawBanner(ctx, cfg, introTitle, "#ffffff", [
        { text: cfg.name, y: 30, color: cfg.theme.accent2, size: 12 },
        { text: cfg.subtitle, y: 47, color: cfg.theme.hudDim, size: 8 },
        { text: cfg.hazardHint, y: 64, color: cfg.theme.accent, size: 8 },
      ]);
    } else if (state === "playing" && loseTimer > 0) {
      drawLoseBeat(ctx, cfg);
    } else if (state === "playing" && defeatTimer > 0) {
      drawDefeatBeat(ctx, cfg);
    } else if (state === "playing" && clearTimer > 0) {
      drawClearCard(ctx, cfg);
    } else if (state === "playing" && completeTimer > 0) {
      drawCompleteBeat(ctx, cfg);
    } else if (state === "playing" && tutorialTimer > 0 && introTimer <= 0) {
      const x = 28;
      const y = cfg.tutorialX ? 112 : 116;
      const w = 264;
      const h = cfg.tutorialX ? 34 : 30;
      ctx.fillStyle = "rgba(4,8,16,0.86)";
      ctx.fillRect(x, y, w, h);
      r(ctx, x, y, w, 2, cfg.theme.accent);
      r(ctx, x, y + h - 2, w, 2, cfg.theme.accent);
      if (cfg.tutorialX) {
        txt(ctx, "PRESS X: PRISM SURGE", W / 2, y + 4, "#ffe08a", 9, "center");
        txt(ctx, "CHIPS LOW CRYSTALS + CLEARS SHARDS (OPTIONAL)", W / 2, y + 17, cfg.theme.hudDim, 7, "center");
      } else {
        txt(ctx, "PRESS B: PRISM WARD", W / 2, y + 4, "#d6fff8", 9, "center");
        txt(ctx, "CATCHES ONE FALLING BALL OR SHARD (OPTIONAL)", W / 2, y + 17, cfg.theme.hudDim, 7, "center");
      }
    } else if (state === "won") {
      const nextC = nextCycle(cycle);
      drawBanner(ctx, cfg, "FOUR WORLDS SHINE AGAIN!", cfg.theme.accent2, [
        { text: "The Dawn Lantern burns through all four crystal worlds.", y: 34, color: cfg.theme.hud, size: 8 },
        { text: cycle > 1 ? `Cycle ${cycle} cleared - Cycle ${nextC} awaits.` : "All four worlds restored - the cascade is yours.", y: 47, color: cfg.theme.hud, size: 8 },
        { text: `FINAL SCORE ${score}  -  CYCLE ${cycle}`, y: 63, color: cfg.theme.accent, size: 9 },
      ]);
    } else if (state === "over") {
      drawBanner(ctx, cfg, "THE LANTERNS FADE", "#ff9ec2", [
        { text: "The cascade falls silent in the deep.", y: 34, color: cfg.theme.hudDim, size: 8 },
        { text: `W${cfg.world}-${cfg.stage} ${cfg.stageName} - CYCLE ${cycle}`, y: 47, color: cfg.theme.hudDim, size: 8 },
        { text: `SCORE ${score}  -  RELIGHT AND TRY AGAIN`, y: 63, color: cfg.theme.hud, size: 9 },
      ]);
    }
  }

  function drawToast(ctx) {
    if (!effectToast) return;
    const text = effectToast.text;
    const w = Math.max(84, text.length * 6 + 20);
    const x = Math.round((W - w) / 2);
    const y = 178;
    const bar = clamp(effectToast.timer / 1.4, 0, 1);
    r(ctx, x, y, w, 18, "#040812");
    r(ctx, x, y, w, 1, effectToast.color);
    r(ctx, x, y + 17, w, 1, effectToast.color);
    r(ctx, x + 3, y + 15, (w - 6) * bar, 1, effectToast.color);
    txt(ctx, text, W / 2, y + 4, effectToast.color, 9, "center");
  }

  function renderPlayfield(ctx) {
    const cfg = currentCfg();
    const th = cfg.theme;
    drawBackground(ctx, cfg);
    drawIcicles(ctx, cfg);

    // Crystals and core.
    for (let i = 0; i < bricks.length; i++) {
      const br = bricks[i];
      if (!br.alive) continue;
      if (br.kind === "core" || br.kind === "rival" || br.kind === "boss") {
        drawCore(ctx, br, cfg.corePal);
      } else {
        drawBrick(ctx, br, brickPalette(br, cfg), cfg);
      }
    }

    drawDeflector(ctx, cfg);
    drawPickups(ctx);

    // Shatter bolts.
    for (let i = 0; i < bolts.length; i++) {
      const b = bolts[i];
      r(ctx, b.x - 2, b.y - 2, 4, 7, "#ff6fb5");
      r(ctx, b.x - 1, b.y - 2, 2, 9, "#ffe0f2");
      r(ctx, b.x - 1, b.y + 2, 2, 5, "#ffffff");
    }

    // Particles.
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }

    drawPaddle(ctx, cfg);
    drawWard(ctx, cfg);
    drawSurge(ctx, cfg);
    drawBalls(ctx);

    // HUD is drawn last so crystals never cover it.
    drawHud(ctx, cfg);
    drawToast(ctx);
    drawBanners(ctx, cfg);
  }

  function buildLabel() {
    const cf = currentCfg();
    const cyclePrefix = cycle > 1 ? `C${cycle} ` : "";
    if (state === "title") {
      return cycle > 1 ? `CYCLE ${cycle} - LUMINA CAVERNS` : "LUMINA CAVERNS";
    }
    if (state === "won") return `${cyclePrefix}DAWN LANTERN`;
    if (state === "over") return `${cyclePrefix}LANTERNS OUT`;
    if (defeatTimer > 0) return `${cyclePrefix}W${cf.world}-${cf.stage} LAST LANTERN`;
    if (loseTimer > 0) return `${cyclePrefix}W${cf.world}-${cf.stage} BALL LOST`;
    if (completeTimer > 0) return `${cyclePrefix}CAMPAIGN COMPLETE`;
    if (clearTimer > 0) {
      return clearKind === "world"
        ? `${cyclePrefix}WORLD ${cf.world} CLEAR`
        : `${cyclePrefix}W${cf.world}-${cf.stage} CLEAR`;
    }
    return `${cyclePrefix}W${cf.world}-${cf.stage} ${cf.stageName}`;
  }

  reset(seed, { checkpoint, progress: initialProgress });

  return {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      return startRunInternal();
    },
    update(input, dt) {
      updateGame(input, dt);
    },
    render(ctx) {
      if (!ctx) return;
      if (state === "title") {
        drawTitle(ctx);
      } else {
        renderPlayfield(ctx);
      }
    },
    getCheckpoint() {
      return getCheckpoint();
    },
    getState() {
      const cf = currentCfg();
      const tierKey = tierKeyForCycle(cycle);
      return {
        state,
        score: Math.floor(score),
        level,
        levels: LEVEL_COUNT,
        world: cf.world,
        stage: cf.stage,
        worldName: cf.worldName,
        stageName: cf.stageName,
        cycle,
        tier: tierKey,
        tierKey,
        tierLabel: tierLabelForCycle(cycle),
        lives,
        time: Number(runTime.toFixed(1)),
        label: buildLabel(),
        message,
      };
    },
  };
}
