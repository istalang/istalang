---
description: plan of the hosted-apps task (proposal 26) — process, phases and falsifiable acceptance for the checker fixes, compile-time functions and keys, the host activation API, the interface export, FormBuilder and run budgets; read before forking or examining a hosted-apps phase
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [plan, host, runtime, starts, keys, interface, budgets, checker, forms]
---

# Hosted apps — plan

Proposal: `docs/proposals/26-hosted-apps.md`. Target shape and contracts: `design.md`. Evidence: `research/`.
Decisions taken for the human under autopilot: `decisions.md`.

## Process

P1 ∥ P2, then P3 after P2, then P4 ∥ P5 ∥ P6 (P5 needs only P1). Every phase has its own worktree, review
and QA, and the merge review is mandatory because branches run in parallel. Why this split: the checker fixes
(P1) and the compile-time/key work (P2) touch different checker units and no runtime; P3 extends the start table
P2 reshapes, so it follows; the export (P4), the forms example (P5) and budgets (P6) read finished contracts and
share no files. P3 is the sensitive one (persisted formats, the host seam), so its examiners see it alone. Each
phase edits its spec sections with its behaviour, and updates its `docs/arch` and `docs/reuse` lines.

## P1 · Checker fixes and diagnostics

`select` narrowing, `Json` inference, expected-result inference, JSON forms for computed struct types, and the
four messages (design.md §7; proposal §10).
- A program reading in one `select` case a variable assigned only in a sibling case is refused; the proposal's
  C1 loop checks clean with no 5421/5001.
- `await runtime.delegate fetch()` with `extern live async fn fetch() -> Json` checks; so does `json.parse(s)`
  into `Result<Json>`.
- `const f: fn(String?) -> Box<String?> = mk` checks (Box invariant in T); `Field<String?>` meets `FormNode`.
- In a generic function over `M`, a struct mapped over `M`'s keys whose entries are `Encodable & Decodable`
  encodes and decodes; with an entry lacking the bound it is still refused.
- The C3 repro names `"days" | "person"` and `"persn"`; the C5 repro says to write `Outcome.Cancelled`; 5725
  suggests `sendable`/`inert`; 5230 names the other holder and appears once.
- Every existing test stays green.

## P2 · Compile-time functions, keys and `typeof`

Named functions as constant values, annotations on constants, keyed constant functions, `runtime.keyOf`, `typeof`
in types (design.md §1–§3; proposal §4–§6, §8).
- `const c = F(run: m.f)` and `@A{f: m.f}` check and `c.run == m.f`; `const a: live async fn(Int) -> Int = fn(n): n`
  checks.
- `@A` stands on `const`, `ista const` and extern constants, and the Definition's entries carry it.
- A lambda at a constant's field path is a start under `<const key>.<path>(<types>)`; `ista build --start` accepts
  it; a named function at a path adds no start.
- `runtime.keyOf` gives the key for a keyed constant lambda, a named top-level function and a function read from a
  `fn(…)`-typed field; `none` for a capturing closure and a local lambda.
- `typeof(x)` resolves in type positions for names, qualified names and field reads, to the declared type;
  `typeof` as an ordinary name elsewhere still checks; overloaded or generic operands are refused.

## P3 · Host activation

Context starts, builds without `main`, the activation API, effect keys, per-activation externs, one program
identity (design.md §1, §4; proposal §1–§3).
- `ista build --start f` without `main` builds; `ista run` without `main` still refuses.
- An `ista` top-level function builds as a `context` start and is callable through `activate(…, {call})`.
- An activation test over a store: a call that waits on an `Inbox` returns no answer; a second activation
  delivering to it reports the first call's answer; jobs delegated in the context run within an activation; a job
  cut off at an activation's end re-runs in the next.
- Under `crashEveryAwait`, every extern call's effect key equals its key in the uncrashed run.
- Two programs declaring one extern key with different types activate in one store, each with its own binding.
- A built module deploys into `createRuntime`, activates, and its snapshot reads back under the same identity.
- A missing watched instance that is no child is a refusal; `inspect` shows no wait for a gone job loop.

## P4 · Interface export and bpms-app

`ista build --interface` (design.md §5) and `examples/bpms-app` on the new surface (design.md §9).
- The export of `examples/bpms-app/leave` validates against its format; its starts, externs, packages and the
  `app` constant are present; `request`'s reach includes `/lib/bpms/_store.findRows(…)`; `Balance`'s columns are in
  `types`.
- Each schema accepts what the matching encoder writes and refuses a wrong-typed field (a property test over
  generated values of the corpus' boundary types).
- The wiring's functions appear as start keys, and each locations entry points at its field's span.
- bpms-app has no `dev-main.ista` and no `_startKey` stand-in; a test type-checks it and drives a leave request
  through activations against a stub host to its end, in `verify`.

## P5 · FormBuilder

Optional fields, required on every type, no empty refusal, value with each `show`, generator fixes (design.md §8;
proposal §11).
- `required: false` on each field type gives `Field<T?>` and an unanswered field reads `none`; a required
  unanswered field shows "Required" and `validate` never returns `Err {}`.
- The generator refuses JSON its schema refuses, and writes imports that resolve under a mount.
- `serve`'s `show` carries the current value; clearing a number or date field makes it unanswered.

## P6 · Run budgets

Fuel and snapshot caps (design.md §6; proposal §9).
- An infinite loop under a fuel budget panics with the budget message at the same step every run and on retry; no
  commit happens.
- A property test: programs under budget behave identically with and without fuel.
- A snapshot over its cap panics the step that would commit it.
- Benchmarks show no measurable cost without a budget, and the cost with one is reported.
