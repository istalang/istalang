---
description: numbered P6 decisions, historical alternatives and post-P21 approvals. Read for the rationale behind the current proposal.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [proposal-6, decisions, familiar-forms]
---

# Familiar forms — questions and answers

The proposal is the current language contract. The questions and earlier answers below are historical. The [post-review decisions](#decisions-after-the-independent-review) identify the replacements and their reasons. Narrowing and trailing lambdas have their own decision records.

## Quick wins

**1. Slices with a negative bound (answered: count from the end).** The proposal makes `xs[a..b]` clamp a range that runs past
the end: `xs[1..100]` on 3 items gives items 1 and 2. It says nothing about a bound below 0.

```ista
xs[-3..]     # Python habit: the last 3 items
```

- B. Count from the end, as Python does. The proposal keeps that for `xs.slice(-3)` only.

## Lifetimes

**7. `onExit` given a value that isn't `Unit` (answered: keep the refusal).** `hold onExit close(file)`, where `close` returns a
`Result`, is refused today, since `defer` takes only `Unit`.

- **A. Keep the refusal.** A cleanup that can fail must say what happens to the failure:
  a function whose body writes `_ = close(file)`, or `hold onExit { _ = close(file) }` once proposal 20
  brings the block form.

**8. Where `_` refuses a disposable (answered: only `_ =` and destructuring).** The proposal makes `_ = start()` an error, because nothing
would own the future. It also says "`_` never holds, wherever it stands as a target". It doesn't
say whether these are errors too:

```ista
fn(_): …              # a lambda parameter
for _ in futures: …   # a loop variable
case _: …             # a catch-all case
```

- **A. Only `_ =` and destructuring (`const (f, _) = pair`) are errors.** In those two places the
  value is a fresh result that nothing else owns. In the three above, something else owns it (the
  caller, the array, the matched value), and `_` just ignores it.

## Literal types and numbers

**9. `==` against an integer literal (answered: as `case`).** The proposal makes `case 1:` match a `Float` `1.0`. It
doesn't touch `==`, which today gives the opposite:

```ista
fn f(x: Float):
    if x == 1: …    # today: warning "always false", and the branch is dropped
```

- **A. `==` follows the same rule, so `x == 1` compares with `1.0`.** Otherwise `==` and `case`
  disagree.

**10. A decimal literal where an operator expects a `Decimal` (answered: the exact decimal).** The proposal makes
`const p: Decimal = 12.50` exact. With an operator, the expected type comes from an overload:

```ista
price + 1.5        # price: Decimal. Today an error, and a test checks that it is one
```

- **A. `1.5` is the exact decimal here too. The test is deleted.**

**11. A decimal-looking constant (answered: fractional literal types; see 19).** An integer `const` converts and a fractional one doesn't:

```ista
const n = 12;    const a: Decimal = n    # works: n has the type 12
const p = 12.50; const b: Decimal = p    # error: p is a Float, and Floats never become Decimals
```

- A. Give fractional literals literal types too, so `p` keeps its digits and converts.
- (I expect `p`'s type to become `Decimal`)

**12. A condition decided by a constant (answered: keep the warning).** `const mode = "dev"` now has the type `"dev"`, so:

```ista
const mode = "dev"
if mode == "prod": deploy()    # always false: warning 5421 on every build
```

- A. Keep the warning.

## Home modules, `"""`, regex literals

**13. A line starting with `/` inside brackets (answered: `-`'s rule).** A list broken over lines needs no commas, so
after regex literals arrive, this is ambiguous:

```ista
const avg = (total
    / count)          # division, continuing the item
const rs = [
    /a+/
    /b+/              # a second regex, or /a+/ divided by something?
]
```

The proposal's sentence on this is garbled. Its rule for `-` already answers the same question:
`-2` glued to its operand starts a new item, and a spaced `- 2` continues the item only when it is
indented deeper.

- **A. `/` follows the rule for `-`.** A glued `/b+/` starts a new item, a regex. A spaced
  `/ count` continues the item, and only when it is indented deeper. The formatter writes a `,`
  before the regex line, so the split shows.

**14. A `/` inside a regex's `[…]` (answered: as in JavaScript).** The proposal reads only `\/` as a slash, so `/[/]/` ends at
the inner `/`.

- **A. As in JavaScript, a `/` inside `[…]` doesn't end the literal.**

**15. A body that is only a `"""` string (answered: the docstring wins).** `"""…"""` becomes an ordinary string, but a function
body's first line is still its docstring:

```ista
fn help() -> String:
    """Usage: ista run <file>"""     # taken as the docstring, so the body is empty: an error
```

- **A. The docstring reading wins, and the spec says so.** One position has one meaning. Write a
  backtick template instead.

## Aliases

**16. `xs.any(f)` beside `futures.any(fs)` (answered: both on both).** The proposal adds `any` and `all` as array aliases
of `some` and `every`. The `futures` module already has `any` (the first future to succeed) and
`all` (await every one), named after JavaScript's `Promise.any` and `Promise.all`.
 
- **A. Keep both for both.** `any`==`some` and `all`==`every` for both promises and arrays. Only the preferred ones differs: futures prefer `any`/`all` and arrays prefer `some`/`every`.

## Follow-up questions the answers raised

**17. A single negative index (from the answer to 1; answered: `xs[-1]` is the last item).** Ranges now count a negative bound from
the end, as `xs.at(-1)` and `xs.slice(-3)` already do. A single index still panics:

```ista
xs[-3..]     # the last 3 items (your answer to 1)
xs.at(-1)    # the last item, or none: already today
xs[-1]       # panics today
```

- **A. `xs[-1]` is the last item, as in Python.** Every way of giving a position then counts a
  negative from the end, through one rule. Past either end, it still panics.

**18. `slice` now does what `xs[a..b]` does (from the answer to 1; answered: a warning).** The proposal kept
`xs.slice(start, end)` because ranges couldn't count from the end. Now both clamp, and both count
negatives from the end. There are 18 uses of `.slice(` in the repo's `.ista` files.

- **A. `slice` gets a warning, "write `xs[a..b]`", as `Map.set` points at `m[k] = v`.** It stays
  callable, so a JavaScript habit still works. An alias isn't possible, since `xs[a..b]` is syntax
  and no function to name.

**19. What type `const p = 12.50` has (from the answer to 11; answered: the literal type `12.50`).**
The human's note expected `p` to become a `Decimal`. There are two readings:

```ista
const p = 12.50
const b: Decimal = p    # both readings: exact 12.50
scale(p)                # scale(f: Float). Reading 2: an error, since a Decimal never becomes a Float
let q = p               # reading 1: a Float. Reading 2: a Decimal
```

- **A. `p` has the literal type `12.50`. It becomes a `Decimal` where a `Decimal` is expected, a
  `Float` where a `Float` is, and a `Float` where nothing is expected.** This is exactly how
  `const n = 12` behaves with `Int`. A Python or JavaScript reader expects `let q = p` to be a float.

## Decided by the tech-lead, unchallenged

- From 11: fractional literal types are written like integer ones (`0.5` as a type). The
  exactness check stays for integers only, so `0.1` into a `Float` is fine.
- From 16: `futures` gains `some` and `every` as aliases of its `any` and `all`, and the
  formatter writes `any` and `all` there. Arrays keep the opposite: `any` becomes `some`.

- `Map.set` keeps its warning. The proposal's reason, "`m[k] = v` is no function to name", is
  wrong: `m[k] = v` calls `op_setIndex`. The reason becomes "the function `m[k] = v` calls isn't
  meant to be named". An alias would make the formatter write `m.op_setIndex(k, v)`.
- `WeakMap.includes` becomes an alias of `has`, as `Map.includes` does.
- An alias "matches its target exactly" when the parameter types, marks and type parameters are
  equal. Parameter names and defaults may differ. (Superseded by the second review: an alias writes
  no defaults.) The proposal's own `any` example is fixed to
  carry `some`'s mark.
- A `const`'s literal type widens only where the `const` has no annotation, as in TypeScript.
- `export X from 'p'` doesn't make `X` usable inside the module that writes it, as in JavaScript.
- A regex literal makes its module load `regex`. The prelude doesn't import it, which would pull
  `json` into every program. (Superseded by the second review: `regex` is loaded in every program,
  as `json` already is.)
- JSON decoding treats any union with `None` as optional, not only `T?`.
- Re-exporting from proposal 18's `_` internal modules is settled with proposal 18.

## Numbered decisions from the proposal

1. **Moved to proposal 19** (narrowing), as its decision 1: a `let` doesn't narrow.
2. **Aliases are declared by `@AliasFor`, which the formatter rewrites, and `@Warn` warns at every call.** Both are function annotations, in place of an alias list carried by the target.
3. **Every alias in the table goes in.**
4. **`unique()` and `set(k, v)` are added,** `set` under a `@Warn`.
5. **An integer literal is a `Decimal` where a `Decimal` is expected.** (Superseded by 26.)
6. **An integer literal pattern matches a `Float` or `Decimal` subject.**

Decided 2026-11-19, from the traps of the 2026-11-18 spec audit (its T-numbers; the open ones remain in `docs/review/spec-audit-2026-11-18.md`). Where the review changed the human's first wording to keep the language consistent, the change follows the decision.

7. **T6: an `Int` fits a `Float`** (Superseded by 26.) (Rule 3), superseding decision 5's literal-only rule. Review: `Decimal` too, comparisons exact, the exactness error kept for literals, decimal literals read from their text.
8. **T5: std methods on built-in types need no import** (Rule 4), by a general rule: primitives are declared in their home modules (`String` in `strings`), the prelude re-exports them with `export … from` (a re-export any module may write), and argument-dependent lookup finds their functions. No exception names a module or the prelude.
9. **T8: a leading `-` marks an item only in an indented value's listing** (Superseded by 22.) (Rule 5); in brackets a line starting with an operator continues the item.
10. **T9: `%` as the majority** (Superseded by 25.) (Rule 6). Review: `//` stays Python's floor division, the only language with that operator; the two stop being a pair, and `math.mod` gives the floored modulo.
11. **T10: slices clamp** (Rule 7). **T11: rounding as the majority** (Rule 8), `HalfAwayFromZero`. **T12: open ranges iterate** (Rule 9): today they panic.
12. **T17: `?` on optionals** (Rule 11). T16, variant facts, moved to proposal 19 with Rule 10.
13. **Moved to proposal 20** (trailing lambdas), as its decision 1: T18, deferred calls with a block form. Its `defer` part stays here: the rename to `finally` is superseded by decision 30.
14. **Enum values in top-level constants** (Rule 13), which proposal 18's manifest needs.
15. **T28: `"""…"""` is text, rewritten to a template by the formatter** (Rule 14). Review: Python's escapes, docstrings included, so the token has one meaning. (Revised by 80; see below.)
16. **Kept as they are:** T13 (half-open ranges, as Rust and Python), T23 (`UserId{id}` is the field shorthand, as Rust's; braces taking a value by position is Go's form, while Rust, Kotlin, Scala, Swift and Python build one-field types by a call), T31 (`5d` is 120 hours, as Java's `Duration.ofDays`, Kotlin's `days` and .NET's `TimeSpan` count a day; calendar days differ only across a change of offset, where `DateTime.addDays` keeps the wall-clock time).
17. **T15: a pattern binding over a constant is a compile error** (Rule 15). Review: top-level constants only, in `case` and `is` patterns; locals stay shadowable and parameter patterns untouched, as every language with patterns binds over locals.
18. **T20: decoding fills defaults** (Rule 16). Review: a `T?` field with a default reads it when missing and `none` from `null`; `@JsonSkip` reads back the field's default first.
19. **T30: `_` fields are private to the module declaring their type** (Rule 17). Review: keys too, `s["_x"]` and a `_` key through a keyed `index`; a test module importing it may name them, as it may a `_` top-level name; variants' and shared structs' fields alike; privacy is of names, so `==`, JSON, persistence and field loops still reach every field.
20. **T1–T3: explicit lifetimes** (Superseded by 31.) (Rule 18). Every disposable is consumed, kept or dropped, block first, longer when declared. `_ =` discards, and is an error on a disposable. `@Guard` only lifts the must-use error, making a bare statement a hidden variable; `hold`'s `Held` carries it. `hold` is a deferred-style function calling its lambda at once, any value, async blocks included; `fn.hold` and `label.hold` store into the scope's hidden variable; `fnName.onExit` is a std method (decision 30). `drop` takes a variable. A scope's end cancels, never waits: fire-and-forget would outlive a function an upgrade resets. Review: the lambda isn't kept by `Held` (its captures would outlive their variables unseen). Its `g expr` taking any expression moved to proposal 20.
21. **Moved to proposal 20** (trailing lambdas), as its decision 1: deferred calls and blocks are lambdas.
22. **T8 reversed** (Rule 5), superseding decision 9: §2.1's glued-or-spaced rule stays; a spaced operator line continues only indented deeper, else it is an error; the formatter writes the `,` before a glued one.
23. **Operator and runtime functions are `_` names** (Superseded by 32.) (Rule 19), so a user's `add` or `compare` clashes with nothing. A clash with a function a type's home module provides is reported at the declaration (Rule 4).
24. **`_` requirements and `implements`** (Superseded by 32.) (Rule 19), extending decision 23: `_` functions are private, methods and operators alike, keeping the `_add` spelling. A trait's `_` requirement is met only by a type whose own declaration says `implements` it, which closes a dummy trait reaching private functions; `implements` otherwise checks a structural conformance, as TypeScript's does. Operators on concrete types go through the conformance. Review: only the type's declaration may name its traits (else any module could claim one), and a `_` requirement is called by name only on a value typed by the trait.
25. **`//` dropped** (Rule 6), superseding decision 10's: the rule keeps what most languages do, and only Python has `//`. `math.div` (truncating, with `%`) and `math.floorDiv` (with `math.mod`).
26. **Only compile-time integers convert** (Rule 3), superseding decision 7: a run-time `Int` never converts implicitly, as in Kotlin, Swift, Rust and Go; a literal or literal-typed `const` does, its exactness decided at compile time. The mixed prelude overloads stay. Review: a `const` of a literal type counts, as Go's constants do, so `const rate = 2; scale(rate)` checks as `scale(2)` does. (Revised by 75; see below.)
27. **A `const` keeps its literal type** (Rule 20), widening as TypeScript's does.
28. **Escapes `\r`, `\0`, `\xNN`; no raw string form; unknown escapes stay errors** (Rule 21). (Revised by 80; see below.)
29. **`none` prints as `""`** (Superseded by 33.) (Rule 22).
30. **`defer` removed; cleanup is `fnName.onExit`** (Superseded by 31.) (Rule 18), superseding the `finally` rename: one cleanup point, the function's end, however it ends, with no block-end form. `try { … } finally { … }` as std functions was weighed and dropped: an `await` before it, no `return` out of it, and no awaiting in its cleanup made it read unlike every language's `try`.
31. **Lifetimes are variables and std holders** (Rule 18), superseding decisions 20 and 30's syntax: `@Guard`, `Held`, scopes named by functions or labels, and `fnName.onExit` go. `holder()` gives a `hold` that keeps for as long as it lives, `onExit` is a disposable running its call when released, `start` runs a child at once. Considered: scopes as `&Scope` values (no language references lifetime scopes) and `$` for the current scope (a deferred block's `$` would be the lambda's). Review: no `_x` write-only variables are needed, as anything kept unread goes through a holder; `finalizer` would be `hold onExit`.
32. **Rule 19 withdrawn** (Superseded by 34.), superseding decisions 23 and 24: `implements` added more than it solved (mixed-type operators had no conformance, conditional conformance and shapes had none). Operator functions keep their names, traits stay as they are, and no function is private by its name. A user's `fn add(x: Int, y: Int)` stays the clash it is today. Rule 4's clash at the declaration stays.
33. **`none` prints as `"None"`** (Rule 22), superseding decision 29, as Python prints it. (Revised by 79; see below.)
34. **Operator functions are `op_` names** (Rule 19), after decision 32's withdrawal: the accidental clash was the whole problem, so a name nobody writes by accident solves it with no mechanism. Review: only what a symbol calls; `includes`, `iterate`, `from`, `toString`, `onAwait`, `dispose` keep their names.
35. **Regular expression literals** (Rule 23): `/pattern/flags`, JavaScript's form, as sugar for `Regex{…}`; a raw pattern, checked at compile time. Review: `g` is an error rather than ignored, since `replace` with it would replace one match where JavaScript replaces all.
36. **A struct value can be called** (Rule 24), through `op_call`, so `holder()`'s `Holder` is called as `hold e` while its `op_call` is generic, which a closure can't be (§6.4).
37. **A branch decided by a `const`'s literal type stays unchecked** (Rule 20), as §11.1 has it: dead code is checked once live. Supersedes the compiler fix Rule 20 first named. (Restored by 82.)
38. **`Holder`'s call is `it` until this proposal lands** (Rules 18, 24): `hold.it e` today, renamed `op_call` with Rule 24.
39. **A function value stays simple data** (Rule 18): simple code may pass along and release a closure or `Holder` keeping ista values, since it can't run them.

Decided 2026-11-19 and 2026-11-20, from the plan's questions (their record: `docs/work/done/familiar-forms/decisions.md`).

40. **A negative position counts from the end** (Rule 7): range bounds and single indexes alike, as in Python; past either end a single index still panics. `slice` stays, under `@Warn` (Rule 2).
41. **`x?` on a non-optional is the error `??` gives** (Rule 11); proposal 19 makes the three of them warnings.
42. **`onExit` keeps refusing a call that doesn't give `Unit`** (Rule 18): a cleanup that can fail says what happens to the failure.
43. **`_` refuses a disposable only as `_ =` and in a destructuring** (Rule 18), where the value is a fresh result.
44. **`==` reads an integer literal as `case` does** (Rule 3). (Revised by 75; see below.)
45. **A decimal literal where an operator's overload expects a `Decimal` is that decimal** (Rule 3); the test asserting the error goes.
46. **Fractional literals have literal types** (Rules 3, 20): a `Decimal` where one is expected, else a `Float`. (Revised by 75; see below.)
47. **A condition a constant decides keeps its warning** (Rule 20).
48. **`/` at a line's start in brackets follows `-`'s rule, and a `/` inside `[…]` doesn't end a regex** (Rules 5, 23).
49. **A body that is only `"""…"""` is its docstring** (Rule 14).
50. **`any`, `all`, `some` and `every` work on arrays and futures alike** (Rule 2), arrays preferring `some` and `every`, futures `any` and `all`; `WeakMap.includes` is an alias of `has`; an alias matches its target when the parameter types, marks and type parameters are equal. (Restored by 83.)
51. **`Map.set`'s reason corrected** (Rule 2): `m[k] = v` calls `op_setIndex`, which isn't meant to be named.
52. **A `const`'s literal type widens only without an annotation** (Rule 20).
53. **`export X from` imports nothing into its module** (Rule 4), as in JavaScript.
54. **A regex literal loads `regex`,** the prelude not importing it, and its pattern is checked through a function the compiler's builder passes in (Rule 23). (Superseded by 60.)
55. **JSON reads any union with `None` as optional** (Rule 16).
56. **Narrowing and deferred calls move out** (2026-11-20): Rules 1 and 10 to proposal 19, Rule 12 to proposal 20, with decisions 1, 12's variant facts, 13 and 21, and decision 20's `g expr` part.

Decided 2026-11-20, from the second review (its record: `docs/work/done/familiar-forms/second-review.md`) and the type-algebra decisions (`docs/work/done/type-algebra/decisions.md`).

57. **A primitive's functions live in its home module** (Rule 4): `String`'s in `strings`, `Int`'s and `Float`'s in `math`, so trait matching needs no exception for the prelude.
58. **The number conversion is a step in checking, with literal types joining before values are built** (Rule 3), narrowing the rule's "reaches inside other types as the conversion into a union does": a value already built never converts, since an `Int` is a `bigint` at run time and a `Float` a `number`. `[[1], [2.5]]` is an `Array<Array<Float>>`; a literal where `Float | Decimal` is expected asks which. (Revised by 75–76; see below.)
59. **A fractional literal type is its exact decimal** (Rules 3, 20), in `Decimal`'s one form, and two of them never decide a test. (Revised by 75; see below.)
60. **`regex` is loaded in every program** (Rule 23), superseding decision 54's loading by literal: `json`, the reason given against it, already is.
61. **`holder`, `onExit` and `start` live in `lifetimes`** (Rule 18), with `Holder` and `Deferred`, and the prelude re-exports them.
62. **An alias writes no defaults** (Rule 2): it takes its target's.
63. **`\0` before a digit is an error** (Rule 21), **`//` stays one token** (Rules 6, 23), and **a backslash in a regex pairs with the character after it** (Rule 23).
64. **`ista fmt` on a module that fails to check renames only the alias uses that resolved** (Rule 2).
65. **A holder's mark is decided by use** (Rule 18): `holder()` takes no type argument in ista code either, and proposal 21, which lands before this one, decides any type argument a local's declaration didn't fix by its uses.

## Decisions after P21, 2026-11-23

66. Preserve the written inclusive endpoint in a `Range` value. A saved `0..=-1` selects through the last item, just as an inline one does. Equality, field inspection and the external representation must reflect the distinction from `0..0`.
67. Every §3.1 Float spelling, including exponent-only and digit-separated forms, carries its exact decimal for contextual construction. A Float built from negative zero keeps its sign.
68. Field-name privacy belongs to nominal declarations. Anonymous shapes expose their underscore keys, including after a nominal value is copied to its shape.
69. Rewrite named arguments of an alias by parameter position and check the whole replacement still calls the same overload before offering or applying it. (Superseded by 84.)
70. P6 implements optional propagation once. P19 consumes it and owns redundant-operation warnings.
71. Keep exact fractional type identities. Reject ambiguous untagged JSON decoding; an explicit codec can encode the distinction. (Revised by 75; see below.)
72. A boxed trait object uses optional propagation. An explicitly mixed Result/None type still requires a match.
73. Use a public endpoint variant in `Range.end`, migrating its field readers, JSON and examples.
74. Contextual number construction takes written literals and constant aliases that preserve their origin. An arbitrary expression of a singleton type, such as `two()` for `fn two() -> 2`, needs an explicit conversion. (Revised by 75; see below.)

## Decisions after the independent review

These revisions apply the stated priority order: internal consistency, familiar and predictable behavior, then DRY and cohesion. The [review](post-p21-review.md) records the alternatives.

75. **Keep exact fractional constants and value patterns.** A written fractional constant can be built directly as Decimal, or materialized as Float in its default context. A rounded Float cannot identify its original decimal. Omit public fractional singleton types and the special JSON ambiguity rule. Integer singleton types do determine an exact number, even for an effectful call. Evaluate the producer once and allow the same scalar construction as for a literal. Equality and patterns get the same numeric context as ordering.
76. **Prefer the ordinary numeric base if the destination offers it.** A fractional constant takes Float in `Float | Decimal`. An integer defaults to Int; where only Float and Decimal compete it needs a choice. Joins inspect all producers at once, so `[1, 2.5, price]` with a Decimal price agrees on Decimal in every order.
77. **Check ordinary unreachable arms.** A flag can prevent execution without concealing a bad argument. Keep the per-field specialization exception for code that genuinely depends on which field is being checked. (Superseded by 82.)
78. **Use names for the operation they describe.** Keep guessed `any/all` predicate aliases on arrays. Keep the established asynchronous `futures.any/all` operations without adding predicate aliases to that module. (Superseded by 83.)
79. **Print the value spelling `none`.** This matches `true` and `false`. The type name remains `None`. Optional Stringable behavior follows from the same method.
80. **Triple-quoted text stays raw wherever written.** Preserve backslashes, interpolation markers, indentation rules and delimiter through formatting. An expression and a docstring share decoding. The ordinary quoted and template forms continue to process escapes.
81. **Preserve public prelude callbacks through re-exports.** A moved String operation has one home. Its existing prelude name remains available to a bare callback. Re-exports merge compatible function overloads by the same signature rules as other overload sets.
82. **Restore decided-branch behavior (37).** Skip an `if` branch ruled out by its condition and the guard and body of a `match` case ruled out by the subject’s type. Deciding operands keep their effects. A newly live arm is checked.
83. **Restore futures aliases (50).** `futures.some` calls `futures.any`; `futures.every` calls `futures.all`. The canonical array names remain `some/every`, and the canonical futures names remain `any/all`.

84. **Keep public `@AliasFor` and require a unique target (replaces 69 and narrows 50).** A module alias may name one original function in that module. Resolve the name first. If it is overloaded, report an error even when just one declaration matches the signature. Otherwise check the single signature and use that implementation. Formatting and editor quick fixes change unambiguous written methods and qualified module calls, translating explicit labels by position. An overloaded rewrite request reports the conflict and makes zero edits. An alias introduces no new host entry, suite or destructor. `textDocument/rename` remains ordinary symbol renaming.
