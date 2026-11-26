---
description: verified research — every place outside checker/types that asks a type question (patterns, exhaustiveness, flow, decided tests, overloads, type matches, literal forms, optionals, lowering), what it asks in algebra terms, where answers disagree, and where the preliminary scout was wrong; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Consumers of type questions, verified

This is an inventory, not a design. Paths are under `src/compiler/checker/` unless they start with
`lowering/`, `editor/` or `src/`. "Shared" means the consumer calls an operation that lives in
`checker/types/`. "Local" means it computes the relation itself. Soundness is judged against the
meaning the spec gives the construct. Six disagreements were run through the CLI (§2). Throwaway
programs are in
`/private/tmp/claude-501/-Users-arash-Projects-istalang/c0fbb5e8-d9b5-44e9-b0ae-7bba5e17f81e/scratchpad/t1…t7`.
They were run as
`node --import scripts/ista-text-hook.ts src/cli/main.ts check|run main.ista`. Anything not run is
labelled *inferred*.

## 1. The scout's claims, verified

| Claim (consumers.md) | Verdict | Evidence |
|---|---|---|
| "Four member-selection cascades with different orders" | **Wrong on order, right that they are separate.** | The three cascades that place a *type* in a union use the same order: own member, then the literal's base, then an `any` member. These are fit `intoMember` (`types/fitting/fit/index.ts`: `ownMember ?? baseMember ?? absorbingMember`), patterns `literalMembers` (`types/written/pattern-types.ts`: own `sameType`, then `based`, then `heldByAnyMember`) and lowering `holdingOf` (`lowering/values/members/holdings.ts`: `hasMember(holder, member)`, then `member.kind === 'literal' && hasMember(holder, baseOf(member))`, then `traitObjects.holdingMember`). They differ in the relation inside each rung (§3.1.2). `membersOfType` answers a different question: a type pattern naming T selects the literals *whose base is T*, the reverse direction, and also has a union-alias rung. `memberAdmitted` chooses by expression form, not by type. For a non-union value, fit's `intoOneMember` has no base-before-any order: base and `any` are both conversions, so if both apply the value fits neither (`intoSeveral`). |
| "Five disjointness answers" | **Confirmed, and there are more.** | Five producers of the `never` test, listed in §3.1.3. Two derived ones were missed: an or-pattern whose alternatives are all ruled out (`walk/index.ts` `takeAlternatives` → `takeRuledOut`), and type `match`'s `'fail'` outcome, which is the same question asked at the type level. Three of them disagree with another engine (D1, D3, D4). |
| "`remainingType` and `leftOf` are two difference computations" | **Wrong.** | `remainingType` (`constructs/patterns/exhaustiveness/remaining.ts`) is the difference S \ (members earlier unguarded cases took whole). `leftOf` (`walk/members.ts`) is a **meet**: the members of `part.type`, which is already `remainingType`'s result, that the selection has (`selected.some((each) => hasMember(each, member))`). The empty case is handled the same way in both, not "the other way round": `remainingType` returns `subject` when `left.length === 0`, and `leftOf` falls back to `selecting(membersOf(union))`. Both mean "nothing left: don't narrow". The case is unreachable and warned 5422 anyway. |
| "Exhaustiveness has a private constructor enumeration where a literal and its base are unrelated" | **Private: yes. Literal and base unrelated: wrong.** | `signatureOf` (`exhaustiveness/shapes.ts`) is private to exhaustiveness. But one union never holds both a literal and its base: `normalizedMembers` merges them (`types/unions/union-members.ts` `mergedLiterals`). The walk also maps every pattern onto members through pattern-types before it builds shapes. A literal pattern on a base member becomes `memberShape(base, literalShape)`. The base has no finite signature, so only a wildcard covers it, which is correct. The "variant named `true` collides" point is inferred moot, because `true` is a keyword. The other "enumerations" the scout lists are not constructor sets either. `types/properties/finiteness.ts` is the no-self-holding rule. The real duplicate is "the literal members of base B", see §3.14. |
| "Five switches over `conversion.kind`, three re-asking `fitOf`" | **Count corrected. The framing "re-implementation" is wrong.** | There are 4 `switch` statements outside `types/`: `wiring/body/facts/instantiation.ts:371` (`substitutedConversion`), `rules/computation/forms.ts:75` (`convertedForm`), `lowering/functions/fits/index.ts:75` (`convertedValue`) and `lowering/functions/fits/parts.ts:91` (`fitChangesLayout`). There is also 1 if-chain (`rules/lifetimes/dispatch.ts:145-153` `fitConversions`) and 1 single-kind test the scout missed (`rules/testing.ts:181`, `fit?.conversion.kind === 'async'`). Five places re-ask `fitOf` for parts: `forms.ts` `fittedPart`, `fits/parts.ts` `changesLayout`, `fits/index.ts:216` `fitBetween`, `dispatch.ts` `anyConversionsBetween`, and `lowering/values/keyed-fields.ts:84`, which the scout missed. They *call* the shared `fitOf`, and they do it by design. The `Conversion` banner says: "A conversion of parts says only what it converts into, never how: an instantiation may make it nothing, and lowering derives the rest from the two types as the instantiation made them". The real duplicate is `forms.ts` `partsForm`, which pairs parts by value form instead of calling `partPairs`. That is a third pairing beside the two readers the `part-pairs.ts` banner names "so the two never disagree". |
| "`keyName` bypassed at 12 sites" | **Count wrong.** | Outside `checker/types/` there are **8**: `surface/checked-field.ts:55`, `resolution/calls/places.ts:178` and `:322-324`, `lowering/flow/places.ts:247`, `lowering/flow/parts.ts:175`, `lowering/values/keyed-fields.ts:105` (`member.kind === 'literal' && field.name === member.value`), `editor/…/places/string-text.ts:16` and `editor/…/places/literal-field.ts:183`. The scout's `editor/…/completion/expected.ts:98` asks something else ("a literal, not a Bool"). Inside `types/` there are 6 more (`traits/known-constraints.ts:129,139,278,318`, `properties/qualifiers.ts:47`, `written/key-types.ts:111`). `keyName` has 9 calls: 4 in `struct-keys.ts`, plus `facts/instantiation.ts:158`, `keyed-indexes.ts:60,139` and `field-passes.ts:118,129`. All the sites use the same predicate. No disagreement was found. |
| "`Never` has six meanings" | **Wrong. There is one meaning and one real pun.** | Bottom in joins, "operation stopped", a ruled-out part, `keyof {}` and "decides nothing" in `decidedEquality` are all the empty type, used consistently: vacuous, joins with anything, binds nothing. The one genuine second meaning is in `constructs/closures/lambdas.ts:156`. `writtenInputs` builds `result: neverType` for "result not known yet", and `constructs/expressions/postponed.ts:213` reads it back: "A result of `Never` tells nothing". A lambda really expected to give `Never` looks the same (*inferred*, not run). The structural issue the scout missed is that `membersOf(Never)` is `[Never]`, not `[]` (`types/type/index.ts:346`, `return type.kind === 'union' ? type.members : [type]`). So every "for all members" consumer filters `Never` by hand: `field-passes.ts:113`, `keyed-indexes.ts:139`, `facts/instantiation.ts:158`, `struct-keys.ts:299` and `equality.ts` `literalsOf`. |

