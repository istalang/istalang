---
description: QA of proposal 21's phase 6 (patterns) against plan.md's criterion 6 and phases.md's phase 6 scope — verdict, reproductions, tests added — read before fixing phase 6 or starting 6b
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-6]
---

# Phase 6 QA (57d7d945..007f1d48)

```
VERDICT: fail
```

In every reproduction, `ista` is `node <worktree>/dist/cli/main.js` after `npm run build`.

## What holds

- **B130:** `case 1..=3` on `1 | 2 | 3` runs for each, and `case 0..9` on `1 | 2` selects both
  with no warning. After `case 1..=2`, `case v` binds `3`.
- **B131, run as a program:** with `x: (None,)`, `x is none` and `x == none` warn "always false"
  and give `false` when run. `match` on a `(None,)?` sends `(none,)` past `case none`, and `none`
  into it. `x ?? 1` is 5406, `x.0 is none` is always true, and `(Int,) | Int` keeps both members
  when run. A generic `t == none` given `(none,)` is `false`.
- **B136:** `x is String` with `x: "a"` warns "always true". With `x: "a" | Int`, it is true for
  `"a"`, with no warning.
- **Rule 7:** `case b` after `case true` binds `false`, `b is true | false` is always true, and
  `case _` after both literals is 5401.
- **Rule 8:** `match r: case Ok(v): v` on a `Result<Int, Never>` compiles and runs. `Tag<Never>`,
  `Opt<Never>` and an `Array<Never>` payload still need their case, and `(Never, Int) | Int` is
  `Int`.
- **Rule 13:** a `match` on an `any(Shape)` that names every known shape is 5400, which names `_`.
  A union alias of the same shapes is exhaustive.
- **Rule 14.4:** after `case Int`, `rest` is `any(Stringable) - Int`. It is accepted where an
  `any(Stringable)` is expected, and runs. The spec's remaining-type examples hold: `Int?` →
  `Int`, `T?` → `T - None`, `Int - 1 | String`, `false`, and a `Result` member left out whole
  once `Ok` and `Err` both take it. A guarded case leaves nothing.
- **`Tag<String - "">`** is `"str"`, `Tag<"a">` is `"str"`, and `Box<Int - 0>` misses
  `case Box<Int>`.
- **Rule 14.5:** `Wrap<Box<infer U>?>` against `Wrap<Box<Int> | Box<String> | None>` misses, in
  both orders. `Wrap<Box<infer U> | Box<String>>` binds `Int` in both orders.
- **Witnesses:** an open leaf is sampled: `2` for `Int - 0`, `3` for `Int - 1 - 2`, `"b"` for
  `String - ""`, and `(2, false)`.
- **One owner per case**, where a case is reported at all: a second `case Int` is 5401 only. A
  literal of another base is 5422 only, even after `case _` or under a guard, and so is a field
  compared with one (`P{x == "a"}`). A condition is 5421 only.
- **The oracle** covers `(1,)` and `(None,)` against `(Int,)`, `(None,)`, `none` and `Int`, and
  agrees with the run time.

## Violations

**1. Rule 8 ("An empty variant is unreachable"), §11.3's ruled-out cases ("A pattern covering
none of its subject's values never matches … Such a case is warned of once") and its "always
true" sentence, design 7, and criterion 6 ("'Can't run' reports exactly one of 5401, 5421 or
5422 per case"): a variant pattern is never judged against its subject.** A case on an empty
variant reports nothing. So does a test that can never hold, or always holds, through one.

- repro:
  ```sh
  printf '%s\n' 'fn f(r: Result<Int, Never>) -> Int:' '  match r:' '    case Ok(v): v' \
    '    case Err(e): 0' \
    'fn g(r: Result<Int, Never>) -> Bool: r is Err(_)' \
    'fn h(r: Result<Int, Never>) -> Bool: r is Ok(_)' > never.ista
  ista check never.ista
  ```
- observed: no output at all, exit 0.
- expected: 5422 at `Err(e)`, 5421 "always false" at `r is Err(_)`, and 5421 "always true" at
  `r is Ok(_)`.
- The same holds for `case Err(e)` on `Result<Int, Never> | String`, which is silent. Neither
  `x is A(_)` on `enum One { A(v: Int) }` nor `x is Red | Green` on `enum Color { Red, Green }` is
  decided. Yet `x is P` on a struct, `x is (_, _)` on a tuple and `x is Int | none` on an `Int?`
  are each "always true".
