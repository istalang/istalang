---
title: Durable and live code
description: Write ista for work that must survive the process, and live for work that belongs to it. Leave plain code unmarked.
references:
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/09-marks/02-mark-parameters.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/15-concurrency/03-inboxes.md
  - website/src/content/docs/how-to/idempotent-calls.md
  - website/src/content/docs/how-to/node-host.md
---

An open socket can't be saved to a database. A five-day wait can't be kept in memory. So Istalang has two kinds of waiting code, and the word before `fn` says which one a function is:

| | `ista async fn` | `live async fn` |
| --- | --- | --- |
| At an `await` | everything is saved | it waits in memory |
| When the process stops | carries on later | is gone |
| Good for | the process itself: approvals, orders, agents, and waiting for people | one call to a service, a socket, a listener |

And a third kind, with no mark:

```ista
fn total(prices: Array<Int>) -> Int: prices.reduce(0) fn(sum, price): sum + price
```

Most functions are like this. They compute something and don't wait, so both of the others can call them.

## Which do I write?

1. Does it wait? If not, write `fn`.
2. Must it still be there after a restart? Write `ista async fn`.
3. Otherwise write `live async fn`.

In practice the process is `ista`, and each call it makes to a slow service is a short `live` function.

## From durable to live: a job

Calling a payment service takes a connection, so it is live:

```ista
extern live async fn charge(order: String, card: String) -> Bool
```

A durable function can't call it directly. It hands it over with `runtime.delegate`:

```ista
ista async fn purchase(order: String, card: String) -> String:
  const paid = await runtime.delegate charge(order, card)
  if paid: "paid" else: "declined"
```

That is a **job**. This is what happens:

1. The program is saved, with the job in it.
2. The running process makes the call.
3. Its result is saved, and the function carries on.

If the process stops during step 2, the job runs again when it is back. So the call can reach the service twice, but its result is used once. That is why `charge` takes the order's number: the service can tell that it has seen this one.

The result crosses as JSON, so it must be data: a struct or a number, not a connection.

:::caution[Watch out]
A job is for a service that answers by itself, in seconds or minutes. Don't wait for a person with one. While a job runs, [many hosts](/how-to/node-host/) let nothing else happen in that workflow, so no deadline goes off. Someone who answers when they like puts the answer in an [inbox](/concepts/instances-and-messages/#talking-to-a-running-instance).
:::

## From live to durable: `main`

A program starts live, because it starts with a process:

```ista
ista const purchased = purchase("order-17", "4242")

ista async fn outcome() -> String: await purchased

live async fn main() -> String:
  await runtime.run("order-17") outcome()
```

`runtime.run` opens the store and calls `outcome` in the workflow named `order-17`. An application that hosts Istalang does the same from JavaScript. [Instances and messages](/concepts/instances-and-messages/) has more on names.

:::caution[Watch out]
Each start of the program makes that call again. If `main` called `purchase` itself, a restart would begin a second purchase beside the first. The `ista const` is made once in the workflow, so every start waits for the same one. [One value per context](/reference/variables-and-constants/#one-value-per-context) has the rule.
:::

## The compiler keeps them apart

A `live` function may leave something in memory that can't be saved. So durable code can't call one, and you hear of it before anything runs:

```ista error 5607
live fn redraw(text: String): showOnScreen(text)

ista async fn approved():
  redraw("approved")
```

Data follows the same rule. A value that belongs to the process, such as a live future, can't be held by durable code.

## Functions that serve both

An `async fn` without a mark works in either kind, and takes the kind of its caller:

```ista
async fn pause(): await time.delay(2s)
```

From durable code it is a saved wait. From live code it waits in memory. Libraries are written this way.

:::caution[Watch out]
A durable `await` always saves, even when there is nothing to wait for. In a loop over ten thousand items, do the work of many items between two awaits.
:::

## See also

- [Awaits and commits](/concepts/awaits-and-commits/), for what a save covers.
- [Marks](/reference/marks/), for every rule, `sendable` and `inert` included.
- [Awaiting](/reference/awaiting/#work-that-touches-the-outside), for jobs.
