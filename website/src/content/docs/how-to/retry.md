---
title: Retry a failing call
description: How durable code tries a failing call again with growing pauses, which failures are worth another try, and what to do when every try has failed.
references:
  - src/stdlib/futures/futures.ista
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - how-to/idempotent-calls
  - std/futures
  - tutorials/payment
---

A card service is busy for a minute, and the charge fails. `futures.retry` tries it again for you:

```ista
ista async fn pay(order: Order) -> String:
  match await futures.retry(times: 5, backoff: 30s) askCard(order.id, order.total):
    case Ok(receipt): `paid, receipt ${receipt}`
    case Err(error): `gave up: ${error.message}`

extern live async fn charge(id: String, total: Int) -> Result<String>

ista async fn askCard(id: String, total: Int) -> Result<String>:
  await runtime.delegate charge(id, total)
```

`askCard` hands the charge to the host as a [job](/reference/jobs/), and `retry` calls it again for each try.

The first try is made at once. After a failure it waits 30 seconds, and twice as long after each further one: one minute, two, four. The first `Ok` ends it, and if all five tries fail you get the last `Err`. The waits are saved like any other, so a restart in between loses nothing.

:::caution[Watch out]
A try that timed out may have worked all the same. So every try must carry the same key, by which the service knows a repeat. Here that is the order's `id`. A key made inside the retried call would be new each time, and the card could be charged twice. See [Make a call safe to repeat](/how-to/idempotent-calls/).
:::

## Only try again what can pass

`retry` tries again after an `Err`, whatever the reason. So the kind of answer decides:

- **What can pass is an `Err`:** the service is busy, the network was down.
- **What can't pass is an `Ok`.** A declined card stays declined, so it isn't worth another try. Give it a form of its own in an enum:

```ista
enum CardAnswer { Accepted(receipt: String), Declined(reason: String) }

extern live async fn tryCharge(id: String, total: Int) -> Result<CardAnswer>

ista async fn askOnce(id: String, total: Int) -> Result<CardAnswer>:
  await runtime.delegate tryCharge(id, total)

ista async fn settle(id: String, total: Int) -> String:
  match await futures.retry(times: 5, backoff: 30s) askOnce(id, total):
    case Ok(Accepted(receipt)): `paid, receipt ${receipt}`
    case Ok(Declined(reason)): `declined: ${reason}`
    case Err(error): `gave up: ${error.message}`
```

`Declined` arrives inside an `Ok`, which ends the retries.

In the host, catch exceptions and return an `Err`. The program never hears of a promise that rejects, so `retry` can't act on it: `ista run` stops with a panic, and a host of your own makes the call again [the next time it runs the instance](/reference/externs/), without the pauses you chose.

## For days

For pauses of your own, write the loop. This one tries six times over about 31 hours:

```ista
ista async fn untilItWorks(id: String, total: Int) -> Result<String>:
  for pause in [1m, 10m, 1h, 6h, 1d]:
    match await askCard(id, total):
      case Ok(receipt): return Ok(receipt)
      case Err(error): log.warn("charge failed", struct{reason: error.message})
    await time.delay(pause)
  await askCard(id, total)
```

Each `Err` is logged and followed by the next pause. The last line is the sixth try, and its result is the function's own.

## When every try has failed

- **Return the `Err`,** or a value that says so, when the caller can go on without the call. This is the usual choice.
- **Ask a person** when somebody can repair it, for example with another card. The instance can wait days for the answer, as in [An approval workflow](/tutorials/approval/).
- **`panic`** only when going on makes no sense at all. It [freezes the instance](/how-to/fix-frozen/) until somebody looks at it, and a retry there runs the code since the last save again.
