// Pure, DOM-free deterministic replay transcript + incremental batch codec for
// Retro Arcade spectator/late-join replay. The host records a compact ordered
// event log (launch/command events + fixed-step input frames + sync
// checkpoints); any tree node can store it and bootstrap a new child with it.
// No browser globals, no timers, no dependencies.

export const REPLAY_LOG_VERSION = 1;
export const BATCH_MAGIC = Object.freeze([0x52, 0x41, 0x42, 0x31]); // "RAB1"
export const COMMAND_KINDS = Object.freeze([
  "launch",
  "startRun",
  "reset",
  "pause",
  "resume",
  "retry",
  "switch",
]);
const COMMAND_SET = new Set(COMMAND_KINDS);

export const DEFAULT_LIMITS = Object.freeze({
  maxEvents: 100000,
  maxBytes: 8 * 1024 * 1024,
  maxPayloadBytes: 64 * 1024,
  maxBatchEvents: 100000,
});

const KIND_TO_CODE = Object.freeze({
  input: 0,
  launch: 1,
  startRun: 2,
  reset: 3,
  pause: 4,
  resume: 5,
  retry: 6,
  switch: 7,
  checkpoint: 8,
});
const CODE_TO_KIND = Object.freeze(
  Object.fromEntries(Object.entries(KIND_TO_CODE).map(([kind, code]) => [code, kind])),
);
const UNKNOWN_KIND_CODE = 255;
const TEXT_ENCODER = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;
const TEXT_DECODER = typeof TextDecoder !== "undefined" ? new TextDecoder() : null;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cloneJson(value) {
  if (value === undefined) return undefined;
  if (value === null || typeof value !== "object") return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return null;
  }
}

function utf8Encode(text) {
  if (TEXT_ENCODER) return TEXT_ENCODER.encode(text);
  const out = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
  }
  return Uint8Array.from(out);
}

function utf8Decode(bytes) {
  if (TEXT_DECODER) return TEXT_DECODER.decode(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) out += String.fromCharCode(bytes[i]);
  try {
    return decodeURIComponent(escape(out));
  } catch {
    return out;
  }
}

function toMask(value, label = "mask") {
  if (value == null) return 0;
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0 || number > 0x3ff) {
    throw new RangeError(`${label} must be an integer between 0 and 1023`);
  }
  return number;
}

function toNonNegativeInt(value, label = "value") {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) {
    throw new RangeError(`${label} must be a non-negative integer`);
  }
  return number;
}

export function canonicalStringify(value) {
  if (value === null || typeof value !== "object") {
    const encoded = JSON.stringify(value);
    return encoded === undefined ? "null" : encoded;
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalStringify(value[key])}`).join(",")}}`;
}

// Simple deterministic FNV-1a 32-bit hash rendered as 8 hex chars. Works in
// browsers and Node (no crypto/Buffer dependency).
export function simpleHash(value) {
  const text = typeof value === "string" ? value : canonicalStringify(value);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i) & 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function stateHash(state) {
  return simpleHash(state);
}

// ---------------------------------------------------------------------------
// Event normalization
// ---------------------------------------------------------------------------

export function normalizeEvent(input) {
  if (!isPlainObject(input)) throw new TypeError("event must be an object");
  const tick = toNonNegativeInt(input.tick, "tick");
  let kind = input.kind ?? input.type;
  if (typeof kind !== "string" || !kind) throw new TypeError("event kind is required");

  if (kind === "input") {
    const source = isPlainObject(input.payload) ? input.payload : input;
    const held = toMask(source.held, "held");
    const pressed = toMask(source.pressed, "pressed");
    const released = toMask(source.released, "released");
    const player = source.player == null ? 0 : toNonNegativeInt(source.player, "player");
    if (player > 255) throw new RangeError("player must be between 0 and 255");
    const payload = { held, pressed, released };
    if (player > 0) payload.player = player;
    return { tick, kind: "input", payload };
  }

  if (kind === "command") {
    const payload = isPlainObject(input.payload) ? input.payload : {};
    const name = input.command ?? payload.name;
    if (typeof name !== "string" || !COMMAND_SET.has(name)) {
      throw new TypeError(`unsupported command: ${String(name)}`);
    }
    const rest = { ...payload };
    delete rest.name;
    return { tick, kind: name, payload: rest };
  }

  if (COMMAND_SET.has(kind)) {
    const payload = input.payload == null ? {} : input.payload;
    if (!isPlainObject(payload)) throw new TypeError("command payload must be an object");
    return { tick, kind, payload: cloneJson(payload) || {} };
  }

  if (kind === "checkpoint") {
    const payload = input.payload == null ? {} : input.payload;
    if (!isPlainObject(payload)) throw new TypeError("checkpoint payload must be an object");
    return { tick, kind, payload: cloneJson(payload) || {} };
  }

  throw new TypeError(`unsupported event kind: ${kind}`);
}

