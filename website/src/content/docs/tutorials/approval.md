---
title: An approval workflow
description: Build a leave request that waits days for a manager, reminds them every morning, and gives up after five days.
---

You will write one function that does the work of a state table, a reminder job and a timeout checker. It takes about fifteen minutes, and it assumes you have [installed `ista`](/start/install/).

## Describe the decision

A request ends in one of three ways. An `enum` lists them, each with what it carries:

```ista title="leave.ista"
struct LeaveRequest:
  id: String
  employee: String
  manager: String
  days: Int

enum Decision:
  Approved(by: String)
  Rejected(by: String, reason: String)
  Expired
```

Whoever reads a `Decision` later must handle all three, or the compiler says which is missing.

## Say what the outside world does

A program has no network and no database of its own. It names what it needs with `extern`, and the program that hosts it provides it:

```ista title="leave.ista"
extern fn showOnScreen(person: String, request: LeaveRequest)
extern fn remind(person: String, id: String)
extern live async fn nextAnswer(id: String) -> Decision
```

`nextAnswer` is `live`: it waits in memory, inside the host's process. The workflow must outlive that process, so it hands the wait over as a job:

```ista title="leave.ista"
from '/std/runtime' import * as runtime

ista async fn answerOf(id: String) -> Decision:
  await runtime.delegate nextAnswer(id)
```

An `ista async fn` is saved each time it waits. If the process stops, the job starts again when it is back, and the workflow never notices.

## Wait for the first of two things

The manager answers, or five days pass. `select` waits for both and takes the first:

```ista title="leave.ista"
from '/std/time' import * as time

ista async fn decide(req: LeaveRequest) -> Decision:
  showOnScreen(req.manager, req)
  await select:
    case answerOf(req.id) as answer: answer
    case time.delay(5d): Expired
```

The case that loses is let go of: the timer is cancelled, or the job for an answer is withdrawn. You don't clean up either one.

## Remind every morning

A reminder is its own small function, which never ends by itself:

```ista title="leave.ista"
ista async fn remindDaily(req: LeaveRequest):
  while true:
    await time.delay(1d)
    remind(req.manager, req.id)
```

Call an async function without `await` and it runs alongside you. Keep it in a `holder`, and it runs until the holder goes, here when `decide` returns:

```ista title="leave.ista"
ista async fn decide(req: LeaveRequest) -> Decision:
  const hold = holder()
  showOnScreen(req.manager, req)
  hold remindDaily(req)
  await select:
    case answerOf(req.id) as answer: answer
    case time.delay(5d): Expired
```

:::caution[Watch out]
A call you neither await nor keep is an error, since nothing would hold it and it would stop at once. Write `await`, or give it to a holder.
:::

## Test five days in a moment

A test replaces the outside calls with `mock` and moves a fake clock forward:

```ista title="leave.test.ista"
from '/std/testing' import *

ista async fn nobodyAnswers(id: String) -> Decision:
  await Slot.create<Decision>().take()

@Suite{"leave"}
ista fn suite() -> Array<Test>: [
  test("reminds daily, then expires", withClock, async fn clock: {
    const shown = mock(showOnScreen, fn(person, request): ())
    const reminded = mock(remind, fn(person, id): ())
    const answer = mock(answerOf, nobodyAnswers)
    const run = spawn decide(
      LeaveRequest{id: "l1", employee: "Sam", manager: "Dana", days: 3}
    )
    await run.idle()
    clock.advance(1d)
    await run.idle()
    assertEq(reminded.calls(), [("Dana", "l1")])
    clock.advance(4d)
    assertEq(await run.result(), Ok(Decision.Expired))
  })
]
```

`run.idle()` waits until the workflow has nothing left to do but wait, so the test knows where it stands before time moves.

## The finished program

::program{file="landing/leave.ista"}

## Where to go next

- [Awaits and commits](/concepts/awaits-and-commits/) explains what is saved, and what runs again after a crash.
- [Write a host in Node.js](/how-to/node-host/) connects the `extern` functions to real services.
- [A payment that undoes itself](/tutorials/payment/) handles a step that fails halfway.
