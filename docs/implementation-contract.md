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

## File ownership (parallel agents)

- **Worker agent** may edit/create: `worker/**`, `wrangler.jsonc`.
- **Controller agent** may edit/create: `controller/**`.
- **Display agent** may edit/create: `index.html`, `favicon.ico`, `src/**`,
  `display/**`, and vendor the Game Pending files.
- The project manager owns `shared/**`, `docs/**`, `README.md`, `concept.md`,
  `.gitignore`, and later integration tests. Do not edit another agent's files
  or run git commit/push. Add small helpers only under your own directories.
