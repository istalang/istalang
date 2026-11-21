---
description: Reviews the type-consumers plan against the type-algebra checkpoint and language spec. Read before fixing the contracts or forking the implementation.
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-21
last_updated: 2026-11-21
tags: [review, plan, type-consumers]
---

# Plan review — type consumers

Reviewed the plan, phases and research against `6a51a055`. Operation-specific questions are a good fit for this compiler. Three contracts need revision before implementations can safely depend on them.

## Quality — must fix

1. **Interface segregation and DRY. B's field contract discards information its callers use.** `phases.md:44–65` reduces a field to a name, type and writable flag. Conformance calls `fieldOf` through a *specific constraint*. Expression checking and lowering use the resulting `FieldRead` to distinguish positional, named and trait-required reads, including getter witnesses. Lookup consumes the declaration on `FieldMember`. Also, `TypeRules.fieldType(of, key: Type)` accepts unions and unresolved keys, and `keysOf(of, without)` preserves excluded names in mapped types. A string lookup and a list of visible fields cannot implement these contracts. Reuse the existing field result and preserve the keyed operations. Keep single-name lookup lazy so a default can read one sibling without forcing every default. Otherwise clients will have to rediscover the same field independently. See `types/traits/known-fields.ts:27`, `surface/checked-field.ts:38`, `types/type/type-rules.ts:54` and `constructs/declarations/layout/index.ts:147`.

2. **Stable dependencies. Several proposed consumers sit below the proposed implementation.** `plan.md:48–53,81–87` puts queries above traits. Both `types/fitting` and `types/traits` would then import upward, and the checker surface can import only the model layers. Putting raw `tupleElements` behind that boundary also reaches into `types/type/function-types.ts`, where it builds function signatures and expands packs. Give each operation an owner reachable by its callers. Reuse the wired `TypeRules` seam for declaration-dependent questions and keep representation operations beside their constructors. In particular, `isOpaque(T)` and `awaitsInstantiation(T)` are true while `layoutDecided(T)` is true too. An open difference is outside the `isOpaque` type guard, and a tuple containing one can have undecided layout. Define the questions these callers ask before setting a quota of one or two predicates. The current import rules and examples are in `.dependency-cruiser.mjs:136`, `types/type/computed-types.ts:127`, `types/parts/type-parts.ts:176` and `types/fitting/as-is.ts:67`.

3. **Single source of truth. C's cache key omits inputs that change coverage.** `phases.md:78–85` memoizes by subject type. Two matches on that type may leave different values. Even building the current excluded array shape uses a length threshold derived from the patterns in *this* match. Constructor discovery also reads program declarations. Specify exactly which type-only facts the checker caches, using its dependency-tracked algebra entries. Leave guards, written cases, array-length partitioning and witness selection with the match that owns them. Pin the result for two matches on the same array of tuple differences with different pattern lengths, in both checking orders. Check that changing a referenced declaration gives the same result as a fresh checker. The existing seams are `exhaustiveness/exhaustiveness.ts:148`, `exhaustiveness/outside-values.ts:54` and `types/algebra/questions.ts:43`. A type-key cache of a match-specific result can silently suppress a missing case.

4. **Cohesion by feature. Bug 3 crosses the B/C fork.** `plan.md:24–29` declares the partitions independent. B owns downcast completion, but its value-query interface has no pattern-selection operation. The editor's `mayRefer` already calls `membersNamed` and `downcastTargetOf`; C changes this same selection boundary. Move bug 3 and its editor test to C, or freeze a shared checker operation before the fork with its inputs, outcomes and owner. Use a stub for a parallel consumer and route signature changes through the lead. B's fields, items and keys can then proceed independently of C. See `src/editor/language-service/completion/places/patterns/pattern.ts:175` and `constructs/patterns/walk/selections.ts:63`. Otherwise the editor may continue to offer the very member a difference excluded.

## Correctness

