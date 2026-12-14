---
description: raw scout report for proposal 25B stage 2 (places) — how `&` to elements and handle values lowers today (copy-in/write-back), the Definition/runtime place model, where §7.3's checks live, held-reads, tests pinning today's semantics, false proposal assumptions, and a suggested split; read before planning or implementing stage 2
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [visible-copies, proposal-25b, stage-2, places, references, research-raw]
probed_commit: 2721e5e7e
---

# Stage 2 (places) — scout report

## Brief

Research scout for planning proposal 25B. Read-only on code; you write exactly one file.

Repo worktree: /Users/arash/Projects/istalang/.work/visible-copies (commit 2721e5e7e). Read docs/proposals/25b-visible-copies.md fully first (focus: "Stages", rule 6, rule 7 "`&` refers to the place", Implementation notes Stage 2). Read AGENTS.md, src/compiler/AGENTS.md, and the relevant sections of docs/arch/definition.md ("Places"), docs/arch/codegen.md, docs/arch/architecture.md (outline with `rg -n '^#+ '` first; read only relevant sections). Spec: docs/spec/ §7.3 and §10.2 (find the files by grep).

WHY: I'm the tech-lead writing the implementation plan. Stage 2 makes `&` to an element of Array/Map or to a handle's value (`&orders[id]`, `&state->cart`, `orders[id].addLine(l)` with `&self`) a reference to the place instead of today's copy-in/write-back, with lends that open their path, hold containers, and an end-of-lend slot check that panics; plus checker rules (overlap by path and through may-alias handles, async ban, user `Indexable` elements have no place). I must decide this stage's scope, size, split (Definition/IR place steps vs codegen/runtime vs checker rules), file ownership, the contract between parts, and tests. Findings that would change the plan: proposal claims about today's code that are false, how today's copy-in/write-back is lowered and where it lives (one place or smeared), how §7.3's current checks are implemented (and whether they share code with the lifetimes analysis), what the Definition's place representation looks like and whether adding element place steps is a format bump, quality debt that a structural pre-step should fix first, and which existing tests (goldens, .test.ista suites, spec-example tests) pin today's copy-in semantics and would change.

Investigate, with file paths and symbols:
1. How `&` arguments and `&self` calls lower today for variables, field paths, elements, handle values; copy-in/write-back; `op_index`/`op_setIndex`; user `Indexable`.
2. Definition place representation and its codegen (`src/definition`, `src/codegen/instructions`), runtime place helpers.
3. Checker §7.3 rules today (where; "one variable may be passed by & twice"; async ban); `src/compiler/checker/surface/flow/flow-ir.ts` and any "held-read" predicate (where it lives now, who uses it; the proposal moves it beside flow-ir.ts and wants lowering and checker to run one analysis — does lowering run any flow analysis today?).
4. Tests and spec examples that encode today's `&`-element semantics.
5. Rough size, natural sub-parts with owned files, parallelizable parts, and the contract between them.

Report evidence (paths, symbols, short quotes, explicit "not found"), plus judgment where asked. Write the FULL report to /Users/arash/Projects/istalang/.work/visible-copies/docs/work/visible-copies/research-raw/stage2-places.md with front-matter (description: what it covers and when to read it; status: active; last_updated: 2026-12-12; tags; probed_commit: 2721e5e7e), a "## Brief" section with this brief verbatim, then "## Report". Return to me a digest of at most 50 lines: key facts, false proposal assumptions, risks, suggested split with sizes.

## Report

### 1. How `&` and `&self` lower today

Pipeline: checker builds the flow IR (`checker/rules/flow/build/`), lowering writes Definition code from that flow (`lowering/flow/`). Copy-in/write-back is **smeared across two layers**, by two different mechanisms:

