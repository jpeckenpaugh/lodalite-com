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
  touchCancel,
  touchEnd,
  touchMove,
  touchStart,
  waitControllerButtons,
  waitControllerGamepad,
  waitDisplayDisconnected,
  waitDisplayPaired,
  waitDisplayReconnected,
  watchPage,
} from "./game-helpers.mjs";

const ALL_BUTTONS = ["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT"];
const MOBILE_PAD_SUPPORTED = ["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START"];
const ALPHA_GAME_IDS = [...ARCADE_GAME_IDS].sort((a, b) =>
  ARCADE_GAMES[a].title.localeCompare(ARCADE_GAMES[b].title, "en", { sensitivity: "base" }),
);
const MOBILE_PAD_DIRECTIONS = ["UP", "DOWN", "LEFT", "RIGHT"];
const STORAGE_KEYS = {
  favorites: "lodalite.arcade.v1.favorites",
  recent: "lodalite.arcade.v1.recent",
  best: "lodalite.arcade.v1.best",
  campaign: "lodalite.arcade.v1.campaign",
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

async function waitGameTitle(page, gameId, timeout = 6000) {
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(
        s &&
          s.view === "game" &&
          s.currentGameId === id &&
          s.gameState === "title" &&
          s.level === 1 &&
          s.levels >= 3,
      );
    },
    gameId,
    timeout,
  );
}

async function waitGamePlaying(page, gameId, timeout = 6000) {
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(
        s &&
          s.view === "game" &&
          s.currentGameId === id &&
          s.gameState === "playing" &&
          s.level === 1 &&
          s.levels >= 3 &&
          Number.isFinite(s.score) &&
          s.score >= 0,
      );
    },
    gameId,
    timeout,
  );
}

async function waitOverlayBar(page, hidden, timeout = 8000) {
  try {
    await page.waitForFunction(
      (wantHidden) => {
        const bar = document.getElementById("game-overlay-bar");
        if (!bar) return false;
        return (
          bar.getAttribute("aria-hidden") === String(wantHidden) &&
          bar.classList.contains("is-hidden") === wantHidden
        );
      },
      hidden,
      { timeout, polling: 50 },
    );
  } catch (error) {
    const snapshot = await page
      .evaluate(() => {
        const bar = document.getElementById("game-overlay-bar");
        const active = document.activeElement;
        return {
          aria: bar?.getAttribute("aria-hidden"),
          className: bar?.className,
          activeElement: active ? `${active.tagName}#${active.id}.${active.className}` : null,
          barHasFocus: Boolean(bar && active && bar.contains(active)),
          paused: window.__ARCADE_TEST__?.getState?.().paused,
          view: window.__ARCADE_TEST__?.getState?.().view,
          metaClass: document.getElementById("game-meta")?.className,
        };
      })
      .catch(() => null);
    throw new Error(
      `overlay bar did not become ${hidden ? "hidden" : "visible"} within ${timeout}ms: ${JSON.stringify(snapshot)}`,
    );
  }
}

async function waitLaunchTip(page, visible, timeout = 8000) {
  await page.waitForFunction(
    (wantVisible) => {
      const meta = document.getElementById("game-meta");
      if (!meta) return false;
      const classOk = meta.classList.contains("is-visible") === wantVisible;
      const ariaOk = meta.getAttribute("aria-hidden") === String(!wantVisible);
      if (!classOk || !ariaOk) return false;
      if (!wantVisible) return true;
      const style = getComputedStyle(meta);
      const rect = meta.getBoundingClientRect();
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0.5
      );
    },
    visible,
    { timeout, polling: 50 },
  );
}

async function waitLaunchTipFullyHidden(page, timeout = 2500) {
  await waitLaunchTip(page, false, timeout);
  await page.waitForFunction(
    () => {
      const meta = document.getElementById("game-meta");
      if (!meta) return false;
      const style = getComputedStyle(meta);
      return (
        !meta.classList.contains("is-visible") &&
        meta.getAttribute("aria-hidden") === "true" &&
        style.visibility === "hidden" &&
        Number(style.opacity) <= 0.05
      );
    },
    null,
    { timeout: 2000, polling: 50 },
  );
}

async function assertFullscreenToggle(page, selector) {
  const button = page.locator(selector);
  assert.equal(await button.isVisible(), true, `${selector} should be visible`);
  const started = await page.evaluate(() =>
    Boolean(document.fullscreenElement || document.webkitFullscreenElement),
  );
  assert.equal(started, false, "fullscreen should start inactive");
  await button.click();
  await page.waitForTimeout(300);
  const active = await page.evaluate(() =>
    Boolean(document.fullscreenElement || document.webkitFullscreenElement),
  );
  const pressed = await button.getAttribute("aria-pressed");
  if (active) {
    assert.equal(pressed, "true", "fullscreen button should report pressed while fullscreen");
    assert.match((await button.textContent()) || "", /Exit/i);
    await button.click();
    await page.waitForFunction(
      () => !document.fullscreenElement && !document.webkitFullscreenElement,
      null,
      { timeout: 3000 },
    );
    await page.waitForFunction(
      (sel) => document.querySelector(sel)?.getAttribute("aria-pressed") === "false",
      selector,
      { timeout: 2000 },
    );
  } else {
    assert.equal(pressed, "false", "unsupported/failed fullscreen should leave pressed state false");
  }
}

async function waitControllerProfile(controller, gameId, timeout = 5000) {
  await controller.waitForFunction(
    (id) => window.__CONTROLLER_TEST__?.getState?.().game === id,
    gameId,
    { timeout },
  );
}

async function launchViaController(display, controller, cdp, gameId, { startRun = true } = {}) {
  const page = display.page;
  await page.evaluate((id) => window.__ARCADE_TEST__.selectGame(id), gameId);
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, gameId);
  await waitGameTitle(page, gameId);
  await waitLaunchTipFullyHidden(page, 1500);
  await waitControllerProfile(controller, gameId);
  if (startRun) {
    await quickTapButton(controller, cdp, "START");
    await waitGamePlaying(page, gameId);
    await waitLaunchTip(page, true, 1500);
  }
}

async function waitCanvasPainted(page, minNonBlank = 500, timeout = 3000) {
  await page.waitForFunction(
    (min) => {
      const c = document.getElementById("game-canvas");
      if (!c) return false;
      const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
      let nonBlank = 0;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] !== 0) {
          nonBlank += 1;
          if (nonBlank >= min) return true;
        }
      }
      return false;
    },
    minNonBlank,
    { timeout, polling: 50 },
  );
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

function assertLogicalCanvas(info, label) {
  assert.ok(
    info.width >= 320 && info.width % 320 === 0,
    `${label}: backing width ${info.width} should be an integer multiple of 320`,
  );
  assert.equal(
    info.height,
    (info.width / 320) * 240,
    `${label}: backing height should preserve the 4:3 logical display`,
  );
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

async function openArcadeViewport(t, browser, { viewport, mobile = false, game, seed, extra = {} } = {}) {
  const context = await browser.newContext({
    viewport,
    ...(mobile ? { isMobile: true, hasTouch: true, deviceScaleFactor: 1 } : {}),
  });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(
    page,
    `arcade-${mobile ? "mobile" : "desktop"}-${viewport.width}x${viewport.height}`,
  );
  await page.goto(arcadeUrl({ game, seed, extra }), { waitUntil: "load" });
  await page.waitForFunction(
    () =>
      Boolean(window.__ARCADE_TEST__?.getState) &&
      document.querySelectorAll(".game-tile").length === 20,
    null,
    { timeout: 10000 },
  );
  if (game) {
    await waitGameOpen(page, game);
    await waitGameTitle(page, game);
  } else {
    await waitArcadeLibrary(page);
  }
  const cdp = await context.newCDPSession(page);
  return { context, page, errors, cdp };
}

function openMobileArcade(t, browser, options = {}) {
  return openArcadeViewport(t, browser, {
    viewport: { width: 390, height: 844 },
    ...options,
    mobile: true,
  });
}

function expectedMobilePadButtons(profile) {
  const allowed = new Set(["UP", "DOWN", "LEFT", "RIGHT", "START"]);
  for (const name of ["A", "B", "X", "Y"]) {
    if (profile.buttons.includes(name)) allowed.add(name);
  }
  return MOBILE_PAD_SUPPORTED.filter((name) => allowed.has(name));
}

function padButtonSelector(name) {
  return `#mobile-gamepad [data-button="${name}"]`;
}

async function padButtonPoint(page, name, id = 1) {
  const box = await page.locator(padButtonSelector(name)).boundingBox();
  assert.ok(
    box && box.width > 0 && box.height > 0,
    `expected visible mobile pad button ${name}`,
  );
  return {
    x: Math.round(box.x + box.width / 2),
    y: Math.round(box.y + box.height / 2),
    id,
  };
}

async function tapPadButton(page, cdp, name, id = 1, settle = 35) {
  const point = await padButtonPoint(page, name, id);
  await touchStart(cdp, [point]);
  if (settle) await page.waitForTimeout(settle);
  await touchEnd(cdp, []);
  if (settle) await page.waitForTimeout(settle);
  return point;
}

async function waitPadCleared(page, timeout = 2500) {
  await waitArcade(
    page,
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return (
        s.touchHeld === 0 &&
        s.inputHeld === 0 &&
        s.nativeGamepad.pressedMask === 0 &&
        s.nativeGamepad.held === 0 &&
        s.nativeGamepad.pressed.length === 0 &&
        s.remote.touchHeld === 0 &&
        s.remote.touchRawHeld === 0 &&
        s.remote.held === 0
      );
    },
    null,
    timeout,
  );
}

async function pairMobileArcade(t, browser, options = {}) {
  const display = await openMobileArcade(t, browser, options);
  const page = display.page;
  const info = await openPairingOverlay(page);
  const controllerContext = await newControllerContext(browser, t, LANDSCAPE);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "arcade-mobile-controller");
  await controller.goto(controllerLocationFromPairing(info.controllerUrl), {
    waitUntil: "load",
  });
  await controller.waitForFunction(
    () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
    null,
    { timeout: 6000 },
  );
  await Promise.all([
    page.waitForFunction(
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
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(!s?.pairingOpen && overlay && overlay.hidden);
    },
    null,
    { timeout: 5000 },
  );
  await waitDisplayPaired(page);
  return {
    display,
    page,
    errors: display.errors,
    context: display.context,
    cdp: display.cdp,
    controllerContext,
    controller,
    controllerErrors,
    code: info.code,
    info,
  };
}

function mobilePadSnapshot(page) {
  return page.evaluate(() => {
    const s = window.__ARCADE_TEST__.getState();
    const pad = document.getElementById("mobile-gamepad");
    const controls = {};
    for (const el of pad?.querySelectorAll("[data-button]") || []) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      controls[el.dataset.button] = {
        hiddenAttr: Boolean(el.hidden),
        width: r.width,
        height: r.height,
        visible:
          r.width > 0 &&
          r.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity) > 0,
        ariaLabel: el.getAttribute("aria-label") || "",
        ariaPressed: el.getAttribute("aria-pressed") || "",
        labelText: el.querySelector(".mobile-pad-label")?.textContent || "",
        keyText: el.querySelector(".mobile-pad-key")?.textContent || "",
        glyphText: el.querySelector(".mobile-pad-glyph")?.textContent || "",
        title: el.title || "",
        isPressed: el.classList.contains("is-pressed"),
      };
    }
    return {
      state: s.nativeGamepad,
      touchMode: s.touchMode,
      view: s.view,
      currentGameId: s.currentGameId,
      padHidden: Boolean(pad?.hidden),
      padVisibleAttr: pad?.dataset.visible || "",
      padLayout: pad?.dataset.layout || "",
      padAriaHidden: pad?.getAttribute("aria-hidden") || "",
      actionRowHidden: Boolean(pad?.querySelector(".mobile-action-main")?.hidden),
      extraActionRowHidden: Boolean(pad?.querySelector(".mobile-action-row-extra")?.hidden),
      controls,
    };
  });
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
  await page.waitForFunction(
    () => {
      const imgs = Array.from(document.querySelectorAll(".game-tile img.tile-cover"));
      return imgs.length === 20 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    },
    null,
    { timeout: 8000 },
  );

  const info = await page.evaluate(() => {
    const covers = Array.from(document.querySelectorAll(".game-tile")).map((tile) => {
      const img = tile.querySelector("img.tile-cover");
      let width = 0;
      let height = 0;
      let nonBlank = 0;
      let hash = 2166136261;
      let dataUrl = "";
      let src = "";
      if (img && img.complete && img.naturalWidth > 0) {
        width = img.naturalWidth;
        height = img.naturalHeight;
        src = img.getAttribute("src") || "";
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, width, height).data;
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
        dataUrl = canvas.toDataURL();
      }
      const star = tile.querySelector(".tile-favorite");
      const starRect = star?.getBoundingClientRect();
      return {
        id: tile.dataset.gameId,
        title: tile.querySelector(".tile-title")?.textContent?.trim() || "",
        tileText: tile.innerText.replace(/\s+/g, " ").trim(),
        legacyChildren: Boolean(
          tile.querySelector(".tile-ldl, .tile-genre, .tile-best, .tile-fav-badge, .tile-meta"),
        ),
        star: {
          exists: Boolean(star),
          pressed: star?.getAttribute("aria-pressed") || "",
          label: star?.getAttribute("aria-label") || "",
          icon: star?.textContent?.trim() || "",
          width: starRect?.width || 0,
          height: starRect?.height || 0,
        },
        src,
        width,
        height,
        nonBlank,
        hash: hash >>> 0,
        dataUrl,
      };
    });
    const tabs = Array.from(document.querySelectorAll("#library-tabs [role='tab']")).map((el) => ({
      view: el.dataset.libraryView,
      label: el.querySelector(".tab-label")?.textContent?.trim() || el.textContent.trim(),
      count: el.querySelector(".tab-count")?.textContent?.trim() || "",
      ariaSelected: el.getAttribute("aria-selected"),
    }));
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const allGamesLink = document.getElementById("library-all-games-link");
    const libraryFullscreen = document.getElementById("library-fullscreen-btn");
    const connect = document.getElementById("connect-controller");
    const sharedHud = document.getElementById("lodalite-hud");
    return {
      covers,
      tabs,
      state: window.__ARCADE_TEST__.getState(),
      activeTag: document.activeElement?.tagName,
      compact: {
        view: document.getElementById("arcade-app")?.dataset.view,
        heading: document.querySelectorAll(".library-heading").length,
        eyebrow: document.querySelectorAll(".eyebrow").length,
        libraryPrompts: document.querySelectorAll("#library-prompts").length,
        promptBar: document.querySelectorAll(".library-prompt-bar").length,
        promptHint: document.querySelectorAll(".library-prompt-hint").length,
        footer: document.querySelectorAll(".arcade-footer, footer").length,
        footerLegend: document.querySelectorAll(".footer-keys, .footer-brand").length,
        oldCopyVisible: /Choose your next high score|20 ORIGINAL CARTRIDGES|Keyboard: Arrows\/WASD/.test(
          document.body.innerText,
        ),
        visibleBrands: Array.from(document.querySelectorAll(".brand-cluster")).filter(visible).length,
        visibleBrandTitles: Array.from(document.querySelectorAll(".brand-title")).filter(visible).length,
        visibleBrandKickers: Array.from(document.querySelectorAll(".brand-kicker")).filter(visible).length,
        visibleBrandMarks: Array.from(document.querySelectorAll(".brand-mark")).filter(visible).length,
        allGamesHref: allGamesLink?.getAttribute("href") || "",
        allGamesVisible: visible(allGamesLink),
        allGamesText: allGamesLink?.textContent?.trim() || "",
        libraryFullscreenVisible: visible(libraryFullscreen),
        connectVisible: visible(connect),
        connectText: connect?.textContent?.trim() || "",
        tabsVisible: visible(document.getElementById("library-tabs")),
        gridVisible: visible(document.getElementById("library-grid")),
        detailExists: Boolean(document.getElementById("library-detail")),
        detailNodes: document.querySelectorAll("#library-detail, [class*='detail-']").length,
        libraryLayoutNodes: document.querySelectorAll(".library-layout").length,
        gridPanelWidth: document.querySelector(".library-grid-panel")?.getBoundingClientRect().width || 0,
        legacyTileNodes: document.querySelectorAll(
          ".tile-ldl, .tile-genre, .tile-best, .tile-fav-badge, .tile-meta",
        ).length,
        visibleText: document.body.innerText,
        sharedHudExists: Boolean(sharedHud),
        sharedHudDisplay: sharedHud ? getComputedStyle(sharedHud).display : "",
        sharedHudVisible: visible(sharedHud),
        sharedHomeVisible: visible(document.getElementById("lodalite-home-link")),
        sharedFullscreenVisible: visible(document.getElementById("lodalite-fullscreen-btn")),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      },
    };
  });

  assert.equal(info.covers.length, 20, "library should render 20 cartridge tiles");
  assert.deepEqual(
    info.covers.map((cover) => cover.id),
    ALPHA_GAME_IDS,
    "cartridges should render in alphabetical title order",
  );
  for (const cover of info.covers) {
    const meta = ARCADE_GAMES[cover.id];
    assert.ok(meta, `missing arcade metadata for ${cover.id}`);
    assert.equal(cover.title, meta.title, `${cover.id} title should match shared/arcade-games.js`);
    assert.equal(cover.src, `./screenshots/${cover.id}.png`, `${cover.id} should use its gameplay screenshot`);
    assert.equal(cover.width, 640);
    assert.equal(cover.height, 480);
    assert.ok(cover.nonBlank > 500, `${cover.id} gameplay screenshot should be non-blank`);
    assert.ok(cover.dataUrl.startsWith("data:image/png"), `${cover.id} screenshot should serialize`);
    assert.equal(cover.legacyChildren, false, `${cover.id} should not render legacy LDL/genre/best nodes`);
    assert.equal(
      /LDL-\d+|LODALITE|NO SCORE YET|\bBEST\b|\bACTION\b|\bPUZZLE\b|\bRACING\b/.test(cover.tileText),
      false,
      `${cover.id} tile should show only artwork, title, and star: ${cover.tileText}`,
    );
    assert.equal(cover.star.exists, true, `${cover.id} should have a favorite heart`);
    assert.equal(cover.star.pressed, "false", `${cover.id} heart should start unpressed`);
    assert.equal(cover.star.icon, "♡", `${cover.id} favorite heart icon`);
    assert.match(cover.star.label, new RegExp(`Add ${meta.title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} to favorites`));
    assert.ok(
      cover.star.width >= 32 && cover.star.width <= 36,
      `${cover.id} heart width ${cover.star.width} should be 32-36px`,
    );
    assert.ok(
      cover.star.height >= 32 && cover.star.height <= 36,
      `${cover.id} heart height ${cover.star.height} should be 32-36px`,
    );
  }
  assert.equal(
    new Set(info.covers.map((cover) => cover.src)).size,
    20,
    "all 20 cartridges should use distinct gameplay screenshot files",
  );
  assert.equal(
    new Set(info.covers.map((cover) => cover.hash)).size,
    20,
    "all 20 gameplay screenshots should contain distinct pixels",
  );
  assert.equal(
    new Set(info.covers.map((cover) => cover.dataUrl)).size,
    20,
    "all 20 gameplay screenshots should have distinct data URLs",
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

  // Compact library: no marketing heading/prompt bar/footer legend, one brand,
  // own header controls visible, shared HUD hidden.
  assert.equal(info.compact.view, "library");
  assert.equal(info.compact.heading, 0, "library marketing heading should be removed");
  assert.equal(info.compact.eyebrow, 0, "library eyebrow should be removed");
  assert.equal(info.compact.libraryPrompts, 0, "library prompt bar should be removed");
  assert.equal(info.compact.promptBar, 0);
  assert.equal(info.compact.promptHint, 0);
  assert.equal(info.compact.footer, 0, "library footer should be removed");
  assert.equal(info.compact.footerLegend, 0, "footer keyboard legend should be removed");
  assert.equal(info.compact.oldCopyVisible, false, "removed library copy should not render");
  assert.equal(info.compact.visibleBrands, 1, "header should show the brand exactly once");
  assert.equal(info.compact.visibleBrandTitles, 1);
  assert.equal(info.compact.visibleBrandKickers, 1);
  assert.equal(info.compact.visibleBrandMarks, 1);
  assert.equal(info.compact.allGamesHref, "/");
  assert.equal(info.compact.allGamesVisible, true);
  assert.match(info.compact.allGamesText, /All games/i);
  assert.equal(info.compact.libraryFullscreenVisible, true);
  assert.equal(info.compact.connectVisible, true);
  assert.match(info.compact.connectText, /Connect/i);
  assert.equal(info.compact.tabsVisible, true);
  assert.equal(info.compact.gridVisible, true);
  assert.equal(info.compact.detailExists, false, "library detail panel should be removed");
  assert.equal(info.compact.detailNodes, 0, "library detail nodes/classes should be removed");
  assert.equal(info.compact.libraryLayoutNodes, 0, "grid should no longer sit in a detail split layout");
  assert.ok(
    info.compact.gridPanelWidth >= info.compact.innerWidth * 0.88,
    `library grid should span full width (${info.compact.gridPanelWidth}/${info.compact.innerWidth})`,
  );
  assert.equal(info.compact.legacyTileNodes, 0);
  assert.equal(/LDL-\d+/.test(info.compact.visibleText), false, "library should not show LDL IDs");
  assert.equal(
    /NO SCORE YET|\bBEST\b/.test(info.compact.visibleText),
    false,
    "library should not show best-score text",
  );
  assert.equal(info.compact.sharedHudExists, true);
  assert.equal(info.compact.sharedHudDisplay, "none", "shared HUD should be hidden on arcade");
  assert.equal(info.compact.sharedHudVisible, false);
  assert.equal(info.compact.sharedHomeVisible, false);
  assert.equal(info.compact.sharedFullscreenVisible, false);
  assert.ok(
    info.compact.scrollWidth <= info.compact.innerWidth,
    "compact library should not overflow horizontally",
  );

  // Tabs are real accessible controls for pointer users too, with empty states.
  await page.locator('[data-library-view="favorites"]').click();
  await waitArcade(
    page,
    () => window.__ARCADE_TEST__.getState().libraryView === "favorites",
  );
  assert.equal(await page.locator("#library-empty").isVisible(), true);
  assert.match((await page.locator("#library-empty").textContent()) || "", /No favorites yet/i);
  await page.locator('[data-library-view="recent"]').click();
  await waitArcade(
    page,
    () => window.__ARCADE_TEST__.getState().libraryView === "recent",
  );
  assert.equal(await page.locator("#library-empty").isVisible(), true);
  assert.match((await page.locator("#library-empty").textContent()) || "", /Nothing played yet/i);
  await page.locator('[data-library-view="all"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");

  // Library fullscreen control toggles state cleanly (or is a graceful no-op).
  await assertFullscreenToggle(page, "#library-fullscreen-btn");

  const external = externalRequests(requests);
  assert.deepEqual(external, [], `arcade should not make external requests: ${external.join(", ")}`);

  // Header All games link navigates back to the root lobby.
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/"),
    page.locator("#library-all-games-link").click(),
  ]);
  assert.equal(await page.locator("a.game-card").count(), 10);
  assertNoErrors(errors);
});

