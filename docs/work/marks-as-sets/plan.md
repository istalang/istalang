---
description: implementation plan for proposal 23 (marks as sets of kinds) — process, phases, acceptance criteria, verification; read before working on any phase of marks-as-sets
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [plan, proposal-23, marks, sendability]
---

# Plan: marks as sets of kinds (proposal 23)

Proposal: `docs/proposals/23-marks-as-sets.md` (approved). Design contract: [design.md](design.md).
Research: `research-raw/` (`scout-marks.md`, `scout-sendability-migration.md`, `report-post-p22.md`).
Branch `marks-as-sets`.

## Process

Three sequential code phases (structural first, then marks, then sendability: they share the order
machinery and the same files, so no code split runs concurrently) and one spec partition running
beside them in its own worktree, since the spec is its own files. Every phase gets a cold reviewer;
QA on the behavioural phases; the tech-lead runs `npm run verify` after each; a cold merge review
of `main..marks-as-sets` at the end (mandatory: the spec partition is parallel).

| Phase | Kind | Depends on | Examiners |
| --- | --- | --- | --- |
| 1 Consolidate mark readers | structural, no behaviour change | — | reviewer (QA skipped: the full suite covers unchanged behaviour, and the phase may change no expectation) |
| 2 Marks as sets | behaviour | 1 | reviewer, qa |
| 3 Sendability as sets | behaviour | 2 | reviewer, qa |
| S Spec | docs | rebases on 2 and 3 | reviewer |

## Phase 1: one home per mark reading

Over today's literal marks, gather every reading of a mark or a sendability into one home each,
so phase 2 swaps the representation in one place (design.md §1, §5).

Acceptance:
- Outside the marks module, no code reads a mark's literal value or builds one by string:
  `rg "literalType\('(simple|live|ista)'\)|\.value === '(simple|live|ista)'"` and `markType('…')`
  constants outside it find nothing; lowering reads a code's run mode through one converter.
- A value's kinds are one `Type` (a union of kinds, `Never` for simple), not lists; the two list
  conventions and their converters (`orSimple`, `aboveBottom(…, simpleMark)`) are gone.
- One list of marks: `qualifiers.ts`'s copy is gone, `CodeMode` derives from the foundation's.
- `Fn`'s defaults (`"simple"`, `"plain"`) have one home, read by the printer, written-type
  resolution and lambdas; `persistenceOf`/`sendabilityOf` are not two parallel readers;
  `kindText` lives with the wording it serves; no two units share the name `sendabilityOf`.
- No test expectation changes; `npm run verify` green.

## Phase 2: marks as sets

Rules 1–4, 6–8 and Rule 2's written variances: kinds become the prelude's `Live`/`Ista`, simple
`Never`, `Kind` covariant, the one-kind rule, every mark spelling migrated by a rewrite pass.
Sendability keeps its order until phase 3.

Acceptance (each a test, programs from the proposal and `research-raw/report-post-p22.md` §2):
- `Box<Never>` fits `Box<Ista>`; `Box<Live>` where `Box<Ista>` is expected is 5001.
- B241: a plain `try` work with an `ista` (and a `live`) handler compiles and runs; an `ista` work
  with a `live` handler is an error naming both.
- `pick("simple", "live")` over a user's `type Level = "simple" | "live"` is 5891, as for any union.
- One kind: `pick(liveBox, istaBox)`, a written `Fn<…, Persistence>`, `Box<Persistence>` and a
  generic `Fn<…, M | Live>` are each an error where written or inferred.
- `M fn mk<M: Persistence = Never>()` with nothing bounding `M` settles `Never`; without the default,
  5100. `K async fn` heads still default to the calling code's kind.
- An `Array<Never>` given to `f<S in Status>(xs: Array<S>)` gives `S` nothing (Rule 7).
- `DataKind<Live>` is met by a simple type.
- `"ista"`, `"live"`, `"simple"` as marks, `in Mark` and `Future<T, "ista">` are compile errors; no
  source, test or spec example spells them (`npm run rewrite -- <pass> --check` clean).
- No mark code path reads `QualifierOrder`, `markOrder`, `settlesLeast` or `mayBeBottom`; the
  inference overrides and `orderedAsIs` serve sendability alone or are gone.
- B241's tracker row deleted; `npm run verify` green.

## Phase 3: sendability as sets

Rule 5: `Confined`/`Disposing`, `Captures`; `Send` covariant and normalised in the one function-type
constructor; closures' `Send` the union of their captures' classes; the order machinery deleted.

Acceptance:
- `sendable fn` is `Fn<…, Never, Never>`, `inert fn` `Send = Confined`; a sendable function fits
  where an inert and a plain one are expected, never the reverse (5001).
- A closure capturing a function value of `S` beside an inert capture has `Send = S | Confined`,
  and stays sendable exactly when `S` is `Never`.
- A `Send` holding `Disposing`, written or substituted, is `Captures`.
- `in Sendability` and the sendability literals are compile errors; none spelled anywhere.
- `QualifierOrder`, the `'ordered'` variance, `properties/qualifiers.ts`, `mark-orders.ts`'s orders
  and every inference override are gone; lifetimes' relevance answers as before (its suites
  unchanged).
- `npm run verify` green.

## Partition S: the spec

Every sentence in the proposal's "Spec changes", `report-post-p22.md` §3 and Rule 5's sendability
text, plus the cheat sheet, `docs/guide.md` and §19's declarations. Drafted from the start in a
worktree; rebased on phases 2 and 3 (their rewrite passes touch the spec's fences); merged last.
Its examples run under the lead's verify after merge.

## After the last merge

Cold merge review of `main..marks-as-sets`; triage; lead verify; reconcile
`docs/arch/architecture.md` and `docs/reuse/`; proposal 23 to `docs/proposals/done/`; tracker.
