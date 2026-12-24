// End-to-end coverage for the feat/polish-pass changes:
// shared HUD home link + layout, self-hosted fonts/ORT/offline loading,
// SCALE//SHIFT X/Y remote controls, Turbo Tails inline cup retirement, and
// Minesweeper's pause-overlay new-seed action.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { GAMES } from "../../shared/games.js";
import {
  STATIC_BASE,
  WIRE_WS,
  assertNoErrors,
  controllerLocationFromPairing,
  controllerState,
  displayState,
  displayUrl,
  findChromium,
  getControllerToken,
  newControllerContext,
  openPairingOverlay,
  pairGame,
  quickTapButton,
  reopenControllerWithToken,
  waitControllerGamepad,
  waitDisplayDisconnected,
  waitDisplayPaired,
  waitDisplayReconnected,
  waitForGameReady,
  watchPage,
} from "./game-helpers.mjs";

const GAME_IDS = Object.values(GAMES)
  .filter((game) => !game.arcade)
  .map((game) => game.id);
const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile", width: 390, height: 844 },
];

// Game-specific UI the shared HUD must not cover. Selectors are intentionally
// elements (headers, controls, title cards), not full-screen background/canvas
// wrappers that the HUD is expected to float above.
const KEY_UI_SELECTORS = {
  "game-pending": [],
  "vacuum-town": ["#connect-controller", ".brand", "#shop-open", "#sound", "footer"],
  "rooftop-rush": [
    "#connect-controller",
    "#shopButton",
    ".brand",
    ".scorebox",
    ".hint",
    "#overlay .panel",
  ],
  "cupcake-2048": [
    "#connect-controller",
    "header h1",
    ".toolbar",
    "#restart",
    ".appearance",
    ".board-stage",
  ],
  "scale-shift": [
    "#connect-controller",
    ".hud-left",
    ".hud-right",
    "#pause-btn",
    "#shop-btn",
    "#ranks-btn",
    "#bgm-btn",
    "#mute-btn",
    "#overlay .overlay-card",
  ],
  "river-rush": ["#connect-controller", "header", "aside", "section", "footer"],
  lumentera: ["#connect-controller", ".title-card", "#hint", "#touch"],
  "threat-sweep": [
    "#connect-controller",
    "#app .app-header",
    "#app .hero-panel",
  ],
  minesweeper: [
    "#connect-controller",
    ".marquee",
    ".console",
    "#tab-play",
    ".control-cluster",
  ],
  "turbo-tails": [
    "#connect-controller",
    "header",
    ".home h1",
    ".home button",
  ],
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

function isLocalUrl(raw) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return true;
    return (
      url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "::1" ||
      url.hostname === "[::1]"
    );
  } catch {
    return false;
  }
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

async function waitForPillState(page, state, timeout = 6000) {
  await page.waitForFunction(
    (expected) => {
      const pill = document.getElementById("lodalite-connection-pill");
      return Boolean(pill && !pill.hidden && pill.dataset.state === expected);
    },
    state,
    { timeout },
  );
}

// Pair a lightweight synthetic controller over the real Worker WebSocket. This
// makes the shared HUD pill visible without needing a second browser page.
async function connectSyntheticController(page) {
  await page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.openPairing());
  await page.waitForFunction(
    () => {
      const c = window.__LODALITE_DISPLAY_TEST__?.getState?.().connection;
      return Boolean(c && c.code && c.socketOpen);
    },
    null,
    { timeout: 8000 },
  );
  const code = await page.evaluate(
    () => window.__LODALITE_DISPLAY_TEST__.getState().connection.code,
  );
  const ws = new WebSocket(`${WIRE_WS}/ws/controller?code=${encodeURIComponent(code)}`);
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("synthetic controller open timeout")), 5000);
    ws.addEventListener(
      "open",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    ws.addEventListener(
      "error",
      () => {
        clearTimeout(timer);
        reject(new Error("synthetic controller websocket error"));
      },
      { once: true },
    );
  });
  await waitForPillState(page, "connected");
  await page.evaluate(() => {
    const s = window.__LODALITE_DISPLAY_TEST__.getState();
    if (s.pairingOpen) window.__LODALITE_DISPLAY_TEST__.closePairing();
  });
  await page.waitForFunction(
    () => !window.__LODALITE_DISPLAY_TEST__.getState().pairingOpen,
    null,
    { timeout: 3000 },
  );
  return ws;
}

async function pairTrackedDisplay(t, browser, page, gameId) {
  const info = await openPairingOverlay(page);
  const controllerContext = await newControllerContext(browser, t);
  const controller = await controllerContext.newPage();
  const controllerErrors = watchPage(controller, `controller-${gameId}-polish`);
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
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const overlay = document.getElementById("pairingOverlay");
      return Boolean(!s.pairingOpen && overlay && overlay.hidden);
    },
    null,
    { timeout: 6000 },
  );
  await waitDisplayPaired(page);
  return {
    controller,
    controllerErrors,
    cdp: await controllerContext.newCDPSession(controller),
    info,
  };
}

// ---------------------------------------------------------------------------
// Shared HUD: home link on every game page + navigation
// ---------------------------------------------------------------------------

