---
description: QA of proposal 21's phase 5 (properties) against plan.md's criterion 5 and phases.md's phase 5 scope — verdict, reproductions, tests added — read before fixing phase 5 or starting 3b
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-5]
---

# Phase 5 QA (20657f23..3db24796)

```
VERDICT: fail
```

In every reproduction, `ista` is `node <worktree>/dist/cli/main.js` after `npm run build`.

## What holds

- **B133:** the row holds in every order tried. That covers the CLI with `A` first, `B` first and
  after the silent probe `type Probe = A | any(Encodable)`, a three-struct cycle in four orders,
  and the corpus order sweep over the new `boundary/invalid-codec-cycles.ista`. A mutually
  recursive pair with no failing part still crosses both ways at run time.
- **B134, the row as written:** `s.k` under `k is DataKind<"live">` is live for the data rule
  (5609 unmarked, 5610 ista) and for a trait bound (`DataKind<"simple">` is refused,
  `DataKind<"live">` is met).
- **B141:** a meet holds its sides. `valueKindsOf(Session & T)` is live, and `heldType` finds a
  side (the implementer's `meet-guarantees.test.ts`).
- **Shuffled-order test:** present (`value-walk.test.ts`). It covers sendability, kinds,
  disposability, Encodable and Decodable.
- **Difference decoder logic:** once violation 2's crash is bypassed in a probe, it gives `0` →
  `$.code: expected Int - 0, found 0`, `5` → `{"code":5}`, and `"x"` → the left side's error.

## Violations

**1. §9.2 (this phase's sentence, "So is a field a struct constraint names (`S["k"]`), of the
kinds its entry allows") with §9.1 ("a value holding kinded data at any depth is of its kind"):
an entry whose struct holds live data gives a simple field.** `boundKindsOf` reads only a
`DataKind` or `Sendable` bound off the entry. So `k is struct { j is DataKind<"live"> }` and
`k is struct { j: Socket }` make `s.k` simple, for the data rule and for trait bounds alike, while
`s.k.j` is live. Unmarked generic code then holds a live value and passes it where only simple
data may go.

- repro:
  ```sh
  printf '%s\n' 'extern live struct Socket' 'struct Inner { j: Socket }' 'struct Outer { k: Inner }' \
    'fn needsSimple<T is DataKind<"simple">>(t: T) -> Int: 1' \
    'fn f<S is struct { k is struct { j is DataKind<"live"> } }>(s: S) -> Int:' \
    '  const held = s.k' '  needsSimple(held)' \
    'live fn main(o: Outer) -> Int: f(o)' 'fn direct(i: Inner) -> Int: 0' > nested.ista
  ista check nested.ista
  ```
- observed: one error, 5609 on `direct` (`Inner` is live). `f`, which is unmarked, holds `s.k`,
  an `Inner` once instantiated, and gives it to `needsSimple`, with no error.
- expected: `S["k"]` is live: 5609 at `const held = s.k`, and `needsSimple(held)` refused (5101).
- test: `src/compiler/checker/rules/kinds/struct-constraint-kinds.test.ts`, which holds the data
  rule and a `DataKind` bound to one answer per entry. Two rows fail:
  `struct { j is DataKind<"live"> }` and `struct { j: Socket }`.

**2. phases.md §5, "A difference's decoder checks membership: … the codec code lowering
synthesizes for it": lowering crashes on that code.** `Decoder.#difference` calls
`_notAmong<T>` with `T` the unstripped difference. The shared instance's stencil then lays it out
(`Stencils.shared` → `TypeTable.representationOf`), which throws "A difference type can't reach
lowering." Every program with a difference-typed field that is read from JSON crashes. No source
can write one before 3b, so the test gives `S.code` the type `Int - 0` through the checker.

- repro: `npx vitest run src/compiler/lowering/synthesized/boundary/difference-codec.test.ts`
- observed: all three cases throw `Unreachable: A difference type can't reach lowering.`, raised
  from the `_notAmong` instance with `typeArguments: ['Int - 0']`.
- expected: `{"code":5}` reads and writes back as `{"code":5}`, `{"code":0}` gives
  `$.code: expected Int - 0, found 0`, and `{"code":"x"}` gives `$.code: expected an integer,
  found a string`. A probe that strips the `_notAmong` instance's argument gets exactly these.

**3. plan.md criterion 5, "One walker remains in the checker": `rules/lifetimes/type-reach.ts`
`innerOf` is a second walk over what values hold.** It takes a worklist of handles, each one's
held parts (`partsOf(heldView)`) and their top handles, with its own cycle guard (`seen` by type
key). That makes it a transitive walk beside `ValueWalk`, not a fold over it. No verdict is
wrong because of it. It is the criterion's letter. Either fold it, for example as a fold whose
`enters` takes handles with an inner/top split, or have the tech-lead exempt it as the
Definition's `reachesDisposable` is.

## Ambiguities

1. **Encodability is not a fold over the walker.** Proposal 21 note 7, design 4.6 and phases.md §5
   list encodability among "the folds over it". The implementation decides a derived codec's
   parts inside the conformance search (`partMeets`, coinductive on the search's goals). That
   fits §8.4: a part crosses through its own codec, a witness that a structural walk can't see.
   It answers once per root goal and holds B133. The design text or the code should change; the
   tech-lead decides which.
2. **What an entry with no `DataKind` gives `S["k"]`.** §9.2 says an associated type's bounds hold
   `DataKind<"simple">` where none is written, which the conformance check enforces. For a struct
   constraint's entry, "So is a field … of the kinds its entry allows" doesn't say whether that
   default applies. Today neither side enforces it.
   An unmarked `fn show<S is struct { k is Tag }>(s: S) -> Int` whose body holds
   `const x = s.k`, with `trait Tag {}` and `struct X { k: Socket }`, called as `show(x)` from
   live code, is accepted: unmarked code holds a live `Socket`. `S is struct { k is struct }` does the same through a struct holding one.
   Either the default applies, so `X` fails the constraint as `Box` fails `HasData`, or such an
   entry is "live or simple", so the body is refused. The spec should say which.

## E2E tests added

- `src/compiler/checker/rules/kinds/struct-constraint-kinds.test.ts`: B134 across entries. For
  each entry `k` may have, the data rule and a `DataKind<"simple">` bound give the same kind for
  `s.k`, and the kind the entry allows (violation 1).
- `src/compiler/lowering/synthesized/boundary/difference-codec.test.ts`: a difference field read
  from and written to JSON, run end to end. The value is kept, refused when its right side holds
  it, and refused by its left side's codec (violation 2). Once 3b writes `code: Int - 0`, replace
  its `withDifferenceField` with the written field.
- `test/corpus/boundary/invalid-codec-cycles.ista`: B133 as a corpus program. `A`/`B` are asked in
  both orders, after a silent probe and in both directions, and `C`/`D` form a cycle that crosses.
  The corpus check holds its six diagnostics exactly. The order sweep (`order.sweep.ts`) asks its
  modules after random lookups and bodies in random orders, so it catches any order dependence.

Filed: B143, duplicate 5609 per function (§9.1). It predates this phase.

## Uncovered

- **Differences and meets through source:** neither can be written before 3b, so no program
  reaches a difference's codec, a meet's kind or a meet's must-use. They are covered only by unit
  tests over `meetOf`/`differenceOf` and by the checker-patching test above.
- **`sameNormalForm` callers onto `equivalent`:** the ones left in `sendability.ts`,
  `value-kinds.ts`, `json-forms.ts` and `program-sendability.ts` compare marks, sendability
  levels, literal bases or cache cutoffs. For these, equivalence and normal form agree on every
  input I could build, so no verdict differs to show.
- **Editor against CLI order:** this was not run through the language server. The order sweep
  covers module and question order inside one checker.

## Round 2 (5ce297cc..ef2ad389)

```
VERDICT: fail
```

| Round 1 | Status |
| --- | --- |
| Violation 1, `S["k"]` under a struct entry holding live data | **Fixed.** `nested.ista` now gives 5609 at `const held = s.k` and 5101 at `needsSimple(held)`. A new edge case is left: violation 4. |
| Violation 2, the difference decoder crashing lowering | **Fixed.** `difference-codec.test.ts` passes: `5` round-trips, `0` and `"x"` are refused. |
| Violation 3, `innerOf` as a second walk | **Fixed.** Handle reach is now a fold over `ValueWalk` (`through`), and no other walk over what a value holds is left in the checker. It is slower, though: see the regression below. |
| Ambiguity 1, encodability not a fold | Open. The reviewer tracks the same point (phase-5-review.md, "Docs: encodability"). |
| Ambiguity 2, an entry with no `DataKind` | Open. The spec sentence is unchanged, and `trait Tag {}` with `S is struct { k is Tag }` still lets unmarked code hold a live `Socket`. |

B133 holds on this head as in round 1: the CLI in both orders, after the probe, and the
mutually recursive pair at run time.

### Violations

**4. §8.4 (`DataKind<K>` is "met by a type whose kind is among `K`'s marks"), with B134's "one
kind for one type": an entry that allows live *or* simple data meets `DataKind<"live">` when it is
written as a nested struct constraint.** `constrainedKindsOf` keeps only the kinds above
`"simple"`, so for an entry it can't say "live or simple" apart from "live". As a direct bound,
`k is DataKind<"live" | "simple">`, `s.k` is refused for `DataKind<"live">`. But
`k is struct { j is DataKind<"live" | "simple"> }` gives `s.k` a value whose `j` may be simple, and
`k is struct { [_] is DataKind<"live"> }` is met by a struct with no field beyond those it names.
Both meet `DataKind<"live">`. The data rule agrees across all three (5609 unmarked), so no
unmarked code holds live data. This is about the trait bound only.

- repro:
  ```sh
  printf '%s\n' 'fn needsLive<T is DataKind<"live">>(t: T) -> Int: 1' \
    'live fn a<S is struct { k is DataKind<"live" | "simple"> }>(s: S) -> Int: needsLive(s.k)' \
    'live fn b<S is struct { k is struct { j is DataKind<"live" | "simple"> } }>(s: S) -> Int: needsLive(s.k)' \
    'live fn c<S is struct { k is struct { [_] is DataKind<"live"> } }>(s: S) -> Int: needsLive(s.k)' > either.ista
  ista check either.ista
  ```
- observed: one error, 5101 on `a`. `b` and `c` are accepted.
- expected: 5101 on all three, since each `S["k"]` is live or simple.
- test: `struct-constraint-kinds.test.ts` now asks `DataKind<"live">` too, and lists the two entries
  as live or simple. Those two rows fail on `meetsLive`.

### Regression (no spec clause; for the tech-lead)

**Handle reach became more exponential when `innerOf` was folded.** `innerOf` walked each handle's
cells once per question, with a `seen` set. The fold walks them once per path, since `TypeCycle`
guards only the path. With `shared struct H0 { a: H1, b: H1 }` … `H20 { x: Int }`,
`live fn dispose(self: H0): ()` and `live fn use(h: H0, k: H0) -> Int:` holding `const p = (h, k)`:

| Depth | Base 20657f23 | This head |
| --- | --- | --- |
| 14 | 2.4 s | 2.5 s |
| 18 | 4.6 s | 6.8 s |
| 20 | 6.1 s | 16.7 s |

Without `use`'s body, depth 20 takes 3.5 s on the base and 4.9 s here, so `use` costs 2.6 s on the
base against 11.8 s here. Checking was already exponential in a value's sharing before this
phase (B144, filed: 22 levels of plain structs take 20 s on the base and 15 s here, 75 s once
`Encodable` is asked). The change is that the lifetime rule's reach now pays it too.

### Tests changed

- `src/compiler/checker/rules/kinds/struct-constraint-kinds.test.ts`: each entry now has a kind
  (live, live or simple, simple), checked against the data rule, `DataKind<"simple">` and
  `DataKind<"live">`. Two new rows (violation 4).

Filed: B144.

Full suite on this head: only those two rows fail.

## Round 3 (5ce297cc..81bc7adc)

```
VERDICT: fail
```

This round was examined on a clean build of `81bc7adc`, in a worktree of its own. While I was
working, uncommitted edits to `type-reach.ts`, `data-kind.ts` and `struct-constraint-kinds.test.ts`
appeared in the phase worktree. They address both violations below and pass their tests there, but
they aren't part of this range.

| Round 2 | Status |
| --- | --- |
| Violation 4, a live-or-simple entry meeting `DataKind<"live">` | **Fixed.** `either.ista` now refuses all three. |
| Regression, handle reach walking every path | **Fixed for time.** The walk keeps each part's answer once it rests on nothing on the path (lowlink). Depth 20 now takes 1.5 s, against 16.7 s in round 2 and 6.1 s on the base. 40 levels of plain structs take 1 s, against 75 s on the base for 22 levels with `Encodable`. B144's case is resolved: it was dropped from the tracker, and the reach's remaining size problem is violation 6. |
| Ambiguities 1 and 2 | Open, as in round 2. |

B133, B134's row, B141, the difference codec and the one-walker criterion all hold on this head.
Data kinds on a 30-level shared DAG with a live leaf give exactly one 5609, in 0.45 s.

### Violations

**5. §9.1 ("a value holding kinded data at any depth is of its kind") with §8.4: a struct entry
naming a live field beside a simple one makes `S["k"]` live or simple.** `marksMeeting` merges
every named field's marks, `"simple"` among them, so `struct { j: Socket, n: Int }` lets a value be
simple. But every value meeting that entry holds a live `j`, so it is live, as a concrete
`struct { j: Socket, n: Int }` is.

- repro:
  ```sh
  printf '%s\n' 'extern live struct Socket' 'fn needsLive<T is DataKind<"live">>(t: T) -> Int: 1' \
    'live fn a<S is struct { k is struct { j: Socket, n: Int } }>(s: S) -> Int: needsLive(s.k)' > mixed.ista
  ista check mixed.ista
  ```
- observed: `5101: S["k"] doesn't satisfy DataKind: it needs a kind among "live", not "live" | "simple"`.
- expected: no error.
- test: the `struct { j: Socket, n: Int }` row the uncommitted edit adds to
  `struct-constraint-kinds.test.ts`.

**6. A crash: the lifetime rule's handle reach doubles its answer at every level of sharing, and
overflows an array.** The walk now visits each part once, but `join` concatenates its parts' handle
lists (`bothHeld`). So a handle's answer lists every path's handles, and holding a value of
`shared struct H0 { a: H1, b: H1 }` … `H26 { x: Int }` throws. The base also crashes at depth 26,
in `value-kinds`' walk, which this phase fixed. The crash itself predates this phase. Its
remaining cause, though, is in code this phase rewrote.

- repro (depth 26):
  ```sh
  python3 -c "n=26; print('\n'.join([f'shared struct H{i} {{ a: H{i+1}, b: H{i+1} }}' for i in range(n)] + [f'shared struct H{n} {{ x: Int }}', 'live fn dispose(self: H0): ()', 'live fn hold(h: H0, k: H0) -> Int:', '  const both = (h, k)', '  0']))" > r26.ista
  ista check r26.ista; echo $?
  ```
- observed: `RangeError: Invalid array length` at `type-reach.js` `bothHeld`, and exit 1.
- expected: no diagnostics, and exit 0.
- test: `src/compiler/checker/types/properties/shared-parts.test.ts`, "reaches each handle through
  its cells once, for the lifetime rule". It fails on `81bc7adc` and passes with the uncommitted
  `type-reach.ts`.

### Tests added

- `src/compiler/checker/types/properties/shared-parts.test.ts`: a value sharing its parts on 30
  levels, each property answered once per part. It is finite, sendable, a codec both ways and
  simple; it is live with a live leaf (one 5609); and it is held by the lifetime rule without
  overflowing (violation 6). A walk per path, or an answer listing every path, times out or
  throws there.

## Round 4 (5ce297cc..c5aa5d2f)

```
VERDICT: pass
```

Round 3's suite was stopped once round 4 superseded it; round 4 ran on a clean build of this head.

| Round 3 | Status |
| --- | --- |
| Violation 5, a live field beside a simple one leaving `S["k"]` live or simple | **Fixed.** `mixed.ista` now meets `DataKind<"live">` and still refuses unmarked code (5609). The test row `struct { j: Socket, n: Int }` passes. |
| Violation 6, the handle reach overflowing on shared handles | **Fixed.** The reach keeps handle sets, so depth 26, 30 and 40 check in about 1.2 s with no diagnostics. `shared-parts.test.ts` passes. |
| Ambiguities 1 and 2 | Still open, for the tech-lead. Ambiguity 1: design 4.6 and phases §5 call encodability a fold. Ambiguity 2: an entry with no `DataKind` is read as simple, and nothing enforces that where a struct meets it, so `tag.ista` is still accepted. Neither is a violation of criterion 5. |

Criterion 5 holds on this head:
- B133: the CLI in both orders, after the silent probe, and the mutually recursive pair at run time.
- B134: every entry shape in `struct-constraint-kinds.test.ts`.
- B141.
- The shuffled-order test.
- One walker.
- The difference codec, run end to end.

Full suite (`npm run test:full`): 18424 passed, 3 expected failures, 374 skipped, 0 failed.

## Follow-up (dab5e47e..bcf25b3e): an entry writing no `DataKind` is simple

```
VERDICT: pass
```

Lozo's decision closes ambiguity 2. An entry writing no `DataKind` is `DataKind<"simple">`, as an
associated type's bounds are, and §9.2 now says so.

- **Callers are refused.** `struct X { k: Socket }` given to `S is struct { k is Tag }` gives 5134:
  "Field 'k: Socket' doesn't meet DataKind, so X doesn't meet
  struct { k is Tag & DataKind<"simple"> }". So the message names the bound to widen. `[_] is Tag`
  does the same. `tag.ista` is refused now.
- **Writing the bound widens it.** `DataKind<"live"> & Tag` accepts the `Socket` and refuses
  unmarked code holding `s.k` (5609). An `Int` field still meets `Tag`.
- **Implication follows.** `T is struct { k is Tag }` meets `S is struct { k is Tag }`, and
  `T is struct { k is DataKind<"live"> & Tag }` doesn't (5134).
- **Nested entries need the bound too.** The bound now applies to the entry, so
  `k is struct { j is DataKind<"live"> }` becomes simple, and so live data never meets it: `Outer`
  holding `Inner { j: Socket }` is refused with 5134. The test rows now write
  `DataKind<"live"> & struct { … }`. Nothing reports such an entry where it is written. The spec
  asks for no report, so this is only a note.
- **Full suite:** 18428 passed and 1 failed: `cut-names.test.ts`, whose seed 1687527061 sampled the cut
  `Int.` in a tuple type. That is B137, open and predating proposal 21, and unrelated to this commit.

Filed: **B145**, which predates this phase and has the same shape for associated types. The
`DataKind<"simple">` default is met by a type parameter, which passes through. So generic code
passing its own parameter (`h<U is Tag>(w: W<U>)` calling `f(w)`) lets a live caller instantiate
`U` with `Socket`, and unmarked `f` holds it unjudged. `use<B<U>>(d)` is accepted the same way for
`type Data is Tag`. This needs a spec decision: either a type parameter meets `DataKind<"simple">`
only when its bounds say so, or the instantiation is judged.

## Second follow-up (5430760b..7a37baab): a kind implied by a bound counts as written

```
VERDICT: fail
```

Lozo's rule is that the default `DataKind<"simple">` applies only where nothing written implies a
kind, and that a `DataKind`, Sendable or *any* struct constraint counts as written. The formerly
never-met rows now hold: `struct { j is DataKind<"live"> }`, `struct { j: Socket }` and
`struct { j: Socket, n: Int }` are live, and the two live-or-simple rows are live or simple.
`struct { j is Tag }` is simple and refuses an `Inner`, and the associated-type row
`type Data is struct { j: Socket }` takes `Inner`.

### Violation

**7. §9.1 (the data rule; "a value holding kinded data at any depth is of its kind") against the
new §9.2 sentence ("a struct constraint among such bounds allows the kinds its fields' entries
do"), with §8.1 ("a struct may have fields the constraint doesn't name"): a struct constraint now
drops the default, yet it says nothing of the fields it leaves unnamed.** `withKindBound` skips
the default whenever `structs.length > 0`. `marksMeeting` then reads only the named entries, and
`[_]` where it is written. So a struct with a live field that the constraint doesn't name meets
it, and unmarked generic code holds that struct as simple. This is a regression: the first
follow-up refused all three cases below, adding the default to every entry and every associated type.

- repro:
  ```sh
  printf '%s\n' 'extern live struct Socket' 'struct Y { n: Int, sock: Socket }' 'struct X { k: Y }' \
    'fn f<S is struct { k is struct { n: Int } }>(s: S) -> Int:' '  const x = s.k' '  0' \
    'live fn main(x: X) -> Int: f(x)' 'fn g(y: Y) -> Int: 0' > unnamed.ista
  ista check unnamed.ista
  ```
- observed: one error, 5609 on `g` (`Y` is live). `f` is unmarked and holds `s.k`, a `Y`, with
  no error.
- expected: `Y` is refused where `X` meets the constraint (5134), or `s.k` is live and `f` is
  refused (5609).
- The same holds for a bare `k is struct` given an `Inner`. It holds for an associated type
  `type Data is struct { n: Int }` given `Y`, where unmarked `use<T is HasY>(d: T.Data)` holds
  `d`.
- Only a written `[_]` entry is sound today. `struct { n: Int, [_] is Tag }` gets `[_]`'s default
  and refuses `Y` (5134).
- The spec sentence needs the unnamed fields. Either a struct constraint implies a kind only for
  fields it covers, with `[_]` written, and the default still bounds the rest, or a struct
  constraint without `[_]` is "of any kind". The tech-lead decides which.
- tests:
  - `struct-constraint-kinds.test.ts`, "a struct constraint leaving fields unnamed", with
    `struct { n: Int }` and `struct`;
  - `data-kind-bounds.test.ts`, "takes no kind for the fields a struct constraint bounding it
    leaves unnamed".

  Each accepts either refusal (5134/5101 or 5609), since the spec decides which.

### Round 2 (5430760b..737a9fcd, amended)

```
VERDICT: fail
```

Violation 7 is **fixed**. Where no trait says the kind, an entry or an associated type's bounds now
hold a `DataKind` of the kinds their struct constraints imply, else `"simple"`. So the unnamed
fields of an open constraint are held to those kinds. `unnamed.ista` now refuses `Y` with 5134,
naming `DataKind<"simple"> & struct { n: Int }`. A bare `k is struct` refuses `Inner`, and
`type Data is struct { n: Int }` refuses `H` with 5101. The tightened rows pass.

**8. B134's "one kind for one type", with §9.1's data rule: a written `DataKind` beside an open
struct constraint is narrowed by the fields the constraint names.** `marksMeeting` intersects the
traits' marks with the struct constraint's, and the struct constraint's come from its named
entries alone. For `k is DataKind<"live"> & struct { n: Int }`, that is `["live"] ∩ ["simple"]`,
which is empty. So `boundKindsOf` gives no kind, and the data rule reads `S["k"]` as simple. And
`lackedKind` finds every mark of none allowed, so `S["k"]` meets `DataKind<"simple">` and
`DataKind<"live">` alike. Yet the entry is met by `struct Y { n: Int, sock: Socket }`, a live
value, which unmarked code then holds. The same holds for an associated type
`type Data is DataKind<"live"> & struct { n: Int }`, and for `DataKind<"live" | "simple">` beside
it, which comes out simple. This has been there since round 3 brought in `marksMeeting`: my
round-4 pass missed it.

- repro:
  ```sh
  printf '%s\n' 'extern live struct Socket' 'fn needsSimple<T is DataKind<"simple">>(t: T) -> Int: 1' \
    'fn f<S is struct { k is DataKind<"live"> & struct { n: Int } }>(s: S) -> Int:' '  const x = s.k' '  0' \
    'live fn b<S is struct { k is DataKind<"live"> & struct { n: Int } }>(s: S) -> Int: needsSimple(s.k)' > open.ista
  ista check open.ista
  ```
- observed: no diagnostics.
- expected: 5609 at `const x = s.k`, and 5101 at `needsSimple(s.k)`. The written
  `DataKind<"live">` says the kind, and an open constraint can't narrow it, since its unnamed
  fields may hold any kind.
- tests:
  - `struct-constraint-kinds.test.ts`, rows `DataKind<"live"> & struct { n: Int }` (live) and
    `DataKind<"live" | "simple"> & struct { n: Int }` (live or simple);
  - `data-kind-bounds.test.ts`, "keeps the kind its written DataKind says beside an open struct
    constraint".

### Round 3 (5430760b..6ab9683c, amended)

```
VERDICT: pass
```

Violation 8 is **fixed**. An open struct constraint no longer narrows what a written `DataKind`
allows. It only takes `simple` away where a field it names can't be simple, and several struct
constraints unite their fields' kinds.

- `open.ista` now gives 5609 at `const x = s.k`, and 5101 at `needsSimple(s.k)`.
- `DataKind<"live"> & struct { n: Int }` is met by the live `Y` and refuses the simple `Z` (5134).
- `struct { j: Socket } & struct { n: Int }` is live, so unmarked code holding it gets 5609.
- `Tag & struct { n: Int }` still gets the `DataKind<"simple">` default and refuses `Y`.
- Violation 7's cases still refuse: `unnamed.ista` gives 5134.
- All 84 tests in `rules/kinds/` pass, including the new rows.

The associated-type row now checks only the trait's own refusal (5101). Zufo dropped the body hold
because B143's duplicate 5609 doubled the code; the body hold is still covered by the struct-entry
rows.

Full suite: 18440 passed and 2 failed. Both failures are seeded samples of pre-existing, tracked
issues, and neither touches data kinds:
- `cut-names.test.ts`: B137.
- the completion sweep "at the declared values of the corpus": Q89, `for` not offered before
  `computed/recursive-match.ista`'s indented value. The corpus file and the completion code both
  predate phase 5.
