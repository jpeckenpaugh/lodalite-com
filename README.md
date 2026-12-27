# Lodalite.com

Lodalite.com turns a laptop into the game display and a phone into a landscape
gamepad. Pick a game from the lobby, pair a phone once, and play without
touching the laptop.

## Live

- Games lobby: <https://lodalite.com/>
- Retro Arcade library: <https://lodalite.com/arcade/>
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

### Retro Arcade

The **Retro Arcade** at `/arcade/` is a single-page console with 20 original
320×240 pixel-art cartridges (`LDL-001`–`LDL-020`): Pulse Court, Crystal
Cascade, Orbital Defense, Drift Sector, Circuit Crawler, Marsh Crossing,
Gravity Foundry, Lantern Labyrinth, Star Swarm, Skyshield, Garden Siege, Deep
Excavation, Prism Hopper, Clocktower Climb, Sky Lancers, Frontier Patrol, Fuse
Factory, Midnight Courier, Dust Circuit, and Iron Outpost.

- Pair the phone once in the Arcade shell; pairing persists while browsing,
  launching, pausing, retrying, returning Home, and switching cartridges.
- Every cartridge opens on its own illustrated **title screen** with story,
  controls, and a start prompt, then runs themed levels with new enemies,
  hazards, bonus pickups/power-ups, escalating objectives, and an ending. The
  game HUD tracks score, best, world/stage (or level), and optional lives/time.