Other scout statements that are wrong:

- **"`type-matches` imports equality's `isKnown`."** It doesn't. There are two `isKnown`s:
  - shallow, `types/unions/equality.ts:145`: `!isOpaque(type) && type.kind !== 'error' && !isPrimitive(type, 'Never')`;
  - deep, `types/parts/type-parts.ts:136`: `parametersIn(type).length === 0 && computedTypesIn(type).length === 0`.
  - Patterns import the shallow one (`walk/selections.ts:36`, `walk/kinds/comparisons.ts:26`).
  - `resolution/type-matches/type-match-patterns.ts:35`, `reduction-requirements.ts:52` and `rules/lifetimes/dispatch.ts:32` import the deep one.
  - Each is right for its use: patterns decide by the head, type matches decide groundness. The two still share one name.
- **"`keysOf(...).kind !== 'error'` is used as 'is a struct'; `isStructType` exists."** Wrong. The two sites ask "does this type have keys", which also covers a mapped type and an opaque type with a struct constraint. `isStructType` is narrower: `anonymous`, or a `StructDeclaration` nominal. The real duplicate is between the two sites themselves: `walk/kinds/struct-fields.ts:36` `isStructNotKnown` and `constructs/expressions/structs/structs.ts:184` `hasKeys`. Proposal 12 widens "has keys" to tuples, so both change together.
- **"`literalOrBase` vs `freshLiteralOf`: two mechanisms for one question."** Wrong in substance. `freshLiteralOf` (`rules/placeholders.ts:42`) postpones the decision to settling, and settling calls `literalOrBase` (`types/inference/fillings.ts:77`, also `types/inference/infer.ts:422`). It is one rule, applied either at check time or at settling.
- **"Subtype without conversion has two definitions (`isAssignable` vs `isExact(fitOf)`)."** *Inferred equivalent.* `ownConversion` returns `exactFit` exactly when `rules.exact` holds, and `rules.exact` is `isAssignable` (`fitOf` at `fit/index.ts:179-183`). Every other path sets `into` or a conversion. The two consumers (`rules/agreement.ts` `agrees`, `constructs/expressions/control/control.ts:46`) cannot disagree, except that `fitOf` unfolds recursive types first and `isAssignable` keys them structurally, which gives the same answer.
- **"`finiteness.ts` enumerates constructors."** Wrong: see the table.
- **Counts.** `fitOf(` outside `types/`: 36 call lines in 28 files, against the scout's 35. `sameType(` outside `types/`: 49 lines.

## 2. Disagreements confirmed by running code

**D1. A literal value against a type pattern of its base: a non-union part and a union part give opposite answers.** (Scout missed it.)

```ista
fn g(x: "a") -> Bool:
    x is String          # warning 5421 "always false"; run: false
fn h(x: "a" | Int) -> Bool:
    x is String          # undecided; selects the member "a"
```

- **Non-union:** `walk/selections.ts` `namesOtherType` → `namesOwnType` → `sameType(named.type, type)`, which is false. The pattern is ruled out. A `match` case gets warning 5422.
- **Union:** `membersOfType` rung 3 selects `"a"` (`member.kind === 'literal' && sameType(baseOf(member), type)`).
- **Spec:** the code follows §11.3 text. "Against any other value it names that value's own type … another type … is ruled out", while "On a union … a literal's base type [selects] every literal member of that base".
- **Verdict:** the spec is inconsistent, and the non-union answer is unsound with respect to fit, since `"a"` fits `String` by `base`.

**D2. The same question at the value level and the type level: `"a"` is a `String` for type `match`, not for `is`.**

```ista
type Tag<T> = match T:
    case String: "str"
    case _: "other"
fn typeLevel() -> Tag<"a">: "str"   # Tag<"a"> is "str"
fn valueLevel(x: "a") -> Bool: x is String   # always false
# run: ["str", false]
```

`type-match-patterns.ts` `matchWhole` retries `baseOf(type)` after an exact failure. The value-level walk has no such step for a non-union part (D1).

**D3. Range patterns on a union of literals select by their start bound's literal. This is unsound at runtime.** (Scout missed it.)

```ista
fn a(x: 1 | 2 | 3) -> Int:
    match x:
        case 1..=3: 10
        case _: 20
fn b(x: 1 | 2) -> Int:
    match x:
        case 0..9: 10     # warning 5422: "No value reaches this case"
        case _: 20
# run (a(2), b(1), a(1)): [20, 20, 10]   — a(2) and b(1) should be 10
```

- **Cause:** `walk/members.ts` `candidates`, case `RangePattern`: `literalSelected(context, members, bound.value)`. This is `literalMembers` of the *start bound*, so `1..=3` selects only the member `1`, and `0..9` selects nothing. The single member `1` is `hasOneValue`, so the selection is `decided: true`, and the bounds are never compared.
- **Spec:** §11.3 says "a tuple, array or range pattern [selects] the member of its kind".
- **Non-union case:** a literal part (`x: 1`, `case 0..9`) is error 5414, because `rangeLeaf` requires `isPrimitive(type, 'Int')`. The "kind" test therefore has a third answer.

**D4. "May this value be `none`": `fitOf(None, T)` says yes, `presentType` says no.**

```ista
fn a(x: (None,)) -> Bool: x is none     # run: true
fn b(x: (None,)) -> Bool: x == none     # run: true
fn c(x: (None,)) -> String: match x: case none: "none" case _: "other"   # run: "none"
fn d(x: (None,)) -> Int: x ?? 1         # error 5406: '??' works on an optional, but this is (None,)
```