const NAV_CLICK_GAMES = new Set(["game-pending", "rooftop-rush", "minesweeper"]);
const NAV_KEYBOARD_GAME = "lumentera";

test("polish HUD: all ten game pages expose All games link, fullscreen, pill, accessible label, and home navigation", { timeout: 120_000 }, async (t) => {
  for (const gameId of GAME_IDS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      const errors = watchPage(page, `hud-${gameId}`);
      await page.goto(displayUrl(gameId), { waitUntil: "load" });
      await waitForGameReady(page, gameId);

      const hud = await page.evaluate(() => {
        const read = (el) => {
          if (!el) return null;
          const rect = el.getBoundingClientRect();
          const style = getComputedStyle(el);
          const cx = rect.x + rect.width / 2;
          const cy = rect.y + rect.height / 2;
          const top = document.elementFromPoint(cx, cy);
          return {
            tagName: el.tagName,
            id: el.id,
            hrefAttr: el.getAttribute("href"),
            href: el.href,
            text: (el.textContent || "").trim(),
            ariaLabel: el.getAttribute("aria-label") || "",
            title: el.getAttribute("title") || "",
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
            visible:
              rect.width > 0 &&
              rect.height > 0 &&
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              Number(style.opacity) > 0,
            hitSelf: top === el || Boolean(top && el.contains(top)),
          };
        };
        return {
          link: read(document.getElementById("lodalite-home-link")),
          full: read(document.getElementById("lodalite-fullscreen-btn")),
          pill: read(document.getElementById("lodalite-connection-pill")),
          viewport: { width: innerWidth, height: innerHeight },
        };
      });

      assert.ok(hud.link, `${gameId} should render #lodalite-home-link`);
      assert.equal(hud.link.visible, true, `${gameId} home link should be visible`);
      assert.equal(hud.link.tagName, "A", `${gameId} home link should be an anchor`);
      assert.equal(hud.link.hrefAttr, "/", `${gameId} home link href attr should be /`);
      assert.equal(new URL(hud.link.href).pathname, "/", `${gameId} home link resolves to /`);
      assert.match(
        hud.link.ariaLabel,
        /back to all games/i,
        `${gameId} home link should have an accessible label`,
      );
      assert.equal(hud.link.text, "All games", `${gameId} home link text`);
      assert.match(hud.link.title, /all games/i, `${gameId} home link title`);
      assert.ok(hud.link.width >= 44 && hud.link.height >= 24, `${gameId} home link hit target`);
      assert.equal(hud.link.hitSelf, true, `${gameId} home link should be the top hit target`);
      assert.ok(
        hud.link.x >= 0 &&
          hud.link.y >= 0 &&
          hud.link.x + hud.link.width <= hud.viewport.width &&
          hud.link.y + hud.link.height <= hud.viewport.height,
        `${gameId} home link should stay inside the viewport`,
      );

      assert.ok(hud.full, `${gameId} should render #lodalite-fullscreen-btn`);
      assert.equal(hud.full.visible, true, `${gameId} fullscreen button should be visible`);
      assert.equal(hud.full.tagName, "BUTTON", `${gameId} fullscreen should be a button`);
      assert.match(hud.full.ariaLabel, /fullscreen/i, `${gameId} fullscreen accessible label`);
      assert.equal(hud.full.hitSelf, true, `${gameId} fullscreen button should be the top hit target`);

      assert.ok(hud.pill, `${gameId} should render #lodalite-connection-pill`);
      assert.equal(hud.pill.visible, false, `${gameId} connection pill starts hidden until paired`);

      const connect = await page.evaluate(() => {
        const el = document.getElementById("connect-controller");
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
        };
      });
      if (connect && connect.width > 0 && connect.height > 0) {
        assert.equal(
          rectsOverlap(hud.link, connect),
          false,
          `${gameId} home link should not overlap Connect Controller`,
        );
        assert.equal(
          rectsOverlap(hud.full, connect),
          false,
          `${gameId} fullscreen button should not overlap Connect Controller`,
        );
      }
      assertNoErrors(errors);

      if (NAV_CLICK_GAMES.has(gameId)) {
        await Promise.all([
          page.waitForURL((url) => url.pathname === "/"),
          page.locator("#lodalite-home-link").click(),
        ]);
        await page.waitForLoadState("load");
        assert.equal(new URL(page.url()).pathname, "/", `${gameId} home link should navigate to /`);
        assert.equal(
          await page.locator("a.game-card").count(),
          10,
          "home link should land on the ten-game lobby",
        );
        assertNoErrors(errors);
      } else if (gameId === NAV_KEYBOARD_GAME) {
        await page.locator("#lodalite-home-link").focus();
        await Promise.all([
          page.waitForURL((url) => url.pathname === "/"),
          page.keyboard.press("Enter"),
        ]);
        await page.waitForLoadState("load");
        assert.equal(
          new URL(page.url()).pathname,
          "/",
          "keyboard Enter on the home link should navigate to /",
        );
        assertNoErrors(errors);
      }
    } finally {
      await context.close();
    }
  }
});

