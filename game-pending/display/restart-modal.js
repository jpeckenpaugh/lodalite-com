// DOM restart confirmation overlay opened by the controller's SELECT button.
// While open it pauses gameplay (if needed) and suppresses other input.
import { game, states, ui } from "../src/state.js";
import { beginNewGame, pauseGame, resumeGame } from "../src/level.js";
import { ensureStyles } from "../../shared/display/styles.js";

let overlay = null;
let modalState = null;

function ensureOverlay() {
  if (overlay) return overlay;
  ensureStyles();

  overlay = document.createElement("div");
  overlay.id = "restartConfirmOverlay";
  overlay.className = "lodalite-overlay";
  overlay.hidden = true;
  overlay.setAttribute("aria-hidden", "true");

  const card = document.createElement("div");
  card.className = "lodalite-card lodalite-restart-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-modal", "true");
  card.setAttribute("aria-labelledby", "lodalite-restart-title");

  const title = document.createElement("div");
  title.id = "lodalite-restart-title";
  title.className = "lodalite-restart-title";
  title.textContent = "Restart game?";

  const copy = document.createElement("p");
  copy.className = "lodalite-restart-copy";
  copy.textContent = "Your current run will be replaced with a fresh level 1 run.";

  const actions = document.createElement("div");
  actions.className = "lodalite-actions";

  const confirmButton = document.createElement("button");
  confirmButton.type = "button";
  confirmButton.id = "restartConfirmYes";
  confirmButton.className = "lodalite-btn lodalite-btn-primary";
  confirmButton.textContent = "Confirm";
  confirmButton.addEventListener("click", (event) => {
    event.preventDefault();
    confirmRestartModal();
  });

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.id = "restartConfirmNo";
  cancelButton.className = "lodalite-btn";
  cancelButton.textContent = "Cancel";
  cancelButton.addEventListener("click", (event) => {
    event.preventDefault();
    cancelRestartModal();
  });

  actions.append(confirmButton, cancelButton);
  card.append(title, copy, actions);
  overlay.appendChild(card);
  document.body.appendChild(overlay);
  return overlay;
}

export function isRestartModalOpen() {
  return Boolean(modalState);
}

export function openRestartModal() {
  if (modalState) return true;
  if (![states.PLAYING, states.PAUSED, states.LEVEL_COLLECTING].includes(game.state)) return false;
  ensureOverlay();

  const previousState = game.state;
  if (previousState === states.PLAYING) {
    pauseGame();
  } else if (previousState === states.LEVEL_COLLECTING) {
    // Freeze the collection flow while the confirmation is up.
    game.state = states.PAUSED;
  }
  modalState = { previousState };
  ui.restartConfirmOpen = true;
  overlay.hidden = false;
  overlay.setAttribute("aria-hidden", "false");
  return true;
}

export function confirmRestartModal() {
  if (!modalState) return false;
  modalState = null;
  ui.restartConfirmOpen = false;
  if (overlay) {
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
  }
  beginNewGame();
  return true;
}

export function cancelRestartModal({ resume = true } = {}) {
  if (!modalState) return false;
  const { previousState } = modalState;
  modalState = null;
  ui.restartConfirmOpen = false;
  if (overlay) {
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
  }
  if (!resume) return true;
  if (previousState === states.PLAYING) {
    resumeGame();
  } else if (previousState === states.LEVEL_COLLECTING) {
    game.state = states.LEVEL_COLLECTING;
  }
  return true;
}
