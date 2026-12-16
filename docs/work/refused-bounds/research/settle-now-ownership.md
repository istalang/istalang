---
description: Q246 raw research on who owns a local's open variable while a constraint scope is open. Covers copy vs share between OpenLocals and ConstraintScope, what `locals.settledNow` mid-scope does and fails to see (with repros), each settle-now caller, the two retry paths, and fixing.ts vs OpenLocals.settleNow. Read before unifying the locals' and the scope's "settle now".
status: active
last_updated: 2026-12-16
---
# Settle-now ownership: raw findings

This file holds evidence, not a design. Repros ran from a scratch folder with
`node --import scripts/ista-text-hook.ts src/cli/main.ts check x.ista` at HEAD `25d0b8890`. Some claims
were confirmed with temporary `console.error` probes in `constraint-scope.ts`, `open-locals.ts` and
`body-locals.ts`. All of them are reverted, so `git diff -- src` is empty.

Paths are under `src/compiler/checker/` unless they are absolute.

## 1. How a local's variables live inside an open scope

**The scope copies the locals' system; nothing shares it live.**

- `OpenLocals.#root` is `new Inference([], fitting, undefined, { notesConflictingUses: true })`
  (`wiring/body/scopes/open-locals.ts` l.89).
- `OpenLocals.copy()` is `new Inference([], fitting, undefined, { copying: this.#root })` and does not
  pass `notesConflictingUses`, so the copy gets `false`.
- `ConstraintScope` constructor: `this.#root = locals?.copy()` (`constraint-scope.ts` l.83-86).
  `BodyScopes.#newScope` passes `locals.held` (`body-scopes.ts` l.153).
- The copy is `ConstraintSystem` constructor → `this.adopt(copying)` (`types/inference/system/index.ts` l.149).
  `adopt` copies three things:
  - `VariableTable.adopt`: the same `OpenKey` keys mapped to the same `CallVariables`, plus the
    `#given`, `#atTop` and `#heldOpen` entries (`system/variable-table.ts` l.89).
  - `BoundStore.adopt`: `copyInto` of `#bounds`, `#related` and `#admitting`. The maps are new, but the
    `VariableBounds` and `Bound` values are the same objects (`bounding/bounds/index.ts` l.126, l.453).
  - `MatchNotes.adopt`.
- **So a local's variable has the same key in both roots.** Its bounds are a snapshot taken when the
  scope opens. After that the two roots diverge until they are synchronized explicitly.
- Candidates add a third system. `choose(..., { scope })` gives each candidate a copy of the scope's root,
  and the chosen one is merged back with `Inference.commitTo` → `scope.#system.adopt(candidate)`
  (`types/inference/infer.ts` l.96).

**Locals to scope: `shareWith`.**

- `ConstraintScope.includeLocals(locals)` (l.89): if the scope has no root yet it takes `locals.copy()`,
  else it calls `locals.shareWith(this.#root)`.
- `shareWith` is `this.#root.handBackTo(scope, this.held(), (type) => type)`. It reuses the copy-to-base
  `handBack` primitive in the reverse direction.
- `includeLocals` is called only from the `InScope` closure that `BodyScopes.here()` returns
  (`body-scopes.ts` l.75-80). Its users are:
  - `checkBlock`: the tail of a block with more than one statement (`constructs/statements/statements.ts` l.76);
  - `returns.ts` l.145 and l.165;
  - `agreement/shared-instances.ts` l.61.
- Postponed judging, `whenSolved`, `whenJudged` and member `complete` use `seams.here()`, which is a plain
  `Here` (`scopes/here.ts`) with no `includeLocals`.
- So `shareWith` exists to show statements inside a scope the new locals they declare. It does **not**
  push a mid-scope `settleNow` into the copy.
- Probe: in `outer(xs[0] + 1, apply(0, fn x: x))` the outer scope's root still had the local's variable
  unfixed at `#solve`, even though a lambda had been judged in that scope.

