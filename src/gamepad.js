// Owns the on-screen touch gamepad: detection, layout, hit testing, and drawing.
// Input routing lives in input.js; this module only describes and paints controls.
import { ctx, game, gamepad, states, touches } from "./state.js";
import { activeColorTheme } from "./colorThemes.js";

const gameplayStates = [states.PLAYING, states.LEVEL_COLLECTING];

export function detectGamepad() {
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  gamepad.enabled = Boolean(coarse || (navigator.maxTouchPoints || 0) > 0);
  return gamepad.enabled;
}

export function gamepadEnabled() {
  return gamepad.enabled;
}

export function gamepadVisible() {
  return gamepad.enabled && gameplayStates.includes(game.state);
}

export function gamepadShootHeld() {
  for (const zone of touches.values()) {
    if (zone === "shoot") return true;
  }
  return false;
}

let safeAreaProbe = null;

function safeAreaBottom() {
  if (!safeAreaProbe) {
    safeAreaProbe = document.createElement("div");
    safeAreaProbe.setAttribute("aria-hidden", "true");
    safeAreaProbe.style.cssText = "position:fixed;left:0;bottom:0;width:0;height:0;padding-bottom:env(safe-area-inset-bottom);visibility:hidden;pointer-events:none;";
    document.body.appendChild(safeAreaProbe);
  }
  return parseFloat(getComputedStyle(safeAreaProbe).paddingBottom) || 0;
}

export function gamepadLayout() {
  const width = Math.min(window.innerWidth, window.visualViewport?.width || window.innerWidth);
  // Some mobile browsers report a layout height taller than the visible area
  // while browser chrome is showing; never anchor below the visual viewport.
  const height = Math.min(window.innerHeight, window.visualViewport?.height || window.innerHeight);
  const unit = Math.max(24, Math.min(42, Math.min(width, height) * 0.075));
  // Keep controls clear of the home/gesture bar and rounded display corners.
  const margin = Math.max(12, unit * 0.45) + Math.min(48, safeAreaBottom()) + 6;
  const leftX = margin + unit;
  const rightX = leftX + unit * 2.2;
  const baseY = height - margin - unit;
  const jumpRadius = unit * 1.2;
  const jumpX = width - margin - jumpRadius;
  const jumpY = height - margin - jumpRadius;
  const smallRadius = unit * 0.86;
  const midY = height - margin - unit;
  const shootX = jumpX - jumpRadius - smallRadius - unit * 0.55;
  const dashX = shootX - smallRadius - unit * 1.85;
  return [
    { id: "left", x: leftX, y: baseY, r: unit, icon: "left" },
    { id: "right", x: rightX, y: baseY, r: unit, icon: "right" },
    { id: "jump", x: jumpX, y: jumpY, r: jumpRadius, icon: "jump" },
    { id: "shoot", x: shootX, y: midY, r: smallRadius, icon: "shoot" },
    { id: "dash", x: dashX, y: midY, r: smallRadius * 0.86, icon: "dash" },
    { id: "duck", x: jumpX, y: jumpY - jumpRadius - unit * 1.35, r: smallRadius, icon: "duck" },
    { id: "pause", x: width - 30, y: 28, r: 16, icon: "pause" },
  ];
}

export function gamepadButtonAt(x, y) {
  let best = "";
  let bestDistance = Infinity;
  for (const button of gamepadLayout()) {
    const distance = Math.hypot(x - button.x, y - button.y);
    const slop = button.id === "pause" ? 10 : 14;
    if (distance <= button.r + slop && distance < bestDistance) {
      best = button.id;
      bestDistance = distance;
    }
  }
  return best;
}

export function drawGamepad() {
  if (!gamepadVisible()) return;
  const theme = activeColorTheme();
  const pressed = new Set(touches.values());
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const button of gamepadLayout()) {
    const down = pressed.has(button.id);
    ctx.beginPath();
    ctx.arc(button.x, button.y, button.r, 0, Math.PI * 2);
    ctx.fillStyle = down ? "rgba(0, 0, 0, 0.22)" : "rgba(255, 255, 255, 0.66)";
    ctx.fill();
    ctx.strokeStyle = theme.ink;
    ctx.lineWidth = Math.max(2, button.r * 0.075);
    ctx.stroke();
    drawIcon(button, theme.ink);
  }
  ctx.restore();
}

function drawIcon(button, ink) {
  const { x, y, r } = button;
  const size = r * 0.46;
  ctx.save();
  ctx.translate(x, y);
  if (button.icon === "left" || button.icon === "right") {
    const direction = button.icon === "right" ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(direction * size, 0);
    ctx.lineTo(-direction * size * 0.7, -size * 0.85);
    ctx.lineTo(-direction * size * 0.7, size * 0.85);
    ctx.closePath();
    ctx.fillStyle = ink;
    ctx.fill();
  } else if (button.icon === "jump" || button.icon === "duck") {
    const direction = button.icon === "jump" ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(-size, direction * size * 0.45);
    ctx.lineTo(0, -direction * size * 0.45);
    ctx.lineTo(size, direction * size * 0.45);
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.stroke();
  } else if (button.icon === "shoot") {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = ink;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.06);
    ctx.beginPath();
    ctx.moveTo(size * 0.35, -size * 0.35);
    ctx.lineTo(size * 0.95, -size * 0.95);
    ctx.strokeStyle = ink;
    ctx.stroke();
  } else if (button.icon === "dash") {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(2, r * 0.09);
    for (const offset of [-0.35, 0.35]) {
      ctx.beginPath();
      ctx.moveTo(-size * 0.55 + size * offset, -size * 0.5);
      ctx.lineTo(size * 0.25 + size * offset, 0);
      ctx.lineTo(-size * 0.55 + size * offset, size * 0.5);
      ctx.stroke();
    }
  } else if (button.icon === "pause") {
    ctx.fillStyle = ink;
    ctx.fillRect(-size * 0.42, -size * 0.62, size * 0.28, size * 1.24);
    ctx.fillRect(size * 0.14, -size * 0.62, size * 0.28, size * 1.24);
  }
  ctx.restore();
}
