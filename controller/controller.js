import {
  BUTTON_BITS,
  BUTTON_MASK,
  INPUT_HEARTBEAT_MS,
  resolveWireUrl,
} from "../shared/protocol.js";
import { DEFAULT_GAME_ID, getGame, isKnownGame } from "../shared/games.js";
import { createPeerLink } from "../shared/p2p.js";

const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const TOKEN_KEY_PREFIX = "lodalite:token:";
const PEER_REMOTE_ID = "display";
const RECONNECT_BASE_MS = 250;
const RECONNECT_MAX_MS = 3000;
const PING_INTERVAL_MS = 1000;
const MAX_RTT_SAMPLES = 12;
const PAIR_FLASH_MS = 850;
const RESUME_FLASH_MS = 550;
const WS_CONNECTING = 0;
const WS_OPEN = 1;
const WS_CLOSING = 2;
const WS_CLOSED = 3;

const $ = (id) => document.getElementById(id);

const els = {
  // Screens and overlays
  codeScreen: $("code-screen"),
  codeForm: $("code-form"),
  codeInput: $("code-input"),
  codeError: $("code-error"),
  statusScreen: $("status-screen"),
  statusSpinner: $("status-spinner"),
  statusTitle: $("status-title"),
  statusMessage: $("status-message"),
  statusCode: $("status-code"),
  statusChangeCode: $("status-change-code"),
  confirmFlash: $("confirm-flash"),
  confirmTitle: $("confirm-title"),
  confirmSubtitle: $("confirm-subtitle"),
  gamepadScreen: $("gamepad-screen"),
  controllerHint: $("controller-hint"),
  linkStatus: $("controller-link-status"),
  reconnectNotice: $("reconnect-notice"),
  // Diagnostics
  diagToggle: $("diag-toggle"),
  diagPanel: $("diag-panel"),
  diagRtt: $("diag-rtt"),
  diagJitter: $("diag-jitter"),
  diagRate: $("diag-rate"),
  diagFps: $("diag-fps"),
  // Controls
  dpad: $("dpad"),
  homeBtn: $("home-btn"),
};

const controlEls = Array.from(document.querySelectorAll("#gamepad-screen [data-button]"));
const actionControlEls = Array.from(
  document.querySelectorAll("#gamepad-screen .action-btn, #gamepad-screen .pill-btn"),
);

// Capture the static markup labels before any game profile overrides them.
const baseControlLabels = new Map();
for (const el of controlEls) {
  const name = el.dataset.button;
  if (!name) continue;
  baseControlLabels.set(name, {
    ariaLabel: el.getAttribute("aria-label") || name,
    hint: el.querySelector(".action-hint")?.textContent || "",
  });
}

// ---------------------------------------------------------------------------
// Mutable state
// ---------------------------------------------------------------------------

let currentCode = null;
let ws = null;
let socketGen = 0;
let paired = false;
let usingToken = false;
let explicitSeat = null; // 1 | 2 when seat is present in the invite URL
let currentSeat = 1; // 1 default, 2 for Pulse Court player-2 invite links
let roomState = null;
let p2pLink = null;
let p2pPendingSignals = [];
let p2pAttemptedGen = -1;
let linkStatusText = "";
let fatal = false;
let hadConnection = false;
let offlineReason = null;
let reconnectTimer = null;
let reconnectAttempt = 0;
let currentScreen = "code";
let lastPairedResumed = false;
let flashTimer = null;
let flashToken = 0;
let reconnectNoticeVisible = false;
let diagOpen = false;
let errorText = "";

// Active game profile (defaults to Game Pending until applied at boot).
let currentGameId = DEFAULT_GAME_ID;
let currentGame = getGame(DEFAULT_GAME_ID);
let activeProfile = currentGame.controller;
let allowedButtons = new Set(activeProfile.buttons);
let profileApplied = false;

// Input / protocol state
let seq = 0;
let heartbeatTimer = null;
let pingTimer = null;
let pingId = 0;
const pendingPings = new Map();
let rttMs = null;
let rttSamples = [];
let displayFps = null;
let inputSendTimes = [];

// Active pointer/press bookkeeping
const presses = new Map(); // key -> button name
const dpadPointers = new Map(); // pointerId -> direction name | null
const capturedPointers = new Map(); // pointerId -> element
const homePointers = new Set(); // pointerId currently pressing Home
let suppressNextHomeClick = false;
let suppressNextHomeClickTimer = null;
let homeSendCount = 0;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function normalizeCode(raw) {
  return String(raw ?? "").trim().toUpperCase();
}

function validateCode(code) {
  if (!code) return "Enter the 6-character code shown on the display.";
  if (code.length !== 6) return "The pairing code must be 6 characters.";
  if (!CODE_PATTERN.test(code)) {
    return "That code has characters not used in pairing codes. Check the display and try again.";
  }
  return "";
}

function tokenKey(code, seat = currentSeat) {
  if (!code) return null;
  return seat === 2 ? `${TOKEN_KEY_PREFIX}${code}:2` : `${TOKEN_KEY_PREFIX}${code}`;
}

function readToken(code, seat = currentSeat) {
  const key = tokenKey(code, seat);
  if (!key) return "";
  try {
    return sessionStorage.getItem(key) || "";
  } catch {
    return "";
  }
}

function writeToken(code, token, seat = currentSeat) {
  const key = tokenKey(code, seat);
  if (!key || !token) return;
  try {
    sessionStorage.setItem(key, token);
  } catch {
    // Storage can be unavailable in private/locked-down contexts.
  }
}

function removeToken(code, seat = currentSeat) {
  const key = tokenKey(code, seat);
  if (!key) return;
  try {
    sessionStorage.removeItem(key);
  } catch {
    // Ignore storage failures.
  }
}

function parseSeatFromLocation() {
  try {
    const raw = new URLSearchParams(window.location.search).get("seat");
    if (raw === "2") return 2;
    if (raw === "1") return 1;
  } catch {
    // Ignore malformed locations.
  }
  return null;
}

function setUrlCode(code) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("code", code);
    window.history.replaceState(null, "", url);
  } catch {
    // Ignore history failures; the connection still works.
  }
}

