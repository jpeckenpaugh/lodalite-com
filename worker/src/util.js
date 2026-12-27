// Shared helpers for the Lodalite wire Worker and SessionRoom Durable Object.

export const PAIRING_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const PAIRING_CODE_LENGTH = 6;
export const DEFAULT_GAME_ID = "game-pending";

const GAME_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

export function isValidGameId(value) {
  return typeof value === "string" && GAME_ID_PATTERN.test(value);
}

export function normalizeGameId(value) {
  return isValidGameId(value) ? value : DEFAULT_GAME_ID;
}

export const CLOSE_CODE = Object.freeze({
  REPLACED: 4000,
  EXPIRED: 4001,
  USED_OR_INVALID_TOKEN: 4002,
  DISPLAY_NOT_CONNECTED: 4003,
  UNKNOWN_SESSION: 4004,
  INVALID_MESSAGE: 4005,
  ROOM_FULL: 4006,
  SPECTATORS_DISABLED: 4007,
  SEAT_UNAVAILABLE: 4008,
  INTERNAL_ERROR: 1011,
});

// Random, unbiased pairing code from the unambiguous 31-character alphabet.
export function generatePairingCode() {
  const alphabet = PAIRING_CODE_ALPHABET;
  const limit = 256 - (256 % alphabet.length);
  const bytes = new Uint8Array(PAIRING_CODE_LENGTH * 2);
  let code = "";
  while (code.length < PAIRING_CODE_LENGTH) {
    crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length && code.length < PAIRING_CODE_LENGTH; i++) {
      const byte = bytes[i];
      if (byte < limit) code += alphabet[byte % alphabet.length];
    }
  }
  return code;
}

export function normalizeCode(value) {
  if (typeof value !== "string") return "";
  return value.trim().toUpperCase();
}

export function isValidPairingCode(code) {
  return (
    typeof code === "string" &&
    code.length === PAIRING_CODE_LENGTH &&
    [...code].every((ch) => PAIRING_CODE_ALPHABET.includes(ch))
  );
}

// Opaque 256-bit token encoded as hex so it is safe in URLs and headers.
export function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}