**Scope to locals at settle: `takeBack`.**

1. `ConstraintScope.#solve` (l.208) runs `root.solveJointly(settlingOf, held ∪ opened)`. Held variables
   "stand for themselves": `Solution` maps each to its own variable (`system/solution.ts` l.44).
2. It then calls `locals.takeBack(root, opened, settlingOf)`, which runs
   `scope.handBackTo(locals.#root, opened)` → `ConstraintSystem.handBack` (`system/index.ts` l.320):
   - `VariableTable.handBack` copies the calls of the `opened` variables. For each base variable that has no
     given type yet, it gives the copy's given type, mapped as solved. Then it runs `holdOpen(opened)`.
   - `BoundStore.handTo` runs for every base variable. It hands back only the bounds that are not the same
     object as the base's, each mapped by the scope's `solved`, so the scope's own variables are
     substituted away. It hands back the equality if it differs, and relations to other held
     variables. It calls `into.add(...)` and ignores the result.
   - `notes.adopt`.
3. `takeBack` sets `#settlings` for the `opened` variables from the scope's `settlingOf`.

**One semantic gap in the copy: the `notesConflictingUses` flag is not copied.** Same conflicting
use of a local, two diagnostics, depending on whether the equality was in the copy when matching ran
(`fn h<A>(n: Int, ys: &Array<A>, a: A) -> Int`, `fn ints(ys: &Array<Int>) -> Int`):

```
let xs = [] ; ints(&xs) ; h(1, &xs, none)    → 5100 "Can't infer 'A' for 'h'"     (equality in the copy)
let xs = [] ; ints(&xs) ; xs.push(none)      → 5310 naming `ints(&xs)`            (locals' root)
let xs = [] ; xs.push(1) ; const k = xs[0] + 1 ; h(k, &xs, none)   → 5100
let xs = [] ; xs.push(1) ; h(xs[0] + 1, &xs, none)                → 5310 "a choice made now settled it as Int"
```

The last two lines are the same program with `k` inlined. In the inlined form the fix happened after the
scope copied, so the copy never had the equality, and the conflict only appears in the locals' root
after the hand-back.

The split also depends on the callee's shape. With `ints(&xs)` first:

| call | parameters | diagnostic |
| --- | --- | --- |
| `j2(&xs, none)` | `fn j2<A>(ys: &Array<A>, a: A)` | 5100 |
| `j3(&xs, none, 1)` | `fn j3<A>(self: &Array<A>, a: A, n: Int)` | 5310 |
| `xs.j3(none, 1)` | same as above | 5310 |
| `push(&xs, none)` | `push` | 5310 |

Not root-caused. Likely cause: `choiceOf`'s noted retry (`resolution/applying/applied-call.ts` l.221)
notes only a refusal made at `VariableBinding.#added`. A `self` parameter is given the local's variable
directly, while a plain `&Array<A>` reaches it through propagation in `BoundStore`.

## 2. `locals.settledNow` while a scope is open

**The scope's copy does not see the fixed equality.**

- `OpenLocals.settleNow` writes only to `#root`: the `#readByChoices` match, then `fixIn` → `fixVariable`
  → `fixAs` (an equality, `chosen`, at the site).
- The open scope's copy keeps the old bounds until one of two things happens:
  - a `BodyScopes.here()` resume runs `shareWith`. Even then `into.add` may refuse the equality and
    nothing notes it;
  - the scope hands back at settle. The fix is then checked against what the scope learned, inside the
    locals' root.
- Probe on `outer(g(&xs, none), xs[0] + 1)`: the outer scope (members `g`, `outer`) had the local's
  variable unfixed at `#solve`.

**Latent bug: `settleNow` cannot see uses the open scope has already taken.** §7.1 says a choice "takes
what the uses so far settle them to". `settleNow` reads only the locals' root, but a use made inside the
enclosing open scope lives only in the scope's copy until the hand-back. Repros
(`fn g<A>(ys: &Array<A>, a: A) -> Int`, `fn g2<A>(ys: &Array<A>, f: fn() -> A) -> Int`,
`fn outer(a: Int, b: Int) -> Int`):

