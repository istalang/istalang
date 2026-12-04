---
description: Review of type-conditions phase 6g (decision 37 `==`/`!=` against a literal narrow as `is`; decision 38 `->` reads a shared field on a union of shared structs), diff 6a191f75a..f878585da — read before fixing 6g or merging phase 6
owner: type-conditions
status: active
applies_to: src/compiler/checker/constructs/patterns/equality.ts, src/compiler/checker/constructs/expressions/operators/decided-conditions.ts, src/compiler/checker/constructs/expressions/access/dereference.ts, src/compiler/lowering/flow/places
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, narrowing, equality, shared-structs]
---

# Review: phase 6g

```
REVIEW: phase 6g
VERDICT: changes required
```

This is a second opinion, not a ruling. Check each point yourself and decide.

The equality half is clean. The `None`-only `noteTest` path became one `valueTestOf`, driven by
`Equality.tested`. That removes a special case instead of adding one. I checked these against the
build and they behave as specified:

- `k == "a"` and `!=`, with the literal on either side.
- `x.kind == "circle"` on a union type and under a union condition.
- `n == 1` on a `Float` doesn't narrow.
- `-0.0` behaves the same under `==` and under `is`.
- `x->id` reads correctly at runtime.

## QUALITY — must fix

1. **DRY / One way per problem: `readEachMember` (new `lowering/flow/places/member-reads.ts`)
   re-implements `eachMember` (`lowering/values/members/index.ts`).** `eachMember` already
   switches on the union and passes each member as a `TypedValue` it has already taken out of the
   union. It moves what the callback returns into one `result` register, through the private
   `eachVariant`. The only difference in `readEachMember` is a `fittedIn`, which belongs in the
   callback.

   Both 6g callers (`readBehind` and `membersFieldRead`) call `outOfUnion` themselves, repeating
   what `eachMember` does. 6f's `membersFieldRead` already hand-rolled this; I missed it in the
   6f review.

   Fix:
   - Delete `member-reads.ts`.
   - Call `eachMember(context, union, { result, span }, (member) => fittedIn(context, read(member), result, span))`
     from `readBehind`, `membersFieldRead` and `readKeyed`. `readKeyed` can ignore the member's
     register.
   - If the `fittedIn` wrapper repeats at all three, add one optional `fit` to `eachMember`
     rather than a second helper.

   Cost if unfixed: two "switch on a union into one register" helpers in two folders, and the
   next one written picks whichever it finds first.

2. **DRY: "every member answers, so the union answers with the union of their answers" now has
   three copies.** `valuesBehind` (`dereference.ts`, new) repeats `sharedFieldOf`'s union branch
   (`field-types.ts`, 6f). Both also match the keyed branch at `field-types.ts:119`: map the
   members, give undefined unless every member answers, and union the answers.

   Fix: one helper in `types/algebra`, something like
   `unionOfEach(members, read, rules): Type | undefined`, called by all three. This is the third
   copy, so the rule calls for extraction now.

## QUALITY — filed as debt

None.

## CORRECTNESS

1. **A literal test through `->` narrows nothing** (filed as **B249**, needs a spec decision).
   Decision 38 says `x->id` reads "as decision 35's `.` does", and decision 35 covers narrowing as
   well as reading. Yet `if x->kind == "a": x->r` reports 5013 twice on `x: SA | SB`; `is "a"`
   does too. The cause is that `holders.ts` climbs only `field` steps and stops at `behind`.

   It would be sound: a handle's type never changes, and `kind: "a"` can't be rewritten to
   anything but `"a"`. But it needs a rule that narrows a handle union by what a test of its value
   rules out, which is new machinery. Pick one:
   - Have decision 38 say `->` only reads. This needs no code and fits the "conservative and
     simple" default.
   - Implement the narrowing as its own item.

2. **A changed behaviour is now pinned by a test:** `5 == t == 5` now reports `decidedCondition`.
   The first link narrows `t` to `5`, which decides the second. This follows from decision 37 and
   the warning is accurate. I'm flagging it only so the spec sync (§11.3 examples) doesn't
   contradict it.

## Nits

- `readBehind` builds `one = { register, type: member }` and then uses only `one.register`. This
  disappears with must-fix 1.
- `nested` (`equality.ts`) checks `isBelow` both ways. Check `types/algebra/questions.ts` for an
  existing "comparable" or "one within the other" question before keeping a private one. If there
  is none, it is fine where it is.
- B249 skips the ids B247 and B248. Both are closed but cited in reviews, so reusing them would
  make those references ambiguous. The tracker's "highest plus one" rule would reuse them; say if
  you'd rather renumber.

## Root causes / design

- **Lowering's union toolkit isn't being found.** `values/members/` already has `eachMember`,
  `eachVariant` and `onEachMember`. Phase 6f and now 6g each wrote a new switch-into-one-register
  in `flow/places/`, so the second copy is a search failure. `docs/reuse/lowering-and-ir.md`
  should map "read something per member of a union into one value" to `eachMember`. The 6g
  commit edited that file, but to point at the duplicate.
- **"A union answers what every member answers" has no home in the algebra.** Field reads, keyed
  fields and dereference each rediscovered the same shape. Once it has a name (must-fix 2), the
  next construct (a method shared by every member, `keyof` on a union) reuses it instead of
  copying it a fourth time.
- **Reducing `x->id` to `(x->).id` is the right call.** It reuses decision 35 whole instead of
  writing a second shared-field rule for handles. It has two side effects:
  - At runtime it builds a union of whole struct values (one switch to load behind each handle,
    a second to read the field). That's acceptable for now.
  - It is why narrowing doesn't carry through `->` (B249): the narrowing lands on the temporary
    union of values, not on the handle.

  If B249 is answered "narrow", the reduction has to keep a path back from the value to its
  handle.
- **Decision 38's wording ("as `.` does") reaches further than the plan scoped**, which is the
  same kind of spec slip that caused B248. Have each decision say which of "reads" and "narrows"
  it means.

## ARCHITECTURE DOC

Still accurate. After must-fix 1, make `docs/reuse/lowering-and-ir.md` point at `eachMember`,
not `readEachMember`. After must-fix 2, add the new algebra helper to
`docs/reuse/types-and-fitting.md`.

## Re-review: `7c536293c`

```
VERDICT: approve with debt
```

This is still a second opinion; check it yourself.

- **Must-fix 1 (duplicate of `eachMember`): fixed.** `member-reads.ts` is deleted.
  - `readBehind` and `membersFieldRead` call `eachMember`, which already takes each member out
    of the union, and do `fittedIn` in the callback.
  - `readKeyed` calls the now-exported `eachVariant`. That is right there: a key's member is a
    literal whose value is never read, so taking it out of the union would be wasted.
  - `docs/reuse/lowering-and-ir.md` now points at these.
- **Must-fix 2 (three copies of the union pattern): fixed.** `unionOfEach` (`types/algebra`)
  replaces all three copies: `valuesBehind`, the union branch of `rowFieldType`, and the keyed
  branch of `recordRowOfPart`. `tsm.json`'s export count and `docs/reuse/types-and-fitting.md`
  are updated.
- **Correctness 1:** B249 is in the tracker and waits on the spec decision about narrowing
  through `->`. Nothing to fix until that decision is made.
- **Nits: done.** The unused `one` is gone. `nested` stays private, which is fine.
- **Debt still open:** B249 (spec decision) and B246.

Verified by running the conditions, narrowing, patterns and lowering-flow tests: 42 files,
1179 tests, all passing. Typecheck is clean.
