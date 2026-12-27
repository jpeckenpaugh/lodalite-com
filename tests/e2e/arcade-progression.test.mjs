// Wave 3.1 Cycle progression helper coverage. Pure Node test: no DOM shims.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  CYCLE_SCALING,
  DEFAULT_CYCLE,
  MAX_CYCLE,
  MIN_CYCLE,
  cycleTuning,
  isValidCycle,
  mixCycleSeed,
  nextCycle,
  normalizeCycle,
} from "../../arcade/engine/progression.js";

test("progression constants and cycle normalization clamp to valid range", () => {
  assert.equal(MIN_CYCLE, 1);
  assert.equal(DEFAULT_CYCLE, 1);
  assert.equal(MAX_CYCLE, 99);
  assert.equal(Object.isFrozen(CYCLE_SCALING), true);

  assert.equal(normalizeCycle(undefined), 1);
  assert.equal(normalizeCycle(null), 1);
  assert.equal(normalizeCycle("nope"), 1);
  assert.equal(normalizeCycle(0), 1);
  assert.equal(normalizeCycle(-5), 1);
  assert.equal(normalizeCycle(1), 1);
  assert.equal(normalizeCycle(2.9), 2);
  assert.equal(normalizeCycle("3"), 3);
  assert.equal(normalizeCycle(1000), 99);
  assert.equal(normalizeCycle(Number.NaN), 1);
  assert.equal(normalizeCycle(Number.POSITIVE_INFINITY), 1);

  assert.equal(isValidCycle(1), true);
  assert.equal(isValidCycle(99), true);
  assert.equal(isValidCycle(0), false);
  assert.equal(isValidCycle(100), false);
  assert.equal(isValidCycle(1.5), false);
  assert.equal(isValidCycle("2"), false);

  assert.equal(nextCycle(1), 2);
  assert.equal(nextCycle(2), 3);
  assert.equal(nextCycle(99), 99);
  assert.equal(nextCycle(0), 2);
});

test("cycleTuning applies default multiplicative scaling per cycle", () => {
  const c1 = cycleTuning();
  assert.deepEqual(c1, {
    cycle: 1,
    enemyHpMul: 1,
    pressureMul: 1,
    bonusMul: 1,
    scoreMul: 1,
  });
  assert.equal(Object.isFrozen(c1), true);

  const c2 = cycleTuning(2);
  assert.equal(c2.cycle, 2);
  assert.equal(c2.enemyHpMul, 3);
  assert.equal(c2.pressureMul, 1.25);
  assert.equal(c2.bonusMul, 2);
  assert.equal(c2.scoreMul, 2);
  assert.equal(Object.isFrozen(c2), true);

  const c3 = cycleTuning(3);
  assert.equal(c3.cycle, 3);
  assert.equal(c3.enemyHpMul, 9);
  assert.equal(c3.pressureMul, 1.5);
  assert.equal(c3.bonusMul, 4);
  assert.equal(c3.scoreMul, 4);

  // Invalid/out-of-range cycles normalize (including cap at 99).
  assert.equal(cycleTuning(0).cycle, 1);
  assert.equal(cycleTuning(150).cycle, 99);
  assert.ok(Number.isFinite(cycleTuning(99).enemyHpMul));
  assert.ok(Number.isFinite(cycleTuning(99).scoreMul));
});

test("cycleTuning merges per-game overrides safely", () => {
  const tuned = cycleTuning(2, {
    bossHpMul: 4,
    extraPickups: true,
    pressureMul: 1.5,
    enemyHpMul: 0,
    bonusMul: "bad",
    cycle: 50,
    __proto__: { polluted: true },
    constructor: "nope",
    prototype: "nope",
  });
  assert.equal(tuned.cycle, 2, "cycle override is ignored");
  assert.equal(tuned.enemyHpMul, 3, "invalid multiplier override ignored");
  assert.equal(tuned.pressureMul, 1.5, "valid multiplier override applied");
  assert.equal(tuned.bonusMul, 2, "non-numeric multiplier override ignored");
  assert.equal(tuned.bossHpMul, 4);
  assert.equal(tuned.extraPickups, true);
  assert.equal(Object.isFrozen(tuned), true);
  assert.equal(Object.prototype.polluted, undefined);
  assert.equal(Object.hasOwn(tuned, "constructor"), false);
  assert.equal(Object.hasOwn(tuned, "prototype"), false);

  // Non-object overrides are ignored without throwing.
  assert.equal(cycleTuning(2, null).enemyHpMul, 3);
  assert.equal(cycleTuning(2, "bad").enemyHpMul, 3);
  assert.equal(cycleTuning(2, []).enemyHpMul, 3);
});

test("mixCycleSeed is deterministic, cycle-sensitive, and returns uint32", () => {
  const a = mixCycleSeed(42, 1);
  const b = mixCycleSeed(42, 1);
  const c = mixCycleSeed(42, 2);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.ok(Number.isInteger(a) && a > 0 && a <= 0xffffffff);
  assert.ok(Number.isInteger(c) && c > 0 && c <= 0xffffffff);
  assert.notEqual(mixCycleSeed(1), mixCycleSeed(2));
  assert.equal(mixCycleSeed(42, 0), mixCycleSeed(42, 1));
});

test("progression helper is pure and importable without DOM/timers/storage", async () => {
  const source = await readFile(
    new URL("../../arcade/engine/progression.js", import.meta.url),
    "utf8",
  );
  const code = source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  for (const forbidden of [
    "window",
    "document",
    "localStorage",
    "sessionStorage",
    "setTimeout",
    "setInterval",
    "requestAnimationFrame",
    "fetch(",
    "XMLHttpRequest",
    "WebSocket",
    "Math.random",
  ]) {
    assert.equal(code.includes(forbidden), false, `progression.js must not use ${forbidden}`);
  }
  // No storage/network/timer globals are touched by calling the helper.
  assert.equal(typeof cycleTuning(5).pressureMul, "number");
});
