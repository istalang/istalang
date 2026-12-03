---
description: phase plan for proposal 22 (type conditions) — process, phases (1a ∥ 1b structural, 2a ∥ 3 behaviour, 2b), base and verification; read before forking or reviewing a type-conditions phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, proposal-22]
---

# Plan: type conditions (proposal 22)

Spec: `docs/proposals/22-type-conditions.md` (approved, amended by decision 32). Phase scope and
acceptance: `phases.md`. Shared model and contract: `contract.md`. Evidence:
`research-raw/report-{code,checker,syntax-fmt,migration}.md`. Plan review: `plan-review.md`.

**Base.** `exit-outcomes` is merged, and `type-conditions`, rebased on main (47a7fc531), is the
integration branch. The research predates that merge, so its line numbers may have moved.

**Process.** `(1a ∥ 1b) → (2a ∥ 3) → 2b`, then a cold merge review of the branch against main.

- **Top down.** Phase 1a builds the proposal's condition model (`contract.md`): one normalized
  `Condition`, one check, one implication, one trait record, one printer. It fills them only from
  today's syntax, and moves type match onto them. Phase 1b builds the syntax model: one binder node,
  one condition node, one parse function. Later phases only add producers and readers.
- **Structure first.** 1a and 1b change no behaviour. 2a is the grammar flip with its semantics and
  migration, which must land together. 3 is traits. 2b is `ista fmt`, the editor and the spec.
- **Parallel where the seam is real.** 1a and 1b meet only at the resolver: 1b's nodes feed 1a's
  resolver, and 1b ports it last. 2a and 3 split at `contract.md`'s file ownership.
- **Running the phases.** Each phase is a fork in its own worktree. It rebases and fast-forwards
  the integration branch itself, and the second of a parallel pair rebases on the first.
- **Examiners** run once a phase is finished: a cold `reviewer` for every phase, and a cold `qa` for
  2a, 3 and 2b. 1a and 1b skip qa because they change no behaviour, and the whole suite (golden,
  corpus, spec examples, sweeps) is their check.
- **Verification.** The tech-lead runs `npm run verify` per phase, and the `any({ … })` end-to-end
  tests after 2a and 3 have both merged.

| Phase | Kind | Delivers |
| --- | --- | --- |
| 1a. Condition model | structural | renames; `Condition`, check, implication, upper bound, printer, trait record; type match on them |
| 1b. Syntax model | structural | one binder node and one condition node, one parse function, one formatter path |
| 2a. Conditions | behaviour | the grammar flip, shapes, the relations, inference, Rule 7, the ordered migration |
| 3. Traits | behaviour | getter requirements, results by inclusion, struct type/shape → trait, `any(X)`, its table key |
| 2b. Surface | behaviour | `ista fmt` rewrites, editor, VS Code grammar, spec text |
