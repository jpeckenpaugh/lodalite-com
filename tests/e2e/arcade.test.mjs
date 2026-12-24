// End-to-end coverage for the Retro Arcade console shell, its 20 original
// cartridges, persistent Wire session, controller profiles/Home control, and
// library/game lifecycle against the real local Worker and static server.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { GAMES } from "../../shared/games.js";
import { ARCADE_GAME_IDS, ARCADE_GAMES } from "../../shared/arcade-games.js";
import {
  BITS,
  CONTROLLER_BASE,
  LANDSCAPE,
  STATIC_BASE,
  WIRE_HTTP,
  WIRE_WS,
  assertNoErrors,
  centerOf,
  controllerLocationFromPairing,
  controllerState,
  controllerUrl,
  findChromium,
  getControllerToken,
  newControllerContext,
  openPairingOverlay,
  quickTapButton,
  reopenControllerWithToken,
  touchEnd,
  touchStart,
  waitControllerButtons,
  waitControllerGamepad,
  waitDisplayDisconnected,
  waitDisplayPaired,
  waitDisplayReconnected,
  watchPage,
} from "./game-helpers.mjs";

const ALL_BUTTONS = ["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT"];
const STORAGE_KEYS = {
  favorites: "lodalite.arcade.v1.favorites",
  recent: "lodalite.arcade.v1.recent",
  best: "lodalite.arcade.v1.best",
};

let browser;

before(async () => {
  const executablePath = findChromium();
  if (!executablePath) {
    throw new Error(
      "No Chromium executable found. Set CHROMIUM_PATH to a Chrome/Chromium binary.",
    );
  }
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--autoplay-policy=no-user-gesture-required",
    ],
  });
});

after(async () => {
  await browser?.close();
});

function arcadeUrl({ game, seed, extra = {} } = {}) {
  const params = new URLSearchParams({
    wire: WIRE_WS,
    controllerBase: CONTROLLER_BASE,
    test: "1",
    ...extra,
  });
  if (game) params.set("game", game);
  if (seed !== undefined && seed !== null) params.set("seed", String(seed));
  return `${STATIC_BASE}/arcade/?${params.toString()}`;
}

function arcadeState(page) {
  return page.evaluate(() => window.__ARCADE_TEST__.getState());
}

async function waitArcade(page, predicate, arg, timeout = 5000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

async function waitArcadeLibrary(page) {
  await waitArcade(
    page,
    () => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(s && s.view === "library" && document.querySelectorAll(".game-tile").length === 20);
    },
    null,
    10000,
  );
}

async function waitGameOpen(page, gameId, timeout = 6000) {
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(s && s.view === "game" && s.currentGameId === id);
    },
    gameId,
    timeout,
  );
}

async function waitControllerProfile(controller, gameId, timeout = 5000) {
  await controller.waitForFunction(
    (id) => window.__CONTROLLER_TEST__?.getState?.().game === id,
    gameId,
    { timeout },
  );
}

async function launchViaController(display, controller, cdp, gameId) {
  const page = display.page;
  await page.evaluate((id) => window.__ARCADE_TEST__.selectGame(id), gameId);
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, gameId);
  await waitControllerProfile(controller, gameId);
}

async function canvasInfo(page) {
  return page.evaluate(() => {
    const c = document.getElementById("game-canvas");
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    const style = getComputedStyle(c);
    const ctx = c.getContext("2d");
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let hash = 2166136261;
    let nonBlank = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] !== 0) nonBlank += 1;
      hash ^= data[i];
      hash = Math.imul(hash, 16777619);
      hash ^= data[i + 1];
      hash = Math.imul(hash, 16777619);
      hash ^= data[i + 2];
      hash = Math.imul(hash, 16777619);
      hash ^= data[i + 3];
      hash = Math.imul(hash, 16777619);
    }
    return {
      width: c.width,
      height: c.height,
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
      visible:
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0,
      smoothing: ctx.imageSmoothingEnabled,
      hash: hash >>> 0,
      nonBlank,
    };
  });
}

async function waitCanvasHashChange(page, previousHash, timeout = 3000) {
  await page.waitForFunction(
    (oldHash) => {
      const c = document.getElementById("game-canvas");
      if (!c) return false;
      const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let hash = 2166136261;
      for (let i = 0; i < data.length; i += 4) {
        hash ^= data[i];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 1];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 2];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 3];
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0) !== oldHash;
    },
    previousHash,
    { timeout },
  );
}

async function waitGameReaction(page, before, beforeHash, timeout = 5000) {
  await page.waitForFunction(
    ({ beforeState, oldHash }) => {
      const s = window.__ARCADE_TEST__.getState();
      if (
        s.gameState !== beforeState.gameState ||
        s.score !== beforeState.score ||
        s.lives !== beforeState.lives ||
        s.time !== beforeState.time ||
        s.label !== beforeState.label ||
        s.game?.message !== beforeState.message
      ) {
        return true;
      }
      const c = document.getElementById("game-canvas");
      if (!c) return false;
      const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let hash = 2166136261;
      for (let i = 0; i < data.length; i += 4) {
        hash ^= data[i];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 1];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 2];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 3];
        hash = Math.imul(hash, 16777619);
      }
      return (hash >>> 0) !== oldHash;
    },
    {
      beforeState: {
        gameState: before.gameState,
        score: before.score,
        lives: before.lives,
        time: before.time,
        label: before.label,
        message: before.game?.message,
      },
      oldHash: beforeHash,
    },
    { timeout },
  );
}

async function waitRemoteSeq(page, seq, timeout = 3000) {
  await waitArcade(
    page,
    (expected) => window.__ARCADE_TEST__.getState().remote.lastSeq >= expected,
    seq,
    timeout,
  );
}

