// LDL-001 Pulse Court — zero-gravity energy rally.
// D-pad Up/Down moves the paddle, A triggers a Pulse, B shifts the nearest
// small floating barrier, X builds a Charge shot, Y focuses a brief lane lock.
// Four worlds: Orbital Pulse League (1-1..1-3), Prism Circuit (2-1..2-3),
// Glass Meridian (3-1..3-3), and Obsidian Vault (4-1..4-3), with drifting
// energy-cell bonuses, bumpers, drones, sweepers, gravity wells, rival phases,
// cycle scaling, and a stage-start campaign checkpoint.
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import {
  TIERS,
  ascendStartCycle,
  cycleTuning,
  emptyProgress,
  isTierUnlocked,
  mixCycleSeed,
  nextCycle,
  normalizeCycle,
  normalizeProgress,
  standardTierCycle,
  tierKeyForCycle,
  tierLabelForCycle,
} from "../engine/progression.js";

const W = 320;
const H = 240;
const TOP = 26;
const BOTTOM = 232;
const BALL_R = 4;
const PICKUP_R = 7;
const PLAYER_X = 292;
const CPU_X = 18;
const PADDLE_W = 8;
const PADDLE_H = 38;
const WIDE_H = 58;
const PULSE_H = 64;
const TWIN_H = 38;
const GHOST_X = 305;
const SHIELD_X = 313;
const PLAYER_SPEED = 212;
const GATE_W = 4;
const GATE_LANES = [56, 99, 142, 185];
const EXTRA_GATE_XS = [124, 196, 72, 248];
const LEVELS_COUNT = 12;
const CHARGE_FILL_TIME = 1.1;
const CHARGE_MIN = 0.35;
const CROWN_BONUS = 2000;
const FOCUS_DURATION = 2.2;
const FOCUS_COOLDOWN = 10;
// Dramatic beat timings (seconds). Point beats sit in the 0.8-1.2s readable
// window, stage/world clear cards in ~2.4-3.4s, the final defeat beat in
// 1.4-2.0s, and the campaign completion card in ~3.4-4.0s.
const POINT_WON_BEAT_TIME = 0.85;
const POINT_LOST_BEAT_TIME = 1.0;
const DUEL_LOST_BEAT_TIME = 1.05;
const DEFEAT_BEAT_TIME = 1.65;
const CLEAR_STAGE_TIME = 2.6;
const CLEAR_WORLD_TIME = 3.1;
const COMPLETE_BEAT_TIME = 3.6;
const CLEAR_SKIP_DELAY = 0.4;
const COMPLETE_SKIP_DELAY = 0.8;
const IMPACT_TIME = 0.55;
const HITSTOP_TIME = 0.2;
// Per-game Cycle tuning overrides: enemyHpMul is treated as an aggregate CPU
// pressure budget (speed / accuracy / reaction / barrier speed), fanned out
// across stats with caps so higher cycles stay fast but fair.
const PULSE_CYCLE_OVERRIDES = Object.freeze({
  cpuSpeedCapMul: 1.75,
  cpuErrorFloorMul: 0.3,
  cpuReactFloorMul: 0.35,
  barrierSpeedCapMul: 1.8,
  barrierSizeCapMul: 1.3,
  extraBarrierCap: 3,
});

const WORLD_CLEAR_INFO = {
  1: {
    color: "#ffd166",
    title: "SOLAR CROWN",
    kicker: "WORLD 1 CLEAR - ORBITAL PULSE LEAGUE",
    line1: "ACE powers down and yields the Solar Crown.",
    line2: "The Orbital Pulse League has a new champion!",
    flavor: "A new league waits beyond the solar gate...",
    message:
      "World 1 clear! ACE yields the Solar Crown. The Prism Circuit opens in World 2.",
  },
  2: {
    color: "#e879f9",
    title: "PRISM CROWN",
    kicker: "WORLD 2 CLEAR - PRISM CIRCUIT",
    line1: "AURORA yields the Prism Crown. The Prism Circuit",
    line2: "salutes its champion as a signal hums past the Meridian.",
    flavor: "Follow the beacon into the crystalline relay.",
    message:
      "World 2 clear! AURORA yields the Prism Crown. The signal leads beyond the Glass Meridian into World 3.",
  },
  3: {
    color: "#7ef0e2",
    title: "GLASS CROWN",
    kicker: "WORLD 3 CLEAR - GLASS MERIDIAN",
    line1: "ORACLE yields the Glass Crown and decodes the signal.",
    line2: "It calls from the Obsidian Vault: a final warden waits.",
    flavor: "Enter the stronghold. End the circuit.",
    message:
      "World 3 clear! ORACLE yields the Glass Crown. The signal came from the Obsidian Vault in World 4.",
  },
};

const ENDING_MESSAGE =
  "Obsidian Crown claimed! VANTA yields the final crown, all four courts unite, and the Meridian signal opens the way to new Cycles.";

const PICKUP_STYLES = {
  WIDE: { color: "#3df2c8", dark: "#0c5a4f", label: "WIDE" },
  TWIN: { color: "#b388ff", dark: "#3b2a72", label: "TWIN" },
  STASIS: { color: "#6cc8ff", dark: "#1b4a78", label: "SLOW" },
  SHIELD: { color: "#ffd166", dark: "#7a5b12", label: "SHLD" },
  SURGE: { color: "#ff5d8f", dark: "#7a1e3f", label: "x2" },
  CORE: { color: "#ffe66d", dark: "#7a6112", label: "CORE" },
  PRISM: { color: "#e879f9", dark: "#5b1a6e", label: "PRISM" },
};

const LEVELS = [
  {
    world: 1,
    stage: 1,
    worldName: "ORBITAL PULSE LEAGUE",
    stageName: "ROOKIE CIRCUIT",
    name: "ROOKIE CIRCUIT",
    short: "ROOKIE",
    cpuName: "KITE",
    cpuShort: "KITE",
    introStory: "One small barrier. Find the open lane.",
    clearStory: "KITE yields the rookie court. Lane held.",
    target: 5,
    clearBonus: 300,
    cpuSpeed: 104,
    cpuAngle: 0.8,
    cpuPredict: 0,
    cpuReact: 0.34,
    cpuError: 20,
    cpuInc: 1.035,
    cpuAdd: 4,
    cpuMaxBall: 310,
    ballSpeed: 172,
    maxBallSpeed: 310,
    playerInc: 1.045,
    playerAdd: 6,
    pulseBoost: 24,
    smash: false,
    gates: [{ x: 158, half: 8, speed: 36, lanes: GATE_LANES }],
    bumpers: [],
    drones: [],
    pickupDelay: 4,
    pickupInterval: 10,
    pickupMax: 1,
    pickupPool: ["WIDE", "CORE", "STASIS"],
    palette: {
      bg: "#070b18",
      bgBand: "#0a1122",
      star: "#243b6b",
      grid: "#0d1a30",
      wall: "#1e3a5c",
      wallEdge: "#2e5a86",
      mark: "#14294a",
      markBright: "#1c3a66",
      gate: "#8d7bff",
      gateDark: "#3b2b8c",
      gateCap: "#e0d8ff",
      player: "#3df2c8",
      playerDark: "#139c85",
      playerLight: "#d6fff7",
      cpu: "#ff6b8a",
      cpuDark: "#9c2f4c",
      cpuLight: "#ffd0da",
      ball: "#ff9f1c",
      ballDark: "#b86b13",
      ballCore: "#ffe66d",
      ballWhite: "#fffbe0",
      bumper: "#ffd166",
      bumperDark: "#7a5b12",
      drone: "#ff8a5c",
      droneDark: "#6b2a1e",
      accent: "#7ce9ff",
      hudBg: "#050810",
      hudLine: "#13304d",
    },
  },
  {
    world: 1,
    stage: 2,
    worldName: "ORBITAL PULSE LEAGUE",
    stageName: "ION LEAGUE",
    name: "ION LEAGUE",
    short: "ION",
    cpuName: "VOLT",
    cpuShort: "VOLT",
    introStory: "Two small barriers, live bumpers. Stay charged.",
    clearStory: "VOLT's bumpers fall silent. Ion League won.",
    target: 6,
    clearBonus: 500,
    cpuSpeed: 146,
    cpuAngle: 0.86,
    cpuPredict: 0.35,
    cpuReact: 0.2,
    cpuError: 10,
    cpuInc: 1.04,
    cpuAdd: 5,
    cpuMaxBall: 350,
    ballSpeed: 198,
    maxBallSpeed: 350,
    playerInc: 1.045,
    playerAdd: 6,
    pulseBoost: 24,
    smash: false,
    gates: [
      { x: 112, half: 7, speed: 42, lanes: GATE_LANES },
      { x: 208, half: 8, speed: 50, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 160, y: 78, r: 8 },
      { x: 160, y: 180, r: 8 },
    ],
    drones: [],
    pickupDelay: 3.2,
    pickupInterval: 8,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE"],
    palette: {
      bg: "#041417",
      bgBand: "#071e22",
      star: "#1d545c",
      grid: "#0a2c33",
      wall: "#12586b",
      wallEdge: "#2a9cb5",
      mark: "#0d3b44",
      markBright: "#1a6473",
      gate: "#4cc9f0",
      gateDark: "#1c5c7a",
      gateCap: "#d6f8ff",
      player: "#63f7a6",
      playerDark: "#12925a",
      playerLight: "#e0ffee",
      cpu: "#ff9f43",
      cpuDark: "#9c5417",
      cpuLight: "#ffe3c4",
      ball: "#ffe066",
      ballDark: "#a37a12",
      ballCore: "#fff2a8",
      ballWhite: "#fffde8",
      bumper: "#4cc9f0",
      bumperDark: "#155a77",
      drone: "#ff7b54",
      droneDark: "#7a2c1a",
      accent: "#67e8f9",
      hudBg: "#031014",
      hudLine: "#0f3c47",
    },
  },
  {
    world: 1,
    stage: 3,
    worldName: "ORBITAL PULSE LEAGUE",
    stageName: "SOLAR FINALS",
    name: "SOLAR FINALS",
    short: "SOLAR",
    cpuName: "ACE",
    cpuShort: "ACE",
    introStory: "Champion ACE guards the Solar Crown.",
    clearStory: "ACE yields the Solar Crown. World 1 cleared.",
    target: 7,
    clearBonus: 800,
    cpuSpeed: 174,
    cpuAngle: 0.9,
    cpuPredict: 1,
    cpuReact: 0.1,
    cpuError: 5,
    cpuInc: 1.055,
    cpuAdd: 7,
    cpuMaxBall: 380,
    ballSpeed: 214,
    maxBallSpeed: 375,
    playerInc: 1.05,
    playerAdd: 7,
    pulseBoost: 28,
    smash: true,
    smashChance: 0.35,
    smashCooldown: 1.6,
    smashSpeedBonus: 50,
    gates: [
      { x: 100, half: 7, speed: 44, lanes: GATE_LANES },
      { x: 160, half: 8, speed: 52, lanes: GATE_LANES },
      { x: 220, half: 7, speed: 48, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 130, y: 64, r: 8 },
      { x: 190, y: 194, r: 8 },
    ],
    drones: [
      { x: 250, y: 70, w: 8, h: 24, speed: 48 },
      { x: 70, y: 170, w: 8, h: 24, speed: 56 },
    ],
    pickupDelay: 2.8,
    pickupInterval: 6.5,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE"],
    palette: {
      bg: "#160810",
      bgBand: "#24101c",
      star: "#5c2a3e",
      grid: "#2a1322",
      wall: "#7a3b12",
      wallEdge: "#ffb703",
      mark: "#3a1720",
      markBright: "#6e2d1f",
      gate: "#ffb703",
      gateDark: "#8a4b00",
      gateCap: "#fff3c4",
      player: "#7df9ff",
      playerDark: "#127e8f",
      playerLight: "#e8ffff",
      cpu: "#ff3d6e",
      cpuDark: "#8f1236",
      cpuLight: "#ffd0dc",
      ball: "#ffd166",
      ballDark: "#a86a0c",
      ballCore: "#fff3b0",
      ballWhite: "#ffffff",
      bumper: "#ff7b00",
      bumperDark: "#7a3500",
      drone: "#ff4d6d",
      droneDark: "#73142b",
      accent: "#ffcf5c",
      hudBg: "#10050a",
      hudLine: "#431b25",
    },
  },
  {
    world: 2,
    stage: 1,
    worldName: "PRISM CIRCUIT",
    stageName: "PRISM GATE",
    name: "PRISM GATE",
    short: "PRISM",
    cpuName: "HALO",
    cpuShort: "HALO",
    introStory: "The Prism Circuit opens. Halo tests your rhythm.",
    clearStory: "HALO's rhythm breaks. Prism Gate opens.",
    target: 6,
    clearBonus: 1000,
    cpuSpeed: 152,
    cpuAngle: 0.86,
    cpuPredict: 0.45,
    cpuReact: 0.19,
    cpuError: 12,
    cpuInc: 1.04,
    cpuAdd: 5,
    cpuMaxBall: 345,
    ballSpeed: 198,
    maxBallSpeed: 345,
    playerInc: 1.045,
    playerAdd: 6,
    pulseBoost: 24,
    smash: false,
    tutorial: true,
    firstPickup: "PRISM",
    gates: [{ x: 168, half: 10, speed: 28, lanes: GATE_LANES }],
    bumpers: [
      { x: 148, y: 78, r: 8 },
      { x: 172, y: 184, r: 8 },
    ],
    drones: [],
    pickupDelay: 2.2,
    pickupInterval: 7.5,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    palette: {
      bg: "#070818",
      bgBand: "#10102e",
      star: "#3a3f8c",
      grid: "#15173d",
      wall: "#3d2a8a",
      wallEdge: "#9d7bff",
      mark: "#1e1a4f",
      markBright: "#4d3bb5",
      gate: "#c084fc",
      gateDark: "#5b2b8a",
      gateCap: "#f5e8ff",
      player: "#5ffbe0",
      playerDark: "#168a7c",
      playerLight: "#eafffb",
      cpu: "#ff7ad9",
      cpuDark: "#8a2674",
      cpuLight: "#ffd6f5",
      ball: "#ffcb6b",
      ballDark: "#a06b15",
      ballCore: "#fff0b8",
      ballWhite: "#ffffff",
      bumper: "#7bdcff",
      bumperDark: "#1b5b78",
      drone: "#ff6f91",
      droneDark: "#6e1c34",
      accent: "#9ee7ff",
      hudBg: "#05061a",
      hudLine: "#1d1a55",
    },
  },
  {
    world: 2,
    stage: 2,
    worldName: "PRISM CIRCUIT",
    stageName: "PRISM RIVAL",
    name: "PRISM RIVAL",
    short: "RIVAL",
    cpuName: "VESPER",
    cpuShort: "VESPER",
    introStory: "Rival VESPER mirrors every shot. Outlast the duel.",
    clearStory: "VESPER's mirror shatters. Rival duel won.",
    target: 8,
    clearBonus: 1600,
    cpuSpeed: 166,
    cpuAngle: 0.9,
    cpuPredict: 0.78,
    cpuReact: 0.14,
    cpuError: 8,
    cpuInc: 1.05,
    cpuAdd: 6,
    cpuMaxBall: 365,
    ballSpeed: 206,
    maxBallSpeed: 365,
    playerInc: 1.047,
    playerAdd: 6,
    pulseBoost: 26,
    smash: true,
    smashChance: 0.28,
    smashCooldown: 1.8,
    smashSpeedBonus: 42,
    gates: [
      { x: 96, half: 8, speed: 46, lanes: GATE_LANES },
      { x: 160, half: 7, speed: 54, lanes: GATE_LANES },
      { x: 226, half: 8, speed: 48, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 140, y: 72, r: 8 },
      { x: 182, y: 188, r: 8 },
    ],
    drones: [{ x: 246, y: 84, w: 8, h: 24, speed: 52 }],
    pickupDelay: 2.6,
    pickupInterval: 6.8,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    phases: [
      {
        at: 5,
        toast: "VESPER PHASE 2 - MIRROR EDGE!",
        cpuSpeedMul: 1.14,
        gateSpeedMul: 1.28,
        smashChanceMul: 1.5,
        spawnDrone: { x: 68, y: 96, w: 8, h: 24, speed: 60 },
      },
    ],
    palette: {
      bg: "#0b0619",
      bgBand: "#1a0d33",
      star: "#5b3a8c",
      grid: "#1d1038",
      wall: "#5a2a92",
      wallEdge: "#ce7dff",
      mark: "#2a174f",
      markBright: "#6b3bb5",
      gate: "#ff7ae0",
      gateDark: "#8a2b7a",
      gateCap: "#ffe0fa",
      player: "#64ffe0",
      playerDark: "#178a7c",
      playerLight: "#e8fffb",
      cpu: "#ff5fa2",
      cpuDark: "#8e1f58",
      cpuLight: "#ffd0e4",
      ball: "#7cf7ff",
      ballDark: "#1b7a8a",
      ballCore: "#d9ffff",
      ballWhite: "#ffffff",
      bumper: "#ffb347",
      bumperDark: "#7a4a10",
      drone: "#ff6b6b",
      droneDark: "#6e1c1c",
      accent: "#f0a6ff",
      hudBg: "#070312",
      hudLine: "#35174f",
    },
  },
  {
    world: 2,
    stage: 3,
    worldName: "PRISM CIRCUIT",
    stageName: "PRISM CROWN",
    name: "PRISM CROWN",
    short: "CROWN",
    cpuName: "AURORA",
    cpuShort: "AURORA",
    introStory: "Champion AURORA guards the Prism Crown.",
    clearStory: "AURORA yields the Prism Crown. Champion!",
    target: 9,
    clearBonus: 2500,
    cpuSpeed: 180,
    cpuAngle: 0.92,
    cpuPredict: 1,
    cpuReact: 0.09,
    cpuError: 4.5,
    cpuInc: 1.055,
    cpuAdd: 7,
    cpuMaxBall: 390,
    ballSpeed: 220,
    maxBallSpeed: 388,
    playerInc: 1.05,
    playerAdd: 7,
    pulseBoost: 28,
    smash: true,
    smashChance: 0.4,
    smashCooldown: 1.35,
    smashSpeedBonus: 56,
    gates: [
      { x: 88, half: 8, speed: 54, lanes: GATE_LANES },
      { x: 160, half: 9, speed: 62, lanes: GATE_LANES },
      { x: 232, half: 8, speed: 56, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 130, y: 64, r: 8 },
      { x: 190, y: 194, r: 8 },
      { x: 160, y: 128, r: 7 },
    ],
    drones: [
      { x: 252, y: 72, w: 8, h: 24, speed: 56 },
      { x: 68, y: 168, w: 8, h: 24, speed: 60 },
    ],
    pickupDelay: 2.5,
    pickupInterval: 6,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    phases: [
      {
        at: 4,
        toast: "AURORA SHIELD I",
        cpuSpeedMul: 1.08,
        gateSpeedMul: 1.2,
        smashChanceMul: 1.15,
        spawnDrone: { x: 196, y: 100, w: 8, h: 24, speed: 64 },
      },
      {
        at: 7,
        toast: "AURORA OVERDRIVE!",
        cpuSpeedMul: 1.12,
        gateSpeedMul: 1.3,
        smashChanceMul: 1.35,
      },
    ],
    palette: {
      bg: "#12071c",
      bgBand: "#220f33",
      star: "#7a4a9e",
      grid: "#2c1542",
      wall: "#7a2ea8",
      wallEdge: "#ffcf5c",
      mark: "#3a1b52",
      markBright: "#7b3bb5",
      gate: "#ffd166",
      gateDark: "#8a5a10",
      gateCap: "#fff4c9",
      player: "#62fff0",
      playerDark: "#158a80",
      playerLight: "#e8fffd",
      cpu: "#ff4fa3",
      cpuDark: "#8a1650",
      cpuLight: "#ffd0e8",
      ball: "#ffe066",
      ballDark: "#a06b12",
      ballCore: "#fff7c2",
      ballWhite: "#ffffff",
      bumper: "#c084fc",
      bumperDark: "#5b2b8a",
      drone: "#ff6f91",
      droneDark: "#6e1c34",
      accent: "#ffd166",
      hudBg: "#0b0413",
      hudLine: "#421d5c",
    },
  },
  {
    world: 3,
    stage: 1,
    worldName: "GLASS MERIDIAN",
    stageName: "SIGNAL SHOAL",
    name: "SIGNAL SHOAL",
    short: "SHOAL",
    cpuName: "LYRA",
    cpuShort: "LYRA",
    introStory: "Beyond the Meridian, LYRA tunes the first beacon.",
    clearStory: "LYRA's beacon steadies. The Glass Meridian opens.",
    target: 7,
    clearBonus: 3000,
    cpuSpeed: 154,
    cpuAngle: 0.88,
    cpuPredict: 0.55,
    cpuReact: 0.18,
    cpuError: 11,
    cpuInc: 1.04,
    cpuAdd: 5,
    cpuMaxBall: 352,
    ballSpeed: 200,
    maxBallSpeed: 352,
    playerInc: 1.046,
    playerAdd: 6,
    pulseBoost: 25,
    smash: false,
    focusTutorial: true,
    gates: [{ x: 160, half: 9, speed: 34, lanes: GATE_LANES }],
    bumpers: [
      { x: 120, y: 80, r: 8 },
      { x: 196, y: 176, r: 8 },
    ],
    drones: [],
    sweeps: [{ x: 148, y: 130, w: 46, h: 6, speed: 34, axis: "y", min: 72, max: 190 }],
    vortices: [],
    pickupDelay: 2.4,
    pickupInterval: 7.4,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    palette: {
      bg: "#041419",
      bgBand: "#08242b",
      star: "#2a6673",
      grid: "#0c3038",
      wall: "#1a6270",
      wallEdge: "#6fe6e0",
      mark: "#103c45",
      markBright: "#1f6a78",
      gate: "#7ef0e2",
      gateDark: "#1d6b68",
      gateCap: "#e6fffb",
      player: "#5ffbe0",
      playerDark: "#168a7c",
      playerLight: "#eafffb",
      cpu: "#ff7ad9",
      cpuDark: "#8a2674",
      cpuLight: "#ffd6f5",
      ball: "#ffcb6b",
      ballDark: "#a06b15",
      ballCore: "#fff0b8",
      ballWhite: "#ffffff",
      bumper: "#6cc8ff",
      bumperDark: "#1b4a78",
      drone: "#ff6f91",
      droneDark: "#6e1c34",
      accent: "#9ef3e8",
      hudBg: "#031014",
      hudLine: "#0f3c47",
    },
  },
  {
    world: 3,
    stage: 2,
    worldName: "GLASS MERIDIAN",
    stageName: "ECHO RIVAL",
    name: "ECHO RIVAL",
    short: "ECHO",
    cpuName: "ECHO",
    cpuShort: "ECHO",
    introStory: "Rival ECHO mirrors every return across the glass.",
    clearStory: "ECHO's reflections scatter. The rival duel is won.",
    target: 8,
    clearBonus: 4200,
    cpuSpeed: 168,
    cpuAngle: 0.9,
    cpuPredict: 0.8,
    cpuReact: 0.14,
    cpuError: 8,
    cpuInc: 1.05,
    cpuAdd: 6,
    cpuMaxBall: 366,
    ballSpeed: 208,
    maxBallSpeed: 368,
    playerInc: 1.048,
    playerAdd: 6,
    pulseBoost: 26,
    smash: true,
    smashChance: 0.3,
    smashCooldown: 1.7,
    smashSpeedBonus: 44,
    gates: [
      { x: 94, half: 8, speed: 46, lanes: GATE_LANES },
      { x: 160, half: 7, speed: 54, lanes: GATE_LANES },
      { x: 226, half: 8, speed: 48, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 138, y: 72, r: 8 },
      { x: 184, y: 186, r: 8 },
    ],
    drones: [{ x: 246, y: 84, w: 8, h: 24, speed: 54 }],
    sweeps: [{ x: 116, y: 150, w: 52, h: 6, speed: 42, axis: "y", min: 70, max: 196 }],
    vortices: [{ x: 160, y: 128, r: 34, strength: 105 }],
    pickupDelay: 2.5,
    pickupInterval: 6.8,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    phases: [
      {
        at: 5,
        toast: "ECHO PHASE 2 - REFRACTION!",
        cpuSpeedMul: 1.13,
        gateSpeedMul: 1.26,
        smashChanceMul: 1.45,
        spawnDrone: { x: 66, y: 104, w: 8, h: 24, speed: 60 },
      },
    ],
    palette: {
      bg: "#0a0820",
      bgBand: "#161238",
      star: "#5550a0",
      grid: "#1a1646",
      wall: "#4a3a9a",
      wallEdge: "#b48cff",
      mark: "#241b5c",
      markBright: "#5b45b8",
      gate: "#9be7ff",
      gateDark: "#2b5b88",
      gateCap: "#eefaff",
      player: "#6fffe8",
      playerDark: "#168a80",
      playerLight: "#e8fffd",
      cpu: "#ff9de2",
      cpuDark: "#8e2b70",
      cpuLight: "#ffe0f6",
      ball: "#ffd37a",
      ballDark: "#a06b15",
      ballCore: "#fff3c8",
      ballWhite: "#ffffff",
      bumper: "#b388ff",
      bumperDark: "#3b2a72",
      drone: "#ff7ad9",
      droneDark: "#6e1c5a",
      accent: "#c9b8ff",
      hudBg: "#05041a",
      hudLine: "#251c5e",
    },
  },
  {
    world: 3,
    stage: 3,
    worldName: "GLASS MERIDIAN",
    stageName: "GLASS CROWN",
    name: "GLASS CROWN",
    short: "GLASS",
    cpuName: "ORACLE",
    cpuShort: "ORACLE",
    introStory: "Champion ORACLE guards the Glass Crown and the signal.",
    clearStory: "ORACLE yields the Glass Crown. The signal points to the Vault.",
    target: 9,
    clearBonus: 6500,
    cpuSpeed: 180,
    cpuAngle: 0.92,
    cpuPredict: 1,
    cpuReact: 0.09,
    cpuError: 4.8,
    cpuInc: 1.055,
    cpuAdd: 7,
    cpuMaxBall: 390,
    ballSpeed: 220,
    maxBallSpeed: 388,
    playerInc: 1.05,
    playerAdd: 7,
    pulseBoost: 28,
    smash: true,
    smashChance: 0.4,
    smashCooldown: 1.4,
    smashSpeedBonus: 56,
    gates: [
      { x: 88, half: 8, speed: 54, lanes: GATE_LANES },
      { x: 160, half: 9, speed: 62, lanes: GATE_LANES },
      { x: 232, half: 8, speed: 56, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 130, y: 64, r: 8 },
      { x: 190, y: 194, r: 8 },
      { x: 160, y: 128, r: 7 },
    ],
    drones: [
      { x: 252, y: 72, w: 8, h: 24, speed: 58 },
      { x: 68, y: 168, w: 8, h: 24, speed: 62 },
    ],
    sweeps: [
      { x: 116, y: 96, w: 58, h: 6, speed: 48, axis: "y", min: 64, max: 196 },
      { x: 204, y: 162, w: 58, h: 6, speed: 52, axis: "y", min: 64, max: 196 },
    ],
    vortices: [{ x: 160, y: 128, r: 36, strength: 110 }],
    pickupDelay: 2.4,
    pickupInterval: 6,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    phases: [
      {
        at: 4,
        toast: "ORACLE SHIELD I",
        cpuSpeedMul: 1.08,
        gateSpeedMul: 1.2,
        smashChanceMul: 1.15,
        spawnDrone: { x: 196, y: 100, w: 8, h: 24, speed: 64 },
      },
      {
        at: 7,
        toast: "ORACLE OVERDRIVE!",
        cpuSpeedMul: 1.12,
        gateSpeedMul: 1.3,
        smashChanceMul: 1.35,
      },
    ],
    palette: {
      bg: "#0d0822",
      bgBand: "#1e1145",
      star: "#7e63c8",
      grid: "#241652",
      wall: "#6a3cc0",
      wallEdge: "#ffd166",
      mark: "#321d68",
      markBright: "#7b5be0",
      gate: "#ffd166",
      gateDark: "#8a5a10",
      gateCap: "#fff4c9",
      player: "#62fff0",
      playerDark: "#158a80",
      playerLight: "#e8fffd",
      cpu: "#ff5fb0",
      cpuDark: "#8a1650",
      cpuLight: "#ffd0e8",
      ball: "#ffe066",
      ballDark: "#a06b12",
      ballCore: "#fff7c2",
      ballWhite: "#ffffff",
      bumper: "#9be7ff",
      bumperDark: "#2b5b88",
      drone: "#ff6f91",
      droneDark: "#6e1c34",
      accent: "#ffd166",
      hudBg: "#080416",
      hudLine: "#3a2268",
    },
  },
  {
    world: 4,
    stage: 1,
    worldName: "OBSIDIAN VAULT",
    stageName: "VAULT BREACH",
    name: "VAULT BREACH",
    short: "BREACH",
    cpuName: "RIFT",
    cpuShort: "RIFT",
    introStory: "The Vault's outer gauntlet wakes. RIFT guards the breach.",
    clearStory: "RIFT's gate falls. The Obsidian Vault lies open.",
    target: 8,
    clearBonus: 7500,
    cpuSpeed: 164,
    cpuAngle: 0.89,
    cpuPredict: 0.6,
    cpuReact: 0.16,
    cpuError: 10,
    cpuInc: 1.04,
    cpuAdd: 5,
    cpuMaxBall: 360,
    ballSpeed: 204,
    maxBallSpeed: 360,
    playerInc: 1.046,
    playerAdd: 6,
    pulseBoost: 26,
    smash: false,
    gates: [
      { x: 112, half: 7, speed: 46, lanes: GATE_LANES },
      { x: 208, half: 8, speed: 52, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 150, y: 76, r: 8 },
      { x: 176, y: 184, r: 8 },
    ],
    drones: [{ x: 244, y: 130, w: 8, h: 24, speed: 56 }],
    sweeps: [{ x: 150, y: 130, w: 50, h: 6, speed: 44, axis: "y", min: 68, max: 194 }],
    vortices: [{ x: 108, y: 128, r: 30, strength: 100 }],
    pickupDelay: 2.3,
    pickupInterval: 7,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    palette: {
      bg: "#120a0a",
      bgBand: "#241312",
      star: "#6a3a34",
      grid: "#2a1514",
      wall: "#6b2e22",
      wallEdge: "#ff8a4c",
      mark: "#3a1c18",
      markBright: "#7a3a2a",
      gate: "#ff7b54",
      gateDark: "#7a2c1a",
      gateCap: "#ffe0d0",
      player: "#5ffbe0",
      playerDark: "#168a7c",
      playerLight: "#eafffb",
      cpu: "#ff6b6b",
      cpuDark: "#8e1f2a",
      cpuLight: "#ffd0d0",
      ball: "#ffb703",
      ballDark: "#8a5a00",
      ballCore: "#ffe6a0",
      ballWhite: "#ffffff",
      bumper: "#ffb703",
      bumperDark: "#7a4a00",
      drone: "#ff5d3d",
      droneDark: "#6e1c14",
      accent: "#ffb37a",
      hudBg: "#0b0505",
      hudLine: "#3f1d18",
    },
  },
  {
    world: 4,
    stage: 2,
    worldName: "OBSIDIAN VAULT",
    stageName: "MIRROR REMATCH",
    name: "MIRROR REMATCH",
    short: "DUO",
    cpuName: "VESPER + ECHO",
    cpuShort: "V+E",
    introStory: "Rivals VESPER and ECHO return as one mirror guard.",
    clearStory: "The rival pair yields. Only the throne remains.",
    target: 9,
    clearBonus: 9000,
    cpuSpeed: 176,
    cpuAngle: 0.91,
    cpuPredict: 0.82,
    cpuReact: 0.12,
    cpuError: 7,
    cpuInc: 1.05,
    cpuAdd: 6,
    cpuMaxBall: 374,
    ballSpeed: 212,
    maxBallSpeed: 376,
    playerInc: 1.048,
    playerAdd: 6,
    pulseBoost: 27,
    smash: true,
    smashChance: 0.32,
    smashCooldown: 1.5,
    smashSpeedBonus: 48,
    gates: [
      { x: 92, half: 8, speed: 48, lanes: GATE_LANES },
      { x: 160, half: 8, speed: 56, lanes: GATE_LANES },
      { x: 228, half: 8, speed: 50, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 132, y: 68, r: 8 },
      { x: 188, y: 190, r: 8 },
    ],
    drones: [
      { x: 250, y: 78, w: 8, h: 24, speed: 58 },
      { x: 66, y: 162, w: 8, h: 24, speed: 60 },
    ],
    sweeps: [
      { x: 116, y: 112, w: 54, h: 6, speed: 46, axis: "y", min: 64, max: 198 },
      { x: 204, y: 146, w: 54, h: 6, speed: 50, axis: "y", min: 64, max: 198 },
    ],
    vortices: [{ x: 160, y: 128, r: 34, strength: 108 }],
    pickupDelay: 2.4,
    pickupInterval: 6.5,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    phases: [
      {
        at: 5,
        toast: "RIVAL PAIR - MIRROR SYNC!",
        cpuSpeedMul: 1.12,
        gateSpeedMul: 1.25,
        smashChanceMul: 1.4,
        spawnDrone: { x: 194, y: 102, w: 8, h: 24, speed: 64 },
      },
    ],
    palette: {
      bg: "#0d0818",
      bgBand: "#1c1030",
      star: "#5f3f8a",
      grid: "#21133a",
      wall: "#5b2a92",
      wallEdge: "#e07dff",
      mark: "#2e1850",
      markBright: "#6b3bb5",
      gate: "#e07dff",
      gateDark: "#6b2b8a",
      gateCap: "#f8e4ff",
      player: "#64ffe0",
      playerDark: "#178a7c",
      playerLight: "#e8fffb",
      cpu: "#ff5fa2",
      cpuDark: "#8e1f58",
      cpuLight: "#ffd0e4",
      ball: "#7cf7ff",
      ballDark: "#1b7a8a",
      ballCore: "#d9ffff",
      ballWhite: "#ffffff",
      bumper: "#ffb347",
      bumperDark: "#7a4a10",
      drone: "#ff6b6b",
      droneDark: "#6e1c1c",
      accent: "#f0a6ff",
      hudBg: "#070312",
      hudLine: "#35174f",
    },
  },
  {
    world: 4,
    stage: 3,
    worldName: "OBSIDIAN VAULT",
    stageName: "OBSIDIAN THRONE",
    name: "OBSIDIAN THRONE",
    short: "THRONE",
    cpuName: "VANTA",
    cpuShort: "VANTA",
    introStory: "Warden VANTA guards the final throne and the Vault signal.",
    clearStory: "VANTA yields the Obsidian Crown. All four courts unite.",
    target: 10,
    clearBonus: 12000,
    cpuSpeed: 186,
    cpuAngle: 0.93,
    cpuPredict: 1,
    cpuReact: 0.085,
    cpuError: 4.2,
    cpuInc: 1.056,
    cpuAdd: 7,
    cpuMaxBall: 396,
    ballSpeed: 224,
    maxBallSpeed: 394,
    playerInc: 1.052,
    playerAdd: 7,
    pulseBoost: 29,
    smash: true,
    smashChance: 0.42,
    smashCooldown: 1.3,
    smashSpeedBonus: 58,
    gates: [
      { x: 84, half: 8, speed: 56, lanes: GATE_LANES },
      { x: 160, half: 9, speed: 64, lanes: GATE_LANES },
      { x: 236, half: 8, speed: 58, lanes: GATE_LANES },
    ],
    bumpers: [
      { x: 126, y: 62, r: 8 },
      { x: 194, y: 196, r: 8 },
      { x: 160, y: 128, r: 7 },
    ],
    drones: [
      { x: 254, y: 68, w: 8, h: 24, speed: 60 },
      { x: 66, y: 172, w: 8, h: 24, speed: 64 },
    ],
    sweeps: [
      { x: 112, y: 92, w: 58, h: 6, speed: 52, axis: "y", min: 62, max: 200 },
      { x: 208, y: 164, w: 58, h: 6, speed: 56, axis: "y", min: 62, max: 200 },
    ],
    vortices: [
      { x: 160, y: 128, r: 38, strength: 116 },
      { x: 96, y: 200, r: 24, strength: 80 },
    ],
    pickupDelay: 2.3,
    pickupInterval: 5.8,
    pickupMax: 2,
    pickupPool: ["WIDE", "TWIN", "STASIS", "SHIELD", "SURGE", "CORE", "PRISM"],
    phases: [
      {
        at: 3,
        toast: "VANTA - VAULT SHELL I",
        cpuSpeedMul: 1.08,
        gateSpeedMul: 1.2,
        smashChanceMul: 1.15,
        spawnDrone: { x: 196, y: 100, w: 8, h: 24, speed: 64 },
      },
      {
        at: 6,
        toast: "VANTA - VAULT SHELL II",
        cpuSpeedMul: 1.1,
        gateSpeedMul: 1.28,
        smashChanceMul: 1.3,
        spawnDrone: { x: 70, y: 88, w: 8, h: 24, speed: 66 },
      },
      {
        at: 8,
        toast: "VANTA - OBSIDIAN OVERDRIVE!",
        cpuSpeedMul: 1.14,
        gateSpeedMul: 1.34,
        smashChanceMul: 1.4,
      },
    ],
    palette: {
      bg: "#0c0406",
      bgBand: "#1e0a0e",
      star: "#6b2d3a",
      grid: "#26101a",
      wall: "#7a2418",
      wallEdge: "#ff5d3d",
      mark: "#3c1620",
      markBright: "#7d2e2e",
      gate: "#ffb703",
      gateDark: "#8a4b00",
      gateCap: "#fff3c4",
      player: "#7df9ff",
      playerDark: "#127e8f",
      playerLight: "#e8ffff",
      cpu: "#ff3d6e",
      cpuDark: "#8f1236",
      cpuLight: "#ffd0dc",
      ball: "#fff0b0",
      ballDark: "#a86a0c",
      ballCore: "#fff8d8",
      ballWhite: "#ffffff",
      bumper: "#ff7b00",
      bumperDark: "#7a3500",
      drone: "#ff4d6d",
      droneDark: "#73142b",
      accent: "#ffcf5c",
      hudBg: "#10050a",
      hudLine: "#431b25",
    },
  },
];

