---
title: Deploy a new version
description: How to put a new version of a program into production while older work still runs, and how to tell when the old build can go.
references:
  - docs/spec/14-persistence/00-persistence.md
  - src/hosting/host.ts
  - website/programs/shop/server.mjs
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - concepts/versions
  - how-to/fix-frozen
  - tools/cli
---

A deploy adds a build and takes none away. This continues [the shop's host](/how-to/node-host/), whose server loads every file in `builds`. After a change to the program, build it under a new name:

```sh
npx ista build orders.ista --out builds/2.mjs
```

Restart the server, and it has both:

- **New orders** run the newest build, the last one by name.
- **Orders that were waiting** go on with [the build they began with](/concepts/versions/), as long as its file is there. Each save names its build, and the host finds it with `runtime.programOf(name)`.

So there is nothing to migrate.

:::caution[Watch out]
Names sort as text, so `10.mjs` comes before `2.mjs` and wouldn't be the newest. Dates such as `2026-12-22.mjs` sort right.
:::

## Serve both versions

While old instances run, the host works for them too:

- **Keep the `extern` functions they call.** A function whose parameters change gets another key, so provide the old and the new one for a while.
- **Keep what they mean.** An old program still sends what it always sent.
- **Call only what the instance's build has.** If `paid` takes a third value in the new build, orders on the old one still take two. Give the changed function another name, and call the one that `runtime.programOf(name).tables.starts` lists.
- **Keep shared tables fit for both.** Old and new instances write to the same tables of yours, so these have to suit both, as in any rolling deploy.

## Remove an old build

A build can go when no instance needs it. `host.versions()` counts the unfinished instances of each build, and the server gives the numbers under `/versions`:

```json
{"3b59f0e2…":2,"a81c44d0…":15}
```

Each key is a build's hash, which its module has as `program.compiled.hash`. Once the old hash is gone from the list, delete the file. Frozen orders count too, because a retry needs their build.

If you delete it too early, the newest build takes over the orders that it can. One that it can't is left as it is, and the others run on. The host tells of it at each start through `report.refused`, lists it under `/frozen`, and counts it under its old build's hash. The message names what is missing:

```text
The instance 'order-7' was committed by another program, which the one running can't stand for. It has no:
✖ function /pkg/orders.place as it was, where the instance waits
```

Put the file back, and the order goes on.

## A bug in the old version

While the old build is there, a fix reaches only new orders. For those that wait on it, there are four ways:

- **Leave them,** if they won't meet the bug.
- **Let them freeze,** then [end them](/how-to/fix-frozen/) and start the work again.
- **Ask them to stop,** if the program [listens for that](/how-to/cancel/).
- **Take the old build away,** if the fix is in a function that the waiting one calls, and [the waiting one is unchanged](/concepts/versions/#changing-a-program-that-is-running). The newest build then takes over every order of the old one, not only those with the bug.

## Work that never ends

An instance that runs for years needs its build for years. So let each one do a piece, such as one month of a customer's account, and let the host start the next:

```js
await host.begin('account-acme-2027-01', '/pkg/accounts.month(String)', ['acme']);
```

A daily job in your host can do this, because `begin` starts an instance only if there is none of that name. Each month then runs the newest build. A balance goes to the next one through your database or an argument.

The instance shouldn't `spawn` the next one itself, because what it spawns runs the same build.

## A smaller build

```sh
npx ista build orders.ista --out builds/2.mjs --release
```

A release build leaves out names and lines, so the trace of a panic is empty. That suits a browser, where size matters. On a server, keep the traces.