- tests: `test/unions/tests-as-membership.test.ts`, "a case that cannot run is reported once":
  the row `a variant whose payload is empty (Rule 8)`, plus two condition rows (`x is Err(_)`,
  `x is Ok(_)`).

**2. §11.3 Type patterns ("Against an `any` value it matches the values of that type inside"),
Rule 14.4, and phases.md §6 ("Selection becomes `meetOf(subject, covers)`"): a type pattern
can't test the rest of an `any` type.** Criterion 6's own row, `rest: any(Stringable) - Int`,
can't be matched further.

- repro:
  ```sh
  printf '%s\n' 'fn f(x: any(Stringable)) -> String:' '  match x:' '    case Int: "int"' \
    '    case rest:' '      match rest:' '        case String as s: s' '        case _: "other"' \
    'fn g(x: any(Stringable) - Int) -> Bool: x is String' > rest.ista
  ista check rest.ista
  ```
- observed: `6:14 error 5001: Expected any(Stringable) - Int, found String.`,
  `6:27 error 5001: Expected String, found any(Stringable) - Int.` and
  `8:46 error 5001: Expected any(Stringable) - Int, found String.` The same happens to
  `x is Int` on `any(Stringable) - String` and on `any(Stringable) - 0`. A literal pattern
  (`x is "a"`) is accepted.
- expected: no diagnostic. `case String as s` selects `any(Stringable) - Int & String`, which is
  `String`. `f(1) + f("s") + f(true)` gives `"intsother"`.
- test: `test/unions/tests-as-membership.test.ts`, "selects a type inside the rest of an any
  type, as inside the any type".

**3. phases.md §6 ("A literal side (§10.2): … one written as a literal, parenthesized or not")
and §10.2 ("compare only where one is a literal or `none`"): a parenthesized literal is no
literal side, while a parenthesized `none` is.**

- repro:
  ```sh
  printf '%s\n' 'fn f(u: Int) -> Bool: u == ("a")' 'fn g(u: Int) -> Bool: u == (none)' \
    'fn h(u: String) -> Bool: u == (1)' > paren.ista
  ista check paren.ista
  ```
- observed: `1:23 error 5016: '==' isn't defined for Int and String.` and
  `3:26 error 5016: '==' isn't defined for String and Int.` `g` gets 5421 "always false".
- expected: 5421 "always false" on all three, as `u == "a"` gets.
- test: `test/unions/tests-as-membership.test.ts`, "decides an equality whose literal side is
  parenthesized, as one written bare".

## Ambiguities

1. **§11.4 against §11.3 on ranges.** §11.4 says "a range acts like a guard", which would cover
   nothing. §11.3 says a range on a union selects "the literal members it holds, each whole", and
   design 7 has `constructorsOf` take a range on `1 | 2 | 3` by value. The code follows design 7:
   `match x: case 1..=3: 1` on `x: 1 | 2 | 3` is exhaustive, and so is `case 1..=2` with `case 3`.
   On an `Int`, a range covers nothing. The implementer's B130 test asserts the exhaustive
   reading. §11.4 should say that a range covers the literal members it selects.
2. **Which sides "have one value".** phases.md §6 counts "a side whose type has one value", and
   says "§10.2 says so". §10.2 says only "a literal or `none`", with nothing on one-value types,
   parenthesizing, collection literals or Float literals. The code takes `k: "a"` and `k: None`,
   but refuses `k: Unit`, `()` and a fieldless struct's value `Marker` (5016), though each type
   has one value. Either §10.2 or phases.md should say which sides count.
3. **What a refutable tuple or struct pattern "surely matched".** §11.3's remaining type is "its
   type less what each surely matched", and "surely" isn't defined. After `case (_, true)` on an
   `(Int, Bool)`, `case v` binds `(Int, Bool)`, not `(Int, Bool) - (Int, true)`, though that type
   is writable and accepted. `case (n, b)` there binds `b: Bool`, a nested binder §11.3's rule
   doesn't mention. The answer is sound either way. The spec should say whether a refutable part
   leaves the whole.

## E2E tests added

All in `test/unions/tests-as-membership.test.ts`, the phase's behaviour file. These are
in-process checker and run-time tests, with no CLI.

