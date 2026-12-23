---
title: Refuse bad input
description: Turn input into a type that can only hold good values, and return an Err that tells the person what to change.
references:
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/05-declarations/02-structs.md
  - src/stdlib/regex/regex.ista
---

```ista
struct Request { email: String, days: Int }

fn requestOf(email: String, days: String) -> Result<Request>:
  if not isEmail(email):
    return Err(refusal("Enter an email address, such as sam@example.com."))
  match Int.parse(days):
    case Ok(count) if count in 1..=30: Ok(Request{email, days: count})
    case _: Err(refusal("Enter a number of days from 1 to 30."))

fn isEmail(text: String) -> Bool: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(text)

fn refusal(message: String) -> Error: Error{code: "input", message}
```

Check once, where the input comes in, and give back a struct. The rest of the program takes a `Request` and never checks again.

Write the message for the person who typed it: what to enter, not what was wrong inside.

## All the problems at once

A form should show every mistake in one go. Collect them:

```ista
fn problemsWith(email: String, days: Int) -> Map<String, String>:
  let problems: Map<String, String> = [:]
  if not isEmail(email):
    problems["email"] = "Enter an email address."
  if days not in 1..=30:
    problems["days"] = "Enter a number from 1 to 30."
  problems
```

When all is well, the map is empty: `problemsWith(email, days) == [:]`.

## A type that can't be wrong

When a rule belongs to a value everywhere, give the value a type of its own and make `parse` the way in:

```ista
struct Iban { _text: String }

fn Iban.parse(text: String) -> Result<Iban>:
  const compact = text.replaceAll(" ", "").toUpperCase()
  if /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact): Ok(Iban{_text: compact})
  else: Err(refusal("Enter an IBAN, such as DE89 3704 0044 0532 0130 00."))

fn toString(self: Iban) -> String: self._text
```

A field whose name starts with `_` is private to its file, so other files get an `Iban` only through `parse`.

## Input from outside the program

What your host passes to a function is checked against its parameters before your code runs. Text and numbers of the wrong type never arrive: the host's call is refused, with the place and the reason. So check only what a type can't say, such as a range, or that an order exists.

For JSON text, [`json.parse`](/how-to/json/) does the same check.

## Not a panic

Bad input is no bug. Return an `Err`. A [panic](/concepts/errors-and-panics/) would freeze the workflow because somebody mistyped a number.

## See also

- [`Result` and `?`](/reference/errors/), for passing an error on.
- [`/std/regex`](/std/regex/), for what a pattern can contain.
