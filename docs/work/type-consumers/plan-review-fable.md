---
description: cold plan review of type-consumers (plan.md, phases.md) at type-algebra a427c5f4, asked whether the plan is worth its effort and what would make the type algebra better — read before forking any phase
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, plan, type-consumers]
---

# Type consumers — plan review (Fable)

```
REVIEW: plan
VERDICT: approve with changes
```

A second witness, not an instruction: validate each point against the code and decide yourself.
Checked against the code at a427c5f4; nothing was run. I read the earlier reviews only after
forming these, and do not repeat what they settled.

**Is it worth the effort?** C: yes. B's folds and bug fixes: yes. B's `Decomposed` type, A1's
collapse respelling and the textual boundary test: not as written. They move or rename complexity
without removing it, and the acceptance criteria would pass with nothing deleted. The changes below
are what turns "does not grow" into "is visibly smaller and harder to get wrong".

## QUALITY — must fix

1. **No double standards — `Decomposed` is a second shape for `Type.kind`** (`phases.md` B,
   Decomposition). Arm by arm it is a rename: meet→`parts`, difference→`without`, union→`members`,
   `any`→`any`, computed→`computed`, error→`error`, parameter|variable→`parameter`, the rest→
   `laidOut`. The only knowledge it adds is "unfold first", which `unfolded` already is. A consumer
   writing `decomposed(t).kind === 'parts'` leaks exactly what `t.kind === 'meet'` leaks, and the
   boundary test (which bans the spelling `meet`) passes on the rename. The plan's own research says
   an apparent type consumers must remember to call is what leaks, and that questions are what work.
   The knowledge worth one home is the *combination rule*, and it is written three times today:
   `meetFieldType` (`struct-keys.ts:250`), `fieldOf`'s `meetOfAll` over requirers
   (`known-fields.ts:57`), `tupleItemsOf` (`algebra/layout.ts:57`); and five table pairs repeat
   "ask each guaranteed type".
   Direction: no new union. One combinator beside `guaranteedTypesOf` — "ask the question of each
   guaranteed type, laid out; combine" — which the field, item and key questions and the five
   tables all call; the tables become `Record<Exclude<Kind, 'meet' | 'difference' | 'recursive'>, …>`
   and lose ten entries and three `guaranteed…` helpers. `LaidOutType` is the part worth keeping
   (finding 3).
   cost if unfixed: a parallel vocabulary for type kinds that every later consumer must learn, a
   converter owned on both sides, and a boundary that is satisfied by renaming.

