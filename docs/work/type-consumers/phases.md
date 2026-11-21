---
description: type consumers phase details — the answer contract (A), the value-query contract and its consumers (B), pattern coverage on the algebra (C), file ownership and the rows each phase must turn red then green — read with plan.md before building or examining a phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [plan, type-consumers]
---

# Type consumers — phases

Paths are under `src/compiler/checker/` unless they start with `src/` or `docs/`. Names below fix
the shape the phases code against; an implementer may rename within it and reports the rename.

## A. Answers

**Contract** (`types/type/answers.ts`, owned by A):

```ts
/** Holds where a choice is made now: a yes; past its budget only where `rules` say it holds. */
export function mustHold(answer: Answer, rules: BudgetPolicy): boolean;
/** Not ruled out: anything but a no; past its budget unless `rules` say it doesn't hold. */
export function mayHold(answer: Answer, rules: BudgetPolicy): boolean;
```

A site that asks no budget question passes the plain policy (a budget answer never holds), so
`mustHold` there is today's `isYes`, and `mayHold` today's `!isNo`. One policy per question, not per
site: the two exhaustiveness sites (`remaining.ts`, `outside-values.ts`) and the two "may hold none"
sites (`fitting/unwrapped.ts`, `src/compiler/lowering/flow/operations.ts`) agree after A.

**Sites.** Every `isYes`/`isNo`/`holdsNow`/`rulesOut` caller (about 45), and the direct reads of
`budgetAnswer`/`'notYet'` in `resolution/type-matches/` and `types/written/pattern-types.ts`; a read
that exists to report 5381 stays and says so.

**Bug 5.** `types/inference/relate.ts` and `equal.ts` answer `pendingAnswer` for a computed type
holding a variable, but a meet or difference holding one falls to a definite no. Row: a call whose
argument type is a meet (or difference) over an inference variable that a later argument settles.

## B. Value queries

**Contract** (new folder `types/queries/`, a layer above `types/traits`, owned by B):

```ts
interface ValueField { readonly name: string; readonly type: Type; readonly writable: boolean }
interface ValueItem { readonly type: Type; readonly writable: boolean }
fieldsOf(checker, type): readonly ValueField[]        // every field a value of `type` reads
fieldOf(checker, type, name): ValueField | undefined
itemsOf(checker, type): readonly ValueItem[] | undefined
keysOf(checker, type): Type                           // keyof
requirementsOf(checker, type): readonly Requirement[] // with today's origins
presentPartOf(type, rules): Type | undefined          // what it is where it isn't none
awaitsInstance(type): boolean                         // its layout is decided per instantiation
```

Each answers for every `Type` kind through a kind-keyed table: a difference reads its left side
(writable only where its right side holds no tuple), a meet its parts laid out as structs, shapes or
tuples, met (writable only where a struct constraint names the field), an `any(…)` and a type
parameter through their constraints, a union through its members where each has it.

**Consumers moved onto it:** `types/traits/known-fields.ts`, `struct-keys.ts` (`fieldTypeOf`,
`keysOf`), `wiring/program/program-type-rules.ts` (`fieldType`, `keysOf`), `surface/checked-field.ts`,
`resolution/calls/places.ts` (writability), `resolution/choosing/candidates.ts` (requirement holders),
`rules/flow/build/parts.ts`, `constructs/expressions/literals/tuples.ts`, `lookup/members.ts`,
`src/editor/language-service/completion/` (member and pattern places), `fitting/unwrapped.ts`.

**Collapsed or renamed:** the five field routes and `lookup`'s `fieldsOf` into `fieldOf`/`fieldsOf`;
`isOpaque`/`awaitsInstantiation`/`layoutDecided` into `awaitsInstance` (keep a second only if it
asks a different question, named for it); `lowering/values/members/holdings.ts` `laidOutAs` into
`unfolded`; the four exported names with two meanings (`membersOf`, `fieldOf` in lowering,
`memberUnionOf`, `partsOf`).

**Rows, red first:** bugs 1–4 as written in `plan.md`; plus a write through each of the forms
`readOnlyPart` refuses today, still refused, and a field a struct constraint names, still writable.

## C. Pattern coverage

**Contract** (owned by C): the algebra answers which values of a type a pattern's constructors leave
(today `algebra/constructors-of.ts` plus `exhaustiveness/outside-values.ts`' own walk); exhaustiveness
(`exhaustiveness/*.ts`) and selection (`walk/selections.ts`, `types/written/pattern-types.ts`) read
only that. The answer is memoized by the type's key (`identity/`), never stored beside the type.

**Rows:** every existing exhaustiveness and pattern test unchanged; a nested difference, a meet over
a type parameter, and a recursive type give today's missing and unreachable cases; a recursive
subject 120 levels deep checks within the slow suite's per-test limit.

## Shared files

`docs/work/tracker.md` and `docs/reuse/types-and-fitting.md` are touched by B and C: B owns the
reuse table, C adds its row to it; both rebase over the other, the conflicts are line-level.
`answers.ts` is A's; B and C only call it.
