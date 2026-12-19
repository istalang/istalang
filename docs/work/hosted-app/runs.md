---
description: the agents herd started for task hosted-app and their verdicts — read for how the task ran
status: archived
applies_to: hosted-app
last_updated: 2026-12-19
tags: [herd, runs]
---

# hosted-app: runs

| run | target | role | cli | model | effort | name | session | at |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1 | plan | reviewer | claude |  |  | davi | 4122846e-f40d-4ef4-8275-0f48cab125fd | 2026-12-18T13:55:39.812Z |
| r2 | p1 | dev | claude |  |  | rilu | 54923481-8843-4361-aa9a-c535d78a07f4 | 2026-12-18T14:25:38.207Z |
| r3 | p1 | reviewer | claude |  |  | vikuma | 6f7c0076-ad20-4709-9142-b5c3902e843c | 2026-12-18T14:50:50.667Z |
| r4 | p2 | dev | claude |  |  | levila | 833f3dfd-321a-43ab-b3b2-4d893712e23a | 2026-12-18T15:14:13.444Z |
| r5 | p2 | reviewer | claude |  |  | nafe | 946c99e3-1c58-42d0-ac63-9845d11dd3f3 | 2026-12-18T15:44:53.768Z |
| r6 | p3a | dev | claude |  |  | fuva | 4e58f196-c142-4ba1-b3df-45e158644702 | 2026-12-18T16:04:51.961Z |
| r7 | p3b | dev | claude |  |  | vunufo | 6dbc5d2d-22fa-4456-be8a-25094e0c2d3e | 2026-12-18T16:05:09.922Z |
| r8 | p3b | reviewer | claude |  |  | nivote | d627ec91-94aa-4d0a-a031-fa0731402e98 | 2026-12-18T16:26:26.798Z |
| r9 | p3a | reviewer | claude |  |  | nelezo | e8cd026f-7641-46b1-8a63-f26f891706f4 | 2026-12-18T16:32:55.475Z |
| r10 | p3b | qa | claude |  |  | rukeva | d30bdbfb-72ff-4d7f-a424-42106b0bde4c | 2026-12-18T16:41:39.081Z |
| r11 | p3a | qa | claude |  |  | mefazo | 1e12951b-edfa-4b08-b61c-9c82d63595e1 | 2026-12-18T16:42:04.022Z |
| r12 | p4 | dev | claude |  |  | megove | a844b420-ee74-4fb6-9217-b84c3d21462a | 2026-12-18T17:54:57.630Z |
| r13 | p4 | reviewer | claude |  |  | tuvelo | e39fed77-3205-480b-9239-8c4419e9febc | 2026-12-18T18:39:36.093Z |
| r14 | merge | reviewer | claude |  |  | zetume | b6064d51-f1ec-4ffe-b240-a69dc6b7e1b2 | 2026-12-18T19:12:44.088Z |
| r15 | p5 | dev | claude |  |  | lune | 2dc90420-5db1-4494-9d82-8b98fe97c500 | 2026-12-18T21:26:31.998Z |
| r16 | p5 | reviewer | claude |  |  | ruva | 49d94e4f-aae5-4ce7-acb0-3180cd96b4ad | 2026-12-18T22:39:01.138Z |
| r17 | p5 | qa | claude |  |  | five | f27b8bf0-1461-43eb-b4eb-e17486e6364b | 2026-12-18T23:01:11.077Z |
| r18 | merge | reviewer | claude |  |  | seni | 74417148-8429-4079-a070-3f131fbb90d9 | 2026-12-18T23:25:10.434Z |
| r19 | p5 | dev | claude |  |  | rezefo | 602f6045-d12f-43af-bea6-af950e11ae0e | 2026-12-18T23:29:51.745Z |
| r20 | p5 | dev | claude |  |  | tame | 08aad952-6c17-461d-ac3d-b4a433341642 | 2026-12-19T00:29:37.840Z |

## Verdicts

