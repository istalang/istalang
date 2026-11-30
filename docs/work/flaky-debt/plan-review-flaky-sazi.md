---
description: cold plan review of flaky-debt (plan.md, decisions.md, research-raw) against the code at 3be0e8344 — read before revising the plan or starting P3, P4 or P5b
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, review, plan]
---

# Plan review: flaky-debt (flaky-sazi)

```
REVIEW: plan
VERDICT: changes required (revise)
```

This is a second witness, not an instruction. Check each finding yourself and decide.

## QUALITY — must fix (ranked)

1. **Front-load uncertainty / the order rule. P5b's decision-6 mechanism, as the plan words it, can't be built on the entry framework.**
   Plan line: P5b, "implied constraints keep body reading, its type-match re-entry gets a stand-in".
   `entry.ts` `answerOf`: reaching a running entry whose table has no stand-in is `unreachable`. If the
   table has a stand-in, every member of the cycle answers that stand-in for good (g4 §2). In B188 and
   B50 c the first entry the cycle enters is `type matches` at the alias, and the re-entry hits that same
   entry. A stand-in there makes the alias's own type match the stand-in, which breaks valid programs
   (g4 M2: "A stand-in cannot fix it"). A stand-in on a narrower table further down (implied constraints,
   case pattern) still meets `type matches` running → `unreachable`. The decision fixes the reach (§4.6
   unchanged). The plan has to find a mechanism that fits it.
   **Change:** make P5b's first phase a design spike with its own acceptance: B188 and B50 c check, and
   the existing `W<infer T>` body-constraint tests stay green. One candidate keeps the reach and breaks
   the cycle: walk the alias's **written** body (WS2's written-position walk, recursing into a written
   alias body with the variable's position substituted syntactically), so the walk never reads
   `typeMatchOf`. If no sound mechanism keeps the reach, take that back to the human before WS1 starts.
   Do not launch P5b's implementer with the current sentence as its brief.

2. **Front-load uncertainty. "Defaults resolved lazily (self-naming legal)" has no design.**
   Plan line: P5b, "defaults resolved lazily". Decision 1 makes `Tag` alone mean `Tag<Array<Tag>>`.
   That is an infinite nominal application, and it needs a finite representation the type key can
   spell. Either it is a recursive group closed by `algebra/recursion` (which P2 is rewriting in
   parallel: `closing.ts`, `recursiveOf`), or it is a new deferred-default variant in `Type`. Each is a
   contract decision on a root type with high fan-in (Stable dependencies), and the plan names neither.
   **Change:** the same P5b spike decides the representation before any table work. If it uses
   recursive closing, it is a P2 ↔ P5b seam: P5b starts from P2's merged `closing.ts`, or the plan states
   the closing contract both rely on.

3. **Contract over shared surfaces. The parallelism rests on a false premise, so no contracts were written.**
   Plan line: Process, "share … almost no files (only `rules/computation/` is touched by P1 and P5)".
   Checked against the code, these surfaces are shared, with nobody named as owner:
   - **P1 ↔ P5b:** P1's "already reported" helper reaches `types/traits/struct-constraints.ts` and
     `types/written/resolve-type.ts` (both `isMissingName` sites today). P5b turns struct constraints
     and defaults (`resolve-type` / `type-arguments`) into tables with a single entry point.
   - **P4 (B34) ↔ P3:** B34 changes how bare variants resolve and re-checks `Linker.visibleAt`
     (g5: "same leak in the editor, cf. B64"). P3's R3 (variant-call expected type) and its B64 sweep
     assert exactly which bare variants completion offers (`Ok`, `Err` are ~90 of the 421 names).
   - **P1 R3 ↔ P5a WS4:** both add a route to `Outcome` `unknown` at `Computation`'s entry: an
     error-typed operand, and a misfit.
   - **P3 R4:** may move `stops` from `constructs/` to `types/type/primitives.ts`, a checker file that
     P5 partitions import.
   **Change:** add a Contracts section. For each item, give the exact name, home, signature and owning
   partition. Suggested owners: `cutShort(path)` beside `isMissingName` in `syntax/tree/node.ts`, owned
   by P1, which P5b uses. `Computation.of`'s "already in error" rule owned by P1 R3, with WS4's misfit
   routed through the same branch, not a second one. B34's `visibleAt` change owned by P4, and P3's
   B64 sweep sequenced after P4 merges (or P4 leaves `visibleAt` alone and files it). Consumers stub
   rather than wait.

