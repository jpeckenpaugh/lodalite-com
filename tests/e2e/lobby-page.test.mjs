// End-to-end checks for the /lobby/ Arcade Lobby page: load/empty states,
// two-identity presence, host table registration, direct Join/Watch and Quick
// Join navigation (preserving ?wire=), invite delivery/decline/accept, and the
// "New name" reconnect flow.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";
import {
  STATIC_BASE,
  WIRE_HTTP,
  WIRE_WS,
  assertNoErrors,
  findChromium,
  watchPage,
} from "./game-helpers.mjs";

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

function lobbyUrl() {
  const params = new URLSearchParams({ wire: WIRE_WS });
  return `${STATIC_BASE}/lobby/?${params.toString()}`;
}

async function lobbyState(page) {
  return page.evaluate(() => window.__LOBBY_TEST__?.getState?.() || null);
}

async function waitLobby(page, predicate, arg, timeout = 12000) {
  await page.waitForFunction(
    ([fnBody, value]) => {
      const state = window.__LOBBY_TEST__?.getState?.();
      if (!state) return false;
      // eslint-disable-next-line no-new-func
      return new Function("s", "v", `return (${fnBody})(s, v);`)(state, value);
    },
    [predicate.toString(), arg],
    { timeout },
  );
}

async function createRoom() {
  const response = await fetch(`${WIRE_HTTP}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ game: "ldl-001" }),
  });
  assert.equal(response.status, 200);
  return response.json();
}

test("lobby page shows presence, live tables, invites, navigation, and reconnect", { timeout: 120000 }, async () => {
  const hostContext = await browser.newContext();
  const guestContext = await browser.newContext();
  const hostPage = await hostContext.newPage();
  const guestPage = await guestContext.newPage();
  const errors = [
    ...watchPage(hostPage, "lobby-host"),
    ...watchPage(guestPage, "lobby-guest"),
  ];

  try {
    // Initial load: online, identity shown, empty table state links to Arcade.
    await hostPage.goto(lobbyUrl());
    await waitLobby(hostPage, (s) => s.connected && s.players.length >= 1);
    const hostInitial = await lobbyState(hostPage);
    assert.equal(hostInitial.connected, true);
    assert.equal(hostInitial.ui.statusState, "live");
    assert.match(hostInitial.ui.statusText, /online/i);
    assert.ok(hostInitial.identity.playerId);
    assert.ok(hostInitial.identity.nickname);
    assert.equal(hostInitial.ui.identityName, hostInitial.identity.nickname);
    assert.equal(await hostPage.locator("#tables-empty").isVisible(), true);
    assert.equal(await hostPage.locator('#tables-empty a[href="/arcade/"]').count(), 1);

    // Second identity connects and both pages see each other.
    await guestPage.goto(lobbyUrl());
    await waitLobby(guestPage, (s) => s.connected && s.players.length >= 2);
    await waitLobby(hostPage, (s) => s.connected && s.players.length >= 2);
    const hostState = await lobbyState(hostPage);
    const guestState = await lobbyState(guestPage);
    assert.notEqual(hostState.identity.playerId, guestState.identity.playerId);
    assert.ok(
      hostState.ui.playersCount.includes("2"),
      `expected host to see 2 online players, got ${hostState.ui.playersCount}`,
    );
    const hostListText = await hostPage.locator("#players-list").innerText();
    const guestListText = await guestPage.locator("#players-list").innerText();
    assert.match(hostListText, new RegExp(guestState.identity.nickname, "i"));
    assert.match(guestListText, new RegExp(hostState.identity.nickname, "i"));
    assert.equal(await hostPage.locator(".player-row.is-self").count(), 1);
    assert.match(await hostPage.locator(".player-row.is-self .you-badge").innerText(), /^you$/i);

    // Host registers a real Pulse Court table through the shared lobby client.
    const room = await createRoom();
    const registered = await hostPage.evaluate(
      async ({ code, title }) => {
        const client = window.__LOBBY_TEST__.client;
        return client.registerTable({
          code,
          gameId: "ldl-001",
          gameTitle: title,
          mode: "2p",
          maxControllers: 2,
          allowSpectators: true,
          status: "waiting",
          seat2Connected: false,
          spectatorCount: 0,
          public: true,
        });
      },
      { code: room.code, title: "Pulse Court" },
    );
    assert.equal(registered, true);

    await waitLobby(hostPage, (s, c) => s.tables.some((t) => t.code === c), room.code);
    await waitLobby(guestPage, (s, c) => s.tables.some((t) => t.code === c), room.code);

    const card = guestPage.locator(`.table-card[data-code="${room.code}"]`);
    await card.waitFor({ state: "visible" });
    assert.match(await card.locator(".table-title").innerText(), /Pulse Court/);
    assert.match(await card.innerText(), new RegExp(hostState.identity.nickname, "i"));
    assert.match(await card.locator(".status-badge").innerText(), /open seat/i);
    assert.match(await card.innerText(), /0 watching/);
    assert.equal(await card.locator('button[data-action="join"]').count(), 1);
    assert.equal(await card.locator('button[data-action="watch"]').count(), 1);

    // Guest cannot invite the host (host/self excluded); host sees guest target.
    assert.match(await card.innerText(), /no available players/i);
    const hostCard = hostPage.locator(`.table-card[data-code="${room.code}"]`);
    await hostCard.waitFor({ state: "visible" });
    const select = hostCard.locator("select.invite-select");
    const optionValues = await select.locator("option").evaluateAll((opts) => opts.map((o) => o.value));
    assert.deepEqual(optionValues, [guestState.identity.playerId]);

    // Invite to play -> guest sees card with role; Decline resolves on both pages.
    await hostCard.locator('button[data-action="invite-play"]').click();
    await waitLobby(guestPage, (s) => s.invites.length === 1);
    const inviteCard = guestPage.locator(".invite-card");
    await inviteCard.waitFor({ state: "visible" });
    const inviteText = await inviteCard.innerText();
    assert.match(inviteText, new RegExp(hostState.identity.nickname, "i"));
    assert.match(inviteText, /Pulse Court/);
    assert.match(inviteText, /Invite to play seat 2/i);

    await inviteCard.locator('button[data-invite-action="decline"]').click();
    await waitLobby(guestPage, (s) => s.invites.length === 0);
    assert.equal(await guestPage.locator(".invite-card").count(), 0);
    await waitLobby(hostPage, (s) => /declined/i.test(s.lastNotification?.message || ""));

    // Invite to watch -> Accept navigates to /watch/?code=...&wire=...
    await hostCard.locator('button[data-action="invite-watch"]').click();
    await waitLobby(guestPage, (s) => s.invites.length === 1);
    const watchInvite = guestPage.locator(".invite-card");
    await watchInvite.waitFor({ state: "visible" });
    assert.match(await watchInvite.innerText(), /Invite to watch/i);
    await watchInvite.locator('button[data-invite-action="accept"]').click();
    await guestPage.waitForURL((url) => url.pathname === "/watch/", { timeout: 8000 });
    const acceptedWatchUrl = new URL(guestPage.url());
    assert.equal(acceptedWatchUrl.searchParams.get("code"), room.code);
    assert.equal(acceptedWatchUrl.searchParams.get("wire"), WIRE_WS);
    await waitLobby(hostPage, (s) => /accepted/i.test(s.lastNotification?.message || ""));

    // Fresh page: New name reconnects/re-hellos, Quick Join prefers the Pulse
    // Court seat and navigates directly to controller seat 2.
    const navContext = await browser.newContext();
    const navPage = await navContext.newPage();
    const navErrors = watchPage(navPage, "lobby-nav");
    try {
      await navPage.goto(lobbyUrl());
      await waitLobby(navPage, (s, c) => s.connected && s.tables.some((t) => t.code === c), room.code);
      const beforeName = await lobbyState(navPage);
      await navPage.locator("#new-name-btn").click();
      await waitLobby(
        navPage,
        (s, oldName) => s.connected && s.identity.nickname !== oldName,
        beforeName.identity.nickname,
      );
      const renamed = await lobbyState(navPage);
      assert.equal(renamed.ui.identityName, renamed.identity.nickname);
      assert.equal(renamed.identity.playerId, beforeName.identity.playerId);
      await waitLobby(
        hostPage,
        (s, payload) =>
          s.players.some((p) => p.playerId === payload.id && p.nickname === payload.name),
        { id: renamed.identity.playerId, name: renamed.identity.nickname },
      );

      await navPage.locator("#quick-join-btn").click();
      await navPage.waitForURL((url) => url.pathname === "/controller/", { timeout: 8000 });
      const quickUrl = new URL(navPage.url());
      assert.equal(quickUrl.searchParams.get("code"), room.code);
      assert.equal(quickUrl.searchParams.get("seat"), "2");
      assert.equal(quickUrl.searchParams.get("wire"), WIRE_WS);
    } finally {
      await navContext.close();
    }
    assert.deepEqual(navErrors, []);

    // Direct Join navigates to /controller/?code=...&seat=2&wire=...
    await hostCard.locator('button[data-action="join"]').click();
    await hostPage.waitForURL((url) => url.pathname === "/controller/", { timeout: 8000 });
    const joinUrl = new URL(hostPage.url());
    assert.equal(joinUrl.searchParams.get("code"), room.code);
    assert.equal(joinUrl.searchParams.get("seat"), "2");
    assert.equal(joinUrl.searchParams.get("wire"), WIRE_WS);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }

  assertNoErrors(errors);
});
