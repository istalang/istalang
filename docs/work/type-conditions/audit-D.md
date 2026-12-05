---
description: type-conditions quality audit part D — simplification findings in src outside compiler/checker (parser, syntax, binder, lowering, formatter, editor, cli); read before a cleanup pass on proposal 22's non-checker code
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [audit, type-conditions, simplification]
---

# Audit D: type conditions outside `compiler/checker/`

Scope: `47a7fc531..HEAD`, everything under `src` except `compiler/checker/`, non-test code. Tests are covered only where they are plainly redundant. Findings are ordered by estimated lines removed. Estimates are approximate. This is a second witness, not an instruction: check each finding yourself before acting on it. A **question** marks a choice that may be load-bearing.

## Findings

### 1. A trait's `x: T` survives as its own node, though it means only the getter requirement (about 60 lines, question)

- **Where:** `FieldDeclaration` (`syntax/types/structs.ts`) is built by `parseField` (`parser/grammar/parts/types/structs.ts`).
  - The formatter rewrites it into the getter: the `FieldDeclaration` printer in `formatter/types.ts`.
  - The test kit undoes that rewrite: `getterRequirementOf` and `isWrittenAsField` in `formatter/format.test-kit.ts`, about 35 lines.
  - Every consumer keeps a second branch for it next to the getter's: `trait-record.ts` (two arms), the binder's `declarations.ts`/`types.ts` (`isField`), and in the editor `symbols.ts`, `declared-name.ts` `memberWords`, `name-types.ts` and the `placeholder` declaring kinds.
- **Problem:** Proposal 22 Rule 1 gives the form exactly one meaning, `fn get x(self: Self) -> T`, and `ista fmt` always writes it that way. The node therefore carries nothing the getter doesn't, which makes it two shapes for one concept.
- **Fix:** Desugar at parse into the getter's `FunctionDeclaration`, so the canonical form is normalized once at construction. Then delete the node kind, the formatter printer, the test-kit normalization and the consumer branches.
- **Question:** The synthesized `self: Self` parameter would need spans. Check that hover's `writtenText` and semantic tokens behave on fabricated nodes; if they don't, the node is load-bearing.
- **Principles:** No double standards; normalize at construction.

### 2. Two readers of "the name a declaration declares" (about 12 to 40 lines)

- **Where:**
  - `nameDeclaredBy` and its 12-line `NameDeclaring` union, in `syntax/declarations/associated-types.ts`.
  - `declaredFieldName` and its `DeclaringField` union, in `syntax/declarations/fields.ts`.
  - Each differs from plain `.name` in one kind only: `RequiredAssociatedType` reads `.binder.name`, and `FieldEntry` reads `.field`.
  - Both are new in this diff. The editor uses both (`reading/declaring-node.ts` calls one for `field` and the other for `type`).
- **Problem:** `nameDeclaredBy` has nothing to do with associated types; it reads the name of every declaration, so it is in the wrong module.
- **Fix:** Merge both into one name reader in a neutral home, such as `syntax/declarations/index.ts` or `tree/`, and drop one union. That saves about 12 lines.
- **Root fix (question):** `RequiredAssociatedType` only wraps a `TypeBinder`. If the trait member were the binder itself (`TypeBinder` made `Annotatable`, its span starting at `type`), the wrapper, the reader's special case, and every `.binder` hop would go. That covers `parseRequiredAssociatedType`, `module-bindings.ts` listing both `member` and `member.binder` for one name, and `bindTrait` reading one name two ways on adjacent lines, about 30 more lines.
- **Principles:** DRY; cohesion.

### 3. Completion re-derives "does a condition stand here?" with a climb of its own (about 25 lines, question)

- **Where:** In `editor/language-service/completion/places/type.ts`: `askedAt`, `outsideMeets`, the `Asked` union and `relationsStarting`.
- **Problem:** `syntax/types/conditions.ts` `bracesSiteOf` (through `climbPast`/`passingKinds` and `partSiteOf`) already owns the rule for whether a position is a type site or a condition site, with the same arms: `AnyType`, an `extends` operand, a bare part read through `bareReadingOf`. Completion climbs past `MeetType` only, while the syntax rule passes `UnionType`, `OptionalType` and the rest. So `T: Status | ‸` may offer no trait where braces at the same spot would read as a shape.
- **Fix:** Generalize `bracesSiteOf(tree, node: FieldsNode)` into `siteOf(tree, node: SyntaxNode)`. Offer traits where `siteOf(...) === 'condition'`. Offer relation words only at a nested position, or directly under a bare part (`relationsAt`).
- **Question:** At a nested position under `within`, completion offers traits while braces there read as a struct type. Decide whether that difference is intended before merging the two rules.
- **Principles:** No double standards; DRY.