- **Rule 8 with the std `Result<Int, Never>`**, run.
- **Rule 13:** `any(Shape)` with every known shape names `_`, and the union alias is exhaustive.
- **An open leaf's witness:** `Int - 0` gives `2`.
- **Remaining types:** one table of every example in §11.3's remaining-type sentence, plus a
  guarded case.
- **`rest` passed as `any(Stringable)` and run**, and a type pattern on `rest` (violation 2).
- **B136:** checks that the 5421 says *true*, through the diagnostic's arguments. The old test
  checked only the code, which the base also reported, as "always false". `"a" | Int` is run.
- **Rule 7:** `b is true | false` is always true.
- **B131 run with `x: (None,)` itself:** `is none`, `== none`, `match` on a `(None,)?`, and the
  generic form. The old test ran only the generic form. The two static checks now assert
  *false*.
- **A parenthesized literal side** (violation 3).
- **One owner per case:** a table of nine matches, each asserted to report exactly one code over
  its span. It replaces the old two-assertion test. Three conditions are decided once. The
  empty-variant rows are violation 1.
- **Rule 14.5:** six type-match reductions, asserted in both directions, covering one binding
  per variable, members without variables first, and member order.

Five tests fail on 007f1d48, one per violation row above. The rest pass, and the oracle sweep
passes. The full `test:full` run, on a clean copy of 007f1d48 with this file added, fails only
those five (18560 passed).

## Uncovered

- **`x is any(X)`, `case any(X) as v`, the equivalent-tuples conversion and B150** are deferred
  to 6b.
- **Rule 14.4 in `if`/`else` flow:** no flow narrowing exists to observe. Only `as` and case
  binders are tested, and they hold (`x is 1 as one` gives `1`).
- **A Float literal side** waits for proposal 6.
- **docs/reuse lines** aren't behaviour; they belong to the reviewer.

## Round 2 (007f1d48..ff1a732f)

```
VERDICT: fail
```

### Round 1, re-checked

- **Violation 1 is fixed.** On `Result<Int, Never>`, `case Err(e)` is 5422, `r is Err(_)` is
  always false and `r is Ok(_)` is always true. That holds on `Result<Int, Never> | String` too,
  and for `x is A(_)` on a one-variant enum and `x is Red | Green` on its two variants. Variant
  patterns on `Result<T, E>` stay silent and need their `Err`.
- **Violation 2 is fixed.** `case String as s` and `x is String` on `any(Stringable) - Int` select
  `String` and run (`"intsother"`), and so do `x is Int` on `any(Stringable) - String` and
  `any(Stringable) - 0`.
- **Violation 3 is fixed.** `u == ("a")`, `(u) == ("a")`, `u == (1)` and `u == ((true))` are each
  5421 "always false".
- **Ambiguities 1 and 3 are settled by the spec.** For ranges, §11.4 now says a range covers the
  literal members it selects. For what a pattern surely matches, §11.3 now defines it. The code
  matches both. `(_, true)` leaves the whole, and `(_, true)` with `(_, false)` leaves `String` of
  `(Int, Bool) | String`. `P{x}` leaves `Int` of `P | Int`, while `P{x == 1}` leaves `P | Int`.
- **Ambiguity 2 is still open.** `u == k` with `k: Unit`, `u == ()` and `u == Marker` are 5016,
  though each type has one value. Neither §10.2 nor phases.md says which sides count.
- **New behaviour, which holds:** `x is String` with `x: T` or `x: T?` is 5434. A literal (`x is
  "a"`, `case none`) on such a value is compared when it runs. `case String` on `T | String` runs
  as the union collapses: `c<Int>("s")`, `c<Int>(5)` and `c<String>("s")` give `1 2 1`.
- **Every round-1 probe was re-run on both builds.** No other output changed.

### Violations

**1. §11.4 ("a case no value can reach, given the cases before it, is warned about"): a type test
refused with 5434 makes the cases after it unreachable.** The `case _` after it is reached for
every `T` but `Int`, yet it is reported 5401, "the cases before it match everything it does".

- repro:
  ```sh
  printf '%s\n' 'fn a<T>(x: T) -> Int:' '  match x:' '    case Int: 2' '    case _: 3' \
    'fn b<T>(x: T?) -> Int:' '  match x:' '    case String: 1' '    case _: 2' > undec.ista
  ista check undec.ista
  ```
