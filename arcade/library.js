// Retro Arcade library UI: cartridge grid, views (All/Favorites/Recently
// Played), selected detail panel, local persistence, and controller-friendly
// selection helpers. The shell owns global input and calls the helpers below.
import {
  ARCADE_GAME_IDS,
  ARCADE_GAMES,
  ARCADE_LIBRARY,
} from "../shared/arcade-games.js";
import { renderCover } from "./covers.js";
import { renderPromptStrip, profilePrompts } from "./prompts.js";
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

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatScore(score) {
  return Number.isFinite(Number(score)) ? String(Math.max(0, Math.floor(Number(score)))) : "0";
}

export function createLibrary({ onLaunch, onSound, isLocked, onLocked } = {}) {
  const grid = document.getElementById("library-grid");
  const empty = document.getElementById("library-empty");
  const detail = document.getElementById("library-detail");
  const tabsEl = document.getElementById("library-tabs");
  const promptsEl = document.getElementById("library-prompts");
  const gridWrap = document.getElementById("library-grid-wrap");
  const libraryView = document.getElementById("library-view");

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

  function visibleIds() {
    if (view === "favorites") return favorites.filter(isGameId);
    if (view === "recent") return recent.filter(isGameId);
    return [...ARCADE_GAME_IDS];
  }

  function getColumns() {
    if (!grid) return 4;
    try {
      const template = window.getComputedStyle(grid).gridTemplateColumns;
      if (template && template !== "none") {
        const count = template.trim().split(/\s+/).filter(Boolean).length;
        if (count > 0) return count;
      }
    } catch {
      // Fall through to viewport fallback.
    }
    if (window.innerWidth <= 430) return 3;
    if (window.innerWidth <= 760) return 4;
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
          <p>Select a cartridge and press <strong>X</strong> (or the Favorite button) to keep it here.</p>
          <button type="button" class="btn btn-secondary" data-empty-action="all">Browse All Games</button>`;
      } else {
        empty.innerHTML = `
          <div class="empty-icon" aria-hidden="true">▶</div>
          <h2>Nothing played yet</h2>
          <p>Press <strong>A</strong> or Launch on any cartridge and it will appear here, newest first.</p>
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
      renderDetail();
      return;
    }
    grid.hidden = false;
    empty.hidden = true;
    empty.innerHTML = "";

    for (const id of ids) {
      const game = ARCADE_GAMES[id];
      const best = bestScores[id] || 0;
      const favorite = favorites.includes(id);
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "game-tile";
      tile.dataset.gameId = id;
      tile.setAttribute("role", "option");
      tile.setAttribute("aria-selected", id === selectedId ? "true" : "false");
      tile.setAttribute("aria-label", `${game.ldlId} ${game.title}, ${game.genre}${best ? `, best ${best}` : ""}`);
      tile.tabIndex = id === selectedId ? 0 : -1;
      tile.innerHTML = `
        <div class="tile-cover-wrap">
          <canvas class="tile-cover" width="96" height="120" aria-hidden="true"></canvas>
          <span class="tile-fav-badge${favorite ? " active" : ""}" aria-hidden="true">${favorite ? "★" : "☆"}</span>
          <span class="tile-genre genre-${escapeHtml(game.genre.toLowerCase())}">${escapeHtml(game.genre)}</span>
        </div>
        <div class="tile-meta">
          <span class="tile-ldl">${escapeHtml(game.ldlId)}</span>
          <span class="tile-title">${escapeHtml(game.title)}</span>
          <span class="tile-best">${best > 0 ? `BEST ${formatScore(best)}` : "NO SCORE YET"}</span>
        </div>`;
      tile.classList.toggle("selected", id === selectedId);
      tile.classList.toggle("is-favorite", favorite);
      renderCover(tile.querySelector("canvas"), id);
      tile.addEventListener("click", () => {
        tile.blur();
        if (rejectIfLocked()) return;
        selectId(id);
      });
      tile.addEventListener("dblclick", () => {
        if (rejectIfLocked()) return;
        selectId(id);
        launchSelected();
      });
      grid.appendChild(tile);
      tileRefs.set(id, tile);
    }
    if (gridWrap) gridWrap.scrollTop = previousScroll;
    updateSelectionClasses();
    renderDetail();
  }

  function renderDetail() {
    if (!detail) return;
    const id = selectedId;
    const game = id && isGameId(id) ? ARCADE_GAMES[id] : null;
    if (!game) {
      detail.innerHTML = `
        <div class="detail-empty">
          <span class="detail-kicker">CARTRIDGE SLOT</span>
          <h2>${view === "favorites" ? "Build your favorites" : "Pick a cartridge"}</h2>
          <p>${view === "favorites"
            ? "Press X on any game to add it here. Your favorites stay saved in this browser."
            : "Play a game and it will show up in Recently Played. Every cartridge is one quick round."}</p>
          <button type="button" class="btn btn-primary" data-detail-action="all">Browse All Games</button>
        </div>`;
      return;
    }
    const best = bestScores[id] || 0;
    const favorite = favorites.includes(id);
    const prompts = profilePrompts(game.controller);
    const promptHtml = prompts
      .map(
        (prompt) =>
          `<span class="prompt-chip"><kbd class="prompt-key">${escapeHtml(prompt.key)}</kbd><span class="prompt-label">${escapeHtml(prompt.label)}</span></span>`,
      )
      .join("");
    const isRecent = recent.includes(id);
    detail.innerHTML = `
      <div class="detail-top">
        <div class="detail-cover-shell">
          <canvas id="detail-cover" class="detail-cover" width="96" height="120" aria-label="${escapeHtml(game.title)} cartridge cover"></canvas>
        </div>
        <div class="detail-heading">
          <span class="detail-kicker">${escapeHtml(game.ldlId)} · ${escapeHtml(game.genre)}</span>
          <h2 class="detail-title">${escapeHtml(game.title)}</h2>
          <p class="detail-tagline">${escapeHtml(game.tagline)}</p>
          <div class="detail-tags">
            <span class="genre-pill genre-${escapeHtml(game.genre.toLowerCase())}">${escapeHtml(game.genre)}</span>
            ${isRecent ? '<span class="recent-pill">RECENTLY PLAYED</span>' : ""}
          </div>
        </div>
      </div>
      <p class="detail-description">${escapeHtml(game.description)}</p>
      <div class="detail-best-row">
        <div class="detail-best">
          <span class="best-label">BEST SCORE</span>
          <strong class="best-value">${best > 0 ? formatScore(best) : "—"}</strong>
        </div>
        <div class="detail-best-note">${best > 0 ? "Saved on this device" : "No score yet — set the first one"}</div>
      </div>
      <div class="detail-controls">
        <span class="controls-label">CONTROLS</span>
        <div class="detail-prompts">${promptHtml}</div>
        <p class="detail-hint">${escapeHtml(game.controller.hint)}</p>
      </div>
      <div class="detail-actions">
        <button type="button" class="btn btn-primary btn-launch" data-detail-action="launch">
          <span class="btn-launch-icon" aria-hidden="true">▶</span> Launch ${escapeHtml(game.title)}
        </button>
        <button type="button" class="btn btn-favorite${favorite ? " active" : ""}" data-detail-action="favorite" aria-pressed="${favorite ? "true" : "false"}">
          <span aria-hidden="true">${favorite ? "★" : "☆"}</span> ${favorite ? "Favorited" : "Favorite"}
        </button>
      </div>`;
    const cover = detail.querySelector("#detail-cover");
    renderCover(cover, id);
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
    renderDetail();
    if (changed) {
      if (detail) detail.scrollTop = 0;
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
    if (detail) detail.scrollTop = 0;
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
    if (detail) detail.scrollTop = 0;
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
    } else {
      renderDetail();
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
      renderGrid();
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

  function handleDetailClick(event) {
    const target = event.target instanceof Element ? event.target.closest("[data-detail-action]") : null;
    if (!target) return;
    event.preventDefault();
    const action = target.dataset.detailAction;
    if (typeof target.blur === "function") target.blur();
    if (rejectIfLocked()) return;
    if (action === "launch") {
      launchSelected();
    } else if (action === "favorite") {
      toggleFavorite(selectedId);
    } else if (action === "all") {
      setView("all");
      sound("view");
    }
  }

  if (detail) detail.addEventListener("click", handleDetailClick);
  if (promptsEl) renderPromptStrip(promptsEl, ARCADE_LIBRARY.controller);

  renderTabs();
  renderGrid();
  if (typeof window !== "undefined") {
    window.addEventListener("resize", () => {
      // Keep detail metadata fresh if the column count changes while browsing.
      if (view !== "all") renderTabs();
    });
  }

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
