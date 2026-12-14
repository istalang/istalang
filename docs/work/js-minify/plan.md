---
description: plan for shrinking the emitted JS in the compiler — one optimizer pass over the Definition, plain values owning nothing, structured control flow in codegen; process, phases, acceptance — read before forking or examining a js-minify phase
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
(`definition/analysis/`: forward solver, `liveBefore`, `emptyBefore`) and the effects table with
`mayPanic` (`definition/instructions/effects.ts`), so no structural phase precedes. The pass
(compiler/optimizer, verifier, lowering) and the structurer (codegen's control printing) share no
file; P3 works in its own worktree. P2 needs P1's pass for its copy propagation. Lifetimes are
sensitive (a wrong release leaks or double-frees), so every phase gets review and QA, and the merge
review is mandatory (parallel branches).

Each phase lowers `src/live/release-size.test.ts`'s limits to its measured size (rounded up to the
next 1,000 bytes) and reports supplier and order release code, raw and brotli, against its base.

## P1 · Optimizer pass

`optimize(Definition) → Definition` in `compiler/optimizer/`, run by `compile.ts` after every
lowering entry (`lower`, `lowerStarts`, `lowerTests`), before the Definition is hashed. It does
exact let-gos (no register listed that no path owns), copy coalescing both ways, dead code
removal, jump threading, and register and label compaction, over `definition/analysis/` and the
effects table. The "no jump to the next instruction" rule moves into it from lowering
(`writer.ts` `goTo`/`leave`, `written-code.ts` `withoutJumpsToNext`).
- Every optimized Definition passes the verifier with 0 issues on the corpus, std and FormBuilder.
- An equivalence sweep runs every corpus and std test program unoptimized and optimized: same
  outputs, panics, traces and disposal order.
- `optimize` is idempotent (`optimize(optimize(d))` equals `optimize(d)`) and deterministic
  (a shuffled function order gives the same Definition).
- Lowering keeps no optimizing rewrite but `LastUseMoves` (a visible-copies semantic, not size).
- Supplier and order release code shrink against the base.

## P2 · Plain values own nothing

A register whose type's lifetime is `plain` owns nothing: the verifier stops tracking it,
lowering writes no `letGo`, `releasing` entry or `hold` for it, and the pass propagates plain
copies.
- The verifier accepts code that never releases a plain register and refuses none of today's
  valid programs; its mutant tests cover a plain register read after a move.
- No `letGo`/`releasing` in any Definition names a plain register (a sweep asserts it).
- The equivalence sweep and every suite stay green; release code shrinks against P1.

## P3 · Structured control flow

Codegen prints a code entry whose CFG is reducible as nested blocks, `if`/`else` and loops with
labeled `break`/`continue`. `definition/analysis/cfg.ts` gives dominators, the loop forest and
reducibility over `successorsOf`, reusing `foundation/structures/graphs/`. Frame entries and
irreducible CFGs keep the `for (;;) switch (pc)`. Debug information keeps one line per
instruction. Closes tracker P70.
- No non-frame entry with a reducible CFG prints a `switch (pc)` (a sweep over corpus, std and
  FormBuilder asserts it).
- Dominators and loops agree with a naive reference on generated CFGs (fast-check), irreducible
  ones included.
- On generated CFGs, the structured print and the switch print visit the same instruction
  sequence for every branch decision.
- Traces, `waitingAt()` and every golden and trace test stay green.
- Release code shrinks against the base.

## Out of scope (todo proposals)

- Nullary-variant constants (dropped: brotli grows, research §2).
- Retiring `LastUseMoves` into the pass.
- The handed-argument block spelling (`{ const h0 = rX; … }`, about −1K).