// ---------------------------------------------------------------------------
// Shared HUD layout over game-specific UI (desktop + mobile)
// ---------------------------------------------------------------------------

test("polish HUD layout: link, fullscreen and connection pill stay inside viewport and clear of game UI at 1280x800 and 390x844", { timeout: 150_000 }, async (t) => {
  for (const viewport of VIEWPORTS) {
    for (const gameId of GAME_IDS) {
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
      });
      let ws = null;
      try {
        const page = await context.newPage();
        const errors = watchPage(page, `layout-${gameId}-${viewport.name}`);
        await page.goto(displayUrl(gameId), { waitUntil: "load" });
        await waitForGameReady(page, gameId);
        ws = await connectSyntheticController(page);

        const measure = async (phase) => {
          const layout = await page.evaluate((selectors) => {
            const box = (el) => {
              if (!el) return null;
              const rect = el.getBoundingClientRect();
              const style = getComputedStyle(el);
              if (
                rect.width <= 0 ||
                rect.height <= 0 ||
                style.display === "none" ||
                style.visibility === "hidden"
              ) {
                return null;
              }
              return {
                x: rect.x,
                y: rect.y,
                width: rect.width,
                height: rect.height,
              };
            };
            const hud = {
              pill: box(document.getElementById("lodalite-connection-pill")),
              home: box(document.getElementById("lodalite-home-link")),
              full: box(document.getElementById("lodalite-fullscreen-btn")),
            };
            const keys = [];
            for (const selector of selectors) {
              let seen = 0;
              for (const el of document.querySelectorAll(selector)) {
                const b = box(el);
                if (!b) continue;
                keys.push({ selector, ...b });
                if (++seen >= 4) break;
              }
            }
            return {
              viewport: { width: innerWidth, height: innerHeight },
              hud,
              keys,
            };
          }, KEY_UI_SELECTORS[gameId]);

          const label = `${gameId} ${viewport.name} (${phase})`;
          for (const name of ["pill", "home", "full"]) {
            const rect = layout.hud[name];
            assert.ok(rect, `${label}: ${name} should have a visible bounding box`);
            assert.ok(
              rect.x >= -0.5 &&
                rect.y >= -0.5 &&
                rect.x + rect.width <= layout.viewport.width + 0.5 &&
                rect.y + rect.height <= layout.viewport.height + 0.5,
              `${label}: ${name} should stay inside the viewport (${JSON.stringify(rect)} vs ${JSON.stringify(layout.viewport)})`,
            );
          }
          const names = ["pill", "home", "full"];
          for (let i = 0; i < names.length; i += 1) {
            for (let j = i + 1; j < names.length; j += 1) {
              assert.equal(
                rectsOverlap(layout.hud[names[i]], layout.hud[names[j]]),
                false,
                `${label}: HUD ${names[i]} should not overlap ${names[j]}`,
              );
            }
          }
          for (const key of layout.keys) {
            for (const name of names) {
              assert.equal(
                rectsOverlap(layout.hud[name], key),
                false,
                `${label}: HUD ${name} ${JSON.stringify(layout.hud[name])} overlaps ${key.selector} ${JSON.stringify({ x: key.x, y: key.y, width: key.width, height: key.height })}`,
              );
            }
          }
        };

        await measure("connected");
        ws.close();
        await waitForPillState(page, "disconnected");
        await measure("disconnected");
        assertNoErrors(errors);
      } finally {
        try {
          ws?.close();
        } catch {
          // Already closed.
        }
        await context.close();
      }
    }
  }
});

// ---------------------------------------------------------------------------
// Offline / external request checks
// ---------------------------------------------------------------------------

