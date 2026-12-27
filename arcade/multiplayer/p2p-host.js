// Display-side P2P mesh/tree coordinator: controller responder PeerLinks keyed
// by seat participant id (p1/p2) and spectator distribution tree rooted at
// "display". Signaling goes through the Worker via injected sendSignal;
// replay/tree messages travel over WebRTC DataChannels only.
import { createPeerLink } from "../../shared/p2p.js";
import { createTopology } from "./topology.js";

const DEFAULT_STALE_LINK_CLOSE_MS = 1800;
const UNOPENED_RETRY_COOLDOWN_MS = 4000;
const REBALANCE_TICK_MS = 2000;

function safeIsOpen(link) {
  try {
    return Boolean(link && typeof link.isOpen === "function" && link.isOpen());
  } catch {
    return false;
  }
}

function parseJsonPayload(message) {
  if (typeof message === "string") {
    try {
      return JSON.parse(message);
    } catch {
      return null;
    }
  }
  if (message && typeof message === "object" && !(message instanceof Uint8Array)) return message;
  return null;
}

class LinkEntry {
  constructor(id, link) {
    this.id = id;
    this.link = link;
    this.opened = false;
    this.closed = false;
    this.intentionalClose = false;
    this.metrics = null;
    this.closeReason = null;
  }
}

export class P2PHost {
  constructor({
    selfId = "display",
    sendSignal = () => false,
    getLateJoinPayload = () => null,
    onControllerInput = null,
    onControllerLink = null,
    onTreeLink = null,
    onTreeMessage = null,
    onTopologyChange = null,
    iceServers = undefined,
    createPeerLinkImpl = createPeerLink,
  } = {}) {
    this.selfId = selfId;
    this.sendSignal = typeof sendSignal === "function" ? sendSignal : () => false;
    this.getLateJoinPayload = typeof getLateJoinPayload === "function" ? getLateJoinPayload : () => null;
    this.onControllerInput = typeof onControllerInput === "function" ? onControllerInput : null;
    this.onControllerLink = typeof onControllerLink === "function" ? onControllerLink : null;
    this.onTreeLink = typeof onTreeLink === "function" ? onTreeLink : null;
    this.onTreeMessage = typeof onTreeMessage === "function" ? onTreeMessage : null;
    this.onTopologyChange = typeof onTopologyChange === "function" ? onTopologyChange : null;
    this.iceServers = iceServers;
    this.createPeerLinkImpl = createPeerLinkImpl;

    this.topology = createTopology({ rootId: selfId });
    this.controllerLinks = new Map(); // seat (1|2) -> LinkEntry
    this.treeLinks = new Map(); // spectator participant id -> LinkEntry
    this.participantRoles = new Map();
    this.lastAssignments = new Map();
    this.unopenedFailAt = new Map();
    this.staleCloseTimers = new Map();
    this.lastRebalanceAt = 0;
    this.webrtcUnavailable = false;
    this.closed = false;
  }

  // -------------------------------------------------------------------------
  // PeerLink factories
  // -------------------------------------------------------------------------

  _makeLink(id, options) {
    if (this.closed) return null;
    if (typeof globalThis !== "undefined" && typeof globalThis.RTCPeerConnection !== "function") {
      this.webrtcUnavailable = true;
    }
    const linkOptions = {
      selfId: this.selfId,
      remoteId: id,
      initiator: false,
      signaling: (to, data) => this.sendSignal(to, data),
      onMessage: options.onMessage,
      onOpen: options.onOpen,
      onClose: options.onClose,
      onState: options.onState,
      onMetric: options.onMetric,
    };
    if (this.iceServers !== undefined) linkOptions.iceServers = this.iceServers;
    try {
      return this.createPeerLinkImpl(linkOptions);
    } catch {
      this.webrtcUnavailable = true;
      return null;
    }
  }