| program | result | same program split into statements |
| --- | --- | --- |
| `let xs = []`<br>`outer(g(&xs, "s"), xs[0].length())` | **5300** at `[]` ("needs an expected type") | `const a = g(&xs, "s")`, then `outer(a, xs[0].length())`: clean |
| `let xs = []`<br>`outer(g2(&xs, fn(): "s"), xs[0].length())` | **5300** at `[]` | `g2(&xs, fn(): "s")`, then `xs[0].length()`: clean |
| `let xs = []; xs.push(1)`<br>`outer(g(&xs, none), xs[0] + 1)` | **5310** at `xs[0] + 1`: "This use gives Int, where an earlier use gave None" | `const a = g(&xs, none)`, then `outer(a, xs[0] + 1)`: 5016, `+` on the settled `Int?` |

- Row 1, the receiver case: `xs[0].length()` is a `Call` joined to `outer`'s scope, which is current.
  `methodsFor` (`constructs/expressions/calls/method-receivers.ts` l.152) runs `settledNow`. The locals'
  root has no bound for the variable, so the result is 5300 and the variable is settled as the error type.
- Row 2 adds an unjudged placeholder: the lambda that gives the variable is not even judged yet, which is
  class 3 of `q246-callee-receiver-joining.md` applied to locals.
- Row 3, the operator case: `+` is `Binary: boundary` (`scope-protocol.ts` l.100). It is checked with the
  enclosing scope suspended, not closed. The choice reads `Int`; the scope's `None` reaches the locals'
  root only at hand-back. The error is reported, but it is the wrong one: it is reported at the choice,
  and with all uses so far it should have read `Int?`.

**Can the scope solve the local's variable differently from what `settleNow` fixed, and get away with it?**

- Not found. The scope never solves a held variable: it is passed as `open` to `solveJointly`.
- Whatever the scope learned is handed back as bounds into the locals' root, which holds the fixed
  equality, so a disagreement becomes a 5310 at locals settle (row 3, t5).
- Unsoundness was not reproduced. The failure mode is a premature or wrong choice: 5300 where the code is
  fine, or 5310 in place of the choice's own error.

**The scope also settles a local's variable itself, in its copy, on a second path that skips `settleNow`.**

- `ConstraintScope.#judge` (l.272) runs `root.fixIn(waitedOnBy(expectation), settlingOf)`. `fixVariable`
  first fixes `settledBefore(variable)`, which can include a local's variable.
- Repro (`fn apply<A, B>(a: A, f: fn(A) -> B) -> B`):

  ```
  let xs = [] ; xs.push(1) ; const r = apply(xs[0], fn x: 0) ; xs.push(none)
    → 5310 at xs.push(none): "where an earlier use gave Int", naming xs.push(1)
  let xs = [] ; xs.push(1) ; const r = take(xs[0]) ; xs.push(none)                     → clean
  let xs = [] ; xs.push(1) ; const f = fn(x: Int?) -> Int: 0 ; const r = apply(xs[0], f) ; xs.push(none)  → clean
  ```

- A probe confirmed that `#judge`'s `fixIn` moved the local's variable from unfixed to fixed in the copy.
  `takeBack` then hands that equality to the locals' root.
- Compared with `OpenLocals.settleNow`, this path differs in four ways:
  - the fix is siteless: `fixedBound` with no `site` has no `chosen`, so the report names "the earlier
    use" rather than the choice;
  - no `#readByChoices` step runs;
  - nothing reports 5300 or settles the variable as the error type;
  - it uses the scope's `settlingOf`, which gives `settlesFreely` for any non-member, not the locals'
    `#settlings`.
- The same applies to `#reducedFirst` (l.360), `#readyOf` → `fixToward` (l.259) and `fixDefaults`
  (`defaultsIn` over `reachedFrom`). Each fixes whatever variable of the root it reaches, a local's
  included.

