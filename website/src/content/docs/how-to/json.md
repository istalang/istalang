---
title: Read and write JSON
description: json.parse gives your own type or an error that says what doesn't fit. json.stringify writes any plain data.
references:
  - src/stdlib/json/json.ista
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
---

```ista
struct Line { sku: String, count: Int = 1 }
struct Order { id: String, lines: Array<Line>, note: String? }

fn totalCount(text: String) -> Result<Int>:
  const order = json.parse<Order>(text)?
  Ok(order.lines.reduce(0, fn(sum, line): sum + line.count))

fn written(order: Order) -> String: json.stringify(order)
```

There is no schema to write beside the type. The struct is the schema: `count` may be missing, since it has a default, and so may `note`, since it is optional. Anything else that is missing or of the wrong type gives an `Err`, which names the place, such as `$.lines[2].count`.

## Names that differ

```ista
from '/std/json' import JsonBigInt, JsonName, JsonSkip

struct User:
  @JsonName{"user_id"}
  id: String
  @JsonBigInt
  balance: Int
  @JsonSkip
  cached: Bool = false
```

`JsonName` gives a field another name in JSON. `JsonBigInt` writes a large `Int` as text, for a reader that would round it. `JsonSkip` leaves a field out.

## Several shapes

An enum says which shape it is in a field named `_type`:

```ista
enum Event { Paid(euros: Int), Cancelled(reason: String), Reopened }

fn text(event: Event) -> String: json.stringify(event)

fn first(line: String) -> Result<Event>: json.parse<Event>(line)
```

`text(Paid(40))` is `{"_type":"Paid","euros":40}`, and `Reopened` is `{"_type":"Reopened"}`.

When the JSON comes from somebody else and names its shapes in another way, read it as `Json` and look:

```ista
fn kindOf(text: String) -> Result<String>:
  match json.parse<Json>(text)?:
    case Map<String, Json> as fields:
      match fields.get("kind"):
        case String as kind: Ok(kind)
        case _: Err(Error{code: "event", message: "It has no kind."})
    case _: Err(Error{code: "event", message: "It is no object."})
```

`Json` is any JSON value: `none`, a `Bool`, an `Int`, a `Float`, a `String`, an array or a map.

## Good to know

- **Numbers are exact.** A whole number is an `Int` of any size, with no rounding at 2^53.
- **Fields you didn't declare are ignored,** so a service can add some without breaking you.
- **Keys are sorted** when written, so equal values give equal text.
- **You rarely need this at the host.** What an `extern` takes and gives [crosses as JSON](/reference/externs/#values-as-json) by itself, already checked.

## See also

- [Refuse bad input](/how-to/validate/), for rules a type can't say.
- [`/std/json`](/std/json/), for a form of your own.
