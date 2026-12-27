# Retro Arcade cartridge and console contract

This contract defines the shared engine, the 20 game modules, and the console
shell behavior. All code is vanilla ES modules with no build step.

## Virtual display and timing

- Virtual canvas: **320 × 240** logical coordinates, integer pixel coordinates,
  `imageSmoothingEnabled = false`. The console shell may render into a larger
  integer-multiple backing store (scaling the context transform) to rasterize
  text crisply; cartridges keep drawing in 320×240 logical units.
- CSS scales the canvas preserving **4:3** aspect ratio with nearest-neighbor rendering.
- Simulation: **fixed 60 Hz** (`FIXED_DT = 1 / 60`). The shell runs an accumulator
  and caps catch-up steps; rendering can happen every animation frame.
- Score, lives/time, and player position must stay readable at couch distance.
- Games use limited palettes and original Canvas 2D pixel artwork. No external
  images/fonts/assets, network calls, DOM access, timers, or global listeners.

## Engine APIs (`arcade/engine/**`)

```js
// arcade/engine/constants.js
export const VIRTUAL_WIDTH = 320;
export const VIRTUAL_HEIGHT = 240;
export const FIXED_DT = 1 / 60;

// arcade/engine/rng.js
export function createRng(seed = 1) {
  // returns deterministic PRNG object:
  // { next() => [0,1), int(min,max) inclusive, pick(array), chance(p) }
}

// arcade/engine/input.js
// The shell owns input and passes an InputFrame to game.update(input, dt).
export function createArcadeInput() {
  // shell-facing implementation:
  // setHeld(mask), clear(), snapshot/step helpers used by the shell.
  // InputFrame passed to each update has:
  //   held       bitmask currently held
  //   pressed    bitmask newly pressed since the previous fixed update
  //              (includes taps that went down and up between frames)
  //   released   bitmask newly released
  //   active     held | pressed (use for directional taps)
  //   down(bit)  boolean: bit currently held
  //   hit(bit)   boolean: bit newly pressed (edge; latched for one update)
  //   axisX()    -1 (LEFT), +1 (RIGHT), 0 otherwise; uses active
  //   axisY()    -1 (UP), +1 (DOWN), 0 otherwise; uses active
}

// arcade/engine/draw.js
export function clear(ctx, color = "#0b1020");
export function rect(ctx, x, y, w, h, color);
export function text(ctx, str, x, y, opts = {});
// opts: { color = "#fff", size = 10, align = "left", font = "monospace" }
export function drawPixelArt(ctx, rows, palette, x, y, scale = 1);
// rows: array of strings; palette maps single chars -> color; "." or " " skipped.

// arcade/engine/audio.js
export function beep(freq = 440, duration = 0.06, opts = {});
// best-effort WebAudio square blip; must silently ignore unavailable audio.
```

Game modules may import engine helpers but must not mutate them. Games are pure
with respect to DOM/browser globals. Use `createRng(seed)` instead of
`Math.random()` so a seed reproduces the run.

## Cartridge interface (`arcade/games/ldl-001.js` … `ldl-020.js`)

Each module exports:

```js
export function createGame({ seed = 1 } = {}) {
  // ...
  return {
    reset(seed = 1) { /* reset all state and RNG from seed */ },
    update(input, dt) { /* advance one fixed step; input is InputFrame */ },
    render(ctx) { /* draw the 320x240 scene */ },
    getState() {
      return {
        state: "playing" | "won" | "over",
        score: 0,
        lives: 3,       // optional
        time: 60,       // optional (remaining or elapsed seconds)
        label: "",      // optional short HUD stat e.g. "WAVE 2"
        message: ""     // optional result message
      };
    }
  };
}
```

Rules:

- The shell handles **START pause/resume**, **Home → library**, **pause overlay**,
  **result overlay**, **retry**, best-score persistence, and the outer HUD. Games
  must not listen for START or Home. When `getState().state` becomes `"won"` or
  `"over"`, the shell stops updates and shows the result overlay: A/START retry,
  B/Home library.
- Games must only read the buttons defined in `shared/arcade-games.js` for their
  id (D-pad plus at most A and B). Use `input.hit(BUTTON_BITS.A)` etc. from
  `../../shared/protocol.js`.
