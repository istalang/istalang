---
title: Inboxes
description: An inbox is a queue of messages inside an instance. One part of the program sends, another waits and receives, and neither needs to know when the other runs.
references:
  - docs/spec/15-concurrency/03-inboxes.md
  - src/stdlib/inbox/inbox.ista
next:
  - how-to/deliver-events
---

A function that waits can't be called to be told something, since it is already running. An inbox is where the news is left for it. Here people vote on a proposal, and `decide` counts:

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

`vote` is called from outside, [into the instance](/reference/instances/) where `decide` waits. The first no ends the count, and so does the last yes that was needed.

## Send never waits, receive does

| Write | It does |
| --- | --- |
| `Inbox.create<Vote>()` | makes an empty inbox |
| `box.send(value)` | adds a message at the end |
| `await box.receive()` | takes the oldest message, or waits for one |

An inbox has no limit, so the sender always goes on at once. Messages that come before anyone waits are kept.

## Each message goes to one receiver, in order

The oldest message goes first. If several calls wait at the same inbox, the one that has waited longest gets the next message, and the others go on waiting. Several calls can therefore share the work that arrives in one inbox.

A `receive()` that loses a [`select`](/reference/select/) takes nothing, so its message stays for the next one.

Two other modules are built on inboxes. With [`/std/fanout`](/std/fanout/), everyone who listens gets each message. With [`/std/rpc`](/std/rpc/), a message gets an answer.

## A message you can take back

A question put to a desk is pointless once you no longer need the answer. `sendRevertible` sends a message that leaves the inbox when you let go of it:

```ista
from '/std/time' import * as time

ista async fn ask(desk: Inbox<String>, answers: Inbox<Bool>) -> Bool?:
  const asked = desk.sendRevertible("May I?")
  await select:
    case answers.receive() as yes: yes
    case time.delay(1d): none
```

`asked` holds the message until `ask` returns. If nobody has read it by then, it disappears from the desk. A message that was read is final, and letting go of it changes nothing.

## Looking without taking

`box.pending()` gives a list of the messages that wait, oldest first, and leaves them where they are. It doesn't wait. A page that shows how many questions are open can use it.

## How long an inbox lives

An inbox lives as long as something holds it, such as a variable, a field or a call that waits at it. It is saved with its instance, along with its messages. When nothing holds it any longer, it goes, and unread messages go with it.

An `ista const` holds its inbox for the whole life of the instance. That suits one that others send to from outside.

An inbox [can't be sent](/reference/sendable-values/) to another instance or to the host, because it belongs to one instance's memory. They call a function that sends, such as `vote`. [Deliver an event to running work](/how-to/deliver-events/) shows this from the host's side.
