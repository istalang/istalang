---
title: Coming from Python
description: The shape is Python's. Types are checked before anything runs, values don't alias, and errors are returned.
references:
  - docs/spec/00-cheat-sheet/00-cheat-sheet.md
  - docs/spec/03-literals-and-values/04-numbers.md
  - docs/spec/10-expressions-and-operators/02-operators.md
  - docs/spec/11-control-flow-and-patterns/01-conditionals-and-loops.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/07-variables-and-references/03-references.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/14-persistence/00-persistence.md
---

You can read most Istalang already. Here is a small function, with what a Python reader would ask about it:

```ista
struct Item { name: String, price: Int, qty = 1 }

fn total(items: Array<Item>) -> Int:
  let sum = 0                          # let can change, const can't
  for item in items:
    sum += item.price * item.qty
  sum                                  # the last value is returned
```

## The same

- Indentation makes blocks, and `#` starts a comment.
- `for x in xs`, `while`, `if`, `elif`, `and`, `or`, `not`.
- Comprehensions, with the loop first: `[for x in xs if x > 0: x * 2]`.
- Whole numbers have no size limit.

## Different

| In Python | In Istalang |
| --- | --- |
| `x = 1` | `let x = 1`, or `const x = 1` |
| `None`, `Optional[str]` | `none`, `String?` |
| `f"Hi {name}"` | `` `Hi ${name}` `` |
| `{"a": 1}` | `["a": 1]` |
| `{}` | `[:]` |
| `lambda x: x * 2` | `fn x: x * 2` |
| `class Point` with `@dataclass` | `struct Point { x: Int, y: Int }` |
| `raise` and `except` | return a `Result`, and pass a failure on with `?` |
| `typing.Protocol` | `trait` |
| `with open(…)` | a value is cleaned up when its block ends |
| `asyncio.create_task(f())` | `const task = f()` |

## What will trip you

### Changing a copy doesn't change the original

Two names never share one list. To give someone a copy to change, say so with `clone`:

```ista statements
const first = [1, 2]
let second = clone(first)
second.push(3)
const kept = first.length()    # 2: first is still [1, 2]
```

To let a function change your variable, pass it with `&`. [References](/reference/references/) has the rules.

### Braces are a block, not a dictionary

In an expression, `{ … }` runs code and gives its last value. A map is written in square brackets, with its keys quoted.

### `/` always gives a Float

Use `div(a, b)` for a whole result. It rounds toward zero, where Python's `//` rounds down; `floorDiv(a, b)` rounds down too.

### Conditions are `Bool`

An empty list isn't false. Write `if items.length() > 0:`.

### A forgotten result is an error

Python drops a return value silently. Here, ignoring a failure or a running call stops the compiler:

```ista error 5025
fn close(id: String):
  chargeCard(id)
  archive(id)
```

Handle it with `match`, pass it on with `?`, or say you mean it: `_ = chargeCard(id)`.

### An async call starts by itself

In Python, calling an `async def` gives a coroutine that does nothing until you await it. Here the call is already running, and `await` only waits for it:

```ista
ista async fn both(a: String, b: String) -> Int:
  const first = load(a)                # running
  const second = load(b)               # beside it
  await first + await second
```

There is no event loop to start and no `create_task`.

### Waiting can outlive the process

An `asyncio` task is gone when Python stops. An `ista async fn` is saved at every `await`, and carries on when the program is back. So `await time.delay(5d)` is a normal line. [Awaits and commits](/concepts/awaits-and-commits/) says what is saved.

## Next

- [A tour of the language](/start/tour/)
- [Values and handles](/concepts/values-and-handles/)
- [An approval workflow](/tutorials/approval/)
