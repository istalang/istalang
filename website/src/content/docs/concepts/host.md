---
title: The host
description: A program has no network, files or database. It declares what it needs with extern, and your application, its host, provides it as JavaScript functions.
references:
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/14-persistence/00-persistence.md
  - website/src/content/docs/how-to/node-host.md
  - website/src/content/docs/how-to/idempotent-calls.md
  - website/src/content/docs/how-to/limit-code.md
  - src/cli/host-module.ts
  - docs/spec/18-testing/00-testing.md
---

An Istalang program can compute and wait. Everything else, such as sending an email, reading a table or asking a person, is done by the application it runs in. That application is its **host**.

The program says what it needs:

```ista
struct Order { id: String, total: Int }

extern fn findOrder(id: String) -> Order?
extern fn sendEmail(to: String, text: String)
extern live async fn charge(orderId: String, total: Int) -> Result<String>
```

The host provides it:

```js
export default {
  '/pkg/orders.findOrder(String)': (id) => orders.get(id) ?? null,
  '/pkg/orders.sendEmail(String, String)': (to, text) => {
    outbox.push({ to, text });
    return null;
  },
  '/pkg/orders.charge(String, Int)': async (orderId, total) => {
    const answer = await payments.charge({ total, idempotencyKey: orderId });
    return answer.declined
      ? { _type: 'Err', error: { message: answer.reason, code: 'declined' } }
      : { _type: 'Ok', value: answer.receipt };
  },
};
```

Each function is found by its key: the module, the name, and the types it takes. So two functions with one name don't get mixed up. [How a key is written](/reference/externs/#names-the-host-uses) has the rules.

## Which form to use

| The host's function | Declare it | From durable code |
| --- | --- | --- |
| answers at once | `extern fn` | call it |
| takes time, and may give a promise | `extern live async fn` | `await runtime.delegate charge(id, total)` |
| isn't a function but a setting | `extern limit: Int` | read it |

An instance reads a setting once and keeps it, so it doesn't change under a running workflow.

## What crosses

Values cross as JSON, and are checked against their types on the way in. A wrong answer from the host is reported where it was asked for. It never travels on into your program as a value of the wrong type.

If a promise is rejected, your program doesn't hear of it. `ista run` stops there, and in a host of your own the whole step [fails and isn't saved](/how-to/node-host/#when-a-function-of-yours-fails). So return what you expect to go wrong, such as a declined card, as an `Err`, as `charge` does above.

- A struct is an object. An enum is an object whose `_type` names the form.
- `none` is `null`.
- An `Int` reaches JavaScript as a `bigint`, since it can be larger than a `number` holds.
- Functions, inboxes and other handles don't cross.

[Externs](/reference/externs/#values-as-json) lists all of it.

## Calls can repeat

After a crash, the program runs its last stretch again, and makes the same calls again. So a service must recognize a repeat. That is why `charge` above takes the order's id. [Awaits and commits](/concepts/awaits-and-commits/#outside-calls-are-the-exception) says which calls bring a key of their own.

## What else a host does

It also decides where and when programs run:

- it **starts** a program, or calls a function in one of its instances,
- it **keeps** what is saved, in a store you write over your database,
- it **wakes** an instance when its time has come,
- it **looks at** instances, and retries or ends one that is frozen,
- it **limits** how much work a step may do and how much an instance may save.

You don't need any of it to begin. `ista run` is a host for development: `--host` takes the module with your functions, and `--store` a folder to save in.

## Why it is built this way

Since a program reaches only what its host gives it, you can read its `extern` lines and know everything it can do. A test replaces those functions and needs no network. And one program runs in Node.js and in a browser, with a different host in each.

## See also

- [Write a host in Node.js](/how-to/node-host/) and [in the browser](/how-to/browser/).
- [Keep instances in your own database](/how-to/own-store/).
- [Limit what code can do](/how-to/limit-code/).
- [JavaScript API](/tools/runtime-api/).