1. **Preserve the language contract.** `phases.md:56–59` grants a union a member wherever every arm has it. §4.2 forbids direct access to a member's field on a union. At the checkpoint, two nominal structs `A` and `B`, each with `a: Int`, give **5013** for `fn read(x: A | B) -> Int: x.a`. Preserve that diagnostic and the corresponding completion result. For bug 1, state the struct bound on `T`, the expected key/type, and the result for an unconstrained `T`. §5.2 also distinguishes stored keys from a getter that satisfies a trait field. Enumerating readable names as keys would change both rules.

2. **Make the answer policy falsifiable.** `phases.md:21–34` says a budget answer never holds under the plain policy and also says `mayHold` then equals `!isNo`. At the checkpoint `!isNo(budgetAnswer)` is true and `!rulesOut(budgetAnswer, {})` is false. Publish a truth table for yes, no, pending and budget under ordinary checking and the diagnostic retry. Assign the affected sites against that table, including the optional operator and lowering's null constant. Preserve the deferred result at `resolution/type-matches/type-matches.ts:350`, where a pending earlier case must wait before any later case can win. Verify that settling it chooses the right case and that an exhausted required choice still reports 5381.

3. **Keep call resolution's search scope.** A directly constrained receiver supplies its own requirements. Free-call resolution also searches holders *nested inside* argument types and deduplicates them across the argument list. Define which question `requirementsOf(checker, type)` answers in `phases.md:51`. Keep holder discovery with call resolution, let it reuse the direct requirement lookup, and preserve witness origins and candidate uniqueness. See `resolution/choosing/candidates.ts:330,420`.

## Phase and merge acceptance

- Separate structural moves from behavior fixes within A and B. B and C need A's settled answer contract. The inference repair in `relate.ts` and `equal.ts` can proceed alongside them once that contract lands. For A, I checked `fn first<T>(x: T & Int, y: T) -> T: y` with `first(1, 2)` returning `Int`. It reports 5001, while `first<Int>(1, 2)` checks. The analogous `T - None` example already checks. Name distinct tests for relation and invariant equality, and reject an incompatible later argument after settling. Preservation rows, including read-only writes, should start green.
- Give B's completion rows expected inclusions **and exclusions**. For bug 3, name a visible type that meets the trait and must be offered, and require the excluded `Int` to be absent. Observe bug 4 on the type of the flow IR read. Give C an exact missing witness and distinguish a case ruled out by the subject from a duplicate made unreachable by an earlier case. These outcomes have separate fields in `Analysis`.
- Keep the phase reviews and the post-integration check. Assign end-to-end QA to the lead and name each observation point. A running program cannot observe an editor completion list. B's implementer needs the affected editor tests directly because `npm test` skips them. Fix the merge base at `6a51a055`, define the production line-count scope, and specify the timing command, corpus and statistic before comparing against 10%. The existing profile's `corpus` workload reads `test/corpus`; the repo also has `test/golden`.

## Architecture and debt

The architecture document describes the checkpoint accurately at the relevant seams. Update its checker layers, public surface and cache ownership alongside the implementation and dependency rules. All findings above affect this plan's design or acceptance. No separate tracker debt identified.

The underlying issue is treating helpers that inspect the same type kinds as answers to the same question. A readable field, a stored key, a lowering instruction and a pattern's remaining values each have different inputs. Keeping those distinctions explicit allows the compiler to share the expensive reasoning once. Validate the examples and resolve the intended contracts independently before adopting the review.

**Verdict — rework**

## Round 2

Reviewed `6ae5c7b6`. A1's truth table now preserves all four old readings, including the diagnostic retry and the deferred type-match result. A2 has separate relation and invariant-equality rows. B preserves union diagnostic 5013, keyed reads, key exclusions, lazy named lookup and the search for nested requirement holders. C owns downcast completion and keeps the matrix, witnesses and match-specific array lengths in patterns. The lead owns integrated QA, with a fixed baseline, a documented timing method and separate editor and flow observations.

### Quality — must fix

