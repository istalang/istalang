---
description: plan of drop-start-calls — the interface drops each start's `calls`; a start may call any host extern the program holds, listed once as `externs`
status: active
last_updated: 2026-12-16
---
# drop-start-calls

Design: `design.md`. Decided by muki (ista-design-muki), the end user, the human deferring:
install-time approval is per app, so the held externs suffice; bundling and mocking bind every
extern anyway; render code calling no extern is enforced by marks and the browser refusing stubs.
Supersedes proposal 28 item 5 (`docs/proposals/done/28-expressive-trees.md`).

**Process.** One phase, built in the lead's session (a deletion; no fork needed for context), in
the task's worktree. One cold review. QA skipped: the change removes a field and an analysis, no
behaviour is added, and `src/cli/program-interface.test.ts` covers the interface's shape. The
merge review is skipped: the one phase review sees the whole merged diff.

## P1 · Drop per-start calls

Scope: `design.md`. Delete the per-start called-set analysis, its interface field, its tests and
sweep row, and the Definition's `invoked` extern-parameter flag; keep the program's held host
externs (`externs`); update spec §17.3, `docs/arch`, `docs/reuse`.

Criteria:
- The interface format's `start` has no `calls`; `externs` lists every host extern the module
  holds, once.
- `definition/analysis/reach/calls.ts`, `disposers.ts`, `calls.test.ts`, `calls-runs.test.ts` and
  `test/sweep/checks/calls.ts` are gone; nothing reads `invoked`, which the extern-parameter schema
  no longer has.
- knip clean (no export or file left used only by the deleted code); net lines fall.
- Spec §17.3 says a start may call any host extern the program holds and lists no per-start set;
  no doc in `docs/arch`, `docs/reuse` or `docs/spec` names `calls.ts`, `calledHostExterns` or
  `invoked`.
- `npm run verify` green.
