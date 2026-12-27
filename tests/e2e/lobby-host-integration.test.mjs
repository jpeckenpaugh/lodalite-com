// End-to-end lobby flow: host shell auto-lists a Pulse Court table, a second
// player joins seat 2 from /lobby/ (no link copying), and a spectator clicks
// Watch from the lobby.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { STATIC_BASE, WIRE_WS, assertNoErrors, findChromium, watchPage } from "./game-helpers.mjs";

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

test("host auto-lists in lobby; Join 2P and Watch from lobby work without copied links", { timeout: 90000 }, async () => {
  const displayContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const displayPage = await displayContext.newPage();
  const displayErrors = watchPage(displayPage, "lobby-host-display");
  const params = new URLSearchParams({
    wire: WIRE_WS,
    controllerBase: `${STATIC_BASE}/controller/`,
    test: "1",
    game: "ldl-001",
    seed: "1",
  });
  await displayPage.goto(`${STATIC_BASE}/arcade/?${params.toString()}`, { waitUntil: "load" });
  await displayPage.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__?.getState?.();
      return Boolean(s && s.view === "game" && s.gameState === "title");
    },
    null,
    { timeout: 12000 },
  );
  await displayPage.evaluate(() => window.__ARCADE_TEST__.host());
  await displayPage.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return Boolean(s.room?.code && s.lobby?.table && s.lobby?.listed);
    },
    null,
    { timeout: 12000 },
  );
  const hostInfo = await displayPage.evaluate(() => window.__ARCADE_TEST__.getState());
  const code = hostInfo.room.code;
  assert.match(code, /^[A-Z2-9]{6}$/);
  assert.equal(hostInfo.lobby.table.code, code);
  assert.equal(hostInfo.lobby.table.maxControllers, 2);

  await displayPage.evaluate(() => window.__ARCADE_TEST__.startRun());
  await displayPage.waitForFunction(
    () => window.__ARCADE_TEST__.getState().gameState === "playing",
    null,
    { timeout: 5000 },
  );

  // Player 2 opens lobby and clicks Join 2P.
  const p2Context = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const p2Page = await p2Context.newPage();
  const p2Errors = watchPage(p2Page, "lobby-host-p2");
  const lobbyParams = new URLSearchParams({ wire: WIRE_WS });
  await p2Page.goto(`${STATIC_BASE}/lobby/?${lobbyParams.toString()}`, { waitUntil: "load" });
  await p2Page.waitForFunction(
    (roomCode) => {
      const s = window.__LOBBY_TEST__?.getState?.();
      return Boolean(s && s.connected && s.tables.some((t) => t.code === roomCode));
    },
    code,
    { timeout: 12000 },
  );
  const joinBtn = p2Page.locator(`.table-card[data-code="${code}"] button[data-action="join"]`);
  await joinBtn.waitFor({ state: "visible", timeout: 8000 });
  await Promise.all([
    p2Page.waitForURL((url) => url.pathname.startsWith("/controller/"), { timeout: 10000 }),
    joinBtn.click(),
  ]);
  await p2Page.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.seat === 2 && s.p2pOpen && s.transport === "p2p");
    },
    null,
    { timeout: 15000 },
  );
  await displayPage.waitForFunction(
    () => {
      const s = window.__ARCADE_TEST__.getState();
      return Boolean(s.p2?.connected && /2P/.test(s.label || ""));
    },
    null,
    { timeout: 10000 },
  );

  // Spectator opens lobby and clicks Watch.
  const watchContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const watchNav = await watchContext.newPage();
  const watchErrors = watchPage(watchNav, "lobby-host-watch-nav");
  await watchNav.goto(`${STATIC_BASE}/lobby/?${lobbyParams.toString()}`, { waitUntil: "load" });
  await watchNav.waitForFunction(
    (roomCode) => {
      const s = window.__LOBBY_TEST__?.getState?.();
      return Boolean(s && s.connected && s.tables.some((t) => t.code === roomCode));
    },
    code,
    { timeout: 12000 },
  );
  const watchBtn = watchNav.locator(`.table-card[data-code="${code}"] button[data-action="watch"]`);
  await watchBtn.waitFor({ state: "visible", timeout: 8000 });
  await Promise.all([
    watchNav.waitForURL((url) => url.pathname.startsWith("/watch/"), { timeout: 10000 }),
    watchBtn.click(),
  ]);
  await watchNav.waitForFunction(
    () => {
      const s = window.__WATCH_TEST__?.getState?.();
      return Boolean(s && s.status === "live" && s.session?.ready && s.simState);
    },
    null,
    { timeout: 15000 },
  );
  const watchState = await watchNav.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(watchState.game.id, "ldl-001");
  assert.equal(watchState.game.playerCount, 2);

  assertNoErrors(displayErrors);
  assertNoErrors(p2Errors);
  assertNoErrors(watchErrors);

  await watchContext.close();
  await p2Context.close();
  await displayContext.close();
});
