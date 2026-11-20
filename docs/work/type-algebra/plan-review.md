---
description: plan review of proposal 21's plan.md and phases.md against engine-design-v2.md, the proposal and the code — read before revising the plan or forking any of its phases
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, review, plan, proposal-21]
---

# Review: proposal 21's plan (`plan.md`, `phases.md`)

# Round 4: design and plan revised for PR3-1

```
REVIEW: plan
VERDICT: approve (fold PR4-1 in before phase 1 forks)
```

PR3-1 is resolved. Design 8 now strips only concrete types, after substitution, in two places:
`substituted` and lowering's one `concreteIn`, both `withoutDifferences ∘ substitute`. Declared
types are read as written through `lowering/declared-types.ts`, instance keys keep their
differences, and the `T - None` at `Int?` and difference-field rows are in 3b, compiled and run.
AC1 enforces the two single points.

## Should fix

- **PR4-1. Make the strip a property of `declared-types.ts`' API, not a habit of its callers.**
  - **The gap.** Design 8 says every declared type passes through `concreteIn` "on its way to a
    layout". But `declared-types.ts` returns raw types, and nothing checks that each caller then
    calls `concreteIn`. AC1 only checks who calls `substitute` and the checker's methods.
  - **Where it bites.** The type-taking reads are already concrete. `checker.fieldsOf(type)`
    (`check.ts:140`) takes a concrete nominal type and returns its fields substituted by the
    checker. `tables/type-table/layouts.ts:147` lays them out with no substitution in sight, so a
    caller there would have to remember `concreteIn(empty, …)`.
  - **Cost.** One forgotten site, among `struct-values.ts`, `fits/parts.ts`, `keyed-fields.ts` and
    `variant-values.ts`, crashes on `code: Int - 0` at lowering's `unreachable`. 3b's row may
    exercise only some of those paths.

  Fix (make illegal states unrepresentable): `declared-types.ts` exports only concrete readers.
  - Type-taking reads (`fieldsOf`, `variantsOf`, `sharedValueOf` of a concrete type), which the
    checker has already substituted, return stripped types.
  - Declaration-taking reads (`parametersOf`, `resultOf` of a possibly generic declaration) take the
    substitution and return `concreteIn` results.

  No raw declared type then exists in lowering. AC1 gains: no export of `declared-types.ts` returns
  an unstripped type.

## Round 3 status

| Finding | Status |
| --- | --- |
| PR3-1 strip order, lowering's own substitutions | resolved (design 8, phases 1 and 2, AC1, 3b rows) |

## QUALITY — filed as debt

None.

# Round 3: plan, phases and design revised for round 2

```
REVIEW: plan
VERDICT: changes required (one fix, then approve)
```

Round 2 is resolved, apart from one gap in how PR2-2 was fixed.

## CORRECTNESS

PR3-1. **The declaration strip runs before substitution, and lowering substitutes on its own
(design 8, phases 1 and 2).** Design 8 says a checker type enters lowering "in exactly two ways".
`lowering/declared-types.ts` strips declared types as it reads them. Two things break that:
- **Lowering substitutes types itself, 13 times** (`entry-kinds.ts:182,187`, `functions/frames.ts:68,178`,
  `calls/closed-calls.ts:99`, `calls/emit-call.ts:205`, `values/variant-values.ts:95`,
  `calls/waits.ts:217`, `flow/flow-waits.ts:161`, `flow/variables.ts:71`,
  `synthesized/trait-objects.ts:65`, `synthesized/boundary/codecs.ts:50`, `host-externs.ts:75`).
  It applies an instance's or a call's substitution, often to the declared types it just read
  (`entry-kinds.ts` substitutes `parameter.type` and `resultOf`). That is a third entrance, and
  types made there pass no strip.
- **Stripping before substitution gives the wrong layout.**
  - Example: `fn f<T>(x: T - None)` instantiated at `T = Int?`.
  - The declaration entrance strips `T - None` to `T`, then lowering substitutes, so the frame's
    parameter is `Int?`.
  - The body's facts substitute first (`Int? - None` reduces to `Int`, design 4.5) and then strip,
    so the body reads the parameter as `Int`. The two layouts disagree.
- **Call type arguments carry differences too.** `id(x)` with `x: Int - 1` can settle `T = Int - 1`,
  which lowering's own substitutions then produce, unstripped.