function eventKey(event) {
  return `${event.tick}|${event.kind}|${canonicalStringify(event.payload)}`;
}

function estimateEventBytes(event) {
  return utf8Encode(JSON.stringify(event)).length + 8;
}

function getLimits(logOrOptions = {}) {
  const source = logOrOptions.limits || logOrOptions;
  return {
    maxEvents: Number.isInteger(source.maxEvents) && source.maxEvents > 0
      ? source.maxEvents
      : DEFAULT_LIMITS.maxEvents,
    maxBytes: Number.isInteger(source.maxBytes) && source.maxBytes > 0
      ? source.maxBytes
      : DEFAULT_LIMITS.maxBytes,
    maxPayloadBytes: Number.isInteger(source.maxPayloadBytes) && source.maxPayloadBytes > 0
      ? source.maxPayloadBytes
      : DEFAULT_LIMITS.maxPayloadBytes,
    maxBatchEvents: Number.isInteger(source.maxBatchEvents) && source.maxBatchEvents > 0
      ? source.maxBatchEvents
      : DEFAULT_LIMITS.maxBatchEvents,
  };
}

function sortEvents(events) {
  // Stable insertion sort by tick; equal ticks keep their insertion order.
  const out = events.map((event, index) => ({ event, index }));
  out.sort((a, b) => {
    if (a.event.tick !== b.event.tick) return a.event.tick - b.event.tick;
    return a.index - b.index;
  });
  return out.map((entry) => entry.event);
}

// ---------------------------------------------------------------------------
// Log
// ---------------------------------------------------------------------------

export function createReplayLog(options = {}) {
  if (!isPlainObject(options)) throw new TypeError("options must be an object");
  if (typeof options.gameId !== "string" || !options.gameId) {
    throw new TypeError("gameId must be a non-empty string");
  }
  const seed = options.seed ?? 1;
  if (!(typeof seed === "number" && Number.isFinite(seed)) && !(typeof seed === "string" && seed.length > 0)) {
    throw new TypeError("seed must be a finite number or non-empty string");
  }
  const playerCount = options.playerCount == null ? 1 : toNonNegativeInt(options.playerCount, "playerCount");
  const limits = getLimits(options.limits || options);

  const log = {
    v: REPLAY_LOG_VERSION,
    gameId: options.gameId,
    moduleHash: options.moduleHash ?? options.hash ?? null,
    moduleVersion: options.moduleVersion ?? options.version ?? null,
    seed,
    progress: options.progress === undefined ? null : cloneJson(options.progress),
    checkpoint: options.checkpoint === undefined ? null : cloneJson(options.checkpoint),
    playerCount,
    events: [],
    batchSeqs: [],
    nextSeq: Number.isInteger(options.nextSeq) && options.nextSeq > 0 ? options.nextSeq : 1,
    limits,
    byteEstimate: 0,
    overflowed: false,
    dropped: 0,
  };

  if (Array.isArray(options.events)) {
    for (const raw of options.events) {
      if (!recordEvent(log, raw)) break;
    }
  }
  return log;
}

export function recordEvent(log, input) {
  if (!isPlainObject(log) || !Array.isArray(log.events)) {
    throw new TypeError("invalid replay log");
  }
  const event = normalizeEvent(input);
  const limits = getLimits(log);
  const size = estimateEventBytes(event);
  if (size > limits.maxPayloadBytes) {
    throw new RangeError("replay event payload exceeds maxPayloadBytes");
  }
  if (log.events.length >= limits.maxEvents || log.byteEstimate + size > limits.maxBytes) {
    log.overflowed = true;
    log.dropped = (log.dropped || 0) + 1;
    return null;
  }
  // Insert in stable tick order.
  let index = log.events.length;
  while (index > 0 && log.events[index - 1].tick > event.tick) index -= 1;
  log.events.splice(index, 0, event);
  log.byteEstimate += size;
  return cloneJson(event);
}

