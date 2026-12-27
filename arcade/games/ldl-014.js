// LDL-014 Clocktower Climb
// Wave 3 full campaign: World 1 Lower Clocktower (Gearworks, Pendulum Hall,
// Bell Chamber), World 2 The Crownworks (Ratchet Gallery, Cogwright's Duel,
// Crown Dial), World 3 Escapement Heights (Windward Balcony, Piston Belfry,
// Storm Vane) and World 4 The Clockwork Core (Mainspring Deep, Furnace
// Gallery, Zenith Core). Courier Tock climbs gears, rides wind drafts, dodges
// piston hammers and spark orbits, and faces the Warden, rival Cogwright Vex,
// the Arch-Horologer, Ratchet-Marshal Halyard, the Tempest Governor,
// Forgemaster Kruz and the three-phase Zenith Engine. D-pad moves/climbs, A jumps,
// B Wind Dash (World 2+), X Chime Pulse (World 3+, optional mastery verb).
// Cycles scale durability, pressure, bonuses and score; checkpoints restore
// campaign progress. All mechanics, art, story and names are original.

import { BUTTON_BITS } from "../../shared/protocol.js";
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "../engine/constants.js";
import { createRng } from "../engine/rng.js";
import { clear, rect, text } from "../engine/draw.js";
import {
  cycleTuning,
  normalizeCycle,
  nextCycle,
  mixCycleSeed,
  MAX_CYCLE,
  TIERS,
  TIER_KEYS,
  emptyProgress,
  normalizeProgress,
  isTierUnlocked,
  ascendStartCycle,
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
const HUD_H = 26;
const MAX_LEVELS = 12;
const START_LIVES = 3;
const CHECKPOINT_VERSION = 1;

// Dramatic transition beat timings (seconds). Gameplay freezes during beats.
const HIT_BEAT_TIME = 0.72; // impact / life-loss callout before resume
const DEFEAT_BEAT_TIME = 1.75; // final defeat internal beat before "over"
const STAGE_CLEAR_TIME = 2.6; // stage clear card hold
const WORLD_CLEAR_TIME = 3.0; // World 1 clear story card hold
const COMPLETE_BEAT_TIME = 3.5; // campaign complete beat before "won"
const CLEAR_SKIP_DELAY = 0.4; // A/B skip allowed after this age
const COMPLETE_SKIP_DELAY = 0.8; // A/B skip allowed after this age

const WIND_DASH_SPEED = 236;
const WIND_DASH_TIME = 0.14;
const WIND_DASH_COOLDOWN = 0.95;

// World 3+ mastery verb: Chime Pulse (optional shockwave, never required).
const PULSE_TIME = 0.42;
const PULSE_COOLDOWN = 2.6;
const PULSE_RADIUS = 58;

const RUN_SPEED = 86;
const CLIMB_SPEED = 64;
const JUMP_SPEED = 205;
const GRAVITY = 600;
const MAX_FALL = 300;
const COYOTE_TIME = 0.07;
const JUMP_BUFFER = 0.11;
const HIT_INVULN = 1.6;
const HIT_STUN = 0.2;
const PLAYER_HALF_W = 4;
const PLAYER_H = 14;

// ---------------------------------------------------------------------------
// Input / draw / math helpers
// ---------------------------------------------------------------------------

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

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function drawSprite(ctx, rows, palette, x, y, scale = 1) {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    for (let c = 0; c < row.length; c++) {
      const col = palette[row[c]];
      if (!col) continue;
      rect(ctx, x + c * scale, y + r * scale, scale, scale, col);
    }
  }
}

function overlapPlayer(px, py, bx1, by1, bx2, by2) {
  return px + PLAYER_HALF_W > bx1 && px - PLAYER_HALF_W < bx2 && py > by1 && py - PLAYER_H < by2;
}

function circleHitsPlayer(px, py, cx, cy, radius) {
  const nx = clamp(cx, px - PLAYER_HALF_W, px + PLAYER_HALF_W);
  const ny = clamp(cy, py - PLAYER_H, py);
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy <= radius * radius;
}

