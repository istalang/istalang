---
description: plan for the familiar-forms proposal — nine batches of work in four waves, small changes first; read before starting or reviewing a familiar-forms batch
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [plan, proposal-6, familiar-forms]
---

# Familiar forms — plan

The proposal is `docs/proposals/6-familiar-forms.md`. Questions it leaves open are in
`decisions.md`. Implementation notes for developers are in `research.md`, and the research
agents' full reports are in `research-raw/`.

## Batches

Batches in the same wave run at the same time. Sizes count changed lines, tests and spec text
included, so a mechanical rename counts as much as new logic.

**Wave 1**
- **Batch 1, quick wins (9 changes, about 1.2k lines).** Two developers in parallel.
  - Standard library:
    - slices clamp at the end;
    - rounding goes half away from zero;
    - `for i in 3..:` counts up;
    - `none` prints as `None`.
  - Compiler:
    - `?` on optionals;
    - enum values in top-level constants;
    - a `case` pattern can't bind over a constant;
    - escapes `\r`, `\0` and `\xNN`;
    - the `@Warn` annotation, `xs.unique()` and `m.set(k, v)`.
- **Batch 2, operator names (about 0.9k lines, about 500 of them mechanical renames).**
  - The rename `add` → `op_add` and friends, which is mechanical.
  - Then `%` truncates, `//` goes, and `math.div`, `math.floorDiv` and `math.mod` arrive.
- **Batch 3, trailing lambdas (about 2.2k lines).**
  - First named tuples: `(x: Int, y: Int)`, read as `t.x` or `t.0`, with `Fn<(it: T,), U, M>`
    naming a callback's parameters.
  - `g expr` takes any expression, and every call in it is deferred.
  - `g { … }` and `g(args) { … }`.
  - The short form `M fn(it: T) -> U` takes names and a mark, and a trailing lambda reads the
    names its expected type gives.
  - A use that hides a name from outside is an error.
  - The std names its callbacks' parameters, and `reduce` gains an overload taking the initial
    value first.
  - The spec says what a function's parameters are: always one tuple, ordered, its items maybe
    named. A call's syntax only builds that tuple: by position, by name, from defaults, rests and
    spreads, a deferred call or a trailing lambda. A named rest is one struct item in it. Names
    never decide whether a tuple fits, and they decide a call only where a declaration is in
    hand. The functions chapter and the tuples chapter (`docs/spec/06-functions/`,
    `docs/spec/04-types/05-tuples.md`) state this once, and other chapters point there.

**Wave 2**
- **Batch 4, narrowing (about 1.5k lines).** `x is not P`, a name read with the narrowed type after
  a test, then reading a variant's fields after testing it.
- **Batch 5, lifetimes (about 1.2k lines added, 1.1k deleted, 500 lines of `.ista` migrated).**
  - `holder()`, `onExit` and `start` replace `hold let`, `hold(name)`, block labels and `defer`.
  - `_ =` discards.
  - A struct can be called through `op_call`.
  - Needs batch 2, for the `op_` names, and batch 3, for `hold onExit { … }`.
- **Batch 6, fields (about 0.8k lines).** `_` fields private to their module; JSON decoding fills
  defaults.

**Wave 3**
- **Batch 7, literal types (about 1.25k lines).**
  - `const s = "draft"` keeps the type `"draft"`.
  - Then an integer literal or constant fits where a `Float` or `Decimal` is expected.
  - Needs batch 4, which edits the same name reads.
- **Batch 8, home modules and literals (about 2.5k lines, almost all new logic and its tests).**
  - `export … from`.
  - `String`, `Int` and `Float` declared in `strings` and `math`, so `s.trim()` needs no import.
  - A line starting with an operator inside brackets.
  - `"""…"""` as a string.
  - Then `/regex/` literals.

**Wave 4**
- **Batch 9, aliases (about 1.1k lines).**
  - `@AliasFor`, with `xs.any(f)` calling `some`.
  - `ista fmt` and the editor rewrite each alias to its target.
  - Waits for batch 8, since aliases live in the same module as their targets.

## How each batch runs

- One developer in its own worktree.
- One independent reviewer.
- A tester for batches that change behaviour (all but the rename).
- Each batch:
  - updates the spec chapters it changes;
  - tests every row of the proposal's behaviour table that it covers;
  - ends with `npm run verify` green.
- A batch merges itself once its reviewer and tester approve.
