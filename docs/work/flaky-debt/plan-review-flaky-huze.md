---
description: cold plan review of flaky-debt (plan.md at 3be0e8344) — findings on the partitions' contracts, P5b's unresearched designs, test policy and acceptance; read before revising the plan or forking its partitions
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [flaky-debt, review, plan]
---

# Plan review: flaky-debt

```
REVIEW: plan
VERDICT: changes required (revise)
```

This is a second opinion, not an instruction. Check each finding against the code and decide for yourself.

## QUALITY — must fix in the plan

### 1. P5b: three of the human's decisions have no design (uncertainty not front-loaded)
**Plan line:** P5b, "defaults resolved lazily (self-naming legal); associated bounds allow one `Self` level; implied constraints keep body reading, its type-match re-entry gets a stand-in".

g4 designed only the *reject* versions (WS1 stand-in = `errorType` plus a cycle diagnostic). Three of the decisions need mechanisms g4 never researched:
- **Decision 1, lazy defaults.** `defaultArgument` (`types/written/type-arguments.ts:85`) resolves eagerly through `resolveType`, and no lazy type exists anywhere in `checker/types`. `Tag` meaning `Tag<Array<Tag>>` is an infinite type. To represent it you need either an equi-recursive group (the `algebra/recursion` closing that **P2 is rewriting**) or a new `Type` variant, which is the highest fan-in root in the checker.
- **Decision 5, `Self.Child` one level.** g4 §6.5 says accepting it means "splitting the bounds fact": the kind derivation reads only the member-union part. That split is not in the plan.
- **Decision 6, stand-in on the type-match re-entry.** g4 §M2 warns: "A stand-in cannot fix it: `type matches` would answer its stand-in for good and break a valid program" (Tarjan answers the stand-in for every member of the SCC). The plan doesn't say which table holds the stand-in, and B188 must *check clean*, not report.

**Principles:** Step back (justify each abstraction), B.1 (a decision made silently is a defect), and "front-load uncertainty".
**Cost if unfixed:** the implementer invents three designs mid-phase. One of them may land a new `Type` kind or touch P2's closing code with no contract.
**Change:** make P5b phase 0 a design addendum to g4 covering decisions 1, 5 and 6. It should name the mechanism, the table and stand-in placement, the `Type` impact, and whether it touches `algebra/recursion`. Review it before any code is written. If decision 1 needs recursion closing, P5b's default work waits on P2's merge, and the plan must say so.

### 2. Three partitions each add their own "already explained → silent" rule
**Plan lines:**
- P1, "one 'already reported' helper for the ~8 quiet-after-missing sites" and R3 (error-typed → `unknown`).
- P3, R4 "`stops()` in member lookup" (moves `stops` out of `constructs/`).
- P5a, WS4 (misfit → `unknown` in computation).

These are one concept: an operand whose mistake was already reported produces no further diagnostic. There is one existing home, `stops()` in `constructs/expressions/stopped-operations.ts`, with the error-vs-`Never` semantics written in its banner. Done in parallel, P1 and P5a each add an `unknown` mapping in `Computation`, P1 adds a new helper, and P3 moves the existing predicate.
**Principles:** DRY, No double standards, Contain complexity.
**Change:** before forking, state the contract:
- `stops` moves to `types/type/primitives.ts` (owned by P3; P1 imports it from there, stubbing until P3 merges).
- `Computation.of` gets one "operand stops → `unknown`" rule. Its single owner is P1; P5a's misfit variant feeds the same branch.
- P1's "already reported" helper is `cutShort(path)` beside `isMissingName` (g1 Quality 1), and the wording "already reported helper" goes.

### 3. P4's B34 changes what completion offers; P3's B64 sweep depends on it
**Plan line:** P4, "B34 bare variants resolve only through the expected type (§5.3) in binder and checker".

g5 says the fix should also revisit `Linker.visibleAt`, which lists every program variant as visible in every module. Completion reads exactly that, through `completion/visible.ts` → `bindings.visibleAt`. P3 unskips B64, a corpus sweep over bare variants, against today's `visibleAt`.
**Principle:** an unspecified shared contract (the loudest plan finding).
**Change:** pick one:
- **(a)** P4 leaves `visibleAt` untouched and files its editor leak as a row.
- **(b)** `visibleAt` moves to P3, and B64's unskip is sequenced after P4 merges.

Either way, give `visibleAt` a named owner. Also, B34 is a medium binder+checker semantics change, which is not "harness"; consider making it its own partition.

### 4. P1 R4 changes a 7-caller parser primitive, inside a "QA: no" partition
**Plan line:** P1, "R4 cut type arguments, one rule for expression and pattern `<`".

