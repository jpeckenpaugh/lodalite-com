// Pure Node tests for the reusable Retro Arcade multiplayer libraries:
// binary distribution tree topology, deterministic replay log/batch codec, and
// the browser P2P transport module's syntax / transport shape (no DOM).
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import {
  MAX_PARTICIPANTS,
  MAX_OVERFLOW,
  TARGET_CHILDREN,
  Topology,
  createTopology,
  normalizeHealth,
} from "../../arcade/multiplayer/topology.js";
import {
  COMMAND_KINDS,
  buildLateJoinPayload,
  createBatch,
  createReplayLog,
  decodeBatch,
  encodeBatch,
  mergeBatches,
  normalizeEvent,
  recordEvent,
  replayLogSummary,
  restoreReplayLog,
  sessionHash,
  simpleHash,
  stateHash,
} from "../../arcade/multiplayer/replay-log.js";
import {
  DEFAULT_ICE_SERVERS,
  createPeerLink,
  createRelayTransport,
  parseIncomingMessage,
} from "../../shared/p2p.js";

function ids(prefix, count, pad = 2) {
  const out = [];
  for (let i = 1; i <= count; i += 1) out.push(`${prefix}${String(i).padStart(pad, "0")}`);
  return out;
}

// ---------------------------------------------------------------------------
// Topology
// ---------------------------------------------------------------------------

test("topology constants and root record", () => {
  assert.equal(MAX_PARTICIPANTS, 14);
  assert.equal(TARGET_CHILDREN, 2);
  assert.equal(MAX_OVERFLOW, 4);
  const topology = createTopology({ rootId: "display" });
  const root = topology.getNode("display");
  assert.equal(root.role, "display");
  assert.equal(root.parentId, null);
  assert.deepEqual(root.children, []);
  assert.equal(root.depth, 0);
  assert.equal(root.health, "ok");
  assert.equal(root.childCap, MAX_OVERFLOW);
  assert.equal(normalizeHealth(0.9), "ok");
  assert.equal(normalizeHealth("sick"), "poor");
});

test("topology binary fill order for 13 nodes (14 total) and depth limits", () => {
  const topology = createTopology({ rootId: "r" });
  const [n01, n02, n03, n04, n05, n06, n07, n08, n09, n10, n11, n12, n13] = ids("n", 13);
  for (const id of ids("n", 13)) topology.addNode(id, { role: "spectator" });

  assert.equal(topology.size, 14);
  // First two guests become root children.
  assert.deepEqual(topology.childrenOf("r").sort(), [n01, n02]);
  // Next four fill depth 2 (two under each root child).
  assert.deepEqual(topology.childrenOf(n01).sort(), [n03, n05]);
  assert.deepEqual(topology.childrenOf(n02).sort(), [n04, n06]);
  // Remaining seven fill depth 3 breadth-first (2,2,2,1).
  assert.deepEqual(topology.childrenOf(n03).sort(), [n07, n11]);
  assert.deepEqual(topology.childrenOf(n04).sort(), [n08, n12]);
  assert.deepEqual(topology.childrenOf(n05).sort(), [n09, n13]);
  assert.deepEqual(topology.childrenOf(n06).sort(), [n10].sort());
  assert.equal(topology.getNode(n07).depth, 3);
  assert.equal(topology.getNode(n13).depth, 3);
  assert.equal(topology.getNode(n01).depth, 1);
  assert.equal(topology.getNode(n04).depth, 2);

  // Every non-root node has depth parent+1.
  for (const node of topology.snapshot().nodes) {
    if (node.id === "r") continue;
    assert.equal(node.depth, topology.getNode(node.parentId).depth + 1, node.id);
  }

  // 15th participant is rejected.
  assert.throws(() => topology.addNode("n14"), /participant limit/i);
  assert.equal(topology.size, 14);
});