test("polish offline: game pages make no external requests on load; Vacuum Town loads local fonts; Minesweeper PLAY stays local", { timeout: 120_000 }, async (t) => {
  for (const gameId of GAME_IDS) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      const errors = watchPage(page, `offline-${gameId}`);
      const requests = [];
      const external = [];
      page.on("request", (request) => {
        const url = request.url();
        if (/^https?:/i.test(url)) requests.push(url);
      });
      await context.route(/^https?:\/\//, (route) => {
        const url = route.request().url();
        if (isLocalUrl(url)) return route.continue();
        external.push(url);
        return route.abort();
      });

      const startedAt = Date.now();
      await page.goto(displayUrl(gameId), { waitUntil: "load" });
      await waitForGameReady(page, gameId);
      await page.evaluate(() => document.fonts?.ready);
      await page.waitForTimeout(250);
      const loadedIn = Date.now() - startedAt;

      assert.deepEqual(
        external,
        [],
        `${gameId} should not request external resources (requests: ${requests.join(", ")})`,
      );
      const nonLocal = requests.filter((url) => !isLocalUrl(url));
      assert.deepEqual(nonLocal, [], `${gameId} should only request local URLs`);
      assert.ok(
        requests.some((url) => url.startsWith(STATIC_BASE)),
        `${gameId} should load assets from the local static server (loaded in ${loadedIn}ms)`,
      );
      assert.equal(
        requests.some((url) => /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(url)),
        false,
        `${gameId} must not request Google Fonts`,
      );

      if (gameId === "vacuum-town") {
        const fontRequests = requests.filter((url) =>
          /\/vacuum-town\/fonts\/[^/]+\.woff2$/i.test(url),
        );
        assert.ok(fontRequests.length > 0, "Vacuum Town should load local .woff2 font files");
        const fontInfo = await page.evaluate(async () => {
          await document.fonts.ready;
          const computed = {
            body: getComputedStyle(document.body).fontFamily,
            brand: document.querySelector(".brand")
              ? getComputedStyle(document.querySelector(".brand")).fontFamily
              : "",
          };
          const loaded = Array.from(document.fonts)
            .filter((face) => face.status === "loaded")
            .map((face) => face.family.replace(/["']/g, ""));
          return { computed, loaded };
        });
        assert.match(fontInfo.computed.body, /DM Sans/i, "body should use DM Sans");
        assert.match(fontInfo.computed.brand, /Space Grotesk/i, "brand should use Space Grotesk");
        assert.ok(
          fontInfo.loaded.some((family) => /DM Sans/i.test(family)),
          `DM Sans should be loaded from @font-face (loaded: ${fontInfo.loaded.join(", ")})`,
        );
        assert.ok(
          fontInfo.loaded.some((family) => /Space Grotesk/i.test(family)),
          `Space Grotesk should be loaded from @font-face (loaded: ${fontInfo.loaded.join(", ")})`,
        );
      }

      if (gameId === "minesweeper") {
        const snapshot = await page.evaluate(() =>
          globalThis.minesweeper.control.snapshot(),
        );
        assert.equal(snapshot.mode, "play");
        assert.equal(snapshot.policyLoaded, false, "default PLAY should not load the RL policy");
        assert.ok(
          requests.some((url) => /\/minesweeper\/src\/policy\.js$/.test(url)),
          "policy.js should be loaded locally as a module",
        );
        assert.equal(
          requests.some((url) => /\/minesweeper\/vendor\/onnxruntime-web\//.test(url)),
          false,
          "default PLAY should not load the ORT runtime",
        );
        assert.equal(
          requests.some((url) => /\/minesweeper\/models\/policy-[^/]+\.onnx/.test(url)),
          false,
          "default PLAY should not load an ONNX model",
        );
      }

      assertNoErrors(errors);
    } finally {
      await context.close();
    }
  }
});

test("polish minesweeper: AI and RACE load vendored ORT/models locally, run without external requests", { timeout: 70_000 }, async (t) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  t.after(() => context.close());
  const page = await context.newPage();
  const errors = watchPage(page, "minesweeper-offline-modes");
  const requests = [];
  const external = [];
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/i.test(url)) requests.push(url);
  });
  await context.route(/^https?:\/\//, (route) => {
    const url = route.request().url();
    if (isLocalUrl(url)) return route.continue();
    external.push(url);
    return route.abort();
  });

  await page.goto(displayUrl("minesweeper"), { waitUntil: "load" });
  await waitForGameReady(page, "minesweeper");
  const initial = await page.evaluate(() => globalThis.minesweeper.control.snapshot());
  assert.equal(initial.mode, "play");
  assert.equal(initial.policyLoaded, false);
  assert.equal(
    requests.some((url) => /\/minesweeper\/vendor\/onnxruntime-web\//.test(url)),
    false,
    "PLAY start should not request the ORT runtime",
  );

  const { controller, controllerErrors, cdp } = await pairTrackedDisplay(
    t,
    browser,
    page,
    "minesweeper",
  );

  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().mode === "ai",
    null,
    { timeout: 2000 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.mode === "ai" && s.policyLoaded === true && s.aiRunning === true;
    },
    null,
    { timeout: 15_000 },
  );
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.moves > 0 || s.status === "lost" || s.status === "won";
    },
    null,
    { timeout: 10_000 },
  );
  assert.equal(
    await page.locator("#backend-badge").getAttribute("class"),
    "badge badge-real",
    "Minesweeper should use the real local ONNX policy, not the stub fallback",
  );

  const aiRequests = requests.slice();
  assert.ok(
    aiRequests.some((url) =>
      /\/minesweeper\/vendor\/onnxruntime-web\/ort\.wasm\.min\.mjs$/.test(url),
    ),
    "AI mode should import the vendored ort.wasm.min.mjs module",
  );
  assert.ok(
    aiRequests.some((url) =>
      /\/minesweeper\/vendor\/onnxruntime-web\/ort-wasm-simd-threaded\.mjs$/.test(url),
    ),
    "AI mode should load the vendored single-thread ORT wasm loader",
  );
  assert.ok(
    aiRequests.some((url) =>
      /\/minesweeper\/vendor\/onnxruntime-web\/ort-wasm-simd-threaded\.wasm$/.test(url),
    ),
    "AI mode should load the vendored ORT wasm binary",
  );
  assert.ok(
    aiRequests.some((url) => /\/minesweeper\/models\/policy-[^/]+\.onnx$/.test(url)),
    "AI mode should load the local ONNX model checkpoint",
  );

  // SELECT cycles AI -> RACE; A starts the race; the local AI policy reveals cells.
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().mode === "race",
    null,
    { timeout: 2000 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      const revealed = document.querySelectorAll("#race-ai .cell.revealed").length;
      return s.mode === "race" && (revealed > 0 || s.raceFinished === true);
    },
    null,
    { timeout: 10_000 },
  );

  assert.deepEqual(external, [], "Minesweeper AI/RACE must not make external requests");
  assert.equal(
    requests.some((url) => !isLocalUrl(url)),
    false,
    "all Minesweeper AI/RACE requests should be local",
  );
  assertNoErrors(errors);
  assertNoErrors(controllerErrors);
});

