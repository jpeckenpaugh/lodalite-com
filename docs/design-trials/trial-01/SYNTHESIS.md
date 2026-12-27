# Trial 01 Synthesis — Three Lenses on Orbital Defense

**Target:** LDL-003 Orbital Defense → 4-world × 3-stage SNES-era campaign
**Artifacts compared:**
- `lens-middle.md` — typical / consensus baseline
- `lens-right.md` — technical / enterprise / academic
- `lens-left.md` — creative / wonky / convention-questioning

**PM verdict up front:** the experiment succeeded. The three proposals converged
on a credible platform contract and diverged sharply on *what a world is for*.
The best next move is not to pick one document wholesale; it is to adopt the
right lens's **build/test/checkpoint architecture**, steal the left lens's
**hybrid cadence as the signature World 2 experiment**, and keep the middle
lens's **simple B-button economy and world-boundary scope discipline** as the
safe fallback.

---

## 1. TLDR of the three proposals

### Middle — "The safe, sane sequel"
- **Campaign:** Helios Orbit (existing W1) → Slag Belt → Pale Moon → Cinder
  Prime. Linear pursuit of the Cinder Swarm to its forge.
- **New verbs:** B = **Aegis Pulse** (consumable charge, AoE shot-clear) in W2;
  X = **Module Swap** (Sidecar/Tracker/Piercer) in W3; Y unused; no L/R.
- **World 2:** Slag Drift (drifting slag + Borer/Lancer), Foundry Line
  (Slag Hauler mini-boss), Cinder Hive (3-phase Hive Carrier).
- **Progression:** pulse charges, permanent modules, score/hull; checkpoint at
  world boundaries; "Pulse Discipline" bonus for saving charges.
- **Look/feel:** 640×360 logical → 1280×720, 30 Hz interpolated render; 10 Hz
  rejected for gameplay.
- **Signature:** a disciplined three-tier control ladder (Fire → Pulse → Swap)
  that stays completable with D-pad + A.

### Right — "Helios Mandate"
- **Campaign:** Four incident-response phases: HOLD (existing W1) → EVACUATE
  (Kestrel Corridor) → RECLAIM (Halcyon Yard) → DETER (Cinder Forge).
- **New verbs:** B = **Ward** (timed projectile deflect) in W2; X = **Focus**
  (hold piercing lance) in W3; Y = **Surge** (meter overdrive) in W4. L/R
  explicitly rejected.
- **World 2:** Escort 2–3 evacuation **tenders** through Kestrel Drift, Tender
  Run (gate geometry + rival **the Assayer**), and Lockjaw (Cinder Breaker boss
  with clamp/fan/overheat phases).
- **Progression:** flat stats, capability-based; stage-start versioned
  checkpoints; stage ratings (Commended/Effective/Marginal); options for
  accessibility; codex/archive; classic best preserved separately.
- **Look/feel:** keep 320×240 logical at exact 3× (960×720) with DOM side rails;
  60 Hz sim, 30 Hz interpolated render; 10 Hz only for interludes/archive.
- **Signature:** **Progressive Capability Contract** — one new verb per world,
  every stage provably clearable by a scripted A-only autoplayer, one validated
  `STAGE_DEFS` schema, derived per-stage seeds, checkpoint round-trip tests.

### Left — "The Clockglass Campaign"
- **Campaign:** W1 Helios Outpost → W2 Clockglass Shoal and W3 Tether Loom in
  **either order** on a Dispatch Map → W4 The Blueprint. Still 4×3, but not a
  straight line.
- **New verbs:** each world owns one: B = **Wind** (hold to freeze the enemy
  world + bank bullets, release volley) in W2; X = **Anchor** (drop/tap to snap
  back) in W3; Y = **Rewind** (deterministic 2 s rollback) in W4. Earlier verbs
  weaken into "keepsakes."
- **World 2:** **Clockglass Shoal** — enemy world commits on a **10 Hz beat**
  while the player ship stays fluid. 2-1 Second Hand (learn the beat), 2-2 The
  Metronome (timing-gated open-frame mini-boss), 2-3 The Hourglass Regent (boss
  you *overfill* and flip rather than deplete).
- **Progression:** Field Amendments (curated build picks after world clears),
  stage medals (CLEAR/NO-HIT/WOUND), branching save blob.
- **Look/feel:** 960×720 (4:3) with 3× logical pixel art and native hi-res
  text; 30 Hz presentation; 10 Hz as deliberate world cadence (and optional
  Whole Reel mode).
