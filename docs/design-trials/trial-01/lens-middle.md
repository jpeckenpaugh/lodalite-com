# Trial 01 — Lens: Middle of the Bell Curve (Baseline / Control Pitch)

**Game:** LDL-003 Orbital Defense → 12-stage campaign
**Lens stance:** The competent, consensus-shaped pitch. Proven shmup and SNES-era patterns, familiar escalation, balanced scope, low-risk progression. This is the control group.

**Deliberately not optimizing for:** novelty or quirk; experimental controls (no 6-button, no L/R, no Y); stylized 10 Hz presentation; narrative ambition (no branching, no animated cutscenes, no voice); roguelite/procedural variety; competitive or co-op modes; bespoke accessibility suites beyond clear telegraphs and readable type; art-showpiece uniqueness (palette reuse is expected and welcome). If a choice is between "interesting" and "known to work," this pitch takes "known to work."

---

## 1. Campaign overview

The Cinder Swarm was not destroyed at Core Reactor — it was a forward raid. The campaign is a straightforward pursuit from home orbit to the enemy forge, one new verb and one new boss rig per world.

| World | Theme | Palette | New idea introduced | Stage 1 (establish) | Stage 2 (complicate / mini-boss / rival) | Stage 3 (climax) |
|---|---|---|---|---|---|---|
| **W1 HELIOS ORBIT** | Home defense; existing content | Existing blue / cyan / core-red | Baseline D-pad + A | 1-1 Dock Ring (existing) | 1-2 Relay Belt (existing) | 1-3 Core Reactor — Cinder Carrier (existing) |
| **W2 SLAG BELT** | Pursuit through the ore belt; the fleet's wreckage became a hive | Amber / rust / olive over dark brown | **B = Aegis Pulse** (charged defensive nova) | 2-1 Slag Drift | 2-2 Foundry Line — mini-boss Slag Hauler | 2-3 Cinder Hive — Hive Carrier |
| **W3 PALE MOON** | Cinder relay moon; ice-shard lanes and cloaked pickets | Indigo / ice-white / mint | **X = Module Swap** (cycle owned secondary weapons) | 3-1 Frost Relay | 3-2 Signal Vault — rival duel: Vesper Lance | 3-3 Aurora Core — Rime Carrier |
| **W4 CINDER PRIME** | Enemy forge homeworld; everything combined | Black / crimson / gold | No new button — mastery test | 4-1 Ash Gate | 4-2 Anvil Road — rematch Slag Hauler Mk II and Vesper Lance | 4-3 Sovereign Forge — Cinder Sovereign (final boss) |

Each world is three stages of roughly 2:00–2:45, for a 25–30 minute first clear. Stage 1 is a formation/stage-knowledge level, stage 2 adds a mini-boss or rival, stage 3 is a boss with 3 readable phases. The 4×3 shape is a natural fit: the existing three levels already satisfy the World 1 template exactly.

World 1 stays a complete, easy on-ramp. Each later world opens with a one-card tutorial for its new button, then assumes the previous world's verbs.

---

## 2. World 1 migration

The three existing levels become stages 1-1, 1-2, 1-3 with their layouts, palettes, enemy mixes, and pickup set intact.

- **1-1 Dock Ring** — unchanged 4×4 formation; HUD label changes from `S1 DOCK RING` to `1-1 DOCK RING`. Stage clear bonus stays 150.
- **1-2 Relay Belt** — unchanged 4×3 cruisers + 4 divers; clear bonus 250. Existing supply timing becomes the template for guaranteed pickups in later worlds.
- **1-3 Core Reactor / Cinder Carrier** — unchanged boss (HP 30) and hazards. Its existing win screen ("HELIOS ENDURES…") is reused as the **World 1 epilogue card**, followed by a 2-line hook ("The wreckage was a forward raid…") and transition to World 2. The victory bonus becomes the World 1 clear bonus; `winGame()` now only fires after 4-3.
- **Carry across W1:** score and hull (3 start, 5 max) carry; timed power-ups (rapid/twin/shield/x2) clear on stage transition as today.
- **Rebalance:** none required. W1 is the baseline difficulty; later worlds are tuned against it. `START_LIVES = 3`, `MAX_LIVES = 5` unchanged. Extra hull at 30,000 / 80,000 / 150,000 score (one-time each).

