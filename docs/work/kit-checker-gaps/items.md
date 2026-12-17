---
description: inventory of every open language issue kit-checker-gaps closes — each item's source, status on main, phase and decision — read to find which phase owns an issue
status: active
last_updated: 2026-12-17
---
# Items

Sources: the kit report (B1, B2, D1, D2 and the bugs their research found), `done/language-coverage/
spec-questions.md` (Q…), `tracker.md` § Behaviour (B…). Triage on main f768a0405:
`research/triage-*.md` (repros under the scratchpad's `tb/`, re-made from the triage text when gone).
`D<n>` = a decision in `spec-decisions.md`. Each phase deletes the tracker rows it closes.

## Wave 1 — independent subsystems

- **p1a Escape words:** W1 (kit B1), W2 (`any(Trait)` holds a closure), W3 (`esc` parameter of a
  function argument) + Qp3c-1 (a requirement's `esc` parameter: the same rule, `unseenGiven`; 5183
  false warning), W4 (refactor).
- **p1b Constants and field defaults:** C1 (kit B2, §5.1 approved), C2 (5606 on variant defaults),
  C3 (sync witness of an async requirement), C4 (refactor); B99, B100, B101 (field defaults 5112);
  B650 (two 5607 on one span; `callsMadeWith` seam, with C2).
- **p1c Overloads and misfits:** I1, I2 (§8.1 rule 3 approved), I3, I5 (kit D1, 5507); B227, B239
  (arity / lone-candidate errors); B176 ("Expected Never").
- **p1d Any types and traits:** A1 (kit D2); B232 (imported trait, no 5141); B156 (witness retry at
  the host site); B261; B262 (fixed: regression case only); B189 (fixed: regression case only).
- **p1e Select and disposal:** Qp3e-1 + B651 (losing take), Qp4a-1 + B900 (winner's call
  argument), B550 (panic names no `onAwait`), B800.
- **p1f Std checked as user code:** B113 (std bodies unchecked, `compile.ts`), B114, B267 (429
  errors inside `src/stdlib`). Fixes std code; a checker false positive found here goes to the lead,
  who routes it to the owning phase.
- **p1g Codegen and definition:** B400 (V8 `is_int26` crash), B263 (entry vs instance validation).
- **p1h Spec statements:** every "close without change" item in `spec-decisions.md` (spec text and a
  conformance case where none pins it): Qp3i-4, 6, 8, 12, 16, 17, 18, 20, 22, Qp2-1, Qp3a-1, Qp3d-1,
  Qp4d-2, Qp3i-21 (+ a prelude-vs-spec test).

## Wave 2 — on wave 1's merged base

- **p2a Lifetimes through joins and cycles** (needs p1a): B202, B87 (one "may give back" fact through
  joins, fields, parameters), B258, Qp3c-2 (`WeakRef.deref()` and the cycle rule), Qp3c-3 (what a
  future holds: one general rule).
- **p2b Inference order and settling** (needs p1c): B106, B191, B905, B906, B908 (one "settle now"
  for a local), B260, B907, B702.
- **p2c Agreeing values and literals** (needs p1c): B235, B236, B238, B243, B450, B185, B208.
- **p2d Type match and conditions** (needs p1d): B139, B170, B242, B257, B700, B701, B902, B600,
  B259, Qp4d-1, Qp3f-1.
- **p2e Marks and kinds** (needs p1b): B145, B196, B200, B245, B804.
- **p2f Visible copies** (needs p1b): B500, B901, B903, B268.
- **p2g Crash-mode re-runs** (needs p1e): B301, B805, B803.
- **p2h Async traces** (needs p1e): Qp3g-1 (+ F35).
- **p2i Std modules** (needs p1f): time (Qp3i-9, 10, 11, 15, subtraction), strings and regex
  (Qp3i-13, 14, `Array.indexOf` from), JSON (B850, B851, Qp3i-19), NaN, equality and array contracts
  (Qp3i-1, 2, 3, 5, 7), Float `-0.0` text.
- **p2j Taking a `Result`'s value** (needs p1f, p1c): Qp6-1 + Q141 (`!`).

## Wave 3

- **p3 Spec fences and docs** (needs every phase): B14 (spec and guide fences check clean),
  `architecture.md` / `docs/reuse` reconciled, `spec-questions.md` emptied.

## Not language — left in the tracker

Editor/LSP: B19, B26, B904. Tooling/package: B7, B269, B300 (formatter). Test infra / perf: B30,
B71, B264. Proposed as a separate task if wanted.
