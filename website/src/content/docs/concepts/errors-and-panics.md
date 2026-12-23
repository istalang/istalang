---
title: Errors and panics
description: Return a Result for what can go wrong in the world. Panic for a bug. A panic freezes the instance at its last save, so you can fix the cause and retry.
references:
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/03-literals-and-values/04-numbers.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/stdlib/runtime/runtime.ista
  - website/src/content/docs/how-to/fix-frozen.md
---

A declined card and a wrong index are both "errors", but they need different answers. One is an ordinary day, and your code should handle it. The other is a mistake in the code, and code can't handle its own mistakes.

| | An expected failure | A bug |
| --- | --- | --- |
| Example | a declined card, bad input, a service that is down | an index out of range, a state that "can't happen" |
| You write | `Err(…)` | `panic("…")` |
| Who deals with it | the caller | a person |
| What happens | the program goes on | the instance freezes at its last save |

There are no exceptions, so a function can't fail in a way its type doesn't show.

## Expected failures: `Result`

```ista
fn parseAmount(text: String) -> Result<Int>:
  const amount = Int.parse(text)?
  if amount <= 0:
    return Err(Error{message: "It must be positive.", code: "amount"})
  Ok(amount)
```

`Result<Int>` is either `Ok` with an `Int`, or `Err` with an `Error`. You have three ways to deal with one:

```ista
ista async fn claim(card: String, text: String) -> Result<String>:
  const amount = parseAmount(text)?             # 1. pass the failure on
  match charge(card, amount):                   # 2. handle both
    case Ok(receipt): log.info(`paid ${receipt}`)
    case Err(error): return Err(error)
  const note = try { noteOf(card) } catch fn(e): "none"   # 3. use something else
  Ok(note)
```

To carry on whatever happens, say so: `_ = charge(card, amount)`. Just writing `charge(card, amount)` and moving on is a compile error, since you may not have noticed that it can fail.

When there is only one thing to say about a failure, "it isn't there", return an optional instead: `names.at(9)` gives a `String?`. `?` works on those too.

### Your own error types

`Error` has a message and a code. When callers should tell failures apart, give them an enum, and `match` checks that they covered it:

```ista
enum Refusal { Declined(reason: String), LimitReached(limit: Int) }

fn authorize(amount: Int) -> Result<String, Refusal>:
  if amount > 5000: Err(LimitReached(5000)) else: Ok("ok")
```

## Bugs: `panic`

```ista
fn share(total: Int, people: Int) -> Int:
  if people == 0: panic("There must be someone to share with.")
  div(total, people)
```

The language panics by itself for the same kind of mistake: `names[9]` when there is no tenth name, `div(5, 0)`, a key a map doesn't have. (`5 / 0` gives a `Float`, which has a value for it: infinity.) Where a value may well be missing, ask for an optional instead: `names.at(9)`, or `ages.get("Lee")` for a map.

## What a panic does

It stops the instance, and only that one. Say it had waited three days, and then a line of code failed:

1. Everything since the last `await` is undone. The instance stands where it was last saved.
2. It is frozen there, with the message and the place in the code.
3. No cleanup runs, and nothing it holds is let go of.

Nothing is lost and nothing is half done, so somebody can look at it and choose. **Retry** runs the last stretch again, which is right when the cause was outside, such as a host that gave a wrong answer. **End** it, and it cleans up what it holds. [Look at a frozen instance](/how-to/fix-frozen/) shows both.

:::caution[Watch out]
An instance [stays on the version of the code it started with](/concepts/versions/). If the bug is in that code, a retry meets it again. Fix the code for new instances, and end this one.
:::

## Keep a panic in its place

When one part of a program may be wrong and the rest should go on, run that part as an instance of its own:

```ista
ista async fn summary(text: String) -> String:
  match await runtime.isolate { summarize(text) }:
    case Ok(short): short
    case Err(error): `no summary: ${error.message}`
```

Its panic arrives as an `Err`, and that instance is ended for you.

## See also

- [`Result`, `?` and `panic`](/reference/errors/), for every rule, [`try` and `catch`](/reference/errors/#try-and-catch) included.
- [Refuse bad input](/how-to/validate/) and [Retry a failing call](/how-to/retry/).
