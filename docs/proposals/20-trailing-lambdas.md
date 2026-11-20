---
description: "proposal 20 of docs/proposals, trailing lambdas — deferred calls deferring every call and captured as lambdas, the block form `g { … }` whose parameters are named by the expected function type, named tuples (`(q: Int, r: Int)`, read by name or position, names never deciding fitting), a function's parameters as one tuple, and the std's callbacks named; split out of proposal 6 — read before specifying or implementing deferred calls, blocks after a call, tuple item names or function-type parameter names"
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [proposal, language, functions, lambdas, tuples, deferred-calls]
---

# Proposal: trailing lambdas

A block after a call is a lambda the call is given, as Kotlin's trailing lambda and Swift's
trailing closure are. Its parameters are named by the function type it is expected as, which
needs function types to name their parameters, and so tuples to name their items. Split out of
proposal 6 (familiar forms) on 2026-11-20 with its decisions. The questions and their answers are
in `docs/work/trailing-lambdas/decisions.md`, and the research in
`docs/work/trailing-lambdas/research.md`. Section numbers refer to the spec (`docs/spec/`).

```ista
retry { save(order) }                       # a trailing lambda retry calls
xs.map { it * 2 }                           # `it` is the name map's type gives its parameter
xs.reduce(0) { acc + it }                   # two parameters, named acc and it
hold onExit { if not shipped: release(item) }   # reads `shipped` when the holder is released

fn divmod(a: Int, b: Int) -> (q: Int, r: Int): (math.div(a, b), a % b)
divmod(7, 2).q                              # 3, the same item as divmod(7, 2).0
```

## Rules

### 1. Deferred calls defer every call

- **`g expr`** gives `g` a function that computes `expr` when `g` calls it, `expr` being any
  expression, binding as prefix `await`'s operand does (§10.3): `later x + 1` is
  `(later x) + 1`. Today only a call may follow (error 5640).
- **Every call is deferred:** in `g f(args)`, `f`'s arguments too:
  `retry singleFn(g(), h(x, y))` calls `g`, `h` and `singleFn` each time `retry` runs it.
- **It is a lambda.** The call captures as a lambda does (§6.4): a `let` is shared, read when the
  function runs and assignable inside, its changes seen on both sides; a `const` is copied, which
  reads the same. Locals declared inside are the function's own. To keep a value as it is now,
  put it in a `const` first.
- **What may start the operand.** After a deferred call's name, a token that can continue an
  expression keeps that meaning: `(` a call, `[` an index, and the binary operators that can also
  start one (`-`, `*`, `&`, `/`, `..`, `..=`, and `not` before `in`). Any other token that can start
  an expression starts the operand: `later not ready`, `later "text"`, `later await x`.
- **When it runs is `g`'s choice:** `retry` calls it at once and again on failure, `onExit` when
  its disposable is released, a holder's `hold` and `start` at once (proposal 6, Rule 18).
- **Inside.** `await` makes the function async, of the kind `g` takes (§6.4). `return`, and a `?`
  that would return (on a `Result` or, under proposal 6, an optional), are compile errors inside,
  so nothing written there reads as leaving the code around it; `break` and `continue` can't leave
  it either (§6.4). A `&` argument compiles, as it does in a lambda (error 5643 goes).
- **`spawn`, `runtime.delegate`, `rt.call` and `runtime.run`** follow (§14, §17.1):
  `spawn purchase(load(id))` loads in the new instance, and
  `await runtime.delegate fetch(build(x))` builds inside the job, after the commit, at least once,
  with the job's mark. Their captures must be sendable (§7.4), which a `let`'s shared cell isn't, so
  a `let` is put in a `const` first, and the error says so.

### 2. Trailing lambdas

- **`g { … }`**, and `g(its own args) { … }`, is a trailing lambda: its statements run inside the
  function `g` gets, when `g` calls it. `g expr` is `g { expr }`. It fills `g`'s first
  function-typed parameter its other arguments leave unfilled, as a deferred call does today.
- **Parsing.** A `{` right after a camelCase name or path, or after `g(…)` on its line, opens a
  trailing lambda; after a PascalCase name it is a struct literal (§5.2), as types are PascalCase
  (§2.2).
  - `if ready { go() }`, and the same after `elif`, `while` and `for`, is an error saying that a
    condition ends with `:`, the habit Go, Rust and Swift bring.
  - `retry:` followed by an indented block is an error suggesting `retry { … }`.
