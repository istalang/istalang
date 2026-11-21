---
description: review of phase 3b (written operators) of proposal 21, rounds 1 to 3 (round 3 over 42c02cca..d6f89f17) — read before fixing phase 3b or re-reviewing it
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, proposal-21, type-algebra, phase-3b]
---

# Phase 3b review

## Round 3, docs (953a09b9..d6f89f17)

REVIEW: phase 3b, round 3 docs
VERDICT: approve

- R3-1 **resolved.** `MembersRequirement` states that `on` may be a meet over a type not known
  yet, called as a union's member is.
- R3-2 **resolved.** `TraitObjects`' TSDoc sits on `TraitObjects` again, and `MetField` keeps
  its own.
- R3-3 **resolved.** The `check` row says a `requirement` call may be one a meet over a type not
  known yet meets through its parts, closed into a dispatch on the one type its instance is.

Open and not blocking:
- Round 1's question 5 (on a field required twice, the first trait wins silently) is for the
  tech-lead.
- Debt is tracked as B150 (with phase 6's `coverOf`) and B151 (the shape of "which constraint").

## Round 3 (42c02cca..953a09b9, on type-algebra 24346a14)

REVIEW: phase 3b, round 3
VERDICT: changes required, docs only. Three comment or doc fixes, no code change; approve once
they land.

### Round 2 status

| Round 2 finding | Status |
| --- | --- |
| R2-1: lifetimes reads `instantiated` as nothing | **Resolved** (5cb6ae3e). `fitConversions` is an exhaustive switch, and `instantiated` puts `from` into each `any` of `to` as a member not known yet, which the instantiating call names. It has a lifetimes row, "a meet put into an any". I also probed a meet inside a tuple, `(any Bad & T, Int)` into `(any(Bad), Int)`, and a meet into `any(Bad)?`: both are found. |
| Nit: the map named `computed` holds meets | **Resolved** (`madeKnown`). |
| Nit: the deleted fast path in `requirementsMentioned` | Not addressed. Minor; it can stay. |
| Round 1, question 5 (a field required twice, the first wins) | Still **open**. It is a spec question for the tech-lead and doesn't block. |

What is sound in 5383b7b4:
- A meet's requirement now takes the existing `members` origin, so a meet whose instance meets
  the trait only through its variance converts as a union's member does.
- Field reads on a known type go through `TraitObjects.fieldMeeting`, built from
  `memberWitnesses` and `memberFieldTypes` over `traitAsAny`. That reuses existing code
  instead of adding a third path.
- `readMetField` is now the one home of "read, then convert where the met instantiation
  differs", which `anyFieldEntry` and `partRead` both call. Before, only the `any` entry
  converted.
- The meet branch in `witness-closing.ts` is gone with its reason.

### QUALITY — fix now (docs)

R3-1. **Readability (scout rule): `MembersRequirement`'s doc still says "a union".**
- `surface/resolved-call.ts` documents `on` as "a union whose members each meet it… or the one
  type an instantiation's substitution collapsed it into".
- Since 5383b7b4, `requirementsOn` also gives a meet this origin (`known-constraints.ts`). It
  is the same meaning, "call each own type's witness, converting through variance", but the
  surface type's doc no longer says so.
- On a high-fan-in surface type, a doc narrower than its use reads as punning.
- **Fix:** state that `on` may be a meet over a type not known yet, whose instance meets the
  trait as a member does.

R3-2. **Readability: `TraitObjects` lost its TSDoc.**
- In `check.ts`, the new `MetField` interface was inserted between `TraitObjects`' doc comment
  and `export interface TraitObjects`.
- So "How values of `any` types are called, read and taken apart…" now dangles above
  `MetField`'s own doc, and `TraitObjects` has none.
- **Fix:** move `MetField` above that comment, or below the interface.

### ARCHITECTURE DOC

R3-3. **Needs one update.** The `check` row's `ResolvedCall` description
(`docs/arch/architecture.md`) says a `requirement` call is "…or one a trait requires that a union
meets through its members, held as the `any` type of that trait…". Add a meet over a type not
known yet, closed alike.

### CORRECTNESS

- None. The phase's test files and the lifetimes witness tests pass (77, plus B150's expected
  failure).

## Round 2 (a1b04bf8..42c02cca)

REVIEW: phase 3b, round 2
VERDICT: changes required (one small must-fix, R2-1)

### Round 1 status

