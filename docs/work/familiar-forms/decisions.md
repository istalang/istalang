---
description: questions the familiar-forms proposal leaves open, each explained with an example, its options and a recommendation — read before starting a familiar-forms batch
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-19
tags: [proposal-6, decisions, familiar-forms]
---

# Familiar forms — open questions

The proposal leaves these questions open, or answers them in ways that contradict each other.
Each one shows the case, the options, and my recommendation (**bold**). Reply `defaults`, or give
the numbers you want answered differently.

## Quick wins

**1. Slices with a negative bound.** The proposal makes `xs[a..b]` clamp a range that runs past
the end: `xs[1..100]` on 3 items gives items 1 and 2. It says nothing about a bound below 0.

```ista
xs[-3..]     # Python habit: the last 3 items
```

- B. Count from the end, as Python does. The proposal keeps that for `xs.slice(-3)` only.

## Narrowing

**2. Does an early exit narrow?** The proposal narrows the rest of a block after an `if` that
always leaves:

```ista
if x is None: return 0
x * 2                       # x reads as an Int
```

Proposal 12 (variadic tuples) learns facts from patterns the same way, but says the opposite:
"an early exit teaches nothing after it". So the same test would mean two things.

- **A. One rule: an early exit narrows, and proposal 12 is changed to match.** TypeScript, Kotlin
  and Swift all narrow after an early exit.

**3. Narrowing through `not` and `or`.** The proposal doesn't say whether these narrow:

```ista
if not (x is None): x + 1           # x an Int?
if a is None or b is None: return
a + b                                # a and b Ints?
```

- **A. Both narrow, as in TypeScript, Kotlin and Swift.** It comes for free: the checker already
  combines `not`, `and` and `or` when it decides conditions.

**4. `??` on a name that narrowing has made non-optional.** This compiles today, and becomes an
error once `x` narrows, because `??` on a non-optional is error 5406:

```ista
if x is None: return 0
x ?? 0                      # x is now an Int
```

- **B. Make `??` on a non-optional a warning everywhere, as Kotlin and Swift do.** Narrowing makes
  this case common, and it is harmless.

## Trailing lambdas

**5. The block form, `g { … }`.** The proposal adds `retry { save(order) }`: a `{` right
after a lowercase name opens a block that `retry` runs. This breaks the habit people bring from
Go, Rust and Swift:

```ista
if ready { go() }          # reads as: ready, given a block. The error won't mention the `:`
```