**Layer 1 — the checker's flow builder, elements (`src/compiler/checker/rules/flow/build/places.ts`).**
- Banner: "An indexed element is reached through its container's accessors instead: read with the container's `op_index` where the place is entered, the read part then the place's root … written back with `op_setIndex(&container, key, element)` (the implicit `write`), innermost first".
- `enterPlace(builder, node)` → `{ place, leave }`; `stepInto` turns each `Index` step that is no keyed field (`builder.body.fieldReadOf(step) === undefined`) into a **new place rooted at a temporary**: `root: indexed(builder, index, container, key)` (an `op_index` call into a temp). `leave` re-reads the containers "as they stand now" (`changing`/`changed`) and emits `writeElement` = `implicitCall(builder, 'write', …)` → `op_setIndex(&container, key, element)`.
- `enterAssigned` (assignments): `xs[k] = v` is `op_setIndex` alone (never `op_index`); `a[i].b = v` / `x[k] += 1` read with `op_index` and write back.
- Callers: `build/expressions/calls.ts` `prepared()` (`pass(argument)` → `enterPlace` for `&x` and for `&self` receivers, `leaveAll(leaves)` after the call); `build/statements.ts:74,85` (`enterAssigned`).
- Handle values (`*x`, `x->f`) are a place with a `behind` part, no accessor in the flow (`rootPlace`, `Dereference` → `{ kind: 'behind' }`).

**Layer 2 — lowering (`src/compiler/lowering/flow/places/index.ts`, `passedArguments`).**
- A `&` argument whose location is `place`, rooted at a cell or reference, and `(!location.behind || native)` gets a real `reference` instruction. Otherwise: `newCell` holding `loadAt(…)`, a reference to that cell, and a `leave` that loads the cell back, `writeAt`s the original location, and `letGo`s the cell.
- So copied into a cell: (a) register-rooted places — in practice an element's `op_index` temporary from layer 1 (so an element is copied **twice**: op_index temp, then a cell); (b) **handle values passed to code** (natives get a direct reference behind a handle — the `native` flag, a double standard); (c) `switched` locations (a narrowed variable whose `any` member is held per variant, `heldLocation`; a key of several names is refused earlier).
- Call sites: `lowering/flow/operations.ts` `called()` (native = `ownEntryOf(...).kind === 'native'`) and `calledValue()` (native: false), each `passed.leave()` after emitting the call.

**Variables and field paths:** `&x`, `&p.items` are real references. `requireChangeable` (`checker/resolution/calls/places.ts`) calls `noteInCell` when the place is referenced **or reaches an accessor** (so `xs[i] = v` puts `xs` in a cell too, since `op_setIndex` takes it by `&`). Lowering then roots the place at the cell (`rootKindOf`).

**`op_index`/`op_setIndex`:** Array: prelude `extern fn op_index<T>(self: Array<T>, key: Int) -> T`, `op_setIndex<T>(self: &Array<T>, key: Int, value: T)`, plus `Range` overloads (`src/stdlib/prelude/prelude.ista:806-812`); Map: `:872-874`. Natives in `src/stdlib/prelude/arrays.ts` (`checkedIndex`, negative positions via `atPosition`, `context.changes(0).splice`) and `maps.ts` (`values.entryValue`, panic "The map holds no such key.", `changes(0).setEntry`). Natives write through `changesOf` (`src/runtime/run/externs.ts:172`), which `opened(cell.value, path)` from the reference's root. User containers: traits `Indexable`/`IndexAssignable` (`prelude.ista:1064-1067`); any `op_setIndex` found like an operator function (`checker/resolution/calls/collection-functions.ts` `writeElement`, `runsAtOnce` → 5306 if async).

**Today's copy cost confirms the proposal's motivation:** `op_index`'s result gains a second holder, and for an in-place class value `Lifetimes.share` marks it `#shared` for good, so `m[k].push(e)` copies the inner array every time.

### 2. Definition place representation, codegen, runtime