function orbitPoints(o, t) {
  const pts = [];
  const count = Math.max(1, o.count || 1);
  for (let i = 0; i < count; i++) {
    const ang = (o.phase || 0) + t * o.speed + (i * Math.PI * 2) / count;
    pts.push({ x: o.cx + Math.cos(ang) * o.radius, y: o.cy + Math.sin(ang) * o.radius });
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Precomputed pixel art
// ---------------------------------------------------------------------------

const SPR_CLIMBER = [
  "...cccc...",
  "..cccccc..",
  "..cCCCCc..",
  "..ssssss..",
  "..sessse..",
  "..ssssss..",
  "...ssss...",
  "..rrrrrr..",
  ".tCCCCCCt.",
  ".tCCCCCCt.",
  "..CCCCCC..",
  "..CCCCCC..",
  "..pp..pp..",
  ".ppp..ppp.",
];
const PAL_CLIMBER = {
  c: "#2f8f7e",
  C: "#e7dcc0",
  s: "#eab98d",
  e: "#1b1712",
  r: "#e07a3f",
  t: "#c9b58f",
  p: "#4a3020",
};

// Green-tinted Tock palette for the title screen portrait.
const PAL_TOCK_TITLE = {
  ...PAL_CLIMBER,
  c: "#3fb39b",
  r: "#ff8a3f",
};

// Two-frame wind-up bat.
const SPR_BAT_A = [
  "w.......w",
  "ww.....ww",
  ".wwwwwww.",
  "..wWWWw..",
  "...www...",
];
const SPR_BAT_B = [
  ".........",
  "ww.....ww",
  ".wwwwwww.",
  "..wWWWw..",
  "..wwwww..",
];
const PAL_BAT = {
  w: "#8a72d6",
  W: "#ffd447",
};

// Wind-up sentry (12 x 13).
const SPR_SENTRY = [
  "....aa....",
  "...aAAa...",
  "..aAAAAa..",
  "..aEAAEa..",
  "..aAAAAa..",
  "...aaaa...",
  "..wwwwww..",
  ".wwWWWWww.",
  ".wwwwwwww.",
  "..ww..ww..",
  "..bb..bb..",
  "..bb..bb..",
  "..bb..bb..",
];
const PAL_SENTRY = {
  a: "#b8863e",
  A: "#f0c684",
  E: "#ff5a5a",
  w: "#5a4a8a",
  W: "#c9b8ff",
  b: "#3a2a1a",
};

function makeGearFrames(size, teeth) {
  const frames = [];
  const radius = (size - 1) / 2;
  for (let f = 0; f < 8; f++) {
    const rot = (f * ((Math.PI * 2) / teeth)) / 8;
    const rows = [];
    for (let py = -radius; py <= radius; py++) {
      let row = "";
      for (let px = -radius; px <= radius; px++) {
        const r = Math.hypot(px, py);
        const rn = r / radius;
        const a = Math.atan2(py, px) + rot;
        let ch = ".";
        if (rn <= 0.95) {
          if (rn > 0.6) ch = Math.cos(a * teeth) > -0.12 ? "b" : ".";
          else if (rn > 0.2) ch = Math.cos(a * 4) > 0.2 ? "b" : ".";
          else ch = "h";
        }
        row += ch;
      }
      rows.push(row);
    }
    frames.push(rows);
  }
  return frames;
}
const GEAR_FRAMES = makeGearFrames(17, 8);
const COG_FRAMES = makeGearFrames(9, 6);

// Dim clock face backdrop (generated once, no runtime randomness).
function makeClockFace() {
  const size = 23;
  const c = (size - 1) / 2;
  const rows = [];
  for (let y = 0; y < size; y++) {
    let row = "";
    for (let x = 0; x < size; x++) {
      const dx = x - c;
      const dy = y - c;
      const d = Math.hypot(dx, dy);
      let ch = ".";
      if (d <= 11.0) {
        if (d > 9.6) ch = "r";
        else if (d > 8.3 && d <= 9.6) ch = ".";
        else {
          ch = "f";
          const cardinal = (Math.abs(dx) < 0.7 && Math.abs(dy) > 5.6) || (Math.abs(dy) < 0.7 && Math.abs(dx) > 5.6);
          const diagonal =
            Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.6 && Math.abs(dx) > 4.6 && Math.abs(dx) < 6.2;
          if (cardinal || diagonal) ch = "t";
        }
      }
      row += ch;
    }
    rows.push(row);
  }
  return rows;
}
const CLOCK_FACE = makeClockFace();

// ---------------------------------------------------------------------------
// Palette + level definitions
// ---------------------------------------------------------------------------

const PALETTES = {
  1: {
    hudBg: "#130f1d",
    hudLine: "#3c2e57",
    hudHi: "#66528f",
    wall: ["#120e1c", "#151021", "#171226", "#1a142b"],
    seam: "#201830",
    seam2: "#1c152b",
    pillar: "#1d1528",
    pillarHi: "#2e213c",
    pillarCap: "#2a1f38",
    platform: {
      top: "#c9a26a",
      hi: "#f0c684",
      mid: "#8f5f32",
      low: "#5a3a20",
      dark: "#24160f",
      rail: "#3a4050",
      railDark: "#2a2f3a",
      bellTop: "#e0b35c",
      bellHi: "#fff1b8",
    },
    ladder: { side: "#8f5f32", hi: "#c48c52", rung: "#d6a25c", rungLo: "#8f5f32" },
    gearPal: { b: "#d2a144", h: "#ffe9a8" },
    cogPal: { b: "#e07a4a", h: "#ffd6a0" },
    pendulum: {
      arm: "#6a5a8a",
      armHi: "#a99cd6",
      bobPal: { b: "#9a78d6", h: "#f0e6ff" },
      mount: "#3b3056",
    },
    banner: { bg: "#1a1329", border: "#c9a26a", accent: "#ffd447", sub: "#c7b9e6" },
    accent: "#ffd447",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  2: {
    hudBg: "#071222",
    hudLine: "#1c3d5c",
    hudHi: "#3a7aa6",
    wall: ["#081426", "#0a182c", "#0c1c32", "#0f2038"],
    seam: "#132a44",
    seam2: "#0d2138",
    pillar: "#0b1a2e",
    pillarHi: "#1c3d5c",
    pillarCap: "#17314c",
    platform: {
      top: "#7fb3cc",
      hi: "#d7f1ff",
      mid: "#3e6a84",
      low: "#28475c",
      dark: "#142634",
      rail: "#243f55",
      railDark: "#182c3d",
      bellTop: "#e6c46a",
      bellHi: "#fff7d6",
    },
    ladder: { side: "#3f607a", hi: "#7fb3cc", rung: "#a8d6ea", rungLo: "#3f607a" },
    gearPal: { b: "#7c9fc0", h: "#d7f1ff" },
    cogPal: { b: "#6f8fb0", h: "#cfe6f7" },
    pendulum: {
      arm: "#3f6fa8",
      armHi: "#8fc7ef",
      bobPal: { b: "#9a78e6", h: "#f4ecff" },
      mount: "#243f55",
    },
    banner: { bg: "#0d1c30", border: "#7fb3cc", accent: "#8fe8ff", sub: "#b9d8ea" },
    accent: "#8fe8ff",
    accent2: "#ffd447",
    danger: "#ff8a6b",
  },
  3: {
    hudBg: "#180b13",
    hudLine: "#4a2438",
    hudHi: "#7a3a55",
    wall: ["#1a0d16", "#1f101b", "#241220", "#291524"],
    seam: "#321b2c",
    seam2: "#2b1626",
    pillar: "#20101c",
    pillarHi: "#4a2438",
    pillarCap: "#3a1c2c",
    platform: {
      top: "#b98b4e",
      hi: "#f5d28a",
      mid: "#7c5530",
      low: "#4a301c",
      dark: "#22140f",
      rail: "#5a3a4a",
      railDark: "#3a2432",
      bellTop: "#f0c152",
      bellHi: "#fff7d6",
    },
    ladder: { side: "#6b4a35", hi: "#a87a50", rung: "#c99a5e", rungLo: "#7a5636" },
    gearPal: { b: "#d2a144", h: "#ffe9a8" },
    cogPal: { b: "#ff9b5e", h: "#ffe0b0" },
    pendulum: {
      arm: "#6b3a55",
      armHi: "#c98a9e",
      bobPal: { b: "#c95858", h: "#ffe0d6" },
      mount: "#3a1c2c",
    },
    banner: { bg: "#24101c", border: "#c9a26a", accent: "#ffd447", sub: "#e6c9d2" },
    accent: "#ffd447",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  4: {
    hudBg: "#071a1b",
    hudLine: "#1b4a48",
    hudHi: "#3a8a82",
    wall: ["#081c1e", "#0a2224", "#0c282a", "#0f2f30"],
    seam: "#16403e",
    seam2: "#0e302e",
    pillar: "#0b2422",
    pillarHi: "#235c56",
    pillarCap: "#1c4a44",
    platform: {
      top: "#69c9b8",
      hi: "#d6fff5",
      mid: "#347a70",
      low: "#1f4c46",
      dark: "#0e2926",
      rail: "#265c56",
      railDark: "#173d39",
      bellTop: "#e8c26a",
      bellHi: "#fff5cc",
    },
    ladder: { side: "#2d6a60", hi: "#69c9b8", rung: "#9feadb", rungLo: "#2d6a60" },
    gearPal: { b: "#5fb8a8", h: "#d6fff5" },
    cogPal: { b: "#e8a85e", h: "#ffe3b0" },
    pendulum: {
      arm: "#2f6f7a",
      armHi: "#8fd8e0",
      bobPal: { b: "#e8c26a", h: "#fff5cc" },
      mount: "#1c4a44",
    },
    banner: { bg: "#0c2628", border: "#69c9b8", accent: "#ffe27a", sub: "#b8e8df" },
    accent: "#ffe27a",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  5: {
    hudBg: "#1a0f0a",
    hudLine: "#4e2c1c",
    hudHi: "#8a5230",
    wall: ["#1c100b", "#24150e", "#2c1910", "#341e14"],
    seam: "#44261a",
    seam2: "#382016",
    pillar: "#22130c",
    pillarHi: "#5c3522",
    pillarCap: "#482a1c",
    platform: {
      top: "#d6a05a",
      hi: "#ffe1a8",
      mid: "#96622f",
      low: "#5c3a1e",
      dark: "#2a170d",
      rail: "#6a4028",
      railDark: "#472a1a",
      bellTop: "#f0c152",
      bellHi: "#fff5cc",
    },
    ladder: { side: "#73462a", hi: "#c9905a", rung: "#e8b878", rungLo: "#7a5034" },
    gearPal: { b: "#e0a34c", h: "#fff0c0" },
    cogPal: { b: "#ff8a5e", h: "#ffe0c0" },
    pendulum: {
      arm: "#7a442a",
      armHi: "#d6a06a",
      bobPal: { b: "#e05e4e", h: "#ffe2d6" },
      mount: "#4a2a1c",
    },
    banner: { bg: "#2a170e", border: "#d6a05a", accent: "#ffd447", sub: "#f0d0b0" },
    accent: "#ffd447",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  6: {
    hudBg: "#1b1024",
    hudLine: "#4c2e62",
    hudHi: "#7f509c",
    wall: ["#1e112a", "#261636", "#2e1a40", "#381f4c"],
    seam: "#482a60",
    seam2: "#3a2050",
    pillar: "#24142f",
    pillarHi: "#6a4088",
    pillarCap: "#4e2c66",
    platform: {
      top: "#e0b06a",
      hi: "#fff0c8",
      mid: "#9a6a48",
      low: "#5e3e32",
      dark: "#2a1a24",
      rail: "#744a68",
      railDark: "#4e3050",
      bellTop: "#ffd66a",
      bellHi: "#fffbe0",
    },
    ladder: { side: "#7a4e68", hi: "#c98aa8", rung: "#f0b8c8", rungLo: "#8a5670" },
    gearPal: { b: "#e8a95e", h: "#fff0c8" },
    cogPal: { b: "#ff7e9a", h: "#ffd6e0" },
    pendulum: {
      arm: "#7a4a86",
      armHi: "#d9a0e8",
      bobPal: { b: "#ffd06a", h: "#fffbe0" },
      mount: "#4a2a5c",
    },
    banner: { bg: "#2a1838", border: "#e0b06a", accent: "#ffd66a", sub: "#e8cfd8" },
    accent: "#ffd66a",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  7: {
    hudBg: "#0d1228",
    hudLine: "#2c3c6e",
    hudHi: "#4d68a8",
    wall: ["#101630", "#151d3c", "#1a2448", "#202c54"],
    seam: "#2a3a68",
    seam2: "#1e2a50",
    pillar: "#131a36",
    pillarHi: "#3d5590",
    pillarCap: "#2a3e70",
    platform: {
      top: "#8fb8d6",
      hi: "#e6f7ff",
      mid: "#4a6f92",
      low: "#2c4864",
      dark: "#152436",
      rail: "#314e70",
      railDark: "#213650",
      bellTop: "#e8c26a",
      bellHi: "#fff7d6",
    },
    ladder: { side: "#3f6288", hi: "#8fb8d6", rung: "#c2e2f5", rungLo: "#3f6288" },
    gearPal: { b: "#7fa8c8", h: "#e6f7ff" },
    cogPal: { b: "#e0a85e", h: "#ffe3b0" },
    pendulum: {
      arm: "#3f6aa0",
      armHi: "#9fcdf0",
      bobPal: { b: "#b48ae6", h: "#f6efff" },
      mount: "#263e5e",
    },
    banner: { bg: "#121c3a", border: "#8fb8d6", accent: "#8fe8ff", sub: "#c2d8ee" },
    accent: "#8fe8ff",
    accent2: "#ffd86a",
    danger: "#ff8a6b",
  },
  8: {
    hudBg: "#14131f",
    hudLine: "#3e3a58",
    hudHi: "#6b638f",
    wall: ["#181724", "#1f1d2e", "#262338", "#2e2a42"],
    seam: "#3c3756",
    seam2: "#2c2842",
    pillar: "#1c1a2a",
    pillarHi: "#5a5478",
    pillarCap: "#423c60",
    platform: {
      top: "#b8a27c",
      hi: "#f5e8c8",
      mid: "#76664e",
      low: "#4c4034",
      dark: "#221c18",
      rail: "#554a68",
      railDark: "#3a3250",
      bellTop: "#e8c26a",
      bellHi: "#fff5cc",
    },
    ladder: { side: "#6a5c50", hi: "#b8a27c", rung: "#dccbaa", rungLo: "#6a5c50" },
    gearPal: { b: "#b8a27c", h: "#f5e8c8" },
    cogPal: { b: "#d98a5e", h: "#ffd9b0" },
    pendulum: {
      arm: "#5c547a",
      armHi: "#b0a6d6",
      bobPal: { b: "#d9a05e", h: "#fff0d0" },
      mount: "#3a3454",
    },
    banner: { bg: "#1e1b2e", border: "#b8a27c", accent: "#ffd86a", sub: "#d6cfe8" },
    accent: "#ffd86a",
    accent2: "#9fe8ff",
    danger: "#ff8a6b",
  },
  9: {
    hudBg: "#0e0b22",
    hudLine: "#3a2a6a",
    hudHi: "#6246a8",
    wall: ["#120e2a", "#19133a", "#21184a", "#2a1f5c"],
    seam: "#3e2f74",
    seam2: "#2c2160",
    pillar: "#17112e",
    pillarHi: "#5a44a0",
    pillarCap: "#402f78",
    platform: {
      top: "#a58ce0",
      hi: "#f0e6ff",
      mid: "#624e9c",
      low: "#3d306a",
      dark: "#171230",
      rail: "#4c3c88",
      railDark: "#352a62",
      bellTop: "#ffd66a",
      bellHi: "#fffbe0",
    },
    ladder: { side: "#4a3c88", hi: "#a58ce0", rung: "#d6c8ff", rungLo: "#4a3c88" },
    gearPal: { b: "#9c8ad6", h: "#f0e6ff" },
    cogPal: { b: "#ffd06a", h: "#fff3c8" },
    pendulum: {
      arm: "#5c46a8",
      armHi: "#c2aef5",
      bobPal: { b: "#ffd06a", h: "#fffbe0" },
      mount: "#34286a",
    },
    banner: { bg: "#1c1440", border: "#a58ce0", accent: "#ffe27a", sub: "#d6ccf5" },
    accent: "#ffe27a",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  10: {
    hudBg: "#1a0c0a",
    hudLine: "#55201a",
    hudHi: "#8a3a28",
    wall: ["#1c0e0c", "#261310", "#301712", "#3a1c15"],
    seam: "#4e241c",
    seam2: "#3a1a15",
    pillar: "#22100d",
    pillarHi: "#6a3324",
    pillarCap: "#4c2119",
    platform: {
      top: "#c98a52",
      hi: "#ffe0b0",
      mid: "#8a562e",
      low: "#5a361e",
      dark: "#26150c",
      rail: "#70422a",
      railDark: "#4a2a1a",
      bellTop: "#ffb84a",
      bellHi: "#fff0c8",
    },
    ladder: { side: "#744428", hi: "#c98a52", rung: "#e8b47a", rungLo: "#744428" },
    gearPal: { b: "#d9964e", h: "#ffe8b8" },
    cogPal: { b: "#ff7e4e", h: "#ffd0a8" },
    pendulum: {
      arm: "#8a3e2a",
      armHi: "#e09a6a",
      bobPal: { b: "#ff8a4e", h: "#ffe0c8" },
      mount: "#4e2218",
    },
    banner: { bg: "#2a140e", border: "#c98a52", accent: "#ffb84a", sub: "#f0d2b8" },
    accent: "#ffb84a",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  11: {
    hudBg: "#1c0d14",
    hudLine: "#5a2230",
    hudHi: "#963a48",
    wall: ["#1e0f16", "#28141c", "#331922", "#3e1f29"],
    seam: "#582834",
    seam2: "#421e29",
    pillar: "#241018",
    pillarHi: "#74323e",
    pillarCap: "#52212c",
    platform: {
      top: "#d69a62",
      hi: "#ffe6bc",
      mid: "#94582e",
      low: "#5e361e",
      dark: "#28140c",
      rail: "#7a4434",
      railDark: "#522c22",
      bellTop: "#ffc05a",
      bellHi: "#fff5d6",
    },
    ladder: { side: "#7a4832", hi: "#d69a62", rung: "#f0be8a", rungLo: "#7a4832" },
    gearPal: { b: "#c47c48", h: "#ffdfb0" },
    cogPal: { b: "#ff6e5e", h: "#ffc8b0" },
    pendulum: {
      arm: "#8e3a48",
      armHi: "#e696a2",
      bobPal: { b: "#ffc05a", h: "#fff5d6" },
      mount: "#4e202c",
    },
    banner: { bg: "#2c141e", border: "#d69a62", accent: "#ffc05a", sub: "#f0cfd4" },
    accent: "#ffc05a",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
  12: {
    hudBg: "#190b18",
    hudLine: "#5a2452",
    hudHi: "#8e3c82",
    wall: ["#1c0d1a", "#261222", "#31172c", "#3c1c36"],
    seam: "#5a2a50",
    seam2: "#441f3e",
    pillar: "#22101e",
    pillarHi: "#743264",
    pillarCap: "#54244a",
    platform: {
      top: "#e0b06a",
      hi: "#fff2cc",
      mid: "#9c6a3e",
      low: "#603e28",
      dark: "#2a1718",
      rail: "#764a58",
      railDark: "#503242",
      bellTop: "#ffd45a",
      bellHi: "#fffbe0",
    },
    ladder: { side: "#7a4a60", hi: "#e0b06a", rung: "#f5cfa0", rungLo: "#7a4a60" },
    gearPal: { b: "#e0b06a", h: "#fff2cc" },
    cogPal: { b: "#ff7aa8", h: "#ffd6e4" },
    pendulum: {
      arm: "#7e3a70",
      armHi: "#e2a0d8",
      bobPal: { b: "#ffd45a", h: "#fffbe0" },
      mount: "#4a2044",
    },
    banner: { bg: "#2c1430", border: "#e0b06a", accent: "#ffd45a", sub: "#eed2e6" },
    accent: "#ffd45a",
    accent2: "#8fe8ff",
    danger: "#ff8a6b",
  },
};

const LEVEL_DEFS = [
  {
    id: 1,
    world: 1,
    stage: 1,
    worldName: "LOWER CLOCKTOWER",
    stageName: "Gearworks",
    name: "Gearworks",
    kicker: "WORLD 1-1",
    subtitle: "Gears rumble below the great dial.",
    storyBeat: "Climb the old gearworks and pull the chime lever.",
    timeLimit: 60,
    startX: 44,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 24, x2: 146, top: 194, kind: "wood" },
      { x1: 172, x2: 304, top: 188, kind: "wood" },
      { x1: 206, x2: 304, top: 150, kind: "wood" },
      { x1: 150, x2: 244, top: 116, kind: "plank" },
      { x1: 34, x2: 132, top: 106, kind: "wood" },
      { x1: 74, x2: 196, top: 60, kind: "bell" },
    ],
    ladders: [
      { x: 72, y1: 194, y2: 230 },
      { x: 282, y1: 150, y2: 188 },
      { x: 222, y1: 116, y2: 150 },
      { x: 92, y1: 60, y2: 106 },
    ],
    gears: [
      { x1: 94, x2: 134, y: 186, speed: 34, dir: 1, offset: 0 },
      { x1: 238, x2: 270, y: 142, speed: 42, dir: -1, offset: 0.4 },
      { x1: 168, x2: 206, y: 108, speed: 38, dir: 1, offset: 0.7 },
    ],
    movers: [],
    pendulums: [],
    sentries: [],
    bats: [],
    cogs: {
      timer: 1.9,
      interval: 2.3,
      jitter: 0.5,
      cols: [44, 100, 156, 212, 268],
      speed: 82,
    },
    lightning: null,
    springTraps: [],
    boss: null,
    goal: { type: "bell", x: 150, y: 60, label: "Chime Lever" },
    pickups: [
      { kind: "token", x: 70, y: 221 },
      { kind: "spring", x: 144, y: 221 },
      { kind: "token", x: 108, y: 185 },
      { kind: "key", x: 134, y: 185 },
      { kind: "token", x: 198, y: 179 },
      { kind: "shield", x: 296, y: 179 },
      { kind: "token", x: 210, y: 141 },
      { kind: "token", x: 236, y: 107 },
      { kind: "token", x: 48, y: 97 },
      { kind: "token", x: 172, y: 51 },
    ],
  },
  {
    id: 2,
    world: 1,
    stage: 2,
    worldName: "LOWER CLOCKTOWER",
    stageName: "Pendulum Hall",
    name: "Pendulum Hall",
    kicker: "WORLD 1-2",
    subtitle: "Great pendulums scythe the midnight air.",
    storyBeat: "Time the swings, ride the gear lifts, and silence the hall.",
    timeLimit: 75,
    startX: 34,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 18, x2: 118, top: 196, kind: "wood" },
      { x1: 150, x2: 238, top: 184, kind: "iron" },
      { x1: 270, x2: 312, top: 168, kind: "iron" },
      { x1: 104, x2: 206, top: 142, kind: "wood" },
      { x1: 148, x2: 224, top: 102, kind: "iron" },
      { x1: 40, x2: 124, top: 94, kind: "wood" },
      { x1: 52, x2: 164, top: 62, kind: "wood" },
      { x1: 236, x2: 304, top: 58, kind: "bell" },
    ],
    ladders: [
      { x: 62, y1: 196, y2: 230 },
      { x: 172, y1: 102, y2: 142 },
      { x: 82, y1: 62, y2: 94 },
    ],
    gears: [],
    movers: [
      { axis: "x", kind: "gear", x: 226, y: 142, w: 44, min: 196, max: 226, speed: 28, dir: -1 },
      { axis: "x", kind: "gear", x: 180, y: 58, w: 36, min: 176, max: 192, speed: 24, dir: 1 },
    ],
    pendulums: [
      { ax: 196, ay: 76, length: 104, maxAngle: 0.6, omega: 2.0, phase: 0, r: 8.5 },
      { ax: 150, ay: 44, length: 86, maxAngle: 0.56, omega: 1.7, phase: 1.2, r: 8.5 },
    ],
    sentries: [
      { x1: 162, x2: 224, top: 184, speed: 30, startX: 205, dir: -1 },
      { x1: 118, x2: 164, top: 142, speed: 32, startX: 140, dir: 1 },
    ],
    bats: [
      { baseX: 196, baseY: 154, rangeX: 66, ampY: 16, speed: 1.3, phase: 0 },
      { baseX: 142, baseY: 80, rangeX: 54, ampY: 12, speed: 1.7, phase: 2.1 },
    ],
    cogs: {
      timer: 2.8,
      interval: 3.4,
      jitter: 0.6,
      cols: [40, 100, 170, 240, 292],
      speed: 86,
    },
    lightning: null,
    springTraps: [],
    boss: null,
    goal: { type: "bell", x: 274, y: 58, label: "Hall Chime" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 108, y: 221 },
      { kind: "token", x: 88, y: 187 },
      { kind: "token", x: 168, y: 175 },
      { kind: "key", x: 192, y: 175 },
      { kind: "shield", x: 228, y: 175 },
      { kind: "shoes", x: 292, y: 159 },
      { kind: "token", x: 116, y: 133 },
      { kind: "x2", x: 188, y: 133 },
      { kind: "token", x: 202, y: 93 },
      { kind: "token", x: 58, y: 85 },
      { kind: "spring", x: 106, y: 85 },
      { kind: "token", x: 76, y: 53 },
      { kind: "token", x: 144, y: 53 },
      { kind: "token", x: 250, y: 49 },
      { kind: "key", x: 292, y: 49 },
    ],
  },
  {
    id: 3,
    world: 1,
    stage: 3,
    worldName: "LOWER CLOCKTOWER",
    stageName: "Bell Chamber",
    name: "Bell Chamber",
    kicker: "WORLD 1-3",
    subtitle: "The clockwork Warden wakes beneath the final bell.",
    storyBeat: "Stomp the Warden's glowing core, ring the Great Bell, stop midnight.",
    timeLimit: 95,
    startX: 30,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 18, x2: 112, top: 198, kind: "iron" },
      { x1: 152, x2: 296, top: 188, kind: "iron" },
      { x1: 232, x2: 300, top: 156, kind: "iron" },
      { x1: 130, x2: 216, top: 138, kind: "wood" },
      { x1: 28, x2: 116, top: 116, kind: "wood" },
      { x1: 36, x2: 144, top: 92, kind: "iron" },
      { x1: 168, x2: 308, top: 88, kind: "bell" },
    ],
    ladders: [
      { x: 60, y1: 198, y2: 230 },
      { x: 264, y1: 156, y2: 188 },
      { x: 68, y1: 92, y2: 116 },
    ],
    gears: [],
    movers: [],
    pendulums: [],
    sentries: [{ x1: 170, x2: 220, top: 188, speed: 34, startX: 200, dir: -1 }],
    bats: [
      { baseX: 200, baseY: 158, rangeX: 58, ampY: 14, speed: 1.6, phase: 0.4 },
      { baseX: 122, baseY: 72, rangeX: 46, ampY: 12, speed: 1.9, phase: 2.2 },
    ],
    cogs: null,
    lightning: {
      cols: [48, 104, 180, 232, 286],
      interval: 1.7,
      jitter: 0.5,
      warn: 0.55,
      active: 0.18,
      start: 1.4,
    },
    springTraps: [
      { x: 306, y: 74, dir: -1, range: 26, cycle: 2.2, phase: 0 },
      { x: 304, y: 146, dir: -1, range: 22, cycle: 2.6, phase: 0.4 },
      { x: 308, y: 220, dir: -1, range: 24, cycle: 2.5, phase: 0.2 },
    ],
    boss: { x: 244, y: 88, minX: 198, maxX: 270, speed: 28, hp: 3, height: 30, name: "WARDEN" },
    goal: { type: "finalBell", x: 276, y: 88, label: "Great Bell" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 86, y: 221 },
      { kind: "token", x: 44, y: 189 },
      { kind: "shoes", x: 96, y: 189 },
      { kind: "shield", x: 162, y: 179 },
      { kind: "token", x: 184, y: 179 },
      { kind: "key", x: 288, y: 179 },
      { kind: "token", x: 246, y: 147 },
      { kind: "token", x: 146, y: 129 },
      { kind: "x2", x: 200, y: 129 },
      { kind: "token", x: 46, y: 107 },
      { kind: "key", x: 96, y: 107 },
      { kind: "spring", x: 52, y: 83 },
      { kind: "shield", x: 88, y: 83 },
      { kind: "token", x: 124, y: 83 },
      { kind: "token", x: 188, y: 79 },
      { kind: "token", x: 272, y: 79 },
    ],
  },
  {
    id: 4,
    world: 2,
    stage: 1,
    worldName: "THE CROWNWORKS",
    stageName: "Ratchet Gallery",
    name: "Ratchet Gallery",
    kicker: "WORLD 2-1",
    subtitle: "Above the bell, the Crownworks turns against the city.",
    storyBeat: "Learn Wind Dash: tap B for a quick burst across gear gaps.",
    tip: "B: WIND DASH - QUICK BURST ACROSS GAPS / HAZARDS",
    timeLimit: 70,
    startX: 34,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 20, x2: 140, top: 198, kind: "iron" },
      { x1: 150, x2: 300, top: 190, kind: "wood" },
      { x1: 120, x2: 230, top: 158, kind: "iron" },
      { x1: 28, x2: 132, top: 126, kind: "wood" },
      { x1: 110, x2: 214, top: 92, kind: "wood" },
      { x1: 196, x2: 312, top: 84, kind: "bell" },
    ],
    ladders: [
      { x: 52, y1: 198, y2: 230 },
      { x: 190, y1: 158, y2: 190 },
      { x: 124, y1: 126, y2: 158 },
      { x: 114, y1: 92, y2: 126 },
      { x: 204, y1: 84, y2: 92 },
    ],
    gears: [
      { x1: 210, x2: 264, y: 182, speed: 24, dir: -1, offset: 0.5 },
      { x1: 144, x2: 184, y: 150, speed: 26, dir: 1, offset: 0.3 },
    ],
    movers: [
      { axis: "y", kind: "gear", x: 236, y: 118, w: 40, min: 96, max: 150, speed: 22, dir: -1 },
    ],
    pendulums: [],
    sentries: [
      { x1: 130, x2: 190, top: 92, speed: 24, startX: 176, dir: -1 },
    ],
    bats: [
      { baseX: 184, baseY: 136, rangeX: 34, ampY: 10, speed: 1.2, phase: 0.4 },
    ],
    cogs: {
      timer: 3.0,
      interval: 3.2,
      jitter: 0.5,
      cols: [44, 100, 156, 212, 268],
      speed: 72,
    },
    lightning: null,
    springTraps: [],
    boss: null,
    rival: null,
    goal: { type: "bell", x: 286, y: 84, label: "Gallery Chime" },
    pickups: [
      { kind: "token", x: 66, y: 221 },
      { kind: "spring", x: 96, y: 221 },
      { kind: "token", x: 36, y: 189 },
      { kind: "token", x: 160, y: 181 },
      { kind: "key", x: 248, y: 181 },
      { kind: "shield", x: 292, y: 181 },
      { kind: "token", x: 134, y: 149 },
      { kind: "x2", x: 174, y: 149 },
      { kind: "token", x: 44, y: 117 },
      { kind: "shoes", x: 88, y: 117 },
      { kind: "token", x: 130, y: 83 },
      { kind: "token", x: 188, y: 83 },
      { kind: "shield", x: 232, y: 75 },
      { kind: "token", x: 266, y: 75 },
      { kind: "key", x: 300, y: 75 },
    ],
  },
  {
    id: 5,
    world: 2,
    stage: 2,
    worldName: "THE CROWNWORKS",
    stageName: "Cogwright's Duel",
    name: "Cogwright's Duel",
    kicker: "WORLD 2-2",
    subtitle: "Rival Cogwright Vex bars the ascent.",
    storyBeat: "Stomp Vex from above, break his grip on the gallery, and climb on.",
    timeLimit: 85,
    startX: 32,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 16, x2: 112, top: 194, kind: "wood" },
      { x1: 150, x2: 260, top: 190, kind: "iron" },
      { x1: 80, x2: 192, top: 154, kind: "wood" },
      { x1: 96, x2: 200, top: 124, kind: "iron" },
      { x1: 28, x2: 120, top: 96, kind: "wood" },
      { x1: 248, x2: 312, top: 164, kind: "iron" },
      { x1: 214, x2: 306, top: 126, kind: "wood" },
      { x1: 196, x2: 280, top: 100, kind: "iron" },
      { x1: 214, x2: 308, top: 72, kind: "bell" },
    ],
    ladders: [
      { x: 48, y1: 194, y2: 230 },
      { x: 92, y1: 154, y2: 194 },
      { x: 112, y1: 124, y2: 154 },
      { x: 108, y1: 96, y2: 124 },
      { x: 176, y1: 154, y2: 190 },
      { x: 230, y1: 190, y2: 230 },
      { x: 254, y1: 164, y2: 190 },
      { x: 286, y1: 126, y2: 164 },
      { x: 230, y1: 100, y2: 126 },
      { x: 250, y1: 72, y2: 100 },
    ],
    gears: [
      { x1: 190, x2: 244, y: 182, speed: 30, dir: 1, offset: 0.15 },
      { x1: 140, x2: 184, y: 146, speed: 28, dir: -1, offset: 0.4 },
      { x1: 262, x2: 296, y: 156, speed: 26, dir: 1, offset: 0.6 },
    ],
    movers: [
      { axis: "x", kind: "gear", x: 258, y: 158, w: 36, min: 246, max: 268, speed: 22, dir: -1 },
    ],
    pendulums: [
      { ax: 160, ay: 56, length: 74, maxAngle: 0.48, omega: 1.6, phase: 0.8, r: 7.5 },
    ],
    sentries: [
      { x1: 162, x2: 238, top: 190, speed: 26, startX: 220, dir: -1 },
    ],
    bats: [
      { baseX: 150, baseY: 112, rangeX: 42, ampY: 10, speed: 1.5, phase: 1.1 },
    ],
    cogs: {
      timer: 2.8,
      interval: 2.8,
      jitter: 0.6,
      cols: [40, 96, 152, 208, 264, 300],
      speed: 82,
    },
    lightning: null,
    springTraps: [
      { x: 310, y: 216, dir: -1, range: 24, cycle: 2.6, phase: 0.2 },
    ],
    boss: null,
    rival: {
      x: 190,
      y: 230,
      minX: 140,
      maxX: 286,
      speed: 32,
      hp: 4,
      height: 26,
      width: 16,
      name: "COGWRIGHT VEX",
    },
    goal: { type: "bell", x: 264, y: 72, label: "Cogwright's Mark", requiresRival: true },
    pickups: [
      { kind: "token", x: 40, y: 221 },
      { kind: "spring", x: 80, y: 221 },
      { kind: "token", x: 30, y: 185 },
      { kind: "shield", x: 84, y: 185 },
      { kind: "token", x: 164, y: 181 },
      { kind: "key", x: 228, y: 181 },
      { kind: "shoes", x: 280, y: 155 },
      { kind: "token", x: 104, y: 145 },
      { kind: "x2", x: 160, y: 145 },
      { kind: "token", x: 132, y: 115 },
      { kind: "token", x: 182, y: 115 },
      { kind: "token", x: 50, y: 87 },
      { kind: "spring", x: 96, y: 87 },
      { kind: "shield", x: 230, y: 116 },
      { kind: "token", x: 264, y: 91 },
      { kind: "token", x: 286, y: 91 },
      { kind: "token", x: 244, y: 63 },
      { kind: "key", x: 292, y: 63 },
    ],
  },
  {
    id: 6,
    world: 2,
    stage: 3,
    worldName: "THE CROWNWORKS",
    stageName: "Crown Dial",
    name: "Crown Dial",
    kicker: "WORLD 2-3",
    subtitle: "The Arch-Horologer winds the city toward a second midnight.",
    storyBeat: "Shatter the Arch-Horologer's core, seize the Crown Escapement, and reset time.",
    timeLimit: 100,
    startX: 30,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 16, x2: 118, top: 198, kind: "iron" },
      { x1: 140, x2: 280, top: 188, kind: "iron" },
      { x1: 232, x2: 312, top: 156, kind: "wood" },
      { x1: 120, x2: 214, top: 132, kind: "iron" },
      { x1: 28, x2: 112, top: 108, kind: "wood" },
      { x1: 150, x2: 260, top: 100, kind: "iron" },
      { x1: 36, x2: 136, top: 76, kind: "wood" },
      { x1: 196, x2: 312, top: 68, kind: "bell" },
    ],
    ladders: [
      { x: 56, y1: 198, y2: 230 },
      { x: 264, y1: 156, y2: 188 },
      { x: 180, y1: 132, y2: 188 },
      { x: 64, y1: 108, y2: 198 },
      { x: 100, y1: 76, y2: 108 },
      { x: 210, y1: 100, y2: 132 },
      { x: 228, y1: 68, y2: 100 },
    ],
    gears: [
      { x1: 210, x2: 252, y: 180, speed: 30, dir: 1, offset: 0.2 },
      { x1: 130, x2: 164, y: 124, speed: 28, dir: -1, offset: 0.5 },
    ],
    movers: [],
    pendulums: [
      { ax: 112, ay: 52, length: 82, maxAngle: 0.52, omega: 1.8, phase: 0.5, r: 8 },
      { ax: 236, ay: 48, length: 70, maxAngle: 0.5, omega: 2.0, phase: 1.7, r: 7.5 },
    ],
    sentries: [
      { x1: 158, x2: 236, top: 188, speed: 30, startX: 206, dir: -1 },
    ],
    bats: [
      { baseX: 180, baseY: 146, rangeX: 48, ampY: 12, speed: 1.7, phase: 0.3 },
      { baseX: 96, baseY: 62, rangeX: 40, ampY: 10, speed: 1.9, phase: 2.0 },
    ],
    cogs: {
      timer: 2.6,
      interval: 2.5,
      jitter: 0.5,
      cols: [44, 104, 164, 224, 284],
      speed: 88,
    },
    lightning: {
      cols: [44, 96, 168, 224, 286],
      interval: 1.8,
      jitter: 0.5,
      warn: 0.55,
      active: 0.17,
      start: 1.5,
    },
    springTraps: [
      { x: 312, y: 216, dir: -1, range: 24, cycle: 2.4, phase: 0 },
      { x: 312, y: 146, dir: -1, range: 22, cycle: 2.6, phase: 0.3 },
    ],
    boss: {
      x: 236,
      y: 68,
      minX: 206,
      maxX: 278,
      speed: 30,
      hp: 5,
      height: 30,
      name: "ARCH-HOROLOGER",
    },
    rival: null,
    goal: { type: "finalBell", x: 294, y: 68, label: "Crown Dial" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 86, y: 221 },
      { kind: "token", x: 40, y: 189 },
      { kind: "shoes", x: 96, y: 189 },
      { kind: "shield", x: 164, y: 179 },
      { kind: "token", x: 194, y: 179 },
      { kind: "key", x: 268, y: 179 },
      { kind: "token", x: 250, y: 147 },
      { kind: "token", x: 140, y: 123 },
      { kind: "x2", x: 198, y: 123 },
      { kind: "token", x: 48, y: 99 },
      { kind: "spring", x: 82, y: 99 },
      { kind: "token", x: 170, y: 91 },
      { kind: "key", x: 240, y: 91 },
      { kind: "token", x: 56, y: 67 },
      { kind: "shield", x: 104, y: 67 },
      { kind: "token", x: 126, y: 67 },
      { kind: "token", x: 284, y: 59 },
      { kind: "key", x: 302, y: 59 },
    ],
  },
  {
    id: 7,
    world: 3,
    stage: 1,
    worldName: "ESCAPEMENT HEIGHTS",
    stageName: "Windward Balcony",
    name: "Windward Balcony",
    kicker: "WORLD 3-1",
    subtitle: "Storm winds rake the high balconies.",
    storyBeat: "Learn Chime Pulse, ride the drafts, and ring the balcony bell.",
    tip: "X: CHIME PULSE - CLEAR COGS, STUN SENTRIES",
    timeLimit: 75,
    startX: 30,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 24, x2: 128, top: 198, kind: "wood" },
      { x1: 150, x2: 296, top: 190, kind: "iron" },
      { x1: 176, x2: 304, top: 154, kind: "iron" },
      { x1: 88, x2: 204, top: 146, kind: "wood" },
      { x1: 24, x2: 124, top: 114, kind: "wood" },
      { x1: 140, x2: 252, top: 100, kind: "iron" },
      { x1: 218, x2: 314, top: 62, kind: "bell" },
    ],
    ladders: [
      { x: 64, y1: 198, y2: 230 },
      { x: 188, y1: 190, y2: 230 },
      { x: 262, y1: 154, y2: 190 },
      { x: 170, y1: 146, y2: 190 },
      { x: 62, y1: 114, y2: 198 },
      { x: 160, y1: 100, y2: 146 },
      { x: 240, y1: 62, y2: 100 },
    ],
    gears: [
      { x1: 196, x2: 252, y: 138, speed: 28, dir: 1, offset: 0.3 },
      { x1: 156, x2: 220, y: 182, speed: 26, dir: -1, offset: 0.6 },
      { x1: 180, x2: 236, y: 92, speed: 22, dir: 1, offset: 0.1 },
    ],
    movers: [],
    pendulums: [],
    sentries: [{ x1: 190, x2: 270, top: 190, speed: 24, startX: 252, dir: -1 }],
    bats: [{ baseX: 160, baseY: 116, rangeX: 40, ampY: 10, speed: 1.4, phase: 0.5 }],
    cogs: null,
    lightning: null,
    springTraps: [],
    drafts: [
      { x1: 156, x2: 296, y1: 118, y2: 190, dir: -1, force: 38, cycle: 3.6, phase: 0.4, kind: "push" },
      { x1: 294, x2: 318, y1: 80, y2: 180, force: 130, cycle: 3.0, phase: 0, kind: "up" },
    ],
    pistons: [
      { x: 228, topY: 88, len: 64, cycle: 3.4, phase: 0, width: 20 },
      { x: 204, topY: 40, len: 60, cycle: 3.2, phase: 0.6, width: 20 },
    ],
    orbits: [],
    boss: null,
    rival: null,
    goal: { type: "bell", x: 284, y: 62, label: "Balcony Chime" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 98, y: 221 },
      { kind: "token", x: 44, y: 189 },
      { kind: "shoes", x: 100, y: 189 },
      { kind: "token", x: 172, y: 181 },
      { kind: "key", x: 206, y: 181 },
      { kind: "shield", x: 286, y: 181 },
      { kind: "token", x: 250, y: 145 },
      { kind: "token", x: 150, y: 137 },
      { kind: "x2", x: 186, y: 137 },
      { kind: "token", x: 46, y: 105 },
      { kind: "spring", x: 96, y: 105 },
      { kind: "token", x: 160, y: 91 },
      { kind: "shield", x: 214, y: 91 },
      { kind: "token", x: 250, y: 53 },
      { kind: "key", x: 298, y: 53 },
    ],
  },
  {
    id: 8,
    world: 3,
    stage: 2,
    worldName: "ESCAPEMENT HEIGHTS",
    stageName: "Piston Belfry",
    name: "Piston Belfry",
    kicker: "WORLD 3-2",
    subtitle: "Halyard's piston hammers pound the belfry.",
    storyBeat: "Stomp Ratchet-Marshal Halyard and claim the belfry mark.",
    timeLimit: 90,
    startX: 32,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 18, x2: 116, top: 196, kind: "wood" },
      { x1: 140, x2: 286, top: 188, kind: "iron" },
      { x1: 250, x2: 314, top: 158, kind: "iron" },
      { x1: 90, x2: 198, top: 150, kind: "wood" },
      { x1: 22, x2: 118, top: 120, kind: "wood" },
      { x1: 140, x2: 252, top: 96, kind: "iron" },
      { x1: 196, x2: 312, top: 66, kind: "bell" },
    ],
    ladders: [
      { x: 52, y1: 196, y2: 230 },
      { x: 160, y1: 188, y2: 230 },
      { x: 276, y1: 158, y2: 188 },
      { x: 154, y1: 150, y2: 188 },
      { x: 64, y1: 120, y2: 196 },
      { x: 160, y1: 96, y2: 150 },
      { x: 232, y1: 66, y2: 96 },
    ],
    gears: [
      { x1: 160, x2: 230, y: 180, speed: 30, dir: -1, offset: 0.3 },
      { x1: 250, x2: 294, y: 150, speed: 26, dir: 1, offset: 0.5 },
      { x1: 110, x2: 174, y: 142, speed: 24, dir: 1, offset: 0.2 },
    ],
    movers: [
      { axis: "x", kind: "gear", x: 120, y: 172, w: 32, min: 112, max: 136, speed: 20, dir: 1 },
    ],
    pendulums: [],
    sentries: [
      { x1: 176, x2: 260, top: 188, speed: 28, startX: 244, dir: -1 },
      { x1: 104, x2: 170, top: 150, speed: 26, startX: 116, dir: 1 },
    ],
    bats: [{ baseX: 200, baseY: 106, rangeX: 38, ampY: 10, speed: 1.6, phase: 0.4 }],
    cogs: {
      timer: 2.6,
      interval: 2.8,
      jitter: 0.6,
      cols: [40, 96, 156, 212, 268, 296],
      speed: 82,
    },
    lightning: null,
    springTraps: [{ x: 312, y: 220, dir: -1, range: 24, cycle: 2.6, phase: 0.2 }],
    drafts: [
      { x1: 288, x2: 318, y1: 120, y2: 190, force: 130, cycle: 3.2, phase: 0.5, kind: "up" },
    ],
    pistons: [
      { x: 222, topY: 126, len: 60, cycle: 3.6, phase: 0.2, width: 20 },
      { x: 70, topY: 130, len: 64, cycle: 3.2, phase: 1.3, width: 20 },
      { x: 182, topY: 40, len: 54, cycle: 3.0, phase: 0.7, width: 20 },
    ],
    orbits: [],
    boss: null,
    rival: {
      x: 200,
      y: 230,
      minX: 120,
      maxX: 286,
      speed: 34,
      hp: 5,
      height: 26,
      width: 16,
      name: "RATCHET-MARSHAL HALYARD",
      variant: "halyard",
    },
    goal: { type: "bell", x: 284, y: 66, label: "Belfry Mark", requiresRival: true },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 88, y: 221 },
      { kind: "token", x: 34, y: 187 },
      { kind: "shield", x: 96, y: 187 },
      { kind: "token", x: 168, y: 179 },
      { kind: "key", x: 238, y: 179 },
      { kind: "shoes", x: 288, y: 149 },
      { kind: "token", x: 110, y: 141 },
      { kind: "x2", x: 172, y: 141 },
      { kind: "token", x: 44, y: 111 },
      { kind: "spring", x: 96, y: 111 },
      { kind: "token", x: 160, y: 87 },
      { kind: "shield", x: 226, y: 87 },
      { kind: "token", x: 216, y: 57 },
      { kind: "token", x: 258, y: 57 },
      { kind: "key", x: 298, y: 57 },
    ],
  },
  {
    id: 9,
    world: 3,
    stage: 3,
    worldName: "ESCAPEMENT HEIGHTS",
    stageName: "Storm Vane",
    name: "Storm Vane",
    kicker: "WORLD 3-3",
    subtitle: "The Tempest Governor rides the lightning.",
    storyBeat: "Shatter the Governor's storm core and steady the vane.",
    timeLimit: 100,
    startX: 30,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 14, x2: 112, top: 198, kind: "iron" },
      { x1: 146, x2: 292, top: 188, kind: "iron" },
      { x1: 236, x2: 314, top: 158, kind: "wood" },
      { x1: 120, x2: 218, top: 136, kind: "iron" },
      { x1: 28, x2: 114, top: 112, kind: "wood" },
      { x1: 148, x2: 252, top: 96, kind: "iron" },
      { x1: 214, x2: 314, top: 66, kind: "bell" },
    ],
    ladders: [
      { x: 58, y1: 198, y2: 230 },
      { x: 170, y1: 188, y2: 230 },
      { x: 280, y1: 158, y2: 188 },
      { x: 186, y1: 136, y2: 188 },
      { x: 70, y1: 112, y2: 198 },
      { x: 176, y1: 96, y2: 136 },
      { x: 240, y1: 66, y2: 96 },
    ],
    gears: [
      { x1: 150, x2: 206, y: 180, speed: 28, dir: 1, offset: 0.2 },
      { x1: 138, x2: 180, y: 90, speed: 26, dir: -1, offset: 0.5 },
    ],
    movers: [],
    pendulums: [],
    sentries: [{ x1: 160, x2: 230, top: 188, speed: 30, startX: 214, dir: -1 }],
    bats: [
      { baseX: 180, baseY: 150, rangeX: 44, ampY: 12, speed: 1.8, phase: 0.4 },
      { baseX: 100, baseY: 74, rangeX: 36, ampY: 10, speed: 2.0, phase: 2.0 },
    ],
    cogs: {
      timer: 2.4,
      interval: 2.5,
      jitter: 0.5,
      cols: [44, 100, 164, 224, 286],
      speed: 86,
    },
    lightning: {
      cols: [44, 96, 166, 232, 286],
      interval: 1.9,
      jitter: 0.5,
      warn: 0.55,
      active: 0.17,
      start: 1.5,
    },
    springTraps: [
      { x: 312, y: 148, dir: -1, range: 22, cycle: 2.6, phase: 0.2 },
      { x: 312, y: 222, dir: -1, range: 24, cycle: 2.4, phase: 0 },
    ],
    drafts: [
      { x1: 120, x2: 292, y1: 120, y2: 190, dir: -1, force: 40, cycle: 3.8, phase: 0.2, kind: "push" },
    ],
    pistons: [
      { x: 96, topY: 38, len: 72, cycle: 3.2, phase: 0.3, width: 20 },
    ],
    orbits: [
      { cx: 160, cy: 146, radius: 38, count: 3, speed: 1.6, phase: 0.4, r: 4 },
      { cx: 110, cy: 76, radius: 24, count: 2, speed: 2.0, phase: 1.2, r: 3.5 },
    ],
    boss: {
      x: 236,
      y: 66,
      minX: 214,
      maxX: 274,
      speed: 32,
      hp: 6,
      height: 30,
      name: "TEMPEST GOVERNOR",
      phases: 2,
    },
    rival: null,
    goal: { type: "finalBell", x: 292, y: 66, label: "Storm Vane" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 86, y: 221 },
      { kind: "token", x: 40, y: 189 },
      { kind: "shoes", x: 96, y: 189 },
      { kind: "shield", x: 168, y: 179 },
      { kind: "token", x: 198, y: 179 },
      { kind: "key", x: 274, y: 179 },
      { kind: "token", x: 250, y: 149 },
      { kind: "token", x: 138, y: 127 },
      { kind: "x2", x: 200, y: 127 },
      { kind: "token", x: 46, y: 103 },
      { kind: "spring", x: 96, y: 103 },
      { kind: "token", x: 166, y: 87 },
      { kind: "key", x: 234, y: 87 },
      { kind: "shield", x: 232, y: 57 },
      { kind: "token", x: 268, y: 57 },
      { kind: "key", x: 300, y: 57 },
    ],
  },
  {
    id: 10,
    world: 4,
    stage: 1,
    worldName: "THE CLOCKWORK CORE",
    stageName: "Mainspring Deep",
    name: "Mainspring Deep",
    kicker: "WORLD 4-1",
    subtitle: "The great mainspring coils around the core.",
    storyBeat: "Thread the mainspring vault and wake the core lift.",
    tip: "PISTONS GLOW BEFORE THEY SLAM - KEEP MOVING",
    timeLimit: 85,
    startX: 28,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 20, x2: 124, top: 198, kind: "wood" },
      { x1: 150, x2: 296, top: 188, kind: "iron" },
      { x1: 232, x2: 314, top: 156, kind: "iron" },
      { x1: 96, x2: 210, top: 146, kind: "wood" },
      { x1: 24, x2: 120, top: 116, kind: "wood" },
      { x1: 132, x2: 248, top: 98, kind: "iron" },
      { x1: 214, x2: 312, top: 66, kind: "bell" },
    ],
    ladders: [
      { x: 60, y1: 198, y2: 230 },
      { x: 174, y1: 188, y2: 230 },
      { x: 280, y1: 156, y2: 188 },
      { x: 178, y1: 146, y2: 188 },
      { x: 70, y1: 116, y2: 198 },
      { x: 156, y1: 98, y2: 146 },
      { x: 236, y1: 66, y2: 98 },
    ],
    gears: [
      { x1: 160, x2: 230, y: 180, speed: 30, dir: 1, offset: 0.2 },
      { x1: 110, x2: 190, y: 138, speed: 26, dir: 1, offset: 0.4 },
      { x1: 150, x2: 210, y: 90, speed: 24, dir: -1, offset: 0.1 },
    ],
    movers: [
      { axis: "y", kind: "gear", x: 284, y: 120, w: 32, min: 104, max: 142, speed: 24, dir: -1 },
    ],
    pendulums: [],
    sentries: [
      { x1: 170, x2: 250, top: 188, speed: 28, startX: 236, dir: -1 },
      { x1: 120, x2: 190, top: 146, speed: 26, startX: 136, dir: 1 },
    ],
    bats: [{ baseX: 180, baseY: 110, rangeX: 44, ampY: 10, speed: 1.7, phase: 0.4 }],
    cogs: {
      timer: 2.4,
      interval: 2.7,
      jitter: 0.5,
      cols: [44, 100, 156, 212, 268, 300],
      speed: 86,
    },
    lightning: null,
    springTraps: [{ x: 312, y: 216, dir: -1, range: 24, cycle: 2.5, phase: 0.1 }],
    drafts: [
      { x1: 24, x2: 120, y1: 116, y2: 198, force: 145, cycle: 3.2, phase: 0.5, kind: "up" },
    ],
    pistons: [
      { x: 100, topY: 130, len: 66, cycle: 3.2, phase: 0.2, width: 20 },
      { x: 270, topY: 94, len: 60, cycle: 3.5, phase: 1.2, width: 20 },
      { x: 190, topY: 36, len: 60, cycle: 3.0, phase: 0.7, width: 20 },
    ],
    orbits: [
      { cx: 160, cy: 170, radius: 42, count: 3, speed: 1.5, phase: 0.3, r: 4 },
    ],
    boss: null,
    rival: null,
    goal: { type: "bell", x: 286, y: 66, label: "Core Lift" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 98, y: 221 },
      { kind: "token", x: 36, y: 189 },
      { kind: "shoes", x: 102, y: 189 },
      { kind: "token", x: 164, y: 179 },
      { kind: "key", x: 206, y: 179 },
      { kind: "shield", x: 284, y: 179 },
      { kind: "token", x: 252, y: 147 },
      { kind: "token", x: 112, y: 137 },
      { kind: "x2", x: 194, y: 137 },
      { kind: "token", x: 44, y: 107 },
      { kind: "spring", x: 102, y: 107 },
      { kind: "token", x: 144, y: 89 },
      { kind: "shield", x: 216, y: 89 },
      { kind: "token", x: 232, y: 57 },
      { kind: "key", x: 296, y: 57 },
    ],
  },
  {
    id: 11,
    world: 4,
    stage: 2,
    worldName: "THE CLOCKWORK CORE",
    stageName: "Furnace Gallery",
    name: "Furnace Gallery",
    kicker: "WORLD 4-2",
    subtitle: "Forgemaster Kruz guards the molten heart.",
    storyBeat: "Break Kruz's grip on the forge and climb to the core gate.",
    timeLimit: 90,
    startX: 30,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 16, x2: 114, top: 194, kind: "wood" },
      { x1: 140, x2: 288, top: 188, kind: "iron" },
      { x1: 250, x2: 314, top: 156, kind: "iron" },
      { x1: 86, x2: 196, top: 150, kind: "wood" },
      { x1: 24, x2: 120, top: 118, kind: "wood" },
      { x1: 140, x2: 252, top: 96, kind: "iron" },
      { x1: 214, x2: 312, top: 64, kind: "bell" },
    ],
    ladders: [
      { x: 52, y1: 194, y2: 230 },
      { x: 170, y1: 188, y2: 230 },
      { x: 276, y1: 156, y2: 188 },
      { x: 156, y1: 150, y2: 188 },
      { x: 66, y1: 118, y2: 194 },
      { x: 170, y1: 96, y2: 150 },
      { x: 238, y1: 64, y2: 96 },
    ],
    gears: [
      { x1: 156, x2: 230, y: 180, speed: 32, dir: 1, offset: 0.2 },
      { x1: 260, x2: 298, y: 148, speed: 28, dir: -1, offset: 0.4 },
      { x1: 100, x2: 170, y: 142, speed: 28, dir: 1, offset: 0.1 },
    ],
    movers: [],
    pendulums: [],
    sentries: [
      { x1: 176, x2: 252, top: 188, speed: 30, startX: 244, dir: -1 },
      { x1: 104, x2: 166, top: 150, speed: 28, startX: 120, dir: 1 },
    ],
    bats: [
      { baseX: 180, baseY: 116, rangeX: 40, ampY: 10, speed: 1.8, phase: 0.4 },
      { baseX: 120, baseY: 72, rangeX: 34, ampY: 8, speed: 2.0, phase: 1.6 },
    ],
    cogs: {
      timer: 2.3,
      interval: 2.5,
      jitter: 0.5,
      cols: [44, 100, 156, 212, 268, 300],
      speed: 88,
    },
    lightning: null,
    springTraps: [
      { x: 312, y: 148, dir: -1, range: 22, cycle: 2.6, phase: 0.2 },
      { x: 312, y: 222, dir: -1, range: 24, cycle: 2.4, phase: 0.5 },
    ],
    drafts: [
      { x1: 140, x2: 288, y1: 120, y2: 188, dir: 1, force: 38, cycle: 3.4, phase: 0.8, kind: "push" },
    ],
    pistons: [
      { x: 92, topY: 132, len: 60, cycle: 3.2, phase: 0.2, width: 20 },
      { x: 224, topY: 130, len: 56, cycle: 3.6, phase: 1.1, width: 20 },
      { x: 180, topY: 40, len: 54, cycle: 3.0, phase: 0.6, width: 20 },
    ],
    orbits: [
      { cx: 162, cy: 168, radius: 40, count: 3, speed: 1.7, phase: 0.5, r: 4 },
      { cx: 230, cy: 118, radius: 28, count: 2, speed: 2.0, phase: 1.3, r: 3.5 },
    ],
    boss: null,
    rival: {
      x: 200,
      y: 230,
      minX: 120,
      maxX: 286,
      speed: 36,
      hp: 6,
      height: 26,
      width: 16,
      name: "FORGEMASTER KRUZ",
      variant: "kruz",
    },
    goal: { type: "bell", x: 286, y: 64, label: "Core Gate", requiresRival: true },
    pickups: [
      { kind: "token", x: 42, y: 221 },
      { kind: "spring", x: 88, y: 221 },
      { kind: "token", x: 32, y: 185 },
      { kind: "shield", x: 94, y: 185 },
      { kind: "token", x: 162, y: 179 },
      { kind: "key", x: 236, y: 179 },
      { kind: "shoes", x: 290, y: 147 },
      { kind: "token", x: 106, y: 141 },
      { kind: "x2", x: 172, y: 141 },
      { kind: "token", x: 44, y: 109 },
      { kind: "spring", x: 102, y: 109 },
      { kind: "token", x: 152, y: 87 },
      { kind: "shield", x: 232, y: 87 },
      { kind: "token", x: 232, y: 55 },
      { kind: "token", x: 274, y: 55 },
      { kind: "key", x: 298, y: 55 },
    ],
  },
  {
    id: 12,
    world: 4,
    stage: 3,
    worldName: "THE CLOCKWORK CORE",
    stageName: "Zenith Core",
    name: "Zenith Core",
    kicker: "WORLD 4-3",
    subtitle: "The three-phase Zenith Engine turns at the summit.",
    storyBeat: "Topple the Engine's three phases and seal the core!",
    timeLimit: 110,
    startX: 30,
    platforms: [
      { x1: 0, x2: 320, top: 230, kind: "floor" },
      { x1: 14, x2: 112, top: 198, kind: "iron" },
      { x1: 144, x2: 292, top: 190, kind: "iron" },
      { x1: 238, x2: 314, top: 156, kind: "wood" },
      { x1: 118, x2: 220, top: 138, kind: "iron" },
      { x1: 28, x2: 116, top: 112, kind: "wood" },
      { x1: 150, x2: 256, top: 98, kind: "iron" },
      { x1: 214, x2: 314, top: 66, kind: "bell" },
    ],
    ladders: [
      { x: 58, y1: 198, y2: 230 },
      { x: 168, y1: 190, y2: 230 },
      { x: 280, y1: 156, y2: 190 },
      { x: 182, y1: 138, y2: 190 },
      { x: 68, y1: 112, y2: 198 },
      { x: 176, y1: 98, y2: 138 },
      { x: 246, y1: 66, y2: 98 },
    ],
    gears: [
      { x1: 150, x2: 206, y: 180, speed: 30, dir: 1, offset: 0.2 },
      { x1: 140, x2: 184, y: 90, speed: 26, dir: -1, offset: 0.5 },
    ],
    movers: [],
    pendulums: [],
    sentries: [{ x1: 162, x2: 236, top: 190, speed: 30, startX: 224, dir: -1 }],
    bats: [{ baseX: 180, baseY: 118, rangeX: 44, ampY: 12, speed: 1.9, phase: 0.4 }],
    cogs: {
      timer: 2.2,
      interval: 2.4,
      jitter: 0.5,
      cols: [44, 100, 160, 224, 286],
      speed: 90,
    },
    lightning: {
      cols: [44, 100, 164, 230, 286],
      interval: 1.8,
      jitter: 0.5,
      warn: 0.55,
      active: 0.17,
      start: 1.4,
    },
    springTraps: [
      { x: 312, y: 148, dir: -1, range: 22, cycle: 2.6, phase: 0.3 },
      { x: 312, y: 222, dir: -1, range: 24, cycle: 2.4, phase: 0 },
    ],
    drafts: [
      { x1: 144, x2: 292, y1: 120, y2: 190, dir: -1, force: 40, cycle: 3.6, phase: 0.4, kind: "push" },
    ],
    pistons: [
      { x: 92, topY: 132, len: 64, cycle: 3.4, phase: 0.2, width: 20 },
      { x: 270, topY: 96, len: 58, cycle: 3.6, phase: 1.4, width: 20 },
      { x: 180, topY: 42, len: 54, cycle: 3.0, phase: 0.8, width: 20 },
    ],
    orbits: [
      { cx: 160, cy: 170, radius: 44, count: 4, speed: 1.6, phase: 0.3, r: 4 },
      { cx: 160, cy: 72, radius: 38, count: 2, speed: 2.0, phase: 1.0, r: 4 },
    ],
    boss: {
      x: 244,
      y: 66,
      minX: 212,
      maxX: 274,
      speed: 34,
      hp: 9,
      height: 32,
      name: "ZENITH ENGINE",
      phases: 3,
    },
    rival: null,
    goal: { type: "finalBell", x: 292, y: 66, label: "Zenith Core" },
    pickups: [
      { kind: "token", x: 44, y: 221 },
      { kind: "spring", x: 86, y: 221 },
      { kind: "token", x: 40, y: 189 },
      { kind: "shoes", x: 96, y: 189 },
      { kind: "shield", x: 166, y: 181 },
      { kind: "token", x: 196, y: 181 },
      { kind: "key", x: 278, y: 181 },
      { kind: "token", x: 252, y: 147 },
      { kind: "token", x: 136, y: 129 },
      { kind: "x2", x: 202, y: 129 },
      { kind: "token", x: 46, y: 103 },
      { kind: "spring", x: 98, y: 103 },
      { kind: "token", x: 168, y: 89 },
      { kind: "key", x: 236, y: 89 },
      { kind: "shield", x: 232, y: 57 },
      { kind: "token", x: 270, y: 57 },
      { kind: "key", x: 302, y: 57 },
    ],
  },
];

