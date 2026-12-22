# Durable code in depth

## What is saved, and when

- The code between two `await`s in `ista` code is one **step**. Its changes are saved together at the next `await`, or, after
  a crash or a panic, never happened, and the step runs again.
- Within a step `time.now()` stands still and `random` gives the same values when it runs again. No rule forbids either.
- An `extern` called in a step isn't taken back: a step that runs again calls it again. Make the outside call safe to
  repeat, by a key you pass: `charge(key, amount)`, the key made with `random.uuid()` before the call.
- `await runtime.commit()` saves without waiting: put it after a call that must not be repeated by what follows.
- A `panic` freezes the workflow at its last save, for an operator to retry or end. Use it for bugs alone.
- A running workflow keeps the code it started with, whatever is deployed later.

## Calling `live` code

`live` code runs in memory, may use sockets and HTTP, and is lost with the process. `ista` code hands it a job:

```ista
from '/std/runtime' import * as runtime

extern live async fn fetchRate(currency: String) -> Result<Int>

ista async fn rate(currency: String) -> Result<Int>:
  await runtime.delegate fetchRate(currency)               # runs after the save, again after a crash

live async fn main() -> Result<Int>:
  await runtime.run("rates") rate("EUR")                   # the workflow named "rates": carried on, or begun
```

The answer crosses as JSON, so it is plain data. `ista run main.ista --store ./data --host host.js` runs `main`; run again on the
same store, unfinished workflows carry on. The host module exports the externs by key, `'/pkg/main.fetchRate(String)'`.

## Waiting for several things

```ista
from '/std/futures' import * as futures
from '/std/runtime' import * as runtime
from '/std/time' import * as time, Duration

extern live async fn quote(shop: String, item: String) -> Result<Int>
ista async fn asked(shop: String, item: String) -> Result<Int>: await runtime.delegate quote(shop, item)

ista async fn quotes(shops: Array<String>, item: String) -> Result<Array<Int>>:
  const running = shops.map(fn shop: asked(shop, item))    # all started, none awaited yet
  await futures.all(running)                               # every Ok, or the first Err

ista async fn patient(shop: String, item: String) -> Result<Int>:
  await futures.retry(4, 1s) { asked(shop, item) }         # until an Ok, at most 4 times

ista async fn firstWithin(shops: Array<String>, item: String, limit: Duration) -> Result<Int>?:
  const running = shops.map(fn shop: asked(shop, item))
  await select:
    case futures.race(running) as got: got                 # the others are cancelled when this returns
    case time.delay(limit): none
```

Also in `futures`: `allSettled` (every answer, `Ok` or not), `any` (the first `Ok`), `first` (with its position), `quorum`, `timeout`.

## Messages inside one workflow

- `Inbox.create<T>()` (`/std/inbox`): a queue. `send(m)` never waits; `await box.receive()` takes the next one.
- `Slot.create<T>()` (no import): one value. `await slot.put(v)`, `await slot.take()`; `read()` leaves it there for everyone.
- `box.sendRevertible(m)` gives a value that withdraws the message, if unread, once nothing holds it: keep it in a `const`.
- Neither can be sent to another workflow. Another one is reached by `spawn`, whose `await run.result()` gives its `Result`.

## Cleanup

Whatever a block holds is let go when it ends, however it ends: calls stop at their `await`, timers are dropped, messages
withdrawn. So a variable is what keeps something running:

```ista
from '/std/time' import * as time

extern fn remind(person: String)
extern fn unlock(door: String)

ista async fn nag(person: String):
  while true:
    await time.delay(1d)
    remind(person)

ista async fn visit(person: String, door: String, done: Future<Unit, Ista>):
  const nagging = nag(person)              # runs until visit returns
  const closing = onExit unlock(door)      # runs when visit returns, by any path
  await done
  drop nagging                             # or let go earlier
  await time.delay(1h)
```

- To hold many at once, `const hold = holder()` and `hold nag(person)` in a loop. A variable of a loop is let go each round.
- `onExit` can't `await`. For cleanup of a call that is cancelled: `await try { … } catch fn(e): undo()`.
- `shared struct Lease` with `fn dispose(self: Lease)` beside it makes a value of your own that cleans up.
- `WeakRef(x)` refers without holding: `ref.deref()` gives `T?`.