---

## 3. Vertical slice: World 2 — Slag Belt

**Setting:** The interceptor escorts the mining tug *Mule* through the slag belt toward the hive. The bottom `BASE_LINE` is re-themed as the tug's deck (same collision rules, new palette and silhouette). All three stages use W2 palette: `bg #140d08`, `bgMid #1f140c`, `bgLow #2c1c10`, accents `#ffb347` (amber), `#d9622b` (rust), `#58f0c8` (toxic teal, used sparingly for enemy tells).

**New enemies in W2 (2):**
- **Borer** — 2 HP heavy diver. Dives from the formation with a 0.5 s warning flash, wobbles wider than a Diver, fires one aimed shot at 50 % descent. Uses the existing diver path with an `hp` and `shoots` flag; new 16×14 sprite.
- **Lancer** — hovering sniper at the top that telegraphs a lane for 0.8 s (same dashed-lane art as the existing reactor laser), then fires for 0.4 s aimed at the player's current x. 3 HP. Reuses `drawLaser` warning/fire language; the only new art is a small turret sprite.

**New hazard in W2:** **drift slag** — the existing asteroid with lateral velocity (`vx ±20..40`) and 2 HP; destroyed slag drops a pickup at the usual chance. New environmental rule laid on existing code.

**New pickup in W2:** **PULSE CELL** (`P`, teal) — adds one Aegis Pulse charge (max 3). Guaranteed drop at t ≈ 8 s in every W2+ stage, then shuffled into the existing supply bag.

### 2-1 Slag Drift (~2:10)

- **Opening card (2.0 s, B skips):** "SLAG BELT — SECTOR 2-1 / CLEAR THE DRIFTING FORMATION / NEW: **B** AEGIS PULSE". Card pauses play; `B` during a card only skips.
- **Layout:** 4×4 formation (drones; bottom two corners are Borers) descending as in Dock Ring, but drift slag enters every 1.8 s from above with sideways drift. Slag is cover for the formation and a low-priority target.
- **Beat 1 (0:00–0:50):** Clear the formation while dodging slag. This is the safe space to try B: the first guaranteed Pulse Cell arrives at t = 8 s.
- **Beat 2:** When 8 formation enemies remain, 4 Borers dive in sequence (0.6 s apart), each firing one aimed shot. Readable, single new behavior.
- **Beat 3:** When 4 remain, one Lancer parks at top-center and sweeps two telegraphed lanes, then leaves after 6 s if not killed.
- **Clear:** formation + divers + Lancer dead. Clear bonus 500. ~2–3 Pulse cells offered across the stage.
- **Why it teaches:** Pulse clears the Borer aimed shots and slag clusters without requiring movement precision; the card and first guaranteed drop sit in a quiet first minute.

### 2-2 Foundry Line (~2:30)

- **Opening banner:** "2-2 FOUNDRY LINE — BREAK THE HAULER".
- **Beat 1 (0:00–0:35):** 4×3 formation (cruisers front row), alternating Lancers left/right every 9 s, and slow **slag mines** (asteroid variant, 1 HP, 0.6 s fuse into 4 diagonal shards when shot or on base contact). Conventional "don't shoot it close" toy.
- **Beat 2 — mini-boss SLAG HAULER (at 0:35 or when ≤ 2 formation enemies remain):** armored tug, total 36 HP = two shield pods (8 HP each) + core (20 HP). Pods alternate 3-shot downward spreads every 1.6 s; core drops one slag mine every 2.5 s and two drones every 4 s. Core takes no damage while any pod lives. Both pods down → core exposed 10 s; if not killed, pods respawn once (one cycle only, so the fight never loops).
- **Beat 3 (below 50 % core):** core adds an aimed 5-fan every 2.0 s and a slag rain line (three marked lanes). Existing formation enemies stop spawning once the mini-boss starts.
- **Clear:** clear bonus 650. Guaranteed drop: **SIDECAR module** (permanent; small side guns auto-fire with A). This is the first carried-forward upgrade.
- **Buttons used:** D-pad, A, B. Pulse is the answer to pod spreads and mine clusters.

