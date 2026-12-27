// Arcade Lobby page for Lodalite.com.
//
// Uses the shared player identity and lobby client to render online presence,
// live public tables, quick join / spectate navigation, and social invites.
// The LobbyRoom Durable Object only handles control-plane traffic; gameplay
// and WebRTC remain on the existing display/controller/watch pages.

import { ARCADE_GAMES } from "../shared/arcade-games.js";
import { resolveWireUrl } from "../shared/protocol.js";
import {
  colorForPlayerId,
  getPlayerIdentity,
  refreshNickname,
} from "../shared/player-identity.js";
import { createLobbyClient } from "../shared/lobby-client.js";

const $ = (id) => document.getElementById(id);

const els = {
  app: $("lobby-app"),
  identityAvatar: $("identity-avatar"),
  identityName: $("identity-name"),
  newNameBtn: $("new-name-btn"),
  quickJoinBtn: $("quick-join-btn"),
  statusPill: $("lobby-status"),
  statusText: $("lobby-status-text"),
  errorBanner: $("lobby-error"),
  errorText: $("lobby-error-text"),
  tablesList: $("tables-list"),
  tablesEmpty: $("tables-empty"),
  tablesEmptyText: $("tables-empty-text"),
  tablesCount: $("tables-count"),
  tableFilter: $("table-filter"),
  playersPanelList: $("players-list"),
  playersEmpty: $("players-empty"),
  playersCount: $("players-count"),
  inviteStack: $("invite-stack"),
  toast: $("lobby-toast"),
  toastText: $("lobby-toast-text"),
};

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const FALLBACK_COLOR = "#7da8ff";
const PLAYER_VIEW_LABELS = {
  lobby: "In lobby",
  playing: "Playing",
  watching: "Watching",
};

let client = null;
let wasConnected = false;
let everConnected = false;
let suppressClientUpdates = false;

let lobbyState = {
  connected: false,
  status: "connecting",
  you: null,
  players: [],
  tables: [],
  invites: [],
  error: null,
  lastUpdate: 0,
};

const state = {
  identity: { playerId: "local-player", nickname: "Player", color: FALLBACK_COLOR },
  status: "connecting",
  lastError: null,
  lastNotice: null,
  lastNavigation: null,
  filter: "",
};

const incomingInvites = new Map(); // invite id -> invite
let serverInviteIds = new Set();
const inviteExpiryTimers = new Map();
const inviteSelections = new Map(); // table code -> selected target playerId

let toastHideTimer = null;
let tablesSignature = "";
let playersSignature = "";
let invitesSignature = "";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function text(value, fallback = "") {
  if (value === null || value === undefined) return fallback;
  return String(value);
}

