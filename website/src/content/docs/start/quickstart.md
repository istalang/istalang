---
title: Quickstart
description: Write a program that counts slowly, kill it halfway, and start it again. It carries on from the step it had reached.
references:
  - website/programs/greeting/main.ista
  - website/programs/greeting/main.test.ista
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/cli/log-lines.ts
  - docs/spec/18-testing/00-testing.md
  - website/src/content/docs/concepts/versions.md
---

This takes five minutes. You need the package you made in [Install](/start/install/): a folder with a `package.ista`, where `npx ista run` works.

## Write a program that waits

Replace what is in `main.ista` with this:

::program{file="greeting/main.ista"}

`countdown` counts to four and waits five seconds after each step. It is an ordinary loop with an ordinary variable. Nothing in it is about saving.

## Run it, and kill it

```sh
npx ista run --store saved
```

`--store saved` keeps what the program saves in a folder named `saved`. The steps appear, five seconds apart:

```text
ista: run d173561a-29ea-4482-ac9b-1cbbab5d1ce3
{"fields":{},"instance":"countdown","level":"info","message":"step 1","time":"2026-12-22T14:15:02.936Z"}
{"fields":{},"instance":"countdown","level":"info","message":"step 2","time":"2026-12-22T14:15:07.936Z"}
```

After `step 2`, press Ctrl+C. The process is gone, and so is everything it had in memory.

## Run it again

Use the same command:

```sh
npx ista run --store saved
```

```text
ista: run abcd869e-2e0c-470b-b7a4-be11d3ecdc6d
{"fields":{},"instance":"countdown","level":"info","message":"step 3","time":"2026-12-22T14:15:12.939Z"}
{"fields":{},"instance":"countdown","level":"info","message":"step 4","time":"2026-12-22T14:15:17.941Z"}
"finished after 4 steps"
```

It starts at step 3. The loop was in its second turn when you killed it, and `steps` was 2. Both were saved at the `await`, so both came back.

Run it a third time and you get the outcome at once, since the work is done. To start over, delete the folder `saved`.

:::note
Do the same after you change the program. A workflow [keeps the code it started with](/concepts/versions/), so the new code can't continue the old `countdown`, and `ista run` says `The context 'countdown' runs another program.`
:::

## What happened

::program{file="greeting/main.ista" part="main"}

- **`main` is `live`.** It belongs to the process, and ends with it. Here it does one thing: ask for the workflow named `countdown`, and wait for its outcome.
- **`countdown` is `ista`.** It is saved at each `await`, in the store, under that name.
- **[`ista const running`](/reference/variables-and-constants/#one-value-per-context)** is a value the workflow makes once and keeps. The first run starts `countdown()`. Later runs find it already there and wait for the same one. Without it, each run would start counting again from one.

:::caution[Watch out]
Between two saves, a program can run a stretch of code twice. If the process dies just after `log.info` and before the `await`, that turn runs again. [Awaits and commits](/concepts/awaits-and-commits/) says what that means for the calls you make.
:::

## Test it without waiting

Put this in `main.test.ista`:

::program{file="greeting/main.test.ista" part="test"}

```sh
npx ista test
```

```text
✓ countdown › takes twenty seconds
1 passed, 0 failed, 0 skipped.
```

`withClock` gives the test a clock that only moves when you say so, so twenty seconds pass at once. Five days would too.

## Next

- [A tour of the language](/start/tour/), to read any program in these docs.
- [An approval workflow](/tutorials/approval/), which waits for a person instead of a clock.
