// Pure, DOM-free binary distribution tree state machine for Retro Arcade
// multiplayer rooms (display/host is the root; controllers and spectators are
// tree nodes). No timers, no sockets, no browser globals: deterministic given
// the method calls and options passed in.

export const MAX_PARTICIPANTS = 14;
export const TARGET_CHILDREN = 2;
export const MAX_OVERFLOW = 4;

export const DEPTH_WEIGHT = 50;
export const CHILD_WEIGHT = 10;
export const OVERLOAD_PENALTY = 60;
export const DEFAULT_REBALANCE_COOLDOWN_MS = 3000;
export const DEFAULT_HYSTERESIS = 5;

export const HEALTH_PENALTY = Object.freeze({
  ok: 0,
  degraded: 35,
  poor: 85,
  failed: Infinity,
});

export function normalizeHealth(health) {
  if (typeof health === "number" && Number.isFinite(health)) {
    const score = Math.max(0, Math.min(1, health));
    if (score >= 0.8) return "ok";
    if (score >= 0.5) return "degraded";
    if (score >= 0.2) return "poor";
    return "failed";
  }
  if (typeof health === "string") {
    const value = health.toLowerCase();
    if (value === "ok" || value === "good" || value === "healthy") return "ok";
    if (value === "degraded" || value === "warn" || value === "warning") return "degraded";
    if (value === "poor" || value === "bad" || value === "sick" || value === "unhealthy") return "poor";
    if (value === "failed" || value === "dead" || value === "offline" || value === "closed") return "failed";
  }
  return "ok";
}

function healthPenalty(health) {
  const normalized = normalizeHealth(health);
  return HEALTH_PENALTY[normalized] ?? 0;
}

function unavailableState(state) {
  return state === "failed" || state === "disconnected" || state === "closed";
}

function cloneNode(node) {
  return {
    id: node.id,
    role: node.role,
    parentId: node.parentId,
    children: [...node.children],
    depth: node.depth,
    rttMs: node.rttMs,
    health: node.health,
    state: node.state,
    buffered: node.buffered,
    childCap: node.childCap,
  };
}

function clampRtt(value, fallback = 0) {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(0, Math.min(60000, Number(value)));
}

export class Topology {
  constructor({ rootId = "display", rootRole = "display", maxDepth = Infinity } = {}) {
    if (typeof rootId !== "string" || !rootId) throw new TypeError("rootId must be a non-empty string");
    this.rootId = rootId;
    this.maxDepth = Number.isFinite(maxDepth) && maxDepth >= 1 ? maxDepth : Infinity;
    this.closed = false;
    this.clock = 0;
    this.nodes = new Map();
    this.lastMoveAt = new Map();
    this.nodes.set(rootId, {
      id: rootId,
      role: rootRole || "display",
      parentId: null,
      children: [],
      depth: 0,
      rttMs: 0,
      health: "ok",
      state: "connected",
      buffered: 0,
      childCap: MAX_OVERFLOW,
    });
  }

  get size() {
    return this.nodes.size;
  }

  get participantCount() {
    return this.nodes.size;
  }

  get isClosed() {
    return this.closed;
  }

  hasNode(id) {
    return this.nodes.has(id);
  }

  getNode(id) {
    const node = this.nodes.get(id);
    return node ? cloneNode(node) : null;
  }

  getParentId(id) {
    const node = this.nodes.get(id);
    return node ? node.parentId : null;
  }

  childrenOf(id) {
    const node = this.nodes.get(id);
    return node ? [...node.children] : [];
  }

  isLeaf(id) {
    const node = this.nodes.get(id);
    return Boolean(node && node.children.length === 0);
  }

  _childLimit(node) {
    if (node.id === this.rootId) return MAX_OVERFLOW;
    const cap = Number.isInteger(node.childCap) ? node.childCap : TARGET_CHILDREN;
    return Math.max(0, Math.min(MAX_OVERFLOW, cap));
  }

  _regularLimit(node) {
    return Math.min(TARGET_CHILDREN, this._childLimit(node));
  }

