---
description: Q247 raw evidence — the inference bound store and its probes, where and how a collection literal's destination bound is refused, existing refused/conflict notes, the whole destine/destined side channel and who else wants a member's destination. Read before designing the refused-bounds fix.
status: active
last_updated: 2026-12-16
---
# Q247 research: refused destination bounds

Evidence only, no design. Paths are under `src/compiler/checker/` unless absolute. Line numbers are at `61e4e578b`.

## 0. Headlines

- The destination's upper bound is **never stored**: `BoundStore.add` refuses it in `#compatible` before `#put`, so nothing is rolled back for it. What a probe rolls back is the other bounds made beside it. The only trace of the refusal, `MatchNotes.#failing.conflict`, is transient. `made` turns it into a conflict only when the whole match fails, and here the match succeeds.
- The match succeeds because the outer *exact* relation of `Array<T'>` into `Array<any(C<E>)>` relates its element through `partsRelation.fits` → `constrain`, which allows conversions. The element `T'` then enters `any(C<E>)` through `relatedThroughProposed` → `throughOne`, which answers `pending` because several proposals relate. `held(pending)` counts that as holding (`waits += 1`).
- Refusals also happen in trials that aren't the destination. In the field trace, `T@9 equal Stat → REFUSED` comes from `relatedThroughProposed`'s per-proposal `relating.equal`. A kept "refused" record must tell the destination's refusal (role `upper`, source `match`, from the consumer's match) from trial refusals.
- Completion order is why the destination is pushed and not pulled. Scope members complete in join order (`ConstraintScope.settle`, constraint-scope.ts:190–200), and a literal argument joins before its call. So the call's own refit of arguments (`fitArguments`, argument-fit.ts:69) runs after the literal has already agreed its items.
- **The channel reaches one level only.** A literal nested in a literal, or in an `if`, gets no destination. The result is 5301 at `Bad` *and* a false 5301 at the valid `Respond<Did>` (§5, repro g).
- **Same gap, no channel, in branch agreement.** `takeC(if c: Stat{…} else: Bad{…}, Did.Done)` gives 5005 "Every branch must agree…", not a misfit at `Bad`. The branch placeholder's upper bound is refused in the same way (§5, repro f). open-agreement.ts uses the same "taken only if `expectationIn`" rule without the fallback, which is a double standard.

## 1. The bound store, probes and commits

### Bounds on variables

- `types/inference/variable-bounds.ts`
  - `BoundSource = 'expected' | 'own' | 'entry' | 'related' | 'match'` (l.22); `strengths = ['advice','condition','requirement']` (l.29); `sourceStrengths` maps expected→advice, own/entry/related→condition, match→requirement (l.35–41).
  - `Bound extends BoundRole, TypedProducer { site?, chosen? }`, with `BoundRole { source, by: CallVariables | undefined }` (l.49, l.93). `LowerBound` adds `fresh`, `isAnonymousStruct`, `isApart?`, `joined?` (l.73–90).
  - `VariableBounds { equal, lower[], upper[] }` (l.112). `BoundUse` = `{role:'lower', bound: LowerBound} | {role:'upper'|'equal', bound}` (l.119).
  - `fromConsumer(bound, call)`: true for advice, or for `bound.by !== call` (l.68). This is how settling's rule 2 knows a bound came from what consumes the construct.
  - `joining(lower)` leaves out `isApart` lower bounds (l.219). They are never checked against uppers or equalities, which matters below.
- `types/inference/system/bounding/bounds/index.ts` (`BoundStore`)
  - State: `#bounds`, `#related`, `#admitting`, `#undo: (() => void)[]`, `#revision`, `#depth` (l.104–116).
  - `add(parameter, use)` (l.263): occurs check → dedupe → `checked = atLeast(bounds, strengthOf(bound))` (advice is checked against all bounds, a requirement against requirements only) → an equality is `#equate`d → `#admits` → `#compatible` (skipped for an apart lower) → `#put` → `#advised` → `#propagate`. **Each refusal returns `false` before `#put`, so it leaves nothing.**
  - `#compatible` (l.314): an upper must take every `joining(checked.lower)` and the equality, through `#agree` → `rules.fits` (closed types) or `rules.constrain` (open, nested atomic).
  - `#put` logs `before` on the undo log (l.430). `logged(undo)` pushes and bumps the revision (l.446). `mark()` = undo length (l.160). `rollback(mark)` pops and runs (l.165).
  - `adopt(other)`: `copyInto` of bounds, related and admitting, **not logged** (l.126). `admit(...)` is **not logged** either (l.134). `handTo(into, …)` re-adds through `into.add` (l.229).
