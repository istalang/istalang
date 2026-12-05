---
description: phase plan for proposal 22 (type conditions) — process, seven phases (three structural, four behaviour), ordering, examiners and verification; read before forking or reviewing a type-conditions phase
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-05
tags: [type-conditions, plan, proposal-22]
---

# Plan: type conditions (proposal 22)

Spec: `docs/proposals/done/22-type-conditions.md` (approved, amended by decision 32). The model, homes and
ownership: `contract.md` (fixed). Scope and acceptance: `phases.md`. Reviews: `plan-review.md`,
`plan-review-2.md`. Evidence: `research-raw/report-{code,checker,syntax-fmt,migration}.md`.

**Base.** `type-conditions`, rebased on main after exit-outcomes merged (47a7fc531), is the
integration branch. The research line numbers predate that merge, so each phase re-reads the code.

**Process.** `1 → 2a → 2b → 3a → 3b → 3c → 5a → 5b → 5c → 6a → 6b → 6e → 6f → 6g → 6h → 7a ∥ 7b ∥ 7c`, `7d` after 7a, then the merge review in four parts (`review-merge-{1..4}.md`) and its fixes `m1 ∥ m2 ∥ m3 ∥ m4`, one per part, every must-fix and debt item fixed rather than filed, then a cleanup pass (2026-12-05): four cold audits (`audit-{A..D}.md`: checker types, checker constructs, the rest of the checker, the rest of src) find what shrinks or merges, cleanup forks fix them by area, and debt forks `d1 ∥ d2 ∥ d3` fix the feature's open tracker rows (d1 crashes and performance, d2 checker structure and wording, d3 lowering, formatter and hints), each with a cold reviewer and the lead's verify, with `6c` beside 6a and 6b and `6d` beside 6b, with `2c` beside 3a and 3b, and `4a → 4b → 4c → 4d → 4e → 4f` beside 5 and 6 once 3c has merged (4a: lacks as shortfalls; 4b structural: one identity reader for a trait; 4c: getters and results by inclusion; 4d: converted traits; 4e: witnesses fit as function values, P22 decision 30; 4f: only the receiver exact, decision 30 as amended again). 3c is the model-wide cleanup from `review-model.md`. 5a adds the grammar and model beside the old spellings; 5b migrates, flips and removes them; 5c adds grouping, the hints and `Self` in a shape. Phase 6 is split by size (2026-12-04): 6a binds nested positions, `_` and `infer` through the inference engine; 6b is Rule 4 in bodies (body reads through bounds, `let` decided by use, `and`/`or` at a nested position); 6e, on the 6b and 6d head, is narrowing on bounds (decision 25: `s.meta?.id` through a difference, a shape shared by a union condition's alternatives, reads through bounds and differences (`t.x` under `T: Point`, `s.value[0]`); 6f is decision 35's per-member read of a field every member names (`s.kind`) and its one narrowing by a literal field test, for union conditions and union types (per-member field reads in lowering), and B247 per decision 36; 6g is decisions 37 (`==` against a literal narrows, B248) and 38 (`->` on a union); 6h is Q207, type tests decided per instantiation so a dead branch is never lowered, deleting the three `Never` guards 6g added; Phase 7 is split by surface (2026-12-05), in parallel: 7a is the spec text, guide and cheat sheet (P22's spec changes, decisions 25–38, §8.2's `same` sentence, B244, §8.3's `any((A))`, the grep checklist, spec examples parse and check); 7b is `ista fmt`'s name-dependent rewrites from `operandKinds` with the rewrite property, and the type printer's `struct` only in a condition; 7d is the checker gaps 7a's spec text exposed (B250, B251, §5.2's wider-struct hint); 7c is the editor and diagnostics (hover through `conditionText`, completion's relation words, the VS Code grammar, a hint severity for Rule 4's `tag("draft")`, Q198 and Q202 wording). The lead checks spec examples format clean once both merge. 6e also takes B245 exhaustiveness through a bound; Q208 an `or` case binding from its first matching alternative); 6d is Rule 4 in inference at calls (`within`/`exactly` bounds in the bound store, the own-bound discount, settle-on-bound, entry bounds, the fallback); 6c is the independent rows (case errors, overload specificity, defaults, shape variance, decision 34).
Phase 2 is split by size (2026-12-03): 2a is the model, the resolver, `knownOf`/`upperBoundOf` and every
reader moved onto `Condition`; 2b is `meets` with structured shortfalls, `implies`, the normal form, the
properties and the architecture section; 2c is `TraitRecord` with getters and `Witness = call | field`
with one "stored field, else getter" rule. Phase 3 is split likewise: 3a is type match on the model; 3b
merges the remaining bound checks into the one `meets`. Then a
cold merge review of the branch against main.

- **Top down.** The proposal's model comes first (`contract.md`): one existential `Condition`, four
  functions over it, one trait record, one syntax node per concept. Structural phases 1–3 build it from
  today's syntax and keep every behaviour. Behaviour phases 4–7 only add producers, cases and spellings.
- **Why mostly sequential.** Each structural phase is the base of the next: the resolver reads
  phase 1's nodes, and type match reads phase 2's check. Phase 5's flip needs phase 3's matcher, and
  phase 6's semantics need phase 5's spellings. Phase 4 (traits) owns its own files (`contract.md` §6)
  and needs only phase 2, so it runs in parallel. Phase 3 opens with a spike, so a "cannot keep
  behaviour" verdict arrives before anything builds on it.
- **Running a phase.** Each phase is a fork in its own worktree, branched from the integration head. It
  rebases and fast-forwards the integration branch itself. Checker diagnostic codes: phase 2
  5800–5809, phase 4 5810–5829, phase 5 5830–5869, phase 6 5870–5899 (6a 5870–5879, 6b 5880, 6e 5881–5884, 6d 5885–5889, 6c 5890–5899); parser codes: phase 5 2400–2419.
- **Examiners**, when a phase is finished: a cold `reviewer` for every phase, and a cold `qa` for phases
  4–7. Phases 1–3 skip qa: they keep behaviour, and the whole suite (golden, corpus, spec examples,
  sweeps) is their check. Their reviewer diffs the re-baselined expectations against the condition order
  fixed in `contract.md` §2.
- **Verification.** The tech-lead runs `npm run verify` per phase, and the `any({ … })` end-to-end
  tests once phases 4 and 5 have both merged.

| # | Phase | Kind | Delivers |
| --- | --- | --- | --- |
| 1 | Names and syntax | structural | renames; `TypeBinder`, `ConditionNode`, `FieldsNode`; one parser; `fieldsKindOf` |
| 2 | Condition model | structural | `Condition` and its constructor, the resolver, `meets`, `implies`, `knownOf`, `upperBoundOf`, text, `TraitRecord`, `Witness` |
| 3 | Type match on the model | structural | cases judged by `meets` with variables; the matcher deleted |
| 4 | Traits | behaviour | getter requirements, results by inclusion, `traitOf`, `any(X)`, the persisted key |
| 5 | Flip and migration | behaviour | new spellings, shapes, relations, bare form, errors, ordered migration |
| 6 | Semantics | behaviour | inference (Rule 4), body knowledge, Rule 7's additions, overloads |
| 7 | Surface | behaviour | `ista fmt`, editor, VS Code grammar, spec text |
