---
name: lead-runs-verify
description: implementers run only the quick suite; the tech-lead runs the full verify after each phase lands and sends failures back
metadata:
  type: feedback
---

Phase implementers and their examiners (pana forks included) run only `npm test` (the quick
suite), never `npm run verify`. When a phase reports finished with every QA/review issue fixed, the
tech-lead runs `npm run verify` on that phase's branch: clean → integrate and start the next phases;
failures → send them to that phase's implementer, who fixes them and passes its QA and reviewer
again, telling them what the issue was.

**Why:** the user, 2026-11-21 and again 2026-11-22, during proposal 21's phases — the full verify per implementer is
slow and duplicated.

**How to apply:** say it in every implementer brief; after each phase report, run verify before
forking the next wave. Start the merge review only once the last phase's verify is green (exit-outcomes 2026-12-03: a
merge review started beside a running verify reviewed a red branch). Related: [[test-iteration]], [[coordination]].

**Scope it to what changed:** the full verify exists for the toolchain (`src/`). When a phase
touches no toolchain code (examples, docs, tests of examples), run only lint, typecheck, knip and
the affected tests (the user, 2026-12-12: "the full test suite is for the compiler, you haven't
edited it"). But a changed dependency graph, such as a new workspace hoisting packages, can break
toolchain tests too: form-renderer's hoisted `buffer`/`util` broke `browser-bundle.test.ts`,
unnoticed until a later full run. Run the full suite once before `task done`.
