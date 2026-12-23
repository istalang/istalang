---
title: Traits the language uses
description: Some traits belong to the language itself. A type that has their functions can be written into text, looped over, converted to and searched with in, as the built-in types can.
references:
  - docs/spec/08-generics-and-traits/04-built-in-traits.md
  - docs/spec/08-generics-and-traits/02-traits.md
next:
  - reference/awaitables
---

A playlist is a name and a list of songs. Whoever prints one or goes through it has to know how it is built:

```ista
struct Song { title: String, seconds: Int }
struct Playlist { name: String, songs: Array<Song> }

fn announce(playlist: Playlist) -> String:
  let seconds = 0
  for song in playlist.songs: seconds += song.seconds
  `${playlist.name}, ${playlist.songs.length()} songs, ${seconds} seconds`
```

If the playlist also gets songs from somewhere else one day, each such place changes. Three small functions beside the type let others write `${playlist}`, `for song in playlist` and `"Hello" in playlist`:

```ista
fn toString(self: Playlist) -> String: `${self.name}, ${self.songs.length()} songs`
fn iterate(self: Playlist) -> fn() -> Step<Song>: self.songs.iterate()
fn includes(self: Playlist, title: String) -> Bool: self.songs.some { it.title == title }

fn announce(playlist: Playlist) -> String:
  let seconds = 0
  for song in playlist: seconds += song.seconds
  `${playlist}, ${seconds} seconds`
```

## The traits and what they switch on

Each part of the language that works on many types asks for a [trait](/reference/traits/). You declare the function, in the file of your type, and get what is on the right:

| Trait | Declare | You get |
| --- | --- | --- |
| `Stringable` | `toString(self) -> String` | `${x}`, `String(x)`, `"…" + x`, a map's keys in JSON |
| `Parsable` | `T.parse(text: String) -> Result<T>` | `T.parse(…)` in generic code, a map's keys from JSON |
| `Iterable<T>` | `iterate(self) -> fn() -> Step<T>` | `for item in x`, `[for item in x: …]`, `[...x]` |
| `Container<T>` | `includes(self, item: T) -> Bool` | `item in x`, `item not in x` |
| `Convertible<From>` | `T.from(value: From) -> T` | `T(value)` |
| `Default` | `T.default() -> T` | an empty one in generic code, for a skipped JSON field, and for a map literal |
| `Comparable`, `Addable`, `Indexable` and others | `op_compare`, `op_add`, `op_index`, … | [operators](/reference/operator-functions/) |
| `Encodable`, `Decodable` | nothing, or `toJson` and `T.fromJson` | [JSON](/reference/json-values/) |
| `Disposable` | `dispose(self)`, on a shared struct | [cleanup](/reference/disposable-types/) |
| `Awaitable<T>` | `onAwait(self, done)` | [`await x`](/reference/awaitables/), a `select` case |

`==` isn't in the table: it works on every type, and none can change it.

## As text

`toString` is the one place where a type says how it is written, so a template, `String(x)` and `+` all agree. A type without one is refused in a template.

An optional needs nothing of its own. A `Playlist?` is written as its playlist, or as `none`.

## In a `for` loop

`iterate` gives a function that hands out one item each time it is called: `Next(item)`, and `Done` when there are no more. Often another type's will do, as `self.songs.iterate()` above. Written out, one looks like this:

```ista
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

The loop calls `iterate` once and then calls what it gave until that says `Done`. The variable `left` belongs to that one function, so two loops over the same countdown don't disturb each other.

A loop goes over the value as it was when the loop began. Changing the playlist inside the loop doesn't change which songs come. At an `await` in the loop, only its position is saved, never a list of what is left.

## From another type

Between two types that say the same thing, a conversion reads best as `Celsius(outside)`. The function behind it is `from`:

```ista
struct Celsius { degrees: Float }
struct Fahrenheit { degrees: Float }

fn Celsius.from(value: Fahrenheit) -> Celsius: Celsius{degrees: (value.degrees - 32) * 5 / 9}

fn example() -> Celsius: Celsius(Fahrenheit{degrees: 212.0})     # 100 degrees
```

`from` is for a conversion that can't fail. Reading a text can, so `parse` gives a `Result`. `Error.unparsed` makes the usual message, here "'abc' is not a Song.":

```ista
fn Song.parse(text: String) -> Result<Song>:
  match text.split("|"):
    case [title, seconds]: Ok(Song{title, seconds: Int.parse(seconds)?})
    case _: Err(Error.unparsed(text, "a Song"))
```

## An empty one

Generic code can't build a `T` it knows nothing about. With `T: Default` it can ask for one:

```ista
fn Playlist.default() -> Playlist: Playlist{name: "New playlist", songs: []}

fn orDefault<T: Default>(value: T?) -> T: value ?? T.default()

fn opened(last: Playlist?) -> Playlist: orDefault(last)
```

Reading JSON uses it too, for a field that is marked as skipped and has no default of its own.

## Membership

`"Hello" in playlist` calls `includes(playlist, "Hello")`. You choose what counts as being in it: for this playlist a title, for a map its keys.

## Derived for you

Four traits need no function, because the compiler sees from a type's fields whether it meets them. `Sendable` and `Inert` say whether a value [can leave its instance](/reference/sendable-values/), or holds anything that must be cleaned up. `Encodable` and `Decodable` say whether it can be [written as JSON](/reference/json-values/) and read back.
