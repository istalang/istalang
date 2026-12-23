---
description: which rules of spec chapter 6 (functions, overloads, closures, trailing lambdas) the docs outline lacks or gets wrong, with the sentences to add; read before changing the outline's pages on functions
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, review]
---

# Spec coverage: 06-functions

A second opinion, to be judged by the outline's owner. "Probed" means compiled, and run where a result is given.

| Spec | Rule | Verdict | Outline page · section | Weight |
| --- | --- | --- | --- | --- |
| 6.1 | A body's last value or `return` is the result; the type may be left out | covered | functions · What a function gives back | |
| 6.1 | `async fn f() -> T`: the head writes what `await` gives, not the future | thin | functions · Async functions | should |
| 6.1 | An async call starts at once, up to its first `await` | covered | awaiting · An async call starts at once | |
| 6.1 | A future must be used | covered | futures · It must be used | |
| 6.1 | A block's end lets go of what its variables hold | covered | disposal · Who holds a value | |
| 6.1 | `extern fn` has no body | covered | externs · A function the host provides | |
| 6.1 | Parameters can't be changed | covered | functions · Parameters don't change | |
| 6.1 | `mut`: the callee's own copy | covered | parameter-words · `mut` | |
| 6.1 | `esc`: what counts as keeping (an inbox, a `&` parameter, a callee that keeps) and which values need it | thin | parameter-words · `esc` | must |
| 6.1 | Text, numbers and handles take no word | wrong | parameter-words · Example: `keep(log, esc line)` is refused when `line` is a text (5185, probed) | must |
| 6.1 | A function kept, captured by what is returned, or returned needs `esc` | covered | parameter-words · `esc` | |
| 6.1 | A word that serves nothing is a warning | covered | parameter-words · What the compiler tells you | |
| 6.1 | `mut esc` order; one set of words for a whole pattern; none on a rest | missing | parameter-words | skip |
| 6.1 | `confined` | covered | parameter-words · `confined` | |
| 6.1 | A `confined` requirement needs a `confined` function | missing | parameter-words | skip |
| 6.1 | How a body's summary is made; what a native claims | not for users | how the compiler checks | |
| 6.1 | A parameter needs a type or a default | covered | type-inference · What you write and what is found | |
| 6.1 | A parameter may be a pattern: a tuple | covered | destructuring · In a loop and in a parameter | |
| 6.1 | `Order{id, total}` as a parameter takes no annotation; `as order` names the whole | thin | destructuring · In a loop and in a parameter | should |
| 6.1 | A pattern parameter can't be given by name | covered | destructuring · In a loop and in a parameter | |
| 6.1 | A pattern that can fail is refused | covered | destructuring · Only what can't fail | |
| 6.1 | No pattern for `&`, rest, extern or trait parameters | missing | destructuring | skip |
| 6.1 | Defaults: at each call, may use earlier parameters | covered | functions · Defaults | |
| 6.1 | Defaults come after the others, but a function may follow them | wrong | functions · Defaults ("they come last") | should |
| 6.1 | A default can't `await`, `return`, use `?` or call its own function; none on `&` | missing | functions · Defaults | skip |
| 6.1 | Arguments by position, then by name, in any order | covered | functions · Arguments by position or by name | |
| 6.1 | Naming `self:` is an error | missing | methods | skip |
| 6.1 | Arguments run in the order written | covered | functions · Arguments by position or by name | |
| 6.1 | A call inside a lambda reads its arguments when it runs | covered | trailing-lambdas · One call, later | |
| 6.1 | Rest parameter, spread | covered | functions · Any number of arguments | |
| 6.1 | With a default before the rest: single arguments fill the default first, a spread doesn't; by name the rest takes a list | thin | functions · Any number of arguments | must |
| 6.1 | A function value knows no names and no defaults | missing | closures · Passing a named function | should |
| 6.1 | `using { … }` read by name, never changed | covered | context-parameters · Asking for something from around you | |
| 6.1 | `using` with a shape or a type parameter; `as c` | missing | context-parameters | skip |
| 6.1 | `Using{…}` provides; the nearest wins | covered | context-parameters · Providing it | |
| 6.1 | A lambda is provided for where it is written, a local `fn` where it is called | missing | context-parameters | skip |
| 6.1 | Passing a context whole, `f(...s)` | missing | context-parameters | skip |
| 6.1 | Contexts are inferred; a written clause pins them | covered | context-parameters · Leaving `using` out | |
| 6.1 | Nothing is inferred through a function value: who takes such a function provides its context | thin | context-parameters · In a function's type | should |
| 6.1 | A function that needs a context fits only a type that gives it, so `xs.map(price)` is refused | missing | context-parameters · In a function's type | should |
| 6.1 | Not provided: an error, or `none` for an optional | covered | context-parameters · When nobody provides it | |
| 6.1 | `main` and suites take none | covered | context-parameters · Must warn | |
| 6.1 | A host can't start a function whose context has a required field | missing | context-parameters · Must warn | should |
| 6.1 | One hidden parameter; its cost | not for users | how it is compiled | |
| 6.1 | `__caller`; `none` through a function value | covered | context-parameters · Who called this function | |
| 6.1 | A caller's key: the function, not the line; a rename changes it; two identical lambdas have none | missing | context-parameters · Who called this function | should |
| 6.2 | A method is a function with `self`; both ways to call it | covered | methods · A function whose first parameter is `self` | |
| 6.2 | `self: &T`, no `&` at the call | covered | methods · A method that changes its value | |
| 6.2 | A struct called like a function, `op_call` | covered | operator-functions · Calling a value | |
| 6.2 | `Panel{…} { … }`: such a value takes a trailing block | missing | operator-functions · Calling a value | should |
| 6.2 | `op_call`'s inference and passing rules | not for users | overload mechanics | |
| 6.2 | Static functions, `Cart.empty()` | covered | methods · Functions of the type itself | |
| 6.2 | `T.zero()` in generic code | covered | traits · Functions without a value | |
| 6.2 | A host starts a static one by `/pkg/file.Type.name()` | thin | tools/runtime-api · A deployed program (names which starts and how named) | skip |
| 6.3 | Arguments choose, never the result | covered | overloads · The arguments choose | |
| 6.3 | Concrete over generic, fixed over rest, as it is over converted, narrow over wide | covered | overloads · The closest one wins | |
| 6.3 | A written whole number prefers `Int`, a fraction `Float` | missing | overloads | skip |
| 6.3 | A generic one whose condition fails isn't considered; ordering among generic ones; meets and differences; literals in tuples | not for users | tie-breaking, left out on purpose | |
| 6.3 | A name in the call rules out functions without it | covered | overloads · The arguments choose | |
| 6.3 | A union needs one function for the whole | covered | overloads · A union needs a function for the whole | |
| 6.3 | Two that clash | covered | overloads · When two clash | |
| 6.3 | `f(self: S)` and `f(self: &S)` can't both exist | missing | overloads · When two clash | skip |
| 6.3, 5.5 | `@AliasFor` | covered | overloads · Another name for a function | |
| 6.4 | Function types, `fn(Int) -> Bool` | covered | closures · The type of a function | |
| 6.4 | `Fn<(A, B), R, M, S>` is the same type, written part by part; one parameter is `(A,)` | thin | packs · Keeping the function's mark; used on mark-parameters | should |
| 6.4 | Mark and sendability as sets; `Tethered`, `Disposing` | not for users | library internals; `sendable`, `inert` cover it | |
| 6.4 | Words in a function's type | covered | parameter-words · In a function's type | |
| 6.4 | A lambda takes its words from the type expected; one keeping a plain parameter writes `clone` | missing | parameter-words · In a function's type | should |
| 6.4 | `const` copied, `let` shared, loop variables fresh, no `&` | covered | closures · What it remembers | |
| 6.4 | A copied closure shares its variables | missing | closures · What it remembers | skip |
| 6.4 | Lambda forms, several statements in braces | covered | closures · Writing one in place | |
| 6.4 | A lambda's parameters may be patterns, `fn((k, v)): …` | missing | closures · Writing one in place | should |
| 6.4 | With no type expected, a lambda's parameters need types | thin | closures · Writing one in place | must |
| 6.4 | A named lambda calls itself | covered | closures · One that calls itself | |
| 6.4 | A local `fn` is seen after its line | covered | functions · Functions inside functions | |
| 6.4 | A lambda or local `fn` has no type parameters, defaults or rest | missing | functions · Functions inside functions | should |
| 6.4 | `return` leaves the lambda; a lambda needs `async` to wait | covered | closures · Writing one in place | |
| 6.4 | A lambda's mark comes from where it stands | covered | marks · Lambdas get theirs from where they stand | |
| 6.4 | A function type with `async` needs `ista` or `live` | thin | closures · The type of a function (shown, not said) | should |
| 6.4 | A plain function fits an async type | covered | closures · The type of a function | |
| 6.4 | Parameters and results vary | covered | variance · Functions and traits follow the same rule | |
| 6.4 | A `Future<Never>` is a future of every value; followed futures | not for users | conversion mechanics | |
| 6.4 | Functions and variants as values; not methods | covered | closures · Passing a named function; enums · A variant is a function | |
| 6.4 | Overloaded and generic names as values | covered | closures · Passing a named function | |
| 6.4 | A function with defaults fits a shorter function type | missing | closures · Passing a named function | should |
| 6.4 | A function in a field is called with a dot | covered | closures · The type of a function | |
| 6.4 | A field and a method of one name clash; `(x.f)()` | missing | closures | skip |
| 6.4 | Equality of functions | missing | closures | skip |
| 6.4 | `sendable fn` | covered | sendable-values · Functions that can be sent | |
| 6.4 | No function goes to the host | covered | json-values · What has no JSON | |
| 6.4 | `inert fn` | covered | sendable-values · Values that need no cleanup | |
| 6.4 | Keeping an argument's sendability | covered | packs · Keeping the function's mark | |
| 6.5 | Block, declared and short form | covered | trailing-lambdas · first three sections | |
| 6.5 | A block shares a `let`, read when it runs | covered | trailing-lambdas · One call, later | |
| 6.5 | `return` refused, `?` leaves the block, `break` can't, `await` makes it async | covered | trailing-lambdas · What a block can't do | |
| 6.5 | The declared form may `return` | missing | trailing-lambdas · What a block can't do | should |
| 6.5 | `it` where one value is given | covered | trailing-lambdas · The last argument as a block | |
| 6.5 | In a block given none or several, `it` keeps the outer block's meaning | wrong | trailing-lambdas · The last argument as a block ("there is no `it`") | should |
| 6.5 | A second `it` inside is refused | covered | trailing-lambdas · The last argument as a block | |
| 6.5 | Writing a function that takes a block: the function parameter stands last, not optional; options before it | missing | trailing-lambdas | should |
| 6.5 | Overloads with callbacks of different sizes need `fn(…)` | missing | trailing-lambdas | skip |
| 6.5 | The short form's arguments hold no call | covered | trailing-lambdas · A call inside takes braces | |
| 6.5 | Nor an `await`, a `?` or a variant's call; nothing follows it | thin | trailing-lambdas · A call inside takes braces | should |
| 6.5 | `hold onExit f()` nests; `await g f()` | covered | cleanup · Keeping many things until later; jobs · Hand it over, then wait | |
| 6.5 | Where a `{` opens a block; missing commas; `retry:`; `if x {` | not for users | parsing, and the messages say it | |
| 6.5 | Those that send their block to another instance need sendable values | covered | sendable-values · Functions that can be sent | |

