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

## Follow-up review: `2bb1c729d` (decision 38 as amended in `9073028dc`)

```
VERDICT: changes required
```

This is still a second opinion; check it yourself.

What works, checked against the build:
- `s->id` under `S: Account` and under `S: Account | Device`, and `s?->id`.
- `s->owner` is refused where one member lacks it, and `*s` through a bound is refused.
- The narrowing-nothing test is in place (`x->kind == "a"` then `x->r` gives 5013).
- Runtime reads through a bound.
- Moving `valuesBehind` into `types/properties/handles.ts` and sharing it with `isConstrained`
  keeps one home. `isConstrained` must see a shared bound as a constraint for the same reason it
  sees a field bound as one.

### Must fix

1. **Double standard: `->` reads through an open handle only when it is bare.** It fails once the
   handle is narrowed. Under `fn f<S: A | B>(s: S)`, `if s is A: s->r` reports 5220 ("not
   shared") on `s->`. The same test through `.` under `S: C | D` reads `s.r` without complaint.
   `S: A?` with `if s is none: … else: s->r` works, because the difference is narrowing an open
   type, which `openTypeBoundOf` reads.

   The cause: `valuesThrough` (`dereference.ts`) sees through the open type with a bare
   `openTypeBoundOf(handle) ?? handle`. `.` goes through `fieldOf` and `storedFieldOf` /
   `askLaidOut`, which read a meet part by part. So the meet `S & A` that `is A` leaves has no
   bound and no shared value.

   The acceptance says "as `.` reads through a bound", and `is` is the recommended way to narrow a
   handle union (see the nit below), so this is the main case.

   Fix: see through the open type the way `.` does. Ideally that is one helper in
   `conditions/reading/open-bounds.ts`: "the closed type every value of this is one of, each open
   part read through its bound and the meet taken".
   - `holders.ts` already has exactly this, as the private `closedOf`. That is the second copy;
     make it the shared one.
   - Use it in both `valuesThrough` and `holders.ts`, then add `if s is A: s->r` to the bound
     cases in `shared-fields.spec.test.ts`.

### Nits

- **Spec wording (decision 38 as amended):** "a local copy narrows" can't be done for the union
  case, which is the only one it is about. `*x` on `x: A | B` is refused (5220), and `x->` on its
  own is not an expression. What does narrow is a type test on the handle:
  `if x is A: x->r` checks clean. Say "a type test on the handle narrows (`x is A`)" instead.
- The 5220 text "not shared" is misleading for `s->` on `S & A`: the bound is shared. This goes
  away with the fix above.

### Root cause

"Read an open type through its bound" exists in two forms. One reads layouts part by part
(`askLaidOut` and `storedFieldOf`, used by `.`). The other reads only a bare open type
(`openTypeBoundOf`, used by `->`, and part of `holders.closedOf`). Each new construct that needs
to see through an open type picks one, and the narrowed forms (meet, difference) behave
differently depending on which. One named reader for "the closed type behind this" would end it.

Verified by running probes against the build (`.` versus `->` under a narrowed bound, the
optional bound, and `*x` on a union).

## Follow-up re-review: `cdca36b47`

```
VERDICT: approve (one move recommended before merge)
```

This is still a second opinion; check it yourself.

- **Must-fix (`->` through a narrowed bound): fixed.**
  - `valuesThrough` now reads through `closedOf`, so `S & A` under `S: A | B` reads as `A`.
    `if s is Account: s->owner` checks, and it runs (`nameOf` in the runtime test).
  - `closedOf` is now one shared helper, used by `holders.ts` and `dereference.ts`.
  - The new tests cover writes through a single shared bound, the refused write through a union
    bound, an argument outside the bound, and runtime.
- **Placement (cohesion by feature), recommended:** `closedOf` went to
  `constructs/narrowing/closed-types.ts`. But it is a pure type reader: it knows nothing about
  facts or paths, and its own banner defers to `types/conditions/reading/open-bounds.ts`. Its
  natural home is beside `openTypeBoundOf` in `open-bounds.ts`. As placed, dereference and the
  next reader of a closed type depend on the narrowing construct for a type-algebra question.
  It's a single `tsm move`, with no behaviour change.
- **Spec nit (decision 38's "a local copy narrows"):** not addressed in this diff. If that's
  intended, leave it for phase 7's spec sync.

Verified by running the conditions and narrowing tests: 32 files, 1085 tests, all passing.

## Delta re-review: `57f187dea` (after QA)

```
VERDICT: approve
```

This is still a second opinion; check it yourself.

- **The `Never` guard moved from `stepRead` up to `partRead`. That's correct, and it fixes a
  root cause, not a symptom.** A branch that an instantiation empties (`S & S1` with `S = S2`)
  now emits `unreachable` for every kind of part: `behind`, `inside` and `given`, not only
  `step`. The old guard handed back the `Never` value's register as the part's result, using one
  register as a value of two types. The new one allocates a register of the result type, as
  `trait-objects.ts` already does for a `Never` receiver. The new runtime test pins
  `s is S1` / `match` through `->` with both a direct argument and a union argument.
- **Still open, recommended:** move `closedOf` from `constructs/narrowing/closed-types.ts` to
  `types/conditions/reading/open-bounds.ts` (see the previous section).

Verified by running the conditions and lowering tests: 27 files, 765 tests, all passing.

## Delta re-review 2: `a604faf19` (after QA re-check 2)

```
VERDICT: approve with debt
```

This is still a second opinion; check it yourself.

- **The write and `&` pass through a narrowed, instantiation-emptied handle are correct.** `locate`
  stops at a `Never` step and returns undefined. `writePlace` and `passedArguments` then emit
  `unreachable`. The new tests run a write and an `&` pass through `if s is Account` with both a
  `Device` and an `Account`.
- **Debt, filed as Q207: the same guard now repeats in three places.** `partRead`, `writePlace`
  and `passedArguments` each check for `Never`, emit `unreachable` and make a placeholder
  register. This breaks "contain complexity": the same guard repeats across callers. The guards
  are symptoms. The cause is that a branch an instantiation makes dead is lowered anyway, because
  decisions are never re-taken per instantiation (`decidedOf` and `isRuledOut` are
  `instantiated: asChecked`). Deciding type tests per instantiation rules the branch out once and
  deletes all three guards. Don't add a fourth guard in the meantime: route a new kind of place
  access through `locate`.
- **Still recommended:** move `closedOf` to `types/conditions/reading/open-bounds.ts`.
- There is an untracked `.../conditions/zz-probe.test.ts` in the worktree that isn't mine, and it
  fails to load. Delete it before running verify.

Verified by running the conditions and lowering tests: 767 tests, all passing, not counting that
probe file.
