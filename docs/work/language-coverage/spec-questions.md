---
description: spec questions the language-coverage phases found, one per rule the spec leaves silent, ambiguous or self-contradictory — read before answering them or writing a test of those rules
owner: tech-lead
status: active
applies_to: docs/spec
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, questions, language-coverage]
---

# Spec questions

Each question gives an example program, the readings the spec allows, and the one the phase would
choose. No test states an expectation for the open part until it is answered.

# p3h

## Qp3h-1 · §17.3 · Does a test module's path keep its `.ista`?

§17.3 defines a module's path as its file's path from the package root without `.ista`, and §18's
`waitingAt()` names an await without a waypoint by `module:line:column` with that path. For a test
module, `orders.test.ista`, the toolchain keeps the extension:

```ista
# /pkg/orders.test.ista
ista async fn waits(): _ = await Slot.create<Int>().take()

ista async fn names():
  const started = spawn waits()
  await started.idle()
  # The toolchain gives ["/pkg/orders.test.ista:2:28"].
  assertEq(started.waitingAt(), ["/pkg/orders.test:2:28"])
```

- **Reading A:** every module's path drops `.ista`, a test module's too: `/pkg/orders.test:2:28`,
  as an extern key or a start key spells it (§17.3).
- **Reading B:** a test module's path keeps `.ista`, so it reads apart from a module
  `orders.test.ista` would otherwise be confused with, and the spec says so in §13.1 or §18.

Recommendation: A, since §17.3 states one rule for every module and no key names a test module.
test/conformance/18-testing/00-testing/testing-rules.test.ista ("waitingAt names an await without a
waypoint by its source location") accepts both until it is answered.