- `src/definition/instructions/places.ts`: `root` = `register | cell | reference`; `step` = `tuple{index} | field{field (orSlot)} | variant{variant, field}`. Banner: "**An indexed element is no step:** lowering reads it with its container's `op_index` and writes it back with `op_setIndex` … so following a path never runs code." Instructions: `newCell`, `load`, `store`, `reference` (doc: "rooted at a cell or a reference"), `transient`, `contextConstant`, `makeContextConstant`.
- Format: `src/definition/definition.ts` `const version = 18`, an avsc binary format derived from the zod schema (`formats/binary-format.ts`). **An element step is a schema change, so a version bump (18 → 19).** If stage 1 lands first with its own bump, stage 2 bumps again.
- Validation follows paths: `src/definition/validation/parts/index.ts` (`placeType`, a per-step `switch` on `tuple`/`field`/`variant`). The ownership verifier (`validation/ownership.ts`) ignores borrowed registers. Reference registers are `code.borrow(...)`.
- Codegen: `src/codegen/instructions/index.ts` `pathOf(place)` emits a **static** JS literal: `tuple → ['elements', i]`, `field → ['fields', f]`; `storeHelpers` by root kind (`storeRegister/storeCell/storeReference`); `load`, `reference`. The helpers are listed in `codegen/emit.ts:75` (`rt.places`).
- Runtime: `src/runtime/run/compiled/places.ts` `Places` (`load`, `storeRegister/Cell/Reference` → `Lifetimes.withPart`, `referenceTo`: a register root throws "A place rooted at a register has no cell to refer into"). `src/runtime/run/objects/reference.ts`: `Reference { cell, path: Step[] }`, `Step = readonly [part: 'elements' | 'fields', position: number]`. `src/runtime/run/holders/lifetimes.ts`: `owned`, `opened(root, path)` (copies each shared node from the root down), `withPart`, `isUnique` (`count <= 1 && !#shared.has(node)`), `#counts` WeakMap, `#shared` WeakSet.
- **Array elements** fit today's runtime `Step` (`['elements', i]`, array values are `{kind:'array', elements}`). **Map elements don't:** a map is `{kind:'map', entries: [K, V][]}` (raw JS pairs, not nodes), copied by `values.copiedMap`, and found by `values.entryPosition` (hash). Map slots need a new step kind in `Step`, `valueAt`, `opened` and `withPart`, and a key lookup.
- **Element steps are dynamic** (a key register, negative array positions, a missing key panics), unlike today's static paths: `pathOf` becomes a runtime-built path, and the definition.md decision "following a path never runs code" changes to "never runs program code, may panic".
- Panic text and position rules live in `src/stdlib/positions.ts` (`checkedIndex`, `atPosition`) and `stdlib/prelude/maps.ts`. Layers: `stdlib` imports `runtime`, never the reverse (`dependency-layers.mjs:64`). For the runtime to find a slot with the same panics (pinned by `test/corpus/collections/panic-missing-reference.ista`: "The map holds no such key."), these must move down, to `definition/values` or `runtime`. That is a structural pre-step.
- Snapshot: `src/runtime/host/instances/snapshot/format.ts:26` `step = z.tuple([z.enum(['elements','fields']), count])`, `version = 4`; `write.ts:225` persists a frame's `Reference`. Lends never reach an async frame (they are banned to async, and sync code can't wait), so element steps can be kept out of the snapshot. Decide: assert it, or extend the format (v5).
- No Definition instruction marks a lend's start or end today. Stage 2 must add one: a lending `reference` plus an end (a new `endLend`, or a counted reference register whose `letGo` runs the slot check). This is the core contract decision for the runtime part.

### 3. Checker §7.3 today; held reads

**§7.3 checks: `checkReferencedPlaces` in `src/compiler/checker/resolution/calls/places.ts`** (layer `resolution/calls`). Called from `resolution/calls/resolve/index.ts:278` (resolved calls) and `constructs/expressions/calls/value-calls.ts:282` (function-value calls). They are purely syntactic, over `placePath(node)`:
- `accessorToAsync` (5307): `callee.isAsync && reachesAccessor(place)`, where an accessor is a `Dereference` root or a non-keyed `Index` (`accessorsOf`).
- `elementOverlap` (5308): two places with the same `rootVariable` where either reaches an accessor. So the same variable twice without accessors is allowed (`swap(&a, &a)` is legal today: "One variable may be passed by `&` twice in one call", spec 03-references.md).
- `sharedOverlap` (5309): any two places rooted at a `Dereference` ("two handles may be one"), whatever their types.
- Catalog: `src/compiler/checker/diagnostics/collections.ts:48-62`. The messages say "copied in and written back" / "a copy for the call".
- The same file's `changePlace`/`writesAccessors`/`writesElement` records the `op_setIndex` of every indexed step of a changing place, which the flow sweep requires the flow to use.

