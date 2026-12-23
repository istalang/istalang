---
title: A form that drives a workflow
description: An expense claim with a form in the browser and durable work that waits days for a manager, built and tested step by step. After a restart, both people see the screen they had.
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
  - website/programs/expense
next:
  - how-to/node-host
  - std/reactives
---

A form changes with every key someone presses, and an expense claim waits for days. Here both are one program and share their types and rules. Building it teaches you to give each person an inbox, write a form that keeps itself up to date, and check what a browser sends.

This is one simple way to connect a form and durable work, made of plain functions and messages.

It takes about half an hour, and it assumes you have [installed Ista](/start/install/). In the project where you installed `ista`, make a folder for this program:

```sh
mkdir expense && cd expense
npx ista init
```

## Two parts, and what passes between them

A **claim** is one expense on its way from the form to the payment. It is the durable part, and runs as one [instance](/concepts/instances-and-messages/). The other part is the browser. The claim sends what to show, and the browser sends back what a person did:

```mermaid
sequenceDiagram
  participant S as Sam's browser
  participant C as Claim
  participant D as Dana's browser
  C->>S: the form
  S->>C: typed, pressed Send
  C->>D: the question
  D->>C: pressed Approve
  C->>S: the outcome
```

What one person sees is a **screen**, a list of parts: texts, inputs and buttons. A person can do two things with it, type and press. Begin `screen.ista` with both, and with the host's function that draws a screen:

::program{file="expense/screen.ista" part="contract"}

The browser learns nothing about expenses from these types, and the program knows nothing about HTML.

## Remember what each person sees

After a restart, the server has to draw every screen again. So the claim keeps the screens itself. Add this to `screen.ista`:

::program{file="expense/screen.ista" part="show"}

An `ista const` is made once in each instance and saved with it, so every claim has its own map from a person to their parts. `Shared` lets all functions change the same map, and `->` reaches the value inside. `show` keeps a screen and draws it, and `showAgain` draws them all.

In the other direction, each person gets an inbox, a queue of messages, made when it is first needed:

::program{file="expense/screen.ista" part="events"}

`did` is the way in: the host calls it when somebody types or presses. `nextEvent` waits for the next thing that one person does, for a second or for days.

## Write the rules once

`form.ista` begins with what an expense is, and when a manager must approve it:

::program{file="expense/form.ista" part="rules"}

`expenseOf` gives an expense only from a filled form with an amount above zero, and `none` until then. The form calls `needsApproval` to say what comes next, and the claim calls it to decide. So the two can't disagree.

## Make the form keep itself up to date

Some values in a form are typed, and others follow from them. The library `/std/reactives` has a kind for each: a `state` holds what a person types, and a `computed` works out what follows.

::program{file="expense/form.ista" part="form"}

- **`what` and `amount` are states.** `expense` follows from them, and `parts`, the whole screen, follows from all three.
- **You read one by calling it,** as in `amount()`. A computed that reads `amount()` depends on it from then on. That is why no code here says "when the amount changes, update the button".
- **`expenseForm` runs once, to set the form up.** `using ReactiveSetup` says that its caller must provide a place for its states.
- **`...ending(expense())`** puts the parts of another list into this one.

[Keep values up to date on a page](/how-to/reactive-state/) has the rules for states and computeds.

An input must also say which state it edits. Finish `screen.ista` with this function, and put the file's imports at the top:

::program{file="expense/screen.ista" part="input"}

Every state has a `key`, which goes to the browser and comes back with the text typed there. `using ReactiveRunner` marks a function that may read states.

::program{file="expense/screen.ista" part="imports"}

Now the form needs a loop that shows it, waits for an event, applies the event, and shows it again. Finish `form.ista`:

::program{file="expense/form.ista" part="loop"}

- **`scope()`** makes the place that holds the form's states, and `Using{view: mounted}` provides it to `expenseForm`.
- **`tracked { … }`** is a block in which code outside a computed may read them.
- **`edit`** finds a state by its key and changes it. A key that doesn't exist changes nothing.

The loop is durable, so everything is saved at each `await`, the states included. A half-typed form survives a restart.

The imports of `form.ista` go at its top:

::program{file="expense/form.ista" part="imports"}

## Write the durable part

`expense.ista` holds the claim, and begins with its imports:

::program{file="expense/expense.ista" part="imports"}

The payment is the host's:

::program{file="expense/expense.ista" part="externs"}

Dana's screen has nothing to type, so asking for the decision needs no states:

::program{file="expense/expense.ista" part="decision"}

The claim asks for the expense, asks Dana if it is above 500 euros, pays, and tells Sam:

::program{file="expense/expense.ista" part="claim"}

Asking a person is a function call like any other, so [`select`](/reference/select/) can race it with a timer of two days. If the timer is first, `askForDecision` stops where it waits. The `show` after the `select` then takes the question off Dana's screen.

A crash right after `pay` can call it again, so a real payment also needs [an id that tells a repeat](/how-to/idempotent-calls/).

## Check every answer again

Anyone can send your server anything, so hiding a button protects nothing. The claim checks three things itself:

1. **Who it was.** The host knows that from its login, and passes the name to `did`. It never takes the name from what the browser sent.
2. **Whether they may.** The claim checks when the answer arrives, because a person's role may have changed since the question was shown.
3. **Whether it still applies.** Once a claim is settled, nothing waits for Dana's events, so a late press changes nothing. In the same way, `askForExpense` ignores **Send** until the form is filled. An answer that nobody took does stay in the inbox, so a claim that asked Dana twice would need an id for each question.

This program trusts the manager it is given. If roles can change, put the rule in a function, where `isManager` is an `extern` that asks your user accounts:

```ista
fn mayDecide(person: String, claimant: String) -> Bool:
  person != claimant and isManager(person)

ista async fn decisionOf(manager: String, claimant: String) -> Bool:
  while true:
    match await nextEvent(manager):
      case Pressed("Approve") if mayDecide(manager, claimant): return true
      case Pressed("Reject") if mayDecide(manager, claimant): return false
      case _: ()
```

A screen calls the same `mayDecide` to choose whether to show the buttons.

## Put the form on a page

`main.ista` starts the claim:

::program{file="expense/main.ista" part="main"}

`claimed` is an `ista const`, so the claim starts once. A second run of the program waits for that same claim. Beside it, `passOn` tells the claim what people do. Add it below:

::program{file="expense/main.ista" part="listen"}

It is live, because it belongs to the web server and starts anew with it. First it has the claim draw its screens again.

The host sends each person's parts to their browser, and answers `nextAct` with what somebody did. Put this in `host.mjs`:

::program{file="expense/host.mjs"}

Each page keeps one connection open, `/sam/screen`, over which every new screen arrives. It reports what Sam does to `/sam/events`.

The page draws the parts it is given and reports what happens to them. Put it in `page.html`:

::program{file="expense/page.html"}

:::caution[Watch out]
This host believes the address: whoever opens `/dana` is Dana. A real host takes the person from their login.
:::

## Try it

Check the program first. `npx ista check` prints nothing when all is well. Then start it:

```sh
npx ista run --store saved --host host.mjs
```

1. Open `http://localhost:3000/sam`, and `http://localhost:3000/dana` in a second window. As Sam, type `Train`.
2. In the terminal, press Ctrl+C, and run the same command again. `Train` is still there.
3. Type `90` as the amount, and the form says it is paid at once. Add a `0`, and it says that Dana has to approve it.
4. Press **Send**. Sam now waits, and the question is on Dana's screen.
5. Stop and start the server once more. Both windows come back as they were. As Dana, press **Approve**.

The terminal shows the payment and the outcome:

```text
Paid sam 900 euros.
"approved"
```

The web server keeps running after that. Stop it with Ctrl+C, and delete the folder `saved` before you start another claim.

## Test it without a browser

A test calls `did`, as the host does for a browser. Put this in `expense.test.ista`:

::program{file="expense/expense.test.ista" part="claim"}

`#0` and `#1` are the keys of the first and the second state. Events wait in the inboxes, so a test can send them all at once, even Dana's answer before the question. In the second test nobody answers, and a fake clock moves two days ahead.

Run `npx ista test`, and you should see:

```text
✓ the claim › asks Dana for more than 500 euros, and pays
✓ the claim › is too late after two days
2 passed, 0 failed, 0 skipped.
```

## The finished program

The program is too long to repeat here. These are its files:

- The program: [`screen.ista`](https://github.com/istalang/ista/blob/main/website/programs/expense/screen.ista), [`form.ista`](https://github.com/istalang/ista/blob/main/website/programs/expense/form.ista), [`expense.ista`](https://github.com/istalang/ista/blob/main/website/programs/expense/expense.ista) and [`main.ista`](https://github.com/istalang/ista/blob/main/website/programs/expense/main.ista)
- The browser's side: [`host.mjs`](https://github.com/istalang/ista/blob/main/website/programs/expense/host.mjs) and [`page.html`](https://github.com/istalang/ista/blob/main/website/programs/expense/page.html)
- The tests, with three more: [`expense.test.ista`](https://github.com/istalang/ista/blob/main/website/programs/expense/expense.test.ista)