// ---------------------------------------------------------------------------
// Batch codec
// ---------------------------------------------------------------------------

function writeVarint(bytes, value) {
  let n = Number(value);
  if (!Number.isInteger(n) || n < 0) throw new RangeError("varint requires a non-negative integer");
  while (n >= 0x80) {
    bytes.push((n & 0x7f) | 0x80);
    n = Math.floor(n / 128);
  }
  bytes.push(n);
}

function readVarint(bytes, state) {
  let result = 0;
  let multiplier = 1;
  for (let i = 0; i < 8; i += 1) {
    if (state.offset >= bytes.length) throw new RangeError("truncated varint");
    const byte = bytes[state.offset++];
    result += (byte & 0x7f) * multiplier;
    if ((byte & 0x80) === 0) {
      if (!Number.isSafeInteger(result)) throw new RangeError("varint overflow");
      return result;
    }
    multiplier *= 128;
  }
  throw new RangeError("varint too long");
}

function zigzagEncode(value) {
  return value >= 0 ? value * 2 : -value * 2 - 1;
}

function zigzagDecode(value) {
  return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
}

function normalizeBatch(batch, limits = DEFAULT_LIMITS) {
  if (!isPlainObject(batch)) throw new TypeError("batch must be an object");
  const seq = toNonNegativeInt(batch.seq, "batch seq");
  if (!Array.isArray(batch.events)) throw new TypeError("batch events must be an array");
  if (batch.events.length > limits.maxBatchEvents) throw new RangeError("batch too large");
  const events = batch.events.map((event) => normalizeEvent(event));
  let baseTick = batch.baseTick == null
    ? (events.length > 0 ? events[0].tick : 0)
    : toNonNegativeInt(batch.baseTick, "batch baseTick");
  return { v: REPLAY_LOG_VERSION, seq, baseTick, events };
}

function encodeBinary(batch) {
  const bytes = [...BATCH_MAGIC, REPLAY_LOG_VERSION];
  writeVarint(bytes, batch.seq);
  writeVarint(bytes, batch.baseTick);
  writeVarint(bytes, batch.events.length);
  let prevTick = batch.baseTick;
  for (const event of batch.events) {
    writeVarint(bytes, zigzagEncode(event.tick - prevTick));
    prevTick = event.tick;
    const code = KIND_TO_CODE[event.kind];
    if (event.kind === "input") {
      const { held = 0, pressed = 0, released = 0, player = 0 } = event.payload;
      bytes.push(0); // kind code: input
      bytes.push(player > 0 ? 0x01 : 0x00);
      writeVarint(bytes, held);
      writeVarint(bytes, pressed);
      writeVarint(bytes, released);
      if (player > 0) writeVarint(bytes, player);
      continue;
    }
    if (code === undefined) {
      bytes.push(UNKNOWN_KIND_CODE);
      const kindBytes = utf8Encode(event.kind);
      writeVarint(bytes, kindBytes.length);
      for (const byte of kindBytes) bytes.push(byte);
    } else {
      bytes.push(code);
    }
    const payloadText = Object.keys(event.payload).length === 0
      ? ""
      : canonicalStringify(event.payload);
    const payloadBytes = payloadText ? utf8Encode(payloadText) : new Uint8Array(0);
    writeVarint(bytes, payloadBytes.length);
    for (const byte of payloadBytes) bytes.push(byte);
  }
  return Uint8Array.from(bytes);
}

function encodeJson(batch) {
  const compactEvents = batch.events.map((event) => {
    const code = KIND_TO_CODE[event.kind];
    if (event.kind === "input") {
      const { held = 0, pressed = 0, released = 0, player = 0 } = event.payload;
      const row = [event.tick, 0, held, pressed, released];
      if (player > 0) row.push(player);
      return row;
    }
    if (code === undefined) return [event.tick, UNKNOWN_KIND_CODE, event.kind, event.payload];
    return [event.tick, code, event.payload];
  });
  return JSON.stringify({ v: REPLAY_LOG_VERSION, s: batch.seq, b: batch.baseTick, e: compactEvents });
}