- **Signature:** **cadence as a verb** — the temporal grain of a world is a
  mechanic, not a filter.

---

## 2. Where all three converge (adopt as table stakes)

1. **World 1 is the existing three levels, preserved.**
   Dock Ring / Relay Belt / Core Reactor become 1-1/1-2/1-3. The old win screen
   becomes the World 1 clear/after-action beat, not the campaign ending.
   `level`/`levels` become 1..12 / 12 so the shell chip still works.

2. **A progressive verb ladder with an A/B safety net.**
   D-pad + A (at minimum) must clear every stage. B unlocks in World 2, X in
   World 3, Y in World 4. New buttons are taught in a safe beat and are
   mastery/economy multipliers, never hard gates. All three independently
   reject L/R for this game.

3. **A world is establish → complicate (named threat/rival) → climax + reward
   + story transition.** Every proposal has 4 worlds × 3 stages, 4 bosses, and
   at least one named rival or mini-boss.

4. **Deterministic 60 Hz simulation, 30 Hz rendered frames, interpolated.**
   Simulation/input never depend on render. 10 Hz is *not* a default gameplay
   cadence for action play; it is reserved for non-interactive or deliberately
   stylized layers. (Left makes the enemy-world layer a 10 Hz *rule*, not a
   blanket render cap — see divergence below.)

5. **High-res presentation preserves the pixel-art scale.**
   None of the three actually proposes a smoothed vector repaint. All keep
   integer-scaled logical art (middle 640×360→2×, right 320×240→3×, left
   960×720 with 3× art + native hi-res text) and use 720p for readable text,
   HUD, framing, and screenshots. The "smoothing" instinct materializes as
   **motion interpolation at 30 Hz**, not blurred sprites.

6. **Small, skippable, in-canvas story.**
   Title premise, short stage/intro banners, a world-clear report/interstitial,
   dispatch/radio lines, a real ending. No long cutscenes, no blocking live
   play, skip always available, replay auto-skips. Roughly 55–90 seconds of
   story across a whole campaign.

7. **The same contract gaps are real and must be addressed:**
   - `shared/arcade-games.js` profiles need B/X/Y labels (bits already exist in
     `shared/protocol.js`).
   - The shell/mobile pad currently has **no X/Y touch buttons** — right and
     left both flag this as a touch-play gap; middle flags it as X cost.
   - Shell storage needs campaign save/checkpoint support while cartridges stay
     pure.
   - Result-overlay Retry should restart the **current stage**, not World 1.
   - Render loop needs an opt-in 30 Hz + interpolation path; old cartridges
     must keep working untouched.
   - Existing tests that assume "won after 3 stages" or A/B-only profiles must
     migrate.

---

## 3. Where they diverge (the real decisions)

| Decision | Middle | Right | Left |
| --- | --- | --- | --- |
| **Campaign shape** | Linear W1→W2→W3→W4 | Linear W1→W2→W3→W4 | W1 → {W2, W3 either order} → W4 |
| **World 2 fantasy** | Slag Belt pursuit; tug base line | Kestrel Corridor tender escort | Clockglass Shoal clock-archive |
| **B verb** | Aegis Pulse (consumable shot-clear nova) | Ward (timed deflect field) | Wind (freeze world + bank bullets) |
| **Reward model** | Persistent modules + charges | Flat stats, ratings, cosmetics, codex | Keepsake verbs + Field Amendments |
| **Boss philosophy** | Conventional HP/part bosses | Phase tables + objective protection, A/B fallback | Rule-inverting bosses (fill gauge, timing gate, geometry editor) |
| **Checkpoint** | World boundary, minimal | Stage start, versioned checkpoint + options | Branching stage-clear save + medals/amendments |
| **Buttons used** | B, X (Y unused) | B, X, Y | B, X, Y (one owner world each) |
| **10 Hz** | Rejected for gameplay | Only interludes/archive | Enemy-world beat in W2; rewind scrub in W4 |
| **Resolution** | 640×360 logical → 1280×720 (16:9) | 320×240 at 3× → 960×720 + DOM rails (4:3) | 960×720 (4:3), 3× art + hi-res text |
| **Complexity risk** | Low–medium | Medium (governance/schema) | High (branching, rewind, cadence) |
| **Novelty** | Low–medium | Medium | High |

### Specific sharp differences worth calling out

