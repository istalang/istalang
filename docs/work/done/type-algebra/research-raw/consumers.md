---
description: raw research — every place outside checker/types that asks a type question (patterns, exhaustiveness, flow, decided tests, overloads, type matches, literal forms, optionals), what it asks in algebra terms and how it answers; read when designing or reviewing the type-algebra proposal
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Consumers of type questions (outside `src/compiler/checker/types/`)

Inventory only. Paths are under `src/compiler/` unless they start with `editor/`. "Shared operation" means one that lives in `checker/types/` and has more than one caller. Counts are from `grep` over non-test `.ts` files outside `checker/types/`.

## 0. The shared operations that exist today (what consumers can call)

| Operation | Symbol (file) | Shape |
|---|---|---|
| identity / equivalence | `sameType` (`types/identity/identity.ts`) | `typeKey` string equality; keys are canonical, so it doubles as set-equality of unions |
| subtype / "holds" | `fitOf(found, expected) → Fit \| undefined`, `holds(holder, type)` (`types/fitting/holds.ts`), `isAssignable` / `isAssignableInvariantly` (`identity.ts`) | `holds` is `fitOf(...) !== undefined`; `Fit` carries a conversion, so "subtype" and "convertible" are one answer |
| join | `commonType`, `orWidened`, `joinWidened`, `optionalOver` (`types/unions/common-type.ts`); `agreedType` (`rules/agreement.ts`) | "first member of the inputs that holds all the others", else widen, else optional-wrap. Not a lattice join (banner: "no other union is ever inferred") |
| union build / remove | `unionOf(members, rules)`, `unionOfNormalized(members)`, `hasMember`, `presentType`, `optionalInner`, `optionalOf` (`types/unions/unions.ts`) | `unionOfNormalized` is the rule-free constructor, used by patterns for "remaining" |
| widening | `widened`, `plainFunctionsWidened` (`types/unions/widening.ts`), `baseOf`, `literalOrBase`, `literalsBase`, `writtenLiteral` | |
| decided equality | `comparable`, `fitEqualSides`, `decidedEquality`, `isKnown` (`types/unions/equality.ts`) | literal-set reasoning only |
| computed types | `typeRules.keysOf / fieldType / mappedType / isKeyOf`, `keyName`, `isStructType`, `isKeyWithin` (`types/traits/struct-keys.ts`); `isOpaque`, `isComputed`, `unfolded` | |
| pattern selection | `membersNamed`, `membersOfType`, `literalMembers`, `kindMembers`, `variantOwners`, `downcastTargetOf`, `namesOwnType`, `patternTypeOf` (`types/written/pattern-types.ts`) | the only home for "which union members does this pattern name select" |
| "may an `any` hold T" | `checker.traitObjects.mayHold`, `holdingMember`, `absorbs` (`resolution/conformance/trait-objects.ts`) | |

There is no meet/intersection, no difference/complement, no disjointness, no emptiness test and no subtype-without-conversion function. Searched: `intersect`, `meet(`, `disjoint`, `isEmpty`, `complement`, `subtract`, `difference`, `isSubtype`, `subtypeOf` in `src/compiler/checker`: not found as type operations (`meet`/`Meets` in `resolution/conformance` is trait conformance, not lattice meet).

## 1. Patterns

### 1.1 Member selection: "which members of union U does pattern P select" (meet of P's named type with U, member by member)

Files: `constructs/patterns/walk/members.ts` (`memberTaken`, `selectedMembers`, `candidates`, `leftOf`, `selectsMember`, `unionPart`), `walk/selections.ts` (`selectionOf`, `literalThroughAny`, `namesOtherType`, `literalPart`), `walk/named-members.ts`, and the pure rule in `types/written/pattern-types.ts`.

Algebra: for a union `U = m1 | … | mn` and a pattern naming type `T`, the selection is `{ mi : mi ∩ T ≠ ∅ }` computed under a hand-written meaning of "∩":
- `membersOfType(type, members)` is a four-way cascade: (a) `members.filter(sameType(member, type))`; (b) else the members that `hasMember(unfolded(type), member)` when `type` is a union and all its members are present (union ⊆ union); (c) else every literal member whose `baseOf` is `type` (base ⊇ literal); (d) else `[type]` if an `any` member may hold it (`heldByAnyMember`). Each rung is a different relation (equal, subset, supertype-of-literal, overlap-through-any); the first non-empty rung wins, so the answer is not a set intersection.
- `literalMembers(members, literal, checker)`: own literal member, else members equal to `baseOf(literal)`, else `[literal]` through an `any` member. Same cascade, different order from `membersOfType` (own, then base, then any).
- `kindMembers(pattern, members)`: filters members by kind of `unfolded(member)` (tuple of count N, `Array`, anonymous struct having the named fields). A type-form test, no relation.
- `namedMembers` (variants: `variantOwners` = nominal members whose `variantsOf` includes the name; generics: `instanceOf(member, declaration)`; `instancesWith` compares type arguments with `sameItems(sameType)`).
- Result handling in `memberTaken`: zero selected becomes `ruledOutSelection(part)` (a `never` test, part type `Never`); more than one is reported (`severalMembers`) unless the pattern is a type pattern; `leftOf(part, selected)` computes the binder's type.

Implementation: shared (`pattern-types.ts` is the one home and the editor reads it too: `editor/.../patterns/pattern.ts` calls `membersNamed`, `literalMembers`, `variantOwners`, `namesOwnType`, `downcastTargetOf`; `matched-type.ts` calls `kindMembers`). Re-implemented: the relation inside each cascade rung is hand-coded with `sameType` / `hasMember` / `baseOf`, not a call to `fitOf` or any intersection.

Flags:
- Duplicated logic: `lowering/values/members/holdings.ts` `holdingOf` re-derives the same question for emitted code ("where does a value of `member` sit in `holder`"): `sameType(holder, member) || sameType(holder, baseOf(member))`, then `hasMember(holder, member)`, then `member.kind === 'literal' && hasMember(holder, baseOf(member))`, then `traitObjects.holdingMember(holder.members, member)`. Same rungs as `membersOfType` / `literalMembers` / `fit/index.ts` member choice (`hasMember(expected, base)`, `isAssignable(baseOf(member), base)` at `types/fitting/fit/index.ts:284,348,383`). Three implementations of "which member takes this type": fit (checker), patterns (checker), holdings (lowering).
- Two ways of answering one question: `selectionOf` for a non-union known type asks `namesOtherType(context, node, type)`, which compares entity kinds (`type.entity.declaration === entity.enum`, `variantOwners(...).length === 0`, `namesOwnType`) instead of using the union path with a one-member union. A non-union part and a one-member union part are decided by different code.
- Punning: `ValuePart.narrowedFrom?: UnionType | AnyType` means "the union the value is of, when `type` is only some members" for unions and "the `any` it was read out of" for `any`; `unionPart(part)` reads it as the union to select among (a later case still selects among all members even though the binder is narrowed). A part has a `type` (what binds) and a `narrowedFrom` (what selects): two types per part. `instantiation.ts:291` drops `narrowedFrom` when `sameType(from, type)`.
- Punning: `selected.length === 0` is "ruled out" and `[]` also means "name names nothing" in `typeMembers` (`default: return []`); `candidates` returns `undefined` for "reported" and `[]` for "none".

### 1.2 What a pattern leaves: "remaining type of S after earlier unguarded cases" (difference `S \ (P1 ∪ … ∪ Pk)`)