async function assertControllerProfile(controller, gameId) {
  await waitControllerProfile(controller, gameId);
  const game = GAMES[gameId];
  assert.ok(game, `shared/games.js should define ${gameId}`);
  const expected = game.controller;
  const info = await controller.evaluate(() => {
    const state = window.__CONTROLLER_TEST__.getState();
    const controls = {};
    for (const el of document.querySelectorAll("#gamepad-screen [data-button]")) {
      const name = el.dataset.button;
      controls[name] = {
        hiddenAttr: el.hidden,
        visible: Boolean(el.offsetWidth || el.offsetHeight || el.getClientRects().length),
        ariaLabel: el.getAttribute("aria-label") || "",
        actionHint: el.querySelector(".action-hint")?.textContent || "",
        hasActionHint: Boolean(el.querySelector(".action-hint")),
      };
    }
    const hintEl = document.getElementById("controller-hint");
    const home = document.getElementById("home-btn");
    const homeRect = home?.getBoundingClientRect();
    return {
      state,
      controls,
      hintText: hintEl?.textContent || "",
      hintHidden: Boolean(hintEl?.hidden),
      gamepadDataset: document.getElementById("gamepad-screen")?.dataset.game || "",
      bodyGame: document.body?.dataset.game || "",
      homeVisible: Boolean(homeRect && homeRect.width > 0 && homeRect.height > 0),
    };
  });

  assert.equal(info.state.game, gameId);
  assert.equal(info.state.gameTitle, game.title);
  assert.deepEqual([...info.state.visibleButtons].sort(), [...expected.buttons].sort());
  assert.deepEqual(
    [...info.state.hiddenButtons].sort(),
    ALL_BUTTONS.filter((name) => !expected.buttons.includes(name)).sort(),
  );
  assert.deepEqual(info.state.labels, { ...expected.labels });
  assert.equal(info.state.gameHint, expected.hint);
  assert.equal(info.hintText, expected.hint);
  assert.equal(info.hintHidden, false);
  assert.equal(info.gamepadDataset, gameId);
  assert.equal(info.bodyGame, gameId);
  assert.equal(info.state.hasHomeControl, true);
  assert.equal(info.homeVisible, true, "universal Home control should stay visible");

  for (const name of ALL_BUTTONS) {
    const allowed = expected.buttons.includes(name);
    const control = info.controls[name];
    assert.ok(control, `controller should render ${name}`);
    if (allowed) {
      assert.equal(control.visible, true, `${name} should be visible for ${gameId}`);
      assert.equal(control.hiddenAttr, false, `${name} should not be hidden for ${gameId}`);
    } else {
      assert.equal(control.visible, false, `${name} should be hidden for ${gameId}`);
      assert.equal(control.hiddenAttr, true, `${name} should have hidden attr for ${gameId}`);
    }
    if (allowed && Object.prototype.hasOwnProperty.call(expected.labels, name)) {
      assert.match(
        control.ariaLabel,
        new RegExp(String(expected.labels[name]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
        `${name} aria-label should include its profile label for ${gameId}`,
      );
      if (control.hasActionHint) {
        assert.equal(
          control.actionHint,
          String(expected.labels[name]),
          `${name} visible label should match shared/games.js for ${gameId}`,
        );
      }
    }
  }
  return info;
}

async function openArcadeDisplay(t, browser, options = {}) {
  const { game, seed, trackNetwork = false, recordRequests = false } = options;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "arcade-display");
  const net = { websockets: [], sessionRequests: [], requests: [] };
  if (trackNetwork || recordRequests) {
    page.on("request", (request) => {
      const url = request.url();
      if (recordRequests) net.requests.push(url);
      if (request.method() === "POST" && /\/api\/session/.test(url)) {
        net.sessionRequests.push(url);
      }
    });
  }
  if (trackNetwork) {
    page.on("websocket", (socket) => net.websockets.push(socket.url()));
  }
  await page.goto(arcadeUrl({ game, seed }), { waitUntil: "load" });
  await page.waitForFunction(
    () => Boolean(window.__ARCADE_TEST__?.getState) && Boolean(window.__LODALITE_DISPLAY_TEST__),
    null,
    { timeout: 10000 },
  );
  if (game) {
    await waitGameOpen(page, game);
  } else {
    await waitArcadeLibrary(page);
  }
  return { context, page, errors, net };
}

async function pairArcade(t, browser, options = {}) {
  const display = await openArcadeDisplay(t, browser, options);
  const info = await openPairingOverlay(display.page);
  const controllerContext = await newControllerContext(browser, t, LANDSCAPE);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "arcade-controller");
  await controller.goto(controllerLocationFromPairing(info.controllerUrl), {
    waitUntil: "load",
  });
  await controller.waitForFunction(
    () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
    null,
    { timeout: 6000 },
  );
  await Promise.all([
    display.page.waitForFunction(
      () => {
        const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
        return Boolean(
          s &&
            s.connection?.phase === "connected" &&
            s.connection.controllerConnected &&
            document.getElementById("pairingStatus")?.textContent === "Controller connected",
        );
      },
      null,
      { timeout: 6000 },
    ),
    waitControllerGamepad(controller),
  ]);
  await display.page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(!s.pairingOpen && overlay && overlay.hidden);
    },
    null,
    { timeout: 5000 },
  );
  await waitDisplayPaired(display.page);
  return {
    display,
    page: display.page,
    errors: display.errors,
    controllerContext,
    controller,
    controllerErrors,
    code: info.code,
    info,
    net: display.net,
    cdp: await controllerContext.newCDPSession(controller),
  };
}

function externalRequests(urls) {
  return urls.filter((raw) => {
    try {
      const url = new URL(raw);
      if (url.protocol !== "http:" && url.protocol !== "https:") return false;
      return !["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname);
    } catch {
      return false;
    }
  });
}

// ---------------------------------------------------------------------------
// Library, entry point, covers, and offline guard
// ---------------------------------------------------------------------------

test("arcade library: root Retro Arcade entry, 20 distinct cartridge covers, titles, tabs, and no external requests", { timeout: 45_000 }, async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "arcade-root");
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));

  await page.goto(`${STATIC_BASE}/`, { waitUntil: "load" });
  const entry = page.locator('a.arcade-entry[href="/arcade/"]');
  await entry.waitFor({ state: "visible" });
  assert.match((await entry.textContent()) || "", /RETRO ARCADE/i);
  assert.equal(await page.locator("a.game-card").count(), 10, "classic lobby cards stay intact");

  await Promise.all([
    page.waitForURL((url) => url.pathname === "/arcade/"),
    entry.click(),
  ]);
  await waitArcadeLibrary(page);

  const info = await page.evaluate(() => {
    const covers = Array.from(document.querySelectorAll(".game-tile")).map((tile) => {
      const canvas = tile.querySelector("canvas.tile-cover");
      const ctx = canvas.getContext("2d");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let nonBlank = 0;
      let hash = 2166136261;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] !== 0) nonBlank += 1;
        hash ^= data[i];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 1];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 2];
        hash = Math.imul(hash, 16777619);
        hash ^= data[i + 3];
        hash = Math.imul(hash, 16777619);
      }
      return {
        id: tile.dataset.gameId,
        ldl: tile.querySelector(".tile-ldl")?.textContent?.trim() || "",
        title: tile.querySelector(".tile-title")?.textContent?.trim() || "",
        width: canvas.width,
        height: canvas.height,
        nonBlank,
        hash: hash >>> 0,
        dataUrl: canvas.toDataURL(),
      };
    });
    const tabs = Array.from(document.querySelectorAll("#library-tabs [role='tab']")).map((el) => ({
      view: el.dataset.libraryView,
      label: el.querySelector(".tab-label")?.textContent?.trim() || el.textContent.trim(),
      count: el.querySelector(".tab-count")?.textContent?.trim() || "",
      ariaSelected: el.getAttribute("aria-selected"),
    }));
    return {
      covers,
      tabs,
      state: window.__ARCADE_TEST__.getState(),
      activeTag: document.activeElement?.tagName,
    };
  });

  assert.equal(info.covers.length, 20, "library should render 20 cartridge tiles");
  assert.deepEqual(
    info.covers.map((cover) => cover.id),
    [...ARCADE_GAME_IDS],
    "cartridges should render in LDL-001..LDL-020 order",
  );
  for (const cover of info.covers) {
    const meta = ARCADE_GAMES[cover.id];
    assert.ok(meta, `missing arcade metadata for ${cover.id}`);
    assert.equal(cover.title, meta.title, `${cover.id} title should match shared/arcade-games.js`);
    assert.equal(cover.ldl, meta.ldlId, `${cover.id} LDL number should match shared/arcade-games.js`);
    assert.equal(cover.width, 96);
    assert.equal(cover.height, 120);
    assert.ok(cover.nonBlank > 500, `${cover.id} cover canvas should be non-blank`);
    assert.ok(cover.dataUrl.startsWith("data:image/png"), `${cover.id} cover should serialize`);
  }
  assert.equal(
    new Set(info.covers.map((cover) => cover.hash)).size,
    20,
    "all 20 cartridge covers should draw distinct pixel art",
  );
  assert.equal(
    new Set(info.covers.map((cover) => cover.dataUrl)).size,
    20,
    "all 20 cartridge covers should have distinct data URLs",
  );
  for (const id of ARCADE_GAME_IDS) {
    assert.equal(GAMES[id]?.id, id);
    assert.equal(GAMES[id]?.title, ARCADE_GAMES[id].title);
  }

  assert.deepEqual(
    info.tabs.map((tab) => [tab.view, tab.label, tab.count]),
    [
      ["all", "All Games", "20"],
      ["favorites", "Favorites", "0"],
      ["recent", "Recently Played", "0"],
    ],
  );
  assert.equal(info.tabs[0].ariaSelected, "true");
  assert.equal(info.state.libraryView, "all");
  assert.equal(info.state.selectedId, "ldl-001");

  // Tabs are real accessible controls for pointer users too.
  await page.locator('[data-library-view="favorites"]').click();
  await waitArcade(
    page,
    () => window.__ARCADE_TEST__.getState().libraryView === "favorites",
  );
  assert.equal(await page.locator("#library-empty").isVisible(), true);
  assert.match((await page.locator("#library-empty").textContent()) || "", /No favorites yet/i);
  await page.locator('[data-library-view="all"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");

  const external = externalRequests(requests);
  assert.deepEqual(external, [], `arcade should not make external requests: ${external.join(", ")}`);
  assertNoErrors(errors);
});