- `update` must tolerate pause/switch only via shell stopping calls; do not rely
  on elapsed wall time.
- Every game must draw a visible playfield immediately, support movement/action,
  score points, and eventually reach `won` or `over` through play.
- No DOM/global/network/storage access inside game modules. Use `reset(seed)` for
  retry; `createGame` may call reset internally.
- Original mechanics/art/layout/title only. The sprint references are internal
  shorthand, not instructions to copy copyrighted art or characters.

## Wave 2 upgrade: title screens, multi-level runs, bonuses, and identity

The next content pass upgrades every cartridge beyond a single-level demo. Keep
the same 320×240 engine, fixed 60Hz loop, D-pad + at most A/B gameplay controls,
and original pixel-art rule. No new button bits; START remains pause/resume and
Home remains library (handled by the shell).

### Updated cartridge interface

Every `arcade/games/ldl-0xx.js` must now behave as follows:

```js
export function createGame({ seed = 1 } = {}) {
  return {
    reset(seed = 1, options = {}) {
      // Reset all state from seed. If options.skipTitle === true, go directly
      // to level 1 in "playing" state (shell uses this for instant retry).
      // Otherwise return to the "title" screen.
    },
    startRun() {
      // Called by shell when A/START confirms the title screen.
      // Begin a fresh run at level 1 in "playing" state.
    },
    update(input, dt) { /* fixed 60Hz; title may animate but ignores gameplay input */ },
    render(ctx) { /* draws either original title screen or playfield at 320x240 */ },
    getState() {
      return {
        state: "title" | "playing" | "won" | "over",
        score: 0,
        level: 1,
        levels: 3,
        lives: 3,      // optional
        time: 60,      // optional
        label: "",     // optional status text
        message: ""    // optional level/result/ending message
      };
    }
  };
}
```

Shell behavior:

- Launching a game creates `createGame({ seed })` and displays its **title
  screen** (`state: "title"`). Title update may animate; gameplay ignores input.
- On the title screen, **A or START** starts the run (`startRun()`);
  **B, Escape, H, or Backspace** returns to the library; if a reconnect gate is
  active, only START may confirm/start.
- While `playing`, START pauses/resumes as before. When state becomes `won` or
  `over`, the shell shows the compact result overlay (Retry / Library); Retry
  calls `reset(newSeed, { skipTitle: true })` for immediate fresh play.
- Shell displays an optional level chip (`LEVEL n/N`) when `level` and `levels`
  are present in `getState()`. Games should keep `level`/`levels` accurate.
- Games render their own title screen with original title lettering/logo art,
  palette/motif, one or two lines of story/flavor establishing the world and
  goal, a short controls reminder, and a "PRESS A / START" prompt (use START in
  the prompt for D-pad-only profiles if A is hidden).
- **At least 3 distinct levels/stages** per game (3–5 is fine), with progression,
  level-specific themes/backgrounds/hazards/enemy mixes, difficulty ramp, and a
  clear win after the final level. Show a brief level-intro/clear banner or
  overlay inside the canvas when moving between levels; final win should have a
  short ending message/story beat. `level` must increment and `levels` stay
  constant for the run.
- **More bonuses/power-ups**: add at least 1–2 collectible or earned bonuses
  (shield, rapid fire, score multiplier, extra life, speed boost, magnet/slow,
  chain bonus, etc.) with visible pickups/feedback and gameplay effect; bonus
  drops/score bonuses should escalate across levels.
- **More enemies/hazards**: add at least two distinct enemy behaviors (or
  enemy + environmental hazard per level) beyond the first demo; add new
  threats/boss/elite variant or environmental mechanic in later levels.
- **More identity, less generic**: original stage names, short story beats on
  title/intro/win, distinctive color themes/art per level, named characters or
  factions where helpful. No copied characters/art/trademarks; original names
  and visuals.
- Keep all rules from earlier contract: pure update/render/getState, seeded RNG
  (no Math.random), no DOM/global/network/storage/timers in game modules,
  only profile buttons, no START/Home handling inside games, deterministic
  resets, no crashes, score/lives/time meaningful and HUD-friendly.

## Game roster and control profiles

