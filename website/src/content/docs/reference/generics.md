---
title: Generic functions and types
description: A generic function or struct leaves a type open, to be filled in at each use. It is for code that does the same whatever it is given, such as cutting any list into pages.
references:
  - docs/spec/08-generics-and-traits/01-generics.md
---

A shop shows its orders in pages. A page holds some items, and the position where the next page starts, or `none` after the last one:

```ista
struct OrderPage { items: Array<Order>, next: Int? }

fn firstOrders(items: Array<Order>, size: Int) -> OrderPage:
  const next = if items.length() > size: size else: none
  OrderPage{items: items[0..size], next}
```

Customers need pages too. A `CustomerPage` and a `firstCustomers` would repeat every line with one word changed, and so would each list after them. A list of `Order | Customer` would need only one function, but its page would no longer say which of the two it holds.

## A type left open

Nothing in `firstOrders` depends on what an order is. So the type can be left open, under a name that stands in for it:

```ista
struct Page<T> { items: Array<T>, next: Int? }

fn firstPage<T>(items: Array<T>, size: Int) -> Page<T>:
  const next = if items.length() > size: size else: none
  Page{items: items[0..size], next}

fn orderPage(orders: Array<Order>) -> Page<Order>: firstPage(orders, 20)
fn customerPage(customers: Array<Customer>) -> Page<Customer>: firstPage(customers, 50)
```

`T` is a **type parameter**: `<T>` after the name declares it, and each use of the function puts a type in its place. In `orderPage` that type is `Order`, so the function takes an `Array<Order>` and gives a `Page<Order>`. The type put there is the **type argument**.

Because the result is a `Page<Order>` and not a page of anything, `orderPage(orders).items[0].total` needs no test.

A type parameter begins with a capital letter, as every type does. One letter is usual, a word such as `Row` is fine too.

## The type is found at the call

`firstPage(orders, 20)` doesn't say `<Order>`, because the argument does. The place where the result goes can say it too, as with any value whose type is [worked out](/reference/type-inference/).

When neither tells, you write it after the function's name. `Parsable` means here that `T` can be read from a text:

```ista
fn read<T: Parsable>(text: String) -> T?:
  match T.parse(text):
    case Ok(value): value
    case Err(_): none

fn count() -> Int?: read<Int>("42")
```

If there are several, you write all of them or none.

Arguments that share a `T` must agree on one type. The compiler never makes up a union for them, because the difference may be a mistake:

```ista error 5100
fn pair<T>(first: T, second: T) -> Array<T>: [first, second]

fn maybe() -> Array<Int?>: pair(1, none)
fn mixed(): pair(1, "a")
```

Only `none` joins by itself. If you want both types in one list, say so: `pair<Int | String>(1, "a")`.

## Structs, enums and aliases take them too

`Page<T>` is a struct with a type parameter, and enums and [aliases](/reference/type-aliases/) take them in the same way. A function on such a type names the parameter again, because it is a function of its own:

```ista
fn count<T>(self: Page<T>) -> Int: self.items.length()        # on every page
fn sum(self: Page<Int>) -> Int: self.items.reduce(0) fn(sum, n): sum + n
fn Page.empty<T>() -> Page<T>: Page{items: [], next: none}

fn example() -> Int:
  const totals = firstPage([40, 250, 15], 2)
  const names = Page.empty<String>()
  totals.sum() + totals.count() + names.count()               # 290 + 2 + 0
```

`sum` exists only on a page of numbers. `Page.empty` belongs to the type itself, and nothing in its call says what the page is for, so the call does.

## What the body may do

`firstPage` works for every type, so its body can only do what every type allows: keep a value, pass it on, put it in a list, and compare it with `==`. Not every type has an order, so `>` is refused:

```ista error 5016
fn largest<T>(items: Array<T>) -> T:
  let best = items[0]
  for item in items:
    if item > best: best = item
  best
```

A **condition** after a colon says what `T` must be. The function then takes fewer types and can do more with them:

```ista
fn largest<T: Comparable>(items: Array<T>) -> T:
  let best = items[0]
  for item in items:
    if item > best: best = item
  best

fn example() -> Int: largest([3, 9, 4])       # 9
```

[Conditions on a type](/reference/type-conditions/) shows what else can stand there. A field is no different: `item.total` needs a condition that asks for it.

## A default type

A type parameter can have a default, which is used where nothing else tells the type. The language's own `Result` has one, so `Result<Int>` is enough when the error is an ordinary `Error`:

```text
enum Result<T, E = Error> { Ok(value: T), Err(error: E) }
```

A page about orders could have one in the same way: `struct Page<T = Order>`. Only the last ones can be left out, so those with a default come after the others.

## Checked once, compiled for each type

The compiler checks a generic body once, where it is declared. A mistake in it is reported there, and never at the call of somebody who uses your function. A call can only be wrong about what it gives.

It then compiles the function anew for each type it is used with, so a call costs no more than one to a function you wrote for that type.

:::caution[Watch out]
Every type parameter must be used in the function, or it is an error, because no call could find it. One that is used but that neither the arguments nor the place of the result can tell, such as `read` above without its `<Int>`, is an error at the call.
:::