### 4. Declaring a type binder's name is written 5 times (about 10 lines)

- **Where:** `binder.declare(scope, X.name, typeEntity(binder.module, X), { convention: 'type' })` appears in:
  - `binder/constructs/declarations.ts`: `defineTypeParameters` and the associated-types loop.
  - `flow.ts`: `underFields`.
  - `types.ts`: `bindMappedField` and `declareInfers`.
- **Fix:** One `declareTypeName(binder, scope, declaration)` in `constructs/types.ts`.
- **Principle:** DRY.

### 5. "Union: each member, else the one value" is written twice in `lowering/flow/places/parts.ts` (about 12 lines)

- **Where:** `readBehind` (`laidOut.kind === 'union' ? eachMember(…fittedBehind) : fittedBehind(handle)`) does the same as `stepRead`'s field case together with `membersFieldRead`.
- **Fix:** Add `eachMemberOrSelf(context, value, { result, span }, read)` next to `eachMember` in `values/members/index.ts`. Delete `membersFieldRead` and the `fittedBehind` closure. `values/into-any.ts` `convertedIntoAny` has the same shape and can use the helper too.
- **Principles:** DRY; contain complexity.

### 6. A member call fits its arguments in two stages (about 12 lines, question)

- **Where:** In `lowering/synthesized/trait-objects.ts`, `memberCalled` fits the arguments to the met instantiation (`fittedArguments`), then to the witness (`emitWitnessCall`). It rebuilds `passedAs` only to join the two stages.
- **Fix:** If fits compose, fit the `called` types straight into the witness in one pass.
- **Question:** If the checker's fit isn't transitive, the two stages are load-bearing.
- **Principle:** No double standards.

### 7. `parseJoined`, `parseMeet` and `UnionReport` are a general API with one caller (about 10 lines)

- **Where:** `parser/grammar/parts/types/conditions.ts`. Only `any(…)` uses them.
- **Fix:** Move them into `parts/types/any-types.ts` and report `unionInsideAny` directly. That deletes `UnionReport`, its parameter, the `parseOperandsOfAny` wrapper and the banner bullet about it.
- **Principles:** Step back (no nameable second caller); cohesion.

### 8. `compile.ts`: two one-line wrappers (about 8 lines)

- **Where:** `anyGroupingsOf` is exported, yet used only by `formattingOf` and `checker/types/written/type-operators.test.ts`. `canonicalConditionsOf` is private. Each forwards `xIn(writtenInProgram(...))`, so `formattingOf` also builds `WrittenIn` twice.
- **Fix:** In `formattingOf`, build `writtenInProgram` once and call both `…In` functions on it. Delete both wrappers, and point the test at `formattingOf(...).anyGroupings`.
- **Principle:** Deep modules (shallow forwarding wrappers).

### 9. `rename.ts` gathers names read by name from two sources (about 8 lines)

- **Where:** `namesCalledByName` (`editor/language-service/navigation/rename.ts`) walks syntax trees for trait members' names, but asks the checker (`lookup.fieldsReadByName`) for shapes' entries.
- **Problem:** "The names a type meets a condition by" has two homes, one syntactic and one resolved.
- **Fix:** Have the checker query also return trait requirements' names (rename it to `namesReadByName`), and delete the tree walk.
- **Principles:** DRY; one home per rule.

### 10. One-use `BinderSite` constants, one of them with a dead field (about 6 to 15 lines)

- **Where:**
  - `loopKey.named` (`parser/grammar/parts/field-headers.ts`) is never read, because `parseKeysHeader` always passes `written`. Otherwise `loopKey` equals `mappedKey` (`parts/types/structs.ts`).
  - The constants `typeParameter`, `requiredAssociatedType` and `inferVariable` are each used once.
- **Fix:** Merge the two key sites into one exported constant, and optionally inline the three one-use constants.
- **Principles:** Dead code; DRY.

### 11. `rename.ts` `structTypeFieldsOf` is a local plural of `structTypeFieldOf` with one caller (about 6 lines)

- **Where:** `editor/language-service/navigation/rename.ts`. Its only caller maps the result to names.
- **Fix:** Inline it as `node.entries.flatMap((e) => e.kind === 'FieldEntry' ? structTypeFieldOf(e)?.name.text ?? [] : [])`, and drop the helper and the `StructTypeField` import.
- **Principle:** Wrappers that earn nothing.

### 12. "The kind of the braces holding an entry" is computed 4 times (about 5 lines)

- **Where:**
  - In `syntax/types/conditions.ts`: `bareReadingOf`'s `FieldEntry` arm, `holdsPosition`'s `FieldEntry` arm, and `atNestedPosition`'s `parentOf` hop.
  - In `editor/language-service/navigation/rename.ts`: `sharesAnonymousStruct`.
