// Garden Siege
// Gardener Fern defends the glasshouse from the Gloombug brood.
// Wave 3 campaign: 12 stages across 4 worlds.
//   World 1 GLASSHOUSE GROUNDS (Sprout Row, Mushroom Hollow, The Glasshouse)
//   World 2 BRAMBLE DEEP (Ember Trellis, Mycelium Court, Sunken Arbor)
//   World 3 MOSSWATER TERRACES (Dewstep Terrace, Lotus Sluice, Reed Crown)
//   World 4 OBSIDIAN ARBORETUM (Thorn Gatehouse, Thorn Gallery, Heartwood Throne)
// Wave 3.1 Cycles: every campaign clear advances to the next cycle with
// tougher pests/segments, faster pressure, and richer bonuses/score.
// Wave 3.2 transition beats: crop-loss/respawn callouts, a defeat beat before
// "over", stage/world clear cards, and a campaign-complete story beat.
// Controls: D-pad move, A Fire, B Bramble Ward (World 2+ mastery verb),
// X Sunlance (World 3+ piercing mastery verb; safe tutorial in 3-1).
// START/Home are handled by the shell.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import {
  cycleTuning,
  mixCycleSeed,
  nextCycle,
  normalizeCycle,
  emptyProgress,
  normalizeProgress,
  normalizeTierKey,
  isTierUnlocked,
  tierKeyForCycle,
  tierLabelForCycle,
  standardTierCycle,
  ascendStartCycle,
  TIERS,
  TIER_KEYS,
} from "../engine/progression.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;
const X = BUTTON_BITS.X;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const HUD_H = 24;
const TRAY_Y = 206;

const PLAY_MIN_X = 12;
const PLAY_MAX_X = W - 12;
const PLAY_MIN_Y = 160;
const PLAY_MAX_Y = 202;
const PLAYER_SPEED = 112;

const LANE_MIN = 14;
const LANE_MAX = W - 14;
const GROUND_Y = 190;
const DROP_H = 10;
const DROP_TIME = 0.16;
const BODY_SPACING = 8;
const GROUND_SPEED = 26;
const FEAST_PAUSE = 0.9;

const BULLET_SPEED = 268;
const BASE_BULLET_CAP = 3;
const BASE_FIRE_COOLDOWN = 0.17;
const HIT_HALF_W = 8;
const HIT_HALF_H = 8.5;

const SEEDLING_Y = 232;
const LEVEL_COUNT = 12;
const MAX_SEEDLINGS = 5;
const MAX_SCORE = 99999999;

const WARD_COOLDOWN = 2.4;
const WARD_RADIUS = 56;
const WARD_DAMAGE = 2;
const WARD_VISUAL = 0.4;
const WARD_TUTORIAL_TIME = 12;

const SUNLANCE_COOLDOWN = 4.2;
const SUNLANCE_DAMAGE = 2;
const SUNLANCE_HALF_W = 15;
const SUNLANCE_VISUAL = 0.38;
const SUNLANCE_TUTORIAL_TIME = 12;

const STAGE_CLEAR_TIME = 2.6;
const WORLD_CLEAR_TIME = 3.1;
const CAMPAIGN_CLEAR_TIME = 3.8;
const CLEAR_SKIP_DELAY = 0.4;
const CAMPAIGN_SKIP_DELAY = 0.8;
const CROP_HIT_TIME = 0.95;
const DEFEAT_BEAT_TIME = 1.8;

const WORLD1_CLEAR_TEXT =
  "The Grub Queen retreats into the soil. Fern's lanterns glow over the " +
  "seedlings and the glasshouse wakes to a new morning. But below the " +
  "roots, the Bramble Deep stirs with a deeper brood...";

const ENDING_TEXT =
  "The Briar Matriarch falls and the Sunken Arbor blooms with dawn-light. " +
  "Fern gathers the Golden Bloom seed and the Gloombug brood scatters into " +
  "the dark. The glasshouse is safe — until the next cycle calls.";

const WORLD2_CLEAR_TEXT =
  ENDING_TEXT +
  " Beyond the garden wall, the mosswater terraces are rising...";

const WORLD3_CLEAR_TEXT =
  "The Lotus Tyrant wilts and the marshwater runs clear. Fern lifts the " +
  "Marsh Pearl from the empty throne as fireflies relight the terraces. " +
  "Ahead, the Obsidian Arboretum's thorn gates grind open...";

const ENDING_TEXT_FINAL =
  "The Gloamroot Sovereign splinters and dawn floods the Obsidian Arboretum. " +
  "Fern plants the Heartseed in the throne's root and every garden blooms as " +
  "one. The Gloombug brood is broken — yet cycles turn anew.";

const WORLD_CLEAR_INFO = {
  1: {
    title: "DAWN BREAKS",
    sub: "WORLD 1 CLEAR - GLASSHOUSE GROUNDS",
    text: WORLD1_CLEAR_TEXT,
    next: "NEXT: WORLD 2-1 - EMBER TRELLIS",
    tip: "NEW VERB: B BRAMBLE WARD (SAFE TUTORIAL)",
    tipColor: "#8ff0c4",
    enter: "ENTER BRAMBLE DEEP",
    nextColor: "#ffb347",
    bg: "#08202a",
    accent: "#8fe7ff",
  },
  2: {
    title: "BRAMBLE DEEP CLEAR",
    sub: "WORLD 2 CLEAR - SUNKEN ARBOR",
    text: WORLD2_CLEAR_TEXT,
    next: "NEXT: WORLD 3-1 - DEWSTEP TERRACE",
    tip: "NEW VERB: X SUNLANCE (SAFE TUTORIAL)",
    tipColor: "#7ff0d0",
    enter: "ENTER MOSSWATER TERRACES",
    nextColor: "#7ff0d0",
    bg: "#0d1a26",
    accent: "#d6a4ff",
  },
  3: {
    title: "MARSH CLEARS",
    sub: "WORLD 3 CLEAR - MOSSWATER TERRACES",
    text: WORLD3_CLEAR_TEXT,
    next: "NEXT: WORLD 4-1 - THORN GATEHOUSE",
    tip: "FINAL STRONGHOLD: OBSIDIAN ARBORETUM",
    tipColor: "#ff8a6b",
    enter: "ENTER OBSIDIAN ARBORETUM",
    nextColor: "#ff8a6b",
    bg: "#1a0c22",
    accent: "#7ff0d0",
  },
};

