---
title: Quickstart
description: A program that counts slowly is stopped halfway and started again. It carries on from the step it had reached, and a test runs it without the wait.
references:
  - website/programs/greeting/main.ista
  - website/programs/greeting/main.test.ista
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/14-persistence/00-persistence.md
  - src/cli/log-lines.ts
  - docs/spec/18-testing/00-testing.md
  - website/programs/greeting
next:
  - concepts/awaits-and-commits
  - tutorials/approval
---

In five minutes you will see a program wait, stop it in the middle, and watch it go on from where it was. You need the folder from [Install](/start/install/), where `npx ista run` works.

## Write a program that waits

Replace what is in `main.ista` with this:

::program{file="greeting/main.ista"}

`countdown` counts to four and waits five seconds after each step. Three things may be new to you:

- **`ista`** before a function says that its state is saved while it runs. That makes it durable.
- **`await`** is where a function waits. In an `ista` function, it is also where the state is saved.
- **`main`** is where the program starts. It runs `countdown` under a name, `"countdown"`, and waits for its outcome.

The loop is an ordinary loop, and nothing in it is about saving.

## Run it, and kill it

```sh
npx ista run --store saved
```

`--store saved` keeps what the program saves in a folder named `saved`. The first line names this run. Then the steps appear, five seconds apart:

```text
ista: run d173561a-29ea-4482-ac9b-1cbbab5d1ce3
{"fields":{},"instance":"countdown","level":"info","message":"step 1","time":"2026-12-22T14:15:02.936Z"}
{"fields":{},"instance":"countdown","level":"info","message":"step 2","time":"2026-12-22T14:15:07.936Z"}
```

Press Ctrl+C after `step 2`. The process is gone, with everything it had in memory.

## Run it again

Use the same command:

```sh
npx ista run --store saved
```

It begins at step 3:

```text
ista: run abcd869e-2e0c-470b-b7a4-be11d3ecdc6d
{"fields":{},"instance":"countdown","level":"info","message":"step 3","time":"2026-12-22T14:15:12.939Z"}
{"fields":{},"instance":"countdown","level":"info","message":"step 4","time":"2026-12-22T14:15:17.941Z"}
"finished after 4 steps"
```

A third run prints the outcome at once, because the work is done. To start over, delete the folder `saved`.

:::caution[Watch out]
Delete the folder after you change the program, too. A count that has begun [stays with the code it began with](/concepts/versions/), so the changed program stops with `The context 'countdown' runs another program.`
:::

## Why it carried on

When you pressed Ctrl+C, the program was waiting at the `await` in its second turn. There it had saved its place in the loop and the variable `steps`, which was 2. The folder kept both, and the second run read them and went on waiting.

`main` ran twice, but the counting began only once. That is due to `ista const running = countdown()`. An `ista const` is made once and saved with the rest, so the second run found it there and waited for the same count. A plain call of `countdown()` would have begun another.

A process can also stop between two saves. [Awaits and commits](/concepts/awaits-and-commits/) tells what is repeated then.

## Test it without waiting

A test needn't take twenty seconds. Put this in `main.test.ista`:

::program{file="greeting/main.test.ista" part="test"}

`withClock` gives the test a clock that moves only when it is told to. `spawn` starts a count, and `run.idle()` lets it work until it waits. Then `clock.advance(5s)` moves the time on, once for each of the four steps. At the end, `assertEq` compares the outcome with the expected one.

```sh
npx ista test
```

It passes at once:

```text
✓ countdown › takes twenty seconds
1 passed, 0 failed, 0 skipped.
```

Five days would pass as quickly.
