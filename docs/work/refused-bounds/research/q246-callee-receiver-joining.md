---
description: Q246 raw research — how callees and method receivers are read (settled vs joined), member lookup on open types, settling a scope variable mid-scope, and experiments widening `joinsItsCall`; read before designing the Q246 fix
status: active
last_updated: 2026-12-16
---
# Q246: callee / receiver joining — raw findings

Evidence only, no design. Experiments ran in a detached scratch worktree of HEAD `61e4e578b` (this worktree had
another agent's uncommitted, env-gated debug logging in `joining-literals.ts`, `bounds/index.ts`,
`system/index.ts`; not touched, not used). Nothing in this worktree's `src/` was edited.

Repro (`fn bag<T>() -> Bag<T>`, `struct Bag<T> { label: String }`, `put/chain/op_call` on `Bag<T>`,
`fn id<T>(x: T) -> T`), base diagnostics:

| line | snippet | base |
| --- | --- | --- |
| a | `fn a() -> Array<String>: bag().put([])` | 5100 at `bag()` |
| b | `fn b() -> Array<String>: put(bag(), [])` | clean |
| c | `fn c() -> Array<Int>: bag()([1])` | 5100 at `bag()` |
| d | `fn d() -> Array<Int>: Bag{label: "x"}.chain([]).put([1])` | 5100 at `Bag{…}` |
| e | `fn e() -> Int: bag().put([1]).length()` | 5100 at `bag()` |
| f | `fn f() -> Int: id("abc").length()` | clean |
| g | `fn g() -> Array<Int>: id(Bag{label: "x"}).put([1])` | 5100 at `Bag{…}` |

## 1. Read paths

All in `src/compiler/checker/constructs/expressions/calls/`.