function mix32(value) {
  let x = value >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function wrapLines(str, maxChars = 42) {
  const words = String(str || "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const w of words) {
    if (!line) line = w;
    else if ((line + " " + w).length <= maxChars) line += " " + w;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const fmtMul = (value) => {
  const r = Math.round(value * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, "");
};

const LEVELS = [
  {
    id: "sprout",
    world: 1,
    stage: 1,
    worldName: "GLASSHOUSE GROUNDS",
    name: "SPROUT ROW",
    short: "SPROUT ROW",
    introStory: "Gloombug scouts probe the morning sprout beds.",
    clearStory: "The scouts scatter and the first bed holds firm.",
    seedX: [52, 160, 268],
    bloomSpots: [{ x: 248, y: 118 }],
    startBlooms: 1,
    maxBlooms: 1,
    bloomInterval: 19,
    dropChance: 0.08,
    accent: "#9be564",
    bannerBg: "#10261c",
    hudBg: "#0b1711",
    hudLine: "#254b35",
    hudLine2: "#3f7a55",
    hudText: "#f4f1d0",
    hudMuted: "#7ea98b",
    trayBg: "#1b120c",
    trayEdge: "#3d2a1b",
    trayEdge2: "#2b1c12",
    slotBg: "#251a12",
    slotTop: "#3a2a1c",
    seedPal: { l: "#5fd35f", L: "#2f8f45" },
  },
  {
    id: "mushroom",
    world: 1,
    stage: 2,
    worldName: "GLASSHOUSE GROUNDS",
    name: "MUSHROOM HOLLOW",
    short: "HOLLOW",
    introStory: "Shielded joints and burrowers lurk under the caps.",
    clearStory: "The hollow falls quiet beneath the toadstool caps.",
    seedX: [46, 122, 198, 274],
    bloomSpots: [{ x: 64, y: 142 }, { x: 256, y: 142 }, { x: 160, y: 128 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 15,
    dropChance: 0.1,
    accent: "#d9a0ff",
    bannerBg: "#1d1429",
    hudBg: "#140d1c",
    hudLine: "#3c2b55",
    hudLine2: "#6d4d91",
    hudText: "#f4e9ff",
    hudMuted: "#a08bbf",
    trayBg: "#1d1622",
    trayEdge: "#4a3a5c",
    trayEdge2: "#332843",
    slotBg: "#281f30",
    slotTop: "#3f3150",
    seedPal: { l: "#e8c15a", L: "#9b6a34" },
  },
  {
    id: "glasshouse",
    world: 1,
    stage: 3,
    worldName: "GLASSHOUSE GROUNDS",
    name: "THE GLASSHOUSE",
    short: "GLASSHOUSE",
    introStory: "Midnight. The Grub Queen rises beneath the glass!",
    clearStory: "The Grub Queen retreats and the glasshouse greets the dawn.",
    seedX: [36, 96, 156, 216, 276],
    bloomSpots: [{ x: 48, y: 128 }, { x: 272, y: 128 }, { x: 160, y: 112 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 14,
    dropChance: 0.12,
    accent: "#8fe7ff",
    bannerBg: "#0a1c2a",
    hudBg: "#06131d",
    hudLine: "#1d4a63",
    hudLine2: "#3f8aa8",
    hudText: "#e6f8ff",
    hudMuted: "#7ba8bd",
    trayBg: "#0b1a24",
    trayEdge: "#2f6078",
    trayEdge2: "#1c4054",
    slotBg: "#102832",
    slotTop: "#28546a",
    seedPal: { l: "#79e6c8", L: "#2d8b78" },
  },
  {
    id: "trellis",
    world: 2,
    stage: 1,
    worldName: "BRAMBLE DEEP",
    name: "EMBER TRELLIS",
    short: "TRELLIS",
    introStory: "Golden vines glow warm. Test your new ward in peace.",
    clearStory: "The ember lanterns burn bright and the trellis is safe.",
    seedX: [58, 160, 262],
    bloomSpots: [{ x: 250, y: 116 }, { x: 70, y: 108 }],
    startBlooms: 1,
    maxBlooms: 2,
    bloomInterval: 16,
    dropChance: 0.12,
    accent: "#ffb347",
    bannerBg: "#2a1b0d",
    hudBg: "#1c1208",
    hudLine: "#5a3a1c",
    hudLine2: "#9a6a2f",
    hudText: "#fff1d0",
    hudMuted: "#c7a374",
    trayBg: "#1e130b",
    trayEdge: "#5a3a1c",
    trayEdge2: "#3d2814",
    slotBg: "#2a1c10",
    slotTop: "#4a3220",
    seedPal: { l: "#ffcf6b", L: "#b57a2d" },
  },
  {
    id: "court",
    world: 2,
    stage: 2,
    worldName: "BRAMBLE DEEP",
    name: "MYCELIUM COURT",
    short: "COURT",
    introStory: "Rustmandible, the Orchard Marshal, bars the way!",
    clearStory: "Rustmandible yields and the mycelium court bows to Fern.",
    seedX: [48, 124, 196, 272],
    bloomSpots: [{ x: 62, y: 140 }, { x: 258, y: 138 }, { x: 160, y: 122 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 13,
    dropChance: 0.14,
    accent: "#7ff0c4",
    bannerBg: "#0d2620",
    hudBg: "#081a16",
    hudLine: "#1d5145",
    hudLine2: "#3d8e79",
    hudText: "#e4fff5",
    hudMuted: "#84b8a8",
    trayBg: "#0c1e19",
    trayEdge: "#2c6252",
    trayEdge2: "#1b4237",
    slotBg: "#122b24",
    slotTop: "#29564a",
    seedPal: { l: "#8ff0d0", L: "#2f9a7c" },
  },
  {
    id: "arbor",
    world: 2,
    stage: 3,
    worldName: "BRAMBLE DEEP",
    name: "SUNKEN ARBOR",
    short: "ARBOR",
    introStory: "Deep below the roots, the Briar Matriarch awakens!",
    clearStory: "The Briar Matriarch falls and the Sunken Arbor blooms.",
    seedX: [40, 100, 160, 220, 280],
    bloomSpots: [{ x: 52, y: 126 }, { x: 268, y: 126 }, { x: 160, y: 108 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 13,
    dropChance: 0.15,
    accent: "#d6a4ff",
    bannerBg: "#150e2a",
    hudBg: "#0c081a",
    hudLine: "#39265c",
    hudLine2: "#6a4aa0",
    hudText: "#f2e8ff",
    hudMuted: "#a48cc9",
    trayBg: "#100c1e",
    trayEdge: "#4a3a70",
    trayEdge2: "#2f254a",
    slotBg: "#18122c",
    slotTop: "#3a2f5e",
    seedPal: { l: "#d6a4ff", L: "#6f4aa8" },
  },
  {
    id: "terrace",
    world: 3,
    stage: 1,
    worldName: "MOSSWATER TERRACES",
    name: "DEWSTEP TERRACE",
    short: "TERRACE",
    introStory: "Mist rises from the flooded beds. Test the Sunlance in peace.",
    clearStory: "The mist lifts and the dewstep beds shine green again.",
    seedX: [50, 160, 270],
    bloomSpots: [{ x: 246, y: 116 }, { x: 74, y: 108 }],
    startBlooms: 1,
    maxBlooms: 2,
    bloomInterval: 16,
    dropChance: 0.13,
    pressureInterval: 13,
    accent: "#7ff0d0",
    bannerBg: "#0c2420",
    hudBg: "#071713",
    hudLine: "#1f4f47",
    hudLine2: "#3d8e7d",
    hudText: "#e6fff7",
    hudMuted: "#7fb5a6",
    trayBg: "#0b1d19",
    trayEdge: "#2c6252",
    trayEdge2: "#1b4237",
    slotBg: "#122b24",
    slotTop: "#29564a",
    seedPal: { l: "#8ff0d0", L: "#2f9a7c" },
  },
  {
    id: "sluice",
    world: 3,
    stage: 2,
    worldName: "MOSSWATER TERRACES",
    name: "LOTUS SLUICE",
    short: "SLUICE",
    introStory: "Mirewing, the Sluice Warden, guards the lotus gates!",
    clearStory: "Mirewing yields and the lotus sluice opens before Fern.",
    seedX: [46, 122, 198, 274],
    bloomSpots: [{ x: 62, y: 140 }, { x: 258, y: 138 }, { x: 160, y: 122 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 14,
    dropChance: 0.14,
    pressureInterval: 10,
    accent: "#ffd27f",
    bannerBg: "#13210f",
    hudBg: "#0c160a",
    hudLine: "#3a4f22",
    hudLine2: "#6f8a3f",
    hudText: "#fbffe0",
    hudMuted: "#a7b984",
    trayBg: "#101a0c",
    trayEdge: "#3d5524",
    trayEdge2: "#283c17",
    slotBg: "#182410",
    slotTop: "#3a5223",
    seedPal: { l: "#ffe07a", L: "#b58a2f" },
  },
  {
    id: "reed",
    world: 3,
    stage: 3,
    worldName: "MOSSWATER TERRACES",
    name: "REED CROWN",
    short: "REED CROWN",
    introStory: "The Lotus Tyrant blooms atop the drowned reed crown!",
    clearStory: "The Lotus Tyrant wilts and the marshwater runs clear.",
    seedX: [40, 100, 160, 220, 280],
    bloomSpots: [{ x: 52, y: 126 }, { x: 268, y: 126 }, { x: 160, y: 108 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 13,
    dropChance: 0.15,
    pressureInterval: 9,
    accent: "#ff9ed6",
    bannerBg: "#160b26",
    hudBg: "#0d0719",
    hudLine: "#3f2360",
    hudLine2: "#754aa8",
    hudText: "#f6eaff",
    hudMuted: "#ab8fcb",
    trayBg: "#110c1e",
    trayEdge: "#4a3a70",
    trayEdge2: "#2f254a",
    slotBg: "#1b1230",
    slotTop: "#3f3062",
    seedPal: { l: "#ff9ed6", L: "#a8488a" },
  },
  {
    id: "gatehouse",
    world: 4,
    stage: 1,
    worldName: "OBSIDIAN ARBORETUM",
    name: "THORN GATEHOUSE",
    short: "GATEHOUSE",
    introStory: "Thorn gates grind open. Break through the Obsidian gauntlet!",
    clearStory: "The gatehouse thorns split and the inner arboretum waits.",
    seedX: [36, 96, 156, 216, 276],
    bloomSpots: [{ x: 48, y: 128 }, { x: 272, y: 128 }, { x: 160, y: 112 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 13,
    dropChance: 0.16,
    pressureInterval: 9,
    accent: "#ff8a6b",
    bannerBg: "#220d18",
    hudBg: "#170810",
    hudLine: "#511f30",
    hudLine2: "#8a3a52",
    hudText: "#ffe9e2",
    hudMuted: "#bf8a98",
    trayBg: "#1a0a12",
    trayEdge: "#54243a",
    trayEdge2: "#381728",
    slotBg: "#27101a",
    slotTop: "#4f2335",
    seedPal: { l: "#ff8a6b", L: "#a8443a" },
  },
  {
    id: "gallery",
    world: 4,
    stage: 2,
    worldName: "OBSIDIAN ARBORETUM",
    name: "THORN GALLERY",
    short: "GALLERY",
    introStory: "Rustmandible returns, gilded and hungry for a rematch!",
    clearStory: "The gilded marshal falls and the thorn gallery falls silent.",
    seedX: [48, 124, 198, 272],
    bloomSpots: [{ x: 62, y: 140 }, { x: 258, y: 138 }, { x: 160, y: 122 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 13,
    dropChance: 0.17,
    pressureInterval: 10,
    accent: "#ffd166",
    bannerBg: "#1c1020",
    hudBg: "#120a16",
    hudLine: "#45254f",
    hudLine2: "#7a4a8a",
    hudText: "#fff1d6",
    hudMuted: "#bfa0c4",
    trayBg: "#150d19",
    trayEdge: "#4c2a56",
    trayEdge2: "#331c3c",
    slotBg: "#211427",
    slotTop: "#472b52",
    seedPal: { l: "#ffd166", L: "#a8742c" },
  },
  {
    id: "heartwood",
    world: 4,
    stage: 3,
    worldName: "OBSIDIAN ARBORETUM",
    name: "HEARTWOOD THRONE",
    short: "HEARTWOOD",
    introStory: "At the arboretum's heart, the Gloamroot Sovereign awakens!",
    clearStory: "The Gloamroot Sovereign falls and the heartwood blazes gold.",
    seedX: [40, 100, 160, 220, 280],
    bloomSpots: [{ x: 52, y: 126 }, { x: 268, y: 126 }, { x: 160, y: 108 }],
    startBlooms: 2,
    maxBlooms: 2,
    bloomInterval: 12,
    dropChance: 0.18,
    pressureInterval: 7,
    accent: "#ff5c8a",
    bannerBg: "#1e0a18",
    hudBg: "#140610",
    hudLine: "#56203e",
    hudLine2: "#9a3a68",
    hudText: "#ffe6f0",
    hudMuted: "#c48aa4",
    trayBg: "#190812",
    trayEdge: "#56223e",
    trayEdge2: "#3a152b",
    slotBg: "#25101c",
    slotTop: "#4f223a",
    seedPal: { l: "#ff7aa8", L: "#a82f62" },
  },
];

const PICKUP_DEFS = [
  { type: "triple", name: "TRIPLE SPORE", tag: "TRIPLE", color: "#9cf06b", dur: 10 },
  { type: "rapid", name: "RAPID FIRE", tag: "RAPID", color: "#ffd166", dur: 10 },
  { type: "shield", name: "LEAF SHIELD", tag: "SHIELD", color: "#6ee7b7", dur: 9 },
  { type: "honey", name: "HONEY SLOW", tag: "HONEY", color: "#ffb347", dur: 8 },
  { type: "double", name: "SCORE X2", tag: "X2", color: "#7fe3ff", dur: 10 },
  { type: "repair", name: "SEEDLING REPAIRED", tag: "REPAIR", color: "#ff9ecb", dur: 0 },
];
const PICKUP_MAP = {};
for (const p of PICKUP_DEFS) PICKUP_MAP[p.type] = p;

// ---------------------------------------------------------------------------
// Pixel art (original art, authored for this cartridge)
// ---------------------------------------------------------------------------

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
const PAL_SEED_ALIVE = { l: "#5fd35f", L: "#2f8f45" };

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
const PAL_SEED_DEAD = { b: "#6b5236" };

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
const PAL_HEAD = { o: "#7fdc4a", y: "#f7f7d8", m: "#f08a2e", a: "#f08a2e" };
const PAL_HEAD_L2 = { o: "#9a63d6", y: "#fff0c2", m: "#ff9a3c", a: "#ffc15a" };
const PAL_HEAD_ARMOR = { o: "#6f8ba1", y: "#e6f4ff", m: "#ffd166", a: "#d3e6f2" };
const PAL_HEAD_FLASH = { o: "#fff6d4", y: "#ffffff", m: "#ffd9a0", a: "#fff0c0" };

const SPR_BODY = [
  ".oooooo.",
  "ooglygoo",
  "oglggglo",
  "oggggggo",
  "oggggggo",
  "ooglggoo",
  ".oooooo.",
];
const PAL_BODY = { o: "#1f4a25", g: "#7fdc4a", l: "#c6f27c", y: "#b56cff" };
const PAL_BODY_L2 = { o: "#2c1640", g: "#9a63d6", l: "#e2c6ff", y: "#ffc15a" };
const PAL_BODY_ARMOR = { o: "#22303d", g: "#6f8ba1", l: "#d3e6f2", y: "#ffd166" };
const PAL_BODY_FLASH = { o: "#fff6d4", g: "#ffffff", l: "#ffffff", y: "#ffd9a0" };

const SPR_PLANT_A = ["..g..", ".gGg.", "..s..", "g.s.g", ".gsg."];
const SPR_PLANT_B = ["..p..", ".pPp.", "..s..", ".gGg.", "..s.."];
const SPR_PLANT_C = ["..g..", "..g..", "g.g.g", ".gGg.", "..s.."];

const SPR_BEETLE = [
  "..h..........h..",
  "..hh........hh..",
  "...bbbbbbbbbb...",
  "..bBBBBBBBBBBb..",
  ".bBBllBBBBllBBb.",
  ".bBBlBBBBBBBlBb.",
  ".bBBBBBBBBBBBBb.",
  ".bBBBBssssBBBBb.",
  "..bBBBBBBBBBBb..",
  "...bbBBBBBBbb...",
  "....l.l..l.l....",
  "...l..l..l..l...",
];
const PAL_BEETLE = { b: "#172a3a", B: "#5b86b0", l: "#d5ecfa", s: "#2c4660", h: "#f1e4b5" };
const PAL_BEETLE_L2 = { b: "#2a1a2e", B: "#8a5fa8", l: "#f0d9ff", s: "#4d2f63", h: "#ffe2a8" };
const PAL_BEETLE_FLASH = { b: "#fff2cc", B: "#ffffff", l: "#ffffff", s: "#ffd9a0", h: "#ffffff" };

const SPR_BURROWER = [
  "..c........c..",
  ".cc..pppp..cc.",
  "..c.pPPPPp.c..",
  "....pPllPp....",
  "...pPPPPPPp...",
  "...pPpPPpPp...",
  "....pPPPPp....",
  "...cc.pp.cc...",
  "..c...pp...c..",
];
const PAL_BURROWER = { p: "#6e3a4a", P: "#c9798c", l: "#ffe9b0", c: "#f1e4c0" };
const PAL_BURROWER_FLASH = { p: "#fff2cc", P: "#ffffff", l: "#ffffff", c: "#ffffff" };

const SPR_APHID = [
  "w.......w",
  ".ww...ww.",
  "..aAAAa..",
  ".aAAAAAa.",
  ".aAeAeAa.",
  "..aAAAa..",
  "...aaa...",
  "....a....",
];
const PAL_APHID = { w: "#d8f6ff", a: "#1f5a48", A: "#8ff0b5", e: "#16261f" };
const PAL_APHID_NIGHT = { w: "#cfe9ff", a: "#273c7a", A: "#9fd6ff", e: "#0a1220" };
const PAL_APHID_FLASH = { w: "#ffffff", a: "#fff2cc", A: "#ffffff", e: "#ffffff" };

const SPR_QUEEN_HEAD = [
  "..c....c.c....c...",
  ".ccc..ccccc..ccc..",
  "..qqqqqqqqqqqqqq..",
  ".qQQQQQQQQQQQQQQq.",
  "qQQQQQQQQQQQQQQQQq",
  "qQQQeeQQQQQQeeQQQq",
  "qQQQeeQQQQQQeeQQQq",
  "qQQQQQQQQQQQQQQQQq",
  "qQQQQppQQQQppQQQQq",
  ".qQQQQmmmmmmQQQQq.",
  "..qQQQQmmmmQQQQq..",
  "...qqQQQQQQQQqq...",
  "....qqqqqqqqqq....",
  "....q.q....q.q....",
  "....q.q....q.q....",
];
const PAL_QUEEN = {
  Q: "#efe0ff",
  q: "#4a3566",
  c: "#ffd166",
  e: "#ff4f8b",
  m: "#ff9a3c",
  p: "#ffb3c7",
  l: "#fff6ff",
};
const PAL_QUEEN_ENRAGED = {
  Q: "#ffd0dc",
  q: "#6e1d3e",
  c: "#fff0a0",
  e: "#fff05a",
  m: "#ff6b3c",
  p: "#ff8fae",
  l: "#ffffff",
};
const PAL_QUEEN_FLASH = {
  Q: "#ffffff",
  q: "#fff3c4",
  c: "#ffffff",
  e: "#ffffff",
  m: "#ffffff",
  p: "#ffffff",
  l: "#ffffff",
};

const SPR_QUEEN_BODY = [
  ".qqqqqqqqqq.",
  "qQQQQQQQQQQq",
  "qQppQQQQppQq",
  "qQQQQQQQQQQq",
  "qQQQQQQQQQQq",
  ".qQQQQQQQQq.",
  "..qqqqqqqq..",
];

const PAL_BRIAR = {
  Q: "#e6d4ff",
  q: "#3a2358",
  c: "#ff8fae",
  e: "#8ff0d0",
  m: "#ffb347",
  p: "#ffd166",
  l: "#f6eeff",
};
const PAL_BRIAR_ENRAGED = {
  Q: "#ffd4e8",
  q: "#5e1740",
  c: "#ffe27a",
  e: "#fff6a0",
  m: "#ff6b3c",
  p: "#ff9ecb",
  l: "#ffffff",
};

// Rustmandible, the Orchard Marshal (World 2 rival).
const SPR_RIVAL = [
  "..a............a..",
  ".aa............aa.",
  "..aa..........aa..",
  "...mm........mm...",
  "..mMMmmmmmmmmMMm..",
  ".mMMllMMMMMMllMMm.",
  ".mMMMlMMMMMMlMMMm.",
  ".mMMMMMMMMMMMMMMm.",
  ".mMMrrMMMMMMrrMMm.",
  ".mMMMMMssssMMMMMm.",
  "..mMMMMMMMMMMMMm..",
  "...mmMmmMMmmMmm...",
  "....l.l....l.l....",
  "...l..l....l..l...",
];
const PAL_RIVAL = {
  m: "#3a2418",
  M: "#b5562c",
  l: "#ffd166",
  r: "#fff0c2",
  s: "#9a3a1c",
  a: "#ffe0a8",
};
const PAL_RIVAL_FLASH = {
  m: "#fff2cc",
  M: "#ffffff",
  l: "#ffffff",
  r: "#ffffff",
  s: "#ffd9a0",
  a: "#ffffff",
};

// Gilded rematch palette for Rustmandible in World 4.
const PAL_RIVAL_GOLD = {
  m: "#3a2418",
  M: "#e0a82e",
  l: "#fff4c2",
  r: "#ffffff",
  s: "#c0561c",
  a: "#ffe9a6",
};
const PAL_RIVAL_GOLD_FLASH = {
  m: "#fff6dc",
  M: "#ffffff",
  l: "#ffffff",
  r: "#ffffff",
  s: "#ffe0a0",
  a: "#ffffff",
};

// Mirewing, the Sluice Warden (World 3 rival): a dragonfly-like marsh predator.
const SPR_MIREWING = [
  "....w........w....",
  "...ww........ww...",
  "..wwww......wwww..",
  "...wwww....wwww...",
  ".....mm....mm.....",
  "....mMMm..mMMm....",
  "...mMMMMmmMMMMm...",
  "..mMMllMMMMllMMm..",
  "..mMMMlMMMMlMMMm..",
  "...mMMMMMMMMMMm...",
  "....mMMrrrrMMm....",
  ".....mMMMMMMm.....",
  "......mm..mm......",
  ".....l..ll..l.....",
];
const PAL_MIREWING = {
  m: "#12343a",
  M: "#2f8a8a",
  l: "#d6fff4",
  r: "#ffd166",
  w: "#8fe7ff",
};
const PAL_MIREWING_FLASH = {
  m: "#fff6dc",
  M: "#ffffff",
  l: "#ffffff",
  r: "#ffffff",
  w: "#ffffff",
};

// World 3/4 chain palettes.
const PAL_HEAD_W3 = { o: "#1d5560", y: "#f2fff0", m: "#ffb86b", a: "#8ff0d0" };
const PAL_BODY_W3 = { o: "#0f3a40", g: "#3aa6a0", l: "#c4fff2", y: "#ffe38a" };
const PAL_HEAD_W4 = { o: "#4a1a30", y: "#ffe6d6", m: "#ff4f6d", a: "#ffb347" };
const PAL_BODY_W4 = { o: "#2a0c1c", g: "#a8325c", l: "#ffc2d6", y: "#ffd166" };

// World 3/4 bug palettes.
const PAL_BEETLE_W3 = { b: "#0f2e33", B: "#2f8a80", l: "#d6fff4", s: "#1a4a4c", h: "#ffe9a6" };
const PAL_BEETLE_W4 = { b: "#2a0c1c", B: "#a8325c", l: "#ffd0de", s: "#4a1830", h: "#ffd166" };
const PAL_APHID_W3 = { w: "#d6fff4", a: "#1f5a50", A: "#8ff0c0", e: "#0a2a26" };
const PAL_APHID_W4 = { w: "#ffe0ec", a: "#5a1838", A: "#ff7aa8", e: "#2a0818" };

// Lotus Tyrant (World 3 boss) and Gloamroot Sovereign (World 4 final boss).
const PAL_LOTUS = {
  Q: "#ffe6f4",
  q: "#7a2a5e",
  c: "#8ff0d0",
  e: "#ff5c9a",
  m: "#ffd166",
  p: "#ffb3d6",
  l: "#fff6ff",
};
const PAL_LOTUS_ENRAGED = {
  Q: "#ffd0e8",
  q: "#a01e5a",
  c: "#fff0a0",
  e: "#fff05a",
  m: "#ff7a3c",
  p: "#ff8fbe",
  l: "#ffffff",
};
const PAL_GLOAM = {
  Q: "#d8c6e8",
  q: "#210e2a",
  c: "#ffd166",
  e: "#ff4f6d",
  m: "#ff9a3c",
  p: "#a8325c",
  l: "#f6eeff",
};
const PAL_GLOAM_ENRAGED = {
  Q: "#ffd0da",
  q: "#3a0a1e",
  c: "#fff0a0",
  e: "#fff05a",
  m: "#ff6b3c",
  p: "#ff5c8a",
  l: "#ffffff",
};

const SPR_MUSHROOM = [
  "......rrrrrrrr......",
  "....rrRRRRRRRRrr....",
  "...rRRRWWWRRWWWRr...",
  "..rRRRRRRRRRRRRRRr..",
  ".rRRWWWWRRRRRRWWWRr.",
  ".rRRRRRRRRRRRRRRRRr.",
  "..rRRRRRRRRRRRRRRr..",
  "...rrRRRRRRRRRRrr...",
  ".....ssssssssss.....",
  "......sSSSSSSs......",
  "......sSSSSSSs......",
  "......ssssssss......",
  ".....ssssssssss.....",
  "....ssssssssssss....",
];
const MUSHROOM_PALS = [
  { r: "#6e2626", R: "#d9534f", W: "#fff0d0", s: "#e8d8b0", S: "#b8a078" },
  { r: "#3b2a5e", R: "#8a63c9", W: "#e8dcff", s: "#bda9d6", S: "#8d76ad" },
  { r: "#6b3d17", R: "#e08a3a", W: "#ffe7b0", s: "#d9c39a", S: "#a8895c" },
];
const MUSHROOM_FLASH = { r: "#fff2cc", R: "#ffffff", W: "#ffffff", s: "#ffe9c0", S: "#ffe0b0" };

const SPR_BLOOM = [
  "....p....",
  "...pPp...",
  "..pPyPp..",
  "..pPyPp..",
  "...pPp...",
  "....s....",
  "....S....",
  "....S....",
  "...sSs...",
  "..l.S.l..",
  "...lll...",
];
const PAL_BLOOM = {
  p: "#b45a1c",
  P: "#ffd166",
  y: "#fff6c2",
  s: "#3f8a4a",
  S: "#2f6b3a",
  l: "#7fdc8a",
};

// 5x7 pixel glyphs for the title logo, banners, and ending.
const GLYPHS = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01111", "10000", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  ",": ["00000", "00000", "00000", "00000", "00100", "00100", "01000"],
  "'": ["00100", "00100", "00000", "00000", "00000", "00000", "00000"],
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;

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
  if (typeof input.axisX === "function") {
    const v = input.axisX();
    if (v) return v < 0 ? -1 : 1;
  }
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & RIGHT ? 1 : 0) - (active & LEFT ? 1 : 0);
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const active = input.active ?? ((input.held || 0) | (input.pressed || 0));
  return (active & DOWN ? 1 : 0) - (active & UP ? 1 : 0);
}

function drawSprite(ctx, rows, palette, x, y, flip = false, scale = 1) {
  const s = scale;
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === "." || ch === " ") continue;
      const col = palette[ch];
      if (!col) continue;
      const cx = flip ? row.length - 1 - c : c;
      rect(ctx, x + cx * s, y + r * s, s, s, col);
    }
  }
}

function drawPixelTextRaw(ctx, str, startX, y, scale, color) {
  const step = 6 * scale;
  for (let i = 0; i < str.length; i++) {
    const glyph = GLYPHS[str[i]] || GLYPHS[" "];
    for (let r = 0; r < 7; r++) {
      const row = glyph[r];
      for (let c = 0; c < 5; c++) {
        if (row[c] === "1") rect(ctx, startX + i * step + c * scale, y + r * scale, scale, scale, color);
      }
    }
  }
}

function drawPixelText(ctx, str, x, y, scale, color, align = "left", shadow = null) {
  const s = String(str).toUpperCase();
  const total = s.length * 6 * scale - scale;
  const startX = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  if (shadow) drawPixelTextRaw(ctx, s, startX + scale, y + scale, scale, shadow);
  drawPixelTextRaw(ctx, s, startX, y, scale, color);
}

function drawMound(ctx, x, y) {
  rect(ctx, x - 6, y, 12, 4, "#4a3324");
  rect(ctx, x - 4, y - 2, 8, 2, "#6b4a32");
  rect(ctx, x - 2, y - 3, 4, 1, "#8a6444");
  rect(ctx, x + 2, y + 1, 2, 1, "#332216");
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let runSeed = seed;
  let titleRng;
  let rng;
  let titleSparks = [];
  let titleTime = 0;
  let animTime = 0;

  let state = "title";
  let level = 1;
  let levelPhase = "intro";
  let clearTier = "stage";
  let score = 0;
  let elapsed = 0;
  let message = "";
  let introTimer = 0;
  let clearTimer = 0;
  let clearBonusInfo = null;
  let clearFxCascade = 0;
  let clearFxTick = 0;
  let hitBeat = null;
  let cycle = 1;
  let tuning = cycleTuning(1);
  let restoredCheckpoint = null;
  let winCheckpoint = null;
  let titleMenuSel = "new";
  let progressState = emptyProgress();
  let selectedTierKey = "easy";

  let player = { x: W / 2, y: 196 };
  let seedlings = [];
  let bullets = [];
  let chains = [];
  let bugs = [];
  let hazards = [];
  let mushrooms = [];
  let blooms = [];
  let pickups = [];
  let particles = [];
  let floaters = [];
  let boss = null;
  let rival = null;

  let fireCooldown = 0;
  let dangerFlash = 0;
  let shieldFlash = 0;
  let nextChainId = 1;
  let bloomTimer = 0;
  let spawnPressureTimer = 0;
  let wardCooldown = 0;
  let wardTimer = 0;
  let wardUses = 0;
  let sunlanceCooldown = 0;
  let sunlanceTimer = 0;
  let sunlanceX = W / 2;
  let sunlanceUses = 0;
  let verbPromptTimer = 0;
  let active = { triple: 0, rapid: 0, shield: 0, honey: 0, double: 0 };

  const currentConfig = () => LEVELS[clamp(level, 1, LEVEL_COUNT) - 1];

  const pressureBase = (cfg) => {
    if (cfg && Number.isFinite(cfg.pressureInterval)) return cfg.pressureInterval;
    if (!cfg) return 0;
    if (cfg.id === "trellis") return 18;
    if (cfg.id === "court") return 14;
    if (cfg.id === "arbor") return 11;
    return 0;
  };
  const aliveSeedlings = () => {
    let n = 0;
    for (const s of seedlings) if (s.alive) n += 1;
    return n;
  };
  const totalSeedlings = () => seedlings.length || currentConfig().seedX.length;
  const slowFactor = () => (active.honey > 0 ? 0.52 : 1);
  const scoreMult = () => (active.double > 0 ? 2 : 1);
  const scaledHp = (base) => Math.max(1, Math.ceil(base * tuning.enemyHpMul));

  const setCycle = (value) => {
    cycle = normalizeCycle(value);
    tuning = cycleTuning(cycle);
  };

  const tierCycleForKey = (key) => {
    const norm = normalizeTierKey(key) || "easy";
    if (norm === "ascend") return ascendStartCycle(progressState);
    return standardTierCycle(norm) || 1;
  };

  const tierUnlocked = (key) => isTierUnlocked(key, progressState);

  const syncSelectedTierToCycle = () => {
    selectedTierKey = tierKeyForCycle(cycle);
  };

  const addScore = (amount) => {
    const gained = Math.max(0, Math.round(amount * scoreMult() * tuning.scoreMul));
    score = Math.max(0, Math.min(MAX_SCORE, score + gained));
    return gained;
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
    if (particles.length > 180) particles.splice(0, particles.length - 180);
  };

  const addFloater = (x, y, label, color) => {
    floaters.push({
      x: clamp(x, 42, W - 42),
      y: Math.max(HUD_H + 10, y),
      text: label,
      color: color || "#fff3a0",
      life: 1.15,
      maxLife: 1.15,
      vy: -22,
    });
    if (floaters.length > 12) floaters.shift();
  };

  const nearestAliveSeed = (x) => {
    let best = null;
    let bestD = Infinity;
    for (const s of seedlings) {
      if (!s.alive) continue;
      const d = Math.abs(s.x - x);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  };

  const makeSeedMask = () => {
    let mask = 0;
    for (let i = 0; i < seedlings.length; i++) {
      if (seedlings[i].alive) mask |= 1 << i;
    }
    return mask;
  };

  // -------------------------------------------------------------------------
  // Setup / level building
  // -------------------------------------------------------------------------

  const makeSeedlings = (cfg) =>
    cfg.seedX.map((sx, i) => ({
      x: sx,
      y: SEEDLING_Y,
      alive: true,
      eatFlash: 0,
      reviveFlash: 0,
      seedPhase: (i * 1.37 + level * 0.61) % 6.283,
    }));

  const makeChain = (x, y, count, dir, zigTimer, speed, opts = {}) => {
    const segs = [];
    for (let i = 0; i < count; i++) {
      const armored = !!(opts.armorEvery && i > 0 && i % opts.armorEvery === 0);
      const hp = scaledHp(armored ? 2 : 1);
      segs.push({
        x: x - dir * i * BODY_SPACING,
        y,
        hp,
        maxHp: hp,
        armored,
        flash: 0,
      });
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
      tint: opts.tint || "green",
    };
  };

  const makeBeetle = (x, y, cfg) => {
    const hp = scaledHp(3);
    return {
      kind: "beetle",
      x,
      y,
      hp,
      maxHp: hp,
      dir: rng.chance(0.5) ? 1 : -1,
      speed: 27 + rng.int(0, 4),
      wobble: rng.next() * 6.283,
      phase: rng.next() * 6.283,
      ground: false,
      feastTimer: 0,
      flash: 0,
      dead: false,
      tint:
        cfg.id === "mushroom"
          ? "l2"
          : cfg.world === 2
          ? "w2"
          : cfg.world === 3
          ? "w3"
          : cfg.world === 4
          ? "w4"
          : "l1",
    };
  };

  const makeBurrower = (x, y, cfg, dir = 1) => {
    const hp = scaledHp(2);
    return {
      kind: "burrower",
      x,
      y,
      hp,
      maxHp: hp,
      dir: dir || (rng.chance(0.5) ? 1 : -1),
      speed: 31 + rng.int(0, 4),
      state: "surface",
      stateTimer: (1.15 + rng.next() * 0.45) / tuning.pressureMul,
      burrowDur: 0.62,
      burrowFromX: x,
      burrowFromY: y,
      burrowToX: x,
      targetY: y,
      dustTimer: 0,
      phase: rng.next() * 6.283,
      ground: false,
      feastTimer: 0,
      flash: 0,
      dead: false,
    };
  };

  const makeAphid = (x, y, vxBase, cfg) => {
    const hp = scaledHp(1);
    return {
      kind: "aphid",
      x,
      y,
      hp,
      maxHp: hp,
      vx: vxBase || 0,
      vy: (38 + rng.int(0, 8)) * Math.min(1.6, tuning.pressureMul),
      speed: 46 + rng.int(0, 6),
      phase: rng.next() * 6.283,
      state: "air",
      ground: false,
      feastTimer: 0,
      flash: 0,
      dead: false,
      tint:
        cfg.id === "glasshouse" || cfg.id === "arbor" || cfg.id === "reed"
          ? "night"
          : cfg.world === 2
          ? "w2"
          : cfg.world === 3
          ? "w3"
          : cfg.world === 4
          ? "w4"
          : "day",
    };
  };

  const makeBoss = (cfg) => {
    const id = cfg ? cfg.id : "glasshouse";
    const isRival =
      id === "court" || id === "sluice" || id === "gallery";
    const isBriar = id === "arbor";
    const isLotus = id === "reed";
    const isGloam = id === "heartwood";
    let variant = "queen";
    if (id === "court") variant = "rival";
    else if (id === "sluice") variant = "mirewing";
    else if (id === "gallery") variant = "rivalGold";
    else if (isBriar) variant = "briar";
    else if (isLotus) variant = "lotus";
    else if (isGloam) variant = "gloam";
    let name = "GRUB QUEEN";
    if (variant === "rival" || variant === "rivalGold") name = "RUSTMANDIBLE";
    else if (variant === "mirewing") name = "MIREWING";
    else if (variant === "briar") name = "BRIAR MATRIARCH";
    else if (variant === "lotus") name = "LOTUS TYRANT";
    else if (variant === "gloam") name = "GLOAMROOT SOVEREIGN";
    const baseHp =
      variant === "rival"
        ? 20
        : variant === "mirewing"
        ? 20
        : variant === "rivalGold"
        ? 24
        : variant === "briar"
        ? 46
        : variant === "lotus"
        ? 42
        : variant === "gloam"
        ? 50
        : 36;
    const hp = scaledHp(baseHp);
    const b = {
      kind: isRival ? "rival" : "boss",
      variant,
      name,
      x: W / 2,
      y: isRival ? 78 : 64,
      dir: 1,
      hp,
      maxHp: hp,
      speed:
        variant === "mirewing"
          ? 40
          : variant === "rivalGold"
          ? 42
          : isRival
          ? 42
          : 34,
      wiggle: 0,
      attackTimer: (isRival ? 2.4 : 2.0) / tuning.pressureMul,
      pattern: 0,
      hitFlash: 0,
      dropStage: 0,
      phase: 1,
      maxPhase: isGloam ? 3 : isLotus ? 2 : 1,
      enraged: false,
      dead: false,
      segs: [],
      homeY: isRival ? 78 : 64,
    };
    const segCount = isRival ? 0 : 5;
    for (let i = 0; i < segCount; i++) {
      b.segs.push({ x: b.x - 10 - i * 10, y: b.y });
    }
    return b;
  };

  const spawnBloom = (spot) => {
    blooms.push({
      x: clamp(spot.x, 20, W - 20),
      y: clamp(spot.y, HUD_H + 26, TRAY_Y - 42),
      phase: rng.next() * 6.283,
      age: 0,
      dead: false,
    });
  };

  const startLevel = (n, restoreMask = null) => {
    level = clamp(n, 1, LEVEL_COUNT);
    const cfg = currentConfig();
    seedlings = makeSeedlings(cfg);
    if (restoreMask !== null && restoreMask !== undefined) {
      let any = false;
      for (let i = 0; i < seedlings.length; i++) {
        seedlings[i].alive = (restoreMask & (1 << i)) !== 0;
        if (seedlings[i].alive) any = true;
      }
      if (!any) for (const s of seedlings) s.alive = true;
    }
    const seedBase = Number.isFinite(Number(runSeed)) ? Number(runSeed) >>> 0 : 1;
    const stageSeed =
      mix32(seedBase ^ Math.imul(cfg.world, 0x9e3779b9) ^ Math.imul(level, 0x85ebca6b)) || 1;
    rng = createRng(mixCycleSeed(stageSeed, cycle));
    player = { x: W / 2, y: 196 };
    bullets = [];
    chains = [];
    bugs = [];
    hazards = [];
    mushrooms = [];
    blooms = [];
    pickups = [];
    particles = [];
    floaters = [];
    boss = null;
    rival = null;
    fireCooldown = 0;
    dangerFlash = 0;
    shieldFlash = 0;
    nextChainId = 1;
    active = { triple: 0, rapid: 0, shield: 0, honey: 0, double: 0 };
    wardCooldown = 0;
    wardTimer = 0;
    sunlanceCooldown = 0;
    sunlanceTimer = 0;
    sunlanceX = W / 2;
    verbPromptTimer =
      cfg.id === "trellis"
        ? WARD_TUTORIAL_TIME
        : cfg.id === "terrace"
        ? SUNLANCE_TUTORIAL_TIME
        : 0;
    levelPhase = "intro";
    introTimer = 1.65;
    clearTimer = 0;
    clearBonusInfo = null;
    clearFxCascade = 0;
    hitBeat = null;
    message = `${cfg.name}: ${cfg.introStory}`;

    // Initial blooms.
    for (let i = 0; i < cfg.startBlooms && i < cfg.bloomSpots.length; i++) {
      spawnBloom(cfg.bloomSpots[i]);
    }
    bloomTimer = cfg.bloomInterval;

    if (cfg.id === "sprout") {
      // Classic opening: two segmented crawlers with simple zigzags.
      chains.push(makeChain(88, 46, 7, 1, 0.46 + rng.next() * 0.1, 44 + rng.int(0, 4)));
      chains.push(makeChain(246, 64, 5, -1, 0.62 + rng.next() * 0.12, 42 + rng.int(0, 4)));
    } else if (cfg.id === "mushroom") {
      // Faster crawlers with shielded joints, plus burrowers and an armored beetle.
      chains.push(makeChain(82, 42, 6, 1, 0.42 + rng.next() * 0.08, 53 + rng.int(0, 4), { armorEvery: 2, tint: "l2" }));
      chains.push(makeChain(244, 58, 5, -1, 0.55 + rng.next() * 0.1, 50 + rng.int(0, 4), { armorEvery: 3, tint: "l2" }));
      bugs.push(makeBeetle(176, 48, cfg));
      bugs.push(makeBurrower(96, 76, cfg, 1));
      bugs.push(makeBurrower(264, 88, cfg, -1));
      // Toadstool screens that absorb seed pellets (shoot or route around them).
      for (const [mx, my, variant] of [[74, 112, 0], [244, 100, 1], [160, 84, 2]]) {
        const hp = scaledHp(2);
        mushrooms.push({ x: mx, y: my, hp, maxHp: hp, r: 11, variant, hitFlash: 0, dead: false });
      }
    } else if (cfg.id === "glasshouse") {
      // Midnight Glasshouse: the Grub Queen and her brood.
      boss = makeBoss(cfg);
      bugs.push(makeAphid(44, 44, 16, cfg));
      bugs.push(makeAphid(276, 44, -16, cfg));
    } else if (cfg.id === "trellis") {
      // World 2 safe intro: one slow crawler and a dawdling beetle to test B on.
      chains.push(makeChain(104, 58, 5, 1, 0.86 + rng.next() * 0.1, 28 + rng.int(0, 2), { tint: "w2" }));
      bugs.push(makeBeetle(184, 96, cfg));
    } else if (cfg.id === "court") {
      // World 2 rival encounter: Rustmandible and the orchard guard.
      boss = makeBoss(cfg);
      chains.push(makeChain(76, 46, 5, 1, 0.5 + rng.next() * 0.08, 46 + rng.int(0, 4), { armorEvery: 3, tint: "w2" }));
      chains.push(makeChain(250, 62, 5, -1, 0.58 + rng.next() * 0.1, 44 + rng.int(0, 4), { armorEvery: 3, tint: "w2" }));
      bugs.push(makeBurrower(104, 92, cfg, 1));
      bugs.push(makeBurrower(220, 96, cfg, -1));
      for (const [mx, my, variant] of [[70, 128, 2], [250, 124, 0]]) {
        const hp = scaledHp(2);
        mushrooms.push({ x: mx, y: my, hp, maxHp: hp, r: 11, variant, hitFlash: 0, dead: false });
      }
    } else if (cfg.id === "arbor") {
      // World 2 climax: the Briar Matriarch in the Sunken Arbor.
      boss = makeBoss(cfg);
      chains.push(makeChain(64, 40, 5, 1, 0.44 + rng.next() * 0.08, 50 + rng.int(0, 4), { armorEvery: 2, tint: "l2" }));
      chains.push(makeChain(256, 56, 5, -1, 0.5 + rng.next() * 0.1, 48 + rng.int(0, 4), { armorEvery: 2, tint: "l2" }));
      bugs.push(makeAphid(40, 46, 18, cfg));
      bugs.push(makeAphid(280, 46, -18, cfg));
      const hp = scaledHp(3);
      mushrooms.push({ x: 160, y: 104, hp, maxHp: hp, r: 11, variant: 1, hitFlash: 0, dead: false });
    } else if (cfg.id === "terrace") {
      // World 3 safe intro: slow marsh crawlers and a sleepy beetle for X practice.
      chains.push(makeChain(92, 50, 5, 1, 0.82 + rng.next() * 0.1, 29 + rng.int(0, 2), { tint: "w3" }));
      chains.push(makeChain(238, 64, 4, -1, 0.9 + rng.next() * 0.1, 27 + rng.int(0, 2), { tint: "w3" }));
      bugs.push(makeBeetle(174, 94, cfg));
    } else if (cfg.id === "sluice") {
      // World 3 rival: Mirewing, the Sluice Warden, and the lotus guard.
      boss = makeBoss(cfg);
      chains.push(makeChain(76, 46, 4, 1, 0.56 + rng.next() * 0.08, 44 + rng.int(0, 4), { armorEvery: 3, tint: "w3" }));
      chains.push(makeChain(250, 62, 4, -1, 0.62 + rng.next() * 0.1, 42 + rng.int(0, 4), { armorEvery: 3, tint: "w3" }));
      bugs.push(makeBurrower(104, 94, cfg, 1));
    } else if (cfg.id === "reed") {
      // World 3 climax: the Lotus Tyrant on the drowned reed crown.
      boss = makeBoss(cfg);
      chains.push(makeChain(62, 42, 4, 1, 0.5 + rng.next() * 0.08, 46 + rng.int(0, 4), { armorEvery: 2, tint: "w3" }));
      chains.push(makeChain(258, 58, 4, -1, 0.55 + rng.next() * 0.1, 44 + rng.int(0, 4), { armorEvery: 2, tint: "w3" }));
      bugs.push(makeAphid(40, 46, 18, cfg));
      bugs.push(makeAphid(280, 46, -18, cfg));
      const hp = scaledHp(3);
      mushrooms.push({ x: 160, y: 104, hp, maxHp: hp, r: 11, variant: 1, hitFlash: 0, dead: false });
    } else if (cfg.id === "gatehouse") {
      // World 4-1 gauntlet: thorn-gate guards in a dense formation.
      chains.push(makeChain(70, 42, 5, 1, 0.46 + rng.next() * 0.08, 48 + rng.int(0, 4), { armorEvery: 2, tint: "w4" }));
      chains.push(makeChain(252, 56, 4, -1, 0.52 + rng.next() * 0.1, 46 + rng.int(0, 4), { armorEvery: 3, tint: "w4" }));
      chains.push(makeChain(160, 72, 4, 1, 0.6 + rng.next() * 0.08, 40 + rng.int(0, 4), { armorEvery: 3, tint: "w4" }));
      bugs.push(makeBeetle(84, 90, cfg));
      bugs.push(makeBeetle(236, 88, cfg));
      bugs.push(makeBurrower(132, 96, cfg, 1));
      bugs.push(makeBurrower(196, 98, cfg, -1));
    } else if (cfg.id === "gallery") {
      // World 4-2 rematch: gilded Rustmandible in the thorn gallery.
      boss = makeBoss(cfg);
      chains.push(makeChain(72, 44, 4, 1, 0.5 + rng.next() * 0.08, 46 + rng.int(0, 4), { armorEvery: 2, tint: "w4" }));
      chains.push(makeChain(250, 62, 4, -1, 0.56 + rng.next() * 0.1, 44 + rng.int(0, 4), { armorEvery: 2, tint: "w4" }));
      bugs.push(makeBurrower(116, 94, cfg, 1));
    } else {
      // World 4-3 final: the multi-phase Gloamroot Sovereign.
      boss = makeBoss(cfg);
      chains.push(makeChain(60, 42, 4, 1, 0.48 + rng.next() * 0.08, 46 + rng.int(0, 4), { armorEvery: 2, tint: "w4" }));
      chains.push(makeChain(260, 56, 4, -1, 0.54 + rng.next() * 0.1, 44 + rng.int(0, 4), { armorEvery: 2, tint: "w4" }));
    }
    spawnPressureTimer = pressureBase(cfg) / tuning.pressureMul;
  };

  const resetTitleState = (seedValue) => {
    const numericSeed = Number(seedValue);
    runSeed = seedValue === undefined || !Number.isFinite(numericSeed) ? 1 : numericSeed;
    titleRng = createRng(String(runSeed) + ":title");
    titleTime = 0;
    titleSparks = [];
    for (let i = 0; i < 18; i++) {
      titleSparks.push({
        x: titleRng.int(0, W),
        y: titleRng.int(28, 160),
        phase: titleRng.next() * 6.283,
        speed: 0.45 + titleRng.next() * 1.3,
        color: titleRng.pick(["#ffe9a6", "#9fe3aa", "#8fe7ff", "#ffd166"]),
      });
    }
    state = "title";
    level = 1;
    levelPhase = "intro";
    clearTier = "stage";
    score = 0;
    elapsed = 0;
    message = "";
    animTime = 0;
    introTimer = 0;
    clearTimer = 0;
    clearBonusInfo = null;
    clearFxCascade = 0;
    hitBeat = null;
    winCheckpoint = null;
    player = { x: W / 2, y: 196 };
    seedlings = makeSeedlings(LEVELS[0]);
    bullets = [];
    chains = [];
    bugs = [];
    hazards = [];
    mushrooms = [];
    blooms = [];
    pickups = [];
    particles = [];
    floaters = [];
    boss = null;
    rival = null;
    fireCooldown = 0;
    dangerFlash = 0;
    shieldFlash = 0;
    nextChainId = 1;
    bloomTimer = 0;
    spawnPressureTimer = 0;
    wardCooldown = 0;
    wardTimer = 0;
    wardUses = 0;
    sunlanceCooldown = 0;
    sunlanceTimer = 0;
    sunlanceX = W / 2;
    sunlanceUses = 0;
    verbPromptTimer = 0;
    active = { triple: 0, rapid: 0, shield: 0, honey: 0, double: 0 };
    rng = createRng(runSeed);
  };

  const validateCheckpoint = (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > LEVEL_COUNT) return null;
    const def = LEVELS[levelN - 1];
    if (!def) return null;
    const worldN = Number(raw.world);
    const stageN = Number(raw.stage);
    if (!Number.isInteger(worldN) || worldN < 1 || worldN > 4) return null;
    if (!Number.isInteger(stageN) || stageN < 1 || stageN > 3) return null;
    if (worldN !== def.world || stageN !== def.stage) return null;
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > MAX_SCORE) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > MAX_SEEDLINGS) return null;
    const cycleN = normalizeCycle(raw.cycle);
    const seedList = def.seedX.length;
    let maskN = Number(raw.seedMask);
    if (!Number.isInteger(maskN) || maskN < 0 || maskN >= 1 << seedList) {
      maskN = (1 << Math.min(livesN, seedList)) - 1;
    }
    if (maskN === 0) maskN = (1 << seedList) - 1;
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: def.world,
      stage: def.stage,
      score: Math.floor(scoreN),
      lives: Math.max(1, Math.min(seedList, livesN)),
      cycle: cycleN,
      seedMask: maskN,
    };
  };

  const applyCheckpoint = (cp) => {
    setCycle(cp.cycle);
    runSeed = cp.seed;
    resetTitleState(cp.seed);
    score = cp.score;
    state = "playing";
    restoredCheckpoint = null;
    titleMenuSel = "new";
    syncSelectedTierToCycle();
    startLevel(cp.level, cp.seedMask);
  };

  const startRun = () => {
    if (restoredCheckpoint && titleMenuSel === "continue") {
      applyCheckpoint(restoredCheckpoint);
      return true;
    }
    const tierKey = normalizeTierKey(selectedTierKey) || "easy";
    if (!tierUnlocked(tierKey)) return false;
    const startCycle = tierCycleForKey(tierKey);
    restoredCheckpoint = null;
    titleMenuSel = "new";
    resetTitleState(runSeed);
    setCycle(startCycle);
    selectedTierKey = tierKey;
    state = "playing";
    score = 0;
    elapsed = 0;
    message = "";
    animTime = 0;
    level = 1;
    startLevel(1);
    return true;
  };

  const reset = (seedValue = 1, options = {}) => {
    const opts = options || {};
    progressState = normalizeProgress(opts.progress);
    resetTitleState(seedValue);
    restoredCheckpoint = validateCheckpoint(opts.checkpoint);
    winCheckpoint = null;
    setCycle(restoredCheckpoint ? restoredCheckpoint.cycle : 1);
    selectedTierKey = restoredCheckpoint
      ? tierKeyForCycle(restoredCheckpoint.cycle)
      : "easy";
    if (TIER_KEYS.indexOf(selectedTierKey) < 0) selectedTierKey = "easy";
    if (restoredCheckpoint) {
      level = restoredCheckpoint.level;
      titleMenuSel = "continue";
    } else {
      level = 1;
      titleMenuSel = "new";
      setCycle(tierCycleForKey(selectedTierKey));
    }
    if (opts.skipTitle === true) {
      if (restoredCheckpoint) {
        titleMenuSel = "continue";
        startRun();
      } else {
        titleMenuSel = "new";
        startRun();
      }
    }
  };

  // -------------------------------------------------------------------------
  // Pickups & bonuses
  // -------------------------------------------------------------------------

  const choosePickupType = () => {
    const hasDead = seedlings.some((s) => !s.alive);
    const pool = PICKUP_DEFS.filter((p) => p.type !== "repair" || hasDead);
    return rng.pick(pool).type;
  };

  const spawnPickup = (x, y, forcedType = null) => {
    const type = forcedType || choosePickupType();
    if (pickups.length >= 6) pickups.shift();
    const p = {
      x: clamp(x, 16, W - 16),
      y: clamp(y, HUD_H + 8, TRAY_Y - 12),
      vy: 28 + rng.int(0, 8),
      type,
      phase: rng.next() * 6.283,
      age: 0,
      dead: false,
    };
    pickups.push(p);
    return p;
  };

  const applyPickup = (p) => {
    const def = PICKUP_MAP[p.type];
    if (!def) return;
    p.dead = true;
    addScore(50);
    const dur = def.dur * tuning.bonusMul;
    let label = `${def.name}!`;
    if (p.type === "triple") active.triple = Math.max(active.triple, dur);
    else if (p.type === "rapid") active.rapid = Math.max(active.rapid, dur);
    else if (p.type === "shield") {
      active.shield = Math.max(active.shield, dur);
      shieldFlash = 0.6;
    } else if (p.type === "honey") active.honey = Math.max(active.honey, dur);
    else if (p.type === "double") active.double = Math.max(active.double, dur);
    else if (p.type === "repair") {
      const deadSeed = seedlings.find((s) => !s.alive);
      if (deadSeed) {
        deadSeed.alive = true;
        deadSeed.eatFlash = 0;
        deadSeed.reviveFlash = 0.9;
        spawnBurst(deadSeed.x, deadSeed.y - 16, ["#9cf06b", "#fff3a0", "#6ee7b7"], 14, 80);
        label = "SEEDLING REPAIRED!";
      } else {
        addScore(400);
        label = "GARDEN BONUS +400!";
      }
    }
    spawnBurst(p.x, p.y, [def.color, "#fff6c2", "#ffffff"], 12, 70);
    addFloater(p.x, p.y - 8, label, def.color);
  };

  // -------------------------------------------------------------------------
  // Spawning & damage helpers
  // -------------------------------------------------------------------------

  const dropFromPest = (x, y, chance) => {
    const boosted = Math.min(0.85, chance * tuning.bonusMul);
    if (rng.chance(boosted)) spawnPickup(x, y);
  };

  const killBug = (bug, opts = {}) => {
    if (!bug || bug.dead) return;
    bug.dead = true;
    if (!opts.silent) {
      let pts = 25;
      if (bug.kind === "beetle") pts = 60;
      else if (bug.kind === "burrower") pts = 45;
      addScore(pts);
      const colors =
        bug.kind === "beetle"
          ? ["#5b86b0", "#d5ecfa", "#f1e4b5"]
          : bug.kind === "burrower"
          ? ["#c9798c", "#ffe9b0", "#6e3a4a"]
          : ["#8ff0b5", "#d8f6ff", "#1f5a48"];
      spawnBurst(bug.x, bug.y, colors, bug.kind === "aphid" ? 7 : 12, 70);
      if (bug.kind !== "aphid") addFloater(bug.x, bug.y - 8, `+${pts}`, "#fff3a0");
      dropFromPest(bug.x, bug.y, bug.kind === "aphid" ? 0.08 : 0.35);
    }
  };

  const damageBug = (bug, dmg, hitX, hitY) => {
    if (!bug || bug.dead) return;
    const n = Math.max(1, Math.round(dmg));
    if (bug.hp > n) {
      bug.hp -= n;
      bug.flash = 0.13;
      addScore(5);
      spawnBurst(hitX, hitY, ["#fff3a0", "#ffd166", "#ffffff"], 5, 60);
    } else {
      killBug(bug);
    }
  };

  const hitBugDamage = (bug, hitX, hitY) => {
    damageBug(bug, 1, hitX, hitY);
  };

  const hitMushroom = (m, hitX, hitY) => {
    if (!m || m.dead) return;
    m.hp -= 1;
    m.hitFlash = 0.14;
    const pal = MUSHROOM_PALS[m.variant % MUSHROOM_PALS.length];
    if (m.hp <= 0) {
      m.dead = true;
      addScore(20);
      spawnBurst(m.x, m.y, [pal.R, pal.W, pal.s, "#8a6a48"], 14, 70);
      addFloater(m.x, m.y - 8, "+20", "#ffe9a6");
      if (rng.chance(Math.min(0.8, 0.28 * tuning.bonusMul))) spawnPickup(m.x, m.y);
    } else {
      addScore(5);
      spawnBurst(hitX, hitY, [pal.W, pal.R, "#fff3a0"], 4, 45);
    }
  };

  const hitBloom = (bl) => {
    if (!bl || bl.dead) return;
    bl.dead = true;
    addScore(10);
    spawnBurst(bl.x, bl.y, ["#ffd166", "#fff6c2", "#b45a1c", "#7fdc8a"], 10, 60);
    const p = spawnPickup(bl.x, bl.y);
    addFloater(bl.x, bl.y - 10, "BLOOM!", "#ffe9a6");
    return p;
  };

  const destroyJoint = (chain, index) => {
    if (!chain || chain.dead || index < 0 || index >= chain.segs.length) return;
    const seg = chain.segs[index];
    chain.segs.splice(index, 1);
    addScore(seg.armored ? 15 : 10);
    const colors = seg.armored
      ? ["#6f8ba1", "#d3e6f2", "#ffd166"]
      : chain.tint === "l2"
      ? ["#9a63d6", "#e2c6ff", "#ffc15a"]
      : chain.tint === "w2"
      ? ["#ffb347", "#ffe0a8", "#9a5a2c"]
      : chain.tint === "w3"
      ? ["#3aa6a0", "#c4fff2", "#ffe38a"]
      : chain.tint === "w4"
      ? ["#a8325c", "#ffc2d6", "#ffd166"]
      : ["#c6f27c", "#7fdc4a", "#b56cff"];
    spawnBurst(seg.x, seg.y, colors, seg.armored ? 8 : 5, 50);
    const cfg = currentConfig();
    dropFromPest(seg.x, seg.y, cfg.dropChance);

    if (chain.segs.length === 0) {
      chain.dead = true;
      addScore(20);
      return;
    }

    if (index === 0) {
      // Head shot: next segment becomes the new head.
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
        tint: chain.tint,
      });
    }
  };

  const damageChainSeg = (chain, index, dmg, hitX, hitY) => {
    const seg = chain.segs[index];
    if (!seg) return;
    const n = Math.max(1, Math.round(dmg));
    if (seg.hp > n) {
      seg.hp -= n;
      seg.flash = 0.14;
      addScore(3);
      spawnBurst(hitX, hitY, ["#d3e6f2", "#ffd166", "#ffffff"], 5, 55);
      return;
    }
    destroyJoint(chain, index);
  };

  const hitChainSeg = (chain, index, hitX, hitY) => {
    damageChainSeg(chain, index, 1, hitX, hitY);
  };

  const startCropHitBeat = ({ final, cause, x, y }) => {
    const cfg = currentConfig();
    const remaining = aliveSeedlings();
    hitBeat = {
      final: !!final,
      timer: final ? DEFEAT_BEAT_TIME : CROP_HIT_TIME,
      dur: final ? DEFEAT_BEAT_TIME : CROP_HIT_TIME,
      flash: final ? 0.3 : 0.22,
      x: clamp(x, 20, W - 20),
      y: clamp(y, HUD_H + 20, TRAY_Y - 10),
      cause: String(cause || "GLOOMBUG BROOD").toUpperCase(),
      lives: remaining,
      stageName: cfg.name,
    };
    levelPhase = final ? "defeat" : "hit";
    if (final) {
      message = `${cfg.name} overrun — ${hitBeat.cause}. Fern will replant at dawn.`;
    } else {
      message = `${hitBeat.cause} ate a seedling! ${remaining} seedling${remaining === 1 ? "" : "s"} left.`;
    }
  };

  const causeName = (source) => {
    if (!source) return "GLOOMBUG BROOD";
    if (source.kind === "beetle") return "ARMORED BEETLE";
    if (source.kind === "burrower") return "BURROWER";
    if (source.kind === "aphid") return "SAP APHID";
    if (source.kind === "hazard" || source.kind === "sap") return "FALLING SAP";
    if (source.kind === "rival") return (source.name || "RIVAL") + "'S GUARD";
    if (source.kind === "boss") return (source.name || "BROOD") + "'S BROOD";
    if (source.segs) {
      if (source.tint === "w2") return "EMBER CRAWLER";
      if (source.tint === "w3") return "MARSH CRAWLER";
      if (source.tint === "w4") return "BRIAR CRAWLER";
      return "GLOOMBUG CRAWLER";
    }
    return "GLOOMBUG BROOD";
  };

  const eatSeedling = (source, seed) => {
    if (!seed || !seed.alive) return;
    if (levelPhase !== "play") return;
    seed.alive = false;
    seed.eatFlash = 0.7;
    dangerFlash = 0.5;
    addFloater(seed.x, seed.y - 30, "SEEDLING LOST!", "#ff8a6b");
    spawnBurst(seed.x, seed.y - 20, ["#9ee36b", "#5fd35f", "#f4e6a8", "#7a5a36"], 14, 75);
    spawnBurst(seed.x, seed.y - 14, ["#ffd166", "#ff8a6b", "#ffffff"], 8, 45);
    for (const other of chains) {
      if (other !== source && other.segs.length && !other.ground) {
        other.zigTimer = Math.min(other.zigTimer, 0.16);
      }
    }
    if (source && typeof source.feastTimer === "number") source.feastTimer = FEAST_PAUSE;
    const remaining = aliveSeedlings();
    startCropHitBeat({
      final: remaining === 0,
      cause: causeName(source),
      x: seed.x,
      y: seed.y - 18,
    });
  };

  const updateCropHitBeat = (dt) => {
    const b = hitBeat;
    if (!b) return;
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
    b.timer -= dt;
    if (b.final && b.timer > 0.15) {
      // Smolder / embers during the defeat beat.
      if (rng.chance(0.12)) {
        spawnBurst(
          clamp(b.x + rng.int(-20, 20), 10, W - 10),
          clamp(b.y + rng.int(-10, 14), HUD_H + 12, TRAY_Y - 8),
          ["#ff8a6b", "#ffd166", "#7a5a36"],
          2,
          34,
        );
      }
    }
    if (b.timer > 0) return;
    b.timer = 0;
    if (b.final) {
      hitBeat = null;
      levelPhase = "over";
      state = "over";
      message = `${currentConfig().name} overrun — ${b.cause}. Fern will replant at dawn.`;
      return;
    }
    hitBeat = null;
    levelPhase = "play";
    const cfg = currentConfig();
    message = `${cfg.name}: hold the bed — ${aliveSeedlings()} seedling${aliveSeedlings() === 1 ? "" : "s"} left!`;
  };

  const triggerWard = () => {
    const cfg = currentConfig();
    if (cfg.world < 2 || levelPhase !== "play" || state !== "playing") return false;
    if (wardCooldown > 0) return false;
    wardCooldown = WARD_COOLDOWN;
    wardTimer = WARD_VISUAL;
    wardUses += 1;
    let hits = 0;
    const wx = player.x;
    const wy = player.y - 4;
    spawnBurst(wx, wy, ["#8ff0c4", "#6ee7b7", "#ffd166", "#ffffff"], 18, 95);
    // Damage nearby chains (from tail to head so indices stay valid).
    for (const chain of chains) {
      if (chain.dead) continue;
      for (let i = chain.segs.length - 1; i >= 0; i--) {
        const seg = chain.segs[i];
        if (!seg) continue;
        if (Math.hypot(seg.x - wx, seg.y - wy) <= WARD_RADIUS) {
          hits += 1;
          damageChainSeg(chain, i, WARD_DAMAGE, seg.x, seg.y);
          if (chain.dead) break;
        }
      }
    }
    for (const bug of bugs) {
      if (bug.dead) continue;
      if (bug.kind === "burrower" && bug.state === "burrow") continue;
      if (Math.hypot(bug.x - wx, bug.y - wy) <= WARD_RADIUS) {
        hits += 1;
        damageBug(bug, WARD_DAMAGE, bug.x, bug.y);
      }
    }
    for (const h of hazards) {
      if (h.dead) continue;
      if (Math.hypot(h.x - wx, h.y - wy) <= WARD_RADIUS) {
        hits += 1;
        popHazard(h, false);
      }
    }
    if (boss && !boss.dead) {
      if (Math.hypot(boss.x - wx, boss.y - wy) <= WARD_RADIUS + 10) {
        hits += 1;
        hitBoss(WARD_DAMAGE, boss.x, boss.y + 6);
      } else {
        for (const seg of boss.segs) {
          if (seg && Math.hypot(seg.x - wx, seg.y - wy) <= WARD_RADIUS) {
            hits += 1;
            hitBoss(WARD_DAMAGE, seg.x, seg.y);
            break;
          }
        }
      }
    }
    for (const m of mushrooms) {
      if (m.dead) continue;
      if (Math.hypot(m.x - wx, m.y - wy) <= WARD_RADIUS) {
        hitMushroom(m, m.x, m.y);
      }
    }
    addFloater(wx, wy - 14, hits > 0 ? `BRAMBLE WARD! x${hits}` : "BRAMBLE WARD!", "#8ff0c4");
    message = `${cfg.name}: Bramble Ward bursts around Fern!`;
    return true;
  };

  const triggerSunlance = () => {
    const cfg = currentConfig();
    if (cfg.world < 3 || levelPhase !== "play" || state !== "playing") return false;
    if (sunlanceCooldown > 0) return false;
    sunlanceCooldown = SUNLANCE_COOLDOWN;
    sunlanceTimer = SUNLANCE_VISUAL;
    sunlanceX = player.x;
    sunlanceUses += 1;
    const px = player.x;
    const py = player.y - 8;
    let hits = 0;
    spawnBurst(px, py, ["#fff3a0", "#ffe27a", "#ffb347", "#ffffff"], 16, 90);
    // Piercing sun-beam up Fern's column.
    for (const h of hazards) {
      if (h.dead) continue;
      if (Math.abs(h.x - px) <= SUNLANCE_HALF_W) {
        popHazard(h, false);
        hits += 1;
      }
    }
    for (const bug of bugs) {
      if (bug.dead) continue;
      if (bug.kind === "burrower" && bug.state === "burrow") continue;
      if (Math.abs(bug.x - px) <= SUNLANCE_HALF_W) {
        damageBug(bug, SUNLANCE_DAMAGE, bug.x, bug.y);
        hits += 1;
      }
    }
    const chainList = chains.slice();
    for (const chain of chainList) {
      if (chain.dead) continue;
      for (let i = chain.segs.length - 1; i >= 0; i--) {
        const seg = chain.segs[i];
        if (!seg) continue;
        if (Math.abs(seg.x - px) <= SUNLANCE_HALF_W) {
          damageChainSeg(chain, i, SUNLANCE_DAMAGE, seg.x, seg.y);
          hits += 1;
          if (chain.dead) break;
        }
      }
    }
    const mushroomList = mushrooms.slice();
    for (const m of mushroomList) {
      if (m.dead) continue;
      if (Math.abs(m.x - px) <= SUNLANCE_HALF_W + 4) {
        hitMushroom(m, m.x, m.y);
        hits += 1;
      }
    }
    if (boss && !boss.dead) {
      let inBeam = Math.abs(boss.x - px) <= SUNLANCE_HALF_W + 8;
      if (!inBeam) {
        for (const seg of boss.segs) {
          if (seg && Math.abs(seg.x - px) <= SUNLANCE_HALF_W) {
            inBeam = true;
            break;
          }
        }
      }
      if (inBeam) {
        hitBoss(SUNLANCE_DAMAGE, boss.x, boss.y + 6);
        hits += 1;
      }
    }
    addFloater(px, py - 14, hits > 0 ? `SUNLANCE! x${hits}` : "SUNLANCE!", "#ffe27a");
    message = `${cfg.name}: Sunlance pierces the lane!`;
    return true;
  };

  const repelWithShield = (x, y, label) => {
    shieldFlash = 0.35;
    addScore(10);
    spawnBurst(x, y, ["#6ee7b7", "#b8ffe0", "#9cf06b", "#fff3a0"], 10, 75);
    if (label) addFloater(x, y - 8, label, "#8ff5c8");
  };

  const attemptEatChain = (chain, seed) => {
    if (active.shield > 0) {
      repelWithShield(seed.x, seed.y - 18, "SHIELD!");
      chain.feastTimer = 0.9;
      destroyJoint(chain, 0);
      return;
    }
    eatSeedling(chain, seed);
  };

  const attemptEatBug = (bug, seed) => {
    if (active.shield > 0) {
      repelWithShield(seed.x, seed.y - 18, "SHIELD!");
      killBug(bug);
      return;
    }
    eatSeedling(bug, seed);
  };

  // -------------------------------------------------------------------------
  // Enemy updates
  // -------------------------------------------------------------------------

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

  const updateChain = (chain, dtE, dtReal) => {
    if (chain.dead || levelPhase !== "play") return;
    for (const s of chain.segs) if (s.flash > 0) s.flash = Math.max(0, s.flash - dtReal);
    const head = chain.segs[0];
    if (!head) {
      chain.dead = true;
      return;
    }
    chain.wiggle += dtE * 8;

    if (chain.ground) {
      const target = nearestAliveSeed(head.x);
      if (!target) {
        chain.dead = true;
        return;
      }
      const dirTo = Math.sign(target.x - head.x) || chain.dir;
      chain.dir = dirTo;
      head.y = GROUND_Y;
      if (chain.feastTimer > 0) {
        chain.feastTimer -= dtE;
      } else {
        head.x += dirTo * GROUND_SPEED * dtE;
        if (Math.abs(target.x - head.x) < 10) {
          head.x = target.x;
          attemptEatChain(chain, target);
          if (chain.dead) return;
        }
      }
    } else if (chain.dropping) {
      chain.dropTime += dtE;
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
      chain.zigTimer -= dtE;
      head.x += chain.dir * chain.speed * dtE;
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

  const updateGroundBug = (bug, dtE, speed) => {
    if (levelPhase !== "play") return;
    const target = nearestAliveSeed(bug.x);
    if (!target) {
      bug.dead = true;
      return;
    }
    const dirTo = Math.sign(target.x - bug.x) || bug.dir;
    bug.dir = dirTo;
    if (bug.feastTimer > 0) {
      bug.feastTimer -= dtE;
      return;
    }
    bug.x += dirTo * speed * dtE;
    if (Math.abs(target.x - bug.x) < 9) {
      bug.x = target.x;
      attemptEatBug(bug, target);
    }
  };

  const updateBug = (bug, dtE, dtReal) => {
    if (bug.dead || levelPhase !== "play") return;
    if (bug.flash > 0) bug.flash = Math.max(0, bug.flash - dtReal);
    const cfg = currentConfig();

    if (bug.kind === "beetle") {
      if (bug.ground) {
        updateGroundBug(bug, dtE, bug.speed * 0.85);
        return;
      }
      bug.wobble += dtE * 3.2;
      bug.x += (Math.sin(bug.wobble * 0.9) * 22 + bug.dir * 10) * dtE;
      if (bug.x < LANE_MIN + 10) {
        bug.x = LANE_MIN + 10;
        bug.dir = 1;
      } else if (bug.x > LANE_MAX - 10) {
        bug.x = LANE_MAX - 10;
        bug.dir = -1;
      }
      bug.y += bug.speed * dtE;
      if (bug.y >= GROUND_Y) {
        bug.y = GROUND_Y;
        bug.ground = true;
        bug.state = "ground";
        spawnBurst(bug.x, bug.y + 4, ["#7a5a3e", "#a88a6a"], 5, 35);
      }
      return;
    }

    if (bug.kind === "burrower") {
      if (bug.ground) {
        updateGroundBug(bug, dtE, bug.speed * 1.05);
        return;
      }
      if (bug.state === "burrow") {
        bug.stateTimer -= dtE;
        const t = clamp(1 - bug.stateTimer / bug.burrowDur, 0, 1);
        bug.x = lerp(bug.burrowFromX, bug.burrowToX, t);
        bug.y = lerp(bug.burrowFromY, bug.targetY, t);
        bug.dustTimer -= dtE;
        if (bug.dustTimer <= 0) {
          bug.dustTimer = 0.11;
          particles.push({
            x: bug.x + Math.sin(bug.phase + t * 9) * 5,
            y: bug.y,
            vx: (bug.phase % 1 === 0 ? 1 : -1) * (8 + (t * 20) % 12),
            vy: -22 - (t * 30) % 18,
            life: 0.22,
            maxLife: 0.22,
            color: "#8a6444",
            size: 1,
          });
          if (particles.length > 180) particles.splice(0, particles.length - 180);
        }
        if (bug.stateTimer <= 0) {
          bug.x = bug.burrowToX;
          bug.y = bug.targetY;
          if (bug.y >= GROUND_Y - 0.01) {
            bug.y = GROUND_Y;
            bug.ground = true;
            bug.state = "ground";
          } else {
            bug.state = "surface";
            bug.stateTimer = 0.9 + rng.next() * 0.35;
          }
          spawnBurst(bug.x, bug.y, ["#8a6444", "#c9a070", "#4a3324"], 8, 45);
        }
        return;
      }
      // Surface state.
      bug.stateTimer -= dtE;
      bug.phase += dtE * 4;
      bug.x += bug.dir * bug.speed * dtE;
      if (bug.x < LANE_MIN + 8) {
        bug.x = LANE_MIN + 8;
        bug.dir = 1;
      } else if (bug.x > LANE_MAX - 8) {
        bug.x = LANE_MAX - 8;
        bug.dir = -1;
      }
      if (bug.stateTimer <= 0) {
        bug.state = "burrow";
        bug.burrowDur = 0.62;
        bug.stateTimer = bug.burrowDur;
        bug.burrowFromX = bug.x;
        bug.burrowFromY = bug.y;
        const target = nearestAliveSeed(bug.x);
        const tx = target ? target.x : bug.x;
        bug.burrowToX = clamp(tx + rng.int(-10, 10), LANE_MIN + 10, LANE_MAX - 10);
        bug.targetY = Math.min(GROUND_Y, bug.y + 30);
        bug.dustTimer = 0;
        spawnBurst(bug.x, bug.y, ["#8a6444", "#6b4a32", "#c9a070"], 6, 35);
      }
      return;
    }

    if (bug.kind === "aphid") {
      if (bug.ground) {
        updateGroundBug(bug, dtE, bug.speed * 1.12);
        return;
      }
      bug.phase += dtE * 9;
      bug.x += (Math.sin(bug.phase) * 38 + bug.vx) * dtE;
      bug.y += bug.vy * dtE;
      if (bug.x < LANE_MIN + 5) {
        bug.x = LANE_MIN + 5;
        bug.vx = Math.abs(bug.vx) + 8;
      } else if (bug.x > LANE_MAX - 5) {
        bug.x = LANE_MAX - 5;
        bug.vx = -Math.abs(bug.vx) - 8;
      }
      if (bug.y >= GROUND_Y) {
        bug.y = GROUND_Y;
        bug.ground = true;
        bug.state = "ground";
        spawnBurst(bug.x, bug.y + 3, ["#d8f6ff", "#8ff0b5"], 4, 30);
      }
    }
  };

  const liveAphids = () => {
    let n = 0;
    for (const b of bugs) if (!b.dead && b.kind === "aphid") n += 1;
    return n;
  };

  const liveAphidCap = () => Math.min(10, 6 + Math.floor((tuning.pressureMul - 1) * 4));

  const spawnAphidsFromBoss = (count, cfg) => {
    if (!boss || liveAphids() >= liveAphidCap()) return false;
    for (let i = 0; i < count; i++) {
      const ax = clamp(boss.x + (i === 0 ? -8 : 10), LANE_MIN + 12, LANE_MAX - 12);
      const ay = boss.y + 8;
      bugs.push(makeAphid(ax, ay, i % 2 === 0 ? -20 : 20, cfg));
      spawnBurst(ax, ay, ["#8ff0b5", "#ffe9a6", "#ffb3c7"], 4, 45);
    }
    return true;
  };

  const spawnSapVolley = (count) => {
    const alive = seedlings.filter((s) => s.alive);
    if (alive.length === 0) return;
    for (let i = 0; i < count; i++) {
      const seed = alive[(rng.int(0, alive.length - 1) + i) % alive.length];
      const sx = boss ? boss.x : seed.x;
      const sy = boss ? boss.y + 9 : HUD_H + 8;
      hazards.push({
        kind: "sap",
        x: sx,
        y: sy,
        startX: sx,
        startY: sy,
        y0: sy,
        targetX: seed.x,
        vy: boss && boss.enraged ? 88 : 70,
        wobble: rng.next() * 6.283,
        dead: false,
      });
      if (boss) spawnBurst(sx, sy, ["#ffd166", "#ff9a3c", "#fff6c2"], 4, 45);
    }
  };

  const popHazard = (h, byBullet) => {
    if (!h || h.dead) return;
    h.dead = true;
    if (byBullet) addScore(15);
    spawnBurst(h.x, h.y, ["#c084fc", "#ffd166", "#fff6c2", "#7a5a36"], 8, 65);
  };

  const updateBoss = (dtE, dtReal) => {
    if (!boss || boss.dead || levelPhase !== "play") return;
    const cfg = currentConfig();
    if (boss.hitFlash > 0) boss.hitFlash = Math.max(0, boss.hitFlash - dtReal);
    boss.wiggle += dtE * 3;
    const speed = boss.speed * (boss.enraged ? 1.25 : 1) * Math.min(1.25, 0.85 + 0.15 * tuning.pressureMul);
    boss.x += boss.dir * speed * dtE;
    if (boss.x > 250) {
      boss.x = 250;
      boss.dir = -1;
    } else if (boss.x < 70) {
      boss.x = 70;
      boss.dir = 1;
    }
    boss.y = (boss.homeY || 64) + Math.sin(boss.wiggle * 0.9) * 7;

    // Segments follow the queen's head like a rope.
    for (let i = 0; i < boss.segs.length; i++) {
      const prev = i === 0 ? boss : boss.segs[i - 1];
      const seg = boss.segs[i];
      const dx = prev.x - seg.x;
      const dy = prev.y - seg.y;
      const d = Math.hypot(dx, dy);
      const spacing = 10;
      if (d > spacing) {
        const k = (d - spacing) / d;
        seg.x += dx * k;
        seg.y += dy * k;
      }
      seg.x = clamp(seg.x, 20, W - 20);
      seg.y = clamp(seg.y, HUD_H + 14, 120);
    }

    const slowTimer = active.honey > 0 ? 0.72 : 1;
    const press = tuning.pressureMul;
    const phase = boss.phase || 1;
    const phasePress = phase > 1 ? 1 + 0.1 * (phase - 1) : 1;
    boss.attackTimer -= dtE * slowTimer * (boss.enraged ? 1.35 : 1) * press * phasePress;
    if (boss.attackTimer <= 0) {
      let did = false;
      const sapCount = Math.min(
        9,
        Math.max(1, Math.round((boss.enraged ? 3 : 2) * press)) + (phase >= 3 ? 1 : 0),
      );
      const aphidCount = Math.min(
        5,
        Math.max(1, Math.round((boss.enraged ? 2 : 1) * press)) +
          (boss.variant === "gloam" && phase >= 2 ? 1 : 0),
      );
      if (boss.pattern === 0) {
        did = spawnAphidsFromBoss(aphidCount, cfg);
        if (!did) {
          spawnSapVolley(sapCount);
          did = true;
        }
        if (boss.variant === "gloam" && phase >= 2) {
          spawnSapVolley(Math.max(1, sapCount - 1));
        }
      } else {
        spawnSapVolley(sapCount);
        if (boss.variant === "gloam" && phase >= 2) {
          spawnAphidsFromBoss(1, cfg);
        }
      }
      boss.pattern = (boss.pattern + 1) % 2;
      const baseDelay =
        boss.variant === "gloam" && phase >= 3 ? 2.8 : boss.enraged ? 2.15 : 2.95;
      boss.attackTimer = (baseDelay + rng.next() * 0.25) / (press * phasePress);
    }
  };

  const hitBoss = (dmg, hitX, hitY) => {
    if (!boss || boss.dead) return;
    boss.hp -= dmg;
    boss.hitFlash = 0.1;
    addScore(5);
    spawnBurst(hitX, hitY, ["#ffd166", "#ff9ecb", "#ffffff", "#efe0ff"], 4, 55);
    const thresholds = [0.75, 0.5, 0.25];
    const ratio = Math.max(0, boss.hp) / boss.maxHp;
    while (boss.dropStage < thresholds.length && ratio <= thresholds[boss.dropStage]) {
      spawnPickup(boss.x + rng.int(-18, 18), boss.y + 12);
      boss.dropStage += 1;
      spawnBurst(boss.x, boss.y + 8, ["#ffd166", "#fff6c2", "#9cf06b"], 10, 60);
    }
    if (boss.variant === "gloam") {
      if (boss.phase < 2 && ratio <= 0.66) {
        boss.phase = 2;
        dangerFlash = 0.5;
        addFloater(boss.x, boss.y - 16, `${boss.name} PHASE 2!`, "#ffd166");
        spawnBurst(boss.x, boss.y, ["#ffd166", "#ff5c8a", "#ffffff"], 20, 95);
        spawnAphidsFromBoss(2, currentConfig());
        spawnSapVolley(2);
      }
      if (boss.phase < 3 && ratio <= 0.33) {
        boss.phase = 3;
        boss.enraged = true;
        dangerFlash = 0.6;
        addFloater(boss.x, boss.y - 16, `${boss.name} FINAL PHASE!`, "#ff7ab0");
        spawnBurst(boss.x, boss.y, ["#ff5c8a", "#ffd166", "#ffffff"], 26, 110);
        spawnSapVolley(3);
      }
    } else if (boss.variant === "lotus") {
      if (boss.phase < 2 && ratio <= 0.5) {
        boss.phase = 2;
        boss.enraged = true;
        dangerFlash = 0.5;
        addFloater(boss.x, boss.y - 16, `${boss.name} BLOOMS!`, "#ff7ab0");
        spawnBurst(boss.x, boss.y, ["#ff9ed6", "#ffd166", "#ffffff"], 18, 95);
        spawnAphidsFromBoss(1, currentConfig());
      }
    } else if (!boss.enraged && boss.hp <= boss.maxHp * 0.5) {
      boss.enraged = true;
      dangerFlash = 0.5;
      addFloater(boss.x, boss.y - 16, `${boss.name} ENRAGED!`, "#ff7ab0");
      spawnBurst(boss.x, boss.y, ["#ff5c8a", "#ffd166", "#ffffff"], 16, 90);
    }
    if (boss.hp <= 0) killBoss();
  };

  const killBoss = () => {
    if (!boss || boss.dead) return;
    const deadBoss = boss;
    deadBoss.dead = true;
    boss = null;
    const isRival = deadBoss.kind === "rival";
    const rewardPts = isRival ? 300 : deadBoss.variant === "gloam" ? 1000 : 500;
    addScore(rewardPts);
    addFloater(deadBoss.x, deadBoss.y - 12, `${deadBoss.name} DOWN! +${rewardPts}`, "#ffe9a6");
    spawnBurst(deadBoss.x, deadBoss.y, ["#efe0ff", "#ff5c8a", "#ffd166", "#8fe7ff"], 36, 130);
    for (const seg of deadBoss.segs) spawnBurst(seg.x, seg.y, ["#efe0ff", "#ffb3c7"], 6, 80);
    // Shockwave clears the remaining brood and sap.
    for (const chain of chains) {
      if (chain.dead) continue;
      for (const seg of chain.segs) spawnBurst(seg.x, seg.y, ["#9a63d6", "#e2c6ff"], 3, 50);
      chain.segs = [];
      chain.dead = true;
    }
    for (const bug of bugs) {
      if (bug.dead) continue;
      bug.dead = true;
      spawnBurst(bug.x, bug.y, ["#8ff0b5", "#d8f6ff"], 5, 70);
    }
    for (const h of hazards) {
      if (h.dead) continue;
      h.dead = true;
      spawnBurst(h.x, h.y, ["#c084fc", "#ffd166"], 4, 55);
    }
    hazards = [];
    bullets = [];
    // World 2 climax reward: Golden Bloom restores a seedling and drops bonuses.
    const cfg = currentConfig();
    if (cfg.id === "arbor") {
      const deadSeed = seedlings.find((s) => !s.alive);
      if (deadSeed) {
        deadSeed.alive = true;
        deadSeed.eatFlash = 0;
        deadSeed.reviveFlash = 0.9;
        spawnBurst(deadSeed.x, deadSeed.y - 16, ["#9cf06b", "#fff3a0", "#6ee7b7"], 14, 80);
        addFloater(deadSeed.x, deadSeed.y - 30, "GOLDEN BLOOM REVIVE!", "#9cf06b");
      } else {
        addScore(200);
      }
      spawnPickup(deadBoss.x - 26, deadBoss.y + 12, "double");
      spawnPickup(deadBoss.x + 26, deadBoss.y + 12, "shield");
      addFloater(W / 2, 120, "GOLDEN BLOOM REWARD!", "#ffe27a");
    } else if (cfg.id === "court") {
      spawnPickup(deadBoss.x, deadBoss.y + 14, "rapid");
    } else if (cfg.id === "sluice") {
      spawnPickup(deadBoss.x - 18, deadBoss.y + 14, "rapid");
      spawnPickup(deadBoss.x + 18, deadBoss.y + 14, "triple");
      addFloater(W / 2, 120, "SLUICE WARDEN YIELDS!", "#7ff0d0");
    } else if (cfg.id === "reed") {
      // World 3 climax reward: Marsh Pearl revives a seedling + drops bonuses.
      const deadSeed = seedlings.find((s) => !s.alive);
      if (deadSeed) {
        deadSeed.alive = true;
        deadSeed.eatFlash = 0;
        deadSeed.reviveFlash = 0.9;
        spawnBurst(deadSeed.x, deadSeed.y - 16, ["#8ff0d0", "#fff3a0", "#ff9ed6"], 14, 80);
        addFloater(deadSeed.x, deadSeed.y - 30, "MARSH PEARL REVIVE!", "#8ff0d0");
      } else {
        addScore(200);
      }
      spawnPickup(deadBoss.x - 26, deadBoss.y + 12, "double");
      spawnPickup(deadBoss.x + 26, deadBoss.y + 12, "honey");
      addFloater(W / 2, 120, "MARSH PEARL REWARD!", "#ffe27a");
    } else if (cfg.id === "gallery") {
      spawnPickup(deadBoss.x - 18, deadBoss.y + 14, "double");
      spawnPickup(deadBoss.x + 18, deadBoss.y + 14, "shield");
      addFloater(W / 2, 120, "GILDED REMATCH REWARD!", "#ffd166");
    } else if (cfg.id === "heartwood") {
      // Final campaign reward: Heartseed restores every seedling.
      for (const s of seedlings) {
        if (!s.alive) {
          s.alive = true;
          s.eatFlash = 0;
          s.reviveFlash = 0.9;
          spawnBurst(s.x, s.y - 16, ["#ffd166", "#ff5c8a", "#fff3a0"], 12, 80);
          addFloater(s.x, s.y - 30, "HEARTSEED REVIVE!", "#ffd166");
        }
      }
      spawnPickup(deadBoss.x - 26, deadBoss.y + 12, "double");
      spawnPickup(deadBoss.x + 26, deadBoss.y + 12, "triple");
      addFloater(W / 2, 120, "HEARTSEED REWARD!", "#ffe27a");
    }
  };

  // -------------------------------------------------------------------------
  // Bullets
  // -------------------------------------------------------------------------

  const resolveBullet = (b) => {
    let best = null;
    let bestD = Infinity;
    const consider = (kind, ref, idx, x, y, hw, hh) => {
      const dx = b.x - x;
      const dy = b.y - y;
      if (Math.abs(dx) <= hw && Math.abs(dy) <= hh) {
        const d = dx * dx + dy * dy;
        if (d < bestD) {
          bestD = d;
          best = { kind, ref, idx };
        }
      }
    };

    for (const h of hazards) {
      if (h.dead) continue;
      consider("hazard", h, -1, h.x, h.y, 7, 8);
    }
    if (boss && !boss.dead) {
      consider("boss", boss, -1, boss.x, boss.y, 14, 10);
      for (let i = 0; i < boss.segs.length; i++) {
        const seg = boss.segs[i];
        consider("boss", boss, i, seg.x, seg.y, 9, 6);
      }
    }
    for (const bug of bugs) {
      if (bug.dead) continue;
      if (bug.kind === "burrower" && bug.state === "burrow") continue;
      const hw = bug.kind === "aphid" ? 7 : 8;
      const hh = bug.kind === "aphid" ? 7 : 7;
      consider("bug", bug, -1, bug.x, bug.y, hw, hh);
    }
    for (const chain of chains) {
      if (chain.dead) continue;
      for (let i = 0; i < chain.segs.length; i++) {
        const seg = chain.segs[i];
        consider("chain", chain, i, seg.x, seg.y, HIT_HALF_W, HIT_HALF_H);
      }
    }
    for (const m of mushrooms) {
      if (m.dead) continue;
      consider("mushroom", m, -1, m.x, m.y, m.r + 1, 9);
    }
    for (const bl of blooms) {
      if (bl.dead) continue;
      consider("bloom", bl, -1, bl.x, bl.y, 6, 9);
    }

    if (!best) return false;
    b.dead = true;
    if (best.kind === "hazard") {
      popHazard(best.ref, true);
    } else if (best.kind === "boss") {
      hitBoss(1, b.x, b.y);
    } else if (best.kind === "bug") {
      hitBugDamage(best.ref, b.x, b.y);
    } else if (best.kind === "chain") {
      hitChainSeg(best.ref, best.idx, b.x, b.y);
    } else if (best.kind === "mushroom") {
      hitMushroom(best.ref, b.x, b.y);
    } else if (best.kind === "bloom") {
      hitBloom(best.ref);
    }
    return true;
  };

  // -------------------------------------------------------------------------
  // Level flow
  // -------------------------------------------------------------------------

  const hasEnemies = () => {
    if (boss && !boss.dead) return true;
    for (const c of chains) if (!c.dead && c.segs.length > 0) return true;
    for (const b of bugs) if (!b.dead) return true;
    return false;
  };

  const updateParticles = (step) => {
    for (const p of particles) {
      p.life -= step;
      p.x += p.vx * step;
      p.y += p.vy * step;
      p.vy += 150 * step;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floaters) {
      f.life -= step;
      f.y += f.vy * step;
    }
    floaters = floaters.filter((f) => f.life > 0);
  };

  const finishWin = () => {
    const next = nextCycle(cycle);
    const firstLen = LEVELS[0].seedX.length;
    winCheckpoint = {
      v: 1,
      seed: runSeed,
      level: 1,
      world: 1,
      stage: 1,
      score: 0,
      lives: firstLen,
      cycle: next,
      seedMask: (1 << firstLen) - 1,
    };
    state = "won";
    levelPhase = "won";
    hitBeat = null;
    boss = null;
    rival = null;
    hazards = [];
    bullets = [];
    message = `${ENDING_TEXT_FINAL} Next: CYCLE ${next}.`;
  };

  const clearLevel = () => {
    if (state !== "playing" || levelPhase !== "play") return;
    const cfg = currentConfig();
    const alive = aliveSeedlings();
    const total = totalSeedlings();
    const baseRaw = 100 + level * 50;
    const seedRaw = alive * 25;
    const perfectRaw = alive === total ? 50 : 0;
    const victoryRaw =
      cfg.stage !== 3
        ? 0
        : cfg.world === 1
        ? 300
        : cfg.world === 2
        ? 500
        : cfg.world === 3
        ? 650
        : 900;
    const mult = scoreMult() * tuning.scoreMul;
    const before = score;
    addScore(baseRaw);
    addScore(seedRaw);
    if (perfectRaw) addScore(perfectRaw);
    if (victoryRaw) addScore(victoryRaw);
    clearBonusInfo = {
      base: Math.round(baseRaw * mult),
      seedPts: Math.round(seedRaw * mult),
      perfect: Math.round(perfectRaw * mult),
      victory: Math.round(victoryRaw * mult),
      alive,
      total,
      gained: score - before,
      stageName: cfg.name,
      world: cfg.world,
      stage: cfg.stage,
    };
    hazards = [];
    bullets = [];
    for (const b of bugs) b.dead = true;
    for (const c of chains) {
      c.segs = [];
      c.dead = true;
    }
    for (const m of mushrooms) m.dead = true;
    mushrooms = [];
    boss = null;
    hitBeat = null;
    clearFxTick = 0;
    if (level >= LEVEL_COUNT) {
      clearTier = "campaign";
      levelPhase = "campaignclear";
      clearTimer = CAMPAIGN_CLEAR_TIME;
      clearFxCascade = 1.4;
      message = ENDING_TEXT_FINAL;
    } else if (cfg.stage === 3) {
      clearTier = "world";
      levelPhase = "worldclear";
      clearTimer = WORLD_CLEAR_TIME;
      clearFxCascade = 1.1;
      message =
        cfg.world === 1
          ? WORLD1_CLEAR_TEXT
          : cfg.world === 2
          ? WORLD2_CLEAR_TEXT
          : WORLD3_CLEAR_TEXT;
    } else {
      clearTier = "stage";
      levelPhase = "clear";
      clearTimer = STAGE_CLEAR_TIME;
      clearFxCascade = 0.9;
      message = `${cfg.clearStory} ${alive} seedling${alive === 1 ? "" : "s"} saved.`;
    }
    const clearCallout =
      cfg.world === 1 && cfg.stage === 3
        ? "WORLD 1 CLEAR!"
        : cfg.world === 2 && cfg.stage === 3
        ? "BRAMBLE DEEP CLEAR!"
        : cfg.world === 3 && cfg.stage === 3
        ? "MOSSWATER CLEAR!"
        : level >= LEVEL_COUNT
        ? "ARBORETUM SAVED!"
        : "STAGE CLEAR!";
    addFloater(W / 2, 112, clearCallout, "#ffe9a6");
    spawnBurst(W / 2, 92, ["#ffd166", "#fff6c2", "#8fe7ff", "#9cf06b"], 18, 95);
  };

  const updateClearPhase = (input, dt) => {
    const total = clearTier === "campaign" ? CAMPAIGN_CLEAR_TIME : clearTier === "world" ? WORLD_CLEAR_TIME : STAGE_CLEAR_TIME;
    const skipDelay = clearTier === "campaign" ? CAMPAIGN_SKIP_DELAY : CLEAR_SKIP_DELAY;
    const elapsedClear = total - clearTimer;
    const skip =
      elapsedClear >= skipDelay && (isHit(input, A) || isHit(input, B));
    clearTimer -= dt;
    clearFxTick -= dt;
    if (clearFxCascade > 0 && clearFxTick <= 0) {
      clearFxCascade = Math.max(0, clearFxCascade - 0.12);
      clearFxTick = 0.12;
      const cx = clamp(W / 2 + (rng.next() - 0.5) * 220, 20, W - 20);
      const cy = clamp(88 + (rng.next() - 0.5) * 100, HUD_H + 12, 172);
      const cols =
        clearTier === "campaign"
          ? ["#ffe27a", "#d6a4ff", "#8ff0c4", "#ffffff"]
          : clearTier === "world"
          ? ["#ffe27a", "#8fe7ff", "#9cf06b", "#ffffff"]
          : [currentConfig().accent, "#ffe27a", "#ffffff"];
      spawnBurst(cx, cy, cols, 5, 75);
    }
    updateParticles(dt);
    if (clearTimer > 0 && !skip) return;
    clearTimer = 0;
    if (clearTier === "campaign") {
      finishWin();
    } else if (level < LEVEL_COUNT) {
      startLevel(level + 1);
    } else {
      finishWin();
    }
  };

  // -------------------------------------------------------------------------
  // Update
  // -------------------------------------------------------------------------

  const update = (input, dtRaw) => {
    const dtNum = Number.isFinite(dtRaw) ? dtRaw : 1 / 60;
    const dt = clamp(dtNum, 0, 0.05);

    if (state === "title") {
      titleTime += dt;
      if (input) {
        const leftHit = typeof input.hit === "function" ? input.hit(LEFT) : isHit(input, LEFT);
        const rightHit = typeof input.hit === "function" ? input.hit(RIGHT) : isHit(input, RIGHT);
        const upHit = typeof input.hit === "function" ? input.hit(UP) : isHit(input, UP);
        const downHit = typeof input.hit === "function" ? input.hit(DOWN) : isHit(input, DOWN);
        if (leftHit || rightHit) {
          const cur = Math.max(0, TIER_KEYS.indexOf(selectedTierKey));
          const step = leftHit ? -1 : 1;
          const nextIndex = (cur + step + TIER_KEYS.length) % TIER_KEYS.length;
          selectedTierKey = TIER_KEYS[nextIndex];
          if (restoredCheckpoint) titleMenuSel = "new";
          setCycle(tierCycleForKey(selectedTierKey));
        } else if ((upHit || downHit) && restoredCheckpoint) {
          // Up/Down toggles Continue / New Run when a saved checkpoint exists.
          titleMenuSel = titleMenuSel === "continue" ? "new" : "continue";
          if (titleMenuSel === "continue") {
            setCycle(restoredCheckpoint.cycle);
            syncSelectedTierToCycle();
          } else {
            setCycle(tierCycleForKey(selectedTierKey));
          }
        }
      }
      return;
    }
    if (state === "won" || state === "over") {
      animTime += dt;
      return;
    }
    if (state !== "playing") return;

    animTime += dt;

    if (levelPhase === "intro") {
      introTimer -= dt;
      for (const bl of blooms) bl.age += dt;
      updateParticles(dt);
      if (introTimer <= 0) levelPhase = "play";
      return;
    }

    if (levelPhase === "hit" || levelPhase === "defeat") {
      updateCropHitBeat(dt);
      updateParticles(dt);
      return;
    }

    if (levelPhase === "clear" || levelPhase === "worldclear" || levelPhase === "campaignclear") {
      updateClearPhase(input, dt);
      return;
    }

    if (levelPhase !== "play") return;

    elapsed += dt;
    if (fireCooldown > 0) fireCooldown -= dt;
    if (dangerFlash > 0) dangerFlash -= dt;
    if (shieldFlash > 0) shieldFlash -= dt;
    if (wardCooldown > 0) wardCooldown = Math.max(0, wardCooldown - dt);
    if (wardTimer > 0) wardTimer = Math.max(0, wardTimer - dt);
    if (sunlanceCooldown > 0) sunlanceCooldown = Math.max(0, sunlanceCooldown - dt);
    if (sunlanceTimer > 0) sunlanceTimer = Math.max(0, sunlanceTimer - dt);
    if (verbPromptTimer > 0) verbPromptTimer = Math.max(0, verbPromptTimer - dt);

    for (const key of ["triple", "rapid", "shield", "honey", "double"]) {
      if (active[key] > 0) {
        active[key] = Math.max(0, active[key] - dt);
      }
    }

    for (const s of seedlings) {
      if (s.eatFlash > 0) s.eatFlash -= dt;
      if (s.reviveFlash > 0) s.reviveFlash -= dt;
    }

    // Player movement (D-pad only).
    const ax = readAxisX(input);
    const ay = readAxisY(input);
    player.x += ax * PLAYER_SPEED * dt;
    player.y += ay * PLAYER_SPEED * dt;
    player.x = clamp(player.x, PLAY_MIN_X, PLAY_MAX_X);
    player.y = clamp(player.y, PLAY_MIN_Y, PLAY_MAX_Y);

    // Fire with A (hold or tap).
    const wantsFire = isHit(input, A) || isDown(input, A);
    if (wantsFire && fireCooldown <= 0) {
      let cap = BASE_BULLET_CAP;
      if (active.rapid > 0) cap += 4;
      if (active.triple > 0) cap += 3;
      const cooldown = BASE_FIRE_COOLDOWN * (active.rapid > 0 ? 0.45 : 1);
      if (active.triple > 0) {
        if (bullets.length === 0 || bullets.length + 3 <= cap) {
          bullets.push({ x: player.x, y: player.y - 8, vx: 0, vy: -BULLET_SPEED, dead: false });
          bullets.push({ x: player.x, y: player.y - 8, vx: -68, vy: -BULLET_SPEED, dead: false });
          bullets.push({ x: player.x, y: player.y - 8, vx: 68, vy: -BULLET_SPEED, dead: false });
          fireCooldown = cooldown;
        }
      } else if (bullets.length < cap) {
        bullets.push({ x: player.x, y: player.y - 8, vx: 0, vy: -BULLET_SPEED, dead: false });
        fireCooldown = cooldown;
      }
    }

    // B: World 2+ mastery verb — Bramble Ward (optional; A alone clears).
    if (isHit(input, B)) triggerWard();
    // X: World 3+ mastery verb — Sunlance (optional piercing column strike).
    if (isHit(input, X)) triggerSunlance();

    // World 2+ pressure spawns (scaled by pressureMul, including W3/W4).
    const cfg = currentConfig();
    if (cfg.world >= 2 && spawnPressureTimer > 0) {
      spawnPressureTimer -= dt;
      if (spawnPressureTimer <= 0) {
        const intervalBase = pressureBase(cfg) || 11;
        spawnPressureTimer = intervalBase / tuning.pressureMul;
        if (liveAphids() < liveAphidCap() && bugs.length < 14) {
          const side = rng.chance(0.5) ? -1 : 1;
          const sx = side < 0 ? 34 : W - 34;
          bugs.push(makeAphid(sx, 50 + rng.int(0, 26), side * 18, cfg));
          spawnBurst(sx, 58, ["#ffd166", "#ffe9a6", "#8ff0b5"], 4, 40);
        }
      }
    }

    const dtE = dt * slowFactor();

    for (const chain of chains) updateChain(chain, dtE, dt);
    for (const bug of bugs) updateBug(bug, dtE, dt);
    updateBoss(dtE, dt);
    if (levelPhase !== "play") {
      chains = chains.filter((c) => !c.dead && c.segs.length > 0);
      bugs = bugs.filter((b) => !b.dead);
      updateParticles(dt);
      return;
    }

    // Falling sap/hazards.
    for (const h of hazards) {
      if (h.dead) continue;
      h.wobble += dtE * 4;
      h.y += h.vy * dtE;
      const p = clamp((h.y - h.y0) / (TRAY_Y - 6 - h.y0), 0, 1);
      h.x = h.startX + (h.targetX - h.startX) * p + Math.sin(h.wobble) * 5 * (1 - p * 0.5);
      if (h.y >= TRAY_Y - 4) {
        h.dead = true;
        const target = nearestAliveSeed(h.targetX);
        if (active.shield > 0) {
          repelWithShield(h.x, TRAY_Y - 10, "SAP BLOCKED!");
        } else if (target && Math.abs(target.x - h.targetX) < 16) {
          eatSeedling(h, target);
          if (levelPhase !== "play") break;
        } else {
          spawnBurst(h.x, TRAY_Y - 6, ["#c084fc", "#ffd166", "#7a5a36"], 8, 55);
        }
      }
    }
    hazards = hazards.filter((h) => !h.dead);
    if (levelPhase !== "play") {
      updateParticles(dt);
      return;
    }

    // Mushrooms cool down their hit flash; blooms bob.
    for (const m of mushrooms) if (m.hitFlash > 0) m.hitFlash = Math.max(0, m.hitFlash - dt);
    for (const bl of blooms) bl.age += dt;

    // Periodic bloom spawns.
    if (blooms.length < currentConfig().maxBlooms) {
      bloomTimer -= dt;
      if (bloomTimer <= 0) {
        const free = currentConfig().bloomSpots.filter(
          (spot) => !blooms.some((b) => !b.dead && Math.abs(b.x - spot.x) < 4 && Math.abs(b.y - spot.y) < 4)
        );
        if (free.length > 0) spawnBloom(rng.pick(free));
        bloomTimer = currentConfig().bloomInterval / Math.min(1.5, tuning.pressureMul);
      }
    } else {
      bloomTimer = currentConfig().bloomInterval;
    }

    // Bullets advance and resolve collisions.
    for (const b of bullets) {
      if (b.dead) continue;
      b.x += (b.vx || 0) * dt;
      b.y += b.vy * dt;
      if (b.x < 4 || b.x > W - 4 || b.y < HUD_H + 2) {
        b.dead = true;
        continue;
      }
      resolveBullet(b);
    }
    bullets = bullets.filter((b) => !b.dead);
    chains = chains.filter((c) => !c.dead && c.segs.length > 0);
    bugs = bugs.filter((b) => !b.dead);
    mushrooms = mushrooms.filter((m) => !m.dead);
    blooms = blooms.filter((bl) => !bl.dead);

    // Pickups drift down and are caught by Fern.
    for (const p of pickups) {
      if (p.dead) continue;
      p.age += dt;
      p.y += p.vy * dt;
      p.x += Math.sin(p.age * 3.4 + p.phase) * 9 * dt;
      if (Math.abs(p.x - player.x) <= 13 && Math.abs(p.y - player.y) <= 13) {
        applyPickup(p);
        continue;
      }
      if (p.y > TRAY_Y + 2 || p.age > 14) {
        p.dead = true;
        spawnBurst(p.x, TRAY_Y - 2, ["#cfd6a0", "#8a9a70"], 4, 30);
      }
    }
    pickups = pickups.filter((p) => !p.dead);

    updateParticles(dt);

    if (state === "playing" && levelPhase === "play" && !hasEnemies()) {
      clearLevel();
    }
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  const drawSproutBackground = (ctx, cfg) => {
    clear(ctx, "#0d1a13");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 21) {
      rect(ctx, 0, y, W, 21, row % 2 === 0 ? "#13251a" : "#15291d");
      rect(ctx, 0, y + 20, W, 1, "#1d3827");
    }
    // Soft morning sunbeams.
    rect(ctx, 38, HUD_H, 16, TRAY_Y - HUD_H, "rgba(255,240,150,0.035)");
    rect(ctx, 132, HUD_H, 10, TRAY_Y - HUD_H, "rgba(255,240,150,0.028)");
    rect(ctx, 232, HUD_H, 18, TRAY_Y - HUD_H, "rgba(255,240,150,0.03)");
    const plantPalette = { g: "#2b5c3c", G: "#3f7d50", s: "#234c32", p: "#5a3f6e", P: "#8a63a6" };
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 24 + col * 52 + (row % 2 ? 6 : 0);
        const py = 42 + row * 21;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#213f2b");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#213f2b");
    rect(ctx, 0, HUD_H, W, 2, "rgba(255,247,200,0.10)");
  };

  const drawHollowBackground = (ctx) => {
    clear(ctx, "#161020");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#1c152a" : "#20182f");
      rect(ctx, 0, y + 21, W, 1, "#30244a");
    }
    // Distant giant toadstools in silhouette.
    const darkCap = { r: "#2a1f3c", R: "#3a2b52", W: "#4c3a68", s: "#241a30", S: "#2f2340" };
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 2, 76, false, 2);
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 258, 66, false, 2);
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 126, 50, false, 2);
    // Drifting spores.
    for (let i = 0; i < 14; i++) {
      const sx = (i * 61 + 17 + Math.sin(animTime * 0.5 + i * 1.3) * 12 + W) % W;
      const sy = HUD_H + ((i * 43 + animTime * (5 + (i % 3) * 3)) % (TRAY_Y - HUD_H - 10));
      const bright = (i + Math.floor(animTime * 2)) % 4 === 0;
      rect(ctx, Math.round(sx), Math.round(sy), bright ? 2 : 1, bright ? 2 : 1, bright ? "#c7a0ff" : "#6d4d91");
    }
    const plantPalette = { g: "#3a2f5a", G: "#5a4a7e", s: "#2a2342", p: "#8a5ac0", P: "#b98ae8" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row + col * 2) % 3;
        const px = 20 + col * 62 + (row % 2 ? 10 : 0);
        const py = 40 + row * 40;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    // Low mist.
    rect(ctx, 0, 168, W, 10, "rgba(160,120,200,0.07)");
    rect(ctx, 0, 184, W, 8, "rgba(160,120,200,0.05)");
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#3c2b55");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#3c2b55");
  };

  const drawGlasshouseBackground = (ctx) => {
    clear(ctx, "#06121f");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 18) {
      rect(ctx, 0, y, W, 18, row % 2 === 0 ? "#071527" : "#081a2e");
      rect(ctx, 0, y + 17, W, 1, "#0d2740");
    }
    // Stars.
    for (let i = 0; i < 34; i++) {
      const sx = (i * 53 + 19) % W;
      const sy = HUD_H + ((i * 37) % 122);
      const twinkle = (i * 7 + Math.floor(animTime * 2.5)) % 13 === 0;
      if (twinkle || i % 3 === 0) {
        rect(ctx, sx, sy, twinkle ? 2 : 1, twinkle ? 2 : 1, twinkle ? "#fff2b0" : "#8fc4e8");
      }
    }
    // Moon with crater shading and halo.
    rect(ctx, 248, 46, 12, 46, "rgba(150,210,255,0.04)");
    for (let dy = -13; dy <= 13; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 169 - dy * dy)));
      rect(ctx, 264 - half, 58 + dy, half * 2, 1, "#dcecff");
    }
    for (let dy = -11; dy <= 11; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 121 - dy * dy)));
      rect(ctx, 262 - half, 56 + dy, half * 2, 1, "#cfe4ff");
    }
    rect(ctx, 258, 52, 5, 3, "#b4cce8");
    rect(ctx, 266, 62, 4, 4, "#b4cce8");
    rect(ctx, 255, 63, 3, 2, "#b4cce8");

    // Glasshouse mullions and crossbars.
    for (let x = 0; x <= W; x += 40) {
      rect(ctx, x, HUD_H, 2, TRAY_Y - HUD_H, "rgba(120,200,230,0.13)");
    }
    for (const y of [86, 148]) {
      rect(ctx, 0, y, W, 2, "rgba(120,200,230,0.13)");
      rect(ctx, 0, y + 2, W, 1, "rgba(0,0,0,0.2)");
    }
    // Moonlight shafts.
    rect(ctx, 204, HUD_H, 22, TRAY_Y - HUD_H, "rgba(170,220,255,0.035)");
    rect(ctx, 164, HUD_H, 12, TRAY_Y - HUD_H, "rgba(170,220,255,0.025)");

    // Hanging vines with tiny lanterns.
    const vineXs = [28, 62, 256, 292];
    for (let i = 0; i < vineXs.length; i++) {
      const vx = vineXs[i];
      const len = 26 + (i % 2) * 12;
      for (let y = 0; y < len; y += 4) {
        rect(ctx, vx + (Math.floor(y / 4) % 2 ? 1 : -1), HUD_H + y, 2, 4, "#1f4a46");
      }
      const ly = HUD_H + len;
      const glow = (Math.floor(animTime * 3 + i) % 2) === 0;
      rect(ctx, vx - 2, ly, 5, 5, glow ? "#ffd166" : "#e0a94a");
      rect(ctx, vx - 1, ly + 1, 3, 3, "#fff3b0");
      rect(ctx, vx + 1, ly - 3, 1, 3, "#1f4a46");
    }
    // Moonlit plants.
    const plantPalette = { g: "#1f4a5e", G: "#2f6f84", s: "#163a4a", p: "#3f5fa0", P: "#6f8fd8" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 18 + col * 62 + (row % 2 ? 12 : 0);
        const py = 42 + row * 39;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#143a50");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#143a50");
  };

  const drawEmberBackground = (ctx) => {
    clear(ctx, "#1b1108");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#24160b" : "#2b1a0d");
      rect(ctx, 0, y + 21, W, 1, "#452a13");
    }
    // Warm sunset glow through the trellis slats.
    rect(ctx, 0, HUD_H, W, 52, "rgba(255,170,70,0.07)");
    rect(ctx, 30, HUD_H, 20, TRAY_Y - HUD_H, "rgba(255,200,90,0.035)");
    rect(ctx, 250, HUD_H, 16, TRAY_Y - HUD_H, "rgba(255,200,90,0.03)");
    // Trellis lattice.
    for (let x = 0; x <= W; x += 32) {
      rect(ctx, x, HUD_H, 2, TRAY_Y - HUD_H, "#3a2412");
      rect(ctx, x + 1, HUD_H, 1, TRAY_Y - HUD_H, "#5a3a1c");
    }
    for (const y of [72, 124, 176]) {
      rect(ctx, 0, y, W, 2, "#3a2412");
      rect(ctx, 0, y + 1, W, 1, "#5a3a1c");
    }
    // Hanging ember lanterns.
    const lanternXs = [46, 118, 202, 274];
    for (let i = 0; i < lanternXs.length; i++) {
      const lx = lanternXs[i];
      const ly = 48 + (i % 2) * 16;
      const glow = (Math.floor(animTime * 3 + i) % 2) === 0;
      rect(ctx, lx, HUD_H, 1, ly - HUD_H, "#3a2412");
      rect(ctx, lx - 3, ly, 7, 8, glow ? "#ffb347" : "#d9862f");
      rect(ctx, lx - 1, ly + 2, 3, 4, "#fff0a8");
    }
    // Falling embers.
    for (let i = 0; i < 12; i++) {
      const ex = (i * 67 + 23 + Math.sin(animTime * 0.7 + i * 1.7) * 7 + W) % W;
      const ey = HUD_H + ((i * 41 + animTime * (9 + (i % 3) * 4)) % (TRAY_Y - HUD_H - 8));
      rect(ctx, Math.round(ex), Math.round(ey), 2, 2, i % 3 === 0 ? "#ffe0a8" : "#ff9a3c");
    }
    const plantPalette = { g: "#6b3a1c", G: "#9a5a2c", s: "#4a2814", p: "#b5562c", P: "#ffb347" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row + col * 2) % 3;
        const px = 22 + col * 62 + (row % 2 ? 10 : 0);
        const py = 44 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#5a3a1c");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#5a3a1c");
  };

  const drawCourtBackground = (ctx) => {
    clear(ctx, "#0a1a16");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#0f241e" : "#132b23");
      rect(ctx, 0, y + 21, W, 1, "#1f4538");
    }
    // Giant mycelium silhouettes.
    const darkCap = { r: "#123a30", R: "#1b5242", W: "#2a6a56", s: "#0e2c24", S: "#164034" };
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 4, 72, false, 2);
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 256, 62, false, 2);
    drawSprite(ctx, SPR_MUSHROOM, darkCap, 126, 48, false, 2);
    // Glowing court rings on the floor.
    for (let i = 0; i < 3; i++) {
      const cy = 150 + i * 16;
      const pulse = (Math.floor(animTime * 2 + i) % 3) === 0;
      rect(ctx, 60 + i * 26, cy, W - 120 - i * 52, 1, pulse ? "#7ff0c4" : "#2f6f5c");
      rect(ctx, 90 + i * 18, cy + 3, W - 180 - i * 36, 1, "#1f5144");
    }
    // Drifting glowing spores.
    for (let i = 0; i < 16; i++) {
      const sx = (i * 59 + 13 + Math.sin(animTime * 0.5 + i * 1.4) * 12 + W) % W;
      const sy = HUD_H + ((i * 39 + animTime * (5 + (i % 3) * 3)) % (TRAY_Y - HUD_H - 10));
      const bright = (i + Math.floor(animTime * 2)) % 4 === 0;
      rect(ctx, Math.round(sx), Math.round(sy), bright ? 2 : 1, bright ? 2 : 1, bright ? "#b8ffe0" : "#4f9a82");
    }
    const plantPalette = { g: "#1f5a48", G: "#2f8a6c", s: "#163f34", p: "#3f8a79", P: "#7ff0c4" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 18 + col * 62 + (row % 2 ? 12 : 0);
        const py = 42 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#1d5145");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#1d5145");
  };

  const drawArborBackground = (ctx) => {
    clear(ctx, "#0b0718");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 19) {
      rect(ctx, 0, y, W, 19, row % 2 === 0 ? "#120c26" : "#160f2e");
      rect(ctx, 0, y + 18, W, 1, "#261a48");
    }
    // Moonlit water shafts below the roots.
    rect(ctx, 0, 150, W, 56, "rgba(110,90,190,0.07)");
    for (let i = 0; i < 5; i++) {
      const ry = 154 + i * 10;
      const off = Math.round(Math.sin(animTime * 1.1 + i * 1.7) * 12);
      rect(ctx, 40 + off, ry, 240, 1, i % 2 === 0 ? "#3a2a66" : "#2a1e4e");
    }
    // Gnarled arbor roots/trunks framing the lane.
    for (let i = 0; i < 7; i++) {
      const side = i % 2 === 0 ? 0 : W - 14;
      rect(ctx, side, HUD_H + i * 22, 14, 22, i % 2 === 0 ? "#1f1438" : "#211640");
      rect(ctx, side + (i % 2 === 0 ? 10 : 2), HUD_H + i * 22 + 6, 8, 2, "#35245c");
    }
    // Floating briar lights.
    for (let i = 0; i < 18; i++) {
      const sx = (i * 47 + 31 + Math.sin(animTime * 0.6 + i * 1.2) * 10 + W) % W;
      const sy = HUD_H + ((i * 35 + animTime * (4 + (i % 4) * 2)) % 122);
      const twinkle = (i + Math.floor(animTime * 2.4)) % 5 === 0;
      if (twinkle || i % 3 === 0) {
        rect(ctx, Math.round(sx), Math.round(sy), twinkle ? 2 : 1, twinkle ? 2 : 1, twinkle ? "#d6a4ff" : "#7a5ab8");
      }
    }
    const plantPalette = { g: "#2a1f4e", G: "#46307a", s: "#1c1438", p: "#6f4aa8", P: "#d6a4ff" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col + 1) % 3;
        const px = 22 + col * 62 + (row % 2 ? 10 : 0);
        const py = 42 + row * 39;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#39265c");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#39265c");
  };

  const drawTerraceBackground = (ctx) => {
    clear(ctx, "#0a1c19");
    // Misty terrace bands stepping down toward the tray.
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 24) {
      rect(ctx, 0, y, W, 24, row % 2 === 0 ? "#0f2621" : "#122d26");
      rect(ctx, 0, y + 23, W, 1, "#1c3e34");
    }
    // Pale marsh mist bands.
    rect(ctx, 0, 58, W, 8, "rgba(160,230,210,0.06)");
    rect(ctx, 0, 112, W, 6, "rgba(160,230,210,0.05)");
    rect(ctx, 0, 162, W, 7, "rgba(160,230,210,0.05)");
    // Stepped stone terrace edges and puddles.
    for (let i = 0; i < 4; i++) {
      const tx = 12 + i * 78;
      const ty = 138 + (i % 2) * 20;
      rect(ctx, tx, ty, 62, 3, "#274a3e");
      rect(ctx, tx + 4, ty + 4, 50, 2, "#356657");
      const glint = Math.floor(animTime * 2 + i) % 3 === 0;
      rect(ctx, tx + 12, ty - 8, 32, 2, glint ? "#8ff0d0" : "#3f7566");
      rect(ctx, tx + 20, ty - 5, 16, 1, "#5aa18c");
    }
    // Rain streaks (deterministic, time-based).
    for (let i = 0; i < 22; i++) {
      const rx = (i * 67 + Math.floor(animTime * 34 + i * 11)) % W;
      const ry = HUD_H + ((i * 43 + Math.floor(animTime * 70 + i * 17)) % (TRAY_Y - HUD_H - 12));
      rect(ctx, rx, ry, 1, 4, i % 3 === 0 ? "rgba(170,240,220,0.35)" : "rgba(120,190,170,0.22)");
    }
    // Reeds framing the lane.
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? 2 : W - 7;
      const ry = HUD_H + i * 16;
      rect(ctx, side, ry, 3, 18, i % 3 === 0 ? "#2f6b58" : "#234f44");
      rect(ctx, side + (i % 2 === 0 ? 2 : -2), ry + 4, 2, 5, "#6fbf9a");
    }
    const plantPalette = { g: "#1f5a48", G: "#2f8a70", s: "#153f34", p: "#3f8a79", P: "#7ff0d0" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col + 1) % 3;
        const px = 20 + col * 62 + (row % 2 ? 10 : 0);
        const py = 40 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#1f5145");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#1f5145");
  };

  const drawSluiceBackground = (ctx) => {
    clear(ctx, "#0b1a10");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#102414" : "#132b18");
      rect(ctx, 0, y + 21, W, 1, "#234522");
    }
    // Sluice water channels with golden-green reflections.
    for (let i = 0; i < 4; i++) {
      const cy = 84 + i * 28;
      rect(ctx, 0, cy, W, 14, i % 2 === 0 ? "#163a30" : "#123228");
      const off = Math.round(Math.sin(animTime * 1.3 + i * 1.1) * 14);
      rect(ctx, 20 + off, cy + 3, 80, 1, "#4f9a80");
      rect(ctx, 180 - off, cy + 8, 96, 1, "#3f806a");
      rect(ctx, 90 + off, cy + 6, 42, 1, "#7fd6b0");
    }
    // Wooden sluice gates left and right.
    for (const gx of [4, 300]) {
      rect(ctx, gx, HUD_H, 16, 168, "#2f2516");
      rect(ctx, gx + 2, HUD_H, 2, 168, "#5a4528");
      for (let gy = HUD_H + 8; gy < TRAY_Y; gy += 22) {
        rect(ctx, gx, gy, 16, 3, "#6f5630");
      }
    }
    // Lily pads and small lotus lights.
    for (let i = 0; i < 9; i++) {
      const lx = 34 + ((i * 71 + 19) % (W - 68));
      const ly = 78 + ((i * 37 + 11) % 110);
      rect(ctx, lx, ly, 12, 4, i % 2 === 0 ? "#2f7a4c" : "#266340");
      rect(ctx, lx + 3, ly - 2, 7, 2, "#4f9a66");
      if (i % 3 === 0) {
        const glow = Math.floor(animTime * 3 + i) % 2 === 0;
        rect(ctx, lx + 4, ly - 5, 4, 3, glow ? "#ffd27f" : "#e0a85a");
        rect(ctx, lx + 5, ly - 6, 2, 1, "#fff3c2");
      }
    }
    const plantPalette = { g: "#2a5f34", G: "#418a4c", s: "#1c4424", p: "#7a8a2f", P: "#ffd27f" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const variant = (row + col * 2) % 3;
        const px = 48 + col * 62 + (row % 2 ? 12 : 0);
        const py = 42 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#3a5a24");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#3a5a24");
  };

  const drawReedBackground = (ctx) => {
    clear(ctx, "#0d0a1e");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 20) {
      rect(ctx, 0, y, W, 20, row % 2 === 0 ? "#130f29" : "#171330");
      rect(ctx, 0, y + 19, W, 1, "#2a2050");
    }
    // Moonlit marsh water shimmer.
    rect(ctx, 0, 144, W, 62, "rgba(80,110,190,0.08)");
    for (let i = 0; i < 5; i++) {
      const ry = 150 + i * 11;
      const off = Math.round(Math.sin(animTime * 1.2 + i * 1.5) * 16);
      rect(ctx, 34 + off, ry, 252, 1, i % 2 === 0 ? "#3a3470" : "#28225a");
    }
    // Drowned reed crown silhouettes framing the arena.
    for (let i = 0; i < 9; i++) {
      const side = i % 2 === 0 ? 0 : W - 12;
      const rx = side + (i % 2 === 0 ? i * 2 : -(i * 2));
      const ry = HUD_H + i * 18;
      rect(ctx, rx, ry, 7, 20, i % 3 === 0 ? "#22183f" : "#1b1233");
      rect(ctx, rx + 2, ry + 4, 3, 2, "#4a3478");
    }
    // Giant lotus halo behind the boss area.
    for (let i = 0; i < 6; i++) {
      const px = 118 + i * 17;
      const py = 62 + Math.round(Math.sin(animTime * 1.4 + i * 0.9) * 3);
      rect(ctx, px, py, 9, 12, i % 2 === 0 ? "#3a1f55" : "#4f2a70");
      rect(ctx, px + 2, py + 2, 5, 4, "#7a4aa8");
    }
    // Fireflies drifting over the marsh.
    for (let i = 0; i < 18; i++) {
      const sx = (i * 57 + 21 + Math.sin(animTime * 0.6 + i * 1.3) * 11 + W) % W;
      const sy = HUD_H + ((i * 37 + animTime * (4 + (i % 3) * 3)) % 122);
      const twinkle = (i + Math.floor(animTime * 2.2)) % 4 === 0;
      rect(ctx, Math.round(sx), Math.round(sy), twinkle ? 2 : 1, twinkle ? 2 : 1, twinkle ? "#ff9ed6" : "#7a5ab8");
    }
    const plantPalette = { g: "#2f2458", G: "#4a3a86", s: "#1e163e", p: "#8a4aa8", P: "#ff9ed6" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col) % 3;
        const px = 18 + col * 62 + (row % 2 ? 12 : 0);
        const py = 42 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#3f2360");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#3f2360");
  };

  const drawGatehouseBackground = (ctx) => {
    clear(ctx, "#140a12");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#1a0c16" : "#20101b");
      rect(ctx, 0, y + 21, W, 1, "#3a1a2a");
    }
    // Obsidian wall blocks.
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 8; c++) {
        const bx = c * 42 + (r % 2 ? 12 : 0);
        const by = 30 + r * 34;
        rect(ctx, bx, by, 40, 32, (r + c) % 2 === 0 ? "#211019" : "#1b0d15");
        rect(ctx, bx + 2, by + 2, 36, 1, "#3a1f2c");
      }
    }
    // Central thorn gate bars.
    for (let i = 0; i < 7; i++) {
      const bx = 112 + i * 16;
      rect(ctx, bx, 70, 4, 120, i % 2 === 0 ? "#3a141e" : "#551c2c");
      rect(ctx, bx + (i % 2 === 0 ? 1 : 2), 70, 1, 120, "#7a2a3e");
    }
    rect(ctx, 108, 112, 108, 5, "#551c2c");
    rect(ctx, 108, 154, 108, 5, "#551c2c");
    // Braziers with flickering embers.
    for (const [bx, i] of [[56, 0], [264, 1]]) {
      rect(ctx, bx - 6, 132, 12, 4, "#3a2418");
      rect(ctx, bx - 2, 136, 4, 20, "#25150f");
      const flick = Math.floor(animTime * 8 + i * 3) % 3;
      rect(ctx, bx - 5, 122 + flick, 10, 10, "#ff8a3c");
      rect(ctx, bx - 3, 119 + flick, 6, 8, "#ffd166");
      rect(ctx, bx - 2, 124 + flick, 3, 4, "#fff3c2");
    }
    // Embers rising.
    for (let i = 0; i < 16; i++) {
      const ex = (i * 69 + 13 + Math.sin(animTime * 0.8 + i) * 8 + W) % W;
      const ey = HUD_H + ((i * 41 + animTime * (14 + (i % 3) * 5)) % 130);
      rect(ctx, Math.round(ex), Math.round(ey), 2, 2, i % 3 === 0 ? "#ffe0a8" : "#ff7a4a");
    }
    const plantPalette = { g: "#4a2030", G: "#7a3048", s: "#2f1420", p: "#6f2a4a", P: "#ff8a6b" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const variant = (row + col * 2) % 3;
        const px = 26 + col * 72 + (row % 2 ? 12 : 0);
        const py = 46 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#511f30");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#511f30");
  };

  const drawGalleryBackground = (ctx) => {
    clear(ctx, "#100916");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 22) {
      rect(ctx, 0, y, W, 22, row % 2 === 0 ? "#150d1e" : "#1a1026");
      rect(ctx, 0, y + 21, W, 1, "#2f1b42");
    }
    // Colonnade arches with gilded thorn tracery.
    for (let i = 0; i < 4; i++) {
      const ax = 18 + i * 80;
      rect(ctx, ax, HUD_H, 10, 168, "#241430");
      rect(ctx, ax + 2, HUD_H, 2, 168, "#4a2a62");
      rect(ctx, ax + 8, HUD_H, 2, 82, "#3a204e");
      const archTop = 86;
      for (let k = 0; k < 8; k++) {
        const halfW = Math.round(Math.sqrt(Math.max(0, 64 - (k * 4) * (k * 4) / 4)));
        rect(ctx, ax + 10 - halfW, archTop + k * 3, halfW * 2, 2, "#3a2050");
      }
      const glow = Math.floor(animTime * 2.5 + i) % 3 === 0;
      rect(ctx, ax + 2, 122, 6, 12, glow ? "#ffd166" : "#a8742c");
      rect(ctx, ax + 4, 124, 2, 8, glow ? "#fff3c2" : "#e0a84a");
    }
    // Gallery floor with violet/gold inlay.
    rect(ctx, 0, 148, W, 58, "#120b1a");
    for (let i = 0; i < 5; i++) {
      const off = Math.round(Math.sin(animTime * 1 + i * 1.4) * 8);
      rect(ctx, 30 + off, 154 + i * 10, 260, 1, i % 2 === 0 ? "#4a2a62" : "#2f1b42");
    }
    // Hanging thorn banners.
    for (const [bx, c1, st] of [[58, "#7a2a4a", 0], [252, "#8a5a1c", 1]]) {
      const sway = Math.round(Math.sin(animTime * 1.6 + st * 2) * 2);
      rect(ctx, bx + sway, HUD_H, 18, 34, c1);
      rect(ctx, bx + sway + 2, HUD_H + 4, 14, 2, "#ffd166");
      rect(ctx, bx + sway + 6, HUD_H + 12, 6, 14, "#ffd166");
    }
    // Drifting golden motes.
    for (let i = 0; i < 14; i++) {
      const sx = (i * 61 + 23 + Math.sin(animTime * 0.6 + i * 1.2) * 10 + W) % W;
      const sy = HUD_H + ((i * 39 + animTime * (5 + (i % 3) * 3)) % 124);
      const twinkle = (i + Math.floor(animTime * 2.4)) % 4 === 0;
      rect(ctx, Math.round(sx), Math.round(sy), twinkle ? 2 : 1, twinkle ? 2 : 1, twinkle ? "#fff0a8" : "#a8742c");
    }
    const plantPalette = { g: "#3a2050", G: "#5a3278", s: "#241430", p: "#7a4a2a", P: "#ffd166" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col + 2) % 3;
        const px = 20 + col * 62 + (row % 2 ? 10 : 0);
        const py = 42 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#45254f");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#45254f");
  };

  const drawHeartwoodBackground = (ctx) => {
    clear(ctx, "#10060e");
    for (let row = 0, y = HUD_H; y < TRAY_Y; row++, y += 20) {
      rect(ctx, 0, y, W, 20, row % 2 === 0 ? "#160914" : "#1b0b19");
      rect(ctx, 0, y + 19, W, 1, "#351428");
    }
    // Glowing heartwood trunk and roots framing the throne.
    rect(ctx, 132, HUD_H, 56, 178, "#26101c");
    rect(ctx, 142, HUD_H, 6, 178, "#3f1a2c");
    rect(ctx, 172, HUD_H, 6, 178, "#3f1a2c");
    for (let i = 0; i < 6; i++) {
      const side = i % 2 === 0 ? 0 : W - 18;
      const ry = 36 + i * 26;
      rect(ctx, side, ry, 18, 26, i % 2 === 0 ? "#2a1020" : "#22101e");
      rect(ctx, side + (i % 2 === 0 ? 12 : 2), ry + 8, 8, 3, "#4a1c34");
      rect(ctx, side + (i % 2 === 0 ? 6 : 6), ry + 14, 6, 2, "#6f2a48");
    }
    // Heartseed glow pulsing behind the final boss.
    const pulse = 0.5 + 0.5 * Math.sin(animTime * 2.2);
    const halo = Math.round(20 + pulse * 8);
    rect(ctx, W / 2 - halo, 62 - Math.round(halo * 0.6), halo * 2, Math.round(halo * 1.2), "rgba(255,92,138,0.10)");
    rect(ctx, W / 2 - 12, 54, 24, 24, "#5a1838");
    rect(ctx, W / 2 - 8, 50, 16, 20, pulse > 0.5 ? "#ff5c8a" : "#a8325c");
    rect(ctx, W / 2 - 4, 54, 8, 12, pulse > 0.5 ? "#ffd166" : "#ff9a3c");
    // Thorn arches across the top.
    for (let i = 0; i < 10; i++) {
      const x = 10 + i * 32;
      const h = 10 + (i % 3) * 4;
      rect(ctx, x, HUD_H, 4, h, "#3a1228");
      rect(ctx, x + 2, HUD_H + h - 3, 8, 2, "#6f2a48");
    }
    // Falling crimson petals and gold embers.
    for (let i = 0; i < 20; i++) {
      const sx = (i * 53 + 17 + Math.sin(animTime * 0.9 + i * 1.4) * 12 + W) % W;
      const sy = HUD_H + ((i * 41 + animTime * (9 + (i % 3) * 5)) % 130);
      const gold = i % 4 === 0;
      rect(ctx, Math.round(sx), Math.round(sy), gold ? 1 : 2, gold ? 1 : 2, gold ? "#ffd166" : "#ff5c8a");
    }
    const plantPalette = { g: "#3a1428", G: "#632040", s: "#240c1a", p: "#7a2a4a", P: "#ff5c8a" };
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        const variant = (row * 2 + col + 1) % 3;
        const px = 22 + col * 62 + (row % 2 ? 10 : 0);
        const py = 42 + row * 38;
        if (variant === 0) drawSprite(ctx, SPR_PLANT_A, plantPalette, px, py);
        else if (variant === 1) drawSprite(ctx, SPR_PLANT_B, plantPalette, px, py);
        else drawSprite(ctx, SPR_PLANT_C, plantPalette, px, py);
      }
    }
    rect(ctx, LANE_MIN - 8, HUD_H + 2, 2, 170, "#56203e");
    rect(ctx, LANE_MAX + 6, HUD_H + 2, 2, 170, "#56203e");
  };

  const drawTray = (ctx, cfg) => {
    rect(ctx, 0, TRAY_Y, W, H - TRAY_Y, cfg.trayBg);
    rect(ctx, 0, TRAY_Y, W, 2, cfg.trayEdge);
    rect(ctx, 0, TRAY_Y + 2, W, 1, cfg.trayEdge2);
    for (const s of seedlings) {
      rect(ctx, s.x - 26, TRAY_Y + 8, 52, 24, cfg.slotBg);
      rect(ctx, s.x - 26, TRAY_Y + 8, 52, 1, cfg.slotTop);
    }
  };

  const drawBackground = (ctx, cfg) => {
    if (cfg.id === "sprout") drawSproutBackground(ctx, cfg);
    else if (cfg.id === "mushroom") drawHollowBackground(ctx);
    else if (cfg.id === "trellis") drawEmberBackground(ctx);
    else if (cfg.id === "court") drawCourtBackground(ctx);
    else if (cfg.id === "arbor") drawArborBackground(ctx);
    else if (cfg.id === "terrace") drawTerraceBackground(ctx);
    else if (cfg.id === "sluice") drawSluiceBackground(ctx);
    else if (cfg.id === "reed") drawReedBackground(ctx);
    else if (cfg.id === "gatehouse") drawGatehouseBackground(ctx);
    else if (cfg.id === "gallery") drawGalleryBackground(ctx);
    else if (cfg.id === "heartwood") drawHeartwoodBackground(ctx);
    else drawGlasshouseBackground(ctx);
    drawTray(ctx, cfg);
  };

  const drawSeedling = (ctx, s, cfg) => {
    const bx = s.x;
    const by = s.y;
    rect(ctx, bx - 10, by - 4, 20, 4, "#3a2416");
    rect(ctx, bx - 7, by - 6, 14, 2, "#523420");
    if (s.alive) {
      const sway = Math.floor(animTime * 3 + s.seedPhase) % 2;
      // Short stem from the soil up into the leaves.
      rect(ctx, bx - 1, by - 12, 2, 9, cfg.seedPal.L);
      rect(ctx, bx - 1, by - 12, 1, 5, cfg.seedPal.l);
      drawSprite(ctx, SPR_SEED_SPROUT, cfg.seedPal, bx - 4 + sway, by - 21);
      rect(ctx, bx - 1, by - 23, 3, 3, "#f4ef9a");
      rect(ctx, bx, by - 22, 1, 1, "#e08a3a");
      rect(ctx, bx - 3, by - 15, 2, 1, "#9cf08a");
      rect(ctx, bx + 2, by - 17, 2, 1, "#9cf08a");
      if (s.reviveFlash > 0 && Math.floor(s.reviveFlash * 18) % 2 === 0) {
        rect(ctx, bx - 8, by - 22, 16, 2, "#fff3a0");
      }
    } else {
      drawSprite(ctx, SPR_SEED_DEAD, PAL_SEED_DEAD, bx - 4, by - 20);
      rect(ctx, bx - 1, by - 12, 2, 9, "#4a3624");
      if (s.eatFlash > 0 && Math.floor(s.eatFlash * 20) % 2 === 0) {
        rect(ctx, bx - 8, by - 16, 16, 2, "#ffb36b");
      }
    }
  };

  const drawChains = (ctx, cfg) => {
    for (const chain of chains) {
      if (chain.dead || chain.segs.length === 0) continue;
      const segs = chain.segs;
      const bob = Math.round(Math.sin(chain.wiggle + animTime * 5) * 1);
      let bodyPal = PAL_BODY;
      let headPal = PAL_HEAD;
      if (chain.tint === "l2") {
        bodyPal = PAL_BODY_L2;
        headPal = PAL_HEAD_L2;
      } else if (chain.tint === "w3") {
        bodyPal = PAL_BODY_W3;
        headPal = PAL_HEAD_W3;
      } else if (chain.tint === "w4") {
        bodyPal = PAL_BODY_W4;
        headPal = PAL_HEAD_W4;
      }
      for (let i = segs.length - 1; i >= 1; i--) {
        const s = segs[i];
        const x = Math.round(s.x) - 4;
        const y = Math.round(s.y) - 3 + (i % 2 === 0 ? bob : -bob);
        let pal = s.flash > 0 ? PAL_BODY_FLASH : s.armored ? PAL_BODY_ARMOR : bodyPal;
        drawSprite(ctx, SPR_BODY, pal, x, y);
        if (s.armored && s.flash <= 0) {
          // Riveted shell cap marks a shielded joint.
          rect(ctx, x + 1, y, 6, 1, "#d3e6f2");
          rect(ctx, x + 3, y + 3, 1, 1, "#ffd166");
          rect(ctx, x + 4, y + 3, 1, 1, "#ffd166");
        }
      }
      const head = segs[0];
      const hx = Math.round(head.x) - 6;
      const hy = Math.round(head.y) - 4 + bob;
      let hPal = headPal;
      if (head.flash > 0) hPal = PAL_HEAD_FLASH;
      else if (head.armored) hPal = PAL_HEAD_ARMOR;
      drawSprite(ctx, SPR_HEAD, hPal, hx, hy, chain.dir < 0);
      if (head.armored && head.flash <= 0) {
        rect(ctx, hx + 2, hy - 1, 8, 2, "#d3e6f2");
        rect(ctx, hx + 5, hy - 2, 2, 1, "#ffd166");
      }
      if (!chain.ground) {
        rect(ctx, hx + (chain.dir < 0 ? 9 : 1), hy - 2, 1, 1, "#ffd76b");
      }
    }
  };

  const drawBugs = (ctx) => {
    for (const bug of bugs) {
      if (bug.dead) continue;
      if (bug.kind === "beetle") {
        const pal =
          bug.flash > 0
            ? PAL_BEETLE_FLASH
            : bug.tint === "l2"
            ? PAL_BEETLE_L2
            : bug.tint === "w3"
            ? PAL_BEETLE_W3
            : bug.tint === "w4"
            ? PAL_BEETLE_W4
            : PAL_BEETLE;
        const x = Math.round(bug.x) - 8;
        const y = Math.round(bug.y) - 6;
        rect(ctx, x + 2, y + 12, 12, 2, "rgba(0,0,0,0.28)");
        drawSprite(ctx, SPR_BEETLE, pal, x, y, bug.dir < 0);
        if (bug.hp < bug.maxHp && bug.flash <= 0) {
          rect(ctx, x + 7, y + 4, 1, 3, "#0d1722");
        }
      } else if (bug.kind === "burrower") {
        if (bug.state === "burrow") {
          const bob = Math.round(Math.sin(animTime * 14 + bug.phase) * 1);
          drawMound(ctx, Math.round(bug.x), Math.round(bug.y) + bob);
          const flicker = Math.floor(animTime * 12) % 2 === 0;
          if (flicker) rect(ctx, Math.round(bug.x) - 1, Math.round(bug.y) - 7, 2, 3, "#ffd166");
        } else {
          const pal = bug.flash > 0 ? PAL_BURROWER_FLASH : PAL_BURROWER;
          const x = Math.round(bug.x) - 7;
          const y = Math.round(bug.y) - 5 + Math.round(Math.sin(bug.phase) * 1);
          drawSprite(ctx, SPR_BURROWER, pal, x, y, bug.dir < 0);
          if (bug.hp < bug.maxHp && bug.flash <= 0) {
            rect(ctx, x + 5, y + 2, 1, 2, "#3a1c24");
          }
        }
      } else if (bug.kind === "aphid") {
        const pal =
          bug.flash > 0
            ? PAL_APHID_FLASH
            : bug.tint === "night"
            ? PAL_APHID_NIGHT
            : bug.tint === "w3"
            ? PAL_APHID_W3
            : bug.tint === "w4"
            ? PAL_APHID_W4
            : PAL_APHID;
        const x = Math.round(bug.x) - 4;
        const y = Math.round(bug.y) - 4 + Math.round(Math.sin(bug.phase * 1.4) * 1);
        drawSprite(ctx, SPR_APHID, pal, x, y, bug.vx < 0);
        if (!bug.ground) {
          rect(ctx, x + 1, y - 1, 2, 1, "#ffffff");
          rect(ctx, x + 6, y - 1, 2, 1, "#ffffff");
        }
      }
    }
  };

  const drawBoss = (ctx) => {
    if (!boss || boss.dead) return;
    const flash = boss.hitFlash > 0;
    const bob = Math.round(Math.sin(boss.wiggle * 1.7) * 1);
    if (boss.kind === "rival") {
      const rx = Math.round(boss.x) - 18;
      const ry = Math.round(boss.y) - 14 + bob;
      if (boss.variant === "mirewing") {
        const pal = flash ? PAL_MIREWING_FLASH : PAL_MIREWING;
        rect(ctx, rx + 4, ry + 30, 28, 3, "rgba(0,0,0,0.32)");
        drawSprite(ctx, SPR_MIREWING, pal, rx, ry, boss.dir < 0, 2);
        if (boss.enraged && !flash) {
          const sparkle = Math.floor(animTime * 10) % 2 === 0;
          rect(ctx, rx + (boss.dir < 0 ? 8 : 24), ry - 4, 3, 3, sparkle ? "#fff05a" : "#8ff0d0");
        }
        return;
      }
      const gold = boss.variant === "rivalGold";
      const pal = flash
        ? gold
          ? PAL_RIVAL_GOLD_FLASH
          : PAL_RIVAL_FLASH
        : gold
        ? PAL_RIVAL_GOLD
        : PAL_RIVAL;
      rect(ctx, rx + 6, ry + 30, 24, 3, "rgba(0,0,0,0.32)");
      drawSprite(ctx, SPR_RIVAL, pal, rx, ry, boss.dir < 0, 2);
      if (gold && !flash) {
        rect(ctx, rx + (boss.dir < 0 ? 6 : 22), ry - 2, 8, 2, "#ffe27a");
        rect(ctx, rx + (boss.dir < 0 ? 9 : 25), ry - 4, 2, 2, "#fff6c2");
      }
      if (boss.enraged && !flash) {
        const sparkle = Math.floor(animTime * 10) % 2 === 0;
        rect(ctx, rx + (boss.dir < 0 ? 8 : 24), ry - 4, 3, 3, sparkle ? "#fff05a" : "#ff7ab0");
      }
      return;
    }
    let pal;
    if (flash) pal = PAL_QUEEN_FLASH;
    else if (boss.variant === "briar") pal = boss.enraged ? PAL_BRIAR_ENRAGED : PAL_BRIAR;
    else if (boss.variant === "lotus") pal = boss.enraged ? PAL_LOTUS_ENRAGED : PAL_LOTUS;
    else if (boss.variant === "gloam") pal = boss.enraged ? PAL_GLOAM_ENRAGED : PAL_GLOAM;
    else pal = boss.enraged ? PAL_QUEEN_ENRAGED : PAL_QUEEN;
    for (let i = boss.segs.length - 1; i >= 0; i--) {
      const seg = boss.segs[i];
      drawSprite(ctx, SPR_QUEEN_BODY, pal, Math.round(seg.x) - 6, Math.round(seg.y) - 3 + (i % 2 ? 1 : 0));
    }
    const hx = Math.round(boss.x) - 9;
    const hy = Math.round(boss.y) - 7 + bob;
    rect(ctx, hx + 3, hy + 18, 12, 2, "rgba(0,0,0,0.32)");
    if (boss.variant === "lotus" && !flash) {
      // Lotus petals fan out around the tyrant's crown.
      const petals = ["#ff9ed6", "#ffd166", "#8ff0d0"];
      for (let i = 0; i < 3; i++) {
        rect(ctx, hx - 6 + i * 2, hy - 2 - i, 5, 3, petals[i]);
        rect(ctx, hx + 13 + i * 2, hy - 2 - i, 5, 3, petals[(i + 1) % 3]);
      }
    }
    if (boss.variant === "gloam" && !flash) {
      // Obsidian crown spikes and phase orbs.
      for (let i = 0; i < 4; i++) {
        rect(ctx, hx + 2 + i * 4, hy - 5 - (i % 2), 2, 5, "#ffd166");
      }
      const phase = boss.phase || 1;
      for (let i = 0; i < phase; i++) {
        const orbCol = i === 0 ? "#ffd166" : i === 1 ? "#ff8a3c" : "#ff5c8a";
        rect(ctx, hx + 4 + i * 6, hy + 23, 4, 4, orbCol);
        rect(ctx, hx + 5 + i * 6, hy + 24, 2, 2, "#fff6c2");
      }
    }
    drawSprite(ctx, SPR_QUEEN_HEAD, pal, hx, hy, boss.dir < 0);
    if (boss.enraged && !flash) {
      const sparkle = Math.floor(animTime * 10) % 2 === 0;
      rect(ctx, hx + (boss.dir < 0 ? 3 : 14), hy - 3, 2, 2, sparkle ? "#fff05a" : "#ff7ab0");
      rect(ctx, hx + 8, hy - 2, 2, 1, "#ff7ab0");
    }
  };

  const drawMushrooms = (ctx) => {
    for (const m of mushrooms) {
      if (m.dead) continue;
      const pal = m.hitFlash > 0 ? MUSHROOM_FLASH : MUSHROOM_PALS[m.variant % MUSHROOM_PALS.length];
      rect(ctx, Math.round(m.x) - 10, Math.round(m.y) + 8, 20, 3, "rgba(0,0,0,0.28)");
      drawSprite(ctx, SPR_MUSHROOM, pal, Math.round(m.x) - 10, Math.round(m.y) - 7, false, 1);
      if (m.hp < m.maxHp && m.hitFlash <= 0) {
        rect(ctx, Math.round(m.x) - 2, Math.round(m.y) - 4, 1, 5, "#2a1a1a");
        rect(ctx, Math.round(m.x) - 1, Math.round(m.y), 3, 1, "#2a1a1a");
      }
    }
  };

  const drawBlooms = (ctx) => {
    for (const bl of blooms) {
      if (bl.dead) continue;
      const bx = Math.round(bl.x);
      const by = Math.round(bl.y) + Math.round(Math.sin(bl.age * 3.2 + bl.phase) * 1);
      const pulse = Math.floor(bl.age * 4 + bl.phase) % 2 === 0;
      if (pulse) {
        rect(ctx, bx - 8, by - 6, 16, 12, "rgba(255,225,120,0.16)");
        rect(ctx, bx - 6, by - 8, 12, 16, "rgba(255,225,120,0.16)");
      }
      rect(ctx, bx - 1, by - 10, 2, 2, pulse ? "#fff6c2" : "#ffd166");
      rect(ctx, bx - 3, by + 6, 6, 2, "#2c1a12");
      drawSprite(ctx, SPR_BLOOM, PAL_BLOOM, bx - 4, by - 5);
      rect(ctx, bx - 1, by - 1, 2, 2, "#fff8cc");
    }
  };

  const drawHazards = (ctx) => {
    for (const h of hazards) {
      if (h.dead) continue;
      const hx = Math.round(h.x);
      const hy = Math.round(h.y);
      // Splash warning over the targeted seed tray.
      if (h.y > 130) {
        const blink = Math.floor(animTime * 12) % 2 === 0;
        const tx = Math.round(clamp(h.targetX, 14, W - 14));
        rect(ctx, tx - 4, TRAY_Y - 10, 8, 2, blink ? "#ffd166" : "#8a5ac0");
        rect(ctx, tx - 1, TRAY_Y - 14, 2, 4, blink ? "#ffd166" : "#8a5ac0");
      }
      rect(ctx, hx - 1, hy - 10, 2, 6, "rgba(192,132,252,0.45)");
      rect(ctx, hx - 3, hy - 4, 6, 7, "#7b3fb0");
      rect(ctx, hx - 2, hy - 3, 4, 5, "#c084fc");
      rect(ctx, hx - 1, hy - 2, 2, 2, "#fff6c2");
      rect(ctx, hx - 4, hy - 1, 2, 2, "#ffd166");
    }
  };

  const drawPickups = (ctx) => {
    for (const p of pickups) {
      if (p.dead) continue;
      const def = PICKUP_MAP[p.type];
      if (!def) continue;
      const px = Math.round(p.x);
      const py = Math.round(p.y) + Math.round(Math.sin(p.age * 4 + p.phase) * 1);
      const pulse = Math.floor(p.age * 5) % 2 === 0;
      rect(ctx, px - 7, py - 7, 14, 14, "rgba(255,255,255,0.10)");
      rect(ctx, px - 6, py - 6, 12, 12, pulse ? "#fff6c2" : def.color);
      rect(ctx, px - 5, py - 5, 10, 10, "#0e1c18");
      rect(ctx, px - 4, py - 4, 8, 8, "rgba(255,255,255,0.06)");
      // Icon.
      if (p.type === "triple") {
        rect(ctx, px - 4, py - 1, 2, 2, def.color);
        rect(ctx, px - 1, py - 4, 2, 2, def.color);
        rect(ctx, px + 2, py - 1, 2, 2, def.color);
      } else if (p.type === "rapid") {
        rect(ctx, px, py - 4, 2, 3, def.color);
        rect(ctx, px - 2, py - 1, 3, 3, def.color);
        rect(ctx, px - 1, py + 2, 2, 2, def.color);
      } else if (p.type === "shield") {
        rect(ctx, px - 3, py - 2, 7, 2, def.color);
        rect(ctx, px - 2, py, 5, 2, def.color);
        rect(ctx, px - 1, py + 2, 3, 2, def.color);
      } else if (p.type === "honey") {
        rect(ctx, px - 1, py - 4, 2, 2, def.color);
        rect(ctx, px - 2, py - 2, 4, 4, def.color);
        rect(ctx, px - 1, py + 2, 2, 1, def.color);
      } else if (p.type === "double") {
        rect(ctx, px - 4, py - 3, 2, 7, def.color);
        rect(ctx, px + 2, py - 3, 2, 7, def.color);
        rect(ctx, px - 2, py - 1, 1, 2, def.color);
        rect(ctx, px, py + 1, 1, 2, def.color);
      } else if (p.type === "repair") {
        rect(ctx, px - 1, py - 4, 2, 8, def.color);
        rect(ctx, px - 4, py - 1, 8, 2, def.color);
      }
    }
  };

  const drawShieldAura = (ctx) => {
    if (active.shield <= 0) return;
    const alpha = shieldFlash > 0 ? 0.5 : 0.28 + 0.08 * Math.sin(animTime * 5);
    rect(ctx, 0, TRAY_Y - 2, W, 2, `rgba(110,231,183,${alpha.toFixed(3)})`);
    rect(ctx, 0, TRAY_Y, W, 3, "rgba(110,231,183,0.12)");
    for (const s of seedlings) {
      if (!s.alive) continue;
      for (let k = 0; k < 3; k++) {
        const ang = animTime * 2.4 + k * 2.094 + s.x * 0.03;
        const lx = s.x + Math.cos(ang) * 13;
        const ly = s.y - 14 + Math.sin(ang) * 4;
        rect(ctx, Math.round(lx) - 2, Math.round(ly), 4, 2, "#6ee7b7");
        rect(ctx, Math.round(lx) - 1, Math.round(ly) - 1, 2, 1, "#c8ffe6");
      }
    }
    if (shieldFlash > 0) {
      const bright = Math.floor(shieldFlash * 20) % 2 === 0;
      if (bright) rect(ctx, 0, TRAY_Y - 3, W, 3, "#b8ffe0");
    }
  };

  const drawHoneyAura = (ctx) => {
    if (active.honey <= 0) return;
    rect(ctx, 0, HUD_H, W, TRAY_Y - HUD_H - 4, "rgba(255,180,60,0.05)");
    for (let i = 0; i < 7; i++) {
      const x = (i * 47 + 23 + Math.sin(animTime * 0.7 + i) * 8 + W) % W;
      const y = HUD_H + ((i * 37 + animTime * 18) % (TRAY_Y - HUD_H - 12));
      rect(ctx, Math.round(x), Math.round(y), 2, 3, "rgba(255,190,80,0.55)");
      rect(ctx, Math.round(x), Math.round(y), 1, 1, "#fff0b0");
    }
  };

  const drawPlayer = (ctx) => {
    const px = Math.round(player.x) - 7;
    const py = Math.round(player.y) - 7;
    rect(ctx, px + 2, py + 13, 10, 2, "rgba(0,0,0,0.35)");
    drawSprite(ctx, SPR_PLAYER, PAL_PLAYER, px, py);
    if (fireCooldown > BASE_FIRE_COOLDOWN * (active.rapid > 0 ? 0.45 : 1) - 0.06) {
      rect(ctx, px + 6, py - 5, 2, 4, active.triple > 0 ? "#9cf06b" : "#ffe27a");
      rect(ctx, px + 5, py - 7, 4, 2, "#fff6c2");
    }
    if (active.honey > 0) rect(ctx, px + 3, py + 14, 8, 1, "#ffb347");
  };

  const drawBullets = (ctx) => {
    for (const b of bullets) {
      if (b.dead) continue;
      const bx = Math.round(b.x) - 1;
      const by = Math.round(b.y) - 3;
      rect(ctx, bx - 1, by + 1, 4, 4, "rgba(255,240,120,0.25)");
      rect(ctx, bx, by, 2, 6, active.triple > 0 ? "#d7ff9a" : "#fff3a0");
      rect(ctx, bx, by + 1, 2, 2, active.triple > 0 ? "#8fe05a" : "#ffd84a");
    }
  };

  const drawParticles = (ctx) => {
    for (const p of particles) {
      const size = p.life < 0.15 ? Math.max(1, p.size - 1) : p.size;
      rect(ctx, Math.round(p.x), Math.round(p.y), size, size, p.color);
    }
  };

  const drawFloaters = (ctx) => {
    for (const f of floaters) {
      const alpha = f.life > 0 ? Math.min(1, f.life / 0.3) : 0;
      if (alpha <= 0) continue;
      text(ctx, f.text, f.x + 1, f.y + 1, {
        color: "rgba(8,18,14,0.7)",
        size: 7,
        align: "center",
      });
      text(ctx, f.text, f.x, f.y, {
        color: f.color,
        size: 7,
        align: "center",
      });
    }
  };

  const drawHUD = (ctx, cfg) => {
    const alive = aliveSeedlings();
    const total = totalSeedlings();
    rect(ctx, 0, 0, W, HUD_H, cfg.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, cfg.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, cfg.hudLine2);

    text(ctx, `SCORE ${Math.floor(score)}`, 5, 4, {
      color: active.double > 0 ? "#7fe3ff" : cfg.hudText,
      size: 8,
      align: "left",
    });
    const seedColor = alive <= 1 ? "#ff9b7a" : cfg.seedPal.l;
    text(ctx, `SEEDLINGS ${alive}/${total}`, W / 2, 4, {
      color: seedColor,
      size: 8,
      align: "center",
    });
    const pipStart = W - 8 - total * 8;
    for (let i = 0; i < total; i++) {
      const ix = pipStart + i * 8;
      const on = seedlings[i] ? seedlings[i].alive : i < alive;
      rect(ctx, ix, 6, 5, 5, on ? cfg.seedPal.l : "#2a3a3f");
      rect(ctx, ix + 1, 5, 3, 2, on ? "#d8ffc0" : "#2a3a3f");
      rect(ctx, ix + 2, 11, 1, 2, on ? cfg.seedPal.L : "#2a3a3f");
    }

    // Second row: active power-up timers, or the stage name.
    let drewBuff = false;
    let cx = 5;
    for (const def of PICKUP_DEFS) {
      if (def.type === "repair") continue;
      const t = active[def.type] || 0;
      if (t <= 0) continue;
      const label = `${def.tag} ${Math.ceil(t)}s`;
      text(ctx, label, cx, 14, { color: def.color, size: 7, align: "left" });
      cx += label.length * 4.3 + 6;
      drewBuff = true;
    }
    if (!drewBuff) {
      text(ctx, `W${cfg.world}-${cfg.stage} ${cfg.name}`, 5, 14, {
        color: cfg.hudMuted,
        size: 7,
        align: "left",
      });
    }
    if (cycle > 1) {
      text(ctx, `CYCLE ${cycle}`, W - 5, 14, {
        color: "#ffe27a",
        size: 7,
        align: "right",
      });
    }

    if (boss && !boss.dead) {
      const bw = 120;
      const bx = (W - bw) / 2;
      const by = HUD_H + 4;
      rect(ctx, bx - 2, by - 2, bw + 4, 9, "#08121a");
      rect(ctx, bx - 1, by - 1, bw + 2, 7, "#3a2540");
      const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
      const fw = Math.max(0, Math.round((bw - 2) * ratio));
      rect(ctx, bx, by, bw - 2, 5, "#2a1c2c");
      if (fw > 0) {
        const barCol =
          boss.kind === "rival"
            ? boss.variant === "mirewing"
              ? "#7ff0d0"
              : "#ffb347"
            : boss.variant === "briar"
            ? "#d6a4ff"
            : boss.variant === "lotus"
            ? "#ff9ed6"
            : boss.variant === "gloam"
            ? "#ff5c8a"
            : "#ff9ecb";
        rect(ctx, bx, by, fw, 5, barCol);
        rect(ctx, bx, by, fw, 2, "#fff0f8");
      }
      const bossLabel =
        (boss.maxPhase || 1) > 1
          ? `${boss.name} - PHASE ${boss.phase || 1}/${boss.maxPhase}`
          : boss.name;
      text(ctx, bossLabel, W / 2, HUD_H + 13, {
        color: boss.enraged ? "#ff7ab0" : "#ffd6ea",
        size: 7,
        align: "center",
      });
    }
  };

  const drawBanner = (ctx) => {
    const cfg = currentConfig();
    const panelY = 76;
    const panelH = 68;
    rect(ctx, 18, panelY + 3, 284, panelH, "rgba(0,0,0,0.35)");
    rect(ctx, 20, panelY, 280, panelH, cfg.bannerBg);
    rect(ctx, 20, panelY, 280, 2, cfg.accent);
    rect(ctx, 20, panelY + panelH - 2, 280, 2, cfg.accent);
    rect(ctx, 20, panelY, 2, panelH, cfg.accent);
    rect(ctx, 298, panelY, 2, panelH, cfg.accent);
    rect(ctx, 24, panelY + 4, 2, 2, "#fff6c2");
    rect(ctx, 294, panelY + 4, 2, 2, "#fff6c2");
    rect(ctx, 24, panelY + panelH - 6, 2, 2, "#fff6c2");
    rect(ctx, 294, panelY + panelH - 6, 2, 2, "#fff6c2");

    drawPixelText(ctx, `WORLD ${cfg.world}-${cfg.stage}`, W / 2, panelY + 8, 1, cfg.accent, "center");
    drawPixelText(ctx, cfg.name, W / 2, panelY + 19, 2, "#fff5cf", "center", "#12241c");
    text(ctx, cfg.introStory, W / 2, panelY + 39, {
      color: "#e8e0c0",
      size: 7,
      align: "center",
    });
    if (cycle > 1) {
      text(ctx, `CYCLE ${cycle} - ENEMY HP x${fmtMul(tuning.enemyHpMul)}  BONUS x${fmtMul(tuning.bonusMul)}`, W / 2, panelY + 49, {
        color: "#ffe27a",
        size: 6,
        align: "center",
      });
    }
    if (Math.floor(animTime * 4) % 2 === 0) {
      text(ctx, "GET READY", W / 2, panelY + (cycle > 1 ? 57 : 51), {
        color: cfg.accent,
        size: 7,
        align: "center",
      });
    }
  };

  const drawTitle = (ctx) => {
    clear(ctx, "#081218");
    // Dusk sky bands.
    const bands = ["#081218", "#0a1a1c", "#0d2320", "#102b24", "#122e26"];
    for (let i = 0; i < bands.length; i++) rect(ctx, 0, i * 16, W, 16, bands[i]);
    rect(ctx, 0, 80, W, H - 80, "#102c24");

    // Drifting fireflies behind the scene.
    for (const s of titleSparks) {
      const x = clamp((s.x + Math.sin(titleTime * s.speed + s.phase) * 10 + W) % W, 0, W - 3);
      const y = clamp(s.y + Math.sin(titleTime * s.speed * 0.8 + s.phase * 1.7) * 5, 1, 160);
      const twinkle = Math.floor(titleTime * 2.4 + s.phase) % 2 === 0;
      rect(ctx, Math.round(x), Math.round(y), twinkle ? 2 : 1, twinkle ? 2 : 1, s.color);
      if (twinkle) rect(ctx, Math.round(x) - 1, Math.round(y), 1, 1, "rgba(255,255,255,0.4)");
    }

    // Glasshouse scene frame.
    rect(ctx, 17, 66, 286, 96, "rgba(0,0,0,0.3)");
    rect(ctx, 18, 65, 284, 95, "#0b201c");
    for (let row = 0; row < 5; row++) {
      rect(ctx, 20, 67 + row * 16, 280, 16, row % 2 === 0 ? "#0c231e" : "#0e2720");
    }
    // Glass panes.
    for (let x = 52; x < 300; x += 36) {
      rect(ctx, x, 67, 1, 70, "#144034");
    }
    rect(ctx, 20, 108, 280, 1, "#144034");
    // Moon inside scene.
    for (let dy = -9; dy <= 9; dy++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 81 - dy * dy)));
      rect(ctx, 266 - half, 86 + dy, half * 2, 1, "#e8f2c8");
    }
    rect(ctx, 262, 82, 4, 3, "#c4d4a8");
    rect(ctx, 269, 90, 3, 2, "#c4d4a8");
    // Stars in the glass.
    rect(ctx, 88, 76, 1, 1, "#fff2b0");
    rect(ctx, 118, 90, 2, 2, "#b8e6ff");
    rect(ctx, 190, 74, 1, 1, "#fff2b0");
    rect(ctx, 204, 98, 1, 1, "#b8e6ff");

    // Scene ground bed.
    rect(ctx, 20, 132, 280, 26, "#17311f");
    rect(ctx, 20, 132, 280, 2, "#2c5a38");
    rect(ctx, 20, 152, 280, 6, "#241a12");
    for (let i = 0; i < 14; i++) {
      const gx = 24 + i * 20;
      rect(ctx, gx, 130 - (i % 2), 2, 3, "#2f6b3a");
      rect(ctx, gx + 4, 131, 1, 2, "#3f8a4a");
    }
    // Background plants.
    const tp = { g: "#235a3c", G: "#397a52", s: "#1c4830", p: "#5a3f6e", P: "#8a63a6" };
    drawSprite(ctx, SPR_PLANT_A, tp, 100, 124);
    drawSprite(ctx, SPR_PLANT_B, tp, 182, 123);
    drawSprite(ctx, SPR_PLANT_C, tp, 208, 124);
    // Seedlings in the title bed.
    const pal = { l: "#5fd35f", L: "#2f8f45" };
    for (let i = 0; i < 3; i++) {
      const sx = 134 + i * 26;
      const sway = Math.floor(titleTime * 2.6 + i) % 2;
      rect(ctx, sx - 1, 140, 2, 12, pal.L);
      drawSprite(ctx, SPR_SEED_SPROUT, pal, sx - 4 + sway, 132);
      rect(ctx, sx - 1, 130, 3, 3, "#f4ef9a");
      rect(ctx, sx, 131, 1, 1, "#e08a3a");
    }
    // Fern on the left.
    const fernBob = Math.sin(titleTime * 2.2) > 0.3 ? 1 : 0;
    rect(ctx, 50, 143, 26, 3, "rgba(0,0,0,0.3)");
    drawSprite(ctx, SPR_PLAYER, PAL_PLAYER, 48, 116 + fernBob, false, 2);
    rect(ctx, 44, 112, 4, 5, "rgba(255,220,120,0.25)");
    rect(ctx, 45, 113, 2, 3, "#ffe27a");
    // Gloombug crawler descending through the glass on the right.
    const gb = Math.round(Math.sin(titleTime * 1.6) * 2);
    const chainX = [280, 264, 246];
    const chainY = [75, 82, 92];
    for (let i = 2; i >= 0; i--) {
      drawSprite(ctx, SPR_BODY, PAL_BODY, chainX[i], chainY[i] + gb, true, 2);
    }
    drawSprite(ctx, SPR_HEAD, PAL_HEAD, 214, 104 + gb, true, 2);
    rect(ctx, 210, 108 + gb, 2, 2, "#ffd76b");
    // Fireflies inside the scene.
    for (let i = 0; i < 5; i++) {
      const fx = 64 + i * 46 + Math.sin(titleTime * 1.1 + i * 1.7) * 6;
      const fy = 116 + Math.sin(titleTime * 1.5 + i * 2.1) * 8;
      const on = (i + Math.floor(titleTime * 2)) % 3 !== 0;
      if (on) {
        rect(ctx, Math.round(fx), Math.round(fy), 2, 2, "#ffe9a6");
        rect(ctx, Math.round(fx) - 1, Math.round(fy) + 1, 1, 1, "#fff6c2");
      }
    }
    // Scene border.
    rect(ctx, 18, 65, 284, 2, "#3f8a6a");
    rect(ctx, 18, 158, 284, 2, "#3f8a6a");
    rect(ctx, 18, 65, 2, 95, "#3f8a6a");
    rect(ctx, 300, 65, 2, 95, "#3f8a6a");
    rect(ctx, 20, 67, 2, 2, "#9be564");
    rect(ctx, 298, 67, 2, 2, "#9be564");

    // Logo.
    drawPixelText(ctx, "GARDEN SIEGE", W / 2, 9, 3, "#fff0a8", "center", "#4a2c1a");
    // little leaves flanking the logo
    rect(ctx, 42, 22, 5, 2, "#7fdc4a");
    rect(ctx, 38, 20, 4, 2, "#5fbf3f");
    rect(ctx, 273, 22, 5, 2, "#7fdc4a");
    rect(ctx, 278, 20, 4, 2, "#5fbf3f");
    text(ctx, "SPLIT THE PESTS. SAVE FOUR WORLDS.", W / 2, 35, {
      color: "#9fe3aa",
      size: 8,
      align: "center",
    });
    text(ctx, "Gardener Fern guards the glasshouse", W / 2, 47, {
      color: "#e9e2c4",
      size: 7,
      align: "center",
    });
    text(ctx, "and beyond from the Gloombug brood. Save the seedlings!", W / 2, 56, {
      color: "#e9e2c4",
      size: 6,
      align: "center",
    });

    // Tier + cycle chip on title.
    rect(ctx, 20, 58, 280, 11, "rgba(8,18,24,0.88)");
    rect(ctx, 20, 58, 280, 1, "#ffe27a");
    const highestAscend = progressState.highestAscend;
    const titleChip =
      `TIER ${tierLabelForCycle(cycle)}  CYCLE ${cycle}` +
      (highestAscend > 0 ? `  ASCEND BEST ${highestAscend}` : "");
    text(ctx, titleChip, W / 2, 61, {
      color: "#ffe27a",
      size: 6,
      align: "center",
    });

    // Tier selector: EASY / MEDIUM / PRO+ / ASCEND.
    const tierY = 160;
    const tierH = 30;
    const tierGap = 4;
    const tierW = 71;
    const tierStartX = 12;
    rect(ctx, tierStartX - 3, tierY - 1, 4 * tierW + 3 * tierGap + 6, tierH + 2, "rgba(6,14,18,0.86)");
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const x = tierStartX + i * (tierW + tierGap);
      const selected = tier.key === selectedTierKey;
      const unlocked = tierUnlocked(tier.key);
      const cleared =
        tier.key === "ascend"
          ? highestAscend > 0
          : progressState.cleared.includes(tier.key);
      const targetCycle =
        tier.key === "ascend" ? ascendStartCycle(progressState) : standardTierCycle(tier.key);
      const bg = selected
        ? unlocked
          ? "#143a30"
          : "#351820"
        : unlocked
        ? "#0b1b16"
        : "#151018";
      const edge = selected
        ? unlocked
          ? "#ffe27a"
          : "#ff8a6b"
        : unlocked
        ? cleared
          ? "#9be564"
          : "#3f7a62"
        : "#4a2a30";
      rect(ctx, x, tierY, tierW, tierH, bg);
      rect(ctx, x, tierY, tierW, 1, edge);
      rect(ctx, x, tierY + tierH - 1, tierW, 1, edge);
      rect(ctx, x, tierY, 1, tierH, edge);
      rect(ctx, x + tierW - 1, tierY, 1, tierH, edge);
      text(ctx, tier.name, x + tierW / 2, tierY + 4, {
        color: selected ? "#fff6c2" : unlocked ? "#e8f4e0" : "#8a6d78",
        size: 7,
        align: "center",
      });
      let status;
      if (!unlocked) {
        status = "LOCK";
      } else if (tier.key === "ascend") {
        status =
          highestAscend > 0
            ? `★${highestAscend} C${targetCycle}`
            : `C${targetCycle}`;
      } else {
        status = `${cleared ? "★" : "☆"} C${targetCycle}`;
      }
      text(ctx, status, x + tierW / 2, tierY + 17, {
        color: !unlocked
          ? "#ff8a6b"
          : cleared
          ? "#ffe27a"
          : selected
          ? "#bff4d8"
          : "#7ea98b",
        size: 6,
        align: "center",
      });
    }

    text(ctx, "D-PAD MOVE   A FIRE   B WARD   X LANCE", W / 2, 192, {
      color: "#cfe3c8",
      size: 6,
      align: "center",
    });

    const blink = Math.floor(titleTime * 2.4) % 2 === 0;
    if (restoredCheckpoint) {
      const cp = restoredCheckpoint;
      const cpDef = LEVELS[cp.level - 1] || LEVELS[0];
      const selContinue = titleMenuSel === "continue";
      const selUnlocked = tierUnlocked(selectedTierKey);
      rect(ctx, 40, 200, 240, 12, selContinue ? "#143a30" : "#0b1b16");
      rect(ctx, 40, 200, 240, 1, selContinue ? "#9be564" : "#2f5a48");
      text(
        ctx,
        `${selContinue ? ">" : " "} CONTINUE  ${tierLabelForCycle(cp.cycle)} C${cp.cycle}  W${cp.world}-${cp.stage} ${cpDef.name}`,
        W / 2,
        203,
        { color: selContinue ? "#fff6c2" : "#7ea98b", size: 6, align: "center" },
      );
      rect(ctx, 40, 213, 240, 12, !selContinue ? "#143a30" : "#0b1b16");
      rect(ctx, 40, 213, 240, 1, !selContinue ? "#9be564" : "#2f5a48");
      text(
        ctx,
        `${!selContinue ? ">" : " "} NEW RUN  ${tierLabelForCycle(tierCycleForKey(selectedTierKey))} C${tierCycleForKey(selectedTierKey)}${selUnlocked ? "" : " LOCKED"}`,
        W / 2,
        216,
        {
          color: !selContinue
            ? selUnlocked
              ? "#fff6c2"
              : "#ff8a6b"
            : "#7ea98b",
          size: 6,
          align: "center",
        },
      );
      text(ctx, "PRESS A / START  -  L/R TIER  U/D MENU", W / 2, 229, {
        color: blink ? "#fff3a0" : "#ffe08a",
        size: 6,
        align: "center",
      });
    } else {
      // Prompt plate.
      const plateHalf = 94;
      rect(ctx, W / 2 - plateHalf, 200, plateHalf * 2, 24, "#0b1b16");
      rect(ctx, W / 2 - plateHalf, 200, plateHalf * 2, 2, blink ? "#9be564" : "#4f8f68");
      rect(ctx, W / 2 - plateHalf, 222, plateHalf * 2, 2, blink ? "#9be564" : "#4f8f68");
      rect(ctx, W / 2 - plateHalf, 200, 2, 24, blink ? "#9be564" : "#4f8f68");
      rect(ctx, W / 2 + plateHalf - 2, 200, 2, 24, blink ? "#9be564" : "#4f8f68");
      text(ctx, "PRESS A / START", W / 2, 205, {
        color: blink ? "#fff3a0" : "#ffe08a",
        size: 9,
        align: "center",
      });
      text(ctx, "D-PAD LEFT / RIGHT: SELECT TIER", W / 2, 216, {
        color: "#bff4d8",
        size: 6,
        align: "center",
      });
      text(ctx, "12 STAGES - 4 WORLDS - B WARD - X SUNLANCE", W / 2, 229, {
        color: "#6fae90",
        size: 6,
        align: "center",
      });
    }
  };

  const drawHitBeatFx = (ctx) => {
    const b = hitBeat;
    if (!b) return;
    const age = Math.max(0, b.dur - b.timer);
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    // Burst rings and impact flash over the playfield.
    for (let ring = 0; ring < 2; ring++) {
      const rt = age - ring * 0.08;
      if (rt < 0 || rt > 0.55) continue;
      const rad = 6 + rt * 86;
      const col = ring === 0 ? (b.final ? "#ffb09a" : "#ffe27a") : "#ffd166";
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + ring * 0.3 + rt * 0.8;
        const sx = Math.round(x + Math.cos(a) * rad);
        const sy = Math.round(y + Math.sin(a) * rad * 0.72);
        if (sx > 2 && sx < W - 2 && sy > HUD_H + 2 && sy < TRAY_Y - 2) {
          rect(ctx, sx - 1, sy - 1, 2, 2, col);
        }
      }
    }
    if (age < 0.28) {
      const k = 1 - age / 0.28;
      const r = Math.round(4 + k * (b.final ? 20 : 14));
      rect(ctx, x - r, y - Math.round(r * 0.55), r * 2, Math.round(r * 1.1), k > 0.55 ? "#ffffff" : "#ffe9b0");
      rect(ctx, x - Math.round(r * 0.55), y - r, Math.round(r * 1.1), r * 2, k > 0.55 ? "#fff6cf" : "#ffcf5c");
    }
    // Wrecked sprout marker stays visible at the loss site.
    rect(ctx, x - 5, y + 2, 10, 3, b.final ? "#5a2a1a" : "#4a3324");
    rect(ctx, x - 1, y - 2, 2, 6, "#7a5a36");
    rect(ctx, x - 4 + (Math.floor(age * 10) % 3), y - 4, 2, 2, "#ff9a3c");
    // Edge flash.
    if (b.flash > 0) {
      const k = Math.max(0, Math.min(1, b.flash / 0.3));
      const col = b.final
        ? `rgba(255,96,116,${(0.36 * k).toFixed(3)})`
        : `rgba(255,210,120,${(0.3 * k).toFixed(3)})`;
      rect(ctx, 0, 0, W, 6, col);
      rect(ctx, 0, H - 6, W, 6, col);
      rect(ctx, 0, 0, 6, H, col);
      rect(ctx, W - 6, 0, 6, H, col);
    }
    // Callout panel (playfield stays visible around it).
    const panelY = b.final ? 68 : 78;
    const panelH = b.final ? 92 : 66;
    const edge = b.final ? "#ff8a7a" : "#ffe27a";
    rect(ctx, 26, panelY, 268, panelH, "rgba(8,14,14,0.90)");
    rect(ctx, 26, panelY, 268, 1, edge);
    rect(ctx, 26, panelY + panelH - 1, 268, 1, edge);
    rect(ctx, 26, panelY, 1, panelH, edge);
    rect(ctx, 293, panelY, 1, panelH, edge);
    text(ctx, b.final ? "GARDEN OVERRUN" : "SEEDLING LOST!", W / 2, panelY + 8, {
      color: b.final ? "#ffb09a" : "#ffe27a",
      size: b.final ? 16 : 13,
      align: "center",
    });
    text(ctx, `${b.cause} - ${b.stageName}`, W / 2, panelY + 30, {
      color: "#e8f4e0",
      size: 8,
      align: "center",
    });
    if (b.final) {
      const lines = wrapLines(ENDING_TEXT, 44);
      void lines;
      text(ctx, `The Gloombug brood overran ${b.stageName}.`, W / 2, panelY + 44, {
        color: "#cfe6d8",
        size: 8,
        align: "center",
      });
      text(ctx, `Fern will replant at dawn. CYCLE ${cycle} stays open.`, W / 2, panelY + 57, {
        color: "#cfe6d8",
        size: 7,
        align: "center",
      });
      text(ctx, `SCORE ${Math.floor(score)} - 0 SEEDLINGS LEFT`, W / 2, panelY + 73, {
        color: "#ffd6a8",
        size: 8,
        align: "center",
      });
    } else {
      text(ctx, `SEEDLINGS LEFT: ${b.lives}`, W / 2, panelY + 44, {
        color: b.lives <= 1 ? "#ff9b7a" : "#9cf06b",
        size: 10,
        align: "center",
      });
      const blink = Math.floor(age * 6) % 2 === 0;
      text(ctx, "REPLANTING - HOLD THE BED", W / 2, panelY + 56, {
        color: blink ? "#bff4d8" : "#5f93a4",
        size: 7,
        align: "center",
      });
    }
  };

  const drawClearCard = (ctx) => {
    const cfg = currentConfig();
    const info = clearBonusInfo || {
      base: 0, seedPts: 0, perfect: 0, victory: 0, gained: 0, alive: 0, total: 0,
    };
    const total = clearTier === "campaign" ? CAMPAIGN_CLEAR_TIME : clearTier === "world" ? WORLD_CLEAR_TIME : STAGE_CLEAR_TIME;
    const skipDelay = clearTier === "campaign" ? CAMPAIGN_SKIP_DELAY : CLEAR_SKIP_DELAY;
    const elapsedClear = total - clearTimer;
    const isCampaign = clearTier === "campaign";
    const isWorld = clearTier === "world";
    const worldInfo = isWorld ? WORLD_CLEAR_INFO[cfg.world] || WORLD_CLEAR_INFO[1] : null;
    // Translucent card keeps the playfield visible around the panel.
    rect(ctx, 0, HUD_H, W, TRAY_Y - HUD_H, "rgba(5,10,14,0.52)");
    const py = isCampaign ? 18 : isWorld ? 30 : 34;
    const ph = isCampaign ? 186 : isWorld ? 158 : 150;
    const accent = isCampaign ? "#ffd166" : isWorld ? worldInfo.accent : cfg.accent;
    rect(ctx, 20, py + 3, 280, ph, "rgba(0,0,0,0.35)");
    rect(ctx, 22, py, 276, ph, isCampaign ? "#171026" : isWorld ? worldInfo.bg : cfg.bannerBg);
    rect(ctx, 22, py, 276, 2, accent);
    rect(ctx, 22, py + ph - 2, 276, 2, accent);
    rect(ctx, 22, py, 2, ph, accent);
    rect(ctx, 296, py, 2, ph, accent);
    rect(ctx, 28, py + 6, 2, 2, "#fff6c2");
    rect(ctx, 290, py + 6, 2, 2, "#fff6c2");
    rect(ctx, 28, py + ph - 8, 2, 2, "#fff6c2");
    rect(ctx, 290, py + ph - 8, 2, 2, "#fff6c2");

    if (isCampaign) {
      drawPixelText(ctx, "GARDEN REBORN", W / 2, py + 7, 2, "#fff3a0", "center", "#2a1b40");
      text(ctx, "CAMPAIGN COMPLETE - OBSIDIAN ARBORETUM", W / 2, py + 24, {
        color: "#ff9ed6", size: 7, align: "center",
      });
      const lines = wrapLines(ENDING_TEXT_FINAL, 44);
      for (let i = 0; i < Math.min(5, lines.length); i++) {
        text(ctx, lines[i], W / 2, py + 35 + i * 11, {
          color: i >= lines.length - 1 ? "#ffe27a" : "#e8f4e0",
          size: 8,
          align: "center",
        });
      }
      text(ctx, `STAGE BONUS +${info.gained}  -  SEEDLINGS ${info.alive}/${info.total}`, W / 2, py + 94, {
        color: "#9fe3aa", size: 7, align: "center",
      });
      text(ctx, `FINAL SCORE ${Math.floor(score)}`, W / 2, py + 107, {
        color: "#ffffff", size: 10, align: "center",
      });
      const next = nextCycle(cycle);
      const nt = cycleTuning(next);
      text(ctx, `CYCLE ${cycle} CLEAR - NEXT: CYCLE ${next}`, W / 2, py + 123, {
        color: "#ffe27a", size: 9, align: "center",
      });
      text(ctx, `NEXT: ENEMY HP x${fmtMul(nt.enemyHpMul)} - BONUS x${fmtMul(nt.bonusMul)}`, W / 2, py + 136, {
        color: "#d6a4ff", size: 7, align: "center",
      });
      if (elapsedClear >= skipDelay) {
        const blink = Math.floor(animTime * 6) % 2 === 0;
        text(ctx, `A / B SKIP - BEGIN CYCLE ${next}`, W / 2, py + 156, {
          color: blink ? "#fff6c2" : "#8a7a4a", size: 8, align: "center",
        });
      } else {
        text(ctx, "HEARTSEED PLANTED - CYCLE COMPLETE", W / 2, py + 156, {
          color: "#9c8bb8", size: 7, align: "center",
        });
      }
    } else if (isWorld) {
      drawPixelText(ctx, worldInfo.title, W / 2, py + 6, 2, "#fff3a0", "center", "#123a34");
      text(ctx, worldInfo.sub, W / 2, py + 23, {
        color: worldInfo.accent, size: 7, align: "center",
      });
      const lines = wrapLines(worldInfo.text, 54);
      for (let i = 0; i < Math.min(6, lines.length); i++) {
        text(ctx, lines[i], W / 2, py + 35 + i * 9, {
          color: i >= lines.length - 1 ? "#ffd166" : "#e8f4e0",
          size: 7,
          align: "center",
        });
      }
      text(ctx, `SCORE ${Math.floor(score)}  -  BONUS +${info.gained}  -  SEEDLINGS ${info.alive}/${info.total}`, W / 2, py + 90, {
        color: "#ffe9a6", size: 8, align: "center",
      });
      text(ctx, worldInfo.next, W / 2, py + 104, {
        color: worldInfo.nextColor, size: 8, align: "center",
      });
      text(ctx, worldInfo.tip, W / 2, py + 116, {
        color: worldInfo.tipColor, size: 7, align: "center",
      });
      if (cycle > 1) {
        text(ctx, `CYCLE ${cycle}`, W / 2, py + 126, {
          color: "#ffe27a", size: 6, align: "center",
        });
      }
      if (elapsedClear >= skipDelay) {
        const blink = Math.floor(animTime * 6) % 2 === 0;
        text(ctx, `A / B SKIP - ${worldInfo.enter}`, W / 2, py + 138, {
          color: blink ? "#e8fdff" : "#4f8098", size: 8, align: "center",
        });
      } else {
        text(ctx, "FERN CATCHES HER BREATH...", W / 2, py + 138, {
          color: "#7f9cc4", size: 7, align: "center",
        });
      }
    } else {
      drawPixelText(ctx, "STAGE CLEAR!", W / 2, py + 8, 2, "#fff3a0", "center", "#12241c");
      text(ctx, `WORLD ${cfg.world}-${cfg.stage} ${cfg.name}`, W / 2, py + 29, {
        color: cfg.accent, size: 8, align: "center",
      });
      const clearLine = cfg.clearStory || "The bed is safe again.";
      const lines = wrapLines(clearLine, 44);
      for (let i = 0; i < Math.min(2, lines.length); i++) {
        text(ctx, lines[i], W / 2, py + 45 + i * 12, {
          color: "#e8f4e0", size: 8, align: "center",
        });
      }
      let bonusLine = `CLEAR +${info.base}  SEEDS +${info.seedPts}`;
      if (info.perfect) bonusLine += `  PERFECT +${info.perfect}`;
      if (info.victory) bonusLine += `  VICTORY +${info.victory}`;
      text(ctx, bonusLine, W / 2, py + 72, {
        color: "#f4efd0", size: 7, align: "center",
      });
      text(ctx, `SCORE ${Math.floor(score)}  -  SEEDLINGS ${info.alive}/${info.total}  -  BONUS +${info.gained}`, W / 2, py + 86, {
        color: "#ffe9a6", size: 7, align: "center",
      });
      const nextCfg = LEVELS[Math.min(LEVEL_COUNT - 1, level)];
      text(ctx, `NEXT: WORLD ${nextCfg.world}-${nextCfg.stage} ${nextCfg.name}`, W / 2, py + 102, {
        color: cfg.accent, size: 8, align: "center",
      });
      if (cycle > 1) {
        text(ctx, `CYCLE ${cycle}`, W / 2, py + 115, {
          color: "#ffe27a", size: 7, align: "center",
        });
      }
      if (elapsedClear >= skipDelay) {
        const blink = Math.floor(animTime * 6) % 2 === 0;
        text(ctx, "A / B SKIP - NEXT STAGE", W / 2, py + 132, {
          color: blink ? "#fff6c2" : "#8a7a4a", size: 8, align: "center",
        });
      } else {
        text(ctx, "FERN TENDS THE BED...", W / 2, py + 132, {
          color: "#8aa89a", size: 7, align: "center",
        });
      }
    }
  };

  const drawWardFx = (ctx) => {
    if (wardTimer <= 0) return;
    const k = 1 - wardTimer / WARD_VISUAL;
    const px = Math.round(player.x);
    const py = Math.round(player.y - 4);
    const rad = 10 + k * WARD_RADIUS;
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + k * 0.7;
      const sx = Math.round(px + Math.cos(a) * rad);
      const sy = Math.round(py + Math.sin(a) * rad * 0.78);
      if (sx > 2 && sx < W - 2 && sy > HUD_H + 2 && sy < TRAY_Y - 2) {
        rect(ctx, sx - 1, sy - 1, 2, 2, i % 2 === 0 ? "#8ff0c4" : "#ffffff");
      }
    }
  };

  const drawSunlanceFx = (ctx) => {
    if (sunlanceTimer <= 0) return;
    const k = 1 - sunlanceTimer / SUNLANCE_VISUAL;
    const bx = Math.round(sunlanceX);
    const top = HUD_H + 4;
    const bottom = Math.round(player.y - 4);
    const beamW = Math.max(2, Math.round(SUNLANCE_HALF_W * (1 - k * 0.55)));
    const flicker = Math.floor(animTime * 24) % 2 === 0;
    rect(ctx, bx - beamW - 2, top, beamW * 2 + 4, bottom - top, "rgba(255,220,120,0.16)");
    rect(ctx, bx - beamW, top, beamW * 2, bottom - top, flicker ? "#ffe27a" : "#ffd166");
    rect(ctx, bx - Math.max(1, beamW - 4), top, Math.max(2, (beamW - 4) * 2), bottom - top, "#fff6c2");
    rect(ctx, bx - 1, top, 2, bottom - top, "#ffffff");
    for (let i = 0; i < 10; i++) {
      const sy = top + ((i * 29 + Math.floor(animTime * 180 + i * 11)) % Math.max(1, bottom - top));
      const side = i % 2 === 0 ? -1 : 1;
      rect(ctx, bx + side * (beamW + 2 + (i % 3) * 2), sy, 2, 2, i % 3 === 0 ? "#fff6c2" : "#ffb347");
    }
  };

  const drawEndPanel = (ctx) => {
    const won = state === "won";
    rect(ctx, 0, 0, W, H, won ? "rgba(4,12,14,0.45)" : "rgba(12,4,8,0.55)");
    const py = won ? 30 : 62;
    const ph = won ? 176 : 112;
    const accent = won ? "#8fe7ff" : "#ff8a7a";
    rect(ctx, 20, py + 3, 280, ph, "rgba(0,0,0,0.4)");
    rect(ctx, 22, py, 276, ph, won ? "#0a1e24" : "#1a0e14");
    rect(ctx, 22, py, 276, 2, accent);
    rect(ctx, 22, py + ph - 2, 276, 2, accent);
    rect(ctx, 22, py, 2, ph, accent);
    rect(ctx, 296, py, 2, ph, accent);

    if (won) {
      for (let dy = 0; dy < 5; dy++) {
        const half = 5 + dy * 3;
        rect(ctx, W / 2 - half, py + 22 + dy, half * 2, 2, dy < 2 ? "#fff0a8" : "#ffb347");
      }
      drawPixelText(ctx, "GARDEN REBORN", W / 2, py + 6, 2, "#fff3a0", "center", "#173a34");
      const lines = wrapLines(ENDING_TEXT_FINAL, 44);
      for (let i = 0; i < Math.min(5, lines.length); i++) {
        text(ctx, lines[i], W / 2, py + 36 + i * 10, {
          color: "#e8f4e0", size: 8, align: "center",
        });
      }
      text(ctx, `FINAL SCORE ${Math.floor(score)}`, W / 2, py + 93, {
        color: "#ffe9a6", size: 10, align: "center",
      });
      if (clearBonusInfo) {
        text(ctx, `STAGE BONUS +${clearBonusInfo.gained}  -  CYCLE ${cycle} CLEAR`, W / 2, py + 109, {
          color: "#9fe3aa", size: 7, align: "center",
        });
      }
      const next = nextCycle(cycle);
      const nt = cycleTuning(next);
      text(ctx, `NEXT: CYCLE ${next} - ENEMY HP x${fmtMul(nt.enemyHpMul)} - BONUS x${fmtMul(nt.bonusMul)}`, W / 2, py + 127, {
        color: "#8fe7ff", size: 7, align: "center",
      });
      text(ctx, "Every garden blooms. Fern keeps watch.", W / 2, py + 149, {
        color: "#b9d8cf", size: 7, align: "center",
      });
    } else {
      drawPixelText(ctx, "GARDEN OVERRUN", W / 2, py + 10, 2, "#ffb09a", "center", "#2c1010");
      text(ctx, `The Gloombug brood stripped ${currentConfig().name}.`, W / 2, py + 34, {
        color: "#f4e1d8", size: 8, align: "center",
      });
      text(ctx, "Fern will replant at dawn and try again.", W / 2, py + 49, {
        color: "#f4e1d8", size: 8, align: "center",
      });
      rect(ctx, 54, py + 66, 212, 1, "#5a2a2a");
      text(ctx, `SCORE ${Math.floor(score)}   W${currentConfig().world}-${currentConfig().stage}${cycle > 1 ? `   CYCLE ${cycle}` : ""}`, W / 2, py + 79, {
        color: "#ffd6a8", size: 8, align: "center",
      });
    }
  };

  const render = (ctx, alpha) => {
    void alpha;
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    const cfg = currentConfig();
    drawBackground(ctx, cfg);

    // Toadstools.
    drawMushrooms(ctx);
    // Seedlings.
    for (const s of seedlings) drawSeedling(ctx, s, cfg);
    // Honey tint under entities.
    drawHoneyAura(ctx);
    // Boss, pests, hazards, blooms, pickups.
    drawBoss(ctx);
    drawChains(ctx, cfg);
    drawBugs(ctx);
    drawHazards(ctx);
    drawBlooms(ctx);
    drawPickups(ctx);
    // Player and shots.
    drawPlayer(ctx);
    drawBullets(ctx);
    drawWardFx(ctx);
    drawSunlanceFx(ctx);
    // Shield aura over the tray.
    drawShieldAura(ctx);
    // Particles and floating feedback.
    drawParticles(ctx);
    drawFloaters(ctx);

    // Danger flash on the tray edge.
    if (dangerFlash > 0 && Math.floor(dangerFlash * 24) % 2 === 0) {
      rect(ctx, 0, TRAY_Y, W, 2, "#ff8a5b");
    }

    drawHUD(ctx, cfg);

    // World 2 ward status + safe tutorial prompt in 2-1.
    if (state === "playing" && levelPhase === "play" && cfg.world === 2) {
      const ready = wardCooldown <= 0;
      text(ctx, ready ? "B WARD READY" : `WARD ${Math.ceil(wardCooldown)}s`, W - 5, TRAY_Y - 9, {
        color: ready ? "#8ff0c4" : "#6f9a8c",
        size: 6,
        align: "right",
      });
      if (verbPromptTimer > 0 && cfg.id === "trellis") {
        const blink = Math.floor(animTime * 4) % 2 === 0;
        rect(ctx, 34, 148, 252, 24, "rgba(8,20,18,0.86)");
        rect(ctx, 34, 148, 252, 1, "#ffb347");
        rect(ctx, 34, 171, 252, 1, "#ffb347");
        text(ctx, "NEW: B BRAMBLE WARD", W / 2, 153, {
          color: blink ? "#fff6c2" : "#ffb347", size: 8, align: "center",
        });
        text(ctx, "BURST NEARBY PESTS & SAP - A ALONE STILL CLEARS", W / 2, 164, {
          color: "#cfe3d8", size: 6, align: "center",
        });
      }
    }
    if (state === "playing" && levelPhase === "play" && cfg.world >= 3) {
      const wardReady = wardCooldown <= 0;
      const lanceReady = sunlanceCooldown <= 0;
      const status = `${
        wardReady ? "B WARD READY" : `B WARD ${Math.ceil(wardCooldown)}s`
      }  ${lanceReady ? "X LANCE READY" : `X LANCE ${Math.ceil(sunlanceCooldown)}s`}`;
      text(ctx, status, W - 5, TRAY_Y - 9, {
        color: wardReady && lanceReady ? "#8ff0c4" : "#8aa89a",
        size: 6,
        align: "right",
      });
      if (verbPromptTimer > 0 && cfg.id === "terrace") {
        const blink = Math.floor(animTime * 4) % 2 === 0;
        rect(ctx, 34, 148, 252, 24, "rgba(8,22,20,0.86)");
        rect(ctx, 34, 148, 252, 1, "#7ff0d0");
        rect(ctx, 34, 171, 252, 1, "#7ff0d0");
        text(ctx, "NEW: X SUNLANCE", W / 2, 153, {
          color: blink ? "#fff6c2" : "#7ff0d0", size: 8, align: "center",
        });
        text(ctx, "PIERCES A WHOLE COLUMN - A ALONE STILL CLEARS", W / 2, 164, {
          color: "#cfe3d8", size: 6, align: "center",
        });
      }
    }

    if (state === "playing" && levelPhase === "intro") {
      drawBanner(ctx);
    }
    if (state === "playing" && (levelPhase === "hit" || levelPhase === "defeat")) {
      drawHitBeatFx(ctx);
    }
    if (
      state === "playing" &&
      (levelPhase === "clear" || levelPhase === "worldclear" || levelPhase === "campaignclear")
    ) {
      drawClearCard(ctx);
    }
    if (state === "won" || state === "over") {
      drawEndPanel(ctx);
    }
  };

  const buildCheckpoint = () => {
    const cfg = currentConfig();
    const alive = Math.max(1, aliveSeedlings());
    return {
      v: 1,
      seed: runSeed,
      level,
      world: cfg.world,
      stage: cfg.stage,
      score: Math.floor(score),
      lives: alive,
      cycle,
      seedMask: makeSeedMask() || 1,
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return restoredCheckpoint ? { ...restoredCheckpoint } : null;
    }
    if (state === "won") {
      return winCheckpoint ? { ...winCheckpoint } : null;
    }
    return buildCheckpoint();
  };

  const getState = () => {
    const cfg = currentConfig();
    const alive = seedlings.length ? aliveSeedlings() : LEVELS[0].seedX.length;
    const total = totalSeedlings();
    let label;
    if (state === "title") label = "GLOOMBUG BROOD";
    else if (state === "won") label = "GARDEN REBORN";
    else if (state === "over") label = "SEEDLINGS LOST";
    else if (levelPhase === "hit") label = "SEEDLING LOST";
    else if (levelPhase === "defeat") label = "GARDEN OVERRUN";
    else if (levelPhase === "clear") label = `${cfg.short} CLEAR`;
    else if (levelPhase === "worldclear") label = `WORLD ${cfg.world} CLEAR`;
    else if (levelPhase === "campaignclear") label = `CYCLE ${cycle} CLEAR`;
    else if (levelPhase === "intro") label = `W${cfg.world}-${cfg.stage} ${cfg.name}`;
    else if (boss && !boss.dead) label = `${boss.kind === "rival" ? "RIVAL" : "BOSS"}: ${boss.name}`;
    else label = `W${cfg.world}-${cfg.stage} SEEDLINGS ${alive}/${total}`;
    return {
      state,
      score: Math.floor(score),
      level,
      levels: LEVEL_COUNT,
      world: cfg.world,
      stage: cfg.stage,
      worldName: cfg.worldName,
      stageName: cfg.name,
      cycle,
      tier: tierKeyForCycle(cycle),
      tierKey: tierKeyForCycle(cycle),
      lives: alive,
      time: Number(elapsed.toFixed(1)),
      label,
      message: message || "",
      phase: levelPhase,
      verbReady:
        cfg.world === 2 ? "ward" : cfg.world >= 3 ? "sunlance" : null,
      wardReady: cfg.world >= 2 ? wardCooldown <= 0 : false,
      wardCooldown: Number(wardCooldown.toFixed(2)),
      wardUses,
      sunlanceReady: cfg.world >= 3 ? sunlanceCooldown <= 0 : false,
      sunlanceCooldown: Number(sunlanceCooldown.toFixed(2)),
      sunlanceUses,
      checkpointAvailable: Boolean(
        state === "title"
          ? restoredCheckpoint
          : state === "won"
          ? winCheckpoint
          : true,
      ),
    };
  };

  reset(seed, { checkpoint, progress });

  return {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      return startRun();
    },
    update(input, dt) {
      update(input, dt);
    },
    render(ctx, alpha) {
      render(ctx, alpha);
    },
    getState() {
      return getState();
    },
    getCheckpoint() {
      return getCheckpoint();
    },
  };
}