function errorMessage(error) {
  if (!error) return "";
  if (typeof error === "string") return error;
  if (typeof error.message === "string") return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function gameTitle(gameId, fallbackTitle = "") {
  const id = text(gameId);
  if (fallbackTitle) return text(fallbackTitle);
  if (id && ARCADE_GAMES[id] && ARCADE_GAMES[id].title) return ARCADE_GAMES[id].title;
  return id || "Retro Arcade";
}

function initials(nickname) {
  const value = text(nickname, "?").trim();
  if (!value) return "?";
  return value.slice(0, 1).toUpperCase();
}

function isFinishedStatus(status) {
  const value = text(status).toLowerCase();
  return value === "finished" || value === "ended" || value === "over" || value === "complete";
}

function canJoinTable(table) {
  if (!table) return false;
  const maxControllers = Number(table.maxControllers) || 0;
  const mode = text(table.mode).toLowerCase();
  return (
    maxControllers >= 2 &&
    !table.seat2Connected &&
    (mode === "2p" || table.gameId === "ldl-001") &&
    !isFinishedStatus(table.status)
  );
}

function canWatchTable(table) {
  return Boolean(table) && table.allowSpectators !== false;
}

function normalizePlayer(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const playerId = text(p.playerId || p.id);
  return {
    playerId,
    nickname: text(p.nickname || p.name || (playerId ? "Player" : "Player")),
    color:
      text(p.color) ||
      (playerId ? colorForPlayerId(playerId) : FALLBACK_COLOR) ||
      FALLBACK_COLOR,
    view: text(p.view || p.status || "lobby").toLowerCase() || "lobby",
    gameId: text(p.gameId || p.game || ""),
    tableCode: text(p.tableCode || p.code || ""),
  };
}

function getRawPlayers() {
  return Array.isArray(lobbyState?.players) ? lobbyState.players : [];
}

function getTables() {
  return Array.isArray(lobbyState?.tables) ? lobbyState.tables : [];
}

function getPlayers() {
  const selfId = state.identity.playerId;
  const players = getRawPlayers().map(normalizePlayer).filter((p) => p.playerId);
  const hasSelf = players.some((p) => p.playerId === selfId);
  if (!hasSelf) {
    const you = lobbyState?.you && typeof lobbyState.you === "object" ? lobbyState.you : {};
    players.unshift(
      normalizePlayer({
        playerId: selfId,
        nickname: you.nickname || state.identity.nickname,
        color: you.color || state.identity.color,
        view: you.view || "lobby",
        gameId: you.gameId || "",
        tableCode: you.tableCode || "",
      }),
    );
  }
  return players;
}

function isBusyPlayer(player) {
  if (!player) return true;
  const view = text(player.view).toLowerCase();
  return (
    view === "playing" ||
    view === "game" ||
    view === "watching" ||
    view === "watch" ||
    view === "spectating" ||
    view === "controller" ||
    view === "display" ||
    view === "table"
  );
}

function presenceInfo(player) {
  const view = text(player.view).toLowerCase();
  const title = player.gameId ? gameTitle(player.gameId) : "";
  if (view === "watching" || view === "watch" || view === "spectating") {
    return { kind: "watching", label: title ? `Watching ${title}` : "Watching a table" };
  }
  if (
    view === "playing" ||
    view === "game" ||
    view === "controller" ||
    view === "display" ||
    view === "table"
  ) {
    return { kind: "playing", label: title ? `Playing ${title}` : "Playing a game" };
  }
  return { kind: "lobby", label: PLAYER_VIEW_LABELS.lobby };
}

function tableStatusInfo(table) {
  const raw = text(table.status).toLowerCase();
  const joinable = canJoinTable(table);
  const seat2 = Boolean(table.seat2Connected);
  if (raw === "finished" || raw === "ended" || raw === "over" || raw === "complete") {
    return { kind: "finished", label: "Finished" };
  }
  if (raw === "playing" || raw === "active" || raw === "live" || raw === "in-progress") {
    return { kind: "playing", label: "Playing" };
  }
  if (raw === "waiting" || raw === "open" || raw === "ready" || raw === "lobby" || raw === "") {
    if (joinable) return { kind: "open", label: "Open seat" };
    if (seat2) return { kind: "playing", label: "Ready" };
    return { kind: "waiting", label: "Waiting" };
  }
  return { kind: joinable ? "open" : "waiting", label: raw.charAt(0).toUpperCase() + raw.slice(1) };
}

function tableModeLabel(table) {
  const max = Number(table.maxControllers) || 1;
  const mode = text(table.mode).toLowerCase();
  if (mode === "2p" || max >= 2) return "2P";
  return "1P";
}

function seatSummary(table) {
  const max = Number(table.maxControllers) || 1;
  if (max < 2) return "Single player";
  return table.seat2Connected ? "Seat 2 filled" : "Seat 2 open";
}

function normalizeInvites(raw) {
  if (!Array.isArray(raw)) return [];
  const selfId = state.identity.playerId;
  return raw.filter((invite) => {
    if (!invite || typeof invite !== "object" || !invite.id) return false;
    if (invite.targetPlayerId && invite.targetPlayerId !== selfId) return false;
    if (invite.fromPlayerId && invite.fromPlayerId === selfId) return false;
    return true;
  });
}

function inviteRoleLabel(role) {
  const value = text(role).toLowerCase();
  if (value === "seat2" || value === "play" || value === "player2" || value === "seat-2") {
    return "Invite to play seat 2";
  }
  return "Invite to watch";
}

function inviteRoleKind(role) {
  const value = text(role).toLowerCase();
  return value === "seat2" || value === "play" || value === "player2" || value === "seat-2"
    ? "seat2"
    : "watch";
}

function inviteExpiresAt(invite) {
  const value = invite?.expiresAt;
  if (value === null || value === undefined || value === "") return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const numeric = Number(value);
  if (Number.isFinite(numeric)) return numeric;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// ---------------------------------------------------------------------------
// Navigation (preserve explicit ?wire= override)
// ---------------------------------------------------------------------------

function wireOverride() {
  try {
    const raw = new URLSearchParams(window.location.search).get("wire");
    return raw && raw.trim() ? raw.trim() : "";
  } catch {
    return "";
  }
}

function withWire(pathname, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, value);
  }
  const wire = wireOverride();
  if (wire) search.set("wire", wire);
  const query = search.toString();
  return query ? `${pathname}?${query}` : pathname;
}

function controllerSeat2Url(code) {
  return withWire("/controller/", { code, seat: "2" });
}

function watchTableUrl(code) {
  return withWire("/watch/", { code });
}

function navigateTo(url) {
  state.lastNavigation = url;
  window.location.assign(url);
}

// ---------------------------------------------------------------------------
// Toasts / errors
// ---------------------------------------------------------------------------

