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
- [x] A generic taking `Fn<A, R, M>` (variadic pack) given a function with a default parameter (`fn dflt(a: Int, b: Int = 3)`) checks clean but lowering throws "A error type can't reach lowering" (repro: `fn k<...A, R, M: Persistence = Never>(f: Fn<A, R, M>) -> Int: 0` then `k(dflt)`; also at the task's base). It makes `runtime.keyOf(dflt)` crash. Found in P2 QA; belongs to the checker's inference (P1's area).
- [x] `src/compiler/checker/check-totality.test.ts` "never throws on broken programs" is flaky at the task's base too: a mutated `field-loops` corpus program (a `Group<Company>` field with `tagged(7)`, `S: { id: exactly Tag, [_]: Node }`) throws `Unreachable: ? meets its bound without 'make'` from `witness-closing.ts` `closedInside`. Found in P2 QA; not P2's.
- [ ] `check-totality.test.ts` "never throws on broken programs" has a second, separate throw (found in P1 after paying the line above, at about 2,500 runs over `test/corpus/computed/type-field-loops.ista`): `struct Group<S: in { [_]: Node }> { fields: S` beside `fn Group.make<S: {_]: Node }>(seed: Int) -> Group<S>: Group{fields: struct{for K in keyof(S): [K]: S[K].make(seed)}}` throws `Unreachable: A bound names no variable.` from `resolution/conformance/parameter-bounds.ts` `argumentWitnesses`: `meets({}, <in-a-shape condition>)` answers `notYet` with no shortfall. Pre-existing; not P1's two debts.
- [x] knip on the task branch: `isSendableFunction` (`src/compiler/checker/types/type/functions/function-qualifiers.ts`) is an unused export since P2 removed its last use in `lowering/synthesized/boundary/starts.ts`. Found in P1.
- [ ] `types/inference/infer.ts` and `constructs/expressions/access/function-values/named-functions.ts` sit at the line cap; P1 (`531fac601`) golfed instead of splitting, moving `Inference.memberUnionOf` into `applicability.ts` behind a `BoundArguments.fitting` field that exists only for it. Split both by capability and put it back beside `substituted`. Found in P1 review.
- [ ] A second `send` to a context's `Inbox` after the context was restored from its snapshot hits `Unreachable: An argument is missing.` (`stdlib/prelude/run-natives.ts` `_awaiting`, `holding` undefined). Repro: `ista const answers = Inbox.create<String>()`, `ista fn deliver(a: String): answers.send(a)`; call `deliver` into one context in two separate activations (or `rt.call("c") deliver(..)` from two live starts over one store: the second answers `Err`, also at the task's base 72107ff85). Found in P3 QA.
- [ ] `JsonField.codec` carries the calls, not the meaning: `program-interface/json-schemas.ts` assumes any field codec is `@JsonBigInt`'s. A second field codec annotation would get a wrong schema silently. Found in P4 review.
- [ ] The schemas of std declared codecs (`program-interface/json-schemas.ts`: primitives, text-crossing types, `Json`) mirror the std `.ista` codecs in a second home; put each schema beside the codec it describes. Found in P4 review.
- [ ] `src/cli/json-schema-arbitrary.test-kit.ts` hand-rolls a JSON Schema → fast-check generator; check for a maintained one before it grows. Found in P4 review.
- [ ] design.md §5 is stale after P4: homes (`boundary/interface.ts`), extern `kind: type`, the constant written through encoders and `runtime.keyOf`. Found in P4 review.