- **Patterns:** `walk/kinds/comparisons.ts` `literal` rules `none` out by `context.checker.fitOf(noneType, part.type) === undefined`, and `None` fits `(None,)` by the `tupled` conversion.
- **`==`:** `fitEqualSides` falls back to `fitOf` as well.
- **`??`, `?.`:** both ask `presentType` (`types/unions/unions.ts:100`): optional inner, or an absorbing `any`, else undefined.
- **Further answers to the same question:**
  - `presentPart` (`types/unions/common-type.ts:58`, no `any` absorption), used in joins;
  - lowering's `holdsNone = type.kind === 'union' || type.kind === 'any' || isPrimitive(type, 'None')` (`lowering/flow/operations.ts:135`), *inferred* safe where it is reached.

**D5. `??` does not join, while `match` and `if` do.** (Scout described it but didn't test it.)

```ista
fn viaNullish(x: "a"?) -> String:
    const y = x ?? "b"        # error 5001: Expected "a", found "b"
    y
fn viaMatch(x: "a"?) -> String:
    const y = match x:        # compiles; y: String
        case none: "b"
        case v: v
    y
```

- **`??`:** `constructs/expressions/access/optionals.ts` `checkNullish` checks the right side against `expected ?? inner`. `literalOrBase` keeps `"b"` a literal, because `"a"` is a literal member of its base. The result is then `inner` or `whole`, never their join.
- **`match` and `if`:** they join through `rules/agreement.ts` → `commonType`, which widens `"a"`/`"b"` to `String`.

**D6. "Always true" is decided for `==` but never for `is`.**

```ista
fn eq(x: "a") -> Bool: x == "a"     # warning 5421 always true
fn isLit(x: "a") -> Bool: x is "a"  # nothing
fn isType(x: Int) -> Bool: x is Int # nothing
```

- **`is`:** `constructs/expressions/control/match.ts` `checkIs` only calls `decideComparison(context, node, false)` on `cantMatch(tests)`. The literal leaf (`comparisons.ts` `literal`) acts only on `decidedEquality(...) === false`.
- **`==`:** `decided-conditions.ts` `checkEquality` decides both ways.
- **Coverage is not used for `is`:** whether a pattern covers its subject (empty `missing` from `analyze`) is never asked for an `is`.
- **Proposal 19:** Rule 4 (`elif s is "sent"`, always true) needs this.

## 3. Inventory by area

Columns: **question** (algebra), **answers by** (shared op or local), **sound?**

### 3.1 Patterns (`constructs/patterns/walk/`, rules in `types/written/pattern-types.ts`)

#### 3.1.1 Member selection on a union part

The entry is `selectionOf` → `memberTaken` → `selectedMembers` → `candidates` (`walk/members.ts`). Question: which members m of U = m1|…|mn does P select, meaning m ∩ ⟦P⟧ ≠ ∅, together with "P must select exactly one" when it takes the value apart.

| Pattern kind | Answers by | Relation actually used | Sound? |
|---|---|---|---|
| Name naming a type | `membersNamed` → `typeMembers` → `membersOfType` | 1) `sameType(member, type)`; 2) `unfolded(type)` is a union and *all* its members are `hasMember` of U (alias of a sub-union); 3) literal members whose `baseOf` is `type`; 4) `[type]` when `holdingMember` finds an `any` member. First non-empty rung wins. | Yes for these rungs. A type pattern naming a union that is only *partly* in U selects nothing (rung 2 requires all) and falls to rung 3/4. *Inferred* incomplete: `case A as a` with `A = Int \| Bool` against `Int \| String` selects nothing and is ruled out, though `Int` overlaps. |
| Variant (bare / qualified) | `variantOwners` / filter on `entity.enum` | declaration identity | Yes |
| Generic by bare name | `instanceOf(member, declaration)` | nominal declaration identity (recursive unfolded) | Yes |
| With type arguments | `instancesNamed` → `instancesWith` | `sameItems(sameType)` on arguments | Exact. A `Box<Int>` pattern doesn't select a `Box<"a">` member: exact by design (§11.3). |
| Literal | `literalSelected` → `literalMembers` | own (`sameType`), else members `sameType(member, baseOf(literal))`, else `[literal]` via `holdingMember` | Yes |
| Range | `literalSelected(bound.value)` | the start bound's `literalMembers` | **No (D3)** |
| Tuple / array / `struct{…}` | `kindMembers` | `tupleElements(m)?.length === n`; `arrayElement(m) !== undefined`; anonymous with the named fields, after `unfolded` | Yes. A form test, no relation. |

How the result is used:

- **No member selected:** `ruledOutSelection(part)`, which is the `never` test, part type `Never` and `nothingShape`.
- **Several selected:** reported with `severalMembers`, unless it is a type pattern.
- **What a name binds:** `leftOf(part, selected)`, the meet with the remaining type, kept through `asNamed` when `sameType(named, left)`.
- **Whole-type test:** `selectsMember` / `namesOwn` (`named?.kind === 'union' && sameType(named, part.type)`) skip selection for a name naming the part's own union.
- **Selecting among all members:** `unionPart` reads `part.narrowedFrom`, so a later case still selects among *all* members. The type that binds and the union that selects are two different types.

#### 3.1.2 How the three "place a type in a union" cascades differ (same order, different relations)

| Rung | fit `intoMember` / `intoOneMember` | patterns `literalMembers` / `membersOfType` | lowering `holdingOf` |
|---|---|---|---|
| own | `rules.exact` = `isAssignable` (sameType plus a future of `Never` and function sendability/result slots); generic members tried last | `sameType` | `hasMember` (typeKey) |
| base | `literalsBase(memberUnionOf(m) ?? m)`, so a member parameter over literals counts too | `baseOf(literal)` | `baseOf(member)` |
| `any` | `absorbingMember` (`rules.absorbs` of the member or its base) | `holdingMember` = `absorbingMember ?? mayHold` (variance-aware, `resolution/conformance/trait-objects.ts:139-143`) | `holdingMember` |
| several | ambiguous: no fit (`intoSeveral`) | reported (`severalMembers`) unless a type pattern | n/a: first rung wins |

The order is the same everywhere. What differs:

