---
description: Review of type-conditions phase 4c (getter requirements, results met by inclusion), commit 61044a3c2 — read before fixing 4c or starting 4d's converted traits and any(X)
owner: type-conditions
status: active
applies_to: src/compiler/checker/resolution/conformance, src/compiler/checker/types/traits/trait-record.ts, src/compiler/lowering/flow/operations.ts, src/compiler/lowering/values/required-fields.ts, src/compiler/lowering/synthesized/trait-objects.ts
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, traits, getters, inclusion]
---

# Review: phase 4c

REVIEW: phase 4c (diff `96be415f4..61044a3c2`)
VERDICT: changes required (two small items)

This is a second witness, not an instruction: validate each item yourself and decide.

The checker side is clean, and it is small because the right parts already existed:
- `x: T` and `fn get x` normalize into one `GetterRequirement` at the record, so no rule tells them
  apart.
- `isWithin` replaces `sameNormalForm` at the two meeting sites.
- The parser's `requirement` refusal is gone.
- `MetField.types`, `fittedResult` and the `fits/index.ts` cohesion exception all go, because the
  conversion is now derived rather than carried. That is derive-never-mirror working.

The acceptance tests are present: `price: 1` / `-> 1` against `Int`, and `Array<Int>` into
`Array<Int?>` both generically and through `any`. I also probed the paths the diff doesn't touch,
in a scratch test outside the repo. A `toJson` giving `String`, `Array<Int>` or `Int?` was encoded
directly, through a derived codec and through `json.encode`, and all ran correctly. A requirement
taken as a method value is refused before lowering, so nothing escapes there.

## QUALITY — must fix

1. **Contain complexity / DRY: "convert what a requirement's witness gives into what the site wants"
   is written three times, with two different guards.**
   - `flow/operations.ts` `called`: `call.kind === 'requirement' ? resultOfCall(…) : result`, then
     `emitFunctionCall(…, reference(gives))`, then `gives === result ? returned : fittedIn(…)`.
   - `values/required-fields.ts` `readRequiredField`/`readMetField`: `resultOfCall`, then
     `emitFunctionCall(…, reference(gives))`, then an unconditional `fittedIn`.
   - `synthesized/trait-objects.ts` `dispatchEntry`: `resultOfCall`, then `code.call`, `await`, and
     an unconditional `fittedIn`.

   `emitFunctionCall` already defaults its result to `resultOfCall(call)`, so two of the three pass
   that default back to it explicitly. The `kind === 'requirement'` branch is a case that
   reformulation deletes: for any other call, what the callee gives fits the site by identity.
   `gives === result` compares types by reference, while the other two sites don't guard at all.
   Pick one standard.
   **Direction:** give the emit the type the site wants (for example,
   `emitFunctionCall(context, toEmit, wanted?: Type)`). It types the register by what the callee
   gives and fits that into `wanted`. Then `called` and `readRequiredField`'s call arm become one
   line each, and the branch and the identity check go. The dispatch entry stays the one exception,
   because its await sits between the call and the fit. Say that in a line there.
   **Cost if unfixed:** 4d adds dispatch through converted traits and `any(X)` over structs, so each
   new call path re-derives the rule or silently skips it. `SynthesizedCode.call` (codecs) and
   `host-externs.ts`'s `codecCall` already skip it. They work today, per the probes above, only
   because their consumers take the witness's layout as it is.
2. **AGENTS.md "every file opens with a banner": `surface/declared/checked-layout.ts` lost its
   banner.** The diff deleted line 1 along with the unused imports. Restore it, worded for what the
   file now holds (a struct's laid-out fields, an enum's variant members, how a member meets a
   required field).

## QUALITY — filed as debt

1. `dispatchEntry` now converts its result from the closed call (lowering-derived) but its arguments
   from `TraitObjects.memberSignatures` (checker-computed). These are two ways inside one function.
   Deriving the arguments too would shrink `TraitObjects`. → **Q200**

## CORRECTNESS

1. **Question (seam): the checker accepts with `isWithin`, and lowering converts with
   `checker.fitValue(…) ?? unreachable(…)`.** These are two relations answering one question. For
   every pair `isWithin` accepts, does `fitValue` produce a fit? If not, a program the checker
   accepts crashes in lowering. If the implication is a stated invariant, pin it with a fast-check
   property over the type arbitraries the conformance tests already have. If it isn't, it belongs
   in 4c.
