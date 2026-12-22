---
title: A form that drives a workflow
description: Build an expense claim with a live form in the browser and a process that waits days for a manager. Restart it halfway, and both people see the right screen.
---

A form lives for minutes and belongs to a browser. A claim lives for days and must survive a restart. You will write both in one program, sharing their types and rules. It takes about half an hour, and it assumes you have [installed `ista`](/start/install/).

In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir expense && cd expense
npx ista init
```

You will write four `.ista` files, a host and a web page. There is no framework: every line is on this page.

## Say what a screen is

To this program a screen is a list of parts, and a person can do two things with it. Put this in `screen.ista`:

::program{file="expense/screen.ista" part="contract"}

`show` replaces what a person sees. `nextEvent` waits for the next thing they do. The browser knows nothing about expenses, and the program knows nothing about HTML.

## Write the rules once

The next file is `form.ista`. It begins with what an expense is, and when it needs a manager:

::program{file="expense/form.ista" part="rules"}

`expenseOf` gives an expense only when the form is filled in properly, and `none` until then. The form will use `needsApproval` to say what comes next, and the process will use it to decide. There is one rule, so the two can't disagree.

## Make the form keep itself up to date

A form has values that people change, and others that follow from them. The first are `state`s and the second are `computed`s:

::program{file="expense/form.ista" part="form"}

Read it from the top. `what` and `amount` are what the person types. `expense` follows from them, and `parts`, the whole screen, follows from all three. You call a state or a computed to read it: `amount()`, `expense()`.

You never write "when the amount changes, update the button". Reading `amount()` inside a `computed` is what connects them.

`expenseForm` runs once, to set the form up. Its `using ReactiveSetup` says it may make states, which only a setup can. [Reactive state](/concepts/reactive-state/) explains the rule.

An input must also say which state it edits. Add this to `screen.ista`:

::program{file="expense/screen.ista" part="imports"}

::program{file="expense/screen.ista" part="input"}

It takes the state itself, not its value. Each state has a `key`, which goes to the browser and comes back with what was typed.

## Put the form on a screen

The form now needs a loop: show it, wait for an event, apply it, and show it again. Finish `form.ista`:

::program{file="expense/form.ista" part="loop"}

- `scope()` holds the form's states, and `Using{view: mounted}` gives it to `expenseForm`.
- `tracked { … }` is where states may be read, outside a computed.
- `edit` finds the state by its key and changes it.

The loop ends when the person sends a filled form, and its result is the expense. Nobody can send an empty one, even by calling the server directly, since the program checks again here.

These are the file's imports:

::program{file="expense/form.ista" part="imports"}

## Write the process

`askForExpense` is `live`: it waits in memory. The claim is `ista`, so it hands the screen over as a job. Start `expense.ista`:

::program{file="expense/expense.ista" part="imports"}

::program{file="expense/expense.ista" part="externs"}

::program{file="expense/expense.ista" part="jobs"}

**A screen is a job.** The process asks for it and waits for its result, as it would wait for any slow call. If the server restarts, the job starts again, so the screen comes back.

The other two screens have no state, so they are plain loops:

::program{file="expense/expense.ista" part="screens"}

Now the claim itself:

::program{file="expense/expense.ista" part="claim"}

`waiting` is Sam's screen while Dana decides. Nothing awaits it. It is kept in a variable, so it stays until `approval` returns, and then it is withdrawn. If the two days pass first, Dana's screen is withdrawn the same way.

## Start one claim

Put this in `main.ista`:

::program{file="expense/main.ista" part="main"}

Check what you have:

```sh
npx ista check
```

It prints nothing when all is well.

## Host it

The host keeps each person's screen, sends it to their browser when it changes, and passes on what they do. Put this in `host.mjs`:

::program{file="expense/host.mjs"}

And the page it serves in `page.html`:

::program{file="expense/page.html"}

It draws the parts it is given and reports what happens to them. It would draw any other program's screens just as well.

:::caution[Watch out]
This host believes the address: whoever opens `/dana` is Dana. A real one takes the person from their login, and calls the program with that name.
:::

## Try it

```sh
npx ista run --store saved --host host.mjs
```

1. Open `http://localhost:3000/sam`, and `http://localhost:3000/dana` in a second window.
2. As Sam, type `Train` and `90`. The form says it is paid at once. Add a `0`, and it says Dana has to approve it.
3. Press **Send**. Sam now waits, and the claim is on Dana's screen.
4. In the terminal, press Ctrl+C. Run the same command again.
5. Both windows come back as they were. As Dana, press **Approve**.

The terminal shows the payment and the outcome:

```text
Paid sam 900 euros.
"approved"
```

The web server keeps running after that. Stop it with Ctrl+C, and delete the folder `saved` before you start another claim.

:::note
A restart while Sam is still typing gives him an empty form. The form is live, so what he typed was never saved. What he *sent* is.
:::

## Test it without a browser

The form is ordinary code, so a test can fill it in. Put this in `expense.test.ista`:

::program{file="expense/expense.test.ista" part="form"}

`#0` and `#1` are the keys of the first and the second state. The process is tested with its jobs replaced, and time moved by hand. Add it to the same file:

::program{file="expense/expense.test.ista" part="claim"}

`never` stands for a person who doesn't answer. Run both with `npx ista test`.

## Where to go next

- [Processes and views](/concepts/processes-and-views/) says how to grow this into an app, and who checks who may do what.
- [Write a host in Node.js](/how-to/node-host/) replaces `ista run` with your own server.
- [`/std/reactives`](/std/reactives/) lists all of the functions used here.
