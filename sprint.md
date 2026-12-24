# Lodalite.com — Retro Arcade sprint

**Objective** Add 20 small, playable arcade games to [Lodalite.com](https://lodalite.com/). A player pairs a phone once, browses the library, plays several games, and returns Home without touching the display.

**Design rule** Give each game one clear idea. One arena, one scoring rule, and a reason to try again can be the finished game. Use playtesting to decide what deserves more work.

## Delivery plan

1. **Prove the console flow.** Build LDL-001 through LDL-004 first. Together they exercise quick reversals, precise movement, simultaneous inputs, and steering with momentum. Test switching between them on one paired phone.
2. **Finish Wave 1.** Add LDL-005 through LDL-010. Extract shared code when a second game needs it. Hold a short playtest after each batch and fix anything that prevents a complete run.
3. **Build Wave 2.** Add LDL-011 through LDL-020 in small batches using the same controls and lifecycle. Keep each demo independently launchable and reviewable.
4. **Tune the collection.** Prioritize input feel, readability, fair collisions, and fast restarts. Expand a game only when playtest observations justify it.

Use the historical references below as internal shorthand for familiar mechanics. Give every release original artwork, characters, layouts, title treatments, and rules. Use the Lodalite titles and cartridge IDs in the library.

## Wave 1 — Arcade essentials

| ID | Working title | Reference | First playable demo |
| --- | --- | --- | --- |
| LDL-001 | Pulse Court | Pong | Deflect an energy ball past a CPU paddle. A moving gate redirects shots. First to five wins. |
| LDL-002 | Crystal Cascade | Breakout | Slide a paddle to shatter a suspended crystal cluster. Clear it before losing three balls. |
| LDL-003 | Orbital Defense | Space Invaders | Strafe and fire to protect a mining outpost. Destroy a descending formation before it reaches the base. |
| LDL-004 | Drift Sector | Asteroids | Rotate, thrust, and fire to break debris into salvage. Collect it before the hull fails. |
| LDL-005 | Circuit Crawler | Snake | Route a growing current through lit terminals. Score per connection until the current crosses itself or hits a wall. |
| LDL-006 | Marsh Crossing | Frogger | Guide a creature across drifting leaves and changing currents. Reach the far bank before daylight fades. |
| LDL-007 | Gravity Foundry | Tetris | Rotate and drop metal fragments. Matching alloy clusters fuse and clear at four connected cells. Stop when the feed chute jams. |
| LDL-008 | Lantern Labyrinth | Pac-Man | Light a network of beacons while avoiding shadows. Each beacon changes a passage. Light them all to win. |
| LDL-009 | Star Swarm | Galaga | Dodge diving mechanical insects and fire through openings. Score bonuses for interrupting a dive. Survive three waves. |
| LDL-010 | Skyshield | Missile Command | Steer a reticle and trigger timed interception fields. Keep at least one floating island intact through a barrage. |

## Wave 2 — Arcade expansion

| ID | Working title | Reference | First playable demo |
| --- | --- | --- | --- |
| LDL-011 | Garden Siege | Centipede | Defend seedlings from segmented pests. Hit joints to split a pest and clear the greenhouse before the crop is lost. |
| LDL-012 | Deep Excavation | Dig Dug | Dig tunnels to recover ore. Redirect underground floods into drains and reach the exit with the haul. |
| LDL-013 | Prism Hopper | Q*bert | Hop across a floating mosaic. Landing changes nearby colors. Restore the target pattern within a move budget. |
| LDL-014 | Clocktower Climb | Donkey Kong | Time jumps across moving gears and dodge falling parts. Reach the bell before the clock strikes. |
| LDL-015 | Sky Lancers | Joust | Flap and glide through updrafts. Strike rival gliders from above and survive a short aerial duel. |
| LDL-016 | Frontier Patrol | Defender | Fly across a scrolling frontier, rescue stranded explorers, and return them to a landing pad before fuel runs out. |
| LDL-017 | Fuse Factory | Bomberman | Place timed charges and use chain reactions to open a route through machinery. Reach the exit without getting caught in a blast. |
| LDL-018 | Midnight Courier | Elevator Action | Ride lifts between floors and avoid patrols. Deliver three packages before the building closes. |
| LDL-019 | Dust Circuit | Excitebike | Race one dirt course. Balance acceleration, engine heat, and landing angle to beat a target time. |
| LDL-020 | Iron Outpost | Battle City | Maneuver an armored vehicle around destructible cover. Protect a generator through one enemy assault. |

## Console and controller

- Own the Wire connection in the console shell. Preserve pairing through launch, restart, Home, and game changes. Keep QR and manual pairing available.
- Use the D-pad to browse, A to launch or confirm, B to go back, Start to pause or resume, and a universal Home control to return to the library. Show the selected tile clearly from across a room.
- Map gameplay to the D-pad and at most two primary actions. Update phone labels and display prompts together. Preserve keyboard controls.
- Handle held directions, simultaneous presses, sliding, and brief taps. Clear input when switching games. Pause on disconnect and require an explicit resume after reconnection.
- Keep fullscreen, wake lock where supported, and compact connection feedback. Put RTT, jitter, input rate, and display FPS in diagnostics. Record controller layout or reach problems for the next pass.

## Shared implementation

Use vanilla JavaScript and the existing display and Wire infrastructure. Start with a small game module exposing initialization with a seed, fixed-step updates with controller state, rendering, reset, and score retrieval. Stop the previous game's timers, animation loop, and listeners on exit.

Aim for a 320 × 240 virtual display, crisp nearest-neighbor scaling, a limited palette, and 60 Hz simulation. Preserve aspect ratio. Keep score, lives or time, and the player readable at couch distance.

Share only recurring needs such as sprite drawing, tile collision, input buffering, scoring, and local records. Save the seed and input sequence for reproducible failures when useful. Let the first four games inform the cartridge interface.

## Library and presentation

Group the games under **Retro Arcade** alongside the existing titles. Use consistent cartridge covers with original pixel artwork and the LDL numbers. Keep All Games, Favorites, and Recently Played accessible by controller. Tag games for Action, Puzzle, and Racing where applicable.

Each demo needs a title, brief controls, a playable round, an unmistakable result, immediate retry, and Home. Save a local best score or best time. After the first playtest, consider three-character initials, title-screen demonstrations, animated library previews, and optional CRT effects. Keep the game readable with effects disabled.

## Playtest and release

Run each demo on a real phone and a separate display. Give a new player the controller without coaching. Watch the first attempt and the first restart.

- Can they identify the objective and act within ten seconds?
- Can they play while looking at the display? Check reversals in Pulse Court, turn buffering in Circuit Crawler, rotation repeat in Gravity Foundry, and cursor precision in Skyshield.
- Can they explain why they lost and what they would try differently?
- Can they pause, retry, return Home, and launch another title without pairing again?
- Does disconnecting during a held input leave the game safely paused?

For each ID, report a playable link or build, devices tested, observed issue, smallest proposed change, and retest result. Mark untested items. Classify each game as **ready**, **tune**, or **rework**. A simple game that feels good is ready.

## Follow-up experiment

Once the single-controller flow is reliable, use Pulse Court to test two phones on one display. Give each paddle an independent controller slot. Then consider cooperative Orbital Defense or competitive Circuit Crawler based on playtest interest.
