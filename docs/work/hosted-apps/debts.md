---
description: debts the hosted-apps task made or found, each paid before the task is done; read before closing a phase or the task
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [debts, hosted-apps]
---

# Hosted apps — debts

- [ ] P6, owned by P6 (2026-12-15): integer arithmetic on huge `Int`s spends a unit per operation whatever the operands' size; `x = x * x` grows digits exponentially, so a few dozen turns reach the engine's BigInt limit (which panics) after seconds of work. Charging by the operands' bit length needs their size, which a bigint doesn't give in constant time; decide with the tech-lead whether a size-bounded cap is worth it.
- [ ] Found by P6 (pre-existing on main `f29312e31`): `test/examples.test.ts` "bpms-app passes its suites" fails with `ista: no test found.`, since `examples/bpms-app` has no `.test.ista`. P7's end-to-end test gives it one.