test("topology root overflow only when no regular slot, capped at 4", () => {
  const topology = createTopology({ rootId: "r" });
  const root = topology.getNode("r");
  assert.equal(root.childCap, 4);

  // childCap 0 nodes cannot accept children, forcing root overflow.
  topology.addNode("a", { childCap: 0 });
  topology.addNode("b", { childCap: 0 });
  assert.deepEqual(topology.childrenOf("r"), ["a", "b"]);
  topology.addNode("c", { childCap: 0 });
  topology.addNode("d", { childCap: 0 });
  assert.deepEqual(topology.childrenOf("r"), ["a", "b", "c", "d"]);
  assert.equal(topology.getNode("c").depth, 1);
  assert.equal(topology.getNode("d").depth, 1);
  assert.throws(() => topology.addNode("e"), /no available parent/i);
  assert.equal(topology.size, 5);

  // When a regular slot exists, it is preferred over root overflow.
  const normal = createTopology({ rootId: "r" });
  normal.addNode("a");
  normal.addNode("b");
  normal.addNode("c");
  assert.deepEqual(normal.childrenOf("r"), ["a", "b"]);
  assert.equal(normal.getParentId("c"), "a");
  assert.equal(normal.getNode("c").depth, 2);
});

test("topology maxDepth prevents deeper attachment", () => {
  const topology = createTopology({ rootId: "r", maxDepth: 2 });
  topology.addNode("a");
  topology.addNode("b");
  assert.equal(topology.getNode("a").depth, 1);
  topology.addNode("a1", { parentId: "a" });
  topology.addNode("a2", { parentId: "a" });
  topology.addNode("b1", { parentId: "b" });
  topology.addNode("b2", { parentId: "b" });
  assert.equal(topology.getNode("a1").depth, 2);
  assert.equal(topology.getNode("b2").depth, 2);
  // No depth-3 node is ever created; root overflow can hold up to 4 depth-1
  // children, each of which can still take depth-2 children, capping the tree
  // at 1 + 4 + 8 = 13 nodes under maxDepth 2.
  for (let i = 1; i <= 6; i += 1) topology.addNode(`o${i}`);
  assert.equal(topology.size, 13);
  for (const node of topology.snapshot().nodes) assert.ok(node.depth <= 2, node.id);
  assert.throws(() => topology.addNode("tooDeep"), /no available parent/i);
  assert.equal(topology.size, 13);
});

test("topology prevents cycles and rejects root reparenting", () => {
  const topology = createTopology({ rootId: "r" });
  topology.addNode("a");
  topology.addNode("a1", { parentId: "a" });
  topology.addNode("a2", { parentId: "a1" });
  assert.throws(() => topology.assignParent("r", { parentId: "a" }), /root/i);
  assert.throws(() => topology.assignParent("a", { parentId: "a2" }), /cycle/i);
  assert.throws(() => topology.assignParent("a", { parentId: "a1" }), /cycle/i);
  assert.throws(() => topology.addNode("x", { parentId: "a1" }) && topology.assignParent("x", { parentId: "x" }), /cycle|invalid/i);
  // Existing tree remains acyclic.
  const seen = new Set();
  for (const node of topology.snapshot().nodes) {
    let cursor = node.id;
    const local = new Set();
    while (cursor) {
      assert.ok(!local.has(cursor), `cycle at ${cursor}`);
      local.add(cursor);
      const parentId = topology.getParentId(cursor);
      cursor = parentId;
    }
    seen.add(node.id);
  }
  assert.equal(seen.size, 5);
});

test("topology rebalance: leaf-only move from full parent to empty sibling", () => {
  const topology = createTopology({ rootId: "r" });
  topology.addNode("a");
  topology.addNode("b");
  topology.addNode("a1", { parentId: "a" });
  topology.addNode("a2", { parentId: "a" });

  const plan = topology.planRebalance({ maxMoves: 1, now: 0, cooldownMs: 0, hysteresis: 5 });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].fromParentId, "a");
  assert.equal(plan[0].toParentId, "b");
  assert.equal(plan[0].nodeId, "a1");
  assert.equal(plan[0].reason, "balance");
  assert.equal(plan[0].oldDepth, plan[0].newDepth);

  const applied = topology.applyPlan(plan, { now: 0 });
  assert.equal(applied.length, 1);
  assert.deepEqual(topology.childrenOf("a"), ["a2"]);
  assert.deepEqual(topology.childrenOf("b"), ["a1"]);
  assert.equal(topology.getNode("a1").depth, 2);

  // Non-leaf nodes are never moved: simulate a stale plan for a parent node.
  const stale = topology.applyMove("a", "b", { now: 0 });
  assert.equal(stale.length, 0);
  assert.equal(topology.getParentId("a"), "r");

  // After balancing, no further moves are needed.
  const again = topology.planRebalance({ maxMoves: 2, now: 10000, cooldownMs: 0 });
  assert.deepEqual(again, []);
});

