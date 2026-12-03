---
description: third cold review of proposal 22 (type conditions) at 95af16c78, after "braces always a shape, struct { … } always a type", the bare form by kind, and "shape" renamed out of its old meaning — status of round 2's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or planning its migration
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, migration, language, spec]
---

# Review: proposal 22, type conditions (cold, round 3, at 95af16c78)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 1 major (the migration), 5 minor, 2 nits; the design itself holds
```

Checked against `docs/spec/`, the proposal's diff since c6077a927, the corpus (`test/`, `src/**/*.test.ts`),
the type printer and `docs/arch/`. This is a second opinion, not a ruling. Check each finding yourself;
every decision is yours.

## Status of round 2 (`proposal-review-ruvoge-2.md`)

| # | Finding | Status |
| --- | --- | --- |
| N1 | `any(C)` said to meet shapes | **Fixed.** `any` meets only the converted trait (Rule 1). There is a behaviour row, and "for a trait" is now in Rule 3 |
| N2 | "Shape" repurposed while spec, compiler and reuse use it | **Fixed** for spec, compiler and `docs/reuse/`: an explicit checklist, with the code renamed first. `docs/arch/` is missed (m6) |
| N3 | Getter-requirement results: exact or `within` | **Fixed.** Results are met by inclusion, and implication follows |
| N4 | Unlisted trait-field sentences (§5.2, §8.2, §8.3) | **Fixed** (also §5.4, §10.2) |
| N5 | Stale "trait with the field" wording | **Fixed** |
| N6 | A trait can't write `x: U` | **Partly.** It's accepted, but `ista fmt` rewrites it to the getter, so there are two spellings and the longer one is canonical (n7) |
| N7 | A shape's variance is unspecified | **Fixed** (Rule 1, Decision 19) |
| N8 | `any(Point)` is not "a Point" | **Declined** (Decision 5). The human's call, and the error message for `p: Priced` now shows the read-only meaning |
| N9 | `extends {}` vs `extends shape {}` | **Superseded.** `shape { … }` is gone, and `{}` is the empty shape |
| N10 | The `trait Shape` example | **Fixed** (`Figure`) |
| N11 | Brace spelling had two homes | **Fixed** (spellings live in §8.5) |

## Major

### M1. Two existing spellings swap meanings, and the migration covers only one direction

**Principles:** no double standards over time (one spelling, one meaning); change behaviour only on
purpose.

The spec today has two case forms:

- `case struct { … }:` is the **open** test: "matches a struct type meeting the struct constraint"
  (§4.6).
- `case { … }:` is the **exact** form: "without `infer`, `P` is matched as the type itself".

`test/computed/type-match.test.ts:94` pins this: "matches `case struct { … }:` openly, while
`case { … }:` matches the exact shape only".

Under Rule 3 and Rule 7 the two spellings trade places. `case { … }:` becomes the open shape test,
and `case struct { … }:` becomes inclusion in that anonymous struct type, which no declared struct
meets.

The migration rewrites only `case { … }:`. Code that keeps `case struct { … }:` still compiles, but
now means something else. No case errors; a subject that used to match falls through to the next
case, so the computed type changes silently:

```ista
type IdOf<T> = match T:                    # §4.6's own example
    case struct { id: infer K }: K         # today: any struct with an id
    case _: None                           # after: only an anonymous struct type; a declared struct gets None
