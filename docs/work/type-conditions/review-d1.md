---
description: review of type-conditions debt fork d1 (Q206, B243, Q212, Q204, Q182, P67, P66) — read before fixing d1's findings or merging tc-d1
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-05
last_updated: 2026-12-05
tags: [type-conditions, debt, review]
---

# Review — debt fork d1 (aa2d3c3c6..a4b810c69)

This is a second witness, not an authoritative instruction: validate each point yourself and decide.

```
REVIEW: phase d1 (debt)
VERDICT: changes required
```

## Rows

| Row | Outcome | Check |
| --- | --- | --- |
| B243 | fixed (c7120e7f4) | 3 tests red at base (`RangeError`), green after. Variants probed (`A: B and Comparable`, `A: B or None`, `exactly`, `B - None`, `struct S<A: B, B: A>`, `T: T?`): each reports 5137. |
| Q206 | closed as already fixed | the 4 programs already gave no diagnostics at base; the new tests only pin it. Fine, but the commit says nothing about it. |
| Q212 | fixed (959249ae0) | see Quality 2. |
| Q204 | fixed only for the written path | see Quality 1. 5 groups (243 alternatives) check in about 74 ms. |
| Q182 | closed, kept as a code comment | see Correctness 1. |
| P67 | closed, fixed earlier | `heldApart` already memoizes by `(index, taken)`. The closure reason is only in the commit subject. |
| P66 | kept, with the profile | ok. |

## QUALITY — must fix

1. **Contain complexity / AGENTS "normalize at construction, in one place" / robust over case-specific** — Q204's cap
   counts alternatives in one reader (`reading.ts` `alternativesOf` / `distributedCount`), but the distribution
   happens in the constructor (`conditionOf`, `condition/index.ts`). That includes its recursive shape-entry merge
   (`bothShapes`: `conditionOf([before.condition, entry.condition])`, lines 161/282/288), where a shape part counts as 1.
   Reproduced at HEAD: `fn f<S: { x: G4a } and { x: G4b }>(s: S) -> Int: 0`, where each `G4` is 4 groups of 3
   (81 alternatives each, 6561 merged), takes **76 s with no diagnostic**. The other unchecked callers are
   `known.ts:133` and `conditionChanged`.
   Direction: move the count into `conditionOf`, the one place that multiplies. When the product exceeds the limit,
   build no alternative and give a distinct result (its own variant, not the `mistaken` condition used as a
   sentinel), and let the reading site report it. This deletes `distributedCount` and the duplicate product walk.
   cost if unfixed: the row stays open with a bypass any shape-heavy program can hit. Each new site that conjoins
   conditions needs its own guard.

2. **No double standards (one shape per concept)** — `type-keys.ts` adds `interface DeclaredAt { node: object; module:
   string }`, a third spelling of a field's declaration beside `FieldSource` (`type/conditions/conditions.ts`) and
   `FieldMember.declared`'s inline `{kind, node, module, type}`. `type-keys.ts` already imports from `../type/`, so
   `import type { FieldSource }` costs nothing. While there, `FieldMember.declared` could be
   `FieldSource & { kind; type }`.
   cost if unfixed: three types for one fact, which drift apart on the next field added.

3. **DRY / stable dependencies** — "a spelled trait bound's key carries where it was declared" now lives twice:
   `keys.ts` `conjunctionKey` (`boundKeyOf(...) + style.source(bound.declared)`) and `type-keys.ts`'s `any` handler
   (`boundKeyOf(...) + sourceKey(bound.declared)`). `TypeKeys`, a high-fan-in root, also grew `sourceKey` only so
   that `keys.ts` can rebuild that composition. Give it one home: a spelled bound key in `type-keys.ts` that both
   call, or let `KeyStyle` carry `bound: (b) => string` in place of `source`. That keeps `TypeKeys`' surface unchanged
   apart from the one function.
   cost if unfixed: the next provenance field gets added in one place and missed in the other, which brings Q212 back.

## QUALITY — file as debt (lead to file; reviewer has no tracker access in this worktree)

1. `#writtenTo` (`conditions/index.ts`) decides "the bounds were reported as a cycle" by
   `bounds.key === reported.key`, which treats the stand-in's key as a sentinel. A flag set by `reportMember`, or
   the table exposing "stood in", would say it directly. A question rather than a defect: is the whole-stage
   short-circuit needed at all, given that readers of `T`'s bound already reach `U`'s reported bound?
