// End-to-end coverage for the eight games added on feat/eight-games:
// pairwise controller profiles, display input mapping, pause/reconnect gates,
// and pairing-overlay input blocking. Runs against the real local Worker.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { GAMES } from "../../shared/games.js";
import {
  BITS,
  CODE_RE,
  CONTROLLER_BASE,
  STATIC_BASE,
  assertNoErrors,
  centerOf,
  closePairingOverlayOnly,
  controllerLocationFromPairing,
  controllerState,
  controllerUrl,
  displayState,
  findChromium,
  getControllerToken,
  newControllerContext,
  openDisplay,
  openPairingOverlay,
  openPairingOverlayOnly,
  pairGame,
  pressButton,
  quickTapButton,
  releaseAllTouches,
  releaseButton,
  reopenControllerWithToken,
  touchEnd,
  touchStart,
  waitControllerButtons,
  waitControllerGamepad,
  waitDisplayDisconnected,
  waitDisplayPaired,
  waitDisplayReconnected,
  waitForGameReady,
  waitUntil,
  watchPage,
} from "./game-helpers.mjs";

const NEW_GAME_IDS = [
  "rooftop-rush",
  "cupcake-2048",
  "scale-shift",
  "river-rush",
  "lumentera",
  "threat-sweep",
  "minesweeper",
  "turbo-tails",
];
const ALL_BUTTONS = ["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT"];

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

