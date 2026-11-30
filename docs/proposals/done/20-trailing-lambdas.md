---
description: "proposal 20 of docs/proposals, trailing lambdas — deferred calls as lambdas (`g f(args)`, one call, all of it later), the block form `g { … }` with `it` for a single parameter, the declared form `g fn(x): …`, which parameter a trailing lambda fills, and the `:` missing after a condition; split out of proposal 6 — read before specifying or implementing deferred calls or blocks after a call"
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-11-24
last_updated: 2026-11-25
tags: [proposal, language, functions, lambdas, deferred-calls]
---

# Proposal: trailing lambdas

A block after a call is a lambda the call is given, as Kotlin's trailing lambda and Swift's
trailing closure are. A deferred call, `retry save(order)`, becomes the short form of one: all of
it runs later. Split out of proposal 6 (familiar forms) on 2026-11-20, revised on 2026-11-24. The
questions and their answers are in `docs/work/done/trailing-lambdas/decisions.md`, the research in
`docs/work/done/trailing-lambdas/research.md`. Section numbers refer to the spec (`docs/spec/`).

```ista
retry { save(order)?; ship(order) }          # a trailing lambda retry calls
retry(5) save(order)                         # the short form: one call, all of it later
xs.map { it * 2 }                            # `it` is the single parameter
xs.reduce(0) fn(acc, x): acc + x             # parameters declared: the language's lambda
hold onExit { if not shipped: release(item) }    # reads `shipped` when the holder is released
test("parses", setup) { check(it.parse()) }      # `it` is what setup gives
```

## Rules

### 1. A trailing lambda

- **`g { … }`**, and `g(its own args) { … }`, gives `g` a lambda whose body is the block. It runs
  when `g` calls it: `retry` at once and again on failure, `onExit` when its disposable is
  released, a holder's `hold` and `start` at once (proposal 6).
- **It is a lambda** (§6.4): a captured `let` is shared, read when the lambda runs and assignable
  inside, its changes seen on both sides; a `const` is copied. To keep a value as it is now, put it
  in a `const` first.
- **Inside**, a lambda's rules hold, with one exception: `return` is a compile error, so nothing
  written in a block reads as leaving the code around it. `?` returns from the lambda, as in any
  lambda: `retry { save(order)?; ship(order) }` gives `retry` the `Err`. `await` makes it async,
  of the kind `g` takes; `break` and `continue` can't leave it; a `&` argument compiles.
- **One line needs no `;`**: `xs.map { it * 2 }`. Its braces are the lambda's, not a block
  expression's, so §10.1's rule for one-line blocks doesn't apply.
- **Callable structs** take one as a call does: `handler { … }` gives `op_call` its lambda (§6.2).

### 2. Its parameters

- **`it`** is the parameter when the function type it is expected as takes exactly one:
  `xs.map { it * 2 }`. With none or several, the block binds no `it`, so `it` means what it means
  outside, as in Kotlin: `xs.each { retry save(it) }` saves each item. With no `it` outside either,
  a use says how many parameters the callee passes and suggests `fn(…)`. The block may ignore its
  parameters: `button.onClick { count += 1 }`.
- **`it` hides nothing.** Where a block binds `it`, a use of `it` while a name `it` is reachable
  from outside (a local, a parameter, an enclosing block's `it`, the module's declarations,
  imports, the prelude) is a compile error at the use; an `it` the block never uses is fine.

  ```ista
  let it = 5
  xs.map { it * 2 }                  # error: `it` would hide the variable
  xss.map { it.map { it * 2 } }      # error at the inner `it`; write it.map(fn(y): y * 2)
  xs.each { retry { save(it) } }     # fine: retry's block binds no `it`
  ```
- **Declared parameters** take the language's lambda, written after the call on its line:
  `xs.reduce(0) fn(acc, x): acc + x`, `pairs.map fn((k, v)): k`, `xs.each fn x: log(x)`. Several
  statements go in a block, `fn(x): { … }`, as any lambda's do (§6.4). This form declares at least
  one parameter; a lambda taking none is written with braces, so each case has one spelling.
  Inside, it is a lambda in full: `return` returns from it.
