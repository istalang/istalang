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

---

## Round 2

```
REVIEW: phase 6b, round 2
VERDICT: changes required (R2-1 and R2-2, both small)
```

This round covers `aeca065c..9dccc3e0`, 15 commits, with structure and behaviour still in
separate commits. Every round-1 finding that had to be fixed is fixed. What is left is the error
path of a written `-`, which still reports the wrong things, and one message that names the wrong
reason.

I compiled small programs from a temporary test file, now deleted. The probes below are quoted from
those runs.

### Round 1, resolved or not

| Round 1 | Status |
| --- | --- |
| Q1. `-` selects by a second rule | **Resolved, with a residue (R2-1).** `namedSelection` (`pattern-types.ts`) is now the one rule, and the walk and `selectedCover` both read it. `elementsAt` goes through `kindMembers`. The pair alias, the union with an `any` member, and the recursive alias (QA 4) all agree with the pattern. |
| Q2. `any` holding `any` | **Resolved.** `TraitObjects.holds` is the one predicate, and `holdingMember` and `holdingOf` read it. `mayHold`'s doc now says "as one variant". `heldVariants` is the one variant set, read by both the test and `anyConversionEntry`. |
| Q3. `split.ts` copies the rebuild | **Resolved.** Each branch rebuilds through `rebuilt`, with a `converted` that puts the member in. `convertingCall` serves both cases. The unchecked field lookup by name is gone. |
| Q4. The `member` test's doc | **Resolved.** Both docs now say the field can hold a type parameter, with a meet as the member. The field keeps the name `union`, which the doc now explains. |
| C1. A witness the type excludes | **Resolved** (`analyzedCases`: what the difference takes out is covered first). A message residue is R2-2. |
| C2. An `any(Nope)` cascade | **Resolved.** It reports only 4000. `x is any(Int)` now reports only 5102 (QA 7). |
| C3. Wrong reason when taking apart a `T` value | **Resolved.** The new 5435 names the real reason, a refused case covers nothing, and the match's 5400 is suppressed. `case Point{x}` on a `T` value followed by `case _` reports 5435 alone. |
| Nit: `takenApartAs` | **Resolved.** It is now `outerLayoutOf`, and `selectionOf` reads it. |
| Nit: the split's module | Open. See the nits below. |
| Nit: 5140's message | **Resolved.** |
| Nit: 5434 in the design and phases docs | Open. See the nits below. |
| Nit: the `joined` helper | **Resolved** (`joinedCalls`). |
| Architecture doc | **Resolved** (916e4ae9). |

### QUALITY — must fix

#### R2-1. A local `-` error path, and rules from the pattern walk written again: a refused `-` reports the wrong things

**Where.** `patternCoverOf` returns only `Type | undefined`, so the reason it covers nothing is
lost. `differenceTypeOf` (`resolve-type.ts`) then reports every `undefined` as 5140. It builds the
message from `typeText(resolve(node.minus))`, which resolves the right side again as an ordinary
type.

**What that reports (probed):**

| Written | Reported | The pattern written alike |
| --- | --- | --- |
| `fn f<T>(x: (T \| Box<Int>) - Box)` | 5020 "'Box' takes 1 type argument, found 0", then 5140 "A test can't tell ? apart" | `case Box` on `T \| Box<Int>` is accepted |
| `(Box<Int> \| Int) - Box<Int, Int>` | 5020, then 5140 "can't tell ? apart" | `case Box<Int, Int>` reports 5020 alone |
| `(Int \| String) - Box<Int>` | 5140 "can't tell Box<Int> apart" | ruled out (5422) |
| `Box<Int> - Box<String>` | 5140 | `refuseTypeArguments` reports `typeArgumentsOutsideUnion` |

Two more problems:

- **A bare name that takes nothing is accepted silently.** `(Int | String) - Box` is accepted, while
  the same name with type arguments (`- Box<Int>`) is refused.
