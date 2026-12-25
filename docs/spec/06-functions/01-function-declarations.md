---
description: function heads, bodies and results, async functions, parameter immutability, parameter patterns, arguments, defaults, named and rest parameters, the `__caller` parameter and callers' keys; read before changing calls or parameters
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-25
tags: [language, spec]
---

# 6.1 Function declarations

A bodyless module function can name a single original function with `@AliasFor` (§5.5). Calls use the labels written on the alias and run the matching implementation.

```ista
fn total(items: Array<Int>) -> Int:                        # may not await
    …

ista async fn approve(req: PurchaseRequest) -> String:  # may await
    …

extern fn chargeCard(id: String, amount: Int) -> Result<String>  # implemented by the host
```

- A function's value is the value of its body's last expression, or the value given to `return`. Its return type may be omitted and is then inferred (§4.4).
- An `async fn` gives a future of its kind: `ista async fn f() -> T` gives `Future<T, Ista>`. Inside it, `return` and the body's value have type `T`, and `await` on the call yields that `T`. A head writing `-> Future<…>` writes what its call gives, of the head's kind.
- Calling an `async fn` starts the callee right away, inside the caller's segment (§14): the callee runs until its first `await`, which doesn't commit but hands the future back to the caller, and what the callee did so far commits or rolls back with the caller's segment. A future is a must-use value (§16), which catches a forgotten `await`; it can also be passed to `select`. A stored future keeps running until it finishes or is disposed (§16).
- When a block ends, including a function's body, it releases everything its variables hold, disposing whatever nothing else holds (§7.1, §16).
- `extern fn` declares a host function with a typed signature and no body (§17.2).
- **Parameters are immutable,** as if declared `const` (§7.1): a by-value parameter can't be reassigned, changed in part or passed by `&`, unless it writes `mut` (below). A reference parameter (`&T`, §7.3) changes, and what it changes is the caller's place.
- **Parameter words.** A by-value parameter may write two words before its name, in any order, which the formatter prints `mut esc`: `mut`, the callee may change its own value, and `esc`, it may keep the value after the call, beyond its result. A `mut` parameter is the callee's own copy, as a `let` it declares would be: its changes never reach the caller, and a closure capturing it shares it through a cell (§6.4). A `mut` or `esc` parameter holds its value: a caller passing a variable at its last use hands the value over (§16), so the callee changes it in place, where one still reading it keeps a holder of its own and the callee's change copies (§7.2). A destructured parameter writes one set of words before its pattern, `mut esc Point{x, y}`, for every name it binds. A `&` parameter takes no word, since it is the caller's place, nor does a rest parameter, so a function keeping its rest keeps a `clone` of it, unless the rest is a pack handed on only as one, spread into a call or passed to another pack, which carries each item's words (§8.1). A function's or a requirement's head may write `confined`, claiming its body writes no input but its parameters and their parts. `drop` (§16) releases a `mut` or `esc` parameter, which holds its value, never a plain one, whose value the call holds. A function type records the words (§6.4).
- **Which types take words.** A word says whether keeping or changing the argument may copy, so a primitive, a handle (a future among them), a struct's keys (`keyof(S)`), and an optional or a union of them take neither, and a function value takes `esc` alone, meaning it is called after the call, kept or returned. Every other value type takes both: structs, tuples, enums, arrays, maps, type parameters, `any`, and a union with a member of one of these, so a struct gaining a field changes no signature. A word on a type that takes none is an error.
- **Words checked against the body.** What a function does with each argument is the summary its body, and what it calls, add up to (proposal 25B, rule 5), so a parameter kept through a callee counts as kept by the caller passing it on:
  - a plain parameter the function keeps after the call, in a handle's state, a `&` parameter's place, a global or a captured cell, is an error offering `esc` or a `clone(x)` where it is kept; returning it is no keep. A closure captures a variable whole (§6.4), so one that only reads the parameter's fields keeps the parameter: where nothing else is read of it, and no field read is one a keep follows, the error also offers reading the fields first (`const id = order.id`), which the closure then captures in its place;
  - a plain parameter whose own value may be a function, a function value or a union with one among its members (`Int | inert fn() -> Int`, `T | inert fn() -> T`), kept, captured by a closure that is kept or returned, or returned where the result holds a closure whatever its type arguments (inside a tuple, array or struct too; a bare `T` holds none), is an error offering `esc f`, whatever its other members take; returning only what it is narrowed to besides its functions, where the result holds none, is no keep. A tuple, array or struct holding a function is a value like any other: returning it is no keep, and keeping it is the plain parameter's rule above, since its own value is no function;
  - an `esc` parameter never kept, and a `mut` one never changed nor handed to what changes it (a callee's `mut` parameter, or a variable written later), are warned of, unless the body `drop`s it;
  - a `confined` function writing an input other than its parameters and their parts (a global, a handle reached from no parameter, code it can't see) is an error naming what it writes.
  - a witness of a `confined` requirement is declared `confined` itself, as its words fit the requirement's: `confined` is a written claim, which no witness search infers, so a witness writing none is an error offering to write it; a call through `any(Trait)` to a `confined` requirement is confined.
  A value is kept where its own value goes: keeping a handle it holds, or an item read out of it, keeps neither it nor a copy of it (an item kept is §16's to check, a second holder), though an `esc` whose items are kept is no unneeded word. A native's words are its claims, which its callers trust: `push`'s `item` and a `Map`'s new key and value are `esc`. So are a function type's and a trait requirement's, whose code the function calling them doesn't see: a parameter handed to `wrap: fn(esc fn() -> T)` or to `x.linkSelf()` under `trait SelfLinker { fn linkSelf(esc self: Self) }` is kept, and writes `esc`. A value whose type holds nothing a write can copy by value (a struct of `Int`s, or of handles) is never found kept, so its `esc` stays as written; its `mut` is still warned of where the body never changes it.
- **Parameter types.** A declared function's parameter has a type: written after `:`, named by its pattern (below), or taken from its default. A parameter with none of these is a compile error.

**Parameter patterns.** A parameter may be a declaration target (§4.5) in place of its name: a pattern that can't fail, which takes its argument apart when the body is entered.

```ista
from '/std/math' import * as math

type Point = { x: Float, y: Float }
type Rect = { w: Int, h: Int }

fn norm(Point{x, y}) -> Float: math.sqrt(x * x + y * y)
fn area(struct{w, h}: Rect) -> Int: w * h
fn sum((a, b): (Int, Int)) -> Int: a + b
fn moved({x, y} as start: Point, dx: Float = x) -> Point: Point{x: start.x + dx, y}
```

- **Its names.** They are bound in the body and are immutable, like any parameter. The argument converts into the parameter's type first (§4.1), so every part is there, and each name holds a copy of its part, as a destructuring `const`'s does (§4.5). A pattern that can fail (§11.3) is a compile error: `fn f(Ok(value): Result<Int>)`.
- **Its type.** A pattern naming its type, `Point{x, y}` or `Pair<Int, String>{first, second}`, takes no annotation: one beside it would write the type twice. A generic type named without its type arguments is an error, as a missing annotation is. A `struct{…}` or tuple pattern names none, so it is annotated or takes its type from its default, as a name does. In a parameter, `{…}` is short for `struct{…}`, in its pattern and every pattern nested in it, since a `{` there can only be a pattern.
- **Its name.** A destructured parameter has no name, so a call gives it by position only. `Pattern as name` names the whole as well, bound beside the parts; that name is the parameter's, for named arguments, and `as self` makes the function a method (§6.2).
- **Where not.** A pattern binds values, while a reference passes a place, so a `&` parameter is a name; so is a rest parameter or a pack. An extern function and a trait's requirement have no body of their own to bind a pattern's names in, so theirs are names too. Clashes and overloads compare parameter types only (§6.3): `fn f(Point{x, y})` and `fn f(p: Point)` clash.

```ista statements
fn retry(times: Int = 3, backoff: Duration = 1s): ...
retry()                      # retry(3, 1s)
retry(5)                     # retry(5, 1s)
retry(backoff: 2s)           # retry(3, 2s)

fn log(level: String, ...parts: Array<String>): ...
log("info", "a", "b")        # log("info", ["a", "b"])
log("info", "a", ...more)    # parts is "a" followed by the elements of more
log(level: "info", parts: more)
```

**Arguments.** A call fills its function's parameters as a struct literal fills fields (§5.2): by position, then by name, and each parameter it leaves out takes its default. A variant's call fills the variant's fields the same way, its fields being its parameters, defaults and a rest included (§5.3). A call broken over lines needs no `,` between its arguments (§2.1).

- **Defaults.** Parameters with defaults come after the others, but for a function-typed last parameter, which may follow them so a trailing lambda fills it (§6.5). Defaults are part of the function, as in JavaScript and Kotlin: a default is an expression computed at the start of each call that leaves its parameter out, in the function's scope and before its body, never awaiting. It may use earlier parameters, as in `fn window(start: Int, end: Int = start + 10)`, the names an earlier parameter's pattern binds among them: `fn window(Range{start}, first: Int = start ?? 0)`. It is a value, not part of the function's body, so neither `return` nor `?` can leave it. A panic in it names the function, at the default. Such a parameter may omit its type, which is inferred from the default: `fn retry(times = 3)`. A `&` parameter takes no default: a default is a value, while `&` passes the caller's place (§7.3). A struct's fields have defaults the same way (§5.2).
- **Named arguments.** `f(name: value)` gives the parameter of that name, so a call can leave out a default before one it gives: `retry(backoff: 2s)`. Named arguments follow the positional ones, in any order. A positional argument or a spread after a named one is a compile error, and so is a parameter given twice. A `&` parameter is named with its `&`: `f(target: &x)`. A destructured parameter is named only by its `as` name. A method takes its receiver before the dot in method notation (`t.format(value)`) or as its first positional argument in function notation (`strings.format(t, value)`). Naming the receiver with `self:` is a compile error (5118).
- **Order.** Arguments are evaluated in the order they are written; the call then starts, computing each default left out, in parameter order, so a default sees the parameters before it however they were given. A call made later, inside a lambda such as a trailing one or a spawned function (§6.5, §17.1), therefore reads its arguments and computes its defaults when it runs. A default that, while it computes, calls its own function or builds its own struct leaving a parameter or field to its default computes that default again before it ends: `retries: Int = Order{id: "x"}.retries` and `fn f(x: Int = f())` are compile errors, whether or not a condition would stop it. Only the calls a default makes itself count, never one inside a lambda it writes, called there or not.
- **Rest parameters** are sugar for an array. Written `...name: Array<T>`, it is the last parameter, or the last before a function-typed one (§6.5), and comes after any parameters with defaults; it collects the remaining positional arguments. `...xs` at a call spreads anything iterable into them, as in an array literal (§3.1), mixed freely with single arguments; a spread anywhere else is a compile error. Named, the rest parameter takes a whole array: `log(level: "info", parts: more)`. An extern function's rest parameter reaches its host as an array (§17.4). A rest parameter may instead be a pack, `...args: A`, which collects the arguments into a tuple and is always last (§8.1).
- **Function values.** Names and defaults aren't part of a function's type (§6.4), so a function value's call gives every argument by position, with no spread but a pack's (§8.1), `f(...args)` for `args: A`, as `logged` does, and a struct's filling its context (below).
- **Context parameters.** `using` after the parameter list names the context a function reads: braces of field types, `fn render() using{g: Graph, theme: Theme?} -> View`; a shape whose entries are types, `fn f() using Ctx` for `shape Ctx { g: Graph }`; or a type parameter meeting `{}`, `using S`. Anything else there is a compile error (5550, 5551). A lambda and a local function may write one, and so may a function type, `fn() using{g: Graph} -> R`, the order of its fields no part of the type. A lambda writing none, with `fn` or as a block (§6.5), takes the one of the function type it is expected as: `withGraph(fn(): render())` and `withGraph { render() }` alike, for `withGraph(body: fn() using{g: Graph} -> View)`. Braces bind each field in the body by its name, immutable as a parameter; `as c`, after any form, binds the whole instead, its fields read `c.g`, and a shape's or a type parameter's fields are reached only so. A function type binds no name (2146).
  - **Providing.** A call takes each field of its callee's context by name from the nearest function around it, as written, providing that name: one whose `using` clause names it, a lambda taking a clause of its expected type that does, or a block `Using{…}` gives, `Using{g: graph} { render() }`, whose fields are its literal's (§19.1). The nearest provider of a name shadows every outer one, a block inside `Using{a: x}` taking `a` past a nearer `Using{b: y}`; its value must be within the field's type (5554), never sought further out. A lambda's calls so take a field its own clause lacks from what encloses it, as they read any name; a named function's, a local one's too, take nothing past its context, which is the whole of what it is given, so a block around a local function's declaration provides it nothing, and one around a call of it does. A field nothing provides is `none` where its type admits it, else a compile error at the call naming it (5553).
  - **Passing one whole.** A call whose last argument but a trailing lambda spreads a struct, `f(...s)` or `body(...s)`, fills the context with it by name instead, a field `s` lacks `none` where its type admits it (5556): the one way to pass a context, and the only one where it is a type parameter's (5557). A struct spread is one of an anonymous struct, of a type parameter of known keys, or of a struct of fields spread from one (`Using<S>`); a declared struct of fields of its own, a `Range`, spreads its items as any iterable does, and a struct spread where no context takes it is a compile error (5121). So `Using`'s `op_call` passes its fields to its block.
  - **Inferring.** A function, a static, a method or a local function writing no clause takes the context its own body needs: each field a direct call in it, or in a lambda inside it, takes that nothing nearer in it provides, a `Using` block or a lambda's clause, at the type that call takes it; and, through each call to a function whose context is inferred too, the fields that one needs, as the call instantiates it, but those the call's nearer providers give. Functions calling one another take theirs together, and `__caller` stays each one's own. An exported function's is inferred alike: writing a clause, `using{}` for none, pins a function's context whole against what its body or its callees come to need, a field past it reported at the call (5553). One field needed as two types is a compile error at the function, naming both calls (5558). A call of a function by its name, a local one's too, is a direct call, parentheses around a function's name, bare or qualified, changing nothing: `(f)()` is `f()` and `(P.make)()` is `P.make()`, while `(x.f)()` calls what the field `f` of the value `x` holds, and type arguments written in them make a value, `(f<Int>)` (§6.4); one through any other function value is none, whatever context the value's type writes: inference never reaches through it, so what it takes is provided around it, by a clause, a `Using` block or a lambda's clause (5553 otherwise). A function named as a value has its inferred context in its type, which a call through the value takes where it is called, never through the function naming it (§6.4). So a function's context is decided by its body alone, never by how it is used: named as a value, it fits a function type that gives each field it takes (5560 otherwise), which bounds it and adds nothing to it. A lambda infers none: it takes the clause of the type it is expected as, and what that lacks from around it. An editor shows an inferred context in the function's signature.
  - **Fitting.** A function value fits a function type whose context gives each field it reads, within its type, or leaves out an optional one, which it then reads as `none`; so a function reading `{g}`, or none, fits `fn() using{g: G, x: X} -> R` (§6.4).
  - **Where none stands.** A clause is never an overload's difference (§6.3). An extern takes none, nor writes one (5552). `main` and a test suite, which the host calls, write none (5552) and take none but `__caller` and each optional field their bodies need, which the host gives as `none`: a field `none` can't stand for is a compile error at the call bringing it in (5552). No host starts a function whose context holds a field `none` can't stand for (§17.3).
  - **Its cost.** The context is one hidden parameter holding a struct, so adding or removing a field changes that one parameter's type, never another's position; each call to a function taking one builds the struct.
- **The caller.** A module's function, a static or a method whose body reads `__caller`, itself or in a lambda or a local function inside it, takes it from its context: its context holds the hidden entry `__caller: Caller?`, beside any its `using` clause writes, written by the compiler, never in the head; a clause naming a type parameter leaves no room for it (5555). A call fills it with the key of the function it is written in, a `Caller` (§19.1), where it knows its target: a direct call of the function, method or static, and a constrained call as each instantiation resolves it (§8.2). Every other call gives `none`: a call through a function value or a lambda, or on an `any` value, a host's start, and a call the runtime makes, as a native calling a closure or `dispose` (§16). A function's own `__caller` provides nothing to the calls it makes, so a value call inside a function reading `__caller` still gives `none`. A lambda or a local function takes no `__caller` of its own (§6.4): one it reads is its function's. No argument gives it, by position or by name, and its own function's defaults never see it. No code may declare `__caller` (4028), and reading it outside a module's function, as in a constant or a field's default, is a compile error (4029).
- **Callers' keys.** A key stands for its function across builds, never for where it is written: a function, static or method is keyed by its module's canonical name, its own and its parameters' types, so an edit elsewhere, a reformat or an overload added beside it leaves it alone, and renaming it or changing what it takes gives a new key. A lambda or a local function is keyed from the function holding it, by its type where no other one directly inside that function has the same type, else by its type and its code, as written but for spacing and comments, where none has both the same; one with neither apart has no key, nor has any inside it, and a call from it to a function taking `__caller` passes nothing, warned (5190). So adding a lambda of the same type beside one moves it from its type's key to its code's. A top-level constant's initializer and a field's default call as their declarations. One call written once is one caller whatever runs it: each instantiation of a generic function, each pass of a field loop.

```ista
struct Graph { scale: Int }

fn draw(n: Int) using{ g: Graph, offset: Int? } -> Int: n * g.scale + (offset ?? 0)

fn page(ns: Array<Int>) using{ g: Graph } -> Array<Int>:
  ns.map(fn(n): draw(n))        # page's g; offset none, page's clause naming none

fn shown(ns: Array<Int>) -> Array<Int>:
  Using{g: Graph{scale: 2}, offset: 1} { page(ns) }   # the block's g reaches page
```

```ista
fn traced(message: String) -> String: message + " from " + (__caller?.toString() ?? "no caller")
fn counter() -> String: traced("count")   # counter's key, at every call
fn badge() -> String: traced("badge")     # badge's, another key

fn viaValue() -> String:
  const t = traced
  t("value")                              # through a value: "value from no caller"
```