// ---------------------------------------------------------------------------
// Game-first / compact shell layout across desktop and mobile viewports
// ---------------------------------------------------------------------------

test("arcade shell layout: full-bleed 4:3 canvas, compact library, no overflow/chrome/branding, and mobile rotate hint", { timeout: 60_000 }, async (t) => {
  const viewports = [
    { width: 1280, height: 800, minWidth: 1000, minHeight: 750, minArea: 0.8, rotateHint: false },
    { width: 1440, height: 900, minWidth: 1150, minHeight: 880, minArea: 0.8, rotateHint: false },
    { width: 1920, height: 1080, minWidth: 1400, minHeight: 1050, minArea: 0.7, fullHeight: true, rotateHint: false },
    { width: 390, height: 844, fullWidth: true, rotateHint: true },
    { width: 320, height: 568, fullWidth: true, rotateHint: true },
    { width: 844, height: 390, fullHeight: true, rotateHint: false },
  ];

  for (const vp of viewports) {
    const label = `${vp.width}x${vp.height}`;
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
    });
    t.after(() => context.close());
    try {
      const page = await context.newPage();
      const errors = watchPage(page, `arcade-layout-${label}`);
      await page.goto(arcadeUrl({}), { waitUntil: "load" });
      await waitArcadeLibrary(page);

      const library = await page.evaluate(() => {
        const visible = (el) => {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity) > 0
          );
        };
        const header = document.querySelector(".arcade-header");
        const headerRect = header?.getBoundingClientRect();
        const brand = document.querySelector(".brand-cluster");
        const brandRect = brand?.getBoundingClientRect();
        const controls = [
          document.getElementById("library-all-games-link"),
          document.getElementById("library-fullscreen-btn"),
          document.getElementById("connect-controller"),
        ];
        return {
          oldChrome: document.querySelectorAll(
            ".library-heading, .eyebrow, #library-prompts, #library-detail, .library-layout, [class*='detail-'], .tile-ldl, .tile-genre, .tile-best, .tile-fav-badge, .tile-meta, .library-prompt-bar, .library-prompt-hint, .arcade-footer, .footer-keys, .footer-brand",
          ).length,
          oldCopy: /Choose your next high score|20 ORIGINAL CARTRIDGES|Keyboard: Arrows\/WASD|LDL-\d+|NO SCORE YET/.test(
            document.body.innerText,
          ),
          visibleBrands: Array.from(document.querySelectorAll(".brand-cluster")).filter(visible).length,
          allGamesHref: document.getElementById("library-all-games-link")?.getAttribute("href") || "",
          allGamesVisible: visible(document.getElementById("library-all-games-link")),
          fullscreenVisible: visible(document.getElementById("library-fullscreen-btn")),
          connectVisible: visible(document.getElementById("connect-controller")),
          tabsVisible: visible(document.getElementById("library-tabs")),
          gridVisible: visible(document.getElementById("library-grid")),
          detailExists: Boolean(document.getElementById("library-detail")),
          gridPanelWidth: document.querySelector(".library-grid-panel")?.getBoundingClientRect().width || 0,
          tiles: document.querySelectorAll(".game-tile").length,
          stars: document.querySelectorAll(".game-tile .tile-favorite").length,
          starSizes: Array.from(document.querySelectorAll(".game-tile .tile-favorite")).map(
            (el) => {
              const rect = el.getBoundingClientRect();
              return { width: rect.width, height: rect.height };
            },
          ),
          sharedHudDisplay: getComputedStyle(document.getElementById("lodalite-hud")).display,
          headerInside:
            Boolean(headerRect) &&
            headerRect.left >= 0 &&
            headerRect.right <= window.innerWidth + 0.5 &&
            headerRect.top >= 0,
          brandInside:
            Boolean(brandRect) &&
            brandRect.left >= 0 &&
            brandRect.right <= window.innerWidth + 0.5 &&
            brandRect.width > 0,
          controlsInside: controls.every((el) => {
            const rect = el?.getBoundingClientRect();
            return (
              Boolean(rect) &&
              rect.width > 0 &&
              rect.height > 0 &&
              rect.left >= 0 &&
              rect.right <= window.innerWidth + 0.5 &&
              rect.top >= 0 &&
              rect.bottom <= window.innerHeight + 0.5
            );
          }),
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });

      assert.equal(library.oldChrome, 0, `${label} compact library should drop old chrome`);
      assert.equal(library.oldCopy, false, `${label} old library copy/legend should be gone`);
      assert.equal(library.visibleBrands, 1, `${label} header should show one brand`);
      assert.equal(library.allGamesHref, "/");
      assert.equal(library.allGamesVisible, true, `${label} All games link visible`);
      assert.equal(library.fullscreenVisible, true, `${label} library fullscreen visible`);
      assert.equal(library.connectVisible, true, `${label} connect controller visible`);
      assert.equal(library.tabsVisible, true, `${label} tabs visible`);
      assert.equal(library.gridVisible, true, `${label} grid visible`);
      assert.equal(library.detailExists, false, `${label} detail removed`);
      assert.ok(
        library.gridPanelWidth >= library.innerWidth * 0.88,
        `${label} grid should span full width (${library.gridPanelWidth}/${library.innerWidth})`,
      );
      assert.equal(library.tiles, 20);
      assert.equal(library.stars, 20, `${label} every tile should have a favorite star`);
      assert.equal(
        library.starSizes.every(
          (size) => size.width >= 32 && size.width <= 36 && size.height >= 32 && size.height <= 36,
        ),
        true,
        `${label} favorite stars should stay 32-36px`,
      );
      assert.equal(library.sharedHudDisplay, "none", `${label} shared HUD display none`);
      assert.equal(library.headerInside, true, `${label} header inside viewport`);
      assert.equal(library.brandInside, true, `${label} brand inside viewport`);
      assert.equal(library.controlsInside, true, `${label} header controls inside viewport`);
      assert.ok(
        library.scrollWidth <= library.innerWidth && library.bodyScrollWidth <= library.innerWidth,
        `${label} library should not overflow horizontally`,
      );

      // Clicking/tapping a tile launches it directly in one click to its title.
      await page.locator('.game-tile[data-game-id="ldl-001"]').click();
      await waitGameOpen(page, "ldl-001");
      await waitGameTitle(page, "ldl-001");

      const game = await page.evaluate(() => {
        const visible = (el) => {
          if (!el) return false;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            Number(style.opacity) > 0
          );
        };
        const canvas = document.getElementById("game-canvas");
        const rect = canvas.getBoundingClientRect();
        const canvasStyle = getComputedStyle(canvas);
        const bar = document.getElementById("game-overlay-bar");
        const meta = document.getElementById("game-meta");
        const metaStyle = meta ? getComputedStyle(meta) : null;
        const label = document.getElementById("hud-label");
        const livesChip = document.getElementById("hud-lives")?.closest(".stat-chip");
        const timeChip = document.getElementById("hud-time")?.closest(".stat-chip");
        const rotate = document.getElementById("rotate-hint");
        const rotateRect = rotate?.getBoundingClientRect();
        const rotateStyle = rotate ? getComputedStyle(rotate) : null;
        const fitW = Math.min(window.innerWidth, (window.innerHeight * 4) / 3);
        const fitH = fitW * 3 / 4;
        const state = window.__ARCADE_TEST__.getState();
        const stats = bar?.querySelector(".game-stats") || bar;
        return {
          appView: document.getElementById("arcade-app")?.dataset.view,
          bodyPlaying: document.body.classList.contains("arcade-playing"),
          gameState: state.gameState,
          level: state.level,
          levels: state.levels,
          levelChipHidden: Boolean(document.getElementById("hud-level-slot")?.hidden),
          pauseBtnVisible: Boolean(
            document.getElementById("game-pause-btn") &&
              document.getElementById("game-pause-btn").getBoundingClientRect().width > 0,
          ),
          statsVisible: visible(document.querySelector("#game-overlay-bar .game-stats")),
          canvasDisplay: canvasStyle.display,
          canvasVisibility: canvasStyle.visibility,
          canvasRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
          expectedFit: { width: fitW, height: fitH },
          viewport: { width: window.innerWidth, height: window.innerHeight },
          barVisible: visible(bar),
          headerVisible: visible(document.querySelector(".arcade-header")),
          footerVisible: Array.from(document.querySelectorAll(".arcade-footer, footer")).some(visible),
          bezelDecorVisible: Array.from(document.querySelectorAll(".bezeltop, .bezel-bottom")).some(visible),
          legacyHudVisible: Array.from(
            document.querySelectorAll(".game-hud-row, .game-quick-actions"),
          ).some(visible),
          barHasPromptStrip: Boolean(
            bar?.querySelector(".prompt-strip, #game-meta, #game-prompts, #game-hint"),
          ),
          metaTransientCss:
            metaStyle?.position === "absolute" && metaStyle?.pointerEvents === "none",
          metaVisible: visible(meta),
          metaClass: meta?.className || "",
          metaAria: meta?.getAttribute("aria-hidden"),
          metaPromptChips: meta?.querySelectorAll("#game-prompts .prompt-chip").length || 0,
          brandVisible: Array.from(
            document.querySelectorAll(".brand-cluster, .brand-title, .brand-kicker, .brand-mark"),
          ).filter(visible).length,
          sharedHudDisplay: getComputedStyle(document.getElementById("lodalite-hud")).display,
          gameLdlExists: Boolean(document.getElementById("game-ldl")),
          visibleTextHasLdl: /LDL-\d+/.test(document.body.innerText),
          labelText: label?.textContent?.trim() || "",
          stateLabel: state.label,
          labelVisible: visible(label),
          labelHiddenWrapper: Boolean(label?.closest("[hidden]")),
          livesHidden: Boolean(livesChip?.hidden),
          livesText: document.getElementById("hud-lives")?.textContent || "",
          timeHidden: Boolean(timeChip?.hidden),
          timeText: document.getElementById("hud-time")?.textContent || "",
          visibleStatsText: visible(stats)
            ? stats.innerText.replace(/\s+/g, " ").trim()
            : "",
          rotateDisplay: rotateStyle?.display || "",
          rotateVisible: visible(rotate),
          rotateText: rotate?.textContent?.trim() || "",
          rotateRect: rotateRect
            ? {
                x: rotateRect.x,
                y: rotateRect.y,
                width: rotateRect.width,
                height: rotateRect.height,
              }
            : null,
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          innerWidth: window.innerWidth,
        };
      });

      assert.equal(game.appView, "game", `${label} app data-view=game`);
      assert.equal(game.bodyPlaying, true, `${label} body playing class`);
      assert.equal(game.gameState, "title", `${label} tile launch should show the title screen`);
      assert.equal(game.level, 1, `${label} title starts at level 1`);
      assert.ok(game.levels >= 3, `${label} title reports at least 3 levels`);
      assert.equal(game.levelChipHidden, true, `${label} level chip hidden on title`);
      assert.equal(game.pauseBtnVisible, false, `${label} pause button hidden on title`);
      assert.equal(game.statsVisible, false, `${label} stat chips hidden on title`);
      assert.equal(game.canvasDisplay, "block");
      assert.equal(game.canvasVisibility, "visible");
      assert.ok(game.canvasRect.width > 0 && game.canvasRect.height > 0, `${label} canvas visible`);
      assert.ok(
        Math.abs(game.canvasRect.width - game.expectedFit.width) <= 2 &&
          Math.abs(game.canvasRect.height - game.expectedFit.height) <= 2,
        `${label} canvas should be the largest 4:3 fit (got ${game.canvasRect.width}x${game.canvasRect.height}, expected ${game.expectedFit.width}x${game.expectedFit.height})`,
      );
      assert.ok(
        Math.abs(game.canvasRect.width / game.canvasRect.height - 4 / 3) < 0.02,
        `${label} canvas 4:3 aspect`,
      );
      assert.ok(
        game.canvasRect.x >= -1 &&
          game.canvasRect.y >= -1 &&
          game.canvasRect.x + game.canvasRect.width <= game.viewport.width + 1 &&
          game.canvasRect.y + game.canvasRect.height <= game.viewport.height + 1,
        `${label} canvas fits inside viewport`,
      );
      if (vp.minWidth) {
        assert.ok(game.canvasRect.width >= vp.minWidth, `${label} canvas width >= ${vp.minWidth}`);
        assert.ok(game.canvasRect.height >= vp.minHeight, `${label} canvas height >= ${vp.minHeight}`);
        assert.ok(
          (game.canvasRect.width * game.canvasRect.height) /
            (game.viewport.width * game.viewport.height) >= vp.minArea,
          `${label} canvas fills most of the viewport`,
        );
      }
      if (vp.fullWidth) {
        assert.ok(
          game.canvasRect.width >= game.viewport.width - 1,
          `${label} portrait canvas should fill viewport width`,
        );
      }
      if (vp.fullHeight) {
        assert.ok(
          game.canvasRect.height >= game.viewport.height - 1,
          `${label} canvas should fill viewport height`,
        );
      }
      assert.equal(game.headerVisible, false, `${label} header hidden in game`);
      assert.equal(game.footerVisible, false, `${label} footer hidden in game`);
      assert.equal(game.bezelDecorVisible, false, `${label} bezel decor hidden in game`);
      assert.equal(game.legacyHudVisible, false, `${label} legacy HUD row hidden`);
      assert.equal(game.barHasPromptStrip, false, `${label} bar should not hold prompts`);
      assert.equal(game.metaTransientCss, true, `${label} launch tip should be transient CSS`);
      assert.equal(game.metaVisible, false, `${label} launch tip hidden on title`);
      assert.equal(game.metaClass.includes("is-visible"), false, `${label} title tip no visible class`);
      assert.equal(game.metaAria, "true", `${label} title tip aria-hidden`);
      assert.ok(game.metaPromptChips > 0, `${label} staged prompt chips remain in DOM`);
      assert.equal(game.brandVisible, 0, `${label} no branding in game view`);
      assert.equal(game.sharedHudDisplay, "none", `${label} shared HUD hidden`);
      assert.equal(game.gameLdlExists, false, `${label} game LDL node removed`);
      assert.equal(game.visibleTextHasLdl, false, `${label} game view should not show LDL IDs`);
      assert.equal(game.barVisible, true, `${label} overlay bar should be visible on launch`);
      assert.equal(game.labelText, game.stateLabel, `${label} hidden HUD label text updates`);
      assert.equal(game.labelVisible, false, `${label} HUD label not visible`);
      assert.equal(game.labelHiddenWrapper, true, `${label} HUD label hidden wrapper`);
      assert.equal(game.livesHidden, true, `${label} lives chip hidden on title`);
      assert.equal(game.timeHidden, true, `${label} time chip hidden on title`);
      assert.equal(
        /[—–]/.test(game.livesText + game.timeText),
        false,
        `${label} no placeholder dashes in hidden stat chips`,
      );
      assert.equal(/[—–]/.test(game.visibleStatsText), false, `${label} no placeholder dashes`);
      assert.equal(/LIVES|TIME/.test(game.visibleStatsText), false, `${label} stat chips hidden on title`);
      assert.ok(
        game.scrollWidth <= game.innerWidth && game.bodyScrollWidth <= game.innerWidth,
        `${label} game should not overflow horizontally`,
      );

      if (vp.rotateHint) {
        assert.equal(game.rotateVisible, true, `${label} rotate hint should be visible`);
        assert.match(game.rotateText, /Rotate or go fullscreen/i);
        assert.ok(game.rotateRect && game.rotateRect.width > 0 && game.rotateRect.height > 0);
        assert.ok(
          game.rotateRect.x >= 0 &&
            game.rotateRect.y >= 0 &&
            game.rotateRect.x + game.rotateRect.width <= game.viewport.width + 0.5 &&
            game.rotateRect.y + game.rotateRect.height <= game.viewport.height + 0.5,
          `${label} rotate hint stays inside viewport`,
        );
      } else {
        assert.equal(game.rotateVisible, false, `${label} rotate hint hidden`);
        assert.equal(game.rotateDisplay, "none", `${label} rotate hint display none`);
      }

      if (vp.width === 1280) {
        // Overlay-bar connection button opens the pairing overlay with own chrome text.
        await page.locator("#game-connect-btn").click();
        await page.waitForFunction(
          () => {
            const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
            const overlay = document.getElementById("pairingOverlay");
            return Boolean(s && s.pairingOpen && overlay && !overlay.hidden);
          },
          null,
          { timeout: 6000 },
        );
        await page.waitForFunction(
          () =>
            document.getElementById("game-connect-btn")?.dataset.state === "pairing" &&
            document.getElementById("game-connection-text")?.textContent === "Pairing…",
          null,
          { timeout: 3000 },
        );
        assert.equal(await page.locator("#pairingOverlay").isVisible(), true);
        await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
        await page.waitForFunction(
          () => !window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
          null,
          { timeout: 3000 },
        );
      }

      assertNoErrors(errors);
    } finally {
      await context.close();
    }
  }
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

  // Launch LDL-001 Pulse Court with controller A: launch always opens the
  // cartridge title screen first.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-001");
  await waitGameTitle(page, "ldl-001");
  await assertControllerProfile(controller, "ldl-001");
  await waitCanvasPainted(page, 500, 3000);
  const pulseTitle = await arcadeState(page);
  assert.equal(pulseTitle.gameState, "title");
  assert.equal(pulseTitle.game.title, "Pulse Court");
  assert.equal(pulseTitle.game.ldlId, "LDL-001");
  assert.deepEqual(pulseTitle.recent, ["ldl-001"]);
  assert.equal(pulseTitle.level, 1);
  assert.ok(pulseTitle.levels >= 3, "title reports at least 3 levels");
  assert.equal(pulseTitle.score, 0);
  const titleChrome = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    return {
      statsVisible: visible(document.querySelector("#game-overlay-bar .game-stats")),
      levelVisible: visible(document.getElementById("hud-level-slot")),
      pauseVisible: visible(document.getElementById("game-pause-btn")),
      pauseOverlayVisible: visible(document.getElementById("pause-overlay")),
      resultOverlayVisible: visible(document.getElementById("result-overlay")),
      barVisible: visible(document.getElementById("game-overlay-bar")),
      metaVisible: visible(document.getElementById("game-meta")),
      metaClass: document.getElementById("game-meta")?.className || "",
      metaAria: document.getElementById("game-meta")?.getAttribute("aria-hidden"),
      metaPromptCount: document.querySelectorAll("#game-meta #game-prompts .prompt-chip").length,
    };
  });
  assert.equal(titleChrome.statsVisible, false, "stat chips hidden on title");
  assert.equal(titleChrome.levelVisible, false, "level chip hidden on title");
  assert.equal(titleChrome.pauseVisible, false, "pause button hidden on title");
  assert.equal(titleChrome.pauseOverlayVisible, false, "no pause overlay on title");
  assert.equal(titleChrome.resultOverlayVisible, false, "no result overlay on title");
  assert.equal(titleChrome.barVisible, true, "title still shows the transient bar");
  assert.equal(titleChrome.metaVisible, false, "launch tip hidden on title");
  assert.equal(titleChrome.metaClass.includes("is-visible"), false, "title tip has no visible class");
  assert.equal(titleChrome.metaAria, "true", "title tip marked aria-hidden");
  assert.ok(titleChrome.metaPromptCount > 0, "prompt DOM stays staged for later tip display");

  // Pausing on the title is rejected; START confirms the title and starts play.
  assert.equal(await page.evaluate(() => window.__ARCADE_TEST__.pause()), false);
  assert.equal((await arcadeState(page)).paused, false, "title must ignore pause");
  await quickTapButton(controller, cdp, "START");
  await waitGamePlaying(page, "ldl-001");
  await waitLaunchTip(page, true, 1500);
  const pulse = await arcadeState(page);
  assert.equal(pulse.gameState, "playing");
  assert.equal(pulse.game.title, "Pulse Court");
  assert.equal(pulse.game.ldlId, "LDL-001");
  assert.deepEqual(pulse.recent, ["ldl-001"]);
  assert.equal(pulse.level, 1);
  assert.ok(pulse.levels >= 3);
  assert.equal(typeof pulse.label, "string");
  assert.ok(pulse.label.length > 0, "playing state should expose a meaningful label");
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Pulse Court");
  assert.equal(await page.locator("#game-ldl").count(), 0, "game LDL badge should be removed");
  assert.equal((await page.locator("#game-hint").textContent()).trim(), GAMES["ldl-001"].controller.hint);
  const promptKeys = await page.locator("#game-prompts .prompt-key").allTextContents();
  const promptLabels = await page.locator("#game-prompts .prompt-label").allTextContents();
  assert.deepEqual(promptKeys.map((v) => v.trim()), ["D-PAD", "A", "B", "X", "Y", "START"]);
  assert.deepEqual(promptLabels.map((v) => v.trim()), ["Move", "Pulse", "Gate", "Charge", "Focus", "Pause"]);
  const pulseCanvas = await canvasInfo(page);
  assertLogicalCanvas(pulseCanvas, "Pulse Court");
  assert.equal(pulseCanvas.visible, true);
  assert.ok(pulseCanvas.nonBlank > 1000);

  // Game-first chrome: full-bleed 4:3 canvas, single transient overlay bar,
  // no persistent library chrome, no visible duplicate status/label.
  await page.waitForFunction(
    () => {
      const text = document.getElementById("game-connection-text");
      const button = document.getElementById("game-connect-btn");
      return text?.textContent === "Connected" && button?.dataset.state === "connected";
    },
    null,
    { timeout: 3000 },
  );
  await waitLaunchTip(page, true, 1500);
  const shell = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const bar = document.getElementById("game-overlay-bar");
    const meta = document.getElementById("game-meta");
    const canvas = document.getElementById("game-canvas");
    const rect = canvas.getBoundingClientRect();
    const label = document.getElementById("hud-label");
    const livesChip = document.getElementById("hud-lives")?.closest(".stat-chip");
    const timeChip = document.getElementById("hud-time")?.closest(".stat-chip");
    const levelChip = document.getElementById("hud-level")?.closest(".stat-chip");
    const stageBezel = document.querySelector(".stage-bezel");
    const bezelStyle = stageBezel ? getComputedStyle(stageBezel) : null;
    return {
      appView: document.getElementById("arcade-app")?.dataset.view,
      bodyPlaying: document.body.classList.contains("arcade-playing"),
      barVisible: visible(bar),
      barAria: bar?.getAttribute("aria-hidden"),
      barClass: bar?.className || "",
      barContains: {
        home: Boolean(bar?.contains(document.getElementById("game-home-btn"))),
        title: Boolean(bar?.contains(document.getElementById("game-title"))),
        score: Boolean(bar?.contains(document.getElementById("hud-score"))),
        best: Boolean(bar?.contains(document.getElementById("hud-best"))),
        connect: Boolean(bar?.contains(document.getElementById("game-connect-btn"))),
        fullscreen: Boolean(bar?.contains(document.getElementById("game-fullscreen-btn"))),
        pause: Boolean(bar?.contains(document.getElementById("game-pause-btn"))),
        meta: Boolean(bar?.contains(meta)),
      },
      legacyLdl: Boolean(document.getElementById("game-ldl")),
      visibleText: document.body.innerText,
      barText: bar?.innerText.replace(/\s+/g, " ").trim() || "",
      headerVisible: visible(document.querySelector(".arcade-header")),
      footerVisible: Array.from(document.querySelectorAll(".arcade-footer, footer")).some(visible),
      bezelDecorVisible: Array.from(document.querySelectorAll(".bezeltop, .bezel-bottom")).some(visible),
      bezelBackground: bezelStyle?.backgroundColor || "",
      bezelBorder: bezelStyle?.borderTopWidth || "",
      bezelShadow: bezelStyle?.boxShadow || "",
      bezelPadding: bezelStyle?.padding || "",
      legacyHudVisible: Array.from(document.querySelectorAll(".game-hud-row, .game-quick-actions")).some(
        visible,
      ),
      barHasPromptStrip: Boolean(bar?.querySelector(".prompt-strip, #game-meta, #game-prompts, #game-hint")),
      metaVisible: visible(meta),
      metaClass: meta?.className || "",
      metaAria: meta?.getAttribute("aria-hidden"),
      metaPromptCount: meta?.querySelectorAll("#game-prompts .prompt-chip").length || 0,
      metaHint: document.getElementById("game-hint")?.textContent?.trim() || "",
      metaPosition: meta ? getComputedStyle(meta).position : "",
      metaPointerEvents: meta ? getComputedStyle(meta).pointerEvents : "",
      hudLabelText: label?.textContent?.trim() || "",
      hudLabelVisible: visible(label),
      hudLabelHiddenWrapper: Boolean(label?.closest("[hidden]")),
      legacyLabelChips: Array.from(document.querySelectorAll(".stat-chip-label")).filter(visible).length,
      levelHidden: Boolean(levelChip?.hidden),
      levelText: document.getElementById("hud-level")?.textContent || "",
      levelVisible: visible(levelChip),
      livesHidden: Boolean(livesChip?.hidden),
      livesText: document.getElementById("hud-lives")?.textContent || "",
      livesVisible: visible(livesChip),
      timeHidden: Boolean(timeChip?.hidden),
      timeText: document.getElementById("hud-time")?.textContent || "",
      timeVisible: visible(timeChip),
      pauseBtnVisible: visible(document.getElementById("game-pause-btn")),
      statsVisible: visible(document.querySelector("#game-overlay-bar .game-stats")),
      visibleStatText: Array.from(document.querySelectorAll("#game-overlay-bar .stat-chip"))
        .filter(visible)
        .map((el) => el.innerText.replace(/\s+/g, " ").trim()),
      score: document.getElementById("hud-score")?.textContent?.trim() || "",
      best: document.getElementById("hud-best")?.textContent?.trim() || "",
      live: window.__ARCADE_TEST__.getState(),
      canvasRect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      viewport: { width: window.innerWidth, height: window.innerHeight },
      brandVisible: Array.from(
        document.querySelectorAll(".brand-cluster, .brand-title, .brand-kicker, .brand-mark"),
      ).filter(visible).length,
      sharedHudDisplay: getComputedStyle(document.getElementById("lodalite-hud")).display,
    };
  });

  assert.equal(shell.appView, "game");
  assert.equal(shell.bodyPlaying, true);
  assert.equal(shell.barVisible, true, "overlay bar should be visible on launch");
  assert.equal(shell.barAria, "false");
  assert.equal(shell.barClass.includes("is-hidden"), false);
  for (const [name, present] of Object.entries(shell.barContains)) {
    assert.equal(present, name !== "meta", `overlay bar containment mismatch for ${name}`);
  }
  assert.equal(shell.legacyLdl, false, "game overlay should not include an LDL badge");
  assert.equal(/LDL-\d+/.test(shell.visibleText), false, "game view should not show LDL IDs");
  assert.equal(/LDL-\d+/.test(shell.barText), false, "overlay bar should show title only");
  assert.equal(shell.barText.includes("—"), false, "bar should not show em-dash placeholders");
  assert.equal(shell.barText.includes(shell.live.label), false, "status label should be hidden in the bar");
  assert.equal(shell.headerVisible, false, "game mode should hide the library header");
  assert.equal(shell.footerVisible, false, "game mode should hide the footer");
  assert.equal(shell.bezelDecorVisible, false, "game mode should hide bezel decorations");
  assert.match(shell.bezelBackground, /rgba\(0, 0, 0, 0\)|transparent/);
  assert.equal(shell.bezelBorder, "0px");
  assert.equal(shell.bezelShadow, "none");
  assert.equal(shell.bezelPadding, "0px");
  assert.equal(shell.legacyHudVisible, false, "legacy HUD row/quick actions should be gone");
  assert.equal(shell.barHasPromptStrip, false, "prompts/hint should live outside the persistent bar");
  assert.equal(shell.metaVisible, true, "launch tip visible after START confirms title");
  assert.match(shell.metaClass, /is-visible/);
  assert.equal(shell.metaAria, "false");
  assert.equal(shell.metaPromptCount, 6);
  assert.equal(shell.metaHint, GAMES["ldl-001"].controller.hint);
  assert.equal(shell.metaPosition, "absolute");
  assert.equal(shell.metaPointerEvents, "none");
  assert.equal(shell.hudLabelText, shell.live.label);
  assert.equal(shell.hudLabelVisible, false, "#hud-label should stay hidden");
  assert.equal(shell.hudLabelHiddenWrapper, true);
  assert.equal(shell.legacyLabelChips, 0, "no duplicate visible status chip");
  const liveHasLives = Number.isFinite(shell.live.lives);
  const liveHasTime = Number.isFinite(shell.live.time);
  assert.equal(shell.statsVisible, true, "stat chips show once playing");
  assert.equal(shell.pauseBtnVisible, true, "pause button shows once playing");
  assert.equal(shell.levelHidden, false, "level chip shows once playing");
  assert.equal(shell.levelVisible, true, "level chip visible once playing");
  assert.equal(
    shell.levelText,
    shell.live.world != null && shell.live.stage != null
      ? `${shell.live.world}-${shell.live.stage}`
      : `${shell.live.level}/${shell.live.levels}`,
    "level chip text",
  );
  assert.equal(shell.livesHidden, !liveHasLives, "lives chip hidden only when absent");
  assert.equal(shell.livesVisible, liveHasLives, "lives chip visible when present");
  assert.equal(
    shell.livesText,
    liveHasLives ? String(Math.max(0, Math.floor(shell.live.lives))) : "",
    "lives chip text with no placeholder",
  );
  assert.equal(shell.timeHidden, !liveHasTime, "time chip hidden only when absent");
  assert.equal(shell.timeVisible, liveHasTime, "time chip visible when present");
  assert.equal(
    shell.timeText,
    liveHasTime ? String(Math.max(0, Math.ceil(shell.live.time))) : "",
    "time chip text with no placeholder",
  );
  const shellWorldStage =
    shell.live.world != null && shell.live.stage != null
      ? `WORLD ${shell.live.world}-${shell.live.stage}`
      : `LEVEL ${shell.live.level}/${shell.live.levels}`;
  assert.ok(
    shell.visibleStatText.some((text) => text.includes(shellWorldStage)),
    `visible stats should include stage chip: ${shell.visibleStatText.join(" | ")}`,
  );
  assert.equal(shell.visibleStatText.some((text) => /—|–/.test(text)), false);
  assert.equal(shell.score, String(shell.live.score));
  assert.equal(shell.best, String(shell.live.best));
  assert.ok(shell.canvasRect.width >= 1000, "canvas width should fill available 4:3 width");
  assert.ok(shell.canvasRect.height >= 750, "canvas height should fill available 4:3 height");
  assert.ok(
    Math.abs(shell.canvasRect.width / shell.canvasRect.height - 4 / 3) < 0.02,
    "canvas should keep exact 4:3 aspect",
  );
  assert.ok(
    (shell.canvasRect.width * shell.canvasRect.height) / (1280 * 800) >= 0.8,
    "canvas should cover most of the desktop viewport",
  );
  assert.equal(shell.brandVisible, 0, "game mode should not repeat branding");
  assert.equal(shell.sharedHudDisplay, "none");

  // Exercise the Pulse Court controls through the controller.
  const beforePulseInput = await canvasInfo(page);
  await quickTapButton(controller, cdp, "UP");
  await quickTapButton(controller, cdp, "A");
  await quickTapButton(controller, cdp, "B");
  await waitCanvasHashChange(page, beforePulseInput.hash, 3000);
  assert.notEqual((await canvasInfo(page)).hash, beforePulseInput.hash);

  // Pause and resume keep the same session; the pause overlay carries the
  // controls/hint/keyboard legend/All games link that left the persistent HUD.
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  const pauseChrome = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const bar = document.getElementById("game-overlay-bar");
    const meta = document.getElementById("game-meta");
    return {
      controls: visible(document.getElementById("pause-controls")),
      prompts: visible(document.getElementById("pause-prompts")),
      promptKeys: Array.from(document.querySelectorAll("#pause-prompts .prompt-key")).map(
        (el) => el.textContent.trim(),
      ),
      promptLabels: Array.from(document.querySelectorAll("#pause-prompts .prompt-label")).map(
        (el) => el.textContent.trim(),
      ),
      hint: visible(document.getElementById("pause-hint")),
      hintText: document.getElementById("pause-hint")?.textContent?.trim() || "",
      keys: visible(document.getElementById("pause-keys")),
      keysText: document.getElementById("pause-keys")?.textContent?.trim() || "",
      allGamesVisible: visible(document.getElementById("pause-all-games-link")),
      allGamesHref: document.getElementById("pause-all-games-link")?.getAttribute("href") || "",
      allGamesText: document.getElementById("pause-all-games-link")?.textContent?.trim() || "",
      resumeVisible: visible(document.getElementById("pause-resume-btn")),
      homeVisible: visible(document.getElementById("pause-home-btn")),
      barHidden: bar?.classList.contains("is-hidden"),
      barAria: bar?.getAttribute("aria-hidden"),
      metaActive:
        meta?.classList.contains("is-visible") === true &&
        meta?.getAttribute("aria-hidden") === "false",
      pauseButtonText: document.getElementById("game-pause-btn")?.textContent?.trim() || "",
    };
  });
  assert.equal(pauseChrome.controls, true);
  assert.equal(pauseChrome.prompts, true);
  assert.deepEqual(pauseChrome.promptKeys, ["D-PAD", "A", "B", "X", "Y", "START"]);
  assert.deepEqual(pauseChrome.promptLabels, ["Move", "Pulse", "Gate", "Charge", "Focus", "Pause"]);
  assert.equal(pauseChrome.hint, true);
  assert.equal(pauseChrome.hintText, GAMES["ldl-001"].controller.hint);
  assert.equal(pauseChrome.keys, true);
  assert.match(pauseChrome.keysText, /Keyboard:/);
  assert.match(pauseChrome.keysText, /Enter = Start/);
  assert.equal(pauseChrome.allGamesVisible, true);
  assert.equal(pauseChrome.allGamesHref, "/");
  assert.match(pauseChrome.allGamesText, /All games/i);
  assert.equal(pauseChrome.resumeVisible, true);
  assert.equal(pauseChrome.homeVisible, true);
  assert.equal(pauseChrome.barHidden, false, "overlay bar should remain visible while paused");
  assert.equal(pauseChrome.barAria, "false");
  assert.equal(pauseChrome.metaActive, false, "launch tip should hide while paused");
  assert.equal(pauseChrome.pauseButtonText, "Resume");
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);
  assert.equal((await page.locator("#game-pause-btn").textContent()).trim(), "Pause");

  // Shell retry resets state without touching the connection.
  const beforeRetry = await arcadeState(page);
  await page.evaluate(() => window.__ARCADE_TEST__.retry());
  await waitArcade(
    page,
    (previousSeed) => {
      const s = window.__ARCADE_TEST__.getState();
      return (
        s.gameState === "playing" &&
        s.game.seed !== previousSeed &&
        s.score === 0 &&
        s.level === 1 &&
        s.levels >= 3
      );
    },
    beforeRetry.game.seed,
  );
  assert.equal((await page.locator("#result-overlay").isVisible()), false);
  await waitLaunchTip(page, true, 1500);

  // Universal Home button returns to the library and restores arcade-library.
  const beforeHome = await controllerState(controller);
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.view === "library" && s.currentGameId === null;
  });
  await assertControllerProfile(controller, "arcade-library");
  assert.equal(await page.locator(".arcade-header").isVisible(), true, "header returns in library");
  const afterHome = await controllerState(controller);
  assert.equal(afterHome.homeSendCount, beforeHome.homeSendCount + 1);
  assert.equal(afterHome.buttons, 0);
  assert.equal((await arcadeState(page)).connection.code, code);

  // Switch to another game from the library with a single direct tile click.
  await page.locator('.game-tile[data-game-id="ldl-004"]').click();
  await waitGameOpen(page, "ldl-004");
  await waitGameTitle(page, "ldl-004");
  await assertControllerProfile(controller, "ldl-004");
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Drift Sector");
  assert.equal(await page.locator("#game-ldl").count(), 0);
  assert.equal((await arcadeState(page)).gameState, "title");
  await waitLaunchTipFullyHidden(page, 1500);
  await quickTapButton(controller, cdp, "START");
  await waitGamePlaying(page, "ldl-004");
  await quickTapButton(controller, cdp, "UP");
  await quickTapButton(controller, cdp, "A");
  await page.waitForTimeout(100);
  assert.equal((await arcadeState(page)).view, "game");
  assert.equal((await arcadeState(page)).gameState, "playing");
  assert.equal((await arcadeState(page)).paused, false);

  // Home from a game, then Home from a non-All library view resets to All Games.
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await assertControllerProfile(controller, "arcade-library");
  await quickTapButton(controller, cdp, "Y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.libraryView === "all" && s.selectedId === id;
    },
    ALPHA_GAME_IDS[0],
  );
  await assertControllerProfile(controller, "arcade-library");

  // Entire sequence reused one display WebSocket and one session creation.
  assert.equal(net.sessionRequests.length, 1, "must not create another Wire session");
  assert.equal(
    net.websockets.filter((url) => /\/ws\/display/.test(url)).length,
    1,
    "must not open another display WebSocket",
  );
  assert.ok(
    net.websockets.filter((url) => /\/ws\/lobby/.test(url)).length <= 1,
    "display maintains at most one lobby WebSocket",
  );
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
// Transient launch tip and auto-hiding overlay bar
// ---------------------------------------------------------------------------

