---
title: Write a host in Node.js
description: A complete Node.js server that runs an Ista program for a small shop. It keeps the orders in a database and wakes them when their time comes, with the host that the ista package brings.
references:
  - website/programs/shop/orders.ista
  - website/programs/shop/store.mjs
  - website/programs/shop/shop.mjs
  - src/hosting/host.ts
  - website/programs/shop/server.mjs
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/runtime/store.ts
next:
  - how-to/own-store
  - how-to/deliver-events
  - how-to/deploy
---

`ista run` is a host for development. In production your own application runs the program: it takes requests, provides the outside functions, and keeps the instances in a database. This is such a host for a small shop, in about fifteen minutes. The part that is the same for every program comes with the `ista` package.

## 1. Set up a folder

You need Node.js 22.18 or later. These commands make a package with `ista` in it, and a folder for compiled programs:

```sh
mkdir shop && cd shop
npm init -y
npm install ista
npx ista init
mkdir builds
```

Four files will go into it:

- `orders.ista` is the program.
- `store.mjs` keeps instances in a database.
- `shop.mjs` has the functions that the program asks for.
- `server.mjs` runs the instances and takes requests over HTTP.

## 2. The program

An order sends its invoice, waits up to two weeks for the money, and ships. This is `orders.ista`:

::program{file="shop/orders.ista"}

Two groups of functions connect it to the host:

- **The host provides** the four `extern` functions: the status, the invoice, the shelf and the carrier.
- **The host calls** `place` and `paid`. `place` runs for the whole life of an order. `paid` puts a payment into the order's inbox, and skips one that it has seen.

There is no `main`, because a host starts functions by name.

## 3. Build it

```sh
npx ista build orders.ista --out builds/1.mjs
```

This compiles the program to one JavaScript module. The `1` in its name is the version. The next version becomes `2.mjs` beside it, because orders that are still open [stay on the build they began with](/concepts/versions/).

## 4. A place for saves

The runtime saves each instance as a text under its name. SQLite comes with Node.js and keeps its data in a file, which is enough for one process. This is `store.mjs`:

::program{file="shop/store.mjs"}

[Keep instances in your database](/how-to/own-store/) explains the seven functions, and puts another database in SQLite's place.

## 5. The functions the program asks for

The runtime finds each function by its [key](/reference/externs/): the file, the name and the types of the parameters. This is `shop.mjs`:

::program{file="shop/shop.mjs"}

After a crash, a call can come a second time, so two of them need a way to recognize a repeat:

- **`sendInvoice` is called directly,** so it gets a key for the call as `effect`. A repeat has the same key, and `insert or ignore` skips it.
- **`ship` is a job,** which gets no such key. The order's id takes its place.

[Make a call safe to repeat](/how-to/idempotent-calls/) has more on both. All functions that the program declares must be there. If one is missing, the runtime runs nothing and names it.

## 6. Running the instances

The runtime runs one instance when you ask it to, and does nothing in between. Such a run is an **activation**: it loads the instance, runs it until everything in it waits, does its jobs and saves it. The host decides when, and `Host` from `ista/host` is one that does. `server.mjs` begins by making it:

::program{file="shop/server.mjs" part="setup"}

- **It runs an instance on the build it began with,** or on the newest, the last of `programs`, if it is new.
- **It lets activations of one instance wait for each other,** because two at once would save over each other. Different instances run side by side.
- **It wakes an instance** when its next timer is due, or when another instance that it waits for has ended. If that fails, perhaps because the database is down, it calls `report.failed` and tries again a minute later.
- **`resume`** wakes everything in the store when the process starts, since the timers were lost with the old process.

[The JavaScript API](/tools/runtime-api/#istahost) lists its options.

:::caution[Watch out]
Run **one** such process for each store. It takes turns in memory, so a second process wouldn't know of them. [Several servers](/how-to/own-store/#several-servers) need a lock in the database.
:::

:::caution[Watch out]
**While a job runs, its instance does nothing else.** No timer of it goes off and no call reaches it. So a job should take seconds or a few minutes, and its request needs [a time limit](/how-to/call-an-api/). For a person's answer, use an inbox, as `place` does.
:::

## 7. A web server

The rest of `server.mjs` turns requests into calls of the host:

::program{file="shop/server.mjs" part="routes"}

`host.begin` starts an order once, however often it is asked to. `host.call` calls a function in an instance that is there. The server itself is short:

::program{file="shop/server.mjs" part="server"}

Anyone who reaches this server can use all of it, so put your own sign-in before it.

## 8. Run it

Start the server. It says `Listening on http://localhost:3000`:

```sh
node server.mjs
```

1. In a second terminal, put lamps on a shelf and place an order:

   ```sh
   curl localhost:3000/shelves -d '{"item":"lamp","shelf":"B4"}'
   curl localhost:3000/orders -d '{"id":"7","item":"lamp","total":40}'
   ```

   The order now waits:

   ```json
   null
   {"id":"7","status":"waiting for payment"}
   ```

2. Look at the mail that would go out:

   ```sh
   curl localhost:3000/outbox
   ```

   The invoice is there:

   ```json
   [{"key":"invoice order-7#0 7 40","text":"Order 7: please pay 40 euros."}]
   ```

3. Stop the server with Ctrl+C, and start it again.

4. Pay:

   ```sh
   curl localhost:3000/payments -d '{"order":"7","id":"p1","euros":40}'
   ```

   The order was still waiting, and goes on:

   ```json
   {"id":"7","status":"shipped as B4-7"}
   ```

## When a function of yours fails

| Your function | What happens |
| --- | --- |
| gives back an `Err` | the program handles it |
| is called directly, and gives a value of the wrong type | the instance [freezes](/how-to/fix-frozen/) |
| is called directly, and throws | the activation fails |
| does a job, and throws, rejects its promise or gives a value of the wrong type | the activation fails |

A failed activation saves nothing, not even the event that caused it, and the instance isn't frozen. If a timer woke the instance, this host tries again in a minute. If a request did, the request fails, so its sender can repeat it.

That is right while your database is down. It is wrong for a service that says no, because the job would fail again each time. So catch the failures you expect, and return an `Err`.
