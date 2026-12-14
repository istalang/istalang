---
description: whether instance folding can compare optimized entries (so lowering drops DroppedCode.registersLeft) — where folding runs and what it reads, what only lowering has, who reads instance identity before it, the layer change, and the measured gain (none on supplier, order, std tests) — read before planning fold-after-optimize
owner: js-minify
status: active
last_updated: 2026-12-14
---

# Folding after optimizing

Research by js-minify P2's implementer, at `f88632de2`, prompted by P2's deviation: lowering keeps
`DroppedCode.registersLeft` because folding compares instances' register tables before the
optimizer runs. No code changed; the measurements come from a throwaway prototype, reverted.

## Where folding runs and what it reads

- **Where:** `DefinitionTables.finish` (`src/compiler/lowering/tables/tables.ts`), the last step of
  lowering, in this order:
  1. `#functions.finished()` gives the entries, their spelled `keys` and their `nameParts`.
  2. `#std.offer(...)` lets the std's kept entries (`std/kept-entries.ts`) take what they keep,
     unfolded.
  3. `folded(unfolded, { keys, nameParts }, classesOf)` (`tables/folding/index.ts`).
  4. `orderedByKeys` numbers functions and types by key.
  `compile.ts` then runs `optimize` on the finished, folded Definition.
- **What it reads, beyond a Definition:**
  - `Unfolded` (`folding/unfolded.ts`): the tables as a Definition's, but code entries carry
    their own field-loop `items` (in no persisted schema), there are no dictionaries and no
    `functionKeys`, and every instance reference names an entry (`reference.kind === 'entry'`;
    folding turns them into instances with dictionaries).
  - `EntryNumbering`: each entry's spelled key (a string, which orders a class and keys
    `instancesOf`) and each family member's `NameParts` (`instances/instance-keys.ts`), which
    spell a shared entry's name with `_` where members differ. The Definition keeps neither: its
    `functionKeys` are numbers, its names finished strings.
  - `classesOf`: `foldClasses`, or `classesApart` under `{ fold: false }`. A class is `family` +
    `encodeJson([rest, items.length])` + `shapeOf`, where `shapeOf` is each register's
    `[representationOf(type), borrowed]` plus each instruction with its foldable operands blanked
    (`classes.ts`, `operands.ts`).
  - Types in lowering's order (`this.types.entries`), before `orderedByKeys` renumbers them.
- **Why `registersLeft` matters there:** `shapeOf` lists every register of the entry. A field loop
  run at run time drops its later passes' code (`DroppedCode.add`), and with it its registers
  (`registersLeft` renumbers the rest). Instances with different field counts drop different
  numbers of passes. They fold only if neither declares the dropped registers. Removing
  `registersLeft` alone broke 5 tests in `flow/field-loops/field-loops.test.ts` (P2, measured).

## Can folding be a Definition → Definition step after `optimize`?

Not as the Definition stands: folding needs four things only lowering has, none of which a
Definition carries:
- the spelled keys,
- `NameParts`,
- the code entries' `items`,
- entry-naming instance references.

Two shapes work:

**A. Optimize each entry inside `finish`, before `folded`** (recommended):
- **Change:** `functions.map(each => each.kind === 'code' ? optimizedEntry(each, types) : each)`
  between steps 2 and 3, with `optimizedEntry` (`compiler/optimizer/index.ts`, today private)
  exported.
- **What it needs:** the optimizer reads a code entry and the types alone, and an unfolded code
  entry is a `CodeFunction` plus `items`. `editedCode`/`withRegisters` spread the entry, so `items`
  survive.
- **What it deletes:** `registersLeft` (and the `register` parameter of `placedCode`), since
  compaction drops every register no code names, the dropped passes' among them.
- **`compile.ts`:** its `optimize` becomes redundant on what lowering gives. Folding only replaces
  operands with slot reads in code already optimized, and `optimize` is idempotent per entry. Drop
  it, or keep it as the single caller and have lowering call the optimizer through a seam (below).
