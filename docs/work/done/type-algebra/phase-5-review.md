---
description: review of proposal 21's phase 5 (properties — one walker, four folds; B133, B134, B141), diff 20657f23..3db24796 — read before fixing phase 5 or reviewing its fix
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-5]
---

# Phase 5 review — properties

```
REVIEW: phase 5
VERDICT: changes required
```

This review is a second opinion, not an instruction. Check each finding against the code yourself
and decide for yourself.

**What holds.**
- There is one walk, `value-walk.ts`, with three views and every property expressed as a fold over it.
- Sendability is one entries table, registered when the checker is built. It replaces
  `lifetime relevance`, so the lifetime rule, Inert and captures all read the same answer.
- B133 is fixed by reusing the conformance search's hypotheses, which takes away JsonForms' second
  cycle guard (`#deciding`). It is tested in both orders and after a silent probe.
- B134 and B141 are fixed and tested.
- The shuffled-order property runs on fresh, lazy checkers, so it does test the order in which
  answers are computed.
- docs/reuse and the architecture doc are updated, and B133, B134 and B141 are closed in the tracker.

## QUALITY — must fix

### 1. DRY: the walk has its own second rule for "expands without end", and it is wrong

**Where:** `value-walk.ts`, in `ValueWalk.step` (the `#nesting` map, `declarationOf` and the depth
check), together with `depthOf`, newly exported from `algebra/measures.ts`.

**What the code does:** the walk stops at a declared type whose depth is greater than the last
occurrence of the same declaration on its path. It then answers `again`, the same answer it gives for
a type reached a second time. The banner justifies this: "only a declaration refused for expanding
without end grows so".

**Why that's false:** the expansion rule (`rules/expansion/`, the .NET rule) refuses only growth built
from the declaration's *own* type parameters. A larger argument that is a closed type is finite, so the
rule accepts it, and the walk cuts it anyway:

```ista
extern live struct Session
shared struct Lease { n: Int }
live fn dispose(self: Lease): ()
struct Box<T> { v: T }
struct R<T> { t: T, r: R<Box<Session>>? }    // R<Int> → R<Box<Session>>: deeper, finite, accepted
struct Q<T> { t: T, r: Q<Box<Lease>>? }
struct F<T> { t: T, r: F<Box<fn() -> Int>>? }
fn hold(x: R<Int>) -> Int: 0                 // phase 5: no error;  main: 5609, holds live data
fn needs<T is Inert>() -> Int: 1
fn sends<T is Sendable>() -> Int: 1
… needs<Q<Int>>()                            // phase 5: accepted;  main: 5101
… sends<F<Int>>()                            // phase 5: accepted;  main: 5101
```

I ran these with the phase's `dist` (built after 3db24796) and with main's. `R<Box<Session>>`
itself is still refused. The bug is the cut: `again` returns nothing more (`holdsNothing`,
`undefined`, `true`).

**What it breaks:** every fold. That covers the data kind (`declaredKindsOf` walks `R<T>` and so
misses `Session`), Sendable and Inert, relevance (which drives `reachesDisposable` and so lowering's
disposal counts), handle reach, and must-use. It also puns: `again` now means two things, "reached
again on my path" (coinductive, which is sound) and "cut because it is deeper" (which is not).

**Fix (smaller than the current code):**
- Only `handledView` (the written field types) and `caseTypesOf` read types the layout hasn't cut.
  `heldView` and `laidOutView` read fields through layouts, which already turn an endless field into
  the error type using the expansion rule (`constructs/declarations/layout/index.ts`,
  `TypeExpansion.isEndless`).
- Have `handledView` ask that same verdict for each written field, and the type-match cases ask
  `rules/expansion/type-matches.ts`, through a checker member on `WrittenReader`.
- Then delete `#nesting`, `declarationOf`, the depth check and the `depthOf` export.

Once endless fields are cut, a program has only finitely many instantiations, so `TypeCycle` alone
ends every walk, and `again` keeps its one meaning. Write the three rows above as tests first and
watch them fail. The `Box<…9…<Session>>` test then passes with no bound at all.

