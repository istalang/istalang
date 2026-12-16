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

## Start names (merge review)

- [x] Q245 (from the merge review). A host's start name was read by two hand-built layers. `start-name-text.ts` rewrote module-qualified types to bare names by regex and offsets. `start-instances.ts` (`unreadNames`, `partEntity`) bound each type path by hand. Paid by splitting by meaning:
  - A *name*'s type arguments are now source syntax only. They are parsed as the language's and bound at the entry module's top level, with no qualifiers and no rewrite.
  - A *key*'s type arguments bind every parameter, a mark's implicit one included, through the code kind a call settles it by. Each qualified type binds to what its module declares.
  
  What stays is the qualifier rewrite, confined to keys, and the binding of type-argument names, because the binder never sees them. The rejected alternative is a reader of the key grammar beside `keyTypeText` that resolves `KeyType`s back through module exports. That would be a second type resolver beside `resolveType`'s, and `keyType` is lossy on purpose: it drops a function type's `&` parameters and packs, and spells a recursive type by its table key. Both reasons are recorded in `start-name-text.ts`'s banner.
