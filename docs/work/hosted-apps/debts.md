---
description: debts the hosted-apps task made or found, one line each, ticked when paid; read before closing the task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [debts, hosted-apps]
---

# Hosted apps — debts

- [x] P6, owned by P6 (2026-12-15), decided with the tech-lead: arithmetic stays one unit per operation, a huge `Int`'s size bounded by the heap limit (spec §14 *Budgets*). Was: integer arithmetic on huge `Int`s spends a unit per operation whatever the operands' size; `x = x * x` grows digits exponentially, so a few dozen turns reach the engine's BigInt limit (which panics) after seconds of work. Charging by the operands' bit length needs their size, which a bigint doesn't give in constant time; decide with the tech-lead whether a size-bounded cap is worth it.
- [ ] `test/examples.test.ts` "bpms-app passes its suites" fails on main since fc95c11bf: `examples/bpms-app` has no `@Suite`, so `ista test` answers "no test found". Found in P2; P7 (bpms-app end to end) adds its suites.
- [ ] A generic taking `Fn<A, R, M>` (variadic pack) given a function with a default parameter (`fn dflt(a: Int, b: Int = 3)`) checks clean but lowering throws "A error type can't reach lowering" (repro: `fn k<...A, R, M: Persistence = Never>(f: Fn<A, R, M>) -> Int: 0` then `k(dflt)`; also at the task's base). It makes `runtime.keyOf(dflt)` crash. Found in P2 QA; belongs to the checker's inference (P1's area).
- [ ] `src/compiler/checker/check-totality.test.ts` "never throws on broken programs" is flaky at the task's base too: a mutated `field-loops` corpus program (a `Group<Company>` field with `tagged(7)`, `S: { id: exactly Tag, [_]: Node }`) throws `Unreachable: ? meets its bound without 'make'` from `witness-closing.ts` `closedInside`. Found in P2 QA; not P2's.