- **The rules around the selection are written again.** `selectedCover` restates three rules the
  walk owns, each with a different message:
  - no type parameter among the members;
  - type arguments only on a union;
  - no bare generic name against an `any` type.

  The walk owns these rules (`refuseTypeArguments`, the downcast's `genericDowncast`).

**The wrong outputs.**

- 5020 says a bare generic name lacks arguments, though §4.2 now allows a bare name.
- `?` is the error type printed into a message.
- 5140's "can't tell apart" is the wrong reason where the name is testable but no member matches.

**Fix.**

1. Have `patternCoverOf` say why it covers nothing, one variant per reason, as `namedSelection`
   does with `arity`.
2. Report each reason the way the walk reports it.
3. Build 5140 from the right side's written text, never from a type resolved a second time.
4. Move the three rules next to `namedSelection`, so the walk and `-` share them.

**Question for the spec (QA ambiguity A, wider).** A type-parameter member beside an instance
divides the two today:

- the pattern `case Box` on `T | Box<Int>` selects `Box<Int>`;
- the difference `(T | Box<Int>) - Box` is refused.

Whichever reading the spec takes, it should be one rule, living next to `namedSelection`.

### CORRECTNESS

#### R2-2. A case only the difference excludes is called unreachable for the wrong reason

**Example.** `case (true, true)`, written first on `d: (Bool, Bool) - (true, true)`, reports:

> 5401: No value reaches this case: the cases before it match everything it does.

No case comes before it. `analyzedCases` counts the excluded row as a case.

**What it should report.** §11.3's report for a pattern the subject's type can't hold is the
ruled-out warning, 5422.

**Fix.** Find the cases that are unreachable with the excluded row but reachable without it, and
report those as ruled out. That costs a second `analyze`, run only when the subject is a
difference. It also answers QA ambiguity C for `match`.

### QUALITY — filed as debt

- I filed nothing new.
- **B160** (filed by QA) can use the new `WalkedPattern.refused` once its refusals set it: the
  refusals in `refusals.ts` and the target refusals. `checkIs` would then skip deciding a refused
  pattern, as `checkMatch` already skips 5400.

### Nits

- **`heldNone`'s reason points at the wrong doc** (`values/members/tests.ts`). It cites
  "definition.md", but the rule it works around lives in the ownership verifier's banner
  (`definition/validation/ownership.ts`): a read needs the register owning on some path. Point at
  that file. The workaround itself is fine: it lives in one named place with its reason.
- Still open from round 1:
  - The product split is still in `fitting/part-pairs.ts`.
  - `engine-design-v2.md` §7 and `phases.md` §6 still say an undecided type test is refused
    (5434).

### ARCHITECTURE DOC

Still accurate.

---

## Round 3

```
REVIEW: phase 6b, round 3
VERDICT: changes required (R3-1 is critical: the checker crashes on common programs)
```

This round covers `9dccc3e0..f10e55dc`, 6 commits. R2-1 and R2-2 are fixed properly.

The new exhaustiveness walk (`outside-values.ts`), which covers a difference wherever it stands,
overflows the stack on any `match` over a generic recursive type.

I compiled small programs from a temporary test file, now deleted. The probes below are quoted from
those runs.

### Round 2, resolved or not

| Round 2 | Status |
| --- | --- |
| R2-1. The error path of a refused `-` | **Resolved.** `patternCoverOf` now returns why it covers nothing. `namedSelection` owns the guards (`outsideUnion`, `open`, `arity`), and `selectionRefused` reports each reason the same way for a pattern and for `-`. 5140 no longer prints a type. `Box<Int> - Box<String>` reports 5419, `- Box<Int, Int>` reports 5020 alone, and `(T \| Box<Int>) - Box` reports 5154 alone, as the pattern written alike does. One residue remains, R3-4. |
| R2-2. A case only the difference reaches | **Resolved.** `analyze` reports such a case as ruled out, 5422: `case (true, true)`, written first, now gives 5422. Nested positions are extended in `outside-values.ts`, which introduced R3-1. |
| B160 | Narrowed. `tested` and `takeVariantCall` now set `refused`, so the variant-call cascade is gone. B160 is left with the tuple size. See R3-3. |
| Nit: `heldNone`'s pointer | **Resolved.** |
| Nit: the split's module, and 5434 in the design and phases docs | Open. |

### CORRECTNESS

#### R3-1. Critical: any `match` on a generic recursive type overflows the stack

**Examples (probed).** Each of these throws `RangeError: Maximum call stack size exceeded` while
checking:

- `struct Node<T> { v: T, next: Node<T>? }`, then `match x: case Node{v}: v` with `x: Node<Int>`;
- `enum L<T> { Cons(h: T, t: L<T>), Nil }`, then `match x` on an `L<Int>`.

A recursive enum without type parameters (`enum List { Cons(h: Int, t: List), Nil }`) still checks.
The stack trace is almost 600 frames of `outsideShape` (`outside-values.ts`, its `flatMap` over
`keyedConstructorsOf`).

**Cause.** `outsideShape` stops a recursion only through `shaping.seen.includes(value)`, which
compares objects by identity. `keyedConstructorsOf(Node<Int>)` substitutes the fields, so each
`Node<Int>` it meets is a fresh object, and the walk never recognises one it has seen. The banner
says "a recursive type is read once", which holds only for a `recursive` graph node.
`remainingOf` reaches the same walk once per case, through `isTakenWhole`.

**Fix.**

- Key `seen` by type (`typeKeys.typeKey`) in a `Set`.
- Add the two programs above as tests, plus one where a field of a generic recursive type holds a
  difference, so the nested coverage stays tested.

#### R3-4. A bare generic name on a `T` value alone is still a different error from the same name right of `-`

**Example.**

- `fn f<T>(x: T) -> Bool: x is Box` reports 5001 "Expected T, found Box."
- `T - Box`, and `x is Box` on `T | Box<Int>`, report 5154.

§11.3 now makes all three the same compile error ("nor against a type parameter's value, alone or
a union's member").

**Cause.** The walk reaches `namedSelection`'s `open` guard only for a union subject. A name on a
`T` value alone takes the path for a value that isn't a union, through `otherTypeNamed`.

**Fix.** Ask `namedSelection` there too. The test added this round checks the pattern on
`T | Box<Int>` only, so add `T` alone.

#### R3-5. `x is` a pattern only the difference reaches is not called always false

**Example.** `d is (true, true)` with `d: (Bool, Bool) - (true, true)` reports nothing. The same
pattern as a `match` case is 5422.

**What it should report.** §11.3 says `x is` a ruled-out pattern is always false (5421). `checkIs`
never asks for `analyzedCases`' `ruledOut`.

**Fix.** Run the one case through `analyzedCases`, and decide the condition false where the case is
ruled out.

### QUALITY — must fix

#### R3-2. Make deriving cheap: the walk for values outside a type covers the whole type graph on every match

**What happens.** `analyzedCases` always passes `outside`, so every `match` walks the subject's
whole reachable type graph: every member, field, payload and array item. `isTakenWhole` repeats the
walk per case. All this looks for differences that most subjects never hold.

**Fix.** Memoize it by type key. Either memoize `outsideShape` per (key, `longer`), or memoize a
predicate for "holds a difference somewhere" and skip the walk where it is false. Do this together
with R3-1, since it is the same key.

#### R3-3. Single source of truth: `refused` copies by hand the fact that the walk reported an error

**What happens.** `WalkedPattern.refused` is set by hand at four places: `takeSelecting`, `tested`,
`takeVariantCall`, and the merging of `takeAlternatives`. It is threaded through `ItemTaking` as a
mutable field. B160 is a fifth place that forgot: a tuple of the wrong size reports through
`elementParts`, and `Taking`, which the walk shares with assignments, has no such flag. Each new
refusal will have to remember it too.

**Fix.** Derive `refused` from the errors reported while the pattern is walked. Count them before
and after, as `resolution/calls/resolve/explanations.ts` already does with `checker.reportCount()`.
Count errors only, since the walk also reports warnings such as a variant named alone. Then the
mutable field goes, and B160 is closed by the same change.

### QUALITY — filed as debt

- I filed nothing new. B160 stays filed, and R3-3 is the fix it should take.

### Nits

Still open from round 1:

- The product split is still in `fitting/part-pairs.ts`.
- `engine-design-v2.md` §7 and `phases.md` §6 still say an undecided type test is refused (5434).

### ARCHITECTURE DOC

Still accurate.

---

## Round 4

```
REVIEW: phase 6b, round 4
VERDICT: changes required (R4-1, small; approve once it lands)
```

This round covers `f10e55dc..0eb11396`, 2 commits. R3-1, R3-3, R3-4 and R3-5 are fixed. The cache
added for R3-2 is in the wrong place: it is a module-level map whose answers depend on the checker,
which breaks the contract the checker's entries keep.

`difference-patterns.test.ts`, `instantiated-tests.test.ts` and `type-operators.test.ts` pass: 68
tests.

### Round 3, resolved or not

| Round 3 | Status |
| --- | --- |
| R3-1. A generic recursive type overflows the stack | **Resolved.** `seen` is now a `Set` of type keys. `Node<T>`, `L<T>`, and `K<T>` holding a difference in a field are tests now. |
| R3-2. The outside walk on every match | **Resolved the wrong way.** See R4-1. |
| R3-3. `refused` set by hand | **Resolved.** `refused` is derived from `errorCount()` before and after the walk. The flag that remains covers only a selection refused for an error reported outside the entry (`any(Nope)`, reported where its name is written), and it says so. The four hand-set places are gone, and so is B160: `x is (_, _)` on a `T` value now gives `tupleArity` alone. |
| R3-4. A bare generic name on a `T` value alone | **Resolved.** `typeLeaf` asks `namedSelection`, and the result is 5154, tested. |
| R3-5. `is` reached only from outside the type | **Resolved.** `checkIs` decides false from `analyzedCases`' `ruledOut`, tested in three positions. |

### QUALITY — must fix

#### R4-1. A plain memo hides the reads of the checker's seam from the entries

**Where.** `outside-values.ts` keeps `outsides`, a `WeakMap<Type, Map<number, Outside>>` at module
level, keyed by the subject alone.

**Why it's wrong.** The shape it caches is not a function of the subject alone. `outsideShape`
reads the declarations through the checker: `keyedConstructorsOf` takes enum variants and struct
fields through `checker.typeRules`. The project keeps such answers in entries tables, which log
what they read: "every program-wide result is an entry of the checker's tables, kept with the
entries it read". The algebra follows that rule. Its rules-free caches are module maps
(`descriptors`, `depths`, `differencesHeld`), and its answers that read the rules are registered
entries tables (`algebraTables` in `questions.ts`). This map is a second way of doing the same
thing, and the wrong one for a value that reads the rules.

**Example of how it goes stale.**

1. Module A has `struct H { d: Pair }`, module C has `type Pair = (Bool, Bool) - (true, true)`, and
   module B has `fn f(x: H)` matching `case (true, true)` inside.
2. Only C is edited, dropping the `- (true, true)`. A's tree is unchanged, so the entity `H` and
   B's resolved `H` type can be taken over as the same object.
3. Whichever body first shaped `H` logged reading `H`'s fields. Every later body that hit the map
   logged nothing.
4. So a body can be taken over with its old 5422 or missing-case reports, even though it depends
   on C.

**It also barely pays.** Types are built anew at each resolution, which is why R3-1 needed keys, so
an identity-keyed map rarely hits.

**I own the cause.** R3-2 said "memoize by type key" and didn't say where. That is the same mistake
I made in the engine design's round 1 and corrected in its R2-1.

**Fix.** Either option works:

- Register an entries table for the outside shape, keyed by the subject's type key and `longer`,
  when the checker is built, as `algebraTables` does.
- Drop the cache. Since R3-1 the walk ends, and it reads only declarations the entry asking may
  read anyway.

Keep a rules-free precheck in a module map, if one is wanted: a subject whose own children hold no
difference, and none of whose nominal parts can hold one, can't need the walk. Only that part
derives from the type alone.

### Nits

- **A behaviour change hidden in a refactor** (B.5). Renaming `reportCount` to `errorCount` also
  changes `explanations.ts`: a warning reported while explaining misfits no longer suppresses
  `noMatchingOverload`. That is probably right, but it is a behaviour change outside patterns,
  folded into a `fix(patterns)` commit. Say so in its message, or split it off.
- Still open from round 1:
  - The product split is still in `fitting/part-pairs.ts`.
  - `engine-design-v2.md` §7 and `phases.md` §6 still say an undecided type test is refused (5434).

### ARCHITECTURE DOC

Still accurate.

---

## Round 5

```
REVIEW: phase 6b, round 5
VERDICT: approve
```

The whole phase is `1be1a61f..a780e7b1`.

**History.** The commits after `cd28aef9` were rebuilt. `00b5680f` plus `13aa64bc` give the same
tree as `b7a8797d`: the diff between them is empty. The only new code is `b5811651`.

**Tests.** `difference-patterns`, `any-patterns`, `instantiated-tests` and `equivalent-forms` pass:
34 tests.

### Round 4, resolved or not

| Round 4 | Status |
| --- | --- |
| R4-1. A plain memo hides the seam's reads | **Resolved** (`b5811651`). The module-level `outsides` map is gone. Each `analyzedCases` now shapes its subject in the entry asking, whose log records every read of a declaration, and the banner says why. Since R3-1, the walk ends by type key. |
| Nit: the behaviour change hidden in a refactor | **Resolved.** The counting of errors only is now its own commit (`00b5680f`), whose message states the change to `explanations.ts`. |

### Still open: nits only, none blocking

- The product split (`productSplitOf`, `withPartAt`, `splitProducts`) still lives in
  `fitting/part-pairs.ts`, whose job is how two types pair their parts.
- `engine-design-v2.md` §7 and `phases.md` §6 still say an undecided type test is refused (5434).
  B157 changed that in this phase.

Neither is worth a tracker item. Both are a few lines each, and can go into the phase's last commit
or the merge review.

### Over the five rounds

The phase now holds its contracts:

- **One rule for names.** A name selects members by one rule, `namedSelection` with
  `selectionRefused`, whether it is written in a pattern or right of `-`.
- **One home for the `any` rules.** An `any` type holding another has one predicate,
  `TraitObjects.holds`, and one set of variants, `heldVariants`.
- **One rebuild.** A product split rebuilds through `rebuilt`.
- **Exhaustiveness on differences.** It covers what a difference takes out, wherever the
  difference stands, and rules out a case only those values reach.
- **One mistake, one report.** A refused pattern is reported once, derived from the errors its walk
  reported.

### ARCHITECTURE DOC

Still accurate.