- observed: 5434 at `Int` (3:10) and at `String` (7:10), and then `4:10 warning 5401` and
  `8:10 warning 5401` on the two `case _`.
- expected: the two 5434s only. A refused case covers nothing, as a ruled-out one doesn't, so the
  `case _` after it is reachable.
- test: `test/unions/tests-as-membership.test.ts`, "leaves the cases after a refused type test
  reachable: it covers nothing (§11.4)". It replaces the implementer's `codesOf(...)[0]` assertion,
  which read only the first code and so hid the 5401.

### Tests changed

- **The one test above.** Every other test in the file is unchanged: round 1's, and the
  implementer's three new ones.

Round 2 was never sent: round 3 came in while its full run was going. That run, on a clean copy
of ff1a732f, failed the round 2 violation above, and also
`completion/places/patterns/pattern.test.ts`, which round 3's violation 1 below explains.

## Round 3 (742552bb..91f109ab, rebased; new: 91f109ab)

```
VERDICT: fail
```

### Round 2, re-checked

- **Round 2's violation is fixed.** A 5434 case covers nothing, so the `case _` after it has no
  5401, for `T` and for `T?`.
- **Every probe was re-run.** The outputs of rounds 1 and 2 were compared between the ff1a732f and
  91f109ab builds. Only the two 5401s went.
- **Ambiguity 2 is still open:** which sides of `==` have one value.

### Violations

**1. §11.3 ("a literal is compared once the instantiation runs"; "`none` is `None`'s value"), a
regression from round 2's fix (cebbd081): `none` against a union holding a type parameter is now
error 5001.** Every other literal there runs per instantiation (`x is "a"`, `x is 5`,
`x is true` on `T | Int`), and so does `x == none`. On the round 1 commit, the same cases gave
5422 and 5421 "always false". That was wrong too, since `T` may be `None`, but it compiled.

- repro:
  ```sh
  printf '%s\n' 'fn a<T>(x: T | Int) -> String:' '  match x:' '    case none: "none"' \
    '    case _: "other"' 'fn b<T>(x: T | Int) -> Bool: x is none' > nonelit.ista
  ista check nonelit.ista
  ```
- observed: `3:10 error 5001: Expected T, found None.` and
  `5:35 error 5001: Expected T, found None.`
- expected: no diagnostic. `b<None>(none)` is `true`, `b<String>("a")` is `false`, `a<None>(none)`
  is `"none"` and `a(1)` is `"other"`.
- An existing test fails on it: `src/editor/language-service/completion/places/patterns/
  pattern.test.ts`, "at the start of the corpus patterns". Completion offers `none` in
  `alone<T>(x: T | "draft" | "sent")` (`test/corpus/unions/collapse-patterns.ista`), and writing it
  in gives this 5001. That
  test samples its sites, so it fails only when the sample includes that one.
- test: `test/unions/tests-as-membership.test.ts`, "compares none with a union only an
  instantiation decides, as it runs". It catches this every run.

### Tests changed

- **The one test above, added.** The implementer's round 3 edits to the file are the round 2 test
  verbatim, plus B155 renamed to B157.

## Round 4 (742552bb..3e70231b; new: 3e70231b)

```
VERDICT: pass
```

- **Round 3's violation is fixed.** `case none` and `x is none` run per instantiation, on
  `T | Int` and on a bare `T`. That gives `none`/`other` and `true`, as expected. A
  one-element tuple stays a tuple through a generic `is none`: `isNone((none,))` is `false` and
  `u<(None,)>((none,))` reaches `case _`.
- **Every probe from rounds 1 to 3 was re-run**, comparing the 91f109ab and 3e70231b builds. Only
  the `none` cases changed, all to the expected.
- **The test edit is sound.** The implementer changed `cased(1)` to `cased<String>(1)` in this
  report's round 3 test, since `T` can't be inferred there. The test still checks what it was
  written for.
- **Full `test:full`** on a clean copy of 3e70231b: 420 files and 18570 tests pass, the
  completion sweep included. The two timing tests that failed in round 3's run
  ("lets go of revisions…" and "decimal takes time linear…") pass here. That run was cut short
  and shared the machine with other suites, so both are load, not this phase.
- **Ambiguity 2 is still open, but it doesn't block.** It is which sides of `==` have one value
  (`Unit`, `()`, a fieldless struct), and §10.2 or phases.md should say. It is open for the
  tech-lead.