test("topology rebalance sheds overloaded and poor-health parents", () => {
  // Root overflow child may move one level deeper when cost drops.
  const overflow = createTopology({ rootId: "r" });
  overflow.addNode("a");
  overflow.addNode("b");
  overflow.addNode("c", { parentId: "r" }); // explicit temporary root overflow
  assert.equal(overflow.childrenOf("r").length, 3);
  const overflowPlan = overflow.planRebalance({ maxMoves: 1, now: 0, cooldownMs: 0 });
  assert.equal(overflowPlan.length, 1);
  assert.equal(overflowPlan[0].fromParentId, "r");
  assert.ok(["a", "b"].includes(overflowPlan[0].toParentId));
  assert.notEqual(overflowPlan[0].nodeId, overflowPlan[0].toParentId);
  assert.equal(overflowPlan[0].reason, "overload");
  overflow.applyPlan(overflowPlan, { now: 0 });
  assert.equal(overflow.childrenOf("r").length, 2);
  assert.equal(overflow.getNode(overflowPlan[0].nodeId).depth, 2);
  assert.equal(overflow.getParentId(overflowPlan[0].nodeId), overflowPlan[0].toParentId);

  // Poor-health parent sheds leaf to healthy same-depth sibling.
  const health = createTopology({ rootId: "r" });
  health.addNode("sick");
  health.addNode("well");
  health.addNode("s1", { parentId: "sick" });
  health.addNode("s2", { parentId: "sick" });
  health.recordMetric("sick", { health: "poor", rttMs: 20 });
  const healthPlan = health.planRebalance({ maxMoves: 1, now: 0, cooldownMs: 5000 });
  assert.equal(healthPlan.length, 1);
  assert.equal(healthPlan[0].fromParentId, "sick");
  assert.equal(healthPlan[0].toParentId, "well");
  assert.equal(healthPlan[0].reason, "health");
  health.applyPlan(healthPlan, { now: 1000 });
  assert.equal(health.getParentId("s1"), "well");

  // Cooldown blocks immediately moving a second leaf from the still-sick node.
  assert.deepEqual(health.planRebalance({ maxMoves: 1, now: 2000, cooldownMs: 5000 }), []);
  const later = health.planRebalance({ maxMoves: 1, now: 7000, cooldownMs: 5000 });
  // "well" now has one child and "sick" has one leaf; a move to well would not
  // improve the score, so either no move or a valid non-cycle move is fine.
  for (const move of later) {
    assert.equal(move.fromParentId, "sick");
    assert.notEqual(move.toParentId, "s1");
  }
});

test("topology rebalance rejects moves that increase depth", () => {
  const topology = createTopology({ rootId: "r" });
  topology.addNode("a");
  topology.addNode("b");
  topology.addNode("a1", { parentId: "a" });
  topology.addNode("a2", { parentId: "a" });
  topology.addNode("b1", { parentId: "b" });
  topology.addNode("b2", { parentId: "b" });
  // "a" is sick (large penalty) but the only free slots are one level deeper
  // (under b1/b2), which would increase a1/a2 depth from 2 to 3.
  topology.recordMetric("a", { health: "poor" });
  const plan = topology.planRebalance({ maxMoves: 2, now: 0, cooldownMs: 0 });
  assert.deepEqual(plan, []);
  assert.equal(topology.getParentId("a1"), "a");
});