// ---------------------------------------------------------------------------
// Persistent pairing/session across game launches, pause, retry, switches, Home
// ---------------------------------------------------------------------------

test("arcade session: pairing is arcade-library, launch/switch/pause/retry/Home keep one WebSocket/session and sync profiles", { timeout: 60_000 }, async (t) => {
  const arcade = await pairArcade(t, browser, { trackNetwork: true });
  const { page, controller, cdp, code, net } = arcade;
  assert.equal(arcade.info.gameId, "arcade-library");
  assert.equal((await arcadeState(page)).connection.code, code);
  await assertControllerProfile(controller, "arcade-library");
  assert.equal((await arcadeState(page)).libraryView, "all");

  // Launch LDL-001 Pulse Court with controller A.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-001");
  await assertControllerProfile(controller, "ldl-001");
  const pulse = await arcadeState(page);
  assert.equal(pulse.gameState, "playing");
  assert.equal(pulse.game.title, "Pulse Court");
  assert.equal(pulse.game.ldlId, "LDL-001");
  assert.deepEqual(pulse.recent, ["ldl-001"]);
  assert.match(pulse.label, /^PLAYER 0\s+CPU 0$/);
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Pulse Court");
  assert.equal((await page.locator("#game-ldl").textContent()).trim(), "LDL-001");
  assert.equal((await page.locator("#game-hint").textContent()).trim(), GAMES["ldl-001"].controller.hint);
  const promptKeys = await page.locator("#game-prompts .prompt-key").allTextContents();
  const promptLabels = await page.locator("#game-prompts .prompt-label").allTextContents();
  assert.deepEqual(promptKeys.map((v) => v.trim()), ["D-PAD", "A", "B", "START"]);
  assert.deepEqual(promptLabels.map((v) => v.trim()), ["Move", "Pulse", "Gate", "Pause"]);
  const pulseCanvas = await canvasInfo(page);
  assert.equal(pulseCanvas.width, 320);
  assert.equal(pulseCanvas.height, 240);
  assert.equal(pulseCanvas.visible, true);
  assert.ok(pulseCanvas.nonBlank > 1000);

  // Exercise the Pulse Court controls through the controller.
  const beforePulseInput = await canvasInfo(page);
  await quickTapButton(controller, cdp, "UP");
  await quickTapButton(controller, cdp, "A");
  await quickTapButton(controller, cdp, "B");
  await waitCanvasHashChange(page, beforePulseInput.hash, 3000);
  assert.notEqual((await canvasInfo(page)).hash, beforePulseInput.hash);

  // Pause and resume keep the same session.
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);

  // Shell retry resets state without touching the connection.
  const beforeRetry = await arcadeState(page);
  await page.evaluate(() => window.__ARCADE_TEST__.retry());
  await waitArcade(
    page,
    (previousSeed) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.gameState === "playing" && s.game.seed !== previousSeed && s.score === 0;
    },
    beforeRetry.game.seed,
  );

  // Universal Home button returns to the library and restores arcade-library.
  const beforeHome = await controllerState(controller);
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.view === "library" && s.currentGameId === null;
  });
  await assertControllerProfile(controller, "arcade-library");
  const afterHome = await controllerState(controller);
  assert.equal(afterHome.homeSendCount, beforeHome.homeSendCount + 1);
  assert.equal(afterHome.buttons, 0);
  assert.equal((await arcadeState(page)).connection.code, code);

  // Switch to another game from the library with a click + controller A.
  await page.locator('.game-tile[data-game-id="ldl-004"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-004");
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-004");
  await assertControllerProfile(controller, "ldl-004");
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Drift Sector");
  assert.equal((await page.locator("#game-ldl").textContent()).trim(), "LDL-004");
  await quickTapButton(controller, cdp, "UP");
  await quickTapButton(controller, cdp, "A");
  await page.waitForTimeout(100);
  assert.equal((await arcadeState(page)).view, "game");
  assert.equal((await arcadeState(page)).paused, false);

  // Home from a game, then Home from a non-All library view resets to All Games.
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await quickTapButton(controller, cdp, "Y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.libraryView === "all" && s.selectedId === "ldl-001";
  });
  await assertControllerProfile(controller, "arcade-library");

  // Entire sequence reused one display WebSocket and one session creation.
  assert.equal(net.sessionRequests.length, 1, "must not create another Wire session");
  assert.equal(net.websockets.length, 1, "must not open another display WebSocket");
  const finalState = await arcadeState(page);
  assert.equal(finalState.connection.code, code);
  assert.equal(finalState.connection.phase, "connected");
  assert.equal(finalState.connection.controllerConnected, true);
  const finalController = await controllerState(controller);
  assert.equal(finalController.paired, true);
  assert.equal(finalController.connected, true);
  assert.equal(finalController.tokenStored, true);

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
});

// ---------------------------------------------------------------------------
// Library controller model + localStorage persistence
// ---------------------------------------------------------------------------

