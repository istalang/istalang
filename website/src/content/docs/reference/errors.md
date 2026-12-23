---
title: Result, ? and panic
description: A function that can fail returns a Result. ? passes a failure on, try and catch handle it in place, and panic is for bugs.
references:
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - concepts/errors-and-panics
  - how-to/validate
  - std/types/result
---

```ista
struct Line { item: String, count: Int }

fn parseLine(text: String) -> Result<Line>:
  const parts = text.split(":")
  if parts.length() != 2:
    return Err(Error{code: "line", message: `'${text}' needs one colon.`})
  Ok(Line{item: parts[0], count: Int.parse(parts[1].trim())?})

fn describe(text: String) -> String:
  match parseLine(text):
    case Ok(line): `${line.count} × ${line.item}`
    case Err(error): "Skipped: " + error.message
```

There are no exceptions. A failure is a value, and the return type shows it.

## `Result`

`Result<T, E>` is `Ok(value: T)` or `Err(error: E)`. `E` is `Error` unless you say otherwise: a struct with a `message`, a `code`, and a `trace` filled in for you.

Your own error types carry more. A union says which failures are possible, and a `match` must then handle each:

```ista
struct NotFound { id: String }
struct Declined { reason: String }

fn find(id: String) -> Result<Int, NotFound>:
  if id == "": Err(NotFound{id}) else: Ok(100)

fn pay(id: String) -> Result<String, NotFound | Declined>:
  const amount = find(id)?               # a NotFound is passed on
  if amount > 50: return Err(Declined{reason: "limit"})
  Ok("paid")
```

A `Result` you don't use is an error. To ignore one on purpose, write `_ = save(x)`.

## Four ways to handle one

| Write | When |
| --- | --- |
| `match` or `is Ok(x)` | the failure needs its own code |
| `f()?` | the caller should handle it |
| `try { … } catch fn(e): …` | several steps share one answer to failure |
| `f()!` | it can't fail, and it is a bug if it does: panics. Warned of outside tests |

## `?`

On a `Result`, `?` gives the value or returns the `Err`. On an optional, it gives the value or returns `none`. The function's return type must allow that.

It doesn't turn one into the other. Do that yourself:

```ista
fn required(value: Int?) -> Result<Int>:
  match value:
    case None: Err(Error{code: "missing", message: "A number is missing."})
    case v: Ok(v)
```

Inside a lambda or a block, `?` leaves the lambda, not the function around it.

## `try` and `catch`

`try` runs a block. If it ends in an `Err` or `none`, or a `?` in it leaves early, `catch` gives the value instead:

```ista
fn total(first: String, second: String) -> Int:
  try {
    const a = Int.parse(first)?
    const b = Int.parse(second)?
    Ok(a + b)
  } catch fn(e): 0
```

- The block must be able to fail: it gives a `Result` or an optional. End it with `Ok(…)`. Only a block with `await` may give any value, since it can be cancelled.
- The whole gives the block's value, or what `catch` gives. Together they may be a union.
- `catch { … }` works too, when you don't need the error. For a block that gives an optional, the error is `None`.
- A block giving a `Result` that may also be `none` needs a `match` instead. So does a generic one, where a type parameter decides whether it can fail.
- A `try` without `catch` is an error. `catch` can't `await`, and never sees a panic.

With `await` in the block, await the whole. Then `catch` also runs when the work is **cancelled**, with `Cancelled` as its error:

```ista
ista async fn deliver(item: String) -> String:
  await try {
    await ship(item)
  } catch fn(e): match e:
    case Cancelled: "called off"
    case Error as error: error.message
```

## `panic`

`panic("…")` stops the whole instance. Use it for what should never happen. The language panics too: an index outside an array, a missing map key, a division by zero, a `!` on nothing.

- Nothing since the last `await` is saved.
- The instance is frozen as it was then. It isn't cleaned up, and no `catch` or `onExit` runs.
- Someone who operates the program can look at it, fix the cause and [retry it, or end it](/how-to/fix-frozen/).
- Other instances go on.

To keep a panic from freezing the caller, run the work apart: [`await runtime.isolate(f)`](/std/runtime/) gives an `Err` instead.

Safe forms that give an optional: `xs.at(i)`, `map.get(key)`.

## Traces

`error.trace` lists the functions that were running where the `Error` was made, the nearest first. Copying an error with `Error{...error, message: "…"}` keeps it. A program built with `--release` has empty traces.