  _isDescendant(candidateId, ancestorId) {
    let cursor = this.nodes.get(candidateId);
    const seen = new Set();
    while (cursor && cursor.parentId != null) {
      if (cursor.parentId === ancestorId) return true;
      if (seen.has(cursor.parentId)) return true; // defensive against corrupt state
      seen.add(cursor.parentId);
      cursor = this.nodes.get(cursor.parentId);
    }
    return false;
  }

  _wouldCycle(nodeId, parentId) {
    if (nodeId === parentId) return true;
    if (parentId == null) return false;
    return this._isDescendant(parentId, nodeId);
  }

  _available(node) {
    if (!node) return false;
    if (unavailableState(node.state)) return false;
    if (normalizeHealth(node.health) === "failed") return false;
    return true;
  }

  _score(parent, childCount = parent.children.length) {
    if (!this._available(parent)) return Infinity;
    const penalty = healthPenalty(parent.health);
    const overload = Math.max(0, childCount - TARGET_CHILDREN) * OVERLOAD_PENALTY;
    return (
      parent.depth * DEPTH_WEIGHT +
      childCount * CHILD_WEIGHT +
      (parent.rttMs || 0) +
      penalty +
      overload
    );
  }

  _pickParent(nodeId, { excludeIds = null, allowOverflow = true } = {}) {
    if (this.closed) return null;
    const isUsable = (candidate) => {
      if (!candidate) return false;
      if (candidate.id === nodeId) return false;
      if (excludeIds && excludeIds.has(candidate.id)) return false;
      if (this._wouldCycle(nodeId, candidate.id)) return false;
      if (!this._available(candidate)) return false;
      return true;
    };

    const regular = [];
    for (const node of this.nodes.values()) {
      if (!isUsable(node)) continue;
      if (node.children.length >= this._regularLimit(node)) continue;
      // Respect an optional max depth for newly attached children.
      if (node.depth + 1 > this.maxDepth) continue;
      regular.push(node);
    }
    if (regular.length > 0) {
      regular.sort((a, b) => {
        const diff = this._score(a) - this._score(b);
        if (diff !== 0) return diff;
        if (a.depth !== b.depth) return a.depth - b.depth;
        if (a.children.length !== b.children.length) return a.children.length - b.children.length;
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });
      return regular[0].id;
    }

    if (!allowOverflow) return null;
    const root = this.nodes.get(this.rootId);
    if (!isUsable(root)) return null;
    const overflowLimit = Math.min(this._childLimit(root), MAX_OVERFLOW);
    if (root.children.length >= TARGET_CHILDREN && root.children.length < overflowLimit) {
      if (root.depth + 1 > this.maxDepth) return null;
      // Root overflow is only used when no regular slot exists.
      return root.id;
    }
    return null;
  }

  _setDepth(node, depth, seen = new Set()) {
    if (seen.has(node.id)) return;
    seen.add(node.id);
    node.depth = depth;
    for (const childId of node.children) {
      const child = this.nodes.get(childId);
      if (child) this._setDepth(child, depth + 1, seen);
    }
  }

  _attach(node, parent) {
    node.parentId = parent.id;
    if (!parent.children.includes(node.id)) parent.children.push(node.id);
    this._setDepth(node, parent.depth + 1);
  }

  _detach(node) {
    if (node.parentId == null) return;
    const parent = this.nodes.get(node.parentId);
    if (parent) {
      const index = parent.children.indexOf(node.id);
      if (index >= 0) parent.children.splice(index, 1);
    }
    node.parentId = null;
  }

