# Retro Arcade P2P Multiplayer & Spectator Plan

**Status:** Approved direction — first implementation in progress
**Scope:** First multiplayer experiment on Lodalite.com Retro Arcade

## Goals

1. **Pulse Court 2-player competitive mode** as the first two-player game.
2. **Spectator mode for all 20 Retro Arcade cartridges** using a game-agnostic
   shell-level replay stream — no per-cartridge spectator code.
3. **Peer-to-peer game traffic** (WebRTC DataChannels) with the Worker used only
   for signaling/control and rare fallback.
4. **Cap at 14 total participants per room** (display/host + controllers +
   spectators). Typical rooms: 1 player + 1–2 spectators; no large lobbies.
5. **Minimize Cloudflare calls:** no polling, no per-frame Worker traffic, no
   Worker relay of game packets during normal operation.

## Topology: binary distribution tree

- Display/host is the source of truth and tree root.
- Target steady state: **binary tree** — each node has up to 2 children.
- Root may temporarily hold up to **4 children** during fill / recovery.
- First two guests become root children; later joiners fill shallowest available
  slots (BFS, then latency/health tiebreakers).
- Every node keeps the compact session event log locally so any node can
  bootstrap a new/relocated child with full history + live stream.
- Tree nodes forward opaque event batches; they do not re-encode or re-simulate
  for children.
- Planned rebalances are **make-before-break**, leaf-only, max one move per
  few seconds (avoid oscillation).
- On parent failure: children detect timeout, reattach via room control;
  root/available nodes may temporarily take overflow children.
- Preferred parent score combines depth, current child count, measured
  parent-edge RTT, and health/buffered/dropped state. No full pairwise mesh pings.
- Display/host leaving closes the room (no host migration in v1).

### 1P vs 2P

- **1P game:** display/host runs game → 1–2 root spectator children → tree.
- **Local 2P Pulse Court:** display runs game; P1/P2 controllers send inputs
  directly to display over P2P DataChannels; display merges inputs and feeds
  the spectator tree. Controllers are input-only and do not need to relay.
- Future remote 2P: P1/display remains authoritative root + relay; P2 connects
  directly for inputs/stream and may also relay spectators.

## Transport

- **Data plane:** WebRTC DataChannels, binary/compact messages preferred.
- **Control/signaling plane:** existing Cloudflare Worker + Durable Object
  (`SessionRoom`) handles room creation/join, role/seat assignment, invites,
  SDP/ICE relay, room roster/re-attach, and per-edge fallback coordination.
- **Per-edge fallback:** if a P2P edge cannot connect (NAT/firewall), that edge
  may fall back to Worker relay; the tree shape stays the same. Worker must not
  carry normal traffic.
- STUN required; TURN/relay fallback path needed for difficult NATs.
- IP privacy: P2P exposes peer IPs to room peers; acceptable for invited/small
  rooms; public rooms later should prefer TURN/relay or opt-in.

## Payload: input/event replay, not images or full state JSON

Decision: spectators replay the pure deterministic cartridge locally from
seed + input/command events.

Why:
- All 20 cartridges are pure, seeded, fixed-60Hz, deterministic, input-driven.
- Input events are ~bytes/sec (binary batch: tick + held/pressed/released).
- Image streaming is 40–120 KB/s+ per spectator at 4 fps and scales with upload.
- Full render-state JSON would require per-game serialization, be much larger,
  and duplicate each cartridge’s internal state model.

### Session log

Host records a compact ordered session transcript for the current game view:

- launch descriptor: `gameId`, module/version hash, `seed`, `progress`,
  `checkpoint` (if any), player count;
- title/menu input frames;
- shell command events such as `startRun`, `reset/retry`, `pause/resume`,
  tier/cycle switch;
- fixed-step input frames `{tick, held, pressed, released}`;
- periodic sync checkpoints `{tick, stateHash, score}` from host.

Spectator:
- loads the same cartridge static module;
- validates version/hash;
- instantiates with launch options;
- feeds inputs/commands deterministically, fast-forwards with rendering off
  for late joins;
- renders live at normal cadence and periodically verifies hash;
- requests full-log resync from parent on mismatch.

If a game/version cannot replay or a spectator wants exact pixels, a later
low-rate image-stream fallback can be added; not the first path.

## Room UX / roles

- Display gets invite links/QR for:
  - Player 2 (`/controller/?code=...&seat=2`) — only when current game supports
    2P (initially Pulse Court `ldl-001`),
  - Spectators (`/watch/?code=...`).
