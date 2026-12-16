---
description: final state of drop-start-calls — the program interface lists held host externs once, no per-start calls; what is deleted and what stays
status: active
last_updated: 2026-12-16
---
# Design: drop per-start calls

## Meaning

A start may call any host extern the program holds. The interface states those once, as its
`externs` (each with key, types, schemas, annotations, location), which a host diffs per release to
see an app's reach. A start (`InterfaceStart`) carries key, mark, async, parameters, result and
location; no extern list. `interfaceFormat` keeps its version (no programs exist).

## Deleted

- `definition/analysis/reach/calls.ts` (`calledExterns`, `calledHostExterns`, the called-set
  fixpoint), `disposers.ts`, their tests `calls.test.ts` and `calls-runs.test.ts` (the run-vs-set
  property), and the corpus sweep's `calls` row (`test/sweep/checks/calls.ts`, its registration, and
  `externsCalledOf` in `test/sweep/swept.ts` if nothing else reads it).
- The extern parameter's `invoked` flag: its schema field (`definition/tables/functions.ts`), its
  writer (`compiler/lowering/entry-kinds.ts`), the folding comment that mentions it. Definition
  format: version 24 was made by the reverted commit alone (the same day, no persisted v24
  Definition anywhere), so the format returns to version 23's schema and number, and
  `docs/arch/definition.md` drops the v24 history line rather than gaining a v25 one.
- Whatever only the deleted code used, found by knip and by reading: exports of
  `reach/nodes.ts` (and the module itself folded into `reached.test-kit.ts` if that is its only
  reader), the `naming` flag on a found reference (`definition/references.ts`) if only the deleted
  analysis read it. The `naming` renumbering that renames instances stays if anything uses it.

## Kept

- `heldHostExterns` (the host externs a Definition holds), which `compiler/lowering/lower.ts` feeds
  to `describedInterface` to list `externs`. It moves to a home of its own, beside the Definition's
  other whole-table facts, since `calls.ts` goes.
- `reachedFromStarts` (`reach/reached.test-kit.ts`): the sweeps' and benches' oracle of what a build
  narrowed to its starts ships. Its banner stops pointing at `calls.ts`.

## Docs

- Spec §17.3 (`docs/spec/17-programs-and-the-host/03-host-interface.md`): the `--interface`
  sentence drops "the host's externs it may call at any depth (`calls`)…"; it states that a start
  may call any host extern the module holds, listed once.
- `docs/arch/boundary.md` "Program interface": drop the per-start calls clause.
- `docs/arch/definition.md`: the extern entry paragraph drops `invoked`; the version history drops
  its v24 line and the description says v23.
- `docs/reuse/lowering-and-ir.md`: the `calledExterns` line becomes `heldHostExterns` at its new home.
- `docs/proposals/done/28-expressive-trees.md` item 5 is marked superseded by this task (on main).
