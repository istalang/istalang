---
description: QA of proposal 21's phase 6b (`any` patterns, equivalent tuples, B150, B157, B158) against plan.md's criterion 6b and phases.md's 6b rows — verdict, reproductions, tests added — read before fixing phase 6b
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-6b]
---

# Phase 6b QA (1be1a61f..aeca065c)

```
VERDICT: fail
```

Each reproduction is a test this QA added. Run it from the worktree as
`npx vitest run --project quick <file> -t "<name>"`. Where a program is given, `ista` means
`node dist/cli/main.js run main.ista` after `npm run build`.

## What holds

- **`any(X)` patterns.** These hold:
  - selection on a union of concrete types;
  - the run-time test on an `any(Y)` value, bound as `any(Y & X)`, both when called directly and when the value reaches it through a union, another module or an optional;
  - a type parameter's value at `T = A`, `T = A | B` and `T = any(Shows)`;
  - always true or always false on a concrete type, and implied traits (`any(Sized & Shows)`) giving always true;
  - exhaustiveness (a guard on an `any` value), 5401 after a covering case, and 5422 where the pattern is ruled out;
  - refusal in a declaration target (5203);
  - a bare `case any`, which binds;
  - nesting in a tuple, an or-pattern, inside a closure, and a generic trait (`any(Source<Int>)`).
- **Equivalent tuples.** Both directions run:
  - a nested tuple, a shape field, two union parts, three members, an optional part and an extra union member;
  - through `Array<…>`, `?`, a struct field and a function result;
  - in a generic body, and through overloads (§6.3).
- **B150.** The it.each table holds, `any(Stringable) - Box` gives 5154, and the bare name also works for an enum (`(Opt<Int> | Int) - Opt`), through an alias on the left, and on a difference on the left.
- **B157.** These run right:
  - `x is String` on `T` and on `T?`, as a match and as an `is`;
  - a literal type, a struct, a fieldless struct or a tuple alias as the instantiation;
  - `T | Bool`, `T - None` and `T & any(Stringable)`;
  - a nested generic chain, a closure, a generic struct's method, and an array or tuple holding `T`.

  `case String` alone on `T` gives 5400. No 5434 remains in `src`, `test` or the spec.
- **B158.** These run:
  - `match` and `const` on `(Int, Int) - (0, 0)`, including nested, in a `for` target, and with `as`;
  - `S - None` taken apart by a struct pattern;
  - `Array<T> - None`;
  - `((Int, Int) | String) - (0, 0)`.

  The witness `(1, 1)` is right. The budget test reports 5381 on a pattern (`case Deep as e`).

## Violations

1. **§11.3 `any(X)` patterns: "against a union, … a member meeting it in part as their meet."** The program compiles, but the emitted module doesn't load.
   - When it fails: the bound value, of type `any(Shows & Sized) | C`, is used. Calling `s.size()` or passing `s` to an `any(Sized)` parameter fails. Binding it and not using it runs.
   - Also fails: through `fn f<T>(x: T)` called as `f<any(Shows) | C>(…)`.
   - repro: `test/unions/any-patterns.test.ts -t "in part as their meet"`, or with `ista`:
     ```ista
     trait Shows:
       fn show(self: Self) -> String
     trait Sized:
       fn size(self: Self) -> Int
     struct A { n: Int }
     fn show(self: A) -> String: "A"
     fn size(self: A) -> Int: 1
     struct C { n: Int }
     fn size(self: C) -> Int: 3
     fn f(x: any(Shows) | C) -> Int:
       match x:
         case any(Sized) as s: s.size()
         case _: 0
     live async fn main() -> Int: f(A{n: 1}) * 10 + f(C{n: 3})
     ```
   - observed: `SyntaxError: Illegal continue statement`, at `pc = [][r0.variant]; … continue;` (an empty variant switch).
   - expected: `13` (the test expects `1|0|3`).

2. **§11.3 `any(X)` patterns: "against a type parameter's value, as each instantiation decides".** Also §11.3: "a member such a pattern selects beside one only an instantiation decides … is matched as the union collapses".
   - The case: `fn sized<T>(x: T | C) -> Bool: x is any(Sized)`, where `C` meets `Sized`.
   - It gives `false` at `T = A`, where `A` meets `Sized`. The `T` member is never tested once another member is decided.
   - With `T | B`, where no member is decided, it is right.
   - repro: `test/unions/any-patterns.test.ts -t "beside one the body decides"`
   - observed: `false|false|true`
   - expected: `true|false|true`

3. **§11.3 ruled-out cases (B157): "`as` binds the meet".**
   - The case: `fn tested<T>(x: T) -> String: if x is String as s: s + "!" else: "no"` compiles, but its Definition is invalid at `T = Int`.
   - The `ista` CLI doesn't validate, so it prints `"a!|no"`. The in-process compile does validate, so it rejects the program.
   - The `match` form (`case String as s: s + "!"`) is valid.
   - repro: `test/unions/instantiated-tests.test.ts -t "binds the meet"`
   - observed: `FormatError: Invalid istalang-definition body: ✖ main.tested<Int>: at 16 (primitive): reads register 3, empty on every path.`
   - expected: `a!|no|2|0`

4. **§4.2 (B150): "`P` takes out what a pattern written alike selects of `A`", for a recursive alias's union.**
   - The case: `struct Box<V> { v: V }` and `type J = Box<J> | Int`.
   - `J - Box` takes nothing out. It stays `J`, though `case Box` on a `J` selects `Box<J>` and `J - Int` works.
   - Cause: `pattern-forms.ts` `namedCover` filters `membersOf(of).map(takenApartAs)`, which reads the alias as one unfolded union, not as its members.
   - repro: `src/compiler/checker/types/written/type-operators.test.ts -t "recursive alias"`. With `ista`, run `fn f(x: J - Box) -> Int: x`.
   - observed: 5001 `Expected Int, found J.`
   - expected: no diagnostic, since `J - Box` is `Int`.

