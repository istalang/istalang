---
description: debts orm-foundations made or found — each paid before the task is done, or decided by the human
status: active
last_updated: 2026-12-21
---

# orm-foundations: debts

- [x] (filed in todo.md by the human's call) Pre-existing at the checkpoint (7ad7fdd91), found in P1 and P3a: conformance `08-generics-and-traits/02-traits/never.ista` misses its `use12(xs)` 5101 (`json.Decodable` on `Array<Never>`); fails the same on main (0592ac400). For the human.
- [x] (filed in todo.md by the human's call) Pre-existing at the checkpoint (7ad7fdd91), found in P3a: `flow.sweep.test.ts` "holds what checking recorded of docs/spec/05-declarations/05-annotations.md:59" reports no flow call of `annotation<Column, S, K>()`; fails the same with P3a's changes reverted. For the human.
- [x] (review p1, resazo) `VariableBinding.join` (inference/system/bounding/binding.ts) settles a key set on a branch of its own that skips `loweredTypes`, so the parameter-kind policy (keep literals; then `sameMember`, union, or `joinOf`) has two homes. Fold it into one: `loweredTypes` takes "keeps its literals" for a member parameter and a key set alike, and `join` only picks the combiner.
- [x] (review p1, resazo) `isOneValue` in `memberParameterValue` (constructs/expressions/access/names.ts) ORs `isLiteralLike` with `isKey`, which overlap on literals and opaque keys; one predicate should say "a String literal each instantiation".
- [x] Review P3a (sava): `lowerInstance` lives in `lowering/lower.ts`; design §3 gives the side request and its lowering one home. Paid in P2: `lowerInstance` and `lowerSideProgram` both lower through `lowerApart` (lower.ts), the one way to lower code run at build time (design §3, as built). clean-dev:no-double-standards
- [ ] Review P3a (sava): with an evaluator, `const e = Error{message: "m", code: "c"}` runs `trace`'s default at build time, so the constant holds the side run's frames, and `` `a ${1}` `` runs `toString`. P3b's §5.1 update must say whether a build-time trace is the intended value, or refuse it. Question for the human. P3b built option (a), the lead's default while the question is open: allowed, §5.1 says the trace is where the build ran the call (conformance `invalid-errors.ista`, `invalid-templates.ista`). Tick once the human confirms; option (b) would refuse it at the call.
- [x] (filed in todo.md by the human's call) Pre-existing, found in P2: `src/live/release-size.slow.test.ts` measures the supplier form's release module at 576,654 raw bytes against its 508,000 limit; the same number on main (0592ac400). For the human.
- [x] (filed in todo.md by the human's call) Pre-existing, found in P2: the form-builder goldens in `test/sweep/slice-2.sweep.test.ts` (order) and `slice-3` (supplier) fail; the same on main (0592ac400). For the human.
