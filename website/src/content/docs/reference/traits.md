---
title: Traits
description: A trait lists functions a type must have. A type meets it by having them, with nothing to declare.
references:
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/08-generics-and-traits/03-trait-objects.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/04-types/02-unions.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
next:
  - reference/built-in-traits
  - reference/type-conditions
  - reference/generics
---

```ista
trait Notifier:
  """Can reach a person."""
  fn send(self: Self, text: String) -> String

struct Email { to: String }
struct Sms { number: String }

fn send(self: Email, text: String) -> String: `email to ${self.to}: ${text}`
fn send(self: Sms, text: String) -> String: `sms to ${self.number}: ${text}`

fn sendTwice<N: Notifier>(notifier: N, text: String) -> Array<String>:
  [notifier.send(text), notifier.send(text)]

fn broadcast(all: Array<any(Notifier)>, text: String) -> Array<String>:
  [for notifier in all: notifier.send(text)]

fn example() -> Array<String>:
  broadcast([Email{to: "ada"}, Sms{number: "555"}], "Hi")
```

There is no `impl`. `Email` meets `Notifier` because a fitting `send` exists. To have the compiler confirm it, write [`implements Notifier`](/reference/structs-and-tuples/#checking-what-it-can-do) on the struct.

## Two ways to use one

| Write | Means | Choose it when |
| --- | --- | --- |
| `<N: Notifier>` | one type, known at each call | you return the same type, or call the trait's static functions |
| `any(Notifier)` | a value of any such type, decided while running | you mix types in one array or field |

## What a trait can ask for

```ista
trait Figure:
  fn area(self: Self) -> Float           # a function
  fn get label(self: Self) -> String     # a value read with a dot
  fn Self.unit() -> Self                 # a static function

trait Labelled extends Stringable:       # everything Stringable asks, too
  fn get label(self: Self) -> String
```

- `Self` is the type that meets the trait.
- Parameters can't have defaults.
- A `get` is met by a field or by a [getter](/reference/structs-and-tuples/#getters). A shared struct needs the getter, since its fields are read with `->`. A trait never asks for a *stored* field; a [shape](/reference/type-conditions/#shapes) does.
- A trait can't give a default body. Write an ordinary generic function for shared code: `fn sendAll<N: Notifier>(…)`.
- Traits take type parameters, with defaults: `trait Source<T>`.
- `extends` joins others with `&`. Members stand one per line, or in braces with commas.
- On a function: `async`, `ista` or `live` are part of what is asked. See [Marks](/reference/marks/#in-traits).

### Types a trait requires

`type Key` asks the type to name one, with a condition if you like:

```ista
trait Keyed:
  type Key: Stringable
  fn key(self: Self) -> Self.Key

struct User:
  id: Int
  type Key = Int

fn key(self: User) -> Int: self.id

fn index<T: Keyed>(items: Array<T>) -> Map<T.Key, T>:
  let found: Map<T.Key, T> = [:]
  for item in items: found[item.key()] = item
  found
```

## Where the functions must be

They stand in the file that declares the type, or in the file that declares the trait. Nowhere else counts, so a type behaves the same in the whole program.

That lets you give your own trait to a type you don't own, such as `String`. It doesn't let you give someone else's trait to someone else's type. Pass a function there instead.

A function fits if it takes at least what the trait gives it and gives at least what the trait asks. So one that returns an `Int` meets a trait asking for an `Int?`.

## Unions and optionals

A union meets a trait when each of its members does, so `x.toString()` works on an `Int | String`. That holds for the traits that can [follow `any`](#any). Others, such as `Comparable`, need functions declared for the union itself.

A function declared for a generic optional, `fn describe<T>(self: T?)`, is for the optional, not for `T`.

## `any`

A value goes into an `any(…)` by itself where one is expected. Join traits with `&`: `any(Notifier & Stringable)`. Its optional is `any(Notifier)?`.

Take a value out by testing its type. The types inside are never all known, so a `match` ends with `case _`:

```ista
fn text(value: any(Stringable)) -> String:
  match value:
    case Int as n: `the number ${n}`
    case String as s: s
    case _: value.toString()
```

**Which traits can follow `any`:** those where each function takes `Self` first and nowhere else, not even as `Self.Key`. `any(Comparable)` can't work, since comparing needs two values of one type. `any(Default)` can't either, since its function is static.

- `==` compares the types, then the values. An `any` can be a map's key.
- To send it to another instance, a trait in it must promise that: `any(Notifier & Sendable)`, or `any(Encodable)`.
- It has no JSON form. `any(Encodable)` writes the value inside, and nothing reads back into an `any`.
- A generic type can't be tested for inside one, since its arguments aren't known there.
