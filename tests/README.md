# Lodalite end-to-end tests

Playwright-driven Chromium tests for the display, phone controller, relay
Worker, the ten Lodalite games, and the 20-game Retro Arcade console. They run
against the real local `wrangler dev --local` Worker and a local static server
rooted at the repository root.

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
redirects for the per-game routes plus `/arcade/`. `tests/fixtures/` holds tiny
extension fixtures used by the MIME assertions.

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

- Home menu at `/`: the **Retro Arcade** banner sits above the ten-game grid
  (cards match `shared/games.js` hrefs, titles, and genres) with no removed
  device wording or section labels; every card advertises Connect Controller;
  clicking each
  card loads its game page with the game-specific Connect Controller control
  and no console/page/HTTP errors or 404s (Game Pending exposes its canvas title
  item); the visible `a.arcade-entry[href="/arcade/"]` banner loads the 20-tile
  Retro Arcade library cleanly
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

Retro Arcade console (`e2e/arcade.test.mjs`):

- Root lobby Retro Arcade entry: visible `a.arcade-entry[href="/arcade/"]`,
  loads the 20-game library with zero console/page/HTTP errors and no external
  requests; 20 distinct 640×480 gameplay screenshot images from the start of
  level 1 (non-blank, unique data URLs) and titles matching
  `shared/arcade-games.js`; accessible All Games / Favorites / Recently Played
  tabs with Favorites and Recently Played empty states
- Simplified compact library tiles: artwork + prominent title + visible
  32-36px favorite star (`aria-pressed`, Add/Remove label, star click toggles
  without launching and persists), no `#library-detail`/detail classes, no
  LDL IDs, LODALITE cover text, genre tags, or best/no-score DOM; grid spans
  full width; no heading/eyebrow/description, `#library-prompts` prompt bar, or
  footer keyboard legend; one visible brand cluster; own header
  `#library-all-games-link` (`href="/"`, navigates to root lobby),
  `#library-fullscreen-btn` toggle, and `#connect-controller`; shared
  `#lodalite-hud` is `display:none`
- Direct tile interaction: clicking a tile launches immediately to the
  cartridge **title screen** in one click; focusing a tile updates the selected
  highlight/`aria-selected`; keyboard Enter or Space launches the focused/selected
  tile; A/Space = A, B = B, X = favorite, Y = cycle view; controller D-pad
  selection, A launch, X favorite, Y/START
  view cycling, B back to All Games; Favorites/Recently Played filtering/order,
  tab counts, and localStorage star-state persistence across reload
- Game-first layout across 1280x800, 1440x900, 1920x1080, 390x844, 320x568,
  and 844x390: `#arcade-app[data-view="game"]` hides header/footer/bezel
  decorations/legacy HUD and sizes the canvas to the largest 4:3 viewport fit
  (full-bleed desktop, full-width portrait with rotate/fullscreen hint, no
  horizontal overflow, no branding in game view); no visible LDL IDs; title
  surfaces hide the stats group, level chip, and Pause button
- Overlay bar + launch tip: `#game-overlay-bar` holds Library/title/stats/
  connection/fullscreen/pause (title only, no LDL badge), hides absent
  lives/time chips and hides all stat chips + level chip + Pause while on title
  (no em-dash placeholders), shows `LEVEL n/N` when `level`/`levels` are present
  once playing, keeps `#hud-label` text updated in a hidden wrapper; auto-hides
  after ~4s and reappears on
  pointermove/pointerdown/touchstart/keydown/focus; transient `#game-meta`
  prompt/hint tip is suppressed/hidden while `gameState === "title"`, appears
  after title -> playing confirm (A/START), retry `skipTitle`, and fades after
  ~4.5s; pause hides the tip; pause/result keep the bar visible; pause
  overlay carries `#pause-controls`, `#pause-prompts`, `#pause-hint`,
  `#pause-keys`, Resume/Library, and an All games link; result overlay is
  compact, title-only without LDL, and omits pause/prompt/legend blocks;
  fullscreen toggles cleanly; paired-controller heartbeat test guards against
  neutral input frames pinning the auto-hiding bar (plus real button input
  revealing it)
- Persistent Wire session: `/arcade/?wire=...&controllerBase=...` pairs to the
  `arcade-library` profile; launching with controller A opens the title then
  START confirms the run, pausing/resuming,
  shell retry (direct `reset(seed,{skipTitle:true})` to level 1), switching to
  another game by direct tile click, and Home all
  reuse the same pairing code, single display WebSocket, and single
  `/api/session` request; controller profile labels/visible buttons/hints
  update to each game and back to `arcade-library`; Home from a non-All library
  view resets to All Games
