// Host-side replay transcript manager for Retro Arcade spectator playback.
// Wraps the pure replay-log codec with batching, late-join snapshots and sync
// checkpoints. No DOM or network access: callers inject batch/control senders.
import {
  buildLateJoinPayload,
  createBatch,
  createReplayLog,
  encodeBatch,
  recordEvent,
  replayLogSummary,
  stateHash,
} from "./replay-log.js";

export const REPLAY_MODULE_VERSION = "1";
export const REPLAY_FLUSH_INTERVAL_MS = 100;
export const REPLAY_MAX_PENDING_EVENTS = 64;
export const REPLAY_SYNC_INTERVAL_MS = 1000;

function toMask(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return (n | 0) & 0x3ff;
}

export class ReplayHost {
  constructor({ onBatch = null, onControl = null, limits = undefined } = {}) {
    this.onBatch = typeof onBatch === "function" ? onBatch : null;
    this.onControl = typeof onControl === "function" ? onControl : null;
    this.limits = limits || undefined;
    this.log = null;
    this.pending = [];
    this.lastFlushAt = 0;
    this.lastSyncAt = 0;
    this.recorded = { 1: { held: 0, pressed: 0, released: 0 }, 2: { held: 0, pressed: 0, released: 0 } };
    this.active = false;
  }

  get currentLog() {
    return this.log;
  }

  get gameId() {
    return this.log ? this.log.gameId : null;
  }

  launch({ gameId, moduleVersion = REPLAY_MODULE_VERSION, seed = 1, progress = null, checkpoint = null, playerCount = 1 } = {}) {
    if (typeof gameId !== "string" || !gameId) throw new TypeError("replay launch requires gameId");
    this.log = createReplayLog({
      gameId,
      moduleVersion,
      seed,
      progress: progress ?? null,
      checkpoint: checkpoint ?? null,
      playerCount: playerCount === 2 ? 2 : 1,
      limits: this.limits,
    });
    this.pending = [];
    this.lastFlushAt = 0;
    this.lastSyncAt = 0;
    this.recorded = { 1: { held: 0, pressed: 0, released: 0 }, 2: { held: 0, pressed: 0, released: 0 } };
    this.active = true;
    // Record a launch marker in the transcript alongside the log header.
    this._record({
      tick: 0,
      kind: "launch",
      payload: {
        moduleVersion,
        seed,
        playerCount: playerCount === 2 ? 2 : 1,
      },
    });
    return this.log;
  }

  clear() {
    this.active = false;
    this.log = null;
    this.pending = [];
    this.lastFlushAt = 0;
    this.lastSyncAt = 0;
    this.recorded = { 1: { held: 0, pressed: 0, released: 0 }, 2: { held: 0, pressed: 0, released: 0 } };
  }

  setPlayerCount(count) {
    if (!this.log) return false;
    const next = count === 2 ? 2 : 1;
    if (this.log.playerCount === next) return false;
    this.log.playerCount = next;
    return true;
  }

  _record(event) {
    if (!this.log) return null;
    const stored = recordEvent(this.log, event);
    if (!stored) return null;
    this.pending.push(stored);
    return stored;
  }

  recordCommand(kind, payload = {}, tick = 0) {
    if (!this.log) return null;
    const safeTick = Math.max(0, Math.floor(Number(tick) || 0));
    return this._record({ tick: safeTick, kind, payload: payload && typeof payload === "object" ? payload : {} });
  }

  recordInput(tick, player, frame) {
    if (!this.log) return null;
    const p = player === 2 ? 2 : 1;
    const safeTick = Math.max(0, Math.floor(Number(tick) || 0));
    const prev = this.recorded[p];
    const held = frame ? toMask(frame.held) : 0;
    const pressed = frame ? toMask(frame.pressed) : 0;
    const released = frame ? toMask(frame.released) : 0;
    let recordReleased = released;
    if (!frame) {
      // Player disappeared / was cleared: emit a releasing frame only if the
      // previous recorded held mask was non-zero.
      if (prev.held === 0 && prev.pressed === 0 && prev.released === 0) return null;
      recordReleased = released || prev.held;
    }
    if (held === prev.held && pressed === 0 && recordReleased === 0) return null;
    if (held === prev.held && pressed === prev.pressed && recordReleased === prev.released) return null;
    this.recorded[p] = { held, pressed, released: recordReleased };
    return this._record({
      tick: safeTick,
      kind: "input",
      payload: { held, pressed, released: recordReleased, player: p },
    });
  }

  recordInputs(tick, p1Frame, p2Frame = null) {
    const out = [];
    const one = this.recordInput(tick, 1, p1Frame);
    if (one) out.push(one);
    const two = this.recordInput(tick, 2, p2Frame);
    if (two) out.push(two);
    return out;
  }

  discardPending() {
    this.pending = [];
  }

  buildLateJoinPayload() {
    if (!this.log) return null;
    try {
      return buildLateJoinPayload(this.log);
    } catch {
      return null;
    }
  }

  flush(now = 0, force = false) {
    if (!this.log || this.pending.length === 0) return null;
    const at = Number.isFinite(now) ? now : 0;
    if (!force && this.pending.length < REPLAY_MAX_PENDING_EVENTS && at - this.lastFlushAt < REPLAY_FLUSH_INTERVAL_MS) {
      return null;
    }
    this.lastFlushAt = at;
    const events = this.pending;
    this.pending = [];
    try {
      const batch = createBatch(this.log, events, { seq: this.log.nextSeq || 1 });
      const bytes = encodeBatch(batch, { format: "binary" });
      if (this.onBatch) this.onBatch(bytes, batch);
      return bytes;
    } catch {
      return null;
    }
  }

  makeSync(state, tick = 0) {
    if (!state || typeof state !== "object") return null;
    const score = Number.isFinite(Number(state.score)) ? Math.max(0, Math.floor(Number(state.score))) : 0;
    return {
      __arcadeP2P: true,
      type: "sync",
      tick: Math.max(0, Math.floor(Number(tick) || 0)),
      hash: stateHash(state),
      score,
      label: state.label != null ? String(state.label) : "",
      stateName: state.state != null ? String(state.state) : "",
    };
  }

  maybeSync(now, tick, state, { force = false } = {}) {
    if (!this.log || !state) return null;
    const at = Number.isFinite(now) ? now : 0;
    if (!force && at - this.lastSyncAt < REPLAY_SYNC_INTERVAL_MS) return null;
    this.lastSyncAt = at;
    const msg = this.makeSync(state, tick);
    if (msg && this.onControl) this.onControl(msg);
    return msg;
  }

  summary() {
    if (!this.log) return null;
    const summary = replayLogSummary(this.log);
    return {
      ...summary,
      playerCount: this.log.playerCount,
      moduleVersion: this.log.moduleVersion ?? null,
      pending: this.pending.length,
      nextSeq: this.log.nextSeq || 1,
    };
  }
}

export function createReplayHost(options = {}) {
  return new ReplayHost(options);
}
