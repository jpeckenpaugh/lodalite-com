// Small unobtrusive DOM HUD: top-left connection status pill + transient toast.
// Kept out of the bottom corners so the in-canvas touch gamepad stays usable.
import { ensureStyles } from "./styles.js";

let hud = null;

export function ensureHud() {
  if (hud) return hud;
  ensureStyles();

  const container = document.createElement("div");
  container.id = "lodalite-hud";
  container.className = "lodalite-hud";

  const pill = document.createElement("button");
  pill.type = "button";
  pill.id = "lodalite-connection-pill";
  pill.className = "lodalite-pill";
  pill.hidden = true;
  pill.tabIndex = -1;
  const dot = document.createElement("span");
  dot.className = "lodalite-pill-dot";
  dot.setAttribute("aria-hidden", "true");
  const text = document.createElement("span");
  text.className = "lodalite-pill-text";
  pill.append(dot, text);

  const toast = document.createElement("div");
  toast.id = "lodalite-toast";
  toast.className = "lodalite-toast";
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.hidden = true;

  container.appendChild(pill);
  document.body.append(container, toast);

  hud = { container, pill, text, toast, toastTimer: null };
  return hud;
}

export function setConnectionPill({ visible = false, state = "", text = "", clickable = false, onClick = null } = {}) {
  const { pill, text: label } = ensureHud();
  pill.hidden = !visible;
  if (!visible) {
    pill.onclick = null;
    pill.tabIndex = -1;
    pill.classList.remove("clickable");
    return;
  }
  pill.dataset.state = state;
  label.textContent = text;
  pill.classList.toggle("clickable", Boolean(clickable));
  pill.tabIndex = clickable ? 0 : -1;
  if (clickable && typeof onClick === "function") {
    pill.onclick = (event) => {
      event.preventDefault();
      onClick(event);
    };
  } else {
    pill.onclick = null;
  }
  pill.setAttribute("aria-label", clickable ? `${text} — click to connect a controller` : text);
}

export function showToast(text, duration = 2400) {
  const { toast } = ensureHud();
  if (hud.toastTimer) {
    clearTimeout(hud.toastTimer);
    hud.toastTimer = null;
  }
  toast.textContent = text;
  toast.hidden = false;
  // Force a reflow so the fade-in works even for back-to-back messages.
  void toast.offsetWidth;
  toast.classList.add("visible");
  if (duration > 0) {
    hud.toastTimer = setTimeout(() => {
      hud.toastTimer = null;
      toast.classList.remove("visible");
      setTimeout(() => {
        if (!toast.classList.contains("visible")) toast.hidden = true;
      }, 220);
    }, duration);
  }
}

export function hideToast() {
  if (!hud) return;
  if (hud.toastTimer) {
    clearTimeout(hud.toastTimer);
    hud.toastTimer = null;
  }
  hud.toast.classList.remove("visible");
  hud.toast.hidden = true;
}