export function encodeBatch(batch, { format = "binary", limits = DEFAULT_LIMITS } = {}) {
  const normalized = normalizeBatch(batch, getLimits(limits));
  if (format === "json") return encodeJson(normalized);
  if (format === "binary" || format == null) return encodeBinary(normalized);
  throw new TypeError(`unsupported batch format: ${format}`);
}

function decodeBinary(bytes, limits) {
  if (bytes.length < 7) return null;
  for (let i = 0; i < BATCH_MAGIC.length; i += 1) {
    if (bytes[i] !== BATCH_MAGIC[i]) return null;
  }
  if (bytes[4] !== REPLAY_LOG_VERSION) return null;
  try {
    const state = { offset: 5 };
    const seq = readVarint(bytes, state);
    const baseTick = readVarint(bytes, state);
    const count = readVarint(bytes, state);
    if (count > limits.maxBatchEvents) return null;
    const events = [];
    let prevTick = baseTick;
    for (let i = 0; i < count; i += 1) {
      if (state.offset >= bytes.length) return null;
      const tickDelta = zigzagDecode(readVarint(bytes, state));
      const tick = prevTick + tickDelta;
      if (!Number.isSafeInteger(tick) || tick < 0) return null;
      prevTick = tick;
      if (state.offset >= bytes.length) return null;
      const code = bytes[state.offset++];
      if (code === 0) {
        if (state.offset >= bytes.length) return null;
        const flags = bytes[state.offset++];
        if (flags & ~0x01) return null;
        const held = readVarint(bytes, state);
        const pressed = readVarint(bytes, state);
        const released = readVarint(bytes, state);
        if (held > 0x3ff || pressed > 0x3ff || released > 0x3ff) return null;
        const payload = { held, pressed, released };
        if (flags & 0x01) {
          const player = readVarint(bytes, state);
          if (player > 255) return null;
          if (player > 0) payload.player = player;
        }
        events.push({ tick, kind: "input", payload });
        continue;
      }
      let kind;
      if (code === UNKNOWN_KIND_CODE) {
        const kindLength = readVarint(bytes, state);
        if (kindLength <= 0 || kindLength > 256 || state.offset + kindLength > bytes.length) return null;
        const kindBytes = bytes.subarray(state.offset, state.offset + kindLength);
        state.offset += kindLength;
        kind = utf8Decode(kindBytes);
        if (!kind) return null;
        if (kind === "input" || KIND_TO_CODE[kind] !== undefined) return null;
      } else {
        kind = CODE_TO_KIND[code];
        if (!kind) return null;
      }
      const payloadLength = readVarint(bytes, state);
      if (payloadLength > limits.maxPayloadBytes) return null;
      if (state.offset + payloadLength > bytes.length) return null;
      let payload = {};
      if (payloadLength > 0) {
        const payloadBytes = bytes.subarray(state.offset, state.offset + payloadLength);
        state.offset += payloadLength;
        try {
          payload = JSON.parse(utf8Decode(payloadBytes));
        } catch {
          return null;
        }
        if (!isPlainObject(payload)) return null;
      }
      events.push({ tick, kind, payload });
    }
    return { v: REPLAY_LOG_VERSION, seq, baseTick, events };
  } catch {
    return null;
  }
}

function decodeCompactJson(text, limits) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed) || parsed.v !== REPLAY_LOG_VERSION) return null;
  const seq = parsed.s ?? parsed.seq;
  const baseTick = parsed.b ?? parsed.baseTick;
  const rows = parsed.e ?? parsed.events;
  if (!Number.isInteger(seq) || seq < 0) return null;
  if (!Number.isInteger(baseTick) || baseTick < 0) return null;
  if (!Array.isArray(rows) || rows.length > limits.maxBatchEvents) return null;

  const events = [];
  for (const row of rows) {
    if (Array.isArray(row)) {
      if (row.length < 2) return null;
      const [tick, code, a, b, c] = row;
      if (!Number.isInteger(tick) || tick < 0) return null;
      if (code === 0) {
        const held = toMask(a);
        const pressed = toMask(b);
        const released = toMask(c);
        const player = row.length > 5 ? toNonNegativeInt(row[5], "player") : 0;
        if (player > 255) return null;
        const payload = { held, pressed, released };
        if (player > 0) payload.player = player;
        events.push({ tick, kind: "input", payload });
        continue;
      }
      if (code === UNKNOWN_KIND_CODE) {
        if (row.length < 4 || typeof row[2] !== "string" || !isPlainObject(row[3])) return null;
        events.push({ tick, kind: row[2], payload: row[3] });
        continue;
      }
      const kind = CODE_TO_KIND[code];
      if (!kind || kind === "input") return null;
      if (row.length < 3 || !isPlainObject(row[2])) return null;
      events.push({ tick, kind, payload: row[2] });
    } else if (isPlainObject(row) && ("seq" in parsed || "baseTick" in parsed)) {
      events.push(normalizeEvent(row));
    } else {
      return null;
    }
  }
  return { v: REPLAY_LOG_VERSION, seq, baseTick, events };
}

