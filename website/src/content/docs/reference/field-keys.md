---
title: Field names as values
description: The type keyof(Order) holds the names of an order's fields. With it a function can be told which field to read, sort or copy, and a misspelled name doesn't compile.
references:
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/10-expressions-and-operators/02-operators.md
---

A page lists orders, and the user picks the column to sort by. The choice arrives as a text, and each column needs its own code:

```ista
fn sorted(orders: Array<Order>, column: String) -> Array<Order>:
  let result = clone(orders)
  match column:
    case "id": result.sort(fn(a, b): if a.id < b.id: -1 else: 1)
    case "total": result.sort(fn(a, b): if a.total < b.total: -1 else: 1)
    case _: ()
  result

fn example(orders: Array<Order>) -> Array<Order>: sorted(orders, "totl")       # not sorted
```

The misspelled `"totl"` compiles and does nothing. And the two lines for sorting are one line, written once for each field.

## `keyof(S)`: the names as a type

`keyof(Order)` is the [union](/reference/literal-types/) of the field names, `"id" | "items" | "total"`. A name that isn't one is refused, and a field added to `Order` joins by itself:

```ista error 5001
fn heading(column: keyof(Order)) -> String: column.toUpperCase()

const first = "total"
fn right() -> String: heading(first)
fn wrong() -> String: heading("totl")
```

A name of a field is called a key. It is an ordinary text, so it can be compared, stored and sent.

## `s[key]`: reading and writing the field it names

`order[key]` reads the field that `key` names. What comes out depends on what is known of the key:

```ista
fn known(order: &Order) -> Int:
  order["total"] = 0                     # the same as order.total = 0
  order["total"]

fn picked(order: Order, column: "id" | "total") -> String | Int: order[column]
```

With one known key you get that field's type, and can write to it. With a key that may be one of several, you get a union of their types. Writing is then possible only with a value that fits each of these fields.

This isn't a lookup in a map: an `order[text]` with any `String` is refused, because there might be no such field.

## `S[K]`: the field's type

A function that reads a field of any struct has to say what it gives, and that depends on the key. `S[K]` is the type of the field `K` in `S`:

```ista
fn get<S: {}, K in keyof(S)>(row: S, key: K) -> S[K]: row[key]

fn totalOf(order: Order) -> Int: get(order, "total")
fn idOf(order: Order) -> String: get(order, "id")
```

- `S: {}` is a [shape](/reference/shapes/) without fields, so it takes any struct.
- `K in keyof(S)` is [exactly one](/reference/member-parameters/) of its keys. In the first call it is `"total"`, so `S[K]` is `Order["total"]`, which is `Int`.

## Several fields at once

With a colon in place of `in`, `K` may be some of the keys together. Here the rest parameter `names` collects them:

```ista
fn pick<S: {}, K: keyof(S)>(row: S, ...names: Array<K>) -> Pick<S, K>:
  struct{for Name in keyof(Pick<S, K>): [Name]: row[Name]}

fn summary(order: Order) -> { id: String, total: Int }: pick(order, "id", "total")
```

In this call `K` is `"id" | "total"`. `Pick<S, K>` is a struct with only these fields, and the body fills them one by one. [Struct types from other structs](/reference/mapped-types/) explains both.

## All names but some

A `-` takes names away. `keyof(Order) - "items"` is `"id" | "total"`, the columns that can be sorted, since a list of items has no order. That is all the sorting from the beginning needs:

```ista
type Column = keyof(Order) - "items"

fn sortedBy<K in Column>(orders: Array<Order>, key: K) -> Array<Order>:
  let result = clone(orders)
  result.sort(fn(a, b): if a[key] < b[key]: -1 else: 1)
  result

fn chosen(orders: Array<Order>, column: Column) -> Array<Order>:
  match column:
    case "id" as key: sortedBy(orders, key)
    case "total" as key: sortedBy(orders, key)
```

The sorting is written once. `K` is one key, so `a[key]` and `b[key]` have the same type and can be compared. `chosen` is for a column that is only known when the program runs, and a sortable field added later is an error there until it has its case.

## The type of a value

`typeof(settings)` is the type of a constant or a function of a file. It saves you from declaring a struct for a value that exists once:

```ista
const settings = struct{retries: 3, region: "eu"}

fn settingName(key: keyof(typeof(settings))) -> String: `settings.${key}`
fn example() -> String: settingName("region")
```

It can't be asked of a variable inside a function.
