---
description: phase plan for proposal 22 (type conditions) — process, three phases (structural, conditions ∥ traits), start gate and verification; read before forking or reviewing a type-conditions phase
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [type-conditions, plan, proposal-22]
---

# Plan: type conditions (proposal 22)

Spec: `docs/proposals/22-type-conditions.md` (approved). Phase scope and acceptance criteria: `phases.md`.
Shared contract for 2 ∥ 3: `contract.md`. Evidence: `research-raw/report-{code,checker,syntax-fmt,migration}.md`.

**Base.** `exit-outcomes` is merged (main 239596e83), and `type-conditions`, rebased on it, is the
integration branch. The research ran before that merge, so its line numbers may have moved. B241
(exit-outcomes' deferred 3b) waits on proposal 23, not on this plan.

**Process.** `1 → (2 ∥ 3)`, then a cold merge review of the branch against main. Phase 1 is structural,
so 2 and 3 are behaviour on a clean base. 2 and 3 split at the trait/condition seam, which phase 1
makes explicit (`contract.md`); each runs as a fork in its own worktree, rebases and fast-forwards the
integration branch itself, and the second to merge rebases on the first. Examiners when a phase is
finished: a cold `reviewer` for every phase, cold `qa` for 2 and 3. Phase 1 skips qa: it changes no
behaviour, and the whole suite (golden, corpus, spec examples, sweeps) is its check. The tech-lead runs
`npm run verify` per phase and the `any({ … })` end-to-end tests after both 2 and 3 have merged.

| Phase | Kind | Delivers |
| --- | --- | --- |
| 1. One model | structural | "shape" renamed out of its old meaning; one conditions record, one resolver, one satisfaction check; trait records apart from syntax; one stored-field-or-getter witness |
| 2. Conditions | behaviour | the condition grammar at every site, shapes (inline, declared), `within`/`extends`/`exactly`/`in`/bare, inference, type match, `ista fmt`, editor, migration, spec §8.5/§8.6 |
| 3. Traits | behaviour | getter requirements instead of trait fields, results by inclusion, struct type/shape → trait, `any(X)` over it, spec §8.2/§8.3 |

**Risk.** Phase 2 is the largest (about 1,600 migrated sites, about 300 of them by hand in TS fragments).
If its report shows sprawl, the tech-lead splits what remains, not the implementer.

**After the last phase.** Merge review, findings triaged, `docs/arch/architecture.md` reconciled,
tracker updated, proposal 12's open questions 2 and 3 restated in this grammar.
