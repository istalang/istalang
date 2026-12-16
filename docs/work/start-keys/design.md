---
description: start-keys final state — which functions every build kind lists as starts (keyOf targets, constants' functions in whole builds); read before building or examining start-keys
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [starts, keyOf, build, lowering]
---

# Start keys: design

## Need

A host framework starts two kinds of entry by key, and one build must keep both:

- **A static reached by key through a type parameter.** Generic code calls `runtime.keyOf(V.render)`.
  At `draw<Home>` that is `Home.render`.
- **A generic instance named by a top-level constant**, as in `const home = Page{open: open<Home>}`.

Today a whole build misses `open<Home>`. A `--const home` build misses `Home.render`, so `keyOf` returns
`none` and the framework panics. Repro: muki's `pg.ista` (copy in `research/`).

## Rule (spec §17.3 "Building a program", §19.2 `runtime` row)

A build's starts are what it lists today, plus two kinds:

1. **`keyOf` targets, in every build kind** (whole, `--start`, `--const`, and the test program's). If
   lowering reaches `runtime.keyOf(f)` and `f` is known at compile time at the instance being lowered,
   `f` is a start, provided a host may start it.
   - Known at compile time means a named top-level function, or a static named directly or through a
     type parameter, with the instance it is at.
   - Code reached only from such a start counts too, because lowering reaches it.
   - A function a host can't start stays out, and its `keyOf` still gives `none`.
   - A function value known only at run time (a parameter, a field, a lambda) changes nothing: its key
     is found as today, among the starts the build lists.
2. **Constants' functions, in whole builds.** Each function a top-level constant of the program's own
   modules holds, anywhere in its value, is a start, at the instance written there (`open<Home>`).
   - The spec already states this ("a generic function is a start only at an instance a name or a
     constant gives"), so here the code catches up with it.
   - The spec amendment adds only that a whole build skips, silently, a function a host can't start.
     `--const` keeps reporting it.
   - Whether a function is found never depends on codecs. A part with a declared codec, or a union no
     codec tells apart, still has its functions found.

`--const` and `--start` keep their own rules. `--start` still prunes the build, while rule 1 adds the
`keyOf` targets that the named starts reach.

## Contracts

- **The tables own a build's starts.** `DefinitionTables` records each `Startable` it lists
  (`startIndex`/`listStart`).
  - The list of starts the interface describes, and the key clashes, are derived from those records
    after lowering. Nothing keeps a second list in step with them.
  - Clash detection therefore sees the starts rule 1 adds.
- **The worklist settles the starts.** Call lowering finds a `keyOf` target and lists it with
  `listStart`, inside the worklist. A start listed that way queues its entries like any other, so
  the worklist itself reaches every chain of targets, with no separate settling loop.
- **Recognizing `keyOf`.** `runtime.keyOf` gets a well-known name in `foundation/language/well-known/`,
  beside `jobFunctions`. Call lowering checks a closed callee against it and reads the argument's
  statically known function, if any.
  - It never matches on spelling.
  - The `_keyOf` extern is unchanged.
  - The check works at the call site, because only the call site has the argument. It can't follow the
    `delegate` precedent, which works at entry level.
- **One start set for a whole build.**
  - `startables()` (`starts.ts`) is the only place a whole build's start set is built, rule 2
    included.
  - `lowerProgram` and `lowerTests` share one step that lists starts and then lowers what they reach,
    so a future start rule is added once.
- **One way from a constant's code to its start.** The step from a `ConstantCode` to its `StartTarget`
  is pulled out of the `--const` JSON walk (`constant-export.ts`, `Walk.#startedBy`).
  - Rule 2 uses a walk that only collects functions, over `ConstantForm`, beside `typesIn`
    (`checker/surface/declared/constant-form.ts`).
  - The `--const` walk keeps its own descent, which writes JSON, and calls the same step.
- **A deterministic order.** `finish` sorts the starts table by key, so neither the table nor the
  interface shows the order entries were lowered in (`LoweringOptions.order`).
  `lowering-order.test.ts`'s program gains a `keyOf` target.
  - Rejected: keeping listing order and sorting only the added starts. That gives two ordering rules
    for one table.
- **The runtime is unchanged.** `_keyOf` still reads the Definition's starts table by entry
  (docs/arch/definition.md, Starts). Only which starts the table holds changes.

## Repro outcome

- `ista build pg.ista --interface i.json --const home` lists `open</pkg/pg.Home>(String)` and
  `/pkg/pg.Home.render(...)`. Starting `open<Home>` with `"Sara"` gives
  `{"props":{"name":"Sara"},"render":"/pkg/pg.Home.render(/pkg/pg.Home, /pkg/pg.HomeState)"}`.
- A whole build lists `Home.render`, `open</pkg/pg.Home>(String)` and `main`, and `main` finishes the
  same way.
