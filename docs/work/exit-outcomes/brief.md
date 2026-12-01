---
description: implementer brief for F7 exit outcomes — the std `guarded` combinator the human chose; read before implementing or reviewing it
owner: tech-lead
status: active
applies_to: src/stdlib
last_verified: 2026-12-01
last_updated: 2026-12-01
tags: [exit-outcomes, F7, brief]
---

# F7: `guarded` — implementer brief

Why: cleanup that needs to know how its work ended (a value, an `Err` inside it, or cancellation)
today needs a hand-written flag (§16 `reserveAndShip`). The human chose Option B of `design.md`: a
std combinator, explicit, built only on constructs the language already has — no compiler, checker,
lowering or runtime change. Evidence: `research-raw/report-internals.md`, `research-raw/report-peers.md`.

## Scope

- A prelude enum for the outcome (`Ended<T>`: `Returned(value: T)` | `Disposed`, or a better name you
  can defend), and `guarded`: runs the work, then calls the cleanup with how it ended, and gives the
  work's value. Shape it as the language's idioms want (trailing lambdas §6.5, marks/kinds §9), for
  async work at least; a sync overload only if it falls out for free. Cancellation is detected with
  the combinator's own `disposing()` in a `select` (§16 graceful disposal).
- Decide and document the order of the cleanup relative to the work's own cleanups, and what happens
  when the guarded call is disposed before the work started/finished.
- Tests (`.ista` suites, std tests) for: a value, an `Err` value, cancellation at an await, and
  termination if reachable; the cleanup runs exactly once in each.
- Spec: §16 (beside `onExit`, replacing the `reserveAndShip` flag example if `guarded` reads better)
  and §19 prelude/lifetimes listing. docs/reuse stdlib line.
- If it can't be done without a compiler/runtime change, stop and report what blocks it (don't add one).

Rules: same as `docs/work/tracker-triage/quick-fix-brief.md` (worktree, tests, gates, commits), with
integration branch `exit-outcomes` instead of `quick-fixes`. Report to `rodo`; a cold reviewer follows.