- **`any` rung:** fit uses absorption only, while patterns and lowering also accept variance-held values. *Inferred*: a value placed in an `any` member through variance is found by a pattern but not by fit's `intoMember` for a union member. No program was built to show it.
- **Own rung:** `isAssignable` and `sameType` agree off function and future types.

Lowering re-derives the placement after instantiation by design. The `holdings.ts` banner says "so a layout an instantiation changed is never patched afterwards".

#### 3.1.3 Ruled out: "is ⟦P⟧ ∩ ⟦T⟧ = ∅" (disjointness), all producing `neverTest`

| # | Site | Test | Shares? | Sound? |
|---|---|---|---|---|
| 1 | `walk/members.ts` `memberTaken` | `selected.length === 0` on a union part | via pattern-types | Except ranges (D3) |
| 2 | `walk/selections.ts` `namesOtherType` | known non-union part: variant of another enum, `variantOwners([type], name)` empty, or `!namesOwnType(entity, type)` (`sameType`), gated on shallow `isKnown` | local | **No for a literal part vs its base (D1)** |
| 3 | `walk/kinds/downcasts.ts` `namedTypeOf` | `downcastTargetOf` gives `unheld` when `!traitObjects.mayHold(named.type, from)` | shared (`mayHold`) | Yes |
| 4 | `walk/kinds/comparisons.ts` `literal` / `comparison` | `decidedEquality(...) === false` (literal sets); for a field compare, `equal === negated` | shared (`types/unions/equality.ts`) | Yes |
| 5 | `walk/kinds/comparisons.ts` `literal` (`none`) | `isKnown(part.type) && fitOf(noneType, part.type) === undefined` | `fitOf` used as "may hold none" | Disagrees with `presentType` (D4) |
| 6 | `walk/index.ts` `takeAlternatives` | every alternative `cantMatch` → `takeRuledOut` | derived | Yes |
| 7 | `resolution/type-matches/type-match-patterns.ts` | outcome `'fail'` at the type level | local engine | Disagrees with #2 (D2) |

Consumers of the result:

- `match.ts` `checkMatch` (`heldNoValue`, `decisions.ruleOut(body)`);
- `checkIs` (`decideComparison(…, false)`);
- the flow builder (`rules/flow/build/parts.ts`, a `never` test → branch that never runs).

#### 3.1.4 Other pattern questions

- **`walk/index.ts` `takeSelecting`.** `isPrimitive(part.type, 'Never')` makes the part take anything and bind at `Never`. This is the empty type, consistent.
- **`walk/selections.ts` `literalPart`.** It binds a literal's type where `sameType(baseOf(literal), part.type)`. This is the meet of `{literal}` with a base part. It is shared through `baseOf` and sound.
- **`walk/selections.ts` `literalThroughAny`.** It asks `literalMembers([anyType], literal)`, a one-member union, to ask "may this `any` hold the literal". It is sound, and reuses the union rule.
- **`walk/kinds/alternatives.ts` `partSelected` / `castSelected`.** These compute the join of the alternatives' selections:
  - on a union part: `leftOf(part, members)`, a union of selected members met with what remains;
  - on an `any` part: `unionOf(types, rules)` of the downcast targets.
  - `sameNames` is equivalence of bound types with `error` as a wildcard.
- **`walk/kinds/struct-fields.ts` `restType`.** "The struct of the other fields" is `mappedType{keys: keysOf(of, named), value: fieldType(of, K)}`, a keys difference expressed through the computed-type operations. It is shared and sound.
- **`walk/parts.ts` `elementParts`.** It checks tuple arity by `type.kind === 'tuple' && type.elements.length === count` (after `unfolded`). A wrong count is error 5202 (`tupleArity`), not "ruled out". On a union part the same pattern selects by `kindMembers`. This is two answers for "a tuple of n", by part kind. That is consistent with the spec for unions; for other kinds it gives an error, not a refusal.
- **`walk/parts.ts` `structParts`.** It requires `namesOwnType` (`sameType`), else a type-mismatch error.

### 3.2 Exhaustiveness and what a case leaves

| Question | Site | Answers by | Sound? |
|---|---|---|---|
| Is S covered by P1…Pn (emptiness of S \ ∪Pi); is Pi useful (emptiness of Pi \ ∪Pj<i) | `constructs/expressions/control/match.ts` `reportCoverage` → `exhaustiveness/exhaustiveness.ts` `analyze` | Maranget usefulness over `signatureOf` (`shapes.ts`): union = member constructors keyed `member:<typeKey>`, `Bool` = `true`/`false`, enum = variants, struct/tuple/literal one each, member parameter = its union's members' constructors flattened, arrays by length; else infinite | Yes, given the shapes the walk gives. Every pattern the shape layer can't express counts as **guarded** (`guarded: … \|\| shape === undefined`), so an `any` downcast, a range or a non-`==` compare is conservatively uncovered. |
| What remains of S for case k (difference) | `match.ts` → `exhaustiveness/remaining.ts` `remainingType` | One `analyze` per member per case: a member survives iff a probe `memberShape(member, anyShape)` is still useful after the earlier unguarded cases | Sound but partial. Only a union subject, only whole members. Empty → `subject` rather than `Never`. Cost is cases × members × `analyze`. |
| What the binder of case k has (meet) | `walk/members.ts` `leftOf`; `remaining.ts` `subjectPart` | `selected ∩ part.type` members, `unionOfNormalized` | Yes |

Duplicates:

- "Constructors of T" exists only here. `rules/boundary/json-forms.ts` `literalsForm` (groups literal members by `baseOf` with `sameType`) is a different question.
- The constructor key of a literal comes from `literalValueKey`. A union member's key is `typeKeys.typeKey`. Keys are strings, and the scout's collision concern is moot (*inferred*).

### 3.3 Decided tests ("always true / always false") and flow decisions