## Gaps

The examples use the shop's declarations and were compiled together, but where one is said to be refused.

### Must

**reference/parameter-words · Example** (wrong). `keep(log, esc line)` gives error 5185 for a text `line`. Replace the second half with:
> and `addOrder(day: &Array<Order>, esc order: Order)`, which puts the order it gets into the day's list.

**reference/parameter-words · `esc`: the function keeps the argument**. Replace "it goes into something that lives on, such as a shared struct" with:
> it goes into something that lives on: an inbox, a shared struct, a `&` parameter, or another function's `esc`. Asked only of a value that holds a list, a map, an `any(…)` or a value of a type parameter: an `Order` with its items needs it, an `Item` of a name and a price doesn't. So a function that sends an order to an inbox writes it.

```ista
ista const orders = Inbox.create<Order>()
ista fn submit(esc order: Order): orders.send(order)
```

Without `esc` this is error 5180. It meets everyone who puts the shop's own `Order` in an inbox.

**reference/functions · Any number of arguments**. The page's example has a default and a list of discounts, which meet here. Add:
> The list comes after the parameters with defaults. Single arguments fill those first, a spread goes only into the list; by name, the list is given whole.

```ista
fn price(amount: Int, count: Int = 1, ...discounts: Array<Int>) -> Int: …
price(100, 5, 10)                        # count is 5, discounts [10]
price(100, ...given)                     # count is 1, discounts all of given
price(100, count: 3, discounts: given)   # after a name, no `...given`
```

