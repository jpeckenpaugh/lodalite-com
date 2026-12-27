// LDL-019 Dust Circuit
// Outlaw racer Rivet rides the Cinder Dirt Circuit (World 1), chases Baron
// Slag through the Copper Mesa Grand Prix (World 2), battles Baroness Rime in
// the frozen Aurora Ice Rally (World 3), and faces a storm-soaked rematch in
// the Tempest Coast Grand Prix (World 4). Includes optional B Clutch and X
// Aero Tuck verbs plus endless Cycles.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  TIERS,
  TIER_KEYS,
  ascendStartCycle,
  isTierUnlocked,
  normalizeProgress,
  standardTierCycle,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const W = VIRTUAL_WIDTH;
const H = VIRTUAL_HEIGHT;
const SAMPLE_STEP = 2;
const START_X = 60;
const LEVELS = 12;
const MAX_CYCLES = 99;
const GRAVITY = 560;
const BASE_MAX_SPEED = 152;
const BOOST_MAX_SPEED = 234;
const OVERHEAT_MAX_SPEED = 82;
const BASE_LIVES = 3;

// Dramatic beat timing (seconds). Simulation stays frozen / readable during
// these phases; A/B may skip only after the short guard delay.
const CRASH_BEAT_TIME = 1.05;
const CRASH_SKIP_DELAY = 0.35;
const DEFEAT_BEAT_TIME = 1.65;
const DEFEAT_SKIP_DELAY = 0.5;
const CLEAR_BEAT_TIME = 2.6;
const CLEAR_SKIP_DELAY = 0.4;
const WORLD_CLEAR_BEAT_TIME = 3.2;
const WORLD_CLEAR_SKIP_DELAY = 0.45;
const CHAMPION_BEAT_TIME = 3.8;
const CHAMPION_SKIP_DELAY = 0.9;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const wrap = (v, span) => ((v % span) + span) % span;

// ---------------------------------------------------------------------------
// Courses
// ---------------------------------------------------------------------------

