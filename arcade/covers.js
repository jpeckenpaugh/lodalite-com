// Original Retro Arcade cartridge covers, drawn as small pixel-art canvases.
// Every cover shares one consistent cartridge body/label layout and has its
// own limited palette and 21x17 pixel scene. No external images or fonts.

import { ARCADE_GAME_IDS } from "../shared/arcade-games.js";

export const COVER_WIDTH = 96;
export const COVER_HEIGHT = 120;
const CELL = 4;
const COLS = 21;
const ROWS = 17;
const ART_X = 6;
const ART_Y = 25;

const SHELL_OUTER = "#080c17";
const SHELL_BODY = "#1a2338";
const SHELL_LIGHT = "#2b3754";
const SHELL_DARK = "#0f1526";
const SHELL_FOOT = "#0e1527";

// 3x5 pixel font for the LDL label and the cartridge footer wordmark.
const GLYPHS = {
  L: ["100", "100", "100", "100", "111"],
  O: ["111", "101", "101", "101", "111"],
  D: ["110", "101", "101", "101", "110"],
  A: ["010", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  T: ["111", "010", "010", "010", "010"],
  E: ["111", "100", "110", "100", "111"],
  0: ["111", "101", "101", "101", "111"],
  1: ["010", "110", "010", "010", "111"],
  2: ["111", "001", "111", "100", "111"],
  3: ["111", "001", "111", "001", "111"],
  4: ["101", "101", "111", "001", "001"],
  5: ["111", "100", "111", "001", "111"],
  6: ["111", "100", "111", "101", "111"],
  7: ["111", "001", "010", "010", "010"],
  8: ["111", "101", "111", "101", "111"],
  9: ["111", "101", "111", "001", "111"],
  "-": ["000", "000", "111", "000", "000"],
  ".": ["000", "000", "000", "000", "010"],
  " ": ["000", "000", "000", "000", "000"],
};

const COVERS = {
  "ldl-001": {
    ldlId: "LDL-001",
    pattern: "court",
    palette: {
      label: "#ffe7b8", ink: "#14212b", bg: "#06232c", bg2: "#0c3a44",
      k: "#031116", d: "#0f4d58", p: "#2dd4bf", s: "#38bdf8", a: "#ffb454", w: "#fff6d8",
    },
    art: [
      ".....................",
      "..pp......w.......ss.",
      "..pp......w.......ss.",
      "..pp......w..aa...ss.",
      "..pp......w...aa..ss.",
      "..pp......w....aa.ss.",
      "..pp......w...aa..ss.",
      "..pp......w..aa...ss.",
      "..pp......w.......ss.",
      "..pp......w....a..ss.",
      "..pp......w...aa..ss.",
      "..pp......w.......ss.",
      "..pp......w.......ss.",
      "..pp......w.......ss.",
      "..pp......w..........",
      ".....................",
      ".....................",
    ],
  },
  "ldl-002": {
    ldlId: "LDL-002",
    pattern: "stripes",
    palette: {
      label: "#e3f7ff", ink: "#0e2338", bg: "#071a33", bg2: "#0e2b50",
      k: "#071326", d: "#1a4977", p: "#7dd3fc", s: "#c084fc", a: "#f472b6", w: "#f0f9ff",
    },
    art: [
      ".....................",
      "........p............",
      ".......psp.....s.....",
      "......pswsp...sps....",
      ".....pswwwsp..psp....",
      "....pswawwsp...s.....",
      "...pswwwawsp......a..",
      "...pswwawwsp.........",
      "....pswwwsp...p......",
      ".....pswsp...psp.....",
      "......psp.....p...s..",
      ".......p......w..s...",
      ".............w.......",
      "..ppppppppppppppp....",
      ".sssssssssssssssss...",
      ".....................",
      ".....................",
    ],
  },
  "ldl-003": {
    ldlId: "LDL-003",
    pattern: "stars",
    palette: {
      label: "#d8f3dc", ink: "#10261c", bg: "#06140f", bg2: "#0d2b20",
      k: "#03100a", d: "#1d4d36", p: "#5eead4", s: "#fbbf24", a: "#fb7185", w: "#ecfdf5",
    },
    art: [
      ".....................",
      "....s.....s.....s....",
      "...sps...sps...sps...",
      "...sps...sps...sps...",
      "....s.....s.....s....",
      ".....................",
      "..s...s...s...s...s..",
      ".sps.sps.sps.sps.sps.",
      "..s...s...s...s...s..",
      ".....................",
      "........w.w..........",
      ".......wwwww.........",
      "......pwwwwwp........",
      ".......pwpwp.........",
      "....d..ppppp..d......",
      "....ddddddddddd......",
      ".....................",
    ],
  },
  "ldl-004": {
    ldlId: "LDL-004",
    pattern: "range",
    palette: {
      label: "#e0e7ff", ink: "#11142a", bg: "#090c22", bg2: "#161a3d",
      k: "#050714", d: "#2b3168", p: "#818cf8", s: "#a78bfa", a: "#fbbf24", w: "#eef2ff",
    },
    art: [
      ".....................",
      "....sss..............",
      "...sssss.....ppp.....",
      "..ssksss....ppppp....",
      "..ssssss...ppkpppp...",
      "...ssss...pppkkppp...",
      "....ss.....ppppp.....",
      ".....s......ppp......",
      "..............a......",
      ".........a...........",
      "....ddd..............",
      "...ddddd.....a.......",
      "..ddkdddd............",
      "..ddddddd...s........",
      "...ddddd.............",
      "....ddd..............",
      ".....................",
    ],
  },
  "ldl-005": {
    ldlId: "LDL-005",
    pattern: "grid",
    palette: {
      label: "#dcfce7", ink: "#0d2417", bg: "#06170e", bg2: "#0c2b1a",
      k: "#03100a", d: "#1b4d31", p: "#4ade80", s: "#22d3ee", a: "#fde047", w: "#f0fdf4",
    },
    art: [
      ".....................",
      "..a.a.a..............",
      ".....................",
      "..p..ppppppp.........",
      "..p........p.........",
      "..p..aaaa..p....a....",
      "..p........pppppp....",
      "..p.............p....",
      "..ppppppp..aaa..p....",
      "........p.......p....",
      "........p..s....p....",
      "........p..s....p....",
      "..aaa...p..s....p....",
      "........ppppppppp....",
      ".....................",
      "..s.s.s.s............",
      ".....................",
    ],
  },
  "ldl-006": {
    ldlId: "LDL-006",
    pattern: "waves",
    palette: {
      label: "#e6ffd9", ink: "#12260e", bg: "#071f16", bg2: "#0e3426",
      k: "#04110b", d: "#1f5a3c", p: "#84cc16", s: "#4ade80", a: "#facc15", w: "#f7fee7",
    },
    art: [
      ".....................",
      "...........ssssss....",
      "..........ssssssss...",
      "....aa...ssssssssss..",
      "...app...ssksskssss..",
      "...apw...ssssssssss..",
      "....aa....ssssssss...",
      "...........ssssss....",
      ".....................",
      ".....dddd............",
      "......pp.....dddd....",
      "....aaaaaa....pp.....",
      "...aaaaaaaa..........",
      ".....................",
      "..dddd.....ssss......",
      ".dddddd...ssssss.....",
      ".....................",
    ],
  },
  "ldl-007": {
    ldlId: "LDL-007",
    pattern: "grid",
    palette: {
      label: "#ffe4c7", ink: "#2b1608", bg: "#1e1006", bg2: "#3a210d",
      k: "#160b04", d: "#6b3b17", p: "#f59e0b", s: "#a16207", a: "#fde047", w: "#fff7ed",
    },
    art: [
      ".....................",
      "........dddd.........",
      "........d..d.........",
      "........d..d.........",
      "..pppp..d..d..ssss...",
      "..p..p..d..d..s..s...",
      "..pppp..d..d..ssss...",
      "..p.....d..d..s......",
      "..p.....d..d..s...aa.",
      "..pppp..d..d..ssss...",
      "........d..d.........",
      ".....aaaa....pppp....",
      ".....appp....p..p....",
      "....aaappp..pppppp...",
      "...aaaaappp.dddddd...",
      "..dddddddddddddddd...",
      ".....................",
    ],
  },
  "ldl-008": {
    ldlId: "LDL-008",
    pattern: "maze",
    palette: {
      label: "#ffe8b0", ink: "#24180a", bg: "#0e1326", bg2: "#182041",
      k: "#050713", d: "#28325e", p: "#fbbf24", s: "#a855f7", a: "#fff3b0", w: "#fffbe8",
    },
    art: [
      ".....................",
      ".kkkkkkkkkkkkkkkkkkk.",
      ".k.......k.........k.",
      ".k.aaa...k...ssss..k.",
      ".k.aw.a..k...s..s..k.",
      ".k.aaaa..k...ssss..k.",
      ".k.......k.........k.",
      ".kkkk.kkkkkkkk.kkkkk.",
      ".k..........a......k.",
      ".k.....sss.awa.....k.",
      ".k.....sks..a......k.",
      ".k.....sss.........k.",
      ".k..aaaa...k...pp..k.",
      ".k..awwa...k...pp..k.",
      ".k..aaaa...k.......k.",
      ".kkkkkkkkkkkkkkkkkkk.",
      ".....................",
    ],
  },
  "ldl-009": {
    ldlId: "LDL-009",
    pattern: "stars",
    palette: {
      label: "#e0e7ff", ink: "#101226", bg: "#080b1f", bg2: "#151a3d",
      k: "#040612", d: "#2a326b", p: "#60a5fa", s: "#f472b6", a: "#facc15", w: "#f8fafc",
    },
    art: [
      ".....................",
      "...s.....s.....s.....",
      "..sps...sps...sps....",
      "...s..a..s..a..s.....",
      "....a.....a.....a....",
      "..a...a...a...a...a..",
      ".....aa..aa..aa......",
      "........w.w..........",
      ".......wwwww.........",
      "......pwwwwwp........",
      ".......pwpwp.........",
      "....d..ppppp..d......",
      "....ddddddddddd......",
      ".....................",
      "..a....a.....a.......",
      ".....................",
      ".....................",
    ],
  },
  "ldl-010": {
    ldlId: "LDL-010",
    pattern: "sky",
    palette: {
      label: "#dff6ff", ink: "#0c2330", bg: "#082438", bg2: "#0f3a55",
      k: "#04121d", d: "#21607d", p: "#67e8f9", s: "#38bdf8", a: "#fbbf24", w: "#f0f9ff",
    },
    art: [
      ".....................",
      ".......sss...a.......",
      "......sssss..a.......",
      ".....sssssss.a.......",
      "....pppppppppppp.....",
      "...pp.wwwwwwww.pp....",
      "..pp.w........w.pp...",
      "..p.w..pppppp..w.p...",
      "..p.w.pppppppp.w.p...",
      "..p.wpppsssppppw.p...",
      "..p..ppssssspp...p...",
      ".....ppppppppp.......",
      "......pp...pp........",
      ".......p...p....a....",
      "......d.....d...a....",
      ".................a...",
      ".....................",
    ],
  },
  "ldl-011": {
    ldlId: "LDL-011",
    pattern: "leaves",
    palette: {
      label: "#e6ffd6", ink: "#10260d", bg: "#071b0e", bg2: "#0e321a",
      k: "#031007", d: "#276b2c", p: "#4ade80", s: "#f97316", a: "#fde047", w: "#f0fdf4",
    },
    art: [
      ".....................",
      "....ppppppppppppp....",
      "...p.............p...",
      "..p...ssss.ssss...p..",
      "..p....aa....aa....p.",
      "..p..sssss.sssss...p.",
      "..p....aa....aa....p.",
      "..p..ssss...ssss...p.",
      "..p....aa....aa....p.",
      "..p.......pp.......p.",
      "..p..pp..pppp..pp..p.",
      "..p..pppppppppppp..p.",
      "..p....d......d....p.",
      "..p...ddd....ddd...p.",
      "..p..ddddd..ddddd..p.",
      "...p.ddddd..ddddd.p..",
      "....ppppppppppppp....",
    ],
  },
  "ldl-012": {
    ldlId: "LDL-012",
    pattern: "soil",
    palette: {
      label: "#ffe6c7", ink: "#2a180a", bg: "#1b1208", bg2: "#33210f",
      k: "#0f0904", d: "#6b4423", p: "#d97706", s: "#38bdf8", a: "#fde047", w: "#fff7ed",
    },
    art: [
      ".....................",
      ".dddddddddddddddddd..",
      ".dppppd...dddddddddd.",
      ".dp..pd...d...a...dd.",
      ".dppppd..dd..aaa..dd.",
      ".dddddd..dd...a...dd.",
      ".dd..dd..dd.......dd.",
      ".dd..dd..dd..aaaa.dd.",
      ".dd..dd..dd..awwa.dd.",
      ".dd..dd..dd..aaaa.dd.",
      ".dd..ssssssssssssdd..",
      ".dd..s..........sdd..",
      ".dd..ssssssssssssdd..",
      ".dd....ddd..dddddddd.",
      ".dd...dppd..dddddddd.",
      ".dd...dppd..dddddddd.",
      ".....................",
    ],
  },
  "ldl-013": {
    ldlId: "LDL-013",
    pattern: "sky",
    palette: {
      label: "#f5e8ff", ink: "#211033", bg: "#130a24", bg2: "#22113d",
      k: "#0b0518", d: "#3b2368", p: "#c084fc", s: "#f472b6", a: "#fde047", w: "#faf5ff",
    },
    art: [
      ".....................",
      "..........p..........",
      ".........psp.........",
      "........pwwwp........",
      ".......pw.a.wp.......",
      "......pswawwsp.......",
      ".....ppswwwspp.......",
      "....pppsssssppp......",
      "...ppppssssspppp.....",
      "..ppp.sssss.ssspp....",
      "..pp..ssss...sssp....",
      ".....ssss.....ss.....",
      "....ssss.......ss....",
      "...sss...........s...",
      "..ss...............s.",
      ".....................",
      ".....................",
    ],
  },
  "ldl-014": {
    ldlId: "LDL-014",
    pattern: "grid",
    palette: {
      label: "#ffe9c9", ink: "#29190c", bg: "#1a1208", bg2: "#30210f",
      k: "#100904", d: "#6b4b1f", p: "#f59e0b", s: "#d97706", a: "#fde047", w: "#fffbeb",
    },
    art: [
      ".....................",
      "..........aa.........",
      ".........aaaa........",
      "........a....a.......",
      ".........aaaa........",
      "..........dd.........",
      "..........dd.........",
      "......dddddddd.......",
      "......d......d...ss..",
      "......d..pp..d..s..s.",
      "..ss..d..pp..d..ssss.",
      ".s..s.d......d...ss..",
      ".ssss.dddddddd..s..s.",
      "..pp...d....d...ssss.",
      ".pppp..dd..ddd...s.s.",
      "..pp....ddddddd......",
      ".....................",
    ],
  },
  "ldl-015": {
    ldlId: "LDL-015",
    pattern: "sky",
    palette: {
      label: "#e6f0ff", ink: "#0f1a2e", bg: "#0a1a2e", bg2: "#143353",
      k: "#050f1c", d: "#2b5f8f", p: "#60a5fa", s: "#f97316", a: "#fde047", w: "#f8fafc",
    },
    art: [
      ".....................",
      ".....pp..............",
      "....pppp.....ssss....",
      "...ppwppp...ssssss...",
      "..pppppp...sswssss...",
      ".ppppppp...ssssss....",
      "..p..ppp....ssss.....",
      ".....aa......aa......",
      ".....aa......aa......",
      "..www....ww....www...",
      ".....................",
      "......ppp....ppp.....",
      ".....ppppp..ppppp....",
      "....pppppp..pppppp...",
      ".....pppp....pppp....",
      ".....................",
      ".....................",
    ],
  },
  "ldl-016": {
    ldlId: "LDL-016",
    pattern: "sky",
    palette: {
      label: "#ffe8c2", ink: "#2a1608", bg: "#1a1008", bg2: "#3a2410",
      k: "#100804", d: "#7c4a1e", p: "#f59e0b", s: "#38bdf8", a: "#fb7185", w: "#fff7ed",
    },
    art: [
      ".....................",
      "......aaaaa..........",
      "....aapppppaa........",
      "...apwwppwwppa.......",
      "..aappppppppppa......",
      "..aa..ppppp..aa......",
      "......pp.pp..........",
      ".....pp...pp...s.....",
      "....sss....sss.......",
      ".....................",
      "....ddddddd..........",
      "..ddddddddddd...pp...",
      ".dd..ddddd..dd..pp...",
      "dd....dd.....dd.pp...",
      ".................aaa.",
      "..s....s....s..aaaaa.",
      ".....................",
    ],
  },
  "ldl-017": {
    ldlId: "LDL-017",
    pattern: "grid",
    palette: {
      label: "#ffd9c9", ink: "#2a0f08", bg: "#1c0d09", bg2: "#361912",
      k: "#120604", d: "#70301f", p: "#fb7185", s: "#f59e0b", a: "#fde047", w: "#fff1f2",
    },
    art: [
      ".....................",
      "......a..............",
      ".....aaa....ssss.....",
      "....ppppp..s....s....",
      "....pwpwp..s.aa.s....",
      "....ppppp..s.aa.s....",
      "....ppppp...ssss.....",
      ".....ppp.............",
      "..dddddddddddddddd...",
      "..dppppddssssddpppd..",
      "..dppppddssssddpppd..",
      "..dddddddddddddddd...",
      "....pp....ss....pp...",
      "....pp....ss....pp...",
      "..aaaaaaaaaaaaaaaa...",
      ".....................",
      ".....................",
    ],
  },
  "ldl-018": {
    ldlId: "LDL-018",
    pattern: "stars",
    palette: {
      label: "#ffe4b8", ink: "#24140a", bg: "#0c1026", bg2: "#191f44",
      k: "#050713", d: "#323a75", p: "#fbbf24", s: "#38bdf8", a: "#fb7185", w: "#fff7d6",
    },
    art: [
      ".....................",
      "...w.................",
      "..www....dddddddd....",
      "...w.....dppdpppd....",
      ".........dppdpppd....",
      ".....sss.dppdpppd....",
      ".....s.s.dppdpppd....",
      ".....sss.dddddddd....",
      ".....sss.d..aaaa.d...",
      ".........d..apwa.d...",
      "....pp...d..aaaa.d...",
      "...pppp..d...dd..d...",
      "...pwp...d...dd..d...",
      "..ppppp..dddddddddd..",
      "..p...p..dddddddddd..",
      ".....................",
      ".....................",
    ],
  },
  "ldl-019": {
    ldlId: "LDL-019",
    pattern: "range",
    palette: {
      label: "#ffebc2", ink: "#2a1b08", bg: "#1c1408", bg2: "#382a10",
      k: "#100a03", d: "#7c5a1e", p: "#f97316", s: "#facc15", a: "#fb7185", w: "#fff7ed",
    },
    art: [
      ".....................",
      ".....................",
      ".....................",
      ".............a.......",
      ".............aa......",
      "............a.a......",
      ".......kkkkk..a......",
      "......k....kk.a......",
      ".....kk..ppk.k.......",
      "....kkk.pppk.........",
      "...kkkkkppk..........",
      "..kk....kk...........",
      ".kk..s..kk....ss.....",
      "....ssss.....ssss....",
      "..ddsssss...sssssss..",
      ".dddddddddddddddddd..",
      "dddddddddddddddddddd.",
    ],
  },
  "ldl-020": {
    ldlId: "LDL-020",
    pattern: "range",
    palette: {
      label: "#dbeafe", ink: "#0f1a2b", bg: "#0a1420", bg2: "#15283b",
      k: "#050d15", d: "#2f4f66", p: "#64748b", s: "#22c55e", a: "#fbbf24", w: "#f1f5f9",
    },
    art: [
      ".....................",
      ".............ssss....",
      "............ssssss...",
      "............s.aa.s...",
      "............ssssss...",
      "....kkkk.....ssss....",
      "...kppppk............",
      "..kppwpppk..kkkkkk...",
      "..kppppppkk.kppppk...",
      "..kppppppk..kppppk...",
      "..kkkkkkkk..kkkkkk...",
      "...kk..kk............",
      "..dd....dd...aaaa....",
      "..dddddddd...aaaa....",
      ".dddddddddd..dddd....",
      ".....................",
      ".....................",
    ],
  },
};

function drawPixelText(ctx, str, x, y, scale, color) {
  ctx.fillStyle = color;
  let cursor = x;
  for (const ch of String(str)) {
    const glyph = GLYPHS[ch] || GLYPHS[" "];
    for (let row = 0; row < glyph.length; row += 1) {
      const line = glyph[row];
      for (let col = 0; col < line.length; col += 1) {
        if (line[col] === "1") {
          ctx.fillRect(cursor + col * scale, y + row * scale, scale, scale);
        }
      }
    }
    cursor += 4 * scale;
  }
}

function pixelTextWidth(str, scale) {
  return Math.max(0, String(str).length * 4 * scale - scale);
}

function fillPixel(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function drawBackdrop(ctx, cover, x, y, w, h) {
  const { palette, pattern } = cover;
  fillPixel(ctx, x, y, w, h, palette.bg);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const c2 = palette.bg2;
  if (pattern === "stripes") {
    for (let row = 0; row < h; row += 8) fillPixel(ctx, x, y + row, w, 3, c2);
  } else if (pattern === "stars") {
    const offsets = [[7, 6], [23, 13], [41, 5], [58, 18], [72, 9], [14, 32], [36, 28], [66, 36], [52, 47], [27, 45], [78, 51], [10, 56], [60, 60], [44, 62]];
    for (const [dx, dy] of offsets) {
      fillPixel(ctx, x + dx, y + dy, 2, 2, c2);
    }
    fillPixel(ctx, x + 73, y + 25, 1, 1, palette.s);
    fillPixel(ctx, x + 18, y + 17, 1, 1, palette.p);
  } else if (pattern === "grid") {
    for (let col = 0; col < w; col += 8) fillPixel(ctx, x + col, y, 1, h, c2);
    for (let row = 0; row < h; row += 8) fillPixel(ctx, x, y + row, w, 1, c2);
  } else if (pattern === "waves") {
    for (let row = 0; row < h; row += 10) {
      for (let col = 0; col < w; col += 20) {
        fillPixel(ctx, x + col + ((row / 10) % 2) * 6, y + row, 12, 2, c2);
      }
    }
  } else if (pattern === "range") {
    fillPixel(ctx, x, y + h - 24, w, 2, c2);
    fillPixel(ctx, x, y + h - 14, w, 2, c2);
    for (let col = 0; col < w; col += 16) fillPixel(ctx, x + col, y + 8, 2, h, c2);
  } else if (pattern === "court") {
    for (let row = 0; row < h; row += 10) fillPixel(ctx, x + 32, y + row, 2, 5, c2);
    fillPixel(ctx, x, y + 28, w, 2, c2);
    fillPixel(ctx, x, y + h - 30, w, 2, c2);
  } else if (pattern === "maze") {
    for (let row = 0; row < h; row += 14) {
      for (let col = 0; col < w; col += 22) fillPixel(ctx, x + col, y + row, 10, 2, c2);
    }
  } else if (pattern === "sky") {
    fillPixel(ctx, x, y + 34, w, 2, c2);
    fillPixel(ctx, x, y + 48, w, 2, c2);
    fillPixel(ctx, x + 58, y + 10, 6, 2, c2);
    fillPixel(ctx, x + 62, y + 8, 4, 2, c2);
    fillPixel(ctx, x + 12, y + 18, 5, 2, c2);
    fillPixel(ctx, x + 14, y + 16, 3, 2, c2);
  } else if (pattern === "leaves") {
    for (let row = 4; row < h; row += 14) {
      for (let col = 4; col < w; col += 18) fillPixel(ctx, x + col, y + row, 5, 2, c2);
    }
  } else if (pattern === "soil") {
    for (let row = 6; row < h; row += 12) {
      for (let col = 2; col < w; col += 14) fillPixel(ctx, x + col + ((row / 12) % 2) * 4, y + row, 4, 2, c2);
    }
  }
  ctx.restore();
}

export function drawCover(ctx, id, x = 0, y = 0) {
  if (!ctx) return false;
  const cover = COVERS[id];
  if (!cover) return false;
  const p = cover.palette;
  ctx.save?.();
  ctx.translate?.(Math.round(x), Math.round(y));
  if ("imageSmoothingEnabled" in ctx) ctx.imageSmoothingEnabled = false;

  // Consistent cartridge shell.
  fillPixel(ctx, 0, 0, COVER_WIDTH, COVER_HEIGHT, SHELL_OUTER);
  fillPixel(ctx, 2, 2, 92, 116, SHELL_BODY);
  fillPixel(ctx, 2, 2, 92, 2, SHELL_LIGHT);
  fillPixel(ctx, 2, 2, 2, 116, SHELL_LIGHT);
  fillPixel(ctx, 2, 114, 92, 4, SHELL_DARK);
  fillPixel(ctx, 92, 2, 2, 116, SHELL_DARK);
  // Cartridge corner notches.
  fillPixel(ctx, 0, 0, 4, 4, SHELL_OUTER);
  fillPixel(ctx, 92, 0, 4, 4, SHELL_OUTER);
  fillPixel(ctx, 0, 116, 4, 4, SHELL_OUTER);
  fillPixel(ctx, 92, 116, 4, 4, SHELL_OUTER);

  // Top LDL label with pixel-font LDL number.
  fillPixel(ctx, 6, 6, 84, 16, p.label);
  fillPixel(ctx, 6, 6, 84, 1, p.w);
  fillPixel(ctx, 6, 21, 84, 1, p.ink);
  fillPixel(ctx, 6, 6, 1, 16, p.ink);
  fillPixel(ctx, 89, 6, 1, 16, p.ink);
  const labelText = cover.ldlId;
  const labelScale = 2;
  const labelX = Math.floor((COVER_WIDTH - pixelTextWidth(labelText, labelScale)) / 2);
  drawPixelText(ctx, labelText, labelX, 9, labelScale, p.ink);
  fillPixel(ctx, 9, 11, 3, 6, p.a);
  fillPixel(ctx, 84, 11, 3, 6, p.a);

  // Art window.
  fillPixel(ctx, 4, 23, 88, 72, p.k);
  fillPixel(ctx, 5, 24, 86, 70, p.d);
  drawBackdrop(ctx, cover, ART_X, ART_Y, COLS * CELL, ROWS * CELL);
  const art = cover.art;
  const colors = {
    k: p.k, d: p.d, p: p.p, s: p.s, a: p.a, w: p.w,
  };
  for (let row = 0; row < ROWS; row += 1) {
    const line = art[row] || "";
    for (let col = 0; col < COLS; col += 1) {
      const ch = line[col] || ".";
      const color = colors[ch];
      if (!color) continue;
      fillPixel(ctx, ART_X + col * CELL, ART_Y + row * CELL, CELL, CELL, color);
    }
  }
  // Subtle art-window inner bezel.
  fillPixel(ctx, 4, 23, 88, 1, p.k);
  fillPixel(ctx, 4, 94, 88, 1, p.k);

  // Footer grip + wordmark.
  fillPixel(ctx, 6, 97, 84, 14, SHELL_FOOT);
  fillPixel(ctx, 6, 97, 84, 1, p.k);
  fillPixel(ctx, 6, 110, 84, 1, p.k);
  fillPixel(ctx, 10, 102, 4, 4, p.p);
  fillPixel(ctx, 82, 102, 4, 4, p.a);
  const brand = "LODALITE";
  const brandScale = 1;
  const brandX = Math.floor((COVER_WIDTH - pixelTextWidth(brand, brandScale)) / 2);
  drawPixelText(ctx, brand, brandX, 102, brandScale, p.label);
  // Side grip ridges.
  fillPixel(ctx, 90, 101, 2, 2, SHELL_LIGHT);
  fillPixel(ctx, 90, 105, 2, 2, SHELL_LIGHT);
  fillPixel(ctx, 4, 101, 2, 2, SHELL_LIGHT);
  fillPixel(ctx, 4, 105, 2, 2, SHELL_LIGHT);

  ctx.restore?.();
  return true;
}

export function renderCover(canvas, id) {
  if (!canvas || typeof canvas.getContext !== "function") return false;
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
  return drawCover(ctx, id, 0, 0);
}

export function getCoverPalette(id) {
  return COVERS[id]?.palette || null;
}

export function hasCover(id) {
  return Boolean(COVERS[id]);
}

export const COVER_IDS = Object.freeze(ARCADE_GAME_IDS.filter((id) => hasCover(id)));
