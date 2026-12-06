---
description: proposal 23 planning scout — how marks are represented in the compiler, the QualifierOrder machinery and its consumers, Fn construction, walkers for the one-kind rule, lowering reads, quality flags; read before implementing the marks phase
owner: tech-lead
status: active
applies_to: src/compiler/checker, src/compiler/lowering
last_verified: 2026-12-06
last_updated: 2026-12-06
tags: [proposal-23, marks, research]
---

## Brief

Repo: /Users/arash/Projects/istalang/.claude/worktrees/marks-as-sets (TypeScript compiler for the Istalang language). Read-only research.

WHY: Proposal 23 (`docs/proposals/done/23-marks-as-sets.md`, read it fully first; evidence `docs/work/done/marks-as-sets/research-raw/report-post-p22.md` §1 lists the rules and files) replaces marks spelled as string literals (`type Mark = "simple" | "live" | "ista"`, a private order beside the type system) with sets of kinds: prelude unit types `Live`, `Ista`, simple = `Never`, `Fn`'s `Kind` covariant, the "ordered" variance deleted. I'm planning the implementation and need to know the code's actual structure so the plan draws clean seams. Code quality (DRY, one representation per concept, cohesion by feature, contained complexity) is the top priority, so I need its quality state too, not only how it works.

SCOPE: marks only (sendability is another scout's, but note where the two share machinery). Under src/compiler/checker (types/type/mark-orders.ts, types/marks/, types/properties/qualifiers.ts, function-qualifiers.ts, form-variance.ts and its 'ordered' arms, inference overrides listed in the report, settling/settle.ts, resolution/conformance/settling/kind-settling.ts, resolution/applying/call-kinds.ts, properties/value-kinds.ts, rules/kinds/*, fitting/member-arguments.ts, traits/trait-implication.ts), src/foundation/language/well-known/marks.ts, src/foundation/language/call-rule.ts, src/compiler/lowering/functions/modes.ts and lowering/tables/instances, and wherever else mark values flow (use `tsm` CLI: `tsm refs`, `tsm callers`, etc., see `tsm --help`; or rg).

Answer with evidence (paths, symbol names, signatures, short quotes, counts; say "not found" explicitly), not opinions dressed as facts:
1. Representations: every TS representation of a mark/kind in the compiler (type-level literal `Type`s, TS string unions like 'simple'|'live'|'ista', enums, `Persistence` handling, runtime/Definition modes). For each: defining module, fan-in (number of importing non-test files), and every place that converts between two of them.
2. The order machinery: the `qualifier` abstraction (what is generic over Mark and Sendability, what is mark-only), every consumer, and for each consumer whether it disappears under proposal 23 or needs a replacement (and which: ordinary covariance, `within`, a one-kind check).
3. Where `Fn` types are constructed (one constructor? several paths?) and where `Kind` is read from a function type; where the `Fn` declaration's variance is hard-coded rather than read from its declaration.
4. Existing walkers over held types that the one-kind rule (Rule 3: a type whose function type's `Kind` holds both kinds is an error where written or inferred; inference never settles on one) could reuse — e.g. `walkedKindsOf`, 5615/5607 producers. Where would "where written" and "where inferred" checks naturally sit?
5. Lowering's dependency on marks: `codeModeOf`, `rootInstance` default, anything reading mark literal strings from checker types.
6. Quality flags you pass: duplication (e.g. the duplicate mark string list in qualifiers.ts vs well-known/marks.ts), god units, units mixing concerns, dead code.
7. Tests: which test files/kits construct marks via TS API (`simpleMark`, mark-orders helpers) vs ista source text; rough counts.

Keep the report under ~250 lines, structured by the numbered questions.

## Report

# Proposal 23 marks scout: code structure and quality state

All paths are under `/Users/arash/Projects/istalang/.claude/worktrees/marks-as-sets/src/`. Unless a path starts with another root, `checker/` means `compiler/checker/`. "Non-test" means it excludes `*.test.ts` and `*test-kit*`.

The main finding: one `QualifierOrder` abstraction (mark and sendability alike) is threaded through about 20 consumers. Function types are a structural `FunctionType`, never a nominal `Fn`, so `Fn`'s declared variance is never read. The set of kinds is also encoded a second time, as `readonly Type[]` lists in two different conventions.

## 1. Representations

| # | Representation | Defined in | Non-test fan-in |
|---|---|---|---|
| R1 | String-literal `Type`s: `markType(m)`, `simpleMark`, `sendType(s)`, all `literalType(...)` | `checker/types/type/mark-orders.ts:58,121,126` | 34 files import `mark-orders.ts`, 6 of them in lowering or editor |
| R2 | TS unions plus const arrays: `persistences`, `Persistence`, `marks`, `Mark`, `sendabilities`, `Sendability` | `foundation/language/well-known/marks.ts:10-28` | 15 (definition, runtime, lowering, checker, `stdlib/std-module.ts`) |
| R2' | A local copy, `const marks: readonly Mark[] = ['simple', ...persistences]` | `checker/types/properties/qualifiers.ts:22` | 1 (`kind-entries.ts`) |
| R3 | Syntax words: `modifierGroups.kind: ['live','ista']`, `send: ['sendable','inert']` | `compiler/syntax/tokens/words/modifiers.ts:29-30` | head parsing and printing |
| R4 | `CodeMode = z.enum(['simple','live','ista'])`, a third copy of the mark list | `definition/tables/functions.ts:46` | `lowering/functions/{code-entry,modes,frames}.ts`, `lowering/synthesized/index.ts` |
| R5 | Prelude source: `type Mark`, `type Persistence` (`:42-43`), `type Sendability` (`:552`), `extern struct Fn<Args, Result, Kind in Mark = "simple", Send in Sendability = "plain">` (`:557`, no `gives`/`takes`), `trait DataKind<K: Mark>` (`:1069`) | `stdlib/prelude/prelude.ista` | — |
| R6 | Order objects: `QualifierOrder {bottom, below, join, settlesLeast}`, `QualifierParameter {order, mayBeBottom}`, `markOrder`, `sendabilityOrder` | `mark-orders.ts:33-113` | 7 (`markOrder`), 5 (`QualifierOrder`), 13 (`qualifierOf`) |
| R7 | `FormVariance {kind:'ordered', order}` | `checker/types/type/form-variance.ts:35,53-54` | 11 importers of `form-variance.ts` |
| R8 | Kinds as lists of `Type`, in two conventions. (a) `valueKindsOf` / `walkedKindsOf`: simple is left out, so an empty list means simple. (b) `marksAllowedBy`, `boundMarksOf`, `marksMeeting`: the list includes `simpleMark` | (a) `checker/types/properties/value-kinds.ts`; (b) `checker/types/traits/trait-implication.ts:123`, `traits/derived/data-kind.ts:63`, `traits/derived/kind-bounds.ts:34` | `valueKindsOf` is read in 12 files |
| R9 | Runtime `Persistence` from a boolean: `this.durable ? 'ista' : 'live'` | `runtime/run/instances/instances.ts:62` | — |

**Places that convert between two representations.**

R3 → R1:
- `writtenKindOf`: `markType(qualifiers.kind)` (`types/marks/function-kinds.ts:52`).
- `sendOf` (`types/type/functions/function-qualifiers.ts:23`).

R1 → R3:
- `modifiersOf` (`function-qualifiers.ts:42`), through `persistenceOf` and `sendabilityOf` (`:28`, a parallel copy of `persistenceOf`).

R1 → R2, all through `persistenceOf` (`mark-orders.ts:116`):
- `lowering/functions/modes.ts:20` `codeModeOf`
- `lowering/tables/keys/extern-keys.ts:150`
- `lowering/synthesized/boundary/starts.ts:125`
- `rules/kinds/signature-kinds.ts:102,106` `isHostKind`
- `modifiersOf`

R1 → string:
- `kindText` (`resolution/applying/call-kinds.ts:216`, `String(kind.value)`). It is imported by `rules/kinds/signature-kinds.ts` and `constructs/expressions/control/await.ts`.

R1 → R2 by reading `.value` directly, bypassing the helpers:
- `lowering/flow/waits/index.ts:161`: `waited.mode.value === 'ista' ? 'ista' : 'live'`
- `checker/types/text/function-spellings.ts:19-26`: `isDefaultSlot(..., 'simple' | 'plain')`
- `marks.ts:18` `isSimpleMark`
- `mark-orders.ts:63` `isLiteral`

R2 → R1, bypassing `markType`:
- `lowering/synthesized/boundary/starts.ts:162`: `literalType('live')`

R1 → R4:
- `codeModeOf` (`modes.ts:16`)

R2 strings used to recognise union members (R1 unions → `QualifierParameter`):
- `qualifierParameterOf` (`qualifiers.ts:28-43`, through `literalsOf`)
- `isBoundTo(lookup, type, marks | persistences)` (`types/marks/marks.ts:55`)

R8a ↔ R8b:
- `orSimple` (`kind-bounds.ts:58`)
- `aboveBottom(..., simpleMark)` (`data-kind.ts:42`, `kind-bounds.ts:53`, `value-kinds.ts:210`)

R1 union → R8b:
- `marksOf`: `membersOf(DataKind arg)` (`trait-implication.ts:148`)

`markType('ista')` / `simpleMark` written as constants:
- `rules/kinds/data-kinds.ts:175`
- `rules/testing.ts:199`
- `constructs/expressions/access/names.ts:147`
- `wiring/body/body-kinds.ts:43`
- `value-kinds.ts:238`
- `lowering/functions/frames.ts:171`

`Persistence` (R2) is used apart from marks by definition keys (`definition/keys/extern-key.ts`, `native-keys.ts`), lowering waits, `lowering/context.ts`, and `lowering/functions/index.ts`. `call-rule.ts` `mayCall(code: Mark, callee: Mark)` is read by `definition/validation/index.ts:20` and `runtime/run/executions/executions.ts:20`.

## 2. The order machinery

**Shared by marks and sendability:**
- `QualifierOrder`, `QualifierParameter`, `qualifierMeet`, `aboveBottom`
- `qualifierParameterOf`, which reads one union-literal check for both (`qualifiers.ts:37-42`)
- The `TypeRules.qualifierOf` memo entry (`type-rules.ts:95`, `wiring/program/program-type-rules.ts:141`, `kind-entries.ts:69` `programQualifiers`, `algebra/algebra-rules.ts:15`, `inference/system-reading.ts:274`)
- The `'ordered'` variance and all its arms
- Every inference override
- `kind-settling.ts`, which also settles sendability parameters to `"sendable"` at `:40-41`

**Mark-only:**
- `markOrder` with `settlesLeast: true`
- `simpleMark`, `markType`, `persistenceOf`
- In `marks.ts`: `isSimpleMark`, `kindAdmits`, `isOneKind`, `isMarkVariable`, `isMarkParameter`, `standsForOneKind`. The last two test `qualifierOf(p)?.order === markOrder` and `mayBeBottom`.

**Sendability-only:** `sendabilityOrder`, `sendType`, `plainSend`/`inertSend`/`sendableSend`, `sendabilityOf`, `isSendableFunction`, `traits/derived/sendability.ts:60,114,127,132`, `trait-implication.ts:41,95-107`, `parts/widening.ts:56` (send → `plainSend`). These belong to the sendability scout. `mark-orders.ts:60-61` also keeps its own `sendable`/`plain` constants, duplicating `function-qualifiers.ts:16,20`.

Each consumer, and what happens to it under P23:

| Consumer | What it does now | Under P23 |
|---|---|---|
| `form-variance.ts:53-54` `formVariance.mark/send` | `'ordered'` | becomes `covariant`; the `'ordered'` kind is deleted |
| `fitting/fit/parts.ts:86-91`, and `fit/index.ts:133,148,198` `ConversionRules.ordered` (default `order.below`) | fit arm | goes; the covariant arm already covers it |
| `variance/usage-walk.ts:143` | `'ordered'` → `at`, already the same as covariant | goes |
| `algebra/index.ts:219` `metAt` | `qualifierMeet` | goes; covariant `meetOfAll` |
| `algebra/emptiness/components.ts:242` `related` | `order.below(qualifierMeet(...))` | goes; covariant `nested` |
| `parts/widening.ts:104-113` `widensAt` | ordered parts never widen | after the switch, `Kind` widens as covariant. Unit types have no literal base, so this has no effect (ordinary covariance) |
| `inference/system/bounding/binding.ts:136-147` `join` | `order.join` | goes; the ordinary join plus Rule 3 |
| `inference/system-reading.ts:104-108` | upper bounds fit by order | goes |
| `bounds/index.ts:73` `orderOf`, `:382-387` `#agree` | bounds agree by order | goes |
| `system/rules.ts:97` `ordered: orderedAsIs`, `:112` `orderOf` | — | goes |
| `relate.ts:160-186` `orderedAsIs` (`mayBeBottom === false` special case) | — | replaced by Rule 7, a general rule: a `Never` lower bound bounds no member parameter, in relating/binding |
| `settle.ts:202-221` (`least` / `leastAllowed`), `:284-290` `viewFor`, `:296-310`, `:322` (rule 2 suppressed for marks), `SettlingView.qualifierOf` (`:97`) | — | goes. Replacement: a one-kind skip in Rule 4 (see §4) |
| `resolution/conformance/settling/kind-settling.ts:28-58` | sendability → bottom, mark that may be bottom → `simpleMark`, head `K` → `site.codeKind` | the first two go (written `= Never` defaults). The head branch stays, but needs a new test for "in Persistence" in place of `order === markOrder && !mayBeBottom` |
| `call-kinds.ts:125` `markMaking` `markOrder.join`; `leastMarkMaking` starts from `simpleMark` | — | an ordinary union/join starting from `Never`. Both kinds meeting becomes Rule 3's check; 5607 and 5610 wording is kept |
| `marks.ts:26-32` `kindAdmits` (callers: `call-kinds.ts:205`, `constructs/closures/lambdas.ts:80`, `rules/testing.ts`) | `markOrder.below` | becomes a `within` / `isWithin` question |
| `marks.ts` `isMarkParameter`, `standsForOneKind`, `isMarkVariable`, `isOneKind`, `isBoundTo` | — | replaced: "conditions imply `within Persistence`" for a mark parameter, and `in Persistence` membership for one kind. String sniffing goes |
| `properties/qualifiers.ts` (whole file), `programQualifiers`, `TypeRules.qualifierOf` | — | deleted, or reduced to a mark-parameter predicate |
| `value-kinds.ts:210` `distinctKinds` via `aboveBottom(markOrder.bottom)` | — | `Never` is no member, so this becomes plain distinctness |
| `data-kind.ts:42`, `kind-bounds.ts:53,58`, `trait-implication.ts:44-46,123-151` (R8b lists, `DataKind` members) | — | Rule 8: `DataKind<K>` as an upper bound, read with `within`; the list intersection `marksInEvery` becomes a meet |
| `lowering/tables/instances/index.ts:82-92` `rootInstance` | `isMarkParameter` → `simpleMark` | reads the written default |
| `binder/link/qualifiers.ts` `qualifierOf` | — | **unrelated**: a name collision about enum/alias name qualifiers |

## 3. `Fn` types: construction, Kind reads, hard-coded variance

**Construction.** There is one constructor, `functionType(parts)` at `checker/types/type/functions/function-types.ts:48`. It is branded by `builtFunctionType`, and the `FunctionType` doc in `type/index.ts:225-247` says only it builds one. A written `Fn<A,R,K,S>` is converted to this structural form: `entity-types.ts:105` `declaredType` → `isFnType` → `fnType(args, refs)` (`function-types.ts:73`). Because of that, `Fn` is never a `nominal` type.

There are 13 non-test call sites of `functionType`. They split into those that choose a Kind and those that rebuild one:

*Choose the Kind:*
- `types/written/resolve-type.ts:211`: `writtenKindOf(...) ?? simpleMark`, plus 5612 at `:209`
- `constructs/closures/lambdas.ts:120`: `writtenKindOf ?? simpleMark`
- `constructs/closures/nested-types.ts:78` (a parameter)
- `constructs/expressions/access/function-values/named-functions.ts:303` (a parameter)
- `types/traits/trait-bounds/index.ts:128` (`kindOfFunction`)
- `editor/language-service/completion/presentation/accepted-text.ts:85`

*Keep `mark` through a spread:*
- `resolution/applying/captured-sends.ts:66`
- `wiring/program/program-type-rules.ts:358`
- `parts/widening.ts:56`
- `fitting/fit/conversions/made-async.ts:38`
- `type/type-children.ts:95`
- `wiring/body/facts/fact-substitution.ts:100`

**Where `.mark` is read:**
- `rules/kinds/data-kinds.ts:321`
- `rules/parametricity/opaque-types.ts:60`
- `constructs/closures/lambdas.ts:79-80`
- `constructs/expressions/calls/value-calls.ts:171`
- `identity/type-keys.ts:344` (`fn<mark,send>`)
- `text/function-spellings.ts:12,18,33`
- `function-qualifiers.ts:42`
- `function-slots.ts:31` (role `'mark'`)
- `lowering/functions/frames.ts:190`
- `lowering/functions/fits/index.ts:414`
- `lowering/tables/keys/extern-keys.ts:150`
- `lowering/synthesized/boundary/starts.ts:125`

A code's kind as opposed to a type's (`kindOfFunction`, `Checker.kindOf`, `Signature.kind`, `FunctionFrame.codeKind`, `UseSite.codeKind`) comes from `types/marks/function-kinds.ts`. That module has 19 non-test importers, and `kindOfFunction` appears in 16 files.

**Hard-coded rather than read from the declaration:**
- Variance: `form-variance.ts:53-54`. The prelude `Fn` declaration writes no `gives`/`takes`, and `varianceOf(Fn)` is never asked, because `fnType` bypasses `nominalType`. `variance/variance.ts:245-249` makes any member parameter invariant, which is why `Box<M in Mark>` is invariant today.
- Defaults:
  - `function-spellings.ts:19` (`'simple'`, `'plain'`)
  - `resolve-type.ts:208` and `lambdas.ts:121` (`?? simpleMark`)
  - `sendOf` → `plainSend`
  - `modifiersOf` (`'plain'` prints nothing)
  - `function-kinds.ts:48,75` (fallback to simple)
- `fnType` fills missing arguments with `errorType`. The declared defaults presumably arrive through `argumentsFor`; I did not check this.

## 4. Walkers Rule 3 could reuse, and where its checks would sit

**Existing walkers and how close they are:**
- **`typesHeld(view, type)` / `foldValue`** (`properties/value-walk.ts:220,301`). This is the one memoised and coinductive walk over held parts. It goes through declared fields with substitution, so `Box<Persistence>` → field `Fn<(),Int,Persistence>`. It lists every part, function types included.
  - `handledView` (`:91`) and `heldView` (`:73`) have `function: none`, so they never descend into a function's parameters or result.
  - `laidOutView` (`:104`) does descend (`params + result`).
  - So Rule 3 is either "walk with a view whose `function` returns the children, keep `part.kind === 'function'`, test `part.mark`", or one more `ValueView`. This is the closest reuse.
- **`walkedKindsOf` / `valueKindsOf`** (`value-kinds.ts:203`). Not directly reusable. They answer *data* kinds, and a function is simple data (`holdsNoKind` at `:257` lists `'function'`), so a function type's `Kind` is invisible to them.
- **Structural memoised walks in `parts/type-parts.ts`** (`anyTypesIn`, `meetsIn`, `computedTypesIn`, `errorIn`, over `typeChildren`). Cheap, but they do not go through declarations' fields. They are enough for a written `Fn<…, Live|Ista>` nested anywhere structurally, not for `Box<Persistence>`.
- **Variance's `reach` / `derivedHeld`** (`variance.ts:238`) walks declaration parts per parameter. It could give "parameter `M` reaches a `Kind` slot", which would mark a parameter as a kind-carrier once per declaration. Rule 3 on `Box<X>` would then reduce to "is `X` both kinds".
- **`opaque-types.ts:60`** already inspects `part.mark` during a walk. It is a small precedent.

**The 5615 and 5607 producers:**
- 5615 `holdsBothKinds`: `rules/kinds/data-kinds.ts:214` (a declaration's own type) and `rules/kinds/signature-kinds.ts:133` `heldKindRefusal`, which takes the first value with `valueKindsOf(type)` of length ≥ 2.
- 5607 `kindsMeet`: `call-kinds.ts:137` (`markMaking`, a lambda inferring its mark) and `:211` `judgeCallKind`.
- 5613: `fitting/member-arguments.ts:59` (`reportNotOneMember`, `standsForOneKind && isSimpleMark`), reached from `resolution/conformance/parameter-bounds.ts:91`.

**"Where written"** has three natural seams:
1. `resolve-type.ts` `writtenFunctionType` (`:197`) and `checkFnArguments` (`:415`, called at `:280`). `Fn`'s written arguments are checked here already, and 5612 is reported at `:209`. This is where `Fn<…, Persistence>` and `M | Live` would be caught.
2. `resolution/conformance/parameter-bounds.ts`. Its banner says it is the one place a type argument is judged: "a call's instantiation …, a written type's noted check (constructs/declarations/type-parameters/index.ts), and probes of what an inference found". `Box<Persistence>` would be caught here.
3. Signature and declaration checks in `rules/kinds/signature-kinds.ts` and `data-kinds.ts`, beside 5615.

**"Where inferred"** has three:
1. `inference/settling/settle.ts` Rule 4: `upperChoice` at `:352`, applied with `Settling.admits` (`:65`). The `within` own bound comes from `inference/settling/condition-bounds.ts:126`, and the fallback from `bound-fallback.ts`. "Skip a bound holding both kinds" fits `upperChoice`, `agreesWith` or `admits`.
2. `parameter-bounds.ts` `argumentWitnesses`, for settled call type arguments.
3. `call-kinds.ts` `markMaking`, for a lambda's inferred mark.

## 5. Lowering's dependence on marks

- **`lowering/functions/modes.ts:16-21`.** `codeModeOf(isAsync, kind)`: if not async it returns `'simple'`, otherwise `persistenceOf(kind) ?? 'live'`. Under P23, `Never`, a variable or a union all fall back to `'live'`. Callers:
  - `frames.ts:128,148`, through `instanceKind` (`:71`, `concreteIn(substitution, kindOfFunction)`)
  - `frames.ts:171`: `codeModeOf(false, markType('ista'))`. The argument is unused, since false always gives `'simple'`.
  - `frames.ts:190` (`type.mark`)
  - `fits/index.ts:314` (`builtKindOf` = `awaitedOf(result)?.mode ?? type.mark`)
  - `synthesized/trait-objects.ts:92`
- **`lowering/tables/instances/index.ts:82-92`.** `rootInstance` fills unwritten parameters where `isMarkParameter` holds with `simpleMark`; the doc says "`M in Mark` is `"simple"`". It needs the declared default.
- **Other reads of mark literals from checker types:**
  - `flow/waits/index.ts:161` (`waited.mode.value === 'ista'`)
  - `tables/keys/extern-keys.ts:150` and `synthesized/boundary/starts.ts:125` (`persistenceOf`)
  - `starts.ts:162` (`literalType('live')` as a `Future` kind)
  - `synthesized/trait-objects.ts:38,83` (`kindOfFunction`, `concrete`)
  - `synthesized/trait-objects.ts:181,217` and `starts.ts:171` (`mode: 'simple'` literals; these are R4, not checker types)
- **Mark-related imports from the checker:**
  - `mark-orders.ts`: 5 lowering files (instances, extern-keys, frames, modes, starts)
  - `function-kinds.ts`: `trait-objects.ts`
  - `function-qualifiers.ts`: `starts.ts`
- `foundation/language/call-rule.ts` (concrete modes, `Mark`) is used only by definition validation and the runtime.

## 6. Quality flags

**Duplication:**
- The mark list exists 4 times: `well-known/marks.ts:18`, `qualifiers.ts:22` (a re-declared `marks`), the `CodeMode` enum at `definition/tables/functions.ts:46`, and `modifiers.ts:30` (`kind`).
- `persistenceOf` (`mark-orders.ts:116`) and `sendabilityOf` (`function-qualifiers.ts:28`) are parallel.
- The `'simple'` test is written 3 times: `isSimpleMark` (`marks.ts:17`), `isLiteral(lower,'simple')` (`mark-orders.ts:92`), `isDefaultSlot(…,'simple')` (`function-spellings.ts:19`).
- Send constants exist twice (`mark-orders.ts:60-61` and `function-qualifiers.ts:16-20`).
- `markType('ista')` appears as a literal in 5 places (§1).
- Kinds as lists use two conventions (R8a without simple, R8b with it), plus the `orSimple`/`aboveBottom` converters.

**Misplaced:**
- `kindText`, a presentation helper, lives in `resolution/applying/call-kinds.ts`. `rules/kinds/signature-kinds.ts` and `constructs/expressions/control/await.ts` import it from there.
- `persistenceOf` sits in `type/mark-orders.ts` "beneath function types" (banner), yet is mostly a lowering conversion.
- `call-kinds.ts` (249 lines) mixes the call rule, the lambda inferring its mark (`markMaking`, `leastMarkMaking`, which `declared-witness.ts:280` also uses for witnesses), and message naming (`kindText`, `callerName`, `functionName`, `hasHead`).

**The order abstraction cuts across features.** One generic `QualifierOrder` interface carries `settlesLeast` and `mayBeBottom` flags that exist only to tell marks from sendability, and every reader of it is an override in fitting, algebra, variance, widening, inference and settling (about 20 sites, §2). Contained complexity is low.

**Large units touched:** `resolve-type.ts` 460 lines, `inference/system/bounding/bounds/index.ts` 469, `relate.ts` 418, `settle.ts` 383 (with the `least` path through `decide` and `expectedChoice`), `rules/kinds/data-kinds.ts` 359.

**Dead or near-dead:**
- The `codeModeOf(false, markType('ista'))` argument (`frames.ts:171`).
- `kind-settling.ts`'s sendability branch, once defaults are written.
- `usage-walk.ts`'s `'ordered'` arm is already identical to covariant.

**Name collision:** `qualifierOf` names both the `TypeRules` qualifier and the binder's enum-alias `qualifierOf` (`binder/link/qualifiers.ts:34`). There are also two `qualifiers.ts` files (`checker/types/properties/` and `syntax/tokens/words/`).

## 7. Tests

**Tests that build marks through the TS API.** 8 files, 37 occurrences of `simpleMark`, `markType`, `sendType`, `markOrder`, `sendabilityOrder`, `*Send` or `literalType('<mark>')`:
- `types/type/mark-orders.test.ts` (property tests of both orders; deleted with them)
- `types/type/index.test.ts`
- `types/identity/identity.test.ts`
- `types/parts/widening.test.ts`
- `types/fitting/fit/fit.test.ts`
- `types/algebra/recursion/closing.test-kit.ts`
- `rules/lifetimes/type-facts/externs.test.ts`
- `resolution/choosing/binding/binding.test.ts`

About 12 test files call `functionType(` or write `mark:` directly. The most are `index.test.ts`, `fit.test.ts`, `binding.test.ts` (4 each) and `inference/inference-laws.test.ts` (3).

**Tests that use Istalang source text.**
- 72 `.ts` test files hold source mentioning marks (`in Mark`, `"simple"`, `"ista"`/`"live"`, `ista fn`, `live fn`, `DataKind<`, `in Sendability`), about 547 matching lines.
- 84 `.ista` files under `src/` and `test/` match too.

Key suites:
- `types/type/fn-orders.test.ts`: slot variables by order, written in source with `M in Mark` and `S in Sendability`.
- `types/properties/qualifiers.test.ts:16-23`: reads a mark parameter as a value, which becomes 5890.
- `rules/kinds/*.test.ts`: 6 files plus `kinds.test-kit.ts`, all source-based.
- `compiler/proposal-8-behaviour.test.ts`.
- `algebra/universe.test-kit.ts:44`: `fn member<K in Mark>`.
