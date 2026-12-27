// LDL-009 Star Swarm — Stingwing Squadron vs the Hive
// Wave 3 campaign slice: World 1 HIVE FRONTIER (Outer Drift, Hive Belt,
// Queen's Nest) and World 2 CRYO COMB (Frost Drift, Shard Gallery, Glass Queen).
// Wave 4 campaign: World 3 CINDER FOUNDRY (Slag Gate, Iron Hatchery, Molten
// Throne) and World 4 OBSIDIAN HIVE (Eclipse Gate, Echo Nest, The First Hive).
// Wave 3.1: Cycle progression (1-99) scales enemy HP/pressure and bonuses/score.
// Controls: D-pad move, A fire, B Sting Burst/Temper/Nova (Worlds 2-4 mastery).
// START/Home are handled by the shell.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import {
  TIERS,
  ASCEND_TIER,
  ascendStartCycle,
  cycleTuning,
  emptyProgress,
  isTierUnlocked,
  mixCycleSeed,
  nextCycle,
  normalizeCycle,
  normalizeProgress,
  standardTierCycle,
  tierForKey,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const UP = BUTTON_BITS.UP;
const DOWN = BUTTON_BITS.DOWN;
const LEFT = BUTTON_BITS.LEFT;
const RIGHT = BUTTON_BITS.RIGHT;
const A = BUTTON_BITS.A;
const B = BUTTON_BITS.B;
const X = BUTTON_BITS.X;
const Y = BUTTON_BITS.Y;

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const TAU = Math.PI * 2;

const PLAYER_MIN_X = 14;
const PLAYER_MAX_X = W - 14;
const PLAYER_MIN_Y = 172;
const PLAYER_MAX_Y = 226;
const PLAYER_SPEED_X = 126;
const PLAYER_SPEED_Y = 86;
const FIRE_COOLDOWN = 0.15;
const RAPID_COOLDOWN = 0.065;
const BULLET_SPEED = 270;
const START_LIVES = 3;
const INVULN_TIME = 1.6;
const COL_SPACING = 26;
const ROW_SPACING = 22;
const COLS = 8;
const FORMATION_BASE_Y = 34;
const LINE_LIMIT_Y = 162;
const NUM_LEVELS = 12;
const NUM_WORLDS = 4;
const WORLD_LAST_STAGE = 3;
const WORLD1_LAST_INDEX = 2;
const BOSS_HIT_X = 30;
const BOSS_HIT_Y = 22;
const BOSS_HP = 340;
const MAX_SCORE = 99999999;
const STING_COOLDOWN = 3.0;
const STING_RADIUS = 46;
const STING_DAMAGE = 2;
const STING_VISUAL = 0.35;
const DEFAULT_INTRO_TIME = 2.4;
const WORLD1_CLEAR_TIME = 3.2;
const STAGE_CLEAR_TIME = 2.4;
const CAMPAIGN_CLEAR_TIME = 3.8;
const CLEAR_SKIP_DELAY = 0.4;
const CAMPAIGN_SKIP_DELAY = 0.8;
const LIFE_LOST_TIME = 0.85;
const DEFEAT_BEAT_TIME = 1.7;
const HIT_STOP_TIME = 0.18;
const SHAKE_TIME = 0.3;
const SPITTER_KINDS = new Set(["beetle", "shield", "weaver", "cinder", "obsidian"]);

const WORLD1_CLEAR_TEXT =
  "The Queen's Nest falls silent. The Hive scatters into starlight, " +
  "the Outer Drift breathes free, and Stingwing Squadron turns for home. " +
  "But beneath the comet tail, a colder brood stirs in the Cryo Comb.";

const WORLD2_CLEAR_TEXT =
  "The Cryo Matriarch shatters and the glass hive falls dark. Stingwing " +
  "Squadron claims the Cryo Crown; the frozen Comb warms with new starlight. " +
  "Yet the deeper signal grows louder below — a Cinder Foundry is forging " +
  "the Hive's last armies in ember heat.";

const WORLD3_CLEAR_TEXT =
  "The Cinder Empress cools into black glass and the Molten Throne falls silent. " +
  "Her forge-armies scatter, yet her last heat pulses toward the Obsidian Hive — " +
  "the First Hive, source of the signal, where the Overmind waits.";

const ENDING_TEXT =
  "The Overmind falls and the First Hive goes dark. The deeper signal was " +
  "its call, now silenced across every sector. Stingwing Squadron rides home, " +
  "all three sectors free. In the quiet dark a new brood stirs: the next " +
  "cycle calls.";

const WORLD_CLEAR_DEFS = {
  1: {
    title: "HIVE SILENCED",
    subtitle: "WORLD 1 CLEAR — HIVE FRONTIER",
    text: WORLD1_CLEAR_TEXT,
    next: "NEXT: WORLD 2 — CRYO COMB",
    prompt: "A / B SKIP — DEPLOY TO W2-1 CRYO COMB",
    waiting: "STINGWING REGROUPING FOR CRYO COMB...",
    subtitleColor: "#b6ff8f",
    lastLineColor: "#bff4ff",
    nextColor: "#8ff2ff",
  },
  2: {
    title: "CRYO CROWN CLAIMED",
    subtitle: "WORLD 2 CLEAR — CRYO COMB",
    text: WORLD2_CLEAR_TEXT,
    next: "NEXT: WORLD 3 — CINDER FOUNDRY",
    prompt: "A / B SKIP — DEPLOY TO W3-1 SLAG GATE",
    waiting: "STINGWING REGROUPING FOR CINDER FOUNDRY...",
    subtitleColor: "#8ff2ff",
    lastLineColor: "#ffd9a8",
    nextColor: "#ffab4d",
  },
  3: {
    title: "FORGE EXTINGUISHED",
    subtitle: "WORLD 3 CLEAR — CINDER FOUNDRY",
    text: WORLD3_CLEAR_TEXT,
    next: "NEXT: WORLD 4 — OBSIDIAN HIVE",
    prompt: "A / B SKIP — DEPLOY TO W4-1 ECLIPSE GATE",
    waiting: "STINGWING REGROUPING FOR OBSIDIAN HIVE...",
    subtitleColor: "#ffab4d",
    lastLineColor: "#c9a4ff",
    nextColor: "#c9a4ff",
  },
};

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

const ENEMY_DEFS = {
  hornet: {
    hp: 2, score: 120, hitX: 9, hitY: 8, diveDurMul: 0.96,
    body: "#b47cff", dark: "#5a2f99", light: "#ecd8ff",
  },
  beetle: {
    hp: 3, score: 90, hitX: 10, hitY: 8, diveDurMul: 1.04, armor: true,
    body: "#ffab4d", dark: "#8a4518", light: "#ffe3b3",
  },
  moth: {
    hp: 2, score: 70, hitX: 10, hitY: 8, diveDurMul: 1.0,
    body: "#5fe0b5", dark: "#1a7360", light: "#d4fff1",
  },
  shield: {
    hp: 4, score: 170, hitX: 10, hitY: 8, diveDurMul: 1.12, shielded: true, armor: true,
    body: "#7fd0ff", dark: "#245a9a", light: "#e6f7ff",
  },
  scout: {
    hp: 2, score: 80, hitX: 7, hitY: 7,
    body: "#67f0d0", dark: "#0f625c", light: "#dcfff8",
  },
  darter: {
    hp: 2, score: 150, hitX: 9, hitY: 8,
    body: "#ff6f7d", dark: "#7a1f3a", light: "#ffe0e4",
  },
  shooter: {
    hp: 3, score: 220, hitX: 11, hitY: 8,
    body: "#f6d65a", dark: "#7c5a12", light: "#fff6c9",
  },
  escort: {
    hp: 2, score: 140, hitX: 8, hitY: 7,
    body: "#ff8fe0", dark: "#6e1d64", light: "#ffe2f8",
  },
  shard: {
    hp: 2, score: 130, hitX: 9, hitY: 9, diveDurMul: 0.9,
    body: "#8fefff", dark: "#1f6d99", light: "#e8fdff",
  },
  weaver: {
    hp: 3, score: 210, hitX: 11, hitY: 9, diveDurMul: 1.08, armor: true,
    body: "#b9a4ff", dark: "#45348c", light: "#f0ecff",
  },
  ember: {
    hp: 2, score: 160, hitX: 9, hitY: 8, diveDurMul: 0.9,
    body: "#ff8a4a", dark: "#7a2410", light: "#ffe0c0",
  },
  cinder: {
    hp: 3, score: 200, hitX: 11, hitY: 8,
    body: "#ffcf5c", dark: "#7a4a12", light: "#fff3c4",
  },
  obsidian: {
    hp: 4, score: 230, hitX: 11, hitY: 9, diveDurMul: 1.05, shielded: true, armor: true,
    body: "#8f7ad8", dark: "#2c2050", light: "#e6dcff",
  },
};

const POWERUPS = {
  twin: { label: "T", name: "TWIN FIRE", color: "#7fe8ff", dark: "#1a5c7a", glow: "#3fa8d8", duration: 12 },
  rapid: { label: "R", name: "RAPID FIRE", color: "#ffcf5c", dark: "#7a4a12", glow: "#d8902a", duration: 10 },
  wingman: { label: "W", name: "WINGMAN", color: "#9dff8a", dark: "#226030", glow: "#4eb85a", duration: 15 },
  shield: { label: "S", name: "SHIELD", color: "#8fc0ff", dark: "#24447e", glow: "#4f80d8", duration: 10 },
  double: { label: "x2", name: "SCORE x2", color: "#ffe27a", dark: "#7a6018", glow: "#d8b03a", duration: 10 },
  slow: { label: "SL", name: "SLOW FIELD", color: "#d39bff", dark: "#542878", glow: "#9a5ad8", duration: 5 },
};

const POWER_POOLS = [
  ["twin", "shield", "double", "rapid"],
  ["twin", "rapid", "wingman", "shield", "double", "slow"],
  ["wingman", "twin", "rapid", "shield", "double", "slow"],
  ["twin", "rapid", "wingman", "shield", "double", "slow"],
  ["twin", "rapid", "wingman", "shield", "double", "slow"],
  ["twin", "rapid", "wingman", "shield", "double", "slow"],
];

const CRYO_THEME = {
  bg: "#04101c",
  bands: [[26, 24, "#0a2030"], [92, 26, "#0c2a3c"], [154, 34, "#0a1e2c"], [204, 36, "#081826"]],
  starColors: ["#b8f6ff", "#ffffff", "#8fd8ff", "#c9b8ff"],
  starCount: 58, starSpeed: 1.15,
  accent: "#8ff2ff", gold: "#ffe27a",
  hud: "#061420", hudLine: "#1e5a70",
  planet: "#0d2a44", planetInner: "#1a4a68", planetEdge: "#8ff2ff",
  guide: "#123040", guideDash: "#1d4a60",
  panel: "rgba(6,14,26,0.86)",
};

const EMBER_THEME = {
  bg: "#120806",
  bands: [[28, 24, "#2a0f0a"], [94, 26, "#34130c"], [154, 34, "#260d09"], [204, 36, "#1a0907"]],
  starColors: ["#ffb066", "#ffe27a", "#ff7a4a", "#ffd9a8"],
  starCount: 52, starSpeed: 1.2,
  accent: "#ffab4d", gold: "#ffe27a",
  hud: "#180b08", hudLine: "#6b3820",
  planet: "#4a1a10", planetInner: "#8a3a1c", planetEdge: "#ffab4d",
  guide: "#3a1810", guideDash: "#5a2a1a",
  panel: "rgba(24,10,8,0.86)",
};

const OBSIDIAN_THEME = {
  bg: "#08060f",
  bands: [[26, 26, "#16102e"], [92, 28, "#1c1440"], [152, 36, "#120e2c"], [206, 34, "#0c0a1c"]],
  starColors: ["#d39bff", "#8ff2ff", "#ffffff", "#ffe27a"],
  starCount: 60, starSpeed: 0.95,
  accent: "#c9a4ff", gold: "#ffe27a",
  hud: "#0c0818", hudLine: "#3d2a70",
  planet: "#2a1a5a", planetInner: "#48308a", planetEdge: "#c9a4ff",
  guide: "#201840", guideDash: "#382a68",
  panel: "rgba(10,8,22,0.88)",
};

