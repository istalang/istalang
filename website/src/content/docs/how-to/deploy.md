---
title: Deploy a new version
description: Build the new version beside the old one and load both. New work runs the new code, and running work finishes on the code it started with.
references:
  - docs/spec/14-persistence/00-persistence.md
  - website/src/content/docs/concepts/versions.md
  - website/programs/shop/host.mjs
  - website/programs/shop/server.mjs
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - website/src/content/docs/tools/runtime-api.md
  - website/src/content/docs/how-to/node-host.md
---

This page uses the shop from [Write a host in Node.js](/how-to/node-host/), whose server loads every file in `builds`.

## Add a build, keep the old ones

Change the program, and build it under a new name:

```sh
npx ista build orders.ista --out builds/2.mjs
```

Restart the server. It now has both:

- **New orders** run the newest build, the last one by name.
- **Orders that were waiting** go on with the build they started with. Each saved instance names its program, and the host picks it with `runtime.programOf(name)`.

There is nothing to migrate, and you don't have to wait until the old orders are done. Orders stay on their build only while its file is there, so leave it.

:::caution[Watch out]
Names sort as text, so `10.mjs` comes before `2.mjs`. Use dates, such as `2026-12-22.mjs`, once there are more than a few.
:::

## Keep serving the old version

As long as old instances run, your host must work for them too:

- **Keep the `extern` functions they call.** If you change a function's parameters, its key changes. Provide both keys for a while.
- **Keep their meaning.** An old program still sends what it sent before.
- **The functions you call must exist in the old build.** `paid` in the new build may take three values. Orders on the old one still take two. If you change a function that you call from outside, give the new one another name, and call the one that the instance's program has: it lists them in `runtime.programOf(name).tables.starts`.

## When can an old build go?

When no instance needs it. The host counts them:

::program{file="shop/host.mjs" part="versions"}

```sh
curl localhost:3000/versions
```

```json
{"3b59f0e2…":2,"a81c44d0…":15}
```

Each key is a build's hash, which the module has as `program.compiled.hash`. When an old hash is gone from the list, delete its file.

If you delete it too early, the newest build takes over the orders that still needed it, wherever [it can](/concepts/versions/#when-the-old-code-is-gone). An order it can't take over stops the server from starting. The error names the order, and what the new build lacks:

```text
The instance 'order-7' was committed by another program, which the one running can't stand for. It has no:
✖ function /pkg/orders.place as it was, where the instance waits
```

Put the file back, and it goes on.

## A bug in the old version

New code doesn't reach running instances while their build is there. For those that are waiting on the old version, you can:

- **leave them,** if the bug won't touch them,
- **let them freeze,** then [end them](/how-to/fix-frozen/) and start the work again,
- **ask them to stop,** if the program listens for that: see [Cancel work](/how-to/cancel/#cancel-from-outside).

## Work that never ends

An instance that runs for years needs its first version for years. So give long work an end. Let each instance do one month or one case, and have your host start the next, which then runs the newest build:

```ista
ista async fn month(account: String, first: time.Time):
  await time.at(first + 28d)
  sendStatement(account)
```

If it must carry something over, such as a balance, return it or hand it to the host, and pass it in to the next one.

:::note
Don't let the workflow `spawn` its own successor. What it spawns runs the same version as itself.
:::

## Smaller and faster to load

```sh
npx ista build orders.ista --out builds/2.mjs --release
```

A release build leaves out names and lines, so the trace of a panic is empty. It is meant for a browser, where size matters. On a server, keep the traces.

## See also

- [Versions and deploys](/concepts/versions/), for why it works this way.
- [The `ista` command](/tools/cli/#build).
