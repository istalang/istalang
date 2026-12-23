---
title: Coming from Kotlin
description: Null safety, data classes, trailing lambdas and structured concurrency carry over. Classes, inheritance and exceptions don't exist, and a suspended function can outlive the process.
references:
  - docs/spec/00-cheat-sheet/00-cheat-sheet.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/08-generics-and-traits/02-traits.md
  - docs/spec/10-expressions-and-operators/04-optionals.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/07-variables-and-references/02-value-semantics-and-handles.md
  - docs/spec/05-declarations/04-shared-structs.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/09-marks/01-marks-and-the-data-rule.md
  - docs/spec/14-persistence/00-persistence.md
  - website/src/content/docs/reference/context-parameters.md
---

Much of this will look familiar with other punctuation. Here is a small program, with what a Kotlin reader would ask about it:

```ista
struct Task { title: String, done = false }        # a data class

fn open(tasks: Array<Task>) -> Array<String>:
  tasks.filter { not it.done }.map { it.title }    # `it`, as you know it

fn isLong(self: Task) -> Bool: self.title.length() > 40   # an extension function
```

The last value of a function is what it returns.

## The same

- `T?` for what may be missing, with `?.` and `??`, which you know as `?:`.
- A value is smart cast after a test.
- Trailing lambdas, and `it`.
- `if` and `match` are expressions, and a `match` over an enum must be complete.
- Named arguments and defaults.
- Work you start belongs to a scope, and stops with it.

## Different

| In Kotlin | In Istalang |
| --- | --- |
| `val`, `var` | `const`, `let` |
| `data class Task(…)` | `struct Task { … }`, made with `Task{title: "a"}` |
| `task.copy(done = true)` | `Task{...task, done: true}` |
| `sealed interface` with classes | `enum`, whose cases carry fields |
| `fun Task.isLong()` | `fn isLong(self: Task)` |
| `interface`, `: Priced` | `trait`, met by having its functions |
| `"Hi $name"` | `` `Hi ${name}` `` |
| `mapOf("a" to 1)` | `["a": 1]` |
| `throw`, `runCatching` | return a `Result`, and pass a failure on with `?` |
| `suspend fun` | `ista async fn`, or `live async fn` |
| `async { load() }`, `job.await()` | `const job = load()`, `await job` |
| `select { … }` | `await select:` |
| `coroutineScope` | the block itself, or a `holder` |
| `context(logger: Logger)` | `using{ logger: Logger }` |

Blocks are made by indentation, as in Python.

## What will trip you

### An async call starts by itself

In Kotlin, calling a `suspend fun` waits for it. Here it starts running, and `await` waits:

```ista
ista async fn both(a: String, b: String) -> Int:
  const first = load(a)               # running
  const second = load(b)              # running beside it
  await first + await second
```

There is no `launch` and no dispatcher. Code in one instance never runs in parallel, so you need no lock.

### There are no classes

Data is a `struct`. What it can do are functions that take `self`, wherever you write them. Nothing inherits. To choose behaviour at run time, use an enum, a function value, or `any(SomeTrait)`.

### Structs and lists are copied

`val b = a` gives you a second name for one object. Here `b` is its own value:

```ista statements
const first = [1, 2]
let second = clone(first)
second.push(3)
const kept = first.length()    # 2: first is still [1, 2]
```

There is no `List` beside `MutableList`. What is in a `const` can't change, and what is in a `let` can. For one object with several users, there are [shared structs](/concepts/values-and-handles/).

### Cancelling isn't an exception

No `CancellationException` travels through your code. A call that nobody holds stops at its `await`, and its cleanups run. Write them with `onExit`, where you would use `finally`:

```ista
ista async fn guarded(id: String) -> Int:
  lock(id)
  const unlocking = onExit unlock(id)
  await load(id)
```

### A trait is met without saying so

There is no `: Priced` on the type. If the functions are there, it fits. They must stand in the file of the type or of the trait.

### Waiting can outlive the process

A coroutine is gone when the JVM stops. An `ista async fn` is saved at every `await` and carries on later. So `await time.delay(5d)` is a normal line. [Awaits and commits](/concepts/awaits-and-commits/) says what is saved.

## Next

- [A tour of the language](/start/tour/)
- [How types fit together](/concepts/types/)
- [An approval workflow](/tutorials/approval/)