const LEVEL_DEFS = [
  {
    id: "outer-drift",
    world: 1,
    stage: 1,
    worldName: "HIVE FRONTIER",
    name: "OUTER DRIFT",
    tagline: "Scout the rim. Break the first swarm.",
    introLine: "The Hive's scout brood sweeps the Outer Drift.",
    clearLine: "Outer Drift secured. The Hive Beacon points inward.",
    theme: {
      bg: "#050812",
      bands: [[52, 26, "#0a0f24"], [128, 20, "#0a1228"], [190, 50, "#080d1c"]],
      starColors: ["#8fd8ff", "#ffe7b0", "#c9d4ee"],
      starCount: 56, starSpeed: 1,
      accent: "#9fe1ff", gold: "#ffe27a",
      hud: "#080e1e", hudLine: "#2a4370",
      planet: "#0d1936", planetInner: "#172a55", planetEdge: "#294477",
      guide: "#12203a", guideDash: "#1b3154",
      panel: "rgba(6,10,24,0.84)",
    },
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["hornet", "beetle", "moth"], baseY: 34 },
        speed: 0.82, amp: 34, descentRate: 0.72,
        maxDivers: 1, diveMin: 2.0, diveMax: 0.5, diveDur: 2.1,
        free: [{ kind: "scout", count: 1, delay: 3.2, gap: 1.0 }],
        formationFire: 4.6,
        dropChance: 0.16,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["hornet", "beetle", "moth"], baseY: 34 },
        speed: 0.9, amp: 36, descentRate: 0.78,
        maxDivers: 2, diveMin: 1.65, diveMax: 0.45, diveDur: 2.05,
        free: [
          { kind: "scout", count: 2, delay: 2.2, gap: 0.85 },
          { kind: "shooter", count: 1, delay: 4.6, gap: 1.0 },
        ],
        formationFire: 4.2,
        dropChance: 0.18,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["beetle", "moth", "hornet"], baseY: 36 },
        speed: 0.98, amp: 38, descentRate: 0.84,
        maxDivers: 2, diveMin: 1.4, diveMax: 0.4, diveDur: 1.95,
        free: [
          { kind: "scout", count: 2, delay: 2.0, gap: 0.8 },
          { kind: "darter", count: 2, delay: 3.0, gap: 1.2 },
          { kind: "shooter", count: 1, delay: 5.2, gap: 1.0 },
        ],
        formationFire: 3.9,
        dropChance: 0.2,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["hornet", "beetle", "moth", "beetle"], baseY: 32 },
        speed: 1.05, amp: 40, descentRate: 0.9,
        maxDivers: 3, diveMin: 1.2, diveMax: 0.4, diveDur: 1.85,
        free: [
          { kind: "scout", count: 2, delay: 1.8, gap: 0.75 },
          { kind: "darter", count: 2, delay: 2.6, gap: 1.1 },
          { kind: "shooter", count: 2, delay: 4.4, gap: 1.6 },
        ],
        formationFire: 3.6,
        dropChance: 0.22,
      },
    ],
  },
  {
    id: "hive-belt",
    world: 1,
    stage: 2,
    worldName: "HIVE FRONTIER",
    name: "HIVE BELT",
    tagline: "Shields up. Cut through the amber swarm.",
    introLine: "Shielded broods, hover-wasps and dive-bombers guard the Belt.",
    clearLine: "Hive Belt broken. The Queen's Nest lies ahead.",
    theme: {
      bg: "#100812",
      bands: [[28, 24, "#21101a"], [96, 26, "#1d1220"], [158, 34, "#160e18"], [204, 36, "#1d1012"]],
      starColors: ["#ffd08a", "#ff9e7a", "#ffe9c9", "#c78bff"],
      starCount: 52, starSpeed: 1.35,
      accent: "#ffb86b", gold: "#ffe27a",
      hud: "#180b12", hudLine: "#6b3241",
      planet: "#5a2318", planetInner: "#8f3a1e", planetEdge: "#ff9c5a",
      guide: "#2a1520", guideDash: "#4a2634",
      panel: "rgba(24,10,16,0.86)",
    },
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["shield", "beetle", "moth"], baseY: 32 },
        speed: 0.95, amp: 38, descentRate: 0.72,
        maxDivers: 2, diveMin: 1.5, diveMax: 0.45, diveDur: 1.9,
        free: [
          { kind: "shooter", count: 1, delay: 2.8, gap: 1.5 },
          { kind: "darter", count: 2, delay: 1.6, gap: 1.2 },
          { kind: "scout", count: 1, delay: 4.4, gap: 0.8 },
        ],
        formationFire: 4.0,
        dropChance: 0.22,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["shield", "hornet", "beetle"], baseY: 34 },
        speed: 1.05, amp: 40, descentRate: 0.78,
        maxDivers: 3, diveMin: 1.25, diveMax: 0.4, diveDur: 1.8,
        free: [
          { kind: "shooter", count: 1, delay: 2.2, gap: 1.4 },
          { kind: "darter", count: 2, delay: 1.2, gap: 1.1 },
          { kind: "scout", count: 2, delay: 3.2, gap: 0.55 },
        ],
        formationFire: 3.7,
        dropChance: 0.25,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["shield", "beetle", "hornet", "moth"], baseY: 32 },
        speed: 1.15, amp: 42, descentRate: 0.84,
        maxDivers: 3, diveMin: 1.05, diveMax: 0.35, diveDur: 1.7,
        free: [
          { kind: "shooter", count: 2, delay: 1.8, gap: 2.0 },
          { kind: "darter", count: 3, delay: 1.0, gap: 0.95 },
          { kind: "scout", count: 2, delay: 2.8, gap: 0.5 },
        ],
        formationFire: 3.4,
        dropChance: 0.28,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["shield", "beetle", "shield", "hornet"], baseY: 30 },
        speed: 1.22, amp: 44, descentRate: 0.9,
        maxDivers: 3, diveMin: 0.9, diveMax: 0.35, diveDur: 1.6,
        free: [
          { kind: "shooter", count: 2, delay: 1.4, gap: 1.8 },
          { kind: "darter", count: 3, delay: 0.8, gap: 0.9 },
          { kind: "scout", count: 2, delay: 2.4, gap: 0.5 },
        ],
        formationFire: 3.2,
        dropChance: 0.3,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["shield", "shield", "beetle", "hornet"], baseY: 30 },
        speed: 1.28, amp: 46, descentRate: 0.94,
        maxDivers: 3, diveMin: 0.8, diveMax: 0.3, diveDur: 1.55,
        free: [
          { kind: "shooter", count: 3, delay: 1.2, gap: 1.6 },
          { kind: "darter", count: 3, delay: 0.7, gap: 0.85 },
          { kind: "scout", count: 2, delay: 2.2, gap: 0.45 },
        ],
        formationFire: 3.0,
        dropChance: 0.32,
      },
    ],
  },
  {
    id: "queens-nest",
    world: 1,
    stage: 3,
    worldName: "HIVE FRONTIER",
    name: "QUEEN'S NEST",
    tagline: "Silence the Hive Mother and her brood.",
    introLine: "The Queen wakes inside her glowing brood sacs.",
    clearLine: "The Queen falls. The swarm scatters into starlight.",
    bossName: "QUEEN HIVE",
    bossHp: BOSS_HP,
    bossVariant: "hive",
    theme: {
      bg: "#080616",
      bands: [[24, 26, "#160a2a"], [88, 28, "#12102e"], [150, 36, "#101828"], [210, 30, "#0c141c"]],
      starColors: ["#b9ff9e", "#d9a0ff", "#7fe8c8", "#ffe6a8"],
      starCount: 64, starSpeed: 0.75,
      accent: "#b6ff8f", gold: "#ffe27a",
      hud: "#0d0a1c", hudLine: "#3d5a35",
      planet: "#123022", planetInner: "#2f6a43", planetEdge: "#84e07a",
      guide: "#1d2a22", guideDash: "#2f4634",
      panel: "rgba(8,10,22,0.88)",
    },
    waves: [
      { boss: true, dropChance: 0.22 },
    ],
  },
  {
    id: "frost-drift",
    world: 2,
    stage: 1,
    worldName: "CRYO COMB",
    name: "FROST DRIFT",
    tagline: "Learn the Sting Burst in the comet's shadow.",
    introLine: "Crystal wasps pour from the frozen comet tail.",
    clearLine: "Frost Drift swept. The glass gallery opens ahead.",
    verbHint: "NEW: B STING BURST — SHATTER SHOTS & SWARM",
    introTime: 3.0,
    theme: CRYO_THEME,
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["shard", "weaver", "shard"], baseY: 34 },
        speed: 0.85, amp: 34, descentRate: 0.72,
        maxDivers: 2, diveMin: 1.6, diveMax: 0.45, diveDur: 2.0,
        free: [
          { kind: "weaver", count: 1, delay: 2.6, gap: 1.0 },
          { kind: "shard", count: 2, delay: 4.0, gap: 0.8 },
        ],
        formationFire: 4.2,
        dropChance: 0.22,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["shard", "weaver", "shard"], baseY: 34 },
        speed: 0.93, amp: 36, descentRate: 0.78,
        maxDivers: 2, diveMin: 1.4, diveMax: 0.4, diveDur: 1.9,
        free: [
          { kind: "weaver", count: 2, delay: 2.2, gap: 1.8 },
          { kind: "shard", count: 2, delay: 3.2, gap: 0.75 },
        ],
        formationFire: 3.9,
        dropChance: 0.24,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["shard", "weaver", "shield", "shard"], baseY: 32 },
        speed: 1.0, amp: 38, descentRate: 0.84,
        maxDivers: 3, diveMin: 1.2, diveMax: 0.4, diveDur: 1.85,
        free: [
          { kind: "weaver", count: 2, delay: 1.9, gap: 1.6 },
          { kind: "shard", count: 2, delay: 2.8, gap: 0.7 },
        ],
        formationFire: 3.7,
        dropChance: 0.26,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["weaver", "shield", "shard", "weaver"], baseY: 30 },
        speed: 1.06, amp: 40, descentRate: 0.9,
        maxDivers: 3, diveMin: 1.05, diveMax: 0.35, diveDur: 1.75,
        free: [
          { kind: "weaver", count: 2, delay: 1.6, gap: 1.5 },
          { kind: "shard", count: 3, delay: 2.4, gap: 0.65 },
        ],
        formationFire: 3.5,
        dropChance: 0.28,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["weaver", "shield", "weaver", "shard"], baseY: 30 },
        speed: 1.12, amp: 42, descentRate: 0.94,
        maxDivers: 3, diveMin: 0.95, diveMax: 0.3, diveDur: 1.7,
        free: [
          { kind: "weaver", count: 3, delay: 1.3, gap: 1.4 },
          { kind: "shard", count: 3, delay: 2.2, gap: 0.6 },
        ],
        formationFire: 3.3,
        dropChance: 0.3,
      },
    ],
  },
  {
    id: "shard-gallery",
    world: 2,
    stage: 2,
    worldName: "CRYO COMB",
    name: "SHARD GALLERY",
    tagline: "Break the Rime Wing and free the gallery.",
    introLine: "A rival crystal wasp hunts the frozen halls.",
    clearLine: "Rime Wing withdraws. The glass throne lies ahead.",
    rival: { name: "RIME WING", hp: 130 },
    theme: {
      ...CRYO_THEME,
      bg: "#060b1a",
      bands: [[24, 26, "#101a36"], [88, 28, "#131c3e"], [150, 34, "#0e1830"], [204, 38, "#0a1226"]],
      starColors: ["#b8f6ff", "#d9c9ff", "#ffffff", "#8fd8ff"],
      accent: "#a8c8ff", planet: "#15224a", planetInner: "#263870", planetEdge: "#a8c8ff",
      hud: "#080d20", hudLine: "#2a4670", guide: "#141c38", guideDash: "#263458",
      panel: "rgba(7,10,26,0.88)",
    },
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["shard", "shield", "weaver"], baseY: 32 },
        speed: 0.92, amp: 36, descentRate: 0.72,
        maxDivers: 2, diveMin: 1.45, diveMax: 0.4, diveDur: 1.95,
        free: [
          { kind: "weaver", count: 1, delay: 2.2, gap: 1.0 },
          { kind: "shard", count: 2, delay: 3.2, gap: 0.8 },
        ],
        formationFire: 3.9,
        dropChance: 0.24,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["shard", "weaver", "shield", "shard"], baseY: 32 },
        speed: 1.0, amp: 38, descentRate: 0.78,
        maxDivers: 3, diveMin: 1.25, diveMax: 0.4, diveDur: 1.85,
        free: [
          { kind: "weaver", count: 2, delay: 1.8, gap: 1.7 },
          { kind: "shard", count: 3, delay: 2.8, gap: 0.7 },
        ],
        formationFire: 3.7,
        dropChance: 0.27,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["shield", "shard", "weaver", "shield"], baseY: 30 },
        speed: 1.08, amp: 40, descentRate: 0.84,
        maxDivers: 3, diveMin: 1.05, diveMax: 0.35, diveDur: 1.75,
        free: [
          { kind: "weaver", count: 2, delay: 1.5, gap: 1.6 },
          { kind: "shard", count: 3, delay: 2.4, gap: 0.65 },
        ],
        formationFire: 3.5,
        dropChance: 0.3,
      },
      { rival: true, dropChance: 0.32 },
    ],
  },
  {
    id: "glass-queen",
    world: 2,
    stage: 3,
    worldName: "CRYO COMB",
    name: "GLASS QUEEN",
    tagline: "Shatter the Cryo Matriarch and claim the Crown.",
    introLine: "The Cryo Matriarch wakes inside her glass brood.",
    clearLine: "The Cryo Matriarch shatters. The Comb falls silent.",
    bossName: "CRYO MATRIARCH",
    bossHp: 380,
    bossVariant: "cryo",
    theme: {
      ...CRYO_THEME,
      bg: "#08061a",
      bands: [[24, 26, "#161038"], [88, 28, "#14143c"], [150, 36, "#101a34"], [210, 30, "#0b1426"]],
      starColors: ["#c9b8ff", "#8ff2ff", "#ffffff", "#ffe27a"],
      accent: "#c9b8ff", planet: "#1a2458", planetInner: "#344684", planetEdge: "#c9b8ff",
      hud: "#0a0820", hudLine: "#3a4c78", guide: "#1b2244", guideDash: "#2c3860",
      panel: "rgba(9,7,26,0.88)",
    },
    waves: [
      { boss: true, dropChance: 0.28 },
    ],
  },
  {
    id: "slag-gate",
    world: 3,
    stage: 1,
    worldName: "CINDER FOUNDRY",
    name: "SLAG GATE",
    tagline: "Cut through the ember brood. Test the tempered Sting.",
    introLine: "Molten wasps pour from the Foundry's slag gates.",
    clearLine: "Slag Gate cools. The Iron Hatchery beats ahead.",
    verbHint: "NEW: B STING TEMPER — MELTS ARMOR & HEAVY SHIELDS",
    verbPromptTitle: "NEW: B STING TEMPER",
    verbPromptSub: "MELTS ARMOR & SHIELDS - A ALONE STILL CLEARS",
    introTime: 3.0,
    theme: EMBER_THEME,
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["ember", "cinder", "ember"], baseY: 34 },
        speed: 0.88, amp: 34, descentRate: 0.74,
        maxDivers: 2, diveMin: 1.6, diveMax: 0.45, diveDur: 2.0,
        free: [
          { kind: "cinder", count: 1, delay: 2.8, gap: 1.6 },
          { kind: "ember", count: 2, delay: 1.8, gap: 0.9 },
        ],
        formationFire: 4.0,
        dropChance: 0.22,
      },
      {
        formation: { rows: 3, partialTop: false, kinds: ["ember", "obsidian", "cinder"], baseY: 34 },
        speed: 0.96, amp: 36, descentRate: 0.8,
        maxDivers: 2, diveMin: 1.4, diveMax: 0.4, diveDur: 1.9,
        free: [
          { kind: "cinder", count: 2, delay: 2.2, gap: 1.5 },
          { kind: "ember", count: 2, delay: 1.4, gap: 0.8 },
        ],
        formationFire: 3.8,
        dropChance: 0.24,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["obsidian", "ember", "cinder", "ember"], baseY: 32 },
        speed: 1.02, amp: 38, descentRate: 0.86,
        maxDivers: 3, diveMin: 1.2, diveMax: 0.4, diveDur: 1.85,
        free: [
          { kind: "cinder", count: 2, delay: 1.9, gap: 1.5 },
          { kind: "ember", count: 3, delay: 1.2, gap: 0.75 },
        ],
        formationFire: 3.6,
        dropChance: 0.26,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["obsidian", "cinder", "obsidian", "ember"], baseY: 30 },
        speed: 1.08, amp: 40, descentRate: 0.9,
        maxDivers: 3, diveMin: 1.05, diveMax: 0.35, diveDur: 1.75,
        free: [
          { kind: "cinder", count: 3, delay: 1.5, gap: 1.4 },
          { kind: "ember", count: 3, delay: 1.0, gap: 0.7 },
        ],
        formationFire: 3.4,
        dropChance: 0.28,
      },
    ],
  },
  {
    id: "iron-hatchery",
    world: 3,
    stage: 2,
    worldName: "CINDER FOUNDRY",
    name: "IRON HATCHERY",
    tagline: "Break the Cinder Warden's forge-guard.",
    introLine: "The Cinder Warden guards rows of molten brood sacs.",
    clearLine: "The Cinder Warden cools. Only the Molten Throne remains.",
    rival: { name: "CINDER WARDEN", hp: 150, variant: "ember" },
    theme: {
      ...EMBER_THEME,
      bg: "#100706",
      bands: [[24, 26, "#241010"], [88, 28, "#2c1414"], [150, 34, "#220e10"], [204, 38, "#170a0c"]],
      accent: "#ffcf5c",
      planet: "#3a1a22", planetInner: "#6a2c2a", planetEdge: "#ffcf5c",
      hud: "#140808", hudLine: "#5a3028",
      guide: "#2e1618", guideDash: "#4a2428",
      panel: "rgba(20,9,10,0.88)",
    },
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["obsidian", "ember", "cinder"], baseY: 32 },
        speed: 0.94, amp: 36, descentRate: 0.78,
        maxDivers: 2, diveMin: 1.45, diveMax: 0.4, diveDur: 1.9,
        free: [
          { kind: "cinder", count: 2, delay: 2.0, gap: 1.4 },
          { kind: "ember", count: 2, delay: 1.2, gap: 0.8 },
        ],
        formationFire: 3.8,
        dropChance: 0.24,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["obsidian", "cinder", "ember", "obsidian"], baseY: 32 },
        speed: 1.02, amp: 38, descentRate: 0.84,
        maxDivers: 3, diveMin: 1.25, diveMax: 0.4, diveDur: 1.8,
        free: [
          { kind: "cinder", count: 2, delay: 1.7, gap: 1.4 },
          { kind: "ember", count: 3, delay: 1.1, gap: 0.75 },
        ],
        formationFire: 3.6,
        dropChance: 0.27,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["obsidian", "obsidian", "cinder", "ember"], baseY: 30 },
        speed: 1.08, amp: 40, descentRate: 0.88,
        maxDivers: 3, diveMin: 1.1, diveMax: 0.35, diveDur: 1.72,
        free: [
          { kind: "cinder", count: 3, delay: 1.5, gap: 1.3 },
          { kind: "ember", count: 3, delay: 1.0, gap: 0.7 },
        ],
        formationFire: 3.4,
        dropChance: 0.29,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["obsidian", "cinder", "obsidian", "ember"], baseY: 30 },
        speed: 1.14, amp: 42, descentRate: 0.92,
        maxDivers: 3, diveMin: 0.95, diveMax: 0.32, diveDur: 1.65,
        free: [
          { kind: "cinder", count: 3, delay: 1.3, gap: 1.2 },
          { kind: "ember", count: 4, delay: 0.9, gap: 0.65 },
        ],
        formationFire: 3.2,
        dropChance: 0.3,
      },
      { rival: true, dropChance: 0.32 },
    ],
  },
  {
    id: "molten-throne",
    world: 3,
    stage: 3,
    worldName: "CINDER FOUNDRY",
    name: "MOLTEN THRONE",
    tagline: "Cool the Cinder Empress and break her forge.",
    introLine: "The Cinder Empress rises on a throne of white-hot slag.",
    clearLine: "The Cinder Empress cools into black glass.",
    bossName: "CINDER EMPRESS",
    bossHp: 400,
    bossVariant: "ember",
    theme: {
      ...EMBER_THEME,
      bg: "#1a0806",
      bands: [[24, 26, "#3a120a"], [88, 28, "#44160c"], [150, 36, "#32100a"], [208, 34, "#1e0a08"]],
      starColors: ["#ffe27a", "#ffab4d", "#ff6a3a", "#ffffff"],
      accent: "#ff8a4a",
      planet: "#6a2610", planetInner: "#b04a1c", planetEdge: "#ffe27a",
      hud: "#1c0a08", hudLine: "#7a4024",
      guide: "#401c12", guideDash: "#642e1c",
      panel: "rgba(26,10,8,0.88)",
    },
    waves: [
      { boss: true, dropChance: 0.28 },
    ],
  },
  {
    id: "eclipse-gate",
    world: 4,
    stage: 1,
    worldName: "OBSIDIAN HIVE",
    name: "ECLIPSE GATE",
    tagline: "Run the gauntlet at the Hive's first gate.",
    introLine: "Every brood the Hive ever spawned guards the Eclipse Gate.",
    clearLine: "Eclipse Gate shatters. The Echo Nest stirs behind it.",
    verbHint: "NEW: B STING NOVA — WIDER BURST, BREAKS ESCORTS",
    verbPromptTitle: "NEW: B STING NOVA",
    verbPromptSub: "WIDER BURST BREAKS ESCORTS - A ALONE STILL CLEARS",
    introTime: 3.0,
    theme: OBSIDIAN_THEME,
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["hornet", "ember", "shard"], baseY: 34 },
        speed: 0.92, amp: 36, descentRate: 0.76,
        maxDivers: 2, diveMin: 1.5, diveMax: 0.42, diveDur: 1.9,
        free: [
          { kind: "ember", count: 2, delay: 1.8, gap: 0.8 },
          { kind: "weaver", count: 1, delay: 3.0, gap: 1.0 },
        ],
        formationFire: 4.0,
        dropChance: 0.22,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["shield", "cinder", "obsidian", "shard"], baseY: 32 },
        speed: 0.98, amp: 38, descentRate: 0.8,
        maxDivers: 3, diveMin: 1.35, diveMax: 0.4, diveDur: 1.82,
        free: [
          { kind: "cinder", count: 2, delay: 1.8, gap: 1.4 },
          { kind: "ember", count: 2, delay: 1.2, gap: 0.8 },
        ],
        formationFire: 3.8,
        dropChance: 0.25,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["obsidian", "weaver", "ember", "shield"], baseY: 32 },
        speed: 1.04, amp: 40, descentRate: 0.84,
        maxDivers: 3, diveMin: 1.2, diveMax: 0.38, diveDur: 1.78,
        free: [
          { kind: "weaver", count: 2, delay: 1.8, gap: 1.5 },
          { kind: "ember", count: 3, delay: 1.1, gap: 0.75 },
        ],
        formationFire: 3.6,
        dropChance: 0.27,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["obsidian", "cinder", "obsidian", "weaver"], baseY: 30 },
        speed: 1.1, amp: 42, descentRate: 0.88,
        maxDivers: 3, diveMin: 1.05, diveMax: 0.35, diveDur: 1.7,
        free: [
          { kind: "cinder", count: 3, delay: 1.4, gap: 1.3 },
          { kind: "ember", count: 3, delay: 1.0, gap: 0.7 },
        ],
        formationFire: 3.4,
        dropChance: 0.29,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["obsidian", "obsidian", "cinder", "ember"], baseY: 30 },
        speed: 1.16, amp: 44, descentRate: 0.92,
        maxDivers: 3, diveMin: 0.92, diveMax: 0.32, diveDur: 1.62,
        free: [
          { kind: "cinder", count: 3, delay: 1.2, gap: 1.2 },
          { kind: "weaver", count: 2, delay: 2.2, gap: 1.4 },
          { kind: "ember", count: 3, delay: 0.9, gap: 0.65 },
        ],
        formationFire: 3.2,
        dropChance: 0.3,
      },
    ],
  },
  {
    id: "echo-nest",
    world: 4,
    stage: 2,
    worldName: "OBSIDIAN HIVE",
    name: "ECHO NEST",
    tagline: "Rematch: Rime Wing returns, rebuilt in obsidian.",
    introLine: "Rime Wing Prime rises from the Echo Nest, rebuilt to avenge its loss.",
    clearLine: "Rime Wing Prime falls for good. The First Hive opens.",
    rival: { name: "RIME WING PRIME", hp: 190, variant: "prime" },
    theme: {
      ...OBSIDIAN_THEME,
      bg: "#060a14",
      bands: [[24, 26, "#101a34"], [88, 28, "#1a1c44"], [152, 36, "#12122e"], [206, 36, "#0a0a1c"]],
      accent: "#a8c8ff",
      planet: "#1c2a5a", planetInner: "#33408a", planetEdge: "#a8c8ff",
      hud: "#080c18", hudLine: "#33406e",
      guide: "#181c3a", guideDash: "#2a3260",
      panel: "rgba(8,10,24,0.88)",
    },
    waves: [
      {
        formation: { rows: 3, partialTop: true, kinds: ["shard", "cinder", "weaver"], baseY: 32 },
        speed: 0.98, amp: 38, descentRate: 0.8,
        maxDivers: 2, diveMin: 1.4, diveMax: 0.4, diveDur: 1.85,
        free: [
          { kind: "weaver", count: 2, delay: 2.0, gap: 1.5 },
          { kind: "cinder", count: 2, delay: 2.8, gap: 1.3 },
        ],
        formationFire: 3.8,
        dropChance: 0.25,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["obsidian", "shard", "weaver", "cinder"], baseY: 32 },
        speed: 1.06, amp: 40, descentRate: 0.85,
        maxDivers: 3, diveMin: 1.22, diveMax: 0.38, diveDur: 1.78,
        free: [
          { kind: "cinder", count: 2, delay: 1.6, gap: 1.3 },
          { kind: "ember", count: 3, delay: 1.1, gap: 0.75 },
        ],
        formationFire: 3.6,
        dropChance: 0.27,
      },
      {
        formation: { rows: 4, partialTop: true, kinds: ["obsidian", "weaver", "shard", "obsidian"], baseY: 30 },
        speed: 1.12, amp: 42, descentRate: 0.88,
        maxDivers: 3, diveMin: 1.05, diveMax: 0.35, diveDur: 1.7,
        free: [
          { kind: "weaver", count: 2, delay: 1.5, gap: 1.4 },
          { kind: "cinder", count: 3, delay: 1.2, gap: 1.2 },
        ],
        formationFire: 3.4,
        dropChance: 0.29,
      },
      {
        formation: { rows: 4, partialTop: false, kinds: ["obsidian", "cinder", "obsidian", "weaver"], baseY: 30 },
        speed: 1.18, amp: 44, descentRate: 0.92,
        maxDivers: 3, diveMin: 0.92, diveMax: 0.32, diveDur: 1.62,
        free: [
          { kind: "cinder", count: 3, delay: 1.2, gap: 1.2 },
          { kind: "ember", count: 4, delay: 0.9, gap: 0.65 },
        ],
        formationFire: 3.2,
        dropChance: 0.31,
      },
      { rival: true, dropChance: 0.34 },
    ],
  },
  {
    id: "first-hive",
    world: 4,
    stage: 3,
    worldName: "OBSIDIAN HIVE",
    name: "THE FIRST HIVE",
    tagline: "Silence the Hive Overmind and end the swarm.",
    introLine: "At the heart of the Obsidian Hive, the Overmind awakens.",
    clearLine: "The Overmind falls silent. The Hive's chorus ends.",
    bossName: "HIVE OVERMIND",
    bossHp: 320,
    bossVariant: "overmind",
    theme: {
      ...OBSIDIAN_THEME,
      bg: "#0a0412",
      bands: [[22, 26, "#200a36"], [86, 28, "#2a1048"], [150, 38, "#1a0c38"], [210, 30, "#100820"]],
      starColors: ["#ff9cf0", "#c9a4ff", "#8ff2ff", "#ffe27a"],
      starCount: 66, starSpeed: 0.85,
      accent: "#d08cff",
      planet: "#3a1460", planetInner: "#662a9a", planetEdge: "#ff9cf0",
      hud: "#100820", hudLine: "#5a2a80",
      guide: "#2a1448", guideDash: "#45246e",
      panel: "rgba(12,6,22,0.9)",
    },
    waves: [
      { boss: true, dropChance: 0.3 },
    ],
  },
];

const BOSS_PALETTES = {
  hive: [
    { body: "#7a2f9c", dark: "#3a145a", light: "#e4b5ff", eye: "#ff6ad5", bar: "#c56bff", accent: "#ff6ad5" },
    { body: "#9a2478", dark: "#4a103c", light: "#ffb0dc", eye: "#ff6ad5", bar: "#ff6ad5", accent: "#ffcf5c" },
    { body: "#b81f55", dark: "#5a0f2a", light: "#ffb8b0", eye: "#ffef7a", bar: "#ff5a4a", accent: "#ffef7a" },
  ],
  cryo: [
    { body: "#2f7fa8", dark: "#12384f", light: "#bff4ff", eye: "#8ff2ff", bar: "#8ff2ff", accent: "#8ff2ff" },
    { body: "#4a6fc4", dark: "#1c3560", light: "#cfe4ff", eye: "#8ff2ff", bar: "#a8c8ff", accent: "#ffcf5c" },
    { body: "#7a58d8", dark: "#33246e", light: "#e3d4ff", eye: "#ffe27a", bar: "#c9b8ff", accent: "#c9b8ff" },
  ],
  ember: [
    { body: "#a8461f", dark: "#4a180a", light: "#ffd9a8", eye: "#ffe27a", bar: "#ffab4d", accent: "#ffab4d" },
    { body: "#c85a1a", dark: "#5a1e0a", light: "#ffe6c0", eye: "#fff07a", bar: "#ff8a4a", accent: "#ffcf5c" },
    { body: "#e86a1a", dark: "#6a240c", light: "#fff0d0", eye: "#ffffff", bar: "#ffe27a", accent: "#ff6a3a" },
  ],
  overmind: [
    { body: "#5a3ab0", dark: "#1e1248", light: "#d8c8ff", eye: "#8ff2ff", bar: "#c9a4ff", accent: "#8ff2ff" },
    { body: "#7a2fb0", dark: "#2c1250", light: "#ecd8ff", eye: "#ff9cf0", bar: "#d08cff", accent: "#ff9cf0" },
    { body: "#a8269c", dark: "#3c0e48", light: "#ffd8f8", eye: "#ffe27a", bar: "#ff8fe0", accent: "#ffe27a" },
    { body: "#d02860", dark: "#4a0c2a", light: "#ffe0e8", eye: "#ffffff", bar: "#ffffff", accent: "#ffffff" },
  ],
};

function bossPalette(variant, stage) {
  const list = BOSS_PALETTES[variant] || BOSS_PALETTES.hive;
  const idx = Math.max(0, Math.min(list.length - 1, (stage || 1) - 1));
  return list[idx];
}

const LOGO_GLYPHS = {
  S: ["11111", "10000", "11111", "00001", "11111"],
  T: ["11111", "00100", "00100", "00100", "00100"],
  A: ["01110", "10001", "11111", "10001", "10001"],
  R: ["11110", "10001", "11110", "10010", "10001"],
  W: ["10001", "10001", "10101", "10101", "01010"],
  M: ["10001", "11011", "10101", "10001", "10001"],
};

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

function axisX(input) {
  if (!input) return 0;
  if (typeof input.axisX === "function") {
    const v = input.axisX();
    if (v) return v < 0 ? -1 : 1;
  }
  const l = isDown(input, LEFT) || isHit(input, LEFT);
  const r = isDown(input, RIGHT) || isHit(input, RIGHT);
  return (r ? 1 : 0) - (l ? 1 : 0);
}

function axisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") {
    const v = input.axisY();
    if (v) return v < 0 ? -1 : 1;
  }
  const u = isDown(input, UP) || isHit(input, UP);
  const d = isDown(input, DOWN) || isHit(input, DOWN);
  return (d ? 1 : 0) - (u ? 1 : 0);
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist2 = (x1, y1, x2, y2) => {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
};