**Cost if unfixed:** unsound Inert and Sendable answers, unsound data kinds, and wrong disposal
counts at run time, for any generic type that holds a fixed, larger instantiation of itself.

### 2. The phase's own rule, "never a walker or visited set of your own", broken in a file it touched

**Where:** `src/stdlib/natives.test.ts`, in `heldWithin`.

It still recurses with its own `seen` set over `partsOf(heldView(…))`. The phase added that rule to
docs/reuse and rewired this function's import, but kept the walk. One `foldValue` replaces it:
- `own`: true if the part is in `held`, false for a handle or an opaque kind;
- `enters`: not in `held`;
- `join`: `&&`;
- `settled`: not ok;
- `again`: true.

Tests are code (Clean Dev B.6).

## QUALITY — filed as debt

None. Both items above are in the phase's scope.

## CORRECTNESS

1. The rows in finding 1. This is a regression against main, not something new that is missing.
2. **Question:** is the difference decoder (`decoder.ts` `#difference`) covered by a committed test?
   - QA's probe (`src/compiler/qa-difference-probe.test.ts`, untracked) exercises it.
   - If that probe isn't kept, no acceptance criterion decodes a difference: 3b's rows compile and run
     `code: Int - 0`, but never parse `{"code": 0}`, the row in design 4.6.
   - Either keep a test here, or add that row to 3b.

## ARCHITECTURE DOC

`architecture.md` is still accurate. After fix 1, two docs need updating:
- `value-walk.ts`' banner: the paragraph about declarations nesting deeper.
- The `foldValue` line in `docs/reuse/types-and-fitting.md`, which says "a declaration nesting deeper
  inside itself ending it". It should say that endless fields are cut by the expansion rule.

Design 4.6 and phases §5 call encodability "a fold". The code decides it in the conformance search
instead, which is the better choice: a codec is a trait witness, and a declared codec overrides the
type's structure. Record that in those docs so they stay true.

## Root cause

The walker tries to guarantee its own termination with a heuristic. Before this phase it was a
count bound of 8, which wrongly cut `Box⁹<Session>`. Now it is a depth bound, which wrongly cuts
`R<Box<Session>>`. Each heuristic swaps one wrong answer for another, because "expands without end"
already has one exact home, the expansion rule, and layouts already apply it. The guarantee belongs
where the fields are read, not in the walk itself. That is "normalize at construction, in one place":
a view that hands the walk only finite fields makes termination follow from `TypeCycle`, with no
bound to tune.

---

# Round 2 — diff 20657f23..e976f268

```
VERDICT: approve (fold N1 in if cheap; not blocking)
```

As before, this is a second opinion: check it yourself.

## Round 1 findings

| # | Status | How it was checked |
| --- | --- | --- |
| 1, the depth cut | **resolved** | `#nesting`, `declarationOf`, the depth check and the `depthOf` export are gone. `handledView` asks `isEndlessField` (the verdict layouts use, now also a `CheckerContext` member), and the type-match cases ask `typeMatches.isEndless`. The `R`, `Q` and `F` rows are tests now. On the rebuilt `dist`, my probes are refused as they are on main (5609, and 5101 for Sendable and for Inert), and `G<(T,)>` still stops at 5125. The banner and the reuse line now say that `TypeCycle` alone ends the walk. |
| 2, `heldWithin` | **resolved** | It is now one `foldValue`. |
| The decoder question | **resolved** | `difference-codec.test.ts` runs end to end: it reads 5, refuses 0 as `Int - 0`, and refuses `"x"` with the left side's error. It also caught `_notAmong` being instantiated at a difference, which is now `laidOut`. |
| Docs: encodability | **open (low)** | Design 4.6 and phases §5 still call encodability "a fold". |

