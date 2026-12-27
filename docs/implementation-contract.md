# Lodalite.com implementation contract

This file is the coordination contract for the parallel implementation of the
phone-controller feature described in `concept.md`. Keep code consistent with
this contract; update it only through the project manager.

## Deployments and local development

- Static display: `https://lodalite.com/` from the repo root (GitHub Pages).
- Controller page: `https://lodalite.com/controller/` (`controller/index.html`).
  The QR URL is `${controllerBase}?code=ABCDEF`; `/controller` without the
  trailing slash is expected to redirect to `/controller/`.
- Relay Worker: `wss://wire.lodalite.com` (Worker route in `wrangler.jsonc`, deployed as `lodalite-gamepad-wire`).
- Local development: static server on any port, Worker via
  `npx wrangler dev` on `localhost:8787`.
- Clients resolve endpoints with `resolveWireUrl()` and
  `resolveControllerUrl()` from `shared/protocol.js`. Query overrides
  `?wire=...` and `?controllerBase=...` are supported for tests.

## Button bitmask

`shared/protocol.js` is the single source of truth:

| Bit | Button | Play | Menus |
| --- | --- | --- | --- |
| 1 << 0 | UP | aim / climb | navigate up |
| 1 << 1 | DOWN | duck / climb | navigate down |
| 1 << 2 | LEFT | move / aim | navigate left |
| 1 << 3 | RIGHT | move / aim | navigate right |
| 1 << 4 | A | jump, hold to glide | confirm |
| 1 << 5 | B | attack (hold to fire) | back |
| 1 << 6 | X | dash | — |
| 1 << 7 | Y | sandbox power-ups | — |
| 1 << 8 | START | pause / resume | confirm |
| 1 << 9 | SELECT | restart confirmation | — |

## HTTP + WebSocket protocol (`wire.lodalite.com`)

All endpoints support CORS for `https://lodalite.com` and localhost/127.0.0.1
origins (`GET /health` is public).

### `POST /api/session`

Creates a waiting session. Response `200` JSON:

```json
{ "code": "K7M4QP", "expiresAt": 1790000000000, "displayToken": "..." }
```

- `code`: 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no ambiguous
  chars), uppercase. Pairing codes are single-use and expire 5 minutes after
  creation (`PAIRING_TTL_MS`).
- `displayToken`: secret required to attach the display WebSocket.
- Retry generation on the rare active-code collision (409 from the Durable
  Object).

### `GET/POST /api/leaderboard` (ephemeral cross-player leaderboard)

All leaderboard traffic is handled by one `LeaderboardRoom` Durable Object
(binding `LEADERBOARD`, instance name `"global"`). Entries are kept in memory
only (no D1/KV/DO storage persistence), so the table resets on eviction/deploy.

`GET /api/leaderboard?game=<gameId>&tier=<easy|medium|pro|ascend>&limit=<1..50>`
returns `200` JSON:

```json
{ "entries": [{ "name": "ACE", "gameId": "ldl-001", "tier": "easy", "cycle": 1, "score": 1200, "time": 42.5, "at": 1790000000000 }] }
```

- `game` and `tier` are optional filters (valid slug / tier when present).
- `limit` defaults to 20 and is capped at 50; invalid values return `400`.
- Sort order: `score` descending, then numeric `time` ascending (timed before
  untimed), then `at` ascending. `time` is non-negative seconds or `null`; `at`
  is server epoch milliseconds.

`POST /api/leaderboard` accepts JSON
`{ "name", "gameId", "tier", "cycle", "score", "time"? }` and returns
`{ "ok": true, "entry": { ... }, "entries": [ ...global top 20... ] }`.
Validation: `name` trimmed 1–16 chars of `[A-Za-z0-9 ._-]` (uppercased);
`gameId` valid slug (`^[a-z0-9-]{1,32}$`); `tier` one of `easy|medium|pro|ascend`;
`cycle` integer 1–99 with `easy=1`, `medium=2`, `pro=3`, `ascend>=4`; `score`
integer `0..999999999`; `time` optional `null` or finite `>= 0`; `at` is set by
the server. Invalid submissions return `400`.
The object keeps at most 200 entries globally and 200 per `gameId+tier` bucket
(at most 512 buckets), dropping lower-ranked entries. CORS/preflight follows
the existing `https://lodalite.com` + localhost allowlist; responses are
`Cache-Control: no-store`.

### `GET /ws/display?code=CODE&token=DISPLAY_TOKEN`

WebSocket upgrade for the laptop display. Only one display socket is kept per
session; a newer valid display connection replaces the old one. Server messages
to display:

