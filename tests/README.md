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
`npx wrangler dev --port 8787 --local`, runs the spec, then stops both child
process trees even when tests fail or the run is interrupted.

Ports are configurable to avoid collisions:

```sh
STATIC_PORT=4273 WIRE_PORT=8877 npm test
```

Use `TEST_NAME_PATTERN="gameplay:" npm test` to run a subset by test name.

## Coverage

- Clean baseline load, title menu (4 items), and keyboard controls
- Pairing overlay: 6-character code, QR content, controller URL, cancel
- Pairing via code URL and via manual code entry
- Real WebSocket gameplay: A/B/X/Y, D-pad, Start/Select, restart modal,
  multi-touch bitmask, short taps, title/pause/power-choice/restart menus
- Disconnect while holding a direction, token reconnect requiring Start,
  reload reconnect, single-use pairing code
- Invalid/malformed code UI and retry
- Portrait rotate prompt and landscape recovery
- Diagnostics: RTT, input rate, display FPS
- Worker health, CORS/preflight, and session API