**Also good:** `innerOf`'s worklist and its `seen` set became the `through` hook on the same fold, so
handle reach is no longer a second walker, which acceptance criterion 5 asks for. The affected test
folders pass (24 files, 269 tests). A diamond of 18 levels of shared structs checks in the same time
as on main.

## New

### N1. DRY: laying out a form's part type is repeated per site (should; cheap)

`Encoder.#laidOut` strips at three sites (a struct field, a tuple item, a variant field), and the
decoder strips once inline. Lowering now spells `concreteIn(noSubstitution, …)` in six places.

This is PR4-1's concern again, through a second channel:
- The derived JSON form carries checker types into lowering.
- Choosing a part's codec needs the difference, but laying the part out needs the stripped type.
- So every read that lays a part out has to remember to strip.

**Fix:** give the strip one name in `lowering/declared-types.ts`, for example `laidOut(type)`, and
have both classes and the other four sites use it. "A checker type that lowering lays out goes
through `declared.laidOut`" then has one home.

**Cost if unfixed:** the next form kind, or the next site that reads a part, crashes on a difference
at layout. That only shows up once phase 3b lets programs write one.

### N2. Commit hygiene (nit, B.5)

`bf8efe01 refactor(checker): fold every property…` also changes behaviour:
- `Box⁹<Session>` is now live, where the old bound of 8 cut it;
- handle reach goes through cells;
- the meet sides, B141.

It also turns six `ProgramChecker` methods into fields. Either type the commit `fix`, or split the
behaviour fixes into their own commit, so that bisecting finds them.

## Architecture doc

Still accurate. The reuse lines are updated, `isEndlessField` included.

---

# Round 3 — diff 5ce297cc..81bc7adc

```
VERDICT: changes required (R3-1 only, a few lines; R3-2 should ride along)
```

As before, this is a second opinion: check it yourself.

## Round 2 findings

| # | Status | How it was checked |
| --- | --- | --- |
| N1, the strip spelled at each site | **resolved** | `declared.concrete` is the one name. Every former `concreteIn(noSubstitution, …)` site uses it; the only one left is its definition. |
| N2, commit hygiene | **resolved** | The commit is now `fix(checker): … (B141)`. |
| Docs: encodability | **open (low)** | Design 4.6 (line 510) and phases §5 (line 260) still call encodability a fold. |

**What changed and holds:**
- **The walker's cycle guard.** `TypeCycle` is deleted, and `ValueWalk` keeps its own path with a
  Tarjan lowlink. It keeps an answer only when that answer rests on no type above it on the path, so
  answers inside an unfinished cycle are recomputed, never reused. I traced the logic:
  - `#restsOn` is passed up only when it is below the current depth;
  - an answer cut short by `settled` or stopped by `enters` is complete;
  - a `meet`'s sides go through `step`.

  Its lowlink is simpler than `SearchGoals`', which also has to drop answers found under a
  hypothesis that turns out false. The two needs genuinely differ, so this is not a second answer
  to one problem.
- **`marksInEvery`** is extracted from `marksAllowedBy`, so the two share one definition rather
  than two copies.
- **Tests:** 52 files and 621 tests pass in the affected folders.

## New

### R3-1. Correctness: a struct entry's simple field makes the entry "live or simple" (should-fix now)

**Where:** `traits/data-kind.ts`, in `marksMeeting`. `simple` is meant to be added only through the
`each.every(…)` gate, but `each.flat()` already carries `simpleMark` from any field that may be
simple, because `entryMarks` defaults to `[simpleMark]`. So one surely live field no longer makes
the struct surely live.

```ista
extern live struct Socket
struct K { j: Socket, n: Int }
fn needs<T is DataKind<"live">>(t: T) -> Int: 1
live fn f(k: K) -> Int: needs(k)                                                 // accepted
live fn g<S is struct { k is struct { j: Socket, n: Int } }>(s: S) -> Int: needs(s.k)
// 5101: S["k"] … needs a kind among "live", not "live" | "simple"
```

