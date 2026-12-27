# Trial 01 — Next Up (TLDR)

**Experiment:** 3 lenses × LDL-003 Orbital Defense → 12-stage campaign.
**Result:** strong divergence, clear hybrid path.

## Key takeaways

- **All three agree:** existing 3 levels become World 1; D-pad + A always
  clears the game; one new verb per world (B→X→Y, no L/R); 4×3 = establish /
  complicate (rival or mini-boss) / climax + reward + story; keep 60 Hz
  deterministic sim and 30 Hz interpolated render; story is short, skippable,
  in-canvas; shell needs campaign save + render alpha + profile X/Y; mobile pad
  currently lacks X/Y.
- **Where they split:** World 2 concept (Slag Belt / Kestrel escort / Clockglass
  10 Hz time world), linear vs branching map, conventional bosses vs rule-
  inverting bosses, world-boundary vs stage-start checkpoints, 16:9 vs 4:3.

## TLDR of each lens

- **Middle (safe baseline):** linear Pursuit campaign; B = Aegis Pulse charges,
  X = module swap; conventional multi-part bosses; world-boundary checkpoint;
  640×360→720p; lowest risk, lowest novelty.
- **Right (enterprise/academic):** "Helios Mandate" phases HOLD/EVACUATE/
  RECLAIM/DETER; escort tenders + B Ward, X Focus, Y Surge; phase-table bosses
  and rivals; validated `STAGE_DEFS`, per-stage seeds, stage-start versioned
  checkpoints, ratings/options/archive, A-only autoplayer tests; 4:3 3× + DOM
  side rails. Best architecture and test plan.
- **Left (creative/wonky):** "Clockglass Campaign"; W1 → {W2 Clockglass Shoal,
  W3 Tether Loom in either order} → W4 Blueprint; B Wind (10 Hz enemy world vs
  fluid player), X Anchor, Y Rewind; fill-gauge boss instead of damage boss;
  Field Amendments; Dispatch ticker; 960×720. Highest novelty and best cheap
  prototype.

## Recommended next steps (in order)

1. **Write Wave 3 Arcade Contract additions** (small):
   - progressive buttons: profile metadata for A/B/X/Y, labels/hints; keep
     A/B universal; document no L/R for now;
   - optional `render(ctx, alpha)` / `renderHz: 30` and 4:3 960×720 shell frame
     + optional DOM side rails;
   - campaign checkpoint API (`getCheckpoint` / `restoreCheckpoint` or
     equivalent), versioned storage envelope, stage-start Continue, retry
     current stage;
   - update test expectations (`levels: 12`, profile buttons, mobile pad).

2. **Fix the verified touch gap:** add X/Y (and any needed) buttons to
   `arcade/mobile-pad.js` for profiles that list them, or explicitly guarantee
   A+B-only clearability in tests until parity ships.

3. **Timeboxed prototype (highest value, smallest code):** implement Left's
   **Clockglass 10 Hz enemy-world beat + B Wind** as a W2-1-only experiment in
   `ldl-003` (or a scratch branch) using current engine + a temporary 30 Hz
   interpolated render. Success criteria: readable telegraphs at TV distance,
   deterministic replay hash, no tunneling collisions, playable with A/B,
   clear "the world is stop-motion; I am fluid" feel. If it fails, fall back to
   Middle/Right W2 with no loss.

4. **Orbital Defense production slice (World 2)** — recommended hybrid:
   - Right's `STAGE_DEFS` schema, derived seeds, stage-start checkpoints,
     options/accessibility, autoplayer tests, 4:3 3× + DOM rails;
   - Right's Kestrel escort objective as production W2 default, or Left's
     Clockglass if the prototype wins the playtest;
   - Middle's simple B economy / world-boundary checkpoint as fallback;
   - Left's dispatch ticker, fill-gauge boss idea (for a later boss), and cheap
     gems applied selectively;
   - defer branching map, Y Rewind, archive/ratings, and full 12-stage build
     until the World 2 slice passes its gates.

5. **Then decide on Trial 02** for a different archetype (e.g., Pulse Court
   league and Gravity Foundry puzzle) using refined lens briefs with tighter
   length caps and an explicit art-direction reference for "720p smoothed."

## Decision gates before expanding to all 20 cartridges

- World 2 slice passes: deterministic replay, A-only clearability, checkpoint
  round-trip, mobile/pad parity, pause/reconnect/Home regression tests.
- Playtest feel: 30 Hz interpolation accepted; 10 Hz hybrid either promoted
  with evidence or rejected; escort fairness (if chosen) meets target.
- Render pipeline stable at 960×720 without breaking existing 320×240
  cartridges.
- Story timing budgets and skip behavior verified.