4. **Research contradicted. B64 sliced by document will time out.**
   Plan line: P3, "B64 unskipped as a document-sliced sweep". g3 measured `std:prelude` alone at 48 s,
   against a 20 s per-test limit and a 4–5× slowdown under load. Slicing by document leaves prelude
   whole in one `it`, which reproduces the skip's original reason.
   **Change:** deal by **(document, name)**, 8–12 slices, each `it` under `slowTestTimeout` (g3 "Should
   B64 be fixed").

5. **Falsifiable acceptance. The global acceptance can't be met as written.**
   Plan line: Acceptance, "Each item's shrunk reproducer is a deterministic test that was red first".
   That can't hold for B93 (the test was deleted in 81fe5cb94), B104 and B193 (they no longer reproduce),
   or B179 and B215 (they fail only under load). "Full sweep (P1, P2, P3)": P2's property draws random
   groups from an unbounded space, so a full sweep is undefined there (g2 used 20 000 runs). Implementers
   will either write red tests that prove nothing or quietly skip the clause.
   **Change:** give acceptance by item kind:
   - close as obsolete: B93;
   - regression example plus close: B104, B193;
   - mutation check: B179 (an injected leak goes red), B215 (an injected quadratic `_find` goes red);
   - red first: everything else;
   - P2 accepted by 20 000 runs.

6. **Process sizing (sensitivity outranks size). P1 skips QA but carries a hot parser change.**
   Plan line: P1, "R4 cut type arguments, one rule for expression and pattern `<`" with QA "no". g1 rates
   R4 medium, not needed to unflake, on "a hot disambiguation: needs the precedence property tests and
   the parser's fuzzing". It also needs a `speculate` that keeps the accepted attempt's diagnostics. On
   top of that, P1 sweeps ~8 `isMissingName` sites across the binder and checker. Neither is covered by
   "the full sweep of all cuts finds 0".
   **Change:** move R4 out to its own row (the Bar argues for this as well). If it stays, it becomes its
   own P1 phase: first unify the expression and pattern `<` decision in one home (structural), then
   commit on shape (behavioural). Name the precedence and parser property tests as acceptance, or give
   P1 QA. Narrow the helper to what g1 actually recommends: silence derived from the error type (R2, R3)
   plus `cutShort(path)` for the 3 path-form repeats. Not a rewrite of every `isMissingName` site.

7. **Phases boundaries on code surface, structural before behavioural. Several partitions have no phases.**
   P3 has 9 steps over the parser, completion places, the checker lookup and test policy. P5b has a
   shared structural commit, 5 facts, WS2, a generator and spec text. P4 bundles harness fixes with a
   binder and checker semantics change (B34, §5.3). The plan gives none of them phases or per-phase
   acceptance. **Change:**
   - P3: (a) split `placeholder/index.ts` as its own structural commit, or drop it, since no P3 fix
     touches that file; (b) R1–R5; (c) R6, R7; (d) B64 sweep, after P4's B34 (finding 3).
   - P5b: spike (findings 1–2) → single-entry-point structural commit (default and associated `memberOf`
     each resolved in one home, g4 WS1.2) → one commit per fact → WS2 → generator.
   - P4: B34 as its own phase with its own spec check. Add the corpus-isolation property g5 asks for
     ("every corpus module reports inside the corpus project what it reports alone"). Without it the
     class has no guard, only the rename sweep's accidental catch.

## QUALITY — questions (a strange choice may be load-bearing)

8. **Flaky-property policy, wrong premise.** Plan line: Policy, "a random property that fails now and
   then is a property finding real bugs". In this very research, P1 R1, P3 R1's oracle half and P3 R5
   were generator or oracle defects, not product bugs. Keeping random sampling over **finite,
   enumerable** site lists (cuts 8612, grammar sites 4185, member sites 2117) keeps the
   flake-by-construction mode that got these rows filed against whoever drew them. The one-time sweep
   isn't in the suite, so the next corpus file that adds a failing site brings the flake back.
   Unpinning the member test ("member test random seed") turns a deterministic test into one of these.
   If the policy is the human's, keep it. If it is the plan's own, consider g3's priced option:
   operand-site and member properties as sliced slow-tier sweeps (~8–12 CPU-min, less with
   `mainProgram` memoized), statement sites under a fixed seed. Also state in the policy that a failure
   may be the oracle's fault, so implementers check the oracle before changing the product.

9. **Bar vs sizes.** "Net lines near zero or falling" against P5b's estimate (~350–450 lines with WS2,
   tests and spec) and P3's B64 sweep. An unreachable bar invites cut corners, the generator first.
   Suggest: "no line not owed to a fix; P5b ~400 expected".

## QUALITY — filed as debt

- `RevisionMemo` not exception-safe (g4 §7) → **Q162**
- `withTermsReduced` leaves recursion-free computed types from forwarding bodies unreduced (g2 §5.4) → **B216**

## CORRECTNESS

- **DRY in P4.** "Bench filter: modules that parse clean alone" should be the **one** exported selector
  ("module examples that parse clean") that `check.test.ts`, `flow.sweep.test.ts`, the bench and
  `formattableInputs` share. Today `form === 'module' && !elided` is repeated and lets four `...`
  examples through (g5). Hoist `parseText` (3 copies) to one kit.
- **P4 bench precondition "by an ordinary test":** say where the bench's input builder lives so that the
  bench and the test import one module rather than two copies.
- **Tracker hygiene in acceptance:** add "merge B152/B164/B205/B212 into one row with the corrected
  cause (closing, not substitution/`Self`)", "B24 = B121", "B48 → B198", "close B93, B104 with reason",
  and "rows record shrunk text, not seeds" (g1, g2 and g4 all saw seeds go stale).

## ARCHITECTURE DOC

Not affected by the plan as written. If P5b's spike chooses a deferred-default `Type` variant, or if
the entry tables' single-entry-point rule becomes a stated invariant, `docs/arch/architecture.md`
(checker seams) and `docs/reuse/structures-and-invariants.md` (cycle stand-in recipe) need the line.

## Root causes beneath the findings

- **Partitions were cut by tracker-row provenance, not by code surface.** The "share no root cause"
  test was applied to the rows, but contracts are needed wherever partitions share a **surface**:
  silence after a missing name, the "already in error" outcome, bare-variant visibility. Findings 3 and
  7 follow from this.
- **Spec decisions were carried into the plan as implementation sketches without checking them against
  the mechanism.** Decisions 1 and 6 set *what* is legal. The plan copied their *how* phrases
  ("lazily", "gets a stand-in") as scope, while the research had already shown one of them can't be
  built that way (findings 1–2).
- **Oracles that mirror instead of derive.** `joinsNext` mirrors the lexer; `takes` sees refusals only
  at the word's offset; the member oracle mutates the receiver it probes. Together with sampling finite
  spaces, this is the common mechanism behind "flaky". The policy (finding 8) should name it, so that
  new properties ask the system rather than re-encode it.