The same happens with `j is DataKind<"live">, n: Int`. The concrete type and the constraint standing
for it give different answers. That is the inconsistency B134 exists to remove, and the test file's
banner promises the opposite ("as the concrete type behind it is"). This over-rejects: it is not
unsound, but it is wrong in code this phase added.

**Fix:**
- Take both `each.flat()` and `covered` above simple (`aboveBottom(…, simpleMark, …)`), and add
  `simpleMark` only through the gate.
- Add the row `['struct { j: Socket, n: Int }', 'live']` to `struct-constraint-kinds.test.ts`, and
  see it fail first.

### R3-2. B144 is stale before it's committed, and the memo has no test (should)

**Timings** of QA's B144 programs, run on this round's `dist` with `S22`/`H20` as written:

| Program | This round | QA's note, after phase 5 | Main's build |
| --- | --- | --- | --- |
| `S0…S22` | 0.46 s | 15 s | — |
| `S0…S22`, `Encodable`, a failing leaf | 0.49 s | 75 s | 16.4 s |
| `H0…H20`, `live fn hold` | 0.47 s | 17 s | — |

So the uncommitted row ("never memoizing a part reached again on another path", "15 s / 17 s after
phase 5") no longer describes the code.

**Fix:**
- Pin the lowlink with a test that doesn't depend on timing. For example, over the `S0…S22` diamond:
  `typesHeld` lists 23 types, or a counting `own` is asked 23 times.
- Then close B144 in this phase, or reword it to whatever remains.

The lowlink is the subtlest code in the phase, and right now only a timing gap QA happened to
measure stands guard over it.

## Architecture doc

Still accurate. The reuse line now describes the lowlink and drops `TypeCycle`.

---

# Round 4 — diff 5ce297cc..c5aa5d2f

```
VERDICT: approve
```

As before, this is a second opinion: check it yourself.

## Round 3 findings

| # | Status | How it was checked |
| --- | --- | --- |
| R3-1, a simple field leaking into a struct entry | **resolved** | Simple now enters only through the gate: field marks go through `aboveBottom`, which also removes duplicates. The row `struct { j: Socket, n: Int }` → live is in the test. On the rebuilt `dist`, both of my probes (`j: Socket, n: Int` and `j is DataKind<"live">, n: Int`) meet `DataKind<"live">`, as the concrete `struct K` does. |
| R3-2, the lowlink without a test, and B144 stale | **resolved** | `value-walk.test.ts` pins the lowlink: over `S0…S22`, `typesHeld` lists each type once. QA's `shared-parts.test.ts` runs 30 levels each for Sendable, codecs, kinds and the lifetime rule. B144 is not filed, since the phase fixed it. QA's three programs check in about 1.2 s, against 15–75 s before. |
| Docs: encodability | **open (low, not blocking)** | Design 4.6 (line 510) and phases §5 (line 260) still call encodability a fold. Put the one-line correction in this phase's docs commit. |

**Also checked:** handle reach now keeps handles as sets, which shares one set where possible
(`entitiesOf`), so reach no longer copies arrays down every shared path. The affected folders pass:
626 tests, 1 skipped.

## New

- **Nit:** `entitiesOf`'s TSDoc says "one of them where it holds the other", but the code reuses one
  only when the other is empty or the same set. Either say that, or leave the sentence out.

## Architecture doc

Still accurate.

---

# Follow-up — diff dab5e47e..bcf25b3e (struct-constraint entry defaults to `DataKind<"simple">`)

```
VERDICT: approve
```

As before, this is a second opinion: check it yourself.

**What holds:**
- **One place, one function.** The default is added where the entry is built (`entryRule` in
  `struct-constraints.ts`) by the same `withKindBound` that associated types use. Every reader of
  the model therefore sees it (normalize at construction), and there is no second rule for "a bound
  where none is written". The comments on `withKindBound` and `isSimpleKindBound` now cover both
  users. The spec line in §9.2 matches.
- **Tests.**
  - The table rows that hold live data now write their `DataKind`.
  - `struct { j is DataKind<"live" | "simple"> }` is `simple` under the default.
  - The refusal tests cover both kinds of entry: a trait (`Tag`) and a struct constraint.
  - Writing a `DataKind` widens the entry, and the same function is then refused for holding live
    data (5609).
  - Kinds, traits and conformance pass: 268 tests.
- **The message names the implied bound,** as the spec asks:
  `Field 'k: Socket' doesn't meet DataKind, so X doesn't meet struct { k is Tag & DataKind<"simple"> } (§8.1)`.

**Question, not a defect (B.2): an entry that can never be met is accepted silently.**
`fn g<S is struct { k is struct { j is DataKind<"live"> } }>` writes no `DataKind` on `k`, so `k` is
simple. But it must hold a live `j`, so no struct meets it. The declaration gets no diagnostic, and
every call fails naming `DataKind<"simple">`.

The same holds for an associated type bounded by a trait whose supertrait is `DataKind<"live">`,
because `withKindBound` counts only a written `DataKind`. This is consistent with what lozo decided,
so it is a question of how friendly the language should be. There are two cheap options:
- treat a kind the entry's own constraints already imply (nested entries, supertraits) as written;
- or report an entry whose marks meet in nothing (`marksInEvery` gives `[]`) where it is declared.

That is the spec owner's call. Nothing in phase 5 depends on it.

---

# Second follow-up — diff 5430760b..7a37baab (an implied kind counts as written)

```
VERDICT: changes required (one fix, small)
```

As before, this is a second opinion: check it yourself.

**What holds:**
- `withKindBound` is still the one home, and it now takes the whole `ConstraintSet`, so associated
  types and struct entries follow the same rule.
- The traits half is sound. `marksAllowedBy(traits) !== undefined` (a `DataKind`, Sendable, or a
  supertrait implying either) is an upper bound on the marks, so no default is needed.
- The rows that could never be met before are tests now and pass.

## SF2-1. A struct constraint turns the simple default off, so its unnamed fields escape it (must fix)

**Where:** `traits/data-kind.ts`, in `withKindBound`, the clause `structs.length > 0`.

**What goes wrong:** a struct constraint is open. It names some fields, and any other field is
unconstrained. So the kinds it implies are a *lower* bound ("it holds at least this"). The default
`DataKind<"simple">` is an *upper* bound ("it holds nothing kinded"). Dropping the upper bound because
a lower one exists lets every field the constraint doesn't name through. I checked this on this
commit's `dist`:

```ista
extern live struct Socket
trait Tag {}
struct Inner { j: Int, s: Socket }
struct X { k: Inner }
fn f<S is struct { k is ENTRY }>(s: S) -> Int:
  const x = s.k            // unmarked code holding an Inner, which holds a Socket
  0
live fn main(x: X) -> Int: f(x)
```

| ENTRY | Result |
| --- | --- |
| `Tag` | 5134: X doesn't meet `struct { k is Tag & DataKind<"simple"> }` (correct) |
| `struct { j is Tag }` | no error |
| `struct { j: Int }` | no error |

Adding a constraint makes the bound *accept more*. Unmarked `f` then holds live data with no
diagnostic anywhere: B134's hole, reopened. Associated types have the same hole now:
`trait HasData { type Data is Default }` refuses `Holder { type Data = Inner }` (5101, naming
`DataKind<"simple">`), but `type Data is struct { j: Int }` accepts it.

**Fix (small, same single home):** where no trait implies marks, the default should be
`DataKind<M>`, with M the marks the struct constraints imply (`marksMeeting` over the structs). That
is `"simple"` when there are none, or none say more. In other words, *what is implied counts as
written*, as an upper bound, not as no bound. This keeps every row in this commit:
- `struct { j is DataKind<"live"> }` → `DataKind<"live">`, live, met by `Inner { j: Socket }`, and
  `{ j: Socket, n: Int }` as well;
- `struct { j is DataKind<"live" | "simple"> }` → live or simple;
- `struct { j is Tag }` → `DataKind<"simple">`, which refuses `Inner { j: Int, s: Socket }`, the row
  that's missing.

Add both probes as tests (an entry, and an associated type) and watch them fail first.

**Root cause:** the decision was implemented as "a struct constraint implies a kind, so it is
written", where it should be "a struct constraint implies these kinds, so they are written". A
written `DataKind<X>` bounds a value from above; a struct constraint, being open, only bounds it from
below. Turning the lower bound into the upper bound is what makes the two mean the same thing.

---

# Second follow-up, round 2 — diff 5430760b..737a9fcd

```
VERDICT: approve
```

As before, this is a second opinion: check it yourself.

**SF2-1: resolved.** Where no trait says the kind, `withKindBound` now adds `DataKind<M>`, with M the
marks `marksMeeting` gives for the struct constraints, and `"simple"` when there are none. The
implied kind is now an upper bound, as a written `DataKind` is. I ran the probes on the settled
`dist` (a first run raced a rebuild in progress and is discarded):

| Entry, with `struct Inner { j: Int, s: Socket }` | Result |
| --- | --- |
| `k is Tag` | 5134 |
| `k is struct { j is Tag }` | 5134, naming `DataKind<"simple"> & struct { j is Tag & DataKind<"simple"> }` |
| `k is struct { j: Int }` | 5134 |
| `k is struct { j: Socket }` | `DataKind<"live">`: unmarked `f` holding `s.k` is 5609, and a mismatched `j` is 5134 |

So an open constraint now bounds the fields it doesn't name, and the rows that could never be met
stay met. Associated types follow the same rule (`HasY` refuses `Y`'s live `sock`, 5101). The tests
in kinds, traits, conformance and properties pass: 290.

**Nit (plan interim):** `data-kind.ts` imports the algebra's `unionOf`, while its siblings
(`known-constraints.ts`, `member-bounds.ts`, `struct-keys.ts`) use `unions/unions.ts`. The plan's
bounded interim keeps the algebra's `unionOf` read by nothing until 4a moves every caller at once.
Either import the old one here (one line), so that 4a's sweep stays the one switch, or tell 4a. For
mark literals the two agree, so behaviour is unaffected.

---

# Second follow-up, round 3 — diff 5430760b..6ab9683c

```
VERDICT: approve
```

As before, this is a second opinion: check it yourself.

**What changed, and why it's right:**
- **An open constraint no longer narrows a written `DataKind`.** In round 2, `marksMeeting`
  intersected them, so `DataKind<"live"> & struct { n: Int }` met in nothing and read as simple:
  unsound for a live bound. Now the traits' marks stand. They lose `"simple"` only where a named
  field can't be simple, which is §9.1's "holding kinded data at any depth is of its kind".
- **Several struct constraints unite their named and covered kinds.** For a "may be of" question
  that is correct: one value holds every field each constraint names.
- `marksInEvery` is private again, and the old `unionOf` is in use: the round-2 nit is resolved.

**Probes** on the settled `dist`, with `struct Inner { j: Int, s: Socket }`, an unmarked `f` holding
`s.k`, and a live `g` passing `s.k` to `DataKind<"live">`:

| Entry | `f` | `main(X{k: Inner})` | `g` |
| --- | --- | --- | --- |
| `struct { j: Int }` | ok (simple) | 5134 | 5101 |
| `DataKind<"live"> & struct { j: Int }` | 5609 | ok | ok |
| `DataKind<"live" \| "simple"> & struct { j: Socket }` | 5609 ("of kind live") | 5134 (`j: Int`) | ok |
| `struct { j: Int } & struct { m: Socket }` | 5609 | 5134 (no `m`) | ok |

Every answer agrees between the data rule and the trait bound. Two earlier no-error runs raced a
rebuild of `dist` and are discarded. The tests in kinds, traits, conformance and properties pass:
293.

Dropping the body hold in QA's associated-type row is right: B143's duplicate 5609 is tracked on
its own.