test("arcade game chrome: launch tip fades ~5s, overlay bar auto-hides ~4s, reappears on mouse/key/touch/focus input, and stays visible while paused", { timeout: 70_000 }, async (t) => {
  const display = await openArcadeDisplay(t, browser);
  const { page, errors } = display;
  await page.evaluate(() => window.__ARCADE_TEST__.launchGame("ldl-013", { seed: 11 }));
  await waitGameOpen(page, "ldl-013");
  await waitGameTitle(page, "ldl-013");
  assert.equal((await arcadeState(page)).gameState, "title", "launch starts on title");
  assert.equal(await page.locator("#game-pause-btn").isVisible(), false, "pause button hidden on title");
  await waitLaunchTipFullyHidden(page, 1500);
  assert.equal(await page.locator("#game-meta").isVisible(), false, "launch tip hidden on title");
  await page.waitForTimeout(300);
  await waitLaunchTipFullyHidden(page, 500);

  // Enter confirms the title and starts the run; the tip appears only now.
  await page.evaluate(() => document.activeElement?.blur?.());
  await page.keyboard.press("Enter");
  await waitGamePlaying(page, "ldl-013");
  const startedAt = Date.now();
  await waitLaunchTip(page, true, 1500);
  const initialTip = await page.evaluate(() => {
    const meta = document.getElementById("game-meta");
    const bar = document.getElementById("game-overlay-bar");
    return {
      metaContainsPrompts: Boolean(meta?.querySelector("#game-prompts .prompt-chip")),
      metaHint: document.getElementById("game-hint")?.textContent?.trim() || "",
      promptKeys: Array.from(document.querySelectorAll("#game-prompts .prompt-key")).map((el) =>
        el.textContent.trim(),
      ),
      promptLabels: Array.from(document.querySelectorAll("#game-prompts .prompt-label")).map((el) =>
        el.textContent.trim(),
      ),
      barContainsMeta: Boolean(bar?.contains(meta)),
      barAria: bar?.getAttribute("aria-hidden"),
      barHidden: bar?.classList.contains("is-hidden"),
    };
  });
  assert.equal(initialTip.metaContainsPrompts, true);
  assert.equal(initialTip.metaHint, GAMES["ldl-013"].controller.hint);
  assert.deepEqual(initialTip.promptKeys, ["D-PAD", "A", "B", "START"]);
  assert.deepEqual(initialTip.promptLabels, ["Move", "Trim", "Pin", "Pause"]);
  assert.equal(initialTip.barContainsMeta, false, "launch tip is not part of the overlay bar");
  assert.equal(initialTip.barAria, "false");
  assert.equal(initialTip.barHidden, false);

  await waitOverlayBar(page, true, 6500);
  const barHideMs = Date.now() - startedAt;
  assert.ok(
    barHideMs >= 2500 && barHideMs <= 6500,
    `overlay bar should auto-hide around 4s (observed ${barHideMs}ms)`,
  );
  await waitLaunchTip(page, false, 3500);
  const tipHideMs = Date.now() - startedAt;
  assert.ok(
    tipHideMs >= 3000 && tipHideMs <= 7500,
    `launch tip should fade around 4.5s after start (observed ${tipHideMs}ms)`,
  );
  await page.waitForFunction(
    () => {
      const meta = document.getElementById("game-meta");
      if (!meta) return false;
      const style = getComputedStyle(meta);
      return (
        !meta.classList.contains("is-visible") &&
        meta.getAttribute("aria-hidden") === "true" &&
        (style.visibility === "hidden" || Number(style.opacity) <= 0.05)
      );
    },
    null,
    { timeout: 2000, polling: 50 },
  );

  async function revealWith(label, action) {
    await waitOverlayBar(page, true, 6500);
    await action();
    await waitOverlayBar(page, false, 2500);
    await page.waitForFunction(
      () => Number(getComputedStyle(document.getElementById("game-overlay-bar")).opacity) > 0.9,
      null,
      { timeout: 2000, polling: 50 },
    );
    const state = await page.evaluate(() => {
      const bar = document.getElementById("game-overlay-bar");
      return {
        aria: bar?.getAttribute("aria-hidden"),
        hidden: bar?.classList.contains("is-hidden"),
        opacity: Number(getComputedStyle(bar).opacity),
      };
    });
    assert.equal(state.aria, "false", `${label} should reveal the overlay bar`);
    assert.equal(state.hidden, false, `${label} should clear is-hidden`);
    assert.ok(state.opacity > 0.9, `${label} should fade the bar in`);
  }

  await revealWith("pointermove", async () => {
    await page.mouse.move(40, 60);
    await page.mouse.move(220, 180);
  });
  await revealWith("pointerdown", async () => {
    await page.mouse.click(640, 400);
  });
  await revealWith("touchstart", async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("touchstart")));
  });
  await revealWith("keydown", async () => {
    await page.keyboard.press("Shift");
  });

  // Focus inside the bar reveals and pins it; blur lets the hide timer restart.
  await waitOverlayBar(page, true, 6500);
  await page.evaluate(() => document.getElementById("game-home-btn")?.focus());
  await waitOverlayBar(page, false, 2500);
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "game-home-btn",
    "bar control should receive focus",
  );
  await page.waitForTimeout(200);
  assert.equal(
    await page.locator("#game-overlay-bar").getAttribute("aria-hidden"),
    "false",
    "focus inside bar keeps it visible",
  );
  await page.evaluate(() => document.activeElement?.blur());
  await waitOverlayBar(page, true, 6500);

  // Fullscreen button exists and toggles state cleanly.
  await page.mouse.move(300, 300);
  await waitOverlayBar(page, false, 2500);
  await assertFullscreenToggle(page, "#game-fullscreen-btn");
  await page.locator("#game-pause-btn").waitFor({ state: "visible", timeout: 2000 });

  // Pausing keeps the bar persistently visible past the auto-hide delay.
  await page.mouse.move(320, 320);
  await waitOverlayBar(page, false, 2000);
  await page.locator("#game-pause-btn").click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  assert.equal((await page.locator("#game-pause-btn").textContent()).trim(), "Resume");
  await page.waitForTimeout(4300);
  const pausedChrome = await page.evaluate(() => {
    const bar = document.getElementById("game-overlay-bar");
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    return {
      paused: window.__ARCADE_TEST__.getState().paused,
      barHidden: bar?.classList.contains("is-hidden"),
      barAria: bar?.getAttribute("aria-hidden"),
      barOpacity: Number(getComputedStyle(bar).opacity),
      pauseOverlay: visible(document.getElementById("pause-overlay")),
      pauseControls: visible(document.getElementById("pause-controls")),
      pausePrompts: visible(document.getElementById("pause-prompts")),
      pauseHint: visible(document.getElementById("pause-hint")),
      pauseKeys: visible(document.getElementById("pause-keys")),
      pauseLink: visible(document.getElementById("pause-all-games-link")),
    };
  });
  assert.equal(pausedChrome.paused, true);
  assert.equal(pausedChrome.barHidden, false, "pause should pin the overlay bar");
  assert.equal(pausedChrome.barAria, "false");
  assert.ok(pausedChrome.barOpacity > 0.9);
  assert.equal(pausedChrome.pauseOverlay, true);
  assert.equal(pausedChrome.pauseControls, true);
  assert.equal(pausedChrome.pausePrompts, true);
  assert.equal(pausedChrome.pauseHint, true);
  assert.equal(pausedChrome.pauseKeys, true);
  assert.equal(pausedChrome.pauseLink, true);

  // Overlay Resume and Library buttons work with the bar pinned.
  await page.locator("#pause-resume-btn").click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  await page.mouse.move(340, 340);
  await waitOverlayBar(page, false, 2000);
  await page.locator("#game-home-btn").click();
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.view === "library" && s.currentGameId === null;
  });
  assert.equal(await page.locator(".arcade-header").isVisible(), true);
  assert.equal(
    await page.evaluate(() => getComputedStyle(document.getElementById("lodalite-hud")).display),
    "none",
  );

  assertNoErrors(errors);
});

