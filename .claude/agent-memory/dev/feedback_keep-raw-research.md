---
name: keep-raw-research
description: save every planning research agent's full brief and report under docs/work/<feature>/research-raw/ so phase implementers can read them
metadata:
  type: feedback
---

Save the full output of every research agent used during planning in
`docs/work/<feature>/research-raw/`, one file per agent, with its brief and its unedited report. Give each
file front-matter naming the rules or areas it covers and the commit it probed. `research.md` stays the
digest and points to that folder.

**Why:** 2026-11-20, proposal 6 planning. The human asked for this so that later phase implementers
get the scouts' evidence, not only the tech-lead's summary.

**How to apply:** at the end of the research step, before the plan goes for approval. Async agents'
reports are in the session transcript's `<task-notification>` `<result>` blocks. Related:
[[self-contained-docs]], [[reuse-docs]].
