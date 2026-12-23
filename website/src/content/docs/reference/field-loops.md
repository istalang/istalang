---
title: Loops over fields
description: A field loop runs once for each field of a struct, with the field's name and value. It is for code that treats every field alike, such as comparing, printing or copying them.
references:
  - docs/spec/11-control-flow-and-patterns/02-field-loops.md
  - docs/spec/10-expressions-and-operators/05-comprehensions.md
  - docs/spec/05-declarations/05-annotations.md
---

An order was edited, and the shop wants a report of what changed. By hand, that is one test for each field:

```ista
struct Order { id: String, items: Array<Item>, customer: String, total: Int }

fn changed(before: Order, after: Order) -> Array<String>:
  let names = []
  if before.customer != after.customer: names.push("customer")
  if before.total != after.total: names.push("total")
  names
```

The test for `items` is missing here, and nobody notices. The same happens to each field added later, and every other struct needs a function of its own.

## Each field with its name

A loop with `...` before the struct goes over its fields. `name` is the field's name and `value` what it holds:

```ista
fn changed(before: Order, after: Order) -> Array<String>:
  let names = []
  for name, value in ...after:
    if value != before[name]: names.push(name)
  names
```

- The `...` says "the fields of `after`". Without it, `for` would look for [items to loop over](/reference/loops/).
- `before[name]` is the field of that name in the other order.
- The fields come in alphabetical order, whatever order they are declared in. A name or a value you don't need is written `_`.

A field can be written in the same way, on a `let` that has it:

```ista
fn restored(before: Order, after: Order) -> Order:
  let result = clone(after)
  for name, value in ...before:
    if name != "total": result[name] = value
  result
```

## Each turn has its own type

In a loop over a list, all items have one type. Fields don't: `total` is an `Int` and `customer` a `String`. So the compiler reads the body once for each field, as if you had written it out four times. In the turn for `total`, `value` is an `Int`, and so is `before[name]`.

That is why the comparison above is allowed, and why a `match` can treat each kind of field in its own way:

```ista
fn report(before: Order, after: Order) -> Array<String>:
  let lines = []
  for name, value in ...after:
    if value == before[name]: continue
    match value:
      case Int as n: lines.push(`${name} changed by ${n - before[name]}`)
      case String as text: lines.push(`${name} is now ${text}`)
      case _: lines.push(`${name} changed`)
  lines
```

`n - before[name]` would be wrong for a text, but it is only checked in the turns where the value is an `Int`. The other way round, an operation that doesn't suit every field is an error, even if it suits most:

```ista error 5060
fn print(order: Order):
  for name, value in ...order: log.info(`${name}: ${value}`)
```

A list of items can't be written as text, and the error is about that one field.

## Without a value

Sometimes there is only the type, for example to make a table's heading before there are rows. `for K in keyof(S)` goes over the names of a type:

```ista
fn headings<S: {}>() -> Array<String>:
  let result = []
  for K in keyof(S): result.push(K)
  result

fn example() -> Array<String>: headings<Order>()      # ["customer", "id", "items", "total"]
```

`K` has a capital because it is a type, [one of the names](/reference/member-parameters/), and it can be used as a text as well. Two things follow from having it as a type:

- `S[K]` is the field's type, and the functions that belong to it can be called. `S[K].default()` gives [an empty value for the field](/reference/mapped-types/).
- `annotation<Label, S, K>()` reads what is [attached to the field](/reference/annotations/) with `@Label`, such as a nicer heading.

## In generic code

`changed` works for orders. To make it work for any struct, only its types change:

```ista
fn changedIn<S: {}>(before: S, after: S) -> Array<String>:
  let names = []
  for name, value in ...after:
    if value != before[name]: names.push(name)
  names
```

`==` works on every type, so `S: {}`, any struct, is enough. If the body does more, the [shape](/reference/shapes/) has to say that every field can do it, since the fields aren't known here. `[_]` stands for each field:

```ista
fn printed<S: { [_]: Stringable }>(row: S) -> String:
  let text = ""
  for name, value in ...row: text += `${name}: ${value}\n`
  text
```

A struct with a field that can't be written as text is then refused at the call.

## An array from the fields

The short form for lists takes a field loop too. All the values it makes must have one type:

```ista
fn cells<S: { [_]: Stringable }>(row: S) -> Array<String>:
  [for name, value in ...row: `${name}: ${value}`]
```

It has no `if`. To leave fields out, use a loop with `push`. With `struct{…}` in place of the brackets, [the result is a struct](/reference/mapped-types/).

## Leaving and waiting

`break` ends the loop and `continue` goes to the next field, as in any loop. An `await` in the body works too, one field after the other.

The fields of a [shared struct](/reference/shared-structs/) are behind its handle, so there you write `...*counter`.