### 2-3 Cinder Hive (~2:45)

- **Opening banner + boss name plate (1.0 s):** "CINDER HIVE — HIVE CARRIER".
- **Rig:** 96 px wide carrier body (existing Carrier silhouette recut with a central furnace maw) + two furnace pods, one each side. HP 72 = core 40 + pods 16 each. Boss bar shows core HP with two pod pips beneath it.
- **Phase 1 (100–66 %):** slides left/right at carrier speed. Pods alternate 3-way spreads every 1.5 s; core fires an aimed shot every 1.1 s; drop slag every 3.5 s; swarm spawns capped at 4 (existing drone/cruiser).
- **Phase 2 (66–33 %):** pods retract (invulnerable). Core charges the maw: 0.9 s dashed-lane warning at the player's x, then a full-height vertical sweep (existing laser fire art, 0.45 s). After the sweep, core fires a 5-fan every 1.8 s and releases two Borers. Pods re-extend after 6 s.
- **Phase 3 (<33 %):** pods detach and park at x = 80 and x = 240 as fixed turrets (8 HP each) firing alternating spreads; core fires a 3-fan plus rapid aimed shots. Killing the core destroys turrets and remaining swarm for bonus points (existing `defeatBoss` cleanup pattern).
- **Buttons used:** D-pad, A, B. X is still locked in W2.
- **Clear:** bonus 1200; world epilogue card (3 lines, 3.5 s, B skips): the hive's core relay points at Pale Moon. Unlock World 3 + X, checkpoint saved. "CONTINUE" on the title starts at 3-1.

---

## 4. Boss / rival / encounter design

Conventional three-beat bosses: learnable pattern → pattern plus one twist → shorter, denser enrage. Every boss attack has ≥ 0.75 s of readable warning (existing lane-warning visual language), and none require B or X to survive — those shorten fights and protect score.

| Encounter | Where | HP / parts | Pattern summary | Buttons |
|---|---|---|---|---|
| Cinder Carrier | 1-3 | 30 (existing) | Existing: aimed alternating turrets (1 → 3 shot below 60 %), swarm, asteroids, laser lanes. | D-pad, A |
| **Slag Hauler** (mini-boss) | 2-2 | 36 = 2×8 pods + 20 core | Pods gate core; one respawn cycle max; below 50 % adds 5-fan + marked slag lanes. | D-pad, A, **B** |
| **Cinder Hive** | 2-3 | 72 = 2×16 pods + 40 core | P1 spreads + slag + swarm → P2 retracted pods, telegraphed furnace laser + Borers → P3 detached turrets + core fan. | D-pad, A, **B** |
| **Vesper Lance** (rival) | 3-2 | 24 (3 HP pips) | Fast interceptor, always solo (no adds). Cycle of three tells: aimed 3-burst (2 passes), cross fan, then a telegraphed dive pass with a marked lane. Vulnerable 1.5 s after each cycle. | D-pad, A, **B**, **X** |
| Slag Hauler Mk II | 4-2 | 48 = 2×10 pods + 28 core | Same skeleton as 2-2, faster cycles, slag mines during pod phase; no respawn cycle. | All |
| Vesper Lance Final | 4-2 | 36 (4 pips) | Same cycle, shortened recovery (1.0 s) and adds a rear shot on the dive exit; fought after the Hauler, both refill Pulse cells on defeat. | All |
| **Rime Carrier** | 3-3 | 60 = rotating shield quadrant + core | Rotating four-quadrant shield blocks bullets on the lit quadrant; attack during cooldown windows; P2 adds marked ice lanes and Rime drones; P3 shed shield, aimed fans + lane sweeps. | D-pad, A, **B**, **X** |
| **Cinder Sovereign** | 4-3 | 96 | P1 forge armor shell (break two armor plates), P2 wing-pod duel (two pods, spreads + marked vents), P3 exposed core with laser sweeps into bullet rings (existing pattern dialed up). Longest telegraphs of the campaign. | All |

