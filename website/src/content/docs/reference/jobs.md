---
title: Outside work from durable code
description: A job is live work that durable code hands over with runtime.delegate, such as a request to a service. The wait for its result is saved, so it survives a restart.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
next:
  - how-to/idempotent-calls
  - how-to/retry
---

A request to a card service lives in the process that sent it, and is gone when that process stops. Durable code therefore doesn't make the request itself. It saves that the request is to be made, and lets the process do it:

```ista
extern live async fn charge(id: String, total: Int) -> Result<String>

ista async fn askCard(id: String, total: Int) -> Result<String>:
  await runtime.delegate charge(id, total)

ista async fn pay(order: Order) -> String:
  match await askCard(order.id, order.total):
    case Ok(receipt): `paid, receipt ${receipt}`
    case Err(error): `not paid: ${error.message}`
```

If the process stops while the card service works, the next one makes the request again and `pay` goes on with its answer.

## Hand it over, then wait

`runtime.delegate charge(id, total)` gives a [future](/reference/futures/), a value that arrives later, and `await` waits for it. The call after `delegate` isn't made on the spot. It is kept with the values it names, and made later by the process.

- What it is given must be [sendable](/reference/sendable-values/), as plain data is.
- What it gives back crosses as [JSON](/reference/json-values/).

A job keeps every value it names. A function that hands over a job with its own `Order`, which holds a list, must therefore say that it keeps it:

```ista error 5180
ista async fn payNow(order: Order) -> Result<String>:
  await runtime.delegate charge(order.id, order.total)
```

[`esc order`](/reference/parameter-words/) allows it. So does reading the fields first, since the job then names two plain values and no order:

```ista
ista async fn payNow(order: Order) -> Result<String>:
  const id = order.id
  const total = order.total
  await runtime.delegate charge(id, total)
```

A small function that takes only the plain values, like `askCard`, needs no such word and can be used for every charge.

## It starts after the save

The job begins once the instance is saved, at the next `await`. So code that a crash undoes has sent nothing.

From then on it runs **at least once**. If the process stops before the result is saved, the job runs again, and the service is asked twice. The service can only know this if the request carries an id, such as the order's. The job brings no key of its own, so the id is one of its arguments.

## Letting go cancels it

A job lives as long as something holds its future. This one gets two minutes:

```ista
ista async fn askQuickly(id: String, total: Int) -> Result<String>?:
  await select:
    case askCard(id, total) as answer: answer
    case time.delay(2m): none
```

If the time is up first, the job is let go of. One that hasn't begun never runs. One that is running is told to stop, and what the service has already done stays done.

:::caution[Watch out]
In a host of your own, an instance's timers don't go off while its job runs. A `select` then can't cut a slow job short, so the request needs its time limit in the host's function.
:::

## When it fails

An `Err` is an answer like any other, and the program decides what to do. A promise that rejects gives no answer. The program hears nothing, and the job runs again the next time the host runs the instance. [Externs](/reference/externs/) has the table of what can go wrong.

## Or call directly?

An `extern fn` without `async` can be called from durable code without a job:

| | `extern fn`, called directly | A job |
| --- | --- | --- |
| It takes | no time worth waiting for | seconds or minutes |
| It runs | at once, in the middle of your code | after the next save |
| It runs again | when the code since the last save is repeated | when its result wasn't saved |
| A repeat is known by | a key the host gets with the call | an id you pass |
| It can be called off | no | yes |

:::caution[Watch out]
A job is never the way to wait for a person. A host may cut off a job that takes long, and then it starts again. What a person decides comes in through an [inbox](/reference/inboxes/).
:::

[Make a call safe to repeat](/how-to/idempotent-calls/) and [Retry a failing call](/how-to/retry/) go on from here.
