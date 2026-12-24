// Pairing overlay UI: shows the locally generated QR code, short code, controller
// URL, status, and Cancel/Retry/Continue controls above the game canvas.
import { createQrSvg } from "./qr.js";
import { ensureStyles } from "./styles.js";

let connection = null;
let overlay = null;
let refs = null;
let overlayVisible = false;
let autoDismissTimer = null;
let expiryInterval = null;
let renderedQrUrl = "";
let lastShownPhase = "";
let confirmationArmed = false;
let openChangeHandler = null;

function notifyOpenChange(open) {
  try {
    openChangeHandler?.(Boolean(open));
  } catch (error) {
    console.error("[lodalite] pairing overlay listener failed", error);
  }
}

function ensureOverlay() {
  if (overlay) return refs;
  ensureStyles();

  overlay = document.createElement("div");
  overlay.id = "pairingOverlay";
  overlay.className = "lodalite-overlay";
  overlay.hidden = true;
  overlay.setAttribute("aria-hidden", "true");

  const card = document.createElement("div");
  card.className = "lodalite-card lodalite-pairing-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "pairingTitle");

  const title = document.createElement("div");
  title.id = "pairingTitle";
  title.className = "lodalite-title";
  title.textContent = "CONNECT CONTROLLER";

  const grid = document.createElement("div");
  grid.className = "lodalite-pairing-grid";

  const qr = document.createElement("div");
  qr.id = "pairingQr";
  qr.className = "lodalite-qr";
  qr.setAttribute("aria-live", "polite");

  const info = document.createElement("div");
  info.className = "lodalite-pairing-info";

  const status = document.createElement("div");
  status.id = "pairingStatus";
  status.className = "lodalite-status";
  status.setAttribute("role", "status");

  const code = document.createElement("div");
  code.id = "pairingCode";
  code.className = "lodalite-code";
  code.setAttribute("aria-label", "Pairing code");

  const url = document.createElement("div");
  url.id = "pairingUrl";
  url.className = "lodalite-url";

  const hint = document.createElement("div");
  hint.id = "pairingHint";
  hint.className = "lodalite-hint";

  info.append(status, code, url, hint);
  grid.append(qr, info);

  const actions = document.createElement("div");
  actions.className = "lodalite-actions";

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.id = "pairingCancel";
  cancelButton.className = "lodalite-btn";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", (event) => {
    event.preventDefault();
    closePairingOverlay();
  });

  const retryButton = document.createElement("button");
  retryButton.type = "button";
  retryButton.id = "pairingRetry";
  retryButton.className = "lodalite-btn lodalite-btn-primary";
  retryButton.textContent = "Retry";
  retryButton.hidden = true;
  retryButton.addEventListener("click", (event) => {
    event.preventDefault();
    if (!connection) return;
    resetTimers();
    confirmationArmed = false;
    setOverlayState({
      status: "Connecting…",
      kind: "waiting",
      hint: "Requesting a new pairing code…",
      qrHtml: '<div class="lodalite-qr-placeholder">Connecting…</div>',
      code: "- - - - - -",
      url: "",
      showRetry: false,
      showCancel: true,
      cancelLabel: "Cancel",
      showContinue: false,
    });
    connection.connect();
  });

  const continueButton = document.createElement("button");
  continueButton.type = "button";
  continueButton.id = "pairingContinue";
  continueButton.className = "lodalite-btn lodalite-btn-primary";
  continueButton.textContent = "Continue";
  continueButton.hidden = true;
  continueButton.addEventListener("click", (event) => {
    event.preventDefault();
    dismissPairingOverlay();
  });

  actions.append(cancelButton, retryButton, continueButton);
  card.append(title, grid, actions);
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  refs = {
    card,
    qr,
    status,
    code,
    url,
    hint,
    cancelButton,
    retryButton,
    continueButton,
  };
  return refs;
}

function setOverlayState({
  status = "",
  kind = "waiting",
  hint = "",
  qrHtml = null,
  code = "",
  url = "",
  showRetry = false,
  showCancel = true,
  cancelLabel = "Cancel",
  showContinue = false,
}) {
  const el = ensureOverlay();
  el.status.textContent = status;
  el.status.dataset.kind = kind;
  el.hint.textContent = hint;
  if (qrHtml !== null) el.qr.innerHTML = qrHtml;
  el.code.textContent = code;
  el.code.hidden = !code;
  el.url.textContent = url;
  el.url.hidden = !url;
  el.retryButton.hidden = !showRetry;
  el.cancelButton.hidden = !showCancel;
  el.cancelButton.textContent = cancelLabel;
  el.continueButton.hidden = !showContinue;
}