- `system/bounding/binding.ts` (`VariableBinding`): `lower` (l.60), `upper` (l.98), `between` (l.119), `equal` (l.129) build a `Bound` from the current `Matching` (`#bound`, l.164) and call `#add` → `store.add`. `#added(variable, added, use)` (l.174):
  ```ts
  if (use?.bound.site !== undefined && notesConflictingUses && isHeldOpen(variable)) {
    notes.refused(variable, use);
    return true;        // a local's refused use: noted, the match goes on
  }
  notes.disagreed(variable);   // transient: MatchNotes.#failing
  return false;
  ```
- `types/inference/matching.ts`: `Matching` = `{source:'match', isReceiver} | {source:'expected'|'related'}` plus `by`, `written`, `numeric`, `site`. `expectedMatch` is advice (l.62).

### Speculation API

- `system/index.ts` (`ConstraintSystem`)
  - `#probe(run, commit = () => false)` (l.383): marks the store, runs, and rolls back unless `commit(result)`.
  - `#atomic(probe)` = `#probe(probe, held => held)` (l.398): keeps on success.
  - `#constrain(found, expected, numeric)` = `#atomic(() => matchConversion(...) !== undefined)` (l.403). **The `Fit` is dropped**, so how the value converted (kind `parts`/`any`) never reaches the system.
  - `ops.trial = #probe` (always rolls back), `ops.atomic = #atomic` (l.119–120).
  - `match(declared, given, matching)` = `#as(matching, () => notes.made(() => #constrain(given, declared)))` (l.185).
  - `matchExactly` (l.200), `collectEqualities(read, accepted)` = `#probe(..., accepted)` (l.207). Candidates keep their bounds only if accepted.
  - `yields(result, expected)` (l.226): the expected type is advice, `#as(expectedMatch, () => #atomic(() => #constrain(result, expected)))`. Where it disagrees, nothing is bound.
  - `adopt(other)` (l.376) and `handBack(base, open)` (l.320) move bounds across systems.
- `system/rules.ts` `conversionRulesOf` (l.65): `exact: (e, f) => atomic(() => held(relatedAsIs(e, f, relating)))` (l.95), `same`, `attempt: atomic`, `trial`, `holds: held`, `entersAny: atomic(held(convertsIntoAny))`. `boundRulesOf` (l.107): the store's `constrain`/`equate` run under `relatingMatch(role)` with `atomic`.
- `system/bounding/notes.ts` (`MatchNotes`): every note goes through `#log` = `store.logged` (B124), so it rolls back with bounds, except `#failing`, which is reset per `made` and never logged. `made(match)` (l.92) turns `#failing.conflict` / `.several` into notes **only if `!matched`**.

### Who commits

- Per match: the outermost `#atomic` in `#constrain` keeps on success. The undo stack is one stack, so an inner "kept" probe is undone if an outer one rolls back.
- Per call: `takenBy` (resolution/choosing/binding/applicability.ts:113) builds a candidate `Inference` with `copying: at.scope`. `new ConstraintSystem(..., {copying})` → `adopt` copy. `collectEqualities` keeps the candidate's bounds when it's accepted. Losers' systems are just dropped (isolation by copy, not rollback).
- Into the scope: `ConstraintScope.join`/`commit` (wiring/body/scopes/constraint-scope.ts:110–128) → `Inference.commitTo(root)` (infer.ts:96) → `scope.#system.adopt(this.#system)`.
- Open locals: `handBack` (Rule 3).
- Other state outside the undo log: `VariableTable` (`add`, `give`, `holdOpen`, `adopt`; system/variable-table.ts, its revision only grows), `BoundStore.admit`, `Solution` (`solve`).

## 2. The exact-conversion probe, traced

Method: temporary logging in `BoundStore.add`, `ConstraintSystem.#probe` and `joining-literals.ts`, run as `node --import scripts/ista-text-hook.ts src/cli/main.ts check x.ista` from a folder outside the repo. It was reverted afterwards (`git status` is clean apart from docs/work/refused-bounds/). Each `@n` is one variable's identity.