2. `readOpenBounds` reads `openTypeBoundOf` and discards the result, only so the memo records the dependency and
   detects the cycle. It is documented in the banner, which is good. It is still a read kept for its side effect:
   if someone "optimizes" it away, B243 comes back. Name it for its job (`dependOnOpenBounds`) or assert the
   cycle-detection contract in its TSDoc.
3. The banner line in `diagnostics/conditions.ts` now runs past the project's line width.

## CORRECTNESS

1. **Q182's closure reason is incomplete** (`normal-condition.ts` comment). The new comment says one key per meaning
   fails only for "a trait another implies through a witness". `trait-implication.ts` shows the record also cannot
   see implications that need no witness:
   - Sendable ⇒ Inert
   - Encodable/Decodable ⇒ Sendable
   - Sendable ⇒ `DataKind<"simple">`
   - variance between instantiations (`Source<Int>` ⇒ `Source<Int?>`)

   (`recordRules`: "a trait implies only itself"). So `Sendable & Inert` and `Sendable` still keep two keys. The
   row's own premise, supertraits, cannot occur ("Traits declare no supertraits"). Closing it is reasonable, but
   the comment should name the real boundary: the record asks no trait rule beyond identity, because those rules
   read the checker.
2. **Spec gap (to the lead, per debt.md):** 5842 cites §8.1, but neither §8.1 nor proposal 22 states a limit on a
   condition's size. This adds a user-visible restriction with no spec line, and 256 is a guess with no recorded
   reason.

## ARCHITECTURE DOC

Still accurate. `docs/reuse/types-and-fitting.md`'s `spelledKey` line already says it keys "nodes written at"; it
should mention trait bounds' declarations once Quality 3 is settled.

## Root cause

Q212 and Quality 2/3 share one cause: a type carries provenance for tools only (`TraitBound.declared`, "for tools
only"), so its identity has to be patched to cover that provenance one key at a time. Q204's bypass comes from a
limit placed at the call site rather than at the constructor that does the work. Both are fixes to one case where
a rule needs one owner.

# Re-review — aa2d3c3c6..88cbcce94 (fixes 26b36db12, 461f39a40, 34611f548; docs e541794a6)

This is still a second witness: validate each point yourself and decide.

```
REVIEW: phase d1 (debt), re-review
VERDICT: changes required (one finding, small)
```

## Earlier findings

| Finding | Status |
| --- | --- |
| Q1: Q204 cap bypassed through shape-entry merges | **fixed.** The count moved into `conditionOf`/`eitherOf`. The 81×81 merge is reported in 184 ms (was 76 s, silent) and is tested. |
| Q2: `DeclaredAt`, a third shape | **fixed.** `FieldSource` is reused, and `FieldMember.declared` is `FieldSource & {kind, type}`. |
| Q3: spelled bound key built twice | **fixed.** `boundKeyOf` takes `source` and is the one home. `TypeKeys.sourceKey` stays, since shape entries need it. |
| Debt 2: `readOpenBounds` naming | **fixed.** It is now `dependOnOpenBounds`, with its contract documented. |
| Debt 1: `bounds.key === reported.key` | kept, with its reason stated. Acceptable. |
| Debt 3: banner width | fixed. |
| C1: Q182 comment | **fixed.** It now names the record's boundary (Sendable ⇒ Inert, variance, witnesses). |
| C2: spec gap | **closed.** The limit is in §8.5 and proposal 22 Rule 2, and 5842 cites §8.5. |

## QUALITY — must fix

1. **One representation per meaning (AGENTS "no punning") — `Condition.tooLarge` means two things: "this
   construction crossed the limit" and "this holds a part that already crossed it".** Each condition that encloses
   a flagged part inherits the flag, so its own site reports 5842 again. Reproduced at HEAD:
   - `shape A { x: G6 }` then `fn f<S: A>`: 5842 at the entry **and** at the use `A`. Every bound naming `A`
     anywhere in the program adds another report for one cause.
   - `fn f<T: { x: G6 }>`: 5842 at the inner condition **and** at the enclosing `{ x: … }`.

   The tests "reported once" do not cover these two cases. The existing tests (a nested `Box<…>`,
   `(G6) or …`, `(G6) and …`) do report once.

   Direction: set the flag only where `conditionOf`/`eitherOf` itself crosses the limit, including the entry merge
   that `joined`/`bothShapes` performs in that same call. That merge should signal the crossing in its return
   value, rather than `holdsTooLarge` scanning every entry of the built shape afterwards, because that scan also
   finds flags stored in declared shapes. An input that is already too large should yield the plain error
   condition, with no flag. This also deletes `holdsTooLarge`.

   cost if unfixed: one diagnostic per use of a shape, and a flag whose meaning depends on where the value came
   from.

## QUALITY — file as debt

1. `tooLarge` is not part of a condition's key: `tooLargeCondition` and the `mistaken` condition (`within` the error
   type) key alike. So `sameConditionSpelled` holds an entry's old value across a revision where only the flag
   changed. This is harmless once the flag stops propagating (above); if it stays, it can drop a report on an
   incremental check.