| Question | Site | Answers by | Sound? |
|---|---|---|---|
| Are `==` sides always (un)equal | `constructs/expressions/operators/decided-conditions.ts` `checkEquality` | `fitEqualSides` (comparable, member-wise for member parameters, else `fitOf` with a recorded fit), then `decidedEquality` over literal sets (`literalsOf`: literals, `keys` as "any name but these"; anything else unknown). Fallback: a literal or `none` against a shallow-`isKnown` type that doesn't compare → false. | Yes |
| Is `x is P` always false | `match.ts` `checkIs` | `cantMatch(tests)` from §3.1.3 | Inherits D1 and D3 |
| Is `x is P` always true | not found | — | Gap (D6) |
| Does a condition combine (`not`/`and`/`or`) | `decided-conditions.ts` `decidedValue`, `decidedLogic` | local three-valued logic over `context.decisions.decidedAt` | Yes |
| Record and read | `rules/flow/flow-decisions.ts` (`decide`, `decidedAt`, `ruleOut`, `isRuledOut`) | two tables: `PassTable<Expression, boolean>` and `PassTable<Block, true>` | — |

The banner of `decided-conditions.ts` says "Nothing narrows: an undecided condition leaves its operands' types as they are". Narrowing exists only for pattern binders (`ValuePart.narrowedFrom`, `leftOf`, `remainingType`).

### 3.4 The flow IR builder (`rules/flow/build/`)

It re-asks two fits instead of reading recorded ones:

- **`chains.ts:62` `closeChain`:** `fitOf(carried, type)` to wrap a chain's value. The checker decided it in `optionals.ts` `linked` (`presentType(value) !== undefined ? value : optionalOf(value)`).
- **`control.ts:279` `propagate` (`x?`):** `fitOf(error, returned)`, and `wellKnownArguments(…result…)` again. The checker asks the same at `constructs/closures/returns.ts:234` `checkPropagation`.
- **Verdict:** sound, since `fitOf` is a function of types, but duplicated.

Reading the recorded fit:

- `build/index.ts:145` `builder.fit(node, computed(...))` reads the recorded fit.
- `build/expressions.ts:57` `literalForm(node, typeOf(node))`.
- `build/expressions.ts` `named` emits `typeValue` for a type parameter named as a value; lowering then requires `literalTypeForm(type)`, a singleton literal (`lowering/flow/operations.ts:113-118`).

### 3.5 Overloads (`resolution/choosing/`, clashes)

| Question | Site | Answers by | Sound? |
|---|---|---|---|
| Does candidate c apply (arguments ⊑ parameters, with inference) | `applicability.ts` `takenBy` / `judgedArgument` / `typedFits` | `Inference.match`, `matchExactly`, `matchLiteral`, `matchReceiver` | Shared (inference) |
| Does c take an argument only by conversion | `applicability.ts` `reshapesArguments` | `fitOf(type, substituted(slot.type))` then `reshapes(fit)`. **Pun:** `fit === undefined ? type.kind === 'anonymous' : …` reads "no fit" as "a `struct{…}` built as the struct". | Sound for its use. The pun is confirmed. |
| Rank | `choice.ts` `chosenAmong` | fixed ladder: not a members-requirement call, no type parameters, no rest, `!reshapesArguments`, then `isMoreSpecific` | — |
| Strictly more specific (pointwise ⊏) | `choice.ts` `isMoreSpecific` | `holds` both ways (`types/fitting/holds.ts`, i.e. `fitOf !== undefined`) | Shared. `holds` includes conversions, so it is a preorder where `T` and `(T,)` hold each other (`tupled`/`untupled`). The reshape rank breaks that tie first. |
| Do two declarations overlap with no preference | `constructs/declarations/functions/clashes.ts` | enumerates calls (`isSameSlot` = passing + `sameType`) and runs `choose` | No overlap primitive. Overlap by search, consistent with choosing by construction. |
| Does f fit modulo send/result | `resolution/applying/captured-sends.ts` `fitsWithSendabilityOf` | rewrites `found` with `expected.send`/`expected.result`, then `fitOf` | Local "relation modulo slots" |
| Is a name served by a keyed index | `keyed-indexes.ts` `servesName`, `isStringKeys`, `keyNamesOf` | `isKeyWithin`, `keyName`; `isPrimitive(member,'Never')` because `membersOf(Never)` is `[Never]` | Yes |
| Does a function value fit (choosing as a value) | `named-functions.ts` `takesValue` | `instantiatedValue` then `fitOf` | Shared |

### 3.6 Type matches (`resolution/type-matches/`, `rules/expansion/`)

| Question | Site | Answers by | Sound? |
|---|---|---|---|
| Does pattern P match T, and what does each `infer` bind (equivalence + unification, three-valued) | `type-match-patterns.ts` `matchCase` / `matchType` / `matchParts` / `matchUnion` / `bindVariable` | local structural matcher with rollback (`tried`) | See the notes below |
| Union pattern vs union type | `matchUnion` | `fixed.every(given.some(sameType))`, `rest = given.filter(!fixed.some(sameType))`: hand set difference; `firstMatched` greedy for members holding variables; a whole variable binds `unionOf(rest)` | Sound (exact). Greedy is not backtracking across members (*inferred* incomplete for two variable-holding members that could swap). |
| Reduce a use (distribute over a union, join) | `type-matches.ts` `#reduced` / `#memberReduced` | per member, the first case; `Never` → `neverType`; results joined by `unionOf(reduced, rules)` | Sound. The join is a plain normalized union (merges literals into base, absorbs into `any`). |
| May an opaque type become a union | `type-matches.ts` `mayBecomeUnion` | `mapped` no; a parameter with `within`, `memberOf`, pack or struct constraint no; anything else yes | Conservative |
| Which case writes a struct (recursion finding) | `type-matches.ts` `#structCaseOf` | re-runs `matchCase` over `form.cases`, `find(outcome === 'match')` | **Differs from `#memberReduced`.** It skips `'undecided'` cases where `#memberReduced` stops at the first. *Inferred* reachable only in recursion finding. |
| Is a held type ground / spelled alike | `reduction-requirements.ts` | deep `isKnown`, `sameTypeSpelled`, `typeKeys.typeKey` | Not algebra: groundness and spelling |
| Where does an `infer` variable stand | `implied-constraints.ts` | structural walk of the resolved pattern (`usesIn`, `usesInStruct`) | Positional, no relation |
| Endless instantiation | `rules/expansion/*` | graph over `parametersIn`; `sameType(each.pattern, argument)` at `rules/expansion/type-matches.ts` | Structural |

Notes on the matcher:

- It is exact, with no conversion.
- `matchWhole` retries `baseOf(type)` for a literal matched whole, which is the root of D2.
- A union pattern without variables uses `sameOrFails(unionOf(members), type)`: set equality through the canonical key.
- An opaque side gives `sameType ? 'match' : 'undecided'`.
- A bound variable met again: `sameType`, else deep `isKnown` both sides → `'fail'`, otherwise `'undecided'`.
- For `any`, it compares the same traits in the same order, then the parts.
- `case struct` uses `structShortfall` (conformance).
- Recursion is handled by `UnfoldingPairs.relate`.

### 3.7 Executing a recorded `Fit` (computation, lowering, lifetimes, instantiation)

| Site | What it does with `Fit` | Re-asks `fitOf` |
|---|---|---|
| `rules/computation/forms.ts` `convertedForm` (switch), `partsForm` | compile-time value of each conversion. Pairs parts by **value form** (member, array, map, tuple, struct), not `partPairs`. | `fittedPart` per part |
| `lowering/functions/fits/index.ts` `convertedValue` (switch), `fitBetween` (`:216`) | emits each conversion | yes, for an entry's pair |
| `lowering/functions/fits/parts.ts` `changesLayout` / `fitChangesLayout` (switch) / `pairsOf` | does the layout change | yes (`?? unreachable`) |
| `rules/lifetimes/dispatch.ts` `fitConversions` (if-chain) | which values go into an `any` | `anyConversionsBetween` per part |
| `wiring/body/facts/instantiation.ts` `substitutedFit` / `substitutedConversion` (switch) | substitute a fit per instantiation | no |
| `rules/testing.ts:181` | refuses a mock made async | one `fitOf` |
| `lowering/values/keyed-fields.ts:84` | fits a write to a keyed field | `fitOf ?? unreachable` |

What `substitutedFit` does is a semantic substitution, not a layout patch:

- A union that collapses to one type yields `{conversion: member === undefined ? {kind:'base'} : substituted}`.
- **Pun:** `{kind:'base'}` there also stands for "identity after collapse", for example `T | Int` where `T := Int` goes in member by member.
- **Sound for lowering:** `fitChangesLayout`'s `base` case only looks at `membersOf(from).length > 1`.

### 3.8 Literal forms and conversions

| Question | Site | Answers by | Sound? |
|---|---|---|---|
| Literal type or base for a literal written in place | `constructs/expressions/expressions.ts:51,54,56`, `operators/operators.ts:92`, `structs/literal-types.ts:157`; in a scope `rules/placeholders.ts` `freshLiteralOf`, then settled by `types/inference/fillings.ts:77`, `infer.ts:422` | `literalOrBase` (literal iff the expected type has a literal member of the same base, or a member parameter; else base) | One rule (scout corrected) |
| Literal type of a written literal | `writtenLiteral`: 10 call lines outside its module (`expressions/*`, `rules/placeholders.ts`, `patterns/walk/members.ts` `literalTypeOf`, which adds `None` and `Float`) | shared | — |
| Constant of a literal / a singleton type | `surface/constant-form.ts` `literalForm`, `literalTypeForm` (`type.kind === 'literal'`); readers: `rules/computation/index.ts:129,423`, `rules/flow/build/expressions.ts:57`, `lowering/flow/operations.ts:115` | local "is singleton" = literal only | Partial. Other one-value types (`None`, `Unit`, a fieldless struct, a fieldless variant) are answered by other code: `hasOneValue` (literal or `None`), `#namedTypeValue` (fieldless struct). There are three "has one value" predicates. |
| Which union member does a literal of items build as | `constructs/expressions/postponed.ts` `formAdmits` | array → `collectionTarget(...).kind === 'array'`, map likewise, tuple `kind === 'tuple' && elements.length === n`; none if the union has an `any` member | Local. It parallels `kindMembers` (§3.1.1) with different predicates: `collectionTarget` vs `arrayElement`, `tuple.kind` vs `tupleElements`. *Inferred* equivalent on reachable inputs. |

### 3.9 Expected types and choosing a member for an expression

- **Expected-type projection.** `builtFrom`, `expectedFunction`, `expectedTuple`, `collectionTarget`, `enumsExpected` and `expectedNominal` (`types/fitting/expected.ts`) are shared, with about 25 readers. Union-expected types are handled apart.
- **Choosing a member for an expression.** `postponed.ts` `memberBuilt` / `memberAdmitted` filter `union.members` by an `Admits` predicate:
  - `lambdaAccepts`, `nameAccepts`, `memberAccepts`, `variantNameAccepts`, `functionsAccepted`, `emptyArrayAdmits`, `formAdmits`;
  - they choose one member (recursing), otherwise the whole union;
  - `wiring/body/constraint-scope.ts:237` `#expectationOf` repeats the filter: `membersOf(expectation).filter(each => member.admits(each, isOpen))`, one taken → that member.
  - The question is "which member can a node of this *form* be a value of", a predicate on expressions, not on types.
  - Its leaves re-ask `fitOf` (`lambdas.ts`) and `kindAdmits`.
  - The scope "open" test is named `holds` too: `wiring/body/body-scopes.ts:69` `holds(type)`, `constraint-scope.ts:104`. This is the same word as `types/fitting/holds.ts` `holds(holder, type)` with another meaning. The name clash is confirmed.

### 3.10 Optionals (`??`, `?.`, `?`)

| Question | Site | Answers by | Sound? |
|---|---|---|---|
| May T be `none`; the present part | `optionals.ts` `checkNullish`, `ChainState.#baseOf`, `linked`; `desugaring/deferred-calls.ts:169`; `editor/…/signatures/signature-help.ts:63` | `presentType` | Yes, but see D4 |
| Type of `a ?? b` | `checkNullish` | right checked against `expected ?? inner`; `fitOf(right, inner) === undefined && fitOf(right, whole) !== undefined` → `whole`, else fit to `inner` | Not a join (D5) |
| Wrap of a chain | `optionals.ts` `linked`; flow re-asks (§3.4) | `presentType`, `optionalOf` | Yes |
| `x?` error fits the function's error | `returns.ts:234`; flow `control.ts:279` | `fitOf` twice | Yes |
| Present part in joins | `common-type.ts` `presentPart`, `optionalOver`; `agreement.ts` `joinedAgreement`, `decidedSoFar` (`isPrimitive(type,'None')`) | `presentPart` (no `any` absorption) | A different definition from `presentType`; *inferred* to disagree only on `any` unions holding `none` |
| `none` constant needs a `None` variant | `lowering/flow/operations.ts:135` `holdsNone` | kind test | *Inferred* safe where reached |

