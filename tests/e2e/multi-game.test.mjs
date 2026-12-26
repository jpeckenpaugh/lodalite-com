// End-to-end tests for the Lodalite home menu, Vacuum Town display/controller
// integration, and multi-game Worker session metadata.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { GAMES } from "../../shared/games.js";

const STATIC_BASE = process.env.STATIC_BASE_URL || `http://localhost:${process.env.STATIC_PORT || 4173}`;
const WIRE_HTTP = process.env.WIRE_HTTP_URL || `http://localhost:${process.env.WIRE_PORT || 8787}`;
const WIRE_WS = process.env.WIRE_WS_URL || `ws://localhost:${process.env.WIRE_PORT || 8787}`;
const CONTROLLER_BASE = `${STATIC_BASE}/controller/`;
const LANDSCAPE = { width: 844, height: 390 };

const BITS = {
  UP: 1 << 0,
  DOWN: 1 << 1,
  LEFT: 1 << 2,
  RIGHT: 1 << 3,
  A: 1 << 4,
  B: 1 << 5,
  X: 1 << 6,
  Y: 1 << 7,
  START: 1 << 8,
  SELECT: 1 << 9,
};
const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const VACUUM_TOWN_VISIBLE = ["A", "B", "DOWN", "LEFT", "RIGHT", "START", "UP"];
const VACUUM_TOWN_HIDDEN = ["SELECT", "X", "Y"];

const EXPECTED_GAME_PAGES = [
  { id: "game-pending", path: "/game-pending/", ready: "game-pending" },
  { id: "vacuum-town", path: "/vacuum-town/", ready: "vacuum-town" },
  { id: "rooftop-rush", path: "/rooftop-rush/", ready: "rooftop-rush" },
  { id: "cupcake-2048", path: "/cupcake-2048/", ready: "cupcake-2048" },
  { id: "scale-shift", path: "/scale-shift/", ready: "scale-shift" },
  { id: "river-rush", path: "/river-rush/", ready: "river-rush" },
  { id: "lumentera", path: "/lumentera/", ready: "lumentera" },
  { id: "threat-sweep", path: "/threat-sweep/", ready: "threat-sweep" },
  { id: "minesweeper", path: "/minesweeper/", ready: "minesweeper" },
  { id: "turbo-tails", path: "/turbo-tails/", ready: "turbo-tails" },
];

let browser;

function findChromium() {
  const candidates = [
    process.env.CHROMIUM_PATH,
    process.env.CHROME_PATH,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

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

function watchPage(page, label) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(`${label} pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label} console.error: ${message.text()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400) {
      errors.push(`${label} HTTP ${response.status()}: ${response.url()}`);
    }
  });
  return errors;
}

function assertNoErrors(errors) {
  assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join("\n")}`);
}

function vacuumDisplayUrl() {
  const params = new URLSearchParams({
    wire: WIRE_WS,
    controllerBase: CONTROLLER_BASE,
    test: "1",
  });
  return `${STATIC_BASE}/vacuum-town/?${params.toString()}`;
}

function controllerUrl({ code, game } = {}) {
  const params = new URLSearchParams({ wire: WIRE_WS });
  if (code) params.set("code", code);
  if (game) params.set("game", game);
  return `${CONTROLLER_BASE}?${params.toString()}`;
}

// Returned pairing URLs are production-shaped (no wire override). Tests running
// on a non-default Worker port add the wire override while preserving all
// code/game parameters produced by the display.
function controllerLocationFromPairing(returnedUrl) {
  const url = new URL(returnedUrl);
  if (WIRE_WS !== "ws://localhost:8787") url.searchParams.set("wire", WIRE_WS);
  return url.toString();
}

async function newControllerContext(t) {
  const context = await browser.newContext({
    viewport: LANDSCAPE,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  t.after(() => context.close());
  return context;
}

function displayState(page) {
  return page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.getState());
}

function vacuumGameState(page) {
  return page.evaluate(() => globalThis.vacuumTown.control.getState());
}

function controllerState(page) {
  return page.evaluate(() => window.__CONTROLLER_TEST__.getState());
}

async function openVacuumDisplay(t) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "vacuum-display");
  await page.goto(vacuumDisplayUrl(), { waitUntil: "load" });
  await page.waitForFunction(
    () =>
      Boolean(globalThis.vacuumTown?.control?.getState) &&
      Boolean(window.__LODALITE_DISPLAY_TEST__) &&
      globalThis.vacuumTown.control.getState().state === "ready",
    null,
    { timeout: 10_000 },
  );
  return { context, page, errors };
}

async function openVacuumPairingOverlay(page) {
  await page.locator("#connect-controller").click();
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(
        s &&
          s.pairingOpen &&
          overlay &&
          !overlay.hidden &&
          s.connection &&
          s.connection.phase === "waiting" &&
          s.connection.socketOpen &&
          /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(s.connection.code) &&
          document.querySelector("#pairingQr svg"),
      );
    },
    null,
    { timeout: 8000 },
  );

  return page.evaluate(() => {
    const s = window.__LODALITE_DISPLAY_TEST__.getState();
    const overlay = document.getElementById("pairingOverlay");
    const qr = document.getElementById("pairingQr");
    return {
      code: s.connection.code,
      gameId: s.connection.gameId,
      controllerUrl: s.connection.controllerUrl,
      overlayVisible: Boolean(overlay && !overlay.hidden),
      pairingCode: document.getElementById("pairingCode")?.textContent || "",
      pairingUrl: document.getElementById("pairingUrl")?.textContent || "",
      pairingStatus: document.getElementById("pairingStatus")?.textContent || "",
      pairingStatusKind: document.getElementById("pairingStatus")?.dataset.kind || "",
      qrSvgCount: qr ? qr.querySelectorAll("svg").length : 0,
      qrPathCount: qr ? qr.querySelectorAll("svg path").length : 0,
      cancelVisible: Boolean(document.getElementById("pairingCancel") && !document.getElementById("pairingCancel").hidden),
    };
  });
}