test("arcade library controller: D-pad/A/X/Y/START/B, favorites/recent filter and order, localStorage persistence", { timeout: 60_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, cdp } = arcade;

  let state = await arcadeState(page);
  assert.equal(state.selectedId, "ldl-001");
  assert.equal(state.selectedIndex, 0);
  const cols = state.library.columns || 5;
  const ids = [...ARCADE_GAME_IDS];

  // D-pad navigation updates the highlighted tile and detail panel.
  await quickTapButton(controller, cdp, "RIGHT");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  assert.equal((await page.locator(".game-tile.selected").getAttribute("data-game-id")), "ldl-002");
  assert.match((await page.locator("#library-detail .detail-title").textContent()) || "", /Crystal Cascade/);

  const downId = ids[Math.min(ids.length - 1, 1 + cols)];
  await quickTapButton(controller, cdp, "DOWN");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, downId);
  await quickTapButton(controller, cdp, "UP");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  await quickTapButton(controller, cdp, "LEFT");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");

  // X toggles favorite for selected tile.
  await quickTapButton(controller, cdp, "X");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.includes("ldl-001"));
  assert.equal(
    await page.locator('.game-tile[data-game-id="ldl-001"]').evaluate((el) => el.classList.contains("is-favorite")),
    true,
  );
  assert.equal(
    await page.locator("#library-detail .btn-favorite").getAttribute("aria-pressed"),
    "true",
  );
  await quickTapButton(controller, cdp, "X");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.length === 0);
  await quickTapButton(controller, cdp, "X");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.length === 1);

  // Add a second favorite from another tile (pointer selection + X).
  await page.locator('.game-tile[data-game-id="ldl-004"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-004");
  await quickTapButton(controller, cdp, "X");
  await waitArcade(
    page,
    () => window.__ARCADE_TEST__.getState().favorites.join(",") === "ldl-001,ldl-004",
  );

  // Y cycles All -> Favorites, filtering the grid to favorite order.
  await quickTapButton(controller, cdp, "Y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  state = await arcadeState(page);
  assert.deepEqual(state.favorites, ["ldl-001", "ldl-004"]);
  assert.deepEqual(state.library.visibleIds, ["ldl-001", "ldl-004"]);
  assert.deepEqual(
    await page.locator(".game-tile").evaluateAll((els) => els.map((el) => el.dataset.gameId)),
    ["ldl-001", "ldl-004"],
  );
  assert.equal(await page.locator('[data-library-view="favorites"]').getAttribute("aria-selected"), "true");

  // B returns to All Games.
  await quickTapButton(controller, cdp, "B");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");
  assert.equal((await arcadeState(page)).library.visibleIds.length, 20);

  // Launch two games to populate Recently Played (newest first).
  await page.locator('.game-tile[data-game-id="ldl-002"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-002");
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");

  await page.locator('.game-tile[data-game-id="ldl-001"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-001");
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");

  state = await arcadeState(page);
  assert.deepEqual(state.recent, ["ldl-001", "ldl-002"], "recent should be newest first");

  // Y cycles all -> favorites -> recent; START cycles too; B returns to all.
  await quickTapButton(controller, cdp, "Y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await quickTapButton(controller, cdp, "Y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "recent");
  state = await arcadeState(page);
  assert.deepEqual(state.library.visibleIds, ["ldl-001", "ldl-002"]);
  assert.deepEqual(
    await page.locator(".game-tile").evaluateAll((els) => els.map((el) => el.dataset.gameId)),
    ["ldl-001", "ldl-002"],
  );
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await quickTapButton(controller, cdp, "B");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");

  // localStorage carries the exact normalized lists.
  const stored = await page.evaluate(
    (keys) => ({
      favorites: JSON.parse(localStorage.getItem(keys.favorites) || "null"),
      recent: JSON.parse(localStorage.getItem(keys.recent) || "null"),
    }),
    STORAGE_KEYS,
  );
  assert.deepEqual(stored.favorites, ["ldl-001", "ldl-004"]);
  assert.deepEqual(stored.recent, ["ldl-001", "ldl-002"]);

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
  await controller.close();

  // Reload proves favorites/recent persistence through a fresh page boot.
  await page.reload({ waitUntil: "load" });
  await waitArcade(page, () => Boolean(window.__ARCADE_TEST__?.getState), null, 10000);
  await waitArcadeLibrary(page);
  state = await arcadeState(page);
  assert.deepEqual(state.favorites, ["ldl-001", "ldl-004"]);
  assert.deepEqual(state.recent, ["ldl-001", "ldl-002"]);
  assert.equal(state.libraryView, "all");
  await page.locator('[data-library-view="favorites"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  assert.deepEqual(
    await page.locator(".game-tile").evaluateAll((els) => els.map((el) => el.dataset.gameId)),
    ["ldl-001", "ldl-004"],
  );
  const tabCounts = await page.locator("#library-tabs .tab-count").allTextContents();
  assert.deepEqual(tabCounts.map((v) => v.trim()), ["20", "2", "2"]);
  assertNoErrors(arcade.errors);
});

// ---------------------------------------------------------------------------
// Marsh Crossing stage/HUD/pause/keyboard controls
// ---------------------------------------------------------------------------

test("arcade stage lifecycle: Marsh Crossing HUD/canvas/320x240 matches profile, START pause freezes, resume, B/Home, Escape/H", { timeout: 45_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, cdp, code } = arcade;
  await launchViaController(arcade.display, controller, cdp, "ldl-006");
  const profile = GAMES["ldl-006"].controller;
  await assertControllerProfile(controller, "ldl-006");

  const canvas = await canvasInfo(page);
  assert.equal(canvas.width, 320);
  assert.equal(canvas.height, 240);
  assert.equal(canvas.visible, true);
  assert.ok(canvas.nonBlank > 1000);
  assert.ok(Math.abs(canvas.rect.width / canvas.rect.height - 4 / 3) < 0.08, "canvas should keep 4:3 aspect");
  assert.equal(canvas.smoothing, false, "pixel rendering should disable image smoothing");

  const state = await arcadeState(page);
  assert.equal(state.gameState, "playing");
  assert.equal(state.lives, 3);
  assert.ok(state.time > 50 && state.time <= 60, `unexpected marsh time ${state.time}`);
  assert.equal(state.label, "CROSSINGS 0/3");

  const hud = await page.evaluate(() => ({
    title: document.getElementById("game-title")?.textContent?.trim(),
    ldl: document.getElementById("game-ldl")?.textContent?.trim(),
    score: document.getElementById("hud-score")?.textContent?.trim(),
    best: document.getElementById("hud-best")?.textContent?.trim(),
    lives: document.getElementById("hud-lives")?.textContent?.trim(),
    time: document.getElementById("hud-time")?.textContent?.trim(),
    label: document.getElementById("hud-label")?.textContent?.trim(),
    hint: document.getElementById("game-hint")?.textContent?.trim(),
    prompts: Array.from(document.querySelectorAll("#game-prompts .prompt-chip")).map((chip) => ({
      key: chip.querySelector(".prompt-key")?.textContent?.trim() || "",
      label: chip.querySelector(".prompt-label")?.textContent?.trim() || "",
    })),
  }));
  assert.equal(hud.title, "Marsh Crossing");
  assert.equal(hud.ldl, "LDL-006");
  assert.equal(hud.score, String(state.score));
  assert.equal(hud.best, String(state.best));
  assert.equal(hud.lives, String(state.lives));
  assert.equal(hud.time, String(Math.max(0, Math.ceil(state.time))));
  assert.equal(hud.label, state.label);
  assert.equal(hud.hint, profile.hint);
  assert.deepEqual(hud.prompts, [
    { key: "D-PAD", label: "Move" },
    { key: "START", label: "Pause" },
  ]);

  // Running time advances, then START pauses and freezes updates/input.
  await waitArcade(
    page,
    (previousTime) => window.__ARCADE_TEST__.getState().time < previousTime,
    state.time,
    4000,
  );
  const running = await arcadeState(page);
  assert.ok(running.time < state.time, "game time should advance while playing");

  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  assert.match((await page.locator("#pause-note").textContent()) || "", /Press START to resume/i);
  const paused = await arcadeState(page);
  assert.equal(paused.remote.held, 0);
  assert.equal(paused.remote.latched, 0);

  // Inputs while paused are ignored and the simulation stays frozen.
  await quickTapButton(controller, cdp, "UP");
  await quickTapButton(controller, cdp, "DOWN");
  await page.waitForTimeout(260);
  const pausedLater = await arcadeState(page);
  assert.equal(pausedLater.time, paused.time, "time must stay frozen while paused");
  assert.equal(pausedLater.paused, true);
  assert.equal(pausedLater.remote.held, 0);

  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  await waitArcade(
    page,
    (previousTime) => window.__ARCADE_TEST__.getState().time < previousTime,
    pausedLater.time,
    4000,
  );
  assert.ok((await arcadeState(page)).time < pausedLater.time, "resumed game should advance again");

  // START pause, then Home returns to library with library profile restored.
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(controller, "arcade-library");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);
  assert.equal((await arcadeState(page)).connection.code, code);

  // Pause overlay B (keyboard fallback X/K) also returns to library.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-006");
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  await page.keyboard.press("x");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);

  // Keyboard fallback: Escape toggles pause/resume, H returns to library.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-006");
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(controller, "arcade-library");

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
});

