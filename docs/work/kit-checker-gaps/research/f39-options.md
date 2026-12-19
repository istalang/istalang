---
description: F39 options for letting /std/testing's Mock<F> name its calls' argument type (deleting the _offer/_metCalls transient behind B910): current code, spec and checker evidence, and the cost of a struct pack, a type `match` inferring Fn's parameter tuple, or Mock taking its argument tuple directly
status: active
last_updated: 2026-12-19
---
# F39 · Mock naming its calls' type: options

## 1. Current code (src/stdlib/testing/testing.ista)

- Lines 10–13 (banner): "A struct takes no pack, so `Mock<F>` can't name its calls' type: each mock keeps an offer of its calls, untyped, which `calls` meets in the transient of `_metCalls` at its own signature (§7.1), the offer of any other signature meeting none."
- 91: `shared struct Mock<F> { _binding: Int, _offer: fn() -> Unit }`. `F` appears in no field, so it is a phantom type parameter (and covariant by §8.1's derivation, since it occurs nowhere).
- 94: `fn dispose<F>(self: Mock<F>): _unbind(self->_binding)`
- 105–121 `mock`:
  ```ista
  @Keeps{[:]}
  fn mock<...A, R, M: Persistence = Never>(esc target: Fn<A, R, M>, esc replacement: Fn<A, R, M>) -> Mock<Fn<A, R, M>>:
    const recorded = new Shared<Array<A>>{value: []}
    M fn answer(...arguments: A) -> R:
      recorded->value.push(clone(arguments))
      replacement(...arguments)
    fn fill(met: Shared<Array<A>?>): met->value = clone(recorded->value)
    fn offer(): _metCalls<A, R, M>(fill)
    new Mock<Fn<A, R, M>>{ _binding: _bind(target, answer), _offer: offer }
  ```
- 125–132 `calls<...A, R, M>(self: Mock<Fn<A, R, M>>) -> Array<A>`: it makes a local `met(cell)` that calls `(self->_offer)()`, then `found = cell->value ?? []`, and runs `_metCalls<A, R, M>(met)`.
- 136–138: `fn _metCalls<...A, R, M: Persistence>(esc within: fn(Shared<Array<A>?>) -> Unit): transient let met = new Shared<Array<A>?>{value: none}; within(met)`
- **How a call is recorded and read back:**
  - `answer`, bound to the target's slot (`_bind`, run/instances/slots.ts), pushes a clone of each call's argument tuple into `recorded`.
  - `calls` opens a `_metCalls<A, R, M>` transient cell, then runs the mock's untyped `_offer` nested inside it. The offer runs its own `_metCalls<A, R, M>(fill)`, which shares the outer cell because the instantiation is the same, and `fill` copies `recorded` into it.
  - With another signature the instantiation differs, so the cell differs and `?? []` silently gives `[]`.
- **What `ArgsOf<F>` must be:** for `F = Fn<Args, R, M, S>`, it is `Args`. That is the parameter tuple, carrying each item's words (`mut`/`esc`, §6.4). It must reduce to the pack `A` itself in a generic body (`ArgsOf<Fn<A, R, M>>` ≡ `A`), so that `new Mock<Fn<A,R,M>>{_calls: recorded}` fits a `Shared<Array<A>>` (Shared is invariant). The target would be:
  `shared struct Mock<F> { _binding: Int, _calls: Shared<Array<ArgsOf<F>>> }` and `fn calls<F>(self: Mock<F>) -> Array<ArgsOf<F>>: clone(self->_calls->value)`.
  Then `calls` needs no pack at all.

## 2. Spec and checker evidence

- **`Fn` (§6.4, docs/spec/06-functions/04-function-types-and-closures.md):**
  - Line 13: "its last parameter may be a pack, `fn(...A) -> R` (§8.1), but not an array's rest".
  - Line 15: "Every function type is the prelude's `Fn<takes Args, gives Result, gives Mark: Persistence = Never, gives Send: Captures = Captures>` … `Args` is the tuple of the parameters, `(A,)` for one and `()` for none, or a pack (§8.1); an item written `&T` … `mut T`, `esc T` … which only an `Fn`'s tuple may hold".
  - The prelude declaration is at src/stdlib/prelude/prelude.ista:599–605 (`extern struct Fn<takes Args, gives Result, gives Mark: Persistence = Never, gives Send: Captures = Captures>`).
  - In the checker, `FunctionType` (checker/types/type/index.ts:236–256) is `parameters: ParameterSlot[]` plus `pack?: PackType` (`TypeParameterType | VariableType | ErrorType`). `fnType` (types/type/functions/function-types.ts:113–120) flattens a tuple `Args` into parameters, keeps a pack, and turns anything else into the error type (`packed`, lines 89–106).
- **Packs (§8.1, docs/spec/08-generics-and-traits/01-generics.md:59):**
  - "A function's type parameter written `<...A>` stands for a tuple of types … used … anywhere a tuple type can stand, such as `Array<A>` … written, it is a tuple type … Inside its function a pack is opaque … A pack takes no condition and no default, a struct, enum, trait or alias takes none, and a function has one rest".
  - Diagnostics are in checker/diagnostics/packs.ts (5080–5087). 5081 `packOutsideFunction` is raised in constructs/declarations/declarations.ts:93–100, whose comment says "until proposal 12 replaces packs".
  - Conformance tests: 08-generics-and-traits/01-generics/pack-declarations.ista (5081 on enum, trait and alias) and packs.ista.
- **A pack already fills a plain struct type parameter:** testing.ista:110 and :137 (`Shared<Array<A>>`, `Shared<Array<A>?>`).
- **Type `match` (§4.6, docs/spec/04-types/06-type-aliases.md:30–60):**
  - `infer V` binds "the part standing at its position, as it is" (line 48).
  - Reduction in a generic body happens "only when the first case that could match matches whatever its type parameters become" (line 54).
  - `infer` binders are `TypeBinder`s under `InferType` (syntax/types/index.ts:144). The parser only eats `...` at parameter sites (parser/grammar/parts/types/conditions.ts:199, `isPack: pack !== undefined`), so an `infer` binder is never a pack.
  - Type-match cases are matched through `meets` (resolution/type-matches/case-matching.ts `caseMet`), then `inclusion.ts collect`, then `pairedFitParts` (fitting/fit/paired-parts.ts:94). For functions, `fixedFunctionPairs` uses policy `'fixedSlots'` (`sameArity`).
  - Call inference instead uses `matchFunctionParts(..., 'bindPack')`, which aligns a pack with the other side's remaining parameters (`suffixOf`, lines 187–245; it refuses `&` items). That is why `calls<...A,R,M>(self: Mock<Fn<A,R,M>>)` already infers `A` from a concrete `Mock<fn(String) -> X>`.
  - `mayBecomeUnion` excludes packs (case-matching.ts:75), so a pack subject part does not block reduction.
  - Fixed-arity function patterns already work: 04-types/06-type-aliases/invalid-structural-cases.ista:93–120 (`case fn(infer A) -> Bool: A` matches; a different arity, result or passing falls through).
- **5690** `fnArgumentsNotTuple`: "'Fn' takes its parameters as a tuple, '(A,)' for one, or a pack, not '…' (§6.4)". It is defined at checker/diagnostics/concurrency.ts:134–138 and raised at checker/types/written/resolve-type.ts:362–372 (`checkFnArguments`, when `fnType` gave the pack the error type). Writing `Fn<infer A, …>` raises it because `infer A` is neither a tuple nor a pack. Test: 06-functions/04-function-types-and-closures/invalid-fn-spellings.ista:6.
- **5131** `notMemberArgument`: "'X' stands for one member of U, which T isn't (§8.1)". It is defined at checker/diagnostics/calls.ts:231 and raised via `memberMismatch` (types/fitting/member-arguments.ts:92–103). It concerns member parameters (`K in U`).
  - Hypothesis, unverified: the failing F39 probe had a member condition (`in`) at Fn's `Mark`, which is a plain `M: Persistence`.
  - The tracker's spelling `infer K is Mark, infer S is Sendability` is not real syntax: no `Mark` or `Sendability` type exists (they are `Persistence` and `Captures`), and `is` is a value test (§8.5, 05-type-conditions.md:157).
  - The triage note (done/tracker-triage/research-raw/pass1-1-features.md:35) also cites 5102, which no catalog defines now.
- **Transient (§7.1)**: 07-variables-and-references/01-variables.md:36. The lifetimes over-approximation is checker/rules/lifetimes/type-facts/transients.ts (banner: code calling what it can't see may run anything handed on).

## 3. Does anything already map a function type to its parameter tuple?

- There is no `ArgsOf`, `Parameters` or similar alias in std (no `infer` over `Fn`/`fn` anywhere in src/stdlib; the only std type match is `_attempts.ista RowOf`).
- The only mapping is call inference: binding a pack `...A` from a `Fn<A, R, M>` parameter (`matchFunctionParts` 'bindPack'), used by `mock`, `calls` and `logged`/`call`/`apply` in packs.ista.
- A function value is called with a tuple only by spreading a pack value, `f(...args)` (§6.1:79, §8.1). `apply<...A,R>(f, args: A)` in packs.ista shows a tuple value passing as a pack.
- Proposal 12 (docs/proposals/12-variadic-tuples.md) is the planned route:
  - Line 82: "`case fn(...infer A) -> infer R:` binds a function's parameters as one tuple".
  - Lines 93–101: "any declaration may have one (`struct Zip<A is tuple>`)".
  - Line 371: "`mock`, `calls` … are respelled".
  - docs/work/variadic-tuples/design.md:86 leaves open whether such a pattern infers `&` parameters.
- Proposal 24 (docs/proposals/24-context-parameters.md:158–163) needs `_metCalls` gone before `transient` can be deleted, and names `type ArgsOf<F> = match F: case Fn<infer A, infer _, infer _>: A` as "not verified".

## 4. Options and cost

Users of the `Mock` type and `calls`:
- Written `Mock<…>` annotations:
  - examples/FormBuilder/src/forms/supplier/supplier.test.ista:115–124 (10 fields, e.g. `Mock<fn(String) -> Array<geo.Country>>`)
  - test/spec-suites/purchase.test.ista:26 (`Mock<ista fn(String, Int) -> Result<String>>`)
- `mock(...)` calls (~60) and `.calls()` / `calls(m)` (39 hits): conformance 18-testing/*, 14-persistence/*, 17-programs-and-the-host/01-program-structure/spawn-options.test.ista, 06-functions/*, std tests (json, log, random, testing.test.ista), FormBuilder order/supplier tests, src/runtime/testing/mocks.test.ts, lowering std-lowering.test.ts. All of these infer their types, so none changes under any option.
- The checker rule (checker/rules/testing/index.ts, mock-fits.ts) keys only on the function `mock` (`foundation/language/well-known/testing.ts:16`), never on `Mock`.
- A `mut` target is mocked and read back in 18-testing/00-testing/mocks.test.ista:148–153 (`calls()` gives `[([1, 2],)]`, a tuple carrying words).

### (b) a type `match` inferring `Fn`'s parameter tuple

- **Surface:** `type ArgsOf<F> = match F: case Fn<infer A, infer R, infer M, infer S>: A` (or P12's spelling `Fn<...infer A, …>` / `fn(...infer A) -> infer R`).
  - The `fn(...)` sugar fixes `Mark = Never` and `Send = Captures`, and Mark is covariant, so `case fn(...infer A) -> infer R` would not match an `ista fn`. The pattern needs the `Fn<…>` spelling with `infer` at every slot.
- **Checker:**
  - Parser or binder: an `infer` variable at `Fn`'s `Args` or in a function type's rest is a pack (`isPack`), set where it is built. Files: parser/grammar/parts/types/conditions.ts:199, plus the `RestType` path for `fn(...infer A)`.
  - `resolve-type.ts` `packOf` (232) and `checkFnArguments` (362) then pass.
  - In fitting/fit/paired-parts.ts, a pattern whose pack is a match variable pairs by `'bindPack'` (`suffixOf`), not `'fixedSlots'`. This must be scoped to `meets` (inclusion.ts:187), because `pairedFitParts` is also used by join.ts, fit/parts.ts and wider-structs.ts.
  - Reduction in a generic body should already work (the subject `Fn<A,R,M>` is no type parameter, and packs are not union-able). Unverified.
  - Estimate: about +40–80 lines. Lowering: none expected (per-instantiation, concrete).
- **Spec:**
  - §4.6: one bullet (an `infer` at a function's parameters binds them as one tuple, with each item's words; `&` items match nothing).
  - §6.4 line 15: `Args` may be an `infer` in a pattern.
  - §8.1 line 59: an `infer` pack.
  - §18 line 52 already says calls are "typed from `F`".
  - §19.2 only if `ArgsOf` is exported.
- **std:** testing.ista: `Mock<F>` holds `_calls`; `calls<F>` loses its pack; `_offer`, `fill`, `offer` and `_metCalls` go, along with the banner at lines 10–13 (about −20 lines).
- **Users:** no change. B910's test drops `#@ known-bug: B910`.
- **Docs:** docs/reuse/stdlib-and-natives.md:45 (remove the "per-signature transient" recipe).
- **Overlap:** this is one slice of P12 R3. It should use P12's spelling so there is one rule.
- **Limits:**
  - `&` parameters match nothing. The same limit holds today, since `suffixOf` refuses them in `mock`'s inference.
  - `F` becomes invariant (§8.1: a type `match` makes it invariant); today it is covariant and phantom.

### (a) a struct taking a pack

- **Surface:** `shared struct Mock<...A, R, M: Persistence = Never> { _binding, _calls: Shared<Array<A>> }`.
- **Cost:** retire 5081 for struct, enum and trait declarations (declarations.ts:93), define a pack's variance in a declaration (form-variance.ts; §8.1 line 63), check written arguments (5085, types/written/type-arguments.ts), and update spec §8.1 line 59. This is P12 R2's "any declaration may have one".
- **Users:** must write `Mock<(String,), Array<geo.Country>>`, because a pack written is a tuple type (§8.1). So (a) gives `Mock` nothing that (c) doesn't, and costs a language change.

### (c) cheaper: `Mock<A>` (or `Mock<A, R, M>`) holding the argument tuple directly, no language change

- **Evidence it works:** a pack already fills a plain parameter (`Shared<Array<A>>`, testing.ista:110), and `calls<A>(self: Mock<A>) -> Array<A>` needs no pack. Unverified end to end.
- **std:** the same deletions as (b).
- **Spec:**
  - §18 line 52: "`Mock<F>` … `F` being the function's type" changes to the argument tuple.
  - §18 line 90 and §19.2 table line 34 name `Mock<F>`.
- **Users:** 11 annotations change (FormBuilder 10, purchase 1).
- **Gap:** a mock of a target with `mut`/`esc` parameters has the type `Mock<(mut T,)>`, which no user can write (5691: words only in an `Fn`'s tuple). Tuples passing their items differently are unrelated (paired-parts.ts `samePassings`), so writing `Mock<(T,)>` would not fit (5001).
- **Later:** P12 R2 respells `mock`/`calls` anyway (proposal 12:371).

### Rejected cheaper variant

An arity-enumerated `ArgsOf` (`case Fn<(), …>`, `case Fn<(infer A,), …>`, …) needs no checker change. But it never reduces over a pack (`Fn<A,R,M>` with pack `A` matches no fixed arity), so `mock`'s generic body cannot build the field.

## Smells passed

1. **B910's root is general.** transients.ts makes any future reached by code calling what it can't see hold every program transient. F39 removes only the std's instance; user transients remain: examples/FormBuilder/form-builder/computed/computed.ista:98, examples/hosted-app/appkit/computed.ista:98, appkit/hooks.ista:48. kit-checker-gaps/research/triage-spec-questions-b.md:239–249 already recommends the per-callee rule.
2. **Silent fallback:** `calls` returns `[]` on a signature mismatch (`cell->value ?? []`, testing.ista:129) instead of failing.
3. **Phantom `F`** in `Mock<F>` and `dispose<F>`: the type parameter carries no data.
4. **Duplication:** examples/FormBuilder/form-builder/computed/computed.ista and examples/hosted-app/appkit/computed.ista are near-identical (diff: appkit adds `op_call`, lines 132–134).
5. **Stale docs:**
   - docs/audit/dry-review-2026-11-13/raw/std-findings.md:89–93 shows old `extern _mock/_calls` and `M in Mark = "simple"`.
   - Tracker F39's pattern spelling (`is Mark`, `is Sendability`) names types that don't exist.
   - The triage note cites a 5102 that no catalog defines.
6. **Reuse index:** docs/reuse/stdlib-and-natives.md:45 advertises the transient rendezvous as a reusable pattern.