async function waitControllerGamepad(page, timeout = 8000) {
  await page.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.paired && s.connected && s.gamepadVisible && s.screen === "gamepad");
    },
    null,
    { timeout },
  );
}

async function waitVacuumDisplayPaired(page, timeout = 8000) {
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s &&
          s.connection &&
          s.connection.phase === "connected" &&
          s.connection.controllerConnected &&
          pill &&
          !pill.hidden &&
          pill.dataset.state === "connected" &&
          /Controller connected/.test(pill.textContent || ""),
      );
    },
    null,
    { timeout },
  );
}

async function pairVacuumTown(t) {
  const display = await openVacuumDisplay(t);
  const info = await openVacuumPairingOverlay(display.page);
  const controllerContext = await newControllerContext(t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "vacuum-controller");

  await controller.goto(controllerLocationFromPairing(info.controllerUrl), { waitUntil: "load" });

  await controller.waitForFunction(
    () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
    null,
    { timeout: 6000 },
  );
  const screenOnPair = await controller.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    return {
      screen: s.screen,
      confirmHidden: document.getElementById("confirm-flash").hidden,
      confirmTitle: document.getElementById("confirm-title").textContent,
    };
  });
  assert.equal(screenOnPair.screen, "connected", "controller should show connected confirmation");
  assert.equal(screenOnPair.confirmHidden, false, "controller confirmation flash should be visible");
  assert.equal(screenOnPair.confirmTitle, "Connected");

  await Promise.all([
    display.page.waitForFunction(
      () => {
        const s = window.__LODALITE_DISPLAY_TEST__.getState();
        return Boolean(
          s.connection?.phase === "connected" &&
            s.connection.controllerConnected &&
            document.getElementById("pairingStatus")?.textContent === "Controller connected" &&
            !document.getElementById("pairingOverlay").hidden,
        );
      },
      null,
      { timeout: 6000 },
    ),
    waitControllerGamepad(controller),
  ]);

  await display.page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(!s.pairingOpen && overlay && overlay.hidden);
    },
    null,
    { timeout: 6000 },
  );
  await waitVacuumDisplayPaired(display.page);

  return {
    display,
    controllerContext,
    controller,
    controllerErrors,
    code: info.code,
    info,
    cdp: await controllerContext.newCDPSession(controller),
  };
}

async function waitForVacuumState(page, expected, timeout = 4000) {
  await page.waitForFunction(
    (state) => globalThis.vacuumTown?.control?.getState?.().state === state,
    expected,
    { timeout },
  );
}

async function waitUntil(page, predicate, arg, timeout = 3000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

function cdpPoint(point, id = 1) {
  return { x: point.x, y: point.y, id, radiusX: 4, radiusY: 4, force: 1 };
}

async function touchStart(cdp, points) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: points.map((point) => cdpPoint(point, point.id ?? 1)),
  });
}

async function touchEnd(cdp, remainingPoints = []) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: remainingPoints.map((point) => cdpPoint(point, point.id ?? 1)),
  });
}

async function centerOf(page, selector) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, `expected visible bounding box for ${selector}`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

async function waitControllerButtons(page, expected, timeout = 2500) {
  await page.waitForFunction(
    (mask) => window.__CONTROLLER_TEST__?.getState?.().buttons === mask,
    expected,
    { timeout },
  );
}