5. **§4.2 (B150): a bare generic name right of `-` silently takes nothing out of a type parameter.**
   - `fn f<T>(x: T - Box)` is accepted, as `T`.
   - So `f<Box<Int> | Int>(Box{v: 5})` compiles and runs, passing a `Box` where the spec's `(Box<Int> | Int) - Box` is `Int`.
   - The base refused `T - Box` (5020, then 5140). The pattern written alike, `x is Box` with `x: T`, gives 5001. So the difference and the pattern now disagree, against "a pattern written alike".
   - repro: `src/compiler/checker/types/written/type-operators.test.ts -t "take nothing out of a type parameter"`
   - observed: no diagnostic.
   - expected: a diagnostic, either at `T - Box` or at the call. Which one is ambiguity A.

6. **§11.4: "A `match` covers its subject's type when every value of it matches a case without a guard" (B158).** This was reached through this phase's `constructorsOf`, which treats a difference as its left side.
   - The case: `fn f(d: (Bool, Bool) - (true, true))` with `case (false, _)` and `case (true, false)`.
   - It is refused, and the missing case named is a value the type doesn't hold.
   - repro: `test/unions/written-operators.test.ts -t "needs no case"`
   - observed: 5400 `This 'match' doesn't handle (true, true)`
   - expected: no diagnostic. `g(true)` gives `21`.

7. **§11.1, the decided-condition warning: an invalid `any(…)` pattern is also warned of as always true.** This is new with the `any(X)` pattern.
   - `x is any(Int)` gives 5102 and 5421.
   - `x is any(Sized | Shows)` gives 2057, 5102 and 5421.
   - `x is any(Sized, Shows)` gives 2056 and 5421.
   - `x is Nope` gives only 4000.
   - repro: `fn f(x: A) -> Bool: x is any(Int)`, after `struct A { n: Int }`.
   - observed: 5421 `This is always true…` beside 5102.
   - expected: 5102 only.

   The same cascade for tuple and variant patterns on a `T` value is older (same on 1be1a61f). It is filed as **B160**.

## Ambiguities

- **A. A bare generic name against a type parameter's value.** The spec doesn't say what `x is Box` and `T - Box` mean for `x: T`.
  - A type test reads it per instantiation, so `T & Box` would be its instances.
  - Against an `any` type, a bare name is an error. Any instantiation of `T` may be an `any` type.

  Today the pattern gives 5001 and the difference gives `T` (violation 5). The spec should pick one reading for both.
- **B. A union holding both an `any` member and an instance.** For `any(Stringable) | Box<Int>`, `case Box` selects `Box<Int>`, and it runs. `(any(Stringable) | Box<Int>) - Box` is refused with 5154. Two spec rules point different ways:
  - §4.2 says `-` takes out "what a pattern written alike selects", which gives `any(Stringable)`;
  - it also says that against an `any` type a bare generic name is an error.

  The spec doesn't say which wins for a union that only holds an `any` member.
- **C. A tuple pattern whose whole value the difference took out.** On `(Int, Int) - (0, 0)`, `case (0, 0)` and `d is (0, 0)` get no ruled-out warning (5422) and no decided-condition warning (5421).
  - §11.3's lead sentence says such a pattern never matches and is warned of.
  - The list after it names no tuple pattern, and a tuple pattern "covers no type".

## Out of scope, already filed

- **B159** (filed by the phase). A tuple of literals fitted where a difference is expected is refused. The same happens on 1be1a61f.
- **B50.** `npm run test:full` failed "checking is total" at seed 914919273. The counterexample is `struct Tag<T = Tag>`, which throws `unreachable` in `defaultArgument`. The same happens on 1be1a61f.
- **B160** (filed now; it is the older part of violation 7).

## E2E tests added

All are in-process behaviour tests (checker plus run). They are added beside the phase's own tests, and each fails now, one per violation:

- `test/unions/any-patterns.test.ts`:
  - "binds a union member meeting its traits in part as their meet…" (violation 1);
  - "tests a type parameter's member beside one the body decides…" (violation 2).
- `test/unions/instantiated-tests.test.ts`: "binds the meet with `as`…". It covers the `is … as` form and a `match` one on `Int`, so both meet bindings are checked (violation 3).
- `src/compiler/checker/types/written/type-operators.test.ts`:
  - "takes a bare generic name's instances out of a recursive alias's union…" (violation 4);
  - "never lets a bare generic name right of `-` take nothing out of a type parameter's values" (violation 5). It holds under either reading of ambiguity A.
- `test/unions/written-operators.test.ts`: "needs no case for the values its right side takes out (B158, §11.4)". It compiles the match and runs it, through typed `false` locals to keep B159 out (violation 6).

The phase's own tests already cover the criterion rows, so I added none beside them.

**Full run** (`npm run test:full` on aeca065c with these tests): 7 failed and 19007 passed. The 7 are the 6 tests above and B50's totality counterexample. Uncommitted production edits appeared in the worktree at 18:35:06, after this run ended (18:35:01), so the run reflects aeca065c.

## Uncovered

- **Editor support.** Completion inside `case any(…)` (`completion/places/patterns/pattern.ts`) and hover on its binding were not exercised.
- **A persisted instance.** A snapshot of an instance paused inside an `any(X)` case, then resumed, was not run. The new `anyConversion` entries are written again as the `any` enum grows (`tests.ts` banner), so a deploy that grows the enum after a snapshot is untested.
- **`ista fmt`.** Only the phase's round-trip test covers `case any(…) as v` and `is any(…)`.