**The scope counts a local's variables as its own.**

- `ConstraintScope.holds(type)` is `root.mentionsVariables(type)`, and the copy has the local's variables.
  So `Scopes.holds(Array<T'>)` is true for a local's `T'`.
- In `resolveCall` (`resolution/calls/resolve/index.ts` l.122-133), `openArguments` and `meetsScope` count
  an argument that holds only a local's variable as open in the scope. That sends it to `fixDefaults` and
  `reportUnmade`.
- `Locals.holdsOpen` and `Scopes.holds` overlap on exactly those variables.

## 3. Callers of `locals.settledNow` and `locals.choosing`

"Scope open" here means a constraint scope is current, or is suspended around the read (`#around`):
`settled` and `placeType` run `scopes.suspended`, which keeps the enclosing scope alive and its copy
stale.

| caller | runs while a scope is open? | can see a scope-owned variable? |
| --- | --- | --- |
| `contexts/use-site.ts` l.94 `bodySite().settled` → `conformance.ts` l.138 `chosenNow` → `complete.ts` `settledWhereConstrained` | Yes. `applyCall` completes at once inside the current scope (implicit and operator calls, `postponed.ts` l.246). A joined call completes in `scope.settle` after `#solve` and `takeBack` (fresh for its own scope), but an enclosing scope can still be suspended around it. | Rarely. The type arguments are solved by the completing scope, so its own variables are gone and only held locals stay open. An immediate `applyCall`'s type arguments can mention the current scope's variables; `settledNow` passes them through unchanged. |
| `resolution/applying/applied-call.ts` l.143 (`chooseCall` retry) | Always. Every written call chooses inside its scope, its own or one it joined. | Yes. An argument such as `f(mk(), xs)` mixes the scope's variables with the local's. Only the local's are fixed; the scope's stay open in the retry. |
| `constructs/expressions/operators/decided-conditions.ts` l.56 (`==`) | Yes. `Binary` is a boundary, so it is checked suspended inside any enclosing scope. | Its sides are read with no scope current, so they hold no variable of the enclosing scope, unless a lambda parameter's type does (next rows). |
| `constructs/expressions/calls/method-receivers.ts` l.153 (`methodsFor` retry) | Yes, with the scope current: a method call joins the enclosing call (row 1 of §2). | The receiver is read via `chains.target` → `settled`, so its own scope is solved. It can still hold an enclosing scope's variable through a lambda parameter. The `joinsItsCall` struct-literal branch reads it in the scope, but a nominal head is found first. |
| `wiring/body/scopes/body-locals.ts` l.86 `choosing`, through `BodyContext.settled` (`body-checker/index.ts` l.214) and its callers: `match.ts` l.60/l.123, `select.ts`, `propagate.ts`, `indexing.ts` l.53, `optionals.ts` l.76 `chains.target`, `field-passes.ts`, `call-arguments.ts`, `joining-literals.ts`, `callee-reads.ts` l.91, `desugaring/index.ts` | Yes: `settled` runs the read suspended inside any open scope. | **Yes, observed.** In `apply(mk(), fn x: x.length())` the lambda parameter `x` has the outer scope's variable `A`. `chains.target` → `settled` → `choosing(A)`, and `holds` is false, so it is passed through: 5214 "A has no field or method 'length'". |
| `constructs/patterns/walk/index.ts` l.127, `patterns/walk/taking/taking.ts` l.93 (`choosing`) | Yes: `Match` opens, so a `match` passed as an argument is in the caller's scope, and `let` destructuring can sit inside a block expression in a scope. | Same as the row above: a subject typed by a lambda parameter of a scope variable. |
| `constructs/expressions/access/optionals.ts` l.150 `checkNullish` (`choosing` on `context.expression(left)`, read in the current scope, not settled) | Yes. | It could in principle. `same(a, b) ?? 0` checked clean with no scope variable reaching `choosing`. |
| Not `settledNow` but the same seam: `constructs/expressions/control/await.ts` l.124 `locals.exactly` | Yes. | It equates in the locals' root only, so the copy stays stale, as in §2. |