### Field case (`missing()` in test/conformance/08-generics-and-traits/01-generics/invalid-every-instantiation-witnesses.ista)

`Card{title, children: [Stat{…}, Bad{…}, Respond{…, value: Did.Cancel}]}`, `children: Array<any(Component<E>)>`.

Before (the literal's items match `Array`'s `T@9`, joining-literals.ts:199–209):
```
ADD T@9 lower Stat -> ok
ADD T@9 lower Bad -> ok
ADD T@9 lower Respond<E> -> ok        # not apart: Respond<E> holds a scope variable (agreeOnNone)
```
During: `checkFieldValue` (constructs/expressions/structs/literal-fields/items.ts:151–163) checks the array with `expected = inference.open(field.type)` (this is the `expected` that `joinedCollection` keeps as `destination`). It then calls `inference.matchArgument(field.type, Array<T@9>)`. Stack at the refusal, innermost first:
```
BoundStore.add -> VariableBinding.#add -> VariableBinding.upper -> rules.bindUpper
 -> relate.ts boundVariables -> relatedAtVariables -> relatedAsIs
 -> rules.exact = atomic(held(relatedAsIs))                      # inner exact: T@9 vs any(Component<E>)
 -> fit/index.ts ownConversion(l.271) -> matched -> matchConversion
 -> system #constrain = atomic(matchConversion) -> rules.constrain
 -> relate.ts partsRelation.fits (l.336) -> parts.ts pairsFit -> fitsByParts (l.38)
 -> relate.ts relatedByParts -> relatedAsIs
 -> rules.exact = atomic(...)                                    # outer exact: Array<T@9> vs Array<any(...)>
 -> ownConversion -> matched -> matchConversion -> #constrain -> notes.made
 -> ConstraintSystem.match -> Inference.matchArgument -> checkFieldValue
```
```
        ADD T@9 upper any(Component<E>) src=match -> REFUSED     # #compatible: lower Bad doesn't fit
            ADD T@9 equal Stat -> ok          # relatedThroughProposed trials (throughOne), rolled back
          ADD T@9 equal Stat -> ok
            ADD T@9 equal Respond<E> -> ok
            ADD T@9 equal Card<E> -> ok
            ADD T@9 equal Stat -> REFUSED     # a trial refusal, not the destination
        ADD E@5 equal E -> ok
```
After the inner `exact` fails, `ownConversion` → `convertedInto` → `ownConvertedInto` → `rules.entersAny` (conversion.ts:115) → `convertsIntoAny` → `relatedThroughProposed` (relate.ts:370) → `throughOne` (l.228). Several proposals relate, so the answer is `pendingAnswer` and `held` takes it (waits+1). The element "converts", the outer parts relation holds, and the match succeeds. Nothing names the destination now: the `upper` was never stored and `#failing.conflict = T@9` is discarded by `made` (match held).

At completion:
```
COMPLETE T@9 settled=Stat destination=Array<any(Component<E>)> destined=any(Component<Did>)
         lower=Stat,Bad,Respond<E> upper= equal=undefined
```
`settled=Stat` comes from agreement defaulting. `expectationIn(T@9)` is undefined (no upper/equal). `holdsEach(Stat, items)` is false, so `taken = destined`. `agreedElement` gets `any(Component<Did>)` → `agreeOn` → `settleAgreement` → `settleProduced` → `fitProduced` → 5101 at `Bad`.

### Generic-call case (`called()`): `panel("Leave", [Stat, Bad, Respond])`

The same refusal, reached through `chooseCall` → `choiceOf` → `choose` → `chosenAmong` → `applicationOf` → `takenBy` → `Inference.collectEqualities` → `judgedArguments` → `judgedArgument` → `matchArgumentType` → `Inference.matchArgument` → … (identical inner stack). Then `DESTINED Array<any(Component<E>)>` (pushed by `destineArguments` after the choice), and `COMPLETE` as above.

### `Array<Int>`-style / apart case: the bound is *kept*

`fn takes<T>(xs: Array<Good>, t: T)`, `takes([Good{a:1}, Bad{b:2}], 1)`: Good and Bad have no join and hold no scope variable, so `agreeOnNone` → `matchApart` → `isApart` lower bounds, which `#compatible` skips. Trace: `ADD T upper Good src=match -> ok`, `COMPLETE … upper=Good:match`, 5001 at `Bad`. Likewise `takeA([Stat, Bad], Did.Done)`: `upper=any(Component<E>):match`, `settled=any(Component<Did>)`. **So whether the destination reaches inference depends on whether the items are apart.** The apart mechanism is already "a lower bound that doesn't refuse the upper".