const WORLD_CLEARS = {
  1: {
    title: "WORLD 1 CLEAR!",
    subtitle: "THE CROWNWORKS AWAITS",
    lines: [
      "The Great Bell rings and midnight retreats.",
      "Beyond the belfry, the Crownworks shudders awake,",
      "its runaway gears winding toward a second midnight.",
      "Climb into the clouds and face the Arch-Horologer!",
    ],
  },
  2: {
    title: "WORLD 2 CLEAR!",
    subtitle: "ESCAPEMENT HEIGHTS AWAITS",
    lines: [
      "The Arch-Horologer falls and the Crown Escapement turns.",
      "Above the clouds, storm winds rake Escapement Heights.",
      "Halyard's pistons pound and the Tempest Governor stirs.",
      "Climb the spires toward the Clockwork Core!",
    ],
  },
  3: {
    title: "WORLD 3 CLEAR!",
    subtitle: "THE CLOCKWORK CORE AWAITS",
    lines: [
      "The Tempest Governor calms and the storm vane holds.",
      "The clouds part around the great mainspring shaft.",
      "Deep below, the Zenith Engine wakes in three phases.",
      "Descend into the core and silence it for good!",
    ],
  },
};

// ---------------------------------------------------------------------------
// Game factory
// ---------------------------------------------------------------------------

