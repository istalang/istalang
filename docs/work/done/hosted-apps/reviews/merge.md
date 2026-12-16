---
description: merge review of the hosted-apps branch against main (host activation, keys, interface export, budgets, checker, FormBuilder, bpms-app) — read before fixing merge findings or re-reviewing the merge
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [review, hosted-apps, merge]
---

# Merge review

```
REVIEW: merge
VERDICT: changes required
```

This report is a second opinion. Check each finding yourself and decide; nothing here is an instruction.
Every location was read on `feat/hosted-apps` at 717248909. The two runtime bugs, the schema direction,
the duplicate diagnostic, the budget spread, the generator's temp folder and the two 401-line files were
checked by hand.

## QUALITY: must fix

1. **Derive, don't mirror / DRY.** Each read-back path has to re-attach a host call's answer handler by hand.
   - `Invocation.host` is persisted, but its `answer` closure is rebuilt from `Resident.answers`, a map that is
     stored and kept in sync. It is built in `instances/residents.ts:105-110` and rebuilt in `commits.ts:79-83`.
   - Only 2 of the 3 `restore` call sites pass it: `residents.ts:111` and `commits.ts:222` do,
     `recovery.ts:48` does not. That is correctness bug 1 below.
   - An invocation is also assembled in four places: `resident.ts` `invocationOf`, `host-answers.ts:24-30`
     `hostInvocation`, `restore.ts` `unheardInvocation`, and `resident.ts` `replayed`. "The host hears the panic"
     is written twice, in `host-answers.ts:81` and `activation.ts:136`.
   - Cost: every future read-back path has to remember the map, and forgetting it fails silently.
   - Direction: `restore` builds each invocation from its persisted `host` through one `invocationOf` and one
     `hostHears`. That deletes `Resident.answers` and both places that build the map.
