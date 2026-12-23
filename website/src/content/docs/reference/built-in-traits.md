---
title: Built-in traits
description: The traits behind for loops, operators, text, JSON and conversions, and what to declare so your own types join in.
references:
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/13-modules-and-packages/01-modules.md
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
next:
  - reference/traits
  - reference/operators
  - reference/methods
---

```ista
struct Version { major: Int, minor: Int }

fn toString(self: Version) -> String: `${self.major}.${self.minor}`

fn op_compare(left: Version, right: Version) -> Int:
  if left.major != right.major: left.major - right.major else: left.minor - right.minor

fn example() -> String:
  const old = Version{major: 1, minor: 9}
  const new = Version{major: 2, minor: 0}
  if new > old: `upgrade to ${new}` else: "up to date"     # "upgrade to 2.0"
```

Declare the functions in the file of your type. Every file that has the type can then use them.

| Trait | Declare | You get |
| --- | --- | --- |
| `Stringable` | `toString(self) -> String` | `${x}`, `String(x)`, `text + x`, keys of a JSON object |
| `Parsable` | `T.parse(text: String) -> Result<T>` | reading map keys from JSON |
| `Comparable` | `op_compare(left, right) -> Int` | `<` `<=` `>` `>=`, `sort()` |
| `Addable`, `Subtractable`, and the like | `op_add`, `op_subtract`, … | [operators](/reference/operators/#your-own-types) |
| `Iterable<T>` | `iterate(self) -> fn() -> Step<T>` | `for`, comprehensions, `...x` |
| `Indexable<K, V>` | `op_index(self, key: K) -> V` | `x[key]` |
| `IndexAssignable<K, V>` | `op_setIndex(self: &T, key: K, value: V)` | `x[key] = value` |
| `Container<T>` | `includes(self, item: T) -> Bool` | `item in x` |
| `Convertible<From>` | `T.from(value: From) -> T` | `T(x)` |
| `Default` | `T.default() -> T` | map literals for your type, skipped JSON fields |
| `Encodable`, `Decodable` | nothing: derived. Or `toJson` and `T.fromJson` | JSON, and passing values to the host |
| `Disposable` | `dispose(self)`, on a shared struct | [cleanup](/reference/disposal/) |
| `Awaitable<T>` | `onAwait(self, done)` | [`await x`](/reference/futures/#your-own-awaitable), a `select` case |
| `Sendable`, `Inert`, `DataKind<…>` | nothing: derived | conditions about [marks](/reference/marks/) |

`==` works on every type and can't be declared.

## Text

`toString` is the one place a type says how it is written. An optional of a `Stringable` type is written as its value, or `none`.

`parse` returns an `Err` for text it can't read. `Error.unparsed(text, "a Version")` makes the usual message.

## Loops

`iterate` gives a function that hands out one item per call: `Next(item)`, then `Done`. Often you can pass on another type's:

```ista
struct Playlist { songs: Array<String> }

fn iterate(self: Playlist) -> fn() -> Step<String>: self.songs.iterate()

struct Countdown { from: Int }

fn iterate(self: Countdown) -> fn() -> Step<Int>:
  let left = self.from
  fn(): {
    if left == 0: return Done
    left -= 1
    Next(left + 1)
  }

fn example() -> Array<Int>: [for n in Countdown{from: 3}: n]     # [3, 2, 1]
```

A loop runs over what the value was when it started. Changing the array inside the loop doesn't change the loop. Only the loop's position is saved at an `await`, never a list of what is left.

## Conversions

Use `from` for a conversion that can't fail, so `Celsius(f)` reads well. For one that can, declare an ordinary function that returns a `Result`.

```ista
struct Celsius { degrees: Float }
struct Fahrenheit { degrees: Float }

fn Celsius.from(value: Fahrenheit) -> Celsius:
  Celsius{degrees: (value.degrees - 32) * 5 / 9}

fn example() -> Celsius: Celsius(Fahrenheit{degrees: 212.0})
```

## JSON

`Encodable` and `Decodable` come from [`/std/json`](/std/json/), so import them to name them. Structs, enums and tuples get both without a word. [Values at the boundary](/reference/externs/#values-as-json) shows what they produce.
