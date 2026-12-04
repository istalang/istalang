---
description: cold review of type-conditions phase 2c (TraitRecord with getters, Witness = call | field) — read before fixing 2c or starting phase 4
owner: type-conditions
status: active
applies_to: src/compiler/checker/types/traits/trait-record.ts, resolution/conformance/witnesses, lowering/values/required-fields.ts
last_verified: 2026-12-04
last_updated: 2026-12-04
tags: [review, type-conditions, traits, witnesses]
---

# Review: phase 2c (`d715d895c..33358a39b`)

```
REVIEW: phase 2c
VERDICT: changes required
```

This review is a second opinion. Check each point yourself and decide; none of it is an order.

The direction is right. Requirements now have one order. The getter rule (field, else getter) is
decided once in `meetings.ts` and lowering reads the `Witness` it produces. `fieldGetterAmong` is
gone, and so is lowering's name lookup. `RequiredField` and the `anyField` entry no longer carry
syntax. Changes are required for three reasons. One of the three copies the phase was meant to
remove is still there. Position alignment, the invariant the whole design rests on, is held by
convention in two places. And the record does not match `contract.md` §3, with nothing written down
for phase 4, which builds on it.

## QUALITY — must fix

1. **DRY / acceptance: the third "stored field, else getter" copy survives**, in
   `met-instantiations/index.ts` `instantiationsMet` (the getter arm: `fieldOf(checker, found,
   name)` → `bindingsOf`, else `fieldGetterCandidates` → `bindingsAmong`). It still decides on its
   own which mechanism meets a getter requirement. It also asks a different question than
   `getterRequirementWitness`: `fieldOf` there has no `through` constraint, while meetings passes
   one. Two copies of one rule with different predicates is the drift this phase existed to stop.
   *Direction:* one function owns the decision, for example `getterMeeting(checker, type,
   constraint, name) → { kind: 'field', member } | { kind: 'getters', candidates }`. Meetings
   then judges it (by comparing normal forms, then choosing). instantiationsMet binds it (with
   `bindingsOf` / `bindingsAmong`). If you think inference legitimately needs its own copy, say so
   in contract §7 and in the banner, and drop the acceptance claim.
   *Cost if unfixed:* phase 4 relaxes the getter's result comparison. It would have to make that
   change twice, and the two copies already disagree about `through`.

