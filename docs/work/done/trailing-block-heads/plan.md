---
description: plan of trailing-block-heads — any postfix value operand (struct literal, index, parenthesized, …) takes a trailing lambda; one phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-16
last_updated: 2026-12-16
tags: [plan, trailing-lambdas, parser, formatter]
---

# trailing-block-heads

Proposal 28, item 3. Target state: [design.md](design.md). Research: [research/p28-syntax.md](research/p28-syntax.md)
(item 3 sections), repros in `research/p28-repros/`.

## Process

One phase, built by the lead in the task's worktree with no fork: the change is one predicate, its formatter
copy, one checker hint and a spec paragraph, too small to threaten the lead's context. It is a language rule
with conformance surface, so it gets a cold reviewer and a QA agent. The merge review is skipped: the one phase
review sees the whole merged diff.

## P1 · Postfix operands take trailing blocks

Build design.md entirely: widen `canTakeTrailing`, replace the formatter's copy of the head rule with it, extend
the missing-comma hint to every head, and state the general rule in §6.5 and §3.3 (and wherever else the spec
lists the heads).

Criteria:
- `Panel{title: "x"} {[ Stat{label: "Days"} ]}` against a generic `op_call` taking a children block checks and
  runs, as `Panel{title: "x"}() {[…]}` does on main; so do `xs[0] { 2 }`, `(f) { 2 }`, `t.0 { 2 }`,
  `opt! { 2 }`, and the declared and short forms after a struct literal (`Box{n: 1} fn(x): x`, `Box{n: 1} g(x)`).
- A PascalCase name, path or type application followed by `{` still builds a struct; a literal, regex, lambda or
  operator expression followed by `{` on its line still takes none (the same error as on main).
- `[Stat{label: "a"} f(x)]` and `[xs[0] f(x)]` (a missing comma) report 5642 (missing comma), not 5001/notFunction.
- `if x == Foo{a: 1} {` reports the condition-ends-in-a-lambda error.
- The formatter prints `Box{n: 1}() { 2 }`, `xs[0]() { 2 }`, `(f)() { 2 }` as `Box{n: 1} { 2 }`, `xs[0] { 2 }`,
  `(f) { 2 }`, keeps `f()() { 2 }` and `g?.() { 2 }`, and round-trips each.