// Paired controllers send a neutral input frame every 100ms (protocol
// heartbeat). These heartbeats must not count as player activity in the shell,
// otherwise the auto-hiding overlay bar can never hide during a paired game.
test("arcade paired controller: neutral input heartbeats should not pin the overlay bar, and a real button press should reveal it", { timeout: 40_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, cdp } = arcade;
  await launchViaController(arcade.display, controller, cdp, "ldl-013");
  await waitLaunchTip(page, true, 1500);

  const hid = await page
    .waitForFunction(
      () => {
        const bar = document.getElementById("game-overlay-bar");
        return Boolean(
          bar &&
            bar.getAttribute("aria-hidden") === "true" &&
            bar.classList.contains("is-hidden"),
        );
      },
      null,
      { timeout: 6500, polling: 50 },
    )
    .then(() => true)
    .catch(() => false);
  assert.equal(
    hid,
    true,
    "paired controller heartbeats must not keep the overlay bar pinned; expected auto-hide ~4s after start",
  );

  await quickTapButton(controller, cdp, "UP");
  await waitOverlayBar(page, false, 2500);
  assert.equal(await page.locator("#game-overlay-bar").getAttribute("aria-hidden"), "false");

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
  assert.equal(state.selectedIndex, ALPHA_GAME_IDS.indexOf("ldl-001"));
  const cols = state.library.columns || 5;
  const ids = ALPHA_GAME_IDS;
  const startIdx = ids.indexOf("ldl-001");
  const rightId = ids[startIdx + 1];

  // D-pad navigation updates the highlighted tile (no detail panel).
  await quickTapButton(controller, cdp, "RIGHT");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, rightId);
  assert.equal((await page.locator(".game-tile.selected").getAttribute("data-game-id")), rightId);
  assert.equal(
    (await page.locator(`.game-tile[data-game-id="${rightId}"] .tile-title`).textContent()).trim(),
    ARCADE_GAMES[rightId].title,
  );
  assert.equal(await page.locator("#library-detail").count(), 0);

  await quickTapButton(controller, cdp, "LEFT");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");
  const upId = ids[Math.max(0, startIdx - cols)];
  await quickTapButton(controller, cdp, "UP");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, upId);
  await quickTapButton(controller, cdp, "DOWN");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");

  // X toggles favorite for selected tile.
  await quickTapButton(controller, cdp, "X");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.includes("ldl-001"));
  const star001 = page.locator('.game-tile[data-game-id="ldl-001"] .tile-favorite');
  assert.equal(
    await page.locator('.game-tile[data-game-id="ldl-001"]').evaluate((el) => el.classList.contains("is-favorite")),
    true,
  );
  assert.equal(await star001.getAttribute("aria-pressed"), "true");
  assert.equal((await star001.textContent()).trim(), "♥");
  assert.match((await star001.getAttribute("aria-label")) || "", /Remove Crystal|Remove Pulse/i);
  await quickTapButton(controller, cdp, "X");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.length === 0);
  await quickTapButton(controller, cdp, "X");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.length === 1);

  // Clicking the star adds a second favorite and selects its tile without launching.
  await page.locator('.game-tile[data-game-id="ldl-004"] .tile-favorite').click();
  await waitArcade(
    page,
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.favorites.join(",") === "ldl-001,ldl-004" && s.selectedId === "ldl-004";
    },
  );
  assert.equal((await arcadeState(page)).view, "library", "star click must not launch a game");

  // Y cycles All -> Favorites, filtering the grid to favorite order.
  await quickTapButton(controller, cdp, "Y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  state = await arcadeState(page);
  assert.deepEqual(state.favorites, ["ldl-001", "ldl-004"]);
  assert.deepEqual(state.library.visibleIds, ["ldl-004", "ldl-001"]);
  assert.deepEqual(
    await page.locator(".game-tile").evaluateAll((els) => els.map((el) => el.dataset.gameId)),
    ["ldl-004", "ldl-001"],
  );
  assert.equal(await page.locator('[data-library-view="favorites"]').getAttribute("aria-selected"), "true");

  // B returns to All Games.
  await quickTapButton(controller, cdp, "B");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");
  assert.equal((await arcadeState(page)).library.visibleIds.length, 20);

  // Launch two games to populate Recently Played (newest first): pointer click
  // launches immediately; controller A still launches the selected tile.
  await page.locator('.game-tile[data-game-id="ldl-002"]').click();
  await waitGameOpen(page, "ldl-002");
  await quickTapButton(controller, cdp, "#home-btn");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");

  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-001"));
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
  const starStateAfterReload = await page.locator(".game-tile").evaluateAll((tiles) =>
    Object.fromEntries(
      tiles.map((tile) => [
        tile.dataset.gameId,
        tile.querySelector(".tile-favorite")?.getAttribute("aria-pressed") || "",
      ]),
    ),
  );
  assert.equal(starStateAfterReload["ldl-001"], "true", "favorite state should survive reload");
  assert.equal(starStateAfterReload["ldl-004"], "true", "second favorite should survive reload");
  assert.equal(starStateAfterReload["ldl-002"], "false");
  await page.locator('[data-library-view="favorites"]').click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  assert.deepEqual(
    await page.locator(".game-tile").evaluateAll((els) => els.map((el) => el.dataset.gameId)),
    ["ldl-004", "ldl-001"],
  );
  const tabCounts = await page.locator("#library-tabs .tab-count").allTextContents();
  assert.deepEqual(tabCounts.map((v) => v.trim()), ["20", "2", "2"]);
  assertNoErrors(arcade.errors);
});

// ---------------------------------------------------------------------------
// Wave 3.5 tiers: tile progress stars/Ascend, favorite hearts, leaderboard modal
// ---------------------------------------------------------------------------

test("arcade tiers library: progress stars/Ascend badges, favorite hearts, leaderboard local/online modal, player name persistence", { timeout: 60_000 }, async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "arcade-tiers");
  const leaderboardRequests = [];
  await page.route("**/api/leaderboard*", async (route) => {
    const request = route.request();
    leaderboardRequests.push({
      method: request.method(),
      url: request.url(),
      postData: request.postData(),
    });
    if (request.method() === "POST") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        entries: [
          { name: "ACE", gameId: "ldl-001", tier: "pro", cycle: 3, score: 1234, time: 42 },
          { name: "BEE", gameId: "ldl-004", tier: "ascend", cycle: 6, score: 777, time: null },
        ],
      }),
    });
  });
  await page.goto(arcadeUrl({}), { waitUntil: "load" });
  await waitArcadeLibrary(page);
  await page.evaluate(() => {
    localStorage.setItem(
      "lodalite.arcade.v1.progress",
      JSON.stringify({
        "ldl-001": {
          cleared: ["easy", "medium", "pro"],
          highestAscend: 5,
          bestByTier: {
            easy: { score: 100, time: 12 },
            pro: { score: 321, time: null },
          },
        },
        "ldl-002": { cleared: ["easy"], highestAscend: 0, bestByTier: {} },
      }),
    );
  });
  await page.reload({ waitUntil: "load" });
  await waitArcadeLibrary(page);

  const tile = await page.locator('.game-tile[data-game-id="ldl-001"]').evaluate((el) => ({
    stars: Array.from(el.querySelectorAll(".tile-star")).map((s) => s.textContent.trim()),
    filled: el.querySelectorAll(".tile-star.is-filled").length,
    ascend: el.querySelector(".tile-ascend")?.textContent?.trim() || "",
    progressLabel: el.querySelector(".tile-progress")?.getAttribute("aria-label") || "",
    heart: el.querySelector(".tile-favorite-icon")?.textContent?.trim(),
  }));
  assert.deepEqual(tile.stars, ["★", "★", "★"]);
  assert.equal(tile.filled, 3);
  assert.equal(tile.ascend, "∞ 5");
  assert.match(tile.progressLabel, /EASY cleared, MEDIUM cleared, PRO\+ cleared, ASCEND best cycle 5/);
  assert.equal(tile.heart, "♡");
  const tile2 = await page.locator('.game-tile[data-game-id="ldl-002"]').evaluate((el) => ({
    filled: el.querySelectorAll(".tile-star.is-filled").length,
    empty: el.querySelectorAll(".tile-star.is-empty").length,
    ascend: el.querySelector(".tile-ascend"),
  }));
  assert.equal(tile2.filled, 1);
  assert.equal(tile2.empty, 2);
  assert.equal(tile2.ascend, null);

  let state = await arcadeState(page);
  assert.equal(state.starsByGame["ldl-001"], 3);
  assert.equal(state.ascendByGame["ldl-001"], 5);
  assert.equal(state.starsByGame["ldl-002"], 1);
  assert.equal(state.totalStars, 4);
  assert.equal(state.maxStars, 60);

  // Leaderboard fetch happens only when the modal opens.
  assert.equal(leaderboardRequests.length, 0);
  await page.locator("#library-leaderboard-btn").click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().leaderboardOpen === true);
  await waitArcade(
    page,
    () => window.__ARCADE_TEST__.getState().library.leaderboardEntries.length === 2,
  );
  assert.equal(leaderboardRequests.length, 1);
  assert.match(leaderboardRequests[0].url, /\/api\/leaderboard\?limit=20/);
  assert.match(await page.locator("#leaderboard-total-stars").textContent(), /4\/60/);
  const localRow = await page.locator('.lb-local-row[data-game-id="ldl-001"]').innerText();
  assert.match(localRow, /Pulse Court/);
  assert.match(localRow, /100 · 12s/);
  assert.match(localRow, /321/);
  assert.match(localRow, /—/);
  const onlineRows = await page.locator(".lb-online-row").allInnerTexts();
  assert.equal(onlineRows.length, 2);
  assert.match(onlineRows[0], /ACE/);
  assert.match(onlineRows[0], /Pulse Court/);
  assert.match(onlineRows[0], /PRO\+/);
  assert.match(onlineRows[0], /1234/);
  assert.match(onlineRows[0], /42s/);
  assert.match(onlineRows[1], /ASCEND 6/);

  // Player name sanitizes and persists locally.
  await page.locator("#leaderboard-player-name").fill("zoe_99");
  await page.locator("#leaderboard-player-name").blur();
  assert.equal(
    await page.evaluate(() => JSON.parse(localStorage.getItem("lodalite.arcade.v1.playerName"))),
    "ZOE99",
  );
  state = await arcadeState(page);
  assert.equal(state.playerName, "ZOE99");

  // Filters trigger a fresh GET with query params.
  await page.selectOption("#leaderboard-tier-filter", "ascend");
  await waitArcade(
    page,
    () => window.__ARCADE_TEST__.getState().library.leaderboardEntries.length === 1,
  );
  assert.match(leaderboardRequests.at(-1).url, /tier=ascend/);
  await page.locator("#leaderboard-close-btn").click();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().leaderboardOpen === false);
  assertNoErrors(errors);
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
  assertLogicalCanvas(canvas, "Marsh Crossing");
  assert.equal(canvas.visible, true);
  assert.ok(canvas.nonBlank > 1000);
  assert.ok(Math.abs(canvas.rect.width / canvas.rect.height - 4 / 3) < 0.08, "canvas should keep 4:3 aspect");
  assert.equal(canvas.smoothing, false, "pixel rendering should disable image smoothing");

  const state = await arcadeState(page);
  assert.equal(state.gameState, "playing");
  assert.equal(state.level, 1);
  assert.ok(state.levels >= 3);
  assert.equal(state.lives, 3);
  assert.ok(state.time > 50 && state.time <= 60, `unexpected marsh time ${state.time}`);
  assert.equal(state.label, "CROSSINGS 0/2");

  const hud = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const label = document.getElementById("hud-label");
    const meta = document.getElementById("game-meta");
    const livesChip = document.getElementById("hud-lives")?.closest(".stat-chip");
    const timeChip = document.getElementById("hud-time")?.closest(".stat-chip");
    const levelChip = document.getElementById("hud-level")?.closest(".stat-chip");
    return {
      title: document.getElementById("game-title")?.textContent?.trim(),
      ldlExists: Boolean(document.getElementById("game-ldl")),
      visibleText: document.body.innerText,
      score: document.getElementById("hud-score")?.textContent?.trim(),
      best: document.getElementById("hud-best")?.textContent?.trim(),
      level: document.getElementById("hud-level")?.textContent?.trim(),
      levelChipVisible: visible(levelChip),
      lives: document.getElementById("hud-lives")?.textContent?.trim(),
      time: document.getElementById("hud-time")?.textContent?.trim(),
      livesChipVisible: visible(livesChip),
      timeChipVisible: visible(timeChip),
      label: label?.textContent?.trim(),
      labelVisible: visible(label),
      labelHiddenWrapper: Boolean(label?.closest("[hidden]")),
      labelChipVisible: Array.from(document.querySelectorAll(".stat-chip-label")).some(visible),
      barText: document.getElementById("game-overlay-bar")?.innerText.replace(/\s+/g, " ").trim() || "",
      hint: document.getElementById("game-hint")?.textContent?.trim(),
      metaVisible: meta?.classList.contains("is-visible") && visible(meta),
      metaAria: meta?.getAttribute("aria-hidden"),
      prompts: Array.from(document.querySelectorAll("#game-prompts .prompt-chip")).map((chip) => ({
        key: chip.querySelector(".prompt-key")?.textContent?.trim() || "",
        label: chip.querySelector(".prompt-label")?.textContent?.trim() || "",
      })),
    };
  });
  assert.equal(hud.title, "Marsh Crossing");
  assert.equal(hud.ldlExists, false, "game overlay should show title only");
  assert.equal(/LDL-\d+/.test(hud.visibleText), false, "game view should not show LDL IDs");
  assert.equal(hud.score, String(state.score));
  assert.equal(hud.best, String(state.best));
  assert.equal(
    hud.level,
    state.world != null && state.stage != null
      ? `${state.world}-${state.stage}`
      : `${state.level}/${state.levels}`,
  );
  assert.equal(hud.levelChipVisible, true, "level chip should show when level/levels present");
  assert.equal(hud.lives, String(state.lives));
  assert.equal(hud.time, String(Math.max(0, Math.ceil(state.time))));
  assert.equal(hud.livesChipVisible, true, "lives chip should show when present");
  assert.equal(hud.timeChipVisible, true, "time chip should show when present");
  assert.equal(hud.label, state.label);
  assert.equal(hud.labelVisible, false, "#hud-label should remain visually hidden");
  assert.equal(hud.labelHiddenWrapper, true);
  assert.equal(hud.labelChipVisible, false, "no duplicate visible status label chip");
  assert.equal(hud.barText.includes("—"), false, "no em-dash placeholders in visible bar");
  assert.equal(/LDL-\d+/.test(hud.barText), false, "overlay bar should not show LDL IDs");
  assert.equal(hud.hint, profile.hint);
  assert.equal(hud.metaVisible, true, "launch tip visible after START starts the run");
  assert.equal(hud.metaAria, "false");
  assert.deepEqual(hud.prompts, [
    { key: "D-PAD", label: "Move" },
    { key: "A", label: "Echo" },
    { key: "B", label: "Ripple" },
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
  const pauseChrome = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    return {
      controls: visible(document.getElementById("pause-controls")),
      prompts: visible(document.getElementById("pause-prompts")),
      promptKeys: Array.from(document.querySelectorAll("#pause-prompts .prompt-key")).map(
        (el) => el.textContent.trim(),
      ),
      promptLabels: Array.from(document.querySelectorAll("#pause-prompts .prompt-label")).map(
        (el) => el.textContent.trim(),
      ),
      hint: document.getElementById("pause-hint")?.textContent?.trim() || "",
      hintVisible: visible(document.getElementById("pause-hint")),
      keys: document.getElementById("pause-keys")?.textContent?.trim() || "",
      keysVisible: visible(document.getElementById("pause-keys")),
      allGamesVisible: visible(document.getElementById("pause-all-games-link")),
      allGamesHref: document.getElementById("pause-all-games-link")?.getAttribute("href") || "",
      allGamesText: document.getElementById("pause-all-games-link")?.textContent?.trim() || "",
      resumeVisible: visible(document.getElementById("pause-resume-btn")),
      homeVisible: visible(document.getElementById("pause-home-btn")),
      barHidden: document.getElementById("game-overlay-bar")?.classList.contains("is-hidden"),
      barAria: document.getElementById("game-overlay-bar")?.getAttribute("aria-hidden"),
      metaActive:
        document.getElementById("game-meta")?.classList.contains("is-visible") === true &&
        document.getElementById("game-meta")?.getAttribute("aria-hidden") === "false",
    };
  });
  assert.equal(pauseChrome.controls, true);
  assert.equal(pauseChrome.prompts, true);
  assert.deepEqual(pauseChrome.promptKeys, ["D-PAD", "A", "B", "START"]);
  assert.deepEqual(pauseChrome.promptLabels, ["Move", "Echo", "Ripple", "Pause"]);
  assert.equal(pauseChrome.hint, profile.hint);
  assert.equal(pauseChrome.hintVisible, true);
  assert.match(pauseChrome.keys, /Keyboard:/);
  assert.equal(pauseChrome.keysVisible, true);
  assert.equal(pauseChrome.allGamesVisible, true);
  assert.equal(pauseChrome.allGamesHref, "/");
  assert.match(pauseChrome.allGamesText, /All games/i);
  assert.equal(pauseChrome.resumeVisible, true);
  assert.equal(pauseChrome.homeVisible, true);
  assert.equal(pauseChrome.barHidden, false);
  assert.equal(pauseChrome.barAria, "false");
  assert.equal(pauseChrome.metaActive, false, "pause overlay replaces the launch tip");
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

  // Pause overlay B (keyboard B) also returns to library.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-006");
  await waitGameTitle(page, "ldl-006");
  await quickTapButton(controller, cdp, "START");
  await waitGamePlaying(page, "ldl-006");
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  await page.keyboard.press("b");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);

  // Keyboard fallback: Escape toggles pause/resume, H returns to library.
  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-006");
  await waitGameTitle(page, "ldl-006");
  await quickTapButton(controller, cdp, "START");
  await waitGamePlaying(page, "ldl-006");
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

test("arcade result lifecycle: Gravity Foundry hard-drop game over, result overlay, best score persistence, A/START retry fresh seed, B Home", { timeout: 80_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, cdp, code } = arcade;
  await launchViaController(arcade.display, controller, cdp, "ldl-007");
  await assertControllerProfile(controller, "ldl-007");

  assert.equal((await page.locator("#game-title").textContent()).trim(), "Gravity Foundry");
  assert.equal(await page.locator("#game-ldl").count(), 0, "game LDL badge should be removed");
  const gravityState = await arcadeState(page);
  assert.equal(gravityState.gameState, "playing");
  assert.equal(gravityState.level, 1);
  assert.ok(gravityState.levels >= 3);
  const initialHudLabel = (await page.locator("#hud-label").textContent()).trim();
  assert.equal(initialHudLabel, "CLEARS 0/4");
  assert.equal((await page.locator("#hud-time").textContent()).trim(), "0");
  const gravityHud = await page.evaluate(() => {
    const visible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const label = document.getElementById("hud-label");
    return {
      labelHidden: !visible(label) && Boolean(label?.closest("[hidden]")),
      levelHidden: Boolean(document.getElementById("hud-level")?.closest(".stat-chip")?.hidden),
      levelVisible: visible(document.getElementById("hud-level")?.closest(".stat-chip")),
      levelText: document.getElementById("hud-level")?.textContent?.trim() || "",
      livesHidden: Boolean(document.getElementById("hud-lives")?.closest(".stat-chip")?.hidden),
      livesText: document.getElementById("hud-lives")?.textContent || "",
      timeHidden: Boolean(document.getElementById("hud-time")?.closest(".stat-chip")?.hidden),
      timeChipVisible: visible(document.getElementById("hud-time")?.closest(".stat-chip")),
      barText: document.getElementById("game-overlay-bar")?.innerText.replace(/\s+/g, " ").trim() || "",
      metaVisible: visible(document.getElementById("game-meta")),
      hint: document.getElementById("game-hint")?.textContent?.trim() || "",
      visibleText: document.body.innerText,
    };
  });
  assert.equal(gravityHud.labelHidden, true, "#hud-label stays in a hidden wrapper");
  assert.equal(gravityHud.levelHidden, false, "level chip should show once playing");
  assert.equal(gravityHud.levelVisible, true);
  assert.equal(
    gravityHud.levelText,
    gravityState.world != null && gravityState.stage != null
      ? `${gravityState.world}-${gravityState.stage}`
      : `${gravityState.level}/${gravityState.levels}`,
  );
  assert.equal(gravityHud.livesHidden, false, "lives chip should show when the game exposes lives");
  assert.equal(gravityHud.livesText, String(Math.max(0, Math.floor(gravityState.lives))));
  assert.equal(gravityHud.timeHidden, false, "present time chip should show");
  assert.equal(gravityHud.timeChipVisible, true);
  assert.equal(/[—–]/.test(gravityHud.barText), false, "no em-dash placeholders in the bar");
  assert.equal(/LDL-\d+/.test(gravityHud.barText), false, "bar should show title only");
  assert.equal(/LDL-\d+/.test(gravityHud.visibleText), false, "game view should not show LDL IDs");
  assert.equal(gravityHud.metaVisible, true, "launch tip visible after starting the run");
  assert.equal(gravityHud.hint, GAMES["ldl-007"].controller.hint);
  const promptLabels = (await page.locator("#game-prompts .prompt-label").allTextContents()).map((v) =>
    v.trim(),
  );
  assert.deepEqual(promptLabels, ["Move", "Rotate", "Drop", "Swap", "Pause"]);

  // D-pad move + A rotate are applied before hard-dropping pieces.
  await quickTapButton(controller, cdp, "LEFT");
  await quickTapButton(controller, cdp, "A");

  async function hardDropToOver() {
    for (let i = 0; i < 60; i += 1) {
      const s = await arcadeState(page);
      if (s.game.ended) break;
      const beforeDrop = s;
      const beforeDropCanvas = await canvasInfo(page);
      await quickTapButton(controller, cdp, "B");
      await waitGameReaction(page, beforeDrop, beforeDropCanvas.hash, 3500);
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
  assert.match(over1.game.message, /Feed chute jammed/i);
  assert.equal(await page.locator("#result-overlay").isVisible(), true);
  assert.match((await page.locator("#result-kicker").textContent()) || "", /ROUND OVER/i);
  assert.equal((await page.locator("#result-title").textContent()).trim(), "Gravity Foundry");
  assert.equal(
    /LDL-\d+/.test((await page.locator("#result-overlay").innerText()) || ""),
    false,
    "result overlay should not show LDL IDs",
  );
  assert.equal((await page.locator("#result-score").textContent()).trim(), String(over1.score));
  assert.ok(Number((await page.locator("#result-best").textContent()).trim()) >= over1.score);
  assert.equal(await page.locator("#result-newbest").isVisible(), true);
  const resultChrome = await page.evaluate(() => {
    const isVisible = (el) => {
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) > 0
      );
    };
    const card = document.querySelector("#result-overlay .overlay-card");
    const rect = card?.getBoundingClientRect();
    const overlay = document.getElementById("result-overlay");
    const bar = document.getElementById("game-overlay-bar");
    return {
      overlayVisible: isVisible(overlay),
      cardVisible: isVisible(card),
      cardRect: rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      hasPauseControls: Boolean(overlay?.querySelector("#pause-controls")),
      hasPromptStrip: Boolean(overlay?.querySelector(".prompt-strip")),
      hasKeyLegend: Boolean(overlay?.querySelector("#pause-keys")),
      compactText: overlay?.innerText.replace(/\s+/g, " ").trim() || "",
      retryVisible: isVisible(document.getElementById("result-retry-btn")),
      homeVisible: isVisible(document.getElementById("result-home-btn")),
      barHidden: bar?.classList.contains("is-hidden"),
      barAria: bar?.getAttribute("aria-hidden"),
    };
  });
  assert.equal(resultChrome.overlayVisible, true);
  assert.equal(resultChrome.cardVisible, true);
  assert.ok(resultChrome.cardRect, "result card should have a box");
  assert.ok(resultChrome.cardRect.x >= 0 && resultChrome.cardRect.y >= 0);
  assert.ok(
    resultChrome.cardRect.x + resultChrome.cardRect.width <= resultChrome.viewport.width + 1 &&
      resultChrome.cardRect.y + resultChrome.cardRect.height <= resultChrome.viewport.height + 1,
    "result card should fit in the viewport",
  );
  assert.ok(
    resultChrome.cardRect.height <= Math.min(420, resultChrome.viewport.height * 0.55),
    "result overlay should stay compact",
  );
  assert.equal(resultChrome.hasPauseControls, false, "result overlay should not embed pause controls");
  assert.equal(resultChrome.hasPromptStrip, false, "result overlay should stay compact without prompts");
  assert.equal(resultChrome.hasKeyLegend, false, "result overlay should not embed the keyboard legend");
  assert.equal(/Keyboard:/.test(resultChrome.compactText), false);
  assert.equal(resultChrome.retryVisible, true);
  assert.equal(resultChrome.homeVisible, true);
  assert.equal(resultChrome.barHidden, false, "overlay bar should stay visible during result");
  assert.equal(resultChrome.barAria, "false");

  // Auto-hide timer must not hide the bar while the result overlay is open.
  await page.waitForTimeout(4300);
  const resultBarAfter = await page.evaluate(() => {
    const bar = document.getElementById("game-overlay-bar");
    return {
      hidden: bar?.classList.contains("is-hidden"),
      aria: bar?.getAttribute("aria-hidden"),
      opacity: Number(getComputedStyle(bar).opacity),
      ended: window.__ARCADE_TEST__.getState().game.ended,
    };
  });
  assert.equal(resultBarAfter.ended, true);
  assert.equal(resultBarAfter.hidden, false, "result overlay should keep the bar visible");
  assert.equal(resultBarAfter.aria, "false");
  assert.ok(resultBarAfter.opacity > 0.9, "result bar should remain fully visible");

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
    return (
      s.game.ended === false &&
      s.gameState === "playing" &&
      s.game.seed !== previousSeed &&
      s.score === 0 &&
      s.level === 1 &&
      s.levels >= 3
    );
  }, seed1);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  await waitLaunchTip(page, true, 1500);
  assert.equal(await page.locator("#hud-score").textContent(), "0");
  assert.equal((await arcadeState(page)).best, bestAfter1, "best should survive retry");
  const seed2 = (await arcadeState(page)).game.seed;
  assert.notEqual(seed2, seed1);

  // Play to over again, then START (not A) retries immediately (skipTitle).
  const over2 = await hardDropToOver();
  await quickTapButton(controller, cdp, "START");
  await waitArcade(page, (previousSeed) => {
    const s = window.__ARCADE_TEST__.getState();
    return (
      s.game.ended === false &&
      s.gameState === "playing" &&
      s.game.seed !== previousSeed &&
      s.score === 0 &&
      s.level === 1
    );
  }, seed2);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  await waitLaunchTip(page, true, 1500);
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

  // Persistence after a full display reload: best stays in state/localStorage,
  // no library best-score DOM, and the game HUD shows the saved best.
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(
    () => Boolean(window.__ARCADE_TEST__?.getState) && document.querySelectorAll(".game-tile").length === 20,
    null,
    { timeout: 10000 },
  );
  const reloaded = await arcadeState(page);
  assert.equal(reloaded.bestScores["ldl-007"], bestBeforeHome);
  assert.equal(reloaded.libraryView, "all");
  assert.equal(await page.locator("#library-detail").count(), 0);
  assert.equal(await page.locator(".tile-best").count(), 0);
  const libraryText = await page.evaluate(() => document.body.innerText);
  assert.equal(/NO SCORE YET|BEST\s+\d+/i.test(libraryText), false, "library should not show best scores");
  assert.equal(/LDL-\d+/.test(libraryText), false, "library should not show LDL IDs");
  await page.locator('.game-tile[data-game-id="ldl-007"]').click();
  await waitGameOpen(page, "ldl-007");
  await waitGameTitle(page, "ldl-007");
  await page.evaluate(() => window.__ARCADE_TEST__.startRun());
  await waitGamePlaying(page, "ldl-007");
  await waitArcade(
    page,
    (best) => document.getElementById("hud-best")?.textContent?.trim() === String(best),
    bestBeforeHome,
    3000,
  );
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Gravity Foundry");
  assert.equal((await arcadeState(page)).best, bestBeforeHome);
  assertNoErrors(arcade.errors);
});