Titles, LDL ids, categories, descriptions, controller button lists, labels, and
hints are the single source of truth in `shared/arcade-games.js` /
`shared/games.js`. `ldl-001` through `ldl-020` profiles are already defined.

| Module | Profile actions |
| --- | --- |
| `arcade/games/ldl-001.js` Pulse Court | D-pad Up/Down, A Pulse, B Gate |
| `ldl-002.js` Crystal Cascade | D-pad Left/Right, A Launch |
| `ldl-003.js` Orbital Defense | D-pad, A Fire |
| `ldl-004.js` Drift Sector | D-pad rotate/thrust, A Fire |
| `ldl-005.js` Circuit Crawler | D-pad steer, A Surge |
| `ldl-006.js` Marsh Crossing | D-pad hop |
| `ldl-007.js` Gravity Foundry | D-pad move/soft drop, A Rotate, B Drop |
| `ldl-008.js` Lantern Labyrinth | D-pad move, A Flare |
| `ldl-009.js` Star Swarm | D-pad move, A Fire |
| `ldl-010.js` Skyshield | D-pad reticle, A Intercept |
| `ldl-011.js` Garden Siege | D-pad move, A Fire |
| `ldl-012.js` Deep Excavation | D-pad move/dig, A Dig/Valve |
| `ldl-013.js` Prism Hopper | D-pad hop |
| `ldl-014.js` Clocktower Climb | D-pad move/climb, A Jump |
| `ldl-015.js` Sky Lancers | D-pad lean, A Flap, B Dive |
| `ldl-016.js` Frontier Patrol | D-pad fly/aim, A Fire, B Flip |
| `ldl-017.js` Fuse Factory | D-pad move, A Place Charge |
| `ldl-018.js` Midnight Courier | D-pad move/ride, A Interact |
| `ldl-019.js` Dust Circuit | D-pad accelerate/brake/lean, A Boost |
| `ldl-020.js` Iron Outpost | D-pad drive, A Fire |

## Console shell (`arcade/**`)

- Page at `/arcade/` (`arcade/index.html`, `arcade/style.css`, `arcade/console.js`).
- Uses existing shared display shell pieces: `createDisplayConnection` (or
  `initDisplaySession`), `initPairingUI`, `initFullscreen`, HUD status pill/toast,
  and `shared/games.js` metadata.
- Creates one Wire session for the arcade app (`gameId: "arcade-library"`) and
  keeps that WebSocket/pairing alive across library, game launches, resets,
  pause, result, Home, and game switches. **Never reconnect just to switch games.**
- Opening pairing uses the shared QR/manual overlay; controller keeps its
  reconnect token across the whole session.
- Display sends `{ "type": "game", "game": "<id>" }` to the controller whenever
  the profile changes (`arcade-library` in library, `ldl-00x` in a game); the
  controller updates its labels/layout from `shared/games.js`. The display also
  shows matching control prompts (game title/LDL number, hints/labels).
- The controller has a universal **Home** control that sends `{ "type": "home" }`
  (not a bitmask bit). Display returns to the library from any game/pause/result.
- Library views: **All Games**, **Favorites**, **Recently Played**; controller
  D-pad navigates, A launches, B goes back/returns to All Games, X toggles
  favorite, Y/START cycles views; pointer/touch/keyboard equivalents too.
- Library shows 20 gameplay screenshot tiles from the beginning of level 1,
  with titles and favorite stars, plus favorites/recent views and a clearly
  highlighted selected tile.
- Game stage draws the 320×240 virtual canvas nearest-neighbor, outer HUD with
  title/LDL/score/best/lives/time, a matching control prompt strip, pause
  overlay (Start resume, B Home; input cleared while paused), and result overlay
  (A/Start retry, B/Home library). No input leaks across game switches.
- Controller disconnect/silence (500 ms): clear held/latched input and pause an
  active game; reconnect starts neutral and requires START to resume (A must not
  bypass). Library input is also gated after reconnect until START. Pairing
  overlay blocks all gameplay/library input.
- On tough/mobile devices, the shell detects coarse-pointer/touch mode and shows
  a native on-screen gamepad in the game view (profile-aware D-pad/A/B/START,
  multi-touch/sliding, ≥44px touch targets, portrait bottom deck/landscape
  letterboxes). Touch bits merge into the same input pipeline as remote/keyboard,
  clear on blur/pause/switch, and pad touches do not pin the auto-hiding bar.