// ---------------------------------------------------------------------------
// SCALE//SHIFT: X mute, Y ranks, B/Start close, requireStart gates X/Y
// ---------------------------------------------------------------------------

async function scaleState(page) {
  return page.evaluate(() => globalThis.scaleShift.control.getState());
}

test("polish scale-shift: X toggles mute, Y opens/closes ranks with pause/resume, B/Start close ranks, requireStart gates X/Y", { timeout: 60_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "scale-shift");
  const page = display.page;

  const profile = await controllerState(controller);
  assert.ok(profile.visibleButtons.includes("X"), "X should be visible for SCALE//SHIFT");
  assert.ok(profile.visibleButtons.includes("Y"), "Y should be visible for SCALE//SHIFT");
  assert.equal(profile.labels.X, "Mute");
  assert.equal(profile.labels.Y, "Ranks");

  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.scaleShift.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  const startDisplay = await displayState(page);
  assert.equal(startDisplay.game.muted, false);
  assert.equal(startDisplay.game.mute, false);
  assert.equal(startDisplay.game.muteLabel, "SFX: ON");
  assert.equal((await page.locator("#mute-btn").textContent()).trim(), "SFX: ON");

  // X toggles mute on and off, reflected in snapshot + DOM button text.
  await quickTapButton(controller, cdp, "X");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.muted === true && s.game.muteLabel === "SFX: OFF";
    },
    null,
    { timeout: 1500 },
  );
  assert.equal((await page.locator("#mute-btn").textContent()).trim(), "SFX: OFF");
  assert.equal((await scaleState(page)).state, "playing");
  await quickTapButton(controller, cdp, "X");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.muted === false && s.game.muteLabel === "SFX: ON";
    },
    null,
    { timeout: 1500 },
  );
  assert.equal((await page.locator("#mute-btn").textContent()).trim(), "SFX: ON");

  // Y opens ranks and pauses play; Y closes ranks and resumes.
  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      const d = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.state === "paused" &&
        s.ranksOpen === true &&
        s.pauseModalOpen === false &&
        d.game.ranksOpen === true &&
        d.game.ranksPausedFromPlay === true
      );
    },
    null,
    { timeout: 1500 },
  );
  assert.equal(
    await page.locator("#ranks-modal").evaluate((el) => el.classList.contains("hidden")),
    false,
    "ranks modal should be open",
  );
  assert.equal((await displayState(page)).remote.held, 0);

  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      const d = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.state === "playing" &&
        s.ranksOpen === false &&
        d.game.ranksPausedFromPlay === false
      );
    },
    null,
    { timeout: 1500 },
  );
  assert.equal(
    await page.locator("#ranks-modal").evaluate((el) => el.classList.contains("hidden")),
    true,
    "ranks modal should close and hide",
  );

  // B closes ranks too and restores play.
  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "paused" && s.ranksOpen === true;
    },
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "playing" && s.ranksOpen === false;
    },
    null,
    { timeout: 1500 },
  );

  // Start closes ranks and resumes without leaving the pause modal open.
  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "paused" && s.ranksOpen === true;
    },
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      const d = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.state === "playing" &&
        s.ranksOpen === false &&
        s.pauseModalOpen === false &&
        d.remote.requireStart === false
      );
    },
    null,
    { timeout: 1500 },
  );

  // Disconnect + reconnect gates X/Y until Start clears requireStart.
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "paused" && s.pauseModalOpen === true;
    },
    null,
    { timeout: 2000 },
  );
  assert.equal((await displayState(page)).remote.requireStart, true);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "scale-shift",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  const beforeGate = await displayState(page);
  assert.equal(beforeGate.remote.requireStart, true);
  assert.equal(beforeGate.game.muted, false);

  await quickTapButton(reopened.page, reopened.cdp, "X");
  await page.waitForTimeout(250);
  const afterGateX = await displayState(page);
  assert.equal(afterGateX.remote.requireStart, true, "X must not clear requireStart");
  assert.equal(afterGateX.game.muted, false, "X must be ignored while requireStart is set");
  assert.equal(afterGateX.game.muteLabel, "SFX: ON");
  assert.equal((await scaleState(page)).state, "paused");

  await quickTapButton(reopened.page, reopened.cdp, "Y");
  await page.waitForTimeout(250);
  const afterGateY = await displayState(page);
  assert.equal(afterGateY.remote.requireStart, true, "Y must not clear requireStart");
  assert.equal(afterGateY.game.ranksOpen, false, "Y must be ignored while requireStart is set");
  assert.equal(afterGateY.game.ranksPausedFromPlay, false);
  assert.equal(afterGateY.game.state, "paused");
  assert.equal(
    await page.locator("#ranks-modal").evaluate((el) => el.classList.contains("hidden")),
    true,
  );

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      const d = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.state === "playing" &&
        s.ranksOpen === false &&
        d.remote.requireStart === false &&
        d.remote.held === 0
      );
    },
    null,
    { timeout: 2000 },
  );

  // After Start clears the gate, X works again.
  await quickTapButton(reopened.page, reopened.cdp, "X");
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().game.muted === true,
    null,
    { timeout: 1500 },
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

