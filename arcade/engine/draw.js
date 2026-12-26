// Small Canvas 2D drawing helpers for the 320x240 Retro Arcade virtual display.
import { VIRTUAL_WIDTH, VIRTUAL_HEIGHT } from "./constants.js";

export function clear(ctx, color = "#0b1020") {
  if (!ctx) return;
  // Always clear in logical virtual-display units; the canvas backing store
  // may be supersampled by the console shell.
  const width = VIRTUAL_WIDTH;
  const height = VIRTUAL_HEIGHT;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
}

export function rect(ctx, x, y, w, h, color) {
  if (!ctx) return;
  ctx.fillStyle = color;
  const rx = Math.round(Number(x) || 0);
  const ry = Math.round(Number(y) || 0);
  const rw = Math.round(Number(w) || 0);
  const rh = Math.round(Number(h) || 0);
  if (rw === 0 || rh === 0) return;
  ctx.fillRect(rx, ry, rw, rh);
}

export function text(ctx, str, x, y, opts = {}) {
  if (!ctx) return;
  const {
    color = "#fff",
    size = 10,
    align = "left",
    font = "monospace",
    baseline = "top",
  } = opts || {};
  ctx.save?.();
  ctx.fillStyle = color;
  ctx.font = `${Number(size) || 10}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(String(str ?? ""), Math.round(Number(x) || 0), Math.round(Number(y) || 0));
  ctx.restore?.();
}

// rows: array of equal-ish strings; palette maps single chars -> color.
// "." and " " are transparent. Draws one fillRect per pixel/run at `scale`.
export function drawPixelArt(ctx, rows, palette, x, y, scale = 1) {
  if (!ctx || !Array.isArray(rows)) return;
  const s = Math.max(1, Math.round(Number(scale) || 1));
  const originX = Math.round(Number(x) || 0);
  const originY = Math.round(Number(y) || 0);
  const colors = palette || {};
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    if (typeof row !== "string") continue;
    let runStart = -1;
    let runChar = "";
    for (let col = 0; col <= row.length; col += 1) {
      const ch = col < row.length ? row[col] : "";
      const color = ch === "." || ch === " " ? null : colors[ch];
      if (ch !== runChar) {
        if (runStart >= 0 && runChar !== "." && runChar !== " " && colors[runChar]) {
          ctx.fillStyle = colors[runChar];
          ctx.fillRect(originX + runStart * s, originY + rowIndex * s, (col - runStart) * s, s);
        }
        runStart = col;
        runChar = ch;
        if (!color && ch !== "." && ch !== " ") {
          // Unknown palette character: leave transparent.
        }
      }
    }
  }
}
