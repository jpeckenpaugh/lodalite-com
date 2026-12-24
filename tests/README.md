# Lodalite end-to-end tests

Playwright-driven Chromium tests for the display, phone controller, relay
Worker, and all ten Lodalite games. They run against the real local
`wrangler dev --local` Worker and a local static server rooted at the
repository root.

## Prerequisites

- Node.js 20+
- A Chrome/Chromium binary. The runner looks for `/usr/bin/google-chrome`,
  `/usr/bin/chromium`, etc.; set `CHROMIUM_PATH` to override.
- `npm install` in this `tests/` directory (installs `playwright-core` only;
  no browser download is required when a system Chromium is available).

## Run

```sh
cd tests
npm test
```

`npm test` starts a static server on `http://localhost:4173` and
`npx wrangler dev --port 8787 --local`, runs the specs, then stops both child
process trees even when tests fail or the run is interrupted.

Ports are configurable to avoid collisions:

```sh
STATIC_PORT=4273 WIRE_PORT=8877 npm test
```

Use `TEST_NAME_PATTERN="new game" npm test` or
`TEST_FILE=e2e/new-games.test.mjs npm test` to run a subset.

The static test server serves the whole repo root with explicit MIME types for
HTML, JS/MJS, CSS, JSON, SVG, PNG/JPEG, ICO, WOFF/WOFF2, ONNX, and
`application/wasm` for `.wasm`, `Cache-Control: no-store`, and directory
redirects for the per-game routes. `tests/fixtures/` holds tiny extension
fixtures used by the MIME assertions.

## Coverage

Game Pending (`e2e/remote-controller.test.mjs`):

- Clean baseline load at `/game-pending/`, title menu (4 items), and keyboard controls
- Pairing overlay: 6-character code, QR content, controller URL with `code` and
  `game=game-pending`, cancel
- Pairing via code URL and via manual code entry; controller profile reports
  `game-pending`
- Real WebSocket gameplay: A/B/X/Y, D-pad, Start/Select, restart modal,
  multi-touch bitmask, short taps, title/pause/power-choice/restart menus
- Disconnect while holding a direction, token reconnect requiring Start,
  reload reconnect, single-use pairing code
- Invalid/malformed code UI and retry
- Portrait rotate prompt and landscape recovery
- Diagnostics: RTT, input rate, display FPS
- Worker health, CORS/preflight, and session creation

Multi-game home menu, Vacuum Town, and session metadata
(`e2e/multi-game.test.mjs`):

- Home menu at `/`: all ten cards match `shared/games.js` hrefs, titles, and
  genres; every card advertises Connect Controller; clicking each card loads
  its game page with the game-specific Connect Controller control and no
  console/page/HTTP errors or 404s (Game Pending exposes its canvas title item)
- Vacuum Town pairing via `#connect-controller`: overlay code, QR, returned
  controller URL with `game=vacuum-town`, connected confirmation, auto-dismiss,
  status pill, and cancel
- Controller Vacuum Town profile from `shared/games.js`: only D-pad + A/B/START
  visible, X/Y/SELECT hidden and unpressable, labels/hint updated,
  `__CONTROLLER_TEST__.getState().game === "vacuum-town"`
- Vacuum Town WebSocket gameplay: A and Start start a round, D-pad holds move
  the hole on both axes, short-tap latching, simultaneous diagonal touches,
  Start pause/resume with pause overlay, B pause/resume
- Pairing overlay blocks gameplay input; shop dialog closes with B/Start from
  the controller without breaking play
- Vacuum Town disconnect while holding a direction: pause, cleared input,
  stationary hole, token reconnect requiring Start, A ignored, Start resumes
  neutral, and controller reload auto-reconnect
- Vacuum Town manual code entry without a `game` query still applies the
  authoritative `paired.game` profile
- Worker session metadata: `{game:"vacuum-town"}` and default `game-pending`
  appear in `waiting`/`paired` messages; invalid game slugs return 400

Eight new games (`e2e/new-games.test.mjs`, helpers in `e2e/game-helpers.mjs`):
covers Rooftop Rush, Cupcake 2048, SCALE//SHIFT, River Rush, Lumentera,
Threat Sweep, Minesweeper, and Turbo Tails.

- Pairing/profile per game: `#connect-controller` opens the shared overlay
  with a 6-character code, QR, and returned `code` + `game=<id>` URL; cancel
  and reopen work; pairing shows the controller connected confirmation,
  Continue control, auto-dismiss, and display status pill; controller
  `__CONTROLLER_TEST__.getState().game`, visible/hidden buttons (hidden controls
  are unpressable), labels, and hint all match `getGame(id).controller` from
  `shared/games.js`
- Pairing overlay blocks gameplay input for all eight games (via the display
  test hooks + real waiting session), keeping held/latched input at zero