- Stage lifecycle (Marsh Crossing + Gravity Foundry): starts on title and
  confirms to level 1; canvas backing 320x240,
  4:3 visible non-blank canvas with smoothing disabled; HUD title/score/best/
  level/lives/time and hidden `#hud-label` match the shared profile (no LDL
  badge); present lives/time/level chips visible and absent ones hidden/empty;
  prompt/hint tip hidden on title and shown after START confirms play; START
  pauses (updates frozen, remote input neutral)
  and resumes; pause overlay controls/prompts/hint/keyboard legend/All games
  link; pause B/Home and result B/Home return to the library; Gravity Foundry
  hard-drop game over shows a compact title-only result overlay, saves best
  score in state + `localStorage`, keeps best in state/localStorage without
  library best-score DOM after reload, shows the saved best in the HUD on
  relaunch, and A/START retries with skipTitle directly into level 1 with a
  fresh seed/reset state
- Deep link `?game=ldl-001&seed=42` opens the title screen with the requested
  seed and Enter/START confirms; full
  keyboard fallback covers arrow navigation, tile focus highlight +
  Enter launch, A/Space = A, B = B, X favorite, Y view cycling, Escape
  pause/resume, and H home
- Wave 2 title gating: pause is ignored on title (Escape/B return to library); title reconnect
  disconnect does not pause or show the pause overlay, A cannot clear the
  `requireStart` gate or start the run, START clears the gate and starts level 1
  directly; opening pairing over a title does not pause, blocks keyboard input
  while open, and closing leaves the title intact and startable; a real level
  advance updates the visible `LEVEL n/N` chip (Orbital Defense 1/3 -> 2/3);
  launch tip is hidden on title, appears after START, hides on pause, does not
  return on resume, and reappears/fades ~4.5s after retry `skipTitle`
- Disconnect/reconnect (Dust Circuit): holding accelerate then closing the
  controller clears held/latched input, pauses/freezes the game, sets
  `requireStart`, and shows disconnected status; token reopen (including a
  full controller reload) resumes the profile, A cannot bypass the gate, START
  resumes neutral and time advances; library reconnect also gates A/D-pad
  until the first START unlock without cycling views
- Pairing overlay blocks both local keyboard and remote-hook input in the
  library and active game, pauses an active game on open, and does not
  auto-resume on close
- Controller diagnostics: RTT/jitter/input-rate/display-FPS state and DOM panel
  (jitter finite and `>= 0`, `ms` readout); visible universal Home control sends
  one `home` frame on release without altering the input bitmask
- All 20 cartridges launch through the shell in Chromium with a distinct seed:
  each launch shows a distinct non-blank title canvas and `gameState === "title"`
  (`level:1`, `levels >= 3`, score 0) with hidden stats/level chip/pause button
  and no overlays, rejects pause, then confirms via controller START or A
  (per profile) into playing level 1; controller profile sync, 320x240 canvas,
  mapped D-pad + A/B inputs, observable state/canvas response, HUD
  score/best/level/label and conditional lives/time chip parity, hidden tip on
  title then transient prompt/hint content after start, no errors, and no
  external requests
- Direct Worker relay probe: `arcade-library` session, display->controller
  canonical `{type:"game",game}` frames, and controller->display `{type:"home"}`
  frame while keeping input relay alive

Native mobile gamepad (`e2e/arcade.test.mjs`):

- Touch-mode detection/overrides: fine-pointer desktop contexts keep
  `touchMode:false` with no visible pad and unchanged input; `?touch=1` on a
  desktop context shows the pad and drives D-pad/A/START via pointer input;
  `?touch=0` hides it on a real coarse-pointer mobile context. State shape
  checks cover `touchMode`, `touchHeld`, `inputHeld`, `nativeGamepad`
  (`enabled/visible/buttons/pressed/pressedMask/held/labels/layout/profileId`),
  and `remote` (`held/remoteHeld/touchHeld/touchRawHeld/localHeld`).
- Mobile library + profiles (390x844 touch context): library pad hidden
  (also while pairing and while a cartridge is loading), Favorites/All tabs,
  favorite star and tile taps work without accidental launch; all 20
  cartridges sync pad button sets/labels/aria from `shared/games.js`
  (`ldl-001` D-pad+A+B+START; `ldl-006`/`ldl-013` D-pad+START only with
  hidden, unpressable A/B); Home restores the `arcade-library` profile.
- Mobile gameplay: real CDP touch START confirms title, D-pad hold/slide/
  diagonal maps bits and pressed DOM classes, multitouch D-pad diagonal + A +
  B ORs into `touchHeld`/`inputHeld`/`remote.held`, A/B taps, pointercancel,
  window blur and visibility hidden clear all bits/captures with no stuck
  input; Dust Circuit D-pad hold accelerates and advances state/canvas.
