---
description: merge review of the type-algebra branch (proposal 21) against main — the integration seams between its phases, what must change before merging, and the debt filed — read before merging type-algebra or fixing its findings
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, merge, proposal-21, type-algebra]
---

# Type algebra — merge review

```
REVIEW: merge (type-algebra 4ffbbc90 against main 72851af7: 272 commits, 684 files)
VERDICT: changes required — two must-fix items, both small; the rest is filed as debt
```

The branch holds together. These seams were checked and are sound:

- **Lowering's view of types is enforced by types.** `LoweringChecker` has none of the raw declaration readers, and `declared-types.ts` / `concreteIn` is the one way types are made concrete.
- **The type model's sublayers are an enforced allow-list** (`typeModelLayers`), and `unions/` is gone.
- **`Answer` is one interned type,** with no fresh literals.
- **Each per-instantiation re-decision lives with its owner:**
  - fits are fitted again (`instantiated-fits.ts`);
  - pattern tests are substituted (`instantiatedPattern`);
  - type `match`es are reduced again.

Both must-fix findings come from the seams between phases.

## QUALITY — must fix

### 1. Rule 6 has no single home, and `T - None` loses a struct constraint (a regression)

**Principles:** DRY (one home per rule); Open/Closed (a silent `default` absorbed the new kinds).

Rule 6 says a value of a meet is a value of each part, and a value of a difference is a value of its `of`. Each phase coded that itself, at a different completeness:

| Where | Meet | Difference |
| --- | --- | --- |
| `resolution/conformance/conformance.ts:251` (`conform`) | — | unwraps to `of` |
| `types/traits/disposable.ts` | per part | `of` |
| `types/properties/value-walk.ts` (`partsOf`) | parts | `[of]` |
| `types/traits/known-constraints.ts:65` (`knownConstraints`) | per part | `default: return []` |
| `known-constraints.ts:97` (`structConstraintsOn`) | `default: return []` | `default: return []` |

Narrowing now produces differences: the value left after `case none` of a `T?` is `T - None`. That reaches `structConstraintsOn` and `knownConstraints` through `fieldOf` (`known-fields.ts:24`), which `x.name` reads.

```ista
struct Named { title: String }

fn titleOf<T is struct { title: String }>(x: T?) -> String:
  match x:
    case none: "none"
    case v: v.title        # branch: error 5013 "T - None has no field 'title'"; main: accepted
```

Checked with `ista check` on both heads. Method calls still work, because `conform` unwraps the difference itself. The other callers also miss constraints: `lookup/members.ts` (hover and completion), `data-kind.ts` `boundMarksOf`, `sendability.ts` `constrainedSendability` and `met-instantiations/index.ts:208`.

**Fix:**
- Give the rule one function: the types a value of `type` is a value of. A meet gives its parts, a difference gives `[of]`, and anything else gives `[type]`.
- `knownConstraints` and `structConstraintsOn` read through it, and `conform` and `disposable` drop their own unwrapping.
- Make both switches `Handlers` tables, so the next kind is a compile error rather than `[]`.
- Add the program above as a test row.

**Cost if unfixed:** a generic function stops compiling as soon as it narrows an optional of a struct-constrained parameter. Every later kind lands silently in the same defaults (Q102).

### 2. A pattern is refused through two channels, one of them an error-count delta

**Principles:** Local reasoning; Single source of truth.

`walkPattern` (`constructs/patterns/walk/index.ts:102-112`) computes the result like this:

```ts
const errors = context.checker.errorCount();
…
refused: walk.refused || context.checker.errorCount() > errors,
```

- The walk already carries an explicit `refused` flag.
- The error-count delta is a second, implicit channel. It reads program-wide state whose timing belongs to a different unit: a body holds a pass's diagnostics until its loop settles (`contexts/passes.ts` `hold`).
- The channel was added on this branch (13aa64bc), and its first failure has already been filed as B161. In a `for` over a struct's fields, a refused case still covers what its shape says. So a later case is warned unreachable (5401), the `match` reports a missing case (5400), or an `is` is decided (5421), each beside the real error.
- B161 proposes counting at the body instead. That repairs the timing, but it keeps the second channel.

**Fix:** a report made while walking marks the walk refused at the point where it is made, for example a walk-scoped `report` that sets `walk.refused`. Then delete the count. This also closes B161.

