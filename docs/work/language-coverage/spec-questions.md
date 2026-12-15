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
