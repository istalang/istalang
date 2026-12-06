---
description: implementation plan for proposal 23 (marks as sets of kinds) — process, phases, acceptance criteria, verification; read before working on any phase of marks-as-sets
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [plan, proposal-23, marks, sendability]
---

# Plan: marks as sets of kinds (proposal 23)

Proposal: `docs/proposals/done/23-marks-as-sets.md` (approved). Design contract: [design.md](design.md).
Research: `research-raw/` (`scout-marks.md`, `scout-sendability-migration.md`, `report-post-p22.md`).
Branch `marks-as-sets`.

## Process

Three sequential code phases: structural routing first, then marks, then sendability. They share
the order machinery and its files, so no code split runs concurrently. Each behavioural phase
updates its rules' spec sentences and fences in the same change (spec examples are tests, and its
rewrite pass edits them), so the spec is that phase's acceptance reference. Every phase gets a
cold reviewer; QA on the behavioural phases; the tech-lead runs `npm run verify` after each; a cold
merge review of `main..marks-as-sets` at the end.

| Phase | Kind | Examiners |
| --- | --- | --- |
| 1 Route mark readers | structural, no behaviour change | reviewer (QA skipped: the full suite pins unchanged behaviour, and the phase changes no expectation) |
| 2 Marks as sets | behaviour + its spec | reviewer, qa |
| 3 Sendability as sets | behaviour + its spec | reviewer, qa |

## Phase 1: route mark readers into one home

Over today's literal marks, route every reading of a code's mark that survives phases 2 and 3
into its two homes (design.md §1: one representation file in `types/type/functions/`, the marks
module for semantics), so phase 2 changes each reading in one place. What phases 2 and 3 delete
(the orders, `qualifiers.ts`, value-kind lists, sendability literals) is left alone.

Acceptance:
- Only the representation file builds a mark (`markType`, `literalType('live')`) or reads a mark
  literal's `.value` (today also `lowering/flow/waits`, `function-spellings`, `kindText`); callers
  ask it named questions (`tsm refs` of `markType` resolve only there).
- Lowering reads a code's run mode through one converter in the representation file.
- One list of run modes: the TS `Mark` folds into `CodeMode`, derived from one list.
- `Fn`'s defaults have one home, read by the printer, written-type resolution and lambdas.
- `kindText` lives with the diagnostics wording it serves.
- No test expectation changes; `npm run verify` green.

## Phase 2: marks as sets

Rules 1–4, 6–8 and Rule 2's written variances: kinds become the prelude's `Live`/`Ista`, simple
`Never`, `Kind` covariant, the one-kind rule, value kinds one `Type`, every mark spelling migrated
by a rewrite pass, the spec's mark sentences and fences rewritten. Sendability keeps its order
until phase 3.

Acceptance (each a test; programs from the proposal and `research-raw/report-post-p22.md` §2):
- `Box<Never>` fits `Box<Ista>`; `Box<Live>` where `Box<Ista>` is expected is 5001.
- B241: a plain `try` work with an `ista` (and a `live`) handler compiles and runs; an `ista` work
  with a `live` handler is an error naming both.
- `pick("simple", "live")` over a user's `type Level = "simple" | "live"` is 5891, as for any union.
- One kind, each an error where written or formed: a written `Fn<…, Persistence>`,
  `Box<Persistence>`, nested `Outer<Box<Persistence>>`, a generic `Fn<…, M | Live>`;
  `pick<M: Persistence>(liveBox, istaBox)`, an unbounded `pick<T>(liveBox, istaBox)` and
  `[liveBox, istaBox]`.
- `M fn mk<M: Persistence = Never>()` with nothing bounding `M` settles `Never`; without the default,
  5100. `K async fn` heads still default to the calling code's kind.
- Rule 7: a sync function given where a `K async fn` is expected binds `K` as today; an
  `Array<Never>` given to `f<S in Status>(xs: Array<S>)` gives `S` nothing.
- `DataKind<Live>` is met by a simple type.
- `Fn`'s prelude declaration writes `takes Args, gives Result, gives Kind`; a test pins it to
  `form-variance.ts`, the implementation's one home.
- `"ista"`, `"live"`, `"simple"` as marks, `in Mark` and `Future<T, "ista">` are compile errors; no
  source, test, spec fence or spec sentence spells them (the pass's `--check` clean).
- `markOrder`, `settlesLeast` and `mayBeBottom` are gone; what remains of the order machinery
  serves sendability alone.
- B241's tracker row deleted; `npm run verify` green.

## Phase 3: sendability as sets

Rule 5: `Confined`/`Disposing`, `Captures`; `Send` covariant, not normalised (Decisions 1);
closures' `Send` the union of their captures' classes; the order machinery deleted; sendability's
readers routed into one home (`types/traits/derived/sendability.ts`'s feature).

Acceptance:
- `Fn`'s declaration writes `gives Send`, its pin test updated.
- `sendable fn` is `Fn<…, Never, Never>`, `inert fn` `Send = Confined`; a sendable function fits
  where an inert and a plain one are expected, never the reverse (5001).
- A closure capturing a function value of `S` beside an inert capture has `Send = S | Confined`,
  sendable for no `S` and inert exactly when `S` is within `Confined`.
- A `Send` holding `Disposing` alone is a legal type, neither sendable nor inert, which only
  sendable functions fit (Decisions 1).
- `in Sendability` and the sendability literals are compile errors; none spelled anywhere.
- `QualifierOrder`, the `'ordered'` variance, `properties/qualifiers.ts`, `mark-orders.ts`'s orders
  and every inference override are gone; lifetimes' relevance answers as before (its suites
  unchanged).
- The spec's sendability sentences and fences rewritten; `npm run verify` green.

## Decisions (tech-lead, 2026-12-06, human delegated)

1. **A `Send` naming `Disposing` alone** (`Fn<…, Disposing>`, or `Captures - Confined`) stays a legal
   type: neither sendable nor inert, only sendable functions fit it, so every check stays sound with
   no code. Rejected: normalising it in `functionType` (a rule threaded through ~24 call sites), or
   refusing it where written or substituted (a seam in substitution).
2. **Rule 7's wording stays member-scoped.** Phase 2's `discounted` drops a `Never`-only lower bound
   for any variable, but probed, a plain `T` given `Array<Never>` behaves as on main; the spec states
   the observable rule.

## After the last merge

Cold merge review of `main..marks-as-sets`; triage; lead verify; reconcile
`docs/arch/architecture.md`, `docs/reuse/types-and-fitting.md` (mark-orders, qualifier helpers) and
the banners that name orders (`form-variance.ts`, `function-types.ts`, `fitting/join.ts`,
`fitting/as-is.ts`, `kind-settling.ts`, `sendability.ts`), each phase doing its own first; proposal 23
to `docs/proposals/done/`; tracker.
