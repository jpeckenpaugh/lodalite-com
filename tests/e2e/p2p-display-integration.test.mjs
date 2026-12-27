// End-to-end integration of the actual arcade display host with the /watch/
// spectator replay page and seat-2 P2P controller link.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import {
  STATIC_BASE,
  WIRE_WS,
  assertNoErrors,
  centerOf,
  controllerLocationFromPairing,
  controllerState,
  findChromium,
  openPairingOverlay,
  touchEnd,
  touchStart,
  watchPage,
} from "./game-helpers.mjs";

let browser;

before(async () => {
  const executablePath = findChromium();
  if (!executablePath) throw new Error("No Chromium executable found");
  browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--autoplay-policy=no-user-gesture-required",
      "--disable-features=WebRtcHideLocalIpsWithMdns",
    ],
  });
});

after(async () => {
  await browser?.close();
});

function arcadeUrl(game) {
  const params = new URLSearchParams({
    wire: WIRE_WS,
    controllerBase: `${STATIC_BASE}/controller/`,
    test: "1",
    game,
    seed: "1",
  });
  return `${STATIC_BASE}/arcade/?${params.toString()}`;
}

function watchUrl(code) {
  const params = new URLSearchParams({ code, wire: WIRE_WS });
  return `${STATIC_BASE}/watch/?${params.toString()}`;
}

function controllerUrl(code, seat) {
  const params = new URLSearchParams({ code, seat: String(seat), wire: WIRE_WS });
  return `${STATIC_BASE}/controller/?${params.toString()}`;
}

test("display host + /watch/ spectator replay + seat-2 Pulse Court P2P controller", { timeout: 90000 }, async () => {
  const displayContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const displayPage = await displayContext.newPage();
  const displayErrors = watchPage(displayPage, "display-p2p-int");
  await displayPage.goto(arcadeUrl("ldl-001"), { waitUntil: "load" });
  await displayPage.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(s && s.view === "game" && s.gameState === "title");
    },
    null,
    { timeout: 12000 },
  );
  // Pair a P1 controller first (creates the room/pairing session).
  await displayPage.evaluate(() => window.__ARCADE_TEST__.openPairing());
  await displayPage.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return Boolean(s.connection?.phase === "waiting" && /^[A-Z2-9]{6}$/.test(s.connection.code || ""));
    },
    null,
    { timeout: 8000 },
  );
  const pairingCode = await displayPage.evaluate(
    () => window.__ARCADE_TEST__.getState().connection.code,
  );
  const controller1Context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const controller1 = await controller1Context.newPage();
  const controller1Errors = watchPage(controller1, "controller-p1");
  const codeParams = new URLSearchParams({ code: pairingCode, wire: WIRE_WS });
  await controller1.goto(`${STATIC_BASE}/controller/?${codeParams.toString()}`, {
    waitUntil: "load",
  });
  await controller1.waitForFunction(
    () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
    null,
    { timeout: 8000 },
  );
  await displayPage.waitForFunction(
    () => Boolean(window.__ARCADE_TEST__?.getState?.().room?.code),
    null,
    { timeout: 8000 },
  );
  const room = await displayPage.evaluate(() => window.__ARCADE_TEST__.getRoom());
  assert.match(room.code, /^[A-Z2-9]{6}$/);
  assert.equal(room.config.maxControllers, 2);
  assert.ok(room.invites.watchUrl.includes("/watch/"), "watch invite URL should be present");

  await displayPage.evaluate(() => window.__LODALITE_DISPLAY_TEST__?.closePairing?.());
  await displayPage.waitForFunction(
    () => window.__ARCADE_TEST__.getState().pairingOpen === false,
    null,
    { timeout: 4000 },
  );
  await displayPage.evaluate(() => window.__ARCADE_TEST__.startRun());
  await displayPage.waitForFunction(
    () => window.__ARCADE_TEST__.getState().gameState === "playing",
    null,
    { timeout: 5000 },
  );
  await displayPage.keyboard.press("a");
  await displayPage.waitForTimeout(250);

  const watchContext = await browser.newContext({ viewport: { width: 900, height: 700 } });
  const watch1 = await watchContext.newPage();
  const watchErrors = watchPage(watch1, "watch-int-1");
  await watch1.goto(watchUrl(room.code), { waitUntil: "load" });
  await watch1.waitForFunction(
    () => {
      const s = window.__WATCH_TEST__?.getState?.();
      return Boolean(s && s.status === "live" && s.session?.ready && s.simState);
    },
    null,
    { timeout: 15000 },
  );
  const displayState = await displayPage.evaluate(() => window.__ARCADE_TEST__.getState());
  const watchState = await watch1.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(watchState.game.id, "ldl-001");
  assert.equal(watchState.simState.state, displayState.gameState);
  assert.equal(watchState.simState.score, displayState.score);
  assert.ok(watchState.renderedFrames > 0);

  // Seat-2 controller joins Pulse Court over P2P.
  const controllerContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  const controllerPage = await controllerContext.newPage();
  const controllerErrors = watchPage(controllerPage, "controller-p2");
  await controllerPage.goto(controllerUrl(room.code, 2), { waitUntil: "load" });
  await controllerPage.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(
        s &&
          s.seat === 2 &&
          s.p2pOpen &&
          s.transport === "p2p" &&
          s.gamepadVisible &&
          s.visibleButtons.includes("UP"),
      );
    },
    null,
    { timeout: 15000 },
  );
  await displayPage.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return Boolean(s.room?.participants?.some((p) => p.id === "p2") && s.p2);
    },
    null,
    { timeout: 10000 },
  );
  const cState = await controllerState(controllerPage);
  assert.equal(cState.seat, 2);
  assert.equal(cState.transport, "p2p");

  const cdp = await controllerContext.newCDPSession(controllerPage);
  const up = { ...(await centerOf(controllerPage, '[data-button="UP"]')), id: 1 };
  await touchStart(cdp, [up]);
  await controllerPage.waitForTimeout(220);
  await touchEnd(cdp, []);
  await displayPage.waitForTimeout(200);
  const twoPlayerState = await displayPage.evaluate(() => window.__ARCADE_TEST__.getState());
  assert.match(twoPlayerState.label || "", /2P/);
  assert.equal(twoPlayerState.p2.connected, true);

  assertNoErrors(displayErrors);
  assertNoErrors(watchErrors);
  assertNoErrors(controllerErrors);
  assertNoErrors(controller1Errors);

  await controller1Context.close();
  await controllerContext.close();
  await watchContext.close();
  await displayContext.close();
});
