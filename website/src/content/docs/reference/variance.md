---
title: When one generic type fits another
description: Variance is the rule that decides when a generic type fits another, such as an Array<Int> where an Array<Int?> is asked. It explains why a list fits and an inbox doesn't.
references:
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/08-generics-and-traits/03-trait-objects.md
---

An `Int` fits wherever an `Int?` is asked, because every number is "a number or `none`". You would expect the same of the types built from them. For a list it holds, for an inbox it doesn't:

```ista error 5001
ista const payments = Inbox.create<Int>()

fn known(amounts: Array<Int?>) -> Int:
  amounts.filter(fn amount: amount != none).length()
ista fn giveUp(amounts: Inbox<Int?>): amounts.send(none)

fn works(paid: Array<Int>) -> Int: known(paid)
ista fn fails(): giveUp(payments)
```

The second call is refused for a good reason. What decides is whether values come *out* of the type, go *in*, or both.

## What only gives values fits a wider one

`known` only reads from its list. Everything it reads from an `Array<Int>` is an `Int`, and so also an `Int?`. Nothing can go wrong, so `Array<Int>` fits `Array<Int?>`.

A list can be changed, but only a function's own copy or a variable passed with `&`, whose type must match exactly. So nobody can put a `none` into the caller's list this way.

The same holds for your own structs that hold a `T`. A `Page<Int>` fits a `Page<Int?>`:

```ista
struct Page<T> { items: Array<T>, next: Int? }

fn wider(page: Page<Int>) -> Page<Int?>: page
```

## What only takes values goes the other way

A printer takes a value and makes a text of it. One that can print an `Int?` can print any number, so it does the work of a printer for `Int`:

```ista
struct Printer<T> { print: fn(T) -> String }

const anyAmount = Printer<Int?>{print: fn amount: if amount == none: "open" else: "known"}

fn receipt(printer: Printer<Int>, total: Int) -> String: printer.print(total)
fn example() -> String: receipt(anyAmount, 40)
```

Here the `Printer<Int?>` fits where a `Printer<Int>` is asked. A `Printer<Int>` for an `Int?` would be wrong, because it wouldn't know what to do with `none`.

## What does both must match exactly

An inbox takes values and gives them. Suppose `giveUp(payments)` were allowed:

1. `payments` is an `Inbox<Int>`, and somewhere `await payments.receive()` waits for a number to add up.
2. `giveUp` sees it as an `Inbox<Int?>`, so it may send a `none`.
3. Both names lead to the same inbox. The receiver gets a `none` where its type promised an `Int`.

The other direction fails as well: whoever reads from an `Inbox<Int?>` through the type `Inbox<Int>` could get a `none`. So an inbox fits only its own type.

## Handles always match exactly

What went wrong in step 3 is that two names lead to one thing. That is so for every [handle](/concepts/values-and-handles/): `Inbox`, `Slot`, `Shared`, `Future` and your own shared structs. A map's keys must match exactly too, while its values follow the rule for lists.

If you need the wider type, make the thing with it from the start, as in `Inbox.create<Int?>()`.

## Functions and traits follow the same rule

A function takes its parameters and gives its result. So one that accepts more and promises more fits where less is asked: a `fn(Int?) -> Int` fits a `fn(Int) -> Int?`.

A value of [`any(…)`](/reference/any-types/) goes by what the trait's functions do with the parameter. `Source` only gives its `T`, so this is accepted:

```ista
trait Source<T>:
  fn next(self: &Self) -> T?

fn widerSource(source: any(Source<Int>)) -> any(Source<Int?>): source
```

| The type | `X<Int>` fits `X<Int?>` | `X<Int?>` fits `X<Int>` |
| --- | --- | --- |
| only gives `T`: `Array`, most structs | yes | no |
| only takes `T`: a struct with a `fn(T)` | no | yes |
| does both, or is a handle | no | no |

## Saying it

You never have to write any of this, because the compiler works it out from the fields. If others rely on your type fitting a wider one, you can state it, and a later change that breaks it is then an error at the struct:

```ista error 5262
struct Feed<gives T> { next: fn() -> T }
struct Desk<gives T> { print: fn(T) -> String }
```

`gives T` says that values only come out, `takes T` that they only go in. `Feed` keeps its word and `Desk` doesn't. A trait takes neither word, and neither does a shared struct, which is always exact.
