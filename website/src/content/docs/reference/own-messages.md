---
title: Compiler messages of your own
description: Annotations let a library explain a mistake in its own words, warn of a function to avoid, and make a forgotten value an error. The compiler shows its text at the user's line.
references:
  - docs/spec/05-declarations/05-annotations.md
---

The compiler knows that a type lacks a function. It doesn't know what your library wants that function for, or what a user should write. With a few [annotations](/reference/annotations/), your declarations say so themselves.

A library draws tables of anything that can give its cells. Someone passes it orders, which can't:

```ista error 5101
trait Row:
  fn cells(self: Self) -> Array<String>

fn table<R: Row>(rows: Array<R>) -> String:
  rows.map { it.cells().join(" | ") }.join("\n")

fn page(orders: Array<Order>) -> String: table(orders)
```

That is correct, but says nothing about tables.

## A trait that isn't met

`@OnUnmet` on the trait gives the message for a type that doesn't meet it:

```ista error 5101
@OnUnmet{
  message: "{Self} can't be shown in a table, because it doesn't say what its cells are."
  note: "Declare 'fn cells(self: {Self}) -> Array<String>' in the file of {Self}."
}
trait Row:
  fn cells(self: Self) -> Array<String>

fn table<R: Row>(rows: Array<R>) -> String:
  rows.map { it.cells().join(" | ") }.join("\n")

fn page(orders: Array<Order>) -> String: table(orders)
```

- **`{Self}`** becomes the type that doesn't fit. In a trait with a parameter, `trait Row<T>`, `{T}` becomes what stands for `T`. A brace of your own is written twice, `{{` and `}}`. A misspelled name in braces is an error at the annotation.
- **`note`** adds a second text, a good place for what to declare. It may be left out.

The error keeps its number and its place, and the compiler's own explanation still follows as a note.

## A result left unused

`@MustUse` on a struct or an enum makes it an error to drop such a value without using it. It suits a value that does nothing until something is done with it:

```ista error 5025
@MustUse{"A Draft is lost unless you send it: call 'send'."}
struct Draft { text: String }

fn draft(text: String) -> Draft: Draft{text}

fn remind(order: Order) -> Bool:
  draft(`Order ${order.id} is still open.`)
  true
```

Someone who means it writes `_ = draft(…)`. The language's own `Result` is marked this way.

## A function to stay away from

`@Warn` on a function warns wherever it is called or passed on as a value, with your text. The program still compiles:

```ista
@Warn{"It rounds down. Use 'priceWithTax'."}
fn roughPrice(cents: Int) -> Int: div(cents * 121, 100)
```

A line that calls it then gets:

```text
invoice.ista:4:36: warning 5915: It rounds down. Use 'priceWithTax'.
```

A second annotation beside it, `@BlocksRelease`, goes further. `ista build --release` then refuses a program that uses the function, while `ista run` and `ista test` go on with a warning. It fits helpers that are for development only.

## Code not written yet

`todo()` stands for a body you haven't written. It fits a function of any result type, as in `fn shippingCost(order: Order) -> Int: todo()`. So the rest of the program can be checked and tested before this part exists.

Each `todo()` is a warning, and running one panics. It is itself marked with `@Warn` and `@BlocksRelease`, so a release build refuses a program that still has one.