- Gameplay over real controller → Worker → display WebSocket:
  - Rooftop Rush: tutorial/new-run start, A and Up jump, D-pad lane change
    while airborne, B crouch with short-tap latch, Start pause/resume, Select
    opens/closes shop
  - Cupcake 2048: D-pad moves board and merges increase score, B cycles
    cupcake style, A and Start start a new reset board
  - SCALE//SHIFT: Start begins level, holding A shrinks and release expands,
    Start pause/resume, Select opens shop and B closes/resumes
  - River Rush: A/Right and B/Left steer, D-pad RIGHT/LEFT map to steering,
    Start pause/resume, Select restart modal cancel with B and confirm with A,
    and Select on the over screen returns to title
  - Lumentera: Start begins world, D-pad RIGHT advances player, A jumps, B
    sends the remote fire edge, Start pauses (ticks frozen) and resumes
  - Threat Sweep: A starts mission, D-pad cursor, A scans/deducts via local
    worker, X/Y/Select choose tools, B cycles tools, Start pause/resume, B from
    pause leaves mission and A resumes the active attempt
  - Minesweeper: default local PLAY, D-pad cursor, B flags, X toggles flag
    mode, A reveals with first-click safety, Y resets board, Start pause/resume,
    Select cycles PLAY → AI
  - Turbo Tails: D-pad menu focus, A activates default menu action, B backs out
    of setup, Start pauses/resumes race, held UP/RIGHT/A/X map into remote keys
    (gas/steer/boost/drift), Y triggers special, gas reaches a `?` box and B
    consumes the item, Select restart modal cancels with B
- Disconnect/reconnect per all eight games: closing the controller while
  holding an input clears held/latched state and pauses/gates according to the
  game; reopening with the saved token auto-reconnects with the reconnect
  notice; A is ignored; Start resumes with neutral controls/no stuck input.
  Cupcake verifies the first Start after reconnect only clears the gate without
  restarting, and a later Start starts a new game. A dedicated Turbo Tails test
  reloads the controller while holding gas, verifies token auto-reconnect and
  profile re-application, cleared gas, A ignored, and Start neutral resume.
- Static server: all existing/new routes and MIME types (including
  `application/wasm` and image/font/icon types), content-length, no-store
  header, wasm magic bytes, and directory redirect.

Polish pass (`e2e/polish.test.mjs`):

- Shared HUD on all ten game pages: `#lodalite-home-link` exists, is visible,
  has `href="/"`, text `All games` and accessible label `Back to all games`,
  stays inside the viewport and is the top hit target alongside
  `#lodalite-fullscreen-btn`; `#lodalite-connection-pill` exists. Clicking the
  link on representative pages (and pressing Enter on Lumentera) navigates to
  `/` and shows the ten-card lobby. No console/page/HTTP errors.
- HUD layout at 1280x800 and 390x844 with a real connected controller socket
  and after disconnect: link, fullscreen and pill stay inside the viewport, do
  not overlap each other, and do not overlap per-game key UI/controls (connect
  buttons, headers, HUD rows, title cards, consoles, home action buttons) for
  all ten games. (Catches the Turbo Tails mobile home-screen row overlap.)
- Offline/external request guard on all ten game pages on load: no request
  leaves localhost, no console/page/HTTP errors. Vacuum Town loads only local
  `/vacuum-town/fonts/*.woff2` with computed DM Sans / Space Grotesk families
  loaded and no Google Fonts requests. Minesweeper default PLAY loads local
  `policy.js` but no ORT runtime or ONNX model, and stays fully local.
- Minesweeper AI and RACE over a real controller + Worker connection import the
  vendored `minesweeper/vendor/onnxruntime-web` module/loader/wasm and local
  `models/policy-*.onnx`, use the real backend badge (not stub fallback), make
  AI moves and reveal race AI cells, with zero external requests.
- SCALE//SHIFT shared profile includes visible X (`Mute`) / Y (`Ranks`);
  controller X toggles `#mute-btn` text and snapshot `muted`/`muteLabel`, Y
  opens ranks (pausing) and closes/resumes, B and Start close ranks/resume,
  and after disconnect/reconnect `requireStart` blocks X and Y until Start.
- Turbo Tails seeded active Grand Prix series: controller D-pad/A navigates
  Home → Adventure → Retire cup, inline confirm/cancel DOM appears with safe
  Cancel default focus, B cancels while preserving series in memory/localStorage,
  D-pad/A confirm clears series in memory/localStorage, and no native
  `confirm()` dialog/call occurs.
- Minesweeper pause overlay: `#pause-new-seed` is visible and reachable via
  D-pad from Resume, A generates a new random seed and rebuilds a fresh paused
  board (status message, seed URL/input updated, counts reset), Start resumes,
  Y reset preserves the new seed, and the laptop-only numeric `#seed-input`
  still works via keyboard without being inside the controller pause overlay.
