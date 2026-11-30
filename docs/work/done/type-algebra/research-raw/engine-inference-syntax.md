---
description: how the checker infers and settles type arguments, defers checks, records locals' types, and parses and prints type syntax, on 2026-11-20 — read before implementing proposal 21's not-yet answers, use-site inference or type syntax
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [type-algebra, research]
---

# Inference, deferral, locals and type syntax: what exists

Scope: what proposal 21 (`docs/proposals/done/21-type-algebra.md`) Rules 2, 3, 5, 6 and implementation
notes 5, 8 and 10 would build on. Paths are under `src/` unless stated; checker paths under
`src/compiler/checker/` are written from `checker/`.

Evidence levels: **confirmed** = run through the built CLI (`node dist/cli/main.js check|fmt`,
`dist` built after the last `src` commit, dc96f70d), programs in appendix A; **read** = traced in
code; **inferred** = reasoning, stated as such. No design recommendations.

## 0. Answers up front

- **Use-site inference across statements: nothing exists.** A constraint scope lives for one
  outermost expression; every statement but a value block's tail (and a `return`) suspends it
  (`BodyChecker.statement`, `wiring/body/body-checker.ts:359`). A `let`'s type is fixed when its
  statement is checked (`checkVariableDeclaration`, `constructs/statements/variables.ts:186`).
  `let xs = []` is error 5300 at once (confirmed).
- **Within one expression, an empty literal is already settled by its siblings** (confirmed:
  `[[], [1]]` and `pair([], [2, 3])` with no expected type check). That is i2-scope's machinery:
  `[]` is a postponed placeholder, settled by `fixingToward`.
- **The bound/settle engine is reusable as is for the five steps**, mapped in 1.4: one store of
  lower/upper/equal bounds per variable (`BoundStore`), one settling policy (`settleOne`), marks
  settling to the least (`leastAllowed`, `settlesLeast`), early fixing for choices made now
  (`CallSystem.fix`, `fixDefaults`, `fixToward`). What is missing for Rule 3: a system that outlives
  a statement, record rewriting for declared types and every other table, and a bound's source
  site (to name "the earlier use").
- **"Not yet" exists nowhere.** The five deferred `true`s are in 4. The only three-valued answer in
  scope is `MetInstantiation = met | none | several` (relations-deep §1.8), which answers "which
  instantiation", not "decided yet".
- **Type syntax:** the type grammar has two levels (`union`, `postfix`); `&` exists only inside
  `any …`'s own loop and after `is`; `-` only starts a negative literal. `keyof(S)` already parses,
  as `keyof` of a parenthesized type, and `keyof(S, T)` as `keyof` of a tuple (confirmed); `any(X)`
  doesn't parse (confirmed). The bare `any` is already one node (`AnyType.traits`), with `?` over the
  whole.
- **Proposal 6's alias rename does not exist.** `ista fmt` and LSP formatting format a tree alone
  (`cli/commands/fmt.ts`, `editor/lsp/providers/formatting.ts`); the formatter layer may not import
  the checker (`.dependency-cruiser.mjs:77`), nor may `cli` (only `compiler/compile`). Proposal 6's
  plan (`docs/work/done/familiar-forms/plan.md`) starts after proposal 21 lands, so Rule 6's "as it
  renames aliases (proposal 6)" has no seam to reuse.

## 1. Inference variables and solving today

### 1.1 Pipeline

`Inference` (`types/inference/infer.ts:77`, speaks in parameter names) → `CallSystem`
(`system.ts`, one system per constraint scope, variables only) → `BoundStore` (`bounds.ts:82`) →
`VariableBinding` (`binding.ts:45`: `lower`, `upper`, `equal`, `join`) → `settle.ts` → `complete.ts`.
Reading without mutating: `system-reading.ts` (`tentativeOf`, `fixedByBounds`, `solvedIn`,
`defaultsIn`, `waitsOn`, `expectationOf`). Layer order (`.dependency-cruiser.mjs` `checkerLayers`):
`diagnostics` < `types` < `types/inference` < `types/traits` < `resolution` < … so inference sits
above fitting, unions and identity, and below traits and resolution.

Construction sites of `new Inference(…)` (read):
`resolution/choosing/applicability.ts:77` (a candidate, `copying` the scope),
`resolution/calls/resolve/written-expectations.ts:40` (tools: a call still being written),
`resolution/conformance/met-instantiations/witness-bindings.ts:55,140`,
`constructs/declarations/functions/clashes.ts:188` (overload clashes),
`constructs/expressions/collections/joining-literals.ts:181`,
`constructs/expressions/structs/literal-fields/index.ts:84`, `constructs/closures/returns.ts:218`
(a probe copying the scope), `rules/placeholders.ts:26`.

### 1.2 The variable