- Mobile lifecycle: touch START pause overlay, touch Resume returns with no
  stuck bits, Gravity Foundry hard-drop game over, touch Retry restarts with
  a fresh seed and launch tip, Home returns to library with pad hidden,
  title touch A starts the run, and repeated pad touches do not keep the
  auto-hiding overlay bar visible past ~4s.
- Mobile reconnect: paired controller disconnect/reconnect sets
  `requireStart`, gated pause keeps the pad visible for touch START, pause
  overlay sits above the overlapping narrow-landscape pad, touch A is blocked
  and time frozen, touch START clears the gate and resumes with no stuck bits.
- Mobile layout at 390x844, 320x568, 844x390 and 667x375: library pad hidden;
  portrait 390/320 canvases full-width (~292/240px tall) with the pad deck
  below; 844x390 canvas 520x390 centered with D-pad in the left letterbox and
  actions in the right letterbox (no canvas/pad overlap); 667x375
  landscape-overlay controls in bottom corners without overflow; all visible
  pad controls inside viewport, no document/body horizontal overflow, canvas
  center not intercepted by the pad layer, overlays above pad z-index, no
  console/page/HTTP errors. A dedicated assertion verifies visible pad controls
  and overlay action buttons are at least 44px on each tested viewport (D-pad
  buttons >=44px, START >=46-50px, overlay Resume/Library/Retry actions >=44px).

Wave 2 pure-module simulation (`e2e/arcade-wave2.test.mjs`, Node only):

- Imports all 20 `arcade/games/ldl-*.js` ES modules directly with a Canvas-2D
  recording stub and asserts every module is pure (no DOM/window/timers/network/
  storage/Math.random/wall-clock, no START/SELECT/Home reads, uses
  `createRng`), starts in `state === "title"` with `level:1`, `levels >= 3`,
  renders an original non-blank title with story/controls/PRESS prompt, ignores
  gameplay input while on title, exposes `startRun()` and
  `reset(seed,{skipTitle:true})` direct-to-playing, and deterministically
  reproduces the same state for the same seed/input sequence; source outside
  comments and every rendered `fillText` title/playfield/ending string are
  checked to contain no visible `LDL-0xx` text
- Deterministic long-run simulation across all 20 modules with varied input
  scripts (up to 120s each) verifies valid state/level/score/lives/time values,
  constant `levels`, non-empty ending/over messages, no rendered `LDL-0xx`
  strings, and representative multi-level progression/win (including Skyshield
  clearing all three levels and winning)

Wave 3 campaign-slice contract (`e2e/arcade-wave3.test.mjs`, Node only):

- All 20 cartridges (`ldl-001`..`ldl-020`) expose profile A/B plus
  progressive B/X/Y buttons and 30 Hz presentation metadata, **12-stage /
  4-world
  `level`/`levels` plus `world`/`stage` metadata, optional `getCheckpoint()`,
  checkpoint restore via `createGame({checkpoint})` / `reset(seed,{skipTitle,
  checkpoint})`, invalid-checkpoint safety, deterministic seeded replay, and
  render purity with interpolation alpha.
- The Playwright arcade suite also covers `WORLD n-s` HUD chips, X/Y mobile-pad
  parity, and campaign checkpoint persistence across page reload/Continue.

Wave 3.1 Cycle progression (`e2e/arcade-progression.test.mjs`, Node only):

- Shared `arcade/engine/progression.js` helper: cycle normalization/clamp
  (1..99), `nextCycle`, default per-cycle multipliers (enemy HP x3, pressure
  +25%, bonus/score x2), frozen `cycleTuning` output, safe per-game overrides
  (ignoring bad values and prototype-polluting keys), deterministic
  `mixCycleSeed`, and pure dependency-free importability.
- The shell exposes `cycle` in game snapshots/public state (`null` when absent)
  and shows a compact `CYCLE n` HUD chip only for cycle-aware cartridges.

Wave 3.5 Tiers, progress, player name (`e2e/arcade-tiers.test.mjs`, Node only):

- `TIERS` metadata (Easy/Medium/Pro+/Ascend), cycle-to-tier/label mapping
  (endless Ascend 4..99), frozen `normalizeProgress`, unlock rules
  (Easy -> Medium -> Pro+ -> Ascend), `ascendStartCycle`, immutable
  `recordTierClear`/`recordTierBest`, and legacy cycle helper compatibility.
- Storage progress map save/load/update, valid-id filtering, malformed-entry
  filtering, legacy campaign checkpoint migration (cycles cleared from
  checkpoint cycle), player-name sanitize/persist (1..16 uppercase alnum), and
  unchanged favorites/recent/best/campaign APIs.
- Platform Playwright tests updated for the favorite heart icon; the leaderboard
  modal fetches only when opened so the library offline/external-request guard
  remains green.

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