// ---------------------------------------------------------------------------
// Gravity Foundry result/retry/best-score persistence
// ---------------------------------------------------------------------------

test("arcade result lifecycle: Gravity Foundry hard-drop game over, result overlay, best score persistence, A/START retry fresh seed, B Home", { timeout: 70_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, cdp, code } = arcade;
  await launchViaController(arcade.display, controller, cdp, "ldl-007");
  await assertControllerProfile(controller, "ldl-007");

  assert.equal((await page.locator("#game-title").textContent()).trim(), "Gravity Foundry");
  assert.equal((await page.locator("#game-ldl").textContent()).trim(), "LDL-007");
  const initialHudLabel = (await page.locator("#hud-label").textContent()).trim();
  assert.equal(initialHudLabel, "LINES 0/8");
  assert.equal((await page.locator("#hud-time").textContent()).trim(), "0");
  const promptLabels = (await page.locator("#game-prompts .prompt-label").allTextContents()).map((v) =>
    v.trim(),
  );
  assert.deepEqual(promptLabels, ["Move", "Rotate", "Drop", "Pause"]);

  // D-pad move + A rotate are applied before hard-dropping pieces.
  await quickTapButton(controller, cdp, "LEFT");
  await quickTapButton(controller, cdp, "A");

  async function hardDropToOver() {
    for (let i = 0; i < 60; i += 1) {
      const s = await arcadeState(page);
      if (s.game.ended) break;
      const scoreBeforeDrop = s.score;
      await quickTapButton(controller, cdp, "B");
      await waitArcade(
        page,
        (previousScore) => {
          const next = window.__ARCADE_TEST__.getState();
          return next.game.ended || next.score > previousScore;
        },
        scoreBeforeDrop,
        3000,
      );
    }
    await waitArcade(page, () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.game.ended === true && s.gameState === "over";
    });
    return arcadeState(page);
  }

  const seed1 = (await arcadeState(page)).game.seed;
  const over1 = await hardDropToOver();
  assert.ok(over1.score > 0, "hard drops should earn score before topping out");
  assert.equal(over1.game.message, "Feed chute jammed!");
  assert.equal(await page.locator("#result-overlay").isVisible(), true);
  assert.match((await page.locator("#result-kicker").textContent()) || "", /ROUND OVER/i);
  assert.match((await page.locator("#result-title").textContent()) || "", /LDL-007.*Gravity Foundry/);
  assert.equal((await page.locator("#result-score").textContent()).trim(), String(over1.score));
  assert.ok(Number((await page.locator("#result-best").textContent()).trim()) >= over1.score);
  assert.equal(await page.locator("#result-newbest").isVisible(), true);

  const bestAfter1 = over1.best;
  assert.equal(bestAfter1, over1.score);
  assert.equal(over1.bestScores["ldl-007"], bestAfter1);
  const storedBest1 = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || "{}"),
    STORAGE_KEYS.best,
  );
  assert.equal(storedBest1["ldl-007"], bestAfter1);

  // A retries from the result overlay with a fresh seed and reset state.
  await quickTapButton(controller, cdp, "A");
  await waitArcade(page, (previousSeed) => {
    const s = window.__ARCADE_TEST__.getState();
    return s.game.ended === false && s.gameState === "playing" && s.game.seed !== previousSeed && s.score === 0;
  }, seed1);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  assert.equal(await page.locator("#hud-score").textContent(), "0");
  assert.equal((await arcadeState(page)).best, bestAfter1, "best should survive retry");
  const seed2 = (await arcadeState(page)).game.seed;
  assert.notEqual(seed2, seed1);

  // Play to over again, then START (not A) retries.
  const over2 = await hardDropToOver();
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, (previousSeed) => {
    const s = window.__ARCADE_TEST__.getState();
    return s.game.ended === false && s.gameState === "playing" && s.game.seed !== previousSeed && s.score === 0;
  }, seed2);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  const seed3 = (await arcadeState(page)).game.seed;
  assert.notEqual(seed3, seed2);
  assert.ok((await arcadeState(page)).best >= over2.score);

  // Play to over once more, then B returns to the library from the result screen.
  const over3 = await hardDropToOver();
  const bestBeforeHome = Math.max(over1.best, over2.best, over3.best);
  await quickTapButton(controller, cdp, "B");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(controller, "arcade-library");
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  assert.equal((await arcadeState(page)).bestScores["ldl-007"], bestBeforeHome);
  assert.equal((await arcadeState(page)).connection.code, code);

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
  await controller.close();

  // Persistence after a full display reload: library best chip + detail panel.
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(
    () => Boolean(window.__ARCADE_TEST__?.getState) && document.querySelectorAll(".game-tile").length === 20,
    null,
    { timeout: 10000 },
  );
  const reloaded = await arcadeState(page);
  assert.equal(reloaded.bestScores["ldl-007"], bestBeforeHome);
  const tileBest = (await page.locator('.game-tile[data-game-id="ldl-007"] .tile-best').textContent()).trim();
  assert.equal(tileBest, `BEST ${bestBeforeHome}`);
  await page.locator('.game-tile[data-game-id="ldl-007"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-007");
  assert.equal(
    (await page.locator("#library-detail .best-value").textContent()).trim(),
    String(bestBeforeHome),
  );
  assertNoErrors(arcade.errors);
});

// ---------------------------------------------------------------------------
// Deep links + full keyboard fallback (arrows/WASD/Z/J/X/K/Enter/Escape/H)
// ---------------------------------------------------------------------------

