---
title: Limit what code can do
description: A program reaches only the functions you give it. Set a budget for the work of each step and the size of what it saves, and cap memory with a worker.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/runtime/host/binding.ts
  - src/runtime/run/executions/fuel.ts
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
---

You may run code that a customer wrote, or a model. Three questions matter: what can it reach, how long can it run, and how large can it get?

## What it can reach

The language has no files, no network, no environment variables and no way to load code. The only way out is an `extern` function, and your host provides each one. So look at the list before you run it:

```sh
npx ista build rules.ista --out rules.mjs --interface rules.json
```

`rules.json` has every `extern` of the program and of the packages it uses, in `body.externs`, with its key and types. Compare the keys with those you allow. A program that asks for more doesn't start in your host: the runtime refuses it and names what is missing.

What you do provide is up to you to guard:

- **Check the caller, not only the arguments.** The last argument of each function says which instance is calling, as `instance`. A function that reads orders should know whose orders.
- **Give narrow functions.** `findOrder(id)` can be guarded. `query(sql)` can't.

## How long it can run

```js
const runtime = createRuntime({
  natives: stdNatives,
  clock: realTime,
  seed,
  store,
  budget: { fuel: 10_000_000, snapshotBytes: 1_000_000 },
});
```

**`fuel`** is how much work one step may do: the code between two `await`s. Each call, each turn of a loop and each element that is copied or compared costs one. A loop that never ends is stopped, and the instance [freezes](/how-to/fix-frozen/):

```text
A step ran longer than its budget allows.
```

Fuel isn't time. The same step uses the same amount on every machine and in every retry, so it either always fits or never does. As a rough guide, a simple loop took about a tenth of a second for ten million on a laptop. Measure your own programs, and leave room.

Waiting is free. A workflow can run for a year on a small budget, as long as each step is short.

## How large it can get

**`snapshotBytes`** is how large the saved text of an instance may be. An instance that would pass it freezes at that save:

```text
A snapshot of 592602 bytes is larger than the 100000 the host's budget allows.
```

Nothing limits memory *within* a step: code can build a huge string and drop it before the next save. Only JavaScript can stop that. Run the host in a worker with a limit:

```js
import { Worker } from 'node:worker_threads';

const worker = new Worker(new URL('server.mjs', import.meta.url), {
  resourceLimits: { maxOldGenerationSizeMb: 256 },
});
worker.on('exit', () => startAgain());
```

When the limit is reached, the worker ends. Everything in it was last saved in the store, so a new worker carries on from there. Everybody in that worker is interrupted, so give code you don't trust one of its own.

:::caution[Watch out]
There are no limits until you set them. And this is a boundary of the language, not a sandbox of the operating system: it relies on the compiler and the runtime being correct. For code from strangers, add your platform's own isolation around the process.
:::

## A budget for one run

Each call that runs code takes a budget of its own, which replaces the runtime's field by field:

```js
await program.activate(name, { externs, budget: { fuel: 1_000_000 } });
await runtime.retry(name, { externs, budget: { fuel: 50_000_000 } });
```

The second line is how you help a frozen instance over one large step.

## Inside the language

One part of a program can keep another in its place: [`runtime.isolate`](/std/runtime/#isolate) runs a function in an instance of its own, and gives an `Err` if it panics, over budget or not.

## See also

- [The host](/concepts/host/).
- [JavaScript API](/tools/runtime-api/#createruntime).
