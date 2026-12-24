// Shared Playwright helpers for the multi-game end-to-end suites.
import assert from "node:assert/strict";
import fs from "node:fs";

export const STATIC_BASE =
  process.env.STATIC_BASE_URL || `http://localhost:${process.env.STATIC_PORT || 4173}`;
export const WIRE_HTTP =
  process.env.WIRE_HTTP_URL || `http://localhost:${process.env.WIRE_PORT || 8787}`;
export const WIRE_WS =
  process.env.WIRE_WS_URL || `ws://localhost:${process.env.WIRE_PORT || 8787}`;
export const CONTROLLER_BASE = `${STATIC_BASE}/controller/`;
export const LANDSCAPE = { width: 844, height: 390 };
export const PORTRAIT = { width: 390, height: 844 };

export const BITS = {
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
export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export function findChromium() {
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

export function watchPage(page, label) {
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

export function assertNoErrors(errors) {
  assert.deepEqual(errors, [], `unexpected browser errors:\n${errors.join("\n")}`);
}

export function displayUrl(gameId) {
  const params = new URLSearchParams({
    wire: WIRE_WS,
    controllerBase: CONTROLLER_BASE,
    test: "1",
  });
  return `${STATIC_BASE}/${gameId}/?${params.toString()}`;
}

export function controllerUrl({ code, game } = {}) {
  const params = new URLSearchParams({ wire: WIRE_WS });
  if (code) params.set("code", code);
  if (game) params.set("game", game);
  return `${CONTROLLER_BASE}?${params.toString()}`;
}

// Returned pairing URLs are production-shaped (no wire override). Tests running
// on a non-default Worker port add the wire override while preserving all
// code/game parameters produced by the display.
export function controllerLocationFromPairing(returnedUrl) {
  const url = new URL(returnedUrl);
  if (WIRE_WS !== "ws://localhost:8787") url.searchParams.set("wire", WIRE_WS);
  return url.toString();
}

export async function newControllerContext(browser, t, viewport = LANDSCAPE) {
  const context = await browser.newContext({
    viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  t.after(() => context.close());
  return context;
}

export function displayState(page) {
  return page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.getState());
}

export function controllerState(page) {
  return page.evaluate(() => window.__CONTROLLER_TEST__.getState());
}

export async function waitForGameReady(page, gameId, timeout = 12_000) {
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

export async function openDisplay(t, browser, gameId) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, `display-${gameId}`);
  await page.goto(displayUrl(gameId), { waitUntil: "load" });
  await waitForGameReady(page, gameId);
  return { context, page, errors };
}

export async function waitControllerGamepad(page, timeout = 8000) {
  await page.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.paired && s.connected && s.gamepadVisible && s.screen === "gamepad");
    },
    null,
    { timeout },
  );
}

export async function waitDisplayPaired(page, timeout = 8000) {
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

export async function openPairingOverlay(page) {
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
      cancelVisible: Boolean(
        document.getElementById("pairingCancel") &&
          !document.getElementById("pairingCancel").hidden,
      ),
    };
  });
}

export async function pairGame(t, browser, gameId, { beforePair } = {}) {
  const display = await openDisplay(t, browser, gameId);
  if (typeof beforePair === "function") await beforePair(display.page);
  const info = await openPairingOverlay(display.page);
  const controllerContext = await newControllerContext(browser, t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, `controller-${gameId}`);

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
        const s = window.__LODALITE_DISPLAY_TEST__.getState();
        return Boolean(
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
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(!s.pairingOpen && overlay && overlay.hidden);
    },
    null,
    { timeout: 6000 },
  );
  await waitDisplayPaired(display.page);

  return {
    display,
    controllerContext,
    controller,
    controllerErrors,
    info,
    code: info.code,
    cdp: await controllerContext.newCDPSession(controller),
  };
}

export function cdpPoint(point, id = 1) {
  return { x: point.x, y: point.y, id, radiusX: 4, radiusY: 4, force: 1 };
}

export async function touchStart(cdp, points) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: points.map((point) => cdpPoint(point, point.id ?? 1)),
  });
}

export async function touchEnd(cdp, remainingPoints = []) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: remainingPoints.map((point) => cdpPoint(point, point.id ?? 1)),
  });
}

export async function touchMove(cdp, points) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchMove",
    touchPoints: points.map((point) => cdpPoint(point, point.id ?? 1)),
  });
}

export async function touchCancel(cdp) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
}