| target | verdict | run | reason | at |
| --- | --- | --- | --- | --- |
| plan | changes | r1 |  | 2026-12-18T13:58:59.815Z |
| plan | approve | r1 |  | 2026-12-18T14:19:23.340Z |
| p1 | skip |  | qa skipped by plan: FormBuilder's own tests pin P1 (src/sample.slow.test.ts, src/styling.test.ts, generate.slow.test.ts, test/examples.slow.test.ts, release-forms sweep), all run green; hosting conventions pinned by examples/hosting.slow.test.ts | 2026-12-18T14:50:54.693Z |
| p1 | changes | r3 |  | 2026-12-18T14:53:18.768Z |
| p1 | approve | r3 |  | 2026-12-18T14:55:51.548Z |
| p2 | skip |  | plan § P2: QA skipped, the scenario's transcript test pins the behaviour of everything ported | 2026-12-18T15:45:02.895Z |
| p2 | changes | r5 |  | 2026-12-18T15:47:52.864Z |
| p2 | approve | r5 |  | 2026-12-18T15:53:39.158Z |
| p2 | skip |  | only agent-memory notes committed after nafe's approve; no code changed | 2026-12-18T16:04:18.374Z |
| p3b | changes | r8 |  | 2026-12-18T16:30:01.073Z |
| p3a | changes | r9 |  | 2026-12-18T16:35:10.242Z |
| p3a | changes | r9 |  | 2026-12-18T16:35:18.062Z |
| p3b | approve | r8 |  | 2026-12-18T16:41:16.032Z |
| p3a | approve | r9 |  | 2026-12-18T16:41:20.726Z |
| p3b | approve | r10 |  | 2026-12-18T16:47:38.178Z |
| p3b | approve | r8 |  | 2026-12-18T16:49:16.508Z |
| p3a | approve | r11 |  | 2026-12-18T16:50:57.340Z |
| p3a | changes | r9 |  | 2026-12-18T16:52:05.873Z |
| p3a | approve | r9 |  | 2026-12-18T16:56:08.205Z |
| p3a | approve | r11 |  | 2026-12-18T17:03:24.582Z |
| p3b | skip |  | QA's approve went stale only on its own added tests, which the reviewer then approved at 897e8b7e9 | 2026-12-18T17:05:59.946Z |
| p3b | skip |  | only the merge resolution with P3a changed since; vunufo ran the targeted checks green and the merge review covers it | 2026-12-18T17:10:19.049Z |
| p4 | skip |  | QA skipped per plan § P4: the scenario transcript and the page tests pin behaviour, and the lead reruns the browser story | 2026-12-18T18:37:20.137Z |
| p4 | changes | r13 |  | 2026-12-18T18:42:36.219Z |
| p4 | approve | r13 |  | 2026-12-18T18:53:32.340Z |
| p4 | approve | r13 |  | 2026-12-18T19:12:13.732Z |
| merge | changes | r14 |  | 2026-12-18T19:16:34.474Z |
| merge | skip |  | human: merge as is; the review's findings are dropped because the architecture changes next | 2026-12-18T19:20:10.902Z |
| p5 | changes | r16 |  | 2026-12-18T22:42:59.177Z |
| p5 | approve | r16 |  | 2026-12-18T22:58:48.296Z |
| p5 | changes | r17 |  | 2026-12-18T23:06:14.378Z |
| p5 | changes | r17 |  | 2026-12-18T23:06:21.200Z |
| p5 | approve | r17 |  | 2026-12-18T23:10:11.660Z |
| p5 | approve | r16 |  | 2026-12-18T23:10:58.317Z |
| p5 | approve | r16 |  | 2026-12-18T23:14:32.639Z |
| p5 | approve | r17 |  | 2026-12-18T23:24:21.606Z |
| merge | changes | r18 |  | 2026-12-18T23:29:04.466Z |
| p5 | changes | r16 |  | 2026-12-18T23:55:25.097Z |
| p5 | approve | r17 |  | 2026-12-18T23:57:18.932Z |
| p5 | changes | r16 |  | 2026-12-19T00:18:03.254Z |
| p5 | approve | r16 |  | 2026-12-19T00:24:45.205Z |
| p5 | approve | r17 |  | 2026-12-19T00:26:02.422Z |
| merge | skip | r14 | P4-era merge review, settled by skip; superseded by r18 (seni) | 2026-12-19T00:26:57.578Z |
| merge | changes | r18 |  | 2026-12-19T00:29:08.825Z |
| p5 | approve | r16 |  | 2026-12-19T00:44:01.646Z |
| p5 | approve | r16 |  | 2026-12-19T00:44:32.145Z |
| p5 | approve | r17 |  | 2026-12-19T00:46:54.462Z |
| merge | approve | r18 |  | 2026-12-19T00:48:03.557Z |
