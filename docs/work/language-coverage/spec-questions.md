---
description: spec questions the language-coverage phases found while writing tests, each with an example, its readings and a recommendation; read before answering them or editing the spec sections they name
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, testing, conformance]
---

# Spec questions

Where the spec is silent, ambiguous or self-contradictory, no test states an expectation; the
question waits here for the human (`design.md` §6).

# p3g

## Qp3g-1 · §12 · Does an `Error`'s trace list the callers awaiting its function?

```ista
import * as runtime from '/std/runtime'

fn failure() -> Error: Error{message: "m", code: "c"}

ista async fn built() -> String:
  await runtime.commit()
  failure().trace

ista async fn caller() -> String:
  await built()
```

§12 says a trace holds "the frames where the `Error` is built, innermost first". Built before
`built`'s first wait, the trace lists `failure`, `built`, `caller` and on outward. Built after
the commit, once the segment resumed, it lists `failure` and `built` alone: `caller` is suspended
awaiting `built`, so it stands on no stack. The same function so gives two traces, depending on
whether it waited before building the `Error`. A panic's trace (§12) has the same question.

- **Reading A, the call chain:** a trace lists every frame waiting on the one inside it, awaiting
  callers included, as a stack trace of synchronous code would. Traces read the same whatever
  waits came before, and an operator inspecting a panic after a resume sees who called.
- **Reading B, the running frames:** a trace lists the frames running since the segment resumed.
  What the toolchain does today; it costs nothing at a resume.

Recommendation: A. A trace that loses its callers at every wait reads least like the stack it
claims to be, and a durable workflow's panics happen mostly after waits.
`test/conformance/12-errors-and-panics/00-errors-and-panics/traces.test.ista` asserts only what
both readings agree on.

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
