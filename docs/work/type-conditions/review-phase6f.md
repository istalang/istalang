---
description: Review of type-conditions phase 6f (decision 35's shared-field reads and literal-test narrowing on union types and union conditions; B247 per decision 36), diff 40c7482f4..59445a993 — read before fixing 6f or merging phase 6
owner: type-conditions
status: active
applies_to: src/compiler/checker/types/traits/fields, src/compiler/checker/types/traits/conditions, src/compiler/checker/constructs/narrowing, src/compiler/checker/types/inference, src/compiler/lowering/flow/places/parts.ts
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, narrowing, unions, inference]
---

# Review: phase 6f

```
REVIEW: phase 6f
VERDICT: changes required
```

This is a second opinion, not a ruling. Check each point yourself and decide.

What works (I checked it): union-type and union-condition reads, `is` and `match` narrowing,
read-only writes, nested holders (`b.s.kind`), and runtime reads where `kind` sits at a different
position in each member. I also checked generic members (`Box<Int> | Box<String>`). B247
(`get3(Wrap{value: [1]})`) infers `V = Int`.

## QUALITY — must fix

1. **DRY / One way per problem (decision 35 says "one mechanism").** The idea "a field every
   member names" lives in five places and has two definitions:
   - Union type, read: `memberFieldOf` (`field-reads.ts`) calls `fieldOf` on each member and
     keeps only stored fields.
   - Union type, type: the new `union` branch of `fieldTypeOf` (`field-types.ts`) calls
     `fieldType` on each member, with no stored-field check.
   - Union condition, read: `alternativesFieldOf` (`field-reads.ts`) checks
     `isOpaque && fieldConditionOf(...) !== undefined`, then gives `{ kind: 'field', of, key }`.
   - Union condition, type: the new fallback in `rowFieldType` (`field-types.ts`) runs the same
     check and builds the same type.
   - Union condition, write: `fieldWriteOf` (`part-writes.ts`) runs `fieldConditionOf` a third
     time to pick `refused: 'union'`.

   The two union-type definitions can disagree. One requires a stored field; the other accepts
   whatever `fieldType` gives a member.

   Fix: add one `sharedFieldOf(checker, of, key)` in `field-types.ts`. It returns the type for a
   union's members or an open type's alternatives, and undefined otherwise. `fieldTypeOf` calls it
   in its union and opaque branches. `fieldOf` uses it in one branch that replaces both
   `memberFieldOf` and `alternativesFieldOf`. `fieldWriteOf` calls it once. Net code goes down.

   Cost if unfixed: every later change to shared fields (keyed reads, `?.` through a shared
   field, getters on members) has to be made in five places that already disagree.

2. **Contain complexity: holder narrowing is added by hand at each call site.**
   `withHoldersNarrowed` wraps `assume` at three separate places: the top of `withEvidence`, every
   step of `withParts`, and the `whenFalse` arm in `narrowing/index.ts`. Nothing ties the rule
   "a test that teaches something about a field also narrows the values holding it" to the code
   that learns from a test.

   Fix: add one `learned(reads, facts, path, known)` that runs `assume` and then
   `withHoldersNarrowed`, and call it from all three sites. Keep it out of `assigned`: writes
   through a shared field are refused, and a written struct field teaches its holder nothing.

   Cost if unfixed: the next test form (`== literal` if B248 goes that way, an `?.` chain or a new
   pattern) learns about the field but leaves its holder wide, with no error.

## QUALITY — filed as debt

1. **The bound store has one more side table, and part of it is a mirror.** `#matched` sits
   beside `#below`, `#above` and `#byCondition`. For an own `within` that holds variables
   (`S: Array<V>`), `conditionsOfVariable` emits the same type twice: as the own upper bound in
   `#bounds`, and as a `ConditionMatch`. That breaks "derive, never mirror". I added this to
   **B246**, the existing item for the same structure, rather than filing a new row.

## CORRECTNESS

1. **A failed probe leaves bindings behind** (`bounds/index.ts` `#matchGiven`; `rules.ts`
   `boundRulesOf`). The match ignores the result of `#agree`. `constrain` is not wrapped in
   `atomic`, although `equate` and `constrainAnonymousStruct` are. So a match that binds part of
   an entry and then fails keeps the part it bound.

   Example: `S: { value: P2<V, Int> }` given a field of type `P2<String, String>` leaves `V ≥ String`.
   This contradicts the banner ("binds nothing and refuses nothing") and the AGENTS.md rule
   "probes do not mutate". Today the only visible effect is the 5100 the call reports anyway.

   Fix: wrap the match in `atomic`. It is a one-line change in the rules.

2. **The acceptance criterion's own example doesn't narrow.** Decision 35 and §3 of the proposal
   use `x.kind == "circle"`. `if x.kind == "circle": x.r else: x.w` reports 5013 twice; only `is`
   and `match` narrow. This is not something 6f broke: `==` against a literal narrows nothing in
   the language (`s == "a"` over `"a" | "b"` keeps both members; only `== none` narrows). It is a
   spec decision, filed as **B248**. The simplest fix is to reword the proposal to use `is`, with
   no code change. Make `== literal` a narrowing test only as a general feature, never as a
   special case for shared fields.

