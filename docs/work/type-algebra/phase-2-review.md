---
description: review of proposal 21's phase 2 (the algebra), seven rounds — meets, differences, the descriptor, emptiness, the entries tables, the strip, and the law, twin and oracle tests, against plan.md's acceptance criterion 2 — read before revising phase 2 or starting a phase that builds on the algebra (3b, 4a, 5, 6, 7)
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-2]
---

# Phase 2 review

## Round 7 (6b53014e..1d8e3084)

```
REVIEW: phase 2, run-independent walk and disjoint product split (aba45671; QA's test c38ad19b)
VERDICT: approve with debt
```

| Item | Status |
| --- | --- |
| Round 6 must-fix 1, the cap decides by a run-dependent walk | **Resolved,** by both routes. See below. |
| B142 | **Narrowed** to a residual in the stable key. See debt 1. |
| P59, the quadratic union constructor | Open, owner 4a. The row now has the tuple timings below. |

- **The product split is disjoint.** Branch *i* keeps the items before *i* inside the negative,
  takes item *i* outside it, and leaves the rest. This is the standard disjoint decomposition, so
  no value is walked twice. The negatives that miss a branch are dropped at every level, which is
  exact for covariant items.
- **The walk order is run-independent.** `stableKeyOf` spells a nominal type by its module and
  name, sorts union members, and leaves only ties to the identity key.
- **My round-6 probes, re-run as they were on this head:**
  - `(A | B, Bool × k)` below every one-value tuple but one, keying `A` or `B` first, for
    k = 5, 6, 7 and three choices of the missing tuple. All 18 answers are `no`, the same in
    either keying order, in 3–117 ms. At round 6 the same questions split between `no` and
    `budget`, at up to 0.9 s each.
  - `(Bool × w)` below every one-value tuple, or every one but one:
    - w = 8 and w = 10 decide (`yes` or `no`), in at most 1.6 s;
    - w = 11, 2,048 tuples, still reaches the cap and answers `budget` in 1.2 s, though within
      the measure.

    Its walk is structural, so the answer is the same in every run, which is what Rule 2 asks.
    Design 3.5's stronger form, "no question within the measure reaches the cap", is still not
    true. Route (b) was accepted instead.

### QUALITY — filed as debt

1. **B142, narrowed: three spellings in the stable key aren't run-independent.**
   - The spellings:
     - a type parameter by its bare name (`'T`), so the `T`s of two declarations tie;
     - a trait by its name without its module;
     - an inference variable by `identityOf`, a creation counter.
   - The effect: ties fall back to the identity key, whose numbering depends on what was keyed
     first. So a question at its cap that holds two such types can still differ between runs.
   - Note 3 gives the spellings: a parameter by its owner's qualified name and position, a trait
     by module and name, a variable by its site.
   - Rare, since it needs both a tie and the cap. It is cheap enough to do with phase 7, which
     brings variables into questions.
2. **P59, re-measured.**
   - Union-construction timings: one-value tuples take 1.1 s for 256, 20.7 s for 1,024 and
     167 s for 2,048; 1,000 string literals take 2.0 s.
   - That puts the constructor, not the question, as the cost of large unions. Phase 4a should
     treat it as a precondition.

## Round 6 (298da10c..6b53014e)

```
REVIEW: phase 2, budget measured before the search (f87e96ba; QA's test dd8045d3)
VERDICT: changes required (QA 5c, my B142, holds only below the far cap)
```

**The approach is right.** `measures.ts` decides the budget from the question's types alone:
distinct types by key, and depth. It is order-independent and run-independent, and it is what
design 3.5 asks for.

**The far cap isn't far.** `emptiness.ts` keeps a cap "for a pathological walk only, far past what
any question within the budget reads". The emptiness search is exponential in a product's items
against its negatives, so small questions reach it. Every probe below runs on this head:

| Question | Distinct types | Answer |
| --- | --- | --- |
| `(Bool × 8)` below every one-value tuple but one | ≈260 | `budget` by the cap, after ~0.9 s |
| `(A \| B, Bool × 6)` below every one-value tuple but `(A, false, …)`, `A` keyed first | ≈140 | **`budget`** |
| the same, `B` keyed first | ≈140 | **`no`** |
| `(A \| B, Bool × 7)` below every one-value tuple but the last, `A` / `B` keyed first | ≈270 | `no` / `budget` |

