---
description: plan for type consumers — one layer of operation-shaped questions over the type model so code consuming a Type never switches on meet, difference, any(…), per-instance layout or not-yet answers; exhaustiveness derived from the algebra — read before forking or reviewing any phase of it
owner: tech-lead
status: draft
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [plan, type-consumers, type-algebra, exhaustiveness]
---

# Type consumers — plan

**Goal.** Proposal 21 (`docs/proposals/done/21-type-algebra.md`) added meet, difference, `any(…)`,
per-instance ("undecided") layout and not-yet answers to the type model. Outside the engine every
consumer picks its own helper for them, and the picks disagree (five field routes, two tuple-item
routes, three "known per instantiation" predicates, two ways to collapse an answer), which already
produced bugs. Exhaustiveness keeps a second model of which values a type holds beside the algebra.
This plan puts every consumer question behind one answer per question, each handling every kind,
and derives exhaustiveness from the algebra. Evidence: `research.md` (summary) and `research-raw/`.

**Scope.** Behaviour changes only where a row says so (the bugs below); everything else is
structural. Lands on `type-algebra` before it merges, since that branch made the debt.

**Process.** Three phases in two waves. A first, because B and C both collapse answers and would
otherwise code against names A replaces. B and C run in parallel: their areas are disjoint (value
queries and their consumers; pattern coverage and exhaustiveness), and neither consumes the other.
Every phase gets QA and a review (sensitivity: soundness of fields, writes and exhaustiveness).
After the last merge, a merge review over all three against `type-algebra`'s base, and an end-to-end
QA. Implementers run only the quick suite; the tech-lead runs the full verify per phase.

| Wave | Phase | Scope | Needs |
|---|---|---|---|
| 1 | **A. Answers** | collapsing an `Answer` has two named questions, `mustHold` and `mayHold`, replacing `isYes`, `isNo`, `holdsNow`, `rulesOut`; a past-budget answer reaches a consumer only through them or as a reported 5381; a meet holding an unsolved variable relates as not yet (bug 5) | — |
| 2 | **B. Value queries** | one module answers, for every kind: a value's fields, items and keys (each with its type and whether it can be written), its callable requirements, whether it may be none and its present part, and whether its layout awaits an instance; every consumer reads through it (checker, flow builder, lookup, editor); bugs 1–4 | A |
| 2 | **C. Pattern coverage** | which values a type holds, and which a pattern leaves, are the algebra's answers; exhaustiveness and narrowing read only those (no second walk over declarations), memoized by key | A |
| — | **Merge review** | the three phases against `type-algebra` at the checkpoint, then end-to-end QA | A, B, C |

Contracts and the full rows per phase: `phases.md`.

## Acceptance criteria

**A. Answers.** `answers.ts` exports `mustHold(answer, rules)` and `mayHold(answer, rules)` and no
other collapse; `isYes`, `isNo`, `holdsNow`, `rulesOut` are gone. No module outside `answers.ts`
compares an answer to `budgetAnswer` or reads `.kind === 'notYet'`, except to report 5381. A meet or
difference holding an unsolved variable answers not yet in `relate` and `equal`, as a computed type
does (bug 5 row, red before the fix). Every existing test passes.

**B. Value queries.** The module answers the questions above, and each is the only exported answer
to its question: `fieldOf`, `fieldTypeOf`, `namedFieldRead`, `storedFieldOf`, `structFieldOf` and
`lookup`'s `fieldsOf` collapse into it; `tupleElements` stays as a raw accessor only the module and
the algebra read; `isOpaque`/`awaitsInstantiation`/`layoutDecided` become one predicate (or two,
each named for its distinct question, documented why). Each question dispatches through a
kind-keyed table, so a new `Type` kind fails to compile there. These rows hold, each red first:
- bug 1: `keyof(T - None)`, `(T - None)["a"]` and `keyof({ a: Int } & T)` check and run;
- bug 2: completion offers `.0` on a `(Int, Int) - (0, 0)` value and `a` on a `{ a: Int? } & T` one;
- bug 3: downcast completion on an `any(X) - Int` value offers what the checker selects;
- bug 4: the flow builder reads an item through a difference and a recursive type.
No exported name means two things (`membersOf`, `fieldOf`, `memberUnionOf`, `partsOf` renamed);
`laidOutAs` is gone for `unfolded`. `docs/reuse/types-and-fitting.md` answers "I have a Type and
want X" in one table. Every existing test passes. Production code does not grow.

**C. Pattern coverage.** Exhaustiveness (`constructs/patterns/exhaustiveness/`) and pattern selection
read which values a type holds and which a pattern leaves from the algebra only; `outside-values.ts`'
own declaration walk is gone, and each answer is memoized by type key. A difference, a meet and a
recursive type each give the same missing cases and unreachable cases as today (every existing
test passes), and a deep recursive subject checks within the slow suite's per-test limit. One
budget policy (A's) holds across remaining and outside values. Production code does not grow.

**Merge.** The merge review approves; end-to-end QA runs every row above as a program; checking
the golden corpus takes at most 10% longer than on `type-algebra` at the checkpoint.

## Verification

| Phase | QA | Review | Note |
|---|---|---|---|
| A | yes: the bug 5 row and every collapse site | yes | structural, small |
| B | yes: bugs 1–4 as programs and editor requests | yes | read ts-refactor/tsm first (moves and renames) |
| C | yes: exhaustiveness rows over differences, meets, recursion | yes | read ts-refactor/tsm first |
| merge | end-to-end | yes, the whole set | then architecture.md, reuse docs, tracker |

## Shared decisions (architecture.md at the checkpoint)

- The value-query module is one folder at the top of the type model, above `types/traits`, so it
  may read fields, constraints and the algebra; constructs, resolution, rules, lookup and the editor
  read types through it.
- Raw kinds stay legitimate in: printing, identity keys, rebuilding and substitution, codecs,
  variance, the algebra and `answers.ts`. Lowering keeps its `concreteIn` edge.

## Out of scope (tracker)

Q98, B139's type match, B142, B143, B145, B147, B148, B152, B154, B156, B159, Q89.