- Fullscreen (`F`/HUD), compact connection pill/toast, wake lock where supported
  (request while playing/visible, release on hidden), display FPS reported to
  controller ~1/s. Controller diagnostics include RTT, jitter, input rate, FPS.
- Keyboard fallback: Arrow keys = D-pad, A or Space = A, B = B, X = favorite,
  Y = cycle library view, Enter = Start, Escape = pause, Backspace or H =
  Home/library.
- Preserve test hooks: shared `window.__LODALITE_DISPLAY_TEST__` plus
  `window.__ARCADE_TEST__` exposing view/current game/library selection/favorites/
  recent/paused/requireStart/game state and helper methods for QA (launch/home/
  select/setLibraryView).
- Root lobby (`index.html` / `home.css`) adds a prominent Retro Arcade group
  entry linking to `/arcade/` without breaking the existing 10 `.game-card`
  tiles/tests.

## File ownership for this wave

- **Foundation shell agent:** `arcade/**` (engine, shell, library, covers) and
  `shared/display/connection.js` only if needed for the `home` callback.
- **Wire/controller agent:** `worker/**`, `controller/**`.
- **Home entry agent:** root `index.html`, `home.css`, `home.js`.
- **Game agents (4):** only their assigned `arcade/games/ldl-xxx.js` files
  (plus optional small data modules inside `arcade/games/` named with their range
  prefix if useful).
- **PM:** `shared/arcade-games.js`, `shared/games.js`, `docs/**`, `README.md`,
  `tests/**`, configs. Do not edit another agent's files; no commits/deploys.

## Wave 3 upgrade: campaign slices, 4 face buttons, 720p cadence, checkpoints

The third content pass grows cartridges from three-stage demos into campaign
slices (and, when complete, 4 worlds x 3 stages = 12 stages). It relaxes the
old 2-button / 320x240 crisp-only presentation while preserving cartridge
purity and shell ownership.

### Controls

- **Universal baseline:** D-pad + A must be sufficient to clear every stage of
  every cartridge. B is the first additional face button; X and Y may be used
  when the design earns them.
- **No L/R / six-button requirement** in Wave 3. `shared/protocol.js` already
  defines A, B, X, Y, START, SELECT; do not add protocol bits.
- **Progressive teaching:** a world's new verb is introduced in a safe beat in
  its first stage. Extra buttons must not be required to clear a stage or boss;
  they are economy/mastery tools with a slower baseline path.
- Profiles in `shared/arcade-games.js` declare the buttons/labels the game
  actually uses; the shell prompt strip and touch pad render from the profile.
  `arcade/mobile-pad.js` supports X/Y when listed in the profile.
- START remains shell-owned pause/resume; Home remains the universal return to
  library. Cartridges never listen for START/Home.

### Campaign state and progression

- `getState()` returns `state: "title" | "playing" | "won" | "over"`, plus:
  - `level` (1..`levels`, global campaign stage number) and `levels` (total
    stages in this cartridge; 6 for a two-world slice, 12 for a full campaign);
  - optional `world` (1-based), `stage` (1..3), `worldName`, `stageName`;
  - existing optional `score`, `lives`, `time`, `label`, `message`.
- The shell HUD chip shows `WORLD n-s` when world/stage metadata is present,
  otherwise `LEVEL n/N`.
- World 1 is the existing three levels (Dock Ring / etc.) preserved as stages
  1-1, 1-2, 1-3; its previous win screen becomes the World 1 clear beat, not
  the end of the cartridge. Further worlds follow establish / complicate
  (mini-boss or rival) / climax + reward + story transition.
- Story stays in-canvas, short, skippable, and never blocks live play for more
  than a short card/banner. Original names/art only.

### Checkpoint API (optional cartridge methods)

Cartridges that support campaign progress expose:

```js
getCheckpoint()
// -> plain JSON-serializable object (small, < 4 KB) or null when nothing to
//    save (e.g. on title before any run). Called by the shell when a stage is
//    reached, on Home, and on page hide.
```