function showToast(message, kind = "info") {
  const msg = text(message).trim();
  if (!msg) return;
  state.lastNotice = { message: msg, kind, at: Date.now() };
  if (!els.toast || !els.toastText) return;
  els.toastText.textContent = msg;
  els.toast.dataset.kind = kind;
  els.toast.hidden = false;
  if (toastHideTimer) clearTimeout(toastHideTimer);
  toastHideTimer = setTimeout(() => {
    if (els.toast) els.toast.hidden = true;
  }, 5200);
}

function setError(message) {
  const msg = text(message).trim();
  state.lastError = msg || null;
  renderStatus();
}

function renderStatus() {
  const connected = Boolean(lobbyState?.connected);
  const rawStatus = text(lobbyState?.status || state.status || "connecting").toLowerCase();
  let pillState = "connecting";
  let label = "Connecting…";

  if (connected) {
    pillState = "live";
    label = "Online";
    everConnected = true;
  } else if (rawStatus.includes("reconnect") || rawStatus.includes("offline") || rawStatus.includes("closed")) {
    pillState = "reconnecting";
    label = "Reconnecting…";
  } else if (rawStatus.includes("error")) {
    pillState = "error";
    label = "Offline";
  } else if (everConnected) {
    pillState = "reconnecting";
    label = "Reconnecting…";
  }

  if (els.statusPill) els.statusPill.dataset.state = pillState;
  if (els.statusText) els.statusText.textContent = label;
  if (els.app) els.app.dataset.status = pillState;
  state.status = lobbyState?.status || state.status;

  const errText =
    errorMessage(lobbyState?.error) ||
    (state.lastError && !connected ? state.lastError : "") ||
    "";
  if (els.errorBanner && els.errorText) {
    if (errText) {
      els.errorText.textContent = errText;
      els.errorBanner.hidden = false;
    } else {
      els.errorText.textContent = "";
      els.errorBanner.hidden = true;
    }
  }
}

function renderIdentity() {
  const nickname = text(state.identity?.nickname, "Player") || "Player";
  const color = text(state.identity?.color, FALLBACK_COLOR) || FALLBACK_COLOR;
  if (els.identityName) els.identityName.textContent = nickname;
  if (els.identityAvatar) {
    els.identityAvatar.textContent = initials(nickname);
    els.identityAvatar.style.background = color;
  }
}

// ---------------------------------------------------------------------------
// Invitations
// ---------------------------------------------------------------------------

function clearInviteTimer(id) {
  const timer = inviteExpiryTimers.get(id);
  if (timer) {
    clearTimeout(timer);
    inviteExpiryTimers.delete(id);
  }
}

function scheduleInviteExpiry(invite) {
  if (!invite || !invite.id) return;
  clearInviteTimer(invite.id);
  const expiresAt = inviteExpiresAt(invite);
  if (!expiresAt) return;
  const delay = expiresAt - Date.now();
  if (delay <= 0) {
    removeInvite(invite.id);
    showToast(`Invitation from ${invite.fromName || "a player"} expired.`, "info");
    renderInvites();
    return;
  }
  // One-shot expiry timer; the client heartbeat remains the only repeating timer.
  const timer = setTimeout(() => {
    inviteExpiryTimers.delete(invite.id);
    if (incomingInvites.has(invite.id)) {
      incomingInvites.delete(invite.id);
      serverInviteIds.delete(invite.id);
      showToast(`Invitation from ${invite.fromName || "a player"} expired.`, "info");
      renderInvites();
    }
  }, Math.min(delay + 50, 30 * 60 * 1000));
  inviteExpiryTimers.set(invite.id, timer);
}

function addInvite(invite) {
  if (!invite || typeof invite !== "object" || !invite.id) return;
  const selfId = state.identity.playerId;
  if (invite.targetPlayerId && invite.targetPlayerId !== selfId) return;
  if (invite.fromPlayerId && invite.fromPlayerId === selfId) return;
  incomingInvites.set(invite.id, invite);
  scheduleInviteExpiry(invite);
}

function removeInvite(id) {
  if (!id) return;
  clearInviteTimer(id);
  incomingInvites.delete(id);
  serverInviteIds.delete(id);
}

function syncInvitesFromState(rawInvites) {
  if (!Array.isArray(rawInvites)) return;
  const next = normalizeInvites(rawInvites);
  const currentIds = new Set();
  for (const invite of next) {
    currentIds.add(invite.id);
    incomingInvites.set(invite.id, invite);
    scheduleInviteExpiry(invite);
  }
  // Remove invites the server previously sent but no longer lists.
  for (const id of serverInviteIds) {
    if (!currentIds.has(id)) removeInvite(id);
  }
  // Keep only current ids marked as server-confirmed.
  for (const id of [...serverInviteIds]) {
    if (!currentIds.has(id)) serverInviteIds.delete(id);
  }
  for (const id of currentIds) serverInviteIds.add(id);
}

