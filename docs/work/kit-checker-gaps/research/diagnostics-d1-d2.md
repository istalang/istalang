---
description: root causes and fix shapes for D1 (5100 on a struct{} argument conflicting with a nominal source) and D2 (5007 on a trait method returning its own trait's `any`), plus the 5507 side observation, traced on main f768a0405
status: active
last_updated: 2026-12-17
---
# D1 / D2 diagnostics research

Traced on main f768a0405 with an instrumented copy of `dist` (scratch only, no source changed). Experiments below ("EXP") are one-line patches of that copy.

## D1 · `ask(form, struct{nmae: 'x'})` reports 5100

### Causal chain

1. `Form<P>` holds `run: fn(P) -> Int`, so `P` is **contravariant** (§8.1 Variance: "a function type's parameter ... flip[s] the direction"). Matching arg 1, `Form<Params>` for `Form<P>`, gives `P` the **upper** bound `Params`.
2. `struct{nmae: 'x'}` has no expected type yet, so it is a scope placeholder: `structs.ts:268 builtOnceExpected` makes a variable `?S`, bounded below by its anonymous struct, marked as one (`structs.ts:285 inference.matchAnonymousStruct(type, anonymousStruct)`; `binding.ts:81 isAnonymousStruct`).
3. Placeholders are judged last (`applicability.ts:275-278`). Matching arg 2 relates `?S` below `P`: `binding.ts:127 between` → `bounds/index.ts:149 relate`, which hands `?S`'s lower bound `{nmae: String}` to `P`. `#agree` (`bounds/index.ts:384-401`) checks it against `P`'s upper `Params`:
   ```ts
   fits(below, above.type) ||
   (isAnonymousStruct(below) && takesAnonymousStruct(above.type, below.type))
   ```
   `takesAnonymousStruct` fails (`nmae` isn't a field, `name` has no default) → `relate` returns false.
4. `binding.ts:133` notes the disagreement on **`upper`** whichever side refused:
   ```ts
   return this.#added(upper, this.#target.store.relate(lower, upper));
   ```
   so `P` (a `TypeBinder`) lands in `inference.conflicts`.
5. `applicability.ts:306-310 judgedArgument`:
   ```ts
   const conflict = addedBy(inference.conflicts, conflicts);
   if (conflict?.kind === 'TypeBinder') {
     return { kind: 'conflict', parameter: conflict };
   }
   ```
   runs **before** the `!fits` misfit branch (`:315-321`), so the misfit is never produced.
6. With one candidate, `explanations.ts:66-67` turns `conflict` into `cannotInfer` (5100).

Stack (instrumented): `judgedArgument → matchArgumentType → Inference.matchArgument → ConstraintSystem.match → … → bindBetween → VariableBinding.between → #added → notes.disagreed(P)`.

### What is already designed for this

`explanations.ts:196-240 explainMisfits/explainMisfit` already handles a placeholder argument that doesn't fit:
```ts
} else {
  // Checked on its own, as nothing the scope holds tells it what to be.
  context.expectSettled(node, expected);
}
```
Its banner: "one its scope would have checked once it knew what the call expects of it, a placeholder …, is checked against the type it didn't take, which says why." The `conflict` early return in step 5 shadows that path.

### Spec

- §5.2 (`02-structs.md:68`): "A `struct{…}` literal takes its type from context: the expected type where there is one … and otherwise the anonymous struct of its named items."
- §8.1 (`01-generics.md:18`), rule 4: "an upper bound every other bound agrees with". `P` has one requirement, `Params`, from a typed argument.
- §8.1 (`01-generics.md:21`): "A parameter left with none, or **given types** that disagree, which inference never joins into another union, is a compile error that asks for the type arguments." A placeholder has no type of its own (§5.2), so it gives no type that can "disagree". Writing `ask<Params>(…)` would not fix the call anyway: it reports 5014/5013, so 5100's advice is wrong here.
- Same section, collection items: "An item … that fits not the item type its literal goes into … is the error at that item, as it is where that type is expected outright." The same idea, applied to items.

**Right behavior:** `P` settles from its requirement (`Params`). The `struct{…}` is then built at `Params` and reports what it reports there, as `ask3(form, struct{nmae: 'x'})` (concrete `Params`) already does: `5014 Params needs a value for 'name'` + `5013 struct has no field 'nmae'`, and `5001 Expected String, found Int` for `struct{name: 3}`.

### Fix (level and shape)

Fix it at the explanation boundary, in `judgedArgument` (`resolution/choosing/binding/applicability.ts`). A conflict that a **placeholder** argument's match brings is that argument's misfit, not the parameter's:
```ts
if (conflict?.kind === 'TypeBinder' && !isPlaceholder(argument.type)) {
  return { kind: 'conflict', parameter: conflict };
}
```
(`isPlaceholder` is already imported there.) Then the existing `!fits` branch gives `expected: inference.substituted(slot.type)` = `Params`, and `explainMisfit`'s placeholder branch reports through the literal's own checks. Banner line to add: "a placeholder gives no type of its own (§5.2, §6.4), so a bound its match refuses is its misfit, never a type parameter's conflict".

EXP2 (exactly this patch):
- The D1 repro gives `6:26 5014`, `6:33 5013`, `7:39 5001`. Every other line of the repro file is unchanged.
- `opt(consume, struct{nmae: 'x'})` for `fn opt<T>(a: fn(T) -> Int, b: T)` likewise gives 5014/5013.
- All 31 conformance files expecting 5100 give the same diagnostics with and without the patch (byte diff). Unit tests expecting 5100 (`infer.test.ts:25`, `notes.test.ts:108`, `check.test.ts:75`) use typed arguments, which this patch doesn't touch.
- Multi-candidate calls don't change: `conflict` and `arguments` both make a candidate inapplicable, and `explainNone` reports 5102 either way.

Rejected alternatives:
- **Note the refusing side in `between`/`relate`** (bounding level). `relate` hands lower bounds up before upper bounds down, so which side "refuses" depends on that order. That is fragile, and the conflict is symmetric there anyway.
- **Every match-time conflict becomes a misfit** (EXP1: drop the early return whenever `!fits`). It changes spec-tested 5100s in `08-generics-and-traits/01-generics/inference.ista:122,131,140,150` and `04-types/02-unions/invalid-relations.ista:47` into order-dependent misfits, some worse (`setLast(maybe, &n)` → "Expected Int?, found Int"). Typed arguments that disagree are 5100 by §8.1:21. Keep that.

### Not covered by the fix (settle-time, separate)

`same(Params{name: 'x'}, struct{nmae: 'x'})` (`fn same<T>(a: T, b: T)`) and `box([Params{…}], struct{nmae: 'x'})` (`fn box<T>(a: Array<T>, b: T)`) still give 5100. Here both bounds are **lower**. "Lower bounds with no join are no conflict yet" (`bounds/index.ts:10-12`), so the failure comes at settling: `instantiated.ts:33-37 → completeInference` (`complete.ts:66-68`, `!settled.has(parameter)`). The spec-consistent fix would be in settling (`settling/settle.ts` join, rule 3): treat an `isAnonymousStruct` lower bound the others' join doesn't take as built at that join. `T` then settles on `Params` and the literal reports its fields. That changes rule 3, so decide it in the spec first (§8.1:17 should say whether a `struct{…}` counts among "what it was given"). Low priority.

### Side observation: `Form{run: take}` → 5507

**Not D1.** `take` collides with the prelude's `ista fn take<T>(self: Slot<T>) -> Future<T, Ista>` (`src/stdlib/prelude/prelude.ista:659`). So `take` names an overload set, and with `P` open nothing chooses between them. Renamed to `consume`, `Form{run: consume}`, `mk(consume)` (`fn mk<P>(run: fn(P) -> Int)`) and `mk4(consume, Params{…})` all check clean, as §6.4 says: "where nothing gives its parameters, a lone function is its whole type, as `id(greet)` is" (`04-function-types-and-closures.md:78`).

There is still a real gap, with user overloads and no prelude involved:
```
fn conv(p: Params) -> Int: 1
fn conv(p: Int) -> String: 'x'
fn mk<P>(run: fn(P) -> Int) -> Int: 1
fn m1() -> Int: mk(conv)     # 5507 'conv' fits no fn(P) -> Int
```
§6.4:78: "a generic function or overloaded one named as a value is chosen like a lambda: after the other arguments, by the parameter types they give, **and by what they give of its result**". The expected result `Int` picks the first `conv`, but:
- `named-functions.ts:191 functionsAccepted` → `:201 isFinding` → `:242 takesCount` admits by arity only.
- `postponed.ts:235 judgeNamed` checks right away because the result isn't open (`!scopes.holds(shape.result)`). `chosenValue → chosenFor(shape)` with `P` open takes no candidate, and `loneFunction` (`:263`) refuses more than one candidate.
- `function-values.ts:164 reportUnchosen` then reports 5507, whose message ("takes those parameters as they are") is wrong when the parameters are still open.

Fix shape, if wanted: in `named-functions.ts`, when the shape's parameters are open, narrow the candidates by arity **and** the known result. If one candidate remains, it is that call's lone function, its whole type giving `P` (reuse `loneFunction` over the narrowed candidates; don't write a second chooser). If several remain, the report is "names several functions" (5503's wording, with `P` named), not 5507.

Spec question (surface to the user): §6.4:77 says "A method is called, never named as a value". It's unclear whether that excludes self-first functions from a bare name's value candidates (the implementation only refuses `s.push`, `member-access.ts:277 methodValue`). If it does, the prelude `take` method drops out and the original `Form{run: take}` works with no change to choosing.

## D2 · `fn grow(self: Self) -> any Shape` reports 5007

### Causal chain (instrumented cycle read, innermost last)

```
TraitDeclaration → checkFunction → ProgramChecker.resultOf(grow)
  → FunctionChecks #results.compute (functions.ts:58) → #declaredResults → declaredResultOf (signatures.ts)
  → resolveType(`any Shape`) → writtenAny (algebra-written.ts:45) → checker.anyTypeOf
  → resolveAnyType (any-types.ts:30) → admitted (:67) → objectUnsafety(Shape) (object-safety.ts:33)
  → functionUnsafety(grow) (object-safety.ts:86)  `mentionsSelf(checker.resultOf(required))`
  → resultOf(grow)   ← still running: cycle
```
The `results` table's `cyclic.reportMember` (`functions.ts:74-80`) reads every cycle through a result as "recursive, so it needs a declared return type". It was written for body inference ("a call reached while that body is being checked is the function calling itself", banner). Here the result **is** declared: the cycle goes through resolving the declared type.

The same root, through parameters:
```
trait Shape:
  fn area(self: Self) -> Int
  fn combine(self: Self, other: any Shape) -> Int
```
→ `5112 A default of 'combine' depends on 'combine' itself.` The `parameters` table's `reportMember` (`parameters.ts:121-131`) reads every cycle as a defaults cycle. Mutual (`A.f -> any B`, `B.g -> any A`) and nested (`-> Array<any C>`, `-> any(D)?`) forms give 5007 too.

### Spec: legal

§8.3 Object safety (`03-trait-objects.md`): "A trait can follow `any` only when each function it requires takes `Self` first, as its receiver, by value or `&`, and nowhere else, its mark included … An associated type of `Self`, `Self.Data`, counts as `Self`." `any Shape` doesn't mention `Shape`'s `Self`: an `any` type binds its own (`any-types.ts` banner: "each trait's `Self` its own"). So `grow` and `combine` are object safe and the trait must check (as Rust's `fn grow(&self) -> Box<dyn Shape>`). `any Shape<Self>` would still be refused, since its trait argument mentions `Self`.

Experiment EXPD2 skips `objectUnsafety` inside `admitted`:
- The program below checks clean: `Shape` with `grow`/`combine`, an impl on `Sq`, and `s.grow().area() + s.combine(s)` through `any Shape`.
- `a < b` on `any Comparable` and `e.bad()` on an unsafe `any E` don't crash with the check skipped.
- In all 8 conformance files expecting 5150/5151, the other diagnostics are unchanged (no cascade).

### Fix (level and shape)

Object safety reads signatures, so it must not run while a signature is resolving. The codebase already states and solves exactly this for type-argument conditions (`types/written/resolve-type.ts:7-12`): "Meeting one looks at function signatures, which may still be resolving their own types, so the check is noted here and runs when its module is checked (`noteCheck`)." `resolveAnyType` breaks that rule by calling `objectUnsafety` synchronously.

Shape:
- `contexts/context.ts:78 NotedCheck`: add `{ kind: 'objectSafe'; at: AnchoredSpan; traitBound: TraitBound }`, or name it by trait (`at` + `trait` + bound arguments for `checkKey`).
- `any-types.ts admitted`: keep `repeatedTrait` synchronous (it reads no signatures). Replace the `objectUnsafety` call with `checker.noteCheck(module, { kind: 'objectSafe', at: node.span, traitBound })` and admit the bound. Mirror `type-arguments.ts:132`.
- `noted-checks/index.ts checkRuns`: add `objectSafe`. It runs `objectUnsafety` and reports `notObjectSafe` (5150) with `unsafetyText` at `site`. Its `checkedBy` gives the trait bound as `checked`, so `checkKey` (`:185`) keys it.
- Update the banners of `any-types.ts` ("every trait must be object safe" → checked once the module's signatures settle) and `noted-checks/index.ts` (list the new check). Update the `docs/reuse/types-and-fitting.md` line about object safety / `any` types, if there is one.

Consequence: an unsafe `any X` now resolves to the `any` type plus a noted 5150, not the error type. EXPD2 showed no crash and no extra diagnostics in the corpus. Still add conformance cases: `trait Shape` above (no diagnostics); `any Shape<Self>`-style refusal; mutual `A`/`B`; `any(Comparable)` used in `a < b` (only 5150, twice). Section: `test/conformance/08-generics-and-traits/03-trait-objects/`.

`union-traits.ts:84 membersShortfall` also calls `objectUnsafety` synchronously, but during conformance, after signatures exist. Leave it.

Rejected:
- **Reading the declared result/parameters "without validating" inside `objectUnsafety`.** `declaredResults(grow)` is itself on the running stack, so any memoized signature read cycles. Resolving the written nodes afresh would duplicate signature resolution (DRY).
- **A `cyclic` stand-in "safe" on a per-trait object-safety table.** The cycle is detected at the `results`/`parameters` entries, which still report.

### Hardening (optional)

With the fix, no cycle through a **declared** result or **written** parameter types should remain. `results`' `reportMember` could assert that: report 5007 only for a function with no declared result. Today it can't tell, since it reads `#declaredResults` while cyclic. Not needed for D2. Mention it in the plan only if another eager signature read turns up.

## Quality notes passed on the way

- **One conflict note, two meanings** (`binding.ts:127-134`): `between` notes `upper` as disagreeing whichever side refused. That is why every relate-time conflict is attributed to the type parameter. The D1 fix routes around it at `judgedArgument`. Don't spread side-specific attribution into bounding (see the rejected alternative).
- **Double standard, lambdas:** `ap(1, fn(s: String) -> Int: 1)` (fully written lambda, a typed argument) gives 5100, while `ap(1, fn(s: String): 1)` (result unwritten, a placeholder) gives `5001 Expected fn(Int) -> Int, found sendable fn(String) -> Int`, for `fn ap<T>(x: T, f: fn(T) -> Int)`. It follows from the placeholder/typed split, so it is spec-consistent, but users will notice. With the D1 fix, `struct{…}` joins the placeholder side, consistent with lambdas lacking a result.
- **Cycle reports assume one cause each:** 5007 (`functions.ts`) assumes body recursion, and 5112 (`parameters.ts`) assumes default recursion. Any eager cross-signature read is misreported as one of them. The rule to keep is the one `resolve-type.ts` states: written-type validation that reads signatures is a noted check.
- **5507's wording** (`closures.ts:44`) assumes the expected parameters are known; `reportUnchosen` (`function-values.ts:149-166`) uses it when they're open too.