- **Fix:** One `entryBracesKindOf(tree, entry)`.
- **Principle:** DRY.

### 13. `FieldReadOf.name` exists only for an error message (about 5 lines)

- **Where:** `lowering/values/required-fields.ts` `storedField` gets both `read.name` and `met.field`, the same field twice.
- **Fix:** Drop `name` from `FieldReadOf` and its two callers (`parts.ts` `partRead`, `trait-objects.ts` `anyFieldEntry`), and use `field` in the `unreachable` text.
- **Principle:** One representation per meaning.

### 14. `bindTypeBinder`, `bindBinderAhead`, `bindBinderBehind` and `bindParts` are layered more than they need (about 5 lines)

- **Where:** `binder/constructs/types.ts`. `bindTypeBinder` comes down to `bindCondition(node.condition)` plus the default.
- **Fix:** Write it that way. Keep the Ahead/Behind split only for `defineTypeParameters`, and fold `bindParts` into `bindCondition`.
- **Principle:** Avoid shallow units.

### 15. Smaller ones (about 3 to 4 lines each)

| Where | What | Principle |
| --- | --- | --- |
| `trait-objects.ts` (×2), `fits/index.ts` (×2) | `headerAt(name, site.module, site.span)`: pass the `Site` | Bundle arguments that travel together (E) |
| `fits/index.ts` `wrappingEntry` | `resultConversion` is computed twice: let `fittedResult` handle `'resolved'` and call it unconditionally (first check that witness callers can't reach `'resolved'`) | Single source of truth |
| `binder/constructs/types.ts` `checkFieldNames` | Typed as `{ kind: string }[]`, so it needs `isField`/`isFieldEntry` guards: type it as the real union and narrow inline | Interface discipline |
| `hover/hover-code.ts` `membersOf` | The `ShapeDeclaration` arm repeats the struct arm's `flatMap(Invalid ? [] : writtenText)`: pick the member list per kind, then map once | DRY |
| `formatter/format.ts` `formatModule` | Its `facts` parameter is never passed by any caller: drop it (this diff renamed it, so the scout rule applies) | Dead code |
| `syntax/types/conditions.ts` | `inInferCondition` and `relationsAt` both test `TypeBinder` under `InferType`: share one predicate | DRY |
| `parser/…/types/conditions.ts` `relationWords` | Exists only to drop `in`, which `relationAt` special-cases anyway: one `conditionRelations.find(...)` | Needless complexity |
| `parseBraces`, `parseFieldBlock`, `parseShape` | `{ kind: 'Fields', isStruct: false, … }` is built 3 times: one small constructor | DRY |
| `parseEntryCondition` | Repeats `structFieldType`'s "line break opens a block" rule: pass `(each) => structFieldType(each, start)` | DRY |
| `formatter/types.ts` `conditionDoc` | The bare and keyword branches differ only in separator and term printer: one `join` | Readability |
| `lowering/calls/fitted-calls.ts` `fittedArgument` | Narrows the register twice: one ternary, or reuse an existing `registerOf` | Readability |
| `formatter/types.ts` above `printedRelation` | Orphaned doc comment "The word each relation is written with.": delete | Readability |

### 16. Comments that misinform (no lines saved)

- The banner of `syntax/types/structs.ts` says the parser reports a shape's entry where a struct type's stands and leaves it out, and that `structTypeFieldOf` "fails loudly". In fact the parser keeps the entry, the checker refuses it, and the function returns `undefined`.
- The banner of `parser/grammar/expressions/precedence.test-kit.ts` names `anonymousStructOf`, but the function is still `shapeOf`.
- `lowering/functions/fits/index.ts`: `baseOfAll` was moved to the end of the file unchanged. That is pure churn in a behaviour commit; revert the move.

## Root causes

- **Wrappers kept where the data could carry the difference.** `RequiredAssociatedType` around a `TypeBinder`, and `FieldDeclaration` beside the getter it means, each add a second shape for one concept. Every consumer then carries an extra branch or an extra name reader (findings 1 and 2). The proposal unified the grammar; the tree still has two nodes for each of these concepts.
- **Site rules leak out of their home.** `conditions.ts` is meant to be the one home of "what does this site read braces or a bare type as". Completion (finding 3), rename (findings 9 and 12) and parts of the checker (`fields-read-by-name.ts` re-splitting `&`/`|` "as the resolver takes it") each re-derive a slice of the rule with their own climb. The editor should ask one generalized site query, not re-encode it.
- **Lowering's union dispatch has no single entry.** `onEachMember`, `eachVariant` (made public in this diff) and `eachMember` take different argument orders for the same "switch into one register" job. Finding 5 is one symptom; pick one shape.

## Total

About 180 to 240 lines. The upper end depends on the question findings: 1, 2's root fix, 3 and 6.
