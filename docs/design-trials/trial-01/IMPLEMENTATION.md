# Trial 01 Implementation Progress — Wave 3 Fan-Out

**Date:** 2026-12-26

## What shipped in this pass

### Platform foundation (PM/shell)

- **Wave 3 contract** added to `docs/arcade-contract.md`: 6-stage campaign
  slices aiming at 4x3 worlds, A/B baseline + progressive X/Y, optional
  checkpoints, 720p-class 4:3 rendering, 30 Hz render cadence via
  `render(ctx, alpha)`, and 10 Hz restrictions.
- **Campaign checkpoints**:
  - `arcade/storage.js`: versioned per-game checkpoint map under
    `lodalite.arcade.v1.campaign` (guarded, size-capped, sanitized).
  - `arcade/console.js`: passes saved checkpoints into
    `createGame({ seed, checkpoint })` and `reset(seed, { skipTitle, checkpoint })`;
    persists at stage changes, Home, page hide, and finish; clears on completed
    runs when the cartridge returns no checkpoint; result Retry restarts the
    saved stage.
  - Test hook snapshot exposes `world`, `stage`, `worldName`, `stageName`.
- **HUD**: displays `WORLD n-s` when world/stage metadata is present, otherwise
  the existing `LEVEL n/N`; stat label switches accordingly.
- **Render cadence**: profiles can opt into `presentation: { renderHz: 30 }`;
  shell gates `render()` to that cadence and passes interpolation alpha
  (`accumulator / FIXED_DT`). Existing 60 Hz cartridges are unchanged.
- **Mobile on-screen pad**: supports X/Y buttons when declared by a profile
  (labels, visibility, pointer bitmask, pressed state), alongside D-pad/A/B/START.
- **Profiles** (`shared/arcade-games.js`):
  - `ldl-001` Pulse Court: adds `X: Charge`, 30 Hz presentation.
  - `ldl-003` Orbital Defense: adds `B: Ward`, 30 Hz presentation.
  - `ldl-006` Marsh Crossing: adds `B: Ripple`, 30 Hz presentation.
  - `ldl-007` Gravity Foundry: adds `X: Swap`, 30 Hz presentation.
  - `ldl-008` Lantern Labyrinth: adds `B: Douse`, 30 Hz presentation.
  - `ldl-009` Star Swarm: adds `B: Sting`, 30 Hz presentation.
  - `ldl-019` Dust Circuit: adds `B: Clutch`, 30 Hz presentation.

### Campaign slice implementations (parallel agents)

Seven slices now ship in the first two fan-out batches. Each slice has 6
stages: World 1 (existing 3 levels preserved) + World 2 (3 new stages), with
checkpoint API, title Continue/New Run, and deterministic per-stage seeds.

**Batch 1 (four games):**

- **LDL-003 Orbital Defense — Kestrel Corridor**
  - 2-1 Kestrel Drift: escort tenders, Siphon latchers, safe B Ward tutorial.
  - 2-2 Tender Run: gate pillars, crossfire, rival the Assayer.
  - 2-3 Lockjaw: Cinder Breaker 3-phase boss (clamp, fan, overheat) + story
    transition.
  - B = Ward (0.22 s deflect, 1.4 s cooldown, buffered input). A-only clearable.

- **LDL-001 Pulse Court — Prism Circuit**
  - 2-1 Prism Gate vs Halo (safe X tutorial + prism pickup).
  - 2-2 Prism Rival vs Vesper (first-to-8, phase 2 at 5).
  - 2-3 Prism Crown vs Aurora (first-to-9, shield/overdrive phases, crown reward).
  - X = Charge (hold to fill; next return gets speed, gate aim assist, bonus).

- **LDL-007 Gravity Foundry — The Underforge**
  - 2-1 Deep Vein: X Swap, Prism Alloy wildcards, new piece shapes, seam
    pressure.
  - 2-2 Foreman's Duel: rival quota gauge / pressure duel vs Foreman Hest.
  - 2-3 Heart Forge: guardian quota trial + Warden's Temper reward + story.
  - X = Swap current piece with next (once per piece).

- **LDL-019 Dust Circuit — Copper Mesa Grand Prix**
  - 2-1 Mirage Mile: mesa theme, sand/puddles/oil/mud, B Clutch tutorial.
  - 2-2 Vulture Pass: rival duel vs Vulture.
  - 2-3 Copper Crown: championship vs Baron Slag, Vulture, Rasp + storm hazard.
  - B = Clutch (grip/air control/heat tradeoff; A-only viable).

**Batch 2 (three more games):**

