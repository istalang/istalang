---
title: Unions
description: A union is a type whose values are those of several types, such as Email | Phone. It is for a value that may be one of several things which already have types of their own.
references:
  - docs/spec/04-types/02-unions.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/08-generics-and-traits/05-type-conditions.md
---

A shop reaches a customer by email or by phone, and each needs different data. One struct for both would have fields that are sometimes empty. With a union, a value is one or the other, and the compiler makes you find out which before you use it:

```ista
struct Email { address: String, name: String }
struct Phone { number: String, name: String }

type Contact = Email | Phone

fn reach(contact: Contact, text: String):
  match contact:
    case Email as email: sendEmail(email.address, text)
    case Phone as phone: sendText(phone.number, text)

fn example(): reach(Phone{number: "+31 20 123", name: "Sam"}, "Your order has left.")
```

## One of several types

`Email | Phone` is read "an `Email` or a `Phone`", and `type` gives it a shorter name. The types in it are its members. Any type can be one, and their order and repeats don't matter.

A value of a member goes in as it is, like the `Phone` in `example`. An optional is a union too: `String?` is `String | None`.

## Taking one apart

`match` tells the members apart. `case Email as email` fits an `Email` and names it. A member without a case is an error:

```ista error 5400
fn addressOf(contact: Contact) -> String:
  match contact:
    case Email as email: email.address
```

[Patterns](/reference/patterns/) has the other forms, and the test for a single member: `if contact is Email as email: …`.

## What all members share

A field that every member has can be read without a test. Here both have a `name`:

```ista
fn greeting(contact: Contact) -> String: `Dear ${contact.name}`
```

If the field's types differ, the result is a union of them. It can be read this way but not changed.

A function that every member has works on the union when it belongs to a [trait](/reference/traits/), a list of functions a type can have. `toString`, which gives a value as text, is one of these.

## Never invented

When two branches give different types, the compiler doesn't make a union of them, because the difference may be a mistake:

```ista error 5005
fn place(first: Bool):
  const position = if first: 1 else: "last"
```

If you mean it, write the type: `const position: Int | String = …`. Only `none` needs no such word: `if first: 1 else: none` is an `Int?`.

## In generic code

A [generic function](/reference/generics/) takes a type that its caller decides, here called `P`. The [condition](/reference/type-conditions/) after the colon says what `P` must be: a struct with the fields of one line or of the other. A test on the field they share tells which:

```ista
fn fee<P: { kind: "card", total: Int } | { kind: "transfer", bank: String }>(payment: P) -> Int:
  if payment.kind == "card": div(payment.total, 50) else: 1
```

## A union or an enum?

| Choose | When |
| --- | --- |
| a union | the members are types already, and are also used on their own |
| an [enum](/reference/enums/) | the cases belong together, have names, and mean little on their own |
