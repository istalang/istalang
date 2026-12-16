---
description: debts async-sugar-static-starts made or found, each paid before the task is done
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [debts, marks, starts]
---

# Debts

- [x] B904 (merge review): a module declaring `Persistence` (already 4008) cascaded onto every unmarked async head with 5612 ("with type parameters"), 5692 ("'async' is no mark"), 5613 in its body and 5100 at its callers. The implicit bound was named from the module's top level, so the module's own `Persistence` captured it. Paid: the binder names the bound from the universe, past the module's declarations, so linking resolves it to the prelude's `Persistence`, and only the 4008 remains (test/conformance/09-marks/02-mark-parameters/invalid-implicit-mark-bound.ista).
