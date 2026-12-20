---
description: uikit-docs debts — read before closing the task
status: active
applies_to: examples/hosted-app/uikit
last_updated: 2026-12-20
---

- [x] knip reports unused `calledContext` (src/compiler/lowering/calls/contexts.ts) and `BoundParameters` (src/compiler/checker/resolution/choosing/binding/binding.ts), predating this task (found in P1).
- [x] P2, when `doc` becomes required: delete the optional-doc plumbing P1 added in two styles (`documented()` in kit/ista-types.ts, the `...(x !== undefined && { doc })` spreads in kit/schema.ts) and `above()`'s undefined branch (review p1).
- [x] P2: schema banners must carry file-specific decisions only; the P1 sentence "X's props and help … isn't repeated here" is boilerplate, not to be copied into ~50 schemas (review p1).
