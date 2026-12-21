---
description: debts orm-foundations made or found — each paid before the task is done, or decided by the human
status: active
last_updated: 2026-12-21
---

# orm-foundations: debts

- [ ] Pre-existing at the checkpoint (7ad7fdd91), found in P3a: conformance `08-generics-and-traits/02-traits/never.ista` misses its `use12(xs)` 5101 (`json.Decodable` on `Array<Never>`); fails the same with P3a's changes reverted. For the human.
- [ ] Pre-existing at the checkpoint (7ad7fdd91), found in P3a: `flow.sweep.test.ts` "holds what checking recorded of docs/spec/05-declarations/05-annotations.md:59" reports no flow call of `annotation<Column, S, K>()`; fails the same with P3a's changes reverted. For the human.
- [ ] Review P3a (sava): `lowerInstance` lives in `lowering/lower.ts`; design §3 gives the side request and its lowering one home, `compiler/lowering/side-programs/`. P3b moves it there (beside P2's request), so there is one way to lower code run at build time. clean-dev:no-double-standards
- [ ] Review P3a (sava): with an evaluator, `const e = Error{message: "m", code: "c"}` runs `trace`'s default at build time, so the constant holds the side run's frames, and `` `a ${1}` `` runs `toString`. P3b's §5.1 update must say whether a build-time trace is the intended value, or refuse it. Question for the human.
