---
title: Functions
description: 'How a function is declared and called: its result, arguments by position or by name, defaults, any number of arguments, functions inside functions, and async ones.'
references:
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/04-types/04-type-annotations.md
next:
  - reference/parameter-words
  - reference/context-parameters
---

A function's head says all that a caller needs: what it takes, in which order, what may be left out, and what comes back.

This one prices an order. Everything but the amount may be left out:

```ista
fn price(amount: Int, count: Int = 1, ...discounts: Array<Int>) -> Int:
  let total = amount * count
  for discount in discounts: total -= discount
  total + shipping(total)

fn shipping(total: Int) -> Int: if total < 50: 5 else: 0
```

| Call | Gives | Because |
| --- | --- | --- |
| `price(20)` | `25` | `count` is 1, and shipping is added |
| `price(100, count: 3)` | `300` | `count` is given by name |
| `price(100, 3, 20, 5)` | `275` | 20 and 5 are the discounts |
| `price(count: 2, amount: 10)` | `25` | names may come in any order |

## What a function gives back

A function gives the value of its last line, as `total + shipping(total)` above. `return` leaves earlier with a value. A short body stands on the line of its head, after the `:`.

- The result type may be left out, and is then worked out from the body. A function that calls itself needs it written. Write it on functions that others use too, so that a change of the body can't change what they get.
- A function with nothing to give returns [`Unit`](/reference/built-in-types/).
- A function that calls itself more than 1,000 levels deep may panic. A [loop](/reference/loops/) has no such limit.

## Arguments by position or by name

Arguments go by position first, then by name in any order: `price(100, count: 3)`. After a named one, none can go by position. They are worked out in the order you write them.

A name helps where the value alone says little, and lets you skip a default to reach one behind it.

## Defaults

A default is worked out anew at each call that leaves the argument out. It may use the parameters before it:

```ista
fn page(start: Int, end: Int = start + 10) -> Range: start..end
```

A parameter with a default may leave its type out: `count = 1` is an `Int`.

Parameters with defaults come after the others. Only a function may follow them, so that it can be given as a block, a piece of code in braces after the call:

```ista
fn attempt(times: Int = 3, work: fn() -> Bool) -> Bool:
  for _ in 0..times:
    if work(): return true
  false

fn reached(orderId: String) -> Bool:
  attempt(5) { ping(orderId) }
```

`attempt { ping(orderId) }` tries three times. [Blocks after a call](/reference/trailing-lambdas/) has the rules.

## Any number of arguments

`...discounts: Array<Int>` takes all further arguments, as a list. In a call, `...` spreads a list into them: with `const given = [20, 5]`, `price(100, 3, ...given)` is `price(100, 3, 20, 5)`.

Such a parameter comes after those with defaults, and single arguments fill the defaults first:

- `price(100, 5, 10)` gives `count` the 5, and one discount of 10.
- `price(100, ...given)` leaves `count` at 1, because a spread only fills the list.
- `price(100, count: 3, discounts: given)` gives the list by name. After `count: 3`, single values and spreads can't follow.

## Parameters don't change

Assigning to a parameter is refused, and so is changing something inside it. The caller's value is therefore safe with any function:

```ista error 5207
fn dearestFirst(prices: Array<Int>) -> Array<Int>:
  prices.sort() fn(a, b): b - a
  prices
```

The word [`mut`](/reference/parameter-words/) before the name makes a copy of your own to change. To change the caller's variable, a function takes a [reference](/reference/references/). A parameter can also [take its argument apart](/reference/destructuring/).

## Functions inside functions

A function can stand in another. It is seen after its line, and may use the variables around it:

```ista
fn labels(prices: Array<Int>, currency: String) -> Array<String>:
  fn label(amount: Int) -> String: `${amount} ${currency}`
  prices.map(label)
```

It has no type parameters, defaults or `...` list, because it is a single value, as every [function value](/reference/closures/) is. A function that needs one of these stands at the top level.

## Async functions

An `ista async fn` can wait. A call starts it at once and gives a [future](/reference/futures/), a value that arrives later. `await` waits for that value:

```ista
ista async fn remind(customer: String) -> String:
  await time.delay(3d)
  "reminded " + customer

ista async fn remindBoth() -> String:
  const first = remind("Sam")
  const second = remind("Dana")
  (await first) + ", " + (await second)
```

Both reminders run side by side, so `remindBoth` takes three days, not six. The head names what `await` gives, `-> String`, not the future. [Awaiting](/reference/awaiting/) has the details.

Some functions have no body, because the host provides them: see [Externs](/reference/externs/). [`using`](/reference/context-parameters/) takes a value from around the call, and [`todo()`](/reference/own-messages/) stands for a body you haven't written yet.
