# Lens Right — Orbital Defense: Helios Mandate

**Trial:** Retro Arcade Design Trial 01
**Lens:** Technical / enterprise-grade / academic (government, education, nonprofit discipline)
**Target:** LDL-003 Orbital Defense → 4 worlds × 3 stages (12 stages)
**Status:** Design proposal only. No game code changed in Trial 01.

This pitch treats the expansion as an institutional digital product: one explicit
content schema, one new capability per world, measurable outcomes, accessibility
as acceptance criteria, deterministic saves, a risk register, and a phased rollout.
Novelty is spent only where it buys depth (World 2's escort system). Everything
else is proven, reused, or explicitly declined.

---

## 1. Campaign overview

**Title:** `ORBITAL DEFENSE — HELIOS MANDATE`
**Premise:** Helios Outpost survived the first swarm (World 1). The Cinder Swarm
is not a random hazard — it is a requisition operation run by a Cinder commander
(the **Cinder Marshal**) stripping the belt to feed a forge. The campaign is one
incident-response lifecycle, one world per phase:

| World | Phase | Theme / Palette | Stages | New verb (unlock) | Climax |
| --- | --- | --- | --- | --- | --- |
| 1 | **HOLD** — Helios Perimeter | Outpost defense. Existing navy / teal / ember palettes, unchanged | 1-1 Dock Ring · 1-2 Relay Belt · 1-3 Core Reactor | none (D-pad + A baseline) | Cinder Carrier (existing) |
| 2 | **EVACUATE** — Kestrel Corridor | Mining-belt evacuation through a debris lane. Relay Belt teal + evac amber/white; emissive tender beacons | 2-1 Kestrel Drift · 2-2 Tender Run · 2-3 Lockjaw | **B — Ward** (tap: timed deflect field) | Cinder Breaker; first encounter with rival **the Assayer** (2-2) |
| 3 | **RECLAIM** — Halcyon Yard | Rebuild the fleet at the orbital shipyard. Dock Ring steel/cyan + gantry yellow | 3-1 Drydock · 3-2 Foundry Line · 3-3 Harvest Works | **X — Focus** (hold: anchor and fire a piercing lance) | Cinder Harvester; Assayer returns as full mini-boss (3-2) |
| 4 | **DETER** — Cinder Forge | Strike the forge-cluster itself. Core Reactor ember/red + slag white | 4-1 Slag Veil · 4-2 Marshal's Gate · 4-3 Forge Heart | **Y — Surge** (tap when meter full: 6 s overdrive) | The Marshal (4-2); the Forge Heart (4-3, final) |

**Shape rationale (constructive alignment):** each world's stated objective
(hold → evacuate → reclaim → deter) maps to one new verb, one new objective
type, one rating criterion, and one boss that *tests* that verb — while never
*requiring* it. Old hazards return interleaved in new combinations (asteroids as
cover in W2, laser-lane telegraphs reused as slag vents in W4).

**Target campaign length:** 18–25 min for a skilled player, 35–50 min typical.
Median stage clear 75–115 s; boss stages 100–150 s.

---

## 2. World 1 migration

World 1 is the existing game, preserved as the **HOLD** phase. Migration is
additive and backward compatible:

- **Content frozen.** All existing tuning values (`LEVELS` constants, power
  durations, boss HP 30, formation timings) are carried over verbatim. No
  rebalancing in W1. The three levels become stage IDs `1-1`, `1-2`, `1-3`.
- **Data, not rewrite.** The three hardcoded `LEVELS` entries are re-expressed
  as `STAGE_DEFS` rows using the new schema (§10): mode `formation`/`boss`,
  objective `base-line`, palette keys, formation config, hazard flags. The
  `drawDockRingBg` / `drawRelayBeltBg` / `drawReactorBg` functions stay; they are
  selected by stage theme key instead of `level === 1|2|3`.
- **HUD labels.** In-canvas `S1 DOCK RING` becomes `W1-1 DOCK RING`; the shell
  level chip reads `LEVEL 1/12`…`LEVEL 3/12` automatically from `getState()`.
- **Buttons.** W1 binds only D-pad + A. The HUD hint in W1 never mentions B/X/Y
  (redundancy effect: unprompted controls add cognitive load). The static
  controller profile lists all four face buttons from launch because profiles
  cannot change mid-run (§7); in-game prompt rows reveal them one world at a time.
- **Ending moved.** The `HELIOS ENDURES` screen no longer ends the game; its text
  becomes the World 1 After-Action Report and transitions to 2-1. The original
  ending (sunrise, outpost silhouette) is reserved for 4-3.
- **Legacy record.** Existing `lodalite.arcade.v1.best` scores stay intact and are
  labelled "Classic best" in the rail; campaign scores get a separate record
  (§10). A `CLASSIC` entry (World 1 only, 3 stages, same tuning) is a *Phase 3
  option* behind the title menu, not Phase 1 scope — it costs almost nothing
  because the data already exists, but it is not required to ship.
- **Test migration.** Tests that assert "won after 3 stages" (shell gameplay
  tests, determinism tests) are updated to assert "level 3/12 → 4/12, state still
  playing"; title checks (`level === 1`, `levels >= 3`) pass unchanged with
  `levels: 12`.

---

## 3. Vertical slice — World 2: EVACUATE (Kestrel Corridor)

World 2 is the pilot slice. It proves every new system (moving objectives, a
protected ally, a latcher enemy, a rival, a boss, a new verb, checkpointing,
30 Hz rendering) while reusing existing palettes, pickups, drones, cruisers,
asteroids, laser telegraphs and swarm logic.

**Shared W2 rules**
- Objectives are 2–3 **tenders** (EVAC-1…, 40×14 px, white/amber hull with a
  beacon and hull pips). Each has hull 4 (0–4). Each hull point = 10 evacuees.
- Fail if all tenders are lost (`CONVOY LOST`) or interceptor hull reaches 0
  (`INTERCEPTOR LOST`). Tenders take damage **only from telegraphed sources**:
  Siphon drain, harvest beams, clamp hits, and clearly marked crossfire. No
  off-screen attrition, no unexpected collisions.
- Tenders never block player shots. The interceptor can fly over them.
- Repair pickup rule (no new pickup type): if any tender is below max hull, a
  repair pickup heals the most damaged tender by 1; otherwise it heals the
  interceptor. Tender healing is announced with a beacon ping and float text.
- World tally: **evacuees saved** = remaining tender hull × 10, summed across
  2-1 + 2-2 + 2-3 (max 280: 80 + 120 + 80). Shown in the After-Action Report.
- Stage clear bonus = base + 40 per remaining tender hull point.

**New enemy — Siphon (latcher).** 10×12 px, hp 2, descends at 70 px/s with a
slight sine sway, targets the nearest tender, latches on contact and drains
1 hull per 1.6 s (visible drip line + HUD warning + audio pulse). Two shots
remove it. If its target tender is destroyed first, it re-targets. Introduced
alone, then in pairs, then under fire. This single behavior creates dynamic
target priority and forces repositioning across the bottom lane.

**New verb — Ward (B).** Tap: 0.22 s deflect field, radius 24 px around the
interceptor, cancels hostile projectiles that enter it (+10 score, +1 Surge
meter), 1.4 s cooldown shown as a ring on the ship and a bar in the rail.
Forgiveness: a press in the last 0.10 s of cooldown is buffered. It does **not**
stop beams, bodies, asteroids, clamps, or hazards — those stay movement puzzles.
Telegraph: white-cyan hex ring, one-frame flash, distinct blip. Tutorial card:
safe scripted volley at t≈6 s in 2-1 (no other threats active at that moment).

### 2-1 KESTREL DRIFT — *establishing stage*
*"Evacuees are pinned in the Kestrel shoal. Clear a path through drifting ore."*

- **Mode:** `escort-sweep`. 80–95 s, three waves.
- **Arena:** no formation grid. Two tenders (EVAC-1, EVAC-2) start at bottom
  lanes x≈70 and x≈250 and slowly drift ±18 px. Standard playfield above.
- **Wave 1 (0–25 s):** drone/cruiser pairs descend in loose columns (reuse
  existing dive patterns); asteroids as destructible cover (hp 2). At t≈6 s,
  scripted Ward tutorial: one slow aimed shot from a single drone (+ prompt
  "B — WARD" for 4 s). Ward is never required to clear the wave.
- **Wave 2 (25–55 s):** first two Siphons (one per tender) with a drone screen.
  No Siphons while an un-dodged volley is resolving. Player learns: shoot the
  latcher first, then the screen.
- **Wave 3 (55–85 s):** cruisers + double Siphons + one asteroid cluster lane.
  Tenders drift toward centre (more coverage in one place, harder to defend both).
- **Clear:** survive/clear waves; bonus scaled by tender hull. Banner shows
  `EVACUEES SAVED n/80`. Ship trim stripe for World 2 awarded here (cosmetic only).
- **New content:** Tender sprite, Siphon sprite, Ward ring + rail meter, one
  HUD tender-strip (two mini hull bars above the base line). Background uses
  the Relay Belt palette with a new foreground layer: drifting hull plates and
  beacon buoys (cheap, 12–16 rects).

### 2-2 TENDER RUN — *complicating stage; first named threat*
*"Three tenders, one gate, and a Cinder accountant come to collect."*

- **Mode:** `escort-rival`. 90–110 s. Three tenders (EVAC-3…5), max 120 evacuees.
- **Geometry gimmick:** two static ore pillars (x 0–36 and x 284–320, y 100–196)
  narrow the lower dodging corridor to a 248 px gate. Reuses rect collision and
  existing asteroid palette. One new hazard class: static geometry.
- **Waves 1–2 (0–50 s):** Siphons + cruisers; forced movement through the gate;
  one "crossfire sweep" where a lane of slow shots sweeps across the gate
  (dodge forward/back, or Ward the first volley — optional).
- **Assayer encounter (≈50–85 s):** the rival drops in with a 1.5 s entry
  warning ("CINDER ASSAYER — INTERCEPT"). See §4 for patterns. The Assayer does
  not need to be killed; two staggers or 30 s forces its withdrawal ("ASSAYER
  WITHDRAWS"). Withdrawal drops a guaranteed pickup and 300 score.
- **Clear:** tenders exit through the gate once the Assayer leaves (no escort
  phase: they fade through the gate under a 2 s "CLEARED" banner). Bonus per
  tender hull. First story interlude follows (§6).
- **New content:** Assayer sprite (56×28, Cinder Carrier palette + scoop arm),
  scoop weak point, harvest-beam telegraph reusing the laser lane renderer.

### 2-3 LOCKJAW — *climax; set-piece boss*
*"The Breaker means to clamp the gate shut. Keep the lane open."*

- **Mode:** `boss-escort`. 100–140 s. Two tenders docked at bottom-left and
  bottom-right (EVAC-6, EVAC-7), max 80 evacuees. Breaker enters at 1.8 s.
- **Phases** (HP 42; thresholds 100% / 66% / 33%): see §4.
- **Readability contract for this fight:** at most two concurrent hazards; every
  clamp, fan and vent shows posture change + lane marker + countdown bar; the
  two tenders carry distinct icons (A/B markers) so callouts are unambiguous.
- **Clear:** Breaker collapses (existing defeat explosion + add-clear logic
  reused), tenders exit, After-Action Report (evacuees saved, hull lost, time,
  rating), then World 2 interlude → World 3 unlock banner.
- **New content:** Breaker boss sprite (reuses Carrier hull rects, adds two clamp
  arms), clamp entity, fan volley pattern, vent weak points.

---

## 4. Boss / rival / encounter design

All encounters are phase tables (threshold → pattern set → telegraph), not
bespoke code per boss. HP values are starting points for the pilot gate.

| Encounter | Role | HP / exit | Phases & patterns | Verbs used | A/B fallback |
| --- | --- | --- | --- | --- | --- |
| 1-3 **Cinder Carrier** | Existing boss | 30 | Unchanged: aimed turret shots, swarm adds, asteroids, 5-lane lasers; accelerates with HP | Move, A | n/a (designed for A) |
| 2-2 **The Assayer** | Rival, first encounter | 16, retreats after 2 staggers or 30 s | **Scan:** 2.0 s beam telegraph locks the lowest-hull tender; harvest beam drains 1 hull/s for 2 s unless the scoop arm (weak point, 6 hits) is struck → STAGGER 2.5 s, drops pickup. **Sweep:** 3-round aimed bursts, deflectable. Never spawns adds in this appearance | B (optional), A, positioning | Dodge bursts; rush the scoop during Scan; tenders survive a full hit at −2 hull |
| 2-3 **Cinder Breaker** | World 2 boss | 42 | **P1 Clamp (100–66%):** clamp arm descends a marked lane toward a tender over 2.2 s; clamp hp 4; breaking it opens a cooling vent for 2.5 s (damage ×2). Side turret bursts deflectable. **P2 Fan (66–33%):** adds 5-lane sweeping fan + 2 swarm adds (reused); clamps slower. **P3 Overheat (33–0%):** parks centre, two exposed vents, slow 6-spoke spiral with two always-safe lanes; clamps stop | B vs fan; A on clamps/vents; D-pad lane reading | Fans are fully dodgeable with two safe lanes; clamps break with normal fire; without Ward P3 spiral is dodge-only |
| 3-2 **The Assayer Mk II** | Mini-boss | 28, retreats at 0 | **Tether:** two tethers drain yard modules; shoot anchors (hp 3). **Plate:** front plating (4 normal hits; 1 Focus lance pierces); scoop stagger. Shielded arcs rotate | X (pierce plating), B (arc volleys), A | Plating breaks to normal fire at 4 hits; tethers/anchors unchanged |
| 3-3 **Cinder Harvester** | World 3 boss | 46 | **Feed:** plating forward, core behind (Focus pierces plate; normal fire does half). **Shred:** crosses playfield on a lane sweep behind gantry cover (static geometry reused). **Overload:** exposed core, fans + adds | X, B, A | Plate can be broken by sustained normal fire (slower); Shred dodge lanes exist |
| 4-2 **The Cinder Marshal** | Rival duel / penultimate | 36 | **Arc:** two shield arcs (broken by 3 Focus hits or side generators, hp 4 each) enclose a fan emitter that Ward can reflect. **Command:** adds + aimed lances; at 25% HP Surge window (core exposed 4 s). Arena is a clean duel field, no tenders | X, Y, B, A | Arcs break via generators; lances dodgeable; kill achievable without Surge |
| 4-3 **The Forge Heart** | Final boss, 3 phases | 64 | **P1 Foundry:** three vent weak points under rotating shield arms (Ward reflects arm volleys; Focus pierces vents' guard). **P2 Overburn:** slag lanes ignite on a 3 s cycle (reused laser telegraph), Breaker-style clamps from below, adds from above. **P3 Last Pour:** core exposed and stationary; spiral + aimed shots with shrinking safe lanes; ends on HP 0 | All four, in the order taught | Each phase has a slower A-only line: arms via generators, slag lanes dodge, clamps break, P3 spiral has safe lanes |

**Design rules applied to every encounter**
- Telegraphs: ≥ 0.9 s for lane/beam attacks (existing `laserWarn` 0.95 s is the
  standard), ≥ 0.35 s for aimed bursts; posture change + countdown bar + audio.
- Two-hit fairness: a player who has just been hit gets 1.45 s invulnerability
  (existing) and no new unavoidable attack is scheduled during it.
- Phase transitions always pause offensive output for 0.8 s with a visible tell.
- No hard timers that can fail an A-only player (Assayer's 30 s is a scripted
  exit, not a fail).

---

## 5. Reward & progression

Progression is **capability and recognition, not numeric inflation**. Stats stay
flat so the World 4 boss remains a real test rather than a gear check.

**Carried within a run**
- `score`, `lives`/hull (max 5, existing), campaign position, unlocked verbs.
- **Surge meter** (0–100) at stage boundaries only; resets to 50 on death and
  restart of a stage.
- World tallies: evacuees saved (W2), yard integrity (W3), hull lost, time.
- Pickup effects are stage-local (existing behaviour).

**Carried between sessions (shell-persisted)**
- Campaign checkpoint at the **start of the current stage** (world, stage,
  score, lives, Surge meter, tallies, options, content version). Reloading the
  page or pressing Home offers `CONTINUE`; dying and retrying restarts the
  current stage, not the campaign.
- Campaign record after completion: per-stage best rating, best score, evacuees
  saved, codex cards unlocked, ship trims unlocked.
- Classic record: legacy best score preserved separately.

**Stage rating (transparent, three criteria shown on the clear banner)**
1. Hull lost (0 / 1 / ≥2), 2. Objective integrity (all tenders or modules kept
at full hull), 3. Time within par (optional). Ratings: **Commended** (all three),
**Effective** (two), **Marginal** (one or none). Ratings unlock nothing
mechanical — only codex cards and cosmetic trim variants per world. After the
campaign, cleared stages become selectable for mastery play (Phase 2).

**Why it matters:** clear goals and visible competence drive replay (self-
determination: competence, autonomy); the checkpoint respects adult session
lengths; flat stats keep the A/B baseline honest across all 12 stages.

---

## 6. Story delivery

- **Where beats live:** title premise (2 lines, existing style) → stage intro
  banner (existing 1.3 s; name + tagline + one dispatch subtitle ≤ 8 words) →
  in-play radio lines (≤ 8 words, ≤ 1 per 20 s, top ribbon under HUD, never
  blocks control) → **inter-world interlude** (3 illustrated panels) →
  After-Action Report → ending.
- **Interludes:** 3 panels × ~3.5 s = 10.5 s, 10 Hz animated-illustration
  cadence with 2-frame crossfade (§8). The Assayer and the Cinder Marshal appear
  here; no dialogue trees, no mid-boss cutscenes. **Skip:** tap A; auto-skip on
  any replay once viewed. Total campaign story ≈ 55 s watched.
- **Ending:** 2-panel epilogue (the forge dark, crews return home) + Service
  Record. ≤ 12 s, skippable.
- **Archive:** title menu `Y — ARCHIVE` shows unlocked cards (dispatches, enemy
  briefs, world reports), text-only, no gameplay interruption. This is where the
  "SNES manual" depth lives for players who want it.
- **Text standards:** all strings in `ldl-003.strings.js` (no text baked into
  artwork), sentence case for story, uppercase for HUD, abbreviation-free
  (localization-ready). Subtitles are the default; audio remains blips only.
- **Length budget:** longest forced pause in play = 1.3 s banner. No story beat
  may delay input by more than one frame after being skipped.

---

## 7. Buttons and controls

Baseline: **D-pad + A** must clear every stage. New face buttons unlock one per
world, each taught in a safe scripted beat and tested (never required, always
with a slower A/B fallback).

| World | D-pad | A | B | X | Y | In-canvas prompts |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Move | Fire | — | — | — | `D-PAD MOVE · A FIRE` |
| 2 | Move | Fire | **Ward** (tap) | — | — | adds `B WARD` in 2-1 tutorial; rail shows Ward cooldown |
| 3 | Move | Fire | Ward | **Focus** (hold) | — | adds `HOLD X FOCUS` in 3-1 |
| 4 | Move | Fire | Ward | Focus | **Surge** (tap when full) | adds `Y SURGE` in 4-1; meter bar in HUD |

**Verb definitions (tunable starting values)**
- **Ward (B):** tap, 0.22 s field, radius 24 px, cancels hostile projectiles,
  1.4 s cooldown, 0.10 s input buffer.
- **Focus (X):** hold; move speed ×0.5; fire becomes one piercing lance per
  0.48 s (damage 2, pierces 2 targets, 5 px wide, visible build-up flash);
  same single-target DPS as base fire, rewarded by line-ups and armour.
- **Surge (Y):** tap at meter 100; 6 s overdrive: fire rate ×1.6, shots pierce,
  movement ×1.2, 0.5 s activation invulnerability. Meter: +1 per Ward deflect,
  +6 per pickup, +2 per Focus kill, +10 per Siphon removed from a tender.

**Decisions**
- **Six buttons (L/R) rejected.** No continuous aim, throttle, or camera axis
  needs an analog-like shoulder input; adding L/R would require protocol, touch
  layout, controller chrome and tests for no gameplay gain. Recorded as a
  decision in the contract doc.
- **Static controller profile, progressive in-game teaching.** `shared/arcade-games.js`
  sends one profile per game at launch; changing labels per world would need a
  new Wire message for little benefit. Profile for `ldl-003` becomes
  D-pad + A + B + X + Y with labels `Fire / Ward / Focus / Surge` and hint
  "D-pad moves. A fires. B, X and Y unlock across the campaign." Controller and
  keyboard rendering already handle any profile button list; keyboard `KeyX` /
  `KeyY` already map to X/Y in the shell.
- **Touch gap (found during review).** The shell's on-screen pad and its tests
  currently support only D-pad, A, B, START; **touch users cannot press X/Y**.
  Therefore (a) every stage is clearable with D-pad + A + B, and (b) Phase 2
  adds X/Y tiles to the mobile pad for profiles that list them (same ≥44 px
  targets, X/Y in the right cluster). X/Y are boosts, not gates, so the slice
  ships before the pad change.
- **Options (accessibility, inside the cartridge):** title `X — OPTIONS` panel
  toggles auto-fire (A becomes hold-to-autofire latch), telegraph +20% (warning
  timers ×1.2 only), reduced flashes/shake, story text speed, radio-text off.
  Persisted inside the checkpoint/options record. Options never disable scoring
  eligibility for ratings except telegraph extension (rating marked "assisted").
- **Pause, reconnect, Home** stay shell-owned and unchanged: reconnect still
  clears input, pauses, and requires START; resume resets interpolation state
  (§8) so nothing skips.

---

## 8. Visual direction and cadence

**Logical resolution unchanged: 320 × 240, 4:3, nearest-neighbour.** The 720p
target is a shell presentation, not a cartridge rewrite:

- At ≥ 1280×720 viewports the shell frames the playfield at **exact 3×
  (960×720)** and uses the remaining 160 px per side as DOM **side rails**:
  left = title, stage (`W2-2 · LEVEL 5/12`), score, best, hull, tender/module pips,
  Ward/Surge meters; right = world progress (12 ticks), unlock legend for the
  current world only, options reminder. Rails are crisp DOM text at 60 Hz; the
  canvas stays integer-scaled and smooth-free. Below 720p the existing 4:3
  letterbox CSS applies and the in-canvas HUD (`drawHud`) carries everything.
- **Art direction:** "institutional diorama sci-fi". Per-world 12-colour palette
  derived from existing theme keys; silhouette-first shapes; cyan/white = Helios
  and allies, warm red/amber = Cinder, pickups keep letter icons (no colour-only
  meaning). Tenders, modules and weak points carry distinct beacons/stripes.
  Playfield trick: keep background luminance and saturation below the entity
  band so projectiles always read; enemy shots stay diamond-shaped, player shots
  bar-shaped.

**Cadence**
- **Simulation: 60 Hz fixed, unchanged.** Input edges latched per tick; no wall
  clock; pause stops ticks. Combat, hitboxes and RNG never depend on render.
- **Rendering: 30 Hz default** for gameplay (`render(ctx, alpha)` called on
  every second sim tick and on idle frames; title, banners, HUD consistent).
  Shell passes `alpha = accumulator / FIXED_DT`; the cartridge keeps previous
  tick positions for player, bullets, enemies, pickups and renders
  `lerp(prev, cur, alpha)`. Bosses and tenders interpolate; hit flashes,
  telegraph blink rates, banner wipes and floaters are quantized to 30 Hz
  (SNES-era feel without judder). Hit detection uses sim coordinates only.
  Pause/resume, stage start and retry set `prev = cur` to avoid streaks.
  On 30 Hz displays or throttled tabs the shell still renders once per tick.
- **Readability evidence:** player hitbox half-width is 6 px; fastest enemy
  shots are ~150 px/s. At 30 Hz that is 5 px per tick (interpolated smoothly);
  at 10 Hz it would be 15 px per tick — larger than the hitbox — so **10 Hz is
  never used for gameplay.** 
- **10 Hz stylized mode** is used only for the non-interactive inter-world
  interludes and Archive: illustrated panels animate at 10 Hz (2 frames per
  panel, deliberate stop-motion look) with a 120 ms crossfade and 30 Hz eased
  slide, input remains 60 Hz so skip is instant. Toggle "smooth interludes"
  renders the same panels at 30 Hz for motion-sensitive players.
- **Accessibility & readability acceptance:** WCAG 2.2 AA for rail/HUD text
  (≥ 4.5:1) and 3:1 for essential graphical indicators; at 3× scale the 8 px
  minimum in-canvas font is 24 device px; flashes ≤ 3 Hz (fix the existing
  30 Hz alternation patterns in boss/player blink when they exceed 3 Hz);
  screen-shake off option; every telegraph dual-coded (shape + countdown +
  sound); pause always available via START with input cleared; aim-assist not
  needed because there is no aimed firing.

---

## 9. New content budget

**Vertical slice (World 2) — ship-first scope**

| Item | New | Reused |
| --- | --- | --- |
| Regular enemies | **Siphon** (latcher, 2-frame sprite + 1 behavior) | Drones, cruisers, divers (unused in W2), swarm adds |
| Ally / objective | **Tender** sprite + moving objective | Repair pickup retargeted; base-line fail logic generalized |
| Rival | **Assayer** sprite (derived from Carrier hull) + Scan/Sweep table | Laser-lane telegraph, pickup drops, boss HP bar |
| Boss | **Cinder Breaker** (Carrier-derived body + clamp arms + vents) | Swarm spawner, defeat explosion, boss bar |
| Hazards | 1 (static gate pillars in 2-2); clamp, harvest beam, fan volley (patterns) | Asteroids, laser-lane renderer |
| Backgrounds | 1 new foreground layer (hull plates, buoys) over Relay Belt palette | Star field, base line renderer, Relay Belt palette |
| Verb | Ward ring, cooldown ring, rail meter | Input bits X/Y already exist in protocol |
| Story art | 3 interlude panels + 1 dispatch card | Title, banner, AAR layout |
| Code | ~600–800 net new lines in `ldl-003.js` + data/strings modules | ~60% of playfield logic unchanged |

**Worlds 3–4 — per world**

- 2 new regular/enemy variants (3-A: **Plated Cruiser** — cruiser + plate
  overlay, core exposed after plating; 4-A: **Slag Vent** hazard using laser
  lanes), 1 new pickup-free mechanic (Focus stance, Surge meter).
- 1 rival encounter reusing the Assayer (3-2) and updating it to the Marshal
  (4-2): one new sprite for the Marshal, one new attack table.
- 1 boss each: **Cinder Harvester** (Breaker body family + rotating arms) and
  **Forge Heart** (composite of Carrier + Breaker + Marshal parts, three vents).
- Backgrounds: recoloured existing bases + one new structural layer per world
  (gantries in W3, forge stacks/slag in W4). Story: 3 panels + 1 epilogue per
  world.
- **No new pickup types, no new engine primitives, no new protocol bits.**

**Totals:** 2 new regular enemy behaviors (Siphon, Plated Cruiser) + 2 rally
types (Assayer, Marshal) + 4 boss/rival craft; 2 new hazard classes; 3 new
non-boss sprites, 4 rival/boss craft; 4 verb UI widgets; ~12 story panels; two
reused palettes per new world with one added accent each.

---

## 10. Engine / shell / contract changes (minimal set)

Each item is justified by the World 2 slice or by direct user harm found in
review. Nothing else is added.

**C1. Content standard — stage schema (cartridge-local, not engine)**
`ldl-003.data.js` exports `WORLD_DEFS`, `STAGE_DEFS`, `VERBS`, `validateCampaign()`.
Row shape:
```js
{
  id: "2-2", world: 2, stage: 2, name: "TENDER RUN",
  mode: "escort-rival",            // formation|boss|escort-sweep|escort-rival|boss-escort
  objective: { type: "tenders", count: 3, hull: 4 },   // base-line|tenders|modules|self
  theme: "kestrel",                // selects palette + background draw
  duration: 110,                   // intended seconds (design/test hint)
  pressureBand: [6, 14],           // target peak hostile projectiles/sec
  waves: [ /* {t, spawn, killBy} */ ],
  encounter: "assayer-1",          // optional rival/boss table id
  unlock: null,                    // "ward" etc. for world stage 1
  tutorial: "ward-basic",          // scripted safe beat id
  bonus: { base: 250, perHull: 40 },
  skipStoryOnReplay: true,
}
```
`validateCampaign()` runs in tests (not on every frame): ids unique, levels
1..12 contiguous, every encounter id exists, every unlock appears before its
first `requires` reference, palette keys resolve, durations < 180 s.

**C2. Determinism & save/resume**
- Per-stage seed: `stageRng = createRng(mix32(seed ^ (world * 0x9e3779b9) ^ stage))`.
  Within a stage the simulation is a pure function of
  `(stageSeed, stageId, inputLog, options)`. No mid-stage RNG snapshots needed.
- Cartridge adds optional `getCheckpoint()` → `{ v: 1, contentVersion: 2,
  stageId, nextLevel, seed, score, lives, surge, tallies, options, clearedOnce }`
  and `restoreCheckpoint(cp)`; returns `null` when nothing to save (title).
  Written at every stage start and on win (win returns a completed marker and
  clears the resumable state); shell polls it when `getState().level` changes,
  plus on Home/page-hide.
- Shell storage: `lodalite.arcade.v1.campaign` → `{ [gameId]: envelope }`;
  validates `v`, `gameId`, `contentVersion`; any mismatch/corrupt JSON is
  discarded silently and title falls back to New Run. Checkpoint is plain data
  (no functions), size < 2 KB.
- Title: `A/START` starts; if a checkpoint exists, title shows a `CONTINUE`
  (default) and `NEW CAMPAIGN` choice selected with Up/Down in the cartridge
  (title update already receives InputFrames), `startRun()` honours it.
  Shell result overlay: for cartridges exposing `getCheckpoint`, Retry calls
  `reset(seed, { skipTitle: true, fromCheckpoint: true })` so death restarts the
  current stage with its seed; explicit New Campaign from title starts fresh.
- **Deferred:** mid-stage suspend, multi-slot saves, cross-device sync.

**C3. State & HUD**
`getState()` additions: `world` (1–4), `stage` (1–3), `worldName`, `verbReady`
("ward"|"focus"|"surge"|null), `checkpointAvailable`. Keep `level` = 1..12,
`levels` = 12, `label` = `W2-2 TENDER RUN`, `phase`, `effects`, `message`.
Shell level chip needs no code change. Title keeps `level: 1, levels: 12`.

**C4. Presentation surface**
- `shared/arcade-games.js`: `ldl-003` profile adds X/Y, labels, hint, plus
  optional `presentation: { renderHz: 30, aspect: "4:3" }`. No protocol change.
- Shell frame loop: if `renderHz === 30`, call `render(ctx, alpha)` on every
  second sim tick (and once on idle), computing `alpha` from the accumulator;
  existing cartridges without the flag are untouched. 720p rails are shell DOM
  fed by `getState()`; in-canvas HUD remains the source of truth at small sizes.
- No engine API change required: `lerp`/`clamp` can live in the cartridge; a
  shared helper is promoted only when a second cartridge needs it.

**C5. Title input for menus & options**
Document and test that a cartridge may read D-pad + X/Y on the title screen for
its own menu (Continue/New, Archive, Options) while A/START remain the only
confirm-to-start inputs and the shell's B/Home rules and reconnect `requireStart`
gate are unchanged. Options persisted with the checkpoint record.

**C6. Touch parity (Phase 2)**
Mobile pad gains X/Y tiles for profiles that list them (same multi-touch
pipeline, ≥44 px, cleared on blur/pause/switch). Until then X/Y are optional by
design.

**C7. Tests (must exist before balance tuning)**
- Schema validation + stage count/ordering.
- Determinism: same seed + same scripted input log → identical state hash at
  ticks 60/600/3600 for every stage; `reset` and checkpoint restore reproduce
  the same hash.
- Scripted autoplayers: (a) D-pad + A only, (b) D-pad + A + B, verifying all 12
  stages are clearable and no A-only DPS/armour gate exists; (c) a Ward
  deflect test and a Focus pierce test.
- Checkpoint round-trip, corrupt/mismatched version rejection, win clears
  resume, Home-on-stage-2 → reload → Continue at 2-2.
- 30 Hz render: render call count ≤ half sim ticks + 1; `alpha ∈ [0,1)`;
  no state mutation from render (snapshot before/after).
- Accessibility lints: palette contrast for essential tokens; flash frequency
  < 3 Hz; string table completeness; interlude cadence restricted to 10 Hz.
- Existing shell contract: pause/second-arcade/reconnect/retry tests updated
  for 12 levels and profile X/Y labels; all earlier ETag/roster checks unchanged.

**C8. Docs & legacy**
Update `docs/arcade-contract.md` (profiles, optional `render(ctx, alpha)`,
checkpoint API, title menu exception, 720p rails). Keep `lodalite.arcade.v1.best`
displaying Classic best; add `bestClassic` + `bestCampaign` in the checkpoint
envelope; library tile shows max of both.

---

## 11. Risk & cuts

| # | Risk | L | I | Mitigation / trigger |
| --- | --- | --- | --- | --- |
| R1 | 4-button unlock vs static profile + touch pad lacking X/Y | H | H | X/Y optional boosts; all stages A+B clearable (autoplayer test); mobile X/Y in Phase 2; if pad slips, ship slice anyway and de-emphasize X/Y in prompts |
| R2 | 9 new stages inflate scope; campaign cut mid-way | M | H | Data-driven `STAGE_DEFS`; per-world budget (§9); ship W2 as complete slice with a clean ending transition if W3/W4 slip; hard cap on new sprites/pickups |
| R3 | Escort frustration (tenders feel unfair) | M | H | Tenders damaged only by telegraphed sources; playtest gate: 2-1 clear ≥ 80% within 3 attempts by first-time players, tender-loss failures < 30% of fails; if missed, raise tender hull to 5 and slow Siphon drain to 2.0 s |
| R4 | Checkpoint corruption / schema drift after future edits | L | M | Versioned envelope, validation, discard-and-restart fallback, contentVersion bump; checkpoint regenerated at every stage start |
| R5 | 30 Hz interpolation hides a hit or makes deaths feel unfair | M | M | Sim-coordinate hitboxes only; hit flash and shield ring synchronized to the sim tick; playtest "unfair death" reports; fallback `renderHz: 60` flag per game without touching gameplay |
| R6 | 10 Hz leaks into gameplay | L | H | Lint + test that interlude-only renderer is the sole 10 Hz consumer; no gameplay entity reads its cadence |
| R7 | Photosensitivity / readability regressions from faster W4 patterns | M | M | Flash cap < 3 Hz, shake/flash toggles, contrast lints, pattern density capped by `pressureBand` and verified by soak bot |
| R8 | Save file/UX conflict with shell Retry semantics | M | M | `fromCheckpoint` opt-in only for cartridges with `getCheckpoint`; existing games unchanged; explicit tests |
| R9 | Story interrupts arcade flow | L | M | Hard budgets (1.3 s banner, 10.5 s interludes), skip with A, auto-skip on replay, radio lines never block input, post-session recall test |

**Cut order if the schedule slips (first to last):** Archive/codex → stage
select → cosmetic trims → Surge (Y) in World 4 → Assayer Mk II dialogue/panels →
Cinder Marshal second phase variant → *then* evaluate shipping three worlds
(1–3) with a narrated transition and the Forge Heart moved to a later update.
**Never cut:** A/B-only clearability, checkpoint at stage start, accessibility
options, 30 Hz interpolation correctness, deterministic tests.

**Explicitly out of scope:** six-button controls, online leaderboards,
procedural stages, voice/audio tracks beyond existing blips, mid-stage saves,
multiplayer, new pickup types.

---

## 12. Signature idea

**The Progressive Capability Contract.** One face button, one verb, one world:
each world opens by teaching a single new capability in a safe scripted beat,
complicates it across three stages, tests it with a boss that *rewards* it, and
still guarantees a slower D-pad + baseline path to the ending — with the same
alignment applied to story, ratings and evaluation (objective ↔ verb ↔ boss
phase ↔ measurable outcome). Operationally: four worlds are four rows of one
validated stage schema, saves are tiny stage-boundary checkpoints that replay
identically from derived stage seeds, every stage is proven clearable by a
scripted baseline bot in CI, and each phase ships behind its own gate. It is the
right-lens bet that a 12-stage campaign should be governed like a small public
service — legible, testable, accessible, and reproducible — rather than grown
as nine extra levels.
