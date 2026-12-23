---
title: Glossary
description: The words these docs use for the parts of a running program, each in a line or two.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/08-generics-and-traits/05-type-conditions.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/13-modules-and-packages/02-packages.md
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/05-declarations/05-annotations.md
  - website/src/content/docs/concepts/instances-and-messages.md
next:
  - start/tour
  - concepts/awaits-and-commits
  - concepts/instances-and-messages
---

```ista
from '/std/log' import * as log
from '/std/runtime' import * as runtime
from '/std/time' import * as time

live async fn main() -> String:                # live code: runs in this process
  await runtime.run("order-7") outcome()       # a context named order-7

ista const sending = order("lamp")             # one value per context, begun once
ista async fn outcome() -> String: await sending

ista async fn order(item: String) -> String:   # durable code: runs in an instance
  log.info("packing " + item)                  # one segment…
  await time.delay(1d)                         # …ends here, at a commit
  "sent " + item                               # and here is the next
```

## Running

**Activation.** One turn a host gives an instance: it runs until everything in it waits, then is put away.

**Call.** One run of a function. An async call goes on beside its caller until it is finished or let go.

**Commit.** The moment an instance is saved. It happens at every `await` in durable code. See [Awaiting](/reference/awaiting/).

**Context.** An instance with a name, which others can call into. See [Programs](/reference/programs/#contexts).

**Durable.** Able to stop at any time and carry on later, on this machine or another. Durable code is marked `ista`.

**Frozen.** What an instance is after a panic: it stands at its last commit until someone retries or ends it.

**Host.** The program around yours, in JavaScript. It starts your functions, keeps the store and provides every `extern`. `ista run` is one. See [The host](/concepts/host/).

**Instance.** One running piece of durable work, with its own memory.

**Job.** A call of live code that durable code asks for with `runtime.delegate`. It runs at least once.

**Live.** Running in memory, gone when the process stops. Live code is marked `live`.

**Program.** The files reached from one entry file, compiled together. It is also what a version is.

**Segment.** The code between two awaits. It is saved as a whole, or it never happened.

**Snapshot.** An instance's saved memory.

**Spawn.** To start a new instance from durable code.

**Step.** What a budget limits: one segment, or live code between two waits.

**Store.** Where a host keeps programs and snapshots.

**Suspended.** Waiting at an `await`.

**Waypoint.** A name for a place where a program waits, given with `@Waypoint`.

## Values

**Dispose.** To clean a value up, once nothing holds it. See [Holding and disposal](/reference/disposal/).

**Future.** A value that arrives later.

**Handle.** A value that leads to something shared, such as an inbox. Copying it copies the way there, not the thing.

**Hold.** To keep a value alive, by a variable, a field or anything else that contains it.

**Inert.** Holding nothing that needs cleanup.

**Revertible.** Able to be taken back until someone reads it. Said of messages.

**Sendable.** Able to go to another instance or to the host, because it is complete on its own.

**Value.** Data that is copied when you give it away, such as a number, a struct or an array.

## Types and code

**Condition.** What a type parameter must be, after its colon. See [Type conditions](/reference/type-conditions/).

**Context parameter.** A value a function takes through `using`. It has nothing to do with a context.

**Extern.** Declared in the program, provided by the host. See [Externs](/reference/externs/).

**Key.** The name a host uses for a function, with its path and parameter types. Also a field's name as a value, and what a map looks up.

**Literal type.** A type with one value, such as `"draft"`.

**Manifest.** The file `package.ista`.

**Mark.** `ista` or `live` before a function: the kind of code it is. See [Marks](/reference/marks/).

**Module.** One file.

**Narrowing.** Knowing more about a variable's type after a test.

**Package.** A folder with a `package.ista`.

**Prelude.** The names every file has without an import.

**Resolver.** What delivers a future's value.

**Shape.** A list of fields a struct must store.

**Trait.** A list of functions a type must have.

**Trailing lambda.** A function written after the call it is an argument of.
