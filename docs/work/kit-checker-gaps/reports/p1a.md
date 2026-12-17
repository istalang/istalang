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
  `Invocation.arguments` are `InvokedArgument`s (a `passing` each).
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