// ---------------------------------------------------------------------------
// Turbo Tails: inline Retire cup confirmation via DOM menu navigation
// ---------------------------------------------------------------------------

async function turboState(page) {
  return page.evaluate(() => globalThis.turboTails.control.getState());
}

async function turboPersisted(page) {
  return page.evaluate(() => {
    try {
      return JSON.parse(localStorage.getItem("turbo-tails-v1") || "null");
    } catch {
      return null;
    }
  });
}

async function focusTurboTarget(page, controller, cdp, textPattern, label) {
  const regexSource = textPattern instanceof RegExp ? textPattern.source : String(textPattern);
  for (let step = 0; step < 28; step += 1) {
    const info = await page.evaluate((source) => {
      const re = new RegExp(source, "i");
      const normalize = (el) => (el?.textContent || "").replace(/\s+/g, " ").trim();
      const visible = (el) => {
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return false;
        const style = getComputedStyle(el);
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.opacity !== "0" &&
          !el.disabled
        );
      };
      const candidates = [...document.querySelectorAll("main button, main a, main select")].filter(
        (el) => visible(el) && re.test(normalize(el)),
      );
      if (!candidates.length) return { found: false };
      const target = candidates[0];
      const tr = target.getBoundingClientRect();
      const active = document.activeElement;
      const activeInMain = Boolean(
        active && active !== document.body && active.closest("main") && visible(active),
      );
      const result = {
        found: true,
        targetText: normalize(target).slice(0, 60),
        activeText: activeInMain ? normalize(active).slice(0, 60) : null,
        activeInMain,
        activeMatches: activeInMain && re.test(normalize(active)),
        dx: 0,
        dy: 0,
      };
      if (activeInMain) {
        const ar = active.getBoundingClientRect();
        result.dx = tr.left + tr.width / 2 - (ar.left + ar.width / 2);
        result.dy = tr.top + tr.height / 2 - (ar.top + ar.height / 2);
      }
      return result;
    }, regexSource);
    if (!info.found) {
      const turbo = await turboState(page);
      throw new Error(`Turbo Tails target "${label}" not found on page ${turbo.page}`);
    }
    if (info.activeMatches) return info;
    let direction;
    if (!info.activeInMain) {
      direction = "RIGHT";
    } else if (Math.abs(info.dx) >= Math.abs(info.dy)) {
      direction = info.dx >= 0 ? "RIGHT" : "LEFT";
    } else {
      direction = info.dy >= 0 ? "DOWN" : "UP";
    }
    const before = await page.evaluate(() => document.activeElement?.textContent || "");
    await quickTapButton(controller, cdp, direction);
    await page.waitForTimeout(80);
    const after = await page.evaluate(() => document.activeElement?.textContent || "");
    if (before === after) {
      // Try the perpendicular direction if the first move did not shift focus.
      const alternate = direction === "RIGHT" || direction === "LEFT" ? "DOWN" : "RIGHT";
      await quickTapButton(controller, cdp, alternate);
      await page.waitForTimeout(80);
    }
  }
  throw new Error(`Unable to move Turbo Tails focus to ${label}`);
}