- `{ "type": "waiting", "code": "K7M4QP", "expiresAt": 1790000000000 }`
- `{ "type": "controllerConnected", "resumed": false }` (first pairing)
- `{ "type": "controllerReconnected" }` (reconnect token used)
- `{ "type": "controllerDisconnected" }`
- Relayed controller messages: `{ "type": "input", "seq": n, "buttons": n }`,
  `{ "type": "ping", "id": n, "t0": ms }`

The controller's `ping` is relayed to the display; the display must answer with
`{ "type": "pong", "id": n, "t0": ms }`.

Display -> controller relayed messages:

- `{ "type": "pong", "id": n, "t0": ms }`
- `{ "type": "displayStatus", "fps": number }`

Invalid/expired session: upgrade returns HTTP 401/404 before upgrade, or the
socket closes with code 4004.

### `GET /ws/controller?code=CODE[&token=RECONNECT_TOKEN]`

WebSocket upgrade for the phone controller.

- Without `token`: requires an initialized, unpaired, unexpired session and a
  connected display. Marks the code used, generates an opaque reconnect token,
  attaches the controller, notifies the display `controllerConnected`.
  Server sends controller:
  `{ "type": "paired", "reconnectToken": "...", "resumed": false }`.
- With `token`: requires a matching token from the same session. Replaces any
  old controller socket, attaches the new one, notifies display
  `controllerReconnected`, sends controller:
  `{ "type": "paired", "reconnectToken": "...", "resumed": true }`.
- Errors close the socket with an application close code and reason:
  - 4001 pairing code expired
  - 4002 pairing code already used / invalid token
  - 4003 display not connected
  - 4004 unknown session
  - 4005 invalid message / unsupported endpoint
- The controller receives relayed `pong` and `displayStatus` messages and
  `{ "type": "displayDisconnected" }` when the display socket closes.
- Controller -> display relay accepts only:
  - `{ "type": "input", "seq": number, "buttons": number }` (integers,
    `buttons` masked to 10 bits)
  - `{ "type": "ping", "id": number, "t0": number }`

The Durable Object must enforce a single display + single controller, relay
messages without buffering gameplay history, keep the session alive while
connected, and validate all frames. It may persist pairing metadata in
Durable Object storage so reconnect works across eviction. The Worker route
`/api/session` should call a helper method on the Durable Object stub (for
example via an internal request) so code uniqueness is enforced.

### WebSocket close codes

4001 expired, 4002 used/bad token, 4003 no display, 4004 unknown session,
4005 bad message.

## Display behavior (laptop, `/`)

- Vendor the existing Game Pending `html/` app into the repo root (`index.html`,
  `favicon.ico`, `src/**`) and modify it; keep it zero-build ES modules.
- Keep all keyboard controls working and keep the existing in-canvas touch
  gamepad for direct phone/touch play.
- Add a **CONNECT CONTROLLER** button to the title screen (4th item, keyboard
  navigable, click/touch hit-tested).
- On activation: `POST /api/session`, open
  `ws(s)://<wire>/ws/display?code=...&token=...`, show a DOM overlay (above the
  canvas) with a locally generated QR code for `${controllerBase}?code=...`,
  the short code, the controller URL, a Cancel button, and a clear
  waiting/connected/error status. QR generation must not require external
  network requests at runtime; vendor a small implementation with its license.
- When the controller connects: show a clear "Controller connected"
  confirmation, then dismiss the overlay (automatic after a short confirmation
  plus an explicit Continue button/click) and set title selection to New Game.
- Keep the local connection state visible while paired (small unobtrusive
  status pill).
- Add a fullscreen affordance (`F` key or button) that does not interfere with
  keyboard play.
- Map remote button state to game actions:
  - Held D-pad maps to the same movement/aim/climb/duck axes as keyboard.
  - A edge = jump request (or confirm in menus); holding A enables glide like
    held jump.
  - B held while playing = attack (use existing shoot cadence/cooldown); B
    edge in menus = back.
  - X edge while playing = dash request; Y edge while playing = sandbox
    power-up chooser.
  - START = pause while playing; resume/confirm in menus; SELECT = open a
    restart confirmation overlay. Confirm restarts the run; cancel/back
    dismisses it.
  - Menus include title, pause, power-up choice, level complete, game over,
    how-to-play, customize, and the end-of-run screen, with D-pad navigation
    and A/START confirm / B back.
- Preserve short taps whose down+up both arrive between display frames: process
  every incoming input message in order, and latch newly pressed directions /
  buttons for at least one game frame. Do not collapse down+up into a net-zero
  latest state.
- Ignore stale input updates (`seq <= lastSeq` within a display socket
  connection). On controller reconnect (new socket/generation), reset the
  sequence tracker and start from neutral.
- Release/clear all remote-held inputs on socket close, touch cancellation,
  loss of focus, or 500 ms without any input/ping message from the controller.
  When input is cleared during gameplay, pause the game.
