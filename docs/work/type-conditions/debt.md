---
description: type-conditions debt pass — the feature's open tracker rows split into forks d1–d3, with examiners; read before working on or reviewing a debt fork
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [type-conditions, debt, tracker]
---

# Debt pass (after the cleanup pass)

Every open `docs/work/tracker.md` row this feature filed is fixed here, not carried to main. Each row is re-checked against
the code first (the cleanup pass may have moved or fixed it); a fixed row is deleted from the tracker in the fork's commit.

| Fork | Rows | Kind | Examiners |
| --- | --- | --- | --- |
| d1 | Q206, B243, Q212, Q204, Q182, P67; P66 only if profiling shows it | crashes, stale state, performance, normal form | reviewer, qa |
| d2 | Q179, Q193, Q195, Q196, Q209, B246 | checker structure and wording | reviewer |
| d3 | Q200, Q199, Q211, B255 | lowering, formatter, hints | reviewer, qa |

- A bug fix goes test-first (red, then green). Structure and behaviour go in separate commits.
- A row whose fix needs a spec or proposal decision is not guessed: the fork reports it to the lead, who takes it to the
  human.
- Examiners are cold `reviewer`/`qa` agents, briefed with facts only. The lead runs `npm run verify` after each fork lands.
