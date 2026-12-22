---
title: An AI agent that waits for people
description: Build an agent that drafts with a model, searches with a slow tool, and waits for a person's verdict. Kill it while it waits, and it doesn't pay the model twice.
---

An agent's work is mostly waiting: seconds for a model, minutes for a tool, days for the person who must approve. You will write that as one loop. It takes about fifteen minutes, and it assumes you have [installed `ista`](/start/install/). It needs no model: a stand-in answers, and you put yours in its place at the end.

In the project where you installed `istalang`, make a folder for this program:

```sh
mkdir agent && cd agent
npx ista init
```

The agent goes in `research.ista`.

## Name what the agent uses

A model, a search and a person are all outside the program. To the agent they look the same: ask, and wait.

::program{file="agent/research.ista" part="externs"}

They are `live`, since each waits inside the host's process. The agent must outlive that process, so it hands each call over as a job. Import `/std/runtime` at the top, then wrap the three:

::program{file="agent/research.ista" part="runtime"}

::program{file="agent/research.ista" part="jobs"}

`runtime.delegate` runs the call and saves its result. If the process stops halfway through a call, that call starts again when it is back. If it stops afterwards, the saved result is used, and the model isn't asked twice.

## Write the loop

Draft, ask the analyst, and while they aren't satisfied, look up their question and draft again:

::program{file="agent/research.ista" part="research"}

`draft` and `review` are ordinary variables. The agent keeps everything it knows in them, for as long as the analyst takes.

## Give it a host

A host is a JavaScript module that provides what the program declared `extern`. Each function is found under its key: the module's path, the name and the [types of its parameters](/reference/externs/#names-the-host-uses). Put this in `host.mjs`:

::program{file="agent/host.mjs"}

Values cross as JSON, so a `struct` arrives as an object. An `Int` arrives as a `bigint`, because it can be of any size. That is why the revision adds `1n`.

## Run it

`main.ista` starts one report:

::program{file="agent/main.ista" part="main"}

`ista const report` makes the report once for the workflow named `acme`. When you run the program again, it waits for that same report instead of writing a new one.

```sh
npx ista run --store saved --host host.mjs
```

The model answers after a second, and the terminal asks you. Type a question and press Enter. The agent searches, drafts again, and comes back to you:

```text
[model] Write one paragraph on Acme.

Draft 1: (Write one paragraph on Acme.)
Press Enter to approve, or type a question:
What about margins?
[search] What about margins?
[model] Found on "What about margins?"

Draft 2: (Write one paragraph on Acme.) (Found on "What about margins?")
Press Enter to approve, or type a question:
```

## Kill it while it waits for you

Press Ctrl+C now, with draft 2 on the screen. Then run the same command again:

```text
Draft 2: (Write one paragraph on Acme.) (Found on "What about margins?")
Press Enter to approve, or type a question:
```

There is no `[model]` line and no `[search]` line. Both drafts were saved, so only the question to you is asked again. Press Enter, and the program ends with the report.

## Test it

A test replaces the three functions, so it needs no model, no search and no person. Put this in `research.test.ista` and run `npx ista test`:

::program{file="agent/research.test.ista" part="test"}

:::note
The test replaces `write`, not `callModel`. A test runs no jobs, so replace the function that hands the job over.
:::

## Put a real model in

Change `callModel` in the host to call your model's API, and return the text it gives. The agent stays as it is. A person at a terminal becomes a message with a link, and the promise resolves when they open it and answer. [Deliver an event](/how-to/deliver-events/) shows how an answer reaches the right agent.

## Where to go next

- [Retry a failing call](/how-to/retry/), for a model that is sometimes busy.
- [Run work in parallel](/how-to/parallel/), for several searches at once.
- [Set a deadline](/how-to/deadlines/), for an analyst who never answers.
