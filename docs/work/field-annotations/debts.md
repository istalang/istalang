---
description: debts field-annotations made or found — each paid before the task is done, or decided by the human
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-21
last_updated: 2026-12-21
tags: [debts, annotations]
---

# Debts

- [x] Pre-existing, found in P1 (human: already in todo.md, "Red on main"): `test/conformance/08-generics-and-traits/02-traits/never.ista` fails on main as of ab969f562 (its marked 5101 at `use12(xs)`, line 111, is no longer reported). Not caused by this task; for the human to decide.
- [x] Found in P2 review (paid in P2, reopened): `noneOf`/`oneValueIn` (`lowering/values/members/index.ts`) writes `none` (and any one-value member) as a constant wrapped into its union by an instruction, not as one union-member constant, so instances or field-loop passes differing only in `none` vs a value never fold. P2 writes `annotation`'s `none` as a `member` constant form through `constantValue` for that reason; the cause is `oneValueIn`. Pay by making a one-value member held in a union a member constant there, so every `none` folds and `annotationValue` can use `noneOf`. A change across all of lowering. Human: fix it in this task, replacing the workaround (P2 reopened). Paid: `memberValue` writes a one-value member as the union's constant; `annotationValue` uses `noneOf`.
- [x] Made in P1, found in P3 (paid in P3): knip reports `isAnnotatedField` (`src/formatter/layout/item-lines.ts`) as an unused export: it is used only in its own file, so the `export` goes.
- [x] Pre-existing, found in P3 (human: filed in todo.md): knip reports `nestedContext` (`src/compiler/checker/constructs/closures/nested-functions.ts`, from c420c882d on main) as an unused export. Not caused by this task; for the human to decide.
- [x] Made in P3, found by its review: `DeclarationAnnotations<Value>` (`program-interface/declaration-annotations.ts`) hand-writes the shape the format's zod `declarationAnnotations` (`definition/formats/interface.ts`) already defines, as `ExportedConstant<Value, Held>` does for constants: one shape, two homes kept equal by a comment. Pay by deriving the described form from the format type (or one generic home both read), for constants and declarations together. (paid in P3: the format's zod shape is generic, `DeclarationAnnotations` is its output; `ExportedConstant` differs from the format's `constant`, holding the declaration and a whole described value, so it stays)
