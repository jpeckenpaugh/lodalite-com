# Lodalite.com

Lodalite.com turns a laptop into the game display and a phone into a landscape
gamepad. Pick a game from the lobby, pair a phone once, and play without
touching the laptop.

## Live

- Games lobby: <https://lodalite.com/>
- Controller: <https://lodalite.com/controller/>
- Relay Worker: `wss://wire.lodalite.com` (`GET /health` for a health check)

### Games

| Game | Path | Phone controls |
| --- | --- | --- |
| **Game Pending** | `/game-pending/` | D-pad, A jump/glide, B attack, X dash, Y power-ups, Start pause, Select restart |
| **Vacuum Town** | `/vacuum-town/` | D-pad, A start/confirm, B back/pause, Start pause |
| **Rooftop Rush** | `/rooftop-rush/` | D-pad lanes/jump, A jump, B crouch, Start pause, Select shop |
| **Cupcake 2048** | `/cupcake-2048/` | D-pad slide/merge, A new game, B style, Start restart |
| **SCALE//SHIFT** | `/scale-shift/` | D-pad menus, A hold to shrink, B back, Start pause, Select shop |
| **River Rush** | `/river-rush/` | D-pad or A/B held steering, Start pause, Select restart |
| **Lumentera** | `/lumentera/` | D-pad move/powers, A jump/glide, B fire, Start pause, Select restart |
| **Threat Sweep** | `/threat-sweep/` | D-pad cursor, A use tool, B cycle/back, X scan, Y clear, Select mark, Start pause |
| **Minesweeper** | `/minesweeper/` | D-pad cursor, A reveal, B flag, X flag mode, Y new board, Start pause, Select mode |
| **Turbo Tails** | `/turbo-tails/` | D-pad steer/gas/brake, A boost, B item, X drift, Y special, Start pause, Select restart |

## How it works

1. Open <https://lodalite.com/> and choose a game.
2. Choose **Connect Controller** in the game.
3. Scan the QR code with the phone, or open the controller page and enter the
   6-character pairing code. The pairing code is single-use and expires after
   5 minutes.
4. Play. The controller adapts its button layout and labels to the game.
5. If the controller disconnects or goes silent for 500 ms, the display clears
   its input and pauses or gates gameplay. The phone reconnects automatically
   with its reconnect token; a neutral state is sent first and **Start** resumes.

Keyboard play and each game's direct touch controls remain available. Press `F`
(or use the display HUD button) to toggle fullscreen. The controller has a
small diagnostics toggle showing round-trip time, input update rate, and
display FPS.

## Architecture

- **Lobby** — static `index.html` + `home.css` + `home.js` 10-tile game grid.
- **Games** — zero-build game pages at root `/<game-id>/`, each with a display
  adapter under its `display/` directory and optional game-side remote seams.
- **Shared display shell** — `shared/display/` provides session creation,
  pairing QR overlay, connection/reconnect handling, HUD, fullscreen, FPS
  reporting, and the controller relay test hook.
- **Shared protocol/registry** — `shared/protocol.js` defines button bits,
  timing constants, and endpoint resolution; `shared/games.js` defines the game
  catalog and controller profiles.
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

## Sources & licenses

The ten games are vendored from their upstream repositories. See
[`docs/game-sources.md`](docs/game-sources.md) for source snapshots, live
origins, license status, controller profiles, and known laptop-only gaps (for
example, Vacuum Town's map/mouth/extra selectors and shop items, Lumentera's
world/mute/record hotkeys, and Minesweeper's seed/model controls). Bundled
third-party components and fonts are documented in
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) with license texts under
[`LICENSES/`](LICENSES/). The site itself is MIT-licensed under
[`LICENSE`](LICENSE).

CI runs JavaScript syntax checks and the Playwright end-to-end suite on every
push and pull request via [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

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
then tests the 10-game lobby, pairing profiles, gameplay over real WebSockets,
disconnect/reconnect gating, controller reloads, portrait handling,
diagnostics, MIME types, and Worker endpoints. See
[`tests/README.md`](tests/README.md) for Chromium/port options. Lower-level
Worker protocol smoke tests live in [`worker/test/smoke.mjs`](worker/test/smoke.mjs).

## Deploy

```sh
npx wrangler deploy     # Worker + wire.lodalite.com route
git push origin main    # GitHub Pages serves the repo root at lodalite.com
```
