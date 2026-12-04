---
description: Review of type-conditions phase 4a (trait lacks as Shortfalls, Q184), commit 1f2e334ba — read before fixing 4a or starting phase 4's trait record
owner: type-conditions
status: active
applies_to: src/compiler/checker/resolution/conformance, src/compiler/checker/types/text/condition-text.ts, src/compiler/checker/types/type/conditions.ts
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, shortfall, conformance]
---

# Review: phase 4a

REVIEW: phase 4a (diff `1ae6c5aed..1f2e334ba`)
VERDICT: changes required

This is a second witness, not an instruction: validate each item yourself and decide.

The core move is good. Every trait lack is now a typed value, `SearchGoals` keeps one `lack` answer,
`enter`/`enterShape` are one seam, and `shortfallWording` gives the `{ hidden, rules }` wording one
home. One of the phase's two named deletions did not happen, though, and two variants store data
their teller already holds.

## QUALITY — must fix

1. **Acceptance / Contain complexity: `search.endless` is still there.** The phase says "`enterShape`
   and `search.endless` go" (phases.md §4). 3c's review accepted the side channel only because "it goes
   away naturally with Q184". It is still written in `askingWith.trait` (`witness-outcomes.ts:306`),
   read by `reportEndless`, and guarded at two callers with the same
   `search.endless === undefined ? lacks(…) : endless…` (`conformance.ts:247`, `:344`). Those two
   guards don't agree either: one reports through `endlessAt`, the other returns a bare `'endless'`.
   Deleting the Q184 tracker row without stating this drops the plan silently (B.2).
   Direction: now that a lack is a value, the depth bound can be one too. For example,
   `Asking.trait` answers the `Failure` (or a lack carries `endless`), so the outcome travels with the
   answer, and `reportEndless` plus both guards go. If that doesn't fit in 4a, say so in phases.md
   and the tracker rather than closing Q184.
   Cost if unfixed: a mutable flag on a shared object that a distant reader must check in the right
   order, and every new lack producer has to remember the guard.

2. **Derive, never mirror / Contracts carry semantics: two variants store what the teller derives.**
   - `associated.defaultKind` (`associated-types.ts:82`) is
     `lacks.kind === 'unmetTrait' && isSimpleKindBound(…)`, which is exactly
     `wording.hidden(lacks.bound)`, and the handler already receives that `wording`. It is a display
     decision baked into the semantic value.
   - `noAssociated.union` is `type.kind === 'union'`, and the handler receives that `type` as
     `subject` (`lacks()` passes `meeting.type`, the same type `associatedShortfall` judged).

   Drop both fields and compute them in the handler. That also removes `isSimpleKindBound` and its
   import from `associated-types.ts`.
   Cost if unfixed: a boolean that can disagree with its source, and a precedent for the trait lacks
   phase 4 adds next.

## QUALITY — filed as debt

1. `objectUnsafety` answers a pre-worded string, so `notThroughMembers.unsafety` still carries words
   inside a lack. Not every producer is a value yet. → **Q195**
2. `associated`'s handler still special-cases a nested `notOneMember` instead of delegating to
   `shortfallText`, which is the other half of Q184's text. Fixing it changes a message, so it belongs
   to a behaviour phase. → **Q196**

## CORRECTNESS

Nothing found. The wordings match the old strings character for character, including the reordered
`noAssociated` branch.

## Nits

- Stale comments that still say a lack is "words a diagnostic finishes":
  `derived-traits.ts:41` (`Derivation.lacking`) and the `json-forms.ts:26` banner bullet. Its reasons
  are no longer worded there.
- The banner's first line in `associated-types.ts` is now 148 characters. Reflow it.
- `noForm(of: Extract<TraitLack, { kind: 'noJsonForm' }>['of'])`: name that union once
  (`Formless`, say) and use it for the variant's field and `noJsonFormBecause`
  (`satisfies Record<Formless, string>`).
- `DerivedCodec.lacking.missing` and `CodecSearch.enter` are typed `Shortfall`, while every producer
  answers `TraitLack`. The narrower type states the contract.
- The test placeholders `unsendable`/`uninert` borrow domain variants as arbitrary lacks. Neutral
  names (`lacking`, `lackingPart`) would read as "any lack".
- "Every test passes unchanged": `witness-outcomes.test.ts` changed, but only for the forced API
  rename (`traitLack` → `lack`, string → `Shortfall`). That is acceptable; mention it in the hand-off.

## Root cause / design

- **Phase 4 will add more trait lacks (getter requirements, `traitOf` refusals, `any(X)` refusals),
  and each now edits two high-fan-in files.** Those are `types/type/conditions.ts` (the union) and
  `types/text/condition-text.ts` (the closed wording table). The table now also holds JSON-codec
  knowledge (`noJsonFormBecause`: handle identity, host `dispose`, §17.4 unions), which used to live
  with `json-forms.ts`. That is a cohesion-by-feature regression, forced by the plan's wording "worded
  by `shortfallText`". Only conformance words a `TraitLack` (`lacks()` in `meetings.ts`; `meets`
  never yields one), so the trait-lack table could live beside `shortfallWording` in
  `conformance/shortfalls/` and call `shortfallText` for the nested condition shortfall. The union
  still has to sit low, because `SearchGoals` needs one type. This is a question for the tech lead,
  not a defect: decide before 4b adds variants, when it costs one move.