async function assertControllerProfile(controller, gameId) {
  const game = GAMES[gameId];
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
        ariaPressed: el.getAttribute("aria-pressed") || "",
      };
    }
    const hintEl = document.getElementById("controller-hint");
    return {
      state,
      controls,
      hintText: hintEl?.textContent || "",
      hintHidden: Boolean(hintEl?.hidden),
      gamepadDataset: document.getElementById("gamepad-screen")?.dataset.game || "",
      bodyGame: document.body?.dataset.game || "",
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

  for (const name of ALL_BUTTONS) {
    const allowed = expected.buttons.includes(name);
    const control = info.controls[name];
    assert.ok(control, `controller should render a ${name} control`);
    if (allowed) {
      assert.equal(control.visible, true, `${name} should be visible for ${gameId}`);
      assert.equal(control.hiddenAttr, false, `${name} should not be hidden for ${gameId}`);
    } else {
      assert.equal(control.visible, false, `${name} should not be visible for ${gameId}`);
      assert.equal(control.hiddenAttr, true, `${name} should be hidden for ${gameId}`);
    }
    if (allowed && Object.prototype.hasOwnProperty.call(expected.labels, name)) {
      assert.match(
        control.ariaLabel,
        new RegExp(String(expected.labels[name]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
        `${name} aria-label should include the profile label for ${gameId}`,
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

  // Hidden controls must not be pressable through direct PointerEvents.
  const hiddenResult = await controller.evaluate(() => {
    const hidden = window.__CONTROLLER_TEST__.getState().hiddenButtons;
    const out = {};
    for (const name of hidden) {
      const el = document.querySelector(`[data-button="${name}"]`);
      const rect = el.getBoundingClientRect();
      el.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
          pointerId: 901,
          pointerType: "touch",
          button: 0,
        }),
      );
      out[name] = { width: rect.width, height: rect.height, hidden: el.hidden };
    }
    return out;
  });
  for (const [name, details] of Object.entries(hiddenResult)) {
    assert.equal(details.hidden, true, `${name} should be hidden`);
    assert.equal(details.width, 0, `${name} should have no hit target`);
    assert.equal(details.height, 0, `${name} should have no hit target`);
  }
  return info;
}

function assertNoStuckHiddenPress(state) {
  assert.equal(state.buttons, 0, "hidden presses must not set any input bit");
  assert.deepEqual(state.pressed, [], "hidden presses must not register as pressed");
}

for (const gameId of NEW_GAME_IDS) {
  test(`new game pairing/profile: ${gameId} pairs via overlay, shows shared/games.js profile, confirms, dismisses, and shows pill`, { timeout: 35_000 }, async (t) => {
    const game = GAMES[gameId];
    const display = await openDisplay(t, browser, gameId);
    const info = await openPairingOverlay(display.page);

    assert.match(info.code, CODE_RE);
    assert.equal(info.gameId, gameId);
    assert.equal(info.overlayVisible, true);
    assert.equal(info.pairingStatus, "Waiting for phone");
    assert.equal(info.pairingStatusKind, "waiting");
    assert.equal(info.pairingCode, info.code);
    const parsedUrl = new URL(info.controllerUrl);
    assert.equal(`${parsedUrl.origin}${parsedUrl.pathname}`, CONTROLLER_BASE);
    assert.equal(parsedUrl.searchParams.get("code"), info.code);
    assert.equal(parsedUrl.searchParams.get("game"), gameId);
    assert.equal(info.pairingUrl, info.controllerUrl);
    assert.ok(info.qrSvgCount >= 1, "QR SVG should be rendered");
    assert.ok(info.qrPathCount >= 1, "QR should contain a module path");
    assert.equal(info.cancelVisible, true);

    await display.page.locator("#pairingCancel").click();
    await display.page.waitForFunction(
      () => {
        const s = window.__LODALITE_DISPLAY_TEST__.getState();
        return (
          !s.pairingOpen &&
          document.getElementById("pairingOverlay").hidden &&
          s.connection.phase === "idle"
        );
      },
      null,
      { timeout: 3000 },
    );

    const secondInfo = await openPairingOverlay(display.page);
    assert.match(secondInfo.code, CODE_RE);

    const controllerContext = await newControllerContext(browser, t);
    const controller = await controllerContext.newPage();
    const controllerErrors = watchPage(controller, `controller-${gameId}-paired`);
    await controller.goto(controllerLocationFromPairing(secondInfo.controllerUrl), {
      waitUntil: "load",
    });
    await controller.waitForFunction(
      () => window.__CONTROLLER_TEST__?.getState?.().paired === true,
      null,
      { timeout: 6000 },
    );
    const screenOnPair = await controller.evaluate(() => {
      const s = window.__CONTROLLER_TEST__.getState();
      return {
        screen: s.screen,
        game: s.game,
        confirmHidden: document.getElementById("confirm-flash").hidden,
        confirmTitle: document.getElementById("confirm-title").textContent,
      };
    });
    assert.equal(screenOnPair.screen, "connected");
    assert.equal(screenOnPair.game, gameId);
    assert.equal(screenOnPair.confirmHidden, false);
    assert.equal(screenOnPair.confirmTitle, "Connected");

    await Promise.all([
      display.page.waitForFunction(
        () => {
          const s = window.__LODALITE_DISPLAY_TEST__.getState();
          const overlay = document.getElementById("pairingOverlay");
          return Boolean(
            s.connection?.phase === "connected" &&
              s.connection.controllerConnected &&
              document.getElementById("pairingStatus")?.textContent ===
                "Controller connected" &&
              overlay &&
              !overlay.hidden &&
              !document.getElementById("pairingContinue").hidden,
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
          !s.pairingOpen &&
          document.getElementById("pairingOverlay").hidden &&
          s.connection.phase === "connected"
        );
      },
      null,
      { timeout: 6000 },
    );
    await waitDisplayPaired(display.page);

    const ctrl = await controllerState(controller);
    assert.equal(ctrl.game, gameId);
    assert.equal(ctrl.code, secondInfo.code);
    await assertControllerProfile(controller, gameId);
    const afterHidden = await controllerState(controller);
    assertNoStuckHiddenPress(afterHidden);

    assertNoErrors(display.errors);
    assertNoErrors(controllerErrors);
  });
}

// ---------------------------------------------------------------------------
// Pairing overlay blocks gameplay input (all new games, via display test hook)
// ---------------------------------------------------------------------------

async function sendRemoteInput(page, seq, mask) {
  await page.evaluate(
    ({ seq: inputSeq, mask: inputMask }) =>
      window.__LODALITE_DISPLAY_TEST__.remote.input(inputSeq, inputMask),
    { seq, mask },
  );
}

const OVERLAY_BLOCK_SPECS = {
  "rooftop-rush": {
    assert: async (page) => {
      const state = await page.evaluate(() => globalThis.rooftopRush.control.getState());
      assert.equal(state.state, "ready", "Rooftop Rush must not start behind the pairing overlay");
      assert.equal(state.tutorialOpen, false);
    },
  },
  "cupcake-2048": {
    setup: async (page) =>
      page.evaluate(() => globalThis.cupcake.control.getState()),
    assert: async (page, before) => {
      const state = await page.evaluate(() => globalThis.cupcake.control.getState());
      assert.equal(state.style, before.style, "B must not cycle style behind the overlay");
      assert.equal(state.score, before.score, "A must not restart behind the overlay");
      assert.deepEqual(state.board, before.board, "A must not reset the board behind the overlay");
    },
  },
  "scale-shift": {
    assert: async (page) => {
      const s = await page.evaluate(() => globalThis.scaleShift.control.getState());
      assert.equal(s.state, "menu", "SCALE//SHIFT must not start behind the pairing overlay");
      assert.equal(s.held, false);
    },
  },
  "river-rush": {
    assert: async (page) => {
      const s = await page.evaluate(() => globalThis.riverRush.control.getState());
      assert.equal(s.state, "ready", "River Rush must not launch behind the pairing overlay");
      assert.equal(s.boatX, 0);
    },
  },
  lumentera: {
    assert: async (page) => {
      const s = await page.evaluate(() => globalThis.lumentera.control.getState());
      assert.equal(s.started, false, "Lumentera must not start behind the pairing overlay");
    },
  },
  "threat-sweep": {
    assert: async (page) => {
      await page.waitForTimeout(200);
      const s = await page.evaluate(() => globalThis.threatSweep.control.snapshot());
      assert.equal(s.screen, "home", "Threat Sweep must not enter a mission behind the overlay");
      assert.equal(s.pending, false);
      assert.equal(s.activeAttempt, false);
    },
  },
  minesweeper: {
    assert: async (page) => {
      const s = await page.evaluate(() => globalThis.minesweeper.control.snapshot());
      assert.equal(s.mode, "play", "SELECT must not cycle mode behind the overlay");
      assert.equal(s.flags, 0, "B must not flag behind the overlay");
      assert.equal(s.revealedCount, 0, "A must not reveal behind the overlay");
    },
  },
  "turbo-tails": {
    assert: async (page) => {
      const s = await page.evaluate(() => globalThis.turboTails.control.getState());
      assert.equal(s.page, "home", "Turbo Tails must not leave the home menu behind the overlay");
    },
  },
};

for (const gameId of NEW_GAME_IDS) {
  test(`new game pairing overlay blocks gameplay input: ${gameId}`, { timeout: 20_000 }, async (t) => {
    const display = await openDisplay(t, browser, gameId);
    await openPairingOverlayOnly(display.page);
    const before = await OVERLAY_BLOCK_SPECS[gameId].setup?.(display.page);
    await display.page.evaluate(() => window.__LODALITE_DISPLAY_TEST__.remote.connected());
    for (const [index, mask] of [BITS.A, BITS.B, BITS.RIGHT, BITS.SELECT].entries()) {
      await sendRemoteInput(display.page, index + 1, mask);
    }
    await display.page.waitForTimeout(180);
    await OVERLAY_BLOCK_SPECS[gameId].assert(display.page, before);
    const displaySnap = await displayState(display.page);
    assert.equal(displaySnap.remote.held, 0, "display held input must stay neutral behind the overlay");
    assert.equal(displaySnap.remote.latched, 0);
    assert.equal(displaySnap.pairingOpen, true);
    await closePairingOverlayOnly(display.page);
    assertNoErrors(display.errors);
  });
}

// ---------------------------------------------------------------------------
// Gameplay over real controller -> Worker -> display WebSocket
// ---------------------------------------------------------------------------

async function rooftopState(page) {
  return page.evaluate(() => globalThis.rooftopRush.control.getState());
}

test("rooftop-rush gameplay: start, D-pad lane change with jump, A/Up jump, B/Down crouch, Start pause/resume, Select shop", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "rooftop-rush");
  const page = display.page;

  // A walks through the first-run tutorial, then starts the run.
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "tutorial",
    null,
    { timeout: 2000 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  await page.evaluate(() => {
    globalThis.__rooftopRemotePresses = [];
    const api = globalThis.rooftopRush.control;
    const original = api.remotePress;
    api.remotePress = function patchedRemotePress(name) {
      globalThis.__rooftopRemotePresses.push(name);
      return original.call(this, name);
    };
  });

  const initial = await rooftopState(page);
  const lane0 = initial.lane;
  assert.equal(typeof lane0, "number");

  // A causes a latched jump edge; while airborne, a short RIGHT tap changes lane.
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().jumping === true,
    null,
    { timeout: 1500 },
  );
  await page.waitForTimeout(130);
  await quickTapButton(controller, cdp, "RIGHT");
  await waitUntil(
    page,
    (lane) => globalThis.rooftopRush.control.getState().lane !== lane,
    lane0,
    1200,
  );
  const laneAfterRight = (await rooftopState(page)).lane;
  const heldDuringJump = await displayState(page);
  assert.equal(heldDuringJump.remote.held & BITS.RIGHT, 0, "quick tap should release RIGHT");
  assert.ok(laneAfterRight !== lane0, "a short RIGHT tap should still be latched for a game frame");
  const pressesAfterLane = await page.evaluate(() => globalThis.__rooftopRemotePresses.slice());
  assert.ok(pressesAfterLane.includes("up"), "A/Up edge should call remotePress('up')");
  assert.ok(pressesAfterLane.includes("right"), "D-pad RIGHT edge should call remotePress('right')");

  // Up maps to the same jump action through the adapter edge handler.
  await page.evaluate(() => {
    globalThis.__rooftopRemotePresses.length = 0;
  });
  await quickTapButton(controller, cdp, "UP");
  await page.waitForFunction(
    () => globalThis.__rooftopRemotePresses.includes("up"),
    null,
    { timeout: 1200 },
  );

  // START pauses and freezes the snapshot; START resumes.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "paused",
    null,
    { timeout: 1500 },
  );
  const paused = await displayState(page);
  assert.equal(paused.game.state, "paused");
  assert.equal(paused.game.pauseVisible, true);
  assert.equal(paused.remote.held, 0);
  const pausedLane = paused.game.lane;
  await page.waitForTimeout(200);
  assert.equal((await rooftopState(page)).lane, pausedLane, "paused game should stay frozen");
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "playing",
    null,
    { timeout: 1500 },
  );

  // B/Down crouch mapping and short-tap latch.
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().jumping === false,
    null,
    { timeout: 2000 },
  );
  await page.evaluate(() => {
    globalThis.__rooftopRemotePresses.length = 0;
  });
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().crouching === true,
    null,
    { timeout: 1200 },
  );
  const heldAfterCrouch = await displayState(page);
  assert.equal(heldAfterCrouch.remote.held & BITS.B, 0);
  const pressesAfterB = await page.evaluate(() => globalThis.__rooftopRemotePresses.slice());
  assert.ok(pressesAfterB.includes("down"), "B/Down edge should call remotePress('down')");
  await page.evaluate(() => {
    globalThis.__rooftopRemotePresses.length = 0;
  });
  await quickTapButton(controller, cdp, "DOWN");
  await page.waitForFunction(
    () => globalThis.__rooftopRemotePresses.includes("down"),
    null,
    { timeout: 1200 },
  );

  // Select opens and closes the power-up shop overlay.
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "shopping",
    null,
    { timeout: 1500 },
  );
  const shopping = await displayState(page);
  assert.equal(shopping.game.shopVisible, true);
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "playing",
    null,
    { timeout: 1500 },
  );
  const afterShop = await displayState(page);
  assert.equal(afterShop.game.shopVisible, false);
  assert.equal(afterShop.remote.held, 0);

  assert.ok(laneAfterRight !== lane0, "RIGHT should change lanes while jumping");
  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function cupcakeState(page) {
  return page.evaluate(() => globalThis.cupcake.control.getState());
}