### 3.11 Joins

| Policy | Sites | Answers by |
|---|---|---|
| Expected type first, then its widening (`orWidened`); else the first producer holding all, then widened (`commonType`), else an optional of the present parts (`optionalOver`) | `rules/agreement.ts` `agreedType` / `joinedAgreement` / `rebuiltAgreement`; callers `control/branches.ts`, `closures/returns.ts`, `collections/*`, `rules/open-agreement.ts` | `commonType`, `orWidened`, `joinWidened`, `holds` |
| Plain union | `wiring/body/facts/pass-joins.ts:39` (passes of a field loop), `type-matches.ts:309` (distributed reduction), `alternatives.ts` `castSelected` | `unionOf(types, rules)` |
| Meet with the remaining type, joined over the alternatives | `alternatives.ts` `partSelected` → `leftOf` | `unionOfNormalized` |
| Inner, else whole | `??` | two `fitOf`s (D5) |
| Exact agreement test | `agreement.ts` `agrees` = `isExact(fitOf(t, d)) \|\| isExact(fitOf(widened(t), d))`; `control.ts:46` `isAssignable(type, unitType)` | equivalent (§1) |

`commonType` has no general union join. Its banner says "no other union is ever inferred". The `unionOf` sites do join unions. These are two policies by construct, and both are intended.

### 3.12 Lowering re-asking type questions