- **Overloads** are chosen by the other arguments first, as for a lambda with untyped parameters.
  If those left take callbacks of different arities, a block is an error asking for `fn(…)`.

### 3. Which parameter it fills

- **A trailing lambda is the argument for the function's last parameter,** as in Kotlin, and
  that parameter must be function-typed; the arguments in parentheses fill the others as in any
  call. Function-typed means its type, through aliases, is a function type; an optional function or
  a type parameter isn't. One rule for every form: a block, a declared lambda and the short form.
  Through a declaration it is that parameter's named argument, so the call is checked as
  `g(args, cb: lambda)`; through a function value, its last positional argument.
- **Parameters with defaults and an array rest may come before a function-typed last parameter**
  (§6.1), so a callback with options stays last; it is the only parameter that may follow them. A
  pack stays last, and a variant's fields keep today's order. Positional arguments fill parameters
  in order; a rest takes the remaining ones; a later parameter is given by name.

  ```ista
  # retry(times: Int = 3, backoff: Duration = 1s, attempt: Fn<(), …>)
  retry { save(order) }              # attempt = the block, the defaults for the rest
  retry(5) { save(order) }           # times = 5
  retry(backoff: 2s) save(order)     # the short form, the same rule

  # reduce(self: Array<T>, initial: A, f: Fn<(A, T), A, M>)
  xs.reduce(0) fn(acc, x): acc + x   # initial = 0, f = the lambda

  fn log(level: String, ...parts: Array<String>, done: fn())
  log("info", "a", "b") { flush() }  # parts = ["a", "b"], done = the block

  fn f(cb: fn(), y: Int)             # f's last parameter isn't a function:
  f(y: 2) { go() }                   # error: f takes no trailing lambda; write f(fn(): go(), 2)
  ```
- `retry` takes its callback last and `reduce` its initial value before its callback, as Kotlin's
  `fold` and Swift's `reduce` do; each keeps one signature.

### 4. The short form: a deferred call

- **`g f(args)`** is `g { f(args) }`: one call written after `g` on its line, all of it later. Its
  callee is a camelCase name or path (`user.save(order)`, `repo?.save(x)`), called with
  parentheses, a trailing lambda or both: `hold onExit { … }` and `hold start { … }` are one call
  each, their block being their own lambda. Its receiver and parenthesized arguments contain no
  call, `await` or `?`: names, fields, indexes, literals, operators, `&` arguments and lambdas.
  Anything more takes braces.

  ```ista
  spawn purchase(req)                # purchase(req) in the new instance (§17.1)
  onExit log("bye " + name)          # reads name when the block ends
  xs.map double(it)                  # `it` as in a block
  retry f(g())                       # error: a call inside; write retry { f(g()) },
                                     #   or const v = g() first to compute it now
  retry load(id).process()           # error: write retry { load(id).process() }
  ```
  Go's `defer f(g())` runs `g` now; refusing the nested call keeps a Go reader from guessing
  wrong. A `?` or `await` with no braces around it would belong to a lambda nobody sees.
- **Nesting** reads from the right: `hold onExit cleanup()` is `hold { onExit { cleanup() } }`,
  a deferred call counting as one call.
- **Precedence** is prefix `await`'s (§10.3): `await retry fetch(id)` is `await (retry fetch(id))`.
- **A missing comma.** `[a b(c)]` reads as a deferred call; where `a` takes no lambda, the error
  points at the comma likely missing after it. `[a b]` and `[a 1]` are plain missing commas.
- **`spawn`, `runtime.delegate`, `rt.call` and `runtime.run`** follow (§14, §17.1):
  `await runtime.delegate fetch(x)` reads `x` inside the job, after the commit. Their lambdas must
  be sendable (§7.4), which a `let`'s shared cell isn't, so a `let` is put in a `const` first, and
  the error says so.

### 5. Parsing

- **A `{` on its line right after a camelCase name or member, its type arguments, or a call,
  opens a trailing lambda;** after a PascalCase name it is a struct literal (§5.2). The last
  segment decides, whatever comes before it: `math.Point{…}` builds a struct, while
  `xs.map { … }.filter { … }`, `getUsers().map { … }` and `opt?.map { … }` pass lambdas. Casing is
  enforced (§5.2), so the text alone decides.
