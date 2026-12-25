---
owner: tech-lead
description: bugs found while examining the todo-backlog phases that sit outside the phase that found them — read before closing the task or planning its follow-up
status: active
applies_to: todo-backlog
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [todo-backlog, debts]
---

# todo-backlog: debts

| Id | Debt | Size | From |
|---|---|---|---|
| D-P1-1 | 5232 and 5233 can contradict at a third keep: in `examples/orm/library/sql/cells.test.ista` (`columns`, before f0a0beaf62), `inner` kept in three `ResultColumn`s with `clone` on the last two gave 5232 at the last keep without `clone` and 5233 (unneeded clone) with it; the phase moved the `clone`s to the first two keeps. Not reproduced smaller: `[inner, clone(inner), clone(inner)]` of a local list is clean. Reproduced small by p1's QA: `fn wrap(r: Array<Int>) -> Array<Array<Int>>: [r]`, then `const row = [0]`, `let grid = wrap(row)`, `grid.push(row)`, `grid[0].push(1)` gives 5232 at the second `row`; written `grid.push(clone(row))` as it asks, it gives 5230 at `wrap(row)` and 5233 on the `clone`; only `wrap(clone(row))` settles it (`src/runtime/testing/kept-twice.test.ts`, "a call's result"). Find which rule is wrong (kept-twice counting a keep at the variable's last use, or `clone-uses` calling a needed clone unneeded) and make them agree; a conformance case under 7.2. | small | p1 review, seen by the implementer, 2026-12-25 Paid in P11 (4c16565972): `clone-uses` called a needed clone unneeded; `handsItsSourceOn` reads `heldInResult` too, held by conformance `invalid-kept-parts.ista` `besideACallsResult`. |
| D-P1-2 | "A call's result holds its argument" is spelled three times: `heldInResult` (copies/keeps.ts), `BackSteps.result` of `temporarySteps` (copies/flow-values.ts) and of `sharing` (lifetimes/analysis/grains/nodes.ts), each its own test of `relation` and `input`. One named predicate per meaning in `value-sources.ts`. P3 rewrites that file: fold it there. | small | p1 review 2026-12-25 Paid in P11: `holdsArgument`, `isReadOutOfArgument` (copies/result-arguments.ts), `isPartOfArgument` (kept-twice/names.ts), `sharesArgumentNode` (grains/nodes.ts), each beside its users as cohesion places them. |
## Found in P9 (QA)

- [x] **A kept closure reading a parameter inside a string template raises no 5180.** `fn(): order.id`
  pushed into a `&` parameter's array reports 5180 on `order`; `fn(): "id ${order.id}"` kept the
  same way checks clean, and so does `"n ${order.lines.length()}"`. Not re-run on the phase's base;
  the phase changed only 5180's message.

  ```
  struct Order { id: String, total: Int, lines: Array<String> }
  struct Box { fns: Array<fn() -> String> }
  fn kept(order: Order, box: &Box):
    box.fns.push(fn(): "id ${order.id}")   # clean; `fn(): order.id` is 5180
  ```
  Filed in P13: tracker B931.

- [x] **5180's offer can name a constant that already exists.** With a parameter `id` beside `order`,
  the message offers `const id = order.id`, which redeclares `id`.
  Filed in P13: tracker B932.

- [x] **A lambda's one-line body is not a statement for §11.1.** `fn trim(…): if full: items.pop()` and
  `{ if it: items.pop() }` compile; `fn(c: Bool): if c: items.pop()` is 5006, with or without
  `-> Unit`. §6.4 calls that body an expression, §11.1's list of value positions doesn't name it:
  the spec should say which it is.
  Paid in P9: it is the lambda's one statement, as a declared function's one-line body is; §11.1 says so.

## Found in P12

