---
description: trailing lambdas — the block form g { … } and its `it`, the declared form g fn(x): …, the short form g f(args) (one call, all of it later), which parameter a trailing lambda fills, and how a `{` after a name is parsed; read before changing trailing lambdas, their short form, callable structs or their syntax
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-25
last_updated: 2026-12-25
tags: [language, spec]
---

# 6.5 Trailing lambdas

A lambda written on its line after a function's name or call is an argument of that call, as Kotlin's trailing lambda and Swift's trailing closure are. It has three forms: a block, `g { … }`; a declared lambda, `g fn(x): …`; and the short form, `g f(args)`, which is `g { f(args) }`, the call deferred as Go's `defer` defers one. Each runs when `g` calls it.

```ista statements
retry { save(order)?; ship(order) }        # a block retry calls, at once and again on failure
retry(5) save(order)                       # the short form: one call, all of it later
xs.map { it * 2 }                          # `it` is the single parameter
xs.reduce(0) fn(acc, x): acc + x           # parameters declared: a lambda (§6.4)
hold onExit { if not shipped: release(item) }    # reads shipped when the holder is released
test("parses", setup) { check(it.parse()) }      # `it` is what setup gives
```

- **It is a lambda** (§6.4): a captured `let` is shared, read when the lambda runs and assignable inside, its changes seen on both sides, and a `const` is copied, so a value is kept as it is now by putting it in a `const` first. Its mark, sendability and kind of future are a lambda's, given by the parameter it fills.
- **A block** is a lambda's body. Inside, a lambda's rules hold but one: `return` is a compile error, so nothing written in a block reads as leaving the code around it. `?` returns from the lambda, as in any lambda, so `retry { save(order)?; ship(order) }` gives `retry` the `Err`. An `await` in it makes it async, of the kind its parameter takes; `break` and `continue` can't leave it, and a `&` argument compiles. Its braces are the lambda's, not a block expression's, so one line needs no `;` (§10.1): `xs.map { it * 2 }`.
- **Callable structs** take one as a call does: `handler { … }` gives the selected `op_call` its lambda (§6.2).

**`it`.** A block declares no parameters. Where the function type it is expected as takes exactly one, that parameter is `it`: `xs.map { it * 2 }`. Where it takes none or several, the block binds no `it`, so `it` means what it means outside, as in Kotlin: `bus.subscribe { await retry save(it) }` saves each message. With no `it` outside either, a use is a compile error saying how many parameters the callee passes and suggesting `fn(…)`. It is a variable as any other, so one holding a function is called as one is: `makers.map { it() }`. A block may ignore its parameters: `button.onClick { count += 1 }`. No parameter names come from the callee's type.