// ---------------------------------------------------------------------------
// Deep links + full keyboard fallback (arrows / A / Space / B / X / Y / Enter / Escape / H)
// ---------------------------------------------------------------------------

test("arcade deep link and keyboard fallback: ?game=ldl-001&seed=42, arrows select, A/Space=A, B=B, X favorite, Y view, Enter=Start, Escape pause, H home", { timeout: 60_000 }, async (t) => {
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
  await waitGameTitle(page, "ldl-001");
  let state = await arcadeState(page);
  assert.equal(state.game.seed, 42, "deep-link seed should be used for the first launch");
  assert.equal(state.gameState, "title", "deep links also launch on the cartridge title");
  assert.equal(state.level, 1);
  assert.ok(state.levels >= 3);
  assert.equal((await page.locator("#game-title").textContent()).trim(), "Pulse Court");
  assert.equal(state.game.ldlId, "LDL-001", "internal cartridge metadata stays intact");
  assert.equal(await page.locator("#game-ldl").count(), 0);
  assert.equal(
    /LDL-\d+/.test(await page.evaluate(() => document.body.innerText)),
    false,
    "game view should not display LDL IDs",
  );
  assert.equal(await page.locator("#game-pause-btn").isVisible(), false, "pause hidden on title");
  await waitLaunchTipFullyHidden(page, 1500);
  assert.equal(await page.locator("#game-meta").isVisible(), false, "launch tip hidden on deep-link title");
  const deepCanvas = await canvasInfo(page);
  assertLogicalCanvas(deepCanvas, "deep link");
  assert.equal(deepCanvas.visible, true);
  assert.ok(deepCanvas.nonBlank > 500);
  assert.equal((await page.locator("#game-connection-text").textContent()).trim(), "Solo");
  assert.equal(await page.locator("#game-overlay-bar").getAttribute("aria-hidden"), "false");

  // Escape and B both back out of a cartridge title screen to the library.
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.evaluate(() => window.__ARCADE_TEST__.launchGame("ldl-001", { seed: 42 }));
  await waitGameOpen(page, "ldl-001");
  await waitGameTitle(page, "ldl-001");
  await page.keyboard.press("b");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.evaluate(() => window.__ARCADE_TEST__.launchGame("ldl-001", { seed: 42 }));
  await waitGameOpen(page, "ldl-001");
  await waitGameTitle(page, "ldl-001");

  // Enter = START confirms the title screen, then later pauses/resumes.
  await page.keyboard.press("Enter");
  await waitGamePlaying(page, "ldl-001");
  await waitLaunchTip(page, true, 1500);

  // H returns from the game to the library.
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await waitArcadeLibrary(page);
  state = await arcadeState(page);
  const cols = state.library.columns || 5;
  const startIdx = ALPHA_GAME_IDS.indexOf("ldl-001");
  const rightId = ALPHA_GAME_IDS[startIdx + 1];
  const upId = ALPHA_GAME_IDS[Math.max(0, startIdx - cols)];

  // Arrows drive library D-pad navigation.
  await page.keyboard.press("ArrowRight");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, rightId);
  await page.keyboard.press("ArrowLeft");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");
  await page.keyboard.press("ArrowUp");
  await waitArcade(page, (id) => window.__ARCADE_TEST__.getState().selectedId === id, upId);
  await page.keyboard.press("ArrowDown");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-001");

  // X toggles favorite on the selected tile; pressing it again clears it.
  await page.keyboard.press("x");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.includes("ldl-001"));
  await page.keyboard.press("x");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().favorites.length === 0);

  // Y cycles library views; B returns from non-All views to All Games.
  await page.keyboard.press("y");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "favorites");
  await page.keyboard.press("b");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().libraryView === "all");

  // Returning from the empty favorites view selects the first alphabetical
  // cartridge. Space = A launches it, then confirms its title screen.
  const firstAlpha = ALPHA_GAME_IDS[0];
  await page.keyboard.press("Space");
  await waitGameOpen(page, firstAlpha);
  await waitGameTitle(page, firstAlpha);
  await page.keyboard.press("Space");
  await waitGamePlaying(page, firstAlpha);
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");

  // Enter launches the selected tile (title screen), then H returns.
  await page.keyboard.press("Enter");
  await waitGameOpen(page, firstAlpha);
  await waitGameTitle(page, firstAlpha);
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");

  // Keyboard focus highlights/selects a tile, and Enter launches it.
  await page.locator('.game-tile[data-game-id="ldl-003"]').focus();
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-003");
  const focusedTile = await page.evaluate(() => {
    const tile = document.querySelector('.game-tile[data-game-id="ldl-003"]');
    return {
      focused: document.activeElement === tile,
      selectedClass: tile?.classList.contains("selected"),
      ariaSelected: tile?.getAttribute("aria-selected"),
      detailExists: Boolean(document.getElementById("library-detail")),
    };
  });
  assert.equal(focusedTile.focused, true);
  assert.equal(focusedTile.selectedClass, true, "focused tile should show selected highlight");
  assert.equal(focusedTile.ariaSelected, "true");
  assert.equal(focusedTile.detailExists, false);
  await page.keyboard.press("Enter");
  await waitGameOpen(page, "ldl-003");
  await waitGameTitle(page, "ldl-003");
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");

  // A key = A launches selected Crystal Cascade (title), confirms it, then
  // launches the waiting ball as gameplay input.
  async function pressKeyUntilScore(key, timeout = 9000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      await page.keyboard.press(key);
      await page.waitForTimeout(160);
      if ((await arcadeState(page)).score > 0) return;
    }
    assert.fail(`${key} did not produce gameplay score within ${timeout}ms`);
  }
  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-002"));
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().selectedId === "ldl-002");
  await page.keyboard.press("a");
  await waitGameOpen(page, "ldl-002");
  await waitGameTitle(page, "ldl-002");
  assert.equal((await arcadeState(page)).score, 0);
  await page.keyboard.press("a");
  await waitGamePlaying(page, "ldl-002");
  await pressKeyUntilScore("a");

  // Space = A launches, confirms, and plays Crystal Cascade as well.
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-002"));
  await page.keyboard.press("Space");
  await waitGameOpen(page, "ldl-002");
  await waitGameTitle(page, "ldl-002");
  await page.keyboard.press("Space");
  await waitGamePlaying(page, "ldl-002");
  await pressKeyUntilScore("Space");

  // B hard-drops a Gravity Foundry piece and earns score via keyboard.
  await page.keyboard.press("h");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.evaluate(() => window.__ARCADE_TEST__.selectGame("ldl-007"));
  await page.keyboard.press("a");
  await waitGameOpen(page, "ldl-007");
  await waitGameTitle(page, "ldl-007");
  await page.keyboard.press("Enter");
  await waitGamePlaying(page, "ldl-007");
  await pressKeyUntilScore("b");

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

  // B returns to the library from the pause overlay even when another key is
  // still held from gameplay (suppressed-input state must not swallow B).
  await page.keyboard.down("ArrowLeft");
  await page.keyboard.press("Enter");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  await page.keyboard.press("b");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  await page.keyboard.up("ArrowLeft");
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
  assert.equal(await page.locator("#game-ldl").count(), 0);
  assert.match((await page.locator("#game-hint").textContent()) || "", /accelerates/i);
  await page.waitForFunction(
    () => {
      const text = document.getElementById("game-connection-text");
      const button = document.getElementById("game-connect-btn");
      return text?.textContent === "Connected" && button?.dataset.state === "connected";
    },
    null,
    { timeout: 3000 },
  );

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
  assert.match((await page.locator("#pause-hint").textContent()) || "", /accelerates/i);
  await page.waitForFunction(
    () => {
      const text = document.getElementById("game-connection-text");
      const button = document.getElementById("game-connect-btn");
      return text?.textContent === "Disconnected" && button?.dataset.state === "disconnected";
    },
    null,
    { timeout: 3000 },
  );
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
  await page.waitForFunction(
    () => {
      const text = document.getElementById("game-connection-text");
      const button = document.getElementById("game-connect-btn");
      return text?.textContent === "Press Start" && button?.dataset.state === "reconnected";
    },
    null,
    { timeout: 3000 },
  );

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
  await page.waitForFunction(
    () => {
      const text = document.getElementById("game-connection-text");
      const button = document.getElementById("game-connect-btn");
      return text?.textContent === "Connected" && button?.dataset.state === "connected";
    },
    null,
    { timeout: 3000 },
  );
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
// Wave 2 title screens: reconnect/pairing gates on title, level chip updates
// ---------------------------------------------------------------------------

test("arcade wave 2 title reconnect gate: disconnect on title does not pause, A is ignored, START clears the gate and starts level 1", { timeout: 70_000 }, async (t) => {
  const arcade = await pairArcade(t, browser);
  const { page, controller, controllerContext, cdp, code } = arcade;

  await quickTapButton(controller, cdp, "A");
  await waitGameOpen(page, "ldl-001");
  await waitGameTitle(page, "ldl-001");
  await assertControllerProfile(controller, "ldl-001");
  await waitCanvasPainted(page, 500, 3000);
  assert.equal(await page.locator("#game-pause-btn").isVisible(), false, "pause hidden on title");

  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return s.gameState === "title" && s.requireStart === true;
  });
  const disconnected = await arcadeState(page);
  assert.equal(disconnected.view, "game");
  assert.equal(disconnected.gameState, "title");
  assert.equal(disconnected.paused, false, "disconnect on title must not set paused");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false, "no pause overlay on title");
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  assert.equal(await page.locator("#game-pause-btn").isVisible(), false);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "arcade-library",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  await assertControllerProfile(reopened.page, "ldl-001");
  let state = await arcadeState(page);
  assert.equal(state.gameState, "title", "reconnect stays on title");
  assert.equal(state.paused, false, "title reconnect must not pause");
  assert.equal(state.requireStart, true, "reconnect gate active on title");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);

  // A cannot bypass the reconnect gate or confirm the title.
  await quickTapButton(reopened.page, reopened.cdp, "A");
  const gatedSeq = (await controllerState(reopened.page)).seq;
  await waitRemoteSeq(page, gatedSeq, 4000);
  await page.waitForTimeout(140);
  state = await arcadeState(page);
  assert.equal(state.gameState, "title", "A must not start the title while gated");
  assert.equal(state.level, 1);
  assert.equal(state.score, 0);
  assert.equal(state.paused, false);
  assert.equal(state.requireStart, true, "A must not clear the reconnect gate");

  // START clears the gate and directly starts the run (no extra START needed).
  await quickTapButton(reopened.page, reopened.cdp, "START");
  await waitArcade(page, () => {
    const s = window.__ARCADE_TEST__.getState();
    return (
      s.requireStart === false &&
      s.gameState === "playing" &&
      s.level === 1 &&
      s.levels >= 3 &&
      s.paused === false
    );
  });
  const started = await arcadeState(page);
  assert.equal(started.gameState, "playing");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  const startedChip =
    started.world != null && started.stage != null
      ? `${started.world}-${started.stage}`
      : `${started.level}/${started.levels}`;
  await page.waitForFunction(
    (expected) => document.getElementById("hud-level")?.textContent?.trim() === expected,
    startedChip,
    { timeout: 3000 },
  );
  assert.equal(await page.locator("#game-pause-btn").isVisible(), true, "pause visible while playing");

  assertNoErrors(arcade.errors);
  assertNoErrors(arcade.controllerErrors);
  assertNoErrors(reopened.errors);
});

test("arcade wave 2 title pairing gate: pairing overlay on title does not pause, blocks input, and closing leaves the title startable", { timeout: 45_000 }, async (t) => {
  const display = await openArcadeDisplay(t, browser, { game: "ldl-003", seed: 1 });
  const { page, errors } = display;
  await waitGameTitle(page, "ldl-003");
  assert.equal(await page.locator("#game-pause-btn").isVisible(), false, "pause hidden on title");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false, "no pause overlay on title");

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(s.pairingOpen && overlay && !overlay.hidden);
    },
    null,
    { timeout: 8000 },
  );
  for (const key of ["Enter", "a", "ArrowUp", "Escape", "h"]) {
    await page.keyboard.press(key);
  }
  await page.waitForTimeout(150);
  let state = await arcadeState(page);
  assert.equal(state.view, "game");
  assert.equal(state.gameState, "title", "pairing overlay blocks title confirmation");
  assert.equal(state.level, 1);
  assert.equal(state.paused, false, "opening pairing on title must not pause");
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await waitArcade(page, () => !window.__ARCADE_TEST__.getState().pairingOpen);
  state = await arcadeState(page);
  assert.equal(state.gameState, "title", "closing pairing leaves title intact");
  assert.equal(state.paused, false, "closing pairing must not pause title");

  await page.keyboard.press("Enter");
  await waitGamePlaying(page, "ldl-003");
  assert.equal((await arcadeState(page)).gameState, "playing");
  assertNoErrors(errors);
});

test("arcade wave 2 level chip: hidden on title, shows WORLD 1-2 when continuing a saved stage", { timeout: 60_000 }, async (t) => {
  const display = await openArcadeDisplay(t, browser, { game: "ldl-003", seed: 1 });
  const { page, errors } = display;
  await waitGameTitle(page, "ldl-003");
  assert.equal(await page.locator("#hud-level-slot").isVisible(), false, "level chip hidden on title");

  // Seed a valid stage-2 campaign checkpoint, then reload so the shell hands
  // it to the cartridge on launch.
  await page.evaluate(() => {
    localStorage.setItem(
      "lodalite.arcade.v1.campaign",
      JSON.stringify({
        "ldl-003": {
          v: 1,
          seed: 1,
          level: 2,
          world: 1,
          stage: 2,
          cycle: 1,
          score: 0,
          lives: 3,
          evacueesSaved: 0,
        },
      }),
    );
  });
  await page.reload({ waitUntil: "load" });
  await waitGameOpen(page, "ldl-003");
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(s && s.view === "game" && s.currentGameId === id && s.gameState === "title");
    },
    "ldl-003",
    6000,
  );
  await page.keyboard.press("Enter");
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(
        s &&
          s.view === "game" &&
          s.currentGameId === id &&
          s.gameState === "playing" &&
          s.level === 2,
      );
    },
    "ldl-003",
    6000,
  );
  await page.waitForFunction(
    () => document.getElementById("hud-level")?.textContent?.trim() === "1-2",
    null,
    { timeout: 3000 },
  );
  assert.equal(await page.locator("#hud-level-slot").isVisible(), true, "level chip visible while playing");
  const playing = await arcadeState(page);
  assert.equal(playing.world, 1);
  assert.equal(playing.stage, 2);
  assertNoErrors(errors);
});