- On reconnect, require neutral controls and only resume when START is pressed
  (keep the game paused until START). Show a clear "reconnected — press Start"
  status.
- Diagnostics (hidden behind a toggle, e.g. a small button on the controller):
  round-trip time via ping/pong, input update rate, and display FPS. The
  display reports FPS to the controller via `displayStatus` about once per
  second.

## Controller behavior (phone, `/controller/`)

- Full-landscape viewport, dark/high-contrast controls, safe-area aware,
  no scrolling/selection/zoom/context menu.
- Portrait shows a "Rotate your phone" prompt covering/blocking controls; the
  landscape layout appears when rotated.
- Layout: D-pad on the left (up/down/left/right, support sliding between
  directions and simultaneous touches), four large action buttons on the right
  (A bottom, B right, X left, Y top), START and SELECT in the middle, plus a
  small diagnostics toggle.
- Visible pressed-state feedback, multitouch via Pointer Events, release on
  pointerup/pointercancel/lost capture/window blur/visibility change.
- Connection flow:
  - Read `code` from query (or show a short code entry form when missing).
    Normalize uppercase and show inline validation for a wrong/expired code.
  - If a saved reconnect token exists for the code (sessionStorage), connect
    with it automatically; otherwise connect without a token to pair.
  - On `paired`: store reconnect token, show a connected confirmation, then
    show gamepad. On reconnect (`resumed: true`) skip QR/entry, start neutral
    and show a "Press Start to resume" / reconnected notice.
  - Send full button bitmask with increasing `seq` on every change and at
    least every 100 ms while connected. `seq` starts at 1.
  - On socket close: clear all pressed state; auto-reconnect using the stored
    token with backoff (e.g. 250 ms doubling to 3 s) while the page is visible;
    after reconnect send neutral state (buttons 0) first. Never keep a button
    logically held across reconnect.
  - Diagnostics overlay shows RTT (ping/pong every ~1 s), input send/update
    rate, and display FPS from `displayStatus`.
- Controller must work on modern iOS Safari and Android Chrome; no external
  runtime dependencies.

## Multi-game extension (Game Pending + Vacuum Town)

### Site layout and shared registry

- `/` — static Lodalite home/game menu (`index.html`, `home.css`) linking to the
  `game-pending/`. `/game-pending/` — Game Pending vendored under `game-pending/`.
- `/vacuum-town/` — Vacuum Town vendored under `vacuum-town/`.
- `/controller/` — shared phone controller.
- `shared/games.js` is the PM-owned registry: `GAMES`, `DEFAULT_GAME_ID`,
  `getGame(id)`, `isKnownGame(id)`. Game ids: `game-pending` (default) and
  `vacuum-town`. Game pages resolve their own absolute paths; local dev serves
  the repo root.

### Shared display shell (`shared/display/`)

Move the generic display modules from root `display/` into `shared/display/`:
`connection.js`, `pairing.js`, `qr.js`, `hud.js`, `styles.js`,
`fullscreen.js`, and a new generic `session.js`.

- `createDisplayConnection({ gameId = "game-pending", ...callbacks } = {})`
  POSTs JSON `{ "game": gameId }` to `/api/session`; snapshot includes
  `gameId`; `controllerUrl` appends both `code` and `game` query params.
- `pairing.js` must not import Game Pending state. It exposes
  `initPairingUI(connection, { onOpenChange } = {})`,
  `openPairingOverlay()`, `closePairingOverlay()`,
  `updatePairingOverlay(snapshot)`, `isPairingOverlayOpen()`.
- `fullscreen.js` must not import Game Pending state; accept
  `initFullscreen({ shouldIgnoreShortcut } = {})` with a default that ignores
  typing in focused form fields.
- `session.js` exports:
  - `initDisplaySession({ gameId, adapter, shouldIgnoreShortcut } = {})`
  - `displaySessionTick()` — call every animation frame to enforce the 500 ms
    controller silence timeout.
  - `displaySessionAfterRender(frameTime)` — call after each rendered frame to
    clear one-frame latches and measure/report FPS (~1/s via `displayStatus`).
  - `getDisplaySessionFps()`, `getDisplayConnection()`.
  The session wires connection, pairing overlay, HUD pill/toast, fullscreen,
  FPS reporting, and `window.__LODALITE_DISPLAY_TEST__` with the same shape the
  existing tests expect (`getState/getConnection/getRemote/getGame/getFps`,
  `openPairing/closePairing`, optional restart-modal helpers delegated to the
  adapter, `toggleFullscreen`, and the `remote` helper methods).