In every case `BodyLocals.settledNow` guards on `#locals.holds(type)`. `OpenLocals.settleNow` fixes only
the variables its own root knows (`openIn` over `#root.reading`) and returns
`fixedIn(type, #root.reading)`. A scope variable is never touched; it is passed through unchanged. The
scope's own variables can sit in the locals' root only after a `takeBack` (`opened`), when they are
locals.

## 4. The two retry paths

They nest. `chosenCall` (`resolve/index.ts` l.186) runs `chooseCall` (`applied-call.ts` l.126), which
runs `choose`, then `choiceOf` noted, then the locals retry.

| | `chooseCall` locals retry (l.138-149) | `chosenCall` `fixDefaults` retry (l.197-201) |
| --- | --- | --- |
| Trigger | not chosen, and an argument `locals.holdsOpen` | not chosen, `openArguments` (`scopes.holds`, which counts locals too, see §2), and `fixDefaults` fixed something |
| What it settles | every held local variable in the argument types, by §8.1's full steps (`fixVariable`, `settleOne` with the local's `#settlings`), after `#readByChoices` | only variables that are bounds-free, relation-free and unfixed and that have a default (`defaultsIn`, `system/reading.ts` l.86); bounded ones are untouched |
| System | the locals' `#root`; the open scope's copy does not see it | the scope's root, which may be a copy holding a local's variable, settled there with `settlesFreely`, so usually no default |
| Fix | equality at `request.node`, `chosen: true` | `fixAs(variable, type)`, siteless |
| Undecidable | 5300/5100 reported, settled as the error type; the retry is then `none` with an empty report | nothing; no retry |
| Retry input | the arguments' types substituted (`settled` array) | the same types; candidates re-copied from `scopes.root`, so they read the fixes through the system |
| Spec | §7.1 "a choice … takes what the uses so far settle them to" | §8.1 "A call choosing among functions reads what only a default decides of what it is given as that default" |

**Could they be one rule ("settle what this type holds, then retry")?**

- They share the shape: fail, settle the variables the arguments hold, choose again.
- They differ in four parameters: which variables (all by uses so far, or only those a default alone
  decides), which system, the reporting policy, and how the retry sees the fix (substituted types or
  re-reading the system).
- The spec gives the two owners different policies: locals take uses so far, scope variables take only
  defaults.
- A single rule would have to take the policy from whoever owns the variable, and that needs ownership
  decided first. Today the scope's root also holds the locals' variables, so `fixDefaults` can reach a
  local's variable with the wrong settling.

Bug found next to the retry (`resolution/calls/resolve/explanations.ts` l.104):

- The report of the retried choice uses `applicationOf`'s `none` closure, which captured the unsettled
  `CallRequest`. So the operator message names the variable, not what it settled to:

  ```
  let xs = [] ; xs.push(1) ; xs.push(none) ; const k = xs[0] + 1   → 5016 "'+' isn't defined for T and Int."
  let xs: Array<Int?> = [] ; const k = xs[0] + 1                  → 5016 "'+' isn't defined for Int? and Int."
  ```

- This contradicts the TSDoc on `methodsFor` ("so a report names what it settled to"). The settled types
  live in `CallApplication.arguments`, while the report reads `CallRequest.arguments`: two
  representations of the same arguments.

## 5. `fixing.ts` vs `OpenLocals.settleNow`

**Already shared.**

- The fixing core. `settleNow` → `Inference.fixIn` → `ConstraintSystem.fix` → `fixVariable`
  (`system/fixing.ts` l.51): `settledBefore` order, `settleOne` over `fixedSubstitution`, and
  `Fixing.fixAs` (an equality, `chosen` when a site is given).
- The scope's `#judge` and `#reducedFirst` call the same `fixIn`.

**In `OpenLocals.settleNow` only.**