- **Escort objective vs pure shooter.** Right's tenders are a genuinely new
  objective type and story hook (EVACUATE), but escort failure is the biggest
  frustration risk. Middle's tug re-theme keeps the base-line rule identical
  (cheap, safe). Left avoids new protectable objects entirely and gets novelty
  from time rules.
- **Y button / Rewind.** Right's Surge is a conventional meter overdrive and
  cheap; left's Y Rewind is the most interesting button but also the biggest
  engineering risk (snapshotting closure-heavy state, score edge cases).
  Left itself provides a cut path to drop Y.
- **Persistence scope.** Middle's world-boundary checkpoint is the minimum that
  preserves SNES continuity. Right's stage-start checkpoint is more forgiving
  and directly testable. Left's branching save is the richest but depends on
  the map and order flags.
- **Aspect ratio.** Middle assumes 16:9 720p; right/left preserve 4:3 720p
  (960×720). This is a platform-level choice that must be settled before the
  shell render change, not per game.
- **Accessibility depth.** Right is the only proposal with concrete acceptance
  criteria and options (telegraph +20%, reduced flashes/shake, auto-fire,
  text-speed/radio-off). Left has good fairness rules (swept collision, beat
  telegraphs, Whole Reel toggle). Middle has readability rules only. Right's
  options are cheap enough to adopt early.

---

## 4. PM scoring (subjective, 1–5)

| Criterion | Middle | Right | Left |
| --- | --- | --- | --- |
| Template fit for Orbital Defense | 5 | 5 | 4.5 |
| Mechanical depth | 3.5 | 4 | 5 |
| Boss/encounter quality | 3.5 | 4 | 5 |
| Story integration | 3 | 4 | 4.5 |
| Reuse / cost realism | 4.5 | 3.5 | 3 |
| Contract compatibility & testability | 4 | 5 | 3.5 |
| Presentation/cadence feasibility | 4 | 4.5 | 4 |
| Distinctiveness / memorability | 2.5 | 3.5 | 5 |
| **Overall** | **3.5** | **4** | **4.25** |

Interpretation: **Left has the best ideas; right has the best plan; middle has
the best scope discipline.** The hybrid should borrow accordingly.

---

## 5. Cheap gems worth taking regardless of direction

From Left:
- **Hybrid 10 Hz enemy-world / fluid-player cadence** (W2-1 prototype; no engine
  change needed, only beat-quantized movement in the cartridge).
- **Fill-gauge boss** (Hourglass Regent): reuse the boss bar and bullets;
  inverts the damage verb with little new code.
- **Open-frame timing gate** (Metronome): one boolean + one timer; could even be
  retrofitted to Cinder Carrier as a variation.
- **Dispatch ticker** on top of the existing banner renderer (~30 lines).
- **Remix toggle** after campaign clear (reuse all verbs in W1).
- **Keepsake weakening** of earlier verbs to prevent ability bloat.
- **Whole Reel** cosmetic 10 Hz toggle (also an accessibility/preset option).

From Right:
- **`STAGE_DEFS` schema + `validateCampaign()`** run in tests.
- **Per-stage derived seeds** (`mix32(seed ^ world ^ stage)`) for deterministic
  replay/resume.
- **Stage-start checkpoint envelope** (`getCheckpoint`/`restoreCheckpoint`,
  versioned, corrupt-data discard, <2 KB) with Home/reload Continue.
- **Scripted autoplayer tests** proving every stage is clearable with D-pad + A
  (and optionally A+B) and no armor/DPS gate exists.
- **Render contract tests**: 30 Hz call-count, alpha in [0,1), no state
  mutation from `render`.
- **Accessibility options** (telegraph extension marked "assisted", reduced
  flashes/shake, auto-fire latch, radio-text off).
- **4:3 3× canvas + DOM side rails** at ≥720p: modern readable HUD without
  abandoning integer-scaled pixel art.
- **Risk register + explicit cut order** as a reusable template for future
  cartridges.

From Middle:
- **Consumable B economy** (charges + "Pulse Discipline" spend-or-save bonus)
  — simpler to teach and balance than a cooldown-only verb.
- **World-boundary checkpoint as the minimum shippable persistence** if
  stage-start saves slip.
- **Simple persistent modules** (Sidecar/Tracker/Piercer) as a low-risk reward
  model; note this conflicts with right's "flat stats" stance — resolve by
  keeping modules modest/utility rather than raw power creep.
- **One named rival introduced in W3 and rematched in W4** — cheap SNES beat.
- **Strict story timing budgets** (cards 1.3–3.5 s, total <60 s).

---

## 6. Recommended synthesis

