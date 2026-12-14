---
description: plan for shrinking the emitted JS in the compiler — plain values owning nothing, one optimizer pass over the Definition, structured control flow in codegen; process, phases, acceptance — read before forking or examining a js-minify phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-14
last_updated: 2026-12-14
tags: [plan, optimizer, codegen, release, bundle-size]
---

# JS minify — plan

Target shape: `design.md`. Evidence: `research/ir-level.md` (measured before visible-copies P7a/P7b
narrowed catches and built nodes held; its per-optimization numbers are indicative, not
acceptance). swc stays the release minifier as it is; gzip/brotli is out of scope.

Base, main `1dc605941`, release build: supplier module 524,648 B (brotli 59,370), code 286,375;
order module 241,481 B (brotli 36,431), code 147,187.

## Process

P1 → P2, and P3 in parallel with both. visible-copies already landed the shared dataflow
(`definition/analysis/`) and the effects table with `mayPanic`, so no structural phase precedes.
P1 first because it deletes cases: once plain registers own nothing, the pass never reasons about
them. The pass takes over rules from lowering and codegen; each phase deletes what it takes over.
Lifetimes are sensitive (a wrong release leaks or double-frees), so every phase gets review and QA,
and the merge review is mandatory (parallel branches).

Shared files (design.md § Ownership): P3 owned `codegen/entry.ts`'s printing and `codegen/control/` (the
edge seam `edges.ts`); P1 and P2 touch codegen only in `instructions/holders.ts` and the `EntryScope` fields
they retire. Each phase lowers `src/live/release-size.test.ts`'s supplier limits to its own
measured size (rounded up to the next 1,000 bytes) and reports supplier and order release code,
raw and brotli, against its base; the tech-lead re-measures and sets the limits after each merge.

## P1 · Plain values own nothing

A register whose type's lifetime is `plain` owns nothing: the verifier's `owningIn` excludes it,
and lowering writes no `letGo`, `releasing` entry or `hold` for it. Codegen's plain let-go and
hold filtering (`holders.ts`, `lifetimeOf` → `plain`) goes; its plain copy as a bare assignment
stays, as printing.
- The verifier accepts code that never releases a plain register and refuses none of today's
  valid programs; its mutant tests cover a plain register read after a move.
- No `letGo`/`releasing`/`hold` in any Definition names a plain register (a sweep asserts it).
- Codegen holds no plain filtering but the copy spelling; every suite stays green.

## P2 · Optimizer pass

`optimize(Definition) → Definition` in `compiler/optimizer/`, run by `compile.ts` after every
lowering entry (`lower`, `lowerStarts`, `lowerTests`), before the Definition is hashed: exact
releases, coalescing, dead code, jump threading and compaction (design.md § The pass), every edit
through `definition/`'s code-editing primitive. It becomes the one home of two rules, each
deleted from where it lives now: exact releases (codegen's `emptyBefore` filter on let-gos;
codegen keeps `emptyBefore`/`mayOwning` for catch and clears only) and jumps to the next
instruction (lowering's `writer.ts` `goTo`/`leave`, `written-code.ts` `withoutJumpsToNext`). It
compacts the registers its own edits free; lowering's `DroppedCode.registersLeft` stays, as
lowering's rule that dropped code declares none of its registers, which folding compares
instances by before the pass runs (design.md § The pass; folding after optimizing is a todo
proposal).
- Every optimized Definition passes the verifier with 0 issues on the corpus, std and FormBuilder.
- `compile.test-kit.ts` builds through `optimize`, so every behaviour test runs what ships; an
  equivalence sweep (`*.sweep.test.ts`, the one place running unoptimized code) runs every corpus
  and std test program both ways: same outputs, panics, traces and disposal order.
- `optimize` is idempotent and deterministic (a shuffled function order gives the same Definition).
- The code-editing primitive's tests: generated deletions and renumberings keep labels, spans and
  `parkedAt` labels pointing at the same instructions.
- Each of the two rules is gone from lowering and codegen, named per rule in the report;
  lowering keeps no optimizing rewrite but `LastUseMoves` (a visible-copies semantic).
- Supplier and order release code shrink against P1.

## P3 · Structured control flow

Codegen prints a code entry whose CFG is reducible as nested blocks, `if`/`else` and loops with
labeled `break`/`continue`; frame entries and irreducible CFGs keep `for (;;) switch (pc)`. Every
control printer writes an edge through one seam (design.md § Codegen's control flow).
`foundation/structures/graphs/` gains generic `reversePostorder`, `dominatorsOf` and `loopsOf`;
`definition/analysis/cfg.ts` adapts them to `successorsOf`; lowering's `flow/layout.ts` drops its
own `postorder` and `dominatedBy` for them. Debug information keeps one line per instruction.
Closes tracker P70.
- No non-frame entry with a reducible CFG prints a `switch (pc)` (a sweep over corpus, std and
  FormBuilder asserts it).
- Dominators and loops agree with a naive reference on generated graphs (fast-check), irreducible
  ones included.
- On generated CFGs, the structured print and the switch print visit the same instruction
  sequence for every branch decision.
- No control printer knows which form it prints in; `layout.ts` keeps no graph algorithm of its own.
- Traces, `waitingAt()` and every golden and trace test stay green.
- Release code shrinks against the base.

## P4 · One borrow walker

Structural, added after P2 at the human's request (P2 review's debt). Lowering's
`last-use-moves.ts` walks borrow chains on its own (`#borrowsOf`, over code being written, before a
`CodeFunction` exists), beside `definition/analysis/borrows.ts` (`borrowSources`, `ownersOf`), which
the verifiers and the optimizer read. One walker remains: `borrows.ts` takes the narrowest input
both callers have (the instructions and register entries written so far, not a `CodeFunction`),
and `LastUseMoves` calls it.
- `last-use-moves.ts` keeps no borrow-chain walk of its own.
- Every Definition on the corpus, std and FormBuilder is byte-identical to P2's (the `stdReuse`
  hashes and a corpus hash comparison show it).

## P5 · Merge review fixes

Structural, from the merge review (the human: fix all). A register's class has one home: a
`registerClassOf` in `definition/analysis/forward.ts` gives `owning`, `borrowed`, `transient` or
`plain`; `owningIn` is `class === 'owning'`, the verifier dispatches on the class, codegen's
`holders.ts` drops `lifetime()`'s reconstruction, and lowering passes its transients through the
same seam. "A conditional write writes only on its jump" gets one home beside `effectOf` (the
optimizer's entry facts and the assignment verifier call it). Every open line of `debts.md` is paid.
- No consumer reconstructs a register's class by elimination; one function answers it.
- The going-on writes of a conditional write are computed in one place.
- Every `debts.md` line is ticked.
- Every Definition and emitted module on the corpus, std and FormBuilder is byte-identical to P4's.

## Out of scope (todo proposals)

- Nullary-variant constants (dropped: brotli grows, research §2).
- Retiring `LastUseMoves` into the pass.
- Folding after optimizing: dropped by the human after research (`research/folding-after-optimize.md`): nothing folds differently, at about +5% compile time and an optimizer seam into lowering; `registersLeft` stays lowering's.
- The handed-argument block spelling (`{ const h0 = rX; … }`, about −1K).
