---
title: Versions and deploys
description: A deploy leaves running work alone. An instance stays on the build of the program it started with, and new instances run the new one beside it.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
next:
  - how-to/deploy
---

An order is placed on Monday. On Wednesday you deploy a new version of the program, and on Friday the payment for Monday's order arrives.

The order carries on with Monday's code, while orders placed since Wednesday run Wednesday's. Both kinds stand side by side in one store. So you never write `if version > 3` to keep old work going.

## New work runs the new code

A **build** is one compiled form of a program. Every instance stays on the build it started with, for as long as your host keeps that build. Deploying therefore means adding a build beside the old one.

You can watch this with the program from the [Quickstart](/start/quickstart/). Stop it after step 2, change `step` to `STEP` in the code and the instance's name to `countdown-2`, and run it again with the same store:

```text
"instance":"countdown-2" … "message":"STEP 1"
"instance":"countdown"   … "message":"step 3"
"instance":"countdown-2" … "message":"STEP 2"
"instance":"countdown"   … "message":"step 4"
```

The old instance finishes with the old text. `ista run` keeps each build in the store, next to the instances that need it. A host of your own keeps them as files.

This also holds for a fix: it reaches new instances only. An instance that already runs keeps the mistake it started with.

## When the old build is gone

If an instance's build is no longer there, the newest one takes the instance over, provided that everything the instance holds still has its place in the new code.

If something has no place there, the host gets an error that names all that is missing. The instance isn't harmed: it stays as it was last saved, and goes on once the old build is back.

:::caution[Watch out]
Taking over happens without a message. An order that began under one set of rules may then finish under another. Where that matters, keep the old build until no instance needs it.
:::

## Changing a program that is running

An instance that waits stands inside certain functions and holds certain values. These decide whether a new build can take it over:

| What changed in the code | Can it be taken over? |
| --- | --- |
| a function it waits in was changed, renamed or removed | no |
| only comments or layout changed in a function it waits in | yes |
| the inside of a function that this one calls changed | yes, and later calls run the new code |
| a struct it holds lost a field | yes, without that field |
| a struct it holds has a new field, with a default or optional | yes, with the default or `none` |
| a struct it holds has a new field without a default | no |

## Work that never ends

An instance that runs for years would need its first build for years, and no fix would ever reach it. So give such work an end. Here one instance covers one month of a customer's account:

```ista
ista async fn month(customer: String):
  await time.delay(30d)
  sendStatement(customer)
```

When it finishes, your host starts the next month as a new instance, which runs the newest build. [Deploy a new version](/how-to/deploy/) shows this, and how to find out which builds are still needed.
