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