function renderInvites() {
  if (!els.inviteStack) return;
  const invites = [...incomingInvites.values()].sort(
    (a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0),
  );
  const sig = JSON.stringify(invites);
  if (sig === invitesSignature) return;
  invitesSignature = sig;

  els.inviteStack.replaceChildren();
  if (invites.length === 0) {
    els.inviteStack.hidden = true;
    return;
  }
  els.inviteStack.hidden = false;

  for (const invite of invites) {
    const roleKind = inviteRoleKind(invite.role);
    const title = gameTitle(invite.gameId, invite.gameTitle);
    const fromName = text(invite.fromName || "A player", "A player");

    const card = document.createElement("article");
    card.className = "invite-card";
    card.dataset.inviteId = text(invite.id);
    card.setAttribute("role", "group");
    card.setAttribute("aria-label", `Invitation from ${fromName}`);

    const kicker = document.createElement("span");
    kicker.className = "invite-kicker";
    kicker.textContent = "INCOMING INVITE";

    const headline = document.createElement("p");
    headline.className = "invite-headline";
    const strong = document.createElement("strong");
    strong.textContent = fromName;
    headline.append(strong, document.createTextNode(" invited you"));

    const detail = document.createElement("p");
    detail.className = "invite-detail";
    detail.textContent = `${title} · ${inviteRoleLabel(invite.role)}`;

    const meta = document.createElement("p");
    meta.className = "invite-meta";
    meta.textContent = `Table ${text(invite.code, "—")} · ${roleKind === "seat2" ? "Player 2 seat" : "Spectator"}`;

    const actions = document.createElement("div");
    actions.className = "invite-actions";

    const acceptBtn = document.createElement("button");
    acceptBtn.type = "button";
    acceptBtn.className = "btn btn-primary";
    acceptBtn.dataset.inviteAction = "accept";
    acceptBtn.dataset.inviteId = text(invite.id);
    acceptBtn.textContent = "Accept";

    const declineBtn = document.createElement("button");
    declineBtn.type = "button";
    declineBtn.className = "btn btn-secondary";
    declineBtn.dataset.inviteAction = "decline";
    declineBtn.dataset.inviteId = text(invite.id);
    declineBtn.textContent = "Decline";

    actions.append(acceptBtn, declineBtn);
    card.append(kicker, headline, detail, meta, actions);
    els.inviteStack.append(card);
  }
}

async function acceptInviteById(id) {
  const invite = incomingInvites.get(id);
  if (!invite) return;
  if (!client || typeof client.acceptInvite !== "function") {
    showToast("Lobby is not connected. Try again in a moment.", "error");
    return;
  }
  try {
    const result = await client.acceptInvite(id);
    if (result === false) {
      throw new Error("Lobby is not connected.");
    }
    if (result && result.ok === false) {
      throw new Error(result.error || "The invitation could not be accepted.");
    }
    removeInvite(id);
    renderInvites();
    const roleKind = inviteRoleKind(invite.role);
    const url = roleKind === "seat2" ? controllerSeat2Url(invite.code) : watchTableUrl(invite.code);
    navigateTo(url);
  } catch (error) {
    showToast(`Could not accept invite: ${errorMessage(error)}`, "error");
  }
}

async function declineInviteById(id) {
  const invite = incomingInvites.get(id);
  if (!invite) return;
  if (!client || typeof client.declineInvite !== "function") {
    showToast("Lobby is not connected. Try again in a moment.", "error");
    return;
  }
  try {
    const result = await client.declineInvite(id);
    if (result === false) {
      throw new Error("Lobby is not connected.");
    }
    if (result && result.ok === false) {
      throw new Error(result.error || "The invitation could not be declined.");
    }
    removeInvite(id);
    renderInvites();
    showToast(`Declined invite from ${invite.fromName || "a player"}.`, "info");
  } catch (error) {
    showToast(`Could not decline invite: ${errorMessage(error)}`, "error");
  }
}

function handleInvitePush(invite) {
  addInvite(invite);
  renderInvites();
}

function handleInviteResolved(payload) {
  if (!payload) return;
  const resolved = typeof payload === "object" ? payload : { id: payload };
  const id = text(resolved.id || resolved.inviteId);
  const existing = id ? incomingInvites.get(id) : null;
  if (id) removeInvite(id);
  renderInvites();

  const reason = text(resolved.reason || resolved.status || resolved.resolution).toLowerCase();
  const fromName = existing?.fromName ? existing.fromName : "";
  let message = "";
  const acceptedFlag =
    resolved.accepted === true ? "accepted" : resolved.accepted === false ? "declined" : "";
  if (acceptedFlag && !reason.includes("accept") && !reason.includes("declin")) {
    message = acceptedFlag === "accepted"
      ? (fromName ? `${fromName}'s invitation was accepted.` : "Invitation accepted.")
      : (fromName ? `Invitation from ${fromName} was declined.` : "Invitation declined.");
  } else if (reason.includes("accept")) {
    message = fromName ? `${fromName}'s invitation was accepted.` : "Invitation accepted.";
  } else if (reason.includes("declin") || reason.includes("reject")) {
    message = fromName ? `Invitation from ${fromName} was declined.` : "Invitation declined.";
  } else if (reason.includes("expir")) {
    message = fromName ? `Invitation from ${fromName} expired.` : "Invitation expired.";
  } else if (reason.includes("cancel")) {
    message = fromName ? `Invitation from ${fromName} was cancelled.` : "Invitation cancelled.";
  } else if (existing) {
    message = "Invitation resolved.";
  }
  if (message) showToast(message, reason.includes("error") ? "error" : "info");
}

