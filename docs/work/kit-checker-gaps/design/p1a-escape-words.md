---
description: kit-checker-gaps design, Escape words (P1a, `checker/rules/words`, lifetimes) — read when building or examining that phase
status: active
last_updated: 2026-12-18
---
# Escape words (P1a, `checker/rules/words`, lifetimes)

- **W4 (refactor).** "May a value of this type be a function" has one home, `mayBeFunction`, beside
  `wordsTakenBy` (`words-taken.ts`), which reads the same members; it can't be expressed through
  `wordsTakenBy` (`Int | fn` takes `esc`, `Struct | fn` both). [5182, quality notes]
- **W1.** §6.1: a parameter that may be a function escapes when a kept or returned closure captures
  it, or a result holding a closure returns it. The words rule's "given" test is one condition: may
  be a function **and** `holdsClosure(given)` **and** the summary relates result to parameter by
  `aliases` or `reaches`. `givesParameter` drops the boolean that gated only `aliases` (`kept.ts`).
  `readThrough` is unchanged: it over-approximates, and the rule decides the error. Verified: repro
  clean, `givesCapture` twin still 5182, 6873 tests unchanged. [5182 §fix]
- **W2.** `any(Trait)` may hold a closure: its value's own type is unknown. The rule lives in
  `reachOf`'s reading of `any` (`type-facts/reach.ts`), the single home of "may hold a closure". Its
  three consumers take the change: `Lifetimes.holdsClosure`, `summaries/escaping.ts`,
  `analysis/state/nodes.ts`; the phase checks each against its conformance cases. [5182, quality
  notes; consumers from plan review]
- **W3 + Qp3c-1 (root-caused in p1a: `research/w3-esc-invocations.md`).** §6.4: a parameter passed
  where a function input (a function parameter, or a requirement's witness) takes an `esc` parameter
  is kept, the input's words being a claim callers trust. Such a call is substituted by callers, so it
  records an `Invocation`, not an effect; each invocation argument carries how the input takes it
  (`InvokedArgument.taking`), and `keepsParameter` counts one taken `esc` that is or holds the
  parameter. One reading of a passing's words, `argumentTaking` (`argument-taking.ts`, beside `Passing`: read,
  unsaid or kept), serves lifetimes and words alike; takings from several calls join to the strongest, and a
  summary's equality compares them.