  addNode(id, options = {}) {
    if (typeof id !== "string" || !id) throw new TypeError("node id must be a non-empty string");
    if (this.nodes.has(id)) throw new Error(`node already exists: ${id}`);
    if (this.closed) throw new Error("room topology is closed");
    if (this.nodes.size >= MAX_PARTICIPANTS) throw new RangeError("participant limit reached");

    let parent = null;
    if (options.parentId != null) {
      parent = this.nodes.get(options.parentId);
      if (!parent || !this._available(parent)) throw new Error(`invalid parent: ${options.parentId}`);
      const limit = this._regularLimit(parent);
      const allowOverflowParent =
        parent.id === this.rootId &&
        parent.children.length >= limit &&
        parent.children.length < Math.min(this._childLimit(parent), MAX_OVERFLOW);
      if (parent.children.length >= limit && !allowOverflowParent) {
        throw new Error(`parent is full: ${options.parentId}`);
      }
      if (parent.depth + 1 > this.maxDepth) throw new Error("max depth exceeded");
    } else {
      const parentId = this._pickParent(id);
      if (!parentId) throw new Error("no available parent slot");
      parent = this.nodes.get(parentId);
    }

    const node = {
      id,
      role: options.role || "spectator",
      parentId: null,
      children: [],
      depth: parent.depth + 1,
      rttMs: clampRtt(options.latencyHint ?? options.rttMs ?? 0),
      health: normalizeHealth(options.health ?? "ok"),
      state: options.state || "connected",
      buffered: 0,
      childCap:
        Number.isInteger(options.childCap) && options.childCap >= 0
          ? Math.min(MAX_OVERFLOW, options.childCap)
          : TARGET_CHILDREN,
    };
    this.nodes.set(id, node);
    this._attach(node, parent);
    return cloneNode(node);
  }

  assignParent(id, options = {}) {
    if (typeof id !== "string" || !id) throw new TypeError("node id must be a non-empty string");
    if (!this.nodes.has(id)) {
      const node = this.addNode(id, options);
      return node.parentId;
    }
    if (id === this.rootId) throw new Error("cannot reparent root");
    if (this.closed) return null;
    const node = this.nodes.get(id);
    let parent = null;
    if (options.parentId != null) {
      parent = this.nodes.get(options.parentId);
      if (!parent || !this._available(parent)) throw new Error(`invalid parent: ${options.parentId}`);
      if (parent.id === node.parentId) return parent.id;
      if (this._wouldCycle(id, parent.id)) throw new Error("reparent would create a cycle");
      if (parent.children.length >= this._regularLimit(parent)) {
        throw new Error(`parent is full: ${options.parentId}`);
      }
    } else {
      const parentId = this._pickParent(id);
      if (!parentId) return null;
      if (parentId === node.parentId) return parentId;
      parent = this.nodes.get(parentId);
    }
    if (parent.depth + 1 > this.maxDepth) return null;
    this._detach(node);
    this._attach(node, parent);
    if (options.now != null) this.lastMoveAt.set(id, Number(options.now));
    return parent.id;
  }

  removeNode(id) {
    const node = this.nodes.get(id);
    if (!node) return null;
    const orphaned = [...node.children];
    if (id === this.rootId) {
      // Removing the display/root closes the room. Children are returned as
      // orphaned ids so callers can tear down or report participants.
      this.closed = true;
      this._detach(node);
      for (const childId of orphaned) {
        const child = this.nodes.get(childId);
        if (child) child.parentId = null;
      }
      this.nodes.delete(id);
      this.rootId = null;
      return orphaned;
    }
    this._detach(node);
    for (const childId of orphaned) {
      const child = this.nodes.get(childId);
      if (child) child.parentId = null;
    }
    this.nodes.delete(id);
    this.lastMoveAt.delete(id);
    return orphaned;
  }

  recordMetric(id, metric = {}) {
    const node = this.nodes.get(id);
    if (!node) return null;
    if ("rttMs" in metric) node.rttMs = clampRtt(metric.rttMs, node.rttMs);
    if ("health" in metric) node.health = normalizeHealth(metric.health);
    if ("buffered" in metric) {
      const buffered = Number(metric.buffered);
      node.buffered = Number.isFinite(buffered) ? Math.max(0, buffered) : 0;
    }
    if ("state" in metric && typeof metric.state === "string") node.state = metric.state;
    if ("at" in metric && Number.isFinite(metric.at)) this.clock = Math.max(this.clock, metric.at);
    return cloneNode(node);
  }

