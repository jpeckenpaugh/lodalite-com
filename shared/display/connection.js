// Display side of the Lodalite wire protocol: creates a pairing session,
// attaches the display WebSocket, validates server frames, answers pings
// immediately, and reports display FPS while a controller is attached.
import { PAIRING_TTL_MS, resolveControllerUrl, resolveWireUrl } from "../protocol.js";

function resolveEndpoints(wireUrl) {
  const base = String(wireUrl || "").trim().replace(/\/+$/, "");
  const parsed = new URL(base);
  if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    throw new Error("Wire URL must use ws:// or wss://");
  }
  const httpProtocol = parsed.protocol === "wss:" ? "https:" : "http:";
  const pathname = parsed.pathname.replace(/\/+$/, "");
  return {
    wsBase: base,
    httpBase: `${httpProtocol}//${parsed.host}${pathname}`,
  };
}

function safeControllerBase() {
  try {
    return resolveControllerUrl();
  } catch {
    return "";
  }
}

function controllerUrlFor(base, code, gameId) {
  if (!code) return "";
  try {
    const url = new URL(base, window.location.href);
    url.searchParams.set("code", code);
    if (gameId) url.searchParams.set("game", gameId);
    return url.toString();
  } catch {
    const separator = String(base).includes("?") ? "&" : "?";
    const gamePart = gameId ? `&game=${encodeURIComponent(gameId)}` : "";
    return `${base}${separator}code=${encodeURIComponent(code)}${gamePart}`;
  }
}

function friendlyError(error) {
  const message = error && typeof error.message === "string" ? error.message : "";
  if (!message) return "Could not start pairing";
  return message;
}

