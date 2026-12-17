---
description: the agents herd started for task start-keys and their verdicts — read for how the task ran
status: archived
applies_to: start-keys
last_updated: 2026-12-16
tags: [herd, runs]
---

# start-keys: runs

| run | target | role | cli | model | effort | name | session | at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1 | plan | reviewer | claude |  |  | rime | 467cfa3b-a2ad-4d1a-a3d6-cceaa527a8b7 | 2026-12-16T18:07:49.320Z |
| r2 | p1 | dev | claude |  |  | garu | e654985c-d08b-4581-b212-f56aed6810be | 2026-12-16T18:25:07.378Z |
| r3 | p1 | reviewer | claude |  |  | nazi | 785eeb46-222d-434e-bafe-52018a14eadd | 2026-12-16T19:21:26.118Z |
| r4 | p1 | qa | claude |  |  | peli | 885a80b4-1a4d-471d-b11b-72812123e3f2 | 2026-12-16T19:21:31.778Z |

## Verdicts

| target | verdict | run | reason | at |
| --- | --- | --- | --- | --- |
| plan | changes | r1 |  | 2026-12-16T18:10:55.378Z |
| plan | skip |  | every finding of r1 adopted in design.md/plan.md (commits 207410112, 1ed92808c); human approved the revised plan | 2026-12-16T18:24:51.743Z |
| p1 | changes | r3 |  | 2026-12-16T19:25:44.419Z |
| p1 | approve | r3 |  | 2026-12-16T19:36:37.588Z |
| p1 | approve | r4 |  | 2026-12-16T19:38:04.197Z |
| p1 | approve | r3 |  | 2026-12-16T19:39:34.827Z |
| p1 | approve | r4 |  | 2026-12-16T19:40:41.456Z |
| p1 | approve | r4 |  | 2026-12-16T19:40:48.068Z |
| p1 | skip |  | changes since the approves: merge of main (conflicts in spec §17.3, lowering-order test, constant-export banner, resolved by keeping both sides) and the human-decided keyOf alias rule in spec; full verify green on fc1540ce8 | 2026-12-16T20:04:29.084Z |
| merge | skip |  | one phase; its review saw the task's whole diff; the only later change is main merged in with both sides kept, verify green | 2026-12-16T20:04:43.351Z |