test("topology handleFailure reparents orphaned children without cycles", () => {
  const topology = createTopology({ rootId: "r" });
  topology.addNode("a");
  topology.addNode("b");
  topology.addNode("a1", { parentId: "a" });
  topology.addNode("a2", { parentId: "a" });
  topology.addNode("a1x", { parentId: "a1" });

  const assignments = topology.handleFailure("a", { now: 100 });
  assert.equal(topology.hasNode("a"), false);
  assert.equal(assignments.length, 2);
  const byNode = Object.fromEntries(assignments.map((entry) => [entry.nodeId, entry]));
  assert.ok(byNode.a1 && byNode.a2);
  assert.equal(byNode.a1.fromParentId, "a");
  assert.equal(byNode.a2.fromParentId, "a");
  assert.ok(topology.hasNode(byNode.a1.toParentId));
  assert.ok(topology.hasNode(byNode.a2.toParentId));
  assert.notEqual(byNode.a1.toParentId, "a1");
  assert.notEqual(byNode.a2.toParentId, "a2");

  // Subtree under a1 maintained depths and no cycle introduced.
  for (const node of topology.snapshot().nodes) {
    if (node.id === "r") continue;
    assert.equal(node.depth, topology.getNode(node.parentId).depth + 1, node.id);
  }
  assert.equal(topology.getParentId("a1x"), "a1");
  assert.equal(topology.getNode("a1x").depth, topology.getNode("a1").depth + 1);
  assert.equal(topology.size, 5);

  // Root failure closes the room.
  const rootAssignments = topology.handleFailure("r");
  assert.deepEqual(rootAssignments, []);
  assert.equal(topology.isClosed, true);
  assert.equal(topology.snapshot().closed, true);
  assert.throws(() => topology.addNode("late"), /closed/i);
});

test("topology removeNode returns orphaned children and supports root close", () => {
  const topology = createTopology({ rootId: "r" });
  topology.addNode("a");
  topology.addNode("b");
  topology.addNode("c", { parentId: "a" });
  const orphaned = topology.removeNode("a");
  assert.deepEqual(orphaned, ["c"]);
  assert.equal(topology.hasNode("a"), false);
  assert.equal(topology.getParentId("c"), null);
  const snapshot = topology.snapshot();
  assert.equal(snapshot.v, 1);
  assert.equal(snapshot.nodeCount, 3);
  assert.equal(JSON.stringify(snapshot), JSON.stringify(topology.snapshot()));

  const rootOrphans = topology.removeNode("r");
  assert.deepEqual(rootOrphans, ["b"]);
  assert.equal(topology.isClosed, true);
  assert.equal(topology.rootId, null);
});

test("topology participant cap and deterministic snapshots with metrics", () => {
  const build = () => {
    const topology = new Topology({ rootId: "root" });
    for (const id of ids("p", 13)) {
      topology.addNode(id, { latencyHint: (id.charCodeAt(2) % 4) * 12, role: "spectator" });
    }
    topology.recordMetric("p01", { rttMs: 30, health: "degraded", buffered: 1024, state: "connected" });
    topology.recordMetric("p02", { health: 0.3, state: "disconnected" });
    return topology;
  };
  const a = build();
  const b = build();
  assert.equal(a.size, 14);
  assert.equal(JSON.stringify(a.snapshot()), JSON.stringify(b.snapshot()));
  assert.equal(a.getNode("p02").health, "poor");
  assert.equal(a.getNode("p01").buffered, 1024);
  assert.equal(a.recordMetric("missing", { rttMs: 1 }), null);
});

// ---------------------------------------------------------------------------
// Replay log + codec
// ---------------------------------------------------------------------------

function makeLog() {
  const log = createReplayLog({
    gameId: "ldl-001",
    moduleHash: "abc123",
    moduleVersion: 2,
    seed: 424242,
    progress: { tier: "silver" },
    checkpoint: { level: 3, cycle: 1 },
    playerCount: 2,
  });
  recordEvent(log, { tick: 0, kind: "launch", payload: { gameId: "ldl-001" } });
  recordEvent(log, { tick: 0, kind: "startRun" });
  for (let i = 1; i <= 5; i += 1) {
    recordEvent(log, {
      tick: i * 10,
      kind: "input",
      held: i % 2 ? 0x05 : 0x00,
      pressed: i === 1 ? 0x11 : 0x00,
      released: i === 5 ? 0x05 : 0,
      player: i > 3 ? 2 : 0,
    });
  }
  recordEvent(log, { tick: 45, kind: "pause" });
  recordEvent(log, { tick: 46, kind: "command", payload: { name: "resume" } });
  recordEvent(log, { tick: 50, kind: "checkpoint", payload: { stateHash: "deadbeef", score: 1200 } });
  return log;
}