- **`it` hides nothing.** Where a block binds `it`, a use of `it` while a name `it` is reachable from outside (a local, a parameter, an enclosing block's `it`, a module's declaration, an import or the prelude's) is a compile error at the use. An `it` the block never uses is no error.

```ista statements
let it = 5
xs.map { it * 2 }                  # error: `it` would hide the variable
xss.map { it.map { it * 2 } }      # error at the inner `it`: write it.map(fn(y): y * 2)
bus.subscribe { await retry { save(it) } }   # retry's block binds no `it`: each message saved
```

**Declared parameters** take a lambda (§6.4), written after the call on its line: `xs.reduce(0) fn(acc, x): acc + x`, `pairs.map fn((k, v)): k`, `xs.filter fn x: x > 0`. Several statements go in a block, `fn(x): { … }`, as any lambda's do. This form declares at least one parameter; a lambda taking none is a block, so each case has one spelling. It is a lambda in full: `return` returns from it.

**Overloads** are chosen by the other arguments first, as for a lambda with untyped parameters. Where the overloads left take callbacks of different arities, a block is a compile error asking for `fn(…)`.

**Which parameter it fills.** A trailing lambda is the argument for the function's last parameter, as in Kotlin, and that parameter must be function-typed: its type, through aliases, is a function type, which an optional function or a type parameter isn't. The arguments in parentheses fill the others as in any call (§6.1). One rule holds for every form. Through a declaration, the lambda is that parameter's named argument, so the call is checked as `g(args, cb: lambda)`; through a function value, it is the last positional argument. A function whose last parameter is a rest, a pack or not function-typed takes no trailing lambda.

- **Defaults and a rest before it.** Parameters with defaults and an array's rest may come before a function-typed last parameter (§6.1), so a callback with options stays last. Positional arguments fill parameters in order, a rest taking the remaining ones, and a parameter after them is given by name.

```ista statements
# retry(times: Int = 3, backoff: Duration = 1s, attempt: Fn<(), Future<Result<T, E>, K>, K>)
retry { save(order) }              # attempt is the block, times and backoff their defaults
retry(5) { save(order) }           # times is 5
retry(backoff: 2s) save(order)     # the short form, by the same rule

# reduce(self: Array<T>, initial: A, f: Fn<(A, T), A, M>)
xs.reduce(0) fn(acc, x): acc + x   # initial is 0, f the lambda

fn log(level: String, ...parts: Array<String>, done: fn()): ...
log("info", "a", "b") { flush() }  # parts is ["a", "b"], done the block

fn f(cb: fn(), y: Int): ...        # f's last parameter isn't a function
f(y: 2) { go() }                   # error: f takes no trailing lambda; write f(fn(): go(), 2)
```

**The short form.** `g f(args)` is `g { f(args) }`: one call written after `g` on its line, all of it later. Its callee is a camelCase name or path, `user.save(order)` or `repo?.save(x)`, called with parentheses, a trailing lambda or both: `hold onExit { … }` and `hold start { … }` are one call each, their block being their own lambda. The operand ends at its call, so `retry f(x).y` and `retry f(x)[0]` take braces too. Its receiver and parenthesized arguments contain no call, `await` or `?`, a variant's or a conversion's call included (`Ok(x)`, `Float(n)`): names, fields, indexes, operators, `&` arguments, literals, struct and collection ones included, and lambdas, whose bodies are their own. Anything more takes braces.

```ista statements
spawn purchase(req)                # purchase(req) in the new instance (§17.1)
onExit log("bye " + name)          # reads name when the block ends (§16)
xs.map double(it)                  # `it` as in a block
retry { f(g()) }                   # a call inside takes braces: g() runs at each attempt,
const v = g()                      #   or a const first computes it now
retry f(v)
```

```ista fragment
retry f(g())                       # error: a call inside; write retry { f(g()) }
retry load(id).process()           # error: write retry { load(id).process() }
retry f(load()?)                   # error: the `?` would return from a lambda nobody sees
```

- **Why one call.** Go's `defer f(g())` runs `g` now; refusing the nested call keeps a Go reader from guessing wrong. A `?` or an `await` with no braces around it would belong to a lambda nobody sees.
- **Nesting** reads from the right: `hold onExit cleanup()` is `hold { onExit { cleanup() } }`, a short form counting as one call.
- **Precedence** is prefix `await`'s (§10.3): `await retry fetch(id)` is `await (retry fetch(id))`, and `(g f()).x` needs its parentheses.
- **A missing comma.** `[a b(c)]` and `[Stat{…} b(c)]` read as short forms. Where the head takes no trailing lambda, the error points at the comma likely missing after it; `[a b]` and `[a 1]` are plain missing commas.
- **No call needs a keyword.** `spawn`, `onExit`, `runtime.delegate`, `rt.call` and `runtime.run` are functions called this way (§14, §16, §17.1): `await runtime.delegate fetch(x)` reads `x` inside the job, after the commit. Those sending their lambda to another instance or a job, all but `onExit`, take a sendable one (§7.4).

**Parsing.** The text alone decides, never what a name means.

- **A `{` opens a trailing lambda** on its line right after any postfix operand: a camelCase name or member, its type arguments, a call, an index, a struct literal, a parenthesized expression, a tuple element, a `!` or a `?`. The one exception is a PascalCase name or path, or its type arguments, after which a `{` builds a struct (§5.2). The last segment decides, whatever comes before it: `math.Point{…}` builds a struct, while `xs.map { … }.filter { … }`, `getUsers().map { … }` and `opt?.map { … }` pass lambdas. Casing is enforced (§5.2), so no name is both. A literal, a tagged template included, a lambda or an operator expression takes none.
- **A value's head calls the value,** as `head() { … }` would: `Panel{title: "Leave"} {[ … ]}` calls the struct's `op_call` (§6.2), `handlers[0] { … }` the function at the index, and after a call that already has a trailing lambda, `g { a } { b }` is `(g { a }) { b }`, for a `g` giving a function.
- **A `fn`** right after one of these, on its line, opens a declared trailing lambda, and a name the short form.
- **A head reads one expression, then its `:`.** After `if`, `elif`, `while`, `for` and `match`, an expression with no `:` after it is a compile error; where it ends in a trailing lambda, the message says that a condition ends with `:`, the habit Go, Rust and Swift bring (§11.1).
- **`retry:`** followed by an indented block is a compile error suggesting `retry { … }`.

```ista fragment
if xs.some {                       # a trailing lambda inside the condition, over lines
    it > 0
}: go()

if ready {                         # error: a condition ends with `:`
    go()
}
```
