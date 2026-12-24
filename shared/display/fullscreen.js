// Fullscreen affordance: a small top-left DOM button and the F keyboard key.
// F never intercepts game keys; by default it is ignored while typing in
// focused form fields, and games can supply their own ignore predicate.
import { ensureHud } from "./hud.js";

let initialized = false;

function defaultShouldIgnoreShortcut() {
  const active = document.activeElement;
  if (!active) return false;
  const tag = String(active.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(active.isContentEditable);
}

export function toggleFullscreen() {
  try {
    if (document.fullscreenElement) {
      const result = document.exitFullscreen?.();
      if (result && typeof result.catch === "function") result.catch(() => {});
    } else {
      const result = document.documentElement.requestFullscreen?.();
      if (result && typeof result.catch === "function") result.catch(() => {});
    }
  } catch {
    // Fullscreen is best-effort; ignore browser/permission errors.
  }
}

export function initFullscreen({ shouldIgnoreShortcut } = {}) {
  if (initialized) return;
  initialized = true;
  const ignoreShortcut = typeof shouldIgnoreShortcut === "function"
    ? shouldIgnoreShortcut
    : defaultShouldIgnoreShortcut;
  const { container } = ensureHud();

  const button = document.createElement("button");
  button.type = "button";
  button.id = "lodalite-fullscreen-btn";
  button.className = "lodalite-fullscreen-btn";
  button.title = "Toggle fullscreen (F)";
  button.setAttribute("aria-label", "Toggle fullscreen");
  button.addEventListener("click", (event) => {
    event.preventDefault();
    toggleFullscreen();
  });
  container.appendChild(button);

  const updateLabel = () => {
    const active = Boolean(document.fullscreenElement);
    button.textContent = active ? "Exit fullscreen" : "Fullscreen";
    button.setAttribute("aria-pressed", active ? "true" : "false");
  };
  updateLabel();
  document.addEventListener("fullscreenchange", updateLabel);
  document.addEventListener("webkitfullscreenchange", updateLabel);

  window.addEventListener("keydown", (event) => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (String(event.key || "").toLowerCase() !== "f") return;
    if (ignoreShortcut(event)) return;
    event.preventDefault();
    toggleFullscreen();
  });
}