- **A call's result takes a trailing lambda too:** after a call that already has one, a `{` calls
  its result, `g { a } { b }` being `(g { a }) { b }`, for a `g` giving a function.
- **A `fn` right after one of these, on its line, opens a declared trailing lambda.**
- **A head reads one expression, then its `:`.** After `if`, `elif`, `while`, `for` and `match`,
  an expression with no `:` after it is an error; where that expression ends in a trailing lambda,
  the message says that a condition ends with `:`, the habit Go, Rust and Swift bring.

  ```ista
  if xs.any {                        # a trailing lambda inside the condition, over lines
      it > 0
  }: go()

  if ready {                         # error: a condition ends with `:`
      go()
  }
  ```
- `retry:` followed by an indented block is an error suggesting `retry { … }`.

## What changes in behaviour

| Code | Today | Proposed |
| --- | --- | --- |
| `retry { save(order) }` | error 5012: `retry` is not a struct | a trailing lambda |
| `retry { save(order)?; ship(order) }` | error | `retry` gets the `Err` and tries again |
| `retry { return 1 }` | error | still an error: no `return` in a block |
| `retry(5) { save(order) }` | error | `attempt` the block, `times` 5 |
| `fn f(cb: fn(), y: Int)` then `f(y: 2) { go() }` | error | still an error: `f`'s last parameter isn't a function |
| `retry fetch(id)`, `id` a `let` | `id` read now | `id` read at each attempt |
| `retry load(id).process()` | `load(id)` now, `process()` later | error: write braces |
| `spawn charge(load(id))` | `load(id)` now | error: braces, or a `const` first |
| `retry f(load()?)`, `retry f(await x)` | `load()?` and `await x` now | error: write braces |
| `retry push(&xs, 1)` | error 5643 | compiles, as `fn(): push(&xs, 1)` does |
| `let n = 1` then `spawn work(n)` | copies `n` | error: a `let` can't be sent; put it in a `const` first |
| `hold onExit { if not shipped: release(item) }` | error | reads `shipped` when the holder is released |
| `hold start { await a() ⏎ await b() }` | error | runs concurrently, cancelled when `hold` is released |
| `xs.map { it * 2 }` | error | the doubled items |
| `xs.map double(it)` | error | the items through `double` |
| `xs.reduce(0) fn(acc, x): acc + x` | error | the sum |
| `xs.reduce(0) { it * 2 }` | error | error: `reduce`'s callback takes two, so the block has no `it`; write `fn(…)` |
| `let it = 5` then `xs.map { it * 2 }` | error | error: `it` would hide the variable |
| `xss.map { it.map { it * 2 } }` | error | error at the inner `it` |
| `if ready { go() }` | error 5012: `ready` is not a struct | error: a condition ends with `:` |
| `if xs.any { it > 0 }: go()` | error | `go()` when an item is positive |
| `retry:` then an indented block | error 2130: a label stands only before a loop | error suggesting `retry { … }` |

## What changes in power

**Gained.** Callbacks written as Kotlin and Swift write them; deferred calls behaving as the
lambdas they are; a block form for cleanup, retries, holders and tests.

**Not gained.**
- Parameters named by the callee: a block knows only `it`; more take `fn(…)`.
- Named tuples, and names in function types: nothing here needs them.

**Lost.** These change the meaning of code that compiles today (greenfield: no compatibility is
kept): a deferred call's arguments are read when it runs, not when it is written, and one with a
nested call, `await` or `?` stops compiling. A `spawn` reading a `let` stops compiling, and so does
a `return` in a deferred call.

## Spec changes

- **§6.5.** Rewritten: trailing lambdas, `it` and its hiding error, the declared form, the
  parameter a trailing lambda fills, the short form with its one call, the parsing rules.
- **§6.4.** Lambdas point to §6.5 for the trailing forms.
- **§6.2.** A callable struct takes a trailing lambda.
- **§6.1.** Parameters with defaults and an array rest may come before a function-typed last
  parameter, and only before it.
  A call made later, a deferred or spawned one, reads its arguments when it runs.
