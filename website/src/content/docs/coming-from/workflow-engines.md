---
title: Coming from a workflow engine
description: You know durable execution from Temporal, Restate or Step Functions. Here the language saves the program itself, so there is no replay, no list of forbidden calls and no server to run.
references:
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/19-standard-library/02-standard-modules.md
  - src/stdlib/futures/futures.ista
  - website/src/content/docs/concepts/versions.md
  - website/src/content/docs/how-to/deploy.md
  - website/src/content/docs/how-to/idempotent-calls.md
  - website/src/content/docs/how-to/node-host.md
---

You already know why this is worth having. This page says how the same ideas look here, and what you can stop doing.

```ista
ista async fn order(id: String, card: String) -> String:
  const paid = await runtime.delegate charge(card, id)    # an activity
  if paid is Err(_): return "declined"
  await select:                                           # a signal, or a timer
    case packed.receive(): "shipped"
    case time.delay(3d): "late"
```

## The main difference: saved, not replayed

Temporal and Restate keep a history or journal of what a workflow did. To continue one that is no longer in memory, they run your code again from the top and feed it the recorded results. So your code must take the same path each time: [Temporal](https://docs.temporal.io/workflow-definition) and [Restate](https://docs.restate.dev/services/versioning) both ask you to keep it deterministic, and to change it with care while old runs exist.

Istalang saves the program's memory at every `await`, and loads it again. The code before that line never runs again. What follows from it:

| With replay | Here |
| --- | --- |
| No clock, random number or map order in workflow code, except through the engine | Use them anywhere |
| Long histories are slow or limited, so you cut a workflow up | A loop can go round for as long as you like. What counts is how much the program holds |
| Changed code can break running workflows, unless you version it or keep the old deployment | Each instance stays on the code it started with, while you keep that build |
| A linter or a replay test finds mistakes | The compiler does |

One stretch of code can still run twice: the one after the last save, when the process died in it. In that stretch `time.now()` and `random` give the same values again.

## The words

| Temporal | Restate | Step Functions | Istalang |
| --- | --- | --- | --- |
| Workflow | Workflow, or handler | State machine | an `ista async fn` |
| Workflow ID | Key | Execution name | the name of an [instance](/concepts/instances-and-messages/) |
| Activity | `ctx.run` | Task | a job: `runtime.delegate` |
| Signal | Shared handler, durable promise | Task token | an inbox, and a function that sends to it |
| Timer | `ctx.sleep` | Wait | `time.delay` |
| Child workflow | Service call | Nested execution | `spawn` |
| Continue-As-New | – | New execution | not needed for history |
| Patching, worker versioning | Deployments | Versions and aliases | [keep the old build beside the new one](/concepts/versions/) |
| Worker and server | Restate server | AWS | your own process, and a store |

## What will trip you

### A crash is saved for you, a failed call isn't retried

Engines retry an activity by default. A job here is repeated only when the process stops. If the service says no, you get that answer and decide:

```ista
ista async fn charged(card: String, id: String) -> Result<String>:
  await futures.retry(times: 3, backoff: 1m) { runtime.delegate charge(card, id) }
```

An `Err` is tried again, after one minute and then after two. [Retry a failing call](/how-to/retry/) has more.

### Jobs run at least once

As with activities, a job can run again when the process dies before its result is saved. So `charge` above takes the order's id, for the service to recognize. [Make an external call safe to repeat](/how-to/idempotent-calls/) has more.

### Nothing is operated for you

There is no engine to run, and none to rely on: no dashboard, no cluster, no queue of tasks. Your process runs the instances, and your store keeps them. You decide which process wakes which instance, and that no two run the same one at a time. `ista run` does it for development, and [Write a host in Node.js](/how-to/node-host/) is where a real one begins.

### You can't patch a running instance

A fix reaches instances that start after it. A running one moves to a newer version only when its own build is gone, and only if the function it waits in is unchanged. Plan long work so that it ends and starts again. [Versions and deploys](/concepts/versions/) says how.

### You write in one language

Temporal and Restate have SDKs for several languages. Here the workflow is written in Istalang, and your services stay in whatever they are in. They meet at the [host](/concepts/host/), which is JavaScript.

## When to stay with your engine

Stay if you need a hosted service with support, one operations view over many teams, or workflows in several languages. Stay with [Step Functions](https://docs.aws.amazon.com/step-functions/latest/dg/service-quotas.html) if your process is mostly AWS calls and fits its limits, such as a year per execution. [Why Istalang](/start/why-istalang/) says where the language is the better fit.

## Next

- [Awaits and commits](/concepts/awaits-and-commits/), for exactly what is saved.
- [A payment that undoes itself](/tutorials/payment/), if you write sagas.
- [An AI agent that waits for people](/tutorials/agent/)
