---
description: the single owner map of kit-checker-gaps — every open language issue, its phase and the decision it waits on — read to find which phase owns an issue
status: active
last_updated: 2026-12-17
---
# Items

The one owner map: an item is in exactly one phase below, and plan.md defers to this file.
Sources: the kit report (kit B1, B2, D1, D2 and what their research found), `done/language-coverage/
spec-questions.md` (Q…), `tracker.md` § Behaviour (B…). Triage on main f768a0405:
`research/triage-*.md`; repro programs in `research/repros/<dir>/main.ista` (dirs named by item).
`D<n>` = a decision in `spec-decisions.md`; a phase forks only once every D it lists is recorded
there as decided. Each phase deletes the tracker rows and spec questions it closes.

## Wave 1 — independent subsystems

- **p1a Escape words** (D22): W1 (kit B1), W2 (`any(Trait)` holds a closure), W3 + Qp3c-1 (an `esc`
  parameter of a function value or a requirement: invocation arguments carry their passing, read by
  `keepsParameter` (design.md § Escape words); 5183 false warning),
  W4 (refactor).
- **p1b Constants and field defaults:** C1 (kit B2, §5.1 decided), C2, C3, C4 (refactor); B99;
  B650. (B100, B101 moved to p2d: one field read without the rest, research/b100-b101-field-reads.md.)
- **p1c Overloads and misfits:** I1, I2 (§8.1 rule 3 decided), I3, I5 (kit D1, 5507); B227, B239.
- **p1d Any types and traits** (waits for the implements-clause task, human 2026-12-17: no trait-
  conformance work before it finishes): A1 (kit D2); B232; B156; B261; B189, B262 (fixed: regression
  cases); Qp4d-2 (a trait's getter requirement written twice: proposal 29's clash rule).
- **p1e Select and disposal** (D1, D2): Qp3e-1 + B651, Qp4a-1 + B900, B550, B800.
- **p1f Std checked as user code:** B113, B114, B267. A checker false positive found in std goes to
  the lead, who routes it to its owner phase.
- **p1g Codegen, definition and keys:** B400, B263, B142 (stable keys tie across segments).
- **p1h Spec statements** (D3): every line of `spec-decisions.md` § Close without change — Qp3a-1,
  Qp3d-1, Qp3f-1, Qp3i-1, 2, 3, 4, 5, 6, 8, 10, 12, 14 (trim, format), 16, 17 (D3), 18, 19
  (with its json message), 20, 21 (+ prelude-vs-spec test), 22, Qp2-1.
- **p1i Parser:** B217 (speculative type-argument parse).

**Gate:** wave-1 merge review over the merged wave-1 base before wave 2 forks; the lead writes
wave 2's `design.md` sections (below) and has them plan-reviewed in the same gap.

## Wave 2 — on the reviewed wave-1 base

- **p2a Lifetimes through joins and cycles** (D23, D24, D25): B202, B87, B258, Qp3c-2, Qp3c-3.
- **p2b Inference order and settling:** B106, B191, B905, B906, B907, B908, B260, B702; B200 (a
  lambda's mark from its body, B907's rule); p1c's lambda `Never`-result debt.
- **p2c Agreeing values and literals** (D16, D17, D18, D19): B235, B236, B238, B243, B450, B185,
  B208; B701 (D18's tuple join).
- **p2d Type match and conditions** (D14, D15, D20, D21): B139, B170, B176, B242, B257, B700,
  B902, B600, B259, Qp4d-1; B100 + B101 (a field of a layout typed alone: dereference and struct
  patterns, research/b100-b101-field-reads.md).
- **p2e Marks and kinds** (D27, D28; B145 after implements-clause, whose §8.5 implication edge it
  reads): B145, B196, B804.
- **p2f Visible copies** (D26, D30): B500, B901, B903, B268; Qk-1 (conversions and equality).
- **p2g Crash-mode re-runs:** B301, B805, B803; p1e's remote-follower debt (B805's follower
  protocol).
- **p2h Async traces** (D4): Qp3g-1 (+ F35); p1e's `handedTo` debt (a wait site named through
  debug information).
- **p2i Std modules** (D6–D13): Qp3i-7, 9, 11, 13, 14 (`from`), 15, `time` subtraction, Float
  `-0.0`, B850, B851.
- **p2j Taking a Result's value** (D5, D31, D32): Qp6-1 + Q141.

**Gate:** merge review over the merged wave-2 base before p3.

## Wave 3

- **p3 Kind slot rename and docs** (D29): B245 (the `Fn` slot and its code names, a sweep run alone
  after every behaviour phase merged), B14 (spec and guide fences check clean), `architecture.md` and
  `docs/reuse` reconciled, `done/language-coverage/spec-questions.md` emptied.

## Not language — left in the tracker

Editor/LSP: B19, B26, B904. Tooling/package: B7, B269, B300 (formatter). Test infra / perf: B30,
B71, B264. Proposed to the human as a separate task.

## Released to main

- p1a (19daef939), p1c (5d5dd117c), p1b (ee05e0330), p1e (9b2ccdf16); p1f, p1g, p1h, p1i and p1b's revisions fix (d2669bae6).
