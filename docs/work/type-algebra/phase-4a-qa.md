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
`docs/proposals/21-type-algebra.md` (Rules 1, 4, 5, 11, 14.1, 14.6, 14.7), `plan.md` criterion 4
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
