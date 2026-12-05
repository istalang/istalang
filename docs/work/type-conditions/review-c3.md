---
description: review of cleanup fork c3 (type-conditions, audit D and C#8) — verdict, findings and skip assessment; read before landing tc-c3
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [review, type-conditions, cleanup]
---

# Review: cleanup fork c3

REVIEW: phase c3 (cleanup), diff `925dcb91c..HEAD` (`65f21a1a3`)
VERDICT: approve with debt

This is a second witness, not an instruction. Check each point yourself and decide.

## Summary

- **Lines:** about 158 fewer (+373 / −531), docs included.
- **Applied:** D3, D4, D5 (including `encoder.ts`), D7, D8, D9 and C#8, D10, D11, D12, D13, D14, most of D15, and D16's banners.
- **Skips:** the reasons given for D1, D2's root fix, D6, D15 `headerAt`, `resultConversion`, `fittedArgument` and the `Fields` constructor, D16's `baseOfAll`, and `convertedIntoAny` all hold.
- **Audit error:** D15 claimed `formatModule`'s `facts` parameter was never passed. `test/condition-rewrites.test.ts` did pass it, and the fork handled that correctly by moving the test to `formatCheckedModule`.

The result is cleaner and conforms to the audit:

- One name reader (`nameDeclaredBy`) lives in a neutral home.
- One site rule, `siteOf`, now serves braces, the formatter and completion.
- `namesReadByName` takes its operands apart through the checker's own `operandsJoinedIn` and `namesCondition` instead of a private walk.
- `declareType` and `eachMemberOrSelf` each replace repeated blocks.

## Quality: must fix

None blocking.

## Correctness

### 1. Completion behaviour changed without a test

**Location:** `editor/language-service/completion/places/type.ts`

**What changed:** The old `askedAt` climbed past `MeetType` only. `siteOf` also passes `UnionType`, `OptionalType`, `ParenthesizedType` and the other passing kinds. So `fn f<T: Status | ‸>` (and `T: (‸)`, `T: ‸?`) now offers traits where it offered none before.

**Assessment:** This is the inconsistency audit D3 named, and the new behaviour matches the spec (`T: Status | { id: Int }`: each part by its kind). Still, cleanup.md says behaviour stays, and no test pins the change.

**Fix:** Add one completion case, a trait offered after `T: Status | `. Either mention it as an intended alignment in the report, or split it into its own `fix(completion)` commit.

**Principles:** B.5 (behaviour and structure kept apart); test went red before the fix.

### 2. A completion path that answered `undefined` now throws (question)

**Location:** `type.ts`, `parsed.chain.at(-2) ?? unreachable('A type place writes a type.')`

**What changed:** The old code tolerated an undefined holder. The `followsNew` fallback place returns before this line, and `roleIn`'s `isWrittenType` places hold the type at `at(-2)`, so the invariant looks real.

**Risk:** If any role path yields `'type'` with a shorter chain, completion now crashes instead of degrading.

**Fix:** Confirm the invariant, or keep it tolerant. The invariant is in the right place if it holds.

## Quality: filed as debt (small, fix in passing if convenient)

1. **Stale TSDoc on `FieldReadOf`.** `lowering/values/required-fields.ts` still says "the value read, the field's name, and the type the read gives". The name is gone (readability, scout rule).
2. **Stale reuse line.** In `docs/reuse/syntax-and-trees.md`, the `structTypeFieldOf` entry still says "failing loudly on a shape's entry". The banner of `syntax/types/structs.ts` was corrected to "answers undefined", and the reuse line should match (D: code wins, fix the doc).
3. **Kind checked twice in `hover-code.ts` `membersOf`.** The merged `StructDeclaration…ShapeDeclaration` arm re-tests `declaration.kind === 'ShapeDeclaration'` inside the switch. It works, but the switch already dispatched on that kind. A two-line `ShapeDeclaration` arm feeding a shared `writtenMembers(tree, members)` would read more plainly. Nit; keeping the current form is fine.
4. **Two shapes for one binder site.** `keySite` is an exported constant, while the other three `BinderSite`s are now inline literals at their single callers. That is consistent with "inline the one-use ones", so this is no defect. Noting it so a fifth site doesn't re-add named constants.

## Integration

- `nameDeclaredBy` in `syntax/declarations/index.ts`: every former caller of `declaredFieldName` and `nameDeclaredBy` was moved. No barrel was introduced; it is a definition, not a re-export.
- `namesReadByName` versus the old `fieldsReadByName` plus rename's tree walk:
  - `operandsJoinedIn(…, boundJoins)` also splits parentheses, as `unparenthesizedType` did.
  - `namesCondition` (through `bareJoins`) additionally skips `T?` over a trait and braces. The braces are already covered by the `Fields` arm.
  - Both changes only skip work that yielded nothing, so the result is unchanged.
  - Trait names are now collected through `nodesUnder` rather than top-level items; traits are top-level only, so the result is the same.
- `stepRead`'s field case keeps `result` optional for a non-union, so it rightly uses `eachMember` directly rather than `eachMemberOrSelf`.

## Architecture doc

The `architecture.md` and reuse index edits are accurate, apart from debt item 2.

## Root cause

None new. The two remaining root causes from audit D (a wrapper node beside `TypeBinder`, and `FieldDeclaration` beside the getter it means) were skipped with sound reasons tied to positions and dispatch. They stay open for a later pass, not this cleanup.
