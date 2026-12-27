// End-to-end checks for the /watch/ spectator page: graceful waiting/error
// states, Worker signaling + WebRTC distribution tree join, late-join replay,
// local deterministic simulation/rendering, tree relay, resync, rebalance, and
// host game switch.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import { WIRE_HTTP, WIRE_WS, STATIC_BASE, findChromium, watchPage } from "./game-helpers.mjs";

let browser;

before(async () => {
  const executablePath = findChromium();
  if (!executablePath) {
    throw new Error("No Chromium executable found. Set CHROMIUM_PATH to a Chrome/Chromium binary.");
  }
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

async function createRoom() {
  const response = await fetch(`${WIRE_HTTP}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ game: "ldl-001" }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.code, /^[A-Z2-9]{6}$/);
  return data;
}

function watchUrl(code) {
  const params = new URLSearchParams({ wire: WIRE_WS });
  if (code) params.set("code", code);
  return `${STATIC_BASE}/watch/?${params.toString()}`;
}

async function waitWatch(page, predicate, arg, timeout = 12000) {
  await page.waitForFunction(
    ([fnBody, value]) => {
      const state = window.__WATCH_TEST__?.getState?.();
      if (!state) return false;
      // eslint-disable-next-line no-new-func
      return new Function("s", "v", `return (${fnBody})(s, v);`)(state, value);
    },
    [predicate.toString(), arg],
    { timeout },
  );
}

async function installMockDisplay(page, { displayWsUrl }) {
  await page.evaluate(async (url) => {
    const { createPeerLink } = await import("/shared/p2p.js");
    const {
      createReplayLog,
      recordEvent,
      buildLateJoinPayload,
      createBatch,
      encodeBatch,
    } = await import("/arcade/multiplayer/replay-log.js");

    const log = createReplayLog({ gameId: "ldl-001", seed: 7, playerCount: 2 });
    recordEvent(log, { tick: 0, kind: "startRun" });
    recordEvent(log, {
      tick: 2,
      kind: "input",
      payload: { held: 16, pressed: 16, released: 0, player: 1 },
    });
    recordEvent(log, {
      tick: 3,
      kind: "input",
      payload: { held: 0, pressed: 0, released: 16, player: 1 },
    });
    recordEvent(log, {
      tick: 4,
      kind: "input",
      payload: { held: 1, pressed: 1, released: 0, player: 2 },
    });

    const ws = new WebSocket(url);
    const links = new Map();
    let room = null;
    let resyncCount = 0;

    function sendSignal(to, data) {
      if (ws.readyState !== 1) return;
      ws.send(JSON.stringify({ type: "signal", to, data }));
    }

    function sendLateJoin(record, sourceLog = log) {
      const payload = buildLateJoinPayload(sourceLog);
      record.link.send({ __arcadeP2P: true, type: "late-join", payload });
    }

    function createResponder(id, sendBootstrap) {
      const record = { id, open: false, link: null };
      record.link = createPeerLink({
        selfId: "display",
        remoteId: id,
        initiator: false,
        signaling: (to, data) => sendSignal(to, data),
        onMessage: (message) => {
          if (message && message.__arcadeP2P === true && message.type === "resync") {
            resyncCount += 1;
            if (record.open) sendLateJoin(record);
          }
        },
        onOpen: () => {
          record.open = true;
          if (sendBootstrap) sendLateJoin(record);
        },
      });
      links.set(id, record);
      return record;
    }

    ws.addEventListener("message", (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.type === "room") {
        room = msg;
        return;
      }
      if (msg.type === "signal") {
        const record = links.get(msg.from);
        if (record && record.link) {
          Promise.resolve(record.link.handleSignal(msg.from, msg.data)).catch(() => {});
        }
      }
    });

    window.__MOCK_DISPLAY__ = {
      getState() {
        return {
          wsOpen: ws.readyState === 1,
          room: room ? { participants: room.participants } : null,
          links: [...links.entries()].map(([id, r]) => ({ id, open: r.open })),
          resyncCount,
          logEvents: log.events.length,
        };
      },
      assign(id, parentId, children) {
        sendSignal(id, {
          __arcadeP2P: true,
          type: "tree-assign",
          rootId: "display",
          parentId,
          children,
        });
      },
      connectRootChild(id) {
        if (!links.has(id)) createResponder(id, true);
      },
      linkChild(id) {
        if (!links.has(id)) createResponder(id, false);
      },
      sendSync(fields) {
        for (const record of links.values()) {
          if (record.open) record.link.send({ __arcadeP2P: true, type: "sync", ...fields });
        }
      },
      sendBatch(events) {
        const normalized = events.map((event) => recordEvent(log, event));
        const batch = createBatch(log, normalized);
        const bytes = encodeBatch(batch);
        for (const record of links.values()) {
          if (record.open) record.link.send(bytes);
        }
        return { seq: batch.seq, bytes: bytes.length, events: log.events.length };
      },
      sendNewSession(newLogSpec) {
        const nextLog = createReplayLog(newLogSpec);
        for (const event of newLogSpec.events || []) recordEvent(nextLog, event);
        for (const record of links.values()) {
          if (record.open) {
            record.link.send({
              __arcadeP2P: true,
              type: "late-join",
              payload: buildLateJoinPayload(nextLog),
            });
          }
        }
        return { gameId: nextLog.gameId, events: nextLog.events.length };
      },
      close() {
        for (const record of links.values()) record.link.close("test-done");
        ws.close();
      },
    };
    await new Promise((resolve) => {
      if (ws.readyState === 1) resolve();
      else ws.addEventListener("open", resolve, { once: true });
    });
  }, displayWsUrl);
}

async function waitMock(page, predicate, arg, timeout = 8000) {
  await page.waitForFunction(
    ([fnBody, value]) => {
      const state = window.__MOCK_DISPLAY__?.getState?.();
      if (!state) return false;
      // eslint-disable-next-line no-new-func
      return new Function("s", "v", `return (${fnBody})(s, v);`)(state, value);
    },
    [predicate.toString(), arg],
    { timeout },
  );
}

test("watch page handles missing code, unknown room, and missing display gracefully", async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = watchPage(page, "watch-states");

  await page.goto(`${STATIC_BASE}/watch/`);
  await waitWatch(page, (s) => s.status === "error" && Boolean(s.error));
  const missing = await page.evaluate(() => ({
    state: window.__WATCH_TEST__.getState(),
    errorText: document.getElementById("watch-error-text").textContent,
    errorHidden: document.getElementById("watch-error").hidden,
    overlayHidden: document.getElementById("watch-overlay").hidden,
  }));
  assert.equal(missing.state.roomCode, "");
  assert.equal(missing.errorHidden, false);
  assert.match(missing.errorText, /room code/i);
  assert.equal(missing.overlayHidden, false);

  await page.goto(`${STATIC_BASE}/watch/?code=ZZZZZZ&wire=${encodeURIComponent(WIRE_WS)}`);
  await waitWatch(page, (s) => s.status === "error" && /not found/i.test(s.error || ""));
  const unknown = await page.evaluate(() => window.__WATCH_TEST__.getState());
  assert.match(unknown.error, /Room not found/i);

  const room = await createRoom();
  const waitingPage = await context.newPage();
  const waitingErrors = watchPage(waitingPage, "watch-no-display");
  await waitingPage.goto(watchUrl(room.code));
  await waitWatch(waitingPage, (s) => s.status === "waiting");
  const waiting = await waitingPage.evaluate(() => window.__WATCH_TEST__.getState());
  assert.match(waiting.statusMessage, /display/i);
  await waitingPage.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(waitingErrors, []);
  await context.close();
});

test("watch page joins the distribution tree, replays, relays, resyncs, rebalances, and switches games", { timeout: 60000 }, async () => {
  const context = await browser.newContext();
  const room = await createRoom();

  const displayPage = await context.newPage();
  const displayErrors = watchPage(displayPage, "watch-mock-display");
  await displayPage.goto(`${STATIC_BASE}/watch/index.html`);
  await installMockDisplay(displayPage, {
    displayWsUrl: `${WIRE_WS}/ws/display?code=${encodeURIComponent(room.code)}&token=${encodeURIComponent(room.displayToken)}`,
  });
  await waitMock(displayPage, (s) => s.wsOpen);

  const watch1 = await context.newPage();
  const watch1Errors = watchPage(watch1, "watch-1");
  await watch1.goto(watchUrl(room.code));
  await waitMock(displayPage, (s) => Boolean(s.room?.participants?.some((p) => p.id === "s1")));

  // Display assigns s1 as a root child and waits for s1's offer.
  await displayPage.evaluate(() => {
    window.__MOCK_DISPLAY__.connectRootChild("s1");
    window.__MOCK_DISPLAY__.assign("s1", "display", []);
  });
  await waitWatch(watch1, (s) => s.status === "live");
  const live1 = await watch1.evaluate(() => {
    const state = window.__WATCH_TEST__.getState();
    const canvas = document.getElementById("game-canvas");
    const ctx = canvas.getContext("2d");
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    let nonBackground = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (!(data[i] === 11 && data[i + 1] === 16 && data[i + 2] === 32)) {
        nonBackground += 1;
        if (nonBackground > 500) break;
      }
    }
    return { state, nonBackground };
  });
  assert.equal(live1.state.game.id, "ldl-001");
  assert.equal(live1.state.game.title, "Pulse Court");
  assert.equal(live1.state.game.playerCount, 2);
  assert.equal(live1.state.game.events, 4);
  assert.equal(live1.state.you.id, "s1");
  assert.equal(live1.state.parentId, "display");
  assert.equal(live1.state.parentLinkOpen, true);
  assert.equal(live1.state.session.ready, true);
  assert.ok(live1.state.tick >= 5, `expected tick >= 5, got ${live1.state.tick}`);
  assert.equal(live1.state.simState.state, "playing");
  assert.ok(live1.state.renderedFrames > 0);
  assert.ok(live1.nonBackground > 500, "canvas should contain rendered game pixels");
  assert.equal(live1.state.canvas.width, 640);
  assert.equal(live1.state.canvas.height, 480);

  // Second spectator joins; display makes it a child of s1.
  const watch2 = await context.newPage();
  const watch2Errors = watchPage(watch2, "watch-2");
  await watch2.goto(watchUrl(room.code));
  await waitMock(displayPage, (s) => Boolean(s.room?.participants?.some((p) => p.id === "s2")));
  await displayPage.evaluate(() => {
    window.__MOCK_DISPLAY__.assign("s1", "display", ["s2"]);
    window.__MOCK_DISPLAY__.assign("s2", "s1", []);
  });
  await waitWatch(watch2, (s) => s.status === "live");
  const live2 = await watch2.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(live2.you.id, "s2");
  assert.equal(live2.parentId, "s1");
  assert.equal(live2.parentLinkOpen, true);
  assert.equal(live2.game.id, "ldl-001");
  assert.ok(live2.tick >= 5);
  assert.ok(live2.renderedFrames > 0);
  const relay1 = await watch1.evaluate(() => window.__WATCH_TEST__.getState());
  assert.ok(relay1.tree.children.includes("s2"));
  assert.ok(relay1.links.some((link) => link.peerId === "s2" && link.role === "child" && link.open));

  // Host sends a live binary batch + sync; s1 applies and relays to s2.
  const sent = await displayPage.evaluate(() =>
    window.__MOCK_DISPLAY__.sendBatch([
      { tick: 6, kind: "input", payload: { held: 0, pressed: 0, released: 1, player: 2 } },
      { tick: 8, kind: "input", payload: { held: 16, pressed: 16, released: 0, player: 1 } },
    ]),
  );
  assert.equal(sent.seq, 1);
  await displayPage.evaluate(() => window.__MOCK_DISPLAY__.sendSync({ tick: 11, score: 42 }));
  await waitWatch(watch1, (s) => s.session.ready && s.tick >= 11 && s.session.lastSync?.tick === 11);
  await waitWatch(watch2, (s) => s.session.ready && s.tick >= 11 && s.logEvents === 6);
  const afterBatch1 = await watch1.evaluate(() => window.__WATCH_TEST__.getState());
  const afterBatch2 = await watch2.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(afterBatch1.game.events, 6);
  assert.equal(afterBatch2.game.events, 6);
  assert.equal(afterBatch2.session.lastSync.tick, 11);

  // Wrong sync hash triggers a resync request to the parent; display responds
  // with a fresh late-join and both spectators replay to the current log.
  const beforeResyncMock = await displayPage.evaluate(() => window.__MOCK_DISPLAY__.getState());
  await displayPage.evaluate(() => window.__MOCK_DISPLAY__.sendSync({ tick: 11, hash: "deadbeef" }));
  await waitMock(displayPage, (s) => s.resyncCount >= 1);
  await waitWatch(watch1, (s) => s.status === "live" && s.session.ready && s.session.resyncAttempts === 0);
  await waitWatch(watch2, (s) => s.status === "live" && s.session.ready && s.logEvents === 6);
  const afterResync1 = await watch1.evaluate(() => window.__WATCH_TEST__.getState());
  const afterResync2 = await watch2.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(afterResync1.game.events, 6);
  assert.equal(afterResync2.game.events, 6);
  assert.ok(afterResync1.tick >= 9);
  assert.ok(afterResync2.tick >= 9);
  const afterResyncMock = await displayPage.evaluate(() => window.__MOCK_DISPLAY__.getState());
  assert.ok(afterResyncMock.resyncCount > beforeResyncMock.resyncCount);

  // Child-initiated resync: s2 asks its parent s1, which responds from its log.
  await watch2.evaluate(() => window.__WATCH_TEST__.requestResync("test-child"));
  await waitWatch(watch2, (s) => s.status === "live" && s.session.ready && s.session.resyncAttempts === 0);
  const afterChildResync = await watch2.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(afterChildResync.game.events, 6);
  assert.ok(afterChildResync.tick >= 9);

  // Rebalance s2 back to the root: s1 closes its stale child link.
  await displayPage.evaluate(() => {
    window.__MOCK_DISPLAY__.connectRootChild("s2");
    window.__MOCK_DISPLAY__.assign("s1", "display", []);
    window.__MOCK_DISPLAY__.assign("s2", "display", []);
  });
  await waitWatch(watch2, (s) => s.parentId === "display" && s.parentLinkOpen && s.status === "live");
  await waitWatch(watch1, (s) => s.tree.children.length === 0 && !s.links.some((l) => l.peerId === "s2"));
  const rebalanced1 = await watch1.evaluate(() => window.__WATCH_TEST__.getState());
  const rebalanced2 = await watch2.evaluate(() => window.__WATCH_TEST__.getState());
  assert.equal(rebalanced2.parentId, "display");
  assert.equal(rebalanced2.game.events, 6);
  assert.equal(rebalanced1.parentLinkOpen, true);

  // Host relaunch/switch to another cartridge: new late-join resets the page.
  await displayPage.evaluate(() =>
    window.__MOCK_DISPLAY__.sendNewSession({
      gameId: "ldl-002",
      seed: 9,
      playerCount: 1,
      events: [
        { tick: 0, kind: "startRun" },
        { tick: 1, kind: "input", payload: { player: 1, held: 16, pressed: 16, released: 0 } },
      ],
    }),
  );
  await waitWatch(
    watch1,
    (s) => s.game.id === "ldl-002" && s.session.ready && s.status === "live",
  );
  await waitWatch(
    watch2,
    (s) => s.game.id === "ldl-002" && s.session.ready && s.status === "live",
  );
  const switched = await watch1.evaluate(() => ({
    state: window.__WATCH_TEST__.getState(),
    title: document.getElementById("watch-title").textContent,
  }));
  assert.equal(switched.state.game.id, "ldl-002");
  assert.equal(switched.title, "Crystal Cascade");
  assert.equal(switched.state.game.playerCount, 1);
  assert.equal(switched.state.game.seed, 9);
  assert.ok(switched.state.tick >= 2);
  assert.ok(switched.state.renderedFrames > 0);

  await displayPage.evaluate(() => window.__MOCK_DISPLAY__.close());
  assert.deepEqual(displayErrors, []);
  assert.deepEqual(watch1Errors, []);
  assert.deepEqual(watch2Errors, []);
  await context.close();
});
