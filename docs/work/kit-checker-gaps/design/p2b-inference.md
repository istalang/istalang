---
description: kit-checker-gaps design, Inference order and settling (P2b, `checker/types/inference`, `wiring/body/scopes`) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Inference order and settling (P2b, `checker/types/inference`, `wiring/body/scopes`)

- **S0 (refactor).** `BoundStore.handTo` (`system/bounding/bounds/index.ts`) returns or notes what
  `into.add` refuses, so a refused bound handed between systems becomes a conflicting use
  (`conflicting-uses.ts`), never lost. This is B908's root and the seam S3 builds on.
- **S1 · B106.** `Binary` and `Unary` stand as `opens` in `scope-protocol.ts`, like a call: the
  banner's reason (`add(twice(x), x)`, 5380) no longer holds (`b106b` checks). `id(b + b)` with
  `op_add<R>` checks; the banner's operator sentence is rewritten. Conformance 08/10 run for
  regressions.
- **S2 · B191 (root-cause first).** A meet's members pair with the argument's order-free, and a
  failed pairing probe leaves no binding (AGENTS.md "Probes do not mutate"). Today's leak is in
  equating parts (`system/relating/equal.ts`, `through-parts.ts`, `pairedParts`): the phase finds
  the binding a failed candidate leaves, then either isolates each candidate's bindings or pairs a
  meet's members as a union's are paired (only where the pairing is the only one). Repro `b191`:
  both orders check.
- **S3 · B905, B906, B908 (one "settle now").** A local declared inside an argument settles its
  variables in the argument's scope before the call's scope reads them (B905); member lookup on a
  receiver settles only the receiver's head, leaving its arguments open (B906: the method call and
  its plain call agree, §6.2); a conflicting local use reports 5310 by every route (B908's
  `h(xs[0] + 1, &xs, none)` gives 5310, not 5300). All three go through `settle-now.ts` and S0's
  `handTo`; no second settling path.
- **S4 · B260, B702 and the P1c lambda debt (root-cause first each).** An error in a callee's
  inferred result keeps its declared parameters in a lambda argument's expected type, and an
  argument whose type carries the error reports no misfit (B260: only the 4000s). Parentheses are
  transparent to postponement, one rule with the unparenthesized form (B702: `take(id(([])))`
  checks as `take(id([]))` does, or reports 5300; never a recorded mistake left unreported, which
  lowering throws on). A lambda placeholder's `Never` result doesn't leak into a settled type
  parameter (P1c's `debts.md` line: `lam(fn(x: Int): 1, fn x: "s")(1)`).
- **S5 · B907, B200.** A lambda's mark is inferred from its body's calls first, as a
  declared function's is (§6.4, §9.2), then fitted to the expected mark; an open expected mark
  never decides it. `live fn a() -> Int: run(box { l() }, 1)` checks. B200 is the same rule read at
  a settled `M`: `mkD(fn(): nothing())` inside an `ista` function gives a simple lambda, so
  `g: fn() -> D<Never>` fits; the `dispose` candidate's mark is read after `M` settles.

- **S6 · B196 (D28).** A variable no use bounds settles as the calling code's kind, so
  `const timer = time.delay(1s)` in simple code is 5613 like `_ =` and the bare call. **[spec] §9.2
  Settling** gains the clause.
