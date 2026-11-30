---
description: review of Q163 (one representation for "already reported" in the checker), 5e90c7a2c..d056e3adb — read before reworking the reported-bound or cut-short-pattern paths
owner: flaky-debt
status: active
applies_to: src/compiler/checker
last_verified: 2026-11-30
last_updated: 2026-11-30
tags: [review, checker, error-type, q163]
---

# Q163 review

```
REVIEW: phase (tracker item Q163, 5e90c7a2c..d056e3adb)
VERDICT: changes required
```

This is a second opinion, not an order. Check each claim yourself before you act on it. The
regressions below were reproduced by running the same programs at `5e90c7a2c` and at `HEAD`
(`reportedCodes`).

The direction is right. The `associatedType` rule now has `fieldType`'s contract (undefined means
none, the error type means a read through a mistake). `boundReported` is gone, and the cut-short fact
now lives in one reader. But the change only moved the sentinel recognition from the writers into
the rules. It did not collapse it, and one of the three rules was missed, which caused two new
diagnostics. Net lines: −2.

## QUALITY — must fix

1. **No double standards / DRY: the three sibling rules now have two contracts.** `associatedType`
   and `fieldType` return `Type | undefined` and use the error type for "read through a mistake".
   `keysOf` still returns `errorType` for both "no struct type, report it" and "read through a
   reported bound, stay silent". So `keysWritten` cannot tell the two apart. It used to rely on
   `boundReported(associated)`, and now it reports:
   - `trait Link:\n  type Child is Link & struct { next: Self.Child.Child }\n  type K is struct { k: keyof(Self.Child) }`
     → base `[5137]`, HEAD `[5137, 5160]`
   - the same with `Self.Child["zz"]` → base `[5137]`, HEAD `[5137, 5160]` (`fieldWritten` calls
     `keysWritten`)

   The associated sentinel (`memberOf: errorType`) is recognized only in `associatedTypeOf`
   (`memberUnionOf(of)?.kind === 'error'`). `keysOf` and `fieldType` read through `fieldSource` and
   never see it. Fix: one owner that every rule reads through. Either give `keysOf` the same
   `Type | undefined` contract and have `fieldSource`/`recordRowOfPart` read a reported associated
   bound as an error row, or have the reported stand-in also carry `structs: [reportedStructBound]`
   so the field-bounds error rule covers it with no new branch. Pick whichever deletes more.
   Cost if unfixed: every new rule over a bound has to rediscover the sentinel. That is the exact
   pattern Q163 was filed to end.

2. **Order-dependent error rule in `FieldBounds.field`** (`field-bounds.ts:66`).
   `exactType(applicable)` takes the *first* type rule, so whether a reported `[_]: error` bound
   silences a read depends on where it is written:
   - `fn g<S is struct { [_]: Int } & struct { [_]: Undeclared }>(s: S) -> S["a"]: s.a` → HEAD
     `[4000, 5013, 5161]` (base `[4000, 5013]`, so 5161 is new)
   - the same with the bounds swapped → HEAD `[4000]`

   The removed `boundReported` used `.some(...)`, which did not depend on order. The error type
   should absorb every other rule: an error rule among `applicable` decides the field, wherever it
   stands (Local reasoning: the result must not depend on the order a user wrote two bounds in).

3. **DRY / Contain complexity: "a cut-short name is the error type, silently" has two homes.**
   `resolve-type.ts` `namedType` already returns `errorType` with no report for an undefined entity
   or a missing member name. `resolvedOrCut` plus the `patternCutShort` export re-derive the same fact
   from syntax, only because `namedByPattern` filters the head out first
   (`entityOf(...)?.kind === 'type'`). Letting a cut-short head through that filter
   (`cutShort(named.path) || …`) hands it to the resolver, which already owns missing names. That
   deletes `resolvedOrCut` and `patternCutShort` (about 15 lines), which is what the item asked for:
   resolve it once, where the fact is owned. Check first that `wholeTypeNamedByPattern`'s generic
   check doesn't choke on an entity-less head. It should return `named` unchanged.

