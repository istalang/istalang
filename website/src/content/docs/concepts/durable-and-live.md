---
title: Durable and live code
description: Durable code saves its waits, so they survive a restart. Live code waits in memory and ends with its process. Code without a mark only calculates, and both can use it.
references:
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
next:
  - reference/marks
  - reference/mark-parameters
---

An open network connection can't be saved in a database, and a wait of five days can't be kept in memory. So Ista has two kinds of code that waits. A word before `fn`, called a **mark**, says which kind a function is.

## Two kinds of waiting

| | Durable: `ista async fn` | Live: `live async fn` |
| --- | --- | --- |
| At an `await` | the instance is saved | it waits in memory |
| After a restart | it goes on from the last save | it is gone |
| Made for | approvals, orders, waiting for people | a request to a service, a connection, a screen |

An order shows both. Charging a card is one request over a connection, so it is live. Waiting for the parcel to arrive takes days, so the order itself is durable.

## Code without a mark

A function without a mark calculates something and never waits:

```ista
fn total(items: Array<Item>) -> Int: items.reduce(0) fn(sum, item): sum + item.price
```

Most functions are like this. Nothing in them needs saving and nothing belongs to the process, so durable and live code can both call them.

Two questions choose the mark for a new function:

1. Does it wait? If not, it needs no mark.
2. Must the wait survive a restart? If so, it is an `ista async fn`. If not, it is a `live async fn`.

A function that touches something of one kind, such as an inbox, needs that kind's mark even if it doesn't wait. The compiler tells you, and [Marks](/reference/marks/) has the rule.

## The two never mix

Durable code can't call live code. A live function may leave something in memory, such as an open connection, and the next save couldn't keep it. The compiler refuses the call:

```ista error 5607
extern live fn redraw(text: String)     # changes a page that is open now

ista async fn delivered(id: String):
  redraw(`Order ${id} has arrived.`)
```

For the same reason, durable code can't hold a value that live code made, such as the connection itself.

## Handing live work to durable code

Durable code still needs the card service. It hands the live work over with `runtime.delegate` and waits for the result. Work handed over like this is a **job**:

```ista
extern live async fn charge(id: String, total: Int) -> Result<String>

ista async fn askCard(id: String, total: Int) -> Result<String>:
  await runtime.delegate charge(id, total)
```

1. The instance is saved, with the job in it.
2. The process makes the call to `charge`.
3. The result is saved, and `askCard` goes on with it.

If the process stops during step 2, the job runs again later. The service may then be asked twice, so the order's `id` goes along for it to recognize a repeat.

A job remembers what it is given. `askCard` therefore takes the two plain values it needs, and not the whole order. [Outside work from durable code](/reference/jobs/) has the exact rule.

The order now charges the card and then waits for its delivery. `deliveries` is an inbox, where the host puts a message when the parcel has arrived:

```ista
ista async fn place(order: Order) -> String:
  match await askCard(order.id, order.total):
    case Err(error): `not paid: ${error.message}`
    case Ok(receipt):
      const day = await deliveries.receive()       # days later
      `delivered on ${day}, receipt ${receipt}`
```

:::caution[Watch out]
A job is for a service that answers by itself, in seconds or minutes. A person may take days, and a job that is cut off starts again. What a person answers belongs in an [inbox](/concepts/instances-and-messages/), as the delivery does here.
:::

Every durable `await` saves, even when its result is already there. A loop with an `await` for each of ten thousand items therefore saves ten thousand times. Doing many items between two awaits avoids that.

## Starting durable work from live code

A program begins in `main`, which is live because a process starts it and it ends with that process. `runtime.run` takes it into durable code:

```ista
const lamp = Order{id: "17", items: [Item{name: "Lamp", price: 40}], total: 40}

ista const placing = place(lamp)
ista async fn outcome() -> String: await placing

live async fn main() -> String:
  await runtime.run("order-17") outcome()
```

This runs `outcome` in the instance named `order-17`, and makes that instance if there is none. The `ista const` is made once in the instance and saved with it. So a second start of the program finds the same order still going, and doesn't place another.

A host of your own does the same from JavaScript, without a `main`.