function makeTerrain(segments, terrainMax) {
  const count = Math.floor(terrainMax / SAMPLE_STEP) + 1;
  const arr = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const x = i * SAMPLE_STEP;
    let y = segments[0].y0;
    for (const seg of segments) {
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
}

function defineCourse(def) {
  return { ...def, terrain: makeTerrain(def.segments, def.terrainMax) };
}

function courseSegments(nodes) {
  const segs = [];
  for (let i = 0; i < nodes.length - 1; i += 1) {
    const a = nodes[i];
    const b = nodes[i + 1];
    segs.push({
      type: b[2] || "smooth",
      x0: a[0],
      x1: b[0],
      y0: a[1],
      y1: b[1],
    });
  }
  return segs;
}

const COURSES = [
  defineCourse({
    id: "foundry",
    world: 1,
    stage: 1,
    name: "FOUNDRY LOOP",
    tagline: "SUNSET WARM-UP ON THE OLD SLAG ROAD",
    story: "Warm up Rivet's bike on the foundry slag road. Beat the clock and pass two rivals.",
    hazardLine: "Gentle hills - 2 rivals - Boost gates - Pickups",
    targetTime: 48,
    finishX: 3500,
    terrainMax: 3850,
    theme: "foundry",
    weather: { rain: false, storm: false, lightning: false, slick: 1, wind: 0 },
    segments: [
      { type: "smooth", x0: 0, x1: 260, y0: 192, y1: 192 },
      { type: "smooth", x0: 260, x1: 440, y0: 192, y1: 202 },
      { type: "smooth", x0: 440, x1: 620, y0: 202, y1: 178 },
      { type: "smooth", x0: 620, x1: 800, y0: 178, y1: 200 },
      { type: "smooth", x0: 800, x1: 940, y0: 200, y1: 200 },
      { type: "linear", x0: 940, x1: 1060, y0: 200, y1: 166 },
      { type: "linear", x0: 1060, x1: 1062, y0: 166, y1: 204 },
      { type: "smooth", x0: 1062, x1: 1250, y0: 204, y1: 196 },
      { type: "smooth", x0: 1250, x1: 1440, y0: 196, y1: 180 },
      { type: "smooth", x0: 1440, x1: 1640, y0: 180, y1: 204 },
      { type: "smooth", x0: 1640, x1: 1770, y0: 204, y1: 198 },
      { type: "linear", x0: 1770, x1: 1890, y0: 198, y1: 164 },
      { type: "linear", x0: 1890, x1: 1892, y0: 164, y1: 202 },
      { type: "smooth", x0: 1892, x1: 2100, y0: 202, y1: 194 },
      { type: "smooth", x0: 2100, x1: 2300, y0: 194, y1: 172 },
      { type: "smooth", x0: 2300, x1: 2520, y0: 172, y1: 202 },
      { type: "smooth", x0: 2520, x1: 2680, y0: 202, y1: 196 },
      { type: "linear", x0: 2680, x1: 2810, y0: 196, y1: 160 },
      { type: "linear", x0: 2810, x1: 2812, y0: 160, y1: 202 },
      { type: "smooth", x0: 2812, x1: 3040, y0: 202, y1: 194 },
      { type: "smooth", x0: 3040, x1: 3240, y0: 194, y1: 184 },
      { type: "smooth", x0: 3240, x1: 3500, y0: 184, y1: 192 },
      { type: "smooth", x0: 3500, x1: 3850, y0: 192, y1: 192 },
    ],
    zones: [
      { type: "sand", x0: 700, x1: 790 },
      { type: "sand", x0: 2960, x1: 3050 },
    ],
    rocks: [
      { x: 1210, size: 5 },
      { x: 2620, size: 5 },
    ],
    pickups: [
      { x: 860, type: "cool" },
      { x: 1530, type: "nitro" },
      { x: 2050, type: "wrench" },
      { x: 2420, type: "x2" },
      { x: 3180, type: "time" },
    ],
    gates: [{ x: 1340 }, { x: 2940 }],
    rivals: [
      { name: "SPARKS", color: "#ffd23f", accent: "#8a5a12", speed: 98, start: 120 },
      { name: "DINGO", color: "#8bd450", accent: "#2f6a24", speed: 108, start: 162 },
    ],
  }),
  defineCourse({
    id: "gulch",
    world: 1,
    stage: 2,
    name: "GULCH RUN",
    tagline: "STEEP CLIFFS, RAIN-SLICK MUD AND FOUR RIVALS",
    story: "Rain has turned the gulch to slick clay. Pick your jumps and watch the oil.",
    hazardLine: "Cliffs - Mud - Oil - Rain - 4 rivals",
    targetTime: 58,
    finishX: 4200,
    terrainMax: 4600,
    theme: "gulch",
    weather: { rain: true, storm: false, lightning: false, slick: 0.78, wind: 8 },
    segments: [
      { type: "smooth", x0: 0, x1: 220, y0: 190, y1: 190 },
      { type: "smooth", x0: 220, x1: 400, y0: 190, y1: 206 },
      { type: "smooth", x0: 400, x1: 540, y0: 206, y1: 162 },
      { type: "smooth", x0: 540, x1: 720, y0: 162, y1: 204 },
      { type: "smooth", x0: 720, x1: 850, y0: 204, y1: 200 },
      { type: "linear", x0: 850, x1: 1000, y0: 200, y1: 142 },
      { type: "linear", x0: 1000, x1: 1002, y0: 142, y1: 214 },
      { type: "smooth", x0: 1002, x1: 1180, y0: 214, y1: 206 },
      { type: "smooth", x0: 1180, x1: 1340, y0: 206, y1: 176 },
      { type: "linear", x0: 1340, x1: 1490, y0: 176, y1: 134 },
      { type: "linear", x0: 1490, x1: 1492, y0: 134, y1: 206 },
      { type: "smooth", x0: 1492, x1: 1700, y0: 206, y1: 212 },
      { type: "smooth", x0: 1700, x1: 1880, y0: 212, y1: 182 },
      { type: "smooth", x0: 1880, x1: 2040, y0: 182, y1: 206 },
      { type: "linear", x0: 2040, x1: 2180, y0: 206, y1: 150 },
      { type: "linear", x0: 2180, x1: 2182, y0: 150, y1: 210 },
      { type: "smooth", x0: 2182, x1: 2420, y0: 210, y1: 200 },
      { type: "smooth", x0: 2420, x1: 2600, y0: 200, y1: 170 },
      { type: "smooth", x0: 2600, x1: 2760, y0: 170, y1: 206 },
      { type: "linear", x0: 2760, x1: 2900, y0: 206, y1: 146 },
      { type: "linear", x0: 2900, x1: 2902, y0: 146, y1: 212 },
      { type: "smooth", x0: 2902, x1: 3160, y0: 212, y1: 202 },
      { type: "smooth", x0: 3160, x1: 3340, y0: 202, y1: 172 },
      { type: "smooth", x0: 3340, x1: 3500, y0: 172, y1: 208 },
      { type: "linear", x0: 3500, x1: 3640, y0: 208, y1: 148 },
      { type: "linear", x0: 3640, x1: 3642, y0: 148, y1: 210 },
      { type: "smooth", x0: 3642, x1: 3900, y0: 210, y1: 198 },
      { type: "smooth", x0: 3900, x1: 4080, y0: 198, y1: 178 },
      { type: "smooth", x0: 4080, x1: 4300, y0: 178, y1: 194 },
      { type: "smooth", x0: 4300, x1: 4600, y0: 194, y1: 194 },
    ],
    zones: [
      { type: "mud", x0: 1030, x1: 1120 },
      { type: "puddle", x0: 1560, x1: 1640 },
      { type: "oil", x0: 2250, x1: 2335 },
      { type: "puddle", x0: 2580, x1: 2650 },
      { type: "mud", x0: 3040, x1: 3130 },
      { type: "oil", x0: 3950, x1: 4035 },
    ],
    rocks: [
      { x: 660, size: 6 },
      { x: 1280, size: 6 },
      { x: 1850, size: 7 },
      { x: 2460, size: 6 },
      { x: 3210, size: 7 },
      { x: 3740, size: 6 },
    ],
    pickups: [
      { x: 780, type: "cool" },
      { x: 1320, type: "nitro" },
      { x: 1650, type: "time" },
      { x: 1980, type: "wrench" },
      { x: 2360, type: "x2" },
      { x: 3230, type: "cool" },
      { x: 3880, type: "nitro" },
    ],
    gates: [{ x: 1700 }, { x: 2680 }, { x: 3500 }],
    rivals: [
      { name: "MOSS", color: "#7bd36b", accent: "#285a2c", speed: 108, start: 118 },
      { name: "HEX", color: "#8f7bff", accent: "#3a2e86", speed: 116, start: 152 },
      { name: "TALON", color: "#ff9f43", accent: "#8a4a12", speed: 124, start: 186 },
      { name: "RASP", color: "#e85d75", accent: "#7a2438", speed: 132, start: 220 },
    ],
  }),
  defineCourse({
    id: "storm",
    world: 1,
    stage: 3,
    name: "STORM RIDGE",
    tagline: "NIGHT LIGHTNING AND THE CHAMPION'S FINAL TRAP",
    story: "Baron Slag waits on storm ridge. Dodge lightning and take his crown.",
    hazardLine: "Lightning - Rocks - Mud - Oil - Wind - BOSS",
    targetTime: 68,
    finishX: 4950,
    terrainMax: 5350,
    theme: "storm",
    weather: { rain: true, storm: true, lightning: true, slick: 0.72, wind: 26 },
    segments: [
      { type: "smooth", x0: 0, x1: 200, y0: 188, y1: 188 },
      { type: "smooth", x0: 200, x1: 380, y0: 188, y1: 204 },
      { type: "smooth", x0: 380, x1: 520, y0: 204, y1: 156 },
      { type: "smooth", x0: 520, x1: 680, y0: 156, y1: 200 },
      { type: "smooth", x0: 680, x1: 800, y0: 200, y1: 204 },
      { type: "linear", x0: 800, x1: 960, y0: 204, y1: 138 },
      { type: "linear", x0: 960, x1: 962, y0: 138, y1: 210 },
      { type: "smooth", x0: 962, x1: 1140, y0: 210, y1: 202 },
      { type: "smooth", x0: 1140, x1: 1300, y0: 202, y1: 170 },
      { type: "smooth", x0: 1300, x1: 1460, y0: 170, y1: 206 },
      { type: "linear", x0: 1460, x1: 1600, y0: 206, y1: 142 },
      { type: "linear", x0: 1600, x1: 1602, y0: 142, y1: 212 },
      { type: "smooth", x0: 1602, x1: 1780, y0: 212, y1: 204 },
      { type: "smooth", x0: 1780, x1: 1940, y0: 204, y1: 176 },
      { type: "smooth", x0: 1940, x1: 2100, y0: 176, y1: 208 },
      { type: "linear", x0: 2100, x1: 2240, y0: 208, y1: 140 },
      { type: "linear", x0: 2240, x1: 2242, y0: 140, y1: 214 },
      { type: "smooth", x0: 2242, x1: 2440, y0: 214, y1: 198 },
      { type: "smooth", x0: 2440, x1: 2600, y0: 198, y1: 168 },
      { type: "smooth", x0: 2600, x1: 2740, y0: 168, y1: 206 },
      { type: "linear", x0: 2740, x1: 2880, y0: 206, y1: 144 },
      { type: "linear", x0: 2880, x1: 2882, y0: 144, y1: 210 },
      { type: "smooth", x0: 2882, x1: 3120, y0: 210, y1: 198 },
      { type: "smooth", x0: 3120, x1: 3280, y0: 198, y1: 172 },
      { type: "smooth", x0: 3280, x1: 3420, y0: 172, y1: 208 },
      { type: "linear", x0: 3420, x1: 3580, y0: 208, y1: 132 },
      { type: "linear", x0: 3580, x1: 3582, y0: 132, y1: 214 },
      { type: "smooth", x0: 3582, x1: 3800, y0: 214, y1: 204 },
      { type: "smooth", x0: 3800, x1: 3960, y0: 204, y1: 174 },
      { type: "smooth", x0: 3960, x1: 4120, y0: 174, y1: 208 },
      { type: "linear", x0: 4120, x1: 4260, y0: 208, y1: 146 },
      { type: "linear", x0: 4260, x1: 4262, y0: 146, y1: 212 },
      { type: "smooth", x0: 4262, x1: 4520, y0: 212, y1: 198 },
      { type: "smooth", x0: 4520, x1: 4700, y0: 198, y1: 176 },
      { type: "smooth", x0: 4700, x1: 4880, y0: 176, y1: 204 },
      { type: "smooth", x0: 4880, x1: 5120, y0: 204, y1: 194 },
      { type: "smooth", x0: 5120, x1: 5350, y0: 194, y1: 194 },
    ],
    zones: [
      { type: "puddle", x0: 1180, x1: 1260 },
      { type: "mud", x0: 2280, x1: 2370 },
      { type: "oil", x0: 3050, x1: 3135 },
      { type: "puddle", x0: 3670, x1: 3750 },
      { type: "mud", x0: 4440, x1: 4520 },
      { type: "oil", x0: 4600, x1: 4680 },
    ],
    rocks: [
      { x: 620, size: 6 },
      { x: 1295, size: 6 },
      { x: 1820, size: 7 },
      { x: 2480, size: 7 },
      { x: 3240, size: 7 },
      { x: 3830, size: 8 },
      { x: 4760, size: 6 },
    ],
    pickups: [
      { x: 420, type: "cool" },
      { x: 880, type: "nitro" },
      { x: 1300, type: "time" },
      { x: 1860, type: "wrench" },
      { x: 2520, type: "x2" },
      { x: 3160, type: "cool" },
      { x: 3900, type: "nitro" },
      { x: 4560, type: "time" },
    ],
    gates: [{ x: 1100 }, { x: 2020 }, { x: 2860 }, { x: 4180 }],
    rivals: [
      { name: "HEX", color: "#8f7bff", accent: "#3a2e86", speed: 124, start: 118 },
      { name: "RASP", color: "#e85d75", accent: "#7a2438", speed: 132, start: 160 },
      { name: "BARON SLAG", color: "#ff5a4d", accent: "#2b1a22", speed: 146, start: 226, boss: true },
    ],
  }),
  defineCourse({
    id: "mirage",
    world: 2,
    stage: 1,
    name: "MIRAGE MILE",
    tagline: "HEAT HAZE, SAND AND A NEW CLUTCH TO MASTER",
    story: "The Cinder Crown was only the qualifier. Chase Baron Slag to Copper Mesa and learn the clutch.",
    hazardLine: "Heat - Sand - Jumps - 2 rivals - NEW: B CLUTCH",
    tip: "NEW: HOLD B = CLUTCH (vents heat, levels jumps, grips sand)",
    targetTime: 58,
    finishX: 3900,
    terrainMax: 4250,
    theme: "mesa",
    weather: { rain: false, storm: false, lightning: false, slick: 1, wind: 14 },
    segments: [
      { type: "smooth", x0: 0, x1: 280, y0: 192, y1: 192 },
      { type: "smooth", x0: 280, x1: 460, y0: 192, y1: 200 },
      { type: "smooth", x0: 460, x1: 640, y0: 200, y1: 176 },
      { type: "smooth", x0: 640, x1: 800, y0: 176, y1: 200 },
      { type: "smooth", x0: 800, x1: 940, y0: 200, y1: 200 },
      { type: "linear", x0: 940, x1: 1060, y0: 200, y1: 166 },
      { type: "linear", x0: 1060, x1: 1062, y0: 166, y1: 204 },
      { type: "smooth", x0: 1062, x1: 1260, y0: 204, y1: 194 },
      { type: "smooth", x0: 1260, x1: 1440, y0: 194, y1: 170 },
      { type: "smooth", x0: 1440, x1: 1620, y0: 170, y1: 202 },
      { type: "smooth", x0: 1620, x1: 1760, y0: 202, y1: 202 },
      { type: "linear", x0: 1760, x1: 1900, y0: 202, y1: 168 },
      { type: "linear", x0: 1900, x1: 1902, y0: 168, y1: 206 },
      { type: "smooth", x0: 1902, x1: 2120, y0: 206, y1: 196 },
      { type: "smooth", x0: 2120, x1: 2300, y0: 196, y1: 174 },
      { type: "smooth", x0: 2300, x1: 2460, y0: 174, y1: 204 },
      { type: "smooth", x0: 2460, x1: 2600, y0: 204, y1: 204 },
      { type: "linear", x0: 2600, x1: 2750, y0: 204, y1: 170 },
      { type: "linear", x0: 2750, x1: 2752, y0: 170, y1: 208 },
      { type: "smooth", x0: 2752, x1: 2960, y0: 208, y1: 196 },
      { type: "smooth", x0: 2960, x1: 3160, y0: 196, y1: 180 },
      { type: "smooth", x0: 3160, x1: 3360, y0: 180, y1: 204 },
      { type: "smooth", x0: 3360, x1: 3520, y0: 204, y1: 204 },
      { type: "smooth", x0: 3520, x1: 4250, y0: 204, y1: 204 },
    ],
    zones: [
      { type: "sand", x0: 700, x1: 790 },
      { type: "sand", x0: 2360, x1: 2460 },
      { type: "sand", x0: 3250, x1: 3330 },
    ],
    rocks: [
      { x: 1210, size: 5 },
      { x: 2500, size: 5 },
      { x: 3400, size: 6 },
    ],
    pickups: [
      { x: 860, type: "cool" },
      { x: 1520, type: "nitro" },
      { x: 2040, type: "wrench" },
      { x: 2280, type: "x2" },
      { x: 2860, type: "cool" },
      { x: 3450, type: "time" },
    ],
    gates: [{ x: 1350 }, { x: 2200 }, { x: 3020 }],
    rivals: [
      { name: "DUSTY", color: "#ffd23f", accent: "#8a5a12", speed: 106, start: 140 },
      { name: "COYOTE", color: "#8bd450", accent: "#2f6a24", speed: 114, start: 185 },
    ],
  }),
  defineCourse({
    id: "vulture",
    world: 2,
    stage: 2,
    name: "VULTURE PASS",
    tagline: "RIVAL DUEL IN THE RED CANYON AGAINST VULTURE",
    story: "Baron Slag's enforcer VULTURE blocks the pass. Outrun the buzzard and claim the pass.",
    hazardLine: "Canyon cliffs - Sand - Puddles - Rocks - RIVAL: VULTURE",
    targetTime: 66,
    finishX: 4350,
    terrainMax: 4700,
    theme: "mesa",
    weather: { rain: false, storm: false, lightning: false, slick: 0.94, wind: 20 },
    segments: [
      { type: "smooth", x0: 0, x1: 240, y0: 190, y1: 190 },
      { type: "smooth", x0: 240, x1: 420, y0: 190, y1: 204 },
      { type: "smooth", x0: 420, x1: 560, y0: 204, y1: 160 },
      { type: "smooth", x0: 560, x1: 740, y0: 160, y1: 202 },
      { type: "smooth", x0: 740, x1: 860, y0: 202, y1: 202 },
      { type: "linear", x0: 860, x1: 1040, y0: 202, y1: 142 },
      { type: "linear", x0: 1040, x1: 1042, y0: 142, y1: 212 },
      { type: "smooth", x0: 1042, x1: 1220, y0: 212, y1: 204 },
      { type: "smooth", x0: 1220, x1: 1400, y0: 204, y1: 172 },
      { type: "smooth", x0: 1400, x1: 1540, y0: 172, y1: 202 },
      { type: "smooth", x0: 1540, x1: 1700, y0: 202, y1: 202 },
      { type: "linear", x0: 1700, x1: 1860, y0: 202, y1: 146 },
      { type: "linear", x0: 1860, x1: 1862, y0: 146, y1: 214 },
      { type: "smooth", x0: 1862, x1: 2060, y0: 214, y1: 204 },
      { type: "smooth", x0: 2060, x1: 2240, y0: 204, y1: 176 },
      { type: "smooth", x0: 2240, x1: 2400, y0: 176, y1: 206 },
      { type: "linear", x0: 2400, x1: 2560, y0: 206, y1: 150 },
      { type: "linear", x0: 2560, x1: 2562, y0: 150, y1: 214 },
      { type: "smooth", x0: 2562, x1: 2780, y0: 214, y1: 202 },
      { type: "smooth", x0: 2780, x1: 2960, y0: 202, y1: 172 },
      { type: "smooth", x0: 2960, x1: 3120, y0: 172, y1: 206 },
      { type: "smooth", x0: 3120, x1: 3260, y0: 206, y1: 206 },
      { type: "linear", x0: 3260, x1: 3420, y0: 206, y1: 150 },
      { type: "linear", x0: 3420, x1: 3422, y0: 150, y1: 216 },
      { type: "smooth", x0: 3422, x1: 3640, y0: 216, y1: 204 },
      { type: "smooth", x0: 3640, x1: 3800, y0: 204, y1: 204 },
      { type: "smooth", x0: 3800, x1: 4000, y0: 204, y1: 182 },
      { type: "smooth", x0: 4000, x1: 4180, y0: 182, y1: 206 },
      { type: "smooth", x0: 4180, x1: 4700, y0: 206, y1: 206 },
    ],
    zones: [
      { type: "sand", x0: 1180, x1: 1280 },
      { type: "puddle", x0: 2010, x1: 2080 },
      { type: "sand", x0: 2690, x1: 2790 },
      { type: "puddle", x0: 3060, x1: 3130 },
      { type: "sand", x0: 3850, x1: 3940 },
    ],
    rocks: [
      { x: 680, size: 6 },
      { x: 1300, size: 6 },
      { x: 2140, size: 7 },
      { x: 2820, size: 6 },
      { x: 3560, size: 7 },
      { x: 4050, size: 6 },
    ],
    pickups: [
      { x: 450, type: "cool" },
      { x: 900, type: "nitro" },
      { x: 1260, type: "time" },
      { x: 1820, type: "wrench" },
      { x: 2340, type: "x2" },
      { x: 2900, type: "cool" },
      { x: 3480, type: "nitro" },
      { x: 3920, type: "time" },
    ],
    gates: [{ x: 1120 }, { x: 1980 }, { x: 2840 }, { x: 3700 }],
    rivals: [
      { name: "JACKAL", color: "#d9a066", accent: "#6b4423", speed: 118, start: 150 },
      {
        name: "VULTURE",
        color: "#ff7a3d",
        accent: "#5c2a1f",
        speed: 136,
        start: 205,
        boss: true,
        mini: true,
      },
    ],
  }),
  defineCourse({
    id: "crown",
    world: 2,
    stage: 3,
    name: "COPPER CROWN",
    tagline: "DUST STORM SHOWDOWN FOR THE COPPER MESA GRAND PRIX",
    story: "Baron Slag waits in the storm for one last rigged title race. Take the Copper Crown!",
    hazardLine: "Lightning - Dust storm - Wind - Sand - Oil - BOSS",
    targetTime: 76,
    finishX: 4850,
    terrainMax: 5250,
    theme: "mesa",
    weather: { rain: false, storm: true, lightning: true, slick: 0.88, wind: 30 },
    segments: [
      { type: "smooth", x0: 0, x1: 220, y0: 188, y1: 188 },
      { type: "smooth", x0: 220, x1: 400, y0: 188, y1: 202 },
      { type: "smooth", x0: 400, x1: 540, y0: 202, y1: 156 },
      { type: "smooth", x0: 540, x1: 720, y0: 156, y1: 202 },
      { type: "smooth", x0: 720, x1: 840, y0: 202, y1: 202 },
      { type: "linear", x0: 840, x1: 1000, y0: 202, y1: 140 },
      { type: "linear", x0: 1000, x1: 1002, y0: 140, y1: 210 },
      { type: "smooth", x0: 1002, x1: 1180, y0: 210, y1: 202 },
      { type: "smooth", x0: 1180, x1: 1340, y0: 202, y1: 170 },
      { type: "smooth", x0: 1340, x1: 1500, y0: 170, y1: 206 },
      { type: "linear", x0: 1500, x1: 1660, y0: 206, y1: 144 },
      { type: "linear", x0: 1660, x1: 1662, y0: 144, y1: 212 },
      { type: "smooth", x0: 1662, x1: 1860, y0: 212, y1: 204 },
      { type: "smooth", x0: 1860, x1: 2040, y0: 204, y1: 174 },
      { type: "smooth", x0: 2040, x1: 2200, y0: 174, y1: 208 },
      { type: "linear", x0: 2200, x1: 2360, y0: 208, y1: 150 },
      { type: "linear", x0: 2360, x1: 2362, y0: 150, y1: 214 },
      { type: "smooth", x0: 2362, x1: 2580, y0: 214, y1: 202 },
      { type: "smooth", x0: 2580, x1: 2740, y0: 202, y1: 172 },
      { type: "smooth", x0: 2740, x1: 2920, y0: 172, y1: 208 },
      { type: "linear", x0: 2920, x1: 3080, y0: 208, y1: 152 },
      { type: "linear", x0: 3080, x1: 3082, y0: 152, y1: 216 },
      { type: "smooth", x0: 3082, x1: 3300, y0: 216, y1: 204 },
      { type: "smooth", x0: 3300, x1: 3460, y0: 204, y1: 178 },
      { type: "smooth", x0: 3460, x1: 3640, y0: 178, y1: 210 },
      { type: "linear", x0: 3640, x1: 3800, y0: 210, y1: 156 },
      { type: "linear", x0: 3800, x1: 3802, y0: 156, y1: 218 },
      { type: "smooth", x0: 3802, x1: 4040, y0: 218, y1: 204 },
      { type: "smooth", x0: 4040, x1: 4220, y0: 204, y1: 176 },
      { type: "smooth", x0: 4220, x1: 4400, y0: 176, y1: 210 },
      { type: "linear", x0: 4400, x1: 4560, y0: 210, y1: 160 },
      { type: "linear", x0: 4560, x1: 4562, y0: 160, y1: 218 },
      { type: "smooth", x0: 4562, x1: 4800, y0: 218, y1: 206 },
      { type: "smooth", x0: 4800, x1: 5250, y0: 206, y1: 206 },
    ],
    zones: [
      { type: "sand", x0: 1000, x1: 1080 },
      { type: "oil", x0: 1900, x1: 1970 },
      { type: "puddle", x0: 2620, x1: 2690 },
      { type: "sand", x0: 3400, x1: 3480 },
      { type: "oil", x0: 4120, x1: 4180 },
      { type: "mud", x0: 4620, x1: 4700 },
    ],
    rocks: [
      { x: 610, size: 6 },
      { x: 1260, size: 6 },
      { x: 1800, size: 7 },
      { x: 2480, size: 7 },
      { x: 3200, size: 7 },
      { x: 3900, size: 8 },
      { x: 4440, size: 6 },
    ],
    pickups: [
      { x: 420, type: "cool" },
      { x: 900, type: "nitro" },
      { x: 1280, type: "time" },
      { x: 1820, type: "wrench" },
      { x: 2400, type: "x2" },
      { x: 3100, type: "cool" },
      { x: 3750, type: "nitro" },
      { x: 4320, type: "time" },
      { x: 4680, type: "cool" },
    ],
    gates: [{ x: 1090 }, { x: 1950 }, { x: 2800 }, { x: 3600 }, { x: 4300 }],
    rivals: [
      {
        name: "VULTURE",
        color: "#ff7a3d",
        accent: "#5c2a1f",
        speed: 136,
        start: 150,
        boss: true,
        mini: true,
      },
      { name: "RASP", color: "#e85d75", accent: "#7a2438", speed: 132, start: 185 },
      { name: "BARON SLAG", color: "#ff5a4d", accent: "#2b1a22", speed: 148, start: 225, boss: true },
    ],
  }),
  defineCourse({
    id: "polaris",
    world: 3,
    stage: 1,
    name: "POLARIS PASS",
    tagline: "AURORA LIGHTS, BLACK ICE AND A NEW AERO TUCK",
    story: "The frozen north opens the Aurora Ice Rally. Learn the aero tuck and hold traction on black ice.",
    hazardLine: "Snow - Black ice - Jumps - 2 rivals - NEW: X AERO TUCK",
    tip: "NEW: HOLD X = AERO TUCK (cuts wind, cools engine, steadies jumps)",
    targetTime: 60,
    finishX: 4000,
    terrainMax: 4400,
    theme: "glacier",
    weather: { rain: false, storm: false, lightning: false, snow: true, blizzard: false, slick: 0.8, wind: 12 },
    segments: courseSegments([
      [0, 190], [260, 190], [460, 204], [640, 176], [820, 200], [940, 200],
      [1060, 164, "linear"], [1062, 204, "linear"], [1260, 194], [1460, 176],
      [1640, 204], [1760, 204], [1890, 168, "linear"], [1892, 206, "linear"],
      [2100, 196], [2300, 178], [2480, 206], [2600, 206],
      [2740, 170, "linear"], [2742, 208, "linear"], [2960, 198], [3160, 180],
      [3340, 206], [3460, 206], [3600, 172, "linear"], [3602, 208, "linear"],
      [3820, 198], [4000, 186], [4400, 186],
    ]),
    zones: [
      { type: "ice", x0: 720, x1: 800 },
      { type: "snow", x0: 2330, x1: 2420 },
      { type: "ice", x0: 3210, x1: 3290 },
      { type: "snow", x0: 3860, x1: 3940 },
    ],
    rocks: [
      { x: 1230, size: 5 },
      { x: 2000, size: 6 },
      { x: 2870, size: 5 },
      { x: 3700, size: 6 },
    ],
    pickups: [
      { x: 860, type: "cool" },
      { x: 1530, type: "nitro" },
      { x: 2040, type: "wrench" },
      { x: 2410, type: "x2" },
      { x: 2860, type: "cool" },
      { x: 3130, type: "time" },
      { x: 3500, type: "nitro" },
      { x: 3880, type: "time" },
    ],
    gates: [{ x: 1350 }, { x: 2250 }, { x: 3050 }, { x: 3730 }],
    rivals: [
      { name: "FLURRY", color: "#bde8ff", accent: "#3a6a8a", speed: 106, start: 130 },
      { name: "SKATE", color: "#8fd4ff", accent: "#2a4a72", speed: 114, start: 180 },
    ],
  }),
  defineCourse({
    id: "avalanche",
    world: 3,
    stage: 2,
    name: "AVALANCHE ALLEY",
    tagline: "BLIZZARD DUEL AGAINST THE ELITE HAILSTORM",
    story: "Baroness Rime sends her enforcer HAILSTORM to bury Rivet in the blizzard.",
    hazardLine: "Blizzard - Ice - Deep snow - Cliffs - ELITE: HAILSTORM",
    targetTime: 70,
    finishX: 4500,
    terrainMax: 4900,
    theme: "glacier",
    weather: { rain: false, storm: true, lightning: false, snow: true, blizzard: true, slick: 0.72, wind: 22 },
    segments: courseSegments([
      [0, 188], [230, 188], [430, 204], [600, 162], [780, 200], [900, 200],
      [1040, 148, "linear"], [1042, 212, "linear"], [1240, 204], [1420, 176],
      [1580, 204], [1720, 204], [1880, 152, "linear"], [1882, 214, "linear"],
      [2100, 204], [2280, 178], [2460, 206], [2600, 206],
      [2760, 154, "linear"], [2762, 214, "linear"], [2980, 202], [3160, 174],
      [3320, 206], [3480, 206], [3640, 150, "linear"], [3642, 214, "linear"],
      [3860, 204], [4040, 182], [4200, 206], [4400, 198], [4700, 198], [4900, 198],
    ]),
    zones: [
      { type: "ice", x0: 1080, x1: 1160 },
      { type: "snow", x0: 1600, x1: 1680 },
      { type: "ice", x0: 2220, x1: 2300 },
      { type: "snow", x0: 3000, x1: 3080 },
      { type: "ice", x0: 3900, x1: 3980 },
    ],
    rocks: [
      { x: 700, size: 6 },
      { x: 1330, size: 6 },
      { x: 1950, size: 7 },
      { x: 2520, size: 6 },
      { x: 3420, size: 7 },
      { x: 4050, size: 6 },
    ],
    pickups: [
      { x: 480, type: "cool" },
      { x: 960, type: "nitro" },
      { x: 1340, type: "time" },
      { x: 1840, type: "wrench" },
      { x: 2400, type: "x2" },
      { x: 2990, type: "cool" },
      { x: 3500, type: "nitro" },
      { x: 4000, type: "time" },
      { x: 4350, type: "wrench" },
    ],
    gates: [{ x: 1200 }, { x: 2000 }, { x: 2900 }, { x: 3750 }],
    rivals: [
      { name: "FLURRY", color: "#bde8ff", accent: "#3a6a8a", speed: 112, start: 130 },
      { name: "SKATE", color: "#8fd4ff", accent: "#2a4a72", speed: 120, start: 170 },
      {
        name: "HAILSTORM",
        color: "#d8f4ff",
        accent: "#245a86",
        speed: 142,
        start: 210,
        boss: true,
        mini: true,
      },
    ],
  }),
  defineCourse({
    id: "aurora",
    world: 3,
    stage: 3,
    name: "AURORA SUMMIT",
    tagline: "STORM LIT ICE PEAK SHOWDOWN WITH BARONESS RIME",
    story: "Baroness Rime guards the Aurora Shard atop the lightning-swept ice summit.",
    hazardLine: "Aurora lightning - Ice - Blizzard - Snow - BOSS: BARONESS RIME",
    targetTime: 80,
    finishX: 5100,
    terrainMax: 5500,
    theme: "glacier",
    weather: { rain: true, storm: true, lightning: true, snow: true, blizzard: true, slick: 0.7, wind: 26 },
    segments: courseSegments([
      [0, 188], [220, 188], [400, 202], [560, 156], [740, 200], [880, 200],
      [1020, 140, "linear"], [1022, 210, "linear"], [1220, 202], [1400, 170],
      [1560, 206], [1700, 206], [1860, 146, "linear"], [1862, 212, "linear"],
      [2080, 204], [2260, 176], [2440, 208], [2580, 208],
      [2740, 150, "linear"], [2742, 214, "linear"], [2960, 202], [3140, 172],
      [3300, 206], [3440, 206], [3600, 144, "linear"], [3602, 214, "linear"],
      [3820, 206], [4000, 178], [4180, 208], [4320, 208],
      [4480, 152, "linear"], [4482, 214, "linear"], [4700, 204], [4880, 184],
      [5050, 208], [5500, 208],
    ]),
    zones: [
      { type: "ice", x0: 1100, x1: 1180 },
      { type: "snow", x0: 1620, x1: 1700 },
      { type: "ice", x0: 2350, x1: 2430 },
      { type: "snow", x0: 3120, x1: 3200 },
      { type: "ice", x0: 4040, x1: 4120 },
      { type: "snow", x0: 4600, x1: 4680 },
    ],
    rocks: [
      { x: 650, size: 6 },
      { x: 1340, size: 7 },
      { x: 1950, size: 7 },
      { x: 2520, size: 7 },
      { x: 3340, size: 7 },
      { x: 3920, size: 8 },
      { x: 4800, size: 6 },
    ],
    pickups: [
      { x: 430, type: "cool" },
      { x: 900, type: "nitro" },
      { x: 1300, type: "time" },
      { x: 1800, type: "wrench" },
      { x: 2360, type: "x2" },
      { x: 3040, type: "cool" },
      { x: 3560, type: "nitro" },
      { x: 4240, type: "time" },
      { x: 4630, type: "cool" },
    ],
    gates: [{ x: 1080 }, { x: 2060 }, { x: 2920 }, { x: 4360 }],
    rivals: [
      { name: "FLURRY", color: "#bde8ff", accent: "#3a6a8a", speed: 120, start: 120 },
      {
        name: "HAILSTORM",
        color: "#d8f4ff",
        accent: "#245a86",
        speed: 138,
        start: 170,
        boss: true,
        mini: true,
      },
      {
        name: "BARONESS RIME",
        color: "#7be0ff",
        accent: "#1e3a5c",
        speed: 152,
        start: 230,
        boss: true,
      },
    ],
  }),
  defineCourse({
    id: "gale",
    world: 4,
    stage: 1,
    name: "GALE HARBOR",
    tagline: "HURRICANE RAIN, FLOODED DOCKS AND OLD RIVALS",
    story: "Baron Slag returns with a storm super-rig. Cross Gale Harbor and master the tuck in a hurricane.",
    hazardLine: "Hurricane rain - Floods - Oil - Lightning - 3 rivals",
    tip: "MASTERY: X AERO TUCK cuts hurricane wind; B CLUTCH grips floods",
    targetTime: 66,
    finishX: 4400,
    terrainMax: 4800,
    theme: "tempest",
    weather: { rain: true, storm: true, lightning: true, hurricane: true, slick: 0.78, wind: 28 },
    segments: courseSegments([
      [0, 190], [260, 190], [440, 204], [620, 174], [800, 200], [920, 200],
      [1060, 162, "linear"], [1062, 204, "linear"], [1260, 196], [1440, 176],
      [1620, 206], [1760, 206], [1900, 164, "linear"], [1902, 208, "linear"],
      [2120, 198], [2300, 180], [2480, 208], [2620, 208],
      [2760, 166, "linear"], [2762, 210, "linear"], [2980, 200], [3160, 182],
      [3340, 208], [3480, 208], [3620, 168, "linear"], [3622, 210, "linear"],
      [3840, 200], [4020, 184], [4200, 206], [4400, 194], [4800, 194],
    ]),
    zones: [
      { type: "flood", x0: 720, x1: 800 },
      { type: "oil", x0: 2360, x1: 2440 },
      { type: "flood", x0: 3180, x1: 3260 },
      { type: "puddle", x0: 3920, x1: 4000 },
      { type: "oil", x0: 4280, x1: 4340 },
    ],
    rocks: [
      { x: 1230, size: 5 },
      { x: 2010, size: 6 },
      { x: 2890, size: 5 },
      { x: 3730, size: 6 },
    ],
    pickups: [
      { x: 830, type: "cool" },
      { x: 1520, type: "nitro" },
      { x: 2060, type: "wrench" },
      { x: 2420, type: "x2" },
      { x: 2880, type: "cool" },
      { x: 3440, type: "time" },
      { x: 4030, type: "nitro" },
    ],
    gates: [{ x: 1360 }, { x: 2240 }, { x: 3060 }, { x: 3760 }],
    rivals: [
      { name: "GALE", color: "#8fe0ff", accent: "#28506a", speed: 112, start: 140 },
      { name: "SWELL", color: "#5fc8b8", accent: "#1e5a50", speed: 120, start: 185 },
      { name: "RIPTIDE", color: "#7b9dff", accent: "#27347a", speed: 128, start: 225 },
    ],
  }),
  defineCourse({
    id: "quay",
    world: 4,
    stage: 2,
    name: "GAUNTLET QUAY",
    tagline: "SLAG'S GAUNTLET SQUAD RETURNS FOR A REMATCH",
    story: "Old rivals VULTURE and HAILSTORM join elite REDLINE on the flooded quay for a gauntlet rematch.",
    hazardLine: "Floods - Oil - Rain - Lightning - GAUNTLET: VULTURE + REDLINE",
    targetTime: 76,
    finishX: 5000,
    terrainMax: 5400,
    theme: "tempest",
    weather: { rain: true, storm: true, lightning: true, hurricane: true, slick: 0.74, wind: 32 },
    segments: courseSegments([
      [0, 188], [220, 188], [400, 204], [560, 158], [740, 202], [880, 202],
      [1020, 148, "linear"], [1022, 212, "linear"], [1220, 204], [1400, 174],
      [1580, 206], [1720, 206], [1880, 152, "linear"], [1882, 214, "linear"],
      [2100, 204], [2280, 176], [2460, 208], [2600, 208],
      [2760, 156, "linear"], [2762, 214, "linear"], [2980, 204], [3160, 174],
      [3340, 208], [3480, 208], [3640, 152, "linear"], [3642, 214, "linear"],
      [3860, 204], [4040, 178], [4220, 208], [4360, 208],
      [4520, 158, "linear"], [4522, 214, "linear"], [4740, 202], [5000, 190],
      [5400, 190],
    ]),
    zones: [
      { type: "flood", x0: 1090, x1: 1170 },
      { type: "oil", x0: 1600, x1: 1680 },
      { type: "puddle", x0: 2320, x1: 2400 },
      { type: "flood", x0: 3100, x1: 3180 },
      { type: "oil", x0: 3950, x1: 4030 },
      { type: "puddle", x0: 4620, x1: 4700 },
    ],
    rocks: [
      { x: 680, size: 6 },
      { x: 1320, size: 6 },
      { x: 2000, size: 7 },
      { x: 2520, size: 7 },
      { x: 3420, size: 7 },
      { x: 4100, size: 7 },
      { x: 4860, size: 6 },
    ],
    pickups: [
      { x: 470, type: "cool" },
      { x: 940, type: "nitro" },
      { x: 1280, type: "time" },
      { x: 1820, type: "wrench" },
      { x: 2410, type: "x2" },
      { x: 3020, type: "cool" },
      { x: 3520, type: "nitro" },
      { x: 3980, type: "time" },
      { x: 4680, type: "cool" },
    ],
    gates: [{ x: 1120 }, { x: 2040 }, { x: 2880 }, { x: 3740 }, { x: 4560 }],
    rivals: [
      { name: "RIPTIDE", color: "#7b9dff", accent: "#27347a", speed: 126, start: 140 },
      {
        name: "VULTURE",
        color: "#ff7a3d",
        accent: "#5c2a1f",
        speed: 138,
        start: 175,
        boss: true,
        mini: true,
      },
      { name: "HAILSTORM", color: "#d8f4ff", accent: "#245a86", speed: 142, start: 200 },
      {
        name: "REDLINE",
        color: "#ff3d6e",
        accent: "#4a1024",
        speed: 150,
        start: 232,
        boss: true,
        mini: true,
      },
    ],
  }),
  defineCourse({
    id: "finale",
    world: 4,
    stage: 3,
    name: "TEMPEST FINALE",
    tagline: "HURRICANE GRAND PRIX - MULTI-PHASE FINAL CHAMPION RACE",
    story: "Baron Slag's storm super-rig awaits in the eye of the hurricane. Break all three phases to win the Grand Prix!",
    hazardLine: "Hurricane - Floods - Lightning - Oil - FINAL BOSS: BARON SLAG",
    targetTime: 90,
    finishX: 5800,
    terrainMax: 6200,
    theme: "tempest",
    weather: { rain: true, storm: true, lightning: true, hurricane: true, slick: 0.72, wind: 36 },
    multiPhase: true,
    segments: courseSegments([
      [0, 188], [220, 188], [400, 204], [560, 156], [740, 202], [880, 202],
      [1020, 142, "linear"], [1022, 212, "linear"], [1220, 204], [1400, 172],
      [1580, 206], [1720, 206], [1880, 148, "linear"], [1882, 214, "linear"],
      [2100, 204], [2280, 176], [2460, 208], [2600, 208],
      [2760, 150, "linear"], [2762, 214, "linear"], [2980, 204], [3160, 172],
      [3340, 208], [3480, 208], [3640, 146, "linear"], [3642, 214, "linear"],
      [3860, 206], [4040, 178], [4220, 208], [4360, 208],
      [4520, 152, "linear"], [4522, 216, "linear"], [4740, 204], [4920, 180],
      [5100, 210], [5240, 210], [5400, 156, "linear"], [5402, 216, "linear"],
      [5620, 204], [5800, 190], [6200, 190],
    ]),
    zones: [
      { type: "flood", x0: 1080, x1: 1160 },
      { type: "oil", x0: 1620, x1: 1700 },
      { type: "puddle", x0: 2320, x1: 2400 },
      { type: "flood", x0: 3080, x1: 3160 },
      { type: "oil", x0: 3920, x1: 4000 },
      { type: "flood", x0: 4620, x1: 4700 },
      { type: "oil", x0: 5120, x1: 5200 },
      { type: "sand", x0: 5660, x1: 5740 },
    ],
    rocks: [
      { x: 660, size: 6 },
      { x: 1320, size: 7 },
      { x: 1960, size: 7 },
      { x: 2520, size: 7 },
      { x: 3380, size: 7 },
      { x: 4100, size: 8 },
      { x: 4830, size: 7 },
      { x: 5540, size: 6 },
    ],
    pickups: [
      { x: 460, type: "cool" },
      { x: 900, type: "nitro" },
      { x: 1260, type: "time" },
      { x: 1780, type: "wrench" },
      { x: 2380, type: "x2" },
      { x: 2980, type: "cool" },
      { x: 3540, type: "nitro" },
      { x: 4020, type: "time" },
      { x: 4540, type: "cool" },
      { x: 5050, type: "nitro" },
      { x: 5700, type: "time" },
    ],
    gates: [{ x: 1100 }, { x: 2040 }, { x: 2880 }, { x: 3740 }, { x: 4600 }],
    rivals: [
      {
        name: "VULTURE",
        color: "#ff7a3d",
        accent: "#5c2a1f",
        speed: 140,
        start: 170,
        boss: true,
        mini: true,
      },
      {
        name: "REDLINE",
        color: "#ff3d6e",
        accent: "#4a1024",
        speed: 152,
        start: 205,
        boss: true,
        mini: true,
      },
      {
        name: "BARON SLAG",
        color: "#ff5a4d",
        accent: "#2b1a22",
        speed: 158,
        start: 245,
        boss: true,
        finalBoss: true,
      },
    ],
  }),
];

const WORLD_NAMES = {
  1: "CINDER DIRT CIRCUIT",
  2: "COPPER MESA GRAND PRIX",
  3: "AURORA ICE RALLY",
  4: "TEMPEST COAST GRAND PRIX",
};

const WORLD_TRANSITIONS = {
  1: {
    outcome: "Baron Slag's cheating ring is dust. The Cinder Crown is Rivet's!",
    next: "The Cinder Crown was only the qualifier! Slag flees to Copper Mesa!",
    banner: "NEXT: COPPER MESA GRAND PRIX",
  },
  2: {
    outcome: "Copper Mesa falls. Baroness Rime seizes the frozen north!",
    next: "A challenger from the frost waits in the Aurora Ice Rally!",
    banner: "NEXT: AURORA ICE RALLY",
  },
  3: {
    outcome: "Baroness Rime's aurora rig cracks. The Aurora Shard is Rivet's!",
    next: "Baron Slag returns with a tempest super-rig at Tempest Coast!",
    banner: "NEXT: TEMPEST COAST GRAND PRIX",
  },
};

const STAGES = COURSES.map((c, i) => ({
  level: i + 1,
  world: c.world,
  stage: c.stage,
  worldName: WORLD_NAMES[c.world],
  stageName: c.name,
}));

function placeLabel(place) {
  if (place === 1) return "1ST PLACE";
  if (place === 2) return "2ND PLACE";
  if (place === 3) return "3RD PLACE";
  return `${place}TH PLACE`;
}

function clearOutcome(course) {
  switch (course.id) {
    case "foundry":
      return "Rivet warmed up the slag road and cleared the qualifier.";
    case "gulch":
      return "Rivet held traction through mud, oil and rain to advance.";
    case "storm":
      return "Rivet braved the storm ridge and claimed the Cinder Crown.";
    case "mirage":
      return "Rivet learned the B Clutch and crossed the heat haze.";
    case "vulture":
      return "Rivet broke Vulture's canyon ambush and took the pass.";
    case "crown":
      return "Rivet beat Baron Slag's storm trap and claimed the Copper Crown.";
    case "polaris":
      return "Rivet learned the aero tuck and crossed the black ice.";
    case "avalanche":
      return "Rivet broke Hailstorm's blizzard ambush and held the ridge.";
    case "aurora":
      return "Rivet shattered Baroness Rime's aurora rig and claimed the Aurora Shard.";
    case "gale":
      return "Rivet mastered the tuck through the flooded harbor storm.";
    case "quay":
      return "Rivet survived Slag's gauntlet rematch and broke the blockade.";
    case "finale":
      return "Rivet broke all three phases of Slag's storm super-rig.";
    default:
      return "Rivet held the line and cleared the course.";
  }
}

function failureCauseFor(course, state) {
  const zone = zoneAtFor(state.zones, state.x);
  if (state.overheat > 0) {
    return {
      title: "OVERHEAT",
      line: "The engine seized before the clock ran down.",
      cause: "CAUSE: OVERHEAT - VENTS LOCKED",
    };
  }
  if (zone && zone.type === "oil") {
    return {
      title: "WIPEOUT",
      line: "An oil slick stole the last of the clock.",
      cause: "CAUSE: OIL SLICK - TRACTION LOST",
    };
  }
  if (zone && zone.type === "ice") {
    return {
      title: "BLACK ICE",
      line: "The ice stole the final charge.",
      cause: "CAUSE: BLACK ICE - TRACTION LOST",
    };
  }
  if (zone && zone.type === "snow") {
    return {
      title: "BURIED IN SNOW",
      line: "Deep snow drag stalled the bike.",
      cause: "CAUSE: SNOWDRIFT - TOO SLOW",
    };
  }
  if (zone && zone.type === "flood") {
    return {
      title: "FLOODED OUT",
      line: "Flood water stalled the final charge.",
      cause: "CAUSE: FLOOD WATER - TOO SLOW",
    };
  }
  if (zone && zone.type === "mud") {
    return {
      title: "BOGGED DOWN",
      line: "Mud drag stalled the final charge.",
      cause: "CAUSE: MUD - TOO SLOW",
    };
  }
  if (course.weather.lightning && state.lightningFlash > 0) {
    return {
      title: "STRUCK DOWN",
      line: "Lightning stopped the bike cold.",
      cause: "CAUSE: LIGHTNING STRIKE",
    };
  }
  if (course.weather.hurricane) {
    return {
      title: "TIME UP",
      line: "The hurricane beat the race clock.",
      cause: "CAUSE: HURRICANE CLOCK EXPIRED",
    };
  }
  if (course.weather.storm) {
    return {
      title: "TIME UP",
      line: "The storm ridge beat the race clock.",
      cause: "CAUSE: STORM CLOCK EXPIRED",
    };
  }
  return {
    title: "TIME UP",
    line: "The race clock ran out on the course.",
    cause: "CAUSE: CLOCK EXPIRED",
  };
}

function zoneAtFor(zones, x) {
  for (const z of zones) {
    if (x >= z.x0 && x <= z.x1) return z;
  }
  return null;
}

function stageSeed(seed, level) {
  const n = typeof seed === "number" && Number.isFinite(seed) ? seed : 1;
  const base = Math.floor(Math.abs(n) * 2654435761) >>> 0;
  const mix = (base ^ (n < 0 ? 0x9e3779b9 : 0) ^ Math.imul(level, 0x9e3779b1)) >>> 0;
  return mix || 1;
}

function normalizeCheckpoint(cp) {
  if (!cp || typeof cp !== "object" || Array.isArray(cp)) return null;
  if (cp.v !== 1) return null;
  const level = cp.level;
  if (!Number.isInteger(level) || level < 1 || level > LEVELS) return null;
  const def = STAGES[level - 1];
  if (cp.world !== undefined && (cp.world < 1 || cp.world > 4 || cp.world !== def.world)) return null;
  if (cp.stage !== undefined && (cp.stage < 1 || cp.stage > 3 || cp.stage !== def.stage)) return null;
  const seed = cp.seed;
  if (typeof seed !== "number" || !Number.isFinite(seed)) return null;
  const score = cp.score;
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0) return null;
  const lives = cp.lives;
  if (!Number.isInteger(lives) || lives < 1 || lives > BASE_LIVES) return null;
  const cycle = cp.cycle === undefined ? 1 : normalizeCycle(cp.cycle);
  return {
    v: 1,
    seed,
    level,
    world: def.world,
    stage: def.stage,
    score: Math.min(99999999, Math.floor(score)),
    lives,
    cycle,
  };
}

