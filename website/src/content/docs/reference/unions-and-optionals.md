---
title: Unions, optionals and literal types
description: A union holds a value of one of several types. An optional is a union with none, and a literal is a type of its own.
references:
  - docs/spec/04-types/02-unions.md
  - docs/spec/04-types/03-literal-types.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
next:
  - reference/patterns
  - reference/type-aliases
  - concepts/types
---

```ista
type Status = "draft" | "sent" | "paid"

struct Invoice { id: String, status: Status, note: String? }

fn describe(invoice: Invoice) -> String:
  const state = match invoice.status:
    case "draft": "not sent yet"
    case "sent" | "paid": invoice.status
  `${invoice.id}: ${state}${suffix(invoice.note)}`

fn suffix(note: String?) -> String:
  if note is None: return ""
  " (" + note + ")"                      # note is a String from here on
```

## Unions

`A | B` holds a value of either type. The members can be any types.

- **Order and repeats don't matter.** A member that lies inside another disappears: `"a" | String` is `String`.
- **Putting a value in** needs nothing. If it could go into several members, the compiler asks you to choose.
- **Taking it out** needs a test: [`match` or `is`](/reference/patterns/). A field that all members have can be read directly, as the union of its types, but not changed.
- **A union is never guessed.** You write it, or the compiler reports that two types don't agree:

```ista error 5005
fn pick(first: Bool):
  const x = if first: 1 else: "one"
```

`const x: Int | String = …` is fine. The one exception is `none`: `if first: 1 else: none` is an `Int?`.

A function that all members have works on the union when it belongs to a [trait](/reference/traits/) you can see, such as `toString`.

Two structs that share a field with a fixed value make a tagged union, and testing that field tells them apart:

```ista
struct Circle { kind: "circle", radius: Float }
struct Box { kind: "box", width: Float, height: Float }

fn area(shape: Circle | Box) -> Float:
  if shape.kind == "circle": 3.14 * shape.radius ** 2 else: shape.width * shape.height
```

For variants that belong together, an [enum](/reference/enums/) is usually shorter.

## Optionals

`T?` is `T | None`, and its missing value is `none`. Optionals don't nest: `T??` is `T?`.

| Write | When the value is there | When it is `none` |
| --- | --- | --- |
| `a?.name`, `a?.send()` | reads or calls | `none`, and the rest of the chain is skipped |
| `items?.[0]`, `callback?.(x)` | indexes, or calls | `none` |
| `a ?? other` | `a` | `other`, worked out only then |
| `a?` | the value | returns `none` from the function |
| `a!` | the value | panics |
| `if a is None: return …` | goes on, with `a` no longer optional | returns |

```ista
struct Address { city: String? }
struct User { name: String, address: Address? }

fn city(user: User?) -> String:
  user?.address?.city ?? "unknown"

fn initial(user: User?) -> String?:
  const name = user?.name
  name?[0]                               # returns none when there is no user
```

- After `?.`, plain `.` goes on inside the value. Use `?.` again only where a part is optional itself.
- `??` doesn't mix with `and` and `or` unless you add parentheses.
- These operators on a value that can't be `none` get a warning.
- `!` always gets a warning outside tests. Prefer `??`, `?` or a test. It works on a [`Result`](/reference/errors/) too.
- A chain only reads. To change what is inside, test first, then assign.

:::caution[Watch out]
`map.get(key)` can't tell a missing key from a stored `none`. Use `key in map` for that.
:::

## Literal types

Text, a whole number, `true` and `false` are also types with one value. A union of them is a closed list of choices, and a `match` over it must cover each one.

- A `const` keeps the literal: in `const s = "draft"`, `s` fits a `Status`. A `let` doesn't: it is a `String`.
- A `Status` fits wherever a `String` does. A `String` never fits a `Status` until you test it:

```ista
type Status = "draft" | "sent" | "paid"

fn read(text: String) -> Status?:
  if text == "draft" or text == "sent" or text == "paid": text else: none
```

## `&` and `-`

Two more operators build types. They are mostly for generic code.

- `A & B` is every value that is both: `T & Named`, or `any(Stringable) & T`.
- `A - B` is every value of `A` that isn't of `B`: `Int - 0`, `Status - "draft"`, `T - None`. `B` must be something a test can check, such as a literal, a type's name or `None`.

A type no value fits, such as `Int & String`, is an error where you write it. Parts of an `A & B` can be read but not changed.

`?` binds tightest, then `-`, `&` and `|`, and a function type's `->` last: `fn() -> A | B` returns a union.
