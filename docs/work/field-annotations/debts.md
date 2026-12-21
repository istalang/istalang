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
- [x] Found in merge review (paid in P2, reopened): the flow `Computation` `annotation` (`checker/surface/flow/flow-ir.ts`) tells a field's query from a declaration's by whether `key` is present, and `answerOf` (`lowering/flow/annotation-values.ts`) branches on `key !== undefined` (AGENTS: one representation per meaning). Pay by giving each its own shape (`target: { kind: 'field'; key: Type } | { kind: 'declaration' }`), so lowering dispatches on it; while there, a key that isn't a literal once concrete is `unreachable`, not a silent `none`, and `TypeName`'s `Answer` drops its identity `concrete` for the default one.
- [ ] Question from merge review, for the human: an enum's `declaration` in the interface's `annotations` is always `[]` (enum declarations take no tool annotation, `placements.ts` `any`), so the format carries a field no program can fill. Either let enum declarations be annotated (an ORM's enum-typed column) or give enums `{ variants }` only.
- [ ] Question from merge review, for the human: `const t = annotation<Table, User>()` is error 5026, though §5.5 says the value "is decided at compile time … so it costs a constant". Either §5.1 admits it as a compile-time value, or §5.5 says it isn't one.
- [ ] Pre-existing, found in P4: `src/compiler/checker/rules/computation/index.ts` is 403 lines on the task branch before P4 (AGENTS: 400 at most); P4 adds one import (404). Pay by moving a cohesive part of the walk (named functions and witnesses, `#namedFunction`/`#soleWitness`) to a module of its own.
- [ ] Pre-existing, found in P4: `npm run cohesion` fails on the task branch before P4 (49a149ecc), in files P4 doesn't touch: wide `checker/resolution/conformance/witnesses/declared-witness.ts` (11 exports) and `checker/types/type/alias-uses.ts` (11), and the `--contract src/compiler/lowering/tables/entry-parameters.ts` entry decides nothing. Not caused by this task; for the human to decide.
