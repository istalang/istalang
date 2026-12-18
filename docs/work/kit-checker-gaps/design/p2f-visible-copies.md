---
description: kit-checker-gaps design, Visible copies (P2f, `checker/rules/copies`, lifetimes summaries, `runtime/run/holders`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Visible copies (P2f, `checker/rules/copies`, lifetimes summaries, `runtime/run/holders`)

One rule for the copy demands (§7.2, proposal 25B rule 2): every copy a write makes traces to a
`clone` written in the source, whatever the function's mark and whoever makes the part copied.
- **F1 · B500 (root-cause first).** A `mut` parameter is the callee's own copy (§6.1), so a call
  passing a value its caller still reads is a second holder: 5230 at the argument, fixed by
  `clone`. Natives already say so: their summary `opens` every `mut` parameter
  (`declaration-summaries.ts` `nodeItems`, `passing.mut`). Suspected cause: a code function's body
  summary records no opening rooted at a `mut` parameter it writes, the write landing on its own
  local, so the caller's copy-openings see nothing at the call. Target: a code function's summary
  `opens` each `mut` parameter its body (or a closure it makes, `capturesWrittenBy`) may write,
  the same `Opening` natives give, so `copyEventsOf` finds the call's opening (`by: 'call'`) with
  no new event kind. A `mut` default reading another parameter (`mut ns = base`) is a second holder
  inside the callee: 5230 at `base` in the declaration (`defaultsFlows`). Cases: the three in
  `invalid-mut-parameter-copies.ista` (its `known-bug` goes) and `mut-parameters.test.ista`.
- **F2 · B901 (D26, root-cause first).** `clone` is required in every mark: code nobody sees may
  copy a value it reaches (§7.2), and an `ista async` body is no exception. Today the unmarked
  `keeps(held)` reports 5230, the `ista async` twin `await keepsLater(held)` is silent. Suspected
  cause: the "code running unseen" opening (`copy-openings/state-openings.ts`, `by: 'unseen'`) or
  the async call's holder (`blame.ts`, `isAsyncCall` branch) reads the enclosing mark. The phase
  finds which and removes the mark from the rule; no mark-dependent branch remains in
  `rules/copies` or `copy-openings`. `invalid-kept-trait-objects.ista` flips: its banner states
  D26, the async twin gains `#~^ 5230 \`held\``, the `known-bug` goes; the combinations grid line
  citing B901 (`grids/holders.ts`) is rewritten to the rule.
- **F3 · B903 (root-cause first, two sides, one fact).** A part a call gives back of its argument
  (a rest pattern's tail, a native's `ResultRelation` `shares`/`movedFrom`) is the argument's part,
  so a `clone` of it is a copy cause, both where the checker decides a clone counts and where the
  test build audits copies. Checker: `clone-uses.ts` "holding only what the flow made" must read
  the producer's result relation (`flow-facts.ts`), not treat a fresh array as owning its elements:
  `clone(tail)` stops being 5233. Runtime: the copy-cause record (`holders/lifetimes/copy-causes.ts`)
  follows a part a native returns to the clone its sharer came from. Cases: `rest-clones.test.ista`
  (marker and `failing` go); `native-parts.test.ts` runs without its `audits`-only carve-out.
- **F5 · Qk-1 (D30).** A conversion is transparent to `==` (§6.4): two conversions of one function
  between the same types are equal, as the function is to itself (`app.load == built().load`).
  **[spec] §6.4 Equality** gains the clause; a conformance case pins it. Its code is the built-in
  `==` over function values (`foundation/language/`), not `rules/copies`.