test("polish turbo-tails: inline Retire cup confirmation via controller preserves/cancels, clears on confirm, never calls native confirm", { timeout: 70_000 }, async (t) => {
  const seededSave = {
    series: { id: 0, round: 1, scores: [10, 8, 0, 0, 0, 0], level: 0 },
    total: 999999,
    points: 321,
    cash: 456,
    bossWins: [0, 1],
    visited: [0],
    chests: [0],
    cups: {},
    sound: false,
  };
  const { display, controller, controllerErrors, cdp } = await pairGame(
    t,
    browser,
    "turbo-tails",
    {
      beforePair: async (page) => {
        await page.evaluate((save) => {
          localStorage.setItem("turbo-tails-v1", JSON.stringify(save));
        }, seededSave);
        await page.reload({ waitUntil: "load" });
        await waitForGameReady(page, "turbo-tails");
      },
    },
  );
  const page = display.page;
  const dialogs = [];
  page.on("dialog", async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  await page.evaluate(() => {
    window.__nativeConfirmCalls = 0;
    window.confirm = () => {
      window.__nativeConfirmCalls += 1;
      return false;
    };
  });

  const home = await turboState(page);
  assert.equal(home.page, "home");
  assert.equal(home.retireConfirmOpen, false);
  assert.equal(home.series?.id, 0);
  assert.equal(home.series?.round, 1);

  // Navigate Home -> Adventure using only the controller D-pad/A.
  await focusTurboTarget(page, controller, cdp, /\bAdventure\b/i, "Adventure");
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().page === "adventure",
    null,
    { timeout: 2000 },
  );
  const adventure = await turboState(page);
  assert.equal(adventure.retireConfirmOpen, false);
  assert.equal(adventure.series?.id, 0);
  assert.equal(await page.locator("[data-retire-confirm]").count(), 0);

  // Focus Retire cup via controller and press A: inline confirmation appears.
  await focusTurboTarget(page, controller, cdp, /^Retire cup$/i, "Retire cup");
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const g = globalThis.turboTails.control.getState();
      return s.game.retireConfirmOpen === true && g.retireConfirmOpen === true;
    },
    null,
    { timeout: 2000 },
  );
  const confirmDom = await page.evaluate(() => {
    const host = document.querySelector("[data-retire-confirm]");
    const active = document.activeElement;
    return {
      visible: Boolean(host && host.getBoundingClientRect().width > 0),
      warning: host?.querySelector(".retire-warning")?.textContent?.trim() || "",
      buttons: [...(host?.querySelectorAll("button") || [])].map((button) => ({
        text: (button.textContent || "").trim(),
        className: button.className,
      })),
      focusedText: (active?.textContent || "").trim(),
      focusedCancel: Boolean(active?.classList?.contains("retire-confirm-cancel")),
    };
  });
  assert.equal(confirmDom.visible, true, "inline retire confirmation should be visible");
  assert.match(confirmDom.warning, /Retire this championship/i);
  assert.deepEqual(
    confirmDom.buttons.map((button) => button.text),
    ["Confirm retire", "Cancel"],
  );
  assert.ok(
    confirmDom.buttons.some((button) => button.className.includes("retire-confirm-yes")),
    "inline prompt should have a confirm button",
  );
  assert.ok(
    confirmDom.buttons.some((button) => button.className.includes("retire-confirm-cancel")),
    "inline prompt should have a cancel button",
  );
  assert.equal(confirmDom.focusedCancel, true, "default focus should be the safe Cancel action");
  assert.equal(confirmDom.focusedText.toLowerCase(), "cancel");
  assert.equal((await turboState(page)).series?.id, 0, "series should survive opening the prompt");
  assert.equal((await turboPersisted(page)).series?.id, 0, "stored series should survive prompt");
  assert.equal(await page.evaluate(() => window.__nativeConfirmCalls), 0);
  assert.deepEqual(dialogs, [], "opening retire prompt must not invoke native confirm()");

  // B cancels without changing series.
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.retireConfirmOpen === false;
    },
    null,
    { timeout: 2000 },
  );
  assert.equal(await page.locator("[data-retire-confirm]").count(), 0);
  const afterCancel = await turboState(page);
  assert.equal(afterCancel.page, "adventure");
  assert.equal(afterCancel.retireConfirmOpen, false);
  assert.equal(afterCancel.series?.id, 0, "B cancel should preserve the active series");
  assert.equal(afterCancel.series?.round, 1);
  assert.equal((await turboPersisted(page)).series?.id, 0);
  assert.equal(await page.evaluate(() => window.__nativeConfirmCalls), 0);
  assert.deepEqual(dialogs, []);

  // Prompt again, move focus to Confirm retire, and confirm: series cleared/persisted.
  await focusTurboTarget(page, controller, cdp, /^Retire cup$/i, "Retire cup");
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().game.retireConfirmOpen === true,
    null,
    { timeout: 2000 },
  );
  await focusTurboTarget(page, controller, cdp, /^Confirm retire$/i, "Confirm retire");
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const g = globalThis.turboTails.control.getState();
      return (
        s.game.retireConfirmOpen === false &&
        g.retireConfirmOpen === false &&
        g.series === null
      );
    },
    null,
    { timeout: 2000 },
  );
  assert.equal(await page.locator("[data-retire-confirm]").count(), 0);
  const afterConfirm = await turboState(page);
  assert.equal(afterConfirm.page, "adventure");
  assert.equal(afterConfirm.series, null, "confirming retire should clear in-memory series");
  const persistedAfterConfirm = await turboPersisted(page);
  assert.equal(persistedAfterConfirm.series, null, "confirming retire should persist cleared series");
  assert.equal(persistedAfterConfirm.total, seededSave.total);
  assert.equal(await page.evaluate(() => window.__nativeConfirmCalls), 0);
  assert.deepEqual(dialogs, [], "confirming retire must not invoke native confirm()");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

// ---------------------------------------------------------------------------
// Minesweeper pause overlay: NEW RANDOM SEED via D-pad/A, Start resume, Y/input
// ---------------------------------------------------------------------------

async function minesState(page) {
  return page.evaluate(() => globalThis.minesweeper.control.snapshot());
}

