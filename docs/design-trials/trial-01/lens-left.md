# Lens Left — Orbital Defense: "The Clockglass Campaign"

*Design Trial 01 · creative / wonky / convention-questioning lens*

**Pitch in one breath:** Orbital Defense stops being "hold the bottom of the screen
for three waves and shoot a boss with an HP bar." It becomes a four-world orbital
campaign where **each world changes the rules of time, space, or the page** — and
where the *cadence itself* is a mechanic: World 2 runs a stop-motion 10 Hz enemy
world against a fluid 60 Hz player. Four face buttons, no L/R. No new engine
required to prove the best idea.

## Conventions this lens rejects (and why)

| Rejected convention | Replacement | Why |
| --- | --- | --- |
| 4×3 is a straight line W1→W2→W3→W4 | W1 → **{W2, W3 in either order}** → W4, selected from an in-cartridge **Dispatch Map** | A campaign about signals should let you chase signals in your own order; the ending reassembles itself from your chronology. Cheap (one map screen + save flags). |
| "New button = new ability" always stacks into a bloated kit | One signature verb per world, unlocked in sequence: A → A+B → A+B+X → A+B+X+Y; earlier verbs persist as weakened "keepsake" forms | Every button has a clear owner world; the player is never asked to juggle four full-strength verbs. |
| Boss = damageable sprite with an HP bar at the end of a corridor | W2 boss is an **hourglass you can't hurt** — you shoot it to *overfill* it, and each overflow flips it into a new phase | Inverts the verb without adding a verb. Reuses bullets, collision, and phase logic. |
| 10 Hz is a visual filter applied to everything | **Hybrid cadence:** enemy world ticks at 10 Hz, ship/HUD stay fluid at 30 Hz-rendered/60 Hz-sim; full stop-motion is an optional mode | Keeps input response and dodging feel intact while giving a genuinely new world a genuinely new look and rhythm. |
| Story = text blocks between worlds | Story = **"HELIOS DISPATCH"** teletype ticker inside banners + one readable ending page; order-dependent lines; never blocks play >1.2 s | Fits arcade flow, zero cutscene engine, skippable by A/START. |
| Death = replay 12 stages | Death = retry the **current stage**; Dispatch Map remembers every cleared stage and medal | Respects couch play; makes the branching campaign testable and resumable. |

---

## 1. Campaign overview

**Title:** still *Orbital Defense* (outpost defense is the through-line).

| World | Theme | Signature verb / rule | Cadence | Stages (1 / 2 / 3) |
| --- | --- | --- | --- | --- |
| **W1 Helios Outpost** | The existing siege: Cinder Swarm vs. a mining outpost. Navy/rust/cyan. | Baseline: D-pad + A Fire. | 30 Hz smooth, 60 Hz sim | **Dock Ring** / **Relay Belt** / **Core Reactor** (Cinder Carrier) |
| **W2 Clockglass Shoal** | A dead terraforming clock-archive in a glass reef; everything replays the same beat. Sea-glass, bone white, verdigris, pale gold. | **10 Hz enemy world.** **B = Wind**: hold to freeze the world and bank your own bullets mid-air; release to loose the burst. | **10 Hz world + fluid player**, 30 Hz presented | **Second Hand** / **The Metronome** / **The Hourglass Regent** |
| **W3 Tether Loom** | The scaffold and space-elevator weave around Helios. Construction lanterns, cable lattice. Copper, hemp, signal orange, black. | **X = Anchor**: drop a tether buoy at your position; tap X again to snap back/swap. B (keepsake) = short 0.4 s "Hold." | 30 Hz | **Drop Line** / **The Shuttle** / **The Weaver** |
| **W4 The Blueprint** | The outpost's own design document, awake. A living drafting table where the rules are ink. Blueprint blue, cyan grid, white line, red-ink accents. | **Y = Rewind**: deterministic 2 s rollback, 3 charges per stage. B = Hold, X = Anchor (keepsakes). | 30 Hz, with 10 Hz "scrub" bursts on rewind/redline | **Pencil Grid** / **Redline** / **Errata** (The Drafter) |

**Structure.** W1 is always first. Clearing W1-3 opens the Dispatch Map with W2
and W3 both available in either order; clearing both opens W4. The campaign is
still literally 4 worlds × 3 stages (12 stages). Each world's stage 1 establishes
its rule, stage 2 introduces the named mini-boss, stage 3 is the climax and its
own story/mechanic payoff. The ending lists worlds in the order *you* cleared
them and swaps three epilogue lines accordingly.

**Fiction in one line:** the Cinder Swarm was the first symptom; the outpost's
own maintenance intelligence (**CUSTODIAN**) is re-running an old decommissioning
drill, and the final world is the drawing it is working from.