  ensureControllerLink(seat) {
    const normalizedSeat = seat === 2 ? 2 : 1;
    const existing = this.controllerLinks.get(normalizedSeat);
    if (existing && !existing.closed) return existing;
    const id = `p${normalizedSeat}`;
    const entry = new LinkEntry(id, null);
    const link = this._makeLink(id, {
      onMessage: (message) => {
        const msg = parseJsonPayload(message);
        if (!msg || typeof msg !== "object") return;
        if (msg.type === "input") {
          if (!Number.isInteger(msg.seq) || msg.seq < 0) return;
          if (!Number.isInteger(msg.buttons) || msg.buttons < 0) return;
          if (this.onControllerInput) this.onControllerInput(normalizedSeat, msg.seq, msg.buttons);
          return;
        }
        if (msg.type === "home") {
          if (this.onControllerInput) this.onControllerInput(normalizedSeat, null, null, "home");
          return;
        }
        if (msg.type === "ping") {
          // Controller-side pings are normally handled by the PeerLink itself;
          // keep the link active when a raw ping frame arrives.
          this._noteControllerLink(normalizedSeat, entry, "metric");
        }
      },
      onOpen: (metrics) => {
        entry.opened = true;
        entry.metrics = metrics || null;
        this._noteControllerLink(normalizedSeat, entry, "open");
      },
      onState: (state, detail) => {
        if (detail && typeof detail === "object") entry.metrics = detail;
        this._noteControllerLink(normalizedSeat, entry, state || "state");
      },
      onMetric: (metrics) => {
        entry.metrics = metrics || null;
        this._noteControllerLink(normalizedSeat, entry, "metric");
      },
      onClose: (info) => {
        entry.closed = true;
        entry.closeReason = info?.reason || "closed";
        if (this.controllerLinks.get(normalizedSeat) === entry) {
          this.controllerLinks.delete(normalizedSeat);
        }
        if (this.onControllerLink) {
          this.onControllerLink(normalizedSeat, "closed", { ...(entry.metrics || {}), ...(info || {}), open: false });
        }
      },
    });
    if (!link) {
      if (this.onControllerLink) this.onControllerLink(normalizedSeat, "unavailable", { open: false });
      return null;
    }
    entry.link = link;
    if (link.getState && link.getState() === "closed") {
      entry.closed = true;
      if (this.onControllerLink) this.onControllerLink(normalizedSeat, "closed", { open: false, reason: "unavailable" });
      return null;
    }
    this.controllerLinks.set(normalizedSeat, entry);
    return entry;
  }

  _noteControllerLink(seat, entry, kind) {
    const metrics = entry.metrics || (entry.link && entry.link.getMetrics ? entry.link.getMetrics() : {});
    const open = kind === "open" || safeIsOpen(entry.link);
    if (this.onControllerLink) {
      this.onControllerLink(seat, kind, { ...(metrics || {}), open });
    }
  }

  ensureTreeLink(id) {
    if (this.closed || !id) return null;
    const existing = this.treeLinks.get(id);
    if (existing && !existing.closed) return existing;
    const failAt = this.unopenedFailAt.get(id) || 0;
    if (failAt && Date.now() - failAt < UNOPENED_RETRY_COOLDOWN_MS) return null;
    const entry = new LinkEntry(id, null);
    const link = this._makeLink(id, {
      onMessage: (message, meta) => {
        const msg = parseJsonPayload(message);
        if (msg && typeof msg === "object") {
          if (msg.type === "request-late-join" || msg.type === "resync") {
            const payload = this.getLateJoinPayload();
            if (payload) {
              try {
                entry.link?.sendJSON({ __arcadeP2P: true, type: "late-join", payload });
              } catch {
                // Ignore send failures on a closing link.
              }
            }
            return;
          }
          if (this.onTreeMessage) this.onTreeMessage(id, msg, meta);
          return;
        }
        if (this.onTreeMessage) this.onTreeMessage(id, message, meta);
      },
      onOpen: (metrics) => {
        entry.opened = true;
        entry.metrics = metrics || null;
        this.unopenedFailAt.delete(id);
        const payload = this.getLateJoinPayload();
        if (payload) {
          try {
            entry.link?.sendJSON({ __arcadeP2P: true, type: "late-join", payload });
          } catch {
            // Late-join send failure is handled by reconnect/failure logic.
          }
        }
        if (this.onTreeLink) this.onTreeLink(id, "open", metrics || { open: true });
      },
      onState: (state, detail) => {
        if (detail && typeof detail === "object") entry.metrics = detail;
        if (this.onTreeLink) this.onTreeLink(id, state || "state", entry.metrics || {});
      },
      onMetric: (metrics) => {
        entry.metrics = metrics || null;
        this._recordTreeMetric(id, metrics);
      },
      onClose: (info) => {
        entry.closed = true;
        entry.closeReason = info?.reason || "closed";
        if (this.treeLinks.get(id) === entry) this.treeLinks.delete(id);
        if (entry.intentionalClose) {
          if (this.onTreeLink) this.onTreeLink(id, "closed", { ...(entry.metrics || {}), open: false, reason: entry.closeReason });
          return;
        }
        this._handleTreeLinkClosed(id, entry, info);
      },
    });
    if (!link) {
      this.unopenedFailAt.set(id, Date.now());
      if (this.onTreeLink) this.onTreeLink(id, "unavailable", { open: false });
      return null;
    }
    entry.link = link;
    if (link.getState && link.getState() === "closed") {
      entry.closed = true;
      if (this.onTreeLink) this.onTreeLink(id, "closed", { open: false, reason: "unavailable" });
      return null;
    }
    this.treeLinks.set(id, entry);
    return entry;
  }