- **Layers:** `compiler/lowering` would import `compiler/optimizer`, which imports only
  `definition`, so there is no cycle. To keep the coordinator owning the phase order, pass the
  per-entry optimizer into lowering as an option instead (`LoweringOptions.optimizeEntry`,
  composed in `compile.ts`), so lowering imports nothing of the optimizer. `{ fold: false }`
  already sets the precedent.
- **The equivalence sweep:** the `optimizing` row needs a lowering without it, an
  `optimizeEntry: undefined` / identity option, just as `folding.ts` uses `{ fold: false }`.

**B. Move folding and numbering by key out of lowering** into their own phase (`compiler/folding/`)
after the optimizer:
- **Change:** `lower` returns `{ unfolded, numbering }`; `compile.ts` runs optimize, then fold,
  then order by key.
- **What it needs:** a new contract for `Unfolded` + `EntryNumbering` between lowering and
  folding. `items` and entry-naming references become part of that contract, not of the
  Definition. `instance-keys.ts` `NameParts` moves to that contract too.
- **Verdict:** larger, and it changes nothing A doesn't. The std offer still has to happen in
  lowering, before folding.

## What reads instance identity before that point

- **Std kept entries:** offered in step 2, unfolded. Under A, the optimization runs after the offer,
  so kept entries stay unoptimized, and each program optimizes them again with its own types.
  `optimize` already memoizes by `types` then code, since a std entry object is reused across
  programs with different type tables. Optimizing before the offer would cache optimized entries;
  either is sound.
- **Entry keys and `functionKeys`:** spelled from instances, never from code: unaffected.
- **The `stdReuse` sweep row:** compares the optimized hash of a program lowered in another order
  over a fresh std lowering. It passed under the prototype (6 slices, 270 tests).
- **`lowering-order.test.ts`:** reads keys and the order lowering meets entries, not code shape.
- **Folding's own fixpoint:** `folded` loops until each carrying class reads its dictionary. That
  reads shared code after `foldedBy`, so it sees optimized code under A.

## Measured (prototype A, `registersLeft` removed, reverted)

| Build | Entries | Shared (`_`) | Dictionaries | Instructions | Release bytes |
|---|---|---|---|---|---|
| supplier, today | 752 | 243 | 1,456 | 11,793 | 475,270 |
| supplier, A | 752 | 243 | 1,456 | 11,793 | 475,270 |
| order, today | 387 | 167 | 511 | 6,405 | 211,644 |
| order, A | 387 | 167 | 511 | 6,405 | 211,644 |
| std test build (`src/stdlib`), today | 4,294 | 2,472 | 568 | 56,326 | — |
| std test build, A | 4,294 | 2,472 | 568 | 56,326 | — |

- **No change at all:** the release modules are byte-identical. Nothing extra folds and nothing
  stops folding. The gain is structural only: one home for register compaction, and
  `registersLeft` plus `placedCode`'s `register` parameter deleted.
- **Tests under the prototype:**
  - `src/compiler/lowering/flow/field-loops` and `src/compiler/lowering/tables` (folding
    included) passed, 60 tests;
  - the `stdReuse` sweep row passed on all slices.
- **Cost:** the optimizer runs on the unfolded entries, 2,244 of them on supplier before folding
  against 752 after, about 3×. Three compiles (order, supplier, std tests) took 27.2 s today and
  28.6 s under A, noisy, roughly +5%.

## Risk

`shapeOf` reads `representationOf`, which says `counted` for every counted type, whether or not it
may reach a disposable. The optimizer refuses to move or delete a release whose register may reach
a disposable (`EntryFacts.observable`). So two instances alike unoptimized could optimize apart, one
over a disposable type argument and one not, and stop folding. That didn't happen in the measured
builds. Should it matter, the class shape could read `reachesDisposable` beside the
representation, or the optimizer could take a class's most observable member's view. Neither is
needed today.

## Recommendation

A, with the per-entry optimizer passed into lowering as an option composed in `compile.ts`, so the
coordinator still owns the order, and `compile.ts`'s `optimize` dropped once lowering gives
optimized entries. It deletes `registersLeft` and costs about 5% compile time on these builds.
Nothing folds differently today.
