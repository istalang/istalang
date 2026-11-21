---
description: review of type-algebra phase 6b (any(X) patterns, equivalent tuples, B150, B157, B158) — read before fixing phase 6b or merging it
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-6b]
---

# Phase 6b review: `any(X)` patterns and equivalent tuples

```
REVIEW: phase 6b
VERDICT: changes required
```

The diff is `1be1a61f..HEAD`: 8 commits, each structural change committed before the behaviour
that builds on it. Every acceptance row holds, and the rows run as programs.

What is good:

- **One judge.** `coverJudged` now answers `undecided` with the meet and `budget` itself.
  `membersOfType` reads `whole` instead of asking `isBelow` a second time. 5434 is gone from
  `src`.
- **One parser for `any(…)`.** The type grammar and the pattern grammar share
  `parseCalledAnyType`.
- **`reshapes` moved** into a module of its own.

I compiled and ran small programs from a temporary test file, now deleted. The probes in the
findings below are quoted from those runs.

The main problem is in B150. The right side of `-` picks members by its own rule, which disagrees
with the pattern's rule in at least two ways (finding 1). B150's own note asked for the opposite.

## QUALITY — must fix

### 1. DRY and no double standards: `-` selects members by a second rule, which disagrees with the pattern's

**Where.** `types/written/pattern-forms.ts` (`namedCover`, `elementsAt`) decides what a written
right side takes out of the left side. The pattern walk uses another rule for the same question:
`walk/named-members.ts` (`namedMembers`, `instanceNamed`), over `pattern-types.ts`'s
`membersNamed`, `instancesNamed`, `membersOfType` and `kindMembers`.

**The contract both should follow.** §4.2, as this phase writes it: "`P` takes out what a pattern
written alike selects of `A`". B150 said: "selecting what such a name picks out of the left side
needs phase 6's `coverOf`, not a second selection in resolution."

**Where they disagree (probed):**

| Case | Pattern | Written difference |
| --- | --- | --- |
| Generic alias with type arguments, `type Pair<V> = (V, V)` | `case Pair<Int> as p` on `Pair<Int> \| Int` is accepted | `(Pair<Int> \| Int) - Pair<Int>` is refused with 5140 |
| A union with an `any` member | `case Box as b` on `Box<Int> \| any(Stringable)` is accepted and runs (`box\|other`) | `(Box<Int> \| any(Stringable)) - Box` is refused with 5154 |

In the second case §4.2 makes it an error only "against an `any` type". A union holding one is not
an `any` type.

**Two more places the rules differ:**

- **Instances named with type arguments.** `namedCover` uses `hasMember`, which compares type
  keys. The pattern uses `instancesWith`, which compares each argument with `sameNormalForm`.
- **Members that are differences.** `namedCover` reads each member through `takenApartAs`.
  `typeMembers` reads the members as they are.

**Fix.**

1. Move the part of `namedMembers` and `instanceNamed` that doesn't need a body into
   `pattern-types.ts`, as one function. Those functions read only `checker` and the resolved type
   arguments.
2. Have the walk and `namedCover` both call it.
3. Have a tuple on the right of `-` read its elements through `kindMembers({ tuple, count })`.
4. Make the cover the union of what that selects, and pass it to `differenceOf`.
5. Delete `namedCover`'s own branches for generic types, type arguments and `any` members, and
   delete `elementsAt`.

**Cost if unfixed.** Every pattern rule must be taught in two places. §4.2's sentence is already
false in the two rows above, and the cases will drift further apart.

### 2. One home per rule: whether an `any` type holds another `any` type's values has two answers, and its variants are picked twice

**The seam answers both ways.** `TraitObjects` (`resolution/conformance/trait-objects.ts`) has two
members:

- `mayHold(any(A & B), any(A))` is false, because `mayHold` is false for every `any` type.
- `holdingMember([any(A)], any(A & B))` is `any(A)`, from a new `isBelow` branch inside a ternary.