async function waitCupcakeBoardChange(page, beforeBoard, timeout = 1500) {
  await page.waitForFunction(
    (previous) => {
      const s = globalThis.cupcake.control.getState();
      return JSON.stringify(s.board) !== previous && !s.busy;
    },
    JSON.stringify(beforeBoard),
    { timeout },
  );
}

test("cupcake-2048 gameplay: D-pad moves board/score, B cycles style, A and Start start new game", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "cupcake-2048");
  const page = display.page;
  const initial = await cupcakeState(page);
  const initialDisplay = await displayState(page);
  assert.equal(initial.board.length, 16);
  assert.equal(initial.score, 0);
  assert.equal(initial.finished, false);
  assert.equal(initialDisplay.game.styleOptions, 6);
  assert.equal(initial.style, "illustrated");

  // D-pad moves: try each direction until a merge changes board and score.
  let moved = false;
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const dirs = ["LEFT", "RIGHT", "DOWN", "UP"];
    const dir = dirs[attempt % dirs.length];
    const before = await cupcakeState(page);
    await quickTapButton(controller, cdp, dir);
    try {
      await waitCupcakeBoardChange(page, before.board, 500);
      moved = true;
    } catch {
      // Direction did not change the board; try another.
    }
    const after = await cupcakeState(page);
    if (after.score > 0) break;
  }
  const afterMoves = await cupcakeState(page);
  assert.equal(moved, true, "at least one D-pad direction must change the board");
  assert.ok(afterMoves.score > 0, "D-pad merges should increase the score");
  assert.ok(afterMoves.board.length === 16);
  assertNoErrors(display.errors);

  // B cycles cupcake style through the real controller profile.
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    (oldStyle) => globalThis.cupcake.control.getState().style !== oldStyle,
    afterMoves.style,
    { timeout: 1500 },
  );
  const afterStyle = await cupcakeState(page);
  assert.notEqual(afterStyle.style, initial.style);
  assert.equal(
    await page.locator("#cupcake-style").inputValue(),
    afterStyle.style,
    "style dropdown should match snapshot",
  );

  // A starts a new game (reset score and two fresh tiles).
  const beforeA = await cupcakeState(page);
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    (previous) => {
      const s = globalThis.cupcake.control.getState();
      return (
        s.score === 0 &&
        s.board.filter(Boolean).length === 2 &&
        JSON.stringify(s.board) !== previous &&
        !s.busy
      );
    },
    JSON.stringify(beforeA.board),
    { timeout: 2000 },
  );
  const afterA = await cupcakeState(page);
  assert.equal(afterA.score, 0);
  assert.equal(afterA.board.filter(Boolean).length, 2);

  // Make another move, then Start starts a new game too.
  const beforeMove = await cupcakeState(page);
  await quickTapButton(controller, cdp, "LEFT");
  try {
    await waitCupcakeBoardChange(page, beforeMove.board, 700);
  } catch {
    await quickTapButton(controller, cdp, "UP");
    await waitCupcakeBoardChange(page, beforeMove.board, 700);
  }
  const beforeStart = await cupcakeState(page);
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    (previous) => {
      const s = globalThis.cupcake.control.getState();
      return (
        s.score === 0 &&
        s.board.filter(Boolean).length === 2 &&
        JSON.stringify(s.board) !== previous &&
        !s.busy
      );
    },
    JSON.stringify(beforeStart.board),
    { timeout: 2000 },
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function scaleState(page) {
  return page.evaluate(() => globalThis.scaleShift.control.getState());
}