test("arcade wave 2 launch tip: hidden on title, appears after START, hides on pause, and reappears/fades after retry skipTitle", { timeout: 40_000 }, async (t) => {
  const display = await openArcadeDisplay(t, browser, { game: "ldl-001", seed: 42 });
  const { page, errors } = display;
  await waitGameTitle(page, "ldl-001");

  // Title: no visible launch tip, even after a little title animation time.
  await waitLaunchTipFullyHidden(page, 1500);
  assert.equal(await page.locator("#game-meta").isVisible(), false, "launch tip hidden on title");
  await page.waitForTimeout(300);
  await waitLaunchTipFullyHidden(page, 500);
  assert.equal(await page.locator("#game-meta").isVisible(), false, "title keeps tip hidden");

  // Starting the run reveals the transient tip.
  await page.keyboard.press("Enter");
  await waitGamePlaying(page, "ldl-001");
  await waitLaunchTip(page, true, 1500);
  assert.equal(await page.locator("#game-meta").isVisible(), true, "tip visible after START");

  // Pausing while the tip is active hides it; resuming does not resurrect it.
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  await waitLaunchTipFullyHidden(page, 1500);
  assert.equal(await page.locator("#game-meta").isVisible(), false, "pause hides active launch tip");
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  await page.keyboard.press("Escape");
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === false);
  await page.waitForTimeout(200);
  await waitLaunchTipFullyHidden(page, 500);
  assert.equal(await page.locator("#game-meta").isVisible(), false, "resume keeps tip hidden");

  // Retry skipTitle goes straight to playing and shows/fades the tip again.
  const beforeRetry = await arcadeState(page);
  await page.evaluate(() => window.__ARCADE_TEST__.retry());
  await waitGamePlaying(page, "ldl-001");
  const retryStartedAt = Date.now();
  assert.notEqual((await arcadeState(page)).game.seed, beforeRetry.game.seed);
  await waitLaunchTip(page, true, 1500);
  assert.equal(await page.locator("#game-meta").isVisible(), true, "retry skipTitle shows tip");
  await waitLaunchTipFullyHidden(page, 6500);
  const retryFadeMs = Date.now() - retryStartedAt;
  assert.ok(
    retryFadeMs >= 3000 && retryFadeMs <= 7500,
    `retry launch tip should fade ~4.5s after retry (observed ${retryFadeMs}ms)`,
  );
  assertNoErrors(errors);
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
  await waitGameTitle(page, "ldl-001");
  assert.equal((await arcadeState(page)).paused, false, "opening title does not pause");
  // START confirms the title and starts level 1.
  await sendRemote(11, BITS.START);
  await sendRemote(12, 0);
  await waitGamePlaying(page, "ldl-001");

  // Reopening the overlay pauses the active game and blocks all input.
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 4000 },
  );
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().paused === true);
  const pausedBefore = await arcadeState(page);
  await sendRemote(13, BITS.UP);
  await sendRemote(14, 0);
  await sendRemote(15, BITS.A);
  await sendRemote(16, 0);
  await sendRemote(17, BITS.B);
  await sendRemote(18, 0);
  await sendRemote(19, BITS.START);
  await sendRemote(20, 0);
  for (const key of ["ArrowUp", "a", "Enter", "Escape", "h"]) {
    await page.keyboard.press(key);
  }
  await waitRemoteSeq(page, 20, 3000);
  await page.waitForTimeout(120);
  const pausedAfter = await arcadeState(page);
  assert.equal(pausedAfter.view, "game");
  assert.equal(pausedAfter.currentGameId, "ldl-001");
  assert.equal(pausedAfter.paused, true);
  assert.equal(pausedAfter.requireStart, pausedBefore.requireStart);
  assert.equal(pausedAfter.remote.held, 0);
  assert.equal(pausedAfter.remote.latched, 0);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  assert.equal(
    await page.locator("#game-overlay-bar").getAttribute("aria-hidden"),
    "false",
    "pairing pause should keep the overlay bar visible",
  );
  await page.waitForFunction(
    () =>
      document.getElementById("game-connection-text")?.textContent === "Pairing…" &&
      document.getElementById("game-connect-btn")?.dataset.state === "pairing",
    null,
    { timeout: 2000 },
  );

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await waitArcade(page, () => !window.__ARCADE_TEST__.getState().pairingOpen);
  await sendRemote(21, 0);
  await waitRemoteSeq(page, 21, 2000);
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
  const titleHashes = new Set();

  for (let index = 0; index < ARCADE_GAME_IDS.length; index += 1) {
    const id = ARCADE_GAME_IDS[index];
    const meta = ARCADE_GAMES[id];
    const allowed = new Set(meta.controller.buttons);
    // Launch through the shell's real dynamic-import path, with a distinct seed.
    await page.evaluate(
      ({ gameId, seed }) => window.__ARCADE_TEST__.launchGame(gameId, { seed }),
      { gameId: id, seed: 100 + index },
    );
    await waitGameOpen(page, id, 8000);
    await waitGameTitle(page, id, 8000);
    await waitLaunchTipFullyHidden(page, 1500);
    await assertControllerProfile(controller, id);
    await waitCanvasPainted(page, 500, 3000);

    const titleState = await arcadeState(page);
    assert.equal(titleState.gameState, "title", `${id} launch should show title`);
    assert.equal(titleState.level, 1, `${id} title starts at level 1`);
    assert.ok(titleState.levels >= 3, `${id} title exposes levels >= 3`);
    assert.equal(titleState.score, 0, `${id} title score starts at 0`);
    assert.equal(titleState.game.seed, 100 + index, `${id} launch seed`);
    const titleCanvas = await canvasInfo(page);
    assertLogicalCanvas(titleCanvas, `${id} title canvas`);
    assert.equal(titleCanvas.visible, true, `${id} title canvas should be visible`);
    assert.ok(
      titleCanvas.rect.width > 0 && titleCanvas.rect.height > 0,
      `${id} title canvas CSS size`,
    );
    assert.ok(titleCanvas.nonBlank > 500, `${id} title screen should draw non-blank artwork`);
    titleHashes.add(titleCanvas.hash);
    assert.equal(
      (await page.locator("#game-title").textContent()).trim(),
      meta.title,
      `${id} HUD title`,
    );
    assert.equal(await page.locator("#game-ldl").count(), 0, `${id} LDL badge removed`);

    const titleUi = await page.evaluate(() => {
      const visible = (el) => {
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity) > 0
        );
      };
      return {
        statsVisible: visible(document.querySelector("#game-overlay-bar .game-stats")),
        levelVisible: visible(document.getElementById("hud-level-slot")),
        pauseVisible: visible(document.getElementById("game-pause-btn")),
        pauseOverlay: visible(document.getElementById("pause-overlay")),
        resultOverlay: visible(document.getElementById("result-overlay")),
        metaVisible: visible(document.getElementById("game-meta")),
        metaClass: document.getElementById("game-meta")?.className || "",
        metaAria: document.getElementById("game-meta")?.getAttribute("aria-hidden"),
        overlaysHidden:
          document.getElementById("pause-overlay")?.hidden === true &&
          document.getElementById("result-overlay")?.hidden === true,
      };
    });
    assert.equal(titleUi.statsVisible, false, `${id} stat chips hidden on title`);
    assert.equal(titleUi.levelVisible, false, `${id} level chip hidden on title`);
    assert.equal(titleUi.pauseVisible, false, `${id} pause button hidden on title`);
    assert.equal(titleUi.pauseOverlay, false, `${id} no pause overlay on title`);
    assert.equal(titleUi.resultOverlay, false, `${id} no result overlay on title`);
    assert.equal(titleUi.metaVisible, false, `${id} launch tip hidden on title`);
    assert.equal(titleUi.metaClass.includes("is-visible"), false, `${id} title tip has no visible class`);
    assert.equal(titleUi.metaAria, "true", `${id} title tip aria-hidden`);
    assert.equal(titleUi.overlaysHidden, true, `${id} overlays hidden on title`);

    // Pause is rejected on title; START confirms and begins level 1.
    assert.equal(
      await page.evaluate(() => window.__ARCADE_TEST__.pause()),
      false,
      `${id} pause helper should reject title`,
    );
    assert.equal((await arcadeState(page)).paused, false, `${id} title cannot be paused`);
    const confirmButton = index % 2 === 1 && allowed.has("A") ? "A" : "START";
    await quickTapButton(controller, cdp, confirmButton);
    await waitGamePlaying(page, id, 8000);
    await waitLaunchTip(page, true, 1500);
    await waitCanvasHashChange(page, titleCanvas.hash, 3000);

    const before = await arcadeState(page);
    assert.equal(before.gameState, "playing", `${id} START should start the run`);
    assert.equal(before.level, 1, `${id} run starts at level 1`);
    assert.ok(before.levels >= 3, `${id} run keeps levels constant`);
    assert.ok(
      Number.isFinite(before.score) && before.score >= 0,
      `${id} playing score should be finite`,
    );
    assert.equal(before.game.ldlId, meta.ldlId, `${id} internal LDL metadata intact`);
    const hud = await page.evaluate(() => {
      const visible = (el) => {
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity) > 0
        );
      };
      const bar = document.getElementById("game-overlay-bar");
      const stats = bar?.querySelector(".game-stats") || bar;
      const label = document.getElementById("hud-label");
      const livesChip = document.getElementById("hud-lives")?.closest(".stat-chip");
      const timeChip = document.getElementById("hud-time")?.closest(".stat-chip");
      const levelChip = document.getElementById("hud-level")?.closest(".stat-chip");
      return {
        score: document.getElementById("hud-score")?.textContent?.trim() || "",
        best: document.getElementById("hud-best")?.textContent?.trim() || "",
        label: label?.textContent?.trim() || "",
        labelVisible: visible(label),
        labelHiddenWrapper: Boolean(label?.closest("[hidden]")),
        levelHidden: Boolean(levelChip?.hidden),
        levelVisible: visible(levelChip),
        levelText: document.getElementById("hud-level")?.textContent?.trim() || "",
        livesHidden: Boolean(livesChip?.hidden),
        livesVisible: visible(livesChip),
        livesText: document.getElementById("hud-lives")?.textContent || "",
        timeHidden: Boolean(timeChip?.hidden),
        timeVisible: visible(timeChip),
        timeText: document.getElementById("hud-time")?.textContent || "",
        visibleStatsText: stats?.innerText.replace(/\s+/g, " ").trim() || "",
        visiblePromptChips: bar?.querySelectorAll(".prompt-strip .prompt-chip").length || 0,
        metaVisible: visible(document.getElementById("game-meta")),
        metaAria: document.getElementById("game-meta")?.getAttribute("aria-hidden"),
        metaPromptChips: document.querySelectorAll("#game-meta #game-prompts .prompt-chip").length,
        hint: document.getElementById("game-hint")?.textContent?.trim() || "",
        sharedHudDisplay: getComputedStyle(document.getElementById("lodalite-hud")).display,
        gameLdlExists: Boolean(document.getElementById("game-ldl")),
        visibleText: document.body.innerText,
        barText: bar?.innerText.replace(/\s+/g, " ").trim() || "",
      };
    });
    const hasLives = Number.isFinite(before.lives);
    const hasTime = Number.isFinite(before.time);
    assert.equal(hud.score, String(before.score), `${id} HUD score`);
    assert.equal(hud.best, String(before.best), `${id} HUD best`);
    assert.equal(hud.label, before.label, `${id} hidden HUD label text`);
    assert.equal(hud.labelVisible, false, `${id} HUD label must stay visually hidden`);
    assert.equal(hud.labelHiddenWrapper, true, `${id} HUD label hidden wrapper`);
    assert.equal(hud.levelHidden, false, `${id} level chip should show once playing`);
    assert.equal(hud.levelVisible, true, `${id} level chip visibility`);
    assert.equal(
      hud.levelText,
      before.world != null && before.stage != null
        ? `${before.world}-${before.stage}`
        : `${before.level}/${before.levels}`,
      `${id} level chip text`,
    );
    assert.equal(hud.livesHidden, !hasLives, `${id} lives chip hidden match`);
    assert.equal(hud.livesVisible, hasLives, `${id} lives chip visibility`);
    assert.equal(
      hud.livesText,
      hasLives ? String(Math.max(0, Math.floor(before.lives))) : "",
      `${id} lives chip text/no placeholder`,
    );
    assert.equal(hud.timeHidden, !hasTime, `${id} time chip hidden match`);
    assert.equal(hud.timeVisible, hasTime, `${id} time chip visibility`);
    assert.equal(
      hud.timeText,
      hasTime ? String(Math.max(0, Math.ceil(before.time))) : "",
      `${id} time chip text/no placeholder`,
    );
    assert.equal(/[—–]/.test(hud.visibleStatsText), false, `${id} no em-dash placeholders`);
    assert.ok(
      !before.label || !hud.visibleStatsText.includes(before.label),
      `${id} status label should not duplicate visibly`,
    );
    assert.equal(hud.visiblePromptChips, 0, `${id} overlay bar should not hold prompt chips`);
    assert.equal(hud.metaVisible, true, `${id} launch tip visible after START/A starts the run`);
    assert.equal(hud.metaAria, "false", `${id} launch tip aria-visible after start`);
    assert.ok(hud.metaPromptChips > 0, `${id} transient launch tip should hold prompt chips`);
    assert.equal(hud.hint, GAMES[id].controller.hint, `${id} transient hint text`);
    assert.equal(hud.sharedHudDisplay, "none", `${id} shared HUD should stay hidden`);
    assert.equal(hud.gameLdlExists, false, `${id} game LDL node removed`);
    assert.equal(/LDL-\d+/.test(hud.visibleText), false, `${id} no visible LDL ID in game`);
    assert.equal(/LDL-\d+/.test(hud.barText), false, `${id} overlay bar title should omit LDL`);

    const beforeCanvas = await canvasInfo(page);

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

  // Each cartridge has an original title screen (distinct canvas art).
  assert.equal(titleHashes.size, 20, "all 20 title screens should draw distinct artwork");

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
  const nextLegacy = async (client) => {
    while (true) {
      const frame = await client.next();
      if (frame.type !== "room") return frame;
    }
  };
  try {
    await display.open();
    const waiting = await nextLegacy(display);
    assert.equal(waiting.type, "waiting");
    assert.equal(waiting.code, session.code);
    assert.equal(waiting.game, "arcade-library");

    await controller.open();
    const paired = await nextLegacy(controller);
    assert.equal(paired.type, "paired");
    assert.equal(paired.game, "arcade-library");
    assert.equal(paired.resumed, false);
    const connected = await nextLegacy(display);
    assert.equal(connected.type, "controllerConnected");

    // Display -> controller game frame is delivered canonically.
    display.send({ type: "game", game: "ldl-007", junk: true });
    assert.deepEqual(await nextLegacy(controller), { type: "game", game: "ldl-007" });
    display.send({ type: "game", game: "arcade-library" });
    assert.deepEqual(await nextLegacy(controller), { type: "game", game: "arcade-library" });

    // Controller -> display Home frame is delivered and connection keeps working.
    controller.send({ type: "home" });
    assert.deepEqual(await nextLegacy(display), { type: "home" });
    controller.send({ type: "input", seq: 1, buttons: 0 });
    assert.deepEqual(await nextLegacy(display), { type: "input", seq: 1, buttons: 0 });
  } finally {
    controller.close();
    display.close();
  }
});

// ---------------------------------------------------------------------------
// Native on-screen gamepad (touch-first mobile)
// ---------------------------------------------------------------------------

test("arcade native touch detection and override: desktop fine pointer stays off, ?touch=1 shows working pad, mobile ?touch=0 hides it", { timeout: 60_000 }, async (t) => {
  const desktop = await openArcadeViewport(t, browser, {
    viewport: { width: 1280, height: 800 },
    game: "ldl-001",
    seed: 2,
  });
  const d = await arcadeState(desktop.page);
  assert.equal(d.touchMode, false, "desktop fine pointer should keep touchMode off");
  assert.equal(d.touchHeld, 0);
  assert.equal(d.inputHeld, 0);
  assert.equal(d.remote.touchHeld, 0);
  assert.equal(d.remote.touchRawHeld, 0);
  assert.equal(d.remote.remoteHeld, 0);
  assert.equal(d.remote.held, 0);
  assert.equal(d.remote.localHeld, 0);
  assert.equal(d.nativeGamepad.enabled, false);
  assert.equal(d.nativeGamepad.visible, false);
  assert.deepEqual(d.nativeGamepad.pressed, []);
  assert.equal(d.nativeGamepad.pressedMask, 0);
  assert.equal(d.nativeGamepad.held, 0);
  assert.equal(d.nativeGamepad.profileId, "ldl-001");
  assert.deepEqual(d.nativeGamepad.buttons, expectedMobilePadButtons(GAMES["ldl-001"].controller));
  assert.deepEqual(d.nativeGamepad.labels, { ...GAMES["ldl-001"].controller.labels });
  const stateShape = await desktop.page.evaluate(() => {
    const s = window.__ARCADE_TEST__.getState();
    const app = document.getElementById("arcade-app");
    const pad = document.getElementById("mobile-gamepad");
    return {
      stateKeys: Object.keys(s),
      padKeys: Object.keys(s.nativeGamepad),
      remoteKeys: Object.keys(s.remote),
      padHidden: Boolean(pad?.hidden),
      appNative: app.classList.contains("native-touch"),
      appTouchNative: app.classList.contains("touch-native"),
      appTouchMode: app.dataset.touchMode,
      appPadVisible: app.dataset.padVisible,
      bodyNative: document.body.classList.contains("native-touch"),
      bodyTouchNative: document.body.classList.contains("touch-native"),
      bodyTouchMode: document.body.dataset.touchMode,
    };
  });
  for (const key of ["touchMode", "touchHeld", "inputHeld", "nativeGamepad"]) {
    assert.ok(stateShape.stateKeys.includes(key), `arcade state should expose ${key}`);
  }
  for (const key of [
    "enabled",
    "visible",
    "buttons",
    "pressed",
    "pressedMask",
    "held",
    "labels",
    "layout",
    "profileId",
  ]) {
    assert.ok(stateShape.padKeys.includes(key), `nativeGamepad should expose ${key}`);
  }
  for (const key of ["held", "remoteHeld", "touchHeld", "touchRawHeld", "localHeld"]) {
    assert.ok(stateShape.remoteKeys.includes(key), `remote state should expose ${key}`);
  }
  assert.equal(stateShape.padHidden, true, "desktop pad hidden");
  assert.equal(stateShape.appNative, false);
  assert.equal(stateShape.appTouchNative, false);
  assert.equal(stateShape.appTouchMode, "false");
  assert.equal(stateShape.appPadVisible, "false");
  assert.equal(stateShape.bodyNative, false);
  assert.equal(stateShape.bodyTouchNative, false);
  assert.equal(stateShape.bodyTouchMode, "false");
  assert.equal(await desktop.page.locator("#mobile-gamepad").isHidden(), true);
  assertNoErrors(desktop.errors);

  // Desktop fine-pointer context with the ?touch=1 override shows a usable pad.
  const override = await openArcadeViewport(t, browser, {
    viewport: { width: 390, height: 844 },
    game: "ldl-001",
    seed: 3,
    extra: { touch: "1" },
  });
  const page = override.page;
  const op = await arcadeState(page);
  assert.equal(
    await page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    false,
    "override context should still be fine-pointer",
  );
  assert.equal(op.touchMode, true, "?touch=1 should force touchMode");
  assert.equal(op.nativeGamepad.enabled, true);
  assert.equal(op.nativeGamepad.visible, true);
  assert.equal(op.nativeGamepad.profileId, "ldl-001");
  assert.deepEqual(op.nativeGamepad.buttons, expectedMobilePadButtons(GAMES["ldl-001"].controller));
  assert.equal(await page.locator("#mobile-gamepad").isVisible(), true);
  const overrideChrome = await page.evaluate(() => {
    const app = document.getElementById("arcade-app");
    return {
      native: app.classList.contains("native-touch"),
      touchNative: app.classList.contains("touch-native"),
      touchMode: app.dataset.touchMode,
      padVisible: app.dataset.padVisible,
      bodyNative: document.body.classList.contains("native-touch"),
      bodyTouchNative: document.body.classList.contains("touch-native"),
      bodyTouchMode: document.body.dataset.touchMode,
    };
  });
  assert.deepEqual(overrideChrome, {
    native: true,
    touchNative: true,
    touchMode: "true",
    padVisible: "true",
    bodyNative: true,
    bodyTouchNative: true,
    bodyTouchMode: "true",
  });
  for (const name of expectedMobilePadButtons(GAMES["ldl-001"].controller)) {
    const box = await page.locator(padButtonSelector(name)).boundingBox();
    assert.ok(box && box.width > 0 && box.height > 0, `?touch=1 should show ${name}`);
  }

  // Mouse pointer input on the pad flows through the touch bitmask.
  const upPoint = await padButtonPoint(page, "UP", 1);
  await page.mouse.move(upPoint.x, upPoint.y);
  await page.mouse.down();
  await waitArcade(
    page,
    (bit) => {
      const s = window.__ARCADE_TEST__.getState();
      return (
        s.touchHeld === bit &&
        s.inputHeld === bit &&
        s.nativeGamepad.pressedMask === bit
      );
    },
    BITS.UP,
    2500,
  );
  const upHeld = await arcadeState(page);
  assert.deepEqual(upHeld.nativeGamepad.pressed, ["UP"]);
  assert.equal(upHeld.nativeGamepad.held, BITS.UP);
  assert.equal(upHeld.remote.touchHeld, BITS.UP);
  assert.equal(upHeld.remote.remoteHeld, 0);
  assert.equal(upHeld.remote.held, BITS.UP);
  assert.equal(upHeld.remote.localHeld, BITS.UP);
  assert.equal(await page.locator(padButtonSelector("UP")).getAttribute("aria-pressed"), "true");
  assert.equal(
    await page.locator(padButtonSelector("UP")).evaluate((el) => el.classList.contains("is-pressed")),
    true,
  );
  await page.mouse.up();
  await waitPadCleared(page);
  assert.equal(
    await page.locator(padButtonSelector("UP")).getAttribute("aria-pressed"),
    "false",
  );

  // Mouse click START confirms the title; then A can be held while playing.
  const startPoint = await padButtonPoint(page, "START", 2);
  await page.mouse.move(startPoint.x, startPoint.y);
  await page.mouse.down();
  await page.waitForTimeout(35);
  await page.mouse.up();
  await waitGamePlaying(page, "ldl-001");
  await waitPadCleared(page);
  const aPoint = await padButtonPoint(page, "A", 3);
  await page.mouse.move(aPoint.x, aPoint.y);
  await page.mouse.down();
  await waitArcade(
    page,
    (bit) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.touchHeld === bit && s.inputHeld === bit;
    },
    BITS.A,
    2500,
  );
  const aHeld = await arcadeState(page);
  assert.deepEqual(aHeld.nativeGamepad.pressed, ["A"]);
  assert.equal(aHeld.nativeGamepad.pressedMask, BITS.A);
  await page.mouse.up();
  await waitPadCleared(page);
  assert.equal((await arcadeState(page)).gameState, "playing");
  assertNoErrors(override.errors);

  // A real mobile/touch context can force the pad off with ?touch=0.
  const off = await openMobileArcade(t, browser, {
    game: "ldl-006",
    seed: 4,
    extra: { touch: "0" },
  });
  const offState = await arcadeState(off.page);
  assert.equal(
    await off.page.evaluate(() => matchMedia("(pointer: coarse)").matches),
    true,
    "mobile context should still be coarse-pointer",
  );
  assert.equal(offState.touchMode, false, "?touch=0 should override mobile detection");
  assert.equal(offState.nativeGamepad.enabled, false);
  assert.equal(offState.nativeGamepad.visible, false);
  assert.equal(await off.page.locator("#mobile-gamepad").isHidden(), true);
  const offChrome = await off.page.evaluate(() => {
    const app = document.getElementById("arcade-app");
    const pad = document.getElementById("mobile-gamepad");
    return {
      native: app.classList.contains("native-touch"),
      touchNative: app.classList.contains("touch-native"),
      touchMode: app.dataset.touchMode,
      padVisible: app.dataset.padVisible,
      padHidden: Boolean(pad?.hidden),
    };
  });
  assert.deepEqual(offChrome, {
    native: false,
    touchNative: false,
    touchMode: "false",
    padVisible: "false",
    padHidden: true,
  });
  assertNoErrors(off.errors);
});