## QUALITY — filed as debt / to state

1. **B.1, silent decision:** two parts of the item, `Desugar.reported` (`isBlockMissing`) and
   `Computation.#alreadyReported`, are untouched, and nothing says why. My read:
   `#alreadyReported` already dispatches on the two canonical forms (`'misfit'` and the error type),
   so it is the target shape, and keeping it is defensible. `Desugar.reported` re-derives a fact the
   parser reported from syntax, the same shape as `patternCutShort`. If the core built for a missing
   block held the `Missing` node, `expressions.ts` `Missing: alreadyReported` would type it as the
   error type, and the hook might go. Either do it or record why it stays in the tracker row
   (question, not defect: it may be load-bearing for tools reading the core).

## CORRECTNESS

1. The two regressions in must-fix 1 and 2: new 5160 and new 5161.
2. Test gap: `check-totality.test.ts` gained only the parameter case. Someone already has
   uncommitted cases for keys through a reported associated bound in the worktree. Also add the
   swapped-order pair from must-fix 2.
3. `shortfalls/associated-types.ts`: when `of` is the error type, it used to return a shortfall and
   now returns none. That looks like an improvement (silent through a mistake), so no action, just
   noting the behaviour change.

## Root cause

The fix did *move* the "read through a mistake" knowledge from consumers into rules. But the reported
associated bound is still encoded as a shape (`memberOf: errorType`) that each rule has to recognize
on its own, so a rule that forgets it (`keysOf`) leaks a diagnostic. Root cause 2 asked for one
representation that consumers dispatch on. Here that means one reader of a bound (`fieldSource` /
the bound tables) that turns a reported bound into the error type, or an error row, *once*. Then the
existing `of.kind === 'error'` / error-rule checks cover every rule, and none needs its own clause.
The same mindset explains must-fix 3: a fact the resolver already owns (missing name ⇒ silent error)
was re-derived beside it instead of routed to it.

## ARCHITECTURE DOC

Still accurate. `docs/reuse/types-and-fitting.md` was updated for `sameOptionalType`. If `keysOf`'s
contract changes, update its `TypeRules` TSDoc beside `associatedType`'s.

---

# Re-examination: 4cb6edb8c (whole item 5e90c7a2c..4cb6edb8c)

```
REVIEW: phase (Q163, re-examination)
VERDICT: changes required (small: one in-scope deletion, plus a note in the tracker)
```

This is still a second opinion. Check it yourself. `check-totality.test.ts` passes at HEAD (82/82).

## Resolved

- **Must-fix 1 (keysOf, new 5160).** The reported associated stand-in now also carries
  `structs: [reportedStructBound]`. Keys and fields read through it go through the field-bounds error
  rule that already existed, so no rule gains its own clause. That is the collapse the item asked
  for. `keysOf` keeps its single-error contract, and that is fine now that nothing has to tell the
  two errors apart. Tests cover `keyof`, `["x"]` and both cycle shapes.
- **Must-fix 2 (order dependence, new 5161).** `mistaken = applicable.some(...)` makes the error rule
  absorb the others in either order, and both orders are tested. Note: it also overrides a named exact
  type in another bound (`a: Int` beside `[_]: Undeclared` gives `a` the error type). I take that as
  intended: the error type absorbs.

## Still open — must fix

