# Durable code in depth

## What is saved, and when

- The code between two `await`s in durable code is one **step**. Its changes are saved together at the next `await`, or, after
  a crash or a panic, never happened, and the step runs again.
- Within a step `time.now()` stands still and `random` gives the same values when it runs again. No rule forbids either.
- An `extern` called in a step isn't taken back: a step that runs again calls it again. Make the outside call safe to
  repeat, by a key you pass: `charge(key, amount)`, the key made with `random.uuid()` before the call.
- `await runtime.commit()` saves without waiting: put it after a call that must not be repeated by what follows.
- A `panic` freezes the workflow at its last save, for an operator to retry or end. Use it for bugs alone.
- A running workflow stays on the code it started with while its host keeps that build. Once it is gone, a newer build takes the
  workflow over only if the functions it waits in are unchanged and each field added to what it holds has a default or is
  optional.

## Calling `live` code

`live` code runs in memory, may use sockets and HTTP, and is lost with the process. Durable code hands it a job:

```ista
from '/std/runtime' import * as runtime

extern live async fn fetchRate(currency: String) -> Result<Int>

ista async fn rate(currency: String) -> Result<Int>:
  await runtime.delegate fetchRate(currency)               # runs after the save, again after a crash

ista const running = rate("EUR")                           # made once in a store, at its first read
ista async fn outcome() -> Result<Int>: await running

live async fn main() -> Result<Int>:
  await runtime.run("rates") outcome()                     # the workflow named "rates": begun, or carried on
```

`runtime.run("rates") rate("EUR")` would start `rate` anew at every start of the program, beside the one already waiting. What must
happen once per store is an `ista const`, and `main` awaits it.

**A job is for an answer that comes within minutes.** Under a host that wakes a workflow only when something happens, none of its
timers fires, and no call reaches it, while its job runs. What may take days comes in through an inbox and a function the host
calls in that workflow, by key and name:

```ista
from '/std/inbox' import Inbox
from '/std/time' import * as time

ista const _signatures = Inbox.create<String>()            # made once in each workflow
ista fn signed(by: String): _signatures.send(by)           # the host's way in

ista async fn contract() -> String?:
  await select:
    case _signatures.receive() as by: by
    case time.delay(14d): none
```

A job's answer crosses as JSON, so it is plain data. `ista run main.ista --store ./data --host host.js` runs `main`; run again on the
same store, unfinished workflows carry on. The host module exports the externs by key, `'/pkg/main.fetchRate(String)'`.

## Waiting for several things

```ista
from '/std/futures' import * as futures
from '/std/time' import * as time

ista async fn translated(text: String, language: String) -> Result<String>: Ok(`${language}: ${text}`)

ista async fn edition(pages: Array<String>, language: String) -> Result<String>:
  const running = [for page in pages: translated(page, language)]    # all started, none awaited yet
  const done = (await futures.all(running))?                         # every Ok in order, or the first Err
  Ok(done.join("\n"))

ista async fn title(text: String) -> String:
  match await futures.timeout(translated(text, "fr"), 10m):          # `none` once the time is up
    case None: text
    case Ok(french): french
    case Err(...): text
```

Also in `futures`: `allSettled` (every answer, `Ok` or not), `race` (the first to come), `any` (the first `Ok`), `first` (with its position),
`quorum`, and `retry`, whose attempt is a block: `await futures.retry(3, 2s) { translated(page, "fr") }`. Once it has its
answer, calls that nothing but the list holds are cancelled.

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

extern fn nudge(person: String)
extern fn unlock(door: String)

ista async fn nag(person: String):
  while true:
    await time.delay(1d)
    nudge(person)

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
