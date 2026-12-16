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
   modules holds is a start, at the instance written there (`open<Home>`). The walk is the one
   `--const` uses. Unlike `--const`, which reports such a function and fails the build, a whole build
   skips one a host can't start, silently.

`--const` and `--start` keep their own rules. `--start` still prunes the build, while rule 1 adds the
`keyOf` targets that the named starts reach.

## Contracts

- **One home for a build's starts.** The list of starts (`lowerProgram`'s `listed`) holds every start
  the Definition has, the `keyOf` targets included. The interface (`--interface`) describes it, so a
  start rule 1 adds has a key, schemas and `calls` like any other start.
- **Settling the starts.** Listing a start can reach new code, and that code can hold a new `keyOf`
  target. Lowering keeps listing until no new target appears. It reports nothing, as before.
- **Recognizing `keyOf`.** Lowering identifies the call by the std declaration `runtime.keyOf`, as a
  well-known name. It does not match on spelling, and it does not touch the `_keyOf` extern.
- **Runtime unchanged.** `_keyOf` still reads the Definition's starts table by entry
  (docs/arch/definition.md, Starts). Only which starts the table holds changes.

## Repro outcome

- `ista build pg.ista --interface i.json --const home` lists `open</pkg/pg.Home>(String)` and
  `/pkg/pg.Home.render(...)`. Starting `open<Home>` with `"Sara"` gives
  `{"props":{"name":"Sara"},"render":"/pkg/pg.Home.render(/pkg/pg.Home, /pkg/pg.HomeState)"}`.
- A whole build lists `Home.render`, `open</pkg/pg.Home>(String)` and `main`, and `main` finishes the
  same way.