| Round 1 finding | Status |
| --- | --- |
| 1. `parts` with two meanings | **Resolved**, except R2-1. Its own kind (`instantiated { from, to }`); `substitutedFit` resolves it once, through `Substituted.fitOf`; lowering and computation treat it as `unreachable`; the pre-fit in `partsConverted` is gone; `reshapes` takes it on purpose, with a comment. |
| 2. `isTestable` contract vs code | **Resolved.** `isTestable` refuses an instance, doc and code agreeing, and `differenceOf` asks it only of what overlaps the left side. The form check is a compile-checked `Handlers` table (`written/pattern-forms.ts`), so `Int - Point["x"]` is refused again. B150's row is an `it.fails`, tracked. |
| 3. Two shapes for "which constraint" | **Filed** as B151, with its reason: an index doesn't survive instantiation at an `any`, but the constraint does. Accepted as debt. |
| 4. `layoutDecided`'s own cache | **Resolved** (`memo`). The move beside `withoutDifferences` wasn't taken; acceptable. |
| 5. A field required twice | Duplicate listing **resolved**. The question (the first constraint wins silently on `x.take`) is still **open**. |
| B149 (no owning phase) | **Resolved**: fixed in ae6d490f. A meet brings its parts' requirements, as a computed type does (`meetsIn`, `knownConstraints`, witness closing). I probed a type parameter's bound through a meet, `fn p<T is Named>(x: any(Aged) & T) -> String: needsName(x)`, and it runs. |
| Nit: `operandText` | **Resolved** (banner). |
| Architecture doc, reuse line 65 | **Resolved.** |

### QUALITY — must fix

R2-1. **The new kind isn't handled everywhere: static lifetimes reads `instantiated` as "puts
nothing into an `any`"** (`rules/lifetimes/dispatch.ts` `fitConversions`; PLAUSIBLE).
- `fitConversions` is an if-chain over `any`, `parts` and `shape`, then `none` into a union, and
  `[]` for everything else. It is not an exhaustive switch, so the new kind compiled straight
  into `[]`.
- **Where it bites.** A generic body that converts a meet or difference into an `any`, such as
  `fn g<T>(x: any Stringable & T) -> any(Stringable): x`, records an `instantiated` copy.
  Lifetimes checks each value put into an `any` "where the value is put in"
  (`analysis/operations.ts` `convertedIntoAny`), and `#calleesOf` reads the witnesses converted.
  Here it sees none: neither the "named by each instantiating call" path a type parameter's
  member takes, nor the instance's witness.
- **Why this is a defect.** Round 1 asked for "every exhaustive switch must state what it
  means". This reader escaped only because it isn't a switch.
- **Fix.**
  - Make `fitConversions` an exhaustive switch.
  - Give `instantiated` the conversions of `from` into `to`, as a member not known yet. That
    defers to the instantiating call, as a type parameter's member does.
  - Add a lifetimes row with a meet put into an `any`.

### QUALITY — nits

- `resolution/choosing/candidates.ts` `requirementsMentioned`: the map named `computed` now also
  holds meets. Rename it (E: rename where semantics changed).
- Its fast path, "Most calls' arguments mention none; every call asks", was deleted with no
  replacement. Every call now builds three empty collections. Was that intended?

### CORRECTNESS

- R2-1 above. The phase's two test files pass (59, plus B150's expected failure).

### ARCHITECTURE DOC

Accurate for this round: the checker-surface list names `one-element-tuples.ts`.

## Round 1 (f940380d..ca93b898)

REVIEW: phase 3b
VERDICT: changes required (one must-fix, finding 1)

Reviewed: the five commits f940380d..ca93b898. The worktree's uncommitted edits to
`resolve-type.ts` and `type-operators.test.ts` are commented on only where they bear on finding 2.
Behaviour is QA's (`phase-3b-qa.md`: B149, B150), and isn't repeated here.

**Correction to my partial report.** Its must-fix ("testability has two homes") overstated the
case. A syntax check (what a type pattern writes) beside a semantic one (what a test tells apart)
is a legitimate split. The real defect is narrower; it is now finding 2.

What is sound: B140 got its own commit ahead of the feature. Structure came before behaviour
(`entity-types.ts`, `one-element-tuples.ts`). The `withDifferenceField` patch is gone, the extern
keys spell both operators, and the tracker files B149 to B151.

### QUALITY — must fix

1. **One representation per meaning (AGENTS.md), No double standards: a `parts` fit now means two
   things, and "the fit as an instantiation makes it" has two homes.**
   - **What changed.** `fit/index.ts` `undecidedFit` records `{ kind: 'parts', to: expected }` for
     any value whose layout an instantiation decides. That covers `T - None` into `T`, and
     `T & any(Stringable)` into `any(Stringable)`, which at `T = Int` is an `any` entry, not a
     conversion of parts. Lowering's `partsConverted` (`lowering/functions/fits/index.ts`) now
     opens with a fresh `fitOf` at the instance types, and applies whatever that fit is.
   - **Two meanings, two homes.**
     - `parts` meant "rebuild part by part" (`fitsByParts`, "reached only through a match",
       `docs/reuse/types-and-fitting.md`). It now also means "decided at the instance".
     - The reuse index states both, on lines 27 and 65, and they contradict each other.
     - The checker already derives a recorded fit's instance form in one place,
       `wiring/body/facts/instantiated-fits.ts` `substitutedFit`. Lowering now derives it a
       second way: by fitting again.
   - **Who inherits the wrong meaning.** The exhaustive switches over conversion kinds now treat
     the deferral as a conversion of parts without deciding to:
     - `reshapes` answers true;
     - lifetimes' `anyConversionsBetween` (`rules/lifetimes/dispatch.ts`) pairs the parts of a
       meet or difference against its target;
     - computation's `partsForm` (`rules/computation/forms.ts`) builds a parts form.

     The probes I ran pass: a meet into `any`, a difference into `T?`, inside a tuple, and in a
     function's parameter. The risk is the next reader of `parts`, not today's rows.
   - **Fix.**
     - Give the deferral its own conversion kind, for example `{ kind: 'instantiated', to }`.
       Then every exhaustive switch must state what it means: a type error until each does.
     - Resolve it once, where instance fits are already derived (`substitutedFit`), if the fit
       relation can be reached there. Otherwise give it its own case in lowering's
       `convertedValue`.
     - Remove the new pre-fit from `partsConverted`. Today it fits every genuine conversion of
       parts a second time too.
   - **Cost if unfixed:** every later reader of `Fit` must know that `parts` may not be parts.
     Phase 6 (patterns record differences and meets) and phase 7 (fits that answer `NotYet`)
     both add readers.