function clearCodeFromUrl() {
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.has("code")) {
      url.searchParams.delete("code");
      window.history.replaceState(null, "", url);
    }
  } catch {
    // Ignore history failures.
  }
}

function computeMask() {
  let mask = 0;
  for (const name of presses.values()) {
    if (!allowedButtons.has(name)) continue;
    mask |= BUTTON_BITS[name] || 0;
  }
  return mask & BUTTON_MASK;
}

function canSend() {
  return Boolean(paired && ws && ws.readyState === WS_OPEN);
}

function canAcceptInput() {
  return canSend();
}

function resolveGameId(rawGameId) {
  const candidate = typeof rawGameId === "string" ? rawGameId.trim() : "";
  return isKnownGame(candidate) ? candidate : DEFAULT_GAME_ID;
}

function readGameFromLocation() {
  try {
    return resolveGameId(new URLSearchParams(window.location.search).get("game"));
  } catch {
    return DEFAULT_GAME_ID;
  }
}

function updateProfileDom() {
  const labels = (activeProfile && activeProfile.labels) || {};
  for (const el of controlEls) {
    const name = el.dataset.button;
    if (!name) continue;
    const allowed = allowedButtons.has(name);
    el.hidden = !allowed;

    const base = baseControlLabels.get(name) || { ariaLabel: name, hint: "" };
    const hasLabel = Object.prototype.hasOwnProperty.call(labels, name);
    const label = hasLabel ? String(labels[name]) : "";
    const hintEl = el.querySelector(".action-hint");
    if (hintEl) hintEl.textContent = hasLabel ? label : base.hint;
    el.setAttribute(
      "aria-label",
      hasLabel ? `${base.ariaLabel} — ${label}` : base.ariaLabel,
    );

    if (!allowed) {
      el.classList.remove("is-pressed");
      el.setAttribute("aria-pressed", "false");
    }
  }

  if (els.controllerHint) {
    const hint = activeProfile && typeof activeProfile.hint === "string" ? activeProfile.hint : "";
    els.controllerHint.textContent = hint;
    els.controllerHint.hidden = !hint;
  }
  if (els.gamepadScreen) els.gamepadScreen.dataset.game = currentGameId;
  if (document.body) document.body.dataset.game = currentGameId;
}

function applyGameProfile(rawGameId, { clearInputs = true } = {}) {
  const gameId = resolveGameId(rawGameId);
  const nextGame = getGame(gameId);
  const nextProfile = nextGame.controller;
  const changed = !profileApplied || gameId !== currentGameId || nextProfile !== activeProfile;

  if (changed && clearInputs) {
    // Drop presses/captures from the previous layout before switching profiles.
    clearAllInputs({ sendNeutral: false });
  }

  currentGameId = gameId;
  currentGame = nextGame;
  activeProfile = nextProfile;
  allowedButtons = new Set(nextProfile.buttons);
  profileApplied = true;

  for (const [key, name] of Array.from(presses.entries())) {
    if (!allowedButtons.has(name)) presses.delete(key);
  }
  for (const [pointerId, direction] of Array.from(dpadPointers.entries())) {
    if (direction && !allowedButtons.has(direction)) dpadPointers.set(pointerId, null);
  }

  updateProfileDom();
  syncPressedVisuals();

  if (changed && clearInputs && canSend()) {
    // Reflect the cleared/neutral state over the wire after a profile switch.
    sendInput();
  }
  return changed;
}

// ---------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------

function pruneInputTimes(now = performance.now()) {
  while (inputSendTimes.length > 0 && inputSendTimes[0] < now - 1000) {
    inputSendTimes.shift();
  }
}

function computeInputRate() {
  const now = performance.now();
  let count = 0;
  for (const sentAt of inputSendTimes) {
    if (sentAt >= now - 1000) count += 1;
  }
  return count;
}

function computeJitter() {
  if (rttSamples.length < 2) return null;
  let total = 0;
  for (let i = 1; i < rttSamples.length; i += 1) {
    total += Math.abs(rttSamples[i] - rttSamples[i - 1]);
  }
  return total / (rttSamples.length - 1);
}

function renderDiagnostics() {
  if (!els.diagRtt) return;
  els.diagRtt.textContent = rttMs == null ? "—" : `${Math.max(0, Math.round(rttMs))} ms`;
  if (els.diagJitter) {
    const jitter = computeJitter();
    els.diagJitter.textContent =
      jitter == null ? "—" : `${Math.max(0, Math.round(jitter))} ms`;
  }
  els.diagRate.textContent = `${computeInputRate().toFixed(1)} /s`;
  if (displayFps == null) {
    els.diagFps.textContent = "—";
  } else {
    const text = Number.isInteger(displayFps) ? String(displayFps) : displayFps.toFixed(1);
    els.diagFps.textContent = `${text} fps`;
  }
}

function resetDiagnostics() {
  pendingPings.clear();
  rttMs = null;
  rttSamples = [];
  displayFps = null;
  inputSendTimes = [];
  renderDiagnostics();
}

function setDiagOpen(open) {
  diagOpen = Boolean(open);
  if (els.diagPanel) els.diagPanel.hidden = !diagOpen;
  if (els.diagToggle) els.diagToggle.setAttribute("aria-expanded", String(diagOpen));
  if (diagOpen) renderDiagnostics();
}

// ---------------------------------------------------------------------------
// Screens
// ---------------------------------------------------------------------------

function hideScreens() {
  els.codeScreen.hidden = true;
  els.statusScreen.hidden = true;
  els.gamepadScreen.hidden = true;
}

function showScreen(name) {
  currentScreen = name;
  if (name !== "gamepad") setDiagOpen(false);
  els.codeScreen.hidden = name !== "code";
  els.statusScreen.hidden = name !== "status";
  els.gamepadScreen.hidden = name !== "gamepad";
}

function showCodeError(message) {
  errorText = message || "";
  if (message) {
    els.codeError.textContent = message;
    els.codeError.hidden = false;
    els.codeInput.setAttribute("aria-invalid", "true");
  } else {
    hideCodeError();
  }
}

function hideCodeError() {
  errorText = "";
  els.codeError.textContent = "";
  els.codeError.hidden = true;
  els.codeInput.setAttribute("aria-invalid", "false");
}