test("scale-shift gameplay: Start starts level, holding A shrinks and release expands, Start pause/resume, Select shop/B back", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "scale-shift");
  const page = display.page;
  const initial = await scaleState(page);
  assert.equal(initial.state, "menu");
  assert.equal(initial.overlayOpen, true);

  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.scaleShift.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  const started = await scaleState(page);
  assert.equal(started.overlayOpen, false);
  assert.equal(started.radius, 28);

  // Hold A: remote hold bit reaches the game and shrinks the player.
  await pressButton(controller, cdp, "A");
  await waitControllerButtons(controller, BITS.A);
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.held === true && s.radius < 20;
    },
    null,
    { timeout: 1200 },
  );
  const heldDisplay = await displayState(page);
  assert.equal(heldDisplay.game.remoteHolding, true);
  assert.equal(heldDisplay.remote.held & BITS.A, BITS.A);
  const heldState = await scaleState(page);
  assert.equal(heldState.isHolding, true);

  await releaseButton(controller, cdp);
  await page.waitForFunction(
    (shrunkRadius) => {
      const s = globalThis.scaleShift.control.getState();
      return s.held === false && s.radius > shrunkRadius;
    },
    heldState.radius,
    { timeout: 1200 },
  );

  // Start pauses with the pause modal and Start resumes.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "paused" && s.pauseModalOpen === true;
    },
    null,
    { timeout: 1500 },
  );
  const paused = await displayState(page);
  assert.equal(paused.game.paused, true);
  assert.equal(paused.remote.held, 0);
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "playing" && s.pauseModalOpen === false;
    },
    null,
    { timeout: 1500 },
  );

  // Select opens the shop (pausing without the pause modal); B closes it and
  // restores play because the shop was opened from gameplay.
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "paused" && s.shopOpen === true && s.pauseModalOpen === false;
    },
    null,
    { timeout: 1500 },
  );
  const shopOpen = await displayState(page);
  assert.equal(shopOpen.game.shopOpen, true);
  assert.equal(shopOpen.game.shopPausedFromPlay, true);
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "playing" && s.shopOpen === false;
    },
    null,
    { timeout: 1500 },
  );
  const afterShop = await displayState(page);
  assert.equal(afterShop.remote.held, 0);
  assert.equal(afterShop.remote.remoteHolding, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function riverState(page) {
  return page.evaluate(() => globalThis.riverRush.control.getState());
}

test("river-rush gameplay: start, hold A/Right steers right, hold B/Left steers left, Start pause/resume, Select restart modal", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "river-rush");
  const page = display.page;
  const initial = await riverState(page);
  assert.equal(initial.state, "ready");

  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );

  // Hold A (Steer Right) -> remoteSteer = +1 and boatX increases.
  await pressButton(controller, cdp, "A");
  await waitControllerButtons(controller, BITS.A);
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "playing" && s.remoteSteer === 1;
    },
    null,
    { timeout: 1200 },
  );
  const rightStart = await riverState(page);
  await waitUntil(
    page,
    (x) => globalThis.riverRush.control.getState().boatX > x + 6,
    rightStart.boatX,
    1200,
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().remoteSteer === 0,
    null,
    { timeout: 1200 },
  );

  // Hold B (Steer Left) -> remoteSteer = -1 and boatX decreases.
  const beforeLeft = await riverState(page);
  await pressButton(controller, cdp, "B");
  await waitControllerButtons(controller, BITS.B);
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "playing" && s.remoteSteer === -1;
    },
    null,
    { timeout: 1200 },
  );
  await waitUntil(
    page,
    (x) => globalThis.riverRush.control.getState().boatX < x - 6,
    beforeLeft.boatX,
    1200,
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().remoteSteer === 0,
    null,
    { timeout: 1200 },
  );

  // D-pad RIGHT / LEFT map to the same steer directions.
  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().remoteSteer === 1,
    null,
    { timeout: 1200 },
  );
  await releaseButton(controller, cdp);
  await pressButton(controller, cdp, "LEFT");
  await waitControllerButtons(controller, BITS.LEFT);
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().remoteSteer === -1,
    null,
    { timeout: 1200 },
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().remoteSteer === 0,
    null,
    { timeout: 1200 },
  );

  // Start pauses with the pause overlay and Start resumes.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "paused" && s.pauseVisible === true;
    },
    null,
    { timeout: 1500 },
  );
  const paused = await displayState(page);
  assert.equal(paused.game.paused, true);
  assert.equal(paused.remote.held, 0);
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "playing" && s.pauseVisible === false;
    },
    null,
    { timeout: 1500 },
  );

  // Select opens the restart confirmation; B cancels back to play.
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().restartConfirmOpen === true,
    null,
    { timeout: 1500 },
  );
  const restartOpen = await displayState(page);
  assert.equal(restartOpen.game.restartOpen, true);
  assert.equal(restartOpen.game.state, "paused");
  assert.equal(await page.locator("#restartOverlay").isVisible(), true);
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const game = globalThis.riverRush.control.getState();
      return s.restartConfirmOpen === false && game.state === "playing";
    },
    null,
    { timeout: 1500 },
  );

  // Select again, then A confirms restart with a fresh run.
  const beforeRestart = await riverState(page);
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().restartConfirmOpen === true,
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "playing" && s.distance < 120;
    },
    null,
    { timeout: 1500 },
  );
  const restarted = await riverState(page);
  assert.equal(restarted.state, "playing");
  assert.ok(restarted.distance < beforeRestart.distance || beforeRestart.distance < 120);
  const afterRestart = await displayState(page);
  assert.equal(afterRestart.restartConfirmOpen, false);
  assert.equal(afterRestart.remote.requireStart, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("river-rush over screen: Select returns to the title state as implemented", { timeout: 20_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "river-rush");
  const page = display.page;
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  await pressButton(controller, cdp, "A");
  await waitControllerButtons(controller, BITS.A);
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().state === "over",
    null,
    { timeout: 8000 },
  );
  await releaseButton(controller, cdp);
  const over = await riverState(page);
  assert.equal(over.state, "over");
  assert.equal(over.playing, false);
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "ready" && s.playing === false && s.panelVisible === true;
    },
    null,
    { timeout: 2000 },
  );
  const title = await displayState(page);
  assert.equal(title.game.state, "ready");
  assert.equal(title.remote.requireStart, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function lumenteraState(page) {
  return page.evaluate(() => globalThis.lumentera.control.getState());
}

test("lumentera gameplay: start world, D-pad moves player, A jumps, B fires, Start pauses/resumes", { timeout: 40_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "lumentera");
  const page = display.page;
  const initial = await lumenteraState(page);
  const initialDisplay = await displayState(page);
  assert.equal(initial.booting, false);
  assert.equal(initial.running, true);
  assert.equal(initial.started, false);
  assert.equal(initialDisplay.game.titleVisible, true);

  // Instrument the real game seam so the test can observe edge presses while
  // still driving everything through the display adapter.
  await page.evaluate(() => {
    globalThis.__lumenteraRemoteEdgeCalls = [];
    const api = globalThis.lumentera.control;
    const original = api.setRemoteInput;
    api.setRemoteInput = function patchedRemoteInput(state = {}) {
      if (
        state &&
        (state.pressJump || state.pressDown || state.pressUp || state.pressFire)
      ) {
        globalThis.__lumenteraRemoteEdgeCalls.push({ ...state });
      }
      return original.call(this, state);
    };
  });

  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.lumentera.control.getState();
      return (
        s.started === true &&
        s.paused === false &&
        document.getElementById("title").hidden === true
      );
    },
    null,
    { timeout: 2500 },
  );

  // Hold D-pad RIGHT: remote input moves the player right on the snapshot.
  const startState = await lumenteraState(page);
  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    (x0) => {
      const s = globalThis.lumentera.control.getState();
      return s.started && s.player && s.player.x > x0;
    },
    startState.player.x,
    { timeout: 1500 },
  );
  const movedRight = await lumenteraState(page);
  assert.ok(movedRight.ticks > startState.ticks, "world should be advancing deterministically");
  await releaseButton(controller, cdp);

  // A jumps: snapshot player.y leaves the ground.
  await page.waitForTimeout(80);
  const preJump = await lumenteraState(page);
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    (y0) => {
      const s = globalThis.lumentera.control.getState();
      return s.player && Math.abs(s.player.y - y0) > 1;
    },
    preJump.player.y,
    { timeout: 1500 },
  );

  // B sends a pressFire edge into the game's remote seam.
  await page.evaluate(() => {
    globalThis.__lumenteraRemoteEdgeCalls.length = 0;
  });
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () =>
      globalThis.__lumenteraRemoteEdgeCalls.some(
        (call) => call.pressFire === true,
      ),
    null,
    { timeout: 1500 },
  );

  // Start pauses: snapshot paused, pause overlay visible, ticks frozen.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.paused === true && s.game.pauseOverlayVisible === true;
    },
    null,
    { timeout: 1500 },
  );
  const paused = await lumenteraState(page);
  const pausedDisplay = await displayState(page);
  assert.equal(pausedDisplay.remote.held, 0);
  await page.waitForTimeout(220);
  const frozen = await lumenteraState(page);
  assert.equal(frozen.ticks, paused.ticks, "paused Lumentera should not advance ticks");

  // Start resumes and ticks advance again.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    (ticks) => {
      const s = globalThis.lumentera.control.getState();
      return s.paused === false && s.ticks > ticks;
    },
    paused.ticks,
    { timeout: 1500 },
  );
  const resumedDisplay = await displayState(page);
  assert.equal(resumedDisplay.remote.requireStart, false);
  assert.equal(resumedDisplay.remote.held, 0);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function threatState(page) {
  return page.evaluate(() => globalThis.threatSweep.control.snapshot());
}

