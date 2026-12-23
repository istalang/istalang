---
title: Functions and parameters
description: A function gives its last value. Parameters can have defaults, be named at the call, and collect the rest.
references:
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/05-declarations/05-annotations.md
  - docs/spec/06-functions/05-trailing-lambdas.md
---

```ista
fn price(amount: Int, count = 1, ...discounts: Array<Int>) -> Int:
  let total = amount * count
  for discount in discounts: total -= discount
  total                                  # the last value is what it gives

fn example() -> Array<Int>:
  [
    price(100)                           # 100
    price(100, 3)                        # 300
    price(100, 3, 20, 5)                 # 275
    price(count: 2, amount: 50)          # 100
  ]
```

## What it returns

The last expression of the body, or what `return` gives. The return type may be left out, unless the function calls itself.

A function with nothing to give returns `Unit`. On one line, the body follows the colon: `fn double(x: Int) -> Int: x * 2`.

## Parameters

- **They can't be changed.** To change a copy of your own, write `mut` before the name. To change the caller's variable, take a [reference](/reference/references/).
- **Each has a type,** or a default that gives it.
- **A default is worked out at each call** that leaves the argument out. It may use the parameters before it: `fn window(start: Int, end = start + 10)`. It can't `await`.
- **Defaults come last,** except before a final function parameter, so a [trailing lambda](/reference/trailing-lambdas/) still works.
- **`...name: Array<T>` takes the rest,** as an array.

A parameter can take its argument apart, with the pattern in place of the name:

```ista
struct Point { x: Int, y: Int }

fn area(struct{width, height}: { width: Int, height: Int }) -> Int: width * height
fn sum((a, b): (Int, Int)) -> Int: a + b
fn moved(Point{x, y} as start, by: Int) -> Point: Point{...start, x: x + by}
```

`as` names the whole value too. Without it, the argument can't be named at the call.

## Calling

- Arguments go by position first, then by name, in any order: `price(100, count: 3)`.
- `f(...xs)` spreads anything you can loop over into the rest parameter. By name, it takes the whole array: `discounts: [20, 5]`.
- A `&` parameter needs its `&`, also by name: `add(cart: &cart)`.
- Arguments are worked out in the order you write them, then the defaults.

## Async functions

`ista async fn` can wait. Calling it starts it at once, and gives a `Future`; `await` gives its value.

```ista
ista async fn remind(user: String, after: Duration) -> String:
  await time.delay(after)
  "reminded " + user

ista async fn both() -> String:
  const first = remind("Ada", 2h)        # running already
  const second = remind("Bob", 1h)
  (await first) + ", " + (await second)
```

A future nobody uses is an error, so you can't forget an `await`. When a block ends, its unfinished futures are cancelled. [Awaiting](/reference/awaiting/) has the rest, and [Marks](/reference/marks/) explains `ista` and `live`.

## Changing or keeping an argument

Two words before a parameter's name say what the function does with a value it was given. The compiler checks both against the body.

| Word | The function | The caller |
| --- | --- | --- |
| none | only reads it | keeps its value as it was |
| `mut` | changes its own copy | never sees the change |
| `esc` | keeps it after the call, in something that outlives it | may need a `clone` if it goes on using the value |

```ista
shared struct Log { lines: Array<String> }

fn sorted(mut names: Array<String>) -> Array<String>:
  names.sort()
  names

fn keep(log: Log, esc line: Array<String>):
  log->lines = line
```

- They apply to structs, tuples, enums, arrays, maps and generic values. On a number, text or a handle they are an error. A function value takes only `esc`.
- Leaving out a needed `esc` is an error, which offers it or a `clone`. One that isn't needed gets a warning.
- Returning an argument isn't keeping it, except for a function: a parameter `f` that you return, alone or inside something, needs `esc f`.

`confined` before `fn` promises that a function changes nothing but its parameters.

## Without a body

`extern fn` declares a function the [host](/reference/externs/) provides. `todo()` stands for a body you haven't written: it fits any return type, warns, and panics if it runs. `ista build --release` refuses it.

## Which function called

Inside a module's function, `__caller` identifies the function that called it, as a [`Caller?`](/std/prelude/). It stays the same when the file is edited around it, so a library can keep state per caller:

```ista
fn traced(message: String) -> String:
  message + " from " + (__caller?.toString() ?? "no caller")
```

It is `none` when the call goes through a function value or comes from the host. It can't be passed as an argument or declared.

## See also

[Methods](/reference/methods/) · [Overloads](/reference/overloads/) · [Closures](/reference/closures/) · [Context parameters](/reference/context-parameters/)