function showCodeScreen({ error = "", codeValue = "", focus = false } = {}) {
  hideConfirmFlash();
  showScreen("code");
  els.codeInput.value = String(codeValue || "").slice(0, 6);
  if (error) showCodeError(error);
  else hideCodeError();
  if (focus) {
    try {
      els.codeInput.focus();
    } catch {
      // Ignore focus failures.
    }
  }
}

function showStatusScreen({ title, message, showChangeCode = false }) {
  hideConfirmFlash();
  showScreen("status");
  els.statusTitle.textContent = title;
  els.statusMessage.textContent = message;
  els.statusCode.textContent = currentCode ? `Code ${currentCode}` : "";
  els.statusCode.hidden = !currentCode;
  els.statusChangeCode.hidden = !showChangeCode;
  els.statusSpinner.hidden = false;
}

function showReconnectNotice() {
  reconnectNoticeVisible = true;
  els.reconnectNotice.hidden = false;
  els.gamepadScreen.classList.add("has-reconnect-notice");
}

function hideReconnectNotice() {
  reconnectNoticeVisible = false;
  els.reconnectNotice.hidden = true;
  els.gamepadScreen.classList.remove("has-reconnect-notice");
}

function hideConfirmFlash() {
  flashToken += 1;
  if (flashTimer) {
    clearTimeout(flashTimer);
    flashTimer = null;
  }
  els.confirmFlash.hidden = true;
}

function showConnectedFlash(resumed) {
  hideReconnectNotice();
  hideScreens();
  currentScreen = "connected";
  setDiagOpen(false);
  els.confirmTitle.textContent = resumed ? "Reconnected" : "Connected";
  els.confirmSubtitle.textContent = resumed ? "Reconnected — press Start to resume" : "Controller ready";
  els.confirmFlash.hidden = false;

  const token = ++flashToken;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashTimer = null;
    if (token !== flashToken) return;
    els.confirmFlash.hidden = true;
    if (!paired || !ws || ws.readyState !== WS_OPEN) return;
    showScreen("gamepad");
    if (resumed) showReconnectNotice();
    else hideReconnectNotice();
    syncPressedVisuals();
    renderDiagnostics();
  }, resumed ? RESUME_FLASH_MS : PAIR_FLASH_MS);
}

// ---------------------------------------------------------------------------
// Input handling
// ---------------------------------------------------------------------------

function syncPressedVisuals() {
  const mask = computeMask();
  for (const el of controlEls) {
    const bit = BUTTON_BITS[el.dataset.button] || 0;
    const pressed = bit !== 0 && (mask & bit) !== 0;
    el.classList.toggle("is-pressed", pressed);
    el.setAttribute("aria-pressed", pressed ? "true" : "false");
  }
}

function recordInputSend() {
  const now = performance.now();
  inputSendTimes.push(now);
  pruneInputTimes(now);
  if (inputSendTimes.length > 120) {
    inputSendTimes.splice(0, inputSendTimes.length - 120);
  }
}

function sendInput() {
  if (!canSend()) return false;
  const frame = { type: "input", seq: seq + 1, buttons: computeMask() };
  seq = frame.seq;

  // Prefer direct P2P DataChannel input whenever it is open; the Worker
  // WebSocket stays connected for signaling/profile frames and fallback input.
  const link = p2pLink;
  if (link && link.isOpen()) {
    let sent = false;
    try {
      sent = link.send(frame, { queue: false });
    } catch {
      sent = false;
    }
    if (sent) {
      recordInputSend();
      return true;
    }
    if (link.isOpen()) return false; // congested P2P channel: drop, next heartbeat resends
    // Link closed between checks: fall through to the Worker relay below.
  }

  try {
    ws.send(JSON.stringify(frame));
  } catch {
    return false;
  }
  recordInputSend();
  return true;
}

function handleMaskChange(previousMask) {
  const mask = computeMask();
  syncPressedVisuals();
  if (mask === previousMask) return;

  if (
    reconnectNoticeVisible &&
    (mask & BUTTON_BITS.START) !== 0 &&
    (previousMask & BUTTON_BITS.START) === 0
  ) {
    hideReconnectNotice();
  }
  sendInput();
}

function updateDpadPointer(pointerId, direction) {
  if (!dpadPointers.has(pointerId)) return;
  const allowedDirection = direction && allowedButtons.has(direction) ? direction : null;
  const previous = dpadPointers.get(pointerId) ?? null;
  if (previous === allowedDirection) return;

  const previousMask = computeMask();
  dpadPointers.set(pointerId, allowedDirection);
  const key = `dpad:${pointerId}`;
  if (allowedDirection) presses.set(key, allowedDirection);
  else presses.delete(key);
  handleMaskChange(previousMask);
}

function directionFromPoint(clientX, clientY) {
  const rect = els.dpad.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const dx = clientX - (rect.left + rect.width / 2);
  const dy = clientY - (rect.top + rect.height / 2);
  const deadZone = Math.min(rect.width, rect.height) * 0.14;
  if (Math.hypot(dx, dy) < deadZone) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "RIGHT" : "LEFT";
  return dy > 0 ? "DOWN" : "UP";
}

function releasePointer(pointerId) {
  const previousMask = computeMask();
  const dpadKey = `dpad:${pointerId}`;
  const btnKey = `btn:${pointerId}`;
  let changed = false;
  if (presses.delete(dpadKey)) changed = true;
  if (presses.delete(btnKey)) changed = true;
  dpadPointers.delete(pointerId);

  const captureEl = capturedPointers.get(pointerId);
  capturedPointers.delete(pointerId);
  if (captureEl) {
    try {
      if (captureEl.hasPointerCapture && captureEl.hasPointerCapture(pointerId)) {
        captureEl.releasePointerCapture(pointerId);
      }
    } catch {
      // Pointer may already be gone.
    }
  }

  if (changed) handleMaskChange(previousMask);
}

