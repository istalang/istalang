---
title: Read and write JSON
description: How JSON text becomes a value of your own type, or an error that names what doesn't fit, and how a value becomes text again. It also covers JSON whose form somebody else chose.
references:
  - src/stdlib/json/json.ista
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
next:
  - how-to/validate
  - std/json
  - reference/annotations
---

A service sends an order as text, or wants one from you. `json.parse` turns text into a type of yours, and `json.stringify` turns a value into text:

```ista
from '/std/json' import * as json

struct Item { name: String, price: Int, count: Int = 1 }
struct Order { id: String, items: Array<Item>, note: String? }

fn totalOf(text: String) -> Result<Int>:
  const order = json.parse<Order>(text)?
  Ok(order.items.reduce(0) fn(sum, item): sum + item.price * item.count)

fn written(order: Order) -> String: json.stringify(order)
```

There is no schema to write, because the struct is the schema. `count` may be missing from the text, since it has a default, and so may `note`, since it is optional.

Anything else that is missing or has the wrong type gives an `Err`, which `?` returns to the caller. Its message names the place, where `$` is the whole value and items count from 0:

```text
$.items[0].price: expected an integer, found a string
```

## Fields with other names

An annotation, written with `@` above a field, changes how the field is written and read:

```ista
from '/std/json' import JsonBigInt, JsonName, JsonSkip

struct Receipt:
  @JsonName{"receipt_id"}
  id: String
  @JsonBigInt
  number: Int
  @JsonSkip
  printed: Bool = false
```

- **`JsonName`** gives the field another name in JSON.
- **`JsonBigInt`** writes a large `Int` as text, for a reader that would round it.
- **`JsonSkip`** leaves the field out. Reading gives it its default.

## Several shapes

An enum fits data that comes in one of several forms. Its JSON names the variant in a field called `_type`:

```ista
enum Payment { Paid(by: String, amount: Int), Declined(reason: String), Expired }

fn paymentOf(text: String) -> Result<Payment>: json.parse<Payment>(text)
```

`Payment.Paid("Sam", 40)` is written as `{"_type":"Paid","amount":40,"by":"Sam"}`, and `Payment.Expired` as `{"_type":"Expired"}`.

## JSON whose shapes somebody else chose

Another service may mark its shapes in its own way, say with `"type": "refund"`. Then read the text as `Json`, a type that holds any JSON, and look at what is there:

```ista
from '/std/json' import Json

fn refundOf(text: String) -> Result<Float>:
  const fields = match json.parse<Json>(text)?:
    case Map<String, Json> as found: found
    case _: return Err(Error{message: "This is no object.", code: "report"})
  if fields.get("type") != "refund":
    return Err(Error{message: "This is no refund.", code: "report"})
  match fields.get("amount"):
    case Int as euros: Ok(Float(euros))
    case Float as euros: Ok(euros)
    case _: Err(Error{message: "The amount is no number.", code: "report"})
```

An object is a `Map`, a list an `Array<Json>`, and `null` is `none`. A whole number is always an `Int`, even when the text says `3.0`. An amount such as 4.5 is a `Float`, so `refundOf` needs both cases.

To write such JSON, use plain values:

```ista
const reply: Json = ["id": "17", "tags": ["new", none]]
```

## Numbers, unknown fields and order

- **Whole numbers are exact** at any size.
- **Fields you didn't declare are ignored,** so a service can add some without breaking you.
- **Keys are written in alphabetical order,** so equal values give equal text.

You rarely need `json` for your host. What an [extern](/reference/externs/) takes and gives crosses as JSON by itself, already checked. [Values as JSON](/reference/json-values/) has the form of every type, and how to give a type one of its own.