Side note: `tk([1, "a", id(2)], 1)` with `fn tk<T>(xs: Array<Int>, t: T)` gives 5380 (the call can't be chosen while an argument is still inferred) plus 5301. No choice is made, so there is no destination. This is a separate issue (cf. B106).

## 3. Existing "refused"/"conflict" notions

| Note | Where | Logged? | Readers |
| --- | --- | --- | --- |
| `#failing.conflict/several` | notes.ts:22,106,111 | no, transient per `made` | `made` only |
| `conflicts` (Set) | notes.ts:42,116 | yes | `Inference.conflicts` (infer.ts:379) → `completeInference` treats it as open → **5100** (complete.ts:66); `judgedArgument` per argument → `{kind:'conflict'}` inapplicability (applicability.ts:303–309) → explanations.ts:66 |
| `refusedUses` (Map var→BoundUse[]) | notes.ts:51,79 | yes | `ConstraintSystem.solve` excludes such variables (index.ts:289); `reading.refusedOf` → `usesOf` (system/uses.ts:17); Rule 3 reports, `conflictingUses` (wiring/body/scopes/conflicting-uses.ts), 5310 |
| `severalMembers` | notes.ts:47,131 | yes | applicability.ts:304,311 → `severalMembers` inapplicability |
| `metError` / `metNever` | notes.ts:121,126 | yes | `fallbackOf` → settling rule 6; `expectationOf` returns the error type (system-reading.ts:199) |
| `waits` | notes.ts:60,68 | yes | `judgedArgument` 'waits' vs 'fits' |
| `upperChoices` (settling rule 4) | system/solution.ts, settle.ts:123 | n/a (solve) | literal-settled-on-bound.ts:48 (hint) |

- `refusedUses` is the only kept refused bound. It survives because `#added` returns **true**, so the match goes on as if the bound held and no outer probe rolls it back. It is gated on `notesConflictingUses && isHeldOpen(variable) && bound.site` (binding.ts:182). Only open-locals' root (open-locals.ts:89) and `chooseCall`'s retry (applied-call.ts:235) set `notesConflictingUses`.
- Not found: any record of a refused bound that doesn't change the match's outcome, or a "DISAGREE" marker. `VariableBinding` has no `upper` record beyond the store.
- Reading paths today: 5100 comes from `conflicts`/unsettled through `completeInference`. 5301 is `agreeOn` → `itemTypes` (diagnostics/collections.ts:18) when no expected item is given. 5101/5001 come from `settleProduced` → `fitProduced` when an expected item is given, i.e. the destination. Settling (settle.ts banner, rules 1–6) never reads refused notes; a stored contradictory `match`-strength upper would make rules 3/4 fail (requirements aren't set aside), so a kept refusal can't be an ordinary bound.

## 4. The side channel, complete inventory

| File | Symbol / lines | What it does | Lost if the channel goes |
| --- | --- | --- | --- |
| contexts/body/scopes.ts | `ScopeMember.destined?` (l.32–36); `Scopes.destine` (l.126–130) | contract hooks | two contract members; only joining-literals implements `destined` |
| wiring/body/scopes/constraint-scope.ts | `#memberAt: Map<Expression, ScopeMember>` (l.74–75), filled in `join` (l.125–127); `destine` (l.131–134) | node → member lookup, `unparenthesized(node)` | the whole `#memberAt` map (its only reader is `destine`) |
| wiring/body/scopes/body-scopes.ts | `destine` (l.237–239) | forwards to `#current` | 3 lines; `#bound` already keeps `node` for `record` (l.279–291) |
| resolution/applying/applied-call.ts | `chooseCall` doc (l.120–124), call (l.175), `destineArguments` (l.178–195) | after a choice, `scopes.destine(arg.node, application.inference.open(slot.type))` | the function; `chooseCall` keeps `inference.expect(...)` |
| constructs/expressions/collections/joining-literals.ts | banner (l.9–16); `JoiningCollection.expected` (l.86–91); `checkArray/checkMap` pass `expected` (l.69–84); `let destination = expected` (l.212); `destined:` (l.218–220); `destinedArguments(checker, destination, inference)` (l.232, fn l.251–267, `mentionsError` guard from dd421f244); `taken` (l.233–240) | the closure state and the push target; reads the destination at `complete` | `expected` plumbing, the closure, `destinedArguments`. **`taken`'s fallback must be fed from inference instead** |
| constructs/expressions/structs/literal-fields/items.ts | `checkFieldValue` (l.140–167) | passes `inference.open(field.type)` as `expected`, which is the field-case "destination" | nothing (it still checks the value with it); only joining-literals' retention of it goes |
| docs | docs/reuse/calls-and-resolution.md:35 (`Scopes.destine`, `ScopeMember.destined`); docs/work/done/tree-inference/design.md § The misfit diagnostic; reports/p1.md; spec §8.1 sentence "An item of a collection literal that fits not the item type its literal goes into, a field's or a chosen call's parameter's, is the error at that item" (docs/spec/08-generics-and-traits/01-generics.md:13) | | the reuse line must change in the same commit |
| tests | test/conformance/08-generics-and-traits/01-generics/invalid-every-instantiation-witnesses.ista (`missing`, `called`, `calledThroughStruct`, `mapped`, `wrongInstantiation`, `uninferred`), every-instantiation-witnesses.test.ista | guard the behaviour | none, they must stay green |

How completion consumes it (joining-literals.ts:221–241):
```ts
const destined = destinedArguments(checker, destination, inference);   // collectionTarget(inference.solved(destination))
const taken = parameters.map((parameter, index) =>
  expectationIn(inference.open(parameterType(parameter)), inference.reading) !== undefined ||
  (settled?.[index] !== undefined && holdsEach(settled[index], produced[index] ?? [], checker))
    ? settled?.[index]
    : destined?.[index]);
return agree(produced, settled === undefined && destined === undefined ? undefined : taken);
```
- `agree` is `agreedElement(context, node.elements, produced, item)` for arrays (literals.ts:212) and `agreeOn(context, keys|values, expected, part)` for maps (collections.ts:182), the same paths `checkArrayLiteral`/`checkMapLiteral` use with an expected type (literals.ts:167, 41).
- `collectionTarget` (types/fitting/expected.ts:122) maps a solved destination to `{array,item} | {map,arguments} | {declared}`.
- `expectationIn` (types/inference/system-reading.ts:174) → `expectationOf` (l.190): error fallback → given/fixed → equality → upper bound (arguments' first) → related-below… This is already "destination from inference". It is empty exactly when the destination's upper bound was refused.

Delivery timing facts:
- `destineArguments` runs inside `chooseCall` before the call `join`s the scope (resolve/index.ts:157). The destination is open in the candidate's variables, which the scope adopts later with the same keys. The literal reads it at its `complete`, after `solve`.
- `chooseCall` is also reached from `chosenCall`'s retry (resolve/index.ts:203), its own recursion through `settledNow` (applied-call.ts:149), `applyCall` (no scope, so `destine` is a no-op) and `reportUnmade`'s `whenSolved` re-choice (resolve/index.ts:247, built with `scope: undefined`). In the last one, a `destine` would push a destination whose variables the scope's system doesn't hold. In the 5380 repro no `DESTINED` was logged there, so it is not observed to fire. Unverified.

## 5. Other consumers that want "the destination" of a scope member

- **Branch agreement (constructs/agreement/open-agreement.ts:70–112).** It has the same rule as joining-literals' `taken` and no fallback: `const isTaken = expectationIn(type, inference.reading) !== undefined` (l.100). Repro f: `takeC(if c: Stat{…} else: Bad{…}, Did.Done)` with `fn takeC<E>(c: any(Component<E>), e: E)`. The trace shows `ADD _@8 upper any(Component<E>) -> REFUSED`, and the output is `5005: Every branch must agree on one type: this one is Bad, the others Stat`. With three branches (`Stat`/`Bad`/`Respond<Did>`) it gives two 5005s, one of them at the valid `Respond`. A collection gets 5101 at `Bad` in the same position.
- **Nested collection literals.** Only the node that *is* the argument or field value is destined (`#memberAt` by node). Repro g: `takeAA([[Stat, Bad, Respond<Did>]], Did.Done)` (`Array<Array<any(Component<E>)>>`), `Grid{rows: [[…]]}`, and `takeAA([if c: [...] else: []], …)` each give `5301 expected Stat, found Bad` **and** `5301 … found Respond<Did>`. The second one is false. The one-level form gives a single 5101 at `Bad`.
- **Struct literal members** (literal-fields/index.ts:105–121): no `destined`. The destination arrives as advice through `inference.expect(shape, expected)` (l.106), which is dropped where it disagrees (`yields`, atomic). Calls are alike: `application.inference.expect(result, request.expected)` (applied-call.ts:174), resolve/written-expectations.ts:60, named-functions.ts:132. Joining collections, unlike these two, never call `expect`; they keep `expected` in a closure. That is a double standard.
- **Postponed placeholders** (constraint-scope.ts:270–335, `#expectationOf` → `expectationIn(member.type, root.reading, …)`): these already pull the destination from inference. A placeholder `admit` refusal (bounds/index.ts:139, l.278) loses the expectation in the same way.
- **Numeric ranking**: resolution/choosing/ranking/numeric-preferences.ts:55 `expectationOf(key, reading, false)`.
- **Rule-4 hint**: resolution/applying/literal-settled-on-bound.ts:48 reads `upperChoices` (which upper settled the parameter).
- **Calls' own refit after choosing**: `fitArguments` (resolution/applying/argument-fit.ts:69) re-fits each argument into its instantiated parameter at the call's completion and re-checks scalar literals (`context.expression(node, parameter)`), which is B185's interim. Because members complete in join order, this runs after the literal's completion.
- `BodyScopes.fitsLater` / `#advised` (body-scopes.ts:131–140, 303–309) give an expected type as advice (`root.expect`) only when `expected` is closed. A field's open `expected` is never given to the literal's inference.

## 6. Quality notes on code passed

- **Derive, never mirror.** `let destination` (joining-literals.ts:212) is a mutable copy of what the scope's inference decides, set by a push. `#memberAt` (constraint-scope.ts:75) exists only to route that push.
- **A contract hook with one implementer.** `ScopeMember.destined` is optional and only joining-literals sets it. The node-keyed lookup silently skips non-direct members (nested literals, branches, struct literals), which is the source of the repro g/f gaps.
- **Double standard: "taken where inference bounded it".** joining-literals.ts:233–240 (with fallback) and open-agreement.ts:100 (without) state the same rule in two places.
- **Double standard: the destination's route into inference.** Calls and struct literals use `Inference.expect` (advice). Joining collections use a closure and a push. Locals' Rule 3 refusals use `MatchNotes.refused`. Three ways to say "what this goes into".
- **Apart dependence.** Whether the destination is known depends on `agreeOnNone` (joining-literals.ts:290–300; `context.scopes.holds(type)` decides). Items holding a scope variable are not apart, so the upper is refused.
- **Duplicated derivation.** `destinedArguments`' switch over `collectionTarget` (l.259–266) re-derives what `checkArrayLiteral` (`target.item`) and `checkMapLiteral` (`map.arguments`) read from the same `CollectionTarget`. Three readers have no shared "type arguments a target asks" helper.
- **Lost information.** `ConstraintSystem.#constrain` (index.ts:403) and `BoundRules.fits` reduce a `Fit` to a boolean. Which conversion made a match hold (`parts`/`any`) is unrecoverable afterwards.
- **Doc imprecision.** The joining-literals banner (l.15–16) and design.md say the bound is "rolled back". In fact it is refused before storage, and the rollback is of sibling bounds.
- **Unverified risk.** `destineArguments` inside `chooseCall` also runs on the `reportUnmade` re-choice, with a candidate system not committed to the scope (§4 timing).
- **Sizes.** infer.ts 465, bounds/index.ts 457 and system/index.ts 431 raw lines, but `tsm cohesion` reports no violations (1424 files), so no oversized file under the project's measure.

## Repro files (scratch, not kept)

- f: base declarations from invalid-every-instantiation-witnesses.ista lines 1–27, plus `fn takeC<E>(c: any(Component<E>), e: E) -> Int: 0` and `takeC(if c: Stat{label: "a"} else: Bad{label: "b"}, Did.Done)`.
- g: the same base, plus `fn takeAA<E>(c: Array<Array<any(Component<E>)>>, e: E) -> Int: 0`, `struct Grid<E> { rows: Array<Array<any(Component<E>)>> }`, and the three nested calls quoted in §5.
- Run: `node --import <repo>/scripts/ista-text-hook.ts <repo>/src/cli/main.ts check file.ista`, from a folder outside the repo.