Fix: strip only concrete types, after substitution, in one place per kind of reader:
- `lowering/declared-types.ts` returns declared types as they are written;
- step 1 replaces lowering's 13 `substitute` calls with one lowering function,
  `concreteIn(substitution, type)`;
- step 3 makes it `withoutDifferences ∘ substitute`, the same composition as `substituted` in
  `instantiationBy`.

A non-generic declaration goes through it with the empty substitution. Keep the instance keys
as they are, differences included. A type `match` tells `Box<Int - 0>` from `Box<Int>` (design 7),
so `id<Int - 1>` and `id<Int>` may genuinely differ, and stripping instance arguments would be
unsound. Replace AC1's lowering clause with: no lowering module calls `substitute` or the
declaration methods, except `concreteIn` and `declared-types.ts`. Add 3b rows for a field and a
generic parameter `T - None` instantiated at an optional, compiled and run.

## Round 2 status

| Finding | Status |
| --- | --- |
| PR2-1 `literalOrBase`, `insideOptional` homes | resolved (`types/parts/literal-types.ts`; `resolution/calls/`), design 4.4 corrected |
| PR2-2 declared types reaching lowering | partly resolved: one reader of declared types, but the strip comes before substitution and misses lowering's own substitutions (PR3-1) |
| PR2-3 wave 3 shared edits | resolved (5 and 4b sort their own callers; §8.1 split by bullet) |
| Nit: `anyOf`'s return type | resolved (design 3.2 says `AnyType`) |

## QUALITY — filed as debt

None.

# Round 2: the revised plan

```
REVIEW: plan
VERDICT: changes required (two small fixes, then approve)
```

Every round-1 finding is resolved, nits included, and P9 is answered with a reason that holds (the
critical path is 1 → 2 → 4a → 7 either way). What's new: two moves break the checker's layer
order, both from my own round-1 advice, and lowering reads declared types outside the strip.

## QUALITY — must fix

### PR2-1. Stable dependencies — two phase-1 moves break the checker layers, from my round-1 advice

Engine-design review round 1 (finding 7) sent these helpers to the folders of their syntax
callers, without checking every caller. Design 4.4 and phase 1 took them as given.
`checkerLayers` (`.dependency-cruiser.mjs`) orders `types/inference` below
`constructs/closures`, and `constructs/closures` below `constructs/expressions`:
- **`literalOrBase` → `constructs/expressions/literals`.** `types/inference/fillings.ts:18` and
  `types/inference/infer.ts:44` import it, so inference would import a layer above it. Its home
  must be inside `types/`. Construction fits: `types/parts/literal-types.ts` (rank 5), which every
  caller sits above.
- **`insideOptional` → `constructs/expressions/access/`.** `constructs/closures/value-calls.ts:48`
  imports it, and `constructs/closures` sits below `constructs/expressions`. Its home must sit
  below both. `resolution/calls/`, beside `stopped-operations.ts`, fits: it holds the matching
  diagnostic for an operation on an operand that can't take it.

Fix: move them there in phase 1, and correct design 4.4 to match.

## CORRECTNESS

PR2-2. **Declared types reach lowering without passing the strip (design 8, phases 2 and 3b).**
The strip is in `instantiationBy`, so it covers body facts only. Lowering also reads declared types
from the checker directly:
- `checker.fieldsOf` and `variantsOf` in `tables/type-table/layouts.ts:147,168`;
- `values/struct-values.ts:51,71`;
- `functions/fits/parts.ts:194,315`.

A written field `code: Int - 0` is the design's own `json-forms` example (4.6), and phase 3b makes
it writable. That type reaches lowering's `reference`, which phase 2 makes `unreachable`, and the
compile crashes.

Fix: strip once at every place a checker type enters lowering. One option is to make lowering
read declared types through one layout reading, the same `withoutDifferences` as `substituted`.
Correct design 8. Add a struct field and an enum payload of a difference type, compiled and run, to
3b's acceptance criterion.

## Should fix

