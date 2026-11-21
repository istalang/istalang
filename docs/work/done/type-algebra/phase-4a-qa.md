---
description: QA of proposal 21 phase 4a (relations) against the proposal, plan and phases.md — verdict, violations with reproductions, the tests added, what stays unverified
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-4a]
---

# Phase 4a (relations) — QA

Branch `worktree-ta-p4a`, diff `5ce297cc..HEAD` (HEAD `5118c5ac`). Checked against
`docs/proposals/done/21-type-algebra.md` (Rules 1, 4, 5, 11, 14.1, 14.6, 14.7), `plan.md` criterion 4
and `phases.md` §4a. Programs were run with `ista run` on HEAD's `dist`, beside `5ce297cc` (the
phase's base) and `main` (`72851af7`).

## Verdict: fail

## Violations

### 1. The equivalent-tuples row doesn't hold (criterion 4; Rule 4, note 3)

`(Int, String | Bool)` where `(Int, String) | (Int, Bool)` is expected must be accepted (the
behaviour table: "accepted: two forms of one set, equivalent"). It is still refused, as before.

```sh
printf 'fn give(t: (Int, String | Bool)) -> (Int, String) | (Int, Bool): t\n' > /tmp/eq.ista
node dist/cli/main.js check /tmp/eq.ista
```

- observed: `error 5001: Expected (Int, String) | (Int, Bool), found (Int, String | Bool).` A call
  `take(t)` with `fn take(t: (Int, String) | (Int, Bool))` reports 5002.
- expected: no error, and the value runs as the matching member.

The other direction is accepted. A consequence on §6.3: `fn f(t: (Int, String) | (Int, Bool))` and
`fn f(t: (Int, String | Bool))` should clash (each holds the other, neither more specific); they
coexist and `f((1, "a"))` silently picks the first.

### 2. A generic union that merges once instantiated crashes at run time (Rule 4, §4.2 Collapse)

Rule 4: "members holding a type not known yet merge once it is known, as substitution already merges
them again". Since this phase merges instances by variance, `Box<T> | Box<Int?>` at `T = Int` is
`Box<Int?>`. The checker accepts reading it so, but the body's `Box<T>` reaches the caller as the
`Box<Int>` it was, its `v` not laid out as an optional, and the run throws.

```sh
cat > /tmp/collapse.ista <<'EOF'
struct Box<T> { v: T }

fn wrap<T>(x: Box<T>) -> Box<T> | Box<Int?>: x

live async fn main() -> Int:
    wrap<Int>(Box{v: 4}).v ?? -1
EOF
node dist/cli/main.js run /tmp/collapse.ista
```

- observed: `TypeError: Cannot read properties of undefined (reading '0')` (`r3.fields[0]` on the
  unconverted `4n`).
