# Lodalite.com — Game Pending

Lodalite.com lets one player use a laptop as the game display and a phone as a
landscape gamepad. After pairing once, the player can start, play, pause, and
restart **Game Pending** without touching the laptop.

## Live

- Display: <https://lodalite.com/>
- Controller: <https://lodalite.com/controller/>
- Relay Worker: `wss://wire.lodalite.com` (`GET /health` for a health check)

## How it works

1. Open <https://lodalite.com/> on the laptop and choose **CONNECT CONTROLLER**
   on the title screen.
2. Scan the QR code with the phone, or open the controller page and enter the
   6-character pairing code. The pairing code is single-use and expires after
   5 minutes.
3. Confirm on both screens. The phone shows a full-landscape gamepad: D-pad on
   the left, A/B/X/Y on the right, and Start/Select in the middle.
4. If the controller disconnects or goes silent for 500 ms, the display clears
   its input and pauses gameplay. The phone reconnects automatically with its
   reconnect token; a neutral state is sent first and **Start** resumes.

### Controls

| Control | Gameplay | Menus |
| --- | --- | --- |
| D-pad | Move, aim, climb, duck | Navigate choices |
| A | Jump, hold to glide | Confirm |
| B | Attack | Back |
| X | Dash | |
| Y | Open sandbox power-ups | |
| Start | Pause or resume | Confirm |
| Select | Open restart confirmation | |

Keyboard play and the display's direct on-screen touch controls remain
available. Press `F` (or use the display HUD button) to toggle fullscreen. The
controller has a small diagnostics toggle showing round-trip time, input update
rate, and display FPS.

## Architecture

- **Static site (GitHub Pages)** — the zero-build Game Pending ES-module game
  at the repo root, with pairing/display modules under `display/`.
- **Controller app** — `controller/index.html`, a dependency-free mobile
  touch gamepad that sends the full 10-button bitmask with increasing sequence
  numbers on every change and every 100 ms.
- **Relay Worker** — `worker/src/`, a Cloudflare Worker with one Durable Object
  (`SessionRoom`) per session relaying WebSockets between one display and one
  controller. Pairing metadata and reconnect tokens persist in Durable Object
  storage.
- **Shared protocol** — `shared/protocol.js` defines the button bits, timing
  constants, and local/production endpoint resolution.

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

Open <http://localhost:8000/>. On localhost the display and controller default
to `ws://localhost:8787` and `http://localhost:8000/controller/`.

## Tests

```sh
cd tests
npm install
npm test
```

The Playwright suite starts its own static server and `wrangler dev --local`,
then tests pairing, gameplay over real WebSockets, disconnects/reconnects,
menus, portrait handling, diagnostics, and Worker endpoints. See
[`tests/README.md`](tests/README.md) for Chromium/port options. A lower-level
Worker protocol smoke test is in [`worker/test/smoke.mjs`](worker/test/smoke.mjs).

## Deploy

```sh
npx wrangler deploy     # Worker + wire.lodalite.com custom domain
git push origin main    # GitHub Pages serves the repo root at lodalite.com
```
