---
title: Structs
description: A struct is a type that groups named fields into one value. It is for data that belongs together, such as an order with its id, its items and its total.
references:
  - docs/spec/05-declarations/02-structs.md
next:
  - reference/associated-types
  - reference/mapped-types
---

Without structs, an order would travel as three separate values, and each function would have to take all three in the right order. A struct makes them one value whose parts have names:

```ista
struct Item { name: String, price: Int }

struct Order:
  id: String
  items: Array<Item>
  total: Int

fn example() -> Order:
  const items = [Item{name: "lamp", price: 40}]
  Order{id: "order-17", items, total: 40}
```

## Declaring and building one

Fields stand one per line, or in braces with commas between them. Each has a name and a type. Two structs with the same fields are still two different types.

You build a value with the struct's name and its fields in braces, in any order. A name alone, such as `items` above, is short for `items: items`. Leaving a field out is an error:

```ista error 5014
fn unfinished() -> Order: Order{id: "order-18", items: []}
```

Two small structs are written more briefly:

```ista
struct UserId { value: String }
struct Nothing

const sam = UserId{"u-1"}       # one field: its name may be left out
const nothing = Nothing         # no fields: no braces
```

:::caution[Watch out]
`UserId{name}` always means a field called `name`, even in a struct with one field. To put a variable in, write `UserId{value: name}`.
:::

## Defaults

A field with a default may be left out when you build a value. The default also gives the field its type, so `currency` below is a `String`:

```ista
struct Price:
  amount: Int
  currency = "EUR"
  fee: Int = div(amount, 100)
  note: String? = none

fn price() -> Price: Price{amount: 900}     # currency "EUR", fee 9, note none
```

- A default is worked out anew for each value, and may use the fields declared before it, as `fee` does.
- An optional field, one whose type ends in `?`, has no default of its own. Without `= none`, you would have to write `note: none` in each `Price`.

## A changed copy

`...order` inside the braces copies every field of `order`. The fields after it replace the copied ones:

```ista
fn free(order: Order) -> Order: Order{...order, total: 0}
```

`order` itself stays as it was. The spread comes first, and there is only one.

## Reading and changing fields

`order.total` reads a field. You can assign to it only when the variable is a `let`, because a `const` is constant all the way down:

```ista statements
let order = Order{id: "order-17", items: [], total: 40}
order.total = 35
```

`==` compares all the fields, so two orders with equal contents are equal. A value worked out from the fields can be read like one too, with a [getter](/reference/methods/). To name several fields at once, [take the value apart](/reference/destructuring/).

## Private fields

A field whose name begins with `_` can be read, set and named only in the file that declares the struct, and in that file's tests. It still counts for `==`, copies and JSON.

```ista
struct Voucher { code: String, _checked: Bool }
```

Other files can't name `_checked`, and it has no default, so they can't build a `Voucher` of their own. They can only make a changed copy of one, or read one from JSON. One function can therefore check the input before a value exists, as [Refuse bad input](/how-to/validate/) shows.

This needs at least two fields. A struct with a single field takes its value without the name, so `Email{"nonsense"}` works everywhere even if that field is private.

## A struct that holds itself

A field may have the type of its own struct only inside an optional or a collection, because every value must end somewhere:

```ista
struct Node { value: Int, next: Node? }
```

With `next: Node`, each node would need another one, so the compiler refuses it.

Besides fields, a struct can hold [a type that belongs to it](/reference/associated-types/), or [the fields of another struct](/reference/mapped-types/).

## Promising what it can do

`implements` after the name says which [traits](/reference/traits/), lists of functions a type must have, the struct meets. The compiler then checks that the functions exist, and nothing else changes: a type that has them meets the trait without the word too.

```ista error 5101
struct Version implements Comparable { major: Int, minor: Int }
```