`createGame({ seed, checkpoint })` and `reset(seed, options)` accept an optional
`options.checkpoint` (the previously returned object). Invalid/version-mismatched
checkpoints must be ignored safely. Cartridges remain storage-free; the shell
persists one checkpoint per game under `localStorage` key
`lodalite.arcade.v1.campaign` and passes it back on launch/retry.

Title-screen behavior with a restored checkpoint: the default A/START still
starts via `startRun()`; the cartridge may expose a title menu to choose
Continue vs New Run using D-pad/X/Y (those inputs reach the title update).
`reset(seed, { skipTitle: true, checkpoint })` restarts at the current stage
from the supplied checkpoint (or level 1 if none); result-overlay Retry uses
this path.

### Presentation, 720p, and render cadence

- Visual target: 4:3, 960x720 (3x logical 320x240) at the 720p class, preserving
  integer-scaled pixel art and crisp text. The shell keeps its existing 4:3
  canvas scaling; cartridges continue to draw in 320x240 logical coordinates
  unless a future contract says otherwise.
- Simulation remains deterministic fixed 60 Hz. Cartridges may opt into 30 Hz
  rendering through `shared/arcade-games.js` profile metadata
  `presentation: { renderHz: 30 }`; the shell calls `render(ctx, alpha)` at
  roughly 30 Hz with `alpha = accumulator / FIXED_DT` in [0,1). Cartridges that
  ignore `alpha` keep working unchanged. Collision/timers/RNG must never depend
  on render cadence or mutate state in `render`.
- 10 Hz is not a default gameplay cadence for action cartridges. It may be used
  for non-interactive cards/interludes or as a deliberate per-world mechanic
  (e.g. a 10 Hz enemy-world beat against a fluid player) with telegraphed
  fairness and deterministic 60 Hz collision.

### Campaign slice acceptance (Wave 3 rollout)

For each campaign cartridge in the first rollout:

- 6 stages (World 1 existing 3 + World 2 new 3), `levels: 6`, `world`/`stage`
  metadata, title/continue behavior, checkpoint round-trip, B verb introduced
  in 2-1, mini-boss/rival encounter in 2-2, boss/climax + reward + story in
  2-3, A-only clearability, deterministic seeded replay, and no DOM/timer/storage
  access in the cartridge.
- Existing Wave 2 checks still pass: starts on `title`, pure module, seeded RNG,
  valid level/score/state, renders title and playfield.
- Later waves extend the same cartridge to Worlds 3-4 (12 stages) with X/Y.

## Wave 3.1: Cycle progression

Campaign slices add an optional endless **Cycles** layer on top of the campaign.
Cycles start at **1** and increment after the final campaign win. Shell and
helper defaults are backward-compatible: cartridges that never mention `cycle`
behave exactly as before and are treated as cycle 1.

### Shared helper (`arcade/engine/progression.js`)

```js
// Pure, dependency-free ES module; importable by cartridges and tests.
export const MIN_CYCLE = 1;
export const MAX_CYCLE = 99;
export const DEFAULT_CYCLE = 1;
export const CYCLE_SCALING = Object.freeze({
  enemyHpStep: 3, bonusStep: 2, scoreStep: 2, pressureStep: 0.25,
});

export function normalizeCycle(value, fallback = 1); // int clamp [1, 99]
export function isValidCycle(value);                 // true for int 1..99
export function nextCycle(value, step = 1);          // capped at MAX_CYCLE
export function mixCycleSeed(seed = 1, cycle = 1);   // deterministic uint32
export function cycleTuning(cycle = 1, overrides = {});
// -> frozen plain object:
// { cycle, enemyHpMul, pressureMul, bonusMul, scoreMul, ...overrideKeys }
```

Recommended default scaling for cycle `n >= 1` (normalized/clamped):

| Field | Formula | Cycle 1 | Cycle 2 | Cycle 3 |
| --- | --- | --- | --- | --- |
| `enemyHpMul` | `3 ** (n - 1)` | 1 | 3 | 9 |
| `pressureMul` | `1 + 0.25 * (n - 1)` | 1 | 1.25 | 1.5 |
| `bonusMul` | `2 ** (n - 1)` | 1 | 2 | 4 |
| `scoreMul` | `2 ** (n - 1)` | 1 | 2 | 4 |

