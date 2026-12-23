---
title: Versions and deploys
description: An instance stays on the version of the code it started with while you keep that version. Deploy whenever you like. New work runs the new version, beside the old.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/arch/runtime.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - website/programs/greeting/main.ista
  - website/src/content/docs/start/quickstart.md
  - website/src/content/docs/how-to/deploy.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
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

So a deploy doesn't change running work, and you never write `if version > 3`.

## When the old code is gone

`ista run` keeps every program in its store. A host that runs built modules has only the files you leave there. If you delete an old one while an instance still needs it, the newest version takes the instance over, if it can.

It can when nothing the instance stands on has changed:

| In the new code | The instance |
| --- | --- |
| a function it is waiting in is changed, renamed or gone | can't go on |
| only comments or layout changed there, or the inside of a function that it calls | goes on, and calls the new one |
| a type it holds lost a field | goes on without it |
| a type it holds has a new field, with a default or optional | goes on, with the default or `none` |
| a type it holds has a new field without either | can't go on |

If it can't, the host gets an error that lists what is missing. The instance stays as it was saved. Put the old file back, and it goes on.

:::caution[Watch out]
Taking over is silent. An order that began under the old rules may finish under the new ones. If it must not, keep the old build until [no instance needs it](/how-to/deploy/#when-can-an-old-build-go).
:::

## What it means for you

- **A fix reaches new instances only,** as long as the old version is there. One that is already running keeps the bug. If it freezes on it, end it, and start the work again.
- **A name belongs to one version.** Calling into `countdown` from the new program panics with `The context 'countdown' runs another program.` Use names of single pieces of work, such as `claim-7`, and this rarely comes up.
- **What you save elsewhere must fit both.** A table that old and new instances write has to suit both, as with any rolling deploy.
- **Your host serves both.** Its functions must keep working for the old program as long as instances of it run. If you deploy built modules, keep the old ones until then.

## Work that never ends

A workflow that runs for years would need its first version for years. Give such work a natural end. Let one instance handle a month, or one case, and have the next one started afresh. Then it starts on the current version:

```ista
ista async fn month(account: String):
  await time.delay(30d)
  sendStatement(account)
```

Something with the current code, such as your host's own schedule, starts the next month. [Deploy a new version](/how-to/deploy/) has patterns for this, and for finding out which versions still run.

## See also

- [Errors and panics](/concepts/errors-and-panics/), for what a frozen instance is.
- [Programs and instances](/reference/programs/), for the rules.