- A. Keep `{`, and give `if`, `elif`, `while` and `for` heads a targeted error ("a condition ends
  with `:`").

**6. `&` arguments inside a deferred call.** The proposal says a deferred call *is* a lambda, but
keeps `retry push(&xs, 1)` an error (5643). The same code written as a lambda, `fn(): push(&xs, 1)`,
compiles.

- **A. Allow it, as a lambda allows it.** This removes one rule and one error code.

## Lifetimes

**7. `onExit` given a value that isn't `Unit`.** `hold onExit close(file)`, where `close` returns a
`Result`, is refused today, since `defer` takes only `Unit`.

- **A. Keep the refusal.** A cleanup that can fail must say what happens to the failure:
  `hold onExit { _ = close(file) }`.

**8. Where `_` refuses a disposable.** The proposal makes `_ = start()` an error, because nothing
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

**9. `==` against an integer literal.** The proposal makes `case 1:` match a `Float` `1.0`. It
doesn't touch `==`, which today gives the opposite:

```ista
fn f(x: Float):
    if x == 1: …    # today: warning "always false", and the branch is dropped
```

- **A. `==` follows the same rule, so `x == 1` compares with `1.0`.** Otherwise `==` and `case`
  disagree.

**10. A decimal literal where an operator expects a `Decimal`.** The proposal makes
`const p: Decimal = 12.50` exact. With an operator, the expected type comes from an overload:

```ista
price + 1.5        # price: Decimal. Today an error, and a test checks that it is one
```

- **A. `1.5` is the exact decimal here too. The test is deleted.**

**11. A decimal-looking constant.** An integer `const` converts and a fractional one doesn't:

```ista
const n = 12;    const a: Decimal = n    # works: n has the type 12
const p = 12.50; const b: Decimal = p    # error: p is a Float, and Floats never become Decimals
```

- A. Give fractional literals literal types too, so `p` keeps its digits and converts.
- (I expect `p`'s type to become `Decimal`)

**12. A condition decided by a constant.** `const mode = "dev"` now has the type `"dev"`, so:

```ista
const mode = "dev"
if mode == "prod": deploy()    # always false: warning 5421 on every build
```

- A. Keep the warning.

## Home modules, `"""`, regex literals

**13. A line starting with `/` inside brackets.** A list broken over lines needs no commas, so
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

**14. A `/` inside a regex's `[…]`.** The proposal reads only `\/` as a slash, so `/[/]/` ends at
the inner `/`.

- **A. As in JavaScript, a `/` inside `[…]` doesn't end the literal.**

**15. A body that is only a `"""` string.** `"""…"""` becomes an ordinary string, but a function
body's first line is still its docstring:

```ista
fn help() -> String:
    """Usage: ista run <file>"""     # taken as the docstring, so the body is empty: an error
```

- **A. The docstring reading wins, and the spec says so.** One position has one meaning. Write a
  backtick template instead.

## Aliases

**16. `xs.any(f)` beside `futures.any(fs)`.** The proposal adds `any` and `all` as array aliases
of `some` and `every`. The `futures` module already has `any` (the first future to succeed) and
`all` (await every one), named after JavaScript's `Promise.any` and `Promise.all`.
 
- **A. Keep both for both.** `any`==`some` and `all`==`every` for both promises and arrays. Only the preferred ones differs: futures prefer `any`/`all` and arrays prefer `some`/`every`.

## Follow-up questions your answers raise

**17. A single negative index (from your answer to 1).** Ranges now count a negative bound from
the end, as `xs.at(-1)` and `xs.slice(-3)` already do. A single index still panics:

```ista
xs[-3..]     # the last 3 items (your answer to 1)
xs.at(-1)    # the last item, or none: already today
xs[-1]       # panics today
```

- **A. `xs[-1]` is the last item, as in Python.** Every way of giving a position then counts a
  negative from the end, through one rule. Past either end, it still panics.

**18. `slice` now does what `xs[a..b]` does (from your answer to 1).** The proposal kept
`xs.slice(start, end)` because ranges couldn't count from the end. Now both clamp, and both count
negatives from the end. There are 18 uses of `.slice(` in the repo's `.ista` files.

- **A. `slice` gets a warning, "write `xs[a..b]`", as `Map.set` points at `m[k] = v`.** It stays
  callable, so a JavaScript habit still works. An alias isn't possible, since `xs[a..b]` is syntax
  and no function to name.

**19. What type `const p = 12.50` has (from your answer to 11).** Your note says you expect `p`
to become a `Decimal`. There are two readings:

```ista
const p = 12.50
const b: Decimal = p    # both readings: exact 12.50
scale(p)                # scale(f: Float). Reading 2: an error, since a Decimal never becomes a Float
let q = p               # reading 1: a Float. Reading 2: a Decimal
```

- **A. `p` has the literal type `12.50`. It becomes a `Decimal` where a `Decimal` is expected, a
  `Float` where a `Float` is, and a `Float` where nothing is expected.** This is exactly how
  `const n = 12` behaves with `Int`. A Python or JavaScript reader expects `let q = p` to be a float.

**20. A test that narrowing makes always true (from your answers to 2 and 12).** The warning
"always true / always false" also fires when narrowing decides a test. This chain is correct code,
yet its last test is always true:

```ista
fn label(s: Status) -> String:     # Status = "draft" | "sent"
    if s is "draft": "D"
    elif s is "sent": "S"          # s can only be "sent" here: warning "always true"
```

- **A. Warn, with a message suggesting `else:`.** This is consistent with your answer to 12:
  every condition that is decided in advance warns, whatever decided it. Kotlin warns the same way.

## Trailing lambdas that take parameters (your new rule)

A trailing lambda, `g { … }`, is a lambda whose parameters get their names from the callee's
declaration. Using a name that hides one from outside is an error at the use. A declaration may
leave its callback's parameters unnamed. A trailing lambda can't use them then; only a lambda,
`fn(e): …`, can.

```ista
xs.map { it * 2 }      # `it` is the name map's declaration gives its callback's parameter

let it = 5
xs.map { it * 2 }      # error: `it` is map's parameter here, hiding the variable `it`
```

**21. Where a callback's parameter names are written (answered: in the type).** A tuple type
may name its items: `(x: Int, y: Int)`, `(it: T,)`. `Fn`'s parameter tuple names the parameters
that way, and the short form takes names and a mark parameter: `M fn(it: T) -> U` is short for
`Fn<(it: T,), U, M>`. Because the names are part of the type, they travel wherever the type goes:
through type parameters, aliases, `where` clauses and function values.

```ista
M fn map<T, U, M in Mark>(self: Array<T>, f: M fn(it: T) -> U) -> Array<U>
M fn reduce<T, A, M in Mark>(self: Array<T>, initial: A, f: Fn<(acc: A, it: T), A, M>) -> A
```

**22. What the standard library names its callbacks' parameters (answered: `it`).** `it` is the
item, as in Kotlin and Groovy. Callbacks taking two parameters name them by role: `acc, it` for
`reduce`, `a, b` for comparing, `key, value` for maps.

**23. Named tuples (answered: yes).** A tuple item that has a name is read by position or by
name: for `t: (q: Int, r: Int)`, `t.0` and `t.q` are the same item. The spec's "no named tuples"
rule goes.

**24. When names differ between two tuple types (answered: positions decide).** Names never
decide whether a type fits, as in C#. A tuple without names fits one with names and the other way
round, and so does a lambda.

**25. Names in a tuple value (answered: only types name items).** `t.x` reads an item, but a
literal gives items in order only: `(1, 2)`, never `(x: 1, y: 2)`. Order decides fitting, and
names don't, so a name written in a literal would mean nothing. A value takes its names from its
type: `const p: (x: Int, y: Int) = (1, 2)`, or a function's result type.

**26. A warning when names disagree.** Since names don't decide fitting, a swap compiles
silently:

```ista
fn divmod(a: Int, b: Int) -> (q: Int, r: Int): (a / b, a % b)
const d: (r: Int, q: Int) = divmod(7, 2)    # d.q is the remainder
```

- **A. Warn where a type naming a position meets one naming that position differently: "position
  0 is `q` here and `r` there".** Fitting doesn't change. Lambdas and functions named as values
  carry no names in their types, so `xs.map(fn(n): …)` and `xs.map(double)` never warn. The same
  rule then covers function types: `fn(a: T, b: T)` given where `fn(b: T, a: T)` is expected warns.
- B. No warning. Names are labels, as in C#, which doesn't warn here either.

## Decided without asking (tell me if you disagree)

- From named tuples:
  - Names exist only at compile time. A named tuple runs, compares with `==`, prints and goes to
    JSON exactly as the same tuple without names does.
  - A tuple's keys stay its positions (`0 | 1`, for proposal 12's `keyof`). `t.q` is another
    spelling of `t.0`.
  - Patterns stay positional: `const (q, r) = divmod(7, 2)`.
  - A call of a function value stays positional: `f(it: 3)` is an error. Named arguments need a
    declaration, which holds the names and defaults. A function value's type may name its
    parameters anything (24).
  - No struct converts to a named tuple. That would make names decide something, against 24. A
    struct reaches parameters only through a named rest (proposal 12). A named rest is one
    parameter of the function's type, a struct inside one position: `get(url: String,
    ...opts: RequestOptions)` has the type `fn(url: String, opts: RequestOptions) -> …`. Names
    decide inside that struct, and positions decide the parameter list.
  - A tuple may name some items and not others, `(it: T, Int)`. A name given twice in one tuple is
    an error.
  - Overloads whose parameter types differ only in names clash, since names never decide fitting.
  - Where two types meet in one value (`if`/`else` branches, an array literal's items), each
    position keeps its name if both name it the same, and loses it otherwise.
  - A function named as a value carries no names in its type, as a lambda doesn't.
  - An item named like a method of tuples follows the rule for a struct field named like a method.
- From the trailing-lambda rule:
  - `g expr` stays short for `g { expr }`, so the form without braces sees the names too:
    `xs.map double(it)`, `xs.each print(it)`. It binds as tightly as `await`, so `xs.filter it > 0`
    reads as `(xs.filter it) > 0`. That's an error, and its message suggests braces.
  - A trailing lambda may ignore its parameters: `button.onClick { count += 1 }`.
  - "A name from outside" means any name the trailing lambda could otherwise reach: locals, parameters (an
    enclosing trailing lambda's too), the module's own declarations, imports and the prelude. A std
    callback parameter named like a prelude function is an error at its declaration, since every
    caller would hit it.
  - Nested trailing lambdas with the same name: `xss.map { it.map { it * 2 } }` is an error at the inner
    `it`. Write `xss.map { it.map(fn(y): y * 2) }`.
  - A hidden name that the trailing lambda never uses is fine.
  - Overloads are chosen by the other arguments first, as for a lambda with untyped parameters.
    If the ones left give different names, the trailing lambda is an error asking for a `fn(…)`.
  - `reduce` gains an overload taking the initial value first, so `xs.reduce(0) { acc + it }`
    works. The current order stays as the other overload.
  - A callback's parameter names become part of its function's contract, as parameter names
    already are through named arguments: renaming one breaks callers' trailing lambdas.
  - Kotlin's `xs.map { x -> x * 2 }` is an error saying that `map` already names the parameter
    `it`, and that `fn(x): x * 2` picks another name.

- From 4: `x?.f` and `x?` on a non-optional give the same warning as `??`.
- From 5: `retry:` followed by an indented block is an error suggesting `retry { … }`, since the
  proposal removes block labels.
- From 11: fractional literal types are written like integer ones (`0.5` as a type). The
  exactness check stays for integers only, so `0.1` into a `Float` is fine.
- From 16: `futures` gains `some` and `every` as aliases of its `any` and `all`, and the
  formatter writes `any` and `all` there. Arrays keep the opposite: `any` becomes `some`.
- From 2: proposal 12's "an early exit teaches nothing after it" is changed with narrowing.

- `Map.set` keeps its warning. The proposal's reason, "`m[k] = v` is no function to name", is
  wrong: `m[k] = v` calls `op_setIndex`. The reason becomes "the function `m[k] = v` calls isn't
  meant to be named". An alias would make the formatter write `m.op_setIndex(k, v)`.
- `WeakMap.includes` becomes an alias of `has`, as `Map.includes` does.
- An alias "matches its target exactly" when the parameter types, marks and type parameters are
  equal. Parameter names and defaults may differ. The proposal's own `any` example is fixed to
  carry `some`'s mark.
- A `const`'s literal type widens only where the `const` has no annotation, as in TypeScript.
- `export X from 'p'` doesn't make `X` usable inside the module that writes it, as in JavaScript.
- A regex literal makes its module load `regex`. The prelude doesn't import it, which would pull
  `json` into every program.
- After a deferred-call name, an operand starting with `(`, `[` or `-` keeps its current meaning:
  a call, an index, a subtraction.
- JSON decoding treats any union with `None` as optional, not only `T?`.
- `t.0` on a constant tuple narrows, as a field path does.
- Re-exporting from proposal 18's `_` internal modules is settled with proposal 18.
