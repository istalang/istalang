---
description: the agents herd started for task form-renderer and their verdicts — read for how the task ran
status: archived
applies_to: form-renderer
last_updated: 2026-12-12
tags: [herd, runs]
---

# form-renderer: runs

| run | target | role | cli | model | effort | name | session | at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1 | p1 | dev | claude |  |  | soda | 7e63019d-444b-4fe2-b49e-9c92e9bbb875 | 2026-12-12T18:31:55.259Z |
| r2 | p1 | reviewer | claude |  |  | nebo | 3cce9da5-726e-43d7-a409-cf7e3fa7bfda | 2026-12-12T18:45:18.540Z |
| r3 | p2 | dev | claude |  |  | buni | 3cde8f66-93ef-4e50-b490-0f1c0aa07427 | 2026-12-12T19:00:12.811Z |
| r4 | p2 | reviewer | claude |  |  | niva | 6c083c93-7213-4e4c-907f-44ab69746704 | 2026-12-12T19:21:26.948Z |
| r5 | p2 | qa | claude |  |  | zere | de4aba58-6faf-4197-b609-ae9f2e3ca699 | 2026-12-12T19:21:31.934Z |
| r6 | merge | reviewer | claude |  |  | lazu | 1ce18f92-c584-4e32-9ecc-3519a5226ff4 | 2026-12-12T20:46:26.148Z |

## Verdicts

| target | verdict | run | reason | at |
| --- | --- | --- | --- | --- |
| p1 | skip |  | qa: test/examples.test.ts already exercises every moved part (ista check/test, schema tsc, generator output, both demos) | 2026-12-12T18:45:21.793Z |
| p1 | changes | r2 |  | 2026-12-12T18:47:43.852Z |
| p1 | approve | r2 |  | 2026-12-12T18:51:32.389Z |
| p2 | changes | r4 |  | 2026-12-12T19:24:52.488Z |
| p2 | changes | r4 |  | 2026-12-12T19:24:58.587Z |
| p2 | approve | r4 |  | 2026-12-12T19:34:06.877Z |
| p2 | changes | r5 |  | 2026-12-12T19:38:03.416Z |
| p2 | approve | r5 |  | 2026-12-12T20:19:43.925Z |
| p2 | approve | r4 |  | 2026-12-12T20:36:35.974Z |
| p2 | approve | r5 |  | 2026-12-12T20:37:31.850Z |
| p2 | approve | r4 |  | 2026-12-12T20:42:10.620Z |
| p2 | approve | r5 |  | 2026-12-12T20:43:28.775Z |
| merge | changes | r6 |  | 2026-12-12T20:50:21.961Z |
| p2 | approve | r5 |  | 2026-12-12T21:09:43.502Z |
| p2 | approve | r4 |  | 2026-12-12T21:09:53.870Z |
| p2 | approve | r5 |  | 2026-12-12T21:10:40.142Z |
| p2 | approve | r4 |  | 2026-12-12T21:10:43.792Z |
| merge | approve | r6 |  | 2026-12-12T21:11:52.915Z |