test("replay log normalizes commands, inputs, checkpoints and orders by tick", () => {
  const log = createReplayLog({ gameId: "ldl-001", seed: 7, playerCount: 1 });
  recordEvent(log, { tick: 20, kind: "input", payload: { held: 1, pressed: 2, released: 0 } });
  recordEvent(log, { tick: 5, kind: "launch", payload: { seed: 7 } });
  recordEvent(log, { tick: 20, kind: "input", held: 4, pressed: 0, released: 8 });
  recordEvent(log, { tick: 10, kind: "reset", payload: { skipTitle: true } });
  recordEvent(log, { tick: 12, kind: "checkpoint", payload: { stateHash: "h1", score: 3 } });
  assert.deepEqual(
    log.events.map((event) => [event.tick, event.kind]),
    [
      [5, "launch"],
      [10, "reset"],
      [12, "checkpoint"],
      [20, "input"],
      [20, "input"],
    ],
  );
  assert.deepEqual(log.events[3].payload, { held: 1, pressed: 2, released: 0 });
  assert.deepEqual(log.events[4].payload, { held: 4, pressed: 0, released: 8 });
  assert.throws(() => normalizeEvent({ tick: -1, kind: "input" }), /tick/);
  assert.throws(() => normalizeEvent({ tick: 0, kind: "input", held: 4096 }), /held/);
  assert.throws(() => normalizeEvent({ tick: 0, kind: "command", payload: { name: "bogus" } }), /unsupported/);
  assert.ok(COMMAND_KINDS.includes("retry"));
});

test("replay batch binary and compact JSON round-trip", () => {
  const log = makeLog();
  const batch = createBatch(log, log.events, { baseTick: 0 });
  assert.equal(batch.seq, 1);
  assert.equal(log.nextSeq, 2);

  for (const format of ["binary", "json"]) {
    const encoded = encodeBatch(batch, { format });
    if (format === "binary") {
      assert.ok(encoded instanceof Uint8Array);
      assert.equal(String.fromCharCode(...encoded.subarray(0, 4)), "RAB1");
    } else {
      assert.equal(typeof encoded, "string");
    }
    const decoded = decodeBatch(encoded);
    assert.deepEqual(decoded, batch, `round-trip ${format}`);
    assert.equal(simpleHash(decoded.events), simpleHash(batch.events));
  }

  // ArrayBuffer slice also decodes.
  const binary = encodeBatch(batch);
  const decodedFromBuffer = decodeBatch(binary.buffer.slice(0));
  assert.deepEqual(decodedFromBuffer.events, batch.events);
});

test("replay batch size sanity: binary and compact JSON stay small", () => {
  const log = createReplayLog({ gameId: "ldl-001", seed: 1 });
  const events = [];
  for (let i = 1; i <= 100; i += 1) {
    events.push({
      tick: i,
      kind: "input",
      held: 0,
      pressed: i === 1 ? 0x10 : 0,
      released: i === 100 ? 0x10 : 0,
    });
  }
  const batch = { seq: 1, baseTick: 1, events };
  const binary = encodeBatch(batch, { format: "binary" });
  const compact = encodeBatch(batch, { format: "json" });
  const plainJson = JSON.stringify(batch);
  assert.ok(binary.length < 750, `binary batch should be compact (${binary.length} bytes)`);
  assert.ok(compact.length < plainJson.length, "compact JSON should beat plain batch JSON");
  assert.ok(binary.length < compact.length, "binary should be smaller than compact JSON");
  assert.deepEqual(decodeBatch(binary).events.length, 100);
  assert.deepEqual(decodeBatch(compact).events.length, 100);
  assert.equal(recordEvent(log, events[0]).kind, "input");
});

