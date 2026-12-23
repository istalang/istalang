---
title: Values as JSON
description: JSON is the form in which values go to the host and come back. Every type of plain data has one, and annotations or two functions of your own change it.
references:
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - src/stdlib/json/json.ista
next:
  - how-to/json
---

The host and other services know nothing of a program's types, so values leave and enter as JSON. The types you wrote are enough for that, with no schema or converter beside them. This order becomes the text in the comment:

```ista
from '/std/json' import * as json

const lamp = Order{id: "17", items: [Item{name: "Lamp", price: 40}], total: 40}

fn sent() -> String: json.stringify(lamp)
# {"id":"17","items":[{"name":"Lamp","price":40}],"total":40}
```

Reading goes the same way back, and checks that everything fits. The rules are the same for [externs](/reference/externs/), for the result of a [job](/reference/jobs/) and for `json.parse`.

## How each type is written

| Type | JSON |
| --- | --- |
| `String`, `Bool` | the same |
| `Int` | a number, exact at any size |
| `Float` | a number; `NaN` and the infinities become `null` |
| `T?` | the value, or `null` for `none` |
| a literal type such as `"draft"` | the literal |
| struct | an object with its fields |
| enum | an object with the variant in `"_type"`: `{"_type":"Paid","amount":40,"by":"Sam"}` |
| `Array`, tuple | an array |
| `Map` | an object |
| `Time`, `Duration`, `Decimal` | text: `"2026-10-25T12:00:00.000Z"`, `"PT1H30M"`, `"-12.5"` |
| `Unit` | `null` |
| `json.Json` | any JSON at all |

- Keys come out in alphabetical order, so equal values give equal text.
- A `null` can't be read back as a `Float`, so a number that may be `NaN` needs the type `Float?`.
- The keys of an object are text. So a map with keys of your own type needs that type's `toString` to be written and its `parse` to be read.
- In a JavaScript host an `Int` arrives as a `bigint`. It may give back a `bigint` or a whole number.

## Another name, or not at all

An annotation, written with `@` above a field, changes how that field is written:

```ista
from '/std/json' import JsonBigInt, JsonName, JsonSkip

struct Account:
  @JsonName{"user_id"}
  id: String
  @JsonBigInt
  points: Int
  @JsonSkip
  seen: Bool = false

fn account() -> String: json.stringify(Account{id: "u-1", points: 12345678901234567890})
# {"points":"12345678901234567890","user_id":"u-1"}
```

- `@JsonName` gives the field another name.
- `@JsonBigInt` writes a whole number as text, for readers that would round a large one. It reads both forms.
- `@JsonSkip` leaves the field out. When read, it gets its default, so it needs one, unless its type has a `default` function.

## What a missing field becomes

A field that isn't in the JSON gets its default, or `none` if it is optional. Any other missing field is an error that names the place, such as `$.items[2].total: missing`, where `$` is the whole value. A field of the wrong type is reported in the same way.

- A field that your type doesn't have is ignored, so the sender can add fields without breaking you.
- `null` isn't missing. With `tries: Int? = 3`, `{}` gives 3, and `{"tries": null}` gives `none`.

## A form of your own

A type can declare how it is written with `toJson` and read with `fromJson`, in its own file. It needs both or neither. For a type that is best written as text, two functions of the `json` module do the work, using its `toString` and `parse`. This order number is written as `"A-17"`:

```ista
from '/std/json' import Json

struct OrderNumber { value: Int }

fn toString(self: OrderNumber) -> String: `A-${self.value}`
fn OrderNumber.parse(text: String) -> Result<OrderNumber>:
  if not text.startsWith("A-"): return Err(Error.unparsed(text, "an order number"))
  Ok(OrderNumber{value: Int.parse(text[2..])?})

fn toJson(self: OrderNumber) -> Json: json.encodeText(self)
fn OrderNumber.fromJson(value: Json, path: String) -> Result<OrderNumber>:
  json.decodeText(value, path)
```

`path` is the place in the JSON, for the message of an `Err`. The two should only convert and do nothing else, because a call is skipped when its answer is already known.

## What has no JSON

These have none, and the compiler says so where one would cross:

- functions, futures, inboxes, slots and shared structs;
- a union such as `Int | String`. Optionals and unions of literals are fine, and an enum, whose JSON names its variant, takes the place of any other;
- a map whose keys have no `toString`;
- an enum with a variant that has a field called `_type`.
