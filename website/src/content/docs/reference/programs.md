---
title: Programs
description: A program begins in main, a live function that ista run starts. From there it runs durable work in named instances, or your own host calls the program's functions without a main.
references:
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/13-modules-and-packages/02-packages.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - reference/instances
---

Durable work outlives the process that began it, so a program needs a part that belongs to the process. That part starts the work the first time and finds it again every time after. This is the usual form, for a program that carries one order:

```ista title="main.ista"
from '/std/runtime' import * as runtime

ista const placing = place(lamp)                      # begun once
ista async fn outcome() -> String: await placing      # waits for its end

live async fn main() -> String:
  await runtime.run("order-17") outcome()
```

`place` is the durable function that does the work, and `lamp` is the order it is given. `ista run` starts `main`, which waits for `outcome` and then prints the text it gives, as JSON.

## `main` starts a program

A program has at most one `live async fn main()`. It stands in the **entry file**, the file you run. Without a name, `ista run` takes `main.ista`.

`main` is live because it belongs to the process. It waits in memory, saves nothing and ends with the process. When it returns, `ista run` prints its value and stops.

A `main` that reads the command line takes one parameter, a list of texts:

```ista title="tools/reindex.ista"
live async fn main(args: Array<String>) -> String: "Indexing " + args.join(", ")
```

`ista run reindex -- lamps chairs` gives it `["lamps", "chairs"]`: everything after `--`, as you wrote it. Without a `--`, the list is empty. A `main` without the parameter refuses arguments, so a mistyped command doesn't run.

## Running durable work from it

`runtime.run("order-17") outcome()` runs `outcome` in the [instance](/reference/instances/) named `order-17` and gives its value. If there is no such instance yet, it is made.

Every start of the program makes that call again. So `runtime.run("order-17") place(lamp)` would place a second order on the second start. An `ista const` is made once in an instance and saved with it, so `placing` begins the work once, and a later `outcome` waits for the same order.

To see a program carry on after a restart, run it with `ista run --store saved`. Without a store, everything is kept in memory and ends with the process.

If the instance [panics](/reference/errors/), `runtime.run` panics too, and `main` ends with that message.

## Keeping a runtime open

`runtime.run` serves one call. A program that makes several opens the runtime itself:

```ista
from '/std/runtime' import Runtime

live async fn payAndWait() -> String:
  const rt = await Runtime.open(runtime.hostStore())
  _ = await rt.call("order-17") paid(40)
  match await rt.call("order-17") outcome():
    case Ok(text): text
    case Err(error): "The order froze: " + error.message
```

- **`Runtime.open` carries on everything saved.** `runtime.hostStore()` is the store the program was started with, and all unfinished instances in it go on from their last save.
- **`rt.call(name) f(x)` calls into an instance.** Awaiting it gives a `Result`, whose `Err` is a panic of that instance.
- **The work runs only while `rt` is held.** When `payAndWait` returns, the instances stop where they were last saved. The next `Runtime.open` carries them on.

## Without `main`

A host of your own needs no `main`. It starts plain and live functions by their names, and calls durable ones into an instance. [Write a host in Node.js](/how-to/node-host/) shows how.

:::caution[Watch out]
A store belongs to one of the two: a `main` that opens it, or a host that runs the instances in it. They must never run at the same time, and nothing checks that for you.
:::

## Several programs in one package

A package can hold more programs, such as one that rebuilds a search index. `package.ista` gives each a name and its entry file:

```ista title="package.ista"
from '/std/package' import Package, Program

const package = Package:
  name: "github.com/your-name/shop"
  version: "0.1.0"
  ista: "^0.1"
  license: "UNLICENSED"
  programs:
    "main": Program{main: "/pkg/main", hosts: ["/pkg/host/orders.js"]}
    "reindex": Program{main: "/pkg/tools/reindex"}
```

`ista run reindex` then starts the `main` of `tools/reindex.ista`. The path has no `.ista` at its end. You can also give `ista run` a file directly, as in `ista run tools/reindex.ista`.

`hosts` lists the JavaScript files that provide the program's [`extern` functions](/reference/externs/) when `ista run` runs it. Each program has its own list, so `reindex` above can reach nothing outside: if its code calls an `extern`, it doesn't start, and the message names the function. A file given to `ista run` directly has no list.
