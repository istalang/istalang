---
description: tracker triage of 2026-11-30 — which open rows are quick fixes, which grow the code, which matter most for the language, and which need a human decision; read before picking a batch of tracker rows to fix
owner: tech-lead
status: archived
applies_to: docs/work/tracker.md
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [tracker, triage]
---

# Tracker triage (2026-11-30)

Pass 1: six scouts classified all 221 rows (`research-raw/pass1-*.md`, brief `pass1-brief.md`).
Pass 2: eight verifiers tried to refute every STALE and EASY verdict (`research-raw/pass2-*.md`,
brief `pass2-brief.md`). Applied to the tracker: 33 rows cancelled (pass-2-confirmed stale, or a
verifier's "close"/"fold into" — P13→P41, Q80→Q61, P26→P1), 7 rewritten to what still holds (F7, F24,
F31, P1, P6, P17, Q73), 3 filed from the verifiers' findings (B226–B228), and the Size column set from
pass 2. 191 rows remain.

## Quick fixes — done 2026-11-30

Seven agents fixed them on `quick-fixes` (brief `quick-fix-brief.md`), each batch reviewed by its own
cold reviewer (`review-brief.md`) and re-reviewed after fixes; full verify green, merged at
`44423b2b2`. 40 rows closed, P20 cancelled. Left open: B139 and B176 (rewritten: design needed),
Q63 (the `'heap'` class's new name), F2 (export reverted: the human keeps `_cursor` private),
P37 and Q153 (rewritten to their remainders). Findings filed as P65, Q167–Q171, B229–B232.

## Most important for the language (still open)

- Crash or wrong result: B192 (checker crash on `keyof(S & T)` field loop), B172 (miscompile: wrong
  runtime branch), B122 (`match` on a held member gives the wrong case), P64 (`match` over an N-variant
  enum checks in ~n³: 20 s at 100 variants).
- Unsound lifetimes: B86, B87, B102, B202 (with B201, same rule).
- Feature gap: F3 (proposal 12, variadic tuples).

## Will grow the code (> ~150 net lines)

F3 (+1500, proposal 12), F4, F27 (+400), F8, P10 (+300), P44, P49 (+250), B99, F5, P38, Q53 (+200),
B5, B185 (+150), P2 (writes through a container element copy it out and back; quadratic grouping).

## Needs a human decision

Decided 2026-11-30: Q63 (`inPlace`), B231 (keep 5100; plus rule 5144, a type parameter named nowhere but its own declaration), F31 (report where declared), B228 (an un-annotated `let` starts as read; `=` widens), B5 (refuse duplicate keys), P11 (cancelled); all merged. Open: F7 (library `compensate` with `done()`, or a cancel-only `onExit` needing compiler and runtime work).

## The rest

~100 MEDIUM rows: real, bounded refactors or fixes needing a design choice inside one layer. Pass-1
evidence and suggested fix for each are in `research-raw/pass1-*.md`; pass 2 did not re-check them.