`constructs/patterns/exhaustiveness/remaining.ts` `remainingType(checker, subject, cases)`:
```
const left = subject.members.filter((member) => {
  const probe = { shape: memberShape(member, anyShape), guarded: false };
  const { unreachable } = analyze(signatureOf(checker), subject, [...taking, probe]);
  return !unreachable.includes(taking.length);
});
return left.length === subject.members.length || left.length === 0 ? subject : unionOfNormalized(left);
```
Algebra: difference, computed as: a member survives iff a probe case on that member alone is still useful (usefulness algorithm, Maranget) after the earlier cases. Cost: one full `analyze` per member per case (`checkMatch` calls it for every case). Only unions are handled (`subject.kind !== 'union'` returns `subject`); only whole members are removed, never part of a member (the doc comment says a member "split over several cases ... counts once they all have run", which the matrix gives). Result `left.length === 0` returns `subject` (not `Never`).

Flags:
- Punning: "nothing left" is encoded as "return the whole subject" (`left.length === 0 ? subject`), so `Never` is not produced.
- Re-implemented difference: also `leftOf(part, selected)` in `members.ts` ("members still left among those selected", keeps `part.type`'s members that `selected` has, falling back to all selected when earlier cases took every one: `unionOfNormalized(left.length > 0 ? left : selecting(membersOf(union)))`). That is a second, ad hoc difference/intersection beside `remainingType`, and it has a fallback (empty → all) that `remainingType` encodes the other way round.
- `partSelected` (`walk/kinds/alternatives.ts`) is a third: the type of an or-pattern's binder is `leftOf(part, members)` of the union of the alternatives' selected members (a join of selections); for `any` it is `unionOf(types, rules)` of downcast targets.

### 1.3 Exhaustiveness and unreachable cases: "is `S` covered by P1…Pn", "is Pi useful after P1…Pi-1" (emptiness of `S \ ∪Pi`, emptiness of `Pi \ ∪Pj`)

`exhaustiveness/exhaustiveness.ts` (`analyze`, class `Matrix`, `useful`, `missing`, witnesses), `shapes.ts` (`signatureOf`, `constructorsOf`, `ownConstructors`, `declaredConstructors`, `memberShape`, `literalShape`, `witnessText`).

Algebra: a second, self-contained type engine over "constructor signatures". `signatureOf(type)` gives the finite constructors of a type or `undefined` (infinite). Rules (shapes.ts banner): union members each a constructor `member:<typeKey>`; `Bool` = `true`/`false`; tuple/struct/Unit/literal one constructor; enum its variants; member parameter = the flattened constructors of its union's members; recursive = unfolded; `Int`, `String`, handles, parameters = no finite set (only a wildcard covers). Arrays are laid out as length constructors (`lengthKey(length, orMore)`).

Implementation: not shared with fit/join. It does not call `fitOf`, `holds` or `sameType` for coverage; it keys members by `typeKeys.typeKey(member)` string. It never asks "does member A fit member B" so `Int | Int?`-style overlaps and `"a" | String` (literal inside its base) are not subsumed: a literal member and its base member are two unrelated constructors.

Flags:
- Duplicated logic: the constructor set of a type (variants, `Bool`, tuple, struct fields) is also enumerated by `lowering/tables/type-table` layouts, `types/properties/finiteness.ts`, `rules/boundary/json-forms.ts` (`literalsForm` groups literal members by `baseOf` with `sameType`), and `lowering/values/members`. Not one "constructors of T" operation.
- Punning: `Signature` returns `readonly ConstructorOf[] | { items } | undefined`: three meanings in one return (finite constructors / array / "not enumerable").
- Punning: `ConstructorKey = string | LengthKey`; the string key for a literal is `literalValueKey` (`IntegerLiteral:5`), for a float literal `FloatLiteral:..`, for a member `member:<typeKey>`, for a variant its bare name (so a variant named `true` would collide with `Bool`'s key).
- `nothingShape = { kind: 'or', alternatives: [] }`: the empty union shape, used as "ruled out" (`ruledOutLeaf`, `ruledOutSelection`).
- Guards: any pattern the shape layer cannot express (a downcast through `any`, a comparison other than `==`, an `==` against a non-primitive literal) returns `shape: undefined` and counts as guarded (`guarded: matchCase.guard !== undefined || shape === undefined` in `match.ts`). So the open set `any` is modelled as "a guard".

### 1.4 `is` / `match` ruled out by the subject's type: "can type T and pattern P overlap" (disjointness)

`checkIs` and `checkMatch` (`constructs/expressions/control/match.ts`): `cantMatch(tests)` (a `never` test, `surface/checked-pattern.ts`) means disjoint: `is` is decided `false` through `decideComparison`, a `match` case gets `heldNoValue` and `decisions.ruleOut(matchCase.body)`.

There are five separate producers of "disjoint" (all end in the same `never` test or `ruledOutLeaf`):
1. Union member selection returns none (`memberTaken` → `ruledOutSelection`): empty `selectedMembers`.
2. Known non-union part: `namesOtherType` (`selections.ts`): `!(type.kind === 'nominal' && type.entity.declaration === entity.enum)` for a variant, `variantOwners(...).length === 0` for variants, `!namesOwnType(...)` for a type; gated on `isKnown(type)`.
3. `any` part: `downcastTargetOf` returns `{kind: 'unheld'}` when `!traitObjects.mayHold(named.type, from)` (`downcasts.ts` maps it to `'ruledOut'`).
4. Literal pattern: `decidedEquality(whole, compared, compare, memberUnionOf) === false` in `walk/kinds/comparisons.ts` `literal` and `comparison` (literal-set disjointness, section 3).
5. `none` pattern: `isKnown(part.type) && context.checker.fitOf(noneType, part.type) === undefined` (`comparisons.ts:41`). This uses subtype (`None` does not fit `T`) as disjointness; sound only because `None` has one value.
Also: `walk/index.ts` `takeSelecting`: part type `Never` takes anything and tests nothing (`isPrimitive(part.type, 'Never')`).

Implementation: 5 different local tests. None calls a shared `disjoint(T, P)`.

Flags: two ways of answering one question (five). Punning on `Never` (bottom type, "no value so operation stopped", "part ruled out", `keyof {}`; see section 9).

### 1.5 Other pattern-side type questions

- `walk/kinds/ranges.ts`: `isPrimitive(type, 'Int')` hard-coded (a range over a literal-typed or union-of-literal Int part is not handled by relation).
- `walk/kinds/references.ts:80`: `variant.fields.every((field) => sameType(field.type, unitType))` ("a variant with no real fields").
- `walk/kinds/alternatives.ts` `sameNames`: alternatives agree on bound names with `sameType` (error agrees with anything): equivalence with error as top.
- `walk/parts.ts` `elementParts`: `unfolded(part.type)`, tuple arity check with `type.kind === 'error' || (tuple && length)`.
- `walk/kinds/struct-fields.ts`: `restType` builds `rules.mappedType({... keys: rules.keysOf(of, named), value: rules.fieldType(of, keyParameter(rest, keys)) })`: "the struct of the others" = a keys-difference, correctly delegated to the computed-type engine (`keysOf` with `without`).
- `kinds/struct-fields.ts:36` and `constructs/expressions/structs/structs.ts:184`: `rules.keysOf(type, []).kind !== 'error'` is used as "is a struct type"; `isStructType` exists (`types/traits/struct-keys.ts:52`). Punning of the error type as a negative answer; `fieldTypeNamed` likewise reads `type.kind === 'error'` as "no such field" (`fieldType` returns `errorType` for a missing field).

## 2. Flow facts and narrowing (`rules/flow/`)

`rules/flow/solve.ts` is a generic forward dataflow solver (`ForwardRule<State>` with `join`, `settled`, `operation`); it is not about types. The flow IR build (`rules/flow/build/*`) asks type questions in only these places:
- `build/chains.ts:62` `closeChain`: `fitOf(carried, type)` recomputed to wrap a chain's value into the opened result (`builder.fitted(node, value, { type, fit })`). The checker already decided the wrap in `optionals.ts` `linked` (`presentType ? value : optionalOf(value)`); flow re-asks fit instead of reading a recorded one. Re-implemented (yes).
- `build/control.ts:279` `propagate` (`?`): `fitOf(error, returned)` recomputed; the checker side is `constructs/closures/returns.ts:234` `checkPropagation` (`fitOf(error, returned) === undefined` → error). Two places ask the same fit; flow also recomputes `wellKnownArguments(checker, wellKnown.result, type)` for `[ok, error]`. Re-implemented (yes).
- `build/index.ts:145` `builder.fit(node, computed(...))`: reads the recorded fit (shared, correct).
- `build/expressions.ts:57`/`literalForm(node, type)`: constant form of a literal given its recorded type.
- `build/parts.ts` converts `PatternTest` to branches: reads `test.kind` (`never`, `or`, `equal`, `compare`, `member`, `downcast`, `variant`); no type questions.

Narrowing: there is none for variables. `constructs/expressions/operators/decided-conditions.ts` banner: "Nothing narrows: an undecided condition leaves its operands' types as they are." The only narrowing is a pattern binder's type (`ValuePart.narrowedFrom`, `leftOf`, `remainingType`), which applies to `match` cases, `is` bindings, and or-pattern alternatives. Files mentioning narrowing: `surface/checked-pattern.ts`, `wiring/body/facts/instantiation.ts`, `constructs/patterns/walk/*`, `exhaustiveness/remaining.ts`, `resolution/choosing/choice.ts` (comment only). A narrowing proposal exists in `docs/proposals/done/19-narrowing.md` (not read; out of scope).

## 3. Decided tests: "always true / always false" (`decisions.ruleOut`)

Flow: `constructs/expressions/control/control.ts` `checkIf`, `checkCondition`; `operators/decided-conditions.ts` (`decidedValue`, `checkEquality`, `decideComparison`, `decidedLogic`); `match.ts` (`decideComparison` for `is`, `decisions.ruleOut(case.body)`); consumers `rules/flow/build/control.ts:72,134` skip ruled-out blocks (`builder.body.isRuledOut`); `rules/flow/flow-decisions.ts` (`FlowDecisions`: `ruleOut`, `decide`, `isRuledOut`, `decidedAt`, `stops`).

Algebra of the leaf question, in `types/unions/equality.ts` `decidedEquality(left, right, compare, memberUnionOf)`: for two sides, the sets of literal values they may have (`literalsOf(type)`: a written literal, else the members of the type or of the member parameter's union, each `literal` giving a value and `keys` giving "any name but these"; any other member makes it unknown):
- both singletons: equal iff same value (`one === other`);
- singleton not in the other set (`!mayBe`): never equal (disjoint);
- else `undefined`. Fallback when `!compare`: a literal or `none` against a known (`isKnown`) type with no literal set is decided `false`.
This is a disjointness / singleton-equality test over literal sets, a partial algebra (sets of literal values plus a cofinite name set), separate from `types/` unions and from fit. Callers: `decided-conditions.ts` (for `==`/`!=`), `walk/kinds/comparisons.ts` (twice, for literal and comparison patterns). Three callers, one implementation (shared). The boolean combination (`not`, `and`, `or`) is hand-coded in `decidedValue` / `decidedLogic`.

Flags:
- Two decided-ness encodings: `boolean | undefined` from `decidedEquality` / `decidedValue`, a `PassTable<Expression, boolean>` in `FlowDecisions.#decided`, and `PassTable<Block, true>` `#ruledOut`; `checkIf` sets `ruleOut` for a branch and records `decide` for its condition separately; `checkMatch` ruled-out cases use `ruleOut` but `is` uses `decide`.
- Punning: `isKnown(type)` means "not opaque, not `Never`, not error" (`types/unions/equality.ts:145`); a second `isKnown` in `types/parts/type-parts.ts` means "no parameter or computed type at any depth" (the reuse index lists this clash as known). Consumers import the first in patterns (`selections.ts`, `comparisons.ts`) and `type-matches`; `rules/lifetimes` imports the other.
- Also: `comparable(first, second)` treats `error` and `Never` as comparing with anything (`unchecked`), `isLiteralLike` = `literal` or `keys`.
- Overlap of `==` sides is determined by `fitEqualSides`: `comparable(...)` or `comparableAsMembers(...)` (every member of one against every member of the other, with `memberUnionOf`), else `fitOf(side.type, other.type)` for a side with an expression (so it records a conversion on that node). Equality is not "intersect non-empty": e.g. `Int` vs `"x"` is decided false by the fallback, `Int` vs `String` is reported as `operatorTypes`.

## 4. Overload choice and ranking (`resolution/choosing/`)

- `choice.ts` `chosenAmong`: the ranking is a fixed ladder of predicates over `Application`s ("only a rank breaks a tie the ranks before leave"): (1) not a members-requirement call; (2) no type parameters; (3) no rest parameter; (4) `!reshapesArguments(...)`; then `isMoreSpecific`. Applicability itself is `applicability.ts` `takenBy`, which builds an `Inference` (a constraint system) per candidate and matches each argument slot (`argumentsInapplicability`).
- `isMoreSpecific(first, second)`: over the parameter pairs, `pairs.every(holds(wide, narrow)) && !pairs.every(holds(narrow, wide))`, after `inference.substituted(slot.type)`. Algebra: pointwise strict subtype of instantiated parameter lists, via `holds` (shared: `types/fitting/holds.ts`). Not re-implemented.
- `applicability.ts` `reshapesArguments`: `fit = checker.fitOf(type, inference.substituted(slot.type)); return fit === undefined ? type.kind === 'anonymous' : reshapes(fit)`. Asks "does this argument fit only by conversion"; pun: `fit === undefined` is read as "a `struct{…}` shape fits no parameter so it is built as the struct" only for `anonymous` kinds.
- `constructs/declarations/functions/clashes.ts`: "can two declarations be called with the same arguments and neither preferred" (overlap / ambiguity of parameter-type tuples). Answered by synthesizing calls: `isSameSlot` (`sameType` + passing) then one `choose` per way of taking each argument from either function's parameter; no overlap/disjointness primitive. Its banner says "the most specific, by the one order of types (holds.ts)". So the order is shared, the overlap is by enumeration of calls through `choose`.
- `resolution/applying/captured-sends.ts` `fitsWithSendabilityOf`: builds a hypothetical `functionType({...found, send: expected.send, result: expected.result})` and asks `fitOf(resent, expected)`: a relation probed by rewriting one operand to equal the other in some slots, so only the remaining slots are judged (a hand-made "relation modulo slots").
- `resolution/choosing/named-functions.ts` `takesValue`: `instantiatedValue(...)` then `fitOf(value, shape)`. `functionsAccepted` is an `Admits` predicate (section 7).
- `resolution/choosing/keyed-indexes.ts`: `servesName` = `isKeyWithin(literalType(name), keyed.keys)`; `isStringKeys` re-states "every member is a String literal or `keys`/`Never`" with `keyName`; `keyNamesOf` enumerates literal members with `keyName`.
- `candidates.ts:438-440`: candidate sets keyed by `typeKeys.typeKey(holder)`, a map used as set identity.

Flags: ranking (4 + specificity) is a bespoke tie-breaker ladder rather than one order; `holds` shared; clashes re-derive overlap by search.

## 5. Type matches and type-level `match` (`resolution/type-matches/`, `rules/expansion/`)

- `type-match-patterns.ts` (`matchCase`, `matchType`, `matchWhole`, `matchUnion`, `matchStruct`, `variableMeets`, `bindVariable`): the question is "does pattern P (with `infer` variables) match type T, and what do the variables bind": a three-valued (`'match' | 'fail' | 'undecided'`) structural matcher/unifier, exact (no conversion), with its own rollback (`tried`: copies `matching.bound`, restores on a non-match). Pieces:
  - the "known vs not known yet" decision: `isOpaque(type) || isOpaque(pattern) ? (sameType ? 'match' : 'undecided')`; `bindVariable` (bound again: `sameType`; else `isKnown(bound) && isKnown(type) ? 'fail' : 'undecided'`).
  - `matchWhole`: literal falls back to `baseOf(type)` after an exact failure (a join/supertype step by hand).
  - `matchUnion`: union pattern members vs type members with `sameType`: `fixed.every(member => given.some(each => sameType(each, member)))`, `rest = given.filter(each => !fixed.some(sameType))` (a hand-written set difference), then `firstMatched` greedy assignment for members with variables, `unionOf(rest)` for a variable standing whole. Cf. `types/inference/relate.ts:165,193` and `equal.ts:126-129` which hand-write the same `fixed` / `left` filter (other agents' scope, listed as a duplicate).
  - `matchParts`: per-kind structural comparison written by hand (`nominal`: same `entity` then arguments; `anonymous`: same field name list; `function`: same `reference` flags and `pack` presence; `any`: same constraint traits in order); any other kind `sameOrFails`.
  - `matchStruct` (`case struct …`): `structShortfall` (conformance) for the plain constraint, then per-field `matchType`.
  - recursion: `UnfoldingPairs.relate` (a coinductive "met again holds").
  - Banner: "A variable's constraints, and a struct constraint, are judged as conformance judges them, reporting nothing".
- `type-matches.ts` (`#reduced`, `#memberReduced`, `#structCaseOf`, `#reachedAgain`, `mayBecomeUnion`): reduction of a use. A union subject distributes (`members = subject.kind === 'union' ? subject.members : [subject]`), each member's first matching case, results joined by `unionOf(reduced, rules)`; `Never` subject returns `neverType`; `'unmatched'` becomes an error type carrying `unreduced` (a use with cause `unmatched` / `itself` / `holdsItself`). Questions asked: distribution over a union (a map over members, then a join), "might it become a union later" (`mayBecomeUnion`: type parameter without `within`, `memberOf`, pack or struct constraints, or any computed type except `mapped`).
  - Duplicate: `#structCaseOf` re-runs `matchCase` over `form.cases` with `find(... outcome === 'match')` (the same loop as `#memberReduced`, minus `undecided` handling) to find the written struct case.
  - Punning: `errorType` carries `unreduced` (a type match with no case, an endless use, a self-holding recursion) so one `error` kind means "reported already" (everywhere else, `kind === 'error'` is read as "compatible with everything") and "unreduced use".
- `reduction-requirements.ts`, `implied-constraints.ts`: reads the reductions for checks (not read in detail).
- `rules/expansion/{types,functions,type-matches,edges}.ts`: "does instantiation need endlessly many types" via an expansion graph: edges from type arguments mentioning a parameter (`parametersIn`, nested vs whole). Type-structural (mentions / nests), no relation. `type-matches.ts:188` `reading.rebuilt.find((each) => sameType(each.pattern, argument))` asks "is this argument the pattern's own type again" with `sameType`.

Flags: matcher unifies by `sameType` + structural recursion with its own rollback, while `Inference` (types/inference) does the same job with bounds; `fitOf` is never used inside matches (exact only); a union difference is hand-written here and in inference.

## 6. Computation (`rules/computation/`) and conversions of values

`rules/computation/{index,forms}.ts` is compile-time constant evaluation of top-level initializers (not type computation). It re-executes a recorded `Fit`:
- `forms.ts` `convertedForm` switches on `conversion.kind` (`none`, `base`, `tupled`, `untupled`, `shape`, `parts`, `any`, `async`) and `partsForm` re-derives per-kind part pairs (`member`, `array`, `map`, `tuple`, `struct`) by asking `checker.fitOf(from, to)` again for each part (`fittedPart`).
- The same switch over `Fit.conversion` exists in four more places: `lowering/functions/fits/index.ts` (`convertedValue`), `lowering/functions/fits/parts.ts` (`fitChangesLayout`, `changesLayout`: asks `checker.fitOf(from, to) ?? unreachable(...)` again, plus `pairsOf` "rebuiltWhole" by kinds), `rules/lifetimes/dispatch.ts` (`fitConversions`, `anyConversionsBetween`: asks `fitOf(value, place)` for each member), and `wiring/body/facts/instantiation.ts` `substitutedFit`/`substitutedConversion`. Five switches over one 8-variant union, three of them re-asking `fitOf` for sub-parts instead of reading the fit's parts.
- `part-pairs.ts` (`partPairs`, in `types/fitting`) is shared by `dispatch.ts` and `lowering/functions/fits/parts.ts`, `forms.ts` has its own `partsForm` (array, map, tuple, struct, member) that does not call it.
- `wiring/body/facts/instantiation.ts` `substitutedFit`: after substitution a union may collapse, so the fit is patched: `if (union.kind === 'union' || union.kind === 'any') {...} return { conversion: member === undefined ? { kind: 'base' } : substituted }`. Layout/conversion is rebuilt after substitution instead of re-asking the fit (contradicts "derive layout from the final concrete shape"). `member === undefined` means both "converts whole union" and "no into", and `{kind:'base'}` stands for "collapsed to its base".
- `instantiation.ts:261`: a `member` test is re-flattened with `membersOf(concrete(member))`; `narrowedFrom` is dropped by `sameType`.

## 7. Expected types and member choice

- `types/fitting/expected.ts` (type-side): `builtFrom` (= `unfolded(optionalInner(expected) ?? expected)`: sees past `None` and unfolds), `expectedFunction`, `expectedTuple`, `collectionTarget`, `enumsExpected`, `expectedNominal`, `plainResultExpected`. Callers: ~25 sites (`postponed.ts`, `lambdas.ts`, `structs.ts`, `collections*.ts`, `tuples.ts`, `named-functions.ts`, `constraint-scope.ts`, `variants.ts`, `names.ts`). None of these projects a union expected type except through `builtFrom`'s optional strip; the union case is a separate mechanism below.
- `constructs/expressions/postponed.ts`: `memberBuilt` / `memberAdmitted` choose the member of an expected union a node is "built as": `union.members.filter((member) => admits(member, () => false))`; if one, recurse into it; if several and an array literal, prefer `collectionTarget(...)?.kind === 'array'`. `formAdmits` gives a form-based predicate: array literal admits array targets, map literal admits maps, tuple admits tuples of that arity, and nothing for a union that has an `any` member.
- `Admits = (type, isOpen) => boolean` (`types/fitting/expected.ts` exports, used by `names.ts` `nameAccepts/memberAccepts`, `variants.ts` `variantNameAccepts/qualifiedVariantAccepts/variantCallAccepts`, `lambdas.ts` `lambdaAccepts`, `named-functions.ts` `functionsAccepted`, `empty-collections.ts`, `conformance/admits.ts` `admitting`). Algebra: "can a node of this form be a value of expected type M, given parts still open": a partial relation on expressions, not on types; it partly re-asks fit (`lambdaAccepts` ends with `checker.fitOf(slot.type, type) !== undefined`, `kindAdmits(shape.mark, writtenKind, sameType)`, `awaitedOf`). `takingUnfolded` makes it "any member at any depth".
- `wiring/body/constraint-scope.ts:237` `membersOf(expectation).filter((each) => member.admits(each, isOpen))` is the same filter over the constraint scope's union.
- Flags: the member-choice question has three answers: `fitOf` (which member of `expected` does `found` go into: `fit/index.ts` member selection), `memberAdmitted` (which member does a node's form take: `Admits` filter), `membersOfType`/`literalMembers` (which member does a pattern's name select), plus lowering's `holdingOf`. All four filter `membersOf(union)` with a different predicate.
- `scopes.holds(type)` (`wiring/body/body-scopes.ts`, ~30 call sites in `constructs/`, `resolution/calls`, `rules/`) means "does the current constraint scope still infer this type (is it open)". The same word names `types/fitting/holds.ts` `holds(holder, type)` ("holder is a supertype") and `types/properties/finiteness.ts` local `holds(reader, type, target)` (a value holds a target). One name, three meanings.
- `literalOrBase(value, expected, fitting)` (called from `expressions.ts` ×3, `operators.ts`, `literal-types.ts`, and `types/inference/{infer,fillings}.ts`): the literal type when `expected` has a member of the literal's base or a member parameter, else the base. Decided by "is there a literal member of the same base, or a member parameter" (a hand-coded "can the expected type hold this literal?"). `writtenLiteral(node)`: 11 call sites (`expressions/{call-arguments,access/indexing,operators,structs/literal-types,structs/literal-fields/items,collections/joining-literals}.ts`, `rules/placeholders.ts`, `patterns/walk/members.ts`) each with `unparenthesized(...)` first (`literalTypeOf` in `members.ts` adds float and `none` on top).
- `freshLiteralOf` (`rules/placeholders.ts`): a literal in a scope gets a placeholder variable bounded below by its literal type and above by `expected`; i.e. widening is delegated to settling (`inference.matchLiteral`, `inference.match(expected, type)`). Same decision (literal vs base) is made by `literalOrBase` outside a scope. Two ways to answer "literal or base".

## 8. Optional handling

- `??` `checkNullish` (`constructs/expressions/access/optionals.ts`): left checked expecting `optionalOf(expected)`; `inner = presentType(whole)`; no `inner` → `reportedNeedsOptional`; right checked with `expected ?? inner`; `if (fitOf(right, inner) === undefined && fitOf(right, whole) !== undefined) { fit(right, whole); return whole; }` else fit to `inner`, return `inner`. Algebra: result = `inner ∪ right` where right is first tried against the present part, then against the whole optional (the "whole" is returned, i.e. the union keeps `None`). Not a join: `right` must fit one of two types.
- `?.` chains (`optionals.ts` `ChainState.target/linked/#baseOf`): `presentType(carried)` as the base for an optional step; `linked` wraps the value with `optionalOf` unless `presentType(value) !== undefined`; error and `Never` pass through. Flow re-asks the wrap (section 2).
- `?` propagation: `closures/returns.ts` `checkPropagation` and flow `propagate`, `fitOf(error, returned)` in each (section 2).
- `presentType` callers outside `types/`: `optionals.ts` ×3, `desugaring/deferred-calls.ts:169`, `editor/language-service/signatures/signature-help.ts:63`. `optionalInner` callers: `member-access.ts:338`, `walk/kinds/comparisons.ts:116`, `rules/boundary/json-forms.ts:298`, `lowering/tables/extern-keys.ts`. `insideOptional(...)` (`types/unions/inside-optional.ts`): a hint for diagnostics at 6 construct sites (indexing, dereference, calls, member-access, tuples, value-calls).
- `presentType` semantics: `optionalInner(type)` else, for a type with an absorbing `None` member (`absorbingMember(members, noneType, rules)`, an `any` that may hold none), returns `type` itself. So "may be none" is `presentType !== undefined`, and `presentType` returns either the inner type, the whole type, or undefined (three outcomes). Pun: `presentPart` (`common-type.ts:58`: `None` → undefined, optional → inner, else `type`) answers a different "present part" question by different rules (no `any` absorption).
- `rules/agreement.ts` `joinedAgreement`/`decidedSoFar`: `presentPart` per producer, `optionalOver` when any may be none; `isPrimitive(type, 'None')` filter in `decidedSoFar`.
- Lowering re-asks: `lowering/flow/operations.ts:135` `holdsNone = type.kind === 'union' || type.kind === 'any' || isPrimitive(type, 'None')` (a kind check standing in for "may hold none"); `lowering/values/optionals.ts` `branchOnPresent`/`insideOptional` use `isPrimitive(value.type, 'None')` and `optionalType(type)` that unreachables when the laid-out type is not a union/any.

## 9. Join, agreement and widening consumers

- `rules/agreement.ts` (`agreedType`, `joinedAgreement`, `rebuiltAgreement`, `wholeWidened`, `insideWidened`, `deeplyWidened`, `agrees`, `agreesOrConverts`, `settleProduced`, `decidedSoFar`): "the type of several producers". With an expected type: `orWidened(expected, types, ...) ?? expected`; without: `commonType(...)`, else the first producer that may not be none, rebuilt with literal types widened inside, made optional. `agrees(type, decided)` = `fitsExactly(fits(type, decided)) || fitsExactly(fits(widened(type), decided))` i.e. exact fit after optional widening; `fitsExactly` = `isExact` fit (no conversion): a third relation (subtype without conversion) obtained by post-filtering `fitOf`'s result. This is the only "subtype, not convertible" in the code; `isAssignable` (`identity.ts`) is the other, built on `sameType` plus future/function slots, and used by `fit/index.ts` (exact/same) and `control.ts:46` (`isAssignable(type, unitType, ...)`).
- Callers of `agreedType`/`settleAgreement`: `if`/`match` branches (`control/branches.ts`), body tails and returns (`closures/returns.ts`), array/map literals (`collections/*.ts`), `rules/open-agreement.ts` (scoped, via `agreedDefault`), `wiring/body/facts/pass-joins.ts` (`unionOf(types, rules)` for passes of a field loop: "join of pass types is a plain union", not `commonType`: a second join policy).
- `commonType` direct callers: `collections/joining-literals.ts:250` (`agreeOnNone`: `commonType(...) === undefined` as "no agreement"), `rules/agreement.ts`, `types/inference/fillings.ts` (settling).
- Pun on `Never`: filtered out of joins by hand in `commonType`, `joinedAgreement` (`isPrimitive(type, 'Never')`) and used as unit/unconstrained elsewhere. 11 `isPrimitive(_, 'Never')` checks outside `types/` (e.g. `stopped-operations.ts:30`, `walk/index.ts:233`, `optionals.ts:100`, `member-access.ts:235`, `field-passes.ts:106,113`, `agreement.ts:110`, `type-matches.ts:295`, `keyed-indexes.ts:139`, `postponed.ts:213`, `instantiation.ts:158`) plus `sameType(type, neverType)` in `await.ts:81` and an unchecked `found.kind === 'primitive' && found.name === 'Never'` in `editor/.../presenting.ts:109`. Meanings in use: (a) bottom, joins with anything; (b) "no value, operation stopped" (`stoppedOperation`); (c) "pattern part ruled out" (`ruledOutSelection` part type); (d) `keyof` of a struct with no fields ("no key": `field-passes.ts`, `keyed-indexes.ts` `isStringKeys`); (e) lambda result `Never` as "no information about the result" (`postponed.ts:213`: "A result of `Never` tells nothing: it is what a lambda's own written parameters bound it with"); (f) decided-equality "unknown" (`literalsOf`: `Never` returns undefined).
- `widened(type)` callers outside types: `rules/agreement.ts`, `constructs/statements/variables.ts:192` (`node.isMutable ? widened(initial) : initial`: a mutable binding widens its literal type).

## 10. Struct keys, mapped types, `keyof` (computed types, consumers)

- `TypeRules.keysOf(type, without)`, `fieldType(type, key)`, `mappedType`, `isKeyOf`: consumers `field-passes.ts` (`fieldPassesOver`: enumerates the key union's non-`Never` members, `keyName(member)` splits named from others, others joined with `unionOf(others)`), `indexing.ts` (`keysOf(container, [])` and `fieldType(container, key)`), `struct-comprehensions.ts` (`givesKeysOf`: `sameType(unionOf([...named, keysOf(subject, [])], rules), keysOf(target, []))`, equivalence of two key sets via canonical union + `sameType`; `checkNamedItem`: `keys.some(sameType(each, key))` for duplicate fields), `struct-fields.ts` (`restType`), `calls/places.ts` (`isSingleKey`: literal string or member parameter; `keyMembers(...).map(fieldType)`), `program-type-rules.ts` (wires `isKeyOf` to `isKeyWithin(checker, key, keysOf(of, []))`).
- "Is this key type a single name": open-coded at 12 sites as `key.kind === 'literal' && typeof key.value === 'string'` (`checked-field.ts:55`, `calls/places.ts:178,323`, `lowering/values/keyed-fields.ts:105`, `lowering/flow/parts.ts:175`, `lowering/flow/places.ts:247`, `editor/.../literal-field.ts:183`, `editor/.../string-text.ts:16`, `editor/.../expected.ts:98`) although `keyName(key)` (`types/traits/struct-keys.ts:62`) is the shared reader with 10 users (`field-passes.ts`, `keyed-indexes.ts` ×3, `instantiation.ts:158`, ...).
- "All members are literal-or-keys": `names.ts:193-195` `isOneValue = member.kind === 'literal' || member.kind === 'keys'`; `keyed-indexes.ts:139` `isStringKeys`; `equality.ts` `isLiteralLike`; `unions.ts` `hasOneValue = literal || None`; `unions.ts` `literalsBase` (literal or keys, same base). Five predicates for overlapping notions of "a type with one value / a literal type".

## 11. Literal forms and conversions (summary of section 7 plus editor/lowering)

- `literalOrBase`, `writtenLiteral`, `literalsBase`, `baseOf` (above); `surface/constant-form.ts` `literalForm(literal, type)` and `literalTypeForm(type)` (`type.kind === 'literal' ? { kind: 'primitive', value } : undefined`) give constants from types.
- `formAdmits` (`postponed.ts:160`) is the only function of that name; `fitsExpected` in the editor (`presenting.ts:105`) tests `expected !== undefined && expected.kind !== 'error' && found.kind !== 'error' && !(Never) && fitOf(...)` by hand: three rules (error, `Never`, fit) the checker states elsewhere as `expectsError` / `stoppedOperation`.
- Editor `givenAsValue` (`presenting.ts:127-172`) builds a `functionType` for a function used as a value and asks `fitOf(value, expected)` plus `sameType` of parameter types, after reusing `bindValue` (choosing's binder). It re-implements part of `functionsAccepted` / `takesValue` (`named-functions.ts`) for the editor.
- Editor `expectedLiterals`, `mapKeys` (`literal-field.ts`): enumerate `membersOf(type)` for string/other literals by hand (`member.kind === 'literal' && typeof member.value ...`).
- Lowering: `lowering/values/members/index.ts` (`intoUnion`, `outOfUnion`, `remapped`, `outOfAny`, `literalIn`, `asBase`), `tests.ts` (`branchOnMembers`: `isOwn = hasMember(holder, member)` or `sameType`, literal merged into base), `lowering/tables/type-table/index.ts` (`unionMembers` sorted by `tableKey`, `unionVariant`: `findIndex(sameType)`, `anyVariant` uses `baseOf(member)`; `reference` of a `literal` is its base). Lowering's banner says an instantiation may merge literals into their base, so "which member holds this" is re-derived after substitution (`holdingOf`), as in section 1.1.

## 12. Language service and lowering re-asking

| Site | Question re-asked | Shared op? |
|---|---|---|
| `editor/.../completion/places/patterns/pattern.ts:84-103,178-184` | which union members a name or literal selects, whether a pattern may name a type | yes (`membersNamed`, `literalMembers`, `variantOwners`, `namesOwnType`, `downcastTargetOf`) |
| `editor/.../patterns/matched-type.ts:119` | members having the struct pattern's fields | yes (`kindMembers`) |
| `editor/.../completion/presentation/presenting.ts:105-172` | does a found type / a function used as value fit the expected type | partial: `fitOf`; the error and `Never` rules and function-as-value construction are local |
| `editor/.../completion/expected.ts:97`, `places/literal-field.ts:182`, `places/string-text.ts:16` | literal members of an expected / key type | no (local `membersOf` + `kind === 'literal'`) |
| `editor/.../signatures/signature-help.ts:63` | callee with `?` call: present part | yes (`presentType`) |
| `editor/.../hover.ts:178` | `isOpaque(type)` bounds | yes |
| `lowering/values/members/holdings.ts` `holdingOf` | which member/`any` holds a value of type M | no (section 1.1) |
| `lowering/functions/fits/{index,parts}.ts` | does a fit change layout; conversion switch; part pairs | partial: `fitOf`, `partPairs`, `resultFitBetween`; `rebuiltWhole` kind tests local |
| `lowering/values/into-any.ts` | `sameType(from, to)` then by `from.kind` (`any`, `union`) | partial |
| `lowering/flow/operations.ts:135` | may the type hold none | no (kind test) |
| `lowering/flow/parts.ts:175`, `flow/places.ts:247`, `values/keyed-fields.ts:105` | key type is one string literal | no (`keyName` exists) |
| `lowering/tables/type-table/layouts.ts:208` | alias key equals type key | `typeKey` direct |
| `lowering/synthesized/boundary/encoder.ts:90`, `functions/fits/index.ts:385` | `baseOf` of a literal or of a union's first member (`asBase`, `baseOfAll`) | partial |

## 13. Other consumers noted in passing

- `rules/kinds/data-kinds.ts:265` `judgeNode`: a value "fitted where used is a value of the type it fits": `expected !== found && valueKindsOf(expected).length > 0 && fitOf(found, expected) !== undefined ? expected : undefined`.
- `rules/lifetimes/dispatch.ts`: see section 6.
- `desugaring/index.ts:108`: `fitOf(type, expected) !== undefined` to decide whether an operand's recorded type is the type or the error type.
- `constructs/expressions/call-arguments.ts:75-86`: `!scopes.holds(type) && type.kind !== 'error' && fitOf(type, known) === undefined` to report a literal argument's misfit "here".
- Dedup/identity via keys: `typeKeys.typeKey(x)` used directly as a map key at 14 sites outside types (`rules/lifetimes/*` ×3, `resolution/type-matches/*` ×2, `choosing/candidates.ts` ×2, `wiring/program/*` ×3, `surface/reach.ts`, `rules/parametricity/opaque-types.ts`, lowering tables/flow ×6): memo keys, not relations.
- `resolution/conformance/{declared-witness,witness-bindings}.ts`: `kind === 'literal' ? baseOf(type) : type` for "a slot's type not by reference" (widening a literal to its base, hand-coded twice with the same expression).
- `resolution/conformance/shortfalls.ts:199`, `meetings.ts:68`, `union-traits.ts:183`, `met-instantiations/*`: `sameType(fieldType, rule.type)` for struct-constraint conformance: field types must be identical (invariant), no subtype.

## 14. Counts

- `fitOf(` call sites outside `checker/types/`: 35 (18 as a boolean `!== undefined` / `=== undefined` probe on the same line), across `constructs` (14), `rules` (6), `resolution` (5), `wiring` (3), `desugaring`, `editor` (3), `lowering` (3).
- `holds(` (type order) outside `types/`: 3 (`common-type.ts`, `choice.ts` ×2 via `isMoreSpecific`, `conformance/trait-objects.ts` local).
- `isAssignable(` outside `types/`: 1 (`control.ts:46`).
- `sameType(` outside `checker/types/`: 47 (checker + lowering + editor).
- `baseOf(` outside `checker/types/`: ≥ 17 (conformance ×3, patterns ×3, lowering ×12, boundary).
- `isPrimitive(_, 'Never')` outside `checker/types/`: 11.
- Open-coded string-literal key test: 12 vs 10 `keyName` uses.
- Switches over `Fit.conversion.kind`: 5 (`forms.ts`, `lowering/functions/fits/index.ts`, `.../parts.ts`, `rules/lifetimes/dispatch.ts`, `wiring/body/facts/instantiation.ts`) plus 3 helper reads (`isExact`, `reshapes`, `fit/index.ts:222`).
- Places that filter `membersOf(union)` with their own predicate to choose a member: `memberAdmitted`, `membersOfType`, `literalMembers`, `kindMembers`, `variantOwners`, `leftOf`, `holdingOf`, `constraint-scope.ts:237`, `type-match-patterns.ts` `matchUnion`, `fit/index.ts` (types, other agent's scope).

## 15. Table: query by query

Columns: Consumers (where it is asked) | Implementation (what answers it) | Re-implemented (does a consumer compute the relation by hand instead of calling a shared one).

| Query (algebra term) | Consumers | Implementation | Re-implemented |
|---|---|---|---|
| Subtype / "fits" (found ⊑ expected, with conversion) | ~35 `fitOf` sites in constructs, rules, resolution, wiring, desugaring, editor, lowering | `fitOf`, `holds` | no for the relation; yes in that 18 sites use it as a boolean probe and `captured-sends.ts` builds a rewritten function type to probe a partial relation |
| Subtype without conversion ("agrees", exact) | `rules/agreement.ts` `agrees`, `control.ts:46`, `fit/index.ts` | `fitsExactly(fitOf(...))`, `isAssignable` | yes: two definitions (`isExact(fit)` filter vs `isAssignable`) |
| Strict "more specific" (⊏ pointwise over parameters) | `resolution/choosing/choice.ts` `isMoreSpecific`; `clashes.ts` through `choose` | `holds` both ways | no |
| Equivalence of types | 47 `sameType` sites; patterns `sameNames`, `namesOwn`, `asNamed`; conformance field types; lowering `holdings` | `sameType` (typeKey equality) | no, but used as set equality on unions (`givesKeysOf`, `membersOfType` rung a) |
| Join of branch/producer types | `rules/agreement.ts`, `closures/returns.ts`, `collections/*`, `open-agreement.ts`, `joining-literals.ts` | `commonType`, `orWidened`, `joinWidened`, `optionalOver` | no; but `pass-joins.ts` uses `unionOf` (a second join policy) and `??` (`checkNullish`) does its own two-step fit |
| Join of two union members' types in a reduced type match | `type-matches.ts` `#reduced` | `unionOf(reduced, rules)` | no (a third policy: plain union) |
| Union of or-pattern alternatives' selections | `walk/kinds/alternatives.ts` `partSelected`, `castSelected`, `leftOf` | `unionOf`, `unionOfNormalized` | yes: `leftOf` re-derives members still left |
| Meet / member selection (which members of U a pattern's name selects) | patterns (`members.ts`, `selections.ts`, `named-members.ts`), editor `pattern.ts`/`matched-type.ts` | `membersNamed`, `membersOfType`, `literalMembers`, `kindMembers`, `variantOwners` (`pattern-types.ts`) | yes: each cascade rung is hand-coded (`sameType`, `hasMember`, `baseOf`, `mayHold`); a cascade, not an intersection |
| Member choice for a value's type (which member takes type T) | `fit/index.ts` (types), `lowering/values/members/holdings.ts`, `tests.ts`, `index.ts` | three parallel implementations | yes (checker fit vs patterns vs lowering `holdingOf`) |
| Member choice for an expression form (which member a literal/lambda/name is built as) | `postponed.ts` `memberAdmitted`/`formAdmits`; `Admits` in `names.ts`, `variants.ts`, `lambdas.ts`, `named-functions.ts`, `empty-collections.ts`, `constraint-scope.ts:237` | `Admits` predicates + `takingUnfolded` | yes: partly re-asks `fitOf`, `kindAdmits`, `awaitedOf` |
| Difference (what remains of S after patterns) | `exhaustiveness/remaining.ts` `remainingType`, `members.ts` `leftOf`, `match.ts` | usefulness matrix probe per member | yes: two difference computations; empty result encoded as "return S" |
| Emptiness / coverage (is S covered; is a case useful) | `match.ts` `reportCoverage`, `remaining.ts` | `analyze` (Matrix over constructor signatures) | yes: a separate engine; own constructor enumeration, own keys, not related to fit/union members (literal vs base are unrelated constructors) |
| Disjointness: pattern vs part type (`is` false, case ruled out) | `match.ts` `cantMatch`; producers in `members.ts`, `selections.ts` `namesOtherType`, `downcasts.ts`, `comparisons.ts` | five local tests | yes: five ways (empty selection, entity-kind compare, `mayHold`, literal-set, `fitOf(none, T)`) |
| Disjointness of literal sets / decided `==` | `decided-conditions.ts` `checkEquality`; `comparisons.ts` ×2 | `decidedEquality` (`literalsOf`, `decidedEqual`, `mayBe`) | no (one home), but a partial algebra apart from `types/unions` |
| Decided condition combination (`not`/`and`/`or`) | `decided-conditions.ts` `decidedValue`/`decidedLogic` | local 3-valued logic | yes (own Kleene logic; correct but local) |
| Known / opaque / error / Never classification | `isKnown` (patterns, type-matches), `isOpaque` (type-matches, conformance, program), `stoppedOperation`, 11 `isPrimitive('Never')`, `expectsError` | shared predicates | partly: Never tests hand-written 11×, one editor check by `kind`/`name`; two different exported `isKnown`s |
| Overlap of two function signatures (clash) | `clashes.ts` | enumerate calls and `choose` | yes: overlap by search, not a type relation |
| Applicability of a candidate (arguments fit parameters) | `choosing/applicability.ts` `takenBy` | `Inference` system + `fitOf` | no |
| Reshapes (fits only by conversion) | `applicability.ts` `reshapesArguments`, `lowering/functions/fits/parts.ts` `changesLayout` | `fitOf` + `reshapes(fit)`, kind tests | yes: lowering re-asks `fitOf` and re-derives `rebuiltWhole` by kinds |
| Execute a recorded fit | `computation/forms.ts`, `lowering/functions/fits/index.ts` + `parts.ts`, `lifetimes/dispatch.ts`, `facts/instantiation.ts` | five `switch (conversion.kind)` | yes (five switches over one union; three re-ask `fitOf` for parts) |
| Substitution of a fit / pattern test after instantiation | `wiring/body/facts/instantiation.ts` `substitutedFit`, member test re-flatten, `narrowedFrom` dropped by `sameType` | patch after substitution | yes (layout patched after the fact; `{kind:'base'}` / `member === undefined` punning) |
| Reduction of a type `match` | `resolution/type-matches/type-matches.ts`, `type-match-patterns.ts` | own three-valued matcher with rollback (`tried`) | yes: own structural matcher, own union difference, `#structCaseOf` repeats `#memberReduced`'s loop |
| Reduction of keyof / mapped / field type | `field-passes.ts`, `indexing.ts`, `struct-comprehensions.ts`, `struct-fields.ts`, `places.ts` | `typeRules.keysOf/fieldType/mappedType`, `keyName`, `isKeyWithin` | partly: `keysOf(...).kind !== 'error'` as "is a struct" (2 sites, `isStructType` exists); 12 open-coded single-key tests (`keyName` exists); `givesKeysOf` set equality via `unionOf + sameType` |
| Expansion / endlessness | `rules/expansion/*` | graph over `parametersIn` | no (structural, not relational) |
| Widening (literal to base, mutable binding, optional inner) | `agreement.ts`, `variables.ts:192`, `common-type.ts`, `conformance/{declared-witness,witness-bindings}.ts` | `widened`, `baseOf`, `joinWidened` | yes: `kind === 'literal' ? baseOf(t) : t` hand-coded in 2 conformance files and `fit/index.ts:348` |
| Literal or base for a literal written in place | `expressions.ts` ×3, `operators.ts`, `literal-types.ts`; inside a scope `placeholders.ts` `freshLiteralOf` | `literalOrBase`; in a scope `Inference.matchLiteral` | two mechanisms for one question |
| Optional: may be none / present part / wrap | `optionals.ts` (`??`, `?.`), `deferred-calls.ts`, `agreement.ts`, `json-forms.ts`, `signature-help.ts`, lowering `optionals.ts`/`operations.ts` | `presentType`, `optionalInner`, `optionalOf`, `presentPart`, `optionalOver` | yes: `presentPart` vs `presentType` (two present-part definitions); lowering's `holdsNone` kind test; flow re-asks the wrap and the `?` fit |
| Expected-type projection (function, tuple, collection, nominal, enums) | ~25 sites in constructs/closures/resolution/wiring | `builtFrom`, `expectedFunction`, `expectedTuple`, `collectionTarget`, `enumsExpected`, `expectedNominal` | no for these; union expected types are handled apart (`memberAdmitted`) |
| `any` holding / downcast possibility | patterns (`downcastTargetOf`), `holdingMember` (conformance, lowering), editor | `traitObjects.mayHold`, `holdingMember`, `absorbs` | no (shared), but lowering `holdingOf` adds its own unions-of-`any` cascade |
| Language-service re-ask: found fits expected / function as value | editor `presenting.ts` | `fitOf` + local error/`Never` rules + local function-type build | yes |
| Language-service re-ask: literal members of a type | editor `expected.ts`, `literal-field.ts`, `string-text.ts` | local `membersOf` + literal test | yes |

## 16. Duplicated logic, summarized

1. Which union member takes a type: fit (checker), patterns (`membersOfType`/`literalMembers`), lowering (`holdingOf`, `branchOnMembers`, `remapped`, `outOfAny`), `Admits` filters. Four cascades with literal-to-base and `any` rungs in different orders.
2. Difference of unions: `remainingType` (matrix probe), `leftOf` (filter with fallback), `matchUnion` (`rest = given.filter(!fixed.some(sameType))`), and the same filter in `types/inference/relate.ts` and `equal.ts` (other agent's scope).
3. Executing a recorded `Fit`: five switches over `Fit.conversion.kind`.
4. Single string key: `keyName` vs 12 open-coded tests.
5. "A type with exactly one value / a literal type": `hasOneValue`, `isOneValue`, `isLiteralLike`, `literalsBase`, `isStringKeys`.
6. `Never` tests (11) and the editor's by-name check.
7. Present part of an optional: `presentType` vs `presentPart`; lowering's `holdsNone`.
8. Join policies: `commonType` (first holder), `unionOf` (passes, type matches, or-patterns), `agreedType` (expected-type first), `??` (inner then whole).
9. Disjointness of a pattern and a type: five tests.

## 17. Two ways of answering one question

- Is the type a struct: `isStructType` vs `keysOf(...).kind !== 'error'`.
- Is `None` possible: `presentType` vs kind checks in lowering vs `fitOf(noneType, T)` in `comparisons.ts`.
- Literal or base: `literalOrBase` vs `freshLiteralOf` placeholder bounds.
- Subtype w/o conversion: `isAssignable` vs `fitsExactly(fitOf(...))`.
- Does a function used as a value fit the expected type: `takesValue` (checker) vs `givenAsValue` (editor).
- Narrowing a binder: `leftOf`/`remainingType` (match) vs `partSelected` (alternatives); non-union known part uses entity kinds, union part uses member selection.
- Constructor set of a type: exhaustiveness `signatureOf`, `type-table` layouts, `json-forms` forms, `finiteness`.
- A fit is decided at check time (`fitOf`), recorded, then re-asked by flow (`closeChain`, `propagate`), lowering (`changesLayout`, `convertedValue`), computation (`fittedPart`), lifetimes (`anyConversionsBetween`), and patched after substitution (`substitutedFit`).

## 18. Punning, by value

- `Never`: bottom, no-value, ruled-out part, `keyof {}`, "no info" lambda result, "unknown literal set".
- `error` type: "reported already, compatible with anything", "not a struct" (`keysOf`), "no such field" (`fieldType`), "unreduced type match use" (carries `unreduced`).
- `undefined`: "not enumerable" (`Signature`), "reported" vs "none" (`candidates`), "ruled out vs no selection" (`selectionOf`: `undefined` takes the pattern as is, `'refused'` after report, a `never` selection for ruled out).
- `[]`: `typeMembers` default and a pattern selecting nothing are both empty.
- `into.member === undefined`: converts the whole union / no member; `{kind:'base'}` after collapse.
- `narrowedFrom`: union or `any`.
- `holds`: scope-open test, supertype test, finiteness reader.
- `isKnown`: two definitions in two modules.
- `fit === undefined`: "does not fit" and, in `reshapesArguments`, "a struct shape that will be built as the struct".
- `guarded`: a real `if` guard, a pattern the shape layer cannot express, an `any` downcast.

## 19. Not found

- A function that tests type disjointness, intersection, difference or emptiness: not found.
- A single "constructors of T" function: not found (`signatureOf` in shapes.ts is private to exhaustiveness).
- Narrowing of a variable by a condition: not found (`decided-conditions.ts` banner says nothing narrows).
- A lowering consumer that reads `Fit` parts without recomputing `fitOf`: not found.
- A shared "single key name of a type" used by lowering and editor: not found (`keyName` is used only by the checker).
- A test for "a union of literals is a subset of another union" outside `fit/index.ts` and `membersOfType` rung (b): not found.
- Probe rollback: three styles in use (`tried` in `type-match-patterns.ts`, `Inference` copy with `commitTo` in `returns.ts` `fitOfEach`, none in patterns where `ValuePart` is immutable).
