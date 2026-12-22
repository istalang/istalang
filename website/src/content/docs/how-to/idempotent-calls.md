---
title: Make an external call safe to repeat
description: A crash can send the same call twice. Give the service a key that is the same both times, so it can ignore the second.
---

The program is saved at each `await`. If the process dies after a call went out and before the next save, the program runs that stretch again and makes the call again. Nothing inside the program can prevent this, since the first call may or may not have arrived.

So let the other side recognize a repeat. Where the key comes from depends on how you call.

## A job: pass an id of your own

```ista
extern live async fn charge(key: String, card: String, euros: Int) -> Result<String>

ista async fn pay(order: String, card: String, euros: Int) -> Result<String>:
  await runtime.delegate charge(`${order}-payment`, card, euros)
```

The host hands the key to the service:

```js
'/pkg/orders.charge(String, String, Int)': async (key, card, euros) => {
  const response = await fetch('https://pay.example/charges', {
    method: 'POST',
    headers: { 'idempotency-key': key },
    body: JSON.stringify({ card, euros: Number(euros) }),
  });
  …
```

Most payment and mail services accept such a key. For a repeat, they answer as they did the first time.

:::caution[Watch out]
`runtime.delegate` runs a job **at least once**, and the host gets no key for it. If you leave the id out, a payment can go through twice.
:::

## Choose the key

| Good | Why |
| --- | --- |
| `order-7-payment` | names this one effect, and stays the same |
| `` `${runtime.id()}-payment` `` | the instance's own name, when it does this once |
| `` `${order}-reminder-${count}` `` | for something you do many times on purpose |
| `random.uuid()` made **before** an `await` | saved with the program, so a repeat has the same one |

The time is a bad key, and so is anything the host makes up on each call.

A second payment you *want* needs another key. Otherwise the service takes it for a repeat.

## A direct call: use the key you are given

An `extern fn` that durable code calls directly comes with a key. The host finds it in the last argument, as `effect`:

```js
'/pkg/orders.sendInvoice(/pkg/orders.Order)': (order, { effect }) => {
  outbox.insertOnce(effect, `Please pay ${order.euros} euros.`);
},
```

The key is the same when the stretch of code runs again. Keep it next to what you did: a table with the key as its primary key, and an insert that skips one that is there. [The shop's host](/how-to/node-host/) does this.

Store it together with the function's name if several functions share a table.

## When the service takes no key

- **Ask before you act.** Look up whether the order already has a shipment, then book one. Two calls at the same moment can still slip through.
- **Make the act harmless to repeat.** Set the status to "paid" instead of adding a payment. Write a file under a fixed name instead of appending to one.
- **Remember it yourself.** Record the key in your database when the service has answered, and check for it first. A crash between the two is still possible, but only then.

## Test it

[`spawnCrashingEveryAwait`](/how-to/test-crashes/) runs every stretch twice, so a test shows you which calls repeat.

## See also

- [Awaits and commits](/concepts/awaits-and-commits/), for what is saved when.
- [Awaiting and jobs](/reference/awaiting/#work-that-touches-the-outside).