function resetTimers() {
  if (autoDismissTimer) {
    clearTimeout(autoDismissTimer);
    autoDismissTimer = null;
  }
  if (expiryInterval) {
    clearInterval(expiryInterval);
    expiryInterval = null;
  }
}

function formatCountdown(expiresAt) {
  const remaining = Math.max(0, expiresAt - Date.now());
  const seconds = Math.ceil(remaining / 1000);
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return `${minutes}:${rest}`;
}

function startExpiryCountdown(expiresAt) {
  if (expiryInterval) clearInterval(expiryInterval);
  if (!expiresAt || !refs) return;
  const tick = () => {
    if (!overlayVisible || !refs) return;
    const snap = connection?.getSnapshot?.();
    if (!snap || snap.phase !== "waiting") return;
    refs.hint.textContent = `Scan the QR code or open the link and enter the code. Code expires in ${formatCountdown(expiresAt)}.`;
  };
  tick();
  expiryInterval = setInterval(tick, 500);
}

function renderQr(url) {
  if (!refs) return;
  if (url === renderedQrUrl) return;
  renderedQrUrl = url;
  try {
    refs.qr.innerHTML = createQrSvg(url, { margin: 2, errorCorrectionLevel: "M", label: "Controller pairing QR code" });
  } catch {
    refs.qr.innerHTML = '<div class="lodalite-qr-placeholder">QR unavailable — use the code or link</div>';
  }
}

function showQrPlaceholder(text) {
  renderedQrUrl = "";
  if (refs) refs.qr.innerHTML = `<div class="lodalite-qr-placeholder">${text}</div>`;
}

function showConnectedConfirmation() {
  confirmationArmed = true;
  setOverlayState({
    status: "Controller connected",
    kind: "connected",
    hint: "Controller is ready. Starting your session…",
    qrHtml: '<div class="lodalite-qr-check" aria-label="Connected">✓</div>',
    code: refs?.code.textContent || "",
    url: refs?.url.textContent || "",
    showRetry: false,
    showCancel: false,
    showContinue: true,
  });
  if (!autoDismissTimer) {
    autoDismissTimer = setTimeout(() => {
      autoDismissTimer = null;
      if (!overlayVisible || !connection) return;
      const snap = connection.getSnapshot();
      if (snap.phase === "connected") {
        dismissPairingOverlay();
      }
    }, 1000);
  }
}

