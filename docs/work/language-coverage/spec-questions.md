---
description: spec questions the language-coverage phases found, one per rule the spec leaves silent, ambiguous or self-contradictory, with an example and a recommendation — read before answering them or writing a test of the rule
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, questions, testing]
---

# p3e

## Qp3e-1 · §15.4 · Does a losing case's take that could complete at once consume its value?

```ista
const full = Slot.create<Int>()
await full.put(1)
const box = Inbox.create<Int>()
box.send(5)
const won = await select:
    case full.read() as v: v
    case box.receive() as m: m * 10
# won is 1: the first case had resolved before the select waited. Is 5 still in `box`?
```

Readings:

- **Consumed.** §15.1 "At once when it can": a `take` on a full slot completes when it is called,
  inside the caller's segment. The case expression calls it, so the message is taken at evaluation,
  and the losing case's holdings are released with the value in them. §15.4 "Losers are released"
  speaks of "a pending take", which this one never was. The toolchain does this today: `box` is
  empty afterwards, and so is a slot a losing `take()` found full.
- **Not consumed.** §15.3 "A receive is a wait on a slot": "a receive that loses a `select` and is
  released consumes nothing", with no exception for one that found a message waiting. Go's `select`
  agrees: it performs one communication, the chosen case's, and leaves the others' channels as they
  were.

Recommendation: **not consumed**, the least surprise for the most readers (Go, Concurrent ML,
kotlinx `select`): a `select` takes at most one value, its winner's. Then §15.1's "at once" would
say a `take` or `read` evaluated as a `select` case only resolves its case, taking the value only
for the winner, and §15.4 would drop "pending" from "a pending take is dropped without consuming".
No test states either reading of the question itself. Under either, a message must not be lost:
§15.3 "each message goes to exactly one receiver" fails today when receivers race two inboxes
(B651, test/conformance/15-concurrency/03-inboxes/many-receivers.test.ista).