Probed by running the first two; `price(100, count: 3, ...given)` is error 2050.

**reference/closures · Writing one in place**. After "parameter types are left out where a function type is expected" add:
> A lambda put in a constant has nothing to take them from, so there they are written: `const double = fn(x: Int): x * 2`; `fn x: x * 2` alone is an error.

### Should

**reference/functions · Defaults** (wrong). Replace "they come last" with:
> they come after the others; only a function may follow them, so that it can be given as a block: `fn attempt(times: Int = 3, work: fn() -> Int)`, called `attempt { … }` or `attempt(5) { … }`; link to trailing-lambdas.

**reference/functions · Async functions**. Add:
> The head names what `await` gives, `-> String`, not the future.

**reference/functions · Functions inside functions**. Add:
> A local `fn` or a lambda has no type parameters, no defaults and no `...` list of arguments: for these, declare the function at the top level.

**reference/destructuring · In a loop and in a parameter**. Add:
> A pattern that names its type needs no annotation: `fn total(Order{items, total}) -> Int`; `Order{total} as order` keeps the whole as well, and `order` is then its name in a call. A lambda's parameter the same: `fn((product, count)): …`.

**reference/closures · Writing one in place**. Add a row to the table:
> `fn((product, count)): …` for one value taken apart, as in `stock.entries().map fn((product, count)): …`; the inner parentheses are the tuple's.

