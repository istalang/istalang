---
title: Slots and inboxes
description: An inbox is a queue of messages inside an instance. A slot holds one value, which one side fills and the other waits for.
references:
  - docs/spec/15-concurrency/01-slots.md
  - docs/spec/15-concurrency/03-inboxes.md
  - docs/spec/15-concurrency/04-select.md
  - docs/spec/16-lifetimes-and-disposal/00-lifetimes-and-disposal.md
  - docs/spec/07-variables-and-references/01-variables.md
  - docs/spec/17-programs-and-the-host/01-program-structure.md
  - docs/spec/17-programs-and-the-host/03-host-interface.md
  - src/stdlib/inbox/inbox.ista
next:
  - how-to/deliver-events
  - reference/select
  - concepts/instances-and-messages
---

```ista
from '/std/inbox' import Inbox

struct Vote { voter: String, yes: Bool }

ista const votes = Inbox.create<Vote>()

ista fn vote(voter: String, yes: Bool): votes.send(Vote{voter, yes})

ista async fn decide(needed: Int) -> Bool:
  let count = 0
  while count < needed:
    const next = await votes.receive()
    if not next.yes: return false
    count += 1
  true
```

`vote` is called from outside, [into the same context](/reference/programs/#contexts), while `decide` waits.

## Inboxes

`Inbox` comes from [`/std/inbox`](/std/inbox/).

| Call | Does |
| --- | --- |
| `Inbox.create<T>()` | makes one, empty |
| `box.send(value)` | adds a message. Never waits |
| `await box.receive()` | takes the oldest, waiting for one if needed |
| `box.sendRevertible(value)` | adds one that is taken back unless it is read in time |
| `box.pending()` | the waiting messages, without taking them |

- Messages come out in the order they were saved.
- Each goes to one receiver. If several wait, the longest waiting gets it.
- A `receive()` that loses a [`select`](/reference/select/) takes nothing.
- There is no limit on how many can wait.

### A message you can take back

`sendRevertible` gives a holder. While you keep it, the message stays. When your block ends and nobody has read it, the message disappears:

```ista
ista async fn ask(desk: Inbox<String>, answers: Inbox<Bool>) -> Bool?:
  const question = desk.sendRevertible("May I?")
  await select:
    case answers.receive() as yes: yes
    case time.delay(1d): none            # the question leaves the desk
```

Reading a message makes it final. The holder doesn't keep the inbox alive. For a queue of your host's that can take messages back, `Revertible.holding(sent)` makes the same kind of holder.

## Slots

A `Slot<T>` is empty or full. Every other way of waiting is built on it. Reach for one to hand over a single value.

| Call | Waits until | Then |
| --- | --- | --- |
| `slot.put(value)` | it is empty | fills it |
| `slot.take()` | it is full | empties it and gives the value |
| `slot.read()` | it is full | gives the value and leaves it |

```ista
ista async fn example() -> Int:
  const answer = Slot.create<Int>()
  const asking = slowly(answer)
  const value = await answer.take()
  await asking
  value

ista async fn slowly(answer: Slot<Int>):
  await time.delay(1h)
  await answer.put(42)
```

Those who wait are served in the order they came. A `put` on an empty slot happens at once, even before you await it. A `take` happens only when awaited.

## They stay inside their instance

A slot or an inbox can't be sent to another instance or to the host. To reach another instance, call a function in its context that sends, like `vote` above. The host does the same: see [Send an event to a running workflow](/how-to/deliver-events/).

## When they end

Both are saved with the instance. They end when nothing holds them, along with the messages inside. To notice that the other side is gone without keeping it alive, watch it through a [`WeakRef`](/reference/disposal/#watching-without-holding).