1. The `#readByChoices` pre-step: it matches the variable with the opaque `let`'s bound before fixing.
2. A check after fixing, `openKeysIn(fixedIn(type, reading))`, then `#reportUnsettled` (5300 at the
   literal, 5100 at a call, 5310 for conflicting uses) and `settleAs(errorType)`.
   `fixVariable` silently leaves a variable open when `settleOne` gives `undefined`; Q246 failure class 5
   (`mkNoDefault()()` gaining 5606) comes from that.
3. The per-variable `#settlings` map as `SettlingOf`. The scope rebuilds its own from members on every
   call (`Inference.settlingsOf(this.#members)`), with `settlesFreely` for anything else.

**Duplicated in shape.**

- "Fix, then read fixed" (`fixIn(...)`, then `fixedIn(type, root.reading)`) appears in `settleNow`,
  `#reducedFirst` and `#judge`.
- The variable selection differs:
  - `settleNow`: every variable in `type`;
  - `#reducedFirst`: `formDecidedBy(part)`, guarded by `isBoundedIn` and `!waitsOn`;
  - `#judge`: `waitedOnBy(expectation)`.
- Ordering before fixing exists only in the scope: `#judgeGiving(waited)` in `#reducedFirst`. Locals have
  no such step, and they cannot judge the scope's placeholders that would bound them (§2 row 2).
- Reporting an undecided variable exists only in locals: `#reportUnsettled` and `#reportUndecided` are
  private to `OpenLocals`. Q246's E4 prototype would have needed a copy of them for the scope.

## 6. Quality notes

- **Mirrored state.** A local's variable lives in two or three systems: the locals' root, each open
  scope's copy, and each candidate's copy. They are synchronized by hand at three points: `copy` at open,
  `shareWith` only on `BodyScopes.here()` resumes, and `handBack` at settle. Neither direction is
  synchronized after a `settleNow`, `exactly` or `bound` that runs mid-scope. This is the root of the §2
  bugs.
- **Double standard on conflicts.** The same refused use of a local gives 5100 or 5310 depending on
  whether the bound was in the copy, and on whether the match reaches the variable directly or through
  propagation (§1 table). The copy drops `notesConflictingUses`.
- **Double standard on settling a local.** It happens through `settleNow` (sited, `chosen`, reported,
  `#readByChoices`, the local's `#settlings`). The scope's `#judge`, `#reducedFirst`, `fixToward` and
  `fixDefaults` also do it in the copy: siteless, unreported, `settlesFreely`, with the equality handed
  back as a plain use.
- **Overlapping predicates.** `Scopes.holds` and `Locals.holdsOpen` are both true for a local's variable
  inside a scope, so "open in the scope" means two things (§2). `BodyScopes.fitsLater` asks `scopes.holds`
  first and so routes a local's variable through the scope inside one, and through `locals.writtenInto`
  outside one. That is consistent with the banner, but the predicate is implicit.
- **`shareWith` reuses `handBack` in reverse.** It walks every scope variable (`held = base.#calls.keys()`)
  on each resume. `handTo` ignores `into.add`'s result, so a refused bound is lost unnoted, in both
  directions.
- **Two `here`s.** `seams.here()` (a `Here`) and `BodyScopes.here()` (an `InScope`, which also runs
  `includeLocals`). Which deferred work brings new locals into a scope depends on which one a construct
  captured.
- **Unsettled report args.** `explainNone` reads `CallRequest.arguments` after the locals retry settled
  `CallApplication.arguments` (§4).
- **Unexplained.** Why `self` or a two-parameter `&Array<A>` call gives 5310 while `j2(&xs, none)` gives
  5100 (§1). The likely cause is that noting happens only in `VariableBinding.#added`, not on
  `BoundStore` propagation. Not verified.
- **Sizes.** `constraint-scope.ts` is 385 lines and `open-locals.ts` 295, which leaves little room to add a
  shared settle-now in either file without moving code out.
