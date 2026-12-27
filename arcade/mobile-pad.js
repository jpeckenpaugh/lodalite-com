// Native on-screen gamepad for touch-first devices. The module only owns
// detection, layout, DOM rendering, and pointer bookkeeping; the console shell
// routes the resulting bitmask through the same input pipeline as a remote
// controller or the keyboard fallback.
import { BUTTON_BITS, BUTTON_MASK } from "../shared/protocol.js";

const DIRECTION_NAMES = Object.freeze(["UP", "DOWN", "LEFT", "RIGHT"]);
const SUPPORTED_ORDER = Object.freeze([
  "UP",
  "DOWN",
  "LEFT",
  "RIGHT",
  "A",
  "B",
  "X",
  "Y",
  "START",
]);
const DIRECTION_BITS = Object.freeze({
  UP: BUTTON_BITS.UP,
  DOWN: BUTTON_BITS.DOWN,
  LEFT: BUTTON_BITS.LEFT,
  RIGHT: BUTTON_BITS.RIGHT,
});
const D_UP = DIRECTION_BITS.UP;
const D_DOWN = DIRECTION_BITS.DOWN;
const D_LEFT = DIRECTION_BITS.LEFT;
const D_RIGHT = DIRECTION_BITS.RIGHT;

function safeMatchMedia(query) {
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(query)
      : null;
  } catch {
    return null;
  }
}

// Enable native controls on touch-first devices (coarse primary pointer,
// no hover, or a touch-capable mobile browser). ?touch=1 / ?touch=0 overrides
// the heuristic for debugging and tests.
export function detectNativeTouchMode(search = window.location.search) {
  try {
    const forced = new URLSearchParams(search).get("touch");
    if (forced !== null) {
      const value = String(forced).trim().toLowerCase();
      if (value === "1" || value === "true" || value === "on" || value === "yes") {
        return true;
      }
      if (value === "0" || value === "false" || value === "off" || value === "no") {
        return false;
      }
    }
  } catch {
    // Ignore malformed URLs.
  }
  if (typeof window === "undefined") return false;
  const coarse = safeMatchMedia("(pointer: coarse)")?.matches ?? false;
  const noHover = safeMatchMedia("(hover: none)")?.matches ?? false;
  const anyCoarse = safeMatchMedia("(any-pointer: coarse)")?.matches ?? false;
  if (coarse || noHover) return true;
  const touchPoints = Number(globalThis.navigator?.maxTouchPoints || 0);
  if (touchPoints > 0 && anyCoarse) return true;
  if (touchPoints > 0) {
    const ua = String(globalThis.navigator?.userAgent || "");
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua)) return true;
  }
  return false;
}

function padButtonMarkup({
  button,
  className = "",
  kind,
  glyph = "",
  key = "",
  label = "",
  ariaLabel,
}) {
  return `
    <button
      type="button"
      class="mobile-pad-btn ${className}"
      data-button="${button}"
      data-pad-kind="${kind}"
      tabindex="-1"
      aria-label="${ariaLabel}"
      aria-pressed="false"
    >
      ${glyph ? `<span class="mobile-pad-glyph" aria-hidden="true">${glyph}</span>` : ""}
      ${key ? `<span class="mobile-pad-key" aria-hidden="true">${key}</span>` : ""}
      ${label ? `<span class="mobile-pad-label" aria-hidden="true">${label}</span>` : ""}
    </button>`;
}