// ---------------------------------------------------------------------------
// Presence / tables rendering
// ---------------------------------------------------------------------------

function renderPlayers() {
  if (!els.playersPanelList) return;
  const players = getPlayers();
  if (els.playersCount) {
    els.playersCount.textContent = `${players.length} online`;
  }
  const sorted = [...players].sort((a, b) => {
    const selfId = state.identity.playerId;
    const aSelf = a.playerId === selfId ? 0 : 1;
    const bSelf = b.playerId === selfId ? 0 : 1;
    if (aSelf !== bSelf) return aSelf - bSelf;
    const aBusy = isBusyPlayer(a) ? 1 : 0;
    const bBusy = isBusyPlayer(b) ? 1 : 0;
    if (aBusy !== bBusy) return aBusy - bBusy;
    return a.nickname.localeCompare(b.nickname);
  });

  const sig = JSON.stringify([sorted, state.identity.playerId]);
  if (sig === playersSignature) return;
  playersSignature = sig;

  els.playersPanelList.replaceChildren();
  if (sorted.length === 0) {
    if (els.playersEmpty) els.playersEmpty.hidden = false;
    return;
  }
  if (els.playersEmpty) els.playersEmpty.hidden = true;

  for (const player of sorted) {
    const isSelf = player.playerId === state.identity.playerId;
    const presence = presenceInfo(player);
    const li = document.createElement("li");
    li.className = `player-row${isSelf ? " is-self" : ""}`;
    li.dataset.playerId = player.playerId;

    const avatar = document.createElement("span");
    avatar.className = "player-avatar";
    avatar.style.background = player.color;
    avatar.setAttribute("aria-hidden", "true");
    avatar.textContent = initials(player.nickname);

    const copy = document.createElement("div");
    copy.className = "player-copy";

    const nameLine = document.createElement("div");
    nameLine.className = "player-name-line";
    const name = document.createElement("strong");
    name.className = "player-name";
    name.textContent = player.nickname;
    nameLine.append(name);
    if (isSelf) {
      const selfBadge = document.createElement("span");
      selfBadge.className = "you-badge";
      selfBadge.textContent = "You";
      nameLine.append(selfBadge);
    }

    const statusLine = document.createElement("span");
    statusLine.className = "player-presence";
    statusLine.dataset.presence = presence.kind;
    const dot = document.createElement("span");
    dot.className = "presence-dot";
    dot.setAttribute("aria-hidden", "true");
    statusLine.append(dot, document.createTextNode(presence.label));

    copy.append(nameLine, statusLine);
    li.append(avatar, copy);
    els.playersPanelList.append(li);
  }
}

function availableTargetsForTable(table, players) {
  const selfId = state.identity.playerId;
  return players.filter((p) => {
    if (!p.playerId) return false;
    if (p.playerId === selfId) return false;
    if (p.playerId === table.hostPlayerId) return false;
    if (isBusyPlayer(p)) return false;
    return true;
  });
}