- **PR2-3. Wave 3's shared edits aren't all declared.**
  - 4a moves the semantic callers of `sameNormalForm` to `equivalent` across the checker. Some of
    those callers sit in files 4b and 5 own in the same wave: `fitting/equality.ts`, and
    `traits/sendability.ts`, `value-kinds.ts` and `json-forms.ts`, which all import `sameType`
    today.
  - The shared-file table says `json-forms.ts` changes only its `optionalInner` import.
  - Fix: either 4b and 5 sort their own callers by design 2.2's criterion, or the table lists 4a's
    edits in their files.
  - Spec §8.1 is edited by both 4a (the variance table, `Fn`) and 4b (a member union in a trait
    bound). Add it to the table.

## Nits

- The pinned `anyOf` returns `AnyType`, while design 3.2 says `Type`. Align the design.

## Round 1 status

| Finding | Status |
| --- | --- |
| P1 kind-table entries | resolved (phase 2's table); the lowering entry is unsafe until PR2-2 is fixed |
| P2 `unions/` interim | resolved (phase 1, AC1); two destinations need correcting: PR2-1 |
| P3 phase 3 against 2 | resolved (3a/3b split, pinned signatures, `AnyType.constraints`) |
| P4 shared files, 3's open end | resolved (3a before wave 3, owner table); wave 3 gaps: PR2-3 |
| P5 uncovered design | resolved (equivalent in 4a, error type in 4a and 7, three rows placed, lowering and editor callers named) |
| P6 criteria | resolved (universe, oracle exclusion, record sweep, 10% and budget bound) |
| P7 B131 run time | resolved (phase 6 lowers the test, row runs) |
| P8 phase 4 checkpoint | resolved (4b split out) |
| P9 why 6 after 4 | answered (fits and joins meet differences; critical path unchanged) |
| Nits | resolved |

## QUALITY — filed as debt

None.

## ARCHITECTURE DOC

No change from this round, beyond what PR2-1 and PR2-2 correct in the design.

# Round 1

```
REVIEW: plan
VERDICT: changes required
```

The phase order follows the design, and structure comes before behaviour. The acceptance criteria
are mostly testable. But the parallel phases share files and surfaces that no contract names. One
phase's acceptance criterion can't be met with the code as it stands. And several things the
design requires have no phase. Paths are under `src/compiler/checker/` unless they start with
`src/`.

## QUALITY — must fix

### P1. Contract — phase 2 can't add its kinds without editing tables in other phases' folders

Phase 1 makes every switch design 2.1 lists into a compile-checked table. Phase 2 then adds `meet`
and `difference`, so nothing compiles until every table has an entry for both. The plan says
phase 2 has "no caller outside `types/algebra/`" and lists only `typeText`'s cases. The tables
that need entries live in folders other phases own:

| Table | Folder | Owned by |
| --- | --- | --- |
| `typeChildren`, `withTypeChildren`, `structureKeyOf`, `spelledKindKey` | `type/`, `identity/` | phase 2, implicitly |
| `heldPartsOf`, finiteness `holds`, `isDisposable`, `ownSendability`, `json-forms#form` | `types/properties/`, `traits/`, `rules/boundary/` | phase 5 |
| `matchParts` | `resolution/type-matches/` | phase 6 |
| lowering's `reference`, `ownKeyType` | `src/compiler/lowering/` | no phase |

Fix: phase 2 owns the final entry in every table, with the design's semantics:
- a key that sorts a meet's parts;
- a meet folding as its stronger side, a difference as its `of` (design 4.6);
- lowering treats both as unreachable (design 8);
- a difference matched whole meets its `of`'s case (open point 12, approved).

Phases 5 and 6 then build on those entries. List the tables in phase 2's scope, and in its
acceptance criterion.

Cost if unfixed: phase 2 stalls at its first compile, or ships placeholder entries that phases 5
and 6 each fill in their own way.

### P2. B.5 and Stable dependencies — phase 1's dependency-cruiser criterion can't be met with `types/unions/` left as is

Phase 1 ends by switching the sublayer order on "with no per-file exception". `unions/` survives
phase 1, and nothing gives it a rank. No rank works:
- `unions/widening.ts` imports `parts/type-parts.ts` (rank 5), while `parts/type-parts.ts` imports
  `unions/unions.ts`. That's a folder cycle.
- `unions/common-type.ts` imports `fitting/holds.ts` (rank 7), but `parts/` and `written/` (rank 5)
  import `unions/`.

Fix: phase 1 also moves these, as pure moves the design already gives a destination:
- `widening.ts` → `parts/widening.ts`;
- `common-type.ts` → `fitting/join.ts`;
- the helpers that aren't algebra: `writtenLiteral` → `written/`, `literalOrBase` →
  `constructs/expressions/literals`, `insideOptional` → `constructs/expressions/access/`.

Phase 4 lists these moves today, but they are structure inside the behaviour phase. Then give
what is left of `unions/`, today's union constructor, rank 4 until phase 4 replaces it. Name that
as a bounded interim with two `unionOf`s: phase 2 adds `algebra.unionOf`, used by nothing, and
phase 4 deletes the old one.

### P3. Contract — phase 3 against phase 2: no stub, a behaviour change brought forward, signatures not pinned

- **No stub path.** Phase 3 "codes against" `meetOf`, `differenceOf` and `anyOf` before phase 2
  lands, but nothing says how it compiles meanwhile, or who owns `types/algebra/index.ts`, which a
  stub would create. Two partitions creating one file collide at merge.
- **`anyOf` belongs to phase 4.** Design 4.5 and the plan's phase 1 hold the raw `any` sites until
  phase 4, because dropping implied traits changes verdicts. Phase 3 resolving written `any(…)`, and
  the bare `any X & Y` already in code, through `anyOf` brings that change into wave 2, without
  B135's row.
- **The signatures aren't pinned.** Design 3.2 writes `rules` for "the `Pick<TypeRules, …>` it
  reads" without naming the members. `anyOf(traits, …)` leaves the parameter type open, and the
  design says `AnyType.traits` while the code has `AnyType.constraints`.

Fix: split phase 3.
- **3a, after phase 1:** parser, words, printers, formatter, grouping handoff, VS Code grammar and
  respelling. It needs nothing from phase 2.
- **3b, after phase 2:** resolution of written `&`, `-` and `any(…)`. Written `any(…)` builds
  through today's constructor until phase 4 moves the raw sites. 3b's rows are QA'd at its end.

Pin the full TypeScript signatures of the three functions in plan.md, the `Pick` members included,
and settle the field name.

### P4. Contract — undeclared shared files, and phase 3 running open-ended

- **Phase 3 has no "before" edge.** The merge review is the only thing after it, so phase 3 can run
  beside phases 4–7. Its respelling of about 157 `.test.ts` strings and the `.ista` tests then
  collides with the test expectations phases 4, 6 and 7 change. So do its spec sections:
  - §4.2: phases 3 and 4;
  - §8.1: phases 3, 4 and 7;
  - §10.2: phases 3 and 4;
  - §11.3: phases 3 and 6.

  Fix: phases 4 and 5 start after 3a has landed.
- **Shared files with no owner.** The plan names only `type-text.ts`. Assign an owner to each of
  these, or list the edit the non-owner may make:

| File | Phases | What collides |
| --- | --- | --- |
| `rules/boundary/json-forms.ts` | 4, 5 | phase 4 deletes `optionalInner`, which it imports; phase 5 owns the file |
| `wiring/program/program-type-rules.ts`, `program-kinds.ts`, `program-checker.ts` | 4, 5 | `meets` replaces `absorbs`, and the absorbed table goes; phase 5's folds register their tables |
| `surface/checked-pattern.ts`, `wiring/body/facts/instantiation.ts` (`instantiatedPattern`), `surface/checked-body.ts` | 6, 7 | phase 6 reshapes pattern facts; phase 7 rewrites every fact table on settle |
| `constructs/expressions/operators/decided-conditions.ts` | 6, 7 | phase 6 builds the one 5421/5422 producer; phase 7's "callers stay silent on a warning" edits the same callers |
| `docs/reuse/types-and-fitting.md`, `docs/arch/architecture.md` | 4, 5, 6, 7 | each phase edits its own lines |

### P5. What the design requires that no phase covers

- **The semantic callers of `sameType` moving to `equivalent`** (design 2.2, 3.2). Phase 1 says
  "sorted by design 2.2's criterion", but `equivalent` doesn't exist until phase 2, and moving a
  caller to it changes behaviour. Phase 1 renames only. Phase 4 moves the semantic callers, by the
  criterion, with the row below.
- **The error type meaning an error again** (design 2.1; it means 11 things today). No phase has
  it in its scope or acceptance criteria.
- **Three of proposal 21's rows are in no phase:**
  - `(fn(Int) -> Int?) & (fn(String) -> Int)` gives `fn(Int | String) -> Int`. Put it in phase 3b.
  - `Tag<String - "">` gives `"str"`. Put it in phase 6, with its difference-meets-`of` rule.
  - `(Int, String | Bool)` where `(Int, String) | (Int, Bool)` is expected is accepted. Put it in
    phase 4.
- **Lowering and editor callers** (design 8): `holdsNone` → `mayBeNone`, and `signature-help.ts`'s
  `presentType` → `presentPart`. Phase 4's deletions force them, but no phase names them, so
  phase 4's QA won't check lowering.

### P6. Falsifiable criteria — four gaps

- **AC2's "finite universe" isn't defined.** A small universe passes trivially. Require it to cover
  every descriptor component (design 3.4):
  - bits;
  - intervals;
  - finite and cofinite strings;
  - one-element tuples;
  - a nominal type with an invariant argument;
  - an enum with an empty variant;
  - an extern type;
  - functions differing in passing, marks and packs;
  - `any` with trait sets;
  - type parameters;
  - a recursive type.
- **AC2's oracle checks against a matcher that phase 6 changes.** Today's matcher sees through
  `(T,)` (B131: `x is none` on `(None,)` is "true at run time"). Proposal 21 makes tests membership
  only in phase 6. In phase 2, the oracle disagrees with a correct algebra on one-element tuples.
  Exclude them until phase 6, or move that part of the oracle criterion to phase 6. Also say how
  the oracle reads a meet or a difference that has no syntax yet: by composing tests (`v` is in
  `A - B` when it matches `A` and fails `B`).
- **AC7 misses the record-rewrite invariant.** No fact table may hold a `variable` once its block
  has settled (design 6.2), or lowering meets one. Make it a sweep over the corpus.
- **No phase has a performance criterion.** Phase 4 puts the algebra under every union built.
  Add two measurable bounds:
  - the golden sweeps' check time within a stated percentage of main's;
  - no corpus program answers `budgetAnswer`.

## QUALITY — filed as debt

None. Every finding is in this plan's own scope.

## CORRECTNESS

- **P7. B131's run-time half has no owner.** The row changes a run-time result, yet phase 6's
  folders leave out lowering. Confirm that lowering follows the checker's recorded selection, or add
  the lowering unit to phase 6. Either way, the row's `.test.ista` case must run the program, not
  only check the warning.

## Should fix, and questions

- **P8. Phase 4 is examined only at its end.** Design §12 orders it as groups, one per commit, each
  with its rows. Add a review checkpoint after the first group: relations and fit on `isBelow`,
  which set the pattern the rest copies. Alternatively, move Rules 12, 14.2 and 14.3 (conformance
  and the equality construct, folders phase 4 otherwise doesn't touch) into a phase of their own
  beside phase 4.
- **P9. Question: why does phase 6 wait for phase 4?** Phase 6 needs phase 2's `meetOf`,
  `differenceOf`, `constructorsOf`, `sampleOf` and `isEmpty`. Phase 4 only touches its ground
  through `unionOfNormalized` (in `remaining.ts`) and `unions/equality.ts`.
  - `decidedEquality` is split between 4 and 6 either way: phase 4 dissolves `unions/`, and phase 6
    replaces it with the one producer.
  - If phase 6 owns both, it can run in wave 3 beside phases 4 and 5, which makes the critical path
    one wave shorter.
  - If the wait is load-bearing, state why.

## Nits

- AC2's "nothing outside `types/algebra/` calls it" is contradicted by the table registration in
  `programTypeRules` and the strip in `substituted`. Say "no verdict reads it yet".
- AC5's "one walker remains in `properties/`" should say "in the checker". The walkers in
  `rules/parametricity/opaque-types.ts` and `value-kinds.ts` live outside `properties/`. The
  Definition's `reachesDisposable` is exempt (design 4.6).
- Phase 7 leaves out design 6.2's "hovers read the settled block".

## ARCHITECTURE DOC

No change from this review. Each phase's doc list in `phases.md` covers design §14. With P2, the
architecture doc's interim note on `unions/` belongs to phase 1.
