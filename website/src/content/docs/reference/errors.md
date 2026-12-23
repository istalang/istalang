---
title: Results and panics
description: A function that can fail returns a Result, which holds its value or an error, and callers handle it or pass it on. A panic is for bugs and stops the running work.
references:
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
---

Ista has no exceptions. A thrown exception is invisible in a function's type, so you learn of it when it happens. A `Result` is an ordinary value, so the type shows that a function can fail, and the compiler notices when nobody handles it:

```ista
fn parseAmount(text: String) -> Result<Int>:
  const amount = Int.parse(text.trim())?
  if amount <= 0:
    return Err(Error{message: `${amount} is no amount to pay.`, code: "amount"})
  Ok(amount)

ista async fn pay(id: String, text: String) -> Result<String>:
  const amount = parseAmount(text)?
  const receipt = (await askCard(id, amount))?
  Ok(`paid, receipt ${receipt}`)
```

`pay` reads an amount and charges it to a card. If either step fails, the `?` after it returns the error from `pay` at once.

## A function that can fail returns a `Result`

`Result<Int>` is an [enum](/reference/enums/) with two variants: `Ok(value)` when it worked and `Err(error)` when it didn't.

- **The error** is an `Error` unless you name another type. It has a `message` for people and a `code` for programs, and you give both.
- **A text as the error** needs its type written, `Result<Int, String>`. Then `Err("too much")` works. With only `Result<Int>` it is refused, with the message "Can't infer 'T' for 'Result.Err'", which doesn't name the cause.
- **Without a value to return,** the type is `Result<Unit>`, and the function ends with `Ok(())`.

A `Result` that nobody uses is an error, so a failure can't go unnoticed. `_ = save(x)` ignores one on purpose:

```ista error 5025
fn careless(text: String):
  parseAmount(text)
  log.info("done")
```

## Handling one

| Write | When |
| --- | --- |
| `match`, or `is Ok(x)` | the failure needs its own code |
| `f()?` | the caller should decide what to do |
| `try { … } catch …` | several steps share one answer, or a value takes the failure's place |
| `f()!` | it can't fail, and it would be a bug if it did |

This function uses the first, to turn both outcomes into a text:

```ista
fn describe(text: String) -> String:
  match parseAmount(text):
    case Ok(amount): `${amount} euros`
    case Err(error): "Refused: " + error.message
```

`f()!` panics with the error's text when it fails, and gets a warning outside tests. `??` is only for [missing values](/reference/optionals/), so it is refused on a `Result`. To put a value in a failure's place, write `try { Int.parse(text) } catch { 1 }`.

## Passing a failure on

`?` takes the value out of an `Ok`, or returns the `Err` from the function. The function's own result must be able to hold that error.

- **Awaited work** needs parentheses, as in `pay`: `(await askCard(id, amount))?`. The `?` is applied before `await`, so `await askCard(id, amount)?` tests the call that is still running. That gets a warning and passes nothing on.
- **In a function written in place,** `?` leaves only that function, not the one around it.
- **An `Err` never becomes `none` by itself,** because the reason would be lost. A `match` does it:

```ista
fn amountOrNone(text: String) -> Int?:
  match parseAmount(text):
    case Ok(amount): amount
    case Err(_): none
```

## Your own error types

A struct for each kind of failure can carry what the caller needs to know. A [union](/reference/unions/) of them, joined by `|`, lists what can go wrong, and a `match` must then cover each:

```ista
struct NotFound { id: String }
struct Declined { reason: String }

fn priceOf(id: String) -> Result<Int, NotFound>:
  if id == "": Err(NotFound{id}) else: Ok(100)

fn buy(id: String, limit: Int) -> Result<String, NotFound | Declined>:
  const price = priceOf(id)?                # passes a NotFound on
  if price > limit: return Err(Declined{reason: "over the limit"})
  Ok("bought")

fn answer(id: String) -> String:
  match buy(id, 50):
    case Ok(text): text
    case Err(NotFound{id}): `there is no ${id}`
    case Err(Declined{reason}): reason
```

## `try` and `catch`

`try` runs a block of steps. If one fails, the function after `catch` gets the error, and its value takes the block's place:

```ista
fn sum(first: String, second: String) -> Int:
  try {
    const a = parseAmount(first)?
    const b = parseAmount(second)?
    Ok(a + b)
  } catch fn(error): 0
```

- A `?` in the block goes to the handler and not out of `sum`. So does an `Err` as the block's last value.
- The block ends with `Ok(…)`, since it gives a `Result` like a function that can fail. It can't contain `return`.
- `catch { 0 }` is enough when you don't need the error.
- A block that gives an optional works too. Its handler runs when the value is `none`.
- The handler can't use `await`.

Awaited work can also be cancelled, when nothing holds it any longer. The whole `try` is then awaited, and the error may be `Cancelled` too. So `error.message` alone is refused, and a `match` covers both:

```ista
ista async fn receipt(id: String, amount: Int) -> String:
  await try { await askCard(id, amount) } catch fn(problem): match problem:
    case Cancelled: "called off"
    case Error as error: error.message
```

[Your own cleanup](/reference/cleanup/) says when that happens.

## `panic`

`panic("…")` is for what should never happen: a bug, not a failure somebody can answer. It freezes the instance, the running piece of work, [at its last save](/concepts/errors-and-panics/). No `catch` sees it.

These are the most common panics of the language itself:

| What panics | Safe form |
| --- | --- |
| `xs[i]` outside a list or a text | `xs.at(i)` gives `none` |
| `map[key]` without that key | `map.get(key)` gives `none` |
| `div`, `floorDiv`, `%` or `mod` by zero | test the divisor first |
| `value!` on `none` or an `Err` | `??`, `?` or `match` |
| a function that calls itself too deeply | a loop |

To run code that may panic without freezing the caller, use [`await runtime.isolate(…)`](/std/runtime/). It runs the code in an instance of its own and gives a panic as an `Err`.

## Where an error came from

`error.trace` lists the functions that were running when the `Error` was made, the nearest first. You don't give it, and it is empty in a program built for release.

To say more on the way up, copy the error with another message. The copy keeps the trace:

```ista
fn labelled(text: String) -> Result<Int>:
  match parseAmount(text):
    case Ok(amount): Ok(amount)
    case Err(error): Err(Error{...error, message: "Amount: " + error.message})
```