**No sharing with the lifetimes analysis.** `checker/rules/lifetimes` (~9.1k lines) is a separate forward analysis over the flow IR (`analysis/index.ts`, `runForward` from `rules/flow/solve.ts`). It is gated by relevance (values reaching a disposable; `holdsNothingRelevant` → `analyzedOnce`). `Summary` (`summaries/summary.ts`) has `effects`, `result`, `gives`, `requirements`, `always`, `callReach`, `leaks`, `unseen`, `observesHeap`, `calls`, `reassigns`, `access`, `conversions`. `reassigns` records only caller-visible storage (cell, global, `&` parameter; `analysis/state/value-change.ts` `recordWrite`). **Not found: typed handle-state writes, *opens*, moves, *may alias*.** `type-reach.ts` (`rules/lifetimes/type-facts/`) is handles "at the grain of their declarations", and "Type arguments are not told apart". So *may alias* with unified type arguments is new.

**Layering issue.** The overlap rule "through handles that *may alias*" needs `type-reach` (layer `rules`), but `checkReferencedPlaces` sits in `resolution/calls`, beneath `rules` (`dependency-layers.mjs` `checkerLayers`). Rule 7's other checks (callee summary writes, ambient writes, lends into function parameters by substitution, transitive async) need summaries too. **So the lend checks belong in a `rules/` flow rule over the flow IR, not in resolution.**

**Existing duplicate: path overlap.** `src/compiler/checker/constructs/statements/distinct-places.ts` (`placeIdentity`, `placesOverlap`: same variable, same deref, prefix of step names; it gives up on element steps) already decides "one place is the other or a part of it" for §4.5 multi-target assignments. Its banner wrongly says "Arguments a call passes by `&` name distinct places (§7.3)". Rule 7's "overlap by path" must be one predicate with this, not a second.

**Flow IR (`src/compiler/checker/surface/flow/flow-ir.ts`, 270 lines):** `Place { root: ValueId; path: PlacePart[] }`; `Part = step | required | behind | inside | given | keyed{key} | item`. **There is no element part.** An element `&` is a place rooted at an `op_index` temporary. `Argument = value | place`. Part consumers: `lowering/flow/places/index.ts` `stepped`, `lowering/flow/places/parts.ts`, `checker/surface/flow/flow-graph.ts` `keyOf`, `rules/lifetimes/analysis/state/paths.ts` `readKindOf`, `state/places.ts` `placeTarget`, `rules/flow/build/places.ts` `partOfField`.

