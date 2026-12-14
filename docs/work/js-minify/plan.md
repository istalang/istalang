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

Target shape: `design.md`. Evidence: `research/ir-level.md` (on main after visible-copies; the
pre-visible-copies report beside it). swc stays the release minifier as it is; gzip/brotli is out
of scope.

## Process

P1 structural, then P2 → P3 and P4 in parallel. The pass (compiler/optimizer, verifier, lowering)
and the structurer (codegen's control printing) share only P1's analyses, so splitting after P1
halves the critical path; P3 needs P2's pass to put its copy propagation in. P4 works in its own
worktree. Lifetimes are sensitive (a wrong release leaks or double-frees), so every behavioural
phase gets review and QA, and the merge review is mandatory (parallel branches).

Outside this task, visible-copies P7a (catch lists and clears narrowed, `emptyBefore` moved to
`definition/analysis/`, may-throw on `effectOf`) and P7b (builders make nodes held) recover the
size visible-copies added. P1 starts from P7a's first commit (dara sends its sha), which is the
pure move plus the may-throw field; P4 rebases over P7a's `entry.ts`/`holders.ts` changes.

Each behavioural phase lowers `src/live/release-size.test.ts`'s limits to its measured size
(rounded up to the next 1,000 bytes) and reports supplier and order release code, raw and brotli,
before and after.

## P1 · Shared analyses

Structural. Every Definition-level dataflow lives in `definition/analysis/`: `forward.ts` moves
there from `validation/` beside P7a's `empty-registers.ts`, and two analyses join them: control
flow (`cfg.ts`: blocks, successors, dominators, the loop forest, reducibility) and backward
liveness (`liveness.ts`, the rules-and-join shape `forward.ts` has).
- Emitted Definitions and JS are byte-identical to the base on the corpus, std and FormBuilder.
- Dominators and loops agree with a naive reference on generated CFGs (fast-check), irreducible
  ones included; liveness agrees with a brute-force path search on generated code entries.
- The verifier and codegen import the analyses from their new home; no second walker remains.

## P2 · Optimizer pass

`optimize(Definition) → Definition` in `compiler/optimizer/`, run by `compile.ts` after every
lowering entry (`lower`, `lowerStarts`, `lowerTests`), before the Definition is hashed. It does
exact let-gos (no register listed that no path owns), copy coalescing both ways, dead code
removal, jump threading, and register and label compaction. The "no jump to the next instruction"
rule moves into it from lowering (`writer.ts` `goTo`/`leave`, `written-code.ts`
`withoutJumpsToNext`).
- Every optimized Definition passes the verifier with 0 issues on the corpus, std and FormBuilder.
- An equivalence sweep runs every corpus and std test program unoptimized and optimized: same
  outputs, panics, traces and disposal order.
- `optimize` is idempotent (`optimize(optimize(d))` equals `optimize(d)`) and deterministic
  (a shuffled function order gives the same Definition).
- Lowering keeps no optimizing rewrite but `LastUseMoves` (a visible-copies semantic, not size).
- Release code shrinks about 8% on supplier and order (research §2: 345,649 → 317,431).

## P3 · Plain values own nothing

A register whose type's lifetime is `plain` owns nothing: the verifier stops tracking it,
lowering writes no `letGo`, `releasing` entry or `hold` for it, and the pass propagates plain
copies.
- The verifier accepts code that never releases a plain register and refuses none of today's
  valid programs; its mutant tests cover a plain register read after a move.
- No `letGo`/`releasing` in any Definition names a plain register (a sweep asserts it).
- The equivalence sweep and every suite stay green.

## P4 · Structured control flow

Codegen prints a code entry whose CFG is reducible as nested blocks, `if`/`else` and loops with
labeled `break`/`continue`, from P1's `cfg.ts`. Frame entries and irreducible CFGs keep the
`for (;;) switch (pc)`. Debug information keeps one line per instruction. Closes tracker P70.
- No non-frame entry with a reducible CFG prints a `switch (pc)` (a sweep over corpus, std and
  FormBuilder asserts it).
- On generated CFGs (fast-check), the structured print and the switch print visit the same
  instruction sequence for every branch decision.
- Traces, `waitingAt()` and every golden and trace test stay green.
- Release code shrinks at least the labeled-block bound (research §2: −4.2% supplier, −5.3%
  order) on P1's base.

## Out of scope (todo proposals)

- Nullary-variant constants (dropped: brotli grows, research §2).
- Retiring `LastUseMoves` into the pass.
- The handed-argument block spelling (`{ const h0 = rX; … }`, about −1K): visible-copies'.
