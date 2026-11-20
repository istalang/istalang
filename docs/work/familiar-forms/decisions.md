---
description: the questions proposal 6 (familiar forms) left open on 2026-11-19 and 2026-11-20, each with its example and the human's answer, all folded into the proposal — read for why proposal 6 says what it says
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [proposal-6, decisions, familiar-forms]
---

# Familiar forms — questions and answers

The record of the questions proposal 6 left open or answered in contradicting ways, 2026-11-19 and
2026-11-20. Every answer is folded into `docs/proposals/6-familiar-forms.md`, which is the contract;
this file keeps why. Each question shows the case and the answer kept (in bold where it was the
recommendation). The questions about narrowing (2–4, 20) moved to `docs/work/narrowing/decisions.md`
and those about the block form and trailing lambdas (5, 6, 21–26) to
`docs/work/trailing-lambdas/decisions.md`; the numbers stay so references hold. The second review's
answers are in `second-review.md`.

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