async function quickTapButton(controller, cdp, selector, id = 1) {
  const point = { ...(await centerOf(controller, selector)), id };
  await touchStart(cdp, [point]);
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

async function releaseAllTouches(controller, cdp) {
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

async function assertVacuumProfile(controller) {
  const info = await controller.evaluate(async () => {
    const mod = await import("/shared/games.js");
    const expected = mod.getGame("vacuum-town").controller;
    const s = window.__CONTROLLER_TEST__.getState();
    const controls = {};
    for (const el of document.querySelectorAll("#gamepad-screen [data-button]")) {
      const name = el.dataset.button;
      controls[name] = {
        hiddenAttr: el.hidden,
        visible: Boolean(el.offsetWidth || el.offsetHeight || el.getClientRects().length),
        ariaLabel: el.getAttribute("aria-label") || "",
        actionHint: el.querySelector(".action-hint")?.textContent || "",
        ariaPressed: el.getAttribute("aria-pressed") || "",
      };
    }
    const hintEl = document.getElementById("controller-hint");
    return {
      state: s,
      expected,
      controls,
      hintText: hintEl?.textContent || "",
      hintHidden: Boolean(hintEl?.hidden),
      gamepadDataset: document.getElementById("gamepad-screen")?.dataset.game || "",
    };
  });

  assert.equal(info.state.game, "vacuum-town");
  assert.equal(info.state.gamepadVisible, true);
  assert.deepEqual([...info.state.visibleButtons].sort(), VACUUM_TOWN_VISIBLE);
  assert.deepEqual([...info.state.hiddenButtons].sort(), VACUUM_TOWN_HIDDEN);
  assert.deepEqual(info.state.labels, { ...info.expected.labels });
  assert.equal(info.state.gameHint, info.expected.hint);
  assert.equal(info.hintText, info.expected.hint);
  assert.equal(info.hintHidden, false);
  assert.equal(info.gamepadDataset, "vacuum-town");

  for (const name of VACUUM_TOWN_HIDDEN) {
    assert.equal(info.controls[name]?.hiddenAttr, true, `${name} should be hidden`);
    assert.equal(info.controls[name]?.visible, false, `${name} should not be visible`);
  }
  for (const name of VACUUM_TOWN_VISIBLE) {
    assert.equal(info.controls[name]?.visible, true, `${name} should be visible`);
    assert.equal(info.controls[name]?.hiddenAttr, false, `${name} should not be hidden`);
  }

  for (const name of ["A", "B"]) {
    assert.equal(
      info.controls[name].actionHint,
      info.expected.labels[name],
      `${name} visible label should come from shared/games.js`,
    );
    assert.match(info.controls[name].ariaLabel, new RegExp(info.expected.labels[name]));
  }
  assert.match(info.controls.START.ariaLabel, new RegExp(info.expected.labels.START));
  assert.equal(info.controls.START.ariaPressed, "false");
}

async function waitForGameReady(page, gameId, timeout = 12_000) {
  const predicates = {
    "game-pending": () =>
      window.__LODALITE_DISPLAY_TEST__?.getState?.().game?.state === "title",
    "vacuum-town": () =>
      globalThis.vacuumTown?.control?.getState?.().state === "ready" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
    "rooftop-rush": () =>
      globalThis.rooftopRush?.control?.getState?.().state === "ready" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
    "cupcake-2048": () =>
      Boolean(globalThis.cupcake?.control) &&
      globalThis.cupcake.control.getState().board.length === 16 &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
    "scale-shift": () =>
      globalThis.scaleShift?.control?.getState?.().state === "menu" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
    "river-rush": () =>
      globalThis.riverRush?.control?.getState?.().state === "ready" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
    lumentera: () => {
      const s = globalThis.lumentera?.control?.getState?.();
      return Boolean(
        s &&
          s.booting === false &&
          s.running === true &&
          window.__LODALITE_DISPLAY_TEST__,
      );
    },
    "threat-sweep": () =>
      globalThis.threatSweep?.control?.snapshot?.().screen === "home" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
    minesweeper: () => {
      const s = globalThis.minesweeper?.control?.snapshot?.();
      return Boolean(
        s && s.contractResolved && s.board && window.__LODALITE_DISPLAY_TEST__,
      );
    },
    "turbo-tails": () =>
      globalThis.turboTails?.control?.getState?.().page === "home" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__),
  };
  const predicate = predicates[gameId];
  if (!predicate) throw new Error(`No ready predicate for game ${gameId}`);
  await page.waitForFunction(predicate, null, { timeout });
}

test("home menu: root shows ten classic games plus Retro Arcade entry, links work, and game pages load without errors or 404s", { timeout: 90_000 }, async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "home");

  const ownGames = Object.values(GAMES).filter((game) => !game.arcade);
  assert.equal(ownGames.length, 10, "shared/games.js should keep ten non-arcade root games");

  await page.goto(`${STATIC_BASE}/`, { waitUntil: "load" });

  const arcadeEntry = page.locator('a.arcade-entry[href="/arcade/"]');
  await arcadeEntry.waitFor({ state: "visible" });
  assert.match((await arcadeEntry.textContent()) || "", /RETRO ARCADE/i);
  await Promise.all([
    page.waitForURL((url) => url.pathname === "/arcade/"),
    arcadeEntry.click(),
  ]);
  await page.waitForFunction(
    () => Boolean(window.__ARCADE_TEST__?.getState) && document.querySelectorAll(".game-tile").length === 20,
    null,
    { timeout: 8000 },
  );
  assert.equal(await page.locator(".game-tile").count(), 20, "arcade entry should load the 20-game library");
  assertNoErrors(errors);

  await page.goto(`${STATIC_BASE}/`, { waitUntil: "load" });
  const homeOrder = await page.evaluate(() => {
    const main = document.getElementById("games");
    const entry = main?.querySelector("a.arcade-entry");
    const grid = main?.querySelector(".game-grid");
    const entryRect = entry?.getBoundingClientRect();
    const gridRect = grid?.getBoundingClientRect();
    return {
      entryBeforeGrid: Boolean(
        entry &&
          grid &&
          entry.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
      entryAboveGrid: Boolean(entryRect && gridRect && entryRect.top < gridRect.top),
      cardsInGrid: grid?.querySelectorAll("a.game-card").length || 0,
      removedLabels: /Vibe Games|Laptop \+ phone|keyboard \+ phone|keyboard \+ controller|Phone gamepad|Phone \+ keyboard/i.test(
        main?.innerText || "",
      ),
    };
  });
  assert.equal(homeOrder.entryBeforeGrid, true, "Retro Arcade banner should come before the game grid");
  assert.equal(homeOrder.entryAboveGrid, true, "Retro Arcade banner should render above the game grid");
  assert.equal(homeOrder.cardsInGrid, 10, "game grid below the banner should contain the ten games");
  assert.equal(homeOrder.removedLabels, false, "removed device/listing wording should not appear on the home page");

  const cards = await page.evaluate(() =>
    Array.from(document.querySelectorAll("a.game-card")).map((card) => ({
      href: card.getAttribute("href"),
      title: card.querySelector("h3")?.textContent?.trim() || "",
      genre: card.querySelector(".card-genre")?.textContent?.trim() || "",
      text: card.textContent.replace(/\s+/g, " ").trim(),
    })),
  );
  const expected = ownGames.map((game) => ({
    href: game.path,
    title: game.title,
    genre: game.genre,
  }));
  assert.equal(cards.length, 10, "home menu should present all ten non-arcade game cards");
  assert.equal(new Set(cards.map((card) => card.href)).size, 10, "card hrefs should be unique");
  for (const game of expected) {
    const card = cards.find((entry) => entry.href === game.href);
    assert.ok(card, `home menu should link to ${game.href}`);
    assert.equal(card.title, game.title, `${game.href} title should match shared/games.js`);
    assert.equal(card.genre, game.genre, `${game.href} genre should match shared/games.js`);
    assert.match(card.text, /Connect Controller/i, `${game.href} card should advertise Connect Controller`);
  }

  for (const game of ownGames) {
    await page.goto(`${STATIC_BASE}/`, { waitUntil: "load" });
    await page.locator(`a.game-card[href="${game.path}"]`).waitFor({ state: "visible" });
    await Promise.all([
      page.waitForURL((url) => url.pathname === game.path),
      page.locator(`a.game-card[href="${game.path}"]`).click(),
    ]);
    await waitForGameReady(page, game.id);
    if (game.id === "game-pending") {
      const disconnect = await page.evaluate(async () => {
        const mod = await import("/game-pending/src/customize.js");
        const item = mod.titleButtonLayout().find((entry) => entry.id === "connectController");
        return item ? { label: item.label, y: item.y } : null;
      });
      assert.ok(disconnect, "Game Pending title layout should include connectController");
      assert.equal(disconnect.label.toUpperCase(), "CONNECT CONTROLLER");
    } else {
      await page.locator("#connect-controller").waitFor({ state: "visible" });
      const connectInfo = await page.evaluate(() => {
        const el = document.getElementById("connect-controller");
        return el
          ? {
              text: (el.textContent || "").replace(/\s+/g, " ").trim(),
              aria: el.getAttribute("aria-label") || "",
            }
          : null;
      });
      assert.ok(connectInfo, `${game.id} missing #connect-controller`);
      assert.match(
        `${connectInfo.text} ${connectInfo.aria}`,
        /connect/i,
        `${game.id} should expose a Connect Controller control`,
      );
    }
  }
  assertNoErrors(errors);
});