2. **Question:** `Annotations.ofField` now answers `[]` for a field member declared by a
   `FunctionDeclaration` (a getter requirement). Are a getter requirement's annotations checked
   once elsewhere (as a function's), or dropped? Either way, a short reason beside the clause.

## Nits

- `trait-record.ts` `resolveTraitRecord` builds the same `GetterRequirement` literal twice. A
  `getterResultOf(member): Type | undefined` (field: resolve `member.type`; getter: `resultOf`;
  else `undefined`) and one literal would read as "two spellings, one requirement", which is the
  rule.
- `MetField` is now `{ witness: () => Witness }`, a one-field wrapper. `fieldMeeting` and
  `memberFieldMeeting` could answer the thunk itself. It is optional, but its doc says "converts
  into what it gives", which the type no longer carries.
- `docs/reuse/lowering-and-ir.md`: "its witnesses and types from `TraitObjects.fieldMeeting`".
  The types are gone.
- `any-variance.test.ts` dropped its `takeExact(IntSource)` negative case instead of flipping it.
  `result-inclusion.test.ts` covers the positive, so the drop is fine, but the test's name still
  promises "exact `self` on witnesses", and only the `self` half is left.

## Root cause / design

- **Lowering emits a call typed by what the site says, not by what the callee gives.**
  `emitFunctionCall`'s `given?: TypeReference` labels the register. Before inclusion, the two always
  shared a layout, so labelling was enough. Rule 1 breaks that assumption, and the override is now a
  trap: any caller passing `given` labels a register with a type it may not hold. Item 1 is this
  root's symptom, and the fix is the same: the emit owns "callee's result → site's type", once.
- **Note, not a finding:** spec §5.2 (`02-structs.md:113`) still says "a trait requires a field
  instead, which a getter meets". This is expected until phase 7's spec pass, but list it there
  so it isn't missed.

## ARCHITECTURE DOC

Accurate. `docs/reuse/` needs the nit above. If item 1 lands, update `emitFunctionCall`'s line in
`docs/reuse/lowering-and-ir.md`.

## Re-review: `12474029f`

REVIEW: phase 4c, fixes (diff `61044a3c2..12474029f`)
VERDICT: changes required (two trivial items; approve once they land)

This is a second witness, not an instruction: validate each item yourself and decide.

### Fixed

- **Item 1:** `calls/fitted-calls.ts` `emitFunctionCallInto` is the one home of "what the callee gives → what the site wants". `emitFunctionCall` types by the callee, and `narrowed` is now a named label with its contract stated (same layout, a literal as its base). The `dst` parameter is gone. `SynthesizedCode.call`'s overloads make "a numbered entry names its result" a type error rather than an `unreachable`. The `call.kind === 'requirement'` branch in `called` stays, with its reason written: narrowing (a literal site type) and widening (inclusion) are two problems, not one. Accepted.
- **Item 2:** the banner is restored.
- **Seam question:** `within-fits.test.ts` asks every pair of the algebra universe, and it found real gaps (uninhabited types), now fitted by `uninhabitedFit`. That is the right answer, and better than a sampled property.
- **Annotations question:** answered in a comment. All the nits are fixed.

### QUALITY — must fix

1. **Readability: `refuseRequiredDefaults` lost its TSDoc.** `refuseGettersRequiredTwice` was inserted between that doc ("A trait's required function takes no defaults (§8.2)…") and its function (`constructs/declarations/declarations.ts:293`). The doc now sits orphaned above another function's doc. Move the new function above it.
2. **Cohesion / AGENTS.md "a new hit is fixed by a move first": a new catalog file for one diagnostic, paid for by raising the `tsm.json` cap (`checker/diagnostics=16` → 17).** `getterShape`, the other "how a getter is written" diagnostic, lives in `diagnostics/values.ts`. Put `getterRequiredTwice` beside it (next free code in that block), delete `traits.ts`, and revert the cap.

### Notes, not findings

- `uninhabitedFit` widens fitting beyond witnesses: a value of any decidedly empty type (`Void`, `Box<Never>`) now fits every type, as `Never` does. That is consistent with Rule 1. Since it is user-visible (an assignment that was an error is now accepted), QA should pin one such program.
- B.5: `12474029f` is `refactor(…)` but carries two behaviour changes (5810 and `uninhabitedFit`). Split them if you rebase anyway; otherwise, mention them in the hand-off.

ARCHITECTURE DOC: accurate. `docs/reuse/lowering-and-ir.md` lists `emitFunctionCallInto`.

## Re-review 2: `b21c35419`

REVIEW: phase 4c, fixes (diff `12474029f..b21c35419`)
VERDICT: approve

This is a second witness, not an instruction: validate each item yourself and decide.

- **Item 1: fixed.** `refuseRequiredDefaults` has its TSDoc back, and `refuseGettersRequiredTwice` sits above it.
- **Item 2: fixed.** `getterRequiredTwice` is beside `getterShape` in `values.ts`, `traits.ts` is gone, and the cap is back at 16.
- The uninhabited-result program is pinned in `result-inclusion.test.ts`.

Optional nit: 5810 opens a fourth code block in a values catalog for one diagnostic. A free code in 5200–5299, next to `getterShape` (5223), would keep the block list as it was.
