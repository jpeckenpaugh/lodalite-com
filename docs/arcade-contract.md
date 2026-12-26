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
