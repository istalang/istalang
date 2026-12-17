---
description: root cause and fix level for 5182 on a generic function forwarding a closure through a lambda to a callee that keeps only the closure's result (B1) — read before fixing that gap
status: active
last_updated: 2026-12-17
---
# 5182 on a forwarded closure (B1)

## Verdict

- **Cause:** the words rule's "given in the result" test (`givesParameter`, `src/compiler/checker/rules/words/kept.ts:65-70`) gates the `aliases` relation on "the result type holds a closure", but lets `reaches` through with no gate. The lifetimes analysis over-approximates `generic`'s result as `reaches children`: a value read through the lambda may be any node the lambda reaches, and the lambda captures `children`. So `children` counts as returned inside a closure, though the result has type `E`, which the spec says holds none.
- **Fix level:** words rule. Gate both relations on `holdsClosure(given)`. The lifetimes analysis is the wrong level: it ignores instantiation by design, and it can't tell "a bare `E` holds no closure" from "`E` may be anything". That decision is the spec's (§6.1), and only the words rule encodes it.
- **Sound:** yes, by the spec's own rule (§6.1, line 35). The lambda is never kept or returned, only its result is, and a result of type `E` holds no closure.
- **Verified:** with the one-line gate, `generic` checks and `givesCapture` (a real return of a closure capturing `children`) still errs. Conformance, `src/compiler/checker` and `src/stdlib` show no regressions (see Experiments).

## Causal chain (main f768a0405)

1. **`within`'s summary** (nodes grain) is `result reachedBy children`, plus `items reachedBy children` and `reachesItself` (Experiments, dump 1). That is right: what calling `children` gives is something `children` reaches.
2. **At `generic`'s call `within({ children() })`**, `giveResult` binds that relation to the lambda's node: `given.ts:260-270`, `relating.reachedBy = reach.readThrough(into, node)`, reached from `relate` (`given.ts:274`).
3. **`ReachState.readThrough`** (`analysis/state/reach-state/index.ts:379-405`) relates the result to every node the lambda reaches, both ways:
   ```ts
   for (const each of reached) {
     this.addReach(into, each, this.#reach.viaOf(from, each));
     this.addAlias(into, each, this.#reach.viaOf(from, each));
   }
   ```
   The lambda reaches its capture `children`, so the result now *aliases* and *reaches* `children`. A node-level read can't do better: it doesn't know which reached node the read gives, nor that a value of type `E` can't be a `fn() -> E`.
4. **`generic`'s summary** comes out as `result aliases children` and `result reaches children` (`resultRelations`, `analysis/callers/summarize.ts:408-430`).
5. **The words rule** (`rules/words/words.ts:170-175`):
   ```ts
   const mayCall = mayBeFunction(type);              // fn() -> E: true
   const escapes = knowsKeeps && (keepsParameter(summary, index) ||
       (mayCall && givesParameter(summary, index, this.#lifetimes.holdsClosure(subject.given))));
   ```
   `holdsClosure(E)` is false (`lifetimes.ts:120-123`: `knownReachOf` with `unknown: 'nothing'`, `facts.ts:49`; "a bare type parameter doesn't"). So the `aliases` arm is off. But in `kept.ts:68`
   ```ts
   (relation === 'reaches' || (relation === 'aliases' && holdsFunction)) && isOwnPartOf(input, index)
   ```
   `reaches` needs no gate, so `escapes` is true.
6. **The report:** `#keptDiagnostic` (`words.ts:246-247`) sees `mayCall && !subject.isLambda`, so it gives `functionParameterEscapes` (5182).

**Why `concrete` passes:** its result is `Int`, which no node grain tracks (`facts.tracked`: `reachesAnything(reachOf(Int))` is false). `giveResult` returns early (`given.ts:47`, `!analysis.nodes.isTracked(into)`), so the summary is empty.

**Why passing `children` directly passes:** step 3 never happens. `within`'s `result reachedBy children` lands on `children` itself, and `givesParameter` ignores `reachedBy`, rightly: "a result … given by calling it holds no function" (`kept.ts` banner).

**Why bounds (`Inert`, `Encodable`) and a `Shared<T?>` slot don't help:** neither changes step 3 (the result is still read through the lambda that captures `children`) or step 5 (`holdsClosure(E)` was already false). The `reaches` arm ignores both.

## Spec: is relaxing sound?

§6.1 (`docs/spec/06-functions/01-function-declarations.md:35`):

> a plain parameter whose own value may be a function … kept, **captured by a closure that is kept or returned**, or **returned where the result holds a closure whatever its type arguments** (inside a tuple, array or struct too; **a bare `T` holds none**), is an error offering `esc f` …