- **§19.** `retry` takes its callback last; `reduce` its initial value before its callback.
- **§3.3.** A `{` after a camelCase name opens a trailing lambda (the bracket table).
- **§10.1.** A trailing lambda's one-line body needs no `;`.
- **§11.1.** A head missing its `:` after a trailing lambda: the message.
- **§7.4, §14, §17.1.** A `let` sent through `spawn` and its kin: the error and the `const` copy;
  `spawn`'s and `delegate`'s deferred calls read their arguments in the new instance or the job.
- **Cheat sheet:** trailing lambdas.

## Implementation notes

1. **Deferred calls** are desugared in the checker (`checker/desugaring/deferred-calls.ts`) to
   `Call.given` and a lambda over hoisted constants. That desugaring is deleted: the
   parser builds the trailing lambda, and the checker binds it as an argument. Lambdas already share captured `let`s through cells, and a durable `retry`
   runs with them.
   - A deferred lambda doesn't become async on `await` today (5022).
   - `ReturnScope` (`closures/returns.ts`) refuses `return` and `?` in bodies that aren't
     functions; a trailing block is a function that refuses `return` only.
2. **The parser:** a `{` or `fn` after a call's head, the short form's one-call check with its
   suggestion, the message for a head missing its `:`, `retry:`. The formatter and the editor
   follow.
3. **`it`** is the parameter of a lambda whose arity waits on its expected type, as an untyped
   lambda's parameter types do (§6.4). The hiding check reads the scope chain at each use.
4. **Which parameter:** the checker binds a trailing lambda as the argument for each candidate's
   last parameter (the last positional argument of a function value); later phases read it through
   the binding like any argument. The declaration check lets defaults and an array rest precede a
   function-typed last parameter. `retry` and `reduce` reorder.
5. **Migration.** About 73 `spawn` deferred calls in `.ista` files, more in TS tests, and the
   `retry` and `delegate` ones: one with a nested call gets braces or a `const` first, by whether
   computing it later changes anything; a `let` it sends gets a `const` copy. A captured `let`
   refused as unsendable gets its own diagnostic with the `const` hint (today it falls to 5001's
   generic mismatch). A `let` a deferred call reads in durable code is now a cell; no golden or
   snapshot pins frame layout. Tests passing `fn(): { … }` as their last argument may move to
   blocks.
6. **Tests** (fast-check, beside the code): `g { e }` runs as `g(fn(): e)`; the short form runs as
   its braced form; the filled parameter for every mix of named, positional and trailing; every
   row of the behaviour table.

## Decisions (the human's)

1. **Deferred calls are lambdas,** and every part of one runs later (proposal 6's T18 and its
   decisions 13, 20 and 21). A `let` is shared and assignable, so cleanup reads variables when it
   runs; a `const` is copied; no eager-capture syntax, since a `const` declared just before does it.
2. **`{` opens the block,** after a camelCase name only, struct literals keeping PascalCase; no `()`
   is required before it.
3. **A `&` argument compiles inside,** as a lambda allows it.
4. **No `return` in a block; `?` returns from it** (2026-11-24), as in any lambda, so `retry`'s
   `Result` callbacks read naturally.
5. **`it` for a single parameter,** an error where it would hide an outer name; a block with
   none or several binds no `it`, which then means the outer one, as in Kotlin; no parameter names
   taken from the callee's type, so no named tuples and no names in function types (2026-11-24).
6. **Declared parameters take the language's lambda after the call,** `g fn(x): …`, with at least
   one parameter (2026-11-24). No hint for Kotlin's `{ x -> … }`: `->` is handle access.
7. **A trailing lambda is the argument for the function's last parameter,** which must be
   function-typed, as in Kotlin (2026-11-24); defaults and a rest may precede it. `retry` takes its
   callback last, `reduce` its initial value first, each with one signature.
8. **The short form is one call, with no call, `await` or `?` inside** (2026-11-24); anything more
   takes braces.
9. **A head reads one expression, then its `:`;** the message names the habit when the expression
   ends in a trailing lambda (2026-11-24).
10. **Split out of proposal 6** (2026-11-20), so its design and plan stand on their own.
