---
description: P4e working findings — what each copy-rule narrowing guards, the root causes found in the nodes grain, and the parked effect-landing change; read before continuing P4e (holder provenance in the grain)
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-13
last_updated: 2026-12-13
tags: [visible-copies, proposal-25b, p4e, lifetimes, copies]
---

# P4e findings

Decision (koma, #72141/#72148): option A, edge provenance in the grain's `ReachState`. Widened
edges (`relateByTypes`, watched values) still count as holders; provenance lets the copy rule trust
the edges the flow made instead of re-deriving them. One home for "who holds".

## What each narrowing guards (switched off alone, at 750d4ec45's parent)

Measured over `src/compiler/checker/rules` + quick-fix tests, and every checker diagnostic of the
std, `test/corpus`, `test/suites`, `test/spec-suites` and `examples/FormBuilder` (a scan script
diffing `code offset:text` lines; 640 lines at the p4b merge).

| Mechanism (rules/copies) | Turned off, what changes |
|---|---|
| `opensClonedPart`, `awaitedFuture` | nothing anywhere (7056 tests too): deleted, 750d4ec45 |
| `isOnlyHolder` | 26 new demands: std prelude/json/futures/inbox/runtime/testing, FormBuilder `forms/views`, corpus `generics/local-uses`, `closures/transients`; 1 test |
| `readsState` | ~30 lifetimes tests, many FormBuilder demands |
| `isTrusted` | std/testing `_entries` (`tests`), corpus `lend-copies` ×2 |
| `isUnkeptMadeHere` | `test/suites/aliasing.test.ista` ×2 |
| `heldByWhatItWasReadOutOf` | std inbox/prelude/futures (disposal openings) |
| `readOutOf` (as trust) | 3 tests; `keptByHolding` 4; `keptAlike` 1 |
| `clonePartners` | the 5234/5235 marks of corpus `elements`, `span-replace`, `spawn-isolation`, `nested-copies` |

## Root causes found

1. **A callee's keep into a `&` place held in a cell is a containment** (`isOnlyHolder`'s
   `let xs = []; xs.push(x)` with generic `x`): `calls/effects.ts` `written` → heap owner →
   `placeHolds` → `changeValue` mutation → `ReachState.contain`, so the array variable *aliases* the
   item. The same keep into a place not in a cell goes through the nodes policy's `placeWritten`,
   which links it behind (as an item). `Effect` doesn't say where the value lands; the body lift
   (`callers/summarize.ts effectOf`) already tells the cases apart (`holds`: the place aliases the
   value, a field or a whole replacement; `reaches`: behind it).
2. **`clone` is `shares` at the nodes grain** (`clonedSummary`, rule 4 on purpose), so the grain
   never relates a clone to its source as one node: copies re-adds them (`clonePartners`).
3. **Reach mixes directions and origins.** `a ⇝ b` holds for a part `b` read out of `a`, for a value
   written into `a`, and after widening; copies re-derives which is real from flow patterns. The
   std/testing `_entries` case: a cursor over `tests` comes to reach `entries` (whose items share the
   cursor's items' closures) and `isTrusted` drops it.

## Paid by pune (after zuru)

- **(1) Result items** (cb9ef91fb): `GivenValue.items?` at the `nodes` grain, each relation of a
  node the returned value reaches; the caller holds an `item` path of the result related so
  (`given.ts giveItems`); blame reads it with the result's relations. Alone, no verdict moves.
- **(2) Landing** (4bd865a67): the parked change, plus blame following what an opener keeps where
  the node opened is an item it holds (`copies.ts #extraHolders`, `!own`). S10 keeps its 5230.
  S3 judged: with a plain parameter `o` the pushes are genuine second holders (base missed even a
  single `seen.push(o); seen[0].lines.push(l)`, no demand); the test now writes the proposal's
  line with a made-here `o` (keptTwice only) and adds the parameter case (5230 at `o`). Scan
  unchanged; `checker/rules` + quick-fix tests green.
- **`isOnlyHolder` after the landing:** switched off, 10 new demands (was 26): FormBuilder
  `forms/views` ×6, std/runtime `_serve` (`serving.push(...)`) and `_serveInstance`
  (`running[job.number] = ...`) 5231, std/testing `_disposeReceipt` (`each`) ×2.
  `_serve`: `serving` is a variable in a cell (node 27, its `behind` 51 aliasing it) and comes
  into the loop head already escaped, then `closeOver` relates it by types to a future's state;
  no operation of the recorded blocks escapes it (traced per operation), so the escape comes at
  the cell's making or a join. That is step (3)'s "made here, never escaped" origin: find why a
  local's cell in a `live async fn` is escaped before skipping it in `relateByTypes`.

