// Browser WebRTC DataChannel transport + relay-compatible transport wrapper for
// Retro Arcade multiplayer. Dependency-free ES module. Signaling is injected by
// the caller; this module never touches the Worker, DOM, or timers at import
// time. Node can syntax-check/import it (no RTCPeerConnection needed until a
// link is actually created).

export const DEFAULT_ICE_SERVERS = Object.freeze([
  Object.freeze({ urls: "stun:stun.l.google.com:19302" }),
]);

export const DEFAULT_P2P_OPTIONS = Object.freeze({
  connectTimeoutMs: 12000,
  pingIntervalMs: 2000,
  rttTimeoutMs: 5000,
  maxBufferedBytes: 256 * 1024,
  queueLimit: 256,
  disconnectGraceMs: 3000,
  label: "arcade-data",
});

// Internal control messages are JSON objects carrying this marker and are never
// delivered to the application onMessage handler.
const CONTROL_MARKER = "__arcadeP2P";
const CONTROL_VERSION = 1;

/**
 * Common transport shape shared by createPeerLink (kind "p2p") and
 * createRelayTransport (kind "relay"):
 *
 *   {
 *     kind: "p2p" | "relay",
 *     onMessage: (message, meta) => void,
 *     send(data): boolean,            // object -> JSON, binary -> bytes
 *     sendJSON(obj): boolean,
 *     sendBinary(Uint8Array|ArrayBuffer): boolean,
 *     close(reason?): void,
 *     isOpen(): boolean,
 *     getState(): string,
 *     getMetrics(): object,
 *     handleIncoming(data, meta?): void,
 *   }
 *
 * Shell code can therefore swap a P2P link for a Worker relay transport (or a
 * per-edge fallback) without changing its message handling.
 */
export function parseIncomingMessage(data) {
  if (typeof data === "string") {
    try {
      const parsed = JSON.parse(data);
      return parsed;
    } catch {
      return data;
    }
  }
  if (data instanceof ArrayBuffer) return new Uint8Array(data.slice(0));
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
  }
  return data;
}

function isControlMessage(message) {
  return (
    message &&
    typeof message === "object" &&
    !(message instanceof Uint8Array) &&
    message[CONTROL_MARKER] === CONTROL_VERSION
  );
}

function normalizeOutgoing(data) {
  if (data == null) return null;
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) {
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  }
  if (typeof data === "string") return data;
  if (typeof data === "object") return JSON.stringify(data);
  return String(data);
}

function assertCallback(value, name) {
  if (value == null) return null;
  if (typeof value !== "function") throw new TypeError(`${name} must be a function`);
  return value;
}

function safeCall(fn, ...args) {
  if (typeof fn !== "function") return undefined;
  try {
    return fn(...args);
  } catch (error) {
    // Never let application callbacks break transport cleanup.
    if (typeof console !== "undefined" && console.error) {
      console.error("[arcade p2p] callback failed", error);
    }
    return undefined;
  }
}

// ---------------------------------------------------------------------------
// Relay-compatible transport wrapper
// ---------------------------------------------------------------------------

