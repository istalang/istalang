---
title: Literal types
description: A literal type is a type with a single value, such as the text "draft". Joined in a union, literal types make a closed list of allowed words or numbers.
references:
  - docs/spec/04-types/03-literal-types.md
---

An order's status is a text, but not any text. With the type `String`, a misspelled `"piad"` compiles and the order is lost to every search. A list of the allowed words lets the compiler check each one:

```ista
type Status = "draft" | "sent" | "paid"

fn label(status: Status) -> String:
  match status:
    case "draft": "Not sent yet"
    case "sent": "Waiting for payment"
    case "paid": "Done"

fn example() -> String: label("sent")
```

## A text or number as a type

A text, a whole number, `true` and `false` can each stand as a type. The `|` joins several into a [union](/reference/unions/).

A word outside the list is refused. A `match` that has every word needs no `case _:`, so adding a status later shows you each place that must handle it:

```ista error 5001
const wrong: Status = "piad"
```

## When a literal keeps its exact type

A `const` never changes, so it keeps the exact type. A `let` may get another value later, so it takes the general type:

```ista statements
const first = "draft"               # fits a Status
let second = "draft"                # a String
second = "anything"
let third: Status = "draft"         # a Status, since the type is written
third = "sent"
const open: Array<Status> = ["draft", "sent"]
```

A list takes the general type even in a `const`, and so does the result of a function whose result type you leave out. That is why `open` has its type written: without it, it would be an `Array<String>`.

## A status is a text, a text is no status

A `Status` can go wherever a `String` is expected. For a function such as `toUpperCase()`, put it in a `String` first: `const text: String = status`. The other way round, a text from outside must be tested first, because it could be anything:

```ista
fn statusOf(text: String) -> Status?:
  if text == "draft" or text == "sent" or text == "paid": text else: none
```

After these tests the compiler knows that `text` is one of the three words. A test for several words at once doesn't tell it so: after `case "draft" | "sent": text` or `text in ["draft", "sent"]`, the variable is still a `String`, and returning it is refused.

## A field that tells the members apart

Two structs can share a field with a different literal in each. Testing that field tells the compiler which struct it has:

```ista
struct Card { kind: "card", number: String }
struct Transfer { kind: "transfer", bank: String }

fn source(payment: Card | Transfer) -> String:
  if payment.kind == "card": payment.number else: payment.bank
```

This form is useful when the data comes from outside with such a field in it. For your own data, an [enum](/reference/enums/) is usually shorter.