test("threat-sweep gameplay: start mission, D-pad cursor, A tool, X/Y/Select/B tools, Start pause/resume, leave and resume mission", { timeout: 45_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "threat-sweep");
  const page = display.page;
  const home = await threatState(page);
  assert.equal(home.screen, "home");
  assert.equal(home.missionsUnlocked, 1);

  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return s.screen === "mission" && s.attempt && !s.pending;
    },
    null,
    { timeout: 3000 },
  );
  const started = await threatState(page);
  assert.equal(started.mode, "scan");
  assert.equal(started.cursor.row, 0);
  assert.equal(started.cursor.column, 0);
  assert.equal(started.paused, false);

  // D-pad moves the mission cursor over the local worker-backed grid.
  await quickTapButton(controller, cdp, "RIGHT");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().cursor.column === 1,
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "DOWN");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().cursor.row === 1,
    null,
    { timeout: 1500 },
  );
  const cursor = (await threatState(page)).cursor;
  assert.deepEqual(cursor, { row: 1, column: 1 });

  // A uses the current SCAN tool on the cursor cell.
  const beforeAct = await threatState(page);
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    (previousScans) => {
      const s = globalThis.threatSweep.control.snapshot();
      return !s.pending && s.attempt && s.attempt.scanCount > previousScans;
    },
    beforeAct.attempt.scanCount,
    { timeout: 2500 },
  );
  const afterAct = await threatState(page);
  const actedCell = afterAct.board.cells[1][1];
  assert.equal(actedCell.state, "scanned");
  assert.equal(afterAct.attempt.scanCount, beforeAct.attempt.scanCount + 1);

  // X / Y / SELECT select tools; B cycles through tools.
  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().mode === "clear",
    null,
    { timeout: 1200 },
  );
  await quickTapButton(controller, cdp, "X");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().mode === "scan",
    null,
    { timeout: 1200 },
  );
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().mode === "mark",
    null,
    { timeout: 1200 },
  );
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().mode === "scan",
    null,
    { timeout: 1200 },
  );

  // Start pauses mission and Start resumes.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return s.paused === true && s.pauseOverlayOpen === true;
    },
    null,
    { timeout: 1500 },
  );
  const paused = await displayState(page);
  assert.equal(paused.game.paused, true);
  assert.equal(paused.remote.requireStart, false);
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return s.paused === false && s.pauseOverlayOpen === false;
    },
    null,
    { timeout: 1500 },
  );

  // Pause -> B leaves the mission; the home screen can resume the active attempt with A.
  const attemptId = started.attempt.id;
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().paused === true,
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return s.screen === "home" && !s.pending && s.activeAttempt === true;
    },
    null,
    { timeout: 3000 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    (id) => {
      const s = globalThis.threatSweep.control.snapshot();
      return (
        s.screen === "mission" &&
        !s.pending &&
        s.attempt &&
        s.attempt.id === id
      );
    },
    attemptId,
    { timeout: 3000 },
  );
  const resumed = await threatState(page);
  assert.equal(resumed.paused, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function minesState(page) {
  return page.evaluate(() => globalThis.minesweeper.control.snapshot());
}

test("minesweeper gameplay: default PLAY, D-pad cursor, A reveal, B flag, X flag mode, Y reset, SELECT mode, Start pause/resume", { timeout: 40_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "minesweeper");
  const page = display.page;
  const initial = await minesState(page);
  assert.equal(initial.mode, "play");
  assert.equal(initial.board.rows, 8);
  assert.equal(initial.board.columns, 8);
  assert.equal(initial.cursorIndex, 0);
  assert.equal(initial.flags, 0);
  assert.equal(initial.revealedCount, 0);
  assert.equal(initial.status, "ready");
  assert.equal(initial.policyLoaded, false, "default PLAY should be local and not load the RL policy");

  // D-pad moves the cursor (with grid wrap-around semantics in play mode).
  await quickTapButton(controller, cdp, "RIGHT");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().cursorIndex === 1,
    null,
    { timeout: 1200 },
  );
  await quickTapButton(controller, cdp, "DOWN");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().cursorIndex === 9,
    null,
    { timeout: 1200 },
  );
  const moved = await minesState(page);
  assert.equal(moved.cursorRow, 1);
  assert.equal(moved.cursorColumn, 1);

  // B flags the cursor cell.
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().flags === 1,
    null,
    { timeout: 1200 },
  );
  const flagged = await minesState(page);
  assert.equal(flagged.board.cells[9].state, "flagged");

  // X toggles persistent flag mode.
  assert.equal(flagged.flagMode, false);
  await quickTapButton(controller, cdp, "X");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().flagMode === true,
    null,
    { timeout: 1200 },
  );
  assert.equal(await page.locator("#flag-state").textContent(), "ON");
  await quickTapButton(controller, cdp, "X");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().flagMode === false,
    null,
    { timeout: 1200 },
  );
  assert.equal(await page.locator("#flag-state").textContent(), "OFF");

  // A reveals with first-click safety on a fresh hidden cell.
  await quickTapButton(controller, cdp, "RIGHT");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().cursorIndex === 10,
    null,
    { timeout: 1200 },
  );
  const beforeReveal = await minesState(page);
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    (before) => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.revealedCount > before.revealedCount || s.moves > before.moves;
    },
    beforeReveal,
    { timeout: 1500 },
  );
  const revealed = await minesState(page);
  assert.ok(revealed.revealedCount > 0, "A should reveal at least the clicked safe cell");
  assert.equal(revealed.status, "playing", "first-click safety should keep the game live");
  assert.equal(revealed.board.cells[10].revealed, true);

  // Y starts a fresh board (clears flags/reveals/moves).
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
  const reset = await minesState(page);
  assert.ok(reset.board.cells.every((cell) => cell.state === "hidden"));

  // Start pauses with the pause overlay and Start resumes.
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.paused === true && s.pauseOverlayOpen === true;
    },
    null,
    { timeout: 1500 },
  );
  const paused = await displayState(page);
  assert.equal(paused.game.pauseMessage, "Game paused.");
  assert.equal(paused.remote.requireStart, false);
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.paused === false && s.pauseOverlayOpen === false;
    },
    null,
    { timeout: 1500 },
  );

  // SELECT cycles modes (PLAY -> AI).
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().mode === "ai",
    null,
    { timeout: 1500 },
  );
  const afterMode = await minesState(page);
  assert.equal(afterMode.activeTab, "ai");
  assert.equal(await page.locator("#tab-ai").getAttribute("aria-selected"), "true");
  assert.equal(await page.locator("#tab-play").getAttribute("aria-selected"), "false");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

async function turboState(page) {
  return page.evaluate(() => globalThis.turboTails.control.getState());
}

