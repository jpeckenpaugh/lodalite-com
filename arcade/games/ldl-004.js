// LDL-004 Drift Sector — salvage pilot Nova in the Kuiper scrapyard, Cinder Verge,
// Azure Lattice and the Obsidian Spire stronghold.
// Left/Right rotate, Up thrusts, Down brakes/reverses, A fires, B fires the salvage tether (World 2+),
// X fires Vector Dash (World 3+, optional mastery).
// Wave 3 full campaign: 12 stages across four worlds, cycle scaling, checkpoints,
// and transition beats for hull loss, defeat, stage/world clears and campaign win.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { beep } from "../engine/audio.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  TIER_KEYS,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  ascendStartCycle,
  standardTierCycle,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const W = 320;
const H = 240;
const X0 = 6;
const X1 = 314;
const Y0 = 26;
const Y1 = 227;
const FW = X1 - X0;
const FH = Y1 - Y0;
const SHIP_R = 6;
const ROT_SPEED = 3.5;
const THRUST = 158;
const RETRO = 58;
const MAX_SPEED = 215;
const FIRE_COOLDOWN = 0.22;
const RAPID_FACTOR = 0.45;
const BULLET_SPEED = 310;
const BULLET_LIFE = 0.85;
const SHIP_START_X = 160;
const SHIP_START_Y = 126;
const MAX_HULL = 3;

const LEVEL_COUNT = 12;
const WORLD_NAMES = {
  1: "KUIPER SCRAPYARD",
  2: "CINDER VERGE",
  3: "AZURE LATTICE",
  4: "OBSIDIAN SPIRE",
};
const STAGE_CLEAR_TIME = 2.8;
const WORLD_CLEAR_TIME = 3.2;
const CAMPAIGN_CLEAR_TIME = 3.6;
const CLEAR_SKIP_DELAY = 0.4;
const WORLD_CLEAR_SKIP_DELAY = 0.4;
const CAMPAIGN_CLEAR_SKIP_DELAY = 0.8;
const HIT_BEAT_TIME = 0.9;
const DYING_BEAT_TIME = 1.75;
const TETHER_COOLDOWN = 2.6;
const TETHER_ACTIVE_TIME = 0.4;
const TETHER_RADIUS = 92;
const DASH_COOLDOWN = 2.8;
const DASH_ACTIVE_TIME = 0.22;
const DASH_BOOST = 228;
const DASH_INVULN = 0.55;
const DASH_SHOCK_RADIUS = 46;

const LOGO_GLYPHS = {
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
};

const PICKUP_TYPES = {
  rapid: { label: "RAPID FIRE", short: "RAPID", color: "#ffe66d", dark: "#7a5a10" },
  shield: { label: "SHIELD ONLINE", short: "SHIELD", color: "#58d6ff", dark: "#134a73" },
  magnet: { label: "SALVAGE MAGNET", short: "MAG", color: "#ff8bd6", dark: "#6b2457" },
  twin: { label: "TWIN SHOT", short: "TWIN", color: "#ff9f4a", dark: "#733a0e" },
  slow: { label: "SLOW TIME", short: "SLOW", color: "#b8a8ff", dark: "#3b2f7a" },
  repair: { label: "HULL REPAIRED", short: "REPAIR", color: "#7dffb3", dark: "#146b5b" },
};
const PICKUP_KEYS = ["rapid", "shield", "magnet", "twin", "slow", "repair"];

const WORLD_CLEAR = {
  1: {
    title: "WORLD 1 CLEAR",
    subtitle: "FORGE SILENCED // KUIPER SCRAPYARD RECLAIMED",
    lines: [
      "THE FORGED CORE FALLS SILENT.",
      "NOVA HAULS THE LAST SALVAGE HOME.",
      "A RIVAL SIGNAL BECKONS FROM CINDER VERGE.",
    ],
    next: "NEXT: W2-1 ECHO SHOALS // MAGPIE-9 SIGHTED",
    skip: "A / B  TRANSIT TO CINDER VERGE",
    wait: "TETHER SIGNAL CALIBRATING...",
  },
  2: {
    title: "WORLD 2 CLEAR",
    subtitle: "CINDER REGENT SCRAPPED // CHARTER SECURED",
    lines: [
      "MAGPIE-9 BREAKS OFF AND RUNS THE VERGE.",
      "ITS LEDGER NAMES A LATTICE SYNDICATE PATRON.",
      "NOVA FOLLOWS THE BEACON TO THE AZURE LATTICE.",
    ],
    next: "NEXT: W3-1 SHARD CAUSEWAY // VECTOR DASH ONLINE",
    skip: "A / B  TRANSIT TO AZURE LATTICE",
    wait: "LATTICE BEACON CALIBRATING...",
  },
  3: {
    title: "WORLD 3 CLEAR",
    subtitle: "MATRIARCH SHATTERED // LATTICE LEDGER DECODED",
    lines: [
      "THE SYNDICATE KEY UNSEALS THE OBSIDIAN GATE.",
      "MAGPIE-9 WAS ONLY A HIRED COURIER.",
      "NOVA SETS COURSE FOR THE FINAL STRONGHOLD.",
    ],
    next: "NEXT: W4-1 ECLIPSE GATE // FINAL STRONGHOLD",
    skip: "A / B  TRANSIT TO OBSIDIAN SPIRE",
    wait: "OBSIDIAN GATE KEY TURNING...",
  },
};

const LEVELS = [
  {
    key: "debris",
    world: 1,
    stage: 1,
    name: "DEBRIS BELT",
    tag: "ZONE 1 // OUTER KUIPER RING",
    subtitle: "KUIPER SCRAPYARD // OUTER RING",
    quota: 10,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 4, armored: 0, comets: 0 },
    rockSpeed: [14, 30],
    smallSpeed: [20, 40],
    armorSpeed: [10, 20],
    cometSpeed: [0, 0],
    mines: { initial: 0, max: 0, every: 0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: null,
    boss: null,
    beaconFirst: 2.6,
    beaconEvery: 6.4,
    maxPickups: 2,
    pickupCycle: ["rapid", "shield", "magnet", "twin", "slow", "repair"],
    introLines: [
      "BREAK THE DRIFTING DEBRIS AND HAUL",
      "EVERY SALVAGE CELL HOME TO NOVA.",
    ],
    objectiveLine: "CLEAR ALL ROCKS + COLLECT 10 SALVAGE",
    clearTitle: "SECTOR CLEARED",
    clearLine: "DEBRIS BELT STRIPPED CLEAN",
    nextLine: "NEXT: COMET RUN",
    pal: {
      bg: "#060914",
      field: "#070b18",
      starA: "#1a2742",
      starB: "#334b7d",
      streakA: "#0b1730",
      streakB: "#12264a",
      border: "#243b66",
      bracket: "#4b7fc2",
      rockDark: "#3a4767",
      rockMain: "#7d8fb5",
      rockLight: "#c2d0ee",
      rock2Dark: "#4a3b63",
      rock2Main: "#9a82c2",
      rock2Light: "#d8c8f2",
      armorDark: "#39465c",
      armorMain: "#8fa3bf",
      armorLight: "#e4eefc",
      armorGlow: "#ffb347",
      cometDark: "#2a5c7a",
      cometMain: "#8fe4ff",
      cometLight: "#e8fbff",
      cometTrail: "#3fa7d6",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#7d93bd",
      panel: "#0a1226",
      panelEdge: "#4b7fc2",
      accent: "#59e6ff",
      danger: "#ff5548",
      mineBody: "#2a3145",
      mineLight: "#ff5548",
      hunterDark: "#3a233f",
      hunterMain: "#c06bd6",
      hunterLight: "#ffd6ff",
      hunterEye: "#ff5548",
      wellA: "#4b2a6b",
      wellB: "#a45bff",
      wellCore: "#160a26",
    },
  },
  {
    key: "comet",
    world: 1,
    stage: 2,
    name: "COMET RUN",
    tag: "ZONE 2 // TAIL OF HALLEY-9",
    subtitle: "TAIL OF HALLEY-9 // ICE LANE",
    quota: 12,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 2, small: 2, armored: 2, comets: 4 },
    rockSpeed: [16, 30],
    smallSpeed: [22, 40],
    armorSpeed: [12, 22],
    cometSpeed: [52, 80],
    mines: { initial: 3, max: 3, every: 0 },
    hunters: { count: 4, first: 2.6, every: 5.0 },
    gravity: null,
    boss: null,
    beaconFirst: 2.0,
    beaconEvery: 4.8,
    maxPickups: 2,
    pickupCycle: ["twin", "rapid", "slow", "shield", "magnet", "repair"],
    introLines: [
      "ICE COMETS STREAK THE LANE. MINES AND",
      "HUNTER DRONES GUARD THE SALVAGE.",
    ],
    objectiveLine: "CLEAR ROCKS + HAUL 12 SALVAGE + SCRAP 4 HUNTERS",
    clearTitle: "COMET RUN CLEARED",
    clearLine: "HUNTER PACK SCRAPPED",
    nextLine: "NEXT: FORGE SINGULARITY",
    pal: {
      bg: "#0a0716",
      field: "#110b22",
      starA: "#2a2350",
      starB: "#6b5bb5",
      streakA: "#1d2c55",
      streakB: "#4c3b86",
      border: "#46357d",
      bracket: "#ffb86b",
      rockDark: "#3c3a63",
      rockMain: "#8e8ac2",
      rockLight: "#dedcf7",
      rock2Dark: "#4d3560",
      rock2Main: "#a578c2",
      rock2Light: "#edd6f7",
      armorDark: "#4a3b2f",
      armorMain: "#b08a55",
      armorLight: "#ffe6b0",
      armorGlow: "#ffb347",
      cometDark: "#285b7d",
      cometMain: "#8fe4ff",
      cometLight: "#f0fdff",
      cometTrail: "#ff9f5a",
      hudHull: "#ffa07a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#a99bd6",
      panel: "#140a2a",
      panelEdge: "#b06bff",
      accent: "#ffb86b",
      danger: "#ff5a55",
      mineBody: "#2e2748",
      mineLight: "#ff5548",
      hunterDark: "#3a1e4a",
      hunterMain: "#e06bd6",
      hunterLight: "#ffd6ff",
      hunterEye: "#ff5548",
      wellA: "#3b2a6b",
      wellB: "#8a6bff",
      wellCore: "#120a2a",
    },
  },
  {
    key: "forge",
    world: 1,
    stage: 3,
    name: "FORGE SINGULARITY",
    tag: "ZONE 3 // CORE OF THE KUIPER FORGE",
    subtitle: "CORE OF THE KUIPER FORGE",
    quota: 14,
    startX: 160,
    startY: 198,
    rocks: { large: 3, small: 2, armored: 3, comets: 2 },
    rockSpeed: [14, 26],
    smallSpeed: [18, 34],
    armorSpeed: [10, 18],
    cometSpeed: [50, 76],
    mines: { initial: 2, max: 3, every: 10.0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: { x: 160, y: 104, strength: 38, range: 175, coreR: 11 },
    boss: { kind: "forge", name: "FORGED CORE", hp: 26, orbitR: 44, orbitSpeed: 0.32 },
    beaconFirst: 1.6,
    beaconEvery: 4.6,
    maxPickups: 3,
    pickupCycle: ["repair", "shield", "rapid", "twin", "magnet", "slow"],
    introLines: [
      "THE FORGE CORE SPINS UP AT THE WELL.",
      "FIGHT ITS GRAVITY. SHATTER THE CORE.",
    ],
    objectiveLine: "CLEAR THE FIELD + HAUL 14 SALVAGE + KILL THE CORE",
    clearTitle: "FORGE SILENCED",
    clearLine: "KUIPER SCRAPYARD RECLAIMED",
    nextLine: "NEXT: WORLD 2 // CINDER VERGE",
    pal: {
      bg: "#120507",
      field: "#1a0808",
      starA: "#4a1c1c",
      starB: "#b5502a",
      streakA: "#35100e",
      streakB: "#702011",
      border: "#6b2418",
      bracket: "#ffb347",
      rockDark: "#4a2f2a",
      rockMain: "#9c6b4f",
      rockLight: "#f0c9a0",
      rock2Dark: "#3f3027",
      rock2Main: "#866a54",
      rock2Light: "#d6b79a",
      armorDark: "#3b2a26",
      armorMain: "#9a7a66",
      armorLight: "#ffd9b0",
      armorGlow: "#ff7a2a",
      cometDark: "#2e4f66",
      cometMain: "#8fd8ff",
      cometLight: "#ecfbff",
      cometTrail: "#ff7a2a",
      hudHull: "#ff9f8a",
      hudSalvage: "#ffd166",
      hudScore: "#ffe66d",
      hudDim: "#b88a78",
      panel: "#220b0b",
      panelEdge: "#ff7a2a",
      accent: "#ffb347",
      danger: "#ff4a3a",
      mineBody: "#33201f",
      mineLight: "#ff5548",
      hunterDark: "#3a1e1a",
      hunterMain: "#e06b4a",
      hunterLight: "#ffd6c2",
      hunterEye: "#ff5548",
      wellA: "#5a1a10",
      wellB: "#ff8a2a",
      wellCore: "#1a0202",
    },
  },
  {
    key: "shoals",
    world: 2,
    stage: 1,
    name: "ECHO SHOALS",
    tag: "W2-1 // CINDER VERGE",
    subtitle: "CINDER VERGE // TETHER SHOALS",
    quota: 12,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 3, armored: 1, comets: 1 },
    rockSpeed: [12, 24],
    smallSpeed: [16, 30],
    armorSpeed: [8, 16],
    cometSpeed: [38, 58],
    mines: { initial: 0, max: 0, every: 0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: null,
    boss: null,
    beaconFirst: 1.6,
    beaconEvery: 5.2,
    maxPickups: 2,
    pickupCycle: ["magnet", "rapid", "shield", "twin", "slow", "repair"],
    looseSalvage: 3,
    introLines: [
      "TETHER SHOALS: TAP B TO PULL SALVAGE",
      "AND REEL HOSTILE SHOTS INTO SCRAP.",
    ],
    objectiveLine: "CLEAR ROCKS + COLLECT 12 SALVAGE",
    clearTitle: "ECHO SHOALS CLEARED",
    clearLine: "SALVAGE TETHER CALIBRATED",
    nextLine: "NEXT: MAGPIE'S GATE",
    pal: {
      bg: "#041018",
      field: "#061620",
      starA: "#122e3a",
      starB: "#2c6f7a",
      streakA: "#0b2733",
      streakB: "#164553",
      border: "#1f5a66",
      bracket: "#46e6b0",
      rockDark: "#2f4a55",
      rockMain: "#6f9ca8",
      rockLight: "#c4edf0",
      rock2Dark: "#3a3d63",
      rock2Main: "#7f84c2",
      rock2Light: "#d8dcf7",
      armorDark: "#32463c",
      armorMain: "#87a889",
      armorLight: "#e4f7d9",
      armorGlow: "#ffd166",
      cometDark: "#2a5c7a",
      cometMain: "#8fe4ff",
      cometLight: "#e8fbff",
      cometTrail: "#3fa7d6",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#82a9b3",
      panel: "#071820",
      panelEdge: "#46e6b0",
      accent: "#58e6d6",
      danger: "#ff5548",
      mineBody: "#25333a",
      mineLight: "#ff5548",
      hunterDark: "#263a4a",
      hunterMain: "#6bc7d6",
      hunterLight: "#e0fbff",
      hunterEye: "#ff5548",
      wellA: "#183a5a",
      wellB: "#3fa7d6",
      wellCore: "#061018",
    },
  },
  {
    key: "magpie",
    world: 2,
    stage: 2,
    name: "MAGPIE'S GATE",
    tag: "W2-2 // RIVAL LANE",
    subtitle: "CINDER VERGE // RIVAL LANE",
    quota: 12,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 3, armored: 1, comets: 2 },
    rockSpeed: [14, 26],
    smallSpeed: [20, 34],
    armorSpeed: [10, 18],
    cometSpeed: [48, 72],
    mines: { initial: 2, max: 2, every: 9.0 },
    hunters: { count: 2, first: 3.2, every: 5.5 },
    gravity: null,
    boss: { kind: "rival", name: "MAGPIE-9", hp: 20, orbitR: 52, orbitSpeed: 0.36 },
    beaconFirst: 1.8,
    beaconEvery: 5.0,
    maxPickups: 2,
    pickupCycle: ["twin", "rapid", "shield", "magnet", "slow", "repair"],
    introLines: [
      "RIVAL TUG MAGPIE-9 HOLDS THE GATE.",
      "OUTFLY ITS BURSTS AND CLEAR THE WRECK.",
    ],
    objectiveLine: "CLEAR FIELD + HAUL 12 SALVAGE + BEAT MAGPIE-9",
    clearTitle: "MAGPIE-9 DRIVEN OFF",
    clearLine: "RIVAL TUG RETREATS INTO THE VERGE",
    nextLine: "NEXT: CINDER CROWN",
    pal: {
      bg: "#120a10",
      field: "#1a0d16",
      starA: "#3a1e2e",
      starB: "#8a3a5a",
      streakA: "#2a121e",
      streakB: "#4e1f2f",
      border: "#6b2a3a",
      bracket: "#ffb347",
      rockDark: "#4a3a3a",
      rockMain: "#a58a7a",
      rockLight: "#f0dcc8",
      rock2Dark: "#45304f",
      rock2Main: "#9570a8",
      rock2Light: "#e5cff2",
      armorDark: "#443428",
      armorMain: "#b08a55",
      armorLight: "#ffe6b0",
      armorGlow: "#ff8a3a",
      cometDark: "#2a4f66",
      cometMain: "#8fd8ff",
      cometLight: "#ecfbff",
      cometTrail: "#ff7a2a",
      hudHull: "#ff9f8a",
      hudSalvage: "#ffd166",
      hudScore: "#ffe66d",
      hudDim: "#b88a9a",
      panel: "#200c16",
      panelEdge: "#ff8a4a",
      accent: "#ff7ab0",
      danger: "#ff4a3a",
      mineBody: "#33202a",
      mineLight: "#ff5548",
      hunterDark: "#40202a",
      hunterMain: "#e06b7a",
      hunterLight: "#ffd6dc",
      hunterEye: "#ff5548",
      wellA: "#4a1a2a",
      wellB: "#ff6b7a",
      wellCore: "#16040a",
    },
  },
  {
    key: "crown",
    world: 2,
    stage: 3,
    name: "CINDER CROWN",
    tag: "W2-3 // CINDER VERGE CORE",
    subtitle: "CINDER VERGE // CROWN RELAY",
    quota: 13,
    startX: 160,
    startY: 198,
    rocks: { large: 2, small: 2, armored: 3, comets: 2 },
    rockSpeed: [14, 26],
    smallSpeed: [18, 32],
    armorSpeed: [10, 18],
    cometSpeed: [50, 76],
    mines: { initial: 2, max: 4, every: 8.5 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: { x: 160, y: 106, strength: 40, range: 175, coreR: 11 },
    boss: { kind: "regent", name: "CINDER REGENT", hp: 34, orbitR: 48, orbitSpeed: 0.40 },
    beaconFirst: 1.6,
    beaconEvery: 4.6,
    maxPickups: 3,
    pickupCycle: ["repair", "shield", "rapid", "twin", "magnet", "slow"],
    introLines: [
      "THE CINDER REGENT GUARDS THE CROWN RELAY.",
      "BREAK ITS GRAVITY. CLAIM THE VERGE CHARTER.",
    ],
    objectiveLine: "CLEAR FIELD + HAUL 13 SALVAGE + KILL THE REGENT",
    clearTitle: "CINDER REGENT SCRAPPED",
    clearLine: "CINDER VERGE CHARTER SECURED",
    nextLine: "CAMPAIGN COMPLETE",
    pal: {
      bg: "#0d0614",
      field: "#150a1e",
      starA: "#2e1a4a",
      starB: "#6b3aa0",
      streakA: "#241035",
      streakB: "#4a1f6b",
      border: "#5a2a7a",
      bracket: "#ffb347",
      rockDark: "#40304f",
      rockMain: "#9470b5",
      rockLight: "#ead6ff",
      rock2Dark: "#4a2a3a",
      rock2Main: "#a86a7a",
      rock2Light: "#f2c6d0",
      armorDark: "#3d2a3a",
      armorMain: "#a07a8f",
      armorLight: "#ffd9e6",
      armorGlow: "#ffb347",
      cometDark: "#2e3f6b",
      cometMain: "#8fb8ff",
      cometLight: "#ecf3ff",
      cometTrail: "#ff8a2a",
      hudHull: "#ff9f8a",
      hudSalvage: "#ffd166",
      hudScore: "#ffe66d",
      hudDim: "#b09ac8",
      panel: "#1a0a24",
      panelEdge: "#ffb347",
      accent: "#ff8ad6",
      danger: "#ff4a3a",
      mineBody: "#33203a",
      mineLight: "#ff5548",
      hunterDark: "#3a1e4a",
      hunterMain: "#e06bd6",
      hunterLight: "#ffd6ff",
      hunterEye: "#ff5548",
      wellA: "#4a1a5a",
      wellB: "#c06bff",
      wellCore: "#120418",
    },
  },
  {
    key: "shard",
    world: 3,
    stage: 1,
    name: "SHARD CAUSEWAY",
    tag: "W3-1 // AZURE LATTICE",
    subtitle: "AZURE LATTICE // SHARD CAUSEWAY",
    quota: 14,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 3, armored: 2, comets: 1 },
    rockSpeed: [14, 26],
    smallSpeed: [18, 32],
    armorSpeed: [10, 18],
    cometSpeed: [44, 68],
    mines: { initial: 1, max: 2, every: 11.0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: null,
    boss: null,
    beaconFirst: 1.7,
    beaconEvery: 5.0,
    maxPickups: 2,
    pickupCycle: ["twin", "rapid", "shield", "slow", "magnet", "repair"],
    looseSalvage: 3,
    introLines: [
      "THE AZURE LATTICE SPARKLES WITH TRAPPED CORES.",
      "NEW VERB: PRESS X FOR VECTOR DASH TO BLINK CLEAR.",
    ],
    objectiveLine: "CLEAR ROCKS + COLLECT 14 SALVAGE",
    clearTitle: "SHARD CAUSEWAY CLEARED",
    clearLine: "VECTOR DASH CALIBRATED",
    nextLine: "NEXT: VESPER'S SPIRE",
    pal: {
      bg: "#04101c",
      field: "#061826",
      starA: "#143a52",
      starB: "#2f86a6",
      streakA: "#0c3044",
      streakB: "#1d607c",
      border: "#1f6a86",
      bracket: "#7de8ff",
      rockDark: "#2a4a60",
      rockMain: "#6fa8c4",
      rockLight: "#d4f6ff",
      rock2Dark: "#2f3f6b",
      rock2Main: "#7d8fd6",
      rock2Light: "#dbe6ff",
      armorDark: "#284a4c",
      armorMain: "#76b0a8",
      armorLight: "#e2fff6",
      armorGlow: "#8ff2ff",
      cometDark: "#2a5c7a",
      cometMain: "#8fe4ff",
      cometLight: "#f0fdff",
      cometTrail: "#58d6ff",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#86b3c8",
      panel: "#061a28",
      panelEdge: "#6fd8ff",
      accent: "#9df2ff",
      danger: "#ff5548",
      mineBody: "#1e3446",
      mineLight: "#ff6f5a",
      hunterDark: "#1f3a50",
      hunterMain: "#5fb8e0",
      hunterLight: "#e0fbff",
      hunterEye: "#ff5548",
      wellA: "#1a4a66",
      wellB: "#6fe8ff",
      wellCore: "#04101c",
    },
  },
  {
    key: "vesper",
    world: 3,
    stage: 2,
    name: "VESPER'S SPIRE",
    tag: "W3-2 // RIVAL ENFORCER",
    subtitle: "AZURE LATTICE // SYNDICATE SPIRE",
    quota: 13,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 2, armored: 2, comets: 2 },
    rockSpeed: [14, 26],
    smallSpeed: [20, 34],
    armorSpeed: [10, 18],
    cometSpeed: [46, 70],
    mines: { initial: 2, max: 3, every: 9.0 },
    hunters: { count: 2, first: 3.4, every: 5.5 },
    gravity: null,
    boss: { kind: "rival", name: "VESPER-4", hp: 26, orbitR: 54, orbitSpeed: 0.42 },
    beaconFirst: 1.8,
    beaconEvery: 5.0,
    maxPickups: 2,
    pickupCycle: ["rapid", "twin", "shield", "magnet", "slow", "repair"],
    looseSalvage: 2,
    introLines: [
      "SYNDICATE ACE VESPER-4 GUARDS THE SPIRE.",
      "OUTFLY ITS SALVO AND CLEAR THE WRECK.",
    ],
    objectiveLine: "CLEAR FIELD + HAUL 13 SALVAGE + BEAT VESPER-4",
    clearTitle: "VESPER-4 REPELLED",
    clearLine: "SYNDICATE ACE FALLS BACK",
    nextLine: "NEXT: PRISM CITADEL",
    pal: {
      bg: "#0a0a1c",
      field: "#101028",
      starA: "#26244e",
      starB: "#5a55b5",
      streakA: "#1e1e44",
      streakB: "#3c3a80",
      border: "#4a4890",
      bracket: "#ffd166",
      rockDark: "#38365e",
      rockMain: "#8a86c0",
      rockLight: "#e0dcf8",
      rock2Dark: "#4a3058",
      rock2Main: "#a878c0",
      rock2Light: "#f0d8f8",
      armorDark: "#4a3c2a",
      armorMain: "#b89a58",
      armorLight: "#fff0b8",
      armorGlow: "#ffd166",
      cometDark: "#2a4f7a",
      cometMain: "#8fc8ff",
      cometLight: "#eef8ff",
      cometTrail: "#b39dff",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#a39ed0",
      panel: "#12102c",
      panelEdge: "#b39dff",
      accent: "#ffd166",
      danger: "#ff5a55",
      mineBody: "#282648",
      mineLight: "#ff5548",
      hunterDark: "#2c2250",
      hunterMain: "#a878e0",
      hunterLight: "#f0e0ff",
      hunterEye: "#ff5548",
      wellA: "#3a2a6b",
      wellB: "#b39dff",
      wellCore: "#0a0a1c",
    },
  },
  {
    key: "prism",
    world: 3,
    stage: 3,
    name: "PRISM CITADEL",
    tag: "W3-3 // AZURE LATTICE CORE",
    subtitle: "AZURE LATTICE // PRISM RELAY",
    quota: 14,
    startX: 160,
    startY: 198,
    rocks: { large: 3, small: 2, armored: 3, comets: 2 },
    rockSpeed: [14, 26],
    smallSpeed: [18, 32],
    armorSpeed: [10, 18],
    cometSpeed: [50, 76],
    mines: { initial: 2, max: 4, every: 8.5 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: { x: 160, y: 106, strength: 38, range: 175, coreR: 11 },
    boss: { kind: "matriarch", name: "LATTICE MATRIARCH", hp: 40, orbitR: 48, orbitSpeed: 0.38 },
    beaconFirst: 1.6,
    beaconEvery: 4.6,
    maxPickups: 3,
    pickupCycle: ["repair", "shield", "rapid", "twin", "magnet", "slow"],
    introLines: [
      "THE LATTICE MATRIARCH HARVESTS THE PRISM RELAY.",
      "SHATTER ITS SHELL AND CLAIM THE SYNDICATE KEY.",
    ],
    objectiveLine: "CLEAR FIELD + HAUL 14 SALVAGE + KILL MATRIARCH",
    clearTitle: "LATTICE MATRIARCH SHATTERED",
    clearLine: "PRISM CITADEL SECURED",
    nextLine: "NEXT: WORLD 4 // OBSIDIAN SPIRE",
    pal: {
      bg: "#120a1a",
      field: "#1c1028",
      starA: "#3a1e52",
      starB: "#8a44b8",
      streakA: "#2e1444",
      streakB: "#5a2478",
      border: "#6b2a90",
      bracket: "#ff9de2",
      rockDark: "#3c2c56",
      rockMain: "#9276bc",
      rockLight: "#eedcff",
      rock2Dark: "#4a2a44",
      rock2Main: "#b06a92",
      rock2Light: "#ffd6ec",
      armorDark: "#3a2848",
      armorMain: "#a07cb8",
      armorLight: "#ffe0ff",
      armorGlow: "#ff8ae2",
      cometDark: "#2e3f7a",
      cometMain: "#9db8ff",
      cometLight: "#eef2ff",
      cometTrail: "#ff8ae2",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#b69ad0",
      panel: "#1c0e2c",
      panelEdge: "#ff7ad6",
      accent: "#ff9de2",
      danger: "#ff4a5a",
      mineBody: "#32203e",
      mineLight: "#ff5548",
      hunterDark: "#32204a",
      hunterMain: "#d06be0",
      hunterLight: "#ffe0ff",
      hunterEye: "#ff5548",
      wellA: "#4a1a66",
      wellB: "#ff8ae2",
      wellCore: "#120a1a",
    },
  },
  {
    key: "eclipse",
    world: 4,
    stage: 1,
    name: "ECLIPSE GATE",
    tag: "W4-1 // OBSIDIAN SPIRE",
    subtitle: "OBSIDIAN SPIRE // FINAL STRONGHOLD",
    quota: 15,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 3, armored: 3, comets: 2 },
    rockSpeed: [16, 28],
    smallSpeed: [22, 36],
    armorSpeed: [12, 20],
    cometSpeed: [52, 80],
    mines: { initial: 3, max: 5, every: 7.5 },
    hunters: { count: 4, first: 2.2, every: 4.2 },
    gravity: null,
    boss: null,
    beaconFirst: 1.4,
    beaconEvery: 4.4,
    maxPickups: 3,
    pickupCycle: ["twin", "shield", "rapid", "repair", "magnet", "slow"],
    introLines: [
      "THE OBSIDIAN GATE IS A GAUNTLET OF MINES AND HUNTERS.",
      "PUNCH THROUGH THE PERIMETER TO THE THRONE.",
    ],
    objectiveLine: "CLEAR ROCKS + HAUL 15 SALVAGE + SCRAP 4 HUNTERS",
    clearTitle: "ECLIPSE GATE BREACHED",
    clearLine: "STRONGHOLD PERIMETER OPEN",
    nextLine: "NEXT: MAGPIE PRIME",
    pal: {
      bg: "#060608",
      field: "#0c0c12",
      starA: "#2a2226",
      starB: "#6a4a44",
      streakA: "#1e181c",
      streakB: "#3c2c2a",
      border: "#5a2a24",
      bracket: "#ff7a3d",
      rockDark: "#34303a",
      rockMain: "#847c8a",
      rockLight: "#e4dce6",
      rock2Dark: "#3e2a34",
      rock2Main: "#94647a",
      rock2Light: "#f2d0dc",
      armorDark: "#3a2e2c",
      armorMain: "#a0846a",
      armorLight: "#ffe2c4",
      armorGlow: "#ff9a3d",
      cometDark: "#3a3a5a",
      cometMain: "#a8a8e0",
      cometLight: "#f4f4ff",
      cometTrail: "#ff7a3d",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#aa9a9a",
      panel: "#100c12",
      panelEdge: "#a33a2a",
      accent: "#ff7a3d",
      danger: "#ff4a3a",
      mineBody: "#2c2630",
      mineLight: "#ff5548",
      hunterDark: "#3a2428",
      hunterMain: "#d06b5a",
      hunterLight: "#ffdcd0",
      hunterEye: "#ff5548",
      wellA: "#4a1a14",
      wellB: "#ff7a3d",
      wellCore: "#080608",
    },
  },
  {
    key: "prime",
    world: 4,
    stage: 2,
    name: "MAGPIE PRIME",
    tag: "W4-2 // REMATCH",
    subtitle: "OBSIDIAN SPIRE // RIVAL REMATCH",
    quota: 15,
    startX: SHIP_START_X,
    startY: SHIP_START_Y,
    rocks: { large: 3, small: 3, armored: 2, comets: 2 },
    rockSpeed: [16, 28],
    smallSpeed: [22, 36],
    armorSpeed: [12, 20],
    cometSpeed: [50, 78],
    mines: { initial: 2, max: 3, every: 9.0 },
    hunters: { count: 2, first: 3.2, every: 5.2 },
    gravity: null,
    boss: { kind: "rival", name: "MAGPIE PRIME", hp: 32, orbitR: 56, orbitSpeed: 0.46 },
    beaconFirst: 1.6,
    beaconEvery: 4.8,
    maxPickups: 3,
    pickupCycle: ["repair", "twin", "rapid", "shield", "magnet", "slow"],
    looseSalvage: 2,
    introLines: [
      "MAGPIE-9 RETURNS REBUILT AS MAGPIE PRIME.",
      "WIN THE REMATCH AND TAKE ITS GATE CODES.",
    ],
    objectiveLine: "CLEAR FIELD + HAUL 15 SALVAGE + BEAT MAGPIE PRIME",
    clearTitle: "MAGPIE PRIME STAND-DOWN",
    clearLine: "REMATCH WON // GATE CODES SURRENDERED",
    nextLine: "NEXT: OBSIDIAN THRONE",
    pal: {
      bg: "#100810",
      field: "#1a0c18",
      starA: "#3e1e30",
      starB: "#96406a",
      streakA: "#2c121e",
      streakB: "#542034",
      border: "#7a2a48",
      bracket: "#ffb347",
      rockDark: "#46343e",
      rockMain: "#a28696",
      rockLight: "#f4dce8",
      rock2Dark: "#40304f",
      rock2Main: "#9070b0",
      rock2Light: "#e8d0ff",
      armorDark: "#46322e",
      armorMain: "#b88a6a",
      armorLight: "#ffe8c8",
      armorGlow: "#ff9a4a",
      cometDark: "#2a4666",
      cometMain: "#8fd0ff",
      cometLight: "#eef9ff",
      cometTrail: "#ff7ab0",
      hudHull: "#ff9f8a",
      hudSalvage: "#ffd166",
      hudScore: "#ffe66d",
      hudDim: "#c09aaa",
      panel: "#200c18",
      panelEdge: "#ffb347",
      accent: "#ff5fa2",
      danger: "#ff4a3a",
      mineBody: "#34202a",
      mineLight: "#ff5548",
      hunterDark: "#44202e",
      hunterMain: "#e06b8a",
      hunterLight: "#ffd6e2",
      hunterEye: "#ff5548",
      wellA: "#4a1a30",
      wellB: "#ff5fa2",
      wellCore: "#100810",
    },
  },
  {
    key: "throne",
    world: 4,
    stage: 3,
    name: "OBSIDIAN THRONE",
    tag: "W4-3 // FINAL STRONGHOLD",
    subtitle: "OBSIDIAN SPIRE // SOVEREIGN THRONE",
    quota: 16,
    startX: 160,
    startY: 198,
    rocks: { large: 3, small: 2, armored: 3, comets: 2 },
    rockSpeed: [16, 28],
    smallSpeed: [22, 36],
    armorSpeed: [12, 20],
    cometSpeed: [54, 82],
    mines: { initial: 2, max: 4, every: 8.0 },
    hunters: { count: 0, first: 0, every: 0 },
    gravity: { x: 160, y: 106, strength: 42, range: 178, coreR: 12 },
    boss: {
      kind: "sovereign",
      name: "OBSIDIAN SOVEREIGN",
      hp: 48,
      orbitR: 50,
      orbitSpeed: 0.34,
      phases: 3,
    },
    beaconFirst: 1.6,
    beaconEvery: 4.4,
    maxPickups: 3,
    pickupCycle: ["repair", "shield", "rapid", "twin", "magnet", "slow"],
    introLines: [
      "THE OBSIDIAN SOVEREIGN RISES IN THREE PHASES.",
      "BREAK ITS THRONE AND END THE SYNDICATE.",
    ],
    objectiveLine: "CLEAR FIELD + HAUL 16 SALVAGE + KILL THE SOVEREIGN",
    clearTitle: "OBSIDIAN SOVEREIGN FALLS",
    clearLine: "SYNDICATE STRONGHOLD LIBERATED",
    nextLine: "CAMPAIGN COMPLETE",
    pal: {
      bg: "#07060c",
      field: "#0e0b16",
      starA: "#2a2440",
      starB: "#6a5a9a",
      streakA: "#1e1830",
      streakB: "#3a2e5a",
      border: "#5a3a70",
      bracket: "#ffcf5a",
      rockDark: "#363044",
      rockMain: "#8a7fa8",
      rockLight: "#ece4ff",
      rock2Dark: "#44304e",
      rock2Main: "#a078b8",
      rock2Light: "#f4dcff",
      armorDark: "#3c3040",
      armorMain: "#a88c9c",
      armorLight: "#ffe8e0",
      armorGlow: "#ffb04a",
      cometDark: "#2e3a66",
      cometMain: "#98b8ff",
      cometLight: "#eef2ff",
      cometTrail: "#ffcf5a",
      hudHull: "#ff9f8a",
      hudSalvage: "#7dffb3",
      hudScore: "#ffe66d",
      hudDim: "#b0a2c4",
      panel: "#120e1e",
      panelEdge: "#ff8a4a",
      accent: "#ffcf5a",
      danger: "#ff4a3a",
      mineBody: "#2c2638",
      mineLight: "#ff5548",
      hunterDark: "#38243e",
      hunterMain: "#d06b9a",
      hunterLight: "#ffd6e8",
      hunterEye: "#ff5548",
      wellA: "#3a1a4e",
      wellB: "#b06bff",
      wellCore: "#06040a",
    },
  },
];

