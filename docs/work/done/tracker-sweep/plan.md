---
description: second tracker sweep (2026-12-06) — six parallel partitions closing the small rows and the crash/unsound rows of docs/work/tracker.md; read before working on any row listed here
owner: tech-lead
status: archived
applies_to: docs/work/tracker.md
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [tracker, sweep, debt]
---

# Tracker sweep 2

Goal: keep shrinking `tracker.md` (172 rows). The first sweep (`done/tracker-triage/`) closed the
stale rows and ~40 quick fixes; this one takes the remaining easy/small rows and the "most important
for the language" rows (crash, miscompile, unsound lifetimes).

**Process.** Six cold `expert` agents, each in its own worktree on `ts-<area>`, fast-forwarding the
integration branch `tracker-sweep` (brief: `brief.md`). Partitions follow code areas, so they share
no files. Every partition gets its own cold reviewer when it finishes; `lifetimes` and `correctness`
also get QA (behavioural, medium rows). The tech-lead runs `npm run verify` once all have merged,
then one cold merge review of `tracker-sweep` against `main`. Why parallel: the rows are independent
fixes in disjoint folders; rows that turn out to need a spec decision are skipped and brought to the
human in text, never decided by an agent.

## Partitions

| Partition | Rows | Area |
| --- | --- | --- |
| `editor` | F9 F14 F24 P14 P15 P16 P46 Q33 Q167 Q168 | completion, navigation, language service |
| `types` | F18 F22 F29 Q144 Q149 B100 B101 B110 B166 B230 B237 B243 | checker types, patterns, narrowing, fields |
| `calls` | B10 B107 B178 B180 B182 B183 P34 Q58 Q173 Q175 Q177 Q178 | overloads, inference, disposal, diagnostics |
| `runtime` | B83 B229 B240 P17 P30 Q55 Q73 Q169 Q171 | runtime, lowering, parser, CLI, docs |
| `lifetimes` | B86 B87 B102 B103 B201 B202 | static lifetimes, expansion |
| `correctness` | B122 B172 B192 P64 | type tests, field loops, exhaustiveness |

Left out: F2 (human keeps `_cursor` private), Q52/P33/P66/B71/Q131/B208 (dependency open), Q69
(20 file splits, not easy), B242 (spec decision pending), every big and medium row not named above.

## Acceptance

- Per row: a test red before the fix and green after (bugs), or a measured gain (P rows), or the row
  shown stale with evidence. A row needing a spec decision or growing past ~80 lines (small rows) is
  skipped with its reason.
- Each partition's reviewer approves; `lifetimes` and `correctness` QA pass.
- `npm run verify` green on `tracker-sweep`; merge review approved; fixed rows removed from the
  tracker, findings filed.