export function decodeBatch(data, { limits = DEFAULT_LIMITS } = {}) {
  const resolvedLimits = getLimits(limits);
  try {
    let bytes = null;
    if (data instanceof Uint8Array) bytes = data;
    else if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
    else if (ArrayBuffer.isView(data)) bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    else if (typeof data === "string") return decodeCompactJson(data, resolvedLimits);
    else return null;
    return decodeBinary(bytes, resolvedLimits);
  } catch {
    return null;
  }
}

export function createBatch(log, events, options = {}) {
  if (!isPlainObject(log) || !Array.isArray(log.events)) throw new TypeError("invalid replay log");
  const list = Array.isArray(events) ? events : events == null ? log.events.slice(-1) : [events];
  const normalized = list.map((event) => normalizeEvent(event));
  const seq = options.seq == null ? log.nextSeq || 1 : toNonNegativeInt(options.seq, "seq");
  const baseTick = options.baseTick == null
    ? (normalized.length > 0 ? normalized[0].tick : 0)
    : toNonNegativeInt(options.baseTick, "baseTick");
  log.nextSeq = Math.max(log.nextSeq || 1, seq + 1);
  return { v: REPLAY_LOG_VERSION, seq, baseTick, events: normalized };
}

// ---------------------------------------------------------------------------
// Merging / late join / hashing
// ---------------------------------------------------------------------------

function coalesceBatches(existing, incoming) {
  const bySeq = new Map();
  const order = [];
  const add = (batch) => {
    const normalized = normalizeBatch(batch);
    const current = bySeq.get(normalized.seq);
    if (!current) {
      bySeq.set(normalized.seq, normalized);
      order.push(normalized.seq);
      return;
    }
    // Same seq received twice: union events without duplicates, then sort.
    const seen = new Set(current.events.map(eventKey));
    for (const event of normalized.events) {
      const key = eventKey(event);
      if (seen.has(key)) continue;
      seen.add(key);
      current.events.push(event);
    }
    current.events = sortEvents(current.events);
  };
  for (const batch of existing) add(batch);
  for (const batch of incoming) add(batch);
  return order
    .sort((a, b) => a - b)
    .map((seq) => bySeq.get(seq));
}

export function mergeBatches(target, incoming, options = {}) {
  const incomingList = (Array.isArray(incoming) ? incoming : incoming ? [incoming] : []).map((batch) => {
    if (batch instanceof Uint8Array || batch instanceof ArrayBuffer || typeof batch === "string") {
      const decoded = decodeBatch(batch, options);
      if (!decoded) throw new TypeError("malformed batch");
      return decoded;
    }
    return batch;
  });

  if (Array.isArray(target)) {
    return coalesceBatches(target, incomingList);
  }
  if (!isPlainObject(target) || !Array.isArray(target.events)) {
    throw new TypeError("mergeBatches target must be a replay log or batch array");
  }

  const existingSeqs = new Set((target.batchSeqs || []).map((seq) => Number(seq)));
  const existingKeys = new Set(target.events.map(eventKey));
  const applied = [];
  const skipped = [];
  let duplicateEvents = 0;

  const normalizedIncoming = coalesceBatches([], incomingList);
  for (const batch of normalizedIncoming) {
    if (existingSeqs.has(batch.seq)) {
      skipped.push(batch.seq);
      continue;
    }
    let recorded = 0;
    for (const event of batch.events) {
      const key = eventKey(event);
      if (existingKeys.has(key)) {
        duplicateEvents += 1;
        continue;
      }
      const accepted = recordEvent(target, event);
      if (!accepted) break;
      existingKeys.add(key);
      recorded += 1;
    }
    existingSeqs.add(batch.seq);
    target.batchSeqs = [...existingSeqs].sort((a, b) => a - b);
    target.nextSeq = Math.max(target.nextSeq || 1, batch.seq + 1);
    applied.push(batch.seq);
  }

  return {
    log: target,
    applied,
    skipped,
    duplicateEvents,
    overflowed: Boolean(target.overflowed),
  };
}

