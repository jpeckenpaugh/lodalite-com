// LDL-003 Orbital Defense — Helios Mandate.
// D-pad strafes/nudges the interceptor, A fires, B wards (World 2+),
// X focuses a piercing lance (World 3+) and Y releases Surge overdrive
// (World 4). Full campaign: 4 worlds x 3 stages (12 stages).
// W1 Helios Perimeter (Dock Ring, Relay Belt, Core Reactor),
// W2 Kestrel Corridor (Kestrel Drift, Tender Run, Lockjaw),
// W3 Halcyon Yard / RECLAIM (Drydock, Foundry Line, Harvest Works),
// W4 Cinder Forge / DETER (Slag Veil, Marshal's Gate, Forge Heart).
import { BUTTON_BITS } from "../../shared/protocol.js";
import { createRng } from "../engine/rng.js";
import {
  TIERS,
  TIER_KEYS,
  ascendStartCycle,
  cycleTuning,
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
const TOP_HUD = 24;
const BASE_LINE = 196;
const LEVEL_COUNT = 12;
const WORLD_NAMES = {
  1: "HELIOS PERIMETER",
  2: "KESTREL CORRIDOR",
  3: "HALCYON YARD",
  4: "CINDER FORGE",
};

const SHIP_MIN_X = 16;
const SHIP_MAX_X = 304;
const SHIP_MIN_Y = 170;
const SHIP_MAX_Y = 200;
const SHIP_SPEED_X = 156;
const SHIP_SPEED_Y = 108;
const BASE_FIRE_CD = 0.24;
const RAPID_FIRE_CD = 0.095;
const BULLET_SPEED = 330;

const START_LIVES = 3;
const MAX_LIVES = 5;
const SHIELD_TIME = 8;
const RAPID_TIME = 8;
const TWIN_TIME = 9;
const X2_TIME = 10;
const FOCUS_FIRE_CD = 0.48;
const FOCUS_PIERCE = 2;
const SURGE_TIME = 6;
const SURGE_MAX = 100;
const CLEAR_TIME = 2.6;
const CLEAR_SKIP_DELAY = 0.4;
const WORLD_CLEAR_TIME = 4.0;
const WORLD_CLEAR_SKIP_DELAY = 0.4;
const CAMPAIGN_CLEAR_TIME = 3.4;
const CAMPAIGN_CLEAR_SKIP_DELAY = 0.8;
const HIT_BEAT_TIME = 0.85;
const DYING_BEAT_TIME = 1.7;
const HITSTOP_TIME = 0.2;
const INTRO_BANNER_TIME = 1.3;

const CLEAR_STORIES = {
  "1-1": "Dock Ring drones scattered. Convoy lanes reopen.",
  "1-2": "Relay Belt cruisers broken. Outpost comms restored.",
  "1-3": "Cinder Carrier down. Core Reactor secured.",
  "2-1": "Kestrel Drift swept. Evacuation tenders slip clear.",
  "2-2": "Assayer driven off. The tenders pass the gate.",
  "2-3": "Cinder Breaker falls. Lockjaw gate secured.",
  "3-1": "Drydock Ring secured. Gantry crews reopen the yard.",
  "3-2": "Assayer Mk II broken. The Foundry Line runs again.",
  "3-3": "Cinder Harvester scrapped. Harvest Works reclaimed.",
  "4-1": "Slag Veil crossed. The forge perimeter is in sight.",
  "4-2": "Marshal's Gate taken. The Cinder Marshal is broken.",
  "4-3": "Forge Heart silenced. The Cinder Forge goes dark.",
};

const OVER_COPY = {
  "INTERCEPTOR LOST": {
    title: "INTERCEPTOR LOST",
    message: "Interceptor lost - the Cinder Swarm broke the line.",
    heliosMessage: "Interceptor lost - Cinder Swarm broke the Helios line.",
    sub: "HOLD THE LINE - RETRY",
  },
  "OUTPOST BREACHED": {
    title: "OUTPOST BREACHED",
    message: "Outpost breached - Cinder drones overran the defense line.",
    sub: "HOLD THE LINE - RETRY",
  },
  "CONVOY LOST": {
    title: "CONVOY LOST",
    message: "Convoy lost - Cinder Swarm seized the evacuation tenders.",
    sub: "HOLD THE LINE - RETRY",
  },
};

const LASER_LANES = [52, 106, 160, 214, 268];

const POWER_DEFS = {
  rapid: { name: "RAPID FIRE", color: "#ffd166", icon: "R" },
  twin: { name: "TWIN SHOT", color: "#8fe8ff", icon: "T" },
  shield: { name: "AEGIS SCREEN", color: "#7dffcf", icon: "S" },
  repair: { name: "OUTPOST REPAIR", color: "#ff8fa3", icon: "+" },
  x2: { name: "SCORE x2", color: "#ffb84d", icon: "2" },
};
const POWER_ORDER = ["rapid", "twin", "shield", "repair", "x2"];

const DRONE_STYLES = [
  { main: "#ff6bd6", dark: "#8f2c7a", eye: "#ffe66d" },
  { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
  { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
  { main: "#8dff7a", dark: "#2f8f42", eye: "#f2ffcf" },
];

const STAGE_DEFS = [
  {
    id: "1-1",
    world: 1,
    stage: 1,
    worldName: "HELIOS PERIMETER",
    name: "DOCK RING",
    tagline: "CLEAR THE DESCENDING DRONE FORMATION",
    clearBonus: 150,
    mode: "formation",
    bg: "#040713",
    bgMid: "#071023",
    bgLow: "#0a1730",
    starDim: "#1b2948",
    starBright: "#4a66a8",
    accent: "#8fe8ff",
    accent2: "#ffd166",
    line: "#2b5b7d",
    ring: "#15325a",
    base: "#080e1d",
    baseTop: "#1d3a57",
    tower: "#223554",
    towerMid: "#2d486d",
    towerLight: "#3d6491",
    towerDark: "#16243c",
    window: "#7dffcf",
    windowDim: "#2e6e5f",
    styles: DRONE_STYLES,
    cols: 5,
    rows: 4,
    cellW: 30,
    cellH: 17,
    startX: 85,
    startY: 38,
    dropStep: 6,
    formSpeed: 26,
    formRamp: 2.6,
    killRamp: 0.35,
    formMax: 82,
    waves: 3,
    droneHp: 2,
    cruiserHp: 4,
    enemyKind(col, row, wave) {
      if (wave === 0) return "drone";
      return row === 0 || (row === 1 && col % 2 === 0) ? "cruiser" : "drone";
    },
    fireInterval: 1.5,
    fireChance: 0.6,
    aimChance: 0.15,
    shotSpeed: 96,
    doubleChance: 0.1,
    diversPerWave: 2,
    diverDelay: 1.8,
    diverInterval: 3.8,
    diverSpeed: 72,
    diverHp: 2,
    dropChance: 0.14,
    supplyInterval: 13.5,
  },
  {
    id: "1-2",
    world: 1,
    stage: 2,
    worldName: "HELIOS PERIMETER",
    name: "RELAY BELT",
    tagline: "BREAK THE SHIELDED CRUISERS",
    clearBonus: 250,
    mode: "formation",
    bg: "#060918",
    bgMid: "#0a1428",
    bgLow: "#101c34",
    starDim: "#1c3250",
    starBright: "#5fd8cc",
    accent: "#49f2d0",
    accent2: "#ffb84d",
    line: "#1f6b75",
    ring: "#123a4a",
    base: "#060f1c",
    baseTop: "#16384a",
    tower: "#163544",
    towerMid: "#20566a",
    towerLight: "#2e7f92",
    towerDark: "#0b1e2b",
    window: "#ffd166",
    windowDim: "#6b5a1c",
    styles: [
      { main: "#49f2d0", dark: "#176b63", eye: "#eafffb" },
      { main: "#a86bff", dark: "#5a2b99", eye: "#f2e6ff" },
      { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
      { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
    ],
    cols: 5,
    rows: 4,
    cellW: 31,
    cellH: 17,
    startX: 78,
    startY: 38,
    dropStep: 7,
    formSpeed: 36,
    formRamp: 3.2,
    killRamp: 0.45,
    formMax: 98,
    waves: 3,
    droneHp: 2,
    cruiserHp: 4,
    enemyKind(col, row, wave) {
      return (
        row === 0 ||
        (row === 1 && col % 2 === 0) ||
        (wave >= 2 && row === 2 && col % 2 === 1)
          ? "cruiser"
          : "drone"
      );
    },
    diversPerWave: 3,
    diverDelay: 1.6,
    diverInterval: 3.0,
    diverSpeed: 80,
    diverHp: 2,
    fireInterval: 0.95,
    fireChance: 0.68,
    aimChance: 0.28,
    shotSpeed: 110,
    doubleChance: 0.2,
    dropChance: 0.16,
    supplyInterval: 12,
  },
  {
    id: "1-3",
    world: 1,
    stage: 3,
    worldName: "HELIOS PERIMETER",
    name: "CORE REACTOR",
    tagline: "DESTROY THE CINDER CARRIER",
    clearBonus: 400,
    mode: "boss",
    bg: "#120609",
    bgMid: "#1e090b",
    bgLow: "#2a0d0d",
    starDim: "#3a1e1e",
    starBright: "#ff8a5c",
    accent: "#ff9f6b",
    accent2: "#ffd166",
    line: "#7a3126",
    ring: "#3a1410",
    base: "#0d0508",
    baseTop: "#3a1410",
    tower: "#2e1114",
    towerMid: "#4a1c1c",
    towerLight: "#6e2b25",
    towerDark: "#1a080a",
    window: "#ffb347",
    windowDim: "#7a3b20",
    styles: [
      { main: "#ff6b4a", dark: "#8f2a1c", eye: "#ffe0d0" },
      { main: "#ffb347", dark: "#995c1b", eye: "#fff3b0" },
      { main: "#ff4d6d", dark: "#8f1d33", eye: "#ffd6de" },
      { main: "#c9d4ff", dark: "#4f5d8f", eye: "#f2f5ff" },
    ],
    bossHp: 110,
    bossSpeed: 34,
    bossFireInterval: 1.5,
    bossShotSpeed: 110,
    spawnInterval: 3.2,
    spawnMax: 6,
    swarmDroneHp: 2,
    swarmCruiserHp: 4,
    swarmVyMin: 30,
    swarmVyMax: 46,
    asteroidInterval: 2.8,
    asteroidHp: 3,
    asteroidVyMin: 58,
    asteroidVyMax: 92,
    laserInterval: 4.0,
    laserWarn: 0.95,
    laserFire: 0.44,
    dropChance: 0.2,
    supplyInterval: 9.5,
  },
  {
    id: "2-1",
    world: 2,
    stage: 1,
    worldName: "KESTREL CORRIDOR",
    name: "KESTREL DRIFT",
    tagline: "ESCORT THE EVACUATION TENDERS",
    clearBonus: 250,
    mode: "escort-sweep",
    bg: "#041018",
    bgMid: "#08202b",
    bgLow: "#0d2c38",
    starDim: "#164052",
    starBright: "#7fe8d8",
    accent: "#8fe8ff",
    accent2: "#ffd166",
    line: "#2a7a86",
    ring: "#124958",
    base: "#061018",
    baseTop: "#1a4552",
    tower: "#123640",
    towerMid: "#205564",
    towerLight: "#358292",
    towerDark: "#0b222b",
    window: "#ffd166",
    windowDim: "#6b5a1c",
    styles: [
      { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
      { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
      { main: "#f2f7ff", dark: "#6f8199", eye: "#8fe8ff" },
      { main: "#a86bff", dark: "#5a2b99", eye: "#f2e6ff" },
    ],
    dropChance: 0.18,
    supplyInterval: 11.5,
    tenderCount: 2,
    siphonHp: 4,
    siphonSpeed: 58,
    raiderDroneHp: 2,
    raiderCruiserHp: 4,
  },
  {
    id: "2-2",
    world: 2,
    stage: 2,
    worldName: "KESTREL CORRIDOR",
    name: "TENDER RUN",
    tagline: "THREE TENDERS AND ONE GATE",
    clearBonus: 300,
    mode: "escort-rival",
    bg: "#050d16",
    bgMid: "#0a1824",
    bgLow: "#102634",
    starDim: "#1a3546",
    starBright: "#ffd166",
    accent: "#ffd166",
    accent2: "#8fe8ff",
    line: "#2d6a76",
    ring: "#14404f",
    base: "#051018",
    baseTop: "#173c49",
    tower: "#113039",
    towerMid: "#1e4e5c",
    towerLight: "#317487",
    towerDark: "#0a1e26",
    window: "#ffd166",
    windowDim: "#6b5a1c",
    styles: [
      { main: "#ffb84d", dark: "#99611b", eye: "#fff3b0" },
      { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
      { main: "#f2f7ff", dark: "#6f8199", eye: "#ffd166" },
      { main: "#a86bff", dark: "#5a2b99", eye: "#f2e6ff" },
    ],
    dropChance: 0.2,
    supplyInterval: 11,
    tenderCount: 3,
    siphonHp: 4,
    siphonSpeed: 62,
    raiderDroneHp: 2,
    raiderCruiserHp: 4,
    assayerHp: 56,
  },
  {
    id: "2-3",
    world: 2,
    stage: 3,
    worldName: "KESTREL CORRIDOR",
    name: "LOCKJAW",
    tagline: "KEEP THE GATE OPEN",
    clearBonus: 400,
    mode: "boss-escort",
    bg: "#100b08",
    bgMid: "#1c110b",
    bgLow: "#28170c",
    starDim: "#3a281c",
    starBright: "#ffb347",
    accent: "#ffd166",
    accent2: "#8fe8ff",
    line: "#7a4a22",
    ring: "#3c2412",
    base: "#0d0805",
    baseTop: "#3a2412",
    tower: "#2b1a0f",
    towerMid: "#452a17",
    towerLight: "#6b4021",
    towerDark: "#1a0f08",
    window: "#ffd166",
    windowDim: "#6b4a1c",
    styles: [
      { main: "#ffb347", dark: "#995c1b", eye: "#fff3b0" },
      { main: "#ff6b4a", dark: "#8f2a1c", eye: "#ffe0d0" },
      { main: "#65e6ff", dark: "#257e99", eye: "#ffffff" },
      { main: "#c9d4ff", dark: "#4f5d8f", eye: "#f2f5ff" },
    ],
    dropChance: 0.2,
    supplyInterval: 10,
    tenderCount: 2,
    siphonHp: 4,
    siphonSpeed: 60,
    raiderDroneHp: 2,
    raiderCruiserHp: 4,
    breakerHp: 120,
    clampHp: 4,
  },
  {
    id: "3-1",
    world: 3,
    stage: 1,
    worldName: "HALCYON YARD",
    name: "DRYDOCK",
    tagline: "RECLAIM THE DRYDOCK RING",
    clearBonus: 300,
    mode: "yard-sweep",
    bg: "#05101a",
    bgMid: "#0a1c2a",
    bgLow: "#102a38",
    starDim: "#1b3a4a",
    starBright: "#8fe8ff",
    accent: "#7fe8d8",
    accent2: "#ffd166",
    line: "#2a7a86",
    ring: "#144958",
    base: "#061018",
    baseTop: "#1a4552",
    tower: "#123640",
    towerMid: "#205564",
    towerLight: "#358292",
    towerDark: "#0b222b",
    window: "#ffd166",
    windowDim: "#6b5a1c",
    styles: [
      { main: "#7fe8d8", dark: "#2a6f75", eye: "#f2ffff" },
      { main: "#ffd166", dark: "#8a6a1c", eye: "#fff6c8" },
      { main: "#8fb8ff", dark: "#3b5a99", eye: "#eaf2ff" },
      { main: "#ff9f6b", dark: "#8f4a22", eye: "#ffe6d2" },
    ],
    sweepDuration: 46,
    dropChance: 0.2,
    supplyInterval: 10,
    foeDroneHp: 2,
    foeCruiserHp: 4,
    foeHaulerHp: 7,
    foeShotSpeed: 88,
    foeMix: ["drone", "drone", "cruiser", "drone", "hauler", "cruiser"],
  },
  {
    id: "3-2",
    world: 3,
    stage: 2,
    worldName: "HALCYON YARD",
    name: "FOUNDRY LINE",
    tagline: "BREAK THE ASSAYER MK II",
    clearBonus: 360,
    mode: "yard-rival",
    bg: "#0b1014",
    bgMid: "#142028",
    bgLow: "#1c2c30",
    starDim: "#33484a",
    starBright: "#ffd166",
    accent: "#ffd166",
    accent2: "#7fe8d8",
    line: "#6b5a2a",
    ring: "#3a3418",
    base: "#10100c",
    baseTop: "#3a3018",
    tower: "#2a2416",
    towerMid: "#4a3c22",
    towerLight: "#75602f",
    towerDark: "#1a150c",
    window: "#ffd166",
    windowDim: "#6b4a1c",
    styles: [
      { main: "#ffd166", dark: "#8a6a1c", eye: "#fff6c8" },
      { main: "#7fe8d8", dark: "#2a6f75", eye: "#f2ffff" },
      { main: "#ff9f6b", dark: "#8f4a22", eye: "#ffe6d2" },
      { main: "#d7e2ec", dark: "#66788a", eye: "#8fe8ff" },
    ],
    dropChance: 0.22,
    supplyInterval: 10.5,
    rivalHp: 72,
    rivalPlate: 4,
    foeDroneHp: 2,
    foeCruiserHp: 4,
    foeHaulerHp: 7,
    foeShotSpeed: 92,
    foeMix: ["drone", "cruiser", "drone", "hauler", "drone", "cruiser"],
  },
  {
    id: "3-3",
    world: 3,
    stage: 3,
    worldName: "HALCYON YARD",
    name: "HARVEST WORKS",
    tagline: "SCRAP THE CINDER HARVESTER",
    clearBonus: 480,
    mode: "yard-boss",
    bg: "#071018",
    bgMid: "#0d2028",
    bgLow: "#143038",
    starDim: "#24444a",
    starBright: "#7fe8d8",
    accent: "#7fe8d8",
    accent2: "#ffd166",
    line: "#2a7a86",
    ring: "#144958",
    base: "#061018",
    baseTop: "#1a4552",
    tower: "#123640",
    towerMid: "#205564",
    towerLight: "#358292",
    towerDark: "#0b222b",
    window: "#ffd166",
    windowDim: "#6b5a1c",
    styles: [
      { main: "#7fe8d8", dark: "#2a6f75", eye: "#f2ffff" },
      { main: "#ffd166", dark: "#8a6a1c", eye: "#fff6c8" },
      { main: "#ff9f6b", dark: "#8f4a22", eye: "#ffe6d2" },
      { main: "#d7e2ec", dark: "#66788a", eye: "#8fe8ff" },
    ],
    harvesterHp: 82,
    harvesterPlate: 4,
    dropChance: 0.22,
    supplyInterval: 10,
    foeDroneHp: 2,
    foeCruiserHp: 4,
    foeHaulerHp: 6,
    foeShotSpeed: 92,
    foeMix: ["drone", "drone", "cruiser", "hauler", "drone", "cruiser"],
  },
  {
    id: "4-1",
    world: 4,
    stage: 1,
    worldName: "CINDER FORGE",
    name: "SLAG VEIL",
    tagline: "CROSS THE SLAG VEIL",
    clearBonus: 400,
    mode: "forge-sweep",
    bg: "#140607",
    bgMid: "#240a0b",
    bgLow: "#341010",
    starDim: "#4a2020",
    starBright: "#ffd6a0",
    accent: "#ffb347",
    accent2: "#fff3b0",
    line: "#8a3a22",
    ring: "#4a1a12",
    base: "#120708",
    baseTop: "#3a1410",
    tower: "#2e1114",
    towerMid: "#4a1c1c",
    towerLight: "#6e2b25",
    towerDark: "#1a080a",
    window: "#fff3b0",
    windowDim: "#7a4a1c",
    styles: [
      { main: "#ff8a4a", dark: "#8f3a1c", eye: "#fff3b0" },
      { main: "#ffd166", dark: "#8a6a1c", eye: "#fff6c8" },
      { main: "#fff3b0", dark: "#998f66", eye: "#ffffff" },
      { main: "#ff4d6d", dark: "#8f1d33", eye: "#ffd6de" },
    ],
    sweepDuration: 52,
    forgeSlag: true,
    asteroidInterval: 3.2,
    asteroidHp: 3,
    asteroidVyMin: 62,
    asteroidVyMax: 96,
    dropChance: 0.22,
    supplyInterval: 10,
    foeDroneHp: 2,
    foeCruiserHp: 4,
    foeHaulerHp: 8,
    foeShotSpeed: 98,
    foeMix: ["drone", "cruiser", "drone", "hauler", "drone", "cruiser"],
  },
  {
    id: "4-2",
    world: 4,
    stage: 2,
    worldName: "CINDER FORGE",
    name: "MARSHAL'S GATE",
    tagline: "GAUNTLET - REMATCH AND MARSHAL",
    clearBonus: 500,
    mode: "forge-gauntlet",
    bg: "#12070a",
    bgMid: "#200b10",
    bgLow: "#2e1016",
    starDim: "#4a2028",
    starBright: "#ffd166",
    accent: "#ff7a5c",
    accent2: "#ffd166",
    line: "#7a2a2a",
    ring: "#3e1218",
    base: "#120709",
    baseTop: "#3a1418",
    tower: "#2e1116",
    towerMid: "#4a1c22",
    towerLight: "#6e2b30",
    towerDark: "#1a080c",
    window: "#ffd166",
    windowDim: "#7a3b20",
    styles: [
      { main: "#ff7a5c", dark: "#8f2a1c", eye: "#ffe0d0" },
      { main: "#ffd166", dark: "#8a6a1c", eye: "#fff6c8" },
      { main: "#fff3b0", dark: "#998f66", eye: "#ffffff" },
      { main: "#c9d4ff", dark: "#4f5d8f", eye: "#f2f5ff" },
    ],
    forgeSlag: true,
    asteroidInterval: 3.6,
    asteroidHp: 3,
    asteroidVyMin: 64,
    asteroidVyMax: 98,
    dropChance: 0.24,
    supplyInterval: 9.5,
    rivalHp: 56,
    rivalPlate: 3,
    gauntletRivalHp: 44,
    marshalHp: 68,
    marshalArmor: 4,
    foeDroneHp: 2,
    foeCruiserHp: 4,
    foeHaulerHp: 8,
    foeShotSpeed: 96,
    foeMix: ["drone", "cruiser", "hauler", "drone", "cruiser", "drone"],
  },
  {
    id: "4-3",
    world: 4,
    stage: 3,
    worldName: "CINDER FORGE",
    name: "FORGE HEART",
    tagline: "SILENCE THE FORGE HEART",
    clearBonus: 700,
    mode: "forge-boss",
    bg: "#1a0506",
    bgMid: "#2c0808",
    bgLow: "#3e0c0c",
    starDim: "#5a1e1e",
    starBright: "#fff3b0",
    accent: "#ff7a3d",
    accent2: "#fff3b0",
    line: "#a33a22",
    ring: "#5a1a10",
    base: "#140506",
    baseTop: "#4a1410",
    tower: "#351014",
    towerMid: "#551a1a",
    towerLight: "#7a2a22",
    towerDark: "#1e080a",
    window: "#fff3b0",
    windowDim: "#8a4a1c",
    styles: [
      { main: "#ff7a3d", dark: "#8f2a1c", eye: "#fff3b0" },
      { main: "#fff3b0", dark: "#998f66", eye: "#ffffff" },
      { main: "#ff4d6d", dark: "#8f1d33", eye: "#ffd6de" },
      { main: "#ffd166", dark: "#8a6a1c", eye: "#fff6c8" },
    ],
    forgeHp: 120,
    forgeSlag: true,
    asteroidInterval: 3.8,
    asteroidHp: 3,
    asteroidVyMin: 66,
    asteroidVyMax: 100,
    dropChance: 0.24,
    supplyInterval: 9,
    foeDroneHp: 2,
    foeCruiserHp: 4,
    foeHaulerHp: 8,
    foeShotSpeed: 100,
    foeMix: ["drone", "cruiser", "drone", "hauler", "cruiser", "drone"],
  },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function fmtMul(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function mix32(n) {
  let x = (Number(n) || 0) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function makePlayer() {
  return {
    x: W / 2,
    y: 194,
    invuln: 0,
    fireCooldown: 0,
    rapidTimer: 0,
    twinTimer: 0,
    shieldTimer: 0,
    x2Timer: 0,
    wardTimer: 0,
    wardCooldown: 0,
    wardBuffer: 0,
    focusing: false,
  };
}

export function createGame({ seed = 1, checkpoint = null, progress = null } = {}) {
  let currentSeed = seed;
  let rng = createRng(seed);
  let progressState = normalizeProgress(progress);

  let state = "title";
  let phase = "play";
  let cfg = STAGE_DEFS[0];
  let level = 1;
  let world = 1;
  let stage = 1;
  let cycle = 1;
  let tuning = cycleTuning(1);
  let score = 0;
  let lives = START_LIVES;
  let runTime = 0;
  let stageTime = 0;
  let animTime = 0;
  let message = "";

  let stageCheckpoint = null;
  let pendingNextCheckpoint = null;
  let restoredCheckpoint = null;
  let titleMenuSel = "new";
  let titleTierKey = "easy";
  let evacueesSaved = 0;
  let w2BonusGiven = false;
  let w2Time = 0;
  let w2SpawnTimer = 0;
  let w2Events = [];
  let tutorialWardDone = false;
  let wardPromptTimer = 0;
  let tenders = [];
  let raiders = [];
  let siphons = [];
  let w2Lanes = [];
  let shotQueue = [];
  let assayer = null;
  let breaker = null;
  let w2ExitPending = false;
  let w2ExitTimer = 0;

  // World 3-4 (Halcyon Yard / Cinder Forge) state.
  let yardTime = 0;
  let yardEvents = [];
  let foes = [];
  let rival = null;
  let rivalQueue = [];
  let gauntletDelay = 0;
  let harvester = null;
  let forge = null;
  let surge = 0;
  let surgeTimer = 0;
  let masteryPromptTimer = 0;
  let masteryPromptText = "";
  let masteryPromptColor = "#8fe8ff";

  let player = makePlayer();
  let formation = null;
  let divers = [];
  let diversToSpawn = 0;
  let diverSpawnTimer = 0;
  let swarm = [];
  let boss = null;
  let bossSpawnTimer = 0;
  let asteroids = [];
  let asteroidTimer = 0;
  let laser = null;
  let pickups = [];
  let bullets = [];
  let enemyShots = [];
  let flashes = [];
  let floaters = [];

  let phaseTimer = 0;
  let shootTimer = 0;
  let supplyTimer = 0;
  let supplyBag = [];

  let bannerTitle = "";
  let bannerSub = "";
  let bannerColor = "#ffd166";
  let bannerTimer = 0;
  let bannerSkippable = false;
  let noticeText = "";
  let noticeColor = "#ffffff";
  let noticeTimer = 0;
  let death = null;
  let clearBonusGained = 0;

  function enemyHp(base) {
    return Math.max(1, Math.round(base * tuning.enemyHpMul));
  }

  function pressure() {
    return tuning.pressureMul;
  }

  function pt(base) {
    return base / tuning.pressureMul;
  }

  function addFlash(x, y, color, count = 6) {
    const n = Math.max(1, count | 0);
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2 + 0.37;
      const sp = 26 + i * (44 / n);
      flashes.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 8,
        life: 0.28,
        color,
      });
    }
  }

  function addFloater(x, y, str, color) {
    floaters.push({ x, y, text: str, color, life: 0.75 });
  }

  function setBanner(title, sub, time, color, skippable = false) {
    bannerTitle = title;
    bannerSub = sub;
    bannerColor = color;
    bannerTimer = time;
    bannerSkippable = skippable;
  }

  function setNotice(str, color) {
    noticeText = str;
    noticeColor = color;
    noticeTimer = 0.95;
  }

  function award(base) {
    const x2 = player.x2Timer > 0 ? 2 * tuning.bonusMul : 1;
    const gained = Math.round(base * x2 * tuning.scoreMul);
    score += gained;
    return gained;
  }

  function cycleForTierKey(key) {
    if (key === "ascend") return ascendStartCycle(progressState);
    return normalizeCycle(standardTierCycle(key) || 1);
  }

  function selectTitleTier(key) {
    const normalized = TIER_KEYS.includes(key) ? key : "easy";
    titleTierKey = normalized;
    cycle = cycleForTierKey(normalized);
    tuning = cycleTuning(cycle);
  }

  function resetAll(seedValue) {
    currentSeed = seedValue;
    rng = createRng(seedValue);
    state = "title";
    phase = "play";
    level = 1;
    world = 1;
    stage = 1;
    cycle = 1;
    tuning = cycleTuning(cycle);
    cfg = STAGE_DEFS[0];
    score = 0;
    lives = START_LIVES;
    runTime = 0;
    stageTime = 0;
    animTime = 0;
    message = "";
    stageCheckpoint = null;
    pendingNextCheckpoint = null;
    titleMenuSel = "new";
    evacueesSaved = 0;
    w2BonusGiven = false;
    w2Time = 0;
    w2SpawnTimer = 0;
    w2Events = [];
    tutorialWardDone = false;
    wardPromptTimer = 0;
    tenders = [];
    raiders = [];
    siphons = [];
    w2Lanes = [];
    shotQueue = [];
    assayer = null;
    breaker = null;
    w2ExitPending = false;
    w2ExitTimer = 0;
    yardTime = 0;
    yardEvents = [];
    foes = [];
    rival = null;
    rivalQueue = [];
    gauntletDelay = 0;
    harvester = null;
    forge = null;
    surge = 0;
    surgeTimer = 0;
    masteryPromptTimer = 0;
    masteryPromptText = "";
    masteryPromptColor = "#8fe8ff";

    player = makePlayer();
    formation = null;
    divers = [];
    diversToSpawn = 0;
    diverSpawnTimer = 0;
    swarm = [];
    boss = null;
    bossSpawnTimer = 0;
    asteroids = [];
    asteroidTimer = 0;
    laser = null;
    pickups = [];
    bullets = [];
    enemyShots = [];
    flashes = [];
    floaters = [];

    phaseTimer = 0;
    shootTimer = 0;
    supplyTimer = 0;
    supplyBag = [];

    bannerTitle = "";
    bannerSub = "";
    bannerColor = "#ffd166";
    bannerTimer = 0;
    bannerSkippable = false;
    noticeText = "";
    noticeColor = "#ffffff";
    noticeTimer = 0;
    death = null;
    clearBonusGained = 0;
  }

  function validateCheckpoint(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    if (raw.v !== 1) return null;
    const levelN = Number(raw.level);
    if (!Number.isInteger(levelN) || levelN < 1 || levelN > LEVEL_COUNT) return null;
    const def = STAGE_DEFS[levelN - 1];
    if (Number(raw.world) !== def.world || Number(raw.stage) !== def.stage) return null;
    const seedN = Number(raw.seed);
    if (!Number.isFinite(seedN)) return null;
    const scoreN = Number(raw.score);
    if (!Number.isFinite(scoreN) || scoreN < 0 || scoreN > 99999999) return null;
    const livesN = Number(raw.lives);
    if (!Number.isInteger(livesN) || livesN < 1 || livesN > MAX_LIVES) return null;
    let evacN = Number(raw.evacueesSaved == null ? 0 : raw.evacueesSaved);
    if (!Number.isFinite(evacN) || evacN < 0) evacN = 0;
    evacN = Math.min(280, Math.floor(evacN));
    const cycleN =
      typeof raw.cycle === "number" &&
      Number.isInteger(raw.cycle) &&
      raw.cycle >= 1 &&
      raw.cycle <= 99
        ? normalizeCycle(raw.cycle)
        : 1;
    let surgeN = Number(raw.surge == null ? 0 : raw.surge);
    if (!Number.isFinite(surgeN) || surgeN < 0) surgeN = 0;
    surgeN = Math.min(SURGE_MAX, Math.floor(surgeN));
    return {
      v: 1,
      seed: seedN,
      level: levelN,
      world: def.world,
      stage: def.stage,
      cycle: cycleN,
      score: Math.floor(scoreN),
      lives: livesN,
      evacueesSaved: evacN,
      surge: surgeN,
    };
  }

  function nextSupplyType() {
    if (supplyBag.length === 0) {
      supplyBag = POWER_ORDER.slice();
      for (let i = supplyBag.length - 1; i > 0; i -= 1) {
        const j = rng.int(0, i);
        const tmp = supplyBag[i];
        supplyBag[i] = supplyBag[j];
        supplyBag[j] = tmp;
      }
    }
    return supplyBag.pop();
  }

  function startFormationWave(waveIndex) {
    const wave = Math.max(0, waveIndex | 0);
    const enemies = [];
    for (let row = 0; row < cfg.rows; row += 1) {
      for (let col = 0; col < cfg.cols; col += 1) {
        const kind = cfg.enemyKind(col, row, wave);
        const baseHp = kind === "cruiser" ? cfg.cruiserHp || 4 : cfg.droneHp || 2;
        const hp = enemyHp(baseHp);
        enemies.push({
          kind,
          hp,
          maxHp: hp,
          col,
          row,
          alive: true,
        });
      }
    }
    formation = {
      x: cfg.startX,
      y: cfg.startY,
      dir: 1,
      descents: 0,
      wave,
      cols: cfg.cols,
      rows: cfg.rows,
      cellW: cfg.cellW,
      cellH: cfg.cellH,
      enemies,
    };
    shootTimer = pt(cfg.fireInterval);
    const perWave = cfg.diversPerWave || 0;
    if (perWave > 0) {
      diversToSpawn += perWave;
      diverSpawnTimer = Math.min(
        diverSpawnTimer > 0 ? diverSpawnTimer : pt(cfg.diverDelay),
        pt(cfg.diverDelay),
      );
    }
  }

  function startLevel(n) {
    level = n;
    cfg = STAGE_DEFS[level - 1];
    world = cfg.world;
    stage = cfg.stage;
    tuning = cycleTuning(cycle);
    pendingNextCheckpoint = null;
    stageTime = 0;
    phase = "play";
    phaseTimer = 0;
    death = null;
    clearBonusGained = 0;
    message = "";
    const stageSeed = (mix32(currentSeed ^ Math.imul(world, 0x9e3779b9) ^ stage) || 1) >>> 0;
    rng = createRng(mixCycleSeed(stageSeed, cycle));

    bullets = [];
    enemyShots = [];
    flashes = [];
    floaters = [];
    pickups = [];
    divers = [];
    swarm = [];
    asteroids = [];
    tenders = [];
    raiders = [];
    siphons = [];
    w2Lanes = [];
    shotQueue = [];
    w2Events = [];
    assayer = null;
    breaker = null;
    w2ExitPending = false;
    w2ExitTimer = 0;
    w2Time = 0;
    w2SpawnTimer = 0;
    tutorialWardDone = false;
    wardPromptTimer = 0;
    w2BonusGiven = false;
    yardTime = 0;
    yardEvents = [];
    foes = [];
    rival = null;
    rivalQueue = [];
    gauntletDelay = 0;
    harvester = null;
    forge = null;
    surgeTimer = 0;
    masteryPromptTimer = 0;
    masteryPromptText = "";
    masteryPromptColor = "#8fe8ff";
    boss = null;
    laser = null;
    formation = null;
    diversToSpawn = 0;
    diverSpawnTimer = 0;
    bossSpawnTimer = 0;
    asteroidTimer = 0;
    supplyBag = [];

    player.x = W / 2;
    player.y = 194;
    player.invuln = 1.0;
    player.fireCooldown = 0;
    player.wardTimer = 0;
    player.wardCooldown = 0;
    player.wardBuffer = 0;
    player.focusing = false;

    supplyTimer = Math.min(7, cfg.supplyInterval * 0.65);

    if (cfg.world === 1) {
      if (cfg.mode === "formation") {
        startFormationWave(0);
      } else if (cfg.mode === "boss") {
        const bossHp = enemyHp(cfg.bossHp);
        boss = {
          x: W / 2,
          y: 64,
          hp: bossHp,
          maxHp: bossHp,
          dir: 1,
          fireTimer: pt(1.4),
          turretSide: -1,
          flash: 0,
          phase: 1,
        };
        bossSpawnTimer = pt(1.8);
        asteroidTimer = pt(2.2);
        laser = {
          state: "idle",
          x: W / 2,
          timer: pt(cfg.laserInterval * 0.7),
          hit: false,
        };
      }
    } else if (cfg.world === 2) {
      setupWorld2();
    } else {
      setupYardForge();
    }

    if (cycle > 1 && level === 1) {
      setBanner(
        `CYCLE ${cycle} - ${tierLabelForCycle(cycle)} - ${cfg.name}`,
        `ENEMY x${fmtMul(tuning.enemyHpMul)}  BONUS x${fmtMul(tuning.bonusMul)}  SCORE x${fmtMul(tuning.scoreMul)}`,
        2.6,
        "#ffd166",
        true,
      );
    } else {
      setBanner(
        cfg.name,
        `W${world}-${stage} - ${cfg.tagline}${cycle > 1 ? ` - CYCLE ${cycle}` : ""}`,
        INTRO_BANNER_TIME,
        cfg.accent,
      );
    }

    stageCheckpoint = {
      v: 1,
      seed: currentSeed,
      level,
      world,
      stage,
      cycle,
      score,
      lives,
      evacueesSaved,
      surge: Math.floor(surge),
    };
  }

  function applyCheckpoint(cp) {
    currentSeed = cp.seed;
    cycle = normalizeCycle(cp.cycle == null ? 1 : cp.cycle);
    tuning = cycleTuning(cycle);
    score = cp.score;
    lives = cp.lives;
    evacueesSaved = cp.evacueesSaved || 0;
    surge = clamp(Math.floor(Number(cp.surge) || 0), 0, SURGE_MAX);
    state = "playing";
    restoredCheckpoint = null;
    pendingNextCheckpoint = null;
    titleMenuSel = "new";
    startLevel(cp.level);
  }

  function reset(seedValue = 1, options = {}) {
    const opts = options || {};
    currentSeed = seedValue;
    progressState = normalizeProgress(opts.progress);
    resetAll(seedValue);
    const cp = validateCheckpoint(opts.checkpoint);
    restoredCheckpoint = cp;
    if (cp) {
      level = cp.level;
      world = cp.world;
      stage = cp.stage;
      cycle = cp.cycle;
      tuning = cycleTuning(cycle);
      cfg = STAGE_DEFS[cp.level - 1];
      titleTierKey = tierKeyForCycle(cp.cycle);
      titleMenuSel = "continue";
    } else {
      selectTitleTier("easy");
      titleMenuSel = "new";
    }
    if (opts.skipTitle === true) {
      if (cp) {
        applyCheckpoint(cp);
      } else {
        state = "playing";
        startLevel(1);
      }
    }
  }

  function startRun() {
    if (restoredCheckpoint && titleMenuSel === "continue") {
      const cp = restoredCheckpoint;
      resetAll(cp.seed);
      applyCheckpoint(cp);
      return;
    }
    if (!isTierUnlocked(titleTierKey, progressState)) return;
    const startCycle = cycleForTierKey(titleTierKey);
    const runSeed = currentSeed;
    restoredCheckpoint = null;
    resetAll(runSeed);
    titleMenuSel = "new";
    cycle = startCycle;
    tuning = cycleTuning(cycle);
    state = "playing";
    startLevel(1);
  }

  function spawnPickup(x, y, type) {
    pickups.push({
      x: clamp(x, 16, W - 16),
      y,
      vy: 56,
      type,
    });
  }

  function maybeDrop(x, y, scale = 1) {
    if (rng.next() < cfg.dropChance * scale) {
      spawnPickup(x, y, rng.pick(POWER_ORDER));
    }
  }

  function applyPickup(p) {
    const def = POWER_DEFS[p.type];
    const bonus = tuning.bonusMul;
    let extra = "";
    if (p.type === "rapid") {
      player.rapidTimer = Math.max(player.rapidTimer, RAPID_TIME * bonus);
    } else if (p.type === "twin") {
      player.twinTimer = Math.max(player.twinTimer, TWIN_TIME * bonus);
    } else if (p.type === "shield") {
      player.shieldTimer = Math.max(player.shieldTimer, SHIELD_TIME * bonus);
    } else if (p.type === "x2") {
      player.x2Timer = Math.max(player.x2Timer, X2_TIME * bonus);
    } else if (p.type === "repair") {
      const heal = Math.max(1, Math.round(bonus));
      if (cfg.world === 2 && healDamagedTender(heal)) {
        extra = ` TENDER +${heal}`;
      } else if (lives < MAX_LIVES) {
        const add = Math.min(MAX_LIVES - lives, heal);
        lives += add;
        extra = ` +${add} HULL`;
      } else {
        const gained = award(250 * heal);
        extra = ` +${gained}`;
      }
    }
    const gained = award(25);
    addSurge(6);
    addFlash(p.x, p.y, def.color, 8);
    addFloater(p.x, p.y - 8, `+${gained}`, def.color);
    setNotice(`${def.name}${extra}`, def.color);
  }

  function addSurge(amount) {
    if (cfg.world < 3) return;
    surge = clamp(surge + amount, 0, SURGE_MAX);
  }

  function makeShipShards(x, y) {
    const cols = ["#9eeeff", "#f2fdff", "#2aa8d8", "#ffb347", "#ff6b3d", "#123a6b"];
    const shards = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * Math.PI * 2 + 0.21;
      shards.push({
        dx: Math.cos(a),
        dy: Math.sin(a) - 0.3,
        speed: 34 + (i % 5) * 15,
        size: 2 + (i % 3),
        color: cols[i % cols.length],
        drift: (i % 2 === 0 ? 1 : -1) * (4 + (i % 4) * 2),
        originX: (i % 4) - 1.5,
        originY: ((i * 3) % 7) - 3,
      });
    }
    return shards;
  }

  function getOverCopy(reason) {
    const base = OVER_COPY[reason] || OVER_COPY["INTERCEPTOR LOST"];
    let msg = base.message;
    if (reason === "INTERCEPTOR LOST") {
      if (world === 1 && base.heliosMessage) msg = base.heliosMessage;
      else if (world === 3) msg = "Interceptor lost - Cinder Swarm overran Halcyon Yard.";
      else if (world === 4) msg = "Interceptor lost - the Cinder Forge broke the last line.";
    }
    return { title: base.title, message: msg, sub: base.sub };
  }

  function enterHitBeat(source) {
    player.invuln = 0;
    phase = "hit";
    bannerTimer = 0;
    noticeTimer = 0;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    const total = HIT_BEAT_TIME;
    death = {
      kind: "hit",
      x: player.x,
      y: player.y,
      timer: total,
      total,
      cause: source || "hit",
      shipHit: true,
      shards: makeShipShards(player.x, player.y),
      lives,
      title: "INTERCEPTOR DOWN",
      message: "",
      sub: `${lives} ${lives === 1 ? "LIFE" : "LIVES"} LEFT - RE-ENGAGING`,
    };
    addFlash(player.x, player.y, "#fff3b0", 8);
    addFlash(player.x, player.y, "#ff6b4a", 12);
    addFlash(player.x, player.y, "#8fe8ff", 10);
    addFloater(player.x, player.y - 16, "HULL -1", "#ff9f9f");
  }

  function damagePlayer(source) {
    if (state !== "playing" || phase !== "play") return false;
    if (player.invuln > 0) return false;
    if (player.shieldTimer > 0) {
      player.invuln = 0.35;
      addFlash(player.x, player.y, "#7dffcf", 8);
      addFloater(player.x, player.y - 16, "AEGIS", "#7dffcf");
      return true;
    }
    lives -= 1;
    if (lives <= 0) {
      lives = 0;
      triggerOver("INTERCEPTOR LOST", true);
    } else {
      enterHitBeat(source);
    }
    return true;
  }

  function triggerOver(reason, shipHit = false) {
    if (state !== "playing" || phase !== "play") return;
    const copy = getOverCopy(reason);
    message = copy.message;
    phase = "dying";
    bannerTimer = 0;
    noticeTimer = 0;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    const total = DYING_BEAT_TIME;
    death = {
      kind: "dying",
      x: player.x,
      y: player.y,
      timer: total,
      total,
      cause: reason,
      shipHit: Boolean(shipHit),
      shards: makeShipShards(player.x, player.y),
      lives,
      title: copy.title,
      message: copy.message,
      sub: copy.sub,
    };
    if (shipHit) {
      addFlash(player.x, player.y, "#fff3b0", 10);
      addFlash(player.x, player.y, "#ff6b4a", 14);
      addFlash(player.x, player.y, "#8fe8ff", 12);
      addFlash(player.x, player.y, "#ffd166", 10);
    }
  }

  function respawnPlayer() {
    death = null;
    player.x = W / 2;
    player.y = 194;
    player.invuln = 1.6;
    player.fireCooldown = 0;
    player.wardTimer = 0;
    player.wardBuffer = 0;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    if (laser) {
      laser.state = "idle";
      laser.hit = false;
      laser.timer = pt(cfg.laserInterval || 4);
    }
    phase = "play";
    addFlash(player.x, player.y, "#8fe8ff", 8);
    setNotice("INTERCEPTOR RE-ENGAGED", "#8fe8ff");
  }

  function finishOver() {
    state = "over";
    phase = "done";
    bannerTimer = 0;
    noticeTimer = 0;
    if (death) death.timer = 0;
  }

  function clearLevel() {
    if (state !== "playing" || phase !== "play") return;
    phase = "clear";
    phaseTimer = CLEAR_TIME;
    let gained = 0;
    if (cfg.world === 2 && !w2BonusGiven) {
      w2BonusGiven = true;
      let hullSum = 0;
      for (let i = 0; i < tenders.length; i += 1) {
        if (tenders[i].hull > 0) hullSum += tenders[i].hull;
      }
      const evac = hullSum * 10;
      evacueesSaved += evac;
      gained = award(cfg.clearBonus + hullSum * 40);
    } else {
      gained = award(cfg.clearBonus);
    }
    clearBonusGained = gained;
    bannerTimer = 0;
    noticeTimer = 0;
    enemyShots = [];
    pickups = [];
    w2Lanes = [];
    shotQueue = [];
    if (laser) laser.state = "idle";
    if (cfg.world === 2) {
      raiders = [];
      siphons = [];
      if (breaker) breaker.clamp = null;
    } else if (cfg.world >= 3) {
      foes = [];
      rival = null;
      rivalQueue = [];
      gauntletDelay = 0;
      harvester = null;
      forge = null;
      yardEvents = [];
      asteroids = [];
    }
  }

  function startCampaignClear() {
    if (state !== "playing") return;
    phase = "campaignclear";
    phaseTimer = CAMPAIGN_CLEAR_TIME;
    bannerTimer = 0;
    noticeTimer = 0;
    enemyShots = [];
    pickups = [];
    w2Lanes = [];
    shotQueue = [];
    bullets = [];
    foes = [];
    rival = null;
    harvester = null;
    forge = null;
    const baseWin = 500 * tuning.scoreMul;
    score += Math.round(baseWin);
    stageCheckpoint = null;
    const next = nextCycle(cycle);
    pendingNextCheckpoint = {
      v: 1,
      seed: currentSeed,
      level: 1,
      world: 1,
      stage: 1,
      cycle: next,
      score: 0,
      lives: START_LIVES,
      evacueesSaved: 0,
      surge: 0,
    };
    const nextTune = cycleTuning(next);
    message = `CYCLE ${cycle} COMPLETE - Forge Heart silenced, Halcyon Yard reclaimed, ${evacueesSaved} evacuees saved. Next: CYCLE ${next} (enemy x${fmtMul(nextTune.enemyHpMul)}, bonus x${fmtMul(nextTune.bonusMul)}).`;
  }

  function finishCampaign() {
    state = "won";
    phase = "done";
    stageCheckpoint = null;
    bannerTimer = 0;
    noticeTimer = 0;
  }

  function advanceLevel() {
    if (level < LEVEL_COUNT) {
      if (level % 3 === 0) {
        phase = "worldclear";
        phaseTimer = WORLD_CLEAR_TIME;
        enemyShots = [];
        pickups = [];
        bullets = [];
      } else {
        startLevel(level + 1);
      }
    } else {
      startCampaignClear();
    }
  }

  function formationBox(e) {
    const f = formation;
    const cx = f.x + e.col * f.cellW + f.cellW / 2;
    const cy = f.y + e.row * f.cellH + f.cellH / 2;
    const hw = e.kind === "cruiser" ? 11 : 9;
    const hh = e.kind === "cruiser" ? 8 : 6;
    return {
      cx,
      cy,
      left: cx - hw,
      right: cx + hw,
      top: cy - hh,
      bottom: cy + hh,
    };
  }

  function formationScore(kind) {
    if (kind === "cruiser") return 25 + level * 10;
    return 10 + (level - 1) * 5;
  }

  function formationMove(step) {
    if (!formation) return;
    const f = formation;
    let minCol = f.cols;
    let maxCol = -1;
    let maxRow = -1;
    let aliveCount = 0;
    for (let i = 0; i < f.enemies.length; i += 1) {
      const e = f.enemies[i];
      if (!e.alive) continue;
      aliveCount += 1;
      if (e.col < minCol) minCol = e.col;
      if (e.col > maxCol) maxCol = e.col;
      if (e.row > maxRow) maxRow = e.row;
    }
    if (aliveCount === 0) return;

    const killed = f.enemies.length - aliveCount;
    const speed =
      Math.min(
        cfg.formMax,
        cfg.formSpeed + f.descents * cfg.formRamp + killed * cfg.killRamp,
      ) * pressure();
    const margin = 14;
    const leftEdge = f.x + minCol * f.cellW;
    const rightEdge = f.x + (maxCol + 1) * f.cellW;
    const move = speed * step * f.dir;
    if (
      (f.dir < 0 && leftEdge + move < margin) ||
      (f.dir > 0 && rightEdge + move > W - margin)
    ) {
      f.dir = -f.dir;
      f.y += cfg.dropStep;
      f.descents += 1;
      const bottom = f.y + (maxRow + 1) * f.cellH - 2;
      if (bottom >= BASE_LINE) {
        addFlash(f.x + f.cellW, BASE_LINE, "#ff7a6b", 10);
        triggerOver("OUTPOST BREACHED");
      }
    } else {
      f.x += move;
    }
  }

  function formationFire(step) {
    if (!formation) return;
    shootTimer -= step;
    if (shootTimer > 0) return;
    const p = pressure();
    const wave = formation.wave || 0;
    shootTimer = pt(cfg.fireInterval * (1 - 0.1 * wave));
    const alive = [];
    for (let i = 0; i < formation.enemies.length; i += 1) {
      if (formation.enemies[i].alive) alive.push(formation.enemies[i]);
    }
    if (alive.length === 0) return;
    if (rng.next() >= Math.min(0.95, cfg.fireChance * (0.75 + 0.25 * p))) return;
    const pick = alive[Math.min(alive.length - 1, Math.floor(rng.next() * alive.length))];
    const box = formationBox(pick);
    const spd = (cfg.shotSpeed + Math.min(28, formation.descents * 3)) * p;
    const fireAt = (targetBox) => {
      const waveAim = (formation.wave || 0) * 0.08;
      const aimChance = Math.min(0.8, ((cfg.aimChance || 0) + waveAim) * p);
      if (aimChance > 0 && rng.next() < aimChance) {
        const dx = player.x - targetBox.cx;
        const dy = player.y - targetBox.bottom;
        const len = Math.hypot(dx, dy) || 1;
        const spread = (rng.next() - 0.5) * 0.16;
        const c = Math.cos(spread);
        const s = Math.sin(spread);
        const ax = (dx / len) * c - (dy / len) * s;
        const ay = (dx / len) * s + (dy / len) * c;
        enemyShots.push({
          x: targetBox.cx,
          y: targetBox.bottom + 2,
          vx: ax * spd,
          vy: ay * spd,
          kind: "drone",
        });
      } else {
        enemyShots.push({
          x: targetBox.cx,
          y: targetBox.bottom + 2,
          vx: 0,
          vy: spd,
          kind: "drone",
        });
      }
    };
    fireAt(box);
    if (
      cfg.doubleChance &&
      alive.length > 3 &&
      rng.next() < Math.min(0.85, cfg.doubleChance * p)
    ) {
      const pick2 = alive[Math.min(alive.length - 1, Math.floor(rng.next() * alive.length))];
      fireAt(formationBox(pick2));
    }
  }

  function spawnDiver() {
    const baseX = rng.int(42, W - 42);
    const hp = enemyHp(cfg.diverHp || 2);
    divers.push({
      x: baseX,
      baseX,
      y: TOP_HUD - 6,
      age: 0,
      phase: rng.next() * Math.PI * 2,
      amp: 22 + rng.next() * 16,
      vy: (cfg.diverSpeed + rng.next() * 16) * pressure(),
      hp,
      maxHp: hp,
    });
  }

  function updateDivers(step) {
    if (cfg.mode === "formation" && cfg.diversPerWave) {
      if (diversToSpawn > 0) {
        diverSpawnTimer -= step;
        if (diverSpawnTimer <= 0) {
          spawnDiver();
          diversToSpawn -= 1;
          diverSpawnTimer = pt(cfg.diverInterval);
        }
      }
    }
    for (let i = divers.length - 1; i >= 0; i -= 1) {
      const d = divers[i];
      d.age += step;
      d.y += d.vy * step;
      d.x = clamp(d.baseX + Math.sin(d.age * 3.2 + d.phase) * d.amp, 14, W - 14);
      if (d.y > H + 12) {
        divers.splice(i, 1);
        continue;
      }
      if (
        Math.abs(d.x - player.x) <= 12 &&
        Math.abs(d.y - player.y) <= 10
      ) {
        addFlash(d.x, d.y, "#ffb347", 6);
        divers.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("diver");
          if (state !== "playing" || phase !== "play") return;
        }
      }
    }
  }

  function spawnSwarmEnemy() {
    if (!boss) return;
    const kind = rng.next() < 0.55 ? "drone" : "cruiser";
    const hp = enemyHp(kind === "cruiser" ? cfg.swarmCruiserHp || 4 : cfg.swarmDroneHp || 2);
    const p = pressure();
    swarm.push({
      x: clamp(boss.x + rng.next() * 36 - 18, 24, W - 24),
      y: boss.y + 18,
      vx: (rng.next() * 44 - 22) * p,
      vy: (cfg.swarmVyMin + rng.next() * (cfg.swarmVyMax - cfg.swarmVyMin)) * p,
      age: rng.next() * 3,
      phase: rng.next() * Math.PI * 2,
      kind,
      hp,
      maxHp: hp,
    });
  }

  function updateBoss(step) {
    if (!boss) return;
    const p = pressure();
    const hpFrac = Math.max(0, boss.hp) / boss.maxHp;
    let bossPhase = 1;
    if (hpFrac <= 0.33) bossPhase = 3;
    else if (hpFrac <= 0.66) bossPhase = 2;
    if (bossPhase !== boss.phase) {
      boss.phase = bossPhase;
      if (bossPhase === 2) {
        setBanner("CARRIER PHASE 2", "TURRET SPREAD - KEEP MOVING", 1.2, "#ffb347", true);
      } else if (bossPhase === 3) {
        setBanner("CARRIER CRITICAL", "CORE EXPOSED - WATCH THE LASERS", 1.2, "#ff6b4a", true);
      }
    }
    boss.x += cfg.bossSpeed * p * boss.dir * step;
    const minX = 64;
    const maxX = W - 64;
    if (boss.x < minX) {
      boss.x = minX;
      boss.dir = 1;
    } else if (boss.x > maxX) {
      boss.x = maxX;
      boss.dir = -1;
    }
    boss.y = 62 + Math.sin(animTime * 1.4) * 3;
    if (boss.flash > 0) boss.flash = Math.max(0, boss.flash - step);

    boss.fireTimer -= step;
    if (boss.fireTimer <= 0) {
      boss.fireTimer = pt(
        Math.max(0.65, cfg.bossFireInterval - (1 - hpFrac) * 0.45 - (bossPhase - 1) * 0.1),
      );
      const side = boss.turretSide;
      boss.turretSide = -side;
      const tx = boss.x + side * 24;
      const ty = boss.y + 13;
      const dx = player.x - tx;
      const dy = player.y - ty;
      const len = Math.hypot(dx, dy) || 1;
      const spd = (cfg.bossShotSpeed + (1 - hpFrac) * 35) * p;
      const pushShot = (angle) => {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const ax = (dx / len) * c - (dy / len) * s;
        const ay = (dx / len) * s + (dy / len) * c;
        enemyShots.push({
          x: tx,
          y: ty,
          vx: ax * spd,
          vy: ay * spd,
          kind: "boss",
        });
      };
      pushShot(0);
      if (bossPhase >= 2) {
        pushShot(-0.22);
        pushShot(0.22);
      }
      if (bossPhase >= 3) {
        pushShot(-0.46);
        pushShot(0.46);
      }
      addFlash(tx, ty, "#ffb347", 3);
    }

    bossSpawnTimer -= step;
    if (bossSpawnTimer <= 0) {
      const room = cfg.spawnMax - swarm.length;
      if (room > 0) {
        spawnSwarmEnemy();
        if (room > 1) spawnSwarmEnemy();
        if (room > 2 && bossPhase >= 3) spawnSwarmEnemy();
      }
      bossSpawnTimer = pt(Math.max(2.0, cfg.spawnInterval - (1 - hpFrac) * 0.9));
    }
  }

  function updateSwarm(step) {
    for (let i = swarm.length - 1; i >= 0; i -= 1) {
      const e = swarm[i];
      e.age += step;
      e.x += e.vx * step + Math.sin(e.age * 2.2 + e.phase) * 18 * step;
      if (e.x < 16) {
        e.x = 16;
        e.vx = Math.abs(e.vx);
      } else if (e.x > W - 16) {
        e.x = W - 16;
        e.vx = -Math.abs(e.vx);
      }
      e.y += e.vy * step;
      if (e.y >= BASE_LINE - 2) {
        addFlash(e.x, BASE_LINE, "#ff7a6b", 8);
        swarm.splice(i, 1);
        damagePlayer("breach");
        if (state !== "playing" || phase !== "play") return;
        continue;
      }
      if (Math.abs(e.x - player.x) <= 11 && Math.abs(e.y - player.y) <= 10) {
        addFlash(e.x, e.y, "#ffb347", 6);
        swarm.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("swarm");
          if (state !== "playing" || phase !== "play") return;
        }
      }
    }
  }

  function updateAsteroids(step) {
    const p = pressure();
    asteroidTimer -= step;
    if (asteroidTimer <= 0 && (boss || cfg.forgeSlag)) {
      asteroidTimer = pt(cfg.asteroidInterval);
      const hp = enemyHp(cfg.asteroidHp || 3);
      asteroids.push({
        x: rng.int(28, W - 28),
        y: TOP_HUD - 8,
        vy: (cfg.asteroidVyMin + rng.next() * (cfg.asteroidVyMax - cfg.asteroidVyMin)) * p,
        r: rng.int(6, 8),
        hp,
        maxHp: hp,
        rot: rng.next() * 6,
      });
    }
    for (let i = asteroids.length - 1; i >= 0; i -= 1) {
      const a = asteroids[i];
      a.y += a.vy * step;
      a.rot += step * 2.4;
      if (a.y + a.r >= BASE_LINE) {
        addFlash(a.x, BASE_LINE, "#ffb347", 5);
        asteroids.splice(i, 1);
        continue;
      }
      if (
        Math.abs(a.x - player.x) <= a.r + 6 &&
        Math.abs(a.y - player.y) <= a.r + 6
      ) {
        addFlash(a.x, a.y, "#ffb347", 7);
        asteroids.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("asteroid");
          if (state !== "playing" || phase !== "play") return;
        }
      }
    }
  }

  function updateLaser(step) {
    if (!laser) return;
    if (laser.state === "idle") {
      laser.timer -= step;
      if (laser.timer <= 0) {
        laser.x = LASER_LANES[rng.int(0, LASER_LANES.length - 1)];
        laser.state = "warn";
        laser.timer = cfg.laserWarn;
        laser.hit = false;
      }
    } else if (laser.state === "warn") {
      laser.timer -= step;
      if (laser.timer <= 0) {
        laser.state = "fire";
        laser.timer = cfg.laserFire;
      }
    } else if (laser.state === "fire") {
      laser.timer -= step;
      if (
        !laser.hit &&
        player.invuln <= 0 &&
        Math.abs(player.x - laser.x) <= 13
      ) {
        laser.hit = true;
        if (damagePlayer("laser") && (state !== "playing" || phase !== "play")) return;
      }
      if (laser.timer <= 0) {
        laser.state = "idle";
        const hpFrac = boss ? Math.max(0, boss.hp) / boss.maxHp : 0;
        laser.timer = pt(Math.max(2.8, cfg.laserInterval - (1 - hpFrac) * 0.9));
      }
    }
  }

  // ---------------------------------------------------------------------------
  // World 2 — Kestrel Corridor (escort, Ward, Siphon, Assayer, Cinder Breaker)
  // ---------------------------------------------------------------------------

  function setupWorld2() {
    let xs;
    let drift;
    if (cfg.id === "2-2") {
      xs = [62, 160, 258];
      drift = [10, 14, 10];
    } else if (cfg.id === "2-3") {
      xs = [62, 258];
      drift = [0, 0];
    } else {
      xs = [70, 250];
      drift = [18, 18];
    }
    tenders = xs.map((x, i) => ({
      id: i + 1,
      baseX: x,
      x,
      centerX: cfg.id === "2-1" ? (i === 0 ? 105 : 215) : x,
      y: 182,
      hull: 4,
      maxHull: 4,
      driftAmp: drift[i],
      driftPhase: i * 1.7 + 0.4,
      age: 0,
      hitFlash: 0,
      alive: true,
    }));

    const t = (sec) => pt(sec);
    if (cfg.id === "2-1") {
      w2Events = [
        { t: t(5.2), type: "wardTutorial", done: false },
        { t: t(16), type: "siphon", tenderIndex: 0, done: false },
        { t: t(21), type: "siphon", tenderIndex: 1, done: false },
        { t: t(28), type: "raiderBurst", done: false },
        { t: t(34), type: "siphon", tenderIndex: 0, done: false },
        { t: t(38), type: "siphon", tenderIndex: 1, done: false },
        { t: t(46), type: "raiderBurst", done: false },
        { t: t(52), type: "siphon", tenderIndex: 0, done: false },
        { t: t(55), type: "siphon", tenderIndex: 1, done: false },
        { t: t(63), type: "raiderBurst", done: false },
        { t: t(70), type: "siphon", tenderIndex: 0, done: false },
        { t: t(74), type: "siphon", tenderIndex: 1, done: false },
      ];
      w2SpawnTimer = pt(1.8);
    } else if (cfg.id === "2-2") {
      w2Events = [
        { t: t(8), type: "raiderBurst", done: false },
        { t: t(11), type: "siphon", tenderIndex: 0, done: false },
        { t: t(15), type: "raiderBurst", done: false },
        { t: t(18), type: "siphon", tenderIndex: 2, done: false },
        { t: t(23), type: "crossfire", done: false },
        { t: t(25), type: "siphon", tenderIndex: 1, done: false },
        { t: t(29), type: "raiderBurst", done: false },
        { t: t(34), type: "assayer", done: false },
        { t: t(43), type: "siphon", tenderIndex: 0, done: false },
        { t: t(49), type: "raiderBurst", done: false },
        { t: t(55), type: "siphon", tenderIndex: 2, done: false },
      ];
      w2SpawnTimer = pt(1.6);
    } else {
      w2Events = [{ t: t(1.6), type: "breaker", done: false }];
      w2SpawnTimer = 99;
    }
  }

  function findTenderById(id) {
    for (let i = 0; i < tenders.length; i += 1) {
      if (tenders[i].id === id && tenders[i].hull > 0) return tenders[i];
    }
    return null;
  }

  function healDamagedTender(amount = 1) {
    const want = Math.max(1, amount | 0);
    let healed = 0;
    for (let n = 0; n < want; n += 1) {
      let best = null;
      for (let i = 0; i < tenders.length; i += 1) {
        const t = tenders[i];
        if (t.hull > 0 && t.hull < t.maxHull && (!best || t.hull < best.hull)) {
          best = t;
        }
      }
      if (!best) break;
      best.hull += 1;
      best.hitFlash = 0.16;
      healed += 1;
    }
    if (healed <= 0) return false;
    for (let i = 0; i < tenders.length; i += 1) {
      const t = tenders[i];
      if (t.hull <= 0) continue;
      addFlash(t.x, t.y, "#7dffcf", 8);
      addFloater(t.x, t.y - 18, `+${healed} HULL`, "#7dffcf");
      break;
    }
    return true;
  }

  function damageTender(t, amount, source) {
    if (!t || t.hull <= 0) return;
    t.hull = Math.max(0, t.hull - amount);
    t.hitFlash = 0.32;
    addFlash(t.x, t.y, "#ff6b4a", 8);
    addFloater(t.x, t.y - 18, "TENDER -1", "#ff9f9f");
    if (source === "siphon" || source === "beam" || source === "clamp") {
      setNotice("EVAC HULL BREACHED", "#ff9f9f");
    }
    if (t.hull <= 0) {
      t.alive = false;
      addFlash(t.x, t.y, "#ffd166", 12);
    }
    let anyAlive = false;
    for (let i = 0; i < tenders.length; i += 1) {
      if (tenders[i].hull > 0) {
        anyAlive = true;
        break;
      }
    }
    if (!anyAlive) triggerOver("CONVOY LOST");
  }

  function spawnRaider(kind, x, opts = {}) {
    const baseHp = kind === "cruiser" ? cfg.raiderCruiserHp || 4 : cfg.raiderDroneHp || 2;
    const hp = enemyHp(baseHp);
    const p = pressure();
    const px = x == null ? rng.int(28, W - 28) : x;
    raiders.push({
      kind,
      x: px,
      baseX: px,
      y: opts.y == null ? TOP_HUD - 6 : opts.y,
      vx: (opts.vx == null ? rng.next() * 28 - 14 : opts.vx) * p,
      vy:
        (opts.vy == null
          ? (kind === "cruiser" ? 44 : 56) + rng.next() * 10
          : opts.vy) * p,
      amp: opts.amp == null ? 10 + rng.next() * 14 : opts.amp,
      phase: rng.next() * Math.PI * 2,
      age: 0,
      hp,
      maxHp: hp,
    });
  }

  function spawnSiphon(tenderIndex) {
    let target = tenders[tenderIndex];
    if (!target || target.hull <= 0) {
      for (let i = 0; i < tenders.length; i += 1) {
        if (tenders[i].hull > 0) {
          target = tenders[i];
          break;
        }
      }
    }
    if (!target) return;
    const px = clamp(target.x + (rng.next() * 28 - 14), 24, W - 24);
    const hp = enemyHp(cfg.siphonHp || 4);
    siphons.push({
      x: px,
      baseX: px,
      y: TOP_HUD - 4,
      targetId: target.id,
      state: "descend",
      age: 0,
      phase: rng.next() * Math.PI * 2,
      hp,
      maxHp: hp,
      drainTimer: pt(1.0),
      swayAmp: 14,
      speed: (cfg.siphonSpeed || 58) * pressure(),
    });
  }

  function spawnW2Lane(x, timer, vy, kind) {
    w2Lanes.push({
      x: clamp(x, 10, W - 10),
      timer,
      total: timer,
      vy,
      kind,
    });
  }

  function queueAimedShot(delay, x, y, spread, spd, kind) {
    shotQueue.push({ t: delay, x, y, aim: true, spread, spd, kind });
  }

  function updateTenders(step) {
    for (let i = 0; i < tenders.length; i += 1) {
      const t = tenders[i];
      if (t.hull <= 0) continue;
      t.age += step;
      if (t.hitFlash > 0) t.hitFlash = Math.max(0, t.hitFlash - step);
      let base = t.baseX;
      if (cfg.id === "2-1" && w2Time > 42) {
        const k = clamp((w2Time - 42) / 12, 0, 1);
        base = t.baseX + (t.centerX - t.baseX) * k;
      }
      const lo = cfg.id === "2-2" ? 52 : 24;
      t.x = clamp(
        base + Math.sin(t.age * 0.55 + t.driftPhase) * t.driftAmp,
        lo,
        W - lo,
      );
    }
  }

  function updateW2Raiders(step) {
    for (let i = raiders.length - 1; i >= 0; i -= 1) {
      const r = raiders[i];
      r.age += step;
      r.baseX = clamp(r.baseX + r.vx * step, 18, W - 18);
      r.y += r.vy * step;
      r.x = clamp(r.baseX + Math.sin(r.age * 2.1 + r.phase) * r.amp, 14, W - 14);
      if (r.y > H + 12) {
        raiders.splice(i, 1);
        continue;
      }
    }
  }

  function updateSiphons(step) {
    for (let i = siphons.length - 1; i >= 0; i -= 1) {
      const s = siphons[i];
      s.age += step;
      let target = findTenderById(s.targetId);
      if (!target) {
        for (let j = 0; j < tenders.length; j += 1) {
          if (tenders[j].hull > 0) {
            target = tenders[j];
            break;
          }
        }
        if (!target) return;
        s.targetId = target.id;
        if (s.state === "latched") {
          s.state = "descend";
          s.baseX = s.x;
        }
      }
      if (s.state === "descend") {
        s.y += s.speed * step;
        s.x = clamp(
          s.baseX + Math.sin(s.age * 2.4 + s.phase) * s.swayAmp,
          14,
          W - 14,
        );
        if (s.y >= target.y - 10) {
          s.state = "latched";
          s.y = target.y - 10;
          s.x = target.x;
          s.drainTimer = pt(0.85);
          addFlash(s.x, s.y, "#ff6b4a", 5);
          setNotice("SIPHON LATCHED - SHOOT IT", "#ff8fa3");
        }
      } else {
        s.x = target.x;
        s.y = target.y - 10;
        s.drainTimer -= step;
        if (s.drainTimer <= 0) {
          s.drainTimer = pt(1.9);
          damageTender(target, 1, "siphon");
          if (state !== "playing" || phase !== "play") return;
          if (target.hull <= 0) {
            s.state = "descend";
            s.baseX = s.x;
            s.targetId = -1;
          }
        }
      }
    }
  }

  function updateW2Lanes(step) {
    for (let i = w2Lanes.length - 1; i >= 0; i -= 1) {
      const lane = w2Lanes[i];
      lane.timer -= step;
      if (lane.timer <= 0) {
        enemyShots.push({
          x: lane.x,
          y: TOP_HUD + 2,
          vx: 0,
          vy: lane.vy,
          kind: lane.kind,
        });
        w2Lanes.splice(i, 1);
      }
    }
  }

  function updateShotQueue(step) {
    for (let i = shotQueue.length - 1; i >= 0; i -= 1) {
      const q = shotQueue[i];
      q.t -= step;
      if (q.t > 0) continue;
      shotQueue.splice(i, 1);
      let angleBase = 0;
      if (q.aim) {
        const dx = player.x - q.x;
        const dy = player.y - q.y;
        angleBase = Math.atan2(dy, dx);
      }
      const ang = angleBase + (q.spread || 0);
      enemyShots.push({
        x: q.x,
        y: q.y,
        vx: Math.cos(ang) * q.spd,
        vy: Math.sin(ang) * q.spd,
        kind: q.kind || "boss",
      });
    }
  }

  function spawnAssayer() {
    const hp = enemyHp(cfg.assayerHp || 56);
    assayer = {
      x: 160,
      y: -20,
      targetY: 64,
      dir: 1,
      hp,
      maxHp: hp,
      flash: 0,
      state: "enter",
      timer: pt(1.2),
      scanTimer: pt(1.0),
      beamState: "idle",
      beamTargetId: null,
      beamTimer: 0,
      beamDrainTimer: 0,
      sweepTimer: pt(1.8),
      staggerCount: 0,
      scoopHits: 0,
      combatTime: 0,
      age: 0,
    };
    setBanner("CINDER ASSAYER", "BREAK THE SCOOP ARM", 1.5, "#ffb347");
  }

  function startAssayerWithdraw() {
    if (!assayer || assayer.state === "leave") return;
    assayer.state = "leave";
    assayer.timer = pt(1.5);
    assayer.beamState = "idle";
    award(300);
    addFloater(assayer.x, assayer.y - 20, "+300", "#ffd166");
    spawnPickup(assayer.x, assayer.y, nextSupplyType());
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    setBanner("ASSAYER WITHDRAWS", "CINDER SCOUT BREAKS OFF", 1.5, "#ffd166");
  }

  function updateAssayer(step) {
    const a = assayer;
    if (!a) return;
    a.age += step;
    if (a.flash > 0) a.flash = Math.max(0, a.flash - step);

    if (a.state === "enter") {
      a.timer -= step;
      const k = clamp(1 - a.timer / pt(1.2), 0, 1);
      a.y = -20 + (a.targetY + 20) * k;
      a.x = 160 + Math.sin(a.age * 1.5) * 18;
      if (a.timer <= 0) {
        a.state = "combat";
        a.y = a.targetY;
        a.scanTimer = pt(0.8);
        a.sweepTimer = pt(1.5);
      }
      return;
    }
    if (a.state === "stagger") {
      a.timer -= step;
      a.y = a.targetY;
      if (a.timer <= 0) {
        a.state = "combat";
        a.scanTimer = pt(1.2);
        a.sweepTimer = pt(1.6);
      }
      return;
    }
    if (a.state === "leave") {
      a.timer -= step;
      a.y -= 70 * pressure() * step;
      a.x = clamp(a.x + Math.sin(a.age * 3) * 20 * step, 54, W - 54);
      if (a.timer <= 0) {
        assayer = null;
        if (!w2ExitPending) {
          w2ExitPending = true;
          w2ExitTimer = 2.0;
          setBanner("TENDERS CLEARED", "GATE OPEN - EVACUEES MOVING", 2.0, "#ffd166");
        }
      }
      return;
    }

    const p = pressure();
    a.combatTime += step;
    a.x += a.dir * (34 + (1 - a.hp / a.maxHp) * 18) * p * step;
    if (a.x < 66) {
      a.x = 66;
      a.dir = 1;
    } else if (a.x > W - 66) {
      a.x = W - 66;
      a.dir = -1;
    }
    a.y = a.targetY + Math.sin(a.age * 2.0) * 4;

    a.sweepTimer -= step;
    if (a.sweepTimer <= 0 && a.beamState !== "beam") {
      a.sweepTimer = pt(2.8);
      const sx = a.x;
      const sy = a.y + 14;
      const spd = 98 * p;
      queueAimedShot(0, sx, sy, 0, spd, "boss");
      queueAimedShot(0.16, sx, sy, 0.12, spd, "boss");
      queueAimedShot(0.32, sx, sy, -0.12, spd, "boss");
      addFlash(sx, sy, "#ffb347", 3);
    }

    if (a.beamState === "idle") {
      a.scanTimer -= step;
      if (a.scanTimer <= 0) {
        let target = null;
        for (let i = 0; i < tenders.length; i += 1) {
          const t = tenders[i];
          if (t.hull <= 0) continue;
          if (!target || t.hull < target.hull) target = t;
        }
        if (target) {
          a.beamState = "scan";
          a.beamTimer = pt(1.2);
          a.beamTargetId = target.id;
          setNotice("HARVEST BEAM LOCK", "#ffd166");
        } else {
          a.scanTimer = pt(1.4);
        }
      }
    } else if (a.beamState === "scan") {
      const target = findTenderById(a.beamTargetId);
      if (!target) {
        a.beamState = "idle";
        a.scanTimer = pt(1.4);
      } else {
        a.beamTimer -= step;
        if (a.beamTimer <= 0) {
          a.beamState = "beam";
          a.beamTimer = pt(1.8);
          a.beamDrainTimer = pt(0.35);
        }
      }
    } else if (a.beamState === "beam") {
      const target = findTenderById(a.beamTargetId);
      if (!target) {
        a.beamState = "idle";
        a.scanTimer = pt(1.8);
      } else {
        a.beamTimer -= step;
        a.beamDrainTimer -= step;
        if (a.beamDrainTimer <= 0) {
          a.beamDrainTimer = pt(1.15);
          damageTender(target, 1, "beam");
          if (state !== "playing" || phase !== "play") return;
          if (target.hull <= 0) {
            a.beamState = "idle";
            a.scanTimer = pt(1.8);
          }
        }
        if (a.beamState === "beam" && a.beamTimer <= 0) {
          a.beamState = "idle";
          a.scanTimer = pt(2.0);
        }
      }
    }

    if (
      a.state === "combat" &&
      (a.staggerCount >= 3 || a.combatTime >= pt(34) || a.hp <= 0)
    ) {
      startAssayerWithdraw();
    }
  }

  function damageAssayerBody(x, y) {
    if (!assayer || assayer.state === "enter" || assayer.state === "leave") return;
    assayer.hp = Math.max(0, assayer.hp - 1);
    assayer.flash = 0.12;
    addFlash(x, y, "#ffd166", 4);
    if (assayer.hp <= 0) startAssayerWithdraw();
  }

  function damageAssayerScoop(x, y) {
    if (!assayer || assayer.state !== "combat") return;
    assayer.hp = Math.max(0, assayer.hp - 1);
    assayer.scoopHits += 1;
    assayer.flash = 0.12;
    addFlash(x, y, "#8fe8ff", 4);
    if (assayer.hp <= 0) {
      startAssayerWithdraw();
      return;
    }
    if (assayer.scoopHits >= 5) {
      assayer.scoopHits = 0;
      assayer.staggerCount += 1;
      award(150);
      addFloater(assayer.x, assayer.y - 18, "STAGGER", "#8fe8ff");
      addFlash(assayer.x, assayer.y, "#8fe8ff", 10);
      if (assayer.staggerCount >= 3) {
        startAssayerWithdraw();
      } else {
        assayer.state = "stagger";
        assayer.timer = pt(1.7);
        assayer.beamState = "idle";
        assayer.scanTimer = pt(1.4);
        setNotice("ASSAYER STAGGERED", "#8fe8ff");
      }
    }
  }

  function spawnBreaker() {
    const hp = enemyHp(cfg.breakerHp || 120);
    breaker = {
      x: 160,
      y: TOP_HUD - 34,
      targetY: 66,
      hp,
      maxHp: hp,
      flash: 0,
      phase: 1,
      phasePause: pt(0.9),
      age: 0,
      dir: 1,
      burstTimer: pt(1.8),
      clampTimer: pt(1.8),
      clamp: null,
      ventTimer: 0,
      fanTimer: pt(2.2),
      spiralTimer: pt(1.0),
      spiralStep: 0,
      addTimer: pt(0.2),
      entering: true,
      enterTimer: pt(1.0),
    };
    setBanner("CINDER BREAKER", "BREAK CLAMPS - HIT EXPOSED VENTS", 1.6, "#ffb347");
  }

  function startClamp() {
    if (!breaker) return;
    const alive = [];
    for (let i = 0; i < tenders.length; i += 1) {
      if (tenders[i].hull > 0) alive.push(tenders[i]);
    }
    if (alive.length === 0) return;
    const t = alive[rng.int(0, alive.length - 1)];
    const dropDur = pt(breaker.phase === 1 ? 1.2 : 1.5);
    const hp = enemyHp(cfg.clampHp || 6);
    breaker.clamp = {
      x: t.x,
      y: TOP_HUD + 4,
      startY: TOP_HUD + 4,
      targetY: t.y - 8,
      targetId: t.id,
      state: "warn",
      timer: pt(1.0),
      dropDur,
      hp,
      maxHp: hp,
      age: 0,
    };
    setNotice("CLAMP INBOUND - SHOOT IT", "#ffd166");
  }

  function updateClamp(step) {
    if (!breaker || !breaker.clamp) return;
    const c = breaker.clamp;
    c.age += step;
    const target = findTenderById(c.targetId);
    if (target) c.x = target.x;
    if (c.state === "warn") {
      c.timer -= step;
      if (c.timer <= 0) {
        c.state = "drop";
        c.timer = c.dropDur;
        c.startY = c.y;
      }
      return;
    }
    const prog = clamp(1 - c.timer / c.dropDur, 0, 1);
    c.y = c.startY + (c.targetY - c.startY) * prog;
    c.timer -= step;
    if (c.timer <= 0) {
      c.y = c.targetY;
      if (target) {
        damageTender(target, 1, "clamp");
        if (state !== "playing" || phase !== "play") return;
      }
      addFlash(c.x, c.y, "#ff6b4a", 9);
      breaker.clamp = null;
      breaker.clampTimer = pt(breaker.phase === 1 ? 3.3 : 4.0);
    }
  }

  function damageClamp(x, y) {
    if (!breaker || !breaker.clamp) return;
    const c = breaker.clamp;
    c.hp -= 1;
    addFlash(x, y, c.hp > 0 ? "#ffd166" : "#8fe8ff", 4);
    if (c.hp > 0) return;
    breaker.clamp = null;
    breaker.ventTimer = pt(2.5);
    breaker.clampTimer = pt(breaker.phase === 1 ? 3.0 : 3.6);
    award(100);
    addFloater(c.x, c.y - 8, "+100", "#8fe8ff");
    addFlash(c.x, c.y, "#8fe8ff", 10);
    setNotice("COOLING VENT OPEN", "#8fe8ff");
  }

  function startFan() {
    if (!breaker) return;
    const lanes = [40, 96, 160, 224, 280];
    let nearest = 0;
    let best = 999;
    for (let i = 0; i < lanes.length; i += 1) {
      const d = Math.abs(player.x - lanes[i]);
      if (d < best) {
        best = d;
        nearest = i;
      }
    }
    const gapStart = rng.next() < 0.5 ? nearest : (nearest + 4) % 5;
    const safeB = (gapStart + 1) % 5;
    const p = pressure();
    for (let i = 0; i < lanes.length; i += 1) {
      if (i === gapStart || i === safeB) continue;
      spawnW2Lane(lanes[i], pt(1.25), 84 * p, "fan");
    }
  }

  function fireSpiral() {
    const b = breaker;
    if (!b) return;
    const angles = [-58, -35, -12, 11, 34, 57];
    const gapA = b.spiralStep % 6;
    const gapB = (gapA + 3) % 6;
    const p = pressure();
    for (let i = 0; i < 6; i += 1) {
      if (i === gapA || i === gapB) continue;
      const ang = (angles[i] * Math.PI) / 180;
      enemyShots.push({
        x: b.x,
        y: b.y + 16,
        vx: Math.sin(ang) * 60 * p,
        vy: Math.cos(ang) * 60 * p,
        kind: "spiral",
      });
    }
    b.spiralStep = (b.spiralStep + 1) % 6;
    addFlash(b.x, b.y + 16, "#ff9f6b", 3);
  }

  function damageBreaker(amount, x, y) {
    if (!breaker || breaker.entering) return;
    breaker.hp = Math.max(0, breaker.hp - amount);
    breaker.flash = 0.12;
    addFlash(x, y, breaker.phase === 3 ? "#fff3b0" : "#ffd166", 4);
    if (breaker.hp <= 0) defeatBreaker();
  }

  function defeatBreaker() {
    if (!breaker) return;
    const b = breaker;
    award(600);
    addFloater(b.x, b.y - 24, "+600", "#ffd166");
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      addFlash(
        b.x + Math.cos(a) * 30,
        b.y + Math.sin(a) * 18,
        i % 2 === 0 ? "#ffd166" : "#ff6b4a",
        6,
      );
    }
    breaker = null;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    raiders = [];
    siphons = [];
    clearLevel();
  }

  function updateBreaker(step) {
    const b = breaker;
    if (!b) return;
    b.age += step;
    if (b.flash > 0) b.flash = Math.max(0, b.flash - step);

    if (b.entering) {
      b.enterTimer -= step;
      const k = clamp(1 - b.enterTimer / pt(1.0), 0, 1);
      b.y = TOP_HUD - 34 + (b.targetY - (TOP_HUD - 34)) * k;
      if (b.enterTimer <= 0) {
        b.entering = false;
        b.y = b.targetY;
      }
      return;
    }

    const p = pressure();
    const frac = b.hp / b.maxHp;
    const np = frac > 2 / 3 ? 1 : frac > 1 / 3 ? 2 : 3;
    if (np !== b.phase) {
      b.phase = np;
      b.phasePause = pt(0.8);
      b.burstTimer = pt(1.3);
      if (np === 2) {
        b.clamp = null;
        b.fanTimer = pt(0.5);
        b.addTimer = pt(0.15);
        setBanner("BREAKER PHASE 2", "FAN ARRAY - WATCH THE LANES", 1.2, "#8fe8ff", true);
      } else if (np === 3) {
        b.clamp = null;
        b.spiralTimer = pt(0.8);
        setBanner("BREAKER OVERHEAT", "VENTS EXPOSED - KEEP FIRING", 1.2, "#fff3b0", true);
      } else {
        setBanner("BREAKER PHASE 1", "CLAMP ARRAY", 1.2, "#ffb347", true);
      }
    }

    if (b.ventTimer > 0) b.ventTimer = Math.max(0, b.ventTimer - step);

    if (b.phase === 1) {
      b.x += 30 * p * b.dir * step;
      if (b.x < 94) {
        b.x = 94;
        b.dir = 1;
      } else if (b.x > W - 94) {
        b.x = W - 94;
        b.dir = -1;
      }
      b.y = b.targetY + Math.sin(b.age * 1.7) * 3;
    } else if (b.phase === 2) {
      b.x += 40 * p * b.dir * step;
      if (b.x < 80) {
        b.x = 80;
        b.dir = 1;
      } else if (b.x > W - 80) {
        b.x = W - 80;
        b.dir = -1;
      }
      b.y = b.targetY + Math.sin(b.age * 2.2) * 3;
    } else {
      b.x += (160 - b.x) * Math.min(1, 3 * p * step);
      b.y = b.targetY + Math.sin(b.age * 2.5) * 2;
    }

    if (b.phasePause > 0) {
      b.phasePause = Math.max(0, b.phasePause - step);
      return;
    }

    if (b.phase !== 3) {
      b.burstTimer -= step;
      if (b.burstTimer <= 0) {
        b.burstTimer = pt(b.phase === 1 ? 2.5 : 2.3);
        const side = Math.floor(b.age * 2) % 2 === 0 ? -1 : 1;
        const tx = b.x + side * 26;
        const ty = b.y + 14;
        const spd = (b.phase === 1 ? 96 : 102) * p;
        queueAimedShot(0, tx, ty, 0, spd, "boss");
        if (b.phase === 2) {
          queueAimedShot(0, tx, ty, 0.15, spd, "boss");
          queueAimedShot(0, tx, ty, -0.15, spd, "boss");
        }
        addFlash(tx, ty, "#ffb347", 3);
      }
    }

    if (b.phase !== 3) {
      if (!b.clamp) {
        b.clampTimer -= step;
        if (b.clampTimer <= 0) startClamp();
      } else {
        updateClamp(step);
        if (state !== "playing" || phase !== "play") return;
      }
    } else if (b.clamp) {
      b.clamp = null;
    }

    if (b.phase === 2) {
      b.fanTimer -= step;
      if (b.fanTimer <= 0) {
        b.fanTimer = pt(3.0);
        startFan();
      }
      b.addTimer -= step;
      if (b.addTimer <= 0) {
        b.addTimer = pt(7.0);
        if (raiders.length < 4) {
          spawnRaider(rng.next() < 0.35 ? "cruiser" : "drone");
          if (raiders.length < 2) spawnRaider("drone");
        }
      }
    }

    if (b.phase === 3) {
      b.spiralTimer -= step;
      if (b.spiralTimer <= 0) {
        b.spiralTimer = pt(0.95);
        fireSpiral();
      }
    }
  }

  function handleW2Event(e) {
    if (e.type === "wardTutorial") {
      tutorialWardDone = true;
      spawnRaider("drone", 160, { y: 46, vy: 24, amp: 0, vx: 0 });
      queueAimedShot(0.8, 160, 48, 0, 60, "drone");
      wardPromptTimer = 4.2;
      setNotice("TAP B WARD - DEFLECTS SHOTS", "#8fe8ff");
    } else if (e.type === "siphon") {
      spawnSiphon(e.tenderIndex || 0);
    } else if (e.type === "raiderBurst") {
      const p = pressure();
      spawnRaider(rng.next() < 0.4 ? "cruiser" : "drone");
      spawnRaider("drone");
      if (p >= 1.2) spawnRaider("drone");
    } else if (e.type === "crossfire") {
      const xs = [62, 100, 138, 176, 214, 252];
      const p = pressure();
      for (let i = 0; i < xs.length; i += 1) {
        spawnW2Lane(xs[i], pt(1.0 + i * 0.26), 64 * p, "crossfire");
      }
      setNotice("CROSSFIRE SWEEP - WEAVE THE GATE", "#ffd166");
    } else if (e.type === "assayer") {
      spawnAssayer();
    } else if (e.type === "breaker") {
      spawnBreaker();
    }
  }

  function updateWorld2(step) {
    w2Time += step;
    stageTime += step;
    if (wardPromptTimer > 0) wardPromptTimer = Math.max(0, wardPromptTimer - step);

    for (let i = 0; i < w2Events.length; i += 1) {
      const e = w2Events[i];
      if (!e.done && w2Time >= e.t) {
        e.done = true;
        handleW2Event(e);
        if (state !== "playing" || phase !== "play") return;
      }
    }

    if (cfg.id === "2-1") {
      if (w2Time < pt(84) && raiders.length < 6) {
        w2SpawnTimer -= step;
        if (w2SpawnTimer <= 0) {
          w2SpawnTimer = pt(w2Time < pt(18) ? 2.9 : 3.1);
          spawnRaider(rng.next() < 0.3 ? "cruiser" : "drone");
          if (w2Time > pt(10) && raiders.length < 5 && rng.next() < 0.42) {
            spawnRaider("drone");
          }
        }
      }
    } else if (cfg.id === "2-2") {
      if (!w2ExitPending && raiders.length < 6) {
        w2SpawnTimer -= step;
        if (w2SpawnTimer <= 0) {
          w2SpawnTimer = pt(2.9);
          spawnRaider(rng.next() < 0.35 ? "cruiser" : "drone");
          if (w2Time > pt(9) && raiders.length < 5 && rng.next() < 0.38) {
            spawnRaider("drone");
          }
        }
      }
    }

    updateTenders(step);
    updateW2Raiders(step);
    if (state !== "playing" || phase !== "play") return;
    updateSiphons(step);
    if (state !== "playing" || phase !== "play") return;
    updateW2Lanes(step);
    updateShotQueue(step);

    if (assayer) {
      updateAssayer(step);
      if (state !== "playing" || phase !== "play") return;
    }
    if (breaker) {
      updateBreaker(step);
      if (state !== "playing" || phase !== "play") return;
    }

    if (cfg.id === "2-1" && phase === "play" && w2Time >= pt(84) && siphons.length === 0) {
      clearLevel();
      return;
    }
    if (cfg.id === "2-2" && w2ExitPending) {
      w2ExitTimer -= step;
      if (w2ExitTimer <= 0) {
        clearLevel();
        return;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // World 3-4 — Halcyon Yard (RECLAIM) and Cinder Forge (DETER)
  // X Focus lance, Y Surge overdrive, named rivals, gauntlet and final boss.
  // ---------------------------------------------------------------------------

  function setupYardForge() {
    yardTime = 0;
    foes = [];
    rival = null;
    rivalQueue = [];
    gauntletDelay = 0;
    harvester = null;
    forge = null;
    yardEvents = [];
    masteryPromptTimer = 0;
    const t = (sec) => pt(sec);
    if (cfg.id === "3-1") {
      yardEvents = [
        { t: t(3.0), type: "tutorialX", done: false },
        { t: t(6.0), type: "foeBurst", count: 2, done: false },
        { t: t(12.0), type: "foeBurst", count: 2, done: false },
        { t: t(18.0), type: "foeBurst", count: 3, done: false },
        { t: t(24.0), type: "foeBurst", count: 3, done: false },
        { t: t(28.0), type: "supply", kind: "repair", done: false },
        { t: t(30.5), type: "foeBurst", count: 3, done: false },
        { t: t(36.5), type: "foeBurst", count: 3, done: false },
        { t: t(41.5), type: "foeBurst", count: 4, done: false },
      ];
    } else if (cfg.id === "3-2") {
      yardEvents = [
        { t: t(2.2), type: "rival", kind: "assayer2", done: false },
        { t: t(10.0), type: "foeBurst", count: 2, done: false },
        { t: t(19.0), type: "foeBurst", count: 2, done: false },
        { t: t(22.0), type: "supply", kind: "repair", done: false },
        { t: t(28.0), type: "foeBurst", count: 2, done: false },
        { t: t(37.0), type: "foeBurst", count: 2, done: false },
        { t: t(46.0), type: "foeBurst", count: 2, done: false },
      ];
    } else if (cfg.id === "3-3") {
      yardEvents = [
        { t: t(1.8), type: "harvester", done: false },
        { t: t(14.0), type: "supply", kind: "repair", done: false },
        { t: t(18.0), type: "foeBurst", count: 2, done: false },
        { t: t(31.0), type: "foeBurst", count: 2, done: false },
        { t: t(34.0), type: "supply", kind: "repair", done: false },
        { t: t(46.0), type: "foeBurst", count: 2, done: false },
      ];
    } else if (cfg.id === "4-1") {
      yardEvents = [
        { t: t(3.0), type: "tutorialY", done: false },
        { t: t(6.0), type: "foeBurst", count: 2, done: false },
        { t: t(12.0), type: "foeBurst", count: 3, done: false },
        { t: t(18.0), type: "foeBurst", count: 3, done: false },
        { t: t(24.0), type: "foeBurst", count: 3, done: false },
        { t: t(28.0), type: "supply", kind: "repair", done: false },
        { t: t(30.5), type: "foeBurst", count: 4, done: false },
        { t: t(36.5), type: "foeBurst", count: 4, done: false },
        { t: t(42.5), type: "foeBurst", count: 4, done: false },
        { t: t(48.0), type: "foeBurst", count: 4, done: false },
      ];
    } else if (cfg.id === "4-2") {
      rivalQueue = ["assayer2", "marshal"];
      yardEvents = [
        { t: t(2.2), type: "gauntletStart", done: false },
        { t: t(15.0), type: "foeBurst", count: 2, done: false },
        { t: t(20.0), type: "supply", kind: "repair", done: false },
        { t: t(29.0), type: "foeBurst", count: 2, done: false },
        { t: t(36.0), type: "supply", kind: "repair", done: false },
        { t: t(43.0), type: "foeBurst", count: 2, done: false },
      ];
    } else {
      yardEvents = [
        { t: t(1.8), type: "forge", done: false },
        { t: t(18.0), type: "foeBurst", count: 2, done: false },
        { t: t(22.0), type: "supply", kind: "repair", done: false },
        { t: t(34.0), type: "foeBurst", count: 2, done: false },
        { t: t(38.0), type: "supply", kind: "repair", done: false },
        { t: t(52.0), type: "foeBurst", count: 2, done: false },
      ];
    }
    if (cfg.forgeSlag) asteroidTimer = pt((cfg.asteroidInterval || 3.4) * 0.75);
  }

  function rivalName(kind) {
    return kind === "marshal" ? "CINDER MARSHAL" : "ASSAYER MK II";
  }

  function spawnFoe(kind, x) {
    const baseHp =
      kind === "hauler"
        ? cfg.foeHaulerHp || 7
        : kind === "cruiser"
          ? cfg.foeCruiserHp || 4
          : cfg.foeDroneHp || 2;
    const hp = enemyHp(baseHp);
    const p = pressure();
    const px = x == null ? rng.int(26, W - 26) : clamp(x, 18, W - 18);
    foes.push({
      kind,
      x: px,
      baseX: px,
      y: TOP_HUD - 8,
      vx: (rng.next() * 22 - 11) * p,
      vy:
        ((kind === "hauler" ? 30 : kind === "cruiser" ? 38 : 48) +
          rng.next() * 10) *
        p,
      amp: 8 + rng.next() * 10,
      phase: rng.next() * Math.PI * 2,
      age: rng.next() * 2,
      shotTimer: pt(2.4 + rng.next() * 1.8),
      styleIdx: rng.int(0, cfg.styles.length - 1),
      hp,
      maxHp: hp,
    });
  }

  function spawnFoeBurst(count) {
    const n = Math.max(1, count | 0);
    const mix = cfg.foeMix || ["drone", "cruiser"];
    const maxFoes = 10 + (pressure() >= 1.25 ? 2 : 0);
    for (let i = 0; i < n; i += 1) {
      if (foes.length >= maxFoes) break;
      const kind = mix[rng.int(0, mix.length - 1)];
      const x = 26 + rng.next() * (W - 52);
      spawnFoe(kind, x);
    }
  }

  function setMasteryPrompt(text, color, time = 4.2) {
    masteryPromptText = text;
    masteryPromptColor = color;
    masteryPromptTimer = time;
  }

  function spawnRival(kind) {
    const isMarshal = kind === "marshal";
    const baseHp = isMarshal
      ? cfg.marshalHp || 110
      : cfg.id === "4-2"
        ? cfg.gauntletRivalHp || 44
        : cfg.rivalHp || 80;
    const hp = enemyHp(baseHp);
    const plate = isMarshal ? 0 : cfg.rivalPlate || 4;
    rival = {
      kind,
      x: W / 2,
      y: -24,
      targetY: 64,
      dir: 1,
      hp,
      maxHp: hp,
      flash: 0,
      phase: 1,
      age: 0,
      entering: true,
      enterTimer: pt(1.0),
      burstTimer: pt(2.4),
      laneTimer: pt(5.0),
      addTimer: pt(10.5),
      pause: 0,
      plate,
      plateMax: plate,
      armor: isMarshal ? cfg.marshalArmor || 8 : 0,
      armorMax: isMarshal ? cfg.marshalArmor || 8 : 0,
    };
    const nm = rivalName(kind);
    if (cfg.id === "4-2") {
      setBanner(
        `GAUNTLET: ${nm}`,
        isMarshal ? "FINAL RIVAL - BREAK THE ARCS" : "REMATCH - ASSAYER MK II",
        1.6,
        cfg.accent,
        true,
      );
    } else {
      setBanner(nm, "PLATING BLOCKS SHOTS - FOCUS PIERCES", 1.6, cfg.accent, true);
    }
    addFlash(W / 2, 44, cfg.accent, 10);
  }

  function spawnHarvester() {
    const hp = enemyHp(cfg.harvesterHp || 125);
    const plate = cfg.harvesterPlate || 6;
    harvester = {
      x: W / 2,
      y: -30,
      targetY: 60,
      dir: 1,
      hp,
      maxHp: hp,
      flash: 0,
      phase: 1,
      age: 0,
      entering: true,
      enterTimer: pt(1.4),
      pause: pt(1.0),
      plate,
      plateMax: plate,
      burstTimer: pt(2.6),
      laneTimer: pt(5.2),
      addTimer: pt(11.0),
      spiralTimer: pt(1.4),
      spiralStep: 0,
    };
    setBanner("CINDER HARVESTER", "BREAK THE FRONT PLATE - FOCUS PIERCES", 1.6, cfg.accent);
  }

  function spawnForge() {
    const hp = enemyHp(cfg.forgeHp || 150);
    forge = {
      x: W / 2,
      y: -34,
      targetY: 60,
      dir: 1,
      hp,
      maxHp: hp,
      flash: 0,
      phase: 1,
      age: 0,
      entering: true,
      enterTimer: pt(1.6),
      pause: pt(0.8),
      burstTimer: pt(2.5),
      laneTimer: pt(3.8),
      addTimer: pt(10.5),
      spiralTimer: pt(1.45),
      spiralStep: 0,
      lanceTimer: pt(3.4),
    };
    setBanner("FORGE HEART", "FINAL STRONGHOLD - ALL VERBS ONLINE", 1.8, cfg.accent);
  }

  function handleYardEvent(e) {
    if (e.type === "tutorialX") {
      setMasteryPrompt("HOLD X + A - FOCUS LANCE", "#8fe8ff");
      setNotice("HOLD X + A - FOCUS LANCE", "#8fe8ff");
      addFlash(player.x, player.y - 10, "#8fe8ff", 6);
    } else if (e.type === "tutorialY") {
      surge = Math.max(surge, SURGE_MAX);
      setMasteryPrompt("TAP Y - SURGE OVERDRIVE", "#ffd166");
      setNotice("SURGE READY - TAP Y FOR OVERDRIVE", "#ffd166");
      addFlash(player.x, player.y - 10, "#ffd166", 8);
    } else if (e.type === "foeBurst") {
      spawnFoeBurst(e.count || 2);
    } else if (e.type === "supply") {
      spawnPickup(160, TOP_HUD + 2, e.kind || nextSupplyType());
    } else if (e.type === "rival") {
      spawnRival(e.kind || "assayer2");
    } else if (e.type === "gauntletStart") {
      if (rivalQueue.length > 0 && !rival) spawnRival(rivalQueue.shift());
    } else if (e.type === "harvester") {
      spawnHarvester();
    } else if (e.type === "forge") {
      spawnForge();
    }
  }

  function updateFoes(step) {
    const p = pressure();
    for (let i = foes.length - 1; i >= 0; i -= 1) {
      const f = foes[i];
      f.age += step;
      f.baseX = clamp(f.baseX + f.vx * step, 16, W - 16);
      f.y += f.vy * step;
      f.x = clamp(f.baseX + Math.sin(f.age * 2.0 + f.phase) * f.amp, 14, W - 14);
      if (f.y > H + 14) {
        foes.splice(i, 1);
        continue;
      }
      const hw = f.kind === "hauler" ? 15 : f.kind === "cruiser" ? 11 : 9;
      const hh = f.kind === "hauler" ? 11 : f.kind === "cruiser" ? 8 : 6;
      f.shotTimer -= step;
      if (f.shotTimer <= 0 && f.y > TOP_HUD + 12 && f.y < BASE_LINE - 38) {
        f.shotTimer = pt(
          f.kind === "hauler" ? 3.3 : f.kind === "cruiser" ? 3.5 : 4.0,
        );
        const sy = f.y + 6;
        const spd = (cfg.foeShotSpeed || 90) * 0.8 * p;
        if (f.kind === "hauler") {
          const base = Math.atan2(player.y - sy, player.x - f.x);
          const offs = [-0.26, 0, 0.26];
          for (let k = 0; k < offs.length; k += 1) {
            enemyShots.push({
              x: f.x,
              y: sy,
              vx: Math.cos(base + offs[k]) * spd,
              vy: Math.sin(base + offs[k]) * spd,
              kind: "forge",
            });
          }
        } else {
          const dx = player.x - f.x;
          const dy = player.y - sy;
          const len = Math.hypot(dx, dy) || 1;
          enemyShots.push({
            x: f.x,
            y: sy,
            vx: (dx / len) * spd,
            vy: (dy / len) * spd,
            kind: "forge",
          });
        }
        addFlash(f.x, sy, "#ffb347", 2);
      }
      if (
        Math.abs(f.x - player.x) <= hw + 5 &&
        Math.abs(f.y - player.y) <= hh + 5
      ) {
        addFlash(f.x, f.y, "#ffb347", 6);
        foes.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("foe");
          if (state !== "playing" || phase !== "play") return;
        }
        continue;
      }
      if (f.y + hh >= BASE_LINE) {
        addFlash(f.x, BASE_LINE, "#ff7a6b", 6);
        addFloater(f.x, BASE_LINE - 8, "ESCAPED", "#ffb347");
        foes.splice(i, 1);
      }
    }
  }

  function foeScore(kind) {
    const base = kind === "hauler" ? 70 : kind === "cruiser" ? 40 : 20;
    return base + level * 4;
  }

  function hitFoe(f, dmg, x, y) {
    const amount = Math.max(1, dmg || 1);
    f.hp -= amount;
    if (f.hp > 0) {
      addFlash(x, y, "#ffd166", 4);
      return false;
    }
    const style = cfg.styles[f.styleIdx % cfg.styles.length];
    addFlash(f.x, f.y, style.main, 7);
    const gained = award(foeScore(f.kind));
    addFloater(f.x, f.y - 8, `+${gained}`, cfg.accent2);
    maybeDrop(f.x, f.y);
    addSurge(2);
    return true;
  }

  function updateRival(step) {
    const r = rival;
    if (!r) return;
    r.age += step;
    if (r.flash > 0) r.flash = Math.max(0, r.flash - step);
    if (r.entering) {
      r.enterTimer -= step;
      const k = clamp(1 - r.enterTimer / pt(1.0), 0, 1);
      r.y = -24 + (r.targetY + 24) * k;
      if (r.enterTimer <= 0) {
        r.entering = false;
        r.y = r.targetY;
      }
      return;
    }
    if (r.pause > 0) {
      r.pause = Math.max(0, r.pause - step);
      return;
    }
    const p = pressure();
    const isMarshal = r.kind === "marshal";
    const speed = isMarshal ? 24 : 34;
    r.x += speed * p * r.dir * step;
    const edge = isMarshal ? 84 : 70;
    if (r.x < edge) {
      r.x = edge;
      r.dir = 1;
    } else if (r.x > W - edge) {
      r.x = W - edge;
      r.dir = -1;
    }
    r.y = r.targetY + Math.sin(r.age * 1.8) * 4;
    const frac = Math.max(0, r.hp) / r.maxHp;
    const np = frac > 0.5 ? 1 : 2;
    if (np !== r.phase) {
      r.phase = np;
      r.pause = pt(0.8);
      r.laneTimer = pt(1.8);
      enemyShots = [];
      shotQueue = [];
      w2Lanes = [];
      setBanner(
        `${rivalName(r.kind)} PHASE 2`,
        isMarshal ? "ARC BARRAGE - KEEP MOVING" : "SWEEP LOCK - MIND THE LANES",
        1.2,
        "#ffd166",
        true,
      );
      return;
    }
    r.burstTimer -= step;
    if (r.burstTimer <= 0) {
      r.burstTimer = pt(isMarshal ? 2.15 : 2.45);
      const sy = r.y + 14;
      const spd = (isMarshal ? 90 : 88) * p;
      queueAimedShot(0, r.x, sy, 0, spd, "boss");
      queueAimedShot(0.16, r.x, sy, 0.18, spd, "boss");
      if (r.phase >= 2) queueAimedShot(0.32, r.x, sy, -0.18, spd, "boss");
      addFlash(r.x, sy, "#ffb347", 3);
    }
    r.laneTimer -= step;
    if (r.laneTimer <= 0) {
      r.laneTimer = pt(isMarshal ? 4.4 : 5.2);
      const lanes = [48, 104, 160, 216, 272];
      const avoid = rng.int(0, lanes.length - 1);
      const count = isMarshal ? 2 : 1;
      let fired = 0;
      for (let i = 0; i < lanes.length && fired < count; i += 1) {
        if (i === avoid || i === (avoid + 2) % 5) continue;
        spawnW2Lane(lanes[i], pt(1.3), (isMarshal ? 66 : 60) * p, "crossfire");
        fired += 1;
      }
    }
    r.addTimer -= step;
    if (r.addTimer <= 0) {
      r.addTimer = pt(isMarshal ? 10.0 : 11.0);
      if (foes.length < 2) spawnFoe(rng.next() < 0.5 ? "drone" : "cruiser");
    }
  }

  function damageRival(dmg, x, y, b) {
    const r = rival;
    if (!r || r.entering) return;
    const amount = Math.max(1, dmg || 1);
    const isFocus = Boolean(b && b.focus);
    r.flash = 0.12;
    if (r.kind === "assayer2" && r.plate > 0 && !isFocus) {
      r.plate = Math.max(0, r.plate - amount);
      addFlash(x, y, "#ffd166", 4);
      if (r.plate <= 0) {
        addFloater(r.x, r.y - 22, "PLATE BROKEN", "#8fe8ff");
        setNotice("ASSAYER PLATING BROKEN", "#8fe8ff");
        addFlash(r.x, r.y, "#8fe8ff", 10);
      }
      return;
    }
    if (r.kind === "marshal" && r.armor > 0) {
      if (isFocus) {
        r.armor = Math.max(0, r.armor - amount * 2);
        r.hp -= amount;
        addFlash(x, y, "#8fe8ff", 5);
      } else {
        r.armor = Math.max(0, r.armor - amount);
        addFlash(x, y, "#ffd166", 4);
      }
      if (r.armor <= 0) {
        setNotice("MARSHAL ARCS DOWN", "#8fe8ff");
        addFlash(r.x, r.y, "#8fe8ff", 10);
      }
    } else {
      r.hp -= amount;
      addFlash(x, y, isFocus ? "#8fe8ff" : "#ffd166", 4);
    }
    if (r.hp <= 0) {
      r.hp = 0;
      defeatRival();
    }
  }

  function defeatRival() {
    const r = rival;
    if (!r) return;
    const isMarshal = r.kind === "marshal";
    const gained = award(isMarshal ? 700 : 450);
    addFloater(r.x, r.y - 22, `+${gained}`, "#ffd166");
    for (let i = 0; i < 10; i += 1) {
      const a = (i / 10) * Math.PI * 2;
      addFlash(
        r.x + Math.cos(a) * 28,
        r.y + Math.sin(a) * 16,
        i % 2 === 0 ? "#ffd166" : "#ff6b4a",
        6,
      );
    }
    spawnPickup(
      clamp(r.x, 24, W - 24),
      r.y,
      rivalQueue.length > 0 ? "repair" : nextSupplyType(),
    );
    rival = null;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    if (rivalQueue.length > 0) {
      gauntletDelay = pt(2.0);
      setBanner(
        `${rivalName(r.kind)} DOWN`,
        `NEXT: ${rivalName(rivalQueue[0])} INBOUND`,
        1.8,
        "#ffd166",
      );
    } else if (cfg.mode === "yard-rival" || cfg.mode === "forge-gauntlet") {
      foes = [];
      clearLevel();
    }
  }

  function updateHarvester(step) {
    const h = harvester;
    if (!h) return;
    h.age += step;
    if (h.flash > 0) h.flash = Math.max(0, h.flash - step);
    if (h.entering) {
      h.enterTimer -= step;
      const k = clamp(1 - h.enterTimer / pt(1.4), 0, 1);
      h.y = -30 + (h.targetY + 30) * k;
      if (h.enterTimer <= 0) {
        h.entering = false;
        h.y = h.targetY;
        h.pause = pt(0.8);
      }
      return;
    }
    if (h.pause > 0) {
      h.pause = Math.max(0, h.pause - step);
      return;
    }
    const p = pressure();
    const frac = Math.max(0, h.hp) / h.maxHp;
    const np = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (np !== h.phase) {
      h.phase = np;
      h.pause = pt(0.8);
      enemyShots = [];
      shotQueue = [];
      w2Lanes = [];
      if (np === 2) {
        h.laneTimer = pt(2.2);
        setBanner("HARVESTER PHASE 2", "SHRED RUN - WATCH THE LANES", 1.2, "#ffd166", true);
      } else {
        h.spiralTimer = pt(1.2);
        setBanner("HARVESTER OVERLOAD", "CORE EXPOSED - KEEP FIRING", 1.2, "#ffb347", true);
      }
      return;
    }
    if (h.phase === 1) {
      h.x += 30 * p * h.dir * step;
      if (h.x < 76) {
        h.x = 76;
        h.dir = 1;
      } else if (h.x > W - 76) {
        h.x = W - 76;
        h.dir = -1;
      }
      h.y = h.targetY + Math.sin(h.age * 1.5) * 3;
    } else if (h.phase === 2) {
      h.x += 68 * p * h.dir * step;
      if (h.x < 50) {
        h.x = 50;
        h.dir = 1;
      } else if (h.x > W - 50) {
        h.x = W - 50;
        h.dir = -1;
      }
      h.y = h.targetY + Math.sin(h.age * 3) * 2;
    } else {
      h.x += (160 - h.x) * Math.min(1, 3 * p * step);
      h.y = h.targetY + Math.sin(h.age * 2.2) * 2;
    }
    h.burstTimer -= step;
    if (h.burstTimer <= 0) {
      h.burstTimer = pt(h.phase === 1 ? 2.6 : h.phase === 2 ? 2.3 : 1.9);
      const sy = h.y + 16;
      const spd = (h.phase === 3 ? 94 : 88) * p;
      queueAimedShot(0, h.x, sy, 0, spd, "boss");
      queueAimedShot(0.16, h.x, sy, 0.18, spd, "boss");
      if (h.phase >= 2) queueAimedShot(0.32, h.x, sy, -0.18, spd, "boss");
      addFlash(h.x, sy, "#ffb347", 3);
    }
    h.laneTimer -= step;
    if (h.laneTimer <= 0) {
      h.laneTimer = pt(h.phase === 1 ? 5.4 : 4.2);
      const lanes = [48, 104, 160, 216, 272];
      const avoid = rng.int(0, lanes.length - 1);
      const count = h.phase === 3 ? 1 : 2;
      let fired = 0;
      for (let i = 0; i < lanes.length && fired < count; i += 1) {
        if (i === avoid || i === (avoid + 2) % 5) continue;
        spawnW2Lane(lanes[i], pt(1.3), 66 * p, h.phase === 3 ? "fan" : "crossfire");
        fired += 1;
      }
      if (h.phase === 2 && rng.next() < 0.35) {
        spawnFoe(rng.next() < 0.5 ? "drone" : "cruiser");
      }
    }
    if (h.phase === 3) {
      h.spiralTimer -= step;
      if (h.spiralTimer <= 0) {
        h.spiralTimer = pt(1.45);
        const angles = [-58, -35, -12, 11, 34, 57];
        const gapA = h.spiralStep % 6;
        const gapB = (gapA + 3) % 6;
        for (let i = 0; i < 6; i += 1) {
          if (i === gapA || i === gapB) continue;
          const ang = (angles[i] * Math.PI) / 180;
          enemyShots.push({
            x: h.x,
            y: h.y + 16,
            vx: Math.sin(ang) * 54 * p,
            vy: Math.cos(ang) * 54 * p,
            kind: "spiral",
          });
        }
        h.spiralStep = (h.spiralStep + 1) % 6;
        addFlash(h.x, h.y + 16, "#ff9f6b", 3);
      }
    }
    h.addTimer -= step;
    if (h.addTimer <= 0) {
      h.addTimer = pt(11.0);
      if (foes.length < 2) spawnFoe(rng.next() < 0.5 ? "drone" : "cruiser");
    }
  }

  function damageHarvester(dmg, x, y, b) {
    const h = harvester;
    if (!h || h.entering) return;
    const amount = Math.max(1, dmg || 1);
    const isFocus = Boolean(b && b.focus);
    h.flash = 0.12;
    if (h.plate > 0 && !isFocus) {
      h.plate = Math.max(0, h.plate - amount);
      addFlash(x, y, "#ffd166", 4);
      if (h.plate <= 0) {
        addFloater(h.x, h.y - 24, "PLATE BROKEN", "#8fe8ff");
        setNotice("HARVESTER PLATE BROKEN", "#8fe8ff");
        addFlash(h.x, h.y, "#8fe8ff", 10);
      }
      return;
    }
    h.hp -= amount;
    addFlash(x, y, isFocus ? "#8fe8ff" : "#ffd166", 4);
    if (h.hp <= 0) {
      h.hp = 0;
      defeatHarvester();
    }
  }

  function defeatHarvester() {
    const h = harvester;
    if (!h) return;
    const gained = award(900);
    addFloater(h.x, h.y - 24, `+${gained}`, "#ffd166");
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2;
      addFlash(
        h.x + Math.cos(a) * 34,
        h.y + Math.sin(a) * 18,
        i % 2 === 0 ? "#ffd166" : "#7fe8d8",
        6,
      );
    }
    spawnPickup(clamp(h.x, 24, W - 24), h.y, nextSupplyType());
    harvester = null;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    foes = [];
    clearLevel();
  }

  function updateForge(step) {
    const f = forge;
    if (!f) return;
    f.age += step;
    if (f.flash > 0) f.flash = Math.max(0, f.flash - step);
    if (f.entering) {
      f.enterTimer -= step;
      const k = clamp(1 - f.enterTimer / pt(1.6), 0, 1);
      f.y = -34 + (f.targetY + 34) * k;
      if (f.enterTimer <= 0) {
        f.entering = false;
        f.y = f.targetY;
        f.pause = pt(0.8);
      }
      return;
    }
    if (f.pause > 0) {
      f.pause = Math.max(0, f.pause - step);
      return;
    }
    const p = pressure();
    const frac = Math.max(0, f.hp) / f.maxHp;
    const np = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
    if (np !== f.phase) {
      f.phase = np;
      f.pause = pt(0.8);
      enemyShots = [];
      shotQueue = [];
      w2Lanes = [];
      if (np === 2) {
        f.laneTimer = pt(2.4);
        setBanner("FORGE HEART - OVERBURN", "SLAG VENTS - WATCH THE LANES", 1.2, "#ffd166", true);
      } else {
        f.spiralTimer = pt(1.2);
        f.lanceTimer = pt(2.8);
        setBanner("FORGE HEART - LAST POUR", "CORE EXPOSED - BREAK THE HEART", 1.2, "#fff3b0", true);
      }
      return;
    }
    if (f.phase === 3) {
      f.x += (160 - f.x) * Math.min(1, 3 * p * step);
      f.y = f.targetY + Math.sin(f.age * 2.4) * 2;
    } else {
      const spd = f.phase === 1 ? 28 : 42;
      f.x += spd * p * f.dir * step;
      if (f.x < 74) {
        f.x = 74;
        f.dir = 1;
      } else if (f.x > W - 74) {
        f.x = W - 74;
        f.dir = -1;
      }
      f.y = f.targetY + Math.sin(f.age * (f.phase === 1 ? 1.5 : 2.1)) * 3;
    }
    f.burstTimer -= step;
    if (f.burstTimer <= 0) {
      f.burstTimer = pt(f.phase === 1 ? 2.5 : f.phase === 2 ? 2.1 : 1.8);
      const sy = f.y + 16;
      const spd = (f.phase === 3 ? 96 : 88) * p;
      queueAimedShot(0, f.x, sy, 0, spd, "boss");
      queueAimedShot(0.16, f.x, sy, 0.18, spd, "boss");
      if (f.phase >= 2) queueAimedShot(0.32, f.x, sy, -0.18, spd, "boss");
      addFlash(f.x, sy, "#ffb347", 3);
    }
    if (f.phase === 2) {
      f.laneTimer -= step;
      if (f.laneTimer <= 0) {
        f.laneTimer = pt(3.9);
        const lanes = [48, 104, 160, 216, 272];
        const avoid = rng.int(0, lanes.length - 1);
        let fired = 0;
        for (let i = 0; i < lanes.length && fired < 2; i += 1) {
          if (i === avoid || i === (avoid + 2) % 5) continue;
          spawnW2Lane(lanes[i], pt(1.35), 72 * p, "slag");
          fired += 1;
        }
      }
    }
    if (f.phase === 3) {
      f.spiralTimer -= step;
      if (f.spiralTimer <= 0) {
        f.spiralTimer = pt(1.45);
        const angles = [-58, -35, -12, 11, 34, 57];
        const gapA = f.spiralStep % 6;
        const gapB = (gapA + 3) % 6;
        for (let i = 0; i < 6; i += 1) {
          if (i === gapA || i === gapB) continue;
          const ang = (angles[i] * Math.PI) / 180;
          enemyShots.push({
            x: f.x,
            y: f.y + 16,
            vx: Math.sin(ang) * 56 * p,
            vy: Math.cos(ang) * 56 * p,
            kind: "spiral",
          });
        }
        f.spiralStep = (f.spiralStep + 1) % 6;
        addFlash(f.x, f.y + 16, "#ff9f6b", 3);
      }
      f.lanceTimer -= step;
      if (f.lanceTimer <= 0) {
        f.lanceTimer = pt(4.2);
        const lx = f.x + (rng.next() < 0.5 ? -44 : 44);
        queueAimedShot(0, lx, f.y + 16, 0, 98 * p, "boss");
        queueAimedShot(0.25, lx, f.y + 16, 0, 98 * p, "boss");
        addFlash(lx, f.y + 16, "#fff3b0", 4);
      }
    }
    f.addTimer -= step;
    if (f.addTimer <= 0) {
      f.addTimer = pt(f.phase === 3 ? 11.0 : 10.0);
      if (foes.length < 2) spawnFoe(rng.next() < 0.5 ? "drone" : "cruiser");
    }
  }

  function damageForge(dmg, x, y) {
    const f = forge;
    if (!f || f.entering) return;
    const amount = Math.max(1, dmg || 1);
    f.hp -= amount;
    f.flash = 0.12;
    addFlash(x, y, f.phase === 3 ? "#fff3b0" : "#ffd166", 4);
    if (f.hp <= 0) {
      f.hp = 0;
      defeatForge();
    }
  }

  function defeatForge() {
    const f = forge;
    if (!f) return;
    const gained = award(1200);
    addFloater(f.x, f.y - 26, `+${gained}`, "#fff3b0");
    for (let i = 0; i < 14; i += 1) {
      const a = (i / 14) * Math.PI * 2;
      addFlash(
        f.x + Math.cos(a) * 40,
        f.y + Math.sin(a) * 22,
        i % 3 === 0 ? "#fff3b0" : i % 3 === 1 ? "#ff7a3d" : "#ffd166",
        6,
      );
    }
    forge = null;
    enemyShots = [];
    shotQueue = [];
    w2Lanes = [];
    foes = [];
    clearLevel();
  }

  function updateYardForge(step) {
    yardTime += step;
    stageTime += step;
    if (masteryPromptTimer > 0) {
      masteryPromptTimer = Math.max(0, masteryPromptTimer - step);
    }
    for (let i = 0; i < yardEvents.length; i += 1) {
      const e = yardEvents[i];
      if (!e.done && yardTime >= e.t) {
        e.done = true;
        handleYardEvent(e);
        if (state !== "playing" || phase !== "play") return;
      }
    }
    if (gauntletDelay > 0) {
      gauntletDelay -= step;
      if (gauntletDelay <= 0 && rivalQueue.length > 0 && !rival) {
        spawnRival(rivalQueue.shift());
      }
    }
    updateFoes(step);
    if (state !== "playing" || phase !== "play") return;
    if (rival) {
      updateRival(step);
      if (state !== "playing" || phase !== "play") return;
    }
    if (harvester) {
      updateHarvester(step);
      if (state !== "playing" || phase !== "play") return;
    }
    if (forge) {
      updateForge(step);
      if (state !== "playing" || phase !== "play") return;
    }
    updateW2Lanes(step);
    updateShotQueue(step);
    if (
      (cfg.mode === "yard-sweep" || cfg.mode === "forge-sweep") &&
      phase === "play" &&
      yardTime >= pt(cfg.sweepDuration)
    ) {
      foes = [];
      clearLevel();
    }
  }

  function unlockWard() {
    player.wardTimer = 0.22;
    player.wardCooldown = 1.4;
    addFlash(player.x, player.y, "#8fe8ff", 4);
  }

  function damageFormation(e, box) {
    e.hp -= 1;
    const style = cfg.styles[e.row % cfg.styles.length];
    if (e.hp > 0) {
      addFlash(box.cx, box.cy, "#ffd166", 4);
      addFloater(box.cx, box.cy - 8, "ARMOR", "#ffd166");
      return;
    }
    e.alive = false;
    addFlash(box.cx, box.cy, style.main, 7);
    const gained = award(formationScore(e.kind));
    addFloater(box.cx, box.cy - 8, `+${gained}`, cfg.accent2);
    maybeDrop(box.cx, box.cy);
  }

  function damageDiver(d) {
    d.hp -= 1;
    if (d.hp > 0) {
      addFlash(d.x, d.y, "#ffd166", 4);
      return;
    }
    addFlash(d.x, d.y, "#ffb347", 7);
    const gained = award(40);
    addFloater(d.x, d.y - 8, `+${gained}`, cfg.accent2);
    maybeDrop(d.x, d.y, 0.85);
  }

  function damageSwarm(e) {
    e.hp -= 1;
    const style = cfg.styles[(e.kind === "cruiser" ? 1 : 0)];
    if (e.hp > 0) {
      addFlash(e.x, e.y, "#ffd166", 4);
      return;
    }
    const gained = award(e.kind === "cruiser" ? 45 : 20);
    addFlash(e.x, e.y, style.main, 7);
    addFloater(e.x, e.y - 8, `+${gained}`, cfg.accent2);
    maybeDrop(e.x, e.y);
  }

  function damageAsteroid(a) {
    a.hp -= 1;
    if (a.hp > 0) {
      addFlash(a.x, a.y, "#9b8770", 4);
      return;
    }
    addFlash(a.x, a.y, "#ffb347", 7);
    const gained = award(15);
    addFloater(a.x, a.y - 8, `+${gained}`, cfg.accent2);
  }

  function defeatBoss() {
    if (!boss) return;
    const gained = award(600);
    addFloater(boss.x, boss.y - 22, `+${gained}`, cfg.accent2);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      addFlash(
        boss.x + Math.cos(a) * 26,
        boss.y + Math.sin(a) * 14,
        i % 2 === 0 ? "#ffd166" : "#ff6b4a",
        8,
      );
    }
    for (let i = 0; i < swarm.length; i += 1) {
      const e = swarm[i];
      addFlash(e.x, e.y, "#ff9f6b", 6);
      award(e.kind === "cruiser" ? 45 : 20);
    }
    swarm = [];
    asteroids = [];
    enemyShots = [];
    boss = null;
    laser = null;
    clearLevel();
  }

  function damageBoss(box) {
    if (!boss) return;
    boss.hp -= 1;
    boss.flash = 0.1;
    addFlash(box.x, box.y, boss.hp > 0 ? "#ffd166" : "#ff6b4a", 4);
    if (boss.hp <= 0) {
      boss.hp = 0;
      defeatBoss();
    }
  }

  function updatePlayerBullets(step) {
    for (let i = bullets.length - 1; i >= 0; i -= 1) {
      const b = bullets[i];
      b.x += (b.vx || 0) * step;
      b.y += b.vy * step;
      if (b.y < TOP_HUD - 6 || b.x < -6 || b.x > W + 6) {
        bullets.splice(i, 1);
        continue;
      }

      let hit = false;
      let pierceThrough = false;

      if (cfg.world >= 3) {
        const dmg = Math.max(1, b.dmg || 1);
        const canPierce = (b.pierce || 0) > 0;
        const registerPierce = (target) => {
          if (bulletHitRef(b, target)) return true;
          if (canPierce) {
            b.pierce -= 1;
            pierceThrough = true;
          } else {
            pierceThrough = false;
          }
          hit = true;
          return false;
        };

        for (let j = foes.length - 1; j >= 0 && !hit; j -= 1) {
          const f = foes[j];
          const hw = f.kind === "hauler" ? 17 : f.kind === "cruiser" ? 13 : 10;
          const hh = f.kind === "hauler" ? 12 : f.kind === "cruiser" ? 9 : 7;
          if (Math.abs(b.x - f.x) <= hw && Math.abs(b.y - f.y) <= hh) {
            if (registerPierce(f)) break;
            const dead = hitFoe(f, dmg, b.x, b.y);
            if (dead) {
              const idx = foes.indexOf(f);
              if (idx >= 0) foes.splice(idx, 1);
            }
          }
        }

        if (!hit && rival && rival.y > TOP_HUD) {
          const hw = rival.kind === "marshal" ? 40 : 32;
          const hh = rival.kind === "marshal" ? 18 : 13;
          if (Math.abs(b.x - rival.x) <= hw && Math.abs(b.y - rival.y) <= hh) {
            if (!registerPierce(rival)) {
              const target = rival;
              damageRival(dmg, b.x, b.y, b);
              addSurge(1);
              if (rival && rival !== target) hit = true;
            }
          }
        }

        if (!hit && harvester && harvester.y > TOP_HUD) {
          if (
            Math.abs(b.x - harvester.x) <= 54 &&
            Math.abs(b.y - harvester.y) <= 20
          ) {
            if (!registerPierce(harvester)) {
              damageHarvester(dmg, b.x, b.y, b);
              addSurge(1);
            }
          }
        }

        if (!hit && forge && forge.y > TOP_HUD) {
          if (Math.abs(b.x - forge.x) <= 48 && Math.abs(b.y - forge.y) <= 20) {
            if (!registerPierce(forge)) {
              damageForge(dmg, b.x, b.y);
              addSurge(1);
            }
          }
        }

        if (!hit) {
          for (let j = asteroids.length - 1; j >= 0; j -= 1) {
            const a = asteroids[j];
            if (Math.abs(b.x - a.x) <= a.r && Math.abs(b.y - a.y) <= a.r) {
              if (registerPierce(a)) break;
              const times = Math.max(1, dmg | 0);
              for (let k = 0; k < times; k += 1) {
                if (a.hp > 0) damageAsteroid(a);
              }
              if (a.hp <= 0) asteroids.splice(j, 1);
              break;
            }
          }
        }
      }

      if (formation) {
        const f = formation;
        for (let j = 0; j < f.enemies.length; j += 1) {
          const e = f.enemies[j];
          if (!e.alive) continue;
          const box = formationBox(e);
          if (
            b.x >= box.left - 2 &&
            b.x <= box.right + 2 &&
            b.y >= box.top - 5 &&
            b.y <= box.bottom + 4
          ) {
            damageFormation(e, box);
            hit = true;
            break;
          }
        }
      }

      if (!hit) {
        for (let j = divers.length - 1; j >= 0; j -= 1) {
          const d = divers[j];
          if (Math.abs(b.x - d.x) <= 9 && Math.abs(b.y - d.y) <= 7) {
            damageDiver(d);
            if (d.hp <= 0) divers.splice(j, 1);
            hit = true;
            break;
          }
        }
      }

      if (!hit) {
        for (let j = swarm.length - 1; j >= 0; j -= 1) {
          const e = swarm[j];
          const hw = e.kind === "cruiser" ? 11 : 9;
          const hh = e.kind === "cruiser" ? 8 : 6;
          if (Math.abs(b.x - e.x) <= hw && Math.abs(b.y - e.y) <= hh) {
            damageSwarm(e);
            if (e.hp <= 0) swarm.splice(j, 1);
            hit = true;
            break;
          }
        }
      }

      if (!hit && boss) {
        if (
          Math.abs(b.x - boss.x) <= 37 &&
          Math.abs(b.y - boss.y) <= 20
        ) {
          damageBoss({ x: b.x, y: b.y });
          hit = true;
        }
      }

      if (!hit && cfg.world < 3) {
        for (let j = asteroids.length - 1; j >= 0; j -= 1) {
          const a = asteroids[j];
          if (Math.abs(b.x - a.x) <= a.r && Math.abs(b.y - a.y) <= a.r) {
            damageAsteroid(a);
            if (a.hp <= 0) asteroids.splice(j, 1);
            hit = true;
            break;
          }
        }
      }

      if (!hit && cfg.world === 2) {
        for (let j = raiders.length - 1; j >= 0; j -= 1) {
          const r = raiders[j];
          const hw = r.kind === "cruiser" ? 12 : 9;
          const hh = r.kind === "cruiser" ? 8 : 6;
          if (Math.abs(b.x - r.x) <= hw && Math.abs(b.y - r.y) <= hh) {
            r.hp -= 1;
            const style = cfg.styles[r.kind === "cruiser" ? 1 : 0];
            if (r.hp > 0) {
              addFlash(b.x, b.y, "#ffd166", 4);
            } else {
              raiders.splice(j, 1);
              const gained = award(r.kind === "cruiser" ? 45 : 20);
              addFlash(r.x, r.y, style.main, 7);
              addFloater(r.x, r.y - 8, `+${gained}`, cfg.accent2);
              maybeDrop(r.x, r.y);
            }
            hit = true;
            break;
          }
        }
      }

      if (!hit && cfg.world === 2) {
        for (let j = siphons.length - 1; j >= 0; j -= 1) {
          const s = siphons[j];
          if (Math.abs(b.x - s.x) <= 10 && Math.abs(b.y - s.y) <= 11) {
            s.hp -= 1;
            if (s.hp > 0) {
              addFlash(b.x, b.y, "#ffd166", 4);
            } else {
              siphons.splice(j, 1);
              const gained = award(35);
              addFlash(s.x, s.y, "#ff8fa3", 8);
              addFloater(s.x, s.y - 8, `+${gained}`, cfg.accent2);
              maybeDrop(s.x, s.y, 0.7);
            }
            hit = true;
            break;
          }
        }
      }

      if (!hit && breaker && breaker.clamp) {
        const c = breaker.clamp;
        if (Math.abs(b.x - c.x) <= 11 && Math.abs(b.y - c.y) <= 9) {
          damageClamp(b.x, b.y);
          hit = true;
        }
      }

      if (
        !hit &&
        assayer &&
        assayer.state !== "enter" &&
        assayer.state !== "leave"
      ) {
        if (
          assayer.state === "combat" &&
          Math.abs(b.x - (assayer.x - 12)) <= 9 &&
          Math.abs(b.y - (assayer.y + 14)) <= 8
        ) {
          damageAssayerScoop(b.x, b.y);
          hit = true;
        } else if (
          Math.abs(b.x - assayer.x) <= 28 &&
          Math.abs(b.y - assayer.y) <= 14
        ) {
          damageAssayerBody(b.x, b.y);
          hit = true;
        }
      }

      if (!hit && breaker && !breaker.entering) {
        const ventOpen = breaker.phase === 3 || breaker.ventTimer > 0;
        if (ventOpen) {
          for (let side = -1; side <= 1; side += 2) {
            const vx = breaker.x + side * 18;
            const vy = breaker.y + 10;
            if (Math.abs(b.x - vx) <= 8 && Math.abs(b.y - vy) <= 8) {
              damageBreaker(2, b.x, b.y);
              hit = true;
              break;
            }
          }
        }
        if (
          !hit &&
          breaker &&
          Math.abs(b.x - breaker.x) <= 44 &&
          Math.abs(b.y - breaker.y) <= 20
        ) {
          damageBreaker(1, b.x, b.y);
          hit = true;
        }
      }

      if (hit) {
        if (!pierceThrough) bullets.splice(i, 1);
        if (state !== "playing" || phase !== "play") return;
      }
    }
  }

  function bulletHitRef(b, target) {
    if (!b.hits) b.hits = [];
    if (b.hits.indexOf(target) >= 0) return true;
    b.hits.push(target);
    return false;
  }

  function updateEnemyShots(step) {
    for (let i = enemyShots.length - 1; i >= 0; i -= 1) {
      const s = enemyShots[i];
      s.x += (s.vx || 0) * step;
      s.y += s.vy * step;
      if (s.y > H + 10 || s.y < TOP_HUD - 12 || s.x < -10 || s.x > W + 10) {
        enemyShots.splice(i, 1);
        continue;
      }
      if (player.wardTimer > 0 && s.deflect !== false) {
        const dx = s.x - player.x;
        const dy = s.y - player.y;
        if (dx * dx + dy * dy <= 26 * 26) {
          enemyShots.splice(i, 1);
          award(10);
          addSurge(1);
          addFlash(s.x, s.y, "#8fe8ff", 5);
          continue;
        }
      }
      if (
        Math.abs(s.x - player.x) <= 6 &&
        Math.abs(s.y - player.y) <= 7
      ) {
        enemyShots.splice(i, 1);
        if (player.invuln <= 0) {
          damagePlayer("shot");
          if (state !== "playing" || phase !== "play") return;
        }
      }
    }
  }

  function updateVisuals(step) {
    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const f = flashes[i];
      f.life -= step;
      if (f.life <= 0) {
        flashes.splice(i, 1);
        continue;
      }
      f.x += f.vx * step;
      f.y += f.vy * step;
      f.vy += 80 * step;
    }
    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const ft = floaters[i];
      ft.life -= step;
      if (ft.life <= 0) {
        floaters.splice(i, 1);
        continue;
      }
      ft.y -= 20 * step;
    }
  }

  function checkLevelClear() {
    if (state !== "playing" || phase !== "play") return;
    if (cfg.mode === "formation") {
      let anyAlive = false;
      if (formation) {
        for (let i = 0; i < formation.enemies.length; i += 1) {
          if (formation.enemies[i].alive) {
            anyAlive = true;
            break;
          }
        }
      }
      const diversWaiting = diversToSpawn > 0 || divers.length > 0;
      if (!anyAlive && !diversWaiting) {
        const waves = cfg.waves || 1;
        const nextWave = formation ? formation.wave + 1 : waves;
        if (nextWave < waves) {
          startFormationWave(nextWave);
          setNotice(`WAVE ${nextWave + 1}/${waves}`, cfg.accent2);
          setBanner(
            `WAVE ${nextWave + 1}/${waves}`,
            `${cfg.name} - KEEP THE LINE`,
            1.0,
            cfg.accent,
            true,
          );
        } else {
          clearLevel();
        }
      }
    }
  }

  function fireShot() {
    const rapid = player.rapidTimer > 0;
    const twin = player.twinTimer > 0;
    const surgeOn = surgeTimer > 0 && cfg.world >= 4;
    const focus = player.focusing && cfg.world >= 3;
    if (focus) {
      player.fireCooldown = FOCUS_FIRE_CD / (surgeOn ? 1.35 : 1);
      bullets.push({
        x: player.x,
        y: player.y - 12,
        vx: 0,
        vy: -BULLET_SPEED * 1.1,
        dmg: 2,
        pierce: FOCUS_PIERCE,
        focus: true,
        rapid,
      });
      addFlash(player.x, player.y - 12, "#8fe8ff", 3);
      return;
    }
    let cd = rapid ? RAPID_FIRE_CD : BASE_FIRE_CD;
    if (surgeOn) cd *= 0.62;
    player.fireCooldown = cd;
    const boost = surgeOn ? { dmg: 1, pierce: 1, surge: true } : {};
    if (twin) {
      bullets.push({
        x: player.x - 6,
        y: player.y - 9,
        vx: 0,
        vy: -BULLET_SPEED,
        rapid,
        ...boost,
      });
      bullets.push({
        x: player.x + 6,
        y: player.y - 9,
        vx: 0,
        vy: -BULLET_SPEED,
        rapid,
        ...boost,
      });
    } else {
      bullets.push({
        x: player.x,
        y: player.y - 10,
        vx: 0,
        vy: -BULLET_SPEED,
        rapid,
        ...boost,
      });
    }
  }

  function updateGame(input, dt) {
    const step = clamp(Number(dt) || 0, 0, 0.05);
    if (state === "title") {
      animTime += step;
      if (input && typeof input.hit === "function") {
        const left = input.hit(BUTTON_BITS.LEFT);
        const right = input.hit(BUTTON_BITS.RIGHT);
        if (left || right) {
          const current = TIER_KEYS.indexOf(titleTierKey);
          const dir = right ? 1 : -1;
          const nextIndex = (Math.max(0, current) + dir + TIER_KEYS.length) % TIER_KEYS.length;
          selectTitleTier(TIER_KEYS[nextIndex]);
          titleMenuSel = "new";
        } else if (
          restoredCheckpoint &&
          (input.hit(BUTTON_BITS.UP) || input.hit(BUTTON_BITS.DOWN))
        ) {
          titleMenuSel = titleMenuSel === "continue" ? "new" : "continue";
        }
      }
      return;
    }
    if (state === "won" || state === "over") {
      return;
    }
    if (state !== "playing" || step <= 0) return;

    animTime += step;
    if (bannerTimer > 0) bannerTimer = Math.max(0, bannerTimer - step);
    if (
      bannerTimer > 0 &&
      bannerSkippable &&
      input &&
      typeof input.hit === "function" &&
      (input.hit(BUTTON_BITS.A) || input.hit(BUTTON_BITS.B))
    ) {
      bannerTimer = 0;
    }
    if (noticeTimer > 0) noticeTimer = Math.max(0, noticeTimer - step);
    const inHitStop =
      death &&
      death.shipHit &&
      (phase === "hit" || phase === "dying") &&
      death.total - death.timer < HITSTOP_TIME;
    if (!inHitStop) updateVisuals(step);

    const hitAB =
      input &&
      typeof input.hit === "function" &&
      (input.hit(BUTTON_BITS.A) || input.hit(BUTTON_BITS.B));

    if (phase === "hit") {
      if (death) death.timer -= step;
      if (death && death.timer <= 0) respawnPlayer();
      return;
    }

    if (phase === "dying") {
      if (death) death.timer -= step;
      if (death && death.timer <= 0) finishOver();
      return;
    }

    if (phase === "worldclear") {
      phaseTimer -= step;
      const elapsed = WORLD_CLEAR_TIME - phaseTimer;
      const skip = elapsed >= WORLD_CLEAR_SKIP_DELAY && hitAB;
      if (phaseTimer <= 0 || skip) {
        startLevel(level + 1);
      }
      return;
    }

    if (phase === "clear") {
      phaseTimer -= step;
      const elapsed = CLEAR_TIME - phaseTimer;
      const skipClear = elapsed >= CLEAR_SKIP_DELAY && hitAB;
      if (phaseTimer <= 0 || skipClear) advanceLevel();
      return;
    }

    if (phase === "campaignclear") {
      phaseTimer -= step;
      const elapsed = CAMPAIGN_CLEAR_TIME - phaseTimer;
      const skip = elapsed >= CAMPAIGN_CLEAR_SKIP_DELAY && hitAB;
      if (phaseTimer <= 0 || skip) finishCampaign();
      return;
    }
    if (phase !== "play") return;

    runTime += step;

    player.rapidTimer = Math.max(0, player.rapidTimer - step);
    player.twinTimer = Math.max(0, player.twinTimer - step);
    player.shieldTimer = Math.max(0, player.shieldTimer - step);
    player.x2Timer = Math.max(0, player.x2Timer - step);
    player.invuln = Math.max(0, player.invuln - step);
    player.fireCooldown = Math.max(0, player.fireCooldown - step);

    if (cfg.world >= 2) {
      player.wardCooldown = Math.max(0, player.wardCooldown - step);
      player.wardTimer = Math.max(0, player.wardTimer - step);
      if (player.wardBuffer > 0) {
        player.wardBuffer = Math.max(0, player.wardBuffer - step);
        if (player.wardCooldown <= 0) {
          unlockWard();
          player.wardBuffer = 0;
        }
      }
      const wardHit =
        input &&
        typeof input.hit === "function" &&
        input.hit(BUTTON_BITS.B);
      if (wardHit) {
        if (player.wardCooldown <= 0) {
          unlockWard();
        } else if (player.wardCooldown <= 0.1) {
          player.wardBuffer = 0.12;
        }
      }
    }

    if (surgeTimer > 0) surgeTimer = Math.max(0, surgeTimer - step);
    if (
      cfg.world >= 4 &&
      surgeTimer <= 0 &&
      surge >= SURGE_MAX &&
      input &&
      typeof input.hit === "function" &&
      input.hit(BUTTON_BITS.Y)
    ) {
      surge = 0;
      surgeTimer = SURGE_TIME;
      player.invuln = Math.max(player.invuln, 0.5);
      addFlash(player.x, player.y, "#ffd166", 10);
      addFloater(player.x, player.y - 18, "SURGE!", "#fff3b0");
      setNotice("SURGE OVERDRIVE - 6 SEC", "#ffd166");
    }
    player.focusing = Boolean(
      cfg.world >= 3 &&
        input &&
        typeof input.down === "function" &&
        input.down(BUTTON_BITS.X),
    );

    const ax = input && typeof input.axisX === "function" ? input.axisX() : 0;
    const ay = input && typeof input.axisY === "function" ? input.axisY() : 0;
    const moveMul = (player.focusing ? 0.5 : 1) * (surgeTimer > 0 ? 1.2 : 1);
    player.x = clamp(
      player.x + ax * SHIP_SPEED_X * moveMul * step,
      SHIP_MIN_X,
      SHIP_MAX_X,
    );
    player.y = clamp(
      player.y + ay * SHIP_SPEED_Y * moveMul * step,
      SHIP_MIN_Y,
      SHIP_MAX_Y,
    );
    if (cfg.id === "2-2") player.x = clamp(player.x, 48, W - 48);

    const firing =
      input &&
      ((typeof input.down === "function" && input.down(BUTTON_BITS.A)) ||
        (typeof input.hit === "function" && input.hit(BUTTON_BITS.A)));
    if (firing && player.fireCooldown <= 0) fireShot();

    if (cfg.forgeSlag) {
      updateAsteroids(step);
      if (state !== "playing" || phase !== "play") return;
    }

    if (formation) {
      formationMove(step);
      if (state !== "playing" || phase !== "play") return;
      formationFire(step);
    }

    if (diversToSpawn > 0 || divers.length > 0) {
      updateDivers(step);
      if (state !== "playing" || phase !== "play") return;
    }

    if (boss) {
      updateBoss(step);
      updateSwarm(step);
      if (state !== "playing" || phase !== "play") return;
      updateAsteroids(step);
      if (state !== "playing" || phase !== "play") return;
      updateLaser(step);
      if (state !== "playing" || phase !== "play") return;
    }

    if (cfg.world === 2) {
      updateWorld2(step);
      if (state !== "playing" || phase !== "play") return;
    }
    if (cfg.world >= 3) {
      updateYardForge(step);
      if (state !== "playing" || phase !== "play") return;
    }

    supplyTimer -= step;
    if (supplyTimer <= 0) {
      supplyTimer = cfg.supplyInterval + rng.next() * 1.5;
      spawnPickup(rng.int(36, W - 36), TOP_HUD + 2, nextSupplyType());
    }

    updatePlayerBullets(step);
    if (state !== "playing" || phase !== "play") return;

    for (let i = pickups.length - 1; i >= 0; i -= 1) {
      const p = pickups[i];
      p.y += p.vy * step;
      if (p.y > H + 10) {
        pickups.splice(i, 1);
        continue;
      }
      if (Math.abs(p.x - player.x) <= 13 && Math.abs(p.y - player.y) <= 13) {
        pickups.splice(i, 1);
        applyPickup(p);
      }
    }

    if (formation) {
      let touched = false;
      for (let i = 0; i < formation.enemies.length; i += 1) {
        const e = formation.enemies[i];
        if (!e.alive) continue;
        const box = formationBox(e);
        const padX = e.kind === "cruiser" ? 5 : 3;
        const padY = e.kind === "cruiser" ? 3 : 2;
        if (
          Math.abs(player.x - box.cx) <= 6 + padX &&
          Math.abs(player.y - box.cy) <= 7 + padY
        ) {
          touched = true;
          break;
        }
      }
      if (touched && player.invuln <= 0) {
        damagePlayer("collision");
        if (state !== "playing" || phase !== "play") return;
      }
    }

    updateEnemyShots(step);
    if (state !== "playing" || phase !== "play") return;

    checkLevelClear();
  }

  // ---------------------------------------------------------------------------
  // Rendering
  // ---------------------------------------------------------------------------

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

  function disc(ctx, cx, cy, radius, color) {
    const rr = Math.max(0, Math.floor(radius));
    const c = Math.round(cx);
    const cyi = Math.round(cy);
    for (let dy = -rr; dy <= rr; dy += 1) {
      const dx = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
      r(ctx, c - dx, cyi + dy, dx * 2 + 1, 1, color);
    }
  }

  function drawDrone(ctx, cx, cy, style) {
    const x = Math.round(cx);
    const y = Math.round(cy);
    r(ctx, x - 6, y - 4, 12, 8, style.dark);
    r(ctx, x - 4, y - 5, 8, 4, style.main);
    r(ctx, x - 5, y - 1, 10, 3, style.main);
    r(ctx, x - 2, y - 2, 4, 3, style.eye);
    r(ctx, x - 1, y - 1, 2, 1, style.dark);
    r(ctx, x - 9, y - 1, 3, 4, style.main);
    r(ctx, x + 6, y - 1, 3, 4, style.main);
    r(ctx, x - 8, y + 3, 2, 2, style.dark);
    r(ctx, x + 6, y + 3, 2, 2, style.dark);
    r(ctx, x - 5, y - 7, 2, 2, style.main);
    r(ctx, x + 3, y - 7, 2, 2, style.main);
    r(ctx, x - 2, y + 4, 4, 2, style.dark);
  }

  function drawCruiser(ctx, cx, cy, style, hp, maxHp, accent) {
    const x = Math.round(cx);
    const y = Math.round(cy);
    r(ctx, x - 10, y - 5, 20, 10, style.dark);
    r(ctx, x - 12, y - 2, 24, 4, style.main);
    r(ctx, x - 8, y - 8, 16, 4, style.main);
    r(ctx, x - 8, y + 4, 16, 3, style.dark);
    r(ctx, x - 3, y - 3, 6, 5, style.eye);
    r(ctx, x - 2, y - 2, 3, 3, style.dark);
    r(ctx, x - 5, y + 5, 3, 2, style.main);
    r(ctx, x + 2, y + 5, 3, 2, style.main);
    if (hp >= maxHp) {
      r(ctx, x - 12, y - 8, 3, 2, accent);
      r(ctx, x + 9, y - 8, 3, 2, accent);
      r(ctx, x - 13, y - 1, 2, 4, accent);
      r(ctx, x + 11, y - 1, 2, 4, accent);
      r(ctx, x - 4, y - 10, 8, 1, accent);
    } else {
      r(ctx, x - 6, y - 4, 2, 2, "#0b1020");
      r(ctx, x + 4, y + 1, 2, 2, "#0b1020");
      r(ctx, x + 1, y - 6, 2, 2, accent);
    }
  }

  function drawDiver(ctx, d, style, accent) {
    const x = Math.round(d.x);
    const y = Math.round(d.y);
    r(ctx, x - 8, y - 1, 16, 4, style.dark);
    r(ctx, x - 3, y - 7, 6, 12, style.main);
    r(ctx, x - 6, y + 2, 12, 3, style.main);
    r(ctx, x - 1, y - 4, 2, 4, style.eye);
    r(ctx, x - 8, y + 3, 3, 3, style.dark);
    r(ctx, x + 5, y + 3, 3, 3, style.dark);
    r(ctx, x - 2, y - 9, 4, 3, accent);
    r(ctx, x - 1, y - 12, 2, 4, accent);
  }

  function drawSwarmEnemy(ctx, e) {
    const style = cfg.styles[e.kind === "cruiser" ? 1 : 0];
    if (e.kind === "cruiser") {
      drawCruiser(ctx, e.x, e.y, style, e.hp, e.maxHp, cfg.accent);
    } else {
      drawDrone(ctx, e.x, e.y, style);
    }
  }

  function drawBoss(ctx) {
    if (!boss) return;
    const x = Math.round(boss.x);
    const y = Math.round(boss.y);
    const flash = boss.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    const eng = Math.floor(animTime * 18) % 2 === 0 ? 9 : 6;
    r(ctx, x - 46 - eng, y - 5, eng, 9, "#ff7a3d");
    r(ctx, x + 38, y - 5, eng, 9, "#ff7a3d");
    r(ctx, x - 48, y - 2, 6, 4, "#ffd166");
    r(ctx, x + 42, y - 2, 6, 4, "#ffd166");

    r(ctx, x - 42, y - 10, 84, 14, "#3a1014");
    r(ctx, x - 46, y - 4, 92, 8, "#5a1818");
    r(ctx, x - 38, y - 15, 76, 8, "#7a2420");
    r(ctx, x - 30, y - 18, 60, 6, "#a33a2c");
    r(ctx, x - 24, y - 12, 48, 18, flash ? "#ffd6c2" : "#c94832");
    r(ctx, x - 20, y + 6, 40, 8, "#6e211e");

    r(ctx, x - 10, y - 8, 20, 14, "#2a0b0e");
    const corePulse = Math.floor(animTime * 6) % 2 === 0;
    r(ctx, x - 6, y - 5, 12, 8, corePulse ? "#ffd166" : "#ff7a3d");
    r(ctx, x - 3, y - 3, 6, 4, "#fff3b0");

    r(ctx, x - 18, y - 14, 8, 4, "#ffb347");
    r(ctx, x + 10, y - 14, 8, 4, "#ffb347");
    r(ctx, x - 16, y - 13, 4, 2, "#2a0b0e");
    r(ctx, x + 12, y - 13, 4, 2, "#2a0b0e");

    const firing = boss.fireTimer < 0.35;
    const turretCol = firing ? "#fff3b0" : "#ffb347";
    r(ctx, x - 30, y + 8, 12, 8, "#2a0b0e");
    r(ctx, x - 27, y + 10, 6, 6, turretCol);
    r(ctx, x - 25, y + 15, 2, 5, "#ff9f6b");
    r(ctx, x + 18, y + 8, 12, 8, "#2a0b0e");
    r(ctx, x + 21, y + 10, 6, 6, turretCol);
    r(ctx, x + 23, y + 15, 2, 5, "#ff9f6b");

    for (let i = 0; i < 5; i += 1) {
      const lit = (Math.floor(animTime * 5) + i) % 3 === 0;
      r(ctx, x - 40 + i * 19, y - 6, 2, 2, lit ? "#ffd166" : "#7a2420");
    }

    if (boss.hp <= boss.maxHp * 0.5) {
      r(ctx, x - 14, y - 16, 4, 2, "#2a0b0e");
      r(ctx, x + 8, y - 4, 6, 2, "#2a0b0e");
    }
    if (boss.hp <= boss.maxHp * 0.25) {
      const puff = Math.floor(animTime * 8) % 3;
      r(ctx, x - 18 + puff * 2, y - 22 - puff * 2, 4, 4, "#6e2b25");
      r(ctx, x + 10 - puff * 2, y - 20 - puff, 3, 3, "#5a1818");
    }
  }

  function drawAsteroid(ctx, a) {
    const x = Math.round(a.x);
    const y = Math.round(a.y);
    const rad = a.r;
    r(ctx, x - Math.round(rad * 0.5), y - rad, Math.round(rad), rad * 2, "#6b5a4a");
    r(ctx, x - rad, y - Math.round(rad * 0.5), rad * 2, rad, "#6b5a4a");
    r(ctx, x - Math.round(rad * 0.6), y - Math.round(rad * 0.6), Math.round(rad * 0.8), Math.round(rad * 0.7), "#9b8770");
    r(ctx, x - 2, y - 2, 4, 4, "#4a3b30");
    r(ctx, x + 2, y + 2, 3, 3, "#4a3b30");
    if (a.hp < a.maxHp) {
      r(ctx, x - 4, y, 2, 3, "#2a0b0e");
      r(ctx, x + 1, y - 4, 3, 2, "#2a0b0e");
    }
  }

  function drawPickup(ctx, p) {
    const def = POWER_DEFS[p.type];
    const x = Math.round(p.x);
    const y = Math.round(p.y);
    const pulse = Math.floor(animTime * 8) % 2 === 0;
    r(ctx, x - 8, y - 6, 16, 12, "#050912");
    r(ctx, x - 9, y - 3, 2, 6, def.color);
    r(ctx, x + 7, y - 3, 2, 6, def.color);
    r(ctx, x - 8, y - 7, 16, 2, def.color);
    r(ctx, x - 8, y + 5, 16, 2, def.color);
    r(ctx, x - 6, y - 4, 12, 8, pulse ? "#122036" : "#0b1428");
    txt(ctx, def.icon, x, y - 5, def.color, 9, "center");
    if (pulse) {
      r(ctx, x - 1, y - 10, 2, 2, def.color);
      r(ctx, x - 5, y + 8, 2, 2, def.color);
      r(ctx, x + 3, y + 8, 2, 2, def.color);
    }
  }

  function drawPlayer(ctx) {
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    const blink = player.invuln > 0 && Math.floor(animTime * 18) % 2 === 0;

    if (!blink) {
      r(ctx, x - 8, y + 1, 5, 5, "#2aa8d8");
      r(ctx, x + 3, y + 1, 5, 5, "#2aa8d8");
      r(ctx, x - 9, y + 4, 3, 2, "#1a7196");
      r(ctx, x + 6, y + 4, 3, 2, "#1a7196");
      r(ctx, x - 3, y - 5, 6, 10, "#9eeeff");
      r(ctx, x - 2, y - 8, 4, 4, "#f2fdff");
      r(ctx, x - 1, y - 10, 2, 2, "#ffffff");
      r(ctx, x - 1, y - 3, 2, 4, "#123a6b");
      r(ctx, x - 2, y + 5, 4, 2, "#2b7ca8");
      if (player.twinTimer > 0) {
        r(ctx, x - 9, y, 3, 3, "#8fe8ff");
        r(ctx, x + 6, y, 3, 3, "#8fe8ff");
      }
      if (player.rapidTimer > 0) {
        r(ctx, x - 1, y - 12, 2, 3, "#ffd166");
      }
      const flame = Math.floor(animTime * 24) % 2 === 0 ? 4 : 2;
      r(ctx, x - 2, y + 7, 4, flame, player.rapidTimer > 0 ? "#ffd166" : "#ffb347");
      r(ctx, x - 1, y + 7 + flame, 2, 2, "#ff6b3d");
    } else {
      r(ctx, x - 10, y - 4, 3, 2, "#3df2c8");
      r(ctx, x + 7, y - 4, 3, 2, "#3df2c8");
      r(ctx, x - 10, y + 4, 3, 2, "#3df2c8");
      r(ctx, x + 7, y + 4, 3, 2, "#3df2c8");
      r(ctx, x - 1, y - 9, 2, 2, "#b8fff0");
      r(ctx, x - 1, y + 8, 2, 2, "#b8fff0");
    }

    if (player.shieldTimer > 0) {
      const col = player.shieldTimer < 1.5 && Math.floor(animTime * 14) % 2 === 0 ? "#ffffff" : "#7dffcf";
      for (let i = 0; i < 18; i += 1) {
        const a = (i / 18) * Math.PI * 2 + animTime * 0.8;
        const bx = x + Math.cos(a) * 16;
        const by = y - 1 + Math.sin(a) * 14;
        r(ctx, bx - 1, by - 1, 2, 2, col);
      }
      r(ctx, x - 16, y - 1, 2, 2, col);
      r(ctx, x + 14, y - 1, 2, 2, col);
    }

    if (cfg.world >= 2) {
      if (player.wardTimer > 0) {
        const col = Math.floor(animTime * 30) % 2 === 0 ? "#ffffff" : "#8fe8ff";
        for (let i = 0; i < 20; i += 1) {
          const a = (i / 20) * Math.PI * 2 + animTime * 1.5;
          const bx = x + Math.cos(a) * 24;
          const by = y - 1 + Math.sin(a) * 24;
          r(ctx, bx - 1, by - 1, 2, 2, col);
        }
        r(ctx, x - 24, y - 2, 2, 2, col);
        r(ctx, x + 22, y - 2, 2, 2, col);
        r(ctx, x - 2, y - 26, 2, 2, col);
        r(ctx, x - 2, y + 22, 2, 2, col);
      } else {
        const ready = player.wardCooldown <= 0;
        const dots = ready ? 8 : 4;
        for (let i = 0; i < dots; i += 1) {
          const a = (i / dots) * Math.PI * 2 + animTime * 0.6;
          const bx = x + Math.cos(a) * 14;
          const by = y - 1 + Math.sin(a) * 14;
          r(ctx, bx - 1, by - 1, 2, 2, ready ? "#3d8fb0" : "#203a4a");
        }
      }
    }

    if (cfg.world >= 3 && player.focusing) {
      const flick = Math.floor(animTime * 24) % 2 === 0;
      r(ctx, x - 2, y - 16, 4, 6, flick ? "#8fe8ff" : "#d8f8ff");
      r(ctx, x - 1, y - 13, 2, 6, "#ffffff");
      r(ctx, x - 6, y - 13, 2, 3, "#4fb8d8");
      r(ctx, x + 4, y - 13, 2, 3, "#4fb8d8");
    }
    if (cfg.world >= 4 && surgeTimer > 0) {
      const pulse = Math.floor(animTime * 18) % 2 === 0;
      const col = pulse ? "#fff3b0" : "#ffb347";
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * Math.PI * 2 + animTime * 2.2;
        r(ctx, x + Math.cos(a) * 18 - 1, y - 1 + Math.sin(a) * 18 - 1, 2, 2, col);
      }
    }
  }

  function drawLaser(ctx) {
    if (!laser || laser.state === "idle") return;
    const x = Math.round(laser.x);
    if (laser.state === "warn") {
      const blink = Math.floor(animTime * 14) % 2 === 0;
      const col = blink ? "#ffd166" : "#ff5548";
      for (let y = TOP_HUD + 2; y < BASE_LINE; y += 10) {
        r(ctx, x - 1, y, 2, 6, col);
      }
      r(ctx, x - 10, BASE_LINE - 2, 20, 2, col);
      r(ctx, x - 1, TOP_HUD + 1, 2, 2, col);
      const pct = clamp(laser.timer / cfg.laserWarn, 0, 1);
      r(ctx, x - 12, BASE_LINE - 6, Math.round(24 * (1 - pct)), 2, "#ffd166");
    } else if (laser.state === "fire") {
      const flick = Math.floor(animTime * 30) % 2 === 0;
      r(ctx, x - 9, TOP_HUD, 18, BASE_LINE - TOP_HUD, "#ff3b30");
      r(ctx, x - 6, TOP_HUD, 12, BASE_LINE - TOP_HUD, "#ff7a3d");
      r(ctx, x - 3, TOP_HUD, 6, BASE_LINE - TOP_HUD, flick ? "#fff3b0" : "#ffd166");
      r(ctx, x - 2, TOP_HUD, 4, BASE_LINE - TOP_HUD, "#ffffff");
      for (let y = TOP_HUD + 8; y < BASE_LINE; y += 22) {
        const off = (Math.floor(animTime * 20 + y) % 3) - 1;
        r(ctx, x - 12 + off * 3, y, 4, 3, "#ffb347");
      }
    }
  }

  function drawBeamLine(ctx, x1, y1, x2, y2, color, width, dashed) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.max(1, Math.round(Math.max(Math.abs(dx), Math.abs(dy))));
    const steps = Math.min(len, 100);
    for (let i = 0; i <= steps; i += 1) {
      if (dashed && i % 5 > 2) continue;
      const t = i / steps;
      r(
        ctx,
        x1 + dx * t - width / 2,
        y1 + dy * t - width / 2,
        width,
        width,
        color,
      );
    }
  }

  function drawRaider(ctx, r0) {
    const style = cfg.styles[r0.kind === "cruiser" ? 1 : 0];
    if (r0.kind === "cruiser") {
      drawCruiser(ctx, r0.x, r0.y, style, r0.hp, r0.maxHp, cfg.accent);
    } else {
      drawDrone(ctx, r0.x, r0.y, style);
    }
  }

  function drawTender(ctx, t) {
    const x = Math.round(t.x);
    const y = Math.round(t.y);
    if (t.hull <= 0) {
      r(ctx, x - 14, y + 3, 28, 5, "#17242c");
      r(ctx, x - 8, y - 1, 16, 4, "#25333b");
      r(ctx, x + 2, y - 5, 4, 4, "#3a1414");
      return;
    }
    const flash = t.hitFlash > 0 && Math.floor(animTime * 30) % 2 === 0;
    r(ctx, x - 20, y - 5, 40, 10, flash ? "#ffffff" : "#27434f");
    r(ctx, x - 18, y - 8, 36, 8, flash ? "#ffffff" : "#dbe7ef");
    r(ctx, x - 16, y - 5, 32, 4, "#ffd166");
    r(ctx, x - 20, y - 2, 40, 4, "#eef4fa");
    r(ctx, x - 14, y - 10, 12, 3, "#ffffff");
    r(ctx, x + 6, y - 10, 8, 3, "#8fe8ff");
    r(ctx, x + 15, y - 13, 3, 4, Math.floor(animTime * 4 + t.id) % 2 === 0 ? "#ffd166" : "#6b5a1c");
    r(ctx, x - 16, y + 5, 8, 3, "#1a2c35");
    r(ctx, x + 8, y + 5, 8, 3, "#1a2c35");
    txt(ctx, `E${t.id}`, x - 2, y - 4, "#12303a", 7, "center");
    for (let i = 0; i < t.maxHull; i += 1) {
      r(ctx, x - 15 + i * 8, y - 17, 6, 2, i < t.hull ? "#ffd166" : "#24404a");
    }
  }

  function drawSiphon(ctx, s, target) {
    const x = Math.round(s.x);
    const y = Math.round(s.y);
    if (s.state === "latched" && target) {
      const tx = Math.round(target.x);
      const ty = Math.round(target.y - 10);
      const flick = Math.floor(animTime * 16 + s.phase) % 2 === 0;
      drawBeamLine(ctx, x, y + 5, tx, ty, flick ? "#ff6b4a" : "#ffd166", 2, true);
      r(ctx, tx - 2, ty - 2, 4, 4, flick ? "#ff6b4a" : "#fff3b0");
    }
    r(ctx, x - 5, y - 6, 10, 10, "#3a1424");
    r(ctx, x - 4, y - 5, 8, 7, s.hp < s.maxHp ? "#b03050" : "#8f2b4a");
    r(ctx, x - 2, y - 3, 4, 4, "#ffd166");
    r(ctx, x - 1, y - 2, 2, 2, "#2a0b14");
    r(ctx, x - 7, y - 2, 2, 5, "#5a1b30");
    r(ctx, x + 5, y - 2, 2, 5, "#5a1b30");
    r(ctx, x - 5, y + 4, 2, 4, "#5a1b30");
    r(ctx, x + 3, y + 4, 2, 4, "#5a1b30");
  }

  function drawAssayer(ctx) {
    if (!assayer) return;
    const a = assayer;
    const x = Math.round(a.x);
    const y = Math.round(a.y);
    const flash = a.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    r(ctx, x - 30, y - 10, 60, 12, "#2a1014");
    r(ctx, x - 28, y - 14, 56, 8, "#5a1818");
    r(ctx, x - 24, y - 6, 48, 14, flash ? "#ffe0d0" : "#8f2b25");
    r(ctx, x - 20, y - 11, 40, 5, "#c0503a");
    r(ctx, x - 8, y - 8, 16, 8, "#1c0a0c");
    r(ctx, x - 4, y - 6, 8, 5, Math.floor(animTime * 6) % 2 === 0 ? "#ffd166" : "#ff7a3d");
    r(ctx, x - 22, y + 7, 18, 4, "#2a1014");
    r(ctx, x - 20, y + 10, 16, 9, "#5a1818");
    const scoopPulse = Math.floor(animTime * 10) % 2 === 0;
    r(ctx, x - 18, y + 10, 12, 8, scoopPulse ? "#ffd166" : "#ffb347");
    r(ctx, x - 16, y + 12, 8, 4, "#8f2a1c");
    if (a.state === "stagger") {
      r(ctx, x - 26, y - 20, 4, 4, "#8fe8ff");
      r(ctx, x + 20, y - 18, 4, 4, "#8fe8ff");
      r(ctx, x + 4, y - 22, 3, 3, "#fff3b0");
    }
    if (a.beamState !== "idle" && a.beamTargetId != null) {
      let target = null;
      for (let i = 0; i < tenders.length; i += 1) {
        if (tenders[i].id === a.beamTargetId && tenders[i].hull > 0) target = tenders[i];
      }
      if (target) {
        const bx = x - 12;
        const by = y + 14;
        if (a.beamState === "scan") {
          const blink = Math.floor(animTime * 16) % 2 === 0;
          drawBeamLine(ctx, bx, by, target.x, target.y - 10, blink ? "#ffd166" : "#ff6b4a", 2, true);
          r(ctx, target.x - 5, target.y - 24, 10, 2, "#ffd166");
        } else {
          const flick = Math.floor(animTime * 24) % 2 === 0;
          drawBeamLine(ctx, bx, by, target.x, target.y - 10, flick ? "#ff3b30" : "#ffd166", 5, false);
          drawBeamLine(ctx, bx, by, target.x, target.y - 10, "#fff3b0", 1, false);
        }
      }
    }
  }

  function drawClamp(ctx, b) {
    if (!b.clamp) return;
    const c = b.clamp;
    const x = Math.round(c.x);
    const y = Math.round(c.y);
    const blink = Math.floor(animTime * 14) % 2 === 0;
    const warnCol = blink ? "#ffd166" : "#ff6b4a";
    for (let ly = TOP_HUD + 2; ly < BASE_LINE - 8; ly += 11) {
      r(ctx, x - 1, ly, 2, 6, warnCol);
    }
    r(ctx, x - 12, TOP_HUD + 2, 2, c.targetY - TOP_HUD, "#7a3126");
    r(ctx, x + 10, TOP_HUD + 2, 2, c.targetY - TOP_HUD, "#7a3126");
    const pct = clamp(c.timer / (c.state === "warn" ? 1.0 : c.dropDur), 0, 1);
    r(ctx, x - 12, BASE_LINE - 8, 24, 4, "#040713");
    r(ctx, x - 11, BASE_LINE - 7, Math.max(1, Math.round(22 * pct)), 2, warnCol);

    r(ctx, x - 10, y - 8, 20, 11, "#2a1014");
    r(ctx, x - 8, y - 11, 16, 7, "#7a2420");
    r(ctx, x - 12, y + 1, 7, 6, "#ffb347");
    r(ctx, x + 5, y + 1, 7, 6, "#ffb347");
    r(ctx, x - 3, y - 6, 6, 6, c.state === "drop" ? "#fff3b0" : "#ffd166");
    for (let i = 0; i < c.maxHp; i += 1) {
      r(ctx, x - 8 + i * 4, y - 17, 3, 2, i < c.hp ? "#ffd166" : "#3a1410");
    }
  }

  function drawBreaker(ctx) {
    if (!breaker || breaker.entering) return;
    const b = breaker;
    const x = Math.round(b.x);
    const y = Math.round(b.y);
    const flash = b.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    const eng = Math.floor(animTime * 18) % 2 === 0 ? 8 : 5;
    r(ctx, x - 54, y - 2, eng, 7, "#ff7a3d");
    r(ctx, x + 46, y - 2, eng, 7, "#ff7a3d");
    r(ctx, x - 52, y - 8, 10, 16, "#5a3820");
    r(ctx, x + 42, y - 8, 10, 16, "#5a3820");
    r(ctx, x - 46, y - 8, 92, 16, "#1c1410");
    r(ctx, x - 42, y - 14, 84, 10, "#3a2416");
    r(ctx, x - 34, y - 18, 68, 6, "#5a3820");
    r(ctx, x - 30, y - 12, 60, 22, flash ? "#fff3b0" : "#7a4a22");
    r(ctx, x - 26, y - 4, 52, 14, "#4a2c18");
    r(ctx, x - 11, y - 9, 22, 13, "#1a120e");
    const corePulse = Math.floor(animTime * 6) % 2 === 0;
    r(ctx, x - 7, y - 6, 14, 8, b.phase === 3 ? "#ff7a3d" : corePulse ? "#ffd166" : "#ffb347");
    r(ctx, x - 3, y - 4, 6, 4, "#fff3b0");
    r(ctx, x - 42, y - 16, 8, 4, b.phase === 1 ? "#ffd166" : "#5a3820");
    r(ctx, x + 34, y - 16, 8, 4, b.phase === 1 ? "#ffd166" : "#5a3820");

    const ventOpen = b.phase === 3 || b.ventTimer > 0;
    const ventBlink = Math.floor(animTime * 8) % 2 === 0;
    for (let side = -1; side <= 1; side += 2) {
      const vx = x + side * 18;
      const vy = y + 10;
      r(ctx, vx - 7, vy - 5, 14, 10, "#1a120e");
      r(ctx, vx - 5, vy - 3, 10, 6, ventOpen ? (ventBlink ? "#8fe8ff" : "#ffffff") : "#2a1a12");
      if (ventOpen) {
        r(ctx, vx - 7, vy - 5, 14, 1, "#8fe8ff");
        r(ctx, vx - 7, vy + 4, 14, 1, "#8fe8ff");
      }
    }
    if (b.phase === 2) {
      r(ctx, x - 2, y - 22, 4, 4, ventBlink ? "#8fe8ff" : "#2d5a70");
      r(ctx, x - 12, y - 21, 3, 3, ventBlink ? "#2d5a70" : "#8fe8ff");
      r(ctx, x + 9, y - 21, 3, 3, ventBlink ? "#2d5a70" : "#8fe8ff");
    }
    if (b.phase === 3) {
      const puff = Math.floor(animTime * 8) % 3;
      r(ctx, x - 20 + puff * 2, y - 24 - puff * 2, 4, 4, "#6e2b25");
      r(ctx, x + 12 - puff * 2, y - 22 - puff, 3, 3, "#5a1818");
    }
    drawClamp(ctx, b);
  }

  function drawFoes(ctx) {
    for (let i = 0; i < foes.length; i += 1) {
      const f = foes[i];
      const style = cfg.styles[f.styleIdx % cfg.styles.length];
      if (f.kind === "drone") {
        drawDrone(ctx, f.x, f.y, style);
      } else if (f.kind === "cruiser") {
        drawCruiser(ctx, f.x, f.y, style, f.hp, f.maxHp, cfg.accent);
      } else {
        const x = Math.round(f.x);
        const y = Math.round(f.y);
        const flash =
          f.hp < f.maxHp && Math.floor(animTime * 20) % 3 === 0;
        r(ctx, x - 15, y - 8, 30, 16, style.dark);
        r(ctx, x - 17, y - 3, 34, 6, style.main);
        r(ctx, x - 11, y - 11, 22, 5, style.main);
        r(ctx, x - 6, y - 4, 12, 7, style.eye);
        r(ctx, x - 3, y - 2, 6, 4, style.dark);
        r(ctx, x - 19, y + 2, 4, 6, style.dark);
        r(ctx, x + 15, y + 2, 4, 6, style.dark);
        if (flash) r(ctx, x - 13, y - 6, 26, 2, "#ffffff");
      }
    }
  }

  function drawRival(ctx) {
    const rv = rival;
    if (!rv) return;
    const x = Math.round(rv.x);
    const y = Math.round(rv.y);
    const flash = rv.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    if (rv.kind === "marshal") {
      r(ctx, x - 46, y - 4, 16, 10, "#3a1418");
      r(ctx, x + 30, y - 4, 16, 10, "#3a1418");
      r(ctx, x - 42, y - 8, 84, 18, flash ? "#fff3b0" : "#5a1c22");
      r(ctx, x - 34, y - 14, 68, 8, "#7a2a2a");
      r(ctx, x - 26, y - 4, 52, 12, "#8f2f2f");
      r(ctx, x - 15, y - 12, 30, 22, "#2a0c10");
      r(
        ctx,
        x - 9,
        y - 8,
        18,
        13,
        Math.floor(animTime * 6) % 2 === 0 ? "#ffd166" : "#fff3b0",
      );
      r(ctx, x - 4, y - 4, 8, 5, "#ffffff");
      const arcCol =
        rv.armor > 0
          ? Math.floor(animTime * 12) % 2 === 0
            ? "#ffd166"
            : "#ff7a3c"
          : "#3a2428";
      for (let side = -1; side <= 1; side += 2) {
        const gx = x + side * 38;
        r(ctx, gx - 5, y - 10, 10, 14, "#2a0c10");
        r(ctx, gx - 3, y - 8, 6, 10, arcCol);
      }
      if (rv.armor > 0) {
        for (let i = 0; i < 14; i += 1) {
          const a = (i / 14) * Math.PI * 2 + animTime * 0.9;
          const bx = x + Math.cos(a) * 48;
          const by = y - 1 + Math.sin(a) * 24;
          r(ctx, bx - 1, by - 1, 2, 2, arcCol);
        }
      }
    } else {
      r(ctx, x - 34, y - 10, 68, 14, flash ? "#fff3b0" : "#4a1a1e");
      r(ctx, x - 30, y - 16, 60, 8, "#7a2c26");
      r(ctx, x - 26, y - 7, 52, 16, "#9a3a2c");
      r(ctx, x - 20, y - 12, 40, 5, "#c0503a");
      for (let i = 0; i < 4; i += 1) {
        const px = x - 28 + i * 14;
        const on = i < rv.plate;
        r(ctx, px, y + 6, 12, 8, on ? "#ffd166" : "#2a1418");
        r(ctx, px + 2, y + 8, 8, 4, on ? "#fff3b0" : "#140a0c");
      }
      r(ctx, x - 26, y + 14, 20, 5, "#2a1014");
      r(
        ctx,
        x - 24,
        y + 18,
        18,
        7,
        Math.floor(animTime * 8) % 2 === 0 ? "#ffb347" : "#ffd166",
      );
      r(ctx, x - 9, y - 10, 18, 10, "#1c0a0c");
      r(
        ctx,
        x - 5,
        y - 7,
        10,
        7,
        Math.floor(animTime * 6) % 2 === 0 ? "#ffd166" : "#ff7a3d",
      );
      r(ctx, x + 22, y - 8, 12, 12, "#5a1818");
      r(ctx, x + 25, y - 5, 6, 6, "#ffb347");
    }
    if (rv.phase >= 2) {
      r(ctx, x - 2, y - 22, 4, 4, Math.floor(animTime * 10) % 2 === 0 ? "#fff3b0" : "#ff6b4a");
    }
  }

  function drawHarvester(ctx) {
    const h = harvester;
    if (!h) return;
    const x = Math.round(h.x);
    const y = Math.round(h.y);
    const flash = h.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    r(ctx, x - 46, y + 10, 92, 12, "#1c1410");
    for (let i = 0; i < 6; i += 1) {
      const tx = x - 42 + ((i * 16 + Math.floor(animTime * 24)) % 86);
      r(ctx, tx, y + 14, 6, 4, "#4a3c2c");
    }
    r(ctx, x - 38, y - 12, 76, 22, flash ? "#fff3b0" : "#2a2a28");
    r(ctx, x - 34, y - 18, 68, 10, "#3e4a4a");
    r(ctx, x - 28, y - 8, 56, 14, "#5a6a68");
    if (h.plate > 0) {
      r(ctx, x - 34, y + 2, 68, 10, "#ffd166");
      for (let i = 0; i < h.plateMax; i += 1) {
        const on = i < h.plate;
        r(ctx, x - 32 + i * 10, y + 4, 8, 6, on ? "#fff3b0" : "#2a1418");
      }
    } else {
      r(ctx, x - 30, y + 2, 60, 8, "#2a1418");
    }
    const coreCol =
      h.phase === 3
        ? Math.floor(animTime * 10) % 2 === 0
          ? "#fff3b0"
          : "#ff7a3d"
        : Math.floor(animTime * 6) % 2 === 0
          ? "#ffd166"
          : "#ff9f6b";
    r(ctx, x - 12, y - 6, 24, 12, "#1c0a0c");
    r(ctx, x - 8, y - 4, 16, 8, coreCol);
    r(ctx, x - 4, y - 2, 8, 4, "#ffffff");
    for (let side = -1; side <= 1; side += 2) {
      const bx = x + side * 44;
      const spin = Math.floor(animTime * 16 + side) % 4;
      for (let k = 0; k < 3; k += 1) {
        const ang = spin * 0.5 + k * 2.1;
        r(ctx, bx + Math.cos(ang) * 6 - 2, y - 2 + Math.sin(ang) * 6 - 2, 4, 4, "#d7e2ec");
      }
      r(ctx, bx - 4, y - 4, 8, 8, "#2a3a3a");
    }
    if (h.phase === 2) {
      r(ctx, x - 50, y - 2, 10, 2, "#7fe8d8");
      r(ctx, x + 40, y + 4, 10, 2, "#7fe8d8");
    }
  }

  function drawForgeHeart(ctx) {
    const f = forge;
    if (!f) return;
    const x = Math.round(f.x);
    const y = Math.round(f.y);
    const flash = f.flash > 0 && Math.floor(animTime * 30) % 2 === 0;
    const hot = f.phase === 3;
    r(ctx, x - 42, y - 22, 10, 18, "#2a1014");
    r(ctx, x + 32, y - 22, 10, 18, "#2a1014");
    r(ctx, x - 42, y - 26, 10, 5, "#ff7a3d");
    r(ctx, x + 32, y - 26, 10, 5, "#ff7a3d");
    r(ctx, x - 46, y - 14, 92, 30, flash ? "#fff3b0" : "#3a1214");
    r(ctx, x - 40, y - 20, 80, 10, "#5a1a1a");
    r(ctx, x - 34, y - 8, 68, 22, "#7a2420");
    for (let i = -1; i <= 1; i += 1) {
      const vx = x + i * 22;
      r(ctx, vx - 7, y + 2, 14, 9, "#1c080a");
      r(
        ctx,
        vx - 5,
        y + 4,
        10,
        5,
        hot
          ? Math.floor(animTime * 12) % 2 === 0
            ? "#fff3b0"
            : "#ffb347"
          : Math.floor(animTime * 6 + i) % 2 === 0
            ? "#ffd166"
            : "#ff7a3d",
      );
    }
    r(ctx, x - 12, y - 12, 24, 16, "#1c080a");
    r(
      ctx,
      x - 9,
      y - 9,
      18,
      10,
      hot
        ? Math.floor(animTime * 10) % 2 === 0
          ? "#ffffff"
          : "#ffd166"
        : "#ff7a3d",
    );
    r(ctx, x - 4, y - 6, 8, 4, "#fff3b0");
    for (let i = 0; i < 3; i += 1) {
      const a = animTime * 1.1 + (i * Math.PI * 2) / 3;
      const ax = x + Math.cos(a) * 34;
      const ay = y - 1 + Math.sin(a) * 20;
      r(ctx, ax - 4, ay - 3, 8, 6, hot ? "#fff3b0" : "#ffb347");
    }
    if (f.phase === 2 || f.phase === 3) {
      for (let i = 0; i < 4; i += 1) {
        const sy = y - 24 - ((animTime * 10 + i * 7) % 18);
        r(ctx, x - 30 + i * 18, sy, 3, 3, hot ? "#fff3b0" : "#ff7a3d");
      }
    }
  }

  function drawHalyonBg(ctx) {
    const th = cfg;
    if (cfg.stage === 1) {
      for (let k = 0; k < 3; k += 1) {
        const y = 104 + k * 28;
        for (let s = 0; s < 5; s += 1) {
          const x =
            ((s * 76 + animTime * (8 + k * 5) + k * 31) % (W + 60)) - 30;
          r(ctx, x, y, 42, 2, k % 2 ? th.ring : th.line);
          r(ctx, x + 8, y - 3, 10, 3, th.towerMid);
        }
      }
      for (let side = 0; side < 2; side += 1) {
        const bx = side === 0 ? 0 : W - 26;
        r(ctx, bx, 112, 26, 70, "#0a1a24");
        r(ctx, bx + (side === 0 ? 4 : 0), 118, 22, 58, th.ring);
        for (let k = 0; k < 4; k += 1) {
          r(ctx, bx + (side === 0 ? 6 : 2), 126 + k * 12, 18, 3, th.line);
        }
      }
      for (let i = 0; i < 3; i += 1) {
        const cx = 64 + i * 96;
        r(ctx, cx, TOP_HUD + 2, 2, 40, th.towerLight);
        r(ctx, cx - 6, 42 + Math.sin(animTime * 1.5 + i) * 2, 14, 4, th.accent2);
      }
    } else if (cfg.stage === 2) {
      for (let k = 0; k < 4; k += 1) {
        const y = 108 + k * 24;
        for (let s = 0; s < 6; s += 1) {
          const x =
            ((s * 62 + animTime * (14 + k * 6) + k * 19) % (W + 40)) - 20;
          r(ctx, x, y, 12, 8, k % 2 ? th.ring : th.towerMid);
          r(ctx, x + 2, y + 1, 8, 2, th.windowDim);
        }
        r(ctx, 0, y + 8, W, 1, th.line);
      }
      for (let i = 0; i < 3; i += 1) {
        const px = 42 + i * 116;
        r(ctx, px, TOP_HUD + 2, 10, 166, "#121c20");
        r(ctx, px + 2, TOP_HUD + 8, 6, 140, th.towerMid);
        for (let k = 0; k < 5; k += 1) {
          r(
            ctx,
            px + 3,
            44 + k * 28,
            4,
            4,
            (Math.floor(animTime * 3) + k + i) % 3 === 0
              ? th.accent2
              : th.windowDim,
          );
        }
      }
    } else {
      for (let side = 0; side < 2; side += 1) {
        const cx = side === 0 ? 52 : W - 52;
        const cy = 52;
        disc(ctx, cx, cy, 26, th.ring);
        disc(ctx, cx, cy, 14, th.towerMid);
        for (let k = 0; k < 8; k += 1) {
          const a = animTime * 1.2 + (k * Math.PI) / 4;
          r(ctx, cx + Math.cos(a) * 20 - 2, cy + Math.sin(a) * 20 - 2, 4, 4, th.line);
        }
        disc(ctx, cx, cy, 5, th.accent2);
      }
      for (let i = 0; i < 5; i += 1) {
        const px = 20 + i * 70;
        r(ctx, px, 96, 6, 88, th.tower);
        r(ctx, px + 1, 100, 4, 80, th.ring);
        r(ctx, px - 3, 92, 12, 5, th.towerMid);
      }
      for (let i = 0; i < 14; i += 1) {
        const ex = (i * 71 + 13) % W;
        const ey = TOP_HUD + ((i * 43 + animTime * (10 + (i % 4) * 3)) % 150);
        r(ctx, ex, ey, 2, 2, i % 3 === 0 ? th.accent : th.towerMid);
      }
    }
  }

  function drawForgeBg(ctx) {
    const th = cfg;
    if (cfg.stage === 1) {
      for (let k = 0; k < 4; k += 1) {
        const y = 102 + k * 24;
        for (let s = 0; s < 4; s += 1) {
          const x =
            ((s * 104 + animTime * (10 + k * 4) + k * 37) % (W + 80)) - 40;
          r(ctx, x, y, 26 - k * 3, 8, k % 2 ? th.ring : th.line);
          r(ctx, x + 5, y - 2, 12, 3, th.towerMid);
        }
      }
      disc(ctx, 160, 58, 46, th.ring);
      disc(ctx, 160, 58, 26, "#5a1a12");
      disc(ctx, 160, 58, 12, Math.floor(animTime * 4) % 2 === 0 ? th.accent2 : th.accent);
    } else if (cfg.stage === 2) {
      for (let side = 0; side < 2; side += 1) {
        const px = side === 0 ? 0 : W - 34;
        r(ctx, px, TOP_HUD + 2, 34, 172, "#1c0c10");
        r(ctx, px + (side === 0 ? 5 : 0), TOP_HUD + 8, 28, 160, th.ring);
        r(ctx, px + (side === 0 ? 11 : 0), TOP_HUD + 18, 22, 140, th.towerMid);
        for (let k = 0; k < 5; k += 1) {
          const lit = (Math.floor(animTime * 3) + k + side) % 3 === 0;
          r(
            ctx,
            px + (side === 0 ? 4 : 24),
            48 + k * 28,
            5,
            5,
            lit ? th.accent2 : th.windowDim,
          );
        }
      }
      r(ctx, 90, TOP_HUD + 2, 140, 6, th.towerMid);
      r(ctx, 118, TOP_HUD + 8, 84, 4, th.ring);
      r(ctx, 154, TOP_HUD + 12, 12, 6, th.accent);
      for (let i = 0; i < 12; i += 1) {
        const ex = 46 + ((i * 59 + animTime * (12 + (i % 4) * 4)) % (W - 92));
        const ey = TOP_HUD + ((i * 31 + animTime * 6) % 140);
        r(ctx, ex, ey, 2, 2, i % 3 === 0 ? th.accent : th.windowDim);
      }
    } else {
      disc(ctx, 160, 64, 58, th.ring);
      disc(ctx, 160, 64, 42, "#5a1810");
      disc(ctx, 160, 64, 26, "#8f2a18");
      disc(
        ctx,
        160,
        64,
        12,
        Math.floor(animTime * 5) % 2 === 0 ? th.accent2 : th.accent,
      );
      for (let side = 0; side < 2; side += 1) {
        const px = side === 0 ? 8 : W - 24;
        r(ctx, px, TOP_HUD + 2, 16, 168, "#1e0a0c");
        r(ctx, px + 3, TOP_HUD + 8, 10, 156, th.towerMid);
        for (let k = 0; k < 5; k += 1) {
          r(ctx, px + 4, 44 + k * 28, 8, 4, th.towerLight);
        }
      }
      for (let i = 0; i < 18; i += 1) {
        const ex = (i * 67 + 11) % W;
        const ey = H - 20 - ((i * 29 + animTime * (16 + (i % 5) * 5)) % 170);
        if (ey > TOP_HUD + 2) {
          r(ctx, ex, ey, 2, 2, i % 3 === 0 ? th.accent2 : th.accent);
        }
      }
    }
  }

  function drawYardBaseDetail(ctx) {
    const th = cfg;
    if (cfg.stage === 1) {
      for (let i = 0; i < 3; i += 1) {
        const bx = 34 + i * 100;
        r(ctx, bx, 200, 34, 12, th.tower);
        r(ctx, bx + 4, 190, 26, 10, th.towerMid);
        r(ctx, bx + 8, 184, 8, 6, th.towerLight);
        r(ctx, bx + 22, 184, 8, 6, th.accent);
        r(ctx, bx + (Math.floor(animTime * 3 + i) % 2 ? 4 : 26), 204, 4, 4, th.window);
      }
    } else if (cfg.stage === 2) {
      for (let i = 0; i < 5; i += 1) {
        const bx = 18 + i * 62;
        r(ctx, bx, 204, 26, 8, th.towerMid);
        r(ctx, bx + 6, 198, 14, 6, th.towerLight);
        r(ctx, bx + 11, 194, 4, 4, th.window);
      }
      r(ctx, 138, 206, 44, 6, th.tower);
    } else {
      for (let i = 0; i < 4; i += 1) {
        const bx = 26 + i * 76;
        r(ctx, bx, 200, 22, 12, th.tower);
        r(ctx, bx + 4, 194, 14, 6, th.towerMid);
        r(ctx, bx + 8, 190, 6, 4, th.accent2);
      }
      disc(ctx, 160, 238, 28, th.towerMid);
      disc(ctx, 160, 238, 14, th.accent);
    }
  }

  function drawForgeBaseDetail(ctx) {
    const th = cfg;
    if (cfg.stage === 1) {
      for (let i = 0; i < 4; i += 1) {
        const bx = 22 + i * 82;
        r(ctx, bx, 202, 24, 10, th.tower);
        r(ctx, bx + 5, 195, 14, 7, th.towerMid);
        r(ctx, bx + 9, 191, 6, 4, th.accent);
      }
      r(ctx, 140, 204, 40, 8, th.towerMid);
    } else if (cfg.stage === 2) {
      for (let side = 0; side < 2; side += 1) {
        const bx = side === 0 ? 22 : W - 76;
        r(ctx, bx, 198, 54, 14, th.tower);
        r(ctx, bx + 6, 190, 42, 8, th.towerMid);
        r(ctx, bx + 12, 184, 10, 6, th.towerLight);
        r(ctx, bx + 32, 184, 10, 6, th.accent);
        r(ctx, bx + 4, 206, 8, 3, th.window);
        r(ctx, bx + 38, 206, 8, 3, th.windowDim);
      }
      r(ctx, 136, 202, 48, 10, th.tower);
      r(ctx, 152, 194, 16, 8, Math.floor(animTime * 5) % 2 ? th.accent2 : th.accent);
    } else {
      for (let i = 0; i < 5; i += 1) {
        const bx = 10 + i * 64;
        r(ctx, bx, 204, 30, 8, th.tower);
        r(ctx, bx + 6, 198, 18, 6, th.towerMid);
        r(ctx, bx + 12, 194, 6, 4, th.window);
      }
      r(ctx, 134, 206, 52, 6, th.towerMid);
      r(ctx, 148, 198, 24, 8, Math.floor(animTime * 4) % 2 ? th.accent2 : th.accent);
    }
  }

  function drawMasteryPrompt(ctx) {
    if (masteryPromptTimer <= 0) return;
    const pulse = Math.floor(animTime * 8) % 2 === 0;
    const col = pulse ? masteryPromptColor : "#ffffff";
    r(ctx, 54, 130, 212, 16, "#041018");
    r(ctx, 54, 130, 212, 1, col);
    r(ctx, 54, 145, 212, 1, col);
    txt(ctx, masteryPromptText, W / 2, 133, col, 8, "center");
  }

  function drawW2Lanes(ctx) {
    for (let i = 0; i < w2Lanes.length; i += 1) {
      const lane = w2Lanes[i];
      const x = Math.round(lane.x);
      const blink = Math.floor(animTime * 14) % 2 === 0;
      const col = lane.kind === "fan" ? (blink ? "#8fe8ff" : "#3d8fb0") : blink ? "#ffd166" : "#b86b22";
      for (let ly = TOP_HUD + 2; ly < BASE_LINE - 8; ly += 12) {
        r(ctx, x - 1, ly, 2, 6, col);
      }
      const pct = clamp(lane.timer / lane.total, 0, 1);
      r(ctx, x - 11, BASE_LINE - 6, 22, 3, "#040713");
      r(ctx, x - 10, BASE_LINE - 5, Math.max(1, Math.round(20 * pct)), 1, col);
    }
  }

  function drawWardPrompt(ctx) {
    if (wardPromptTimer <= 0) return;
    const pulse = Math.floor(animTime * 8) % 2 === 0;
    const col = pulse ? "#8fe8ff" : "#d8f8ff";
    r(ctx, 78, 130, 164, 16, "#041018");
    r(ctx, 78, 130, 164, 1, col);
    r(ctx, 78, 145, 164, 1, col);
    txt(ctx, "B - WARD DEFLECT", W / 2, 133, col, 9, "center");
  }

  function drawDockRingBg(ctx) {
    const th = cfg;
    for (let a = 0; a < Math.PI * 2; a += 0.055) {
      const seg = Math.floor(a * 10 + animTime * 0.6) % 5;
      if (seg === 0) continue;
      const x = 160 + Math.cos(a) * 148;
      const y = 134 + Math.sin(a) * 52;
      r(ctx, x, y, 2, 2, th.ring);
      if (seg === 2) r(ctx, x, y, 3, 2, th.line);
    }
    for (let a = 0; a < Math.PI * 2; a += 0.09) {
      if (Math.floor(a * 8) % 3 === 0) continue;
      const x = 160 + Math.cos(a) * 96;
      const y = 126 + Math.sin(a) * 32;
      r(ctx, x, y, 2, 1, "#122846");
    }
    r(ctx, 0, 104, 10, 94, th.baseTop);
    r(ctx, 10, 120, 4, 58, th.ring);
    r(ctx, 310, 104, 10, 94, th.baseTop);
    r(ctx, 306, 120, 4, 58, th.ring);
    const blink = Math.floor(animTime * 2) % 2 === 0;
    r(ctx, 3, 112, 4, 3, blink ? th.window : th.windowDim);
    r(ctx, 313, 112, 4, 3, blink ? th.windowDim : th.window);
    r(ctx, 2, 170, 6, 3, th.towerMid);
    r(ctx, 312, 170, 6, 3, th.towerMid);
  }

  function drawRelayBeltBg(ctx) {
    const th = cfg;
    for (let k = 0; k < 4; k += 1) {
      const y = 98 + k * 28;
      for (let s = 0; s < 6; s += 1) {
        const x = ((s * 64 + animTime * (10 + k * 8) + k * 23) % (W + 60)) - 30;
        r(ctx, x, y, 26 - k * 2, 2, k % 2 ? th.ring : th.line);
      }
    }
    for (let i = 0; i < 3; i += 1) {
      const bx = 52 + i * 108;
      const by = 164;
      r(ctx, bx - 2, by, 4, 20, th.baseTop);
      r(ctx, bx - 8, by - 4, 16, 4, th.towerMid);
      r(ctx, bx - 1, by - 18, 2, 14, th.towerLight);
      const pulse = (animTime * 1.5 + i * 0.35) % 1;
      if (pulse < 0.7) {
        const rr = 6 + pulse * 18;
        r(ctx, bx - 1 - rr, by - 19, 2, 2, th.accent);
        r(ctx, bx + 1 + rr, by - 19, 2, 2, th.accent);
      }
      r(ctx, bx - 1, by - 20, 2, 2, th.accent2);
    }
  }

  function drawReactorBg(ctx) {
    const th = cfg;
    const pulseR = 46 + Math.sin(animTime * 3) * 2;
    disc(ctx, 160, 64, pulseR, th.ring);
    disc(ctx, 160, 64, 32, "#5a1a12");
    disc(ctx, 160, 64, 18, "#8f2a18");
    disc(ctx, 160, 64, 8, Math.floor(animTime * 4) % 2 ? "#ffb347" : "#ff7a3d");
    r(ctx, 14, TOP_HUD, 8, H - TOP_HUD, "#1c080b");
    r(ctx, 298, TOP_HUD, 8, H - TOP_HUD, "#1c080b");
    for (let y = 40; y < 210; y += 36) {
      r(ctx, 12, y, 12, 4, th.towerMid);
      r(ctx, 296, y, 12, 4, th.towerMid);
    }
    for (let i = 0; i < 16; i += 1) {
      const ex = (i * 67 + 19) % W;
      const ey = TOP_HUD + ((i * 37 + animTime * (14 + (i % 5) * 3)) % 164);
      r(ctx, ex, ey, 2, 2, i % 3 === 0 ? "#ff9f6b" : "#7a3126");
    }
  }

  function drawKestrelBg(ctx) {
    const th = cfg;
    if (cfg.id === "2-2") {
      // Gate pillars narrowing the lower corridor.
      for (let side = 0; side < 2; side += 1) {
        const px = side === 0 ? 0 : W - 38;
        r(ctx, px, 98, 38, 98, "#1c2a31");
        r(ctx, px + (side === 0 ? 6 : 0), 104, 32, 92, "#2a3f48");
        r(ctx, px + (side === 0 ? 0 : 14), 112, 24, 78, "#3b5560");
        r(ctx, px, 100, 38, 3, th.line);
        r(ctx, px, 160, 38, 4, "#7a4a22");
        const blink = Math.floor(animTime * 3 + side) % 2 === 0;
        r(ctx, px + (side === 0 ? 2 : 32), 124, 4, 4, blink ? "#ffd166" : "#6b5a1c");
        r(ctx, px + (side === 0 ? 28 : 6), 180, 4, 4, blink ? "#6b5a1c" : "#ffd166");
        for (let k = 0; k < 6; k += 1) {
          r(ctx, px + 8 + ((k * 7 + side * 5) % 20), 116 + k * 12, 5, 3, "#16222a");
        }
      }
    } else if (cfg.id === "2-1") {
      // Drifting ore slabs and evac beacon buoys.
      for (let k = 0; k < 4; k += 1) {
        const y = 106 + k * 24;
        for (let s = 0; s < 4; s += 1) {
          const x = ((s * 116 + animTime * (8 + k * 3) + k * 53) % (W + 100)) - 60;
          r(ctx, x, y, 34 - k * 3, 6, k % 2 ? th.ring : th.line);
          r(ctx, x + 6, y - 2, 12, 2, th.towerMid);
        }
      }
      for (let i = 0; i < 3; i += 1) {
        const bx = 54 + i * 106;
        r(ctx, bx - 1, 114, 2, 58, th.line);
        const pulse = (animTime * 1.6 + i * 0.3) % 1;
        r(ctx, bx - 2, 112, 4, 5, th.accent2);
        if (pulse < 0.65) {
          const rr = 4 + pulse * 16;
          r(ctx, bx - rr, 113, 2, 2, th.accent);
          r(ctx, bx + rr, 113, 2, 2, th.accent);
        }
      }
    } else {
      // Lockjaw clamp bay.
      r(ctx, 30, TOP_HUD, 12, H - TOP_HUD, "#22160e");
      r(ctx, W - 42, TOP_HUD, 12, H - TOP_HUD, "#22160e");
      for (let y = 34; y < 190; y += 32) {
        r(ctx, 24, y, 24, 5, th.towerMid);
        r(ctx, W - 48, y, 24, 5, th.towerMid);
        r(ctx, 32, y + 2, 4, 2, th.window);
        r(ctx, W - 36, y + 2, 4, 2, th.windowDim);
      }
      for (let i = 0; i < 14; i += 1) {
        const ex = (i * 73 + 31) % W;
        const ey = TOP_HUD + ((i * 41 + animTime * (10 + (i % 4) * 3)) % 164);
        r(ctx, ex, ey, 2, 2, i % 3 === 0 ? "#ffb347" : "#5a3820");
      }
    }
  }

  function drawKestrelBaseDetail(ctx) {
    const th = cfg;
    if (cfg.id === "2-3") {
      for (let side = 0; side < 2; side += 1) {
        const bx = side === 0 ? 34 : W - 82;
        r(ctx, bx, 200, 48, 14, th.tower);
        r(ctx, bx + 6, 194, 36, 6, th.towerMid);
        r(ctx, bx + 10, 190, 8, 4, th.towerLight);
        r(ctx, bx + 30, 190, 8, 4, th.towerLight);
        r(ctx, bx + 4, 207, 8, 3, Math.floor(animTime * 3 + side) % 2 ? th.window : th.windowDim);
        r(ctx, bx + 36, 207, 8, 3, th.window);
      }
      r(ctx, 132, 204, 56, 10, th.tower);
      r(ctx, 146, 196, 28, 8, th.towerMid);
      r(ctx, 154, 190, 12, 6, Math.floor(animTime * 5) % 2 ? "#ffd166" : "#ff7a3d");
    } else {
      for (let i = 0; i < 4; i += 1) {
        const bx = 22 + i * 84;
        r(ctx, bx, 202, 18, 10, th.tower);
        r(ctx, bx + 6, 194, 6, 10, th.towerMid);
        r(ctx, bx + 2, 190, 14, 4, th.towerLight);
        r(ctx, bx + 6, 188, 4, 4, th.accent);
        const lit = (Math.floor(animTime * 2) + i) % 3 !== 0;
        r(ctx, bx + 4, 205, 3, 3, lit ? th.window : th.windowDim);
        r(ctx, bx + 11, 205, 3, 3, lit ? th.windowDim : th.window);
      }
      r(ctx, 144, 204, 32, 8, th.tower);
      r(ctx, 158, 196, 4, 10, th.towerMid);
      r(ctx, 150, 228, 20, 4, th.towerMid);
      if (cfg.id === "2-1") {
        r(ctx, 58, 206, 8, 4, th.accent2);
        r(ctx, 254, 206, 8, 4, th.accent2);
      }
    }
  }

  function drawBackground(ctx) {
    const th = cfg;
    r(ctx, 0, 0, W, H, th.bg);
    r(ctx, 0, 120, W, 50, th.bgMid);
    r(ctx, 0, 170, W, 42, th.bgLow);
    for (let i = 0; i < 58; i += 1) {
      const sx = (i * 97 + 13 + level * 41) % W;
      const sy = TOP_HUD + 4 + ((i * 53 + 7) % 162);
      const bright = (i + Math.floor(animTime * 2)) % 11 === 0;
      r(
        ctx,
        sx,
        sy,
        bright ? 2 : 1,
        bright ? 2 : 1,
        bright ? th.starBright : th.starDim,
      );
    }
    if (cfg.world === 2) {
      drawKestrelBg(ctx);
    } else if (cfg.world === 3) {
      drawHalyonBg(ctx);
    } else if (cfg.world === 4) {
      drawForgeBg(ctx);
    } else if (stage === 1) drawDockRingBg(ctx);
    else if (stage === 2) drawRelayBeltBg(ctx);
    else drawReactorBg(ctx);
  }

  function drawBase(ctx) {
    const th = cfg;
    for (let x = 10; x < W - 10; x += 16) {
      r(ctx, x, BASE_LINE, 9, 2, th.line);
      if (Math.floor(animTime * 4 + x / 16) % 4 === 0) {
        r(ctx, x + 3, BASE_LINE - 1, 3, 2, th.accent);
      }
    }
    r(ctx, 0, 212, W, 28, th.base);
    r(ctx, 0, 212, W, 2, th.baseTop);

    if (cfg.world === 2) {
      drawKestrelBaseDetail(ctx);
    } else if (cfg.world === 3) {
      drawYardBaseDetail(ctx);
    } else if (cfg.world === 4) {
      drawForgeBaseDetail(ctx);
    } else if (stage === 1) {
      for (let i = 0; i < 5; i += 1) {
        const bx = 22 + i * 62;
        r(ctx, bx, 204, 20, 8, th.tower);
        r(ctx, bx + 7, 197, 6, 8, th.towerMid);
        r(ctx, bx + 6, 194, 8, 3, th.towerLight);
        const lit = (Math.floor(animTime * 2) + i) % 3 === 0;
        r(ctx, bx + 8, 199, 3, 3, lit ? th.window : th.windowDim);
        r(ctx, bx + 2, 208, 4, 4, th.towerDark);
        r(ctx, bx + 14, 208, 4, 4, th.towerDark);
      }
      r(ctx, 140, 205, 40, 7, th.tower);
      r(ctx, 156, 199, 8, 6, th.towerMid);
      r(ctx, 159, 222, 4, 12, th.towerMid);
      r(ctx, 154, 226, 12, 4, th.towerLight);
    } else if (stage === 2) {
      for (let i = 0; i < 4; i += 1) {
        const bx = 30 + i * 82;
        r(ctx, bx, 202, 16, 10, th.tower);
        r(ctx, bx + 6, 194, 4, 10, th.towerMid);
        r(ctx, bx + 1, 190, 14, 4, th.towerLight);
        r(ctx, bx + 6, 190, 4, 4, th.accent);
        const lit = (Math.floor(animTime * 2) + i) % 3 !== 0;
        r(ctx, bx + 3, 205, 3, 3, lit ? th.window : th.windowDim);
        r(ctx, bx + 10, 205, 3, 3, lit ? th.windowDim : th.window);
      }
      r(ctx, 144, 204, 32, 8, th.tower);
      r(ctx, 158, 196, 4, 10, th.towerMid);
      r(ctx, 150, 228, 20, 4, th.towerMid);
    } else {
      disc(ctx, 160, 240, 32, th.tower);
      disc(ctx, 160, 240, 23, th.towerMid);
      const core = Math.floor(animTime * 4) % 2 === 0 ? "#ffb347" : "#ff7a3d";
      disc(ctx, 160, 240, 13, core);
      disc(ctx, 160, 240, 5, "#fff3b0");
      r(ctx, 28, 202, 22, 12, th.tower);
      r(ctx, 30, 198, 18, 5, th.towerMid);
      r(ctx, 270, 202, 22, 12, th.tower);
      r(ctx, 272, 198, 18, 5, th.towerMid);
      r(ctx, 32, 206, 4, 3, th.window);
      r(ctx, 282, 206, 4, 3, th.windowDim);
      r(ctx, 0, 226, W, 4, th.towerMid);
      for (let x = 0; x < W; x += 24) {
        r(ctx, x, 214, 10, 4, th.towerDark);
        r(ctx, x + 12, 214, 10, 4, th.tower);
      }
    }
  }

  function drawHud(ctx) {
    const th = cfg;
    r(ctx, 0, 0, W, TOP_HUD, "#050912");
    r(ctx, 0, TOP_HUD - 2, W, 2, th.line);
    txt(ctx, `SCORE ${String(score).padStart(6, "0")}`, 6, 3, "#8fe8ff", 9, "left");
    const tierLabel = tierLabelForCycle(cycle);
    const cycleTag = cycle >= 4 ? tierLabel : `${tierLabel} C${cycle}`;
    txt(
      ctx,
      `${cycleTag} W${world}-${stage} ${th.name}`,
      W / 2,
      3,
      th.accent,
      8,
      "center",
    );
    txt(ctx, `HULL ${lives}`, W - 6, 3, "#ff9f9f", 9, "right");

    const effects = [
      ["rapidTimer", "RAPID", "#ffd166"],
      ["twinTimer", "TWIN", "#8fe8ff"],
      ["shieldTimer", "AEGIS", "#7dffcf"],
      ["x2Timer", "x2", "#ffb84d"],
    ];
    let ex = 6;
    let any = false;
    for (let i = 0; i < effects.length; i += 1) {
      const [key, name, color] = effects[i];
      const t = player[key];
      if (t <= 0) continue;
      const label = `${name} ${t.toFixed(1)}`;
      txt(ctx, label, ex, 14, color, 8, "left");
      ex += label.length * 5 + 7;
      any = true;
    }
    if (!any) {
      const hint =
        cfg.world === 4
          ? "D-PAD  A FIRE  X FOCUS  Y SURGE"
          : cfg.world === 3
            ? "D-PAD  A FIRE  B WARD  X FOCUS"
            : cfg.world === 2
              ? "D-PAD MOVE  A FIRE  B WARD"
              : "D-PAD MOVE   A FIRE";
      txt(ctx, hint, 6, 14, "#40558f", 7, "left");
    }
    for (let i = 0; i < Math.min(lives, MAX_LIVES); i += 1) {
      r(ctx, W - 12 - i * 9, 16, 6, 3, "#8fe8ff");
      r(ctx, W - 8 - i * 9, 15, 2, 2, "#f2fdff");
    }
    if (cfg.world >= 4) {
      const pulse = Math.floor(animTime * 8) % 2 === 0;
      const active = surgeTimer > 0;
      const pct = active ? surgeTimer / SURGE_TIME : surge / SURGE_MAX;
      const full = surge >= SURGE_MAX;
      const col = active ? "#8fe8ff" : full ? (pulse ? "#fff3b0" : "#ffd166") : "#ff9f6b";
      txt(ctx, "Y", 194, 13, full || active ? col : "#7a5a2a", 8, "left");
      r(ctx, 206, 16, 54, 5, "#1a0a0c");
      r(ctx, 207, 17, Math.max(1, Math.round(52 * clamp(pct, 0, 1))), 3, col);
      r(ctx, 206, 16, 54, 1, "#7a3a22");
    }

    if (boss && state === "playing") {
      const bw = 190;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, boss.hp)) / boss.maxHp);
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#2b0d0d");
      r(ctx, bx, by, fill, 5, fill > bw * 0.5 ? "#ff5548" : "#ffb347");
      txt(ctx, "CARRIER", bx - 6, by - 1, "#ff9f6b", 8, "right");
    }
    if (breaker && state === "playing") {
      const bw = 180;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, breaker.hp)) / breaker.maxHp);
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#2b1a10");
      r(ctx, bx, by, fill, 5, breaker.phase === 3 ? "#fff3b0" : breaker.phase === 2 ? "#8fe8ff" : "#ffb347");
      txt(ctx, "BREAKER", bx - 6, by - 1, "#ffd166", 8, "right");
      const pname = breaker.phase === 1 ? "CLAMP" : breaker.phase === 2 ? "FAN" : "OVERHEAT";
      txt(ctx, pname, W / 2, by + 7, "#ffd6a0", 7, "center");
    }
    if (assayer && state === "playing") {
      const bw = 150;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, assayer.hp)) / assayer.maxHp);
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#2b1a10");
      r(ctx, bx, by, fill, 5, "#ff8a5c");
      txt(ctx, "ASSAYER", bx - 6, by - 1, "#ffb347", 8, "right");
    }
    if (rival && state === "playing") {
      const bw = 170;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, rival.hp)) / rival.maxHp);
      const isMarshal = rival.kind === "marshal";
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#2b1a10");
      r(ctx, bx, by, fill, 5, isMarshal ? "#ffd166" : "#ff8a5c");
      txt(ctx, rivalName(rival.kind), bx - 6, by - 1, "#ffb347", 7, "right");
      const sub = isMarshal
        ? rival.armor > 0
          ? `ARCS ${rival.armor}/${rival.armorMax}`
          : "CORE EXPOSED"
        : rival.plate > 0
          ? `PLATE ${rival.plate}/${rival.plateMax}`
          : "PLATE BROKEN";
      txt(ctx, sub, W / 2, by + 7, "#ffd6a0", 7, "center");
    }
    if (harvester && state === "playing") {
      const bw = 190;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, harvester.hp)) / harvester.maxHp);
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#102a2c");
      r(
        ctx,
        bx,
        by,
        fill,
        5,
        harvester.phase === 3 ? "#ffb347" : harvester.phase === 2 ? "#ffd166" : "#7fe8d8",
      );
      txt(ctx, "HARVESTER", bx - 6, by - 1, "#7fe8d8", 7, "right");
      const pname =
        harvester.phase === 1 ? "FEED" : harvester.phase === 2 ? "SHRED" : "OVERLOAD";
      const plateTxt = harvester.plate > 0 ? `  PLATE ${harvester.plate}` : "";
      txt(ctx, `${pname}${plateTxt}`, W / 2, by + 7, "#d8f8ff", 7, "center");
    }
    if (forge && state === "playing") {
      const bw = 200;
      const bx = W / 2 - bw / 2;
      const by = 29;
      const fill = Math.round((bw * Math.max(0, forge.hp)) / forge.maxHp);
      r(ctx, bx - 2, by - 2, bw + 4, 9, "#050912");
      r(ctx, bx, by, bw, 5, "#2b0d0d");
      r(
        ctx,
        bx,
        by,
        fill,
        5,
        forge.phase === 3 ? "#fff3b0" : forge.phase === 2 ? "#ff9f6b" : "#ff6b4a",
      );
      txt(ctx, "FORGE HEART", bx - 6, by - 1, "#ffb347", 7, "right");
      const pname =
        forge.phase === 1 ? "FOUNDRY" : forge.phase === 2 ? "OVERBURN" : "LAST POUR";
      txt(ctx, pname, W / 2, by + 7, "#ffe6d2", 7, "center");
    }
  }

  function drawBanner(ctx) {
    if (bannerTimer <= 0) return;
    r(ctx, 0, 82, W, 46, "#040713");
    r(ctx, 0, 82, W, 2, bannerColor);
    r(ctx, 0, 126, W, 2, bannerColor);
    txt(ctx, bannerTitle, W / 2 + 2, 92, "#000000", 16, "center");
    txt(ctx, bannerTitle, W / 2, 90, bannerColor, 16, "center");
    txt(ctx, bannerSub, W / 2, 112, "#dcecff", 9, "center");
  }

  function drawCardPanel(ctx, x, y, w, h, border, fill = "#040713") {
    r(ctx, x + 2, y + 2, w, h, "#02040a");
    r(ctx, x, y, w, h, fill);
    r(ctx, x, y, w, 2, border);
    r(ctx, x, y + h - 2, w, 2, border);
    r(ctx, x, y, 2, h, border);
    r(ctx, x + w - 2, y, 2, h, border);
    r(ctx, x + 4, y + 4, w - 8, 1, "#1d3a57");
    r(ctx, x + 4, y + h - 5, w - 8, 1, "#122036");
    r(ctx, x + 4, y + 4, 5, 1, border);
    r(ctx, x + w - 9, y + 4, 5, 1, border);
    r(ctx, x + 4, y + h - 5, 5, 1, border);
    r(ctx, x + w - 9, y + h - 5, 5, 1, border);
  }

  function drawDeathScene(ctx, d) {
    const elapsed = Math.max(0, d.total - d.timer);
    const active = Math.max(0, elapsed - HITSTOP_TIME);
    const span = Math.max(0.01, d.total - HITSTOP_TIME);
    const t = clamp(active / span, 0, 1);
    const x = Math.round(d.x);
    const y = Math.round(d.y);
    const big = d.kind === "dying";

    for (let ring = 0; ring < 2; ring += 1) {
      const rt = clamp((active - ring * 0.16) / (span * 0.72), 0, 1);
      if (rt <= 0) continue;
      const rad = 8 + rt * (big ? 52 : 36);
      const col = ring === 0 ? (rt < 0.55 ? "#ffd166" : "#ff8a5c") : "#8fe8ff";
      for (let i = 0; i < 28; i += 1) {
        const a = (i / 28) * Math.PI * 2 + ring * 0.2 + rt * 0.6;
        const px = x + Math.cos(a) * rad;
        const py = y + Math.sin(a) * rad * 0.82;
        if (py < TOP_HUD + 2 || py > H) continue;
        r(ctx, px - 1, py - 1, 2, 2, col);
      }
    }

    const flashDur = big ? 0.55 : 0.4;
    if (elapsed < HITSTOP_TIME + flashDur) {
      const k = 1 - Math.max(0, elapsed - HITSTOP_TIME) / flashDur;
      const rad = Math.max(2, Math.round(k * (big ? 19 : 14)));
      disc(ctx, x, y - 2, rad, "#ff9f6b");
      disc(ctx, x, y - 2, Math.max(1, rad - 4), "#fff3b0");
      disc(ctx, x, y - 2, Math.max(1, rad - 9), "#ffffff");
    }

    for (let i = 0; i < d.shards.length; i += 1) {
      const s = d.shards[i];
      const dist = t * s.speed * (big ? 1.35 : 1.1) * 1.25;
      const px = Math.round(x + s.originX + s.dx * dist + s.drift * t);
      const py = Math.round(y + s.originY + s.dy * dist + 26 * t * t);
      if (py < TOP_HUD || py > H || px < 0 || px > W) continue;
      const size = s.size + (t > 0.55 ? -1 : 0);
      if (size <= 0) continue;
      r(ctx, px - Math.floor(size / 2), py - Math.floor(size / 2), size, size, s.color);
    }

    if (t < 0.9) {
      r(ctx, x - 6, y + 1, 5, 3, "#123a6b");
      r(ctx, x + 1, y + 2, 5, 3, "#123a6b");
      r(ctx, x - 2, y - 1, 3, 6, "#0f2a3a");
      r(ctx, x - 1, y - 2, 2, 3, "#2b7ca8");
    }

    for (let i = 0; i < 4; i += 1) {
      const st = Math.max(0, t * 1.3 - i * 0.12);
      if (st <= 0) continue;
      const px = Math.round(x + Math.sin(i * 2.1 + d.x) * 12 + (i - 1.5) * 4);
      const py = Math.round(y - 3 - st * 22 - i * 2);
      const sz = i % 2 === 0 ? 3 : 2;
      r(ctx, px, py, sz, sz, i % 2 === 0 ? "#6e2b25" : "#3a1410");
    }
  }

  function drawDeathCallout(ctx, d) {
    if (!d) return;
    const elapsed = Math.max(0, d.total - d.timer);
    if (d.kind === "hit") {
      drawCardPanel(ctx, 52, 78, 216, 48, "#ff7a6b");
      txt(ctx, "INTERCEPTOR DOWN", W / 2 + 1, 86, "#2b0d08", 16, "center");
      txt(ctx, "INTERCEPTOR DOWN", W / 2, 85, "#ffd6c2", 16, "center");
      txt(ctx, d.sub, W / 2, 108, "#dcecff", 9, "center");
      return;
    }
    drawCardPanel(ctx, 12, 78, 296, 64, "#ff5548");
    txt(ctx, d.title, W / 2 + 1, 87, "#2b0d08", 16, "center");
    txt(ctx, d.title, W / 2, 86, "#ff8a7a", 16, "center");
    txt(ctx, d.message || message, W / 2, 108, "#dcecff", 8, "center");
    if (elapsed > 0.5) {
      txt(ctx, d.sub, W / 2, 124, "#ff9f9f", 8, "center");
    }
  }

  function drawStageClearCard(ctx) {
    const elapsed = CLEAR_TIME - phaseTimer;
    const canSkip = elapsed >= CLEAR_SKIP_DELAY;
    const x = 12;
    const y = 104;
    const w = 296;
    const h = 82;
    drawCardPanel(ctx, x, y, w, h, cfg.accent2);
    txt(ctx, "STAGE CLEAR", W / 2 + 1, 111, "#2b0d08", 18, "center");
    txt(ctx, "STAGE CLEAR", W / 2, 110, "#ffd166", 18, "center");
    txt(ctx, `${cfg.id} ${cfg.name}`, W / 2, 131, cfg.accent, 10, "center");
    const story = CLEAR_STORIES[cfg.id] || "The sector is secure.";
    txt(ctx, story, W / 2, 146, "#dcecff", 8, "center");
    const evacText = cfg.world >= 2 ? `  EVAC ${evacueesSaved}` : "";
    txt(
      ctx,
      `SCORE ${score}  BONUS +${clearBonusGained}${evacText}`,
      W / 2,
      158,
      "#ffd166",
      8,
      "center",
    );
    if (canSkip) {
      const pulse = Math.floor(animTime * 4) % 2 === 0;
      txt(ctx, "A / B  CONTINUE", W / 2, 172, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      txt(ctx, "STAGE SECURED - EXPLOSIONS RESOLVING", W / 2, 172, "#7f9cc4", 7, "center");
    }
  }

  function drawCampaignCascade(ctx) {
    const elapsed = Math.max(0, CAMPAIGN_CLEAR_TIME - phaseTimer);
    const cx = 160;
    const cy = 66;
    for (let i = 0; i < 5; i += 1) {
      const local = (elapsed * 0.85 + i * 0.23) % 1;
      const bx = cx + Math.sin(i * 2.4 + 1) * 62 + Math.cos(i * 1.3) * 22;
      const by = cy + Math.cos(i * 1.7) * 13;
      if (local < 0.55) {
        const k = local / 0.55;
        const rad = Math.max(2, Math.round((1 - k) * 11));
        disc(ctx, bx, by, rad, "#ff9f6b");
        disc(ctx, bx, by, Math.max(1, rad - 4), "#fff3b0");
      }
      const ringR = 4 + local * 26;
      const col = i % 2 === 0 ? "#ffd166" : "#8fe8ff";
      for (let j = 0; j < 12; j += 1) {
        const a = (j / 12) * Math.PI * 2 + i;
        const px = bx + Math.cos(a) * ringR;
        const py = by + Math.sin(a) * ringR * 0.8;
        if (py < TOP_HUD + 2) continue;
        r(ctx, px - 1, py - 1, 2, 2, col);
      }
    }
  }

  function drawCampaignClearCard(ctx) {
    const elapsed = CAMPAIGN_CLEAR_TIME - phaseTimer;
    const next = nextCycle(cycle);
    const nextTune = cycleTuning(next);
    const canSkip = elapsed >= CAMPAIGN_CLEAR_SKIP_DELAY;
    const x = 12;
    const y = 94;
    const w = 296;
    const h = 116;
    drawCardPanel(ctx, x, y, w, h, "#ffd166");
    txt(ctx, `CYCLE ${cycle} COMPLETE`, W / 2 + 1, 101, "#2b0d08", 17, "center");
    txt(ctx, `CYCLE ${cycle} COMPLETE`, W / 2, 100, "#ffd166", 17, "center");
    txt(ctx, "FORGE HEART SILENCED - CINDER FORGE DARK", W / 2, 122, "#ffb347", 8, "center");
    txt(ctx, "The Marshal's forge cools; Halcyon Yard is free.", W / 2, 136, "#dcecff", 8, "center");
    txt(ctx, "Helios and Kestrel crews turn for home with the fleet rebuilt.", W / 2, 148, "#dcecff", 8, "center");
    txt(
      ctx,
      `SCORE ${score}  HULL ${lives}  EVAC ${evacueesSaved}  CYCLE ${cycle}`,
      W / 2,
      162,
      "#ffb347",
      8,
      "center",
    );
    txt(
      ctx,
      `CYCLE ${cycle} CLEAR - NEXT: CYCLE ${next}`,
      W / 2,
      175,
      "#7dffcf",
      9,
      "center",
    );
    if (canSkip) {
      const pulse = Math.floor(animTime * 4) % 2 === 0;
      txt(ctx, "A / B  CONTINUE", W / 2, 192, pulse ? "#fff3b0" : "#ffb347", 8, "center");
    } else {
      txt(
        ctx,
        `VICTORY CASCADE - ENEMY x${fmtMul(nextTune.enemyHpMul)} NEXT CYCLE`,
        W / 2,
        192,
        "#7f9cc4",
        7,
        "center",
      );
    }
  }

  function drawOverPanel(ctx) {
    const d = death;
    const title = d && d.title ? d.title : "OUTPOST LOST";
    const detail = message || (d && d.message) || "The line has fallen.";
    const sub = d && d.sub ? d.sub : "REGROUP AND RETRY";
    drawCardPanel(ctx, 12, 78, 296, 64, "#ff5548", "#0b0308");
    txt(ctx, title, W / 2 + 1, 87, "#000000", 16, "center");
    txt(ctx, title, W / 2, 86, "#ff8a7a", 16, "center");
    txt(ctx, detail, W / 2, 108, "#ffd6c2", 8, "center");
    txt(ctx, sub, W / 2, 124, "#ff9f9f", 8, "center");
  }

  function renderPlayfieldShaken(ctx) {
    const d = death;
    if (d && d.shipHit && (phase === "hit" || phase === "dying")) {
      const elapsed = d.total - d.timer;
      const shakeSpan = HITSTOP_TIME + 0.08;
      if (elapsed >= 0 && elapsed < shakeSpan) {
        const amp = Math.max(0, 1 - elapsed / shakeSpan) * 4;
        const dx = Math.round(Math.sin(elapsed * 95) * amp);
        const dy = Math.round(Math.cos(elapsed * 73) * amp);
        ctx.save();
        ctx.translate(dx, dy);
        renderPlayfield(ctx);
        ctx.restore();
        return;
      }
    }
    renderPlayfield(ctx);
  }

  function renderPlayfield(ctx) {
    drawBackground(ctx);
    drawBase(ctx);

    if (cfg.world === 2 || w2Lanes.length > 0) drawW2Lanes(ctx);
    if (laser) drawLaser(ctx);

    for (let i = 0; i < pickups.length; i += 1) drawPickup(ctx, pickups[i]);

    for (let i = 0; i < asteroids.length; i += 1) drawAsteroid(ctx, asteroids[i]);

    if (formation) {
      const f = formation;
      for (let i = 0; i < f.enemies.length; i += 1) {
        const e = f.enemies[i];
        if (!e.alive) continue;
        const box = formationBox(e);
        const style = cfg.styles[e.row % cfg.styles.length];
        if (e.kind === "cruiser") {
          drawCruiser(ctx, box.cx, box.cy, style, e.hp, e.maxHp, cfg.accent);
        } else {
          drawDrone(ctx, box.cx, box.cy, style);
        }
      }
    }

    for (let i = 0; i < divers.length; i += 1) {
      const style = cfg.styles[(i + 1) % cfg.styles.length];
      drawDiver(ctx, divers[i], style, cfg.accent);
    }

    for (let i = 0; i < swarm.length; i += 1) drawSwarmEnemy(ctx, swarm[i]);

    drawBoss(ctx);

    if (cfg.world === 2) {
      for (let i = 0; i < raiders.length; i += 1) drawRaider(ctx, raiders[i]);
      for (let i = 0; i < tenders.length; i += 1) drawTender(ctx, tenders[i]);
      for (let i = 0; i < siphons.length; i += 1) {
        let target = null;
        for (let j = 0; j < tenders.length; j += 1) {
          if (tenders[j].id === siphons[i].targetId && tenders[j].hull > 0) target = tenders[j];
        }
        drawSiphon(ctx, siphons[i], target);
      }
      drawAssayer(ctx);
      drawBreaker(ctx);
    }

    if (cfg.world >= 3) {
      drawFoes(ctx);
      drawRival(ctx);
      drawHarvester(ctx);
      drawForgeHeart(ctx);
    }

    for (let i = 0; i < bullets.length; i += 1) {
      const b = bullets[i];
      if (b.focus) {
        r(ctx, b.x - 2, b.y - 8, 4, 12, "#8fe8ff");
        r(ctx, b.x - 1, b.y - 11, 2, 16, "#ffffff");
      } else if (b.surge) {
        r(ctx, b.x - 2, b.y - 3, 4, 10, "#ffb347");
        r(ctx, b.x - 1, b.y - 6, 2, 12, "#fff3b0");
      } else {
        r(ctx, b.x - 2, b.y - 2, 4, 8, b.rapid ? "#ffb347" : "#ff9f1c");
        r(ctx, b.x - 1, b.y - 5, 2, 8, "#fff3b0");
      }
    }

    for (let i = 0; i < enemyShots.length; i += 1) {
      const s = enemyShots[i];
      if (s.kind === "boss") {
        r(ctx, s.x - 3, s.y - 4, 6, 8, "#ff4d6d");
        r(ctx, s.x - 1, s.y - 2, 2, 4, "#fff3b0");
      } else if (s.kind === "spiral") {
        r(ctx, s.x - 3, s.y - 3, 6, 6, "#ffb347");
        r(ctx, s.x - 1, s.y - 1, 2, 2, "#fff3b0");
      } else if (s.kind === "fan") {
        r(ctx, s.x - 2, s.y - 4, 4, 8, "#8fe8ff");
        r(ctx, s.x - 1, s.y - 2, 2, 4, "#ffffff");
      } else if (s.kind === "crossfire") {
        r(ctx, s.x - 2, s.y - 4, 4, 8, "#ffd166");
        r(ctx, s.x - 1, s.y - 2, 2, 4, "#ff6b4a");
      } else if (s.kind === "slag") {
        r(ctx, s.x - 3, s.y - 4, 6, 9, "#ff7a3d");
        r(ctx, s.x - 1, s.y - 2, 2, 5, "#fff3b0");
      } else if (s.kind === "forge") {
        r(ctx, s.x - 2, s.y - 4, 4, 8, "#ffb347");
        r(ctx, s.x - 1, s.y - 2, 2, 4, "#fff3b0");
      } else {
        r(ctx, s.x - 2, s.y - 3, 4, 7, "#ff5548");
        r(ctx, s.x - 1, s.y - 1, 2, 4, "#ffd166");
      }
    }

    if (death && death.shipHit && (phase === "hit" || phase === "dying" || state === "over")) {
      drawDeathScene(ctx, death);
    } else {
      drawPlayer(ctx);
    }

    for (let i = 0; i < flashes.length; i += 1) {
      const f = flashes[i];
      const s = f.life > 0.14 ? 3 : 2;
      r(ctx, f.x - s / 2, f.y - s / 2, s, s, f.color);
    }

    for (let i = 0; i < floaters.length; i += 1) {
      const ft = floaters[i];
      txt(ctx, ft.text, ft.x + 1, ft.y + 1, "#040713", 8, "center");
      txt(ctx, ft.text, ft.x, ft.y, ft.color, 8, "center");
    }

    drawBanner(ctx);

    if (noticeTimer > 0) {
      const w = Math.min(286, noticeText.length * 6 + 18);
      r(ctx, W / 2 - w / 2, 148, w, 14, "#040713");
      r(ctx, W / 2 - w / 2, 148, w, 1, noticeColor);
      r(ctx, W / 2 - w / 2, 161, w, 1, noticeColor);
      txt(ctx, noticeText, W / 2, 151, noticeColor, 9, "center");
    }

    if (cfg.world >= 2) drawWardPrompt(ctx);
    if (cfg.world >= 3) drawMasteryPrompt(ctx);
    if (death && (phase === "hit" || phase === "dying")) {
      drawDeathCallout(ctx, death);
    }

    drawHud(ctx);
  }

  function renderTitle(ctx) {
    r(ctx, 0, 0, W, H, "#050814");
    r(ctx, 0, 104, W, 36, "#070d20");
    r(ctx, 0, 140, W, 32, "#0a1329");
    r(ctx, 0, 172, W, 68, "#0d1934");

    for (let i = 0; i < 70; i += 1) {
      const sx = (i * 89 + 17) % W;
      const sy = (i * 43 + 7) % 104;
      const tw = (i * 3 + Math.floor(animTime * 2)) % 13 === 0;
      r(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, tw ? "#ffd166" : i % 5 === 0 ? "#40558f" : "#1b2948");
    }

    // Helios sun glow behind the title.
    disc(ctx, 160, 38, 58, "#1e0a0c");
    disc(ctx, 160, 38, 44, "#35100d");
    disc(ctx, 160, 38, 32, "#5a1e10");
    for (let a = 0; a < Math.PI * 2; a += 0.16) {
      const off = (animTime * 0.35) % (Math.PI * 2);
      const x = 160 + Math.cos(a + off) * 66;
      const y = 38 + Math.sin(a + off) * 18;
      if (Math.floor((a + off) * 10) % 3 !== 0) r(ctx, x, y, 2, 2, "#7a2b12");
    }

    // Horizon planet and outpost skyline.
    disc(ctx, 160, 300, 112, "#0b1a33");
    r(ctx, 0, 226, 58, 14, "#071023");
    r(ctx, 262, 228, 58, 12, "#071023");
    const blink = Math.floor(animTime * 2) % 2 === 0;
    for (let i = 0; i < 4; i += 1) {
      const bx = 6 + i * 13;
      r(ctx, bx, 218 - (i % 2) * 5, 8, 10 + (i % 2) * 5, "#0d1934");
      r(ctx, bx + 2, 221 - (i % 2) * 5, 2, 2, (i + (blink ? 1 : 0)) % 3 === 0 ? "#ffd166" : "#3d6491");
      const rx = 268 + i * 12;
      r(ctx, rx, 220 - ((i + 1) % 2) * 4, 8, 8 + ((i + 1) % 2) * 4, "#0d1934");
      r(ctx, rx + 2, 223 - ((i + 1) % 2) * 4, 2, 2, (i + (blink ? 0 : 1)) % 3 === 0 ? "#ffd166" : "#3d6491");
    }

    const tierLabel = tierLabelForCycle(cycle);
    const titleTune = cycleTuning(cycle);
    txt(
      ctx,
      `${tierLabel} - CYCLE ${cycle}${cycle > 1 ? `  ENEMY x${fmtMul(titleTune.enemyHpMul)}` : ""}`,
      W / 2,
      3,
      cycle > 1 ? "#ffd166" : "#8fe8ff",
      8,
      "center",
    );

    // Title lettering.
    txt(ctx, "ORBITAL", W / 2 + 2, 19, "#2b0d08", 28, "center");
    txt(ctx, "ORBITAL", W / 2, 17, "#ffb347", 28, "center");
    r(ctx, 42, 49, 236, 2, "#7a2b12");
    txt(ctx, "DEFENSE", W / 2 + 2, 52, "#082235", 22, "center");
    txt(ctx, "DEFENSE", W / 2, 50, "#8fe8ff", 22, "center");
    r(ctx, 36, 28, 10, 2, "#ffd166");
    r(ctx, 274, 28, 10, 2, "#ffd166");
    r(ctx, 36, 28, 2, 8, "#ffd166");
    r(ctx, 282, 28, 2, 8, "#ffd166");

    // Outpost badge.
    r(ctx, 72, 74, 176, 12, "#081226");
    r(ctx, 72, 74, 176, 1, "#ff9f6b");
    r(ctx, 72, 85, 176, 1, "#ff9f6b");
    txt(ctx, "HELIOS MINING OUTPOST", W / 2, 76, "#ffd6a0", 8, "center");

    txt(ctx, "Protect the Helios outpost from the Cinder Swarm.", W / 2, 89, "#dcecff", 8, "center");
    txt(ctx, "Hold the line and keep the miners alive.", W / 2, 98, "#8fa9d6", 7, "center");

    // Animated Cinder squadron.
    for (let i = 0; i < 3; i += 1) {
      const sx = 58 + i * 102 + Math.sin(animTime * 2 + i * 0.9) * 7;
      const sy = 104 + Math.sin(animTime * 3 + i * 1.7) * 2;
      drawDrone(ctx, sx, sy, DRONE_STYLES[(i + level) % DRONE_STYLES.length]);
    }

    // Wave 3.5 tier selector: Easy / Medium / Pro+ / Ascend.
    const cleared = progressState.cleared;
    const highest = progressState.highestAscend;
    r(ctx, 16, 112, 288, 56, "#060c1c");
    r(ctx, 16, 112, 288, 1, "#1d3a57");
    r(ctx, 16, 167, 288, 1, "#1d3a57");
    for (let i = 0; i < TIERS.length; i += 1) {
      const tier = TIERS[i];
      const selected = tier.key === titleTierKey;
      const unlocked = isTierUnlocked(tier.key, progressState);
      const startCycle = tier.key === "ascend" ? ascendStartCycle(progressState) : tier.baseCycle;
      let status;
      if (tier.key === "ascend") {
        if (!unlocked) status = `X LOCKED  HIGHEST ${highest}`;
        else if (highest > 0) status = `* HIGHEST ${highest}`;
        else status = "o OPEN  HIGHEST 0";
      } else if (cleared.includes(tier.key)) {
        status = "* CLEARED";
      } else if (unlocked) {
        status = "o OPEN";
      } else {
        status = "X LOCKED";
      }
      const rowY = 115 + i * 13;
      if (selected) {
        r(ctx, 20, rowY - 1, 280, 12, "#14304a");
        r(ctx, 20, rowY - 1, 280, 1, "#8fe8ff");
      }
      const color = selected
        ? "#fff3b0"
        : !unlocked
          ? "#5c6f96"
          : status.startsWith("*")
            ? "#7dffcf"
            : "#8fe8ff";
      txt(
        ctx,
        `${selected ? ">" : " "} ${tier.name}  C${startCycle}  ${status}`,
        24,
        rowY,
        color,
        8,
        "left",
      );
    }

    // Controls and drop legend.
    r(ctx, 22, 171, 276, 23, "#081226");
    r(ctx, 22, 171, 276, 1, "#1d3a57");
    r(ctx, 22, 193, 276, 1, "#1d3a57");
    txt(ctx, "D-PAD MOVE  A FIRE  B WARD  X FOCUS  Y SURGE", W / 2, 174, "#cfe8ff", 7, "center");
    txt(ctx, "DROPS  R RAPID  T TWIN  S SHIELD  + REPAIR  2 x2", W / 2, 184, "#7dffcf", 7, "center");

    // Title prompt and optional continue menu.
    const promptCol = Math.floor(animTime * 2.5) % 2 === 0 ? "#fff3b0" : "#ffb347";
    if (restoredCheckpoint) {
      const cp = restoredCheckpoint;
      const cpDef = STAGE_DEFS[cp.level - 1];
      const selContinue = titleMenuSel === "continue";
      r(ctx, 42, 196, 236, 11, selContinue ? "#14304a" : "#081226");
      r(ctx, 42, 196, 236, 1, selContinue ? "#8fe8ff" : "#1d3a57");
      txt(
        ctx,
        `${selContinue ? ">" : " "} CONTINUE  C${cp.cycle} W${cp.world}-${cp.stage} ${cpDef.name}`,
        W / 2,
        198,
        selContinue ? "#fff3b0" : "#7f9cc4",
        8,
        "center",
      );
      r(ctx, 42, 208, 236, 11, !selContinue ? "#14304a" : "#081226");
      r(ctx, 42, 208, 236, 1, !selContinue ? "#8fe8ff" : "#1d3a57");
      const newLabel = isTierUnlocked(titleTierKey, progressState)
        ? `NEW RUN  C${cycle} ${tierLabelForCycle(cycle)}`
        : `NEW RUN  ${tierLabelForCycle(cycle)} LOCKED`;
      txt(
        ctx,
        `${!selContinue ? ">" : " "} ${newLabel}`,
        W / 2,
        210,
        !selContinue
          ? isTierUnlocked(titleTierKey, progressState)
            ? "#fff3b0"
            : "#ff8a7a"
          : "#7f9cc4",
        7,
        "center",
      );
      txt(ctx, "PRESS A / START   UP / DOWN SELECT", W / 2, 223, promptCol, 7, "center");
      txt(ctx, "LEFT / RIGHT TIER", W / 2, 233, "#40558f", 7, "center");
    } else {
      const canStart = isTierUnlocked(titleTierKey, progressState);
      if (canStart) {
        txt(ctx, "PRESS A / START", W / 2 + 2, 203, "#2b0d08", 12, "center");
        txt(ctx, "PRESS A / START", W / 2, 201, promptCol, 12, "center");
      } else {
        txt(ctx, `${tierLabel} LOCKED - CLEAR PREVIOUS TIER`, W / 2, 201, "#ff8a7a", 9, "center");
      }
      txt(ctx, "LEFT / RIGHT SELECT TIER", W / 2, 217, "#7f9cc4", 7, "center");
      txt(ctx, "HELIOS DEFENSE GRID", W / 2, 230, "#40558f", 7, "center");
    }
  }

  function drawEndArt(ctx) {
    r(ctx, 0, 0, W, H, "#07101f");
    r(ctx, 0, 108, W, 48, "#101a30");
    r(ctx, 0, 156, W, 34, "#1c1a2c");
    r(ctx, 0, 190, W, 50, "#2a181e");

    for (let i = 0; i < 54; i += 1) {
      const sx = (i * 83 + 11) % W;
      const sy = (i * 47 + 5) % 140;
      const tw = (i * 5 + Math.floor(animTime * 2)) % 11 === 0;
      r(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, tw ? "#ffd166" : i % 4 === 0 ? "#4a66a8" : "#1b2948");
    }

    // Sunrise behind Helios Outpost.
    disc(ctx, 160, 250, 72, "#2e1214");
    disc(ctx, 160, 250, 58, "#6e2716");
    disc(ctx, 160, 250, 44, "#b84523");
    disc(ctx, 160, 250, 30, "#ffb347");
    disc(ctx, 160, 250, 16, "#fff3b0");

    // Outpost silhouette against the sunrise.
    r(ctx, 0, 218, W, 22, "#080e1d");
    r(ctx, 0, 218, W, 2, "#1d3a57");
    for (let i = 0; i < 5; i += 1) {
      const bx = 22 + i * 62;
      r(ctx, bx, 204, 20, 14, "#16243c");
      r(ctx, bx + 7, 196, 6, 10, "#223554");
      r(ctx, bx + 6, 192, 8, 4, "#2d486d");
      const lit = (Math.floor(animTime * 2) + i) % 3 !== 0;
      r(ctx, bx + 8, 199, 3, 3, lit ? "#ffd166" : "#7a3b20");
      r(ctx, bx + 2, 210, 4, 4, "#0d1934");
      r(ctx, bx + 14, 210, 4, 4, "#0d1934");
    }
    r(ctx, 140, 208, 40, 10, "#16243c");
    r(ctx, 156, 200, 8, 10, "#223554");
    const blink = Math.floor(animTime * 3) % 2 === 0;
    r(ctx, 159, 194, 2, 6, "#2d486d");
    r(ctx, 158, 192, 4, 3, blink ? "#ffd166" : "#7a3b20");

    // Victors fly on.
    const shipX = 238 + Math.sin(animTime * 1.4) * 12;
    const shipY = 176 + Math.sin(animTime * 2.2) * 4;
    r(ctx, shipX - 7, shipY + 2, 5, 3, "#2aa8d8");
    r(ctx, shipX + 2, shipY + 2, 5, 3, "#2aa8d8");
    r(ctx, shipX - 3, shipY - 4, 6, 9, "#9eeeff");
    r(ctx, shipX - 1, shipY - 7, 2, 4, "#ffffff");
    r(ctx, shipX - 1, shipY + 5, 2, 4, "#ffb347");
  }

  function renderWorld1Clear(ctx) {
    drawEndArt(ctx);

    txt(ctx, "HELIOS ENDURES", W / 2 + 2, 20, "#3a120c", 22, "center");
    txt(ctx, "HELIOS ENDURES", W / 2, 18, "#ffd166", 22, "center");
    txt(ctx, "CINDER CARRIER DESTROYED", W / 2, 46, "#8fe8ff", 10, "center");
    r(ctx, 72, 58, 176, 1, "#ff9f6b");

    txt(ctx, "The Cinder Swarm is broken above the Core Reactor.", W / 2, 67, "#dcecff", 9, "center");
    txt(ctx, "Mining crews return to the Dock Ring and Relay Belt.", W / 2, 81, "#dcecff", 9, "center");
    txt(ctx, "Helios Outpost burns bright once more.", W / 2, 95, "#dcecff", 9, "center");

    txt(ctx, `SCORE ${score}`, W / 2, 114, "#ffb347", 12, "center");
    txt(ctx, "WORLD 1 CLEAR - HELIOS PERIMETER HELD", W / 2, 131, "#7dffcf", 8, "center");
    txt(ctx, "EVACUATION ORDER: KESTREL CORRIDOR", W / 2, 145, "#dcecff", 8, "center");
    if (cycle > 1) {
      txt(ctx, `CYCLE ${cycle}`, W / 2, 156, "#ffd166", 8, "center");
    }
    const ready = WORLD_CLEAR_TIME - phaseTimer >= WORLD_CLEAR_SKIP_DELAY;
    const pulse = Math.floor(animTime * 2.5) % 2 === 0;
    txt(
      ctx,
      ready ? "A / B  DEPLOY TO W2-1" : "HELIOS HOLDING...",
      W / 2,
      170,
      ready ? (pulse ? "#fff3b0" : "#ffb347") : "#7f9cc4",
      9,
      "center",
    );
  }

  function renderWorld2Clear(ctx) {
    drawEndArt(ctx);
    txt(ctx, "KESTREL CORRIDOR OPEN", W / 2 + 2, 20, "#3a120c", 19, "center");
    txt(ctx, "KESTREL CORRIDOR OPEN", W / 2, 18, "#ffd166", 19, "center");
    txt(ctx, "CINDER BREAKER DESTROYED - EVACUATION COMPLETE", W / 2, 44, "#8fe8ff", 8, "center");
    r(ctx, 56, 56, 208, 1, "#ff9f6b");

    txt(ctx, "Cinder Breaker collapses and the tenders clear Lockjaw.", W / 2, 66, "#dcecff", 8, "center");
    txt(ctx, "Helios crews are safe; the road to Halcyon Yard is open.", W / 2, 79, "#dcecff", 8, "center");
    txt(ctx, "World 2 cleared - RECLAIM begins at Halcyon Yard.", W / 2, 92, "#ffd6a0", 8, "center");

    txt(ctx, `SCORE ${score}`, W / 2, 111, "#ffb347", 12, "center");
    txt(ctx, `EVACUEES SAVED ${evacueesSaved}/280`, W / 2, 128, "#7dffcf", 9, "center");
    txt(ctx, "WORLD 2 CLEAR - KESTREL CORRIDOR HELD", W / 2, 144, "#8fa9d6", 8, "center");
    if (cycle > 1) {
      txt(ctx, `CYCLE ${cycle}`, W / 2, 156, "#ffd166", 8, "center");
    }
    const ready = WORLD_CLEAR_TIME - phaseTimer >= WORLD_CLEAR_SKIP_DELAY;
    const pulse = Math.floor(animTime * 2.5) % 2 === 0;
    txt(
      ctx,
      ready ? "A / B  DEPLOY TO W3-1" : "EVACUATION COMPLETE...",
      W / 2,
      170,
      ready ? (pulse ? "#fff3b0" : "#ffb347") : "#7f9cc4",
      9,
      "center",
    );
  }

  function renderWorld3Clear(ctx) {
    renderPlayfield(ctx);
    const ready = WORLD_CLEAR_TIME - phaseTimer >= WORLD_CLEAR_SKIP_DELAY;
    const pulse = Math.floor(animTime * 2.5) % 2 === 0;
    drawCardPanel(ctx, 12, 64, 296, 132, "#ffd166");
    txt(ctx, "HALCYON YARD RECLAIMED", W / 2 + 1, 71, "#2b0d08", 16, "center");
    txt(ctx, "HALCYON YARD RECLAIMED", W / 2, 70, "#ffd166", 16, "center");
    txt(ctx, "CINDER HARVESTER SCRAPPED - FLEET REBUILT", W / 2, 90, "#7fe8d8", 8, "center");
    r(ctx, 48, 100, 224, 1, "#ff9f6b");
    txt(ctx, "The Harvester is scrap; Drydock and Foundry Line restart.", W / 2, 106, "#dcecff", 8, "center");
    txt(ctx, "New hulls roll off the line; Assayer Mk II is scrap.", W / 2, 118, "#dcecff", 8, "center");
    txt(ctx, "The Cinder Marshal waits beyond the yard at Cinder Forge.", W / 2, 130, "#dcecff", 8, "center");
    txt(ctx, `SCORE ${score}  EVAC ${evacueesSaved}`, W / 2, 146, "#ffb347", 9, "center");
    txt(ctx, "WORLD 3 CLEAR - NEXT: CINDER FORGE (DETER)", W / 2, 160, "#7dffcf", 8, "center");
    if (cycle > 1) {
      txt(ctx, `CYCLE ${cycle}`, W / 2, 171, "#ffd166", 8, "center");
    }
    txt(
      ctx,
      ready ? "A / B  DEPLOY TO W4-1" : "YARD RECLAIMED...",
      W / 2,
      180,
      ready ? (pulse ? "#fff3b0" : "#ffb347") : "#7f9cc4",
      8,
      "center",
    );
  }

  function renderWorldClear(ctx) {
    const cleared = Math.ceil(level / 3);
    if (cleared <= 1) renderWorld1Clear(ctx);
    else if (cleared === 2) renderWorld2Clear(ctx);
    else renderWorld3Clear(ctx);
  }

  function drawFinalArt(ctx) {
    r(ctx, 0, 0, W, H, "#070b18");
    r(ctx, 0, 104, W, 52, "#0e1428");
    r(ctx, 0, 156, W, 36, "#191a2c");
    r(ctx, 0, 192, W, 48, "#2a181e");
    for (let i = 0; i < 58; i += 1) {
      const sx = (i * 83 + 11) % W;
      const sy = (i * 47 + 5) % 140;
      const tw = (i * 5 + Math.floor(animTime * 2)) % 11 === 0;
      r(ctx, sx, sy, tw ? 2 : 1, tw ? 2 : 1, tw ? "#ffd166" : i % 4 === 0 ? "#4a66a8" : "#1b2948");
    }
    // Cooling forge silhouette far left.
    r(ctx, 20, 150, 76, 46, "#1c0b10");
    r(ctx, 34, 132, 12, 22, "#2a1014");
    r(ctx, 68, 126, 12, 30, "#2a1014");
    const cool = Math.floor(animTime * 3) % 2 === 0;
    r(ctx, 42, 164, 32, 12, cool ? "#5a2018" : "#3a1410");
    r(ctx, 50, 168, 16, 4, cool ? "#ff9f6b" : "#8f2a18");
    // Sunrise behind Helios Outpost.
    disc(ctx, 178, 252, 74, "#2e1214");
    disc(ctx, 178, 252, 58, "#6e2716");
    disc(ctx, 178, 252, 44, "#b84523");
    disc(ctx, 178, 252, 30, "#ffb347");
    disc(ctx, 178, 252, 16, "#fff3b0");
    // Outpost skyline.
    r(ctx, 0, 218, W, 22, "#080e1d");
    r(ctx, 0, 218, W, 2, "#1d3a57");
    for (let i = 0; i < 5; i += 1) {
      const bx = 112 + (i % 3) * 46;
      r(ctx, bx, 206, 20, 12, "#16243c");
      r(ctx, bx + 7, 198, 6, 10, "#223554");
      r(ctx, bx + 6, 194, 8, 4, "#2d486d");
      const lit = (Math.floor(animTime * 2) + i) % 3 !== 0;
      r(ctx, bx + 8, 201, 3, 3, lit ? "#ffd166" : "#7a3b20");
    }
    // Rebuilt fleet and interceptor flying home.
    const shipX = 244 + Math.sin(animTime * 1.4) * 12;
    const shipY = 176 + Math.sin(animTime * 2.2) * 4;
    r(ctx, shipX - 7, shipY + 2, 5, 3, "#2aa8d8");
    r(ctx, shipX + 2, shipY + 2, 5, 3, "#2aa8d8");
    r(ctx, shipX - 3, shipY - 4, 6, 9, "#9eeeff");
    r(ctx, shipX - 1, shipY - 7, 2, 4, "#ffffff");
    r(ctx, shipX - 1, shipY + 5, 2, 4, "#ffb347");
  }

  function renderWon(ctx) {
    drawFinalArt(ctx);

    txt(ctx, "HELIOS MANDATE COMPLETE", W / 2 + 2, 20, "#3a120c", 17, "center");
    txt(ctx, "HELIOS MANDATE COMPLETE", W / 2, 18, "#ffd166", 17, "center");
    txt(ctx, "FORGE HEART SILENCED - CINDER MARSHAL DEFEATED", W / 2, 42, "#8fe8ff", 8, "center");
    r(ctx, 52, 53, 216, 1, "#ff9f6b");

    txt(ctx, "The Cinder Forge goes dark; its requisition fleet is scrap.", W / 2, 62, "#dcecff", 8, "center");
    txt(ctx, "Halcyon Yard rebuilds; Helios and Kestrel crews head home.", W / 2, 74, "#dcecff", 8, "center");
    txt(ctx, `Evacuees saved: ${evacueesSaved}. The Helios line holds.`, W / 2, 86, "#ffd6a0", 8, "center");

    const next = nextCycle(cycle);
    const nextTune = cycleTuning(next);
    txt(ctx, `FINAL SCORE ${score}  HULL ${lives}`, W / 2, 103, "#ffb347", 11, "center");
    txt(ctx, `CYCLE ${cycle} COMPLETE  //  CAMPAIGN COMPLETE`, W / 2, 120, "#7dffcf", 8, "center");
    txt(ctx, `EVACUEES SAVED ${evacueesSaved}/280`, W / 2, 133, "#8fe8ff", 8, "center");
    txt(
      ctx,
      `NEXT CYCLE ${next}: ENEMY x${fmtMul(nextTune.enemyHpMul)}  BONUS x${fmtMul(nextTune.bonusMul)}  SCORE x${fmtMul(nextTune.scoreMul)}`,
      W / 2,
      150,
      "#ff9f6b",
      8,
      "center",
    );
    const pulse = Math.floor(animTime * 2.5) % 2 === 0;
    txt(
      ctx,
      `A / START  BEGIN CYCLE ${next}`,
      W / 2,
      170,
      pulse ? "#fff3b0" : "#ffb347",
      9,
      "center",
    );
  }

  function render(ctx, alpha) {
    void alpha;
    if (state === "title") {
      renderTitle(ctx);
      return;
    }
    if (state === "won") {
      renderWon(ctx);
      return;
    }
    if (phase === "worldclear") {
      renderWorldClear(ctx);
      return;
    }
    if (phase === "campaignclear") {
      renderPlayfield(ctx);
      drawCampaignCascade(ctx);
      drawCampaignClearCard(ctx);
      return;
    }
    if (phase === "clear") {
      renderPlayfield(ctx);
      drawStageClearCard(ctx);
      return;
    }
    renderPlayfieldShaken(ctx);
    if (state === "over") {
      drawOverPanel(ctx);
    }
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
    const tierKey = tierKeyForCycle(cycle);
    return {
      state,
      score,
      level,
      levels: LEVEL_COUNT,
      world,
      stage,
      cycle,
      tier: tierKey,
      tierKey,
      tierLabel: tierLabelForCycle(cycle),
      worldName: WORLD_NAMES[world] || WORLD_NAMES[1],
      stageName: cfg ? cfg.name : STAGE_DEFS[0].name,
      lives,
      time: Math.floor(runTime),
      label:
        state === "title"
          ? "HELIOS OUTPOST"
          : phase === "worldclear"
            ? `WORLD ${world} CLEAR`
            : phase === "campaignclear"
              ? `CYCLE ${cycle} COMPLETE`
              : phase === "clear"
                ? "STAGE CLEAR"
                : phase === "hit"
                  ? "INTERCEPTOR DOWN"
                  : phase === "dying"
                    ? "INTERCEPTOR LOST"
                    : `W${world}-${stage} ${cfg.name}`,
      message: state === "won" || state === "over" ? message : "",
      phase,
      evacueesSaved,
      enemyHpMul: tuning.enemyHpMul,
      pressureMul: tuning.pressureMul,
      bonusMul: tuning.bonusMul,
      scoreMul: tuning.scoreMul,
      verbReady:
        cfg.world === 4
          ? "surge"
          : cfg.world === 3
            ? "focus"
            : cfg.world === 2
              ? "ward"
              : null,
      surge: Math.floor(surge),
      surgeActive: surgeTimer > 0,
      checkpointAvailable: Boolean(
        state === "title"
          ? restoredCheckpoint
          : state === "won" || phase === "campaignclear"
            ? pendingNextCheckpoint
            : stageCheckpoint,
      ),
      effects: {
        rapid: Math.round(player.rapidTimer * 100) / 100,
        twin: Math.round(player.twinTimer * 100) / 100,
        shield: Math.round(player.shieldTimer * 100) / 100,
        x2: Math.round(player.x2Timer * 100) / 100,
      },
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
      updateGame(input, dt);
    },
    render,
    getState,
    getCheckpoint,
  };
}