test("arcade native mobile library and profiles: touch tabs/stars/tiles, pad hidden in library, all 20 cartridge profiles and aria labels", { timeout: 90_000 }, async (t) => {
  const { page, errors } = await openMobileArcade(t, browser, {});
  let state = await arcadeState(page);
  assert.equal(state.touchMode, true);
  assert.equal(state.view, "library");
  assert.equal(state.nativeGamepad.enabled, true);
  assert.equal(state.nativeGamepad.visible, false, "pad hidden in library");
  assert.equal(state.nativeGamepad.profileId, "arcade-library");
  assert.deepEqual(
    state.nativeGamepad.buttons,
    expectedMobilePadButtons(GAMES["arcade-library"].controller),
  );
  const libraryChrome = await page.evaluate(() => {
    const app = document.getElementById("arcade-app");
    const pad = document.getElementById("mobile-gamepad");
    return {
      view: app.dataset.view,
      native: app.classList.contains("native-touch"),
      touchNative: app.classList.contains("touch-native"),
      touchMode: app.dataset.touchMode,
      padVisible: app.dataset.padVisible,
      padHidden: Boolean(pad?.hidden),
      viewport: { width: innerWidth, height: innerHeight },
      scrollWidth: document.documentElement.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
    };
  });
  assert.equal(libraryChrome.view, "library");
  assert.equal(libraryChrome.native, true);
  assert.equal(libraryChrome.touchNative, true);
  assert.equal(libraryChrome.touchMode, "true");
  assert.equal(libraryChrome.padVisible, "false");
  assert.equal(libraryChrome.padHidden, true);
  assert.ok(libraryChrome.scrollWidth <= libraryChrome.viewport.width);
  assert.ok(libraryChrome.bodyScrollWidth <= libraryChrome.viewport.width);

  // Pairing overlay hides the pad and closing returns to the library state.
  const pairingInfo = await openPairingOverlay(page);
  assert.match(pairingInfo.code, /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/);
  const pairingState = await arcadeState(page);
  assert.equal(pairingState.pairingOpen, true);
  assert.equal(pairingState.nativeGamepad.visible, false, "pad hidden while pairing");
  assert.equal(await page.locator("#mobile-gamepad").isHidden(), true);
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await page.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      const overlay = document.getElementById("pairingOverlay");
      return s.pairingOpen === false && Boolean(overlay?.hidden);
    },
    null,
    { timeout: 4000 },
  );
  assert.equal(await page.locator("#mobile-gamepad").isHidden(), true);

  // Touch tabs, favorite star, and tiles all work without accidental launch.
  await page.locator('.library-tab[data-library-view="favorites"]').tap();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".game-tile").length === 0 &&
      document.getElementById("library-empty")?.hidden === false,
    null,
    { timeout: 2500 },
  );
  assert.equal((await arcadeState(page)).libraryView, "favorites");
  await page.locator('.library-tab[data-library-view="all"]').tap();
  await page.waitForFunction(() => document.querySelectorAll(".game-tile").length === 20, null, {
    timeout: 3000,
  });
  const star = page.locator('.game-tile[data-game-id="ldl-002"] .tile-favorite');
  assert.equal(await star.getAttribute("aria-pressed"), "false");
  await star.tap();
  await page.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.view === "library" && s.favorites.includes("ldl-002");
    },
    null,
    { timeout: 2500 },
  );
  assert.equal(await star.getAttribute("aria-pressed"), "true");
  assert.equal((await arcadeState(page)).view, "library", "star tap must not launch");
  await page.locator('.library-tab[data-library-view="favorites"]').tap();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".game-tile").length === 1 &&
      Boolean(document.querySelector('.game-tile[data-game-id="ldl-002"]')),
    null,
    { timeout: 2500 },
  );
  await page.locator('.library-tab[data-library-view="all"]').tap();
  await page.waitForFunction(() => document.querySelectorAll(".game-tile").length === 20, null, {
    timeout: 3000,
  });
  await page.locator('.game-tile[data-game-id="ldl-001"]').tap();
  await waitGameOpen(page, "ldl-001");
  await waitGameTitle(page, "ldl-001");
  state = await arcadeState(page);
  assert.equal(state.nativeGamepad.visible, true);
  assert.equal(state.nativeGamepad.profileId, "ldl-001");

  for (let index = 0; index < ARCADE_GAME_IDS.length; index += 1) {
    const id = ARCADE_GAME_IDS[index];
    const profile = GAMES[id].controller;
    if (id === "ldl-018") {
      let releaseLoad = null;
      const loadGate = new Promise((resolve) => {
        releaseLoad = resolve;
      });
      await page.route("**/arcade/games/ldl-018.js", async (route) => {
        await loadGate;
        await route.continue().catch(() => {});
      });
      const launchPromise = page.evaluate(
        ({ gameId, seed }) => window.__ARCADE_TEST__.launchGame(gameId, { seed }),
        { gameId: id, seed: 200 + index },
      );
      await page.waitForFunction(
        () => {
          const loading = document.getElementById("loading-overlay");
          const s = window.__ARCADE_TEST__.getState();
          return Boolean(loading && !loading.hidden && s.nativeGamepad.visible === false);
        },
        null,
        { timeout: 3000 },
      );
      const loadingState = await arcadeState(page);
      assert.equal(loadingState.nativeGamepad.visible, false, "pad hidden while loading");
      assert.equal(
        await page.locator("#mobile-gamepad").isHidden(),
        true,
        "pad hidden while loading cartridge",
      );
      releaseLoad();
      await launchPromise;
      await page.unroute("**/arcade/games/ldl-018.js");
    } else {
      await page.evaluate(
        ({ gameId, seed }) => window.__ARCADE_TEST__.launchGame(gameId, { seed }),
        { gameId: id, seed: 200 + index },
      );
    }
    await waitGameOpen(page, id, 8000);
    await waitGameTitle(page, id, 8000);
    const info = await mobilePadSnapshot(page);
    const expectedButtons = expectedMobilePadButtons(profile);
    assert.equal(info.touchMode, true, `${id} touchMode`);
    assert.equal(info.padHidden, false, `${id} pad should show on title`);
    assert.equal(info.padVisibleAttr, "true", `${id} pad data-visible`);
    assert.equal(info.padAriaHidden, "false", `${id} pad aria-hidden`);
    assert.equal(info.state.enabled, true, `${id} pad enabled`);
    assert.equal(info.state.visible, true, `${id} pad state visible`);
    assert.equal(info.state.profileId, id, `${id} profile id`);
    assert.equal(info.state.layout, "portrait", `${id} layout`);
    assert.deepEqual(info.state.buttons, expectedButtons, `${id} pad button list`);
    assert.deepEqual(info.state.labels, { ...profile.labels }, `${id} pad labels`);
    assert.deepEqual(info.state.pressed, [], `${id} pressed reset`);
    assert.equal(info.state.pressedMask, 0, `${id} pressedMask`);
    assert.equal(info.state.held, 0, `${id} held`);

    for (const direction of MOBILE_PAD_DIRECTIONS) {
      const control = info.controls[direction];
      assert.ok(control, `${id} renders ${direction}`);
      assert.equal(control.visible, true, `${id} ${direction} visible`);
      assert.equal(control.hiddenAttr, false, `${id} ${direction} not hidden`);
      assert.equal(
        control.ariaLabel,
        direction.charAt(0) + direction.slice(1).toLowerCase(),
        `${id} ${direction} aria label`,
      );
      assert.ok(control.glyphText.length > 0, `${id} ${direction} glyph`);
    }

    const allowedA = profile.buttons.includes("A");
    const allowedB = profile.buttons.includes("B");
    for (const name of ["A", "B", "X", "Y"]) {
      const allowed = profile.buttons.includes(name);
      const control = info.controls[name];
      assert.ok(control, `${id} renders ${name}`);
      assert.equal(control.hiddenAttr, !allowed, `${id} ${name} hidden attr`);
      assert.equal(control.visible, allowed, `${id} ${name} visibility`);
      if (allowed) {
        const fallback = name === "A" ? "Action" : name === "B" ? "Back" : "Extra";
        const expectedLabel = String(profile.labels[name] ?? fallback);
        assert.equal(control.labelText, expectedLabel, `${id} ${name} label`);
        assert.equal(control.ariaLabel, `${name} — ${expectedLabel}`, `${id} ${name} aria`);
        assert.equal(control.keyText, name, `${id} ${name} key`);
      }
    }
    assert.equal(
      info.actionRowHidden,
      !(allowedA || allowedB),
      `${id} action row hidden when no A/B`,
    );
    const startLabel = String(profile.labels.START ?? "Start");
    const startControl = info.controls.START;
    assert.ok(startControl, `${id} renders START`);
    assert.equal(startControl.visible, true, `${id} START visible`);
    assert.equal(startControl.hiddenAttr, false, `${id} START not hidden`);
    assert.equal(startControl.labelText, startLabel, `${id} START label`);
    assert.equal(startControl.keyText, "START", `${id} START key`);
    assert.equal(startControl.ariaLabel, `START — ${startLabel}`, `${id} START aria`);
  }

  await page.evaluate(() => window.__ARCADE_TEST__.home());
  await waitArcade(page, () => window.__ARCADE_TEST__.getState().view === "library");
  state = await arcadeState(page);
  assert.equal(state.nativeGamepad.visible, false);
  assert.equal(state.nativeGamepad.profileId, "arcade-library");
  assert.equal(await page.locator("#mobile-gamepad").isHidden(), true);
  assertNoErrors(errors);
});

test("arcade native mobile gameplay: touch START, D-pad hold/slide/diagonal, A/B multitouch, pointercancel/blur/visibility clear bits", { timeout: 75_000 }, async (t) => {
  const { page, errors, cdp } = await openMobileArcade(t, browser, {
    game: "ldl-001",
    seed: 7,
  });
  let state = await arcadeState(page);
  assert.equal(state.touchMode, true);
  assert.equal(state.gameState, "title");
  assert.equal(state.nativeGamepad.visible, true);
  assert.equal(state.touchHeld, 0);
  assert.equal(state.inputHeld, 0);

  // Touch START confirms the title and leaves no stuck input.
  await tapPadButton(page, cdp, "START", 1);
  await waitGamePlaying(page, "ldl-001");
  await waitPadCleared(page);
  state = await arcadeState(page);
  assert.equal(state.paused, false);
  assert.equal(state.touchHeld, 0);
  assert.equal(state.inputHeld, 0);
  assert.equal(state.nativeGamepad.visible, true);

  // D-pad press/hold: state, DOM pressed classes, and remote mirrors all sync.
  const upPoint = await padButtonPoint(page, "UP", 1);
  await touchStart(cdp, [upPoint]);
  await waitArcade(
    page,
    (bit) => {
      const s = window.__ARCADE_TEST__.getState();
      return (
        s.touchHeld === bit &&
        s.inputHeld === bit &&
        s.nativeGamepad.pressedMask === bit
      );
    },
    BITS.UP,
    2500,
  );
  let held = await arcadeState(page);
  assert.equal(held.nativeGamepad.held, BITS.UP);
  assert.deepEqual(held.nativeGamepad.pressed, ["UP"]);
  assert.equal(held.remote.touchHeld, BITS.UP);
  assert.equal(held.remote.touchRawHeld, BITS.UP);
  assert.equal(held.remote.remoteHeld, 0);
  assert.equal(held.remote.held, BITS.UP);
  assert.equal(held.remote.localHeld, BITS.UP);
  const upDom = await page.evaluate(() => {
    const el = document.querySelector('#mobile-gamepad [data-button="UP"]');
    const root = document.getElementById("mobile-gamepad");
    return {
      pressed: el.classList.contains("is-pressed"),
      aria: el.getAttribute("aria-pressed"),
      rootPressed: root.dataset.pressed,
      rootMask: root.dataset.pressedMask,
    };
  });
  assert.deepEqual(upDom, {
    pressed: true,
    aria: "true",
    rootPressed: "UP",
    rootMask: String(BITS.UP),
  });

  // Slide the held pointer from UP to RIGHT.
  const rightPoint = await padButtonPoint(page, "RIGHT", 1);
  await touchMove(cdp, [rightPoint]);
  await waitArcade(
    page,
    (bit) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.touchHeld === bit && s.nativeGamepad.pressedMask === bit;
    },
    BITS.RIGHT,
    2500,
  );
  held = await arcadeState(page);
  assert.deepEqual(held.nativeGamepad.pressed, ["RIGHT"]);
  assert.equal(held.inputHeld, BITS.RIGHT);
  const slideDom = await page.evaluate(() => ({
    up: document.querySelector('#mobile-gamepad [data-button="UP"]').classList.contains("is-pressed"),
    right: document
      .querySelector('#mobile-gamepad [data-button="RIGHT"]')
      .classList.contains("is-pressed"),
    upAria: document
      .querySelector('#mobile-gamepad [data-button="UP"]')
      .getAttribute("aria-pressed"),
  }));
  assert.deepEqual(slideDom, { up: false, right: true, upAria: "false" });

  // Diagonal slide inside the D-pad yields UP + RIGHT.
  const dpadRect = await page.locator("#mobile-dpad").boundingBox();
  assert.ok(dpadRect && dpadRect.width > 0 && dpadRect.height > 0);
  const diagonalPoint = {
    x: Math.round(dpadRect.x + dpadRect.width * 0.78),
    y: Math.round(dpadRect.y + dpadRect.height * 0.22),
    id: 1,
  };
  await touchMove(cdp, [diagonalPoint]);
  const diagonalMask = BITS.UP | BITS.RIGHT;
  await waitArcade(
    page,
    (mask) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.touchHeld === mask && s.inputHeld === mask;
    },
    diagonalMask,
    2500,
  );
  held = await arcadeState(page);
  assert.equal(held.nativeGamepad.pressedMask, diagonalMask);
  assert.deepEqual(held.nativeGamepad.pressed, ["UP", "RIGHT"]);

  // Multitouch: hold the diagonal D-pad while adding A and B fingers.
  const aPoint = await padButtonPoint(page, "A", 2);
  await touchStart(cdp, [diagonalPoint, aPoint]);
  const diagonalAMask = diagonalMask | BITS.A;
  await waitArcade(
    page,
    (mask) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.touchHeld === mask && s.inputHeld === mask;
    },
    diagonalAMask,
    2500,
  );
  const bPoint = await padButtonPoint(page, "B", 3);
  await touchStart(cdp, [diagonalPoint, aPoint, bPoint]);
  const allMask = diagonalAMask | BITS.B;
  await waitArcade(
    page,
    (mask) => {
      const s = window.__ARCADE_TEST__.getState();
      return s.touchHeld === mask && s.inputHeld === mask;
    },
    allMask,
    2500,
  );
  const multi = await arcadeState(page);
  assert.equal(multi.touchHeld, allMask);
  assert.equal(multi.inputHeld, allMask);
  assert.equal(multi.remote.held, allMask);
  assert.equal(multi.nativeGamepad.pressedMask, allMask);
  assert.deepEqual(multi.nativeGamepad.pressed, ["UP", "RIGHT", "A", "B"]);
  const multiDom = await page.evaluate(() => {
    const root = document.getElementById("mobile-gamepad");
    return {
      pressedClasses: root.querySelectorAll(".is-pressed").length,
      pressedAttrTrue: root.querySelectorAll('[aria-pressed="true"]').length,
      rootPressed: root.dataset.pressed,
      rootMask: root.dataset.pressedMask,
    };
  });
  assert.equal(multiDom.pressedClasses, 4, "D-pad diagonal + A + B all highlighted");
  assert.equal(multiDom.pressedAttrTrue, 4);
  assert.equal(multiDom.rootPressed, "UP RIGHT A B");
  assert.equal(multiDom.rootMask, String(allMask));
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  const clearedDom = await page.evaluate(() => {
    const root = document.getElementById("mobile-gamepad");
    return {
      pressedClasses: root.querySelectorAll(".is-pressed").length,
      pressedAttrTrue: root.querySelectorAll('[aria-pressed="true"]').length,
      rootPressed: root.dataset.pressed,
      rootMask: root.dataset.pressedMask,
    };
  });
  assert.deepEqual(clearedDom, {
    pressedClasses: 0,
    pressedAttrTrue: 0,
    rootPressed: "",
    rootMask: "0",
  });

  // Individual A and B taps map to their bits and release cleanly.
  await touchStart(cdp, [aPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.A,
    2000,
  );
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  await touchStart(cdp, [bPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.B,
    2000,
  );
  assert.deepEqual((await arcadeState(page)).nativeGamepad.pressed, ["B"]);
  await touchEnd(cdp, []);
  await waitPadCleared(page);

  // pointercancel clears held D-pad input without leaving capture/classes.
  await touchStart(cdp, [rightPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.RIGHT,
    2000,
  );
  await touchCancel(cdp);
  await waitPadCleared(page);
  const afterCancel = await page.evaluate(() => {
    const root = document.getElementById("mobile-gamepad");
    return {
      captured: Array.from(root.querySelectorAll("[data-button]")).some((el) =>
        el.hasPointerCapture?.(1),
      ),
      pressedClasses: root.querySelectorAll(".is-pressed").length,
      rootPressed: root.dataset.pressed,
      rootMask: root.dataset.pressedMask,
    };
  });
  assert.deepEqual(afterCancel, {
    captured: false,
    pressedClasses: 0,
    rootPressed: "",
    rootMask: "0",
  });

  // Window blur clears held input; pad works again afterwards.
  await touchStart(cdp, [upPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.UP,
    2000,
  );
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await waitPadCleared(page);
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  await touchStart(cdp, [rightPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.RIGHT,
    2000,
  );
  await touchEnd(cdp, []);
  await waitPadCleared(page);

  // Document visibility hidden clears held input; pad recovers afterwards.
  await touchStart(cdp, [upPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.UP,
    2000,
  );
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await waitPadCleared(page);
  await page.evaluate(() => {
    delete document.visibilityState;
  });
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  await touchStart(cdp, [aPoint]);
  await waitArcade(
    page,
    (bit) => window.__ARCADE_TEST__.getState().touchHeld === bit,
    BITS.A,
    2000,
  );
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  assertNoErrors(errors);

  // D-pad hold on Dust Circuit accelerates and advances game state/canvas.
  await page.goto(arcadeUrl({ game: "ldl-019", seed: 3 }), { waitUntil: "load" });
  await page.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return s && s.currentGameId === "ldl-019" && s.gameState === "title";
    },
    null,
    { timeout: 10000 },
  );
  await tapPadButton(page, cdp, "START", 1);
  await waitGamePlaying(page, "ldl-019");
  await waitPadCleared(page);
  const beforeMove = await arcadeState(page);
  const beforeDist = Number(/DIST\s+(\d+)%/.exec(beforeMove.label || "")?.[1] || 0);
  const beforeCanvas = await canvasInfo(page);
  const upPoint2 = await padButtonPoint(page, "UP", 1);
  await touchStart(cdp, [upPoint2]);
  await waitArcade(
    page,
    ({ bit, before }) => {
      const s = window.__ARCADE_TEST__.getState();
      const match = /DIST\s+(\d+)%/.exec(s.label || "");
      return s.inputHeld === bit && Boolean(match) && Number(match[1]) > before;
    },
    { bit: BITS.UP, before: beforeDist },
    6000,
  );
  const duringMove = await arcadeState(page);
  assert.equal(duringMove.paused, false);
  assert.equal(duringMove.gameState, "playing");
  assert.ok(duringMove.inputHeld & BITS.UP);
  assert.notEqual(duringMove.label, beforeMove.label, "D-pad hold should change game state label");
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  const afterMove = await arcadeState(page);
  const afterCanvas = await canvasInfo(page);
  assert.notEqual(afterMove.game.seed, undefined);
  assert.notEqual(afterCanvas.hash, beforeCanvas.hash, "D-pad hold should advance the canvas");
  assert.match(afterMove.label, /DIST\s+\d+%/);
  assert.equal(afterMove.touchHeld, 0);
  assert.equal(afterMove.inputHeld, 0);
  assertNoErrors(errors);
});

test("arcade native mobile lifecycle: pause Resume above pad, result Retry, launch tip/title, Home hides pad, pad touches do not pin overlay bar", { timeout: 90_000 }, async (t) => {
  const { page, errors, cdp } = await openMobileArcade(t, browser, {
    game: "ldl-007",
    seed: 5,
  });
  assert.equal(await page.locator("#game-meta").getAttribute("aria-hidden"), "true");
  assert.equal((await arcadeState(page)).nativeGamepad.visible, true);

  // Touch START starts the run and reveals the transient launch tip.
  await tapPadButton(page, cdp, "START", 1);
  await waitGamePlaying(page, "ldl-007");
  await waitPadCleared(page);
  await waitLaunchTip(page, true, 1500);
  assert.equal((await arcadeState(page)).nativeGamepad.visible, true);

  // Touch START pauses; normal pause hides pad and overlay stays on top.
  await tapPadButton(page, cdp, "START", 1);
  await page.waitForFunction(
    () => window.__ARCADE_TEST__.getState().paused === true,
    null,
    { timeout: 2500 },
  );
  await waitPadCleared(page);
  const paused = await arcadeState(page);
  assert.equal(paused.nativeGamepad.visible, false, "pad hidden on normal pause");
  assert.equal(await page.locator("#mobile-gamepad").isHidden(), true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  const pauseHit = await page.evaluate(() => {
    const overlay = document.getElementById("pause-overlay");
    const button = document.getElementById("pause-resume-btn");
    const rect = button.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      buttonHit: hit === button || button.contains(hit),
      overlayHit: hit === overlay || overlay.contains(hit),
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
      viewport: { width: innerWidth, height: innerHeight },
    };
  });
  assert.equal(pauseHit.buttonHit, true, "Resume button should be the hit target");
  assert.equal(pauseHit.overlayHit, true);
  assert.ok(pauseHit.rect.x >= 0 && pauseHit.rect.y >= 0);
  assert.ok(pauseHit.rect.x + pauseHit.rect.width <= pauseHit.viewport.width + 1);
  assert.ok(pauseHit.rect.y + pauseHit.rect.height <= pauseHit.viewport.height + 1);

  const resumeBox = await page.locator("#pause-resume-btn").boundingBox();
  assert.ok(resumeBox && resumeBox.width > 0 && resumeBox.height > 0);
  await page.touchscreen.tap(
    resumeBox.x + resumeBox.width / 2,
    resumeBox.y + resumeBox.height / 2,
  );
  await page.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.paused === false && s.gameState === "playing";
    },
    null,
    { timeout: 2500 },
  );
  await waitPadCleared(page);
  const resumed = await arcadeState(page);
  assert.equal(resumed.nativeGamepad.visible, true);
  assert.equal(resumed.nativeGamepad.pressedMask, 0);
  assert.equal(resumed.touchHeld, 0);
  assert.equal(resumed.inputHeld, 0);
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);

  // Hard-drop with touch B until the result overlay appears.
  let dropTaps = 0;
  while (dropTaps < 80) {
    const s = await arcadeState(page);
    if (s.game.ended) break;
    const bPoint = await padButtonPoint(page, "B", 4);
    await touchStart(cdp, [bPoint]);
    await touchEnd(cdp, []);
    await page.waitForTimeout(18);
    dropTaps += 1;
  }
  await page.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.game.ended === true && s.gameState === "over";
    },
    null,
    { timeout: 5000 },
  );
  await waitPadCleared(page);
  const over = await arcadeState(page);
  assert.ok(over.score > 0);
  assert.equal(over.nativeGamepad.visible, false, "pad hidden on result overlay");
  assert.equal(await page.locator("#mobile-gamepad").isHidden(), true);
  assert.equal(await page.locator("#result-overlay").isVisible(), true);
  const resultRetry = await page.evaluate(() => {
    const button = document.getElementById("result-retry-btn");
    const home = document.getElementById("result-home-btn");
    const rect = button.getBoundingClientRect();
    const homeRect = home.getBoundingClientRect();
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return {
      hit: hit === button || button.contains(hit),
      x: rect.x + rect.width / 2,
      y: rect.y + rect.height / 2,
      retrySize: { width: rect.width, height: rect.height },
      homeSize: { width: homeRect.width, height: homeRect.height },
    };
  });
  assert.equal(resultRetry.hit, true, "result Retry should be touchable");
  assert.ok(
    resultRetry.retrySize.width >= 44 && resultRetry.retrySize.height >= 44,
    `result Retry should be at least 44px (got ${resultRetry.retrySize.width}x${resultRetry.retrySize.height})`,
  );
  assert.ok(
    resultRetry.homeSize.width >= 44 && resultRetry.homeSize.height >= 44,
    `result Library should be at least 44px (got ${resultRetry.homeSize.width}x${resultRetry.homeSize.height})`,
  );
  await page.touchscreen.tap(resultRetry.x, resultRetry.y);
  await waitArcade(
    page,
    (previousSeed) => {
      const s = window.__ARCADE_TEST__.getState();
      return (
        s.game.ended === false &&
        s.gameState === "playing" &&
        s.game.seed !== previousSeed &&
        s.score === 0 &&
        s.level === 1
      );
    },
    over.game.seed,
    4000,
  );
  await waitPadCleared(page);
  await waitLaunchTip(page, true, 1500);
  const retried = await arcadeState(page);
  assert.equal(await page.locator("#result-overlay").isVisible(), false);
  assert.equal(retried.nativeGamepad.visible, true);
  assert.equal(retried.nativeGamepad.pressedMask, 0);
  assert.equal(retried.touchHeld, 0);
  assert.equal(retried.inputHeld, 0);
  assert.equal(retried.gameState, "playing");

  // Pad touches must not pin the auto-hiding overlay bar.
  const retryAt = Date.now();
  const aBox = await page.locator(padButtonSelector("A")).boundingBox();
  assert.ok(aBox && aBox.width > 0 && aBox.height > 0);
  for (let i = 0; i < 12; i += 1) {
    if (Date.now() - retryAt > 4300) break;
    await page.touchscreen.tap(aBox.x + aBox.width / 2, aBox.y + aBox.height / 2);
    await page.waitForTimeout(340);
  }
  const remaining = 4600 - (Date.now() - retryAt);
  if (remaining > 0) await page.waitForTimeout(remaining);
  const barState = await page.evaluate(() => {
    const bar = document.getElementById("game-overlay-bar");
    return {
      hiddenClass: bar.classList.contains("is-hidden"),
      aria: bar.getAttribute("aria-hidden"),
      dataVisible: bar.dataset.visible,
    };
  });
  assert.equal(barState.hiddenClass, true, "pad touches should not keep the overlay bar visible");
  assert.equal(barState.aria, "true");
  assert.equal(barState.dataVisible, "false");

  // Non-pad touch on the canvas reveals the bar; touch Library returns home.
  const canvasBox = await page.locator("#game-canvas").boundingBox();
  assert.ok(canvasBox && canvasBox.width > 0 && canvasBox.height > 0);
  await page.touchscreen.tap(
    canvasBox.x + canvasBox.width / 2,
    canvasBox.y + canvasBox.height / 2,
  );
  await page.waitForFunction(
    () => document.getElementById("game-overlay-bar")?.classList.contains("is-hidden") === false,
    null,
    { timeout: 2000 },
  );
  const homeBox = await page.locator("#game-home-btn").boundingBox();
  assert.ok(homeBox && homeBox.width > 0 && homeBox.height > 0);
  await page.touchscreen.tap(homeBox.x + homeBox.width / 2, homeBox.y + homeBox.height / 2);
  await page.waitForFunction(() => window.__ARCADE_TEST__.getState().view === "library", null, {
    timeout: 3000,
  });
  await waitPadCleared(page);
  const homeState = await arcadeState(page);
  assert.equal(homeState.nativeGamepad.visible, false);
  assert.equal(homeState.nativeGamepad.enabled, true);
  assert.equal(homeState.nativeGamepad.profileId, "arcade-library");
  assert.equal(await page.locator("#mobile-gamepad").isHidden(), true);
  assert.equal(homeState.currentGameId, null);

  // Title behavior again: tip hidden, touch A starts the run, tip appears.
  await page.locator('.game-tile[data-game-id="ldl-007"]').tap();
  await waitGameOpen(page, "ldl-007");
  await waitGameTitle(page, "ldl-007");
  assert.equal(
    await page.locator("#game-meta").getAttribute("aria-hidden"),
    "true",
    "launch tip hidden on title",
  );
  assert.equal((await arcadeState(page)).nativeGamepad.visible, true);
  await tapPadButton(page, cdp, "A", 1);
  await waitGamePlaying(page, "ldl-007");
  await waitPadCleared(page);
  await waitLaunchTip(page, true, 1500);
  const startedByA = await arcadeState(page);
  assert.equal(startedByA.paused, false);
  assert.equal(startedByA.touchHeld, 0);
  assert.equal(startedByA.inputHeld, 0);
  assert.equal(startedByA.nativeGamepad.visible, true);
  assertNoErrors(errors);
});

