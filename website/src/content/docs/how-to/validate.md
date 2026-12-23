---
title: Refuse bad input
description: How a program checks what a person typed and says what to change. Good input becomes a type of its own, so the rest of the program never checks again.
references:
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/05-declarations/02-structs.md
  - src/stdlib/regex/regex.ista
next:
  - how-to/json
  - reference/errors
  - std/regex
---

People mistype. A leave request arrives as two texts, an email address and a number of days, and either may be wrong. One function checks both where they come in, and gives a struct or an `Err`:

```ista
struct LeaveRequest { email: String, days: Int }

fn requestOf(email: String, days: String) -> Result<LeaveRequest>:
  if not isEmail(email):
    return Err(refusal("Enter an email address, such as sam@example.com."))
  match Int.parse(days):
    case Ok(count) if count in 1..=30: Ok(LeaveRequest{email, days: count})
    case _: Err(refusal("Enter a number of days from 1 to 30."))

fn isEmail(text: String) -> Bool: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text)

fn refusal(message: String) -> Error: Error{message, code: "input"}
```

- **The rest of the program takes a `LeaveRequest`,** so it needs no checks of its own.
- **The message is for the person who typed.** It says what to enter, not what went wrong inside.
- **`isEmail` uses a regular expression,** a pattern for text between two `/`. This one asks for something before an `@`, and a dot after it. [`/std/regex`](/std/regex/) has the rest.

Bad input is no bug, so it is never a `panic`. A [panic](/concepts/errors-and-panics/) would freeze the instance because somebody mistyped a number.

## Every problem at once

`requestOf` stops at the first problem. A form should show all of them, so collect them in a map from the field to its message:

```ista
fn problemsWith(email: String, days: Int) -> Map<String, String>:
  let problems: Map<String, String> = [:]
  if not isEmail(email):
    problems["email"] = "Enter an email address."
  if days not in 1..=30:
    problems["days"] = "Enter a number from 1 to 30."
  problems
```

`[:]` is an empty map. When all is well it stays empty, which `problemsWith(email, days) == [:]` tests.

## A value that can't be wrong

An email address goes through many functions, and a plain `String` doesn't show whether it was checked. A type of its own does:

```ista title="email.ista"
struct Email { _text: String, _checked: Unit }

fn Email.parse(text: String) -> Result<Email>:
  const address = text.trim()
  if isEmail(address): Ok(Email{_text: address, _checked: ()})
  else: Err(refusal("Enter an email address, such as sam@example.com."))

fn get text(self: Email) -> String: self._text
```

Names that begin with `_` are private to their file. Other files therefore can't build an `Email`, and get one from `Email.parse`. They read it with the [getter](/reference/methods/) `text`, as in `email.text`.

`_checked` holds nothing: `Unit` is the type whose only value is `()`. It is there because a struct with a single field can be built without naming the field. Without `_checked`, `Email{"nonsense"}` would work in every file.

This guards against mistakes, not against intent. A changed copy of an `Email` and `json.parse<Email>` still make one without the check, as [Structs](/reference/structs/) explains.

## What is already checked for you

What your host passes to a function is checked against the types of its parameters before your code runs. If a text comes where an `Int` should be, the host's call is refused with the place and the reason. [`json.parse`](/how-to/json/) checks JSON text in the same way.

So check only what a type can't say, such as a range, or that an order exists.