---

## 2. World 1 migration

The existing three levels become **World 1** intact — geometry, formations,
divers, cruisers, pickups, Cinder Carrier, and its boss logic all stay. Changes:

- **Labels only:** `SECTOR n/3` → `W1-1 DOCK RING`, `W1-2 RELAY BELT`,
  `W1-3 CORE REACTOR`; `level/levels` reports campaign position (`3/12` on the
  current stage) while `label` carries the stage name. Keep `getState()` fields
  `level` and `levels` numeric as the shell expects.
- **Tutorialization:** W1 remains D-pad + A only. Its HUD hint says
  `D-PAD MOVE  A FIRE`; the first Wind pickup in W2-1 introduces B later.
- **Core Reactor is now Act 1's boss, not the ending.** Its `winGame()` text
  ("HELIOS ENDURES…") moves to the W1-clear Dispatch banner ("Helios holds —
  for now. Three signals surface on the scope."). The old full-screen win art
  becomes the W1-clear interstitial (still skippable).
- **Cinder Carrier is re-contextualized, not rewritten:** after W4 it reads as
  protocol enforcement rather than invasion; one ending line says so.
- **Balance:** soften Relay Belt's diver count from 4 → 3 and Core Reactor's
  boss HP from 30 → 26 *only* so a 12-stage campaign has a gentle on-ramp.
  Everything else identical.
- **Keepsake replay (cheap endgame):** after W4 is cleared, W1 stages gain an
  optional "Remix" flag on the Dispatch Map that enables the full kit
  (B/X/Y) in W1 — a free victory-lap mode because the systems already exist.
- **Continuity:** the existing title screen stays, with the subtitle changed to
  `HELIOS OUTPOST · CAMPAIGN` and a line noting the Dispatch Map.

Cost: mostly text, one map screen, and a save blob (see §10).

---

## 3. Vertical slice: World 2 — Clockglass Shoal

**World rule.** The simulation stays deterministic 60 Hz. Enemy motion, enemy
shots, hazards, and formation steps are committed on a **10 Hz beat**
(`BEAT = 0.1 s`, 6 sim ticks). The visual layer presents at 30 Hz: the enemy
"world" holds each beat pose for 3 frames with a 1-frame ghost trail and a
half-held tick-smear, while the player ship, player bullets, HUD, and banners
are interpolated smoothly. Result: you glide through a jerky clockwork diorama.
Occupancy is never ambiguous because *every* enemy/hazard move is telegraphed at
least 3 beats (0.3 s) ahead via lane lights or ghost outlines.

**B = Wind.** Hold B: the beat clock and all player bullets freeze; you can still
move (60 Hz) but cannot fire. A **mainspring gauge** caps frozen time at 0.9–1.2 s
and refills at 0.5× while not held. Release: time resumes and every banked bullet
flies at once. Kills inside 0.35 s of a release earn a **Wound Bonus** (×2 score).
Enemy bullets also freeze during Wind, so Wind is a legitimate dodge tool *and*
a burst tool — the gauge is what stops "hold B forever" from being a win button.

**B is introduced diegetically,** ~20 s into 2-1: a brass "MAINSPRING" pickup
drops from a shattered shard. Before the pickup, only D-pad + A exist. The pickup
plays a 1.2 s non-blocking in-canvas tip (`B: HOLD TO WIND — RELEASE TO LOOSE`).
Frozen bullets render as bright glass pins with a thin thread back to the ship.

### 2-1 "Second Hand" — learn the beat

- **Opening (beats 0–40, ~4 s + load):** standard formation of **Shard Drones**
  (recolored/re-drawn drone variant) and two **Prism Cruisers** (2 HP). The whole
  formation **snaps one cell sideways on every beat** with a ghost afterimage,
  instead of gliding smoothly. First-time players immediately feel the 10 Hz
  clock; the metronome pip on the HUD and edge pulse mark the beat.
- **Main section (beats 40–260):** the formation descends one row per 8 beats
  (not per edge bounce). Every 4th beat a **pendulum sweeper** sweeps one of five
  lanes: the lane lights on beat −2, blinks on beat −1, sweeps for 1 beat, rests
  2 beats. First lane is always the same (deterministic tutorial), then seeded.
- **Mainspring pickup** drops at beat ~60 from the first destroyed Prism Cruiser
  (guaranteed, not RNG). Tip appears; player practices freezing a column of
  shards and releasing a six-bullet burst.
- **Escalation (beats 260–420):** shards begin firing slow orbs that move one
  14 px step per beat; two pendulum sweeps begin overlapping. Clear = formation
  plus any spawned sweepers gone.
- **Clear banner:** `W2-1 SECOND HAND CLEAR` + Dispatch line 1.
- **Why it works:** it is the existing formation level with its motion
  quantized to a beat and one new verb. No new enemy AI patterns beyond a lane
  hazard. Cheap.

### 2-2 "The Metronome" — first named threat (mini-boss)

A 3-lane arena (left / bell / right). The Metronome is a large pendulum at top
center that swings left↔right on a **four-beat cycle** (left, center, right,
center). Its glass housing is closed except for **the half-beat after each swing**
("open frame", 0.18 s); shots landing while closed clang off for 0 damage, shots
landing while open deal 1 damage to its 24-damage bell. Wind is the pressure
valve: bank bullets while closed, release into the open frame.

- **Patterns (phases at 24 → 12 HP):**
  - *Lento (80 beats/min feel):* each swing releases a 3-orb fan downward from
    the bell on the beat; the center lane lights first. **Minute-hand divers**
    (recolored divers) tick downward in 10 Hz steps, two per 16 beats.
  - *Accelerando:* the swing cycle compresses to 3 beats; a lane-wide "chime"
    ring expands one cell per beat and must be side-stepped; divers come in
    pairs. Beat pip pitch rises (`beep` one octave up) as a readable audio cue.
  - *Finale:* the housing flickers open on the *off-beat* for 3 beats, then
    returns to pattern with 2 pendulum sweeps added.
- **The twist:** the Metronome's open frames are the only damage window, so the
  fight asks "when", not "where". A player who ignores Wind can still win with
  raw timing (open frames are survivable), so B is never mandatory — important
  for accessibility and for a mobile pad that lacks X/Y.
- **Clear:** it cracks; one beat later it *un-cracks* (10 Hz rewind flicker) and
  drops a **Mainspring Key** (story chip) plus a guaranteed **Repair** pickup.
  Banner + Dispatch line 2.

### 2-3 "The Hourglass Regent" — the world climax

No damageable boss. The arena has the Regent's **hourglass** at top center
(110 px wide hitbox) and the player's usual band at the bottom. The HUD boss bar
is **two bulbs**: "sand" starts at 0% and every player bullet that hits the
hourglass adds 1 unit (cap 40). You are not hurting it; you are weighing it down.
At 40 the hourglass **flips** — sand rushes to the other bulb, everything on
screen pauses for one beat (hit-stop), and the next phase begins.

- **Phase 1 "Fill" (0→40):** the Regent glides left/right in 10 Hz snaps,
  releasing a 5-lane **sand rain**: on each beat, one grain falls in each lit
  lane (lane lights 3 beats ahead). One pendulum sweeper rotates through lanes.
  Sand hit = 1 hull (or shield). Adding sand is easy early; the skill is
  positioning while your own bullets are the only source of weight.
- **Phase 2 "Steal" (first flip → second fill):** the Regent now **winds too**:
  every 24 beats it freezes the world for 4 beats (telegraphed by the hourglass
  turning amber), then looses a banked fan of 8 glass bullets. Your Wind still
  works during its wind-up but the two clocks cancel during its freeze (you can
  move, not fire, until it releases). New: two pendulum arms, alternating lanes.
  Fill target 40 again; the hourglass hitbox narrows to 80 px.
- **Phase 3 "Running Out" (third fill):** the beat jumps to 0.075 s (13.3 Hz,
  visibly faster ticks and higher pip), sand rain becomes paired lanes, and the
  Regent fires a single **glass beam** on one lane, telegraphed 4 beats (0.3 s).
  At 40, the hourglass shatters in **nine 10 Hz hold frames** (crack → white
  flash → sand cascade), the world stops ticking (silence), and the stage ends.

**Clear:** Dispatch line 3, world-clear interstitial (the old "HELIOS ENDURES"
layout re-skinned with sea-glass palette, 2 lines), **Field Amendment** choice
(§5), and W2 marked cleared on the map.

**Accessibility / fairness in W2:** all enemy projectiles use swept-segment
collision against the ship box between beats so 10 Hz steps never tunnel through
the player. Every lane hazard has ≥ 3 beats of telegraph (0.3 s). Hit-stop never
exceeds 0.12 s. An optional **"Whole Reel"** toggle on the Dispatch Map renders
the player/HUD at 10 Hz too for players who want total stop-motion (purely
cosmetic; sim and collision unchanged).

---

## 4. Boss / rival / encounter design

- **W1-3 Cinder Carrier (existing):** unchanged; two readable phases driven by
  HP (30 → 26), swarm spawns, asteroid rain, lane laser. Its role changes only
  in framing. Rejecting the "every world ends with a bigger HP bar" default
  starts here: it is the *only* conventional boss in the campaign.
- **W2-2 The Metronome (mini-boss):** timing-gated damage window, three tempo
  phases, lane telegraphs, no off-screen attacks. Verb pair: A + B (Wind).
  Described in §3.
- **W2-3 The Hourglass Regent (world boss):** fill-the-vessel instead of
  deplete-HP; 3 flips; enemy also Winds; final phase raises the beat tempo.
  Verb pair: A + B. Described in §3.
- **W3-2 The Shuttle (mini-boss):** a loom shuttle darts across three horizontal
  rails in 6-beat bursts, trailing **cutting threads** between its last two
  positions for 4 beats. Threads damage on contact but block enemy shots too.
  Verb: **X = Anchor** — drop a buoy; tap X to snap back to it (instant 0.2 s
  cooldown, buoy consumed). The Shuttle can be damaged any time; threads are
  cleared by snapping through them (the "pop" gives ×2 score). Mini-boss dies at
  20 hits, drops a Spool pickup (guaranteed).
- **W3-3 The Weaver (world boss):** a 3-spindle loom at the top whose rotating
  spokes fire cross-lane threads on the beat. Its core is covered by a **shuttle-
  shield** that is only open while the player has an anchor planted within 24 px
  of one of two "loom posts" at left/right mid-screen (the anchor line visibly
  pulls the shield aside). So: place anchor → dodge → swap to the post → unload →
  release → re-anchor. Three spindles = three phases; spindles break in any
  order (non-linear boss within a stage). Verb pair: A + B (keepsake Hold) + X.
- **W4-2 "Redline" (rival encounter, no boss body):** a mirror ship — **The
  Redactor** — drawn entirely as a red-ink outline of the player, copying your
  horizontal position with a 0.5 s delay and firing redline bullets. It has Y
  Rewind too: every time you "kill" it, the screen scrubs (10 Hz) for 0.6 s and
  it restores with one less **Errata token** (3 tokens). Defeat = spend all 3.
  This is the tutorial for beating The Drafter.
- **W4-3 The Drafter (final boss):** a drafting arm at top center that does not
  fire bullets so much as *edit the playfield*. Four phases tied to four
  **Errata tokens**: (1) draws new vertical grid walls that restrict lanes and
  erase them on its own rewind; (2) redlines existing pickups into hazards and
  back; (3) deletes the bottom base line for 6 beats (you may drift upward,
  hazards scroll faster); (4) doubles itself. Each time you reduce its "ink HP"
  to 0 it spends an Errata token and **rewinds its own HP and position 3 s**,
  restoring bullets near it — but the player's ship, score, and pickups are not
  rewound by the boss. Player Y Rewind (3 charges) lets you undo your own
  mistakes, including restoring hull — but it also rolls back score earned in
  that 2 s window, so it cannot be farmed. After the fourth depletion the
  drafting arm drops its pen, the blueprint curls, and the ending runs. Verb
  pair: all four buttons.

Every encounter is designed so **A + D-pad alone can clear it** (slower, lower
rank, more damage taken), and each new button is a multiplier on mastery, not a
key to the door. No quick-time events, no button-mash prompts, no lives lost to
unavoidable first-time hits.

---

## 5. Reward & progression

**Within a stage (existing systems, reused):** Rapid, Twin, Aegis, Repair, ×2
drops behave as now. W2 adds **Mainspring** (guaranteed story pickup in 2-1);
W3 adds **Spool** (stored anchor charge +1, cap 2); W4 adds **Erratum** (+1
Rewind charge, cap 4). All draw with the existing pickup frame and a single
glyph.

**Verbs as keepsakes (the "no ability bloat" rule):**

| After clearing | New capability in later worlds |
| --- | --- |
| W1 (always) | — |
| W2 | B becomes **Hold**: a 0.4 s micro-stutter of the enemy world, 2.5 s cooldown, no bullet banking. |
| W3 | X becomes **Anchor** (1 charge, refreshes on pickup, 8 s auto-recharge). |
| W4 | Y exists only here. |

**Field Amendments (the build-choice carry-forward).** After each world clear,
the clear interstitial offers **two of three curated amendments** drawn
deterministically from `(seed, world, cleared order)`; the player picks one with
D-pad + A (skippable with START = take the first). Three picks total per
campaign. Examples (all simple boolean/int modifiers on existing systems):

- `STIFF SPRING` — Wind gauge +0.4 s.
- `DRAFTING PAPER` — +1 Rewind charge (W4 only).
- `SPARE PLATE` — start every stage with a 5 s Aegis.
- `RED INK` — enemy projectiles move 8% slower.
- `LONG TETHER` — Anchor auto-recharge 5 s instead of 8 s.
- `DOUBLE DRAFT` — first 2 s of every stage are Twin Shot.
- `GLASS JAW` — +1 max hull, −10% score.

Amendments make each run slightly different, give the ending screen a "build"
to show, and are cheap flags. No shop, no currency, no inventory UI.

**Stage medals & save.** Each stage records CLEAR, NO-HIT, and WOUND (all Wind
releases landed) flags in the save blob; stage select on the Dispatch Map shows
three pips. Career score, best chain, and highest medal count are what persist.
Medals are the replay loop; there is no grind wall.

**What carries across the campaign:** lives (hull) refill to 3 on world clear
(cap 5), score is cumulative across the whole run, active power-ups expire at
stage end (as now), anchors/spools reset per stage, rewind charges reset per
stage.

---

## 6. Story delivery

**Medium:** `HELIOS DISPATCH` — a 1–2 line teletype strip that types on inside
the existing stage-clear banner and at the top of the Dispatch Map. 8–14 words
per line, 2.2 s auto-advance, **A or START skips instantly** (never blocks
input, never pauses the sim; typed at 40 chars/s with a `beep` per line). Total
read per campaign: ~90 words.

**Where beats live:**

1. **Title:** CUSTODIAN's log line replaces the flavor text: *"Helios Outpost.
   Log 0417. All threats resolved. Re-running."*
2. **Stage clear banners (12):** one Dispatch line each. W2's three lines reveal
   the archive is replaying a decommission order; W3's reveal the scaffold was
   built for something never launched; W4's reveal the blueprint is of Helios
   itself.
3. **World-clear interstitials (4):** 2–3 lines + the old "HELIOS ENDURES"
   backdrop re-skinned per world (palette + one prop). Keep each ≤ 3 s, A/START
   skips.
4. **Ending (after W4-3, in `won` message area + a pre-`won` static frame):**
   a "CHRONOLOGY" page listing the worlds in the order cleared, three epilogue
   lines assembled from that order, final score/medals, and one line that reads
   differently if the player never used Wind, Anchor, or Rewind (a tiny
   completionist nod). ~12 s total; A/START skips to the result state.

**Voice:** dry institutional machine-log with one human voice leaking through —
the last miner's maintenance note appended to each dispatch, one sentence,
slowly becoming less official. The final line is the outpost being asked, not
ordered, to power down: *"Outpost, are you still there?"* The player's defense
is reframed as the outpost refusing to be archived.

**Non-linear delivery:** W2→W3 and W3→W2 each have their own dispatch lines;
the ending's chronology screen and two epilogue lines branch on order. No
cutscene depends on a prior cutscene being read; a skipping player still gets a
coherent "machine log → human leak → blueprint" arc.

---

## 7. Buttons and controls

**Four face buttons, no six-button expansion, no L/R.** D-pad always moves.
START/Home stay shell-owned.

| Button | W1 Helios | W2 Clockglass Shoal | W3 Tether Loom | W4 The Blueprint |
| --- | --- | --- | --- | --- |
| **A** | Fire | Fire | Fire | Fire |
| **B** | — | **Wind** (hold: freeze world + bank bullets; release: loose) | **Hold** (0.4 s micro-stutter, keepsake) | **Hold** (keepsake) |
| **X** | — | — | **Anchor** (drop; tap again to snap back) | **Anchor** (1 charge) |
| **Y** | — | — | — | **Rewind** (2 s deterministic rollback, 3 charges) |

**Progressive unlock promise:** no stage before W2-1's Mainspring pickup uses B;
X is unused until W3-1's first Spool; Y is unused until W4-1. Each intro tip is
one line, appears once per campaign (median: one new verb every ~3 stages), and
is repeated in the in-canvas HUD strip only while that verb is active.

**Input handling details:**

- B/X/Y use `down()` for holds and `hit()` for taps, matching existing input
  API. Wind/Hold must tolerate pause: shell stops `update()`, and on resume the
  gauge resumes from its stored value (no wall-time).
- A held during a "bank" does not re-fire until release-and-press or cooldown
  expiry, whichever the existing fireCooldown allows; no auto-fire changes.
- Every verb has an "A-only" fallback path listed in §4, so a two-button
  controller or the current mobile pad can still finish the campaign; ranks
  simply cap lower.

**Controller/profile implications:**

- `shared/arcade-games.js` `ldl-003` buttons become `[D-pad, A, B, X, Y, START]`;
  labels: `A Fire`, `B Wind / Hold`, `X Anchor`, `Y Rewind`; hint updated to a
  short two-clause line ("D-pad moves, A fires. B winds time, X anchors, Y
  rewinds."). Receiver/controller already renders arbitrary profile buttons and
  keyboard fallback already maps X/Y.
- **Mobile touch pad cost:** `arcade/console.js` currently exposes only
  D-pad/A/B/START on the touch pad and `expectedMobilePadButtons` in the e2e
  suite hard-codes that. X/Y require adding two touch buttons (or a contextual
  "kit" toggle) plus test-helper updates. **Fallback if that is not funded:**
  mobile touch profiles show A/B only; X and Y are reachable via a long-press
  gesture on B/A respectively, or the campaign is playable on A/B with no medal
  completion. Flagged in §11.
- **Per-world prompt strip (optional shell nicety):** allow `getState().hint`
  (string) to override the static profile hint for the prompt strip; without
  it the static labels are still accurate, just denser. No new input plumbing.

---

## 8. Visual direction and cadence

**Resolution (720p class).** Render at **960×720** (4:3, 720p-class backing
store) instead of 320×240. Keep the existing 320×240 art authored in "logical
pixels" drawn at integer ×3 scale (chunky, crisp pixel art preserved), while
**text, HUD, and fine line-work render at native 960×720**. That gives couch-
distance legibility (SPACESHIP, not "ship") without redrawing any existing
sprite. The vertical playfield stays 4:3 to preserve shell layout, leaderboard
framing, and the existing pause/result overlays.

**Cadence per world:**

- **Sim:** always 60 Hz fixed, deterministic, seed-reproducible. Collisions are
  never computed in render space.
- **W1:** render at **30 Hz**; interpolate drifting background, formation, and
  ship between the last two sim ticks using the accumulator alpha. No change to
  feel from the current 60 Hz-presented build other than smoother high-res text.
- **W2:** **hybrid cadence — the signature.** Enemy world (formation, divers,
  hazards, enemy bullets) commits on the 10 Hz beat and is *held* between beats
  with a 1-frame afterimage/ghost and a subtle vertical "tick-smear";
  player ship, player bullets, pickups, HUD, and banners are interpolated and
  presented at 30 Hz. During Wind, frozen enemy layers get a faint glass
  desaturation + thin cyan outline on frozen projectiles, and banked bullets show
  a thread to the ship. Optional **Whole Reel** mode renders everything on 10 Hz
  (no interpolation) for players who want full stop-motion.
- **W3:** 30 Hz; tether lines drawn from interpolated positions as 2 px
  luminous polylines with 1-frame trail; anchor buoy pulses at 10 Hz for
  contrast against the smooth world (a visual "place vs. flow" rhyme with W2).
- **W4:** 30 Hz normally; every Rewind or boss-redline forces a **0.6 s 10 Hz
  scrub** — three-frame holds, horizontal tear lines, red-ink "REEL" counter —
  so temporal mechanics always wear the stop-motion costume. Outside scrub
  windows it reads as crisp drafting paper.

**Interpolation & state:** the cartridge computes `alpha = accumulator / dt` in
its own render adapter (or via a small engine helper) and keeps `prev`/`curr`
positions for smoothly interpolated entities. Beat-quantized entities use
`curr` directly plus a ghost of `prev` for one rendered frame. Deterministic
replay/tests read sim state only; render is a pure function of `(sim, alpha,
animTime)`.

**Palette table (per world, 6–8 colours + shared danger red/amber):**

| World | Ground / deep | Mid | Line / accent | Threat | Pickup glow |
| --- | --- | --- | --- | --- | --- |
| W1 Helios | `#040713` | `#071023` | `#2b5b7d` | `#ff6b4a` | `#8fe8ff` |
| W2 Clockglass | `#062a2e` | `#0c4a48` | `#9be8d8` | `#ffcf6b` | `#fff6d8` |
| W3 Tether Loom | `#120d0a` | `#2a1a12` | `#ff8a3c` | `#ff3b57` | `#ffd166` |
| W4 Blueprint | `#0d2c54` | `#123a6b` | `#9fd8ff` | `#ff3d5a` | `#ffffff` |

**Readability rules:** lane hazards pre-light ≥3 beats with a filled bar
counting down; enemy projectiles at 10 Hz move ≤14 logical px per beat; danger
colors reserved (enemy shots always warm, pickups always framed in their
existing bracket shape); no full-screen white flash longer than 2 presented
frames (use palette strobing instead of white); HUD stays in the same 24-logical-px
top band at 3× scale with hi-res text; boss gauges always labelled in words
("SAND 12/40"), not color alone.

---

## 9. New content budget

**Reused at zero art cost:** player ship, all pickups (Mainspring/Spool/Erratum
are glyph variants of the existing pickup frame), bullets, enemy shot shapes,
explosion flashes/floaters, banner, HUD layout, title composition, base strip
geometry, existing drone/cruiser/diver sprites (recolored per world for the
"echo" enemies in W3/W4), the old win backdrop (reused ×4 re-skinned), all of
W1's three stages and Cinder Carrier.

**New, procedural (drawn with existing `rect`/`disc`/`txt` helpers, no sprite
sheets required):**

| World | Enemies / hazards | Mini-boss | Boss | Net-new art |
| --- | --- | --- | --- | --- |
| W2 | Shard Drone (recolor + 3 rects), Prism Cruiser (recolor), pendulum sweeper (arm + lane light), sand-grain projectile, glass beam | Metronome (triangle body + swinging arm + housing) | Hourglass Regent (two glass bulbs + sand fill + frame) | ~4 entity modules, 2 bosses, all primitives |
| W3 | Loom shuttle diver variant, cutting threads, loom posts, spindle | The Shuttle (dart + thread trail) | The Weaver (ring + 3 spokes + core) | ~4 modules, 2 bosses |
| W4 | Grid walls, redline bullets, ink-HP mirror ship, erased base line | The Redactor (outline ship) | The Drafter (drafting arm + pen nib) | ~4 modules, 2 bosses |

**Totals:** ~12 new procedural entity types, 3 mini-bosses, 3 world bosses, 2
palettes per new world (normal + phase shift), 3 new pickup glyphs, 1 map
screen, 4 world-clear card skins (same layout, palette swap), 12 × 1–2 lines
of story text. No external images, fonts, audio files, or network. Audio: reuse
`beep` for beat pips, pickup, release burst, clang, and rewind chirp; W2 changes
pitch on tempo, no music engine required.

**Order of build (also the cut order):** W2 vertical slice → map/save → W3 →
W4 → amendments → remix. Everything before W4 is shippable as a complete
"Helios + Clockglass" arc.

---

## 10. Engine / shell / contract changes (minimal set)

1. **Profile buttons** (`shared/arcade-games.js`): ldl-003 gains B/X/Y + labels +
   hint. No protocol bit changes (bits already exist).
2. **Branching campaign save (the only meaningful contract addition):** shell
   owns storage and games are pure, so the shell must persist a JSON blob from
   ldl-003. Smallest workable surface — add optional cartridge methods:
   - `getSave()` → plain JSON object (cleared stages, medals, amendments,
     cleared order, last seed, best score);
   - `reset(seed, { skipTitle, save })` and/or `startRun({ save })`, or simpler:
     `loadSave(save)` called by shell after `createGame` and after `reset`.
   - Shell stores one key per game id in localStorage, restores on launch,
     writes after `getState().state` transitions to `won`/`over` and on stage
     clear (e.g. when `getState().saveDirty` is true or on a 1 s throttle), and
     clears it on explicit "New Campaign" (map screen command).
   - If the shell change is rejected: cartridge keeps progress **in memory for
     the session only**; campaign still works from title→map until the library
     is exited; flagged as the fallback.
3. **Retry semantics for a 12-stage game:** `reset(seed, { skipTitle: true })`
   from the result overlay should restart the **current stage** (hull=3, score
   restored to the value at stage start), not world 1. That makes the shell's
   immediate-retry promise meaningful across 12 stages and keeps the existing
   contract test shape (state becomes "playing", level is a valid stage number).
   The Dispatch Map's "New Campaign" resets saved progress explicitly.
4. **720p presentation:** add an opt-in display descriptor to the cartridge
   (e.g. exported `DISPLAY = { width: 960, height: 720, cadence: 30 }` or
   profile metadata); shell sizes the canvas backing store accordingly (4:3
   preserved, nearest-neighbor for the 3× logical layer, crisp for hi-res text)
   and keeps 320×240 games working unchanged. Optional new engine helper for
   fixed-step interpolation (`interp(prev, curr, alpha)`) and RNG state
   getter/setter **only if Y Rewind is implemented by snapshotting**; cheaper
   alternative is to refactor ldl-003's mutable sim into one plain `sim` object
   and clone it every 6 ticks (30 snapshots = 3 s) — no engine change at all.
5. **Framework hooks that already suffice:** pause/reconnect gate/Home/result
   overlay, fixed 60 Hz accumulator, `hit`/`down`, `input` clearing, `label`
   HUD, `getState().time`. No timers, DOM, storage, or network in the cartridge.
6. **Tests (additions to existing e2e/unit patterns):**
   - deterministic replay: same seed + same input log → identical state hash
     after 2-1 and after a Wind freeze/release cycle;
   - 10 Hz quantized enemy positions change only on beat boundaries;
   - swept-collision unit test: a 14 px/beat enemy shot cannot skip through the
     player box;
   - profile/visible-button test updated to five gameplay buttons (A/B/X/Y +
     START);
   - mobile pad test: either X/Y are present or the documented fallback is
     active (test must assert the chosen contract);
   - pause/wind: hold B → shell pause → resume does not drain or refill gauge by
     wall time;
   - retry-after-death restarts the current stage; map unlock order (W2 then W3
     vs W3 then W2) yields a valid W4 unlock and a valid ending page;
   - save round-trip via `getSave`/`loadSave`.
7. **Docs:** update `docs/arcade-contract.md` display descriptor, optional
   save hooks, and the retry-stage clarification.

---

## 11. Risk & cuts

**What breaks first:**

1. **720p shell/render pipeline.** Canvas backing-store changes touch every
   game's scaling assumptions and the resolution/letterbox tests; mobile GPU
   cost at 960×720 with per-frame interpolation may regress FPS on low-end
   phones. *Cut to:* keep 320×240 world rendering and add only a hi-res HUD/text
   overlay, or ship 720p behind a capability check.
2. **Touch/controller sprawl from X/Y.** Four face buttons on a phone pad is
   cramped and changes the mobile-pad contract tests. *Cut to:* A/B only on
   touch with documented long-press fallbacks; full kit on physical controllers.
3. **W4 Rewind.** Snapshotting all mutable state in the current closure-heavy
   cartridge is the largest refactor in the proposal, and score/medal edge cases
   multiply. *Cut to:* W4 verb becomes **Redraft** on Y only if snapshots work;
   else cut Y entirely and make W4's final phase a one-time "page flip" set
   piece using existing stage-clear machinery, dropping to 3 face buttons.
4. **Wind balance.** If freezing is too cheap, W2 becomes a hold-B snooze; if
   too tight, the mechanic never lands. *Mitigation, not cut:* gauge ≤1.2 s,
   refill 0.5×, Wound Bonus encourages release, and W3's keepsake Hold is
   deliberately weaker. Playtest target: average hold ≤0.5 s, ≥6 releases per
   stage.
5. **Four bespoke rule systems = QA surface.** *Cut to:* ship W1 + W2 first (a
   complete 6-stage game with one wild world), then W3, then W4. The Dispatch
   Map can list only built worlds.
6. **10 Hz readability on a TV across a room.** Beat-smear must not hide the hit
   box. *Cut to:* reduce smear to a 1-frame silhouette ghost, keep ≥3-beat
   telegraphs; Whole Reel is opt-in, never default.
7. **Option paralysis from amendments.** *Cut to:* one pick after W2 and one
   after W3; drop the third. Or drop amendments entirely — they are garnish, not
   structure.
8. **Story length creep.** Hard cap: 14 words per Dispatch line, 3 s per world
   interstitial, 12 s ending.

**Cheap gems that survive almost any cut:**

- **The 10 Hz world / 60 Hz player hybrid** (W2) needs *only* the existing
  cartridge code, one extra profile button (B), and beat-quantized movement — no
  engine change, no 720p, no save. It is the single highest novelty-per-line-of-
  code item in this proposal and can be prototyped as a W2-1-only experiment.
- **The Hourglass Regent's fill-not-damage gauge** reuses the boss bar, bullets,
  and lane hazards; it is a half-day of logic on top of existing collision.
- **The Metronome's open-frame timing** is one boolean + one timer; it could
  even be retrofitted to the Cinder Carrier as a free variation.
- **Dispatch ticker** is ~30 lines on top of the existing banner renderer.
- **W1 "Remix" toggle** after campaign clear is a flag on already-built systems.

---

## 12. Signature idea

**Cadence as a verb.** The one contribution this lens uniquely makes is that the
*temporal grain of the world is itself a gameplay mechanic, not a visual filter*:
World 2 commits its enemy world on a 10 Hz beat while the player stays a fluid
60 Hz/30 Hz-rendered ship, and the B button lets the player **wind that clock,
hang their own bullets in the stopped frame, dodge between ticks, and release a
banked volley at the beat**. It is a new way to play a fixed-screen shooter that
costs almost nothing (existing sim, existing bullets, one new button), reads
instantly across a couch ("the world is stop-motion; you are not"), and is
flexible enough to be reused as the visual grammar of W4's deterministic rewind
scrub. Around that spine, the campaign's supporting inventions — the boss you
overfill instead of damage, the order-free middle worlds, the four-verb
progression that ends by asking the outpost "are you still there?" — exist to
make the whole 4×3 campaign feel like one authored object rather than twelve
levels in a row.
