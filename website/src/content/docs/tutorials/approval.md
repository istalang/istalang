---
title: An approval workflow
description: Build a leave request that waits days for a manager, reminds them every morning, and gives up after five days.
---

You will write one function that does the work of a state table, a reminder job and a timeout checker. It takes about fifteen minutes, and it assumes you have [installed `ista`](/start/install/).

In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir approval && cd approval
npx ista init
```

The program goes in `leave.ista`, and its test in `leave.test.ista`.

## Describe the decision

A request is a `struct`. It ends in one of three ways, which an `enum` lists, each with what it carries:

::program{file="approval/leave.ista" part="request"}

::program{file="approval/leave.ista" part="decision"}

Whoever reads a `Decision` later must handle all three, or the compiler says which is missing.

## Say what the outside world does

A program has no network and no database of its own. It names what it needs with `extern`, and the program that hosts it provides it:

::program{file="approval/leave.ista" part="externs"}

`nextAnswer` is `live`: it waits in memory, inside the host's process. The workflow must outlive that process, so it hands the wait over as a job. That takes `/std/runtime`, imported at the top of the file:

::program{file="approval/leave.ista" part="runtime"}

::program{file="approval/leave.ista" part="answer"}

An `ista async fn` is saved each time it waits. If the process stops, the job starts again when it is back, and the workflow never notices.

## Wait for the first of two things

The manager answers, or five days pass. Timers come from `/std/time`, so import it at the top as well:

::program{file="approval/leave.ista" part="time"}

`select` waits for both and takes the first:

```ista title="leave.ista"
ista async fn decide(req: LeaveRequest) -> Decision:
  showOnScreen(req.manager, req)
  await select:
    case answerOf(req.id) as answer: answer
    case time.delay(5d): Expired
```

The case that loses is let go of: the timer is cancelled, or the job for an answer is withdrawn. You don't clean up either one.

## Remind every morning

A reminder is its own small function, which never ends by itself:

::program{file="approval/leave.ista" part="reminders"}

Call an async function without `await` and it runs alongside you. Keep it in a `holder`, and it runs until the holder goes, here when `decide` returns:

::program{file="approval/leave.ista" part="decide"}

:::caution[Watch out]
A call you neither await nor keep is an error, since nothing would hold it and it would stop at once. Write `await`, or give it to a holder.
:::

## Test five days in a moment

A test replaces the outside calls with `mock` and moves a fake clock forward. Put this in `leave.test.ista`:

::program{file="approval/leave.test.ista" part="test"}

`run.idle()` waits until the workflow has nothing left to do but wait, so the test knows where it stands before time moves.

Run it:

```sh
npx ista test
```

```text
✓ leave › reminds daily, then expires
1 passed, 0 failed, 0 skipped.
```

## The finished program

::program{file="approval/leave.ista"}

## Where to go next

- [Awaits and commits](/concepts/awaits-and-commits/) explains what is saved, and what runs again after a crash.
- [Write a host in Node.js](/how-to/node-host/) connects the `extern` functions to real services.
- [A payment that undoes itself](/tutorials/payment/) handles a step that fails halfway.