export function createDisplayConnection({ gameId = "game-pending", ...callbacks } = {}) {
  const state = {
    gameId,
    phase: "idle", // idle | creating | waiting | connected | disconnected | expired | error
    code: "",
    expiresAt: 0,
    displayToken: "",
    everPaired: false,
    paired: false,
    controllerConnected: false,
    seat2Connected: false,
    room: null,
    roomConfig: { maxControllers: 1, gameId, allowSpectators: false },
    lastError: "",
  };

  let generation = 0;
  let socket = null;
  let fetchAbort = null;
  let expiryTimer = null;
  let lastMessageAt = 0;
  let roomConfig = null;
  let lastRoomConfigSent = "";

  function snapshot() {
    const controllerBase = safeControllerBase();
    return {
      ...state,
      controllerBase,
      controllerUrl: controllerUrlFor(controllerBase, state.code, gameId),
      socketOpen: Boolean(socket && socket.readyState === WebSocket.OPEN),
      lastMessageAt,
    };
  }

  function emit() {
    try {
      callbacks.onStateChange?.(snapshot());
    } catch (error) {
      console.error("[lodalite] connection state listener failed", error);
    }
  }

  function sendObject(message) {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  function sendRoomConfigNow({ force = false } = {}) {
    if (!roomConfig) return false;
    const payload = {
      type: "room-config",
      maxControllers: roomConfig.maxControllers,
      gameId: roomConfig.gameId,
      allowSpectators: roomConfig.allowSpectators,
    };
    const encoded = JSON.stringify(payload);
    if (!force && encoded === lastRoomConfigSent) return false;
    if (sendObject(payload)) {
      lastRoomConfigSent = encoded;
      return true;
    }
    return false;
  }

  function setRoomConfig(next = {}) {
    if (!next || typeof next !== "object") return false;
    if (!roomConfig) {
      roomConfig = { maxControllers: 1, gameId, allowSpectators: false };
    }
    if (next.maxControllers === 1 || next.maxControllers === 2) {
      roomConfig.maxControllers = next.maxControllers;
    }
    if (typeof next.gameId === "string" && next.gameId) {
      roomConfig.gameId = next.gameId;
    }
    if (typeof next.allowSpectators === "boolean") {
      roomConfig.allowSpectators = next.allowSpectators;
    }
    state.roomConfig = { ...roomConfig };
    return sendRoomConfigNow();
  }

  function clearExpiryTimer() {
    if (expiryTimer) {
      clearTimeout(expiryTimer);
      expiryTimer = null;
    }
  }

  function detachAndCloseSocket(target) {
    if (!target) return;
    target.onopen = null;
    target.onmessage = null;
    target.onerror = null;
    target.onclose = null;
    try {
      if (target.readyState === WebSocket.CONNECTING || target.readyState === WebSocket.OPEN) {
        target.close(1000, "client closing");
      }
    } catch {
      // Ignore close errors on a socket that never opened.
    }
  }

  function cleanupActive() {
    clearExpiryTimer();
    lastRoomConfigSent = "";
    if (fetchAbort) {
      try {
        fetchAbort.abort();
      } catch {
        // Ignore.
      }
      fetchAbort = null;
    }
    if (socket) {
      const previous = socket;
      socket = null;
      detachAndCloseSocket(previous);
    }
  }

  function scheduleExpiry(forGeneration) {
    clearExpiryTimer();
    if (!state.expiresAt) return;
    const delay = Math.max(0, state.expiresAt - Date.now());
    expiryTimer = setTimeout(() => {
      expiryTimer = null;
      if (forGeneration !== generation) return;
      if (state.phase !== "waiting") return;
      state.phase = "expired";
      state.lastError = "Pairing code expired";
      const oldSocket = socket;
      socket = null;
      detachAndCloseSocket(oldSocket);
      emit();
    }, delay + 10);
  }

  function openDisplaySocket(forGeneration, endpoints) {
    let url;
    try {
      url = new URL(`${endpoints.wsBase}/ws/display`);
      url.searchParams.set("code", state.code);
      url.searchParams.set("token", state.displayToken);
    } catch {
      fail(forGeneration, "Invalid wire URL");
      return;
    }

    let nextSocket;
    try {
      nextSocket = new WebSocket(url.toString());
    } catch {
      fail(forGeneration, "Could not open the connection");
      return;
    }
    socket = nextSocket;

    nextSocket.onopen = () => {
      if (forGeneration !== generation || socket !== nextSocket) return;
      lastRoomConfigSent = "";
      if (roomConfig) sendRoomConfigNow({ force: true });
      emit();
    };
    nextSocket.onmessage = (event) => {
      if (forGeneration !== generation || socket !== nextSocket) return;
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        return;
      }
      handleServerMessage(forGeneration, message);
    };
    nextSocket.onerror = () => {
      if (forGeneration !== generation || socket !== nextSocket) return;
      if (!state.lastError) state.lastError = "Connection error";
    };
    nextSocket.onclose = (event) => {
      if (forGeneration !== generation || socket !== nextSocket) return;
      socket = null;
      handleSocketClose(forGeneration, event);
    };
  }

  function handleServerMessage(forGeneration, message) {
    if (forGeneration !== generation) return;
    if (!message || typeof message !== "object" || typeof message.type !== "string") return;

    switch (message.type) {
      case "waiting": {
        if (typeof message.code === "string" && message.code) state.code = message.code;
        if (Number.isFinite(Number(message.expiresAt)) && Number(message.expiresAt) > 0) {
          state.expiresAt = Number(message.expiresAt);
          scheduleExpiry(forGeneration);
        }
        emit();
        break;
      }
      case "room": {
        if (!message.you || !Array.isArray(message.participants)) break;
        const participants = message.participants
          .filter((p) => p && typeof p.id === "string" && typeof p.role === "string")
          .map((p) => ({
            id: p.id,
            role: p.role,
            seat: p.seat === 1 || p.seat === 2 ? p.seat : null,
          }));
        state.room = {
          you: {
            id: typeof message.you.id === "string" ? message.you.id : "display",
            role: typeof message.you.role === "string" ? message.you.role : "display",
            seat: message.you.seat === 1 || message.you.seat === 2 ? message.you.seat : null,
          },
          participants,
          maxParticipants: Number.isFinite(Number(message.maxParticipants)) ? Number(message.maxParticipants) : 14,
          maxControllers: Number(message.maxControllers) === 2 ? 2 : 1,
          gameId: typeof message.gameId === "string" ? message.gameId : state.roomConfig.gameId,
        };
        state.seat2Connected = participants.some((p) => p.role === "controller" && p.seat === 2);
        lastMessageAt = Date.now();
        try {
          callbacks.onRoom?.({ ...state.room, participants: participants.map((p) => ({ ...p })) });
        } catch (error) {
          console.error("[lodalite] room listener failed", error);
        }
        emit();
        break;
      }
      case "signal": {
        if (typeof message.from !== "string" || !message.from) return;
        if (!message.data || typeof message.data !== "object" || Array.isArray(message.data)) return;
        lastMessageAt = Date.now();
        try {
          callbacks.onSignal?.({ from: message.from, data: message.data });
        } catch (error) {
          console.error("[lodalite] signal listener failed", error);
        }
        break;
      }
      case "controllerConnected": {
        if (message.seat === 2) {
          state.seat2Connected = true;
          lastMessageAt = Date.now();
          try {
            callbacks.onSeat2Connected?.({ resumed: message.resumed === true });
          } catch (error) {
            console.error("[lodalite] seat 2 connected listener failed", error);
          }
          emit();
          break;
        }
        state.everPaired = true;
        state.paired = true;
        state.controllerConnected = true;
        state.phase = "connected";
        state.lastError = "";
        lastMessageAt = Date.now();
        clearExpiryTimer();
        const resumed = message.resumed === true;
        try {
          if (resumed) callbacks.onControllerReconnected?.({ resumed: true });
          else callbacks.onControllerConnected?.({ resumed: false });
        } catch (error) {
          console.error("[lodalite] controller connected listener failed", error);
        }
        emit();
        break;
      }
      case "controllerReconnected": {
        if (message.seat === 2) {
          state.seat2Connected = true;
          lastMessageAt = Date.now();
          try {
            callbacks.onSeat2Connected?.({ resumed: true });
          } catch (error) {
            console.error("[lodalite] seat 2 reconnect listener failed", error);
          }
          emit();
          break;
        }
        state.everPaired = true;
        state.paired = true;
        state.controllerConnected = true;
        state.phase = "connected";
        state.lastError = "";
        lastMessageAt = Date.now();
        clearExpiryTimer();
        try {
          callbacks.onControllerReconnected?.({ resumed: true });
        } catch (error) {
          console.error("[lodalite] controller reconnect listener failed", error);
        }
        emit();
        break;
      }
      case "controllerDisconnected": {
        if (message.seat === 2) {
          state.seat2Connected = false;
          lastMessageAt = Date.now();
          try {
            callbacks.onSeat2Disconnected?.();
          } catch (error) {
            console.error("[lodalite] seat 2 disconnect listener failed", error);
          }
          emit();
          break;
        }
        if (!state.everPaired) break;
        state.controllerConnected = false;
        state.paired = true;
        state.phase = "disconnected";
        try {
          callbacks.onControllerDisconnected?.({ reason: "controller" });
        } catch (error) {
          console.error("[lodalite] controller disconnected listener failed", error);
        }
        emit();
        break;
      }
      case "input": {
        if (!Number.isInteger(message.seq) || !Number.isInteger(message.buttons)) return;
        lastMessageAt = Date.now();
        const inputSeat = message.seat === 2 ? 2 : 1;
        try {
          if (inputSeat === 2) {
            callbacks.onInput?.({ seq: message.seq, buttons: message.buttons, seat: 2 });
          } else {
            callbacks.onInput?.({ seq: message.seq, buttons: message.buttons });
          }
        } catch (error) {
          console.error("[lodalite] input listener failed", error);
        }
        break;
      }
      case "home": {
        lastMessageAt = Date.now();
        try {
          if (message.seat === 2) callbacks.onHome?.({ seat: 2 });
          else callbacks.onHome?.();
        } catch (error) {
          console.error("[lodalite] home listener failed", error);
        }
        break;
      }
      case "ping": {
        if (typeof message.id !== "number" || !Number.isFinite(message.id)) return;
        if (typeof message.t0 !== "number" || !Number.isFinite(message.t0)) return;
        lastMessageAt = Date.now();
        sendObject({ type: "pong", id: message.id, t0: message.t0 });
        try {
          if (message.seat === 2) callbacks.onPing?.({ id: message.id, t0: message.t0, seat: 2 });
          else callbacks.onPing?.({ id: message.id, t0: message.t0 });
        } catch (error) {
          console.error("[lodalite] ping listener failed", error);
        }
        break;
      }
      default:
        break;
    }
  }

  function handleSocketClose(forGeneration, event) {
    if (forGeneration !== generation) return;
    clearExpiryTimer();
    if (state.phase === "expired") return; // Already surfaced by the expiry timer.

    const wasPaired = state.everPaired || state.paired || state.controllerConnected;
    const closeCode = event && typeof event.code === "number" ? event.code : 0;

    state.seat2Connected = false;
    state.room = null;
    if (wasPaired) {
      state.paired = false;
      state.controllerConnected = false;
      state.phase = "disconnected";
      state.lastError = `Connection closed${closeCode ? ` (${closeCode})` : ""}`;
      const snap = snapshot();
      try {
        callbacks.onSocketClosed?.(event, snap);
      } catch (error) {
        console.error("[lodalite] socket close listener failed", error);
      }
      emit();
      return;
    }

    if (closeCode === 4001 || closeCode === 4004) {
      state.phase = "expired";
      state.lastError = "Pairing code expired or session not found";
    } else {
      state.phase = "error";
      state.lastError = state.lastError || `Connection closed${closeCode ? ` (${closeCode})` : ""}`;
    }
    const snap = snapshot();
    try {
      callbacks.onSocketClosed?.(event, snap);
    } catch (error) {
      console.error("[lodalite] socket close listener failed", error);
    }
    emit();
  }

  function fail(forGeneration, message) {
    if (forGeneration !== generation) return;
    clearExpiryTimer();
    state.phase = "error";
    state.lastError = message || "Connection error";
    emit();
  }

  function connect() {
    const hadController = state.controllerConnected || state.paired;
    generation += 1;
    const forGeneration = generation;
    cleanupActive();
    state.phase = "creating";
    state.code = "";
    state.expiresAt = 0;
    state.displayToken = "";
    state.everPaired = false;
    state.paired = false;
    state.controllerConnected = false;
    state.seat2Connected = false;
    state.room = null;
    state.lastError = "";
    lastMessageAt = 0;
    if (hadController) {
      try {
        callbacks.onControllerDisconnected?.({ reason: "replaced" });
      } catch (error) {
        console.error("[lodalite] controller replacement listener failed", error);
      }
    }
    emit();

    let endpoints;
    try {
      endpoints = resolveEndpoints(resolveWireUrl());
    } catch {
      fail(forGeneration, "Invalid wire URL");
      return;
    }

    const controller = new AbortController();
    fetchAbort = controller;
    fetch(`${endpoints.httpBase}/api/session`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ game: gameId }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (forGeneration !== generation) return null;
        if (!response.ok) {
          throw new Error(`Session request failed (${response.status})`);
        }
        const data = await response.json();
        if (forGeneration !== generation) return null;
        if (!data || typeof data !== "object") throw new Error("Invalid session response");
        if (typeof data.code !== "string" || !data.code) throw new Error("Invalid pairing code from server");
        if (typeof data.displayToken !== "string" || !data.displayToken) {
          throw new Error("Missing display token from server");
        }
        return data;
      })
      .then((data) => {
        if (!data || forGeneration !== generation) return;
        fetchAbort = null;
        state.code = data.code;
        const expiresAt = Number(data.expiresAt);
        state.expiresAt = Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : Date.now() + PAIRING_TTL_MS;
        state.displayToken = data.displayToken;
        state.phase = "waiting";
        emit();
        scheduleExpiry(forGeneration);
        openDisplaySocket(forGeneration, endpoints);
      })
      .catch((error) => {
        if (forGeneration !== generation) return;
        if (error && error.name === "AbortError") return;
        fail(forGeneration, friendlyError(error));
      });
  }

  function cancel() {
    generation += 1;
    cleanupActive();
    state.phase = "idle";
    state.code = "";
    state.expiresAt = 0;
    state.displayToken = "";
    state.everPaired = false;
    state.paired = false;
    state.controllerConnected = false;
    state.seat2Connected = false;
    state.room = null;
    state.lastError = "";
    lastMessageAt = 0;
    emit();
  }

  function sendDisplayStatus(fps) {
    if (typeof fps !== "number" || !Number.isFinite(fps) || fps < 0) return false;
    const snap = snapshot();
    if (!snap.socketOpen || snap.phase !== "connected" || !snap.controllerConnected) return false;
    return sendObject({ type: "displayStatus", fps: Math.round(fps * 10) / 10 });
  }

  return {
    connect,
    cancel,
    getSnapshot: snapshot,
    sendDisplayStatus,
    send: sendObject,
    setRoomConfig,
  };
}
