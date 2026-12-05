---
description: phase 7d review (B250, B251, B252, §5.2 wider-struct hint, braces in any's arguments) — read before changing `->` writes, settle-on-bound, or record implication
owner: type-conditions
status: active
applies_to: checker
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [review, type-conditions, phase-7d]
---

# Phase 7d review

A second opinion, not a ruling. Check each point yourself before acting on it.

```
REVIEW: phase 7d (547cc2d91..8ac941ab0)
VERDICT: approve with debt (one must-fix, small)
```

## QUALITY — must fix

1. **One home per fact, no punning: B251 re-derives at the write what the read already decided.**
   Locations: `resolution/calls/places.ts` `handleBehind`, `resolution/calls/part-writes.ts`
   (the `behind` parameter).
   - Decision 38's "`x->` on a union reads per member" now lives in two places.
     - The read: `dereference.ts` `valuesThrough` → `closedOf(chains.target)` → `valuesBehind`,
       which branches on `outerLayoutOf(handle).kind === 'union'`.
     - The write: `handleBehind` re-runs `chainStepOf` and `closedOf(typeOf(operand))`, and then
       `fieldWriteOf` repeats the `outerLayoutOf(..).kind === 'union'` test.
     - The two take different inputs (`chains.target` vs `typeOf(operand)`) that happen to agree
       today.
   - `part-writes.ts`'s own banner says "which read reaches a field, the read checking found says,
     so a write is asked of it too". `variant` works that way, through `FieldRead`. This fix asks
     the handle again instead.
   - Direction (smallest first):
     - (a) Put one predicate in `types/properties/handles.ts` beside `valuesBehind`, for example
       `readsPerMember(handle)`. Use it in both places, and have places.ts get the handle the way
       dereference does.
     - (b) Better: the `x->` read records that it read per member, as `FieldRead` already records
       `variant`. Then `fieldWriteOf` dispatches on `read.kind`, and `behind` and `handleBehind`
       go.
   - Cost if unfixed: every later per-member rule through `->` (narrowing, B249; `&x->f`; method
     receivers) must remember to recompute the handle, or it silently reads the collapsed struct
     type as writable.

## QUALITY — filed as debt (both small; cheaper now than later)

1. "A type as an anonymous struct" is now spelled at 3 call sites (`conversion.ts`, `parts.ts`, the
   new `wider-structs.ts` `structOf`). The projection seam should take anonymous structs itself.
   → **B253**
2. `recordImplying` overrides `Implying.traitImplies` but still passes full `TypeRules`.
   - `isWithin` → `meetOf` → `anyOf` still reaches the witness-searching `traitImplies`, so
     B252's cycle is closed for bare traits only.
   - The identity rule also drops the binder-free implications (sendability marks, variance),
     which widens Q182.
   - Fix: give the record its own `TypeRules` (spread, override) and delete the new
     `Implying.traitImplies` field. One object then says how traits imply on each path. That is
     less code, not more.
   → **B254**

## CORRECTNESS

None found beyond the above. Checked:

- B250: `takes` judges a condition bound by `isWithin`, the same relation `meets/inclusion.ts`
  uses. That aligns two relations that had drifted apart.
- B251: covered for open and narrowed handles. Optional chains aren't places (§10.4), so the
  `T?`-as-union case can't produce a false refusal.
- Wider-struct hint: precise (exact-field projection, strictly more fields). A mismatched field
  type stays 5001.
- `bracesSiteOf`'s `inArgument` matches the tests and the phase's criterion.

Nits:

- `traits/conditions/implying.ts` banner line 4 and the `recordImplying` TSDoc in
  `implication.ts` were edited without rewrapping (lines run past 100 characters).
- An untracked `conditions/struct-type-bounds.spec.test.ts` sits in the worktree. If it's QA's, it
  isn't part of this diff. Otherwise commit or delete it.

## ROOT CAUSES

- **`x->` on a union is reduced to a value-level union** (`valuesBehind` = `unionOf` of the
  members' values). `unionOf` normalizes, so members laid out alike collapse into one struct type,
  and the per-member meaning is lost before any consumer sees it.
  - B251 is this.
  - B249 (narrowing doesn't carry through `->`, review 6g) is the same thing: the read lands on a
    temporary with no path back to the members.
  - While "per member" is encoded only as "the type happens to be a union", each new consumer will
    patch around the collapse. The fix belongs where the read is recorded.
- **The condition constructor's normal form depended on checker judgment** (a witness search that
  reads the binder being built). B252 cut one edge of that dependency. The invariant to state and
  enforce: a normal form is a function of the record alone. B254 closes the remaining edge.
- **B250 was two relations for one bound**: settling used fit (with conversion), meets used
  inclusion. The fix is right. Watch for other places where inference pre-judges a condition by
  `fits` instead of the condition's own relation.

## ARCHITECTURE DOC

Still accurate. The `closedOf` move to `types/properties/` and the new `fit/conversions/` folder
are reflected in `docs/reuse/types-and-fitting.md`.

## Re-review (c1bdd4847..e4743c2a2)

A second opinion, not a ruling. Check it yourself.

```
REVIEW: phase 7d, round 2
VERDICT: approve
```

### QUALITY — must fix

None.

- **Previous must-fix (B251 seam): resolved.**
  - The rule "`x->` reads per member" now has one home, `types/properties/handles.ts`:
    `valuesThroughLink` serves the read, and `linkReadsPerMember` serves the write.
  - Both close the handle through `closedOf` in that one module.
  - `places.ts` now passes only the raw handle.
- **B253: resolved.** `structuralProjection` wraps the projection once, at its two constructors
  (the program and the test kit). All three call-site special cases are gone, and `wider-structs.ts`
  lost 23 lines.
- **B254: resolved.**
  - The record carries its own `TypeRules` (memoized spread, following the precedent in
    `type-rules.ts`), so `isWithin` → `meetOf` → `anyOf` now judges traits by the record too.
  - `Implying.traitImplies` is deleted.
  - Closing the tracker rows B253 and B254 is the lead's call at merge.

### QUALITY — filed as debt

None new.

### CORRECTNESS

None. Nits only:

- `valuesBehind` and `linkReadsPerMember` each test `outerLayoutOf(..).kind === 'union'`. The two
  sit side by side in one file. `valuesBehind` could branch on a shared `readsPerMember(closed)`,
  but this is optional.
- The write takes the handle from `typeOf(operand)` and the read from `chains.target`. They agree,
  because an optional chain is never a place (§10.4).

### ARCHITECTURE DOC

Still accurate.
