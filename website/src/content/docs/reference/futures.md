---
title: Futures and resolvers
description: A future is a value that arrives later. Await it, race it, keep it, or let it go to cancel it.
references:
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/19-standard-library/01-prelude.md
  - src/stdlib/futures/futures.ista
next:
  - reference/select
  - reference/slots-and-inboxes
  - how-to/parallel
  - std/futures
---

```ista
ista async fn report(id: String) -> String:
  const sales = load("sales", id)        # both start now
  const costs = load("costs", id)
  `${await sales} minus ${await costs}`
```

## Where they come from

- calling an `async fn`;
- `time.delay(5d)`, `time.at(moment)`;
- `box.receive()`, `slot.take()`;
- `runtime.delegate …`;
- helpers such as `futures.all`, `futures.first` and `futures.timeout`, in [`/std/futures`](/std/futures/).

## Using one

- **It must be used.** A bare `load(x)` is an error, because the forgotten future would be cancelled at once. `_ = load(x)` is one too.
- **It arrives once and stays.** You can await one future many times and get the same value.
- **Whoever holds it keeps the work going.** When the block that holds it ends, unfinished work stops at its next `await` and [cleans up](/reference/disposal/).

```ista error 5025
ista async fn start(id: String) -> String:
  load("sales", id)
  "started"
```

To let work run beside yours until the function ends, keep it in a variable or a [holder](/reference/disposal/#keeping-many-things). To let it outlive the function, [spawn](/reference/programs/#spawning) it.

## Types

`Future<T, K>` has a value `T` and a kind `K`, `Ista` or `Live`. Only code of that kind can hold it. `await` gives the `T`. Declaring `ista async fn f() -> T` already means the call gives a `Future<T, Ista>`.

A `Future<Int, Ista>` isn't a `Future<Int?, Ista>`.

## Your own awaitable

`await` works on any type with an `onAwait`. It receives a **resolver**, which delivers the value:

```ista
struct Doorbell { rings: Inbox<String> }

ista fn onAwait(self: Doorbell, done: Resolver<String, Ista>):
  self.rings.receive().onAwait(done)

ista async fn wait(bell: Doorbell) -> String:
  await bell
```

`onAwait` starts the wait and returns. The simplest way is to hand `done` to a future, as here. The work then lives exactly as long as someone waits.

| Function | Does |
| --- | --- |
| `done.resolve(value)` | delivers. A second time panics |
| `done.tryResolve(value)` | delivers if nobody has, and says whether it did |
| `done.onCancel { … }` | runs when nobody waits any more |
| `Resolver.of { … }` | makes one that calls you back, to watch a future without awaiting it |
| `Resolver.at(done, n)` | makes one that delivers `(n, value)` to `done`, to race several |

- A resolver that is dropped without delivering panics the code that waits.
- A callback of `Resolver.of` runs a moment later, as a step of its own. By then another case of a `select` may have won, so don't use it for something that takes a message.

Most programs never need this.