test("polish minesweeper: pause overlay NEW RANDOM SEED is controller reachable, rebuilds board, Start resumes, Y reset and numeric seed still work", { timeout: 45_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(
    t,
    browser,
    "minesweeper",
  );
  const page = display.page;
  const initial = await minesState(page);
  assert.equal(initial.mode, "play");
  assert.equal(initial.paused, false);

  // Reveal first (safe) cell so board replacement is observable.
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.revealedCount > 0 || s.moves > 0;
    },
    null,
    { timeout: 1500 },
  );

  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.paused === true && s.pauseOverlayOpen === true;
    },
    null,
    { timeout: 1500 },
  );
  const overlayDom = await page.evaluate(() => {
    const overlay = document.getElementById("pause-overlay");
    const ids = ["pause-resume", "pause-reset", "pause-new-seed", "pause-mode"];
    const info = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      const rect = el?.getBoundingClientRect();
      info[id] = {
        exists: Boolean(el),
        visible: Boolean(rect && rect.width > 0 && rect.height > 0),
        text: (el?.textContent || "").trim(),
      };
    }
    return {
      hidden: Boolean(overlay?.hidden),
      info,
      seedInputInOverlay: Boolean(
        overlay && overlay.contains(document.getElementById("seed-input")),
      ),
      seedInputValue: document.getElementById("seed-input")?.value || "",
    };
  });
  assert.equal(overlayDom.hidden, false);
  assert.equal(overlayDom.info["pause-new-seed"].exists, true);
  assert.equal(overlayDom.info["pause-new-seed"].visible, true);
  assert.equal(overlayDom.info["pause-new-seed"].text, "NEW RANDOM SEED");
  assert.equal(overlayDom.info["pause-resume"].visible, true);
  assert.equal(overlayDom.info["pause-reset"].visible, true);
  assert.equal(overlayDom.info["pause-mode"].visible, true);
  assert.equal(
    overlayDom.seedInputInOverlay,
    false,
    "#seed-input should remain outside the controller pause overlay",
  );

  // D-pad navigation from RESUME -> RESET BOARD -> NEW RANDOM SEED, then A.
  for (let step = 0; step < 8; step += 1) {
    const beforeFocus = await minesState(page);
    if (beforeFocus.focusId === "pause-new-seed") break;
    await quickTapButton(controller, cdp, "DOWN");
    await page.waitForFunction(
      (previous) => globalThis.minesweeper.control.snapshot().focusId !== previous,
      beforeFocus.focusId,
      { timeout: 1200 },
    );
  }
  const focused = await minesState(page);
  assert.equal(focused.focusId, "pause-new-seed");
  assert.equal(focused.paused, true);
  assert.equal(
    await page.evaluate(() => document.activeElement?.id),
    "pause-new-seed",
    "pause-new-seed should receive DOM focus for the controller",
  );

  const oldSeed = focused.seed;
  const oldInputValue = overlayDom.seedInputValue;
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    (previous) => globalThis.minesweeper.control.snapshot().seed !== previous,
    oldSeed,
    { timeout: 2000 },
  );
  const seeded = await minesState(page);
  assert.notEqual(seeded.seed, oldSeed, "NEW RANDOM SEED should change the seed");
  assert.equal(seeded.paused, true, "new seed while paused should stay paused");
  assert.equal(seeded.pauseOverlayOpen, true);
  assert.equal(seeded.focusId, "pause-new-seed");
  assert.match(seeded.pauseMessage, new RegExp(`New seed ${seeded.seed}`));
  assert.equal(seeded.moves, 0, "new seed should rebuild a fresh board");
  assert.equal(seeded.revealedCount, 0);
  assert.equal(seeded.flags, 0);
  assert.equal(seeded.status, "ready");
  assert.ok(seeded.board.cells.every((cell) => cell.state === "hidden"));
  assert.equal(seeded.board.cells.every((cell) => !cell.revealed && !cell.flagged), true);
  assert.equal(
    await page.locator("#seed-input").inputValue(),
    String(seeded.seed),
    "laptop seed field should reflect the new seed",
  );
  assert.notEqual(String(seeded.seed), oldInputValue);
  assert.equal(new URL(page.url()).searchParams.get("seed"), String(seeded.seed));
  assert.equal(await page.locator("#pause-overlay").isHidden(), false);

  // Start resumes from the pause overlay.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.paused === false && s.pauseOverlayOpen === false && s.mode === "play";
    },
    null,
    { timeout: 1500 },
  );
  assert.equal(await page.locator("#pause-overlay").isHidden(), true);

  // Y reset behavior is preserved after resuming.
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.revealedCount > 0 || s.moves > 0;
    },
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return (
        s.flags === 0 &&
        s.moves === 0 &&
        s.revealedCount === 0 &&
        s.status === "ready"
      );
    },
    null,
    { timeout: 1500 },
  );
  const afterY = await minesState(page);
  assert.equal(afterY.seed, seeded.seed, "Y reset should preserve the current seed");
  assert.ok(afterY.board.cells.every((cell) => cell.state === "hidden"));

  // The laptop-only numeric seed input still works via keyboard editing.
  const seedInput = page.locator("#seed-input");
  await seedInput.fill("424242");
  await seedInput.press("Tab");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().seed === 424242,
    null,
    { timeout: 1500 },
  );
  assert.equal(await seedInput.inputValue(), "424242");
  assert.equal(new URL(page.url()).searchParams.get("seed"), "424242");
  const custom = await minesState(page);
  assert.equal(custom.seed, 424242);
  assert.equal(custom.moves, 0);
  assert.equal(custom.revealedCount, 0);
  assert.equal(custom.status, "ready");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});