function clearAllInputs({ sendNeutral = true } = {}) {
  const previousMask = computeMask();
  const hadState =
    presses.size > 0 || dpadPointers.size > 0 || capturedPointers.size > 0;

  clearHomePresses();
  presses.clear();
  dpadPointers.clear();

  const captures = Array.from(capturedPointers.entries());
  capturedPointers.clear();
  for (const [pointerId, el] of captures) {
    try {
      if (el.hasPointerCapture && el.hasPointerCapture(pointerId)) {
        el.releasePointerCapture(pointerId);
      }
    } catch {
      // Pointer may already be gone.
    }
  }

  syncPressedVisuals();
  if (hadState && previousMask !== 0 && sendNeutral && canSend()) {
    sendInput();
  }
  return hadState;
}

// ---------------------------------------------------------------------------
// Universal Home control (not part of the 10-bit input mask)
// ---------------------------------------------------------------------------

function syncHomeVisual() {
  const btn = els.homeBtn;
  if (!btn) return;
  const pressed = homePointers.size > 0;
  btn.classList.toggle("is-pressed", pressed);
  btn.setAttribute("aria-pressed", pressed ? "true" : "false");
}

function releaseHomePointer(pointerId) {
  if (!els.homeBtn || !homePointers.delete(pointerId)) return;
  try {
    if (els.homeBtn.hasPointerCapture?.(pointerId)) {
      els.homeBtn.releasePointerCapture(pointerId);
    }
  } catch {
    // Pointer may already be gone.
  }
  syncHomeVisual();
}

function clearHomePresses() {
  const btn = els.homeBtn;
  if (!btn) return;
  const pointers = Array.from(homePointers);
  homePointers.clear();
  syncHomeVisual();
  for (const pointerId of pointers) {
    try {
      if (btn.hasPointerCapture?.(pointerId)) btn.releasePointerCapture(pointerId);
    } catch {
      // Pointer may already be gone.
    }
  }
}

function sendHome() {
  if (!canSend()) return false;
  try {
    ws.send(JSON.stringify({ type: "home" }));
  } catch {
    return false;
  }
  homeSendCount += 1;
  return true;
}

function onHomePointerDown(event) {
  const btn = els.homeBtn;
  if (!btn) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (homePointers.has(event.pointerId)) releaseHomePointer(event.pointerId);
  if (event.cancelable) event.preventDefault();
  try {
    btn.setPointerCapture(event.pointerId);
  } catch {
    // Window pointerup/cancel fallback still releases the visual state.
  }
  homePointers.add(event.pointerId);
  syncHomeVisual();
}

function onHomePointerEnd(event) {
  const btn = els.homeBtn;
  if (!btn || !homePointers.has(event.pointerId)) return;
  if (event.type === "lostpointercapture") {
    if (btn.hasPointerCapture?.(event.pointerId)) return;
  }
  const activate = event.type === "pointerup";
  homePointers.delete(event.pointerId);
  try {
    if (btn.hasPointerCapture?.(event.pointerId)) {
      btn.releasePointerCapture(event.pointerId);
    }
  } catch {
    // Pointer may already be gone.
  }
  syncHomeVisual();
  if (activate) {
    suppressNextHomeClick = true;
    if (suppressNextHomeClickTimer) clearTimeout(suppressNextHomeClickTimer);
    // The browser's synthesized click (if any) follows the pointer sequence
    // in the same task; clear the guard shortly after so keyboard activation
    // and programmatic clicks stay responsive.
    suppressNextHomeClickTimer = setTimeout(() => {
      suppressNextHomeClick = false;
      suppressNextHomeClickTimer = null;
    }, 0);
    sendHome();
  }
}

function onGlobalHomePointerEnd(event) {
  if (homePointers.has(event.pointerId)) releaseHomePointer(event.pointerId);
}

function onHomeClick(event) {
  if (event) event.preventDefault();
  if (suppressNextHomeClick) {
    suppressNextHomeClick = false;
    if (suppressNextHomeClickTimer) {
      clearTimeout(suppressNextHomeClickTimer);
      suppressNextHomeClickTimer = null;
    }
    return;
  }
  // Mouse/touch clicks have already been handled on pointerup.
  if (event && event.detail > 0) return;
  sendHome();
}

function onDpadPointerDown(event) {
  if (!canAcceptInput()) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  event.preventDefault();

  const pointerId = event.pointerId;
  if (capturedPointers.has(pointerId)) releasePointer(pointerId);

  try {
    els.dpad.setPointerCapture(pointerId);
  } catch {
    // Pointer capture is an enhancement; the window fallback still releases.
  }
  capturedPointers.set(pointerId, els.dpad);
  dpadPointers.set(pointerId, null);

  let direction = directionFromPoint(event.clientX, event.clientY);
  if (!direction && event.clientX === 0 && event.clientY === 0) {
    const face = event.target instanceof Element ? event.target.closest("[data-button]") : null;
    const fallback = face?.dataset?.button;
    if (fallback === "UP" || fallback === "DOWN" || fallback === "LEFT" || fallback === "RIGHT") {
      direction = fallback;
    }
  }
  updateDpadPointer(pointerId, direction);
}

function onDpadPointerEnd(event) {
  if (event.type === "lostpointercapture") {
    if (
      els.dpad.hasPointerCapture?.(event.pointerId) ||
      capturedPointers.get(event.pointerId) !== els.dpad
    ) {
      return;
    }
  }
  if (!dpadPointers.has(event.pointerId) && !capturedPointers.has(event.pointerId)) return;
  releasePointer(event.pointerId);
}

function onDpadPointerMove(event) {
  if (!dpadPointers.has(event.pointerId)) return;
  if (event.cancelable) event.preventDefault();
  updateDpadPointer(event.pointerId, directionFromPoint(event.clientX, event.clientY));
}

function onControlPointerDown(event) {
  const el = event.currentTarget;
  if (!(el instanceof HTMLElement)) return;
  if (!canAcceptInput()) return;
  if (event.pointerType === "mouse" && event.button !== 0) return;
  const name = el.dataset.button;
  if (!name || !(name in BUTTON_BITS)) return;
  if (!allowedButtons.has(name)) return;

  event.preventDefault();
  const pointerId = event.pointerId;
  if (capturedPointers.has(pointerId)) releasePointer(pointerId);

  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Window pointerup/pointercancel fallback still releases the press.
  }
  capturedPointers.set(pointerId, el);

  const previousMask = computeMask();
  presses.set(`btn:${pointerId}`, name);
  handleMaskChange(previousMask);
}

