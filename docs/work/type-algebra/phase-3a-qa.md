---
description: QA of proposal 21's phase 3a (syntax) against plan.md's criterion 3a and phases.md's 3a scope — verdict, reproductions, tests added — read before fixing phase 3a or starting 3b
owner: qa
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [qa, proposal-21, type-algebra, phase-3a]
---

# Phase 3a QA (ca74cbd6..93a105af)

```
VERDICT: fail
```

In every reproduction, `ista` is `node <worktree>/dist/cli/main.js` after `npm run build`.

## Violations

**1. architecture.md, Testing ("the formatter is idempotent"): `ista fmt` doesn't reach a fixed
point on a split bare `any` that breaks over lines.** The first pass writes the `(…)` around the
split hugging `any(`. The second pass reads them back as a written `ParenthesizedType` and lays
them out differently. So `ista fmt --check` fails right after `ista fmt`. A line that is too long
triggers it, and so does a comment inside the unit.

- repro:
  ```sh
  mkdir /tmp/q1 && cd /tmp/q1
  printf 'trait AVeryLongTraitNameThatTakesSpaceNumberOne { fn x(self: Self) -> Int }\ntrait AVeryLongTraitNameThatTakesSpaceNumberTwo { fn y(self: Self) -> Int }\nfn f<SomeTypeParameter>(v: any AVeryLongTraitNameThatTakesSpaceNumberOne & AVeryLongTraitNameThatTakesSpaceNumberTwo & SomeTypeParameter?): ()\n' > a.ista
  ista fmt && ista fmt --check; echo $?
  ```
- observed: exit 1. The first pass writes `v: (any(⏎ A… & B…⏎ ) & SomeTypeParameter)?`, and the
  second rewrites it to `v: (⏎ any(⏎ A… & B…⏎ ) & SomeTypeParameter⏎ )?`.
- expected: exit 0, and the second pass changes nothing.
- test: `src/formatter/type-operators.test.ts`, "print a split `any` broken over lines (…) as
  formatting that output again does". It fails three ways: a long `?` case, a comment inside, and
  a long `-` case.

**2. §4.2 Precedence: `S[K]` binds tighter than a bare `any`'s unit, and only `?` spans the unit.**
§4.2 says "`?`, type arguments and `S[K]` bind tightest, then … a bare `any` with its `&`-joined
names, one unit whose `?` applies to the whole". `decisions.md` says the same. The parser applies
`[K]` to the whole unit instead, and the formatter prints that reading.

- repro: `fn f<T, K>(v: any X & T[K]): ()` with `trait X`, through `ista fmt`. The parse tree is
  `(IndexedType (AnyType bare [X T]) K)`.
- observed: `fn f<T, K>(v: (any(X) & T)[K]): ()`, which indexes the meet.
- expected: `fn f<T, K>(v: any(X) & T[K]): ()`, where `T[K]` binds first and isn't a trait name,
  so it ends the unit.
- `any X[K]` is read as `any(X)[K]` for the same reason.
- test: `src/formatter/type-operators.test.ts`, row `type A = any X & T[K]`. It expected
  `(any(X) & T)[K]` and now expects `any(X) & T[K]`.