**Held reads: `src/compiler/lowering/flow/reads/held-reads.ts`** (`heldReads(flow, facts)`, `readFactsOf(writer)`), its only user `lowering/flow/writer.ts:146`. **Lowering runs one flow analysis today: this one** (plus `reads/uses.ts` `usesOf`). It trusts no fact: `runsCode` is true for every `call`/`callValue`/`write`/`suspend`/`release`. `ReadFacts.reachable` comes from lowering state: a reference parameter by register type (`code.typeOf(register).kind === 'reference'`), `inCell`, captures/closures, transients, and places lent to calls giving a future. **The checker doesn't run it** (not found under `checker/`). Moving it "beside flow-ir.ts" means: put it in `checker/surface/flow/`, add it to `checkerSurface` in `dependency-layers.mjs`, and derive `ReadFacts` from the flow IR plus the parameters' `reference` flags (as lifetimes' `referenceParameters` already does), not from lowering's registers. It also uses the `LoweringChecker` type (lowering), which must be inverted.

Once the flow has an element part, `writes()` in held-reads naturally names the container variable as a `&` argument's root, so reads of the container before the call get held. Today the root is the op_index temporary.

### 4. Tests and spec text pinning today's semantics

Corpus (`test/corpus/**`, outcomes in headers; goldens in `test/golden/corpus.json` via the sweep):
- `collections/element-references.ista`: outcome `"[3, 2] 3 1 5 [5, 2] [[0, 9]]"`. `setThenPeek(&m["a"], peek)` returns 1 because the closure sees the old element. Under 25B `peek` only reads, so it is legal and returns 5: **outcome changes** to `… 3 5 5 …`. Its header comment describes copy-in.
- `collections/invalid-element-overlap.ista` (four 5308 errors). Under rule 7: `swap(&points[0].x, &points[0].y)` (line 29) **becomes legal** (paths diverge after the element); `swap(&a, &a)` (line 32, legal today) **becomes an error**; the rest stay errors with a new code/message.
- `collections/invalid-async-reference.ista` (5307 ×3): still errors; message/code wording changes.
- `closures/invalid-shared.ista` (5307 line 27, 5309 lines 28-29): `both(&c->value.n, &d->value.n)` is two `Shared<Counter>` handles, which *may alias*, so it stays an error; `both(&c->value.n, &c->value.n)` overlaps, so it stays an error. Codes change.
- `closures/shared-places.ista`: outcome unchanged (no concurrent reader); its header says "copied in and written back".
- `collections/panic-missing-reference.ista`: panic text "The map holds no such key." must survive at lend start.
- `collections/elements.ista`, `deep-elements.ista`, `declared.ista`, `trait-objects/references.ista` (`bumped(&counters[i])` into `any(Counter)`): outcomes unchanged. They exercise array-element lends into user `op_setIndex` (`self.children[0][depth-1] = value`, `shelves[0]["a"] = 100`), which stay legal (only the user container's *own* element has no place).
- `collections/invalid-async.ista` (5306, async user `op_setIndex`): unaffected.

Unit tests:
- `src/compiler/checker/rules/flow/build/places.test.ts`: expects `['op_index', 'op_index', 'op_setIndex']` for `xs[0].x += 1`. **Changes.**
- `src/compiler/checker/rules/flow/flow.sweep.test.ts`: banner and `Held.written` say "the `op_index` of an element an assignment writes with `op_setIndex` alone". Every call the checker records must appear in the flow, so recorded `op_index`/`op_setIndex` for Array/Map element places must stop being recorded, or the sweep is adjusted.
- `src/compiler/checker/types/type/functions/function-types.test.ts:129,148`: `accessorToAsync` on `xs[0]`.

Suites and spec examples:
- `test/suites/*.test.ista`: `log->value.push(…)` everywhere, but `push` is native and already gets a direct reference. No suite test found that depends on copy-in for code callees.
- `test/spec-suites/purchase.test.ista`: no element `&`. **Not found:** any spec fenced example relying on copy-in.
- `examples/FormBuilder`: no `[…].f()` or `->….f()` on a user `&self` method found.
- Spec prose to rewrite: `docs/spec/07-variables-and-references/03-references.md` ("What can be referenced", "Elements and shared structs' values are copied in and out"; the description line); `docs/spec/10-expressions-and-operators/02-operators.md:36` ("An element written through its container works the same way (§7.3)") and `:72` (Indexing: "read it with `op_index` and write it back with `op_setIndex`").
- Arch: `docs/arch/definition.md` "Places" (last paragraph) and construct rows (`&x`, `*x`/`&x->f`, `x[k] = v`); `docs/arch/codegen.md` "Primitives, places and calls".
- Reuse: `docs/reuse/calls-and-resolution.md:76` (`checkReferencedPlaces`, `checkDistinctPlaces`), `lowering-and-ir.md:44-45` (`partRead`, `heldReads`), `runtime-and-persistence.md:32` / `values-and-equality.md:29` (`opened`/`withPart`), `stdlib-and-natives.md:27` (`checkedIndex` if moved).

### 5. Proposal claims vs. code

True:
- `Lifetimes.owned`, `#shared`, `lifetimeOf` `inPlace` class (`definition/tables/type-facts.ts:56`), `type-reach.ts`, `Summary`, `emptySummary`.
- `op_index` panics on a missing key.
- The async ban exists. "One variable may be passed by `&` twice" is today's spec.
- Writes through a reference open from the root (`storeReference` → `withPart(cell.value, [...ref.path, ...path])`; natives' `changesOf` → `opened(cell.value, path)`): "one write path" already holds for references.
- `m[k].push(e)` copies today.

Inaccurate, or missing from the proposal:
1. **"`@UnboundedSize`" doesn't exist yet** (stage 1 adds it). Stage 2's "element of an `@UnboundedSize` container" and the user-`Indexable` rule ("an assignment that opens an unbounded node") depend on stage 1, or on the `array`/`map` well-known roles as a stand-in.
2. **"No lends to async functions, as today" hides a hole today:** a sync `f(x: &Int)` passing `&x` on to an async `g` is accepted, and `f(&m[k])` then lets `g` write the orphaned copy cell after write-back: silent loss. `checkReferencedPlaces` is per call and syntactic. Rule 7's transitive rule fixes it, but needs summaries.
3. **The held-read predicate:** the proposal says it is "moved beside `flow-ir.ts`", and the checker doesn't run it today. Its facts come from lowering's registers, so moving it is real work, not a file move.
4. **Stage 2's notes include widening `checker/rules/lifetimes` to every heap value** (*opens*, typed writes, moves). Today's `Summary` has none of these, and the analysis short-circuits on irrelevance. This is the largest and riskiest part of "stage 2", and it is shared with stage 3.
5. **Residual copy-ins the proposal doesn't name:** (a) assignments through a user container's element (`g[k].x = v`) keep layer 1's `op_index`/`op_setIndex` write-back, by design (rule 7), so that machinery stays for user containers; (b) lowering's `switched` locations (a narrowed `any` member) are still copied into a cell. That is a second copy-in that §7.3's "one `&`" leaves unstated.
6. **Not covered by rule 7:** range keys (`&xs[1..3]`, `xs[a..b].push(x)`) use the Array `Range` overloads. A slice is not an element, so: error like a user container, or keep copy-in? Also generic `C: IndexAssignable` containers: a requirement call, unknown at the generic check, so it has no place even when instantiated with `Array`.
7. **The end-of-lend check is defined by node identity;** a primitive element (`bumpTwice(&counts["a"])`) has no node. Value equality must be specified (an equal value written by a missed write is benign).
8. **Evaluation order changes:** today the element is read (`op_index`) where the argument is entered, in source order. Under rule 7 "arguments are evaluated first, then the lend starts", so `f(&m[k], g())` where `g` writes `m` sees `g`'s write. That is correct per the proposal, but a behaviour change to note.
9. **Lend holds hard-depend on stage 1:** with today's sticky `#shared`, a hold marks a container shared forever, so every later write copies. "Holds of active lends not counted for writes through the lend" can't be expressed by a WeakSet. An alternative that decouples: a per-node lent-hold counter that `isUnique` reads only for writes not through a lend.

### 6. Quality debt: structural pre-steps (no behaviour change)

- **P1** Move `heldReads` to `checker/surface/flow/held-reads.ts`, facts from the flow IR (reference parameters, captures, lent-to-future), listed in `checkerSurface`; lowering imports it. (~330 lines moved, ~60 changed.)
- **P2** One place-overlap predicate over flow-IR `Place`s (root, parts, element = always overlaps, `behind` compared through the handle's type), replacing `distinct-places.ts`'s string-step identity, and fix its stale banner. The §4.5 assignment check and the §7.3 lend check then share it. (~150 lines.)
- **P3** Move `atPosition`/`checkedIndex` and the map-key panic beneath `runtime` (e.g. `definition/values/positions.ts`); stdlib imports them. (~60 lines.)
- **P4** Make the runtime `Step` an object union (`{kind:'elements'|'fields', position}` plus room for `{kind:'entry', …}`) before adding map slots, so `valueAt`/`opened`/`withPart` dispatch by kind. (~80 lines plus snapshot write/restore.)
- **P5** Remove the `native` flag double standard in `passedArguments` (natives get references behind handles, code gets copies). Stage 2 removes it naturally, so it can be folded into part B.
- The relations module (*contains*, *may share*, *reaches* = `type-reach.ts`, *may alias*) as one module in `rules/lifetimes/type-facts/` (or lower) is a pre-step for C2.

### 7. Suggested split, sizes, ownership, contracts

Order: P1-P4 → {A, B, C1 in parallel} → C2 → D. A's holds need stage 1's counts (or the decoupled lent counter, item 5.9).

**A. Definition + codegen + runtime: element steps and lends** (~900-1300 lines incl. tests).
Owns:
- `definition/instructions/places.ts` (step `{kind:'element', key: register}`; a lend start/end instruction), `definition/definition.ts` (version bump), `definition/validation/parts/index.ts` (element type from the array/map type entry), `definition/instructions/instruction.ts` (`operandsOf` sees the key register, if not schema-derived)
- `codegen/instructions/index.ts` (`pathOf` with dynamic keys, lend emitters), `codegen/emit.ts` (helper list)
- `runtime/run/compiled/places.ts`, `runtime/run/objects/reference.ts`, `runtime/run/holders/lifetimes.ts` (slot lookup, `opened`/`withPart` for map slots, lend holds discounted for writes through a lend, holds moving to copies), `runtime/run/externs.ts` (`changesOf` via the same path)
- `runtime/host/instances/snapshot/*` (assert lends absent, or extend)

Tests: runtime unit tests, plus a fast-check model property: a lent write equals an in-place reference write; a missed write never loses data silently (it copies or panics at the end check).

**B. Flow IR + builder + lowering: elements as places** (~700-1000 lines).
Owns:
- `checker/surface/flow/flow-ir.ts` (`Part` gains `{kind:'element'; key: ValueId}`), `checker/surface/flow/flow-graph.ts` (key operand)
- `checker/rules/flow/build/places.ts` (Array/Map `Index` → element part; user containers keep accessor write-back for assignments only)
- `checker/resolution/calls/places.ts` (`writesAccessors` records no `op_setIndex` for Array/Map element steps), `rules/lifetimes/analysis/state/paths.ts` (`readKindOf` element → `part`)
- `lowering/flow/places/{index,parts,locations}.ts` (element steps; `passedArguments` loses copy-in for elements and handles)
- the moved `held-reads`
- `flow.sweep.test.ts`, `build/places.test.ts`; corpus outcome updates (`element-references.ista`, comments in `shared-places.ista`).

**C1. Local lend rules** (~400-600 lines plus corpus). A `rules/` flow rule over flow-IR places (or a constructs-level check using P2):
- no two `&` of one call overlap (path, element always; `&a, &a` now an error)
- handles compared via *may alias* (type-reach grain at first)
- lambdas capturing an overlapping place passed beside a lend
- user `Indexable` / generic-container element has no place (`&g[i]`, `&self` on it, an assignment opening an unbounded node past it)
- per-call async ban, reworded

Owns: `checker/resolution/calls/places.ts` (removing `checkReferencedPlaces`' overlap parts), `checker/diagnostics/collections.ts` (5307-5309 retired or reworded), the new rule module, the corpus `invalid-*` files, `function-types.test.ts`.

**C2. Summary-backed lend rules** (largest; ~1500-3000 lines; perf risk). Shared with stage 3: the relations module (*may alias* with unified type arguments), `Summary` with typed handle-state and ambient writes and *opens* over every heap value (lifting relevance gating), then the lend checks:
- the callee writes through an argument handle that may alias the lent root (`state->cart.reset(state)`)
- ambient writes for roots other code reaches
- lends into function parameters and `&` parameters checked at callers by substitution (`updateAt`)
- transitive async passing

Owns: `checker/rules/lifetimes/**`. Recommend scoping stage 2's C2 to the items rule 7 needs (writes, typed; `calls` substitution; async passing) and leaving *opens*/moves to stage 3. It can also be planned as its own stage with A/B/C1 shipping first, as long as the runtime end check catches what C2 doesn't yet reject (a panic, never silent loss).

**D. Spec/arch/reuse docs** (§7.3, §10.2, definition.md Places plus rows, codegen.md, the reuse lines above).

**Contracts to freeze first:**
1. The flow-IR element part: `{ kind: 'element'; key: ValueId }`, the container kind derived by consumers from the concrete type, never stored. It means "a slot of an Array/Map, a place"; user containers never produce it.
2. The Definition element step: `{ kind: 'element', key: register }`, plus lend start and end. The runtime owns the slot lookup, holds and end check; the panic texts are shared with the natives (P3).
3. The checker diagnostics catalog codes for overlap, async lend, no-place.

A and B can proceed in parallel once contracts 1 and 2 are written down. C1 needs only contract 1.