- **A variable is a shallow copy of its declaration**, a twin per (parameter, site):
  `twinOf` (`variables.ts:30`) makes `{ ...parameter }` and records it in a `WeakMap standing`;
  `standingFor(key)` (`variables.ts:40`) reads the declaration back, the one place the program
  meets a twin (`wiring/program/program-checker.ts:316,320,328`, `program-kinds.ts:78`).
  `CallVariables` (`variables.ts:68`) holds a call's twins: `variableOf`, `typeOf`, `parameterOf`,
  `freshened(type)` (declared → open), `restored(type)` (open → declared), `settlingFor(settling)`
  (asks the program in parameter names). A member parameter's variable carries its union
  (`within`, freshened).
- **A placeholder is a fake declaration kind**: `Placeholder { kind: 'Placeholder', node }`
  (`types/type/index.ts:226`), one of `ParameterKey`'s six members (`index.ts:213`: `TypeParameter
  | TraitDeclaration | FieldHeader | RestPattern | TypeAliasDeclaration | Placeholder`). Types
  reference variables as `TypeParameterType { kind: 'parameter', declaration }`, the same node as a
  rigid type parameter. `isPlaceholder`, `mentionsOnlyPlaceholders`, `mentionsAnyVariable`
  (`variables.ts:48–66`) tell them apart by `standing`.
- Printing: a placeholder prints `_`, the error type `?` (`types/type/type-text.ts:149–157`,
  `typeText` `case 'error'`). i2-scope §7: no record and no diagnostic ever shows a variable.

### 1.3 How bounds are collected

A bound is `Bound { type, advice, by: CallVariables | undefined }`; a lower one adds `fresh`,
`isShape`, `isApart` (`variable-bounds.ts`). `VariableBounds { equal, lower[], upper[] }`;
`Related { below, above }` links variables (`BoundStore.relate`, `bounds.ts:158`). **No bound
records the node or span that gave it** (read): `by` names the construct's `CallVariables`, which
keep no site.

Match kinds (`matching.ts`: `MatchKind = 'argument' | 'expected' | 'receiver'`, `Written =
literal | shape | apart`), entered through `Inference` (`infer.ts`):

| Method (line) | Role |
|---|---|
| `match(declared, given)` (116) | value fits as any value: given → lower, where it gives → upper |
| `matchLiteral` (125) | written literal: literal type where a literal of its base is expected, else base with `fresh` literal lower bound (§4.3) |
| `matchShape` (137) | struct literal's shape (§5.2) |
| `matchApart` (145) | collection item agreeing on no one type: bounds its own variable only |
| `matchExactly` (150) | `&`, a spread's items, invariant: equality |
| `matchReceiver(declared, given, byReference)` (158) | receiver: matched (exactly by reference), then every variable it met with an equality is **given** (`CallSystem.give`) — §8.1's "receiver gives its type parameters exactly" |
| `expect(result, expected)` (184) | expected type: advice only; records which variables stand at the result's top (`yields`) |

Relating as-is (`relate.ts` `relatedAsIs`, 62) dispatches: variable either side → `bindLower` /
`bindUpper` / `bindBetween`; no variables → `isAssignable`; unions → `fromUnionHolding`,
`intoUnionHolding`, `intoOneMember`; else `relatedByParts` → `fitsByParts` with
`partsRelation`. Equality: `equalTypes` (`equal.ts`). Marks and sendabilities: `orderedAsIs`
(`relate.ts:120`). Into `any`: `convertsIntoAny` → `relatedThroughProposed` (`relate.ts:269,282`).

Bounds agree on add (`BoundStore.addLower/addUpper/addEqual`, `bounds.ts:177,201,281`) via
`#agree` (316) and `#equate` (339): concrete pairs by `fits`/order; pairs mentioning open
variables by `constrain`/`equate` one level `#deeper` (357). Advice that disagrees stays apart for
settling (`#advised`).

### 1.4 Settling: §8.1's five steps in code

`settleOne(parameter, settled, view, settling)` (`settle.ts:204–247`) per variable:

```
decide(bounds) ?? decide(requirementsOf(bounds)) ?? settledBelow ?? settling.defaultOf ?? view.fallbackOf
decide = equal (non-advice) ?? expectedChoice (unless at the result's top, or a mark)
         ?? lowerJoin ?? (mark ? leastAllowed : upperChoice)
```