2. **DRY / B.7 — B adds entry points and deletes none.** `guaranteedTypesOf` and `outerLayoutOf`
   "become views" (9 and 18 callers stay), `fieldTypeOf` and `keysOf` "keep their signatures",
   `storedFieldOf`, `namedFieldRead`, `structFieldOf` "read the fold". After B a reader has
   `unfolded`, `outerLayoutOf`, `guaranteedTypesOf`, `decomposed` and the folds: five ways to ask
   one question where there were three. "Production code does not grow" passes with every old route
   still exported.
   Direction: replace that criterion, for B and C, with a deletion list — the exported names that no
   longer exist or are no longer exported after the phase (`tupleItemsOf`, `storedFieldOf`,
   `meetFieldType`, `typeShape`, `laidOutAs`, the `guaranteed…` trio, two of the three layout
   predicates, `readOnlyPart`'s own walk) — and "production lines fall". Falsifiable by grep, and
   it is the proof the effort bought something.
   cost if unfixed: the feature merges green while the scattered routes that caused bugs 1, 2 and 4
   all survive beside the new one.

3. **Make illegal states unrepresentable — the wall is a file list and a text grep**
   (`phases.md` Boundary test). It guards only files B already fixed. The research finding was 130
   files that test only concrete kinds and fall silently to "no"; an opt-in list cannot catch the
   131st, and bugs 2 and 4 were exactly unlisted consumers.
   Direction: let the compiler hold the wall. Give the raw accessors the narrowed parameter:
   `tupleElements(type: LaidOutType)`, `fieldsOf`/`fieldNamed(type: LaidOutType)`, with
   `outerLayoutOf` returning `Exclude<Type, RecursiveType | DifferenceType>` and `concreteIn`
   returning the laid-out type. A site holding a plain `Type` then does not compile until it asks a
   fold or narrows; legitimate concrete sites (packs, lowering after `concreteIn`) already hold the
   narrow type. No file list, no regex over `meet:` keys, and it reaches all 16 `tupleElements`
   callers, not the migrated few. Keep a small test only if something stays inexpressible in types.
   cost if unfixed: the next consumer repeats bug 2, and the test's list becomes a document nobody
   updates.

4. **Unspecified shared contract — bug 3 sits inside B's wall but belongs to C.** C fixes
   `completion/places/patterns/pattern.ts`, which must see a difference's left side and its `minus`
   (`any(Shows) - Int`: offer conformers, not `Int`). B's boundary test covers all of
   `src/editor/language-service/completion/` and bans `difference` kinds and `outerLayoutOf` there.
   The two run in parallel, and no export is named for C to call.
   Direction: name it in `phases.md` (C's `constructorsTaken`, or a checker operation C owns), or
   exclude that file from B's guard. Finding 3 removes the conflict altogether.
   cost if unfixed: both partitions green alone, red at merge.

5. **Uncertainty front-loaded — two contracts are deferred into their phases.** (a) "B writes down
   each caller's question" for `isOpaque`/`awaitsInstantiation`/`layoutDecided`: the callers are 18,
   2 and 2 files, an hour of reading, and the result decides names that `phases.md` declares fixed.
   Their home is also already there: `types/algebra/layout.ts` is the module for "what a value is
   laid out as"; `types/type or types/parts` splits it again. (b) C's "where A1 left `remainingOf`
   on `reading(rules)` and a retry reaches it … otherwise" is an acceptance row with an unanswered
   `if`. Answer both now and write the predicate names and the single row down.
   cost if unfixed: an implementer decides a shared name mid-phase, and a reviewer cannot tell
   which branch of the row applies.

6. **Cohesion / SRP — the field fold has no single home.** "The decision lives in `known-fields.ts`
   (with `struct-keys.ts`)", builders with decisions stay in `surface/checked-field.ts`
   (`namedFieldRead` reads `outerLayoutOf`, `isOpaque` and a meet kind itself), and surface reaches
   back through a new `CheckerContext` operation. That is one rule in three files and an
   indirection added to keep it so. `struct-keys.ts` is at 385 lines; folding items, keys and write
   reasons in breaks the 400 limit unplanned.
   Direction: `surface/checked-field.ts` keeps the types only (`FieldRead`, `FoundField`); the
   decisions (`namedFieldRead`, `structFieldOf`, `storedFieldOf`, the write rule from `places.ts`,
   `tupleItemsOf`, `fieldTypeOf`, `keysOf`) move into one folder, `types/traits/fields/`, and the
   context operation is not needed. `namedFieldRead` has one caller outside the fold.
   cost if unfixed: the feature whose goal is "one home per question" ships its main question
   across three files and two layers.

## QUALITY — should change

7. **A1's collapse buys little as specified.** Four behaviours stay four (`mustHold`/`mayHold` ×
   `'holds'`/`'fails'`), every site "reproduces its current answer", and about 30 `isYes(x)` become
   `mustHold(x, 'fails')`, 15 of them inside the algebra where the reading is not a site's choice.
   The only behavioural content — which readings are wrong — is deferred (C's coverage, the two
   "may hold none" sites "stated"). The table also shows the reading is orthogonal to must/may (the
   budget column is identical in both rows), so a default exists: `'fails'` is what a site means
   when it never consults `rules`. Direction: either keep the 2×2 but make the acceptance a
   per-site table with the *intended* reading and one line of why (so wrong ones surface now), or
   do only the renames in A1 and let C change coverage. As written it is ~25 files of churn that
   proves nothing.

8. **Single source of truth — C specifies two caches before any measurement.** `constructorsTaken`
   "is an entry in the dependency-tracked table keyed by both spelled keys", and `outsideShape` is
   "memoized per `longer` within one match". `typeShape` is uncached today. Move the pure function
   first; add a cache only if the merge's 10% row fails, and then keyed by its inputs only.

9. **One representation per meaning — `Taken.members` still carries two meanings** ("members of
   part taking holds wholly; of an open part, the testable values taking names"). If patterns map
   both identically, say so and drop the second clause; if not, give the open part its own variant.
   A question, not a defect: an earlier round shaped this.

10. **Rows are examples; the project asks for properties.** Every acceptance row is one program.
    The universe and naive oracle already exist (`types/algebra/naive.test-kit.ts`,
    `universe.test-kit.ts`, `laws.test.ts`). Add laws (see below); they are what makes "agree by
    construction" in C and "keeps today's results" in B falsifiable beyond the listed cases.

## Additions that would make the type algebra better

- **Laws tying consumers to the algebra** (fast-check over the existing universe):
  field of `A & B` ≡ meet of the parts' fields; field, items and keys of `A - P` ≡ those of `A`;
  `k` is in `keysOf(t)` exactly when `fieldType(t, k)` is not the error type (bug 1 as a law);
  `constructorsTaken(part, taking)` agrees with the naive oracle's `part ∩ taking`; for every
  `Take`, `surely` is below what its matrix row covers; what `remainingOf` leaves equals the
  subject less the union of `surely`.
- **`constructorsTaken` and `differenceOf` should share their per-member rule**, not sit beside
  each other: `differenceOf` already filters `membersOf(minus)` by disjointness (`index.ts:242-258`)
  and `typeShape` filters members by `isBelow`. If `differenceOf` is expressible over
  `constructorsTaken` (or both over one split), state it; "beside" permits a second copy.
- **"May hold none" has one algebra question and a hand-written second**: `unwrapped.ts:28-31`
  re-derives per member what `mayBeNone` answers for the type. Fold it into the algebra's question
  and the two divergent readings (R2-5) become one site instead of two "stated" ones.
- **Layout questions in one module**: `withoutDifferences`, `outerLayoutOf`, `layoutDecided`,
  `awaitsInstantiation` answer "what is this laid out as, and is that decided" from four files in
  four layers. `types/algebra/layout.ts` (or `types/type` where no rules are needed) is the home.
- **Typed laid-out result from the algebra's edge** (finding 3): `concreteIn`/`withoutDifferences`
  returning a type that cannot be a difference makes lowering's "unreachable" arms compile-time.

## CORRECTNESS

1. The truth table matches the code: `isYes` = `mustHold(·,'fails')`, `holdsNow` =
   `mustHold(·, reading)`, `!isNo` = `mayHold(·,'holds')`, `!rulesOut` = `mayHold(·, reading)`
   (`answers.ts:42-73`). 47 production calls in 23 files, as the plan says.
2. B's "every existing test unedited" for the structural step conflicts with deleting or narrowing
   helpers that tests import (`tupleItemsOf`, `guaranteedTypesOf`). Allow the same mechanical-rename
   edits A1 allows.
3. A2 is sound and rightly isolated; `relate.ts`/`equal.ts` do answer `pendingAnswer` only for
   computed types today.

## Process

- The wave shape (A1‖A2, then B‖C) is right, and A1 taking every rename removes the file overlap.
- B is the largest phase and holds the least-specified work (finding 5); with findings 1–3 applied
  it shrinks to: combinator, `fields/` folder, typed accessors, three bugs. Without them, split the
  layout predicates and five tables into their own structural phase.
- QA and review on every phase is proportionate: fields, writes and coverage are soundness.

## Root cause

The plan treats the problem as "consumers see too many kinds" and answers with a new view of the
kinds plus a test that polices spellings. The code says the problem is narrower: one rule — a value
of a meet is a value of each part, of a difference a value of its left side — is applied by hand at
each question, and raw accessors accept types that rule has not been applied to. Fix those two
things (one combinator; accessors typed to refuse an undecomposed type) and most of the listed
machinery — `Decomposed`, the allow-list, the context operation, the "views" — is not needed, and
the result is smaller than today instead of "not larger".

## ARCHITECTURE DOC

Needs, before wave 2: the home of the field fold and of the layout questions, the typed-accessor
rule if adopted, and `docs/reuse/types-and-fitting.md` pointing at the folds instead of the raw
helpers. No debt filed: nothing here is code yet.

**Verdict: approve with changes.** A1 (renames), A2 and C may fork after findings 4, 5(b), 8 and 9
are one-line edits in `phases.md`. B should not fork until findings 1, 2, 3 and 6 are decided.

# Round 2 (revised plan at a64df5a4)

```
REVIEW: plan
VERDICT: approve with changes
```

Second witness again: validate and decide yourself. Nothing was run.

**Worth the effort now?** Yes. B is a different phase: no parallel view of the kinds, a deletion
list, one folder for fields, two more real bugs found by answering the deferred question. The
remaining points are contract precision, not direction.

## Round 1, resolved

- 1 (`Decomposed`): gone; one combinator beside `guaranteedTypesOf`, with the four sites it does not
  serve named. Resolved.
- 2 (deletes nothing): "Gone after B" list and "production lines fall". Resolved.
- 3 (wall): `outerLayoutOf`'s return and `fieldsOf`/`fieldNamed` typed; `tupleElements` kept as a
  probe with the evidence (packs may be parameters; a guard compiles back to a silent no), plus a
  small test. The research answers my claim and I accept it. Resolved.
- 4 (bug 3 seam): C owns `completion/places/patterns/`, outside B's test. Resolved.
- 5 (deferred contracts): three predicates named with callers; the retry row has no `if`. Resolved.
- 6 (field home): `types/traits/fields/`, no context operation. Resolved.
- 7 (A1): intended-reading table in A1's report. Resolved.
- 8, 9, 10 (caches, `Taken.members`, laws): resolved.
- Algebra additions: laws, the shared split, `unwrapped` over `mayBeNone` taken. Layout questions
  in one module declined with a reason (`openKeysIn`'s layer). Fine.

## New — fix before B forks

**R2-1. Contract — `askGuaranteed` does not say how deep it goes.** `ask: (laidOut: Type)`, "each
laid out (`outerLayoutOf`)". For `(A & B) - P` the one guaranteed type is `A & B`, and laid out it
is still a meet: `ask` receives the kind the tables no longer have an entry for
(`Exclude<Kind, 'meet' | 'difference'>`). Either it runs to a fixpoint or each `ask` recurses by
hand, which is the copy the combinator exists to remove. Direction: state the fixpoint and type it,
`ask: (laidOut: Exclude<Type, MeetType | DifferenceType | RecursiveType>) => A`; the tables then
drop `recursive` too. This is the signature every rewritten table depends on.

**R2-2. One meaning per name — `knownByConstraints(type)` beside `knownConstraints(checker, type)`**
(11 callers). One letter apart, a predicate and a list, read by the same files. A1 exists to remove
exactly this. Rename the predicate for its question (`readsThroughConstraints`, or similar); it is
also `askGuaranteed(type, isOpaque, some)`, so say it is derived, not a second rule.

**R2-3. Under-verification — two predicates change for every caller; rows cover three.**
`awaitsInstantiation` gains the meet and `knownByConstraints` replaces `isOpaque` at about 16
sites. Rows exist for type matches (bug 6), shortfalls (bug 7) and keys (bug 1). Unrowed and
changed: conformance and witness closing (`conformance.ts:322`, `witness-closing.ts:140`),
`program-type-rules.ts`' `unsolved`, `sendability.ts`' `'depends'`, `known-constraints.ts`' field,
associated and mapped rules, `places.ts:203`, the editor's hover. And B163 is filed out of scope
while the predicate change alters that very site. Direction: per caller, a row or "answer
unchanged, because …"; decide B163 in or out and make the code match (a caller kept on the old
answer needs its own stated reason, not a silent exception).

## Should change

**R2-4. The combinator is stretched at two sites.** `value-walk.ts`' `partsByKind` returns the parts
themselves; that is `guaranteedTypesOf`, and routing it through ask-and-combine lays the parts out
first, which changes the nodes on the walk's cycle path. `json-forms.ts` uses it for a meet only (a
difference keeps its own form), so that table cannot drop `difference`. Leave the first on
`guaranteedTypesOf`; say the second keeps its difference arm.

**R2-5. Items lost their contract in the rewrite.** The earlier text gave tuple items the same
`write` answer as fields. Now `tupleItemsOf` moves into the folder with no stated signature, while
`readOnlyPart` refuses `TupleElement` steps too. State what the item read returns.

**R2-6. Bug 6 is A2's class, not B's.** "A meet over an unknown type answers not yet, never no" is
bug 5's sentence, in type matches instead of inference; it needs only `awaitsInstantiation`'s meet
and none of the field folder. B is still the largest phase. Consider moving the predicate change
and bug 6 into A2 (wave 1); B then starts on predicates already fixed. A suggestion, not a blocker.

**R2-7. The field laws need a universe that has fields.** `universe.test-kit.ts` today builds
primitives, literals and tuples over `T`; "a field of `A & B` is the meet of the parts' fields"
quantifies over nothing until structs, shapes and a struct-constrained parameter are in it. Name
that extension as B's, or the law passes vacuously.

## Process, architecture

Waves and ownership stand; the note that `outerLayoutOf`'s narrower return compiles at C's sites is
the right seam statement. `architecture.md` before wave 2: add the combinator's fixpoint rule and
the renamed predicate. No debt filed by me; B162 and B163 are in the tracker.

**Verdict: approve with changes.** A1, A2 and C may fork now. B forks once R2-1, R2-2 and R2-3 are
written into `phases.md`; R2-4, R2-5 and R2-7 are one-line edits.