  handleFailure(id, { now } = {}) {
    const failed = this.nodes.get(id);
    if (!failed) return [];
    const at = Number.isFinite(now) ? now : this.clock;

    if (id === this.rootId) {
      this.closed = true;
      const orphaned = [...failed.children];
      for (const childId of orphaned) {
        const child = this.nodes.get(childId);
        if (child) child.parentId = null;
      }
      this.nodes.delete(id);
      this.rootId = null;
      return [];
    }

    const orphaned = [...failed.children].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    this._detach(failed);
    for (const childId of orphaned) {
      const child = this.nodes.get(childId);
      if (child) child.parentId = null;
    }
    this.nodes.delete(id);
    this.lastMoveAt.delete(id);

    const excludeIds = new Set(orphaned);
    const assignments = [];
    for (const childId of orphaned) {
      const child = this.nodes.get(childId);
      if (!child) continue;
      const toParentId = this._pickParent(childId, { excludeIds, allowOverflow: true });
      if (!toParentId) continue;
      const parent = this.nodes.get(toParentId);
      if (!parent) continue;
      this._attach(child, parent);
      this.lastMoveAt.set(childId, at);
      assignments.push({
        nodeId: childId,
        fromParentId: id,
        toParentId,
        depth: child.depth,
      });
    }
    return assignments;
  }

  planRebalance({
    maxMoves = 1,
    now = this.clock,
    cooldownMs = DEFAULT_REBALANCE_COOLDOWN_MS,
    hysteresis = DEFAULT_HYSTERESIS,
  } = {}) {
    if (this.closed) return [];
    const limit = Math.max(0, Math.floor(Number(maxMoves) || 0));
    if (limit === 0) return [];
    const at = Number.isFinite(now) ? now : this.clock;
    const cooldown = Number.isFinite(cooldownMs) ? Math.max(0, cooldownMs) : DEFAULT_REBALANCE_COOLDOWN_MS;
    const margin = Number.isFinite(hysteresis) ? Math.max(0, hysteresis) : DEFAULT_HYSTERESIS;

    // Virtual child counts let a multi-move plan avoid oversubscribing targets
    // before the plans are actually applied.
    const virtualChildren = new Map();
    const childCount = (id) => virtualChildren.get(id) ?? this.nodes.get(id).children.length;

    const sources = [...this.nodes.values()]
      .filter((node) => node.children.length > 0)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

    const candidates = [];
    for (const source of sources) {
      const sourceHealth = normalizeHealth(source.health);
      const pressured =
        source.children.length >= TARGET_CHILDREN || sourceHealth !== "ok" || unavailableState(source.state);
      if (!pressured) continue;
      const sourceLast = this.lastMoveAt.get(source.id);
      if (sourceLast != null && at - sourceLast < cooldown) continue;

      const leaves = source.children
        .map((childId) => this.nodes.get(childId))
        .filter((child) => child && child.children.length === 0 && child.id !== this.rootId)
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

      for (const leaf of leaves) {
        const last = this.lastMoveAt.get(leaf.id);
        if (last != null && at - last < cooldown) continue;

        // Do not plan two moves for the same leaf in one pass.
        if (candidates.some((plan) => plan.nodeId === leaf.id)) continue;

        const rawOldScore = this._score(source, childCount(source.id));
        const oldScore = Number.isFinite(rawOldScore) ? rawOldScore : 10000;
        let best = null;
        for (const target of this.nodes.values()) {
          if (target.id === source.id || target.id === leaf.id) continue;
          const targetLast = this.lastMoveAt.get(target.id);
          if (targetLast != null && at - targetLast < cooldown) continue;
          if (!this._available(target)) continue;
          if (normalizeHealth(target.health) !== "ok") continue;
          if (this._wouldCycle(leaf.id, target.id)) continue;
          const targetLimit = this._regularLimit(target);
          if (childCount(target.id) >= targetLimit) continue;
          const newDepth = target.depth + 1;
          const sheddingOverflow = source.children.length > TARGET_CHILDREN;
          // Normal rebalances never increase depth. Root overflow shedding may
          // move one level deeper, but only when the combined parent cost drops.
          if (newDepth > leaf.depth && !sheddingOverflow) continue;
          if (newDepth > this.maxDepth) continue;

          const newScore = this._score(target, childCount(target.id) + 1);
          if (newDepth > leaf.depth && newScore >= oldScore) continue;
          const improvement = oldScore - newScore;
          if (!(improvement > margin)) continue;

          if (
            !best ||
            improvement > best.improvement ||
            (improvement === best.improvement && target.id < best.target.id)
          ) {
            best = { target, newScore, improvement };
          }
        }
        if (!best) continue;

        const reason =
          sourceHealth !== "ok" || unavailableState(source.state)
            ? "health"
            : source.children.length > TARGET_CHILDREN
              ? "overload"
              : "balance";
        candidates.push({
          nodeId: leaf.id,
          fromParentId: source.id,
          toParentId: best.target.id,
          oldDepth: leaf.depth,
          newDepth: best.target.depth + 1,
          improvement: Number(best.improvement.toFixed(3)),
          reason,
        });
        virtualChildren.set(best.target.id, childCount(best.target.id) + 1);
        virtualChildren.set(source.id, Math.max(0, childCount(source.id) - 1));
      }
    }

    candidates.sort((a, b) => {
      if (b.improvement !== a.improvement) return b.improvement - a.improvement;
      if (a.nodeId !== b.nodeId) return a.nodeId < b.nodeId ? -1 : 1;
      return a.toParentId < b.toParentId ? -1 : a.toParentId > b.toParentId ? 1 : 0;
    });
    return candidates.slice(0, limit);
  }