test("vacuum town pairing: connect button opens overlay, returned URL pairs profile, confirms, dismisses, and shows pill", { timeout: 35_000 }, async (t) => {
  const display = await openVacuumDisplay(t);
  const info = await openVacuumPairingOverlay(display.page);

  assert.match(info.code, CODE_RE);
  assert.equal(info.gameId, "vacuum-town");
  assert.equal(info.overlayVisible, true);
  assert.equal(info.pairingStatus, "Waiting for phone");
  assert.equal(info.pairingStatusKind, "waiting");
  assert.equal(info.pairingCode, info.code);
  const parsedUrl = new URL(info.controllerUrl);
  assert.equal(`${parsedUrl.origin}${parsedUrl.pathname}`, CONTROLLER_BASE);
  assert.equal(parsedUrl.searchParams.get("code"), info.code);
  assert.equal(parsedUrl.searchParams.get("game"), "vacuum-town");
  assert.equal(info.pairingUrl, info.controllerUrl);
  assert.ok(info.qrSvgCount >= 1, "QR SVG should be rendered");
  assert.ok(info.qrPathCount >= 1, "QR should contain a module path");
  assert.equal(info.cancelVisible, true);

  // Cancel abandons the waiting session cleanly, then a fresh overlay works.
  await display.page.locator("#pairingCancel").click();
  await display.page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return !s.pairingOpen && document.getElementById("pairingOverlay").hidden && s.connection.phase === "idle";
    },
    null,
    { timeout: 3000 },
  );

  const secondInfo = await openVacuumPairingOverlay(display.page);
  assert.match(secondInfo.code, CODE_RE);
  const controllerContext = await newControllerContext(t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "vacuum-controller-returned");

  // Open the exact URL the pairing overlay returns (wire override only added
  // when tests run on a non-default Worker port).
  await controller.goto(controllerLocationFromPairing(secondInfo.controllerUrl), { waitUntil: "load" });
  await controller.waitForFunction(
    () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
    null,
    { timeout: 6000 },
  );
  const screenOnPair = await controller.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    return {
      screen: s.screen,
      confirmHidden: document.getElementById("confirm-flash").hidden,
      confirmTitle: document.getElementById("confirm-title").textContent,
      game: s.game,
    };
  });
  assert.equal(screenOnPair.screen, "connected", "controller should show connected confirmation");
  assert.equal(screenOnPair.confirmHidden, false, "controller confirmation flash should be visible");
  assert.equal(screenOnPair.confirmTitle, "Connected");
  assert.equal(screenOnPair.game, "vacuum-town");

  await Promise.all([
    display.page.waitForFunction(
      () => {
        const s = window.__LODALITE_DISPLAY_TEST__.getState();
        return Boolean(
          s.connection?.phase === "connected" &&
            s.connection.controllerConnected &&
            document.getElementById("pairingStatus")?.textContent === "Controller connected" &&
            !document.getElementById("pairingOverlay").hidden,
        );
      },
      null,
      { timeout: 6000 },
    ),
    waitControllerGamepad(controller),
  ]);

  await display.page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.connection.phase === "connected" &&
        s.connection.controllerConnected === true &&
        s.pairingOpen === false &&
        document.getElementById("pairingOverlay").hidden === true
      );
    },
    null,
    { timeout: 6000 },
  );
  await waitVacuumDisplayPaired(display.page);
  const ctrl = await controllerState(controller);
  assert.equal(ctrl.game, "vacuum-town");
  assert.equal(ctrl.code, secondInfo.code);
  await assertVacuumProfile(controller);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("vacuum town gameplay: start, d-pad holds/taps/diagonal, pause/resume, hidden buttons", { timeout: 60_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairVacuumTown(t);
  const displayPage = display.page;

  // A starts the round from the ready screen.
  await quickTapButton(controller, cdp, '[data-button="A"]');
  await waitForVacuumState(displayPage, "playing");
  await displayPage.waitForFunction(
    () =>
      document.getElementById("overlay").hidden &&
      document.getElementById("hud").hidden === false,
    null,
    { timeout: 2000 },
  );

  // Hold RIGHT: hole.x increases and display reports the held direction.
  const rightPoint = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  await touchStart(cdp, [rightPoint]);
  await waitControllerButtons(controller, BITS.RIGHT);
  const rightStart = await vacuumGameState(displayPage);
  await waitUntil(displayPage, (x0) => globalThis.vacuumTown.control.getState().hole.x > x0 + 10, rightStart.hole.x, 2500);
  const rightHeld = await displayState(displayPage);
  assert.equal(rightHeld.remote.held & BITS.RIGHT, BITS.RIGHT, "display should track held RIGHT");
  await releaseAllTouches(controller, cdp);
  await waitUntil(
    displayPage,
    () => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & (1 << 3)) === 0,
    null,
    2000,
  );

  // Hold UP: hole.y decreases (screen up / ground north-west).
  const upPoint = { ...(await centerOf(controller, '[data-button="UP"]')), id: 1 };
  await touchStart(cdp, [upPoint]);
  await waitControllerButtons(controller, BITS.UP);
  const upStart = await vacuumGameState(displayPage);
  await waitUntil(displayPage, (y0) => globalThis.vacuumTown.control.getState().hole.y < y0 - 10, upStart.hole.y, 2500);
  await releaseAllTouches(controller, cdp);
  await waitUntil(
    displayPage,
    () => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & 1) === 0,
    null,
    2000,
  );

  // Short tap RIGHT is latched long enough to move at least one frame.
  const tapStart = await vacuumGameState(displayPage);
  await quickTapButton(controller, cdp, '[data-button="RIGHT"]');
  await waitUntil(
    displayPage,
    ({ x, y }) => {
      const h = globalThis.vacuumTown.control.getState().hole;
      return Math.hypot(h.x - x, h.y - y) >= 1;
    },
    { x: tapStart.hole.x, y: tapStart.hole.y },
    1500,
  );

  // Diagonal: two simultaneous D-pad touches (RIGHT + UP).
  const diagRight = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  const diagUp = { ...(await centerOf(controller, '[data-button="UP"]')), id: 2 };
  await touchStart(cdp, [diagRight]);
  await waitControllerButtons(controller, BITS.RIGHT);
  await touchStart(cdp, [diagRight, diagUp]);
  await waitControllerButtons(controller, BITS.RIGHT | BITS.UP);
  const diagState = await controllerState(controller);
  assert.ok(diagState.pressed.includes("RIGHT"));
  assert.ok(diagState.pressed.includes("UP"));
  await waitUntil(
    displayPage,
    () => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & (1 << 3 | 1 << 0)) === (1 << 3 | 1 << 0),
    null,
    2000,
  );
  const diagStart = await vacuumGameState(displayPage);
  await waitUntil(
    displayPage,
    (y0) => globalThis.vacuumTown.control.getState().hole.y < y0 - 8,
    diagStart.hole.y,
    2500,
  );
  await touchEnd(cdp, [diagRight]);
  await waitControllerButtons(controller, BITS.UP);
  await releaseAllTouches(controller, cdp);
  await waitUntil(
    displayPage,
    () => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & (1 << 3 | 1 << 0)) === 0,
    null,
    2000,
  );

  // START pauses (pause overlay visible) and resumes.
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForVacuumState(displayPage, "paused");
  const pauseOverlay = await displayPage.evaluate(() => {
    const overlay = document.getElementById("overlay");
    return {
      visible: Boolean(overlay && !overlay.hidden),
      newRoundVisible: !document.getElementById("new-round").hidden,
      title: document.getElementById("title")?.textContent || "",
    };
  });
  assert.equal(pauseOverlay.visible, true, "pause overlay should be visible");
  assert.match(pauseOverlay.title, /intermission/i);
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForVacuumState(displayPage, "playing");
  assert.equal(await displayPage.locator("#overlay").isHidden(), true, "playing should hide the overlay");

  // B pauses while playing and B resumes while paused.
  await quickTapButton(controller, cdp, '[data-button="B"]');
  await waitForVacuumState(displayPage, "paused");
  await quickTapButton(controller, cdp, '[data-button="B"]');
  await waitForVacuumState(displayPage, "playing");

  // Hidden X/Y/SELECT cannot be pressed through the controller UI.
  const beforeHidden = await controllerState(controller);
  const hiddenInfo = await controller.evaluate(() => {
    const out = {};
    for (const name of ["X", "Y", "SELECT"]) {
      const el = document.querySelector(`[data-button="${name}"]`);
      const rect = el.getBoundingClientRect();
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 77,
          pointerType: "touch",
          button: 0,
        }),
      );
      out[name] = {
        hidden: el.hidden,
        width: rect.width,
        height: rect.height,
        ariaPressed: el.getAttribute("aria-pressed"),
      };
    }
    return out;
  });
  for (const name of ["X", "Y", "SELECT"]) {
    assert.equal(hiddenInfo[name].hidden, true, `${name} should be hidden`);
    assert.equal(hiddenInfo[name].width, 0, `${name} should have no hit target`);
    assert.equal(hiddenInfo[name].height, 0, `${name} should have no hit target`);
  }
  await controller.waitForTimeout(150);
  const afterHidden = await controllerState(controller);
  assert.equal(afterHidden.buttons, 0);
  assert.deepEqual(afterHidden.pressed, []);
  assert.equal(afterHidden.buttons, beforeHidden.buttons);
  const displayAfterHidden = await displayState(displayPage);
  assert.equal(displayAfterHidden.remote.held & (BITS.X | BITS.Y | BITS.SELECT), 0);
  await waitForVacuumState(displayPage, "playing");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("vacuum town pairing overlay blocks gameplay input until closed", { timeout: 35_000 }, async (t) => {
  const { page, errors } = await openVacuumDisplay(t);

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.pairingOpen && s.connection.phase === "waiting" && s.connection.socketOpen;
    },
    null,
    { timeout: 8000 },
  );

  // Simulate an active controller while the pairing modal is open.
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.remote.connected());
  await page.evaluate((mask) => window.__LODALITE_DISPLAY_TEST__.remote.input(1, mask), BITS.A);
  await page.waitForTimeout(150);
  assert.equal((await vacuumGameState(page)).state, "ready", "A must not start while pairing overlay is open");
  const readyRemote = await displayState(page);
  assert.equal(readyRemote.remote.held, 0);

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await page.waitForFunction(
    () => !window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 3000 },
  );
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.remote.input(2, 0));
  await page.evaluate((mask) => window.__LODALITE_DISPLAY_TEST__.remote.input(3, mask), BITS.A);
  await waitForVacuumState(page, "playing");

  // While playing, opening the overlay again must suppress directions.
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 3000 },
  );
  const before = await vacuumGameState(page);
  await page.evaluate((mask) => window.__LODALITE_DISPLAY_TEST__.remote.input(4, mask), BITS.RIGHT);
  await page.evaluate((mask) => window.__LODALITE_DISPLAY_TEST__.remote.input(5, mask), BITS.RIGHT);
  await page.waitForTimeout(300);
  const after = await vacuumGameState(page);
  assert.equal(after.hole.x, before.hole.x, "hole.x must not move while pairing overlay is open");
  assert.equal(after.hole.y, before.hole.y, "hole.y must not move while pairing overlay is open");
  const held = await displayState(page);
  assert.equal(held.remote.held & BITS.RIGHT, 0, "directions must stay neutral behind the overlay");

  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await page.waitForFunction(
    () => !window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 3000 },
  );
  assertNoErrors(errors);
});

