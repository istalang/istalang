---
title: An AI agent that waits for people
description: A research agent that drafts with a model, searches with a slow tool and waits for a person's verdict, built step by step. Killed while it waits, it carries on without paying the model twice.
references:
  - website/programs/agent/research.ista
  - website/programs/agent/main.ista
  - website/programs/agent/host.mjs
  - website/programs/agent/research.test.ista
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/18-testing/00-testing.md
  - website/programs/agent
next:
  - how-to/call-an-api
  - how-to/parallel
---

An agent spends most of its time waiting: seconds for a model, minutes for a tool, days for the person who must approve. This one does all of that in one loop. Building it teaches you to hand slow calls to the host, wait for a person, write a host module, and carry on after a stop.

It takes about fifteen minutes, and it assumes you have [installed Ista](/start/install/). You need no model yet, because a stand-in answers in its place. In the project where you installed `ista`, make a folder for this program:

```sh
mkdir agent && cd agent
npx ista init
```

The agent goes in `research.ista`.

## Name what the agent uses

The model, the search and the person are all outside the program, so each is an `extern`, a function that the [host](/concepts/host/) provides:

::program{file="agent/research.ista" part="externs"}

`callModel` and `searchFilings` take seconds or minutes, so they are `live`: each waits in the memory of the host's process. The agent must outlive that process, so it is durable code and [hands each call over as a job](/concepts/durable-and-live/). Import what that needs at the top of the file, together with `Inbox` for the next step:

::program{file="agent/research.ista" part="imports"}

Each job gets a small `ista` function of its own:

::program{file="agent/research.ista" part="jobs"}

`runtime.delegate` has the host make the call, and the result is saved. If the process stops during a call, that call starts again. If it stops later, the saved result is used, and the model isn't asked twice. The value after `draft =` is a default, for the first call, when there is no draft yet.

## Wait for a person

A person answers when they like. A job would keep a call open all that time, so the agent sends the draft and waits at an inbox, a queue of messages inside its instance:

::program{file="agent/research.ista" part="review"}

`reviewed` is the way in: the host calls it when the analyst has answered.

:::caution[Watch out]
Use a job for something that answers by itself, and an inbox for a person. In many hosts, a job that takes days would hold up everything else in its instance, deadlines included. [Deliver an event](/how-to/deliver-events/) shows how an answer reaches the inbox.
:::

## Write the loop

The agent drafts and asks the analyst. While they aren't satisfied, it looks up their question and drafts again:

::program{file="agent/research.ista" part="research"}

`draft` and `review` are ordinary variables, and they are the agent's whole memory. They are saved at every `await`, so the loop can last for days and needs no database table of its own.

## Give it a host

The host is a JavaScript module with the functions the program declared `extern`. Put this in `host.mjs`:

::program{file="agent/host.mjs"}

- **Each function stands under its key:** the file, the name and the [types of its parameters](/reference/externs/). A type of your own is written with its file too, as `/pkg/research.Draft`.
- **Values arrive as JSON would hold them,** so a `Draft` is an object. An `Int` is a `bigint`, because it can be larger than a JavaScript number holds exactly. That is why the revision adds `1n`.
- **`nextReview` answers later.** Its argument `call` is about the call itself, and `call.resolver()` gives an object whose `resolve` sends the answer, here once a line is typed. `onCancel` closes the terminal if the program ends first.

## Run it

`main.ista` declares `nextReview` and starts one report. It begins with `main`, the function that `ista run` starts:

::program{file="agent/main.ista" part="main"}

`runtime.run("acme")` calls `outcome` in the instance named `acme`, and makes that instance if there is none. An `ista const` is made once in each instance, so a second run of the program waits for the same report and doesn't begin another.

Beside it, `passOn` listens to the terminal. Add it below:

::program{file="agent/main.ista" part="listen"}

It is `live`, because the terminal belongs to the process. `Runtime.open` opens the store where instances are saved, and `store.call("acme")` calls `reviewed` in the agent's instance with what you typed. In a web application, a route does this. Run it:

```sh
npx ista run --store saved --host host.mjs
```

After a second there is a draft. Type a question and press Enter. The agent searches and drafts again. This is the output, without the line in which `ista run` names the run:

```text
Read each draft. Press Enter to approve it, or type a question.
[model] Write one paragraph on Acme.

Draft 1: (Write one paragraph on Acme.)
What about margins?
[search] What about margins?
[model] Found on "What about margins?"

Draft 2: (Write one paragraph on Acme.) (Found on "What about margins?")
```

## Kill it while it waits

With draft 2 on the screen, press Ctrl+C. Then run the same command again:

```text
Read each draft. Press Enter to approve it, or type a question.
```

There is no `[model]` line, no `[search]` line and no draft, because all of that was done and saved. The agent stands where it stood, waiting for your answer. Press Enter, and the program ends with the report:

```text
"(Write one paragraph on Acme.) (Found on \"What about margins?\") "
```

The finished report stays in the folder `saved`. Delete the folder to start a new one.

## Test it

A test needs no model and no terminal. Put this in `research.test.ista`:

::program{file="agent/research.test.ista" part="test"}

- **It replaces `write` and `search`,** the functions that hand the jobs over, and not `callModel`. A test runs no jobs, so waiting for one makes it fail.
- **It plays the analyst** by calling `reviewed`, as the host does. Both answers wait in the inbox until the agent asks for them.
- **`tool.calls()`** lists the arguments of every search. `("Q3 margins?",)` is a group of one argument, and the comma sets it apart from a value in parentheses.

Run `npx ista test`, and you should see:

```text
✓ research › revises until the analyst approves
1 passed, 0 failed, 0 skipped.
```

## Put a real model in

Change `callModel` in `host.mjs` to [call your model's API](/how-to/call-an-api/) and return the new text with the next revision. The agent stays as it is.

In an application, the analyst gets a message with a link instead of a line in a terminal. They may then answer from an old page, or press the button twice, and approve a draft they never saw. So let the page send back the revision it showed, and compare the two:

```ista title="research.ista"
struct Review { approved: Bool, question: String, revision: Int }

ista const reviews = Inbox.create<Review>()

ista async fn reviewOf(draft: Draft) -> Review:
  sendToAnalyst(draft)
  while true:
    const review = await reviews.receive()
    if review.revision == draft.revision: return review
```

An answer about another draft is dropped, and the wait goes on.

## The finished program

This is the whole of `research.ista`, as the terminal uses it:

::program{file="agent/research.ista"}
