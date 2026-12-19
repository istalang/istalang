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
  too, so there is one way, not two. Built otherwise: the straight case keeps running the
  closure's summary (substituted-invocations.ts), which says what the fact says and more; the
  fact is read off that same summary's result (`givenBackBy`), so the rule has one reading, used
  where no body is at hand.
- **L1 · B202 + B87 (D25).** A function value carries what it may give back: a watched value (what
  a `deref` gives, `analysis/calls/given.ts` `watchedValue`) and a global (any global, not which).
  It is computed at the value's source (a lambda's or declared function's summary result) and
  survives the steps `summaries/value-sources.ts` already names: a join (`if`, `match`), a part read
  (a struct field, B202's `Cb.make`) and a parameter (the caller's argument, through the summary's
  inputs). A call of a function value whose body is unseen gives back what the fact says. An `any`
  value carries the fact too, from where it is made: the witnesses its conversion puts in
  (`witnessesPutIn`), so an `any(Trait)` requirement call gives back what its receiver's fact says
  and survives the same steps (B87's `settleAny`, through its parameter). No program-wide witness
  table: dispatch.ts's locality stands (lead, 2026-12-18). Conservative per §16 and the lifetimes
  rule: over-approximate, never track which global. It also survives a collection's item and a
  call's result read out of an argument (value-sources.ts's steps). Gap, alike for function and
  `any` values: one read out of a global's state, written by another body, gives back nothing
  extra (B911, `invalid-given-back-through-globals.ista`, `#@ known-bug`).
  Built as a derivation, never stored (`analysis/unseen/given-back.ts`): two inputs, `anyGlobal` and
  `givenBack(of)`, the latter bound by the caller to what its argument gives back; applied only at
  the `handles` grain, where cycles are found (the copy demands keep an unseen result as the call's
  own). Repros: `b202`, `b202b`, `b87`, `b87b` give 5720/5721 at each missed site.
  **[spec] §16:** state that what a function value may give back survives joins, fields and
  parameters, a global counting as one.
- **L2 · Qp3c-2 (D23).** A `deref()` result held in a local no `await` outlives isn't a hold the
  cycle rule (5720) counts: the weak-self pattern. Only that case: a field, a captured variable or a
  local crossing an `await` still holds. **[spec] §16** gains the sentence; §16.15's conformance case
  ("a call that releases the last holder of its own future runs on") becomes writable and is
  added. Built: a future's reach counts a watched value only where a value of its frame holds it at
  a wait (`callReachOf`, as for a `&` parameter's value).
- **L3 · D24 (Qp3c-3) not achieved by p2k, lead 2026-12-18.** Every future in every program held
  `/std/testing`'s generic `met`, since `_metCalls` runs unseen code and unseen code was taken to
  run any function. Now unseen code runs only what the program hands such code (call-graph.ts
  `handedOn`: functions named as values, closures' calls, witnesses a call or an `any` is given)
  and what that reaches. Still a live `main` hands `{ _main() }` to `runtime.run`, so the §16.15
  case can't be written from one: `invalid-own-future-released.ista` is `#@ known-bug: B910`
  (fix: F39); `weak-self-reads.ista` states it from bare `ista` callers. No precision on the call
  graph beyond that (lead).
- **L4 · B258.** Root-cause first: the lift (`analysis/callers/inputs.ts` `liftedPairs`) keeps
  only naming holders when any holder names the write, dropping a share holder on another branch.
  The phase first finds a caller whose verdict depends on it (today the caller's coarser state
  masks it, `b258`'s control gives 5721 too); with one, keep the share pair of non-naming holders
  where the naming set doesn't cover every branch; without one, it adds the conformance case
  pinning today's verdict and records the lift's over-approximation in the file's banner. Found
  none: a caller binds each part of what it gave as the whole holds it, at its types, so the named
  pair already refuses what the share pair would (`invalid-cycles-through-joined-holders.ista`).
