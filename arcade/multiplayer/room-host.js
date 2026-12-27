// Compact in-game Room / invite panel for the display: room code, spectator
// invite link (/watch/), optional seat-2 invite link (Pulse Court / ldl-001),
// live participant/spectator counts, copy buttons and a small QR code.
import { createQrSvg } from "../../shared/display/qr.js";
import { resolveControllerUrl } from "../../shared/protocol.js";

function copyText(text, inputEl) {
  if (!text) return Promise.resolve(false);
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      return Promise.resolve(navigator.clipboard.writeText(text))
        .then(() => true)
        .catch(() => fallbackCopy(inputEl, text));
    }
  } catch {
    // Fall through to selection copy.
  }
  return Promise.resolve(fallbackCopy(inputEl, text));
}

function fallbackCopy(inputEl, text) {
  try {
    if (inputEl && typeof inputEl.select === "function") {
      inputEl.focus({ preventScroll: true });
      inputEl.select();
      inputEl.setSelectionRange?.(0, text.length);
    }
    if (typeof document !== "undefined" && typeof document.execCommand === "function") {
      return document.execCommand("copy");
    }
  } catch {
    // Clipboard is best-effort.
  }
  return false;
}

function wireOverride() {
  try {
    const raw = new URLSearchParams(window.location.search).get("wire");
    return raw && raw.trim() ? raw.trim() : "";
  } catch {
    return "";
  }
}

function buildWatchUrl(code) {
  if (!code) return "";
  try {
    const url = new URL("/watch/", window.location.origin);
    url.searchParams.set("code", code);
    const wire = wireOverride();
    if (wire) url.searchParams.set("wire", wire);
    return url.toString();
  } catch {
    const wire = wireOverride();
    return `/watch/?code=${encodeURIComponent(code)}${wire ? `&wire=${encodeURIComponent(wire)}` : ""}`;
  }
}

function buildP2Url(code, controllerBase) {
  if (!code) return "";
  let base = controllerBase;
  if (!base) {
    try {
      base = resolveControllerUrl();
    } catch {
      base = "";
    }
  }
  if (!base) base = "/controller/";
  try {
    const url = new URL(base, window.location.href);
    url.searchParams.set("code", code);
    url.searchParams.set("seat", "2");
    const wire = wireOverride();
    if (wire) url.searchParams.set("wire", wire);
    return url.toString();
  } catch {
    const wire = wireOverride();
    return `/controller/?code=${encodeURIComponent(code)}&seat=2${wire ? `&wire=${encodeURIComponent(wire)}` : ""}`;
  }
}

function setText(el, text) {
  if (!el) return;
  const value = String(text ?? "");
  if (el.textContent !== value) el.textContent = value;
}

function setInputValue(el, value) {
  if (!el) return;
  if (el.value !== value) el.value = value;
}

