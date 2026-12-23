---
title: Values that may be missing
description: A type with a question mark, such as String?, holds a value or none. It is for whatever may be missing, and the compiler makes sure a missing value is handled before it is used.
references:
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/04-types/02-unions.md
  - docs/spec/11-control-flow-and-patterns/03-patterns.md
next:
  - reference/narrowing
---

A customer may have no email. In many languages, forgetting that case fails only while the program runs. In Ista the type says it, so using a value that may be missing as if it were there doesn't compile:

```ista
struct Customer { name: String, email: String? }
struct Order { id: String, total: Int, customer: Customer }

fn addressOf(customer: Customer) -> String:
  if customer.email is None: return "no address"
  customer.email.toLowerCase()              # a String from here on

const sam = Customer{name: "Sam", email: "sam@example.com"}
const dana = Customer{name: "Dana", email: none}
```

## `T?` and `none`

`String?` is called an **optional**: a `String`, or `none` when it is missing. There is no wrapper around the value, so `sam` takes its text as it is. A field of such a type is still written when you build the struct, unless it has [a default](/reference/structs/).

An optional can't stand where its value is needed:

```ista error 5001
fn wrong(customer: Customer): sendEmail(customer.email, "Hello")
```

## Test it, then use it

After a test, the compiler knows that the value is there. You can use it inside the `if`, or leave the function early and use it below, as `addressOf` does:

```ista
fn greet(customer: Customer):
  if customer.email is not None: sendEmail(customer.email, "Hello")
```

In a `match`, `case None:` comes first, and a name after it takes the value: `case email:`.

## A value in its place

`email ?? "unknown"` gives the email, or the value on the right when it is missing. The right side is worked out only then.

`??` is applied after nearly every other operator, so it needs parentheses beside `+` or `>`. Without them, `discount ?? 0 + 1` would mean `discount ?? (0 + 1)`:

```ista
fn withFee(discount: Int?) -> Int: (discount ?? 0) + 1
```

## Reaching inside

`?.` reads a field or calls a method if the value is there. If it isn't, the rest of the chain is skipped and the whole gives `none`:

```ista
fn emailFor(id: String) -> String?: findOrder(id)?.customer.email

fn shortEmail(id: String) -> String?: findOrder(id)?.customer.email?.trim()
```

`findOrder` may find no order, so `?.` follows it. The `customer` of an order is always there and takes a plain dot. The `email` may be missing itself, so what comes after it needs another `?.`.

- A list that may be missing is read with `items?.[0]`, and a function that may be missing is called with `button.onClick?.()`.
- A chain only reads. To change something inside, test first and then assign.

## Passing a missing value on

`?` after an optional gives its value, or leaves the function at once with `none`. The function's result must be optional too:

```ista
fn domain(customer: Customer) -> String?:
  const email = customer.email?
  email.split("@").at(1)
```

## When you are sure

`email!` gives the value and [panics](/concepts/errors-and-panics/), which stops the program as a bug does, when it is missing. It gets a warning outside tests, because `??`, `?` or a test nearly always says better what should happen.

`??`, `?.`, `?` and `!` also get a warning on a value that can never be missing, since they do nothing there.

## There is no optional of an optional

`T??` is the same as `T?`, because `none` has only one meaning. A map whose values may be `none` shows it:

```ista statements
const emails: Map<String, String?> = ["Dana": none]
const dana = emails.get("Dana")        # none: the stored value
const sam = emails.get("Sam")          # none: no such key
const known = "Dana" in emails         # true
```

`get` gives `none` in both cases, so `in` is the way to ask whether a key is there.

When a value is missing for a reason the caller should know, return a [`Result`](/reference/errors/) instead.