test("arcade deep link and keyboard fallback: ?game=ldl-001&seed=42, arrows/WASD select, Z/J=A, X/K=B, Enter start, Escape exit, H home", { timeout: 60_000 }, async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "arcade-keyboard");
  await page.goto(arcadeUrl({ game: "ldl-001", seed: 42 }), { waitUntil: "load" });
  await page.waitForFunction(
    () => Boolean(window.__ARCADE_TEST__?.getState) && Boolean(window.__LODALITE_DISPLAY_TEST__),
    null,
    { timeout: 10000 },
  );
  await waitGameOpen(page, "ldl-001");
  let state = await arcadeState(page);
  assert.equal(state.game.seed, 42, "deep-link seed should be used for the first launch");
  assert.equal(state.gameState, "playing");
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Pulse Court");
  assert.equal((await page.locator("#game-ldl").textContent()).trim(), "LDL-001");
  const deepCanvas = await canvasInfo(page);
  assert.equal(deepCanvas.width, 320);
  assert.equal(deepCanvas.height, 240);
  assert.equal(deepCanvas.visible, true);

  // H returns from the game to the library.
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await waitArcadeLibrary(page);
  state = await arcadeState(page);
  const cols = state.library.columns || 5;
  const downId = ARCADE_GAME_IDS[Math.min(19, cols)];

  // Arrows and WASD both drive library D-pad navigation.
  await page.keyboard.press("ArrowRight");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  await page.keyboard.press("ArrowLeft");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");
  await page.keyboard.press("d");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  await page.keyboard.press("a");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");
  await page.keyboard.press("ArrowDown");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, downId);
  await page.keyboard.press("ArrowUp");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");
  await page.keyboard.press("s");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, downId);
  await page.keyboard.press("w");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");

  // Enter = START cycles library views; X and K = B return to All Games.
  await page.keyboard.press("Enter");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await page.keyboard.press("x");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");
  await page.keyboard.press("Enter");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await page.keyboard.press("k");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");

  // Z = A launches selected Crystal Cascade, then Z launches the waiting ball.
  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-002"));
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  await page.keyboard.press("z");
  await waitGameOpen(page, "ldl-002");
  assert.equal((await arcadeState(page)).score, 0);
  await page.keyboard.press("z");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().score > 0, null, 5000);

  // J = A launches and plays Crystal Cascade as well.
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-002"));
  await page.keyboard.press("j");
  await waitGameOpen(page, "ldl-002");
  await page.keyboard.press("j");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().score > 0, null, 5000);

  // K = B hard-drops a Gravity Foundry piece and earns score via keyboard.
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-007"));
  await page.keyboard.press("z");
  await waitGameOpen(page, "ldl-007");
  await page.keyboard.press("k");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().score > 0);

  // Enter = START pauses/resumes Gravity Foundry; Escape also toggles pause; H homes.
  await page.keyboard.press("Enter");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  await page.keyboard.press("Enter");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  assert.equal((await arcadeState(page)).connection.phase, "idle");

  assertNoErrors(errors);
});

// ---------------------------------------------------------------------------
// Reconnect/disconnect while holding input + library reconnect gate
// ---------------------------------------------------------------------------

test("arcade reconnect: Dust Circuit held accelerate clears/pauses on disconnect, token reconnect gates A, START neutral resume, library gate too", { timeout: 70_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, controllerContext, cdp, code } = arcade;
  await launchViaController(arcade.display, controller, cdp, "ldl-019");
  await assertControllerProfile(controller, "ldl-019");
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Dust Circuit");
  assert.equal((await page.locator("#game-ldl").textContent()).trim(), "LDL-019");
  assert.match((await page.locator("#game-hint").textContent()) || "", /accelerates/i);

  // Hold RIGHT (accelerate) through the controller CDP touch input.
  const rightPoint = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  await touchStart(cdp, [rightPoint]);
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    (bit) => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & bit) !== 0,
    BITS.RIGHT,
    { timeout: 3000 },
  );
  await page.waitForTimeout(280);
  const riding = await arcadeState(page);
  assert.equal(riding.view, "game");
  assert.equal(riding.gameState, "playing");
  assert.ok(riding.remote.held & BITS.RIGHT, "held acceleration should reach display");
  const heldTime = riding.time;

  const tokenInfo = await getControllerToken(controller);
  assert.match(tokenInfo.token || "", /^[0-9a-f]{64}$/);
  await controller.close();
  await waitDisplayDisconnected(page);
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.paused === true && s.requireStart === true;
  });
  const disconnected = await arcadeState(page);
  assert.equal(disconnected.remote.held, 0, "held input must clear on disconnect");
  assert.equal(disconnected.remote.latched, 0);
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  assert.match((await page.locator("#pause-note").textContent()) || "", /Controller disconnected/i);
  await page.waitForTimeout(320);
  assert.equal((await arcadeState(page)).time, disconnected.time, "disconnect should freeze the active game");
  assert.ok(disconnected.time <= heldTime);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "arcade-library",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  await assertControllerProfile(reopened.page, "ldl-019");
  assert.equal((await arcadeState(page)).paused, true, "reconnect should keep game paused");
  assert.equal((await arcadeState(page)).requireStart, true);

  // A must not bypass requireStart; the game remains paused and frozen.
  const beforeA = await arcadeState(page);
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(260);
  const afterA = await arcadeState(page);
  assert.equal(afterA.paused, true, "A must not resume after reconnect");
  assert.equal(afterA.requireStart, true);
  assert.equal(afterA.time, beforeA.time, "A must not advance gated game");
  assert.equal((await reopened.page.evaluate(() => window.__CONTROLLER_TEST__.getState().reconnectNotice)), true);

  // START resumes with neutral input, and time advances again.
  await quickTapButton(reopened.page, reopened.cdp, "START");
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.paused === false && s.requireStart === false && s.remote.held === 0;
  });
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);
  await page.waitForTimeout(260);
  const resumed = await arcadeState(page);
  await waitArcade(
    page,
    (previousTime) => window.__ARCADE_TEST__.getState().time < previousTime,
    afterA.time,
    3000,
  );
  const resumedLater = await arcadeState(page);
  assert.ok(resumedLater.time < afterA.time, "game should advance after neutral START resume");
  assert.equal(resumedLater.remote.held, 0, "resume must not synthesize held input");
  assert.equal(resumed.remote.latched, 0);

  // Home to library, then verify the library input gate on a second reconnect.
  await quickTapButton(reopened.page, reopened.cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(reopened.page, "arcade-library");
  const libraryBefore = await arcadeState(page);
  const selectedBefore = libraryBefore.selectedId;

  const tokenInfo2 = await getControllerToken(reopened.page);
  await reopened.page.close();
  await waitDisplayDisconnected(page);
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().requireStart === true);

  const reopened2 = await reopenControllerWithToken(
    browser,
    t,
    controllerContext,
    {
      code,
      gameId: "arcade-library",
      tokenInfo: tokenInfo2,
    },
    { reload: true },
  );
  await waitDisplayReconnected(page);
  await assertControllerProfile(reopened2.page, "arcade-library");
  const gatedLibrary = await arcadeState(page);
  assert.equal(gatedLibrary.view, "library");
  assert.equal(gatedLibrary.requireStart, true);

  // A and D-pad are gated until START; first START only clears the gate.
  await quickTapButton(reopened2.page, reopened2.cdp, "A");
  await quickTapButton(reopened2.page, reopened2.cdp, "RIGHT");
  const gatedSeq = (await controllerState(reopened2.page)).seq;
  await waitRemoteSeq(page, gatedSeq, 4000);
  await page.waitForTimeout(120);
  const stillGated = await arcadeState(page);
  assert.equal(stillGated.view, "library", "A must not launch while reconnected gate is active");
  assert.equal(stillGated.selectedId, selectedBefore);
  assert.equal(stillGated.requireStart, true);

  await quickTapButton(reopened2.page, reopened2.cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().requireStart === false);
  const unlocked = await arcadeState(page);
  assert.equal(unlocked.libraryView, "all", "first START should unlock without cycling views");
  assert.equal(unlocked.selectedId, selectedBefore);

  await quickTapButton(reopened2.page, reopened2.cdp, "RIGHT");
  await waitArcade(
    page,
    (previous) => window.__ARCADE_TEST__.getState().selectedId !== previous,
    selectedBefore,
  );

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
  assertNoErrors(reopened.errors);
  assertNoErrors(reopened2.errors);
});