export function createRoomHost({
  onNeedPair = null,
  onEnsureSession = null,
  onListChange = null,
} = {}) {
  const button = typeof document !== "undefined" ? document.getElementById("game-room-btn") : null;
  const badge = typeof document !== "undefined" ? document.getElementById("room-count-badge") : null;
  const panel = typeof document !== "undefined" ? document.getElementById("room-panel") : null;
  const closeBtn = typeof document !== "undefined" ? document.getElementById("room-close-btn") : null;
  const statusEl = typeof document !== "undefined" ? document.getElementById("room-status") : null;
  const codeEl = typeof document !== "undefined" ? document.getElementById("room-code") : null;
  const copyCodeBtn = typeof document !== "undefined" ? document.getElementById("room-copy-code") : null;
  const countEl = typeof document !== "undefined" ? document.getElementById("room-counts") : null;
  const watchInput = typeof document !== "undefined" ? document.getElementById("room-watch-url") : null;
  const copyWatchBtn = typeof document !== "undefined" ? document.getElementById("room-copy-watch") : null;
  const p2Row = typeof document !== "undefined" ? document.getElementById("room-p2-row") : null;
  const p2Input = typeof document !== "undefined" ? document.getElementById("room-p2-url") : null;
  const copyP2Btn = typeof document !== "undefined" ? document.getElementById("room-copy-p2") : null;
  const qrEl = typeof document !== "undefined" ? document.getElementById("room-qr") : null;
  const hintEl = typeof document !== "undefined" ? document.getElementById("room-hint") : null;
  const lobbyStatusEl =
    typeof document !== "undefined" ? document.getElementById("room-lobby-status") : null;
  const listToggleEl =
    typeof document !== "undefined" ? document.getElementById("room-list-toggle") : null;

  let open = false;
  let lastWatchUrl = "";
  let lastRenderedQrUrl = "";
  let copyResetTimer = null;

  function setCopyFeedback(btn, ok) {
    if (!btn) return;
    const original = btn.dataset.label || btn.textContent || "Copy";
    btn.dataset.label = original;
    btn.textContent = ok ? "Copied" : "Select";
    if (copyResetTimer) clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      copyResetTimer = null;
      if (btn.textContent === "Copied" || btn.textContent === "Select") {
        btn.textContent = original;
      }
    }, 1400);
  }

  function setOpen(next) {
    open = Boolean(next);
    if (!panel) return;
    panel.hidden = !open;
    if (button) button.setAttribute("aria-expanded", open ? "true" : "false");
  }

  if (button) {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      button.blur?.();
      const code = state.lastCode || "";
      if (!code) {
        if (typeof onEnsureSession === "function") {
          if (!open) {
            onEnsureSession();
            setOpen(true);
          } else {
            setOpen(false);
          }
          return;
        }
        if (typeof onNeedPair === "function" && !open) {
          onNeedPair();
          return;
        }
      }
      setOpen(!open);
      if (open) state.updateLast?.();
    });
  }
  if (closeBtn) {
    closeBtn.addEventListener("click", (event) => {
      event.preventDefault();
      closeBtn.blur?.();
      setOpen(false);
    });
  }
  if (listToggleEl) {
    listToggleEl.addEventListener("change", () => {
      const next = Boolean(listToggleEl.checked);
      try {
        onListChange?.(next);
      } catch {
        // Listing toggle is best-effort.
      }
    });
  }
  if (copyCodeBtn) {
    copyCodeBtn.addEventListener("click", (event) => {
      event.preventDefault();
      copyCodeBtn.blur?.();
      const code = codeEl?.textContent || "";
      if (!code || code === "—") return;
      copyText(code, null).then((ok) => setCopyFeedback(copyCodeBtn, ok));
    });
  }
  if (copyWatchBtn) {
    copyWatchBtn.addEventListener("click", (event) => {
      event.preventDefault();
      copyWatchBtn.blur?.();
      const url = watchInput?.value || "";
      if (!url) return;
      copyText(url, watchInput).then((ok) => setCopyFeedback(copyWatchBtn, ok));
    });
  }
  if (copyP2Btn) {
    copyP2Btn.addEventListener("click", (event) => {
      event.preventDefault();
      copyP2Btn.blur?.();
      const url = p2Input?.value || "";
      if (!url) return;
      copyText(url, p2Input).then((ok) => setCopyFeedback(copyP2Btn, ok));
    });
  }

  const state = {
    lastGameId: null,
    lastCode: "",
    lastControllerBase: "",
    lastWatchUrl: "",
    lastP2Url: "",
    lastPanelOpen: false,
    updateLast: null,
  };

  function update({
    connection = null,
    room = null,
    gameId = null,
    view = "library",
    p2p = null,
    lobby = null,
    listInLobby = true,
  } = {}) {
    if (!panel) return;
    const snap = connection || null;
    const code = snap && typeof snap.code === "string" ? snap.code : "";
    const controllerBase = snap && typeof snap.controllerBase === "string" ? snap.controllerBase : "";
    const effectiveRoom = room || (snap && snap.room) || null;
    const participants = effectiveRoom && Array.isArray(effectiveRoom.participants) ? effectiveRoom.participants : [];
    const spectators = participants.filter((p) => p && p.role === "spectator").length;
    const controllers = participants.filter((p) => p && p.role === "controller").length;
    const total = participants.length;
    const maxParticipants = effectiveRoom?.maxParticipants || 14;
    const isGameView = view === "game";
    const p2Supported = isGameView && gameId === "ldl-001";
    const seat2InRoom = participants.some((p) => p && p.role === "controller" && p.seat === 2);
    const seat2Connected = Boolean(
      seat2InRoom || snap?.seat2Connected || (p2p && p2p.controllers && p2p.controllers.p2 && p2p.controllers.p2.open),
    );
    const lobbyConnected = Boolean(lobby && lobby.connected);
    const lobbyAvailable = lobby ? lobby.available !== false : false;
    const listed = Boolean(lobby && lobby.listed);
    const publicListing = lobby && typeof lobby.public === "boolean" ? lobby.public : Boolean(listInLobby);

    const watchUrl = buildWatchUrl(code);
    const p2Url = p2Supported ? buildP2Url(code, controllerBase) : "";

    setText(codeEl, code || "—");
    setInputValue(watchInput, watchUrl);
    setInputValue(p2Input, p2Url);
    if (p2Row) p2Row.hidden = !p2Supported;
    if (countEl) {
      const parts = [];
      if (participants.length > 0) {
        parts.push(`Spectators ${spectators}`);
        parts.push(`Participants ${total}/${maxParticipants}`);
        if (controllers > 0) parts.push(`Controllers ${controllers}`);
      } else {
        parts.push("No participants yet");
      }
      if (p2Supported) parts.push(seat2Connected ? "Player 2 connected" : "Player 2 open");
      const treeOpen = p2p && p2p.treeLinks
        ? Object.values(p2p.treeLinks).filter((entry) => entry && entry.open).length
        : 0;
      if (spectators > 0) parts.push(`Tree links ${treeOpen}`);
      setText(countEl, parts.join(" · "));
    }
    if (badge) {
      const badgeText = participants.length > 0
        ? String(Math.max(spectators, 0) || total)
        : "";
      setText(badge, badgeText);
      badge.hidden = badgeText === "";
    }
    if (statusEl) {
      const phase = snap?.phase || "";
      if (!code) {
        if (phase === "creating") setText(statusEl, "Creating room…");
        else if (phase === "error") setText(statusEl, "Could not create room — click Room to retry");
        else if (phase === "expired") setText(statusEl, "Room expired — click Room to host again");
        else setText(statusEl, "Not hosting — click Room to go live");
      } else if (phase === "waiting") setText(statusEl, "Room live — waiting for controller");
      else if (phase === "connected" || phase === "disconnected") setText(statusEl, "Room live");
      else if (phase === "expired") setText(statusEl, "Code expired — click Room to host again");
      else if (phase === "creating") setText(statusEl, "Creating room…");
      else setText(statusEl, phase ? String(phase) : "Room live");
    }
    if (listToggleEl) {
      listToggleEl.disabled = !isGameView;
      if (listToggleEl.checked !== publicListing) listToggleEl.checked = publicListing;
    }
    if (panel) {
      panel.dataset.listed = listed ? "true" : "false";
      panel.dataset.lobby = lobbyConnected ? "online" : lobbyAvailable ? "connecting" : "unavailable";
    }
    if (lobbyStatusEl) {
      let stateName = "connecting";
      let text = "Connecting to Arcade Lobby…";
      if (!lobbyAvailable && !lobbyConnected) {
        stateName = "unavailable";
        text = "Arcade Lobby unavailable — direct links still work";
      } else if (!lobbyConnected) {
        stateName = "connecting";
        text = "Arcade Lobby connecting…";
      } else if (listed) {
        stateName = "listed";
        const counts = [];
        if (Number(lobby?.playerCount) > 0) counts.push(`${Number(lobby.playerCount)} online`);
        if (Number(lobby?.tableCount) > 0) {
          counts.push(`${Number(lobby.tableCount)} table${Number(lobby.tableCount) === 1 ? "" : "s"}`);
        }
        text = `Listed in Arcade Lobby${counts.length ? ` · ${counts.join(" · ")}` : ""}`;
      } else if (!publicListing) {
        stateName = "private";
        text = "Not listed — private (links still work)";
      } else if (code && isGameView) {
        stateName = "listing";
        text = "Listing in Arcade Lobby…";
      } else {
        stateName = "connected";
        text = "Connected to Arcade Lobby — start a game to list it";
      }
      lobbyStatusEl.dataset.state = stateName;
      setText(lobbyStatusEl, text);
    }
    if (hintEl) {
      let hint;
      if (!code) {
        hint = "Click Room to create a room and list it in the Arcade Lobby. Direct links are fallback.";
      } else if (listed) {
        hint = p2Supported
          ? "Players can join seat 2 or watch from the Arcade Lobby. Fallback links below still work."
          : "Spectators can watch from the Arcade Lobby. Fallback links below still work.";
      } else if (!publicListing) {
        hint = "Not listed in the Arcade Lobby. Turn listing on, or share the fallback links below.";
      } else if (!lobbyConnected) {
        hint = "Arcade Lobby offline — share the fallback links below to invite directly.";
      } else {
        hint = "Preparing this table for the Arcade Lobby. Fallback links below still work.";
      }
      setText(hintEl, hint);
    }
    if (qrEl) {
      if (!code || !watchUrl) {
        if (lastRenderedQrUrl) {
          qrEl.innerHTML = "";
          lastRenderedQrUrl = "";
        }
      } else if (watchUrl !== lastRenderedQrUrl) {
        lastRenderedQrUrl = watchUrl;
        try {
          qrEl.innerHTML = createQrSvg(watchUrl, {
            margin: 1,
            errorCorrectionLevel: "M",
            label: "Spectator invite QR code",
          });
        } catch {
          qrEl.innerHTML = '<div class="room-qr-fallback">QR unavailable</div>';
        }
      }
    }

    state.lastGameId = gameId;
    state.lastCode = code;
    state.lastControllerBase = controllerBase;
    state.lastWatchUrl = watchUrl;
    state.lastP2Url = p2Url;
    if (!isGameView && open) setOpen(false);
    if (button) {
      const label = !code
        ? "Room — host and list in Arcade Lobby"
        : `Room ${code}${listed ? " — listed in Arcade Lobby" : ""}${spectators ? ` — ${spectators} spectator${spectators === 1 ? "" : "s"}` : ""}`;
      if (button.getAttribute("aria-label") !== label) {
        button.setAttribute("aria-label", label);
        button.title = label;
      }
    }
  }

  state.updateLast = () => {
    // Trigger a repaint using the last values on next open.
    if (open && lastWatchUrl !== lastRenderedQrUrl && qrEl) {
      try {
        qrEl.innerHTML = createQrSvg(lastWatchUrl, {
          margin: 1,
          errorCorrectionLevel: "M",
          label: "Spectator invite QR code",
        });
        lastRenderedQrUrl = lastWatchUrl;
      } catch {
        // Ignore QR errors.
      }
    }
  };

  return {
    update,
    setOpen,
    isOpen: () => open,
    getInvites() {
      return {
        code: state.lastCode,
        watchUrl: state.lastWatchUrl,
        p2Url: state.lastP2Url,
      };
    },
  };
}