- **LDL-008 Lantern Labyrinth — The Gloam Undercroft**
  - 2-1 Dusk Landing (safe B Douse tutorial, Dusk Veil pickup).
  - 2-2 Quill's Toll (rival Morrow Quill steals/snuffs beacons; Flare
    stuns/repels him).
  - 2-3 Eclipse Lectern (Gloam Curator guardian + beacon trial; Dawn Ember
    reward).
  - B = Douse (snuff lantern to slip past shadows; A Flare remains baseline).

- **LDL-006 Marsh Crossing — Thundermarsh**
  - 2-1 Tidebreak Landing (storm-tide shallows, surge/herons/pikes, B Ripple).
  - 2-2 Blackwing Toll (rival Old Blackwing heron mini-boss + storm bolts).
  - 2-3 Stormcrown Deep (Tidewarden Mireclaw 3-phase storm boss; Storm Lotus
    reward).
  - B = Ripple (parries nearby active hazard phases; D-pad-only path remains).

- **LDL-009 Star Swarm — Cryo Comb**
  - 2-1 Frost Drift (shard wasps, crystal orb-weavers, B Sting Burst tutorial).
  - 2-2 Shard Gallery (rival Rime Wing with aimed fans, shard rings, dives).
  - 2-3 Glass Queen (3-phase Cryo Matriarch boss; Cryo Crown reward).
  - B = Sting Burst (radial nearby shot/swarm clear; A-only remains).

### Wave 3.1 — Cycles + balance/feel feedback pass

Added `arcade/engine/progression.js` (`cycleTuning`, `normalizeCycle`,
`nextCycle`, `mixCycleSeed`) and a contract section for Cycles: enemy/objective
strength ×3 per cycle, pressure +25%/cycle, bonus potency/score ×2/cycle, HUD
`CYCLE n`, checkpoint/next-cycle rollover. Applied to five revised cartridges:

- **LDL-003 Orbital Defense:** layered W1 formations/waves + tougher bosses
  (W1 A-only proxy pacing ~44s → ~4.85 min), W2 timelines/HP extended, cycle
  scaling and bonus compounding.
- **LDL-001 Pulse Court:** gates replaced from wall-with-gap (~25% open) to
  small floating barrier segments (~92% open), updated collision/serve/CPU/
  Charge geometry; cycle CPU/barrier scaling and bonus compounding.
- **LDL-007 Gravity Foundry:** explicit connect-4/fill-row rules, ghost and
  pre-clear fuse highlights, clear callouts, special-cell tutorial cards;
  cycles scale quota/pressure/score and compound bonuses.
- **LDL-008 Lantern Labyrinth:** collision radius/corner assist/lane snapping
  and 120 ms input buffering fixed sticky corridors; cycles scale shadow/boss
  pressure and compound Flare/Douse/pickups.
- **LDL-009 Star Swarm:** armored/tougher enemies, expanded waves, return fire,
  denser dives and tougher bosses (W1 A-only proxy pacing ~75–87s → ~193–280s);
  cycle scaling and bonus compounding.

The remaining two campaign slices (Dust Circuit, Marsh Crossing) keep their
existing 6-stage behavior; Cycles can be applied to them in a follow-up pass.

### Wave 3.2 — Transition/story beats + alphabetical library

- Added Wave 3.2 contract: no instant "bampf" state transitions. Across all 7
  campaign slices:
  - life loss/crash shows explosion/wreckage/debris + cause callout/lives left,
  - final defeat holds an internal beat (~1.5–2.0s) before `state = "over"`,
  - stage/world clear cards hold ~2.0–4.0s with outcome/story info and delayed
    A/B skip,
  - campaign completion holds ~3.2–4.0s with epilogue/stats/next-cycle text
    before `state = "won"`.
- `/arcade/` All Games and Favorites now list cartridges alphabetically by
  title; Recently Played keeps newest-first order.

### Wave 3.3 — remaining 13 cartridges to campaign parity

The remaining 13 original 3-stage demos were upgraded concurrently to full
Wave 3/3.1/3.2 parity (6 stages / World 2 verb / Cycles / checkpoints /
transition beats): Crystal Cascade, Drift Sector, Circuit Crawler, Skyshield,
Garden Siege, Deep Excavation, Prism Hopper, Clocktower Climb, Sky Lancers,
Frontier Patrol, Fuse Factory, Midnight Courier, and Iron Outpost. All 20
cartridges now expose 2-world/6-stage campaign slices, 30 Hz presentation
metadata, checkpoints/Continue, Cycles, and death/clear/completion beats.

### Wave 3.4 — Worlds 3–4 (full 12-stage campaigns)

