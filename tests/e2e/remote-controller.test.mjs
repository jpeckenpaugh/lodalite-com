// End-to-end tests for the phone controller, display, and relay Worker.
// Runs against a real local wrangler dev Worker and the static site.
import assert from "node:assert/strict";
import fs from "node:fs";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const STATIC_BASE = process.env.STATIC_BASE_URL || `http://localhost:${process.env.STATIC_PORT || 4173}`;
const WIRE_HTTP = process.env.WIRE_HTTP_URL || `http://localhost:${process.env.WIRE_PORT || 8787}`;
const WIRE_WS = process.env.WIRE_WS_URL || `ws://localhost:${process.env.WIRE_PORT || 8787}`;
const CONTROLLER_BASE = `${STATIC_BASE}/controller/`;
const LANDSCAPE = { width: 844, height: 390 };
const PORTRAIT = { width: 390, height: 844 };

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

function displayUrl() {
  const params = new URLSearchParams({
    wire: WIRE_WS,
    controllerBase: CONTROLLER_BASE,
    test: "1",
  });
  return `${STATIC_BASE}/game-pending/?${params.toString()}`;
}

function controllerUrl(code) {
  const params = new URLSearchParams({ wire: WIRE_WS });
  if (code) params.set("code", code);
  return `${CONTROLLER_BASE}?${params.toString()}`;
}

function watchPage(page, label) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(`${label} pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label} console.error: ${message.text()}`);
  });
  return errors;
}