2. **Contain complexity / one source of truth for order: witness positions are aligned by
   convention, not by construction.** The record defines the order as functions, then getters,
   then associated types (`traitRecordOf`). `conform` builds witnesses independently: it iterates
   `requiredFunctions(trait)` in `functionWitnesses`, iterates the record's getters in
   `getterWitnesses`, then concatenates `[...functions, ...getters]`. The `meetingAny` branch
   (`throughRequirements` over `constraintRequirements`, which has functions only) produces a list
   with **no getter positions at all**. That breaks what the `Witness`/`Witnesses` doc promises ("the
   witness of each requirement … at the requirement's position"). `memberFieldMeeting` indexes by
   `positionOf(..., 'getter', name)` and would land in `unreachable` on such a list. Today it seems
   unreachable only because lowering sends `any`-typed values down the `anyField` path.
   *Direction:* `conform` walks `record.requirements` once, with a witness per kind (a
   `Handlers`-style table: function → call search, getter → `getterRequirementWitness`,
   associated → none). Position then equals index by construction. Make the `meetingAny` branch
   produce the same shape, or state in its doc that it is the exception and why.
   *Cost if unfixed:* every later change to the record (phase 4's converted traits, any new
   requirement kind) has to be mirrored by hand in `conform`. A miss shows up as an `unreachable`
   in lowering, far from where it was caused.

3. **Contracts carry semantics / plan as contract: the record falls short of `contract.md` §3
   and the gap is not recorded.** As built, `TraitRecord` is `{ requirements }` only. It has no
   `name`, `key`, `parameters`, `home` or `declaration`. It is not memoized (§3 says `// memo`),
   there is no `CheckerContext.traitRecordOf` seam (phases.md §2, Seams), and there is no `traitOf`
   stub. The function and associated arms carry `declaration`, and rules read it:
   `requirementType(checker, requirement.declaration)` in `parameter-bounds.ts` and
   `program-type-rules.ts`, and `checker.conditionOf(requirement.declaration.binder)` in both
   files. The record is built *from* `requiredFunctions`, which is the reverse of §3's
   "`requiredFunctions` … become filters on `requirements`". The reuse doc gives a reason
   (readers "with no checker"), and that may be load-bearing (see Questions). Phase 4
   (`2c → 4`) consumes this contract, and §7 has no 2c entry.
   *Direction:* add a "2c as built" bullet to contract §7. It should list what the record holds,
   what it defers (signature, own parameters, condition, key/home/name, memo/seam, `traitOf`), and
   which phase owns each. At minimum, memoize the record (AGENTS: "memoize derived data, keyed by
   its immutable input"). It is rebuilt on every `fieldOf`, every `fieldNamesOn` and every
   `getterResultFor`, all hot paths.
   *Cost if unfixed:* phase 4 plans against §3 and meets a different shape at merge, which is the
   unspecified-contract failure.

4. **DRY: "a getter's result for a constraint" is spelled three ways.** `getterResultFor` looks
   the getter up again by name (and can hit `unreachable`) even though every caller already holds
   the requirement or found it by name a line earlier (`meetings.ts` loop, `field-reads.ts`'s
   `getter`). `object-safety.ts` and `met-instantiations` inline
   `substitute(getter.result, constraintSubstitution(...))` themselves.
   *Direction:* `getterResultFor(checker, constraint, getter: GetterRequirement, constrained)`.
   With that, `getterNamed` + `unreachable` survive only where a name really is all you have
   (`memberFieldMeeting`), and all four sites call one unit.

5. **One representation per meaning (AGENTS "no punning"): `Never` meets each getter "by a
   field" (`meetings.ts` `getterRequirementWitness`) that does not exist.** Lowering has its own
   `Never` short-circuit (`required-fields.ts` `readRequiredField`) and never reads that witness.
   If it did, `structFieldOf(Never, …)` would hit `unreachable`. So the `Never` rule now lives in
   two places, and the checker's `'field'` for `Never` exists only to fill a position.
   *Direction:* pick one home. Either lowering's check is the rule and the checker's witness is
   documented as a placeholder, or the checker's witness is the rule and lowering stops
   special-casing `Never`. The second needs a meaning that is not `'field'`, such as no witness
   needed. Don't keep both.

6. **Stale comment (scout rule):** `types/traits/constraints/index.ts:3` still says "What a
   constraint requires of a type's members is required-members.ts's". That file is deleted.

## QUALITY — filed as debt (not filed to `tracker.md`; the tech-lead owns it)

1. Readers re-derive what §3 puts on the record: `requirementType(...)` for a function's
   signature (parameter-bounds, program-type-rules, trait-objects, met-instantiations
   `signatureOf`), and `conditionOf(declaration.binder)` for an associated type's condition.
   Moving `signature` and `condition` onto the record removes a `declaration` read from rules.
   That is phase 4's precondition for converted traits.
2. Two exhaustive `switch (requirement.kind)` blocks with `never` guards
   (`parameter-bounds.ts` `requirementsMention`, `program-type-rules.ts` `partsOf`) duplicate the
   "a requirement's types" walk that `requiredTypes` used to own. One `requirementTypesOf(record)`
   (or a record field) would serve both. It was one function before this phase.
3. Net lines +244 (647/−403) for a phase whose plan says net lines go down over phase 2 or by
   phase 3's end. Items 1, 2, 4 and must-fix 2 are where the lines come back.

## CORRECTNESS

1. (PLAUSIBLE) The `meetingAny` branch of `conform` returns `Witness[]` without getter positions
   (must-fix 2). Any `memberFieldMeeting` / `fieldMeeting` whose member is met through bounds
   reaches `unreachable`. QA could probe it with a type parameter or `any` member read through
   `fieldMeeting`.
2. `anyFieldEntry`'s span changed from the field's declaration to `trait.name.span`.
   `GetterRequirement.declaration` exists "for tools and spans", so the field span is still
   available (`getterNamed(record, name)?.declaration.name.span`). This is a small observable
   change (debug or source spans of the synthesized entry) that the phase did not intend.

## Nits

- `closedWitnesses` is named for one caller. It is a map over witness calls (`settling.ts` uses it
  to settle, not to close). `mapWitnessCalls` would fit.
- `calledWitness(call)` is used once (meetings). `conformance.ts` writes `{ kind: 'call', call }`
  inline twice. Use one spelling.
- `Witness` `'field'`'s `field` always equals the requirement's name, which the position already
  gives. `contract.md` §2 asks for it, so leave it unless phase 4 has no use for it.

## Questions (may be load-bearing)

- `requiredFunctions` stays the source of function order "for readers with no checker". Which
  readers are those? If they are only lowering or tools holding a checker anyway, the record can
  become the source and `requiredFunctions` a filter, as §3 says.
- Does `conform` evaluate getters before functions on purpose (diagnostic order)? If so, the
  per-kind walk in must-fix 2 has to keep that order when reporting failures, separate from the
  position order.

## Root cause

The phase changed the *type* of witnesses (`ResolvedCall` → `Witness`) and added a record. It did
not make the record the *driver*. Producers (`conform`, `instantiationsMet`, `constraintRequirements`)
and readers (`partsOf`, `requirementsMention`) still enumerate the trait their own way, and the
record has become one more enumeration beside `requiredFunctions` instead of replacing it. Every
must-fix above follows from that. The record is consulted where it is convenient rather than
iterated as the one source. Making `traitRecordOf` the only enumeration of a trait, memoized, with
every producer walking `record.requirements`, deletes items 1, 2 and 4 and debt 2 together.

## ARCHITECTURE DOC

Mostly accurate: it describes witnesses by "constraint and member index", which still holds. Two
updates are needed. The `traits/` entry (§ folders, around line 179) should name the trait record
(`trait-record.ts`: a trait's requirements in one order, which a witness's position follows). And
contract §7 needs the "2c as built" entry (must-fix 3).

---

# Re-review: phase 2c amended (`d715d895c..00f77a972`)

```
REVIEW: phase 2c (re-review)
VERDICT: approve with debt
```

This is still a second opinion. Check it yourself.

## Resolved

- **Must-fix 2 (alignment):** `conform` walks `witnessedRequirements(record)` once, through
  `requirementWitnesses`, with one meeting per kind. A witness's position now equals its index by
  construction. The `meetingAny` exception is stated on `Witnesses` with its reason: such a
  parameter is never instantiated, so its getter positions are never read. Accepted.
- **Must-fix 3 (record vs §3), partly:** the record is now kept once per trait, as an entries table
  behind `CheckerContext.traitRecordOf`, and its contract types live in the type model. The rest is
  deferred to phase 4 (see Debt).
- **Must-fix 4:** `getterResultFor` takes the `GetterRequirement`. `RequiredField`, `fieldMeeting`,
  `memberFieldMeeting` and the `anyField` entry carry the getter, so nothing looks it up by name
  again. The `anyField` identity still keys on `getter.name`, which is correct. met-instantiations'
  own `substitute` is justified: it substitutes into its own search maps, not into a constraint's.
- **Must-fix 5 (Never):** there is one rule now. The checker says `Never` has every field, and
  lowering trusts the witness. Its `Never` case sits only inside the field read, where it stands
  for the value. That is no longer punning.
- **Must-fix 6, correctness 2 (span), nits:** fixed.
- **Must-fix 1 (instantiationsMet), declined, and I accept the reason.** The shared rule is
  `fieldOf`. The fallback to getter candidates is the only other branch. Inference has no known
  constraint to pass as `through`, because it is inferring that constraint's arguments. A wrapper
  would rename `fieldOf !== undefined` and nothing more. The `meetings.ts` banner now names the
  sharing.

## Debt (owner: tech-lead; must land before phase 4 forks)

1. **`contract.md` §7 needs a "2c as built" entry.** It should say what the record holds: functions
   and associated types carry their `declaration`, and getters carry a `result`. It should list what
   moves to phase 4: `signature` and `condition` on the record, `key`/`home`/`name`/`parameters`, the
   `traitOf` stub, and `requiredFunctions` becoming a filter of the record. And it should note the
   `meetingAny` exception. Without it, phase 4 plans against §3 as written, which is the
   unspecified-contract failure at merge. Only the root can edit the contract, so this is the
   tech-lead's to write.
2. Readers that read declarations for rules (`requirementType(declaration)`,
   `conditionOf(declaration.binder)`), and the two `requirement.kind` switches in
   `parameter-bounds.ts` and `program-type-rules.ts`, go to phase 4. That phase puts `signature`
   and `condition` on the record. Once it does, check whether the two switches collapse into one
   walk.
3. Net lines over phase 2 go up for now. The plan allows that until phase 3's end, so track it there.

## ARCHITECTURE DOC

The `traits/` entry should still name `trait-record.ts`: a trait's requirements in one order, kept
once per trait and read through `CheckerContext.traitRecordOf`. That is a one-line edit, which can
land with the §7 entry.