- Adapter interface passed to `initDisplaySession`:
  - required: `getRemoteState()`, `controllerConnected()`,
    `controllerReconnected()`, `controllerDisconnected()`,
    `handleInput(seq, buttons, now)`, `noteActivity(now)`,
    `checkSilence(now)`, `afterFrame()`
  - optional: `onControllerConnected()`, `getGameSnapshot()`,
    `onPairingOpenChange(open)`, `isRestartModalOpen()`,
    `openRestartModal()`, `confirmRestartModal()`, `cancelRestartModal()`.
  HUD pill logic/toasts remain the same as the single-game implementation.
- Game Pending moves `src/**`, `display/integration.js`,
  `display/remote-input.js`, and `display/restart-modal.js` under
  `game-pending/`, importing the shared shell from
  `../../../shared/display/`. Its behavior, controls, and test hook shape must
  remain unchanged. `favicon.ico` stays at repo root and game pages reference
  `../favicon.ico`.

### Worker and controller profiles

- `POST /api/session` accepts optional JSON body `{ "game": "<id>" }`.
  Empty/no body defaults to `game-pending`. Unknown/invalid game slugs are
  rejected with 400 (worker validates slug format
  `^[a-z0-9-]{1,32}$`; clients should send ids from `shared/games.js`).
- The session Durable Object persists `game`, returns it from `/init`, includes
  it in `waiting`, and includes `"game": "<id>"` in every `paired` message
  (initial and resumed). Backward compatibility: no game means `game-pending`.
- The controller reads `?game=` if present and applies
  `getGame(gameId).controller` before pairing, then re-applies authoritative
  `message.game` from `paired`. Controller profile support:
  - hide buttons not listed in `controller.buttons` (and clear/ignore their
    presses); update button labels/hints from `controller.labels` and
    `controller.hint`;
  - Game Pending: all 10 controls, unchanged labels/behavior.
  - Vacuum Town: UP/DOWN/LEFT/RIGHT/A/B/START only (hide X, Y, SELECT); keep the
    layout usable/polished with only A+B+Start on the right/middle.
  - Include `game` in `window.__CONTROLLER_TEST__.getState()`.
- Existing worker/controller tests must be updated for the new `game` field.

### Vacuum Town (`vacuum-town/`)

- Vendor `index.html`, `style.css`, `game.js`, `economy.js` from
  `jpeckenpaugh/vt-livive-net`. Drop the external `idx.getops.net` script.
  Add `<script type="module" src="./display/integration.js"></script>` after
  the classic scripts.
- Add a minimal remote seam in `game.js`:
  `globalThis.vacuumTown.control.setRemoteInput({ up, down, left, right })`
  merged with keyboard/pointer axes in the frame loop (clear it in `start()` /
  `finish()` as appropriate). Keep keyboard/mouse/touch play intact. Add
  local gesture audio unlock if straightforward.
- `display/integration.js` implements the adapter and shared session
  (`gameId: "vacuum-town"`), and runs its own `requestAnimationFrame` loop
  calling `displaySessionTick()` / `displaySessionAfterRender(ts)` because this
  game's loop is a classic script.
- Vacuum Town states from `globalThis.vacuumTown.control.getState().state` are
  `ready`, `playing`, `paused`, `ended`; also listen to `vacuumTown:event`.
  Remote mapping:
  - D-pad directions (with one-frame tap latching) -> `setRemoteInput`.
  - A: ready/ended -> click `#start`; paused -> click `#start` (resumes);
    playing -> no-op.
  - B: playing -> click `#pause`; paused -> click `#start` (resume) or close
    the shop dialog if open; ready/ended -> no-op.
  - START: playing -> click `#pause`; paused -> click `#start`; ready/ended ->
    click `#start`.
  - While the pairing overlay or shop dialog is open, do not drive gameplay.
  - Disconnect/silence: clear remote input and pause if playing; pauses must
    require START after reconnect before gameplay resumes (A must not resume
    while `requireStart`). Reconnected neutral state must never leave movement
    stuck. Map/mouth/extra selection stays on the laptop for this version.
- Game Pending's Select/restart modal stays Game Pending-only.

## File ownership (parallel agents)

- **Core/display agent** may edit/create: root `index.html`, `home.css`,
  `shared/display/**`, `game-pending/**`; remove/move old root `src/**`
  and `display/**` as needed. Do not edit `shared/games.js`,
  `shared/protocol.js`, `worker/**`, `controller/**`, `vacuum-town/**`,
  `tests/**`, `docs/**`, `README.md`, `wrangler.jsonc`.
- **Worker/controller agent** may edit/create: `worker/**`, `controller/**`.
  Read `shared/games.js` but do not edit it.
- **Vacuum Town agent** may edit/create: `vacuum-town/**`. Read shared
  contract/APIs but do not edit other files.
- The project manager owns `shared/games.js`, `shared/protocol.js`, `docs/**`,
  `README.md`, `concept.md`, `.gitignore`, and integration tests. Do not edit
  another agent's files or run git commit/push. Add small helpers only under
  your own directories.