export async function centerOf(page, selector) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(
    box && box.width > 0 && box.height > 0,
    `expected visible bounding box for ${selector}`,
  );
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

export async function waitControllerButtons(page, expected, timeout = 2500) {
  await page.waitForFunction(
    (mask) => window.__CONTROLLER_TEST__?.getState?.().buttons === mask,
    expected,
    { timeout },
  );
}

export async function pressButton(controller, cdp, name, id = 1) {
  const point = { ...(await centerOf(controller, `[data-button="${name}"]`)), id };
  await touchStart(cdp, [point]);
  return point;
}

export async function releaseButton(controller, cdp) {
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

export async function quickTapButton(controller, cdp, selectorOrName, id = 1) {
  const selector = selectorOrName.startsWith("[") || selectorOrName.startsWith("#")
    ? selectorOrName
    : `[data-button="${selectorOrName}"]`;
  const point = { ...(await centerOf(controller, selector)), id };
  await touchStart(cdp, [point]);
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

export async function releaseAllTouches(controller, cdp) {
  await touchEnd(cdp, []);
  await waitControllerButtons(controller, 0);
}

export async function waitUntil(page, predicate, arg, timeout = 3000) {
  await page.waitForFunction(predicate, arg, { timeout });
}

// ---------------------------------------------------------------------------
// Pairing-overlay / controller reconnect helpers
// ---------------------------------------------------------------------------

export async function openPairingOverlayOnly(page, timeout = 8000) {
  await page.locator("#connect-controller").click();
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__?.getState?.();
      return Boolean(
        s &&
          s.pairingOpen &&
          s.connection?.phase === "waiting" &&
          s.connection.socketOpen &&
          /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/.test(s.connection.code),
      );
    },
    null,
    { timeout },
  );
}

export async function closePairingOverlayOnly(page) {
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.closePairing());
  await page.waitForFunction(
    () => !window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 3000 },
  );
}

export async function getControllerToken(controller) {
  return controller.evaluate(() => {
    const s = window.__CONTROLLER_TEST__.getState();
    return {
      key: s.tokenKey,
      token: s.tokenKey ? sessionStorage.getItem(s.tokenKey) : null,
    };
  });
}

export async function reopenControllerWithToken(
  browser,
  t,
  controllerContext,
  { code, gameId, tokenInfo },
  { reload = false } = {},
) {
  await controllerContext.addInitScript(
    ({ key, token }) => {
      try {
        sessionStorage.setItem(key, token);
      } catch {
        // Ignore storage errors.
      }
    },
    tokenInfo,
  );
  // Close the original page before opening the replacement so the Worker sees
  // a real display-side controller disconnect first.
  const oldPages = controllerContext.pages();
  for (const old of oldPages) {
    if (!old.isClosed()) await old.close();
  }
  const reopened = await controllerContext.newPage();
  const errors = watchPage(reopened, `controller-${gameId}-reopened`);
  await reopened.goto(controllerUrl({ code, game: gameId }), { waitUntil: "load" });
  await reopened.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.connected && s.paired && s.resumed === true);
    },
    null,
    { timeout: 6000 },
  );
  await waitControllerGamepad(reopened);
  await reopened.waitForFunction(
    () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true,
    null,
    { timeout: 2500 },
  );
  const cdp = await controllerContext.newCDPSession(reopened);
  if (reload) {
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
    await reopened.waitForFunction(
      () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true,
      null,
      { timeout: 2500 },
    );
    assert.equal(
      await reopened.locator("#code-screen").isHidden(),
      true,
      "controller reload should not ask for the pairing code again",
    );
  }
  return { page: reopened, errors, cdp };
}

export async function waitDisplayReconnected(page, timeout = 5000) {
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.connection.phase === "connected" &&
          s.connection.controllerConnected === true &&
          s.remote.requireStart === true &&
          s.remote.held === 0 &&
          pill &&
          !pill.hidden &&
          pill.dataset.state === "reconnected" &&
          /press Start/i.test(pill.textContent || ""),
      );
    },
    null,
    { timeout },
  );
}

export async function waitDisplayDisconnected(page, timeout = 4000) {
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(
        s.connection.controllerConnected === false &&
          s.connection.phase === "disconnected" &&
          s.remote.held === 0 &&
          s.remote.latched === 0 &&
          s.remote.requireStart === true &&
          pill &&
          !pill.hidden &&
          pill.dataset.state === "disconnected" &&
          /Controller disconnected/.test(pill.textContent || ""),
      );
    },
    null,
    { timeout },
  );
}