function updatePairingUI(snap) {
  if (!overlayVisible || !snap) {
    lastShownPhase = snap ? snap.phase : "";
    return;
  }
  const el = ensureOverlay();
  const phase = snap.phase;
  const phaseChanged = phase !== lastShownPhase;
  lastShownPhase = phase;

  if (phase === "creating") {
    resetTimers();
    confirmationArmed = false;
    renderedQrUrl = "";
    setOverlayState({
      status: "Connecting…",
      kind: "waiting",
      hint: "Requesting a pairing code…",
      qrHtml: '<div class="lodalite-qr-placeholder">Connecting…</div>',
      code: "",
      url: "",
      showRetry: false,
      showCancel: true,
      cancelLabel: "Cancel",
      showContinue: false,
    });
    return;
  }

  if (phase === "waiting") {
    if (autoDismissTimer) {
      clearTimeout(autoDismissTimer);
      autoDismissTimer = null;
    }
    confirmationArmed = false;
    renderQr(snap.controllerUrl);
    setOverlayState({
      status: "Waiting for phone",
      kind: "waiting",
      hint: "Scan the QR code or open the link and enter the code.",
      qrHtml: null,
      code: snap.code || "- - - - - -",
      url: snap.controllerUrl || "",
      showRetry: false,
      showCancel: true,
      cancelLabel: "Cancel",
      showContinue: false,
    });
    if (snap.expiresAt) startExpiryCountdown(snap.expiresAt);
    return;
  }

  if (phase === "connected") {
    if (expiryInterval) {
      clearInterval(expiryInterval);
      expiryInterval = null;
    }
    if (snap.controllerConnected) {
      showConnectedConfirmation();
    } else {
      showDisconnectedState(snap);
    }
    return;
  }

  if (phase === "disconnected") {
    if (expiryInterval) {
      clearInterval(expiryInterval);
      expiryInterval = null;
    }
    showDisconnectedState(snap);
    return;
  }

  if (phase === "expired") {
    resetTimers();
    confirmationArmed = false;
    showQrPlaceholder("EXPIRED");
    setOverlayState({
      status: "Pairing code expired",
      kind: "expired",
      hint: "Choose Retry to generate a new code.",
      qrHtml: null,
      code: snap.code || "",
      url: snap.controllerUrl || "",
      showRetry: true,
      showCancel: true,
      cancelLabel: "Close",
      showContinue: false,
    });
    return;
  }

  if (phase === "error") {
    resetTimers();
    confirmationArmed = false;
    showQrPlaceholder("!");
    setOverlayState({
      status: "Connection error",
      kind: "error",
      hint: snap.lastError ? `${snap.lastError}. Check the wire server and try again.` : "Could not reach the pairing service.",
      qrHtml: null,
      code: "",
      url: "",
      showRetry: true,
      showCancel: true,
      cancelLabel: "Close",
      showContinue: false,
    });
    return;
  }

  if (phase === "idle") {
    resetTimers();
    confirmationArmed = false;
    setOverlayState({
      status: "Pairing cancelled",
      kind: "disconnected",
      hint: "Open Connect Controller again to pair.",
      qrHtml: '<div class="lodalite-qr-placeholder">—</div>',
      code: "",
      url: "",
      showRetry: true,
      showCancel: true,
      cancelLabel: "Close",
      showContinue: false,
    });
  }
}

function showDisconnectedState(snap) {
  // Keep an already-running connected confirmation timer alive so a quick phone
  // blip doesn't trap the player in the modal.
  if (!autoDismissTimer) resetTimers();
  confirmationArmed = false;
  showQrPlaceholder("!");
  const closed = !snap.socketOpen;
  setOverlayState({
    status: closed ? "Connection lost" : "Controller disconnected",
    kind: "disconnected",
    hint: closed
      ? "Choose Retry to pair a controller again."
      : "Waiting for the controller to reconnect…",
    qrHtml: null,
    code: snap.code || "",
    url: snap.controllerUrl || "",
    showRetry: closed,
    showCancel: true,
    cancelLabel: "Close",
    showContinue: true,
  });
}

export function initPairingUI(displayConnection, { onOpenChange } = {}) {
  connection = displayConnection;
  openChangeHandler = typeof onOpenChange === "function" ? onOpenChange : null;
  ensureOverlay();
}

export function openPairingOverlay() {
  if (!connection) return false;
  ensureOverlay();
  resetTimers();
  confirmationArmed = false;
  renderedQrUrl = "";
  lastShownPhase = "";
  overlay.hidden = false;
  overlay.setAttribute("aria-hidden", "false");
  overlayVisible = true;
  notifyOpenChange(true);
  setOverlayState({
    status: "Connecting…",
    kind: "waiting",
    hint: "Requesting a pairing code…",
    qrHtml: '<div class="lodalite-qr-placeholder">Connecting…</div>',
    code: "",
    url: "",
    showRetry: false,
    showCancel: true,
    cancelLabel: "Cancel",
    showContinue: false,
  });
  connection.connect();
  return true;
}

function dismissPairingOverlay() {
  resetTimers();
  confirmationArmed = false;
  if (overlay) {
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
  }
  overlayVisible = false;
  lastShownPhase = "";
  notifyOpenChange(false);
}

export function closePairingOverlay() {
  if (!overlayVisible) return false;
  const snap = connection?.getSnapshot?.();
  const keepConnection = Boolean(snap && (snap.paired || (snap.everPaired && snap.socketOpen)));
  if (keepConnection) {
    dismissPairingOverlay();
  } else {
    dismissPairingOverlay();
    connection?.cancel?.();
  }
  return true;
}

export function updatePairingOverlay(snap) {
  updatePairingUI(snap);
}

export function isPairingOverlayOpen() {
  return overlayVisible;
}