test("replay batch merge, dedup, and late-join reconstruction", () => {
  const host = makeLog();
  const inputEvents = host.events.filter((event) => event.kind === "input");
  const batch1 = createBatch(host, host.events.slice(0, 5)); // seq 1
  const batch2 = createBatch(host, host.events.slice(5)); // seq 2
  assert.equal(batch1.seq, 1);
  assert.equal(batch2.seq, 2);

  const wire1 = encodeBatch(batch1);
  const wire2 = encodeBatch(batch2, { format: "json" });

  const observer = createReplayLog({
    gameId: host.gameId,
    moduleHash: host.moduleHash,
    moduleVersion: host.moduleVersion,
    seed: host.seed,
    progress: host.progress,
    checkpoint: host.checkpoint,
    playerCount: host.playerCount,
  });
  const first = mergeBatches(observer, [wire1, wire2]);
  assert.deepEqual(first.applied, [1, 2]);
  assert.deepEqual(first.skipped, []);
  assert.equal(observer.events.length, host.events.length);
  assert.deepEqual(observer.events, host.events);
  assert.equal(sessionHash(observer), sessionHash(host));

  // Re-applying duplicate seq is skipped without duplicating events.
  const second = mergeBatches(observer, [wire1, wire2]);
  assert.deepEqual(second.applied, []);
  assert.deepEqual(second.skipped, [1, 2]);
  assert.equal(observer.events.length, host.events.length);

  // Same event carried by a new seq is deduplicated by event key.
  const overlapping = { seq: 3, baseTick: 0, events: host.events.slice(-2) };
  const third = mergeBatches(observer, [encodeBatch(overlapping)]);
  assert.equal(third.duplicateEvents, 2);
  assert.equal(observer.events.length, host.events.length);

  // Batch array merge dedups seq and sorts by seq.
  const mergedArray = mergeBatches([batch2], [batch1, batch2]);
  assert.deepEqual(mergedArray.map((batch) => batch.seq), [1, 2]);

  // Late join carries header + full ordered transcript and restores identically.
  const payload = buildLateJoinPayload(host);
  assert.equal(payload.type, "late-join");
  assert.equal(payload.header.gameId, "ldl-001");
  assert.equal(payload.header.moduleHash, "abc123");
  assert.equal(payload.header.playerCount, 2);
  assert.equal(payload.tick, 50);
  assert.equal(payload.events.length, host.events.length);
  assert.equal(payload.hash, sessionHash(host));

  const late = restoreReplayLog(payload);
  assert.equal(late.gameId, host.gameId);
  assert.equal(late.seed, host.seed);
  assert.equal(late.playerCount, 2);
  assert.deepEqual(late.events, host.events);
  assert.equal(sessionHash(late), sessionHash(host));
  assert.equal(late.nextSeq, host.nextSeq);

  // Further live batches from host continue after late-join seq.
  const live = createBatch(host, { tick: 60, kind: "input", held: 1, pressed: 0, released: 0 });
  mergeBatches(late, [encodeBatch(live)]);
  assert.equal(late.events.at(-1).tick, 60);

  assert.equal(replayLogSummary(late).inputs, inputEvents.length + 1);
  assert.ok(payload.events.length > 0);
});

test("replay hashing helpers are deterministic and order-independent", () => {
  assert.equal(simpleHash("arcade"), simpleHash("arcade"));
  assert.notEqual(simpleHash("arcade"), simpleHash("arcade2"));
  assert.equal(stateHash({ a: 1, b: [2, { c: 3, d: 4 }] }), stateHash({ b: [2, { d: 4, c: 3 }], a: 1 }));
  assert.notEqual(stateHash({ score: 1 }), stateHash({ score: 2 }));
  assert.match(stateHash({ score: 1 }), /^[0-9a-f]{8}$/);
  const a = makeLog();
  const b = makeLog();
  assert.equal(sessionHash(a), sessionHash(b));
  recordEvent(b, { tick: 51, kind: "input", held: 1, pressed: 1, released: 0 });
  assert.notEqual(sessionHash(a), sessionHash(b));
});