**Lowering works around the gap.** `holdingOf` (`values/members/holdings.ts`) needs the yes-or-no
answer, but the seam has no such member. So it asks `holdingMember([holder], member) !==
undefined`, a search over a list of one.

**The variant set is computed twice.** `branchOnAnyVariants` (`values/members/tests.ts`) and
`anyConversionEntry` (`synthesized/trait-objects.ts`) each filter `anyMembers(from)` by
`mayHold(type, to)`. They must agree. If the test lets through a variant that the entry doesn't
hold, the program reaches the entry's `unreachable` instruction at run time.

**Example.** `case any(Sized) as s` on `x: any(Shows)`:

1. `tests.ts` picks the variants of `any(Shows)` that meet `Sized`.
2. `readHeld` calls `holdingOf`, which calls `holdingMember`, which answers through `isBelow`.
3. `anyConverted` then calls `anyConversionEntry`, which filters the variants again with
   `mayHold`.

**Fix.**

- **One seam member.** Give `TraitObjects` one member for "`target` holds the values of `type`":
  `meets` for a concrete type, `isBelow` for an `any` type.
  - `holdingMember` becomes a `find` with it.
  - `holdingOf` calls it directly.
  - `mayHold`'s doc says it means "as one variant".
- **One variant function.** Write one lowering function, for example
  `heldVariants(context, from, to)` in `holdings.ts` or the type table, and have both the test and
  the conversion entry read it.

**Cost if unfixed.**

- The next caller that asks `mayHold` about an `any` type gets `false` and lowers the value
  wrongly.
- The test and the entry can drift apart without any check failing, and the first sign is a run
  time trap.

### 3. DRY: `fits/split.ts` copies the product rebuild that `fits/parts.ts` already has

**What is copied.**

- `partsOf`, `partAt` and `rebuiltWith` read a tuple's items and a shape's fields, then rebuild
  them with `tupleOf` and `construct`. `rebuilt` already does this for tuples, structs and shapes
  (`rebuiltTuple`, `rebuiltStruct`, each part through `Rebuilding.converted`).
- The shape field's position is found by name a third time (`laid.findIndex`, as `rebuiltAs` does).
  `rebuiltAs` throws when the name is missing. `split.ts` has no such check, so a miss reads field
  −1.
- In `fits/index.ts`, `convertedValue`'s `split` case repeats the converting-entry call that
  `partsConverted` makes (`tables.index({ kind: 'converting', … })` plus `emitCall`).

**Fix.**

- **Rebuild through `rebuilt`.** In each `eachMember` branch, call `rebuilt` toward the product
  that member makes, with a `converted` that:
  - returns a part as it is where its type is unchanged;
  - takes the member out of the union at the split part (`outOfUnion`; the branch knows the
    member).

  `split.ts` then shrinks to the switch plus one rebuild.
- **One converting call.** Extract a `convertingCall(context, typed, to, span)` for both cases in
  `convertedValue`.

**Cost if unfixed.** The rules for laying out a product (§5.2 field order) live in two rebuilders.
The next kind of product would have to be added to both.

### 4. Readability on a surface contract: the `member` test now holds what its doc says it can't

**What changed.** `undecidedTest` (`walk/selections.ts`) records a `member` test and a `member`
step:

- `union` is a type parameter (`T`);
- the member is a meet (`T & String`).

**What the doc still says.** `TypeTest.member` (`surface/checked-pattern.ts`): "the value, of the
union `union`, holds a value of one of `members`". It describes collapse only for a union that an
instantiation collapses.

Lowering handles the new form correctly: the B157 rows run, including at `T = Int | String` and
`T = any(Stringable)`. But lowering reads this type, so its doc is the contract.

**Fix.** Rename `union` to `of`, or at least rewrite both docs: `of` is a union, or a type that an
instantiation makes into one or collapses, such as a type parameter, with the meet `T & String` as
its member. This is cheap.

## QUALITY — filed as debt