function buildTableCard(table, players) {
  const code = text(table.code);
  const title = gameTitle(table.gameId, table.gameTitle);
  const hostName = text(table.hostName, "Host");
  const statusInfo = tableStatusInfo(table);
  const joinable = canJoinTable(table);
  const watchable = canWatchTable(table);
  const watchers = Math.max(0, Number(table.spectatorCount) || 0);

  const card = document.createElement("article");
  card.className = "table-card";
  card.dataset.code = code;
  card.dataset.gameId = text(table.gameId);
  card.dataset.status = statusInfo.kind;

  const head = document.createElement("div");
  head.className = "table-head";

  const titleGroup = document.createElement("div");
  titleGroup.className = "table-title-group";

  const h3 = document.createElement("h3");
  h3.className = "table-title";
  h3.textContent = title;

  const codeBadge = document.createElement("span");
  codeBadge.className = "table-code";
  codeBadge.setAttribute("aria-label", `Room code ${code}`);
  codeBadge.textContent = code || "—";

  titleGroup.append(h3, codeBadge);

  const statusBadge = document.createElement("span");
  statusBadge.className = "status-badge";
  statusBadge.dataset.status = statusInfo.kind;
  statusBadge.textContent = statusInfo.label;

  head.append(titleGroup, statusBadge);

  const meta = document.createElement("div");
  meta.className = "table-meta";

  const hostItem = document.createElement("span");
  hostItem.className = "meta-item";
  const hostLabel = document.createElement("span");
  hostLabel.className = "meta-label";
  hostLabel.textContent = "Host";
  const hostValue = document.createElement("strong");
  hostValue.className = "meta-value";
  hostValue.textContent = hostName;
  hostItem.append(hostLabel, hostValue);

  const modeItem = document.createElement("span");
  modeItem.className = "meta-item meta-mode";
  modeItem.textContent = `${tableModeLabel(table)} · ${seatSummary(table)}`;

  const watchItem = document.createElement("span");
  watchItem.className = "meta-item meta-watchers";
  watchItem.textContent = `${watchers} watching`;

  meta.append(hostItem, modeItem, watchItem);

  const actions = document.createElement("div");
  actions.className = "table-actions";

  if (joinable) {
    const joinBtn = document.createElement("button");
    joinBtn.type = "button";
    joinBtn.className = "btn btn-primary btn-join";
    joinBtn.dataset.action = "join";
    joinBtn.dataset.code = code;
    joinBtn.textContent = "Join 2P";
    joinBtn.setAttribute("aria-label", `Join ${title} as player 2`);
    actions.append(joinBtn);
  }

  if (watchable) {
    const watchBtn = document.createElement("button");
    watchBtn.type = "button";
    watchBtn.className = "btn btn-secondary btn-watch";
    watchBtn.dataset.action = "watch";
    watchBtn.dataset.code = code;
    watchBtn.textContent = "Watch";
    watchBtn.setAttribute("aria-label", `Watch ${title}`);
    actions.append(watchBtn);
  }

  const inviteRow = document.createElement("div");
  inviteRow.className = "invite-row";

  const targets = availableTargetsForTable(table, players);
  if (targets.length > 0) {
    const selectId = `invite-target-${code || Math.random().toString(36).slice(2, 8)}`;
    const label = document.createElement("label");
    label.className = "invite-label";
    label.htmlFor = selectId;
    label.textContent = "Invite";

    const select = document.createElement("select");
    select.id = selectId;
    select.className = "invite-select";
    select.dataset.code = code;
    select.setAttribute("aria-label", `Choose a player to invite to ${title}`);
    const saved = inviteSelections.get(code);
    let foundSaved = false;
    for (const target of targets) {
      const option = document.createElement("option");
      option.value = target.playerId;
      option.textContent = target.nickname;
      if (saved && saved === target.playerId) {
        option.selected = true;
        foundSaved = true;
      }
      select.append(option);
    }
    if (!foundSaved) {
      select.value = targets[0].playerId;
      inviteSelections.set(code, targets[0].playerId);
    }

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "btn btn-small btn-secondary btn-invite-play";
    playBtn.dataset.action = "invite-play";
    playBtn.dataset.code = code;
    playBtn.textContent = "Invite to play";
    if (!joinable) {
      playBtn.disabled = true;
      playBtn.title = "Seat 2 is not available at this table";
    }

    const watchInviteBtn = document.createElement("button");
    watchInviteBtn.type = "button";
    watchInviteBtn.className = "btn btn-small btn-secondary btn-invite-watch";
    watchInviteBtn.dataset.action = "invite-watch";
    watchInviteBtn.dataset.code = code;
    watchInviteBtn.textContent = "Invite to watch";
    if (!watchable) {
      watchInviteBtn.disabled = true;
      watchInviteBtn.title = "Spectators are not allowed at this table";
    }

    inviteRow.append(label, select, playBtn, watchInviteBtn);
  } else {
    const empty = document.createElement("span");
    empty.className = "invite-empty";
    empty.textContent = "No available players to invite";
    inviteRow.append(empty);
  }

  card.append(head, meta, actions, inviteRow);
  return card;
}

function renderTables() {
  const tables = getTables();
  const players = getPlayers();
  const query = state.filter.trim().toLowerCase();

  const filtered = tables.filter((table) => {
    if (!query) return true;
    const haystack = [
      gameTitle(table.gameId, table.gameTitle),
      table.gameId,
      table.hostName,
      table.code,
      table.mode,
      table.status,
    ]
      .map((v) => text(v).toLowerCase())
      .join(" ");
    return haystack.includes(query);
  });

  if (els.tablesCount) {
    els.tablesCount.textContent =
      query && filtered.length !== tables.length
        ? `${filtered.length} of ${tables.length} live`
        : `${tables.length} live`;
  }

  const sig = JSON.stringify([
    filtered,
    players.map((p) => [p.playerId, p.nickname, p.view]),
    state.identity.playerId,
  ]);
  if (sig === tablesSignature) return;
  tablesSignature = sig;

  if (els.tablesList) els.tablesList.replaceChildren();

  if (tables.length === 0) {
    if (els.tablesEmpty) {
      els.tablesEmpty.hidden = false;
      if (els.tablesEmptyText) els.tablesEmptyText.textContent = "No live tables right now.";
    }
    return;
  }

  if (filtered.length === 0) {
    if (els.tablesEmpty) {
      els.tablesEmpty.hidden = false;
      if (els.tablesEmptyText) els.tablesEmptyText.textContent = "No tables match your filter.";
    }
    return;
  }

  if (els.tablesEmpty) els.tablesEmpty.hidden = true;
  if (!els.tablesList) return;
  for (const table of filtered) {
    els.tablesList.append(buildTableCard(table, players));
  }
}

