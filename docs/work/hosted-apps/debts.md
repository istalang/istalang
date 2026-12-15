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

- [ ] P6: `==` and a map's key lookup walk whole values without spending fuel (§14 *Budgets*): the walk lives in `foundation/language`'s `ValueSemantics`, which the compiler shares, so charging it needs a counting seam there. Until then a loop comparing or keying by a large value does O(fuel × size) work in one step.
