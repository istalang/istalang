---
description: plan for type consumers — answers collapsed by two named questions, one decomposition of a type with one fold per consumer question, and one answer per pattern for what a case takes; read before forking or reviewing any phase of it
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [plan, type-consumers, type-algebra, exhaustiveness]
---

# Type consumers — plan

**Goal.** Proposal 21 (`docs/proposals/done/21-type-algebra.md`) added meet, difference, `any(…)`,
per-instance layout and not-yet answers. Outside the engine each consumer picks its own helper, and
the picks disagree, which already produced bugs; and one pattern walk answers "what a case takes"
twice, in two representations built by separate rules. This plan gives each of these questions one
home: how an answer is collapsed (A), how a type decomposes and what a value's fields, items, keys,
direct requirements and present part are (B), and what a case takes and what a difference takes out
(C). Fitting and relating, conversions into an `any`, and walking a type's parts are already behind
the engine and stay as they are. Evidence: `research.md`; the reviews: `plan-review-*.md`.

**Scope.** Structural, except where a row names a behaviour change. Lands on `type-algebra` before
it merges, since that branch made the debt.

**Process.** Two waves. Wave 1 is structural: A1 (answers and every rename B and C need, one
implementer, because both touch the same ~100 files) and A2 (bug 5, inference only) in parallel.
Wave 2: B and C in parallel; with the renames done in A1 their files and names are disjoint, and
neither consumes the other. Each phase is structure first, then behaviour, in separate commits. Every
phase gets QA and a review (soundness of fields, writes and coverage). After the last merge, a merge
review over all phases against the checkpoint (`6a51a055`), then end-to-end QA. Implementers run the
quick suite plus the editor tests they touch; the tech-lead runs the full verify per phase.

| Wave | Phase | Scope | Needs |
|---|---|---|---|
| 1 | **A1. Answers and names** | two collapse questions with the budget reading stated at every site; the renames that free each exported name to one meaning; no behaviour change | — |
| 1 | **A2. Bug 5** | a meet or difference over an unsolved variable relates as not yet | — |
| 2 | **B. Value queries** | one decomposition of a type, low in the type model, and one fold per question at the layer that owns it; every consumer moved onto them; a check that keeps raw kinds inside their folds; bugs 1, 2, 4 | A1 |
| 2 | **C. What a case takes** | the walk's two answers derived from one; what a difference takes out moved beside `differenceOf`; bug 3 and the coverage rows | A1 |
| — | **Merge** | merge review, then end-to-end QA | all |

Contracts, truth table, names, file ownership and rows: `phases.md`.

## Acceptance criteria

**A1.** `answers.ts` exports `mustHold` and `mayHold`, each taking the site's budget reading, and no
other collapse; every site reproduces its current answer (the truth table in `phases.md`). Reading
an answer's kind is left only where a site keeps the question open (returns or defers it) or reports
5381. The renames in `phases.md` are done, and no exported name means two things. Every existing
test passes, edited only by mechanical renames of imports and calls.

**A2.** `fn first<T>(x: T & Int, y: T) -> T: y` with `first(1, 2)` gives an `Int` (5001 today, red
first), an incompatible later argument is still refused, and the equivalent `T - None` row stays
green.

**B.** A decomposition of a type (in `types/type`) is the one place that splits meet, difference,
recursion, union, parameter and `any`; `guaranteedTypesOf` and `outerLayoutOf` become views of it.
Fields, items and keys are one fold in `types/traits` keeping today's results (`FoundField`,
`FieldRead`, `fieldType(of, key)`, `keysOf(of, without)`, a constrained parameter's extra keys),
carrying whether a write is allowed and why not, keeping §4.2 (a field read on a union is still 5013),
with dependencies pointing down (surface asks through a checker operation). The layout predicates collapse to one per question asked, at the lowest layer their
callers share, each named for it. The five tables that hand-list meet and difference read the
decomposition. Completion reads through `lookup`. A test fails when a consumer B migrates reads a meet or
difference kind (including a table entry) or a raw layout helper instead of the fold (`phases.md`). First, structure,
with every existing test unedited; then bugs 1, 2 and 4, red first. Production code does not grow.

**C.** Each pattern head yields one typed `Take`, from which both what it surely takes and its
matrix row are derived, so the two agree by construction; a test a downcast makes is distinct from an
explicit guard (`phases.md`). What a difference takes out of a part (`constructorsTaken`, partial
tuple rows included) lives beside `differenceOf`, and `outside-values.ts` maps its answer to shapes.
§11.3's binder rule is unchanged. These rows hold, red first: bug 3, and C's coverage rows in `phases.md`. Every
existing pattern and exhaustiveness test passes. Production code does not grow.

**Merge.** The merge review approves. End-to-end QA, run by the tech-lead's QA agent, checks every
row through its observation point (`phases.md`). Checking the golden corpus takes at most 10% longer
than at `6a51a055`, measured as merge QA measured proposal 21 (CPU time, interleaved rounds).

## Verification

| Phase | QA | Review | Note |
|---|---|---|---|
| A1 | yes: every collapse site against the truth table | yes | read ts-refactor/tsm first; structural only |
| A2 | yes: the bug 5 rows | yes | small |
| B | yes: bugs 1, 2, 4 and the preserved field rules | yes | read ts-refactor/tsm first |
| C | yes: the coverage rows and witnesses | yes | read ts-refactor/tsm first |
| merge | end-to-end | yes, the whole set | then architecture.md, reuse docs, tracker |

## Shared decisions (architecture.md before wave 2)

- The decomposition lives in `types/type`; each fold lives at the layer its question needs, never
  in a layer above its callers. No new `types/queries` layer.
- Raw kinds stay legitimate in: printing, identity keys, rebuilding and substitution, codecs,
  variance, fitting, inference, lowering's concrete types, pattern space, the algebra, `answers.ts`,
  and the folds. The boundary test names the value consumers it guards, opt-in: a new consumer is
  guarded once added to it, the price of not failing on the legitimate raw-kind sites.
- Lowering keeps its `concreteIn` edge. Pattern space (`Shape`, witnesses, array lengths, guards)
  stays in `constructs/patterns`; the algebra answers in types only.

## Out of scope (tracker)

Q98, B139's type match, B142, B143, B145, B147, B148, B152, B154, B156, B159, Q89.
