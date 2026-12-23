---
title: Limit what code can do
description: How a host bounds code that a customer or a model wrote, in what it can reach, how long one of its steps runs and how much it saves.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/runtime/host/binding.ts
  - src/runtime/run/executions/fuel.ts
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
next:
  - concepts/host
  - reference/externs
  - tools/runtime-api
---

A shop lets its customers write rules, such as when an order gets a discount. Before it runs them, three things need a limit: what the code reaches, how long a step runs, and how much it saves. The first is as narrow as the functions you give it. The other two have no limit until you set one.

## What it can reach

The language has no files, no network and no way to load code, so an `extern` function of your host is the only way out. A build can list those that a program asks for:

```sh
npx ista build rules.ista --out rules.mjs --interface rules.json
```

`body.externs` in `rules.json` has each one with its key and types, those of the packages it uses too. Compare the keys with the ones you allow before you run it. If the program asks for one that you don't provide, the runtime refuses to run it.

What you do provide is yours to guard:

- **Check who calls.** The last argument of each function has the calling instance's name as `instance`. A function that reads orders can then refuse those of another customer.
- **Give narrow functions.** `findOrder(id)` can be guarded, and `query(sql)` can't.

## How long a step runs

A step is the code from one save to the next. The option `budget` limits each one:

```js
const runtime = createRuntime({
  natives: stdNatives,
  clock: realTime,
  seed,
  store,
  budget: { fuel: 10_000_000, snapshotBytes: 1_000_000 },
});
```

**`fuel`** counts work: one for each call, each turn of a loop, and each element that is copied or compared. An endless loop runs out of it, and the instance [freezes](/how-to/fix-frozen/):

```text
A step ran longer than its budget allows.
```

Fuel isn't time, because a step has to use the same amount on every machine and in every retry. As a rough guide, a loop that used ten million took about a tenth of a second on a laptop. Measure your own programs and leave room.

Waiting is free. An instance can run for a year on a small budget if each step is short.

## How much it saves

**`snapshotBytes`** is the largest size of an instance's saved text. One that would grow past it freezes at that save:

```text
A snapshot of 592602 bytes is larger than the 100000 the host's budget allows.
```

## Memory within a step

Neither limit covers memory between two saves, where code can build a huge text and drop it again. JavaScript can limit that for a worker, a thread with memory of its own. So the whole host runs in one:

```js
import { Worker } from 'node:worker_threads';

const worker = new Worker(new URL('server.mjs', import.meta.url), {
  resourceLimits: { maxOldGenerationSizeMb: 256 },
});
worker.on('exit', () => startAgain());
```

`startAgain` stands for your code that makes the worker again. At the limit the worker ends, and a new one carries on from the last saves. Everything in that worker is interrupted, so code you don't trust gets a worker of its own.

:::caution[Watch out]
These are limits of the language, not of the operating system: they hold as long as the compiler and the runtime have no mistake. For code from strangers, add your platform's isolation around the process.
:::

## More for one run

An activation or a retry takes a budget of its own. Each field in it replaces the runtime's:

```js
await program.activate(name, { externs, budget: { fuel: 1_000_000 } });
await runtime.retry(name, { externs, budget: { fuel: 50_000_000 } });
```

The second line helps a frozen instance over one large step.

Inside a program, [`runtime.isolate`](/std/runtime/) keeps one part from freezing the rest. It runs a function in an instance of its own and gives an `Err` if that panics, for example because its fuel ran out.