export function createRelayTransport({
  send,
  close,
  onMessage = null,
  onOpen = null,
  onClose = null,
  onState = null,
  isOpen: isOpenFn = null,
  getMetrics: getMetricsFn = null,
  initiallyOpen = true,
  label = "relay",
} = {}) {
  if (typeof send !== "function") throw new TypeError("relay transport requires send(data)");
  let open = Boolean(initiallyOpen);
  let closed = false;
  const transport = {
    kind: "relay",
    label,
    onMessage: assertCallback(onMessage, "onMessage"),
    onOpen: assertCallback(onOpen, "onOpen"),
    onClose: assertCallback(onClose, "onClose"),
    onState: assertCallback(onState, "onState"),
    isOpen() {
      if (closed) return false;
      return typeof isOpenFn === "function" ? Boolean(isOpenFn()) : open;
    },
    send(data) {
      if (!transport.isOpen()) return false;
      const outgoing = normalizeOutgoing(data);
      if (outgoing == null) return false;
      try {
        return send(outgoing, data) !== false;
      } catch {
        return false;
      }
    },
    sendJSON(value) {
      return transport.send(JSON.stringify(value));
    },
    sendBinary(bytes) {
      return transport.send(normalizeOutgoing(bytes));
    },
    handleIncoming(data, meta = {}) {
      if (closed) return;
      const message = parseIncomingMessage(data);
      safeCall(transport.onMessage, message, { ...meta, via: "relay" });
    },
    markOpen() {
      if (closed) return;
      open = true;
      safeCall(transport.onState, "open", transport.getMetrics());
      safeCall(transport.onOpen, transport.getMetrics());
    },
    close(reason = "closed") {
      if (closed) return;
      closed = true;
      open = false;
      safeCall(transport.onState, "closed", { reason });
      try {
        if (typeof close === "function") close(reason);
      } catch {
        // Ignore close errors on relay transports.
      }
      safeCall(transport.onClose, { reason });
    },
    getState() {
      if (closed) return "closed";
      return transport.isOpen() ? "open" : "connecting";
    },
    getMetrics() {
      const custom = typeof getMetricsFn === "function" ? safeCall(getMetricsFn) : null;
      return {
        kind: "relay",
        state: transport.getState(),
        open: transport.isOpen(),
        bufferedAmount: 0,
        rttMs: 0,
        health: transport.isOpen() ? "ok" : "degraded",
        ...(custom && typeof custom === "object" ? custom : {}),
      };
    },
    snapshot() {
      return { kind: "relay", label, ...transport.getMetrics() };
    },
  };
  return transport;
}

// ---------------------------------------------------------------------------
// Peer link (WebRTC DataChannel)
// ---------------------------------------------------------------------------

