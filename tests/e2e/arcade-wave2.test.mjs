// Wave 2 cartridge regression coverage: pure ES-module contract checks that do
// not need a browser, plus deterministic multi-level simulation for all 20
// Retro Arcade games. These tests import the real game modules in Node (no DOM
// shims for game code; only a tiny Canvas-2D recording stub is supplied).
import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import { test } from "node:test";
import { BUTTON_BITS } from "../../shared/protocol.js";
import { ARCADE_GAME_IDS } from "../../shared/arcade-games.js";

const B = [
  BUTTON_BITS.LEFT,
  BUTTON_BITS.RIGHT,
  BUTTON_BITS.UP,
  BUTTON_BITS.DOWN,
  BUTTON_BITS.A,
  BUTTON_BITS.B,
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
      const left = (active & BUTTON_BITS.LEFT) !== 0;
      const right = (active & BUTTON_BITS.RIGHT) !== 0;
      if (left === right) return 0;
      return left ? -1 : 1;
    },
    axisY() {
      const up = (active & BUTTON_BITS.UP) !== 0;
      const down = (active & BUTTON_BITS.DOWN) !== 0;
      if (up === down) return 0;
      return up ? -1 : 1;
    },
  });
}

function makeCtx({ trace = false } = {}) {
  const gradient = { addColorStop() {} };
  const ctx = {
    canvas: { width: 320, height: 240 },
    drawCalls: 0,
    texts: [],
    trace: trace ? [] : null,
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    fill() {
      this.drawCalls += 1;
      if (this.trace) this.trace.push(["fill"]);
    },
    stroke() {
      this.drawCalls += 1;
      if (this.trace) this.trace.push(["stroke"]);
    },
    fillRect(x, y, w, h) {
      this.drawCalls += 1;
      if (this.trace) this.trace.push(["rect", x, y, w, h, this.fillStyle]);
    },
    strokeRect(x, y, w, h) {
      this.drawCalls += 1;
      if (this.trace) this.trace.push(["srect", x, y, w, h, this.strokeStyle]);
    },
    clearRect() {},
    fillText(str, x, y) {
      this.drawCalls += 1;
      const text = String(str);
      this.texts.push(text);
      if (this.trace) this.trace.push(["text", text, x, y, this.fillStyle]);
    },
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
  return ctx;
}

async function loadGameModule(id) {
  return import(new URL(`../../arcade/games/${id}.js`, import.meta.url).href);
}

function stripJsComments(source) {
  let out = "";
  let index = 0;
  let mode = "code";
  let quote = "";
  while (index < source.length) {
    const ch = source[index];
    const next = source[index + 1];
    if (mode === "code") {
      if (ch === "/" && next === "/") {
        mode = "line";
        index += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        mode = "block";
        index += 2;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        mode = "string";
        quote = ch;
      }
      out += ch;
      index += 1;
    } else if (mode === "line") {
      if (ch === "\n") {
        mode = "code";
        out += ch;
      }
      index += 1;
    } else if (mode === "block") {
      if (ch === "*" && next === "/") {
        mode = "code";
        index += 2;
      } else {
        index += 1;
      }
    } else {
      out += ch;
      if (ch === "\\" && index + 1 < source.length) {
        out += source[index + 1];
        index += 2;
        continue;
      }
      if (ch === quote) mode = "code";
      index += 1;
    }
  }
  return out;
}

function assertNoRenderedLdl(ctx, id, label) {
  for (const text of ctx.texts) {
    assert.equal(
      /LDL-\d+/i.test(text),
      false,
      `${id} ${label} must not render LDL- text (drew ${JSON.stringify(text)})`,
    );
  }
}

function assertValidState(s, id, label = "state") {
  assert.ok(s && typeof s === "object", `${id} ${label} should be an object`);
  assert.ok(
    ["title", "playing", "won", "over"].includes(s.state),
    `${id} ${label} invalid state ${s.state}`,
  );
  assert.ok(
    Number.isFinite(s.levels) && Number.isInteger(s.levels) && s.levels >= 3,
    `${id} ${label} levels should be an integer >= 3 (got ${s.levels})`,
  );
  assert.ok(
    Number.isInteger(s.level) && s.level >= 1 && s.level <= s.levels,
    `${id} ${label} level ${s.level} out of 1..${s.levels}`,
  );
  assert.ok(
    Number.isFinite(s.score) && s.score >= 0,
    `${id} ${label} score should be finite non-negative (got ${s.score})`,
  );
  if (s.lives !== undefined) {
    assert.ok(
      Number.isFinite(s.lives) && s.lives >= 0,
      `${id} ${label} lives should be finite non-negative (got ${s.lives})`,
    );
  }
  if (s.time !== undefined) {
    assert.ok(
      Number.isFinite(s.time) && s.time >= 0,
      `${id} ${label} time should be finite non-negative (got ${s.time})`,
    );
  }
  if (s.label !== undefined) assert.equal(typeof s.label, "string", `${id} ${label} label type`);
  if (s.message !== undefined) {
    assert.equal(typeof s.message, "string", `${id} ${label} message type`);
  }
}

test("wave 2 cartridge contract: all 20 modules are pure, start on title, draw original title screens, gate input until startRun, support skipTitle reset, and are deterministic", { timeout: 60_000 }, async () => {
  for (const id of ARCADE_GAME_IDS) {
    const sourceUrl = new URL(`../../arcade/games/${id}.js`, import.meta.url);
    const source = await fsp.readFile(sourceUrl, "utf8");
    // Pure-module rules from docs/arcade-contract.md (Wave 2 keeps these).
    assert.equal(/\bMath\.random\b/.test(source), false, `${id} must not use Math.random`);
    assert.equal(/\bdocument\s*\./.test(source), false, `${id} must not touch DOM`);
    assert.equal(/\bwindow\s*\./.test(source), false, `${id} must not touch window`);
    assert.equal(/\blocalStorage\b|\bsessionStorage\b/.test(source), false, `${id} storage`);
    assert.equal(
      /\b(setTimeout|setInterval|requestAnimationFrame)\s*\(/.test(source),
      false,
      `${id} must not use timers`,
    );
    assert.equal(/\bfetch\s*\(/.test(source), false, `${id} must not use fetch`);
    assert.equal(/\bperformance\s*\./.test(source), false, `${id} must not use wall time`);
    assert.equal(/\bnew\s+Date\b/.test(source), false, `${id} must not use Date`);
    assert.equal(
      /\bBUTTON_BITS\.(START|SELECT|HOME)\b/.test(source),
      false,
      `${id} must not read shell-owned buttons (no START/Home/SELECT)`,
    );
    assert.match(source, /\bcreateRng\b/, `${id} should use the seeded RNG helper`);
    assert.equal(
      /LDL-\d+/i.test(stripJsComments(source)),
      false,
      `${id} rendered strings/source code outside comments must not contain LDL- ids`,
    );

    const mod = await loadGameModule(id);
    assert.equal(typeof mod.createGame, "function", `${id} createGame export`);
    const game = mod.createGame({ seed: 123 });
    for (const method of ["reset", "startRun", "update", "render", "getState"]) {
      assert.equal(typeof game[method], "function", `${id} must expose ${method}()`);
    }

    const initial = game.getState();
    assertValidState(initial, id, "initial");
    assert.equal(initial.state, "title", `${id} created game must start on title`);
    assert.equal(initial.level, 1, `${id} title starts at level 1`);
    assert.equal(initial.score, 0, `${id} title starts at score 0`);

    // Title render draws original artwork and a start prompt, without throwing.
    const titleCtx = makeCtx({ trace: true });
    game.render(titleCtx);
    assert.ok(titleCtx.drawCalls > 25, `${id} title should draw visible artwork`);
    assert.ok(
      titleCtx.texts.length >= 5,
      `${id} title should include logo/story/controls text (${titleCtx.texts.length} lines)`,
    );
    const titleText = titleCtx.texts.join("\n");
    assert.match(titleText, /PRESS/i, `${id} title should show a PRESS prompt`);
    assert.match(
      titleText,
      /PRESS\s+A\s*\/\s*START|PRESS\s+START/i,
      `${id} title prompt should confirm with A/START (START for D-pad-only)`,
    );
    assert.ok(
      titleCtx.trace && titleCtx.trace.some((entry) => entry[0] === "rect"),
      `${id} title should paint pixels`,
    );
    assertNoRenderedLdl(titleCtx, id, "title");
    const titleHash = JSON.stringify(titleCtx.trace);

    // Gameplay input is ignored while on the title screen (update may animate).
    // Left/Right are excluded because they legitimately change the selected
    // tier on Wave 3.5 title screens.
    const titleSafeBits = [BUTTON_BITS.UP, BUTTON_BITS.DOWN, BUTTON_BITS.A, BUTTON_BITS.B];
    for (let frame = 0; frame < 120; frame += 1) {
      const held = frame % 19 < 6 ? titleSafeBits[Math.floor(frame / 19) % titleSafeBits.length] : 0;
      const pressed = frame % 13 === 0 ? titleSafeBits[Math.floor(frame / 13) % titleSafeBits.length] : 0;
      game.update(makeInputFrame(held, pressed, 0), 1 / 60);
      if (frame % 15 === 0) game.render(makeCtx());
    }
    const afterTitleInput = game.getState();
    assertValidState(afterTitleInput, id, "title-after-input");
    assert.equal(afterTitleInput.state, "title", `${id} gameplay input must not leave title`);
    assert.equal(afterTitleInput.level, 1, `${id} title input must not change level`);
    assert.equal(afterTitleInput.score, 0, `${id} title input must not score`);
    assert.equal(afterTitleInput.levels, initial.levels, `${id} levels stay constant`);
    assert.ok(titleHash.length > 0);

    // startRun() begins a fresh level-1 run in playing state.
    game.startRun();
    const started = game.getState();
    assertValidState(started, id, "started");
    assert.equal(started.state, "playing", `${id} startRun should enter playing`);
    assert.equal(started.level, 1, `${id} startRun starts level 1`);
    assert.equal(started.levels, initial.levels, `${id} startRun keeps levels constant`);
    assert.equal(started.score, 0, `${id} startRun starts score 0`);
    const playCtx = makeCtx({ trace: true });
    game.render(playCtx);
    assert.ok(playCtx.drawCalls > 25, `${id} playing render should be visible`);
    assertNoRenderedLdl(playCtx, id, "playing");
    assert.notEqual(
      JSON.stringify(playCtx.trace),
      titleHash,
      `${id} title and playfield render different scenes`,
    );

    // reset(seed, { skipTitle: true }) lands directly in level 1; reset(seed) returns to title.
    game.reset(456, { skipTitle: true });
    const skipped = game.getState();
    assertValidState(skipped, id, "skipTitle-reset");
    assert.equal(skipped.state, "playing", `${id} skipTitle reset goes direct to playing`);
    assert.equal(skipped.level, 1, `${id} skipTitle reset starts level 1`);
    assert.equal(skipped.score, 0, `${id} skipTitle reset score 0`);
    game.reset(456);
    const backToTitle = game.getState();
    assertValidState(backToTitle, id, "title-reset");
    assert.equal(backToTitle.state, "title", `${id} plain reset returns to title`);

    // Same seed + same input sequence is deterministic across instances.
    const a = mod.createGame({ seed: 7 });
    const b = mod.createGame({ seed: 7 });
    a.reset(7, { skipTitle: true });
    b.reset(7, { skipTitle: true });
    for (let frame = 0; frame < 900; frame += 1) {
      const held = frame % 23 < 8 ? B[Math.floor(frame / 23) % B.length] : 0;
      const pressed = frame % 11 === 0 ? B[Math.floor(frame / 11) % B.length] : 0;
      a.update(makeInputFrame(held, pressed, 0), 1 / 60);
      b.update(makeInputFrame(held, pressed, 0), 1 / 60);
      if (frame % 25 === 0) {
        a.render(makeCtx());
        b.render(makeCtx());
      }
      assert.deepEqual(a.getState(), b.getState(), `${id} deterministic at frame ${frame}`);
    }
    assertValidState(a.getState(), id, "deterministic-run");
  }
});

function simulationPattern(patternIndex, tick) {
  if (patternIndex % 4 === 0) {
    const every = 7 + (patternIndex % 5);
    return {
      pressed: tick % every === 0 ? B[Math.floor(tick / every) % B.length] : 0,
      held:
        tick % (19 + (patternIndex % 7)) < 3 + (patternIndex % 6)
          ? B[Math.floor(tick / (19 + (patternIndex % 7))) % B.length]
          : 0,
    };
  }
  if (patternIndex % 4 === 1) {
    return {
      pressed: tick % 5 === 0 ? B[(Math.floor(tick / 5) + patternIndex) % B.length] : 0,
      held:
        tick % (11 + (patternIndex % 4)) < 4
          ? B[Math.floor(patternIndex / 2) % B.length]
          : 0,
    };
  }
  if (patternIndex % 4 === 2) {
    return {
      pressed: tick % 9 === 0 ? BUTTON_BITS.A : 0,
      held:
        tick % 23 < 7 ? B[Math.floor(tick / 23 + patternIndex) % 4] : 0,
    };
  }
  return {
    pressed: tick % 6 === 0 ? B[Math.floor(tick / 6) % 2 === 0 ? 4 : 5] : 0,
    held: tick % 31 < 10 ? B[Math.floor(tick / 31) % B.length] : 0,
  };
}

test("wave 2 multi-level simulation: all 20 cartridges survive long deterministic runs with valid level/score/time state and representative games progress and win", { timeout: 60_000 }, async () => {
  const progressed = [];
  const wonGames = [];
  const overGames = [];
  const endedGames = [];
  const endMessageGames = [];
  const maxLevels = {};

  for (const id of ARCADE_GAME_IDS) {
    const mod = await loadGameModule(id);
    let bestLevel = 1;
    let sawStates = new Set();
    let sawEndMessage = false;

    // Eight deterministic scripts/seeds give every cartridge a varied run.
    for (let patternIndex = 0; patternIndex < 8; patternIndex += 1) {
      const seed = 101 + patternIndex * 17;
      const game = mod.createGame({ seed });
      game.reset(seed, { skipTitle: true });
      const ctx = makeCtx();
      const levels0 = game.getState().levels;
      for (let tick = 0; tick < 60 * 120; tick += 1) {
        const { pressed, held } = simulationPattern(patternIndex, tick);
        game.update(makeInputFrame(held, pressed, 0), 1 / 60);
        if (tick % 60 === 0) {
          ctx.texts.length = 0;
          game.render(ctx);
          assertNoRenderedLdl(ctx, id, `playfield pattern ${patternIndex} tick ${tick}`);
        }
        const s = game.getState();
        assertValidState(s, id, `pattern ${patternIndex} tick ${tick}`);
        assert.equal(s.levels, levels0, `${id} levels must stay constant for a run`);
        assert.notEqual(s.state, "title", `${id} simulation should stay out of title`);
        sawStates.add(s.state);
        if (s.level > bestLevel) bestLevel = s.level;
        if (s.state === "won" || s.state === "over") {
          const endCtx = makeCtx();
          game.render(endCtx);
          assertNoRenderedLdl(endCtx, id, `${s.state} ending pattern ${patternIndex}`);
          if (typeof s.message === "string" && s.message.trim().length > 0) {
            sawEndMessage = true;
          }
          if (s.state === "won" && !wonGames.includes(id)) wonGames.push(id);
          if (s.state === "over" && !overGames.includes(id)) overGames.push(id);
          break;
        }
      }
    }

    maxLevels[id] = bestLevel;
    if (bestLevel > 1) progressed.push(id);
    if (sawStates.has("over") || sawStates.has("won")) endedGames.push(id);
    if (sawEndMessage) endMessageGames.push(id);
  }

  assert.ok(
    endedGames.length >= 15,
    `most cartridges should reach won/over in deterministic play (${endedGames.length}/20: ${endedGames.join(", ")}; still playing: ${ARCADE_GAME_IDS.filter((id) => !endedGames.includes(id)).join(", ")})`,
  );
  assert.ok(
    endMessageGames.length >= 15,
    `ending runs should expose a message (${endMessageGames.length}/20)`,
  );
  assert.ok(
    progressed.length >= 3,
    `representative games should advance past level 1 (${progressed.join(", ")})`,
  );
  assert.ok(overGames.length >= 10, `most scripted runs should eventually end over (${overGames.length})`);
  assert.ok(
    maxLevels["ldl-010"] >= 6,
    `Skyshield simulation should progress deep into its 12-stage campaign (saw ${maxLevels["ldl-010"]})`,
  );
  assert.ok(
    ["ldl-003", "ldl-001"].some((id) => maxLevels[id] >= 2),
    `a multi-level action game should advance levels (${JSON.stringify({ "ldl-001": maxLevels["ldl-001"], "ldl-003": maxLevels["ldl-003"] })})`,
  );
});
