---
title: Why Ista
description: Eight reasons to choose a language, and not a workflow library, for long-running work. Each comes with its limit, and a list says when something else fits better.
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
  - docs/spec/19-standard-library/02-standard-modules.md
next:
  - concepts/awaits-and-commits
  - tutorials/approval
---

A workflow library lets you write long-running work in a language you already know. It also leaves you with rules to remember: don't read the clock here, don't change the order of these calls, cancel this timer. The compiler of that language doesn't know the rules, so nobody checks them.

Ista was made for such work, so its compiler or its running program keeps these rules for you. That gives eight reasons to choose it, and each one ends somewhere.

## Waiting is part of the program

Collecting signatures from three people takes days. Without a language that can wait, it is a status column, a queue and a scheduled job. Here it is a loop:

```ista
ista async fn collect(contract: String, signers: Array<String>):
  for signer in signers:
    askToSign(signer, contract)
    await signatureOf(signer)      # may take days
  archive(contract)
```

The program is saved at every `await`, with its place in the loop. After a crash or a restart it goes on from there.

**The limit:** the save covers the program, not the world. After a crash, the code since the last save runs again, so a service may be asked twice. It must be able to [recognize a repeat](/how-to/idempotent-calls/).

## Quick code and long work are one program

A form tells its user that an expense above 500 euros needs approval. The work behind it, which may run for weeks, decides the same thing. In Ista both can call one plain function, with the same types on both sides, so they can't disagree. [A form that drives a workflow](/tutorials/interactive-form/) is built this way.

**The limit:** Ista doesn't draw the screen. Your application does.

## Code reaches only what you give it

The language has no files, no network and no environment variables. A program reaches the outside only through functions it declares with the word `extern`, and your application provides them. So those lines are the whole list of what a program can do. That matters most when a customer or an AI model wrote it.

**The limit:** this is a boundary of the language, not of the operating system. [Limit what code can do](/how-to/limit-code/) adds bounds on running time and memory.

## Mistakes show before anything runs

In work that takes weeks, a forgotten case may show weeks after you wrote it. The compiler finds it at once. This `match` handles two of three outcomes:

```ista error 5400
enum Answer { Approved, Rejected(reason: String), Expired }

fn text(answer: Answer) -> String:
  match answer:
    case Approved: "approved"
    case Rejected(reason): `rejected: ${reason}`
```

A failure that you ignore is refused too, and so is a call that you start and then lose.

**The limit:** types find what is inconsistent, not what is wrong. If the limit should be 500 and you wrote 5000, only a test can tell.

## Weeks are tested in moments

A test moves the clock forward, so five days pass at once. It replaces outside calls by their name, without any preparation in your code. It can also [crash the program at every save](/how-to/test-crashes/), to show that a restart does no harm.

**The limit:** a test stands in for your application, so it doesn't show that your application does its part right.

## What waits is cleaned up

When the first of two answers decides, the second question and the timer beside it have become useless. Here nothing is left of them:

```ista
ista async fn decision(id: String) -> String:
  await select:
    case askPerson("dana", id) as answer: answer
    case askPerson("lee", id) as answer: answer
    case time.delay(5d): "nobody answered"
```

`select` takes the first to happen and calls off the others. In the same way, whatever a function still holds when it returns is stopped. [Lifetimes and cleanup](/concepts/lifetimes/) has the rules.

**The limit:** only what the program itself keeps can be called off. An email that was sent stays sent.

## Deploys don't break running work

Work that has begun stays on the build of the program it began with, and new work runs the new one. No code asks for a version number. [Versions and deploys](/concepts/versions/) explains how.

**The limit:** while you keep the old build, a fix doesn't reach the work that began on it.

## It lives in your stack

Ista is one npm package. Programs compile to JavaScript that your application starts, in Node.js or in a browser. What they save goes to a store that you write over your own database, so there is no cluster to run. Work that waits takes no memory, only its saved state.

**The limit:** you write the part of your application that starts programs, stores them and wakes them. [Write a host in Node.js](/how-to/node-host/) is a guide to it.

## When not to use it

- **Nothing waits.** A service that answers and forgets gains nothing from saved state.
- **It is mostly heavy computation.** Do that elsewhere and call it from Ista.
- **It needs many libraries inside the program.** Ista's own library covers text, time, money, JSON and random values. Everything else comes through your application.
- **Your team can't take on a young language.** There are few answers to search for, and the language still changes.