- expected: `4`.
- Same with `fn each<T>(xs: Array<T>) -> Array<T> | Array<Int?>` at `T = Int`, and
  `fn wrap<T>(x: T) -> T | Box<Int?>` at `T = Box<Int>`. On the base each was refused at compile time
  (5013 / 5016: the union didn't merge), so this is new. Where the merged member keeps its layout
  (`Box<T> | Box<String>` at `T = "s"`, function types, `any` members) the programs run.

### 3. Widening by variance stops at the whole type for literal types (Rule 11, Rule 5)

Rule 11: widening makes a literal type its base and a sendable function type the plain one "in each
part as the part's variance allows: a covariant part widens (items, fields, results)", and Rule 5
joins "after widening (Rule 11)". Sendable function types widen so (B128 holds); literal types widen
only as the whole type.

```sh
cat > /tmp/widen.ista <<'EOF'
struct Box<T> { v: T }
fn f(c: Bool, xs0: Array<"a">, ys0: Array<"b">, b0: Box<"a">, t0: ("a", Int)):
    let xs = xs0
    let b = b0
    let t = t0
    xs = ["b"]
    b = Box{v: "z"}
    t = ("q", 1)
    const j = if c: xs0 else: ys0
EOF
node dist/cli/main.js check /tmp/widen.ista
```

- observed: `xs` stays `Array<"a">`, `b` `Box<"a">`, `t` `("a", Int)` (5001 on each reassignment),
  and the `if` reports 5005 (`Array<"b">` against `Array<"a">`).
- expected: `Array<String>`, `Box<String>`, `(String, Int)`, and the `if` joins to `Array<String>`.
- Note: §7.1 as this phase rewrote it says a `let` widens "a literal type to its base … and a
  sendable function type to the plain one … at the positions variance passes on", which reads as
  limiting the variance walk to function types. Either the code and §7.1 follow Rule 11, or the
  proposal's Rule 11 is narrowed; the tech-lead decides which.

### 4. Units the design replaces in this phase remain (criterion 4; phases.md §4a; design 4.1–4.4)

Strictly "marked delete": `VariableBinding.join` (design 4.3: "delete `VariableBinding.join`")
remains (`types/inference/binding.ts:107`). The other units design 4.1–4.4 turn into a named
replacement, which phases.md §4a puts in this phase, also remain:

- **no `joinOf`** (design 4.3, phases.md "`joinOf(types, fitting)` in `fitting/join.ts` …
  replacing the moved bodies"): `commonType`, `presentJoin`, `firstHolder`, `optionalJoin`,
  `orWidened`, `joinWidened`, `withinOptional`, `optionalOver` (`fitting/join.ts`);
  `rebuiltAgreement`, `wholeWidened`, `insideWidened`, `deeplyWidened` (`rules/agreement.ts`);
  `joinedLower` (`inference/fillings.ts`).
- **no `widened(type, origin, rules)`**: `parts/widening.ts` keeps `widened(type, rules)` and the
  exported `plainFunctionsWidened`; with `joinWidened` and agreement's three, Rule 11's "it is the
  one widening" has five homes. Violation 3 is where they show.
- **`mayHold`** stays beside `TypeRules.meets` (phases.md: "`meets` as membership replaces `absorbs`
  and `mayHold`"): `TraitObjects.mayHold` (`check.ts:321`), read by
  `lowering/values/members/holdings.ts:55` and `types/written/pattern-types.ts:97`; `meets` wraps it.
- **`join.ts`' `presentPart`** stays beside the algebra's (`fitting/join.ts:59`), though the plan
  bounds that interim "from phase 2 to 4a". `signature-help.ts` calls a third, `fitting/unwrapped.ts`,
  where phases.md says `presentPart`.
- **`isOneMember`, `standsForMember`, `isKeyWithin`** are not on `isBelow` (design 4.1). Ambiguity
  to settle: a member parameter takes exactly one member (§8.1), which `isBelow` against the member
  union alone doesn't say.

Whether criterion 4's "marks delete" covers the "becomes" rows is itself unclear; design 4's
preamble ("'Delete' means its callers move to the named replacement") reads as yes.

### 5. Variance is encoded outside its two tables (criterion 4; Rule 11; design 4.5)

Design 4.5 names `fitsByParts` among the encodings that must read the per-form table. It reads
none of it (`fitting/fit/parts.ts`): tuple items and shape fields are covariant by hand
(`sameItems(relation.fits)`, `fieldsFit`), parameters contravariant by the order of
`functionShapeFits`' arguments, and a declaration's `Variance` turns into a relation through its own
switch (`fitsAs`), which `argumentVariance` (`type/form-variance.ts`) already is. Also by hand:
`fitting/part-pairs.ts` `collectionPairs` (an `Array`'s argument 0 and a `Map`'s argument 1 as the
covariant ones), `fitting/as-is.ts` `neverFutureInto` (Rule 14.6's addition, which
`form-variance.ts` holds as `futureValue`), and `variance/usage-walk.ts` `#result` (a future's mode
invariant). No verdict was found to differ yet; the criterion is the encoding.

### 6. Spec sections phases.md gives 4a are not updated

Updated: §4.2's merge rule, §7.1, §8.1's derived variance and `Future<Never>`. Not updated:

- §4.1: a type as a set of values, three of the six conversions as inclusion (it still lists six
  conversions);
- §4.2: the join over all types at once, the least wrapped winning (`Int`, `(Int,)`, `((Int,),)` →
  `(Int,)`), `??` joining;
- §10.4 still says `a ?? b`'s `b` "may have type `T` … or `T?`", which B132's accepted
  `x ?? "b"` for `x: "a"?` now contradicts;
- §4.3: a literal's base in its identity; agreeing values widening by Rule 11;
- §6.4: `Future<Never>`; `Fn`'s `Kind` and `Send` ordered (Rule 14.1);
- §8.1: `Fn`'s entry in the variance table, what a type parameter means in its generic body;
- §8.3: `any(X) & any(Y)` normalizing after inclusion;
- §19.1: `Fn`'s variance.

### 7. Criterion 4's corpus bounds have no test

Nothing in the suite checks "no corpus program answers `budgetAnswer`" or the 10% time bound; the
untracked `test/perf-scratch.test.ts` isn't part of it. Measured here instead (below).

## Measured

The machine ran at a load of 40–75 from other agents, so wall time swung 2× between rounds (main
148 s and 156 s, HEAD 134 s and 86 s); CPU time is what is compared. Each tree's `dist`, its own
`test/corpus` (358 programs), every program's own modules' diagnostics, program building excluded,
three rounds in one process, the three trees run side by side:

| Tree | CPU ms, rounds 1–3 | Warm (2–3) mean | Against main |
| --- | --- | --- | --- |
| main `72851af7` | 32,840 / 27,997 / 26,797 | 27,397 | — |
| base `5ce297cc` | 32,926 / 28,618 / 29,291 | 28,955 | +5.7% |
| HEAD `5118c5ac` | 34,180 / 28,109 / 29,272 | 28,691 | +4.7% |

Within the 10% bound, on this measure. `budgetAnswer`: a build of HEAD whose `budgetAnswer` counts
its reads checked every corpus program (the std modules once): no program read it.

## Full suite

`npm run test:full` at HEAD with the tests below: 18,395 passed, 4 failed. Three are the new tests of
violations 1–3. The fourth, `src/compiler/checker/cut-names.test.ts` ("is reported by the parser
alone"), is a sampled property whose counterexample (`Int.` cut before `Array<Int>` in a tuple type,
5020) reports the same on the base and on main: B137, already filed.

## Test changes not backed by a row

- `written/type-operators.test.ts`: `any(Sized & Shows)?` now prints `any(Shows & Sized)?`
  (`anyOf` sorts traits), and `test/computed/spelled-keys.test.ts` drops its "an any's traits in
  another order" case for the same reason. No row says an `any`'s traits print in another order
  than written; `ista fmt` still keeps the written order. Already filed as Q97.
- `test/unions/any-variance.test.ts`: `IntSource | any(Source<Int?>)` is now `any(Source<Int?>)`.
  Backed by Rule 1's `any(T)` row and Rule 4, so accepted.

## Rows that hold

Run as programs (lowering included) unless noted: `type A = Box<"s"> | Box<String>` (and
`Box<Int> | Box<Int | String>`, rebuilding the member); `(sendable fn() -> Int) | (fn() -> Int)`;
`any(A & B) | any(A)` (B135); `String | keyof(S)` (B129); the swapped `if` (B125), both orders, and
`Int`/`(Int,)`/`((Int,),)` joining to `(Int,)` in every order; `x ?? "b"` (B132); `Slot<Never>`
refused (B123, checked), and `Shared<fn() -> Never>` too; `let g = f` (B128, checked);
`take<A, B>` either way (B126); the reordered mapped types (B127); `Future<Never, "live">` fitting
`Future<Int, "live">` while `Future<Int>` doesn't fit `Future<Int?>` (checked); the ordered join
(`simple` and `ista` → `ista`, `live` and `ista` refused, checked); a recursive union merging once
closed; `IntSource | any(Source<Int?>)` run through its witness; overloads `Array<Int>` and
`Array<Int?>` still coexisting.

## E2E tests added

All in `test/unions/relations.test.ts` (vitest, `quick`):

- "the relations rows, run": the merge rows, B126, B129, B135 and a recursive merge run as
  programs; the generic collapse (violation 2, fails today).
- "the one join (Rule 5), its type": the least wrapped of three in three orders (hover-pinned and
  run); ordered positions joined by their order.
- "two forms of one set": the equivalent-tuples row both ways, and run (violation 1, fails today).
- "Future<Never> … and invariance": Rule 14.6 and B123's function-result half.
- "widening (Rule 11)": B128 now asserts the 5001 itself (it passed on any diagnostic, the
  never-reassigned warning included); literal types in covariant parts under `let` and in a join
  (violation 3, fails today).

## Uncovered

- Rule 2's order independence of merges that read a trait's variance while it is derived
  (`varianceOf` answering invariant while running, `program-type-rules.ts`): no program found that
  shows two orders giving two normal forms; a shuffled-order test would need checker internals.
- Proposal 6's number literals in the join (Rule 5): proposal 6 isn't implemented.
- The error type's meanings 9 and 11 (phases.md): not observable from programs.

## Filed

- B146: error 5418's advice on a union of tuple types can't be followed (same on main; phase 6).

## Round 2

Branch `worktree-ta-p4a2`, diff `48bc03d4..a2d33f34` (history rewritten), against criterion 4 as it
now reads: the equivalent-tuples row moved to phase 6 (plan criterion 6, phases.md §6), so round 1's
violation 1 is a deferral and its test went with it. Probes from round 1 rerun on HEAD's `dist`,
beside `48bc03d4` and `main` (`72851af7`).

### Verdict: fail

### Round 1, rechecked

| Round 1 | Now |
| --- | --- |
| 1. equivalent tuples | deferred to phase 6 by the plan |
| 2. generic collapse crash | fixed: `Box<T> \| Box<Int?>`, `Array<T> \| Array<Int?>`, `T \| Box<Int?>` run, and so do the same merges reached through an array, a tuple, a closure's result, a struct field, an enum payload, a reassigned local, a generic caller, inferred type arguments, a parameter, a union-typed field (`Box<T> \| Box<Int \| String>`), a function type's result and an `any` member |
| 3. widening by variance | fixed for covariant parts, under `let` and in joins, and run (`Array<"a">` → `Array<String>`, `Box<"a">` → `Box<String>`, `("a", Int)` → `(String, Int)`, `fn() -> "a"` → `fn() -> String`); parameters keep theirs |
| 4. units left | `joinOf` and `widened(type, origin, rules)` replace the eight join helpers, agreement's four, `joinedLower` and `plainFunctionsWidened`; `join.ts`' `presentPart` is gone; `TraitObjects.mayHold` now reads `TypeRules.meets`. Left: below |
| 5. variance outside its tables | narrowed: nominal arguments, `collectionPairs`, `neverFutureInto` and function pairs read the tables. Left: below |
| 6. spec sections | done: §4.1, §4.2, §4.3, §6.4, §8.1, §8.3, §10.4, §19.1 |
| 7. corpus bounds untested | still no test; measured below |

### Violations

**1. B126 still pairs by position where one given member could equal two declared ones.** The row's
shape (`Box<A> | Array<B>`, members of two heads) and the new tuple test (`(Bool, Int) |
(String, Float)`, each member equal to one declared member only) hold. A given member that could
equal either declared member still pairs by written order, so one type is accepted written one
way and refused the other, B126's own symptom:

```sh
cat > /tmp/b126.ista <<'EOF2'
fn pair<A, B>(s: Shared<(A, Int) | (String, B)>) -> Int: 0
fn f(w: Shared<(String, Int) | (Bool, Int)>) -> Int: pair(w)
fn g(w: Shared<(Bool, Int) | (String, Int)>) -> Int: pair(w)
EOF2
node dist/cli/main.js check /tmp/b126.ista
```

- observed: `f` reports `error 5001: Expected Shared<(String, Int)>, found Shared<(String, Int) |
  (Bool, Int)>` (it bound `A = String`, `B = Int`); `g`, the same type, checks.
- expected: both check: `(Bool, Int)` can only be `(A, Int)`, so `A = Bool` and `B = Int` whatever
  the order.

And where both pairings fit, the inferred type follows the written order (Rule 4: "unions with the
same members are one type whatever their order"): for
`fn first<A, B>(s: Shared<Box<A> | Box<B>>) -> Array<A>`, `first(s)` is an `Array<Int>` for
`s: Shared<Box<Int> | Box<String>>` and an `Array<String>` for `Shared<Box<String> | Box<Int>>`.
Either one answer whatever the order or "write the type" (Rule 2) would conform. Both are the same
on the base and on main.

**2. Variance is still encoded outside its two tables (criterion 4, design 4.5).** The per-form table
holds a tuple's items and a shape's fields as `item: covariant`, a function's parameters and pack
as contravariant and its result as covariant. These still say so by hand:

- `fitting/fit/parts.ts` (`fitsByParts`, one of design 4.5's five): tuple items (`:54`,
  `sameItems(relation.fits)`), shape fields (`:124`), and a function's parameters (`:154`, by the
  order of `fits(taken, given)`); a pack makes every position `same` (`:149`);
- `fitting/part-pairs.ts`: tuple items (`:49`) and shape fields (`:43`) paired covariantly;
- `variance/usage-walk.ts`: tuple and shape parts walked at the outer position (`:62`), and a
  future's kind invariant by hand (`:118`).

No verdict found that differs from the table's; the criterion is where variance is encoded.

### Needing a decision, not counted

- `VariableBinding.join` remains (`inference/binding.ts:106`), now a dispatcher onto `joinOf` and
  `QualifierOrder.join`. Design 4.3 marks it "delete" on the premise "no caller", which was false
  already on main (`inference/settle.ts` calls it twice).
- `isOneMember`, `standsForMember` and `isKeyWithin` remain beside `isBelow` (design 4.1). A member
  parameter takes exactly one member (§8.1), which `isBelow` against the union doesn't say; round
  1 asked for a decision and none is recorded.
- Rule 11's "an invariant part widens only where the value was just built from literals" against
  the new §4.3 ("an invariant part … widens in no join: `if c: [k1: 1] else: [k2: 2]` is an
  error"), and `let m = [k1: 1]` staying `Map<"a", Int>`: the code and §4.3 read a map literal
  holding a variable of a literal type as not built from literals. Same as main.
- An `any`'s traits printed sorted (`type-operators.test.ts`, `spelled-keys.test.ts`), with no row
  saying so: Q97, unchanged.

### Measured

Load 6–9 this time. CPU time as in round 1 (each tree's own corpus, its programs' own modules,
three rounds, the trees side by side):

| Tree | Programs | CPU ms, rounds 1–3 | Warm (2–3) mean | Against main |
| --- | --- | --- | --- | --- |
| main `72851af7` | 358 | 24,581 / 21,629 / 20,532 | 21,081 | — |
| base `48bc03d4` | 359 | 24,742 / 21,676 / 20,434 | 21,055 | −0.1% |
| HEAD `a2d33f34` | 359 | 24,294 / 21,100 / 19,767 | 20,434 | −3.1% |

`budgetAnswer`, counted in a build of HEAD: no corpus program reads it (359, the std modules once).

`npm run test:full` at HEAD with the two tests below: 18,469 passed, 2 failed, both new (violation 1).
B137's sampled property passed this run.

### Rows that hold

B123, B125, B127, B128, B129, B132 and B135, and B126 in the row's shape: the round-1 tests pass, and
every round-1 probe program gives the same output as before (the collapse cases now their right
one).

### Tests added (`test/unions/relations.test.ts`, "an invariant position")

- "pairs members one of which could equal either declared member, in any order (B126)": fails
  today.
- "infers one result for one union type, whatever order its members are written in (Rule 4)":
  fails today.

## Round 3

Diff `a2d33f34..7bbe9308` (whole phase `48bc03d4..7bbe9308`). Every earlier probe program rerun on
HEAD's `dist`, beside `48bc03d4` and `main` (`72851af7`).

### Verdict: fail

### Round 2, rechecked

| Round 2 | Now |
| --- | --- |
| 1. B126 by written order | fixed: `(A, Int) \| (String, B)` given `(String, Int) \| (Bool, Int)` in either order, the review's `A \| Box<B>` and `Box<A> \| Box<Array<B>>` in either order, all check; `Box<A> \| Box<B>` given `Box<Int> \| Box<String>` now refuses in both orders, so the inferred type no longer follows the order |
| 2. variance by hand | unchanged: below |

Every other probe gives round 2's output. The join over a long literal is linear again: 2,000
`Int`s, 1,000 strings and 1,000 mixed `Int`/`(Int,)` items check in 2.0 s on HEAD against 2.5 s on
main.

### Violations

**1. A generic union member entered by a conversion, merged once instantiated, crashes at run time
(Rule 4, §4.2 Collapse).** The review's open question ("a member that went in by another conversion
and then merges into a wider holder keeps its old target") happens. `substitutedFit`
(`wiring/body/facts/instantiated-fits.ts`) moves only a member fitted as it is (`widerHolder`), so
round 1's fix covers `Box<T> | Box<Int?>` but not a member the body reached by tupling, as a shape,
or by parts:

```sh
cat > /tmp/collapse2.ista <<'EOF2'
struct P<T> { x: T }

fn tupled<T>(x: T) -> (T,) | (Int?,): x
fn shaped<T>(p: P<T>) -> { x: T } | { x: Int? }: p

live async fn main() -> Int:
    (tupled<Int>(1).0 ?? -1) + (shaped<Int>(P{x: 20}).x ?? -1)
EOF2
node dist/cli/main.js run /tmp/collapse2.ista
```

- observed: `TypeError: Cannot read properties of undefined (reading '0')`. Each call alone crashes the
  same way, and so does `fn boxed<T>(x: Box<T>) -> (Box<T>,) | (Box<Int?>,): x` at `T = Int`.
- expected: `21`.
- On the base each is refused at compile time (5200 "is not a tuple", 5013 "has no field"), so it
  is new with this phase's merging. Q99 (fitting the substituted types again instead of patching
  the record) would cover every conversion at once.

**2. Variance is still encoded outside its two tables (criterion 4, design 4.5)**, as round 2 found:
`fitting/fit/parts.ts` tuple items `:54`, shape fields `:124`, function parameters by argument order
`:154`, a pack making every position `same` `:149`; `fitting/part-pairs.ts` tuples `:49`, shapes
`:43`; `variance/usage-walk.ts` tuples and shapes `:62`, a future's kind `:118`. Q95 files the
function positions as debt; the criterion still names `fitsByParts`. If the tech-lead reads the
criterion as nominal arguments and function kinds only, this item closes; that reading isn't
recorded.

### Not counted

- The ambiguous pairing refuses with 5001 naming the open variables
  (`Expected Shared<Box<A> | Box<B>>, found Shared<Box<Int> | Box<String>>`), where Rule 2 asks
  for "write the type" and `generics.ts` has "Can't infer 'A' …; give the type arguments
  explicitly". Phase 7 owns how "can't decide" is reported; the call was accepted on main.
- Round 2's open decisions (`VariableBinding.join`, the member relations, Rule 11 against §4.3's
  invariant parts, Q97) are unchanged.

### Measured

Load 7–12. CPU time as before:

| Tree | Programs | CPU ms, rounds 1–3 | Warm (2–3) mean | Against main |
| --- | --- | --- | --- | --- |
| main `72851af7` | 358 | 24,129 / 21,088 / 18,774 | 19,931 | — |
| base `48bc03d4` | 359 | 22,927 / 21,310 / 19,472 | 20,391 | +2.3% |
| HEAD `7bbe9308` | 359 | 23,919 / 20,988 / 19,710 | 20,349 | +2.1% |

Within the bound; the rounds themselves vary by about 5%. `budgetAnswer`: no corpus program reads
it (359). `npm run test:full`: 18,471 passed, 1 failed, the new test below.

### Test added

`test/unions/relations.test.ts`, "the relations rows, run": "runs a generic union that merges once
instantiated, its member entered by a conversion" (tupled, shaped and by parts): fails today.

## Round 4

Diff `7bbe9308..32b93f30` (whole phase `48bc03d4..32b93f30`).

### Verdict: fail, on one item

Every behaviour checked holds; what's left is criterion 4's variance clause, the same item as rounds 2
and 3 with no decision recorded on it.

### Round 3, rechecked

| Round 3 | Now |
| --- | --- |
| 1. collapse after a conversion | fixed: `Fit.mergedInto`, converted into after the recorded conversion. Tupled, shaped and by-parts members run (`collapse2.ista` gives `21`), and so do the same merges reached through an array literal, a branch beside a `none`, an optional union (`(T,)? \| (Int?,)`) and a union with an unrelated member. Generic bodies whose value fits two members still report 5222, as before |
| 2. variance by hand | unchanged |

Every earlier probe program gives its round-3 output.

### Violation

**Variance is encoded outside its two tables (criterion 4, design 4.5).** Unchanged since round 2:
`fitting/fit/parts.ts` `:54` (tuple items), `:124` (shape fields), `:149` (a pack: every position
`same`), `:154` (parameters by argument order); `fitting/part-pairs.ts` `:43`, `:49`;
`variance/usage-walk.ts` `:62`, `:118`. No verdict differs from the table's. It closes by reading
`childVariances` there (Q95's positions helper), or by the tech-lead recording that the clause
means nominal arguments and function qualifiers only.

### Not counted

B148 (an ambiguous pairing reported as 5001) is filed. Round 2's open decisions are unchanged.

### Measured

Load 4–13. Head and main side by side, CPU time of each program's own modules:

| Run | main warm mean | HEAD warm mean | HEAD against main |
| --- | --- | --- | --- |
| 1 (3 rounds, load 13) | 19,590 | 21,975 | +12.2% |
| 2 (5 rounds, load 4–10) | 20,247 | 19,357 | −4.4% |
| 3 (5 rounds, load 5–8) | 18,764 | 19,025 | +1.4% |

Run 1 is the outlier of the three, at the highest load; the round's change (a field on `Fit`,
read in lowering) is not on the checker's hot path. Mean of the three, +3.0%; within the bound.
`budgetAnswer`: no corpus program reads it (359). `npm run test:full`: 18,472 passed, none failed.

### Test changed

`test/unions/relations.test.ts`, "runs a generic union that merges once instantiated, its member
entered by a conversion": adds a member reached as an array literal's item.

## Round 5

Diff `f940380d..2f96ade5` (the variance refactor, its docs, and the follow-up nits commit).

### Verdict: pass on what was checked; the suite, budget and timing are not finished (below)

- **Variance (the last open item):** `fitsByParts` (tuples and shapes through `childVariances`;
  parameters through `parameterVariance`; the result through `roleVariance`), `partPairs` (tuples,
  functions and shape fields through `formPositions`) and the usage walk (`formPositions`, a
  future's other arguments by `Future`'s own variance) now read the per-form table. No
  position-index arithmetic or by-hand direction is left outside `form-variance.ts`. The `switch`es
  on `FormVariance.kind` that remain read table entries. `partsOf`'s field-covariant and
  receiver-invariant inputs (`program-type-rules.ts:345`) feed the per-declaration fixpoint and are
  older than this phase (Q92). Closed.
- **No behaviour change found:** derived variance through a tuple, shape, function parameter, `&`
  and future result matches `f940380d`'s. By-parts conversions run alike: tuple, shape, function
  and an array of tuples, `"1,2,3,4,10,5,6"`. Every earlier probe program gives the same output as
  on `f940380d`.
- **Tests at `2f96ade5`:** `test/unions`, fitting, variance and `type/` give 264 passed across 21
  files.
- **Design changes recorded:** `VariableBinding.join` now stays (design 4.3: it has callers), which
  closes that question. `let` widening is recorded as a simplification of Rule 11.

### Not finished (usage limit)

- `npm run test:full` and the `budgetAnswer` scan were not run at `2f96ade5`.
- Corpus timing at `0d537306` (CPU, five rounds each, main beside head): +0.5% (load 11–22), then
  +11.2% (load 17–19, falling). Too noisy to rule on. It needs a rerun at low load; round 4 at
  load 4–10 was −4.4% and +1.4%.