## Parked: effect landing (branch `wip/p4e-effect-landing`, b9a0ecae7, now merged as 4bd865a67)

`Effect.lands: 'in' | 'behind'`; natives' keeps land behind (every `&` holder a native keeps into is
a collection, every `@Keeps` holder a handle); the body lift says `in` where the reference parameter
aliases the value, else `behind`; composed effects land behind if the first does; the nodes policy's
`placeWritten` contains for `in` and links for `behind`, now also for a place in a cell.

Result: every scanned diagnostic unchanged, but three normative tests move:
- S3 (`seen.push(o)` ×2, `seen[0].lines.push(l)`) adds a 5231 at the write.
- S10 (`inbox.pending()` then `ps[0].lines.push(l)`) loses its 5230: `Inbox.pending`'s summary goes
  from `result reachedBy self` to `result shares self`, and a caller's `share` with the handle
  doesn't reach its state, where the result's items are. Relating a shared result to the input's
  item (`given.ts relate`, as `reachedBy` does) broke two more tests (a native's unbounded result,
  S1's parts): result relations need the item/state path, not the handle.

So the landing is the root fix for cause 1 but needs result relations that name what holds the
result's items (the input's state or items), as K8's openings already lift to `isBehindHandle`.

## Also measured

- The two P4d std `clone`s (`std/testing _queueOf`, `std/runtime _takeOver`) still report 5230
  without them: they wait on the provenance.

## Paid by sila