| §8.1 step | Code |
|---|---|
| 1. the type it must be exactly | `of.equal` when not advice (`settle.ts:229`); a given type (written, receiver) bypasses settling (`settleAll`'s `given`) |
| 2. the result's context (inside the result only) | `expectedChoice` (`settle.ts:320`), skipped where `view.isAtTop(parameter)` (from `yields`/`atTopOf`, `system-reading.ts:371`) or for a mark; picks the first consumer upper bound (`fromConsumer`) that `agreesWith` all bounds and `admits` |
| 3. common type of the lower bounds | `lowerJoin` (`settle.ts:338`) → `view.join` → `VariableBinding.join` (`binding.ts`) → `joinedLower` (`fillings.ts:63`: fresh literal widened unless an upper bound holds a literal of its base; member parameter: all `sameType`) → `commonType` (`types/unions/common-type.ts`), or `QualifierOrder.join` for marks/sendabilities |
| 4. an upper bound every other agrees with | `upperChoice` (`settle.ts:353`, first upper that `agreesWith`); for a mark, `leastAllowed` (`settle.ts:302`) instead |
| 5. its default | `settling.defaultOf(parameter, settled)` (`settle.ts:240`) |
| (beyond §8.1) | `settledBelow` (`settle.ts:249`): what related lower variables settled to, joined; `fallbackOf` (`notes.ts`): the error type or `Never` it met; else undefined → "can't infer" (`completeInference`, `complete.ts:57`; 5100 via `instantiateAt`, `resolution/conformance/conformance.ts:124`) |

Order across variables: `settleAll` (`settle.ts:91`) with `nextToSettle` (133): a variable whose
bounds mention nothing pending, related-from-below ones after their relatives; `waitedOn` (196).
Joint solve: `CallSystem.solve` (`system.ts:283`) ← `Inference.solveJointly` (`infer.ts:264`) ←
`ConstraintScope.settle` (`wiring/body/constraint-scope.ts:117`).

relations-deep §7.4 already notes: meet-like picks (`expectedChoice`, `upperChoice`,
`leastAllowed`, `tentativeOf`) take the **first** qualifying upper bound, so mutually fitting uppers
resolve by arrival order (inferred).

### 1.5 The defaults step

- `settlingOf(checker, declaration, parameters, admits)` (`complete.ts:33`): `defaultOf` →
  `defaultArgument` (`types/written/type-arguments.ts:73`), with what is settled so far.
- `settlingAt(site, signature)` (`resolution/conformance/conformance.ts:178`) wraps it with
  `admitting` (constraints, silent) and `kindsSettledAt` (below).
- `defaultOf` carries two more meanings: `kindsSettledAt` (`resolution/conformance/kind-settling.ts:29`)
  answers the least mark/sendability as a default; `openAgreement` (`rules/open-agreement.ts:79–82`)
  answers what producers agree on (`agreedDefault`, 40) as the "default".
- Early: `CallSystem.fixDefaults` (`system.ts:258`) reads `defaultsIn` (`system-reading.ts:237`):
  free variables (no bounds, no relations) fixed to their default so a call can choose now
  (`pickArr(empty())`), exposed as `Scopes.fixDefaults`.

### 1.6 Marks

- `QualifierOrder { bottom, below, join, settlesLeast }` (`types/type/mark-orders.ts:22`);
  `markOrder` (64, `settlesLeast: true`, join partial: `live`/`ista` → undefined), `sendabilityOrder`
  (78, `settlesLeast: false`, total). `QualifierParameter { order, mayBeBottom }` (`qualifierOf`,
  `types/properties/qualifiers.ts:37–40`).
- `settleOne`: a mark variable skips rule 2 and takes `leastAllowed` (bottom if `mayBeBottom`, else
  the equality, else an upper the others take) in rule 4's place (`settle.ts:223–234`). `viewFor`
  (289) makes `fits` the order.
- `kindsSettledAt` (`kind-settling.ts:29`): the callee's head mark (`Signature.kind`) defaults to the
  call site's `codeKind` where it can't be `simple`; any mark that may be simple defaults to
  `simple`; sendability to `sendable`.
- The call rule: `judgedCall`, `markMaking`, `leastMarkMaking`, `handledBy`, `checkCallKind`
  (`resolution/applying/call-kinds.ts`). A lambda's own mark is inferred per frame
  (`FunctionFrame.reliesOnKind`/`relyOnKind`, `constructs/closures/function-scope.ts:50–76`, read by
  `nested-types.ts:105`) — decided once its body is checked, a cross-statement decision for marks
  only.
- `holder()` is `M fn holder<M in Mark>() -> Holder<M>` (`stdlib/lifetimes/lifetimes.ista:26`); its
  `M` may be simple, so it settles at its own call to `"simple"`. `hold.it work()` in ista code then
  gives 5616 + 5607 for an ista **async** `work`, and only 5607 for a sync one (confirmed, A.3).
  Proposal 21's table row says 5616.

### 1.7 Choices made now

Existing early fixing, each through the system (read): `CallSystem.fix(variable, settlingOf)`
(`system.ts:234`, settles one variable after what it waits on, then `fixAs` adds an equality),
`Inference.fixIn` (`infer.ts:342`), `fixToward` (313, Kotlin-style fixing of what stuck
placeholders wait on: `fixing-toward.ts:24`), `fixDefaults` (327), `guided`/`guidedIn` (227/357,
rule 2 alone for a lambda's body), `tentativeIn` (290), `expectationOf` (295).
`ConstraintScope.#reducedFirst` (`constraint-scope.ts:246`) fixes what decides a computed result
(`N.Scope`, `S[K]`) as a member joins.

### 1.8 Scopes, placeholders, postponed members, open agreement

- **Contract** `contexts/scopes.ts`: `Scopes { isOpen, here, holds, root, commit, join, postpone,
  guided, fixDefaults, abandon, isolated, whenSolved, recorded }`; `ScopeMember { node, inference,
  settling, type, complete }`; `PostponedMember { node, inference, type, admits, standsAlone?,
  shape?, judge }`.
- **`ConstraintScope`** (`wiring/body/constraint-scope.ts`): `#root` is the first member's
  inference; others `commitTo` it (`commit`, 67; `Inference.commitTo`, `infer.ts:108`, →
  `CallSystem.adopt` → `BoundStore.adopt`, `bounds.ts:105`). `settle` (117): `#judgeAll` (ready
  placeholders first, `fixToward` when none is), `solveJointly`, then `#waiting` writes and each
  member's `complete()` with no scope current.
- **`BodyScopes`** (`wiring/body/body-scopes.ts`): `checking` (82) places a node by
  `placeOf`/`standingOf` (`scope-protocol.ts:116,128`, table `standings` at 76: calls, member
  access, index, struct/tuple literals, `if` with `else`, `match`, `select`, blocks open; names,
  lambdas, scalar literals, operators, `is`, `await`, comprehensions are boundaries; an empty
  collection literal is `decided`). `closed(expected)` (254) drops an expected type mentioning any
  call variable when no scope is current. `recorded(type, write)` (183) rewrites a record once the
  innermost open scope holding `type` settles (current or one around it).
- **Placeholders** (`rules/placeholders.ts`): `placeholderOf(context, node)` (21) mints a
  `Placeholder` variable in its own `Inference`, commits it, `expect`s it at the top;
  `freshLiteralOf` (42) for literals inside joining composites.
- **Postponed** (`constructs/expressions/postponed.ts`): `postponed` (65) makes a placeholder with
  `admitOpen(admits)`, `scopes.postpone`s a `judge` (lambda: `judgeLambda` 210; name:
  `judgeNamed` 229; else `check(known)`). `ownAdmits` (181): lambdas, names, variant calls,
  `struct{…}` with a comprehension, **empty `[]` and `[:]`** (`emptyArrayAdmits`,
  `emptyMapAdmits`, `collections/empty-collections.ts`). `memberBuilt` (114) picks the union member
  a value is built as.
- **Open agreement** (`rules/open-agreement.ts:57`): producers (branches, a lambda's tail and
  `return`s) bound a result placeholder from below, the expected type from above; joined as a
  `ScopeMember` whose `defaultOf` is the agreement.

### 1.9 Probes and notes

Bound changes are on `BoundStore`'s undo log (`mark`/`rollback`, `bounds.ts:140,145`); candidate
systems are copies (`copying`) adopted on commit. Not on the log: `MatchNotes` (`notes.ts`:
`conflict`, `metNever`, `metError`, `severalMembersGiven`), written inside probes (B124 / B2a,
B2b in relations-deep §4).

## 2. What i2-scope built, and cross-statement deferral

`docs/work/done/variance-inference/i2-scope.md` built one constraint scope per outermost
expression: joining kinds (§2), joined and postponed members (§3), per-instance variables (§4),
trial probes (§5), joint settling in dependency order (§6), records and diagnostics only at settle
(§7). Its code is section 1.8.

**Deferral of a local's type across statements: none.** Evidence (read, confirmed):

- `BodyChecker.statement` (`body-checker.ts:359`) runs every statement `scopes.suspended(...)` with
  `closed(expected)`; `checkBlock` (`constructs/statements/statements.ts`) gives only the tail the
  current scope (`context.part`).
- `checkVariableDeclaration` (`constructs/statements/variables.ts:186`): `context.expect(
  initializer, declared)` → `declared ?? (isMutable ? widened(initial) : initial)` →
  `declareTargets`. The initializer's scope has settled by then.
- An empty `[]` outside an open scope with nothing expected goes straight to `checkArrayLiteral`
  → 5300 (confirmed: `let xs = []`, `const xs = []`, `const ys = []` inside a lambda body).

What does span more than one expression today (read):

- **A lambda whose result is open**: its tail and its `return`s, however deep in statements, check
  in the scope the lambda stands in (`Scopes.here`, `constructs/closures/lambdas.ts:284`,
  `returns.ts` banner), agreeing through `openAgreement`.
- **Records written open, rewritten solved**: `BodyChecker.#keep` (`body-checker.ts:302`) keeps a
  node's type and `scopes.recorded(type, kept)`; `fit` (334) defers a fit while `scopes.holds` either
  side (`whenSolved`). Only the `types` and `expected` tables go through `#keep`.
- **Within one expression, an empty literal settled by a later sibling** (confirmed A.2):
  `[[], [1]]`, `pair([], [2, 3])`; `fixingToward`'s banner names "`[]` beside `[1]` and `[2, 3]`".

Limits relevant to Rule 3 (read):

- `VariableScope.declare` (`variables.ts:87`) and `recordTargets`/`recordAssigned` store types
  directly, never through `scopes.recorded`, so a declared type mentioning a variable is never
  rewritten. Facts carrying types beyond `typeOf`/`expectedOf` (`targetsOf`, `assignedOf`,
  `fitAt`, `patternOf`, `iterationOf`, `functionOf`, `resolved` calls' type arguments,
  `literalFieldsOf`) are written once (`surface/checked-body.ts:255–345`).
- `closed()` (`body-scopes.ts:254`) strips an expected type mentioning **any** call variable
  wherever no scope is current; `fit` defers only for the **current** scope's variables.
- A variable of a settled system is rigid in a later one: `isUnknown` is per system
  (`Inference.isUnknown`, `infer.ts:207`), so a receiver `Array<α>` from a finished system meets
  `push`'s `T` as a rigid type (inferred). `matchReceiver` then `give`s `T` that type.
- Postponed lambdas are judged at their scope's settle, not where written (`#judgeAll`); Rule 3's
  "a lambda's uses count where the lambda is written" holds today at statement granularity only
  (inferred).
- Checks reading types at a statement's end: `checkDiscarded` after each non-tail statement
  (`statements.ts`), `warnUnchanged` and the rules in `#finished` (`body-checker.ts:202`), which
  build flows (`flowOf`) and run disposal checks before the body is returned.

## 3. Where locals get their types, and who reads them later

- **Write**: `checkVariableDeclaration` → `declareTargets` (`constructs/patterns/targets.ts:23`) →
  `walkTargets` → `variables.declare(name, part)` per name and `recordTargets(owner, bindings)`
  (`TargetBinding { name, type, path }`, `surface/checked-pattern.ts:114`). Parameters:
  `declareParameter` (`targets.ts:42`). A `let` widens with `widened` (`types/unions/widening.ts`).
- **Read while checking**: `variables.typeOf(entity)` at `constructs/expressions/access/names.ts:149`,
  `statements/assignments.ts:275`, `closures/function-scope.ts:98` (captures),
  `closures/functions.ts:87,103` (local functions). One type per name, read at each use.
- **Contract** (`docs/arch/architecture.md`, "check" row): `CheckedBody { typeOf, expectedOf,
  declaredTypeOf(name), targetsOf(owner), assignedOf, madeTypes() → { site, type }[], fitAt, … }`.
  The facts table `wiring/body/facts/index.ts` (`bodyFacts`) answers each per pass
  (`recorded.records.types`, `units.variables.declaredTypeOf`) and per instantiation
  (`readThrough(…, by.concrete)`).
- **Lowering** reads only error-free bodies, through the facts: `lowering/flow/variables.ts:65`
  (`declaredTypeOf(name) ?? checked`), `lowering/functions/frame-variables.ts:99`, flows built by
  `flowOf` (`rules/flow/build/flow-builder.ts:274,309` read `declaredTypeOf`;
  `rules/flow/build/statements.ts:56`, `parts.ts:70`, `control.ts:317` read `targetsOf`).
- **Editor** reads the same CheckedBody: hover `editor/language-service/hover.ts:260`
  (`lookup.bodyHolding(module, node)?.typeOf(node)`), names through `lookup.denotationsOf` →
  `checker/lookup/denotations/named.ts:112` (`bodyHolding(...)?.declaredTypeOf(name)`), inlay hints
  `inlay-hints.ts:82`. Other `declaredTypeOf` readers: `rules/kinds/data-kinds.ts:256`,
  `rules/lifetimes/transients.ts:25`.
- **Error 5300**: template `emptyCollection` (`checker/diagnostics/collections.ts:7`), raised in
  `constructs/expressions/collections/literals.ts:47–50` (`[:]`, no target) and `:172–176` (`[]`,
  no element and no expected item), suppressed when `expectsError(expected)`. Reached when an
  empty literal is checked with nothing expected: outside a scope (`decided` standing), or a
  postponed one judged with `undefined`. A function's inferred result and a parameter's default
  reach it the same way (`fn fresh(): []`, `xs = []`): nothing tracks "flows out" today.

## 4. The five places that answer "decide later" as `true`

relations-deep L8 (`docs/work/done/type-algebra/research-raw/relations-deep.md` §4) lists five; located
(read):

| # | Where | What it decides | Why `true` |
|---|---|---|---|
| 1 | `BoundStore.#deeper`, `types/inference/bounds.ts:357–368` (`maximumDepth = 16`, line 80) | whether two bounds of a variable agree, when they mention open variables (`#agree` 316, `#equate` 339) | a bound mentioning the variable itself, or depth ≥ 16: "for settling to check once it has substituted them" |
| 2 | `intoOneMember`, `types/inference/relate.ts:203–213` | a value holding variables into a union without any | several members take it: `return taking.length > 1` (bounds nothing) |
| 3 | `relatedByParts`, `relate.ts:220–226` | relating a computed type (`isComputed`) on either side | true when either side mentions a variable; sibling in `equalTypes`, `equal.ts:71–72` |
| 4 | `relatedThroughProposed`, `relate.ts:282–298` | a value into an `any` type through the proposed instantiations of each trait | several instantiations relate: `others.length > 0` → true, "judged once the variables settle" |
| 5 | `givesNothing`, `equal.ts:174` (alias kind `associated`), used at `relate.ts:70–74` and `equal.ts:47–48` | matching against a type written as an associated type (§8.1: inference never looks through it) | true (`equalTypes`), or only bounds a found variable (`relatedAsIs`) |

Also `true` without deciding (not "later"): the error type found (`relate.ts:63–68`,
`equal.ts:43–45`, `partsRelation.fits`), `Never` given (`partsRelation.fits`), `orderedAsIs` with
the bottom given where a variable that can't be it stands (`relate.ts:128`). The recheck after
settling is `completeCall` → `instantiate` + `fitArguments` (`resolution/applying/applied-call.ts`,
lines 127–157): arguments are fitted again with solved types (read).

## 5. Type syntax surfaces

### 5.1 Parser (`compiler/parser/grammar/types.ts`)

- Levels: `typeLevels = ['union', 'postfix']` over `leveledGrammar`
  (`grammar/parts/levels.ts`). Operators: `|` → `parseUnionType` (one node, all members), `?`/`??`
  → `parseOptionalType`, `.` → `MemberType`, `[` → `IndexedType`.
- Primaries (`typeParselets`, `satisfies StartParselets<TypeWord, …>`): identifier → word or
  named type; `(` tuple or `ParenthesizedType`; `fn`/`async` function type (return type is a whole
  `parser.type()`, so `fn() -> A | B` returns the union); `{`/`struct` shape; `&` misplaced
  reference; string/integer/`true`/`false` literal types; `-` a negative integer literal type.
  A float is no literal type.
- Contextual words (`wordParselets`): `sendable`/`inert`/`live`/`ista` → modified function type;
  `any` only when followed by an identifier or `struct` (so `any(X)` falls to a named type `any`,
  confirmed A.4); `keyof` when followed by any type start, `(` included → `KeyofType` over a
  postfix-level type (so `keyof(S)` = `keyof` of `ParenthesizedType`, `keyof(S, T)` = `keyof` of a
  `TupleType`, confirmed A.4); `infer` → `InferType`.
- `parseAnyType` (types.ts:268, `parseAnyTrait` 281): `traits = [parseAnyTrait]` then **every** `eatContinuing('&')`
  takes another `parseAnyTrait` → `parseNamedType` (no postfix, no parentheses); a `struct {…}`
  there is parsed and reported. `?` after it applies to the whole `AnyType` (`any X & T?` is
  `(any X & T)?` in the tree).
- `&` elsewhere: only `parseConstraints` (`grammar/parts/constraints.ts:20`: each constraint is a
  `parser.type()` or a struct constraint, joined by `eatContinuing('&')`), used by type parameters,
  associated types, struct-constraint entries and `infer T is …`. `-` as an infix type operator:
  none (`fn diff(x: Int - 0)` is error 2001, confirmed).
- Type `match`: only as an alias or associated type body, `parseAliasBody`
  (`grammar/declarations/type-matches.ts:24`), cases via `parseCase`, patterns `_`, a struct
  constraint, or a type with `infer`.
- `keyof` elsewhere: field-loop headers `parser.atWord('keyof')` (`grammar/parts/field-headers.ts:21,30`),
  mapped entries `[F in keyof S]` (`grammar/parts/structs.ts`).
- Line breaks: `breakSeparatesItems` / `eatContinuing` (`parser/layout/item-breaks.ts:46,70`); a
  `-` at a line's start is the indented value's item marker (proposal 5; VS Code `item` rule).

### 5.2 Syntax nodes (`compiler/syntax/types/index.ts`)

`TypeNode = NamedType | OptionalType | TupleType | ParenthesizedType | FunctionType | StructType |
ReferenceType | AnyType { traits: TypeNode[] } | UnionType { members } | LiteralType { value:
Literal | Unary } | MemberType | IndexedType { owner, key } | KeyofType { owner } | InferType |
Missing | Invalid`; parts: `TypeMatch`, `TypeCase`, `FieldDeclaration`, `MappedField`,
`RestType`, `StructConstraint`, `OtherFields`, `FieldTypeEntry`, `FieldConstraintEntry`;
`ConstraintNode = TypeNode | StructConstraint`. `isWrittenType` is a `satisfies Record` table
(`writtenTypeKinds`), so a new kind fails to compile until listed. `KeyofType`'s banner says
"`keyof` is contextual (§2.2)".

### 5.3 Words (`compiler/syntax/tokens/`)

- `keywords` (`tokens/index.ts`, 31 words, `is`, `and`, `or`, `not`, `as` among them) and
  `contextualWords` (`type, from, sendable, inert, shared, live, ista, gives, takes, new, hold,
  transient, get, by, any, keyof, infer`); the scanner's tables and `TokenKind` derive from them.
- `typeWords` (`tokens/grammar-words.ts:138`: function-type head starts, `struct`, `any`, `keyof`,
  `infer`, `true`, `false`); `patternWords` (151: `struct`, `true`, `false`, `none`) — no `any` in
  patterns today.
- Readers of the lists: parser tables (`StartParselets` for keywords, `WordParselets` for contextual
  words, `grammar/word-parselets.ts`), completion (`editor/language-service/completion/places/type.ts`,
  `places/grammar/words.ts`), semantic tokens (`semantic-tokens/semantic-tokens.ts`), the VS Code
  grammar test. `any` is a function name in the std (`stdlib/futures/futures.ista:67`); `keyof` is
  no name anywhere in std or tests (read).

### 5.4 §8.1 type-argument disambiguation

`parseTypeApplication` (`grammar/expressions/postfix.ts:50`): speculative `parser.typeArguments()`
(the type grammar), accepted when `namesTypesOnly` (every name written by a `NamedType` or
`MemberType`, through `fieldChildrenOf`, is `casedAsType`, `foundation/language/naming.ts:43`) and
`endsTypeArguments` (`(` or `{` on the line, a list break, or a token no expression starts).
Because the contents go through the type grammar, today `a < B | C > (d)` is a call and
`a < B & C > (d)` / `a < B - C > (d)` are comparisons (`&`, `-` aren't type operators). Patterns use
another rule: `parsePatternTypeArguments` (`grammar/patterns.ts:329`): no binary operator but
`and`, `or`, `|` after the `>`.

### 5.5 Printers

- **Messages and hovers**: `typeText` (`checker/types/type/type-text.ts:107`), `typeTextsTogether`
  (51), `writtenAndNamedText` (94, `keyof Settings = "region" | "retries"`), `spellingText` (alias
  uses). It prints `any A & B` (`case 'any'`), `keyof S` and `keyof S except "a" | "b"` (`keysText`,
  an unwritable form), `S[K]` with `ownerText` parenthesizing a union, function or `any` owner, a
  one-non-`None` union as `X?`, a shape as `struct { … }`, `_` for a placeholder, `?` for the error
  type. Editor readers: `hover.ts`, `inlay-hints.ts`, `signatures/signatures.ts`,
  `completion/expected.ts`, `completion/presentation/present.ts`, `entity-items.ts`.
  `definition/extern-key.ts` spells types apart on purpose (persisted identity).
- **Formatter** `formatter/types.ts` `typePrinters` (`Printers<TypeKind>`, exhaustive): `AnyType` →
  `'any ' + traits.join(' & ')`, `KeyofType` → `'keyof ' + owner` (so `keyof(S)` is rewritten
  `keyof (S)`, confirmed A.4), `UnionType` joined `' | '`, `ParenthesizedType` kept as written. The
  formatter adds no parentheses in types; `expressions/clarifying-parentheses.ts` is for
  expressions only.
- Test-only: `parser/grammar/type-precedence.test-kit.ts` prints random type trees with only the
  parentheses the grammar needs (`grouped`), a third statement of type precedence.

### 5.6 How `ista fmt` gets a program

It doesn't. `cli/commands/fmt.ts` calls `formatSource(createSourceText(...))`; the LSP calls
`formatModule` (`editor/lsp/providers/formatting.ts:8`). Formatter API: `formatTree`,
`formatModule`, `formatSource`, `formatText`, `formatTextWithin` (`formatter/format.ts:202–259`).
Layers: `formatter` may import `foundation/text`, `foundation/diagnostics`, `compiler/syntax`,
`compiler/scanner`, `compiler/parser`; `cli` may import `compiler/compile`, `formatter`,
`editor/lsp`, not `compiler/checker`; `editor/language-service` may import both checker and
formatter (`.dependency-cruiser.mjs:29–119`). Proposal 6 states the alias rename "needs the checked
program … `ista fmt` and the language server's formatting check the module and hand the formatter
the renames as data" (`docs/proposals/6-familiar-forms.md:44`, `:377`, decision 64); its plan
starts after proposal 21 (`docs/work/done/familiar-forms/plan.md` description).

### 5.7 VS Code grammar

`.vscode/extensions/ista/syntaxes/ista.tmLanguage.json`: `keyword` patterns (control, import,
storage, modifier, `keyword.operator.word` = `and|or|not|is|as`, constants); `contextual` includes
`\b(keyof|infer)\s+(?=[A-Za-z_(])` (needs whitespace, so `keyof(S)` isn't highlighted); `any` is
not highlighted anywhere; `operator` has `&` only as `keyword.operator.reference`, no `|`, and `-`
inside the arithmetic class. `test/vscode-grammar.test.ts` holds: keywords exactly equal to the
scanner's `keywords`, primitives exactly, contextual modifiers' heads, and `get` declarations. A
`keyof` keyword would have to appear in a `keyword` pattern for "highlights exactly the reserved
words" to pass.

### 5.8 Where the bare forms are written today

`any [A-Z]`: std 1, `test/**/*.ista` 94, `src/**/*.test.ts` strings 107, `docs/spec` 27.
`keyof [A-Z]`: std 0, test 26, `*.test.ts` strings 50, spec 20 (grep counts). `ista fmt` reaches
only `.ista` files, not sources embedded in `.test.ts` strings.

## 6. Quality flags

- `types/inference/variables.ts:30`: variables are `{ ...parameter }` copies keyed by a `WeakMap`,
  and `Placeholder` rides `ParameterKey` / `TypeParameterType` — one node kind meaning rigid
  parameter, inference variable and placeholder (proposal note 5 names the first).
- `contexts/scopes.ts` / `constructs/statements/variables.ts:87`: two record paths — node tables via
  `#keep` + `scopes.recorded`, declared types and targets stored directly; nothing rewrites the
  second.
- `settle.ts` `Settling.defaultOf`: one seam for three meanings (declared default, least
  qualifier in `kind-settling.ts:29`, producers' agreement in `rules/open-agreement.ts:79`); the
  least-mark rule also lives in `settleOne`'s `leastAllowed` (`settle.ts:223–234`).
- `types/fitting/expected.ts` `Admits = (bound, isOpen)` vs `types/inference/complete.ts:28`
  `Admits = (parameter, type)`: one name, two meanings (also relations-deep §1.8).
- `types/inference/relate.ts:158,187` and `equal.ts:121`: union decomposition written three times
  (relations-deep §7.2).
- `types/inference/notes.ts`: `MatchNotes` off the undo log (B124).
- `resolution/calls/resolve/written-expectations.ts:40`: a second, tools-only inference pipeline for
  a call being written; i2-scope §8 lists "`written-expectations.ts`'s second choosing pipeline" as
  deleted — the file remains for completion.
- `types/traits/any-types.ts` (`resolveAnyType`) and `resolution/conformance/union-traits.ts:136`
  build `{ kind: 'any', constraints }` raw, no constructor (proposal note 3).
- `types/type/type-text.ts`: prints `keyof S except "…"` and `struct { … }` (the formatter prints a
  shape as `{ … }`); messages spell some types in forms the source can't write.
- `parser/grammar/expressions/postfix.ts:50` vs `parser/grammar/patterns.ts:329`: two rules for
  "is this `<…>` type arguments" (capitalized names + ending token vs no continuing operator).
- `parser/grammar/types.ts` `parseAnyType`: eats every `&` after `any`, whatever follows, so the
  unit can't end before a non-name operand.
- `type-precedence.test-kit.ts`: a third statement of type precedence besides the parser and
  `typeText`'s `ownerText`/`unionText`.

## 7. Against proposal 21's assumptions (facts only)

- Rule 6 / note 10 "`ista fmt` rewrites … as it renames aliases (proposal 6)": no such seam
  exists; formatter and `cli` can't import the checker; proposal 6 lands after 21.
- Rule 6 "`keyof(A, B)` is an error suggesting `keyof((A, B))`": today `keyof(A, B)` already parses
  as `keyof` of the tuple `(A, B)` and checks to error 5160; `keyof(S)` already checks.
- Rule 6 "bare `any` and its `&`-joined names stay one node": `AnyType { traits }` already is, `?`
  already spans it; the grouping function is new. Its traits are `NamedType`s only.
- Rule 6 `&` as a type operator: `parseConstraints` parses each constraint with `parser.type()`, so
  a type-level `&` would absorb `T is A & B`'s joining `&` unless constraints parse below the meet
  level (read).
- Rule 3 "an exact position typed by the callee's own type parameter takes the open argument as it
  is": `matchReceiver` binds the receiver exactly then `give`s the variables (`infer.ts:158–179`);
  an open local's variable from another system is rigid there (inferred).
- Rule 3 "an error at the later use, naming the earlier one": bounds keep no site.
- Rule 3 "settling … before lowering reads any type; hovers read the settled scope": every reader
  goes through `CheckedBody` facts, written during checking; `#finished` already runs flow rules on
  them before the body is returned.
- Behaviour table "`hold.it work()` … error 5616": 5616 needs an async ista `work`; a sync one gives
  5607 alone (confirmed A.3).

## Appendix A. Probes (confirmed, `node dist/cli/main.js`)

A.1 `let xs = []; xs.push(1)` → error 5300 at `[]` (plus 5009); `const xs = []; xs.length` → 5300.

A.2 `const a = [[], [1]]`, `const b = pair([], [2, 3])` (`fn pair<T>(a: T, b: T) -> Array<T>`) →
no inference error (only 5504, `length` being a method).

A.3 `import holder from 'lifetimes'`; in `ista fn`: `const hold = holder(); hold.it work()` with
`ista async fn work() -> Int` → 5616 and 5607; with `ista fn work() -> Int` → 5607 only.
`fn anyParam<T>(x: any Stringable & T)` → 5102 "Only a trait can follow 'any'".
`fn diff(x: Int - 0)` → 2001 at `-`.

A.4 `fn k1<S is struct>(s: S) -> Array<keyof(S)>: []` → checks; `keyof(S, T)` → 5160 "(S, T) is
none"; `ista fmt` rewrites them `keyof (S)`, `keyof (S, T)`. `fn a1(x: any(Stringable))` → 4000
"'any' is not declared" and 2001 at `(`.
