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