- **`_serve`'s escaped cell** (8ac7f280f): `ReachState.readThrough` made everything sharing with
  the handle reach what is read through it, so a node the handle only reaches (the global a pushed
  future reaches, through `serving`'s cell) came to reach the cell's content whenever it was read
  again (a join's `materialize`, a later `serving.length()`). The global's own "reaches itself"
  effect (`reachesItself` → `link`) then escaped the content. A read through now leaves out what
  the handle only reaches: it could reach the content only through a cycle, which the write
  closing it relates. Unit test in `reach-state.test.ts` (red before).
- **What that edge carried:** `messages` in `Inbox.pending` reached its own cell content the
  same way, and that self-reach was the only way `items reachedBy self` reached the summary (the
  `messages[index]` put back into the slot has no node left at the return). `itemsGiven` now also
  says `reachedBy` for an input reaching a node the returned value is. S10 keeps its 5230.
- Scan unchanged; `checker/rules` (923) and quick-fix tests green. `isOnlyHolder` switched off:
  8 new demands (was 10), `_serve`/`_serveInstance` paid; left FormBuilder `forms/views` ×6,
  std/testing `_disposeReceipt` ×2.
- **`keptAlike` on own openings** (a9105f5f2): two collections one variable is kept in (the loop's
  `each` into `remaining` and `retracted`, std/testing `_disposeReceipt`) hold an item alike,
  never each other's own node; `keptAlike` now adds holders to item openings only. Test in
  `copies.test.ts` (5230 ×2 before, with `mut` parameters so `isOnlyHolder` can't mask it). With
  `isOnlyHolder` off: 6 left, all FormBuilder `forms/views`.
- **FormBuilder `forms/views` ×6, root cause (open):** in `LayoutView.build`'s `draw`, `nodes`'
  cell (86) and the global (-1) share only through nodes the cell reaches (the `node`s pushed out
  of `drawn.nodes`, a watched value related by types to every live node). A join's
  `materialize` re-reads the cell's content (160) through `readThrough`, whose "what shares with
  the handle reaches what is read through it" makes the global reach 160; the global's
  `reachesItself` link then escapes 160, and the next unseen run's `closeOver` relates `nodes`
  by types to everything. Neither direction excludes it (no reach either way): the state can't
  tell a share through a deeper common target from one through the content itself. Paying it
  needs shares to carry where they hold (a share explained by a node `from` reaches is no reach
  of `into`): the known-vs-widened provenance of step (3), in `ReachState`.
- **`relateByTypes` skipping made-here unescaped nodes** is moot as planned: `closeOver` relates
  only escaped or accessed nodes already; every made-here node found related had first been
  escaped or reached through `readThrough`'s share over-approximation. `withWatched` relates a
  watched value to every live node; restricting it to escaped ones fails two handle-grain tests
  (`producer-call.test.ts`, a destination returned through a weak reference), so it stays.

## Found by bonu (step 3, shares carry where they hold)

- **Repro in one module:** `src/compiler/checker/rules/copies/formbuilder-views.repro.test.ts` on
  branch `wip/p4e-share-depth` (abf5fb8ca): FormBuilder's `computed.ista` inlined plus a cut-down
  `LayoutView.build`/`draw`; 5230 ×3 with `isOnlyHolder` switched off (`events.ts eventOf`), none
  with it on. Faster than the FormBuilder scan, and one analysis to trace.
- **Option (a) as worded doesn't pay it.** In `draw`, the global (-1, `computed`'s `view` cell)
  shares the `nodes` cell (86) only through nodes the cell reaches, but -1 *reaches* those nodes
  (the Drawns, escaped watched values) and the content read through the cell (160, `Array<Node>`)
  may alias them by types (`mayHoldOne(Array<Node>, Drawn)`: both may hold an `Array<Node>`
  directly), and `readThrough` makes `into` alias everything `from` reaches. So "a share explained
  by a node `from` reaches is no reach of `into`" would drop a reach the alias closure still owes.
- **Real root:** `nodes.push(node)` keeps a watched value (related by types to every live node,
  `withWatched`) into the cell through the heap owner (`effects.ts written`, `owner.kind === 'heap'`
  → `link(cell, value)`), which records the cell reaching the value and everything it may alias
  (the Drawns) with no depth. The value lands *behind* the cell's content (an item of the array),
  yet `readThrough` makes the content alias all of it, and every sharer of those comes to reach the
  content. What is missing is depth, not a witness: a reach/share pair holds *in* what its first
  node holds directly, or only *behind* it.
- **WIP mechanism (`wip/p4e-share-depth`):** `ReachState` keeps `#reachIn`/`#shareIn`, the pairs that
  may hold in (the complement, so a join's union stays sound; default in). `link(..., behind)`
  (heap owner, `nodes` grain, landing `behind`: policy `keepsLandBehind`) adds its pairs behind;
  `link` keeps the depth the value has for each target and each reacher has for the holder (the
  self-link of `reachesItself` would otherwise re-add every target as in); `#contained` copies the
  part's depth; `readThrough` aliases `into` only with what `from` reaches in, and makes only
  in-sharers reach it. Unit test in `reach-state.test.ts` (red before). Copies + lifetimes tests
  (273) green, scan unchanged, but the 6 stay: other propagation still defaults to in (traced as
  far as a `readPart` of a `View` whose whole already shared "in"; `hold`, `share`, `readMovedOut`,
  `holdItemsOf`, `relateByTypes` all add in). Also over the 400-line lint: `reach-state.ts` needs
  folder-izing (4 importers) before it lands.
- **Don't** mark a plain variable's `placeWritten` link behind: for an array variable,
  `readThrough` reads exactly its items, so its items are what is "in" it; that broke S3 and S10.
  Behind is relative to what `readThrough` reads: a cell's content, a handle's state.
- **Open question for the next step:** finishing needs every relation-propagating operation to
  carry depth (the list above), and `hold` could say precisely that what the held part reaches is
  behind the new handle's content. The alternative is narrower: let `withWatched`'s value not
  relate by types to a made-here, never-escaped cell's content.

## Paid by lase (fork of koma, after bonu)

- **Decision (koma):** not bonu's depth (`wip/p4e-share-depth`, left unmerged); the plan's made-here
  origin. `withWatched` never runs in the views' `draw` (traced), so the widening named in (ii) was
  not the path; the escape came from `readThrough` re-reading a cell's content at a join.
- **Fix (see `git log`, "a cell's value the flow made…"):** `flow-state.ts` `materialize` reads a
  cell's content as its variable's value (`madeContentOf`: the variable is live, neither it nor the
  cell escaped, and every value it was made of is an array or map literal, `isMadeHere` over
  `callers/inputs.ts madeOf`). `readByKind` then relates it as `contain(into, variable)` instead of
  `readThrough`: no sharer of the cell comes to reach it, and it aliases none of the escaped items
  the cell reaches behind it.
- **`itemsGiven`** (`callers/summarize.ts`): `items reachedBy input` now where the input shares a
  node with the returned value that it neither is nor is reached by. sila's "input reaches a node
  the returned value is" rested on the very edge this fix removes (`Inbox.pending`: `self` shares
  `messages` only through the items it put back). S10 keeps its 5230.
- **Measured:** `checker` + `editor/language-service` tests 7402 green; scan identical (640) with
  `isOnlyHolder` on and off. Regression test in `copies.test.ts` ("is none of what state holds for
  an array made here, read again past a loop"): red without the fix only once `isOnlyHolder` is gone.
- **`isOnlyHolder` not yet deleted:** off, it unmasks two false demands no test or scan had:
  1. **§7.3 References #1** (`check.test.ts` doc examples): `let sigs = []` given by `&sigs` to two
     async calls; 5231 appears beside 4000, 5103. A future given a place by `&` holds the variable's
     storage, never a second holder of its value: the grain relates the future to `sigs`' node and
     copies' `isTrusted` trusts futures. Fix where a future's holder is found (the place's variable
     is the opener's own storage).
  2. **A captured `let` made here, pushed with state's items, across an unseen call:** 5230 at
     `got` in `fn draw(tick: fn() -> Int) -> Node: let nodes: Array<Node> = []; const f = fn() ->
     Int: nodes.length(); for i in 0..2: { const got = pool->nodes; for node in got:
     nodes.push(node); _ = tick() }; Node{n: f(), children: nodes}` (`pool` a global
     `Group{nodes: Array<Node>}`). The opening of `nodes` at `push` finds `got`, `node` and state
     holding it directly: `tick()`'s unseen run (`given` [], `all` false, so globals and what they
     reach) reaches `nodes` (2) through two nodes aliasing it (74, 70, unidentified), and
     `closeOver` then relates `got` to `nodes` by types. `madeContentOf` holds there (cell neither
     escaped). Find what 74/70 are and why a global reaches them.
  With both paid, delete `holders/only-holder.ts` and its call in `events.ts eventOf`.
- **Cohesion:** six items reported by `npm run cohesion` predate this (`state/paths.ts`
  `partsApartOf`/`isBehindHandle` used only by `callers/`, `flow/place-paths.ts`, wide
  `summary-items.ts`/`paths.ts`); a new file in `state/` crowds it past 10.

## Paid by pule (fork of koma, after lase)

- **`isOnlyHolder` deleted** (746793a0b); `checker` + `editor/language-service` 7405 green, scan identical.
  - **A future given a place by `&`** (§7.3 References #1): at the `nodes` grain a place is its owner's
    storage, no holder (policy `resultHoldsPlaces`, now `resultHoldsStorage`, was `syncResultHoldsPlaces`: async calls too). An
    async callee's frame holds a `&` parameter's value only where a value of its own, unescaped and
    not through escaped state, holds it at a wait (`callers/summarize.ts callReachOf`, `heldByFrame`).
    Test: a frame copying its place across a wait now gets its 5231 (`isOnlyHolder` masked it).
  - **A closure's capture of a made cell** reads the cell's content as the variable's value, like the
    cell itself (lase's `madeContentOf`, now through `Nodes.cellVariableOf`, which `isCellNode` uses):
    a join re-read `f`'s capture through `readThrough`, and the global sharing with the cell's items
    came to reach `nodes`. `withWatched` was not the path (tried; not needed).
- **Pre-existing, for the human (not paid):** `const a = c(&sigs); let t = sigs; await a; t.length()`
  with `c` pushing into `sigs` after a wait copies at run time, no demand, before and after (the
  unseen run at `await a` opens a flow value only through `noteStateOpening`'s `readsState`).
- **Masked, no test or scan has it:** `sigs.push(await one())` in an async callee given `&sigs` twice:
  the callee's wait relates the global to the `&` parameter by types (closeOver), the summary carries
  it as an effect, and the caller's global then reaches `sigs` (made here): 5231 at the second call.
  The spec example passes (its callee's wait differs). Effects from widening carry no provenance.
- **Step 2 (`readsState`) measured, not paid.** `noteStateOpened` lists every live flow value; the
  grain would list only those holding a read of state. Tried, with `readsState` bypassed
  (copies + lifetimes tests, 276):
  1. sharing with any escaped node: ~40 lifetimes tests gain demands (widening shares everything);
  2. read out of / aliasing an escaped node: same (`relateByTypes` adds `addWhole` too);
  3. read out of / aliasing a path read behind a handle (`readsBehindHandle` over `nodes.allPaths()`):
     8 fail. S9 (`for o in state->orders` across a wait) loses its 5230: the cursor `iterate` gives
     neither aliases nor is read out of the behind read. Five lifetimes/separation tests gain
     demands where the grain counts `self` (a parameter), a `.step` read out of a cursor, a
     variable copied (`first`, `bump`) or a cursor as holding a state read and `readsState` doesn't.
  The grain lacks the origin `readsState` derives (a value whose producer chain starts at a read
  behind a handle or a call result related behind an input's handle, `clone` ending it); `wholes`
  is that relation only where no widening or `#carry` added to it. Next: an origin set on
  `ReachState` (`#readOfState`, set at a `behind`/`given` read and at a call result related behind
  an input's handle, carried by copy/contain/readPart/readThrough, dropped by `clone`'s result and
  never by `relateByTypes`), then filter `noteStateOpened` by it and delete `state-reads.ts`.

## Paid by mivu (fork of koma, after pule)

- **Masked async case** (`sigs.push(await one())` given `&sigs` twice, false 5231): the callee's own
  wait related its `&` parameter by types to the std/testing transient `met` (`Shared<Array<A>?>`,
  generic), and the summary exported that as `keeps sigs in met`. At the `nodes` grain a body's own
  wait no longer relates two values each an input or one with an input (policy
  `relatesInputsAtWaits`, `unseen/index.ts closeOver`): callers relate them at their own waits by
  their own escape. The `handles` grain keeps it (corpus `lifetimes/invalid-after-await` 5720).
  pule's frame test then needed `callReachOf`'s `heldByFrame` to accept any value of the frame (a
  copy of an escaped input is escaped). Two `esc` words no keep needs any more were dropped
  (std/testing `expectPanic`, corpus `values/outcome-after-cleanup`): §6.1, a function value is
  `esc` only where called after the call, and both are called inside their async call only.
- **Lend then await** (`const a = c(&sigs); let t = sigs; await a; t.length()`): `FlowState.lends`,
  per async call not yet awaited, the places it was lent that its callee opens
  (`calls/call-items.ts lendToFuture`); each suspend re-notes them (`openLentAtWait`), an `await`
  of the future or a copy of it ends the lend. 5230 at `sigs`.
- **Cohesion** (the six pre-existing hits): `place-paths.ts` into `rules/lends/`, `partsApartOf`
  into `callers/summarize.ts`, `isBehindHandle` into `callers/inputs.ts`, `Landing` private.
- **`readsState` → grain** (`FlowState.stateReads`, `grains/nodes.ts nodeOrigins`): a value read
  behind a handle, a call's result relating behind an input's handle or to an argument reading
  state, a cursor over one, a struct made with one inside, and copies; a function value only as a
  call's result; a result only `shares`-related (a `clone`'s) is a holder of its own. The holders of
  a state opener's opening are only such values (`copy-openings.ts holdsAgainst`). Flow-sensitive,
  so `const before = made->value ?? []` (a choice's temporary) now reads state where `readsState`
  missed it: FormBuilder `forms/model` got the `clone` the 5230 asks for, and blame's
  `writtenFrom` follows a choice's read writers (5230 at `b->lines ?? []`, not 5231 at the call).
- **`clonePartners` → grain** (`FlowState.clones`, context `isClone`): what `clone` gives and its
  copies, with the variable cloned from; an own opening's holders include them. New hints only:
  `xs[1..2] = clone(xs)` marks the clone causing the copy (the clone's temporary is a partner).
- **`isUnkeptMadeHere`:** a weak reference's `deref` related a watched value by types to every live
  node, a local array made here included (std prelude `_servedOnce`'s `kept`). A native whose
  result handle watches a parameter's own type leaks it (`declaration-summaries.ts
  watchedParameters`, `WeakRef.from`), and `withWatched` relates only escaped nodes, at both grains.
- **`isTrusted` and read-out trust:** a closure made here is no holder of its own (its captures
  are, each judged: a captured cell is its variable's storage); a handle found holding is its state
  (`kept`), a future and a cell excepted. Corpus `collections/lend-copies` got two `clone`s its
  by-value argument and its copy before a lend need by rule 2 (proposal: "by-value arguments are
  holders like any other").
- Filed for the human: a callee reassigning a lent element never opens its container (debts.md).
- **`keptByHolding`, `keptAlike`, `copiedOutOf`:** an event's holders are the opening's, as the
  grain found them (`CopyOpening.holders: CopyHolder[]`, no `directly`); blame's
  `keptInHolders` names the keep that handed one of them the opener's value (S5's `order`), first.
  `copiedOutOf` was a fallback nothing reached any more.
- **All 11 narrowings are out of `rules/copies/`.** What copies still decides off the flow: rule
  3's liveness (`holdsAt`, held reads), `fromClone`, where a disposal runs (`disposesAt`), and
  blame.
- **Rows paid:** P4d's std clones (`_takeOver`'s dropped; `_queueOf`'s `clone(made)` genuine);
  `handsItsSourceOn` (a clone's partners are every variable holding the cloned node there, so a
  hand-on at the source's last use leaves `let a = xs` its 5230); `originOf` and `clonedValues` for
  entry-valued variables (`hasEntryValue`, the `seen` set gone); `partWholes`/`madeOf` (made-of is
  `FlowState.madeOf`, kept as values are made).
- **The two "still held" tests, one answer:** a disposal's opening carries what it lets go of
  (`LetGo`: each value let go, or a place's old value) with the other holders of its node, found
  as an opening's are, a read of state held by state too; `disposals.ts` judges them with rule 3's
  liveness for releases, exits and replacing writes alike. A value the grain no longer has live
  was let go of where it ended. `replacedStillHeld`, `heldByWhatItWasReadOutOf` and `sourcesOf`
  are gone. std `inbox._retract` got `clone(box->queued)`: the old `readOutOf` read "the `take`
  future reaches the slot" as "read out of the slot", hiding the future's disposal.
- **Every → p4e row is ticked.** src without tests: +980 −918 since d6052d033 (`rules/copies/`
  −461, the grain +511, lends at waits and watched values among it); tests +164.
- **Changed outside src/compiler:** std `testing.expectPanic` (no `esc`), `runtime._takeOver` (no
  clone), `inbox._retract` (a clone); corpus `values/outcome-after-cleanup` (no `esc`),
  `collections/lend-copies` (two clones and their hints); FormBuilder `forms/model` (a clone).
  Corpus outcome programs and std `.ista` tests are the full suite's to confirm.

## zure's review (#74016), mivu's reading per item

- **Scan after the lent-element fix:** corpus `combined/persistence` showed 5231 ×3 at `adder(…)`:
  false, a closure reassigning a captured `let` reached the write path through the variable's
  cell. Paid in aa943fffb (a cell is its variable's storage; test with a closure calling a
  function parameter). Scan otherwise identical (lend-copies' hints accepted).
1. **"Came from clone" twice** (agree, different home): whether a value is `clone`'s, through
   copies, is a flow-level fact needing no reach state (`flow-facts.ts clonedValues`, flow-
   insensitive; the grain's `FlowState.clones` keys, flow-sensitive). Copies asks it of values that
   are no holder (`readOutOf` stops at one, blame, `cloneSitesOf`, kept-twice), so marking
   holders alone can't serve it. One home under `surface/flow` (a clone call needs only
   `isCloneCall`, surface/declared), which the grain reads for partners and copies filters with
   `cloneHandsOn` (liveness: lowering's last-use move). `FlowState.clones` then keeps only the
   partners (sources).
2. **Frame ends twice, disagreeing** (agree; the grain is wrong): proposal 25B's holder table
   (line 135): a future or async frame holds "where the flow awaits it to its value or releases
   its last holder of it". `holder-ends.ts frameHolds` says so; `FlowState.lends`'
   "letting the future go ends nothing" contradicts it. One flow-level unit (`surface/flow`): where
   an async call's frame ends (a lone await of the future or a copy of it; the release of its last
   holder), read by `holder-ends` and by `openLentAtWait`.
3. **Release let-go and named-read ends thrice** (agree): one `surface/flow` unit beside
   held-reads/liveness: the values a release lets go of (`values` + `namedReads`) and where each
   named read ends; lowering `life-ends.ts`, copies `holder-ends`/`disposals`, grain
   `Nodes.#endsOf` and `operations.ts release` read it.
4. **FlowState fields by hand** (agree): one table (empty, clone, join, size) as `Summary`'s.
5. **Holder tests left in copies:** `isCursor` (a cursor holds what it iterates) and `mayHold`'s
   `isAsyncCall(originOf(…))` (a future's frame holds what its call was given) are holder facts the
   grain models (`state.callees` items, `callReachOf`): move. `takenOf` (a temporary copied out or
   kept is moved by lowering) and `holdsAt`/`lingersBefore` are rule 3's liveness: stay, recorded
   as such.
6. **`LetGo.value` undefined, `letGo: []` on every opening** (agree): `{ kind: 'value' } |
   { kind: 'replaced' }`; `letGo` only on the disposal variant of `CopyOpening`.
7. **callers/inputs.ts banner** (agree: restore it from before 30fb1fdc5, minus `madeOf`); nits
   (holdersOf's `found`, movedOut doc width) agreed.
- **Debts filed by zure** (agree): `isMadeHere` as a `FlowState` origin beside `stateReads`;
  `hasEntryValue` into `surface/flow/flow-graph.ts`, `Nodes.inputSlots` reading it (move the
  cohesion hit's cause: make the grain a user).
- **Correctness 1/2** (new clones, S3's input): the lead's sign-off.

## zure's review (#74016), paid by mivu

- **7** (banner, widths): ba83773ed.
- **6** `LetGo` an explicit variant (`value` | `replaced`), `letGo` only on a disposal opening: 0c6163f7c.
- **4** FlowState facts by one table (`flow-state/facts.ts stateFields`: empty, cloned, join, size per row); `flow-state.ts` became `flow-state/` at 449 lines: abe0ada0f.
- **Debt** entry values: `rules/flow/entry-values.ts entryValuesOf`, which `Nodes.inputSlots` iterates and copies' `hasEntryValue` reads (cohesion keeps it under `rules/`, its only users; not `surface/flow`): eefe739f0.
- **Debt** `isMadeHere` → `FlowState.madeHere` (agreeing fact, kept by makes and copies, cleared on every other write): d929d00ef.
- **3** `surface/flow/releases.ts namedReadEndsOf` (lowering's `endsAtRelease`, the grain's `#endsOf`) and `rules/flow/released.ts lettingGoOf` (grain release handler, holder ends, disposals): 55315e16a. Two lowering tests (`last-use-paths`) already failed at d929d00ef with 5230/5233 and now write their clones.
- **2** `released.ts framesEndedBy` (a lone await, or a `drop`), read by holder ends and `endLends`; a dropped future now ends its lend (test, red before): b052b6d8f.
- **1** `rules/flow/given-values.ts valuesGivenBy(flow, gives)`: copies' `fromClone` (filtering clones that hand their source on) and the grain's clone partners: 2a4d8266f. **Correctness sign-off of 1/2 goes to dara.**
- **5** `mayHold` → grain `mayHoldNode` on an opening's holders (async origin via `futuresOf`, not a type test: `Future` read out of state is no frame); `isCursor` dropped, no test or scan line needed it: 5454a112f.
- **Stays in copies, as rule-3 liveness:** `takenOf`, `holdsAt`, `lingersBefore` (where a holder ends, a question of positions, not of what holds a node).
- Scan after 5454a112f: identical to base2 but the accepted lend-copies hints. checker/rules + lowering 1086 pass; biome, knip, cohesion, depcruise clean.

## Reopen: the full run's 11 failures (pure, fork of dara)

The lead's full run on the task head (d810cffbf) failed 11 tests in 5 files, all new copy demands
the targeted runs never saw (runtime and compiler suites compile programs the scan doesn't hold).

- **A write through a `clone` beside a plain holder of its source** (`copy-causes`: `a = xs; b =
  clone(xs); b.push(…)`): the grain's clone partners (every variable aliasing the source) were
  holders like any other, so `xs` and `a` made the copy uncaused, while a test build's `clone`
  copies at once and passes it. `CopyOpening.partners` now carries them apart; the copy is caused
  where the opener or the partner came from `clone` (one that hands its source on counts as none),
  and blame never names a partner a `clone` stands apart from.
- **A popped element held by its array's cell** (`native-parts`, `xs.pop() ?? []`): `readMovedOut`
  made everything sharing `from` reach the moved value, the variable's cell holding `from` among
  them. What holds `from` no longer holds what moved out: a holder beside the place made the
  removal copy, a demand there.
- **A global's value a second holder beside the global** (`native-parts`, `clone(grid)` then
  `g[0].push`): the flow value naming a global is that state (`kept`), as a capture is.
- **A future holding a transient's value** (`proposal-13`, 5231 beside 5721): every async future
  is related to the transients (§16's cycle), a hold of their global storage: at the `nodes` grain
  no holder of their values. `resultHoldsPlaces` is now `resultHoldsStorage` (places' owners and
  transients alike).
- **A generic callee's opening noted on a struct holding only a handle** (`lent-calls`,
  `grow(&store->rows[0], Replacer{store})`): `noteCopyOpenings` now opens only values that may hold
  an unbounded node by value (`holdsUnbounded`), which subsumes the handle filter and
  `noteUnseenOpenings`' own one; what such a value reaches is behind a handle, the state's.
- **Genuine, test sources changed:** `lent-calls` `const kept = clone(rows)` (the lend's copy has
  no other cause); `poke` names `row[0]` before writing `row[99]` (the held read of `row` was a
  second holder at the write); `grow` writes `row = clone(row)` after `acting.act()`: unseen code
  given a generic value may make state hold the lent element (P4e's widened edges count), a
  conservative demand, judged genuine.
- Scan identical to d810cffbf's; checker/rules + lowering + the 5 files 1137 pass, quick-fixes 36.
- **Review kola / QA muvu on the fix (717130211, 0235a9aeb, 257bad95a):**
  - *Caused, per holder:* a copy is caused where a `clone` stands between the opener and every
    other holder (`events.ts`): a plain holder from another `clone` call, or one side from none; a
    clone partner where each `clone` it shares through copies (`clonedBy`, hand-on is none). So `b
    = clone(xs); d = b; b.push(…)` and a global's `h = g` copy are demands again (QA), and blame
    stops at a real `clone` (no demand at its own argument).
  - *Clone provenance in the grain* (dara's option A): `FlowState.clones` maps a node to each
    holder it was cloned from with the `clone` values between (`state/flow-state/cloned-from.ts`),
    recorded after each operation by `grains/clone-origins.ts` on what came to hold a `clone`: a
    copy, a part/item read (not behind a handle), a call's result over it (item-level on the item
    path), a place written, a struct/tuple part made of it. An opening's partners are read along
    the opened node's path chain and handed over apart (`CopyOpening.partners`, with `via`).
    Pays `v.rows = clone(base); v.rows[0].push(…)` (5231 before; pre-P4e none) and the aliasing
    property's `slice` shapes (1500 generated cases clean).
  - *Natives:* an unbounded result is the native's own fresh node, its items read through each
    unbounded argument (`items reachedBy`), never sharing an argument whole; an unbounded node of
    untracked type arguments holds nothing behind it (`giveItems`).
  - *Made parts carry their paths* (`madeParts` → `carryPaths`), as a copy does.
  - *Held read (kola #1), judged genuine:* `row[99] = row[0]` over a disposable-reaching array keeps
    the named read of `row` to the statement's end, so the write copies; pinned by two tests.
  - *Left (debts.md → p4e, not small):* a clone source that also plainly holds the node is taken
    as clone-separated; telling the two apart needs per-edge provenance.
  - Scan vs d810cffbf: hints only (5234/5235 now marked where a constant's or a part's `clone`
    causes the copy: corpus constants, pinned-constant, self-insertion, suites/aliasing).
- **Clone edges (dara #74756; kola's second-dataflow debt; QA muvu's `h = g[0]`):** the records
  dataflow went; `ReachState`'s reach, alias and share relations remember the pairs only `clone`s
  made, with the values they gave (`reach-state/traced-relation.ts`, `via.ts`): a `clone` call's
  share is flagged (`calls/given.ts`), every derivation carries its premises' `via` (`through`), and
  any plain way of adding a pair makes it plain for good (joins union both; size counts both). An
  opening's partners are the holders found through such pairs alone, or, for the opener's own
  node, sharing it so; a holder found plainly is a holder whatever it came from, so the corner
  (`base.push(x[0])` after `x = clone(base)`) and `h = g[0]` of a clone `g` are demands, and the
  per-value "clone group" rule is gone. Copies now knows `clone` called as a function value
  (`given-values.ts calledFunctionOf`), and a variable in a cell never hands its source on (lowering
  moves registers only). `link` moved to `reach-state/link.ts` over the public API.
  Green: the 5 files + checker/rules + lowering + quick-fixes 1180; generator sweep 900 clean; scan
  vs d810cffbf hints only (more 5234/5235 where a `clone` causes the copy).

## Merge-review reopen (soba): findings for the let-go schedule and blame rows

- **isBehind twin:** paid (c81780812): `surface/flow/flow-graph.ts isBehindPart`.
- **Let-go schedule (must-fix), where the two homes diverge today:**
  - *Moves:* lowering decides on emitted code: `lowering/flow/life-ends.ts #letGo` asks
    `handsOverAt` where `#endsHere`, then `CodeWriter.movedAtLastUse` peephole-searches back
    (`code/last-use-moves.ts copyToMove`) for the last `copy` out of the register in straight code,
    failing on a label, a block end, a write of the register, or a later read of a borrow of it. The
    checker imitates it on the flow with `copies/holders/holder-ends.ts copiesWhole`, which accepts
    only a `copy` op whose `from` chain is the variable, so `x = g(x)` (the call takes `x` whole, the
    peephole moves the argument copy) is a move to lowering and none to the checker.
  - *Ends:* lowering's `#endsHere` keeps to the scope's end a variable in a cell, an inline flow's
    parameters, and borrowed or transient registers; `endsAtLastUse` lets go at the last use only of
    a register whose type reaches no disposable; `endsAtRelease` the named reads. The checker's
    `holderEndsOf` re-derives this from `heldThroughout`, `liveAfter`, `lingeringAround`.
  - *Direction:* one unit in `surface/flow/` (beside hand-overs.ts, liveness.ts, releases.ts) giving
    each holder its ends and the positions whose operation takes its whole value at a hand-over
    (operand the variable itself, no other operand of that operation a borrow of it), given
    `reachesDisposable` and `inline`; lowering lets go and calls `movedAtLastUse` exactly there,
    asserting the peephole finds the copy (a failure is a divergence, `unreachable`); holder-ends
    reads the same unit and drops `copiesWhole`.
- **Blame from edge origins:** `copies/blame.ts` (`appearedIn`, `callAppeared`, `keptInHolders`) and
  `copies/flow-values.ts` (`readOutOf`, `readFrom`, `originOf`) walk the flow back; the reach state
  now carries `via` on clone edges (`reach-state/traced-relation.ts`), not yet the position that
  added an edge. Direction: note on each edge the operation (position) that added it, so blame
  reads where a holder came to hold the opened node.
