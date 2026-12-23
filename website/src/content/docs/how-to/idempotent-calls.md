---
title: Make a call safe to repeat
description: Why a crash can send a charge or an invoice twice, and how a key lets the other side recognize the repeat. Also how to choose a key, and what to do for a service that takes none.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/stdlib/runtime/runtime.ista
  - src/stdlib/random/random.ista
  - website/programs/shop/shop.mjs
  - website/programs/shop/store.mjs
next:
  - how-to/test-crashes
  - how-to/retry
  - concepts/awaits-and-commits
---

Two kinds of call can run twice. A direct call runs again when a crash undoes the code since the last save, and a job runs again until its result is saved.

After a crash nobody can tell whether the first call arrived, so the program can't prevent the second. Give the call a key that is the same both times, and the other side can skip what it has done.

## For a job, pass an id of your own

A job reaches the host without a key, so one of its arguments has to be it:

```ista
extern live async fn charge(id: String, total: Int) -> Result<String>

ista async fn askCard(id: String, total: Int) -> Result<String>:
  await runtime.delegate charge(id, total)

ista async fn pay(order: Order) -> Result<String>:
  await askCard(`order-${order.id}-payment`, order.total)
```

The host passes it on in the header of its request:

```js
'/pkg/orders.charge(String, Int)': async (id, total) => {
  const response = await fetch('https://pay.example/charges', {
    method: 'POST',
    headers: { 'idempotency-key': id },
    body: JSON.stringify({ euros: Number(total) }),
  });
  …
```

Most payment and mail services accept such a key, and answer a repeat as they did the first time.

:::caution[Watch out]
Nothing warns you when the id is missing. A charge can then go through twice after a crash.
:::

## For a direct call, use the key you are given

When durable code calls an `extern fn` directly, the host gets a key for the call. It stands in the last argument, as `effect`:

```js
'/pkg/orders.sendInvoice(/pkg/orders.Order)': ({ id, total }, { effect }) => {
  const key = `invoice ${effect} ${id} ${total}`;
  outbox.insertOnce(key, `Order ${id}: please pay ${total} euros.`);
},
```

`effect` names the instance and the place of the call in it, such as `order-17#0`. It is the same when that code runs again. `insertOnce` stands for an insert that skips a key the table holds, as in [the shop's host](/how-to/node-host/).

The key also has the function's name and its arguments. When the code runs again, another `extern` may answer differently and lead the program down another path. A different call then has the same `effect`, and it must not be skipped.

## Choosing a key

| Key | Good? |
| --- | --- |
| `order-17-payment` | Yes. It names this one act and never changes. |
| `` `${runtime.id()}-payment` `` | Yes, if the instance pays once. `runtime.id()` is its name. |
| `` `order-17-reminder-${count}` `` | Yes, for something done many times on purpose. |
| `random.uuid()`, made once in durable code | Yes. It is saved, and code that runs again gets the same one. |
| the time | No. A later try has another time, and two orders can share one. |
| an id the host makes in each call | No. The repeat gets a new one. |

Make a key before the first try, not inside what is [retried](/how-to/retry/). A second payment that you want needs a new key, or the service takes it for a repeat.

## A service that takes no key

- **Look first.** Ask whether the order has a shipment, and book one only if not. Two calls at the same moment can both find none.
- **Set instead of add.** Set the status to "paid" instead of adding a payment, or write a file under a fixed name instead of appending to one. A late repeat can still overwrite something newer.
- **Remember it yourself.** Write the key to your database once the service has answered, and look for it before each call. A crash between the answer and the write still causes a repeat.

[Test that a crash changes nothing](/how-to/test-crashes/) shows which of your calls repeat.