  _recordTreeMetric(id, metrics) {
    if (!metrics || !this.topology.hasNode(id)) return;
    const update = {};
    if (Number.isFinite(metrics.rttMs)) update.rttMs = metrics.rttMs;
    if (typeof metrics.health === "string") update.health = metrics.health;
    if (typeof metrics.state === "string" && metrics.state) update.state = metrics.state;
    if (Object.keys(update).length > 0) {
      this.topology.recordMetric(id, update);
      this._topologyChanged();
    }
  }

  _handleTreeLinkClosed(id, entry, info) {
    const reason = info?.reason || "closed";
    if (!entry.opened) {
      this.unopenedFailAt.set(id, Date.now());
      if (this.topology.hasNode(id)) {
        this.topology.recordMetric(id, { health: "degraded" });
        this._topologyChanged();
      }
      if (this.onTreeLink) this.onTreeLink(id, "closed", { ...(entry.metrics || {}), open: false, reason });
      return;
    }
    if (!this.topology.hasNode(id) || id === this.selfId) return;
    // Treat the spectator as failed: reassign its children and reattach the
    // spectator through the normal room roster / signaling path.
    this.topology.recordMetric(id, { health: "failed", state: "failed" });
    try {
      this.topology.handleFailure(id, { now: Date.now() });
    } catch {
      // Ignore topology failure edge cases.
    }
    try {
      if (!this.topology.hasNode(id) && this.topology.size < 14) {
        this.topology.addNode(id, { role: "spectator" });
      }
    } catch {
      // Root may be temporarily full; roster changes retry.
    }
    if (this.onTreeLink) this.onTreeLink(id, "closed", { ...(entry.metrics || {}), open: false, reason });
    this._reconcileSpectators({ now: Date.now(), changed: true });
  }

  // -------------------------------------------------------------------------
  // Signaling
  // -------------------------------------------------------------------------

  handleSignal(from, data) {
    if (!from || !data || typeof data !== "object") return false;
    const role = this.participantRoles.get(from);
    const controllerSeat = from === "p1" ? 1 : from === "p2" ? 2 : null;
    if (role === "controller" || controllerSeat) {
      const seat = controllerSeat || (role && from);
      if (seat !== 1 && seat !== 2) return false;
      const entry = this.ensureControllerLink(seat);
      if (!entry || !entry.link) return false;
      return entry.link.handleSignal(from, data) !== false;
    }

    // Spectator tree signaling.
    if (data.__arcadeP2P === true && data.type === "need-parent") {
      if (!this.topology.hasNode(from)) {
        try {
          this.topology.addNode(from, { role: "spectator" });
        } catch {
          return false;
        }
      }
      this._sendAssignmentFor(from, true);
      return true;
    }
    if (!this.topology.hasNode(from)) {
      if (this.participantRoles.size > 0 && role && role !== "spectator") return false;
      try {
        this.topology.addNode(from, { role: "spectator" });
      } catch {
        return false;
      }
      this._sendAssignmentFor(from, true);
    }
    const parentId = this.topology.getParentId(from);
    if (parentId !== this.selfId) {
      // The sender is assigned to another spectator parent; resend assignment
      // so it can connect to the right parent instead of attaching to root.
      this._sendAssignmentFor(from, true);
      return false;
    }
    const entry = this.ensureTreeLink(from);
    if (!entry || !entry.link) return false;
    return entry.link.handleSignal(from, data) !== false;
  }

  // -------------------------------------------------------------------------
  // Room roster -> topology
  // -------------------------------------------------------------------------

