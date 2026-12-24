# Lodalite.com

Lodalite.com turns a laptop into the game display and a phone into a landscape
gamepad. After pairing once, the player can start, play, pause, and restart
without touching the laptop.

## Live

- Games menu: <https://lodalite.com/>
- Game Pending: <https://lodalite.com/game-pending/>
- Vacuum Town: <https://lodalite.com/vacuum-town/>
- Phone controller: <https://lodalite.com/controller/>
- Relay Worker: `wss://wire.lodalite.com` (`GET /health` for a health check)

## Games

- **Game Pending** — run, jump, glide, shoot, and spend power-ups across
  procedural arenas. Phone controls: D-pad, A/B/X/Y, Start, Select.
- **Vacuum Town** — steer a hungry hole through a procedural town, swallow
  props to grow, and eat the city in two-minute rounds. Phone controls:
  D-pad, A (start/confirm), B (back/pause), Start (pause/resume).

## How it works

1. Open <https://lodalite.com/> and pick a game.
2. Choose **Connect Controller** (Game Pending title screen, or the header
   **Connect** button in Vacuum Town).
3. Scan the QR code with the phone, or open the controller page and enter the
   6-character pairing code. The pairing code is single-use and expires after
   5 minutes.
4. Play. The controller adapts its button layout and labels to the chosen game.
5. If the controller disconnects or goes silent for 500 ms, the display clears
   its input and pauses gameplay. The phone reconnects automatically with its
   reconnect token; a neutral state is sent first and **Start** resumes.

Keyboard play and each game's direct touch controls remain available. Press `F`
(or use the display HUD button) to toggle fullscreen. The controller has a
small diagnostics toggle showing round-trip time, input update rate, and
display FPS.

## Architecture

- **Home menu** — static `index.html` + `home.css` game cards.
- **Games** — zero-build ES-module game pages under `game-pending/` and
  `vacuum-town/`, each with a small display adapter under its `display/`
  directory.
- **Shared display shell** — `shared/display/` provides session creation,
  pairing QR overlay, connection/reconnect handling, HUD, fullscreen, FPS
  reporting, and the controller relay test hook.
- **Shared protocol/registry** — `shared/protocol.js` defines button bits,
  timing constants, and endpoint resolution; `shared/games.js` defines game
  metadata and controller profiles.
- **Controller app** — `controller/index.html`, a dependency-free mobile
  touch gamepad that applies the active game profile and sends the full button
  bitmask with increasing sequence numbers on every change and every 100 ms.
- **Relay Worker** — `worker/src/`, a Cloudflare Worker with one Durable Object
  (`SessionRoom`) per session relaying WebSockets between one display and one
  controller. Pairing metadata, game id, and reconnect tokens persist in
  Durable Object storage.

The full protocol and behavior contract is in
[`docs/implementation-contract.md`](docs/implementation-contract.md); the
original product brief is in [`concept.md`](concept.md).

## Local development

Requires Node.js 20+ and Wrangler authentication for deployment (local dev does
not require Cloudflare login).

```sh
# Terminal 1: relay Worker on localhost:8787
npx wrangler dev --port 8787 --local

# Terminal 2: static site on localhost:8000
python3 -m http.server 8000
```

Open <http://localhost:8000/>. On localhost, the display and controller default
to `ws://localhost:8787` and `http://localhost:8000/controller/`. `?wire=` and
`?controllerBase=` query overrides are supported for tests.

## Tests

```sh
cd tests
npm install
npm test
```

The Playwright suite starts its own static server and `wrangler dev --local`,
then tests the home menu, Game Pending and Vacuum Town pairing/gameplay over
real WebSockets, controller profiles, disconnects/reconnects, menus, portrait
handling, diagnostics, and Worker endpoints. See
[`tests/README.md`](tests/README.md) for Chromium/port options. Lower-level
Worker protocol smoke tests live in [`worker/test/smoke.mjs`](worker/test/smoke.mjs).

## Deploy

```sh
npx wrangler deploy     # Worker + wire.lodalite.com route
git push origin main    # GitHub Pages serves the repo root at lodalite.com
```