**3. phases.md 3a, Spec: "§11.3's `case any(X)`" is missing, and no phase owns it (plan gap,
tech-lead's call).** Commit 93a105af removed the §11.3 bullet, since nothing implements the
pattern. Proposal 21's §11.3 change requires `x is any(X)` and `case any(X)` to match. The
behaviour still has no owner: phase 6's rows and criterion 6 don't list it, and neither plan.md nor
the tracker records a deferral.

- repro: `fn i(x: Int) -> Bool: x is any(X)` with `trait X`, through `ista check`.
- observed: 4000 "'any' is not declared", then 5402.
- expected: one of two outcomes. Either a phase is given the pattern, with a row and a criterion
  line, or plan.md records the deferral.

## Ambiguities (reported, not resolved)

**A. Criterion 3a, "leaves a module that fails to check as written".** Read literally, it
contradicts its own first clause. In 3a, `any X & T?` itself fails to check (5102 "Only a trait can
follow 'any'"), yet `ista fmt` must write it as `(any(X) & T)?`. The code keeps as written only a
bare `any` whose names after the first don't bind. It respells every other bare form, even in a
module with type errors. For example, `fn g() -> Int: "oops"` beside `any X & T?` is still
rewritten. §8.3 and design 9 say "where its names resolve". The criterion should say the same, or
say which reading it means.

**B. §8.3, "`ista fmt` rewrites a bare `any` … where its names resolve, and leaves it as written
elsewhere."**
- `any Missing` becomes `any(Missing)`, and `any Missing & X` becomes `any(Missing & X)`, though
  `Missing` resolves to nothing.
- The first name belongs to the `any` whatever it names, so the meaning is kept. Literally,
  though, the spec says these stay as written.
- Either the spec says "where the names that decide its split resolve", or the code leaves these as
  written.

**C. `.Name` after a bare `any`'s names.**
- `any X & Box<Int>.Data` parses as `(any(X) & Box<Int>).Data`.
- §4.2's Precedence bullet doesn't list `.Name`. §5.2 does, for the bare `keyof` only ("looser than
  `.Name`, `[K]` and `?`").
- If `.Name` follows `[K]` (violation 2), the same fix covers it. The spec should state it either
  way.

## Checked and holding

- **Levels:** `A | B & C - D`, `A - B - C`, `Int - 0?`, `Int - -1`, `fn() -> A - B`, and a `-`
  glued to an integer at a list line's start.
- **Bare forms:** `keyof S[K]`, `keyof S | T`, `keyof S?`, and `any X - Int`. A bare `any` under
  `?`, `-`, a union, `keyof`, type arguments and a function's return type, including qualified and
  imported traits.
- **Call-like forms:** `any(X, Y)` and `keyof(A, B)` give 2056 with the one-operand suggestion.
  `any(X | Y)` gives 2057, suggesting `any(X) | any(Y)`. `T is A | B` gives 2058, and
  `T is X & Y` constrains by both.
- **§8.1 Parsing:** `a < B & C > (d)`, `a < B - C > (d)`, `a < keyof(b) > (c)` and
  `a < any(B) > (c)` are calls, and `a < any(b) > (c)` is comparisons.
- **Reserved `keyof`:** `let keyof`, `fn keyof` and a field named `keyof` are refused. `any` stays
  contextual: `fn g(any: Int)` and `case any:` bind a variable.
- **The rows:**
  - `x: any Stringable` and `keyof S` keep their types, and `ista fmt` writes `any(Stringable)` and
    `keyof(S)`.
  - `any X & T?` becomes `(any(X) & T)?` through `ista fmt` and through the language server's
    formatting.
  - A bare `any` whose split names don't bind, such as one from a missing import, stays as written.
  - A file with syntax errors is refused, and the other files are still formatted.
- **Messages:** they print `any(X & Y)`, `keyof(S)` and `keyof(S) - "a"`.
- **Editor and grammar:** the VS Code grammar test passes. Semantic tokens and type-position
  completion take `keyof` from the keyword tables.
- **Respelling:** no bare `any X` or `keyof S` is left in `.ista` sources, `.ts` test strings,
  `test/` fixtures or `docs/spec`. What remains is prose, the descriptions of the bare forms
  themselves, and `examples/FormBuilder/*.md`, which is outside the criterion.
- **Spec:** §2.2, §4.2 (operators and Precedence), §5.2, §8.1 Parsing, §8.3, §10.2, §10.5, §11.2
  and the cheat sheet are written.

## E2E tests added

- `src/formatter/type-operators.test.ts`:
  - "print a split `any` broken over lines (…) as formatting that output again does": formatting is
    idempotent where a split `any`'s parentheses break over lines (violation 1).
  - Row `type A = any X & T[K]`: §4.2's precedence of `[K]` over the bare unit (violation 2).

These are behaviour tests at the formatter's seam rather than CLI runs. The CLI and language-server
handoff are already covered by `fmt.test.ts` and `format-whole.test.ts`.

## Uncovered

- How written meets and differences resolve (5108 stands in for now), and turning a split into a
  meet: phase 3b.
- The `any(X)` pattern: see violation 3.

## Suite

`npm run test:full`: 4 failed, all of them the tests above, which fail as intended. 18257 passed.
`npm run test:std`: 256 passed. One other file failed in a first full run and passed on the rerun:
a flake, not attributed.

## Round 2 (ca74cbd6..0a21fab1)

```
VERDICT: pass
```

The phase's code and spec now meet criterion 3a. Violation 3 and ambiguity A are plan questions,
now with lozo, the tech-lead, not defects in 3a's code.

### Round 1, re-verified

- **1. Fixed.** `ista fmt` then `ista fmt --check` exits 0 for the long split `any` and for a
  comment inside one. The split's added parentheses are laid out as written ones:
  `(⏎ any(⏎ …⏎ ) & T⏎ )?`. The three idempotency tests pass.
- **2. Fixed.** `[K]` and `.Name` bind to a bare `any`'s names, so through `ista fmt`:
  - `any X & S[K]` becomes `any(X) & S[K]`;
  - `any X & Y & S[K]?` becomes `(any(X & Y) & S[K])?`;
  - `any X & S[K] - Int` becomes `(any(X) & S[K]) - Int`;
  - `any X[Int]` becomes `any(X[Int])`.
- **C. Settled.** `any X & Box<Int>.Data` becomes `any(X) & Box<Int>.Data`, and §4.2 now lists
  `.Name`.
- **B. Settled.** §8.3 now says what the code does: one name is always respelled, and several are
  where the names deciding the split resolve.
  - `any X & Missing` stays as written.
  - `any Missing & X` is respelled, since `X` decides the split.
  - `any X & Missing[K]` splits by its form: `Missing[K]` is no name, so it can't be a trait.
- **3 and A.** With lozo, unchanged on the branch.

### New in this range

**D. Ambiguity: a parenthesized meet after `is` or inside `any(…)` (10104d74).**
- `T is (Shows & Sized)` and `any((Shows & Sized))` now give 5102 "Only a trait can follow
  'is'/'any'".
- `T is Shows & Sized`, `T is (Shows)` and `T is Shows & (Sized)` are accepted.
- §4.2 makes `is` loosest, so `T is X & Y` already groups as `T is (X & Y)`. Design 9's open point
  5 says "constraints parse as one type… it still means 'meets both'". Read that way, the
  parentheses only group, and both spellings should mean the same.
- The spec never says whether parentheses may wrap a meet of traits. The code's reason, that a
  trait names no type so a meet of traits is none, is one reading. The spec should state which one
  holds.

### Suite

`npm run test:full`: 404 files and 18266 tests pass. `npm run test:std`: 256 pass.