// ---------------------------------------------------------------------------
// Pairing overlay blocks library and game input (local + remote hook)
// ---------------------------------------------------------------------------

test("arcade pairing overlay blocks library and active-game input until closed", { timeout: 45_000 }, async (t) => {
  const display = await openArcadeDisplay(t, browser);
  const { page, errors } = display;

  async function sendRemote(seq, mask) {
    await page.evaluate(
      ({ s, m }) => window.__LODALITE_DISPLAY_TEST__.remote.input(s, m),
      { s: seq, m: mask },
    );
  }

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.pairingOpen && s.connection?.phase === "waiting" && s.connection?.socketOpen;
    },
    null,
    { timeout: 8000 },
  );
  assert.equal(await page.locator("#pairingOverlay").isVisible(), true);

  // Local keyboard is ignored while overlay is open.
  for (const key of ["ArrowRight", "x", "Enter", "a"]) {
    await page.keyboard.press(key);
  }
  // Simulated remote input is ignored too.
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.remote.connected());
  await sendRemote(1, BITS.A);
  await sendRemote(2, 0);
  await sendRemote(3, BITS.RIGHT);
  await sendRemote(4, 0);
  await sendRemote(5, BITS.X);
  await sendRemote(6, 0);
  await sendRemote(7, BITS.Y);
  await sendRemote(8, 0);
  await waitRemoteSeq(page, 8, 3000);
  await page.waitForTimeout(120);
  let state = await arcadeState(page);
  assert.equal(state.view, "library");
  assert.equal(state.libraryView, "all");
  assert.equal(state.selectedId, "ldl-001");
  assert.deepEqual(state.favorites, []);
  assert.equal(state.remote.held, 0);
  assert.equal(state.remote.latched, 0);

  // Closing the overlay allows real library input again.
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await waitArcade(page, () => !window.__ARCADE_TEST__.getState().pairingOpen);
  await sendRemote(9, BITS.A);
  await sendRemote(10, 0);
  await waitGameOpen(page, "ldl-001");

  // Reopening the overlay pauses the active game and blocks all input.
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 4000 },
  );
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  const pausedBefore = await arcadeState(page);
  await sendRemote(11, BITS.UP);
  await sendRemote(12, 0);
  await sendRemote(13, BITS.A);
  await sendRemote(14, 0);
  await sendRemote(15, BITS.B);
  await sendRemote(16, 0);
  await sendRemote(17, BITS.START);
  await sendRemote(18, 0);
  for (const key of ["ArrowUp", "z", "Enter", "Escape", "h"]) {
    await page.keyboard.press(key);
  }
  await waitRemoteSeq(page, 18, 3000);
  await page.waitForTimeout(120);
  const pausedAfter = await arcadeState(page);
  assert.equal(pausedAfter.view, "game");
  assert.equal(pausedAfter.currentGameId, "ldl-001");
  assert.equal(pausedAfter.paused, true);
  assert.equal(pausedAfter.requireStart, pausedBefore.requireStart);
  assert.equal(pausedAfter.remote.held, 0);
  assert.equal(pausedAfter.remote.latched, 0);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await waitArcade(page, () => !window.__ARCADE_TEST__.getState().pairingOpen);
  await sendRemote(19, 0);
  assert.equal((await arcadeState(page)).paused, true, "closing overlay must not auto-resume");
  assertNoErrors(errors);
});

// ---------------------------------------------------------------------------
// Controller diagnostics jitter + universal Home control
// ---------------------------------------------------------------------------

test("arcade controller diagnostics: RTT/jitter/FPS DOM and state, Home control visible and does not alter bitmask", { timeout: 45_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, cdp } = arcade;

  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(
        s &&
          s.rttMs !== null &&
          s.jitterMs !== null &&
          Number.isFinite(s.jitterMs) &&
          s.jitterMs >= 0 &&
          s.displayFps !== null &&
          Number.isFinite(s.displayFps),
      );
    },
    null,
    { timeout: 8000 },
  );
  const diagState = await controllerState(controller);
  assert.ok(Number.isFinite(diagState.rttMs) && diagState.rttMs >= 0);
  assert.ok(Number.isFinite(diagState.jitterMs) && diagState.jitterMs >= 0);
  assert.ok(Number.isFinite(diagState.inputRate) && diagState.inputRate >= 0);
  assert.ok(Number.isFinite(diagState.displayFps) && diagState.displayFps >= 0);

  await controller.locator("#diag-toggle").click();
  await controller.waitForFunction(() => window.__CONTROLLER_TEST__.getState().diagnosticsOpen === true);
  assert.equal(await controller.locator("#diag-panel").isVisible(), true);
  const diagDom = await controller.evaluate(() => ({
    text: document.getElementById("diag-panel")?.textContent || "",
    rtt: document.getElementById("diag-rtt")?.textContent?.trim() || "",
    jitter: document.getElementById("diag-jitter")?.textContent?.trim() || "",
    rate: document.getElementById("diag-rate")?.textContent?.trim() || "",
    fps: document.getElementById("diag-fps")?.textContent?.trim() || "",
  }));
  assert.match(diagDom.text, /RTT/);
  assert.match(diagDom.text, /Jitter/);
  assert.match(diagDom.text, /Input rate/);
  assert.match(diagDom.text, /Display FPS/);
  assert.match(diagDom.rtt, /^\d+ ms$/);
  assert.match(diagDom.jitter, /^\d+ ms$/);
  assert.match(diagDom.rate, /^\d+\.\d \/s$/);
  assert.match(diagDom.fps, /^\d+(\.\d+)? fps$/);

  // Home exists/visible and launches no bitmask while held; release sends home.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-001");
  await assertControllerProfile(controller, "ldl-001");
  const before = await controllerState(controller);
  assert.equal(before.hasHomeControl, true);
  assert.equal(before.homePressed, false);
  const homeBox = await controller.locator("#home-btn").boundingBox();
  assert.ok(homeBox && homeBox.width > 0 && homeBox.height > 0, "Home button should be visible");

  const homePoint = { ...(await centerOf(controller, "#home-btn")), id: 1 };
  await touchStart(cdp, [homePoint]);
  await controller.waitForFunction(() => window.__CONTROLLER_TEST__.getState().homePressed === true);
  await controller.waitForTimeout(80);
  const whileHeld = await controllerState(controller);
  assert.equal(whileHeld.buttons, 0, "Home press must not set bitmask bits");
  assert.deepEqual(whileHeld.pressed, []);
  assert.equal(whileHeld.homeSendCount, before.homeSendCount, "home sends on release");
  assert.equal((await arcadeState(page)).remote.held, 0);
  await touchEnd(cdp, []);
  await controller.waitForFunction(
    (expected) => {
      const s = window.__CONTROLLER_TEST__.getState();
      return s.homePressed === false && s.homeSendCount === expected;
    },
    before.homeSendCount + 1,
  );
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(controller, "arcade-library");
  const after = await controllerState(controller);
  assert.equal(after.buttons, 0);
  assert.deepEqual(after.pressed, []);

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
});

