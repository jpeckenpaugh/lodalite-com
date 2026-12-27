// Retro Arcade library UI: cartridge grid, views (All/Favorites/Recently
// Played), local persistence, and controller-friendly selection helpers.
// The shell owns global input and calls the helpers below.
import {
  ARCADE_GAME_IDS,
  ARCADE_GAMES,
} from "../shared/arcade-games.js";
import {
  loadFavorites,
  saveFavorites,
  loadRecent,
  saveRecent,
  loadBestScores,
  saveBestScores,
} from "./storage.js";

export const LIBRARY_VIEWS = Object.freeze(["all", "favorites", "recent"]);
const VIEW_LABELS = Object.freeze({
  all: "All Games",
  favorites: "Favorites",
  recent: "Recently Played",
});

// Main library and favorites display alphabetically by cartridge title.
// Recently Played keeps newest-first ordering.
const ALPHA_GAME_IDS = Object.freeze(
  [...ARCADE_GAME_IDS].sort((a, b) =>
    String(ARCADE_GAMES[a]?.title || a).localeCompare(
      String(ARCADE_GAMES[b]?.title || b),
      "en",
      { sensitivity: "base" },
    ),
  ),
);

export function alphabeticalGameIds() {
  return [...ALPHA_GAME_IDS];
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function createLibrary({ onLaunch, onSound, isLocked, onLocked } = {}) {
  const grid = document.getElementById("library-grid");
  const empty = document.getElementById("library-empty");
  const tabsEl = document.getElementById("library-tabs");
  const gridWrap = document.getElementById("library-grid-wrap");

  let view = "all";
  let selectedId = ARCADE_GAME_IDS[0];
  let favorites = loadFavorites();
  let recent = loadRecent();
  let bestScores = loadBestScores();
  const tileRefs = new Map();

  function sound(name) {
    try {
      onSound?.(name);
    } catch {
      // Sound is optional.
    }
  }

  function locked() {
    try {
      return Boolean(isLocked?.());
    } catch {
      return false;
    }
  }

  function rejectIfLocked() {
    if (!locked()) return false;
    try {
      onLocked?.();
    } catch {
      // Feedback is optional.
    }
    return true;
  }

  function isGameId(id) {
    return typeof id === "string" && Object.prototype.hasOwnProperty.call(ARCADE_GAMES, id);
  }

  function sortAlpha(ids) {
    const rank = new Map(ALPHA_GAME_IDS.map((id, index) => [id, index]));
    return [...ids].sort((a, b) => (rank.get(a) ?? 999) - (rank.get(b) ?? 999));
  }

  function visibleIds() {
    if (view === "favorites") return sortAlpha(favorites.filter(isGameId));
    if (view === "recent") return recent.filter(isGameId);
    return [...ALPHA_GAME_IDS];
  }

  function getColumns() {
    if (!grid) return 5;
    try {
      const template = window.getComputedStyle(grid).gridTemplateColumns;
      if (template && template !== "none") {
        const count = template.trim().split(/\s+/).filter(Boolean).length;
        if (count > 0) return count;
      }
    } catch {
      // Fall through to viewport fallback.
    }
    if (window.innerWidth <= 760) return 2;
    if (window.innerWidth <= 1020) return 4;
    return 5;
  }

  function ensureSelection() {
    const ids = visibleIds();
    if (ids.length === 0) {
      selectedId = null;
      return;
    }
    if (!selectedId || !ids.includes(selectedId)) {
      selectedId = ids[0];
    }
  }

  function renderTabs() {
    if (!tabsEl) return;
    const counts = {
      all: ARCADE_GAME_IDS.length,
      favorites: favorites.length,
      recent: recent.length,
    };
    tabsEl.innerHTML = "";
    for (const id of LIBRARY_VIEWS) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "library-tab";
      button.dataset.libraryView = id;
      button.setAttribute("role", "tab");
      button.setAttribute("aria-selected", id === view ? "true" : "false");
      button.classList.toggle("active", id === view);
      button.innerHTML = `<span class="tab-label">${escapeHtml(VIEW_LABELS[id])}</span><span class="tab-count">${counts[id]}</span>`;
      button.addEventListener("click", () => {
        button.blur();
        if (rejectIfLocked()) return;
        setView(id);
        sound("view");
      });
      tabsEl.appendChild(button);
    }
  }

  function updateSelectionClasses() {
    for (const [id, tile] of tileRefs) {
      const isSelected = id === selectedId;
      tile.classList.toggle("selected", isSelected);
      tile.setAttribute("aria-selected", isSelected ? "true" : "false");
      tile.dataset.selected = isSelected ? "true" : "false";
      tile.tabIndex = isSelected ? 0 : -1;
      const favorite = favorites.includes(id);
      tile.classList.toggle("is-favorite", favorite);
      const star = tile.querySelector(".tile-favorite");
      if (star) {
        star.classList.toggle("active", favorite);
        star.setAttribute("aria-pressed", favorite ? "true" : "false");
        const title = ARCADE_GAMES[id]?.title || "game";
        const label = favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`;
        star.setAttribute("aria-label", label);
        star.title = label;
        const icon = star.querySelector(".tile-favorite-icon");
        if (icon) icon.textContent = favorite ? "★" : "☆";
      }
    }
  }

  function renderGrid() {
    if (!grid || !empty) return;
    const ids = visibleIds();
    const previousScroll = gridWrap ? gridWrap.scrollTop : 0;
    ensureSelection();
    tileRefs.clear();
    grid.innerHTML = "";
    if (ids.length === 0) {
      grid.hidden = true;
      empty.hidden = false;
      if (view === "favorites") {
        empty.innerHTML = `
          <div class="empty-icon" aria-hidden="true">☆</div>
          <h2>No favorites yet</h2>
          <p>Tap the star on any cartridge or press <strong>X</strong> to keep it here.</p>
          <button type="button" class="btn btn-secondary" data-empty-action="all">Browse All Games</button>`;
      } else {
        empty.innerHTML = `
          <div class="empty-icon" aria-hidden="true">▶</div>
          <h2>Nothing played yet</h2>
          <p>Open any cartridge and it will appear here, newest first.</p>
          <button type="button" class="btn btn-secondary" data-empty-action="all">Browse All Games</button>`;
      }
      const browse = empty.querySelector("[data-empty-action='all']");
      browse?.addEventListener("click", () => {
        browse.blur?.();
        if (rejectIfLocked()) return;
        setView("all");
        sound("view");
      });
      updateSelectionClasses();
      return;
    }
    grid.hidden = false;
    empty.hidden = true;
    empty.innerHTML = "";

    for (const id of ids) {
      const game = ARCADE_GAMES[id];
      const favorite = favorites.includes(id);
      const title = escapeHtml(game.title);
      const tile = document.createElement("div");
      tile.className = "game-tile";
      tile.dataset.gameId = id;
      tile.setAttribute("role", "option");
      tile.setAttribute("aria-selected", id === selectedId ? "true" : "false");
      tile.setAttribute(
        "aria-label",
        `${game.title}${favorite ? ", favorite" : ""} — launch game`,
      );
      tile.tabIndex = id === selectedId ? 0 : -1;
      tile.innerHTML = `
        <div class="tile-cover-wrap">
          <img class="tile-cover" src="./screenshots/${id}.png" width="640" height="480" alt="" aria-hidden="true" draggable="false">
        </div>
        <span class="tile-title">${title}</span>
        <button type="button" class="tile-favorite${favorite ? " active" : ""}" aria-pressed="${favorite ? "true" : "false"}" aria-label="${favorite ? `Remove ${title} from favorites` : `Add ${title} to favorites`}">
          <span class="tile-favorite-icon" aria-hidden="true">${favorite ? "★" : "☆"}</span>
        </button>`;
      tile.classList.toggle("selected", id === selectedId);
      tile.classList.toggle("is-favorite", favorite);

      const favoriteButton = tile.querySelector(".tile-favorite");
      favoriteButton?.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        favoriteButton.blur?.();
        if (rejectIfLocked()) return;
        selectId(id, { silent: true });
        toggleFavorite(id);
      });

      tile.addEventListener("click", (event) => {
        if (event.target instanceof Element && event.target.closest(".tile-favorite")) return;
        if (rejectIfLocked()) return;
        tile.blur?.();
        selectId(id, { silent: true });
        launchSelected();
      });
      tile.addEventListener("focus", () => {
        if (selectedId !== id) selectId(id, { silent: true });
      });
      tile.addEventListener("keydown", (event) => {
        if (event.target !== tile || event.key !== "Enter") return;
        event.preventDefault();
        event.stopPropagation();
        if (rejectIfLocked()) return;
        selectId(id, { silent: true });
        launchSelected();
      });

      grid.appendChild(tile);
      tileRefs.set(id, tile);
    }
    if (gridWrap) gridWrap.scrollTop = previousScroll;
    updateSelectionClasses();
  }

  function scrollSelectedIntoView() {
    const tile = selectedId ? tileRefs.get(selectedId) : null;
    if (!tile) return;
    try {
      tile.scrollIntoView({ block: "nearest", inline: "nearest" });
    } catch {
      // Older browsers: ignore.
    }
  }

  function selectId(id, { silent = false } = {}) {
    if (!isGameId(id)) return false;
    const ids = visibleIds();
    if (!ids.includes(id)) return false;
    const changed = selectedId !== id;
    selectedId = id;
    updateSelectionClasses();
    if (changed) {
      scrollSelectedIntoView();
      if (!silent) sound("move");
    }
    return true;
  }

  function selectIndex(index, { silent = false } = {}) {
    const ids = visibleIds();
    if (ids.length === 0) return null;
    const clamped = Math.max(0, Math.min(ids.length - 1, index));
    selectId(ids[clamped], { silent });
    return selectedId;
  }

  function moveSelection(dx, dy) {
    const ids = visibleIds();
    if (ids.length === 0) return null;
    let index = ids.indexOf(selectedId);
    if (index < 0) index = 0;
    let next = index;
    if (dx) {
      // Left/right move one tile at a time through the row-major list; clamp at ends.
      next = Math.max(0, Math.min(ids.length - 1, index + dx));
    } else if (dy) {
      const cols = getColumns();
      const candidate = index + dy * cols;
      if (candidate >= 0 && candidate < ids.length) {
        next = candidate;
      } else if (candidate >= ids.length && dy > 0) {
        // Down from a partial last row lands on the last tile in the column if it exists.
        const row = Math.floor(index / cols);
        const col = index % cols;
        const nextRow = row + dy;
        const target = nextRow * cols + col;
        if (target >= 0 && target < ids.length) next = target;
      }
    }
    if (next !== index) {
      selectIndex(next);
    } else if (ids[index] !== selectedId) {
      selectId(ids[index], { silent: true });
    }
    return selectedId;
  }

  function setView(nextView, { selectTop = false, silent = false } = {}) {
    if (!LIBRARY_VIEWS.includes(nextView)) return false;
    const previous = selectedId;
    view = nextView;
    if (selectTop) {
      const ids = visibleIds();
      selectedId = ids[0] || null;
    } else {
      const ids = visibleIds();
      if (previous && ids.includes(previous)) selectedId = previous;
      else selectedId = ids[0] || null;
    }
    renderTabs();
    renderGrid();
    if (gridWrap) gridWrap.scrollTop = 0;
    if (!silent) scrollSelectedIntoView();
    return true;
  }

  function cycleView() {
    const index = LIBRARY_VIEWS.indexOf(view);
    const next = LIBRARY_VIEWS[(index + 1) % LIBRARY_VIEWS.length];
    setView(next);
    return view;
  }

  function backToAll() {
    if (view === "all") return false;
    setView("all");
    return true;
  }

  function homeTop() {
    if (view !== "all") {
      view = "all";
      renderTabs();
    }
    const ids = visibleIds();
    selectedId = ids[0] || null;
    renderGrid();
    if (gridWrap) gridWrap.scrollTop = 0;
    return selectedId;
  }

  function toggleFavorite(id = selectedId) {
    if (!isGameId(id)) return false;
    const existingIndex = favorites.indexOf(id);
    let becameFavorite;
    if (existingIndex >= 0) {
      favorites = favorites.filter((item) => item !== id);
      becameFavorite = false;
    } else {
      favorites = [...favorites, id];
      becameFavorite = true;
    }
    saveFavorites(favorites);
    if (view === "favorites") {
      const ids = visibleIds();
      if (!ids.includes(selectedId)) {
        selectedId = ids[0] || null;
      }
    }
    renderTabs();
    renderGrid();
    sound(becameFavorite ? "favorite" : "unfavorite");
    return becameFavorite;
  }

  function addRecent(id) {
    if (!isGameId(id)) return false;
    recent = [id, ...recent.filter((item) => item !== id)];
    if (recent.length > ARCADE_GAME_IDS.length) recent = recent.slice(0, ARCADE_GAME_IDS.length);
    saveRecent(recent);
    if (view === "recent") {
      selectedId = id;
    }
    renderTabs();
    if (view === "recent") {
      renderGrid();
    }
    return true;
  }

  function setBestScore(id, score) {
    if (!isGameId(id)) return { best: 0, isNewBest: false };
    const value = Math.max(0, Math.floor(Number(score) || 0));
    const previous = bestScores[id] || 0;
    const isNewBest = value > previous;
    if (isNewBest) {
      bestScores = { ...bestScores, [id]: value };
      saveBestScores(bestScores);
    }
    return { best: bestScores[id] || previous, isNewBest };
  }

  function getBest(id) {
    return bestScores[id] || 0;
  }

  function getState() {
    const ids = visibleIds();
    return {
      view,
      libraryView: view,
      viewLabel: VIEW_LABELS[view],
      selectedIndex: selectedId ? ids.indexOf(selectedId) : -1,
      selectedGameId: selectedId,
      selectedId,
      visibleIds: ids,
      columns: getColumns(),
      favorites: [...favorites],
      recent: [...recent],
      bestScores: { ...bestScores },
    };
  }

  function getSelectedId() {
    return selectedId;
  }

  function launchSelected() {
    if (!selectedId || !isGameId(selectedId)) return false;
    const id = selectedId;
    sound("launch");
    try {
      onLaunch?.(id);
    } catch (error) {
      console.warn("[arcade] launch failed", error);
    }
    return true;
  }

  renderTabs();
  renderGrid();

  return {
    getState,
    getSelectedId,
    getBest,
    selectId,
    selectIndex,
    moveSelection,
    setView,
    cycleView,
    backToAll,
    homeTop,
    toggleFavorite,
    addRecent,
    setBestScore,
    launchSelected,
    renderAll() {
      renderTabs();
      renderGrid();
    },
  };
}