- **Lambda escaping vs result escaping:** the lambda `{ children() }` captures `children`. It goes to `within`'s plain `children` parameter: not kept, and not returned, because `within` returns `T`, the lambda's *result*. So "captured by a closure that is kept or returned" doesn't apply. The result has type `E`, a bare type parameter, so "returned where the result holds a closure" doesn't apply either. The spec wants no diagnostic.
- **Is the conservative assumption needed?** Say `E := fn() -> Int` and `children` returns a closure. That closure is `children`'s *result*, a value `children` reaches, never `children` itself. `children` returning a closure that captures a borrowed value is checked where that closure is made, against that function's own words. For the result to *be* `children`, or a closure capturing it, `E` would have to hold `fn() -> E`, an infinite type. "A bare `T` holds none" already rules that out in the spec, and the rule applies it to `aliases`. `reaches` is the same question one hop deeper: a result reaching a function value it was given holds a closure capturing it, or is reached through one (kept.ts banner: "reaches it (a closure capturing it)"). So it presupposes that the result type holds a closure. Asking `holdsClosure(given)` for `reaches` too is what the spec's sentence says, not a relaxation.
- **Keeps are untouched:** a route that really keeps `children` (an `esc` callee, a handle's state, a cell) is a summary *effect* (`keepsParameter`), not a result relation, and still errs.

**Minimal correct rule:** a parameter that may be a function is *given* exactly where the result type holds a closure (`holdsClosure(given)`), whatever its type arguments, and the summary relates the result to the parameter by `aliases` or `reaches`. `reachedBy`, `shares` and `movedFrom` never count.

## Proposed fix

One gate, in one place. In `words.ts:172-175`:
```ts
const escapes =
  knowsKeeps &&
  (keepsParameter(summary, index) ||
    (mayCall && this.#lifetimes.holdsClosure(subject.given) && givesParameter(summary, index)));
```
and `kept.ts` `givesParameter(summary, index)` drops its boolean:
```ts
({ input, relation }) => (relation === 'reaches' || relation === 'aliases') && isOwnPartOf(input, index)
```
- **Docs to follow:** update the kept.ts banner ("Given" bullet: given only where the result holds a closure, whichever relation) and the words.ts banner. This also removes a boolean-flag parameter whose meaning applied to only one of the two relations (the double standard that caused the bug).
- **Test:** a conformance case under `test/conformance/06-functions/01-function-declarations/` (the repro's `within`/`generic`, no marker) beside `invalid-kept-parameters.ista`, plus its true-positive twin, `givesCapture` below, marked `5182`.

**Not the fix: pruning `readThrough` by types** (making a read through a closure relate only to reached nodes whose type the read's type can hold). `reachOf(E)` with `unknown: 'anything'` is `anyReach`, so for a type parameter it prunes nothing: the analysis can't apply "bare `T` holds none" without becoming unsound for instantiated callers. It might sharpen copies for concrete types, but that's a separate, larger change and not needed here.

## Experiments

Temporary vitest files using `copies.test-kit.ts`'s `copiesOf` and `ProgramChecker` + `stdProgramOf`. They ran in a scratch git worktree (a detached HEAD checkout, so the shared worktree wasn't touched) and are now deleted.

1. **Summaries** (HEAD):
   - `within`: `result reachedBy children`
   - `generic` (written `esc children` so it checks): `result aliases children`, `result reaches children`
   - `direct` (`within(children)`): `result reachedBy children`
   - `concrete`: empty
   - `call` (`children()`): `result aliases children()`
2. **Ablating step 3** (in `readThrough`, replacing `addReach(into, each)` and `addAlias(into, each)` with `addReach(each, into)`): `generic` becomes `result reachedBy children`. That confirms `readThrough` as the source of the `aliases`/`reaches` relations.
3. **The proposed gate** (in `kept.ts`: `holdsFunction && (reaches || aliases)`), on the repro plus
   `fn givesCapture<E>(children: fn() -> E) -> fn() -> E: within { fn(): children() }`:
   - `generic`: no diagnostic (was 5182).
   - `givesCapture`: 5182 still.
   - `concrete`: no diagnostic.
4. **Suite with the gate:** `vitest run test/conformance src/compiler/checker src/stdlib` (combinations excluded: `covertable` isn't installed in this checkout, unrelated). 6873 tests passed, 1 skipped, 0 failed. The only failing files are the three combinations files, which fail to import `covertable`.

## Quality notes passed on the way

- **Double standard in `givesParameter`:** two relations meaning "the result holds this function" are gated differently. The boolean `holdsFunction` parameter gates only one, and the fix removes it.
- **`mayBeFunction`** (`words.ts:339-341`) re-derives `membersOf(type).some(kind === 'function')`. `wordsTakenBy` (`types/type/functions/words-taken.ts:17-23`) walks the same members for the same "is a function" fact. Small, but it's the same fact in two places. It could live beside `wordsTakenBy`, which already owns "which members are functions" for words.
- **"Could this type hold a closure"** has one home, `type-facts/reach.ts` `reachOf` (`topClosures`, `innerClosures`), with two instantiation readings (`unknown: 'anything' | 'nothing'`). `Lifetimes.holdsClosure` is the words rule's seam onto the `'nothing'` reading. That's correct reuse: no duplicate to merge.
- **`any(Trait)` counts as holding no closure** under `unknown: 'nothing'` (`reach.ts:350-352`: `isUnknown` includes `type.kind === 'any'`). An existential isn't "known only per instantiation", so a function returning one may hand back a closure. Observed on main's dist:
  ```
  fn boxesAny(f: fn() -> Int) -> any(Named): Wrap1{f: f}   # no 5182
  fn boxesStruct(f: fn() -> Int) -> Wrap1: Wrap1{f: f}     # 5182, correct
  ```
  This is pre-existing and independent of the gate: it passes with and without it. Gating `reaches` on `holdsClosure` would hide such a relation too if the summary ever reported one. So `any(...)` should probably read as `anyReach` in the `'nothing'` reading. Worth a separate look.
- **A keep through an invoked function parameter's `esc` item goes unreported:** `fn k<T>(f: fn() -> T, wrap: fn(esc fn() -> T) -> T) -> T: wrap(f)` and its `Int` twin give no 5182 on main. §6.4 says "code nobody sees … keeps what fills an item written `esc`". It looks like a parameter's invocation is left to the caller's substitution (`substituted-invocations.ts` banner), so no effect reaches the summary that `keepsParameter` reads. Not root-caused here; a separate gap.
