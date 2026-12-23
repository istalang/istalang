---
title: Why Ista
description: A library can make code durable, but it leaves you rules to remember. A language can keep them for you. Eight reasons, each with its limit, and when not to use it.
references:
  - docs/spec/01-overview/00-overview.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/17-programs-and-the-host/02-extern-declarations.md
  - docs/spec/11-control-flow-and-patterns/04-exhaustiveness.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/18-testing/00-testing.md
  - website/programs/expense/form.ista
  - website/src/content/docs/how-to/limit-code.md
  - website/src/content/docs/how-to/node-host.md
  - website/src/content/docs/how-to/idempotent-calls.md
  - website/src/content/docs/concepts/versions.md
  - docs/spec/19-standard-library/02-standard-modules.md
next:
  - start/install
  - concepts/awaits-and-commits
  - tutorials/approval
---

You could stay in the language you know and add a workflow library. Many teams do, and it works. What they carry afterwards is a list of rules: don't read the clock here, don't change the order of these calls, don't keep that object, remember to cancel this timer. The compiler of a general-purpose language can't check any of them.

Ista makes them part of the language. Here is what that gives you, and where each reason ends.

## Waiting is part of the program

**Elsewhere,** a process that waits for days is cut into pieces: a status column, a queue, a scheduled job. Asking three people in turn needs a position, a table and a handler.

**Here** it is a loop:

```ista
ista async fn collect(contract: String, signers: Array<String>) -> Array<String>:
  let signed: Array<String> = []
  for signer in signers:
    requestSignature(signer, contract)
    signed.push(await signatureOf(signer, contract)) # days, each
  signed
```

The program is saved at every `await`, and carries on after a crash, a restart or a deploy. It continues from what was saved. It doesn't run its history again, so you can read the clock or draw a random number wherever you like.

**The limit:** the save covers the program, not the world. If the process dies after a call to a service and before the next `await`, that call is made again. So the service must be able to recognize a repeat. [Make an external call safe to repeat](/how-to/idempotent-calls/) shows how.

## The app and its workflow are one program

**Elsewhere,** the process lives in a workflow tool and the screens in a web app. The two agree by convention. A business process suite avoids that by drawing the forms itself, and then you can only have the forms it draws.

**Here** both are Ista, so they share types and rules:

::program{file="expense/form.ista" part="rules"}

The form calls `needsApproval` to tell people what will happen when they press Send. The process calls the same function to decide it. They can't disagree. [A form that drives a workflow](/tutorials/interactive-form/) builds both.

**The limit:** your host draws the screen. The language decides what is on it, and a page in your own design system shows it.

## Code reaches only what you give it

**Elsewhere,** any function can read a file, an environment variable or a secret, and call any address. That matters when a customer or a coding agent wrote it.

**Here** the language has no files, no network and no environment. This isn't blocked at run time. There is nothing to call:

```ista error 4000
fn apiKey() -> String: process.env.API_KEY
```

A program reaches outside only through functions it declares `extern`, and it gets the ones your host chose to supply. The host can also limit how much work a step does and how much a program may save, so a careless loop stops instead of holding up everyone else. [Limit what code can do](/how-to/limit-code/) sets both.

**The limit:** this is a boundary of the language, not a sandbox of the operating system. There are no limits on work and size until your host sets them, and memory used within one step is for the host to cap.

## Mistakes show before anything runs

**Elsewhere,** a forgotten case shows up when the first customer meets it, which in a long process may be weeks after you wrote it.

**Here** the compiler finds it:

```ista error 5400
enum Answer { Approved, Rejected(reason: String), Expired }

fn text(answer: Answer) -> String:
  match answer:
    case Approved: "approved"
    case Rejected(reason): `rejected: ${reason}`
```

It also refuses a failure you ignored, a call you started and lost, and a value that can't be saved because it belongs to the running process. For a coding agent this is a short loop: write, run `ista check`, read the message, fix.

**The limit:** types catch what is inconsistent, not what is wrong. If the limit should be 500 and you wrote 5000, only a test tells you.

## Weeks are tested in moments

**Elsewhere,** a five-day deadline is tested by hand, or by making time a parameter everywhere.

**Here** a test moves the clock:

```ista title="collect.test.ista"
from '/std/testing' import *

@Suite{"reminder"}
ista fn suite() -> Array<Test>: [
  test("waits three days", withClock, async fn clock: {
    const reminded = mock(remind, fn person: ())
    const run = spawn remindLater("sam")
    await run.idle()
    clock.advance(3d)
    assertEq(await run.result(), Ok(()))
    assertEq(reminded.calls(), [("sam",)])
  })
]
```

Outside calls are replaced by name, with nothing to inject. You can also have a test [crash at every `await`](/how-to/test-crashes/), to see that a restart changes nothing.

**The limit:** a test replaces your host, so it doesn't show that the host itself is right.

## What waits is cleaned up

**Elsewhere,** the first answer wins a race and the losers stay: a timer that fires next week, a request still in someone's inbox.

**Here** what loses is let go of:

```ista
ista async fn firstOf(id: String) -> String:
  await select:
    case answerFrom("dana", id) as answer: answer
    case answerFrom("lee", id) as answer: answer
    case time.delay(5d): "nobody"
```

When one case is ready, the timer is cancelled and the other question is withdrawn. The same happens to anything a function still holds when it returns. [Lifetimes and cleanup](/concepts/lifetimes/) explains it.

**The limit:** the language withdraws what it knows about. An email that was sent stays sent.

## Deploys don't break running work

**Elsewhere,** a new version meets processes that started on the old one, so you branch on version numbers or wait for everything to finish.

**Here** each instance stays on the version it started with, while you keep that build beside the new one:

```ista
ista fn accept(contract: String, signers: Array<String>):
  spawn collect(contract, signers) # finishes on this version
```

If a program has a bug, the instance that meets it freezes at its last save instead of failing halfway. You can look at it, retry it or end it. [Versions and deploys](/concepts/versions/) has the details.

**The limit:** a fix doesn't reach the work that is already running. Work that runs for years needs [a plan for it](/how-to/deploy/).

## It lives in your stack

**Elsewhere,** a workflow engine is another system to run: a cluster, its database, its workers.

**Here** it is an npm package. Your program compiles to a JavaScript module that your own code starts:

```js
import program from './contracts.mjs'; // made by: ista build --out contracts.mjs

await program.start({ externs });
```

It runs in Node.js or in a browser. What it saves goes to a store that you write, over the database you have. An instance that waits uses no memory and no processor time, only its saved state.

**The limit:** you write that host. It decides which instances to wake and when, and makes sure that two workers don't run the same one. [Write a host in Node.js](/how-to/node-host/) starts you off.

## When not to use it

- **Nothing waits.** For a service that answers and forgets, use what you have.
- **Heavy computation.** It compiles to JavaScript and counts who holds each value. Do number crunching elsewhere, and call it.
- **You need many libraries inside the program.** The standard library covers text, time, money, JSON and randomness. Everything else comes through your host.
- **Your team can't take on a young language.** The community is small, there are few answers to search for, and it still changes.
