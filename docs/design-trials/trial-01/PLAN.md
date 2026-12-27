# Retro Arcade Design Trial 01 — Plan

**Date:** 2026-12-26
**Facilitator:** PM agent
**Status:** Complete — see `SYNTHESIS.md` and `NEXT-UP.md`

## Purpose

Test whether three deliberately different framing lenses produce meaningfully
different, useful proposals for expanding a three-stage Retro Arcade cartridge
into a larger SNES-era-style campaign.

This is a **design experiment**, not an implementation task. No game code is
changed in Trial 01.

## Experiment design

- **Three parallel, read-only sub-agents**, one per lens.
- **Same target game, same context, same constraints, same output template.**
  The framing lens is the only deliberately varied input.
- Each agent writes its proposal to its own durable markdown artifact under
  `docs/design-trials/trial-01/` and returns a short confirmation/summary.
- The PM agent then writes a synthesis and next-up TLDR from the three artifacts.

### Target game for Trial 01

**LDL-003 Orbital Defense** (`arcade/games/ldl-003.js`).

Why this cartridge:
- It is a representative action/campaign game rather than an edge case.
- It already has three named stages (Dock Ring, Relay Belt, Core Reactor) and a
  final boss (the Cinder Carrier), making the "current 3 levels become World 1"
  migration directly testable.
- Its existing pickups, formation enemies, divers, cruisers, boss, swarm,
  asteroids, and laser hazards give the lenses real material to extend.
- It exercises the new possibilities raised in discussion: 4–6 buttons and a
  720p / 30 Hz (optionally 10 Hz stylized) presentation.

Follow-up trials can cover league/versus and puzzle/trial archetypes (for
example Pulse Court and Gravity Foundry) once this first round is evaluated.

### Relaxed platform constraints for the proposals

These supersede the older Wave 2 D-pad + A/B-only, 320×240, crisp-pixel rules
for the purposes of this design exploration:

- **Controls:** D-pad + A/B remain the universal binary baseline and are expected
  to cover core play. Up to four face buttons (A/B/X/Y) are available and may be
  used when the design earns it. Six buttons (adding L/R) may be proposed with
  justification and an explicit note about protocol/controller cost. Extra
  buttons should be introduced progressively, not dumped on the player in stage 1.
- **Presentation:** explore 720p visuals with **30 Hz rendering** as the default
  modern-retro cadence and **10 Hz with smoothing** as an optional deliberate
  stylized cadence (e.g., stop-motion, storybook, animated illustration).
- **Simulation:** logic/input should remain responsive and deterministic
  (60 Hz fixed simulation is still the reference); render cadence is decoupled
  from simulation. Proposals should say how they would handle interpolation,
  smoothing, and readability.
- **Retained Retro Arcade rules:** original names/art/rules, no copied
  characters or trademarks, deterministic seeded runs, cartridges remain pure
  modules (no DOM/network/timers), shell owns storage/pause/Home/result overlays.
  Existing pause, reconnect gating, continue, and retry expectations still apply.

### Planning assumptions

- The existing three levels are **World 1** unless the lens makes a strong case
  for restructuring.
- Target campaign shape for this exploration: **4 worlds × 3 stages** (12 stages),
  with stage 1 establishing the world, stage 2 complicating it / introducing a
  mini-boss, rival, or first encounter with a named threat, and stage 3 providing
  the climax (boss / set-piece / mastery test), reward, and story transition.
- Not every later Retro Arcade game must use this template; this trial focuses on
  whether and how it fits Orbital Defense.

## The three lenses

### 1. Middle of the bell curve — typical pitch
**File:** `docs/design-trials/trial-01/lens-middle.md`

Produce the competent, consensus-shaped pitch a strong team would most likely
land on: proven genre patterns, familiar escalation, balanced scope, low-risk
progression. This is the control group / baseline default answer. Avoid novelty
for its own sake; do not try to be quirky.

### 2. Right side — technical / enterprise-grade / academic
**File:** `docs/design-trials/trial-01/lens-right.md`

Approach this like a government/education/nonprofit digital product with
enterprise discipline: explicit architecture, measurable outcomes,
accessibility, maintainability, testability, content/data standards, backward
compatibility, deterministic campaign state, risk management, evidence-based
level/pacing rationale, and phased rollout. Favor rigor and proven methods over
novelty. Keep any new contract/engine surface justified by the vertical slice.

### 3. Left side — creative / wonky / convention-questioning
**File:** `docs/design-trials/trial-01/lens-left.md`

Deliberately question the template and conventions. Explore unexpected
mechanics, narrative devices, world structures, control uses, and visual
cadences — while remaining implementable under the Retro Arcade constraints.
Be surprising and playful, but include honest feasibility notes and at least one
idea that can survive in a small cartridge.

## Shared required output template

Each artifact must include these sections so the proposals can be compared:

1. **Campaign overview** — four worlds × three stages, names and themes.
2. **World 1 migration** — what happens to Dock Ring, Relay Belt, and Core
   Reactor / Cinder Carrier.
3. **Vertical slice of one new world** — stages 2-1, 2-2, 2-3 described in
   enough detail to imagine playing them.
4. **Boss / rival / encounter design** — mechanics, phases/patterns, how they
   use the available verbs and buttons.
5. **Reward & progression** — what carries forward and why it matters.
6. **Story delivery** — where beats live, length, skippability.
7. **Buttons and controls** — button use per world, progressive unlocks,
   controller/profile implications.
8. **Visual direction and cadence** — 720p art direction, 30 Hz vs 10 Hz,
   smoothing/interpolation choices, UI/readability.
9. **New content budget** — enemies, hazards, art/palette reuse, bosses.
10. **Engine / shell / contract changes** — minimal set, persistence/progress,
    save/continue, tests.
11. **Risk & cuts** — what breaks first, what to drop to ship.
12. **Signature idea** — the one contribution this lens uniquely makes.

## Evaluation rubric (PM synthesis)

Score/compare each proposal on:

- Template fit for Orbital Defense (is 4×3 natural or forced?)
- Mechanical depth (new rules/verbs vs palette swaps)
- Encounter/boss quality (patterns, phases, readable use of D-pad + buttons)
- Story integration (SNES-era depth without interrupting arcade flow)
- Reuse and cost (art/code per world)
- Contract compatibility and testability
- Presentation/cadence feasibility (720p, 30/10 Hz, smoothing, UI)
- Distinctiveness and player memorability

Synthesis must identify:
- **Convergences** — likely table stakes.
- **Divergences** — real decisions to resolve.
- **Cheap gems** from the left lens.
- **Architecture/process recommendations** from the right lens.
- **Scope/pacing baseline** from the middle lens.
- A recommended next step (pilot world / spec / code slice or another trial).

## Durable artifacts

- `docs/design-trials/trial-01/PLAN.md` (this file)
- `docs/design-trials/trial-01/lens-middle.md`
- `docs/design-trials/trial-01/lens-right.md`
- `docs/design-trials/trial-01/lens-left.md`
- `docs/design-trials/trial-01/SYNTHESIS.md`
- `docs/design-trials/trial-01/NEXT-UP.md`