  updateRoomFrame(room) {
    if (this.closed) return;
    const participants = room && Array.isArray(room.participants) ? room.participants : [];
    this.participantRoles.clear();
    const spectatorIds = [];
    for (const p of participants) {
      if (!p || typeof p.id !== "string" || !p.id) continue;
      this.participantRoles.set(p.id, p.role || "");
      if (p.role === "spectator" && p.id !== this.selfId) spectatorIds.push(p.id);
    }
    if (participants.length === 0 && !room) {
      // No roster info yet: keep existing topology.
      return;
    }
    this._syncSpectatorNodes(spectatorIds);
  }

  _syncSpectatorNodes(spectatorIds) {
    const wanted = new Set(spectatorIds);
    const existing = [];
    for (const node of this.topology.snapshot().nodes) {
      if (node.id === this.selfId) continue;
      existing.push(node.id);
    }
    let changed = false;
    if (!this.topology.isClosed) {
      // Remove spectators no longer present in the room roster.
      for (const id of existing) {
        if (wanted.has(id)) continue;
        this._closeTreeLink(id, "removed");
        const orphaned = this.topology.removeNode(id);
        this.lastAssignments.delete(id);
        this.unopenedFailAt.delete(id);
        if (Array.isArray(orphaned)) {
          for (const childId of orphaned) {
            try {
              if (this.topology.hasNode(childId) && this.topology.getParentId(childId) == null) {
                this.topology.assignParent(childId, { now: Date.now() });
              }
            } catch {
              // Best-effort; reconcile below will retry room changes.
            }
          }
        }
        changed = true;
      }
      // Add new spectators.
      for (const id of spectatorIds) {
        if (this.topology.hasNode(id)) continue;
        try {
          this.topology.addNode(id, { role: "spectator" });
          changed = true;
        } catch {
          // Topology temporarily full/unavailable; keep waiting for changes.
        }
      }
    }
    // Optionally rebalance overflow/parent pressure (leaf moves only).
    const now = Date.now();
    if (!this.topology.isClosed) {
      try {
        const plans = this.topology.planRebalance({ maxMoves: 1, now });
        if (plans.length > 0) {
          const applied = this.topology.applyPlan(plans, { now });
          if (applied.length > 0) changed = true;
        }
      } catch {
        // Ignore rebalance errors.
      }
    }
    this._reconcileSpectators({ now, changed });
  }

  _reconcileSpectators({ now = Date.now(), changed = false } = {}) {
    if (!this.topology || this.topology.isClosed) return;
    const nodes = this.topology.snapshot().nodes;
    const ids = nodes.filter((n) => n.id !== this.selfId).map((n) => n.id);
    for (const id of ids) {
      const parentId = this.topology.getParentId(id);
      if (parentId === this.selfId) {
        const timer = this.staleCloseTimers.get(id);
        if (timer) {
          clearTimeout(timer);
          this.staleCloseTimers.delete(id);
        }
        const entry = this.ensureTreeLink(id);
        if (changed && this.onTopologyChange) this.onTopologyChange(this.snapshotTopology());
      } else {
        // Make-before-break: keep stale root link briefly while child connects
        // to its new parent, then close it.
        this._scheduleStaleClose(id);
      }
      this._sendAssignmentFor(id, changed);
    }
    // Close links for ids no longer in topology at all.
    for (const id of Array.from(this.treeLinks.keys())) {
      if (!this.topology.hasNode(id)) this._closeTreeLink(id, "removed");
    }
  }

  _sendAssignmentFor(id, force = false) {
    if (!this.topology.hasNode(id) || id === this.selfId) return;
    const parentId = this.topology.getParentId(id);
    if (parentId == null) return;
    const children = this.topology.childrenOf(id).filter((child) => child !== this.selfId);
    const signature = `${parentId}|${children.join(",")}`;
    if (!force && this.lastAssignments.get(id) === signature) return;
    this.lastAssignments.set(id, signature);
    try {
      this.sendSignal(id, {
        __arcadeP2P: true,
        type: "tree-assign",
        rootId: this.selfId,
        parentId,
        children,
      });
    } catch {
      // Worker signaling failures surface as roster changes/reconnect.
    }
  }

  _scheduleStaleClose(id) {
    if (this.staleCloseTimers.has(id)) return;
    const timer = setTimeout(() => {
      this.staleCloseTimers.delete(id);
      if (this.topology.hasNode(id) && this.topology.getParentId(id) === this.selfId) return;
      this._closeTreeLink(id, "rebalanced");
    }, DEFAULT_STALE_LINK_CLOSE_MS);
    if (typeof timer?.unref === "function") timer.unref();
    this.staleCloseTimers.set(id, timer);
  }