- **Its parameters are named by its expected function type** (Rule 4): for
  `map(self: Array<T>, f: M fn(it: T) -> U)`, `xs.map { it * 2 }` reads `it`. The form without
  braces sees them too, since `g expr` is `g { expr }`: `xs.map double(it)`, `xs.each print(it)`.
  It binds as tightly as `await`, so `xs.filter it > 0` is `(xs.filter it) > 0`, an error whose
  message suggests braces.
  - A parameter the type leaves unnamed can't be used inside: only a lambda, `fn(e): …`, reaches
    it. A trailing lambda may ignore its parameters: `button.onClick { count += 1 }`.
  - A name the expected type gives hides nothing: **a use of one that hides a name from outside is
    a compile error at the use.** "From outside" is any name the trailing lambda could otherwise
    reach: locals, parameters (an enclosing trailing lambda's too), the module's declarations,
    imports and the prelude. A hidden name the trailing lambda never uses is fine.

    ```ista
    let it = 5
    xs.map { it * 2 }                  # error: `it` is map's parameter here, hiding the variable
    xss.map { it.map { it * 2 } }      # error at the inner `it`; write it.map(fn(y): y * 2)
    ```
  - **Overloads** are chosen by the other arguments first, as for a lambda with untyped
    parameters. If the ones left name the parameters differently, the trailing lambda is an error
    asking for a `fn(…)`.
  - Kotlin's `xs.map { x -> x * 2 }` is an error saying that `map` names the parameter `it`, and
    that `fn(x): x * 2` chooses another name.
- **A callback's parameter names are part of its function's contract,** as parameter names already
  are through named arguments: renaming one breaks callers' trailing lambdas.

### 3. Named tuples

- **A tuple type may name its items:** `(x: Int, y: Int)`, `(it: T,)`, or some of them,
  `(it: T, Int)`. A name given twice in one tuple is an error, and so is a name starting with `_`:
  an item isn't a field, so it shouldn't look private while readable everywhere.
- **An item is read by position or by name:** for `t: (q: Int, r: Int)`, `t.0` and `t.q` are the
  same item, a place as `t.0` is (§4.5). An item named like a method of tuples follows the rule for
  a struct field named like a method.
- **Only types name items.** A literal gives items in order: `(1, 2)`, never `(x: 1, y: 2)`. A value
  takes its names from its type: `const p: (x: Int, y: Int) = (1, 2)`, or a function's result
  type.
- **Positions decide fitting; names never do,** as in C#. A tuple without names fits one with names
  and the other way round, and two types naming a position differently fit each other. Overloads
  whose parameter types differ only in names clash.
- **A warning where names disagree.** Where a type naming a position meets one naming that
  position differently, a warning says so:

  ```ista
  const d: (r: Int, q: Int) = divmod(7, 2)   # warning: position 0 is `q` there and `r` here
  ```

  Fitting doesn't change. The same rule covers function types: `fn(a: T, b: T)` given where
  `fn(b: T, a: T)` is expected warns.
- **Where two types meet** in one value (`if`/`else` branches, an array literal's items), each
  position keeps its name if both name it the same, and loses it otherwise.
- **Names exist only at compile time.** A named tuple runs, compares with `==`, prints and goes to
  JSON exactly as the same tuple without names does. Its keys stay its positions (`0 | 1`, for
  proposal 12's `keyof`): `t.q` is another spelling of `t.0`. Patterns stay positional:
  `const (q, r) = divmod(7, 2)`.

### 4. A function's parameters are one tuple

- **A function's parameters are always one tuple,** ordered, its items maybe named: `Fn`'s `Args`
  (§6.4). A call's syntax only builds that tuple: by position, by name, from defaults, rests and
  spreads, a deferred call or a trailing lambda. A named rest (proposal 12) is one struct item in
  it: `get(url: String, ...opts: RequestOptions)` has the type
  `fn(url: String, opts: RequestOptions) -> …`, so names decide inside that struct and positions
  decide the parameter list. No struct converts to a tuple.
- **Names decide a call only where a declaration is in hand,** which holds the names and the
  defaults. A call of a function value stays positional: `f(it: 3)` is an error, since a function
  value's type may name its parameters anything.
- **Function types name their parameters** through `Args`: `Fn<(acc: A, it: T), A, M>`. The short
  form takes the names and a mark parameter: `M fn(it: T) -> U` is short for `Fn<(it: T,), U, M>`,
  as `live fn(A) -> R` is for `Fn<(A,), R, "live">`. A type whose `Send` is a type parameter is
  still written as `Fn` (§6.4).
- **Lambdas and functions named as values carry no names in their types,** so `xs.map(fn(n): …)`
  and `xs.map(double)` fit any names and never warn.

### 5. The standard library's callbacks

- Every std callback taking parameters names them, written in the short form: `it` for the item,
  as in Kotlin and Groovy; by role where there are two: `acc, it` for `reduce`, `a, b` for
  comparing, `key, value` for maps. No std callback names a parameter like a prelude function,
  which every caller would hit.
- `reduce` gains an overload taking the initial value first, so `xs.reduce(0) { acc + it }` reads
  as Kotlin's `fold`. The current order stays as the other overload.

## What changes in behaviour

| Code | Today | Proposed |
| --- | --- | --- |
| `retry load(id).process()` | `load(id)` now, `process()` later | both later, reading `id` then |
| `later x` for `later(f: fn() -> Int)` | error 5640: a call is expected | computes `x` when `later` calls it |
| `retry push(&xs, 1)` | error 5643 | compiles, as `fn(): push(&xs, 1)` does |
| `retry { save(order) }` | error: a block after a name | a trailing lambda |
| `retry { return 1 }` | error | still an error: no `return` inside |
| `hold onExit { if not shipped: release(item) }` | error | reads `shipped` when the holder is released |
| `hold start { await a() ⏎ await b() }` | error | runs concurrently, cancelled when `hold` is released |
| `if ready { go() }` | error: a block after a name, no word of `:` | error: a condition ends with `:` |
| `retry:` then an indented block | a label | error suggesting `retry { … }` |
| `xs.map { it * 2 }` | error | the doubled items |
| `xs.reduce(0) { acc + it }` | error | the sum |
| `xs.map double(it)` | error 5640 | the items through `double` |
| `let it = 5` then `xs.map { it * 2 }` | error | error: `it` hides the variable |
| `xss.map { it.map { it * 2 } }` | error | error at the inner `it` |
| `xs.map { x -> x * 2 }` | error | error naming `it` and `fn(x): x * 2` |
| `divmod(7, 2).q`, the result typed `(q: Int, r: Int)` | error: no named tuples | `3` |
| `const d: (r: Int, q: Int) = divmod(7, 2)` | error | compiles, with the name-mismatch warning |
| `(x: 1, y: 2)` | error | still an error: a literal names no items |
| `(_x: Int,)` as a type | error | still an error: no `_` item names |
| `f(it: 3)`, `f` a function value | error | still an error: a function value is called by position |
| `spawn charge(load(id))` | `load(id)` now | `load(id)` in the new instance |
| `let n = 1` then `spawn work(n)` | copies `n` | error: a `let` can't be sent; put it in a `const` first |

## What changes in power

**Gained.**
- Deferred calls behaving as lambdas, any expression deferred, and a block form.
- Callbacks written as Kotlin writes them, with names the callee chose and a reader can find.
- Tuples with named items, for results such as `divmod`'s, read by name.

**Not gained.**
- Naming the items of a tuple literal: a struct names its fields, a tuple only labels its
  positions.
- Named arguments through a function value, a named rest's shorthand included:
  `f(url, RequestOptions{retries: 3})` through a value of `get`'s type.

**Lost.** These change the meaning of code that compiles today (greenfield: no compatibility is
kept): when a deferred call's nested calls run and what its captures read. A `spawn` reading a
`let` stops compiling, and a `return` in a deferred call does too. Renaming a std callback's
parameter now breaks trailing lambdas using it.

## Spec changes

- **§6.5.** Rewritten: `g expr` with any expression at prefix `await`'s precedence, every call
  deferred, captured as a lambda captures (§6.4), `&` allowed, the tokens that start the operand;
  trailing lambdas, their parameters named by the expected type, and the hiding error. §14 and
  §17.1 for `delegate`, `call`, `run` and `spawn`.
- **§3.3.** A `{` after a camelCase name opens a trailing lambda (the bracket table).
- **§11.1.** A condition followed by `{` is an error saying a condition ends with `:`.
- **§4.5.** Named tuples: items named in types, read by name or position, names never deciding
  fitting, the mismatch warning, joins; "No named tuples" goes.
- **§6.1, §6.4.** A function's parameters are one tuple a call's syntax builds; named arguments
  need a declaration; function types name their parameters; the short form takes a mark
  parameter. The functions chapter and the tuples chapter state this once, and others point there.
- **§7.4, §17.1.** A `let` sent through `spawn` and its kin: the error and the `const` copy.
- **§19.** Each std callback's parameter names; `reduce`'s second overload.
- **Cheat sheet:** trailing lambdas and named tuples.

## Implementation notes

1. **Deferred calls.** They are desugared in the checker (`checker/desugaring/deferred-calls.ts`)
   to `Call.given` and a lambda over hoisted constants. Lambdas already share captured `let`s
   through cells, and a durable `retry` runs with them. The desugaring becomes a plain lambda.
   - A deferred lambda doesn't become async on `await` today (5022).
   - `ReturnScope` (`closures/returns.ts`) already refuses `return` and `?` in bodies that aren't
     functions; it must count an optional's `?` (proposal 6, Rule 11) as returning.
   - The parser's starts, the `if ready {` message, the formatter and the editor.
2. **Names as spelling, not identity.** The compiler decides that two types are the same by their
   keys (`checker/types/identity/type-keys.ts`); every cache keyed by a type uses that key. Item
   names are part of how a tuple is written, as an alias name is (`spelledKey`), never of its key.
   This is written into `docs/arch/architecture.md` before the work starts:
   - one constructor builds every tuple type with its names and rejects a name given twice; every
     path that makes a tuple (writing one, substitution, inference) goes through it;
   - a join keeps a position's name only where both sides agree;
   - a cache keyed by identity could hand back the first tuple's names: one that worked out
     something for `(q: Int, r: Int)` would answer `(a: Int, b: Int)` with `q` and `r`, and `t.a`
     would fail. Every cache whose answer depends on names includes them in its key; the work
     finds those caches and tests that case.
3. **A trailing lambda's scope** comes from its expected `Fn` type's names, so its body waits as an
   untyped lambda's does. The hiding check reads the scope chain at each use.
4. **The mismatch warning** is reported where fitting pairs two named positions, outside probes, so
   overload choice reports nothing for a candidate it drops.
5. **Migration.** About 73 `spawn` deferred calls in `.ista` files, more in TS tests, and the
   `retry` and `delegate` ones: each is checked for whether computing its arguments later changes
   anything, and a `let` it sends gets a `const` copy. Error 5001's sendable message gains the
   `const` hint. A `let` a deferred call reads in durable code is now a cell, which changes the
   frame's layout: no bug, but snapshot tests change.
6. **The std.** Its `Fn<…>` callbacks: 18 taking one parameter, 3 comparers and `reduce` move to
   the short form with names; the 18 taking none and the 5 taking a pack keep `Fn<…>`. A test
   checks that no std callback names a parameter like a prelude function.
7. **Tests** (fast-check, beside the code): `g expr` runs as `g(fn(): expr)`; a named tuple fits its
   unnamed form both ways and reads the same by name and by position; every row of the behaviour
   table.

## Decisions (the human's)

1. **Deferred calls defer every call, with a block form, and are lambdas** (proposal 6's T18 and
   its decisions 13, 20 and 21, from the 2026-11-18 spec audit). `g expr` takes any expression,
   binding as `await`'s operand. A block opens after a camelCase name only, struct literals keeping
   PascalCase. A `let` is shared and assignable, so cleanup reads variables when it runs, and a
   `const` is copied; no eager-capture syntax, since a `const` declared just before does it. No
   `return` inside, and a `?` that would return is refused with it.
2. **`{` stays the block's opener**, with a targeted error on `if`, `elif`, `while` and `for`
   heads.
3. **A `&` argument compiles inside,** as a lambda allows it.
4. **A trailing lambda's parameters are named by the expected function type;** unnamed ones are
   unusable there; a use hiding an outer name is an error.
5. **The names are written in the type:** tuples name their items, `Fn`'s tuple names the
   parameters, and the short form takes a mark parameter.
6. **The std names its item `it`,** and two parameters by their roles.
7. **Named tuples,** read by name or position.
8. **Positions decide fitting;** names never do.
9. **Only types name items;** literals give items in order.
10. **A warning where names disagree.**
11. **No item name starts with `_`.**
12. **`reduce` gains an overload** taking the initial value first.
13. **A function's parameters are one tuple** that the call's syntax builds; the spec says so once.
14. **Split out of proposal 6** (2026-11-20), so its design and plan stand on their own.
15. **What may start a deferred call's operand** (Rule 1; 2026-11-20): a token that can continue an
    expression keeps that meaning (`(`, `[`, `-`, `*`, `&`, `/`, `..`, `..=`, `not` before `in`);
    any other token that can start an expression starts the operand.