  applyPlan(plans, { now = this.clock } = {}) {
    const list = Array.isArray(plans) ? plans : plans ? [plans] : [];
    const applied = [];
    const at = Number.isFinite(now) ? now : this.clock;
    for (const plan of list) {
      if (!plan || !plan.nodeId || !plan.toParentId) continue;
      const leaf = this.nodes.get(plan.nodeId);
      const target = this.nodes.get(plan.toParentId);
      if (!leaf || !target) continue;
      if (leaf.id === this.rootId) continue;
      if (leaf.children.length !== 0) continue; // leaf-only rebalances
      if (leaf.parentId === target.id) continue;
      if (this._wouldCycle(leaf.id, target.id)) continue;
      if (!this._available(target)) continue;
      if (target.children.length >= this._regularLimit(target)) continue;
      if (target.depth + 1 > this.maxDepth) continue;

      const fromParentId = leaf.parentId;
      this._detach(leaf);
      this._attach(leaf, target);
      this.lastMoveAt.set(leaf.id, at);
      if (fromParentId != null) this.lastMoveAt.set(fromParentId, at);
      this.lastMoveAt.set(target.id, at);
      applied.push({
        nodeId: leaf.id,
        fromParentId,
        toParentId: target.id,
        oldDepth: plan.oldDepth ?? leaf.depth,
        newDepth: leaf.depth,
        improvement: plan.improvement ?? 0,
        reason: plan.reason || "rebalance",
      });
    }
    return applied;
  }

  applyMove(nodeId, newParentId, { now = this.clock } = {}) {
    const plan = { nodeId, toParentId: newParentId };
    return this.applyPlan([plan], { now });
  }

  rebalance(options = {}) {
    const plans = this.planRebalance(options);
    return this.applyPlan(plans, { now: options.now });
  }

  snapshot() {
    const nodes = [...this.nodes.values()]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((node) => {
        const copy = cloneNode(node);
        copy.children = [...copy.children].sort();
        return copy;
      });
    return {
      v: 1,
      rootId: this.rootId,
      closed: this.closed,
      nodeCount: nodes.length,
      nodes,
    };
  }

  toJSON() {
    return this.snapshot();
  }
}

export function createTopology(options = {}) {
  return new Topology(options);
}