function renderAll() {
  renderIdentity();
  renderStatus();
  renderPlayers();
  renderTables();
  renderInvites();
}

// ---------------------------------------------------------------------------
// Client wiring
// ---------------------------------------------------------------------------

function applyLobbyState(next) {
  if (!next || typeof next !== "object") return;
  lobbyState = {
    ...lobbyState,
    ...next,
    players: Array.isArray(next.players) ? next.players : [],
    tables: Array.isArray(next.tables) ? next.tables : [],
    invites: Array.isArray(next.invites) ? next.invites : lobbyState.invites,
  };

  const connected = Boolean(lobbyState.connected);
  const justConnected = connected && !wasConnected;
  wasConnected = connected;
  if (justConnected) {
    state.lastError = null;
    try {
      client?.setPresence?.({ view: "lobby" });
    } catch {
      // Presence will be retried on the next state update / reconnect.
    }
  }

  syncInvitesFromState(Array.isArray(next.invites) ? next.invites : []);
  renderAll();
}

function pullClientState(fallback) {
  if (suppressClientUpdates) return;
  let snapshot = null;
  try {
    snapshot = client?.getState?.() || null;
  } catch {
    snapshot = null;
  }
  if (!snapshot && fallback && typeof fallback === "object") snapshot = fallback;
  if (snapshot) applyLobbyState(snapshot);
}

function handleClientError(error) {
  if (suppressClientUpdates) return;
  const msg = errorMessage(error) || "Lobby connection error.";
  state.lastError = msg;
  renderStatus();
  showToast(msg, "error");
}

function disposeClient() {
  const current = client;
  client = null;
  wasConnected = false;
  if (!current) return;
  suppressClientUpdates = true;
  try {
    current.close?.();
  } catch {
    // ignore close errors during unload
  } finally {
    suppressClientUpdates = false;
  }
}

