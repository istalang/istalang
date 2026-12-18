---
status: done
---
PHASE p2k — done
SHIPPED:
- E0 (refactor, own commit): `closedSets` (`foundation/structures/graphs/closed-sets.ts`), sets closed
  over a graph's edges, a cycle closed together in one entry, generic over node, edge and item;
  `rules/reach/callee-closure.ts` gone, reach, expansion and any-entries on it unchanged. Property
  test (closed-sets.test.ts); reuse docs updated.
- E1 · B259: reduction requirements closed by `closedSets` over calls and named generic types (no
  `cyclic: standIn`); a callee's use reducing to a program generic (`Pick<Wrap<U>>` → `Holds<U>`)
  stays a requirement. `rec(1, 0)`, `g(1, 0)`, `h(1, 0)`, `viaRec(1)`, `named(1)`, `wrapped(1)`
  give 5106 (invalid-match-itself-through-calls.ista). Tracker row B259 deleted.
- E2 · Qp3c-3 (D24): repro found (research/repros/qp3c3: a future kept where only another
  function's transient reaches gave a false 5720), so the checker change was built. A future holds
  the transients of every call it may be nested in and of every call it may make, read off one
  reach per function over `call-graph.ts` (`callsMadeBy`: callees with code plus an `unseen` flag,
  the one home of the call graph; summaries filter it by `analyzedForCallers`). Code calling a
  function value or a requirement with no witness yet, a nested function, a constant, and a
  transient declared in a lambda, local function or field default all count as every transient.
  §16 states the rule; Qp3c-3 deleted from spec-questions.md. Cases:
  invalid-futures-and-transients.ista, invalid-futures-and-transients-reach.ista (QA's).
DEVIATED: E2's design said "a future holds the transients its call may reach through its callees";
  §7.1 also keeps the cells of every call the future's execution is nested in, so the rule reads
  both directions (both examiners' finding). design.md § Callee closure E2 is the lead's to reword.
PLAN IMPACT: p2a's lifetimes summaries read `Lifetimes`' callees through `call-graph.ts`; the
  analysis context's `transients`/`transientsReachedBy` are one `transientsHeldByFuture(running,
  callees)`, and `AnalyzeOptions.running` names the function whose code runs (none for nested
  functions and constants). `DispatchRules` is exported from summaries/dispatch.ts.
DEFERRED: none
DEBT FILED: none
QA (nozino, r42), first round: "VERDICT: fail — design.md § Callee closure E2, spec §7.1/§16: a
  future misses transients of enclosing calls … `transientsReached` counts as 'visible' only the
  transients declared in the calling body's own flow … repro: invalid-futures-and-transients-reach.ista
  … ROOT CAUSES: … The cells live at the start of a call also include those of every active
  enclosing call … no callee closure can produce it." Recheck (4743eb497): "VERDICT: pass —
  Violation 1 … is fixed … My failing repro … now passes … Two extra probes also report 5720 … a
  future started through a trait witness, and one from a lambda … UNCOVERED: Only the `any(Trait)`
  receiver case, which I did not probe. ROOT CAUSES: None remaining."
REVIEW (nuvule, r41), first round: "VERDICT: changes required … 1. E2 only follows the transient
  rule downward … 2. `DeclaredTransient.declaring` takes the innermost FunctionDeclaration holder …
  3. `callsUnseen` … and `Lifetimes.#calleesOf` … graph edges and graph incompleteness are decided in
  two places … 4. (PLAUSIBLE) … `Pick<T>` with T := `Wrap<U>` reduces to `Holds<U>` … the item is
  dropped … 5. Scout rule … 6. Test coverage … unseen code means every transient … NITS: identityOf/
  targetOf repeated …" Recheck: "p2k recheck: APPROVE. All 6 findings fixed … Probe: importing
  /std/testing does not change the verdict on a plain program. Nit left: identityOf/targetOf
  repeated at closedSets call sites."
RISK: futures in code calling function values still hold every transient (sound, as before); a
  reviewer-accepted nit leaves `identityOf`/`targetOf` stated at each `closedSets` call site.
  `docs/work/kit-checker-gaps/task.yaml` fails `biome ci` formatting on the task branch (lead's file).