- **Closing a ticket by its title rather than its text.** Q184 named three things: string lacks,
  the `notOneMember` re-wording, and `SearchGoals`' two answers. The phase named a fourth,
  `search.endless`. Two landed. Check acceptance bullets one by one before deleting the tracker row.

## ARCHITECTURE DOC

No update needed for this structural slice. If the trait-lack wording moves, `docs/reuse/diagnostics.md`
should say where trait lacks are worded.

## Re-review: `fa379a953`

REVIEW: phase 4a, fixes (diff `1f2e334ba..fa379a953`)
VERDICT: approve with debt

This is a second witness, not an instruction: validate each item yourself and decide.

### Must-fix items

1. **`search.endless`: fixed.** The side channel, `reportEndless` and the mutable field are gone.
   `GoalAsking.trait` answers `Failure`, and `Failure`/`isFailure` moved down to `contexts/goals.ts`,
   so `meets`, codec parts and union members see `'endless'` and carry it as an `EndlessSearch`
   value. The depth bound now travels with the answer instead of with a flag on a shared object
   (local reasoning).
2. **Mirrored fields: fixed.** `defaultKind` and `noAssociated.union` are gone. The handler derives
   them from `wording.hidden` and `subject`, and `isSimpleKindBound` has left `associated-types.ts`.

All the nits are fixed: stale comments, the banner reflow, `JsonFormless` with
`satisfies Record<JsonFormless, string>`, and neutral test names. Splitting
`types/type/conditions.ts` into `conditions/conditions.ts` and `conditions/shortfalls.ts` is a good
cohesion move, and `architecture.md` follows it.

### QUALITY — filed as debt

1. **An endless search is a `Shortfall` that nothing may word** → **Q197**. A variant whose
   `shortfallText` arm is `unreachable` is the "override that throws" shape (Liskov / interface
   discipline). Its guard, `endlessIn(…) === undefined ? lacks : endless`, now sits at three callers,
   and they report it three ways:
   - `conform` calls `endlessAt` with the outer type and bound;
   - `throughMembers` returns a bare `'endless'` without reporting;
   - `argumentWitnesses` reports the inner search through `goals.endless`.

   This is much smaller than the flag it replaced, but the decision "endless or lack" still has no
   single home (Contain complexity). Direction: decide it once at the tellers (`lacks`,
   `reportUnmetCondition`), so the wording table holds only lacks.

### Nits

- `EndlessSearch` is a member of `ConditionShortfall`, but union members and codec parts produce it
  too. Because of that, `membersShortfall` and `partMissing` widened from `TraitLack` to `Shortfall`.
  Listing it at the top (`Shortfall = ConditionShortfall | TraitLack | EndlessSearch`) states that it
  belongs to neither family.
- `endlessIn` is a second walk over the nesting variants (`noAlternative`, `entry`, `associated`)
  with a `default: undefined`. A future nesting variant would be missed silently. A `Handlers`
  table, or listing every kind instead of `default`, would make the compiler catch it.

### CORRECTNESS

1. **Question, pre-existing:** `throughMembers` returns `'endless'` without `endlessAt`. At depth 0,
   is any diagnostic emitted? The old code did the same, so behaviour is unchanged, but it is the one
   path of the three that never reports. Filed under Q197.
2. Note: an endless now counts only when it is carried in the reported shortfall. Before, any ask in
   the search that set the flag counted. This is stricter and more local; tests pass per the hand-off.

### ARCHITECTURE DOC

Accurate (the new `conditions/` path is updated).

## Re-review: `4992e0ab4`

REVIEW: phase 4a, endless fix (diff `fa379a953..4992e0ab4`)
VERDICT: approve

This is a second witness, not an instruction: validate each item yourself and decide.

- **Q197: addressed.** `lacks()` now takes the `Search` and is the one place in conformance that
  decides "endless or lack". The three guards that disagreed are gone, and `metBy`'s `'none'`
  conversion is gone with them, because every `unmet` reports for itself. I checked that no `unmet`
  hands back a bare `'endless'`: `default-witness.ts` returns `'failed'`, and `undeclaredWitness`
  goes through `lacks`, `calledThrough` or `neverWitness`. `calledThrough` reports through
  `endlessAt` the same way.
- **`throughMembers`' silent root failure: fixed.** It is now reported once, and
  `endless-searches.test.ts` pins both carried paths (union member, codec part). It is a behaviour
  fix in a `fix(...)` commit, kept apart from the structural ones (B.5). Good.
- **`EndlessSearch` now sits at `Shortfall`'s top**, and `endlessIn` is an exhaustive `Handlers`
  table (`nestedIn`), so a new nesting variant can't be missed silently.

What remains is accepted as is, and I filed nothing:
- The condition path decides once more in `argumentWitnesses`, the only caller of
  `reportUnmetCondition`. That is one decision per telling path.
- `shortfallText`'s `endless` arm stays `unreachable`. That is the price of one answer type in
  `SearchGoals`; both tellers filter before wording.

Tracker: Q197 isn't in `tracker.md` (my uncommitted row was dropped). Since it is fixed, nothing is
needed.

ARCHITECTURE DOC: accurate.