function onControlPointerEnd(event) {
  if (event.type === "lostpointercapture") {
    const el = event.currentTarget;
    if (
      (el instanceof HTMLElement && el.hasPointerCapture?.(event.pointerId)) ||
      capturedPointers.get(event.pointerId) !== el
    ) {
      return;
    }
  }
  releasePointer(event.pointerId);
}

function onGlobalPointerEnd(event) {
  if (
    dpadPointers.has(event.pointerId) ||
    capturedPointers.has(event.pointerId) ||
    presses.has(`btn:${event.pointerId}`)
  ) {
    releasePointer(event.pointerId);
  }
}

// ---------------------------------------------------------------------------
// Room status / P2P input link
// ---------------------------------------------------------------------------

function p2pIsOpen() {
  return Boolean(p2pLink && p2pLink.isOpen());
}

function updateLinkStatus() {
  const el = els.linkStatus;
  const show = Boolean(paired && currentCode);
  if (!show) {
    linkStatusText = "";
    if (el) {
      el.hidden = true;
      el.textContent = "";
      el.removeAttribute("data-transport");
      el.removeAttribute("data-seat");
      el.removeAttribute("aria-label");
    }
    return;
  }
  const seat = currentSeat === 2 ? 2 : 1;
  const p2p = p2pIsOpen();
  const text = `Seat ${seat} · ${p2p ? "P2P" : "Relay"}`;
  linkStatusText = text;
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
  el.dataset.seat = String(seat);
  el.dataset.transport = p2p ? "p2p" : "worker";
  el.setAttribute(
    "aria-label",
    `Player ${seat} controller — ${p2p ? "peer-to-peer input" : "Worker relay fallback"}`,
  );
}

function destroyPeerLink(reason = "closed") {
  const link = p2pLink;
  p2pLink = null;
  p2pPendingSignals = [];
  if (link) {
    try {
      link.close(reason);
    } catch {
      // Ignore close errors on a stale link.
    }
  }
  updateLinkStatus();
}

function sendWorkerSignal(to, data, forGen) {
  if (forGen !== socketGen) throw new Error("stale signaling socket");
  if (!ws || ws.readyState !== WS_OPEN) throw new Error("worker signaling unavailable");
  ws.send(JSON.stringify({ type: "signal", to, data }));
}

function ensurePeerLink() {
  if (!paired || !roomState) return;
  if (p2pLink) return;
  if (roomState.role !== "controller") return;
  if (roomState.id !== "p1" && roomState.id !== "p2") return;
  if (!roomState.participants.some((participant) => participant.id === PEER_REMOTE_ID)) return;
  const forGen = socketGen;
  if (p2pAttemptedGen === forGen) return;
  if (!ws || ws.readyState !== WS_OPEN) return;
  p2pAttemptedGen = forGen;

  if (typeof globalThis.RTCPeerConnection !== "function") {
    updateLinkStatus();
    return;
  }

  let link = null;
  link = createPeerLink({
    selfId: roomState.id,
    remoteId: PEER_REMOTE_ID,
    initiator: true,
    signaling: (to, data) => sendWorkerSignal(to, data, forGen),
    onMessage: () => {
      // Display game/profile frames remain on the Worker WebSocket; ignore any
      // unsolicited P2P frames (including input-related messages).
    },
    onOpen: () => {
      if (!link || p2pLink !== link) return;
      updateLinkStatus();
      // Immediately reflect currently held buttons over the new DataChannel.
      if (canSend()) sendInput();
    },
    onClose: () => {
      if (!link || p2pLink !== link) return;
      p2pLink = null;
      p2pPendingSignals = [];
      updateLinkStatus();
      // Resume Worker relay input immediately rather than waiting a heartbeat.
      if (canSend()) sendInput();
    },
    onState: () => {
      if (!link || p2pLink !== link) return;
      updateLinkStatus();
    },
  });

  if (!link || link.getState() === "closed") {
    updateLinkStatus();
    return;
  }
  p2pLink = link;

  const pending = p2pPendingSignals;
  p2pPendingSignals = [];
  for (const signal of pending) {
    if (p2pLink !== link) break;
    try {
      Promise.resolve(link.handleSignal(signal.from, signal.data)).catch(() => {});
    } catch {
      // Ignore stale/malformed signals; link failure falls back to the Worker.
    }
  }
  updateLinkStatus();
}

function handleSignalMessage(msg) {
  if (!msg || msg.from !== PEER_REMOTE_ID) return;
  if (!msg.data || typeof msg.data !== "object" || Array.isArray(msg.data)) return;
  const link = p2pLink;
  if (!link) {
    if (paired && roomState) {
      if (p2pPendingSignals.length >= 32) p2pPendingSignals.shift();
      p2pPendingSignals.push({ from: msg.from, data: msg.data });
    }
    return;
  }
  try {
    Promise.resolve(link.handleSignal(msg.from, msg.data)).catch(() => {});
  } catch {
    // Ignore bad signaling frames; transport failure falls back to the Worker.
  }
}

function handleRoomMessage(msg) {
  if (!msg || typeof msg !== "object") return;
  const you = msg.you;
  if (!you || typeof you !== "object") return;
  if (typeof you.id !== "string" || typeof you.role !== "string") return;
  const participants = [];
  if (Array.isArray(msg.participants)) {
    for (const participant of msg.participants) {
      if (!participant || typeof participant !== "object") continue;
      if (typeof participant.id !== "string") continue;
      participants.push({
        id: participant.id,
        role: typeof participant.role === "string" ? participant.role : "",
        seat: participant.seat === 1 || participant.seat === 2 ? participant.seat : null,
      });
    }
  }
  const seat = you.seat === 1 || you.seat === 2 ? you.seat : null;
  roomState = {
    id: you.id,
    role: you.role,
    seat,
    participants,
    maxControllers: msg.maxControllers === 2 ? 2 : 1,
  };
  if (seat === 1 || seat === 2) currentSeat = seat;
  updateLinkStatus();
  ensurePeerLink();
}

// ---------------------------------------------------------------------------
// Connection / protocol
// ---------------------------------------------------------------------------

function stopLoops() {
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (pingTimer) {
    clearInterval(pingTimer);
    pingTimer = null;
  }
  pendingPings.clear();
}

