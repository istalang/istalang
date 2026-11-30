---
description: tracker triage of 2026-11-30 — which open rows are quick fixes, which grow the code, which matter most for the language, and which need a human decision; read before picking a batch of tracker rows to fix
owner: tech-lead
status: active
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

## Quick fixes (pass-2 confirmed easy, ≲ 50 lines each)

| Area | Rows |
| --- | --- |
| Checker diagnostics (one owner: B148 and B181 touch `equalUnion`) | B139, B143, B148, B162, B171, B176, B181, B216, B226 |
| Checker soundness | B53 (default on a `&` parameter) |
| Runtime and host | B80, B119, B120, Q63, Q68, Q71, Q72, Q75, Q76, Q162 |
| Editor and LSP | F15, B20, B23, B209, P12, P20, P31 |
| Toolchain, tests, benches | F2, F10, Q85, B27, B184, B219, P37 |
| Small perf | P27, P41, P43 |
| Code shape | Q84, Q124, Q125, Q128, Q130, Q153, Q159 |
| Docs | Q54 (whole `linker/` README), Q157 (redraw or delete the runtime map) |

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

F7 (compensation-only `onExit`), F31 (declaration-time field/getter clash), B228 (§11.3 vs §7.1 on
`let y = x`), B5 (own JSON reader or accept refusing duplicate keys), P11 (cancel, or gate a
deterministic recompute count).

## The rest

~100 MEDIUM rows: real, bounded refactors or fixes needing a design choice inside one layer. Pass-1
evidence and suggested fix for each are in `research-raw/pass1-*.md`; pass 2 did not re-check them.