### Platform stance (apply to the whole Retro Arcade, not just Orbital Defense)

1. **Controls:** keep D-pad + A/B as the universal core. Allow up to four face
   buttons (A/B/X/Y) per profile, introduced progressively; no L/R for now.
   Fix mobile-pad X/Y parity (or guarantee A/B clearability while it lags).
2. **Presentation:** settle **4:3 960×720 integer-scaled canvas** (right/left
   consensus, least disruptive to shell/tests) with optional DOM side rails
   and native hi-res text/HUD. Offer 30 Hz interpolated rendering as opt-in per
   cartridge; keep 10 Hz as a deliberate per-world / non-interactive device,
   never a global default for action play.
3. **Contract:** add optional render descriptor/interpolation alpha, campaign
   checkpoint API, profile metadata, title-menu input allowance, and stage-aware
   retry. Update `docs/arcade-contract.md` as a Wave 3 contract before mass
   content work.
4. **Quality gates:** stage schema validation, derived per-stage seeds,
   deterministic replay hashes, A-only autoplayer clearability, checkpoint
   round-trip, render-state purity, accessibility lints/flash caps, and
   end-to-end Home/reload/pause/reconnect tests.

### Orbital Defense recommendation

Use **Right's Helios Mandate architecture and World 2 objective** as the
production base, with two Left inventions injected and Middle's economy/scope
as fallback:

- **Do World 1 migration first** exactly as all three agreed: existing 3 levels
  become 1-1..1-3, old ending becomes World 1 report, `levels = 12`.
- **Build World 2 as the pilot slice.** Recommended default: **Kestrel
  Corridor escort (Right)** with **B = Ward**, because it adds a genuinely new
  objective and story axis while right's phase tables/fallback rules keep it
  fair. Keep Middle's simpler **Slag Belt / Pulse** as the fallback if escort
  playtests poorly.
- **Prototype Left's Clockglass 10 Hz enemy beat + B Wind as a separate,
  timeboxed W2-1 experiment** before committing to it in production. It is the
  highest novelty-per-line idea in the trial and does not require engine
  changes; if it feels good and tests deterministic, promote it to the
  signature World 2 (possibly replacing or merging with Kestrel). If it fails
  readability/feel, we have lost only a small prototype.
- **Defer Left's branching Dispatch Map and Y Rewind.** Keep the linear
  campaign shape for the first production slice; implement Y as Right's
  cheap **Surge** meter (or Left's simpler Redraft if a distinct W4 verb is
  wanted) rather than deterministic rollback.
- **Take Right's stage-start checkpoint + options + autoplayer tests**, not
  Left's branching save, for the first slice. Add Middle's world-boundary
  checkpoint only if stage-start save needs a simpler interim.
- **Story:** Right's interlude/AAR/archive structure with Left's Dispatch
  ticker as the delivery texture; strict budgets from Middle/Right.
- **Presentation:** Right's 4:3 3× + DOM rails, plus Left's hybrid-cadence
  option for W2 only if the prototype survives. Use 10 Hz for interlude/report
  panels at most.

### What not to do yet

- Do not build all 12 Orbital Defense stages before the World 2 pipeline is
  proven. Every lens has a cut order; use it.
- Do not add L/R or rebuild the protocol.
- Do not standardize 10 Hz as a platform render default.
- Do not adopt Left's branching map/rewind or Right's full archive/ratings
  apparatus in the first slice; both are phase-2 features.
- Do not blend all three World 2 concepts into an unfocused kitchen sink. Pick
  one production W2 after the timeboxed cadence prototype.

---

## 7. Experiment assessment

**Did the lenses produce meaningful divergence?** Yes.
- Middle delivered a clean, implementable baseline that exposed the minimum
  contract surface (profile X, render alpha, world-boundary checkpoint).
- Right produced the missing engineering discipline: schema, checkpoints,
  autoplayer testing, accessibility, and the mobile-pad X/Y gap.
- Left produced the only genuinely new gameplay experiences (10 Hz enemy
  world, fill-gauge boss, order-free middle worlds) and surfaced a cheap
  zero-engine prototype path.

**Main caution:** Right and left are much longer than middle; future trials
should enforce a tighter word cap or require a 1-page executive summary at the
top of each artifact. Also, all three kept crisp integer-scaled sprites rather
than testing true smoothed 720p vector/illustrated art — if "smoothing" meant
more than interpolated 30 Hz motion, Trial 02 should include an art-direction
reference or a dedicated visual-style option.