**Entry.** `calls.ts` `checkCall` (l.81): `const value = calledValue(context, node)` runs *before* the call's
arguments, then `checkCallMade`; a call continuing an optional chain runs `checkCallMade` in
`context.scopes.isolated(check)`, but its callee/receiver was already read outside that isolation.
The call node itself stands `'opens'` (`wiring/body/scopes/scope-protocol.ts`, `Call: opens`), so when
`calledValue` runs a scope is current (the call's own, or an outer one it joined).

**`callee-reads.ts` `calleeRead` (l.28)** classifies: `isOptional` → `value`; `Identifier` → `value` if its
entity is a variable else `named`; `MemberAccess` → `named` (missing name, namespace read, member entity,
static owner) else `member`; anything else → `value`.

**`calledValue` (l.66)**:
- `named` → `undefined` (arguments choose; no pre-read).
- `member` → `readReceiver(context, node, access)` (method-receivers.ts), then `callClash`, then
  `calledMemberType` (field / getter / keyed value read now).
- `value`, optional call → `context.chains.target(context, node)` (settled).
- `value`, otherwise (l.87-91):
  ```ts
  callee.kind === 'Identifier' || joinsItsCall(callee) ? context.expression(callee) : context.settled(callee)
  ```
  `joinsItsCall` plug-in #1.

**Value callee downstream** (`calls.ts` `calledBy` l.115 → `value-calls.ts` `checkValueCall` l.151):
`stoppedOperation` → `callStruct` (`callable-structs.ts` l.24: a struct type finds `op_call` by
`topLevelCandidates` over `[type, ...args]`, `declaredFor`, then `resolveCall` with the callee as
`passing: 'receiver'` argument, in the current scope) → else must be `kind === 'function'`
(`checkCallKind` reads `calleeType.mark`) → `applyValueCall` (l.223) joins the scope only when an
*argument* type is held by it (`written.some(type => scopes.holds(type))`); an open *callee* type is
never treated as scope-held. `valueParameterTypes` (l.73) pre-types arguments from the callee's
parameters, open or not.

**`method-receivers.ts` `readReceiver` (l.41)**, three branches:
1. `!continues && joinsItsCall(access.target)` (l.57) → `context.expression(access.target)` in the
   call's scope; looked up and given as that type. `joinsItsCall` plug-in #2. No narrowing reads.
2. target written of literals alone (scalar or tuple, `literalsWrittenAs`) → `context.expression`, looked
   up as a literal argument (§4.3).
3. otherwise → `context.chains.target(context, link)` (settled), then narrowing:
   `narrowing.variantsOf(target)`, `narrowedFrom` / `passWhole` (proposal 19).

`joinsItsCall` (l.92): `StructLiteral | NewStructLiteral` after `unparenthesized`. TSDoc: "Not any call:
its result may be a bare variable with no head to find members by (tracker Q246)."

**`chains.target`** (`constructs/expressions/access/optionals.ts` `OptionalChains.target` l.71):
`const targetType = context.settled(step.target)`; if the link continues an optional chain, unwraps
via `#baseOf`. So *every* link target (method call, field, index, tuple element, `->`) is read settled.
`BodyContext.settled` (`wiring/body/body-checker/index.ts` l.213) =
`locals.choosing(scopes.suspended(() => expression(node)), node)`: no scope current, so the target
opens and settles its own scope; then a bare open-local variable is settled now.

Other callers of `chains.target`: `access/member-access.ts` l.82, l.182 (field reads), `access/indexing.ts`
l.36, `literals/tuples.ts` l.49, `access/dereference.ts` l.28. So `make().field` and `make()[0]` settle
`make()` alone too (outside Q246's wording but the same rule).

**Third callee standard (dead-ish code).** `value-calls.ts` `checkValueCall(…, calleeType: Type =
context.expression(callee))` (l.155): the default reads the callee *in the scope*. Reached from
`calls.ts` `callEntity` `case 'variable'` (a namespace-qualified variable callee `m.f()`, MemberAccess
→ joins as it stands) and `calledBy`'s `default:` (l.141), which is unreachable: `calleeRead` returns
`named` only for `Identifier`/`MemberAccess`, so a non-name callee always has `value` defined.

## 2. Member lookup on an open type

- `resolution/choosing/members/member-meaning.ts`: `membersOfAccess` → `membersNamed` (field via
  `fieldOf`, methods/getters via `topLevelCandidates(name, [receiver.type])` + `calledTaking`, keyed
  indexes); `methodsNamed` adds the other argument types to ADL.
- `resolution/choosing/candidates.ts` `candidatesSeen`: top-level functions of the name + ADL by
  argument types' homes + trait calls on unions. A bare variable has no home: ADL finds nothing.
- `members/receivers.ts` `selfTaking` → `selfInference`: `takenBy` with the candidate's own `self`
  parameter only, a *fresh* system (no `scope`), the receiver given as `passing: 'receiver'`. Banner:
  "A probe: it chooses nothing and reports nothing". A scope variable in the receiver is foreign to
  that system, so:
  - bare `T'` fits no `self: Array<T>` → "T has no field or method 'length'" (5214);
  - head known but an open type argument the method constrains fails too: `Array<U'>` vs
    `flat(self: Array<Array<T>>)`, `join(self: Array<String>, …)` → "Array<U> has no field or method".
  - head known, method generic over the argument (`put(self: Bag<T>)` on `Bag<T'>`) works — why the
    struct-literal case (P2) works.
- `methodsFor` (method-receivers.ts l.137): methods by name with the call's argument types; where
  none is found and `context.locals.holdsOpen(receiver.type)`, retries with
  `context.locals.settledNow(receiver.type, call.node)`. It does *not* re-run field/getter lookup
  (`readReceiver`'s `members`); `calls.ts` `callMethod` checks `valuedMember(members)` before
  `methodsFor`, so a field/getter on a settled-now local is not found by this retry.

**`locals.settledNow`.** Contract `contexts/body/locals.ts` l.39; impl
`wiring/body/scopes/body-locals.ts` l.89 → `OpenLocals.settleNow` (`open-locals.ts` l.156):
1. for each open key in `type` with a `#readByChoices` entry: deletes it and `#root.match(var, read, site)`;
2. `#root.fixIn(type, settlingOf, site)` — `Inference.fixIn` → `ConstraintSystem.fix` →
   `system/fixing.ts` `fixVariable`: settles the variable (and `settledBefore` ones) by §8.1's steps and
   `fixAs` = an equality at `site`;
3. any variable still open → `#reportUnsettled` (5300 at its literal) and `settleAs(errorType)`.
Commitment, not a probe: banner l.21-23, "What it settles stays settled, the choice found or not, fixed
at the choice's node, so a later use disagreeing is reported naming the choice". State touched:
`#readByChoices`, the locals' `#root` system (bounds store), diagnostics.

**Scope variables today.** `BodyLocals.settledNow` returns `type` unchanged unless
`#locals.holds(type)` — only variables handed to the locals (`OpenLocals.#settlings`). A constraint
scope's own variables cannot be settled by it. Mid-scope fixing of scope variables does exist, private
or narrow:
- `ConstraintScope.#reducedFirst` (constraint-scope.ts l.335): on `join`, for computed types in the
  member's type, `#judgeGiving(waited)` then `root.fixIn(waited, settlingOf)` when bounded and not
  waiting on a placeholder; returns `fixedIn(type, root.reading)`.
- `#judge` (l.252): `root.fixIn(waitedOnBy(expectation), …)` before judging a placeholder.
- `#readyOf` → `root.fixToward(...)` for stuck placeholders.
- Public: `Scopes.fixDefaults(types)` (default-only variables, `fixing.ts` `fixDefaultsIn`), used by
  `resolution/calls/resolve/index.ts` `chosenCall` l.199 to retry a failed choice — the scope analogue
  of `chooseCall`'s locals retry (`resolution/applying/applied-call.ts` l.139-149).

**API a mid-scope settle needs** (as prototyped below; ~15 lines): `Scopes.settledNow(type, site)` →
`ConstraintScope.settledNow`: `#judgeGiving(type)` (judge ready placeholders whose result decides it,
else a lambda-result variable gets fixed to `Never`), `root.fixIn(type, #settlingOf(), site)`, return
`fixedIn(type, root.reading)`. Missing vs `OpenLocals.settleNow`: no report / error-settle when nothing
bounds the variable (`fixVariable` silently leaves it open, see class 5 below); `settlingOf` is
`Inference.settlingsOf(this.#members)`, available only inside `ConstraintScope`.

Observation (not verified further): while a scope is open its root is a *copy* of the locals' system
(`ConstraintScope` constructor `locals?.copy()`, `OpenLocals.copy`/`shareWith`); `locals.settledNow`
fixes the locals' `#root`, not the scope's copy, which learns it only via hand-back at settle.

## 3. Experiments

Quick tier, `npx vitest run --project quick`, ~10.6k tests. Baseline (HEAD): 1 failure,
`examples/FormBuilder/form-builder/generator/generate.test.ts` (environmental; present in every run,
excluded from counts below). Note: the repo's parent `node_modules` lacks `covertable`, so the 5
combination suites fail to import under this worktree; experiments linked it in.

| run | change | failing tests (new) | repro a–g |
| --- | --- | --- | --- |
| E1 | `joinsItsCall` also `Call` | 65 | a c d e fixed; f, g fail (5214) |
| E3 | E1 + settle-now: `readReceiver` joining branch re-looks-up after `scopes.settledNow` when `!meansSomething(found)`; a bare-variable callee settled now | 42 | a–f clean; g fails |
| E4 | E3 + `#judgeGiving` before fixing; callee settled now when held and non-nominal or holding a computed type | 26 | a–f clean; g fails |
| E5 | E4 + `joinsItsCall` = every `'opens'` kind (MemberAccess, Index, collection literals, non-literal Tuple, If-with-else, Match, Select, Block) | 31 (E4's 26 + 5) | same |

E4 patch (prototype only, reverted):
```ts
// ConstraintScope
settledNow(type: Type, site: NodeOf<string>): Type {
  const root = this.#root;
  if (root === undefined) return type;
  this.#judgeGiving(type);
  root.fixIn(type, this.#settlingOf(), site);
  return fixedIn(type, root.reading);
}
// readReceiver, joining branch
const read = context.expression(access.target);
const found = named({ type: read });
if (meansSomething(found) || !context.scopes.holds(read)) return { ...asGiven(read), members: found };
const type = context.scopes.settledNow(read, link);
return { ...asGiven(type), members: named({ type }) };
// calledValue, joining callee
const value = context.expression(callee);
const now = context.scopes.holds(value) && (value.kind !== 'nominal' || computedTypesIn(value).length > 0);
return { type: now ? context.scopes.settledNow(value, node) : value };
```

### Failure classes

Counts are failing tests (a conformance file usually fails 2 tests: markers + its suite/outcome).

**1. Bare variable, no head (member lookup)** — E1: ~10 tests directly; fixed by E3.
- `same(xs, ys).includes(none)` (`04-types/02-unions/conversion-agreement.ista` l.61, `fn same<T>(a: T, b: T) -> T`) → 5214 "T has no field or method 'includes'".
- `String(same([maybe, none]).length())` (`08-generics-and-traits/01-generics/decided-arguments.ista` l.69) → 5214.
- template `${valueOf(Ok(5), 0)}` (`11-control-flow-and-patterns/03-patterns/variant-facts.test.ista` l.28, `fn valueOf<T>(r: Result<T, String>, other: T) -> T`) → 5060 "no 'toString' takes T" (the template's implicit `toString` receiver joins too).

**2. Head known, open type argument fails `self`** — E1: std prelude broke, cascading.
- `/std/prelude` `flatMap`: `self.map(f).flat()` (`src/stdlib/prelude/prelude.ista` l.921) → 5214 "Array<U> has no field or method 'flat'". Cascade: `std-modules.test.ts`, `std-lowering.test.ts` (Unreachable: lowering a MemberAccess in a module with a mistake), all 5 `combinations` widerArray cases, `proposal-20-filled-parameter.test.ts` ×3, `variant-calls.test.ts`, `tree.test.ts` timeout, `separation-messages.test.ts`, `comprehensions.test.ts`. All fixed by E3.
- `[0, 1, 2].map(fn(i: Int) -> String: …).join("")` (`04-types/02-unions/relations.test.ista` l.119) → 5214 'join'; fixed by E3.

**3. Ordering: the variable waits on a postponed lambda** — survives E3, fixed by E4 (`#judgeGiving`).
- `[twice.a, twice.m].map(fn n: `${n}`).join(",")` (`05-declarations/02-structs/comprehensions.ista` l.39; also `local-uses.ista` l.45, `transient-variables.test.ista` l.37, `field-comprehensions.test.ista` ×3, `converts-items-…-witness-takes.test.ista` l.10) → E3 still 5214 'join': `U'`'s only bound is the unjudged lambda, so `fixIn` leaves it open.
- `[submitted, …].map(fn(n: Int): String(n)).join(" ")` (`06-functions/05-trailing-lambdas/trailing.ista` l.77) → E3: 5001 "Expected fn(Int) -> Never, found sendable fn(Int) -> String": settling fixed `U'` to `Never` before the lambda was judged — a wrong commitment, not just a miss.

**4. Callee is an open function type** — value calls; survives E3, fixed by E4 (settle non-nominal callee).
- `logged(area)(2, 5)` (`08-generics-and-traits/01-generics/packs-at-the-edges.test.ista` l.23, `fn logged<...A, R>(esc f: fn(...A) -> R) -> fn(...A) -> R`) → 5086 "These arguments fill a pack of A, not (Int, Int)".
- `setups(withOuter, withInner)(async fn(env: (String, String)): …)` (`18-testing/00-testing/setups.test.ista` l.25) → 5001 "Expected ista async fn((A, B)) -> Unit, found …": `valueParameterTypes` passes the open parameter type as the lambda's expected type; `applyValueCall` treats only arguments, never the callee, as scope-held.
- `mkDefault()()` (`09-marks/02-mark-parameters/invalid-settling.ista` l.154, `M fn mkDefault<M: Persistence = Never>() -> Fn<(), Int, M>`) → 5606 "calls M a function value; declare it 'M fn'": `checkCallKind` reads the open mark.

**5. Diagnostics changed** — survives E4.
- `mkNoDefault()()` (same file l.156): base reports the marked 5100 only; E4 adds 5606 because `fixVariable` leaves an unbounded `M'` open (no error-settle as `OpenLocals.settleNow` does).
- `try { x } catch fn e: 0` (`12-errors-and-panics/00-errors-and-panics/try-catch.ista` l.137): base marked "No 'op_call' takes (Tried<T?, Never, RowOf<T?>>, _)"; E1 changes it to "(Tried<T?, ?, RowOf<T?>>, sendable fn(?) -> ?)".
- repro g, `id(Bag{label: "x"}).put([1])`: 5100 + 5214 "T has no field or method 'put'" in every run: fixing `T'` needs `Bag`'s own `T2'` fixed first (`settledBefore`), which nothing bounds yet, so nothing is fixed. Settling only the head would be needed.

**6. `try {…} catch` over a future or with Result-row inference (not root-caused)** — all 25 non-environmental E4 failures.
`try { … }` is `try<W, M>(work: Fn<(), W, M>) -> Tried<W, M, RowOf<W>>` and `catch fn e: …` is `op_call` on `Tried` (`src/stdlib/_attempts/_attempts.ista` l.23-74; rows chosen by the literal `R`, `RowOf<W>` a `match` alias). With the callee joined:
- `live async fn b1() -> Int: await try { await lengthLater("") } catch fn e: 0` → 5002 "No 'op_call' takes (Tried<Future<Int, Live>, Live, RowOf<Future<Int, Live>>>, sendable fn(?) -> ?)" (E1, E4).
- `fn a() -> Result<Int, String> | Bool: try { Ok(parsed("")? + 1) } catch fn e: true` → E4 5002 with `Tried<Result<Never, String>, Never, …>`: `Ok`'s `T` fixed to `Never` by settling now (ordering, as class 3).
- Control: `const t = try { await lengthLater("") }` then `await t catch fn e: true` checks clean; `try { parsed("") } catch fn e: 0` and `try { found("") } catch fn e: 0` check clean under E4.
- Files: `try-catch.ista` (12 sites), `try-catch-forms.test.ista`, `functions.test.ista` l.110, `scope-teardown.ista`, `callbacks.test.ista`, `losers-released.ista`, `select-combined.test.ista`, 7 files in `16-lifetimes-and-disposal/00-lifetimes-and-disposal/`, `outcome-after-cleanup.ista`, `awaitables.test.ista`, `runtime/host/context-constants.test.ts`, `instance-ends.test.ts` ×2. Whether the printed `RowOf<…>` is an unreduced computed type or the alias's written form (substitution keeps both, `types/parts/substitution.ts` l.71-77) was not settled.

**7. Optional chains (E5, and E1 untested by the suite)** — the `!continues` guard is asked before the target is checked.
`OptionalChains.continues(node)` is true when the step is `?.` or `this.#carried.has(step.target)`; `#carried` is set only once the target was read through `linked`. `readReceiver` asks it *before* reading the target, so a target that is itself a `?.` link (or follows one) reads as not continuing, joins, ends its chain there (wrapped `T?`) and the outer method sees an optional:
- E5: `h?.p.m()`-shaped receivers → 5409 "Pixel? is optional: reach inside it with '?.'" (`04-types/02-unions/conversion-chains.ista` l.27, `expected-through-optionals.ista` l.22, `05-declarations/04-shared-structs/shared-structs.ista` l.48, `values-invalid-shared-structs.ista` l.35 (replacing the marked 5210), `10-expressions-and-operators/04-optionals/optional-chain-types.ista` l.66 (replacing 5210)).
- E1 (calls only), not caught by any quick test: `fn a(b: Box?) -> Int?: b?.inner().get()` → 5409 "Box? is optional" at `b?.inner()`; base clean. Coverage gap.

**Crashes:** none (one lowering `Unreachable` in E1 was a cascade of the prelude diagnostic). **Timeouts:** `tree.test.ts` (E1), `formatter/whitespace.test.ts` (E3) — machine under load from other worktrees' runs; not reproduced.

## 4. Chains

- A method-call link's receiver goes through `readReceiver` like any other: `a.b(x).c(y)` — outer call
  `c`'s `calledValue` → `readReceiver` → (not joining) `chains.target(context, outer)` →
  `chainStepOf(outer)` (`syntax/expressions/access/chains.ts` `callStepOf` l.77: target `a.b(x)`) →
  `context.settled(a.b(x))`: a suspended read, so `a.b(x)` opens and settles its own scope, reading its
  receiver `a` the same way. Each link is its own scope today; links are read inner-first, before each
  outer link's arguments (source order).
- Joining a call link (E1) puts `a.b(x)` in the outer call's scope, recursively: a chain of method calls
  becomes one scope down to the first non-call link (field, index, tuple element, `->`, which still go
  through `chains.target` and settle) or `?.` link. Repro d (`Bag{…}.chain([]).put([1])`) checks clean
  under E1.
- A call continuing an optional chain is checked in `scopes.isolated` (`calls.ts` l.84), but its
  receiver was read before isolation. Optional links must keep `chains.target` (it records the chain's
  base, `#bases`/`#carried`); the current guard can't tell (class 7). `syntax/.../chains.ts`
  `isOptionallyChained(node)` is a syntax-level test that exists.

## 5. Spec text

- §6.2 (`docs/spec/06-functions/02-methods-and-static-functions.md`): "Calling a struct or shared struct
  value, `value(args)`, resolves `op_call(value, args)` by the ordinary overload and argument-dependent
  rules (§13.1). … The receiver is evaluated once, before the written arguments." and "A method can also
  be called as a plain function: `push(&s, 3)` is the same call as `s.push(3)`." The phrase "a receiver
  and its plain call choose alike" is **not** in the spec; it is in `method-receivers.ts`'s banner and
  `docs/work/done/tree-inference/design.md` § Literal callees and receivers. "Evaluated once, before the
  written arguments" is evaluation order; nothing in §6.2 says the receiver is typed alone.
- §8.1 (`docs/spec/08-generics-and-traits/01-generics.md` l.25, "One expression, one inference"): "A
  generic call, a literal naming its type, or a collection literal passed straight to a call doesn't
  settle alone: its type parameters are inferred together with the call's, the outermost expression's
  settling them all". P2's sentence: "A struct literal called or given a method joins its call alike, as
  the receiver it is (§6.2): `Bag{label: "n"}([1, 2])` and `Bag{label: "n"}.put([1, 2])` give `Bag` its
  `Int` as `op_call(Bag{label: "n"}, [1, 2])` and `put(Bag{label: "n"}, [1, 2])` do." Same paragraph,
  mid-scope choices: computed results "settled first by what it is given, a lambda passed to it checked
  first" (`scopeOf`), and "A call choosing among functions reads what only a default decides of what it
  is given as that default" (`pickArr(empty())`).
- §8.1 (same file): "A method's `self` parameter … gives its type parameters exactly in both method and
  ordinary calls … Where `xs`'s type arguments are still decided by its uses (§7.1), the receiver gives
  them as they are".
- §7.1 (`docs/spec/07-variables-and-references/01-variables.md` l.24, locals only): "A choice that needs
  them now, a member of an element, an operator, a test or `==` on one, takes what the uses so far
  settle them to, and asks for the type where nothing has yet." No equivalent sentence for a scope's
  (call-nested) variables: not found.
- Not found in the spec: any rule that a callee or receiver is settled before its call.

## 6. Quality notes

- **Double standard, callee reads**: four ways a callee is read — `Identifier` via `expression`
  (boundary, no `locals.choosing`), struct literal via `expression` (joins), other via `settled`
  (`callee-reads.ts` l.89-91), namespace-qualified variable via `checkValueCall`'s default parameter
  `context.expression(callee)` (joins as MemberAccess). Hidden read in a default parameter value.
- **Dead branch**: `calls.ts` `calledBy` `default: return checkValueCall(context, call, callee)` (l.141)
  is unreachable (see §1).
- **Two settle-now mechanisms**: locals (`Locals.settledNow`/`choosing`/`holdsOpen`) and scope
  (`Scopes.fixDefaults`, private `ConstraintScope` fixes); three "retry after settling" sites:
  `methodsFor` (locals), `chooseCall` (locals), `chosenCall` (scope defaults). A scope settle-now added
  beside them would be a fourth shape for one rule (§7.1's "choice made now").
- **`methodsFor`'s retry skips fields/getters**: only methods are re-looked-up after `settledNow`;
  `readReceiver`'s `members` (fields, getters, keyed) stay as found on the open type.
- **Syntax-keyed exception**: `joinsItsCall` is a kind test beside the scope protocol's own placement
  table (`scope-protocol.ts` `standings`); the review of P2 already named it ("P2 adds a syntax-keyed
  exception to that exception").
- **Guard ordering bug-in-waiting**: `readReceiver`'s `context.chains.continues(link)` is asked before
  the target is read, so it can't see a target that is itself a chain link (class 7); harmless today only
  because struct literals are never links.
- **Value calls ignore an open callee type**: `applyValueCall` keys scope joining on arguments only;
  `valueParameterTypes` and `checkCallKind` read open callee parts as final.
- **`fixVariable` silent miss**: `system/fixing.ts` `fixVariable` does nothing when `settleOne` gives
  undefined; `OpenLocals.settleNow` reports and error-settles; a scope version would need its own policy.
- File sizes: `calls.ts` 295, `value-calls.ts` 307, `constraint-scope.ts` 385 (near the 400 limit; a
  `settledNow` plus reporting would push it over), `body-scopes.ts` 352.
- Test gap: no quick test covers `b?.m().n()` with a non-optional method chain after `?.` reaching a
  joined receiver (class 7, E1).
