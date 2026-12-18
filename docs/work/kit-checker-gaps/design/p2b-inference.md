---
description: kit-checker-gaps design, Inference order and settling (P2b, `checker/types/inference`, `wiring/body/scopes`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Inference order and settling (P2b, `checker/types/inference`, `wiring/body/scopes`)

- **S0 (refactor).** `BoundStore.handTo` (`system/bounding/bounds/index.ts`) returns or notes what
  `into.add` refuses, so a refused bound handed between systems becomes a conflicting use
  (`conflicting-uses.ts`), never lost. This is B908's root and the seam S3 builds on.
- **S1 · B106.** An operator calling a function (arithmetic, negation) stands as `opens` in
  `scope-protocol.ts`, like a call, while its operands are read settled at the operator
  (`operators.ts` `operandType`), so it can be chosen (`add(twice(x), x)`, 5380) and `id(b + b)`
  with `op_add<R>` gives `R` what `id` expects. Comparisons, `and`, `or`, `not` and `??` stay
  boundaries.
- **S2 · B191 (root-cause first).** A meet's members pair with the argument's order-free, and a
  failed pairing probe leaves no binding (AGENTS.md "Probes do not mutate"). Today's leak is in
  equating parts (`system/relating/equal.ts`, `through-parts.ts`, `pairedParts`): the phase finds
  the binding a failed candidate leaves, then either isolates each candidate's bindings or pairs a
  meet's members as a union's are paired (only where the pairing is the only one). Repro `b191`:
  both orders check.
- **S3 · B905, B906, B908 (one "settle now").** B905: a local's variable held open (settled
  elsewhere) is read by settling as above what it is given and below its upper bounds
  (`system-reading.ts` `fitsAsKnown`), so a scope settling around a read of an open local (an `if`
  branch ending in `ys[0]`) defers to the local's uses, as `id(ys[0])` does; the local isn't settled
  early (research cause: the agreement placeholder's lower bounds were checked against the opaque
  local variable). B906: a `.` link's target settles heads-only on the one settle-now path
  (`Scopes.headed`, `FixingAt.headsOnly`), so the method call and its plain call agree (§6.2); index,
  `->` and call links keep settling whole. B908: a choice made now inside an argument is a use of its
  own, decided before the call around it (`conflicting-uses.ts`), so every route reports 5310; and
  `BoundStore.handTo` notes what `into` refuses rather than dropping it (S0).
- **S4 · B260, B702 and the P1c lambda debt (root-cause first each).** An error in a callee's
  inferred result keeps its declared parameters in a lambda argument's expected type, and an
  argument whose type carries the error reports no misfit (B260: only the 4000s). B702: an empty
  `[]` or `[:]` admits only a type its head can build (`emptyBuilds`: an array, a map, a declared
  type with a default), and a call no candidate is chosen for, its arguments abandoned into the
  error type, reports its choice; so `take(id(([])))` and `take(id([]))` both report 5100 (inference
  has nothing to go on, §8.1; lead, 2026-12-18), never a recorded mistake left unreported, which
  lowering throws on. A lambda placeholder's `Never` result doesn't leak into a settled type
  parameter (P1c's `debts.md` line: `lam(fn(x: Int): 1, fn x: "s")(1)`).
- **S5 · B907, B200.** A lambda's mark is inferred from its body's calls first, as a declared
  function's is (§6.4, §9.2), then fitted to the expected mark: a callee whose kind is fixed marks
  its code as relying on a kind when it is chosen (`call-kinds.ts` `noteChosenKind`), before the
  scope around settles what the position expects, so `live fn a() -> Int: run(box { l() }, 1)`
  checks; and a value whose kinds a scope still infers decides nothing until they settle
  (`handledBy`), so `mkD(fn(): nothing())` in ista code stays simple once `M` settles as `Never`.

- **S6 · B196 (D28).** A variable no use bounds settles as the calling code's kind, and a type
  argument a local's uses decided is judged by its condition once they have, in the one deferral
  every instantiation a body records goes through, a call's and a function named as a value's
  (`judgedOnceSettled`, `judgeSettledConditions`), so `const timer = time.delay(1s)` in simple code is 5613 like `_ =` and the
  bare call. **[spec] §9.2 Settling** gains the clause.