`pressureMul` is tunable: cartridges may use it for enemy count, fire rate,
speed, or timer pressure, and may pass per-game `overrides` (e.g.
`{ bossHpMul: 1.5, extraPickups: true }`). The four multiplier fields can also
be overridden with positive finite numbers; `cycle` itself is never overridden
and prototype-polluting keys (`__proto__`, `constructor`, `prototype`) are
ignored. Cartridges should call `cycleTuning(cycle)` rather than hard-coding
multipliers.

### Cartridge contract

- `getState()` may include `cycle` (integer >= 1). When present the shell shows
  a compact `CYCLE n` HUD chip alongside the level/world chip; when absent the
  HUD is unchanged (no chip, no empty placeholder). Title screens may show the
  current cycle in-canvas for flavor.
- `getCheckpoint()` includes `cycle` for cycle-aware cartridges. Checkpoint
  version handling stays per cartridge; invalid checkpoints are ignored and
  default to cycle 1.
- Stage seeds must mix the cycle (use `mixCycleSeed(stageSeed, cycle)` or an
  equivalent deterministic mix) so repeating a campaign at a higher cycle is
  not an identical replay.
- After the final campaign win at cycle `n`, a cartridge may return a
  **next-cycle checkpoint** from `getCheckpoint()` positioned at level 1 /
  world 1 / stage 1 with `cycle: n + 1`. The shell persists that checkpoint as
  usual; result-overlay Retry/Continue passes it back via
  `reset(seed, { skipTitle: true, checkpoint })`, starting the next cycle
  immediately. If the cartridge returns `null` after a completed run, the shell
  clears the saved checkpoint as before.
- On `"over"` (or normal retry during a cycle) the current stage checkpoint is
  restored; Retry uses the same checkpoint path and must not jump cycles.
- Restricted rules still apply: no DOM, storage, timers, network, or global
  listeners in cartridges; all cycle state lives in cartridge memory and
  checkpoints.

## Wave 3.2: Transition and story beats

No state transition should be an instant "bampf". Every campaign cartridge must
make death, failure, stage clear, world clear, and campaign completion legible
and story-bearing:

- **Life loss / crash:** keep the player/object visible; show an explosion,
  impact, debris, flash, and/or screen shake plus a readable callout explaining
  what hit them and how many lives remain; hold briefly before respawn.
- **Final defeat / over:** enter an internal defeat beat while `state` remains
  `"playing"` for ~1.4–2.0 s (explosion/wreck/impact + cause line). Only then
  set `state = "over"` so the shell result overlay appears after the beat.
- **Stage clear:** let final explosions/particles resolve; show a clear card
  (~2.0–3.0 s) with stage name, score/bonus, and a short outcome/story line;
  skippable with A/B only after ~0.4 s; then advance.
- **World clear:** longer story-bearing card (~2.8–4.0 s) explaining the world
  outcome and transition to the next world.
- **Campaign complete:** hold `state = "playing"` for ~2.8–4.0 s with a
  victory/ending beat explaining what happened/why, stats, and next-cycle
  notice before setting `state = "won"`. Preserve next-cycle checkpoints.
- Beats must be deterministic, Canvas-drawn, readable at couch distance, never
  blank the playfield, and keep cartridge purity/render purity. A/B (and
  existing actions) may skip only after the beat's delay.

## Wave 3.5: Tiers (Easy / Medium / Pro+ / Ascend), stars, and leaderboards

Cycles map to four named **tiers**. The shell owns tier unlock progress,
per-tier bests, local stars, and local/online leaderboards; cartridges stay
pure and receive a read-only progress snapshot on launch/reset.

### Tier model (`arcade/engine/progression.js`)

| id | key | name | base cycle | stars |
| --- | --- | --- | --- | --- |
| 1 | `easy` | `EASY` | 1 | yes |
| 2 | `medium` | `MEDIUM` | 2 | yes |
| 3 | `pro` | `PRO+` | 3 | yes |
| 4 | `ascend` | `ASCEND` | 4 | no (endless counter) |

