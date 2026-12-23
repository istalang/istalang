---
title: A form that drives a workflow
description: Build an expense claim with a form in the browser and a process that waits days for a manager. Restart it halfway, and both people see the right screen.
references:
  - website/programs/expense/screen.ista
  - website/programs/expense/form.ista
  - website/programs/expense/expense.ista
  - website/programs/expense/main.ista
  - website/programs/expense/host.mjs
  - website/programs/expense/page.html
  - website/programs/expense/expense.test.ista
  - src/stdlib/reactives/reactives.ista
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - website/src/content/docs/concepts/processes-and-views.md
  - website/src/content/docs/how-to/deliver-events.md
---

A form changes with every key somebody presses. A claim waits for days. You will write both as one program, sharing their types and rules, and neither loses anything in a restart. It takes about half an hour, and it assumes you have [installed `ista`](/start/install/).

In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir expense && cd expense
npx ista init
```

You will write four `.ista` files, a host and a web page. There is no framework: every line is on this page.

## Say what a screen is

To this program a screen is a list of parts, and a person can do two things with it. Begin `screen.ista` with it:

::program{file="expense/screen.ista" part="contract"}

`draw` is the browser's side: the host draws these parts for one person. The browser knows nothing about expenses, and the program knows nothing about HTML.

## Keep what each person sees

The program remembers every screen it draws. When a server restarts, it can then draw them all again:

::program{file="expense/screen.ista" part="show"}

An `ista const` is made once for each claim and saved with it. The other way round, a person does something, and the program must hear of it. Each person has an inbox:

::program{file="expense/screen.ista" part="events"}

`did` is the way in: the host calls it when somebody types or clicks. `nextEvent` waits for the next thing one person does, for a second or for days.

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

An input must also say which state it edits. Finish `screen.ista` with this, and put its imports at the top:

::program{file="expense/screen.ista" part="input"}

::program{file="expense/screen.ista" part="imports"}

It takes the state itself, not its value. Each state has a `key`, which goes to the browser and comes back with what was typed.

## Put the form on a screen

The form now needs a loop: show it, wait for an event, apply it, and show it again. Finish `form.ista`:

::program{file="expense/form.ista" part="loop"}

- `scope()` holds the form's states, and `Using{view: mounted}` gives it to `expenseForm`.
- `tracked { … }` is where states may be read, outside a computed.
- `edit` finds the state by its key and changes it.

The loop is `ista`, so it is saved at each `await`, its states included. A half-typed form survives a restart.

It ends when the person sends a filled form, and its result is the expense. Nobody can send an empty one, even by calling the server directly, since the program checks again here.

These are the file's imports:

::program{file="expense/form.ista" part="imports"}

## Write the process

The process opens a screen whenever it needs a person, and waits for what they say. Start `expense.ista`:

::program{file="expense/expense.ista" part="imports"}

::program{file="expense/expense.ista" part="externs"}

Dana's screen has no state, so it is a plain loop:

::program{file="expense/expense.ista" part="decision"}

Now the claim itself:

::program{file="expense/expense.ista" part="claim"}

Asking Dana is a function call like any other, so a `select` can race it against two days. If the time runs out first, `askForDecision` is let go of where it waits, and the next line clears her screen.

## Start one claim

Put this in `main.ista`:

::program{file="expense/main.ista" part="main"}

`ista const claimed` makes the claim once. When you run the program again, it waits for that same claim. Beside it, `passOn` carries what people do to the claim. Add it below:

::program{file="expense/main.ista" part="listen"}

It is `live`, since it belongs to the web server and starts anew with it. The first thing it does is have the claim draw its screens again.

Check what you have:

```sh
npx ista check
```

It prints nothing when all is well.

## Host it

The host sends each person's screen to their browser when it changes, and answers `nextAct` with what somebody did. Put this in `host.mjs`:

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
2. As Sam, type `Train`. In the terminal, press Ctrl+C, and run the same command again. `Train` is still there.
3. Type `90`. The form says it is paid at once. Add a `0`, and it says Dana has to approve it.
4. Press **Send**. Sam now waits, and the claim is on Dana's screen.
5. Stop and start the server once more. Both windows come back as they were. As Dana, press **Approve**.

The terminal shows the payment and the outcome:

```text
Paid sam 900 euros.
"approved"
```

The web server keeps running after that. Stop it with Ctrl+C, and delete the folder `saved` before you start another claim.

## Test it without a browser

A test does what the browser does: it calls `did`. Put this in `expense.test.ista`:

::program{file="expense/expense.test.ista" part="claim"}

`#0` and `#1` are the keys of the first and the second state. The events wait in the inboxes, so a test can send them all at once. Run it:

```sh
npx ista test
```

```text
✓ the claim › asks Dana for more than 500 euros, and pays
✓ the claim › is too late after two days
2 passed, 0 failed, 0 skipped.
```

## Where to go next

- [Processes and views](/concepts/processes-and-views/) says how to grow this into an app, and who checks who may do what.
- [Write a host in Node.js](/how-to/node-host/) replaces `ista run` with your own server. There is no `passOn` then: a route calls `did`, as in [Deliver an event](/how-to/deliver-events/).
- [`/std/reactives`](/std/reactives/) lists all of the functions used here.
