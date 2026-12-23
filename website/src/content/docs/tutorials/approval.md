---
title: An approval workflow
description: A leave request that waits up to five days for its manager and reminds them every day, built and tested step by step.
references:
  - website/programs/approval/leave.ista
  - website/programs/approval/leave.test.ista
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/18-testing/00-testing.md
  - website/src/content/docs/how-to/deliver-events.md
next:
  - tutorials/payment
  - how-to/deliver-events
  - how-to/node-host
---

A leave request that waits for days usually needs a table for its state, a job that sends reminders and another that finds expired requests. Here one small program does all three. Building it teaches you to wait for a person, set a deadline, run work alongside, and test five days in a moment.

The diagram shows what passes between the program and the manager:

```mermaid
sequenceDiagram
  participant P as Program
  participant M as Manager
  P->>M: the request
  loop every day until it ends
    P->>M: a reminder
  end
  alt within five days
    M->>P: an answer
  else no answer
    P->>P: expired
  end
```

It takes about fifteen minutes, and it assumes you have [installed Ista](/start/install/). In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir approval && cd approval
npx ista init
```

The program goes in `leave.ista`, and its test in `leave.test.ista`.

## Describe a request and its decision

A request is a `struct`, a group of named fields:

::program{file="approval/leave.ista" part="request"}

It ends in one of three ways. An `enum` lists them, each with the data it carries:

::program{file="approval/leave.ista" part="decision"}

Code that uses `match` on a `Decision` must handle all three, or the compiler says which is missing.

## Name what the host provides

A program can't reach a screen or send a message by itself. The application that runs it, its [host](/concepts/host/), does that. An `extern` declares a function the host provides, so it has a name and types but no body:

::program{file="approval/leave.ista" part="externs"}

## Give the answer a way in

The manager answers in another part of your application, perhaps days later. The answer arrives in an inbox, a queue of messages inside the program. Import it at the top of the file:

::program{file="approval/leave.ista" part="inbox"}

Here `answers` is the inbox, and `answer` puts a decision in it:

::program{file="approval/leave.ista" part="answer"}

- **The type in angle brackets** says what the inbox carries, here a `Decision`.
- **The mark `ista`** stands on durable code, which is saved while it waits and carries on after a restart. `answer` has the mark because it uses an `ista const`, which only durable code can reach.
- **Each request has its own inbox.** It runs as its own [instance](/concepts/instances-and-messages/), a running workflow with its own memory, and an `ista const` is made once in each.
- **The host calls `answer`** [in the right instance](/how-to/deliver-events/) when the manager has decided. An answer that comes early stays in the inbox until the program receives it.

## Wait for an answer or five days

The deadline is a timer from `/std/time`, so import that at the top as well:

::program{file="approval/leave.ista" part="time"}

This first version of `decide` shows the request, then waits for an answer or the deadline:

```ista title="leave.ista"
ista async fn decide(req: LeaveRequest) -> Decision:
  showOnScreen(req.manager, req)
  await select:
    case answers.receive() as decision: decision
    case time.delay(5d): Expired
```

- **`async`** lets the function wait with `await`. Its state is [saved at every `await`](/concepts/awaits-and-commits/), so if the process stops on day two, the timer still ends on day five.
- **`select`** runs the case that is ready first and releases the other, so an answer cancels the timer. `as decision` names the message received, and `5d` means five days.
- **The value of that case** is the result of `decide`, because a function gives its last value. `Expired` needs no `Decision.` before it, because the result type already says which enum is meant.

A crash doesn't undo an `extern` call. If the process stops after `showOnScreen` but before the next save, the call runs again. The same is true of `remind`, so make sure your host can [handle a repeated call](/how-to/idempotent-calls/).

## Remind the manager every day

The reminders are a loop in a function of their own:

::program{file="approval/leave.ista" part="reminders"}

A timer fires once, so each round makes a new one. The loop has no end of its own, so `decide` keeps it in a holder, a value that owns running calls and stops them when it is released. Replace the first `decide` with this one:

::program{file="approval/leave.ista" part="decide"}

`holder()` makes the holder, and the variable `hold` names it. `remindDaily(req)` has no `await`, so it runs alongside the `select`, and the `hold` before it hands the call to the holder. When `decide` returns, [its holder is released](/concepts/lifetimes/) and the reminders stop.

:::caution[Watch out]
An async call you neither await nor keep is an error, because nothing would hold it and it would be stopped. Write `await`, or give it to a holder.
:::

## Test five days in a moment

The tests replace the `extern` functions and move a fake clock. Put them in `leave.test.ista`:

::program{file="approval/leave.test.ista" part="test"}

- **`@Suite`** marks the function that lists the tests. Each `test` has a title, a setup and a body. The setup `withClock` gives the body its `clock`, which stands still until `clock.advance` moves it.
- **`mock`** replaces a function for as long as you keep its result, and records every call. That is why each result is stored in a `const`.
- **`spawn`** starts `decide` as an instance of its own. `run.result()` waits for it to end and gives a `Result`, so the expected value is inside `Ok`.
- **`run.idle()`** waits until everything in the instance is waiting. The first one makes sure the timers exist before the clock moves, and the second lets the reminder run before it is checked.

In the first test, one day brings one reminder, and four more reach the deadline. The second test calls `decide` without `spawn`, so it runs in the test's own instance and `answer` reaches its inbox. It checks that the manager's answer is the result and that no reminder was recorded.

Run both tests:

```sh
npx ista test
```

You should see:

```text
✓ leave › reminds daily, then expires
✓ leave › ends with the manager's answer
2 passed, 0 failed, 0 skipped.
```

## The finished program

This is the whole of `leave.ista`:

::program{file="approval/leave.ista"}
