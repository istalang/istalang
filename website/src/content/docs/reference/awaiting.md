---
title: Awaiting and jobs
description: What await saves, how to do outside work with a job, what stays the same when code runs again, and the limits.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/06-functions/01-function-declarations.md
  - docs/spec/15-concurrency/02-futures-and-resolvers.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - website/src/content/docs/concepts/awaits-and-commits.md
  - src/stdlib/runtime/runtime.ista
next:
  - concepts/awaits-and-commits
  - reference/futures
  - reference/select
  - how-to/idempotent-calls
---

```ista
from '/std/log' import * as log
from '/std/runtime' import * as runtime
from '/std/time' import * as time

ista async fn subscribe(user: String) -> Result<Unit>:
  const receipt = (await runtime.delegate charge(user, 900))?   # outside work, as a job
  log.info(`${user} paid: ${receipt}`)
  await time.delay(30d)                                         # saved; costs nothing meanwhile
  await runtime.delegate remind(user)
  Ok(())
```

[Awaits and commits](/concepts/awaits-and-commits/) explains the idea. These are the rules.

## `await`

- It stands only in an `async fn`.
- In `ista` code every `await` saves the instance, even when the value is already there. What runs between two of them is saved together, or not at all.
- In `live` code it waits in memory and saves nothing.
- `await runtime.commit()` saves without waiting for anything.
- An async call starts at once. It runs until its own first `await`, then you go on. That first part is saved with yours.

```ista
ista async fn both() -> Int:
  const first = slow(1)                  # started
  const second = slow(2)                 # started as well
  (await first) + (await second)
```

## Work that touches the outside

`runtime.delegate` runs a `live` function for durable code and gives a future of its result:

`await runtime.delegate charge(user, 900)`

- The job is written down when your code is saved, at the `await`. So work that is rolled back sends nothing.
- It runs **at least once**. If the process stops midway, it runs again until its result is saved.
- Letting its future go cancels it. A job that lost a [`select`](/reference/select/) stops.
- What goes in must be [sendable](/reference/marks/#sendable-values). What comes back crosses as JSON.
- If the job panics, it is tried again when the live side next runs.

A plain `extern fn` can also be called directly from durable code. It then runs in the middle of your segment, and again if that segment runs again.

:::caution[Watch out]
Both kinds of call can happen twice. When durable code calls an `extern` directly, the host gets a key that is the same both times, so it can ignore the second. **A job has no such key.** Give it an id of your own, such as the order's number, among its arguments. See [Make an external call safe to repeat](/how-to/idempotent-calls/).
:::

## When code runs again

After a crash, the code since the last save runs again. It gets the same `time.now()` and the same random values. In durable code, `time.now()` is the moment the segment started, so two calls between two awaits give one time.

Values from outside can differ, so don't assume a second run takes the same path.

## What is saved

- Everything the program can still reach: variables, where each call stands, timers, messages, shared values. Nothing else is kept.
- Each instance stays on the code it started with while the host has it. See [Versions and deploys](/concepts/versions/).

## Limits

| Limit | Beyond it |
| --- | --- |
| 256 levels of values inside values, when saved | panic at the save |
| calls inside calls: at least 1,000 | panic |
| work per step, if the host sets a budget | panic; the same on every run |
| size of what is saved, if the host sets one | panic at the save |

[Run code you don't fully trust](/how-to/limit-code/) shows how a host sets the last two. As with every [panic](/reference/errors/#panic), nothing of that step is saved.