function mix32(n) {
  let x = (Number(n) || 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let rng;
  let currentSeed = seed;
  let state = "title";
  let stagePhase = "intro";
  let score = 0;
  let lives = START_LIVES;
  let cycle = 1;
  let tuning = cycleTuning(1);
  let tierProgress = emptyProgress();
  let selectedTierKey = "easy";
  let winCheckpoint = null;
  let shieldCharges = 0;
  let elapsed = 0;
  let totalTime = 0;
  let titleTime = 0;
  let levelIndex = 0;
  let levelDef = LEVEL_DEFS[0];
  let waveIndex = 0;
  let waveCfg = null;
  let message = "";
  let player = { x: W / 2, y: 208, tilt: 0, thrust: 0 };
  let invuln = 0;
  let fireCd = 0;
  let stingCd = 0;
  let stingTimer = 0;
  let stingRadius = STING_RADIUS;
  let verbPromptTimer = 0;
  let enemies = [];
  let pBullets = [];
  let eBullets = [];
  let pickups = [];
  let particles = [];
  let floaters = [];
  let pendingSpawns = [];
  let background = { stars: [], asteroids: [], cells: [] };
  let boss = null;
  let rival = null;
  let bossStage = 1;
  let formTime = 0;
  let descent = 0;
  let formX = W / 2;
  let formY = FORMATION_BASE_Y;
  let diveTimer = 1.2;
  let introTimer = 0;
  let introDuration = DEFAULT_INTRO_TIME;
  let waveClearTimer = 0;
  let levelClearTimer = 0;
  let levelClearBonus = 0;
  let levelClearFinal = false;
  let worldClearTimer = 0;
  let campaignClearTimer = 0;
  let clearOrigin = null;
  let playerBeat = null;
  let pendingWaveIndex = 0;
  let pendingNextLevel = 1;
  let bannerTimer = 0;
  let bossBannerTimer = 0;
  let twinTimer = 0;
  let rapidTimer = 0;
  let wingmanTimer = 0;
  let shieldTimer = 0;
  let doubleTimer = 0;
  let slowTimer = 0;
  let killCounter = 0;
  let stageCheckpoint = null;
  let restoredCheckpoint = null;
  let titleMenuSel = "new";

  const setCycle = (value) => {
    cycle = normalizeCycle(value);
    tuning = cycleTuning(cycle);
  };

  const tierStartCycle = (key) =>
    key === ASCEND_TIER.key ? ascendStartCycle(tierProgress) : (standardTierCycle(key) ?? 1);

  const selectTitleTier = (key) => {
    const normalized = tierForKey(key)?.key;
    if (!normalized) return;
    selectedTierKey = normalized;
    setCycle(tierStartCycle(selectedTierKey));
    if (restoredCheckpoint && selectedTierKey !== tierKeyForCycle(restoredCheckpoint.cycle)) {
      titleMenuSel = "new";
    }
  };

  const moveTitleTier = (delta) => {
    const currentIndex = Math.max(
      0,
      TIERS.findIndex((tier) => tier.key === selectedTierKey),
    );
    const nextIndex = (currentIndex + delta + TIERS.length) % TIERS.length;
    selectTitleTier(TIERS[nextIndex].key);
  };

  const scaledHp = (baseHp) => Math.max(1, Math.ceil(baseHp * tuning.enemyHpMul));

  // World 2 introduces B Sting Burst; Worlds 3-4 deepen it into Sting Temper
  // and Sting Nova (stronger, wider, faster) while A-only remains viable.
  const stingProfile = () => {
    const w = levelDef.world;
    if (w >= 4) {
      return { label: "NOVA", name: "STING NOVA", radius: 58, damage: 5, cooldown: 2.1 };
    }
    if (w === 3) {
      return { label: "TEMPER", name: "STING TEMPER", radius: 52, damage: 3, cooldown: 2.6 };
    }
    return { label: "STING", name: "STING BURST", radius: STING_RADIUS, damage: STING_DAMAGE, cooldown: STING_COOLDOWN };
  };

  const pickupCap = () => Math.min(7, 3 + Math.ceil(tuning.bonusMul));

  const clampScore = (value) => Math.max(0, Math.min(MAX_SCORE, Math.floor(value)));

  const awardScore = (raw, applyDouble = true) => {
    const mult = (applyDouble && doubleTimer > 0 ? 2 : 1) * tuning.scoreMul;
    const pts = Math.round(raw * mult);
    score = clampScore(score + pts);
    return pts;
  };

  const fmtMul = (value) => {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0+$/, "");
  };

  const makeBackground = (idx) => {
    const def = LEVEL_DEFS[idx] || LEVEL_DEFS[0];
    const th = def.theme;
    const starList = [];
    for (let i = 0; i < th.starCount; i++) {
      starList.push({
        x: Math.floor(rng.next() * W),
        y: Math.floor(rng.next() * H),
        speed: (4 + rng.next() * 12) * th.starSpeed,
        phase: rng.next() * TAU,
        size: rng.next() < 0.25 ? 2 : 1,
        color: th.starColors[rng.int(0, th.starColors.length - 1)],
      });
    }
    const asteroids = [];
    if (idx === 1) {
      const rockColors = [
        ["#4a2220", "#6b3426"],
        ["#5a2a1e", "#8a4a2a"],
        ["#3a1a1c", "#5a3028"],
      ];
      for (let i = 0; i < 12; i++) {
        const col = rockColors[rng.int(0, rockColors.length - 1)];
        asteroids.push({
          x: Math.floor(rng.next() * W),
          y: Math.floor(rng.next() * H),
          w: 4 + rng.int(0, 6),
          h: 4 + rng.int(0, 4),
          speed: 5 + rng.next() * 12,
          phase: rng.next() * TAU,
          color: col[0],
          light: col[1],
        });
      }
    }
    const cells = [];
    if (idx >= 2) {
      const skipChance = idx === 2 ? 0.45 : 0.52;
      for (let r = 0; r < 6; r++) {
        for (let c = 0; c < 9; c++) {
          if (rng.chance(skipChance)) continue;
          cells.push({
            x: c * 36 + (r % 2) * 18 + rng.int(-4, 4),
            y: 28 + r * 34 + rng.int(-4, 4),
            phase: rng.next() * TAU,
          });
        }
      }
    }
    const motes = [];
    if (idx >= 6) {
      const motePalette = idx <= 8
        ? ["#ffb066", "#ffe27a", "#ff7a4a"]
        : ["#d39bff", "#8ff2ff", "#ffe27a", "#c9a4ff"];
      const count = idx <= 8 ? 26 : 24;
      for (let i = 0; i < count; i++) {
        motes.push({
          x: Math.floor(rng.next() * W),
          y: Math.floor(rng.next() * H),
          speed: (6 + rng.next() * 20) * (idx <= 8 ? 1.35 : 0.7),
          phase: rng.next() * TAU,
          size: rng.next() < 0.3 ? 2 : 1,
          color: motePalette[rng.int(0, motePalette.length - 1)],
        });
      }
    }
    background = { stars: starList, asteroids, cells, motes };
    return background;
  };

  const driftBackground = (dt) => {
    for (const s of background.stars) {
      s.y += s.speed * dt;
      if (s.y >= H) {
        s.y -= H;
        s.x = Math.floor(rng.next() * W);
      }
    }
    for (const a of background.asteroids) {
      a.y += a.speed * dt;
      if (a.y >= H + 12) {
        a.y = -12;
      }
    }
    for (const m of background.motes || []) {
      m.y += m.speed * dt;
      m.x += Math.sin(m.y * 0.05 + m.phase) * 10 * dt;
      if (m.y >= H + 4) {
        m.y = -4;
        m.x = Math.floor(rng.next() * W);
      }
    }
  };

  const spawnExplosion = (x, y, color, count = 9, force = 70) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * TAU;
      const sp = 18 + rng.next() * force;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        life: 0.28 + rng.next() * 0.32,
        maxLife: 0.6,
        color: i % 3 === 0 ? "#fff4cc" : color,
        size: i % 2 === 0 ? 2 : 1,
      });
    }
  };

  const spawnRing = (x, y, color, count = 10, speed = 55) => {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * TAU;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed,
        life: 0.34,
        maxLife: 0.34,
        color,
        size: 2,
      });
    }
  };

  const addFloater = (x, y, label, color) => {
    floaters.push({ x, y, label, color, life: 0.85 });
  };

  const startPlayerHitBeat = ({ final, cause, callout, explain }) => {
    const px = player.x;
    const py = player.y - 2;
    // Visible shards, flash and shockwave before the wreck settles.
    spawnExplosion(px, py, "#7fe3ff", final ? 26 : 16, final ? 120 : 95);
    spawnExplosion(px, py, "#ffe27a", final ? 12 : 6, 90);
    spawnExplosion(px, py, final ? "#ff8a9a" : "#ffffff", final ? 10 : 5, 105);
    spawnRing(px, py, final ? "#ffb8c8" : "#bfeaff", final ? 22 : 16, final ? 100 : 78);
    spawnRing(px, py, "#ffe27a", final ? 12 : 8, final ? 62 : 48);
    playerBeat = {
      final: !!final,
      timer: final ? DEFEAT_BEAT_TIME : LIFE_LOST_TIME,
      dur: final ? DEFEAT_BEAT_TIME : LIFE_LOST_TIME,
      hitStop: HIT_STOP_TIME,
      shakeTimer: SHAKE_TIME,
      flash: 0.22,
      emberTimer: 0.1,
      x: px,
      y: py,
      cause: cause || "HULL BREACH",
      callout,
      explainLines: explain ? wrapLines(explain, 44) : [],
    };
    invuln = 0;
    stagePhase = final ? "defeat" : "dying";
    message = final ? explain || callout || "Stingwing down." : `${callout} · ${cause || "HULL BREACH"}`;
  };

  const defeatExplain = (causeLabel) => {
    const w = levelDef.world;
    if (w === 4) {
      return `The Obsidian brood tears the hull apart — ${causeLabel.toLowerCase()}. The First Hive endures, for now.`;
    }
    if (w === 3) {
      return `The Cinder brood melts the hull — ${causeLabel.toLowerCase()}. The Molten Throne keeps burning.`;
    }
    if (w === 2) {
      return `The Cryo brood tears the hull apart — ${causeLabel.toLowerCase()}. The glass hive holds, for now.`;
    }
    if (levelIndex === 2) {
      return `The Queen's brood tears the hull apart — ${causeLabel.toLowerCase()}. The Nest holds, for now.`;
    }
    return `The Hive tears the hull apart — ${causeLabel.toLowerCase()}. The Outer Drift falls dark.`;
  };

  const lineBreachExplain = () => {
    const w = levelDef.world;
    if (w === 4) {
      return "The Obsidian swarm floods the line and tears the Stingwing apart. The First Hive endures.";
    }
    if (w === 3) {
      return "The ember swarm floods the line and melts the Stingwing apart. The Foundry keeps burning.";
    }
    if (w === 2) {
      return "The Cryo swarm floods the line and tears the Stingwing apart. The Comb stays frozen.";
    }
    return "The Hive swarm floods the line and tears the Stingwing apart. The Drift falls dark.";
  };

  const triggerDefeat = (cause, explain) => {
    if (state !== "playing" || playerBeat) return;
    lives = 0;
    startPlayerHitBeat({
      final: true,
      cause,
      callout: "STINGWING DOWN",
      explain,
    });
  };

  const updatePlayerBeat = (dt) => {
    const b = playerBeat;
    if (!b) return;
    if (b.hitStop > 0) b.hitStop = Math.max(0, b.hitStop - dt);
    if (b.shakeTimer > 0) b.shakeTimer = Math.max(0, b.shakeTimer - dt);
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);
    b.timer -= dt;
    if (b.final) {
      b.emberTimer -= dt;
      if (b.emberTimer <= 0 && b.timer > 0.1) {
        b.emberTimer = 0.14;
        spawnExplosion(
          clamp(b.x + (rng.next() - 0.5) * 34, 10, W - 10),
          clamp(b.y + (rng.next() - 0.5) * 22, 24, H - 12),
          rng.chance(0.5) ? "#ff9b4a" : "#bff4ff",
          3,
          58,
        );
      }
    }
    if (b.timer > 0) return;
    b.timer = 0;
    playerBeat = null;
    if (b.final) {
      stagePhase = "over";
      state = "over";
      message = b.explainLines.length ? b.explainLines.join(" ") : b.cause;
      return;
    }
    stagePhase = "combat";
    invuln = INVULN_TIME;
    spawnRing(player.x, player.y - 2, "#bfeaff", 14, 62);
    message = `${levelDef.name} — hull rebuilt, hold the line.`;
  };

  const updateClearCascade = (dt) => {
    if (!clearOrigin) return;
    clearOrigin.t = (clearOrigin.t || 0) + dt;
    clearOrigin.cascadeTimer = (clearOrigin.cascadeTimer ?? 0) - dt;
    if (clearOrigin.cascadeTimer <= 0 && clearOrigin.t < (clearOrigin.cascadeMax || 0.95)) {
      clearOrigin.cascadeTimer = 0.11;
      const ox = clamp(clearOrigin.x + (rng.next() - 0.5) * 78, 18, W - 18);
      const oy = clamp(clearOrigin.y + (rng.next() - 0.5) * 46, 26, 164);
      const col = rng.chance(0.5) ? clearOrigin.color : clearOrigin.color2;
      spawnExplosion(ox, oy, col, 6, 88);
      if (rng.chance(0.4)) spawnRing(ox, oy, clearOrigin.color2, 9, 58);
    }
  };

  const applyPickup = (type) => {
    const pu = POWERUPS[type];
    if (!pu) return;
    const duration = pu.duration * tuning.bonusMul;
    if (type === "twin") twinTimer = Math.max(twinTimer, duration);
    else if (type === "rapid") rapidTimer = Math.max(rapidTimer, duration);
    else if (type === "wingman") wingmanTimer = Math.max(wingmanTimer, duration);
    else if (type === "shield") {
      shieldTimer = Math.max(shieldTimer, duration);
      shieldCharges = Math.max(1, Math.round(tuning.bonusMul));
    }
    else if (type === "double") doubleTimer = Math.max(doubleTimer, duration);
    else if (type === "slow") slowTimer = Math.max(slowTimer, duration);
    const pts = awardScore(50);
    addFloater(player.x, player.y - 26, `${pu.name}! +${pts}`, pu.color);
    spawnRing(player.x, player.y - 2, pu.color, 12, 70);
  };

  const spawnPickup = (x, y, forcedType) => {
    if (pickups.length >= pickupCap()) return;
    const pool = POWER_POOLS[Math.min(levelIndex, POWER_POOLS.length - 1)];
    const type = forcedType || pool[rng.int(0, pool.length - 1)];
    const bx = clamp(x, 14, W - 14);
    pickups.push({
      type,
      x: bx,
      baseX: bx,
      y: clamp(y, 24, H - 20),
      age: 0,
      phase: rng.next() * TAU,
      vy: 28,
      life: 9.5,
    });
  };

  const maybeDrop = (x, y) => {
    killCounter += 1;
    if (pickups.length >= pickupCap()) return;
    const baseChance = (waveCfg && waveCfg.dropChance) || (0.14 + levelIndex * 0.04);
    const chance = Math.min(0.85, baseChance * tuning.bonusMul);
    const every = Math.max(2, Math.round(6 / tuning.bonusMul));
    const guaranteed = killCounter % every === 0;
    if (guaranteed || rng.chance(chance)) {
      spawnPickup(x, y);
    }
  };

  const hurtPlayer = (cause = "HULL BREACH") => {
    if (state !== "playing" || invuln > 0) return false;
    if (playerBeat || stagePhase !== "combat") return false;
    if (shieldTimer > 0) {
      shieldCharges = Math.max(0, shieldCharges - 1);
      invuln = Math.max(invuln, 0.8);
      spawnRing(player.x, player.y - 2, "#8fc0ff", 14, 80);
      if (shieldCharges > 0) {
        addFloater(player.x, player.y - 24, `SHIELD x${shieldCharges}`, "#bfe0ff");
      } else {
        shieldTimer = 0;
        addFloater(player.x, player.y - 24, "SHIELD BROKE", "#bfe0ff");
      }
      return true;
    }
    lives = Math.max(0, lives - 1);
    const final = lives <= 0;
    const remaining = lives;
    const causeLabel = String(cause || "HULL BREACH").toUpperCase();
    if (final) {
      startPlayerHitBeat({
        final: true,
        cause: causeLabel,
        callout: "STINGWING DOWN",
        explain: defeatExplain(causeLabel),
      });
    } else {
      startPlayerHitBeat({
        final: false,
        cause: causeLabel,
        callout: `SHIP LOST — ${remaining} ${remaining === 1 ? "LIFE" : "LIVES"} LEFT`,
        explain: "",
      });
      addFloater(player.x, player.y - 34, `-1 LIFE`, "#ff8a9a");
    }
    return true;
  };

  const fireEnemyShot = (x, y, count, spread, speed, tone = "seed") => {
    const baseAng = Math.atan2(player.y - 2 - y, player.x - x);
    const shots = Math.max(1, Math.round(count * tuning.pressureMul));
    for (let i = 0; i < shots; i++) {
      const a = baseAng + (i - (shots - 1) / 2) * spread;
      eBullets.push({
        x, y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 4,
        tone,
      });
    }
  };

  const fireAimedFan = (from, count, spread, speed) => {
    fireEnemyShot(from.x, from.y + 10, count, spread, speed, "orb");
  };

  const fireRing = (from, count, speed, offset = 0) => {
    const shots = Math.max(1, Math.round(count * tuning.pressureMul));
    for (let i = 0; i < shots; i++) {
      const a = offset + (i / shots) * TAU;
      eBullets.push({
        x: from.x,
        y: from.y + 2,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        radius: 4,
        tone: "orb",
      });
    }
  };

  const updateFormationOrigin = () => {
    const speed = ((waveCfg && waveCfg.speed) || 0.82) * tuning.pressureMul;
    const amp = (waveCfg && waveCfg.amp) || 32;
    const baseY = (waveCfg && waveCfg.formation && waveCfg.formation.baseY) || FORMATION_BASE_Y;
    formX = W / 2 + Math.sin(formTime * speed) * amp;
    formY = baseY + descent;
  };

  const slotX = (gridCol) => formX + (gridCol - (COLS - 1) / 2) * COL_SPACING;
  const slotY = (gridRow) => formY + gridRow * ROW_SPACING;

  const buildSwoop = (e, dur) => {
    e.state = "swoop";
    e.swoopT = 0;
    e.swoopDur = dur;
    e.startX = e.x;
    e.startY = e.y;
    const side = e.x < player.x ? 1 : -1;
    e.ctrl1X = clamp(e.x + side * (40 + rng.next() * 30), 8, W - 8);
    e.ctrl1Y = e.y + 34 + rng.next() * 24;
    e.ctrl2X = clamp(player.x - side * (22 + rng.next() * 30), 8, W - 8);
    e.ctrl2Y = 120 + rng.next() * 36;
    e.endX = clamp(player.x + (rng.next() - 0.5) * 60, 12, W - 12);
    e.endY = H + 16;
  };

  const spawnEscort = (kind = "escort") => {
    if (!boss || !boss.alive) return;
    const def = ENEMY_DEFS[kind] || ENEMY_DEFS.escort;
    const hp = scaledHp(def.hp);
    const e = {
      kind,
      def,
      hp,
      maxHp: hp,
      alive: true,
      state: "orbit",
      bossEscort: true,
      phase: rng.next() * TAU,
      t: 0,
      hitFlash: 0,
      shieldFlash: 0,
      angle: rng.next() * TAU,
      orbitSpeed: (rng.chance(0.5) ? 1 : -1) * (0.9 + rng.next() * 0.7),
      orbitRx: 56 + rng.next() * 36,
      orbitRy: 16 + rng.next() * 14,
      fireTimer: 2.6 + rng.next() * 2.2,
      diveTimer: 4.0 + rng.next() * 3.0,
      x: boss.x,
      y: boss.y + 10,
    };
    enemies.push(e);
    spawnRing(e.x, e.y, def.body, 5, 35);
  };

  const spawnBoss = () => {
    const hp = scaledHp(levelDef.bossHp || BOSS_HP);
    const variant = levelDef.bossVariant || "hive";
    boss = {
      x: W / 2,
      y: 92,
      baseY: 92,
      hp,
      maxHp: hp,
      name: levelDef.bossName || "QUEEN HIVE",
      variant,
      alive: true,
      t: 0,
      hitFlash: 0,
      attackTimer: 1.7,
      patternIdx: 0,
      ringOffset: 0,
      escortTimer: 0.8,
    };
    bossStage = 1;
    bossBannerTimer = 1.5;
    const escortKind =
      variant === "cryo" ? "shard"
        : variant === "ember" ? "ember"
          : variant === "overmind" ? "cinder"
            : "escort";
    spawnEscort(escortKind);
    spawnEscort(escortKind);
    spawnEscort(escortKind);
  };

  const spawnFreeEnemy = (kind) => {
    const def = ENEMY_DEFS[kind] || ENEMY_DEFS.scout;
    const hp = scaledHp(def.hp);
    const e = {
      kind,
      def,
      hp,
      maxHp: hp,
      alive: true,
      state: "zigzag",
      phase: rng.next() * TAU,
      t: 0,
      hitFlash: 0,
      shieldFlash: 0,
      x: rng.int(28, W - 28),
      y: -12,
    };
    if (kind === "scout" || kind === "shard") {
      e.state = "zigzag";
      e.baseX = e.x;
      e.amp = kind === "shard" ? 20 + rng.next() * 12 : 24 + rng.next() * 14;
      e.freq = kind === "shard" ? 2.6 + rng.next() * 1.2 : 2.1 + rng.next() * 1.1;
      e.vy = (kind === "shard" ? 66 : 54) + levelIndex * 7 + rng.next() * 14;
    } else if (kind === "darter" || kind === "ember") {
      e.x = rng.int(24, W - 24);
      e.y = -12;
      buildSwoop(e, Math.max(1.25, 2.0 - levelIndex * 0.05));
    } else if (kind === "shooter" || kind === "weaver" || kind === "cinder") {
      e.state = "hover";
      e.x = rng.int(34, W - 34);
      e.baseX = e.x;
      e.y = -12;
      e.targetY = 58 + rng.next() * 46;
      e.amp = 26 + rng.next() * 22;
      e.freq = 1.4 + rng.next() * 1.1;
      e.hoverT = 0;
      const baseInterval = kind === "weaver" ? 1.9 : kind === "cinder" ? 1.5 : 1.55;
      e.fireInterval =
        Math.max(0.72, baseInterval - levelIndex * 0.04 + rng.next() * 0.5) /
        tuning.pressureMul;
      e.fireTimer = (1.0 + rng.next() * 0.8) / tuning.pressureMul;
      e.stayTime = 15 + rng.next() * 5;
    }
    enemies.push(e);
  };

  const spawnWave = (idx) => {
    waveIndex = idx;
    waveCfg = levelDef.waves[idx] || levelDef.waves[0];
    formTime = 0;
    descent = 0;
    formX = W / 2;
    formY = (waveCfg.formation && waveCfg.formation.baseY) || FORMATION_BASE_Y;
    pBullets = [];
    eBullets = [];
    pendingSpawns = [];
    enemies = [];
    rival = null;
    updateFormationOrigin();
    if (waveCfg.boss) {
      spawnBoss();
      stagePhase = "combat";
      bannerTimer = 0;
      return;
    }
    if (waveCfg.rival) {
      spawnRival();
      stagePhase = "combat";
      bannerTimer = 0;
      return;
    }
    const form = waveCfg.formation;
    if (form) {
      for (let r = 0; r < form.rows; r++) {
        const kind = form.kinds[r] || form.kinds[form.kinds.length - 1] || "hornet";
        const cols = form.partialTop && r === 0 ? [2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6, 7];
        for (const c of cols) {
          const def = ENEMY_DEFS[kind] || ENEMY_DEFS.hornet;
          const hp = scaledHp(def.hp);
          const canFire = !!(
            waveCfg.formationFire &&
            SPITTER_KINDS.has(kind) &&
            (c + r) % 2 === 0
          );
          let fireTimer = Infinity;
          let fireInterval = 0;
          if (canFire) {
            fireInterval = waveCfg.formationFire * (0.8 + rng.next() * 0.4);
            fireTimer = 1.1 + rng.next() * waveCfg.formationFire * 0.6;
          }
          enemies.push({
            kind,
            def,
            hp,
            maxHp: hp,
            alive: true,
            state: "formation",
            gridRow: r,
            gridCol: c,
            canFire,
            fireTimer,
            fireInterval,
            x: slotX(c),
            y: slotY(r),
            phase: rng.next() * TAU,
            hitFlash: 0,
            shieldFlash: 0,
            diveT: 0,
            diveDur: waveCfg.diveDur || 2.1,
            startX: 0,
            startY: 0,
            ctrl1X: 0,
            ctrl1Y: 0,
            ctrl2X: 0,
            ctrl2Y: 0,
            endX: 0,
            endY: 0,
            returnT: 0,
            returnDur: 0.75,
            returnStartX: 0,
            returnStartY: 0,
          });
        }
      }
    }
    if (waveCfg.free) {
      for (const group of waveCfg.free) {
        const baseDelay = group.delay ?? 0.8;
        const gap = group.gap ?? 0.75;
        for (let i = 0; i < group.count; i++) {
          pendingSpawns.push({
            kind: group.kind,
            delay: (baseDelay + i * gap) / tuning.pressureMul,
          });
        }
      }
    }
    diveTimer = Math.max(0.45, ((waveCfg.diveMin || 1.8) * 0.55) / tuning.pressureMul);
    bannerTimer = 0.9;
    stagePhase = "combat";
  };

  const beginLevel = (idx) => {
    levelIndex = clamp(idx, 0, NUM_LEVELS - 1);
    levelDef = LEVEL_DEFS[levelIndex] || LEVEL_DEFS[0];
    const cycleSeed = mixCycleSeed(currentSeed, cycle);
    rng = createRng(
      (mix32(cycleSeed ^ Math.imul(levelDef.world, 0x9e3779b9) ^ levelDef.stage) || 1) >>> 0,
    );
    waveIndex = 0;
    waveCfg = null;
    stagePhase = "intro";
    introDuration = levelDef.introTime || DEFAULT_INTRO_TIME;
    introTimer = introDuration;
    waveClearTimer = 0;
    levelClearTimer = 0;
    levelClearBonus = 0;
    levelClearFinal = false;
    worldClearTimer = 0;
    campaignClearTimer = 0;
    clearOrigin = null;
    playerBeat = null;
    enemies = [];
    pBullets = [];
    eBullets = [];
    pickups = [];
    particles = [];
    floaters = [];
    pendingSpawns = [];
    boss = null;
    rival = null;
    bossStage = 1;
    bossBannerTimer = 0;
    bannerTimer = 0;
    formTime = 0;
    descent = 0;
    formX = W / 2;
    formY = FORMATION_BASE_Y;
    diveTimer = 1.2;
    stingCd = 0;
    stingTimer = 0;
    stingRadius = STING_RADIUS;
    verbPromptTimer = levelDef.verbHint ? 12 : 0;
    makeBackground(levelIndex);
    player.x = W / 2;
    player.y = 208;
    player.tilt = 0;
    invuln = Math.max(invuln, 1.1);
    fireCd = 0;
    message = `${levelDef.name} — ${levelDef.introLine}`;
    stageCheckpoint = {
      v: 1,
      seed: currentSeed,
      level: levelIndex + 1,
      world: levelDef.world,
      stage: levelDef.stage,
      score,
      lives,
      cycle,
    };
  };

  const startCampaignClear = (origin) => {
    const bonus = awardScore(2000);
    levelClearBonus = bonus;
    levelClearFinal = true;
    stagePhase = "campaignclear";
    campaignClearTimer = CAMPAIGN_CLEAR_TIME;
    pendingNextLevel = -1;
    enemies = [];
    pendingSpawns = [];
    eBullets = [];
    pBullets = [];
    boss = null;
    rival = null;
    clearOrigin = {
      x: origin ? origin.x : W / 2,
      y: origin ? origin.y : 92,
      color: origin && origin.color ? origin.color : "#ff9cf0",
      color2: origin && origin.color2 ? origin.color2 : "#ffe27a",
      t: 0,
      cascadeTimer: 0,
      cascadeMax: 1.35,
      campaign: true,
    };
    addFloater(W / 2, 118, "HIVE OVERMIND SILENCED", "#ffe27a");
    winCheckpoint = {
      v: 1,
      seed: currentSeed,
      level: 1,
      world: 1,
      stage: 1,
      score: 0,
      lives: START_LIVES,
      cycle: nextCycle(cycle),
    };
    message = ENDING_TEXT;
  };

  const startLevelClear = (origin) => {
    if (levelIndex >= NUM_LEVELS - 1) {
      startCampaignClear(origin);
      return;
    }
    const base = 400 + levelIndex * 300;
    const bonus = awardScore(base);
    levelClearBonus = bonus;
    levelClearFinal = false;
    stagePhase = "levelclear";
    levelClearTimer = STAGE_CLEAR_TIME;
    pendingNextLevel = levelIndex + 1;
    enemies = [];
    pendingSpawns = [];
    eBullets = [];
    pBullets = [];
    boss = null;
    rival = null;
    clearOrigin = {
      x: origin ? origin.x : W / 2,
      y: origin ? origin.y : 108,
      color: origin && origin.color ? origin.color : "#ffe27a",
      color2: origin && origin.color2 ? origin.color2 : "#8ff2ff",
      t: 0,
      cascadeTimer: 0,
      cascadeMax: 0.95,
    };
    const worldFinal = levelDef.stage === WORLD_LAST_STAGE;
    message = worldFinal
      ? `${levelDef.clearLine} World ${levelDef.world} secured.`
      : levelDef.clearLine || `${levelDef.name} cleared!`;
    addFloater(
      W / 2,
      118,
      levelIndex === WORLD1_LAST_INDEX
        ? "QUEEN FALLS"
        : worldFinal
          ? `WORLD ${levelDef.world} SECURED`
          : `STAGE CLEAR +${bonus}`,
      "#ffe27a",
    );
  };

  const startWorldClear = () => {
    stagePhase = "worldclear";
    worldClearTimer = WORLD1_CLEAR_TIME;
    enemies = [];
    pendingSpawns = [];
    eBullets = [];
    pBullets = [];
    boss = null;
    rival = null;
    const fallbackColor =
      levelDef.world === 2 ? "#8ff2ff" : levelDef.world === 3 ? "#ffab4d" : "#b6ff8f";
    clearOrigin = {
      x: clearOrigin ? clearOrigin.x : W / 2,
      y: clearOrigin ? clearOrigin.y : 104,
      color: clearOrigin ? clearOrigin.color : fallbackColor,
      color2: "#ffe27a",
      t: 0,
      cascadeTimer: 0,
      cascadeMax: 0.8,
    };
    message = (WORLD_CLEAR_DEFS[levelDef.world] && WORLD_CLEAR_DEFS[levelDef.world].text) ||
      levelDef.clearLine;
  };

  const finishWin = () => {
    state = "won";
    stagePhase = "won";
    playerBeat = null;
    clearOrigin = null;
    awardScore(500, false);
    winCheckpoint = {
      v: 1,
      seed: currentSeed,
      level: 1,
      world: 1,
      stage: 1,
      score: 0,
      lives: START_LIVES,
      cycle: nextCycle(cycle),
    };
    stageCheckpoint = null;
    message = ENDING_TEXT;
    bannerTimer = 0;
    bossBannerTimer = 0;
  };

  const validateCheckpoint = (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > NUM_LEVELS) return null;
    const def = LEVEL_DEFS[levelN - 1];
    if (!def) return null;
    if (Number(raw.world) !== def.world || Number(raw.stage) !== def.stage) return null;
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > MAX_SCORE) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > START_LIVES) return null;
    const cycleN = normalizeCycle(raw.cycle);
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: def.world,
      stage: def.stage,
      score: Math.floor(scoreN),
      lives: livesN,
      cycle: cycleN,
    };
  };

  const resetRunState = (seedValue) => {
    currentSeed = seedValue;
    rng = createRng(seedValue);
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    totalTime = 0;
    titleTime = 0;
    killCounter = 0;
    winCheckpoint = null;
    shieldCharges = 0;
    twinTimer = 0;
    rapidTimer = 0;
    wingmanTimer = 0;
    shieldTimer = 0;
    doubleTimer = 0;
    slowTimer = 0;
    invuln = 0;
    fireCd = 0;
    stingCd = 0;
    stingTimer = 0;
    stingRadius = STING_RADIUS;
    verbPromptTimer = 0;
    bannerTimer = 0;
    bossBannerTimer = 0;
    worldClearTimer = 0;
    campaignClearTimer = 0;
    clearOrigin = null;
    playerBeat = null;
    introTimer = 0;
    introDuration = DEFAULT_INTRO_TIME;
    waveClearTimer = 0;
    levelClearTimer = 0;
    levelClearBonus = 0;
    levelClearFinal = false;
    pendingWaveIndex = 0;
    pendingNextLevel = 1;
    enemies = [];
    pBullets = [];
    eBullets = [];
    pickups = [];
    particles = [];
    floaters = [];
    pendingSpawns = [];
    boss = null;
    rival = null;
    bossStage = 1;
    formTime = 0;
    descent = 0;
    formX = W / 2;
    formY = FORMATION_BASE_Y;
    diveTimer = 1.2;
    player = { x: W / 2, y: 208, tilt: 0, thrust: 0 };
    message = "";
  };

  const applyCheckpoint = (cp) => {
    setCycle(cp.cycle);
    selectedTierKey = tierKeyForCycle(cp.cycle);
    currentSeed = cp.seed;
    resetRunState(cp.seed);
    score = cp.score;
    lives = cp.lives;
    state = "playing";
    restoredCheckpoint = null;
    titleMenuSel = "new";
    beginLevel(cp.level - 1);
  };

  const startRun = () => {
    if (
      restoredCheckpoint &&
      titleMenuSel === "continue" &&
      selectedTierKey === tierKeyForCycle(restoredCheckpoint.cycle)
    ) {
      const cp = restoredCheckpoint;
      applyCheckpoint(cp);
      return true;
    }
    if (!isTierUnlocked(selectedTierKey, tierProgress)) {
      return false;
    }
    restoredCheckpoint = null;
    titleMenuSel = "new";
    setCycle(tierStartCycle(selectedTierKey));
    resetRunState(currentSeed);
    state = "playing";
    beginLevel(0);
    return true;
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options || {};
    tierProgress = normalizeProgress(opts.progress);
    resetRunState(newSeed);
    state = "title";
    levelIndex = 0;
    levelDef = LEVEL_DEFS[0];
    stagePhase = "intro";
    stageCheckpoint = null;
    restoredCheckpoint = validateCheckpoint(opts.checkpoint);
    if (restoredCheckpoint) {
      selectedTierKey = tierKeyForCycle(restoredCheckpoint.cycle);
      setCycle(restoredCheckpoint.cycle);
      levelIndex = restoredCheckpoint.level - 1;
      levelDef = LEVEL_DEFS[levelIndex] || LEVEL_DEFS[0];
      titleMenuSel = "continue";
    } else {
      selectedTierKey = "easy";
      setCycle(tierStartCycle(selectedTierKey));
      titleMenuSel = "new";
    }
    makeBackground(0);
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

  const startDive = (e) => {
    if (!e || e.state !== "formation") return;
    const side = e.gridCol < COLS / 2 ? -1 : 1;
    e.state = "diving";
    e.diveT = 0;
    e.diveDur = (waveCfg.diveDur || 2.1) * (e.def.diveDurMul || 1);
    e.startX = e.x;
    e.startY = e.y;
    e.ctrl1X = e.x + side * (42 + rng.next() * 24);
    e.ctrl1Y = e.y + 28 + rng.next() * 16;
    e.ctrl2X = player.x - side * (34 + rng.next() * 22);
    e.ctrl2Y = 150 + rng.next() * 22;
    e.endX = clamp(player.x + (rng.next() - 0.5) * 26, 16, W - 16);
    e.endY = H + 14;
  };

  const updateEnemyPosition = (e, dtWorld) => {
    if (e.state === "formation") {
      e.x = slotX(e.gridCol);
      e.y = slotY(e.gridRow);
      return;
    }
    if (e.state === "diving") {
      e.diveT += dtWorld / e.diveDur;
      if (e.diveT >= 1) {
        e.diveT = 1;
        e.x = e.endX;
        e.y = e.endY;
        e.state = "returning";
        e.returnT = 0;
        e.returnStartX = e.x;
        e.returnStartY = e.y;
        return;
      }
      const t = e.diveT;
      const u = 1 - t;
      e.x =
        u * u * u * e.startX +
        3 * u * u * t * e.ctrl1X +
        3 * u * t * t * e.ctrl2X +
        t * t * t * e.endX;
      e.y =
        u * u * u * e.startY +
        3 * u * u * t * e.ctrl1Y +
        3 * u * t * t * e.ctrl2Y +
        t * t * t * e.endY;
      return;
    }
    // returning to formation slot
    e.returnT += dtWorld / e.returnDur;
    if (e.returnT >= 1) {
      e.returnT = 1;
      e.state = "formation";
      e.x = slotX(e.gridCol);
      e.y = slotY(e.gridRow);
      return;
    }
    const t = e.returnT;
    const smooth = t * t * (3 - 2 * t);
    e.x = e.returnStartX + (slotX(e.gridCol) - e.returnStartX) * smooth;
    e.y = e.returnStartY + (slotY(e.gridRow) - e.returnStartY) * smooth;
  };

  const updateSwoop = (e, wsDt) => {
    e.swoopT += wsDt / e.swoopDur;
    if (e.swoopT >= 1) {
      e.alive = false;
      return;
    }
    const t = e.swoopT;
    const u = 1 - t;
    e.x =
      u * u * u * e.startX +
      3 * u * u * t * e.ctrl1X +
      3 * u * t * t * e.ctrl2X +
      t * t * t * e.endX;
    e.y =
      u * u * u * e.startY +
      3 * u * u * t * e.ctrl1Y +
      3 * u * t * t * e.ctrl2Y +
      t * t * t * e.endY;
  };

  const updateFreeEnemy = (e, wsDt, dt) => {
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.shieldFlash > 0) e.shieldFlash -= dt;
    if (e.bossEscort) {
      if (!boss || !boss.alive) {
        e.alive = false;
        return;
      }
      if (e.state === "orbit") {
        e.t += wsDt;
        e.angle += e.orbitSpeed * wsDt;
        e.x = clamp(boss.x + Math.cos(e.angle) * e.orbitRx, 14, W - 14);
        e.y = clamp(boss.y + 8 + Math.sin(e.angle) * e.orbitRy, 24, 150);
        if (bossStage >= 1) {
          e.fireTimer -= wsDt * tuning.pressureMul;
          if (e.fireTimer <= 0) {
            fireEnemyShot(e.x, e.y + 6, 1, 0, 88);
            e.fireTimer = 2.6 + rng.next() * 1.8;
          }
        }
        e.diveTimer -= wsDt;
        if (e.diveTimer <= 0) {
          buildSwoop(e, 1.95);
        }
      } else if (e.state === "swoop") {
        updateSwoop(e, wsDt);
      }
      return;
    }
    if (e.kind === "scout" || e.kind === "shard") {
      e.t += wsDt;
      e.y += e.vy * wsDt;
      e.x = clamp(e.baseX + Math.sin(e.t * e.freq + e.phase) * e.amp, 10, W - 10);
      if (e.y > H + 14) e.alive = false;
      return;
    }
    if (e.state === "swoop") {
      updateSwoop(e, wsDt);
      return;
    }
    if (e.state === "hover") {
      if (e.y < e.targetY) {
        e.y = Math.min(e.targetY, e.y + 58 * wsDt);
      } else {
        e.hoverT += wsDt;
        e.x = clamp(e.baseX + Math.sin(e.hoverT * e.freq + e.phase) * e.amp, 24, W - 24);
        e.fireTimer -= wsDt;
        if (e.fireTimer <= 0) {
          if (e.kind === "weaver") {
            fireEnemyShot(e.x, e.y + 8, 2, 0.24, 78 + levelIndex * 5);
          } else if (e.kind === "cinder") {
            fireEnemyShot(e.x, e.y + 8, 1, 0, 84 + levelIndex * 5);
          } else if (e.kind === "shooter") {
            fireEnemyShot(e.x, e.y + 8, 1, 0, 92 + levelIndex * 6);
          }
          e.fireTimer = e.fireInterval;
        }
        if (e.hoverT > e.stayTime) e.state = "retreat";
      }
      return;
    }
    if (e.state === "retreat") {
      e.y -= 64 * wsDt;
      if (e.y < -20) e.alive = false;
    }
  };

  const killEnemy = (e) => {
    e.alive = false;
    const def = e.def;
    const isDive = e.state === "diving" || e.state === "swoop";
    const raw = def.score + (isDive ? 100 : 0);
    const pts = awardScore(raw);
    spawnExplosion(e.x, e.y, def.body, 9, 80);
    addFloater(e.x, e.y - 6, `+${pts}`, isDive ? "#ffe27a" : def.light);
    maybeDrop(e.x, e.y);
  };

  const updateBoss = (dt, wsDt) => {
    if (!boss || !boss.alive) return;
    boss.t += wsDt;
    if (boss.hitFlash > 0) boss.hitFlash -= dt;
    const cryo = boss.variant === "cryo";
    const ember = boss.variant === "ember";
    const overmind = boss.variant === "overmind";
    const ratio = boss.hp / boss.maxHp;
    const newStage = overmind
      ? (ratio > 0.75 ? 1 : ratio > 0.5 ? 2 : ratio > 0.25 ? 3 : 4)
      : (ratio > 0.66 ? 1 : ratio > 0.33 ? 2 : 3);
    if (newStage !== bossStage) {
      bossStage = newStage;
      boss.attackTimer = Math.min(boss.attackTimer, 0.7);
      boss.escortTimer = Math.min(boss.escortTimer, 0.2);
      let label;
      let flashCol;
      if (overmind) {
        if (bossStage === 2) { label = "OVERMIND ENRAGED!"; flashCol = "#ff9cf0"; }
        else if (bossStage === 3) { label = "OVERMIND FRENZY!"; flashCol = "#ffe27a"; }
        else { label = "OVERMIND COLLAPSE!"; flashCol = "#ffffff"; }
      } else if (ember) {
        if (bossStage === 2) { label = "EMPRESS ENRAGED!"; flashCol = "#ffcf5c"; }
        else { label = "EMPRESS INFERNO!"; flashCol = "#ff6a3a"; }
      } else if (cryo) {
        if (bossStage === 2) { label = "MATRIARCH ENRAGED!"; flashCol = "#8ff2ff"; }
        else { label = "MATRIARCH FRENZY!"; flashCol = "#c9b8ff"; }
      } else {
        if (bossStage === 2) { label = "QUEEN ENRAGED!"; flashCol = "#ffcf5c"; }
        else { label = "QUEEN FRENZY!"; flashCol = "#ff6ad5"; }
      }
      addFloater(boss.x, boss.y - 42, label, flashCol);
      spawnRing(boss.x, boss.y, flashCol, 16, 85);
      boss.ringOffset += 0.4;
    }
    let swaySpeed;
    let amp;
    if (overmind) {
      swaySpeed = [0.75, 1.0, 1.3, 1.65][bossStage - 1];
      amp = [46, 56, 66, 76][bossStage - 1];
    } else {
      swaySpeed = bossStage === 1 ? 0.7 : bossStage === 2 ? 1.0 : 1.35;
      amp = bossStage === 1 ? 44 : bossStage === 2 ? 58 : 70;
    }
    boss.x = W / 2 + Math.sin(boss.t * swaySpeed) * amp;
    boss.y = boss.baseY + Math.sin(boss.t * 1.7) * 5 + (bossStage >= 3 ? 5 : 0);

    boss.attackTimer -= wsDt * tuning.pressureMul;
    if (boss.attackTimer <= 0) {
      if (bossStage === 1) {
        fireAimedFan(boss, overmind ? 4 : 3, overmind ? 0.24 : 0.26, ember ? 94 : 88);
        boss.attackTimer = (cryo ? 1.95 : ember ? 1.85 : overmind ? 1.8 : 1.75) + rng.next() * 0.35;
      } else if (bossStage === 2) {
        if (boss.patternIdx++ % 2 === 0) {
          fireRing(boss, cryo ? 8 : overmind ? 11 : 10, ember ? 80 : 76, boss.ringOffset);
          boss.ringOffset += 0.31;
        } else {
          fireAimedFan(boss, overmind ? 5 : 4, 0.2, 96);
        }
        boss.attackTimer = (cryo ? 1.5 : ember ? 1.42 : overmind ? 1.5 : 1.35) + rng.next() * 0.25;
      } else if (bossStage === 3) {
        if (boss.patternIdx++ % 2 === 0) {
          fireRing(boss, cryo ? 10 : overmind ? 14 : 12, ember ? 92 : 88, boss.ringOffset);
          boss.ringOffset += 0.4;
          fireAimedFan(boss, overmind ? 4 : 3, 0.22, 102);
        } else {
          fireAimedFan(boss, overmind ? 6 : 5, 0.18, 108);
        }
        boss.attackTimer = (cryo ? 1.15 : ember ? 1.22 : overmind ? 1.25 : 1.0) + rng.next() * 0.2;
      } else {
        // Final boss phase 4: alternating twin-ring/fan pyres.
        if (boss.patternIdx++ % 2 === 0) {
          fireRing(boss, 14, 92, boss.ringOffset);
          boss.ringOffset += 0.42;
          fireRing(boss, 8, 70, boss.ringOffset + 0.2);
          fireAimedFan(boss, 4, 0.2, 108);
        } else {
          fireAimedFan(boss, 5, 0.16, 114);
          fireRing(boss, 10, 82, boss.ringOffset);
          boss.ringOffset += 0.3;
        }
        boss.attackTimer = 1.1 + rng.next() * 0.2;
      }
    }

    boss.escortTimer -= wsDt * tuning.pressureMul;
    if (boss.escortTimer <= 0) {
      const cap = cryo
        ? (bossStage === 1 ? 2 : bossStage === 2 ? 3 : 4)
        : ember
          ? (bossStage === 1 ? 2 : bossStage === 2 ? 4 : 5)
          : overmind
            ? (bossStage === 1 ? 3 : bossStage === 2 ? 4 : bossStage === 3 ? 5 : 6)
            : (bossStage === 1 ? 3 : bossStage === 2 ? 5 : 7);
      let count = 0;
      for (const e of enemies) if (e.alive && e.bossEscort) count++;
      if (count < cap) {
        let kind;
        if (cryo) {
          kind = bossStage >= 3 && rng.chance(0.35) ? "shield" : "shard";
        } else if (ember) {
          kind = bossStage >= 3 && rng.chance(0.4)
            ? "obsidian"
            : bossStage >= 2 && rng.chance(0.3) ? "cinder" : "ember";
        } else if (overmind) {
          kind = bossStage >= 4
            ? (rng.chance(0.4) ? "obsidian" : "cinder")
            : bossStage === 3
              ? (rng.chance(0.4) ? "obsidian" : "ember")
              : bossStage === 2
                ? (rng.chance(0.35) ? "cinder" : "ember")
                : "ember";
        } else {
          kind = bossStage >= 3 && rng.chance(0.45) ? "shield" : "escort";
        }
        spawnEscort(kind);
      }
      boss.escortTimer = cryo
        ? (bossStage === 1 ? 4.5 : bossStage === 2 ? 3.5 : 2.8)
        : ember
          ? (bossStage === 1 ? 4.4 : bossStage === 2 ? 3.2 : 2.4)
          : overmind
            ? (bossStage === 1 ? 3.8 : bossStage === 2 ? 3.2 : bossStage === 3 ? 2.6 : 2.0)
            : (bossStage === 1 ? 3.8 : bossStage === 2 ? 2.8 : 2.0);
    }
  };

  const hurtBoss = (dmg) => {
    if (!boss || !boss.alive) return;
    boss.hp -= dmg;
    boss.hitFlash = 0.1;
    const variant = boss.variant;
    const flashCol =
      variant === "cryo" ? "#8ff2ff"
        : variant === "ember" ? "#ffab4d"
          : variant === "overmind" ? "#ff9cf0"
            : "#ff6ad5";
    spawnExplosion(
      boss.x + (rng.next() - 0.5) * 36,
      boss.y + (rng.next() - 0.5) * 22,
      flashCol,
      3,
      45,
    );
    if (boss.hp > 0) return;
    boss.hp = 0;
    boss.alive = false;
    const bx = boss.x;
    const by = boss.y;
    const baseReward =
      variant === "cryo" ? 2500
        : variant === "ember" ? 3200
          : variant === "overmind" ? 5000
            : 1500;
    const pts = awardScore(baseReward);
    addFloater(bx, by - 10, `+${pts}`, "#ffe27a");
    spawnExplosion(bx, by, flashCol, 26, 130);
    spawnExplosion(
      bx - 18,
      by + 8,
      variant === "cryo" ? "#c9b8ff"
        : variant === "ember" ? "#ffcf5c"
          : variant === "overmind" ? "#8ff2ff"
            : "#b6ff8f",
      14,
      100,
    );
    spawnExplosion(bx + 18, by + 8, "#ffe27a", 14, 100);
    for (const e of enemies) {
      if (e.alive && e.bossEscort) {
        e.alive = false;
        spawnExplosion(e.x, e.y, e.def.body, 8, 70);
      }
    }
    enemies = [];
    eBullets = [];
    boss = null;
    startLevelClear({
      x: bx,
      y: by,
      color: flashCol,
      color2: "#ffe27a",
    });
  };

  // ---------- World 2 rival: Rime Wing ----------

  const spawnRival = () => {
    const rdef = levelDef.rival || { name: "RIME WING", hp: 130 };
    const baseHp = rdef.hp || 130;
    const hp = scaledHp(baseHp);
    rival = {
      name: rdef.name || "RIME WING",
      variant: rdef.variant || "cryo",
      x: W / 2,
      y: 66,
      baseY: 66,
      hp,
      maxHp: hp,
      alive: true,
      t: 0,
      age: 0,
      hitFlash: 0,
      state: "hover",
      stateTimer: 4.2,
      attackTimer: 1.4,
      patternIdx: 0,
      ringOffset: 0,
      minionTimer: 7.5,
      dashT: 0,
      dashDur: 1.3,
      startX: W / 2,
      startY: 66,
      endX: W / 2,
      endY: 140,
      ctrlX: W / 2,
      ctrlY: 108,
      fromX: W / 2,
      fromY: 66,
    };
    bossBannerTimer = 1.6;
    setSafeNotice(`${rdef.name || "RIME WING"} INTERCEPTS`, "#8ff2ff");
  };

  const setSafeNotice = (str, color) => {
    message = str;
    void color;
  };

  const startRivalDash = () => {
    if (!rival) return;
    const side = rival.x < W / 2 ? 1 : -1;
    rival.startX = rival.x;
    rival.startY = rival.y;
    rival.endX = clamp(player.x + side * 36, 28, W - 28);
    rival.endY = Math.min(148, player.y - 24);
    rival.ctrlX = clamp((rival.startX + rival.endX) / 2 - side * 70, 12, W - 12);
    rival.ctrlY = rival.startY + 48;
    rival.state = "warn";
    rival.stateTimer = 0.65;
    addFloater(rival.x, rival.y - 34, `${rival.name} DIVES!`, "#8ff2ff");
  };

  const updateRival = (dt, wsDt) => {
    const r = rival;
    if (!r || !r.alive) return;
    r.age += wsDt;
    r.t += wsDt;
    if (r.hitFlash > 0) r.hitFlash = Math.max(0, r.hitFlash - dt);
    const frac = r.hp / r.maxHp;
    const enraged = frac <= 0.5;

    if (r.state === "hover") {
      r.x = W / 2 + Math.sin(r.t * (enraged ? 1.15 : 0.85)) * 92;
      r.y = r.baseY + Math.sin(r.t * 1.9) * 7;
      r.attackTimer -= wsDt * tuning.pressureMul;
      if (r.attackTimer <= 0) {
        if (r.patternIdx++ % 2 === 0) {
          fireEnemyShot(r.x, r.y + 18, enraged ? 5 : 3, 0.2, enraged ? 104 : 92, "orb");
        } else {
          const count = enraged ? 10 : 8;
          fireRing(r, count, 80, r.ringOffset);
          r.ringOffset += 0.33;
        }
        r.attackTimer = enraged ? 1.25 : 1.7;
      }
      r.minionTimer -= wsDt * tuning.pressureMul;
      if (r.minionTimer <= 0) {
        r.minionTimer = enraged ? 8.5 : 11;
        let freeCount = 0;
        for (const e of enemies) {
          if (e.alive && !e.bossEscort && e.gridRow == null) freeCount++;
        }
        if (freeCount < 3) spawnFreeEnemy(r.variant === "ember" ? "ember" : "shard");
      }
      r.stateTimer -= wsDt;
      if (r.stateTimer <= 0) startRivalDash();
    } else if (r.state === "warn") {
      r.stateTimer -= wsDt;
      r.x = r.startX + Math.sin(r.age * 34) * 2;
      r.y = r.startY;
      if (r.stateTimer <= 0) {
        r.state = "dash";
        r.dashT = 0;
        r.dashDur = enraged ? 1.05 : 1.3;
      }
    } else if (r.state === "dash") {
      r.dashT += wsDt / r.dashDur;
      const t = Math.min(1, r.dashT);
      const u = 1 - t;
      r.x = u * u * r.startX + 2 * u * t * r.ctrlX + t * t * r.endX;
      r.y = u * u * r.startY + 2 * u * t * r.ctrlY + t * t * r.endY;
      if (r.dashT >= 1) {
        r.state = "return";
        r.stateTimer = 1.1;
        r.fromX = r.x;
        r.fromY = r.y;
      }
    } else {
      r.stateTimer -= wsDt;
      const k = clamp(1 - r.stateTimer / 1.1, 0, 1);
      const smooth = k * k * (3 - 2 * k);
      r.x = r.fromX + (W / 2 - r.fromX) * smooth;
      r.y = r.fromY + (r.baseY - r.fromY) * smooth;
      if (r.stateTimer <= 0) {
        r.state = "hover";
        r.stateTimer = enraged ? 3.2 : 4.3;
        r.attackTimer = Math.min(r.attackTimer, 0.7);
      }
    }
  };

  const defeatRival = () => {
    if (!rival) return;
    const r = rival;
    r.alive = false;
    const mainCol =
      r.variant === "ember" ? "#ffab4d"
        : r.variant === "prime" ? "#c9a4ff"
          : "#8ff2ff";
    const accentCol =
      r.variant === "ember" ? "#ffe27a"
        : r.variant === "prime" ? "#8ff2ff"
          : "#c9b8ff";
    const pts = awardScore(900);
    addFloater(r.x, r.y - 16, `+${pts}`, "#ffe27a");
    spawnExplosion(r.x, r.y, mainCol, 24, 120);
    spawnExplosion(r.x - 14, r.y + 6, accentCol, 12, 90);
    spawnExplosion(r.x + 14, r.y + 6, "#ffffff", 12, 90);
    for (const e of enemies) {
      if (e.alive) {
        e.alive = false;
        spawnExplosion(e.x, e.y, e.def.body, 7, 65);
      }
    }
    enemies = [];
    pendingSpawns = [];
    eBullets = [];
    pBullets = [];
    spawnPickup(r.x, r.y, "twin");
    const rx = r.x;
    const ry = r.y;
    rival = null;
    startLevelClear({ x: rx, y: ry, color: mainCol, color2: accentCol });
  };

  const damageRival = (dmg, x, y) => {
    if (!rival || !rival.alive) return;
    rival.hp -= dmg;
    rival.hitFlash = 0.14;
    spawnExplosion(x, y, "#e8fdff", 4, 50);
    if (rival.hp <= 0) {
      rival.hp = 0;
      defeatRival();
    }
  };

  const onWaveCleared = () => {
    if (stagePhase !== "combat") return;
    const waveCount = levelDef.waves.length;
    if (waveIndex + 1 < waveCount) {
      const bonus = awardScore(60 + levelIndex * 40);
      addFloater(W / 2, 132, `WAVE CLEAR +${bonus}`, "#9ff2ff");
      pendingWaveIndex = waveIndex + 1;
      stagePhase = "wavegap";
      waveClearTimer = 1.4;
      eBullets = [];
      pBullets = [];
      message = `Wave ${waveIndex + 1} clear!`;
    } else {
      startLevelClear();
    }
  };

  const updateCombat = (dt) => {
    if (stagePhase !== "combat") return;
    const wsDt = dt * (slowTimer > 0 ? 0.5 : 1);

    // Pending free-enemy spawns.
    for (let i = pendingSpawns.length - 1; i >= 0; i--) {
      const s = pendingSpawns[i];
      s.delay -= dt;
      if (s.delay <= 0) {
        pendingSpawns.splice(i, 1);
        spawnFreeEnemy(s.kind);
      }
    }

    // Formation drift and descent while formation members remain.
    let aliveFormation = 0;
    for (const e of enemies) {
      if (e.alive && e.gridRow != null) aliveFormation++;
    }
    if (aliveFormation > 0) {
      formTime += wsDt;
      const descentRate = ((waveCfg && waveCfg.descentRate) || 1.15) * tuning.pressureMul;
      descent += descentRate * wsDt;
      updateFormationOrigin();
    }

    const formationFireOn = !!(waveCfg && waveCfg.formationFire);
    for (const e of enemies) {
      if (!e.alive) continue;
      if (e.gridRow != null) {
        updateEnemyPosition(e, wsDt);
        if (e.hitFlash > 0) e.hitFlash -= dt;
        if (e.shieldFlash > 0) e.shieldFlash -= dt;
        if (formationFireOn && e.canFire && e.state === "formation") {
          e.fireTimer -= wsDt * tuning.pressureMul;
          if (e.fireTimer <= 0) {
            fireEnemyShot(e.x, e.y + 7, 1, 0, 78 + levelIndex * 4, "orb");
            e.fireTimer = e.fireInterval * (0.85 + rng.next() * 0.3);
          }
        }
      } else {
        updateFreeEnemy(e, wsDt, dt);
      }
    }

    updateBoss(dt, wsDt);
    updateRival(dt, wsDt);

    // Dive scheduler for formation members.
    if (waveCfg && !waveCfg.boss) {
      let divers = 0;
      for (const e of enemies) if (e.alive && e.state === "diving") divers++;
      const maxDivers = Math.max(
        1,
        Math.round((waveCfg.maxDivers || 1) * tuning.pressureMul),
      );
      if (divers < maxDivers) {
        diveTimer -= wsDt * tuning.pressureMul;
        if (diveTimer <= 0) {
          const candidates = enemies.filter(
            (e) => e.alive && e.state === "formation" && e.gridRow != null,
          );
          if (candidates.length > 0) {
            startDive(candidates[rng.int(0, candidates.length - 1)]);
          }
          diveTimer =
            Math.max(0.55, (waveCfg.diveMin || 1.75) - 0.05) +
            rng.next() * (waveCfg.diveMax || 0.45);
        }
      }
    }

    // Enemy projectiles.
    for (let i = eBullets.length - 1; i >= 0; i--) {
      const eb = eBullets[i];
      eb.x += eb.vx * wsDt;
      eb.y += eb.vy * wsDt;
      if (eb.x < -12 || eb.x > W + 12 || eb.y < -12 || eb.y > H + 12) {
        eBullets.splice(i, 1);
        continue;
      }
      if (dist2(eb.x, eb.y, player.x, player.y - 2) <= 42) {
        eBullets.splice(i, 1);
        hurtPlayer(eb.tone === "orb" ? "ORB HIT" : "SHOT HIT");
        if (state !== "playing" || stagePhase !== "combat") return;
      }
    }

    // Player bullet collisions with boss and enemies.
    for (let bi = pBullets.length - 1; bi >= 0; bi--) {
      const b = pBullets[bi];
      let consumed = false;
      if (
        boss && boss.alive &&
        Math.abs(b.x - boss.x) <= BOSS_HIT_X &&
        Math.abs(b.y - (boss.y + 2)) <= BOSS_HIT_Y
      ) {
        consumed = true;
        pBullets.splice(bi, 1);
        hurtBoss(1);
        if (stagePhase !== "combat" || state !== "playing") return;
        continue;
      }
      if (
        rival && rival.alive &&
        Math.abs(b.x - rival.x) <= 26 &&
        Math.abs(b.y - (rival.y + 2)) <= 17
      ) {
        consumed = true;
        pBullets.splice(bi, 1);
        damageRival(1, b.x, b.y);
        if (stagePhase !== "combat" || state !== "playing") return;
        continue;
      }
      for (const e of enemies) {
        if (!e.alive) continue;
        const def = e.def;
        if (Math.abs(b.x - e.x) <= def.hitX && Math.abs(b.y - e.y) <= def.hitY) {
          consumed = true;
          e.hp -= 1;
          e.hitFlash = 0.12;
          e.shieldFlash = 0.18;
          if (e.hp <= 0) {
            killEnemy(e);
          } else {
            spawnExplosion(b.x, b.y, def.light, 3, 35);
            if (def.armor) addFloater(e.x, e.y - 12, "ARMOR", "#bfeaff");
          }
          break;
        }
      }
      if (consumed) pBullets.splice(bi, 1);
    }

    if (enemies.some((e) => !e.alive)) {
      enemies = enemies.filter((e) => e.alive);
    }

    // Enemy collisions with the player.
    for (const e of enemies) {
      if (!e.alive) continue;
      const formationMember = e.gridRow != null;
      if (formationMember) {
        // Only active dives are lethal; returning formation members are harmless.
        if (e.state !== "diving") continue;
      }
      if (Math.abs(e.x - player.x) < 12 && Math.abs(e.y - (player.y - 2)) < 11) {
        if (invuln > 0) continue;
        const hurt = hurtPlayer(formationMember ? "DIVE HIT" : "WASP RAM");
        if (!hurt) continue;
        if (formationMember) {
          e.state = "returning";
          e.returnT = 0;
          e.returnDur = 0.65;
          e.returnStartX = e.x;
          e.returnStartY = e.y;
        } else {
          e.alive = false;
          spawnExplosion(e.x, e.y, e.def.body, 8, 75);
        }
        if (state !== "playing" || stagePhase !== "combat") return;
      }
    }

    if (enemies.some((e) => !e.alive)) {
      enemies = enemies.filter((e) => e.alive);
    }

    // Rival body / dash contact.
    if (
      rival && rival.alive &&
      Math.abs(rival.x - player.x) < 22 &&
      Math.abs(rival.y - (player.y - 2)) < 17
    ) {
      hurtPlayer("RIVAL DASH");
      if (state !== "playing" || stagePhase !== "combat") return;
    }

    if (state !== "playing") return;

    // Formation breach check.
    let maxRow = -1;
    for (const e of enemies) {
      if (e.alive && e.gridRow != null) maxRow = Math.max(maxRow, e.gridRow);
    }
    if (maxRow >= 0) {
      const bottomY = formY + maxRow * ROW_SPACING;
      if (bottomY >= LINE_LIMIT_Y) {
        triggerDefeat("LINE BREACH", lineBreachExplain());
        return;
      }
    }

    // Non-boss wave clear check.
    if (!(waveCfg && (waveCfg.boss || waveCfg.rival))) {
      if (enemies.length === 0 && pendingSpawns.length === 0) {
        onWaveCleared();
      }
    }
  };

  const updateClearPhase = (input, dt) => {
    if (stagePhase === "levelclear") {
      updateClearCascade(dt);
      const elapsedClear = STAGE_CLEAR_TIME - levelClearTimer;
      levelClearTimer -= dt;
      const skip =
        elapsedClear >= CLEAR_SKIP_DELAY && (isHit(input, A) || isHit(input, B));
      if (levelClearTimer <= 0 || skip) {
        levelClearTimer = 0;
        if (levelDef.stage === WORLD_LAST_STAGE) startWorldClear();
        else beginLevel(pendingNextLevel);
      }
    } else if (stagePhase === "worldclear") {
      updateClearCascade(dt);
      const elapsedClear = WORLD1_CLEAR_TIME - worldClearTimer;
      worldClearTimer -= dt;
      const skip =
        elapsedClear >= CLEAR_SKIP_DELAY && (isHit(input, A) || isHit(input, B));
      if (worldClearTimer <= 0 || skip) {
        worldClearTimer = 0;
        beginLevel(levelIndex + 1);
      }
    } else if (stagePhase === "campaignclear") {
      updateClearCascade(dt);
      const elapsedClear = CAMPAIGN_CLEAR_TIME - campaignClearTimer;
      campaignClearTimer -= dt;
      const skip =
        elapsedClear >= CAMPAIGN_SKIP_DELAY && (isHit(input, A) || isHit(input, B));
      if (campaignClearTimer <= 0 || skip) {
        campaignClearTimer = 0;
        finishWin();
      }
    }
  };

  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(dtRaw || 1 / 60, 0), 0.05);
    if (state === "title") {
      titleTime += dt;
      driftBackground(dt);
      if (input) {
        const titleHit = (bit) => {
          if (typeof input.hit === "function") return !!input.hit(bit);
          return !!((input.pressed || 0) & bit);
        };
        if (titleHit(LEFT)) moveTitleTier(-1);
        else if (titleHit(RIGHT)) moveTitleTier(1);
        if (restoredCheckpoint) {
          if (titleHit(X)) titleMenuSel = "continue";
          else if (titleHit(Y)) titleMenuSel = "new";
          else if (titleHit(UP) || titleHit(DOWN)) {
            titleMenuSel = titleMenuSel === "continue" ? "new" : "continue";
          }
        }
      }
      return;
    }
    if (state !== "playing") return;
    elapsed += dt;
    totalTime += dt;
    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (fireCd > 0) fireCd = Math.max(0, fireCd - dt);
    if (stingCd > 0) stingCd = Math.max(0, stingCd - dt);
    if (stingTimer > 0) stingTimer = Math.max(0, stingTimer - dt);
    if (verbPromptTimer > 0) verbPromptTimer = Math.max(0, verbPromptTimer - dt);
    if (twinTimer > 0) twinTimer = Math.max(0, twinTimer - dt);
    if (rapidTimer > 0) rapidTimer = Math.max(0, rapidTimer - dt);
    if (wingmanTimer > 0) wingmanTimer = Math.max(0, wingmanTimer - dt);
    if (shieldTimer > 0) {
      shieldTimer = Math.max(0, shieldTimer - dt);
      if (shieldTimer <= 0) shieldCharges = 0;
    }
    if (doubleTimer > 0) doubleTimer = Math.max(0, doubleTimer - dt);
    if (slowTimer > 0) slowTimer = Math.max(0, slowTimer - dt);
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - dt);
    if (bossBannerTimer > 0) bossBannerTimer = Math.max(0, bossBannerTimer - dt);

    driftBackground(dt);

    // Particles and floating labels (hit-stop freezes debris briefly).
    const hitStopFrozen = !!(
      playerBeat &&
      (stagePhase === "dying" || stagePhase === "defeat") &&
      playerBeat.hitStop > 0
    );
    const fxDt = hitStopFrozen ? 0 : dt;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= fxDt;
      p.x += p.vx * fxDt;
      p.y += p.vy * fxDt;
      p.vx *= 1 - 1.2 * fxDt;
      p.vy *= 1 - 1.2 * fxDt;
      if (p.life <= 0) particles.splice(i, 1);
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.life -= dt;
      f.y -= 22 * dt;
      if (f.life <= 0) floaters.splice(i, 1);
    }

    // Player death / final defeat beat: freeze the battle, animate the wreck.
    if (stagePhase === "dying" || stagePhase === "defeat") {
      updatePlayerBeat(dt);
      return;
    }

    // Stage / world / campaign clear beats: freeze action, cascade, then advance.
    if (
      stagePhase === "levelclear" ||
      stagePhase === "worldclear" ||
      stagePhase === "campaignclear"
    ) {
      updateClearPhase(input, dt);
      return;
    }

    // Pickups drift, expire, and collect.
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.age += dt;
      p.life -= dt;
      p.x = clamp(p.baseX + Math.sin(p.age * 3 + p.phase) * 8, 12, W - 12);
      p.y += p.vy * dt;
      let removed = false;
      if (p.y > H + 12 || p.life <= 0) {
        pickups.splice(i, 1);
        removed = true;
      } else if (dist2(p.x, p.y, player.x, player.y - 2) <= 196) {
        pickups.splice(i, 1);
        removed = true;
        applyPickup(p.type);
      }
      if (removed) continue;
    }

    // Player movement in the lower band.
    const ax = axisX(input);
    const ay = axisY(input);
    if (ax !== 0) {
      player.x = clamp(player.x + ax * PLAYER_SPEED_X * dt, PLAYER_MIN_X, PLAYER_MAX_X);
    }
    if (ay !== 0) {
      player.y = clamp(player.y + ay * PLAYER_SPEED_Y * dt, PLAYER_MIN_Y, PLAYER_MAX_Y);
    }
    player.tilt += (ax - player.tilt) * Math.min(1, 10 * dt);
    player.thrust = (player.thrust + dt * 9) % 1000;

    // Firing.
    if ((isHit(input, A) || isDown(input, A)) && fireCd <= 0) {
      const rapid = rapidTimer > 0;
      fireCd = rapid ? RAPID_COOLDOWN : FIRE_COOLDOWN;
      const bx = player.x;
      const by = player.y - 11;
      if (twinTimer > 0) {
        pBullets.push({ x: bx - 5, y: by, vy: -BULLET_SPEED, tone: "twin" });
        pBullets.push({ x: bx + 5, y: by, vy: -BULLET_SPEED, tone: "twin" });
      } else {
        pBullets.push({ x: bx, y: by, vy: -BULLET_SPEED, tone: "main" });
      }
      if (wingmanTimer > 0) {
        pBullets.push({ x: bx - 22, y: player.y - 4, vy: -BULLET_SPEED * 0.95, tone: "wing" });
        pBullets.push({ x: bx + 22, y: player.y - 4, vy: -BULLET_SPEED * 0.95, tone: "wing" });
      }
    }
    for (let i = pBullets.length - 1; i >= 0; i--) {
      const b = pBullets[i];
      b.y += b.vy * dt;
      if (b.y < 16) pBullets.splice(i, 1);
    }

    // Worlds 2-4 mastery verb: B Sting Burst / Temper / Nova (optional; A-only clears).
    if (
      stagePhase === "combat" &&
      levelDef.world >= 2 &&
      isHit(input, B) &&
      stingCd <= 0
    ) {
      const sp = stingProfile();
      const stingCol =
        levelDef.world >= 4 ? "#c9a4ff" : levelDef.world === 3 ? "#ffab4d" : "#8ff2ff";
      stingCd = sp.cooldown;
      stingTimer = STING_VISUAL;
      stingRadius = sp.radius;
      if (levelDef.world >= 4) invuln = Math.max(invuln, 0.7);
      else if (levelDef.world === 3) invuln = Math.max(invuln, 0.35);
      const r2 = sp.radius * sp.radius;
      for (let i = eBullets.length - 1; i >= 0; i--) {
        const eb = eBullets[i];
        if (dist2(eb.x, eb.y, player.x, player.y - 2) <= r2) {
          spawnExplosion(eb.x, eb.y, stingCol, 3, 28);
          eBullets.splice(i, 1);
        }
      }
      const er2 = (sp.radius + 8) * (sp.radius + 8);
      for (const e of enemies) {
        if (!e.alive) continue;
        if (dist2(e.x, e.y, player.x, player.y - 2) <= er2) {
          e.hp -= sp.damage;
          e.hitFlash = 0.16;
          e.shieldFlash = 0.2;
          if (e.hp <= 0) killEnemy(e);
          else spawnExplosion(e.x, e.y, e.def.light, 4, 42);
        }
      }
      if (
        rival && rival.alive &&
        dist2(rival.x, rival.y, player.x, player.y - 2) <= er2
      ) {
        damageRival(sp.damage, rival.x, rival.y);
      }
      const bossReach = levelDef.world >= 4 ? sp.radius + 100 : sp.radius + 24;
      if (
        boss && boss.alive &&
        dist2(boss.x, boss.y, player.x, player.y - 2) <= bossReach * bossReach
      ) {
        hurtBoss(sp.damage);
      }
      spawnRing(player.x, player.y - 2, stingCol, 14, 95);
      spawnRing(player.x, player.y - 2, "#ffffff", 8, 58);
      addFloater(player.x, player.y - 30, sp.name, stingCol);
    }

    // Stage phase transitions and combat.
    if (stagePhase === "intro") {
      const skipIntro =
        (isHit(input, A) || isHit(input, B)) &&
        introTimer < introDuration - 0.15;
      introTimer -= dt;
      if (introTimer <= 0 || skipIntro) {
        introTimer = 0;
        spawnWave(0);
      }
    } else if (stagePhase === "wavegap") {
      waveClearTimer -= dt;
      if (waveClearTimer <= 0) {
        waveClearTimer = 0;
        spawnWave(pendingWaveIndex);
      }
    } else if (stagePhase === "combat") {
      updateCombat(dt);
    }
  };

  // ---------- Drawing helpers ----------

  const drawStingwing = (ctx, cx, cy, s, tilt, thrust, twin, rapid) => {
    const R = (rx, ry, rw, rh, c) => rect(ctx, cx + rx * s, cy + ry * s, rw * s, rh * s, c);
    const flameLen = 5 + (Math.floor(thrust * 3) % 3) + (rapid ? 2 : 0);
    // Engine flames.
    R(-4, 7, 3, flameLen, "#ff9b4a");
    R(1, 7, 3, flameLen, "#ff9b4a");
    R(-3, 7, 2, Math.max(2, flameLen - 2), "#ffe27a");
    R(1, 7, 2, Math.max(2, flameLen - 2), "#ffe27a");
    // Wings.
    R(-11 + tilt, 1, 6, 5, "#2a4d86");
    R(5 + tilt, 1, 6, 5, "#2a4d86");
    R(-9 + tilt, 2, 4, 2, "#4f82c8");
    R(5 + tilt, 2, 4, 2, "#4f82c8");
    // Fuselage.
    R(-5, -5, 10, 13, "#3f6fae");
    R(-4, -8, 8, 5, "#6fb6e8");
    R(-2, -11, 4, 4, "#bfeaff");
    R(-3, -4, 6, 7, "#5b96d0");
    R(-2, -2, 4, 4, "#9fe8ff");
    R(-1, -1, 2, 2, "#2d6b9c");
    // Wing lights and thruster housing.
    R(-10 + tilt, 3, 2, 2, "#ffe27a");
    R(8 + tilt, 3, 2, 2, "#ffe27a");
    R(-4, 6, 8, 2, "#1d3860");
    if (twin) {
      R(-7, -6, 2, 4, "#7fe8ff");
      R(5, -6, 2, 4, "#7fe8ff");
      R(-7, -8, 2, 2, "#e6fbff");
      R(5, -8, 2, 2, "#e6fbff");
    }
    if (rapid) {
      R(-2, -12, 4, 1, "#ffffff");
    }
  };

  const drawInsect = (ctx, e, t) => {
    const type = e.def || ENEMY_DEFS[e.kind] || ENEMY_DEFS.hornet;
    const s = e.scale || 1;
    const cx = Math.round(e.x);
    const cy = Math.round(e.y);
    const R = (rx, ry, rw, rh, c) => rect(ctx, cx + rx * s, cy + ry * s, rw * s, rh * s, c);
    const flap = Math.floor((t * 16 + (e.phase || 0)) % 2) === 0;
    const wingY = flap ? -7 : -4;

    if (e.state === "diving" || e.state === "swoop") {
      if (s === 1) rect(ctx, cx - 1, cy + 7, 2, 6, "rgba(255,190,120,0.42)");
    }

    if (e.kind === "hornet" || e.kind === "escort") {
      if (e.kind === "escort") {
        R(-2, -4, 4, 8, type.dark);
        R(-1, -4, 2, 8, type.body);
        R(-1, -2, 2, 1, type.light);
        R(-7, wingY, 5, 3, type.dark);
        R(2, wingY, 5, 3, type.dark);
        R(-6, wingY, 4, 2, type.light);
        R(2, wingY, 4, 2, type.light);
        R(-1, -6, 2, 2, type.light);
        R(-2, -1, 1, 1, "#2a0828");
        R(1, -1, 1, 1, "#2a0828");
      } else {
        // Sleek striped hornet wasp.
        R(-3, -4, 2, 8, type.dark);
        R(1, -4, 2, 8, type.dark);
        R(-2, -5, 4, 9, type.body);
        R(-2, -5, 2, 4, type.light);
        R(-1, -1, 2, 1, type.dark);
        R(-1, 2, 2, 1, type.dark);
        R(-8, wingY, 5, 3, type.dark);
        R(3, wingY, 5, 3, type.dark);
        R(-7, wingY, 4, 2, type.light);
        R(3, wingY, 4, 2, type.light);
        R(-2, -8, 1, 3, type.light);
        R(1, -8, 1, 3, type.light);
        R(-2, -4, 1, 1, "#1a0d2e");
        R(1, -4, 1, 1, "#1a0d2e");
      }
    } else if (e.kind === "beetle") {
      // Armored beetle with pincers.
      R(-6, -3, 12, 8, type.dark);
      R(-5, -4, 10, 8, type.body);
      R(-4, -3, 8, 3, type.light);
      R(-1, -3, 2, 8, type.dark);
      R(-4, 4, 2, 2, type.dark);
      R(2, 4, 2, 2, type.dark);
      R(-4, -7, 2, 3, type.light);
      R(2, -7, 2, 3, type.light);
      R(-4, -8, 1, 1, type.dark);
      R(3, -8, 1, 1, type.dark);
      R(-8, wingY, 3, 3, type.dark);
      R(5, wingY, 3, 3, type.dark);
      R(-4, -2, 2, 1, "#2a1408");
      R(2, -2, 2, 1, "#2a1408");
    } else if (e.kind === "moth") {
      // Wide-winged moth.
      R(-2, -5, 4, 10, type.dark);
      R(-1, -4, 2, 8, type.body);
      R(-1, -6, 1, 2, type.light);
      R(0, -6, 1, 2, type.light);
      R(-8, wingY, 6, 5, type.dark);
      R(2, wingY, 6, 5, type.dark);
      R(-7, wingY, 5, 3, type.body);
      R(2, wingY, 5, 3, type.body);
      R(-6, wingY + 1, 2, 1, type.light);
      R(4, wingY + 1, 2, 1, type.light);
      R(-2, -2, 1, 1, "#0c2c25");
      R(1, -2, 1, 1, "#0c2c25");
    } else if (e.kind === "shield") {
      // Shielded armored bug.
      R(-7, -3, 14, 8, type.dark);
      R(-6, -4, 12, 8, type.body);
      R(-4, -4, 8, 3, type.light);
      R(-1, -3, 2, 8, type.dark);
      R(-5, 4, 2, 2, type.dark);
      R(3, 4, 2, 2, type.dark);
      R(-4, -7, 2, 3, type.light);
      R(2, -7, 2, 3, type.light);
      R(-5, -2, 2, 1, "#0a1730");
      R(3, -2, 2, 1, "#0a1730");
      R(-9, wingY, 3, 3, type.dark);
      R(6, wingY, 3, 3, type.dark);
      if (e.hp > 1) {
        const a = t * 4 + (e.phase || 0);
        for (let i = 0; i < 6; i++) {
          const ang = a + (i * TAU) / 6;
          const sx = Math.round(Math.cos(ang) * 12);
          const sy = Math.round(Math.sin(ang) * 10);
          R(sx - 1, sy - 1, 2, 2, e.shieldFlash > 0 ? "#ffffff" : "#7fe8ff");
        }
      } else {
        R(-2, -2, 1, 4, type.light);
        R(1, 0, 2, 1, type.light);
      }
    } else if (e.kind === "scout") {
      // Small scout drone.
      R(-2, -4, 4, 8, type.dark);
      R(-3, -2, 6, 5, type.body);
      R(-1, -3, 2, 6, type.light);
      R(-7, wingY + 1, 4, 2, type.dark);
      R(3, wingY + 1, 4, 2, type.dark);
      R(-1, -1, 2, 2, "#062620");
      R(-1, 5, 2, 2, "#ffcf5c");
    } else if (e.kind === "darter") {
      // Curved dive-bomber with swept wings.
      R(-1, -6, 2, 4, type.dark);
      R(-3, -2, 6, 7, type.dark);
      R(-2, -2, 4, 8, type.body);
      R(-1, 4, 2, 3, type.light);
      R(-9, -1, 6, 3, type.dark);
      R(3, -1, 6, 3, type.dark);
      R(-7, 0, 4, 2, type.body);
      R(3, 0, 4, 2, type.body);
      R(-1, -1, 2, 2, "#ffe0e4");
    } else if (e.kind === "shard") {
      // Cryo Comb crystal wasp.
      R(-1, -7, 2, 5, type.light);
      R(-4, -4, 8, 4, type.body);
      R(-2, -2, 4, 9, type.dark);
      R(-1, -1, 2, 8, type.body);
      R(-1, 1, 2, 1, type.light);
      R(-1, 3, 2, 1, type.light);
      R(-9, wingY, 6, 3, type.dark);
      R(3, wingY, 6, 3, type.dark);
      R(-8, wingY, 5, 2, type.body);
      R(3, wingY, 5, 2, type.body);
      R(-3, -9, 1, 3, type.light);
      R(2, -9, 1, 3, type.light);
      R(-2, -4, 1, 1, "#06283c");
      R(1, -4, 1, 1, "#06283c");
      R(-1, 5, 2, 3, type.light);
    } else if (e.kind === "weaver") {
      // Cryo crystal orb-weaver.
      R(-3, -5, 6, 6, type.dark);
      R(-2, -4, 4, 5, type.body);
      R(-1, -6, 2, 2, type.light);
      R(-9, wingY, 6, 4, type.dark);
      R(3, wingY, 6, 4, type.dark);
      R(-8, wingY, 5, 2, type.body);
      R(3, wingY, 5, 2, type.body);
      R(-6, wingY + 2, 3, 1, type.light);
      R(3, wingY + 2, 3, 1, type.light);
      R(-5, 2, 2, 6, type.dark);
      R(3, 2, 2, 6, type.dark);
      R(-7, 6, 3, 2, type.light);
      R(4, 6, 3, 2, type.light);
      R(-1, 1, 2, 7, type.body);
      R(-2, -3, 1, 1, "#1d1848");
      R(1, -3, 1, 1, "#1d1848");
      R(-1, 8, 2, 2, e.fireTimer < 0.4 ? "#e8fdff" : type.light);
    } else if (e.kind === "ember") {
      // Cinder Foundry ember-wasp: narrow dart with a glowing tail.
      R(-1, -7, 2, 4, type.light);
      R(-3, -3, 6, 8, type.body);
      R(-2, -4, 4, 5, type.light);
      R(-1, -1, 2, 1, type.dark);
      R(-1, 2, 2, 1, type.dark);
      R(-9, wingY, 6, 3, type.dark);
      R(3, wingY, 6, 3, type.dark);
      R(-8, wingY, 5, 2, type.body);
      R(3, wingY, 5, 2, type.body);
      R(-5, wingY + 1, 2, 1, type.light);
      R(3, wingY + 1, 2, 1, type.light);
      R(-2, -4, 1, 1, "#3a1008");
      R(1, -4, 1, 1, "#3a1008");
      R(-1, 6, 2, 3, e.fireTimer < 0.4 ? "#fff3c4" : type.light);
    } else if (e.kind === "cinder") {
      // Cinder Foundry furnace-wasp: armored round belly with glowing vents.
      R(-3, -5, 6, 6, type.dark);
      R(-2, -4, 4, 5, type.body);
      R(-1, -6, 2, 2, type.light);
      R(-8, wingY, 6, 4, type.dark);
      R(2, wingY, 6, 4, type.dark);
      R(-7, wingY, 5, 2, type.body);
      R(2, wingY, 5, 2, type.body);
      R(-9, -1, 4, 5, type.dark);
      R(5, -1, 4, 5, type.dark);
      R(-8, 0, 2, 3, type.light);
      R(6, 0, 2, 3, type.light);
      R(-2, 1, 4, 4, type.dark);
      R(-1, 2, 2, 2, e.fireTimer < 0.4 ? "#fff6c9" : type.light);
      R(-2, -4, 1, 1, "#3a2008");
      R(1, -4, 1, 1, "#3a2008");
      R(-1, 6, 2, 2, "#ff8a4a");
    } else if (e.kind === "obsidian") {
      // Obsidian Hive crystal brute: broad diamond shell and shard spikes.
      R(-4, -5, 8, 10, type.dark);
      R(-3, -4, 6, 8, type.body);
      R(-2, -5, 4, 4, type.light);
      R(-1, -8, 2, 4, type.light);
      R(-6, -1, 2, 3, type.light);
      R(4, -1, 2, 3, type.light);
      R(-1, -1, 2, 5, type.dark);
      R(-2, -2, 1, 1, "#fff6d8");
      R(1, -2, 1, 1, "#fff6d8");
      R(-5, 4, 2, 2, type.dark);
      R(3, 4, 2, 2, type.dark);
      R(-10, wingY, 5, 4, type.dark);
      R(5, wingY, 5, 4, type.dark);
      R(-9, wingY, 4, 2, type.body);
      R(5, wingY, 4, 2, type.body);
      R(-9, 2, 3, 2, type.dark);
      R(6, 2, 3, 2, type.dark);
      if (e.hp > 1) {
        const a = t * 4 + (e.phase || 0);
        for (let i = 0; i < 6; i++) {
          const ang = a + (i * TAU) / 6;
          const sx = Math.round(Math.cos(ang) * 13);
          const sy = Math.round(Math.sin(ang) * 11);
          R(sx - 1, sy - 1, 2, 2, e.shieldFlash > 0 ? "#ffffff" : "#b9a4ff");
        }
      }
    } else {
      // Shooter hover-wasp.
      R(-2, -5, 4, 10, type.dark);
      R(-1, -4, 2, 9, type.body);
      R(-1, -6, 2, 2, type.light);
      R(-8, wingY, 6, 4, type.dark);
      R(2, wingY, 6, 4, type.dark);
      R(-7, wingY, 5, 2, type.light);
      R(2, wingY, 5, 2, type.light);
      R(-4, -2, 8, 5, type.dark);
      R(-3, -1, 6, 4, type.body);
      R(-2, -1, 1, 2, "#2a1408");
      R(1, -1, 1, 2, "#2a1408");
      R(-1, 5, 2, 3, e.fireTimer < 0.35 ? "#fff6c9" : type.dark);
    }
    if (e.hitFlash > 0) {
      R(-7, -6, 2, 2, "#ffffff");
      R(5, -6, 2, 2, "#ffffff");
      R(-1, 5, 2, 2, "#ffffff");
    }
  };

  const drawQueen = (ctx, b, t) => {
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    const R = (rx, ry, rw, rh, c) => rect(ctx, x + rx, y + ry, rw, rh, c);
    const pal = bossPalette(b.variant, bossStage);
    const overmind = b.variant === "overmind";
    const body = pal.body;
    const dark = pal.dark;
    const light = pal.light;
    const eye = pal.eye;
    const wing = Math.floor((t * 18) % 2) === 0;
    const wy = wing ? -16 : -9;
    // Large wings.
    R(-34, wy, 18, 9, dark);
    R(-32, wy + 2, 14, 5, body);
    R(16, wy, 18, 9, dark);
    R(18, wy + 2, 14, 5, body);
    R(-28, wy + 1, 4, 2, light);
    R(24, wy + 1, 4, 2, light);
    // Hive belly.
    R(-22, -4, 44, 24, dark);
    R(-20, -8, 40, 24, body);
    R(-16, -10, 32, 22, body);
    R(-12, -8, 24, 4, light);
    for (let i = 0; i < 3; i++) {
      const cxp = -13 + i * 11;
      R(cxp, 0, 8, 7, "#2a0f38");
      R(cxp + 2, 1, 4, 4, eye);
    }
    R(-14, 10, 28, 6, dark);
    R(-8, 12, 16, 4, "#ffcf5c");
    // Thorax and head.
    R(-12, -22, 24, 14, dark);
    R(-10, -24, 20, 14, body);
    R(-8, -26, 16, 10, light);
    // Crown spikes.
    R(-10, -32, 3, 6, "#ffe27a");
    R(-1, -34, 2, 8, "#ffe27a");
    R(7, -32, 3, 6, "#ffe27a");
    // Eyes.
    R(-8, -20, 5, 4, eye);
    R(3, -20, 5, 4, eye);
    R(-6, -19, 2, 2, "#ffffff");
    R(4, -19, 2, 2, "#ffffff");
    // Mandibles and antennae.
    R(-7, -10, 3, 6, "#ffe27a");
    R(4, -10, 3, 6, "#ffe27a");
    R(-10, -30, 2, 6, dark);
    R(8, -30, 2, 6, dark);
    // Leg spikes.
    R(-28, 4, 6, 3, dark);
    R(-27, 10, 6, 3, dark);
    R(22, 4, 6, 3, dark);
    R(21, 10, 6, 3, dark);
    if (bossStage >= 3) {
      const sp = Math.floor(t * 12) % 4;
      R(-30, 10 + sp, 4, 2, pal.bar);
      R(26, 6 + sp, 4, 2, pal.accent);
    }
    if (overmind && bossStage === 4) {
      const halo = Math.floor(t * 14) % 2 === 0;
      R(-40, -6, 6, 3, halo ? "#ff9cf0" : "#ffe27a");
      R(34, -6, 6, 3, halo ? "#ffe27a" : "#ff9cf0");
      R(-4, 18, 8, 3, halo ? "#ffffff" : "#ff9cf0");
      R(-1, -42, 2, 6, "#ffe27a");
    }
    if (b.hitFlash > 0) {
      R(-6, -14, 12, 4, "#ffffff");
      R(-18, 2, 8, 4, "#ffffff");
      R(10, 2, 8, 4, "#ffffff");
    }
  };

  const drawRival = (ctx, r, t) => {
    const x = Math.round(r.x);
    const y = Math.round(r.y);
    const R = (rx, ry, rw, rh, c) => rect(ctx, x + rx, y + ry, rw, rh, c);
    const enraged = r.hp / r.maxHp <= 0.5;
    const variant = r.variant || "cryo";
    let body;
    let dark;
    let light;
    let telegraphCol;
    if (variant === "ember") {
      body = enraged ? "#ff6a4a" : "#ffab4d";
      dark = enraged ? "#6a1e0c" : "#7a3410";
      light = enraged ? "#ffe0c0" : "#fff0d0";
      telegraphCol = "rgba(255,171,77,0.5)";
    } else if (variant === "prime") {
      body = enraged ? "#c9a4ff" : "#a8c8ff";
      dark = enraged ? "#4a2a7a" : "#2a3a7a";
      light = enraged ? "#f8e8ff" : "#f0f6ff";
      telegraphCol = "rgba(200,164,255,0.5)";
    } else {
      body = enraged ? "#ff9cd6" : "#8ff2ff";
      dark = enraged ? "#6b2a68" : "#1f5f8f";
      light = enraged ? "#ffe6ff" : "#e8fdff";
      telegraphCol = "rgba(143,242,255,0.45)";
    }
    const wing = Math.floor((t * 18) % 2) === 0;
    const wy = wing ? -16 : -8;

    // Telegraph the dive path.
    if (r.state === "warn" || r.state === "dash") {
      const mx = (r.startX + r.endX) / 2;
      const my = (r.startY + r.endY) / 2;
      for (let i = 0; i < 5; i++) {
        const k = i / 5;
        const px = Math.round((1 - k) * r.startX + k * mx);
        const py = Math.round((1 - k) * r.startY + k * my);
        rect(ctx, px, py, 2, 2, telegraphCol);
      }
    }

    // Swept crystal wings.
    R(-36, wy, 20, 8, dark);
    R(-34, wy + 2, 16, 4, body);
    R(-29, wy + 1, 4, 2, light);
    R(16, wy, 20, 8, dark);
    R(18, wy + 2, 16, 4, body);
    R(25, wy + 1, 4, 2, light);
    // Crystalline thorax and back spikes.
    R(-13, -12, 26, 26, dark);
    R(-11, -10, 22, 22, body);
    R(-7, -12, 14, 10, light);
    R(-11, -20, 4, 8, light);
    R(-2, -25, 4, 11, light);
    R(7, -20, 4, 8, light);
    R(-9, -6, 18, 4, dark);
    R(-7, 2, 14, 4, dark);
    // Eyes and mandibles.
    R(-8, -4, 5, 4, "#ffe27a");
    R(3, -4, 5, 4, "#ffe27a");
    R(-6, -3, 2, 2, "#ffffff");
    R(4, -3, 2, 2, "#ffffff");
    R(-8, 10, 3, 5, dark);
    R(5, 10, 3, 5, dark);
    // Legs and long stinger.
    R(-25, 5, 8, 3, dark);
    R(-24, 11, 7, 3, dark);
    R(17, 5, 8, 3, dark);
    R(17, 11, 7, 3, dark);
    R(-3, 13, 6, 9, dark);
    R(-1, 18, 2, 9, light);
    if (r.hitFlash > 0) {
      R(-8, -10, 16, 4, "#ffffff");
      R(-14, 2, 8, 4, "#ffffff");
      R(6, 2, 8, 4, "#ffffff");
    }
    if (r.state === "warn") {
      const blink = Math.floor(t * 20) % 2 === 0;
      R(-2, -38, 4, 10, blink ? "#ffe27a" : "#8ff2ff");
      R(-2, -26, 4, 4, blink ? "#ffe27a" : "#8ff2ff");
    }
  };

  const drawWingman = (ctx, wx, wy, flap) => {
    const x = Math.round(wx);
    const y = Math.round(wy);
    rect(ctx, x - 5, y - 3, 10, 6, "#1d5a48");
    rect(ctx, x - 4, y - 4, 8, 6, "#52d68a");
    rect(ctx, x - 2, y - 2, 4, 4, "#d8ffe7");
    rect(ctx, x - 1, y - 1, 2, 2, "#0f3a2c");
    rect(ctx, x - 6, y - 1, 2, 2, "#9dff8a");
    rect(ctx, x + 4, y - 1, 2, 2, "#9dff8a");
    rect(ctx, x - 2, y + 3, 4, flap ? 3 : 2, "#ffcf5c");
  };

  const drawPlayer = (ctx) => {
    if (playerBeat) return;
    const px = Math.round(player.x);
    const py = Math.round(player.y);
    const hidden = invuln > 0 && Math.floor(invuln * 22) % 2 === 0 && state === "playing";
    if (wingmanTimer > 0) {
      const flap = Math.floor(elapsed * 20) % 2 === 0;
      const bobL = Math.sin(elapsed * 5) * 1.5;
      const bobR = Math.sin(elapsed * 5 + Math.PI) * 1.5;
      drawWingman(ctx, px - 22, py + 5 + bobL, flap);
      drawWingman(ctx, px + 22, py + 5 + bobR, flap);
    }
    if (!hidden) {
      drawStingwing(ctx, px, py, 1, Math.round(player.tilt * 2), player.thrust, twinTimer > 0, rapidTimer > 0);
    }
    if (shieldTimer > 0) {
      const pulse = Math.floor(elapsed * 10) % 2 === 0;
      const ringCol = pulse ? "#d6efff" : "#5a9fff";
      for (let i = 0; i < 12; i++) {
        const a = elapsed * 1.5 + (i * TAU) / 12;
        const sx = Math.round(px + Math.cos(a) * 16);
        const sy = Math.round(py - 2 + Math.sin(a) * 15);
        rect(ctx, sx - 1, sy - 1, 2, 2, ringCol);
      }
      rect(ctx, px - 17, py - 3, 2, 2, "#8fc0ff");
      rect(ctx, px + 15, py - 3, 2, 2, "#8fc0ff");
    }
    if (stingTimer > 0) {
      const k = 1 - stingTimer / STING_VISUAL;
      const rad = 10 + k * stingRadius;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU + k * 0.5;
        const sx = Math.round(px + Math.cos(a) * rad);
        const sy = Math.round(py - 2 + Math.sin(a) * rad * 0.72);
        rect(ctx, sx - 1, sy - 1, 2, 2, i % 2 === 0 ? "#8ff2ff" : "#ffffff");
      }
    }
  };

  const drawPlayerBeatFx = (ctx) => {
    const b = playerBeat;
    if (!b) return;
    const age = Math.max(0, b.dur - b.timer);
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    // Expanding shockwave rings.
    for (let ring = 0; ring < 2; ring++) {
      const rt = age - ring * 0.09;
      if (rt < 0 || rt > 0.58) continue;
      const rad = 9 + rt * 112;
      const col = ring === 0
        ? (b.final ? "#ffd0d8" : "#c8f4ff")
        : "#ffe27a";
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TAU + ring * 0.28 + rt * 0.7;
        const sx = Math.round(x + Math.cos(a) * rad);
        const sy = Math.round(y + Math.sin(a) * rad * 0.72);
        if (sx > 2 && sx < W - 2 && sy > 20 && sy < H - 2) {
          rect(ctx, sx - 1, sy - 1, 2, 2, col);
        }
      }
    }
    // Blast flash core.
    if (age < 0.3) {
      const k = 1 - age / 0.3;
      const r = Math.round(5 + k * (b.final ? 22 : 16));
      rect(ctx, x - r, y - Math.round(r * 0.55), r * 2, Math.round(r * 1.1), k > 0.55 ? "#ffffff" : "#ffe9b0");
      rect(ctx, x - Math.round(r * 0.55), y - r, Math.round(r * 1.1), r * 2, k > 0.55 ? "#fff6cf" : "#ffcf5c");
      const r2 = Math.max(2, Math.round(r * 0.45));
      rect(ctx, x - r2, y - r2, r2 * 2, r2 * 2, "#ffffff");
    }
    // Hull wreck drifting apart and glowing embers.
    const drift = Math.min(age, 0.55);
    const dy = Math.round(drift * 5);
    rect(ctx, x - 7, y - 2 + dy, 14, 8, b.final ? "#3a1820" : "#22344e");
    rect(ctx, x - 3, y - 4 + dy, 6, 10, "#0e1626");
    rect(ctx, x - 10 - Math.round(drift * 7), y - 1 + dy, 5, 3, "#1b2a42");
    rect(ctx, x + 5 + Math.round(drift * 7), y - 3 + dy, 5, 3, "#1b2a42");
    rect(ctx, x - 1, y + 10 + dy, 2, 3, "#7f8ea8");
    const flick = Math.floor(age * 30) % 3;
    rect(ctx, x - 13 + flick * 4, y + 9 + flick * 2, 2, 2, "#ff9b4a");
    rect(ctx, x + 10 - flick * 3, y + 6 + flick, 2, 2, "#ffe27a");
    rect(ctx, x - 2 + flick, y - 8 - flick, 2, 2, "#bff6ff");
    // Screen-edge flash.
    if (b.flash > 0) {
      const k = Math.max(0, Math.min(1, b.flash / 0.22));
      const col = b.final
        ? `rgba(255,96,116,${(0.36 * k).toFixed(3)})`
        : `rgba(190,235,255,${(0.3 * k).toFixed(3)})`;
      rect(ctx, 0, 0, W, 7, col);
      rect(ctx, 0, H - 7, W, 7, col);
      rect(ctx, 0, 0, 7, H, col);
      rect(ctx, W - 7, 0, 7, H, col);
    }
    // Readable callout panel.
    const panelY = b.final ? 68 : 74;
    const panelH = b.final ? 86 : 64;
    const edge = b.final ? "#ff8a9a" : "#ffe27a";
    rect(ctx, 30, panelY, 260, panelH, "rgba(8,10,24,0.88)");
    rect(ctx, 30, panelY, 260, 1, edge);
    rect(ctx, 30, panelY + panelH - 1, 260, 1, edge);
    text(ctx, b.callout || (b.final ? "STINGWING DOWN" : "SHIP LOST"), W / 2, panelY + 9, {
      color: b.final ? "#ff8a9a" : "#ffe27a",
      size: b.final ? 16 : 12,
      align: "center",
    });
    text(ctx, b.cause || "HULL BREACH", W / 2, panelY + 30, {
      color: "#e8fbff",
      size: 8,
      align: "center",
    });
    if (b.final) {
      const lines = b.explainLines;
      for (let i = 0; i < Math.min(2, lines.length); i++) {
        text(ctx, lines[i], W / 2, panelY + 46 + i * 12, {
          color: "#cfe6ff",
          size: 8,
          align: "center",
        });
      }
      text(ctx, "SIGNAL LOST — MISSION ENDS", W / 2, panelY + 72, {
        color: "#ffb8c8",
        size: 7,
        align: "center",
      });
    } else {
      const blink = Math.floor(age * 6) % 2 === 0;
      text(ctx, "HULL REBUILDING — RESPAWN", W / 2, panelY + 46, {
        color: blink ? "#bff4ff" : "#5f93b4",
        size: 7,
        align: "center",
      });
    }
  };

  const drawClearOriginFx = (ctx) => {
    if (!clearOrigin) return;
    const t = clearOrigin.t || 0;
    if (t > 1.2) return;
    const x = Math.round(clearOrigin.x);
    const y = Math.round(clearOrigin.y);
    if (t < 0.34) {
      const k = 1 - t / 0.34;
      const r = Math.round((clearOrigin.campaign ? 28 : 20) * (0.4 + k));
      const col = t < 0.15 ? "#ffffff" : clearOrigin.color2 || "#ffe27a";
      rect(ctx, x - r, y - Math.round(r * 0.55), r * 2, Math.round(r * 1.1), col);
      rect(ctx, x - Math.round(r * 0.55), y - r, Math.round(r * 1.1), r * 2, col);
      const r2 = Math.max(3, Math.round(r * 0.42));
      rect(ctx, x - r2, y - r2, r2 * 2, r2 * 2, "#ffffff");
    }
    if (t < 1.15) {
      const rad = 12 + t * 76;
      const col = clearOrigin.color || "#ffe27a";
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * TAU + t * 1.3;
        const sx = Math.round(x + Math.cos(a) * rad);
        const sy = Math.round(y + Math.sin(a) * rad * 0.72);
        if (sx > 4 && sx < W - 4 && sy > 22 && sy < H - 4) {
          rect(ctx, sx - 1, sy - 1, 2, 2, i % 2 === 0 ? col : "#ffe27a");
        }
      }
    }
  };

  const drawBackground = (ctx, idx, t, inTitle) => {
    const def = LEVEL_DEFS[idx] || LEVEL_DEFS[0];
    const th = def.theme;
    clear(ctx, th.bg);
    for (const band of th.bands) {
      rect(ctx, 0, band[0], W, band[1], band[2]);
    }
    if (idx === 0) {
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(272, 244, 62, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(272, 244, 58, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      rect(ctx, 210, 186, 124, 1, th.planetEdge);
      // Distant small moon.
      rect(ctx, 44, 47, 12, 3, "#16294d");
      rect(ctx, 42, 45, 3, 7, "#16294d");
      rect(ctx, 47, 45, 8, 2, "#223a66");
    } else if (idx === 1) {
      // Ringed amber planet in the upper-left.
      const px = 62;
      const py = 80;
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, 26, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px - 5, py - 4, 19, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - 40, py + 3, 80, 4, "rgba(255,156,90,0.5)");
      rect(ctx, px - 34, py + 10, 68, 2, "rgba(255,200,140,0.35)");
      rect(ctx, px - 30, py - 10, 60, 2, "rgba(255,156,90,0.28)");
      rect(ctx, px - 14, py - 6, 26, 2, "#b8552a");
      rect(ctx, px - 10, py + 6, 22, 2, "#6b2a1a");
      for (const a of background.asteroids) {
        const ax = Math.round(a.x);
        const ay = Math.round(a.y);
        rect(ctx, ax, ay, a.w, a.h, a.color);
        rect(ctx, ax + 2, ay + 1, Math.max(2, a.w - 4), Math.max(2, a.h - 3), a.light);
        rect(ctx, ax + a.w - 2, ay + a.h - 3, 2, 2, "#1c0c10");
      }
      rect(ctx, 0, 140, W, 1, "#3a1c22");
    } else if (idx === 2) {
      // Queen's Nest: brood moon, honeycomb cells, pulsing pods.
      const px = 282;
      const py = 96;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, 36, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px, py, 29, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - 20, py - 8, 40, 3, th.planetEdge);
      rect(ctx, px - 24, py + 4, 48, 3, "#4f9a58");
      rect(ctx, px - 10, py + 12, 20, 3, "#245c38");
      rect(ctx, px - 5, py - 5, 10, 10, pulse > 0.5 ? "#b6ff8f" : "#7fce78");
      rect(ctx, px - 2, py - 2, 4, 4, "#f0ffe0");
      for (const c of background.cells) {
        const cx = Math.round(c.x);
        const cy = Math.round(c.y);
        const glow = Math.sin(t * 1.8 + c.phase) > 0.55;
        rect(ctx, cx, cy, 12, 10, glow ? "#2c5a3e" : "#1a3428");
        rect(ctx, cx + 2, cy + 2, 8, 6, glow ? "#183224" : "#11241c");
        if (glow) rect(ctx, cx + 4, cy + 4, 4, 2, "#7fd08a");
      }
      rect(ctx, 0, 52, 22, 60, "#12241c");
      rect(ctx, 4, 60, 14, 44, "#1c3a2a");
      rect(ctx, 8, 68, 6, 28, pulse > 0.5 ? "#6fc27a" : "#2f6a43");
      rect(ctx, W - 22, 40, 22, 54, "#12241c");
      rect(ctx, W - 18, 48, 14, 38, "#1c3a2a");
      rect(ctx, W - 14, 56, 6, 22, pulse > 0.5 ? "#6fc27a" : "#2f6a43");
      rect(ctx, 0, 224, W, 16, "#0a1a14");
    } else if (idx <= 5) {
      // Cryo Comb: frozen comet moon, glass spires, pulsing frost cells.
      const px = idx === 3 ? 268 : idx === 4 ? 56 : 282;
      const py = idx === 3 ? 92 : idx === 4 ? 86 : 96;
      const pr = idx === 5 ? 38 : 32;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.5 + idx);
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px - 4, py - 4, pr - 8, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - pr + 6, py - 5, pr * 2 - 12, 3, th.planetEdge);
      rect(ctx, px - pr + 10, py + 6, pr * 2 - 20, 3, "#4f86b8");
      rect(ctx, px - 8, py + 13, 16, 3, "#1c4a68");
      // Glass spires / gallery pillars / throne ice.
      if (idx === 4) {
        for (let i = 0; i < 5; i++) {
          const sx = 26 + i * 66;
          rect(ctx, sx, 128, 10, 96, "#122344");
          rect(ctx, sx + 2, 120, 6, 8, "#1d3a66");
          rect(ctx, sx + 4, 134, 2, 70, pulse > 0.5 ? "#4f86b8" : "#2b5d86");
          rect(ctx, sx - 3, 126, 16, 3, "#264a7a");
        }
      } else if (idx === 5) {
        // Glass throne around the Matriarch's chamber.
        for (let i = 0; i < 4; i++) {
          const sx = 34 + i * 84;
          const h = 40 + (i % 2) * 18;
          rect(ctx, sx, 224 - h, 12, h, "#1a2e58");
          rect(ctx, sx + 3, 224 - h - 10, 6, 10, "#2b4a80");
          rect(ctx, sx + 5, 224 - h + 4, 2, h - 8, pulse > 0.5 ? "#8ff2ff" : "#4f86b8");
          rect(ctx, sx - 2, 224 - h - 2, 16, 3, "#345d94");
        }
        rect(ctx, 126, 22, 68, 5, "#1a2e58");
        rect(ctx, 130, 27, 4, 44, "#1a2e58");
        rect(ctx, 186, 27, 4, 44, "#1a2e58");
        rect(ctx, 158, 27, 4, 16, pulse > 0.5 ? "#c9b8ff" : "#6a7ec0");
      } else {
        for (let i = 0; i < 4; i++) {
          const sx = 18 + i * 94;
          const h = 24 + (i % 2) * 14;
          rect(ctx, sx, 224 - h, 8, h, "#122b46");
          rect(ctx, sx + 2, 224 - h - 8, 4, 8, "#1f4e70");
        }
      }
      for (const c of background.cells) {
        const cx = Math.round(c.x);
        const cy = Math.round(c.y);
        const glow = Math.sin(t * 1.8 + c.phase) > 0.45;
        rect(ctx, cx + 3, cy, 6, 10, glow ? "#2b6a8c" : "#17405c");
        rect(ctx, cx, cy + 3, 12, 4, glow ? "#2b6a8c" : "#17405c");
        rect(ctx, cx + 4, cy + 2, 4, 4, glow ? "#b8f6ff" : "#356c8c");
      }
      rect(ctx, 0, 224, W, 16, "#071622");
    } else if (idx <= 8) {
      // Cinder Foundry: molten forge moon, slag chimneys, glowing coal cells.
      const px = idx === 6 ? 264 : idx === 7 ? 58 : 276;
      const py = idx === 6 ? 92 : idx === 7 ? 86 : 94;
      const pr = idx === 8 ? 38 : 32;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.7 + idx);
      ctx.save();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px - 4, py - 4, pr - 8, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - pr + 5, py - 6, pr * 2 - 10, 3, th.planetEdge);
      rect(ctx, px - pr + 9, py + 5, pr * 2 - 18, 3, "#ff7a3a");
      rect(ctx, px - 10, py + 12, 20, 3, "#8a2a12");
      rect(ctx, px - 4, py - 2, 8, 8, pulse > 0.5 ? "#ffe27a" : "#ff8a4a");
      rect(ctx, px - 2, py, 4, 4, "#fff3c4");
      if (idx === 8) {
        // Molten Throne: white-hot arch and slag pillars.
        for (let i = 0; i < 4; i++) {
          const sx = 30 + i * 88;
          const h = 44 + (i % 2) * 20;
          rect(ctx, sx, 224 - h, 14, h, "#3a140c");
          rect(ctx, sx + 3, 224 - h - 10, 8, 10, "#4f1c10");
          rect(ctx, sx + 5, 224 - h + 5, 3, h - 12, pulse > 0.5 ? "#ffab4d" : "#a84a1c");
          rect(ctx, sx - 2, 224 - h - 2, 18, 3, "#7a3418");
        }
        rect(ctx, 122, 24, 76, 5, "#3a140c");
        rect(ctx, 126, 29, 4, 36, "#3a140c");
        rect(ctx, 190, 29, 4, 36, "#3a140c");
        rect(ctx, 156, 30, 8, 14, pulse > 0.5 ? "#ffe27a" : "#ff7a3a");
      } else {
        for (let i = 0; i < 5; i++) {
          const sx = 16 + i * 68;
          const h = 22 + (i % 3) * 12;
          rect(ctx, sx, 224 - h, 10, h, "#2a100c");
          rect(ctx, sx + 2, 224 - h - 8, 6, 8, "#3a170e");
          rect(ctx, sx + 4, 224 - h + 3, 2, h - 8, pulse > 0.5 ? "#ffab4d" : "#8a3a18");
          rect(ctx, sx - 2, 224 - h - 2, 14, 3, "#4f1c12");
        }
      }
      for (const c of background.cells) {
        const cx = Math.round(c.x);
        const cy = Math.round(c.y);
        const glow = Math.sin(t * 1.8 + c.phase) > 0.4;
        rect(ctx, cx, cy, 10, 10, glow ? "#5a2410" : "#2a120c");
        rect(ctx, cx + 2, cy + 2, 6, 6, glow ? "#ff8a4a" : "#7a3418");
        if (glow) rect(ctx, cx + 4, cy + 4, 2, 2, "#ffe27a");
      }
      rect(ctx, 0, 224, W, 16, "#180a08");
    } else {
      // Obsidian Hive: eclipse halo, obsidian spires, violet rune cells.
      const px = idx === 9 ? 268 : idx === 10 ? 56 : 282;
      const py = idx === 9 ? 92 : idx === 10 ? 88 : 94;
      const pr = idx === 11 ? 40 : 34;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6 + idx);
      ctx.save();
      ctx.fillStyle = "#1c0e36";
      ctx.beginPath();
      ctx.arc(px, py, pr + 7, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planet;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, TAU);
      ctx.fill();
      ctx.fillStyle = th.planetInner;
      ctx.beginPath();
      ctx.arc(px - 5, py - 5, pr - 9, 0, TAU);
      ctx.fill();
      ctx.restore();
      rect(ctx, px - pr - 4, py - 2, 6, 4, th.planetEdge);
      rect(ctx, px + pr - 2, py - 2, 6, 4, th.planetEdge);
      rect(ctx, px - pr + 6, py - 6, pr * 2 - 12, 3, th.planetEdge);
      rect(ctx, px - 9, py + 8, 18, 3, "#6a3aa0");
      rect(ctx, px - 3, py - 3, 6, 6, pulse > 0.5 ? "#ff9cf0" : "#8a4ac8");
      rect(ctx, px - 1, py - 1, 2, 2, "#ffffff");
      if (idx === 11) {
        // First Hive: the Overmind's arch pulses behind the throne.
        for (let i = 0; i < 4; i++) {
          const sx = 22 + i * 92;
          const h = 54 + (i % 2) * 24;
          rect(ctx, sx, 224 - h, 12, h, "#1a0c34");
          rect(ctx, sx + 2, 224 - h - 12, 8, 12, "#2a1650");
          rect(ctx, sx + 5, 224 - h + 6, 2, h - 16, pulse > 0.5 ? "#c9a4ff" : "#5a3a9a");
          rect(ctx, sx - 2, 224 - h - 2, 16, 3, "#3a2068");
        }
        rect(ctx, 126, 26, 68, 5, "#2a1650");
        rect(ctx, 130, 31, 4, 28, "#2a1650");
        rect(ctx, 186, 31, 4, 28, "#2a1650");
        rect(ctx, 154, 36, 12, 7, pulse > 0.5 ? "#ff9cf0" : "#8a3a90");
        rect(ctx, 158, 38, 4, 3, "#ffffff");
      } else {
        for (let i = 0; i < 4; i++) {
          const sx = 24 + i * 88;
          const h = 30 + (i % 2) * 18;
          rect(ctx, sx, 224 - h, 9, h, "#1a0c34");
          rect(ctx, sx + 1, 224 - h - 10, 7, 10, "#2a1650");
          rect(ctx, sx + 3, 224 - h + 4, 3, h - 10, pulse > 0.5 ? "#c9a4ff" : "#4a2a78");
          rect(ctx, sx - 2, 224 - h - 2, 13, 3, "#35205e");
        }
      }
      for (const c of background.cells) {
        const cx = Math.round(c.x);
        const cy = Math.round(c.y);
        const glow = Math.sin(t * 2 + c.phase) > 0.45;
        rect(ctx, cx + 4, cy, 4, 10, glow ? "#3a2a70" : "#221840");
        rect(ctx, cx, cy + 4, 12, 3, glow ? "#3a2a70" : "#221840");
        rect(ctx, cx + 3, cy + 3, 6, 2, glow ? "#c9a4ff" : "#5a4a90");
      }
      rect(ctx, 0, 224, W, 16, "#0a0618");
    }

    for (const s of background.stars) {
      const tw = Math.sin(t * 2 + s.phase) > -0.45;
      if (!tw) continue;
      rect(ctx, Math.round(s.x), Math.round(s.y), s.size, s.size, s.color);
    }
    for (const m of background.motes || []) {
      if (Math.sin(t * 3 + m.phase) <= -0.6) continue;
      rect(ctx, Math.round(m.x), Math.round(m.y), m.size, m.size, m.color);
    }

    if (!inTitle) {
      rect(ctx, 0, 166, W, 1, th.guide);
      for (let i = 0; i < 20; i++) {
        rect(ctx, i * 16 + 2, 166, 4, 1, th.guideDash);
      }
    }
  };

  const drawPickups = (ctx) => {
    for (const p of pickups) {
      const pu = POWERUPS[p.type];
      const x = Math.round(p.x);
      const y = Math.round(p.y);
      const pulse = Math.floor(elapsed * 8 + p.phase) % 2 === 0;
      rect(ctx, x - 8, y - 3, 2, 6, pu.glow);
      rect(ctx, x + 6, y - 3, 2, 6, pu.glow);
      rect(ctx, x - 3, y - 8, 6, 2, pu.glow);
      rect(ctx, x - 3, y + 6, 6, 2, pu.glow);
      rect(ctx, x - 6, y - 6, 12, 12, "#0c1220");
      rect(ctx, x - 5, y - 5, 10, 10, pu.dark);
      rect(ctx, x - 4, y - 4, 8, 8, pu.color);
      if (pulse) rect(ctx, x - 4, y - 4, 8, 1, "#ffffff");
      text(ctx, pu.label, x, y - 4, {
        color: "#101624",
        size: pu.label.length > 1 ? 7 : 9,
        align: "center",
      });
    }
  };

  const drawHUD = (ctx) => {
    const th = levelDef.theme;
    rect(ctx, 0, 0, W, 18, th.hud);
    rect(ctx, 0, 17, W, 1, th.hudLine);
    text(ctx, `SCORE ${score}`, 6, 5, {
      color: doubleTimer > 0 ? "#ffe27a" : "#f4edcf",
      size: 8,
      align: "left",
    });
    text(
      ctx,
      `W${levelDef.world}-${levelDef.stage}${cycle > 1 ? ` · CYCLE ${cycle}` : ""}`,
      W / 2,
      5,
      {
        color: th.accent,
        size: 8,
        align: "center",
      },
    );
    for (let i = 0; i < START_LIVES; i++) {
      const lx = 276 + i * 12;
      const alive = i < lives;
      const c = alive ? "#7fe3ff" : "#2a354a";
      rect(ctx, lx, 6, 6, 5, c);
      rect(ctx, lx + 1, 4, 4, 2, alive ? "#c8f4ff" : "#2a354a");
      rect(ctx, lx + 2, 11, 2, 2, alive ? "#ff9b4a" : "#2a354a");
    }

    // Active power-up timers.
    const tags = [];
    if (twinTimer > 0) tags.push(["TWIN", twinTimer, POWERUPS.twin.color]);
    if (rapidTimer > 0) tags.push(["RAPID", rapidTimer, POWERUPS.rapid.color]);
    if (wingmanTimer > 0) tags.push(["WING", wingmanTimer, POWERUPS.wingman.color]);
    if (shieldTimer > 0) {
      tags.push([
        shieldCharges > 1 ? `SHLD x${shieldCharges}` : "SHLD",
        shieldTimer,
        POWERUPS.shield.color,
      ]);
    }
    if (doubleTimer > 0) tags.push(["x2", doubleTimer, POWERUPS.double.color]);
    if (slowTimer > 0) tags.push(["SLOW", slowTimer, POWERUPS.slow.color]);
    for (let i = 0; i < tags.length; i++) {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const tx = 6 + col * 104;
      const ty = 21 + row * 9;
      const tag = tags[i];
      rect(ctx, tx, ty, 100, 8, "rgba(8,12,24,0.72)");
      rect(ctx, tx, ty, 3, 8, tag[2]);
      text(ctx, `${tag[0]} ${Math.ceil(tag[1])}s`, tx + 6, ty + 1, {
        color: tag[2],
        size: 7,
        align: "left",
      });
    }

    // Boss health bar.
    if (boss && boss.alive) {
      const bx = 64;
      const by = 41;
      const bw = 192;
      const bh = 6;
      rect(ctx, bx - 2, by - 2, bw + 4, bh + 4, "#120a1c");
      rect(ctx, bx, by, bw, bh, "#2a1838");
      const ratio = Math.max(0, boss.hp / boss.maxHp);
      const pal = bossPalette(boss.variant, bossStage);
      const bc = pal.bar;
      rect(ctx, bx, by, Math.round(bw * ratio), bh, bc);
      const marks = boss.variant === "overmind" ? [0.25, 0.5, 0.75] : [0.33, 0.66];
      for (const m of marks) {
        rect(ctx, Math.round(bx + bw * m), by - 1, 1, bh + 2, "#ffe27a");
      }
      text(ctx, boss.name || "QUEEN HIVE", 6, 40, { color: bc, size: 7, align: "left" });
      text(ctx, `STG ${bossStage}`, W - 6, 40, { color: "#ffe27a", size: 7, align: "right" });
    }

    // Rival health bar.
    if (rival && rival.alive) {
      const bx = 64;
      const by = 41;
      const bw = 192;
      const bh = 6;
      const ratio = Math.max(0, rival.hp / rival.maxHp);
      const rv = rival.variant || "cryo";
      const rc = ratio <= 0.5
        ? (rv === "ember" ? "#ff8a4a" : rv === "prime" ? "#c9a4ff" : "#ff8fd0")
        : (rv === "ember" ? "#ffab4d" : rv === "prime" ? "#a8c8ff" : "#8ff2ff");
      rect(ctx, bx - 2, by - 2, bw + 4, bh + 4, "#081020");
      rect(ctx, bx, by, bw, bh, "#14304a");
      rect(ctx, bx, by, Math.round(bw * ratio), bh, rc);
      rect(ctx, Math.round(bx + bw * 0.5), by - 1, 1, bh + 2, "#ffe27a");
      text(ctx, rival.name, 6, 40, { color: rc, size: 7, align: "left" });
      text(ctx, ratio <= 0.5 ? "ENRAGED" : "RIVAL", W - 6, 40, {
        color: "#ffe27a", size: 7, align: "right",
      });
    }

    // Worlds 2-4 B verb readiness chip.
    if (levelDef.world >= 2) {
      const sp = stingProfile();
      const ready = stingCd <= 0;
      const col = levelDef.world >= 4 ? "#c9a4ff" : levelDef.world === 3 ? "#ffab4d" : "#8ff2ff";
      rect(ctx, 6, 228, 92, 9, "rgba(6,14,26,0.76)");
      rect(ctx, 6, 228, 3, 9, ready ? col : "#345a70");
      text(ctx, ready ? `B ${sp.label} READY` : `B ${sp.label} ${stingCd.toFixed(1)}s`, 12, 229, {
        color: ready ? "#d8fbff" : "#7fa2b8",
        size: 7,
        align: "left",
      });
    }
  };

  const drawBanners = (ctx) => {
    const th = levelDef.theme;
    if (stagePhase === "intro") {
      rect(ctx, 24, 72, 272, 94, th.panel);
      rect(ctx, 24, 72, 272, 1, th.accent);
      rect(ctx, 24, 165, 272, 1, th.accent);
      text(ctx, `W${levelDef.world}-${levelDef.stage}  ${levelDef.worldName}`, W / 2, 80, {
        color: th.gold, size: 8, align: "center",
      });
      text(ctx, levelDef.name, W / 2, 91, {
        color: "#ffffff", size: 18, align: "center",
      });
      text(ctx, levelDef.tagline, W / 2, 114, {
        color: th.accent, size: 8, align: "center",
      });
      text(ctx, levelDef.introLine, W / 2, 127, {
        color: "#cfe6ff", size: 7, align: "center",
      });
      if (levelDef.verbHint) {
        const blink = Math.floor(elapsed * 4) % 2 === 0;
        text(ctx, levelDef.verbHint, W / 2, 138, {
          color: blink ? "#e8fdff" : th.accent, size: 8, align: "center",
        });
      } else if (Math.floor(introTimer * 4) % 2 === 0) {
        text(ctx, "GET READY", W / 2, 138, {
          color: th.gold, size: 8, align: "center",
        });
      }
      if (cycle > 1) {
        const note =
          `CYCLE ${cycle}: ENEMY HP x${fmtMul(tuning.enemyHpMul)} · FIRE x${fmtMul(tuning.pressureMul)} · BONUS x${fmtMul(tuning.bonusMul)}`;
        text(ctx, note, W / 2, 148, {
          color: "#ffe27a", size: 6, align: "center",
        });
        text(ctx, "A / B SKIP", W / 2, 156, {
          color: "#7fa2c8", size: 6, align: "center",
        });
      } else {
        text(ctx, "A / B SKIP", W / 2, 149, {
          color: "#7fa2c8", size: 6, align: "center",
        });
      }
    } else if (stagePhase === "wavegap") {
      rect(ctx, 92, 96, 136, 46, th.panel);
      rect(ctx, 92, 96, 136, 1, th.accent);
      rect(ctx, 92, 141, 136, 1, th.accent);
      text(ctx, "WAVE CLEAR", W / 2, 105, {
        color: th.gold, size: 14, align: "center",
      });
      text(ctx, `NEXT: WAVE ${pendingWaveIndex + 1}`, W / 2, 124, {
        color: th.accent, size: 8, align: "center",
      });
    } else if (stagePhase === "levelclear") {
      const elapsedClear = STAGE_CLEAR_TIME - levelClearTimer;
      if (elapsedClear >= 0.26) {
        const nextDef = LEVEL_DEFS[Math.min(levelIndex + 1, NUM_LEVELS - 1)];
        rect(ctx, 26, 70, 268, 100, th.panel);
        rect(ctx, 26, 70, 268, 1, th.accent);
        rect(ctx, 26, 169, 268, 1, th.accent);
        text(ctx, "STAGE CLEAR", W / 2, 79, {
          color: th.gold, size: 16, align: "center",
        });
        text(ctx, `W${levelDef.world}-${levelDef.stage} · ${levelDef.name}`, W / 2, 99, {
          color: "#ffffff", size: 10, align: "center",
        });
        text(ctx, levelDef.clearLine, W / 2, 115, {
          color: "#cfe6ff", size: 7, align: "center",
        });
        text(ctx, `SCORE ${score} · STAGE BONUS +${levelClearBonus}`, W / 2, 130, {
          color: th.accent, size: 9, align: "center",
        });
        text(ctx, `NEXT: W${nextDef.world}-${nextDef.stage} ${nextDef.name}`, W / 2, 145, {
          color: th.gold, size: 7, align: "center",
        });
        if (elapsedClear >= CLEAR_SKIP_DELAY) {
          const blink = Math.floor(elapsed * 4) % 2 === 0;
          text(ctx, "A / B SKIP", W / 2, 156, {
            color: blink ? "#e8fdff" : "#5f8098", size: 7, align: "center",
          });
        } else {
          text(ctx, "STINGWING REGROUPING...", W / 2, 156, {
            color: "#7f9cc4", size: 6, align: "center",
          });
        }
      }
    } else if (
      stagePhase === "combat" && bannerTimer > 0 &&
      waveCfg && !waveCfg.boss && !waveCfg.rival
    ) {
      const color = bannerTimer > 0.4 ? th.gold : "#8f7a3a";
      text(ctx, `WAVE ${waveIndex + 1}/${levelDef.waves.length}`, W / 2, 148, {
        color, size: 10, align: "center",
      });
    }
    if (bossBannerTimer > 0 && boss && boss.alive) {
      const bc = bossPalette(boss.variant, 1).bar;
      text(ctx, boss.name || "QUEEN HIVE", W / 2, 112, {
        color: bc, size: 18, align: "center",
      });
    } else if (bossBannerTimer > 0 && rival && rival.alive) {
      const rc =
        rival.variant === "ember" ? "#ffab4d"
          : rival.variant === "prime" ? "#c9a4ff"
            : "#8ff2ff";
      text(ctx, rival.name, W / 2, 112, {
        color: rc, size: 18, align: "center",
      });
    }
    if (
      levelDef.verbHint &&
      stagePhase === "combat" &&
      verbPromptTimer > 0
    ) {
      const blink = Math.floor(elapsed * 4) % 2 === 0;
      const vcol =
        levelDef.world >= 4 ? "#c9a4ff" : levelDef.world === 3 ? "#ffab4d" : "#8ff2ff";
      rect(ctx, 34, 150, 252, 22, "rgba(6,14,26,0.84)");
      rect(ctx, 34, 150, 2, 22, vcol);
      text(ctx, levelDef.verbPromptTitle || "NEW: B STING BURST", W / 2, 154, {
        color: blink ? "#e8fdff" : vcol, size: 8, align: "center",
      });
      text(
        ctx,
        levelDef.verbPromptSub || "SHATTER NEARBY SHOTS & SWARM - A ALONE STILL CLEARS",
        W / 2,
        164,
        { color: "#9fc8d8", size: 6, align: "center" },
      );
    }
  };

  const drawWorldClear = (ctx) => {
    const cfg = WORLD_CLEAR_DEFS[levelDef.world] || WORLD_CLEAR_DEFS[1];
    const storyLines = wrapLines(cfg.text, 50);
    const elapsedClear = WORLD1_CLEAR_TIME - worldClearTimer;
    rect(ctx, 0, 0, W, H, "rgba(4,6,18,0.78)");
    rect(ctx, 20, 22, 280, 196, "rgba(8,12,28,0.92)");
    rect(ctx, 20, 22, 280, 1, "#ffe27a");
    rect(ctx, 20, 217, 280, 1, "#ffe27a");
    text(ctx, cfg.title, W / 2, 32, {
      color: "#ffe27a", size: cfg.title.length > 16 ? 18 : 22, align: "center",
    });
    text(ctx, cfg.subtitle, W / 2, 58, {
      color: cfg.subtitleColor, size: 9, align: "center",
    });
    for (let i = 0; i < Math.min(6, storyLines.length); i++) {
      text(ctx, storyLines[i], W / 2, 74 + i * 12, {
        color: i === storyLines.length - 1 ? cfg.lastLineColor : "#e6f4ff",
        size: 9,
        align: "center",
      });
    }
    text(ctx, `SCORE ${score}`, W / 2, 148, {
      color: "#ffe27a", size: 14, align: "center",
    });
    text(ctx, cfg.next, W / 2, 166, {
      color: cfg.nextColor, size: 9, align: "center",
    });
    if (elapsedClear >= CLEAR_SKIP_DELAY) {
      const blink = Math.floor(elapsed * 2.5) % 2 === 0;
      text(ctx, cfg.prompt, W / 2, 184, {
        color: blink ? "#e8fdff" : "#4f8098", size: 8, align: "center",
      });
    } else {
      text(ctx, cfg.waiting, W / 2, 184, {
        color: "#7f9cc4", size: 7, align: "center",
      });
    }
    drawStingwing(ctx, 160, 202, 1, 0, elapsed * 4, false, false);
  };

  const drawCampaignClear = (ctx) => {
    const elapsedClear = CAMPAIGN_CLEAR_TIME - campaignClearTimer;
    const next = nextCycle(cycle);
    const nextTuning = cycleTuning(next);
    const storyLines = wrapLines(ENDING_TEXT, 52);
    rect(ctx, 0, 0, W, H, "rgba(4,6,18,0.76)");
    rect(ctx, 16, 14, 288, 212, "rgba(8,12,28,0.94)");
    rect(ctx, 16, 14, 288, 1, "#ffe27a");
    rect(ctx, 16, 225, 288, 1, "#ffe27a");
    text(ctx, "HIVE OVERMIND SILENCED", W / 2, 22, {
      color: "#ffe27a", size: 15, align: "center",
    });
    text(ctx, "CAMPAIGN COMPLETE — OBSIDIAN HIVE", W / 2, 42, {
      color: "#ff9cf0", size: 8, align: "center",
    });
    for (let i = 0; i < Math.min(5, storyLines.length); i++) {
      text(ctx, storyLines[i], W / 2, 55 + i * 11, {
        color: i === storyLines.length - 1 ? "#c9a4ff" : "#e6f4ff",
        size: 8,
        align: "center",
      });
    }
    text(
      ctx,
      `SCORE ${score} · TIME ${Math.floor(totalTime)}s · LIVES ${lives}`,
      W / 2,
      114,
      { color: "#ffffff", size: 9, align: "center" },
    );
    text(ctx, `CLEAR BONUS +${levelClearBonus}`, W / 2, 129, {
      color: "#ffe27a", size: 8, align: "center",
    });
    text(ctx, `CYCLE ${cycle} CLEAR — NEXT: CYCLE ${next}`, W / 2, 146, {
      color: "#ffe27a", size: 10, align: "center",
    });
    text(
      ctx,
      `NEXT: ENEMY HP x${fmtMul(nextTuning.enemyHpMul)} · BONUSES x${fmtMul(nextTuning.bonusMul)}`,
      W / 2,
      162,
      { color: "#c9a4ff", size: 7, align: "center" },
    );
    if (elapsedClear >= CAMPAIGN_SKIP_DELAY) {
      const blink = Math.floor(elapsed * 4) % 2 === 0;
      text(ctx, `A / B SKIP — BEGIN CYCLE ${next}`, W / 2, 178, {
        color: blink ? "#e8fdff" : "#5f8098", size: 8, align: "center",
      });
    } else {
      text(ctx, "STINGWING ASCENDING — VICTORY CONFIRMED", W / 2, 178, {
        color: "#7f9cc4", size: 7, align: "center",
      });
    }
    drawStingwing(ctx, 160, 203, 1, 0, elapsed * 4, false, false);
  };

  const drawWon = (ctx) => {
    const storyLines = wrapLines(ENDING_TEXT, 50);
    const next = nextCycle(cycle);
    const nextTuning = cycleTuning(next);
    rect(ctx, 0, 0, W, H, "rgba(4,6,18,0.78)");
    rect(ctx, 20, 22, 280, 196, "rgba(8,12,28,0.92)");
    rect(ctx, 20, 22, 280, 1, "#ffe27a");
    rect(ctx, 20, 217, 280, 1, "#ffe27a");
    text(ctx, "HIVE OVERMIND SILENCED", W / 2, 32, {
      color: "#ffe27a", size: 16, align: "center",
    });
    text(ctx, "CAMPAIGN COMPLETE — OBSIDIAN HIVE", W / 2, 54, {
      color: "#ff9cf0", size: 9, align: "center",
    });
    for (let i = 0; i < Math.min(5, storyLines.length); i++) {
      text(ctx, storyLines[i], W / 2, 72 + i * 11, {
        color: i === storyLines.length - 1 ? "#c9a4ff" : "#e6f4ff",
        size: 8,
        align: "center",
      });
    }
    text(ctx, `FINAL SCORE ${score}`, W / 2, 134, {
      color: "#ffe27a", size: 14, align: "center",
    });
    text(
      ctx,
      `TIME ${Math.floor(totalTime)}s · LIVES ${lives} · CYCLE ${cycle}`,
      W / 2,
      151,
      { color: "#9fe1ff", size: 8, align: "center" },
    );
    text(
      ctx,
      `CYCLE ${cycle} CLEAR — NEXT: CYCLE ${next}`,
      W / 2,
      166,
      { color: "#ffe27a", size: 8, align: "center" },
    );
    text(
      ctx,
      `NEXT: CYCLE ${next} — ENEMY HP x${fmtMul(nextTuning.enemyHpMul)} · BONUSES x${fmtMul(nextTuning.bonusMul)}`,
      W / 2,
      180,
      { color: "#c9a4ff", size: 7, align: "center" },
    );
    drawStingwing(ctx, 160, 201, 1, 0, elapsed * 4, false, false);
  };

  const drawOver = (ctx) => {
    rect(ctx, 0, 0, W, H, "rgba(10,4,12,0.62)");
    rect(ctx, 34, 76, 252, 90, "rgba(12,8,22,0.9)");
    rect(ctx, 34, 76, 252, 1, "#ff6a7a");
    rect(ctx, 34, 165, 252, 1, "#ff6a7a");
    text(ctx, "STINGWING LOST", W / 2, 88, {
      color: "#ff8a9a", size: 18, align: "center",
    });
    let l1;
    let l2;
    if (levelDef.world === 4) {
      l1 = "The Obsidian brood overwhelms the squadron.";
      l2 = "The First Hive keeps its Overmind — for now.";
    } else if (levelDef.world === 3) {
      l1 = "The Cinder brood melts the squadron.";
      l2 = "The Molten Throne keeps its Empress — for now.";
    } else if (levelDef.world === 2) {
      l1 = "The Cryo brood overwhelms the squadron.";
      l2 = "The glass hive keeps its Matriarch — for now.";
    } else if (levelIndex === 2) {
      l1 = "The Queen's brood overwhelms the squadron.";
      l2 = "The Hive keeps its Nest — for now.";
    } else {
      l1 = "The Hive breaks the Stingwing line.";
      l2 = "The Outer Drift falls dark.";
    }
    text(ctx, l1, W / 2, 114, { color: "#e6f4ff", size: 8, align: "center" });
    text(ctx, l2, W / 2, 127, { color: "#e6f4ff", size: 8, align: "center" });
    text(
      ctx,
      `SCORE ${score}  ·  W${levelDef.world}-${levelDef.stage}${cycle > 1 ? `  ·  CYCLE ${cycle}` : ""}`,
      W / 2,
      146,
      { color: "#ffe27a", size: 8, align: "center" },
    );
  };

  const drawLogoCentered = (ctx, str, y, scale, colors) => {
    const glyphW = 5 * scale;
    const gap = Math.floor(scale * 0.6);
    const spaceW = 2 * scale;
    let total = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === " ") total += spaceW;
      else total += glyphW + gap;
    }
    total -= gap;
    let cx = Math.round((W - total) / 2);
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === " ") {
        cx += spaceW;
        continue;
      }
      const g = LOGO_GLYPHS[ch];
      if (!g) {
        cx += glyphW + gap;
        continue;
      }
      for (let r = 0; r < g.length; r++) {
        const row = g[r];
        for (let c = 0; c < row.length; c++) {
          if (row[c] !== "1") continue;
          rect(ctx, cx + c * scale + 2, y + r * scale + 2, scale, scale, "#170e30");
          rect(ctx, cx + c * scale, y + r * scale, scale, scale, colors[Math.min(r, colors.length - 1)]);
        }
      }
      cx += glyphW + gap;
    }
  };

  const titleInsect = (kind, x, y, scale, phase) => ({
    kind,
    def: ENEMY_DEFS[kind],
    x,
    y,
    scale,
    phase,
    state: "formation",
    hp: 1,
    maxHp: 1,
    hitFlash: 0,
    shieldFlash: 0,
  });

  const drawTitle = (ctx) => {
    const th = LEVEL_DEFS[0].theme;
    drawBackground(ctx, 0, titleTime, true);

    // Hive moon silhouette behind the scene.
    const pulse = Math.floor(titleTime * 2) % 2 === 0;
    rect(ctx, 226, 86, 52, 42, "#1a0c2e");
    rect(ctx, 222, 92, 60, 30, "#1a0c2e");
    rect(ctx, 232, 84, 40, 46, "#1a0c2e");
    rect(ctx, 232, 92, 14, 10, "#2c1448");
    rect(ctx, 258, 90, 12, 10, "#2c1448");
    rect(ctx, 244, 104, 16, 8, "#2c1448");
    rect(ctx, 236, 110, 12, 8, "#2c1448");
    rect(ctx, 260, 110, 12, 8, "#2c1448");
    const eyeCol = pulse ? "#ff6ad5" : "#c54bb0";
    rect(ctx, 238, 100, 28, 6, eyeCol);
    rect(ctx, 245, 97, 14, 12, "#1a0c2e");
    rect(ctx, 249, 98, 6, 10, eyeCol);
    rect(ctx, 250, 100, 2, 5, "#3a1240");

    // Tracer fire between ship and swarm.
    for (let i = 0; i < 4; i++) {
      const tx = 94 + i * 20;
      const ty = 86 + Math.round(Math.sin(titleTime * 8 + i) * 2);
      rect(ctx, tx, ty, 8, 2, "#ffe27a");
      rect(ctx, tx + 2, ty, 4, 1, "#ffffff");
    }

    // Stingwing hero ship.
    drawStingwing(ctx, 60, 108 + Math.round(Math.sin(titleTime * 2.2) * 2), 2, 0, titleTime * 4, false, false);

    // Swarm trio + scout.
    drawInsect(ctx, titleInsect("hornet", 190, 86 + Math.round(Math.sin(titleTime * 2.6) * 2), 2, 0.2), titleTime);
    drawInsect(ctx, titleInsect("beetle", 236, 108 + Math.round(Math.sin(titleTime * 2.2 + 1.4) * 2), 2, 1.1), titleTime);
    drawInsect(ctx, titleInsect("moth", 278, 84 + Math.round(Math.sin(titleTime * 2.4 + 2.5) * 2), 2, 2.0), titleTime);
    drawInsect(ctx, titleInsect("scout", 154, 122 + Math.round(Math.sin(titleTime * 3.1) * 2), 1, 0.7), titleTime);

    // Logo.
    drawLogoCentered(ctx, "STAR SWARM", 14, 4, ["#f4fdff", "#aef0ff", "#67cfff", "#8a8cff", "#d48cff"]);

    // Sparkles around the logo.
    const sparks = [[44, 18], [276, 20], [36, 34], [286, 34], [108, 10], [214, 10]];
    for (let i = 0; i < sparks.length; i++) {
      if (Math.sin(titleTime * 3 + i * 1.3) > 0.1) {
        const sx = sparks[i][0];
        const sy = sparks[i][1];
        rect(ctx, sx - 1, sy, 3, 1, "#ffe27a");
        rect(ctx, sx, sy - 1, 1, 3, "#ffe27a");
      }
    }

    text(ctx, "STINGWING SQUADRON vs THE HIVE", W / 2, 44, {
      color: "#ffe27a", size: 9, align: "center",
    });
    rect(ctx, 70, 56, 180, 1, "#2a4370");
    {
      const titleTuning = tuning;
      const tierLabel = tierLabelForCycle(cycle);
      rect(ctx, 30, 59, 260, 11, "rgba(8,14,30,0.82)");
      rect(ctx, 30, 59, 260, 1, "#8ff2ff");
      text(
        ctx,
        `TIER ${tierLabel} · CYCLE ${cycle} — HP x${fmtMul(titleTuning.enemyHpMul)} · FIRE x${fmtMul(titleTuning.pressureMul)} · BONUS x${fmtMul(titleTuning.bonusMul)}`,
        W / 2,
        62,
        { color: "#ffe27a", size: 6, align: "center" },
      );
    }

    // Story and controls.
    text(ctx, "The Hive swallowed the Outer Drift and froze the Cryo Comb.", W / 2, 130, {
      color: "#cfe6ff", size: 7, align: "center",
    });
    text(ctx, "Beyond them burn the Cinder Foundry and the First Hive.", W / 2, 139, {
      color: "#cfe6ff", size: 7, align: "center",
    });
    text(ctx, "D-PAD MOVE · A FIRE · B STING (WORLDS 2-4)", W / 2, 149, {
      color: "#9fe1ff", size: 7, align: "center",
    });

    // Wave 3.5 tier selector: four tiers with cleared/stars/lock/Ascend state.
    const tierBoxY = 157;
    const tierBoxW = 68;
    const tierBoxH = 27;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const bx = 16 + i * (tierBoxW + 4);
      const selected = tier.key === selectedTierKey;
      const unlocked = isTierUnlocked(tier.key, tierProgress);
      const cleared = tierProgress.cleared.includes(tier.key);
      const bg = selected ? "#14304a" : "#081226";
      const border = selected ? "#8ff2ff" : unlocked ? "#2a5a7a" : "#353247";
      rect(ctx, bx, tierBoxY, tierBoxW, tierBoxH, bg);
      rect(ctx, bx, tierBoxY, tierBoxW, 1, border);
      rect(ctx, bx, tierBoxY + tierBoxH - 1, tierBoxW, 1, border);
      rect(ctx, bx, tierBoxY, 1, tierBoxH, border);
      rect(ctx, bx + tierBoxW - 1, tierBoxY, 1, tierBoxH, border);
      text(
        ctx,
        `${selected ? ">" : " "}${tier.name}`,
        bx + tierBoxW / 2,
        tierBoxY + 3,
        {
          color: selected ? "#e8fdff" : unlocked ? "#bfe6ff" : "#66708c",
          size: 7,
          align: "center",
        },
      );
      let statusLine;
      let statusColor;
      if (!unlocked) {
        statusLine = "LOCKED";
        statusColor = "#8a7078";
      } else if (tier.key === ASCEND_TIER.key) {
        statusLine = `BEST ${tierProgress.highestAscend} · N${ascendStartCycle(tierProgress)}`;
        statusColor = "#ffcf5c";
      } else if (cleared) {
        statusLine = "★ CLEARED";
        statusColor = "#ffe27a";
      } else {
        statusLine = "☆ OPEN";
        statusColor = "#9fe1ff";
      }
      text(ctx, statusLine, bx + tierBoxW / 2, tierBoxY + 13, {
        color: statusColor,
        size: 6,
        align: "center",
      });
    }

    const blink = Math.floor(titleTime * 2) % 2 === 0;
    if (restoredCheckpoint) {
      const cp = restoredCheckpoint;
      const cpDef = LEVEL_DEFS[cp.level - 1] || LEVEL_DEFS[0];
      const selContinue = titleMenuSel === "continue";
      rect(ctx, 46, 187, 228, 12, selContinue ? "#14304a" : "#081226");
      rect(ctx, 46, 187, 228, 1, selContinue ? "#8ff2ff" : "#1d3a57");
      text(
        ctx,
        `${selContinue ? ">" : " "} CONTINUE  ${tierLabelForCycle(cp.cycle)} · CYCLE ${cp.cycle}  W${cp.world}-${cp.stage} ${cpDef.name}`,
        W / 2,
        190,
        { color: selContinue ? "#e8fdff" : "#7f9cc4", size: 6, align: "center" },
      );
      rect(ctx, 46, 201, 228, 12, !selContinue ? "#14304a" : "#081226");
      rect(ctx, 46, 201, 228, 1, !selContinue ? "#8ff2ff" : "#1d3a57");
      text(
        ctx,
        `${!selContinue ? ">" : " "} NEW RUN  ${tierLabelForCycle(cycle)} · CYCLE ${cycle} FROM OUTER DRIFT`,
        W / 2,
        204,
        { color: !selContinue ? "#e8fdff" : "#7f9cc4", size: 6, align: "center" },
      );
      text(ctx, "PRESS A / START · LEFT/RIGHT TIER · UP/DOWN RUN", W / 2, 218, {
        color: blink ? "#ffe27a" : "#8f7a3a", size: 7, align: "center",
      });
      text(ctx, "STAR SWARM", W / 2, 230, { color: "#415a80", size: 6, align: "center" });
    } else {
      text(ctx, "12 STAGES · 4 WORLDS · 6 POWER-UPS · 3 LIVES", W / 2, 190, {
        color: "#7fa2c8", size: 7, align: "center",
      });
      text(ctx, "PRESS A / START · LEFT/RIGHT TIER", W / 2, 207, {
        color: blink ? "#ffe27a" : "#8f7a3a", size: 12, align: "center",
      });
      text(ctx, "STAR SWARM", W / 2, 228, { color: "#415a80", size: 7, align: "center" });
    }
  };

  const drawScene = (ctx) => {
    if (state === "playing" && stagePhase === "worldclear") {
      drawBackground(ctx, levelIndex, elapsed, false);
      drawClearOriginFx(ctx);
      drawWorldClear(ctx);
      return;
    }
    if (state === "playing" && stagePhase === "campaignclear") {
      drawBackground(ctx, levelIndex, elapsed, false);
      drawClearOriginFx(ctx);
      drawCampaignClear(ctx);
      return;
    }
    drawBackground(ctx, levelIndex, elapsed, false);
    if (stagePhase === "levelclear") drawClearOriginFx(ctx);

    if (boss && boss.alive) drawQueen(ctx, boss, elapsed);
    if (rival && rival.alive) drawRival(ctx, rival, elapsed);
    for (const e of enemies) {
      if (e.alive) drawInsect(ctx, e, elapsed);
    }

    // Player bullets.
    for (const b of pBullets) {
      const bx = Math.round(b.x);
      const by = Math.round(b.y);
      if (b.tone === "wing") {
        rect(ctx, bx - 1, by - 3, 2, 6, "#9dff8a");
        rect(ctx, bx - 1, by - 1, 2, 2, "#ffffff");
      } else {
        rect(ctx, bx - 1, by - 4, 2, 7, "#ffe27a");
        rect(ctx, bx - 1, by - 1, 2, 3, "#ffffff");
        rect(ctx, bx - 2, by - 2, 1, 3, "rgba(255,220,120,0.45)");
        rect(ctx, bx + 1, by - 2, 1, 3, "rgba(255,220,120,0.45)");
        if (b.tone === "twin") rect(ctx, bx - 2, by - 3, 4, 1, "#bff6ff");
      }
    }

    // Enemy bullets take each world's brood palette.
    const shotWorld = levelDef.world;
    for (const eb of eBullets) {
      const ex = Math.round(eb.x);
      const ey = Math.round(eb.y);
      let c;
      let core;
      if (shotWorld === 2) {
        c = eb.tone === "orb" ? "#8ff2ff" : "#6fb8ff";
        core = "#f0fdff";
      } else if (shotWorld === 3) {
        c = eb.tone === "orb" ? "#ffab4d" : "#ff6a3a";
        core = "#fff3c4";
      } else if (shotWorld >= 4) {
        c = eb.tone === "orb" ? "#c9a4ff" : "#ff6ad5";
        core = "#f8e8ff";
      } else {
        c = eb.tone === "orb" ? "#ff6ad5" : "#ff5a7a";
        core = eb.tone === "orb" ? "#ffe6ff" : "#ffe1e8";
      }
      rect(ctx, ex - 2, ey - 2, 4, 4, c);
      rect(ctx, ex - 1, ey - 3, 2, 6, c);
      rect(ctx, ex - 3, ey - 1, 6, 2, c);
      rect(ctx, ex - 1, ey - 1, 2, 2, core);
    }

    drawPickups(ctx);
    drawPlayer(ctx);

    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }
    for (const f of floaters) {
      text(ctx, f.label, Math.round(f.x), Math.round(f.y), {
        color: f.color,
        size: 8,
        align: "center",
      });
    }

    if (state === "won") {
      drawWon(ctx);
      return;
    }
    if (state === "over") {
      drawOver(ctx);
      return;
    }

    drawHUD(ctx);
    drawBanners(ctx);
    if (playerBeat) drawPlayerBeatFx(ctx);

    if (slowTimer > 0) {
      const col = Math.floor(elapsed * 8) % 2 === 0 ? "#d39bff" : "#8a5ac8";
      rect(ctx, 4, 170, 8, 1, col);
      rect(ctx, W - 12, 170, 8, 1, col);
      rect(ctx, 4, 236, 8, 1, col);
      rect(ctx, W - 12, 236, 8, 1, col);
    }
    if (invuln > 0 && state === "playing") {
      const a = Math.floor(elapsed * 10) % 2 === 0;
      if (a) {
        rect(ctx, 0, 18, W, 1, "#4f9fd8");
        rect(ctx, 0, 239, W, 1, "#4f9fd8");
      }
    }
  };

  const render = (ctx, alpha) => {
    void alpha;
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    let shakeX = 0;
    let shakeY = 0;
    if (playerBeat && playerBeat.shakeTimer > 0) {
      const mag = 4 * Math.min(1, playerBeat.shakeTimer / SHAKE_TIME);
      shakeX = Math.round(Math.sin(elapsed * 93) * mag);
      shakeY = Math.round(Math.cos(elapsed * 71) * mag);
    }
    if (shakeX || shakeY) {
      clear(ctx, levelDef.theme.bg);
      ctx.save();
      ctx.translate(shakeX, shakeY);
      drawScene(ctx);
      ctx.restore();
      return;
    }
    drawScene(ctx);
  };

  const getState = () => {
    let label = "";
    if (state === "title") {
      label = "STINGWING SQUADRON";
    } else if (state === "playing") {
      if (stagePhase === "dying") {
        label = "SHIP LOST — RESPAWNING";
      } else if (stagePhase === "defeat") {
        label = "STINGWING DOWN";
      } else if (stagePhase === "campaignclear") {
        label = `CYCLE ${cycle} CLEAR`;
      } else if (stagePhase === "worldclear") {
        label = `WORLD ${levelDef.world} CLEAR`;
      } else if (stagePhase === "levelclear") {
        label = "STAGE CLEAR";
      } else if (rival && rival.alive) {
        label = `RIVAL: ${rival.name}`;
      } else if (boss && boss.alive) {
        label = `${boss.name || "QUEEN HIVE"} STAGE ${bossStage}`;
      } else if (stagePhase === "intro") {
        label = `W${levelDef.world}-${levelDef.stage} ${levelDef.name}`;
      } else if (waveCfg && (waveCfg.boss || waveCfg.rival)) {
        label = `W${levelDef.world}-${levelDef.stage} ${levelDef.name}`;
      } else {
        const total = levelDef.waves.length;
        label = `W${levelDef.world}-${levelDef.stage} · WAVE ${Math.min(waveIndex + 1, total)}/${total}`;
      }
    } else if (state === "won") {
      label = "HIVE OVERMIND SILENCED";
    } else {
      label = "STINGWING LOST";
    }
    return {
      state,
      score,
      level: levelIndex + 1,
      levels: NUM_LEVELS,
      world: levelDef.world,
      stage: levelDef.stage,
      worldName: levelDef.worldName,
      stageName: levelDef.name,
      lives,
      time: Math.round(totalTime),
      label,
      message: message || "",
      phase: stagePhase,
      cycle,
      tier: tierKeyForCycle(cycle),
      tierKey: tierKeyForCycle(cycle),
      tierLabel: tierLabelForCycle(cycle),
      verbReady: levelDef.world >= 4
        ? "nova"
        : levelDef.world === 3
          ? "temper"
          : levelDef.world === 2
            ? "sting"
            : null,
      checkpointAvailable: Boolean(
        state === "title"
          ? restoredCheckpoint
          : state === "won"
            ? winCheckpoint
            : stageCheckpoint,
      ),
    };
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return restoredCheckpoint ? { ...restoredCheckpoint } : null;
    }
    if (state === "won") {
      return winCheckpoint ? { ...winCheckpoint } : null;
    }
    if (state === "playing" && stagePhase === "campaignclear" && winCheckpoint) {
      return { ...winCheckpoint };
    }
    return stageCheckpoint ? { ...stageCheckpoint } : null;
  };

  reset(seed, { checkpoint, progress });

  return { reset, startRun, update, render, getState, getCheckpoint };
}