```

Affected today:

- `test/corpus/computed/type-match.ista:13` (`case struct { tag: infer K }:`);
- 3 TS test strings (`rename.test.ts:255`, `format.test.ts:148`, …);
- §4.6's `IdOf` example.

Bare `struct`, "any struct", was in round 2's bare table and has now vanished without a mention. It
is used in:

- `S is struct` (4 in `.ista`, about 37 in TS tests);
- `case struct:` (2 and 4, and §4.6's `DataOf`);
- §5.2's `Entry<S is struct, …>` and `AnyEntry<S is struct>`.

It needs a stated fate: `{}`? an error suggesting `{}`?

**Fix:**

1. State both directions in the migration: `case struct { … }:` → `case { … }:`, and the exact
   `case { … }:` → `case exactly struct { … }:`. Run them as one rewrite, not in sequence, or the
   second rewrites the first's output.
2. Say what bare `struct` becomes: `S: {}` and `case {}:`.
3. Have the plan add one test per migrated `case`, asserting the same reductions before and after
   on the corpus subjects.
4. Have the bare-`struct` spelling and the old `case struct { … infer … }` form produce a diagnostic
   for one release, or forever, since nothing else tells a reader of old docs that the meaning flipped.

## Minor

### m2. "A declared struct's fields, or none" can no longer be written; `where` loses all mixed unions

The `extends` operand now refuses a non-condition type: `T extends { x: Int } | None` is an error
suggesting the bare form. That works for braces, but the bare form reads a declared struct as
`within`. So round 2's `T extends Point | None` ("takes `Point3`") has no spelling left:

- `T extends Point | None` is an error ("a type": `None`);
- `T: Point | None` is `within Point`, which is closed;
- the only workaround is to write `Point`'s fields out, or declare a shape that copies them, which
  is a DRY loss.

`where` has no bare form yet (Rule 8, deferred to proposal 12's open question 3), so
`where K.Key: { id: Int } | None` and `where K.Key: Comparable | Point` can't be written there at all.

**Fix:** pick one of the following.

- Let `extends`'s operand hold other types read by inclusion again, as round 2 did. The formatter
  would still write the bare form where it reads the same.
- Or record in proposal 12's open question 3 that, without the bare form, `where` cannot state a
  union mixing kinds. That changes the question from style to expressiveness.

### m3. Rule 3 says `T: struct { x: Int, y: Int }` refuses `Pixel`, but Rule 4's settling accepts it

Rule 3, "Below is set inclusion": "`T: struct { x: Int, y: Int }` refuses `Pixel`, which a
parameter `p: struct { … }` accepts by §5.2's conversion".

Rule 4 reuses §8.1 rule 4: when the given type fails the bound, the parameter settles on "an upper
bound every other bound agrees with". That is how `tag("draft")` settles on `Status`. A `Pixel`
*fits* `struct { x: Int, y: Int }` by §5.2's conversion, so for
`fn f<T: struct { x: Int, y: Int }>(p: T)` the call `f(pixel)` settles `T` on the struct type and
converts. Only a written `f<Pixel>` is refused.

**Fix:** say which. Either the sentence becomes "refuses `f<Pixel>`; `f(pixel)` settles on the
struct type and converts, as `tag("draft")` does", or "agrees" excludes conversions for a `within`
bound. The first needs no new rule.

### m4. Decision 28's "fields the conversion keeps" is undefined for an annotated struct

A struct type's shape "holds the fields §5.2's conversion to an anonymous struct type keeps". But
§5.2's conversion exists only when "none of its fields is annotated (§5.5)". `docs/reuse/` puts it as
"the shape a nominal struct's value converts into (none for an annotated field)". So for a `Point`
with one annotated field, `extends Point` and `any(Point)` read a conversion that doesn't exist.

**Fix:** either the shape of a struct type is its visible fields, defined directly and independent
of the value conversion, or `extends` of an annotated struct is an error naming the field. The first
keeps one rule for visibility and is simpler.

### m5. Mapped types under "braces are always a shape"

`{ [F in keyof(S)]: T }` is braces in a type position, so by Rule 1 it is now a shape. Shapes are no
types, and nothing says whether a shape takes a mapped member.

The implementation notes migrate mapped types to `struct { … }`, but the spec changes don't cover:

- §5.2's rule text ("`{ [F in keyof(S)]: T }` is an anonymous struct type");
- §11.3's rest type `{ [F in K]: S[F] }`;
- §4.6's `DataOf` case body.

The type printer still writes mapped types with bare braces, `mappedText` in
`checker/types/text/type-text.ts`, while `anonymousText` already writes `struct { … }`. So messages
and hovers would print a shape's spelling for a type.

**Fix:**

- Add the three spec sentences.
- Say that a shape has no mapped member (`[_]` covers "every other field"), or that it has one.
- List `mappedText` in the implementation notes.

### m6. The rename checklist misses `docs/arch/`

"Shape" in its old meaning appears in:

- `architecture.md` (10 lines, for example "a shape is a nameless struct entry per shape");
- `definition.md` (6);
- `codegen.md` (4);
- `runtime.md` (2);
- two class-diagram JSONs.

The proposal's checklist covers the spec, the compiler and `docs/reuse/` only.

**Fix:** add `docs/arch/` to the rename step in the implementation notes.

## Nits

- **n7.** A trait's `price: Int` is accepted, and `ista fmt` rewrites it to
  `fn get price(self: Self) -> Int`. That is two spellings of one requirement, and the canonical one
  is the longer one, which only Rust users expect. Either keep `x: T` as the formatter's output (the
  shape → trait conversion already defines it), or don't accept it. Accepting a form only so the
  formatter can rewrite it means the spec has to document a spelling nobody reads.
- **n8.** §5.2's "`keyof({})` is `Never`": `{}` is now the empty shape, which is no type. It becomes
  `keyof(struct {})`. It's covered by "every bare `{ … }` struct type in examples" only if someone
  reads it as an example.

## Intuitiveness, briefly

The kind-by-spelling rule is the clearest yet:

- `T: Point` is closed, as in Kotlin;
- `T: { x: Int }` is open, as in TypeScript;
- `T extends Point` is Point's fields;
- `p: { x: Int }` errors and suggests `struct { … }`, which teaches the split at the first mistake.

The new cost is that every anonymous struct type in a type position now needs `struct`. The error
covers it.

## Root causes

- **Meanings moved onto spellings and words that already meant something.** Last round it was the
  word "shape". This round it is `{ … }` and `struct { … }` in a case, which swap meanings (M1).
  Each swap needs an inverse migration and a guard, or old text silently becomes new behaviour.

  For every spelling or word whose meaning changes, the proposal should carry a table: old spelling,
  old meaning, new meaning, rewrite. The plan should add a test proving that rewritten code behaves
  as before. Grepping for new forms doesn't catch this; only enumerating old ones does.
- **The bare form became the complete grammar, and the keyword forms a subset.** Mixed-kind unions
  (`{ x: Int } | None`, `Comparable | Point`) exist only in the bare form now. So every site without
  the bare form loses expressiveness: the `extends` operand (m2) and `where`.

  Describe each keyword as "the bare form with one part's relation forced" in §8.5. Then the open
  question of whether `where` takes the bare form answers itself: a condition site without it is
  strictly weaker.

## Architecture doc

`docs/arch/architecture.md`, `definition.md`, `codegen.md` and `runtime.md` use "shape" in the old
sense (m6). The format row's operand-kind fact is still to be added, as the proposal says.

## Debt filed

None: this is a review before code. Nothing is tracked yet.
