// Wave 3 campaign-slice contract coverage for the first rollout cartridges.
// Pure Node tests: no browser or DOM shims for game modules.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BUTTON_BITS } from "../../shared/protocol.js";
import { ARCADE_GAMES } from "../../shared/arcade-games.js";

const CAMPAIGN_SLICE_IDS = [
  "ldl-001",
  "ldl-003",
  "ldl-006",
  "ldl-007",
  "ldl-008",
  "ldl-009",
  "ldl-019",
];
const HELD = [
  BUTTON_BITS.UP,
  BUTTON_BITS.RIGHT,
  BUTTON_BITS.A,
  BUTTON_BITS.B,
  BUTTON_BITS.X,
];

function makeInputFrame(held = 0, pressed = 0, released = 0) {
  const active = held | pressed;
  return Object.freeze({
    held,
    pressed,
    released,
    active,
    down(bit) {
      return (held & bit) !== 0;
    },
    hit(bit) {
      return (pressed & bit) !== 0;
    },
    axisX() {
      const l = (active & BUTTON_BITS.LEFT) !== 0;
      const r = (active & BUTTON_BITS.RIGHT) !== 0;
      return l === r ? 0 : l ? -1 : 1;
    },
    axisY() {
      const u = (active & BUTTON_BITS.UP) !== 0;
      const d = (active & BUTTON_BITS.DOWN) !== 0;
      return u === d ? 0 : u ? -1 : 1;
    },
  });
}

function makeCtx() {
  const gradient = { addColorStop() {} };
  return {
    canvas: { width: 960, height: 720 },
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    clearRect() {},
    fillText() {},
    strokeText() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    resetTransform() {},
    createLinearGradient() {
      return gradient;
    },
    createRadialGradient() {
      return gradient;
    },
    measureText() {
      return { width: 10 };
    },
    setLineDash() {},
  };
}

function assertValidState(s, id) {
  assert.ok(s && typeof s === "object", `${id} state object`);
  assert.ok(
    ["title", "playing", "won", "over"].includes(s.state),
    `${id} invalid state ${s.state}`,
  );
  assert.equal(s.levels, 6, `${id} slice should expose 6 total stages`);
  assert.ok(Number.isInteger(s.level) && s.level >= 1 && s.level <= s.levels, `${id} level`);
  assert.equal(typeof s.score, "number", `${id} score`);
  assert.ok(Number.isFinite(s.score) && s.score >= 0, `${id} score finite`);
  assert.ok(
    Number.isInteger(s.world) && s.world >= 1 && s.world <= 2,
    `${id} world metadata`,
  );
  assert.ok(Number.isInteger(s.stage) && s.stage >= 1 && s.stage <= 3, `${id} stage metadata`);
}

async function loadGame(id) {
  return import(new URL(`../../arcade/games/${id}.js`, import.meta.url).href);
}

test("wave 3 profiles declare campaign buttons and 30 Hz presentation metadata", () => {
  for (const id of CAMPAIGN_SLICE_IDS) {
    const profile = ARCADE_GAMES[id];
    assert.ok(profile, `${id} profile exists`);
    if (id !== "ldl-006") {
      assert.ok(profile.controller.buttons.includes("A"), `${id} profile A`);
    }
    assert.ok(profile.controller.buttons.includes("B"), `${id} profile B`);
    assert.equal(profile.presentation?.renderHz, 30, `${id} renderHz metadata`);
  }
  assert.ok(ARCADE_GAMES["ldl-001"].controller.buttons.includes("X"));
  assert.ok(ARCADE_GAMES["ldl-007"].controller.buttons.includes("X"));
});

test("wave 3 campaign slices: title, checkpoint round-trip, skipTitle restore, invalid checkpoint safety, determinism, render purity, no exceptions", { timeout: 60_000 }, async () => {
  for (const id of CAMPAIGN_SLICE_IDS) {
    const mod = await loadGame(id);
    assert.equal(typeof mod.createGame, "function", `${id} createGame`);

    const game = mod.createGame({ seed: 7 });
    for (const method of ["reset", "startRun", "update", "render", "getState", "getCheckpoint"]) {
      assert.equal(typeof game[method], "function", `${id} exposes ${method}`);
    }
    const title = game.getState();
    assertValidState(title, id);
    assert.equal(title.state, "title");
    assert.equal(game.getCheckpoint(), null, `${id} no checkpoint on fresh title`);

    game.startRun();
    const started = game.getState();
    assertValidState(started, id);
    assert.equal(started.state, "playing", `${id} startRun enters playing`);
    assert.equal(started.level, 1);
    const checkpoint = game.getCheckpoint();
    assert.ok(checkpoint && typeof checkpoint === "object", `${id} checkpoint object`);
    assert.equal(checkpoint.v, 1, `${id} checkpoint version`);
    assert.ok(JSON.stringify(checkpoint).length <= 8192, `${id} checkpoint size`);
    const cpRoundTrip = JSON.parse(JSON.stringify(checkpoint));

    // A restored checkpoint starts on title and continues at the saved stage.
    const restored = mod.createGame({ seed: 7, checkpoint: cpRoundTrip });
    assert.equal(restored.getState().state, "title", `${id} restored title`);
    restored.startRun();
    const restoredPlaying = restored.getState();
    assert.equal(restoredPlaying.state, "playing", `${id} restored continue plays`);
    assert.equal(restoredPlaying.level, cpRoundTrip.level, `${id} restored level`);
    assert.equal(restoredPlaying.world, cpRoundTrip.world, `${id} restored world`);
    assert.equal(restoredPlaying.stage, cpRoundTrip.stage, `${id} restored stage`);

    // Invalid checkpoints are ignored safely.
    const bad = mod.createGame({ seed: 11, checkpoint: { v: 99, bogus: true } });
    assert.equal(bad.getState().state, "title");
    bad.startRun();
    assert.equal(bad.getState().state, "playing");
    assert.equal(bad.getState().level, 1);

    // skipTitle restart with a checkpoint restores immediately to playing.
    const retried = mod.createGame({ seed: 7 });
    retried.reset(7, { skipTitle: true, checkpoint: cpRoundTrip });
    assert.equal(retried.getState().state, "playing", `${id} skipTitle checkpoint`);
    assert.equal(retried.getState().world, cpRoundTrip.world);

    // Deterministic scripted run from same seed/input.
    function runScripted(instance) {
      const heldMask = HELD.reduce((m, bit) => m | bit, 0);
      instance.startRun();
      for (let i = 0; i < 240; i += 1) {
        const frame = makeInputFrame(heldMask, i % 30 === 0 ? 0 : 0, 0);
        instance.update(frame, 1 / 60);
        if (i % 20 === 0) {
          const st = instance.getState();
          assertValidState(st, id);
          if (st.state === "won" || st.state === "over") break;
        }
      }
      return instance.getState();
    }
    const a = mod.createGame({ seed: 123 });
    const b = mod.createGame({ seed: 123 });
    const sa = runScripted(a);
    const sb = runScripted(b);
    assert.deepEqual(sb, sa, `${id} deterministic replay`);

    // Render must not mutate simulation state, and accepts interpolation alpha.
    const beforeRender = JSON.stringify(a.getState());
    a.render(makeCtx(), 0.5);
    assert.equal(JSON.stringify(a.getState()), beforeRender, `${id} render purity`);
    assertValidState(a.getState(), id);
  }
});