3. **Question** (`lowering/flow/places/parts.ts` `stepRead`): the union branch decides from
   `step.of` and re-types `value` as `of`. The struct branch now lays out `value.type` where it
   used `step.of` before. If `value.type` is always the concrete `step.of`, use one of them in
   both branches. If it isn't, the `{ ...value, type: of }` re-typing is an unchecked cast.

## Nits

- B.5: the commit mixes a structural change with behaviour. It moves `bounds.ts` into
  `bounds/index.ts` and extracts `bound-pairs.ts`, which also brings about 20 comment-only path
  edits. Next time, make that its own `refactor:` commit first.
- `shapeImpliesField` (`implication.ts`) implements Rule 1's "a shape implies a trait whose getter
  its conversion meets" only for converted traits. Say that in its TSDoc, so that a general
  Rule 1 later replaces it rather than sitting beside it.
- `fieldConditionOf`'s TSDoc has one line that runs past the wrap width.
- Tests: `Circle` and `Rect` in `shared-fields.spec.test.ts` both store `kind` at position 0. A
  lowering that always read index 0 would still pass. Put `Rect`'s `kind` second, as
  `struct Rect { w: Float, kind: "rect" }`. I checked that this passes.

## Root causes / design

- **Decision 35 promises one mechanism, but the model has two views of "one of several".** A
  union type's members are `Type`s. A union condition's alternatives are `Condition`s.
  `fieldConditionOf` already turns an alternative that has a type bound into `fieldType(bound)`.
  If a union type's members were seen as alternatives `within M` at that one point, the
  union-type path would reduce to the condition path. That would delete `memberFieldOf` and
  `fieldTypeOf`'s union branch, and resolve must-fix 1 at its cause.
- **Holder narrowing is pushed when facts are written, not derived when they are read.** A
  holder's narrowed type is computed from its part's fact and then stored as a fact of its own.
  That is why each site that learns something must remember to push it up the path (must-fix 2).
  It also means a later change to the part's fact does not reach the holder unless every writer
  repeats the push. Deriving it in `knownOf` (the holder's fact meets what its known parts rule
  out) is the "derive, never mirror" shape. Weigh the cost first; one central `learned` function
  is enough for now.
- **The spec's wording ran ahead of the language.** The proposal wrote TypeScript's `==` idiom
  for a language that narrows by `is`. Small, surfaceable slips like this are what caused B248.
- **The bound store grows a side table for each new kind of relation** (`#byCondition`,
  `#matched`) because a bound or edge does not carry its own source or role. Fixing that (B246)
  removes this class of side table.

## ARCHITECTURE DOC

Still accurate. Nothing in `docs/arch/architecture.md` changes at this level. `docs/reuse/`
was updated in the commit. If must-fix 1 is done, add `sharedFieldOf` to
`docs/reuse/types-and-fitting.md`.

## Re-review: `368aa5006`

```
VERDICT: approve with debt
```

This is still a second opinion; check it yourself.

- **Must-fix 1 (one home for a shared field): fixed.** `sharedFieldOf` (`field-types.ts`) now
  answers for both a union's members and an open type's union condition.
  - `fieldOf`, `fieldTypeOf`, `rowFieldType` and `fieldWriteOf` all ask it.
  - `memberFieldOf` and `alternativesFieldOf` are gone, and `boundFieldOf` is back to
    `structFieldOf`.
  - There is now one definition: every member's `fieldType`.
  - I checked that this doesn't let a non-struct member through to lowering.
    `Rect | any(K2)` with `trait K2 { kind: String, z: Int }` still reports 5013. In
    `Circle | any(K)`, the struct merges into the `any` (§4.2), so it is read as the `any`.
- **Must-fix 2 (holder narrowing in one place): fixed.** `taught` (`holders.ts`) is the one place
  a test's fact is learned. `withEvidence`, `withParts`, `withBound` and the `whenFalse` arm all
  call it, and `assigned` correctly stays on `assume`.
- **Correctness 1 (failed probe leaves bindings): fixed.** `constrain` is now wrapped in `atomic`
  in `boundRulesOf`, so `#matchGiven` leaves nothing behind when a match fails. This also makes
  `constrain` match `equate`, which was already atomic.
- **Correctness 2 (`==` doesn't narrow): stays B248**, waiting for the spec decision.
- **Correctness 3 (lowering's two holder types): resolved.** Both branches of `stepRead` now use
  the concrete `step.of` with the value's register.
- **Nits: done.** `shapeImpliesField`'s TSDoc now says it covers Rule 1 for converted traits
  only, and the overlong TSDoc line is wrapped. `Rect` stores `kind` second, and the new
  `shared-fields-layouts.spec.test.ts` puts it at three different positions. Only the B.5 note
  about the mixed commit stands, since the amend kept it as one commit.
- **Debt still open:** B246 (bound store side tables, `#matched` mirroring the own bound) and
  B248.

Verified by running the conditions, narrowing and inference-system tests: 33 files, 1024 tests,
all passing.