1. **Make the coverage contract express a partial constructor.** `phases.md:129–138` promises the constructors of `part` taken *wholly*. For `(Bool, Bool) - (true, true)` there is one pair constructor. The exclusion takes just one pair. Returning no constructors loses an existing 5422, while returning the pair constructor excludes all four values. Returning `(true,true)` as a type could work, but then the contract describes a partial projection and must say who interprets its child positions. Today that work happens in `outside-values.ts:123–131`. Give the existing 5422 case and an adjacent allowed pair as examples of the exact result C will map. Keep the shape recursion with patterns if the algebra only supplies containment and overlap. Specify both `part` and `minus` in the entry key. An incremental declaration edit compared with a fresh checker would exercise the remaining cache risk.

   The pattern-side contract also needs an observable distinction between an explicit guard and an unguarded downcast. Both currently enter the matrix as guarded (`constructs/expressions/control/match.ts:58–64`). Define how a second identical downcast is detected while the explicit guard still leaves it reachable. Merely renaming the existing `Matched { shape, surely, part }` leaves both rules in place.

2. **Keep the dependency direction explicit.** The blanket layer above traits is gone, but `phases.md:81–87` still tells `surface/checked-field.ts` to read a fold in `types/traits/known-fields.ts`. Dependency-cruiser forbids that import, and the latter module already imports field-read builders from the former. Keep `FieldRead` on the surface and put the lookup behind a checker operation, or move the builder with its callers so dependencies point one way. Preserve the reason for a refused write as well as permission to write. Diagnostic 5153 takes `'meet' | 'difference'`; a bare `writable: false` makes the reporting site inspect the type again. See `.dependency-cruiser.mjs:351` and `diagnostics/generics.ts:283`.

3. **Scope the architecture test to the operations it protects.** B's allow-list at `phases.md:102–106` would fail on C's current `outside-values.ts:61`, fitting's `fit/index.ts:250`, and lowering's concrete pack access in `lowering/calls/packs.ts:22`. B cannot pass its own verify independently of C, and fitting and concrete lowering are explicitly outside its migration. A syntax scan also misses the `meet:` and `difference:` table entries that motivated the change. Limit the check to migrated value consumers and the exact imports or discriminants they should use. For C's array signature, name the existing `outerLayoutOf` entry if that is all it needs. Calling B's new `decomposed` directly would both introduce a wave-two dependency and violate B's allow-list.

   Check what the decomposition actually hides. Its `constrained` arm still returns an unrestricted `Type`, while `known-constraints.ts:66` needs different evidence for an `any`, a parameter and an associated field. Reuse the existing operation where it already answers the question. If a new view earns its place, give its arms the narrowed input types the fold can consume directly.

### Correctness and acceptance

| Row | Evidence at this checkpoint | Revision |
|---|---|---|
| B, generic keys (`phases.md:109`) | §8.1 permits extra fields. With `struct AB { a: Int, b: String }`, `fn key() -> keyof(AB - None): "b"` checks. `struct-keys.ts:98–100` retains the unnamed remainder for a constrained parameter. | Require `"a"` to be a member of `keyof(T - None)` and its field to be `Int`. Also instantiate with `AB` and retain `"b"`. Equating the generic key set with `"a"` loses a legal key. |
| C, remaining binder (`phases.md:147`) | §11.3 explicitly says a pattern testing an item surely matches nothing for binder narrowing. After `case (false, _)`, assigning `v` to `(true, false)` produced 5001 with the original difference. Exhaustiveness can already cover the remaining pair. | Preserve that distinction as an example of the two projections of a take. Stronger binder narrowing needs a language decision and a spec change. |
| B, flow type (`phases.md:115`) | I inspected the flow IR. Direct `t.0` already produces `Int` for both the tuple difference and `type List = (Int, List?)`. It uses `temporaryOf(node)` in `rules/flow/build/expressions.ts:130`. In `const (a, b) = t` on the difference, both generated reads have an undefined type. | Use destructuring for the red regression and assert that both reads produce `Int`. Direct projections can stay as green controls. |
| C, recursive array (`phases.md:145`) | The proposed `Rose` match already checks. With only `case []`, the checker reports 5400 and the missing witness `[_, ..._]`. Repeating `[]` reports 5401. | Keep these as preservation rows. The generic `(None, 0)` exclusion and duplicate unguarded `Int` downcast do reproduce missing warnings. For the duplicate, pin 5401 and verify that a guarded first case leaves the second reachable. |