| Site | Question | Shares? |
|---|---|---|
| `lowering/values/members/holdings.ts` `holdingOf` | where a value of M sits in H (§3.1.2) | partly (`hasMember`, `baseOf`, `holdingMember`) |
| `members/tests.ts` | does the value hold one of the members (`isOwn = hasMember \|\| sameType`, a literal merged into its base is compared) | local over `holdingOf` |
| `members/index.ts` `remapped`, `literalsOf`, `literalIn` | union → union variant by variant; a base value into the literal of `to` it equals | `literalsOf` duplicates `membersOfType` rung 3 and `json-forms.ts` `literalsForm` grouping |
| `members/index.ts` `outOfAny` | the carriers of `to` (`member.kind === 'literal' ? baseOf(member) : member`, deduplicated by `sameType`) | local widening, written the same way at `resolution/conformance/declared-witness.ts:130` and `met-instantiations/witness-bindings.ts:178`; `types/unions/widening.ts:33` `widened` is the shared home |
| `members/index.ts` `asBase`; `fits/index.ts` `baseOfAll` | base of a literal union (first member's) | `baseOf` |
| `fits/*`, `keyed-fields.ts` | §3.7 | `fitOf` by design |
| `flow/parts.ts:175`, `flow/places.ts:247`, `values/keyed-fields.ts:105` | is the key one name | `keyName` bypassed |

### 3.13 Language service

| Site | Question | Shares? |
|---|---|---|
| `editor/…/completion/places/patterns/pattern.ts` | what a name or literal selects, what a pattern may name | yes: `membersNamed`, `literalMembers`, `variantOwners`, `namesOwnType`, `downcastTargetOf` |
| `editor/…/patterns/matched-type.ts` | members having the struct pattern's fields | `kindMembers` |
| `editor/…/presentation/presenting.ts:105` `fitsExpected` | does found fit expected | `fitOf`, plus local error and `Never` checks (`found.kind === 'primitive' && found.name === 'Never'`, instead of `isPrimitive`) |
| `presenting.ts:127-172` `givenAsValue` | does a function used as a value fit | builds a function type, `bindValue` and `sameType`, then `fitOf`; a parallel of `named-functions.ts` `takesValue` |
| `editor/…/completion/expected.ts:97` `expectedLiterals`; `literal-field.ts:183` `mapKeys`; `string-text.ts:16` | literal members of an expected or key type | local `membersOf` + `kind === 'literal'`. They don't see a member parameter's union or a `keys` type, which `literalOrBase` and `decidedEquality` do (*inferred* completion gap). |
| `editor/…/signatures/signature-help.ts:63` | present part of a callee | `presentType` |

### 3.14 Small predicates with several homes

- **"Literal members of base B":**
  - `pattern-types.ts` `membersOfType` rung 3;
  - `lowering/values/members/index.ts:213` `literalsOf`;
  - `rules/boundary/json-forms.ts:334` `literalsForm`;
  - `types/unions/unions.ts` `literalsBase`, which is the inverse.
- **"A literal-like type"** (one value per instantiation):
  - `equality.ts` `isLiteralLike` (literal or `keys`);
  - `unions.ts` `hasOneValue` (literal or `None`);
  - `keyed-indexes.ts` `isStringKeys`;
  - `literalsBase` (literal or `keys`);
  - `constant-form.ts` `literalTypeForm` (literal).
- **"Has keys":** `struct-fields.ts:36` and `structs.ts:184` (§1).
- **`keyName`:** 8 bypasses outside `types/` (§1).
- **`isKnown`:** two definitions under one name (§1).

## 4. Query → consumers → what proposals 19 and 12 add

Proposal 19 (`docs/proposals/done/19-narrowing.md`) and proposal 12 (`docs/proposals/12-variadic-tuples.md`) are cited by rule.

| Query (algebra) | Consumers today | Engine today | Proposal 19 adds | Proposal 12 adds |
|---|---|---|---|---|
| Subtype with conversion (fit) | ~36 `fitOf` lines: constructs, rules, resolution, flow, lowering, editor | `fitOf` / `holds` | — | Fitting under assumptions (`where keyof(X) == keyof(Y)`, §4 "each side fits the other, which needs fitting under assumptions"); fitting a function type with a named rest as its struct (§3) |
| Exact subtype / equivalence | `agrees`, `control.ts:46`, 49 `sameType` lines | `isAssignable`, `sameType` | — | Equality of key sets by segments: "two tuples have equal keys when their segments do" (§7) |
| Meet: what P selects of T | patterns §3.1.1, editor completion, `literalThroughAny` | pattern-types cascades | `x is P` holds → the name reads "the members of x's type that P selects" (Rule 2). This needs a meet for **non-union** subjects too, where today `namesOtherType` only says "ruled out or nothing" (D1). Also `x == none` → `x is None`. | "Element tests narrow only binders": `h` gets "a computed type that an instantiation reduces by today's member selection" (§7). The meet becomes a lazy computed type. Trait names as patterns (`h is Awaitable`): meet with "types meeting C". |
| Difference / complement: what P leaves | `remainingType` (union subjects, whole members, unguarded `match` cases only) | usefulness matrix | `x is P` fails / `x is not P` / `else` / `or`'s right / after an early exit: "the members P doesn't select" (Rule 2). This needs a complement outside `match`, of a single test, for `Bool`, literal unions and `T?` via `!= none`. Implementation note 3 says narrowing "reads both" `members.ts` and `remaining.ts`, and `remainingType` takes `CaseShape`s, not a type. | "A failed test teaches its complement: … 'no key `meta`', 'not empty' or 'not `Awaitable`'" (§7): a complement of key facts and trait facts, beyond union members. |
| Combining facts | `decidedValue` / `decidedLogic` (booleans only) | local Kleene logic | `not`, `and`, `or` combine narrowings ("share its shape", note 2): meet along `and`-holds and `or`-fails, join along `or`-holds | Facts hold in proposal 19's region (§7) |
| Emptiness / coverage | `analyze` (exhaustiveness, unreachable cases) | matrix | "Always true" for a test narrowing decides (Rule 4), which needs "is the narrowed type covered by P". Today `is` is only decided false (D6). `case None` unreachable after narrowing → exhaustiveness on the narrowed type. | "an opaque tuple's cases are its lengths" (§7 Exhaustiveness): a new signature for opaque tuples; "a branch that contradicts known keys is ruled out" |
| Disjointness (ruled out) | §3.1.3 producers; `decidedEquality` | 5+ local tests | A narrowed name makes more tests decided, through the same producers, so D1, D3 and D4 reach more code | Shape facts: `()` vs `(h, ...t)` decided per instantiation; `struct{meta, ...rest}` "on an opaque S … a test that can fail, where today it's refused" (§7) |
| May be none / present part | `presentType`, `presentPart`, `fitOf(None,T)`, `holdsNone` | four answers (D4) | `??`, `?.`, `x?` on a non-optional become warnings (Rule 4), so "may be none" decides a warning, and D4 decides which programs warn | — |
| Join | agreement, `unionOf` (passes, type matches, alternatives), `??` | three policies | Narrowed types at a merge point (after `if … return`) | Per-segment mappings and field loops (§7) |
| Member choice for a value / form | fit, `holdingOf`, `Admits`, constraint scope | four filters | Lowering of a narrowed `T?` read needs `readAlong` (note 5), another "where does the value sit" | — |
| Variant refinement | not found (no variant is a type, §5.3) | — | Variant facts: a name proved to hold a variant reads that variant's fields (Rule 3). A refinement below a nominal type that is "no type". | — |
| Computed types: keys, field type, mapped | `field-passes.ts`, `indexing.ts`, `struct-comprehensions.ts` `givesKeysOf` (`sameType(unionOf([...named, keysOf(subject)]), keysOf(target))`), `struct-fields.ts` `restType`, `calls/places.ts`, the two "has keys" sites | `typeRules.keysOf` / `fieldType` / `mappedType`, `isKeyWithin` | — | Tuples keyed by position (`keyof((Int, String))` is `0 \| 1`, `keyof(())` is `Never`), mapped tuple types, `A is tuple { … }`, segments `(X, ...T)` normalized at construction (§1, §2, §7). Every "has keys" and `keyName` site must see Int keys: `keyName` is String-only (`typeof key.value === 'string'`), and so are all 8 bypasses. |
| Type `match` | `type-match-patterns.ts`, `type-matches.ts` | own exact matcher | — | `case tuple`, `case tuple { 0: infer H, [_] is C }`, `case fn(...infer A) -> infer R` (§1); "result types and type `match`es over the parameter reduce by them [facts]" (§7) |
| Knownness | two `isKnown`s, `isOpaque`, `mayBecomeUnion` | shallow vs deep | — | "a tuple or struct constraint stands for one product, never a union or `Never`" (§7). That is `mayBecomeUnion`'s rule extended to packs, already partly encoded (`!declaration.isPack`). |
| Inference / variance | `types/inference` (out of scope) | — | — | Inference through a mapping of a parameter's own keys; variance per element (§5) |
| Expansion | `rules/expansion/*` | graph | — | "a recursive call on a strict tail [is] shrinking" (§7) |
| Specificity / clash | `isMoreSpecific`, `clashes.ts` | `holds`, call search | — | Named rest fields join choosing and clashes as named parameters (§3) |

## 5. Not found

- A shared operation for meet, difference, complement, disjointness or emptiness on types, outside the pattern-specific cascades and the matrix. Searched for `intersect`, `meet(`, `disjoint`, `isEmpty`, `complement`, `subtract`, `difference` and `isSubtype`. `meet`/`Meets` in `resolution/conformance` is trait conformance.
- An "is always true" decision for `is` (D6).
- A complement of one pattern on a non-union type.
- Narrowing of names by a condition (`decided-conditions.ts` banner: "Nothing narrows").
- A range pattern's member selection by its interval (D3).
- A lowering consumer reading a `Fit`'s parts without `fitOf`. This is by design: `Fit.parts` carries only `to`.
- `keyName` outside the checker. Lowering and the editor open-code it.

## 6. Counts (non-test `.ts`)

- `fitOf(` outside `checker/types/`: 36 lines in 28 files. Editor 2, lowering 3, `rules/flow` 2, `computation` 1, `lifetimes` 1, `testing` 1, `kinds` 1, `wiring` 3, `desugaring` 1, resolution 5, constructs 16.
- `sameType(` outside `checker/types/`: 49 lines.
- `holds(` as the type order outside `types/`: 2 (`choice.ts:255-256`), plus `trait-objects.ts:158`, which is a local closure.
- `switch (conversion.kind)` outside `types/`: 4, plus 1 if-chain and 1 single test.
- `isPrimitive(_, 'Never')` / `neverType` / a `Never` name test outside `types/`: 31 lines. 4 of them filter `Never` out of a member list or a join (`field-passes.ts:113`, `keyed-indexes.ts:139`, `facts/instantiation.ts:158`, `agreement.ts:110`), because `membersOf(Never)` is `[Never]`.
- `keyName` bypasses: 8 outside `types/`, 6 inside. `keyName` calls: 9.
- Producers of the `never` pattern test: 5 direct, 1 derived; plus type `match` `'fail'`.