**Rival design rationale:** a single named rival, Vesper Lance, is introduced in World 3 and rematched in World 4. Two appearances, one sprite and one pattern table, and it gives the campaign a conventional SNES "rival duel" beat without new systems.

**Mini-boss design rationale:** Slag Hauler is the standard "destroy the pods to expose the core" fight every shmup player already knows; its rematch reuses the rig and only speeds up timers.

---

## 5. Reward & progression

Carried between stages within a run:
- **Score** (continuous, with stage clear bonuses 150 / 250 / 400 / 500 / 650 / 1200 … and boss bonuses).
- **Hull** (lives, 3 start, max 5; +1 at score thresholds; Repair pickup still restores 1).
- **Pulse charges** (max 3, carry over; one free refill per stage clear, guaranteed cell at t ≈ 8 s, pulse cells in supply rotation).
- **Modules** (permanent, acquired in order): SIDECAR (2-2), TRACKER homing side missiles (3-2 rival reward), PIERCER charged bolt (4-2). X cycles owned modules in order.
- **Not carried:** timed pickups (rapid/twin/shield/x2) and formation progress — same reset rule as today.

**Between sessions (checkpoint):** the shell stores one campaign checkpoint per game: the highest unlocked world. Title offers `A / START — CONTINUE (WORLD 3)` or `X — NEW RUN` (or when no checkpoint exists, A starts World 1). Continue starts at stage 1 of the unlocked world with score 0, hull 3, Pulse 0, and modules earned so far (one per cleared world's reward). World 1 remains one world; checkpoints only advance after a world epilogue. This is the standard "stage select at world boundaries" model — cheap to implement, no mid-stage serialization, no saving of simulation state.

**Scoring hook for B:** "Pulse Discipline" — clearing a stage without spending a Pulse charge awards +500. Makes B a real spend-or-save decision without a new system.

---

## 6. Story delivery

All story stays in-canvas, between stages, when play is frozen. No story interrupts live firing. Every card is skippable with a tap/hold of **B** (cards ignore A so fire never fires through them) and also auto-advances.

| Beat | Where | Length | Examples |
|---|---|---|---|
| Title blurb | Title screen | 2 lines, always visible | "The Cinder Swarm has struck Helios Outpost. Follow the raid home." |
| World intro card | On entering a world's first stage | 3 lines, 3.0 s | "SLAG BELT — the raiders' wake hides a hive carrier." |
| Stage intro banner | Every stage start | 1.3 s (existing) | "SLAG DRIFT — CLEAR THE DRIFTING FORMATION" |
| Tutorial card | First stage of each new verb | 2 lines, 2.0 s | "B — AEGIS PULSE: clears shots nearby. Charges from P cells." |
| Boss name plate | Boss spawn | 1.0 s, non-blocking | "HIVE CARRIER — CINDER HIVE" |
| Stage clear banner | Every clear | 1.7 s (existing) | "SLAG DRIFT CLEAR — STAGE BONUS +500" |
| World epilogue | After each world's stage 3 | 3 lines, 3.5 s | Helios endures → the wreckage was a forward raid → next world hook |
| Final ending | After 4-3 | 2 screens, ~6 lines total, A/START advances | Helios and the belt are safe; roll credits-style score + time; result overlay |

Total reading under ~60 seconds across the campaign. Original names only (Helios, Cinder Swarm, Borer, Lancer, Vesper Lance, Cinder Hive, Cinder Sovereign, Slag Hauler, Rime Carrier). Detail could live in a `STORY` table in the data module.

---

## 7. Buttons and controls

D-pad + A stays the universal baseline and remains sufficient to complete every stage; B and X are earned depth, introduced one at a time, never dumped together.

| Button | Unlock | Worlds where active | Function | Profile impact |
|---|---|---|---|---|
| D-pad | Start | 1–4 | 8-way strafe/nudge of the interceptor (existing, 156 / 108 px/s) | Already in baseline |
| A | Start | 1–4 | Fire (hold). Twin/rapid timers still modify rate/spread | Baseline |
| **B** | 2-1 tutorial card | 2–4 | **Aegis Pulse** (tap): spends one charge (max 3). 60 px radius nova: erases enemy shots in radius, deals 2 damage to enemies/pods and 1 to boss cores, 0.4 s cooldown, brief screen flash. No charge → soft "empty" blip, no effect | B already in `protocol.js`, controller, and touch pad; profile adds B |
| **X** | 3-1 tutorial card | 3–4 | **Module Swap** (tap): cycle owned secondary modules (Sidecar / Tracker / Piercer). Before X unlocks, the first module (Sidecar) auto-fires | X bit exists in protocol and controller (used in library); **not on mobile touch pad today** — requires mobile-pad addition (see §10) |
| Y | Never in campaign | — | Reserved; unbound. Pressing Y does nothing | Not added to profile |
| START / Home | Always | — | Shell owns pause/resume and Home; cartridge never listens | Unchanged |
| L / R (6-button) | Not proposed | — | No justification; would add protocol, controller, and touch-pad cost for little gain | None |

Profiles (`shared/arcade-games.js` for ldl-003): W1-style hint first, then `A Fire, B Pulse, X Swap, START Pause`. In-game prompt strip and title control box update by world: `D-PAD MOVE  A FIRE`, then add `B PULSE`, then add `X SWAP`. Touch pad already shows D-pad + A/B/START; extend to show X only when the profile lists it.

---

## 8. Visual direction and cadence

**Resolution and art.** Move the cartridge to **640 × 360 logical**, 2× integer to **1280 × 720**. 16:9 gives the campaign room for wider boss patterns and 3-line cards without letters. Chunky 16-bit sprites drawn at logical size 2–3× the current 320×240 art, richer 6–8 color sprite palettes, two scrolling star/nebula layers plus the existing procedural ring/belt/reactor backgrounds re-authored per world. Existing `drone`, `cruiser`, `diver`, `pickup`, and `Carrier` silhouettes are kept and recolored through per-world `styles` + cfg palette (same pattern as today's `LEVELS[].styles`). HUD: top 32 logical px, score / stage chip / hull / Pulse pips / active module / timers; min text 12 logical px (24 px at 720p), high-contrast HUD strip so score and hull stay couch-readable.

**Cadence.** Fixed **60 Hz simulation** unchanged; shell accumulator and catch-up stay exactly as today. **Render at 30 Hz** for this cartridge (profile display hint `renderHz: 30`): shell runs rendering on alternate frames and passes interpolation alpha to `render(ctx, alpha)`; the cartridge stores previous/current positions for player, enemies, shots, pickups, and background scroll and draws `lerp(prev, curr, alpha)`. Collision, timers, RNG, and phase logic stay entirely in the 60 Hz sim — rendering never affects state. HUD text and boss bars snap to sim state (no interpolation) for crispness.

**10 Hz stylized cadence:** rejected for gameplay — an action shooter at 10 Hz harms dodging and hit readability. Optionally used only for non-interactive world-epilogue cards (stepped illustration frames, 10 Hz), where it costs nothing.

**Readability rules:** telegraph warnings ≥ 0.75 s (0.9 s for full-height sweeps); enemy shots at least 4×8 logical px with contrasting core; player hitbox 4×4 logical px, ship 20×22; invulnerability blink at 18 Hz; no full-screen flashes above 0.1 s; Pulse nova ring fades over 0.25 s and never whites out the playfield; cards use 3 lines max at 14 logical px with a solid panel behind text. If the 640×360/30 Hz shell work slips, fallback is current 320×240 at 3× (960×720, 4:3 pillarboxed) at 60 Hz with the same art direction — no design change needed.

---

## 9. New content budget

| Category | Reused as-is / recolored | New | Notes |
|---|---|---|---|
| Enemies | Drone, Cruiser, Diver, Swarm, Asteroid, Fire/aimed shots | **Borer** (heavy diver), **Lancer** (telegraphed sniper), **Slag Mine** (asteroid + shard burst), **Rime Drone** (drone with cloak flicker) | 4 new behaviors, mostly flags/variants on existing code paths |
| Bosses / rigs | Cinder Carrier | **Slag Hauler** (mini + Mk II), **Cinder Hive**, **Rime Carrier** (Carrier silhouette + rotating shield), **Cinder Sovereign** | 4 new rigs drawn from the Carrier construction style; Hive/Rime reuse body proportions |
| Rival | — | **Vesper Lance** craft (3 patterns) | One sprite, one pattern table, two encounters |
| Pickups | Rapid, Twin, Shield, Repair, x2, pickup frame | **Pulse Cell**, **Sidecar**, **Tracker**, **Piercer** (same pickup frame, new icons/colors) | 4 entries in `POWER_DEFS` + module table |
| Hazards | Existing laser lanes, asteroids, swarm | Drift slag (asteroid vx), slag mines/shards, ice lanes, forge vent plumes | Ice lanes and vent plumes reuse the marked-lane warning |
| Backgrounds | Existing ring/belt/reactor draw functions | 3 new world background functions (Slag Belt, Pale Moon, Cinder Prime) + re-themed W2 tug deck | Procedural like current code; palette variants per stage |
| Palettes | W1 existing | 3 world palette sets | Per-world `LEVELS` palette object as today |
| Story | Title/win art reused | ~60 lines of text, 4 world epilogues, 2 ending screens | Data table only |
| Stages | 3 existing configs | 9 new stage configs/scripts | Data-driven; most are timing/wave tables over existing systems |

Estimated new logic: Pulse + charges, module system + auto-fire, multi-part boss part table, card/skip state, campaign checkpoint plumbing, interpolation — roughly 600–900 lines in `ldl-003.js` plus ~600–800 lines of stage/story data in `ldl-003-campaign.js`.

---

## 10. Engine / shell / contract changes (minimal set)

1. **`shared/arcade-games.js`:** ldl-003 profile adds `B`, `X` and labels `{ A: "Fire", B: "Pulse", X: "Swap", START: "Pause" }`, updated hint. No new `protocol.js` bits (`X` already exists). Controller renders B/X from the profile as it already does for library.
2. **Cartridge split:** `arcade/games/ldl-003.js` (loop, systems, render) + `arcade/games/ldl-003-campaign.js` (12 stage configs, wave scripts, module table, story strings). Pure modules, no DOM/timers; all randomness through the existing seeded `createRng` and `rng` calls, so a seed reproduces the full 12-stage run for scripted inputs. Retry from a checkpoint uses a fresh seed.
3. **Campaign checkpoint (shell + storage):** extend `arcade/storage.js` with `campaign` under `lodalite.arcade.v1.campaign` (map gameId → `{ world, score }` or minimal `{ world }`). Shell passes it via `createGame({ seed, campaign })` / `reset(seed, { campaign })`; cartridge returns `getState().campaign = { world }` on world unlock; shell saves. All read/write guarded like existing storage. If no campaign is passed, cartridge behaves exactly as a fresh run. `getState()` keeps `level` 1–12 and `levels` 12, so the existing shell chip `LEVEL n/12` works unchanged. `label` carries `2-3 CINDER HIVE — HIVE CARRIER`.
4. **Display metadata + render alpha:** add optional display fields to a game profile (e.g., `logicalWidth: 640, logicalHeight: 360, renderHz: 30`); shell sizes the backing canvas to the profile's logical size (2× → 1280×720 at 720p) and caps `render()` calls to 30 Hz, passing `alpha = accumulator / FIXED_DT` as an optional second argument. Cartridges that ignore it (`render(ctx)`) keep working unchanged. Shell HUD and overlays are HTML outside the canvas and unchanged.
5. **Touch pad X:** `arcade/mobile-pad.js` currently hardcodes D-pad + A/B/START. Add `X` conditionally when the profile lists it (button layout already supports a growing action row). Update `MOBILE_PAD_SUPPORTED` in tests.
6. **Retry semantics:** result overlay Retry calls `reset(seed, { skipTitle: true, campaign })` → resumes at unlocked world start if checkpoint exists, else 1-1. `startRun({ fresh: true })` or title "NEW RUN" starts 1-1. Contract note added to `docs/arcade-contract.md` for `render(ctx, alpha)`, campaign options/state, and profile display fields.
7. **Tests:** cartridge unit tests (determinism across seeds, level increments 1→12, Pulse charge spent/refilled, module cycle, boss phase transitions reachable via scripted inputs, checkpoint written only on world clear); e2e updates for ldl-003 profile prompt strip keys (`D-PAD, A, B, X, START`), mobile pad showing X, canvas 640×360 vs 320×240 profile branch, campaign persistence across Home/reload, pause/reconnect still freezing cards and play. Existing generic profile tests that loop all 20 games should pass from the metadata change; snapshot assertions for ldl-003 need updating.

Pause, reconnect gating, Home, best-score persistence, and the result overlay remain shell-owned and unchanged. Cards live inside `state: "playing"` so START pause and reconnect gating apply to them automatically.

---

## 11. Risk & cuts

**Breaks first (in order):**
1. **Cartridge size and balance time** — 9 new stages + 4 boss rigs + rival is the biggest element; balance passes needed for 2-2/2-3 pacing and Pulse charges.
2. **Contract churn** — 640×360 / 30 Hz / `render(ctx, alpha)` and campaign storage touch the shell, metadata, and several e2e snapshots (profile button lists, canvas size, mobile pad).
3. **Mobile-pad X** — tiny change, but it is a cross-cutting file and test list.
4. **Card skippability vs B** — B becomes Pulse in W2+, so skip input must only be read during card phases; easy to get wrong if card state overlaps play.
5. **Boss readability at 640×360** — more bullets on screen at 30 Hz interpolation; needs playtesting of shot sizes and telegraph times.

**Cut order if schedule slips:**
1. Drop Y/extra buttons and any second rival appearance (already minimal — Vesper appears twice, could become W3 only).
2. Drop the Slag Mine shard behavior and re-use the asteroid (one less hazard).
3. Drop 10 Hz epilogue illustration idea (optional polish).
4. Keep all 12 stages but make 4-1 a remixed gauntlet with the W3 background palette and no unique vent hazard (less new content, same campaign shape).
5. Ship at current 320×240 logical (3× to 960×720) at 60 Hz render and add 30 Hz/640×360 in a second pass.
6. Drop campaign persistence if storage contract slips: keep in-memory checkpoint for the session only (continue lost on reload), title remains functional.
7. Drop X / module swap last if touch-pad or e2e churn blocks: Sidecar/Tracker/Piercer auto-fire together, keeping only B as the campaign's new button.

**Non-negotiable:** D-pad + A completable; seeded determinism; pure cartridge; no story card during live fire; World 1 content preserved.

---

## 12. Signature idea

**The Aegis Pulse economy: one earned verb per world on a three-tier control ladder (Fire → Pulse → Swap), with a small persistent loadout.**

The middle-lens contribution is not a mechanic nobody has seen — it is the disciplined packaging:

- D-pad + A completes the whole 12-stage campaign; B (World 2) and X (World 3) are progressively taught and visibly rewarded, never required.
- The Aegis Pulse is charged by pickups, capped at 3, carries between stages, and is scored ("Pulse Discipline" bonus), so the baseline B button becomes a small resource decision in every fight and every boss phase.
- Modules (Sidecar → Tracker → Piercer) are permanent, simple, and carried at world boundaries with a single checkpoint per session, giving SNES-era continuity with no mid-stage save state.
- The result is the safest plausible expansion of Orbital Defense that still feels meaningfully bigger than the original cartridge: a baseline/control answer that the right lens can harden and the left lens can argue against.