g1 rates R4 medium and "not needed to unflake". It changes `parser.speculate` (`parser.ts:273`, 7 callers, including the indented-value and trailing-lambda dispatch). It also changes how broken `name<…` parses, which completion's placeholder parse consumes (P3).
**Principles:** Stable dependencies, B.5 (structural before behavioural).
**Change:**
- Give R4 its own phase after R1–R3.
- Do the structure first: one "type arguments after a name" decision shared by `postfix.ts` and `patterns.ts`, plus an opt-in acceptance predicate on `speculate`. Don't change `speculate`'s default behaviour.
- Name the parser's precedence and fuzz properties and P3's grammar/completion sweeps in the acceptance. Either give R4 QA or move it to its own tracker row, as g1 recommends.

## CORRECTNESS (plan vs research)

5. **P3, "B64 unskipped as a document-sliced sweep".** g3 says to deal it by **(document, name)**, because `std:prelude` alone takes 48 s against a 20 s per-test limit. Slicing by document leaves prelude in one test that times out. Change the wording to "(document, name)-sliced".
6. **Acceptance is unsatisfiable as written.** "Each item's shrunk reproducer is a deterministic test that was red first" cannot hold for several rows:
   - B104 (not reproducible: close it, delete `offeredByB104`) and B93 (obsolete, test deleted): close them as tracker edits.
   - B193 (already passes): a regression example, which can't go red.
   - B215 and B179 (not reproducible on demand). Use g5's substitutes as their acceptance: the quadratic `_find` mutation goes red, an injected leak goes red, and 20 loaded runs pass.

   P2's "full sweep" has no meaning, because its generator is unbounded; use g2's 20 000 runs. Give these per-item exceptions in the acceptance.
7. **P5b's generator needs P5a's WS3 on the branch.** g4's "never throws" generator over fact positions can reach M3 proposal recursion (B204), which P5a fixes. Sequence the generator run after P5a merges, or the P5b fork chases P5a's bug.
8. **Stale process line.** "P5b waits only for spec decisions": `decisions.md` already holds them. Replace the line with the real dependencies (finding 1 and finding 7).

## PROCESS

9. **Test policy: random sampling of a finite, enumerable set (question; may be load-bearing).** The plan keeps random sampling for the cut-names, operand-site and member properties, and makes `member.test.ts` random again. g1 and g3 measure 16–21% flake per run with a handful of bad sites. These rows accrued exactly that way: B210 was filed by four unrelated phases, and its seeds went stale (4 of 6 in g1). With this policy, the next regression again surfaces as a flake in a stranger's phase.

   If random sampling stays deliberately (to find new bugs over time), the cheap minimum is: on failure, the property prints the site (file@offset plus the cut text), so the row records a durable input rather than a seed. Otherwise use g3's split: sliced sweeps in the slow tier for the operand and member sites, and a fixed seed for statement sites.
10. **Structural commits.** "split `placeholder/index.ts`" (P3) and P5b's single-entry-point dedupe (default resolved in two places; associated `memberOf` in two homes, g4 WS1.2) are refactors. List them as each partition's first, structure-only commit.

## INTEGRATION

Covered by findings 2, 3, 4 and 7. Beyond them, sharing `check.test.ts` "checking is total", `tracker.md` and `docs/reuse/testing.md` across partitions is fine.

## ARCHITECTURE DOC

Not yet affected. P2 changes what `coreUnionOf` is for (update `docs/reuse/types-and-fitting.md` and its TSDoc), and P3 moves `stops`. Each partition should list the reuse/arch lines it owns.

## QUALITY — filed as debt

None. Every finding above is a plan revision, cheapest to fix now.

## Root causes behind the findings

- **"Silent after an explained mistake" has no stated home.** Every consumer re-decides it (8 `isMissingName` sites, `stops`, `Computation`'s unused `unknown`, misfit punned as `exactFit`). So each new consumer forgets it, and today three partitions are about to fix it three ways (finding 2). Name the concept once.
- **Normalization at construction is only half done** across this debt: closing rebuilds without Rule 4 (P2), summaries are deduped but not ordered (WS5), a misfit is punned as an exact fit (WS4), and "built" has two definitions in `recursiveOf`. The partitions fix the instances; the plan's Bar should name the rule so reviewers enforce it.
- **Reproducers stored as seeds.** Seeds of properties over a moving corpus go stale, so rows lose their evidence and get re-filed. The plan's "seed → shrunk-text example" rule fixes the test side. Extend it to tracker rows: keep the shrunk input, not the seed.
- **The plan defers to research where the human overrode it.** The decisions turned three of g4's "reject" designs into "accept" designs, but the plan copies g4's sizing and partition (finding 1). A decision that changes a design needs its design redone, not only its spec text.
