---
description: start-keys plan — process and the one phase that makes keyOf targets and constants' functions starts; read before forking or examining start-keys
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [plan, starts, keyOf]
---

# Start keys: plan

Requested by muki (ista-apps design); Arash approved the design defaults on 2026-12-16. The final state
is in `design.md`.

## Process

There is one phase. A fork implements it; one review and one QA pass examine it. There is no separate
merge review, because the phase review sees the whole merged diff.

**Why one phase:** both rules change one thing, the list of starts in `lowerProgram` and the interface
that describes it. Split in two, each half would study the same code to the same depth. The work
touches the start table every host reads, so it gets a review as well as QA.

**Review of this plan:** `rime` asked for one owner of the starts (the tables), one whole-build start
set, a walk that only collects functions, a deterministic order, the `keyOf` hook's place, and more
criteria. All are adopted in `design.md` § Contracts.

## P1 · keyOf targets and constants' functions as starts

**Scope**

The structural change comes first, in a commit of its own:

- the tables own the starts;
- `lowerProgram` and `lowerTests` share one step that lists starts and lowers what they reach;
- the shared step from a constant's code to its start, and the walk that collects a constant's
  functions.

Next, a bug fix the rules depend on: a build with two instances of one generic function as starts
crashes, `Unreachable: Function 3 folded away`. muki's repros are in `research/two*.ista`. Each
instance has to be a start of its own whether a constant, `--start` or `keyOf` lists it, folded
instances included. The fix belongs where folding and starts meet, not in one caller. The two rules
follow, in the order below.

- **Spec:** amend §17.3 "Building a program" and the §19.2 `runtime` row so they state rule 1, and that
  a whole build skips a constant's function a host can't start. Rule 2 itself is already in §17.3.
- **Lowering:**
  - Rule 1 in every build kind (whole, `--start`, `--const`, the test program), listed from call
    lowering inside the worklist.
  - Rule 2 inside `startables()`, through the walk that collects a constant's functions.
- **Tests:**
  - Conformance and lowering tests for both rules and their edges.
  - A slow-tier CLI test of muki's repro, built as `--const home` and as a whole build.
- **Docs:** the `lower` row of `architecture.md`, the `lowerStarts`/`lowerTests` line of
  `docs/reuse/lowering-and-ir.md`, and the banners of `constant-export.ts` and `starts.ts`.

**Acceptance criteria**

1. Repro, `--const home`: the interface lists `open</pkg/pg.Home>(String)` and `Home.render`. Starting
   `open<Home>` with `"Sara"` gives the JSON in `design.md`.
2. Repro, whole build: the starts include `main`, `Home.render` and `open</pkg/pg.Home>(String)`, and
   `main` gives the same JSON.
3. A `--start main` build whose `main` reaches `keyOf(X.f)` lists `X.f`, and `keyOf` gives its key.
4. A generic static reached by `keyOf` through a type parameter at two instantiations gives two starts,
   one per instance, with distinct keys.
5. `keyOf` on a named function a host can't start gives `none`, and the build succeeds without it.
6. `keyOf` on a function value known only at run time behaves exactly as before.
7. A whole build skips a constant's function that a host can't start and succeeds. A `--const` build
   of the same constant still fails, at the same place, with the same message.
8. A test program's `keyOf` gives the keys a whole build gives (rules 1 and 2).
9. Each added start appears in `--interface` with its key, schemas and `calls`.
10. A start added by rule 1 whose body reaches another `keyOf` target makes that target a start too.
11. The starts table and the interface are identical whatever `LoweringOptions.order` is, with a
    `keyOf` target in the program (`lowering-order.test.ts`).
12. A key clash involving a start added by rule 1 is reported as `clashingStarts`.
13. A whole build finds a function held inside a part that has a declared codec.
14. Each of muki's `research/two*.ista` repros builds, with `--const` and with `--start` naming both
    instances, and each instance starts and gives its own result.
15. `npm run verify` passes.
