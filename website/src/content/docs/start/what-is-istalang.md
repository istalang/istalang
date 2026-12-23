---
title: What Istalang is
description: A typed language for programs that wait. A function can pause for days and carry on after a crash, because the language saves it at every await.
references:
  - docs/spec/01-overview/00-overview.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - website/src/content/docs/start/why-istalang.md
  - website/src/content/docs/how-to/deliver-events.md
---

Some work takes seconds to do and weeks to finish. An expense waits for a manager. A payment waits for a bank. An AI agent waits for someone to read its draft.

In most languages you can't write that as one function, since the process it runs in won't live that long. You split it into a state column, a queue, a scheduled job and a webhook handler, and the process exists only in your head.

In Istalang it stays one function:

```ista
ista async fn expense(claim: Claim) -> String:
  askManager(claim)
  await select:
    case answers.receive() as approved:
      if not approved: return "rejected"
      pay(claim.person, claim.amount)
      "paid"
    case time.delay(5d): "nobody answered"
```

At each `await`, the runtime saves the whole function: its variables and the line it stands on. The process can stop there. When the answer comes, or the five days pass, the function carries on from that line, on the same machine or another.

## What it replaces

| You would otherwise build | Here it is |
| --- | --- |
| A table of states and a job that moves rows along | The line the function stands on |
| A cron job that looks for overdue rows | `time.delay(5d)` |
| A handler that finds the right row when an answer comes | An [inbox](/how-to/deliver-events/) in each running claim |
| Code that undoes the first steps when a later one fails | [`onExit`](/tutorials/payment/), beside the step it undoes |

## What it looks like

It reads like Python, with types that are checked before anything runs. Structs, enums, pattern matching and generics are what you would expect from Kotlin, Rust or TypeScript. [A tour of the language](/start/tour/) shows it on one page.

## What it runs on

It is one npm package. It compiles to JavaScript and runs in Node.js or in a browser, inside your own application. There is no server to install. Your application gives the program its database calls, its HTTP calls and a place to keep what is saved. It is called the program's [host](/concepts/host/).

## Is it for your problem?

It fits when a process waits: for people, for other systems, for a date. Approvals, onboarding, orders and refunds, rollouts, AI agents, and apps whose screens follow such a process.

It doesn't when nothing waits. A web server that answers and forgets, or a heavy computation, gains nothing here. [Why Istalang](/start/why-istalang/) gives each reason to use it, with its limits, and says when not to.

## Next

1. [Install it](/start/install/).
2. [Watch a program be killed and carry on](/start/quickstart/).
3. [Build an approval](/tutorials/approval/).
