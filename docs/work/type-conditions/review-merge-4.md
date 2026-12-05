```
REVIEW: merge (part 4 of 4: src outside compiler/, test/, .vscode/, docs/spec|arch|reuse against code)
VERDICT: changes required (two small items); the rest approve with debt
```

This is a second witness, not a ruling. Check each finding yourself before acting on it.

Scope read: `47a7fc531..type-conditions` for formatter, editor (language service and lsp), cli,
foundation/diagnostics, definition tests, stdlib, runtime tests, test/, `.vscode/`, and
docs/spec, docs/arch and docs/reuse checked against the code. The non-compiler `src` changes are
small and mostly well placed. The formatter reads canonical conditions through the existing
`FormattingFacts` seam, and editor hover and signatures share one `boundTextOf`. The stdlib and
corpus changes are mechanical. Spec §8.5 and §8.6 match the proposal.

## QUALITY — must fix

1. **Single source of truth / Step back: rename decides which names the language reads structurally by scanning syntax, but proposal 22 made that a resolution fact.**
   `src/editor/language-service/navigation/rename.ts` `namesCalledByName` collects trait members and
   the entries of `Fields` nodes of kind `shape`. Since Rule 1, a declared struct's fields are also
   read by name wherever the struct is converted: `extends Point`, `any(Point)`, `any({ … })`. No
   syntax node marks that.
   **Confirmed by a probe** (a vitest run from the scratchpad, using `navigation.test-kit.ts`):
   ```
   struct Point { x: Int, y: Int }
   struct Point3 { x: Int, y: Int, z: Int }
   fn norm<P extends Point>(p: P) -> Int: p.x          # likewise fn first(p: any(Point))
   fn main() -> Int: norm(Point3{x: 1, y: 2, z: 3})
   ```
   Renaming `Point.x` to `xx` is allowed. It edits only the declaration and leaves `p.x` and
   `Point3.x` alone, so the program breaks: `Point3` no longer meets `extends Point`, and `p.x`
   names nothing.
   Direction: ask the checker which struct types a condition or `any` converts, the way hover asks
   `boundTextOf`. Then refuse those fields as the trait/shape case already does. Don't add a third
   syntax walk for `extends`/`any` operands, because a bare `T: P`, where `P` is an alias of a
   struct, needs resolution too. The fix belongs in the existing `meansMore` refusal and needs no
   new mechanism.
   Cost if unfixed: an editor refactoring silently produces broken code, and every later
   conversion site (proposal 12, `some(C)`) widens the gap.

2. **Docs stay true (D): architecture.md's `format` row doesn't name the new fact.** The proposal's
   implementation notes require "`docs/arch/architecture.md`'s format row names it". The row still
   says `formattingOf` supplies "bare-any groupings and unambiguous alias spellings". It doesn't
   mention `CanonicalConditions` (relations, `joined`; `syntax/types/canonical-conditions.ts`,
   produced by `checker/types/written/spellings/`) or the trait-field-to-getter rewrite. The
   `formatTree(tree, facts?)` signatures were updated; the prose wasn't.

## QUALITY — filed as debt

I didn't edit the tracker because this worktree is read-only. Each item has a proposed tracker
line for the lead to file.

1. **Clean up after yourself (B.7): the migration's safety nets stay on as permanent snapshot tests.**
   `test/case-reductions.sweep.test.ts` and its 115-line JSON say themselves that they were
   "recorded before the migration flips what a case's pattern means … (phases.md §5, step 1)". That
   purpose ended when 5b merged. Now they are a golden snapshot keyed by item order, which
   AGENTS.md ranks below properties, and an unrelated type-match change makes them churn.
   `test/spec-spellings.test.ts` is a grep guard named after one proposal. Its fenced-code check
   repeats what the spec-example parse/check already refuses (`<T is C>` is a parse error). Its one
   lasting check, "the spec cites diagnostic codes that exist", is general and belongs in a file
   named for that.
   → Proposed: *"Q: retire `case-reductions` (P22 migration net) or restate it as a property; move
   the spec-cited-codes check out of `spec-spellings.test.ts` and keep only the prose and
   inline-span vocabulary guards."*

2. **One representation per meaning (No double standards): a shape is shown as a `struct` in three
   editor tables.** `completion/presentation/entity-items.ts` (`['struct', 'shape']`),
   `outline/symbols.ts` (`'struct'`) and `semantic-tokens/name-types.ts` (`named('struct')`) each
   classify `ShapeDeclaration` as a struct. Spec §8.6 says a shape "is a condition, never a type".
   Traits, the other condition, map to `interface`, and so does TypeScript's structural shape.
   **A question, not a defect:** if `struct` was chosen deliberately (an icon for "stored fields"),
   write the reason once in one of the tables.
   → Proposed: *"Q: LSP kind of a shape: `interface` like a trait (§8.6: a condition), or `struct`
   with the reason stated."*