### QUALITY — should fix

2. **Contract and code disagree (`isTestable`); the uncommitted rework regresses a committed
   row.**
   - **The disagreement.** The algebra's `isTestable` promises "a nominal type by its name", but
     its code accepts every `nominal`, including `Array<Int>`. So `Int? - Array<Int>` is refused
     only by `writesTest`'s syntax check, while the algebra calls it testable.
   - **Decide what `isTestable` means.** Either it refuses a nominal type with type arguments, or
     its doc says it is "testable beside a left side holding one instance", as narrowing uses
     it. Leave the syntax check only what a type cannot show: forms and names a type pattern
     writes (§11.3).
   - **The regression.** The uncommitted `patternNamesIn` and `namesAsPattern` drop the form
     check altogether. `Int - Point["x"]` is now accepted, because `Point` passes the name check
     and `Int` is testable. Its own test is red. Whatever lands must keep refusing forms a type
     pattern cannot write: key-indexed and member types, function types, struct types,
     `keyof`.

3. **No double standards: "which constraint of an `any`" has two shapes** (B140,
   82290634).
   - **Calls.** A call's `Dispatch` carries the constraint's **index**, from the checker's
     requirement origin (`lowering/calls/closed-calls.ts`).
   - **Field reads.** A required field read carries the **`Constraint`** (`RequiredField`).
     Lowering then searches for the index (`synthesized/trait-objects.ts` `constraintIndexOf`:
     `constraintOn` plus `sameConstraint`, `unreachable` on a miss). The checker already knew
     the index when `known-fields.ts` recorded the read.
   - **Status.** A generic probe, `fn get<U>(x: any(Holds<U>)) -> U: x.value` at `U = Int`,
     runs, so this is not a crash.
   - **Fix.** Use one shape for both. Choose the one that survives `anyOf` normalizing again at
     an instance.

4. **No double standards: a hand-rolled cache with a cycle guard that never runs**
   (`fitting/as-is.ts` `layoutDecided`).
   - It uses its own `WeakMap` get and set, and writes `true` before walking, "a recursive type
     reached again".
   - `typeChildren` never cycles: a graph's parts hold no recursive type (the banner of
     `type-children.ts`).
   - `holdsDifference` and `openKeysIn` walk the same children with plain `memo`. Use `memo`,
     and delete the guard and its comment.
   - Cohesion: "is the strip final" is knowledge about difference layout, the same knowledge as
     `withoutDifferences`, so it belongs beside it in `algebra/`, not in `fitting/`.

5. **A field required twice** (`types/traits/known-fields.ts` `fieldOf`).
   - With no `through`, it takes the first constraint that requires the field. On
     `any(Takes<Int>) & any(Takes<String>)`, a user's `x.take` silently gets `Takes<Int>`'s
     type. Question: does the spec intend that, or is it ambiguous?
   - Separately, `[...own, ...known]` lists `own` twice; filter `own` out of `known`.

### QUALITY — filed as debt

- None new. The implementer filed B149 and B150. B149's owner reads "proposal 21, after
  phase 3b", which is an unbounded interim. The tech-lead should name a phase, or fix it in 3b
  (QA's violation 1).

### CORRECTNESS

- None beyond QA's.

### Nits

- `definition/extern-key.ts` `operandText` keeps its own precedence rule for `&` and `-`, beside
  `type-text.ts`'s. This is legitimate, since `definition/` cannot import the checker, but its
  banner should say so, so nobody "unifies" the two.

### ARCHITECTURE DOC

Needs one update: the checker-surface list (`docs/arch/architecture.md`, "The checker's surface
is its entry and the models it names") lacks `types/fitting/fit/one-element-tuples.ts`, which
`.dependency-cruiser.mjs` now lists and lowering imports. Also fix line 65 of
`docs/reuse/types-and-fitting.md` with finding 1.