function startLoops() {
  stopLoops();
  // Always begin a paired session with a full neutral state.
  sendInput();
  heartbeatTimer = setInterval(() => {
    sendInput();
  }, INPUT_HEARTBEAT_MS);

  sendPing();
  pingTimer = setInterval(sendPing, PING_INTERVAL_MS);
}

function sendPing() {
  if (!canSend()) return;
  const id = ++pingId;
  const t0 = performance.now();
  pendingPings.set(id, t0);
  if (pendingPings.size > 12) {
    const oldest = pendingPings.keys().next().value;
    pendingPings.delete(oldest);
  }
  try {
    ws.send(JSON.stringify({ type: "ping", id, t0 }));
  } catch {
    // Close handling will clean up a broken socket.
  }
}

function handlePong(msg) {
  if (!msg || typeof msg.id !== "number") return;
  const sentAt = pendingPings.get(msg.id);
  if (sentAt === undefined) return;
  pendingPings.delete(msg.id);
  rttMs = Math.max(0, performance.now() - sentAt);
  rttSamples.push(rttMs);
  if (rttSamples.length > MAX_RTT_SAMPLES) rttSamples.shift();
  renderDiagnostics();
}

function handleDisplayStatus(msg) {
  if (!msg) return;
  const fps = Number(msg.fps);
  if (!Number.isFinite(fps) || fps < 0) return;
  displayFps = fps;
  renderDiagnostics();
}

function handleGameMessage(msg) {
  if (!msg || typeof msg.game !== "string") return;
  const gameId = msg.game.trim();
  if (!gameId) return;
  applyGameProfile(gameId);
}

function handleMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }
  if (!msg || typeof msg !== "object") return;
  switch (msg.type) {
    case "paired":
      handlePaired(msg);
      break;
    case "pong":
      handlePong(msg);
      break;
    case "displayStatus":
      handleDisplayStatus(msg);
      break;
    case "game":
      handleGameMessage(msg);
      break;
    case "displayDisconnected":
      handleDisplayDisconnected();
      break;
    case "room":
      handleRoomMessage(msg);
      break;
    case "signal":
      handleSignalMessage(msg);
      break;
    default:
      break;
  }
}

function handlePaired(msg) {
  if (paired) return;
  if (typeof msg.reconnectToken === "string" && msg.reconnectToken.length > 0) {
    writeToken(currentCode, msg.reconnectToken);
  }
  const authoritativeGame =
    typeof msg.game === "string" && msg.game.length > 0 ? msg.game : currentGameId;
  applyGameProfile(authoritativeGame);
  paired = true;
  fatal = false;
  offlineReason = null;
  reconnectAttempt = 0;
  hadConnection = true;
  lastPairedResumed = Boolean(msg.resumed);
  clearReconnectTimer();

  // Neutral controls on every pairing/reconnect.
  clearAllInputs({ sendNeutral: false });
  resetDiagnostics();
  updateLinkStatus();
  startLoops();
  ensurePeerLink();
  showConnectedFlash(lastPairedResumed);
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect() {
  if (fatal || !currentCode) return;
  if (document.hidden) return;
  if (reconnectTimer) return;

  const delay = Math.min(
    RECONNECT_MAX_MS,
    RECONNECT_BASE_MS * 2 ** Math.min(reconnectAttempt, 10),
  );
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (fatal || !currentCode || document.hidden) return;
    connect();
  }, delay);
}

function showStatusForAttempt() {
  if (offlineReason === "display") {
    showStatusScreen({
      title: "Display offline",
      message: "The display is not connected. Waiting for it to come back…",
      showChangeCode: true,
    });
    return;
  }
  if (usingToken || hadConnection) {
    showStatusScreen({
      title: "Reconnecting",
      message: "Restoring your connection to the display…",
      showChangeCode: true,
    });
  } else {
    showStatusScreen({
      title: "Connecting",
      message: "Looking for the display. Keep this page open…",
      showChangeCode: false,
    });
  }
}

function showStatusForDisconnect(code, wasPaired) {
  if (code === 4003 || offlineReason === "display") {
    showStatusScreen({
      title: "Display offline",
      message: "The display isn't connected right now. Waiting for it to come back…",
      showChangeCode: true,
    });
  } else if (wasPaired || hadConnection || usingToken) {
    showStatusScreen({
      title: "Reconnecting",
      message: "Connection lost. Reconnecting automatically…",
      showChangeCode: true,
    });
  } else {
    showStatusScreen({
      title: "Connecting",
      message: "Couldn't reach the display yet. Retrying…",
      showChangeCode: true,
    });
  }
}

function cleanupForDisconnect() {
  stopLoops();
  hideConfirmFlash();
  clearAllInputs({ sendNeutral: false });
  destroyPeerLink("disconnect");
  roomState = null;
  p2pAttemptedGen = -1;
  p2pPendingSignals = [];
  paired = false;
  ws = null;
  resetDiagnostics();
  hideReconnectNotice();
  updateLinkStatus();
  setDiagOpen(false);
  els.gamepadScreen.hidden = true;
  if (currentScreen === "gamepad" || currentScreen === "connected") {
    currentScreen = "status";
  }
}

function connect() {
  if (!currentCode || fatal) return;
  if (ws && (ws.readyState === WS_CONNECTING || ws.readyState === WS_OPEN)) return;
  clearReconnectTimer();

  socketGen += 1;
  const gen = socketGen;
  const oldSocket = ws;
  ws = null;
  if (oldSocket) {
    try {
      oldSocket.close(1000, "reconnecting");
    } catch {
      // Already closed.
    }
  }

  const token = readToken(currentCode);
  usingToken = Boolean(token);
  let base = "";
  try {
    base = String(resolveWireUrl()).replace(/\/+$/, "");
  } catch {
    base = "";
  }
  let url = `${base}/ws/controller?code=${encodeURIComponent(currentCode)}`;
  if (currentSeat === 2) url += "&seat=2";
  else if (explicitSeat === 1) url += "&seat=1";
  if (token) url += `&token=${encodeURIComponent(token)}`;

  showStatusForAttempt();

  let socket;
  try {
    socket = new WebSocket(url);
  } catch {
    showStatusScreen({
      title: "Connecting",
      message: "Couldn't reach the relay. Retrying…",
      showChangeCode: true,
    });
    scheduleReconnect();
    return;
  }
  ws = socket;

  socket.addEventListener("open", () => {
    if (gen !== socketGen) return;
  });
  socket.addEventListener("message", (event) => {
    if (gen !== socketGen) return;
    handleMessage(event.data);
  });
  socket.addEventListener("error", () => {
    if (gen !== socketGen) return;
    // The browser follows an error with a close event; nudge it along if needed.
    if (socket.readyState === WS_CONNECTING || socket.readyState === WS_OPEN) {
      try {
        socket.close();
      } catch {
        // Close will still arrive from the browser.
      }
    }
  });
  socket.addEventListener("close", (event) => {
    if (gen !== socketGen) return;
    handleSocketClose(event.code, event.reason || "");
  });
}