export function buildLateJoinPayload(log, options = {}) {
  if (!isPlainObject(log) || !Array.isArray(log.events)) throw new TypeError("invalid replay log");
  const events = log.events
    .map((event) => normalizeEvent(event))
    .sort((a, b) => a.tick - b.tick)
    .map((event) => cloneJson(event));
  const header = {
    gameId: log.gameId,
    moduleHash: log.moduleHash ?? null,
    moduleVersion: log.moduleVersion ?? null,
    seed: log.seed,
    progress: log.progress ?? null,
    checkpoint: log.checkpoint ?? null,
    playerCount: log.playerCount ?? 1,
  };
  const lastTick = events.length > 0 ? events[events.length - 1].tick : 0;
  const payload = {
    v: REPLAY_LOG_VERSION,
    type: "late-join",
    header: cloneJson(header),
    tick: lastTick,
    seq: Math.max(0, (log.nextSeq || 1) - 1),
    nextSeq: log.nextSeq || 1,
    events,
    hash: sessionHash({ ...header, events }),
  };
  if (Number.isFinite(options.maxBytes) && options.maxBytes > 0) {
    if (canonicalStringify(payload).length > options.maxBytes) {
      throw new RangeError("late-join payload exceeds maxBytes");
    }
  }
  return payload;
}

export function restoreReplayLog(payload, options = {}) {
  if (!isPlainObject(payload)) throw new TypeError("invalid late-join payload");
  const header = payload.header && isPlainObject(payload.header) ? payload.header : payload;
  const log = createReplayLog({
    gameId: header.gameId,
    moduleHash: header.moduleHash ?? null,
    moduleVersion: header.moduleVersion ?? null,
    seed: header.seed ?? 1,
    progress: header.progress ?? null,
    checkpoint: header.checkpoint ?? null,
    playerCount: header.playerCount ?? 1,
    nextSeq: payload.nextSeq ?? (payload.seq != null ? Number(payload.seq) + 1 : 1),
    limits: options.limits || options,
  });
  const events = Array.isArray(payload.events) ? payload.events : [];
  for (const event of events) {
    if (!recordEvent(log, event)) break;
  }
  if (Array.isArray(payload.batchSeqs)) {
    log.batchSeqs = payload.batchSeqs
      .filter((seq) => Number.isInteger(seq) && seq >= 0)
      .sort((a, b) => a - b);
  }
  return log;
}

export function sessionHash(log) {
  if (!isPlainObject(log)) throw new TypeError("sessionHash requires a replay log or payload");
  const header = log.header && isPlainObject(log.header) ? log.header : log;
  const events = Array.isArray(log.events) ? log.events : [];
  return simpleHash({
    v: REPLAY_LOG_VERSION,
    gameId: header.gameId ?? null,
    moduleHash: header.moduleHash ?? null,
    moduleVersion: header.moduleVersion ?? null,
    seed: header.seed ?? null,
    progress: header.progress ?? null,
    checkpoint: header.checkpoint ?? null,
    playerCount: header.playerCount ?? 1,
    events: events.map((event) => normalizeEvent(event)),
  });
}

export function replayLogSummary(log) {
  const events = Array.isArray(log?.events) ? log.events : [];
  let inputs = 0;
  let commands = 0;
  let checkpoints = 0;
  for (const event of events) {
    if (event.kind === "input") inputs += 1;
    else if (event.kind === "checkpoint") checkpoints += 1;
    else commands += 1;
  }
  return {
    v: REPLAY_LOG_VERSION,
    gameId: log?.gameId ?? null,
    events: events.length,
    inputs,
    commands,
    checkpoints,
    lastTick: events.length > 0 ? events[events.length - 1].tick : 0,
    hash: events.length > 0 || log?.gameId ? sessionHash(log) : null,
  };
}
