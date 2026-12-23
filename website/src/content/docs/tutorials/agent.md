---
title: An AI agent that waits for people
description: Build an agent that drafts with a model, searches with a slow tool, and waits for a person's verdict. Kill it while it waits, and it doesn't pay the model twice.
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
  - website/src/content/docs/tools/runtime-api.md
  - website/src/content/docs/how-to/deliver-events.md
---

An agent's work is mostly waiting: seconds for a model, minutes for a tool, days for the person who must approve. You will write that as one loop. It takes about fifteen minutes, and it assumes you have [installed `ista`](/start/install/). It needs no model: a stand-in answers, and you put yours in its place at the end.

In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir agent && cd agent
npx ista init
```

The agent goes in `research.ista`.

## Name what the agent uses

A model, a search and a person are all outside the program:

::program{file="agent/research.ista" part="externs"}

The model and the search answer by themselves, in seconds or minutes. They are `live`, since each waits inside the host's process. The agent must outlive that process, so it hands each call over as a job. Import `/std/runtime` at the top, with `Inbox`, which comes next:

::program{file="agent/research.ista" part="imports"}

::program{file="agent/research.ista" part="jobs"}

`runtime.delegate` runs the call and saves its result. If the process stops halfway through a call, that call starts again when it is back. If it stops afterwards, the saved result is used, and the model isn't asked twice.

## Wait for a person

A person is different. They answer when they like, and nobody should keep a call open for days. So the agent sends the draft, and waits at an inbox:

::program{file="agent/research.ista" part="review"}

`reviewed` is the way in. Whoever hosts the agent calls it when the analyst has answered.

:::caution[Watch out]
Use a job for something that answers by itself, and an inbox for someone who answers when they like. In many hosts, a job that takes days would hold up everything else in the agent, its deadlines too. [Deliver an event](/how-to/deliver-events/) explains why.
:::

## Write the loop

Draft, ask the analyst, and while they aren't satisfied, look up their question and draft again:

::program{file="agent/research.ista" part="research"}

`draft` and `review` are ordinary variables. The agent keeps everything it knows in them, for as long as the analyst takes.

## Give it a host

A host is a JavaScript module that provides what the program declared `extern`. Each function is found under its key: the module's path, the name and the [types of its parameters](/reference/externs/#names-the-host-uses). Put this in `host.mjs`:

::program{file="agent/host.mjs"}

Values cross as JSON, so a `struct` arrives as an object. An `Int` arrives as a `bigint`, because it can be of any size. That is why the revision adds `1n`.

`sendToAnalyst` prints the draft and returns. `nextReview` answers later: it waits for a line in the terminal, and `onCancel` lets go of the terminal when the program ends first.

## Run it

`main.ista` starts one report:

::program{file="agent/main.ista" part="main"}

`ista const report` makes the report once for the workflow named `acme`. When you run the program again, it waits for that same report instead of writing a new one.

Beside it, `passOn` listens. It takes each line you type, and calls `reviewed` in that workflow:

::program{file="agent/main.ista" part="listen"}

It is `live`: it belongs to the process, as your terminal does. In a web application, a route would do this. Run it:

```sh
npx ista run --store saved --host host.mjs
```

After a second there is a draft. Type a question and press Enter. The agent searches, and drafts again:

```text
Read each draft. Press Enter to approve it, or type a question.
[model] Write one paragraph on Acme.

Draft 1: (Write one paragraph on Acme.)
What about margins?
[search] What about margins?
[model] Found on "What about margins?"

Draft 2: (Write one paragraph on Acme.) (Found on "What about margins?")
```

## Kill it while it waits for you

Press Ctrl+C now, with draft 2 on the screen. Then run the same command again:

```text
Read each draft. Press Enter to approve it, or type a question.
```

There is no `[model]` line, no `[search]` line and no draft. All of that was done and saved, so none of it is done again. The agent stands where it stood, waiting for your answer. Press Enter, and the program ends with the report.

## Test it

A test replaces what is outside, so it needs no model and no search. Put this in `research.test.ista` and run `npx ista test`:

::program{file="agent/research.test.ista" part="test"}

:::note
The test replaces `write`, not `callModel`. A test runs no jobs, so replace the function that hands the job over. The person needs no replacement: the test calls `reviewed`, as your host does.
:::

## Put a real model in

Change `callModel` in the host to call your model's API, and return the text it gives. The agent stays as it is. A person at a terminal becomes a message with a link, and the page behind it calls `reviewed`: see [Deliver an event](/how-to/deliver-events/). Send the draft's `revision` along and compare it, so that a second click can't approve a draft nobody has read.

## Where to go next

- [Retry a failing call](/how-to/retry/), for a model that is sometimes busy.
- [Run work in parallel](/how-to/parallel/), for several searches at once.
- [Set a deadline](/how-to/deadlines/), for an analyst who never answers.
