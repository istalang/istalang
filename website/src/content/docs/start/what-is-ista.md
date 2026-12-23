---
title: What Ista is
description: Ista is a typed language for programs that wait for people, other systems or dates. A durable function can pause for days and carry on after a crash, because its state is saved at every await.
references:
  - docs/spec/01-overview/00-overview.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - website/src/content/docs/start/why-ista.md
  - website/src/content/docs/how-to/deliver-events.md
next:
  - start/why-ista
  - start/quickstart
  - start/tour
---

Some work takes seconds to do and weeks to finish: an expense waits for a manager, a payment for a bank. In most languages you can't write that as one function, since the process it runs in won't live that long. You split it into a state column, a queue, a scheduled job and a webhook handler, and no single place shows the whole.

In Ista it stays one function. This one asks a manager to approve an expense and gives up after five days:

```ista
ista const answers = Inbox.create<Bool>()
ista fn answer(approved: Bool): answers.send(approved)

ista async fn expense(claim: Claim) -> String:
  askManager(claim)
  await select:
    case answers.receive() as approved:
      if not approved: return "rejected"
      pay(claim.person, claim.amount)
      "paid"
    case time.delay(5d): "nobody answered"
```

- **`await`** marks a place where the function waits. The mark `ista` makes the function durable: at every `await`, its variables and its position in the code are saved. After a crash it continues from there, on the same machine or another.
- **`answers`** is an inbox, a queue of messages inside the program. When the manager decides, your application calls `answer`, which puts the decision in it.
- **`select`** waits for several things and runs the case of the first to happen. The others are called off, so an answer cancels the timer.
- **`time.delay(5d)`** is a timer that is saved too. If the process stops on day two, the timer still ends on day five.

If the process stops between two saves, the code since the last one runs again, because nothing it did was saved. So `pay` may be called twice, and the payment service must be able to [recognize a repeat](/how-to/idempotent-calls/).

## What you no longer build

The function's saved position replaces the table of states and the job that moves rows along. An [inbox in each running claim](/how-to/deliver-events/) replaces the handler that looks up a row when an answer comes.

Code that undoes the first steps when a later one returns a failure stands [beside the step it undoes](/tutorials/payment/). You write it with `onExit`, which runs code when the block around it ends.

## Python's shape, with checked types

Blocks are made by indentation, as in Python, but types are checked before anything runs. Union types and backtick templates are close to TypeScript's. Enums whose variants carry data are familiar from Rust, and from Kotlin's sealed classes.

Here, `payable` turns a decision into an amount or a failure, and `withFee` adds a fee to the amount:

```ista
enum Decision { Approved(amount: Int), Rejected(reason: String), Expired }

const fee = 2

fn payable(decision: Decision) -> Result<Int, String>:
  match decision:
    case Approved(amount): Ok(amount)
    case Rejected(reason): Err(`rejected: ${reason}`)
    case Expired: Err("nobody answered")

fn withFee(decision: Decision) -> Result<Int, String>:
  const amount = payable(decision)?
  Ok(amount + fee)
```

A `Result` is either `Ok` with a value or `Err` with a failure. The `?` takes the value out of an `Ok`, or returns the `Err` from `withFee` at once. A function gives its last value, so `payable` needs no `return`. Without the case for `Expired`, the program doesn't compile.

- **Failures are returned, not thrown.** The result type says that a function can fail, and silently ignoring a `Result` is a compile error.
- **Structs, arrays and maps are values.** Assigning or passing one gives a copy, so changing the copy leaves the original as it was.
- **There are no classes.** Data is a struct, and its methods are functions whose first parameter is `self`. A type meets a trait, Ista's kind of interface, by having the functions it lists.
- **An async call starts at once.** `await` only waits for it. When no variable or other value holds the call any longer, it is stopped.
- **There are two kinds of async function.** An `ista async fn` is saved and can wait for days. A `live async fn` waits in memory and ends with its process, as async functions do in other languages.

## It runs inside your application

Ista is one npm package, `istalang`, short for "the Ista language". Programs compile to JavaScript and run in Node.js or in a browser, with no server to install.

The language itself has no network, files or database. Your application, called the program's [host](/concepts/host/), supplies the functions that reach them, such as `askManager` and `pay`. It also provides the store for the saved state, and wakes a waiting program when its time comes.

## Work that waits, and work that doesn't

Ista fits a process that waits for people, for other systems or for a date: approvals, onboarding, orders and refunds, rollouts, AI agents, and apps whose screens follow such a process.

A web server that answers and forgets, or a heavy computation, gains nothing from it. [Why Ista](/start/why-ista/) gives each reason to choose it, with its limits.
