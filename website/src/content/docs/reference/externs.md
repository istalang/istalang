---
title: Externs and values at the boundary
description: extern declares what the host provides - functions, values and types. Everything crosses as JSON, checked against the types you wrote.
references:
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/08-generics-and-traits/01-generics.md
  - docs/spec/02-lexical-structure/03-docstrings.md
  - src/runtime/host/boundary/host-natives.ts
next:
  - concepts/host
  - how-to/call-an-api
  - how-to/node-host
---

```ista
from '/std/runtime' import * as runtime

struct Receipt { id: String, amount: Int }

extern fn log(text: String)
extern live async fn charge(card: String, amount: Int) -> Result<Receipt>
extern supportEmail: String

ista async fn buy(card: String) -> String:
  match await runtime.delegate charge(card, 900):
    case Ok(receipt): "paid, " + receipt.id
    case Err(error): `failed: ${error.message}. Ask ${supportEmail}.`
```

The language has no files, no network and no environment variables. A program reaches outside only through what it declares `extern`, and only as far as the host allows.

## Functions

- `extern fn` answers at once. Any code can call it.
- `extern live async fn` answers later. In JavaScript it returns a promise. Durable code calls it through [`runtime.delegate`](/reference/awaiting/#work-that-touches-the-outside).
- There is no `extern ista fn`.
- It has no body, no pattern as a parameter and no `using`. A rest parameter arrives as an array.
- Return a `Result` for a failure you want to handle. If the host's answer doesn't fit the type, or its promise rejects, the caller panics. An exception thrown by a plain `extern fn` isn't a panic but a failure of the host: its call to your program fails, nothing of that step is saved, and the instance isn't frozen. `ista run` stops there.

A docstring goes on the next line, indented.

## Values

`extern supportEmail: String` is a value the host sets. An instance reads it once and keeps that value for life, so it doesn't change halfway.

## Host types

A type the host owns has no fields here. Functions take it and give it:

```ista
extern sendable struct Folder

extern live async fn open(path: String) -> Folder
extern live async fn list(folder: Folder) -> Array<String>
```

To the host, a `Folder` is whatever JSON it gave. The word before `struct` says how it behaves:

| | Compared by | Can be sent | For |
| --- | --- | --- | --- |
| none | content | yes | an id, a reference |
| `sendable` | which one it is | yes | a queue, a folder everyone shares |
| `shared` | which one it is | no | something this instance must release |
| `live` | which one it is | no | a connection of this process. Only `live` code holds it |

A type parameter of a host type must match exactly. On one with no word before `struct`, you may write [`gives` or `takes`](/reference/generics/#when-types-with-parameters-fit-each-other). It may state its traits with `implements`.

To be told when a program is done with one, declare `extern fn dispose(self: Upload)` beside an `extern shared struct Upload` (`extern live fn` for a `live` one). The host gets the call when [nothing holds it any longer](/reference/disposal/).

## Names the host uses

A host finds each function by its key: the file's path, the name, and the types of the parameters.

| Declared | Key |
| --- | --- |
| `extern fn log(text: String)` in `orders.ista` | `/pkg/orders.log(String)` |
| `extern supportEmail: String` | `/pkg/orders.supportEmail` |
| `fn Money.zero()`, a static function | `/pkg/money.Money.zero()` |
| a parameter of your own type | `/pkg/orders.save(/pkg/orders.Order)` |
| an optional parameter | `/pkg/orders.find(/std/prelude.Optional<String>)` |
| a parameter of a type from the standard library | `/pkg/orders.at(/std/time.Time)` |
| `extern fn save<T: Encodable>(item: T)`, for every type | `/pkg/app.save(T)` |
| a generic function you start, for one type | `/pkg/views.wrap<Int>(Int)` |
| one that is generic over its mark, started by a host | `/pkg/app.pause</std/prelude.Live>()` |
| a function in a constant's field, array or map | `/pkg/app.page.open(Int)`, `/pkg/app.routes[0](Int)`, `/pkg/app.byName["home"](Int)` |

`ista build --interface` lists them all. [Write a host in Node.js](/how-to/node-host/) shows the other side.

## Values as JSON

What crosses is checked on the way in. The same rules hold for [`json.parse` and `json.stringify`](/std/json/).

| Type | JSON |
| --- | --- |
| `String`, `Bool` | the same |
| `Int` | a number, exact at any size |
| `Float` | a number. `NaN` and infinity become `null` |
| `T?` | the value, or `null` |
| a union of literals | the literal |
| struct | an object with its fields |
| enum | an object with `"_type"` naming the variant, plus its fields |
| `Array<T>`, tuple | an array |
| `Map<K, V>` | an object. Keys are written with `toString` and read with `parse` |
| `Time`, `Duration`, `Decimal` | text: `"2026-10-25T12:00:00.000Z"`, `"PT1H30M"`, `"-12.5"` |
| `Unit` | `null` |
| `json.Json` | any JSON at all |

- Unknown fields are ignored. A missing one takes its default, or `none` if it is optional, and is otherwise an error.
- `null` isn't "missing": with `tries: Int? = 3`, `{}` gives 3 and `{"tries": null}` gives `none`.
- Keys are written in alphabetical order.
- [Annotations](/reference/annotations/#built-in) on fields rename, skip, or write a large `Int` as text.
- Errors name the place: `$.items[2].amount`.

**Can't cross:** an enum whose variant has a field called `_type`; functions, futures, slots, inboxes and shared structs; unions other than optionals and literals; maps whose keys have no text form. The compiler says so. Use an enum in place of a union.

In JavaScript an `Int` arrives as a `bigint`. You may give back a `bigint` or a whole number.

## A form of your own

Declare `toJson` and `fromJson` beside your type. For a type written as text, two lines do:

```ista
from '/std/json' import * as json
from '/std/json' import Json

struct Code { value: String }

fn toString(self: Code) -> String: self.value
fn Code.parse(text: String) -> Result<Code>:
  if text.length() == 6: Ok(Code{value: text}) else: Err(Error.unparsed(text, "a code"))

fn toJson(self: Code) -> Json: json.encodeText(self)
fn Code.fromJson(value: Json, path: String) -> Result<Code>: json.decodeText(value, path)
```

Declare both, or neither. They must only convert: the runtime may skip a call when it already knows the answer.

A value handed to the host twice, unchanged, is the same JavaScript object both times. A screen can use that to skip drawing.