3. **Gap from 7c: the VS Code grammar doesn't highlight `shape` declarations.**
   `.vscode/extensions/ista/syntaxes/ista.tmLanguage.json:87`
   `\b(struct|enum|trait)\s+(Name)` and the storage-type list at line 187 lack `shape`, so
   `shape Priced:` shows as two plain names. `shape` is contextual only before a declaration's
   name, so `\bshape\s+(?=[A-Z])` stays clear of `fn measure(shape: Figure)`.
   `test/vscode-grammar.test.ts` checks the relation words but not `shape`.
   → Proposed: *"B: VS Code grammar lacks the `shape` declaration (contextual before a name)."*

4. **DRY (reuse index): two new `docs/reuse/types-and-fitting.md` citations point at nothing.**
   `checkEntries (…/conditions/entry-rows.ts)`: the export is `rowEntries`.
   `sameConditionSpelled (…/condition/index.ts)`: it is defined in `condition/keys.ts`. Q55 already
   tracks the general drift (no check holds reuse citations to the code). These are two new
   instances of it. Fix them now, since the index is the DRY tool.

5. **Correctness nit: completion offers `exactly` after a type parameter's name**
   (`completion/places/grammar/position.ts` `followsBinderName` offers all of
   `conditionRelations`), and `type.test.ts` asserts it. Rule 2 says `exactly` on a type parameter
   or an associated type is always an error. Offer it only after `infer V`.

6. **Nit (dead indirection):** `relationWords` in `src/formatter/types.ts:189` maps each
   `ConditionRelation` to its own spelling. `ConditionRelation` is already the word
   (`(typeof conditionRelations)[number]`), so print `relation` directly.

7. **Nit:** the new completion tests (`completion/places/type.test.ts`) still name their example
   trait `Shape`. The spec renamed it to `Figure` because `shape` is now a word, and
   `spec-spellings` forbids `trait Shape` in docs. Rename it in tests too, so a reader doesn't
   take it for a shape.

## CORRECTNESS

1. Rename (must-fix 1 above) is the one confirmed defect.
2. **PLAUSIBLE, not probed:** the probe's rename didn't touch `p.x` under `P extends Point`, so
   `p.x` doesn't denote `Point.x`. Go-to-definition, references and hover-docs from such a read
   probably land nowhere. Same root as must-fix 1: the conversion keeps no link back to the
   declared field.
3. The `hint` severity is consistent end to end. `isProblem` filters it in the CLI (render,
   summary and exit code), the LSP maps it to `DiagnosticSeverity.Hint`, and `run`/`build` exit on
   the compile result, not on the diagnostic count. No issue.

## INTEGRATION (my part)

- Formatter ↔ checker seam: `CanonicalConditions` is a plain data contract in `syntax/types`,
  produced in the checker and read through `Printer.facts`, the same pattern as `AnyGroupings`.
  The `Fields` printer combines the written kind (`fieldsKindOf`) with the printed site
  (`bracesSiteOf(…, printedRelation)`). This correctly adds or drops `struct` when a rewrite moves
  braces between sites (`T within {…}` → `T: struct {…}`). `condition-rewrites.test.ts` holds this
  as the proposal's property. Good.
- Editor ↔ checker: hover and signatures both read `checker.lookup.boundTextOf`, one home. Good.
- The phase split left no duplication I could find in my part between 7b (formatter) and 7c
  (editor). The test kit's `isWrittenAsField` (format.test-kit.ts) restates "a getter requirement
  in field form" field by field. It is test-only, so it can stay, but it will drift from the
  printer's `FieldDeclaration` rule if that rule changes.

## ARCHITECTURE DOC

Needs updates:
- the `format` row: `formattingOf` also gives canonical conditions (`CanonicalConditions`), and a
  trait's `x: T` prints as its getter (must-fix 2);
- docs/reuse/types-and-fitting.md: the two stale citations (debt 4).
The rest of what I checked is accurate: the conditions section, the `check` row's `boundTextOf`,
definition.md's rename from "shape" to "anonymous struct", and the reuse entries for `isProblem`
and the hint severity.

## ROOT CAUSE

Proposal 22 moved a fact from syntax to resolution: whether a struct's fields are read by name
now depends on what a name resolves to (`extends P`, `any(P)`, a bare `T: P` through an alias).
The editor tools that predate it, rename above all, still infer "read structurally" from node
kinds (`StructConstraint`, now `Fields` of kind `shape`). The phases renamed node kinds in those
tools mechanically (`StructType`→`Fields`, `TypeParameter`→`TypeBinder`) but never asked whether
each syntax-driven decision was still decidable from syntax. The formatter faced the same question
and answered it the right way: facts from the checker, through a seam. Rename needs the same
treatment. For future grammar changes, the review question for editor code is "does this decision
still depend only on syntax?", not "do the node kinds still compile?".
