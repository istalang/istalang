---
title: "JavaScript API: running programs"
description: The modules a host uses. istalang/runtime runs instances over your store, and istalang/live starts a built program directly.
references:
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - src/runtime/host/index.ts
  - src/runtime/host/binding.ts
  - src/runtime/host/entries/activation.ts
  - src/runtime/host/entries/programs.ts
  - src/runtime/host/entries/instance-calls.ts
  - src/runtime/host/boundary/host-natives.ts
  - src/runtime/instance-state.ts
  - src/runtime/refusal.ts
  - src/runtime/store.ts
  - src/runtime/clock.ts
  - src/live/program.ts
  - src/definition/formats/codec.ts
  - website/src/content/docs/how-to/own-store.md
next:
  - how-to/node-host
  - how-to/own-store
  - how-to/browser
---

| Module | For |
| --- | --- |
| [`istalang/runtime`](#createruntime) | running durable instances over a store |
| [`istalang/live`](#istalanglive) | starting a built program with nothing kept |
| [`istalang/store`](#istalangstore) | the shape of a store, and one in memory |
| [`istalang/clock`](#istalangclock) | real time, and a clock you set |
| [`istalang/stdlib`](#createruntime) | what the standard library needs from JavaScript |
| [`istalang/json`](#istalangjson) | JSON with exact integers |
| [`istalang/refusal`](#refusals) | the error for a request that can't be done |

All have TypeScript types. [Write a host in Node.js](/how-to/node-host/) puts them together.

A **built program** is the default export of the module that `ista build` writes.

## createRuntime

```js
import { randomBytes } from 'node:crypto';
import { realTime } from 'istalang/clock';
import { createRuntime } from 'istalang/runtime';
import { stdNatives } from 'istalang/stdlib';

const runtime = createRuntime({
  natives: stdNatives,
  clock: realTime,
  seed: randomBytes(32),
  store,
});
```

| Option | |
| --- | --- |
| `natives` | always `stdNatives` |
| `clock` | `realTime`, or a `ManualClock` in tests |
| `seed` | 32 secret random bytes, from which random values are drawn. New ones each time are fine: an instance keeps its own |
| `store` | where instances are kept: see [below](#istalangstore) |
| `budget` | optional. `{ fuel, snapshotBytes }`: see [Limit what code can do](/how-to/limit-code/) |
| `reports` | optional. `{ logs(records), panicked(instance, panic) }`, for instances that live code runs |

The runtime has these functions:

| | |
| --- | --- |
| `deploy(program.compiled)` | makes a built program known, and gives a [deployed program](#a-deployed-program). Deploy every version that still has instances, the newest last |
| `programOf(name)` | the deployed program an instance runs |
| `inspect(name)` | where an instance stands. Runs nothing |
| `retry(name, { externs })` | runs the step again that froze an instance |
| `terminate(name, { externs })` | ends a frozen instance, and cleans up what it held |

`retry` and `terminate` give a promise of `{ state, spawned, logs }`. Afterwards, activate the instance if its state is `waiting`, so that its jobs run.

## A deployed program

`hash` identifies the version. `tables.starts` lists the functions a host may start, each with its `key`.

### activate

```js
const ran = await program.activate('order-7', {
  externs,
  call: { id: 'c1', start: '/pkg/orders.paid(String, Int)', arguments: ['p1', 40] },
});
```

Loads one instance, calls a function in it if you say so, runs it until everything in it waits, runs its jobs, and saves it.

| Option | |
| --- | --- |
| `externs` | your functions, by key. All that the program declares |
| `call` | `{ id, start, arguments, create }`. `id` is yours, to find the answer by. With `create: true` it makes the instance if it isn't there |
| `now` | the time to act at, as a `bigint` of milliseconds. The clock's by default |
| `signal` | an `AbortSignal` that stops the wait for jobs. A job cut off runs again next time |
| `budget` | replaces the runtime's, for this activation |

It gives:

| | |
| --- | --- |
| `state` | where the instance stands: see [below](#states) |
| `waitingAt` | each place it waits at: `{ waypoint, location }` |
| `answers` | the calls that ended, yours or earlier ones: `{ call, kind: 'returned', value }`, `{ call, kind: 'panicked', message, trace }` or `{ call, kind: 'unanswered' }` |
| `spawned` | names of instances it started. Look at each: they have timers of their own |
| `ended` | names of instances that ended. Wake those that watch them |
| `logs` | what was logged: `{ instance, time, level, message, fields }`. The store doesn't keep it, so pass it on at once |

If one of your functions throws, or a job's promise rejects, `activate` rejects and nothing is saved.

:::caution[Watch out]
**Timers wait for jobs.** An activation fires what is due when it begins, then waits until the jobs are done. A timer that comes due meanwhile goes off in the next activation. Keep jobs short, or cut them off with `signal`.
:::

:::caution[Watch out]
Never run two activations of one instance at the same time. The runtime doesn't check, and the second would save over the first.
:::

### start

```js
const { state } = await program.start('nightly', { externs, arguments: [] });
```

Runs a `live` or plain function, `main` unless you name another as `function`. It is kept nowhere and ends with the promise. The durable instances it calls are kept in the runtime's store.

### outcomeText

`program.outcomeText(state)` writes a finished state's outcome as JSON text, with integers exact.

### What a host can start

- A function at the top level of a file, a static function, or a function that a top-level constant holds, such as `/pkg/app.page.open(Int)`.
- Its parameters must be readable from JSON, and none may be a `&` reference. If it takes something with `using`, that must be optional, since no host can provide it.
- `ista` functions are called in an instance, with `activate`. `live` and plain ones run with `start`.
- A generic function, for certain types: `/pkg/views.wrap<Int>(Int)`. The build must keep it, with [`--start 'wrap<Int>'`](/tools/cli/#build).
- What you pass is checked first. If it doesn't fit, the request is refused and nothing runs.

## States

| `state.kind` | Also has |
| --- | --- |
| `ready` | it was spawned and hasn't run |
| `waiting` | `until`, when its next timer is due (a `bigint`, or `undefined`), and `watching`, the instances whose end it waits for |
| `finished` | `outcome`, and `encoded`, the outcome as JSON |
| `panicked` | `message` and `trace`. It is frozen |
| `terminated` | `message` and `trace` of the panic it was ended for |

An instance you call by name never finishes, since it can always be called again. It is `waiting`, with nothing in `waitingAt`.

## Your functions

```js
const externs = {
  '/pkg/orders.shelfOf(String)': (item) => shelves.get(item),
  '/pkg/orders.ship(String, String)': async (id, shelf) => carrier.book(id, shelf),
  '/pkg/orders.currency': () => 'EUR',
};
```

Each takes the arguments as JSON values and gives a JSON value back. A constant is a function without arguments. An `Int` arrives as a `bigint`, and you may give a `bigint` or a whole number. Nothing, or `undefined`, counts as `null`. Inside an object, a field that is `undefined` is a missing one, so it takes its default. [Values as JSON](/reference/externs/#values-as-json) has every type.

After the arguments comes one more, about the call:

| | |
| --- | --- |
| `instance` | who calls: the instance's name |
| `effect` | a key that is the same when the call is repeated. Use it together with the function and its arguments. Only for a direct call from durable code: see [Make an external call safe to repeat](/how-to/idempotent-calls/) |
| `program` | the hash of the program that calls |
| `resolver()` | see below |

### Functions that answer later

An `extern live async fn` can give a promise. When you need to know that nobody waits any more, take the resolver instead:

```js
'/pkg/page.pressed(String)': (button, call) => {
  const { resolve, onCancel } = call.resolver();
  const stop = listen(button, () => resolve(null));
  onCancel(stop);
},
```

| | |
| --- | --- |
| `resolve(value)` | answers. A second time is a bug, and panics |
| `tryResolve(value)` | answers if nobody has. Says whether it did |
| `onCancel(callback)` | called once if the program lets go of the wait first |

Take it before your function returns. If you lose it without answering, the program panics and names the function.

## istalang/live

```js
import program from './builds/app.mjs';

const end = await program.start({ externs });
```

The module you built can start itself. It keeps nothing: durable instances it calls are in memory, and end with it. That suits a page, a script or a test.

| Option | |
| --- | --- |
| `function`, `arguments` | which function, by key. `main` by default |
| `externs` | your functions |
| `name` | what `runtime.id()` gives |
| `clock`, `seed` | real time and random by default |
| `budget` | `{ fuel }` |

It gives `{ kind: 'finished', outcome, text, logs }`, `{ kind: 'panicked', message, trace, logs }`, or `{ kind: 'unsettled', logs }` when it waits for something that can't come.

`program.starts` lists the keys it can start, and `program.compiled` is what `deploy` takes.

## istalang/store

A store is an object with `readSnapshot`, `writeSnapshots`, `instances`, `readDefinition`, `writeDefinition`, `readLegend` and `writeLegend`. [Keep instances in your own database](/how-to/own-store/) says what each does.

`memoryStore()` gives one in memory, which also has `remove(name)`.

## istalang/clock

- `realTime`: `now()` gives the time as a `bigint` of milliseconds, and `until(time, signal)` a promise that resolves then. It handles waits longer than the 24 days a JavaScript timer can take.
- `new ManualClock(start)`: a clock for tests. `set(time)` moves it, and waiting on it takes no time.

## istalang/json

`encodeJson(value)` writes JSON text and accepts `bigint`, which `JSON.stringify` doesn't. `decodeJson(text)` reads it without rounding: a whole number too large for a `number` comes as a `bigint`.

Use them for what you get from the runtime.

## Refusals

When a request can't be done, the promise rejects with a `Refusal`. Nothing has run. Its `reason` says why:

| `reason` | |
| --- | --- |
| `missingNatives` | `externs` lacks functions the program declares. The message names them |
| `reservedName` | `externs` has a key of the standard library |
| `unknownInstance` | the store has no such instance |
| `otherProgram` | the instance runs another version. Use `programOf(name)` |
| `unknownDefinition` | the instance's version isn't deployed, and the store has no legend of it |
| `untranslatable` | the instance's version isn't deployed, and [the newer one can't take it over](/concepts/versions/#when-the-old-code-is-gone). The message names what is missing |
| `notStartable` | there is no such function to start, or it can't be started this way |
| `unfitJson`, `noJsonForm` | a value doesn't fit its type, or can't be written as JSON |
| `notPanicked` | only a frozen instance can be retried or ended |
| `unfitSeed`, `unfitBudget` | the option isn't valid |
| `snapshotMismatch` | the saved text doesn't belong to that version |

```js
import { Refusal } from 'istalang/refusal';

if (error instanceof Refusal && error.reason === 'unknownInstance') { … }
```