- I filed nothing new.
- B159, filed by the phase, is right as debt. A tuple of literals that doesn't fit a difference is
  inference work (Rule 3).

## CORRECTNESS

### 1. Exhaustiveness on an unreduced difference asks for a value the type excludes

**What changed.** `constructorsOf` now reads a difference as its left side.

**Example.** `d: (Bool, Bool) - (true, true)` stays unreduced: it is spelled as written. Matched
with `case (false, _)` and `case (true, false)`, it reports:

> 5400: This 'match' doesn't handle (true, true)

That is the one value the type takes out. Following the message adds a case that can never run.
Before 6b, the difference was open, and the message asked for `case _`.

**Fix.** Either option works:

- Check `A - P` as `A`, with `P` shaped as a case placed before the written ones. Rule 6 makes `P`
  exactly what a pattern writes.
- Treat a witness below `P` as not missing.

### 2. An `any(X)` pattern whose traits don't resolve also reports that no value reaches it

**Example.** `case any(Nope) as v` on `Int | String` reports both:

- 4000: 'Nope' is not declared.
- 5422: No value reaches this case.

**Cause.** `candidates` (`walk/members.ts`) returns `[]` when `coverOf` gives no cover, so the case
is ruled out.

**Fix.** The walk's own rule is to report a mistake once. An `any(X)` that resolved to the error
type should select as anything, as `takeSelecting` treats a refused selection.

### 3. Taking a type parameter's value apart reports the wrong reason, then a false unreachable case

**Example.** `case Point{x}` with `p: T`, followed by `case _`, reports:

- 5001: Expected T, found Point.
- 5401 on `case _`: No value reaches this case: the cases before it match everything it does.

**The wrong reason.** §11.3 refuses the pattern because an instantiation may leave no value to
take apart, and `T` may well be `Point`. `refusedApart` reuses `otherTypeNamed`'s type mismatch
instead.

**The false 5401.** A refused selection is shaped as `anyShape` (`takeSelecting`), so every case
after it is called unreachable. This phase adds two places that refuse: this one and the budget's
5381. Both take this path.

**Fix.**

- Give the refusal a diagnostic of its own.
- Make a refused case cover nothing and suppress the match's 5400, so neither 5401 nor 5400 follows
  a mistake that was already reported.
- `refusedApart`'s branch where `named` or `entity` is undefined can't be reached, since `coverOf`
  gives a cover only when the head names something. Remove it by passing the entity in from the
  cover.

## Nits

- **`takenApartAs` is named for its caller** (E). It lives in `type/computed-types.ts`, a
  widely-imported module. What it computes is the outer form a value is laid out as: unfolded, with
  a difference read as its left side.
  - In the same walk, `selectionOf` asks the same top-level question through `withoutDifferences`,
    which strips every level and takes the rules.
  - Name the function for what it computes, and use it in `selectionOf`.
- **The product split sits in the wrong module.** `productSplitOf`, `withPartAt` and
  `splitProducts` live in `fitting/part-pairs.ts`, whose job is how two types pair their parts.
  Fitting, lifetimes and lowering all read the split, so it deserves its own module, such as
  `fitting/product-splits.ts`. `withPartAt` is `withTypeChildren` along a path; it belongs in
  `type-children.ts`.
- **5140's message is out of date.** It still says to write "types named without type arguments".
  §4.2 now takes a bare generic name and, on a union, type arguments.
- **Two docs still say 5434.** `engine-design-v2.md` §7 and `phases.md` §6 still say an undecided
  type test is refused with 5434.
- **Repeated test helper.** `joined` is defined in `any-patterns.test.ts` and
  `equivalent-forms.test.ts`, and written inline in `instantiated-tests.test.ts`. Move it to
  `written-types.test-kit.ts` (B.6).

## ARCHITECTURE DOC

Needs one update. The checker row in `docs/arch/architecture.md` lists the implicit conversions a
body records, and it leaves out the new one: a product split by its union part into the union of
its products (`split`, lowered by `lowering/functions/fits/split.ts`).