- [x] **Lowering has no guard against an endless instantiation.** The expansion graph is the only
  thing stopping one, so any way a witness is chosen that the graph has no edge for is a stack
  overflow after 12-16 s, in a build and, through a constant's call, in `check` (P2's and P12's QA,
  both). P12 kept the fix in the graph (expansion/functions.ts, "Rejected"): a check lowers nothing.
  A limit in lowering reporting an internal error instead of overflowing is a separate net; the
  lead decides whether this task builds it.
  Paid in P13: an instance whose type arguments nest deeper than any code writes (`nestsTooDeep`, the checker's one depth limit, types/type/type-children.ts) is refused by its function's name, an invariant error pointing at 5111 (`lowering/tables/instances/endless-instances.ts`), in about a second where the stack overflowed after six.
- [x] **A keyed write's conversions are derived twice.** `KeyedFieldFit.fields` (read by `madeFits`)
  and the `isKeyedFit` branch of `conversionsOf` (types/fitting/any-conversions.ts, read by the
  lifetimes' copies), which relates the value to each member of the place again. `conversionsOf`
  could read `fit.fields` and drop the branch, once the two are shown to agree (P12 review, nit).
  Filed in P13: tracker Q252. Tried here: no test reads the `isKeyedFit` branch (it can return nothing and every lifetimes, copies and conformance 07-16 test passes), so the two can't be shown to agree yet; the row asks for that test first.
- [x] **`writtenFits` repeats one filter** (`step === 'misfit' || isExact(step.fit) ? [] : [step]`)
  on its two branches (constructs/statements/assignments.ts): one local helper (P12 review, nit).
  Paid in P13 (8067e57abf): one local `converted`.
- [x] **`expansion/` and `used-code/` import each other's folder** (`run-code.ts` reads
  `used-code/names-read.ts`, `used-code/index.ts` reads `expansion/run-code.ts`): no file cycle;
  `names-read.ts` would sit better beneath both (P12 review, nit).
  Closed in P13 with no change: `names-read.ts` one folder up makes `constructs/declarations` 13 entries against its limit of 12, and anywhere outside it is a misplaced export, both its users being there (`npm run cohesion`). No file cycle exists; the two folders are one feature's.
- [x] **`isTopConstant` sits in `rules/flow/function-code.ts`, its type in `syntax/items.ts`.** The
  cohesion check refuses the guard in `syntax/` while every user is in the checker; a user outside
  it (lowering's `globalOf`, the editor's `entity-items.ts`) would let it move (P12 review, nit).
  Closed in P13 with no change: moved beside its type, `npm run cohesion` reports it misplaced (every user is in the checker), as the debt foresaw; it moves when a user outside the checker appears.
## Found in P6 (review)

- [x] **A function value loses its instance when translated into a build that makes none of its
  function.** P6 gives a dictionary to each instance code makes a function value of
  (`lowering/tables/folding/function-values.ts`). A snapshot's closure of instance K, read by a build
  where K's class is shared and nothing makes a value of it, becomes a closure of the shared entry
  with no dictionary, and is saved so; a third build that dropped another member of that class then
  refuses it (`translation/plan.ts`, "An instance by its key"), which is S2 again, two upgrades
  apart. Not reproduced. A dictionary for every class of several members closes it and deletes
  `sharing`, `membersOf`'s several members, `valuedEntries` and the all-or-nothing rule, at 1.07%
  more of the release module and one Definition format move: the human's call.

## Found in P8 (review)

Each is known to P8 (`research/test-tiers.md`) or made reachable by it, and has no tracker row yet.

- [x] **A reporter given on the command line silences the run's guards.** `vitest run --reporter=json`
  replaces the config's reporters, `LimitReporter` and `UnfinishedReporter` with them (finding 7),
  so a dead worker's files go unnamed again. Hold the guards where a flag can't drop them (a plugin,
  as `runLimitsPlugin` is), or add them to whatever reporters the run was given.
  Probed in P8: at `configureVitest` the run's reporters aren't set yet, and vitest 5.0.5 offers a
  plugin no later hook; pushing onto `vitest.reporters` from a timer works but races the run's start.
  Filed in P13: tracker Q253 (no sound hook in vitest 5.0.5, as P8 probed).
- [x] **`test/documents.test.ts` is 110 s of the quick tier's 246 s wall.** Slicing it (`test/slices.ts`)
  cuts the tier by about a third.
  Filed in P13: tracker P78.
- [x] **The quick tier's workers still grow with the files they run** (2.9 GB of a 6 GB limit): the
  cause that killed slow workers is bounded there, not removed.
  Filed in P13: tracker P79.
- [x] **The package's exports are stated twice by hand.** `tsdown.config.ts`'s `entry` lists the source
  of every module package.json's `exports` names; `packageSources` (`test/package-sources.ts`) now
  derives those sources. The entries should be that derivation plus the executable.

## Found in P11 (review)

- [x] **A function value holding nothing tracked is no node, so what it runs is a second fact carried by hand.**
  `FlowState.callees` rides beside the reach paths, and every path operation grew an "or it runs
  something" arm in P11: `isKnownPath` in `carryPaths` and `endPathsFrom`, the turned guard in
  `copyValue` (`!isTracked(into) || isLive(from)`), `calleesMade` beside `madeParts`, `calleeRead`
  beside `readOf`, `known` in `capturedBindings`, and a `tsm.json` export exception for
  `state/paths.ts`. Ask whether a function value always being a node (its callee a fact of the
  node, carried by the one `copy`) deletes the arms; bigger than P11, pre-existing shape.
  Filed in P13: tracker Q254.

## Found in P13

- [x] **hosted-app's executor arms each stored instance itself** (`host.arm`) where `ista/host` has
  `Host.resume()` (the merge review's question).
  Filed in P13: tracker Q257, as a question.

## Found in the merge review

- [x] **The open rows above are not in `docs/work/tracker.md`.** P11's QA and P4's, P5's reviews filed
  straight to the tracker (B924-B930); P8's, P9's, P11's and P12's reviews filed here. This folder
  goes to `docs/work/done/`, which nobody reads for debt: move every `[ ]` row to the tracker when
  the task closes.
  Paid in P13: every row above is ticked with its commit or its tracker row (P78, P79, Q252-Q257, B931, B932).
- [x] **A value kept twice is found by names, and what has no name is taken as not kept**
  (`copies/kept-twice/names.ts`: `namesGivenBy` gives `[]` for an unknown operation, an unseen call,
  a cursor nobody knows; `holderKey` gives none for state no value roots). Each way a value travels
  that naming doesn't model is a miss (B929, B930's five shapes), and each it models loosely a
  `clone` nobody needs (B927), in 800 lines beside the lifetimes' own node analysis. Ask first
  whether the unknown can default to "may be any part of what it was computed from" (`variablesOf`
  already walks that), so new shapes over-ask instead of missing, before another shape gets its arm.
  Filed in P13: tracker Q255.
- [x] **What a `ResultSource`'s relation means is asked in four files**: `keptInResultState`,
  `isOwnInput` (lifetimes/summaries/value-sources.ts), `holdsArgument`, `isReadOutOfArgument`
  (copies/result-arguments.ts), `isPartOfArgument` (kept-twice/names.ts), `sharesArgumentNode`
  (grains/nodes.ts). D-P1-2 asked for one home in value-sources.ts and was closed by the cohesion
  check's placement instead; "own value" is `input.kind === 'parameter'` in two of them and
  `isOwnInput` in a third. A new relation kind means reading all four. One home beside the type,
  with the `tsm.json` line saying why.
  Filed in P13: tracker Q256.
- [x] **`hosting` and `turn` each name two things.** `src/hosting/` (a host's loop) beside
  `runtime/host/entries/hosting.ts` (what a runtime's worlds share), and `hosting/turns.ts` (one
  activation at a time per instance) beside `entries/host-turns.ts` `hostTurn` (a microtask of its
  own). Rename the older pair for what they are.
  Paid in P13 (b569e4b955): `runtime/host/entries/hosting.ts` `Hosting` is `entry-worlds.ts` `EntryWorlds`, `host-turns.ts` `hostTurn` is `apart-calls.ts` `calledApart`.
- [x] **`Reading` (`{ copy, summaryAt }`) is declared twice,** in `kept-twice/index.ts` and
  `kept-twice/names.ts`, and the same pair is passed positionally to `keptValuesOf` and
  `heldInResult` (keeps.ts): one exported type, one way to pass it.
  Paid in P13: the pair is gone. What a call does is a field of the flow it was built from (`CopyFlow.summaryAt`, copies/flow-facts.ts), so every function of copies/ takes the flow alone.
- [x] **design.md states K4-K8's "Then" as true** while B928-B930 pin the shapes still missed, and
  `kept-twice/index.ts`'s banner says "never miss one (§7.2)": say which remain, or point at the rows.
  Paid in P13: design.md § P11 and the kept-twice banner say what B928-B930 leave open, with their roots (Q254, Q255).
