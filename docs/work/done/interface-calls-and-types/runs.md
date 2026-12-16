---
description: the agents herd started for task interface-calls-and-types and their verdicts — read for how the task ran
status: archived
applies_to: interface-calls-and-types
last_updated: 2026-12-16
tags: [herd, runs]
---

# interface-calls-and-types: runs

| run | target | role | cli | model | effort | name | session | at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1 | p1 | dev | claude |  |  | vusime | 166c3f3f-7cfd-4d10-ae0e-42bb85140a37 | 2026-12-16T15:00:34.500Z |
| r2 | p2 | dev | claude |  |  | lokova | 207dc50c-c451-4696-b4f2-1bdfc8a9830b | 2026-12-16T15:00:41.259Z |
| r3 | p2 | reviewer | claude |  |  | rude | af40360d-dde0-4432-be33-a5a34b5b875f | 2026-12-16T15:17:52.606Z |
| r4 | p2 | qa | claude |  |  | fona | ff44f407-69fa-4ce7-8428-f1cc6df37166 | 2026-12-16T15:18:11.254Z |
| r5 | p1 | reviewer | claude |  |  | rezo | c62c1e46-efa5-4cb1-ab12-20149c9acdbd | 2026-12-16T15:26:41.002Z |
| r6 | p1 | qa | claude |  |  | pile | 6f1954d9-f197-429d-a879-fc4cf09e4981 | 2026-12-16T15:27:02.625Z |
| r7 | merge | reviewer | claude |  |  | duvule | 40b6c7d2-d220-4be0-a9e1-1343888d6341 | 2026-12-16T16:19:33.860Z |
| r8 | p1 | dev | claude |  |  | lizudo | d60be881-1d70-4477-ac6b-dcb688b4e42b | 2026-12-16T16:24:07.058Z |

## Verdicts

| target | verdict | run | reason | at |
| --- | --- | --- | --- | --- |
| p2 | approve | r4 |  | 2026-12-16T15:21:23.566Z |
| p2 | approve | r3 |  | 2026-12-16T15:21:28.017Z |
| p2 | approve | r3 |  | 2026-12-16T15:27:07.674Z |
| p1 | changes | r5 |  | 2026-12-16T15:32:12.213Z |
| p2 | approve | r4 |  | 2026-12-16T15:37:48.765Z |
| p1 | changes | r6 |  | 2026-12-16T15:44:43.951Z |
| p1 | approve | r6 |  | 2026-12-16T16:09:19.194Z |
| p1 | changes | r5 |  | 2026-12-16T16:09:28.536Z |
| p1 | approve | r5 |  | 2026-12-16T16:12:47.153Z |
| p1 | approve | r6 |  | 2026-12-16T16:17:30.887Z |
| p1 | skip |  | only QA's added calls.test.ts cases since rezo's approve; tests-only, QA approved them | 2026-12-16T16:19:03.120Z |
| merge | changes | r7 |  | 2026-12-16T16:23:33.557Z |
| p1 | skip |  | reopen fixes the merge review asked for; the merge reviewer (r7) re-examines them on the merged branch | 2026-12-16T16:40:51.873Z |
| p1 | approve | r5 |  | 2026-12-16T16:40:54.227Z |
| merge | changes | r7 |  | 2026-12-16T16:41:00.555Z |
| merge | approve | r7 |  | 2026-12-16T16:42:31.632Z |
| merge | approve | r7 |  | 2026-12-16T16:43:00.917Z |
| p1 | approve | r6 |  | 2026-12-16T16:45:36.012Z |
| merge | skip |  | since duvule's approve: main merged in (sibling tasks, each reviewed) and two test snippets import keyOf/delegate by name for main's run-path rule | 2026-12-16T17:22:06.113Z |