## CORRECTNESS

None beyond the above. B243 probes: 3-cycles, aliases, traits, `T: T | Int`, and argument-only mentions are all
tested, and they agree with what I probed before.

## ARCHITECTURE DOC

Still accurate.

## Root cause

The fix gave the limit one owner, which is the right move. The leftover finding comes from a flag that is both
data (it reads as the error type) and a reporting obligation, stored in values that outlive the site that must
report. A reporting obligation belongs at the site that crossed the limit, not inside values that persist.

# Re-review 2 — aa2d3c3c6..bbe79cfba (size limit reworked in fce5623fd)

This is still a second witness: validate each point yourself and decide.

```
REVIEW: phase d1 (debt), re-review 2
VERDICT: approve
```

- **Must-fix (double report): fixed.** `tooLarge` now means one thing, "not reported yet".
  `resolveCondition` reports it at the written site and returns the plain error condition. So no stored
  written-condition value carries the flag, and `holdsTooLarge` can only find a flag that an entry merge in the
  same `conditionOf` call produced.
- **Probed at HEAD, each reported exactly once at the site that crossed the limit:**
  - `S: A and B` (shapes whose `x` entries merge past 256)
  - `Box<A and B>`
  - shape `C { y: A and B }` used by two functions
  - a `match` case
  - an associated type requirement
  - `C and D` merging through nested shapes
  - `shape A { x: G6 }` used twice

  `S: A, T: S and B` (meets through bounds, never built by `conditionOf`) reports nothing and returns promptly.
- **Earlier debt (flag missing from the key): moot.** Written conditions are stored without the flag.

# Re-review 3 — 0dd07af14..da9bc4705 (derived conditions past the limit)

This is still a second witness: validate each point yourself and decide.

```
REVIEW: phase d1 (debt), re-review 3
VERDICT: approve (nits only)
```

The finding is addressed. Past the limit, `conditionOf` meets the part that would cross it by `guaranteedBy`, a
weaker single conjunction, and keeps building, so a derived condition is known less precisely instead of reading
as the error type. Only written sites read the flag (`reading.ts`, `any-types.ts`), and they still report the
condition and read it as a mistake.

I checked whether the weakening could ever loosen a requirement. Substitution and instantiation
(`conditionTypesMapped` → `conditionChanged`) rebuild one conjunction at a time and never multiply. Kind bounds and
narrowing go through `conditionChanged` too. Every requirement a caller must meet is a written condition, which is
reported and never weakened. So "less precise, never wrong" holds as far as I can see.

## Nits (no need to file)

1. **Two measures of one limit.** `and` counts before normalizing (the product of the alternatives built so far),
   while `or` counts after (`isTooLarge`: `alternatives.length`, deduplicated and absorbed). `or` of 300 copies of
   `extends {a: Int}` is accepted, but an `and` whose 289-alternative product normalizes to 1 is reported. §8.5
   says "once its groups are distributed". Pick one measure; pre-normalization matches the spec text and the
   reason for the limit.
2. **`eitherOf` no longer bounds its own work.** A written `or` of 2000 alternatives runs `normalCondition`'s
   pairwise pass (652 ms here) before `isTooLarge` reports it. The cost is quadratic in source size, not
   exponential, so it is acceptable; an early count check would keep it at a few ms.
3. **`guaranteedBy(part as Condition)` relies on an unstated invariant.** It is only reached when `written.length >
   1`, which means `part` is a `Condition`. Narrow on `'alternatives' in part` rather than casting.
4. **`any-types.ts` reports 5842 at the first shape's span**, while the crossing is made by the whole meet. The
   operand's span would point at the cause.
