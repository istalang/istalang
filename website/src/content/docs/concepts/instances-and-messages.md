---
title: Instances and messages
description: Each running workflow is an instance with its own memory, found by its name. Reach one by calling a function in it, and let that function put a message in its inbox.
references:
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/14-persistence/00-persistence.md
  - docs/spec/07-variables-and-references/04-sendable-and-inert-types.md
  - docs/spec/15-concurrency/01-slots.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/12-errors-and-panics/00-errors-and-panics.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/stdlib/runtime/runtime.ista
  - website/src/content/docs/how-to/deliver-events.md
---

One claim, one order, one agent at work: each is an **instance**. It has its own memory, is saved on its own, and freezes on its own. A thousand claims are a thousand instances of one program.

## Two ways to run things side by side

**Inside one instance,** call an async function without `await`:

```ista
ista async fn both(a: String, b: String) -> Array<String>:
  const first = review(a)        # already running
  const second = review(b)       # beside it
  [await first, await second]
```

They share memory, are saved together, and stop when you let go of them.

**As an instance of its own,** use `spawn`:

```ista
ista async fn intake():
  while true:
    const claim = await nextClaim()
    spawn review(claim)
```

It goes on by itself, even after `intake` ends. What you give it is copied, since instances share no memory.

| | A call you keep | `spawn` |
| --- | --- | --- |
| Memory | shared | its own |
| When you return | it stops | it goes on |
| A panic freezes | you as well | only it |

Use a call for the parts of one piece of work, and `spawn` for another piece of work. `spawn` gives you an `Instance`, whose `result()` waits for its end:

```ista
ista async fn reviewed(claim: String) -> String:
  const reviewing = spawn review(claim)
  match await reviewing.result():
    case Ok(outcome): outcome
    case Err(error): `failed: ${error.message}`
```

## Names

An instance you want to find again gets a name when it starts:

```ista
live async fn submit(store: Runtime, claim: String) -> Result<String>:
  await store.call(claim) review(claim)
```

With `claim-7` for `claim`, this runs `review` in the instance named `claim-7`, and makes that instance if there is none. `store` is an open `Runtime`, which your program gets once, from `Runtime.open(runtime.hostStore())`. The name is yours to choose. Use something you already have, such as the number of the claim. It can't contain a `/`: spawned instances are named by the runtime, as `claim-7/1`.

:::caution[Watch out]
Every `call` starts the function you give it. So submit a claim once. After a restart, opening the store is enough: every unfinished instance carries on by itself.
:::

## Talking to a running instance

A review waits for an answer that comes from outside. Give the instance an inbox, and a function that puts something in it:

```ista
ista const answers = Inbox.create<Bool>()

ista fn answer(approved: Bool): answers.send(approved)

ista async fn review(claim: String) -> String:
  await select:
    case answers.receive() as approved:
      if approved: "approved" else: "rejected"
    case time.delay(5d): "expired"
```

An [`ista const`](/reference/variables-and-constants/#one-value-per-context) is made once in each instance and kept in its memory. So every claim has an inbox of its own, and every function that runs in that instance sees the same one.

To answer claim 7, call `answer` in it:

```ista
live async fn onApprove(store: Runtime, claim: String):
  _ = await store.call(claim) answer(true)
```

The call runs beside whatever the instance is doing. It puts `true` in the inbox, the instance is saved, and the waiting `select` goes on. A web server does the same from JavaScript when somebody clicks a button: [Deliver an event](/how-to/deliver-events/) shows it.

**From one workflow to another** it is the same call, handed over as a job, because `call` is live:

```ista
live async fn tell(claim: String):
  const store = await Runtime.open(runtime.hostStore())
  _ = await store.call(claim) answer(true)

ista async fn approveLater(claim: String):
  await time.delay(1d)
  await runtime.delegate tell(claim)
```

:::caution[Watch out]
A job can run twice, so a message sent this way can arrive twice. Make the second one harmless, for instance by ignoring an answer to a claim that is already decided.
:::

## Inboxes and slots

Within one instance, tasks talk through the same two things:

- An **`Inbox`** is a queue. `send` never waits, and `receive()` takes the oldest message.
- A **`Slot`** holds one value. `put` waits until it is empty, and `take` until it is full.

A message can also be sent so that it is taken back if nobody reads it in time: keep the result of `sendRevertible`, as in [Lifetimes and cleanup](/concepts/lifetimes/).

## See also

- [Programs and instances](/reference/programs/#contexts) and [Slots and inboxes](/reference/slots-and-inboxes/), for every rule.
- [`/std/rpc`](/std/rpc/), for questions and replies between the tasks of one instance.