- Cycle 1 is Easy, cycle 2 is Medium, cycle 3 is Pro+, and cycles `4..99` are
  Ascend (`ASCEND 4`, `ASCEND 5`, ...; there is no cap beyond `MAX_CYCLE = 99`).
- Unlock rules: Easy is always unlocked; clearing Easy (winning cycle 1) unlocks
  Medium; clearing Medium unlocks Pro+; clearing Pro+ unlocks Ascend. Clearing
  Ascend cycle `n >= 4` advances `highestAscend` to `max(highestAscend, n)`.
- Additional pure exports: `TIERS`, `TIER_KEYS`, `ASCEND_TIER`, `MAX_STARS`,
  `normalizeTierKey(value)`, `tierForKey(value)`, `tierForCycle(cycle)`,
  `tierKeyForCycle(cycle)`, `tierLabelForCycle(cycle)`,
  `standardTierCycle(tierOrKey)`, `emptyProgress()`, `normalizeProgress(raw)`,
  `isTierUnlocked(tierOrKey, progress)`, `unlockedTierKeys(progress)`,
  `ascendStartCycle(progress)` (`max(4, highestAscend + 1)`, capped at 99),
  `recordTierClear(progress, cycle)`, and
  `recordTierBest(progress, tierOrKey, { score, time })`. Clear/best helpers
  return new frozen progress objects and never mutate their input. Existing
  cycle helpers (`normalizeCycle`, `isValidCycle`, `nextCycle`,
  `mixCycleSeed`, `cycleTuning`) are unchanged.

Canonical progress shape (JSON-safe, frozen, no redundant `unlocked` stored):

```js
{
  cleared: ["easy", "medium", "pro"], // canonical lowercase tier keys
  highestAscend: 0,                   // 0 or highest cleared Ascend cycle (4..99)
  bestByTier: {                       // best winning score (and that run's time)
    easy: { score: 1200, time: 45.2 },
    medium: { score: 800, time: null },
    ascend: { score: 300, time: 12 },
  },
}
```

`normalizeProgress(raw)` accepts tier ids/keys/names in `cleared`, fills lower
tier prerequisites, clamps `highestAscend` to `0` or `4..99`, and strips
unknown/prototype keys. `unlockedTierKeys(progress)` derives the unlocked tier
keys.

### Cartridge contract (all 20 cartridges)

`createGame({ seed, checkpoint, progress })` and
`reset(seed, { skipTitle, checkpoint, progress })` must accept an optional
`progress` object (the canonical shape above or a normalized copy). Cartridges
must not mutate `progress`; use pure helpers such as `isTierUnlocked`,
`unlockedTierKeys`, `ascendStartCycle`, `standardTierCycle`,
`tierKeyForCycle`, and `tierLabelForCycle`.

- **Title screen tier selector:** draw the four tiers on the title screen using
  `progress` (e.g. `EASY`, `MEDIUM`, `PRO+`, `ASCEND`, with the next Ascend
  cycle from `ascendStartCycle(progress)`). Show cleared/unlocked/locked state
  (e.g. stars for Easy/Medium/Pro+, best Ascend cycle). Left/Right (and/or
  Up/Down) on the title screen move the selection; the shell does not swallow
  directional input on title. Keep A/START as "start selected tier" via
  `startRun()` (optional Continue/New Run can still coexist where present).
  Locked tiers cannot start.
- The selected title tier chooses the starting cycle: Easy -> `1`, Medium -> `2`,
  Pro+ -> `3`, Ascend -> `ascendStartCycle(progress)`. The cartridge's
  `startRun()` (or state immediately after it) must start at the chosen cycle
  with `mixCycleSeed`-derived seeds. If `progress` is absent, treat Easy as
  selected/unlocked and cycle 1 (backward compatible with old callers/tests).
- **State fields:** `getState()` must include `cycle` (integer 1..99) and may
  also include `tier` / `tierKey` matching `tierKeyForCycle(cycle)` (the shell
  derives `tier`, `tierKey`, `tierLabel` from `cycle` when absent). Checkpoints
  continue to carry `cycle`; restored checkpoints keep their saved cycle.