test("vacuum town disconnect/reconnect: close and reload require Start, A is ignored, neutral resume", { timeout: 60_000 }, async (t) => {
  const { display, controllerContext, controller, controllerErrors, cdp, code } = await pairVacuumTown(t);
  const displayPage = display.page;

  await quickTapButton(controller, cdp, '[data-button="A"]');
  await waitForVacuumState(displayPage, "playing");

  // Hold RIGHT and move the hole.
  const rightPoint = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  await touchStart(cdp, [rightPoint]);
  await waitControllerButtons(controller, BITS.RIGHT);
  const x0 = (await vacuumGameState(displayPage)).hole.x;
  await waitUntil(displayPage, (x) => globalThis.vacuumTown.control.getState().hole.x > x + 15, x0, 2500);

  const tokenInfo = await controller.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    return { key: s.tokenKey, token: s.tokenKey ? sessionStorage.getItem(s.tokenKey) : null };
  });
  assert.match(tokenInfo.token || "", /^[0-9a-f]{64}$/, "controller should store a reconnect token");

  await controller.close();

  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      const game = globalThis.vacuumTown.control.getState();
      return Boolean(
        game.state === "paused" &&
          document.getElementById("overlay").hidden === false &&
          s.remote.held === 0 &&
          s.remote.latched === 0 &&
          s.remote.requireStart === true &&
          s.connection.controllerConnected === false &&
          s.connection.phase === "disconnected" &&
          pill &&
          !pill.hidden &&
          pill.dataset.state === "disconnected" &&
          /Controller disconnected/.test(pill.textContent || ""),
      );
    },
    null,
    { timeout: 4000 },
  );

  const pausedHole = await vacuumGameState(displayPage);
  await displayPage.waitForTimeout(250);
  const stillHole = await vacuumGameState(displayPage);
  assert.equal(stillHole.hole.x, pausedHole.hole.x, "hole.x should not move while paused");
  assert.equal(stillHole.hole.y, pausedHole.hole.y, "hole.y should not move while paused");

  // Reopen with the saved token in the same browser context.
  await controllerContext.addInitScript(
    ({ key, token }) => {
      try {
        sessionStorage.setItem(key, token);
      } catch {
        // Ignore storage errors.
      }
    },
    { key: tokenInfo.key, token: tokenInfo.token },
  );
  const reopened = await controllerContext.newPage();
  const reopenErrors = watchPage(reopened, "vacuum-controller-reopened");
  await reopened.goto(controllerUrl({ code, game: "vacuum-town" }), { waitUntil: "load" });
  await reopened.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.connected && s.paired && s.resumed === true);
    },
    null,
    { timeout: 6000 },
  );
  await waitControllerGamepad(reopened);
  await waitUntil(reopened, () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true, null, 2000);

  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.connection.phase === "connected" &&
          s.connection.controllerConnected === true &&
          globalThis.vacuumTown.control.getState().state === "paused" &&
          s.remote.requireStart === true &&
          s.remote.held === 0 &&
          pill &&
          !pill.hidden &&
          pill.dataset.state === "reconnected" &&
          /press Start/i.test(pill.textContent || ""),
      );
    },
    null,
    { timeout: 4000 },
  );

  const reopenCdp = await controllerContext.newCDPSession(reopened);
  await waitForVacuumState(displayPage, "paused");
  // A must NOT resume after disconnect/reconnect.
  await quickTapButton(reopened, reopenCdp, '[data-button="A"]');
  await displayPage.waitForTimeout(300);
  assert.equal((await vacuumGameState(displayPage)).state, "paused", "A must not resume while requireStart");
  assert.equal((await displayState(displayPage)).remote.requireStart, true);
  const afterIgnoredA = await vacuumGameState(displayPage);
  assert.equal(afterIgnoredA.hole.x, pausedHole.hole.x);
  assert.equal(afterIgnoredA.hole.y, pausedHole.hole.y);

  // Start resumes with neutral controls.
  await quickTapButton(reopened, reopenCdp, '[data-button="START"]');
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        globalThis.vacuumTown.control.getState().state === "playing" &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 3000 },
  );
  await displayPage.waitForTimeout(150);
  const settled = await vacuumGameState(displayPage);
  await displayPage.waitForTimeout(350);
  const final = await vacuumGameState(displayPage);
  assert.ok(Math.abs(final.hole.x - settled.hole.x) <= 1, "hole.x should be stationary after neutral resume");
  assert.ok(Math.abs(final.hole.y - settled.hole.y) <= 1, "hole.y should be stationary after neutral resume");
  assert.equal((await controllerState(reopened)).reconnectNotice, false);

  // Reloading the controller with the saved token auto-reconnects resumed and
  // still requires Start (and ignores A).
  await reopened.reload({ waitUntil: "load" });
  await reopened.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.connected && s.paired && s.resumed === true);
    },
    null,
    { timeout: 7000 },
  );
  await waitControllerGamepad(reopened);
  await waitUntil(reopened, () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true, null, 2000);
  assert.equal(await reopened.locator("#code-screen").isHidden(), true, "reload should not ask for code again");

  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.connection.phase === "connected" &&
          s.connection.controllerConnected === true &&
          globalThis.vacuumTown.control.getState().state === "paused" &&
          s.remote.requireStart === true &&
          s.remote.held === 0 &&
          pill &&
          pill.dataset.state === "reconnected",
      );
    },
    null,
    { timeout: 5000 },
  );
  const reloadCdp = await controllerContext.newCDPSession(reopened);
  await quickTapButton(reopened, reloadCdp, '[data-button="A"]');
  await displayPage.waitForTimeout(300);
  assert.equal((await vacuumGameState(displayPage)).state, "paused", "A must not resume after reload reconnect");

  await quickTapButton(reopened, reloadCdp, '[data-button="START"]');
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        globalThis.vacuumTown.control.getState().state === "playing" &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 3000 },
  );
  await displayPage.waitForTimeout(150);
  const reloadSettled = await vacuumGameState(displayPage);
  await displayPage.waitForTimeout(300);
  const reloadFinal = await vacuumGameState(displayPage);
  assert.ok(Math.abs(reloadFinal.hole.x - reloadSettled.hole.x) <= 1, "hole.x should stay neutral after reload resume");
  assert.ok(Math.abs(reloadFinal.hole.y - reloadSettled.hole.y) <= 1, "hole.y should stay neutral after reload resume");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopenErrors);
});