All 20 cartridges were expanded from 6 to **12 stages across 4 worlds** (4×3):
each adds World 3 and World 4 with distinct themes, a named rival/elite and
boss/climax + reward per world, a multi-phase final boss and campaign epilogue,
progressive mastery verbs (B/X/Y where declared), 12-stage Cycles/checkpoints,
and Wave 3.2 transition beats for every new stage/world. Profiles, docs, and
tests updated to 12 stages / 4 worlds.

### Wave 3.5 — Tiers, progress stars, hearts, and leaderboards

- **Tier model** (`arcade/engine/progression.js`): `TIERS` metadata
  (Easy/Medium/Pro+/Ascend), `tierForCycle`/tier key/label helpers,
  `emptyProgress`/`normalizeProgress`, unlock helpers (`isTierUnlocked`,
  `unlockedTierKeys`), `ascendStartCycle` (`max(4, highestAscend + 1)` capped
  99), `recordTierClear` and `recordTierBest` (pure, frozen, JSON-safe).
- **Progress persistence** (`arcade/storage.js`): `lodalite.arcade.v1.progress`
  map gameId->progress with valid-id filtering, normalization, 64 KB guard,
  and legacy campaign-checkpoint migration (checkpoint cycle N => cycles 1..N-1
  cleared; cycles >=4 set `highestAscend = cycle - 1`). Added
  `lodalite.arcade.v1.playerName` (default `PLAYER`, 1..16 uppercase alnum).
  Campaign/favorites/recent/best APIs unchanged.
- **Shell** (`arcade/console.js`): passes `progress` into
  `createGame`/`reset`/retry; on `"won"` records the tier clear + per-tier best
  score/time for the final cycle, persists progress, refreshes library stars,
  and best-effort POSTs `/api/leaderboard` (never on `"over"`). Snapshots expose
  `cycle`, `tier`/`tierKey`/`tierLabel`, `progress`; public state/hook expose
  library star maps and `getProgress`/leaderboard/player-name helpers.
- **Library** (`arcade/library.js`, `arcade/index.html`, `arcade/style.css`):
  favorite button is now a heart (`♡`/`♥`) with unchanged behavior/aria labels;
  tiles show 3 progress stars (Easy/Medium/Pro+) and an Ascend badge (`∞ N`).
  Added a **Leaderboard** modal with local records (total stars X/60,
  per-game stars/Ascend/best-by-tier) and online top 20
  (`GET /api/leaderboard?limit=20`, optional game/tier filters) with offline
  fallback, refresh, and persisted player-name input. Library state includes
  `starsByGame`, `ascendByGame`, `totalStars`, `maxStars`. All/Favorites/Recent
  tabs and alphabetical ordering unchanged.
- **Contract/docs/tests**: Wave 3.5 section in `docs/arcade-contract.md`;
  added `tests/e2e/arcade-tiers.test.mjs` (tier helpers, unlock/Ascend,
  normalization, storage migration, player-name sanitize, legacy APIs). Updated
  favorite-icon assertions in `tests/e2e/arcade.test.mjs`.

### Tests & verification

- Updated Wave 2 node contract test to allow X/Y gameplay reads (still forbids
  shell-owned START/SELECT/Home).
- Added `tests/e2e/arcade-wave3.test.mjs` (Node): profiles/metadata, 6-stage
  structure, checkpoint round-trip/restore/invalid safety, determinism, render
  purity.
- Updated `tests/e2e/arcade.test.mjs` for world-stage HUD chips, new profile
  labels/prompt counts, mobile pad X/Y, and added a real checkpoint persistence
  e2e test (advance -> localStorage -> reload -> Continue at saved stage).
- Verified targeted e2e tests: wave2 level chip, native touch detection, all-20
  mobile profiles, Gravity Foundry result lifecycle, Dust Circuit reconnect,
  launch tip, native mobile lifecycle, and wave3 checkpoint persistence.
- Batch 1 full `e2e/arcade.test.mjs` passed 26/26. Batch 2 integration reruns
  the full suite after profile/test updates for the three new slices.

## Follow-ups

- Art/interpolation: campaign slices accept `alpha` but still render discrete
  positions; add per-entity interpolation where 30 Hz judder is noticeable.
- Timeboxed **Clockglass 10 Hz enemy beat + B Wind** prototype (Trial 01
  left-lens signature) still not implemented.
- Worlds 3-4 (to reach 12 stages) and X/Y progressive verbs for Orbital Defense,
  Pulse Court, Gravity Foundry, Dust Circuit remain future work.
- Remaining 13 original 3-stage demos: Crystal Cascade, Drift Sector, Circuit
  Crawler, Skyshield, Garden Siege, Deep Excavation, Prism Hopper, Clocktower
  Climb, Sky Lancers, Frontier Patrol, Fuse Factory, Midnight Courier, Iron
  Outpost.
- Update Retro Arcade screenshots once the slices are accepted.
