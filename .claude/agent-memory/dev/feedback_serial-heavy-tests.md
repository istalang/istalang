---
name: serial-heavy-tests
description: parallel phases must never run heavy test suites concurrently; devs run targeted files, heavy runs go through one lock
metadata:
  type: feedback
---

Heavy test runs (verify, quick/full suite, sweeps, whole-repo typecheck) never run concurrently across
a task's phases. Devs run only the test files their change touches; the lead runs the full verify at
merge; an examiner's unavoidable heavy run waits on `lockf -k /tmp/istalang-<task>-heavy.lock <cmd>`.

**Why:** 2026-12-13, visible-copies with 8 phases in parallel: load average hit ~84 and the machine
crawled. The user: "make sure tests are not run by multiple phases concurrently, especially the full suite".

**How to apply:** still, each phase's QA runs the full suite once on the final head, under the lock, and never again for that phase (a failure is rechecked with its failing files only; the lead too runs the full verify once, at the end) — targeted-only examiners let p4c merge 6 broken files. Put the rule and the lock line in every brief when phases run in parallel; the lead's
own verify uses the same lock. Related: [[lead-runs-verify]], [[test-iteration]].