export function createMobilePad({
  container,
  onMaskChange,
  onGesture,
} = {}) {
  const host = container || document.getElementById("game-view") || document.body;
  if (!host) throw new Error("Mobile gamepad host is missing");

  const root = document.createElement("div");
  root.id = "mobile-gamepad";
  root.className = "mobile-gamepad";
  root.hidden = true;
  root.dataset.visible = "false";
  root.dataset.layout = "portrait";
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", "On-screen game controls");
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `
    <div class="mobile-pad-side mobile-pad-side-left">
      <div id="mobile-dpad" class="mobile-dpad" role="group" aria-label="Direction pad">
        ${padButtonMarkup({
          button: "UP",
          className: "mobile-dpad-btn mobile-dpad-up",
          kind: "dpad",
          glyph: "▲",
          ariaLabel: "Up",
        })}
        ${padButtonMarkup({
          button: "LEFT",
          className: "mobile-dpad-btn mobile-dpad-left",
          kind: "dpad",
          glyph: "◀",
          ariaLabel: "Left",
        })}
        <span class="mobile-dpad-hub" aria-hidden="true"></span>
        ${padButtonMarkup({
          button: "RIGHT",
          className: "mobile-dpad-btn mobile-dpad-right",
          kind: "dpad",
          glyph: "▶",
          ariaLabel: "Right",
        })}
        ${padButtonMarkup({
          button: "DOWN",
          className: "mobile-dpad-btn mobile-dpad-down",
          kind: "dpad",
          glyph: "▼",
          ariaLabel: "Down",
        })}
      </div>
    </div>
    <div class="mobile-pad-side mobile-pad-side-right">
      <div class="mobile-actions" role="group" aria-label="Action buttons">
        <div class="mobile-action-row mobile-action-row-extra">
          ${padButtonMarkup({
            button: "X",
            className: "mobile-action-btn mobile-action-x",
            kind: "action",
            key: "X",
            label: "Extra",
            ariaLabel: "X",
          })}
          ${padButtonMarkup({
            button: "Y",
            className: "mobile-action-btn mobile-action-y",
            kind: "action",
            key: "Y",
            label: "Extra",
            ariaLabel: "Y",
          })}
        </div>
        <div class="mobile-action-row mobile-action-main">
          ${padButtonMarkup({
            button: "B",
            className: "mobile-action-btn mobile-action-b",
            kind: "action",
            key: "B",
            label: "Back",
            ariaLabel: "B",
          })}
          ${padButtonMarkup({
            button: "A",
            className: "mobile-action-btn mobile-action-a",
            kind: "action",
            key: "A",
            label: "Action",
            ariaLabel: "A",
          })}
        </div>
        ${padButtonMarkup({
          button: "START",
          className: "mobile-start-btn",
          kind: "start",
          key: "START",
          label: "Pause",
          ariaLabel: "START — Pause",
        })}
      </div>
    </div>`;
  host.appendChild(root);

  const dpadEl = root.querySelector("#mobile-dpad");
  const actionRowEl = root.querySelector(".mobile-action-main");
  const actionEls = new Map();
  for (const button of root.querySelectorAll("[data-button]")) {
    actionEls.set(button.dataset.button, button);
  }

  const dpadPointers = new Map(); // pointerId -> direction bitmask
  const buttonPointers = new Map(); // pointerId -> button name
  const capturedPointers = new Map(); // pointerId -> capture element

  let enabled = false;
  let visible = false;
  let layout = "portrait";
  let allowedButtons = new Set();
  let buttonsList = [];
  let labels = {};
  let profileId = null;
  let currentMask = 0;

  function emitMaskChange() {
    const next = computeMask();
    if (next === currentMask) {
      syncVisuals();
      return;
    }
    currentMask = next;
    syncVisuals();
    try {
      onMaskChange?.(currentMask);
    } catch (error) {
      console.warn("[arcade] mobile pad input handler failed", error);
    }
  }

  function computeMask() {
    let mask = 0;
    for (const dirMask of dpadPointers.values()) {
      mask |= dirMask & (D_UP | D_DOWN | D_LEFT | D_RIGHT);
    }
    for (const name of buttonPointers.values()) {
      if (allowedButtons.has(name)) {
        mask |= BUTTON_BITS[name] || 0;
      }
    }
    return mask & BUTTON_MASK;
  }

  function namesForMask(mask) {
    return SUPPORTED_ORDER.filter(
      (name) => allowedButtons.has(name) && (mask & (BUTTON_BITS[name] || 0)) !== 0,
    );
  }

  function syncVisuals() {
    for (const [name, el] of actionEls) {
      const bit = BUTTON_BITS[name] || 0;
      const pressed = bit !== 0 && allowedButtons.has(name) && (currentMask & bit) !== 0;
      el.classList.toggle("is-pressed", pressed);
      el.setAttribute("aria-pressed", pressed ? "true" : "false");
    }
    const pressedNames = namesForMask(currentMask);
    root.dataset.pressed = pressedNames.join(" ");
    root.dataset.pressedMask = String(currentMask);
  }

  function releaseCapture(pointerId) {
    const target = capturedPointers.get(pointerId);
    capturedPointers.delete(pointerId);
    if (!target) return;
    try {
      if (target.hasPointerCapture?.(pointerId)) {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // Pointer may already be gone.
    }
  }

  function releasePointer(pointerId, { emit = true } = {}) {
    let removed = false;
    if (dpadPointers.delete(pointerId)) removed = true;
    if (buttonPointers.delete(pointerId)) removed = true;
    releaseCapture(pointerId);
    if (emit) {
      if (removed) emitMaskChange();
      else syncVisuals();
    }
  }

  function clear() {
    const hadPointers =
      dpadPointers.size > 0 || buttonPointers.size > 0 || capturedPointers.size > 0;
    const ids = new Set([
      ...dpadPointers.keys(),
      ...buttonPointers.keys(),
      ...capturedPointers.keys(),
    ]);
    dpadPointers.clear();
    buttonPointers.clear();
    for (const id of ids) releaseCapture(id);
    if (currentMask !== 0) {
      currentMask = 0;
      syncVisuals();
      try {
        onMaskChange?.(0);
      } catch (error) {
        console.warn("[arcade] mobile pad input handler failed", error);
      }
    } else {
      if (hadPointers) syncVisuals();
    }
  }

  function notifyGesture() {
    try {
      onGesture?.();
    } catch {
      // Audio unlock is best-effort.
    }
  }

  function directionFromEvent(event) {
    const zeroPoint =
      Number(event.clientX) === 0 && Number(event.clientY) === 0;
    if (zeroPoint) {
      const target =
        event.target instanceof Element
          ? event.target.closest("[data-button]")
          : null;
      const name = target?.dataset?.button || "";
      if (DIRECTION_BITS[name] && allowedButtons.has(name)) {
        return DIRECTION_BITS[name];
      }
      return 0;
    }
    const rect = dpadEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return 0;
    const dx = Number(event.clientX) - (rect.left + rect.width / 2);
    const dy = Number(event.clientY) - (rect.top + rect.height / 2);
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
    const deadZone = Math.min(rect.width, rect.height) * 0.12;
    if (Math.hypot(dx, dy) < deadZone) return 0;
    const nx = dx / (rect.width / 2);
    const ny = dy / (rect.height / 2);
    const absX = Math.abs(nx);
    const absY = Math.abs(ny);
    let mask = 0;
    if (absX >= 0.34 && absY >= 0.34) {
      mask |= nx > 0 ? D_RIGHT : D_LEFT;
      mask |= ny > 0 ? D_DOWN : D_UP;
      return mask;
    }
    if (absX >= absY) {
      if (nx > 0) mask |= D_RIGHT;
      else mask |= D_LEFT;
    } else if (ny > 0) {
      mask |= D_DOWN;
    } else {
      mask |= D_UP;
    }
    return mask;
  }

  function onDpadPointerDown(event) {
    if (!enabled || !visible) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation?.();
    notifyGesture();
    const pointerId = event.pointerId ?? 1;
    if (dpadPointers.has(pointerId) || buttonPointers.has(pointerId)) {
      releasePointer(pointerId, { emit: false });
    }
    try {
      dpadEl.setPointerCapture(pointerId);
    } catch {
      // Pointer capture is an enhancement; global pointerup still releases.
    }
    capturedPointers.set(pointerId, dpadEl);
    dpadPointers.set(pointerId, directionFromEvent(event));
    emitMaskChange();
  }

  function onDpadPointerMove(event) {
    const pointerId = event.pointerId;
    if (!dpadPointers.has(pointerId)) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation?.();
    const next = directionFromEvent(event);
    if (dpadPointers.get(pointerId) === next) return;
    dpadPointers.set(pointerId, next);
    emitMaskChange();
  }

  function onDpadPointerEnd(event) {
    const pointerId = event.pointerId;
    if (event.type === "lostpointercapture") {
      if (
        dpadEl.hasPointerCapture?.(pointerId) ||
        capturedPointers.get(pointerId) !== dpadEl
      ) {
        return;
      }
    }
    if (!dpadPointers.has(pointerId)) return;
    releasePointer(pointerId);
  }

  function onActionPointerDown(event) {
    if (!enabled || !visible) return;
    const el = event.currentTarget;
    const name = el?.dataset?.button;
    if (!name || !allowedButtons.has(name)) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation?.();
    notifyGesture();
    const pointerId = event.pointerId ?? 1;
    if (dpadPointers.has(pointerId) || buttonPointers.has(pointerId)) {
      releasePointer(pointerId, { emit: false });
    }
    try {
      el.setPointerCapture(pointerId);
    } catch {
      // Window pointerup/pointercancel is the fallback.
    }
    capturedPointers.set(pointerId, el);
    buttonPointers.set(pointerId, name);
    emitMaskChange();
  }

  function onActionPointerEnd(event) {
    const pointerId = event.pointerId;
    const el = event.currentTarget;
    if (event.type === "lostpointercapture") {
      if (
        el?.hasPointerCapture?.(pointerId) ||
        capturedPointers.get(pointerId) !== el
      ) {
        return;
      }
    }
    if (!buttonPointers.has(pointerId)) return;
    releasePointer(pointerId);
  }

  function onGlobalPointerEnd(event) {
    const pointerId = event.pointerId;
    if (
      dpadPointers.has(pointerId) ||
      buttonPointers.has(pointerId) ||
      capturedPointers.has(pointerId)
    ) {
      releasePointer(pointerId);
    }
  }

  function onWindowBlur() {
    clear();
  }

  function onVisibilityChange() {
    if (document.visibilityState === "hidden") clear();
  }

  function computeLayout() {
    const width = Math.min(
      window.innerWidth || 0,
      window.visualViewport?.width || window.innerWidth || 0,
    );
    const height = Math.min(
      window.innerHeight || 0,
      window.visualViewport?.height || window.innerHeight || 0,
    );
    if (height > width) return "portrait";
    const fitWidth = Math.min(width, (height * 4) / 3);
    const sideSpace = (width - fitWidth) / 2;
    const dpadSize = Math.max(142, Math.min(152, Math.min(width * 0.37, height * 0.38)));
    const rowWidth = Math.max(56, Math.min(68, Math.min(width * 0.18, height * 0.18))) * 2 + 10;
    const neededSide = Math.max(dpadSize + 12, rowWidth + 10);
    if (sideSpace >= neededSide && height >= 320) return "landscape-side";
    return "landscape-overlay";
  }

  function updateLayout() {
    const next = computeLayout();
    if (next !== layout || root.dataset.layout !== next) {
      const changed = next !== layout;
      layout = next;
      root.dataset.layout = layout;
      if (changed && hasPointers()) clear();
    }
  }

  function setupProfileDom(profile) {
    const buttons = Array.isArray(profile?.buttons) ? profile.buttons : [];
    const has = (name) => buttons.includes(name);
    allowedButtons = new Set(["UP", "DOWN", "LEFT", "RIGHT", "START"]);
    if (has("A")) allowedButtons.add("A");
    if (has("B")) allowedButtons.add("B");
    if (has("X")) allowedButtons.add("X");
    if (has("Y")) allowedButtons.add("Y");
    labels = profile?.labels && typeof profile.labels === "object" ? { ...profile.labels } : {};
    buttonsList = SUPPORTED_ORDER.filter((name) => allowedButtons.has(name));

    for (const direction of DIRECTION_NAMES) {
      const el = actionEls.get(direction);
      if (!el) continue;
      el.hidden = false;
      el.setAttribute("aria-label", direction.charAt(0) + direction.slice(1).toLowerCase());
    }

    let hasAction = false;
    let hasExtra = false;
    for (const name of ["A", "B", "X", "Y"]) {
      const el = actionEls.get(name);
      if (!el) continue;
      const show = allowedButtons.has(name);
      hasAction ||= show;
      if (name === "X" || name === "Y") hasExtra ||= show;
      el.hidden = !show;
      const defaultLabel = name === "A" ? "Action" : name === "B" ? "Back" : "Extra";
      const actionLabel = String(labels[name] || defaultLabel);
      const labelEl = el.querySelector(".mobile-pad-label");
      if (labelEl) labelEl.textContent = actionLabel;
      el.setAttribute("aria-label", `${name} — ${actionLabel}`);
      el.title = `${name}: ${actionLabel}`;
    }
    if (actionRowEl) actionRowEl.hidden = !hasAction;
    const extraRowEl = root.querySelector(".mobile-action-row-extra");
    if (extraRowEl) extraRowEl.hidden = !hasExtra;

    const startEl = actionEls.get("START");
    if (startEl) {
      startEl.hidden = false;
      const startLabel = String(labels.START || "Start");
      const labelEl = startEl.querySelector(".mobile-pad-label");
      if (labelEl) labelEl.textContent = startLabel;
      startEl.setAttribute("aria-label", `START — ${startLabel}`);
      startEl.title = `START: ${startLabel}`;
    }
    root.setAttribute("aria-label", "On-screen game controls");
    syncVisuals();
  }

  function setProfile(profile, id = null) {
    const nextId = id ?? profile?.id ?? null;
    clear();
    profileId = nextId;
    setupProfileDom(profile);
  }

  function setEnabled(next) {
    const value = Boolean(next);
    if (enabled === value) return;
    enabled = value;
    if (!enabled) {
      clear();
      visible = false;
      root.hidden = true;
      root.dataset.visible = "false";
      root.setAttribute("aria-hidden", "true");
    } else {
      updateLayout();
    }
  }

  function setVisible(next) {
    const value = Boolean(next) && enabled;
    if (visible === value) {
      if (value) updateLayout();
      return;
    }
    visible = value;
    root.hidden = !visible;
    root.dataset.visible = visible ? "true" : "false";
    root.setAttribute("aria-hidden", visible ? "false" : "true");
    if (visible) updateLayout();
    else clear();
  }

  function getState() {
    return {
      enabled: Boolean(enabled),
      visible: Boolean(visible && !root.hidden),
      buttons: [...buttonsList],
      pressed: namesForMask(currentMask),
      pressedMask: currentMask,
      held: currentMask,
      labels: { ...labels },
      layout,
      profileId,
    };
  }

  // Pointer wiring ---------------------------------------------------------
  dpadEl.addEventListener("pointerdown", onDpadPointerDown);
  dpadEl.addEventListener("pointermove", onDpadPointerMove);
  dpadEl.addEventListener("pointerup", onDpadPointerEnd);
  dpadEl.addEventListener("pointercancel", onDpadPointerEnd);
  dpadEl.addEventListener("lostpointercapture", onDpadPointerEnd);

  for (const name of ["A", "B", "X", "Y", "START"]) {
    const el = actionEls.get(name);
    if (!el) continue;
    el.addEventListener("pointerdown", onActionPointerDown);
    el.addEventListener("pointerup", onActionPointerEnd);
    el.addEventListener("pointercancel", onActionPointerEnd);
    el.addEventListener("lostpointercapture", onActionPointerEnd);
  }

  window.addEventListener("pointermove", onDpadPointerMove);
  window.addEventListener("pointerup", onGlobalPointerEnd);
  window.addEventListener("pointercancel", onGlobalPointerEnd);
  window.addEventListener("lostpointercapture", onGlobalPointerEnd);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("pagehide", onWindowBlur);
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("resize", updateLayout);
  window.addEventListener("orientationchange", updateLayout);
  window.visualViewport?.addEventListener("resize", updateLayout);

  root.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
  }, true);
  root.addEventListener("contextmenu", (event) => event.preventDefault());
  root.addEventListener("dblclick", (event) => event.preventDefault());
  root.addEventListener("selectstart", (event) => event.preventDefault());
  root.addEventListener("dragstart", (event) => event.preventDefault());
  root.addEventListener(
    "touchmove",
    (event) => {
      if (event.cancelable) event.preventDefault();
    },
    { passive: false },
  );

  updateLayout();

  function hasPointers() {
    return dpadPointers.size > 0 || buttonPointers.size > 0;
  }

  return {
    root,
    clear,
    setProfile,
    setEnabled,
    setVisible,
    getState,
    hasPointers,
    updateLayout,
  };
}