- Spectator page `/watch/`: game canvas, title/score/status, connection state;
  no controls.
- Controller page unchanged for P1/P2; Worker/display assigns seat and routes
  P2 input to shell as `input.p2`.
- Cap: 14 total participants including display/host. Server-enforced.
- Roles enforced: spectators cannot send input/stream packets; only display is
  authoritative host.

## Pulse Court 2P

- Display detects active 2P seat; passes optional `input.p2` InputFrame to
  `ldl-001.js`.
- P1 controls right paddle (existing player side); P2 controls left paddle
  (replaces CPU).
- Existing 1P-vs-CPU behavior unchanged when `input.p2` is absent.
- HUD/title indicate 2P mode; B/X/Y/Pulse/Gate/Charge verbs work for each player
  as designed by the game agent where sensible.
- Controllers connect directly to display over P2P input DataChannels; P2 input
  never hits the Worker after signaling.

## Worker / call-budget rules

- Worker handles only control/signaling/room membership and rare edge fallback.
- No periodic polling by display/controller/spectator; use WebSocket push and
  P2P control messages.
- Existing controller input heartbeat should stop going through Worker once P2P
  input channel is live; retain low-rate room liveness/control only.
- Tree data is forwarded browser-to-browser; root sends one copy to its two
  children, each relays to its children.
- Cap spectators/participants; stop streaming when no spectators.

## Proposed module layout

- `worker/src/session-room.js`, `worker/src/index.js`: multi-role room,
  14-participant cap, seat roles, room-config, signaling relay, fallback.
- `shared/p2p.js` (or `shared/rtc.js`): WebRTC DataChannel helpers, offers/ICE,
  transport abstraction + relay fallback.
- `arcade/multiplayer/` (new modules):
  - topology/tree manager (join, parent scoring, leaf rebalance, failover),
  - replay host (session log + batching + sync hash + late-join bootstrapping),
  - room host UI (invite links/QR, participant list, viewer count, 2P toggle).
- `arcade/console.js`: record shell/game session log, expose `input.p2`, wire
  room host, P2P input transport, fallback.
- `watch/` static spectator page: signaling, tree join, replay simulation,
  canvas rendering, status/reconnect.
- `controller/`: accept seat 2 invite; establish DataChannel to display for
  inputs when P2P available.
- `arcade/games/ldl-001.js`: Pulse Court 2P (`input.p2`) support.
- Tests: Worker room/signaling smoke tests; Node tests for log/topology helpers;
  Playwright tests for 2P Pulse Court, spectator replay, tree relay, churn,
  participant cap, and no Worker game traffic.

## Phases

1. **Foundation:** Worker room/role/signaling + 14 cap; P2P transport/tree
   helpers; replay log format/tests.
2. **Pulse Court 2P:** seat-2 input over P2P; `input.p2` gameplay; HUD.
3. **Spectator replay all games:** `/watch/`, root/child relay, join/rejoin,
   fast-forward, sync verification, invite links/QR.
4. **Churn/rebalance:** parent loss reattach, leaf rebalance with latency/health
   scoring, temporary root overflow, per-edge relay fallback.
5. **Verification & production rollout:** Worker deploy + static site, test
   two-player and spectator flows, confirm Worker stays control-only.

## Phase: Arcade Lobby & matchmaking (replacing manual invite links)

The P2P transport remains unchanged; add a social/discovery control plane:

- **Player identity:** per-browser `playerId` + generated nickname in localStorage,
  shared by display, controller, watch, and lobby pages.
- **Arcade Lobby Durable Object (`LobbyRoom`):** one global instance with `/ws/lobby`
  WebSocket push. Holds presence (players online/playing/watching), public table
  summaries, and short-lived invites. No game/replay/WebRTC traffic.
- **Host display registers its active room/table** (room code, game, mode,
  maxControllers, seats, spectator count, public flag) in the lobby; updates only
  on lifecycle/roster changes; removes on Home/close.
- **Players join from the lobby:** Pulse Court open seat button → controller seat 2
  directly; live tables have Watch buttons → `/watch/` directly. No URL copying.
- **Invites:** lobby participants can invite online players to a table seat/watch;
  target gets push notification and accept/decline routes directly; 30s expiry.
- **Quick join / table list:** public tables, online player roster, social panel.
- Keep existing `/watch/?code=` and `/controller/?code=&seat=2` links as fallback.