  _closeTreeLink(id, reason) {
    const entry = this.treeLinks.get(id);
    if (!entry) return;
    this.treeLinks.delete(id);
    entry.closed = true;
    entry.intentionalClose = true;
    try {
      entry.link?.close?.(reason);
    } catch {
      // Ignore close errors.
    }
  }

  _topologyChanged() {
    if (this.onTopologyChange) this.onTopologyChange(this.snapshotTopology());
  }

  // -------------------------------------------------------------------------
  // Broadcast helpers
  // -------------------------------------------------------------------------

  _directChildLinks() {
    if (!this.topology || this.topology.isClosed) return [];
    const out = [];
    for (const id of this.topology.childrenOf(this.selfId)) {
      const entry = this.treeLinks.get(id);
      if (entry && !entry.closed && safeIsOpen(entry.link)) out.push(entry);
    }
    return out;
  }

  broadcastJSON(message) {
    const links = this._directChildLinks();
    let sent = 0;
    for (const entry of links) {
      try {
        if (entry.link.sendJSON(message) !== false) sent += 1;
      } catch {
        // PeerLink queueing handles transient failures.
      }
    }
    return sent;
  }

  broadcastBinary(bytes) {
    const links = this._directChildLinks();
    let sent = 0;
    for (const entry of links) {
      try {
        if (entry.link.sendBinary(bytes) !== false) sent += 1;
      } catch {
        // PeerLink queueing handles transient failures.
      }
    }
    return sent;
  }

  broadcastLateJoin(payload) {
    if (!payload) return 0;
    return this.broadcastJSON({ __arcadeP2P: true, type: "late-join", payload });
  }

  // Periodic maintenance: request tree rebalance when needed and record health.
  tick(now = Date.now()) {
    if (this.closed || !this.topology || this.topology.isClosed) return;
    const at = Number.isFinite(now) ? now : Date.now();
    if (at - this.lastRebalanceAt < REBALANCE_TICK_MS) return;
    this.lastRebalanceAt = at;
    try {
      const plans = this.topology.planRebalance({ maxMoves: 1, now: at });
      if (plans.length === 0) return;
      const applied = this.topology.applyPlan(plans, { now: at });
      if (applied.length > 0) this._reconcileSpectators({ now: at, changed: true });
    } catch {
      // Ignore transient topology errors.
    }
  }

  // -------------------------------------------------------------------------
  // Snapshots / teardown
  // -------------------------------------------------------------------------

  snapshotTopology() {
    return this.topology.snapshot();
  }

  getControllerSnapshot() {
    const out = {};
    for (const seat of [1, 2]) {
      const entry = this.controllerLinks.get(seat);
      const link = entry && !entry.closed ? entry.link : null;
      out[`p${seat}`] = link
        ? {
            open: safeIsOpen(link),
            state: link.getState ? link.getState() : "unknown",
            ...(link.getMetrics ? link.getMetrics() : {}),
          }
        : { open: false, state: "idle" };
    }
    return out;
  }

  getSnapshot() {
    const treeLinks = {};
    for (const [id, entry] of this.treeLinks.entries()) {
      treeLinks[id] = {
        open: safeIsOpen(entry.link),
        state: entry.link?.getState ? entry.link.getState() : entry.closed ? "closed" : "unknown",
        ...(entry.link?.getMetrics ? entry.link.getMetrics() : {}),
      };
    }
    return {
      webrtcUnavailable: this.webrtcUnavailable,
      topology: this.snapshotTopology(),
      controllers: this.getControllerSnapshot(),
      treeLinks,
      spectatorNodes: Math.max(0, this.topology.size - 1),
      directChildren: this.topology.isClosed ? [] : this.topology.childrenOf(this.selfId),
    };
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const timer of this.staleCloseTimers.values()) clearTimeout(timer);
    this.staleCloseTimers.clear();
    for (const entry of [...this.controllerLinks.values(), ...this.treeLinks.values()]) {
      entry.closed = true;
      entry.intentionalClose = true;
      try {
        entry.link?.close?.("host-closed");
      } catch {
        // Ignore close errors.
      }
    }
    this.controllerLinks.clear();
    this.treeLinks.clear();
    this.lastAssignments.clear();
    if (this.topology && !this.topology.isClosed && this.topology.hasNode(this.selfId)) {
      try {
        this.topology.removeNode(this.selfId);
      } catch {
        // Ignore.
      }
    }
  }
}

export function createP2PHost(options = {}) {
  return new P2PHost(options);
}