function handleSocketClose(code) {
  const usedToken = usingToken;
  const wasPaired = paired;
  cleanupForDisconnect();
  ws = null;

  if (code === 4001 || code === 4002 || code === 4004) {
    fatal = true;
    clearReconnectTimer();
    const oldCode = currentCode;
    removeToken(oldCode);
    let message;
    if (code === 4001) {
      message = "That pairing code has expired. Enter a new code from the display.";
    } else if (code === 4002) {
      message = usedToken
        ? "Your saved connection is no longer valid. Enter a new code from the display."
        : "That pairing code has already been used. Enter a new code from the display.";
    } else {
      message = "That session could not be found. Enter a new code from the display.";
    }
    leaveConnectionAndShowCode({ error: message });
    return;
  }

  if (code === 4006) {
    fatal = true;
    clearReconnectTimer();
    leaveConnectionAndShowCode({
      error: "This room is full (14 participants max). Wait for someone to leave, then try again.",
    });
    return;
  }

  if (code === 4008) {
    fatal = true;
    clearReconnectTimer();
    leaveConnectionAndShowCode({
      error:
        currentSeat === 2
          ? "Player 2 isn't available for this session. The game may be single-player or seat 2 is already paired."
          : "That controller seat isn't available for this session.",
    });
    return;
  }

  if (code === 4005) {
    leaveConnectionAndShowCode({
      error: "The connection hit a protocol error. Try again or enter a new code from the display.",
    });
    return;
  }

  if (code === 4003) offlineReason = "display";
  else offlineReason = null;
  showStatusForDisconnect(code, wasPaired);
  scheduleReconnect();
}

function handleDisplayDisconnected() {
  if (!ws && !paired) return;
  const oldSocket = ws;
  offlineReason = "display";
  cleanupForDisconnect();
  socketGen += 1;
  ws = null;
  if (oldSocket) {
    try {
      oldSocket.close(1000, "display disconnected");
    } catch {
      // Already closed.
    }
  }
  if (!currentCode || fatal) {
    showCodeScreen({ error: "The session ended. Enter a new code from the display." });
    return;
  }
  showStatusScreen({
    title: "Display offline",
    message: "The display disconnected. Waiting for it to come back…",
    showChangeCode: true,
  });
  scheduleReconnect();
}

function chooseCode(code) {
  fatal = false;
  errorText = "";
  currentCode = code;
  currentSeat = explicitSeat ?? 1;
  reconnectAttempt = 0;
  offlineReason = null;
  hadConnection = false;
  usingToken = false;
  lastPairedResumed = false;

  clearReconnectTimer();
  socketGen += 1;
  stopLoops();
  destroyPeerLink("new-code");
  roomState = null;
  p2pAttemptedGen = -1;
  p2pPendingSignals = [];
  paired = false;
  updateLinkStatus();
  const oldSocket = ws;
  ws = null;
  if (oldSocket) {
    try {
      oldSocket.close(1000, "new code");
    } catch {
      // Already closed.
    }
  }
  connect();
}

function leaveConnectionAndShowCode({ error = "", focus = false } = {}) {
  clearReconnectTimer();
  fatal = false;
  socketGen += 1;
  const oldSocket = ws;
  ws = null;
  if (oldSocket) {
    try {
      oldSocket.close(1000, "leaving controller session");
    } catch {
      // Already closed.
    }
  }
  cleanupForDisconnect();
  hideConfirmFlash();
  currentCode = null;
  offlineReason = null;
  hadConnection = false;
  reconnectAttempt = 0;
  usingToken = false;
  lastPairedResumed = false;
  clearCodeFromUrl();
  showCodeScreen({ error, codeValue: "", focus });
}

// ---------------------------------------------------------------------------
// Focus / visibility cleanup
// ---------------------------------------------------------------------------

function handleBecameVisible() {
  if (!currentCode || fatal) return;
  if (!paired) {
    if (!ws || ws.readyState === WS_CLOSED || ws.readyState === WS_CLOSING) {
      clearReconnectTimer();
      connect();
    }
  } else if (canSend()) {
    sendInput();
    sendPing();
  }
}

function handleVisibilityChange() {
  if (document.hidden) {
    clearAllInputs({ sendNeutral: true });
    clearReconnectTimer();
    return;
  }
  handleBecameVisible();
}

// ---------------------------------------------------------------------------
// Event wiring
// ---------------------------------------------------------------------------

