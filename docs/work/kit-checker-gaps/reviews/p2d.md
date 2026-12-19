---
description: phase review of kit-checker-gaps p2d (type match and conditions) — read before fixing p2d's review findings
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-17
last_updated: 2026-12-17
tags: [review, kit-checker-gaps, p2d]
---
# P2d · phase review

REVIEW: phase p2d (5ec00edc6..a59d37134)
VERDICT: changes required

A second witness, not an authority: validate each point yourself and decide.

## QUALITY — must fix

1. **Cohesion by feature, 400-line cap** — `matchCasesOf` and `namesItsAlias` (what an unreduced
   type `match` is known by) sit in `wiring/program/program-type-rules.ts`, which grows 372 → 437
   lines, past the cap. That is type-match knowledge: it belongs beside `caseTypesOf`
   (`types/written/matches/type-match.ts`) or in `resolution/type-matches/`; the wiring keeps the one
   `case 'match'` line. Cost: the composition root becomes a home for domain rules and the cap rule
   erodes one exception at a time.

2. **DRY — a fact re-derived from syntax** — `namesItsAlias` walks the written case and resolves
   identifiers through bindings to learn whether a case's type uses its own alias. The expansion
   graph already reads exactly that off the type (`reductionEdges`: `usesIn(caseTypeOf(alias,
   node))`, each use's `declaration`), with no syntax walk and no binding lookup. Taken transitively
   from that graph (it already runs `endlessEdgesFrom` over it), it also answers mutual recursion —
   which is what the ambient `resolving()` guard (#5) covers today. Cost: a third reading of "which
   aliases a case reaches", drifting from the one 5106/endless judgments use.

3. **No double standards — a second tree walker** — `fieldNodesUnder` (traversal.ts) is a tree-less
   twin of `nodesUnder`. Both callers have a module, so `nodesUnder(checker.inputs.treeOf(module),
   node)` serves them, as `selfNamedIn` (conditions/reading.ts) already does with the same
   `bindings.entityOf` pattern. With `parametersRead` and `namesItsAlias` that is three copies of
   "entities a written node names": one helper (e.g. `entitiesNamedUnder(checker, module, node)`),
   or none after #2. Revert the reuse-doc line with it.

4. **Step back / DRY — meet emptiness as an edge case outside its home** — `lacksStoredField`
   (noted-checks/) hand-codes one instance of "a known part can't meet an open part's condition"
   (a missing field). Verified gap: `fn f<U: { x: Int }>(u: U & { x: String })` reports nothing,
   though it is empty by the same rule (D15). The robust form asks the relation that already exists:
   a known part that surely fails `rules.meets(part, knownOf(openPart))` empties the meet — fields,
   field types and traits in one rule, no new reader of shape entries. Also unify the two shape
   readings (`guaranteedBy(knownOf(...)).shape` here vs `knownShapeOf` in `structs.ts openShapeOf`)
   and the two certainty readings of emptiness (`budgetReadingOf(rules)` here vs `'fails'` in
   `conditions/checks/emptiness.ts`) — or state why they differ.

5. **Local reasoning / derive keyed by inputs — answers steered by "what runs now"** (question
   first; may be load-bearing). Three new readers of ambient evaluation state decide semantic
   answers:
   - `TypeMatchQueries.resolving()` makes `openBoundOf` of an unreduced use return "unknown"
     whenever *any* type match resolves anywhere. `openBoundOf` feeds fitting, whose
     `met instantiations` entries are memoized by type key: an answer computed during an unrelated
     resolution can be cached as "unknown" and served later (PLAUSIBLE, not reproduced). The phase
     report lists this as its RISK.
   - `linkedValueOf` builds the value behind a handle with the field "typed now" as `errorType`,
     and `fieldNamed` → `#readBehind` re-detects that stand-in through `typingDefaultOf` (running
     state) to redirect the read. That is a sentinel punned onto the error type (AGENTS.md "one
     representation per meaning") plus ambient state, where the research
     (`research/b100-b101-field-reads.md`) proposed a per-field read behind the link — the
     `fieldBehind` the refactor commit added and the fix commit deleted. Why was it dropped (the
     dereference node's recorded type?) — record the reason beside `linkedValueOf`, or return to
     the per-field read.
   Cost if unfixed: order-dependent checker answers, the hardest class of bug to reproduce.

6. **No double standards — 5416 has two homes** — `refusesBareAlias` (selections.ts, refutable) and
   `otherTypeNamed` (taking/parts.ts, irrefutable) both decide "a bare generic alias names no one
   type". The rule is the head's, not refutability's: one check where the head's binding is read,
   before selection and taking. The report's DEVIATED note records the split instead of removing it.

7. **One representation per meaning** — type-text's `Never` + `&` branch prints an `OperatorUse`,
   which `alias-uses.ts` documents as "context for written keys … only named spellings provide a
   display". Either generalize (a type an operator collapsed prints as written, every operator) and
   update that doc, or keep the narrow branch and update the doc; today code and doc disagree.

## QUALITY — filed as debt

1. The `Counter` sweep case now reports two 5112s for one cycle → debts.md.
2. Ambient `running`/`anyRunning` reads steering answers predate this phase
   (`expansion/types.ts` `typingDefaults()`); a decision on the pattern as a whole → debts.md.

## CORRECTNESS

1. `U & { x: String }` under `U: { x: Int }` is silent (#4).
2. PLAUSIBLE: memoized fitting answers computed while a type match resolves (#5).

## DOCS / NITS

- `docs/reuse/types-and-fitting.md` cites `TypeRules.knownBoundsOf` for an unreduced use's bound;
  the case landed in `openBoundOf` (`knownBoundsOf` still answers "nothing").
- `plan.md` § P2d still says `b139d` checks; design.md and the report say 5060 — the lead accepts
  the deviation or it is fixed.
- `algebra-written.ts`: an import above the banner. `check.ts`: stray blank line after
  `fieldNamesOf`.
- The refactor commit adds `fieldBehind`, which the fix commit deletes: the structural commit is not
  what landed.

## ARCHITECTURE DOC

Still accurate.

## ROOT CAUSES

- **Steering by evaluation state instead of by inputs.** When a demand-driven query met a cycle,
  the fix asked "is something running now" rather than reshaping the query so the cycle can't be
  asked (per-field reads, a precomputed reachability). Each such guard is cheap locally and makes
  every memoized consumer order-dependent.
- **Re-deriving facts from syntax that a typed layer already holds.** `namesItsAlias`,
  `fieldNodesUnder`, `parametersRead` re-walk nodes for facts the expansion graph or the existing
  walker give — a search for the existing home before writing would have found them.
- **Rules split at the edge of their home.** 5416 in two places, meet emptiness beside the algebra
  and `meets`: the phase fixed the reported instance where it surfaced rather than at the unit
  owning the rule, so the next sibling case (`{ x: String }`) is missed.

## Recheck · 6c168514d

VERDICT: approve. Findings 1–7 and the doc nits are resolved: the match bounds moved beside
`caseTypesOf` (`caseBoundsOf`), recursion read off the expansion graph (`reachedFrom`),
`fieldNodesUnder` gone, meet emptiness asks `rootGoals.meets` (covers `U & { x: String }`), one
5416 home (`bareAliasProblem`), the `resolving()` guard and `linkedValueOf`'s shape kept with
their rejected alternatives recorded, alias-uses.ts and the reuse line updated.
Left for the lead (nits): `plan.md` § P2d still says `b139d` checks (it is 5060, as design.md
says); `caseBoundsOf` finds uses with `computedTypesIn`, the expansion graph with its private
`usesIn` — two walkers for one question, either could serve both.

## Recheck · 53c40d40d, b681b2483

VERDICT: approve. The two filed debts are paid at their source: one 5112 per default cycle
(`onCycle`), no coverage from a part in error (`pattern-kinds.ts`, which also drops the two
parse-error 5401 cascades). The ambient-state debt is now handled in its one home, `entries`:
an answer given while it was told that an entry around it is running is not kept and not
taken over by a later revision. That covers `resolving()` and `typingDefaultOf` for every memoized
consumer. The refactor moves `anonymousStructType`/`structuralField` and `matchUsesIn` to where
they belong.
Risk to confirm with the full verify (not blocking): `running()` and `anyRunning()` now mark the
entries computing inside the running one as volatile. A volatile entry asked again is computed
again, so a deep resolution that keeps asking `resolving()` re-runs subtrees. Compare the slow tier
and sweep timings against the base before merging.

## Recheck · bdd9b084f

VERDICT: approve. Whether a meet is a condition's (5834) or a written meet's (5147) is now decided by
the same joins a condition reads (`bareJoins`, operand-kinds.ts), so the `ista fmt` respelling
`and` → `&` no longer changes the verdict, and the spec and design say so. Nit: `joinsCondition`
widens `bareJoins` to `ReadonlySet<string>` to accept a syntax kind; walking up through the joins
is the inverse of `operandsJoinedIn`, so it could live beside it.

## Recheck · f4004eaaf, 7800dc9d4

VERDICT: changes required.

- **7800dc9d4 (revert of volatile entries): accepted.** The failure it caused is recorded, and the
  ambient-state debt is reopened in debts.md with that evidence. `resolving()` and
  `typingDefaultOf` are back to the PLAUSIBLE risk of the first review (#5). That is fine as filed
  debt: nobody has reproduced it.
- **f4004eaaf: must fix (correctness, a high-fan-in root).** `#makingStandIns` is one global
  counter, so while a stand-in is being made, *every* input read goes unlogged, including the reads
  of entries the stand-in computes. Stand-ins here do compute entries (`writtenParameters` →
  `resolveType`, `#typedFields(…, 'standing')`, `#kinded`). An entry started inside a stand-in then
  logs none of its inputs, and a later revision takes it over though its input changed: a stale
  answer in the editor. Verified with a throwaway test (passes on f4004eaaf^, fails on HEAD):
  a table `looped` (compute `looped.get(0)`, stand-in `nested.get(0)`), a table `nested` reading an
  input. First revision: `looped.get(0)`, `nested` gives 'one'. Change the input to 'two'. Second
  revision: `nested.get(0)` still gives 'one'.
  Fix direction: suppress only the reads the stand-in makes itself, not those of entries it
  starts. For example, note the entry on top when making the stand-in begins and skip logging only
  when the reader is that entry. Add the case above to entries.test.ts beside the new one.

## Recheck · 9fdb26ca7

VERDICT: approve. A stand-in's suppressed input reads are now scoped to the entry on top when it
started (a stack, so nested stand-ins each keep their own frame). An entry the stand-in computes logs
its own reads. The reproduction from the last recheck is now in entries.test.ts and passes.

## Recheck · c93ab1419, cedafa579

VERDICT: changes required (small, both in `resolve.ts` `oneTypeNamedIn`).

- c93ab1419 (splitting `namesMemberParameter` out of `namesOneType`): fine.
- **DRY: a second walk of written joins.** `oneTypeNamedIn` takes apart a written union by
  hand (`unparenthesizedType`, `UnionType`, recursing into members). operand-kinds.ts's
  `operandsJoinedIn(node, joins)` is the walk every reader of written joins takes. Call it with a
  union-and-parentheses join set beside `boundJoins`/`bareJoins`, then `.find(...)`. That needs no
  recursion of its own.
- **The located member and the reported reason can disagree.** For a mapped key, 5135 is reported
  because a member is a *member parameter* (`namesMemberParameter`). The locator finds the first
  member that `namesOneType`, which also accepts an associated type. In
  `{ [P in Self.Mode | K]: Int }` it points at `Self.Mode`, which a mapped key may name (§5.2).
  Pass the predicate that decided the report (`namesMemberParameter` for a mapped key,
  `namesOneType` otherwise) into the locator.
- Spec §8.1 and the conformance case for the `K | "c"` form: fine.

## Recheck · 43b5d33b7

VERDICT: approve. 5135 is located through `operandsJoinedIn` with a new `unionJoins`, and the
locator gets the same predicate that decided the report. The conformance case pins the associated
key standing before `K`. Nit: `boundJoins` could be built as `[...unionJoins, 'MeetType']`, as
`bareJoins` builds on `boundJoins`.
