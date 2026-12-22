---
title: Versions and deploys
description: An instance finishes on the version of the code it started with. Deploy whenever you like. New work runs the new version, beside the old.
---

A claim started on Monday waits until Friday. On Wednesday you deploy new code. What happens to it?

Nothing. It goes on running the code from Monday. New claims run the code from Wednesday. Both live in one store, side by side.

## See it happen

Take the program from the [Quickstart](/start/quickstart/) and stop it after step 2. Then change `step` to `STEP` in the code, and the name `"countdown"` to `"countdown-2"`. Run it again with the same store, and you see both:

```text
"instance":"countdown-2" … "message":"STEP 1"
"instance":"countdown"   … "message":"step 3"
"instance":"countdown-2" … "message":"STEP 2"
"instance":"countdown"   … "message":"step 4"
```

The old instance still says `step`. You no longer have that code in a file. The store has it: `ista run` keeps each program next to the instances that run it.

## Why not move it to the new code?

A waiting instance stands in the middle of a function, with that function's variables. In the new code the line may be gone, and a variable may mean something else. No tool can say in general where the instance should go on. So you never have to wonder what a deploy does to running work, and you never write `if version > 3`.

## What it means for you

- **A fix reaches new instances only.** One that is already running keeps the bug. If it freezes on it, end it, and start the work again.
- **A name belongs to one version.** Calling into `countdown` from the new program panics with `The context 'countdown' runs another program.` Use names of single pieces of work, such as `claim-7`, and this rarely comes up.
- **What you save elsewhere must fit both.** A table that old and new instances write has to suit both, as with any rolling deploy.
- **Your host serves both.** Its functions must keep working for the old program as long as instances of it run. If you deploy built modules, keep the old ones until then.

## Work that never ends

A workflow that runs for years would keep its first version for years. Give such work a natural end. Let one instance handle a month, or one case, and have the next one started afresh. Then it starts on the current version:

```ista
ista async fn month(account: String):
  await time.delay(30d)
  sendStatement(account)
```

Something with the current code, such as your host's own schedule, starts the next month. [Deploy a new version](/how-to/deploy/) has patterns for this, and for finding out which versions still run.

## See also

- [Errors and panics](/concepts/errors-and-panics/), for what a frozen instance is.
- [Programs and instances](/reference/programs/), for the rules.
