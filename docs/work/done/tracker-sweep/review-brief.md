---
description: brief each tracker-sweep-2 partition reviewer received — what to review and how to report
owner: tech-lead
status: archived
applies_to: docs/work/tracker.md
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [tracker, sweep, review]
---

# Tracker sweep partition review

Review one partition's commits, each fixing a row of `docs/work/tracker.md` (the row id ends each
commit subject; rows are in `git show main:docs/work/tracker.md`). The tech-lead (`rodo`) sent you
the commit range and a worktree holding it.

Review for correctness, and for engineering quality per `AGENTS.md` and clean-dev
(`~/.claude/skills/clean-dev/SKILL.md`) — DRY, double standards and cohesion first — whether each
commit really fixes its row, and whether its tests prove it.

Work read-only in the worktree (building `dist` and running individual test files is fine; never the
whole suite, never `npm install`).

Report each finding with file, line, severity (blocker / should-fix / nit) and a concrete failure or
reason. Write it to `/tmp/ts-review-<area>.md` and send it with
`hcom send @rodo --intent inform --file /tmp/ts-review-<area>.md`. Verdict on the first line:
`APPROVE` or `CHANGES`.