**Cost if unfixed:** any future construct that buffers diagnostics breaks pattern refusal again, and the reader of `walkPattern` cannot tell which reports refuse.

## QUALITY — filed as debt

1. Of 27 switches over the full `Type`, 17 let `meet` or `difference` fall into a silent `default`. Must-fix 1 is what that costs. → **Q102**
2. The pattern cover's "one judge" (`coverJudged`, per the `covers.ts` banner) is re-asked outside it, and neither copy has a budget branch:
   - `traitsWithin` (`walk/selections.ts:212`) does its own `isBelow` plus `meetOf`;
   - `isNamedBelow` (`walk/kinds/references.ts:114`) does its own `isBelow`.

   → **Q103**
3. "Not yet" is combined and worded outside `answers.ts`. → **Q104**
   - Type matches hand-roll `someAnswer`, and the last "not yet" wins where `answers.ts` says budget wins (`type-match-patterns.ts` `firstMatched`).
   - Type matches also treat a budget answer as pending: `type-matches.ts` `#reduced` leaves the match unreduced, with no 5381.
   - `remainingOf` (`exhaustiveness/remaining.ts:45`) collapses with `isYes`, so a budget answer becomes "member remains", reported as a missing case (5400) rather than 5381.
4. Names that mean two things, and a union step composed twice. → **Q105**
   - Two `optionalInner`s give different answers: `identity.ts` gives the rest of the union, and `type-text.ts`'s private one gives the single other member only.
   - There are two `instantiatedPattern`s, in `wiring/body/facts/instantiation.ts` and `resolution/type-matches/type-matches.ts`.
   - `algebra/keys.ts` `keyOf` only forwards to `typeKeys.typeKey`.
   - `unionOf` runs `normalizedMembers` twice: before merging, and again inside `coreUnionOf`.
   - `algebra/recursion.ts:52` composes `mergedByInclusion` then `coreUnionOf` by hand.

## CORRECTNESS

1. The `T - None` field read (must-fix 1) is the only regression found against main.
2. The budget wording gaps in Q104 do not change which programs compile, only the message they get. The corpus has no budget answers (4a's criterion), so they are low risk.

## INTEGRATION

1. **Rule 6 across phases.** Conformance (4b), properties (5) and patterns (6) each unwrapped meets and differences in their own module, and the traits layer's two "what a type meets by what it is" functions never learned differences. This is the seam behind must-fix 1.
2. **A budget answer reaches the user four ways:**
   - fits and calls re-ask under `budgetHolding` and report 5381;
   - patterns compare with `budgetAnswer` and report 5381;
   - type matches drop the cause;
   - exhaustiveness, conformance and equality collapse it with `isYes`, silently.

   Each phase chose its own way. One rule would settle it: a verdict site either reports a budget answer or decides it through `holdsNow`/`rulesOut`, and `isYes` stays inside the algebra (Q104).
3. **Error counting arrived late** (phase 6b), as a fix of a fix. It reuses the overload explainer's `reportCount` idea (`explanations.ts`) for a question that has an explicit owner (must-fix 2).

No duplication was found across the phases' main mechanisms:
- one union core (`normalizedMembers`), with `coreUnionOf` and the algebra's `unionOf` above it;
- one join (`fitting/join.ts`); agreement's `firstPresent` is error recovery, not a second join;
- one place that builds meets and differences.

Phase 8's undecided fit and phase 6b's undecided test each defer to the instantiation in their own owner, and do not duplicate each other.

## ARCHITECTURE DOC

Needs these updates:

- `docs/arch/architecture.md:126-128`: the algebra's entry stops mid-sentence ("…merging members by inclusion (Rule 4) after the rules-free core").
- `docs/reuse/types-and-fitting.md:59` still lists "the interim `unions/`" among the sublayers. Phase 4a deleted it, and `typeModelLayers` has none.
- `docs/reuse/types-and-fitting.md:68` stops mid-sentence ("…or where a function's result is").
- `docs/reuse/types-and-fitting.md:38` gives `isHandleType` and `isHandleDeclaration` one path. `isHandleType` is in `types/properties/handles.ts`.

The rest of the checker's folder entries, and the surface list against `.dependency-cruiser.mjs`, match the code.