function terrainY(course, x) {
  const cx = Math.max(0, Math.min(course.terrainMax, x));
  const fi = cx / SAMPLE_STEP;
  const i0 = Math.floor(fi);
  const i1 = Math.min(course.terrain.length - 1, i0 + 1);
  const t = fi - i0;
  return course.terrain[i0] + (course.terrain[i1] - course.terrain[i0]) * t;
}

function slopeAt(course, x) {
  const a = terrainY(course, x - 2);
  const b = terrainY(course, x + 2);
  return (b - a) / 4;
}

// ---------------------------------------------------------------------------
// Pixel fonts / palettes
// ---------------------------------------------------------------------------

const GLYPHS = {
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  C: ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  W: ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
};

function blockWidth(str, scale) {
  return str.length === 0 ? 0 : (str.length * 5 + (str.length - 1)) * scale;
}

function paintBlockText(ctx, str, x, y, scale, color) {
  ctx.fillStyle = color;
  let cx = x;
  for (let i = 0; i < str.length; i += 1) {
    const glyph = GLYPHS[str[i]];
    if (glyph) {
      for (let row = 0; row < glyph.length; row += 1) {
        const line = glyph[row];
        for (let col = 0; col < line.length; col += 1) {
          if (line[col] === "1") {
            ctx.fillRect(cx + col * scale, y + row * scale, scale, scale);
          }
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawBlockText(ctx, str, x, y, scale, color, shadow) {
  if (shadow) paintBlockText(ctx, str, x + scale, y + scale, scale, shadow);
  paintBlockText(ctx, str, x, y, scale, color);
}

const RIVET_PAL = {
  frame: "#e04a3a",
  frameHi: "#ff8a3d",
  trim: "#ffcf5a",
  frameDark: "#b83227",
  rider: "#2fa4a8",
  riderShade: "#1f7a80",
  helmet: "#ffcf5a",
  helmetHi: "#ffe27a",
  helmetDark: "#d9a13a",
  metal: "#8fa3b8",
  metalDark: "#6e7f96",
  tire: "#16181f",
  tireDark: "#0e1016",
  engine: "#3a4a5e",
  exhaust: "#cfe0ef",
  leg: "#27364a",
  skin: "#ffd9ad",
};

const THEME_PALETTES = {
  foundry: {
    base: "#6b412a",
    strata: "#7d4d31",
    strata2: "#5c3622",
    surface: "#c98a4b",
    top: "#e0a45e",
    ramp: "#f0b04a",
    rampTop: "#ffcf5a",
    rampMark: "#8a5a2a",
    accent: "#ffcf5a",
    accent2: "#ff7a3d",
    panel: "#1a1420",
  },
  gulch: {
    base: "#442b33",
    strata: "#563a40",
    strata2: "#33202a",
    surface: "#9c6248",
    top: "#c98a63",
    ramp: "#d99a5b",
    rampTop: "#ffcf8a",
    rampMark: "#7a4a30",
    accent: "#9fd8ef",
    accent2: "#ffb56b",
    panel: "#141a2a",
  },
  storm: {
    base: "#242b3d",
    strata: "#2f384f",
    strata2: "#181e2c",
    surface: "#65758d",
    top: "#9fb2c9",
    ramp: "#9aa8bc",
    rampTop: "#d6e4f5",
    rampMark: "#4a566d",
    accent: "#7be0ff",
    accent2: "#ffdd55",
    panel: "#090d1a",
  },
  mesa: {
    base: "#6a3f2b",
    strata: "#7d4a31",
    strata2: "#4e2d20",
    surface: "#d9954f",
    top: "#f2b96a",
    ramp: "#e8a04a",
    rampTop: "#ffd27a",
    rampMark: "#8a4f2a",
    accent: "#ffcf5a",
    accent2: "#ff7a3d",
    panel: "#1c1410",
  },
  glacier: {
    base: "#314c66",
    strata: "#3d5d7a",
    strata2: "#22384e",
    surface: "#cfe8f5",
    top: "#ffffff",
    ramp: "#a9d8ef",
    rampTop: "#e8fbff",
    rampMark: "#5f89a6",
    accent: "#7be0ff",
    accent2: "#c9a2ff",
    panel: "#0b1626",
  },
  tempest: {
    base: "#23364a",
    strata: "#2c455c",
    strata2: "#172536",
    surface: "#6c93a8",
    top: "#a9d6e8",
    ramp: "#79a8bd",
    rampTop: "#d6f2ff",
    rampMark: "#3d5f74",
    accent: "#7be0ff",
    accent2: "#ff9a5a",
    panel: "#08111c",
  },
};

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  const s = {
    rng: createRng(seed),
    seed,
    mode: "title",
    phase: "intro",
    level: 1,
    levels: LEVELS,
    world: 1,
    stage: 1,
    cycle: 1,
    progress: normalizeProgress(progress),
    selectedTier: "easy",
    tuning: cycleTuning(1),
    rivalSpeedMul: 1,
    extraRacers: 0,
    timePressure: 1,
    bossPhase: 1,
    worldName: WORLD_NAMES[1],
    stageName: COURSES[0].name,
    score: 0,
    lives: BASE_LIVES,
    time: 0,
    timer: 0,
    targetTime: 0,
    heat: 0,
    x: START_X,
    y: terrainY(COURSES[0], START_X),
    vx: 0,
    vy: 0,
    onGround: true,
    angle: 0,
    overheat: 0,
    nitro: 0,
    shield: false,
    multiplier: 1,
    multiplierTimer: 0,
    wobble: 0,
    airTime: 0,
    maxX: START_X,
    boost: false,
    clutch: false,
    tuck: false,
    particles: [],
    popups: [],
    rivals: [],
    pickups: [],
    gates: [],
    rocks: [],
    zones: [],
    strikes: [],
    flash: 0,
    flashText: "",
    camX: 0,
    accelerating: false,
    braking: false,
    phaseT: 0,
    phaseAge: 0,
    titleT: 0,
    clearSummary: null,
    message: "",
    invuln: 0,
    contactCooldown: 0,
    lightningFlash: 0,
    strikeTimer: 0,
    endingPlace: 1,
    savedCheckpoint: null,
    titleChoice: "continue",
    course: null,
    crash: null,
    failure: null,
  };

  function skipPressed(input) {
    if (!input) return false;
    const B = BUTTON_BITS;
    return (
      input.hit(B.A) ||
      input.hit(B.B) ||
      input.hit(B.UP) ||
      input.hit(B.DOWN) ||
      input.hit(B.LEFT) ||
      input.hit(B.RIGHT)
    );
  }

  function beatSkipPressed(input) {
    if (!input) return false;
    return input.hit(BUTTON_BITS.A) || input.hit(BUTTON_BITS.B);
  }

  function setFlash(text, t = 0.9) {
    s.flashText = text;
    s.flash = t;
  }

  function addScore(base) {
    const scoreMul = s.tuning ? s.tuning.scoreMul : 1;
    const gain = Math.max(0, Math.round(base * s.multiplier * scoreMul));
    s.score += gain;
    return gain;
  }

  function addPopup(text, color = "#ffe27a", wx = s.x, wy = s.y - 34) {
    s.popups.push({ x: wx, y: wy, text, color, life: 0.95, maxLife: 0.95 });
    if (s.popups.length > 18) s.popups.shift();
  }

  function spawnBurst(wx, wy, color, count = 8, speed = 70, grav = 45) {
    for (let i = 0; i < count; i += 1) {
      const ang = s.rng.next() * Math.PI * 2;
      const spd = speed * (0.35 + s.rng.next() * 0.85);
      s.particles.push({
        x: wx + (s.rng.next() - 0.5) * 6,
        y: wy + (s.rng.next() - 0.5) * 6,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        life: 0.35 + s.rng.next() * 0.35,
        maxLife: 0.7,
        color,
        size: s.rng.next() < 0.35 ? 3 : 2,
        grav,
      });
    }
  }

  function spawnDust(color, count = 1, speed = 35) {
    for (let i = 0; i < count; i += 1) {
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

  function updateParticles(dt) {
    for (const p of s.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.grav || 80) * dt;
    }
    s.particles = s.particles.filter((p) => p.life > 0);
  }

  function updatePopups(dt) {
    for (const p of s.popups) {
      p.life -= dt;
      p.y -= 22 * dt;
    }
    s.popups = s.popups.filter((p) => p.life > 0);
  }

  function loadLevel(level, options = {}) {
    const c = COURSES[level - 1];
    s.level = level;
    s.course = c;
    s.world = c.world;
    s.stage = c.stage;
    s.worldName = WORLD_NAMES[c.world];
    s.stageName = c.name;
    s.tuning = cycleTuning(s.cycle);
    s.rng = createRng(mixCycleSeed(stageSeed(s.seed, level), s.cycle));
    const pressure = s.tuning.pressureMul;
    const hpFactor = Math.min(1.75, Math.pow(Math.max(1, s.tuning.enemyHpMul), 0.12));
    s.rivalSpeedMul = (1 + (pressure - 1) * 0.42) * hpFactor;
    s.extraRacers = Math.min(2, Math.floor((pressure - 1) / 0.22));
    s.timePressure = pressure;
    const scaledTarget = Math.max(c.targetTime * 0.62, c.targetTime / pressure);
    s.time = 0;
    s.phase = "intro";
    s.phaseAge = 0;
    s.phaseT = options.retry ? 1.15 : 1.45;
    s.timer = scaledTarget;
    s.targetTime = scaledTarget;
    s.x = START_X;
    s.y = terrainY(c, START_X);
    s.vx = 0;
    s.vy = 0;
    s.onGround = true;
    s.angle = Math.atan(slopeAt(c, START_X));
    s.airTime = 0;
    s.maxX = START_X;
    s.wobble = 0;
    s.heat = 0;
    s.overheat = 0;
    s.nitro = 0;
    s.shield = false;
    s.multiplier = 1;
    s.multiplierTimer = 0;
    s.boost = false;
    s.clutch = false;
    s.tuck = false;
    s.bossPhase = 1;
    s.accelerating = false;
    s.braking = false;
    s.camX = 0;
    s.invuln = 0;
    s.contactCooldown = 0;
    s.flash = 0;
    s.flashText = "";
    s.lightningFlash = 0;
    s.particles = [];
    s.popups = [];
    s.strikes = [];
    s.clearSummary = null;
    s.crash = null;
    s.failure = null;
    s.pickups = c.pickups.map((p, i) => ({
      ...p,
      y: terrainY(c, p.x) - 18,
      collected: false,
      bob: i * 1.7,
    }));
    s.gates = c.gates.map((g, i) => ({ ...g, used: false, bob: i * 0.9 }));
    s.rocks = c.rocks.map((r) => ({ ...r, broken: false }));
    s.zones = c.zones.map((z) => ({ ...z, seen: false }));
    const rivalDefs = c.rivals.map((r) => ({ ...r }));
    const donorDefs = c.rivals.filter((r) => !r.boss);
    for (let k = 0; k < s.extraRacers; k += 1) {
      const donor = donorDefs[k % donorDefs.length] || c.rivals[0];
      rivalDefs.push({
        ...donor,
        name: `ECHO ${k + 1}`,
        start: (donor.start ?? 140) + 55 + k * 48,
        speed: donor.speed * 0.95,
        boss: false,
        mini: false,
      });
    }
    s.rivals = rivalDefs.map((r, i) => {
      const rx = r.start ?? 120 + i * 34;
      const tunedSpeed = r.speed * s.rivalSpeedMul;
      return {
        name: r.name,
        color: r.color,
        accent: r.accent,
        isBoss: !!r.boss,
        isMini: !!r.mini,
        isFinalBoss: !!r.finalBoss,
        x: rx,
        y: terrainY(c, rx),
        speed: tunedSpeed * 0.4,
        baseSpeed: tunedSpeed,
        stun: 0,
        contactCooldown: 0,
        finished: false,
        boost: 0,
        surgeTimer: r.boss ? 2.6 / pressure : 0,
        weave: i * 1.9,
      };
    });
    s.strikeTimer = c.weather.lightning ? 2.6 / pressure : Infinity;
    s.savedCheckpoint = {
      v: 1,
      seed: s.seed,
      level,
      world: c.world,
      stage: c.stage,
      score: Math.max(0, Math.floor(s.score)),
      lives: s.lives,
      cycle: s.cycle,
    };
    if (options.retry) {
      s.message = "TIME UP - RETRYING COURSE";
      setFlash("TIME UP - RETRY", 1.1);
    } else {
      s.message = `STAGE ${c.world}-${c.stage}: ${c.name}`;
    }
  }

  function beginRun(startCycle = 1) {
    const cycle = normalizeCycle(startCycle);
    s.score = 0;
    s.lives = BASE_LIVES;
    s.level = 1;
    s.cycle = cycle;
    s.tuning = cycleTuning(cycle);
    s.time = 0;
    s.particles = [];
    s.popups = [];
    s.clearSummary = null;
    s.flash = 0;
    s.flashText = "";
    s.endingPlace = 1;
    s.savedCheckpoint = null;
    loadLevel(1, { intro: true });
    s.mode = "playing";
  }

  function resumeCheckpoint(cp) {
    const valid = normalizeCheckpoint(cp);
    if (!valid) {
      beginRun();
      return;
    }
    s.seed = valid.seed;
    s.cycle = valid.cycle;
    s.tuning = cycleTuning(valid.cycle);
    s.score = valid.score;
    s.lives = valid.lives;
    s.level = valid.level;
    s.time = 0;
    s.particles = [];
    s.popups = [];
    s.clearSummary = null;
    s.flash = 0;
    s.flashText = "";
    s.endingPlace = 1;
    loadLevel(valid.level, { intro: true });
    s.mode = "playing";
  }

  function reset(newSeed = 1, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    const safeSeed = typeof newSeed === "number" && Number.isFinite(newSeed) ? newSeed : 1;
    s.seed = safeSeed;
    s.progress = normalizeProgress(opts.progress);
    s.selectedTier = "easy";
    s.cycle = 1;
    s.tuning = cycleTuning(1);
    s.rivalSpeedMul = 1;
    s.extraRacers = 0;
    s.timePressure = 1;
    s.bossPhase = 1;
    s.rng = createRng(mixCycleSeed(stageSeed(safeSeed, 1), 1));
    s.mode = "title";
    s.phase = "intro";
    s.level = 1;
    s.world = 1;
    s.stage = 1;
    s.worldName = WORLD_NAMES[1];
    s.stageName = COURSES[0].name;
    s.score = 0;
    s.lives = BASE_LIVES;
    s.time = 0;
    s.titleT = 0;
    s.timer = COURSES[0].targetTime;
    s.targetTime = COURSES[0].targetTime;
    s.heat = 0;
    s.overheat = 0;
    s.nitro = 0;
    s.shield = false;
    s.multiplier = 1;
    s.multiplierTimer = 0;
    s.x = START_X;
    s.y = terrainY(COURSES[0], START_X);
    s.vx = 0;
    s.vy = 0;
    s.onGround = true;
    s.angle = 0;
    s.wobble = 0;
    s.airTime = 0;
    s.maxX = START_X;
    s.boost = false;
    s.clutch = false;
    s.tuck = false;
    s.accelerating = false;
    s.braking = false;
    s.particles = [];
    s.popups = [];
    s.rivals = [];
    s.pickups = [];
    s.gates = [];
    s.rocks = [];
    s.zones = [];
    s.strikes = [];
    s.flash = 0;
    s.flashText = "";
    s.camX = 0;
    s.phaseT = 0;
    s.phaseAge = 0;
    s.clearSummary = null;
    s.message = "";
    s.invuln = 0;
    s.contactCooldown = 0;
    s.lightningFlash = 0;
    s.strikeTimer = 0;
    s.endingPlace = 1;
    s.savedCheckpoint = null;
    s.titleChoice = "continue";
    s.course = COURSES[0];
    s.crash = null;
    s.failure = null;
    const cp = normalizeCheckpoint(opts.checkpoint);
    if (cp) {
      s.seed = cp.seed;
      s.cycle = cp.cycle;
      s.tuning = cycleTuning(cp.cycle);
      s.savedCheckpoint = cp;
      s.selectedTier = tierKeyForCycle(cp.cycle);
      s.rng = createRng(mixCycleSeed(stageSeed(cp.seed, cp.level), cp.cycle));
    }
    if (opts.skipTitle === true) {
      if (cp) resumeCheckpoint(cp);
      else beginRun(1);
    }
  }

  function selectedTierCycle() {
    if (s.selectedTier === "ascend") return ascendStartCycle(s.progress);
    return standardTierCycle(s.selectedTier) || 1;
  }

  function startRun() {
    if (!isTierUnlocked(s.selectedTier, s.progress)) return;
    if (s.titleChoice === "continue" && s.savedCheckpoint) {
      const cpTier = tierKeyForCycle(s.savedCheckpoint.cycle);
      if (cpTier === s.selectedTier) {
        resumeCheckpoint(s.savedCheckpoint);
        return;
      }
    }
    beginRun(selectedTierCycle());
  }

  function getCheckpoint() {
    if (!s.savedCheckpoint) return null;
    return { ...s.savedCheckpoint };
  }

  // ---------- Hazards / pickups ----------

  function zoneAt(x) {
    for (const z of s.zones) {
      if (x >= z.x0 && x <= z.x1) return z;
    }
    return null;
  }

  function collectPickup(p) {
    p.collected = true;
    const gained = addScore(50 + s.level * 15);
    const bonusMul = s.tuning ? Math.min(4, s.tuning.bonusMul) : 1;
    const c = s.course;
    const sy = terrainY(c, p.x) - 18;
    switch (p.type) {
      case "nitro":
        s.nitro = Math.max(s.nitro, 2.5 * bonusMul);
        setFlash("NITRO CANISTER +" + gained, 0.95);
        addPopup("NITRO!", "#7be0ff", p.x, sy - 14);
        spawnBurst(p.x, sy, "#7be0ff", 12, 85, 10);
        break;
      case "cool":
        s.heat = 0;
        s.overheat = 0;
        setFlash("COOLING PACK - HEAT RESET +" + gained, 0.95);
        addPopup("HEAT 0%", "#bfe9ff", p.x, sy - 14);
        spawnBurst(p.x, sy, "#9fd8ef", 12, 80, 10);
        break;
      case "wrench":
        if (s.shield) {
          const extra = addScore(100 * bonusMul);
          addPopup("+" + extra, "#7df0a0", p.x, sy - 14);
          setFlash("WRENCH BONUS +" + extra, 0.9);
        } else {
          s.shield = true;
          setFlash("REPAIR WRENCH - SHIELD ON +" + gained, 0.95);
          addPopup("SHIELD ON", "#7df0a0", p.x, sy - 14);
        }
        spawnBurst(p.x, sy, "#7df0a0", 12, 80, 10);
        break;
      case "x2":
        s.multiplier = 2;
        s.multiplierTimer = 9 * Math.min(2, bonusMul);
        setFlash("SCORE x2! +" + gained, 0.95);
        addPopup("x2 SCORE!", "#ffdd55", p.x, sy - 14);
        spawnBurst(p.x, sy, "#ffdd55", 12, 85, 10);
        break;
      case "time":
        {
          const addTime = Math.round(5 * Math.min(3, bonusMul));
          s.timer = Math.min(99, s.timer + addTime);
          setFlash("EXTRA TIME +" + addTime + "s +" + gained, 0.95);
          addPopup("+" + addTime + " SEC", "#ff9ecf", p.x, sy - 14);
          spawnBurst(p.x, sy, "#ff9ecf", 12, 85, 10);
        }
        break;
      default:
        break;
    }
  }

  function hitRock(r) {
    const c = s.course;
    const gy = terrainY(c, r.x);
    s.invuln = 0.9;
    if (s.shield) {
      s.shield = false;
      r.broken = true;
      const gained = addScore(80);
      s.vx = Math.max(s.vx, 60);
      setFlash("SHIELD SMASHED ROCK +" + gained, 0.95);
      addPopup("SHIELD SMASH!", "#7df0a0", r.x, gy - 24);
      spawnBurst(r.x, gy - r.size * 2, "#c9d6e8", 12, 95, 150);
    } else {
      s.vx *= 0.45;
      s.wobble = Math.max(s.wobble, 0.85);
      s.timer = Math.max(0, s.timer - 0.8);
      s.x = Math.max(12, s.x - 5);
      setFlash("ROCK HIT! -0.8s", 0.95);
      addPopup("-0.8s", "#ff5a4d", r.x, gy - 24);
      spawnDust("#a8764a", 6, 70);
      spawnBurst(r.x, gy - r.size, "#b08a6a", 5, 65, 140);
    }
  }

  function hitLightning(st) {
    const c = s.course;
    const gy = terrainY(c, st.x);
    if (s.shield) {
      s.shield = false;
      s.vx *= 0.85;
      s.wobble = 0.2;
      setFlash("SHIELD GROUNDED THE BOLT!", 1.0);
      addPopup("SHIELD SAVE", "#7be0ff", st.x, gy - 40);
      spawnBurst(st.x, gy - 20, "#c9f6ff", 14, 110, 80);
    } else {
      s.vx *= 0.35;
      s.wobble = 1.0;
      s.timer = Math.max(0, s.timer - 2);
      s.invuln = Math.max(s.invuln, 0.6);
      setFlash("LIGHTNING STRIKE! -2s", 1.1);
      addPopup("-2s", "#ff5a4d", st.x, gy - 40);
      spawnBurst(st.x, gy - 18, "#eaffff", 18, 130, 120);
      spawnDust("#7be0ff", 6, 80);
    }
  }

  function handleRivalContact(r) {
    s.contactCooldown = 0.9;
    r.contactCooldown = 0.9;
    if (s.shield) {
      s.shield = false;
      r.stun = 0.9;
      r.speed *= 0.7;
      r.x = Math.max(16, r.x - 8);
      setFlash("SHIELD BLOCKED " + r.name + "!", 0.95);
      addPopup("SHIELD SAVE", "#7be0ff");
      spawnBurst(s.x, s.y - 18, "#7be0ff", 8, 80, 30);
    } else if (r.isBoss) {
      s.vx *= 0.45;
      s.wobble = Math.max(s.wobble, 0.85);
      s.timer = Math.max(0, s.timer - 1.0);
      s.x = Math.max(16, s.x - 6);
      r.stun = 0.35;
      r.speed *= 0.88;
      setFlash(`${r.name} RAM! -1s`, 0.95);
      addPopup("-1.0s", "#ff5a4d");
      spawnDust("#c99a5b", 5, 70);
    } else {
      s.vx *= 0.62;
      s.wobble = Math.max(s.wobble, 0.55);
      s.timer = Math.max(0, s.timer - 0.5);
      s.x = Math.max(16, s.x - 6);
      r.stun = 0.35;
      r.speed *= 0.88;
      setFlash("RIVAL CONTACT! -0.5s", 0.9);
      addPopup("-0.5s", "#ff5a4d");
      spawnDust("#c99a5b", 5, 70);
    }
  }

  // ---------- Rivals ----------

  function updateRivals(dt) {
    const c = s.course;
    for (const r of s.rivals) {
      if (r.contactCooldown > 0) r.contactCooldown -= dt;
      if (r.finished) continue;
      if (r.stun > 0) r.stun -= dt;
      if (r.boost > 0) r.boost -= dt;

      if (r.isBoss) {
        r.surgeTimer -= dt;
        if (r.surgeTimer <= 0) {
          r.boost = 1.4;
          const phasePressure = 1 + (s.bossPhase - 1) * 0.12;
          r.surgeTimer = (3.4 + s.rng.next() * 1.4) / (s.timePressure * phasePressure);
        }
      }

      const slope = clamp(slopeAt(c, r.x), -0.6, 0.6);
      let target = r.baseSpeed + slope * 16;
      const dx = s.x - r.x;

      // Rubber-banded racing so rivals stay in the fight.
      if (dx > 250) target *= 1.2;
      else if (dx < -320) target *= 0.86;

      // Drafting the player (rival tucked behind), or blocking when just ahead.
      if (dx > 18 && dx < 130) {
        target *= 1.1;
      } else if (dx < -8 && dx > -95) {
        const playerPace = Math.max(s.vx, r.baseSpeed * 0.88);
        const blockCap = r.baseSpeed * (r.isBoss ? 1.16 : 1.07) + (r.isBoss ? 12 : 5);
        target = Math.max(target, Math.min(blockCap, playerPace * 1.03));
        target *= 0.97 + Math.sin(s.time * 5 + r.weave) * 0.03;
      }
      if (r.boost > 0) {
        const finalPhase = r.isFinalBoss ? 1 + (s.bossPhase - 1) * 0.045 : 1;
        target *= Math.min(1.4, 1.22 * finalPhase);
      }
      if (r.stun > 0) target *= 0.55;

      const delta = clamp(target - r.speed, -170 * dt, 130 * dt);
      r.speed = Math.max(0, r.speed + delta);
      r.x += r.speed * dt;
      if (r.x >= c.finishX + 60) {
        r.x = c.finishX + 60;
        r.finished = true;
        r.speed = 0;
      }
      r.y = terrainY(c, r.x);

      if (
        s.phase === "race" &&
        r.contactCooldown <= 0 &&
        s.contactCooldown <= 0 &&
        Math.abs(r.x - s.x) < 17 &&
        Math.abs(r.y - s.y) < 28
      ) {
        handleRivalContact(r);
      }
    }
  }

  // ---------- Weather ----------

  function updateWeather(dt) {
    const c = s.course;
    if (!c.weather.lightning) return;
    s.strikeTimer -= dt;
    if (s.strikeTimer <= 0) {
      const tx = clamp(s.x + 100 + s.rng.next() * 160, 90, c.finishX - 40);
      s.strikes.push({ x: tx, warn: 1.0, strike: 0, hit: false, seed: s.rng.next() });
      s.strikeTimer = Math.max(0.7, (2.4 + s.rng.next() * 1.4) / s.timePressure);
    }
    for (const st of s.strikes) {
      if (st.warn > 0) {
        st.warn -= dt;
        if (st.warn <= 0) {
          st.warn = 0;
          st.strike = 0.24;
          s.lightningFlash = 0.35;
          const gy = terrainY(c, st.x);
          if (!st.hit && Math.abs(s.x - st.x) < 30 && s.y > gy - 64) {
            st.hit = true;
            hitLightning(st);
          }
          for (const r of s.rivals) {
            if (Math.abs(r.x - st.x) < 28) {
              r.stun = Math.max(r.stun, 0.9);
              r.speed *= 0.6;
            }
          }
          spawnBurst(st.x, gy - 20, "#eaffff", 8, 110, 110);
        }
      } else {
        st.strike -= dt;
      }
    }
    s.strikes = s.strikes.filter((st) => st.warn > 0 || st.strike > 0);
  }

  // ---------- Player physics ----------

  function checkInteractions(prevX) {
    const c = s.course;
    for (const p of s.pickups) {
      if (p.collected) continue;
      if (Math.abs(s.x - p.x) < 15 && Math.abs(s.y - 12 - p.y) < 30) {
        collectPickup(p);
      }
    }
    for (const g of s.gates) {
      if (g.used) continue;
      if (prevX < g.x && s.x >= g.x) {
        g.used = true;
        const bonusMul = s.tuning ? Math.min(4, s.tuning.bonusMul) : 1;
        s.nitro = Math.max(s.nitro, 1.5 * bonusMul);
        const gained = addScore(150);
        setFlash("BOOST GATE +" + gained, 0.85);
        addPopup("BOOST GATE +" + gained, "#7be0ff", g.x, terrainY(c, g.x) - 34);
        spawnBurst(g.x, terrainY(c, g.x) - 22, "#7be0ff", 12, 95, 20);
      }
    }
    if (s.invuln <= 0) {
      for (const r of s.rocks) {
        if (r.broken) continue;
        const rgy = terrainY(c, r.x);
        if (Math.abs(s.x - r.x) < 10 + r.size && s.y >= rgy - r.size * 2 - 4) {
          hitRock(r);
          break;
        }
      }
    }
  }

  function updatePlayer(input, dt) {
    const c = s.course;
    const ax = input.axisX();
    const ay = input.axisY();
    const accelInput = ax > 0 || ay < 0;
    const brakeInput = ax < 0 || ay > 0;
    const boostHeld = input.down(BUTTON_BITS.A) || input.hit(BUTTON_BITS.A);
    const clutchHeld = input.down(BUTTON_BITS.B) || input.hit(BUTTON_BITS.B);
    const tuckHeld = input.down(BUTTON_BITS.X) || input.hit(BUTTON_BITS.X);
    s.accelerating = accelInput;
    s.braking = brakeInput;
    s.clutch = clutchHeld;
    s.tuck = tuckHeld;

    if (s.contactCooldown > 0) s.contactCooldown -= dt;
    if (s.invuln > 0) s.invuln -= dt;

    if (s.multiplierTimer > 0) {
      s.multiplierTimer -= dt;
      if (s.multiplierTimer <= 0) {
        s.multiplierTimer = 0;
        s.multiplier = 1;
      }
    }

    const windPressure = Math.min(1.5, Math.sqrt(s.timePressure || 1));
    const windBase = (c.weather.wind || 0) * windPressure;
    const wind =
      windBase === 0
        ? 0
        : Math.round((Math.sin(s.time * 0.85) * 0.6 + Math.sin(s.time * 2.1 + 1.3) * 0.4) * windBase);

    // Heat / boost / nitro state.
    if (s.overheat > 0) {
      const coolRate = clutchHeld ? 1.9 : 1;
      s.overheat = Math.max(0, s.overheat - dt * coolRate);
      if (s.overheat <= 0) s.heat = Math.min(s.heat, 25);
    }
    if (s.nitro > 0) {
      s.nitro = Math.max(0, s.nitro - dt);
      s.boost = true;
      s.heat = Math.max(0, s.heat - (clutchHeld ? 26 : 10) * dt);
    } else if (s.overheat > 0) {
      s.boost = false;
    } else if (s.onGround && boostHeld && s.heat < 100) {
      s.boost = true;
      // Holding B while boosting vents heat but trims boost pace; X Aero Tuck
      // also trims engine heat while keeping full boost pace.
      const heatGain = (clutchHeld ? 16 : 38) * (tuckHeld ? 0.65 : 1);
      s.heat = Math.min(100, s.heat + heatGain * dt);
      if (s.heat >= 100) {
        s.heat = 100;
        s.overheat = 2.6;
        s.boost = false;
        setFlash("OVERHEAT!", 1.2);
        addPopup("OVERHEAT!", "#ff5a4d");
        spawnDust("#ff7a3d", 8, 65);
        spawnDust("#ffe27a", 4, 50);
      }
    } else {
      s.boost = false;
      const coolRate = (clutchHeld ? 44 : 13) * (tuckHeld ? 1.3 : 1);
      s.heat = Math.max(0, s.heat - coolRate * dt);
    }
    if (clutchHeld && s.onGround && s.heat > 4 && s.rng.chance(0.22)) {
      spawnDust("#7be0ff", 1, 22);
    }

    if (s.overheat > 0 && s.rng.chance(0.28)) {
      spawnDust(s.rng.chance(0.5) ? "#ff7a3d" : "#ffdd55", 1, 45);
    }

    const prevX = s.x;

    if (s.onGround) {
      const slope = clamp(slopeAt(c, s.x), -0.72, 0.72);
      const zone = zoneAt(s.x);
      let grip = c.weather.slick || 1;
      if (zone) {
        if (!zone.seen) {
          zone.seen = true;
          if (zone.type === "oil") {
            setFlash("OIL SLICK!", 0.85);
            addPopup("OIL!", "#c9a2ff");
          } else if (zone.type === "mud") {
            setFlash("MUD!", 0.8);
            addPopup("MUD!", "#c98a5b");
          } else if (zone.type === "puddle") {
            setFlash("PUDDLE!", 0.7);
          } else if (zone.type === "ice") {
            setFlash("BLACK ICE!", 0.85);
            addPopup("ICE!", "#bfeaff");
          } else if (zone.type === "snow") {
            setFlash("DEEP SNOW!", 0.8);
            addPopup("SNOW!", "#e8f6ff");
          } else if (zone.type === "flood") {
            setFlash("FLOOD WATER!", 0.8);
            addPopup("FLOOD!", "#9fd8ef");
          }
        }
        if (zone.type === "oil") grip *= 0.35;
        else if (zone.type === "ice") grip *= 0.45;
        else if (zone.type === "puddle") grip *= 0.7;
        else if (zone.type === "flood") grip *= 0.62;
      }
      if (clutchHeld) {
        // Clutch traction control keeps the tires hooked through slick zones.
        if (zone && (zone.type === "oil" || zone.type === "ice")) grip = Math.max(grip, 0.74);
        else grip = Math.max(grip, 0.95);
      }
      let maxSpd =
        s.overheat > 0 && s.nitro <= 0 ? OVERHEAT_MAX_SPEED : s.boost ? BOOST_MAX_SPEED : BASE_MAX_SPEED;
      if (zone && zone.type === "mud") maxSpd = Math.min(maxSpd, clutchHeld ? 96 : 68);
      else if (zone && zone.type === "snow") maxSpd = Math.min(maxSpd, clutchHeld ? 104 : 82);
      else if (zone && zone.type === "flood") maxSpd = Math.min(maxSpd, clutchHeld ? 106 : 88);
      else if (zone && zone.type === "sand") maxSpd = Math.min(maxSpd, 112);
      if (tuckHeld) maxSpd *= 1.04;
      if (s.wobble > 0) maxSpd *= 0.85;
      if (clutchHeld && s.boost) maxSpd *= 0.9;

      if (brakeInput) {
        s.vx -= 300 * grip * dt;
      } else if (s.boost) {
        s.vx += 290 * (clutchHeld ? 0.88 : 1) * dt;
      } else if (accelInput) {
        s.vx += 170 * grip * (clutchHeld ? 0.8 : 1) * dt;
      } else {
        s.vx -= (zone && zone.type === "oil" ? 10 : 42) * dt;
      }
      if (zone && zone.type === "mud") s.vx = Math.max(0, s.vx - 70 * dt);
      else if (zone && zone.type === "snow") s.vx = Math.max(0, s.vx - 38 * dt);
      else if (zone && zone.type === "flood") s.vx = Math.max(0, s.vx - 26 * dt);
      s.vx += slope * 145 * dt;
      if (s.vx < 0) s.vx = 0;
      if (s.vx > maxSpd) s.vx = Math.max(maxSpd, s.vx - 240 * dt);
      if (s.vx > maxSpd) s.vx = maxSpd;

      if (s.wobble > 0) s.wobble = Math.max(0, s.wobble - (clutchHeld ? 2.8 : 1) * dt);

      if (s.vx > 12 && (accelInput || s.boost) && s.rng.chance(s.boost ? 0.75 : 0.35)) {
        const dustColor = s.boost
          ? s.rng.chance(0.5)
            ? "#ffb347"
            : "#d9a066"
          : "#c99a5b";
        spawnDust(dustColor, 1, 30);
      }
      if (clutchHeld && s.vx > 16 && s.rng.chance(0.25)) {
        spawnDust("#7be0ff", 1, 24);
      }
      if (zone && s.vx > 20) {
        if (zone.type === "mud" && s.rng.chance(0.45)) spawnDust("#4a3423", 1, 30);
        else if (zone.type === "puddle" && s.rng.chance(0.45)) spawnDust("#9fd8ef", 1, 35);
        else if (zone.type === "ice" && s.rng.chance(0.45)) spawnDust("#dff6ff", 1, 30);
        else if (zone.type === "snow" && s.rng.chance(0.45)) spawnDust("#f4fbff", 1, 35);
        else if (zone.type === "flood" && s.rng.chance(0.45)) spawnDust("#9fd8ef", 1, 35);
      }

      s.angle = Math.atan(slope);
      const dx = s.vx * dt;
      const newX = s.x + dx;

      if (newX >= c.finishX) {
        s.x = c.finishX;
        s.y = terrainY(c, c.finishX);
        finishCourse();
        return;
      }

      const lipSlope = clamp(slopeAt(c, s.x - 2), -0.72, 0.72);
      const predictedY = s.y + lipSlope * dx;
      const groundNew = terrainY(c, newX);

      if (groundNew > predictedY + 1.2 && lipSlope < -0.12) {
        // Launch off a ramp lip.
        s.onGround = false;
        s.x = newX;
        s.y = predictedY;
        s.vy = lipSlope * s.vx * 1.08;
        s.airTime = 0;
        s.angle = Math.atan(lipSlope);
        spawnDust(s.boost ? "#ffb347" : "#d9a066", 3, 40);
      } else if (groundNew > predictedY + 7) {
        // Roll off a cliff or drop.
        s.onGround = false;
        s.x = newX;
        s.y = predictedY;
        s.vy = lipSlope * s.vx;
        s.airTime = 0;
        spawnDust("#c99a5b", 2, 30);
      } else {
        s.x = Math.max(16, newX);
        s.y = groundNew;
        s.vy = 0;
        s.angle = Math.atan(clamp(slopeAt(c, s.x), -0.95, 0.95));
      }
    } else {
      // Airborne: Right noses down, Left noses up, with forgiving auto-leveling.
      // Holding B (Clutch) is an air brake: faster leveling, floatier fall, drag.
      // X Aero Tuck steadies the bike and cuts wind push.
      if (ax !== 0) s.angle += ax * (clutchHeld ? 0.9 : tuckHeld ? 1.6 : 2.4) * dt;
      s.angle += (0 - s.angle) * (clutchHeld ? 9.0 : tuckHeld ? 6.4 : 4.2) * dt;
      s.angle = clamp(s.angle, -1.2, 1.2);
      if (clutchHeld) {
        s.vy += GRAVITY * 0.8 * dt;
        s.vx = Math.max(0, s.vx - s.vx * 0.32 * dt);
        if (s.rng.chance(0.16)) spawnDust("#dff6ff", 1, 20);
      } else if (tuckHeld) {
        s.vy += GRAVITY * dt;
        s.vx = Math.max(0, s.vx - s.vx * 0.03 * dt);
      } else {
        s.vy += GRAVITY * dt;
        s.vx = Math.max(0, s.vx - s.vx * 0.06 * dt);
      }
      if (wind !== 0) {
        const windPush = tuckHeld ? 0.16 : 0.45;
        s.vx = clamp(s.vx + wind * windPush * dt, 0, BOOST_MAX_SPEED * 1.08);
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.airTime += dt;

      if (s.x >= c.finishX) {
        s.x = c.finishX;
        s.y = Math.min(s.y, terrainY(c, c.finishX));
        finishCourse();
        return;
      }
      if (s.x < 0) s.x = 0;
      const gy = terrainY(c, s.x);
      if (s.y >= gy) {
        const gSlope = slopeAt(c, s.x);
        const groundAng = Math.atan(clamp(gSlope, -0.9, 0.9));
        let diff = s.angle - groundAng;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const absDiff = Math.abs(diff);
        const wasAir = s.airTime;
        s.y = gy;
        s.vy = 0;
        s.onGround = true;
        s.angle = groundAng;

        if (absDiff <= 0.62) {
          if (wasAir > 0.12) {
            const bonus = 10 + Math.min(60, Math.round(wasAir * 90));
            const gained = addScore(bonus);
            setFlash("CLEAN LANDING +" + gained, 0.72);
            addPopup("+" + gained, "#ffe27a");
            spawnDust("#c99a5b", 3, 38);
          }
          s.wobble = 0;
          if (s.vx > BOOST_MAX_SPEED) s.vx = BOOST_MAX_SPEED;
        } else if (s.shield && absDiff > 1.25) {
          s.shield = false;
          s.vx *= 0.9;
          s.wobble = 0.15;
          setFlash("SHIELD LANDING ASSIST!", 0.9);
          addPopup("SHIELD SAVE", "#7be0ff");
          spawnBurst(s.x, s.y - 16, "#7be0ff", 8, 70, 40);
        } else {
          const factor = Math.max(0.68, 1 - absDiff * 0.34);
          s.vx *= factor;
          s.wobble = Math.min(0.95, 0.3 + absDiff * 0.4);
          if (absDiff > 1.35 && s.vx > 60) {
            s.vx *= 0.8;
            s.wobble = 1.0;
            s.timer = Math.max(0, s.timer - 1.0);
            setFlash("WIPEOUT! -1s", 1.0);
            addPopup("-1s", "#ff5a4d");
            spawnDust("#c99a5b", 10, 85);
          } else {
            setFlash("ROUGH LANDING", 0.7);
            spawnDust("#a8764a", 5, 60);
          }
        }
        s.airTime = 0;
      }
    }

    checkInteractions(prevX);

    // Progress score.
    if (s.x > s.maxX) {
      const gain = Math.floor((s.x - s.maxX) / 2);
      if (gain > 0) {
        addScore(gain);
        s.maxX += gain * 2;
      }
    }
  }

  function enterFailureBeat(cause, final) {
    const c = s.course || COURSES[0];
    s.crash = {
      title: cause.title,
      line: cause.line,
      causeLine: cause.cause,
      livesAfter: s.lives,
      final,
      age: 0,
    };
    s.failure = { title: cause.title, line: cause.line, cause: cause.cause };
    s.phase = final ? "defeat" : "crash";
    s.phaseAge = 0;
    s.phaseT = final ? DEFEAT_BEAT_TIME : CRASH_BEAT_TIME;
    s.boost = false;
    s.clutch = false;
    s.accelerating = false;
    s.braking = false;
    s.vx = 0;
    s.wobble = 1;
    s.invuln = 0;
    s.flash = 0;
    s.flashText = "";
    s.message = final ? `OUT OF LIVES - ${cause.title}` : `${cause.title} - RETRYING COURSE`;
    // Crash burst: sparks, debris, dust and a smoke puff at the bike.
    const gy = terrainY(c, s.x);
    spawnBurst(s.x, Math.min(s.y, gy) - 14, "#ffdd55", 14, 120, 95);
    spawnBurst(s.x, Math.min(s.y, gy) - 10, "#ff7a3d", 10, 95, 120);
    spawnBurst(s.x, Math.min(s.y, gy) - 6, "#e8f0f8", 8, 135, 145);
    spawnDust("#c99a5b", 10, 105);
    addPopup(final ? "OUT OF LIVES" : cause.title, "#ff5a4d");
  }

  function timeoutLevel() {
    const cause = failureCauseFor(s.course, s);
    s.lives = Math.max(0, s.lives - 1);
    if (s.lives <= 0) {
      enterFailureBeat(cause, true);
      return;
    }
    enterFailureBeat(cause, false);
  }

  function finishCourse() {
    const c = s.course;
    let ahead = 0;
    for (const r of s.rivals) {
      if (r.x > c.finishX) ahead += 1;
    }
    const place = 1 + ahead;
    const timeLeft = Math.max(0, Math.ceil(s.timer));
    const timeBonus = addScore(timeLeft * 25);
    const clearBonus = addScore(600 + s.level * 200);
    const placeBonus = addScore(place === 1 ? 250 * s.level : 80);
    const total = timeBonus + clearBonus + placeBonus;
    s.endingPlace = place;

    if (s.level >= LEVELS) {
      const champ = addScore(2000);
      const nextC = nextCycle(s.cycle);
      s.phase = "champion";
      s.phaseAge = 0;
      s.phaseT = CHAMPION_BEAT_TIME;
      s.endingPlace = place;
      s.message =
        place === 1
          ? "RIVET SHATTERS BARON SLAG'S STORM RIG AND WINS THE TEMPEST COAST GRAND PRIX!"
          : "RIVET CONQUERS THE TEMPEST COAST GRAND PRIX!";
      s.clearSummary = {
        place,
        timeBonus,
        clearBonus,
        placeBonus,
        championship: champ,
        total: total + champ,
        cycle: s.cycle,
        nextCycle: nextC,
      };
      // Preserve the next-cycle checkpoint at 1-1 for the shell to persist.
      s.savedCheckpoint = {
        v: 1,
        seed: s.seed,
        level: 1,
        world: 1,
        stage: 1,
        score: 0,
        lives: BASE_LIVES,
        cycle: nextC,
      };
      setFlash(s.message, 1.6);
      addPopup(place === 1 ? "STORM ENGINE BROKEN!" : "GRAND PRIX WIN!", "#ffdd55");
      spawnBurst(s.x, s.y - 20, "#ffdd55", 20, 120, 60);
      spawnBurst(s.x, s.y - 24, "#7be0ff", 10, 95, 30);
      return;
    }

    if (s.level % 3 === 0) {
      const clearedWorld = c.world;
      const worldBonus = addScore(1000 + clearedWorld * 250);
      s.endingPlace = place;
      s.phase = "worldclear";
      s.phaseAge = 0;
      s.phaseT = WORLD_CLEAR_BEAT_TIME;
      s.clearSummary = {
        place,
        timeBonus,
        clearBonus,
        placeBonus,
        worldBonus,
        total: total + worldBonus,
        worldCleared: clearedWorld,
      };
      s.message = `WORLD ${clearedWorld} CLEAR - ${WORLD_NAMES[clearedWorld]}!`;
      setFlash(`WORLD ${clearedWorld} CLEAR! +${total + worldBonus}`, 1.6);
      addPopup(`WORLD ${clearedWorld} CLEAR!`, "#ffdd55");
      spawnBurst(s.x, s.y - 20, "#ffdd55", 18, 110, 60);
      spawnBurst(s.x, s.y - 26, "#7be0ff", 8, 85, 30);
      return;
    }

    s.phase = "clear";
    s.phaseAge = 0;
    s.phaseT = CLEAR_BEAT_TIME;
    s.clearSummary = { place, timeBonus, clearBonus, placeBonus, total };
    s.message = `${c.name} CLEARED!`;
    setFlash("STAGE CLEAR! +" + total, 1.5);
    addPopup("STAGE CLEAR!", "#ffdd55");
    spawnBurst(s.x, s.y - 20, "#ffdd55", 16, 100, 60);
  }

  function updateMultiPhaseBoss() {
    const c = s.course;
    if (!c || !c.multiPhase) return;
    const progress = s.x / c.finishX;
    const want = progress >= 0.68 ? 3 : progress >= 0.35 ? 2 : 1;
    if (want <= s.bossPhase) return;
    s.bossPhase = want;
    const boss = s.rivals.find((r) => r.isFinalBoss);
    if (boss) {
      boss.boost = 1.8;
      boss.surgeTimer = 0.5 / Math.max(1, s.timePressure);
      boss.speed += 14 + (want - 2) * 7;
      boss.baseSpeed *= want === 2 ? 1.03 : 1.04;
    }
    s.message = want === 2 ? "BARON SLAG PHASE 2 - STORM ENGINE!" : "BARON SLAG PHASE 3 - FINAL SPRINT!";
    setFlash(want === 2 ? "SLAG PHASE 2 - STORM ENGINE!" : "SLAG PHASE 3 - FINAL SPRINT!", 1.35);
    addPopup(want === 2 ? "PHASE 2" : "PHASE 3", "#ff5a4d", s.x + 72, s.y - 46);
    s.lightningFlash = 0.35;
    spawnBurst(s.x + 72, s.y - 24, "#ff5a4d", 16, 120, 40);
  }

  function updateRace(input, dt) {
    s.timer -= dt;
    if (s.timer <= 0) {
      s.timer = 0;
      timeoutLevel();
      return;
    }
    updateMultiPhaseBoss();
    updateWeather(dt);
    updateRivals(dt);
    updatePlayer(input, dt);
    if (s.phase === "race") updateMultiPhaseBoss();
  }

  function update(input, dt) {
    const step = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 1 / 60;
    if (s.mode === "title") {
      s.titleT += step;
      if (input) {
        const B = BUTTON_BITS;
        if (input.hit(B.RIGHT) || input.hit(B.LEFT)) {
          const dir = input.hit(B.RIGHT) ? 1 : -1;
          const idx = TIER_KEYS.indexOf(s.selectedTier);
          const base = idx < 0 ? 0 : idx;
          s.selectedTier = TIER_KEYS[(base + dir + TIER_KEYS.length) % TIER_KEYS.length];
        }
        if (s.savedCheckpoint) {
          if (input.hit(B.UP)) s.titleChoice = "continue";
          else if (input.hit(B.DOWN)) s.titleChoice = "new";
        }
      }
      return;
    }
    s.time += step;
    if (s.flash > 0) s.flash = Math.max(0, s.flash - step);
    if (s.lightningFlash > 0) s.lightningFlash = Math.max(0, s.lightningFlash - step);
    updateParticles(step);
    updatePopups(step);

    if (s.mode !== "playing") return;
    s.phaseAge += step;

    if (s.phase === "intro") {
      s.phaseT -= step;
      s.camX = 0;
      if ((s.phaseAge > 0.22 && skipPressed(input)) || s.phaseT <= 0) {
        s.phase = "race";
        s.phaseAge = 0;
        s.phaseT = 0;
        s.message = "";
      }
      return;
    }

    if (s.phase === "crash" || s.phase === "defeat") {
      s.phaseT -= step;
      if (s.crash) s.crash.age += step;
      const delay = s.phase === "defeat" ? DEFEAT_SKIP_DELAY : CRASH_SKIP_DELAY;
      if ((s.phaseAge > delay && beatSkipPressed(input)) || s.phaseT <= 0) {
        if (s.phase === "defeat") {
          s.mode = "over";
          s.phase = "ended";
          s.phaseAge = 0;
          s.message = s.failure ? `OUT OF LIVES - ${s.failure.title}` : "OUT OF LIVES - TIME UP";
          addPopup("OUT OF LIVES", "#ff5a4d");
        } else {
          loadLevel(s.level, { retry: true });
        }
      }
      return;
    }

    if (s.phase === "worldclear") {
      s.phaseT -= step;
      if ((s.phaseAge > WORLD_CLEAR_SKIP_DELAY && beatSkipPressed(input)) || s.phaseT <= 0) {
        if (s.level < LEVELS) {
          s.level += 1;
          loadLevel(s.level, { intro: true });
        }
      }
      return;
    }

    if (s.phase === "clear") {
      s.phaseT -= step;
      if ((s.phaseAge > CLEAR_SKIP_DELAY && beatSkipPressed(input)) || s.phaseT <= 0) {
        if (s.level < LEVELS) {
          s.level += 1;
          loadLevel(s.level, { intro: true });
        }
      }
      return;
    }

    if (s.phase === "champion") {
      s.phaseT -= step;
      if ((s.phaseAge > CHAMPION_SKIP_DELAY && beatSkipPressed(input)) || s.phaseT <= 0) {
        s.mode = "won";
        s.phase = "ending";
        s.phaseAge = 0;
        s.message =
          s.endingPlace === 1
            ? "RIVET SHATTERS BARON SLAG'S STORM RIG AND WINS THE TEMPEST COAST GRAND PRIX!"
            : "RIVET CONQUERS THE TEMPEST COAST GRAND PRIX!";
      }
      return;
    }

    if (s.phase === "race") {
      updateRace(input, step);
      if (s.course) s.camX = clamp(s.x - 100, 0, s.course.terrainMax - W);
    }
  }

  // ---------- Rendering: helpers ----------

  function drawBackground(ctx, c, camX, time, flash) {
    const theme = c.theme;
    if (theme === "foundry") {
      ctx.fillStyle = "#141a33";
      ctx.fillRect(0, 0, W, 44);
      ctx.fillStyle = "#2a2344";
      ctx.fillRect(0, 44, W, 44);
      ctx.fillStyle = "#5a2d4e";
      ctx.fillRect(0, 88, W, 30);
      ctx.fillStyle = "#9a4a4a";
      ctx.fillRect(0, 118, W, 28);
      ctx.fillStyle = "#d17a4d";
      ctx.fillRect(0, 146, W, 30);
      ctx.fillStyle = "#e88f55";
      ctx.fillRect(0, 176, W, 64);

      // Low striped sun.
      const sunX = Math.round(246 - camX * 0.03);
      ctx.fillStyle = "#ffcf5a";
      ctx.fillRect(sunX, 102, 30, 26);
      ctx.fillStyle = "#ffe27a";
      ctx.fillRect(sunX + 4, 106, 18, 16);
      ctx.fillStyle = "#f0a94a";
      ctx.fillRect(sunX, 114, 30, 3);
      ctx.fillRect(sunX, 120, 30, 3);

      // Distant foundry silhouettes and mesas.
      for (let i = 0; i < 6; i += 1) {
        const span = 760;
        const mx = Math.floor(wrap(i * 158 - camX * 0.18, span)) - 100;
        if (i % 2 === 0) {
          const mh = 34 + ((i * 23) % 26);
          ctx.fillStyle = "#4a3347";
          ctx.fillRect(mx, 205 - mh, 100, mh);
          ctx.fillRect(mx + 16, 205 - mh - 12, 54, 14);
          ctx.fillStyle = "#5f4050";
          ctx.fillRect(mx + 16, 205 - mh - 12, 54, 3);
        } else {
          ctx.fillStyle = "#463044";
          ctx.fillRect(mx, 176, 58, 40);
          ctx.fillStyle = "#543a4e";
          ctx.fillRect(mx + 8, 132, 9, 46);
          ctx.fillRect(mx + 36, 146, 8, 32);
          ctx.fillStyle = "#ffcf5a";
          for (let l = 0; l < 3; l += 1) {
            if ((i + l) % 2 === 0) ctx.fillRect(mx + 12 + l * 14, 184, 4, 4);
          }
          // Smoke puffs drifting up from the stacks.
          const smoke = wrap(time * 10 + i * 9, 34);
          ctx.fillStyle = "rgba(190,170,190,0.4)";
          ctx.fillRect(mx + 9 - Math.floor(smoke * 0.2), 128 - Math.floor(smoke), 8, 5);
          ctx.fillRect(mx + 37 - Math.floor(smoke * 0.15), 142 - Math.floor(smoke), 6, 4);
        }
      }

      // Closer slag heaps.
      for (let i = 0; i < 8; i += 1) {
        const span = 640;
        const mx = Math.floor(wrap(i * 112 - camX * 0.38, span)) - 60;
        const mh = 18 + ((i * 17) % 26);
        ctx.fillStyle = "#38262f";
        ctx.fillRect(mx, 214 - mh, 84, mh);
        ctx.fillRect(mx + 16, 214 - mh - 8, 42, 9);
        ctx.fillStyle = "#4a3038";
        ctx.fillRect(mx + 16, 214 - mh - 8, 42, 2);
      }

      // Warm drifting embers.
      for (let i = 0; i < 18; i += 1) {
        const ex = Math.round(wrap(i * 71 + time * (9 + (i % 3) * 5) - camX * 0.45, W + 20)) - 10;
        const ey = Math.round(120 - wrap(time * (10 + (i % 4) * 3) + i * 29, 110));
        ctx.fillStyle = i % 3 === 0 ? "#ffdd55" : "#ff9a5a";
        ctx.fillRect(ex, ey, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
      }
    } else if (theme === "gulch") {
      ctx.fillStyle = "#10162b";
      ctx.fillRect(0, 0, W, 40);
      ctx.fillStyle = "#1e2440";
      ctx.fillRect(0, 40, W, 36);
      ctx.fillStyle = "#343253";
      ctx.fillRect(0, 76, W, 32);
      ctx.fillStyle = "#584466";
      ctx.fillRect(0, 108, W, 26);
      ctx.fillStyle = "#7c5670";
      ctx.fillRect(0, 134, W, 24);
      ctx.fillStyle = "#a36a6e";
      ctx.fillRect(0, 158, W, 26);
      ctx.fillStyle = "#5a4a68";
      ctx.fillRect(0, 184, W, 56);

      // Heavy rain clouds.
      for (let i = 0; i < 7; i += 1) {
        const span = 460;
        const cx = Math.floor(wrap(i * 91 - camX * 0.07, span)) - 60;
        const cy = 22 + ((i * 13) % 34);
        ctx.fillStyle = i % 2 === 0 ? "#2b3150" : "#3a4164";
        ctx.fillRect(cx, cy, 78, 12);
        ctx.fillRect(cx + 12, cy - 6, 46, 8);
        ctx.fillRect(cx + 26, cy + 12, 34, 5);
      }

      // Distant canyon mesas.
      for (let i = 0; i < 5; i += 1) {
        const span = 720;
        const mx = Math.floor(wrap(i * 164 - camX * 0.16, span)) - 90;
        const mh = 38 + ((i * 29) % 30);
        ctx.fillStyle = "#2f2b45";
        ctx.fillRect(mx, 205 - mh, 110, mh);
        ctx.fillRect(mx + 18, 205 - mh - 10, 56, 12);
        ctx.fillStyle = "#40395a";
        ctx.fillRect(mx + 18, 205 - mh - 10, 56, 3);
      }
      // Closer canyon walls and arches.
      for (let i = 0; i < 7; i += 1) {
        const span = 640;
        const mx = Math.floor(wrap(i * 106 - camX * 0.34, span)) - 50;
        const mh = 20 + ((i * 19) % 30);
        ctx.fillStyle = "#3a2c44";
        ctx.fillRect(mx, 214 - mh, 74, mh);
        if (i % 3 === 0) {
          ctx.fillStyle = "#2b2035";
          ctx.fillRect(mx + 16, 214 - mh, 12, mh);
        } else {
          ctx.fillStyle = "#4c3a56";
          ctx.fillRect(mx + 10, 214 - mh - 5, 34, 6);
        }
      }
      // Distant rain curtains.
      for (let i = 0; i < 26; i += 1) {
        const rx = Math.round(wrap(i * 53 - camX * 0.5, W + 20)) - 10;
        const ry = Math.round(wrap(time * 150 + i * 37, 190));
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = "#a9c7e8";
        ctx.fillRect(rx, ry, 1, 12);
      }
      ctx.globalAlpha = 1;
    } else if (theme === "mesa") {
      const stormy = !!c.weather.storm;
      const sky = stormy
        ? ["#1e1630", "#2e1e3a", "#4a2a40", "#6a3444", "#8a4248", "#a85048"]
        : ["#12284c", "#1b3a62", "#2e5074", "#5e5476", "#a86a5e", "#dd8c5c"];
      const bands = [0, 32, 62, 92, 122, 150];
      for (let i = 0; i < bands.length; i += 1) {
        ctx.fillStyle = sky[i];
        const y0 = bands[i];
        const y1 = i + 1 < bands.length ? bands[i + 1] : 190;
        ctx.fillRect(0, y0, W, y1 - y0);
      }
      ctx.fillStyle = stormy ? "#3a2630" : "#b8764e";
      ctx.fillRect(0, 190, W, 50);

      // Blazing desert sun (dimmed behind the dust storm).
      const sunX = Math.round(wrap(250 - camX * 0.03, 420)) - 40;
      const sunY = stormy ? 88 : 96;
      ctx.fillStyle = stormy ? "rgba(255,170,110,0.35)" : "rgba(255,210,122,0.28)";
      ctx.fillRect(sunX - 10, sunY - 10, 54, 48);
      ctx.fillStyle = stormy ? "#b06a58" : "#ffcf5a";
      ctx.fillRect(sunX, sunY, 34, 28);
      ctx.fillStyle = stormy ? "#d08a66" : "#fff3b0";
      ctx.fillRect(sunX + 5, sunY + 4, 22, 18);
      ctx.fillStyle = stormy ? "#8a4a48" : "#f0a94a";
      ctx.fillRect(sunX, sunY + 11, 34, 3);
      ctx.fillRect(sunX, sunY + 18, 34, 3);

      // Far red mesas with flat caps.
      for (let i = 0; i < 6; i += 1) {
        const span = 840;
        const mx = Math.floor(wrap(i * 176 - camX * 0.15, span)) - 110;
        const mh = 32 + ((i * 27) % 34);
        const mw = 104 + ((i * 17) % 32);
        ctx.fillStyle = stormy ? "#3a2434" : "#7a4640";
        ctx.fillRect(mx, 192 - mh, mw, mh);
        ctx.fillRect(mx + 16, 192 - mh - 12, mw - 36, 13);
        ctx.fillStyle = stormy ? "#5a3a44" : "#a3604a";
        ctx.fillRect(mx + 16, 192 - mh - 12, mw - 36, 2);
        ctx.fillStyle = stormy ? "#2c1a2a" : "#5e3534";
        ctx.fillRect(mx + 8, 192 - mh, 5, mh);
        ctx.fillRect(mx + mw - 16, 192 - mh + 6, 4, mh - 6);
      }

      // Near canyon buttes and rock spires.
      for (let i = 0; i < 8; i += 1) {
        const span = 660;
        const mx = Math.floor(wrap(i * 112 - camX * 0.34, span)) - 60;
        const mh = 16 + ((i * 23) % 30);
        ctx.fillStyle = stormy ? "#2a1a26" : "#4e2c2c";
        if (i % 3 === 0) {
          ctx.fillRect(mx, 210 - mh, 26, mh);
          ctx.fillRect(mx + 4, 210 - mh - 12, 12, 13);
          ctx.fillStyle = stormy ? "#3e2832" : "#6e4036";
          ctx.fillRect(mx + 4, 210 - mh - 12, 12, 2);
        } else {
          ctx.fillRect(mx, 206 - mh, 68, mh);
          ctx.fillStyle = stormy ? "#3e2832" : "#6e4036";
          ctx.fillRect(mx + 8, 206 - mh - 5, 40, 6);
          // Prickly pear / scrub silhouette.
          ctx.fillStyle = stormy ? "#1a1220" : "#31402e";
          ctx.fillRect(mx + 50, 206 - 9, 3, 9);
          ctx.fillRect(mx + 46, 206 - 8, 3, 2);
          ctx.fillRect(mx + 54, 206 - 10, 3, 2);
        }
      }

      // Heat-haze / blowing dust streaks.
      const dustCount = stormy ? 44 : 16;
      for (let i = 0; i < dustCount; i += 1) {
        const speed = stormy ? 150 + (i % 4) * 24 : 14 + (i % 3) * 7;
        const dx = Math.round(wrap(i * 71 + time * speed - camX * (stormy ? 0.9 : 0.35), W + 36)) - 18;
        const dy = 128 + ((i * 37) % 82) + Math.round(Math.sin(time * 2 + i) * 3);
        ctx.globalAlpha = stormy ? 0.34 : 0.2;
        ctx.fillStyle = stormy ? "#e0a46a" : "#f2c27a";
        ctx.fillRect(dx, dy, stormy ? 16 + (i % 3) * 8 : 5 + (i % 2) * 4, stormy ? 2 : 1);
      }
      ctx.globalAlpha = 1;
    } else if (theme === "glacier") {
      const blizzard = !!c.weather.blizzard;
      const sky = blizzard
        ? ["#0c1628", "#13233c", "#1b3454", "#254a6e", "#3a6788", "#6b96b0"]
        : ["#071024", "#0d1c3c", "#142b55", "#1e416e", "#2f5f8a", "#79b8cf"];
      const bands = [0, 30, 60, 90, 120, 148];
      for (let i = 0; i < bands.length; i += 1) {
        ctx.fillStyle = sky[i];
        const y0 = bands[i];
        const y1 = i + 1 < bands.length ? bands[i + 1] : 190;
        ctx.fillRect(0, y0, W, y1 - y0);
      }
      ctx.fillStyle = blizzard ? "#5c7e96" : "#9fd0e4";
      ctx.fillRect(0, 190, W, 50);

      // Aurora ribbons.
      for (let r = 0; r < 3; r += 1) {
        const colors = ["rgba(123,224,255,0.22)", "rgba(160,255,200,0.18)", "rgba(201,162,255,0.16)"];
        ctx.fillStyle = colors[r];
        for (let x = 0; x < W; x += 8) {
          const wave = Math.sin((x + time * (14 + r * 6) + camX * 0.05) * 0.026 + r * 1.7);
          const y = 36 + r * 17 + Math.round(wave * 12);
          ctx.fillRect(x, y, 8, 5 + ((x / 8 + r) % 3));
        }
      }
      // Frost stars.
      for (let i = 0; i < 28; i += 1) {
        const sx = Math.round(wrap(i * 59 - camX * 0.05, W));
        const sy = 14 + ((i * 23) % 74);
        ctx.fillStyle = i % 3 === 0 ? "#e8fbff" : "#9fd8ef";
        if (i % 4 !== 0 || Math.floor(time * 2 + i) % 2 === 0) {
          ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1);
        }
      }
      // Distant ice peaks.
      for (let i = 0; i < 6; i += 1) {
        const span = 840;
        const mx = Math.floor(wrap(i * 176 - camX * 0.13, span)) - 120;
        const peak = 50 + ((i * 29) % 34);
        ctx.fillStyle = blizzard ? "#223a54" : "#2b4d6e";
        for (let sIdx = 0; sIdx < 7; sIdx += 1) {
          const w = 30 - Math.abs(sIdx - 3) * 6;
          const h = peak - Math.abs(sIdx - 3) * 9;
          ctx.fillRect(mx + sIdx * 20, 194 - h, Math.max(4, w), h);
        }
        ctx.fillStyle = blizzard ? "#7fa6bd" : "#dff6ff";
        ctx.fillRect(mx + 60, 194 - peak, 13, 3);
        ctx.fillRect(mx + 65, 194 - peak + 3, 4, 5);
      }
      // Near ice shelves and pines.
      for (let i = 0; i < 8; i += 1) {
        const span = 680;
        const mx = Math.floor(wrap(i * 108 - camX * 0.34, span)) - 60;
        const mh = 14 + ((i * 21) % 26);
        ctx.fillStyle = blizzard ? "#2c4a62" : "#3c6482";
        ctx.fillRect(mx, 212 - mh, 78, mh);
        ctx.fillStyle = blizzard ? "#b8d8e8" : "#e8fbff";
        ctx.fillRect(mx, 212 - mh, 78, 2);
        if (i % 2 === 0) {
          ctx.fillStyle = "#173044";
          for (let k = 0; k < 3; k += 1) {
            ctx.fillRect(mx + 46 + k * 2, 212 - mh - 14 + k * 4, 10 - k * 3, 5);
          }
        }
      }
      // Blowing snow streaks.
      const snowCount = blizzard ? 46 : 22;
      for (let i = 0; i < snowCount; i += 1) {
        const sp = blizzard ? 160 + (i % 4) * 28 : 34 + (i % 3) * 14;
        const dx = Math.round(wrap(i * 67 + time * sp - camX * 0.55, W + 30)) - 15;
        const dy = Math.round(wrap(i * 31 + time * (blizzard ? 80 : 42), 196));
        ctx.globalAlpha = blizzard ? 0.4 : 0.28;
        ctx.fillStyle = "#e8fbff";
        ctx.fillRect(dx, dy, blizzard ? 7 : 3, 1);
      }
      ctx.globalAlpha = 1;
    } else if (theme === "tempest") {
      const hurricane = !!c.weather.hurricane;
      ctx.fillStyle = flash > 0 ? "#24365a" : "#0a1322";
      ctx.fillRect(0, 0, W, 38);
      ctx.fillStyle = flash > 0 ? "#2d4268" : "#101d30";
      ctx.fillRect(0, 38, W, 38);
      ctx.fillStyle = flash > 0 ? "#36507a" : "#182a42";
      ctx.fillRect(0, 76, W, 34);
      ctx.fillStyle = flash > 0 ? "#41608c" : "#213650";
      ctx.fillRect(0, 110, W, 28);
      ctx.fillStyle = flash > 0 ? "#4a6a96" : "#2b4560";
      ctx.fillRect(0, 138, W, 28);
      ctx.fillStyle = flash > 0 ? "#587ca6" : "#35526c";
      ctx.fillRect(0, 166, W, 26);
      ctx.fillStyle = "#1d3448";
      ctx.fillRect(0, 192, W, 48);

      // Maelstrom cloud bands.
      for (let i = 0; i < 9; i += 1) {
        const span = 440;
        const cx = Math.floor(wrap(i * 79 - camX * 0.08 - time * (hurricane ? 22 : 8), span)) - 70;
        const cy = 10 + ((i * 13) % 38);
        ctx.fillStyle = i % 2 === 0 ? "#0d182a" : "#1a2c46";
        ctx.fillRect(cx, cy, 96, 12);
        ctx.fillRect(cx + 16, cy - 6, 52, 8);
        ctx.fillRect(cx + 30, cy + 12, 40, 5);
      }
      // Storm eye glow.
      const eyeX = Math.round(wrap(236 - camX * 0.03, 460)) - 50;
      ctx.fillStyle = "rgba(123,224,255,0.16)";
      ctx.fillRect(eyeX - 14, 62, 62, 44);
      ctx.fillStyle = "rgba(255,154,90,0.22)";
      ctx.fillRect(eyeX, 70, 34, 26);
      ctx.fillStyle = flash > 0 ? "#eaffff" : "#7ba8c4";
      ctx.fillRect(eyeX + 8, 78, 18, 10);

      // Sea horizon and waves.
      ctx.fillStyle = hurricane ? "#19344a" : "#1d4058";
      ctx.fillRect(0, 186, W, 14);
      for (let i = 0; i < 18; i += 1) {
        const wx = Math.round(wrap(i * 39 + time * 26 - camX * 0.4, W + 20)) - 10;
        const wy = 188 + (i % 4) * 3;
        ctx.fillStyle = i % 2 === 0 ? "#4f88a4" : "#2e5c78";
        ctx.fillRect(wx, wy, 12 + (i % 3) * 6, 1);
      }
      // Lighthouse / harbor cranes.
      for (let i = 0; i < 5; i += 1) {
        const span = 780;
        const mx = Math.floor(wrap(i * 164 - camX * 0.2, span)) - 90;
        const mh = 34 + ((i * 27) % 30);
        ctx.fillStyle = "#142738";
        ctx.fillRect(mx, 188 - mh, 10, mh);
        ctx.fillRect(mx - 10, 188 - mh, 30, 4);
        ctx.fillRect(mx + 12, 188 - mh + 4, 3, mh - 4);
        ctx.fillStyle = Math.floor(time * 2 + i) % 2 === 0 ? "#ff9a5a" : "#7a3a2a";
        ctx.fillRect(mx + 2, 188 - mh - 5, 6, 5);
      }
      // Near wet breakwater.
      for (let i = 0; i < 8; i += 1) {
        const span = 660;
        const mx = Math.floor(wrap(i * 110 - camX * 0.34, span)) - 55;
        const mh = 12 + ((i * 19) % 24);
        ctx.fillStyle = "#122436";
        ctx.fillRect(mx, 214 - mh, 84, mh);
        ctx.fillStyle = "#2f5870";
        ctx.fillRect(mx, 214 - mh, 84, 2);
      }
      // Hurricane rain sheets.
      const sheets = hurricane ? 60 : 38;
      for (let i = 0; i < sheets; i += 1) {
        const rx = Math.round(wrap(i * 43 + time * (hurricane ? 120 : 75) - camX * 0.7, W + 36)) - 18;
        const ry = Math.round(wrap(time * (hurricane ? 270 : 210) + i * 37, H + 24)) - 12;
        ctx.globalAlpha = hurricane ? 0.3 : 0.22;
        ctx.fillStyle = "#a9d4ef";
        ctx.fillRect(rx, ry, 1, 10);
        ctx.fillRect(rx - 3, ry + 10, 1, 6);
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = flash > 0 ? "#16213a" : "#070b18";
      ctx.fillRect(0, 0, W, 42);
      ctx.fillStyle = flash > 0 ? "#223354" : "#0d1428";
      ctx.fillRect(0, 42, W, 40);
      ctx.fillStyle = flash > 0 ? "#2b3e62" : "#16203a";
      ctx.fillRect(0, 82, W, 36);
      ctx.fillStyle = flash > 0 ? "#34496f" : "#1f2c4a";
      ctx.fillRect(0, 118, W, 30);
      ctx.fillStyle = flash > 0 ? "#3d5480" : "#2b3a58";
      ctx.fillRect(0, 148, W, 34);
      ctx.fillStyle = "#34445f";
      ctx.fillRect(0, 182, W, 58);

      // Storm cloud banks.
      for (let i = 0; i < 8; i += 1) {
        const span = 420;
        const cx = Math.floor(wrap(i * 83 - camX * 0.08, span)) - 60;
        const cy = 14 + ((i * 11) % 30);
        ctx.fillStyle = i % 2 === 0 ? "#111a30" : "#1c2845";
        ctx.fillRect(cx, cy, 86, 12);
        ctx.fillRect(cx + 14, cy - 6, 48, 8);
      }

      // Jagged mountain ridges.
      for (let i = 0; i < 6; i += 1) {
        const span = 700;
        const mx = Math.floor(wrap(i * 150 - camX * 0.14, span)) - 90;
        const peak = 44 + ((i * 31) % 34);
        ctx.fillStyle = "#111a2e";
        for (let step = 0; step < 7; step += 1) {
          const w = 26 - Math.abs(step - 3) * 5;
          const h = peak - Math.abs(step - 3) * 7;
          ctx.fillRect(mx + step * 18, 206 - h, w, h);
        }
        ctx.fillStyle = flash > 0 ? "#9fb6da" : "#263756";
        ctx.fillRect(mx + 54, 206 - peak, 12, 3);
        if (i % 2 === 0) {
          ctx.fillStyle = "#0d1526";
          ctx.fillRect(mx + 58, 206 - peak - 18, 2, 18);
          ctx.fillStyle = Math.floor(time * 2 + i) % 2 === 0 ? "#ff5a4d" : "#5a2828";
          ctx.fillRect(mx + 57, 206 - peak - 20, 4, 3);
        }
      }
      // Near ridge with pylons.
      for (let i = 0; i < 8; i += 1) {
        const span = 660;
        const mx = Math.floor(wrap(i * 104 - camX * 0.34, span)) - 50;
        const mh = 16 + ((i * 23) % 28);
        ctx.fillStyle = "#0c1322";
        ctx.fillRect(mx, 216 - mh, 76, mh);
        if (i % 3 === 1) {
          ctx.fillStyle = "#16243c";
          ctx.fillRect(mx + 18, 216 - mh - 18, 2, 18);
          ctx.fillRect(mx + 12, 216 - mh - 16, 14, 2);
          ctx.fillRect(mx + 26, 216 - mh - 8, 4, 2);
        }
      }

      // Slanted wind-driven rain.
      for (let i = 0; i < 34; i += 1) {
        const rx = Math.round(wrap(i * 47 + time * 65 - camX * 0.5, W + 24)) - 12;
        const ry = Math.round(wrap(time * 190 + i * 41, 200));
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = "#9fc7ef";
        ctx.fillRect(rx, ry, 1, 13);
        ctx.fillRect(rx - 2, ry + 13, 1, 4);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawTerrain(ctx, c, camX, time) {
    const pal = THEME_PALETTES[c.theme] || THEME_PALETTES.foundry;
    const step = 4;
    for (let sx = 0; sx < W; sx += step) {
      const wx = camX + sx;
      const gy = Math.round(terrainY(c, wx));
      const slope = slopeAt(c, wx);
      ctx.fillStyle = pal.base;
      ctx.fillRect(sx, gy, step + 1, H - gy);
      ctx.fillStyle = pal.strata;
      ctx.fillRect(sx, gy + 26, step + 1, 8);
      ctx.fillStyle = pal.strata2;
      ctx.fillRect(sx, gy + 58, step + 1, 6);

      const isRamp = slope < -0.24;
      ctx.fillStyle = isRamp ? pal.ramp : pal.surface;
      ctx.fillRect(sx, gy, step + 1, 4);
      ctx.fillStyle = isRamp ? pal.rampTop : pal.top;
      ctx.fillRect(sx, gy, step + 1, 1);
      ctx.fillStyle = pal.rampMark;
      ctx.fillRect(sx, gy + 4, step + 1, 2);
      if (isRamp && Math.floor(wx / 18) % 2 === 0) {
        ctx.fillStyle = pal.rampMark;
        ctx.fillRect(sx, gy + 1, 2, 2);
      }
      if ((c.theme === "storm" || c.theme === "glacier" || c.theme === "tempest") && Math.floor(wx / 46) % 3 === 0) {
        ctx.fillStyle = pal.accent;
        ctx.globalAlpha = 0.5;
        ctx.fillRect(sx, gy, 2, 1);
        ctx.globalAlpha = 1;
      }
    }

    // Hazard surface zones.
    for (const z of s.zones) {
      const x0 = Math.max(z.x0, camX - 4);
      const x1 = Math.min(z.x1, camX + W + 4);
      if (x1 <= x0) continue;
      for (let wx = Math.floor(x0 / 4) * 4; wx < x1; wx += 4) {
        const sx = Math.round(wx - camX);
        if (sx < -4 || sx > W) continue;
        const gy = Math.round(terrainY(c, wx));
        if (z.type === "mud") {
          ctx.fillStyle = "#3b2a1e";
          ctx.fillRect(sx, gy, 4, 5);
          if (Math.floor(wx / 12) % 2 === 0) {
            ctx.fillStyle = "#59412c";
            ctx.fillRect(sx, gy - 1, 2, 1);
          }
        } else if (z.type === "oil") {
          ctx.fillStyle = "#15121f";
          ctx.fillRect(sx, gy, 4, 4);
          if (Math.floor(wx / 16) % 3 === 0) {
            ctx.fillStyle = Math.floor(time * 4 + wx) % 2 === 0 ? "#6a4a9a" : "#4a3a72";
            ctx.fillRect(sx, gy, 2, 1);
          }
        } else if (z.type === "sand") {
          ctx.fillStyle = "#b08a55";
          ctx.fillRect(sx, gy, 4, 3);
          if (Math.floor(wx / 10) % 2 === 0) {
            ctx.fillStyle = "#d9b878";
            ctx.fillRect(sx + 1, gy - 1, 1, 1);
          }
        } else if (z.type === "puddle") {
          ctx.fillStyle = "#4f97b8";
          ctx.fillRect(sx, gy, 4, 3);
          if (Math.floor(wx / 14) % 2 === 0) {
            ctx.fillStyle = "#a8e0f0";
            ctx.fillRect(sx + 1, gy, 2, 1);
          }
        } else if (z.type === "ice") {
          ctx.fillStyle = "#bfeaff";
          ctx.fillRect(sx, gy, 4, 3);
          if (Math.floor(wx / 12) % 2 === 0) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(sx + 1, gy, 2, 1);
          }
        } else if (z.type === "snow") {
          ctx.fillStyle = "#e8f6ff";
          ctx.fillRect(sx, gy, 4, 4);
          if (Math.floor(wx / 10) % 2 === 0) {
            ctx.fillStyle = "#b8d8e8";
            ctx.fillRect(sx, gy + 3, 4, 1);
          }
        } else if (z.type === "flood") {
          ctx.fillStyle = "#2f7fa8";
          ctx.fillRect(sx, gy, 4, 4);
          if (Math.floor(wx / 14) % 2 === 0) {
            ctx.fillStyle = "#9fd8ef";
            ctx.fillRect(sx + 1, gy, 2, 1);
          }
        }
      }
      // Zone warning sign.
      const sx0 = Math.round(z.x0 - camX);
      if (sx0 > -12 && sx0 < W + 12) {
        const gy = Math.round(terrainY(c, z.x0));
        ctx.fillStyle = "#d9e6f2";
        ctx.fillRect(sx0, gy - 17, 2, 17);
        ctx.fillStyle =
          z.type === "mud"
            ? "#8a5a36"
            : z.type === "oil"
              ? "#7a4fa8"
              : z.type === "sand"
                ? "#d9b878"
                : z.type === "ice"
                  ? "#bfeaff"
                  : z.type === "snow"
                    ? "#e8f6ff"
                    : z.type === "flood"
                      ? "#2f7fa8"
                      : "#4f97b8";
        ctx.fillRect(sx0 - 4, gy - 22, 9, 7);
        ctx.fillStyle = "#14161e";
        ctx.fillRect(sx0 - 1, gy - 20, 3, 3);
      }
    }

    // Roadside decor.
    const baseIndex = Math.floor(camX / 90) - 1;
    for (let k = baseIndex; k < baseIndex + 7; k += 1) {
      const wx = k * 90 + 35;
      if (wx < 0 || wx > c.terrainMax) continue;
      const sx = Math.round(wx - camX);
      if (sx < -20 || sx > W + 20) continue;
      const gy = Math.round(terrainY(c, wx));
      const kind = wrap(k * 3 + s.level, 4);
      if (kind === 0) {
        ctx.fillStyle =
          c.theme === "storm"
            ? "#4c556b"
            : c.theme === "mesa"
              ? "#8a4f34"
              : c.theme === "glacier"
                ? "#6f9ab4"
                : c.theme === "tempest"
                  ? "#1c3448"
                  : "#8a6a52";
        ctx.fillRect(sx, gy - 6, 9, 6);
        ctx.fillStyle =
          c.theme === "storm"
            ? "#7e8ca6"
            : c.theme === "mesa"
              ? "#c07a4a"
              : c.theme === "glacier"
                ? "#dff6ff"
                : c.theme === "tempest"
                  ? "#3f6a84"
                  : "#b08a6a";
        ctx.fillRect(sx + 1, gy - 6, 4, 2);
      } else if (kind === 1) {
        ctx.fillStyle =
          c.theme === "gulch"
            ? "#4e6b4f"
            : c.theme === "mesa"
              ? "#5a5a32"
              : c.theme === "glacier"
                ? "#173a4e"
                : c.theme === "tempest"
                  ? "#24566a"
                  : "#6b7a3a";
        ctx.fillRect(sx, gy - 5, 7, 5);
        ctx.fillStyle =
          c.theme === "gulch"
            ? "#7fa87a"
            : c.theme === "mesa"
              ? "#8a8a4a"
              : c.theme === "glacier"
                ? "#bfeaff"
                : c.theme === "tempest"
                  ? "#5fc8b8"
                  : "#8f9f4a";
        ctx.fillRect(sx + 1, gy - 6, 3, 3);
      } else if (kind === 2) {
        ctx.fillStyle = "#d9e6f2";
        ctx.fillRect(sx, gy - 12, 2, 12);
        ctx.fillStyle = pal.accent;
        ctx.fillRect(sx - 2, gy - 14, 6, 4);
      } else {
        ctx.fillStyle = pal.strata2;
        ctx.fillRect(sx, gy - 2, 4, 2);
        ctx.fillRect(sx + 7, gy - 3, 3, 3);
      }
    }

    // Ramp lip warning flags.
    for (const seg of c.segments) {
      if (seg.type !== "linear" || seg.x1 - seg.x0 > 10) continue;
      const lip = seg.x0;
      const sx = Math.round(lip - camX);
      if (sx < -24 || sx > W + 24) continue;
      const gy = Math.round(terrainY(c, lip - 4));
      ctx.fillStyle = "#f4f4f4";
      ctx.fillRect(sx, gy - 20, 2, 20);
      ctx.fillStyle = c.theme === "storm" ? "#7be0ff" : "#ff5a4d";
      ctx.fillRect(sx + 2, gy - 20, 10, 6);
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(sx + 4, gy - 18, 5, 2);
      ctx.fillStyle = "#fff3b0";
      ctx.fillRect(sx - 12, gy - 1, 10, 2);
      ctx.fillRect(sx - 7, gy - 4, 2, 2);
      ctx.fillRect(sx - 5, gy - 6, 2, 2);
    }
  }

  function drawFinish(ctx, c, camX) {
    const sx = Math.round(c.finishX - camX);
    if (sx < -40 || sx > W + 40) return;
    const gy = terrainY(c, c.finishX);
    for (let row = 0; row < 9; row += 1) {
      for (let col = 0; col < 2; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? "#f4f4f4" : "#14161e";
        ctx.fillRect(sx - 12 + col * 6, gy - 58 + row * 6, 6, 6);
      }
    }
    ctx.fillStyle = "#d9e6f2";
    ctx.fillRect(sx - 16, gy - 70, 3, 70);
    ctx.fillRect(sx + 8, gy - 70, 3, 70);
    ctx.fillStyle =
      c.theme === "storm" || c.theme === "glacier" || c.theme === "tempest" ? "#7be0ff" : "#ff5a4d";
    ctx.fillRect(sx - 18, gy - 76, 31, 10);
    ctx.fillStyle = "#ffe27a";
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("FINISH", sx - 2, gy - 74);
    for (let k = 0; k < 6; k += 1) {
      ctx.fillStyle = k % 2 === 0 ? "#f4f4f4" : "#14161e";
      ctx.fillRect(sx - 12 + k * 4, gy + 1, 4, 4);
    }
  }

  function drawGates(ctx, c, camX, time) {
    for (const g of s.gates) {
      const sx = Math.round(g.x - camX);
      if (sx < -34 || sx > W + 34) continue;
      const gy = Math.round(terrainY(c, g.x));
      if (g.used) {
        ctx.fillStyle = "#334054";
        ctx.fillRect(sx - 10, gy - 46, 3, 46);
        ctx.fillRect(sx + 8, gy - 46, 3, 46);
        ctx.fillRect(sx - 10, gy - 49, 21, 4);
      } else {
        const pulse = Math.floor(time * 8 + g.bob) % 2 === 0;
        ctx.fillStyle = "#ffcf5a";
        ctx.fillRect(sx - 10, gy - 48, 3, 48);
        ctx.fillRect(sx + 8, gy - 48, 3, 48);
        ctx.fillStyle = pulse ? "#7be0ff" : "#c9f6ff";
        ctx.fillRect(sx - 11, gy - 52, 23, 5);
        ctx.fillStyle = "rgba(123,224,255,0.25)";
        ctx.fillRect(sx - 9, gy - 47, 1, 44);
        ctx.fillRect(sx + 9, gy - 47, 1, 44);
        ctx.fillStyle = pulse ? "#7be0ff" : "#4aa8c8";
        for (let k = 0; k < 3; k += 1) {
          const cy = gy - 40 + k * 12;
          ctx.fillRect(sx - 6, cy, 6, 2);
          ctx.fillRect(sx - 3, cy - 3, 4, 2);
          ctx.fillRect(sx - 3, cy + 3, 4, 2);
          ctx.fillRect(sx + 1, cy - 1, 3, 2);
        }
      }
    }
  }

  function drawPickupIcon(ctx, type, sx, sy, time, idx) {
    const pulse = Math.floor(time * 5 + idx) % 2 === 0;
    ctx.fillStyle = pulse ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)";
    ctx.fillRect(sx - 8, sy - 8, 16, 1);
    ctx.fillRect(sx - 8, sy + 7, 16, 1);
    ctx.fillRect(sx - 8, sy - 8, 1, 16);
    ctx.fillRect(sx + 7, sy - 8, 1, 16);

    if (type === "nitro") {
      ctx.fillStyle = "#e8fbff";
      ctx.fillRect(sx - 5, sy - 6, 10, 12);
      ctx.fillStyle = "#35b6d9";
      ctx.fillRect(sx - 4, sy - 5, 8, 10);
      ctx.fillStyle = "#1d7f9c";
      ctx.fillRect(sx - 5, sy - 2, 10, 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sx - 2, sy - 8, 4, 2);
      ctx.fillStyle = "#ffe27a";
      ctx.fillRect(sx, sy - 4, 2, 3);
      ctx.fillRect(sx - 2, sy - 1, 2, 2);
      ctx.fillRect(sx, sy + 1, 2, 2);
    } else if (type === "cool") {
      ctx.fillStyle = "#e8fbff";
      ctx.fillRect(sx - 6, sy - 6, 12, 12);
      ctx.fillStyle = "#4fa8e0";
      ctx.fillRect(sx - 5, sy - 5, 10, 10);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(sx - 1, sy - 4, 2, 8);
      ctx.fillRect(sx - 4, sy - 1, 8, 2);
      ctx.fillStyle = "#bfe9ff";
      ctx.fillRect(sx - 4, sy - 4, 2, 2);
      ctx.fillRect(sx + 2, sy + 2, 2, 2);
    } else if (type === "wrench") {
      ctx.fillStyle = "#0b1a14";
      ctx.fillRect(sx - 6, sy - 7, 12, 13);
      ctx.fillStyle = "#57e389";
      ctx.fillRect(sx - 5, sy - 6, 10, 9);
      ctx.fillRect(sx - 3, sy + 3, 6, 2);
      ctx.fillRect(sx - 1, sy + 5, 2, 1);
      ctx.fillStyle = "#e8fff6";
      ctx.fillRect(sx - 1, sy - 5, 3, 2);
      ctx.fillRect(sx, sy - 3, 1, 6);
      ctx.fillRect(sx - 2, sy, 5, 1);
    } else if (type === "x2") {
      ctx.fillStyle = "#8a5a12";
      ctx.fillRect(sx - 7, sy - 6, 14, 12);
      ctx.fillStyle = "#ffcf5a";
      ctx.fillRect(sx - 6, sy - 5, 12, 10);
      ctx.fillStyle = "#fff3b0";
      ctx.fillRect(sx - 6, sy - 5, 12, 2);
      ctx.fillStyle = "#2a1c08";
      ctx.font = "bold 7px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText("x2", sx, sy - 3);
    } else if (type === "time") {
      ctx.fillStyle = "#5a2440";
      ctx.fillRect(sx - 6, sy - 7, 12, 13);
      ctx.fillStyle = "#ff7fb0";
      ctx.fillRect(sx - 5, sy - 6, 10, 11);
      ctx.fillStyle = "#ffe6f0";
      ctx.fillRect(sx - 3, sy - 5, 6, 8);
      ctx.fillStyle = "#5a2440";
      ctx.fillRect(sx - 1, sy - 4, 1, 4);
      ctx.fillRect(sx, sy - 1, 3, 1);
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(sx - 3, sy - 9, 2, 2);
      ctx.fillRect(sx + 1, sy - 9, 2, 2);
    }
  }

  function drawPickups(ctx, c, camX, time) {
    for (let i = 0; i < s.pickups.length; i += 1) {
      const p = s.pickups[i];
      if (p.collected) continue;
      const sx = Math.round(p.x - camX);
      if (sx < -20 || sx > W + 20) continue;
      const sy = Math.round(p.y + Math.sin(time * 3 + p.bob) * 3);
      drawPickupIcon(ctx, p.type, sx, sy, time, i);
    }
  }

  function drawRocks(ctx, c, camX) {
    for (const r of s.rocks) {
      if (r.broken) continue;
      const sx = Math.round(r.x - camX);
      if (sx < -24 || sx > W + 24) continue;
      const gy = Math.round(terrainY(c, r.x));
      const size = r.size;
      const w = size * 2 + 4;
      const h = size * 2 + 1;
      ctx.fillStyle = "rgba(0,0,0,0.25)";
      ctx.fillRect(sx - w / 2 - 1, gy - 1, w + 2, 3);
      ctx.fillStyle =
        c.theme === "storm"
          ? "#3b4358"
          : c.theme === "gulch"
            ? "#555264"
            : c.theme === "mesa"
              ? "#8a4f34"
              : c.theme === "glacier"
                ? "#4b7390"
                : c.theme === "tempest"
                  ? "#22405a"
                  : "#6d4c3d";
      ctx.fillRect(sx - Math.round(w / 2), gy - h, w, h);
      ctx.fillRect(sx - Math.round(w / 2) + 2, gy - h - 2, w - 4, 2);
      ctx.fillStyle =
        c.theme === "storm"
          ? "#8fa0bb"
          : c.theme === "gulch"
            ? "#9a97a8"
            : c.theme === "mesa"
              ? "#c07a4a"
              : c.theme === "glacier"
                ? "#dff6ff"
                : c.theme === "tempest"
                  ? "#79a8bd"
                  : "#b08a6a";
      ctx.fillRect(sx - Math.round(w / 2) + 1, gy - h, Math.round(w / 2), 3);
      ctx.fillRect(sx - Math.round(w / 2) + 3, gy - h - 2, 4, 2);
      ctx.fillStyle =
        c.theme === "storm"
          ? "#5c6d8a"
          : c.theme === "mesa"
            ? "#5a2e20"
            : c.theme === "glacier"
              ? "#7aa8c4"
              : c.theme === "tempest"
                ? "#365e78"
                : "#5c3e32";
      ctx.fillRect(sx - 1, gy - h + 4, 2, h - 5);
      ctx.fillRect(sx + 2, gy - 4, 4, 2);
    }
  }

  function drawParticles(ctx, camX) {
    for (const p of s.particles) {
      const sx = Math.round(p.x - camX);
      if (sx < -8 || sx > W + 8) continue;
      ctx.globalAlpha = Math.max(0.15, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawShieldAura(ctx, sx, sy, time) {
    const pulse = Math.floor(time * 10) % 2;
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = pulse ? "#7be0ff" : "#57e389";
    ctx.fillRect(sx - 17, sy - 33, 34, 2);
    ctx.fillRect(sx - 17, sy - 1, 34, 2);
    ctx.fillRect(sx - 17, sy - 33, 2, 34);
    ctx.fillRect(sx + 15, sy - 33, 2, 34);
    ctx.globalAlpha = 0.13;
    ctx.fillRect(sx - 15, sy - 31, 30, 30);
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#7df0a0";
    ctx.fillRect(sx + 10, sy - 32, 9, 9);
    ctx.fillStyle = "#0b1a14";
    ctx.fillRect(sx + 12, sy - 30, 5, 5);
    ctx.fillStyle = "#eafff2";
    ctx.fillRect(sx + 14, sy - 29, 1, 3);
  }

  function drawBikeSprite(ctx, sx, sy, angle, wobble, pal, time, opts = {}) {
    const wob = wobble > 0 ? Math.sin(time * 40) * 0.15 * wobble : 0;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy) - 12);
    ctx.rotate(angle + wob);

    // Rear wheel.
    ctx.fillStyle = pal.tire;
    ctx.fillRect(-14, 3, 7, 9);
    ctx.fillStyle = pal.tireDark;
    ctx.fillRect(-12, 0, 4, 12);
    ctx.fillStyle = pal.metal;
    ctx.fillRect(-11, 4, 3, 3);

    // Front wheel.
    ctx.fillStyle = pal.tire;
    ctx.fillRect(6, 3, 7, 9);
    ctx.fillStyle = pal.tireDark;
    ctx.fillRect(8, 0, 4, 12);
    ctx.fillStyle = pal.metal;
    ctx.fillRect(8, 4, 3, 3);

    // Forks and handlebars.
    ctx.fillStyle = pal.metal;
    ctx.fillRect(6, -4, 2, 8);
    ctx.fillRect(4, -8, 2, 5);
    ctx.fillStyle = "#2b303a";
    ctx.fillRect(2, -10, 7, 2);

    // Engine block and exhaust.
    ctx.fillStyle = pal.engine;
    ctx.fillRect(-5, 0, 8, 5);
    ctx.fillStyle = pal.exhaust;
    ctx.fillRect(-8, -2, 8, 2);
    ctx.fillStyle = pal.metalDark;
    ctx.fillRect(-12, -2, 4, 2);

    // Frame / tank / fender.
    ctx.fillStyle = pal.frame;
    ctx.fillRect(-6, -7, 11, 5);
    ctx.fillStyle = pal.frameHi;
    ctx.fillRect(-4, -8, 6, 2);
    ctx.fillStyle = pal.trim;
    ctx.fillRect(1, -6, 3, 3);
    ctx.fillStyle = pal.frame;
    ctx.fillRect(3, -2, 7, 2);
    ctx.fillStyle = pal.frameDark;
    ctx.fillRect(-9, -5, 4, 2);

    // Rider leg and boot.
    ctx.fillStyle = pal.leg;
    ctx.fillRect(-4, -3, 5, 5);
    ctx.fillStyle = pal.tire;
    ctx.fillRect(-1, 1, 4, 2);

    // Rider torso.
    ctx.fillStyle = pal.rider;
    ctx.fillRect(-2, -14, 7, 8);
    ctx.fillStyle = pal.riderShade;
    ctx.fillRect(-2, -8, 7, 2);
    ctx.fillStyle = pal.exhaust;
    ctx.fillRect(2, -13, 2, 5);

    // Arm to handlebars.
    ctx.fillStyle = pal.rider;
    ctx.fillRect(3, -13, 4, 3);
    ctx.fillStyle = pal.skin;
    ctx.fillRect(5, -10, 3, 3);

    // Helmet.
    ctx.fillStyle = pal.helmet;
    ctx.fillRect(0, -20, 8, 6);
    ctx.fillRect(-1, -18, 2, 4);
    ctx.fillStyle = pal.helmetHi;
    ctx.fillRect(2, -20, 4, 2);
    ctx.fillStyle = pal.tire;
    ctx.fillRect(5, -17, 4, 2);
    ctx.fillStyle = pal.helmetDark;
    ctx.fillRect(0, -21, 6, 2);

    ctx.restore();

    const bx = Math.round(sx);
    const by = Math.round(sy);
    if (opts.nitro) {
      ctx.fillStyle = "#c9f6ff";
      ctx.fillRect(bx - 20, by - 8, 6, 4);
      ctx.fillStyle = "#7be0ff";
      ctx.fillRect(bx - 26, by - 7, 8, 4);
      ctx.fillStyle = "#35b6d9";
      ctx.fillRect(bx - 32, by - 6, 7, 3);
    } else if (opts.boost) {
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(bx - 22, by - 7, 6, 4);
      ctx.fillStyle = "#ff7a3d";
      ctx.fillRect(bx - 27, by - 6, 6, 2);
    } else if (opts.overheat) {
      const f = Math.floor(time * 20) % 2 === 0;
      ctx.fillStyle = f ? "#ff5a4d" : "#ffb347";
      ctx.fillRect(bx - 19, by - 8, 4, 3);
    }
    if (opts.clutch) {
      const pulse = Math.floor(time * 18) % 2 === 0;
      ctx.fillStyle = pulse ? "#7be0ff" : "#dff6ff";
      ctx.fillRect(bx - 18, by - 12, 5, 2);
      ctx.fillRect(bx - 23, by - 11, 4, 2);
      ctx.fillStyle = "#3aa8c8";
      ctx.fillRect(bx - 15, by - 3, 4, 2);
    }
    if (opts.tuck) {
      const pulse = Math.floor(time * 14) % 2 === 0;
      ctx.fillStyle = pulse ? "#c9a2ff" : "#e8f6ff";
      ctx.fillRect(bx - 24, by - 18, 8, 1);
      ctx.fillRect(bx - 28, by - 15, 6, 1);
      ctx.fillStyle = "#7be0ff";
      ctx.fillRect(bx - 22, by - 3, 7, 1);
    }
  }

  function drawPlayer(ctx, c) {
    const sx = Math.round(s.x - s.camX);
    const groundY = Math.round(terrainY(c, s.x));
    const sy = Math.round(s.y);
    const crashed =
      s.crash &&
      (s.phase === "crash" || s.phase === "defeat" || s.phase === "ended");
    if (crashed) {
      const t = s.crash.age;
      const tilt = Math.min(0.95, t * 6);
      const drop = Math.min(5, t * 34);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = "#000000";
      ctx.fillRect(sx - 15, groundY - 1, 30, 4);
      ctx.globalAlpha = 1;
      drawBikeSprite(ctx, sx, sy + drop, s.angle + tilt, 0, RIVET_PAL, s.time, {});
      // Smoke and sparks rising from the wreck.
      for (let i = 0; i < 5; i += 1) {
        const p = wrap(t * (1.4 + i * 0.12) + i * 0.21, 1);
        const px = sx - 12 + i * 6 - Math.round(p * 10);
        const py = sy - 8 - Math.round(p * 28);
        ctx.globalAlpha = Math.max(0, (1 - p) * 0.6);
        ctx.fillStyle = i % 2 === 0 ? "#c9d6e8" : i === 1 ? "#ff7a3d" : "#ffdd55";
        ctx.fillRect(px, py, i % 3 === 0 ? 4 : 2, i % 3 === 0 ? 4 : 2);
      }
      ctx.globalAlpha = 1;
      return;
    }
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#000000";
    ctx.fillRect(sx - 12, groundY - 1, 24, 4);
    ctx.globalAlpha = 1;
    if (s.shield) drawShieldAura(ctx, sx, sy, s.time);
    if (s.invuln > 0 && Math.floor(s.time * 20) % 2 === 0) ctx.globalAlpha = 0.6;
    drawBikeSprite(ctx, sx, sy, s.angle, s.wobble, RIVET_PAL, s.time, {
      boost: s.boost,
      nitro: s.nitro > 0,
      overheat: s.overheat > 0 && !s.boost,
      clutch: s.clutch,
      tuck: s.tuck,
    });
    ctx.globalAlpha = 1;
  }

  function drawRival(ctx, c, r) {
    const sx = Math.round(r.x - s.camX);
    if (sx < -40 || sx > W + 40) return;
    const gy = Math.round(terrainY(c, r.x));
    const sy = Math.round(r.y);
    const ang = Math.atan(clamp(slopeAt(c, r.x), -0.85, 0.85));
    const scale = r.isBoss ? 1 : 0;

    ctx.globalAlpha = 0.24;
    ctx.fillStyle = "#000000";
    ctx.fillRect(sx - 13 - scale * 3, gy - 1, 26 + scale * 6, 4);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(sx, sy - 9);
    ctx.rotate(ang);

    // Wheels.
    ctx.fillStyle = "#14161d";
    ctx.fillRect(-13 - scale * 2, 1, 8 + scale, 10 + scale);
    ctx.fillRect(5, 1, 8 + scale, 10 + scale);
    ctx.fillStyle = "#0c0e14";
    ctx.fillRect(-10 - scale * 2, 3, 3, 4);
    ctx.fillRect(8, 3, 3, 4);

    // Chassis / body.
    ctx.fillStyle = r.accent;
    ctx.fillRect(-12 - scale * 2, -5, 22 + scale * 4, 7);
    ctx.fillStyle = r.color;
    ctx.fillRect(-10 - scale, -6, 18 + scale * 2, 5);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-8, -6, 3, 2);
    ctx.fillStyle = r.accent;
    ctx.fillRect(7 + scale, -2, 5 + scale, 2);

    // Driver.
    ctx.fillStyle = r.accent;
    ctx.fillRect(-3, -13, 7, 8);
    ctx.fillStyle = r.color;
    ctx.fillRect(-2, -17, 7, 6);
    ctx.fillStyle = "#14161d";
    ctx.fillRect(2, -15, 4, 2);
    ctx.fillStyle = r.color;
    ctx.fillRect(4, -12, 4, 2);

    // Champion boss: crown, spikes and heavy bumper (mini-boss rival gets a red crest).
    if (r.isBoss && !r.isMini) {
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(-3, -21, 2, 4);
      ctx.fillRect(0, -23, 2, 6);
      ctx.fillRect(3, -21, 2, 4);
      ctx.fillStyle = "#ff5a4d";
      ctx.fillRect(-1, -21, 2, 2);
      ctx.fillStyle = "#5c3a44";
      ctx.fillRect(12, -4, 4, 4);
      ctx.fillRect(-17, -4, 4, 4);
    } else if (r.isBoss && r.isMini) {
      ctx.fillStyle = "#ff5a4d";
      ctx.fillRect(-1, -21, 3, 5);
      ctx.fillRect(2, -19, 2, 3);
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(0, -19, 1, 3);
    }
    ctx.restore();

    // Exhaust / boost flame.
    if (r.boost > 0 || r.isBoss) {
      const pulse = Math.floor(s.time * 16) % 2 === 0;
      ctx.fillStyle = r.isBoss ? "#ff5a4d" : r.color;
      ctx.fillRect(sx - 19 - scale * 3, sy - 8, pulse ? 7 : 5, 3);
      ctx.fillStyle = "#ffdd55";
      ctx.fillRect(sx - 23 - scale * 3, sy - 7, pulse ? 5 : 3, 2);
    }

    // Rival name tag when nearby or for the boss.
    if (r.isBoss || Math.abs(r.x - s.x) < 130) {
      ctx.font = "bold 6px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = r.isBoss ? "#ffdd55" : r.color;
      ctx.fillText(r.name, sx, sy - 37 - scale * 5);
    }
  }

  function drawStrikes(ctx, c, camX, time) {
    for (const st of s.strikes) {
      const sx = Math.round(st.x - camX);
      if (sx < -40 || sx > W + 40) continue;
      const gy = Math.round(terrainY(c, st.x));
      if (st.warn > 0) {
        const blink = Math.floor(time * 14) % 2 === 0;
        ctx.globalAlpha = blink ? 0.9 : 0.45;
        ctx.fillStyle = "#ffdd55";
        ctx.fillRect(sx - 16, gy - 2, 32, 3);
        ctx.fillRect(sx - 12, gy - 5, 24, 2);
        ctx.fillStyle = "#ffe27a";
        for (let k = 0; k < 5; k += 1) {
          ctx.fillRect(sx - 1, gy - 14 - k * 11, 2, 6);
        }
        ctx.fillStyle = "#fff3b0";
        ctx.font = "bold 11px monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText("!", sx, gy - 78);
        ctx.globalAlpha = 1;
      }
      if (st.strike > 0) {
        const seed = st.seed || 0;
        ctx.fillStyle = "#eaffff";
        let bx = sx - 4 + Math.round(Math.sin(seed * 20) * 8);
        let by = gy - 92;
        for (let k = 0; k < 8; k += 1) {
          const nx = sx + Math.round((seed - 0.5) * 24 + Math.sin(k * 1.7 + seed * 9) * 10) - (7 - k) * 1;
          const ny = gy - 80 + k * 10;
          ctx.fillRect(Math.min(bx, nx), by, Math.max(3, Math.abs(nx - bx) + 3), 5);
          ctx.fillRect(nx, ny, 4, 8);
          bx = nx;
          by = ny + 6;
        }
        ctx.fillStyle = "#7be0ff";
        ctx.fillRect(sx - 2, gy - 60, 4, 60);
        ctx.fillStyle = "#eaffff";
        ctx.fillRect(sx - 10, gy - 7, 20, 3);
        ctx.fillRect(sx - 16, gy - 3, 32, 2);
        ctx.fillRect(sx - 5, gy - 13, 10, 3);
      }
    }
  }

  function drawRain(ctx, c, camX, time) {
    if (!c.weather.rain) return;
    const count = c.weather.storm ? 64 : 42;
    const slant = c.weather.storm ? 5 : 2;
    for (let i = 0; i < count; i += 1) {
      const rx = Math.round(wrap(i * 43 + time * (c.weather.storm ? 85 : 55) - camX * 0.75, W + 30)) - 15;
      const ry = Math.round(wrap(time * (c.weather.storm ? 240 : 190) + i * 31, H + 20)) - 10;
      ctx.globalAlpha = c.weather.storm ? 0.38 : 0.3;
      ctx.fillStyle = "#b7d8f5";
      ctx.fillRect(rx, ry, 1, 8);
      ctx.fillRect(rx + slant, ry + 8, 1, 5);
    }
    ctx.globalAlpha = 1;
  }

  function drawPopups(ctx, camX) {
    ctx.font = "bold 7px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const p of s.popups) {
      const sx = Math.round(p.x - camX);
      if (sx < -40 || sx > W + 40) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, (p.life / p.maxLife) * 1.5));
      ctx.fillStyle = "#0b1220";
      ctx.fillText(p.text, sx + 1, Math.round(p.y) + 1);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, sx, Math.round(p.y));
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Rendering: HUD / banners ----------

  function drawHud(ctx, c) {
    const pal = THEME_PALETTES[c.theme] || THEME_PALETTES.foundry;
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(0, 0, W, 26);
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.65;
    ctx.fillRect(0, 25, W, 1);
    ctx.globalAlpha = 1;

    ctx.textBaseline = "top";
    ctx.textAlign = "left";

    // Row 1: timer, lives, level, score.
    const sec = Math.max(0, Math.ceil(s.timer));
    ctx.fillStyle = sec <= 10 ? (Math.floor(s.time * 6) % 2 === 0 ? "#ff5a4d" : "#ffcf5a") : "#e8f0f8";
    ctx.font = "bold 10px monospace";
    ctx.fillText(`TIME ${String(sec).padStart(2, "0")}`, 4, 3);

    ctx.font = "bold 7px monospace";
    ctx.fillStyle = "#9fb4c8";
    ctx.fillText("LIVES", 54, 2);
    for (let i = 0; i < BASE_LIVES; i += 1) {
      const hx = 54 + i * 7;
      const alive = i < s.lives;
      ctx.fillStyle = alive ? "#ff6b6b" : "#344055";
      ctx.fillRect(hx, 11, 5, 5);
      ctx.fillRect(hx + 1, 10, 3, 7);
      if (alive) {
        ctx.fillStyle = "#ffb3b3";
        ctx.fillRect(hx + 1, 11, 1, 1);
      }
    }
    ctx.fillStyle = "#ffdd55";
    ctx.fillText(`${s.world}-${s.stage}`, 82, 3);
    ctx.fillStyle = "#7be0ff";
    ctx.fillText(`${s.rivals.length}R`, 82, 12);
    ctx.fillStyle = "#c9a2ff";
    ctx.fillText(`CYCLE ${s.cycle} ${tierLabelForCycle(s.cycle)}`, 104, 4);
    if (s.cycle > 1) {
      ctx.fillStyle = "#ff9a5a";
      ctx.fillText(`C${s.cycle}`, 104, 14);
    }

    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 9px monospace";
    ctx.textAlign = "right";
    ctx.fillText(String(Math.floor(s.score)).padStart(6, "0"), W - 5, 4);

    // Row 2: heat and distance bars.
    ctx.textAlign = "left";
    ctx.font = "bold 7px monospace";
    ctx.fillStyle = s.overheat > 0 ? "#ff5a4d" : "#9fb4c8";
    ctx.fillText(s.overheat > 0 ? "OVER" : "HEAT", 4, 14);
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(28, 13, 58, 7);
    ctx.fillStyle = "#0b1018";
    ctx.fillRect(29, 14, 56, 5);
    const heatW = Math.round((56 * clamp(s.heat, 0, 100)) / 100);
    const flick = s.overheat > 0 && Math.floor(s.time * 12) % 2 === 0;
    ctx.fillStyle = flick ? "#ffffff" : s.heat < 55 ? "#69f0ae" : s.heat < 85 ? "#ffdd55" : "#ff5a4d";
    ctx.fillRect(29, 14, heatW, 5);
    ctx.fillStyle = "#e8f0f8";
    ctx.fillRect(76, 12, 1, 9);

    ctx.fillStyle = "#9fb4c8";
    ctx.fillText("DIST", 92, 14);
    ctx.fillStyle = "#8fa3b8";
    ctx.fillRect(116, 13, 46, 7);
    ctx.fillStyle = "#0b1018";
    ctx.fillRect(117, 14, 44, 5);
    const distPct = clamp(s.x / c.finishX, 0, 1);
    ctx.fillStyle = "#49c6e5";
    ctx.fillRect(117, 14, Math.round(44 * distPct), 5);
    for (const r of s.rivals) {
      const px = 117 + Math.round(44 * clamp(r.x / c.finishX, 0, 1));
      ctx.fillStyle = r.color;
      ctx.fillRect(px, 13, 2, 7);
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(117 + Math.round(44 * distPct), 13, 2, 7);

    // Active effect badges.
    let bx = 166;
    if (s.clutch) {
      ctx.fillStyle = "#7be0ff";
      ctx.fillRect(bx, 13, 9, 9);
      ctx.fillStyle = "#082430";
      ctx.fillRect(bx + 2, 15, 5, 2);
      ctx.fillRect(bx + 2, 18, 5, 2);
      ctx.fillStyle = "#7be0ff";
      ctx.font = "bold 6px monospace";
      ctx.fillText("CLU", bx + 11, 15);
      bx += 29;
    }
    if (s.tuck) {
      ctx.fillStyle = "#c9a2ff";
      ctx.font = "bold 6px monospace";
      ctx.fillText("TUCK", bx, 15);
      bx += 28;
    }
    if (s.shield) {
      ctx.fillStyle = "#57e389";
      ctx.fillRect(bx, 13, 9, 9);
      ctx.fillStyle = "#0b1a14";
      ctx.fillRect(bx + 2, 15, 5, 4);
      ctx.fillStyle = "#eafff2";
      ctx.fillRect(bx + 4, 15, 1, 4);
      ctx.fillStyle = "#7df0a0";
      ctx.font = "bold 6px monospace";
      ctx.fillText("SHD", bx + 11, 15);
      bx += 36;
    }
    if (s.nitro > 0) {
      ctx.fillStyle = "#7be0ff";
      ctx.font = "bold 7px monospace";
      ctx.fillText(`N2 ${Math.ceil(s.nitro)}`, bx, 14);
      bx += 32;
    }
    if (s.multiplier > 1) {
      ctx.fillStyle = "#ffdd55";
      ctx.font = "bold 7px monospace";
      ctx.fillText(`x2 ${Math.ceil(s.multiplierTimer)}`, bx, 14);
      bx += 30;
    }
    if (c.weather.wind > 0) {
      const windNow = Math.round(
        (Math.sin(s.time * 0.85) * 0.6 + Math.sin(s.time * 2.1 + 1.3) * 0.4) * c.weather.wind,
      );
      const strong = Math.abs(windNow) > 14;
      ctx.fillStyle = strong ? (Math.floor(s.time * 8) % 2 === 0 ? "#ffdd55" : "#9fb4c8") : "#68788c";
      ctx.font = "bold 6px monospace";
      ctx.textAlign = "right";
      ctx.fillText("WIND", W - 5, 15);
      const dir = windNow >= 0 ? 1 : -1;
      const ax = W - 24;
      ctx.fillRect(ax, 17, 8, 1);
      ctx.fillRect(ax + (dir > 0 ? 6 : 0), 15, 2, 1);
      ctx.fillRect(ax + (dir > 0 ? 6 : 0), 19, 2, 1);
      ctx.textAlign = "left";
    }

    // Speed indicator bottom-right.
    const kmh = Math.round(s.vx * 0.55);
    ctx.fillStyle = "rgba(8,14,24,0.7)";
    ctx.fillRect(W - 58, H - 20, 54, 16);
    ctx.fillStyle = s.boost ? "#7be0ff" : "#cfe0ef";
    ctx.font = "bold 8px monospace";
    ctx.textAlign = "right";
    ctx.fillText(`${kmh} KPH`, W - 7, H - 16);

    // Off-screen finish direction arrow.
    if (s.mode === "playing" && s.phase === "race") {
      const fsx = c.finishX - s.camX;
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

    if (s.flash > 0 && s.phase === "race") {
      ctx.globalAlpha = Math.min(1, s.flash * 2.2);
      ctx.fillStyle = "#0d1320";
      ctx.fillRect(78, 29, 164, 15);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(s.flashText, 160, 32);
      ctx.globalAlpha = 1;
    }

    if (s.phase === "race" && s.mode === "playing") {
      ctx.fillStyle = "rgba(8,14,24,0.65)";
      ctx.fillRect(4, H - 20, 210, 16);
      ctx.fillStyle = "#9fb4c8";
      ctx.font = "bold 7px monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("R/U GAS L/D BRK LR LEAN A BOOST B CLUTCH X TUCK", 8, H - 17);
    }
  }

  function drawIntroBanner(ctx, c) {
    const pal = THEME_PALETTES[c.theme] || THEME_PALETTES.foundry;
    const appear = clamp((1.45 - s.phaseT) * 6, 0.25, 1);
    ctx.globalAlpha = appear;
    ctx.fillStyle = "rgba(6,10,20,0.8)";
    ctx.fillRect(24, 68, 272, 110);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(24, 68, 272, 2);
    ctx.fillRect(24, 176, 272, 2);
    ctx.fillRect(24, 68, 2, 110);
    ctx.fillRect(294, 68, 2, 110);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = pal.accent;
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      `WORLD ${c.world} - STAGE ${c.world}-${c.stage}  -  ${s.worldName}`,
      160,
      76,
    );
    ctx.fillStyle = "#fff3b0";
    ctx.font = "bold 17px monospace";
    ctx.fillText(c.name, 160, 90);
    ctx.fillStyle = pal.accent2;
    ctx.font = "bold 7px monospace";
    ctx.fillText(c.tagline, 160, 113);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "7px monospace";
    ctx.fillText(c.story, 160, 128);
    ctx.fillStyle = pal.accent;
    ctx.fillText(c.hazardLine, 160, 142);
    ctx.fillStyle = "#9fb4c8";
    ctx.fillText(
      `CYCLE ${s.cycle}  TARGET ${Math.round(s.targetTime)}s  RIVALS ${s.rivals.length}${c.weather.lightning ? "  LIGHTNING" : ""}`,
      160,
      157,
    );
    if (c.tip) {
      ctx.fillStyle = "#7be0ff";
      ctx.font = "bold 7px monospace";
      ctx.fillText(c.tip, 160, 168);
    } else if (s.lives < BASE_LIVES) {
      ctx.fillStyle = "#ff9a8a";
      ctx.fillText(`LIVES LEFT: ${s.lives}`, 160, 168);
    } else {
      ctx.fillStyle = "#9fb4c8";
      ctx.fillText("PRESS RIGHT/UP TO THROTTLE", 160, 168);
    }
    ctx.globalAlpha = 1;
  }

  function drawClearBanner(ctx, c) {
    const sum = s.clearSummary || {
      place: 1,
      timeBonus: 0,
      clearBonus: 0,
      placeBonus: 0,
      total: 0,
    };
    const next = COURSES[s.level] || null;
    const pal = THEME_PALETTES[c.theme] || THEME_PALETTES.foundry;
    const appear = clamp((CLEAR_BEAT_TIME - s.phaseT) * 10, 0.35, 1);
    ctx.globalAlpha = appear;
    ctx.fillStyle = "rgba(6,10,20,0.86)";
    ctx.fillRect(16, 50, 288, 142);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(16, 50, 288, 2);
    ctx.fillRect(16, 190, 288, 2);
    ctx.fillRect(16, 50, 2, 142);
    ctx.fillRect(302, 50, 2, 142);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 16px monospace";
    ctx.fillText("STAGE CLEAR", 160, 58);
    ctx.fillStyle = "#fff3b0";
    ctx.font = "bold 9px monospace";
    ctx.fillText(`${c.world}-${c.stage}  ${c.name}`, 160, 79);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "7px monospace";
    ctx.fillText(clearOutcome(c), 160, 94);
    ctx.fillStyle = "#7be0ff";
    ctx.font = "bold 8px monospace";
    ctx.fillText(`${placeLabel(sum.place)}  -  TIME BONUS +${sum.timeBonus}`, 160, 108);
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "7px monospace";
    ctx.fillText(`CLEAR +${sum.clearBonus}   PLACE +${sum.placeBonus}`, 160, 121);
    ctx.fillStyle = "#fff3b0";
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      `STAGE TOTAL +${sum.total}   SCORE ${String(Math.floor(s.score)).padStart(6, "0")}`,
      160,
      134,
    );
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 8px monospace";
    ctx.fillText(next ? `NEXT: ${next.world}-${next.stage} ${next.name}` : "FINAL STAGE!", 160, 150);
    if (s.phaseAge > CLEAR_SKIP_DELAY) {
      ctx.fillStyle = Math.floor(s.time * 4) % 2 === 0 ? "#ffe27a" : "#9fb4c8";
      ctx.font = "bold 7px monospace";
      ctx.fillText("PRESS A / B TO SKIP", 160, 168);
    } else {
      ctx.fillStyle = "#9fb4c8";
      ctx.font = "7px monospace";
      ctx.fillText("RACE COMPLETE - HOLD FOR THE CALL", 160, 168);
    }
    ctx.globalAlpha = 1;
  }

  function drawCrashBanner(ctx, c) {
    const crash = s.crash;
    if (!crash) return;
    const pal = THEME_PALETTES[c.theme] || THEME_PALETTES.foundry;
    const appear = clamp(crash.age * 12, 0.3, 1);
    ctx.globalAlpha = appear;
    ctx.fillStyle = "rgba(8,10,18,0.86)";
    ctx.fillRect(18, 54, 284, 88);
    ctx.fillStyle = crash.final ? "#ff5a4d" : pal.accent;
    ctx.fillRect(18, 54, 284, 2);
    ctx.fillRect(18, 140, 284, 2);
    ctx.fillRect(18, 54, 2, 88);
    ctx.fillRect(300, 54, 2, 88);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = crash.final ? "#ff5a4d" : "#ffcf5a";
    ctx.font = "bold 15px monospace";
    ctx.fillText(crash.title, 160, 61);
    ctx.fillStyle = "#fff3b0";
    ctx.font = "bold 8px monospace";
    ctx.fillText(crash.line, 160, 80);
    ctx.fillStyle = crash.final ? "#ff9a8a" : "#7be0ff";
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      crash.final
        ? "OUT OF LIVES - RUN OVER"
        : `${crash.livesAfter} LIVES LEFT - REBUILDING BIKE`,
      160,
      95,
    );
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "7px monospace";
    ctx.fillText(crash.causeLine, 160, 109);
    if (s.phaseAge > (crash.final ? DEFEAT_SKIP_DELAY : CRASH_SKIP_DELAY)) {
      ctx.fillStyle = Math.floor(s.time * 5) % 2 === 0 ? "#ffe27a" : "#9fb4c8";
      ctx.font = "bold 6px monospace";
      ctx.fillText("PRESS A / B TO SKIP", 160, 127);
    }
    ctx.globalAlpha = 1;
  }

  function renderPlayfield(ctx) {
    const c = s.course || COURSES[0];
    ctx.fillStyle = "#0b1020";
    ctx.fillRect(0, 0, W, H);
    const shaking = s.crash && s.crash.age < 0.22;
    ctx.save();
    if (shaking) {
      const k = 1 - s.crash.age / 0.22;
      const ox = Math.round(Math.sin(s.time * 112) * 3 * k);
      const oy = Math.round(Math.cos(s.time * 87) * 2 * k);
      ctx.translate(ox, oy);
    }
    drawBackground(ctx, c, s.camX, s.time, s.lightningFlash);
    drawTerrain(ctx, c, s.camX, s.time);
    drawGates(ctx, c, s.camX, s.time);
    drawPickups(ctx, c, s.camX, s.time);
    drawRocks(ctx, c, s.camX, s.time);
    drawFinish(ctx, c, s.camX);
    drawStrikes(ctx, c, s.camX, s.time);
    drawParticles(ctx, s.camX);
    for (const r of s.rivals) drawRival(ctx, c, r);
    drawPlayer(ctx, c);
    ctx.restore();
    if (s.lightningFlash > 0) {
      ctx.globalAlpha = Math.min(0.45, s.lightningFlash * 1.4);
      ctx.fillStyle = "#eaffff";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (s.crash && s.crash.age < 0.16) {
      ctx.globalAlpha = (1 - s.crash.age / 0.16) * 0.42;
      ctx.fillStyle = "#fff3b0";
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    drawRain(ctx, c, s.camX, s.time);
    drawPopups(ctx, s.camX);
    drawHud(ctx, c);

    if (s.phase === "intro") drawIntroBanner(ctx, c);
    else if (s.phase === "clear") drawClearBanner(ctx, c);
    else if (s.phase === "crash" || s.phase === "defeat") drawCrashBanner(ctx, c);

    if (s.mode === "over") {
      const failure = s.failure || {
        title: "TIME UP",
        line: "The race clock ran out on the course.",
      };
      ctx.fillStyle = "rgba(8,10,20,0.62)";
      ctx.fillRect(0, 0, W, H);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#ff5a4d";
      ctx.font = "bold 17px monospace";
      ctx.fillText("OUT OF LIVES", 160, 84);
      ctx.fillStyle = "#fff3b0";
      ctx.font = "bold 9px monospace";
      ctx.fillText(`${failure.title} - ${failure.line}`, 160, 108);
      ctx.fillStyle = "#cfe0ef";
      ctx.font = "bold 8px monospace";
      ctx.fillText(`STAGE ${s.world}-${s.stage} ${s.stageName}`, 160, 124);
      ctx.fillStyle = "#ffdd55";
      ctx.font = "bold 10px monospace";
      ctx.fillText(`SCORE ${String(Math.floor(s.score)).padStart(6, "0")}`, 160, 140);
      ctx.fillStyle = "#9fb4c8";
      ctx.font = "7px monospace";
      ctx.fillText("PRESS A / START TO RETRY", 160, 160);
    }
  }

  // ---------- Rendering: title / ending ----------

  function renderTitle(ctx) {
    const t = s.titleT;
    ctx.fillStyle = "#0c1024";
    ctx.fillRect(0, 0, W, 44);
    ctx.fillStyle = "#1a1738";
    ctx.fillRect(0, 44, W, 40);
    ctx.fillStyle = "#3c2148";
    ctx.fillRect(0, 84, W, 34);
    ctx.fillStyle = "#7a3448";
    ctx.fillRect(0, 118, W, 30);
    ctx.fillStyle = "#bf5a45";
    ctx.fillRect(0, 148, W, 30);
    ctx.fillStyle = "#e8924d";
    ctx.fillRect(0, 178, W, 40);
    ctx.fillStyle = "#3a2632";
    ctx.fillRect(0, 218, W, 22);

    // Striped foundry sun behind the story panel.
    const sunX = 232;
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(sunX, 122, 34, 30);
    ctx.fillStyle = "#ffe27a";
    ctx.fillRect(sunX + 5, 127, 20, 18);
    ctx.fillStyle = "#d97945";
    ctx.fillRect(sunX, 136, 34, 3);
    ctx.fillRect(sunX, 143, 34, 3);

    // Storm cloud + lightning accent in the corner.
    ctx.fillStyle = "#1b2745";
    ctx.fillRect(8, 92, 64, 12);
    ctx.fillRect(18, 86, 40, 8);
    if (Math.floor(t * 2.4) % 3 === 0) {
      ctx.fillStyle = "#9fe8ff";
      ctx.fillRect(30, 102, 6, 8);
      ctx.fillRect(26, 110, 6, 8);
      ctx.fillRect(32, 118, 4, 8);
    }

    // Skyline mesas and foundry chimneys.
    for (let i = 0; i < 5; i += 1) {
      const mx = wrap(i * 80 - t * 6, 380) - 30;
      ctx.fillStyle = i % 2 === 0 ? "#402b44" : "#34243c";
      if (i % 2 === 0) {
        ctx.fillRect(mx, 186, 68, 34);
        ctx.fillRect(mx + 10, 176, 34, 11);
      } else {
        ctx.fillRect(mx + 10, 158, 8, 60);
        ctx.fillRect(mx + 30, 168, 7, 50);
        ctx.fillRect(mx, 190, 58, 30);
        const smoke = wrap(t * 9 + i * 11, 28);
        ctx.fillStyle = "rgba(190,170,190,0.38)";
        ctx.fillRect(mx + 11 - Math.floor(smoke * 0.2), 152 - Math.floor(smoke), 7, 5);
      }
    }

    // Foreground ridge track.
    ctx.fillStyle = "#241b28";
    ctx.fillRect(0, 222, W, 18);
    ctx.fillStyle = "#c98a4b";
    ctx.fillRect(0, 220, W, 3);
    ctx.fillStyle = "#e0a45e";
    ctx.fillRect(0, 220, W, 1);

    // Logo.
    const dustW = blockWidth("DUST", 4);
    drawBlockText(ctx, "DUST", Math.round((W - dustW) / 2), 14, 4, "#ffdd55", "#b83227");
    const circuitW = blockWidth("CIRCUIT", 3);
    drawBlockText(ctx, "CIRCUIT", Math.round((W - circuitW) / 2), 50, 3, "#fff3b0", "#b83227");
    ctx.fillStyle = "#ff7a3d";
    ctx.fillRect(96, 78, 128, 2);
    ctx.fillStyle = "#ffdd55";
    ctx.fillRect(120, 80, 80, 1);

    const selectedCycle =
      s.titleChoice === "continue" &&
      s.savedCheckpoint &&
      tierKeyForCycle(s.savedCheckpoint.cycle) === s.selectedTier
        ? s.savedCheckpoint.cycle
        : selectedTierCycle();

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#ffcf5a";
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      `CINDER DIRT CHAMPIONSHIP  -  CYCLE ${selectedCycle} ${tierLabelForCycle(selectedCycle)}`,
      160,
      86,
    );

    ctx.fillStyle = "#e8f0f8";
    ctx.font = "6px monospace";
    ctx.fillText("Outlaw racer RIVET storms 4 worlds to dethrone BARON SLAG.", 160, 97);
    ctx.fillText("Cinder Dirt, Copper Mesa, Aurora Ice and Tempest Coast - 12 stages.", 160, 105);
    ctx.fillStyle = "#7be0ff";
    ctx.fillText("VERBS: B CLUTCH (heat/grip)  -  X AERO TUCK (wind/heat)", 160, 113);

    // Tier selector: four tiers with unlock/clear/star state.
    const tierPanelX = 10;
    const tierPanelY = 120;
    const tierPanelW = 300;
    const tierPanelH = 40;
    ctx.fillStyle = "rgba(6,10,20,0.84)";
    ctx.fillRect(tierPanelX, tierPanelY, tierPanelW, tierPanelH);
    ctx.fillStyle = "#7be0ff";
    ctx.fillRect(tierPanelX, tierPanelY, tierPanelW, 1);
    ctx.fillRect(tierPanelX, tierPanelY + tierPanelH - 1, tierPanelW, 1);
    const colW = tierPanelW / TIERS.length;
    for (let i = 0; i < TIERS.length; i += 1) {
      const tier = TIERS[i];
      const x0 = tierPanelX + i * colW;
      const cx = x0 + colW / 2;
      const unlocked = isTierUnlocked(tier.key, s.progress);
      const selected = s.selectedTier === tier.key;
      const cleared = tier.key === "ascend" ? s.progress.highestAscend > 0 : s.progress.cleared.includes(tier.key);
      if (selected) {
        ctx.fillStyle = "rgba(255,221,85,0.16)";
        ctx.fillRect(x0 + 1, tierPanelY + 1, colW - 2, tierPanelH - 2);
        ctx.fillStyle = "#ffdd55";
        ctx.fillRect(x0 + 1, tierPanelY + 1, colW - 2, 1);
        ctx.fillRect(x0 + 1, tierPanelY + tierPanelH - 2, colW - 2, 1);
        ctx.fillRect(x0 + 1, tierPanelY + 1, 1, tierPanelH - 2);
        ctx.fillRect(x0 + colW - 2, tierPanelY + 1, 1, tierPanelH - 2);
      }
      ctx.fillStyle = selected ? "#ffdd55" : unlocked ? "#e8f0f8" : "#66758a";
      ctx.font = "bold 7px monospace";
      ctx.fillText(tier.name, cx, tierPanelY + 3);
      if (tier.key === "ascend") {
        const asc = ascendStartCycle(s.progress);
        ctx.fillStyle = unlocked ? "#7be0ff" : "#66758a";
        ctx.font = "6px monospace";
        ctx.fillText(`NEXT C${asc}`, cx, tierPanelY + 13);
        ctx.fillStyle = unlocked ? "#ff9a5a" : "#66758a";
        if (!unlocked) ctx.fillText("LOCKED", cx, tierPanelY + 23);
        else if (s.progress.highestAscend > 0) ctx.fillText(`HIGH C${s.progress.highestAscend}`, cx, tierPanelY + 23);
        else ctx.fillText("OPEN", cx, tierPanelY + 23);
      } else {
        ctx.fillStyle = !unlocked ? "#66758a" : cleared ? "#ffdd55" : "#9fb4c8";
        ctx.font = "6px monospace";
        ctx.fillText(!unlocked ? "LOCKED" : cleared ? "★★★" : "☆☆☆", cx, tierPanelY + 13);
        ctx.fillStyle = !unlocked ? "#66758a" : cleared ? "#7df0a0" : "#9fb4c8";
        ctx.fillText(!unlocked ? "LOCKED" : cleared ? "CLEARED" : "OPEN", cx, tierPanelY + 23);
      }
      if (i < TIERS.length - 1) {
        ctx.fillStyle = "rgba(123,224,255,0.18)";
        ctx.fillRect(x0 + colW - 1, tierPanelY + 5, 1, tierPanelH - 10);
      }
    }

    // Controls reminder.
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "6px monospace";
    ctx.fillText("RIGHT/UP GAS  LEFT/DOWN BRAKE  A BOOST  B CLUTCH  X TUCK", 160, 164);
    ctx.fillStyle = "#c9a2ff";
    ctx.fillText("TITLE: LEFT/RIGHT TIER  -  UP/DOWN CONTINUE/NEW  -  A/START GO", 160, 172);

    // Prompt / continue menu.
    if (s.savedCheckpoint) {
      const cp = s.savedCheckpoint;
      const def = STAGES[cp.level - 1];
      const cont = s.titleChoice === "continue";
      ctx.fillStyle = "rgba(6,10,20,0.86)";
      ctx.fillRect(56, 176, 208, 40);
      ctx.fillStyle = "#7be0ff";
      ctx.fillRect(56, 176, 208, 1);
      ctx.fillRect(56, 215, 208, 1);
      ctx.textAlign = "left";
      ctx.font = "bold 6px monospace";
      ctx.fillStyle = cont ? "#ffdd55" : "#7c8aa0";
      ctx.fillText(
        `${cont ? ">" : " "} CONTINUE ${def.world}-${def.stage} ${def.stageName} C${cp.cycle} ${tierLabelForCycle(cp.cycle)}`,
        60,
        180,
      );
      const fresh = s.titleChoice === "new";
      ctx.fillStyle = fresh ? "#ffdd55" : "#7c8aa0";
      ctx.fillText(
        `${fresh ? ">" : " "} NEW RUN ${tierLabelForCycle(selectedCycle)} C${selectedCycle} AT 1-1`,
        60,
        190,
      );
      ctx.textAlign = "center";
      if (Math.floor(t * 2.2) % 2 === 0) {
        ctx.fillStyle = "#ffe27a";
        ctx.font = "bold 7px monospace";
        ctx.fillText("PRESS A / START  -  D-PAD SELECT", 160, 201);
      }
    } else if (Math.floor(t * 2.2) % 2 === 0) {
      ctx.fillStyle = "rgba(6,10,20,0.78)";
      ctx.fillRect(44, 179, 232, 18);
      ctx.fillStyle = "#ffdd55";
      ctx.font = "bold 8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(`PRESS A / START  -  ${tierLabelForCycle(selectedCycle)} C${selectedCycle}`, 160, 184);
    }

    // Rivet's bike jumping over the ridge at the right edge.
    const bob = Math.sin(t * 3) * 2;
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = "#000";
    ctx.fillRect(250, 222, 26, 4);
    ctx.globalAlpha = 1;
    drawBikeSprite(ctx, 262, 216 + bob, -0.16, 0, RIVET_PAL, t, { nitro: true });
    // Dust trail from the jump.
    for (let i = 0; i < 6; i += 1) {
      const p = wrap(t * 2 + i * 0.16, 1);
      const dx = Math.round(240 - p * 46);
      const dy = Math.round(220 - Math.sin(p * Math.PI) * 10);
      ctx.globalAlpha = 0.5 * (1 - p);
      ctx.fillStyle = i % 2 === 0 ? "#d9a066" : "#c98a4b";
      ctx.fillRect(dx, dy, 3, 2);
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function renderEnding(ctx) {
    const beatBoss = s.endingPlace === 1;
    const worldClear = s.phase === "worldclear";
    const championBeat = s.phase === "champion" || s.phase === "ending" || s.mode === "won";
    const clearedWorld = worldClear
      ? (s.clearSummary && s.clearSummary.worldCleared) ||
        (s.course && s.course.world) ||
        s.world
      : 4;
    const nextC = nextCycle(s.cycle);
    const skies = {
      1: ["#0b1026", "#24204a", "#5a2b56", "#a34a50", "#e8894f", "#ffcf5a", "#f2a65a", "#c98a5b"],
      2: ["#1b1530", "#3a2146", "#6a2f4a", "#9a3e42", "#c96a45", "#e8a04a", "#d98a55", "#b0703f"],
      3: ["#08142a", "#10284a", "#1c466e", "#2f6b90", "#6fa8c4", "#cfe8f5", "#a9d8ef", "#8fc0d8"],
      4: ["#070f1e", "#101d34", "#1b2d4c", "#294268", "#3a5c84", "#5f8aa8", "#7ba8bd", "#35566e"],
    };
    const sky = skies[clearedWorld] || skies[1];
    // Dawn breaking over the circuit (world-tinted).
    const skyBands = [0, 34, 62, 86, 108, 130, 152, 186];
    for (let i = 0; i < 7; i += 1) {
      ctx.fillStyle = sky[i];
      ctx.fillRect(0, skyBands[i], W, skyBands[i + 1] - skyBands[i]);
    }
    ctx.fillStyle = sky[7];
    ctx.fillRect(0, 186, W, 54);

    // Rising sun with rays.
    ctx.fillStyle = clearedWorld === 3 ? "#dff6ff" : clearedWorld === 4 ? "#ffcf5a" : "#ffe27a";
    ctx.fillRect(126, 142, 68, 30);
    ctx.fillRect(134, 136, 52, 6);
    ctx.fillStyle = clearedWorld === 3 ? "#ffffff" : "#fff3b0";
    ctx.fillRect(140, 144, 40, 16);
    ctx.fillStyle =
      clearedWorld === 3
        ? "rgba(123,224,255,0.35)"
        : clearedWorld === 4
          ? "rgba(255,154,90,0.35)"
          : "rgba(255,221,85,0.35)";
    for (let r = 0; r < 6; r += 1) {
      const ang = (r / 6) * Math.PI + Math.PI;
      ctx.fillRect(Math.round(160 + Math.cos(ang) * 68), Math.round(160 + Math.sin(ang) * 36), 14, 2);
    }

    // Ridge silhouettes.
    ctx.fillStyle = "#3a2a44";
    for (let i = 0; i < 5; i += 1) {
      const mx = i * 76 - 20;
      const h = 26 + ((i * 17) % 22);
      ctx.fillRect(mx, 190 - h, 72, h);
      ctx.fillRect(mx + 14, 190 - h - 8, 34, 9);
    }
    ctx.fillStyle = "#2a2030";
    ctx.fillRect(0, 186, W, 22);
    ctx.fillStyle = "#e0a45e";
    ctx.fillRect(0, 184, W, 2);

    // Podium and trophy.
    ctx.fillStyle = "#5a3a2a";
    ctx.fillRect(122, 172, 28, 14);
    ctx.fillRect(150, 162, 30, 24);
    ctx.fillRect(180, 176, 24, 10);
    ctx.fillStyle = "#ffdd55";
    ctx.fillRect(150, 162, 30, 2);
    ctx.fillRect(122, 172, 28, 2);
    ctx.fillRect(180, 176, 24, 2);
    // Trophy cup.
    ctx.fillStyle = "#ffcf5a";
    ctx.fillRect(156, 136, 18, 14);
    ctx.fillRect(158, 150, 14, 3);
    ctx.fillRect(163, 153, 4, 7);
    ctx.fillRect(157, 160, 16, 3);
    ctx.fillStyle = "#b8860b";
    ctx.fillRect(154, 138, 3, 8);
    ctx.fillRect(173, 138, 3, 8);
    ctx.fillStyle = "#fff3b0";
    ctx.fillRect(158, 138, 4, 6);
    ctx.fillStyle = "#b83227";
    ctx.fillRect(165, 158, 2, 4);

    // Rivet's bike beside the podium, shield sparkle.
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = "#000";
    ctx.fillRect(206, 210, 28, 4);
    ctx.globalAlpha = 1;
    drawBikeSprite(ctx, 220, 204, -0.06, 0, RIVET_PAL, s.time, { nitro: true });

    // Confetti.
    const colors = ["#ffdd55", "#7be0ff", "#ff7fb0", "#7df0a0", "#ff9a5a", "#fff3b0"];
    for (let i = 0; i < 42; i += 1) {
      const cx = Math.round(wrap(i * 57 + s.time * 22 * (1 + (i % 3) * 0.2), W + 10)) - 5;
      const cy = Math.round(wrap(i * 41 + 18 + Math.sin(s.time * 3 + i) * 8, 190));
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(cx, cy, i % 4 === 0 ? 3 : 2, i % 4 === 0 ? 2 : 3);
    }

    // Headline.
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const headline = worldClear ? `WORLD ${clearedWorld} CLEAR` : "CHAMPION";
    const headW = blockWidth(headline, 3);
    drawBlockText(ctx, headline, Math.round((W - headW) / 2), 8, 3, "#ffdd55", "#b83227");
    ctx.fillStyle = "#fff3b0";
    ctx.font = "bold 9px monospace";
    ctx.fillText(
      worldClear
        ? `RIVET TAKES ${WORLD_NAMES[clearedWorld]}!`
        : "RIVET WINS THE TEMPEST COAST GRAND PRIX!",
      160,
      34,
    );
    ctx.fillStyle = "#e8f0f8";
    ctx.font = "7px monospace";
    if (worldClear) {
      const transition = WORLD_TRANSITIONS[clearedWorld] || WORLD_TRANSITIONS[1];
      ctx.fillText(
        beatBoss
          ? transition.outcome
          : `Rivet takes ${WORLD_NAMES[clearedWorld]} as the rival slips away!`,
        160,
        48,
      );
      ctx.fillText(transition.next, 160, 59);
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 8px monospace";
      ctx.fillText(`WORLD ${clearedWorld} CLEAR  -  ${transition.banner}`, 160, 71);
    } else {
      ctx.fillText(
        beatBoss
          ? "Rivet breaks Baron Slag's storm super-rig and frees the outlaw circuit!"
          : "Rivet outrides Slag's storm and takes the Tempest Coast Grand Prix!",
        160,
        48,
      );
      ctx.fillText(
        `Epilogue: the 4-world outlaw tour is free - Cycle ${s.cycle} complete!`,
        160,
        59,
      );
      ctx.fillStyle = "#ffe27a";
      ctx.font = "bold 8px monospace";
      ctx.fillText(
        nextC > s.cycle
          ? `NEXT: CYCLE ${nextC} AT 1-1  -  FRESH SEED AND TOUGHTER FOES`
          : "MAX CYCLE REACHED  -  OUTLAW CIRCUIT LEGEND!",
        160,
        71,
      );
    }

    const sum = s.clearSummary || {
      place: s.endingPlace,
      timeBonus: 0,
      clearBonus: 0,
      placeBonus: 0,
      total: 0,
    };
    ctx.fillStyle = "rgba(6,10,20,0.76)";
    ctx.fillRect(26, 82, 268, 50);
    ctx.fillStyle = "#ffdd55";
    ctx.fillRect(26, 82, 268, 1);
    ctx.fillRect(26, 131, 268, 1);
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#7be0ff";
    ctx.font = "bold 8px monospace";
    ctx.fillText(
      `${placeLabel(sum.place)}  -  TIME +${sum.timeBonus}  -  CLEAR +${sum.clearBonus}`,
      160,
      86,
    );
    ctx.fillStyle = "#cfe0ef";
    ctx.font = "7px monospace";
    if (worldClear) {
      ctx.fillText(
        `PLACE +${sum.placeBonus}   WORLD +${sum.worldBonus || 0}   TOTAL +${sum.total}`,
        160,
        97,
      );
    } else {
      ctx.fillText(
        `PLACE +${sum.placeBonus}   CHAMP +${sum.championship || 0}   TOTAL +${sum.total}`,
        160,
        97,
      );
    }
    ctx.fillStyle = "#fff3b0";
    ctx.font = "bold 7px monospace";
    ctx.fillText(
      worldClear
        ? `STAGES ${s.level}/${LEVELS} CLEAR  -  SCORE ${String(Math.floor(s.score)).padStart(6, "0")}`
        : `CAMPAIGN ${s.level}/${LEVELS} CLEAR  -  SCORE ${String(Math.floor(s.score)).padStart(6, "0")}`,
      160,
      108,
    );
    ctx.fillStyle = worldClear ? "#cfe0ef" : "#ffdd55";
    ctx.font = "bold 7px monospace";
    ctx.fillText(
      worldClear
        ? `CYCLE ${s.cycle}  -  ${WORLD_NAMES[clearedWorld]} COMPLETE`
        : nextC > s.cycle
          ? `CYCLE ${s.cycle} DONE  -  NEXT CYCLE ${nextC} CHECKPOINT SAVED`
          : `CYCLE ${s.cycle} MAX  -  SCORE ${String(Math.floor(s.score)).padStart(6, "0")}`,
      160,
      119,
    );

    const skipDelay = worldClear ? WORLD_CLEAR_SKIP_DELAY : CHAMPION_SKIP_DELAY;
    if (worldClear || championBeat) {
      if (s.mode === "won") {
        ctx.fillStyle = "#9fb4c8";
        ctx.font = "bold 7px monospace";
        ctx.fillText(`NEXT RUN: CYCLE ${nextC} FROM 1-1`, 160, 198);
      } else if (s.phaseAge > skipDelay && Math.floor(s.time * 3) % 2 === 0) {
        ctx.fillStyle = "#fff3b0";
        ctx.font = "bold 8px monospace";
        ctx.fillText(
          worldClear ? "PRESS A / B TO RIDE ON" : "PRESS A / B TO FINISH CEREMONY",
          160,
          198,
        );
      }
    }

    // Final score panel.
    ctx.fillStyle = "rgba(6,10,20,0.78)";
    ctx.fillRect(54, 214, 212, 22);
    ctx.fillStyle = "#ffdd55";
    ctx.fillRect(54, 214, 212, 1);
    ctx.fillRect(54, 235, 212, 1);
    ctx.fillStyle = "#ffdd55";
    ctx.font = "bold 10px monospace";
    ctx.fillText(`FINAL SCORE ${String(Math.floor(s.score)).padStart(6, "0")}`, 160, 219);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }

  function render(ctx, alpha) {
    if (!ctx) return;
    void alpha;
    ctx.imageSmoothingEnabled = false;
    if (s.mode === "title") {
      renderTitle(ctx);
      return;
    }
    if (
      s.mode === "won" ||
      s.phase === "ending" ||
      s.phase === "champion" ||
      s.phase === "worldclear"
    ) {
      renderEnding(ctx);
      return;
    }
    renderPlayfield(ctx);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.globalAlpha = 1;
  }

  function getState() {
    const c = COURSES[Math.max(0, Math.min(LEVELS - 1, s.level - 1))];
    const distPct = c ? Math.max(0, Math.min(100, Math.floor((s.x / c.finishX) * 100))) : 0;
    let label = `CYCLE ${s.cycle} CINDER DIRT CIRCUIT`;
    if (s.mode !== "title") {
      const bits = [
        `CYCLE ${s.cycle}`,
        `ST ${s.world}-${s.stage}`,
        `HEAT ${Math.round(s.heat)}%`,
        `DIST ${distPct}%`,
      ];
      if (s.shield) bits.push("SHIELD");
      if (s.clutch) bits.push("CLUTCH");
      if (s.tuck) bits.push("TUCK");
      if (s.nitro > 0) bits.push(`NITRO ${Math.ceil(s.nitro)}s`);
      if (s.multiplier > 1) bits.push(`x${s.multiplier}`);
      label = bits.join(" ");
    }
    const cycle = normalizeCycle(s.cycle);
    const tierKey = tierKeyForCycle(cycle);
    const tierLabel = tierLabelForCycle(cycle);
    return {
      state: s.mode,
      score: Math.floor(s.score),
      level: s.level,
      levels: LEVELS,
      world: s.world,
      stage: s.stage,
      cycle,
      tier: tierKey,
      tierKey,
      tierLabel,
      worldName: s.worldName,
      stageName: s.stageName,
      lives: s.lives,
      time: Math.max(0, Math.ceil(s.timer)),
      heat: Math.round(s.heat),
      label,
      message: s.message,
    };
  }

  reset(seed, { checkpoint, progress });
  return { reset, update, render, getState, getCheckpoint, startRun };
}