At the cap, the step count decides again. The walk is in identity-key order, which numbers
declarations by when they were first keyed. So QA's violation 5c holds two widths past QA's
test, which stops at four `Bool`s.

### QUALITY — must fix

**1. Rule 2, design 3.5 and note 3: no question within the measure may reach the step cap, or the
cap's walk must not depend on the run.** Two ways, the tech-lead's choice:
- make the measure bound the search's worst case: a product's items against its negative
  products, the split's real cost, measured from the types. Every question within it then
  finishes under the cap, and the cap becomes `unreachable(…)`;
- or order the walk by a run-independent key: declarations by qualified name, as note 3 says.
  The cap's verdict is then the same in every run, though it is still decided by steps.

The first is what design 3.5 means. Either way, QA's test should take the width up until the cap
is reached. B142 stays open, updated with these probes.

### QUALITY — filed as debt

1. **The union constructor is quadratic, and each pair is a full question (P59).**
   - Measured: `unionOf` over 100, 300 and 1,000 string literals takes 22 ms, 186 ms and 2.1 s.
   - The cause: `withoutWithin` compares every pair with `isBelow`, and two literals of one base
     share a component, so they reach the emptiness search.
   - Design 3.5 asks for members grouped by head, and "different heads mean no" first. A literal
     is below only itself and its base.
   - Owner 4a, which makes this the constructor of every union, against its 10% corpus-time
     criterion.

## Round 5 (654283c1..298da10c)

```
REVIEW: phase 2, round-4 fix (df14f0aa)
VERDICT: approve with debt
```

| Item | Status |
| --- | --- |
| Round 4 must-fix 1, QA 5: the budget depends on spelling | **Resolved.** `canonical` orders by identity key and deduplicates: a question's positives and negatives (`nested`), a union's members and a meet's parts (`derived`), the negatives at every split (`#clauseEmpty`), and the atoms (`#atomsEmpty`). Everything downstream inherits that order: `productSplit`'s negatives, the bounds of open atoms, the descriptor product. So one question key walks one way. Re-probed on this head: all four spellings of round 4's table answer `budget`. QA's test now asks a respelled union too. Algebra and meet-guarantee tests: 55 pass. |
| B141 | Left to phase 5, as narrowed. |

Two orders now coexist on purpose:
- **listing order** (text, then key) for normal forms people read, such as a meet's parts, `any`
  constraints and which equivalent member is kept, so a printed type reads the same in every
  run;
- **identity-key order** for walking a question, so one key walks one way.

`keys.ts`' banner states both.

### QUALITY — filed as debt

1. **Rule 2 holds within a run, not across runs (B142).**
   - The cause: identity-key order is fixed by structure for literals, primitives and tuples, but
     declarations are numbered by when they were first keyed (`type-keys.ts` `identityOf`). That
     depends on the checking order: `ista check` against an editor opening one file first.
   - The effect: a question at its budget's edge that involves several nominal declarations may
     answer a verdict in one run and `budgetAnswer` in another.
   - The fix: design 3.5's own, a budget decided from a measure of the types taken before the
     search.
   - Rare, so not blocking.

## Round 4 (d145b853..654283c1)

```
REVIEW: phase 2, QA round 2 fixes (18c6944d)
VERDICT: changes required (one item: QA violation 5 is not closed)
```

| Item | Status |
| --- | --- |
| Q92, the budget stop in the root combinators | **Resolved** (08d12660). `everyAnswer` and `someAnswer` are Kleene again, and the stop lives in the question (`spent()`). Removed from the tracker. |
| QA 4, a meet holds nothing (my B141) | **Half closed.** A meet now holds what either side holds, so `T & (Lease, Int)` finds the `Lease`, and QA's test passes. It still never holds the sides themselves, so a side's own property is lost to every reader without a meet case. See below. B141 stays open, narrowed. |
| QA 5, the budget depends on order | **Not closed.** See must fix 1. |