export function createPeerLink(options = {}) {
  const {
    selfId = "",
    remoteId = "",
    initiator = false,
    signaling = null,
    iceServers = DEFAULT_ICE_SERVERS,
    rtcConfig = {},
    label = DEFAULT_P2P_OPTIONS.label,
    ordered = true,
    maxRetransmits = null,
    maxPacketLifeTime = null,
    connectTimeoutMs = DEFAULT_P2P_OPTIONS.connectTimeoutMs,
    pingIntervalMs = DEFAULT_P2P_OPTIONS.pingIntervalMs,
    rttTimeoutMs = DEFAULT_P2P_OPTIONS.rttTimeoutMs,
    maxBufferedBytes = DEFAULT_P2P_OPTIONS.maxBufferedBytes,
    queueLimit = DEFAULT_P2P_OPTIONS.queueLimit,
    disconnectGraceMs = DEFAULT_P2P_OPTIONS.disconnectGraceMs,
    fallback = null,
    onMessage = null,
    onOpen = null,
    onClose = null,
    onState = null,
    onMetric = null,
    RTCPeerConnection: PeerConnectionCtor = null,
  } = options;

  const PC = PeerConnectionCtor || (typeof globalThis !== "undefined" ? globalThis.RTCPeerConnection : null);
  const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());

  let pc = null;
  let channel = null;
  let closed = false;
  let opened = false;
  let state = "idle";
  let fallbackActive = false;
  let fallbackTransport = null;
  let connectTimer = null;
  let disconnectTimer = null;
  let pingTimer = null;
  let lastIceError = null;
  let startPromise = null;
  let makingOffer = false;
  let ignoreOffer = false;
  let pendingCandidates = [];
  let queue = [];
  let dropped = 0;
  let pingsSent = 0;
  let pongsReceived = 0;
  let missedPongs = 0;
  let pendingPingId = 0;
  let lastPingAt = 0;
  let lastPingSentAt = 0;
  let lastPongAt = 0;
  let rttMs = 0;
  let avgRttMs = 0;
  let rttSamples = 0;
  let connectedAt = 0;
  let closeInfo = null;
  let api = null;

  // Deterministic glare tiebreak: the answerer is polite; if both sides were
  // configured as initiators, the lexicographically smaller id yields.
  const polite = !initiator || Boolean(selfId && remoteId && String(selfId) < String(remoteId));

  const signalSender = (() => {
    if (typeof signaling === "function") return (to, data) => signaling(to, data);
    if (signaling && typeof signaling.sendSignal === "function") {
      return (to, data) => signaling.sendSignal(to, data);
    }
    if (signaling && typeof signaling.send === "function") {
      return (to, data) => signaling.send(to, data);
    }
    return null;
  })();

  function snapshot() {
    return {
      kind: "p2p",
      label,
      selfId,
      remoteId,
      initiator,
      state,
      open: opened && !closed,
      fallbackActive,
      rttMs,
      avgRttMs,
      health: computeHealth(),
      bufferedAmount: channel ? Number(channel.bufferedAmount) || 0 : 0,
      queued: queue.length,
      dropped,
      missedPongs,
      pingsSent,
      pongsReceived,
      iceConnectionState: pc?.iceConnectionState || "new",
      connectionState: pc?.connectionState || "new",
      signalingState: pc?.signalingState || "stable",
      connectedAt,
      lastPongAt,
      lastIceError,
      closed,
      closeReason: closeInfo?.reason || null,
    };
  }

  function computeHealth() {
    if (closed || state === "failed") return "failed";
    if (!opened) return "degraded";
    if (fallbackActive) return "degraded";
    const buffered = channel ? Number(channel.bufferedAmount) || 0 : 0;
    if (
      missedPongs >= 3 ||
      rttMs > 1500 ||
      buffered > maxBufferedBytes * 0.9 ||
      dropped > 20
    ) {
      return "poor";
    }
    if (missedPongs >= 1 || rttMs > 350 || buffered > maxBufferedBytes * 0.5) return "degraded";
    return "ok";
  }

  function getMetrics() {
    const snap = snapshot();
    return {
      kind: "p2p",
      state: snap.state,
      health: snap.health,
      open: snap.open,
      fallbackActive,
      rttMs,
      avgRttMs,
      bufferedAmount: snap.bufferedAmount,
      queued: queue.length,
      dropped,
      missedPongs,
      pingsSent,
      pongsReceived,
      lastPongAt,
      connectedAt,
      iceConnectionState: snap.iceConnectionState,
      connectionState: snap.connectionState,
      signalingState: snap.signalingState,
      lastIceError,
    };
  }

  function setState(next, detail) {
    state = next;
    const metrics = getMetrics();
    safeCall(onState, next, detail || metrics);
    safeCall(onMetric, metrics);
  }

  function emitSignal(data) {
    if (!signalSender) return false;
    try {
      signalSender(remoteId, data);
      return true;
    } catch (error) {
      fail("signal-error", error);
      return false;
    }
  }

  function armConnectTimer() {
    if (closed || opened || connectTimer || !(connectTimeoutMs > 0)) return;
    state = "connecting";
    safeCall(onState, "connecting", getMetrics());
    connectTimer = setTimeout(() => {
      connectTimer = null;
      if (closed || opened) return;
      fail("connect-timeout");
    }, connectTimeoutMs);
  }

  function clearConnectTimer() {
    if (connectTimer) {
      clearTimeout(connectTimer);
      connectTimer = null;
    }
  }

  function clearDisconnectTimer() {
    if (disconnectTimer) {
      clearTimeout(disconnectTimer);
      disconnectTimer = null;
    }
  }

  function stopTimers() {
    clearConnectTimer();
    clearDisconnectTimer();
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  }

  function attachChannel(target) {
    if (closed || !target) return;
    if (channel && channel !== target) {
      try {
        channel.close();
      } catch {
        // Ignore superseded channel close errors.
      }
    }
    channel = target;
    try {
      channel.binaryType = "arraybuffer";
    } catch {
      // Older implementations may reject binaryType assignment.
    }
    channel.onopen = () => handleChannelOpen();
    channel.onclose = () => {
      if (closed) return;
      if (fallbackActive) return;
      fail("channel-closed");
    };
    channel.onerror = (event) => {
      lastIceError = event?.error?.message || "channel-error";
      if (!closed && !fallbackActive) safeCall(onState, "channel-error", { error: lastIceError });
    };
    channel.onmessage = (event) => handleIncomingData(event.data, { via: "p2p" });
    if (channel.readyState === "open") handleChannelOpen();
  }

  function createPeerConnection() {
    if (pc || closed) return pc;
    if (typeof PC !== "function") {
      fail("webrtc-unavailable");
      return null;
    }
    const config = {
      ...rtcConfig,
      iceServers: Array.isArray(iceServers) ? iceServers : iceServers ? [iceServers] : [],
    };
    try {
      pc = new PC(config);
    } catch (error) {
      pc = null;
      fail("webrtc-init-failed", error);
      return null;
    }
    pc.onicecandidate = (event) => {
      if (!event || !event.candidate || closed) return;
      const candidate =
        typeof event.candidate.toJSON === "function" ? event.candidate.toJSON() : event.candidate;
      emitSignal({ type: "candidate", candidate, selfId, remoteId });
    };
    pc.onicecandidateerror = (event) => {
      lastIceError = event?.errorText || event?.errorCode || "ice-candidate-error";
    };
    pc.onnegotiationneeded = () => {
      if (initiator && !closed && !fallbackActive) start();
    };
    pc.onconnectionstatechange = () => {
      if (closed) return;
      const value = pc.connectionState;
      if (value === "connected") {
        clearDisconnectTimer();
        safeCall(onState, "connected", getMetrics());
      } else if (value === "failed") {
        fail("ice-failed");
      } else if (value === "disconnected") {
        scheduleDisconnectFailure();
      } else if (value === "closed") {
        if (!closed && !opened && !fallbackActive) fail("connection-closed");
      }
    };
    pc.oniceconnectionstatechange = () => {
      if (closed) return;
      const value = pc.iceConnectionState;
      if (value === "connected" || value === "completed") {
        clearDisconnectTimer();
      } else if (value === "failed") {
        fail("ice-failed");
      } else if (value === "disconnected") {
        scheduleDisconnectFailure();
      }
    };
    pc.ondatachannel = (event) => {
      attachChannel(event.channel);
    };

    if (initiator) {
      try {
        const channelOptions = { ordered: Boolean(ordered) };
        if (maxRetransmits != null) channelOptions.maxRetransmits = maxRetransmits;
        if (maxPacketLifeTime != null) channelOptions.maxPacketLifeTime = maxPacketLifeTime;
        attachChannel(pc.createDataChannel(label, channelOptions));
      } catch (error) {
        fail("datachannel-failed", error);
      }
    }
    return pc;
  }

  function scheduleDisconnectFailure() {
    if (closed || disconnectTimer || fallbackActive) return;
    const grace = Math.max(0, Number(disconnectGraceMs) || 0);
    disconnectTimer = setTimeout(() => {
      disconnectTimer = null;
      if (closed || fallbackActive) return;
      const connectionState = pc?.connectionState;
      const iceState = pc?.iceConnectionState;
      if (
        connectionState === "disconnected" ||
        connectionState === "failed" ||
        iceState === "disconnected" ||
        iceState === "failed"
      ) {
        fail("ice-disconnected");
      }
    }, grace);
  }

  function handleChannelOpen() {
    if (closed || opened) return;
    opened = true;
    connectedAt = Date.now();
    clearConnectTimer();
    clearDisconnectTimer();
    if (fallbackActive) {
      // Prefer direct P2P when it recovers; stop routing through fallback.
      fallbackActive = false;
      const previous = fallbackTransport;
      fallbackTransport = null;
      if (previous && typeof previous.close === "function") {
        try {
          previous.close("upgraded-to-p2p");
        } catch {
          // Ignore fallback close errors.
        }
      }
    }
    setState("open");
    flushQueue();
    startPingLoop();
    safeCall(onOpen, getMetrics());
  }

  function startPingLoop() {
    if (pingTimer || closed || !(pingIntervalMs > 0)) return;
    pingTimer = setInterval(() => {
      if (closed || fallbackActive || !channel || channel.readyState !== "open") return;
      const at = now();
      if (lastPingAt && at - lastPingAt > rttTimeoutMs) {
        // Previous ping went unanswered.
        missedPongs += 1;
        if (missedPongs > 0) safeCall(onState, "health", getMetrics());
      }
      pendingPingId = (pendingPingId + 1) & 0x7fffffff;
      const id = pendingPingId;
      lastPingAt = Date.now();
      lastPingSentAt = at;
      pingsSent += 1;
      sendControl({ [CONTROL_MARKER]: CONTROL_VERSION, type: "ping", id, ts: Date.now() });
    }, pingIntervalMs);
    if (typeof pingTimer?.unref === "function") pingTimer.unref();
  }

  function sendControl(message) {
    if (!channel || channel.readyState !== "open") return false;
    try {
      channel.send(JSON.stringify(message));
      return true;
    } catch {
      return false;
    }
  }

  function handleControl(message) {
    if (message.type === "ping") {
      sendControl({
        [CONTROL_MARKER]: CONTROL_VERSION,
        type: "pong",
        id: message.id,
        ts: message.ts,
      });
      return true;
    }
    if (message.type === "pong") {
      pongsReceived += 1;
      missedPongs = 0;
      lastPingAt = 0;
      lastPongAt = Date.now();
      if (typeof message.ts === "number") {
        const sample = Math.max(0, Date.now() - message.ts);
        rttMs = sample;
        rttSamples += 1;
        avgRttMs = rttSamples === 1 ? sample : avgRttMs * 0.75 + sample * 0.25;
      }
      safeCall(onMetric, getMetrics());
      return true;
    }
    return false;
  }

  function handleIncomingData(data, meta = {}) {
    if (closed) return;
    const message = parseIncomingMessage(data);
    if (isControlMessage(message)) {
      handleControl(message);
      return;
    }
    safeCall(api.onMessage, message, meta);
  }

  function normalizeForSend(data) {
    return normalizeOutgoing(data);
  }

  function flushQueue() {
    if (closed || queue.length === 0) return;
    if (fallbackActive) {
      const transport = fallbackTransport;
      if (!transport || typeof transport.send !== "function") return;
      while (queue.length > 0) {
        const item = queue.shift();
        try {
          if (transport.send(item) === false) {
            dropped += 1;
            continue;
          }
        } catch {
          dropped += 1;
        }
      }
      return;
    }
    if (!channel || channel.readyState !== "open") return;
    while (queue.length > 0) {
      if ((Number(channel.bufferedAmount) || 0) > maxBufferedBytes) break;
      const item = queue.shift();
      try {
        channel.send(item);
      } catch {
        dropped += 1;
        queue.unshift(item);
        break;
      }
    }
  }

  function enqueue(outgoing) {
    if (!(queueLimit > 0) || queue.length >= queueLimit) {
      dropped += 1;
      return false;
    }
    queue.push(outgoing);
    return true;
  }

  function send(data, sendOptions = {}) {
    if (closed) return false;
    const outgoing = normalizeForSend(data);
    if (outgoing == null) return false;
    if (fallbackActive) {
      if (sendOptions.queue) return enqueue(outgoing);
      const transport = fallbackTransport;
      if (!transport || typeof transport.send !== "function") return false;
      try {
        if (transport.send(outgoing) === false) {
          dropped += 1;
          return false;
        }
        return true;
      } catch {
        dropped += 1;
        return false;
      }
    }
    if (channel && channel.readyState === "open") {
      const buffered = Number(channel.bufferedAmount) || 0;
      if (buffered > maxBufferedBytes) {
        if (sendOptions.queue === false) {
          dropped += 1;
          return false;
        }
        return enqueue(outgoing);
      }
      try {
        channel.send(outgoing);
        return true;
      } catch {
        dropped += 1;
        enqueue(outgoing);
        return false;
      }
    }
    if (sendOptions.queue === false) return false;
    return enqueue(outgoing);
  }

  function sendJSON(value) {
    return send(JSON.stringify(value));
  }

  function sendBinary(bytes) {
    return send(normalizeOutgoing(bytes));
  }

  async function drainCandidates() {
    if (!pc || !pc.remoteDescription) return;
    const pending = pendingCandidates;
    pendingCandidates = [];
    for (const candidate of pending) {
      try {
        await pc.addIceCandidate(candidate);
      } catch {
        // Stale/ignored candidates are harmless during glare.
      }
    }
  }

  async function start() {
    if (startPromise) return startPromise;
    startPromise = (async () => {
      if (closed || fallbackActive) return;
      if (!initiator) return;
      const connection = createPeerConnection();
      if (!connection) return;
      armConnectTimer();
      try {
        makingOffer = true;
        const offer = await connection.createOffer();
        if (closed || fallbackActive) return;
        await connection.setLocalDescription(offer);
        const sdp = connection.localDescription?.sdp ?? offer.sdp;
        emitSignal({ type: "offer", sdp, selfId, remoteId });
      } catch (error) {
        fail("offer-failed", error);
      } finally {
        makingOffer = false;
      }
    })();
    return startPromise;
  }

  async function handleSignal(fromOrData, maybeData) {
    let from = fromOrData;
    let signal = maybeData;
    if (maybeData === undefined && fromOrData && typeof fromOrData === "object") {
      signal = fromOrData;
      from = signal.from;
    }
    if (closed) return false;
    if (from != null && remoteId && String(from) !== String(remoteId)) return false;
    if (!signal || typeof signal !== "object") return false;
    if (fallbackActive) return false;

    const connection = createPeerConnection();
    if (!connection) return false;

    if (signal.type === "offer") {
      armConnectTimer();
      const collision = makingOffer || connection.signalingState !== "stable";
      ignoreOffer = !polite && collision;
      if (ignoreOffer) return true;
      try {
        if (collision && polite) {
          try {
            await connection.setLocalDescription({ type: "rollback" });
          } catch {
            // Rollback unsupported: setRemoteDescription below may still work.
          }
        }
        await connection.setRemoteDescription({ type: "offer", sdp: signal.sdp });
        await drainCandidates();
        const answer = await connection.createAnswer();
        if (closed || fallbackActive) return false;
        await connection.setLocalDescription(answer);
        const sdp = connection.localDescription?.sdp ?? answer.sdp;
        emitSignal({ type: "answer", sdp, selfId, remoteId });
        return true;
      } catch (error) {
        fail("answer-failed", error);
        return false;
      }
    }

    if (signal.type === "answer") {
      if (connection.signalingState !== "have-local-offer") return true;
      try {
        await connection.setRemoteDescription({ type: "answer", sdp: signal.sdp });
        await drainCandidates();
        return true;
      } catch (error) {
        if (!ignoreOffer) fail("remote-answer-failed", error);
        return false;
      }
    }

    if (signal.type === "candidate" || signal.type === "ice") {
      const candidate = signal.candidate ?? signal.ice;
      if (!candidate) return true;
      if (!connection.remoteDescription) {
        pendingCandidates.push(candidate);
        return true;
      }
      try {
        await connection.addIceCandidate(candidate);
      } catch {
        // Ignore candidate errors for ignored offers / late candidates.
      }
      return true;
    }

    if (signal.type === "bye" || signal.type === "close") {
      finalizeClose("remote-closed");
      return true;
    }
    return false;
  }

  function teardownPeer() {
    stopTimers();
    clearConnectTimer();
    clearDisconnectTimer();
    if (channel) {
      const target = channel;
      channel = null;
      target.onopen = null;
      target.onclose = null;
      target.onerror = null;
      target.onmessage = null;
      try {
        target.close();
      } catch {
        // Ignore channel close errors.
      }
    }
    if (pc) {
      const target = pc;
      pc = null;
      target.onicecandidate = null;
      target.onicecandidateerror = null;
      target.onnegotiationneeded = null;
      target.onconnectionstatechange = null;
      target.oniceconnectionstatechange = null;
      target.ondatachannel = null;
      try {
        target.close();
      } catch {
        // Ignore peer connection close errors.
      }
    }
    pendingCandidates = [];
  }

  function finalizeClose(reason = "closed", error = null) {
    if (closed) return;
    closed = true;
    closeInfo = { reason, error };
    if (fallbackTransport && typeof fallbackTransport.close === "function") {
      try {
        fallbackTransport.close(reason);
      } catch {
        // Ignore fallback close errors.
      }
    }
    teardownPeer();
    queue = [];
    state = "closed";
    safeCall(onState, "closed", { reason, error: error?.message || null, metrics: getMetrics() });
    safeCall(onClose, { reason, error: error?.message || null });
  }

  function attachFallback(transport, reason = "fallback") {
    if (closed) return false;
    if (!transport || typeof transport.send !== "function") return false;
    fallbackActive = true;
    fallbackTransport = transport;
    teardownPeer();
    clearConnectTimer();
    // Forward relay messages into the same onMessage handler.
    if (Object.isExtensible(transport)) {
      try {
        transport.onMessage = (message, meta) =>
          handleIncomingData(message, { via: "fallback", ...(meta || {}) });
      } catch {
        // Some transport wrappers may expose a read-only onMessage.
      }
    }
    const wasOpened = opened;
    opened = true;
    connectedAt = connectedAt || Date.now();
    setState("fallback", { reason, metrics: getMetrics() });
    flushQueue();
    if (!wasOpened) safeCall(onOpen, getMetrics());
    return true;
  }

  function activateFallback(reason, detail) {
    if (closed) return false;
    let transport = null;
    if (typeof fallback === "function") {
      const created = safeCall(fallback, reason, api, detail);
      if (created && typeof created.send === "function") transport = created;
      else if (created === true && fallbackTransport) transport = fallbackTransport;
    } else if (fallback && typeof fallback.send === "function") {
      transport = fallback;
    }
    if (!transport) return false;
    return attachFallback(transport, reason);
  }

  function fail(reason = "failed", error = null) {
    if (closed) return;
    if (!fallbackActive && fallback) {
      if (activateFallback(reason, error)) return;
    }
    finalizeClose(reason, error);
  }

  function close(reason = "closed") {
    finalizeClose(reason);
  }

  function ping() {
    if (closed || fallbackActive || !channel || channel.readyState !== "open") return false;
    pendingPingId = (pendingPingId + 1) & 0x7fffffff;
    lastPingAt = Date.now();
    lastPingSentAt = now();
    pingsSent += 1;
    return sendControl({
      [CONTROL_MARKER]: CONTROL_VERSION,
      type: "ping",
      id: pendingPingId,
      ts: Date.now(),
    });
  }

  api = {
    kind: "p2p",
    label,
    selfId,
    remoteId,
    initiator,
    onMessage: assertCallback(onMessage, "onMessage"),
    onOpen: assertCallback(onOpen, "onOpen"),
    onClose: assertCallback(onClose, "onClose"),
    onState: assertCallback(onState, "onState"),
    onMetric: assertCallback(onMetric, "onMetric"),
    start,
    handleSignal,
    send,
    sendJSON,
    sendBinary,
    handleIncoming(data, meta = {}) {
      handleIncomingData(data, { via: "fallback", ...(meta || {}) });
    },
    handleFallbackMessage(data, meta = {}) {
      handleIncomingData(data, { via: "fallback", ...(meta || {}) });
    },
    attachFallback,
    activateFallback(reason = "manual-fallback") {
      return activateFallback(reason);
    },
    ping,
    close,
    isOpen() {
      return opened && !closed && (fallbackActive || (channel && channel.readyState === "open"));
    },
    getState() {
      return closed ? "closed" : state;
    },
    getMetrics,
    snapshot,
    get peerConnection() {
      return pc;
    },
    get dataChannel() {
      return channel;
    },
    ready: null,
  };

  const connection = createPeerConnection();
  if (connection) {
    if (initiator) {
      api.ready = start();
    } else {
      armConnectTimer();
      api.ready = Promise.resolve();
    }
  } else {
    api.ready = Promise.resolve(false);
  }

  return api;
}