- **Winning:** after the final campaign win at the selected cycle, the existing
  next-cycle checkpoint behavior applies (`cycle: n + 1`), which naturally maps
  to the next tier or the next Ascend cycle. The shell records the clear for
  the final winning cycle, updates per-tier best score/time, persists progress,
  then shows the result overlay; Retry/Continue receives the updated progress
  and next-cycle checkpoint.
- Cartridges remain storage/DOM/network/timer-free; no leaderboard calls inside
  game modules.

### Shell persistence and storage (`arcade/storage.js`, `arcade/console.js`)

- `lodalite.arcade.v1.progress`: JSON map `gameId -> progress`. APIs:
  `loadProgress(gameId)`, `saveProgress(gameId, progress)`,
  `updateProgress(gameId, updater)`, `loadAllProgress()`,
  `inferProgressFromCheckpoint(checkpoint)`. Only `ARCADE_GAME_IDS` are kept;
  values are normalized and the map is size-guarded (64 KB). Loading also
  migrates legacy `lodalite.arcade.v1.campaign` checkpoints when progress is
  missing: checkpoint cycle 2 implies Easy cleared (cycle 3 => Easy+Medium;
  cycle >= 4 => all standard tiers cleared and `highestAscend = cycle - 1`).
  Existing campaign checkpoints remain in place.
- Shell passes progress to `createGame`/`reset` (including retry). On a `"won"`
  result it derives the final cycle (`state.cycle`, default 1), calls
  `recordTierClear` + `recordTierBest`, saves progress, refreshes library stars,
  and best-effort POSTs the online leaderboard. It never posts on `"over"`.
- Game snapshots/public state expose `cycle`, `tier`/`tierKey`, `tierLabel`,
  and current-game `progress` (including derived `unlocked`). Library state
  exposes `starsByGame`, `ascendByGame`, `totalStars`, `maxStars` (60),
  `leaderboardOpen`, and `playerName`. Test hook adds
  `__ARCADE_TEST__.getProgress(gameId)`, `openLeaderboard()`,
  `closeLeaderboard()`, `getPlayerName()`, `setPlayerName(name)`.
- `lodalite.arcade.v1.playerName`: persisted player name, default `PLAYER`,
  sanitized to 1..16 uppercase alphanumeric characters (`sanitizePlayerName`,
  `loadPlayerName`, `savePlayerName`).

### Library stars, favorite heart, and leaderboard UI

- Each library tile shows a **heart** favorite toggle (`♡`/`♥`, preserving the
  `.tile-favorite` button, `aria-pressed`, and `Add/Remove <title> to favorites`
  labels) plus a **progress row**: three stars for cleared Easy/Medium/Pro+
  (filled gold vs dim outline, with an accessible label listing cleared/locked
  tiers) and an Ascend badge (`∞ N`) when `highestAscend > 0`. Progress stars
  are separate from favorites.
- A visible **Leaderboard** button in the library opens a modal with:
  - **Local Records**: total stars `X/60`, every cartridge alphabetically with
    its three stars, Ascend badge, and best score/time per tier from
    `progress.bestByTier` (`—` when none).
  - **Online**: `GET /api/leaderboard?limit=20` (optional `game`/`tier` query
    filters), showing name, cartridge title, tier label, cycle, score, and time,
    with a Refresh button and a graceful offline/error message.
  - **Player name** input persisted under the playerName key.
- The leaderboard HTTP base derives from `resolveWireUrl(window.location)`
  (`ws:` -> `http:`, `wss:` -> `https:`); `?wire=` overrides apply. The modal
  only fetches when opened/refreshed, never on library load. All/Favorites/
  Recently Played tabs and alphabetical ordering remain unchanged.

### Worker leaderboard API (consumed by the shell)

- `POST /api/leaderboard` with JSON body
  `{ name, gameId, tier, cycle, score, time }` where `tier` is
  `easy|medium|pro|ascend`, `cycle` is 1..99, `score` is a non-negative integer,
  and `time` is a number or `null`. Best-effort; response shape is not required
  for local play.
- `GET /api/leaderboard?limit=20[&game=ldl-00x][&tier=easy]` returns either an
  array or `{ entries: [...] }` (client also tolerates `leaderboard`/`scores`)
  of entries with `{ name, gameId, tier, cycle, score, time }`. CORS/errors are
  handled client-side by showing the offline message.
