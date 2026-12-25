---
title: "JavaScript API: running programs"
description: The JavaScript modules with which a host runs built programs, and every function and option in them. It is for looking things up while you write a host.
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
  - src/hosting/host.ts
  - src/definition/formats/codec.ts
next:
  - how-to/node-host
  - how-to/own-store
  - how-to/browser
---

| Module | For |
| --- | --- |
| [`ista/host`](#istahost) | a host that activates, takes turns and wakes, over a store |
| [`ista/runtime`](#createruntime) | running durable instances over a store, one activation at a time |
| [`ista/live`](#istalive) | starting a built program with nothing kept |
| [`ista/store`](#istastore) | the shape of a store, and one in memory |
| [`ista/clock`](#istaclock) | real time, and a clock you set |
| [`ista/stdlib`](#createruntime) | what the standard library needs from JavaScript |
| [`ista/json`](#istajson) | JSON with exact whole numbers |
| [`ista/externs`](#functions-of-a-package) | using the JavaScript that a package brings for its `extern` functions |
| [`ista/refusal`](#refusals) | the error for a request that can't be done |
| [`ista/failure-messages`](#istalive) | the text of a failure that `ista/live` reports |

All have TypeScript types. A **built program** is the default export of the module that [`ista build`](/tools/cli/#build) writes. [Write a host in Node.js](/how-to/node-host/) puts the modules together.

## createRuntime

A runtime runs the instances of one store:

```js
import { randomBytes } from 'node:crypto';
import { realTime } from 'ista/clock';
import { createRuntime } from 'ista/runtime';
import { stdNatives } from 'ista/stdlib';

const runtime = createRuntime({
  natives: stdNatives,
  clock: realTime,
  seed: randomBytes(32),
  store,
});
```

| Option | Is |
| --- | --- |
| `natives` | always `stdNatives` |
| `clock` | `realTime`, or a `ManualClock` in tests |
| `seed` | 32 secret random bytes, from which the programs' random values are drawn. New ones at each start are fine, because an instance keeps its own |
| `store` | where instances are kept: see [below](#istastore) |
| `budget` | optional: `{ fuel, snapshotBytes }`, how much one step may do and how large a save may be. See [Limit what code can do](/how-to/limit-code/) |
| `reports` | optional: `{ logs(records), panicked(instance, panic) }`, called for instances that live code runs, since no `activate` of yours tells you about them |

The runtime has these functions:

| Function | Does |
| --- | --- |
| `deploy(program.compiled)` | makes a built program known and gives a [deployed program](#a-deployed-program). Deploy every version that still has instances, the newest last |
| `programOf(name)` | gives the deployed program that an instance runs |
| `inspect(name)` | gives `{ state, waitingAt }`: where an instance stood at its last save. It runs nothing |
| `retry(name, { externs })` | runs the step that froze an instance again |
| `terminate(name, { externs })` | ends a frozen instance, and cleans up what it held |

`retry` and `terminate` take a `budget` too. Both give a promise of `{ state, spawned, logs }`, with the meanings of `activate` below. If the state is `waiting` afterwards, activate the instance, so that its jobs run.

## A deployed program

`hash` identifies the version. `tables.starts` lists the functions a host may start, each with its `key`.

### activate

`activate` loads one instance and calls a function in it if you name one. It then runs the instance until everything in it waits, runs its jobs, and saves it:

```js
const ran = await program.activate('order-7', {
  externs,
  call: { id: 'c1', start: '/pkg/orders.paid(String, Int)', arguments: ['p1', 40] },
});
```

| Option | Is |
| --- | --- |
| `externs` | your functions, by key: all that the program declares |
| `call` | `{ id, start, arguments, create }`. `start` is the function's key. `id` is yours, to find the answer by. With `create: true` the instance is made if there is none |
| `now` | the time to act at, as a `bigint` of milliseconds. The clock's time without it |
| `signal` | an `AbortSignal` that ends the wait for jobs. A job cut off runs again next time |
| `budget` | takes the place of the runtime's for this activation |

It gives a promise of these:

| Field | Holds |
| --- | --- |
| `state` | where the instance stands: see [States](#states) |
| `waitingAt` | each place it waits at, as `{ waypoint, location }`: the [name you gave the place](/reference/testing-instances/), if any, and its file, line and column |
| `answers` | the calls that ended, this one or earlier ones: see below |
| `spawned` | the names of instances it started. Look at each, since they have timers of their own |
| `ended` | the names of instances that finished, froze or were ended. Wake those that wait for them |
| `logs` | what was logged: `{ instance, time, level, message, fields }`. The store doesn't keep it, so pass it on at once |

An answer has the `id` of its call as `call`, and one of three kinds:

| `kind` | Means | Also has |
| --- | --- | --- |
| `returned` | the function gave a value | `value` |
| `panicked` | the instance froze | `message`, `trace` |
| `unanswered` | the instance ended first | |

If one of your functions throws, or a job's promise rejects, `activate` rejects and nothing is saved.

:::caution[Watch out]
**Timers wait for jobs.** An activation sets off the timers that are due when it begins, then waits until the jobs are done. A timer that comes due meanwhile goes off in the next activation. Keep jobs short, or cut them off with `signal`.
:::

:::caution[Watch out]
**Never run two activations of one instance at the same time.** The runtime doesn't check, and the second would save over the first.
:::

### start

`start` runs a `live` or plain function. The first argument is the run's name, which `runtime.id()` gives inside:

```js
const { state } = await program.start('nightly', { externs, arguments: [] });
```

It runs `main` unless you give another key as `function`. The run is kept nowhere and ends with the promise. The durable instances it calls are kept in the runtime's store.

### outcomeText

`program.outcomeText(state)` writes the outcome of a finished state as JSON text, with whole numbers exact.

### What a host can start

- **By its key:** a function at the top level of a file, one that belongs to a type, or one that a constant of the file holds, such as `/pkg/app.page.open(Int)`.
- **A generic function for certain types:** `/pkg/views.wrap<Int>(Int)`. The build must keep it, with [`--start 'wrap<Int>'`](/tools/cli/#build).
- **With parameters that can be read from JSON.** None may be a `&` parameter. What it takes with [`using`](/reference/context-parameters/) must be optional, since a host can't provide it.
- **By its mark:** an `ista` function is called in an instance, with `activate`. A `live` or plain one runs with `start`.

What you pass is checked first. If it doesn't fit, the request is refused and nothing runs.

## States

| `state.kind` | Means | Also has |
| --- | --- | --- |
| `ready` | it was spawned and hasn't run | |
| `waiting` | it waits for a timer, a message or another instance | `until`, when its next timer is due, a `bigint` or `undefined`; `watching`, the names of the instances whose end it waits for |
| `finished` | its function returned | `outcome`; `encoded`, the outcome as JSON, which is the one to read |
| `panicked` | it is frozen | `message` and `trace` |
| `terminated` | it was ended after a panic | `message` and `trace` of that panic |

An instance you call by name never finishes, since it can always be called again. When its work is done it is `waiting`, with nothing in `waitingAt`.

## Your functions

You give the functions that the program declares as `extern` in one object, each under its [key](/reference/externs/):

```js
const externs = {
  '/pkg/orders.shelfOf(String)': (item) => shelves.get(item),
  '/pkg/orders.ship(String, String)': async (id, shelf) => carrier.book(id, shelf),
  '/pkg/orders.currency': () => 'EUR',
};
```

- **Values are JSON.** Each function takes its arguments as JSON values and gives one back. [Values as JSON](/reference/json-values/) has every type.
- **A constant** is a function without arguments, such as `currency`.
- **An `Int` arrives as a `bigint`.** You may give a `bigint` or a whole number.
- **`undefined` counts as `null`,** and so does giving nothing back. Inside an object, a field that is `undefined` is a missing one, so it takes its default.
- **What you get is frozen,** so copy an object or a list before you change it.
- **A value given twice is the same object.** As long as the instance is in memory and hasn't changed the value, `===` is true, so a page can skip drawing it again.

[Externs](/reference/externs/) says what happens when one of them fails.

After its own arguments, each function gets one more, about the call:

| Field | Holds |
| --- | --- |
| `instance` | the name of the instance that calls |
| `effect` | a key that is the same when the call is repeated. Use it together with the function and its arguments. Only a direct call from durable code has one: see [Make a call safe to repeat](/how-to/idempotent-calls/) |
| `program` | the hash of the program that calls |
| `resolver()` | gives the means to answer later: see below |

### Functions that answer later

An `extern live async fn` can give a promise. A promise can't be told that nobody waits for it any more, so where you need to know that, take the resolver instead. Here a program waits for a button, and the page stops listening when the program no longer waits:

```js
'/pkg/page.pressed(String)': (button, call) => {
  const { resolve, onCancel } = call.resolver();
  const stop = listen(button, () => resolve(null));
  onCancel(stop);
},
```

| Function | Does |
| --- | --- |
| `resolve(value)` | answers. A second time is a bug, and panics |
| `tryResolve(value)` | answers if nobody has, and says whether it did |
| `onCancel(callback)` | has `callback` called once if the program lets go of the wait first |

Take the resolver before your function returns. If you lose it without answering, the program panics and names the function, though maybe not at once: JavaScript has to notice first that nothing holds the resolver.

### Functions of a package

A [package](/reference/packages/) that declares `extern` functions may bring the JavaScript for them. In that file each key is written as the package sees itself, with `/pkg` for its own root, while your program knows the same function by the path you linked the package under. `mountedExterns` turns the one into the other:

```js
import { readFileSync } from 'node:fs';
import { mountedExterns } from 'ista/externs';
import files from '../shared/host/files.js';

const { body } = JSON.parse(readFileSync('./builds/app.json', 'utf8'));
const externs = {
  ...mountedExterns(files, '/lib/shared', body.packages),
  '/pkg/orders.currency': () => 'EUR',
};
```

`app.json` is the interface that [`ista build --interface`](/tools/cli/#build) writes. It says where each package's own links lead, which decides the names of the types they share.

## ista/live

A built program can start itself, without a runtime or a store:

```js
import program from './builds/app.mjs';

const end = await program.start({ externs });
```

It keeps nothing. Durable instances it calls are in memory and end with it, which suits a page, a script or a test.

| Option | Is |
| --- | --- |
| `function`, `arguments` | which function to start, by key, and what to pass. `main` without them |
| `externs` | your functions |
| `name` | what `runtime.id()` gives |
| `clock`, `seed` | real time and random bytes without them |
| `budget` | `{ fuel }` |

It gives one of three outcomes, each with the `logs` too:

| `kind` | Means | Also has |
| --- | --- | --- |
| `finished` | the function returned | `encoded`, which is `{ outcome, text }`: the outcome as a JSON value and as JSON text |
| `failed` | it panicked, or used up its `fuel` | `failure`, with a `trace`. `failureMessage(failure)` from `ista/failure-messages` gives its text |
| `unsettled` | it waits for something that can't come | |

If one of your functions throws when it is called directly, the promise rejects with that error.

`program.starts` lists the keys it can start, and `program.compiled` is what `deploy` takes.

## ista/host

`new Host(options)` is a host's loop around a runtime of its own: it activates instances in turn and wakes them when they are due.

| Option | Is |
| --- | --- |
| `programs` | what `deploy` takes, the newest last. A new instance runs the newest |
| `store` | where instances are saved |
| `externs` | your functions, or a function that gives them for a deployed program |
| `report` | `logs(records)`, `frozen(name, panic)`, `failed(name, error)` for a wake that failed, and `refused(name, error)` for an instance that nothing here can read: no program stands for it, or its row is no saved instance. Each is optional |
| `clock`, `seed`, `natives`, `budget` | as for `createRuntime`. Real time, random bytes and the standard library without them |
| `turnOf` | gives the name of the group an instance takes turns in. Each instance alone without it |
| `elsewhere` | says whether another host wakes an instance |
| `retryAfter` | milliseconds as a `bigint` until a failed wake is tried again, or `'never'`. A minute without it |
| `ran` | called with `(name, activation, program)` after each activation, before the turn passes on |

| Method | Does |
| --- | --- |
| `begin(name, start, arguments)` | starts a function in a new instance, and does nothing if the instance is there |
| `call(name, start, arguments)` | calls a function in an instance. It gives the call's answer, or `undefined` while the call still runs |
| `activate(name, { call, program })` | one activation in the instance's turn, with a `call` as [`activate`](#activate) takes it. `program`, one of `host.programs`, runs an instance that is new |
| `resume()` | activates what the store left waiting, and reports what is frozen or refused. Call it once as the process starts |
| `where(name)` | what `inspect` gives |
| `frozen()` | the instances that only you can move on: the frozen ones with their state, and those no program here can read, with the message as `refused` |
| `versions()` | how many unfinished instances each program has, by hash |
| `retry(name)`, `end(name)` | retries or ends a frozen instance, and activates it afterwards if it waits |
| `arm(name)`, `disarm(name)` | plans the wake of an instance you wrote to the store yourself, and stops waking one before you remove it |
| `idle()`, `busy()` | a promise for the moment no activation runs or waits, and whether one does |

It keeps its turns and timers in memory, so one host runs over one store.

## ista/store

A store is an object with seven functions: `readSnapshot`, `writeSnapshots`, `instances`, `readDefinition`, `writeDefinition`, `readLegend` and `writeLegend`. [Keep instances in your database](/how-to/own-store/) says what each does.

`memoryStore()` gives one in memory, which also has `remove(name)`.

## ista/clock

- **`realTime`:** `now()` gives the time as a `bigint` of milliseconds since 1970. `until(time, signal)` gives a promise that resolves at that time, or when the `signal` aborts. It handles waits longer than the 24 days a JavaScript timer can take.
- **`new ManualClock(start)`:** a clock for tests. `set(time)` moves it. Waiting on it takes no time, because `until` moves it to the time asked for.

## ista/json

- **`encodeJson(value)`** writes JSON text and accepts a `bigint`, which `JSON.stringify` doesn't.
- **`decodeJson(text)`** reads it without rounding: a whole number too large for a `number` comes as a `bigint`.

They are for what you get from the runtime, since every `Int` in it is a `bigint`.

## Refusals

A request that can't be done is refused with a `Refusal`, and nothing has run. The promise rejects with it. `inspect` and `programOf` give no promise, so they throw it. Its `reason` says why:

| `reason` | Means |
| --- | --- |
| `missingNatives` | `externs` lacks functions the program declares. The message names them |
| `reservedName` | `externs` has a key of the standard library |
| `unknownInstance` | the store has no such instance |
| `otherProgram` | the instance runs another version. Use `programOf(name)` |
| `unknownDefinition` | the instance's version isn't deployed, and the store has no legend of it, the text that says what its saves mean |
| `untranslatable` | the instance's version isn't deployed, and [the newer one can't take it over](/concepts/versions/). The message names what is missing |
| `notStartable` | there is no such function to start, or it can't be started this way |
| `unfitJson`, `noJsonForm` | a value doesn't fit its type, or can't be written as JSON |
| `notPanicked` | only a frozen instance can be retried or ended |
| `unfitSeed`, `unfitBudget` | the option isn't valid |
| `unknownPackage`, `unknownExtern` | `mountedExterns` got a path that links no package, or a key that means nothing in that package |
| `snapshotMismatch` | the saved text doesn't belong to that version |

`reason` lets you handle one of them, here an order that isn't there:

```js
import { Refusal } from 'ista/refusal';

try {
  await program.activate(name, { externs, call });
} catch (error) {
  if (!(error instanceof Refusal && error.reason === 'unknownInstance')) throw error;
  response.writeHead(404).end();
}
```
