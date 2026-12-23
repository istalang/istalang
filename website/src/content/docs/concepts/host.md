---
title: A program and its host
description: A host is the application that runs a program and provides its outside functions. Through them a program reaches a database, an API or a person, and nothing else.
references:
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
next:
  - reference/externs
  - reference/json-values
---

The language has no network, no files and no settings to read. It can calculate and wait. Whatever else a program does, such as looking up an order or sending an email, is done by a function that your application, the host, gives it.

## The program declares, the host provides

A shop needs three things from outside. The program, in `orders.ista`, declares each with the word `extern`, which means that the function's code is elsewhere:

```ista title="orders.ista"
struct Item { name: String, price: Int }
struct Order { id: String, items: Array<Item>, total: Int }

extern fn findOrder(id: String) -> Order?
extern fn sendEmail(to: String, text: String)
extern live async fn charge(id: String, total: Int) -> Result<String>
```

`Order?` says that there may be no such order. A `Result<String>` is either `Ok` with a text, here the receipt's number, or `Err` with the reason it failed.

The host provides the three as JavaScript functions, in one object:

```js
export default {
  '/pkg/orders.findOrder(String)': (id) => orders.get(id) ?? null,
  '/pkg/orders.sendEmail(String, String)': (to, text) => {
    outbox.push({ to, text });
  },
  '/pkg/orders.charge(String, Int)': async (id, total) => {
    const answer = await card.pay(id, total);
    return answer.declined
      ? { _type: 'Err', error: { message: 'Card declined', code: 'declined' } }
      : { _type: 'Ok', value: answer.receipt };
  },
};
```

Each stands under its **key**: the file, the function's name and the types of its parameters. `/pkg` is the root of your package, so `/pkg/orders` is the file `orders.ista`. [Externs](/reference/externs/) has the rules for keys, and for settings that a host provides as values.

## Two kinds of host functions

A function that answers at once is an `extern fn`, and you call it like any other. One that takes time, such as a request to a card service, is an `extern live async fn`, and its JavaScript function returns a promise. This function uses one of each:

```ista
ista async fn pay(id: String, total: Int, email: String) -> String:
  match await runtime.delegate charge(id, total):   # takes time
    case Ok(receipt):
      sendEmail(email, `Your receipt is ${receipt}.`)   # answers at once
      "paid"
    case Err(error): error.message
```

Durable code hands the slow call over with `runtime.delegate`, and the wait for its result is saved like any other. [Durable and live code](/concepts/durable-and-live/) explains why it can't call `charge` directly.

:::caution[Watch out]
After a crash, a call can reach the host a second time. That is why `charge` takes the order's `id`: the card service can recognize a repeat. [Awaits and commits](/concepts/awaits-and-commits/) says when this happens.
:::

## What can pass between them

Only data passes, as JSON. A struct arrives in JavaScript as an object, and `none`, the missing value, as `null`. An `Int` arrives as a `bigint`, because it can be larger than a JavaScript `number` holds exactly. An inbox or a function can't pass, since it means nothing outside its program. [Values as JSON](/reference/json-values/) lists every type.

What the host gives back is checked against the declared type. If `findOrder` returned an order whose `total` is a text, the program would stop at that call with a message that names the field. A wrong value never travels on into your code.

A failure you expect, such as a declined card, comes back as an `Err`, as in `charge` above. The program can handle that. It can't handle a JavaScript error, because it never hears of one.

## The host decides what a program can do

A program has no other way out, so its `extern` lines are the full list of what it can do. That is worth reading when someone else wrote the program.

It also makes the outside easy to replace. A test puts stand-ins in place of the host's functions and needs no network. One program can run in a server and in a web page, each with functions of its own.

A complete host does more: it starts instances, stores them and wakes them. [Write a host in Node.js](/how-to/node-host/) builds one.
