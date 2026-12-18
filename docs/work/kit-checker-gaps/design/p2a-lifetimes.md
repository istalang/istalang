---
description: kit-checker-gaps design, Lifetimes through joins and cycles (P2a, `checker/rules/lifetimes`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Lifetimes through joins and cycles (P2a, `checker/rules/lifetimes`)

- **L0 (refactor, root-cause first).** Find the one place that today catches a closure passed
  straight (B202's `install(target, fn(): weak.deref())`, B87's `settleCb(ista fn(): homes, n)`):
  by the P1a contract, a lambda argument's call is substituted by its callers
  (`analysis/calls/callbacks/substituted-invocations.ts`), so its body's result relation is read
  there. The fact L1 adds generalizes that reading to a value whose body isn't at hand; the phase
  names the current path before adding the fact, and routes the straight case through the fact
  too, so there is one way, not two.
- **L1 · B202 + B87 (D25).** A function value carries what it may give back: a watched value (what
  a `deref` gives, `analysis/calls/given.ts` `watchedValue`) and a global (any global, not which).
  It is computed at the value's source (a lambda's or declared function's summary result) and
  survives the steps `summaries/value-sources.ts` already names: a join (`if`, `match`), a part read
  (a struct field, B202's `Cb.make`) and a parameter (the caller's argument, through the summary's
  inputs). A call of a function value whose body is unseen gives back what the fact says; an
  `any(Trait)` requirement call takes the union over the program's witnesses of that requirement
  (B87's `settleAny`). Conservative per §16 and the lifetimes rule: over-approximate, never track
  which global. Repros: `b202`, `b202b`, `b87`, `b87b` give 5720/5721 at each missed site.
  **[spec] §16:** state that what a function value may give back survives joins, fields and
  parameters, a global counting as one.
- **L2 · Qp3c-2 (D23).** A `deref()` result held in a local no `await` outlives isn't a hold the
  cycle rule (5720) counts: the weak-self pattern. Only that case: a field, a captured variable or a
  local crossing an `await` still holds. **[spec] §16** gains the sentence; §16.15's conformance case
  ("a call that releases the last holder of its own future runs on") becomes writable and is
  added.
- **L4 · B258.** Root-cause first: the lift (`analysis/callers/inputs.ts` `liftedPairs`) keeps
  only naming holders when any holder names the write, dropping a share holder on another branch.
  The phase first finds a caller whose verdict depends on it (today the caller's coarser state
  masks it, `b258`'s control gives 5721 too); with one, keep the share pair of non-naming holders
  where the naming set doesn't cover every branch; without one, it adds the conformance case
  pinning today's verdict and records the lift's over-approximation in the file's banner.