test("turbo-tails gameplay: menu D-pad/A/B navigation, race control bits, special/item, Start pause/resume, Select restart modal", { timeout: 50_000 }, async (t) => {
  const { display, controller, controllerErrors, cdp } = await pairGame(t, browser, "turbo-tails");
  const page = display.page;
  const home = await turboState(page);
  assert.equal(home.page, "home");
  assert.equal(home.raceActive, false);

  // D-pad moves menu focus (Trophies), then Up returns to Race now.
  await quickTapButton(controller, cdp, "RIGHT");
  await page.waitForFunction(
    () => /Trophies/i.test(window.__LODALITE_DISPLAY_TEST__.getState().game.focused?.text || ""),
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "UP");
  await page.waitForFunction(
    () => /RACE NOW/i.test(window.__LODALITE_DISPLAY_TEST__.getState().game.focused?.text || ""),
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().page === "setup",
    null,
    { timeout: 1500 },
  );

  // B backs out to home; then A/A enters a race from the default yellow actions.
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().page === "home",
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().page === "setup",
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.raceActive === true && s.race && !s.paused;
    },
    null,
    { timeout: 2000 },
  );

  // Held bits map through the display adapter into the game snapshot.
  await pressButton(controller, cdp, "UP");
  await waitControllerButtons(controller, BITS.UP);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.w === true,
    null,
    { timeout: 1200 },
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.w === false,
    null,
    { timeout: 1200 },
  );

  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.d === true,
    null,
    { timeout: 1200 },
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.d === false,
    null,
    { timeout: 1200 },
  );

  await pressButton(controller, cdp, "A");
  await waitControllerButtons(controller, BITS.A);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys[" "] === true,
    null,
    { timeout: 1200 },
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys[" "] === false,
    null,
    { timeout: 1200 },
  );

  await pressButton(controller, cdp, "X");
  await waitControllerButtons(controller, BITS.X);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.shift === true,
    null,
    { timeout: 1200 },
  );
  await releaseButton(controller, cdp);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.shift === false,
    null,
    { timeout: 1200 },
  );

  // Start pauses/resumes the race (even during the countdown).
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.paused === true;
    },
    null,
    { timeout: 1500 },
  );
  const paused = await displayState(page);
  assert.equal(paused.game.paused, true);
  assert.equal(paused.remote.held, 0);
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.paused === false;
    },
    null,
    { timeout: 1500 },
  );

  // SELECT opens the restart confirmation and B cancels it.
  await quickTapButton(controller, cdp, "SELECT");
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().restartConfirmOpen === true,
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      const game = globalThis.turboTails.control.getState();
      return s.restartConfirmOpen === false && game.page === "race" && game.paused === false;
    },
    null,
    { timeout: 1500 },
  );

  // Wait for the countdown to end, trigger Y special, then gas into a ? box
  // and consume the item with B.
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.race && s.race.time >= 0 && !s.paused;
    },
    null,
    { timeout: 5000 },
  );
  await quickTapButton(controller, cdp, "Y");
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.race && s.race.special > 0;
    },
    null,
    { timeout: 1500 },
  );

  await pressButton(controller, cdp, "UP");
  await waitControllerButtons(controller, BITS.UP);
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return Boolean(s.race && s.race.item);
    },
    null,
    { timeout: 4000 },
  );
  const itemAcquired = (await turboState(page)).race.item;
  await releaseButton(controller, cdp);
  await quickTapButton(controller, cdp, "B");
  await page.waitForFunction(
    (itemName) => {
      const s = globalThis.turboTails.control.getState();
      return Boolean(s.race && s.race.item === null) || (s.race && s.race.item !== itemName);
    },
    itemAcquired,
    { timeout: 1500 },
  );

  const afterRace = await displayState(page);
  assert.equal(afterRace.game.page, "race");
  assert.equal(afterRace.remote.held, 0);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

// ---------------------------------------------------------------------------
// Disconnect/reconnect gates for all eight new games
// ---------------------------------------------------------------------------