// 5x7 pixel font used for the title logo and big banners.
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
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "00110", "00110"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};

function r(ctx, x, y, w, h, color) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(
    Math.round(x),
    Math.round(y),
    Math.max(1, Math.round(w)),
    Math.max(1, Math.round(h))
  );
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

function makeEnemyScale(t) {
  const hpDelta = Math.max(0, t.enemyHpMul - 1);
  const speedCap = t.cpuSpeedCapMul || 1.75;
  const errorFloor = t.cpuErrorFloorMul || 0.3;
  const reactFloor = t.cpuReactFloorMul || 0.35;
  return {
    cpuSpeed: Math.min(speedCap, 1 + 0.12 * hpDelta),
    cpuError: Math.max(errorFloor, 1 / (1 + 0.18 * hpDelta)),
    cpuReact: Math.max(reactFloor, 1 / (1 + 0.12 * hpDelta)),
    cpuPredict: Math.min(0.8, 0.06 * hpDelta),
    serveSpeed: Math.min(1.25, 1 + 0.06 * hpDelta),
    barrierSpeed: Math.min(t.barrierSpeedCapMul || 1.8, 1 + 0.12 * hpDelta),
    barrierSize: Math.min(t.barrierSizeCapMul || 1.3, 1 + 0.06 * hpDelta),
    smashChance: Math.min(1.5, 1 + 0.08 * hpDelta),
  };
}

function foldY(raw, minY, maxY) {
  const span = maxY - minY;
  if (span <= 0) return minY;
  let m = (raw - minY) % (2 * span);
  if (m < 0) m += 2 * span;
  if (m > span) m = 2 * span - m;
  return minY + m;
}

function openYForGate(g, preferredY, pad = BALL_R + 4) {
  const minY = TOP + BALL_R + 2;
  const maxY = BOTTOM - BALL_R - 2;
  let y = clamp(preferredY, minY, maxY);
  const clear = g.half + BALL_R + pad;
  if (Math.abs(y - g.y) < clear) {
    const up = clamp(g.y - clear, minY, maxY);
    const down = clamp(g.y + clear, minY, maxY);
    const minClear = g.half + BALL_R + 1;
    const upOk = Math.abs(up - g.y) >= minClear;
    const downOk = Math.abs(down - g.y) >= minClear;
    if (upOk && downOk) y = Math.abs(y - up) <= Math.abs(y - down) ? up : down;
    else if (upOk) y = up;
    else if (downOk) y = down;
  }
  return clamp(y, minY, maxY);
}

function drawGlyphRow(ctx, chars, startX, y, s, colorForRow) {
  let gx = startX;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const glyph = GLYPHS[ch] || GLYPHS[" "];
    for (let row = 0; row < 7; row += 1) {
      const line = glyph[row];
      const color = colorForRow(row);
      for (let col = 0; col < 5; col += 1) {
        if (line[col] === "1") {
          r(ctx, gx + col * s, y + row * s, s, s, color);
        }
      }
    }
    gx += 6 * s;
  }
}

function pixelText(ctx, str, x, y, scale, colors, shadow = null, align = "center") {
  const s = Math.max(1, Math.round(scale));
  const chars = String(str).toUpperCase().split("");
  const total = chars.length * 6 * s - s;
  const startX =
    align === "center" ? Math.round(x - total / 2) : align === "right" ? Math.round(x - total) : Math.round(x);
  if (shadow) {
    const off = Math.max(1, Math.floor(s / 2));
    drawGlyphRow(ctx, chars, startX + off, y + off, s, () => shadow);
  }
  drawGlyphRow(ctx, chars, startX, y, s, (row) => {
    if (Array.isArray(colors)) return colors[Math.min(row, colors.length - 1)];
    return colors;
  });
}

function readAxisY(input) {
  if (!input) return 0;
  if (typeof input.axisY === "function") return input.axisY();
  return 0;
}

function hitBit(input, bit) {
  if (!input) return false;
  if (typeof input.hit === "function") return Boolean(input.hit(bit));
  return false;
}

function downBit(input, bit) {
  if (!input) return false;
  if (typeof input.down === "function") return Boolean(input.down(bit));
  if (typeof input.held === "number") return (input.held & bit) !== 0;
  return false;
}

function validSecondPlayerInput(input) {
  const p2 = input && typeof input === "object" ? input.p2 : null;
  if (!p2 || typeof p2 !== "object" || Array.isArray(p2)) return null;
  const hasFn =
    typeof p2.axisY === "function" ||
    typeof p2.hit === "function" ||
    typeof p2.down === "function";
  const hasHeld = typeof p2.held === "number" && Number.isFinite(p2.held);
  return hasFn || hasHeld ? p2 : null;
}

function clampInt(v, lo, hi) {
  const n = Number.isFinite(v) ? Math.floor(v) : lo;
  return Math.max(lo, Math.min(hi, n));
}

function parseCheckpointCycle(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 99) {
    return 1;
  }
  return normalizeCycle(value, 1);
}

function normalizeCheckpoint(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.v !== 1) return null;
  if (typeof raw.level !== "number" || !Number.isInteger(raw.level)) return null;
  if (raw.level < 1 || raw.level > LEVELS.length) return null;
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
  if (typeof lives !== "number" || !Number.isInteger(lives) || lives < 1 || lives > 3) {
    return null;
  }
  const c = raw.circuit && typeof raw.circuit === "object" && !Array.isArray(raw.circuit) ? raw.circuit : {};
  const stat = (v, max = 1e9) => {
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0) return 0;
    return Math.min(max, Math.floor(v));
  };
  return {
    v: 1,
    world,
    stage,
    level,
    cycle: parseCheckpointCycle(raw.cycle),
    seed,
    score: Math.min(1e9, Math.floor(raw.score)),
    lives,
    circuit: {
      stagesCleared: stat(c.stagesCleared, LEVELS.length),
      returns: stat(c.returns),
      bonusPoints: stat(c.bonusPoints),
      pickupsCollected: stat(c.pickupsCollected),
      crown: Boolean(c.crown),
    },
  };
}

function cloneCheckpoint(cp) {
  if (!cp) return null;
  return {
    v: 1,
    world: cp.world,
    stage: cp.stage,
    level: cp.level,
    cycle: parseCheckpointCycle(cp.cycle),
    seed: cp.seed,
    score: cp.score,
    lives: cp.lives,
    circuit: {
      stagesCleared: cp.circuit.stagesCleared,
      returns: cp.circuit.returns,
      bonusPoints: cp.circuit.bonusPoints,
      pickupsCollected: cp.circuit.pickupsCollected,
      crown: Boolean(cp.circuit.crown),
    },
  };
}

function stageSeed(runSeedValue, stageLevel) {
  return `${runSeedValue}|${stageLevel}`;
}