- **Wave 3 campaign slices** now cover all 20 cartridges: every game has **12
  stages across four themed worlds** (4 worlds × 3 stages) with progressive
  mastery verbs (B/X/Y), named rivals, a boss/climax + reward at the end of each
  world, a full campaign ending, stage-start checkpoints with title
  Continue/New Run, and a supersampled 4:3 canvas with optional 30 Hz render
  cadence. D-pad + A (or the game's original movement baseline) remains the
  guaranteed path; extra face buttons are progressive, optional mastery tools.
- **Cycles (Wave 3.1)** apply to all campaign slices: beat the final stage to
  unlock the next Cycle from World 1-1 with enemy/objective strength ×3 and
  compounded bonus potency/score ×2 per cycle (×9/×4 on Cycle 3), with the HUD
  showing `CYCLE n` and checkpoints persisting the current/next cycle.
- **Tiers, stars, and leaderboards (Wave 3.5):** Cycles map to **EASY** (1),
  **MEDIUM** (2), **PRO+** (3), and endless **ASCEND** (4+). Clear Easy to unlock
  Medium, Medium to unlock Pro+, Pro+ to unlock Ascend; each cleared standard
  tier earns a star on the library tile (60 total) and Ascend shows its highest
  cleared cycle (`∞ N`). Title screens offer a tier selector using saved
  progress. Favorites use a heart (`♡`/`♥`), leaving stars for progress. A
  **Leaderboard** button opens local records (stars, Ascend, best score/time per
  tier) and the optional online top 20 from `GET /api/leaderboard`, plus a saved
  player name (posted on wins to `POST /api/leaderboard`, best effort/offline
  safe).
- Browse **All Games** (alphabetical by title), **Favorites**, and **Recently
  Played** with the D-pad; A launches, B goes back, X favorites, Y/Start cycles
  views. Each tile shows a gameplay screenshot from the beginning of level 1,
  progress stars/Ascend badge, and favorite heart.
- Updated campaign cartridges include **transition beats**: visible explosions/
  wreckage and cause callouts on life loss, held timing before respawn/over,
  story-bearing stage/world clear cards, and campaign-complete/next-cycle
  ceremonies before the result overlay appears.
- The phone keeps a universal **Home** button to return to the library from any
  game. Profiles drive visible buttons and labels (up to D-pad + A/B/X/Y),
  START pauses/resumes, and the profile-aware touch pad mirrors the phone
  controller.
- On a phone or touch-first mobile device, the arcade shell automatically shows
  an on-screen gamepad with the same profile-aware controls (D-pad, A/B when the
  game uses them, START), so games can also be played natively without a second
  device. Layouts adapt to portrait and landscape, with ≥44px touch targets.
- Best scores, tier progress/stars, player name, favorites, recent order, and
  last-run seeds/inputs are stored locally. The full cartridge/engine contract
  is in [`docs/arcade-contract.md`](docs/arcade-contract.md).

### P2P multiplayer and spectators (first experiment)

- **Pulse Court 2P:** a second phone can join a room as seat 2
  (`/controller/?code=…&seat=2`). Both controllers exchange inputs with the
  display over WebRTC DataChannels, with the Worker relay as fallback. Pulse
  Court reads the second input as `input.p2` for a P1-vs-P2 duel.
- **Spectators on all 20 games:** `/watch/?code=…` joins a read-only room. The
  display streams a compact deterministic **replay log** (seed, commands and
  input events) instead of images; spectators run the same pure cartridge
  locally (late joins fast-forward the log) and render the game themselves.
- **Distribution tree:** up to **14 total participants** per room, distributed
  as a WebRTC binary tree (root normally 2 children, temporary overflow up to 4,
  leaf-only rebalancing/reattach if someone leaves). Nodes forward small binary
  replay batches; Worker traffic is limited to signaling/control and rare
  per-edge fallback.
- **Arcade Lobby / matchmaking:** `/lobby/` shows generated player identity,
  online presence, live public tables, **Join 2P** (Pulse Court open seat) and
  **Watch** buttons, plus direct player invitations (accept/decline) — no
  copying links around. Opening **Room** in a game view creates the host session
  if needed, auto-lists the game in the lobby (toggleable), and keeps links/QR
  only as a secondary fallback.
- Design notes: [`docs/p2p-multiplayer-plan.md`](docs/p2p-multiplayer-plan.md).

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

- **Lobby** — static `index.html` + `home.css` + `home.js` Retro Arcade banner
  above the 10-tile game grid.
- **Games** — zero-build game pages at root `/<game-id>/`, each with a display
  adapter under its `display/` directory and optional game-side remote seams.
- **Retro Arcade console** — `arcade/` with a shared 320×240 fixed-60Hz engine
  (`arcade/engine/`), 20 cartridge modules (`arcade/games/ldl-001.js` …
  `ldl-020.js`), gameplay screenshot tiles, and the persistent-pairing library shell.
- **Shared display shell** — `shared/display/` provides session creation,
  pairing QR overlay, connection/reconnect handling, HUD, fullscreen, FPS
  reporting, and the controller relay test hook.
- **Shared protocol/registry** — `shared/protocol.js` defines button bits,
  timing constants, and endpoint resolution; `shared/games.js` defines the game
  catalog and controller profiles.
- **Controller app** — `controller/index.html`, a dependency-free mobile
  touch gamepad that applies the active game profile and sends the full button
  bitmask with increasing sequence numbers on every change and every 100 ms.
- **Relay/room Worker** — `worker/src/`, a Cloudflare Worker with one Durable
  Object (`SessionRoom`) per room. It handles display/controller pairing,
  seat 1/2, spectator `/ws/watch` joins, room roster/config, WebRTC signaling
  relay, and per-edge fallback, plus the ephemeral `LeaderboardRoom` API.
- **Multiplayer client modules** — `shared/p2p.js` (WebRTC PeerLink +
  relay transport), `shared/player-identity.js` (generated identity),
  `shared/lobby-client.js`, `arcade/multiplayer/` (topology, replay-log,
  replay-host, p2p-host, room-host), `watch/` (spectator replay page), `lobby/`
  (presence/table/invite matchmaking page).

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
then tests the root lobby, Retro Arcade library and all 20 cartridges, pairing
profiles, gameplay over real WebSockets, disconnect/reconnect gating, controller
Home/profile switching, reload handling, portrait behavior, diagnostics, MIME
types, and Worker endpoints. See
[`tests/README.md`](tests/README.md) for Chromium/port options. Lower-level
Worker protocol smoke tests live in [`worker/test/smoke.mjs`](worker/test/smoke.mjs).

## Deploy

```sh
npx wrangler deploy     # Worker + wire.lodalite.com route
git push origin main    # GitHub Pages serves the repo root at lodalite.com
```