test("rooftop-rush reconnect: closing controller while holding a direction pauses, clears input, requires Start, A ignored, neutral resume", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "rooftop-rush");
  const page = display.page;
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "tutorial",
    null,
    { timeout: 2000 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.rooftopRush.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    (bit) => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & bit) === bit,
    BITS.RIGHT,
    { timeout: 1500 },
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.rooftopRush.control.getState();
      return s.state === "paused" && s.paused === true;
    },
    null,
    { timeout: 2000 },
  );
  const disconnected = await displayState(page);
  assert.equal(disconnected.game.state, "paused");
  assert.equal(disconnected.game.pauseVisible, true);
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(disconnected.remote.held, 0);
  assert.equal(disconnected.remote.latched, 0);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "rooftop-rush",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  assert.equal((await controllerState(reopened.page)).game, "rooftop-rush");
  const pausedLane = (await rooftopState(page)).lane;
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  const afterA = await rooftopState(page);
  assert.equal(afterA.state, "paused", "A must not resume while requireStart");
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.game.state === "playing" &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 2000 },
  );
  await page.waitForTimeout(220);
  const resumed = await rooftopState(page);
  assert.equal(resumed.state, "playing");
  assert.equal(resumed.lane, pausedLane, "neutral resume must not keep a direction stuck");

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("cupcake-2048 reconnect: A ignored, first Start only clears the gate without restarting, later Start starts a new game", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "cupcake-2048");
  const page = display.page;
  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    (bit) => (window.__LODALITE_DISPLAY_TEST__.getState().remote.held & bit) === bit,
    BITS.RIGHT,
    { timeout: 1500 },
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  const disconnected = await displayState(page);
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(disconnected.remote.held, 0);
  assert.equal(disconnected.game.pairingOpen, false);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "cupcake-2048",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  assert.equal((await controllerState(reopened.page)).game, "cupcake-2048");

  const beforeA = await cupcakeState(page);
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(220);
  const afterA = await cupcakeState(page);
  assert.deepEqual(afterA.board, beforeA.board, "A must not restart while requireStart");
  assert.equal(afterA.style, beforeA.style);
  assert.equal((await displayState(page)).remote.requireStart, true);

  // First Start after reconnect clears only the gate (does not restart).
  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => window.__LODALITE_DISPLAY_TEST__.getState().remote.requireStart === false,
    null,
    { timeout: 1500 },
  );
  const afterFirstStart = await cupcakeState(page);
  assert.deepEqual(afterFirstStart.board, beforeA.board, "first Start after reconnect must not restart");
  assert.equal(afterFirstStart.style, beforeA.style);
  assert.equal((await displayState(page)).remote.held, 0);

  // A later Start begins a fresh board.
  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    (previous) => {
      const s = globalThis.cupcake.control.getState();
      return (
        !s.busy &&
        s.score === 0 &&
        s.board.filter(Boolean).length === 2 &&
        JSON.stringify(s.board) !== previous
      );
    },
    JSON.stringify(afterFirstStart.board),
    { timeout: 2000 },
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("scale-shift reconnect: held shrink clears and pauses, reconnect requires Start, A ignored, neutral resume", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "scale-shift");
  const page = display.page;
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => globalThis.scaleShift.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  await pressButton(controller, cdp, "A");
  await waitControllerButtons(controller, BITS.A);
  await page.waitForFunction(
    () => {
      const s = globalThis.scaleShift.control.getState();
      return s.state === "playing" && s.isHolding === true && s.radius < 22;
    },
    null,
    { timeout: 1200 },
  );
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
  const disconnected = await displayState(page);
  assert.equal(disconnected.game.remoteHolding, false);
  assert.equal(disconnected.game.held, false);
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(disconnected.remote.held, 0);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "scale-shift",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  assert.equal((await scaleState(page)).state, "paused");
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  const afterA = await scaleState(page);
  assert.equal(afterA.state, "paused", "A must not resume while requireStart");
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.game.state === "playing" &&
        s.game.remoteHolding === false &&
        s.game.held === false &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 2000 },
  );
  const resumed = await displayState(page);
  assert.equal(resumed.game.isHolding, false);
  assert.equal((await controllerState(reopened.page)).resumed, true);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("river-rush reconnect: held steer clears/pauses, reconnect requires Start, A ignored, neutral resume", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "river-rush");
  const page = display.page;
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.riverRush.control.getState().state === "playing",
    null,
    { timeout: 2000 },
  );
  await pressButton(controller, cdp, "A");
  await waitControllerButtons(controller, BITS.A);
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "playing" && s.remoteSteer === 1;
    },
    null,
    { timeout: 1200 },
  );
  const rightStart = await riverState(page);
  await waitUntil(
    page,
    (x) => globalThis.riverRush.control.getState().boatX > x + 4,
    rightStart.boatX,
    1200,
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.riverRush.control.getState();
      return s.state === "paused" && s.pauseVisible === true;
    },
    null,
    { timeout: 2000 },
  );
  const disconnected = await displayState(page);
  assert.equal(disconnected.game.state, "paused");
  assert.equal(disconnected.game.pauseVisible, true);
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(disconnected.remote.held, 0);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "river-rush",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  assert.equal((await riverState(page)).state, "paused");
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  const afterA = await riverState(page);
  assert.equal(afterA.state, "paused", "A must not resume while requireStart");
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.game.state === "playing" &&
        s.game.remoteSteer === 0 &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 2000 },
  );
  await page.waitForTimeout(120);
  const settled = await riverState(page);
  await page.waitForTimeout(360);
  const later = await riverState(page);
  assert.equal(later.state, "playing");
  assert.equal(later.remoteSteer, 0, "neutral resume must keep steering centered");
  assert.ok(
    Math.abs(later.boatX - settled.boatX) < 25,
    "boat should settle rather than keep steering after resume",
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("lumentera reconnect: paused/frozen on disconnect, reconnect requires Start, A ignored, neutral resume", { timeout: 40_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "lumentera");
  const page = display.page;
  await quickTapButton(controller, cdp, "START");
  await page.waitForFunction(
    () => {
      const s = globalThis.lumentera.control.getState();
      return s.started === true && s.paused === false;
    },
    null,
    { timeout: 2500 },
  );
  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  const startState = await lumenteraState(page);
  await page.waitForFunction(
    (x0) => {
      const s = globalThis.lumentera.control.getState();
      return s.player && s.player.x > x0;
    },
    startState.player.x,
    { timeout: 1500 },
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.paused === true && s.game.pauseOverlayVisible === true;
    },
    null,
    { timeout: 2000 },
  );
  const disconnected = await displayState(page);
  const frozenTicks = (await lumenteraState(page)).ticks;
  await page.waitForTimeout(220);
  assert.equal((await lumenteraState(page)).ticks, frozenTicks, "disconnect pause freezes ticks");
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(disconnected.remote.held, 0);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "lumentera",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  assert.equal((await lumenteraState(page)).paused, true);
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  assert.equal((await lumenteraState(page)).paused, true, "A must not resume while requireStart");
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.paused === false && s.remote.requireStart === false && s.remote.held === 0;
    },
    null,
    { timeout: 2000 },
  );
  const resumedTicks = (await lumenteraState(page)).ticks;
  await page.waitForFunction(
    (ticks) => {
      const s = globalThis.lumentera.control.getState();
      return s.paused === false && s.ticks > ticks;
    },
    resumedTicks,
    { timeout: 3000 },
  );
  const advancing = await lumenteraState(page);
  assert.ok(advancing.ticks > resumedTicks, "resumed world should advance ticks");
  const settled = await lumenteraState(page);
  await page.waitForTimeout(260);
  const later = await lumenteraState(page);
  assert.equal(later.paused, false);
  assert.ok(
    Math.abs(later.player.x - settled.player.x) < 25,
    "player should not keep holding right after neutral resume",
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("threat-sweep reconnect: disconnect pauses mission, reconnect requires Start, A ignored, mission resumes and accepts taps", { timeout: 40_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "threat-sweep");
  const page = display.page;
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return s.screen === "mission" && s.attempt && !s.pending;
    },
    null,
    { timeout: 3000 },
  );
  await quickTapButton(controller, cdp, "RIGHT");
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().cursor.column === 1,
    null,
    { timeout: 1500 },
  );
  await pressButton(controller, cdp, "DOWN");
  await waitControllerButtons(controller, BITS.DOWN);
  await page.waitForFunction(
    () => globalThis.threatSweep.control.snapshot().cursor.row === 1,
    null,
    { timeout: 1500 },
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return (
        s.paused === true &&
        s.pauseOverlayOpen === true &&
        /Controller disconnected/i.test(s.pauseMessage || "")
      );
    },
    null,
    { timeout: 2000 },
  );
  const pausedCursor = (await threatState(page)).cursor;

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "threat-sweep",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.threatSweep.control.snapshot();
      return s.paused === true && /Controller reconnected/i.test(s.pauseMessage || "");
    },
    null,
    { timeout: 2000 },
  );
  const beforeA = await threatState(page);
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  const afterA = await threatState(page);
  assert.equal(afterA.paused, true, "A must not resume while requireStart");
  assert.equal(afterA.mode, beforeA.mode, "A must not act on the mission while gated");
  assert.equal(afterA.attempt.scanCount, beforeA.attempt.scanCount);
  assert.deepEqual(afterA.cursor, pausedCursor);
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState().game;
      return s.paused === false && s.pauseOverlayOpen === false;
    },
    null,
    { timeout: 2000 },
  );
  const resumedDisplay = await displayState(page);
  assert.equal(resumedDisplay.remote.requireStart, false);
  assert.equal(resumedDisplay.remote.held, 0);

  await quickTapButton(reopened.page, reopened.cdp, "RIGHT");
  await page.waitForFunction(
    ({ row, column }) => {
      const c = globalThis.threatSweep.control.snapshot().cursor;
      return c.row === row && c.column === column + 1;
    },
    pausedCursor,
    { timeout: 1500 },
  );

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("minesweeper reconnect: disconnect pauses and gates, A ignored, Start resumes, short tap still works", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "minesweeper");
  const page = display.page;
  await pressButton(controller, cdp, "RIGHT");
  await waitControllerButtons(controller, BITS.RIGHT);
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().cursorIndex === 1,
    null,
    { timeout: 1500 },
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return (
        s.paused === true &&
        s.pauseOverlayOpen === true &&
        s.pauseReason === "controller" &&
        /Controller disconnected/i.test(s.pauseMessage || "")
      );
    },
    null,
    { timeout: 2000 },
  );

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "minesweeper",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.minesweeper.control.snapshot();
      return s.paused === true && /Controller reconnected/i.test(s.pauseMessage || "");
    },
    null,
    { timeout: 2000 },
  );
  const beforeA = await minesState(page);
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  const afterA = await minesState(page);
  assert.equal(afterA.paused, true, "A must not resume while requireStart");
  assert.equal(afterA.revealedCount, beforeA.revealedCount);
  assert.equal(afterA.flags, beforeA.flags);
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return s.game.paused === false && s.remote.requireStart === false && s.remote.held === 0;
    },
    null,
    { timeout: 2000 },
  );

  await quickTapButton(reopened.page, reopened.cdp, "RIGHT");
  await page.waitForFunction(
    () => globalThis.minesweeper.control.snapshot().cursorIndex === 2,
    null,
    { timeout: 1500 },
  );
  const resumedDisplay = await displayState(page);
  assert.equal(resumedDisplay.remote.requireStart, false);
  assert.equal(resumedDisplay.remote.held, 0);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("turbo-tails reconnect: held gas clears and race pauses, reconnect requires Start, A ignored, neutral resume", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp, code } =
    await pairGame(t, browser, "turbo-tails");
  const page = display.page;
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().page === "setup",
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.raceActive === true && !s.paused;
    },
    null,
    { timeout: 2000 },
  );
  await pressButton(controller, cdp, "UP");
  await waitControllerButtons(controller, BITS.UP);
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().remoteKeys.w === true,
    null,
    { timeout: 1200 },
  );
  const tokenInfo = await getControllerToken(controller);
  await controller.close();
  await waitDisplayDisconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.paused === true;
    },
    null,
    { timeout: 2000 },
  );
  const disconnected = await displayState(page);
  assert.equal(disconnected.game.page, "race");
  assert.equal(disconnected.game.paused, true);
  assert.equal(disconnected.remote.requireStart, true);
  assert.equal(disconnected.remote.held, 0);
  const rawDisconnected = await turboState(page);
  assert.equal(rawDisconnected.remoteKeys.w, false, "held gas must be cleared on disconnect");
  assert.equal(rawDisconnected.remoteKeys[" "], false);

  const reopened = await reopenControllerWithToken(browser, t, controllerContext, {
    code,
    gameId: "turbo-tails",
    tokenInfo,
  });
  await waitDisplayReconnected(page);
  const rawReconnected = await turboState(page);
  assert.equal(rawReconnected.page, "race");
  assert.equal(rawReconnected.paused, true);
  await quickTapButton(reopened.page, reopened.cdp, "A");
  await page.waitForTimeout(250);
  const afterA = await turboState(page);
  assert.equal(afterA.paused, true, "A must not resume while requireStart");
  assert.equal((await displayState(page)).remote.requireStart, true);

  await quickTapButton(reopened.page, reopened.cdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.game.page === "race" &&
        s.game.paused === false &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 2000 },
  );
  const resumed = await turboState(page);
  assert.equal(resumed.page, "race");
  assert.equal(resumed.paused, false);
  assert.equal(resumed.remoteKeys.w, false, "gas must not remain stuck after resume");
  assert.equal(resumed.remoteKeys.a, false);
  assert.equal(resumed.remoteKeys.d, false);
  assert.equal(resumed.remoteKeys.shift, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
  assertNoErrors(reopened.errors);
});

