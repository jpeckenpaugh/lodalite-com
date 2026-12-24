// Shared protocol constants and endpoint resolution for Lodalite.com.
// Keep this dependency-free: it is loaded directly by the display and controller.

export const BUTTON_BITS = Object.freeze({
  UP: 1 << 0,
  DOWN: 1 << 1,
  LEFT: 1 << 2,
  RIGHT: 1 << 3,
  A: 1 << 4,
  B: 1 << 5,
  X: 1 << 6,
  Y: 1 << 7,
  START: 1 << 8,
  SELECT: 1 << 9,
});

export const BUTTON_MASK = 0x3ff;
export const PAIRING_TTL_MS = 5 * 60 * 1000;
export const INPUT_HEARTBEAT_MS = 100;
export const DISCONNECT_TIMEOUT_MS = 500;

function isLocalHost(hostname) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";
}

export function resolveWireUrl(location = window.location) {
  const override = new URLSearchParams(location.search).get("wire");
  if (override) return override;
  if (isLocalHost(location.hostname)) return "ws://localhost:8787";
  return "wss://wire.lodalite.com";
}

export function resolveControllerUrl(location = window.location) {
  const override = new URLSearchParams(location.search).get("controllerBase");
  if (override) return override;
  if (isLocalHost(location.hostname)) return `${location.origin}/controller/`;
  return "https://lodalite.com/controller/";
}

export function buttonMask(...names) {
  let mask = 0;
  for (const name of names) mask |= BUTTON_BITS[name] || 0;
  return mask;
}
