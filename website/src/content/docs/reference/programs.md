---
title: Programs and instances
description: A program starts at a live main. Durable work runs in instances, which are saved, have names, and can be called again.
references:
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/13-modules-and-packages/02-packages.md
  - src/stdlib/runtime/runtime.ista
  - website/src/content/docs/concepts/versions.md
next:
  - concepts/instances-and-messages
  - reference/externs
  - concepts/versions
---

```ista
from '/std/log' import * as log
from '/std/runtime' import * as runtime
from '/std/time' import * as time

live async fn main() -> String:
  await runtime.run("orders") outcome()

ista const processing = processAll(["lamp", "desk"])   # begun once, however often the program starts
ista async fn outcome() -> String: await processing

ista async fn processAll(items: Array<String>) -> String:
  for item in items:
    spawn deliver(item)                  # an instance of its own, for each
  await time.delay(1d)
  `${items.length()} orders started`

ista async fn deliver(item: String):
  await time.delay(3d)
  log.info("delivered " + item)
```

## `main`

A program has at most one `live async fn main()`, without parameters, in its first file. `ista run` starts it. It runs in memory and ends with the process, so its job is to start durable work and wait for it.

A program run by your own [host](/how-to/node-host/) needs no `main`: the host starts plain and `live` functions by name, and calls `ista` ones into a context.

## Instances

An **instance** is one running piece of durable work. It has its own memory, is saved at each `await`, and shares nothing with others. One that waits for a month is only a saved text in the [store](/how-to/own-store/).

There are two ways to get one.

### Contexts

A **context** is an instance with a name. Live code calls into it, and the first call makes it:

| Call | Does |
| --- | --- |
| `runtime.run(name) f(x)` | runs `f` in the context `name` and gives its result, or panics if the context does. The usual choice in `main` |
| `Runtime.open(runtime.hostStore())` | opens the store and carries on all the work saved in it |
| `rt.call(name) f(x)` | calls `f` in a context. Await it for a `Result` |

```ista
from '/std/runtime' import * as runtime
from '/std/runtime' import Runtime

live async fn main():
  const rt = await Runtime.open(runtime.hostStore())
  const order = rt.call("order-7") waitForPayment()
  _ = await rt.call("order-7") pay(900)              # the same instance: they share memory
  _ = await order
```

- Several calls can run in one context at once, side by side. They see the same [`ista const`](/reference/variables-and-constants/#one-value-per-context) values, which is how one call sends another a message.
- **Each call starts the function anew,** also when you run the program a second time. `runtime.run("orders") processAll(…)` would send every order again. Work to do once goes in an `ista const`, and the function you call awaits it, as `outcome` does above.
- Letting go of a call doesn't stop it.
- **The work runs only while you hold the `Runtime`.** When it is let go, the instances stop where they are saved. The next `open` carries on.
- What `rt.call` gives is an `Err` if the context panics.
- A name can't contain `/`.
- What goes in and comes out must be [sendable](/reference/marks/#sendable-values).
- `runtime.id()` is a name for the current run.

### Spawning

`spawn f(x)` starts a new, independent instance from durable code and goes on at once.

```ista
ista async fn parent() -> String:
  const child = spawn count(3)
  match await child.result():
    case Ok(n): `it counted to ${n}`
    case Err(error): "it panicked: " + error.message

ista async fn count(to: Int) -> Int:
  await time.delay(1h)
  to
```

- It exists once your code is saved. If your code runs again, it isn't started twice.
- It keeps running when the one that spawned it ends.
- `child.result()` waits for its end. An `Instance` can be sent to others, who can wait for it too.
- What it is given is copied, so it must be sendable. It can't share your inbox or a `Shared`.
- [`runtime.isolate(f)`](/std/runtime/) spawns, waits, and ends the instance if it panics.

For work that should end with your function, don't spawn. Start an async call and keep its future.

## The code an instance runs

An instance runs the version of the program it started with, however many you deploy after it, for as long as the host has that version. Instances started later use the new one. [Versions and deploys](/concepts/versions/) says what happens once the old one is gone, and how to plan for it.

## Several programs in one package

`package.ista` can name more: `programs: ["reindex": "/pkg/tools/reindex"]`. Then `ista run reindex`. See [Packages](/reference/packages/).