test("controller reload during held input: saved token auto-reconnects, re-applies profile, clears held gas, and requires Start", { timeout: 35_000 }, async (t) => {
  const { display, controller, controllerContext, controllerErrors, cdp } =
    await pairGame(t, browser, "turbo-tails");
  const page = display.page;
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => globalThis.turboTails.control.getState().page === "setup",
    null,
    { timeout: 1500 },
  );
  await quickTapButton(controller, cdp, "A");
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.raceActive === true && !s.paused;
    },
    null,
    { timeout: 2000 },
  );
  await pressButton(controller, cdp, "UP");
  await waitControllerButtons(controller, BITS.UP);
  await page.waitForFunction(
    () => {
      const d = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        (d.remote.held & 1) === 1 &&
        globalThis.turboTails.control.getState().remoteKeys.w === true
      );
    },
    null,
    { timeout: 1500 },
  );
  const tokenInfo = await getControllerToken(controller);
  assert.match(tokenInfo.token || "", /^[0-9a-f]{64}$/, "controller should store a reconnect token");

  await controller.reload({ waitUntil: "load" });
  await controller.waitForFunction(
    () => {
      const s = window.__CONTROLLER_TEST__?.getState?.();
      return Boolean(s && s.connected && s.paired && s.resumed === true);
    },
    null,
    { timeout: 7000 },
  );
  await waitControllerGamepad(controller);
  await controller.waitForFunction(
    () => window.__CONTROLLER_TEST__.getState().reconnectNotice === true,
    null,
    { timeout: 2500 },
  );
  assert.equal(
    await controller.locator("#code-screen").isHidden(),
    true,
    "reload should reconnect with the saved token without asking for a code",
  );
  await assertControllerProfile(controller, "turbo-tails");
  await waitDisplayReconnected(page);
  await page.waitForFunction(
    () => {
      const s = globalThis.turboTails.control.getState();
      return s.page === "race" && s.paused === true;
    },
    null,
    { timeout: 2000 },
  );
  const rawAfterReload = await turboState(page);
  assert.equal(rawAfterReload.remoteKeys.w, false, "reload must clear held gas");
  assert.equal(rawAfterReload.remoteKeys[" "], false);

  const reloadCdp = await controllerContext.newCDPSession(controller);
  await quickTapButton(controller, reloadCdp, "A");
  await page.waitForTimeout(250);
  assert.equal((await turboState(page)).paused, true, "A must not resume after reload reconnect");

  await quickTapButton(controller, reloadCdp, "START");
  await page.waitForFunction(
    () => {
      const s = window.__LODALITE_DISPLAY_TEST__.getState();
      return (
        s.game.page === "race" &&
        s.game.paused === false &&
        s.remote.requireStart === false &&
        s.remote.held === 0
      );
    },
    null,
    { timeout: 2000 },
  );
  assert.equal((await turboState(page)).remoteKeys.w, false);

  assertNoErrors(display.errors);
  assertNoErrors(controllerErrors);
});

test("static server: serves all game asset types with correct MIME, lengths, and new-route support", { timeout: 15_000 }, async () => {
  const cases = [
    ["/index.html", "text/html"],
    ["/arcade/", "text/html"],
    ["/arcade/index.html", "text/html"],
    ["/arcade/console.js", "text/javascript"],
    ["/arcade/style.css", "text/css"],
    ["/arcade/engine/draw.js", "text/javascript"],
    ["/arcade/games/ldl-001.js", "text/javascript"],
    ["/shared/arcade-games.js", "text/javascript"],
    ["/rooftop-rush/", "text/html"],
    ["/turbo-tails/index.html", "text/html"],
    ["/shared/games.js", "text/javascript"],
    ["/rooftop-rush/display/integration.js", "text/javascript"],
    ["/tests/scripts/run-tests.mjs", "text/javascript"],
    ["/tests/fixtures/sample.mjs", "text/javascript"],
    ["/home.css", "text/css"],
    ["/lumentera/atlas/index.json", "application/json"],
    ["/minesweeper/models/manifest.json", "application/json"],
    ["/tests/fixtures/sample.svg", "image/svg+xml"],
    ["/lumentera/atlas/earth.png", "image/png"],
    ["/turbo-tails/hero.jpg", "image/jpeg"],
    ["/tests/fixtures/sample.jpeg", "image/jpeg"],
    ["/favicon.ico", "image/x-icon"],
    ["/minesweeper/favicon.ico", "image/x-icon"],
    ["/turbo-tails/body.woff2", "font/woff2"],
    ["/tests/fixtures/sample.woff", "font/woff"],
    ["/lumentera/guest.wasm", "application/wasm"],
  ];
  for (const [pathname, expectedType] of cases) {
    const response = await fetch(`${STATIC_BASE}${pathname}`, { method: "GET" });
    assert.equal(response.status, 200, `${pathname} should return 200`);
    const contentType = response.headers.get("content-type") || "";
    assert.ok(
      contentType.toLowerCase().startsWith(expectedType),
      `${pathname} content-type ${contentType} should start with ${expectedType}`,
    );
    const body = await response.arrayBuffer();
    assert.ok(body.byteLength > 0, `${pathname} should have a non-empty body`);
    assert.equal(
      Number(response.headers.get("content-length")),
      body.byteLength,
      `${pathname} content-length should match body`,
    );
    assert.equal(
      response.headers.get("cache-control"),
      "no-store",
      `${pathname} should be no-store in tests`,
    );
  }
  const wasm = await fetch(`${STATIC_BASE}/lumentera/guest.wasm`);
  assert.equal(wasm.headers.get("content-type"), "application/wasm");
  const wasmMagic = new Uint8Array(await wasm.arrayBuffer()).slice(0, 4);
  assert.deepEqual([...wasmMagic], [0x00, 0x61, 0x73, 0x6d], "guest.wasm should keep wasm bytes intact");

  // New game directory redirect/normalisation is supported by the static server.
  for (const route of ["/rooftop-rush", "/arcade"]) {
    const noSlash = await fetch(`${STATIC_BASE}${route}`, { redirect: "manual" });
    assert.equal(noSlash.status, 301, `${route} should redirect to trailing slash`);
    assert.equal(noSlash.headers.get("location"), `${route}/`);
  }
});