// ---------------------------------------------------------------------------
// All 20 cartridges launch, update, draw, and receive mapped controller input
// ---------------------------------------------------------------------------

test("arcade all 20 games: each cartridge launches with profile sync, canvas 320x240, mapped controller input, and no errors/external requests", { timeout: 120_000 }, async (t) => {
  const arcade = await pairArcade(t, browser, { recordRequests: true });
  const { page, controller, cdp, net } = arcade;

  for (let index = 0; index < ARCADE_GAME_IDS.length; index += 1) {
    const id = ARCADE_GAME_IDS[index];
    const meta = ARCADE_GAMES[id];
    // Launch through the shell's real dynamic-import path, with a distinct seed.
    await page.evaluate(
      ({ gameId, seed }) => window.__ARCADE_TEST__.launchGame(gameId, { seed }),
      { gameId: id, seed: 100 + index },
    );
    await waitArcade(
      page,
      (gameId) => {
        const s = window.__ARCADE_TEST__?.getState?.();
        return Boolean(
          s &&
            s.view === "game" &&
            s.currentGameId === gameId &&
            s.gameState &&
            ["playing", "won", "over"].includes(s.gameState) &&
            s.game.seed !== null,
        );
      },
      id,
      8000,
    );
    await assertControllerProfile(controller, id);

    const canvas = await canvasInfo(page);
    assert.equal(canvas.width, 320, `${id} canvas backing width`);
    assert.equal(canvas.height, 240, `${id} canvas backing height`);
    assert.equal(canvas.visible, true, `${id} canvas should be visible`);
    assert.ok(canvas.rect.width > 0 && canvas.rect.height > 0, `${id} canvas CSS size`);
    assert.ok(canvas.nonBlank > 500, `${id} canvas should draw a non-blank playfield`);
    assert.equal(
      (await page.locator("#game-title").textContent()).trim(),
      meta.title,
      `${id} HUD title`,
    );
    assert.equal(
      (await page.locator("#game-ldl").textContent()).trim(),
      meta.ldlId,
      `${id} HUD LDL`,
    );

    const before = await arcadeState(page);
    const beforeCanvas = await canvasInfo(page);
    const allowed = new Set(meta.controller.buttons);

    // D-pad: send all four directions (covers rotate/thrust/hop/steer layouts).
    for (const dir of ["LEFT", "RIGHT", "DOWN", "UP"]) {
      if (allowed.has(dir)) await quickTapButton(controller, cdp, dir);
    }
    if (allowed.has("A")) await quickTapButton(controller, cdp, "A");
    if (allowed.has("B")) await quickTapButton(controller, cdp, "B");
    const inputSeq = (await controllerState(controller)).seq;
    await waitRemoteSeq(page, inputSeq, 4000);
    await waitGameReaction(page, before, beforeCanvas.hash, 5000);

    const after = await arcadeState(page);
    const afterCanvas = await canvasInfo(page);
    assert.equal(after.view, "game", `${id} should stay in game view after inputs`);
    assert.equal(after.currentGameId, id);
    assert.ok(
      ["playing", "won", "over"].includes(after.gameState),
      `${id} should keep a valid state`,
    );
    const stateChanged =
      after.gameState !== before.gameState ||
      after.score !== before.score ||
      after.lives !== before.lives ||
      after.time !== before.time ||
      after.label !== before.label ||
      after.game.message !== before.game.message;
    const canvasChanged = afterCanvas.hash !== beforeCanvas.hash;
    assert.ok(
      stateChanged || canvasChanged,
      `${id} should visibly react to its mapped controller input`,
    );
  }

  // Final Home press returns to the library; no external runtime requests were made.
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(controller, "arcade-library");
  const external = externalRequests(net.requests);
  assert.deepEqual(external, [], `arcade games should make no external requests: ${external.join(", ")}`);
  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
});

// ---------------------------------------------------------------------------
// Worker relay: display -> controller game profile, controller -> display home
// ---------------------------------------------------------------------------

function openRelayClient(url, label) {
  const ws = new WebSocket(url);
  const messages = [];
  const waiters = [];
  let openState = false;
  let openError = null;
  ws.addEventListener("open", () => {
    openState = true;
  });
  ws.addEventListener("error", () => {
    if (!openState && !openError) openError = new Error(`${label}: websocket error`);
  });
  ws.addEventListener("message", (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch {
      data = event.data;
    }
    const waiter = waiters.shift();
    if (waiter) waiter({ ok: true, data });
    else messages.push(data);
  });
  ws.addEventListener("close", (event) => {
    while (waiters.length) {
      const waiter = waiters.shift();
      waiter({ ok: false, error: new Error(`${label}: closed (${event.code})`) });
    }
  });
  return {
    async open(timeout = 4000) {
      const start = Date.now();
      while (!openState) {
        if (openError) throw openError;
        if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
          throw new Error(`${label}: closed before open`);
        }
        if (Date.now() - start > timeout) throw new Error(`${label}: open timeout`);
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    },
    send(payload) {
      ws.send(JSON.stringify(payload));
    },
    next(timeout = 4000) {
      if (messages.length > 0) return Promise.resolve(messages.shift());
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(waiter);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`${label}: timed out waiting for message`));
        }, timeout);
        const waiter = (result) => {
          clearTimeout(timer);
          if (result.ok) resolve(result.data);
          else reject(result.error);
        };
        waiters.push(waiter);
      });
    },
    close() {
      try {
        ws.close();
      } catch {
        // Already closed.
      }
    },
  };
}

test("arcade worker relay: display->controller game profile frames and controller->display home frames", { timeout: 20_000 }, async () => {
  const create = await fetch(`${WIRE_HTTP}/api/session`, {
    method: "POST",
    headers: { Origin: STATIC_BASE, "Content-Type": "application/json" },
    body: JSON.stringify({ game: "arcade-library" }),
  });
  assert.equal(create.status, 200);
  const session = await create.json();
  const display = openRelayClient(
    `${WIRE_WS}/ws/display?code=${session.code}&token=${session.displayToken}`,
    "arcade-relay-display",
  );
  const controller = openRelayClient(
    `${WIRE_WS}/ws/controller?code=${session.code}`,
    "arcade-relay-controller",
  );
  try {
    await display.open();
    const waiting = await display.next();
    assert.equal(waiting.type, "waiting");
    assert.equal(waiting.code, session.code);
    assert.equal(waiting.game, "arcade-library");

    await controller.open();
    const paired = await controller.next();
    assert.equal(paired.type, "paired");
    assert.equal(paired.game, "arcade-library");
    assert.equal(paired.resumed, false);
    const connected = await display.next();
    assert.equal(connected.type, "controllerConnected");

    // Display -> controller game frame is delivered canonically.
    display.send({ type: "game", game: "ldl-007", junk: true });
    assert.deepEqual(await controller.next(), { type: "game", game: "ldl-007" });
    display.send({ type: "game", game: "arcade-library" });
    assert.deepEqual(await controller.next(), { type: "game", game: "arcade-library" });

    // Controller -> display Home frame is delivered and connection keeps working.
    controller.send({ type: "home" });
    assert.deepEqual(await display.next(), { type: "home" });
    controller.send({ type: "input", seq: 1, buttons: 0 });
    assert.deepEqual(await display.next(), { type: "input", seq: 1, buttons: 0 });
  } finally {
    controller.close();
    display.close();
  }
});
