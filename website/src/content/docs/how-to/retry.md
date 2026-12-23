---
title: Retry a failing call
description: Return a Result from the call and wrap it in futures.retry. It waits longer after each failure and gives you the last error if every try fails.
references:
  - src/stdlib/futures/futures.ista
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - website/src/content/docs/how-to/idempotent-calls.md
---

```ista
ista async fn pay(card: String) -> String:
  match await futures.retry(times: 5, backoff: 30s) charged(card):
    case Ok(receipt): receipt
    case Err(error): `gave up: ${error.message}`
```

This tries at once, then after 30 seconds, one minute, two and four. The waits are saved like any other, so a restart in between loses nothing.

`charged` hands the call to the host as a job and returns a `Result`:

```ista
extern live async fn charge(card: String, key: String) -> Result<String>

ista async fn charged(card: String) -> Result<String>:
  const key = runtime.id()
  await runtime.delegate charge(card, key)
```

:::caution[Watch out]
Each try can reach the payment provider. A try that timed out may have worked after all. So pass a key that is the same for every try, as `runtime.id()` is here: see [Make an external call safe to repeat](/how-to/idempotent-calls/).
:::

## Only an `Err` is tried again

- **Return `Err` for what can pass**: the service is busy, the network was down. In the host, catch the exception and give back an `Err`. If the promise rejects instead, your program never hears of it, so nothing is retried: `ista run` stops, and in your own host the whole step [fails and isn't saved](/how-to/node-host/#when-a-function-of-yours-fails).
- **Don't retry what can't pass.** A declined card stays declined. Give it a value of its own:

```ista
enum Charge { Paid(receipt: String), Declined(reason: String) }

extern live async fn tryCharge(card: String, key: String) -> Result<Charge>

ista async fn settle(card: String) -> String:
  const key = runtime.id()
  const charged = await futures.retry(times: 5, backoff: 30s) {
    runtime.delegate tryCharge(card, key)
  }
  match charged:
    case Ok(Paid(receipt)): receipt
    case Ok(Declined(reason)): `declined: ${reason}`
    case Err(error): `gave up: ${error.message}`
```

`Declined` arrives inside an `Ok`, so it ends the retries.

## Retry for days

For your own rhythm, write the loop. It is only a loop with a wait in it:

```ista
ista async fn untilItWorks(card: String) -> String?:
  for pause in [1m, 10m, 1h, 6h, 1d]:
    match await charged(card):
      case Ok(receipt): return receipt
      case Err(error): log.warn("charge failed", struct{reason: error.message})
    await time.delay(pause)
  none
```

## When you have given up

Return the `Err` or a value that says so, and let the caller decide. If a person should look at it, ask one, as in [An approval workflow](/tutorials/approval/): a workflow can wait for them. Use `panic` only when going on makes no sense at all: it [freezes the instance](/how-to/fix-frozen/).

## See also

- [`futures.retry`](/std/futures/#retry), for its defaults.
- [A payment that undoes itself](/tutorials/payment/), for undoing what came before.
