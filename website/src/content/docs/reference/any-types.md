---
title: Values of different types together
description: The type any(Notifier) holds a value of any type that meets the trait Notifier. It is for values of different types in one list or field, chosen while the program runs.
references:
  - docs/spec/08-generics-and-traits/03-trait-objects.md
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
---

When an order ships, several people are told, some by email and some by text message. Both types have a `send`, yet they can't stand in one list, because a list has one item type:

```ista error 5301
struct Email { address: String }
struct Sms { number: String }

fn send(self: Email, text: String): sendEmail(self.address, text)
fn send(self: Sms, text: String): sendText(self.number, text)

fn announce():
  for person in [Email{address: "sam@example.com"}, Sms{number: "555"}]:
    person.send("Your order has left.")
```

An `Array<Email | Sms>` would do for these two. But a third way to reach people would then change that type wherever it is written. What the list needs to know is only that each item can be sent to.

## `any(Notifier)`

A [trait](/reference/traits/) names that function, and `any(…)` makes a type of it, for a value of *any* type that meets the trait:

```ista
struct Email { address: String }
struct Sms { number: String }

trait Notifier:
  fn send(self: Self, text: String)

fn send(self: Email, text: String): sendEmail(self.address, text)
fn send(self: Sms, text: String): sendText(self.number, text)

fn announce(people: Array<any(Notifier)>, text: String):
  for person in people: person.send(text)

fn shipped():
  announce([Email{address: "sam@example.com"}, Sms{number: "555"}], "Your order has left.")
```

A value goes into an `any(Notifier)` by itself where one is expected. An `Array<Email>` can be passed to `announce` too. A new type with a `send` works without a change here.

- **Several traits** are joined with `&`: `any(Notifier & Stringable)`.
- **An optional one** is `any(Notifier)?`.
- **Fields** can be asked for in place of functions, and then be read: `any({ name: String })`.

## Generic or `any`?

Both `<N: Notifier>` and `any(Notifier)` accept every type with a `send`. They differ in when the type is known:

| | `<N: Notifier>` | `any(Notifier)` |
| --- | --- | --- |
| The type is known | at each call, while compiling | while the program runs |
| A list holds | one type: all `Email`, or all `Sms` | a mix |
| The caller gets back | the type it gave | an `any(Notifier)` |
| Functions without a value, `N.zero()` | work | don't |

Choose `any` for a mix, and the generic function for everything else.

## Calling and reading through it

You can call the trait's functions and read its getters, and nothing else, even if you know that an `Email` is inside. What you read can't be assigned to.

`==` works between two of them. They are equal when the types inside are the same and the values are equal.

## Finding out what is inside

A `match` or an `is` on the type gives the value back as what it is:

```ista
fn target(person: any(Notifier)) -> String:
  match person:
    case Email as email: email.address
    case Sms as sms: sms.number
    case _: "somebody"
```

`case _:` is always needed, because another file may add a type that you don't know of.

You can also ask whether the value meets another trait, for a function that only some types have:

```ista
trait Priced:
  fn price(self: Self) -> Int

fn price(self: Sms) -> Int: 1

fn cost(person: any(Notifier)) -> Int: if person is any(Priced) as paid: paid.price() else: 0
```

A generic type such as `Page<T>` can't be tested for. The pattern can't say which `T`, and the value inside could have any.

## Which traits can't be used so

Two items of an `Array<any(Comparable)>` might be a number and a text, and no function compares those. So `any` refuses a trait whose functions need to know the type inside:

```ista error 5150
fn sorted(items: Array<any(Comparable)>): ()
```

This happens when a function of the trait

- takes a second `Self`, as `op_compare` does,
- gives a `Self`, such as `fn copy(self: Self) -> Self`,
- names [a type that belongs to `Self`](/reference/associated-types/), such as `Self.Data?`,
- or has no value to be called on, such as `fn Self.default() -> Self`.

The way out is a second trait for the mixed list, whose functions name only plain types. Here a template can be copied, which rules `Template` out, but `Notifier` alone still works:

```ista
trait Template extends Notifier:
  fn copy(self: Self) -> Self

fn copy(self: Email) -> Email: self

fn sendTwice<T: Template>(template: T, text: String): announce([template, template.copy()], text)
```

## Sending one, and JSON

Another instance can only be given [values that can leave this one](/reference/sendable-values/). An `any(Notifier)` might hold one that can't, so the type has to promise it: `any(Notifier & Sendable)`. Then only values that can be sent go in.

An `any(…)` is never read from JSON, because the text doesn't say which type to build. An `any(Encodable)` can be written as JSON, and gives what the value inside would.