test("arcade native mobile reconnect: requireStart gates touch A, pause overlay stays above gated pad, touch START clears gate and resumes", { timeout: 80_000 }, async (t) => {
  const arcade = await pairMobileArcade(t, browser, {});
  const { page, errors, cdp, controller, controllerContext, controllerErrors, code } = arcade;
  assert.equal((await arcadeState(page)).nativeGamepad.visible, false, "pad hidden in library");

  await page.locator('.game-tile[data-game-id="ldl-019"]').tap();
  await waitGameOpen(page, "ldl-019");
  await waitGameTitle(page, "ldl-019");
  await tapPadButton(page, cdp, "START", 1);
  await waitGamePlaying(page, "ldl-019");
  await waitPadCleared(page);

  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await waitArcade(
    page,
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.paused === true && s.requireStart === true;
    },
    null,
    5000,
  );
  let gated = await arcadeState(page);
  assert.equal(gated.requireStart, true);
  assert.equal(gated.paused, true);
  assert.equal(gated.touchHeld, 0);
  assert.equal(gated.inputHeld, 0);
  assert.equal(gated.nativeGamepad.visible, true, "pad available for touch START gating");
  assert.equal(await page.locator("#mobile-gamepad").isVisible(), true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), true);
  assert.match((await page.locator("#pause-note").textContent()) || "", /Controller disconnected/i);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "arcade-library",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  await page.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return s.remote.requireStart === true && s.connection?.controllerConnected === true;
    },
    null,
    { timeout: 5000 },
  );

  // Narrow landscape-overlay puts the pad over the canvas under the overlay.
  await page.setViewportSize({ width: 667, height: 375 });
  await page.waitForFunction(
    () => window.__ARCADE_TEST__.getState().nativeGamepad.layout === "landscape-overlay",
    null,
    { timeout: 3000 },
  );
  await page.waitForTimeout(120);
  gated = await arcadeState(page);
  assert.equal(gated.paused, true);
  assert.equal(gated.requireStart, true);
  assert.equal(gated.nativeGamepad.visible, true);
  const layerHit = await page.evaluate(() => {
    const pad = document.getElementById("mobile-gamepad");
    const overlay = document.getElementById("pause-overlay");
    const resume = document.getElementById("pause-resume-btn");
    const right = pad.querySelector('[data-button="RIGHT"]').getBoundingClientRect();
    const rightHit = document.elementFromPoint(
      right.x + right.width / 2,
      right.y + right.height / 2,
    );
    const resumeRect = resume.getBoundingClientRect();
    const resumeHit = document.elementFromPoint(
      resumeRect.x + resumeRect.width / 2,
      resumeRect.y + resumeRect.height / 2,
    );
    return {
      padHit: Boolean(rightHit && pad.contains(rightHit)),
      overlayHit: Boolean(rightHit && (rightHit === overlay || overlay.contains(rightHit))),
      resumeHit: Boolean(resumeHit && (resumeHit === resume || resume.contains(resumeHit))),
      padZ: Number(getComputedStyle(pad).zIndex),
      overlayZ: Number(getComputedStyle(overlay).zIndex),
    };
  });
  assert.equal(layerHit.padHit, false, "pause overlay should intercept touches over the pad");
  assert.equal(layerHit.overlayHit, true);
  assert.equal(layerHit.resumeHit, true);
  assert.ok(layerHit.overlayZ > layerHit.padZ, "overlay z-index must sit above pad");

  // A is visible on the pad but must not bypass requireStart or advance the game.
  const beforeA = await arcadeState(page);
  const aPoint = await padButtonPoint(page, "A", 2);
  await touchStart(cdp, [aPoint]);
  await waitArcade(
    page,
    (bit) => (window.__ARCADE_TEST__.getState().touchHeld & bit) === bit,
    BITS.A,
    2000,
  );
  await page.waitForTimeout(250);
  const duringA = await arcadeState(page);
  assert.equal(duringA.paused, true, "A must not resume gated pause");
  assert.equal(duringA.requireStart, true, "A must not clear requireStart");
  assert.equal(duringA.time, beforeA.time, "A must not advance the gated game");
  assert.equal(duringA.gameState, "playing");
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  const afterA = await arcadeState(page);
  assert.equal(afterA.paused, true);
  assert.equal(afterA.requireStart, true);
  assert.equal(afterA.time, beforeA.time);

  // Touch START clears the reconnect gate and resumes with no stuck bits.
  const beforeStart = await arcadeState(page);
  await touchStart(cdp, [await padButtonPoint(page, "START", 3)]);
  await touchEnd(cdp, []);
  await waitArcade(
    page,
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return (
        s.paused === false &&
        s.requireStart === false &&
        s.touchHeld === 0 &&
        s.inputHeld === 0 &&
        s.nativeGamepad.pressedMask === 0
      );
    },
    null,
    3000,
  );
  await waitPadCleared(page);
  const resumed = await arcadeState(page);
  assert.equal(resumed.paused, false);
  assert.equal(resumed.requireStart, false);
  assert.equal(resumed.nativeGamepad.visible, true);
  assert.equal(await page.locator("#pause-overlay").isVisible(), false);
  await page.waitForFunction(
    (previousTime) => window.__ARCADE_TEST__.getState().time < previousTime,
    beforeStart.time,
    { timeout: 3500 },
  );
  await page.waitForFunction(
    () => document.getElementById("game-connection-text")?.textContent === "Connected",
    null,
    { timeout: 3000 },
  );

  // Pad still drives the resumed game.
  const rightPoint = await padButtonPoint(page, "RIGHT", 1);
  await touchStart(cdp, [rightPoint]);
  await waitArcade(
    page,
    (bit) => (window.__ARCADE_TEST__.getState().inputHeld & bit) === bit,
    BITS.RIGHT,
    2000,
  );
  await touchEnd(cdp, []);
  await waitPadCleared(page);
  assertNoErrors(errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("arcade native mobile layout: 390x844, 320x568, 844x390, 667x375 canvas/pad geometry, overlay corners, no overflow or errors", { timeout: 90_000 }, async (t) => {
  const viewports = [
    { width: 390, height: 844, layout: "portrait" },
    { width: 320, height: 568, layout: "portrait" },
    { width: 844, height: 390, layout: "landscape-side" },
    { width: 667, height: 375, layout: "landscape-overlay" },
  ];
  for (const vp of viewports) {
    const label = `${vp.width}x${vp.height}`;
    const { page, errors } = await openMobileArcade(t, browser, { viewport: vp });
    const library = await page.evaluate(() => {
      const pad = document.getElementById("mobile-gamepad");
      return {
        view: window.__ARCADE_TEST__.getState().view,
        padHidden: Boolean(pad?.hidden),
        padVisibleAttr: pad?.dataset.visible,
        tiles: document.querySelectorAll(".game-tile").length,
        stars: document.querySelectorAll(".game-tile .tile-favorite").length,
        scrollWidth: document.documentElement.scrollWidth,
        bodyScrollWidth: document.body.scrollWidth,
        width: innerWidth,
      };
    });
    assert.equal(library.view, "library", `${label} library view`);
    assert.equal(library.padHidden, true, `${label} library hides pad`);
    assert.equal(library.padVisibleAttr, "false", `${label} library pad data-visible`);
    assert.equal(library.tiles, 20, `${label} library tiles`);
    assert.equal(library.stars, 20, `${label} library stars`);
    assert.ok(library.scrollWidth <= library.width, `${label} library no horizontal overflow`);
    assert.ok(library.bodyScrollWidth <= library.width, `${label} library body no overflow`);

    await page.locator('.game-tile[data-game-id="ldl-001"]').tap();
    await waitGameOpen(page, "ldl-001");
    await waitGameTitle(page, "ldl-001");
    const info = await page.evaluate(() => {
      const rect = (el) => {
        if (!el) return null;
        const box = el.getBoundingClientRect();
        return {
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
        };
      };
      const visible = (el) => {
        if (!el) return false;
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          box.width > 0 &&
          box.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity) > 0
        );
      };
      const app = document.getElementById("arcade-app");
      const pad = document.getElementById("mobile-gamepad");
      const canvas = document.getElementById("game-canvas");
      const dpad = document.getElementById("mobile-dpad");
      const actions = pad?.querySelector(".mobile-actions");
      const bar = document.getElementById("game-overlay-bar");
      const pauseOverlay = document.getElementById("pause-overlay");
      const meta = document.getElementById("game-meta");
      const state = window.__ARCADE_TEST__.getState();
      const canvasRect = canvas.getBoundingClientRect();
      const canvasCenterHit = document.elementFromPoint(
        canvasRect.x + canvasRect.width / 2,
        canvasRect.y + canvasRect.height / 2,
      );
      const buttons = Array.from(pad.querySelectorAll("[data-button]"))
        .filter(visible)
        .map((el) => ({ name: el.dataset.button, ...rect(el) }));
      return {
        viewport: {
          width: innerWidth,
          height: innerHeight,
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
        },
        state: {
          touchMode: state.touchMode,
          touchHeld: state.touchHeld,
          inputHeld: state.inputHeld,
          native: state.nativeGamepad,
        },
        app: {
          view: app.dataset.view,
          touchMode: app.dataset.touchMode,
          padVisible: app.dataset.padVisible,
          native: app.classList.contains("native-touch"),
          touchNative: app.classList.contains("touch-native"),
        },
        pad: {
          hidden: Boolean(pad.hidden),
          layout: pad.dataset.layout,
          display: getComputedStyle(pad).display,
          zIndex: Number(getComputedStyle(pad).zIndex),
          rect: rect(pad),
        },
        overlayBar: {
          visible: visible(bar),
          zIndex: Number(getComputedStyle(bar).zIndex),
          rect: rect(bar),
        },
        pauseOverlayZ: Number(getComputedStyle(pauseOverlay).zIndex),
        metaZ: Number(getComputedStyle(meta).zIndex),
        canvas: rect(canvas),
        canvasVisible: visible(canvas),
        dpad: rect(dpad),
        actions: rect(actions),
        buttons,
        canvasCenterHitInPad: Boolean(pad.contains(canvasCenterHit)),
        actionRowHidden: Boolean(pad.querySelector(".mobile-action-main")?.hidden),
        extraActionRowHidden: Boolean(pad.querySelector(".mobile-action-row-extra")?.hidden),
      };
    });

    assert.equal(info.state.touchMode, true, `${label} touchMode`);
    assert.equal(info.state.touchHeld, 0, `${label} touchHeld idle`);
    assert.equal(info.state.inputHeld, 0, `${label} inputHeld idle`);
    assert.equal(info.state.native.enabled, true, `${label} pad enabled`);
    assert.equal(info.state.native.visible, true, `${label} pad visible state`);
    assert.equal(info.state.native.profileId, "ldl-001", `${label} profile`);
    assert.equal(info.state.native.layout, vp.layout, `${label} state layout`);
    assert.deepEqual(
      info.state.native.buttons,
      expectedMobilePadButtons(GAMES["ldl-001"].controller),
      `${label} buttons`,
    );
    assert.equal(info.app.view, "game", `${label} game view`);
    assert.equal(info.app.touchMode, "true", `${label} app touchMode`);
    assert.equal(info.app.padVisible, "true", `${label} app padVisible`);
    assert.equal(info.app.native, true, `${label} app native-touch`);
    assert.equal(info.app.touchNative, true, `${label} app touch-native`);
    assert.equal(info.pad.hidden, false, `${label} pad shown`);
    assert.equal(info.pad.layout, vp.layout, `${label} pad dom layout`);
    assert.equal(info.canvasVisible, true, `${label} canvas visible`);
    assert.equal(info.canvasCenterHitInPad, false, `${label} pad layer does not block canvas`);
    assert.ok(info.pad.zIndex < info.pauseOverlayZ, `${label} pause overlay above pad`);
    assert.ok(info.pad.zIndex < info.overlayBar.zIndex, `${label} overlay bar above pad`);
    assert.ok(info.overlayBar.visible, `${label} overlay bar visible on launch`);
    assert.ok(
      info.overlayBar.rect.left >= -0.5 &&
        info.overlayBar.rect.top >= -0.5 &&
        info.overlayBar.rect.right <= vp.width + 0.5 &&
        info.overlayBar.rect.bottom <= vp.height + 0.5,
      `${label} overlay bar inside viewport without corner overflow`,
    );
    assert.ok(
      info.viewport.scrollWidth <= info.viewport.width,
      `${label} document no horizontal overflow`,
    );
    assert.ok(
      info.viewport.bodyScrollWidth <= info.viewport.width,
      `${label} body no horizontal overflow`,
    );
    assert.ok(
      info.viewport.scrollHeight <= info.viewport.height + 1,
      `${label} game view fits viewport height`,
    );

    const fitW = Math.min(vp.width, (vp.height * 4) / 3);
    const fitH = (fitW * 3) / 4;
    assert.ok(
      Math.abs(info.canvas.width - fitW) <= 2 &&
        Math.abs(info.canvas.height - fitH) <= 2,
      `${label} canvas 4:3 fit (${info.canvas.width}x${info.canvas.height}, expected ${fitW}x${fitH})`,
    );
    assert.ok(
      Math.abs(info.canvas.x - (vp.width - info.canvas.width) / 2) <= 2,
      `${label} canvas horizontally centered`,
    );
    assert.ok(
      info.canvas.x >= -1 &&
        info.canvas.y >= -1 &&
        info.canvas.x + info.canvas.width <= vp.width + 1 &&
        info.canvas.y + info.canvas.height <= vp.height + 1,
      `${label} canvas inside viewport`,
    );

    if (vp.layout === "portrait") {
      assert.ok(
        info.canvas.width >= vp.width - 1,
        `${label} portrait canvas should fill viewport width`,
      );
      assert.ok(
        Math.abs(info.canvas.height - vp.width * 0.75) <= 2,
        `${label} portrait canvas should be ~${Math.round(vp.width * 0.75)}px tall`,
      );
      assert.ok(
        info.canvas.y >= 40 && info.canvas.y <= 60,
        `${label} portrait canvas sits below the overlay-bar clearance (y=${info.canvas.y})`,
      );
      assert.ok(
        info.dpad.top > info.canvas.bottom + 4,
        `${label} D-pad in bottom deck below canvas (${info.dpad.top} vs ${info.canvas.bottom})`,
      );
      assert.ok(
        info.actions.top > info.canvas.bottom + 4,
        `${label} actions in bottom deck below canvas (${info.actions.top} vs ${info.canvas.bottom})`,
      );
      assert.ok(
        info.dpad.bottom <= vp.height + 0.5 && info.actions.bottom <= vp.height + 0.5,
        `${label} deck controls inside viewport height`,
      );
    } else {
      assert.ok(
        info.canvas.height >= vp.height - 1,
        `${label} landscape canvas should fill viewport height`,
      );
      if (vp.layout === "landscape-side") {
        assert.ok(
          Math.abs(info.canvas.width - 520) <= 2,
          `${label} landscape-side canvas should be 520px wide`,
        );
        assert.ok(
          Math.abs(info.canvas.x - (vp.width - info.canvas.width) / 2) <= 2,
          `${label} landscape-side canvas centered`,
        );
        assert.ok(
          info.dpad.right <= info.canvas.x + 0.5,
          `${label} D-pad in left letterbox (dpad right ${info.dpad.right}, canvas left ${info.canvas.x})`,
        );
        assert.ok(info.dpad.left >= -0.5, `${label} D-pad inside left edge`);
        assert.ok(
          info.actions.left >= info.canvas.x + info.canvas.width - 0.5,
          `${label} actions in right letterbox (actions left ${info.actions.left}, canvas right ${info.canvas.x + info.canvas.width})`,
        );
        assert.ok(info.actions.right <= vp.width + 0.5, `${label} actions inside right edge`);
      } else {
        assert.equal(vp.layout, "landscape-overlay", `${label} expected narrow overlay`);
        assert.ok(
          info.dpad.left >= 0 &&
            info.dpad.bottom <= vp.height + 0.5 &&
            info.dpad.top > vp.height * 0.5,
          `${label} narrow overlay D-pad in bottom-left corner inside viewport`,
        );
        assert.ok(
          info.actions.right <= vp.width + 0.5 &&
            info.actions.bottom <= vp.height + 0.5 &&
            info.actions.top > vp.height * 0.5 &&
            info.actions.left > vp.width * 0.5,
          `${label} narrow overlay actions in bottom-right corner inside viewport`,
        );
      }
    }
    assert.ok(
      info.dpad.right <= info.actions.left,
      `${label} D-pad and action deck should not overlap (${info.dpad.right} <= ${info.actions.left})`,
    );
    for (const button of info.buttons) {
      assert.ok(
        button.left >= -0.5 &&
          button.top >= -0.5 &&
          button.right <= vp.width + 0.5 &&
          button.bottom <= vp.height + 0.5,
        `${label} ${button.name} inside viewport`,
      );
    }
    assert.ok(info.buttons.length >= 7, `${label} ldl-001 should show all pad buttons`);
    assertNoErrors(errors);
  }
});

test("arcade native mobile touch targets: visible gamepad buttons and overlay actions should be at least 44px on every tested mobile viewport", { timeout: 60_000 }, async (t) => {
  const viewports = [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 844, height: 390 },
    { width: 667, height: 375 },
  ];
  const violations = [];
  for (const vp of viewports) {
    const { page, errors } = await openMobileArcade(t, browser, {
      viewport: vp,
      game: "ldl-001",
      seed: 1,
    });
    const targets = await page.evaluate(() =>
      Array.from(document.querySelectorAll("#mobile-gamepad [data-button]")).map((el) => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          name: el.dataset.button,
          width: Number(rect.width.toFixed(1)),
          height: Number(rect.height.toFixed(1)),
          visible:
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden",
        };
      }),
    );
    for (const target of targets) {
      if (!target.visible) continue;
      if (target.width < 44 || target.height < 44) {
        violations.push({
          viewport: `${vp.width}x${vp.height}`,
          ...target,
        });
      }
    }

    // Overlay action buttons share the mobile touch target minimum.
    await page.evaluate(() => window.__ARCADE_TEST__.startRun());
    await page.waitForFunction(
      () => window.__ARCADE_TEST__.getState().gameState === "playing",
      null,
      { timeout: 3000 },
    );
    await page.evaluate(() => window.__ARCADE_TEST__.pause());
    await page.waitForFunction(() => window.__ARCADE_TEST__.getState().paused === true, null, {
      timeout: 2500,
    });
    const overlayTargets = await page.evaluate(() =>
      ["pause-resume-btn", "pause-home-btn"].map((id) => {
        const el = document.getElementById(id);
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          name: id,
          width: Number(rect.width.toFixed(1)),
          height: Number(rect.height.toFixed(1)),
          visible:
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden",
        };
      }),
    );
    for (const target of overlayTargets) {
      if (!target.visible || target.width < 44 || target.height < 44) {
        violations.push({
          viewport: `${vp.width}x${vp.height}`,
          ...target,
        });
      }
    }
    assertNoErrors(errors);
  }
  assert.deepEqual(
    violations,
    [],
    `mobile gamepad and overlay touch targets should be >= 44px; below-minimum/invisible targets: ${JSON.stringify(violations)}`,
  );
});

test("arcade wave 3 campaign checkpoint: saved stage persists through reload/Continue and Home", { timeout: 60_000 }, async (t) => {
  const display = await openArcadeDisplay(t, browser, { game: "ldl-003", seed: 1 });
  const { page, errors } = display;
  await waitGameTitle(page, "ldl-003");
  await page.evaluate(() => {
    localStorage.setItem(
      "lodalite.arcade.v1.campaign",
      JSON.stringify({
        "ldl-003": {
          v: 1,
          seed: 1,
          level: 2,
          world: 1,
          stage: 2,
          cycle: 1,
          score: 0,
          lives: 3,
          evacueesSaved: 0,
        },
      }),
    );
  });
  await page.reload({ waitUntil: "load" });
  await waitGameOpen(page, "ldl-003");
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(s && s.view === "game" && s.currentGameId === id && s.gameState === "title");
    },
    "ldl-003",
    6000,
  );
  await page.keyboard.press("Enter");
  await waitArcade(
    page,
    (id) => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(
        s &&
          s.view === "game" &&
          s.currentGameId === id &&
          s.gameState === "playing" &&
          s.level >= 2,
      );
    },
    "ldl-003",
    6000,
  );
  const continued = await arcadeState(page);
  assert.ok(continued.level >= 2, `reload should continue at saved stage (got ${continued.level})`);
  await page.waitForFunction(
    () => {
      const raw = localStorage.getItem("lodalite.arcade.v1.campaign");
      if (!raw) return false;
      const cp = JSON.parse(raw)?.["ldl-003"];
      return Boolean(cp && cp.level >= 2 && cp.v === 1);
    },
    null,
    { timeout: 4000 },
  );
  // Returning Home must persist the campaign checkpoint.
  await page.evaluate(() => window.__ARCADE_TEST__.home());
  await page.waitForFunction(
    () => window.__ARCADE_TEST__.getState().view === "library",
    null,
    { timeout: 3000 },
  );
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem("lodalite.arcade.v1.campaign") || "{}"),
  );
  assert.ok(stored["ldl-003"] && stored["ldl-003"].level >= 2, "Home should keep saved checkpoint");
  assertNoErrors(errors);
});