function startClient() {
  disposeClient();
  wasConnected = false;
  try {
    client = createLobbyClient({
      identity: state.identity,
      wireUrl: resolveWireUrl(window.location),
      onState: (next) => pullClientState(next),
      onLobby: () => pullClientState(),
      onInvite: (invite) => handleInvitePush(invite),
      onInviteResolved: (info) => handleInviteResolved(info),
      onError: (error) => handleClientError(error),
    });
  } catch (error) {
    handleClientError(error);
    return;
  }
  try {
    client.connect?.();
  } catch (error) {
    handleClientError(error);
  }
  try {
    client.setPresence?.({ view: "lobby" });
  } catch {
    // If the socket is not open yet, the connected transition re-sends presence.
  }
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function safeIdentity() {
  try {
    const identity = getPlayerIdentity();
    if (identity && typeof identity === "object") {
      return {
        playerId: text(identity.playerId, "local-player") || "local-player",
        nickname: text(identity.nickname, "Player") || "Player",
        color: text(identity.color, FALLBACK_COLOR) || FALLBACK_COLOR,
      };
    }
  } catch {
    // fall through
  }
  return { ...state.identity };
}

async function handleNewName() {
  if (typeof refreshNickname !== "function") return;
  if (els.newNameBtn) els.newNameBtn.disabled = true;
  try {
    const updated = await refreshNickname();
    state.identity = {
      ...state.identity,
      ...(updated && typeof updated === "object" ? updated : {}),
    };
    if (!updated || !updated.nickname) state.identity = safeIdentity();
    renderIdentity();
    // Reconnect so the server receives a fresh hello with the new nickname.
    startClient();
    showToast(`Now playing as ${state.identity.nickname}.`, "info");
  } catch (error) {
    showToast(`Could not change name: ${errorMessage(error)}`, "error");
  } finally {
    if (els.newNameBtn) els.newNameBtn.disabled = false;
  }
}

function handleQuickJoin() {
  const tables = getTables();
  const pulse = tables.find((t) => t && t.gameId === "ldl-001" && canJoinTable(t));
  if (pulse) {
    navigateTo(controllerSeat2Url(pulse.code));
    return;
  }
  const watchable = tables.find((t) => canWatchTable(t));
  if (watchable) {
    navigateTo(watchTableUrl(watchable.code));
    return;
  }
  showToast("No open tables right now. Host a game from the Arcade.", "info");
}

async function sendInvite(tableCode, role) {
  const table = getTables().find((t) => text(t.code) === text(tableCode));
  if (!table) {
    showToast("That table is no longer live.", "error");
    return;
  }
  const select = els.tablesList?.querySelector(
    `select.invite-select[data-code="${CSS.escape(tableCode)}"]`,
  );
  const targetId = select ? select.value : inviteSelections.get(tableCode);
  if (!targetId) {
    showToast("Choose a player to invite first.", "info");
    return;
  }
  if (!client || typeof client.invite !== "function") {
    showToast("Lobby is not connected. Try again in a moment.", "error");
    return;
  }
  const target = getPlayers().find((p) => p.playerId === targetId);
  const targetName = target?.nickname || "player";
  try {
    const result = await client.invite(targetId, table.code, role);
    if (result === false) {
      throw new Error("Lobby is not connected.");
    }
    if (result && result.ok === false) {
      throw new Error(result.error || "Invite was rejected.");
    }
    const actionLabel = role === "seat2" ? "play seat 2" : "watch";
    showToast(`Invite sent to ${targetName} (${actionLabel}).`, "success");
  } catch (error) {
    showToast(`Could not send invite: ${errorMessage(error)}`, "error");
  }
}

// ---------------------------------------------------------------------------
// DOM events
// ---------------------------------------------------------------------------

function bindEvents() {
  els.newNameBtn?.addEventListener("click", () => {
    void handleNewName();
  });

  els.quickJoinBtn?.addEventListener("click", handleQuickJoin);

  els.tableFilter?.addEventListener("input", () => {
    state.filter = els.tableFilter.value || "";
    renderTables();
  });

  els.tablesList?.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[data-action]") : null;
    if (!button) return;
    const action = button.dataset.action;
    const code = button.dataset.code || "";
    if (action === "join") {
      navigateTo(controllerSeat2Url(code));
    } else if (action === "watch") {
      navigateTo(watchTableUrl(code));
    } else if (action === "invite-play") {
      void sendInvite(code, "seat2");
    } else if (action === "invite-watch") {
      void sendInvite(code, "watch");
    }
  });

  els.tablesList?.addEventListener("change", (event) => {
    const target = event.target;
    if (target instanceof HTMLSelectElement && target.classList.contains("invite-select")) {
      const code = target.dataset.code || "";
      if (code) inviteSelections.set(code, target.value);
    }
  });

  els.inviteStack?.addEventListener("click", (event) => {
    const button =
      event.target instanceof Element ? event.target.closest("button[data-invite-action]") : null;
    if (!button) return;
    const id = button.dataset.inviteId || "";
    const action = button.dataset.inviteAction;
    if (!id) return;
    if (action === "accept") void acceptInviteById(id);
    else if (action === "decline") void declineInviteById(id);
  });

  window.addEventListener("pagehide", disposeClient);
  window.addEventListener("beforeunload", disposeClient);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted && !client) startClient();
  });
}

// ---------------------------------------------------------------------------
// Test hook
// ---------------------------------------------------------------------------

function testState() {
  const invites = [...incomingInvites.values()];
  return {
    identity: { ...state.identity },
    connected: Boolean(lobbyState?.connected),
    status: lobbyState?.status || state.status,
    you: lobbyState?.you ? { ...lobbyState.you } : null,
    players: getPlayers(),
    tables: getTables().map((t) => ({ ...t })),
    invites: invites.map((inv) => ({ ...inv })),
    incomingInvites: invites.map((inv) => ({ ...inv })),
    lastNotification: state.lastNotice ? { ...state.lastNotice } : null,
    lastNavigation: state.lastNavigation,
    lastError: state.lastError,
    error: errorMessage(lobbyState?.error) || state.lastError || null,
    ui: {
      statusText: els.statusText?.textContent || "",
      statusState: els.statusPill?.dataset.state || "",
      identityName: els.identityName?.textContent || "",
      tablesCount: els.tablesCount?.textContent || "",
      playersCount: els.playersCount?.textContent || "",
      inviteCount: invites.length,
      errorVisible: Boolean(els.errorBanner && !els.errorBanner.hidden),
      toastVisible: Boolean(els.toast && !els.toast.hidden),
    },
  };
}

function installTestHook() {
  const hook = {
    getState: testState,
    getLobbyState() {
      try {
        return client?.getState?.() || null;
      } catch {
        return null;
      }
    },
  };
  Object.defineProperty(hook, "client", {
    enumerable: true,
    get() {
      return client;
    },
  });
  window.__LOBBY_TEST__ = hook;
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

function init() {
  state.identity = safeIdentity();
  installTestHook();
  bindEvents();
  renderAll();
  startClient();

  // Fallback poll-free sync: if the client exposes an immediate snapshot, read it.
  pullClientState();
}

init();
