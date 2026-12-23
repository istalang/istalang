---
title: Write a host in Node.js
description: Build your program to a JavaScript module, give it a store and your functions, and wake its instances when their time comes. Here is a whole host, ready to run.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/store.mjs
  - website/programs/shop/shop.mjs
  - website/programs/shop/host.mjs
  - website/programs/shop/server.mjs
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/runtime/store.ts
  - website/src/content/docs/tools/runtime-api.md
---

`ista run` is a host for development. In production your own application runs the programs: it takes requests, provides the outside calls, and keeps instances in your database. This page builds one for a small shop. It takes about twenty minutes, and the result is a host you can reuse.

You need Node.js 22.18 or later. Make a folder:

```sh
mkdir shop && cd shop
npm init -y
npm install istalang
npx ista init
mkdir builds
```

## 1. The program

An order sends an invoice, waits up to two weeks for the money, and ships. Put this in `orders.ista`:

::program{file="shop/orders.ista"}

Two kinds of function belong to the outside:

- **The `extern` ones** are yours to provide: the invoice, the shelf, the carrier, the status.
- **`place` and `paid`** are yours to call. `place` runs for the whole life of an order. `paid` drops a payment into its inbox.

There is no `main`. A host starts functions by name.

## 2. Build it

```sh
npx ista build orders.ista --out builds/1.mjs
```

This writes one JavaScript module with your program compiled. It needs only the `istalang` package at run time.

## 3. A place to keep instances

An instance is saved as text under its name. SQLite comes with Node.js, so the store is a few lines. Put them in `store.mjs`:

::program{file="shop/store.mjs"}

[Keep instances in your own database](/how-to/own-store/) explains it, and shows another way for a database across a network.

## 4. The functions the program asks for

Each is found by its key: the module, the name, and the types of its parameters. Put this in `shop.mjs`:

::program{file="shop/shop.mjs"}

- **`sendInvoice` is called directly,** so it comes with a key in `effect`. A repeat has the same one, and `insert or ignore` skips it. [Make an external call safe to repeat](/how-to/idempotent-calls/) says why the order is in the key too.
- **`ship` is a job,** which has no such key. The order's id takes its place.
- An `extern fn` that gives nothing back can return nothing.

All of a program's `extern` functions must be there. If one is missing, the runtime refuses to start and names it.

## 5. The host

This part is the same for every program. Put it in `host.mjs`:

::program{file="shop/host.mjs"}

What each piece does:

- **`#activate`** is the heart. An *activation* loads one instance, runs it until everything in it waits, runs its jobs, saves it, and lets it go. Between activations an instance is only a row in your database.
- **`#inTurn`** makes activations of one instance wait for each other. Two at once would each save over the other. Different instances run side by side.
- **`#planWake`** asks what the instance waits for. A timer needs waking when it is due. An instance that waits for another one's end needs waking when that ends.
- **`#wake`** tries again a minute later if the activation failed, for instance because your database was down. Nothing was saved, so nothing is lost.
- **`resume`** does the same for everything in the store when the process starts.
- **`begin`** starts an order once, however often it is asked to. **`call`** calls a function in an instance that is there.

:::caution[Watch out]
Run **one** such process on a store. The turns above are in memory, so a second process wouldn't see them. For several servers, use a lock in the database, as [own-store](/how-to/own-store/#several-servers) shows.
:::

:::caution[Watch out]
**While a job runs, its instance does nothing else.** The activation waits for the job, so no timer of that instance goes off and no call reaches it until the job is done. So jobs must be short: seconds, or a few minutes. Give each request its limit in your function, as [Call an API](/how-to/call-an-api/) does. To wait for a person or an event, use an inbox, as `place` does.
:::

## 6. A web server

`server.mjs` connects it to HTTP:

::program{file="shop/server.mjs"}

Anyone who can reach this server can use it, the operator's routes included. Put your own sign-in in front of it.

## 7. Run it

```sh
node server.mjs
```

It says `Listening on http://localhost:3000`. In a second terminal, put lamps on a shelf and place an order:

```sh
curl localhost:3000/shelves -d '{"item":"lamp","shelf":"B4"}'
curl localhost:3000/orders -d '{"id":"7","item":"lamp","euros":40}'
```

```json
null
{"id":"7","status":"waiting for payment"}
```

The invoice went to the outbox:

```sh
curl localhost:3000/outbox
```

```json
[{"key":"invoice order-7#0 7 40","text":"Order 7: please pay 40 euros."}]
```

Now stop the server with Ctrl+C and start it again. The order is still there, waiting. Pay it:

```sh
curl localhost:3000/payments -d '{"order":"7","id":"p1","euros":40}'
```

```json
{"id":"7","status":"shipped as B4-7"}
```

## When a function of yours fails

| Your function | What happens |
| --- | --- |
| gives back an `Err` | the program handles it |
| is called directly, and gives a value of the wrong type | the instance [freezes](/how-to/fix-frozen/) |
| is called directly, and throws | the activation fails |
| answers a job, and throws, rejects its promise or gives a value of the wrong type | the activation fails |

A failed activation saves nothing, neither the instance's progress nor the event that woke it. The instance isn't frozen. If a timer woke it, the host above tries again in a minute. If a request did, the request fails, so its sender can repeat it.

That is right when your database is down. It is wrong for a service that says no, since the job would fail again each time. Catch what you expect, and return an `Err`.

## Next

- [Deliver an event to a running workflow](/how-to/deliver-events/), which looks closer at `paid`.
- [Look at a frozen instance](/how-to/fix-frozen/), for the order whose lamp has no shelf.
- [Deploy a new version](/how-to/deploy/), for a second file in `builds`.
- [JavaScript API](/tools/runtime-api/), for every option.