### QUALITY — must fix

**1. Rule 2 and design 3.5 ("the budget counts the size and depth of the descriptors a question
reads, never the steps taken"): the verdict still depends on how a question's types are
spelled.**

`listed` sorts a question's top-level positive and negative types, which fixes the order of
arguments, the case QA's test varies. The search below still runs in written order:
- a union's descriptor lists its members as written (`descriptors.ts`, `derived`);
- the negative split appends `split.members` as written (`emptiness.ts`, `#clauseEmpty`);
- `productSplit` walks its negatives in that order.

Union keys sort members (`type-keys.ts`), so differently ordered spellings of one question share
one entries-table key. `listed` can't repair this either: it orders by `typeText`, which prints
members as written.

Probed on this head with QA's types (`noProgramRules`, so each spelling is computed afresh):

| `first` | `second` | `areDisjoint(first, second)` |
| --- | --- | --- |
| `Int \| (Bool, …, Bool)` | `large \| Int` | `budget` |
| `Int \| (Bool, …, Bool)` | `Int \| large` | **`no`** |
| `(Bool, …, Bool) \| Int` | `large \| Int` | `budget` |
| `(Bool, …, Bool) \| Int` | `Int \| large` | `budget` |

All four have the same pair of keys. In a checker, the first spelling asked fills the table for
all four, so the verdict depends on which code asks first. That is QA's violation 5 exactly, one
level down.

Fix, the tech-lead's choice:
- what design 3.5 says: decide "past the budget" from a measure of the types, fixed before the
  search (size and depth of the descriptors, which don't depend on member order), and let the
  search run within it;
- or make every enumeration in the search canonical by key, not by text: union members in
  `derived`, the negative split, and `productSplit`'s negatives. QA's test should then also
  permute members inside the unions, not only the arguments.

### QUALITY — filed as debt

1. **B141, narrowed: a side's own property is lost through a meet.**
   - The entry: `heldPartsOf(meet)` is `parts.flatMap(heldPartsOf)`, what each side *holds*,
     never the side.
   - Data kinds, probed on this head: `valueKindsOf(Session & T)` is `[]`, while
     `valueKindsOf(Session)` and `valueKindsOf(Holder & T)` are `["live"]`, for
     `extern live struct Session` and `struct Holder { s: Session }`. `ownValueKindsOf`'s
     `mayOwnKind` is nominal-only, and a meet isn't one.
   - Must-use: `isFuture` and `isResult` don't see the `Future<Int>` of `T & Future<Int>`.
   - Disposability and sendability are right: each has its own meet case.
   - The comment "a value of a meet … holds what either side holds" is true. What's missing is
     "and is what either side is".
   - Owner phase 5 (per-fold meets), to close before 3b or 6. The tracker row is updated.

## Round 3 (e1eb1f5d..2a923cc5)

```
REVIEW: phase 2, QA fixes (27e4febb; QA's tests 54eb081b; a973279c only respells any types)
VERDICT: approve with debt
```

QA's three violations are fixed. One fix moves a hole rather than closing it (B141). One puts a
single caller's shortcut into a root helper (Q92). Neither affects a verdict while nothing builds
a meet outside the algebra, but both must close before 3b or 6 do.

| QA violation | Status |
| --- | --- |
| 1. A meet folds as either side's guarantee | **Fixed for the four folds QA tested:** sendability takes the least level either side gives, disposability either side's, finiteness either side's, and the JSON form the side that has one. `foldedPart` is gone. **But** `heldPartsOf`'s meet entry became `holdsNone`, so every other walker reader sees a meet as holding nothing. See debt 1. |
| 2. Equivalent members keep the first written | **Fixed.** `withoutWithin` keeps, of two equivalent members, the first by `byKey`, so a union or meet has one key in either order. QA's "one key" law covers it. |
| 3. The 2ⁿ boolean case never returns | **Fixed.** `productSplit` skips a negative that misses the product at some item, which is exact for covariant items and prunes the split. The combinators stop at `budgetAnswer`. The second fix is in the wrong layer. See debt 2. |

### QUALITY — filed as debt

1. **A meet holds nothing for the property walker (Contain complexity; Normalize at
   construction).**
   - The entry: `held.ts`' meet entry is `holdsNone`. Its comment, "a meet's folds ask each of
     its parts whole", holds for the four folds that got their own meet case. It doesn't hold
     for the other readers of `heldPartsOf`, `heldType` and `heldTypes`.
   - Data kinds: probed on this head, with `extern live struct Session` and
     `fn f<T>(t: T, s: Session)`, `valueKindsOf(Session & T)` is `[]` while
     `valueKindsOf(Session)` is `["live"]`. `composedKindsOf` reads `writtenPartsOf`, which is
     `heldPartsOf` for a meet, and `mayOwnKind` is nominal-only. So unmarked code may hold a live
     value through a meet.
   - Must-use: `heldType(type, isFuture | isResult | isDisposable)` sees no
     `Future<Int>` inside `T & Future<Int>`.
   - Why it is debt, not a quick fix: every may-hold reader needs a meet's parts, as a union's,
     but sendability needs the walk to stop at the meet, because it takes the stronger guarantee.
     That is phase 5's "one walker, four folds" with per-fold meets.
   - Filed as **B141**, owned by phase 5 and to close before 3b or 6 makes meets reach checking.
     The tech-lead should add "a meet's data kinds are its parts'" (`Session & T` is live) to
     phase 5's acceptance criteria.
   - Round 2's `foldedPart` was also wrong here: it gave the folded part's *parts*, not the part.
2. **The root combinators stop at the budget (Stable dependencies; Local reasoning).**
   - The change: `everyAnswer` and `someAnswer` (`type/answers.ts`, imported across the checker)
     return as soon as an item answers `budgetAnswer`.
   - The banner's reason: every part asked after would answer `budget` too. That is true inside
     one `EmptinessQuestion`, whose reads share one `#left`. It is false where the helpers
     combine separate questions, each with its own budget: `equivalent`'s two `isBelow`s,
     `traitsImply` over `relatedAt`, and `#anysEmpty` over the seam.
   - The result: the Kleene operators stop being order-independent. `everyAnswer([budget, no])`
     is `budget`, while `everyAnswer([no, budget])` is `no`, so `equivalent(a, b)` can differ
     from `equivalent(b, a)` once one direction runs out.
   - Fix: keep the shared combinators Kleene, and stop inside the question (`#clauseEmpty`,
     `productSplit`) once `#left` is spent.
   - Filed as **Q92**. It is cheap enough to do in this phase, before 4a builds every relation on
     these helpers.

### Nits

- `algebra/index.ts:58`: `unionOf`'s doc still says "an equivalent one into the first written".
  Since QA fix 2 it is the first by `byKey`, as `inclusion.ts`' banner says.
- `types/type/folded-part.test.ts` is named for the module this round deleted. It sits in
  `type/` but tests `traits/` folds (`isSendable`, `isDisposable`). Rename and move it beside the
  folds (B.6). It also covers neither data kinds nor must-use, which is why debt 1 got through.
- The tracker's next-id counter was stale: Q90 and Q91 had been filed without bumping it. This
  round's item took the next free id, Q92, and the counter now reads Q93 and B142.

## Round 2 (19e7c250..2db1fec2)

```
REVIEW: phase 2, re-review
VERDICT: approve with debt
```

Every blocker is resolved: three by fixes, and two (4, 5) by the tech-lead's decisions. The
algebra's law, unit and substitution tests pass on this head (32 tests, run by the reviewer). The
new debt is one lowering lookup that the `any` decision invalidates, filed as B140.

| Round 1 | Status |
| --- | --- |
| 1. Variance in one home | **Resolved.** `form-variance.ts` exports `childVariances` and `sameArity` only. The meet (`metChildren`), inclusion (`meetBelow`) and trait implication (`relatedAt`) pair each form's `typeChildren` with its variances through one dispatcher, `related`. A product split asserts its items are covariant. Nit below. |
| 2. `traitImplies` puns "not yet" as "no" | **Resolved.** The seam returns `Answer`. `traitsImply` combines with `someAnswer` and `everyAnswer` over `relatedAt`, `#anysEmpty` keeps the "not yet", and `membership` checks the target for variables too. |
| 3. No integer intervals | **Resolved.** `basic-sets.ts` decides `Int` as sorted, disjoint intervals, with points, rays and the whole line. Complement and intersection check out by hand, including adjacent and unbounded ends. Phase 6's range is one more interval atom. |
| 4. JSON decoder for a difference | **Re-scoped** to phase 5 by the tech-lead (phases.md, "A difference's decoder"). |
| 5. A meet of two `any` types of one trait | **Resolved** per the tech-lead's option (a). One `AnyType` holds both instantiations, `anyText` prints it as the meet, and design 2.1 records it. Lowering still finds an `any`'s constraint by trait, filed as **B140**. |
| 6. Oracle covers basics and pairs only | **Resolved** for a struct (`Box`) and an extern type (`Array`). The algebra reads the program's own checker, and values are typed as their own instances (`Box<1>`). No enum or recursive alias reaches the run time yet: a gap, not a blocker. |
| 7. `isTestable` in a test kit | **Resolved.** It is in `algebra/index.ts`, `differenceOf` asserts it, and the laws import it. |
| 8. Bounded interims | **Partly.** docs/reuse marks `join.ts`' `presentPart` as an interim until 4a. plan.md's interims list still names only `unionOf`, and nothing bounds `constructorsOf` beside `exhaustiveness/shapes.ts`' readers. That is the tech-lead's line to add. Not blocking. |
| Debt B138, B139 | Open in the tracker, as filed. |
| Correctness 1, `CheckedBody.concrete` unfolding | **Resolved.** It reads `instantiation.declared`, which is `substituted.type`, as lowering's `concreteIn` does. |
| Correctness 2, determinism | **Resolved.** Design 3.4 states the real order: as types read, then by key, the key being a counter. `anyOf` builds each constraint's sort type once. |
| Nits | All resolved: the stale reference, the `unfolding` guard (now `unreachable`), the `mapParts` comment, the shared `someAsked`/`everyAsked`. `withoutDifferences` taking the whole seam is now stated in design 3.2. |
| Architecture doc | **Resolved.** Design 1.3 and 3.2 now name where the queries, `recursiveOf` and `constructorsOf` live, with their real signatures. |

### QUALITY — filed as debt

1. An `any` holding one trait twice reaches a lowering lookup by trait.
   - The lookup: `synthesized/trait-objects.ts` reads a required field through
     `on.constraints.findIndex((each) => each.trait === trait)`.
   - Example: on `any(Conv<Int>) & any(Conv<String>)`, a required field of `Conv<String>` is
     read with `Conv<Int>`'s witnesses and field types.
   - Design 2.1 says "lowering lays it out as any `any` type", which holds once the lookup
     matches the constraint (`sameConstraint`).
   - `types/traits/any-types.ts`' banner, "none may be named twice", now holds only for a written
     `any`.
   - Reachable from 3b. Filed as **B140**.

### Nits

- `childVariances` (`form-variance.ts`) and `typeChildren`'s function entry (`type-children.ts`)
  list a function's positions in one order in two files, and a mismatch fails silently:
  `metChildren` defaults a missing variance to `same`, and `meetBelow` skips any child with no
  variance. One `unreachable` on unequal lengths, or a law over the universe's functions, would
  make a slot added to one file and not the other fail loudly.
- `#componentEmpty` (`emptiness.ts`) answers `noAnswer` in its `default`, which no component
  reaches. It should be `unreachable`, as `productEmpty`'s check is.

## Round 1 (ca74cbd6..f70527ec)

```
REVIEW: phase 2
VERDICT: changes required
```

The core holds up. Emptiness as the one primitive, the descriptor derived and memoized, one
coinductive guard per question, only top-level answers kept in tables registered at checker
build, and interned answers combined three-valued all match design 3.1–3.6. The naive twin
shares no code with the algebra. The cache check runs cold, warm and shuffled. The strip goes
after substitution in both places.

Five things block. Two are acceptance-criterion items that were silently left out. One is a
seam signature that puns "not yet" as "no". One is variance encoded outside its one home. The
last is a meet the code leaves standing although the representation's invariant says it can't
exist, and lowering then crashes on it.

### QUALITY — must fix

**1. One home for variance (design 4.5, note 6; DRY): a function type's positions are listed
twice, and three of `form-variance.ts`'s entries have no reader.**

- `algebra/index.ts:176` (`meetsByKind.function`) walks parameters, pack, result, mark and
  send.
- `algebra/components.ts:179` (`functionBelow`) walks the same five positions in its own list.
- `sameArity` (`components.ts:168`) hard-codes "passing and arity are the same". Its comment
  cites `formVariance.passing` and `arity`, but no code reads either.
- Products hard-code covariance: `productSplit`, and the tuple and shape meets through
  `meetOf`. `formVariance.item` is never read.

Example: Rule 14.6 adds `Future<Never>` inside every `Future<T>`, and proposal 20 adds names to
function types. Either change means editing `meetsByKind.function`, `functionBelow` and
`sameArity` in step, and missing one makes the meet disagree with inclusion. The law "meet in
their greatest lower bound" catches that only for the positions the universe varies.

Phase 4a points five more encodings at this table (`UsageWalk`, `fitsByParts`, `partPairs`,
`equalParts`, `functionFits`). By then the table must be the encoding, not a description of one.

Fix: one list of positions per form, each a variance and how to pick it from a type, in
`form-variance.ts` or beside it. `metAt` (the meet) and `related` (inclusion) both iterate that
list. `sameArity` becomes the `same` entries read through it.

Cost if unfixed: every later change to function types, plus 4a's migration, edits three places
inside the algebra.

**2. No punning (AGENTS; design 3.1, "no question binds a variable… any answer it would decide
is not yet"): `TypeRules.traitImplies` returns `boolean`, so "not yet" reads as "no".**

- `type-rules.ts:107` declares it as returning `boolean`.
- `traitsImply` (`traits/constraint-implication.ts:54`) decides with
  `isBelow(…).kind === 'yes'`, so a `pendingAnswer` becomes `false`.
- `#anysEmpty` (`emptiness.ts:207`) turns that `false` into `noAnswer`, a decided answer, and the
  entries table keeps it.
- `#atomsEmpty`'s guard (`emptiness.ts:157`, a variable atom turns "no" into pending) sees only
  top-level atoms. A variable inside a trait argument slips past it.

Example (phase 7): `isBelow(any Source<?v>, any Source<Int?>)`. `traitsImply` asks
`isBelow(?v, Int?)`, gets `pendingAnswer`, and returns `false`. The emptiness check answers "not
empty", so the question answers a decided `noAnswer`, cached under a key holding `?v`. The fit
fails instead of deferring.

The same gap is in `membership` (`resolution/conformance/trait-objects.ts:154`): it answers
pending when `type` holds a variable, but not when `target` does (`any Source<?v>`).

Fix: `traitImplies` returns `Answer`, `traitsImply` combines with `everyAnswer` and `someAnswer`,
and `membership` checks the target too.

Cost if unfixed: the seam's contract changes after 4a and 7 have built on it, or phase 7 ships
wrong verdicts under variables.

**3. Plan conformance (acceptance criterion 2; B.2, no silent drift): the integer component has
no intervals.**

`basic-sets.ts` decides integers as finite or cofinite sets of literals. Design 3.4 makes the
integer component "a union of intervals, so ranges are exact (B130)", and design 3.3 says
"literals and intervals intersect". phases.md's universe lists "integer intervals", and
acceptance criterion 2 requires a universe "that covers every descriptor component". Neither
the universe nor the code has an interval.

Example: B130 (phase 6) needs `case 1..=3` on `x: 1 | 2 | 3` to select `1 | 2 | 3` as the meet
of `x`'s type and the range. With no interval atom, phase 6 must change the descriptor's integer
component and `basicEmpty`, the core this phase was meant to front-load ("the risky algebra
first").

Fix, the tech-lead's choice:
- implement it here, as an internal interval atom with `basic-sets.ts` over bigint interval
  unions, where a finite set is unions of points and a cofinite one is the complement;
- or move it into phase 6's scope in plan.md and phases.md, and say so.

What may not stay is the silence.

**4. Plan conformance (acceptance criterion 2, "the final `meet` and `difference` entry in
every kind table, with the semantics `phases.md` gives"): `json-forms#form`'s `difference`
entry isn't final.**

phases.md's table says "a difference's decoder checks membership", and design 4.6 says
"`code: Int - 0` refuses `0`". `rules/boundary/json-forms.ts:208` instead answers
`{ kind: 'none', reason: 'a JSON form, which no difference has yet' }`. A comment defers it,
with no owner and no tracker entry.

Example: once 3b makes `struct Event { code: Int - 0 }` writable, a durable or host boundary
that encodes `Event` refuses it as having no JSON form. Phases 5 and 6 were told to build on
this entry rather than write their own.

Fix: `of`'s form plus a membership check on decode. Or, if the tech-lead moves it to phase 5,
the shared-files row and phases.md say so.

**5. Normalize at construction; the representation's own invariant: two `any` types of one trait
leave a meet of concrete types.**

Probed against this branch:
`meetOf(any Conv<Int>, any Conv<String>)` gives `meet (any Conv<Int>) & (any Conv<String>)`.

The `any` reducer (`algebra/index.ts:204`) returns `undefined` when the two types share a trait,
so `meetAll` leaves a `meet`. `MeetType`'s doc says "a meet of concrete types is never one"
(`type/index.ts`), and so does design 2.1. Lowering's type table and extern keys treat `meet` as
unreachable on that premise (`lowering/tables/type-table/index.ts`, `tables/extern-keys.ts`).

Example: from 3b on, `fn f(x: any Conv<Int> & any Conv<String>)` resolves through `meetOf` and
reaches `unreachableInLowering`.

Fix, the tech-lead's decision before 3b forks:
- `AnyType.constraints` holds two instantiations of one trait, so this is
  `any(Conv<Int> & Conv<String>)`, as design 3.3 reads `any(X) & any(Y)`;
- or the design admits this meet, its doc and lowering say how it is laid out, and the
  invariant is restated.

### QUALITY — should fix now (cheap while nothing reads the algebra)

**6. Test sufficiency (acceptance criterion 2; design 11, "probes for the finite universe"): the
oracle covers basics and pairs only.**

`test/algebra-oracle.sweep.test.ts:29` uses `noProgramRules`, with literal, primitive and
two-tuple values and patterns. No nominal type, enum, extern type, recursive type or `any` type
reaches the run time.

Those components are where the algebra's semantics is a modelling choice: a nominal or function
value has "one type, its own, and is a value of every type above it". The naive twin makes the
same choice by construction (its banner says so), so the two agreeing proves nothing about it.
The oracle is the only independent check, and it doesn't exercise that choice.

Fix: probe what patterns can write today, using the law universe's declarations: `x is Box`,
`x is Res`, `x is Array`, the recursive `L`. Also cover the meets and differences of those.

**7. DRY; design 3.3 ("the algebra asserts it rather than reporting it"): the rule for what may
stand right of a `-` lives in a test kit.**

`isTestable` sits in `algebra/universe.test-kit.ts:152`, and `differenceOf` asserts nothing.
Phase 3b must check the same rule in `written/`, and that would be its second home.

Fix: `isTestable` moves into the algebra. `differenceOf` asserts it, 3b's resolution calls it,
and the kit imports it.

**8. No double standards, bound it (Clean Dev; plan.md "Bounded interims"): the interims list
names two `unionOf`s, but phase 2 made more pairs.**

- `optionalOf`, in `unions/unions.ts` and in the algebra.
- `presentPart`, in `fitting/join.ts`, returning `Type | undefined`, and in the algebra,
  returning `Type`: one name, two signatures.
- `constructorsOf`, beside `exhaustiveness/shapes.ts`' `ownConstructors` and
  `declaredConstructors`.

docs/reuse line 71 still offers `join.ts`' `presentPart` with no end date.

Fix: list each in plan.md's interims, with the phase that deletes the old one (4a, 4a, 6), and
mark the reuse lines the same way.

### QUALITY — filed as debt

1. Graph rebuilds build a meet or a difference raw.
   - The paths: `type-children.ts:127–128` rebuilds by spread, `rebuiltFrom`
     (`identity/recursive-types.ts:372`, every `mapRecursive`, so every substitution into a
     recursive alias) takes it for a node that holds the recursion, and so does `recursion.ts:32`.
   - Example: with 3b's syntax, `type L<T> = T & (Int, L<T>)?` at `T = Int` keeps a meet of
     concrete types, and lowering crashes on it.
   - The union's entry is `unreachable` for this reason, but a respelling (`unaliased`) needs
     the raw path, so the graph rebuilders must take the constructors instead.
   - Filed as **B138**.
2. `boundOf` answers only `keyof(S)` (`wiring/program/program-type-rules.ts:248`).
   - Design 1.2 also bounds `S[K]` by its entry and a type `match` by the union of its cases.
     Without them, such a type reads as unbounded, so the algebra answers "no" where "yes" holds.
   - No phase owns them. Filed as **B139**.

### CORRECTNESS

1. **Question (may be load-bearing): `CheckedBody.concrete` unfolds, `concreteIn` doesn't.**
   - The behaviour change: compile-time computation's earlier fields went from
     `substitute(…)` to `instance.concrete(…)`, which is
     `unfolded ∘ withoutDifferences ∘ substitute` (`rules/computation/index.ts:299`). So a field
     typed by a recursive alias now carries its body, not the recursive type.
   - Two definitions: lowering's `concreteIn` doesn't unfold, so "a declared type made concrete
     for an instance" now has two meanings (no double standards). The new member also widens
     `CheckedBody` (`surface/checked-body.ts:419`), a high fan-in surface.
   - The ask: say whether computation needs the unfolding. If it doesn't, read through
     `substituted.type`, the base without the unfold.
2. **Determinism, against what the design says.**
   - The mismatch: design 3.4 says atoms order "by qualified name… Type keys already order this
     way". They don't: `identity/type-keys.ts:75` numbers identities with a global counter.
     `keys.ts:32` orders by printed text, then key, which is deterministic wherever it shows.
   - Docs: update design 3.4, since the code wins.
   - Comparator: `anyOf`'s builds a new `AnyType` for each comparison and prints and keys it.
     Compute each constraint's sort key once.

### Nits

- `emptiness.ts:20` cites `tables.ts`. The tables are in `questions.ts`.
- `descriptors.ts:42,83`: the module-level `unfolding` set answers "no values" for a cycle no
  constructor guards, and memoizes that. `aliasCycle` already rejects such aliases, so this
  should be `unreachable(…)`, not a silent answer.
- `parts/type-parts.ts:225`: "Building one of these takes no rule of the program: only a union
  and a recursive type's graph normalize" is false now that meets and differences rebuild
  through the algebra. `mapParts`' type parameter should exclude `MeetType | DifferenceType`, as
  `substituteKept`'s does.
- `withoutDifferences(type, rules: TypeRules)` takes the whole seam (design 1.2: each function
  takes the part it reads).
- `someAnswer<() => Answer>([…], (decide) => decide())` appears five times. One named
  combinator in `answers.ts` reads better.

### ARCHITECTURE DOC

- `architecture.md` and `docs/reuse/types-and-fitting.md` are accurate.
- `engine-design-v2.md` needs these updates:
  - 1.3 and 3.2 call `algebra/index.ts` the one surface holding the queries. They are in
    `questions.ts`, which is checker-internal.
  - `recursiveOf` takes a `RecursiveGroup`, not `(graph, rules)`.
  - `sampleOf` returns a one-value `Type`.
  - 3.4's ordering claim (correctness item 2).
- The reuse one-way rule phases.md asked for, "the `None` helpers are the only spellings of
  `None` questions", isn't stated. It can't be true until 4a, so state it with that bound.

### Process

- Phase 2 changed `CheckedBody`, which isn't in the plan's shared-files table. There was no
  conflict, since it lands before 6 and 7, but the table should list it.
- `src/compiler/checker/types/algebra/probe.test.ts` is untracked in this worktree and isn't
  part of the reviewed commits. It isn't the reviewer's; whoever owns it should delete it
  before the phase merges.