function fmtMul(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return "1";
  if (Math.abs(n) >= 10000) return n.toExponential(1).replace("+", "");
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function tierName(key) {
  const tier = tierForKey(key);
  return tier ? tier.name : "EASY";
}

function tierCycleLabel(value) {
  const n = normalizeCycle(value, 1);
  if (n >= 4) return `ASCEND ${n}`;
  return `${tierName(tierKeyForCycle(n))} C${n}`;
}

function sanitizeCheckpoint(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (raw.v !== CHECKPOINT_VERSION) return null;
  const lvl = raw.level;
  if (!Number.isInteger(lvl) || lvl < 1 || lvl > MAX_LEVELS) return null;
  const def = LEVEL_DEFS[lvl - 1];
  if (!def) return null;
  if (raw.world !== undefined && Number(raw.world) !== def.world) return null;
  if (raw.stage !== undefined && Number(raw.stage) !== def.stage) return null;
  const seedNum = Number(raw.seed);
  if (!Number.isFinite(seedNum)) return null;
  const scoreNum = Number(raw.score);
  if (!Number.isFinite(scoreNum) || scoreNum < 0) return null;
  const livesNum = Number(raw.lives);
  if (!Number.isFinite(livesNum) || livesNum < 1) return null;
  const elapsedNum = Number(raw.elapsed);
  return {
    v: CHECKPOINT_VERSION,
    seed: Math.floor(seedNum) >>> 0,
    level: lvl,
    world: def.world,
    stage: def.stage,
    cycle: normalizeCycle(raw.cycle, 1),
    score: Math.max(0, Math.floor(scoreNum)),
    lives: Math.max(1, Math.min(9, Math.floor(livesNum))),
    elapsed: Number.isFinite(elapsedNum) ? Math.max(0, Math.round(elapsedNum * 100) / 100) : 0,
  };
}

export function createGame({
  seed = 1,
  checkpoint: initialCheckpoint = null,
  progress: initialProgress = undefined,
} = {}) {
  let baseSeed = seed;
  let currentSeed = seed;
  let progress = normalizeProgress(initialProgress);
  let selectedTier = "easy";
  let rng;
  let state;
  let score;
  let lives;
  let level;
  let world;
  let stage;
  let cycle;
  let tuning;
  let timeLeft;
  let message;
  let elapsed;
  let titleTime;
  let levelTime;
  let clearing;
  let introTimer;
  let lastClearBonus;

  let titleCheckpoint;
  let titleChoice;
  let stageCheckpoint;
  let pendingNextCheckpoint;
  let hitBeat;
  let defeatBeat;
  let cardBeat;
  let tutorialTip;

  let def;
  let pal;
  let player;
  let platforms;
  let ladders;
  let gears;
  let movers;
  let pendulums;
  let sentries;
  let bats;
  let warnings;
  let cogs;
  let cogsTimer;
  let pickups;
  let particles;
  let popups;
  let lightningTimer;
  let strikes;
  let springTraps;
  let drafts;
  let pistons;
  let orbits;
  let boss;
  let rival;
  let goal;

  let invuln;
  let stun;
  let jumpBuffer;
  let coyote;
  let hitFlash;
  let shield;
  let shoesTimer;
  let springTimer;
  let x2Timer;
  let pulseTimer;
  let pulseCooldown;
  let minFeetY;
  let lastTier;
  let bellRing;

  const setCycle = (value) => {
    cycle = normalizeCycle(value, 1);
    tuning = cycleTuning(cycle);
  };

  const cycleForTier = (key) => {
    const clean = tierForKey(key)?.key || "easy";
    if (clean === "ascend") return ascendStartCycle(progress);
    return standardTierCycle(clean) || 1;
  };

  const pendBob = (p, t) => {
    const angle = p.maxAngle * Math.sin(t * p.omega + p.phase);
    return {
      angle,
      bx: p.ax + Math.sin(angle) * p.length,
      by: p.ay + Math.cos(angle) * p.length,
    };
  };

  const springLength = (s, t) => {
    const w = 0.5 - 0.5 * Math.cos((t * Math.PI * 2) / s.cycle + s.phase);
    return s.range * Math.pow(w, 1.6);
  };

  const captureCheckpoint = () => ({
    v: CHECKPOINT_VERSION,
    seed: currentSeed,
    level,
    world,
    stage,
    cycle,
    score: Math.max(0, Math.round(score)),
    lives: Math.max(1, Math.min(9, Math.round(lives))),
    elapsed: Math.round(elapsed * 100) / 100,
  });

  const enterTitle = (cp) => {
    rng = createRng(baseSeed);
    state = "title";
    score = 0;
    lives = START_LIVES;
    def = LEVEL_DEFS[cp ? cp.level - 1 : 0] || LEVEL_DEFS[0];
    level = def.id;
    world = def.world;
    stage = def.stage;
    pal = PALETTES[def.id];
    selectedTier = cp ? tierKeyForCycle(cp.cycle) : "easy";
    setCycle(cp ? cp.cycle : cycleForTier(selectedTier));
    timeLeft = def.timeLimit;
    message = "";
    elapsed = 0;
    titleTime = 0;
    levelTime = 0;
    clearing = false;
    introTimer = 0;
    lastClearBonus = 0;
    bellRing = 0;
    player = { x: 44, y: 230, vx: 0, vy: 0, onGround: true, climbing: null, riding: null, facing: 1, dashTimer: 0, dashCooldown: 0, dashDirX: 1, dashDirY: 0 };
    platforms = [];
    ladders = [];
    gears = [];
    movers = [];
    pendulums = [];
    sentries = [];
    bats = [];
    warnings = [];
    cogs = [];
    cogsTimer = 0;
    pickups = [];
    particles = [];
    popups = [];
    lightningTimer = 0;
    strikes = [];
    springTraps = [];
    drafts = [];
    pistons = [];
    orbits = [];
    boss = null;
    rival = null;
    goal = null;
    invuln = 0;
    stun = 0;
    jumpBuffer = 0;
    coyote = 0;
    hitFlash = 0;
    shield = 0;
    shoesTimer = 0;
    springTimer = 0;
    x2Timer = 0;
    pulseTimer = 0;
    pulseCooldown = 0;
    minFeetY = 230;
    lastTier = 0;
    hitBeat = null;
    defeatBeat = null;
    cardBeat = null;
    tutorialTip = null;
    titleCheckpoint = cp || null;
    titleChoice = cp ? "continue" : "new";
    stageCheckpoint = cp || null;
    pendingNextCheckpoint = null;
  };

  const loadLevel = (n, showIntro = true) => {
    def = LEVEL_DEFS[clamp(n, 1, MAX_LEVELS) - 1];
    pal = PALETTES[def.id];
    level = def.id;
    world = def.world;
    stage = def.stage;
    const stageSeed = ((Number(currentSeed) || 1) ^ Math.imul(level, 0x9e3779b9)) >>> 0 || 1;
    rng = createRng(cycle === 1 ? stageSeed : mixCycleSeed(stageSeed, cycle));
    const pressure = tuning.pressureMul;
    const hpMul = tuning.enemyHpMul;

    platforms = def.platforms.map((p) => ({ ...p }));
    ladders = def.ladders.map((l) => ({ ...l }));
    gears = def.gears.map((g) => ({
      ...g,
      x: g.x1 + (g.x2 - g.x1) * (g.offset || 0),
      frame: (g.offset || 0) * 8,
      dir: g.dir || 1,
      speed: g.speed * pressure,
    }));
    movers = def.movers.map((m) => ({ ...m, speed: m.speed * pressure, dx: 0, dy: 0 }));
    pendulums = def.pendulums.map((p) => ({
      ...p,
      omega: p.omega * pressure,
      bx: p.ax,
      by: p.ay + p.length,
      angle: 0,
    }));
    const enemyHp = Math.max(1, Math.ceil(hpMul));
    sentries = def.sentries.map((s) => ({
      ...s,
      speed: s.speed * pressure,
      x: s.startX,
      y: s.top,
      dir: s.dir || 1,
      frame: 0,
      dead: false,
      hp: enemyHp,
      maxHp: enemyHp,
    }));
    bats = def.bats.map((b) => ({
      ...b,
      speed: b.speed * pressure,
      x: b.baseX,
      y: b.baseY,
      dead: false,
      frame: 0,
      hp: enemyHp,
      maxHp: enemyHp,
    }));
    springTraps = def.springTraps.map((s) => ({ ...s, cycle: s.cycle / pressure, ext: 0 }));
    drafts = (def.drafts || []).map((d) => ({
      ...d,
      force: d.force * Math.min(1.6, pressure),
      dir: d.dir || 1,
    }));
    pistons = (def.pistons || []).map((p) => ({
      ...p,
      baseCycle: p.cycle,
      cycle: Math.max(0.6, p.cycle / pressure),
      ext: 0,
      state: 0,
      headBottom: p.topY,
    }));
    orbits = (def.orbits || []).map((o) => ({
      ...o,
      speed: o.speed * pressure,
      points: orbitPoints({ ...o, speed: o.speed * pressure }, 0),
    }));
    warnings = [];
    cogs = [];
    pickups = def.pickups.map((p, i) => ({ ...p, taken: false, phase: i * 0.73 }));
    particles = [];
    popups = [];
    goal = { ...def.goal };
    boss = def.boss
      ? {
          ...def.boss,
          hp: Math.max(1, Math.ceil(def.boss.hp * hpMul)),
          maxHp: Math.max(1, Math.ceil(def.boss.hp * hpMul)),
          speed: def.boss.speed * pressure,
          dir: 1,
          invuln: 0,
          dead: false,
          frame: 0,
          name: def.boss.name || "WARDEN",
          phases: Math.max(1, Math.floor(Number(def.boss.phases) || 1)),
          phase: 1,
          phaseFlash: 0,
          attackTimer: 1.2,
          baseSpeed: def.boss.speed * pressure,
        }
      : null;
    rival = def.rival
      ? {
          ...def.rival,
          baseY: def.rival.y,
          hp: Math.max(1, Math.ceil(def.rival.hp * hpMul)),
          maxHp: Math.max(1, Math.ceil(def.rival.hp * hpMul)),
          speed: def.rival.speed * pressure,
          dir: 1,
          invuln: 0,
          dead: false,
          frame: 0,
          vy: 0,
          jumpTimer: 1.2,
          lunge: 0,
        }
      : null;
    cogsTimer = def.cogs ? def.cogs.timer / pressure : 0;
    lightningTimer = def.lightning ? def.lightning.start / pressure : 0;
    strikes = [];
    timeLeft = def.timeLimit;
    introTimer = showIntro ? 1.5 : 0;
    clearing = false;
    lastClearBonus = 0;
    levelTime = 0;
    bellRing = 0;
    invuln = 0.9;
    stun = 0;
    jumpBuffer = 0;
    coyote = 0;
    hitFlash = 0;
    shield = 0;
    shoesTimer = 0;
    springTimer = 0;
    x2Timer = 0;
    pulseTimer = 0;
    pulseCooldown = 0;
    minFeetY = 230;
    lastTier = 0;
    hitBeat = null;
    defeatBeat = null;
    cardBeat = null;
    tutorialTip = def.tip ? { text: def.tip, timer: 4.6, maxTimer: 4.6 } : null;
    player = {
      x: def.startX,
      y: 230,
      vx: 0,
      vy: 0,
      onGround: true,
      climbing: null,
      riding: null,
      facing: 1,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
    };
    message = "";
    stageCheckpoint = captureCheckpoint();
  };

  const beginRun = (showIntro = true, runSeed = baseSeed, startCycle = 1) => {
    setCycle(startCycle);
    currentSeed = runSeed;
    pendingNextCheckpoint = null;
    stageCheckpoint = null;
    hitBeat = null;
    defeatBeat = null;
    cardBeat = null;
    score = 0;
    lives = START_LIVES;
    elapsed = 0;
    state = "playing";
    loadLevel(1, showIntro);
  };

  const restoreCheckpoint = (cp, showIntro = false) => {
    const clean = sanitizeCheckpoint(cp);
    if (!clean) {
      beginRun(showIntro, baseSeed);
      return;
    }
    setCycle(clean.cycle);
    currentSeed = clean.seed;
    pendingNextCheckpoint = null;
    stageCheckpoint = null;
    hitBeat = null;
    defeatBeat = null;
    cardBeat = null;
    score = clean.score;
    lives = clean.lives;
    elapsed = clean.elapsed;
    state = "playing";
    loadLevel(clean.level, showIntro);
  };

  const reset = (newSeed = 1, options = {}) => {
    const opts = options && typeof options === "object" ? options : {};
    const parsedSeed = Number(newSeed);
    baseSeed = Number.isFinite(parsedSeed) ? Math.floor(parsedSeed) : 1;
    progress = normalizeProgress(
      Object.prototype.hasOwnProperty.call(opts, "progress") ? opts.progress : emptyProgress()
    );
    let cp = null;
    if (Object.prototype.hasOwnProperty.call(opts, "checkpoint")) {
      cp = sanitizeCheckpoint(opts.checkpoint);
    } else if (opts.skipTitle === true) {
      cp = sanitizeCheckpoint(pendingNextCheckpoint || stageCheckpoint);
    }
    currentSeed = cp ? cp.seed : baseSeed;
    elapsed = 0;
    titleTime = 0;
    enterTitle(cp);
    if (opts.skipTitle === true) {
      if (cp) restoreCheckpoint(cp, false);
      else beginRun(false, baseSeed, 1);
    }
  };

  const startRun = () => {
    if (
      titleCheckpoint &&
      titleChoice === "continue" &&
      tierKeyForCycle(titleCheckpoint.cycle) === selectedTier
    ) {
      restoreCheckpoint(titleCheckpoint, true);
      titleCheckpoint = null;
      return true;
    }
    if (!isTierUnlocked(selectedTier, progress)) return false;
    beginRun(true, baseSeed, cycleForTier(selectedTier));
    titleCheckpoint = null;
    return true;
  };

  // ---- Feedback helpers ----
  const spawnSparks = (x, y, colors, count, power) => {
    for (let i = 0; i < count; i++) {
      const ang = rng.next() * Math.PI * 2;
      const spd = power * (0.3 + rng.next() * 0.9);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        life: 0.25 + rng.next() * 0.3,
        color: rng.pick(colors),
        size: rng.int(1, 2),
      });
    }
    if (particles.length > 140) particles.splice(0, particles.length - 140);
  };

  const addPopup = (x, y, str, color) => {
    popups.push({ x, y, text: String(str), color: color || "#ffe9a8", life: 0.9, maxLife: 0.9 });
    if (popups.length > 12) popups.shift();
  };

  const addScore = (base) => {
    const mult = (x2Timer > 0 ? 2 : 1) * tuning.scoreMul;
    const gained = Math.round(base * mult);
    score += gained;
    return gained;
  };

  const updateParticles = (dt) => {
    for (const p of particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 180 * dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const p of popups) {
      p.life -= dt;
      p.y -= 22 * dt;
    }
    popups = popups.filter((p) => p.life > 0);
  };

  // ---- Transition beats ----
  const startHitBeat = (sourceX, cause) => {
    const src = Number.isFinite(sourceX) ? sourceX : player.x;
    hitBeat = {
      age: 0,
      timer: HIT_BEAT_TIME,
      duration: HIT_BEAT_TIME,
      cause: cause || "TOWER HAZARD",
      lives,
      away: player.x >= src ? 1 : -1,
      x: player.x,
      y: player.y,
    };
    spawnSparks(player.x, player.y - 8, ["#ffd447", "#ff8a6b", "#fff1a8"], 16, 105);
  };

  const finishHitBeat = () => {
    const b = hitBeat;
    hitBeat = null;
    if (!b || state !== "playing") return;
    player.x = clamp(player.x + b.away * 9, 6, W - 6);
    player.y -= 2;
    player.onGround = false;
    player.climbing = null;
    player.riding = null;
    player.vy = -92;
    addPopup(player.x, player.y - 20, "-1 LIFE", pal.danger);
  };

  const startDefeatBeat = (cause) => {
    if (defeatBeat) return;
    defeatBeat = {
      age: 0,
      timer: DEFEAT_BEAT_TIME,
      duration: DEFEAT_BEAT_TIME,
      cause: cause || "TOWER HAZARD",
    };
    hitFlash = 0.5;
    clearing = false;
    spawnSparks(player.x, player.y - 8, ["#ffd447", "#ff8a6b", "#fff1a8", "#8fe8ff"], 24, 135);
  };

  const finishDefeatBeat = () => {
    const cause = defeatBeat ? defeatBeat.cause : "TOWER HAZARD";
    defeatBeat = null;
    state = "over";
    clearing = false;
    message =
      cause === "MIDNIGHT STRUCK"
        ? "Midnight struck! The great clock tolled twelve."
        : `Tock was struck down by ${cause} on ${world}-${stage}.`;
    if (goal) spawnSparks(goal.x, goal.y - 12, ["#ff8a6b", "#ffd447"], 10, 80);
  };

  const startStageCard = () => {
    const isWorldClear = def.world < 4 && def.stage === 3;
    const nextDef = LEVEL_DEFS[Math.min(MAX_LEVELS, level + 1) - 1];
    const nextLabel = nextDef ? `NEXT: ${nextDef.world}-${nextDef.stage} ${nextDef.stageName}` : "";
    if (isWorldClear) {
      const info = WORLD_CLEARS[def.world] || WORLD_CLEARS[1];
      cardBeat = {
        kind: "world",
        age: 0,
        timer: WORLD_CLEAR_TIME,
        duration: WORLD_CLEAR_TIME,
        skipDelay: CLEAR_SKIP_DELAY,
        title: info.title,
        subtitle: info.subtitle,
        lines: info.lines.slice(),
        bonus: lastClearBonus,
        nextLevel: level + 1,
      };
    } else {
      cardBeat = {
        kind: "stage",
        age: 0,
        timer: STAGE_CLEAR_TIME,
        duration: STAGE_CLEAR_TIME,
        skipDelay: CLEAR_SKIP_DELAY,
        title: "STAGE CLEAR!",
        subtitle: `${world}-${stage} ${def.stageName.toUpperCase()}`,
        lines: [
          def.storyBeat,
          `S${lastClearBonus} CLEAR BONUS  -  SCORE ${Math.round(score)}`,
          nextLabel,
        ],
        bonus: lastClearBonus,
        nextLevel: level + 1,
      };
    }
  };

  const startCompleteCard = (bonus) => {
    cardBeat = {
      kind: "complete",
      age: 0,
      timer: COMPLETE_BEAT_TIME,
      duration: COMPLETE_BEAT_TIME,
      skipDelay: COMPLETE_SKIP_DELAY,
      title: `${tierLabelForCycle(cycle)} CLEAR!`,
      subtitle: "THE ZENITH ENGINE IS SILENCED",
      bonus,
      nextLevel: null,
    };
  };

  const finishCardBeat = () => {
    const ended = cardBeat;
    cardBeat = null;
    clearing = false;
    if (!ended) return;
    if (ended.kind === "complete") {
      state = "won";
      bellRing = 1;
      const nextC = nextCycle(cycle);
      pendingNextCheckpoint = {
        v: CHECKPOINT_VERSION,
        seed: currentSeed,
        level: 1,
        world: LEVEL_DEFS[0].world,
        stage: LEVEL_DEFS[0].stage,
        cycle: nextC,
        score: 0,
        lives: START_LIVES,
        elapsed: 0,
      };
      stageCheckpoint = pendingNextCheckpoint;
      message =
        cycle >= MAX_CYCLE
          ? "The Zenith Engine yields and the Clockwork Core settles. Cycle 99 mastered!"
          : `The Zenith Engine yields; Tock seals the Clockwork Core and restores every clock. Cycle ${cycle} cleared - Cycle ${nextC} awaits!`;
      if (goal) spawnSparks(goal.x, goal.y - 20, ["#ffd447", "#fff1b8", "#8fe8ff", "#ff7e9a"], 24, 130);
      return;
    }
    const next = ended.nextLevel;
    if (next && next <= MAX_LEVELS) {
      loadLevel(next, true);
    } else {
      level = MAX_LEVELS;
      state = "won";
    }
  };

  // ---- Player damage ----
  const hurtPlayer = (sourceX, cause) => {
    if (state !== "playing" || invuln > 0 || clearing || hitBeat || defeatBeat || cardBeat) return;
    if (shield > 0) {
      shield = 0;
      invuln = 1.2;
      hitFlash = 0.35;
      stun = 0.08;
      jumpBuffer = 0;
      addPopup(player.x, player.y - 20, "SHIELD BLOCKS!", pal.accent2);
      spawnSparks(player.x, player.y - 10, ["#8fe8ff", "#d9fbff", "#4fb3d9"], 12, 90);
      return;
    }
    lives -= 1;
    hitFlash = 0.4;
    stun = HIT_STUN;
    invuln = HIT_INVULN;
    jumpBuffer = 0;
    player.dashTimer = 0;
    addPopup(player.x, player.y - 20, "-1 LIFE", pal.danger);
    if (lives <= 0) {
      lives = 0;
      startDefeatBeat(cause || "TOWER HAZARD");
      return;
    }
    startHitBeat(sourceX, cause);
  };

  // ---- Platform / ladder queries ----
  const platformUnder = (x, feetY) => {
    let best = null;
    for (const p of platforms) {
      if (x + 2 > p.x1 && x - 2 < p.x2 && Math.abs(feetY - p.top) <= 0.75) {
        if (!best || p.top < best.top) best = { x1: p.x1, x2: p.x2, top: p.top, kind: p.kind, ref: null };
      }
    }
    for (const m of movers) {
      if (x + 2 > m.x && x - 2 < m.x + m.w && Math.abs(feetY - m.y) <= 0.75) {
        if (!best || m.y < best.top) {
          best = { x1: m.x, x2: m.x + m.w, top: m.y, kind: m.kind, ref: m };
        }
      }
    }
    return best;
  };

  const platformLanding = (x, prevY, newY) => {
    let best = null;
    for (const p of platforms) {
      if (x + 2 > p.x1 && x - 2 < p.x2 && prevY <= p.top + 0.01 && newY >= p.top) {
        if (!best || p.top < best.top) best = { x1: p.x1, x2: p.x2, top: p.top, kind: p.kind, ref: null };
      }
    }
    for (const m of movers) {
      if (x + 2 > m.x && x - 2 < m.x + m.w && prevY <= m.y + 0.01 && newY >= m.y) {
        if (!best || m.y < best.top) {
          best = { x1: m.x, x2: m.x + m.w, top: m.y, kind: m.kind, ref: m };
        }
      }
    }
    return best;
  };

  const ladderAt = (x, feetY, mode) => {
    for (const l of ladders) {
      if (Math.abs(x - l.x) > 7) continue;
      if (mode === "bottom" && Math.abs(feetY - l.y2) <= 1.5) return l;
      if (mode === "top" && Math.abs(feetY - l.y1) <= 1.5) return l;
    }
    return null;
  };

  // ---- Goal / progression ----
  const clearLevel = () => {
    if (clearing || state !== "playing" || hitBeat || defeatBeat || cardBeat) return;
    clearing = true;
    lastClearBonus = Math.round((200 * level + Math.ceil(Math.max(0, timeLeft)) * 15) * tuning.bonusMul);
    addScore(lastClearBonus);
    message = `${def.stageName} cleared! +${lastClearBonus}`;
    addPopup(goal.x, goal.y - 32, `CLEAR +${lastClearBonus}`, pal.accent);
    spawnSparks(goal.x, goal.y - 14, ["#ffd447", "#fff1b8", "#8fe8ff"], 18, 120);
    startStageCard();
  };

  const winGame = () => {
    if (clearing || state !== "playing" || hitBeat || defeatBeat || cardBeat) return;
    clearing = true;
    const bonus = Math.round((500 + Math.ceil(Math.max(0, timeLeft)) * 20) * tuning.bonusMul);
    addScore(bonus);
    bellRing = 1;
    message = "The Zenith Engine falls still; Tock seals the Clockwork Core.";
    if (goal) {
      addPopup(goal.x, goal.y - 30, `CORE! +${bonus}`, pal.accent);
      spawnSparks(goal.x, goal.y - 20, ["#ffd447", "#fff1b8", "#8fe8ff", "#e07a3f"], 28, 140);
    }
    startCompleteCard(bonus);
  };

  // ---- Pickups ----
  const collectPickup = (p) => {
    p.taken = true;
    let gained = 0;
    if (p.kind === "token") {
      gained = addScore(50 * tuning.bonusMul);
      addPopup(p.x, p.y - 8, `+${gained}`, "#ffe27a");
    } else if (p.kind === "key") {
      timeLeft += 6;
      gained = addScore(100 * tuning.bonusMul);
      addPopup(p.x, p.y - 8, `EXTRA TIME +6s  +${gained}`, "#8fe8ff");
    } else if (p.kind === "shield") {
      shield = 1;
      gained = addScore(40 * tuning.bonusMul);
      addPopup(p.x, p.y - 8, "CLOCKWORK SHIELD", "#8fe8ff");
    } else if (p.kind === "shoes") {
      shoesTimer = 10;
      gained = addScore(40 * tuning.bonusMul);
      addPopup(p.x, p.y - 8, "SPEED SHOES", "#ffb36b");
    } else if (p.kind === "spring") {
      springTimer = 10;
      gained = addScore(40 * tuning.bonusMul);
      addPopup(p.x, p.y - 8, "SPRING JUMP", "#8fe8ff");
    } else if (p.kind === "x2") {
      x2Timer = 14;
      gained = addScore(40 * tuning.bonusMul);
      addPopup(p.x, p.y - 8, "SCORE x2", "#ff8ae8");
    }
    const colorsByKind = {
      token: ["#ffd447", "#fff1b8"],
      key: ["#8fe8ff", "#fff7d6"],
      shield: ["#8fe8ff", "#4fb3d9", "#e6fdff"],
      shoes: ["#ffb36b", "#fff"],
      spring: ["#8fe8ff", "#ffe27a"],
      x2: ["#ff8ae8", "#fff"],
    };
    spawnSparks(p.x, p.y, colorsByKind[p.kind] || ["#ffd447"], 10, 75);
  };

  // ---- Main update ----
  const update = (input, dtRaw) => {
    const dt = Math.min(Math.max(Number(dtRaw) || 1 / 60, 0), 0.05);
    if (state === "title") {
      elapsed += dt;
      titleTime += dt;
      const moveTier = (delta) => {
        const idx = TIER_KEYS.indexOf(selectedTier);
        const nextIdx = (idx + delta + TIER_KEYS.length) % TIER_KEYS.length;
        selectedTier = TIER_KEYS[nextIdx];
        setCycle(cycleForTier(selectedTier));
        if (titleCheckpoint && tierKeyForCycle(titleCheckpoint.cycle) !== selectedTier) {
          titleChoice = "new";
        }
      };
      if (isHit(input, LEFT)) moveTier(-1);
      if (isHit(input, RIGHT)) moveTier(1);
      if (
        titleCheckpoint &&
        (isHit(input, UP) || isHit(input, DOWN) || isHit(input, X) || isHit(input, Y))
      ) {
        titleChoice = titleChoice === "continue" ? "new" : "continue";
        if (titleChoice === "continue") {
          selectedTier = tierKeyForCycle(titleCheckpoint.cycle);
          setCycle(titleCheckpoint.cycle);
        } else {
          setCycle(cycleForTier(selectedTier));
        }
      }
      return;
    }
    if (state !== "playing") {
      elapsed += dt;
      return;
    }
    elapsed += dt;

    if (hitBeat) {
      hitBeat.age += dt;
      hitBeat.timer -= dt;
      if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt);
      updateParticles(dt);
      if (hitBeat.timer <= 0) finishHitBeat();
      return;
    }

    if (defeatBeat) {
      defeatBeat.age += dt;
      defeatBeat.timer -= dt;
      if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt);
      updateParticles(dt);
      if (defeatBeat.timer <= 0) finishDefeatBeat();
      return;
    }

    if (cardBeat) {
      cardBeat.age += dt;
      updateParticles(dt);
      if (bellRing > 0) bellRing = Math.max(0, bellRing - dt);
      const wantsSkip =
        cardBeat.age >= cardBeat.skipDelay && (isHit(input, A) || isHit(input, B));
      if (wantsSkip) cardBeat.timer = 0;
      else cardBeat.timer -= dt;
      if (cardBeat.timer > 0 || wantsSkip) {
        if (wantsSkip && cardBeat.timer <= 0) finishCardBeat();
        return;
      }
      finishCardBeat();
      return;
    }

    if (clearing) {
      clearing = false;
    }

    levelTime += dt;
    if (introTimer > 0) introTimer = Math.max(0, introTimer - dt);
    if (tutorialTip) {
      tutorialTip.timer -= dt;
      if (tutorialTip.timer <= 0) tutorialTip = null;
    }

    if (invuln > 0) invuln = Math.max(0, invuln - dt);
    if (stun > 0) stun = Math.max(0, stun - dt);
    if (hitFlash > 0) hitFlash = Math.max(0, hitFlash - dt);
    if (coyote > 0) coyote = Math.max(0, coyote - dt);
    if (shoesTimer > 0) shoesTimer = Math.max(0, shoesTimer - dt);
    if (springTimer > 0) springTimer = Math.max(0, springTimer - dt);
    if (x2Timer > 0) x2Timer = Math.max(0, x2Timer - dt);
    if (pulseTimer > 0) pulseTimer = Math.max(0, pulseTimer - dt);
    if (pulseCooldown > 0) pulseCooldown = Math.max(0, pulseCooldown - dt);
    if (bellRing > 0) bellRing = Math.max(0, bellRing - dt);

    // ---- Moving gear platforms (carry a rider) ----
    for (const m of movers) {
      const prevX = m.x;
      const prevY = m.y;
      if (m.axis === "x") {
        m.x += m.dir * m.speed * dt;
        if (m.x < m.min) {
          m.x = m.min;
          m.dir = 1;
        } else if (m.x > m.max) {
          m.x = m.max;
          m.dir = -1;
        }
      } else {
        m.y += m.dir * m.speed * dt;
        if (m.y < m.min) {
          m.y = m.min;
          m.dir = 1;
        } else if (m.y > m.max) {
          m.y = m.max;
          m.dir = -1;
        }
      }
      m.dx = m.x - prevX;
      m.dy = m.y - prevY;
      if (player.riding === m && !player.climbing) {
        player.x = clamp(player.x + m.dx, 6, W - 6);
        player.y += m.dy;
      }
    }

    // ---- Patrolling gears ----
    for (const g of gears) {
      g.x += g.dir * g.speed * dt;
      if (g.x < g.x1) {
        g.x = g.x1;
        g.dir = 1;
      } else if (g.x > g.x2) {
        g.x = g.x2;
        g.dir = -1;
      }
      g.frame += g.dir * dt * 12;
    }

    // ---- Pendulums ----
    for (const p of pendulums) {
      const bob = pendBob(p, levelTime);
      p.angle = bob.angle;
      p.bx = bob.bx;
      p.by = bob.by;
    }

    // ---- Wind-up sentries ----
    for (const s of sentries) {
      if (s.dead) continue;
      s.x += s.dir * s.speed * dt;
      if (s.x < s.x1) {
        s.x = s.x1;
        s.dir = 1;
      } else if (s.x > s.x2) {
        s.x = s.x2;
        s.dir = -1;
      }
      s.frame += dt * 8;
    }

    // ---- Bats ----
    for (const b of bats) {
      if (b.dead) continue;
      const t = levelTime * b.speed + b.phase;
      b.x = clamp(b.baseX + Math.sin(t) * b.rangeX, 10, W - 10);
      b.y = b.baseY + Math.sin(t * 1.7 + b.phase) * b.ampY;
      b.frame = Math.floor(levelTime * 10) % 2;
    }

    // ---- Spring traps ----
    for (const s of springTraps) {
      s.ext = springLength(s, levelTime);
    }

    // ---- Piston hammers (World 3+): rest, telegraph, slam, retract ----
    for (const p of pistons) {
      const t = ((((levelTime + p.phase) % p.cycle) + p.cycle) % p.cycle) / p.cycle;
      const restEnd = 0.55;
      const warnEnd = 0.72;
      const slamEnd = 0.82;
      if (t < restEnd) {
        p.ext = 0;
        p.state = 0;
      } else if (t < warnEnd) {
        p.ext = 0.08;
        p.state = 1;
      } else if (t < slamEnd) {
        p.ext = 0.08 + 0.92 * ((t - warnEnd) / (slamEnd - warnEnd));
        p.state = 2;
      } else {
        p.ext = 1 - (t - slamEnd) / (1 - slamEnd);
        p.state = 3;
      }
      p.headBottom = p.topY + p.len * p.ext;
    }

    // ---- Spark orbits (World 3+): deterministic circling hazard nodes ----
    for (const o of orbits) {
      o.points = orbitPoints(o, levelTime);
    }

    // ---- Falling cogs ----
    if (def.cogs) {
      cogsTimer -= dt;
      if (cogsTimer <= 0) {
        cogsTimer = (def.cogs.interval + rng.next() * def.cogs.jitter) / tuning.pressureMul;
        warnings.push({ x: rng.pick(def.cogs.cols), timer: 0.55 });
      }
      for (const w of warnings) w.timer -= dt;
      for (const w of warnings) {
        if (w.timer <= 0) {
          cogs.push({
            x: w.x,
            y: HUD_H + 8,
            vy: def.cogs.speed * tuning.pressureMul,
            frame: rng.next() * 8,
            dir: rng.chance(0.5) ? 1 : -1,
          });
        }
      }
      warnings = warnings.filter((w) => w.timer > 0);
      for (const c of cogs) {
        c.y += c.vy * dt;
        c.frame += c.dir * dt * 14;
        if (c.y > 232) {
          c.dead = true;
          spawnSparks(c.x, 228, ["#d2a144", "#ffe9a8", "#8a6226"], 5, 46);
        }
      }
      cogs = cogs.filter((c) => !c.dead);
    }

    // ---- Lightning (Bell Chamber) ----
    if (def.lightning) {
      const L = def.lightning;
      lightningTimer -= dt;
      if (lightningTimer <= 0) {
        lightningTimer = (L.interval + rng.next() * L.jitter) / tuning.pressureMul;
        strikes.push({ x: rng.pick(L.cols), phase: "warn", timer: L.warn });
      }
      for (const s of strikes) {
        s.timer -= dt;
        if (s.phase === "warn" && s.timer <= 0) {
          s.phase = "hit";
          s.timer = L.active;
          spawnSparks(s.x, H - 24, ["#fff7d6", "#8fe8ff", "#ffd447"], 6, 70);
        }
      }
      strikes = strikes.filter((s) => s.timer > 0);
    }

    // ---- Boss patrol ----
    if (boss && !boss.dead) {
      boss.x += boss.dir * boss.speed * dt;
      if (boss.x < boss.minX) {
        boss.x = boss.minX;
        boss.dir = 1;
      } else if (boss.x > boss.maxX) {
        boss.x = boss.maxX;
        boss.dir = -1;
      }
      boss.frame += dt * 4;
      if (boss.invuln > 0) boss.invuln = Math.max(0, boss.invuln - dt);
      if (boss.phaseFlash > 0) boss.phaseFlash = Math.max(0, boss.phaseFlash - dt);
      if (boss.phases > 1) {
        const frac = boss.maxHp > 0 ? boss.hp / boss.maxHp : 0;
        const target = clamp(
          boss.phases - Math.ceil(frac * boss.phases - 1e-9) + 1,
          1,
          boss.phases
        );
        if (target > boss.phase) {
          boss.phase = target;
          boss.invuln = Math.max(boss.invuln, 0.7);
          boss.phaseFlash = 0.7;
          boss.attackTimer = 0.55;
          boss.speed = boss.baseSpeed * (1 + 0.18 * (boss.phase - 1));
          addPopup(boss.x, boss.y - boss.height - 14, `PHASE ${boss.phase}!`, pal.accent);
          spawnSparks(boss.x, boss.y - boss.height / 2, ["#ffd447", "#ff8a6b", pal.accent2, "#fff"], 18, 125);
          if (def.cogs) warnings.push({ x: rng.pick(def.cogs.cols), timer: 0.5 });
          if (def.lightning) strikes.push({ x: rng.pick(def.lightning.cols), phase: "warn", timer: 0.55 });
          message = `${boss.name} shifts into phase ${boss.phase}!`;
        }
        if (boss.phase >= 2) {
          boss.attackTimer -= dt;
          if (boss.attackTimer <= 0) {
            boss.attackTimer = Math.max(0.55, (1.9 - 0.3 * boss.phase) / tuning.pressureMul);
            if (def.cogs) warnings.push({ x: rng.pick(def.cogs.cols), timer: 0.5 });
            if (boss.phase >= 3 && def.lightning) {
              strikes.push({ x: rng.pick(def.lightning.cols), phase: "warn", timer: 0.55 });
            }
          }
        }
      }
    }

    // ---- Rival / elite (World 2-2, 3-2, 4-2) ----
    if (rival && !rival.dead) {
      const nearPlayer = Math.abs(player.x - rival.x) < 110 && player.y > rival.baseY - 34;
      const chase = nearPlayer ? 1.18 : 1;
      rival.x += rival.dir * rival.speed * chase * dt;
      if (rival.x < rival.minX) {
        rival.x = rival.minX;
        rival.dir = 1;
      } else if (rival.x > rival.maxX) {
        rival.x = rival.maxX;
        rival.dir = -1;
      }
      rival.jumpTimer -= dt;
      if (rival.jumpTimer <= 0 && rival.y >= rival.baseY - 0.1) {
        rival.vy = -188;
        rival.jumpTimer = 2.4 / tuning.pressureMul;
      }
      if (rival.y < rival.baseY - 0.01 || rival.vy < 0) {
        rival.vy += GRAVITY * dt;
        rival.y += rival.vy * dt;
        if (rival.y >= rival.baseY) {
          rival.y = rival.baseY;
          rival.vy = 0;
        }
      }
      rival.frame += dt * 6;
      if (rival.invuln > 0) rival.invuln = Math.max(0, rival.invuln - dt);
    }

    // ---- Player input ----
    if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    if (stun <= 0 && isHit(input, A)) jumpBuffer = JUMP_BUFFER;
    const holdUp = stun <= 0 && (isDown(input, UP) || isHit(input, UP));
    const holdDown = stun <= 0 && (isDown(input, DOWN) || isHit(input, DOWN));
    const axisX = stun > 0 ? 0 : readAxisX(input);
    if (axisX !== 0) player.facing = axisX;
    const jumpSpeed = JUMP_SPEED * (springTimer > 0 ? 1.32 : 1);
    const runSpeed = RUN_SPEED * (shoesTimer > 0 ? 1.35 : 1);

    // B = Wind Dash (short invulnerable burst, World 2+).
    if (
      world >= 2 &&
      stun <= 0 &&
      isHit(input, B) &&
      player.dashCooldown <= 0 &&
      player.dashTimer <= 0
    ) {
      let dx = axisX;
      let dy = holdUp ? -1 : holdDown ? 1 : 0;
      if (dx === 0 && dy === 0) dx = player.facing || 1;
      if (dx !== 0 && dy === 0) dy = -0.25;
      const len = Math.hypot(dx, dy) || 1;
      player.dashDirX = dx / len;
      player.dashDirY = dy / len;
      player.dashTimer = WIND_DASH_TIME;
      player.dashCooldown = WIND_DASH_COOLDOWN;
      player.climbing = null;
      player.onGround = false;
      player.riding = null;
      player.vx = player.dashDirX * WIND_DASH_SPEED;
      player.vy = player.dashDirY * WIND_DASH_SPEED * 0.85;
      invuln = Math.max(invuln, 0.24);
      spawnSparks(player.x, player.y - 7, [pal.accent, pal.accent2, "#ffffff"], 8, 70);
      addPopup(player.x, player.y - 20, "WIND DASH!", pal.accent2);
      if (tutorialTip) tutorialTip = null;
    }

    // World 3+ mastery verb: X = Chime Pulse (optional shockwave; never required).
    if (
      world >= 3 &&
      stun <= 0 &&
      isHit(input, X) &&
      pulseCooldown <= 0
    ) {
      pulseTimer = PULSE_TIME;
      pulseCooldown = PULSE_COOLDOWN;
      invuln = Math.max(invuln, 0.42);
      const cx = player.x;
      const cy = player.y - 7;
      spawnSparks(cx, cy, [pal.accent, pal.accent2, "#ffffff"], 16, 115);
      addPopup(cx, cy - 14, "CHIME PULSE!", pal.accent2);
      if (tutorialTip) tutorialTip = null;
      for (const c of cogs) {
        if (c.dead) continue;
        if (Math.hypot(c.x - cx, c.y - cy) <= PULSE_RADIUS) {
          c.dead = true;
          addScore(40);
          spawnSparks(c.x, c.y, ["#e07a4a", "#ffd6a0", "#ffe27a"], 6, 65);
        }
      }
      cogs = cogs.filter((c) => !c.dead);
      for (const s of sentries) {
        if (s.dead) continue;
        if (Math.hypot(s.x - cx, s.y - 6 - cy) <= PULSE_RADIUS) {
          s.hp -= 1;
          if (s.hp <= 0) {
            s.dead = true;
            const gain = addScore(120);
            addPopup(s.x, s.y - 20, `+${gain}`, "#ffe27a");
            spawnSparks(s.x, s.y - 6, ["#f0c684", "#ffd447", "#ff8a6b"], 10, 85);
          } else {
            const gain = addScore(40);
            addPopup(s.x, s.y - 20, `CLANG! +${gain}`, "#ffe27a");
            spawnSparks(s.x, s.y - 8, ["#f0c684", "#ffd447", "#8f806a"], 6, 65);
          }
        }
      }
      sentries = sentries.filter((s) => !s.dead);
      for (const b of bats) {
        if (b.dead) continue;
        if (Math.hypot(b.x - cx, b.y - cy) <= PULSE_RADIUS) {
          b.hp -= 1;
          if (b.hp <= 0) {
            b.dead = true;
            const gain = addScore(100);
            addPopup(b.x, b.y - 12, `+${gain}`, "#ffe27a");
            spawnSparks(b.x, b.y, ["#8a72d6", "#ffd447", "#fff"], 9, 80);
          } else {
            const gain = addScore(35);
            addPopup(b.x, b.y - 12, `CLANG! +${gain}`, "#ffe27a");
            spawnSparks(b.x, b.y, ["#8a72d6", "#ffd447", "#c9b8ff"], 5, 60);
          }
        }
      }
      bats = bats.filter((b) => !b.dead);
    }

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - dt);
      player.climbing = null;
      player.onGround = false;
      player.riding = null;
      player.vx = player.dashDirX * WIND_DASH_SPEED;
      player.vy = player.dashDirY * WIND_DASH_SPEED * 0.85;
      player.x = clamp(player.x + player.vx * dt, 6, W - 6);
      const prevY = player.y;
      player.y = clamp(player.y + player.vy * dt, HUD_H + PLAYER_H + 2, H - 2);
      if (player.dashDirY > 0) {
        const landed = platformLanding(player.x, prevY, player.y);
        if (landed) {
          player.y = landed.top;
          player.vy = 0;
          player.onGround = true;
          player.riding = landed.ref || null;
          player.dashTimer = 0;
        }
      }
    } else {
    // ---- Climbing ----
    if (player.climbing) {
      const lad = player.climbing;
      if (stun > 0) {
        player.climbing = null;
        player.onGround = false;
        player.vy = 0;
        player.riding = null;
      } else if (jumpBuffer > 0) {
        player.climbing = null;
        player.onGround = false;
        player.riding = null;
        player.vy = -jumpSpeed;
        player.vx = axisX * runSpeed;
        jumpBuffer = 0;
        coyote = 0;
      } else {
        const dx = lad.x - player.x;
        if (Math.abs(dx) > 0.1) {
          const step = Math.min(Math.abs(dx), 150 * dt);
          player.x += Math.sign(dx) * step;
        }
        const dirY = (holdDown ? 1 : 0) - (holdUp ? 1 : 0);
        player.y += dirY * CLIMB_SPEED * dt;
        player.vy = 0;
        if (player.y <= lad.y1) {
          player.y = lad.y1;
          player.x = lad.x;
          player.climbing = null;
          player.onGround = true;
          player.riding = null;
          player.vy = 0;
        } else if (player.y >= lad.y2) {
          player.y = lad.y2;
          player.x = lad.x;
          player.climbing = null;
          player.onGround = true;
          player.riding = null;
          player.vy = 0;
        }
      }
    }

    // ---- Standing, running, jumping, falling ----
    if (!player.climbing) {
      if (player.onGround) {
        const support = platformUnder(player.x, player.y);
        if (!support) {
          player.onGround = false;
          player.riding = null;
          coyote = COYOTE_TIME;
        } else {
          player.y = support.top;
          player.riding = support.ref || null;
          if (stun <= 0) {
            if (holdUp) {
              const lad = ladderAt(player.x, player.y, "bottom");
              if (lad) {
                player.climbing = lad;
                player.onGround = false;
                player.riding = null;
                player.vy = 0;
                player.y -= 0.5;
              }
            } else if (holdDown) {
              const lad = ladderAt(player.x, player.y, "top");
              if (lad) {
                player.climbing = lad;
                player.onGround = false;
                player.riding = null;
                player.vy = 0;
                player.x = lad.x;
                player.y += 0.5;
              }
            }
          }
        }
      }

      if (!player.climbing) {
        if (jumpBuffer > 0 && stun <= 0 && (player.onGround || coyote > 0)) {
          player.vy = -jumpSpeed;
          player.onGround = false;
          player.climbing = null;
          player.riding = null;
          jumpBuffer = 0;
          coyote = 0;
          spawnSparks(player.x, player.y, ["#c9b58f", "#8f806a"], 3, 26);
        }

        player.vx = axisX * runSpeed;
        player.x += player.vx * dt;
        player.x = clamp(player.x, 6, W - 6);

        if (player.onGround) {
          const support = platformUnder(player.x, player.y);
          if (!support) {
            player.onGround = false;
            player.riding = null;
            coyote = COYOTE_TIME;
          } else {
            player.y = support.top;
            player.riding = support.ref || null;
          }
        }

        if (!player.onGround) {
          const prevY = player.y;
          player.vy = Math.min(MAX_FALL, player.vy + GRAVITY * dt);
          player.y += player.vy * dt;
          if (player.vy >= 0) {
            const landed = platformLanding(player.x, prevY, player.y);
            if (landed) {
              const fallSpeed = player.vy;
              player.y = landed.top;
              player.vy = 0;
              player.onGround = true;
              player.riding = landed.ref || null;
              coyote = 0;
              if (fallSpeed > 120) {
                spawnSparks(player.x, player.y, ["#c9b58f", "#8f806a"], 4, 30);
              }
            }
          }
        }
      }
    }

    }
    if (jumpBuffer > 0) jumpBuffer = Math.max(0, jumpBuffer - dt);

    // ---- Wind drafts (World 3+) ----
    for (const d of drafts) {
      if (player.x < d.x1 - 2 || player.x > d.x2 + 2 || player.y < d.y1 || player.y > d.y2 + 2) continue;
      const w = 0.55 + 0.45 * Math.sin((levelTime * Math.PI * 2) / d.cycle + (d.phase || 0));
      if (w <= 0.05) continue;
      if (d.kind === "up") {
        if (!player.climbing) {
          player.vy = Math.max(-165, player.vy - d.force * w * dt);
          if (player.onGround && d.force * w > 55) {
            player.onGround = false;
            player.riding = null;
            player.vy -= 12;
          }
        }
      } else if (!player.climbing) {
        player.x = clamp(player.x + d.dir * d.force * w * dt, 6, W - 6);
      }
    }

    // ---- Progress score for gaining new height ----
    if (player.y < minFeetY) minFeetY = player.y;
    const tier = Math.max(0, Math.floor((230 - minFeetY) / 12));
    if (tier > lastTier) {
      addScore((tier - lastTier) * 10);
      lastTier = tier;
    }

    // ---- Goal check ----
    if (goal) {
      const nearGoal = Math.abs(player.y - goal.y) <= 2.5 && Math.abs(player.x - goal.x) <= 16;
      if (goal.type === "finalBell") {
        if ((!boss || boss.dead) && nearGoal) {
          if (level >= MAX_LEVELS) winGame();
          else clearLevel();
          return;
        }
      } else if (goal.requiresRival && rival && !rival.dead) {
        if (nearGoal && !goal.hintShown) {
          goal.hintShown = true;
          addPopup(goal.x, goal.y - 18, `DEFEAT ${rival.name || "THE RIVAL"}!`, pal.danger);
        }
      } else if (Math.abs(player.y - goal.y) <= 2.5 && Math.abs(player.x - goal.x) <= 13) {
        clearLevel();
        return;
      }
    }

    // ---- Pickups ----
    for (const p of pickups) {
      if (p.taken) continue;
      if (
        Math.abs(player.x - p.x) < 10 &&
        p.y + 8 > player.y - PLAYER_H &&
        p.y - 8 < player.y
      ) {
        collectPickup(p);
      }
    }

    // ---- Hazard collisions ----
    for (const g of gears) {
      if (invuln > 0 || state !== "playing") break;
      const nx = clamp(g.x, player.x - PLAYER_HALF_W, player.x + PLAYER_HALF_W);
      const ny = clamp(g.y, player.y - PLAYER_H, player.y);
      const dx = g.x - nx;
      const dy = g.y - ny;
      if (dx * dx + dy * dy <= 7.2 * 7.2) {
        hurtPlayer(g.x, "RATCHET GEAR");
        break;
      }
    }

    if (state === "playing" && invuln <= 0) {
      for (const p of pendulums) {
        if (circleHitsPlayer(player.x, player.y, p.bx, p.by, p.r)) {
          hurtPlayer(p.bx, "PENDULUM");
          break;
        }
      }
    }

    if (state === "playing" && invuln <= 0) {
      for (const c of cogs) {
        if (c.dead) continue;
        if (
          Math.abs(c.x - player.x) < 4 + PLAYER_HALF_W &&
          c.y + 4 > player.y - PLAYER_H &&
          c.y - 4 < player.y
        ) {
          c.dead = true;
          spawnSparks(c.x, c.y, ["#e07a4a", "#ffd6a0", "#8a6226"], 6, 55);
          hurtPlayer(c.x, "FALLING COG");
          break;
        }
      }
      cogs = cogs.filter((c) => !c.dead);
    }

    if (state === "playing") {
      for (const s of sentries) {
        if (s.dead) continue;
        const dx = Math.abs(player.x - s.x);
        const boxTop = s.y - 13;
        if (dx < 10) {
          // Stomp from above (durability scales with cycle).
          if (player.vy > 0 && player.y >= boxTop - 5 && player.y <= s.y - 5) {
            s.hp -= 1;
            player.vy = -185;
            player.onGround = false;
            player.riding = null;
            player.climbing = null;
            if (s.hp > 0) {
              const gain = addScore(40);
              addPopup(s.x, boxTop - 6, `CLANG! +${gain}`, "#ffe27a");
              spawnSparks(s.x, boxTop + 4, ["#f0c684", "#ffd447", "#8f806a"], 6, 65);
            } else {
              s.dead = true;
              const gain = addScore(120);
              addPopup(s.x, boxTop - 6, `+${gain}`, "#ffe27a");
              spawnSparks(s.x, boxTop + 4, ["#f0c684", "#ffd447", "#ff8a6b"], 10, 85);
            }
            continue;
          }
          if (
            state === "playing" &&
            invuln <= 0 &&
            player.y > boxTop &&
            player.y - PLAYER_H < s.y
          ) {
            hurtPlayer(s.x, "WIND-UP SENTRY");
            break;
          }
        }
      }
      sentries = sentries.filter((s) => !s.dead);
    }

    if (state === "playing") {
      for (const b of bats) {
        if (b.dead) continue;
        const dx = Math.abs(player.x - b.x);
        const boxTop = b.y - 5;
        if (dx < 9 && player.y > boxTop && player.y - PLAYER_H < b.y + 5) {
          if (player.vy > 0 && player.y <= b.y + 5) {
            b.hp -= 1;
            player.vy = -180;
            player.onGround = false;
            player.riding = null;
            player.climbing = null;
            if (b.hp > 0) {
              const gain = addScore(35);
              addPopup(b.x, boxTop - 6, `CLANG! +${gain}`, "#ffe27a");
              spawnSparks(b.x, b.y, ["#8a72d6", "#ffd447", "#c9b8ff"], 5, 60);
            } else {
              b.dead = true;
              const gain = addScore(100);
              addPopup(b.x, boxTop - 6, `+${gain}`, "#ffe27a");
              spawnSparks(b.x, b.y, ["#8a72d6", "#ffd447", "#fff"], 9, 80);
            }
            continue;
          }
          if (state === "playing" && invuln <= 0) {
            hurtPlayer(b.x, "WIND-UP BAT");
            break;
          }
        }
      }
      bats = bats.filter((b) => !b.dead);
    }

    if (state === "playing" && invuln <= 0) {
      for (const s of strikes) {
        if (s.phase !== "hit") continue;
        if (Math.abs(player.x - s.x) <= 5) {
          hurtPlayer(s.x, "LIGHTNING");
          break;
        }
      }
    }

    if (state === "playing" && invuln <= 0) {
      for (const s of springTraps) {
        if (s.ext <= 5) continue;
        const tipX = s.x + s.dir * s.ext;
        const x1 = Math.min(s.x, tipX);
        const x2 = Math.max(s.x, tipX);
        if (overlapPlayer(player.x, player.y, x1, s.y - 5, x2, s.y + 5)) {
          hurtPlayer(tipX, "SPRING TRAP");
          break;
        }
      }
    }

    if (state === "playing" && invuln <= 0) {
      for (const p of pistons) {
        if (p.ext <= 0.5) continue;
        const halfW = (p.width || 20) / 2;
        const headBottom = p.headBottom;
        if (overlapPlayer(player.x, player.y, p.x - halfW, headBottom - 10, p.x + halfW, headBottom)) {
          hurtPlayer(p.x, "PISTON HAMMER");
          break;
        }
      }
    }

    if (state === "playing" && invuln <= 0) {
      for (const o of orbits) {
        const pts = o.points && o.points.length ? o.points : orbitPoints(o, levelTime);
        for (const pt of pts) {
          if (circleHitsPlayer(player.x, player.y, pt.x, pt.y, o.r || 4)) {
            hurtPlayer(pt.x, "SPARK ORBIT");
            break;
          }
        }
        if (hitBeat || defeatBeat) break;
      }
    }

    if (state === "playing" && boss && !boss.dead) {
      const topY = boss.y - boss.height;
      if (
        player.vy > 0 &&
        Math.abs(player.x - boss.x) <= 16 &&
        player.y >= topY - 6 &&
        player.y <= topY + 16
      ) {
        player.y = Math.min(player.y, topY);
        player.vy = -195;
        player.onGround = false;
        player.riding = null;
        player.climbing = null;
        if (boss.invuln <= 0) {
          boss.hp -= 1;
          boss.invuln = 1.2;
          const gain = addScore(250);
          addPopup(boss.x, topY - 12, `CLANG! +${gain}`, "#ffe27a");
          spawnSparks(boss.x, topY, ["#ffe9a8", "#ffd447", "#8fe8ff"], 12, 110);
          if (boss.hp <= 0) {
            boss.hp = 0;
            boss.dead = true;
            const bonus = addScore(500);
            addPopup(boss.x, topY - 16, `${boss.name} DOWN! +${bonus}`, "#8fe8ff");
            spawnSparks(boss.x, topY + 10, ["#ffe9a8", "#ff8a6b", "#8fe8ff", "#ffd447"], 24, 130);
            message =
              def.world === 4
                ? "The Zenith Engine falls silent! Claim the core at the summit!"
                : def.world === 3
                  ? "The Tempest Governor shatters! Steady the Storm Vane!"
                  : def.id === 6
                    ? "The Arch-Horologer shatters! Claim the Crown Escapement at the Crown Dial!"
                    : "The Warden winds down. Ring the Great Bell!";
          }
        } else {
          spawnSparks(boss.x, topY, ["#8f806a", "#c9b58f"], 4, 50);
        }
      } else if (
        invuln <= 0 &&
        overlapPlayer(player.x, player.y, boss.x - 9, topY + 10, boss.x + 9, boss.y)
      ) {
        hurtPlayer(boss.x, boss.name || "WARDEN");
      }
    }

    // ---- Rival / elite collision ----
    if (state === "playing" && rival && !rival.dead) {
      const topY = rival.y - rival.height;
      const halfW = (rival.width || 16) / 2;
      if (
        player.vy > 0 &&
        Math.abs(player.x - rival.x) <= halfW + 3 &&
        player.y >= topY - 6 &&
        player.y <= topY + 16
      ) {
        player.y = Math.min(player.y, topY);
        player.vy = -195;
        player.onGround = false;
        player.riding = null;
        player.climbing = null;
        if (rival.invuln <= 0) {
          rival.hp -= 1;
          rival.invuln = 1.1;
          const gain = addScore(220);
          addPopup(rival.x, topY - 12, `CLANG! +${gain}`, "#ffe27a");
          spawnSparks(rival.x, topY, ["#ffe9a8", "#ffd447", "#ff7e9a"], 12, 110);
          if (rival.hp <= 0) {
            rival.hp = 0;
            rival.dead = true;
            const bonus = addScore(400);
            const rivalTag = String(rival.name || "RIVAL").split(" ").pop();
            addPopup(rival.x, topY - 16, `${rivalTag} DOWN! +${bonus}`, "#8fe8ff");
            spawnSparks(rival.x, topY + 10, ["#ffe9a8", "#ff8a6b", "#8fe8ff", "#ffd447"], 22, 125);
            message =
              def.world === 4
                ? "Forgemaster Kruz yields the forge. Climb to the core gate!"
                : def.world === 3
                  ? "Ratchet-Marshal Halyard yields the belfry. Climb to the mark!"
                  : "Cogwright Vex yields the gallery. Climb to the mark!";
          }
        } else {
          spawnSparks(rival.x, topY, ["#8f806a", "#c9b58f"], 4, 50);
        }
      } else if (
        invuln <= 0 &&
        overlapPlayer(player.x, player.y, rival.x - halfW, topY + 8, rival.x + halfW, rival.y)
      ) {
        hurtPlayer(rival.x, rival.name || "COGWRIGHT VEX");
      }
    }

    if (state !== "playing" || hitBeat || defeatBeat) return;

    // Particles + popups.
    updateParticles(dt);

    // ---- Timer ----
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      if (!defeatBeat) startDefeatBeat("MIDNIGHT STRUCK");
      return;
    }
  };

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  const drawPlatform = (ctx, p, colors) => {
    const w = p.x2 - p.x1;
    const y = p.top;
    const isBell = p.kind === "bell";
    const top = isBell ? colors.bellTop || colors.top : colors.top;
    const hi = isBell ? colors.bellHi || colors.hi : colors.hi;
    const h = p.kind === "floor" ? 10 : 7;
    rect(ctx, p.x1, y + 2, w, h, colors.dark);
    rect(ctx, p.x1, y, w, 3, top);
    rect(ctx, p.x1, y + 3, w, 2, colors.mid);
    rect(ctx, p.x1, y + 5, w, 2, colors.low);
    for (let x = p.x1 + 12; x < p.x2 - 4; x += 18) {
      rect(ctx, x, y, 1, h, colors.low);
      rect(ctx, x + 6, y, 6, 1, hi);
    }
    rect(ctx, p.x1, y, 2, h, colors.rail);
    rect(ctx, p.x2 - 2, y, 2, h, colors.rail);
    rect(ctx, p.x1 + 2, y + h, 3, 2, colors.railDark);
    rect(ctx, p.x2 - 5, y + h, 3, 2, colors.railDark);
    if (p.kind === "iron") {
      for (let x = p.x1 + 8; x < p.x2 - 4; x += 14) {
        rect(ctx, x, y + 2, 2, 2, hi);
      }
    }
  };

  const drawLadder = (ctx, l) => {
    const c = pal.ladder;
    rect(ctx, l.x - 7, l.y1, 2, l.y2 - l.y1, c.side);
    rect(ctx, l.x + 5, l.y1, 2, l.y2 - l.y1, c.side);
    rect(ctx, l.x - 7, l.y1, 1, l.y2 - l.y1, c.hi);
    rect(ctx, l.x + 5, l.y1, 1, l.y2 - l.y1, c.hi);
    for (let y = l.y1 + 4; y < l.y2; y += 5) {
      rect(ctx, l.x - 6, y, 12, 2, c.rung);
      rect(ctx, l.x - 6, y + 1, 12, 1, c.rungLo);
    }
  };

  const drawMover = (ctx, m) => {
    const cx = Math.round(m.x + m.w / 2);
    const f = ((Math.floor(levelTime * 4 + m.min * 0.1) % 8) + 8) % 8;
    // Rotating cog tucked below the carrying deck.
    drawSprite(ctx, GEAR_FRAMES[f], pal.gearPal, cx - 8, Math.round(m.y) + 3);
    drawSprite(ctx, GEAR_FRAMES[(f + 4) % 8], pal.gearPal, Math.round(m.x) - 2, Math.round(m.y) + 4);
    drawSprite(ctx, GEAR_FRAMES[(f + 4) % 8], pal.gearPal, Math.round(m.x + m.w) - 15, Math.round(m.y) + 4);
    // Deck.
    const x = Math.round(m.x);
    const y = Math.round(m.y);
    rect(ctx, x, y + 2, m.w, 6, pal.platform.dark);
    rect(ctx, x, y, m.w, 3, pal.platform.top);
    rect(ctx, x, y, m.w, 1, pal.platform.hi);
    rect(ctx, x, y + 3, m.w, 2, pal.platform.mid);
    for (let i = x + 5; i < x + m.w - 3; i += 8) {
      rect(ctx, i, y + 1, 4, 1, pal.platform.hi);
      rect(ctx, i, y + 5, 1, 3, pal.platform.low);
    }
    rect(ctx, x, y, 2, 8, pal.platform.rail);
    rect(ctx, x + m.w - 2, y, 2, 8, pal.platform.rail);
  };

  const drawGoalBell = (ctx) => {
    if (!goal) return;
    const gx = Math.round(goal.x);
    const gy = Math.round(goal.y);
    if (goal.type === "finalBell") {
      const wobble = bellRing > 0 || (clearing && Boolean(cardBeat)) ? Math.round(Math.sin(elapsed * 20 + 1) * 2) : 0;
      const bx = gx + wobble;
      // Bracket and chains.
      rect(ctx, bx - 15, 30, 30, 3, pal.platform.rail);
      rect(ctx, bx - 12, 30, 4, 4, pal.platform.railDark);
      rect(ctx, bx + 8, 30, 4, 4, pal.platform.railDark);
      rect(ctx, bx - 2, 34, 4, 5, "#8a6226");
      // Bell dome.
      rect(ctx, bx - 5, 39, 10, 3, "#e6b24e");
      rect(ctx, bx - 9, 42, 18, 5, "#d2a144");
      rect(ctx, bx - 7, 42, 3, 5, "#ffe9a8");
      rect(ctx, bx - 12, 47, 24, 5, "#c9973b");
      rect(ctx, bx - 15, 52, 30, 5, "#d2a144");
      rect(ctx, bx - 14, 53, 3, 4, "#fff1b8");
      rect(ctx, bx - 16, 57, 32, 3, "#8a6226");
      rect(ctx, bx - 2, 60, 4, 4, "#8a6226");
      rect(ctx, bx - 3, 63, 6, 2, "#ffe9a8");
      // Pull rope down to the arena.
      rect(ctx, bx - 1, 65, 2, 19, "#c9b58f");
      rect(ctx, bx - 4, 83, 8, 3, "#ffe27a");
      rect(ctx, bx - 2, 86, 4, 2, "#c9a26a");
      if (boss && !boss.dead) {
        // Locked: red chain across the bell and dim core.
        const blink = Math.floor(elapsed * 4) % 2 === 0;
        rect(ctx, bx - 15, 49, 30, 2, blink ? "#ff8a6b" : "#8a3a3a");
        rect(ctx, bx - 8, 49, 16, 2, "#2a1a22");
      } else {
        const sparkle = Math.floor(elapsed * 5) % 2 === 0;
        rect(ctx, bx - 9, 44, 2, 2, sparkle ? "#fff" : "#ffe9a8");
        rect(ctx, bx + 6, 51, 2, 2, sparkle ? "#ffe9a8" : "#fff");
        if (sparkle) {
          rect(ctx, bx + 12, 46, 1, 1, "#8fe8ff");
          rect(ctx, bx - 14, 55, 1, 1, "#8fe8ff");
        }
      }
      return;
    }
    // Section chime / lever stand.
    const swing = Boolean(cardBeat) || clearing ? Math.round(Math.sin(elapsed * 26) * 2) : 0;
    rect(ctx, gx - 14, gy - 3, 28, 3, "#2a1f18");
    rect(ctx, gx - 12, gy - 24, 3, 22, pal.platform.rail);
    rect(ctx, gx + 9, gy - 24, 3, 22, pal.platform.rail);
    rect(ctx, gx - 12, gy - 24, 1, 22, pal.platform.hi || "#d2a144");
    rect(ctx, gx - 14, gy - 27, 28, 4, "#c9a26a");
    rect(ctx, gx - 14, gy - 27, 28, 1, "#fff1b8");
    const bx = gx + swing;
    rect(ctx, bx - 3, gy - 23, 6, 2, "#8a6226");
    rect(ctx, bx - 6, gy - 21, 12, 3, "#e6b24e");
    rect(ctx, bx - 8, gy - 18, 16, 4, "#c9973b");
    rect(ctx, bx - 5, gy - 18, 2, 5, "#ffe9a8");
    rect(ctx, bx - 9, gy - 14, 18, 3, "#d2a144");
    rect(ctx, bx - 10, gy - 11, 20, 3, "#8a6226");
    rect(ctx, bx - 2, gy - 8, 4, 3, "#ffe9a8");
    // Side pull handle.
    rect(ctx, gx + 13, gy - 10, 4, 2, pal.accent);
    rect(ctx, gx + 15, gy - 8, 2, 7, "#8f5f32");
    const sparkle = Math.floor(elapsed * 3) % 2 === 0;
    rect(ctx, bx - 7, gy - 20, 2, 2, sparkle ? "#fff" : "#ffe9a8");
  };

  const drawPickup = (ctx, p) => {
    const x = Math.round(p.x);
    const y = Math.round(p.y) + Math.round(Math.sin(levelTime * 4 + p.phase) * 2);
    const twinkle = Math.floor(levelTime * 4 + p.phase) % 2 === 0;
    if (p.kind === "token") {
      rect(ctx, x - 4, y - 5, 8, 10, "#ffd447");
      rect(ctx, x - 5, y - 4, 10, 8, "#ffd447");
      rect(ctx, x - 3, y - 3, 6, 6, "#b9862f");
      rect(ctx, x - 2, y - 3, 4, 5, "#fff1b8");
      rect(ctx, x - 1, y - 2, 1, 3, "#5a3a20");
      rect(ctx, x - 1, y, 3, 1, "#5a3a20");
      if (twinkle) rect(ctx, x - 5, y - 6, 1, 1, "#fff");
    } else if (p.kind === "key") {
      // Wind-up key: bow at top, shaft and bit below.
      rect(ctx, x - 4, y - 6, 8, 2, "#ffd447");
      rect(ctx, x - 5, y - 5, 2, 4, "#ffd447");
      rect(ctx, x + 3, y - 5, 2, 4, "#ffd447");
      rect(ctx, x - 4, y - 2, 8, 2, "#ffd447");
      rect(ctx, x - 1, y, 2, 6, "#e6b24e");
      rect(ctx, x + 1, y + 2, 3, 2, "#e6b24e");
      rect(ctx, x + 1, y + 4, 2, 2, "#e6b24e");
      if (twinkle) rect(ctx, x - 3, y - 5, 1, 1, "#fff7d6");
    } else if (p.kind === "shield") {
      rect(ctx, x - 4, y - 5, 8, 2, "#8fe8ff");
      rect(ctx, x - 5, y - 3, 10, 4, "#4fb3d9");
      rect(ctx, x - 4, y - 3, 8, 2, "#8fe8ff");
      rect(ctx, x - 3, y + 1, 6, 3, "#4fb3d9");
      rect(ctx, x - 1, y + 4, 2, 2, "#4fb3d9");
      rect(ctx, x - 2, y - 1, 4, 4, "#e6fdff");
      rect(ctx, x - 1, y, 2, 2, "#4fb3d9");
      if (twinkle) rect(ctx, x + 4, y - 5, 1, 1, "#fff");
    } else if (p.kind === "shoes") {
      rect(ctx, x - 3, y - 1, 4, 4, "#e07a3f");
      rect(ctx, x - 3, y + 1, 7, 2, "#e07a3f");
      rect(ctx, x - 2, y - 1, 2, 2, "#ffb36b");
      rect(ctx, x - 4, y - 3, 3, 1, "#fff");
      rect(ctx, x - 2, y - 4, 2, 1, "#fff");
      rect(ctx, x + 1, y - 3, 2, 1, "#fff");
      rect(ctx, x, y + 3, 4, 1, "#8a4f24");
      if (twinkle) rect(ctx, x + 4, y, 1, 1, "#fff");
    } else if (p.kind === "spring") {
      rect(ctx, x - 4, y - 5, 8, 2, "#8fe8ff");
      rect(ctx, x - 4, y + 3, 8, 2, "#8fe8ff");
      rect(ctx, x - 3, y - 3, 5, 1, "#ffe27a");
      rect(ctx, x - 1, y - 2, 4, 1, "#4fb3d9");
      rect(ctx, x - 3, y - 1, 5, 1, "#ffe27a");
      rect(ctx, x - 1, y, 4, 1, "#4fb3d9");
      rect(ctx, x - 3, y + 1, 5, 1, "#ffe27a");
      if (twinkle) rect(ctx, x + 4, y - 5, 1, 1, "#fff");
    } else if (p.kind === "x2") {
      rect(ctx, x - 5, y - 5, 10, 10, "#a846d9");
      rect(ctx, x - 4, y - 6, 8, 12, "#a846d9");
      rect(ctx, x - 3, y - 4, 6, 8, "#6b228f");
      text(ctx, "x2", x, y - 4, { color: "#ffd6ff", size: 7, align: "center" });
      if (twinkle) rect(ctx, x + 5, y - 6, 1, 1, "#fff");
    }
  };

  const drawPendulum = (ctx, p) => {
    // Mount.
    rect(ctx, p.ax - 5, p.ay - 4, 10, 6, pal.pendulum.mount);
    rect(ctx, p.ax - 3, p.ay, 6, 3, pal.pendulum.armHi);
    rect(ctx, p.ax - 2, p.ay - 2, 4, 2, "#ffe9a8");
    // Arm as pixel segments.
    const segs = Math.max(4, Math.ceil(p.length / 2));
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const x = Math.round(p.ax + (p.bx - p.ax) * t);
      const y = Math.round(p.ay + (p.by - p.ay) * t);
      rect(ctx, x - 1, y - 1, 2, 2, pal.pendulum.arm);
      if (i % 4 === 0) rect(ctx, x, y - 1, 1, 1, pal.pendulum.armHi);
    }
    // Bob: large rotating gear-weight.
    const f = ((Math.floor(levelTime * 6 + p.phase * 3) % 8) + 8) % 8;
    drawSprite(ctx, GEAR_FRAMES[f], pal.pendulum.bobPal, Math.round(p.bx) - 8, Math.round(p.by) - 8);
    rect(ctx, Math.round(p.bx) - 2, Math.round(p.by) - 2, 4, 4, "#fff1b8");
  };

  const drawSpringTrap = (ctx, s) => {
    const x = Math.round(s.x);
    const y = Math.round(s.y);
    const ext = s.ext;
    // Wall plate.
    rect(ctx, x - 3, y - 9, 6, 18, "#3a2432");
    rect(ctx, x - 3, y - 9, 2, 18, "#6b4a5a");
    // Coil.
    const steps = Math.max(1, Math.floor(ext / 3));
    for (let i = 0; i < steps; i++) {
      const px = x + s.dir * (3 + i * 3);
      const off = i % 2 === 0 ? -3 : 3;
      rect(ctx, px, y + off, 3, 4, i % 2 === 0 ? "#8fe8ff" : "#ffe27a");
    }
    // Padded head.
    if (ext > 4) {
      const tip = x + s.dir * ext;
      const hx = s.dir > 0 ? tip : tip - 6;
      rect(ctx, hx, y - 7, 6, 14, "#e07a3a");
      rect(ctx, hx + (s.dir > 0 ? 2 : 1), y - 5, 3, 10, "#ffb36b");
      rect(ctx, hx, y - 7, 6, 2, "#ffe27a");
      rect(ctx, hx, y + 5, 6, 2, "#8a3a24");
    }
  };

  const drawDrafts = (ctx) => {
    for (const d of drafts) {
      const w = 0.55 + 0.45 * Math.sin((levelTime * Math.PI * 2) / d.cycle + (d.phase || 0));
      if (w <= 0.05) continue;
      const alpha = (0.14 + 0.24 * w).toFixed(2);
      const spanX = Math.max(8, d.x2 - d.x1);
      const spanY = Math.max(8, d.y2 - d.y1);
      rect(ctx, d.x1, d.y1, d.x2 - d.x1, d.y2 - d.y1, `rgba(143,232,255,${(0.025 + 0.04 * w).toFixed(2)})`);
      if (d.kind === "up") {
        for (let i = 0; i < 6; i++) {
          const x = d.x1 + 4 + ((i * 17) % Math.max(8, spanX - 8));
          const off = (levelTime * 48 * (0.6 + w) + i * 23) % spanY;
          const y = d.y2 - off;
          rect(ctx, x, Math.max(d.y1, y - 8), 2, Math.min(10, y - d.y1 + 2), `rgba(143,232,255,${alpha})`);
          rect(ctx, x - 2, Math.max(d.y1, y - 4), 6, 2, `rgba(230,247,255,${alpha})`);
        }
      } else {
        for (let i = 0; i < 7; i++) {
          const y = d.y1 + 4 + ((i * 13) % Math.max(8, spanY - 8));
          const off = (levelTime * 56 * (0.6 + w) + i * 37) % spanX;
          const raw = d.dir > 0 ? off : spanX - off;
          const x = clamp(d.x1 + raw, d.x1, d.x2 - 12);
          rect(ctx, Math.round(x), Math.round(y), 12, 1, `rgba(230,247,255,${alpha})`);
          rect(ctx, Math.round(clamp(x + d.dir * 4, d.x1, d.x2 - 2)), Math.round(y) - 1, 2, 3, `rgba(143,232,255,${alpha})`);
        }
      }
    }
  };

  const drawPistons = (ctx) => {
    for (const p of pistons) {
      const x = Math.round(p.x);
      const w = p.width || 20;
      const headBottom = Math.round(p.headBottom);
      const headTop = headBottom - 10;
      const railTop = Math.max(HUD_H + 2, p.topY - 18);
      rect(ctx, x - 3, railTop, 6, Math.max(2, p.topY - railTop + 2), "#2a2438");
      rect(ctx, x - 2, railTop + 1, 2, Math.max(2, p.topY - railTop), "#6b628f");
      const rodLen = Math.max(2, headTop - p.topY);
      rect(ctx, x - 2, Math.round(p.topY), 4, rodLen, "#8a7a5a");
      rect(ctx, x - 2, Math.round(p.topY), 1, rodLen, "#d6c49a");
      const blink = Math.floor(levelTime * 16) % 2 === 0;
      rect(ctx, x - w / 2, headTop, w, 10, "#3a2e4a");
      rect(ctx, x - w / 2, headTop, w, 3, p.state === 1 ? (blink ? "#ffd447" : "#ff8a6b") : "#c9b58f");
      rect(ctx, x - w / 2, headBottom - 3, w, 3, "#1f1830");
      if (p.state === 1 && blink) {
        const gy = Math.round(p.topY + p.len);
        rect(ctx, x - w / 2, gy - 1, w, 3, "#ffd447");
        rect(ctx, x - w / 2 - 3, gy, w + 6, 1, "#ff8a6b");
      } else if (p.state === 2) {
        rect(ctx, x - w / 2 - 2, headBottom, w + 4, 2, "#fff1b8");
      }
    }
  };

  const drawOrbits = (ctx) => {
    const pulse = Math.floor(levelTime * 8) % 2 === 0;
    for (const o of orbits) {
      const pts = orbitPoints(o, levelTime);
      for (let i = 0; i < 12; i++) {
        const ang = (o.phase || 0) + levelTime * o.speed + (i * Math.PI * 2) / 12;
        rect(ctx, Math.round(o.cx + Math.cos(ang) * o.radius), Math.round(o.cy + Math.sin(ang) * o.radius), 1, 1, "#3a4a7a");
      }
      const rad = Math.max(2, Math.round(o.r || 4));
      for (const pt of pts) {
        const px = Math.round(pt.x);
        const py = Math.round(pt.y);
        rect(ctx, px - rad, py - 1, rad * 2, 2, "#ffd447");
        rect(ctx, px - 1, py - rad, 2, rad * 2, "#ffd447");
        rect(ctx, px - rad + 1, py - rad + 1, (rad - 1) * 2, (rad - 1) * 2, pulse ? "#fff1b8" : "#8fe8ff");
        rect(ctx, px - 2, py - 2, 4, 4, "#ffffff");
      }
    }
  };

  const drawBoss = (ctx) => {
    if (!boss) return;
    const bx = Math.round(boss.x);
    const by = Math.round(boss.y);
    if (boss.dead) {
      // Slumped, powered-down Warden.
      rect(ctx, bx - 16, by - 9, 32, 9, "#3a2432");
      rect(ctx, bx - 12, by - 16, 24, 8, "#5a3a4a");
      rect(ctx, bx - 10, by - 20, 20, 5, "#4a2f3c");
      rect(ctx, bx - 5, by - 15, 10, 4, "#24141c");
      rect(ctx, bx - 9, by - 12, 3, 2, "#2a1a22");
      rect(ctx, bx + 6, by - 12, 3, 2, "#2a1a22");
      rect(ctx, bx - 2, by - 23, 4, 3, "#5a4a3a");
      if (Math.floor(elapsed * 4) % 2 === 0) rect(ctx, bx + 12, by - 24, 2, 2, "#6b5a70");
      return;
    }
    const topY = by - boss.height;
    const flash = boss.invuln > 0 && Math.floor(boss.invuln * 20) % 2 === 0;
    const phase = boss.phases > 1 ? boss.phase : 1;
    const bodyDark = flash ? "#fff7d6" : phase === 3 ? "#4a1f30" : phase === 2 ? "#3a2a3a" : "#4a3020";
    const bodyMid = flash ? "#ffffff" : phase === 3 ? "#c95a6a" : phase === 2 ? "#b87a9a" : "#b8863e";
    const bodyHi = flash ? "#fff" : phase === 3 ? "#ffb0c0" : phase === 2 ? "#f0b8d0" : "#f0c684";
    // Feet / legs.
    rect(ctx, bx - 11, by - 8, 7, 8, "#3a2418");
    rect(ctx, bx + 4, by - 8, 7, 8, "#3a2418");
    rect(ctx, bx - 13, by - 3, 10, 3, "#24140e");
    rect(ctx, bx + 3, by - 3, 10, 3, "#24140e");
    // Barrel body.
    rect(ctx, bx - 13, topY + 10, 26, 22, bodyDark);
    rect(ctx, bx - 11, topY + 12, 22, 18, bodyMid);
    rect(ctx, bx - 8, topY + 14, 16, 12, "#2a1a12");
    // Chest gear.
    const f = ((Math.floor(boss.frame) % 8) + 8) % 8;
    drawSprite(ctx, COG_FRAMES[f], { b: bodyHi, h: "#ffe9a8" }, bx - 4, topY + 15);
    // Arms.
    rect(ctx, bx - 19, topY + 12, 6, 14, bodyDark);
    rect(ctx, bx + 13, topY + 12, 6, 14, bodyDark);
    rect(ctx, bx - 20, topY + 15, 4, 9, bodyMid);
    rect(ctx, bx + 16, topY + 15, 4, 9, bodyMid);
    rect(ctx, bx - 21, topY + 23, 6, 4, bodyDark);
    rect(ctx, bx + 15, topY + 23, 6, 4, bodyDark);
    // Upper housing / face.
    rect(ctx, bx - 10, topY + 2, 20, 10, bodyDark);
    rect(ctx, bx - 8, topY + 4, 16, 5, bodyMid);
    rect(ctx, bx - 5, topY + 6, 3, 2, flash ? "#ffb0b0" : "#ff5a5a");
    rect(ctx, bx + 2, topY + 6, 3, 2, flash ? "#ffb0b0" : "#ff5a5a");
    rect(ctx, bx - 11, topY + 1, 4, 5, bodyDark);
    rect(ctx, bx + 7, topY + 1, 4, 5, bodyDark);
    // Weak point core dome.
    const coreCol = boss.invuln > 0 ? "#ffffff" : Math.floor(elapsed * 8) % 2 === 0 ? "#ffe27a" : "#8fe8ff";
    rect(ctx, bx - 7, topY, 14, 4, flash ? "#fff7d6" : "#c9973b");
    rect(ctx, bx - 5, topY - 4, 10, 5, coreCol);
    rect(ctx, bx - 3, topY - 5, 6, 2, "#fff7d6");
    if (phase >= 2) {
      // Second-phase shoulder horns and storm halo.
      rect(ctx, bx - 17, topY + 6, 4, 8, bodyHi);
      rect(ctx, bx + 13, topY + 6, 4, 8, bodyHi);
      rect(ctx, bx - 22, topY + 10, 5, 3, bodyMid);
      rect(ctx, bx + 17, topY + 10, 5, 3, bodyMid);
    }
    if (phase >= 3) {
      // Final-phase crown spikes and pulsing core ring.
      for (let i = 0; i < 5; i++) {
        const sx = bx - 10 + i * 5;
        rect(ctx, sx, topY + 1 - (i % 2 === 0 ? 4 : 2), 2, 5, "#ffd45a");
      }
      const ring = 13 + (Math.floor(elapsed * 8) % 2);
      rect(ctx, bx - ring, topY - 6, ring * 2, 1, "#ff8a6b");
      rect(ctx, bx - ring, topY + 1, ring * 2, 1, "#ffd45a");
    }
  };

  const drawBossBar = (ctx) => {
    if (!boss || boss.dead) return;
    const tag =
      boss.phases > 1 ? `${boss.name || "WARDEN"} P${boss.phase}/${boss.phases}` : boss.name || "WARDEN";
    text(ctx, tag, 152, HUD_H + 4, { color: "#ffd6a0", size: 7, align: "right" });
    if (boss.maxHp <= 10) {
      for (let i = 0; i < boss.maxHp; i++) {
        const px = 158 + i * 15;
        if (px + 12 > W - 4) break;
        rect(ctx, px, HUD_H + 4, 12, 5, "#2a1620");
        rect(ctx, px + 1, HUD_H + 5, 10, 3, i < boss.hp ? "#ff8a6b" : "#4a2634");
        if (i < boss.hp) rect(ctx, px + 2, HUD_H + 5, 3, 1, "#ffe27a");
      }
    } else {
      rect(ctx, 158, HUD_H + 4, 150, 5, "#2a1620");
      const w = Math.max(1, Math.round((150 * Math.max(0, boss.hp)) / boss.maxHp));
      rect(ctx, 158, HUD_H + 5, w, 3, "#ff8a6b");
      rect(ctx, 158, HUD_H + 5, Math.min(6, w), 1, "#ffe27a");
    }
  };

  const drawRival = (ctx) => {
    if (!rival) return;
    const rx = Math.round(rival.x);
    const ry = Math.round(rival.y);
    if (rival.dead) {
      rect(ctx, rx - 9, ry - 5, 18, 5, "#3a2430");
      rect(ctx, rx - 6, ry - 9, 12, 4, "#6a3a4a");
      rect(ctx, rx - 2, ry - 12, 4, 3, "#ffd447");
      return;
    }
    const topY = ry - rival.height;
    const flash = rival.invuln > 0 && Math.floor(rival.invuln * 20) % 2 === 0;
    const variant = rival.variant || "vex";
    const coatColors =
      variant === "halyard"
        ? ["#2e5a7a", "#5e9ec9", "#8fe8ff"]
        : variant === "kruz"
          ? ["#7a2a1a", "#d96a3a", "#ffd06a"]
          : ["#8a3a5a", "#d95e86", "#ffd447"];
    const coat = flash ? "#fff7d6" : coatColors[0];
    const coatHi = flash ? "#ffffff" : coatColors[1];
    const trim = flash ? "#ffffff" : coatColors[2];
    // Boots.
    rect(ctx, rx - 6, ry - 5, 5, 5, "#2a1a20");
    rect(ctx, rx + 1, ry - 5, 5, 5, "#2a1a20");
    // Coat body.
    rect(ctx, rx - 7, topY + 9, 14, 13, coat);
    rect(ctx, rx - 5, topY + 11, 10, 9, coatHi);
    rect(ctx, rx - 2, topY + 11, 4, 9, trim);
    // Arms + oversized clockwork gauntlet.
    rect(ctx, rx - 11, topY + 11, 4, 9, coat);
    rect(ctx, rx + 7, topY + 11, 4, 9, coat);
    rect(ctx, rx + 8, topY + 17 + (Math.floor(rival.frame) % 2), 7, 6, "#b8863e");
    rect(ctx, rx + 9, topY + 18 + (Math.floor(rival.frame) % 2), 4, 4, "#ffe27a");
    // Head + brass goggles.
    rect(ctx, rx - 5, topY + 2, 10, 8, "#eab98d");
    rect(ctx, rx - 6, topY, 12, 3, "#3a2a4a");
    rect(ctx, rx - 4, topY + 4, 3, 2, "#ffd447");
    rect(ctx, rx + 2, topY + 4, 3, 2, "#ffd447");
    rect(ctx, rx - 1, topY + 7, 3, 1, "#8a3a3a");
    // Wind-up key on back.
    rect(ctx, rx - 12, topY + 6, 5, 2, trim);
    rect(ctx, rx - 10, topY + 3, 2, 8, trim);
    // Durability pips / bar above rival (capped for high cycles).
    if (rival.maxHp <= 8) {
      for (let i = 0; i < rival.maxHp; i++) {
        const px = rx - rival.maxHp * 3 + i * 6;
        rect(ctx, px, topY - 7, 4, 3, i < rival.hp ? "#ffd447" : "#4a2634");
      }
    } else {
      const bw = 26;
      rect(ctx, rx - bw / 2, topY - 7, bw, 3, "#4a2634");
      rect(ctx, rx - bw / 2, topY - 7, Math.max(1, Math.round((bw * rival.hp) / rival.maxHp)), 3, "#ffd447");
    }
  };

  const drawBackdrop = (ctx) => {
    const wall = pal.wall;
    clear(ctx, wall[0]);
    // Stone / panel bands.
    for (let i = 0; i < 10; i++) {
      rect(ctx, 0, HUD_H + i * 22, W, 22, wall[i % wall.length]);
    }
    if (def.id === 2) {
      // Pendulum Hall: tall midnight panes, cold moon, brass cornices.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
      }
      const winXs = [26, 106, 186, 266];
      for (let w = 0; w < winXs.length; w++) {
        const x = winXs[w];
        rect(ctx, x, 46, 28, 132, pal.seam);
        rect(ctx, x + 2, 48, 24, 128, "#0d2340");
        rect(ctx, x + 4, 44, 20, 4, pal.seam);
        rect(ctx, x + 8, 42, 12, 2, pal.seam);
        rect(ctx, x + 13, 40, 2, 2, pal.seam);
        rect(ctx, x + 14, 52, 88, 1, pal.seam2); // tall pane divider
        rect(ctx, x + 13, 48, 2, 128, "#17314c");
        rect(ctx, x + 2, 100, 24, 1, "#17314c");
        rect(ctx, x + 2, 140, 24, 1, "#17314c");
        // Stars in the pane.
        for (let s = 0; s < 4; s++) {
          const sx = x + 5 + ((w * 7 + s * 5) % 18);
          const sy = 56 + ((w * 11 + s * 23) % 68);
          if ((Math.floor(elapsed * 2) + s + w) % 5 !== 0) rect(ctx, sx, sy, 1, 1, "#8fb8d8");
        }
      }
      // Pale moon circle.
      rect(ctx, 214, 54, 14, 2, "#a8cde0");
      rect(ctx, 210, 56, 22, 4, "#a8cde0");
      rect(ctx, 208, 60, 26, 10, "#c9ecf7");
      rect(ctx, 210, 70, 22, 4, "#a8cde0");
      rect(ctx, 214, 74, 14, 2, "#a8cde0");
      rect(ctx, 216, 62, 4, 3, "#8fc7ef");
      rect(ctx, 225, 66, 3, 3, "#8fc7ef");
      // Brass cornices.
      for (let i = 0; i < 3; i++) {
        const y = 112 + i * 48;
        rect(ctx, 0, y, W, 2, "#17314c");
        rect(ctx, 0, y, W, 1, "#2a5a80");
      }
      // Faint background gears.
      drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 0.8 + 2) % 8], { b: "#12283f", h: "#1c3d5c" }, 6, 152, 2);
      drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 0.6 + 5) % 8], { b: "#12283f", h: "#1c3d5c" }, 286, 172, 2);
    } else if (def.id === 3) {
      // Bell Chamber: stormy crimson sky, gothic glass, big dial.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        const off = i % 2 === 0 ? 0 : 20;
        for (let x = off; x < W; x += 40) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      // Arched stained-glass clock pane behind the arena.
      rect(ctx, 118, 34, 84, 60, pal.seam);
      rect(ctx, 122, 38, 76, 52, "#2b1626");
      rect(ctx, 130, 32, 60, 2, pal.seam);
      rect(ctx, 138, 30, 44, 2, pal.seam);
      // Panes.
      for (let i = 0; i < 6; i++) {
        const px = 124 + i * 12;
        rect(ctx, px, 40, 10, 48, i % 3 === 0 ? "#3a1c2c" : i % 3 === 1 ? "#2f2238" : "#4a2030");
      }
      rect(ctx, 157, 38, 2, 52, "#6b4a5a");
      rect(ctx, 122, 62, 76, 2, "#6b4a5a");
      // Dial embedded in glass.
      drawSprite(ctx, CLOCK_FACE, { r: "#6b4a5a", f: "#1f1018", t: "#c9a26a" }, 137, 44, 2);
      const cx = 160;
      const cy = 67;
      const drawHand = (angle, len, color, thick) => {
        for (let i = 2; i < len; i++) {
          const px = Math.round(cx + Math.sin(angle) * i);
          const py = Math.round(cy - Math.cos(angle) * i);
          rect(ctx, px, py, thick, thick, color);
        }
      };
      drawHand(-0.9 + elapsed * 0.03, 10, "#e6c46a", 2);
      drawHand(0.4 + elapsed * 0.12, 15, "#c9a26a", 1);
      rect(ctx, cx - 2, cy - 2, 4, 4, "#ffd447");
      // Side pillars.
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      for (let y = HUD_H + 18; y < H; y += 34) {
        rect(ctx, 0, y, 12, 2, pal.pillarCap);
        rect(ctx, W - 12, y, 12, 2, pal.pillarCap);
      }
      // Hanging chains.
      for (let i = 0; i < 5; i++) {
        const chx = 30 + i * 62;
        rect(ctx, chx, HUD_H + 2, 2, 16 + (i % 3) * 6, pal.pillarCap);
        rect(ctx, chx, HUD_H + 8, 4, 2, pal.pillarHi);
      }
      // Storm flash glow when a bolt hits.
      if (strikes.some((s) => s.phase === "hit")) {
        rect(ctx, 12, HUD_H, W - 24, 1, "#fff7d6");
        rect(ctx, 170, 34, 20, 1, "#ffd6a0");
      }
    } else if (def.id === 4) {
      // Ratchet Gallery: open teal sky, moon, hanging brass gears.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
      }
      for (let i = 0; i < 8; i++) {
        const x = 18 + i * 40;
        rect(ctx, x, 38 + (i % 3) * 16, 18, 5, "#12383a");
        rect(ctx, x + 4, 34 + (i % 3) * 16, 12, 4, "#12383a");
        rect(ctx, x + 2, 44 + (i % 3) * 16, 14, 3, "#1c4a48");
      }
      rect(ctx, 238, 48, 24, 4, "#a8e0d8");
      rect(ctx, 232, 52, 36, 6, "#c9f5ee");
      rect(ctx, 236, 58, 28, 4, "#a8e0d8");
      rect(ctx, 244, 54, 6, 4, "#69c9b8");
      // Tall gallery arches.
      for (let i = 0; i < 4; i++) {
        const x = 26 + i * 70;
        rect(ctx, x, 96, 28, 92, pal.seam);
        rect(ctx, x + 3, 99, 22, 86, "#0d2e30");
        rect(ctx, x + 4, 94, 20, 4, pal.pillarCap);
        rect(ctx, x + 8, 91, 12, 3, pal.pillarCap);
        rect(ctx, x + 13, 88, 2, 4, pal.pillarCap);
        rect(ctx, x + 13, 100, 2, 84, "#1c4a48");
        rect(ctx, x + 3, 134, 22, 1, "#1c4a48");
      }
      // Side pillars.
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      // Hanging gears.
      drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 1.2) % 8], { b: "#123e3c", h: "#1f635e" }, 4, 150, 2);
      drawSprite(ctx, GEAR_FRAMES[((-Math.floor(elapsed * 1.0)) % 8 + 8) % 8], { b: "#123e3c", h: "#1f635e" }, 280, 178, 2);
    } else if (def.id === 5) {
      // Cogwright's Duel: copper workshop with riveted beams and banners.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        for (let x = (i % 2) * 24; x < W; x += 48) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      // Riveted iron beams.
      for (let i = 0; i < 3; i++) {
        const y = 70 + i * 46;
        rect(ctx, 0, y, W, 5, "#2e1a10");
        rect(ctx, 0, y, W, 2, "#6a4028");
        for (let x = 16; x < W; x += 32) {
          rect(ctx, x, y + 2, 3, 3, "#c99862");
          rect(ctx, x + 14, y + 2, 2, 2, "#8a5a38");
        }
      }
      // Rival banners.
      for (let i = 0; i < 2; i++) {
        const bx = i === 0 ? 54 : 232;
        rect(ctx, bx, 34, 34, 4, "#6a4028");
        rect(ctx, bx + 3, 38, 28, 44, "#6a2840");
        rect(ctx, bx + 3, 38, 28, 2, "#ffd447");
        rect(ctx, bx + 7, 44, 20, 3, "#d95e86");
        rect(ctx, bx + 11, 52, 12, 12, "#ffd447");
        rect(ctx, bx + 14, 55, 6, 6, "#6a2840");
        rect(ctx, bx + 10, 82, 14, 6, "#6a2840");
        rect(ctx, bx + 14, 88, 6, 6, "#6a2840");
      }
      // Work lamps.
      for (let i = 0; i < 3; i++) {
        const lx = 82 + i * 78;
        rect(ctx, lx, 28, 2, 14, "#4a2a1c");
        rect(ctx, lx - 5, 42, 12, 8, "#e0a34c");
        rect(ctx, lx - 3, 44, 8, 4, Math.floor(elapsed * 3 + i) % 2 === 0 ? "#ffe9a8" : "#ffd06a");
      }
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 1.4) % 8], { b: "#3a2216", h: "#6a4028" }, 20, 190, 2);
      drawSprite(ctx, GEAR_FRAMES[((-Math.floor(elapsed * 1.1)) % 8 + 8) % 8], { b: "#3a2216", h: "#6a4028" }, 272, 170, 2);
    } else if (def.id === 6) {
      // Crown Dial: violet dawn, radiant crown dial, gothic arches.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        for (let x = (i % 2) * 22; x < W; x += 44) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      // Dawn rays behind the crown dial.
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2 + elapsed * 0.06;
        const x1 = 160 + Math.cos(ang) * 34;
        const y1 = 80 + Math.sin(ang) * 34;
        const x2 = 160 + Math.cos(ang) * 96;
        const y2 = 80 + Math.sin(ang) * 96;
        for (let s = 0; s < 8; s++) {
          const t = s / 8;
          rect(ctx, Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t), 2, 2, i % 2 === 0 ? "#3a204c" : "#4c2a60");
        }
      }
      // Stained glass arch.
      rect(ctx, 114, 36, 92, 86, pal.seam);
      rect(ctx, 118, 40, 84, 78, "#2b1640");
      rect(ctx, 128, 34, 64, 3, pal.seam);
      rect(ctx, 138, 32, 44, 3, pal.seam);
      for (let i = 0; i < 7; i++) {
        const px = 120 + i * 12;
        rect(ctx, px, 42, 10, 76, i % 3 === 0 ? "#3c1e56" : i % 3 === 1 ? "#5a2e6e" : "#7a3a5e");
      }
      rect(ctx, 159, 42, 2, 76, "#c98aa8");
      rect(ctx, 118, 78, 84, 2, "#c98aa8");
      // Crown dial.
      drawSprite(ctx, CLOCK_FACE, { r: "#e0b06a", f: "#1e1028", t: "#ffd66a" }, 137, 46, 2);
      const cx = 160;
      const cy = 69;
      const drawHand = (angle, len, color, thick) => {
        for (let i = 2; i < len; i++) {
          const px = Math.round(cx + Math.sin(angle) * i);
          const py = Math.round(cy - Math.cos(angle) * i);
          rect(ctx, px, py, thick, thick, color);
        }
      };
      drawHand(-0.8 + elapsed * 0.03, 10, "#ffe9a8", 2);
      drawHand(0.35 + elapsed * 0.13, 15, "#ffd66a", 1);
      rect(ctx, cx - 2, cy - 2, 4, 4, "#ff7e9a");
      // Crown points above dial.
      for (let i = 0; i < 5; i++) {
        const px = 140 + i * 10;
        rect(ctx, px, 30 + (i % 2) * 3, 5, 8, "#e0b06a");
        rect(ctx, px + 1, 28 + (i % 2) * 3, 3, 3, "#fff0c8");
      }
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      for (let y = HUD_H + 18; y < H; y += 34) {
        rect(ctx, 0, y, 12, 2, pal.pillarCap);
        rect(ctx, W - 12, y, 12, 2, pal.pillarCap);
      }
      if (strikes.some((s) => s.phase === "hit")) {
        rect(ctx, 12, HUD_H, W - 24, 2, "#fff7d6");
      }
    } else if (def.id === 7) {
      // Windward Balcony: open storm sky, drifting clouds, distant spires.
      for (let i = 0; i < 10; i++) {
        rect(ctx, 0, HUD_H + i * 22, W, 1, pal.seam);
      }
      rect(ctx, 206, 52, 28, 4, "#9fb8d8");
      rect(ctx, 202, 56, 36, 8, "#c2d8ee");
      rect(ctx, 206, 64, 28, 4, "#9fb8d8");
      rect(ctx, 218, 58, 8, 4, pal.seam2);
      for (let i = 0; i < 5; i++) {
        const y = 38 + i * 28;
        const drift = (Math.floor(elapsed * 8) + i * 19) % 60;
        for (let x = -60 + drift; x < W + 40; x += 84) {
          rect(ctx, x, y, 34, 5, pal.seam2);
          rect(ctx, x + 8, y - 4, 22, 4, pal.seam);
          rect(ctx, x + 14, y - 7, 12, 3, pal.seam);
        }
      }
      for (let i = 0; i < 3; i++) {
        const sx = 34 + i * 112;
        const sh = 62 + (i % 2) * 22;
        rect(ctx, sx, 230 - sh, 20, sh, pal.pillar);
        rect(ctx, sx - 3, 230 - sh - 4, 26, 5, pal.pillarCap);
        rect(ctx, sx + 4, 230 - sh - 16, 12, 12, pal.pillar);
        rect(ctx, sx + 7, 230 - sh - 28, 6, 12, pal.pillar);
        rect(ctx, sx + 5, 230 - sh + 12, 4, 4, pal.accent);
        rect(ctx, sx + 11, 230 - sh + 26, 4, 4, pal.accent2);
      }
      for (let i = 0; i < 10; i++) {
        const x = ((i * 61 + Math.floor(elapsed * 44 * (0.7 + (i % 3) * 0.15))) % 360) - 24;
        const y = 70 + ((i * 29) % 140);
        rect(ctx, x, y, 12 + (i % 4) * 4, 1, pal.accent2);
      }
      rect(ctx, 0, HUD_H, 8, H - HUD_H, pal.pillar);
      rect(ctx, 8, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 8, HUD_H, 8, H - HUD_H, pal.pillar);
      rect(ctx, W - 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
    } else if (def.id === 8) {
      // Piston Belfry: riveted storm hall, arched window, hanging bells.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        for (let x = (i % 2) * 26; x < W; x += 52) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      rect(ctx, 104, 46, 112, 78, pal.seam);
      rect(ctx, 108, 50, 104, 70, "#0d1c30");
      rect(ctx, 114, 46, 92, 4, pal.seam);
      for (let i = 0; i < 6; i++) {
        const px = 110 + i * 17;
        rect(ctx, px, 52, 1, 68, "#17314c");
        const ry = 58 + ((i * 17 + Math.floor(elapsed * 60)) % 58);
        rect(ctx, px + 5, ry, 1, 8, pal.accent2);
      }
      for (let i = 0; i < 3; i++) {
        const y = 112 + i * 42;
        rect(ctx, 0, y, W, 4, "#262238");
        rect(ctx, 0, y, W, 1, pal.hudHi);
        for (let x = 14; x < W; x += 28) rect(ctx, x, y + 2, 3, 2, pal.accent);
      }
      for (let i = 0; i < 2; i++) {
        const x = 16 + i * 278;
        rect(ctx, x, HUD_H, 10, H - HUD_H, "#2a263c");
        rect(ctx, x + 2, HUD_H, 2, H - HUD_H, pal.hudHi);
        for (let y = HUD_H + 14; y < H; y += 30) {
          rect(ctx, x - 2, y, 14, 4, pal.seam);
          rect(ctx, x, y + 1, 8, 1, pal.pillarHi);
        }
      }
      for (let i = 0; i < 4; i++) {
        const chx = 50 + i * 72;
        const drop = 18 + (i % 2) * 12;
        rect(ctx, chx, HUD_H + 2, 2, drop, pal.pillarCap);
        rect(ctx, chx - 6, HUD_H + drop + 2, 14, 6, pal.platform.bellTop);
        rect(ctx, chx - 4, HUD_H + drop, 10, 3, pal.platform.bellHi);
        rect(ctx, chx - 1, HUD_H + drop + 8, 4, 2, pal.pillarHi);
      }
    } else if (def.id === 9) {
      // Storm Vane: violet cyclone swirl and giant turning weather vane.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
      }
      for (let i = 0; i < 90; i++) {
        const ang = i * 0.22 + elapsed * 0.35;
        const rr = 8 + i * 1.05;
        const x = 160 + Math.cos(ang) * rr;
        const y = 112 + Math.sin(ang) * rr * 0.68;
        if (x > 12 && x < W - 12 && y > HUD_H && y < H - 4) {
          rect(ctx, Math.round(x), Math.round(y), 2, 2, i % 3 === 0 ? pal.accent2 : pal.seam);
        }
      }
      for (let i = 0; i < 16; i++) {
        const ang = (i * Math.PI) / 8 + elapsed * 0.15;
        rect(ctx, Math.round(160 + Math.cos(ang) * 34), Math.round(96 + Math.sin(ang) * 34), 4, 4, pal.accent);
      }
      const va = elapsed * 0.4;
      for (let i = 2; i <= 24; i += 2) {
        const vx = Math.round(160 + Math.cos(va) * i);
        const vy = Math.round(96 + Math.sin(va) * i * 0.7);
        rect(ctx, vx, vy, 2, 2, i % 4 === 0 ? pal.accent : pal.hudHi);
      }
      const tipX = Math.round(160 + Math.cos(va) * 28);
      const tipY = Math.round(96 + Math.sin(va) * 20);
      rect(ctx, tipX - 4, tipY - 4, 8, 8, pal.accent);
      rect(ctx, 156, 92, 8, 8, pal.accent2);
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      for (let y = HUD_H + 18; y < H; y += 34) {
        rect(ctx, 0, y, 12, 2, pal.pillarCap);
        rect(ctx, W - 12, y, 12, 2, pal.pillarCap);
      }
      if (strikes.some((s) => s.phase === "hit")) {
        rect(ctx, 12, HUD_H, W - 24, 2, "#fff7d6");
        rect(ctx, 60, HUD_H + 2, 4, 60, "#ffe27a");
      }
    } else if (def.id === 10) {
      // Mainspring Deep: coiled spring spiral, ember cracks, huge dark gears.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        for (let x = (i % 2) * 24; x < W; x += 48) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      for (let i = 0; i < 8; i++) {
        const x = 20 + i * 38;
        const y = 164 + ((i * 17) % 54);
        rect(ctx, x, y, 22, 2, "#5a2416");
        rect(ctx, x + 4, y, 10, 1, "#ff8a4e");
      }
      for (let i = 0; i < 120; i++) {
        const ang = i * 0.2 + elapsed * 0.25;
        const rr = 6 + i * 0.72;
        const x = 160 + Math.cos(ang) * rr;
        const y = 116 + Math.sin(ang) * rr * 0.72;
        if (x > 12 && x < W - 12 && y > HUD_H && y < H - 4) {
          rect(ctx, Math.round(x), Math.round(y), 2, 2, i % 4 === 0 ? pal.accent : pal.seam);
        }
      }
      drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 1.0) % 8], { b: "#2e1712", h: "#552a1c" }, 10, 150, 2);
      drawSprite(ctx, GEAR_FRAMES[((-Math.floor(elapsed * 0.8)) % 8 + 8) % 8], { b: "#2e1712", h: "#552a1c" }, 270, 168, 2);
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
    } else if (def.id === 11) {
      // Furnace Gallery: glowing furnace mouths, chimneys, rising embers.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
      }
      const flicker = Math.floor(elapsed * 6) % 2 === 0;
      for (let i = 0; i < 4; i++) {
        const x = 30 + i * 70;
        rect(ctx, x, 48, 32, 64, pal.seam);
        rect(ctx, x + 4, 52, 24, 56, "#331822");
        rect(ctx, x + 13, 52, 6, 56, pal.seam);
      }
      for (let i = 0; i < 3; i++) {
        const fx = i === 0 ? 14 : i === 1 ? 136 : 254;
        const fy = i === 1 ? 154 : 160;
        rect(ctx, fx, fy, 46, 62, "#2a141c");
        rect(ctx, fx + 4, fy + 8, 38, 48, flicker ? "#ff7a3e" : "#e05a2e");
        rect(ctx, fx + 10, fy + 18, 26, 34, flicker ? "#ffd06a" : "#ff9a4e");
        rect(ctx, fx + 4, fy + 8, 38, 4, "#ffb85a");
        rect(ctx, fx - 2, fy - 4, 50, 6, "#3a1c22");
        rect(ctx, fx + 18, fy - 26, 10, 24, "#2e1620");
      }
      for (let i = 0; i < 18; i++) {
        const x = 20 + ((i * 47 + Math.floor(elapsed * 16 * (0.6 + (i % 3) * 0.2))) % 280);
        const y = 230 - ((i * 23 + Math.floor(elapsed * 30 * (0.7 + (i % 4) * 0.1))) % 180);
        rect(ctx, x, y, 2, 2, i % 3 === 0 ? "#ffd06a" : "#ff7a4e");
      }
      rect(ctx, 0, HUD_H, 8, H - HUD_H, pal.pillar);
      rect(ctx, 8, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 8, HUD_H, 8, H - HUD_H, pal.pillar);
      rect(ctx, W - 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
    } else if (def.id === 12) {
      // Zenith Core: radiant engine heart, rotating ring of gear teeth.
      for (let i = 0; i < 10; i++) {
        const y = HUD_H + i * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        for (let x = (i % 2) * 22; x < W; x += 44) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      const cx = 160;
      const cy = 88;
      for (let i = 0; i < 16; i++) {
        const ang = (i * Math.PI) / 8 + elapsed * 0.12;
        for (let s = 4; s <= 8; s++) {
          const rr = s * 9;
          const x = cx + Math.cos(ang) * rr;
          const y = cy + Math.sin(ang) * rr * 0.78;
          if (y > HUD_H + 2 && y < 206) {
            rect(ctx, Math.round(x), Math.round(y), 2, 2, i % 2 === 0 ? pal.seam : pal.seam2);
          }
        }
      }
      for (let i = 0; i < 24; i++) {
        const ang = (i * Math.PI * 2) / 24 + elapsed * 0.2;
        const px = Math.round(cx + Math.cos(ang) * 62);
        const py = Math.round(cy + Math.sin(ang) * 46);
        rect(ctx, px - 2, py - 2, 5, 5, pal.pillar);
        rect(ctx, px - 1, py - 1, 3, 3, pal.hudHi);
      }
      const corePulse = 0.5 + 0.5 * Math.sin(elapsed * 3);
      rect(ctx, cx - 10, cy - 10, 20, 20, "#4a1f3a");
      rect(ctx, cx - 8, cy - 8, 16, 16, "#8e3c82");
      rect(ctx, cx - 5, cy - 5, 10, 10, corePulse > 0.5 ? "#ffd45a" : "#ff8a6b");
      rect(ctx, cx - 2, cy - 2, 4, 4, "#fffbe0");
      rect(ctx, cx - 18, cy - 22, 36, 2, "#e0b06a");
      rect(ctx, cx - 22, cy - 24, 8, 6, "#e0b06a");
      rect(ctx, cx + 14, cy - 24, 8, 6, "#e0b06a");
      drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 0.9) % 8], { b: "#2e1730", h: "#5a2a50" }, 6, 158, 2);
      drawSprite(ctx, GEAR_FRAMES[((-Math.floor(elapsed * 0.7)) % 8 + 8) % 8], { b: "#2e1730", h: "#5a2a50" }, 276, 176, 2);
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      for (let y = HUD_H + 18; y < H; y += 34) {
        rect(ctx, 0, y, 12, 2, pal.pillarCap);
        rect(ctx, W - 12, y, 12, 2, pal.pillarCap);
      }
      if (strikes.some((s) => s.phase === "hit")) {
        rect(ctx, 12, HUD_H, W - 24, 2, "#fff7d6");
      }
    } else {
      // Gearworks: original warm stone tower, clock face, chains.
      const off0 = 0;
      for (let row = 0; row < 10; row++) {
        const y = HUD_H + row * 22;
        rect(ctx, 0, y, W, 1, pal.seam);
        const off = row % 2 === 0 ? off0 : 20;
        for (let x = off; x < W; x += 40) rect(ctx, x, y, 1, 22, pal.seam2);
      }
      rect(ctx, 0, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, 10, HUD_H, 2, H - HUD_H, pal.pillarHi);
      rect(ctx, W - 10, HUD_H, 10, H - HUD_H, pal.pillar);
      rect(ctx, W - 12, HUD_H, 2, H - HUD_H, pal.pillarHi);
      for (let y = HUD_H + 16; y < H; y += 34) {
        rect(ctx, 0, y, 12, 2, pal.pillarCap);
        rect(ctx, W - 12, y, 12, 2, pal.pillarCap);
      }
      drawSprite(ctx, CLOCK_FACE, { r: "#3b3056", f: "#221b35", t: "#5a4a85" }, 126, 44, 3);
      const cx = 160;
      const cy = 78;
      const drawHand = (angle, len, color, thick) => {
        for (let i = 2; i < len; i++) {
          const px = Math.round(cx + Math.sin(angle) * i);
          const py = Math.round(cy - Math.cos(angle) * i);
          rect(ctx, px, py, thick, thick, color);
        }
      };
      drawHand(-0.9 + elapsed * 0.015, 14, "#8f7fc4", 2);
      drawHand(0.5 + elapsed * 0.1, 21, "#6f61a0", 1);
      drawHand(elapsed * 1.6, 23, "#b4544e", 1);
      rect(ctx, cx - 2, cy - 2, 4, 4, "#c9a26a");
      for (let i = 0; i < 6; i++) {
        const chx = 30 + i * 52;
        const chy = HUD_H + ((i * 7) % 9);
        rect(ctx, chx, chy, 1, 8 + (i % 3) * 3, "#322848");
        rect(ctx, chx, chy + 4, 2, 2, "#43365e");
      }
    }
  };

  const drawTitle = (ctx) => {
    clear(ctx, "#080b18");
    // Night sky bands.
    for (let i = 0; i < 12; i++) {
      const y = i * 20;
      rect(ctx, 0, y, W, 20, i < 4 ? "#0a1024" : i < 8 ? "#0c142c" : "#0e1834");
    }
    // Stars.
    for (let i = 0; i < 44; i++) {
      const sx = (i * 53 + 17) % 320;
      const sy = (i * 37 + 9) % 158;
      const tw = (Math.floor(elapsed * 2) + i) % 7 === 3;
      rect(ctx, sx, sy, 1, 1, tw ? "#fff1b8" : "#314a7a");
    }
    // Giant background gears.
    drawSprite(
      ctx,
      GEAR_FRAMES[((Math.floor(elapsed * 3) % 8) + 8) % 8],
      { b: "#162447", h: "#243a66" },
      10,
      84,
      3
    );
    drawSprite(
      ctx,
      GEAR_FRAMES[((-Math.floor(elapsed * 2) % 8) + 8) % 8],
      { b: "#162447", h: "#243a66" },
      0,
      176,
      2
    );

    // Clocktower on the right.
    rect(ctx, 240, 84, 48, 156, "#171f3a");
    rect(ctx, 240, 84, 3, 156, "#26325a");
    rect(ctx, 285, 84, 3, 156, "#0e1428");
    rect(ctx, 238, 82, 52, 4, "#d2a144");
    rect(ctx, 238, 86, 52, 1, "#8a6226");
    // Battlements.
    for (let x = 240; x < 288; x += 8) {
      rect(ctx, x, 74, 5, 8, "#171f3a");
      rect(ctx, x, 74, 5, 1, "#26325a");
    }
    // Spire and beacon.
    rect(ctx, 256, 48, 16, 26, "#171f3a");
    rect(ctx, 261, 34, 6, 14, "#171f3a");
    rect(ctx, 263, 28, 2, 6, "#ffd447");
    rect(ctx, 256, 48, 2, 26, "#26325a");
    // Big clock face.
    drawSprite(ctx, CLOCK_FACE, { r: "#d2a144", f: "#101a30", t: "#7fa0d6" }, 240, 94, 2);
    const cx = 263;
    const cy = 117;
    const drawTitleHand = (angle, len, color, thick) => {
      for (let i = 2; i < len; i++) {
        const px = Math.round(cx + Math.sin(angle) * i);
        const py = Math.round(cy - Math.cos(angle) * i);
        rect(ctx, px, py, thick, thick, color);
      }
    };
    drawTitleHand(-0.8 + elapsed * 0.04, 10, "#fff1b8", 2);
    drawTitleHand(0.6 + elapsed * 0.2, 15, "#ffe27a", 1);
    rect(ctx, cx - 2, cy - 2, 4, 4, "#ffd447");
    // Tower panes.
    rect(ctx, 250, 154, 8, 14, "#0e1428");
    rect(ctx, 272, 154, 8, 14, "#0e1428");
    rect(ctx, 252, 156, 4, 4, "#ffd447");
    rect(ctx, 274, 156, 4, 4, "#ff8a6b");
    // Door arch.
    rect(ctx, 252, 198, 24, 42, "#0e1428");
    rect(ctx, 254, 194, 20, 4, "#0e1428");
    rect(ctx, 258, 190, 12, 4, "#0e1428");
    rect(ctx, 264, 196, 2, 44, "#26325a");
    rect(ctx, 250, 214, 28, 2, "#26325a");
    // Small tower gear motifs.
    drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 3 + 2) % 8], { b: "#3a4a7a", h: "#7fa0d6" }, 248, 176);
    drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 3 + 5) % 8], { b: "#3a4a7a", h: "#7fa0d6" }, 270, 176);

    // Logo lettering with drop shadows.
    const logo = (str, y, size, color, shadow) => {
      text(ctx, str, 160 + 2, y + 2, { color: shadow, size, align: "center" });
      text(ctx, str, 160, y, { color, size, align: "center" });
    };
    logo("CLOCKTOWER", 16, 22, "#ffd447", "#6b3a1c");
    logo("CLIMB", 38, 26, "#fff1c8", "#8a4a2a");
    // Gear flourishes beside the logo.
    drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 3) % 8], { b: "#d2a144", h: "#ffe9a8" }, 58, 28);
    drawSprite(ctx, GEAR_FRAMES[Math.floor(elapsed * 3 + 4) % 8], { b: "#d2a144", h: "#ffe9a8" }, 238, 30);
    text(ctx, "A COURIER'S RACE AGAINST MIDNIGHT", 160, 70, {
      color: "#8fe8ff",
      size: 7,
      align: "center",
    });

    // Story plaque.
    rect(ctx, 14, 86, 292, 48, "#10162c");
    rect(ctx, 14, 86, 292, 1, "#334a7a");
    rect(ctx, 14, 133, 292, 1, "#334a7a");
    rect(ctx, 14, 86, 1, 48, "#334a7a");
    rect(ctx, 305, 86, 1, 48, "#334a7a");
    const storyLines = [
      "Courier Tock climbs the great clock to",
      "stop midnight. Ring the bell, brave the",
      "Crownworks and storm spires, then free",
      "the Clockwork Core from the Zenith Engine!",
    ];
    for (let i = 0; i < storyLines.length; i++) {
      text(ctx, storyLines[i], 160, 91 + i * 10, {
        color: i === 3 ? "#ffd447" : "#e6dcc8",
        size: 7,
        align: "center",
      });
    }

    // Controls plaque.
    rect(ctx, 10, 138, 300, 24, "#10162c");
    rect(ctx, 10, 138, 300, 1, "#334a7a");
    rect(ctx, 10, 161, 300, 1, "#334a7a");
    rect(ctx, 10, 138, 1, 24, "#334a7a");
    rect(ctx, 309, 138, 1, 24, "#334a7a");
    text(ctx, "D-PAD  MOVE / CLIMB     A  JUMP", 160, 142, {
      color: "#c7b9e6",
      size: 7,
      align: "center",
    });
    text(ctx, "B  WIND DASH (W2+)   X  CHIME PULSE (W3+)", 160, 152, {
      color: "#8fe8ff",
      size: 6,
      align: "center",
    });

    // Tier selector + start menu.
    rect(ctx, 8, 166, 304, 72, "#10162c");
    rect(ctx, 8, 166, 304, 1, "#334a7a");
    rect(ctx, 8, 237, 304, 1, "#334a7a");
    rect(ctx, 8, 166, 1, 72, "#334a7a");
    rect(ctx, 311, 166, 1, 72, "#334a7a");
    text(ctx, "PRESS A / START  GO    < > TIER    UP/DN MENU", 160, 169, {
      color: "#8a9cc8",
      size: 6,
      align: "center",
    });

    const cellY = 178;
    const cellH = 30;
    const cellW = 70;
    const cellGap = 4;
    const cellStartX = 12;
    const bestAscend = progress.highestAscend || 0;
    for (let i = 0; i < TIERS.length; i++) {
      const tier = TIERS[i];
      const key = tier.key;
      const x = cellStartX + i * (cellW + cellGap);
      const isSel = key === selectedTier;
      const unlocked = isTierUnlocked(key, progress);
      const cleared = progress.cleared.includes(key);
      const cx = x + cellW / 2;
      rect(ctx, x, cellY, cellW, cellH, isSel ? "#1c2a4a" : "#0c1224");
      const border = isSel ? "#ffd447" : unlocked ? "#334a7a" : "#252e46";
      rect(ctx, x, cellY, cellW, 1, border);
      rect(ctx, x, cellY + cellH - 1, cellW, 1, border);
      rect(ctx, x, cellY, 1, cellH, border);
      rect(ctx, x + cellW - 1, cellY, 1, cellH, border);
      text(ctx, tier.name, cx, cellY + 3, {
        color: isSel ? "#ffd447" : unlocked ? "#e6dcc8" : "#6b7896",
        size: 7,
        align: "center",
      });
      let status;
      let statusColor;
      if (!unlocked) {
        status = "LOCKED";
        statusColor = "#6b7896";
      } else if (key === "ascend") {
        status = bestAscend > 0 ? `BEST ${bestAscend}` : "∞ OPEN";
        statusColor = "#8fe8ff";
      } else if (cleared) {
        status = "★ CLEARED";
        statusColor = "#ffd447";
      } else {
        status = "☆ OPEN";
        statusColor = "#c7b9e6";
      }
      text(ctx, status, cx, cellY + 13, {
        color: statusColor,
        size: 6,
        align: "center",
      });
      const targetCycle = isSel ? cycle : cycleForTier(key);
      text(ctx, `CYCLE ${targetCycle}`, cx, cellY + 21, {
        color: isSel ? "#ffd447" : "#8a9cc8",
        size: 6,
        align: "center",
      });
    }

    const pulse = Math.floor(elapsed * 3) % 2 === 0;
    if (titleCheckpoint) {
      const cpDef = LEVEL_DEFS[Math.max(0, Math.min(MAX_LEVELS - 1, titleCheckpoint.level - 1))];
      const contSel = titleChoice === "continue";
      const newSel = !contSel;
      const newLocked = !isTierUnlocked(selectedTier, progress);
      const continueLine = `${contSel ? ">" : " "} CONTINUE  W${cpDef.world}-${cpDef.stage}  ${tierCycleLabel(titleCheckpoint.cycle)}`;
      const newLine = newLocked
        ? `${newSel ? ">" : " "} NEW RUN  ${tierName(selectedTier)}  LOCKED`
        : `${newSel ? ">" : " "} NEW RUN  ${tierName(selectedTier)}  ${tierCycleLabel(cycleForTier(selectedTier))}`;
      text(ctx, continueLine, 160, 213, {
        color: contSel ? "#ffd447" : "#8a9cc8",
        size: 6,
        align: "center",
      });
      text(ctx, newLine, 160, 224, {
        color: newSel ? (newLocked ? "#ff8a6b" : "#ffd447") : "#8a9cc8",
        size: 6,
        align: "center",
      });
    } else {
      const locked = !isTierUnlocked(selectedTier, progress);
      text(ctx, "PRESS A / START", 160, 212, {
        color: locked ? "#8a9cc8" : pulse ? "#ffd447" : "#fff1b8",
        size: 10,
        align: "center",
      });
      text(
        ctx,
        locked ? `${tierName(selectedTier)}  LOCKED` : `${tierName(selectedTier)}  -  CYCLE ${cycle}`,
        160,
        227,
        { color: locked ? "#ff8a6b" : "#8fe8ff", size: 6, align: "center" }
      );
    }
    text(ctx, `TIER ${tierName(selectedTier)}  -  CYCLE ${cycle}`, 160, 78, {
      color: "#ffd447",
      size: 7,
      align: "center",
    });
  };

  const drawHud = (ctx) => {
    rect(ctx, 0, 0, W, HUD_H, pal.hudBg);
    rect(ctx, 0, HUD_H - 2, W, 2, pal.hudLine);
    rect(ctx, 0, HUD_H - 1, W, 1, pal.hudHi);
    const secs = Math.ceil(Math.max(0, timeLeft));
    const urgent = timeLeft <= 10;
    const timeColor = urgent && Math.floor(elapsed * 6) % 2 === 0 ? pal.danger : pal.accent;
    text(ctx, `TIME ${secs}`, 5, 3, { color: timeColor, size: 8, align: "left" });
    text(ctx, `SCORE ${Math.max(0, Math.round(score))}`, 52, 3, {
      color: "#fff1c8",
      size: 8,
      align: "left",
    });
    text(ctx, `W${world}-${stage}`, 132, 3, { color: pal.accent2, size: 8, align: "left" });
    text(ctx, tierCycleLabel(cycle), 176, 4, { color: "#ffd447", size: 6, align: "left" });
    // Life pips.
    for (let i = 0; i < START_LIVES; i++) {
      const on = i < lives;
      const px = 234 + i * 9;
      rect(ctx, px, 4, 6, 6, on ? "#e07a3f" : "#2b2438");
      rect(ctx, px + 1, 3, 4, 8, on ? "#e07a3f" : "#2b2438");
      rect(ctx, px + 2, 5, 2, 2, on ? "#ffd6a0" : "#2b2438");
    }
    text(ctx, `LIVES ${lives}`, W - 5, 3, {
      color: lives <= 1 ? "#ff9b7a" : "#e6dcc8",
      size: 8,
      align: "right",
    });

    // Power-up strip.
    const badges = [];
    if (shield > 0) badges.push(["SHIELD", "#8fe8ff"]);
    if (shoesTimer > 0) badges.push([`SHOES ${Math.ceil(shoesTimer)}s`, "#ffb36b"]);
    if (springTimer > 0) badges.push([`JUMP ${Math.ceil(springTimer)}s`, "#8fe8ff"]);
    if (x2Timer > 0) badges.push([`x2 ${Math.ceil(x2Timer)}s`, "#ff8ae8"]);
    if (world >= 3) {
      badges.push([
        pulseCooldown <= 0 ? "PULSE READY" : `PULSE ${Math.ceil(pulseCooldown)}s`,
        pulseCooldown <= 0 ? "#8fe8ff" : "#8a9cc8",
      ]);
    }
    if (badges.length === 0) {
      const label = clearing ? `${def.name.toUpperCase()} CLEAR` : def.name.toUpperCase();
      text(ctx, label, 5, 15, { color: pal.banner.sub, size: 7, align: "left" });
    } else {
      let bx = 5;
      for (const [str, color] of badges) {
        text(ctx, str, bx, 15, { color, size: 7, align: "left" });
        bx += Math.ceil(str.length * 4.3) + 7;
      }
    }
    if (boss && !boss.dead) {
      const bt = boss.phases > 1 ? `${boss.name || "WARDEN"} P${boss.phase} ${boss.hp}/${boss.maxHp}` : `${boss.name || "WARDEN"} ${boss.hp}/${boss.maxHp}`;
      text(ctx, bt, W - 5, 15, {
        color: "#ffb0a0",
        size: 7,
        align: "right",
      });
    } else if (rival && !rival.dead) {
      text(ctx, `${rival.name || "VEX"} ${rival.hp}/${rival.maxHp}`, W - 5, 15, {
        color: "#ffb0a0",
        size: 7,
        align: "right",
      });
    }
  };

  const drawIntroBanner = (ctx) => {
    if (!(introTimer > 0) || clearing || state !== "playing") return;
    const b = pal.banner;
    const x = 24;
    const y = 92;
    const w = 272;
    const h = 68;
    rect(ctx, x + 2, y + 2, w, h, "#07060d");
    rect(ctx, x, y, w, h, b.bg);
    rect(ctx, x, y, w, 2, b.border);
    rect(ctx, x, y + h - 2, w, 2, b.border);
    rect(ctx, x, y, 2, h, b.border);
    rect(ctx, x + w - 2, y, 2, h, b.border);
    const kicker = `${def.kicker}  -  ${tierCycleLabel(cycle)}`;
    text(ctx, kicker, 160, y + 7, { color: b.accent, size: 7, align: "center" });
    text(ctx, def.name.toUpperCase(), 160, y + 18, { color: "#fff7e0", size: 15, align: "center" });
    text(ctx, def.subtitle, 160, y + 38, { color: b.sub, size: 7, align: "center" });
    text(ctx, def.storyBeat, 160, y + 50, { color: b.accent, size: 7, align: "center" });
  };

  const drawTutorialTip = (ctx) => {
    if (!tutorialTip || cardBeat || hitBeat || defeatBeat || state !== "playing") return;
    if (introTimer > 0.9) return;
    const x = 24;
    const y = 200;
    const w = 272;
    const h = 24;
    rect(ctx, x, y, w, h, "rgba(8,14,24,0.9)");
    rect(ctx, x, y, w, 1, pal.accent2);
    rect(ctx, x, y + h - 1, w, 1, pal.accent2);
    text(ctx, "NEW VERB", x + 8, y + 4, { color: pal.accent, size: 7, align: "left" });
    text(ctx, tutorialTip.text, x + 8, y + 13, { color: "#e6f7ff", size: 7, align: "left" });
  };

  const drawCardBeat = (ctx) => {
    if (!cardBeat) return;
    const card = cardBeat;
    const isComplete = card.kind === "complete";
    const pulse = 0.5 + 0.5 * Math.sin(card.age * 6);
    rect(ctx, 0, 0, W, H, isComplete ? "rgba(8,5,18,0.62)" : "rgba(6,8,16,0.42)");
    const b = pal.banner;
    let x;
    let y;
    let w;
    let h;
    if (isComplete) {
      x = 18; y = 30; w = 284; h = 180;
      rect(ctx, x + 2, y + 2, w, h, "#05040a");
      rect(ctx, x, y, w, h, "#1c1230");
      rect(ctx, x, y, w, 2, "#ffd66a");
      rect(ctx, x, y + h - 2, w, 2, "#ffd66a");
      rect(ctx, x, y, 2, h, "#7a5096");
      rect(ctx, x + w - 2, y, 2, h, "#7a5096");
      text(ctx, card.title, 160, y + 8, { color: "#ffd66a", size: 16, align: "center" });
      text(ctx, card.subtitle, 160, y + 27, { color: "#8fe8ff", size: 8, align: "center" });
      rect(ctx, 56, y + 38, 208, 1, "#4c2e62");
      const epilogue = [
        "The Zenith Engine's three hearts fall still.",
        "Tock seals the Clockwork Core; dawn breaks gold",
        "over four towers while every clock agrees.",
        "Reward: Zenith Key  -  all 4 worlds complete!",
      ];
      for (let i = 0; i < epilogue.length; i++) {
        text(ctx, epilogue[i], 160, y + 46 + i * 11, {
          color: i === 3 ? "#ffd66a" : "#e6dcc8",
          size: 7,
          align: "center",
        });
      }
      text(ctx, `SCORE ${Math.round(score)}   LIVES ${lives}   ${tierCycleLabel(cycle)}`, 160, y + 96, {
        color: "#8fe8ff",
        size: 8,
        align: "center",
      });
      const nextC = nextCycle(cycle);
      const nextTune = cycleTuning(nextC);
      text(
        ctx,
        `NEXT: ${tierLabelForCycle(nextC)}  ENEMY x${fmtMul(nextTune.enemyHpMul)}  PRESSURE x${fmtMul(nextTune.pressureMul)}  SCORE x${fmtMul(nextTune.scoreMul)}`,
        160,
        y + 110,
        { color: "#b9e8df", size: 7, align: "center" }
      );
      text(ctx, `CLOCKWORK CORE BONUS +${card.bonus}`, 160, y + 122, {
        color: "#c7b9e6",
        size: 7,
        align: "center",
      });
      const prog = Math.max(0, Math.min(1, card.timer / card.duration));
      rect(ctx, 72, y + 136, 176, 5, "#2a2040");
      rect(ctx, 72, y + 136, Math.round(176 * prog), 5, "#ffd66a");
      if (card.age >= card.skipDelay) {
        text(ctx, "A / B  CONTINUE", 160, y + 149, {
          color: pulse > 0.5 ? "#fff1b8" : "#ffd66a",
          size: 7,
          align: "center",
        });
      } else {
        text(ctx, "CORE ESCAPEMENT SECURED...", 160, y + 149, {
          color: "#a88fc8",
          size: 7,
          align: "center",
        });
      }
      return;
    }
    x = 20; y = 50; w = 280; h = 138;
    rect(ctx, x + 2, y + 2, w, h, "#05040a");
    rect(ctx, x, y, w, h, b.bg);
    rect(ctx, x, y, w, 2, b.accent);
    rect(ctx, x, y + h - 2, w, 2, b.accent);
    rect(ctx, x, y, 2, h, b.border);
    rect(ctx, x + w - 2, y, 2, h, b.border);
    text(ctx, card.title, 160, y + 8, { color: b.accent, size: 15, align: "center" });
    const sub = `${card.subtitle}  -  CYCLE ${cycle}`;
    text(ctx, sub, 160, y + 27, { color: "#fff7e0", size: 8, align: "center" });
    rect(ctx, 54, y + 38, 212, 1, b.border);
    for (let i = 0; i < card.lines.length; i++) {
      const line = card.lines[i];
      if (!line) continue;
      text(ctx, line, 160, y + 46 + i * 11, {
        color: i === card.lines.length - 1 ? b.accent : b.sub,
        size: 7,
        align: "center",
      });
    }
    text(ctx, `BONUS +${card.bonus}   SCORE ${Math.round(score)}`, 160, y + 96, {
      color: "#fff1b8",
      size: 7,
      align: "center",
    });
    const prog = Math.max(0, Math.min(1, card.timer / card.duration));
    rect(ctx, 72, y + 110, 176, 5, "#1c2430");
    rect(ctx, 72, y + 110, Math.round(176 * prog), 5, b.accent);
    if (card.age >= card.skipDelay) {
      text(ctx, "A / B  SKIP", 160, y + 122, {
        color: pulse > 0.5 ? "#fff1b8" : b.accent,
        size: 7,
        align: "center",
      });
    } else {
      text(ctx, card.kind === "world" ? "A NEW WORLD TURNS..." : "TICK TOCK...", 160, y + 122, {
        color: b.sub,
        size: 7,
        align: "center",
      });
    }
  };

  const drawHitBeat = (ctx) => {
    if (!hitBeat) return;
    const hb = hitBeat;
    const pulse = 0.5 + 0.5 * Math.sin(hb.age * 18);
    rect(ctx, 0, HUD_H, W, H - HUD_H, `rgba(255,70,50,${(0.06 + pulse * 0.07).toFixed(2)})`);
    // Deterministic impact burst around the courier.
    const cx = Math.round(hb.x);
    const cy = Math.round(hb.y - 7);
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2 + hb.age * 1.5;
      const r = 5 + ((hb.age * 90 + i * 5) % 30);
      const sz = i % 3 === 0 ? 3 : 2;
      rect(ctx, Math.round(cx + Math.cos(ang) * r) - 1, Math.round(cy + Math.sin(ang) * r) - 1, sz, sz, i % 2 === 0 ? "#ffd447" : "#ff8a6b");
    }
    rect(ctx, cx - 12, cy - 12, 24, 2, pulse > 0.5 ? "#fff1b8" : "#ff8a6b");
    rect(ctx, cx - 12, cy + 10, 24, 2, pulse > 0.5 ? "#ff8a6b" : "#fff1b8");
    const x = 38;
    const y = 64;
    const w = 244;
    const h = 62;
    rect(ctx, x, y, w, h, "rgba(14,8,16,0.92)");
    rect(ctx, x, y, w, 2, "#ff8a6b");
    rect(ctx, x, y + h - 2, w, 2, "#ff8a6b");
    text(ctx, "TOCK HIT!", 160, y + 7, { color: "#ff8a6b", size: 12, align: "center" });
    text(ctx, `CAUSE: ${hb.cause}`, 160, y + 24, { color: "#ffd6c2", size: 7, align: "center" });
    text(ctx, `LIVES LEFT: ${hb.lives}   -1 LIFE`, 160, y + 36, {
      color: hb.lives <= 1 ? "#ff8a6b" : "#fff1b8",
      size: 8,
      align: "center",
    });
    const prog = Math.max(0, Math.min(1, hb.timer / hb.duration));
    rect(ctx, 68, y + 49, 184, 4, "#2a1620");
    rect(ctx, 68, y + 49, Math.round(184 * prog), 4, "#ff8a6b");
  };

  const drawDefeatBeat = (ctx) => {
    if (!defeatBeat) return;
    const db = defeatBeat;
    const pulse = 0.5 + 0.5 * Math.sin(db.age * 14);
    const midnight = db.cause === "MIDNIGHT STRUCK";
    rect(ctx, 0, HUD_H, W, H - HUD_H, `rgba(255,50,40,${(0.12 + pulse * 0.1).toFixed(2)})`);
    const cx = Math.round(player.x);
    const cy = Math.round(player.y - 7);
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + db.age * 0.9;
      const r = 6 + ((db.age * 110 + i * 7) % 44);
      const sz = i % 4 === 0 ? 4 : 2;
      rect(ctx, Math.round(cx + Math.cos(ang) * r) - 1, Math.round(cy + Math.sin(ang) * r) - 1, sz, sz, i % 3 === 0 ? "#ffd447" : i % 3 === 1 ? "#ff8a6b" : "#fff1a8");
    }
    const x = 30;
    const y = 62;
    const w = 260;
    const h = 110;
    rect(ctx, x, y, w, h, "rgba(18,8,14,0.94)");
    rect(ctx, x, y, w, 2, "#ff8a6b");
    rect(ctx, x, y + h - 2, w, 2, "#ff8a6b");
    rect(ctx, x, y, 2, h, "#8a3a3a");
    rect(ctx, x + w - 2, y, 2, h, "#8a3a3a");
    text(ctx, midnight ? "MIDNIGHT STRUCK!" : "TOCK FELL!", 160, y + 9, {
      color: "#ff8a6b",
      size: 15,
      align: "center",
    });
    const lines = midnight
      ? ["The great clock tolls twelve before Tock reaches", "the dial. The hour is lost - reset the floor."]
      : [`Cause: ${db.cause}`, `The tower claimed its courier on ${world}-${stage}.`];
    for (let i = 0; i < lines.length; i++) {
      text(ctx, lines[i], 160, y + 34 + i * 12, { color: "#e6dcc8", size: 7, align: "center" });
    }
    text(ctx, `SCORE ${Math.round(score)}   W${world}-${stage}`, 160, y + 64, {
      color: "#ffd447",
      size: 9,
      align: "center",
    });
    const prog = Math.max(0, Math.min(1, db.timer / db.duration));
    rect(ctx, 72, y + 80, 176, 5, "#2a1620");
    rect(ctx, 72, y + 80, Math.round(176 * prog), 5, "#ff8a6b");
    text(ctx, "TOWER RESETTING...", 160, y + 91, { color: "#ffb0a0", size: 7, align: "center" });
  };

  const drawEnding = (ctx) => {
    rect(ctx, 0, 0, W, H, "rgba(7,5,16,0.7)");
    const x = 26;
    const y = 46;
    const w = 268;
    const h = 148;
    rect(ctx, x + 2, y + 2, w, h, "#05040a");
    rect(ctx, x, y, w, h, "#1c1230");
    rect(ctx, x, y, w, 2, "#ffd447");
    rect(ctx, x, y + h - 2, w, 2, "#ffd447");
    rect(ctx, x, y, 2, h, "#7a5096");
    rect(ctx, x + w - 2, y, 2, h, "#7a5096");
    // Crown Escapement motif.
    const bx = 160;
    rect(ctx, bx - 14, y + 10, 28, 4, "#e0b06a");
    for (let i = 0; i < 5; i++) {
      const px = bx - 12 + i * 6;
      rect(ctx, px, y + 5 + (i % 2) * 2, 3, 6, "#ffd66a");
    }
    rect(ctx, bx - 8, y + 14, 16, 5, "#ffd66a");
    rect(ctx, bx - 4, y + 14, 3, 5, "#fff7d6");
    text(ctx, `${tierLabelForCycle(cycle)} COMPLETE!`, 160, y + 28, { color: "#ffd66a", size: 15, align: "center" });
    const lines = [
      "The Zenith Engine is still; dawn breaks gold",
      "over the core, and Tock turns the Zenith Key",
      "as every clock in the city agrees again.",
    ];
    for (let i = 0; i < lines.length; i++) {
      text(ctx, lines[i], 160, y + 48 + i * 11, { color: i === 2 ? "#fff1b8" : "#e6dcc8", size: 7, align: "center" });
    }
    text(ctx, `FINAL SCORE ${Math.round(score)}   LIVES ${lives}`, 160, y + 88, {
      color: "#8fe8ff",
      size: 9,
      align: "center",
    });
    const nextC = nextCycle(cycle);
    text(ctx, `NEXT: ${tierLabelForCycle(nextC)} AWAITS`, 160, y + 108, {
      color: "#ffd447",
      size: 8,
      align: "center",
    });
    text(ctx, "Courier Tock freed the Clockwork Core - 4 worlds saved.", 160, y + 124, {
      color: "#c7b9e6",
      size: 7,
      align: "center",
    });
  };

  const drawOverOverlay = (ctx) => {
    rect(ctx, 0, 0, W, H, "rgba(7,5,14,0.72)");
    const x = 34;
    const y = 70;
    const w = 252;
    const h = 104;
    rect(ctx, x + 2, y + 2, w, h, "#05040a");
    rect(ctx, x, y, w, h, "#1c1220");
    rect(ctx, x, y, w, 2, "#ff8a6b");
    rect(ctx, x, y + h - 2, w, 2, "#ff8a6b");
    rect(ctx, x, y, 2, h, "#8a3a3a");
    rect(ctx, x + w - 2, y, 2, h, "#8a3a3a");
    const timedOut = timeLeft <= 0;
    text(ctx, timedOut ? "MIDNIGHT STRUCK!" : "TOCK FELL!", 160, y + 12, {
      color: "#ff8a6b",
      size: 15,
      align: "center",
    });
    const lines = timedOut
      ? ["The great clock tolled twelve before Tock", "could reach the bell. The hour is lost."]
      : ["The tower claimed its courier on stage", `${world}-${stage}, and midnight went unanswered.`];
    for (let i = 0; i < lines.length; i++) {
      text(ctx, lines[i], 160, y + 36 + i * 11, { color: "#e6dcc8", size: 7, align: "center" });
    }
    text(ctx, `SCORE ${Math.round(score)}   STAGE ${world}-${stage}  CYCLE ${cycle}`, 160, y + 66, {
      color: "#ffd447",
      size: 9,
      align: "center",
    });
    text(ctx, "PRESS A / START TO TRY AGAIN", 160, y + 84, {
      color: Math.floor(elapsed * 3) % 2 === 0 ? "#fff1b8" : "#c7b9e6",
      size: 7,
      align: "center",
    });
  };

  const render = (ctx) => {
    if (!ctx) return;
    if (state === "title") {
      drawTitle(ctx);
      return;
    }
    drawBackdrop(ctx);
    drawDrafts(ctx);
    const shakeBeat = hitBeat || defeatBeat;
    let shaking = false;
    if (
      shakeBeat &&
      typeof ctx.save === "function" &&
      typeof ctx.translate === "function" &&
      typeof ctx.restore === "function"
    ) {
      const amp = hitBeat ? 2 : 3.2;
      const shakeX = Math.round(Math.sin(shakeBeat.age * 92) * amp);
      const shakeY = Math.round(Math.cos(shakeBeat.age * 71) * amp * 0.6);
      ctx.save();
      ctx.translate(shakeX, shakeY);
      shaking = true;
    }

    // Ladders first so platforms overlap their tops.
    for (const l of ladders) drawLadder(ctx, l);

    // Falling cog warnings.
    for (const w of warnings) {
      const blink = Math.floor(w.timer * 16) % 2 === 0;
      const col = blink ? "#ffd447" : "#ff8a5b";
      rect(ctx, w.x - 1, HUD_H + 2, 3, 4, col);
      rect(ctx, w.x - 3, HUD_H + 6, 7, 2, col);
      rect(ctx, w.x - 5, HUD_H + 8, 11, 2, col);
    }

    // Lightning (behind platforms, in front of backdrop).
    for (const s of strikes) {
      const sx = Math.round(s.x);
      if (s.phase === "warn") {
        const blink = Math.floor(s.timer * 20) % 2 === 0;
        const col = blink ? "#ffe27a" : "#8a7a4a";
        for (let y = HUD_H + 2; y < H; y += 10) {
          rect(ctx, sx, y, 1, 4, col);
        }
        rect(ctx, sx - 3, HUD_H + 1, 7, 2, col);
        rect(ctx, sx - 1, HUD_H + 3, 3, 2, col);
      } else {
        for (let y = HUD_H; y < H; y += 8) {
          const off = Math.round(Math.sin(y * 1.7 + s.x) * 3);
          rect(ctx, sx + off - 1, y, 3, 8, "#8fe8ff");
          rect(ctx, sx + off - 2, y + 2, 1, 4, "#4fb3d9");
          rect(ctx, sx + off, y, 1, 8, "#fff7d6");
        }
      }
    }

    // Goal + boss + rival.
    drawGoalBell(ctx);
    drawBoss(ctx);
    drawRival(ctx);

    // Platforms and moving gear platforms.
    for (const p of platforms) drawPlatform(ctx, p, pal.platform);
    for (const m of movers) drawMover(ctx, m);

    // Pendulums.
    for (const p of pendulums) drawPendulum(ctx, p);

    // Spring traps.
    for (const s of springTraps) drawSpringTrap(ctx, s);

    // Piston hammers.
    drawPistons(ctx);

    // Patrolling gears.
    for (const g of gears) {
      const f = ((Math.floor(g.frame) % 8) + 8) % 8;
      drawSprite(ctx, GEAR_FRAMES[f], pal.gearPal, Math.round(g.x) - 8, Math.round(g.y) - 8);
    }

    // Sentries.
    for (const s of sentries) {
      if (s.dead) continue;
      const bounce = Math.floor(s.frame) % 2 === 0 ? 0 : 1;
      drawSprite(ctx, SPR_SENTRY, PAL_SENTRY, Math.round(s.x) - 5, Math.round(s.y) - 13 + bounce);
      if (s.maxHp > 1) {
        if (s.maxHp <= 8) {
          for (let i = 0; i < s.maxHp; i++) {
            rect(ctx, Math.round(s.x) - 5 + i * 4, Math.round(s.y) - 18, 2, 2, i < s.hp ? "#ffd447" : "#4a2634");
          }
        } else {
          rect(ctx, Math.round(s.x) - 8, Math.round(s.y) - 18, 16, 2, "#4a2634");
          rect(ctx, Math.round(s.x) - 8, Math.round(s.y) - 18, Math.max(1, Math.round((16 * s.hp) / s.maxHp)), 2, "#ffd447");
        }
      }
    }

    // Bats.
    for (const b of bats) {
      if (b.dead) continue;
      const rows = b.frame ? SPR_BAT_B : SPR_BAT_A;
      drawSprite(ctx, rows, PAL_BAT, Math.round(b.x) - 4, Math.round(b.y) - 2);
      if (b.maxHp > 1) {
        if (b.maxHp <= 8) {
          for (let i = 0; i < b.maxHp; i++) {
            rect(ctx, Math.round(b.x) - 4 + i * 4, Math.round(b.y) - 8, 2, 2, i < b.hp ? "#ffd447" : "#4a2634");
          }
        } else {
          rect(ctx, Math.round(b.x) - 8, Math.round(b.y) - 8, 16, 2, "#4a2634");
          rect(ctx, Math.round(b.x) - 8, Math.round(b.y) - 8, Math.max(1, Math.round((16 * b.hp) / b.maxHp)), 2, "#ffd447");
        }
      }
    }

    // Falling cogs.
    for (const c of cogs) {
      if (c.dead) continue;
      const f = ((Math.floor(c.frame) % 8) + 8) % 8;
      rect(ctx, Math.round(c.x) - 1, Math.round(c.y) - 12, 2, 8, "rgba(224,122,74,0.35)");
      drawSprite(ctx, COG_FRAMES[f], pal.cogPal, Math.round(c.x) - 4, Math.round(c.y) - 4);
    }

    drawOrbits(ctx);

    // Pickups.
    for (const p of pickups) {
      if (p.taken) continue;
      drawPickup(ctx, p);
    }

    // Particles.
    for (const p of particles) {
      rect(ctx, Math.round(p.x), Math.round(p.y), p.size, p.size, p.color);
    }

    // Player (kept visible during hit/defeat beats).
    const blink = invuln > 0 && !hitBeat && !defeatBeat && Math.floor(invuln * 18) % 2 === 0;
    const px = Math.round(player.x) - 5;
    const py = Math.round(player.y) - PLAYER_H;
    if (player.dashTimer > 0) {
      const dx = Math.round(player.dashDirX * 6);
      const dy = Math.round(player.dashDirY * 6);
      for (let i = 1; i <= 3; i++) {
        rect(ctx, px + 5 - dx * i, py + 7 - dy * i, 10 - i * 2, 1, i % 2 === 0 ? pal.accent2 : pal.accent);
      }
    }
    if (pulseTimer > 0) {
      const prog = 1 - pulseTimer / PULSE_TIME;
      const pr = 8 + prog * PULSE_RADIUS;
      const cx = Math.round(player.x);
      const cy = Math.round(player.y - 7);
      for (let i = 0; i < 18; i++) {
        const ang = (i / 18) * Math.PI * 2 + prog * 0.6;
        const sx = Math.round(cx + Math.cos(ang) * pr);
        const sy = Math.round(cy + Math.sin(ang) * pr);
        rect(ctx, sx - 1, sy - 1, i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2, i % 2 === 0 ? pal.accent2 : "#fff7d6");
      }
    }
    if (!blink) {
      const climbBob = player.climbing ? Math.floor(elapsed * 8) % 2 : 0;
      drawSprite(ctx, SPR_CLIMBER, PAL_CLIMBER, px, py + (climbBob ? 1 : 0));
      if (player.climbing) {
        const handY = py + 8 + (climbBob ? 2 : 0);
        rect(ctx, px - 1, handY, 2, 2, "#eab98d");
        rect(ctx, px + 9, handY + (climbBob ? -2 : 2), 2, 2, "#eab98d");
      }
    }
    // Shield bubble corners are visible even while blinking.
    if (shield > 0) {
      const pulse = Math.floor(elapsed * 6) % 2 === 0;
      const c1 = pulse ? "#8fe8ff" : "#e6fdff";
      rect(ctx, px - 4, py - 4, 4, 2, c1);
      rect(ctx, px - 4, py - 4, 2, 4, c1);
      rect(ctx, px + 10, py - 4, 4, 2, c1);
      rect(ctx, px + 12, py - 4, 2, 4, c1);
      rect(ctx, px - 4, py + 13, 4, 2, c1);
      rect(ctx, px - 4, py + 11, 2, 4, c1);
      rect(ctx, px + 10, py + 13, 4, 2, c1);
      rect(ctx, px + 12, py + 11, 2, 4, c1);
    }
    // Speed shoes trail.
    if (shoesTimer > 0 && Math.abs(player.vx) > 5) {
      rect(ctx, px - 3, py + 12, 4, 1, "#ffb36b");
      rect(ctx, px + 9, py + 11, 3, 1, "#ffe27a");
    }
    // Spring jump coils.
    if (springTimer > 0) {
      rect(ctx, px - 2, py + 12, 2, 3, "#8fe8ff");
      rect(ctx, px + 10, py + 12, 2, 3, "#8fe8ff");
      rect(ctx, px - 2, py + 14, 14, 1, "#4fb3d9");
    }
    // Score x2 spark above head.
    if (x2Timer > 0 && Math.floor(elapsed * 6) % 2 === 0) {
      rect(ctx, px + 4, py - 4, 2, 2, "#ff8ae8");
    }

    // Popups.
    for (const p of popups) {
      if (p.life < 0.18 && Math.floor(p.life * 30) % 2 === 0) continue;
      text(ctx, p.text, Math.round(p.x), Math.round(p.y), {
        color: p.color,
        size: 7,
        align: "center",
      });
    }

    if (shaking) ctx.restore();

    // Hit flash bars.
    if (hitFlash > 0 && Math.floor(hitFlash * 24) % 2 === 0) {
      rect(ctx, 0, HUD_H, W, 2, "#ff8a6b");
      rect(ctx, 0, H - 2, W, 2, "#ff8a6b");
    }

    // Scene overlays.
    drawBossBar(ctx);
    drawHud(ctx);
    drawIntroBanner(ctx);
    drawTutorialTip(ctx);
    drawCardBeat(ctx);
    drawHitBeat(ctx);
    drawDefeatBeat(ctx);
    if (state === "won") drawEnding(ctx);
    if (state === "over") drawOverOverlay(ctx);
  };

  const getCheckpoint = () => {
    if (state === "title") {
      return titleCheckpoint ? { ...titleCheckpoint } : null;
    }
    if (state === "won" || (cardBeat && cardBeat.kind === "complete")) {
      if (pendingNextCheckpoint) return { ...pendingNextCheckpoint };
      return {
        v: CHECKPOINT_VERSION,
        seed: currentSeed,
        level: 1,
        world: LEVEL_DEFS[0].world,
        stage: LEVEL_DEFS[0].stage,
        cycle: nextCycle(cycle),
        score: 0,
        lives: START_LIVES,
        elapsed: 0,
      };
    }
    if (!stageCheckpoint) return null;
    return { ...stageCheckpoint };
  };

  const getState = () => {
    let label;
    const inCard = Boolean(cardBeat);
    if (state === "title") {
      label = titleCheckpoint
        ? `CONTINUE ${titleCheckpoint.world}-${titleCheckpoint.stage} C${titleCheckpoint.cycle}`
        : "PRESS A / START";
    } else if (state === "won") {
      label = `CYCLE ${cycle} COMPLETE`;
    } else if (state === "over") {
      label = timeLeft <= 0 ? "TIME'S UP" : "TOCK FELL";
    } else if (cardBeat) {
      label =
        cardBeat.kind === "complete"
          ? `CYCLE ${cycle} COMPLETE`
          : cardBeat.kind === "world"
            ? `WORLD ${world} CLEAR`
            : `${def.stageName.toUpperCase()} CLEAR`;
    } else if (defeatBeat) {
      label = defeatBeat.cause === "MIDNIGHT STRUCK" ? "MIDNIGHT STRUCK" : "TOCK FELL";
    } else if (hitBeat) {
      label = `HIT! LIVES ${lives}`;
    } else {
      label = `${def.stageName.toUpperCase()}  TIME ${Math.ceil(Math.max(0, timeLeft))}`;
      if (boss && !boss.dead) {
        label += `  ${boss.name || "WARDEN"}${boss.phases > 1 ? ` P${boss.phase}` : ""} ${boss.hp}/${boss.maxHp}`;
      } else if (rival && !rival.dead) {
        const rtag = String(rival.name || "RIVAL").split(" ").pop();
        label += `  ${rtag} ${rival.hp}/${rival.maxHp}`;
      }
    }
    if (state === "playing" && !inCard && !hitBeat && !defeatBeat) {
      label += `  CYCLE ${cycle}`;
    }
    return {
      state,
      score: Math.max(0, Math.round(score)),
      level,
      levels: MAX_LEVELS,
      world,
      stage,
      worldName: def ? def.worldName : "",
      stageName: def ? def.stageName || def.name : "",
      cycle,
      tier: tierKeyForCycle(cycle),
      tierKey: tierKeyForCycle(cycle),
      lives,
      time: Math.max(0, Math.round(timeLeft * 10) / 10),
      label,
      message: message || "",
      phase: defeatBeat
        ? "defeat"
        : hitBeat
          ? "hit"
          : cardBeat
            ? cardBeat.kind === "complete"
              ? "complete"
              : cardBeat.kind === "world"
                ? "worldclear"
                : "clear"
            : "play",
      verbReady: world >= 3 ? "chime-pulse" : world === 2 ? "wind-dash" : null,
      dashReady: Boolean(world >= 2 && player && player.dashCooldown <= 0 && player.dashTimer <= 0),
      pulseReady: Boolean(world >= 3 && pulseCooldown <= 0 && pulseTimer <= 0),
      pulseCooldown: world >= 3 ? Math.round(pulseCooldown * 100) / 100 : 0,
      checkpointAvailable: Boolean(getCheckpoint()),
    };
  };

  reset(seed, { checkpoint: initialCheckpoint, progress: initialProgress });

  return { reset, startRun, update, render, getState, getCheckpoint };
}