1. **DRY: the cut-short fact still has two homes** (earlier must-fix 3, unchanged).
   `resolvedOrCut` and `patternCutShort` (`signatures.ts:186`, `parameters.ts:64`) re-derive what
   `resolve-type.ts` `namedType` already does silently: `entity === undefined ||
   members.some(isMissingName)` gives `errorType` with no report. That covers both `Point.{x}` (a
   missing member) and a bare missing head (no entity). Let a cut-short head through
   `namedByPattern`'s `entityOf(...)?.kind === 'type'` filter, and both functions can be deleted.
   Source lines are now exactly flat (src without tests: +99 −99). This deletion is the part of the
   item that would make them fall, and the item asks for exactly this ("resolved once where the fact
   is owned; net lines should fall").

## Still open — state the decision

1. `Desugar.reported` and `Computation.#alreadyReported` are still untouched, and I find no note
   saying why. Keeping `#alreadyReported` is defensible: it dispatches on `'misfit'` and the error
   type, the target shape. `Desugar.reported` is the same syntax re-derivation as `patternCutShort`.
   Change it, or record in the tracker row why it stays. Don't leave it silent.
2. QA's ambiguity A (`S.Nope` through `[_]: Undeclared` now reports 5132) is a product call. I
   agree it is a separate mistake, since that bound speaks only of fields, so the new 5132 looks right
   to me. Whoever decides should record the decision.

## Root cause (update)

Root cause 2 of the merge review is fixed for bounds: a reported bound is now error-typed rules that
the existing absorbing rule covers. The leftover is the same mindset at a smaller scale: a fact a
lower layer already owns (missing name gives a silent error) is checked again next to it, instead of
being routed to that layer.

## Closing note (after gevu's decisions, #475255)

The open must-fix is withdrawn. A cut-short `NamePattern` (`Int.`) has no `NamedType` to hand the
resolver, so routing only the struct case there would split the fact across two homes. Keeping
`resolvedOrCut` as the single owner is the cleaner choice. The reasons recorded for keeping
`Computation.#alreadyReported` and `Desugar.reported`, and for 5132 on `S.Nope`, are sound.
Verdict: **approve**.

---

# Re-examination: 82b4d7f6d (whole item 5e90c7a2c..82b4d7f6d)

```
REVIEW: phase (Q163, re-examination 2)
VERDICT: changes required (one line at one call site; the rest is debt)
```

This is still a second opinion. Check it yourself. The totality and `types/traits/fields` tests pass
(104/104). I compared probes at base, at 4cb6edb8c and at HEAD.

## Resolved / improved

- `keysOf` now shares `associatedType`'s and `fieldType`'s contract: undefined means none, the error
  type means a read through a mistake. `fieldSource.keys` answers the error type when
  `bounds.mistaken`. So the three sibling rules have one contract, and `keysWritten` dispatches on it
  (`keys === undefined`) with no owner check. Good.
- `FieldBounds.mistaken` names the absorbing rule once, and `field()` and `keys` both read it.
- `h<S>("a")` passing a key to a `keyof(S)` parameter through `[_]: Undeclared`: base and 4cb6edb8c
  gave `[4000, 5001]`, HEAD gives `[4000]`.

## Must fix

1. **The contract is collapsed again at the consumer that needs it** (`indexing.ts:48`).
   `rules.keysOf(container, []) ?? errorType` merges "none" and "mistake" back together. So a read
   through a mistaken bound sets `byKey = false` and falls into the `[]` operator lookup:
   `fn g<S is struct { [_]: Undeclared }>(s: S) -> Int: s["a"]` gives HEAD `[4000, 5016]` ("'[]'
   isn't defined for S and String"). That is a cascade, and a misleading one, since it claims `S`
   can't be indexed at all. Base and 4cb6edb8c had a cascade too (`5001`), so this is not a new extra
   diagnostic, but it is exactly the "read through a mistake is silent" rule Q163 exists for, and the
   fix is to dispatch: error type ⇒ return `errorType`; undefined ⇒ the `[]` operator path.
   (No double standards: one representation, but this consumer folds the two meanings back into one.)

## Filed as debt / nits

1. **Readability: `?? errorType` adapters at eight call sites** (`structs.ts` `hasKeys`,
   `struct-fields.ts` twice, `struct-comprehensions.ts`, `must-use.ts`, `struct-keys.ts`
   `withoutKeys`, `program-type-rules.ts` `isKeyOf`, `computed-reduction.ts`). Where a caller only
   asks "are there usable keys?", folding the two together is semantically fine. But
   `(keysOf(…) ?? errorType).kind !== 'error'` turns undefined into the error type only to test for
   the error type: write `keys !== undefined && keys.kind !== 'error'`, or have the caller dispatch.
   This is also why source lines now *rise* (src without tests: +135 −122 over the whole item),
   against "net lines should fall". The adapter lines are the growth. Not blocking. The contract
   unification is worth more than 13 lines.

## Root cause (update)

The representation is now right. What is left is consumers translating it back into the old punned
form at their edge (`?? errorType`) instead of dispatching on it. A new contract only pays off once
every consumer stops converting it back.

---

# Re-examination: c9c008603 (whole item 5e90c7a2c..c9c008603)

```
REVIEW: phase (Q163, re-examination 3)
VERDICT: approve
```

This is still a second opinion. Check it yourself. The totality and `types/traits/fields` tests pass
(105/105).

- **Must-fix resolved.** `checkIndex` now dispatches on the contract: undefined goes to the `[]`
  operator, and error keys reach `fit(key, errorType)`, which is silent. `s["a"]` through
  `[_]: Undeclared` gives `[4000]`, and there is a test for it.
- **Nit resolved.** `hasKeys` and `isStructNotKnown` test `keys !== undefined && keys.kind !==
  'error'`, and the redundant `type.kind !== 'error'` is gone because `keysOf(error)` already
  answers the error type. The `?? errorType` uses that remain are at callers that need a `Type`
  value (reductions, unions, `membersOf`, `isKeyWithin`). That is legitimate.
- **Nit, optional:** in `checkIndex`, `byKey` and `expectedKey !== undefined` are now one fact under
  two names (`expectedKey` is undefined exactly when `keys` is). Using `byKey` in both places, or
  dropping it, would read in one pass.

Source lines over the item end at +142 −127. The rise is the price of one contract for the three
rules instead of a predicate per consumer. I accept it.

---

# Re-examination: 217b931e3 (whole item 5e90c7a2c..217b931e3)

```
REVIEW: phase (Q163, re-examination 4)
VERDICT: approve
```

This is still a second opinion. Check it yourself. The totality, `types/traits/fields` and
`expressions/access` tests pass (169/169).

- Error keys no longer reach `declaresIndex`, so a read through a mistake beats a declared index
  (`l[1]` on `X.Child` with a cycle-reported bound gives `[5137]`, and there is a test for it). That
  is the absorbing rule applied consistently: a broken bound says nothing about indexing.
- The `byKey` alias is gone, as the nit asked.
- **Nit, optional (Readability / Local reasoning):** the "mistake" case is now spread across three
  conditions (`indexed`'s `keys.kind !== 'error'`, `isKeyOf`'s `keys !== undefined`, and
  `expectedKey !== undefined`). It works because `fit(_, errorType)` is silent. One early dispatch
  after `keysOf` would say it in one line and leave the rest about real keys: settle the index for
  tools, then return `errorType` when `keys?.kind === 'error'`. Not blocking.

---

# Re-check: 19d7527cc (diff ca9329122..19d7527cc), `any(Named.Tagged)` (fuzz seed 707)

```
REVIEW: phase (Q163 follow-up)
VERDICT: changes required (one new cascade; the fix belongs in namedPathOf)
```

This is still a second opinion. Check it yourself. I compared probes at ca9329122 and at HEAD.

## Good

- `resolveConstraint` now reads its path through `namedPathOf`, the reader `namedType` already uses,
  instead of `entityOf(lastName(path))`. That is DRY. `any(Named.Tagged)` now reports 5102, there is
  a test for it, and the unexplained error type is gone.

## Must fix

1. **New cascade: an unresolved module member is read as "an associated type past a name".**
   `namedPathOf` puts every part after the last resolved one into `members`. After a *module*
   entity, that part is a missing export the binder already reported (4009), not an associated
   type. The new `members.length > 0 ⇒ notTrait` clause can't tell the two apart:
   - `import * as json from '/std/json'\nfn f(x: any(json.Nope)) -> Int: 1` → ca9329122 `[4009]`,
     HEAD `[4009, 5102]`
   - the same with `any(time.Nope.Deeper)` → `[4009]` → `[4009, 5102]`

   One representation, no punning: `members` means two things here. Fix it at the owner.
   `namedPathOf` should not report members past a module entity (entity undefined, or a variant of
   its own, for a path stopped at a module), so both consumers see "already reported". Don't add a
   module check in `resolveConstraint`.

## Pre-existing, same root (filed as debt)

- Type position has the same cascade at base: `fn f(x: json.Nope) -> Int: 1` → `[4009, 5019]`
  ("'json' is not a type"). The `namedPathOf` fix above removes it too, with no change to
  `namedType`.

## Nit

- Two spellings of "cut short" now sit side by side: `resolveConstraint` uses `cutShort(node.path)`
  and `namedType` uses `members.some(isMissingName)`. Once `namedPathOf` owns the path's meaning, it
  could carry that too (No double standards).

---

# Re-check: 835661c4f (diff 19d7527cc..835661c4f)

```
REVIEW: phase (Q163 follow-up 2)
VERDICT: approve
```

This is still a second opinion. Check it yourself. The totality and `types/written` tests pass
(141/141).

- **Fixed at the owner.** `namedPathOf` now gives "names nothing" for a path that runs past a
  namespace. So `members` means only associated types, and every caller (resolve-type,
  constraints, body-recursion, implied-constraints, pattern-forms, `namesBare`) already handled
  `entity === undefined` as "reported elsewhere". `any(json.Nope)`, `any(json.Nope.Deeper)` and
  `json.Nope` give `[4009]` (no extra 5102, and the older 5019 is gone too), and there are tests for
  all three.
- **Nit resolved.** "Cut short" is spelled `members.some(isMissingName)` in both readers.
- **Nit, optional:** `name` is undefined exactly when `entity` is, so `resolve-type.ts` checks both,
  which is redundant. Not blocking.

---

# Re-check: Q166, 09efcb423 (diff 3d36333d0..09efcb423)

```
REVIEW: phase (Q166)
VERDICT: approve
```

This is still a second opinion. Check it yourself. The checker suite passes (186 files, 5421 tests).

- **Done as directed.** One named reader, `knownKeys`, sits beside the `TypeRules` contract. All
  five predicate sites now make one `undefined` check. The `?? errorType` folds are gone: the
  remaining `?? errorType` sites are reductions that must yield a type (`computed-reduction`,
  `substitution`, `withoutKeys`, now commented as such). `checkIndex` keeps the raw three-way answer
  on purpose, since a mistake there has to reach the silent `fit`. That is legitimate.
- **`must-use` `?? neverType`.** It behaves the same as before (`membersOf(error)` produced no
  literal key either), and it now says what it means: no keys, so no stored fields.
- **`isKeyOf`.** An error key against unknown keys now answers false where it used to answer true.
  The only caller, `checkIndex`, then reaches `fit(_, errorType)` and returns `errorType`, the same
  outcome as before. No behaviour change.
- **Question (possibly load-bearing):** `givesKeysOf` now answers true when the subject's keys are
  unknown, so a comprehension over a subject with *no* keys records its literal as fitting and drops
  the 5xxx `comprehendedFields`. The comment says "none" was reported where the keys are read (the
  field-pass header). If a header over a keyless, non-error subject can go unreported, this silences
  it. A one-row test (a comprehension over `Int` fields into an opaque struct) would settle it.
- **Nit, optional:** every call is `knownKeys(rules.keysOf(x, w))`. A reader shaped
  `knownKeysOf(rules, of, without)`, as the merge review suggested, would shorten each site and keep
  the raw answer out of the callers' reach.