const SHIP_PARTS = [
  { x: -7, y: 0, s: 3, c: "#256a99" },
  { x: -6, y: -2, s: 3, c: "#256a99" },
  { x: -6, y: 2, s: 3, c: "#256a99" },
  { x: -2, y: -5, s: 4, c: "#2e9bd6" },
  { x: -2, y: 5, s: 4, c: "#2e9bd6" },
  { x: 0, y: 0, s: 6, c: "#5fd0ff" },
  { x: 4, y: 0, s: 5, c: "#9eeeff" },
  { x: 8, y: 0, s: 4, c: "#f2fdff" },
];

function r(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(
    Math.round(x),
    Math.round(y),
    Math.max(1, Math.round(w)),
    Math.max(1, Math.round(h)),
  );
}

function txt(ctx, str, x, y, color, size = 10, align = "left") {
  ctx.fillStyle = color;
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.fillText(str, Math.round(x), Math.round(y));
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function wrapEntity(e, margin = 0) {
  if (e.x < X0 - margin) e.x += FW;
  else if (e.x > X1 + margin) e.x -= FW;
  if (e.y < Y0 - margin) e.y += FH;
  else if (e.y > Y1 + margin) e.y -= FH;
}

function dist2(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function createGame({ seed = 1, checkpoint = null, progress = undefined } = {}) {
  let rng = createRng(seed);
  let baseSeed = seed;
  let cycle = 1;
  let tuning = cycleTuning(1);
  let tierProgress = emptyProgress();
  let selectedTierIndex = 0;

  let state = "title";
  let phase = "play";
  let phaseTimer = 0;
  let score = 0;
  let hull = MAX_HULL;
  let message = "";
  let elapsed = 0;
  let levelIndex = 0;
  let config = LEVELS[0];
  let pal = config.pal;
  let collected = 0;
  let quota = config.quota;
  let salvageTotal = 0;
  let stageCheckpoint = null;
  let pendingNextCheckpoint = null;
  let restoredCheckpoint = null;
  let titleMenuSel = "new";
  let death = null;
  let clearBonusGained = 0;
  let tetherCooldown = 0;
  let tetherTimer = 0;
  let tetherUsed = false;
  let dashCooldown = 0;
  let dashTimer = 0;
  let dashUsed = false;

  let ship = {
    x: SHIP_START_X,
    y: SHIP_START_Y,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    thrusting: false,
    invuln: 0,
  };
  let fireCooldown = 0;
  let asteroids = [];
  let bullets = [];
  let enemyShots = [];
  let salvage = [];
  let pickups = [];
  let mines = [];
  let hunters = [];
  let particles = [];
  let explosions = [];
  let floaters = [];
  let gravity = null;
  let boss = null;
  let bossSpawned = false;
  let bossDefeated = false;
  let huntersTotal = 0;
  let huntersSpawned = 0;
  let huntersKilled = 0;
  let hunterTimer = 0;
  let mineTimer = 0;
  let beaconTimer = 0;
  let pickupIndex = 0;
  let rapidTimer = 0;
  let twinTimer = 0;
  let magnetTimer = 0;
  let slowTimer = 0;
  let shieldCharges = 0;
  let toastText = "";
  let toastTimer = 0;
  let bannerKind = "";
  let bannerTimer = 0;
  let bannerTitle = "";
  let bannerSub = "";
  let bannerLines = [];
  let bannerBonus = 0;
  let animTime = 0;
  let titleTime = 0;

  function enemyHp(base) {
    return Math.max(1, Math.round(base * tuning.enemyHpMul));
  }

  function pressure() {
    return tuning.pressureMul;
  }

  function pt(base) {
    return base / tuning.pressureMul;
  }

  function award(base) {
    const gained = Math.max(0, Math.round(base * tuning.scoreMul));
    score += gained;
    return gained;
  }

  function worldOfLevel(def) {
    return def && def.world ? def.world : 1;
  }

  function stageOfLevel(def) {
    return def && def.stage ? def.stage : 1;
  }

  function fmtMul(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "?";
    if (v >= 1000 || (v < 0.01 && v > 0)) return v.toExponential(1);
    return String(Math.round(v * 100) / 100);
  }

  function selectedTierKey() {
    return TIER_KEYS[selectedTierIndex] || "easy";
  }

  function cycleForTier(key) {
    if (key === "ascend") return ascendStartCycle(tierProgress);
    const base = standardTierCycle(key);
    return normalizeCycle(base === null ? 1 : base);
  }

  function clearCollections() {
    asteroids = [];
    bullets = [];
    enemyShots = [];
    salvage = [];
    pickups = [];
    mines = [];
    hunters = [];
    particles = [];
    explosions = [];
    floaters = [];
  }

  function resetPowerups() {
    rapidTimer = 0;
    twinTimer = 0;
    magnetTimer = 0;
    slowTimer = 0;
    shieldCharges = 0;
    tetherCooldown = 0;
    tetherTimer = 0;
    dashCooldown = 0;
    dashTimer = 0;
  }

  function makeAsteroidShape(radius) {
    const points = [];
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.35;
      const d = radius * (0.45 + rng.next() * 0.4);
      points.push({
        x: Math.cos(a) * d,
        y: Math.sin(a) * d,
        s: radius >= 13 ? 5 : 3,
        light: i % 3 === 0,
      });
    }
    return points;
  }

  function addAsteroid(x, y, size, vx, vy, kind = "rock") {
    let radius = 8;
    let hp = 1;
    let variant = 0;
    if (kind === "rock") {
      radius = size === 2 ? 16 : 8;
      variant = rng.next() < 0.5 ? 0 : 1;
    } else if (kind === "armored") {
      radius = 13;
      hp = 3;
      variant = 2;
    } else if (kind === "comet") {
      radius = 8;
      hp = 1;
      variant = 3;
    }
    hp = enemyHp(hp);
    asteroids.push({
      x,
      y,
      vx,
      vy,
      size,
      kind,
      r: radius,
      hp,
      maxHp: hp,
      rot: rng.next() * Math.PI * 2,
      spin: (rng.next() * 2 - 1) * (kind === "comet" ? 2.6 : 1.3),
      shape: makeAsteroidShape(radius),
      variant,
      hitFlash: 0,
    });
  }

  function pickSpawnPoint(radius, away = 70) {
    const margin = radius + 3;
    const sx = ship ? ship.x : SHIP_START_X;
    const sy = ship ? ship.y : SHIP_START_Y;
    for (let attempt = 0; attempt < 160; attempt++) {
      const x = X0 + margin + rng.next() * Math.max(4, FW - margin * 2);
      const y = Y0 + margin + rng.next() * Math.max(4, FH - margin * 2);
      if (dist2(x, y, sx, sy) < away * away) continue;
      let ok = true;
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const need = radius + a.r + 8;
        if (dist2(x, y, a.x, a.y) < need * need) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      for (let i = 0; i < mines.length; i++) {
        const m = mines[i];
        const need = radius + 16;
        if (dist2(x, y, m.x, m.y) < need * need) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      if (gravity && dist2(x, y, gravity.x, gravity.y) < (radius + 14) * (radius + 14)) {
        continue;
      }
      if (ok) return { x, y };
    }
    return {
      x: X0 + 40 + rng.next() * Math.max(1, FW - 80),
      y: Y0 + 40 + rng.next() * Math.max(1, FH - 80),
    };
  }

  function placeRock(kind, size, speedRange) {
    const radius = kind === "armored" ? 13 : size === 2 ? 16 : 8;
    const pos = pickSpawnPoint(radius, 72);
    const a = rng.next() * Math.PI * 2;
    const sp =
      (speedRange[0] + rng.next() * Math.max(0, speedRange[1] - speedRange[0])) * pressure();
    addAsteroid(pos.x, pos.y, size, Math.cos(a) * sp, Math.sin(a) * sp, kind);
    if (kind === "rock" && size === 2) salvageTotal += 2;
    else if (kind === "armored") salvageTotal += 2;
    else salvageTotal += 1;
  }

  function spawnParticles(x, y, colors, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng.next() * 0.5;
      const sp = speed * (0.4 + rng.next() * 0.8);
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        life: 0.28 + rng.next() * 0.25,
        color: colors[i % colors.length],
        size: i % 3 === 0 ? 3 : 2,
      });
    }
  }

  function spawnExplosion(x, y, colors, count, speed, radius) {
    explosions.push({ x, y, t: 0, max: 0.36, radius, colors });
    spawnParticles(x, y, colors, count, speed);
  }

  function addFloater(text, x, y, color) {
    floaters.push({ x, y, vy: 18, life: 0.8, max: 0.8, text, color });
  }

  function spawnPickup(type, x, y, vx = 0, vy = 0, life = 14) {
    pickups.push({
      type,
      x,
      y,
      vx,
      vy,
      life,
      maxLife: life,
      phase: rng.next() * Math.PI * 2,
    });
  }

  function maybeDropPickup(x, y, chance) {
    if (pickups.length >= 4) return;
    if (rng.next() < chance) {
      const type = PICKUP_KEYS[rng.int(0, PICKUP_KEYS.length - 1)];
      const a = rng.next() * Math.PI * 2;
      const sp = 12 + rng.next() * 16;
      spawnPickup(type, x, y, Math.cos(a) * sp, Math.sin(a) * sp, 13);
    }
  }

  function spawnBeacon() {
    const cycle = config.pickupCycle;
    const type = cycle[pickupIndex % cycle.length];
    pickupIndex += 1;
    const pos = pickSpawnPoint(12, 52);
    const a = rng.next() * Math.PI * 2;
    const sp = 14 + rng.next() * 18;
    spawnPickup(type, pos.x, pos.y, Math.cos(a) * sp, Math.sin(a) * sp, 15);
  }

  function spawnMine(x, y, drift = true) {
    const a = rng.next() * Math.PI * 2;
    const sp = drift ? (8 + rng.next() * 14) * pressure() : 0;
    mines.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      r: 7,
      phase: rng.next() * Math.PI * 2,
      hitFlash: 0,
    });
  }

  function spawnHunter() {
    const pos = pickSpawnPoint(12, 96);
    const a = rng.next() * Math.PI * 2;
    const hp = enemyHp(2);
    hunters.push({
      x: pos.x,
      y: pos.y,
      vx: Math.cos(a) * 20,
      vy: Math.sin(a) * 20,
      r: 10,
      hp,
      maxHp: hp,
      angle: a,
      fireTimer: pt(0.9 + rng.next() * 0.9),
      hitFlash: 0,
      phase: rng.next() * Math.PI * 2,
    });
    huntersSpawned += 1;
  }

  function spawnBoss() {
    bossSpawned = true;
    const def = config.boss;
    const kind = def.kind || "forge";
    const gc = gravity || { x: W / 2, y: 110 };
    let a = Math.atan2(ship.y - gc.y, ship.x - gc.x) + Math.PI;
    if (!Number.isFinite(a)) a = 0;
    const orbitR = def.orbitR;
    const bx = clamp(gc.x + Math.cos(a) * orbitR, X0 + 30, X1 - 30);
    const by = clamp(gc.y + Math.sin(a) * orbitR, Y0 + 26, Y1 - 26);
    const hp = enemyHp(def.hp);
    boss = {
      kind,
      name: def.name || "FORGED CORE",
      x: bx,
      y: by,
      r: kind === "rival" ? 17 : 22,
      hp,
      maxHp: hp,
      orbitA: a,
      orbitR,
      orbitSpeed: def.orbitSpeed * pressure(),
      fireTimer: pt(1.7),
      hitFlash: 0,
      spawnTimer: pt(1.6),
      spawnTotal: pt(1.6),
      phase: rng.next() * Math.PI * 2,
      shotFlip: 0,
      patrol: 0,
      phases: Math.max(1, Math.trunc(def.phases || 1)),
      stagePhase: 1,
    };
    toastText = `WARNING // ${boss.name}`;
    toastTimer = 2.0;
    beep(110, 0.28, { slide: 70, gain: 0.045, type: "sawtooth" });
  }

  function stageSeedFor(index) {
    const raw = Number(baseSeed);
    const seedNum = Number.isFinite(raw) ? Math.trunc(raw) >>> 0 : 1;
    return ((seedNum + Math.imul(index + 1, 0x9e3779b9)) >>> 0) || 1;
  }

  function loadLevel(index, showBanner) {
    levelIndex = clamp(index | 0, 0, LEVELS.length - 1);
    config = LEVELS[levelIndex];
    pal = config.pal;
    phase = "play";
    phaseTimer = 0;
    death = null;
    clearBonusGained = 0;
    collected = 0;
    quota = config.quota;
    salvageTotal = 0;
    clearCollections();
    gravity = config.gravity ? { ...config.gravity } : null;
    boss = null;
    bossSpawned = false;
    bossDefeated = false;
    huntersTotal = config.hunters.count;
    huntersSpawned = 0;
    huntersKilled = 0;
    hunterTimer = config.hunters.count > 0 ? pt(config.hunters.first) : 0;
    mineTimer = config.mines.every > 0 ? pt(config.mines.every) : 0;
    beaconTimer = config.beaconFirst;
    pickupIndex = 0;
    resetPowerups();
    tetherUsed = false;
    dashUsed = false;
    fireCooldown = 0;
    toastText = "";
    toastTimer = 0;
    bannerKind = showBanner ? "intro" : "";
    bannerTimer = showBanner ? 2.6 : 0;
    bannerTitle = config.name;
    bannerSub = config.subtitle;
    bannerLines = config.introLines.slice();
    bannerBonus = 0;
    message = "";
    ship = {
      x: config.startX,
      y: config.startY,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrusting: false,
      invuln: 1.5,
    };

    const sSeed = stageSeedFor(levelIndex);
    rng = createRng(cycle === 1 ? sSeed : mixCycleSeed(sSeed, cycle));

    const rc = config.rocks;
    for (let i = 0; i < rc.large; i++) placeRock("rock", 2, config.rockSpeed);
    for (let i = 0; i < rc.small; i++) placeRock("rock", 1, config.smallSpeed);
    for (let i = 0; i < rc.armored; i++) placeRock("armored", 2, config.armorSpeed);
    for (let i = 0; i < rc.comets; i++) placeRock("comet", 1, config.cometSpeed);

    for (let i = 0; i < config.mines.initial; i++) {
      const pos = pickSpawnPoint(9, 84);
      spawnMine(pos.x, pos.y, true);
    }

    if (config.looseSalvage > 0) {
      const count = config.looseSalvage;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + 0.65;
        const rad = 58 + (i % 3) * 11;
        const sx = clamp(ship.x + Math.cos(a) * rad, X0 + 16, X1 - 16);
        const sy = clamp(ship.y + Math.sin(a) * rad, Y0 + 16, Y1 - 16);
        dropSalvage(sx, sy, 0, 0);
      }
    }

    stageCheckpoint = {
      v: 1,
      seed: baseSeed,
      level: levelIndex + 1,
      world: worldOfLevel(config),
      stage: stageOfLevel(config),
      cycle,
      score: Math.floor(score),
      lives: Math.max(1, hull),
    };
  }

  function validateCheckpoint(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > LEVEL_COUNT) return null;
    const def = LEVELS[levelN - 1];
    if (Number(raw.world) !== worldOfLevel(def) || Number(raw.stage) !== stageOfLevel(def)) {
      return null;
    }
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > 999999999) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > MAX_HULL) return null;
    const cycleN =
      typeof raw.cycle === "number" &&
      Number.isInteger(raw.cycle) &&
      raw.cycle >= 1 &&
      raw.cycle <= 99
        ? normalizeCycle(raw.cycle)
        : 1;
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: worldOfLevel(def),
      stage: stageOfLevel(def),
      cycle: cycleN,
      score: Math.floor(scoreN),
      lives: livesN,
    };
  }

  function resetAll(seedValue) {
    baseSeed = seedValue === undefined ? 1 : seedValue;
    rng = createRng(baseSeed);
    state = "title";
    phase = "play";
    phaseTimer = 0;
    cycle = 1;
    tuning = cycleTuning(1);
    score = 0;
    hull = MAX_HULL;
    message = "";
    elapsed = 0;
    levelIndex = 0;
    config = LEVELS[0];
    pal = config.pal;
    collected = 0;
    quota = config.quota;
    salvageTotal = 0;
    clearCollections();
    gravity = null;
    boss = null;
    bossSpawned = false;
    bossDefeated = false;
    huntersTotal = 0;
    huntersSpawned = 0;
    huntersKilled = 0;
    hunterTimer = 0;
    mineTimer = 0;
    beaconTimer = 0;
    pickupIndex = 0;
    resetPowerups();
    tetherUsed = false;
    dashUsed = false;
    fireCooldown = 0;
    toastText = "";
    toastTimer = 0;
    bannerKind = "";
    bannerTimer = 0;
    bannerTitle = "";
    bannerSub = "";
    bannerLines = [];
    bannerBonus = 0;
    animTime = 0;
    titleTime = 0;
    death = null;
    clearBonusGained = 0;
    stageCheckpoint = null;
    pendingNextCheckpoint = null;
    restoredCheckpoint = null;
    titleMenuSel = "new";
    ship = {
      x: SHIP_START_X,
      y: SHIP_START_Y,
      vx: 0,
      vy: 0,
      angle: -Math.PI / 2,
      thrusting: false,
      invuln: 0,
    };
  }

  function startRunInternal(showIntroBanner, runCycle = 1) {
    state = "playing";
    phase = "play";
    phaseTimer = 0;
    cycle = normalizeCycle(runCycle);
    tuning = cycleTuning(cycle);
    score = 0;
    hull = MAX_HULL;
    message = "";
    elapsed = 0;
    levelIndex = 0;
    titleTime = 0;
    animTime = 0;
    death = null;
    clearBonusGained = 0;
    bannerKind = "";
    bannerTimer = 0;
    bannerTitle = "";
    bannerSub = "";
    bannerLines = [];
    bannerBonus = 0;
    stageCheckpoint = null;
    pendingNextCheckpoint = null;
    restoredCheckpoint = null;
    titleMenuSel = "new";
    loadLevel(0, showIntroBanner);
  }

  function applyCheckpoint(cp) {
    baseSeed = cp.seed;
    cycle = normalizeCycle(cp.cycle);
    tuning = cycleTuning(cycle);
    score = cp.score;
    hull = cp.lives;
    message = "";
    elapsed = 0;
    titleTime = 0;
    animTime = 0;
    death = null;
    clearBonusGained = 0;
    state = "playing";
    restoredCheckpoint = null;
    pendingNextCheckpoint = null;
    titleMenuSel = "new";
    loadLevel(cp.level - 1, true);
  }

  function reset(seedValue = 1, options = {}) {
    if (seedValue && typeof seedValue === "object") {
      options = seedValue;
      seedValue = 1;
    }
    const opts = options && typeof options === "object" ? options : {};
    resetAll(seedValue === undefined ? 1 : seedValue);
    tierProgress = normalizeProgress(
      Object.prototype.hasOwnProperty.call(opts, "progress") ? opts.progress : undefined,
    );
    const cp = validateCheckpoint(opts.checkpoint);
    restoredCheckpoint = cp;
    if (cp) {
      levelIndex = cp.level - 1;
      config = LEVELS[levelIndex];
      pal = config.pal;
      cycle = cp.cycle;
      tuning = cycleTuning(cycle);
      score = cp.score;
      hull = cp.lives;
      const cpTierKey = tierKeyForCycle(cp.cycle);
      selectedTierIndex = Math.max(0, TIER_KEYS.indexOf(cpTierKey));
      titleMenuSel = "continue";
    } else {
      selectedTierIndex = 0;
      titleMenuSel = "new";
    }
    if (opts.skipTitle === true) {
      if (cp) {
        applyCheckpoint(cp);
      } else {
        startRunInternal(false);
      }
    }
  }

  function startRun() {
    if (state !== "title") return;
    const selKey = selectedTierKey();
    if (
      restoredCheckpoint &&
      titleMenuSel === "continue" &&
      selKey === tierKeyForCycle(restoredCheckpoint.cycle)
    ) {
      const cp = restoredCheckpoint;
      resetAll(cp.seed);
      applyCheckpoint(cp);
      return;
    }
    if (!isTierUnlocked(selKey, tierProgress)) return;
    const runSeed = baseSeed;
    const startCycle = cycleForTier(selKey);
    resetAll(runSeed);
    startRunInternal(true, startCycle);
  }

  function slowFactor() {
    return slowTimer > 0 ? 0.42 : 1;
  }

  function applyWellPull(e, mult, step) {
    if (!gravity) return;
    const dx = gravity.x - e.x;
    const dy = gravity.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d <= 0.001 || d > gravity.range) return;
    const pull = gravity.strength * mult * (1 - d / gravity.range);
    e.vx += (dx / d) * pull * step;
    e.vy += (dy / d) * pull * step;
  }

  function dropSalvage(x, y, vx, vy) {
    salvage.push({
      x,
      y,
      vx,
      vy,
      phase: rng.next() * Math.PI * 2,
    });
  }

  function breakAsteroid(ast, index, bulletAngle) {
    asteroids.splice(index, 1);
    const bx = Math.cos(bulletAngle + Math.PI / 2);
    const by = Math.sin(bulletAngle + Math.PI / 2);
    if (ast.kind === "rock" && ast.size === 2) {
      award(20);
      for (let s = -1; s <= 1; s += 2) {
        const vx = ast.vx + bx * s * 28 + (rng.next() - 0.5) * 18;
        const vy = ast.vy + by * s * 28 + (rng.next() - 0.5) * 18;
        addAsteroid(ast.x + bx * s * 7, ast.y + by * s * 7, 1, vx, vy, "rock");
      }
      spawnParticles(ast.x, ast.y, [pal.rockLight, pal.rockMain, "#ffd166"], 8, 85);
      beep(180, 0.05, { gain: 0.02 });
    } else if (ast.kind === "armored") {
      const gained = award(30);
      for (let s = -1; s <= 1; s += 2) {
        dropSalvage(
          ast.x + bx * s * 4,
          ast.y + by * s * 4,
          ast.vx * 0.3 + bx * s * 24,
          ast.vy * 0.3 + by * s * 24,
        );
      }
      spawnParticles(ast.x, ast.y, [pal.armorLight, pal.armorGlow, "#ffd166", pal.armorMain], 14, 105);
      spawnExplosion(ast.x, ast.y, [pal.armorGlow, pal.armorLight], 8, 90, 20);
      addFloater(`+${gained}`, ast.x, ast.y - 10, pal.armorLight);
      maybeDropPickup(ast.x, ast.y, 0.4);
      beep(150, 0.1, { slide: 80, gain: 0.035 });
    } else if (ast.kind === "comet") {
      const gained = award(15);
      dropSalvage(ast.x, ast.y, ast.vx * 0.28, ast.vy * 0.28);
      spawnParticles(ast.x, ast.y, [pal.cometLight, pal.cometMain, pal.cometTrail], 12, 105);
      addFloater(`+${gained}`, ast.x, ast.y - 10, pal.cometLight);
      maybeDropPickup(ast.x, ast.y, 0.26);
      beep(420, 0.05, { slide: 620, gain: 0.025 });
    } else {
      award(10);
      dropSalvage(ast.x, ast.y, ast.vx * 0.35, ast.vy * 0.35);
      spawnParticles(ast.x, ast.y, ["#7dffb3", "#d8fff0", pal.rockLight], 9, 90);
      maybeDropPickup(ast.x, ast.y, 0.1);
      beep(260, 0.04, { gain: 0.02 });
    }
  }

  function detonateMine(index, byPlayer) {
    const m = mines[index];
    if (!m) return;
    mines.splice(index, 1);
    const blast = 27;
    const inBlast = dist2(ship.x, ship.y, m.x, m.y) <= blast * blast;
    spawnExplosion(m.x, m.y, ["#ffd166", "#ff8b6b", pal.mineLight, "#fff3b0"], 16, 130, 26);
    beep(95, 0.16, { slide: 50, gain: 0.045, type: "sawtooth" });
    if (byPlayer) {
      const gained = award(15);
      addFloater(`+${gained}`, m.x, m.y - 10, "#ffd166");
      maybeDropPickup(m.x, m.y, 0.28);
    }
    if (inBlast) damageHull(m.x, m.y, "MINE BLAST");
  }

  function destroyHunter(index) {
    const h = hunters[index];
    if (!h) return;
    hunters.splice(index, 1);
    huntersKilled += 1;
    const gained = award(60);
    spawnExplosion(h.x, h.y, [pal.hunterLight, pal.hunterMain, "#ffd166", "#ff8b6b"], 16, 120, 24);
    addFloater(`+${gained}`, h.x, h.y - 10, pal.hunterLight);
    maybeDropPickup(h.x, h.y, 0.55);
    beep(210, 0.12, { slide: 90, gain: 0.04 });
  }

  function damageBoss(dmg, bx, by) {
    if (!boss || bossDefeated || boss.spawnTimer > 0) return;
    boss.hp -= dmg;
    boss.hitFlash = 0.1;
    award(5);
    spawnParticles(bx, by, ["#ffd166", "#ff8b6b", "#fff3b0", pal.armorLight], 4, 65);
    if (boss.hp <= 0) {
      boss.hp = 0;
      bossDefeated = true;
      const gained = award(300);
      addFloater(`+${gained}`, boss.x, boss.y - 20, "#ffd166");
      spawnExplosion(boss.x, boss.y, ["#fff3b0", "#ffd166", "#ff8b6b", pal.wellB], 34, 150, 52);
      spawnPickup("repair", boss.x, boss.y, 0, 0, 16);
      if (pickups.length < 4) spawnPickup("magnet", boss.x + 8, boss.y - 8, -10, 8, 16);
      beep(90, 0.4, { slide: 40, gain: 0.06, type: "sawtooth" });
    } else {
      beep(300, 0.035, { gain: 0.018 });
    }
  }

  function makeShipShards(angle) {
    const cols = ["#9eeeff", "#f2fdff", "#2aa8d8", "#ffb347", "#ff6b3d", "#123a6b"];
    const shards = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2 + 0.21 + angle * 0.15;
      shards.push({
        dx: Math.cos(a),
        dy: Math.sin(a) - 0.25,
        speed: 34 + (i % 5) * 16,
        size: 2 + (i % 3),
        color: cols[i % cols.length],
        drift: i % 2 === 0 ? 1 : -1,
      });
    }
    return shards;
  }

  function enterHitBeat(cause) {
    phase = "hit";
    bannerTimer = 0;
    toastTimer = 0;
    enemyShots = [];
    bullets = [];
    ship.invuln = 0;
    ship.thrusting = false;
    const total = HIT_BEAT_TIME;
    death = {
      kind: "hit",
      x: ship.x,
      y: ship.y,
      angle: ship.angle,
      timer: total,
      total,
      cause: cause || "IMPACT",
      lives: hull,
      shards: makeShipShards(ship.angle),
    };
    spawnExplosion(ship.x, ship.y, ["#ff8b6b", "#ffd166", "#fff3b0"], 14, 120, 26);
    spawnParticles(ship.x, ship.y, ["#9eeeff", "#f2fdff", "#ffb347", "#ff5548"], 18, 135);
    addFloater("HULL -1", ship.x, ship.y - 16, "#ff9f9f");
    beep(150, 0.18, { slide: 64, gain: 0.05, type: "sawtooth" });
  }

  function triggerOver(cause) {
    hull = 0;
    phase = "dying";
    bannerTimer = 0;
    toastTimer = 0;
    enemyShots = [];
    bullets = [];
    ship.invuln = 0;
    ship.thrusting = false;
    const total = DYING_BEAT_TIME;
    death = {
      kind: "dying",
      x: ship.x,
      y: ship.y,
      angle: ship.angle,
      timer: total,
      total,
      cause: cause || "IMPACT",
      lives: 0,
      shards: makeShipShards(ship.angle),
    };
    spawnExplosion(ship.x, ship.y, ["#fff3b0", "#ffd166", "#ff8b6b", "#ff5548"], 28, 150, 42);
    spawnParticles(ship.x, ship.y, ["#9eeeff", "#f2fdff", "#ffb347", "#ff5548", "#123a6b"], 24, 150);
    beep(110, 0.35, { slide: 40, gain: 0.06, type: "sawtooth" });
  }

  function finishOver() {
    state = "over";
    phase = "done";
    bannerTimer = 0;
    toastTimer = 0;
    const cause = death && death.cause ? death.cause : "IMPACT";
    message = `HULL BREACHED // ${cause} // NOVA ADRIFT`;
    if (death) death.timer = 0;
  }

  function respawnAfterHit() {
    death = null;
    phase = "play";
    enemyShots = [];
    bullets = [];
    ship.x = config.startX;
    ship.y = config.startY;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.thrusting = false;
    ship.invuln = 1.8;
    fireCooldown = 0;
    toastText = `HULL ${hull} // RE-ENGAGED`;
    toastTimer = 1.2;
    spawnParticles(ship.x, ship.y, ["#58d6ff", "#e8fbff", "#ffffff"], 10, 85);
    beep(420, 0.1, { slide: 720, gain: 0.03 });
  }

  function damageHull(sourceX, sourceY, cause) {
    if (phase !== "play" || ship.invuln > 0 || state !== "playing") return;
    let nx = ship.x - sourceX;
    let ny = ship.y - sourceY;
    const d = Math.hypot(nx, ny);
    if (d > 0.001) {
      nx /= d;
      ny /= d;
    } else {
      nx = -Math.cos(ship.angle);
      ny = -Math.sin(ship.angle);
    }
    if (shieldCharges > 0) {
      shieldCharges -= 1;
      ship.invuln = 1.5;
      ship.x += nx * 6;
      ship.y += ny * 6;
      wrapEntity(ship);
      ship.vx += nx * 90;
      ship.vy += ny * 90;
      spawnParticles(ship.x, ship.y, ["#58d6ff", "#e8fbff", "#9eeeff"], 12, 110);
      spawnExplosion(ship.x, ship.y, ["#58d6ff", "#e8fbff"], 6, 70, 18);
      toastText = "SHIELD ABSORBED";
      toastTimer = 1.25;
      beep(240, 0.12, { slide: 130, gain: 0.035 });
      return;
    }
    hull -= 1;
    if (hull <= 0) {
      triggerOver(cause);
    } else {
      enterHitBeat(cause);
    }
  }

  function activateTether() {
    if (tetherCooldown > 0 || tetherTimer > 0) return false;
    tetherCooldown = TETHER_COOLDOWN;
    tetherTimer = TETHER_ACTIVE_TIME;
    tetherUsed = true;
    toastText = "TETHER PULSE";
    toastTimer = 1.1;
    let caught = 0;
    for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
      const s = enemyShots[i];
      if (dist2(ship.x, ship.y, s.x, s.y) <= TETHER_RADIUS * TETHER_RADIUS) {
        enemyShots.splice(i, 1);
        caught += 1;
        spawnParticles(s.x, s.y, ["#58d6ff", "#fff3b0", "#ffffff"], 5, 70);
      }
    }
    if (caught > 0) {
      const gained = award(5 * caught);
      addFloater(`+${gained}`, ship.x, ship.y - 18, "#58d6ff");
    }
    for (let i = 0; i < salvage.length; i += 1) {
      const s = salvage[i];
      const dx = ship.x - s.x;
      const dy = ship.y - s.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d <= TETHER_RADIUS + 28) {
        const pull = Math.min(d - 3, 28);
        s.x += (dx / d) * pull;
        s.y += (dy / d) * pull;
        s.vx = (dx / d) * 175;
        s.vy = (dy / d) * 175;
      }
    }
    for (let i = 0; i < pickups.length; i += 1) {
      const p = pickups[i];
      const dx = ship.x - p.x;
      const dy = ship.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d <= TETHER_RADIUS + 28) {
        const pull = Math.min(d - 3, 26);
        p.x += (dx / d) * pull;
        p.y += (dy / d) * pull;
        p.vx = (dx / d) * 150;
        p.vy = (dy / d) * 150;
      }
    }
    for (let i = 0; i < mines.length; i += 1) {
      const m = mines[i];
      const dx = m.x - ship.x;
      const dy = m.y - ship.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d <= TETHER_RADIUS) {
        m.vx += (dx / d) * 75;
        m.vy += (dy / d) * 75;
      }
    }
    for (let i = 0; i < hunters.length; i += 1) {
      const h = hunters[i];
      const dx = h.x - ship.x;
      const dy = h.y - ship.y;
      const d = Math.hypot(dx, dy);
      if (d > 0.001 && d <= TETHER_RADIUS) {
        h.vx += (dx / d) * 95;
        h.vy += (dy / d) * 95;
      }
    }
    spawnExplosion(ship.x, ship.y, ["#58d6ff", "#e8fbff", "#ffd166"], 8, 80, TETHER_RADIUS * 0.55);
    spawnParticles(ship.x, ship.y, ["#58d6ff", "#e8fbff", "#ffffff"], 12, 115);
    beep(480, 0.16, { slide: 920, gain: 0.04, type: "triangle" });
    return true;
  }

  function activateDash() {
    if (dashCooldown > 0 || dashTimer > 0) return false;
    dashCooldown = DASH_COOLDOWN;
    dashTimer = DASH_ACTIVE_TIME;
    dashUsed = true;
    const dx = Math.cos(ship.angle);
    const dy = Math.sin(ship.angle);
    ship.vx += dx * DASH_BOOST;
    ship.vy += dy * DASH_BOOST;
    ship.invuln = Math.max(ship.invuln, DASH_INVULN);
    toastText = "VECTOR DASH";
    toastTimer = 1.0;
    let cleared = 0;
    for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
      const s = enemyShots[i];
      if (dist2(ship.x, ship.y, s.x, s.y) <= DASH_SHOCK_RADIUS * DASH_SHOCK_RADIUS) {
        enemyShots.splice(i, 1);
        cleared += 1;
        spawnParticles(s.x, s.y, ["#9df2ff", "#e8fbff", "#ffffff"], 4, 70);
      }
    }
    if (cleared > 0) {
      const gained = award(5 * cleared);
      addFloater(`+${gained}`, ship.x, ship.y - 18, pal.accent);
    }
    spawnExplosion(ship.x, ship.y, [pal.accent, "#e8fbff", "#ffffff"], 8, 95, 24);
    spawnParticles(ship.x - dx * 8, ship.y - dy * 8, [pal.accent, "#ffffff", "#58d6ff"], 12, 120);
    beep(520, 0.12, { slide: 1100, gain: 0.035, type: "triangle" });
    return true;
  }

  function collectPickup(p, index) {
    pickups.splice(index, 1);
    const def = PICKUP_TYPES[p.type];
    let bonus = 50;
    const bonusMul = tuning.bonusMul;
    if (p.type === "rapid") {
      rapidTimer = Math.max(rapidTimer, Math.min(600, 8 * bonusMul));
    } else if (p.type === "shield") {
      const maxShield = 2 + Math.min(2, Math.max(0, Math.round(bonusMul - 1)));
      shieldCharges = Math.min(maxShield, shieldCharges + 1);
    } else if (p.type === "magnet") {
      magnetTimer = Math.max(magnetTimer, Math.min(600, 9 * bonusMul));
    } else if (p.type === "twin") {
      twinTimer = Math.max(twinTimer, Math.min(600, 9 * bonusMul));
    } else if (p.type === "slow") {
      slowTimer = Math.max(slowTimer, Math.min(600, 5 * bonusMul));
    } else if (p.type === "repair") {
      if (hull < MAX_HULL) hull += 1;
      else bonus += 100;
    }
    const gained = award(bonus * bonusMul);
    toastText = `${def.label} +${gained}`;
    toastTimer = 1.5;
    addFloater(def.label, ship.x, ship.y - 14, def.color);
    spawnParticles(p.x, p.y, [def.color, "#ffffff", def.dark], 11, 90);
    spawnExplosion(p.x, p.y, [def.color, "#ffffff"], 6, 75, 20);
    beep(760, 0.08, { slide: 1200, gain: 0.035 });
  }

  function fireWeapon() {
    const dx = Math.cos(ship.angle);
    const dy = Math.sin(ship.angle);
    const px = -dy;
    const py = dx;
    if (twinTimer > 0) {
      for (let s = -1; s <= 1; s += 2) {
        const ang = ship.angle + s * 0.12;
        bullets.push({
          x: ship.x + dx * 8 + px * s * 4,
          y: ship.y + dy * 8 + py * s * 4,
          vx: Math.cos(ang) * BULLET_SPEED + ship.vx * 0.25,
          vy: Math.sin(ang) * BULLET_SPEED + ship.vy * 0.25,
          life: BULLET_LIFE,
        });
      }
    } else {
      bullets.push({
        x: ship.x + dx * 9,
        y: ship.y + dy * 9,
        vx: dx * BULLET_SPEED + ship.vx * 0.25,
        vy: dy * BULLET_SPEED + ship.vy * 0.25,
        life: BULLET_LIFE,
      });
    }
    fireCooldown = rapidTimer > 0 ? FIRE_COOLDOWN * RAPID_FACTOR : FIRE_COOLDOWN;
    spawnParticles(ship.x + dx * 9, ship.y + dy * 9, ["#fff3b0", "#ffb347"], 2, 25);
    beep(640, 0.025, { gain: 0.012 });
  }

  function updateBullets(step, f) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * step;
      b.y += b.vy * step;
      applyWellPull(b, 0.32, step);
      wrapEntity(b);
      b.life -= step;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }
      const angle = Math.atan2(b.vy, b.vx);
      let removed = false;
      for (let j = asteroids.length - 1; j >= 0; j--) {
        const a = asteroids[j];
        if (dist2(b.x, b.y, a.x, a.y) <= (a.r + 2) * (a.r + 2)) {
          bullets.splice(i, 1);
          removed = true;
          if (a.hp > 1) {
            a.hp -= 1;
            a.hitFlash = 0.12;
            award(5);
            spawnParticles(b.x, b.y, [pal.armorLight, pal.armorGlow, "#ffffff"], 5, 70);
            beep(340, 0.03, { slide: 260, gain: 0.018 });
          } else {
            breakAsteroid(a, j, angle);
          }
          break;
        }
      }
      if (removed) continue;
      for (let j = mines.length - 1; j >= 0; j--) {
        const m = mines[j];
        if (dist2(b.x, b.y, m.x, m.y) <= (m.r + 3) * (m.r + 3)) {
          bullets.splice(i, 1);
          removed = true;
          detonateMine(j, true);
          if (state !== "playing" || phase !== "play") return;
          break;
        }
      }
      if (removed) {
        if (state !== "playing" || phase !== "play") return;
        continue;
      }
      for (let j = hunters.length - 1; j >= 0; j--) {
        const h = hunters[j];
        if (dist2(b.x, b.y, h.x, h.y) <= (h.r + 2) * (h.r + 2)) {
          bullets.splice(i, 1);
          removed = true;
          if (h.hp > 1) {
            h.hp -= 1;
            h.hitFlash = 0.12;
            award(5);
            spawnParticles(b.x, b.y, [pal.hunterLight, pal.hunterEye], 5, 70);
            beep(380, 0.03, { slide: 280, gain: 0.018 });
          } else {
            destroyHunter(j);
          }
          break;
        }
      }
      if (removed) continue;
      if (
        boss &&
        !bossDefeated &&
        boss.spawnTimer <= 0 &&
        dist2(b.x, b.y, boss.x, boss.y) <= (boss.r + 2) * (boss.r + 2)
      ) {
        bullets.splice(i, 1);
        damageBoss(1, b.x, b.y);
      }
    }
  }

  function updateEnemyShots(step, f) {
    for (let i = enemyShots.length - 1; i >= 0; i--) {
      const s = enemyShots[i];
      s.x += s.vx * step * f;
      s.y += s.vy * step * f;
      wrapEntity(s);
      s.life -= step;
      if (s.life <= 0) {
        enemyShots.splice(i, 1);
        continue;
      }
      if (ship.invuln <= 0 && dist2(s.x, s.y, ship.x, ship.y) <= (s.r + SHIP_R) * (s.r + SHIP_R)) {
        enemyShots.splice(i, 1);
        const cause =
          s.boss && boss ? `${boss.name} FIRE` : s.rival ? "MAGPIE-9 FIRE" : "HUNTER FIRE";
        damageHull(s.x, s.y, cause);
        if (state !== "playing" || phase !== "play") return;
      }
    }
  }

  function updateMines(step, f) {
    for (let i = mines.length - 1; i >= 0; i--) {
      const m = mines[i];
      m.x += m.vx * step * f;
      m.y += m.vy * step * f;
      wrapEntity(m);
      m.hitFlash = Math.max(0, m.hitFlash - step);
      const triggerR = 18;
      if (dist2(ship.x, ship.y, m.x, m.y) <= triggerR * triggerR) {
        detonateMine(i, false);
        if (state !== "playing" || phase !== "play") return;
      }
    }
  }

  function fireHunterShot(h) {
    const dx = ship.x - h.x;
    const dy = ship.y - h.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d;
    const ny = dy / d;
    const spd = 92 * pressure();
    enemyShots.push({
      x: h.x + nx * 10,
      y: h.y + ny * 10,
      vx: nx * spd,
      vy: ny * spd,
      life: 4.2,
      r: 3,
      boss: false,
    });
    beep(220, 0.04, { gain: 0.014 });
  }

  function updateHunters(step, f) {
    for (let i = 0; i < hunters.length; i++) {
      const h = hunters[i];
      h.hitFlash = Math.max(0, h.hitFlash - step);
      const dx = ship.x - h.x;
      const dy = ship.y - h.y;
      const d = Math.hypot(dx, dy) || 1;
      h.angle = Math.atan2(dy, dx);
      let ax = 0;
      let ay = 0;
      if (d > 98) {
        ax = (dx / d) * 88;
        ay = (dy / d) * 88;
      } else if (d < 54) {
        ax = -(dx / d) * 62;
        ay = -(dy / d) * 62;
      } else {
        const side = Math.sin(h.phase + animTime * 0.8) >= 0 ? 1 : -1;
        ax = (-dy / d) * side * 58;
        ay = (dx / d) * side * 58;
      }
      h.vx += ax * step * f;
      h.vy += ay * step * f;
      const drag = Math.max(0, 1 - 1.35 * step * f);
      h.vx *= drag;
      h.vy *= drag;
      const sp = Math.hypot(h.vx, h.vy);
      const maxSp = 74 * pressure();
      if (sp > maxSp) {
        h.vx = (h.vx / sp) * maxSp;
        h.vy = (h.vy / sp) * maxSp;
      }
      h.x += h.vx * step * f;
      h.y += h.vy * step * f;
      wrapEntity(h);
      h.fireTimer -= step * f;
      if (h.fireTimer <= 0) {
        fireHunterShot(h);
        h.fireTimer = pt(1.8 + rng.next() * 0.8);
      }
    }
  }

  function pushBossShot(angle, shotSpeed, radius, life) {
    enemyShots.push({
      x: boss.x + Math.cos(angle) * (boss.r - 2),
      y: boss.y + Math.sin(angle) * (boss.r - 2),
      vx: Math.cos(angle) * shotSpeed,
      vy: Math.sin(angle) * shotSpeed,
      life,
      r: radius,
      boss: true,
    });
  }

  function updateBoss(step, f) {
    if (!boss || bossDefeated) return;
    boss.hitFlash = Math.max(0, boss.hitFlash - step);
    if (boss.spawnTimer > 0) {
      boss.spawnTimer -= step;
      return;
    }
    const gc = gravity || { x: W / 2, y: 110 };
    if (boss.kind === "rival") {
      boss.patrol += boss.orbitSpeed * step * f;
      boss.x = clamp(W / 2 + Math.sin(boss.patrol) * 92, X0 + 26, X1 - 26);
      boss.y = clamp(104 + Math.sin(boss.patrol * 1.7 + 0.6) * 36, Y0 + 24, Y1 - 24);
    } else {
      boss.orbitA += boss.orbitSpeed * step * f;
      const orbitR =
        boss.kind === "sovereign"
          ? boss.orbitR + (boss.stagePhase - 1) * 5
          : boss.orbitR;
      boss.x = clamp(gc.x + Math.cos(boss.orbitA) * orbitR, X0 + 26, X1 - 26);
      boss.y = clamp(gc.y + Math.sin(boss.orbitA) * orbitR, Y0 + 24, Y1 - 24);
    }
    if (boss.phases > 1) {
      const frac = boss.maxHp > 0 ? boss.hp / boss.maxHp : 0;
      const targetPhase = clamp(
        Math.floor((1 - frac) * boss.phases) + 1,
        1,
        boss.phases,
      );
      if (targetPhase > boss.stagePhase) {
        boss.stagePhase = targetPhase;
        boss.fireTimer = Math.max(boss.fireTimer, pt(0.85));
        toastText = `PHASE ${boss.stagePhase}/${boss.phases} // ${boss.name}`;
        toastTimer = 1.7;
        spawnExplosion(boss.x, boss.y, ["#fff3b0", pal.accent, pal.wellB, "#ff8b6b"], 18, 125, 34);
        beep(150, 0.24, { slide: 80, gain: 0.05, type: "sawtooth" });
      }
    }
    boss.fireTimer -= step * f;
    if (boss.fireTimer <= 0) {
      const enraged = boss.hp <= boss.maxHp * 0.5;
      const base = Math.atan2(ship.y - boss.y, ship.x - boss.x);
      const shotSpeed = (boss.kind === "rival" ? 104 : 96) * pressure();
      const ringSpeed = 72 * pressure();
      boss.shotFlip ^= 1;
      if (boss.kind === "sovereign") {
        const p = boss.stagePhase;
        const offs = p >= 3 ? [-0.32, 0, 0.32] : p === 2 ? [-0.26, 0, 0.26] : [-0.16, 0.16];
        for (let i = 0; i < offs.length; i++) {
          pushBossShot(base + offs[i], shotSpeed, 4, 4.4);
        }
        const spiralCount = p >= 3 ? 7 : p === 2 ? 5 : 3;
        const spiralA = boss.phase + boss.patrol * 0.7 + (boss.shotFlip ? 0.35 : 0);
        for (let i = 0; i < spiralCount; i++) {
          const a = spiralA + (i / spiralCount) * Math.PI * 2;
          pushBossShot(a, ringSpeed, 3, 3.9);
        }
        if ((p >= 3 && boss.shotFlip === 0) || (p === 2 && boss.shotFlip === 0)) {
          const ringCount = p >= 3 ? 8 : 5;
          for (let i = 0; i < ringCount; i++) {
            const a = (i / ringCount) * Math.PI * 2 - boss.orbitA;
            pushBossShot(a, 64 * pressure(), 3, 3.8);
          }
        }
        const baseCd = p >= 3 ? 0.92 : p === 2 ? 1.12 : 1.45;
        boss.fireTimer = pt(baseCd);
        boss.patrol += 0.18;
      } else if (boss.kind === "matriarch") {
        const offs = enraged ? [-0.34, -0.17, 0, 0.17, 0.34] : [-0.2, 0, 0.2];
        for (let i = 0; i < offs.length; i++) {
          pushBossShot(base + offs[i], shotSpeed, 4, 4.4);
        }
        if (enraged && boss.shotFlip === 0) {
          const count = 6;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + boss.phase;
            pushBossShot(a, ringSpeed, 3, 3.8);
          }
        }
        boss.fireTimer = pt(enraged ? 1.12 : 1.55);
      } else {
        const offs =
          boss.kind === "rival"
            ? enraged
              ? [-0.34, 0, 0.34]
              : [-0.16, 0.16]
            : enraged
              ? [-0.3, 0, 0.3]
              : [-0.16, 0.16];
        for (let i = 0; i < offs.length; i++) {
          const a = base + offs[i];
          pushBossShot(a, shotSpeed, boss.kind === "rival" ? 3 : 4, 4.4);
        }
        if (enraged && boss.shotFlip === 0) {
          const count = boss.kind === "rival" ? 5 : 6;
          for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2 + boss.phase;
            pushBossShot(a, ringSpeed, 3, 3.8);
          }
        }
        const baseCd = boss.kind === "rival" ? (enraged ? 1.0 : 1.45) : enraged ? 1.15 : 1.6;
        boss.fireTimer = pt(baseCd);
      }
      beep(130, 0.08, { slide: 90, gain: 0.026, type: "sawtooth" });
    }
  }

  function updatePickups(step, f) {
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.life -= step;
      if (p.life <= 0) {
        pickups.splice(i, 1);
        continue;
      }
      if (tetherTimer > 0 || magnetTimer > 0) {
        const dx = ship.x - p.x;
        const dy = ship.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        const radius = tetherTimer > 0 ? 125 : 115;
        const pull = tetherTimer > 0 ? 235 : 120;
        if (d < radius) {
          p.x += (dx / d) * pull * step;
          p.y += (dy / d) * pull * step;
        } else {
          p.x += p.vx * step;
          p.y += p.vy * step;
          wrapEntity(p);
        }
      } else {
        p.x += p.vx * step;
        p.y += p.vy * step;
        wrapEntity(p);
      }
      if (dist2(p.x, p.y, ship.x, ship.y) <= 16 * 16) {
        collectPickup(p, i);
      }
    }
  }

  function updateSalvage(step) {
    for (let i = salvage.length - 1; i >= 0; i--) {
      const s = salvage[i];
      if (tetherTimer > 0 || magnetTimer > 0) {
        const dx = ship.x - s.x;
        const dy = ship.y - s.y;
        const d = Math.hypot(dx, dy) || 1;
        const radius = tetherTimer > 0 ? 130 : 115;
        const pull = tetherTimer > 0 ? 250 : 135;
        if (d < radius) {
          s.x += (dx / d) * pull * step;
          s.y += (dy / d) * pull * step;
        } else {
          s.x += s.vx * step;
          s.y += s.vy * step;
          wrapEntity(s);
        }
      } else {
        s.x += s.vx * step;
        s.y += s.vy * step;
        wrapEntity(s);
      }
      if (dist2(s.x, s.y, ship.x, ship.y) <= 15 * 15) {
        salvage.splice(i, 1);
        collected += 1;
        const gained = award(25);
        addFloater(`+${gained}`, s.x, s.y - 8, "#7dffb3");
        spawnParticles(s.x, s.y, ["#7dffb3", "#e8fff5", "#3df2c8"], 7, 70);
        beep(540, 0.045, { slide: 780, gain: 0.024 });
      }
    }
  }

  function updateEffects(step) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= step;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * step;
      p.y += p.vy * step;
    }
    for (let i = explosions.length - 1; i >= 0; i--) {
      const e = explosions[i];
      e.t += step;
      if (e.t >= e.max) {
        explosions.splice(i, 1);
      }
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const fl = floaters[i];
      fl.life -= step;
      if (fl.life <= 0) {
        floaters.splice(i, 1);
        continue;
      }
      fl.y -= fl.vy * step;
    }
  }

  function triggerLevelClear() {
    if (state !== "playing" || phase !== "play") return;
    const final = levelIndex >= LEVELS.length - 1;
    const worldEnd = !final && config.stage === 3;
    bannerKind = "";
    bannerTimer = 0;
    toastTimer = 0;
    enemyShots = [];
    bullets = [];
    const baseBonus =
      100 * (levelIndex + 1) + hull * 25 + (worldEnd ? 250 : 0) + (final ? 1000 : 0);
    clearBonusGained = award(baseBonus);
    bannerBonus = clearBonusGained;
    addFloater(`+${clearBonusGained}`, ship.x, ship.y - 18, pal.hudScore);
    spawnExplosion(ship.x, ship.y, [pal.accent, "#ffffff", pal.hudScore], 12, 95, 28);
    beep(660, 0.12, { slide: 990, gain: 0.04 });
    if (final) {
      phase = "campaignclear";
      phaseTimer = CAMPAIGN_CLEAR_TIME;
      stageCheckpoint = null;
      const next = nextCycle(cycle);
      pendingNextCheckpoint = {
        v: 1,
        seed: baseSeed,
        level: 1,
        world: 1,
        stage: 1,
        cycle: next,
        score: 0,
        lives: MAX_HULL,
      };
      message = `CYCLE ${cycle} CLEAR // OBSIDIAN SOVEREIGN FALLS // SYNDICATE STRONGHOLD LIBERATED`;
      spawnExplosion(160, 104, [pal.wellB, "#ffcf5a", pal.accent], 30, 135, 44);
      beep(440, 0.3, { slide: 880, gain: 0.05 });
    } else if (worldEnd) {
      phase = "worldclear";
      phaseTimer = WORLD_CLEAR_TIME;
      const wc = WORLD_CLEAR[config.world];
      message = wc
        ? `${wc.title} // ${wc.subtitle}`
        : `WORLD ${config.world} CLEAR`;
      spawnExplosion(160, 104, [pal.wellB, pal.armorGlow, "#fff3b0"], 22, 120, 38);
    } else {
      phase = "clear";
      phaseTimer = STAGE_CLEAR_TIME;
      message = config.clearTitle;
    }
  }

  function advanceFromClear() {
    if (levelIndex < LEVELS.length - 1) {
      loadLevel(levelIndex + 1, true);
    }
  }

  function finishCampaignClear() {
    state = "won";
    phase = "done";
    phaseTimer = 0;
    bannerKind = "";
    bannerTimer = 0;
    toastTimer = 0;
    stageCheckpoint = null;
    const next = nextCycle(cycle);
    const nextTune = cycleTuning(next);
    message = `CYCLE ${cycle} CLEAR // OBSIDIAN SOVEREIGN FALLS // NEXT: CYCLE ${next} (ENEMY x${fmtMul(nextTune.enemyHpMul)}, BONUS x${fmtMul(nextTune.bonusMul)})`;
  }

  function checkObjective() {
    if (state !== "playing" || phase !== "play") return;
    if (config.boss && !bossSpawned && asteroids.length === 0) {
      spawnBoss();
    }
    if (collected < quota) return;
    if (asteroids.length > 0) return;
    if (config.boss && !bossDefeated) return;
    if (config.hunters.count > 0) {
      if (huntersSpawned < config.hunters.count) return;
      if (hunters.length > 0) return;
    }
    triggerLevelClear();
  }

  function updatePlay(input, step) {
    const f = slowFactor();
    const frame = input || {};

    ship.invuln = Math.max(0, ship.invuln - step);
    fireCooldown = Math.max(0, fireCooldown - step);
    rapidTimer = Math.max(0, rapidTimer - step);
    twinTimer = Math.max(0, twinTimer - step);
    magnetTimer = Math.max(0, magnetTimer - step);
    slowTimer = Math.max(0, slowTimer - step);
    tetherCooldown = Math.max(0, tetherCooldown - step);
    tetherTimer = Math.max(0, tetherTimer - step);
    dashCooldown = Math.max(0, dashCooldown - step);
    dashTimer = Math.max(0, dashTimer - step);
    toastTimer = Math.max(0, toastTimer - step);
    if (bannerKind === "intro") {
      bannerTimer -= step;
      if (bannerTimer <= 0) {
        bannerKind = "";
        bannerTimer = 0;
      }
    }

    // Rotation and thrust.
    const ax = typeof frame.axisX === "function" ? frame.axisX() : 0;
    const ay = typeof frame.axisY === "function" ? frame.axisY() : 0;
    ship.angle += ax * ROT_SPEED * step;
    ship.thrusting = ay < 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * THRUST * step;
      ship.vy += Math.sin(ship.angle) * THRUST * step;
    }
    if (ay > 0) {
      const brake = Math.max(0, 1 - 2.4 * step);
      ship.vx *= brake;
      ship.vy *= brake;
      ship.vx -= Math.cos(ship.angle) * RETRO * step;
      ship.vy -= Math.sin(ship.angle) * RETRO * step;
    }
    // Gravity well tugs the ship toward its core.
    applyWellPull(ship, 1, step);
    // Base drift damping.
    const drag = Math.max(0, 1 - 0.42 * step);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
      ship.vx = (ship.vx / speed) * MAX_SPEED;
      ship.vy = (ship.vy / speed) * MAX_SPEED;
    }
    ship.x += ship.vx * step;
    ship.y += ship.vy * step;
    wrapEntity(ship);

    // Fire.
    const fireHeld =
      (typeof frame.hit === "function" && frame.hit(BUTTON_BITS.A)) ||
      (typeof frame.down === "function" && frame.down(BUTTON_BITS.A));
    if (fireHeld && fireCooldown <= 0) fireWeapon();

    // World 2 mastery verb: B fires the salvage tether pulse.
    if (
      config.world >= 2 &&
      typeof frame.hit === "function" &&
      frame.hit(BUTTON_BITS.B)
    ) {
      if (tetherCooldown <= 0) {
        activateTether();
      } else if (toastTimer <= 0) {
        toastText = `TETHER CHARGING ${Math.ceil(tetherCooldown * 10) / 10}s`;
        toastTimer = 0.45;
      }
    }

    // World 3 mastery verb: X fires a short Vector Dash burst.
    if (
      config.world >= 3 &&
      typeof frame.hit === "function" &&
      frame.hit(BUTTON_BITS.X)
    ) {
      if (dashCooldown <= 0) {
        activateDash();
      } else if (toastTimer <= 0) {
        toastText = `DASH CHARGING ${Math.ceil(dashCooldown * 10) / 10}s`;
        toastTimer = 0.45;
      }
    }

    // Beacon spawns.
    beaconTimer -= step;
    if (beaconTimer <= 0) {
      if (pickups.length < config.maxPickups) {
        spawnBeacon();
        beaconTimer = config.beaconEvery;
      } else {
        beaconTimer = 0.8;
      }
    }

    // Hunter waves.
    if (config.hunters.count > 0 && huntersSpawned < config.hunters.count) {
      hunterTimer -= step;
      if (hunterTimer <= 0) {
        spawnHunter();
        hunterTimer = pt(config.hunters.every);
      }
    }

    // Mine respawns.
    if (config.mines.every > 0 && mines.length < config.mines.max) {
      mineTimer -= step;
      if (mineTimer <= 0) {
        const pos = pickSpawnPoint(9, 88);
        spawnMine(pos.x, pos.y, true);
        mineTimer = pt(config.mines.every);
      }
    }

    // Asteroids drift and rotate (slowed by Slow Time).
    for (let i = 0; i < asteroids.length; i++) {
      const a = asteroids[i];
      a.x += a.vx * step * f;
      a.y += a.vy * step * f;
      wrapEntity(a);
      a.rot += a.spin * step * f;
      a.hitFlash = Math.max(0, a.hitFlash - step);
    }

    updateMines(step, f);
    if (state !== "playing" || phase !== "play") return;
    updateHunters(step, f);
    updateBoss(step, f);
    updateBullets(step, f);
    if (state !== "playing" || phase !== "play") return;
    updateEnemyShots(step, f);
    if (state !== "playing" || phase !== "play") return;
    updateSalvage(step);
    updatePickups(step, f);
    updateEffects(step);

    // Ship collisions.
    if (ship.invuln <= 0 && phase === "play") {
      for (let i = 0; i < asteroids.length; i++) {
        const a = asteroids[i];
        const hitR = a.r + SHIP_R;
        if (dist2(ship.x, ship.y, a.x, a.y) <= hitR * hitR) {
          const cause =
            a.kind === "comet"
              ? "COMET STRIKE"
              : a.kind === "armored"
                ? "ARMOR WRECK"
                : "DEBRIS IMPACT";
          damageHull(a.x, a.y, cause);
          break;
        }
      }
    }
    if (state === "playing" && phase === "play" && ship.invuln <= 0) {
      for (let i = 0; i < hunters.length; i++) {
        const h = hunters[i];
        if (dist2(ship.x, ship.y, h.x, h.y) <= (h.r + SHIP_R) * (h.r + SHIP_R)) {
          damageHull(h.x, h.y, "HUNTER RAM");
          break;
        }
      }
    }
    if (state === "playing" && phase === "play" && ship.invuln <= 0 && gravity) {
      const coreR = gravity.coreR + 3;
      if (dist2(ship.x, ship.y, gravity.x, gravity.y) <= coreR * coreR) {
        damageHull(gravity.x, gravity.y, "WELL CORE");
      }
    }
    if (
      state === "playing" &&
      phase === "play" &&
      ship.invuln <= 0 &&
      boss &&
      !bossDefeated &&
      boss.spawnTimer <= 0 &&
      dist2(ship.x, ship.y, boss.x, boss.y) <= (boss.r + SHIP_R) * (boss.r + SHIP_R)
    ) {
      damageHull(
        boss.x,
        boss.y,
        boss.name === "MAGPIE-9"
          ? "MAGPIE RAM"
          : `${boss.name} RAM`,
      );
    }
    if (state !== "playing" || phase !== "play") return;

    checkObjective();
  }

  function updatePlaying(input, dt) {
    if (state !== "playing") return;
    const step = clamp(Number(dt) || 0, 0, 0.05);
    if (step <= 0) return;
    animTime += step;
    elapsed += step;
    const frame = input || {};
    const hitAB =
      typeof frame.hit === "function" &&
      (frame.hit(BUTTON_BITS.A) || frame.hit(BUTTON_BITS.B));

    if (phase === "hit") {
      updateEffects(step);
      if (death) death.timer -= step;
      if (death && death.timer <= 0) respawnAfterHit();
      return;
    }
    if (phase === "dying") {
      updateEffects(step);
      if (death) death.timer -= step;
      if (death && death.timer <= 0) finishOver();
      return;
    }
    if (phase === "clear" || phase === "worldclear" || phase === "campaignclear") {
      updateEffects(step);
      if (toastTimer > 0) toastTimer = Math.max(0, toastTimer - step);
      phaseTimer -= step;
      const total =
        phase === "clear"
          ? STAGE_CLEAR_TIME
          : phase === "worldclear"
            ? WORLD_CLEAR_TIME
            : CAMPAIGN_CLEAR_TIME;
      const delay =
        phase === "campaignclear"
          ? CAMPAIGN_CLEAR_SKIP_DELAY
          : phase === "worldclear"
            ? WORLD_CLEAR_SKIP_DELAY
            : CLEAR_SKIP_DELAY;
      const elapsedPhase = total - phaseTimer;
      const skip = elapsedPhase >= delay && hitAB;
      if (phaseTimer <= 0 || skip) {
        if (phase === "campaignclear") {
          finishCampaignClear();
        } else {
          advanceFromClear();
        }
      }
      return;
    }
    if (phase !== "play") return;
    updatePlay(frame, step);
  }

  function updateTitle(input, dt) {
    const step = clamp(Number(dt) || 0, 0, 0.05);
    if (step <= 0) return;
    titleTime += step;
    animTime += step;
    if (!input || typeof input.hit !== "function") return;
    const right = input.hit(BUTTON_BITS.RIGHT);
    const left = input.hit(BUTTON_BITS.LEFT);
    if (right !== left) {
      selectedTierIndex =
        (selectedTierIndex + (right ? 1 : -1) + TIER_KEYS.length) % TIER_KEYS.length;
      if (
        restoredCheckpoint &&
        selectedTierKey() !== tierKeyForCycle(restoredCheckpoint.cycle)
      ) {
        titleMenuSel = "new";
      }
    }
    if (restoredCheckpoint) {
      const nav = input.hit(BUTTON_BITS.UP) || input.hit(BUTTON_BITS.DOWN);
      if (nav) titleMenuSel = titleMenuSel === "continue" ? "new" : "continue";
    }
  }

  // ----- Drawing helpers -----

  function drawShipSprite(ctx, x, y, angle, thrusting, scale, time) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    if (thrusting) {
      const flick = Math.floor(time * 30) % 2 === 0 ? 4 : 2;
      const fx = x - cos * (9 + flick) * scale;
      const fy = y - sin * (9 + flick) * scale;
      const s = Math.max(2, Math.round(4 * scale));
      r(ctx, fx - s / 2, fy - s / 2, s, s, "#ffb347");
      const s2 = Math.max(1, Math.round(2 * scale));
      r(ctx, fx - s2 / 2, fy - s2 / 2, s2, s2, "#fff3b0");
    }
    for (let i = 0; i < SHIP_PARTS.length; i++) {
      const p = SHIP_PARTS[i];
      const wx = x + (p.x * cos - p.y * sin) * scale;
      const wy = y + (p.x * sin + p.y * cos) * scale;
      const s = Math.max(1, Math.round(p.s * scale));
      r(ctx, wx - s / 2, wy - s / 2, s, s, p.c);
    }
    const cs = Math.max(2, Math.round(3 * scale));
    r(ctx, x - cs / 2, y - cs / 2, cs, cs, "#123a6b");
  }

  function drawShip(ctx) {
    const blink = ship.invuln > 0 && Math.floor(animTime * 18) % 2 === 0;
    const cos = Math.cos(ship.angle);
    const sin = Math.sin(ship.angle);
    if (ship.invuln > 0) {
      const pts = [
        { x: 12, y: 0 },
        { x: -12, y: 0 },
        { x: 0, y: -10 },
        { x: 0, y: 10 },
      ];
      for (let i = 0; i < pts.length; i++) {
        const wx = ship.x + pts[i].x * cos - pts[i].y * sin;
        const wy = ship.y + pts[i].x * sin + pts[i].y * cos;
        r(ctx, wx - 1, wy - 1, 3, 3, "#7dffb3");
      }
    }
    if (shieldCharges > 0) {
      const ringR = shieldCharges > 1 ? 15 : 13;
      const count = 8;
      for (let i = 0; i < count; i++) {
        const a = animTime * 2.4 + (i / count) * Math.PI * 2;
        const wx = ship.x + Math.cos(a) * ringR;
        const wy = ship.y + Math.sin(a) * ringR;
        r(ctx, wx - 1, wy - 1, 2, 2, i % 2 === 0 ? "#58d6ff" : "#e8fbff");
      }
    }
    if (!blink) drawShipSprite(ctx, ship.x, ship.y, ship.angle, ship.thrusting, 1, animTime);
  }

  function rockVariantPalette(variant) {
    if (variant === 0) {
      return { dark: pal.rockDark, main: pal.rockMain, light: pal.rockLight, core: "#ffd166" };
    }
    if (variant === 1) {
      return { dark: pal.rock2Dark, main: pal.rock2Main, light: pal.rock2Light, core: pal.rock2Light };
    }
    if (variant === 2) {
      return { dark: pal.armorDark, main: pal.armorMain, light: pal.armorLight, core: pal.armorGlow };
    }
    return { dark: pal.cometDark, main: pal.cometMain, light: pal.cometLight, core: pal.cometLight };
  }

  function drawAsteroid(ctx, a) {
    const vp = rockVariantPalette(a.variant);
    if (a.kind === "comet") {
      const sp = Math.hypot(a.vx, a.vy) || 1;
      const nx = a.vx / sp;
      const ny = a.vy / sp;
      for (let t = 1; t <= 5; t++) {
        const tx = a.x - nx * (7 + t * 5);
        const ty = a.y - ny * (7 + t * 5);
        const size = Math.max(1, 5 - t);
        r(ctx, tx - size / 2, ty - size / 2, size, size, t < 3 ? pal.cometMain : pal.cometTrail);
        if (t < 2) r(ctx, tx - 1, ty - 1, 2, 2, pal.cometLight);
      }
    }
    const cos = Math.cos(a.rot);
    const sin = Math.sin(a.rot);
    const passCount = a.kind === "armored" ? 2 : 1;
    for (let pass = 0; pass < passCount; pass++) {
      for (let i = 0; i < a.shape.length; i++) {
        const p = a.shape[i];
        const wx = a.x + p.x * cos - p.y * sin;
        const wy = a.y + p.x * sin + p.y * cos;
        if (pass === 0) {
          const s = a.kind === "armored" ? p.s + 2 : p.s;
          r(ctx, wx - s / 2, wy - s / 2, s, s, vp.dark);
        } else {
          const s = Math.max(2, p.s - 2);
          r(ctx, wx - s / 2, wy - s / 2, s, s, vp.main);
          if (p.light) r(ctx, wx - 1, wy - s / 2, 2, 2, vp.light);
        }
      }
    }
    // Core block.
    r(ctx, a.x - 2, a.y - 2, 4, 4, vp.dark);
    r(ctx, a.x - 1, a.y - 1, 2, 2, vp.core);
    if (a.kind === "armored") {
      // Armor clamps and damage cracks.
      const vx = Math.cos(a.rot) * 9;
      const vy = Math.sin(a.rot) * 9;
      r(ctx, a.x + vx - 2, a.y + vy - 2, 4, 4, pal.armorGlow);
      r(ctx, a.x - vx - 2, a.y - vy - 2, 4, 4, pal.armorDark);
      if (a.hp < a.maxHp) {
        r(ctx, a.x - 5, a.y - 5, 2, 2, pal.armorGlow);
        r(ctx, a.x + 4, a.y + 3, 2, 2, pal.armorGlow);
      }
      if (a.hp <= 1) {
        r(ctx, a.x - 6, a.y + 2, 2, 2, "#fff3b0");
        r(ctx, a.x + 2, a.y - 6, 2, 2, "#fff3b0");
      }
    }
    if (a.hitFlash > 0) {
      r(ctx, a.x - a.r * 0.6, a.y - 2, a.r * 1.2, 4, "#ffffff");
      r(ctx, a.x - 2, a.y - a.r * 0.6, 4, a.r * 1.2, "#ffffff");
    }
  }

  function drawMine(ctx, m) {
    const blink = Math.floor(animTime * 7 + m.phase) % 2 === 0;
    const near = dist2(ship.x, ship.y, m.x, m.y) <= 30 * 30;
    r(ctx, m.x - 4, m.y - 4, 8, 8, pal.mineBody);
    r(ctx, m.x - 2, m.y - 2, 4, 4, "#4a5168");
    // Spikes.
    r(ctx, m.x - 8, m.y - 1, 3, 2, pal.mineBody);
    r(ctx, m.x + 5, m.y - 1, 3, 2, pal.mineBody);
    r(ctx, m.x - 1, m.y - 8, 2, 3, pal.mineBody);
    r(ctx, m.x - 1, m.y + 5, 2, 3, pal.mineBody);
    // Blinker.
    r(ctx, m.x - 1, m.y - 1, 3, 3, blink ? pal.mineLight : "#7a2a2a");
    if (blink) r(ctx, m.x, m.y, 1, 1, "#fff3b0");
    if (near) {
      // Trigger warning ring dots.
      for (let i = 0; i < 4; i++) {
        const a = animTime * 4 + (i / 4) * Math.PI * 2;
        r(ctx, m.x + Math.cos(a) * 19 - 1, m.y + Math.sin(a) * 19 - 1, 2, 2, pal.mineLight);
      }
    }
    if (m.hitFlash > 0) r(ctx, m.x - 5, m.y - 5, 10, 10, "#ffffff");
  }

  function drawHunter(ctx, h) {
    const cos = Math.cos(h.angle);
    const sin = Math.sin(h.angle);
    const parts = [
      { x: -7, y: 0, s: 4, c: pal.hunterDark },
      { x: -4, y: -6, s: 5, c: pal.hunterMain },
      { x: -4, y: 6, s: 5, c: pal.hunterMain },
      { x: -1, y: 0, s: 8, c: pal.hunterDark },
      { x: 2, y: 0, s: 6, c: pal.hunterMain },
      { x: 5, y: 0, s: 4, c: pal.hunterLight },
      { x: 2, y: 0, s: 3, c: pal.hunterEye },
    ];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      const wx = h.x + p.x * cos - p.y * sin;
      const wy = h.y + p.x * sin + p.y * cos;
      r(ctx, wx - p.s / 2, wy - p.s / 2, p.s, p.s, h.hitFlash > 0 ? "#ffffff" : p.c);
    }
    // Engine flicker.
    const fx = h.x - cos * 10;
    const fy = h.y - sin * 10;
    r(ctx, fx - 1, fy - 1, 2, 2, Math.floor(animTime * 20 + h.phase) % 2 === 0 ? "#ffb347" : "#ff5548");
    if (h.hp < h.maxHp) {
      r(ctx, h.x - 6, h.y - h.r - 5, 3, 2, "#ff5548");
    }
  }

  function drawBoss(ctx) {
    if (!boss || bossDefeated) return;
    const t = animTime;
    if (boss.spawnTimer > 0) {
      const total = boss.spawnTotal > 0 ? boss.spawnTotal : 1.6;
      const p = clamp(1 - boss.spawnTimer / total, 0, 1);
      for (let i = 0; i < 10; i++) {
        const a = t * 3 + (i / 10) * Math.PI * 2;
        const rad = 18 + (1 - p) * 26;
        r(ctx, boss.x + Math.cos(a) * rad - 1, boss.y + Math.sin(a) * rad - 1, 3, 3, pal.wellB);
      }
      txt(ctx, "!", boss.x, boss.y - 7, pal.danger, 14, "center");
      return;
    }
    const hpFrac = boss.hp / boss.maxHp;
    if (boss.kind === "rival") {
      // MAGPIE-9: angular rival salvage tug with hooked wings.
      r(ctx, boss.x - 13, boss.y - 3, 7, 6, pal.hunterDark);
      r(ctx, boss.x + 6, boss.y - 3, 7, 6, pal.hunterDark);
      r(ctx, boss.x - 10, boss.y - 7, 6, 14, pal.hunterMain);
      r(ctx, boss.x + 4, boss.y - 7, 6, 14, pal.hunterMain);
      r(ctx, boss.x - 5, boss.y - 5, 10, 10, pal.armorDark);
      r(ctx, boss.x - 3, boss.y - 3, 6, 6, pal.hunterEye);
      r(ctx, boss.x - 1, boss.y - 1, 2, 2, "#fff3b0");
      r(ctx, boss.x - 15, boss.y - 8, 3, 3, pal.armorGlow);
      r(ctx, boss.x + 12, boss.y + 5, 3, 3, pal.armorGlow);
      if (hpFrac < 0.5) {
        r(ctx, boss.x - 8, boss.y - 10, 4, 2, pal.danger);
        r(ctx, boss.x + 5, boss.y + 8, 4, 2, pal.danger);
      }
    } else if (boss.kind === "matriarch") {
      // Lattice Matriarch: orbiting crystal prism shards around a faceted core.
      for (let i = 0; i < 6; i++) {
        const a = boss.orbitA * 1.6 + (i / 6) * Math.PI * 2;
        const rad = 22 + (i % 2 === 0 ? 3 : -2);
        const px = boss.x + Math.cos(a) * rad;
        const py = boss.y + Math.sin(a) * rad;
        r(ctx, px - 1, py - 6, 3, 12, pal.wellB);
        r(ctx, px - 5, py - 1, 11, 3, pal.wellB);
        r(ctx, px - 2, py - 2, 5, 5, pal.armorLight);
      }
      r(ctx, boss.x - 12, boss.y - 12, 24, 24, pal.armorDark);
      r(ctx, boss.x - 9, boss.y - 9, 18, 18, pal.wellB);
      r(ctx, boss.x - 6, boss.y - 6, 12, 12, pal.accent);
      r(ctx, boss.x - 3, boss.y - 3, 6, 6, "#ffffff");
      if (hpFrac < 0.5) {
        r(ctx, boss.x - 15, boss.y - 2, 4, 2, pal.danger);
        r(ctx, boss.x + 11, boss.y + 3, 4, 2, pal.danger);
      }
    } else if (boss.kind === "sovereign") {
      // Obsidian Sovereign: stacked phase rings and a throne core.
      const sp = boss.stagePhase || 1;
      for (let ring = 0; ring < 3; ring++) {
        const active = ring < sp;
        const rad = 16 + ring * 6;
        const dots = 8 + ring * 2;
        const spin = boss.orbitA * (ring % 2 === 0 ? 1.8 : -2.2);
        for (let i = 0; i < dots; i++) {
          const a = spin + (i / dots) * Math.PI * 2;
          const px = boss.x + Math.cos(a) * rad;
          const py = boss.y + Math.sin(a) * rad;
          const s = active ? 5 : 3;
          r(ctx, px - s / 2, py - s / 2, s, s, active ? pal.wellB : pal.armorDark);
          if (active && i % 3 === 0) r(ctx, px - 1, py - 1, 2, 2, pal.armorLight);
        }
      }
      const p2 = Math.floor(t * 6) % 2 === 0 ? 1 : 0;
      r(ctx, boss.x - 13, boss.y - 13, 26, 26, "#08060e");
      r(ctx, boss.x - 11, boss.y - 11, 22, 22, pal.armorDark);
      r(ctx, boss.x - 8, boss.y - 8, 16, 16, sp >= 3 ? pal.danger : pal.wellB);
      r(ctx, boss.x - 6 - p2, boss.y - 6 - p2, 12 + p2 * 2, 12 + p2 * 2, pal.accent);
      r(ctx, boss.x - 3, boss.y - 3, 6, 6, "#fff3b0");
      if (sp >= 2) {
        r(ctx, boss.x - 16, boss.y - 2, 4, 2, pal.danger);
        r(ctx, boss.x + 12, boss.y + 3, 4, 2, pal.danger);
      }
    } else {
      // Outer jagged forged shell.
      const count = 12;
      for (let i = 0; i < count; i++) {
        const a = boss.orbitA * 2 + (i / count) * Math.PI * 2;
        const rad = boss.r + (i % 2 === 0 ? 3 : -1);
        const px = boss.x + Math.cos(a) * rad;
        const py = boss.y + Math.sin(a) * rad;
        const s = i % 2 === 0 ? 7 : 5;
        r(ctx, px - s / 2, py - s / 2, s, s, i % 3 === 0 ? pal.armorMain : pal.armorDark);
      }
      // Inner rotating hull plates.
      for (let i = 0; i < 8; i++) {
        const a = -boss.orbitA * 3 + (i / 8) * Math.PI * 2;
        const px = boss.x + Math.cos(a) * 16;
        const py = boss.y + Math.sin(a) * 16;
        r(ctx, px - 3, py - 3, 6, 6, pal.armorMain);
        if (i % 2 === 0) r(ctx, px - 1, py - 1, 2, 2, pal.armorLight);
      }
      // Core.
      const pulse = Math.floor(t * 6) % 2 === 0 ? 1 : 0;
      r(ctx, boss.x - 10, boss.y - 10, 20, 20, pal.armorDark);
      r(ctx, boss.x - 8, boss.y - 8, 16, 16, pal.wellB);
      r(ctx, boss.x - 6 - pulse, boss.y - 6 - pulse, 12 + pulse * 2, 12 + pulse * 2, pal.armorGlow);
      r(ctx, boss.x - 3, boss.y - 3, 6, 6, "#fff3b0");
      if (hpFrac < 0.5) {
        r(ctx, boss.x - 14, boss.y - 4, 5, 2, pal.danger);
        r(ctx, boss.x + 9, boss.y + 2, 5, 2, pal.danger);
        r(ctx, boss.x - 2, boss.y - 15, 2, 5, pal.danger);
      }
    }
    if (boss.hitFlash > 0) {
      r(ctx, boss.x - 16, boss.y - 3, 32, 6, "#ffffff");
    }
    // Boss health bar inside field top.
    const bw = 84;
    const bx = W / 2 - bw / 2;
    const by = Y0 + 4;
    r(ctx, bx - 1, by - 1, bw + 2, 7, pal.bg);
    r(ctx, bx, by, bw, 5, "#3a1515");
    r(ctx, bx, by, Math.max(0, bw * hpFrac), 5, hpFrac > 0.5 ? pal.wellB : pal.danger);
    const barName =
      boss.phases > 1
        ? `${boss.name || "FORGED CORE"}  P${boss.stagePhase || 1}/${boss.phases}`
        : boss.name || "FORGED CORE";
    txt(ctx, barName, W / 2, by + 7, pal.armorLight, 7, "center");
  }

  function drawGravityWell(ctx) {
    if (!gravity) return;
    const gx = gravity.x;
    const gy = gravity.y;
    const t = animTime;
    // Swirling accretion dots.
    for (let ring = 0; ring < 3; ring++) {
      const rad = 22 + ring * 12;
      const dots = 4 + ring * 2;
      for (let i = 0; i < dots; i++) {
        const a = t * (1.2 - ring * 0.25) * (ring % 2 === 0 ? 1 : -1) + (i / dots) * Math.PI * 2;
        const px = gx + Math.cos(a) * rad;
        const py = gy + Math.sin(a) * rad;
        r(ctx, px - 1, py - 1, 2, 2, ring === 0 ? pal.wellB : ring === 1 ? pal.armorGlow : pal.wellA);
      }
    }
    // Pull rings.
    r(ctx, gx - 30, gy - 1, 60, 2, pal.wellA);
    r(ctx, gx - 1, gy - 24, 2, 48, pal.wellA);
    r(ctx, gx - 18, gy - 18, 3, 3, pal.wellA);
    r(ctx, gx + 15, gy - 18, 3, 3, pal.wellA);
    r(ctx, gx - 18, gy + 15, 3, 3, pal.wellA);
    r(ctx, gx + 15, gy + 15, 3, 3, pal.wellA);
    // Core.
    r(ctx, gx - gravity.coreR, gy - gravity.coreR, gravity.coreR * 2, gravity.coreR * 2, pal.wellCore);
    r(ctx, gx - gravity.coreR - 2, gy - 2, gravity.coreR * 2 + 4, 4, pal.wellB);
    r(ctx, gx - 2, gy - gravity.coreR - 2, 4, gravity.coreR * 2 + 4, pal.wellB);
    r(ctx, gx - 6, gy - 6, 12, 12, pal.wellCore);
    const pulse = Math.floor(t * 4) % 2 === 0;
    r(ctx, gx - 4, gy - 4, 8, 8, pulse ? pal.armorGlow : pal.wellB);
    r(ctx, gx - 2, gy - 2, 4, 4, "#fff3b0");
  }

  function drawSalvage(ctx, s) {
    const pulse = Math.floor((Math.sin(animTime * 6 + s.phase) + 1) * 2);
    r(ctx, s.x - 2, s.y - 5, 4, 10, "#146b5b");
    r(ctx, s.x - 5, s.y - 2, 10, 4, "#146b5b");
    r(ctx, s.x - 2, s.y - 4, 4, 8, "#46e6b0");
    r(ctx, s.x - 4, s.y - 2, 8, 4, "#46e6b0");
    r(ctx, s.x - 1, s.y - 1, 3, 3, "#e8fff5");
    if (pulse > 0) {
      r(ctx, s.x - 7, s.y - 1, 2, 2, "#7dffb3");
      r(ctx, s.x + 5, s.y - 1, 2, 2, "#7dffb3");
    }
  }

  function drawPickupIcon(ctx, type, x, y, color) {
    if (type === "rapid") {
      r(ctx, x - 1, y - 5, 3, 4, color);
      r(ctx, x - 3, y - 1, 4, 3, color);
      r(ctx, x - 1, y + 2, 3, 4, color);
    } else if (type === "shield") {
      r(ctx, x - 4, y - 4, 8, 2, color);
      r(ctx, x - 4, y + 2, 8, 2, color);
      r(ctx, x - 4, y - 2, 2, 4, color);
      r(ctx, x + 2, y - 2, 2, 4, color);
    } else if (type === "magnet") {
      r(ctx, x - 4, y - 5, 2, 7, color);
      r(ctx, x + 2, y - 5, 2, 7, color);
      r(ctx, x - 4, y + 2, 8, 2, color);
    } else if (type === "twin") {
      r(ctx, x - 4, y - 5, 2, 10, color);
      r(ctx, x + 2, y - 5, 2, 10, color);
      r(ctx, x - 1, y - 1, 2, 2, "#ffffff");
    } else if (type === "slow") {
      r(ctx, x - 4, y - 5, 8, 2, color);
      r(ctx, x - 2, y - 3, 4, 2, color);
      r(ctx, x - 1, y - 1, 2, 2, color);
      r(ctx, x - 2, y + 1, 4, 2, color);
      r(ctx, x - 4, y + 3, 8, 2, color);
    } else {
      r(ctx, x - 1, y - 5, 2, 10, color);
      r(ctx, x - 4, y - 2, 8, 2, color);
      r(ctx, x - 2, y - 1, 4, 2, color);
    }
  }

  function drawPickup(ctx, p) {
    const def = PICKUP_TYPES[p.type];
    const bob = Math.round(Math.sin(animTime * 4 + p.phase) * 2);
    if (p.life < 3 && Math.floor(animTime * 8 + p.phase) % 2 === 0) return;
    const x = p.x;
    const y = p.y + bob;
    // Beacon diamond housing.
    r(ctx, x - 2, y - 9, 4, 18, def.dark);
    r(ctx, x - 9, y - 2, 18, 4, def.dark);
    r(ctx, x - 4, y - 6, 8, 12, def.dark);
    r(ctx, x - 6, y - 4, 12, 8, def.dark);
    r(ctx, x - 3, y - 7, 6, 14, def.color);
    r(ctx, x - 7, y - 3, 14, 6, def.color);
    r(ctx, x - 4, y - 4, 8, 8, def.dark);
    drawPickupIcon(ctx, p.type, x, y, def.color);
    // Orbiting beacon pips.
    const a = animTime * 2 + p.phase;
    r(ctx, x + Math.cos(a) * 12 - 1, y + Math.sin(a) * 12 - 1, 2, 2, def.color);
    r(ctx, x + Math.cos(a + Math.PI) * 12 - 1, y + Math.sin(a + Math.PI) * 12 - 1, 2, 2, "#ffffff");
  }

  function drawBullets(ctx) {
    for (let i = 0; i < bullets.length; i++) {
      const b = bullets[i];
      r(ctx, b.x - 2, b.y - 2, 4, 4, "#ff9f1c");
      r(ctx, b.x - 3, b.y - 1, 1, 2, "#ffb347");
      r(ctx, b.x + 2, b.y - 1, 1, 2, "#ffb347");
      r(ctx, b.x - 1, b.y - 1, 2, 2, "#fff3b0");
    }
    for (let i = 0; i < enemyShots.length; i++) {
      const s = enemyShots[i];
      const pulse = Math.floor(animTime * 16 + i) % 2 === 0;
      if (s.boss) {
        r(ctx, s.x - 3, s.y - 3, 6, 6, "#ff5a3a");
        r(ctx, s.x - 2, s.y - 2, 4, 4, pulse ? "#ffd166" : "#fff3b0");
        r(ctx, s.x - 1, s.y - 1, 2, 2, "#ffffff");
      } else {
        r(ctx, s.x - 2, s.y - 2, 4, 4, pal.hunterEye);
        r(ctx, s.x - 1, s.y - 1, 2, 2, pulse ? "#ffe66d" : "#ffd6d6");
      }
    }
  }

  function drawParticles(ctx) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      r(ctx, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size, p.color);
    }
    for (let i = 0; i < explosions.length; i++) {
      const e = explosions[i];
      const frac = clamp(e.t / e.max, 0, 1);
      const rad = 4 + frac * e.radius;
      const col = e.colors[(Math.floor(e.t * 30) + i) % e.colors.length];
      const dots = 8;
      for (let d = 0; d < dots; d++) {
        const a = (d / dots) * Math.PI * 2 + i * 0.4;
        const px = e.x + Math.cos(a) * rad;
        const py = e.y + Math.sin(a) * rad;
        r(ctx, px - 1, py - 1, 2, 2, col);
      }
    }
    for (let i = 0; i < floaters.length; i++) {
      const fl = floaters[i];
      const col = fl.life < 0.25 ? pal.hudDim : fl.color;
      txt(ctx, fl.text, fl.x, fl.y, col, 8, "center");
    }
  }

  function drawBackground(ctx) {
    const p = pal;
    r(ctx, 0, 0, W, H, p.bg);
    r(ctx, X0, Y0, FW, FH, p.field);
    if (levelIndex === 0) {
      for (let i = 0; i < 56; i++) {
        const sx = X0 + ((i * 89 + 11) % FW);
        const sy = Y0 + ((i * 47 + 29) % FH);
        let col = i % 4 === 0 ? p.starB : p.starA;
        if (i % 11 === 0 && Math.floor(animTime * 3 + i) % 3 === 0) col = p.accent;
        const s = i % 9 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      // Faint salvage-lane guide ticks.
      for (let i = 0; i < 5; i++) {
        const gx = X0 + 30 + i * 62;
        r(ctx, gx, Y0 + 8, 1, 5, p.streakB);
        r(ctx, gx, Y1 - 13, 1, 5, p.streakB);
      }
    } else if (levelIndex === 1) {
      // Comet-run lanes and fast icy streaks.
      for (let i = 0; i < 8; i++) {
        const len = 62 + (i % 3) * 34;
        const xx = X0 + ((i * 53 + animTime * (12 + (i % 4) * 5)) % Math.max(1, FW - len));
        const yy = Y0 + 18 + ((i * 31) % (FH - 36));
        r(ctx, xx, yy, len, 2, p.streakA);
        r(ctx, xx + Math.floor(len * 0.25), yy + 2, Math.floor(len * 0.5), 1, p.streakB);
      }
      for (let i = 0; i < 44; i++) {
        const sx = X0 + ((i * 71 + 23) % FW);
        const sy = Y0 + ((i * 53 + 11) % FH);
        let col = i % 5 === 0 ? p.starB : p.starA;
        if (i % 13 === 0 && Math.floor(animTime * 4 + i) % 2 === 0) col = p.accent;
        const s = i % 10 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      for (let i = 0; i < 10; i++) {
        const speed = 42 + (i % 4) * 16;
        const sx = X0 + ((i * 67 + animTime * speed) % (FW - 7));
        const sy = Y0 + ((i * 41 + animTime * speed * 0.55) % (FH - 9));
        r(ctx, sx, sy, 2, 6, p.bracket);
        r(ctx, sx + 2, sy - 3, 1, 4, p.accent);
      }
    } else if (levelIndex === 2) {
      // Forge heat, cracks and rising embers.
      for (let i = 0; i < 7; i++) {
        const x = X0 + 16 + i * 46 + ((i % 3) * 7);
        for (let y = Y0; y < Y1; y += 28) {
          const seg = 10 + ((i * 13 + y) % 16);
          r(ctx, x, y, 1, seg, p.streakA);
          r(ctx, x + 1, y + seg - 3, 1, 3, p.streakB);
        }
      }
      for (let i = 0; i < 26; i++) {
        const sx = X0 + ((i * 71 + Math.floor(Math.sin(animTime * 0.8 + i) * 8) + FW) % FW);
        const sy = Y1 - ((i * 37 + animTime * (12 + (i % 4) * 9)) % FH);
        const col = i % 3 === 0 ? p.starB : p.starA;
        const s = i % 7 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      for (let i = 0; i < 5; i++) {
        const y = Y0 + 22 + i * 40;
        r(ctx, X0 + 10, y, FW - 20, 1, p.streakA);
      }
    } else if (levelIndex === 3) {
      // Echo Shoals: calm teal nebula motes and tether-lane buoys.
      for (let i = 0; i < 42; i++) {
        const sx = X0 + ((i * 67 + 19) % FW);
        const sy = Y0 + ((i * 43 + Math.floor(Math.sin(animTime * 0.5 + i) * 4) + FH) % FH);
        let col = i % 6 === 0 ? p.starB : p.starA;
        if (i % 13 === 0 && Math.floor(animTime * 2 + i) % 3 === 0) col = p.accent;
        const s = i % 9 === 0 ? 2 : 1;
        r(ctx, sx, sy, s, s, col);
      }
      for (let i = 0; i < 5; i++) {
        const bx = X0 + 34 + i * 62;
        for (let y = Y0 + 24; y < Y1 - 16; y += 46) {
          r(ctx, bx, y, 2, 2, p.bracket);
          r(ctx, bx - 2, y + 2, 6, 1, p.streakB);
          r(ctx, bx, y + 3, 2, 5, p.streakA);
        }
      }
      for (let i = 0; i < 6; i++) {
        const sx = X0 + ((i * 73 + animTime * (9 + i * 2)) % FW);
        const sy = Y0 + 30 + i * 28;
        r(ctx, sx, sy, 8, 1, p.streakB);
      }
    } else if (levelIndex === 4) {
      // Magpie's Gate: rival toll-gate lattice and crossing searchlights.
      for (let i = 0; i < 7; i++) {
        const x = X0 + 12 + i * 48;
        for (let y = Y0; y < Y1; y += 34) {
          r(ctx, x, y, 1, 18, p.streakA);
          r(ctx, x + 1, y + 16, 1, 4, p.bracket);
        }
      }
      for (let i = 0; i < 4; i++) {
        const y = Y0 + 28 + i * 44;
        const sweep = Math.floor((animTime * (14 + i * 4)) % FW);
        r(ctx, X0 + sweep, y, 34, 1, i % 2 === 0 ? p.streakB : p.accent);
        r(ctx, X1 - sweep - 34, y + 2, 34, 1, p.streakB);
      }
      for (let i = 0; i < 34; i++) {
        const sx = X0 + ((i * 61 + 13) % FW);
        const sy = Y0 + ((i * 47 + 17) % FH);
        r(ctx, sx, sy, i % 8 === 0 ? 2 : 1, i % 8 === 0 ? 2 : 1, i % 4 === 0 ? p.starB : p.starA);
      }
    } else if (levelIndex === 5) {
      // Cinder Crown: violet storm bands, crown arcs and rising embers.
      for (let i = 0; i < 6; i++) {
        const y = Y0 + 18 + i * 34;
        r(ctx, X0 + 8, y, FW - 16, 1, p.streakA);
        r(ctx, X0 + 26, y + 2, FW - 52, 1, p.streakB);
      }
      for (let i = 0; i < 3; i++) {
        const rad = 34 + i * 18;
        const cy = Y0 + 70;
        for (let k = 0; k < 10; k++) {
          const a = Math.PI + (k / 9) * Math.PI + Math.sin(animTime * 0.7 + i) * 0.05;
          r(ctx, 160 + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.55, 2, 2, i === 0 ? p.accent : p.starB);
        }
      }
      for (let i = 0; i < 28; i++) {
        const sx = X0 + ((i * 71 + Math.floor(Math.sin(animTime * 0.8 + i) * 8) + FW) % FW);
        const sy = Y1 - ((i * 37 + animTime * (14 + (i % 4) * 10)) % FH);
        r(ctx, sx, sy, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1, i % 3 === 0 ? p.starB : p.starA);
      }
    } else if (levelIndex === 6) {
      // Shard Causeway: lattice grid and drifting glass shards.
      for (let i = 0; i < 8; i++) {
        const x = X0 + 14 + i * 42;
        r(ctx, x, Y0, 1, FH, p.streakA);
        r(ctx, x + 1, Y0, 1, FH, p.streakB);
      }
      for (let i = 0; i < 5; i++) {
        const y = Y0 + 24 + i * 40;
        r(ctx, X0, y, FW, 1, p.streakA);
        r(ctx, X0 + 12, y + 1, FW - 24, 1, p.streakB);
      }
      for (let i = 0; i < 26; i++) {
        const sx = X0 + ((i * 73 + Math.floor(Math.sin(animTime * 0.7 + i) * 9) + FW) % FW);
        const sy = Y0 + ((i * 47 + animTime * (6 + (i % 3) * 4)) % FH);
        const s = i % 6 === 0 ? 3 : 2;
        r(ctx, sx, sy, s, s, i % 4 === 0 ? p.accent : p.starB);
      }
    } else if (levelIndex === 7) {
      // Vesper's Spire: diagonal spire cables and sweeping gold beacons.
      for (let i = 0; i < 6; i++) {
        const x = X0 + 18 + i * 52;
        for (let y = Y0; y < Y1; y += 30) {
          r(ctx, x + Math.floor((y - Y0) * 0.18), y, 1, 16, p.streakA);
          r(ctx, x + 4 + Math.floor((y - Y0) * 0.18), y + 12, 1, 4, p.bracket);
        }
      }
      for (let i = 0; i < 4; i++) {
        const y = Y0 + 34 + i * 46;
        const sweep = Math.floor((animTime * (18 + i * 5)) % FW);
        r(ctx, X0 + sweep, y, 28, 1, p.bracket);
        r(ctx, X1 - sweep - 28, y + 3, 28, 1, p.streakB);
      }
      for (let i = 0; i < 30; i++) {
        const sx = X0 + ((i * 61 + 9) % FW);
        const sy = Y0 + ((i * 43 + 15) % FH);
        r(ctx, sx, sy, i % 8 === 0 ? 2 : 1, i % 8 === 0 ? 2 : 1, i % 4 === 0 ? p.starB : p.starA);
      }
    } else if (levelIndex === 8) {
      // Prism Citadel: refracting prism rays and relay pulses.
      for (let i = 0; i < 5; i++) {
        const y = Y0 + 26 + i * 38;
        const off = Math.floor((animTime * (10 + i * 3)) % 40);
        for (let k = 0; k < 4; k++) {
          r(ctx, X0 + 16 + k * 76 + off, y, 24, 1, k % 2 === 0 ? p.accent : p.streakB);
        }
      }
      const cy = Y0 + 92;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + animTime * 0.25;
        r(ctx, 160 + Math.cos(a) * 54, cy + Math.sin(a) * 34, 2, 2, i % 2 === 0 ? p.accent : p.starB);
      }
      for (let i = 0; i < 28; i++) {
        const sx = X0 + ((i * 71 + Math.floor(Math.sin(animTime * 0.9 + i) * 7) + FW) % FW);
        const sy = Y0 + ((i * 53 + 13) % FH);
        r(ctx, sx, sy, i % 9 === 0 ? 2 : 1, i % 9 === 0 ? 2 : 1, i % 3 === 0 ? p.starB : p.starA);
      }
    } else if (levelIndex === 9) {
      // Eclipse Gate: dark gate ribs and a crimson eclipse band.
      for (let i = 0; i < 7; i++) {
        const x = X0 + 10 + i * 48;
        for (let y = Y0; y < Y1; y += 36) {
          r(ctx, x, y, 1, 22, p.streakA);
          r(ctx, x + 2, y + 18, 1, 6, p.bracket);
        }
      }
      for (let i = 0; i < 5; i++) {
        const y = Y0 + 20 + i * 42;
        r(ctx, X0 + 6, y, FW - 12, 1, p.streakB);
        r(ctx, X0 + 24, y + 2, FW - 48, 1, p.streakA);
      }
      for (let i = 0; i < 26; i++) {
        const sx = X0 + ((i * 67 + Math.floor(Math.sin(animTime * 0.8 + i) * 6) + FW) % FW);
        const sy = Y1 - ((i * 41 + animTime * (10 + (i % 3) * 7)) % FH);
        r(ctx, sx, sy, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1, i % 3 === 0 ? p.starB : p.starA);
      }
    } else if (levelIndex === 10) {
      // Magpie Prime: rebuilt rival lattice with crimson searchlights.
      for (let i = 0; i < 8; i++) {
        const x = X0 + 8 + i * 42;
        for (let y = Y0; y < Y1; y += 32) {
          r(ctx, x, y, 1, 14, p.streakA);
          r(ctx, x + 1, y + 13, 1, 4, p.bracket);
        }
      }
      for (let i = 0; i < 5; i++) {
        const y = Y0 + 26 + i * 40;
        const sweep = Math.floor((animTime * (16 + i * 4)) % FW);
        r(ctx, X0 + sweep, y, 30, 1, p.accent);
        r(ctx, X1 - sweep - 30, y + 2, 30, 1, p.streakB);
      }
      for (let i = 0; i < 32; i++) {
        const sx = X0 + ((i * 59 + 17) % FW);
        const sy = Y0 + ((i * 49 + 11) % FH);
        r(ctx, sx, sy, i % 8 === 0 ? 2 : 1, i % 8 === 0 ? 2 : 1, i % 4 === 0 ? p.starB : p.starA);
      }
    } else if (levelIndex === 11) {
      // Obsidian Throne: dark throne rings and gold-violet embers.
      for (let i = 0; i < 4; i++) {
        const rad = 30 + i * 16;
        for (let k = 0; k < 12; k++) {
          const a = Math.PI + (k / 11) * Math.PI + Math.sin(animTime * 0.6 + i) * 0.06;
          r(ctx, 160 + Math.cos(a) * rad, Y0 + 62 + Math.sin(a) * rad * 0.55, 2, 2, i % 2 === 0 ? p.accent : p.starB);
        }
      }
      for (let i = 0; i < 6; i++) {
        const x = X0 + 20 + i * 52;
        r(ctx, x, Y0 + 10, 1, FH - 20, p.streakA);
        r(ctx, x, Y1 - 20, 6, 1, p.streakB);
      }
      for (let i = 0; i < 30; i++) {
        const sx = X0 + ((i * 71 + Math.floor(Math.sin(animTime * 0.8 + i) * 8) + FW) % FW);
        const sy = Y1 - ((i * 37 + animTime * (12 + (i % 4) * 8)) % FH);
        r(ctx, sx, sy, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1, i % 3 === 0 ? p.starB : p.starA);
      }
    } else {
      for (let i = 0; i < 36; i++) {
        const sx = X0 + ((i * 71 + 19) % FW);
        const sy = Y0 + ((i * 47 + 23) % FH);
        r(ctx, sx, sy, i % 8 === 0 ? 2 : 1, i % 8 === 0 ? 2 : 1, i % 4 === 0 ? p.starB : p.starA);
      }
    }

    // Sector border (wraps).
    r(ctx, X0 - 2, Y0 - 2, FW + 4, 2, p.border);
    r(ctx, X0 - 2, Y1, FW + 4, 2, p.border);
    r(ctx, X0 - 2, Y0, 2, FH, p.border);
    r(ctx, X1, Y0, 2, FH, p.border);
    // Corner brackets.
    r(ctx, X0 - 2, Y0 - 2, 10, 2, p.bracket);
    r(ctx, X0 - 2, Y0 - 2, 2, 10, p.bracket);
    r(ctx, X1 - 8, Y0 - 2, 10, 2, p.bracket);
    r(ctx, X1, Y0 - 2, 2, 10, p.bracket);
    r(ctx, X0 - 2, Y1, 10, 2, p.bracket);
    r(ctx, X0 - 2, Y1 - 8, 2, 10, p.bracket);
    r(ctx, X1 - 8, Y1, 10, 2, p.bracket);
    r(ctx, X1, Y1 - 8, 2, 10, p.bracket);
  }

  function objectiveLabel() {
    if (config.boss) {
      const label =
        config.boss.kind === "rival"
          ? "RIVAL"
          : config.boss.kind === "sovereign"
            ? "SOVEREIGN"
            : config.boss.kind === "matriarch"
              ? "MATRIARCH"
              : "CORE";
      if (bossDefeated) return `${label} DOWN  SALVAGE ${collected}/${quota}`;
      if (boss && bossSpawned) {
        return `${label} ${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}  SALVAGE ${collected}/${quota}`;
      }
      return `SALVAGE ${collected}/${quota}  ROCKS ${asteroids.length}`;
    }
    if (config.hunters.count > 0) {
      return `SALVAGE ${collected}/${quota}  HUNTERS ${huntersKilled}/${config.hunters.count}`;
    }
    return `SALVAGE ${collected}/${quota}  ROCKS ${asteroids.length}`;
  }

  function renderHud(ctx) {
    const p = pal;
    r(ctx, 0, 0, W, Y0 - 2, p.bg);
    txt(ctx, `HULL ${hull}`, 8, 4, p.hudHull, 11, "left");
    txt(ctx, `SALVAGE ${collected}/${quota}`, W / 2, 4, p.hudSalvage, 11, "center");
    txt(ctx, `SCORE ${score}`, W - 8, 4, p.hudScore, 11, "right");
    const cycleTag = `CYCLE ${cycle} ${tierLabelForCycle(cycle)}  `;
    txt(
      ctx,
      `W${config.world}-${config.stage} ${config.name}`,
      8,
      15,
      p.hudDim,
      8,
      "left",
    );
    txt(ctx, `${cycleTag}${objectiveLabel()}`, W - 8, 15, p.hudDim, 8, "right");
    r(ctx, 0, Y0 - 2, W, 2, p.border);
    r(ctx, X0 - 2, Y0 - 6, 14, 2, p.bracket);
    r(ctx, X1 - 12, Y0 - 6, 14, 2, p.bracket);

    // Bottom status strip.
    r(ctx, 0, Y1 + 2, W, 11, p.bg);
    const parts = [];
    if (shieldCharges > 0) parts.push(`SHIELD x${shieldCharges}`);
    if (rapidTimer > 0) parts.push(`RAPID ${Math.ceil(rapidTimer)}`);
    if (twinTimer > 0) parts.push(`TWIN ${Math.ceil(twinTimer)}`);
    if (magnetTimer > 0) parts.push(`MAG ${Math.ceil(magnetTimer)}`);
    if (slowTimer > 0) parts.push(`SLOW ${Math.ceil(slowTimer)}`);
    if (config.world >= 2 && parts.length < 3) {
      parts.push(tetherCooldown > 0 ? `TETHER ${Math.ceil(tetherCooldown)}` : "TETHER READY");
    }
    if (config.world >= 3 && parts.length < 3) {
      parts.push(dashCooldown > 0 ? `DASH ${Math.ceil(dashCooldown)}` : "DASH READY");
    }
    if (parts.length > 0) {
      txt(ctx, parts.join("  "), W / 2, Y1 + 4, p.accent, 8, "center");
    } else {
      txt(ctx, "L/R ROTATE  UP THRUST  DOWN BRAKE  A FIRE", W / 2, Y1 + 4, p.hudDim, 8, "center");
    }
  }

  function drawCardPanel(ctx, x, y, w, h, edge, bg) {
    r(ctx, x + 2, y + 2, w, h, "rgba(2,4,10,0.55)");
    r(ctx, x, y, w, h, bg || pal.panel);
    r(ctx, x, y, w, 2, edge || pal.panelEdge);
    r(ctx, x, y + h - 2, w, 2, edge || pal.panelEdge);
    r(ctx, x, y + 2, 2, h - 4, pal.accent);
    r(ctx, x + w - 2, y + 2, 2, h - 4, pal.accent);
  }

  function drawIntroBanner(ctx) {
    if (!bannerKind || bannerTimer <= 0) return;
    const p = pal;
    const bx = 18;
    const by = 70;
    const bw = W - 36;
    const bh = 88;
    r(ctx, bx, by, bw, bh, p.panel);
    r(ctx, bx, by, bw, 2, p.panelEdge);
    r(ctx, bx, by + bh - 2, bw, 2, p.panelEdge);
    r(ctx, bx, by + 2, 2, bh - 4, p.accent);
    r(ctx, bx + bw - 2, by + 2, 2, bh - 4, p.accent);
    const tag =
      cycle > 1
        ? `CYCLE ${cycle} ${tierLabelForCycle(cycle)} // ${config.tag}`
        : config.tag;
    txt(ctx, tag, W / 2, by + 8, p.accent, 8, "center");
    txt(ctx, bannerTitle, W / 2 + 2, by + 20, p.bg, 18, "center");
    txt(ctx, bannerTitle, W / 2, by + 18, p.hudScore, 18, "center");
    txt(ctx, bannerSub, W / 2, by + 42, p.hudDim, 8, "center");
    txt(ctx, bannerLines[0] || "", W / 2, by + 56, "#ffffff", 8, "center");
    txt(ctx, bannerLines[1] || "", W / 2, by + 67, "#ffffff", 8, "center");
    txt(ctx, config.objectiveLine, W / 2, by + 78, p.hudSalvage, 7, "center");
  }

  function drawDeathScene(ctx, d) {
    if (!d) return;
    const rawElapsed = d.total - d.timer;
    const e = clamp(Number.isFinite(rawElapsed) ? rawElapsed : 0, 0, 0.62);
    // Expanding flash and shock rings.
    const flashR = Math.round(4 + e * 34);
    r(ctx, d.x - flashR, d.y - 2, flashR * 2, 4, e < 0.22 ? "#fff3b0" : "#ffb347");
    r(ctx, d.x - 2, d.y - flashR, 4, flashR * 2, e < 0.22 ? "#fff3b0" : "#ffb347");
    const ringR = 8 + e * 64;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + 0.25;
      r(
        ctx,
        d.x + Math.cos(a) * ringR - 1,
        d.y + Math.sin(a) * ringR - 1,
        2,
        2,
        i % 2 === 0 ? "#ffd166" : "#ff8b6b",
      );
    }
    // Broken hull core remains visible at the impact point.
    r(ctx, d.x - 6, d.y - 3, 12, 6, "#123a6b");
    r(ctx, d.x - 4, d.y - 5, 8, 10, "#2e9bd6");
    r(ctx, d.x - 2, d.y - 2, 4, 4, "#9eeeff");
    // Shard burst.
    if (d.shards) {
      for (let i = 0; i < d.shards.length; i += 1) {
        const sh = d.shards[i];
        const dist = sh.speed * e * 0.72;
        const sx = d.x + sh.dx * dist + sh.drift * e * 5;
        const sy = d.y + sh.dy * dist + e * e * 26;
        const s = Math.max(1, Math.round(sh.size - e * 1.5));
        r(ctx, sx - s / 2, sy - s / 2, s, s, sh.color);
      }
    }
  }

  function drawTetherEffect(ctx) {
    if (tetherTimer <= 0) return;
    const progress = clamp(1 - tetherTimer / TETHER_ACTIVE_TIME, 0, 1);
    const radius = 10 + progress * TETHER_RADIUS;
    const count = 16;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * Math.PI * 2 + progress * 1.4;
      const px = ship.x + Math.cos(a) * radius;
      const py = ship.y + Math.sin(a) * radius;
      r(ctx, px - 1, py - 1, 3, 3, i % 3 === 0 ? "#ffd166" : i % 2 === 0 ? "#58d6ff" : "#e8fbff");
    }
    for (let i = 0; i < 4; i += 1) {
      const a = i * (Math.PI / 2) + 0.4;
      const px = ship.x + Math.cos(a) * (radius * 0.55);
      const py = ship.y + Math.sin(a) * (radius * 0.55);
      r(ctx, px - 1, py - 1, 2, 2, "#e8fbff");
    }
  }

  function drawDashEffect(ctx) {
    if (dashTimer <= 0) return;
    const progress = clamp(1 - dashTimer / DASH_ACTIVE_TIME, 0, 1);
    const dx = Math.cos(ship.angle);
    const dy = Math.sin(ship.angle);
    for (let i = 1; i <= 5; i += 1) {
      const back = 8 + i * 7 + progress * 14;
      const px = ship.x - dx * back;
      const py = ship.y - dy * back;
      const s = Math.max(1, 4 - i * 0.5);
      r(ctx, px - s / 2, py - s / 2, s, s, i % 2 === 0 ? "#9df2ff" : "#e8fbff");
      r(ctx, px - dy * 5 - 1, py + dx * 5 - 1, 2, 2, "#58d6ff");
      r(ctx, px + dy * 5 - 1, py - dx * 5 - 1, 2, 2, "#58d6ff");
    }
    const ringR = 8 + progress * DASH_SHOCK_RADIUS;
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      r(ctx, ship.x + Math.cos(a) * ringR - 1, ship.y + Math.sin(a) * ringR - 1, 2, 2, pal.accent);
    }
  }

  function drawDeathCallout(ctx, d) {
    if (!d) return;
    const dying = d.kind === "dying";
    const x = 26;
    const y = 128;
    const w = W - 52;
    const h = 62;
    drawCardPanel(ctx, x, y, w, h, dying ? "#ff5548" : "#ffb347", "#0b0710");
    txt(ctx, dying ? "NOVA ADRIFT" : "HULL BREACHED", W / 2, y + 7, dying ? "#ff8a7a" : "#ffd166", 16, "center");
    txt(ctx, `CAUSE: ${d.cause || "IMPACT"}`, W / 2, y + 28, "#ffffff", 9, "center");
    txt(
      ctx,
      dying ? "NO HULL LEFT // WRECK LOST" : `${d.lives} HULL LEFT // RE-ENGAGING`,
      W / 2,
      y + 42,
      dying ? "#ff9f9f" : "#7dffb3",
      9,
      "center",
    );
    txt(
      ctx,
      dying ? "FINAL TELEMETRY BEING LOGGED..." : "EMERGENCY REPAIR IN PROGRESS...",
      W / 2,
      y + 52,
      pal.hudDim,
      7,
      "center",
    );
  }

  function drawStageClearCard(ctx) {
    const elapsed = STAGE_CLEAR_TIME - phaseTimer;
    const canSkip = elapsed >= CLEAR_SKIP_DELAY;
    const x = 20;
    const y = 70;
    const w = W - 40;
    const h = 102;
    drawCardPanel(ctx, x, y, w, h, pal.hudScore);
    txt(ctx, "SECTOR REPORT", W / 2, y + 8, pal.accent, 8, "center");
    txt(ctx, config.clearTitle, W / 2 + 2, y + 21, pal.bg, 16, "center");
    txt(ctx, config.clearTitle, W / 2, y + 19, pal.hudScore, 16, "center");
    txt(ctx, `W${config.world}-${config.stage} ${config.name}`, W / 2, y + 40, pal.hudSalvage, 9, "center");
    txt(ctx, config.clearLine, W / 2, y + 54, "#ffffff", 8, "center");
    txt(ctx, config.nextLine, W / 2, y + 66, pal.hudDim, 8, "center");
    const cyclePart = cycle > 1 ? `  CYCLE ${cycle}` : "";
    txt(ctx, `BONUS +${clearBonusGained}  SCORE ${score}  HULL ${hull}${cyclePart}`, W / 2, y + 79, "#ffffff", 8, "center");
    if (canSkip) {
      const pulse = Math.floor(animTime * 4) % 2 === 0;
      txt(ctx, "A / B  CONTINUE", W / 2, y + 91, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      txt(ctx, "SALVAGE EXPLOSIONS RESOLVING...", W / 2, y + 91, pal.hudDim, 7, "center");
    }
  }

  function drawWorldClearCard(ctx) {
    const elapsed = WORLD_CLEAR_TIME - phaseTimer;
    const canSkip = elapsed >= WORLD_CLEAR_SKIP_DELAY;
    const wc = WORLD_CLEAR[config.world] || WORLD_CLEAR[1];
    const x = 16;
    const y = 58;
    const w = W - 32;
    const h = 124;
    drawCardPanel(ctx, x, y, w, h, "#7de8ff");
    txt(ctx, wc.title, W / 2 + 2, y + 12, "#0b2c4a", 18, "center");
    txt(ctx, wc.title, W / 2, y + 10, "#7de8ff", 18, "center");
    txt(ctx, wc.subtitle, W / 2, y + 33, "#ffd166", 8, "center");
    r(ctx, 64, y + 44, W - 128, 1, "#244b72");
    txt(ctx, wc.lines[0] || "", W / 2, y + 52, "#ffffff", 9, "center");
    txt(ctx, wc.lines[1] || "", W / 2, y + 64, "#d6e8ff", 8, "center");
    txt(ctx, wc.lines[2] || "", W / 2, y + 76, "#d6e8ff", 8, "center");
    const cyclePart = cycle > 1 ? `  CYCLE ${cycle}` : "";
    txt(ctx, `BONUS +${clearBonusGained}  SCORE ${score}  HULL ${hull}${cyclePart}`, W / 2, y + 89, "#ffb347", 8, "center");
    txt(ctx, wc.next, W / 2, y + 101, "#7dffb3", 8, "center");
    if (canSkip) {
      const pulse = Math.floor(animTime * 4) % 2 === 0;
      txt(ctx, wc.skip, W / 2, y + 113, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      txt(ctx, wc.wait, W / 2, y + 113, pal.hudDim, 7, "center");
    }
  }

  function drawCampaignClearCard(ctx) {
    const beatElapsed = CAMPAIGN_CLEAR_TIME - phaseTimer;
    const canSkip = beatElapsed >= CAMPAIGN_CLEAR_SKIP_DELAY;
    const next = nextCycle(cycle);
    const nextTune = cycleTuning(next);
    const x = 10;
    const y = 48;
    const w = W - 20;
    const h = 144;
    drawCardPanel(ctx, x, y, w, h, "#ffd166");
    const title = cycle > 1 ? `CYCLE ${cycle} CLEAR` : "CAMPAIGN COMPLETE";
    txt(ctx, title, W / 2 + 2, y + 12, "#2b0d08", 18, "center");
    txt(ctx, title, W / 2, y + 10, "#ffd166", 18, "center");
    txt(ctx, "OBSIDIAN SOVEREIGN FALLS // SYNDICATE LIBERATED", W / 2, y + 32, "#8fe8ff", 8, "center");
    r(ctx, 42, y + 43, W - 84, 1, "#7a4a20");
    txt(ctx, "MAGPIE PRIME SURRENDERS THE GATE CODES.", W / 2, y + 50, "#dcecff", 8, "center");
    txt(ctx, "THE LATTICE SYNDICATE'S THRONE IS DARK.", W / 2, y + 61, "#dcecff", 8, "center");
    txt(ctx, "NOVA OPENS ALL FOUR WORLDS TO FREE SALVAGERS.", W / 2, y + 72, "#dcecff", 8, "center");
    const rank = hull >= MAX_HULL ? "GOLD WRENCH" : hull === 2 ? "SILVER TETHER" : "BRONZE HAUL";
    txt(ctx, `CLIMAX BONUS +${clearBonusGained}  SCORE ${score}`, W / 2, y + 86, "#ffb347", 9, "center");
    txt(
      ctx,
      `HULL ${hull}/${MAX_HULL}  TIME ${formatTime(elapsed)}  RANK ${rank}`,
      W / 2,
      y + 99,
      "#7dffb3",
      8,
      "center",
    );
    txt(
      ctx,
      cycle > 1
        ? `CYCLE ${cycle} CLEAR // NEXT: CYCLE ${next}`
        : `NEXT: CYCLE ${next}  ENEMY x${fmtMul(nextTune.enemyHpMul)}  BONUS x${fmtMul(nextTune.bonusMul)}  SCORE x${fmtMul(nextTune.scoreMul)}`,
      W / 2,
      y + 112,
      "#ffd166",
      8,
      "center",
    );
    if (canSkip) {
      const pulse = Math.floor(animTime * 4) % 2 === 0;
      txt(ctx, "A / B  COMPLETE TRANSMISSION", W / 2, y + 128, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      txt(ctx, "VICTORY CASCADE // FINAL REPORTS FILING...", W / 2, y + 128, pal.hudDim, 7, "center");
    }
  }

  function drawField(ctx) {
    drawBackground(ctx);
    if (gravity) drawGravityWell(ctx);
    for (let i = 0; i < salvage.length; i++) drawSalvage(ctx, salvage[i]);
    for (let i = 0; i < pickups.length; i++) drawPickup(ctx, pickups[i]);
    for (let i = 0; i < mines.length; i++) drawMine(ctx, mines[i]);
    for (let i = 0; i < asteroids.length; i++) drawAsteroid(ctx, asteroids[i]);
    for (let i = 0; i < hunters.length; i++) drawHunter(ctx, hunters[i]);
    drawBoss(ctx);
    drawBullets(ctx);
    if (death && (phase === "hit" || phase === "dying" || state === "over")) {
      drawDeathScene(ctx, death);
    } else {
      drawShip(ctx);
    }
    drawTetherEffect(ctx);
    drawDashEffect(ctx);
    drawParticles(ctx);
    // Decorative fuel/energy readout strip.
    r(ctx, X0, Y1 + 4, FW, 1, pal.streakA);
  }

  function renderField(ctx) {
    drawField(ctx);
    renderHud(ctx);
    if (state === "playing") {
      if (bannerKind === "intro") drawIntroBanner(ctx);
      if (phase === "clear") drawStageClearCard(ctx);
      else if (phase === "worldclear") drawWorldClearCard(ctx);
      else if (phase === "campaignclear") drawCampaignClearCard(ctx);
      if (
        phase === "play" &&
        config.world === 2 &&
        config.stage === 1 &&
        !tetherUsed &&
        (bannerKind !== "intro" || bannerTimer <= 0)
      ) {
        const hx = 42;
        const hy = Y1 - 36;
        const hw = W - 84;
        r(ctx, hx, hy, hw, 21, pal.panel);
        r(ctx, hx, hy, hw, 1, pal.accent);
        r(ctx, hx, hy + 20, hw, 1, pal.accent);
        const ready = tetherCooldown <= 0;
        txt(
          ctx,
          ready ? "B: TETHER PULSE [READY]" : `B: TETHER PULSE [${Math.ceil(tetherCooldown * 10) / 10}s]`,
          W / 2,
          hy + 3,
          ready ? pal.accent : pal.hudDim,
          8,
          "center",
        );
        txt(ctx, "PULLS SALVAGE + REELS ENEMY SHOTS", W / 2, hy + 12, "#ffffff", 7, "center");
      }
      if (
        phase === "play" &&
        config.world === 3 &&
        config.stage === 1 &&
        !dashUsed &&
        (bannerKind !== "intro" || bannerTimer <= 0)
      ) {
        const hx = 42;
        const hy = Y1 - 36;
        const hw = W - 84;
        r(ctx, hx, hy, hw, 21, pal.panel);
        r(ctx, hx, hy, hw, 1, pal.accent);
        r(ctx, hx, hy + 20, hw, 1, pal.accent);
        const ready = dashCooldown <= 0;
        txt(
          ctx,
          ready ? "X: VECTOR DASH [READY]" : `X: VECTOR DASH [${Math.ceil(dashCooldown * 10) / 10}s]`,
          W / 2,
          hy + 3,
          ready ? pal.accent : pal.hudDim,
          8,
          "center",
        );
        txt(ctx, "OPTIONAL BURST + BRIEF INVULNERABILITY", W / 2, hy + 12, "#ffffff", 7, "center");
      }
      if (toastTimer > 0 && toastText && phase !== "clear" && phase !== "worldclear" && phase !== "campaignclear") {
        const tw = Math.min(250, toastText.length * 6 + 22);
        const tx = W / 2 - tw / 2;
        const ty = Y1 - 20;
        r(ctx, tx, ty, tw, 15, pal.panel);
        r(ctx, tx, ty, tw, 1, pal.accent);
        r(ctx, tx, ty + 14, tw, 1, pal.accent);
        txt(ctx, toastText, W / 2, ty + 4, pal.accent, 9, "center");
      }
      if (death && (phase === "hit" || phase === "dying")) {
        drawDeathCallout(ctx, death);
      }
    }
  }

  function drawLogo(ctx, baseY, scale) {
    const text = "DRIFT SECTOR";
    const glyphW = 5 * scale;
    const gap = scale;
    const spaceGap = 3 * scale;
    let total = 0;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === " ") total += spaceGap + gap;
      else total += glyphW + gap;
    }
    total -= gap;
    let x = Math.round((W - total) / 2);
    const rowColors = ["#f2fdff", "#bdf4ff", "#7de8ff", "#4fcdf2", "#36b6e6", "#2a9fd6", "#248fc4"];
    // Shadow pass first for readability.
    for (let pass = 0; pass < 2; pass++) {
      let cx = x;
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === " ") {
          cx += spaceGap + gap;
          continue;
        }
        const glyph = LOGO_GLYPHS[ch];
        if (!glyph) {
          cx += glyphW + gap;
          continue;
        }
        for (let gy = 0; gy < 7; gy++) {
          for (let gx = 0; gx < 5; gx++) {
            if (glyph[gy][gx] !== "1") continue;
            if (pass === 0) {
              r(ctx, cx + gx * scale + 2, baseY + gy * scale + 2, scale, scale, "#0b2c4a");
            } else {
              const col = rowColors[gy] || "#7de8ff";
              r(ctx, cx + gx * scale, baseY + gy * scale, scale, scale, col);
            }
          }
        }
        cx += glyphW + gap;
      }
    }
    // Accent bars and bolts beside the logo.
    r(ctx, 18, baseY + 7 * scale + 4, 30, 2, pal.bracket);
    r(ctx, 24, baseY + 7 * scale + 7, 18, 1, pal.accent);
    r(ctx, W - 48, baseY + 7 * scale + 4, 30, 2, pal.bracket);
    r(ctx, W - 42, baseY + 7 * scale + 7, 18, 1, pal.accent);
  }

  const TITLE_AST_SHAPE = [
    [-15, -6, 6],
    [-8, -14, 7],
    [3, -16, 6],
    [13, -8, 7],
    [16, 3, 6],
    [9, 12, 7],
    [-3, 15, 6],
    [-14, 8, 7],
    [-2, -2, 8],
    [6, 6, 7],
  ];

  function drawTitleAsteroid(ctx, cx, cy, rot, scale) {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    for (let i = 0; i < TITLE_AST_SHAPE.length; i++) {
      const p = TITLE_AST_SHAPE[i];
      const wx = cx + (p[0] * cos - p[1] * sin) * scale;
      const wy = cy + (p[0] * sin + p[1] * cos) * scale;
      const s = Math.max(2, Math.round(p[2] * scale * 0.85));
      r(ctx, wx - s / 2, wy - s / 2, s, s, "#33456b");
    }
    for (let i = 0; i < TITLE_AST_SHAPE.length; i++) {
      const p = TITLE_AST_SHAPE[i];
      const wx = cx + (p[0] * cos - p[1] * sin) * scale;
      const wy = cy + (p[0] * sin + p[1] * cos) * scale;
      const s = Math.max(2, Math.round(p[2] * scale * 0.55));
      r(ctx, wx - s / 2, wy - s / 2, s, s, i % 3 === 0 ? "#c2d0ee" : "#6d82ad");
    }
    r(ctx, cx - 2, cy - 2, 5, 5, "#ffb347");
    r(ctx, cx - 1, cy - 1, 3, 3, "#fff3b0");
  }

  function drawTierSelector(ctx, y) {
    const gap = 4;
    const bw = 70;
    const bh = 28;
    const x0 = Math.round((W - (TIERS.length * bw + (TIERS.length - 1) * gap)) / 2);
    for (let i = 0; i < TIERS.length; i += 1) {
      const tier = TIERS[i];
      const key = tier.key;
      const unlocked = isTierUnlocked(key, tierProgress);
      const cleared = tierProgress.cleared.includes(key);
      const selected = i === selectedTierIndex;
      const bx = x0 + i * (bw + gap);
      const bg = selected ? "#102a3f" : "#07101f";
      const edge = selected ? "#59e6ff" : unlocked ? "#2c5a8a" : "#332b45";
      r(ctx, bx, y, bw, bh, bg);
      r(ctx, bx, y, bw, selected ? 2 : 1, edge);
      r(ctx, bx, y + bh - (selected ? 2 : 1), bw, selected ? 2 : 1, edge);
      if (selected) {
        r(ctx, bx, y, 1, bh, "#59e6ff");
        r(ctx, bx + bw - 1, y, 1, bh, "#59e6ff");
      }
      const nameColor = selected ? "#fff3b0" : unlocked ? "#d6e8ff" : "#666a82";
      txt(ctx, tier.name, bx + bw / 2, y + 3, nameColor, 8, "center");
      if (!unlocked) {
        txt(ctx, "LOCKED", bx + bw / 2, y + 14, "#9a5565", 7, "center");
        continue;
      }
      if (key === "ascend") {
        const next = ascendStartCycle(tierProgress);
        txt(ctx, `NEXT C${next}`, bx + bw / 2, y + 13, selected ? "#ffd166" : "#7dffb3", 7, "center");
        const best = tierProgress.highestAscend > 0 ? `BEST ${tierProgress.highestAscend}` : "BEST -";
        txt(ctx, best, bx + bw / 2, y + 21, "#9ec7e8", 6, "center");
      } else {
        txt(
          ctx,
          cleared ? "★ CLEAR" : "OPEN",
          bx + bw / 2,
          y + 13,
          cleared ? "#ffd166" : "#7dffb3",
          7,
          "center",
        );
        const best = tierProgress.bestByTier[key];
        if (best) {
          txt(ctx, `BEST ${best.score}`, bx + bw / 2, y + 21, "#9ec7e8", 6, "center");
        }
      }
    }
  }

  function renderTitle(ctx) {
    const t = titleTime;
    r(ctx, 0, 0, W, H, "#040710");
    // Deep space starfield.
    for (let i = 0; i < 70; i++) {
      const sx = (i * 79 + 13) % W;
      const sy = (i * 53 + 7) % H;
      let col = i % 5 === 0 ? "#2b4a7d" : i % 3 === 0 ? "#1a2d52" : "#13223d";
      if (i % 9 === 0 && Math.floor(t * 2.5 + i) % 3 === 0) col = "#7de8ff";
      const s = i % 11 === 0 ? (Math.floor(t * 3 + i) % 2 === 0 ? 2 : 1) : 1;
      r(ctx, sx, sy, s, s, col);
    }
    // Distant scrapyard planet arc.
    for (let row = 0; row < 34; row++) {
      const half = Math.floor(Math.sqrt(Math.max(0, 74 * 74 - (34 - row) * (34 - row))) * 1.6);
      r(ctx, W / 2 - half, 180 + row, half * 2, 1, row < 5 ? "#0d1c33" : "#0a1527");
    }
    r(ctx, 34, 196, 252, 2, "#122b4a");
    // Distant drifting rocks.
    drawTitleAsteroid(ctx, 274 + Math.round(Math.sin(t * 0.7) * 3), 142, t * 0.25, 0.52);
    drawTitleAsteroid(ctx, 44, 152 + Math.round(Math.sin(t * 0.9 + 1) * 2), -t * 0.3, 0.36);

    // Hero art: Nova's salvage ship and a drifting beacon.
    const shipX = 64 + Math.round(Math.sin(t * 1.1) * 4);
    const shipY = 92 + Math.round(Math.sin(t * 1.7) * 3);
    const shipAngle = -0.16 + Math.sin(t * 0.8) * 0.06;
    drawShipSprite(ctx, shipX, shipY, shipAngle, true, 3, t);
    const beaconX = 148 + Math.round(Math.sin(t * 1.3 + 0.5) * 5);
    const beaconY = 86 + Math.round(Math.sin(t * 1.8) * 4);
    // Tether dots between ship and beacon.
    for (let i = 1; i <= 3; i++) {
      const f = i / 4;
      r(
        ctx,
        shipX + 32 + (beaconX - shipX - 32) * f,
        shipY - 2 + (beaconY - shipY + 2) * f,
        2,
        2,
        i % 2 === 0 ? "#7dffb3" : "#2a7a66",
      );
    }
    r(ctx, beaconX - 2, beaconY - 8, 4, 16, "#146b5b");
    r(ctx, beaconX - 8, beaconY - 2, 16, 4, "#146b5b");
    r(ctx, beaconX - 4, beaconY - 4, 8, 8, "#46e6b0");
    r(ctx, beaconX - 2, beaconY - 2, 4, 4, "#e8fff5");
    const ba = t * 2.2;
    r(ctx, beaconX + Math.cos(ba) * 13 - 1, beaconY + Math.sin(ba) * 13 - 1, 2, 2, "#7dffb3");
    r(ctx, beaconX + Math.cos(ba + Math.PI) * 13 - 1, beaconY + Math.sin(ba + Math.PI) * 13 - 1, 2, 2, "#7dffb3");

    drawTitleAsteroid(ctx, 256, 94 + Math.round(Math.sin(t * 0.8) * 2), 0.4 + t * 0.2, 1.05);

    // Original logo lettering.
    drawLogo(ctx, 18, 3);
    txt(ctx, "KUIPER SCRAPYARD SALVAGE CO.", W / 2, 49, "#7de8ff", 9, "center");
    r(ctx, 72, 62, 176, 1, "#244b72");
    const selectedCycle = cycleForTier(selectedTierKey());
    const selectedLabel = tierLabelForCycle(selectedCycle);
    const titleTune = cycleTuning(selectedCycle);
    if (selectedCycle > 1) {
      txt(
        ctx,
        `CYCLE ${selectedCycle} // ${selectedLabel}  ENEMY x${fmtMul(titleTune.enemyHpMul)} BONUS x${fmtMul(titleTune.bonusMul)}`,
        W / 2,
        2,
        "#ffd166",
        7,
        "center",
      );
    } else {
      txt(ctx, `CYCLE ${selectedCycle} // ${selectedLabel}`, W / 2, 3, "#9ec7e8", 7, "center");
    }

    // Tagline and story.
    txt(ctx, "SALVAGE PILOT NOVA // FOUR-WORLD CONTRACT", W / 2, 68, "#ffe66d", 9, "center");
    txt(ctx, "NOVA BREAKS THE KUIPER SCRAPYARD FORGE,", W / 2, 112, "#d6e8ff", 8, "center");
    txt(ctx, "CHASES MAGPIE-9 TO CINDER VERGE, THEN", W / 2, 123, "#d6e8ff", 8, "center");
    txt(ctx, "HUNTS THE LATTICE SYNDICATE TO OBSIDIAN SPIRE.", W / 2, 134, "#d6e8ff", 8, "center");

    // Controls panel.
    r(ctx, 34, 146, 252, 24, "#0a1628");
    r(ctx, 34, 146, 252, 1, "#2c5a8a");
    r(ctx, 34, 169, 252, 1, "#2c5a8a");
    txt(ctx, "L/R ROTATE  UP THRUST  DOWN BRAKE", W / 2, 149, "#9ec7e8", 8, "center");
    txt(ctx, "A FIRE  B TETHER (W2)  X DASH (W3)", W / 2, 159, "#7dffb3", 8, "center");

    // Tier selector (Wave 3.5).
    drawTierSelector(ctx, 172);

    const promptOn = Math.floor(t * 2) % 2 === 0;
    if (restoredCheckpoint) {
      const cp = restoredCheckpoint;
      const cpDef = LEVELS[cp.level - 1];
      const selContinue = titleMenuSel === "continue";
      r(ctx, 24, 202, W - 48, 10, selContinue ? "#14304a" : "#081226");
      r(ctx, 24, 202, W - 48, 1, selContinue ? "#8fe8ff" : "#1d3a57");
      txt(
        ctx,
        `${selContinue ? ">" : " "} CONTINUE  C${cp.cycle} W${cp.world}-${cp.stage} ${cpDef.name}`,
        W / 2,
        204,
        selContinue ? "#fff3b0" : "#7f9cc4",
        7,
        "center",
      );
      r(ctx, 24, 213, W - 48, 10, !selContinue ? "#14304a" : "#081226");
      r(ctx, 24, 213, W - 48, 1, !selContinue ? "#8fe8ff" : "#1d3a57");
      txt(
        ctx,
        `${!selContinue ? ">" : " "} NEW RUN  W1-1 DEBRIS BELT`,
        W / 2,
        215,
        !selContinue ? "#fff3b0" : "#7f9cc4",
        7,
        "center",
      );
      txt(ctx, "A / START  L/R TIER  UP/DOWN MENU", W / 2, 226, promptOn ? "#ffffff" : "#59e6ff", 7, "center");
      txt(ctx, "DRIFT SECTOR", W / 2, 234, "#4f7aa3", 6, "center");
    } else {
      txt(
        ctx,
        "W1 KUIPER / W2 CINDER / W3 LATTICE / W4 OBSIDIAN // 12 STAGES",
        W / 2,
        202,
        "#5f86b3",
        6,
        "center",
      );
      r(ctx, 54, 210, 212, 22, "#102a3f");
      r(ctx, 54, 210, 212, 1, "#59e6ff");
      r(ctx, 54, 231, 212, 1, "#59e6ff");
      txt(ctx, "PRESS A / START", W / 2, 213, promptOn ? "#ffffff" : "#59e6ff", 12, "center");
      txt(ctx, "LEFT / RIGHT  SELECT TIER", W / 2, 225, "#9ec7e8", 6, "center");
      txt(ctx, "DRIFT SECTOR", W / 2, 235, "#4f7aa3", 5, "center");
    }
  }

  function formatTime(sec) {
    const total = Math.max(0, Math.floor(sec));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function renderEnding(ctx) {
    const t = animTime;
    r(ctx, 0, 0, W, H, "#050b16");
    for (let i = 0; i < 64; i++) {
      const sx = (i * 83 + 17) % W;
      const sy = (i * 47 + 11) % H;
      let col = i % 4 === 0 ? "#2b4a7d" : "#162847";
      if (i % 8 === 0 && Math.floor(t * 2.5 + i) % 3 === 0) col = "#ffd166";
      r(ctx, sx, sy, i % 12 === 0 ? 2 : 1, i % 12 === 0 ? 2 : 1, col);
    }
    // Forge remnant fading below.
    for (let ring = 3; ring >= 1; ring--) {
      const rad = 18 + ring * 12;
      const dots = 6 + ring * 2;
      for (let i = 0; i < dots; i++) {
        const a = (i / dots) * Math.PI * 2 + t * 0.2 * ring;
        r(ctx, W / 2 + Math.cos(a) * rad - 1, 204 + Math.sin(a) * rad * 0.35 - 1, 2, 2, ring === 1 ? "#ffb347" : "#5a2e28");
      }
    }
    const title = cycle > 1 ? `CYCLE ${cycle} CLEAR` : "CAMPAIGN COMPLETE";
    txt(ctx, title, W / 2 + 2, 18, "#0b2c4a", cycle > 1 ? 21 : 17, "center");
    txt(ctx, title, W / 2, 16, "#7de8ff", cycle > 1 ? 21 : 17, "center");
    txt(ctx, "OBSIDIAN SPIRE // FOUR-WORLD CHARTER COMPLETE", W / 2, 44, "#ffd166", 8, "center");
    r(ctx, 58, 56, 204, 1, "#244b72");

    const shipY = 78 + Math.round(Math.sin(t * 2.4) * 3);
    drawShipSprite(ctx, W / 2, shipY, -Math.PI / 2, true, 3, t);
    // Towed salvage pods behind Nova.
    for (let i = 0; i < 3; i++) {
      const px = W / 2 - 16 + i * 16;
      const py = shipY + 32 + Math.round(Math.sin(t * 2.4 + i) * 1);
      r(ctx, px - 3, py - 3, 6, 6, "#146b5b");
      r(ctx, px - 2, py - 2, 4, 4, "#7dffb3");
    }

    txt(ctx, "THE OBSIDIAN SOVEREIGN IS SCRAP.", W / 2, 122, "#ffffff", 10, "center");
    txt(ctx, "MAGPIE PRIME OPENS THE LANES FOR FREE CREWS", W / 2, 137, "#d6e8ff", 9, "center");
    txt(ctx, "AS NOVA HAULS THE LAST SALVAGE HOME.", W / 2, 150, "#d6e8ff", 9, "center");

    const rank = hull >= MAX_HULL ? "GOLD WRENCH" : hull === 2 ? "SILVER TETHER" : "BRONZE HAUL";
    r(ctx, 36, 170, 248, 38, "#0a1628");
    r(ctx, 36, 170, 248, 1, "#2c5a8a");
    r(ctx, 36, 207, 248, 1, "#2c5a8a");
    txt(ctx, `FINAL SCORE ${String(score).padStart(6, "0")}`, W / 2, 176, "#ffe66d", 12, "center");
    txt(ctx, `TIME ${formatTime(elapsed)}  HULL ${hull}/${MAX_HULL}  RANK ${rank}`, W / 2, 194, "#7dffb3", 8, "center");
    const next = nextCycle(cycle);
    txt(ctx, `CYCLE ${cycle} CLEAR // NEXT: CYCLE ${next} // TWELVE STAGES CLEARED`, W / 2, 218, "#59e6ff", 8, "center");
    txt(ctx, "DRIFT SECTOR", W / 2, 232, "#4f7aa3", 7, "center");
  }

  function renderOver(ctx) {
    r(ctx, 0, 0, W, H, "rgba(8,2,6,0.28)");
    const bx = 34;
    const by = 74;
    const bw = W - 68;
    const bh = 94;
    r(ctx, bx, by, bw, bh, "#10060b");
    r(ctx, bx, by, bw, 2, pal.danger);
    r(ctx, bx, by + bh - 2, bw, 2, pal.danger);
    r(ctx, bx, by + 2, 2, bh - 4, pal.hudHull);
    r(ctx, bx + bw - 2, by + 2, 2, bh - 4, pal.hudHull);
    txt(ctx, "HULL BREACHED", W / 2, by + 12, "#ff8b6b", 18, "center");
    const place = `NOVA ADRIFT // ${WORLD_NAMES[worldOfLevel(config)] || "KUIPER"}`;
    txt(ctx, place, W / 2, by + 37, "#ffd166", 9, "center");
    const cause = death && death.cause ? `CAUSE: ${death.cause}` : "HULL BREACHED";
    txt(ctx, cause, W / 2, by + 52, "#d6e8ff", 8, "center");
    const cyclePart = cycle > 1 ? `  CYCLE ${cycle}` : "";
    txt(
      ctx,
      `SCORE ${String(score).padStart(6, "0")}  W${config.world}-${config.stage}${cyclePart}`,
      W / 2,
      by + 68,
      "#ffffff",
      9,
      "center",
    );
    txt(ctx, "PRESS A / START TO RETRY", W / 2, by + bh + 10, "#7de8ff", 9, "center");
  }

  function render(ctx, alpha) {
    void alpha;
    if (!ctx) return;
    if (state === "title") {
      renderTitle(ctx);
      return;
    }
    if (state === "won") {
      renderEnding(ctx);
      return;
    }
    if (state === "over") {
      renderField(ctx);
      renderOver(ctx);
      return;
    }
    if (death && (phase === "hit" || phase === "dying")) {
      const elapsedBeat = clamp(death.total - death.timer, 0, 0.42);
      if (elapsedBeat < 0.42) {
        const amp = Math.max(0, 1 - elapsedBeat / 0.42) * 4;
        const dx = Math.round(Math.sin(elapsedBeat * 95) * amp);
        const dy = Math.round(Math.cos(elapsedBeat * 73) * amp);
        ctx.save();
        ctx.translate(dx, dy);
        renderField(ctx);
        ctx.restore();
        return;
      }
    }
    renderField(ctx);
  }

  function getCheckpoint() {
    if (state === "title") {
      return restoredCheckpoint ? { ...restoredCheckpoint } : null;
    }
    if (state === "won" || phase === "campaignclear") {
      return pendingNextCheckpoint ? { ...pendingNextCheckpoint } : null;
    }
    return stageCheckpoint ? { ...stageCheckpoint } : null;
  }

  function getState() {
    const isTitle = state === "title";
    const worldN = worldOfLevel(config);
    const stageN = stageOfLevel(config);
    let label = "";
    if (!isTitle) {
      if (phase === "hit") label = "HULL BREACHED";
      else if (phase === "dying") label = "NOVA ADRIFT";
      else if (phase === "clear") label = "STAGE CLEAR";
      else if (phase === "worldclear") label = `WORLD ${worldN} CLEAR`;
      else if (phase === "campaignclear") label = `CYCLE ${cycle} CLEAR`;
      else label = `W${worldN}-${stageN} ${config.name}`;
    }
    const tierKey = tierKeyForCycle(cycle);
    return {
      state,
      score,
      level: isTitle && !restoredCheckpoint ? 1 : levelIndex + 1,
      levels: LEVELS.length,
      world: worldN,
      stage: stageN,
      cycle,
      tier: tierKey,
      tierKey,
      tierLabel: tierLabelForCycle(cycle),
      worldName: WORLD_NAMES[worldN] || WORLD_NAMES[1],
      stageName: config.name,
      lives: isTitle ? MAX_HULL : hull,
      time: isTitle ? 0 : Math.round(elapsed * 10) / 10,
      label,
      message: isTitle ? "" : message,
      phase,
      tetherReady: worldN >= 2 && tetherCooldown <= 0,
      dashReady: worldN >= 3 && dashCooldown <= 0,
      checkpointAvailable: Boolean(
        state === "title"
          ? restoredCheckpoint
          : state === "won" || phase === "campaignclear"
            ? pendingNextCheckpoint
            : stageCheckpoint,
      ),
    };
  }

  reset(seed, { checkpoint, progress });

  return {
    reset(seedValue = 1, options = {}) {
      reset(seedValue, options);
    },
    startRun() {
      startRun();
    },
    update(input, dt) {
      if (state === "title") {
        updateTitle(input, dt);
        return;
      }
      if (state === "won" || state === "over") return;
      updatePlaying(input, dt);
    },
    render,
    getState,
    getCheckpoint,
  };
}
