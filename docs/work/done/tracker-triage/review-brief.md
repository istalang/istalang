---
description: brief each quick-fix batch reviewer of 2026-11-30 received — what to review and how to report
owner: tech-lead
status: archived
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, quick-fixes, review]
---

# Quick-fix batch review

Review one batch of commits that each fix a row of `docs/work/tracker.md` (the row id ends each
commit subject; the rows are in `git show main:docs/work/tracker.md`). The tech-lead (`rodo`) sent
you the commit range and a worktree holding it.

Review the range for correctness, and for engineering quality per `AGENTS.md` and clean-dev
(`~/.claude/skills/clean-dev/SKILL.md`), whether each commit really fixes its row, and whether its
tests prove it.

Work read-only in the worktree you were given (building `dist` and running individual test files
there is fine; never the whole suite, never `npm install`).

Report each finding with file, line, severity (blocker / should-fix / nit) and a concrete failure
or reason. Write the report to `/tmp/qf-review-<area>.md` and send it with
`hcom send @rodo --intent inform --file /tmp/qf-review-<area>.md`. Verdict on the first line:
`APPROVE` or `CHANGES`.
