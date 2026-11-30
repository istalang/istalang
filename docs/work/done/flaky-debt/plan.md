---
description: plan to fix the flaky tests and the checker-totality, completion, cut-name, recursive-closing and harness debt — read before working on any of tracker B24–B215 listed here
owner: tech-lead
status: done # merged 2026-11-30
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky, debt, checker, completion, tests]
---

# Flaky tests and related debt

**Process.** One implementer fork per partition, each in its own worktree, ff'ing the integration
branch `flaky-debt`; a cold `reviewer` per partition, QA where named; the tech-lead runs the full
verify after each merge and a merge review at the end. P1–P5a run in parallel; the shared surfaces
below have one owner each, consumers rebase onto it. P5b runs after its design spike, and its
generator after P5a merges. Plan reviews: `plan-review-*.md`.

**Bar.** No line not owed to a fix; the simplest fix that owns the cause; DRY, cohesion and no double
standards first; every behaviour intuitive. Normalize at construction (P2, WS4, WS5 are instances).

**Flaky properties.** Random sampling stays (cheap, keeps exploring), but a failure prints its site and
input text, never only a seed. Check the oracle before the product: several of these rows were
generator or oracle defects. Fixed rows become deterministic examples from their shrunk text.

## Contracts

| Surface | Owner | Rule |
| --- | --- | --- |
| "already explained → silent" | P1 | `Computation.of` gets one "already reported here → `unknown`" branch and helper (P1 R3: an error-typed operand; `Never` still refuses, so not `stops`); P5a adds `misfitAt(node)` to that one helper, no second branch, no error-type overwrite; `cutShort(path)` beside `isMissingName` for the three path-form repeats |
| `stops` home | P3 | may move to `types/type/primitives.ts` if member lookup can't import it; others rebase |
| `Linker.visibleAt`, bare variants | P4 | B34 changes it; P3's B64 sweep lands after P4's B34 merges |
| "error type is explained" assertion | P5b | in the total-check property: every error-typed node lies in a reported span or a reported cycle member |
| spec-example selector | P4 | one exported "module examples that parse clean" used by `check.test.ts`, the flow sweep, the bench and `formattableInputs`; one `parseText` kit |

## Partitions

Research: `research-raw/g<N>-*.md`; P5b also `g4b-accept-designs.md` and [decisions.md](decisions.md).

| Part | Items | Phases (structure first) | QA |
| --- | --- | --- | --- |
| P1 cut names | B137 B167 B206 B211 | g1 R1 cuts only where the parser reports an error; R2, R3 with the contract above | no: all 8612 cuts swept once, 0 failures |
| P2 recursive closing | B152 B164 B205 B212 | g2: `rebuiltFrom` builds recursion-free parts through the algebra's constructors, one `builtFrom` shared with `type-parts.ts`, no-graph merge branch gone; B216 if it falls out | no: closing properties, 20 000 runs |
| P3 completion | B165 B207 B210 B104 B169 B64 | (a) R1–R5 (R5's skip-reported-sites helper shared with B64); (b) R6, R7; (c) after P4.2: B64 unskipped, sliced by (document, name) under the slow timeout | yes |
| P4 harness, bare variants | B215 B179 B93 B24 B121 B34 | P4.1 g5 harness: CPU-time best-of-5 linearity; `test/garbage.ts` collect-until-released; the selector contract; bench inputs built in one module the bench and an ordinary test both import, keys read from the program. P4.2 B34 (§5.3) in binder and checker, plus a corpus-isolation property (each module reports in the project what it reports alone) | yes |
| P5a totality | B204 B197 B35 B193 | g4 WS3, WS5, WS4 (through P1's branch), B193 regression example | yes |
| P5b cycles | B50 B198 B48 B199 B194 B188 | g4b as amended by `p5b-design-review.md` (its findings are scope): `resolved types` stand-in with the "every error type is explained" assertion in the total-check property → binder scoping → decision 6 from the written pattern only (no body walk) → decision 5 (derived `DataKind` bound in its own table; B199 one diagnostic) → after P5a merges: decisions 3, 4 prototyped against the corpus, no new diagnostics → `alias-recursion.ts` split, then decision 1 with 5211 and the placeholder invariant pinned, one lower-and-run example → generator → spec §8.1/§8.2/§4.6 | yes |

**Out of scope, filed:** g1 R4 (cut type arguments re-read as comparisons), Q162, B216.

## Acceptance

- Red first, then green, as a deterministic example from the shrunk text: every item except those below.
- Regression example, then close: B104, B193. Closed as obsolete: B93. Mutation goes red: B179 (an
  injected leak), B215 (an injected quadratic `_find`).
- P1, P3: the property's whole site list swept once with 0 failures (in the report); P2, P5: 20 000 runs.
- `npm run verify` green on `flaky-debt`. Tracker: closed rows removed; B152/B164/B205/B212 → one row
  until P2 lands, B24 = B121, B48 → B198; rows keep shrunk text, not seeds.