test("replay malformed input and memory guards are safe", () => {
  const valid = encodeBatch({ seq: 1, baseTick: 0, events: [{ tick: 1, kind: "input", held: 1 }] });
  assert.equal(decodeBatch(new Uint8Array()), null);
  assert.equal(decodeBatch(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])), null);
  assert.equal(decodeBatch(valid.subarray(0, valid.length - 1)), null);
  assert.equal(decodeBatch("not json"), null);
  assert.equal(decodeBatch("{}"), null);
  assert.equal(decodeBatch(JSON.stringify({ v: 1, s: 1, b: 0, e: [[1, 0, 9999, 0, 0]] })), null);
  assert.equal(decodeBatch(null), null);
  assert.equal(decodeBatch(12345), null);
  // Flipping one byte should never throw.
  const corrupted = valid.slice();
  corrupted[corrupted.length - 1] ^= 0xff;
  assert.doesNotThrow(() => decodeBatch(corrupted));

  const small = createReplayLog({ gameId: "ldl-001", seed: 1, maxEvents: 2 });
  assert.ok(recordEvent(small, { tick: 1, kind: "input", held: 1 }));
  assert.ok(recordEvent(small, { tick: 2, kind: "input", held: 2 }));
  assert.equal(recordEvent(small, { tick: 3, kind: "input", held: 3 }), null);
  assert.equal(small.overflowed, true);
  assert.equal(small.dropped, 1);
  assert.equal(small.events.length, 2);

  const tinyBytes = createReplayLog({ gameId: "ldl-001", seed: 1, maxBytes: 60 });
  assert.equal(recordEvent(tinyBytes, { tick: 1, kind: "input", held: 1 }), null);
  assert.equal(tinyBytes.overflowed, true);

  const host = makeLog();
  assert.throws(() => buildLateJoinPayload(host, { maxBytes: 10 }), /maxBytes/);
  assert.throws(() => mergeBatches(host, [new Uint8Array([1, 2, 3])]), /malformed/);
});

// ---------------------------------------------------------------------------
// shared/p2p.js syntax + pure transport shape
// ---------------------------------------------------------------------------

test("shared/p2p.js is valid ES module syntax and safe to import without DOM", () => {
  const path = fileURLToPath(new URL("../../shared/p2p.js", import.meta.url));
  const source = readFileSync(path, "utf8");
  const result = spawnSync(process.execPath, ["--input-type=module", "--check"], {
    input: source,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);

  assert.equal(typeof createPeerLink, "function");
  assert.equal(typeof createRelayTransport, "function");
  assert.equal(typeof parseIncomingMessage, "function");
  assert.ok(Array.isArray(DEFAULT_ICE_SERVERS));
  assert.ok(DEFAULT_ICE_SERVERS.length > 0);

  // Message parsing accepts binary and JSON strings.
  assert.deepEqual([...parseIncomingMessage(new Uint8Array([1, 2, 3]))], [1, 2, 3]);
  assert.deepEqual([...parseIncomingMessage(Uint8Array.from([4, 5]).buffer)], [4, 5]);
  assert.deepEqual(parseIncomingMessage('{"type":"input","held":1}'), { type: "input", held: 1 });
  assert.equal(parseIncomingMessage("plain-text"), "plain-text");

  // Relay-compatible transport shape can stand in for a P2P link.
  const sent = [];
  const received = [];
  let closedReason = null;
  const relay = createRelayTransport({
    send(data) {
      sent.push(data);
      return true;
    },
    close(reason) {
      closedReason = reason;
    },
    onMessage(message, meta) {
      received.push([message, meta]);
    },
  });
  assert.equal(relay.kind, "relay");
  assert.equal(relay.isOpen(), true);
  assert.equal(relay.send({ hello: 1 }), true);
  assert.equal(relay.sendJSON({ n: 2 }), true);
  assert.equal(relay.sendBinary(new Uint8Array([9, 8])), true);
  assert.equal(sent[0], '{"hello":1}');
  relay.handleIncoming('{"x":1}');
  assert.deepEqual(received[0][0], { x: 1 });
  assert.equal(received[0][1].via, "relay");
  assert.equal(relay.getMetrics().state, "open");
  relay.close("done");
  assert.equal(closedReason, "done");
  assert.equal(relay.isOpen(), false);
});
