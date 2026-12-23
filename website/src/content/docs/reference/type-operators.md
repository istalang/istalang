---
title: The algebra of types
description: Types can be combined as sets are, such as Int - 0 for every whole number but zero. This is the list of all the ways to make one type from others, and how each is read aloud.
references:
  - docs/spec/04-types/02-unions.md
  - docs/spec/04-types/03-literal-types.md
  - docs/spec/05-declarations/02-structs.md
  - docs/spec/04-types/06-type-aliases.md
  - docs/spec/08-generics-and-traits/03-trait-objects.md
---

Dividing by zero panics, which freezes the running work. So a function that divides has to say what happens when it is given a zero:

```ista
fn share(total: Int, people: Int) -> Int?:
  if people == 0: return none
  div(total, people)
```

Now every caller gets an `Int?` and must handle a `none`, even one that has already checked the number. The function knows what it needs, a number that isn't zero, but the type `Int` can't say that. `Int - 0` can:

```ista
fn divide(total: Int, by: Int - 0) -> Int: div(total, by)

fn example() -> Int: divide(90, 3)
```

## Every way to make a type

A type is a set of values, and most of these make a new set from others:

| Write | Read it as | Page |
| --- | --- | --- |
| `Int \| String` | an `Int` or a `String` | [Unions](/reference/unions/) |
| `Int?` | an `Int` or `none` | [Optionals](/reference/optionals/) |
| `"draft"` | the text "draft" and no other | [Literal types](/reference/literal-types/) |
| `Int - 0` | an `Int` that isn't 0 | below |
| `T & any(Stringable)` | a `T` that can also be written as text | below |
| `any(Notifier & Priced)` | a value of any type with both traits | [Values of different types together](/reference/any-types/) |
| `keyof(Order)` | the name of a field of `Order` | [Field names as values](/reference/field-keys/) |
| `Order["id"]` | the type of the field `id` in `Order` | the same page |
| `typeof(settings)` | the type that `settings` has | the same page |
| `{ [F in keyof(Order)]: Int }` | for each field name of `Order`, an `Int` | [Struct types from other structs](/reference/mapped-types/) |
| `match T: …` | the type of the first case that `T` fits | [Types chosen by a match](/reference/type-matches/) |

`?` binds first, then `-`, `&` and `|`, and last the `->` of a function type. So `fn() -> Int?` is a function that may give `none`, and a function that may itself be missing is `(fn() -> Int)?`.

## All but some values

`A - B` is every value of `A` that isn't one of `B`:

| Type | Its values |
| --- | --- |
| `Status - "paid"` | `"draft"` and `"sent"` |
| `Int - 0` | every whole number but 0 |
| `T - None` | those of `T` without `none` |

What stands after the `-` must be something a test can find while the program runs: a literal, a type's name, `None`, or a union of these. `Int? - Array<Int>` is refused, because no test tells what a list was meant to hold.

## Proving it

A plain `Int` might be zero, so it doesn't fit:

```ista error 5001
fn average(total: Int, count: Int) -> Int: divide(total, count)
```

You prove that it isn't by testing it. After the test, the compiler has [narrowed](/reference/narrowing/) `count` to what is left:

```ista
fn average(total: Int, count: Int) -> Int:
  if count == 0: return 0
  divide(total, count)                     # count is an Int - 0 here
```

The test stands once, where somebody knows what zero should mean. `divide` and whatever it calls need no test of their own, and nobody can forget it.

A sum such as `count + 1` is an `Int` again, since the compiler doesn't calculate with the values.

## Both at once

`A & B` is every value that is an `A` and also a `B`. It is mostly for generic code, which can add a promise to a `T` that it knows nothing about:

```ista
fn described<T>(value: T) -> String:
  if value is any(Stringable): labelled(value) else: "something"

fn labelled<T>(value: T & any(Stringable)) -> String: `it is ${value}`
```

The test makes `value` a `T & any(Stringable)`: still the caller's own type, and now also one that can be written as text.

With sets of words it gives those in both: `Status & ("paid" | "late")` is `"paid"`. The fields of such a value can be read but not changed, because one of the two sides may allow less than the other.

If no value can be both, the type is an error where you write it, as with `Int & String`.

:::note
Between [conditions](/reference/type-conditions/), as in `T: Comparable & Stringable`, the `&` joins two demands on a type. The idea is the same: both must hold.
:::

## Where you meet them without writing them

You may never write either sign and still see them, because every test makes such a type. They stand in messages and in what an editor shows for a variable:

```ista error 5001
fn write(text: String): ()

fn number(count: Int):
  if count != 0: write(count)

fn anything<T>(value: T):
  if value is any(Stringable): write(value)
```

The first message says "a `String` was expected, and here is an `Int` that isn't 0". The second says "here is a `T` that can be written as text". In both, the part after the sign only tells what an earlier test found out. The mistake is in the part before it: neither an `Int` nor a `T` is a `String`.
