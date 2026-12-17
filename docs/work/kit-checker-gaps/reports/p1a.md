---
status: done
---
PHASE p1a — done

SHIPPED:
- W4 (refactor, own commit): `mayBeFunction` lives beside `wordsTakenBy` (words-taken.ts).
- W3 + Qp3c-1: a parameter handed to a function input's `esc` parameter (a function parameter's
  type, or a trait requirement's) is kept. Invocations record each argument's passing
  (`InvokedArgument.passing`); `keepsParameter` reads the claim. `fn k<T>(f, wrap: fn(esc fn() -> T)
  -> T): wrap(f)` → 5182; plain `a`/`x` into `fn(esc A)` / `x.linkSelf()` → 5180; the false 5183 on
  their `esc` forms is gone. Spec §6.1 states it (D22). Qp3c-1 deleted from spec-questions.md.
- One reading of a passing's words: `argumentTaking` → read | kept | unsaid (unseen-given.ts),
  replacing `keepsNoArgument`.
- W1: "given in the result" asks `holdsClosure` for both `aliases` and `reaches`; kit B1 `generic`
  checks, a real closure return (`givesCapture`) still 5182.
- W2: at the nodes grain an `any` value may hold anything in both readings (`copiedOwn`):
  `boxesAny` → 5182 like its struct twin.
- Found and fixed: substituted runs of an unknown function value took passings from the
  invocation's result type, so every argument leaked (false 5180 on `applies(h.g, xs)`); pinned
  (`handsToReader`).
- Conformance: invalid-kept-parameters.ista (new cases), invalid-kept-edges.ista (QA's).

DEVIATED: W3's home is not `unseenGiven` (design.md's unconfirmed suspect). Cause and the rejected
  alternative in research/w3-esc-invocations.md; design.md § Escape words updated on this branch.
  items.md's p1a line ("one rule, `unseenGiven`") is the lead's to update.
PLAN IMPACT: p2a reads design.md § Escape words as updated: an `esc` claim of a function input is
  read through `Invocation` arguments, not an effect; callers still substitute invocations.
  `Invocation.arguments` are `InvokedArgument`s (a `taking` each, read | unsaid | kept).
DEFERRED: none
DEBT FILED: none
QA (rusa, after recheck): "VERDICT: pass — Both new 5180 errors in the examples are fixed.
  `172f30364` writes `esc v` on the two `FormNode.load` witnesses in `model.ista`. I re-ran the slow
  examples tier and the 06 and 16 conformance chapters. I also re-ran the `rules/words` and
  `rules/lifetimes` unit tests. All 401 tests in those 15 files pass." (First verdict: fail — the
  same two FormBuilder 5180s, the predicted D22 break; UNCOVERED: no isolated tests for
  `escaping.ts`/`nodes.ts` beyond conformance and sweeps.)
REVIEW (danu, after rechecks): "APPROVE. This is the 'Breaks' consequence D22 predicted:
  Hidden.load and Local.load pass their whole `v` to the `esc` requirement FormNode.load, so `esc v`
  is right and matches what Field.load and Group.load already write." (First verdict: changes —
  parallel `passings` array → per-argument record; unrecorded design deviation → research note +
  design.md; two near-opposite passing predicates → one classifier; unpinned result-type passing
  fix → case. All fixed.)
RISK: the passings fix makes unknown substituted calls read plain arguments as read-only — fewer
  leaks, so fewer copies/5180s; watch wave-2 lifetimes phases for a missed keep there. Env: main's
  node_modules lacks `covertable` (combinations suites); `task.yaml` fails `biome ci` formatting.

## Reopen · wave-1 merge review, finding 2

FIXED:        `InvokedArgument.passing` was a stored copy: the join kept the last call's, summary
  equality ignored it. Now each argument (`InvokedArgument`, `GivenArgument`) carries `taking`
  (`argumentTaking`, `types/type/functions/argument-taking.ts`); takings of several calls join to the
  strongest (read < unsaid < kept, `joinedArgument`, both joins), and `same` compares them; one
  `invokedArgumentField` replaces three spreads. Pinned by `handsThenReads` (red before the fix) and
  `readsThenHands`.
DEBT PAID:    wave-1 `argumentTaking` home: moved beside `Passing`; flow-graph,
  declaration-summaries x2 and externs read through it. `givenArguments` moved to unseen-given.ts
  (operations.ts over 400 lines). tsm.json: summary-items exports 20 → 21 (`InvokedArgument`).
TESTS:        affected checker rules, surface/flow, stdlib, conformance 06/07/08/15/16: 1807 pass.
REVIEW (danu, recheck of 7a5007463): "APPROVE. The debt is paid. `argumentTaking` now sits beside
  `Passing`, and every direct `passing.esc` reading goes through it (flow-graph,
  declaration-summaries x2, externs). `GivenArgument` and `InvokedArgument` share one
  `taking: ArgumentTaking`. `invokedArgumentField` gives the argument one home for canonical, same,
  joined and mapped, which replaces three hand-spread `passing` copies. Takings now join to the
  strongest (read < unsaid < kept) and `same` compares them, which fixes the order-dependent
  last-wins join and the fixpoint blindness. handsThenReads and readsThenHands pin both orders.
  Nits, not blocking: design.md and the research note have lines over 100 columns; `requiredRead`
  passes `unsaid as const` for a read, which matches its old `undefined` but reads oddly."
QA (rusa, recheck): "rusa (r12) recorded approve on p1a."
RISK:         none new. Remaining cohesion hit (`--contract src/compiler/syntax/tree/node.ts`
  decides nothing) is not p1a's.