2. **One representation per meaning.** The interface's JSON Schema is one schema for two directions.
   - The `json-schemas.ts` banner says it describes "what a type's codecs write and read", but the rules mix the
     two directions:
     - `Float: {type: ['number','null']}` is the writer's rule, yet `Float.fromJson` (`json.ista:140`) refuses `null`.
     - `bigIntSchema` is string-only, yet `_decodeBigInt` (`json.ista:188`) also reads an `Int`.
     - Required fields follow the reader.
   - Start parameters (the host's input) get the same schema as results (`description.ts` `typed`).
   - Cost: hosts validate install and input forms against a schema that is wrong in both directions. The format
     is published as `istalang-interface` v1, so fixing it later means a format bump.
   - Direction: `schemaOf(type, direction)`, reusing `JsonDirection` from `json-form.ts`. Parameters are
     `read`; results and constants are `write`.
   - While v1 is still open, two more items:
     - An annotation's `type` is text (`interface.ts`), while every other type in the interface is a structured
       `KeyType` ("never re-parsed text", design §5).
     - `runs` sits beside `mark` although it is derived from it (`description.ts:216-217`). Drop one, or say why
       a host needs both.
3. **DRY: a hand-copied list.** `json-schemas.ts:44-55` lists the text-codec std types (`decimal`, `regex`, `time`,
   `duration`, `zone`, `dateTime`) by hand, and its test lists them by hand again.
   - The knowledge lives in the std's `toJson … json.encodeText(self)` witnesses.
   - Cost: a new std type that crosses as text silently becomes `{}`.
   - Direction: derive the list from those witnesses, or at least add a test that enumerates them.
4. **No double standards.** Two diagnostics report "argument is not a member of a `K in U` union":
   - the new 5147 `noMemberArgument` (`diagnostics/calls.ts:250`);
   - the existing 5131 `notMemberArgument` (`calls.ts:220`, from `fitting/member-arguments.ts`
     `reportNotOneMember`).
   - The union is printed three ways, and there are two `memberUnionOf` functions with different meanings:
     `infer.ts` and `conditions/reading/guarantees.ts:53`.
   - Direction: one code and one renderer in `member-arguments.ts`, used by 5130, 5131 and 5147. Rename one
     `memberUnionOf`.
5. **DRY: `typeof` duplicates existing reads.**
   - It splits its path itself (`types/written/names/declared-values.ts:50-53`). `names/named-paths.ts`
     `namedPathOf` is documented as the one home for that split.
   - It builds a function's value type a second way: `declared-values.ts:84` `wholeFunctionType` against
     `named-functions.ts:166` `valueTypeOf`. The copy already drops `rest`, and only a test holds the two equal.
   - Direction: `namedPathOf` over `Identifier[]`, and `typeof(f)` typed the way `const copy = f` is typed.
6. **No double standards: per-entry options.** Per-entry host options come in six shapes:
   - `Entry`, `StartRequest`, `ActivationOptions`, `HostEntry`, `Start` and `LiveStart`, each carrying
     `externs` (and some of them `budget`) separately;
   - `Hosting.world(entry, reports)` takes `reports` beside the binding;
   - `runtime.test-kit.ts` re-wraps five host calls only to add externs.
   - Merging is also wrong: `hosting.ts:49` `{...this.binding, ...binding}` replaces the whole `Budget`, so an
     activation's `{fuel}` silently drops the runtime's `snapshotBytes` cap. No test covers an activation's budget.
   - `retry` takes no budget. A fuel panic repeats on retry, so the only way out is `terminate`.
   - Direction: one exported `HostEntry {externs?, budget?}` that every request extends, budgets merged field
     by field in that one place, and `reports` folded into the binding.
7. **Normalize at construction.** No `Budget` is validated.
   - `new Fuel(limit)` takes `NaN` as "never runs out" (`run/executions/fuel.ts:40`). `Infinity` or a value over
     the chunk leaves the small-integer range the benchmark assumes.
   - `snapshotBytes` is not validated either.
   - Direction: check every field once, as a non-negative safe integer, where a binding or start option is accepted.
8. **Make illegal states unrepresentable (fuel).**
   - `natives/costs.ts` `elementsIn` returns `0` for anything that is not a string, array or map, so `walks: [n]`
     on a struct or a Json value silently charges nothing.
   - `log.write` is declared `fixed` but walks the whole message and fields (`stdlib/log/natives.ts:27`).
   - Five natives are declared `fixed` but spend inside `changesOf`: `push`, `_popLast`, the array `setIndex`,
     and the map `delete`/`setIndex`. `spendsItself` is read by nothing except a test, and the `costs.ts` banner
     says natives are charged "in one place", which is no longer true.
   - Direction: `elementsIn` refuses (`unreachable`) a value it cannot measure. There is one rule for costs,
     "declared, or spent by the native or its context", marked in the table. `log.write` charges by size.
9. **Cohesion by feature.**
   - `WorldProgram` is defined in `instances/resident.ts:21`, but it is the deployable program identity. The
     public `istalang/live` API (`live/program.ts:22,55`) imports it from a module about one resident.
     Move it beside `deployed` (`entries/programs.ts`) or into a `program.ts` of its own.
   - `compile.ts` imports lowering's `program-interface/{assemble,describe,constant-leaves}.ts` directly. AGENTS
     says a phase is used only through its entry module.
     - `constantLeavesKey` leaks out only to make a round trip to the CLI.
     - The literal `'constant leaves'` is repeated in `entry-kinds.ts`.
     - Expose the interface through `lower.ts`, and have `describeProgram` return the leaves' key.
10. **DRY: one rule written twice.**
    - Reading a stored snapshot: `instance-calls.ts:44-51` `committed()` re-does `Residents.stored`
      (`residents.ts:94-97`).
    - Naming a declaration: `starts.ts:262` `namesStart` against `description.ts` `exportedConstants.named`. Use
      one `namesDeclaration`, so `--start` and `--const` can't drift.
    - Key sorting: `assemble.ts:103` and `json-schemas.ts:73` both sort keys that `codec.ts` already writes
      canonically. Delete both; only the `required` array sort is real.
11. **No double standards (test).** `test/bpms-app.test.ts:186-192` reads the interface with `JSON.parse` and
    re-declares `ListedStart`.
    - `interfaceFormat.read` and the `ProgramInterface`/`InterfaceStart` types already exist, and
      `program-interface.test.ts` uses them.
    - Plain `JSON.parse` also differs from the canonical codec on Ints.
12. **Side-effect-free tests.** `examples/FormBuilder/form-builder/generator/generate.test.ts:79` runs `mkdtempSync`
    inside `examples/FormBuilder/src` and `examples/bpms-app/leave`.
    - A killed run left `src/generated-*/probe.gen.ista` behind during this review.
    - Concurrent `examples.test.ts` and `bpms-app.test.ts` runs load whatever is there.
    - Direction: use a throwaway package in the OS tmpdir that links FormBuilder.
13. **Size limit (AGENTS: 400 lines).** `runtime/host/instances/snapshot/restore.ts` and
    `checker/wiring/body/body-checker/index.ts` are both 401 lines, pushed over by this branch. Finding 1 shrinks
    `restore.ts`.
14. **Stale citations (scout rule).**
    - `instance-state.ts:10` points at `instance-calls.ts` `stateOf`, which is now in `standing.ts`.
    - `test-world.ts:17` points at `inspectionOf`, which is now in `standing.ts`.
    - `durable-world.ts:19` says `index.ts`; it is `hosting.ts`.
    - `run/externs.ts:61` says `version` is "its Definition's content hash"; it is now the run tables' identity.
    - `docs/reuse/runtime-and-persistence.md:51` still lists `HostBinding` externs.
    - `reached.ts`'s reuse line is still in `docs/reuse/testing.md`.
    - `start-keys.ts` cites §19.2 for `keyOf`.

## QUALITY: filed as debt (in debts.md)

1. Generator split. The path walk is written three times (`model.ts:60` `resolve`, `model.ts:249` `canonOf`,
   `unit-gen.ts:101` `access`). `Emitter` mutates `Unit.keyCount`. `UnitGen` mixes model types with view
   emission. Also, `model.ts:132`'s "snapshot needs rowType" rule could be a `form-spec.ts` type. → debts.md
2. A start's mark and async-ness come from syntax for functions but from types for lambdas
   (`boundary/starts.ts` ~106 against ~121-130). "Is ista" is decided in both `runsOf` and `startEntry`. → debts.md
3. A location (`module:line:col`) is spelled in three homes: `description.ts:334`, `traces.ts:208` and
   `instance-keys.ts:88`. Use one `locationText` in `foundation/text`. → debts.md
4. 5026's admit list and 5021's are hand-copied, not read from where the checker decides them. The computation
   also admits instantiated generic functions, which design §2 excludes. → debts.md
5. String search is charged two ways: `includes`/`indexOf` are whole-string natives, while
   `lastIndexOf`/`split`/`replace` are `.ista` over `_find`. Move them to `.ista`. → debts.md
6. The snapshot cap encodes the snapshot text a second time just to count bytes (`commits.ts:119-123`), so at
   the moment it refuses it holds twice the cap. → debts.md
7. The formatter prints a qualified name in three places (`types.ts:57`, `types.ts:119`, `patterns.ts:21`).
   `TypeofType` writes `typeof(` as text instead of `enclosed`. → debts.md
8. `Recompute` lives in `views.ista` but is used only by `repeat-views.ista`. → debts.md
9. The fuel spender is passed in three shapes: `Pick<Fuel,'spend'>`, `charging(steps)`, and `run.fuel.spend`. → debts.md

## CORRECTNESS

1. `recovery.ts:48` calls `restore(resident.run, snapshot)` without `resident.answers`. On retry, a host call
   still running becomes `unheardInvocation()`, and the next commit drops its `host` for good. On terminate, the
   design §4 answer `unanswered` never comes. No test covers either case.
2. `runtime/host/index.ts:64-72`: if a built module of hash H is deployed first, `memo(byHash, H, …)` caches it.
   A later deploy of the Definition with hash H skips `writeDefinition`, which sits inside the memo factory. A
   runtime later opened over that store without the built module refuses H's snapshots as unknown. That breaks
   §4's "snapshots move between the two". Move the write outside `memo`; it is idempotent.
3. Question: `reaches` lists only host externs (`assemble.ts` `reachedExterns`). Proposal §7 and design §5 say
   "externs and constants". Was dropping context constants deliberate? If so, amend the spec and design.

## INTEGRATION

1. **Program identity.** It is now derived from the run tables (`keyedTablesOf`) for both deploy paths, which is
   good. The deploy memo ignores which path came first (correctness 2).
2. **Starts table seam.** It is consistent: `runsOf` is the one home for `runs`, and `start-keys.ts` reads
   `target` by body.
   - The interface re-derives `runs` instead of reading `definition.starts`.
   - `describe.ts` computes `held` from the unoptimized Definition, while `assemble.ts` computes it from the
     optimized one. That is one fact read from two inputs; pass `held` through.
3. **Effect keys.**
   - The code and spec §17.3 / §14 agree on (instance name, lifetime draw ordinal).
   - Design §4 and proposal §72 still say (context, segment, ordinal). Design also says `ExternBinding`, where
     the code has `HostExterns`.
   - bpms-app's stub checks only `stringContaining('case-1')`, and `_send` ignores the key. Nothing runs a
     segment twice, so the effect-key half of §9 is asserted nowhere. That is for QA; flagging the gap only.
4. **`keyOf` after `--start`.** A `--start` build lists only the named starts (`lower.ts:~138`), so `keyOf`
   gives `none` for every other function, while tests see every key. This is allowed, but `keyOf`'s doc in
   `runtime.ista` doesn't say it.
5. **Wrapping a converted function.** `changesLayout ? closure(wrapping, [v]) : v` is decided in two places:
   `lowering/tables/constants.ts:111-118` and `functions/fits/index.ts:164-170`. Share one `wrappedOrSame`.
6. **Live budgets.** `LiveStart.budget` accepts `snapshotBytes`, which does nothing in a live run. Use
   `Pick<Budget,'fuel'>`.

## ARCHITECTURE DOC

`architecture.md` is accurate for folders and entries. It needs these updates:
- **design.md:**
  - effect-key spelling and the `HostExterns` name (§4);
  - §8 says "TypeScript compiler API", but `validate.ts` runs `tsc`;
  - §6 says "budget through start options", but `DeployedProgram.start` takes none.
- **`docs/reuse/`:** the stale lines in QUALITY 14.
- **`examples/bpms-app/WALKTHROUGH.md:201`:** a panic is the activation answer `panicked`, not `Err`.

## ROOT CAUSES

- **No shared per-entry contract.** Design §4 and §6 each added an option (externs, budget) to whichever request
  a phase owned. Nothing named one `HostEntry` shape with merge semantics. The result is six shapes and a budget
  merge that drops a cap (QUALITY 6).
- **Behaviour kept beside persisted data.** An invocation's host side is persisted as data, but its behaviour
  (the `answer` closure) is mirrored in a map beside it instead of being derived from the data on restore. Every
  mirror needs a sync point, and one sync point was missed (correctness 1).
- **A contract with an undefined direction.** "What the codecs write and read" names two different sets, and the
  design never said which one a host validates against (QUALITY 2). Read and write must be explicit in every
  boundary contract.
- **Copying lists instead of reading the owner.** `textTypes`, 5026's and 5021's admit lists, and `typeof`'s
  path split and function type each copy a rule from its owner and rely on a test to hold the copy equal. The
  reflex should be to read from the owner, or to move the rule so it can be read.
- **Splits made for the line limit.** The generator and `Inference.reading` were cut where the line count
  needed a cut, not along concerns. The duplicated path walks and the "read it afresh" temporal coupling come
  from that.

## Re-review of the fix commits (32581ff4d..a8e2250c0)

```
VERDICT: changes required (small)
```

This is a second opinion; validate before acting.

**Fixed and checked:**
- Every correctness finding.
- QUALITY 1: one restore site, read-back calls built through `answering.ts`.
- QUALITY 2: schema directions, `types` split into read/write, annotation `KeyType`, `runs` dropped.
- QUALITY 6: one `HostEntry`, budgets merged field by field and validated, `retry`/`terminate` take it.
- QUALITY 7, 8, 9, 10, 11, 12, 13, 14.
- Debts: location text, formatter `qualified`, string search, snapshot bytes, fuel spender, `Recompute`, generator.

### Must fix

1. **DRY (introduced by the fixes): `noted-checks/any-entries.ts:62-74` rebuilds reach's callee closure by hand.**
   - Its `calls` callback is word for word `rules/reach/index.ts:84-87`.
   - Its `through` callback re-does `instantiatedBy`.
   - `writtenCallsOf`, `passesOn` and `ownParametersOf` were exported only so this copy could exist.
   - It also dedups by `spelledKey`, where reach dedups by `typeKey`, so an entry spelled through an alias is kept twice.
   - Direction: export one "calls passing on own type parameters" helper and `instantiatedBy`, use them in
     both places, and key by `typeKey`.
   - Separately: the `any(C)` check is new behaviour (5156, a change to emptiness) shipped inside merge-fix
     commits. It is authorized in decisions.md, but plan.md's P9b list should name it.
2. **DRY (QUALITY 5, still open).** `typeof(f)` and `const copy = f` are still typed by two builders,
   `declared-values.ts:85` `wholeFunctionType` and `named-functions.ts:169` `valueTypeOf`.
   - They differ in which parameters they keep (argument slots against all of them) and where the mark comes
     from (`markMaking` against `kindOfFunction`).
   - Direction: one "whole function value type" that both call.
3. **One shape per concept.** `surface/body/instantiated-conversions.ts:18` adds `TypePair {from,to}`, which
   duplicates `PartPair` (`conversion-parts.ts:44`) and shares its name with a different type in
   `paired-parts.ts:25`. Reuse `PartPair`.
4. **One input per fact (INTEGRATION 2).** `held` is still read from both the unoptimized Definition
   (`description.ts:187`) and the optimized one (`assemble.ts:76`). Describe externs from the optimized one only.
5. **DRY (INTEGRATION 5).** `fits/index.ts:167-171` `partsConverted` builds the wrapping closure inline, where
   `wrappedClosure` (`:195`) already does it. Have one call the other.

### Filed as debt (in debts.md)

- `textTypes` is held to the std only by a regex over a one-line `toJson` spelling. Derive it from the resolved
  witness.
- Whether a function is startable still comes from syntax (`function-roles.ts:29-30`), while its mark and
  awaits now come from types.
- `unionForMember` (`member-arguments.ts:68`) still prints the union with plain `typeText`, a second spelling.
- `hostExternKeys` belongs in `definition/analysis/`. `lower.ts:262` writes
  `Parameters<typeof listConstantLeaves>[2]` instead of `readonly ConstantLeaf[]`.
- Splits made for the line limit: `body-locals.ts` `hereOf`, and `fact-entries.ts` holding the table's core
  types away from the table.

## Re-review 2 (2e04f15b4..eb80c5327)

```
VERDICT: approve
```

All five open must-fix items are fixed:
- `any-entries` uses reach's `passingCallsOf` and the shared instantiation, and keys by `typeKey`.
- `typeof(f)` reads `namedValueType`, the same type `const copy = f` gets.
- `PartPair` is reused.
- `held` is read once, from the optimized Definition (`heldHostExterns`).
- `partsConverted` calls `wrappedClosure`.

The five debts from the first re-review are paid too. `c6664b847`, which gives each run its own copy of the
host module, is a contained test-isolation fix; nothing to flag.

## Re-review 3 (eb80c5327..ec6a97f56: P10, validation fix)

```
VERDICT: approve
```

This is a second opinion; validate before acting.

- **bpms-app on the new constructs (P10).** Code falls, and nothing duplicates.
  - The extern wrappers `_stage`/`_send` collapse into externs with defaults.
  - The `query`/`eq` overload pairs collapse into one `Table<R> | Linked<R>` receiver.
  - The two `run` overloads collapse into one defaulted `check`.
  - The balance read-modify-write, written twice, now has one home (`changeLeft`, with `_leftOf` shared with
    the lookup), and a test drives both of its callers.
- **FormBuilder `Expr<T: Encodable> = T | Thunk<T>`.** One home for "a constant or a computed prop"
  (`toValue`/`toFn`), replacing `Label`'s String-only case.
  - The `Encodable` bound is what makes the match decidable, and it is stated.
  - The props that stay `Thunk` are defensible: `when`, `value`, `schema` and `rule` only make sense computed.
  - The constant overloads of `checks.min`/`max` are a quarantined workaround with their reason inline, and
    they are filed as a debt.
  - On that debt's wording: under `T: Encodable`, a closure can't be `T`, so the gap is that inference doesn't
    use the bound to rule out a member. It is not that inference "takes the closure". Whoever fixes it should
    look there.
- **Release size.** The limit rises by 6 KB raw for the per-prop test. That is an accepted trade, recorded in
  the test's banner.
- **`validation/parts/built.ts` (`d50974d08`).** A shared entry's source union is read per instance where its
  type is a slot as well as its placement. The rule is general, its banner gives the reason, and a test was
  added.

## Re-review 4 (506080c8f..8a8309b9b: P11a inference, P11b views as nodes and register naming)

```
VERDICT: changes required
```

This is a second opinion; validate before acting.

**FormBuilder and bpms-app are clean.**
- `Builds` / `ViewNode = any(Builds & Inert)` replaces every `fn at: ….build(at)`.
- `MountView` makes a mounted form a node.
- `checks.min`/`max` take one `Expr<T>` each.
- `70e34ff2b` gives "registers an instruction reads" one home (`operandsOf.read`).

### Must fix

1. **DRY / no double standards: `codegen/registers/names.ts` re-derives register facts the optimizer already owns.**
   - **Writes:** `interferenceOf` (`names.ts:84-86`) counts every `written` operand as written on every path.
     `definition/instructions/effects.ts` says liveness reads writes through `writtenGoingOn`, and the
     optimizer's `usesOf` (`optimizer/entry-facts.ts:100`) does. For `rebound`, the name allocator then assumes
     the earlier value of `dst` dead on the path that goes on. Nothing reads that value today, so this is a
     latent soundness risk rather than a bug.
   - **Pinned registers:** `names.ts:54` lists lend and transient registers by hand, beside `pinnedOf`
     (`entry-facts.ts:109`).
   - **Interference:** `names.ts:interferenceOf` against `coalescing.ts:83` `interferes`.
   - **Live after an instruction:** spelled three times (`names.ts`, `entry-facts.ts`, `unwinding.ts`
     `readAfter`).
   - Cost: naming shares JS names between registers, so a rule drift between the optimizer and codegen is a
     silent miscompile in release builds only.
   - Direction: register uses (`read` plus `writtenGoingOn`), the pinned set, `liveAfter` and interference
     move into `definition/analysis/` beside `liveness.ts`, read by the optimizer, `unwinding.ts` and `names.ts`.
2. **The shipped code is barely tested.**
   - Every in-process test and golden run uses `indexed` names. Only the `sharedNames` sweep row runs
     `shared`, and it compares output only, with no holder count audit.
   - `terminated-unwinding.test.ts`, the case the catch's name pool exists for, never runs shared names.
   - Direction: `compiledInProcess` defaults to `shared`, so tests run what ships. `indexed` stays for the
     readable debug module. That also deletes the `naming` field threaded through the golden pipeline.
3. **No double standards: two mechanisms order a union's open members** (`fitting/fit/union-fit.ts:116-138`).
   - The condition tiers (`meetsCondition`, must, may, any) and `catchAllLast` (bare parameters last) both
     order them.
   - For `T | Thunk<T>`, `catchAllLast` alone decides: a closure binds `T = Int` with or without a bound.
     Yet §8.1's example and `union-fill.test.ts`'s banner credit the bound ("as no function is `Encodable`").
   - The tiers cost a new `TypeRules.meetsCondition` seam, a change to `RootGoals.meets`'s signature, and a
     conformance search on every union fit with an open member, including the hot `T?`.
   - Direction (simplest first): drop the tiers and the seam, keep `catchAllLast`, and fix §8.1's example. Or
     keep them, but give §8.1 a `T | U` example where the bound decides, test it, and judge only when there
     are 2 or more open members.
4. **DRY, small:**
   - `types/type/functions/futures.ts:147` `bodyValueOf` re-spells `outcomeOf`; use
     `awaits(q) ? outcomeOf(checker, given) : given`.
   - "Bare open type" is checked four times (`union-fit.ts` `isBare`, `bound-pairs.ts:35`,
     `substitution.ts:79`, `computed-types.ts:129`); export one `isBareOpen` beside `openKeyOf`.
5. **Spec wording.** §6.1 says a result that "may hold a function". The code counts only closures held whatever
   the instantiation, so a `-> T` result holds none. `kept.ts`'s banner states it correctly; make §6.1 say the same.

### Filed as debt (in debts.md)

- `esc` for a parameter that may be a function: the parameter side asks `mayBeFunction` (top-level union
  members), while the result side asks `holdsClosure` (it sees into products). So `(Int, Thunk<Int>)` returned
  as given needs no `esc`, but `Int | Thunk<Int>` does.
- `names.ts` pool keys mix two concepts in one string (`own n` / `'true'` / `'false'`).
- `codegen/instructions/index.ts` is at 387 lines.
- No optimizer test pins that a counter read only through a slot pass is live, as `70e34ff2b` now makes it.

## Root cause (this round)

- **Release-only paths drift from the shared analysis.** A size-driven feature (register sharing) re-derived
  the analysis it depends on instead of reading the optimizer's, and it runs only in release, which the tests
  barely exercise.
- **Layered fixes.** P11a layered a second ordering fix (bare-last, `38c22bc9e`) over the first (condition
  tiers, `5361204e9`) without removing the first once the second alone sufficed.

## Re-review 5 (8a8309b9b..51f859da1)

```
VERDICT: approve
```

Every must-fix from re-review 4 is fixed:
- `definition/analysis/register-facts.ts` is the one home of register uses (`writtenGoingOn`), the pinned set,
  `liveAfter` and `liveAtWritesOf`. The optimizer, coalescing, `unwinding.ts` and `names.ts` all read it;
  `names.ts` adds only the naming-specific rules (same-instruction, at-start).
- `emit` defaults to `shared` names, so tests run what ships, and the redundant sweep row is gone.
- The union's open members have one ordering (`catchAllLast`), and the `meetsCondition` seam is removed.
- `isBareOpen` is shared, `bodyValueOf` goes through `outcomeOf`, and §6.1's wording is fixed.
- The `esc` asymmetry is pinned by a test and stated in the spec.
- `instructions/index.ts` is down to 270 lines, `places.ts` split out by concern.
