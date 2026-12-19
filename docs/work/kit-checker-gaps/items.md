---
description: the single owner map of kit-checker-gaps — every open language issue, its phase and the decision it waits on — read to find which phase owns an issue
status: active
last_updated: 2026-12-17
---
# Items

The one owner map: an item is in exactly one phase below, and plan.md defers to this file.
Sources: the kit report (kit B1, B2, D1, D2 and what their research found), `done/language-coverage/
spec-questions.md` (Q…), `tracker.md` § Behaviour (B…). Triage on main f768a0405:
`research/triage-*.md`; repro programs in `research/repros/<dir>/main.ista` (wave 2 names each
item's dir).
`D<n>` = a decision in `spec-decisions.md`; a phase forks only once every D it lists is recorded
there as decided. Each phase deletes the tracker rows and spec questions it closes.

## Wave 1 — independent subsystems

- **p1a Escape words** (D22): W1 (kit B1), W2 (`any(Trait)` holds a closure), W3 + Qp3c-1 (an `esc`
  parameter of a function value or a requirement: invocation arguments carry their passing, read by
  `keepsParameter` (design/p1a-escape-words.md); 5183 false warning),
  W4 (refactor).
- **p1b Constants and field defaults:** C1 (kit B2, §5.1 decided), C2, C3, C4 (refactor); B99;
  B650. (B100, B101 moved to p2d: one field read without the rest, research/b100-b101-field-reads.md.)
- **p1c Overloads and misfits:** I1, I2 (§8.1 rule 3 decided), I3, I5 (kit D1, 5507); B227, B239.
- **p1d Any types and traits** (waits for the implements-clause task, human 2026-12-17: no trait-
  conformance work before it finishes): A1 (kit D2); B232; B156 (built as the lead's option A, 2026-12-17: closing an instance or an `any` value looks its witnesses up at `lookupSite`, which judges nothing, a codec trait met there by its codec alone; no fail-then-retry; `UseSite.toHost` renamed `codecsAlone`, the goal key keeping it); B261; B189, B262 (fixed: regression
  cases); Qp4d-2 (a trait's getter requirement written twice: proposal 29's clash rule); B145 (D27,
  design/p1d-any-types.md K1: proposal 29's §8.5 implication edge, moved from wave 2).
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

Each item's repro dir is in brackets (`research/repros/<dir>/`), or "case" where the phase writes
its case first. Debts are `debts.md` lines, paid by the phase named.

- **p2a Lifetimes through joins and cycles** (D23, D25): B202 [b202, b202b], B87 [b87, b87b], B258
  [b258…b258e], Qp3c-2 [case]. Debt: `argumentTaking` beside `Passing`, its direct `passing.esc`
  readers routed through it.
- **p2b Inference order and settling** (D28; owns `types/inference/settling/` and
  `wiring/body/scopes/`): B106 [b106, b106b, b106c], B191 [b191, b191b], B905 [b905], B906 [b906,
  b906b], B907 [b907], B908 [b908], B260 [b260, b260b, b260c], B702 [postponed-empty-literal], B200
  [b200, b200b], B196 [b196]. Debts: p1c lambda `Never` result [case], p1c defaulted-parameter
  5100 [case], p1b `x[k] = v` element typing [case], `writtenElementType` probe, p1b witnesses
  judged as called (with `callsChosenBy`'s `isFieldsFunction` exemption).
- **p2c Agreeing values and literals** (D16, D17, D18, D19): B235 [b235, b235b], B236 [b236,
  b236b], B238 [case, reachable once B236 checks], B243 [b243], B450 [invalid-invariant-widening],
  B185 [b185], B208 [b208, b208b], B701 [agreeing-tuples-with-none]. Debt: p1c `struct has no field`
  naming no struct [case].
- **p2d Type match and conditions** (D14, D15, D20, D21, D33): B100 [b100] + B101 [b101] first (T7),
  B139 [b139…b139d], B170 [b170, b170b], B176 [b176], B242 [b242, b242b], B257 [b257], B700
  [invalid-generic-alias-on-union], B902 [infer-beside-fixed-and], B600 [update-copy], Qp4d-1 [inf].
- **p2f Visible copies** (D26, D30): B500 [b500], B901 [b901], B903 [t-rest-clones], Qk-1 [case].
  Debt: `callValue.async` vs `isAsyncCall`.
- **p2g Crash-mode re-runs:** B301 [b301], B805 [b805], B803 [b803, r-context-after-panic]. Debts:
  p1e remote follower [case], `jsonOut`/`outcomeJson` policies.
- **p2h Async traces** (D4): Qp3g-1 [case] (+ F35), B268 [case]. Debt: p1e `handedTo`.
- **p2i Std modules** (D6–D13): Qp3i-7, 9, 11, 13, 14 (`from`), 15, `time` subtraction, Float
  `-0.0` [case each, a std test], B850 [b850], B851 [case: `json.test.ista`'s `failing` mark].
- **p2j Taking a Result's value** (D5, D31, D32; owns the checker input `isTestModule`): Qp6-1 [un]
  + Q141 [case], B804 [b804].
- **p2k Callee closure** (D24): B259 [b259, b259b], Qp3c-3 [case, D24: only with a program whose
  verdict changes].
- **p2l Ista-apps reports** (muki, 2026-12-18): I1 [i1], I2 [i2], I3 [i5]. Starts first when a slot
  frees.

**Gate:** merge review over the merged wave-2 base before p3.

## Wave 3

- **p3 Kind slot rename and docs** (D29): B245 (the `Fn` slot and its code names, a sweep run alone
  after every behaviour phase merged), B14 (spec and guide fences check clean), `architecture.md` and
  `docs/reuse` reconciled, `done/language-coverage/spec-questions.md` emptied, §8.2 says overlapping functions that are orphans (unowned trait, unowned types) witness nothing and so never overlap (p1d QA, `research/repros/b232`). Debt:
  `stdModuleSourcedAt`'s `realpathSync` past the `ProjectFiles` seam.

## Not language — left in the tracker

Editor/LSP: B19, B26, B904. Tooling/package: B7, B269, B300 (formatter). Test infra / perf: B30,
B71, B264. Proposed to the human as a separate task.

## Released to main

- p1a (19daef939), p1c (5d5dd117c), p1b (ee05e0330), p1e (9b2ccdf16); p1f, p1g, p1h, p1i and p1b's revisions fix (d2669bae6); wave-1 review fixes (p1a, p1c, p1g) with implements-clause merged (0e3e0c4f8).
- p1d, p2i, p2k, the revisions sweep fix (e038d61fb), the mapped-field rename fix (f86b5139f) and p2l's plan (91b473c16).
- p2b (d8c17581e), p2j with its release fixes (d7b9aa907).
- p2d and p2l with their release fixes (d21835c29).
- p2c (173004d7d).
- p2a, p2g, p2h, p2d reopen (D34) and their slow-tier fixes (7a9f57ecb).
- p2f with its reopen, p3 with its reopen, p4 (6115af366).
- p5 (acb95aa86).
- p5 reopen and the checker totality fixes: the open-locals hang, a `return` inside a statement scope (2667df14f).
- cohesion fixes (6335b235c); p6 (F39 by D36, settling B910) with its reopen, at task done.