function setupInput() {
  els.dpad.addEventListener("pointerdown", onDpadPointerDown);
  els.dpad.addEventListener("pointermove", onDpadPointerMove);
  els.dpad.addEventListener("pointerup", onDpadPointerEnd);
  els.dpad.addEventListener("pointercancel", onDpadPointerEnd);
  els.dpad.addEventListener("lostpointercapture", onDpadPointerEnd);

  for (const el of actionControlEls) {
    el.addEventListener("pointerdown", onControlPointerDown);
    el.addEventListener("pointerup", onControlPointerEnd);
    el.addEventListener("pointercancel", onControlPointerEnd);
    el.addEventListener("lostpointercapture", onControlPointerEnd);
    el.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  if (els.homeBtn) {
    els.homeBtn.addEventListener("pointerdown", onHomePointerDown);
    els.homeBtn.addEventListener("pointerup", onHomePointerEnd);
    els.homeBtn.addEventListener("pointercancel", onHomePointerEnd);
    els.homeBtn.addEventListener("lostpointercapture", onHomePointerEnd);
    els.homeBtn.addEventListener("click", onHomeClick);
    els.homeBtn.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  window.addEventListener("pointermove", onDpadPointerMove);
  window.addEventListener("pointerup", onGlobalHomePointerEnd);
  window.addEventListener("pointercancel", onGlobalHomePointerEnd);
  window.addEventListener("pointerup", onGlobalPointerEnd);
  window.addEventListener("pointercancel", onGlobalPointerEnd);
  window.addEventListener("blur", () => {
    clearAllInputs({ sendNeutral: true });
  });
  window.addEventListener("pagehide", () => {
    clearAllInputs({ sendNeutral: true });
    clearReconnectTimer();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && !document.hidden) handleBecameVisible();
  });
  document.addEventListener("visibilitychange", handleVisibilityChange);

  const portraitQuery = window.matchMedia("(orientation: portrait)");
  const onOrientationHazard = () => {
    if (portraitQuery.matches) clearAllInputs({ sendNeutral: true });
  };
  if (typeof portraitQuery.addEventListener === "function") {
    portraitQuery.addEventListener("change", onOrientationHazard);
  }
  window.addEventListener("resize", onOrientationHazard);

  // Prevent scrolling, zoom gestures, selection and context menus.
  document.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("dblclick", (event) => event.preventDefault());
  document.addEventListener("dragstart", (event) => event.preventDefault());
  document.addEventListener(
    "selectstart",
    (event) => {
      if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    "touchmove",
    (event) => {
      if (event.cancelable) event.preventDefault();
    },
    { passive: false },
  );
  document.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey) event.preventDefault();
    },
    { passive: false },
  );
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
    document.addEventListener(type, (event) => event.preventDefault());
  }
  window.addEventListener("orientationchange", () => {
    if (window.matchMedia("(orientation: portrait)").matches) {
      clearAllInputs({ sendNeutral: true });
    }
  });
}

function setupDiagnostics() {
  els.diagToggle.addEventListener("click", (event) => {
    event.preventDefault();
    setDiagOpen(!diagOpen);
  });

  setInterval(() => {
    if (!els.gamepadScreen.hidden) {
      pruneInputTimes();
      renderDiagnostics();
    }
  }, 250);
}

function setupCodeForm() {
  els.codeInput.addEventListener("input", () => {
    const cleaned = els.codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    if (els.codeInput.value !== cleaned) els.codeInput.value = cleaned;
    if (!els.codeError.hidden) hideCodeError();
  });

  els.codeForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const code = normalizeCode(els.codeInput.value);
    els.codeInput.value = code.slice(0, 6);
    const error = validateCode(code);
    if (error) {
      showCodeError(error);
      try {
        els.codeInput.focus();
      } catch {
        // Ignore focus failures.
      }
      return;
    }
    hideCodeError();
    setUrlCode(code);
    chooseCode(code);
  });

  els.statusChangeCode.addEventListener("click", () => {
    leaveConnectionAndShowCode({ error: "", focus: true });
  });
}

function initFromLocation() {
  explicitSeat = parseSeatFromLocation();
  currentSeat = explicitSeat ?? 1;
  let rawCode = null;
  try {
    rawCode = new URLSearchParams(window.location.search).get("code");
  } catch {
    rawCode = null;
  }

  if (rawCode === null || rawCode.trim() === "") {
    showCodeScreen({ error: "", codeValue: "" });
    return;
  }

  const code = normalizeCode(rawCode);
  const error = validateCode(code);
  if (error) {
    showCodeScreen({ error, codeValue: code.slice(0, 6) });
    return;
  }

  if (code !== rawCode) setUrlCode(code);
  chooseCode(code);
}

// ---------------------------------------------------------------------------
// Read-only diagnostics/test hook
// ---------------------------------------------------------------------------

function getTestState() {
  const mask = computeMask();
  const allButtons = controlEls.map((el) => el.dataset.button).filter(Boolean);
  return Object.freeze({
    code: currentCode,
    codeInput: els.codeInput.value,
    screen: currentScreen,
    paired,
    seat: currentSeat,
    requestedSeat: explicitSeat,
    roomRole: roomState ? roomState.role : null,
    roomId: roomState ? roomState.id : null,
    roomParticipants: roomState ? roomState.participants.map((p) => p.id) : [],
    p2pState: p2pLink ? p2pLink.getState() : "idle",
    p2pOpen: p2pIsOpen(),
    transport: paired ? (p2pIsOpen() ? "p2p" : "worker") : null,
    linkStatus: linkStatusText,
    connected: Boolean(paired && ws && ws.readyState === WS_OPEN),
    buttons: mask,
    pressed: Object.freeze(Array.from(new Set(presses.values()))),
    seq,
    resumed: lastPairedResumed,
    reconnectNotice: reconnectNoticeVisible,
    gamepadVisible: !els.gamepadScreen.hidden,
    diagnosticsOpen: diagOpen,
    rttMs,
    jitterMs: computeJitter(),
    inputRate: computeInputRate(),
    displayFps,
    hasHomeControl: Boolean(els.homeBtn),
    homePressed: homePointers.size > 0,
    homeSendCount,
    game: currentGameId,
    gameTitle: currentGame ? currentGame.title : currentGameId,
    gameHint: activeProfile ? activeProfile.hint : "",
    visibleButtons: Object.freeze(allButtons.filter((name) => allowedButtons.has(name))),
    hiddenButtons: Object.freeze(allButtons.filter((name) => !allowedButtons.has(name))),
    labels: Object.freeze({ ...(activeProfile && activeProfile.labels ? activeProfile.labels : {}) }),
    error: errorText,
    statusTitle: els.statusTitle.textContent,
    statusMessage: els.statusMessage.textContent,
    reconnectAttempt,
    tokenStored: Boolean(currentCode && readToken(currentCode)),
    tokenKey: tokenKey(currentCode),
  });
}

window.__CONTROLLER_TEST__ = Object.freeze({
  getState: getTestState,
  get state() {
    return getTestState();
  },
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

setupInput();
setupDiagnostics();
setupCodeForm();
applyGameProfile(readGameFromLocation());
resetDiagnostics();
initFromLocation();