function mixedStageSeed(runSeedValue, stageLevel, stageCycle) {
  return mixCycleSeed(stageSeed(runSeedValue, stageLevel), stageCycle);
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let rng = createRng(seed);
  let runSeed = seed;
  let cycle = 1;
  let progressSnapshot = normalizeProgress(progress);
  let tuning = cycleTuning(1, PULSE_CYCLE_OVERRIDES);
  let enemyScale = makeEnemyScale(tuning);
  let postWinCheckpoint = null;

  function refreshTuning() {
    tuning = cycleTuning(cycle, PULSE_CYCLE_OVERRIDES);
    enemyScale = makeEnemyScale(tuning);
  }

  let state = "title";
  // title | intro | play | point | clear | defeat | complete
  let phase = "title";
  let score = 0;
  let lives = 3;
  let level = 1;
  const levels = LEVELS_COUNT;
  let runTime = 0;
  let message = "";
  let playerScore = 0;
  let cpuScore = 0;
  let returns = 0;
  let bonusPoints = 0;
  let pickupsCollected = 0;
  let stagesCleared = 0;
  let runReturns = 0;
  let crownEarned = false;
  let hasRun = false;
  let pendingCheckpoint = null;
  let stageSnapshot = null;
  let titleChoice = "new";
  let titleTierKey = "easy";
  let twoPlayer = false;
  let p2Frame = null;

  let charge = 0;
  let chargeFlash = 0;
  let p2Charge = 0;
  let p2ChargeFlash = 0;
  let phaseIndex = 0;
  let cpuSpeedMul = 1;
  let gateSpeedMul = 1;
  let smashChanceMul = 1;
  let safeServe = false;
  let firstPickupPending = false;
  let clearKind = "stage";

  let animTime = 0;
  let playerY = H / 2;
  let cpuY = H / 2;
  let cpuAimY = H / 2;
  let p2Y = H / 2;
  let pulseTimer = 0;
  let pulseCooldown = 0;
  let p2PulseTimer = 0;
  let p2PulseCooldown = 0;
  let p2GateCooldown = 0;
  let p2FocusCooldown = 0;
  let gateCooldown = 0;
  let cpuSmashTimer = 0;
  let cpuSmashCooldown = 0;
  let smashShotTimer = 0;

  let wideTimer = 0;
  let twinTimer = 0;
  let twinY = H / 2;
  let slowTimer = 0;
  let surgeTimer = 0;
  let shieldTimer = 0;
  let shieldCharges = 0;
  let shieldFlash = 0;

  let gates = [];
  let bumpers = [];
  let drones = [];
  let sweeps = [];
  let vortices = [];
  let focusTimer = 0;
  let focusCooldown = 0;
  let pickups = [];
  let pickupSpawnTimer = 0;

  let serveTimer = 0;
  let serveDir = 1;
  const ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, speed: 180 };

  let introTimer = 0;
  let introTotal = 0;
  let clearTimer = 0;
  let clearTotal = 0;

  // Point / duel-lost beat.
  let pointTimer = 0;
  let pointTotal = 0;
  let pointScorer = "player";
  let pointAfter = "serve"; // serve | retry
  let pointTitle = "";
  let pointLine1 = "";
  let pointLine2 = "";
  let pointColor = "#3df2c8";

  // Final match defeat beat (state stays "playing" until it finishes).
  let defeatTimer = 0;
  let defeatTotal = 0;
  let defeatTitle = "";
  let defeatLine1 = "";
  let defeatLine2 = "";
  let defeatColor = "#ff6b8a";
  let defeatMessage = "";

  // Campaign complete beat (state stays "playing" until it finishes).
  let completeTimer = 0;
  let completeTotal = 0;
  let completeCrownAward = 0;

  // Shared deterministic burst / shake effect at the goal.
  let impactTimer = 0;
  let impactTotal = IMPACT_TIME;
  let impactX = W / 2;
  let impactY = H / 2;
  let impactColor = "#ffd166";

  let bannerKicker = "";
  let bannerTitle = "";
  let bannerSub = "";
  let bannerSub2 = "";
  let bannerPrompt = "";
  let bannerColor = "#3df2c8";

  let toastText = "";
  let toastTimer = 0;
  let toastColor = "#ffe66d";

  function currentConfig() {
    return LEVELS[clamp(level, 1, levels) - 1] || LEVELS[0];
  }

  function writeStageSnapshot() {
    const cf = currentConfig();
    stageSnapshot = {
      v: 1,
      world: cf.world,
      stage: cf.stage,
      level,
      cycle,
      seed: runSeed,
      score: Math.floor(score),
      lives,
      circuit: {
        stagesCleared,
        returns: runReturns,
        bonusPoints,
        pickupsCollected,
        crown: crownEarned,
      },
    };
  }

  function writeNextCycleCheckpoint() {
    postWinCheckpoint = {
      v: 1,
      world: 1,
      stage: 1,
      level: 1,
      cycle: nextCycle(cycle),
      seed: runSeed,
      score: 0,
      lives: 3,
      circuit: {
        stagesCleared: 0,
        returns: 0,
        bonusPoints: 0,
        pickupsCollected: 0,
        crown: false,
      },
    };
  }

  function showToast(text, color, dur = 1.3) {
    toastText = text;
    toastColor = color || "#ffe66d";
    toastTimer = dur;
  }

  function triggerImpact(x, y, color) {
    impactX = clamp(x, 4, W - 4);
    impactY = clamp(y, TOP + 8, BOTTOM - 8);
    impactColor = color || "#ffd166";
    impactTotal = IMPACT_TIME;
    impactTimer = IMPACT_TIME;
  }

  function playerPaddleHeight() {
    if (pulseTimer > 0) return wideTimer > 0 ? PULSE_H + 8 : PULSE_H;
    return wideTimer > 0 ? WIDE_H : PADDLE_H;
  }

  function p2PaddleHeight() {
    return p2PulseTimer > 0 ? PULSE_H : PADDLE_H;
  }

  function shiftGate(target) {
    let nearest = 0;
    let bestY = Infinity;
    for (let i = 0; i < target.lanes.length; i += 1) {
      const d = Math.abs(target.lanes[i] - target.y);
      if (d < bestY) {
        bestY = d;
        nearest = i;
      }
    }
    target.y = target.lanes[(nearest + 1) % target.lanes.length];
    target.dir = -target.dir;
  }

  function predictBallY(targetX) {
    if (ball.vx >= 0) return ball.y;
    const minY = TOP + BALL_R;
    const maxY = BOTTOM - BALL_R;
    const t = (targetX - ball.x) / ball.vx;
    if (t <= 0) return ball.y;
    // If a small floating barrier intercepts the incoming path, the ball will
    // rebound toward the player instead of reaching the CPU paddle.
    for (const g of gates) {
      const gx = g.x + GATE_W * 0.5;
      if (gx < ball.x && gx > targetX) {
        const tg = (gx - ball.x) / ball.vx;
        if (tg > 0 && tg < t) {
          const gy = foldY(ball.y + ball.vy * tg, minY, maxY);
          if (Math.abs(gy - g.y) < g.half + BALL_R + 1) return ball.y;
        }
      }
    }
    return foldY(ball.y + ball.vy * t, minY, maxY);
  }

  function findChargeAimY() {
    if (gates.length === 0) return null;
    let first = gates[0];
    for (const g of gates) {
      if (g.x > first.x) first = g;
    }
    const margin = 3 + Math.min(8, 2 * tuning.bonusMul);
    const startX = PLAYER_X - BALL_R;
    const minY = TOP + BALL_R + 4;
    const maxY = BOTTOM - BALL_R - 4;
    const clear = first.half + BALL_R + margin;
    const candidates = [
      clamp(first.y - clear, minY, maxY),
      clamp(first.y + clear, minY, maxY),
      openYForGate(first, ball.y, 4),
    ];
    let best = null;
    let bestHits = Infinity;
    let bestDist = Infinity;
    const denom = Math.max(1, startX - first.x);
    for (const aimY of candidates) {
      const slope = (aimY - ball.y) / denom;
      let hits = 0;
      for (const g of gates) {
        const gx = g.x + GATE_W * 0.5;
        if (gx >= startX) continue;
        const yAt = ball.y + slope * (startX - gx);
        if (yAt < TOP + BALL_R || yAt > BOTTOM - BALL_R) {
          hits += 2;
          continue;
        }
        if (Math.abs(yAt - g.y) < g.half + BALL_R + 1) hits += 1;
      }
      const dist = Math.abs(aimY - ball.y);
      if (hits < bestHits || (hits === bestHits && dist < bestDist)) {
        bestHits = hits;
        bestDist = dist;
        best = aimY;
      }
    }
    return best;
  }

  function findChargeAimYLeft() {
    if (gates.length === 0) return null;
    let target = gates[0];
    for (const g of gates) {
      if (g.x < target.x) target = g;
    }
    const margin = 3 + Math.min(8, 2 * tuning.bonusMul);
    const startX = CPU_X + PADDLE_W + BALL_R;
    const minY = TOP + BALL_R + 4;
    const maxY = BOTTOM - BALL_R - 4;
    const clear = target.half + BALL_R + margin;
    const candidates = [
      clamp(target.y - clear, minY, maxY),
      clamp(target.y + clear, minY, maxY),
      openYForGate(target, ball.y, 4),
    ];
    let best = null;
    let bestHits = Infinity;
    let bestDist = Infinity;
    const denom = Math.max(1, target.x - startX);
    for (const aimY of candidates) {
      const slope = (aimY - ball.y) / denom;
      let hits = 0;
      for (const g of gates) {
        const gx = g.x + GATE_W * 0.5;
        if (gx <= startX) continue;
        const yAt = ball.y + slope * (gx - startX);
        if (yAt < TOP + BALL_R || yAt > BOTTOM - BALL_R) {
          hits += 2;
          continue;
        }
        if (Math.abs(yAt - g.y) < g.half + BALL_R + 1) hits += 1;
      }
      const dist = Math.abs(aimY - ball.y);
      if (hits < bestHits || (hits === bestHits && dist < bestDist)) {
        bestHits = hits;
        bestDist = dist;
        best = aimY;
      }
    }
    return best;
  }

  function prepareServe(side) {
    const cf = currentConfig();
    serveDir = side;
    serveTimer = 0.85;
    ball.speed = (safeServe ? cf.ballSpeed * 0.72 : cf.ballSpeed) * enemyScale.serveSpeed;
    ball.vx = 0;
    ball.vy = 0;
    const edgeGate = side > 0 ? gates[gates.length - 1] : gates[0];
    const sign = rng.next() < 0.5 ? -1 : 1;
    let serveY = H / 2 + sign * (38 + rng.next() * 36);
    if (edgeGate) {
      ball.x = side > 0 ? edgeGate.x + GATE_W + BALL_R + 3 : edgeGate.x - BALL_R - 3;
      serveY = openYForGate(edgeGate, serveY, 3);
    } else {
      ball.x = W / 2;
    }
    ball.y = clamp(serveY, TOP + BALL_R + 2, BOTTOM - BALL_R - 2);
  }

  function launchServe() {
    const angle = (rng.next() * 2 - 1) * 0.32;
    ball.vx = Math.cos(angle) * ball.speed * serveDir;
    ball.vy = Math.sin(angle) * ball.speed;
    safeServe = false;
  }

  function startLevel(nextLevel, opts = {}) {
    const cf = LEVELS[nextLevel - 1] || LEVELS[0];
    level = clamp(nextLevel, 1, levels);
    refreshTuning();
    postWinCheckpoint = null;
    rng = createRng(mixedStageSeed(runSeed, level, cycle));
    phase = "intro";
    introTotal = opts.retry ? 1.6 : 1.15;
    introTimer = introTotal;
    clearTimer = 0;
    clearTotal = 0;
    clearKind = "stage";
    pointTimer = 0;
    pointTotal = 0;
    pointAfter = "serve";
    defeatTimer = 0;
    defeatTotal = 0;
    completeTimer = 0;
    completeTotal = 0;
    completeCrownAward = 0;
    impactTimer = 0;
    impactTotal = IMPACT_TIME;
    playerScore = 0;
    cpuScore = 0;
    returns = 0;
    playerY = H / 2;
    cpuY = H / 2;
    cpuAimY = H / 2;
    p2Y = H / 2;
    twinY = H / 2;
    pulseTimer = 0;
    pulseCooldown = 0;
    p2PulseTimer = 0;
    p2PulseCooldown = 0;
    p2GateCooldown = 0;
    p2FocusCooldown = 0;
    p2Charge = 0;
    p2ChargeFlash = 0;
    gateCooldown = 0;
    cpuSmashTimer = 0;
    cpuSmashCooldown = 0;
    smashShotTimer = 0;
    wideTimer = 0;
    twinTimer = 0;
    slowTimer = 0;
    surgeTimer = 0;
    shieldTimer = 0;
    shieldCharges = 0;
    shieldFlash = 0;
    focusTimer = 0;
    focusCooldown = 0;
    charge = 0;
    chargeFlash = 0;
    phaseIndex = 0;
    cpuSpeedMul = 1;
    gateSpeedMul = 1;
    smashChanceMul = 1;
    safeServe = Boolean(cf.tutorial || cf.focusTutorial);
    firstPickupPending = Boolean(cf.firstPickup);
    serveTimer = 0;
    serveDir = 1;
    ball.x = W / 2;
    ball.y = H / 2;
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = cf.ballSpeed;

    const barrierSize = enemyScale.barrierSize;
    const barrierSpeed = enemyScale.barrierSpeed;
    gates = cf.gates.map((g) => {
      const laneIndex = rng.int(0, g.lanes.length - 1);
      return {
        x: g.x,
        y: g.lanes[laneIndex],
        dir: rng.chance(0.5) ? 1 : -1,
        speed: g.speed * barrierSpeed,
        half: clamp(g.half * barrierSize, 4, 13),
        lanes: g.lanes.slice(),
      };
    });
    // Modest Cycle barrier-count scaling: add small floating blockers based on
    // pressureMul (cycle 1 = 0 extras, cycle 2 = +1, cycle 3 = +2, capped).
    const extraCap = tuning.extraBarrierCap || 3;
    let extras = Math.max(
      0,
      Math.min(extraCap, Math.round((tuning.pressureMul - 1) / 0.25))
    );
    for (const ex of EXTRA_GATE_XS) {
      if (extras <= 0) break;
      if (gates.some((g) => Math.abs(g.x - ex) < 22)) continue;
      const laneIndex = rng.int(0, GATE_LANES.length - 1);
      gates.push({
        x: ex,
        y: GATE_LANES[laneIndex],
        dir: rng.chance(0.5) ? 1 : -1,
        speed: 42 * barrierSpeed,
        half: clamp(7 * barrierSize, 4, 12),
        lanes: GATE_LANES.slice(),
        extra: true,
      });
      extras -= 1;
    }
    gates.sort((a, b) => a.x - b.x);
    bumpers = cf.bumpers.map((b) => ({ x: b.x, y: b.y, r: b.r, flash: 0, cool: 0 }));
    drones = cf.drones.map((d) => ({
      x: d.x,
      y: d.y,
      w: d.w,
      h: d.h,
      speed: d.speed,
      dir: rng.chance(0.5) ? 1 : -1,
      flash: 0,
      cool: 0,
    }));
    sweeps = (cf.sweeps || []).map((s) => {
      const axis = s.axis === "x" ? "x" : "y";
      const w = s.w || 48;
      const h = s.h || 6;
      const min = s.min !== undefined ? s.min : axis === "y" ? TOP + h / 2 + 4 : 64;
      const max =
        s.max !== undefined ? s.max : axis === "y" ? BOTTOM - h / 2 - 4 : W - 64 - w / 2;
      const x = axis === "y" ? s.x : clamp(s.x, min, max);
      const y = axis === "y" ? clamp(s.y, min, max) : s.y;
      return {
        x,
        y,
        w,
        h,
        axis,
        speed: s.speed * barrierSpeed,
        min,
        max,
        dir: rng.chance(0.5) ? 1 : -1,
        flash: 0,
        cool: 0,
      };
    });
    vortices = (cf.vortices || []).map((v) => ({
      x: v.x,
      y: v.y,
      r: v.r || 32,
      strength: v.strength || 100,
      dir: rng.chance(0.5) ? 1 : -1,
    }));
    pickups = [];
    pickupSpawnTimer = cf.pickupDelay + rng.next() * 0.8;
    toastText = "";
    toastTimer = 0;

    bannerColor = cf.palette.accent;
    bannerPrompt = "GET READY - A SKIPS";
    const cycleTag = cycle > 1 ? `CYCLE ${cycle} - ` : "";
    if (opts.retry) {
      bannerKicker = `${cycleTag}CORE LOST`;
      bannerTitle = cf.name;
      bannerSub = `RETRYING - ${lives} ${lives === 1 ? "CORE" : "CORES"} LEFT`;
      bannerSub2 = cf.introStory;
    } else if (opts.resume) {
      bannerKicker = cycle > 1
        ? `CYCLE ${cycle} - W${cf.world}-${cf.stage} (${cf.worldName})`
        : `WORLD ${cf.world} - STAGE ${cf.stage}`;
      bannerTitle = cf.name;
      bannerSub = twoPlayer ? `P1 RIGHT / P2 LEFT - ${cf.name}` : cf.introStory;
      bannerSub2 = twoPlayer ? `2P VERSUS - FIRST TO ${cf.target}` : `RESUME - FIRST TO ${cf.target}`;
    } else {
      bannerKicker = cycle > 1
        ? `CYCLE ${cycle} - W${cf.world}-${cf.stage} (${cf.worldName})`
        : `WORLD ${cf.world} - STAGE ${cf.stage}  (${cf.worldName})`;
      bannerTitle = cf.name;
      bannerSub = twoPlayer ? `P1 RIGHT / P2 LEFT - ${cf.name}` : cf.introStory;
      bannerSub2 = twoPlayer
        ? `2P VERSUS - FIRST TO ${cf.target}`
        : cf.focusTutorial
          ? "B GATE  X CHARGE  Y FOCUS (OPTIONAL)"
          : cf.tutorial
            ? "B SHIFTS BARRIERS - HOLD X TO CHARGE (OPTIONAL)"
            : `FIRST TO ${cf.target} - 3 RETRY CORES`;
    }
    writeStageSnapshot();
  }

  function selectedTierCycle() {
    if (titleTierKey === "ascend") return ascendStartCycle(progressSnapshot);
    return normalizeCycle(standardTierCycle(titleTierKey) ?? 1);
  }

  function checkpointTierKey(cp) {
    return cp ? tierKeyForCycle(parseCheckpointCycle(cp.cycle)) : null;
  }

  function continueSelected() {
    return Boolean(
      pendingCheckpoint &&
      titleChoice === "continue" &&
      checkpointTierKey(pendingCheckpoint) === titleTierKey
    );
  }

  function displayCycle() {
    if (state !== "title") return cycle;
    if (pendingCheckpoint && checkpointTierKey(pendingCheckpoint) === titleTierKey) {
      return parseCheckpointCycle(pendingCheckpoint.cycle);
    }
    return selectedTierCycle();
  }

  function restoreFromCheckpoint(cp) {
    runSeed = cp.seed;
    cycle = parseCheckpointCycle(cp.cycle);
    refreshTuning();
    rng = createRng(mixedStageSeed(runSeed, cp.level, cycle));
    state = "playing";
    score = cp.score;
    lives = cp.lives;
    level = cp.level;
    runTime = 0;
    message = "";
    playerScore = 0;
    cpuScore = 0;
    returns = 0;
    bonusPoints = cp.circuit.bonusPoints;
    pickupsCollected = cp.circuit.pickupsCollected;
    stagesCleared = cp.circuit.stagesCleared;
    runReturns = cp.circuit.returns;
    crownEarned = cp.circuit.crown;
    animTime = 0;
    hasRun = true;
    pendingCheckpoint = null;
    postWinCheckpoint = null;
    startLevel(cp.level, { resume: true });
  }

  function startRun() {
    if (continueSelected()) {
      restoreFromCheckpoint(pendingCheckpoint);
      return;
    }
    if (!isTierUnlocked(titleTierKey, progressSnapshot)) return;
    cycle = selectedTierCycle();
    refreshTuning();
    rng = createRng(mixCycleSeed(runSeed, cycle));
    state = "playing";
    score = 0;
    lives = 3;
    level = 1;
    runTime = 0;
    message = "";
    playerScore = 0;
    cpuScore = 0;
    returns = 0;
    bonusPoints = 0;
    pickupsCollected = 0;
    stagesCleared = 0;
    runReturns = 0;
    crownEarned = false;
    animTime = 0;
    hasRun = true;
    pendingCheckpoint = null;
    postWinCheckpoint = null;
    titleChoice = "new";
    startLevel(1);
  }

  function reset(seedValue = 1, options = {}) {
    const opts = options && typeof options === "object" ? options : {};
    const cp = normalizeCheckpoint(opts.checkpoint);
    progressSnapshot = normalizeProgress(opts.progress !== undefined ? opts.progress : emptyProgress());
    const cpTierKey = cp ? tierKeyForCycle(parseCheckpointCycle(cp.cycle)) : "easy";
    runSeed = seedValue;
    cycle = cp ? parseCheckpointCycle(cp.cycle) : 1;
    refreshTuning();
    rng = createRng(seedValue);
    score = 0;
    lives = 3;
    level = cp ? cp.level : 1;
    runTime = 0;
    message = "";
    playerScore = 0;
    cpuScore = 0;
    returns = 0;
    bonusPoints = 0;
    pickupsCollected = 0;
    stagesCleared = 0;
    runReturns = 0;
    crownEarned = false;
    hasRun = false;
    pendingCheckpoint = cp ? cloneCheckpoint(cp) : null;
    postWinCheckpoint = null;
    stageSnapshot = null;
    titleChoice = cp ? "continue" : "new";
    titleTierKey = cpTierKey;
    animTime = 0;
    toastText = "";
    toastTimer = 0;
    wideTimer = 0;
    twinTimer = 0;
    slowTimer = 0;
    surgeTimer = 0;
    shieldTimer = 0;
    shieldCharges = 0;
    shieldFlash = 0;
    focusTimer = 0;
    focusCooldown = 0;
    charge = 0;
    chargeFlash = 0;
    p2Charge = 0;
    p2ChargeFlash = 0;
    p2Y = H / 2;
    p2PulseTimer = 0;
    p2PulseCooldown = 0;
    p2GateCooldown = 0;
    p2FocusCooldown = 0;
    twoPlayer = false;
    p2Frame = null;
    pointTimer = 0;
    pointTotal = 0;
    pointAfter = "serve";
    clearKind = "stage";
    defeatTimer = 0;
    defeatTotal = 0;
    defeatMessage = "";
    completeTimer = 0;
    completeTotal = 0;
    completeCrownAward = 0;
    impactTimer = 0;
    impactTotal = IMPACT_TIME;
    if (opts.skipTitle === true) {
      if (cp) {
        restoreFromCheckpoint(cp);
      } else {
        startRun();
      }
    } else {
      state = "title";
      phase = "title";
      playerY = H / 2;
      cpuY = H / 2;
      cpuAimY = H / 2;
      twinY = H / 2;
      ball.x = W / 2;
      ball.y = H / 2;
      ball.vx = 0;
      ball.vy = 0;
      ball.speed = LEVELS[0].ballSpeed;
      gates = [];
      bumpers = [];
      drones = [];
      sweeps = [];
      vortices = [];
      pickups = [];
      focusTimer = 0;
      focusCooldown = 0;
      introTimer = 0;
      clearTimer = 0;
      clearTotal = 0;
    }
  }

  function getCheckpoint() {
    if (state === "title") {
      return pendingCheckpoint ? cloneCheckpoint(pendingCheckpoint) : null;
    }
    if ((state === "won" || (state === "playing" && phase === "complete")) && postWinCheckpoint) {
      return cloneCheckpoint(postWinCheckpoint);
    }
    if (!hasRun || !stageSnapshot) return null;
    return cloneCheckpoint(stageSnapshot);
  }

  function startPointBeat(who) {
    const cf = currentConfig();
    phase = "point";
    pointScorer = who;
    pointAfter = "serve";
    if (twoPlayer) {
      pointTotal = who === "player" ? POINT_WON_BEAT_TIME : POINT_LOST_BEAT_TIME;
      pointTimer = pointTotal;
      pointColor = who === "player" ? cf.palette.player : cf.palette.cpu;
      if (who === "player") {
        pointTitle = "P1 POINT";
        pointLine1 = `P1 SCORES - P1 ${playerScore} / P2 ${cpuScore}`;
        pointLine2 = "GATE BREAKS - KEEP THE PULSE";
      } else {
        pointTitle = "P2 POINT";
        pointLine1 = `P2 SCORES - P1 ${playerScore} / P2 ${cpuScore}`;
        pointLine2 = "P2 TAKES THE RALLY";
      }
    } else {
      pointTotal = who === "player" ? POINT_WON_BEAT_TIME : POINT_LOST_BEAT_TIME;
      pointTimer = pointTotal;
      pointColor = who === "player" ? cf.palette.player : cf.palette.cpu;
      if (who === "player") {
        pointTitle = "POINT WON";
        pointLine1 = `POINT WON - YOU ${playerScore} / ${cf.cpuShort} ${cpuScore}`;
        pointLine2 = "GATE BREAKS - KEEP THE PULSE";
      } else {
        pointTitle = "POINT LOST";
        pointLine1 = `CPU SCORES - YOU ${playerScore} / ${cf.cpuShort} ${cpuScore}`;
        pointLine2 = "POINT LOST - GATE SHUT";
      }
    }
    ball.vx = 0;
    ball.vy = 0;
    serveTimer = 0;
  }

  function handleLevelWin() {
    const cf = currentConfig();
    const bonus = Math.round(cf.clearBonus * tuning.scoreMul);
    score += bonus;
    bonusPoints += bonus;
    stagesCleared += 1;
    ball.vx = 0;
    ball.vy = 0;
    serveTimer = 0;
    if (twoPlayer) {
      phase = "clear";
      clearKind = "duel";
      clearTotal = CLEAR_STAGE_TIME;
      clearTimer = clearTotal;
      bannerKicker = "2P VERSUS - MATCH WON";
      bannerTitle = "P1 WINS";
      bannerSub = `P1 ${playerScore} - P2 ${cpuScore} - FIRST TO ${cf.target}`;
      bannerSub2 = `P1 TAKES ${cf.name} IN ${cf.worldName}`;
      bannerPrompt = "A / B TO FINISH";
      bannerColor = cf.palette.player;
      message = `2P VERSUS: P1 wins ${playerScore}-${cpuScore}!`;
      return;
    }
    if (level >= levels) {
      crownEarned = true;
      const crownAward = Math.round(CROWN_BONUS * tuning.scoreMul);
      score += crownAward;
      writeNextCycleCheckpoint();
      // Hold on a victory cascade + completion card before state = "won".
      phase = "complete";
      completeTotal = COMPLETE_BEAT_TIME;
      completeTimer = completeTotal;
      completeCrownAward = crownAward;
      impactColor = cf.palette.accent;
      return;
    }
    phase = "clear";
    if (level % 3 === 0) {
      const wc = WORLD_CLEAR_INFO[cf.world] || WORLD_CLEAR_INFO[1];
      clearKind = "world";
      clearTotal = CLEAR_WORLD_TIME;
      clearTimer = clearTotal;
      bannerKicker =
        cycle > 1
          ? `CYCLE ${cycle} - WORLD ${cf.world} CLEAR`
          : `WORLD ${cf.world} CLEAR - ${cf.worldName}`;
      bannerTitle = wc.title;
      bannerSub = `${cf.cpuName} YIELDED ${playerScore}-${cpuScore} - +${bonus} BONUS`;
      bannerSub2 = `WORLD ${cf.world + 1} AWAITS`;
      bannerPrompt = "PRESS A / B TO CONTINUE";
      bannerColor = wc.color;
      message = wc.message;
      return;
    }
    clearKind = "stage";
    clearTotal = CLEAR_STAGE_TIME;
    clearTimer = clearTotal;
    bannerKicker =
      cycle > 1 ? `CYCLE ${cycle} - STAGE CLEAR` : "STAGE CLEAR - DUEL WON";
    bannerTitle = cf.name;
    bannerSub = `VS ${cf.cpuName}: ${playerScore}-${cpuScore} - +${bonus} BONUS`;
    bannerSub2 = cf.clearStory || `NEXT - ${LEVELS[level].short} ${LEVELS[level].stageName}`;
    bannerPrompt = `A/B SKIP - NEXT: ${LEVELS[level].stageName}`;
    bannerColor = cf.palette.accent;
  }

  function handleLevelLoss() {
    const cf = currentConfig();
    ball.vx = 0;
    ball.vy = 0;
    serveTimer = 0;
    if (twoPlayer) {
      lives = 0;
      phase = "defeat";
      defeatTotal = DEFEAT_BEAT_TIME;
      defeatTimer = defeatTotal;
      defeatColor = cf.palette.cpu;
      defeatTitle = "MATCH LOST";
      defeatLine1 = `P2 WINS ${cpuScore} - P1 ${playerScore}`;
      defeatLine2 = `FIRST TO ${cf.target} - ${cf.name}`;
      defeatMessage = `2P VERSUS: P2 wins ${cpuScore}-${playerScore}.`;
      clearKind = "duel";
      return;
    }
    if (lives <= 1) {
      lives = 0;
      // Final match defeat: hold a defeat beat before the result overlay.
      phase = "defeat";
      defeatTotal = DEFEAT_BEAT_TIME;
      defeatTimer = defeatTotal;
      defeatColor = cf.palette.cpu;
      defeatTitle = "MATCH LOST";
      if (level >= levels) {
        defeatLine1 = `MATCH LOST - ${cf.cpuName} TAKES THE CROWN`;
        defeatLine2 = `Retry cores shattered. ${cf.cpuName} seals the prize.`;
      } else {
        defeatLine1 = `MATCH LOST - ${cf.cpuName} CLAIMS ${cf.name}`;
        defeatLine2 = "Retry cores depleted. The circuit falls dark.";
      }
      defeatMessage = `Retry cores depleted. ${cf.cpuName} claims the ${cf.name}.`;
      return;
    }
    lives -= 1;
    // Duel lost with retry cores left: callout beat, then the retry intro.
    phase = "point";
    pointScorer = "cpu";
    pointAfter = "retry";
    pointTotal = DUEL_LOST_BEAT_TIME;
    pointTimer = pointTotal;
    pointColor = cf.palette.cpu;
    pointTitle = "DUEL LOST";
    pointLine1 = `DUEL LOST - ${cf.cpuName} TAKES THE ROUND ${playerScore}-${cpuScore}`;
    pointLine2 = `CORE LOST - ${lives} ${lives === 1 ? "CORE" : "CORES"} LEFT`;
  }

  function applyPhase(phaseDef, cf) {
    if (phaseDef.cpuSpeedMul) cpuSpeedMul *= phaseDef.cpuSpeedMul;
    if (phaseDef.gateSpeedMul) gateSpeedMul *= phaseDef.gateSpeedMul;
    if (phaseDef.smashChanceMul) smashChanceMul *= phaseDef.smashChanceMul;
    if (phaseDef.spawnDrone) {
      const d = phaseDef.spawnDrone;
      drones.push({
        x: d.x,
        y: d.y,
        w: d.w,
        h: d.h,
        speed: d.speed,
        dir: rng.chance(0.5) ? 1 : -1,
        flash: 0,
        cool: 0,
      });
    }
    showToast(phaseDef.toast, cf.palette.cpu, 1.6);
  }

  function checkPhases() {
    const cf = currentConfig();
    if (!cf.phases || phaseIndex >= cf.phases.length) return;
    while (phaseIndex < cf.phases.length && playerScore >= cf.phases[phaseIndex].at) {
      applyPhase(cf.phases[phaseIndex], cf);
      phaseIndex += 1;
    }
  }

  function awardPoint(who, impactAtX, impactAtY) {
    const cf = currentConfig();
    if (who === "player") {
      playerScore += 1;
      score += Math.round(100 * level * (surgeTimer > 0 ? 2 : 1) * tuning.scoreMul);
      if (!twoPlayer) checkPhases();
    } else {
      cpuScore += 1;
    }
    triggerImpact(
      impactAtX,
      impactAtY,
      who === "player" ? cf.palette.player : cf.palette.cpu
    );
    if (playerScore >= cf.target) {
      handleLevelWin();
      return;
    }
    if (cpuScore >= cf.target) {
      handleLevelLoss();
      return;
    }
    // Always show a readable point beat before the next serve.
    startPointBeat(who);
  }

  function returnFromPlayer(boosted, viaTwin = false) {
    const cf = currentConfig();
    const centerY = viaTwin ? twinY : playerY;
    const half = (viaTwin ? TWIN_H : playerPaddleHeight()) / 2;
    const offset = clamp((ball.y - centerY) / half, -1, 1);
    const angleLimit = boosted ? 1.04 : 0.92;
    let angle = offset * angleLimit;
    let spentCharge = 0;
    if (!viaTwin && charge >= CHARGE_MIN) {
      spentCharge = charge;
      charge = 0;
      chargeFlash = 0.5;
    }
    const chargeSpeed =
      spentCharge > 0 ? Math.round(28 * spentCharge * tuning.bonusMul) : 0;
    const speedCap =
      cf.maxBallSpeed + (spentCharge > 0 ? Math.round(18 * tuning.bonusMul) : 0);
    ball.speed = Math.min(
      speedCap,
      ball.speed * cf.playerInc +
        cf.playerAdd +
        (boosted ? cf.pulseBoost : 0) +
        (viaTwin ? 4 : 0) +
        chargeSpeed
    );
    if (spentCharge > 0 && gates.length > 0) {
      // Charge shot aims through the open lane around the small barriers.
      let target = gates[0];
      for (const g of gates) {
        if (g.x > target.x) target = g;
      }
      const aimY = findChargeAimY();
      const dx = Math.abs(target.x - PLAYER_X);
      const t = dx / Math.max(1, ball.speed);
      if (t > 0.02) {
        const destY = aimY !== null ? aimY : openYForGate(target, ball.y, 4);
        const desiredVy = (destY - ball.y) / t;
        angle = clamp(
          Math.atan2(clamp(desiredVy, -ball.speed * 0.95, ball.speed * 0.95), ball.speed),
          -0.98,
          0.98
        );
      }
    }
    ball.x = (viaTwin ? GHOST_X : PLAYER_X) - BALL_R;
    ball.vx = -Math.cos(angle) * ball.speed;
    ball.vy = Math.sin(angle) * ball.speed;
    returns += 1;
    runReturns += 1;
    score += Math.round(5 * level * (surgeTimer > 0 ? 2 : 1) * tuning.scoreMul);
    if (spentCharge > 0) {
      const bonus = Math.round(
        45 * level * spentCharge * tuning.bonusMul * tuning.scoreMul * (surgeTimer > 0 ? 2 : 1)
      );
      score += bonus;
      bonusPoints += bonus;
      showToast(`CHARGE SHOT +${bonus}`, "#ffe66d", 1.1);
    }
  }

  function returnFromP2(boosted) {
    const cf = currentConfig();
    const half = p2PaddleHeight() / 2;
    const offset = clamp((ball.y - p2Y) / half, -1, 1);
    let angle = offset * (boosted ? 1.04 : 0.92);
    let spentCharge = 0;
    if (p2Charge >= CHARGE_MIN) {
      spentCharge = p2Charge;
      p2Charge = 0;
      p2ChargeFlash = 0.5;
    }
    const chargeSpeed =
      spentCharge > 0 ? Math.round(28 * spentCharge * tuning.bonusMul) : 0;
    const speedCap =
      cf.maxBallSpeed + (spentCharge > 0 ? Math.round(18 * tuning.bonusMul) : 0);
    ball.speed = Math.min(
      speedCap,
      ball.speed * cf.playerInc +
        cf.playerAdd +
        (boosted ? cf.pulseBoost : 0) +
        chargeSpeed
    );
    if (spentCharge > 0 && gates.length > 0) {
      let target = gates[0];
      for (const g of gates) {
        if (g.x < target.x) target = g;
      }
      const aimY = findChargeAimYLeft();
      const dx = Math.abs(target.x - CPU_X);
      const t = dx / Math.max(1, ball.speed);
      if (t > 0.02) {
        const destY = aimY !== null ? aimY : openYForGate(target, ball.y, 4);
        const desiredVy = (destY - ball.y) / t;
        angle = clamp(
          Math.atan2(clamp(desiredVy, -ball.speed * 0.95, ball.speed * 0.95), ball.speed),
          -0.98,
          0.98
        );
      }
    }
    ball.x = CPU_X + PADDLE_W + BALL_R;
    ball.vx = Math.cos(angle) * ball.speed;
    ball.vy = Math.sin(angle) * ball.speed;
    returns += 1;
    runReturns += 1;
    score += Math.round(5 * level * (surgeTimer > 0 ? 2 : 1) * tuning.scoreMul);
    if (spentCharge > 0) {
      const bonus = Math.round(
        45 * level * spentCharge * tuning.bonusMul * tuning.scoreMul * (surgeTimer > 0 ? 2 : 1)
      );
      score += bonus;
      bonusPoints += bonus;
      showToast(`P2 CHARGE SHOT +${bonus}`, "#ffe66d", 1.1);
    }
  }

  function spawnPickup(cf) {
    let type;
    if (firstPickupPending && cf.firstPickup) {
      type = cf.firstPickup;
      firstPickupPending = false;
    } else {
      type = rng.pick(cf.pickupPool);
    }
    const x = 96 + rng.next() * 180;
    const y = TOP + 30 + rng.next() * (BOTTOM - TOP - 60);
    const angle = rng.next() * Math.PI * 2;
    const spd = 14 + rng.next() * 16;
    pickups.push({
      type,
      x,
      y,
      vx: Math.cos(angle) * spd,
      vy: Math.sin(angle) * spd,
      life: 13 + rng.next() * 5,
    });
  }

  function applyPickup(pk, cf) {
    const bonusMul = tuning.bonusMul;
    const mult = (surgeTimer > 0 ? 2 : 1) * tuning.scoreMul * bonusMul;
    let award = Math.round(35 * level * mult);
    let msg = "";
    let col = "#7ce9ff";
    switch (pk.type) {
      case "WIDE":
        wideTimer = Math.max(wideTimer, (7 + level) * bonusMul);
        msg = "WIDE PULSE";
        col = "#3df2c8";
        break;
      case "TWIN":
        twinTimer = Math.max(twinTimer, (7 + level) * bonusMul);
        twinY = playerY;
        msg = "TWIN PULSE";
        col = "#b388ff";
        break;
      case "STASIS":
        slowTimer = Math.max(slowTimer, (5 + level * 0.5) * bonusMul);
        msg = "STASIS SLOW";
        col = "#6cc8ff";
        break;
      case "SHIELD": {
        const maxShield = 2 + Math.min(2, Math.floor(Math.log2(Math.max(1, bonusMul))));
        shieldCharges = Math.min(maxShield, shieldCharges + 1);
        shieldTimer = 14 * bonusMul;
        msg = "SHIELD UP";
        col = "#ffd166";
        break;
      }
      case "SURGE":
        surgeTimer = Math.max(surgeTimer, (7 + level) * bonusMul);
        msg = "SURGE x2";
        col = "#ff5d8f";
        break;
      case "CORE":
        award = Math.round(140 * level * mult);
        msg = "CORE CELL";
        col = "#ffe66d";
        break;
      case "PRISM":
        award = Math.round(160 * level * mult);
        charge = 1;
        chargeFlash = 0.4;
        msg = "PRISM CHARGE";
        col = "#e879f9";
        break;
      default:
        break;
    }
    score += award;
    bonusPoints += award;
    pickupsCollected += 1;
    showToast(`${msg} +${award}`, col, 1.35);
    const half = playerPaddleHeight() / 2;
    playerY = clamp(playerY, TOP + half, BOTTOM - half);
  }

  function updatePickups(step, cf) {
    pickupSpawnTimer -= step;
    if (pickupSpawnTimer <= 0 && pickups.length < cf.pickupMax && serveTimer <= 0) {
      spawnPickup(cf);
      const spawnRate = Math.min(2.2, 1 + 0.3 * (tuning.bonusMul - 1));
      pickupSpawnTimer = (cf.pickupInterval * (0.85 + rng.next() * 0.3)) / spawnRate;
    }
    for (let i = pickups.length - 1; i >= 0; i -= 1) {
      const pk = pickups[i];
      pk.x += pk.vx * step;
      pk.y += pk.vy * step;
      if (pk.x < 56 || pk.x > 288) {
        pk.x = clamp(pk.x, 56, 288);
        pk.vx = -pk.vx;
      }
      if (pk.y < TOP + 18 || pk.y > BOTTOM - 18) {
        pk.y = clamp(pk.y, TOP + 18, BOTTOM - 18);
        pk.vy = -pk.vy;
      }
      pk.life -= step;
      if (pk.life <= 0) pickups.splice(i, 1);
    }
    const half = playerPaddleHeight() / 2;
    for (let i = pickups.length - 1; i >= 0; i -= 1) {
      const pk = pickups[i];
      const hitPaddle =
        pk.x + PICKUP_R >= PLAYER_X &&
        pk.x - PICKUP_R <= PLAYER_X + PADDLE_W &&
        pk.y + PICKUP_R >= playerY - half &&
        pk.y - PICKUP_R <= playerY + half;
      if (hitPaddle) {
        applyPickup(pk, cf);
        pickups.splice(i, 1);
      }
    }
  }

  function collectPickupsByBall(cf) {
    const reach = PICKUP_R + BALL_R;
    for (let i = pickups.length - 1; i >= 0; i -= 1) {
      const pk = pickups[i];
      const dx = pk.x - ball.x;
      const dy = pk.y - ball.y;
      if (dx * dx + dy * dy <= reach * reach) {
        applyPickup(pk, cf);
        pickups.splice(i, 1);
      }
    }
  }

  function updatePlay(input, step) {
    const cf = currentConfig();
    runTime += step;
    animTime += step;

    pulseTimer = Math.max(0, pulseTimer - step);
    pulseCooldown = Math.max(0, pulseCooldown - step);
    p2PulseTimer = Math.max(0, p2PulseTimer - step);
    p2PulseCooldown = Math.max(0, p2PulseCooldown - step);
    p2GateCooldown = Math.max(0, p2GateCooldown - step);
    p2FocusCooldown = Math.max(0, p2FocusCooldown - step);
    p2ChargeFlash = Math.max(0, p2ChargeFlash - step);
    gateCooldown = Math.max(0, gateCooldown - step);
    cpuSmashTimer = Math.max(0, cpuSmashTimer - step);
    cpuSmashCooldown = Math.max(0, cpuSmashCooldown - step);
    smashShotTimer = Math.max(0, smashShotTimer - step);
    wideTimer = Math.max(0, wideTimer - step);
    twinTimer = Math.max(0, twinTimer - step);
    slowTimer = Math.max(0, slowTimer - step);
    surgeTimer = Math.max(0, surgeTimer - step);
    shieldTimer = Math.max(0, shieldTimer - step);
    if (shieldTimer <= 0) shieldCharges = 0;
    shieldFlash = Math.max(0, shieldFlash - step);
    focusTimer = Math.max(0, focusTimer - step);
    focusCooldown = Math.max(0, focusCooldown - step);
    chargeFlash = Math.max(0, chargeFlash - step);
    toastTimer = Math.max(0, toastTimer - step);
    for (const b of bumpers) {
      b.flash = Math.max(0, b.flash - step);
      b.cool = Math.max(0, b.cool - step);
    }
    for (const d of drones) {
      d.flash = Math.max(0, d.flash - step);
      d.cool = Math.max(0, d.cool - step);
    }
    for (const sw of sweeps) {
      sw.flash = Math.max(0, sw.flash - step);
      sw.cool = Math.max(0, sw.cool - step);
    }

    // Player paddle movement.
    const ay = readAxisY(input);
    let half = playerPaddleHeight() / 2;
    playerY = clamp(playerY + ay * PLAYER_SPEED * step, TOP + half, BOTTOM - half);

    // X builds a Charge shot (optional mastery/economy verb).
    if (downBit(input, BUTTON_BITS.X) && charge < 1) {
      charge = Math.min(1, charge + (step * tuning.bonusMul) / CHARGE_FILL_TIME);
    }

    // Y focuses a short lane lock: barriers, drones, sweeps and vortex pull
    // pause while the ball slows slightly. Optional defense, never required.
    if (
      hitBit(input, BUTTON_BITS.Y) &&
      focusCooldown <= 0 &&
      (!twoPlayer || focusTimer <= 0)
    ) {
      focusTimer = FOCUS_DURATION;
      focusCooldown = FOCUS_COOLDOWN;
      showToast(twoPlayer ? "P1 FOCUS LOCK - LANE HELD" : "FOCUS LOCK - LANE HELD", "#9ff3e4", 1.25);
    }

    // B cycles the nearest small barrier to the next lane. In 2P each player
    // shifts the barrier nearest their own paddle; a barrier already shifted
    // this tick is skipped for the second player so it never double-shifts.
    let shiftedGate = null;
    if (hitBit(input, BUTTON_BITS.B) && gateCooldown <= 0 && gates.length > 0) {
      let target = gates[0];
      let bestX = Infinity;
      for (const g of gates) {
        const d = twoPlayer ? Math.abs(g.x - PLAYER_X) : Math.abs(g.x - ball.x);
        if (d < bestX) {
          bestX = d;
          target = g;
        }
      }
      shiftGate(target);
      gateCooldown = 0.16;
      shiftedGate = target;
    }

    // A activates the expanded Pulse parry.
    if (hitBit(input, BUTTON_BITS.A) && pulseCooldown <= 0) {
      pulseTimer = 0.3;
      pulseCooldown = twinTimer > 0 ? 0.45 : 0.95;
      half = playerPaddleHeight() / 2;
      playerY = clamp(playerY, TOP + half, BOTTOM - half);
      if (serveTimer <= 0 && ball.vx > 0) {
        const nearX = ball.x + BALL_R >= PLAYER_X - 30 && ball.x - BALL_R <= PLAYER_X + PADDLE_W;
        if (nearX && Math.abs(ball.y - playerY) <= half + 10) {
          returnFromPlayer(true);
        }
      }
    }

    // Local 2P: P2 drives the left paddle with the same movement, Pulse,
    // Gate, Charge and Focus verbs; the CPU AI is completely inactive.
    if (twoPlayer && p2Frame) {
      const p2ay = readAxisY(p2Frame);
      half = p2PaddleHeight() / 2;
      p2Y = clamp(p2Y + p2ay * PLAYER_SPEED * step, TOP + half, BOTTOM - half);

      if (downBit(p2Frame, BUTTON_BITS.X) && p2Charge < 1) {
        p2Charge = Math.min(1, p2Charge + (step * tuning.bonusMul) / CHARGE_FILL_TIME);
      }

      if (hitBit(p2Frame, BUTTON_BITS.Y) && p2FocusCooldown <= 0 && focusTimer <= 0) {
        focusTimer = FOCUS_DURATION;
        p2FocusCooldown = FOCUS_COOLDOWN;
        showToast("P2 FOCUS LOCK - LANE HELD", "#9ff3e4", 1.25);
      }

      if (hitBit(p2Frame, BUTTON_BITS.B) && p2GateCooldown <= 0 && gates.length > 0) {
        let target = null;
        let bestX = Infinity;
        for (const g of gates) {
          if (g === shiftedGate) continue;
          const d = Math.abs(g.x - CPU_X);
          if (d < bestX) {
            bestX = d;
            target = g;
          }
        }
        if (target) {
          shiftGate(target);
          p2GateCooldown = 0.16;
        }
      }

      if (hitBit(p2Frame, BUTTON_BITS.A) && p2PulseCooldown <= 0) {
        p2PulseTimer = 0.3;
        p2PulseCooldown = 0.95;
        half = p2PaddleHeight() / 2;
        p2Y = clamp(p2Y, TOP + half, BOTTOM - half);
        if (serveTimer <= 0 && ball.vx < 0) {
          const nearX = ball.x - BALL_R <= CPU_X + PADDLE_W + 30 && ball.x + BALL_R >= CPU_X;
          if (nearX && Math.abs(ball.y - p2Y) <= half + 10) {
            returnFromP2(true);
          }
        }
      }
    }

    // Moving small barriers ping-pong between their lane bounds.
    for (const g of gates) {
      if (focusTimer > 0) break;
      g.y += g.dir * g.speed * gateSpeedMul * step;
      const minY = g.lanes[0];
      const maxY = g.lanes[g.lanes.length - 1];
      if (g.y <= minY) {
        g.y = minY;
        g.dir = 1;
      } else if (g.y >= maxY) {
        g.y = maxY;
        g.dir = -1;
      }
    }

    // Blocking drones patrol vertically in later circuits.
    for (const d of drones) {
      if (focusTimer > 0) break;
      d.y += d.dir * d.speed * step;
      const minY = TOP + d.h / 2 + 4;
      const maxY = BOTTOM - d.h / 2 - 4;
      if (d.y <= minY) {
        d.y = minY;
        d.dir = 1;
      } else if (d.y >= maxY) {
        d.y = maxY;
        d.dir = -1;
      }
    }

    // Refraction sweepers: wide energy bars guarding the Glass Meridian and
    // Obsidian Vault (paused while Focus lock is active).
    for (const sw of sweeps) {
      if (focusTimer > 0) break;
      if (sw.axis === "x") {
        sw.x += sw.dir * sw.speed * step;
        if (sw.x <= sw.min) {
          sw.x = sw.min;
          sw.dir = 1;
        } else if (sw.x >= sw.max) {
          sw.x = sw.max;
          sw.dir = -1;
        }
      } else {
        sw.y += sw.dir * sw.speed * step;
        if (sw.y <= sw.min) {
          sw.y = sw.min;
          sw.dir = 1;
        } else if (sw.y >= sw.max) {
          sw.y = sw.max;
          sw.dir = -1;
        }
      }
    }

    // Twin Pulse spectral paddle tracks the ball while active.
    if (twinTimer > 0 && serveTimer <= 0) {
      const ty = ball.vx > 0 ? ball.y : H / 2;
      const twinHalf = TWIN_H / 2;
      twinY += clamp(ty - twinY, -190 * step, 190 * step);
      twinY = clamp(twinY, TOP + twinHalf, BOTTOM - twinHalf);
    }

    // CPU tracks the ball with per-circuit skill, lag, and wobble, tightened
    // by the current Cycle's aggregate enemy pressure. Disabled in 2P.
    if (!twoPlayer) {
      const cpuPredict = Math.min(1, cf.cpuPredict + enemyScale.cpuPredict);
      const cpuError = cf.cpuError * enemyScale.cpuError;
      const cpuReact = Math.max(0.045, cf.cpuReact * enemyScale.cpuReact);
      let cpuTarget = H / 2;
      if (serveTimer <= 0) {
        if (ball.vx < 0) {
          const predicted = cpuPredict > 0 ? predictBallY(CPU_X + PADDLE_W) : ball.y;
          cpuTarget = ball.y + (predicted - ball.y) * cpuPredict;
          cpuTarget += Math.sin(animTime * (1.7 + level * 0.4) + level * 1.9) * cpuError;
        } else {
          cpuTarget = H / 2 + (ball.y - H / 2) * 0.22;
        }
      }
      cpuAimY += (cpuTarget - cpuAimY) * Math.min(1, step / Math.max(0.02, cpuReact));
      const cpuDiff = cpuAimY - cpuY;
      const cpuSpeedNow = cf.cpuSpeed * cpuSpeedMul * enemyScale.cpuSpeed;
      if (Math.abs(cpuDiff) > 2.5) {
        cpuY += clamp(cpuDiff, -cpuSpeedNow * step, cpuSpeedNow * step);
      }
      cpuY = clamp(cpuY, TOP + PADDLE_H / 2, BOTTOM - PADDLE_H / 2);
    }

    // Drifting energy-cell pickups (spawn, move, paddle collect). Powerups are
    // disabled in 2P versus so neither side gets asymmetric pickup effects.
    if (!twoPlayer) updatePickups(step, cf);

    // Serve wait or ball motion.
    if (serveTimer > 0) {
      serveTimer -= step;
      if (serveTimer <= 0) {
        serveTimer = 0;
        launchServe();
      }
      return;
    }

    const prevX = ball.x;
    const prevY = ball.y;
    // Gravity wells tug the ball toward their center unless Focus is active.
    if (focusTimer <= 0 && vortices.length > 0) {
      for (const v of vortices) {
        const dx = v.x - ball.x;
        const dy = v.y - ball.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < v.r) {
          const pull =
            (1 - dist / v.r) * v.strength * enemyScale.barrierSpeed * step;
          ball.vx += (dx / dist) * pull;
          ball.vy += (dy / dist) * pull;
          const sp = Math.hypot(ball.vx, ball.vy);
          const cap = cf.maxBallSpeed + 28;
          if (sp > cap) {
            ball.vx = (ball.vx / sp) * cap;
            ball.vy = (ball.vy / sp) * cap;
          }
        }
      }
    }
    const moveScale = (slowTimer > 0 ? 0.62 : 1) * (focusTimer > 0 ? 0.88 : 1);
    ball.x += ball.vx * step * moveScale;
    ball.y += ball.vy * step * moveScale;

    // Top/bottom wall bounces.
    if (ball.y - BALL_R < TOP) {
      ball.y = TOP + BALL_R;
      ball.vy = Math.abs(ball.vy);
    } else if (ball.y + BALL_R > BOTTOM) {
      ball.y = BOTTOM - BALL_R;
      ball.vy = -Math.abs(ball.vy);
    }

    // Small floating barrier collisions: only the tiny segment blocks, the
    // rest of the vertical lane is open. Circle-vs-rectangle with proper
    // side/top/bottom response.
    for (const g of gates) {
      const left = g.x;
      const right = g.x + GATE_W;
      const top = g.y - g.half;
      const bottom = g.y + g.half;
      const cx = clamp(ball.x, left, right);
      const cy = clamp(ball.y, top, bottom);
      let dx = ball.x - cx;
      let dy = ball.y - cy;
      let dist = Math.hypot(dx, dy);
      if (dist < BALL_R) {
        let nx;
        let ny;
        if (dist > 0.001) {
          nx = dx / dist;
          ny = dy / dist;
          const push = BALL_R - dist + 0.5;
          ball.x += nx * push;
          ball.y += ny * push;
        } else {
          const dl = Math.abs(ball.x - left);
          const dr = Math.abs(right - ball.x);
          const dt = Math.abs(ball.y - top);
          const db = Math.abs(bottom - ball.y);
          const min = Math.min(dl, dr, dt, db);
          if (min === dl) {
            nx = -1;
            ny = 0;
            ball.x = left - BALL_R - 0.5;
          } else if (min === dr) {
            nx = 1;
            ny = 0;
            ball.x = right + BALL_R + 0.5;
          } else if (min === dt) {
            nx = 0;
            ny = -1;
            ball.y = top - BALL_R - 0.5;
          } else {
            nx = 0;
            ny = 1;
            ball.y = bottom + BALL_R + 0.5;
          }
        }
        const vn = ball.vx * nx + ball.vy * ny;
        if (vn < 0) {
          ball.vx -= 2 * vn * nx;
          ball.vy -= 2 * vn * ny;
          if (Math.abs(nx) > 0.5) {
            const rel = clamp((ball.y - g.y) / (g.half + BALL_R), -1, 1);
            const ang = Math.atan2(ball.vy, Math.abs(ball.vx));
            const nudged = clamp(ang + rel * 0.16, -0.9, 0.9);
            const sp = Math.hypot(ball.vx, ball.vy) || ball.speed;
            const dirX = ball.vx >= 0 ? 1 : -1;
            ball.vx = dirX * Math.cos(nudged) * sp;
            ball.vy = Math.sin(nudged) * sp;
            ball.speed = sp;
          }
        }
      }
    }

    // Energy bumpers deflect and accelerate the ball.
    for (const b of bumpers) {
      if (b.cool > 0) continue;
      const dx = ball.x - b.x;
      const dy = ball.y - b.y;
      const minDist = b.r + BALL_R;
      const dist = Math.hypot(dx, dy);
      if (dist < minDist) {
        const nx = dist > 0.001 ? dx / dist : ball.vx >= 0 ? -1 : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const overlap = minDist - dist;
        ball.x += nx * overlap;
        ball.y += ny * overlap;
        const dot = ball.vx * nx + ball.vy * ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * nx;
          ball.vy -= 2 * dot * ny;
        }
        const curSpeed = Math.hypot(ball.vx, ball.vy) || 1;
        const nextSpeed = Math.min(cf.maxBallSpeed, curSpeed * 1.03 + 4);
        ball.vx = (ball.vx / curSpeed) * nextSpeed;
        ball.vy = (ball.vy / curSpeed) * nextSpeed;
        ball.speed = nextSpeed;
        b.flash = 0.22;
        b.cool = 0.1;
        score += Math.round(2 * level * tuning.scoreMul);
      }
    }

    // Blocking drones bounce the ball away.
    for (const d of drones) {
      if (d.cool > 0) continue;
      const left = d.x;
      const right = d.x + d.w;
      const top = d.y - d.h / 2;
      const bottom = d.y + d.h / 2;
      const cx = clamp(ball.x, left, right);
      const cy = clamp(ball.y, top, bottom);
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      if (dx * dx + dy * dy < BALL_R * BALL_R) {
        const fromSide = prevX + BALL_R <= left || prevX - BALL_R >= right;
        if (fromSide) {
          if (ball.vx >= 0) {
            ball.x = left - BALL_R;
            ball.vx = -Math.abs(ball.vx);
          } else {
            ball.x = right + BALL_R;
            ball.vx = Math.abs(ball.vx);
          }
        } else {
          if (prevY < d.y) {
            ball.y = top - BALL_R;
            ball.vy = -Math.abs(ball.vy);
          } else {
            ball.y = bottom + BALL_R;
            ball.vy = Math.abs(ball.vy);
          }
        }
        const curSpeed = Math.hypot(ball.vx, ball.vy) || 1;
        const nextSpeed = Math.min(cf.maxBallSpeed, curSpeed * 1.02 + 2);
        ball.vx = (ball.vx / curSpeed) * nextSpeed;
        ball.vy = (ball.vy / curSpeed) * nextSpeed;
        ball.speed = nextSpeed;
        d.flash = 0.2;
        d.cool = 0.12;
        score += Math.round(2 * level * tuning.scoreMul);
      }
    }

    // Refraction sweepers bounce the ball with a clean side response.
    for (const sw of sweeps) {
      if (sw.cool > 0) continue;
      const left = sw.x - sw.w / 2;
      const right = sw.x + sw.w / 2;
      const top = sw.y - sw.h / 2;
      const bottom = sw.y + sw.h / 2;
      const cx = clamp(ball.x, left, right);
      const cy = clamp(ball.y, top, bottom);
      const dx = ball.x - cx;
      const dy = ball.y - cy;
      if (dx * dx + dy * dy < BALL_R * BALL_R) {
        const fromSide = prevX + BALL_R <= left || prevX - BALL_R >= right;
        if (fromSide) {
          if (ball.vx >= 0) {
            ball.x = left - BALL_R;
            ball.vx = -Math.abs(ball.vx);
          } else {
            ball.x = right + BALL_R;
            ball.vx = Math.abs(ball.vx);
          }
        } else {
          if (prevY < sw.y) {
            ball.y = top - BALL_R;
            ball.vy = -Math.abs(ball.vy);
          } else {
            ball.y = bottom + BALL_R;
            ball.vy = Math.abs(ball.vy);
          }
        }
        const curSpeed = Math.hypot(ball.vx, ball.vy) || 1;
        const nextSpeed = Math.min(cf.maxBallSpeed, curSpeed * 1.02 + 2);
        ball.vx = (ball.vx / curSpeed) * nextSpeed;
        ball.vy = (ball.vy / curSpeed) * nextSpeed;
        ball.speed = nextSpeed;
        sw.flash = 0.22;
        sw.cool = 0.12;
        score += Math.round(2 * level * tuning.scoreMul);
      }
    }

    // Player paddle (right side).
    if (ball.vx > 0 && ball.x + BALL_R >= PLAYER_X && ball.x - BALL_R <= PLAYER_X + PADDLE_W) {
      half = playerPaddleHeight() / 2;
      if (ball.y + BALL_R >= playerY - half && ball.y - BALL_R <= playerY + half) {
        returnFromPlayer(pulseTimer > 0);
      }
    }

    // Twin Pulse ghost paddle behind the player.
    if (
      twinTimer > 0 &&
      ball.vx > 0 &&
      ball.x + BALL_R >= GHOST_X &&
      ball.x - BALL_R <= GHOST_X + 4
    ) {
      const twinHalf = TWIN_H / 2;
      if (ball.y + BALL_R >= twinY - twinHalf && ball.y - BALL_R <= twinY + twinHalf) {
        returnFromPlayer(false, true);
      }
    }

    // Left paddle: CPU with champion smash in 1P; P2 paddle in local 2P.
    if (twoPlayer) {
      const p2Half = p2PaddleHeight() / 2;
      if (
        ball.vx < 0 &&
        ball.x - BALL_R <= CPU_X + PADDLE_W &&
        ball.x + BALL_R >= CPU_X &&
        ball.y + BALL_R >= p2Y - p2Half &&
        ball.y - BALL_R <= p2Y + p2Half
      ) {
        returnFromP2(p2PulseTimer > 0);
      }
    } else if (ball.vx < 0 && ball.x - BALL_R <= CPU_X + PADDLE_W && ball.x + BALL_R >= CPU_X) {
      if (ball.y + BALL_R >= cpuY - PADDLE_H / 2 && ball.y - BALL_R <= cpuY + PADDLE_H / 2) {
        const offset = clamp((ball.y - cpuY) / (PADDLE_H / 2), -1, 1);
        let smash = false;
        if (
          cf.smash &&
          cpuSmashCooldown <= 0 &&
          rng.chance(Math.min(0.92, cf.smashChance * smashChanceMul * enemyScale.smashChance))
        ) {
          smash = true;
          cpuSmashTimer = 0.35;
          cpuSmashCooldown = cf.smashCooldown;
          smashShotTimer = 0.85;
          showToast(`${cf.cpuShort} SMASH!`, cf.palette.cpu, 1.0);
        }
        const angle = offset * (smash ? cf.cpuAngle + 0.12 : cf.cpuAngle);
        if (smash) {
          ball.speed = Math.min(cf.maxBallSpeed + 25, ball.speed * 1.12 + cf.smashSpeedBonus);
        } else {
          ball.speed = Math.min(cf.maxBallSpeed, ball.speed * cf.cpuInc + cf.cpuAdd);
        }
        ball.x = CPU_X + PADDLE_W + BALL_R;
        ball.vx = Math.cos(angle) * ball.speed;
        ball.vy = Math.sin(angle) * ball.speed;
      }
    }

    if (!twoPlayer) collectPickupsByBall(cf);

    // Shield barrier behind the player's goal.
    if (shieldCharges > 0 && ball.vx > 0 && ball.x + BALL_R >= SHIELD_X) {
      shieldCharges -= 1;
      if (shieldCharges <= 0) shieldTimer = 0;
      shieldFlash = 0.5;
      const ang = (rng.next() * 2 - 1) * 0.5;
      const sp = Math.max(cf.ballSpeed, Math.min(cf.maxBallSpeed, ball.speed * 1.03));
      ball.speed = sp;
      ball.x = SHIELD_X - BALL_R - 1;
      ball.vx = -Math.cos(ang) * sp;
      ball.vy = Math.sin(ang) * sp;
      score += Math.round(25 * level * (surgeTimer > 0 ? 2 : 1) * tuning.scoreMul);
      showToast("SHIELD SAVE", "#ffd166", 1.1);
    }

    // Goals.
    if (ball.x < -8) {
      awardPoint("player", 4, clamp(ball.y, TOP + 8, BOTTOM - 8));
    } else if (ball.x > W + 8) {
      awardPoint("cpu", W - 4, clamp(ball.y, TOP + 8, BOTTOM - 8));
    }
  }

  function hitEither(input, bit) {
    return hitBit(input, bit) || (twoPlayer && hitBit(p2Frame, bit));
  }

  function update(input, dt) {
    const step = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
    if (step <= 0) return;
    p2Frame = validSecondPlayerInput(input);
    twoPlayer = Boolean(p2Frame);
    if (state === "title") {
      // Title animates; Left/Right select a tier, and X/Up/Down still toggle
      // Continue vs New Run when a checkpoint is available.
      animTime += step;
      const left = hitBit(input, BUTTON_BITS.LEFT);
      const right = hitBit(input, BUTTON_BITS.RIGHT);
      if (left || right) {
        let idx = TIERS.findIndex((tier) => tier.key === titleTierKey);
        if (idx < 0) idx = 0;
        const delta = (right ? 1 : 0) - (left ? 1 : 0);
        idx = (idx + delta + TIERS.length) % TIERS.length;
        titleTierKey = TIERS[idx].key;
      }
      if (pendingCheckpoint) {
        const toggle =
          hitBit(input, BUTTON_BITS.X) ||
          hitBit(input, BUTTON_BITS.Y) ||
          hitBit(input, BUTTON_BITS.UP) ||
          hitBit(input, BUTTON_BITS.DOWN);
        if (toggle) {
          titleChoice = titleChoice === "continue" ? "new" : "continue";
        }
      }
      return;
    }
    if (state !== "playing") return;
    impactTimer = Math.max(0, impactTimer - step);
    if (phase === "intro") {
      animTime += step;
      runTime += step;
      introTimer -= step;
      const skip =
        introTimer < introTotal - 0.12 &&
        (hitEither(input, BUTTON_BITS.A) ||
          hitEither(input, BUTTON_BITS.B) ||
          hitEither(input, BUTTON_BITS.X));
      if (introTimer <= 0 || skip) {
        introTimer = 0;
        phase = "play";
        prepareServe(1);
        if (currentConfig().focusTutorial) {
          showToast("PRESS Y TO FOCUS - OPTIONAL", "#9ff3e4", 2.8);
        } else if (currentConfig().tutorial) {
          showToast("HOLD X TO CHARGE - OPTIONAL", "#ffe66d", 2.4);
        }
      }
      return;
    }
    if (phase === "point") {
      animTime += step;
      runTime += step;
      pointTimer -= step;
      if (pointTimer <= 0) {
        pointTimer = 0;
        if (pointAfter === "retry") {
          startLevel(level, { retry: true });
        } else {
          phase = "play";
          prepareServe(pointScorer === "player" ? -1 : 1);
        }
      }
      return;
    }
    if (phase === "clear") {
      animTime += step;
      runTime += step;
      clearTimer -= step;
      const elapsed = clearTotal - clearTimer;
      const skip =
        elapsed >= CLEAR_SKIP_DELAY &&
        (hitEither(input, BUTTON_BITS.A) ||
          hitEither(input, BUTTON_BITS.B) ||
          hitEither(input, BUTTON_BITS.X));
      if (clearTimer <= 0 || skip) {
        clearTimer = 0;
        if (twoPlayer || clearKind === "duel") {
          message = `2P VERSUS: P1 wins ${playerScore}-${cpuScore}!`;
          state = "won";
        } else {
          message = "";
          startLevel(level + 1);
        }
      }
      return;
    }
    if (phase === "defeat") {
      animTime += step;
      runTime += step;
      defeatTimer -= step;
      if (defeatTimer <= 0) {
        defeatTimer = 0;
        state = "over";
        message = defeatMessage;
      }
      return;
    }
    if (phase === "complete") {
      animTime += step;
      runTime += step;
      completeTimer -= step;
      const elapsed = completeTotal - completeTimer;
      const skip =
        elapsed >= COMPLETE_SKIP_DELAY &&
        (hitEither(input, BUTTON_BITS.A) || hitEither(input, BUTTON_BITS.B));
      if (completeTimer <= 0 || skip) {
        completeTimer = 0;
        message =
          cycle > 1
            ? `${ENDING_MESSAGE} Cycle ${cycle} cleared; Cycle ${nextCycle(cycle)} awaits.`
            : ENDING_MESSAGE;
        state = "won";
      }
      return;
    }
    updatePlay(input, step);
  }

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  function renderTitle(ctx) {
    // Deep orbital backdrop.
    r(ctx, 0, 0, W, H, "#050a16");
    r(ctx, 0, 0, W, 82, "#060b1c");
    r(ctx, 0, 82, W, 74, "#071026");
    r(ctx, 0, 156, W, 84, "#050a16");
    r(ctx, 0, 0, W, 2, "#12304f");
    r(ctx, 0, H - 2, W, 2, "#12304f");
    r(ctx, 0, 0, 2, H, "#12304f");
    r(ctx, W - 2, 0, 2, H, "#12304f");
    r(ctx, 2, 2, 5, 5, "#3df2c8");
    r(ctx, W - 7, 2, 5, 5, "#ffd166");
    r(ctx, 2, H - 7, 5, 5, "#ffd166");
    r(ctx, W - 7, H - 7, 5, 5, "#3df2c8");

    // Twinkling deterministic starfield.
    for (let i = 0; i < 46; i += 1) {
      const x = (i * 73 + 19) % W;
      const y = (i * 47 + 11) % H;
      const tw = (Math.sin(animTime * 2 + i * 1.7) + 1) / 2;
      if (tw > 0.35) {
        const col = i % 5 === 0 ? "#ffd166" : i % 3 === 0 ? "#3df2c8" : "#2f4d80";
        const sz = tw > 0.82 ? 2 : 1;
        r(ctx, x, y, sz, sz, col);
      }
    }

    // Orbital ring around the compact logo with a moving energy mote.
    for (let i = 0; i < 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      const ox = Math.round(160 + Math.cos(a) * 118);
      const oy = Math.round(42 + Math.sin(a) * 30);
      r(ctx, ox - 1, oy - 1, 2, 2, "#143256");
    }
    for (let i = 0; i < 4; i += 1) {
      const a = animTime * 1.3 - i * 0.09;
      const ox = Math.round(160 + Math.cos(a) * 118);
      const oy = Math.round(42 + Math.sin(a) * 30);
      const sz = 5 - i;
      r(ctx, ox - sz / 2, oy - sz / 2, sz, sz, i === 0 ? "#ffe66d" : i === 1 ? "#ffb347" : "#7a4a10");
    }

    // Side paddles framing the title.
    r(ctx, 8, 24, 5, 34, "#7a2540");
    r(ctx, 10, 26, 3, 30, "#ff6b8a");
    r(ctx, 11, 30, 1, 22, "#ffd0da");
    r(ctx, 307, 24, 5, 34, "#0e6e60");
    r(ctx, 308, 26, 3, 30, "#3df2c8");
    r(ctx, 309, 30, 1, 22, "#d6fff7");

    // Kicker + logo.
    r(ctx, 40, 8, 56, 1, "#6b5216");
    r(ctx, 224, 8, 56, 1, "#6b5216");
    txt(ctx, "ORBITAL PULSE LEAGUE", W / 2, 4, "#ffd166", 7, "center");
    pixelText(
      ctx,
      "PULSE",
      W / 2,
      14,
      4,
      ["#d9fff8", "#8ff7e3", "#3df2c8", "#3df2c8", "#2bd3b1", "#1ea48c", "#167a6b"],
      "#03191c"
    );
    pixelText(
      ctx,
      "COURT",
      W / 2,
      45,
      4,
      ["#fff5cf", "#ffe66d", "#ffd166", "#ffb347", "#ff9f1c", "#e07b12", "#b35c0c"],
      "#3b1e05"
    );
    txt(ctx, "ZERO-GRAVITY ENERGY RALLY", W / 2, 76, "#7ce9ff", 7, "center");
    txt(ctx, "Rally 4 worlds to claim the Obsidian Crown.", W / 2, 86, "#c4d4f0", 7, "center");

    // Tier selector header.
    txt(ctx, "SELECT TIER - D-PAD LEFT / RIGHT", W / 2, 98, "#9ff3e4", 7, "center");
    r(ctx, 20, 105, 280, 1, "#1b3c61");
    r(ctx, 158, 103, 4, 4, "#3df2c8");

    // Four tier chips (original orbital-cartridge styling).
    const tierColors = {
      easy: "#3df2c8",
      medium: "#7ce9ff",
      pro: "#e879f9",
      ascend: "#ffd166",
    };
    const chipW = 73;
    const chipH = 42;
    const chipY = 107;
    for (let i = 0; i < TIERS.length; i += 1) {
      const tier = TIERS[i];
      const x = 8 + i * (chipW + 4);
      const unlocked = isTierUnlocked(tier.key, progressSnapshot);
      const cleared = progressSnapshot.cleared.includes(tier.key);
      const selected = tier.key === titleTierKey;
      const accent = tierColors[tier.key] || "#7ce9ff";
      const frame = selected ? "#ffe66d" : !unlocked ? "#2a3446" : "#24456b";
      r(ctx, x - 1, chipY - 1, chipW + 2, chipH + 2, "#030812");
      r(ctx, x, chipY, chipW, chipH, selected ? "#0c1b30" : "#070e20");
      r(ctx, x, chipY, chipW, 1, frame);
      r(ctx, x, chipY + chipH - 1, chipW, 1, frame);
      r(ctx, x, chipY, 1, chipH, frame);
      r(ctx, x + chipW - 1, chipY, 1, chipH, frame);
      if (selected) {
        r(ctx, x + 8, chipY, chipW - 16, 2, accent);
        r(ctx, x + 8, chipY + chipH - 2, chipW - 16, 2, accent);
      }
      txt(
        ctx,
        tier.name,
        x + chipW / 2,
        chipY + 4,
        !unlocked ? "#6a7890" : selected ? "#ffffff" : accent,
        8,
        "center"
      );
      let status = "LOCKED";
      let statusColor = "#b06a7a";
      if (unlocked) {
        if (tier.key === "ascend") {
          status =
            progressSnapshot.highestAscend > 0
              ? `★ BEST ${progressSnapshot.highestAscend}`
              : "☆ OPEN";
          statusColor = "#ffd166";
        } else if (cleared) {
          status = "★ CLEARED";
          statusColor = "#ffd166";
        } else {
          status = "☆ OPEN";
          statusColor = "#9ff3e4";
        }
      }
      txt(ctx, status, x + chipW / 2, chipY + 15, statusColor, 7, "center");
      const tierCycle =
        tier.key === "ascend"
          ? ascendStartCycle(progressSnapshot)
          : standardTierCycle(tier.key) ?? tier.baseCycle;
      txt(
        ctx,
        `CYCLE ${tierCycle}`,
        x + chipW / 2,
        chipY + 26,
        unlocked ? "#7ce9ff" : "#53617a",
        7,
        "center"
      );
      const best = progressSnapshot.bestByTier?.[tier.key];
      const bestLabel = best && typeof best.score === "number" ? `BEST ${best.score}` : "BEST -";
      txt(
        ctx,
        bestLabel,
        x + chipW / 2,
        chipY + 35,
        unlocked ? "#6f89ae" : "#3c4960",
        6,
        "center"
      );
    }

    // Selected tier detail line.
    const selTier = TIERS.find((tier) => tier.key === titleTierKey) || TIERS[0];
    const selUnlocked = isTierUnlocked(selTier.key, progressSnapshot);
    const selCycle = selectedTierCycle();
    let detail;
    if (!selUnlocked) {
      const prereq =
        selTier.key === "medium" ? "EASY" : selTier.key === "pro" ? "MEDIUM" : "PRO+";
      detail = `${selTier.name} LOCKED - CLEAR ${prereq} TO UNLOCK`;
    } else if (selTier.key === "ascend") {
      const bestAscend = progressSnapshot.highestAscend > 0 ? progressSnapshot.highestAscend : "-";
      detail = `SELECTED ${selTier.name} - CYCLE ${selCycle} - ASCEND BEST ${bestAscend}`;
    } else {
      const best = progressSnapshot.bestByTier?.[selTier.key];
      const bestScore = best && typeof best.score === "number" ? best.score : "-";
      detail = `SELECTED ${selTier.name} - CYCLE ${selCycle} - BEST ${bestScore}`;
    }
    txt(ctx, detail, W / 2, 152, selUnlocked ? "#d7e3ff" : "#b06a7a", 7, "center");

    // Blinking start prompt (with optional Continue / New Run choice).
    const blink = Math.floor(animTime * 2.2) % 2 === 0;
    if (pendingCheckpoint) {
      const cp = pendingCheckpoint;
      const cont = continueSelected();
      const cpTierKey = checkpointTierKey(cp);
      const bcol = blink ? "#3df2c8" : "#1d4a5a";
      r(ctx, 28, 162, 264, 35, "#07141f");
      r(ctx, 28, 162, 264, 2, bcol);
      r(ctx, 28, 195, 264, 2, bcol);
      r(ctx, 28, 162, 2, 35, bcol);
      r(ctx, 290, 162, 2, 35, bcol);
      txt(
        ctx,
        `SAVE: CYCLE ${cp.cycle} W${cp.world}-${cp.stage} SCORE ${cp.score}`,
        W / 2,
        165,
        "#7ce9ff",
        7,
        "center"
      );
      txt(
        ctx,
        `PRESS A / START: ${cont ? "CONTINUE" : "NEW RUN"}`,
        W / 2,
        175,
        blink ? "#ffe66d" : "#9ff3e4",
        9,
        "center"
      );
      txt(
        ctx,
        cpTierKey === titleTierKey
          ? `X / UP / DOWN: ${cont ? "SWITCH TO NEW RUN" : "SWITCH TO CONTINUE"}`
          : `${tierLabelForCycle(cp.cycle)} SAVE - LEFT/RIGHT TO SELECT`,
        W / 2,
        187,
        cont ? "#7ce9ff" : "#ffd166",
        7,
        "center"
      );
    } else {
      r(ctx, 64, 162, 192, 35, "#07141f");
      const bcol = blink ? "#3df2c8" : "#1d4a5a";
      r(ctx, 64, 162, 192, 2, bcol);
      r(ctx, 64, 195, 192, 2, bcol);
      r(ctx, 64, 162, 2, 35, bcol);
      r(ctx, 254, 162, 2, 35, bcol);
      txt(ctx, "PRESS A / START", W / 2, 173, blink ? "#ffe66d" : "#9ff3e4", 12, "center");
    }

    // Controls reminder, circuit chips, and Ascend best footer.
    txt(
      ctx,
      twoPlayer
        ? "2P VS: P1 RIGHT - P2 LEFT - A PULSE  B GATE"
        : "UP/DN move  A Pulse  B Gate  X Charge  Y Focus",
      W / 2,
      200,
      twoPlayer ? "#ffe66d" : "#d7e3ff",
      7,
      "center"
    );
    txt(ctx, "ORBITAL", 42, 210, "#3df2c8", 7, "center");
    txt(ctx, "PRISM", 122, 210, "#e879f9", 7, "center");
    txt(ctx, "MERIDIAN", 202, 210, "#7ef0e2", 7, "center");
    txt(ctx, "VAULT", 276, 210, "#ff8a4c", 7, "center");
    r(ctx, 82, 214, 8, 1, "#1e3a5c");
    r(ctx, 162, 214, 8, 1, "#1e3a5c");
    r(ctx, 236, 214, 8, 1, "#1e3a5c");
    const bestAscend = progressSnapshot.highestAscend > 0 ? progressSnapshot.highestAscend : "-";
    txt(
      ctx,
      `${twoPlayer ? "2P VERSUS - " : ""}ASCEND BEST ${bestAscend} - 12 STAGES`,
      W / 2,
      223,
      progressSnapshot.highestAscend > 0 ? "#9ff3e4" : "#4e6a94",
      7,
      "center"
    );
  }

  function renderBackground(ctx, cf) {
    const p = cf.palette;
    r(ctx, 0, 0, W, H, p.bg);
    if (level === 1) {
      // Rookie: simple clean starfield + dotted grid.
      for (let i = 0; i < 34; i += 1) {
        const x = (i * 61 + 17) % W;
        const y = TOP + 4 + ((i * 43 + 9) % (BOTTOM - TOP - 8));
        const tw = (Math.sin(animTime * 1.5 + i) + 1) / 2;
        if (tw > 0.55) r(ctx, x, y, 1, 1, p.star);
      }
      for (let gx = 28; gx < W - 16; gx += 24) {
        for (let gy = TOP + 12; gy < BOTTOM - 6; gy += 24) {
          r(ctx, gx, gy, 1, 1, p.grid);
        }
      }
    } else if (level === 2) {
      // Ion League: scanlines + luminous circuit grid.
      for (let y = TOP + 2; y < BOTTOM; y += 8) {
        r(ctx, 10, y, W - 20, 1, p.bgBand);
      }
      for (let gx = 28; gx < W; gx += 28) {
        r(ctx, gx, TOP, 1, BOTTOM - TOP, p.grid);
      }
      for (let gy = TOP + 14; gy < BOTTOM; gy += 28) {
        r(ctx, 10, gy, W - 20, 1, p.grid);
      }
      for (let gy = TOP + 44; gy < BOTTOM - 10; gy += 74) {
        r(ctx, 34, gy, 10, 2, p.markBright);
        r(ctx, 42, gy - 4, 2, 10, p.markBright);
        r(ctx, 276, gy, 10, 2, p.markBright);
        r(ctx, 276, gy - 4, 2, 10, p.markBright);
      }
    } else if (level === 3) {
      // Solar Finals: solar bands, sun rings, flare corners.
      for (let y = TOP; y < BOTTOM; y += 14) {
        r(ctx, 10, y, W - 20, 2, p.bgBand);
      }
      for (let i = 0; i < 30; i += 1) {
        const x = (i * 83 + 11) % W;
        const y = TOP + 4 + ((i * 59 + 7) % (BOTTOM - TOP - 8));
        const tw = (Math.sin(animTime * 1.8 + i * 2.1) + 1) / 2;
        if (tw > 0.6) r(ctx, x, y, 1, 1, p.star);
      }
      // Concentric square sunburst centered on the court.
      for (const rad of [52, 76, 100]) {
        r(ctx, 160 - rad, 129 - rad, rad * 2, 1, p.grid);
        r(ctx, 160 - rad, 129 + rad, rad * 2, 1, p.grid);
        r(ctx, 160 - rad, 129 - rad, 1, rad * 2, p.grid);
        r(ctx, 160 + rad, 129 - rad, 1, rad * 2, p.grid);
      }
      // Solar flare wedges in the corners.
      for (let i = 0; i < 5; i += 1) {
        r(ctx, 12 + i * 4, TOP + 6 + i * 4, 18 - i * 3, 2, p.markBright);
        r(ctx, W - 30 - i * 4, TOP + 6 + i * 4, 18 - i * 3, 2, p.markBright);
        r(ctx, 12 + i * 4, BOTTOM - 8 - i * 4, 18 - i * 3, 2, p.markBright);
        r(ctx, W - 30 - i * 4, BOTTOM - 8 - i * 4, 18 - i * 3, 2, p.markBright);
      }
    } else if (level === 4) {
      // Prism Gate: angled prism light columns + floating shards.
      for (let i = 0; i < 18; i += 1) {
        const x = ((i * 22 + Math.floor(animTime * 6)) % (W + 40)) - 20;
        for (let y = TOP; y < BOTTOM; y += 12) {
          r(ctx, x + Math.floor((y - TOP) * 0.35), y, 2, 7, p.bgBand);
        }
      }
      for (let i = 0; i < 22; i += 1) {
        const x = (i * 71 + 23) % W;
        const y = TOP + 6 + ((i * 47 + 11) % (BOTTOM - TOP - 16));
        const tw = (Math.sin(animTime * 2 + i * 1.3) + 1) / 2;
        if (tw > 0.5) {
          r(ctx, x, y, 2, 2, p.star);
          r(ctx, x + 1, y - 1, 1, 4, p.grid);
        }
      }
    } else if (level === 5) {
      // Prism Rival: mirrored spectrum grid + sweeping reflection bars.
      for (let y = TOP; y < BOTTOM; y += 6) {
        r(ctx, 10, y, W - 20, 1, p.bgBand);
      }
      const sweep = Math.floor((animTime * 22) % 28);
      for (let gy = TOP + sweep; gy < BOTTOM; gy += 28) {
        r(ctx, 10, gy, W - 20, 1, p.grid);
      }
      for (let gx = 16; gx < W; gx += 36) {
        r(ctx, gx, TOP, 1, BOTTOM - TOP, p.grid);
      }
      for (let i = 0; i < 24; i += 1) {
        const y = TOP + 4 + ((i * 43 + 17) % (BOTTOM - TOP - 8));
        const off = Math.floor(Math.sin(animTime * 1.4 + i) * 8) + ((i * 13) % 140);
        r(ctx, 160 + off, y, 2, 2, p.star);
        r(ctx, 160 - off, y, 2, 2, p.star);
      }
    } else if (level === 6) {
      // Prism Crown: royal coronal rays and crown rings.
      for (let y = TOP; y < BOTTOM; y += 18) {
        r(ctx, 10, y, W - 20, 1, p.bgBand);
      }
      for (let i = 0; i < 40; i += 1) {
        const a = (i / 40) * Math.PI * 2 + animTime * 0.15;
        const rad = 60 + (i % 3) * 18;
        r(
          ctx,
          Math.round(160 + Math.cos(a) * rad),
          Math.round(129 + Math.sin(a) * rad * 0.85),
          2,
          2,
          p.star
        );
      }
      for (const rad of [44, 70, 96]) {
        for (let i = 0; i < 48; i += 1) {
          const a = (i / 48) * Math.PI * 2;
          r(
            ctx,
            Math.round(160 + Math.cos(a) * rad),
            Math.round(129 + Math.sin(a) * rad * 0.7),
            1,
            1,
            p.grid
          );
        }
      }
      for (let i = 0; i < 8; i += 1) {
        const x = 22 + i * 38;
        r(ctx, x, TOP + 3, 2, 16, p.markBright);
        r(ctx, x - 2, TOP + 3, 6, 2, p.markBright);
      }
    } else if (level === 7) {
      // Signal Shoal: sonar rings and drifting glass shards.
      for (let i = 0; i < 5; i += 1) {
        const rad = ((Math.floor(animTime * 10) + i * 26) % 130) + 12;
        for (let k = 0; k < 36; k += 1) {
          const a = (k / 36) * Math.PI * 2;
          r(ctx, Math.round(160 + Math.cos(a) * rad), Math.round(129 + Math.sin(a) * rad * 0.75), 1, 1, p.grid);
        }
      }
      for (let i = 0; i < 26; i += 1) {
        const x = (i * 67 + 21) % W;
        const y = TOP + 6 + ((i * 41 + 13) % (BOTTOM - TOP - 14));
        const tw = (Math.sin(animTime * 1.9 + i * 1.4) + 1) / 2;
        if (tw > 0.45) {
          r(ctx, x, y, 2, 5, p.star);
          r(ctx, x - 2, y + 1, 6, 1, p.star);
        }
      }
    } else if (level === 8) {
      // Echo Rival: mirrored diamond lattice with reflection pulses.
      for (let i = 0; i < 9; i += 1) {
        const off = i * 22;
        r(ctx, 160 - off, TOP + 4, 1, BOTTOM - TOP - 8, p.grid);
        r(ctx, 160 + off, TOP + 4, 1, BOTTOM - TOP - 8, p.grid);
      }
      for (let i = 0; i < 26; i += 1) {
        const y = TOP + 4 + ((i * 43 + 17) % (BOTTOM - TOP - 8));
        const off = 14 + Math.floor(Math.abs(Math.sin(animTime * 1.3 + i)) * 128);
        r(ctx, 160 - off, y, 2, 2, p.star);
        r(ctx, 160 + off, y, 2, 2, p.star);
      }
      const pulse = Math.floor((animTime * 18) % 44);
      r(ctx, 26, TOP + pulse, W - 52, 1, p.bgBand);
    } else if (level === 9) {
      // Glass Crown: faceted crystal rays and orbiting crown shards.
      for (let y = TOP; y < BOTTOM; y += 20) {
        r(ctx, 10, y, W - 20, 1, p.bgBand);
      }
      for (let i = 0; i < 36; i += 1) {
        const a = (i / 36) * Math.PI * 2 - animTime * 0.12;
        const rad = 54 + (i % 4) * 18;
        r(ctx, Math.round(160 + Math.cos(a) * rad), Math.round(129 + Math.sin(a) * rad * 0.78), 2, 2, p.star);
      }
      for (const rad of [38, 66, 94]) {
        for (let i = 0; i < 16; i += 1) {
          const a = (i / 16) * Math.PI * 2;
          r(ctx, Math.round(160 + Math.cos(a) * rad), Math.round(129 + Math.sin(a) * rad * 0.7), 2, 2, p.grid);
        }
      }
    } else if (level === 10) {
      // Vault Breach: basalt battlements and ember columns.
      for (let i = 0; i < 7; i += 1) {
        const x = 20 + i * 44;
        r(ctx, x, TOP + 4, 10, 18, p.bgBand);
        r(ctx, x, TOP + 4, 2, 18, p.markBright);
      }
      for (let y = TOP + 28; y < BOTTOM; y += 24) {
        r(ctx, 12, y, W - 24, 2, p.bgBand);
        r(ctx, 12, y + 2, W - 24, 1, p.grid);
      }
      for (let i = 0; i < 20; i += 1) {
        const x = (i * 79 + 13) % W;
        const y = BOTTOM - ((Math.floor(animTime * 16) + i * 17) % (BOTTOM - TOP - 8));
        if (y > TOP + 4) r(ctx, x, y, 1, 2, p.accent);
      }
    } else if (level === 11) {
      // Mirror Rematch: split mirrored grid with twin sweep pulses.
      for (let gx = 160; gx < W; gx += 28) {
        const off = gx - 160;
        r(ctx, 160 - off, TOP, 1, BOTTOM - TOP, p.grid);
        r(ctx, gx, TOP, 1, BOTTOM - TOP, p.grid);
      }
      const sweepY = TOP + Math.floor((animTime * 26) % (BOTTOM - TOP));
      r(ctx, 14, sweepY, W - 28, 1, p.bgBand);
      r(ctx, 14, BOTTOM - (sweepY - TOP), W - 28, 1, p.bgBand);
      for (let i = 0; i < 22; i += 1) {
        const y = TOP + 5 + ((i * 47 + 11) % (BOTTOM - TOP - 10));
        const off = Math.floor(Math.sin(animTime * 1.6 + i) * 6) + 20 + ((i * 11) % 110);
        r(ctx, 160 - off, y, 2, 2, p.star);
        r(ctx, 160 + off, y, 2, 2, p.star);
      }
    } else {
      // Obsidian Throne: volcanic arches, ember core and crown pillars.
      for (let y = TOP; y < BOTTOM; y += 16) {
        r(ctx, 10, y, W - 20, 1, p.bgBand);
      }
      for (const cx of [62, 258]) {
        r(ctx, cx, TOP + 4, 8, BOTTOM - TOP - 8, p.mark);
        r(ctx, cx + 2, TOP + 10, 4, BOTTOM - TOP - 20, p.markBright);
      }
      for (let i = 0; i < 34; i += 1) {
        const a = (i / 34) * Math.PI * 2 + animTime * 0.1;
        const rad = 50 + (i % 3) * 20;
        r(ctx, Math.round(160 + Math.cos(a) * rad), Math.round(129 + Math.sin(a) * rad * 0.8), 2, 2, p.star);
      }
      for (const rad of [42, 72]) {
        for (let i = 0; i < 24; i += 1) {
          const a = (i / 24) * Math.PI * 2;
          r(ctx, Math.round(160 + Math.cos(a) * rad), Math.round(129 + Math.sin(a) * rad * 0.65), 1, 1, p.grid);
        }
      }
      for (let i = 0; i < 14; i += 1) {
        const x = (i * 83 + 9) % W;
        const y = BOTTOM - ((Math.floor(animTime * 20) + i * 19) % (BOTTOM - TOP - 8));
        if (y > TOP + 4) r(ctx, x, y, 2, 2, p.accent);
      }
    }

    // Court walls.
    const p2 = p;
    r(ctx, 8, TOP - 3, W - 16, 3, p2.wall);
    r(ctx, 8, BOTTOM, W - 16, 3, p2.wall);
    r(ctx, 8, TOP, 2, BOTTOM - TOP, p2.wallEdge);
    r(ctx, W - 10, TOP, 2, BOTTOM - TOP, p2.wallEdge);

    // Level-specific court markings.
    if (level === 1) {
      for (let y = TOP + 8; y < BOTTOM - 4; y += 16) {
        r(ctx, 46, y, 2, 6, p.mark);
        r(ctx, W - 48, y, 2, 6, p.mark);
      }
      r(ctx, W / 2 - 1, TOP + 6, 2, 3, p.mark);
      r(ctx, W / 2 - 1, BOTTOM - 9, 2, 3, p.mark);
      r(ctx, 30, TOP + 10, 8, 1, p.markBright);
      r(ctx, PADDLE_W + 4, TOP + 10, 8, 1, p.markBright);
    } else if (level === 2) {
      for (let y = TOP + 12; y < BOTTOM - 8; y += 34) {
        r(ctx, 52, y, 12, 2, p.markBright);
        r(ctx, W - 64, y, 12, 2, p.markBright);
      }
      r(ctx, W / 2 - 1, TOP + 8, 2, 5, p.mark);
      r(ctx, W / 2 - 1, BOTTOM - 13, 2, 5, p.mark);
      r(ctx, 20, 54, 4, 4, p.markBright);
      r(ctx, W - 24, BOTTOM - 16, 4, 4, p.markBright);
    } else if (level === 3) {
      for (let y = TOP + 14; y < BOTTOM - 10; y += 28) {
        r(ctx, 26, y, 6, 2, p.markBright);
        r(ctx, W - 32, y, 6, 2, p.markBright);
      }
      for (const cx of [24, 266]) {
        r(ctx, cx, TOP + 8, 30, 2, p.markBright);
        r(ctx, cx, TOP + 8, 2, 22, p.markBright);
        r(ctx, cx, BOTTOM - 10, 30, 2, p.markBright);
        r(ctx, cx, BOTTOM - 30, 2, 22, p.markBright);
      }
      r(ctx, 158, 110, 4, 4, p.gateCap);
      r(ctx, 154, 114, 12, 2, p.markBright);
    } else if (level === 4) {
      for (let i = 0; i < 12; i += 1) {
        const y = TOP + 10 + ((i * 37 + 9) % (BOTTOM - TOP - 20));
        const x = 34 + ((i * 53 + 17) % (W - 68));
        r(ctx, x, y, 6, 2, p.markBright);
        r(ctx, x + 2, y - 2, 2, 6, p.markBright);
      }
      for (const cy of [52, 206]) {
        r(ctx, 30, cy, 10, 2, p.mark);
        r(ctx, W - 40, cy, 10, 2, p.mark);
      }
    } else if (level === 5) {
      for (let y = TOP + 10; y < BOTTOM - 8; y += 22) {
        r(ctx, 34, y, 14, 2, p.markBright);
        r(ctx, W - 48, y, 14, 2, p.markBright);
      }
      r(ctx, 158, TOP + 12, 4, 4, p.gateCap);
      r(ctx, 158, BOTTOM - 16, 4, 4, p.gateCap);
      r(ctx, 152, 54, 16, 2, p.mark);
      r(ctx, 152, 184, 16, 2, p.mark);
    } else if (level === 6) {
      for (const cx of [26, 266]) {
        r(ctx, cx, TOP + 10, 28, 2, p.markBright);
        r(ctx, cx, TOP + 10, 2, 26, p.markBright);
        r(ctx, cx, BOTTOM - 12, 28, 2, p.markBright);
        r(ctx, cx, BOTTOM - 36, 2, 26, p.markBright);
      }
      for (const cy of [64, 194]) {
        r(ctx, 150, cy, 20, 2, p.mark);
        r(ctx, 158, cy - 4, 4, 10, p.mark);
      }
      r(ctx, 158, 112, 4, 4, p.gateCap);
      r(ctx, 152, 120, 16, 2, p.markBright);
    } else if (level === 7) {
      for (let y = TOP + 12; y < BOTTOM - 8; y += 26) {
        r(ctx, 40, y, 10, 1, p.markBright);
        r(ctx, W - 50, y, 10, 1, p.markBright);
      }
      r(ctx, 158, TOP + 10, 4, 4, p.gateCap);
      r(ctx, 158, BOTTOM - 14, 4, 4, p.gateCap);
    } else if (level === 8) {
      for (let i = 0; i < 5; i += 1) {
        const y = TOP + 16 + i * 38;
        r(ctx, 34, y, 2, 12, p.markBright);
        r(ctx, W - 36, y, 2, 12, p.markBright);
      }
      r(ctx, 156, TOP + 12, 8, 2, p.mark);
      r(ctx, 156, BOTTOM - 14, 8, 2, p.mark);
    } else if (level === 9) {
      for (const cy of [58, 198]) {
        r(ctx, 28, cy, 12, 2, p.markBright);
        r(ctx, W - 40, cy, 12, 2, p.markBright);
      }
      r(ctx, 158, 108, 4, 4, p.gateCap);
      r(ctx, 152, 116, 16, 2, p.markBright);
      r(ctx, 152, 140, 16, 2, p.markBright);
    } else if (level === 10) {
      for (let y = TOP + 14; y < BOTTOM - 10; y += 30) {
        r(ctx, 24, y, 6, 2, p.markBright);
        r(ctx, W - 30, y, 6, 2, p.markBright);
      }
      r(ctx, 158, TOP + 10, 4, 4, p.gateCap);
      r(ctx, 154, BOTTOM - 16, 12, 2, p.markBright);
    } else if (level === 11) {
      for (let y = TOP + 10; y < BOTTOM - 8; y += 20) {
        r(ctx, 160 - 34, y, 12, 2, p.markBright);
        r(ctx, 160 + 22, y, 12, 2, p.markBright);
      }
      r(ctx, 158, TOP + 12, 4, 4, p.gateCap);
      r(ctx, 158, BOTTOM - 16, 4, 4, p.gateCap);
    } else {
      for (const cx of [26, 266]) {
        r(ctx, cx, TOP + 10, 28, 2, p.markBright);
        r(ctx, cx, TOP + 10, 2, 30, p.markBright);
        r(ctx, cx, BOTTOM - 12, 28, 2, p.markBright);
        r(ctx, cx, BOTTOM - 40, 2, 30, p.markBright);
      }
      r(ctx, 156, TOP + 16, 8, 2, p.gateCap);
      r(ctx, 156, BOTTOM - 18, 8, 2, p.gateCap);
      r(ctx, 152, 108, 16, 2, p.mark);
      r(ctx, 152, 146, 16, 2, p.mark);
    }
  }

  function renderCourt(ctx) {
    const cf = currentConfig();
    const p = cf.palette;
    renderBackground(ctx, cf);

    // Small floating barrier segments: short bodies in an otherwise open lane.
    for (const g of gates) {
      const top = g.y - g.half;
      const h = Math.max(2, g.half * 2);
      // Outer glow frame.
      r(ctx, g.x - 2, top - 2, GATE_W + 4, h + 4, p.gateDark);
      // Main body and bright core.
      r(ctx, g.x - 1, top - 1, GATE_W + 2, h + 2, p.gate);
      r(ctx, g.x, top, GATE_W, h, p.gateDark);
      r(ctx, g.x + 1, top + 1, 2, Math.max(1, h - 2), p.gate);
      // Emitter caps top and bottom.
      r(ctx, g.x - 3, top - 3, GATE_W + 6, 2, p.gateCap);
      r(ctx, g.x - 3, top + h + 1, GATE_W + 6, 2, p.gateCap);
      // Travelling energy glint.
      const glint = Math.floor(animTime * 12 + g.x) % Math.max(1, h - 2);
      r(ctx, g.x + 1, top + 1 + glint, 2, 2, p.gateCap);
    }

    // Energy bumpers.
    for (const b of bumpers) {
      const flash = b.flash > 0;
      r(ctx, b.x - 8, b.y - 5, 16, 10, p.bumperDark);
      r(ctx, b.x - 5, b.y - 8, 10, 16, p.bumperDark);
      r(ctx, b.x - 6, b.y - 4, 12, 8, flash ? "#ffffff" : p.bumper);
      r(ctx, b.x - 4, b.y - 6, 8, 12, flash ? "#ffffff" : p.bumper);
      r(ctx, b.x - 3, b.y - 3, 6, 6, flash ? p.bumper : p.ballCore);
      r(ctx, b.x - 1, b.y - 1, 2, 2, "#ffffff");
      if (!flash && Math.sin(animTime * 7 + b.x + b.y) > 0.55) {
        r(ctx, b.x - 1, b.y - 9, 2, 1, p.bumper);
        r(ctx, b.x - 1, b.y + 8, 2, 1, p.bumper);
      }
    }

    // Gravity wells in the Glass Meridian / Obsidian Vault.
    for (const v of vortices) {
      for (let i = 0; i < 3; i += 1) {
        const rad = v.r - i * 8;
        if (rad <= 2) continue;
        for (let k = 0; k < 16; k += 1) {
          const a = (k / 16) * Math.PI * 2 + animTime * (v.dir * 0.9) + i * 0.4;
          r(
            ctx,
            Math.round(v.x + Math.cos(a) * rad),
            Math.round(v.y + Math.sin(a) * rad * 0.8),
            1,
            1,
            i === 0 ? p.accent : p.gateDark
          );
        }
      }
      r(ctx, v.x - 2, v.y - 2, 4, 4, focusTimer > 0 ? p.hudLine : p.gateCap);
    }

    // Refraction sweepers: wide energy bars with emitter tips.
    for (const sw of sweeps) {
      const left = sw.x - sw.w / 2;
      const top = sw.y - sw.h / 2;
      const body = sw.flash > 0 ? "#ffffff" : focusTimer > 0 ? p.gateDark : p.gate;
      r(ctx, left - 1, top - 1, sw.w + 2, sw.h + 2, p.gateDark);
      r(ctx, left, top, sw.w, sw.h, body);
      const segs = Math.max(2, Math.floor(sw.w / 10));
      for (let i = 0; i < segs; i += 1) {
        const sx = left + Math.round((i * sw.w) / segs);
        r(ctx, sx, top + 1, Math.max(2, Math.floor(sw.w / segs) - 2), Math.max(1, sw.h - 2), p.gateCap);
      }
      r(ctx, left - 3, sw.y - 1, 3, 2, p.gateCap);
      r(ctx, left + sw.w, sw.y - 1, 3, 2, p.gateCap);
    }

    // Drifting energy-cell pickups.
    for (const pk of pickups) {
      const st = PICKUP_STYLES[pk.type] || PICKUP_STYLES.CORE;
      if (pk.life < 3 && Math.floor(animTime * 10) % 2 === 0) continue;
      const bob = Math.round(Math.sin(animTime * 4 + pk.x * 0.1) * 1.5);
      const cx = Math.round(pk.x);
      const cy = Math.round(pk.y + bob);
      r(ctx, cx - 7, cy - 4, 14, 8, st.dark);
      r(ctx, cx - 4, cy - 7, 8, 14, st.dark);
      r(ctx, cx - 5, cy - 5, 10, 10, st.color);
      r(ctx, cx - 3, cy - 3, 6, 6, st.dark);
      if (pk.type === "WIDE") {
        r(ctx, cx - 4, cy - 1, 8, 2, st.color);
        r(ctx, cx - 4, cy - 3, 2, 2, st.color);
        r(ctx, cx + 2, cy + 1, 2, 2, st.color);
      } else if (pk.type === "TWIN") {
        r(ctx, cx - 3, cy - 3, 2, 6, st.color);
        r(ctx, cx + 1, cy - 3, 2, 6, st.color);
      } else if (pk.type === "STASIS") {
        r(ctx, cx - 2, cy - 3, 4, 2, st.color);
        r(ctx, cx - 1, cy - 1, 2, 2, st.color);
        r(ctx, cx - 2, cy + 1, 4, 2, st.color);
      } else if (pk.type === "SHIELD") {
        r(ctx, cx - 3, cy - 3, 6, 1, st.color);
        r(ctx, cx - 3, cy + 2, 6, 1, st.color);
        r(ctx, cx - 3, cy - 3, 1, 6, st.color);
        r(ctx, cx + 2, cy - 3, 1, 6, st.color);
        r(ctx, cx - 1, cy - 1, 2, 2, st.color);
      } else if (pk.type === "SURGE") {
        r(ctx, cx - 3, cy - 3, 2, 2, st.color);
        r(ctx, cx + 1, cy - 3, 2, 2, st.color);
        r(ctx, cx - 1, cy - 1, 2, 2, st.color);
        r(ctx, cx - 3, cy + 1, 2, 2, st.color);
        r(ctx, cx + 1, cy + 1, 2, 2, st.color);
      } else if (pk.type === "PRISM") {
        r(ctx, cx - 1, cy - 4, 2, 8, st.color);
        r(ctx, cx - 2, cy - 3, 4, 6, st.color);
        r(ctx, cx - 3, cy - 2, 6, 4, st.color);
        r(ctx, cx - 4, cy - 1, 8, 2, st.color);
        r(ctx, cx - 1, cy - 1, 2, 2, "#ffffff");
      } else {
        r(ctx, cx - 1, cy - 3, 2, 6, st.color);
        r(ctx, cx - 3, cy - 1, 6, 2, st.color);
        r(ctx, cx - 1, cy - 1, 2, 2, "#ffffff");
      }
      txt(ctx, st.label, cx, cy + 9, st.color, 7, "center");
    }

    // Blocking drones.
    for (const d of drones) {
      const dTop = d.y - d.h / 2;
      const body = d.flash > 0 ? "#ffffff" : p.drone;
      r(ctx, d.x, dTop + 3, d.w, d.h - 6, p.droneDark);
      r(ctx, d.x + 1, dTop, d.w - 2, d.h, body);
      r(ctx, d.x + 2, dTop + 3, d.w - 4, 4, "#fff0e8");
      r(ctx, d.x + 3, dTop + 4, 2, 2, "#2a0a0a");
      const thr = Math.floor(animTime * 12 + d.y) % 2;
      if (thr === 0) {
        r(ctx, d.x + 2, dTop - 2, d.w - 4, 2, p.accent);
        r(ctx, d.x + 2, dTop + d.h, d.w - 4, 2, p.accent);
      } else {
        r(ctx, d.x + 2, dTop - 1, d.w - 4, 1, p.accent);
        r(ctx, d.x + 2, dTop + d.h, d.w - 4, 1, p.accent);
      }
    }

    // Twin Pulse spectral paddle.
    if (twinTimer > 0) {
      const gTop = twinY - TWIN_H / 2;
      for (let sy = gTop; sy < gTop + TWIN_H; sy += 6) {
        const seg = Math.min(4, gTop + TWIN_H - sy);
        if (seg > 0) r(ctx, GHOST_X, sy, 3, seg, "#b388ff");
      }
      r(ctx, GHOST_X - 1, gTop - 2, 5, 2, "#e6d6ff");
      r(ctx, GHOST_X - 1, gTop + TWIN_H, 5, 2, "#e6d6ff");
    }

    // Shield barrier behind the player's goal.
    if (shieldCharges > 0) {
      const flash = shieldFlash > 0;
      const col = flash ? "#ffffff" : "#ffd166";
      const col2 = flash ? "#ffd166" : "#8a6410";
      for (let sy = TOP + 4; sy < BOTTOM - 6; sy += 12) {
        const seg = Math.min(8, BOTTOM - 4 - sy);
        r(ctx, SHIELD_X, sy, 4, seg, col2);
        r(ctx, SHIELD_X + 1, sy + 1, 2, Math.max(1, seg - 2), col);
      }
      for (let i = 0; i < shieldCharges; i += 1) {
        r(ctx, SHIELD_X + 1, TOP + 6 + i * 10, 2, 2, "#ffffff");
      }
    }

    // Player paddle (right), expanded by Pulse and Wide Pulse.
    const pPulse = pulseTimer > 0;
    const pHeight = playerPaddleHeight();
    const pTop = playerY - pHeight / 2;
    if (charge >= CHARGE_MIN || chargeFlash > 0) {
      const glow = chargeFlash > 0 ? "#ffe66d" : "#e879f9";
      r(ctx, PLAYER_X - 2, pTop + 2, 2, pHeight - 4, glow);
      r(ctx, PLAYER_X + PADDLE_W, pTop + 2, 2, pHeight - 4, glow);
    }
    if (wideTimer > 0) {
      r(ctx, PLAYER_X - 2, pTop - 2, PADDLE_W + 4, pHeight + 4, p.playerDark);
      r(ctx, PLAYER_X - 1, pTop - 2, PADDLE_W + 2, 2, "#ffd166");
      r(ctx, PLAYER_X - 1, pTop + pHeight, PADDLE_W + 2, 2, "#ffd166");
    }
    if (pPulse) {
      r(ctx, PLAYER_X - 3, pTop - 3, PADDLE_W + 6, pHeight + 6, p.playerDark);
      r(ctx, PLAYER_X - 1, pTop - 1, PADDLE_W + 2, pHeight + 2, p.player);
      r(ctx, PLAYER_X + 2, pTop + 1, 4, pHeight - 2, p.playerLight);
      r(ctx, PLAYER_X - 8, pTop + 4, 3, 8, p.playerLight);
      r(ctx, PLAYER_X - 8, pTop + pHeight - 12, 3, 8, p.playerLight);
    } else {
      r(ctx, PLAYER_X, pTop, PADDLE_W, pHeight, p.playerDark);
      r(ctx, PLAYER_X + 1, pTop + 2, 5, pHeight - 4, p.player);
      r(ctx, PLAYER_X + 3, pTop + 5, 2, pHeight - 10, p.playerLight);
    }

    // Focus lock ring around the player paddle.
    if (focusTimer > 0) {
      const fr = 22 + Math.round(Math.sin(animTime * 16) * 2);
      for (let k = 0; k < 18; k += 1) {
        const a = (k / 18) * Math.PI * 2 + animTime * 2;
        r(
          ctx,
          Math.round(PLAYER_X + Math.cos(a) * fr),
          Math.round(playerY + Math.sin(a) * fr * 1.35),
          2,
          2,
          k % 2 === 0 ? "#9ff3e4" : p.playerLight
        );
      }
    }

    // Left paddle: CPU in 1P, P2 in local 2P versus.
    if (twoPlayer) {
      const p2Pulse = p2PulseTimer > 0;
      const p2Height = p2PaddleHeight();
      const cTop = p2Y - p2Height / 2;
      if (p2Charge >= CHARGE_MIN || p2ChargeFlash > 0) {
        const glow = p2ChargeFlash > 0 ? "#ffe66d" : "#e879f9";
        r(ctx, CPU_X - 2, cTop + 2, 2, p2Height - 4, glow);
        r(ctx, CPU_X + PADDLE_W, cTop + 2, 2, p2Height - 4, glow);
      }
      if (p2Pulse) {
        r(ctx, CPU_X - 3, cTop - 3, PADDLE_W + 6, p2Height + 6, p.cpuDark);
        r(ctx, CPU_X - 1, cTop - 1, PADDLE_W + 2, p2Height + 2, p.cpu);
        r(ctx, CPU_X + 2, cTop + 1, 4, p2Height - 2, p.cpuLight);
        r(ctx, CPU_X + PADDLE_W + 5, cTop + 4, 3, 8, p.cpuLight);
        r(ctx, CPU_X + PADDLE_W + 5, cTop + p2Height - 12, 3, 8, p.cpuLight);
      } else {
        r(ctx, CPU_X, cTop, PADDLE_W, p2Height, p.cpuDark);
        r(ctx, CPU_X + 2, cTop + 2, 5, p2Height - 4, p.cpu);
        r(ctx, CPU_X + 3, cTop + 5, 2, p2Height - 10, p.cpuLight);
      }
      if (focusTimer > 0) {
        const fr = 22 + Math.round(Math.sin(animTime * 16 + 1) * 2);
        for (let k = 0; k < 18; k += 1) {
          const a = (k / 18) * Math.PI * 2 - animTime * 2;
          r(
            ctx,
            Math.round(CPU_X + PADDLE_W / 2 + Math.cos(a) * fr),
            Math.round(p2Y + Math.sin(a) * fr * 1.35),
            2,
            2,
            k % 2 === 0 ? "#9ff3e4" : p.cpuLight
          );
        }
      }
    } else {
      // CPU paddle (left), glowing on ACE smash.
      const cTop = cpuY - PADDLE_H / 2;
      const smashing = cpuSmashTimer > 0;
      if (smashing) {
        r(ctx, CPU_X - 3, cTop - 3, PADDLE_W + 6, PADDLE_H + 6, "#6b0f1e");
        r(ctx, CPU_X - 5, cTop + 8, 2, 8, p.cpuLight);
        r(ctx, CPU_X - 5, cTop + PADDLE_H - 16, 2, 8, p.cpuLight);
      }
      r(ctx, CPU_X, cTop, PADDLE_W, PADDLE_H, p.cpuDark);
      r(ctx, CPU_X + 2, cTop + 2, 5, PADDLE_H - 4, smashing ? "#fff3f5" : p.cpu);
      r(ctx, CPU_X + 3, cTop + 5, 2, PADDLE_H - 10, smashing ? p.cpu : p.cpuLight);
    }

    // Energy ball (or serve charge).
    if (serveTimer > 0 || phase === "intro" || phase === "clear") {
      const charge = 1 + Math.round((Math.sin(animTime * 12) + 1) * 1.5);
      r(ctx, ball.x - 4 - charge, ball.y - 2, 8 + charge * 2, 4, p.ballDark);
      r(ctx, ball.x - 2, ball.y - 4 - charge, 4, 8 + charge * 2, p.ballDark);
      r(ctx, ball.x - 4, ball.y - 4, 8, 8, p.ball);
      r(ctx, ball.x - 2, ball.y - 2, 4, 4, p.ballCore);
    } else {
      const len = Math.hypot(ball.vx, ball.vy) || 1;
      const nx = ball.vx / len;
      const ny = ball.vy / len;
      const hot = smashShotTimer > 0;
      for (let i = 1; i <= 3; i += 1) {
        const tx = ball.x - nx * i * 7;
        const ty = ball.y - ny * i * 7;
        const s = 4 - i;
        const col = hot ? (i === 1 ? p.cpu : "#4a1020") : i === 1 ? p.ballDark : p.gateDark;
        r(ctx, tx - s / 2, ty - s / 2, s, s, col);
      }
      if (slowTimer > 0) {
        r(ctx, ball.x - 7, ball.y - 1, 2, 2, "#6cc8ff");
        r(ctx, ball.x + 5, ball.y - 1, 2, 2, "#6cc8ff");
        r(ctx, ball.x - 1, ball.y - 7, 2, 2, "#6cc8ff");
        r(ctx, ball.x - 1, ball.y + 5, 2, 2, "#6cc8ff");
      }
      r(ctx, ball.x - 4, ball.y - 2, 8, 4, hot ? p.cpu : p.ball);
      r(ctx, ball.x - 2, ball.y - 4, 4, 8, hot ? p.cpu : p.ball);
      r(ctx, ball.x - 3, ball.y - 3, 6, 6, p.ballCore);
      r(ctx, ball.x - 1, ball.y - 1, 2, 2, p.ballWhite);
    }
  }

  function activeEffectBadges() {
    const list = [];
    if (wideTimer > 0) list.push({ text: `WIDE ${Math.ceil(wideTimer)}`, color: "#3df2c8" });
    if (twinTimer > 0) list.push({ text: `TWIN ${Math.ceil(twinTimer)}`, color: "#b388ff" });
    if (slowTimer > 0) list.push({ text: `SLOW ${Math.ceil(slowTimer)}`, color: "#6cc8ff" });
    if (surgeTimer > 0) list.push({ text: `x2 ${Math.ceil(surgeTimer)}`, color: "#ff5d8f" });
    if (shieldCharges > 0) list.push({ text: `SHLD ${shieldCharges}`, color: "#ffd166" });
    if (focusTimer > 0) list.push({ text: `LOCK ${Math.ceil(focusTimer)}`, color: "#9ff3e4" });
    return list;
  }

  function renderHud(ctx) {
    const cf = currentConfig();
    const p = cf.palette;
    if (twoPlayer) {
      r(ctx, 0, 0, W, 26, p.hudBg);
      r(ctx, 0, 25, W, 1, p.hudLine);
      txt(ctx, `P2 ${cpuScore}`, 10, 4, p.cpu, 10, "left");
      txt(ctx, `P1 ${playerScore}`, W - 10, 4, p.player, 10, "right");
      // 2P VERSUS badge.
      const badgeW = 68;
      const badgeX = Math.round(W / 2 - badgeW / 2);
      r(ctx, badgeX, 3, badgeW, 11, "#0b1a24");
      r(ctx, badgeX, 3, badgeW, 1, "#ffd166");
      r(ctx, badgeX, 13, badgeW, 1, "#ffd166");
      r(ctx, badgeX, 3, 1, 11, "#ffd166");
      r(ctx, badgeX + badgeW - 1, 3, 1, 11, "#ffd166");
      txt(ctx, "2P VERSUS", W / 2, 5, "#ffe66d", 7, "center");

      // P2 meters (left).
      const p2ChargeReady = p2Charge >= CHARGE_MIN;
      txt(ctx, "CHG", 10, 16, p2ChargeReady ? "#ffe66d" : p.wallEdge, 7, "left");
      r(ctx, 25, 14, 28, 8, p.hudLine);
      if (p2Charge > 0) {
        const cw = Math.max(1, Math.round(26 * p2Charge));
        r(ctx, 26, 15, cw, 6, p2Charge >= 1 ? "#ffe66d" : "#e879f9");
      }
      const p2Ready = p2PulseCooldown <= 0 && p2PulseTimer <= 0;
      txt(ctx, "PULSE", 57, 16, p2Ready ? p.cpu : p.wallEdge, 7, "left");
      const p2MeterW = 32;
      const p2MeterX = 86;
      r(ctx, p2MeterX - 1, 14, p2MeterW + 2, 8, p.hudLine);
      if (p2PulseTimer > 0) {
        r(ctx, p2MeterX, 15, p2MeterW, 6, "#ffd166");
      } else if (p2PulseCooldown > 0) {
        r(ctx, p2MeterX, 15, p2MeterW * (1 - p2PulseCooldown / 0.95), 6, p.gate);
      } else {
        r(ctx, p2MeterX, 15, p2MeterW, 6, p.cpu);
      }

      txt(
        ctx,
        `W${cf.world}-${cf.stage} TO ${cf.target}`,
        W / 2,
        16,
        focusTimer > 0 ? "#9ff3e4" : p.accent,
        7,
        "center"
      );

      // P1 meters (right, same positions as 1P).
      const chargeReady = charge >= CHARGE_MIN;
      txt(ctx, "CHG", 198, 16, chargeReady ? "#ffe66d" : p.wallEdge, 7, "right");
      r(ctx, 201, 14, 34, 8, p.hudLine);
      if (charge > 0) {
        const cw = Math.max(1, Math.round(32 * charge));
        r(ctx, 202, 15, cw, 6, charge >= 1 ? "#ffe66d" : "#e879f9");
      }
      const ready = pulseCooldown <= 0 && pulseTimer <= 0;
      txt(ctx, "PULSE", 258, 16, ready ? p.accent : p.wallEdge, 7, "right");
      const meterW = 44;
      const meterX = 262;
      r(ctx, meterX - 1, 14, meterW + 2, 8, p.hudLine);
      if (pulseTimer > 0) {
        r(ctx, meterX, 15, meterW, 6, "#ffd166");
      } else if (pulseCooldown > 0) {
        r(ctx, meterX, 15, meterW * (1 - pulseCooldown / 0.95), 6, p.gate);
      } else {
        r(ctx, meterX, 15, meterW, 6, p.player);
      }
      return;
    }
    r(ctx, 0, 0, W, 26, p.hudBg);
    r(ctx, 0, 25, W, 1, p.hudLine);
    txt(ctx, `YOU ${playerScore}`, 10, 4, p.player, 10, "left");
    txt(
      ctx,
      `${tierLabelForCycle(cycle)} CYCLE ${cycle} - W${cf.world}-${cf.stage} ${cf.short}`,
      W / 2,
      5,
      cycle > 1 ? "#ffe66d" : p.accent,
      8,
      "center"
    );
    txt(ctx, `${cf.cpuShort} ${cpuScore}`, W - 10, 4, p.cpu, 10, "right");

    // Retry core pips.
    for (let i = 0; i < 3; i += 1) {
      const filled = i < lives;
      const col = filled ? (lives === 1 ? "#ff5d5d" : "#ffd166") : p.hudLine;
      r(ctx, 10 + i * 8, 16, 5, 5, col);
    }

    // Active bonus badges.
    let bx = 40;
    for (const badge of activeEffectBadges()) {
      const bw = Math.max(24, badge.text.length * 5 + 6);
      if (bx + bw > 182) break;
      r(ctx, bx, 15, bw, 8, "#0b1a24");
      r(ctx, bx, 15, 1, 8, badge.color);
      txt(ctx, badge.text, bx + 4, 16, badge.color, 7, "left");
      bx += bw + 3;
    }

    // Charge meter (X).
    const chargeReady = charge >= CHARGE_MIN;
    txt(ctx, "CHG", 198, 16, chargeReady ? "#ffe66d" : p.wallEdge, 7, "right");
    r(ctx, 201, 14, 34, 8, p.hudLine);
    if (charge > 0) {
      const cw = Math.max(1, Math.round(32 * charge));
      r(ctx, 202, 15, cw, 6, charge >= 1 ? "#ffe66d" : "#e879f9");
    }

    // Pulse meter.
    const ready = pulseCooldown <= 0 && pulseTimer <= 0;
    txt(ctx, "PULSE", 258, 16, ready ? p.accent : p.wallEdge, 7, "right");
    const meterW = 44;
    const meterX = 262;
    r(ctx, meterX - 1, 14, meterW + 2, 8, p.hudLine);
    if (pulseTimer > 0) {
      r(ctx, meterX, 15, meterW, 6, "#ffd166");
    } else if (pulseCooldown > 0) {
      const maxCd = twinTimer > 0 ? 0.45 : 0.95;
      r(ctx, meterX, 15, meterW * (1 - pulseCooldown / maxCd), 6, p.gate);
    } else {
      r(ctx, meterX, 15, meterW, 6, p.player);
    }
  }

  function renderBanner(ctx) {
    const p = currentConfig().palette;
    const x = 28;
    const y = 72;
    const w = 264;
    const h = 92;
    r(ctx, x - 2, y - 2, w + 4, h + 4, "#02050a");
    r(ctx, x, y, w, h, "#060a14");
    r(ctx, x, y, w, 1, bannerColor);
    r(ctx, x, y + h - 1, w, 1, bannerColor);
    r(ctx, x, y, 1, h, bannerColor);
    r(ctx, x + w - 1, y, 1, h, bannerColor);
    r(ctx, x + 10, y + 18, w - 20, 1, p.hudLine);

    txt(ctx, bannerKicker, W / 2, y + 8, "#ffd166", 8, "center");
    pixelText(ctx, bannerTitle, W / 2, y + 24, 2, [bannerColor], "#02050a");
    txt(ctx, bannerSub, W / 2, y + 45, "#d7e3ff", 8, "center");
    txt(ctx, bannerSub2, W / 2, y + 58, bannerColor, 8, "center");
    const prompt =
      bannerPrompt || (phase === "intro" ? "GET READY - A SKIPS" : "NEXT STAGE LOADING");
    txt(ctx, prompt, W / 2, y + 73, p.accent, 8, "center");
  }

  function renderWorldClearCard(ctx) {
    const cf = currentConfig();
    const wc = WORLD_CLEAR_INFO[cf.world] || WORLD_CLEAR_INFO[1];
    const next = LEVELS[level] || LEVELS[0];
    const accent = wc.color || "#ffd166";
    const kicker =
      cycle > 1 ? `CYCLE ${cycle} - WORLD ${cf.world} CLEAR` : wc.kicker;
    // Keep the playfield visible behind a dimmed backdrop + framed card.
    ctx.fillStyle = "rgba(4,7,15,0.78)";
    ctx.fillRect(0, 0, W, H);
    r(ctx, 20, 30, 280, 180, "#060a14");
    r(ctx, 20, 30, 280, 2, accent);
    r(ctx, 20, 208, 280, 2, accent);
    r(ctx, 20, 30, 2, 180, accent);
    r(ctx, 298, 30, 2, 180, accent);
    txt(ctx, kicker, W / 2, 40, "#7ce9ff", 8, "center");
    pixelText(ctx, wc.title, W / 2, 56, 2, [accent], "#02050a");
    txt(ctx, wc.line1, W / 2, 86, "#d7e3ff", 8, "center");
    txt(ctx, wc.line2, W / 2, 98, "#7ce9ff", 8, "center");
    txt(ctx, bannerSub, W / 2, 116, "#ffe66d", 8, "center");
    if (cycle > 1) {
      txt(ctx, `CYCLE ${cycle} - WORLD ${cf.world} CLEARED`, W / 2, 130, "#9ff3e4", 7, "center");
    }
    const nextLine = `WORLD ${next.world}: ${next.worldName} - NEXT: ${next.stageName} (VS ${next.cpuName})`;
    txt(ctx, nextLine, W / 2, 146, accent, nextLine.length > 54 ? 7 : 8, "center");
    txt(ctx, wc.flavor, W / 2, 162, "#9fb7d9", 8, "center");
    const blink = Math.floor(animTime * 2.4) % 2 === 0;
    txt(
      ctx,
      "PRESS A / B TO CONTINUE",
      W / 2,
      182,
      blink ? "#ffe66d" : "#9ff3e4",
      8,
      "center"
    );
    txt(ctx, `PULSE COURT - W${cf.world}-${cf.stage}`, W / 2, 198, "#4e6a94", 8, "center");
  }

  function renderEndPanel(ctx) {
    const cf = currentConfig();
    const p = cf.palette;
    r(ctx, 0, 0, W, H, "#04070f");
    r(ctx, 0, 0, W, 2, "#12304f");
    r(ctx, 0, H - 2, W, 2, "#12304f");
    r(ctx, 0, 0, 2, H, "#12304f");
    r(ctx, W - 2, 0, 2, H, "#12304f");

    if (twoPlayer || clearKind === "duel") {
      const p1Won = state === "won";
      const frame = p1Won ? p.player : p.cpu;
      r(ctx, 22, 38, 276, 164, "#060a14");
      r(ctx, 22, 38, 276, 2, frame);
      r(ctx, 22, 200, 276, 2, frame);
      r(ctx, 22, 38, 2, 164, frame);
      r(ctx, 296, 38, 2, 164, frame);
      txt(
        ctx,
        p1Won ? "2P VERSUS - P1 VICTORY" : "2P VERSUS - P2 VICTORY",
        W / 2,
        46,
        p1Won ? "#ffe66d" : "#ff8a9a",
        8,
        "center"
      );
      pixelText(ctx, p1Won ? "P1 WINS" : "P2 WINS", W / 2, 62, 3, [frame], "#02050a");
      txt(
        ctx,
        p1Won ? `P1 ${playerScore} - P2 ${cpuScore}` : `P2 ${cpuScore} - P1 ${playerScore}`,
        W / 2,
        93,
        "#ffe66d",
        12,
        "center"
      );
      txt(ctx, `FIRST TO ${cf.target} - ${cf.name}`, W / 2, 114, "#d7e3ff", 8, "center");
      txt(ctx, `W${cf.world}-${cf.stage} ${cf.worldName}`, W / 2, 128, p.accent, 8, "center");
      txt(
        ctx,
        p1Won ? "P1 TAKES THE COURT. P2 YIELDS THE PULSE." : "P2 TAKES THE COURT. P1 YIELDS THE PULSE.",
        W / 2,
        146,
        "#9fb7d9",
        8,
        "center"
      );
      txt(ctx, `P1 ${playerScore}  /  P2 ${cpuScore}`, W / 2, 164, "#ffe66d", 8, "center");
      txt(ctx, "PULSE COURT - 2P VERSUS", W / 2, 190, "#4e6a94", 8, "center");
      return;
    }

    const won = state === "won";
    const frame = won ? "#ffb703" : "#ff5d6e";
    r(ctx, 22, 38, 276, 164, "#060a14");
    r(ctx, 22, 38, 276, 2, frame);
    r(ctx, 22, 200, 276, 2, frame);
    r(ctx, 22, 38, 2, 164, frame);
    r(ctx, 296, 38, 2, 164, frame);

    txt(
      ctx,
      won ? "PULSE COURT GRAND CHAMPION" : "RUN OVER",
      W / 2,
      48,
      won ? "#ffd166" : "#ff8a9a",
      8,
      "center"
    );
    pixelText(
      ctx,
      won ? "OBSIDIAN CROWN" : "CORES OUT",
      W / 2,
      64,
      2,
      [frame],
      "#02050a"
    );
    if (won) {
      const crownAward = Math.round(CROWN_BONUS * tuning.scoreMul);
      txt(ctx, "VANTA yields the Obsidian Crown. Four courts unite!", W / 2, 96, "#d7e3ff", 8, "center");
      txt(ctx, `CROWN REWARD +${crownAward} - OBSIDIAN SEAL EARNED`, W / 2, 108, "#e879f9", 8, "center");
      txt(ctx, `FINAL SCORE ${Math.floor(score)}`, W / 2, 126, "#ffe66d", 12, "center");
      txt(ctx, `${stagesCleared} STAGES CLEARED - ${bonusPoints} BONUS PTS`, W / 2, 146, "#9fb7d9", 8, "center");
      txt(
        ctx,
        `CYCLE ${cycle} CLEARED - NEXT: CYCLE ${nextCycle(cycle)}`,
        W / 2,
        166,
        "#3df2c8",
        8,
        "center"
      );
    } else {
      txt(ctx, `${cf.cpuName} claims the ${cf.name}.`, W / 2, 96, "#d7e3ff", 8, "center");
      txt(ctx, "The league crown slips into the dark...", W / 2, 108, "#9fb7d9", 8, "center");
      txt(ctx, `FINAL SCORE ${Math.floor(score)}`, W / 2, 126, "#ffe66d", 12, "center");
      txt(ctx, "Recharge your retry cores and rally again.", W / 2, 146, "#9fb7d9", 8, "center");
      txt(
        ctx,
        `CYCLE ${cycle} - REACHED W${cf.world}-${cf.stage} ${cf.name} - STAGE ${level}/${levels}`,
        W / 2,
        166,
        p.accent,
        8,
        "center"
      );
    }
    txt(ctx, "PULSE COURT", W / 2, 190, "#4e6a94", 8, "center");
  }

  function impactShake() {
    if (impactTimer <= 0) return { x: 0, y: 0 };
    const elapsed = impactTotal - impactTimer;
    if (elapsed >= HITSTOP_TIME) return { x: 0, y: 0 };
    const amp = Math.max(1, Math.ceil((1 - elapsed / HITSTOP_TIME) * 3));
    return {
      x: Math.round(Math.sin(animTime * 95) * amp),
      y: Math.round(Math.cos(animTime * 71) * amp),
    };
  }

  function renderImpact(ctx, cf) {
    if (impactTimer <= 0) return;
    const p = cf.palette;
    const elapsed = impactTotal - impactTimer;
    const prog = clamp(elapsed / impactTotal, 0, 1);
    // Hit-stop flash over the court for the first ~0.2s.
    if (elapsed < HITSTOP_TIME) {
      const a = (1 - elapsed / HITSTOP_TIME) * 0.5;
      ctx.fillStyle = `rgba(255,250,225,${a.toFixed(3)})`;
      ctx.fillRect(0, TOP, W, BOTTOM - TOP);
    }
    // Expanding pixel shock rings at the goal / paddle impact.
    const rad = Math.round(6 + prog * 34);
    r(ctx, impactX - rad, impactY - 1, rad * 2, 2, impactColor);
    r(ctx, impactX - 1, impactY - rad, 2, rad * 2, impactColor);
    if (prog < 0.8) {
      const rad2 = Math.max(2, Math.round(rad * 0.55));
      r(ctx, impactX - rad2, impactY - 1, rad2 * 2, 2, p.ballWhite);
      r(ctx, impactX - 1, impactY - rad2, 2, rad2 * 2, p.ballWhite);
    }
    // Deterministic ball-shard burst.
    for (let i = 0; i < 10; i += 1) {
      const ang = i * ((Math.PI * 2) / 10) + 0.35;
      const spd = 26 + (i % 3) * 14;
      const fx = Math.round(impactX + Math.cos(ang) * spd * elapsed);
      const fy = Math.round(
        impactY + Math.sin(ang) * spd * elapsed + 18 * elapsed * elapsed
      );
      const s = i % 2 === 0 ? 3 : 2;
      const col = i % 3 === 0 ? p.ballCore : i % 3 === 1 ? p.ballWhite : impactColor;
      r(ctx, fx - s / 2, fy - s / 2, s, s, col);
    }
    if (prog < 0.5) {
      const cr = Math.round(4 * (1 - prog * 2)) + 2;
      r(ctx, impactX - cr, impactY - cr, cr * 2, cr * 2, p.ballWhite);
    }
  }

  function renderPointBeat(ctx) {
    const cf = currentConfig();
    const p = cf.palette;
    const x = 24;
    const y = 84;
    const w = 272;
    const h = 84;
    r(ctx, x - 2, y - 2, w + 4, h + 4, "#02050a");
    r(ctx, x, y, w, h, "#060a14");
    r(ctx, x, y, w, 1, pointColor);
    r(ctx, x, y + h - 1, w, 1, pointColor);
    r(ctx, x, y, 1, h, pointColor);
    r(ctx, x + w - 1, y, 1, h, pointColor);
    pixelText(ctx, pointTitle, W / 2, y + 11, 2, [pointColor], "#02050a");
    txt(ctx, pointLine1, W / 2, y + 35, "#d7e3ff", 8, "center");
    txt(ctx, pointLine2, W / 2, y + 50, pointColor, 8, "center");
    r(ctx, x + 14, y + 68, w - 28, 5, p.hudLine);
    const frac = clamp(pointTimer / Math.max(0.001, pointTotal), 0, 1);
    r(
      ctx,
      x + 15,
      y + 69,
      Math.max(1, Math.round((w - 30) * frac)),
      3,
      pointColor
    );
  }

  function renderDefeatBeat(ctx) {
    const cf = currentConfig();
    const p = cf.palette;
    const x = 18;
    const y = 80;
    const w = 284;
    const h = 94;
    r(ctx, x - 2, y - 2, w + 4, h + 4, "#02050a");
    r(ctx, x, y, w, h, "#060a14");
    r(ctx, x, y, w, 1, defeatColor);
    r(ctx, x, y + h - 1, w, 1, defeatColor);
    r(ctx, x, y, 1, h, defeatColor);
    r(ctx, x + w - 1, y, 1, h, defeatColor);
    pixelText(ctx, defeatTitle, W / 2, y + 10, 2, [defeatColor], "#02050a");
    txt(ctx, defeatLine1, W / 2, y + 34, "#d7e3ff", 8, "center");
    txt(ctx, defeatLine2, W / 2, y + 48, "#9fb7d9", 8, "center");
    r(ctx, x + 16, y + 65, w - 32, 5, p.hudLine);
    const frac = clamp(defeatTimer / Math.max(0.001, defeatTotal), 0, 1);
    r(ctx, x + 17, y + 66, Math.max(1, Math.round((w - 34) * frac)), 3, defeatColor);
    txt(
      ctx,
      twoPlayer || clearKind === "duel" ? "2P VERSUS - DUEL COMPLETE" : "CORE SIGNAL LOST - RALLY ENDS",
      W / 2,
      y + 76,
      p.accent,
      8,
      "center"
    );
  }

  function renderCompleteCard(ctx) {
    const cf = currentConfig();
    const p = cf.palette;
    const elapsed = completeTotal - completeTimer;
    const nextC = nextCycle(cycle);
    // Keep the Obsidian Throne playfield visible behind the ending card.
    ctx.fillStyle = "rgba(4,7,15,0.74)";
    ctx.fillRect(0, 0, W, H);
    // Deterministic victory cascade.
    for (let i = 0; i < 48; i += 1) {
      const spd = 22 + (i % 6) * 13;
      const cx = (i * 53 + 17) % W;
      const cy = Math.floor((elapsed * spd + i * 31) % (H + 12)) - 6;
      const col =
        i % 4 === 0 ? "#ffd166" : i % 4 === 1 ? "#ff5d8f" : i % 4 === 2 ? "#3df2c8" : "#ff8a4c";
      const sz = i % 7 === 0 ? 3 : 2;
      r(ctx, cx, cy, sz, sz, col);
    }
    r(ctx, 14, 22, 292, 196, "#060a14");
    r(ctx, 14, 22, 292, 2, "#ffd166");
    r(ctx, 14, 216, 292, 2, "#ff5d8f");
    r(ctx, 14, 22, 2, 196, "#ffd166");
    r(ctx, 304, 22, 2, 196, "#ff5d8f");
    txt(
      ctx,
      cycle > 1
        ? `CYCLE ${cycle} COMPLETE - OBSIDIAN VAULT`
        : "CAMPAIGN COMPLETE - OBSIDIAN VAULT",
      W / 2,
      29,
      "#7ce9ff",
      8,
      "center"
    );
    pixelText(
      ctx,
      "GRAND CHAMPION",
      W / 2,
      45,
      2,
      ["#ffd166", "#ffe66d", "#ffd166", "#ff8a4c", "#ff5d8f", "#e879f9", "#b388ff"],
      "#02050a"
    );
    txt(ctx, "VANTA yields the Obsidian Crown. All four courts unite,", W / 2, 77, "#d7e3ff", 8, "center");
    txt(ctx, "and the Meridian signal opens the path to new Cycles.", W / 2, 89, "#9fb7d9", 8, "center");
    r(ctx, 28, 105, 264, 54, "#0a1020");
    r(ctx, 28, 105, 264, 1, p.hudLine);
    r(ctx, 28, 158, 264, 1, p.hudLine);
    txt(
      ctx,
      `SCORE ${Math.floor(score)} - STAGES ${stagesCleared}/${levels}`,
      W / 2,
      111,
      "#ffe66d",
      8,
      "center"
    );
    txt(
      ctx,
      `PICKUPS ${pickupsCollected} - BONUS ${bonusPoints}`,
      W / 2,
      125,
      "#d7e3ff",
      8,
      "center"
    );
    txt(ctx, `OBSIDIAN CROWN REWARD +${completeCrownAward}`, W / 2, 139, "#e879f9", 8, "center");
    txt(
      ctx,
      `CYCLE ${cycle} CLEAR - NEXT: CYCLE ${nextC}`,
      W / 2,
      168,
      "#3df2c8",
      10,
      "center"
    );
    if (elapsed >= COMPLETE_SKIP_DELAY) {
      const blink = Math.floor(animTime * 2.4) % 2 === 0;
      txt(ctx, "PRESS A / B TO CONTINUE", W / 2, 187, blink ? "#ffe66d" : "#9ff3e4", 8, "center");
    } else {
      txt(ctx, "CROWN SECURED - EPILOGUE", W / 2, 187, "#4e6a94", 8, "center");
    }
    txt(ctx, "PULSE COURT - CAMPAIGN ENDING", W / 2, 203, "#4e6a94", 8, "center");
    if (elapsed < HITSTOP_TIME) {
      const a = (1 - elapsed / HITSTOP_TIME) * 0.45;
      ctx.fillStyle = `rgba(255,230,109,${a.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  function renderToast(ctx) {
    if (toastTimer <= 0 || !toastText) return;
    const tw = Math.max(60, Math.round(toastText.length * 5.2 + 16));
    const tx = Math.round(W / 2 - tw / 2);
    r(ctx, tx, 204, tw, 13, "#04101a");
    r(ctx, tx, 204, tw, 1, toastColor);
    txt(ctx, toastText, W / 2, 207, toastColor, 8, "center");
  }

  function render(ctx, alpha) {
    if (!ctx) return;
    // alpha is accepted for the Wave 3 render(ctx, alpha) contract; no state changes.
    void alpha;
    if (state === "title") {
      renderTitle(ctx);
      return;
    }
    const cf = currentConfig();
    const shake = impactShake();
    const canShake =
      (shake.x !== 0 || shake.y !== 0) &&
      typeof ctx.save === "function" &&
      typeof ctx.translate === "function" &&
      typeof ctx.restore === "function";
    if (canShake) {
      r(ctx, 0, 0, W, H, "#04070f");
      ctx.save();
      ctx.translate(shake.x, shake.y);
    }
    renderCourt(ctx);
    renderHud(ctx);
    if (canShake) ctx.restore();
    if (state === "won" || state === "over") {
      renderEndPanel(ctx);
      return;
    }
    if (phase === "point") {
      renderPointBeat(ctx);
    } else if (phase === "defeat") {
      renderDefeatBeat(ctx);
    } else if (phase === "complete") {
      renderCompleteCard(ctx);
    } else if (phase === "clear" && clearKind === "world") {
      renderWorldClearCard(ctx);
    } else if (phase === "intro" || phase === "clear") {
      renderBanner(ctx);
    }
    renderImpact(ctx, cf);
    renderToast(ctx);
  }

  function buildLabel() {
    const cyclePrefix = cycle > 1 ? `C${cycle} ` : "";
    if (state === "title") {
      const titleCycle = displayCycle();
      const base =
        titleCycle > 1
          ? `${tierLabelForCycle(titleCycle)} CYCLE ${titleCycle} - ORBITAL PULSE LEAGUE`
          : "ORBITAL PULSE LEAGUE";
      return twoPlayer ? `${base} - 2P VERSUS` : base;
    }
    if (twoPlayer || clearKind === "duel") {
      const cf = currentConfig();
      if (state === "won") return "2P P1 WINS";
      if (state === "over") return "2P P2 WINS";
      if (phase === "intro") return `2P W${cf.world}-${cf.stage} ${cf.short} READY`;
      if (phase === "point") return `2P ${pointTitle}`;
      if (phase === "clear") return `2P P1 ${playerScore}-${cpuScore} CLEAR`;
      if (phase === "defeat") return `2P P2 ${cpuScore}-${playerScore} WINS`;
      return `2P W${cf.world}-${cf.stage} P1 ${playerScore}-${cpuScore} P2`;
    }
    if (state === "won") return `${cyclePrefix}GRAND CHAMPION`;
    if (state === "over") return `${cyclePrefix}CORES DEPLETED`;
    const cf = currentConfig();
    if (phase === "intro") return `${cyclePrefix}W${cf.world}-${cf.stage} ${cf.short} READY`;
    if (phase === "point") return `${cyclePrefix}${pointTitle}`;
    if (phase === "clear") return `${cyclePrefix}W${cf.world}-${cf.stage} ${cf.short} CLEAR`;
    if (phase === "defeat") return `${cyclePrefix}MATCH LOST`;
    if (phase === "complete") return `${cyclePrefix}OBSIDIAN CROWN`;
    return `${cyclePrefix}W${cf.world}-${cf.stage} ${cf.short} ${playerScore}-${cpuScore}`;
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
      update(input, dt);
    },
    render,
    getCheckpoint() {
      return getCheckpoint();
    },
    getState() {
      const cf = currentConfig();
      const stateCycle = displayCycle();
      const tierKey = tierKeyForCycle(stateCycle);
      const isVersus = twoPlayer || clearKind === "duel";
      return {
        state,
        mode: isVersus ? "2p" : "1p",
        players: isVersus ? 2 : 1,
        twoPlayer: isVersus,
        p1Score: playerScore,
        p2Score: cpuScore,
        score: Math.floor(score),
        level,
        levels,
        world: cf.world,
        stage: cf.stage,
        worldName: cf.worldName,
        stageName: cf.stageName,
        cycle: stateCycle,
        tier: tierKey,
        tierKey,
        tierLabel: tierLabelForCycle(stateCycle),
        lives,
        time: Number(runTime.toFixed(1)),
        label: buildLabel(),
        message,
      };
    },
  };
}
