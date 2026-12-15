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
- [ ] Lowering over a shared std lowering is order-dependent for `json.parse<T?>` in generic code: the sweep's `stdReuse` check fails on `form-builder supplier` when it is lowered after `form-builder order` (`GOLDEN=update npx vitest run --project slow test/sweep/slice-1.sweep.test.ts -t form-builder`), and passes when FormBuilder's `Field.setJson` parses `json.parse<T>` instead (bisected in P5). The sliced sweep passes, since the two demos are lowered apart there. A Definition's hash then depends on what a process compiled before it. Found in P5; a lowering bug (std-lowering reuse), not P5's.
- [ ] FormBuilder's generator keeps a second, loose shape of the form document (`generator/document.ts` `FormDocument`/`AnyNode`, same name as `schema/form-spec.ts`'s `FormDocument`). Since P5 every input passes `satisfies FormDocument` first (`validate.ts`), so the generator can read the precise types and drop the loose copy. Found in P5 review.