**reference/closures · Passing a named function**. Add:
> A function kept in a variable takes its arguments by position and all of them: names and defaults belong to the declaration. With `fn total(price: Int, count: Int = 1)` and `const f = total`, `f(3)` and `f(price: 3, count: 2)` are errors. Where a function of fewer parameters is asked, the defaults are filled in: `prices.map(total)`.

**reference/closures · The type of a function**. Add:
> An `async fn` in a type always says `ista` or `live`; without either it is an error.

**reference/trailing-lambdas · The last argument as a block** (wrong for a block inside another). Replace "With none or several values there is no `it`." with:
> A block given none or several values has no `it` of its own; inside another block, `it` is then still the outer one's: `orders.map { attempt { it.total } }`.

In the same section add:
> To write such a function, put the function parameter last, options with defaults before it. An optional function there takes no block.

**reference/trailing-lambdas · What a block can't do**. Add:
> To leave early, write the form with parameters, where `return` gives that turn's value.

```ista
orders.map fn(order): {
  if order.total == 0: return "free"
  order.id
}
```

**reference/trailing-lambdas · A call inside takes braces**. Add:
> The same for a `?`, an `await` and a variant with fields such as `Ok(x)` among the arguments, and for anything after the call: `retry load(id).total`.

**reference/context-parameters · In a function's type**. Add:
> The function that is given such a block provides the value, since nothing is taken on through a function value. A function that needs a value can't be passed where the type gives none: `xs.map(price)` is refused; write `xs.map { price(it) }`.

```ista
fn receipt(line: fn() using { currency: String } -> String) -> String:
  Using{currency: "EUR"} { line() }
fn shown() -> String: receipt { price(3) }
```

**reference/context-parameters · Must warn**. Extend the sentence:
> `main`, test suites and functions that your host starts can't have one, unless its field is optional. For the last there is no error where it is declared: a build simply doesn't offer the function ("has no function a host may start named …").

**reference/context-parameters · Who called this function**. Add:
> It is a key that stands for the calling function, not for the line: it stays the same when code moves, and changes when the function is renamed or takes other parameters. Two calls in one function give the same key.

**reference/operator-functions · Calling a value**. Add:
> It takes a block as a function does: `Panel{title: "Leave"} { … }`, with `fn op_call(self: Panel, body: fn() -> String) -> String`.

**reference/parameter-words · In a function's type**. Add:
> A lambda takes its words from the type it is given to, so `fn(sum, x): { sum.push(x); sum }` may change `sum` where that type says `mut`. Where the type has no `esc`, a lambda that keeps its value writes the copy: `orders.map(fn(o): day->value.push(clone(o)))`.

**reference/packs · Keeping the function's mark** (first use; mark-parameters relies on it). Add:
> `fn(Int, String) -> Bool` is short for `Fn<(Int, String), Bool>`: the parameters as a tuple, `(Int,)` for one and `()` for none, then the result, the mark and whether it can be sent. The long form is written only to name one of the last two.

## Root causes

- **Exceptions are cut before their common trigger is checked.** "They come last", "there is no `it`" and the `esc line` example each hold for the simple case and fail in one the outline itself uses (blocks after options, blocks in blocks, a text argument). Compiling each `Example` line would have found all three.
- **Pages are told from the caller's side.** Several gaps are what the *author* of a function needs: where a block parameter stands, what `esc` is asked for, who provides a context.