A1 also requires existing tests to pass *unedited*, but `types/algebra/laws.test.ts:12` imports the deleted `isYes`. Permit mechanical import/call renames while preserving assertions. Run the four-answer table directly against both functions. In B, distinguish optional-operator eligibility from subtracting `None`: `unwrapped(Int)` is undefined while `presentPart(Int)` is `Int`. State their observable return contracts before combining their implementation (`phases.md:93`).

**Architecture and debt.** The existing checker layering and §11.3 explain the remaining constraints. No separate tracker debt identified. The common cause is treating a guaranteed subset as the complete answer: the known fields of a generic struct, the portion of a tuple a pattern excludes, and what the checker can promise a binder. The plan can retain its phase split once those contracts are explicit. Validate these examples independently when choosing the revisions.

**Verdict — rework**

## Round 3

Reviewed `d7044eea`. The phase split can proceed. Round 2's main objections are resolved. C now represents partial tuple exclusions, keys each cached algebra answer by both operands, and tests incremental checking against a fresh checker. B keeps the surface dependency pointing downward, preserves 5153's reason and generic key remainders, and tests destructuring at the IR read that loses its type. The boundary test covers the migrated consumers. The §11.3 binder and recursive-array examples are preservation rows, and A1 can update test imports and exercise its truth table directly.

### Quality — changes before C

1. **Preserve composition of pattern results.** The three `Take` variants at `phases.md:163–171` work as leaf results. A whole alternative can carry both a representable type and coverage no type expresses. I checked `enum E { A, B }` with subject `Int | E` and first case `0 | A`. A later `case A` gets 5401. The fallback binder has type `(Int - 0) | E`. Returning `shaped` for the whole alternative loses the subtraction of zero. Returning `typed(0)` loses coverage of `A`. The existing walk combines each alternative's results at `constructs/patterns/walk/index.ts:416–427`. Specify that alternatives retain their child takes and that each projection combines those children. A downcast with a tested field needs the same care. On `any(Shows)` with conforming struct `P`, I checked that `case P{x == 0}`, `case P{x == 1}` and `case P` are all reachable in order. Duplicate detection on the downcast type alone would mark reachable cases as dead. These two examples are preservation tests for C's new duplicate warning.

2. **Define what an open-part projection returns.** The tuple example at `phases.md:153–157` is precise. Its first child in C's generic example instead asks `constructorsTaken(T, None, rules)`. An unconstrained `T` has an open signature, so “members of part taken wholly” does not describe the result. Specify how the operation returns the `None` test relative to values of `T`, and how the pattern side gives the excluded row and `case (none, 0)` the same key. Currently `valueShape` gives `none` a member shape only for an optional. This contract detail is what lets the proposed 5422 row work without duplicating the rule in the pattern walker. See `walk/kinds/comparisons.ts`, `valueShape`.

### Correctness — local clarifications

- **B's write permission.** The `write` result at `phases.md:89` accounts for 5153. A trait-required field has a third outcome. I checked that writing `x.a` through `&any(Has)` and through `&T` under `T is Has` both report 5152 when `Has` requires `a: Int`. The named struct-constraint analogue checks. Either derive this refusal from the existing required `FieldRead`, or name `write` as the narrower meet/difference restriction and leave the separate place check explicit. Also use the model's `TypeParameterType | VariableType` at `phases.md:73`. `TypeParameter` is a syntax declaration and omits the bounds carried by the checked type.
- **C's budget reading.** Specify the policy meant by “one budget reading” at `phases.md:174`. A1 preserves `reading(rules)` in `remainingOf` and `'fails'` in `constructorsOf` and the old `typeShape`. They agree in ordinary checking. State whether diagnostic retry can reach C's cached operation and keep its result independent of the retry policy, or account for that input.

