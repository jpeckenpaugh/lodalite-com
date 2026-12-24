# Lodalite end-to-end tests

Playwright-driven Chromium tests for the display, phone controller, and relay
Worker. They run against the real local `wrangler dev --local` Worker and a
local static server rooted at the repository root.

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

Use `TEST_NAME_PATTERN="gameplay:" npm test` to run a subset by test name.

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

- Home menu at `/`: Game Pending and Vacuum Town cards link to `/game-pending/`
  and `/vacuum-town/`; clicking each loads the game with no console/page errors
  or 404s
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
