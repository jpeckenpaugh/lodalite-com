// Fullscreen affordance: a small top-left DOM button and the F keyboard key.
// F is ignored while typing in Customize text fields and never intercepts game keys.
import { customization, game, states } from "../src/state.js";
import { ensureHud } from "./hud.js";

let initialized = false;

function isTypingInCustomize() {
  return game.state === states.CUSTOMIZE
    && (customization.selectedField === "name" || customization.selectedField === "tagline");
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

export function initFullscreen() {
  if (initialized) return;
  initialized = true;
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
    if (isTypingInCustomize()) return;
    event.preventDefault();
    toggleFullscreen();
  });
}