The remaining changes fit within B and C. The documented layers and the merge verification can stand. No tracker debt filed. Validate the examples independently when fixing the phase contracts.

**Verdict — approve with changes**

## Round 4

Reviewed `a64df5a4`. Wave 1 can start. A1 now records the current and intended budget reading at each site and preserves behavior during the rename. B accounts for 5152 on a trait-required field. C resolves round 3's findings on alternatives, tested downcasts, `None` on an open part and the coverage budget. The retry research supports the fixed `'fails'` reading. The remaining changes belong before the wave 2 fork.

### Quality — must fix

1. **DRY and cohesion. Share the guaranteed parts at the point where their meaning is the same.** At `phases.md:70–83`, applying `outerLayoutOf` to every part still cannot deliver the promised inputs to tables that omit `meet` and `difference`. I checked the legal parameter type `T & ((Int, Int) - (0, 0))`. It normalizes to `((Int, Int) & T) - (0, 0)`. Its one guaranteed part is a **meet** even after `outerLayoutOf`. Its JSON form is `difference`; the left side's form is `tuple`. The holdings walk also visits the immediate held type itself, so flattening every part recursively would change what its visitor sees. Keep the one-step rule in `guaranteedTypesOf`. Let layout queries descend to the parts they need, keep JSON's explicit difference form, and retain immediate parts in `heldPartsOf`. This avoids each caller having to reconstruct information the shared operation discarded. The research already distinguishes these consumers in §4.

2. **One representation per meaning. Preserve the path from a union member to a value inside it.** At `phases.md:154–187,218–219`, the typed row uses the same projection as an exclusion. For subject `Bool | String` and take `true`, neither union member is wholly taken, yet the algebra's intersection is `true`. The matrix expects the `Bool` member with a `true` child. An empty projection loses the value and a top-level `true` has the wrong key. Today `true`, `false`, `String` in sequence are exhaustive, and a repeated `true` gets 5401. Keep both controls. Specify where the existing member selection supplies that outer constructor and where the projection handles its child. Scope the oracle law to the inputs the projection represents, or give it a way to express the nested selection it promises.

3. **Stable dependencies. Land the shared field signature with its callers.** B narrows `checker.fieldsOf` at `phases.md:112–119`, but C owns three callers that pass a plain `Type`, including `exhaustiveness/shapes.ts:252` and the editor's `patterns/matched-type.ts:81`. The new research identifies all three under “Probes that need a guard.” B alone cannot typecheck with the signature as written. Assign the necessary caller edits and signature to one landing, or keep the existing probe signature across the fork. B and C can otherwise run in parallel.

### Correctness — acceptance rows

- **Optional layout.** At `phases.md:108–110`, keep the layout check in `unwrapped` when reusing `mayBeNone`. On an unconstrained `T`, I measured `mayBeNone(T) = yes` and `unwrapped(T) = undefined`. The source program `fn f<T>(x: T) -> T: x ?? x` gets 5406. Preserve this diagnostic alongside a working `T?` case. The set answer alone would admit an operator the generic body cannot apply.
- **Normalization.** Restrict B's difference law at `phases.md:141–143` to a result that retains its difference form. With `A = (Int, Int) | String` and `P = String`, I checked that `A` has no tuple items and `A - P` has two `Int` items. Keep this as the complementary control for a subtraction that exposes a more precise layout.

### Architecture and debt

The current layer boundaries support these changes. The remaining issue is which consumers need the original type, its layout, or a constructor relative to its parent. Those distinctions belong in the wave 2 contracts. All findings are in scope for this plan, so no debt was filed. Recheck the examples independently and use that evidence to choose the contracts.

**Verdict — approve with changes**