function assertNoErrors(errors) {
  assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join("\n")}`);
}

async function openDisplay(t) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "display");
  await page.goto(displayUrl(), { waitUntil: "load" });
  await page.waitForFunction(
    () =>
      typeof window.__GAME_TEST__ === "function" &&
      Boolean(window.__LODALITE_DISPLAY_TEST__) &&
      window.__GAME_TEST__().state === "title",
    null,
    { timeout: 10_000 },
  );
  return { context, page, errors };
}

async function newControllerContext(t, viewport = LANDSCAPE) {
  const context = await browser.newContext({
    viewport,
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

function gameState(page) {
  return page.evaluate(() => window.__GAME_TEST__());
}

function controllerState(page) {
  return page.evaluate(() => window.__CONTROLLER_TEST__.getState());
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

async function waitDisplayPaired(page, timeout = 8000) {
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

async function openPairingOverlay(page) {
  const titleItems = await page.evaluate(async () => {
    const mod = await import("/game-pending/src/customize.js");
    return mod.titleButtonLayout().map(({ id, label, y }) => ({ id, label, y }));
  });
  assert.equal(titleItems.length, 4, "title layout should have four items");
  const item = titleItems.find((entry) => entry.id === "connectController");
  assert.ok(item, "title layout should include connectController");
  assert.equal(item.label, "CONNECT CONTROLLER");

  const viewport = page.viewportSize();
  await page.mouse.click(viewport.width / 2, item.y + 24);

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
      controllerUrl: s.connection.controllerUrl,
      overlayVisible: Boolean(overlay && !overlay.hidden),
      pairingCode: document.getElementById("pairingCode")?.textContent || "",
      pairingUrl: document.getElementById("pairingUrl")?.textContent || "",
      pairingStatus: document.getElementById("pairingStatus")?.textContent || "",
      pairingStatusKind: document.getElementById("pairingStatus")?.dataset.kind || "",
      qrSvgCount: qr ? qr.querySelectorAll("svg").length : 0,
      qrPathCount: qr ? qr.querySelectorAll("svg path").length : 0,
      qrInnerLength: qr ? qr.innerHTML.length : 0,
      cancelVisible: Boolean(document.getElementById("pairingCancel") && !document.getElementById("pairingCancel").hidden),
    };
  });
}

async function pairAndStart(t, { start = false } = {}) {
  const display = await openDisplay(t);
  const pairingInfo = await openPairingOverlay(display.page);
  const controllerContext = await newControllerContext(t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "controller");

  await controller.goto(controllerUrl(pairingInfo.code), { waitUntil: "load" });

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
      return Boolean(
        !s.pairingOpen &&
          overlay &&
          overlay.hidden &&
          s.game.titleSelection === 0,
      );
    },
    null,
    { timeout: 6000 },
  );
  await waitDisplayPaired(display.page);

  const result = {
    display,
    controllerContext,
    controller,
    controllerErrors,
    code: pairingInfo.code,
    pairingInfo,
    cdp: await controllerContext.newCDPSession(controller),
  };
  if (start) {
    await startRunViaController(result);
  }
  return result;
}

async function startRunViaController({ display, controller, cdp }) {
  await tapButton(controller, cdp, '[data-button="A"]');
  await waitForGameState(display.page, "playing");
}

async function waitForGameState(page, expected, timeout = 4000) {
  await page.waitForFunction(
    (state) => window.__GAME_TEST__?.().state === state,
    expected,
    { timeout },
  );
}

async function buttonBox(page, selector) {
  const locator = page.locator(selector);
  const box = await locator.boundingBox();
  assert.ok(box && box.width > 0 && box.height > 0, `expected visible bounding box for ${selector}`);
  return box;
}

async function centerOf(page, selector) {
  const box = await buttonBox(page, selector);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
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

async function waitControllerButtons(page, expected, timeout = 2500) {
  await page.waitForFunction(
    (mask) => window.__CONTROLLER_TEST__?.getState?.().buttons === mask,
    expected,
    { timeout },
  );
}

// A rapid down+up with no delay, to exercise short taps that can both arrive
// between display animation frames.
async function quickTapButton(controller, cdp, selector, id = 1) {
  const point = { ...(await centerOf(controller, selector)), id };
  await touchStart(cdp, [point]);
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

const tapButton = quickTapButton;

async function holdButton(controller, cdp, selector, id = 1) {
  const point = { ...(await centerOf(controller, selector)), id };
  await touchStart(cdp, [point]);
  await waitControllerButtons(controller, BITS[selectorButtonName(selector)]);
  return point;
}

async function releaseAllTouches(controller, cdp) {
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

function selectorButtonName(selector) {
  const match = /\[data-button="([A-Z]+)"\]/.exec(selector);
  assert.ok(match, `selector should target a data-button: ${selector}`);
  return match[1];
}

async function waitUntil(page, predicate, arg, timeout = 3000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

test("baseline: game loads cleanly, title has four items, keyboard starts play", { timeout: 30_000 }, async (t) => {
  const { page, errors } = await openDisplay(t);

  const labels = await page.evaluate(async () => {
    const mod = await import("/game-pending/src/customize.js");
    return mod.titleButtonLayout().map((item) => item.label);
  });
  assert.deepEqual(labels, ["NEW GAME", "CUSTOMIZE", "HOW TO PLAY", "CONNECT CONTROLLER"]);

  // Keyboard navigation cycles through all four title items.
  for (let i = 1; i <= 4; i += 1) {
    await page.keyboard.press("ArrowDown");
    assert.equal((await displayState(page)).game.titleSelection, i % 4);
  }
  await page.keyboard.press("Enter");
  await waitForGameState(page, "playing");

  // Keyboard jump (X) still works.
  const startY = (await gameState(page)).playerY;
  await page.keyboard.press("x");
  await waitUntil(page, (y0) => window.__GAME_TEST__().playerY < y0 - 8, startY, 1500);

  // Keyboard attack (Space) still consumes ammo.
  const startAmmo = (await gameState(page)).ammo;
  await page.keyboard.press("Space");
  await waitUntil(page, (ammo) => window.__GAME_TEST__().ammo < ammo, startAmmo, 1500);

  assertNoErrors(errors);
});

test("pairing overlay: shows code, QR, URL and creates a session", { timeout: 30_000 }, async (t) => {
  const { page, errors } = await openDisplay(t);
  const info = await openPairingOverlay(page);

  assert.match(info.code, CODE_RE);
  assert.equal(info.overlayVisible, true);
  assert.equal(info.pairingStatus, "Waiting for phone");
  assert.equal(info.pairingStatusKind, "waiting");
  assert.equal(info.pairingCode, info.code);
  assert.equal(info.controllerUrl, `${CONTROLLER_BASE}?code=${info.code}&game=game-pending`);
  assert.equal(info.pairingUrl, info.controllerUrl);
  assert.equal(new URL(info.controllerUrl).searchParams.get("game"), "game-pending");
  assert.ok(info.qrSvgCount >= 1, "QR SVG should be rendered");
  assert.ok(info.qrPathCount >= 1, "QR should contain a module path");
  assert.ok(info.cancelVisible, "Cancel button should be visible");

  const qrMatchesUrl = await page.evaluate(async (url) => {
    const { createQrSvg } = await import("/shared/display/qr.js");
    const expectedHtml = createQrSvg(url, {
      margin: 2,
      errorCorrectionLevel: "M",
      label: "Controller pairing QR code",
    });
    const expected = new DOMParser().parseFromString(expectedHtml, "image/svg+xml").querySelector("svg");
    const actual = document.querySelector("#pairingQr svg");
    return Boolean(
      actual &&
        expected &&
        actual.getAttribute("viewBox") === expected.getAttribute("viewBox") &&
        actual.querySelector("path")?.getAttribute("d") === expected.querySelector("path")?.getAttribute("d"),
    );
  }, info.controllerUrl);
  assert.equal(qrMatchesUrl, true, "rendered QR should encode the controller pairing URL");

  const snap = (await displayState(page)).connection;
  assert.equal(snap.gameId, "game-pending");
  assert.equal(snap.phase, "waiting");
  assert.equal(snap.socketOpen, true);
  assert.match(snap.code, CODE_RE);
  assert.equal(snap.controllerConnected, false);

  // Cancel closes the overlay and abandons the waiting session.
  await page.locator("#pairingCancel").click();
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const overlay = document.getElementById("pairingOverlay");
      return !s.pairingOpen && overlay && overlay.hidden && s.connection.phase === "idle";
    },
    null,
    { timeout: 3000 },
  );
  assertNoErrors(errors);
});

test("pairing flow: controller connects, confirms, display auto-dismisses and focuses New Game", { timeout: 30_000 }, async (t) => {
  const { display, controller, controllerErrors, code } = await pairAndStart(t);
  const displayPage = display.page;

  const finalDisplay = await displayState(displayPage);
  assert.equal(finalDisplay.connection.phase, "connected");
  assert.equal(finalDisplay.connection.controllerConnected, true);
  assert.equal(finalDisplay.pairingOpen, false);
  assert.equal(finalDisplay.game.titleSelection, 0);

  const controllerSnap = await controllerState(controller);
  assert.equal(controllerSnap.code, code);
  assert.equal(controllerSnap.game, "game-pending");
  assert.equal(controllerSnap.paired, true);
  assert.equal(controllerSnap.connected, true);
  assert.equal(controllerSnap.gamepadVisible, true);
  assert.equal(controllerSnap.tokenStored, true);
  assert.equal(new URL(controller.url()).searchParams.get("code"), code);

  const pill = await displayPage.evaluate(() => {
    const el = document.getElementById("lodalite-connection-pill");
    return { hidden: el.hidden, state: el.dataset.state, text: el.textContent };
  });
  assert.equal(pill.hidden, false);
  assert.equal(pill.state, "connected");
  assert.match(pill.text, /Controller connected/);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("gameplay: buttons, d-pad, multitouch, short taps, menus and restart modal work over WebSockets", { timeout: 75_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairAndStart(t);
  const displayPage = display.page;
  const errors = display.errors;

  // Remote menu navigation on the title screen: DOWN -> item 1, UP -> item 0.
  await quickTapButton(controller, cdp, '[data-button="DOWN"]');
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().game.titleSelection === 1);
  await quickTapButton(controller, cdp, '[data-button="UP"]');
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().game.titleSelection === 0);

  // A on the title screen starts a run.
  await quickTapButton(controller, cdp, '[data-button="A"]');
  await waitForGameState(displayPage, "playing");
  const spawnX = (await gameState(displayPage)).playerX;

  // Short tap A while playing jumps (down+up sent back-to-back).
  const groundY = (await gameState(displayPage)).playerY;
  await quickTapButton(controller, cdp, '[data-button="A"]');
  await waitUntil(displayPage, (y0) => window.__GAME_TEST__().playerY < y0 - 8, groundY, 1500);
  // Let the jump finish before the next checks.
  await waitUntil(displayPage, (y0) => window.__GAME_TEST__().playerY >= y0 - 0.5, groundY, 2500);

  // D-pad RIGHT moves the player right.
  const xStart = (await gameState(displayPage)).playerX;
  const rightPoint = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  await touchStart(cdp, [rightPoint]);
  await waitControllerButtons(controller, BITS.RIGHT);
  await waitUntil(displayPage, (x0) => window.__GAME_TEST__().playerX > x0 + 32, xStart, 2500);
  await releaseAllTouches(controller, cdp);
  await waitUntil(displayPage, () => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & 8) === 0);

  // D-pad LEFT moves the player left.
  const xBeforeLeft = (await gameState(displayPage)).playerX;
  await touchStart(cdp, [{ ...(await centerOf(controller, '[data-button="LEFT"]')), id: 1 }]);
  await waitControllerButtons(controller, BITS.LEFT);
  await waitUntil(displayPage, (x0) => window.__GAME_TEST__().playerX < x0 - 24, xBeforeLeft, 2500);
  await releaseAllTouches(controller, cdp);

  // B attacks: ammo decreases and a projectile exists.
  const beforeShot = await gameState(displayPage);
  await quickTapButton(controller, cdp, '[data-button="B"]');
  await waitUntil(
    displayPage,
    ({ ammo, projectiles }) => {
      const g = window.__GAME_TEST__();
      return g.ammo < ammo && g.projectiles.length > projectiles;
    },
    { ammo: beforeShot.ammo, projectiles: beforeShot.projectiles.length },
    2000,
  );

  // X requests a dash; the game consumes dashRequested on the next frame.
  await displayPage.evaluate(() => {
    window.__dashProbe = { seen: false };
    clearInterval(window.__dashProbeTimer);
    window.__dashProbeTimer = setInterval(() => {
      if (window.__LODALITE_DISPLAY_TEST__.getState().game.dashRequested) {
        window.__dashProbe.seen = true;
      }
    }, 1);
  });
  await quickTapButton(controller, cdp, '[data-button="X"]');
  await waitUntil(displayPage, () => window.__dashProbe.seen === true, null, 2000);
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().game.dashRequested === false, null, 2000);
  await displayPage.evaluate(() => {
    clearInterval(window.__dashProbeTimer);
    delete window.__dashProbeTimer;
  });

  // Y opens the power choice screen with three choices.
  await quickTapButton(controller, cdp, '[data-button="Y"]');
  await waitUntil(
    displayPage,
    () => {
      const g = window.__LODALITE_DISPLAY_TEST__.getState().game;
      return window.__GAME_TEST__().state === "powerChoice" && g.powerChoices === 3;
    },
    null,
    2000,
  );
  // D-pad RIGHT changes selection, A confirms.
  await quickTapButton(controller, cdp, '[data-button="RIGHT"]');
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().game.powerChoiceSelection === 1, null, 2000);
  await quickTapButton(controller, cdp, '[data-button="A"]');
  await waitUntil(
    displayPage,
    () => window.__GAME_TEST__().state === "playing" && window.__LODALITE_DISPLAY_TEST__.getState().game.powerChoices === 0,
    null,
    2500,
  );

  // START pauses, d-pad navigates the pause menu, START resumes from Continue.
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForGameState(displayPage, "paused");
  await quickTapButton(controller, cdp, '[data-button="DOWN"]');
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().game.pauseSelection === 1, null, 2000);
  await quickTapButton(controller, cdp, '[data-button="UP"]');
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().game.pauseSelection === 0, null, 2000);
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await waitForGameState(displayPage, "playing");

  // SELECT opens restart confirmation; B cancels and resumes.
  await quickTapButton(controller, cdp, '[data-button="SELECT"]');
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const modal = document.getElementById("restartConfirmOverlay");
      return s.restartConfirmOpen && modal && !modal.hidden && s.game.state === "paused";
    },
    null,
    { timeout: 2500 },
  );
  await quickTapButton(controller, cdp, '[data-button="B"]');
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const modal = document.getElementById("restartConfirmOverlay");
      return !s.restartConfirmOpen && modal.hidden && s.game.state === "playing";
    },
    null,
    { timeout: 2500 },
  );

  // Move away from spawn and spend ammo so restart has a visible effect,
  // then SELECT + A confirms a fresh run at the spawn point with full ammo.
  // Wait and assert against the same spawnX baseline so timing/load cannot
  // leave the player inside the post-wait assertion margin.
  const preRestartRight = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  await touchStart(cdp, [preRestartRight]);
  await waitControllerButtons(controller, BITS.RIGHT);
  await waitUntil(
    displayPage,
    (spawn) => window.__GAME_TEST__().playerX > spawn + 60,
    spawnX,
    5000,
  );
  await releaseAllTouches(controller, cdp);
  await waitUntil(displayPage, () => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & 8) === 0);

  await quickTapButton(controller, cdp, '[data-button="SELECT"]');
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().restartConfirmOpen === true, null, 2000);
  const preRestart = await gameState(displayPage);
  assert.ok(preRestart.playerX > spawnX + 40, `player should be away from spawn before restart (spawn ${spawnX}, now ${preRestart.playerX})`);
  assert.ok(preRestart.ammo < 10, `ammo should be spent before restart (got ${preRestart.ammo})`);
  await quickTapButton(controller, cdp, '[data-button="A"]');
  await waitUntil(
    displayPage,
    (initialX) => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const g = window.__GAME_TEST__();
      const modal = document.getElementById("restartConfirmOverlay");
      return (
        !s.restartConfirmOpen &&
        modal.hidden &&
        g.state === "playing" &&
        g.ammo === 10 &&
        Math.abs(g.playerX - initialX) <= 2
      );
    },
    spawnX,
    3000,
  );

  // Multi-touch: hold RIGHT, add A -> bitmask has both; release A -> RIGHT only.
  const rightPt = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  const aPt = { ...(await centerOf(controller, '[data-button="A"]')), id: 2 };
  await touchStart(cdp, [rightPt]);
  await waitControllerButtons(controller, BITS.RIGHT);
  await touchStart(cdp, [rightPt, aPt]);
  await waitControllerButtons(controller, BITS.RIGHT | BITS.A);
  const multiState = await controllerState(controller);
  assert.ok(multiState.pressed.includes("RIGHT"));
  assert.ok(multiState.pressed.includes("A"));
  const pressedVisuals = await controller.evaluate(() => {
    const right = document.querySelector('[data-button="RIGHT"]');
    const a = document.querySelector('[data-button="A"]');
    return {
      right: right.getAttribute("aria-pressed"),
      a: a.getAttribute("aria-pressed"),
      rightClass: right.classList.contains("is-pressed"),
      aClass: a.classList.contains("is-pressed"),
    };
  });
  assert.deepEqual(pressedVisuals, { right: "true", a: "true", rightClass: true, aClass: true });
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().remote.held === (8 | 16), null, 2000);

  await touchEnd(cdp, [aPt]);
  await waitControllerButtons(controller, BITS.RIGHT);
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().remote.held === 8, null, 2000);
  await touchEnd(cdp, [rightPt]);
  await waitControllerButtons(controller, 0);
  await waitUntil(displayPage, () => window.__LODALITE_DISPLAY_TEST__.getState().remote.held === 0, null, 2000);

  assertNoErrors(errors);
  assertNoErrors(controllerErrors);
});

test("disconnect while holding right pauses, clears input, and reconnect requires Start", { timeout: 45_000 }, async (t) => {
  const { display, controllerContext, controller, controllerErrors, cdp, code } = await pairAndStart(t, { start: true });
  const displayPage = display.page;

  // Hold RIGHT and let the player actually move.
  const rightPoint = { ...(await centerOf(controller, '[data-button="RIGHT"]')), id: 1 };
  await touchStart(cdp, [rightPoint]);
  await waitControllerButtons(controller, BITS.RIGHT);
  const x0 = (await gameState(displayPage)).playerX;
  await waitUntil(displayPage, (x) => window.__GAME_TEST__().playerX > x + 20, x0, 2500);

  // Grab the reconnect token from sessionStorage, then drop the page/socket.
  const tokenInfo = await controller.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    return { key: s.tokenKey, token: s.tokenKey ? sessionStorage.getItem(s.tokenKey) : null };
  });
  assert.match(tokenInfo.token || "", /^[0-9a-f]{64}$/, "controller should have stored a reconnect token");
  await controller.close();

  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.game.state === "paused" &&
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

  // While paused, the player position must not drift.
  const pausedX = (await gameState(displayPage)).playerX;
  await displayPage.waitForTimeout(250);
  assert.equal((await gameState(displayPage)).playerX, pausedX, "player should not move while paused");

  // Reopen the same controller code with the stored token: auto-reconnects.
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
  const reopenErrors = watchPage(reopened, "controller-reopened");
  const reopenCdp = await controllerContext.newCDPSession(reopened);
  await reopened.goto(controllerUrl(code), { waitUntil: "load" });
  await reopened.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.connected && s.resumed === true);
    },
    null,
    { timeout: 6000 },
  );
  await waitControllerGamepad(reopened);
  await waitUntil(reopened, () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true, null, 2000);

  // Display sees reconnect, stays paused, and requires Start.
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.connection.phase === "connected" &&
          s.connection.controllerConnected === true &&
          s.game.state === "paused" &&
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

  // Stays paused until Start is pressed.
  await displayPage.waitForTimeout(300);
  assert.equal((await gameState(displayPage)).state, "paused", "reconnect must not auto-resume");

  await quickTapButton(reopened, reopenCdp, '[data-button="START"]');
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.game.state === "playing" &&
          s.remote.requireStart === false &&
          s.remote.held === 0 &&
          pill &&
          pill.dataset.state === "connected" &&
          /Controller connected/.test(pill.textContent || ""),
      );
    },
    null,
    { timeout: 3000 },
  );

  // Neutral controls: let residual velocity settle, then ensure the player is not stuck moving.
  await displayPage.waitForTimeout(500);
  const settledX = (await gameState(displayPage)).playerX;
  await displayPage.waitForTimeout(350);
  const finalX = (await gameState(displayPage)).playerX;
  assert.ok(Math.abs(finalX - settledX) < 3, `player should be stationary after resume (moved ${Math.abs(finalX - settledX)}px)`);
  assert.equal((await controllerState(reopened)).reconnectNotice, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopenErrors);
});

test("controller reload with saved token auto-reconnects resumed and requires Start", { timeout: 45_000 }, async (t) => {
  const { display, controller, controllerErrors, code } = await pairAndStart(t, { start: true });
  const displayPage = display.page;

  await controller.reload({ waitUntil: "load" });
  const controllerSnap = await (async () => {
    await controller.waitForFunction(
      () => {
        const s = window.__CONTROLLER_TEST__?.getState?.();
        return Boolean(s && s.paired && s.connected && s.resumed === true);
      },
      null,
      { timeout: 7000 },
    );
    await waitControllerGamepad(controller);
    return controllerState(controller);
  })();
  assert.equal(controllerSnap.code, code);
  assert.equal(controllerSnap.resumed, true);
  assert.equal(controllerSnap.tokenStored, true);
  await waitUntil(controller, () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true, null, 2000);
  assert.equal(await controller.locator("#code-screen").isHidden(), true, "reload should not ask for code again");

  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.connection.phase === "connected" &&
          s.connection.controllerConnected &&
          s.game.state === "paused" &&
          s.remote.requireStart === true &&
          s.remote.held === 0 &&
          pill &&
          pill.dataset.state === "reconnected",
      );
    },
    null,
    { timeout: 5000 },
  );

  await displayPage.waitForTimeout(250);
  assert.equal((await gameState(displayPage)).state, "paused", "reloaded controller reconnect must stay paused");

  const cdp = await controller.context().newCDPSession(controller);
  await quickTapButton(controller, cdp, '[data-button="START"]');
  await displayPage.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.state === "playing" && s.remote.requireStart === false && s.remote.held === 0;
    },
    null,
    { timeout: 3000 },
  );
  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("pairing code is single-use: second no-token controller connection fails", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors, code } = await pairAndStart(t);

  const freshContext = await newControllerContext(t);
  const fresh = await freshContext.newPage();
  const freshErrors = watchPage(fresh, "controller-second");
  await fresh.goto(controllerUrl(code), { waitUntil: "load" });
  await fresh.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.screen === "code" && s.paired === false && s.error);
    },
    null,
    { timeout: 6000 },
  );
  const errorInfo = await fresh.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    const errorEl = document.getElementById("code-error");
    return {
      error: s.error,
      errorVisible: Boolean(errorEl && !errorEl.hidden),
      errorText: errorEl?.textContent || "",
      codeScreenVisible: !document.getElementById("code-screen").hidden,
    };
  });
  assert.equal(errorInfo.errorVisible, true);
  assert.equal(errorInfo.codeScreenVisible, true);
  assert.match(errorInfo.error, /already been used/i);
  assert.match(errorInfo.errorText, /already been used/i);

  // Original controller and display connection remain healthy.
  assert.equal((await controllerState(controller)).connected, true);
  const displayAfter = await displayState(display.page);
  assert.equal(displayAfter.connection.controllerConnected, true);
  assert.equal(displayAfter.connection.phase, "connected");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(freshErrors);
});

test("manual pairing: enter code on controller without query code", { timeout: 35_000 }, async (t) => {
  const display = await openDisplay(t);
  const info = await openPairingOverlay(display.page);
  const controllerContext = await newControllerContext(t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "controller-manual");

  await controller.goto(controllerUrl(), { waitUntil: "load" });
  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.screen === "code" && !s.paired);
    },
    null,
    { timeout: 5000 },
  );
  assert.equal(await controller.locator("#code-input").isVisible(), true);
  assert.equal(await controller.locator("#gamepad-screen").isHidden(), true);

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
        return Boolean(s.connection.phase === "connected" && s.connection.controllerConnected && !s.pairingOpen);
      },
      null,
      { timeout: 6000 },
    ),
    waitControllerGamepad(controller),
  ]);
  const snap = await controllerState(controller);
  assert.equal(snap.code, info.code);
  assert.equal(snap.connected, true);
  assert.equal(new URL(controller.url()).searchParams.get("code"), info.code);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("invalid code: inline validation and unused-code error stay usable for retry", { timeout: 35_000 }, async (t) => {
  const display = await openDisplay(t);
  const info = await openPairingOverlay(display.page);
  const controllerContext = await newControllerContext(t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, "controller-invalid");

  await controller.goto(controllerUrl(), { waitUntil: "load" });
  await controller.waitForFunction(() => window.__CONTROLLER_TEST__?.getState?.().screen === "code", null, {
    timeout: 5000,
  });

  // Short code fails locally with inline validation.
  await controller.locator("#code-input").fill("abc");
  await controller.locator("#code-submit").click();
  await waitUntil(
    controller,
    () => {
      const s = window.__CONTROLLER_TEST__.getState();
      const err = document.getElementById("code-error");
      return s.screen === "code" && !err.hidden && /6 characters/i.test(err.textContent);
    },
    null,
    2000,
  );

  // A well-formed but unused code is rejected by the Worker (close 4004).
  const badCode = info.code === "ZZZZZZ" ? "YYYYYY" : "ZZZZZZ";
  await controller.locator("#code-input").fill(badCode);
  await controller.locator("#code-submit").click();
  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.screen === "code" && s.paired === false && /could not be found/i.test(s.error));
    },
    null,
    { timeout: 6000 },
  );
  const errorInfo = await controller.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    const err = document.getElementById("code-error");
    const input = document.getElementById("code-input");
    return {
      error: s.error,
      errorText: err.textContent,
      errorHidden: err.hidden,
      inputDisabled: input.disabled,
      codeScreenHidden: document.getElementById("code-screen").hidden,
      gamepadHidden: document.getElementById("gamepad-screen").hidden,
    };
  });
  assert.equal(errorInfo.errorHidden, false);
  assert.match(errorInfo.errorText, /could not be found/i);
  assert.equal(errorInfo.inputDisabled, false);
  assert.equal(errorInfo.codeScreenHidden, false);
  assert.equal(errorInfo.gamepadHidden, true);

  // The same page remains usable: entering the real code now pairs.
  await controller.locator("#code-input").fill(info.code);
  await controller.locator("#code-submit").click();
  await waitControllerGamepad(controller);
  await display.page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return Boolean(s.connection.phase === "connected" && s.connection.controllerConnected && !s.pairingOpen);
    },
    null,
    { timeout: 6000 },
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("portrait: rotate prompt blocks controls and landscape recovers", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairAndStart(t);

  // Landscape: rotate prompt hidden, gamepad visible, controls live.
  assert.equal((await controllerState(controller)).gamepadVisible, true);
  const landscapePrompt = await controller.evaluate(() => getComputedStyle(document.getElementById("rotate-prompt")).display);
  assert.equal(landscapePrompt, "none");

  await controller.setViewportSize(PORTRAIT);
  await controller.waitForFunction(
    () =>
      window.matchMedia("(orientation: portrait)").matches &&
      getComputedStyle(document.getElementById("rotate-prompt")).display !== "none",
    null,
    { timeout: 3000 },
  );
  const portraitInfo = await controller.evaluate(() => {
    const prompt = document.getElementById("rotate-prompt");
    const app = document.getElementById("app");
    const promptStyle = getComputedStyle(prompt);
    const appStyle = getComputedStyle(app);
    const rect = prompt.getBoundingClientRect();
    const topEl = document.elementFromPoint(window.innerWidth * 0.5, window.innerHeight * 0.5);
    return {
      promptDisplay: promptStyle.display,
      promptCovers: rect.width >= window.innerWidth && rect.height >= window.innerHeight,
      promptText: prompt.textContent.replace(/\s+/g, " ").trim(),
      appVisibility: appStyle.visibility,
      appPointerEvents: appStyle.pointerEvents,
      centerCoveredByPrompt: Boolean(topEl && (topEl === prompt || prompt.contains(topEl))),
    };
  });
  assert.notEqual(portraitInfo.promptDisplay, "none");
  assert.equal(portraitInfo.promptCovers, true);
  assert.match(portraitInfo.promptText, /Rotate your phone/i);
  assert.equal(portraitInfo.appVisibility, "hidden");
  assert.equal(portraitInfo.appPointerEvents, "none");
  assert.equal(portraitInfo.centerCoveredByPrompt, true);

  // Touches on control locations are blocked while portrait.
  const seqBefore = (await controllerState(controller)).seq;
  await touchStart(cdp, [{ x: Math.round(PORTRAIT.width * 0.5), y: Math.round(PORTRAIT.height * 0.5), id: 1 }]);
  await controller.waitForTimeout(120);
  const blockedState = await controllerState(controller);
  assert.equal(blockedState.buttons, 0);
  assert.deepEqual(blockedState.pressed, []);
  await touchEnd(cdp, []);
  assert.equal((await controllerState(controller)).buttons, 0);

  // Back to landscape recovers the gamepad and controls.
  await controller.setViewportSize(LANDSCAPE);
  await controller.waitForFunction(
    () =>
      window.matchMedia("(orientation: landscape)").matches &&
      getComputedStyle(document.getElementById("rotate-prompt")).display === "none" &&
      window.__CONTROLLER_TEST__.getState().gamepadVisible === true,
    null,
    { timeout: 3000 },
  );
  const rightPoint = await centerOf(controller, '[data-button="RIGHT"]');
  await touchStart(cdp, [{ ...rightPoint, id: 1 }]);
  await waitControllerButtons(controller, BITS.RIGHT);
  assert.ok((await controllerState(controller)).seq > seqBefore);
  await releaseAllTouches(controller, cdp);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("diagnostics: RTT, input rate and display FPS update", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors } = await pairAndStart(t);
  const displayPage = display.page;

  await controller.locator("#diag-toggle").click();
  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__.getState();
      const panel = document.getElementById("diag-panel");
      return s.diagnosticsOpen === true && panel && !panel.hidden;
    },
    null,
    { timeout: 2000 },
  );

  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__.getState();
      const fps = Number.isFinite(s.displayFps) ? s.displayFps : -1;
      return (
        s.rttMs !== null &&
        Number.isFinite(s.rttMs) &&
        s.rttMs >= 0 &&
        s.inputRate > 0 &&
        fps > 0
      );
    },
    null,
    { timeout: 8000 },
  );
  await displayPage.waitForFunction(() => window.__LODALITE_DISPLAY_TEST__.getState().fps > 0, null, {
    timeout: 5000,
  });

  const snap = await controllerState(controller);
  const dom = await controller.evaluate(() => ({
    rtt: document.getElementById("diag-rtt").textContent,
    rate: document.getElementById("diag-rate").textContent,
    fps: document.getElementById("diag-fps").textContent,
  }));
  assert.ok(Number.isFinite(snap.rttMs) && snap.rttMs >= 0, `RTT should be finite (got ${snap.rttMs})`);
  assert.ok(snap.inputRate > 0, `input rate should be > 0 (got ${snap.inputRate})`);
  assert.ok(snap.displayFps > 0, `display FPS should be > 0 (got ${snap.displayFps})`);
  assert.match(dom.rtt, /^\d+ ms$/);
  assert.match(dom.rate, /^[0-9.]+ \/s$/);
  assert.match(dom.fps, /^[0-9.]+ fps$/);
  const displaySnap = await displayState(displayPage);
  assert.ok(displaySnap.fps > 0, `display measured FPS should be > 0 (got ${displaySnap.fps})`);

  // Toggling diagnostics closes the panel again.
  await controller.locator("#diag-toggle").click();
  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__.getState();
      return s.diagnosticsOpen === false && document.getElementById("diag-panel").hidden;
    },
    null,
    { timeout: 2000 },
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("worker: health, CORS, preflight and session creation", { timeout: 15_000 }, async () => {
  const health = await fetch(`${WIRE_HTTP}/health`);
  assert.equal(health.status, 200);
  const healthBody = await health.json();
  assert.equal(healthBody.ok, true);
  assert.ok(healthBody.service, "health should identify the service");

  const allowedOrigin = STATIC_BASE;
  const allowed = await fetch(`${WIRE_HTTP}/health`, { headers: { Origin: allowedOrigin } });
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("access-control-allow-origin"), allowedOrigin);

  const evil = await fetch(`${WIRE_HTTP}/health`, { headers: { Origin: "https://evil.example" } });
  assert.equal(evil.status, 403);
  assert.equal(evil.headers.get("access-control-allow-origin"), null);

  const preflight = await fetch(`${WIRE_HTTP}/api/session`, {
    method: "OPTIONS",
    headers: {
      Origin: allowedOrigin,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), allowedOrigin);
  assert.match(preflight.headers.get("access-control-allow-methods") || "", /POST/);

  const evilSession = await fetch(`${WIRE_HTTP}/api/session`, {
    method: "POST",
    headers: { Origin: "https://evil.example" },
  });
  assert.equal(evilSession.status, 403);

  const created = await fetch(`${WIRE_HTTP}/api/session`, {
    method: "POST",
    headers: { Origin: allowedOrigin },
  });
  assert.equal(created.status, 200);
  assert.equal(created.headers.get("access-control-allow-origin"), allowedOrigin);
  assert.equal(created.headers.get("cache-control"), "no-store");
  const body = await created.json();
  assert.match(body.code, CODE_RE);
  assert.match(body.displayToken, /^[0-9a-f]{64}$/);
  assert.ok(body.expiresAt > Date.now());
  assert.ok(body.expiresAt <= Date.now() + 5 * 60 * 1000 + 5000);
});