test("vacuum town manual pairing: code entry without game query applies authoritative paired.game profile", { timeout: 35_000 }, async (t) => {
  const display = await openVacuumDisplay(t);
  const info = await openVacuumPairingOverlay(display.page);
  assert.equal(new URL(info.controllerUrl).searchParams.get("game"), "vacuum-town");

  const controllerContext = await newControllerContext(t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "vacuum-controller-manual");
  await controller.goto(controllerUrl(), { waitUntil: "load" });
  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.screen === "code" && !s.paired);
    },
    null,
    { timeout: 5000 },
  );
  assert.equal(new URL(controller.url()).searchParams.get("game"), null, "manual URL should not carry a game hint");

  await controller.locator("#code-input").fill(info.code.toLowerCase());
  assert.equal(await controller.locator("#code-input").inputValue(), info.code);
  await controller.locator("#code-submit").click();

  await controller.waitForFunction(
    () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
    null,
    { timeout: 6000 },
  );
  await Promise.all([
    display.page.waitForFunction(
      () => {
        const s = window.__LODALITE_DISPLAY_TEST__.getState();
        return Boolean(
          s.connection.phase === "connected" &&
            s.connection.controllerConnected &&
            !s.pairingOpen &&
            document.getElementById("pairingOverlay").hidden,
        );
      },
      null,
      { timeout: 6000 },
    ),
    waitControllerGamepad(controller),
  ]);

  const snap = await controllerState(controller);
  assert.equal(snap.code, info.code);
  assert.equal(snap.connected, true);
  assert.equal(snap.game, "vacuum-town");
  assert.equal(new URL(controller.url()).searchParams.get("code"), info.code);
  await assertVacuumProfile(controller);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("vacuum town shop dialog closes with B/Start from controller and gameplay keeps working", { timeout: 45_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairVacuumTown(t);
  const displayPage = display.page;

  // Start also starts a round from ready.
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForVacuumState(displayPage, "playing");

  await displayPage.locator("#shop-open").click();
  await displayPage.waitForFunction(
    () => {
      const shop = document.getElementById("shop");
      return shop.open && globalThis.vacuumTown.control.getState().state === "paused";
    },
    null,
    { timeout: 2000 },
  );

  await quickTapButton(controller, cdp, '[data-button="B"]');
  await displayPage.waitForFunction(
    () => !document.getElementById("shop").open,
    null,
    { timeout: 2500 },
  );
  await waitForVacuumState(displayPage, "playing");

  await displayPage.locator("#shop-open").click();
  await displayPage.waitForFunction(
    () => {
      const shop = document.getElementById("shop");
      return shop.open && globalThis.vacuumTown.control.getState().state === "paused";
    },
    null,
    { timeout: 2000 },
  );

  await quickTapButton(controller, cdp, '[data-button="START"]');
  await displayPage.waitForFunction(
    () => !document.getElementById("shop").open,
    null,
    { timeout: 2500 },
  );
  await waitForVacuumState(displayPage, "playing");

  // Controls still pause and resume afterwards.
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForVacuumState(displayPage, "paused");
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForVacuumState(displayPage, "playing");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function wsClient(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout opening ${url}`)), 5000);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      resolve();
    });
    ws.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error(`websocket error opening ${url}`));
    });
  });
  const messages = [];
  const waiters = [];
  ws.addEventListener("message", (event) => {
    let data = event.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        // Keep raw text.
      }
    }
    const index = waiters.findIndex((waiter) => waiter.match(data));
    if (index !== -1) {
      const [waiter] = waiters.splice(index, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(data);
    } else {
      messages.push(data);
    }
  });
  return {
    ws,
    next(type, timeout = 4000) {
      const match = (message) => Boolean(message && message.type === type);
      const index = messages.findIndex(match);
      if (index !== -1) return Promise.resolve(messages.splice(index, 1)[0]);
      return new Promise((resolve, reject) => {
        const waiter = {
          match,
          resolve,
          timer: setTimeout(() => {
            const at = waiters.indexOf(waiter);
            if (at !== -1) waiters.splice(at, 1);
            reject(new Error(`timed out waiting for "${type}" message`));
          }, timeout),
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

test("worker session metadata: game defaults, vacuum-town waiting/paired, invalid slug", { timeout: 20_000 }, async () => {
  async function createSession(body) {
    const headers = { Origin: STATIC_BASE };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    return fetch(`${WIRE_HTTP}/api/session`, {
      method: "POST",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  // Explicit vacuum-town game.
  const created = await createSession({ game: "vacuum-town" });
  assert.equal(created.status, 200);
  const createdBody = await created.json();
  assert.match(createdBody.code, CODE_RE);
  assert.match(createdBody.displayToken, /^[0-9a-f]{64}$/);
  const display = await wsClient(
    `${WIRE_WS}/ws/display?code=${createdBody.code}&token=${createdBody.displayToken}`,
  );
  const controller = await wsClient(`${WIRE_WS}/ws/controller?code=${createdBody.code}`);
  try {
    const waiting = await display.next("waiting");
    assert.equal(waiting.code, createdBody.code);
    assert.equal(waiting.game, "vacuum-town");
    const paired = await controller.next("paired");
    assert.equal(paired.game, "vacuum-town");
    assert.equal(paired.resumed, false);
    const connected = await display.next("controllerConnected");
    assert.equal(connected.resumed, false);
  } finally {
    controller.close();
    display.close();
  }

  // No body defaults to game-pending for both waiting and paired.
  const defaultCreated = await createSession(undefined);
  assert.equal(defaultCreated.status, 200);
  const defaultBody = await defaultCreated.json();
  const defaultDisplay = await wsClient(
    `${WIRE_WS}/ws/display?code=${defaultBody.code}&token=${defaultBody.displayToken}`,
  );
  const defaultController = await wsClient(`${WIRE_WS}/ws/controller?code=${defaultBody.code}`);
  try {
    const waiting = await defaultDisplay.next("waiting");
    assert.equal(waiting.game, "game-pending");
    const paired = await defaultController.next("paired");
    assert.equal(paired.game, "game-pending");
  } finally {
    defaultController.close();
    defaultDisplay.close();
  }

  // Slugs that fail the Worker's allowed pattern are rejected with 400.
  const invalid = await createSession({ game: "Bad Game!" });
  assert.equal(invalid.status, 400);
});
