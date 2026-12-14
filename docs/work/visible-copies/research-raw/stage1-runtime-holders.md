---
description: research for proposal 25B stage 1 (runtime holders) — what exists today in lifetimeOf, Lifetimes, codegen holders, lowering releases, the ownership verifier, snapshots, natives and test infra; which proposal claims are false; the coupling, risks, and a suggested split into parallel parts with owned files and sizes. Read before planning or implementing stage 1.
status: active
last_updated: 2026-12-12
tags: [research, visible-copies, 25b, stage-1, lifetimes, holders, verifier, snapshot, codegen, lowering]
probed_commit: 2721e5e7e
---

# Stage 1 (runtime holders): research

## Brief

Research scout for planning proposal 25B. Read-only on code; you write exactly one file.

Repo worktree: /Users/arash/Projects/istalang/.work/visible-copies (commit 2721e5e7e). Read docs/proposals/25b-visible-copies.md fully first (focus: "Stages", rules 1 and 3, "Implementation notes" Stage 1, "Testing"). Read AGENTS.md and docs/arch/runtime.md, docs/arch/definition.md, docs/arch/codegen.md as needed (outline with `rg -n '^#+ '` first, read only relevant sections).

WHY: I'm the tech-lead writing the implementation plan. Stage 1 ("runtime holders": one counted class, release by type, lazy counts, pinned holders, verifier for borrowed registers, snapshot keeps sharing, test-build tokens, Inert→function type `Send` in the Definition) is the first phase. I must decide its scope, how big it is, whether it splits into parallel parts (e.g. codegen let-go emission vs runtime counts vs snapshot format), which files each part owns, and what tests prove it. Findings that would change the plan: claims in the proposal about the code that are false (e.g. that `inPlace`/`counted`/`Lifetimes.#shared`/WeakMap counts/`WrittenJson` pinning/`adopt` exist as described), hidden coupling, places where last-use let-go needs liveness info codegen doesn't have today, missing seams, duplication or quality debt in the area that a structural pre-phase should fix first, existing test infrastructure (is there a fast-check program generator? differential test harness? how are Definition fixtures made?).

Investigate, with file paths and symbol names:
1. `lifetimeOf` and its classes in `src/definition/tables/type-facts.ts`; every consumer of those classes.
2. `src/runtime/run/holders/lifetimes.ts` (`Lifetimes`, `#shared`, counts, `owned()`), disposal.ts, written-json.ts, weak-references.ts; how natives create/adopt values; constant pool.
3. `src/codegen/instructions/holders.ts` and how let-go / release is emitted today (block end? per register?), what liveness/last-use information exists in lowering or the Definition, how borrows are represented.
4. The Definition verifier ("balance") — where, what it checks.
5. Snapshot format (`runtime/host/instances/snapshot/`, format.ts): how sharing is lost today, format versioning.
6. Async frames holding arguments; how function types record `Send`/inert today in checker vs Definition; where §7.4 `Inert` is computed in the checker.
7. Test infra relevant to stage 1's exit criterion (differential "copy on every write vs counted" over fast-check generated programs): what exists, what must be built.
8. Rough size (files/lines touched) and natural sub-parts with their owned files, and which sub-parts can run in parallel.

Report evidence (paths, symbols, short quotes, explicit "not found"), plus your judgment where asked. Write the FULL report to /Users/arash/Projects/istalang/.work/visible-copies/docs/work/visible-copies/research-raw/stage1-runtime-holders.md with front-matter (description: what it covers and when to read it; status: active; last_updated: 2026-12-12; tags; probed_commit: 2721e5e7e), then a "## Brief" section with this brief verbatim, then "## Report". Return to me a digest of at most 50 lines: key facts, false proposal assumptions, risks, suggested split with sizes.

## Report

### 0. Headline facts

- The **Definition already carries exact holds and let-gos for every owning register, whatever its
  type.** Lowering places them for all owning registers (`compiler/lowering/functions/code-writer.ts`
  `letGo`, `take`, `finish`'s epilogues), and the ownership verifier checks them for every
  non-borrowed, non-transient register regardless of lifetime class
  (`definition/validation/ownership.ts`). Only **codegen filters them**: `letGo`/`return` emit
  `letGo(...)` for `counted` registers alone, and `copy`/owned `load` emit `share(r)` for `inPlace`
  ones (`codegen/instructions/holders.ts` `held`, `codegen/instructions/index.ts` `letGo`/`return`).
  So "one counted class" with block-end releases is mostly a codegen + runtime change; the IR
  needs nothing new for it.
- **Release placement is decided in the checker's flow IR, not in codegen.** Variables release at
  their block's end (`checker/surface/flow/flow-ir.ts` banner: "a block releases its variables at its
  end and where an exit leaves it"; built by `checker/rules/flow/build/builder/scopes.ts`
  `Scopes.inScope`/`leave`), lowering writes each `release` op as a `letGo`
  (`lowering/flow/operations.ts:76`). **No liveness / last-use analysis for variables exists**
  anywhere in lowering or the checker (searched `liveness|lastUse|last use|isLive|backward`: only the
  checker lifetimes rule's `reach.isLive`, which is reachability of nodes, and held-reads' "before
  its last use" for temporaries).
- A variable is **always copied when taken**, never moved: `FlowWriter.registerOf` and `bind` call
  `CodeWriter.pin` on every variable register (`lowering/flow/writer.ts`), and `CodeWriter.take`
  copies any pinned register; `take` also throws if one register is moved twice
  (`unreachable("Register … is moved out twice.")`), a whole-entry, path-insensitive guard.
  Moving at last use therefore needs per-read decisions and a path-aware `take`.
- `clone` **does not exist** in the language (no `clone` in `src/stdlib/**/*.ista`, `src/**/*.ts`
  apart from unrelated uses, or `docs/spec`). `@UnboundedSize` **does not exist** (no hit in `src`
  or `docs/spec`). `mut`/`esc` parameter words don't exist.

### 1. `lifetimeOf` and its classes

`src/definition/tables/type-facts.ts` (177 lines):

- `type Lifetime = 'counted' | 'inPlace' | 'plain'`.
- `lifetimeOf(types, reference)`: `reachesDisposable` → `counted`; primitive/reference → `plain`;
  tuple/function → `inPlace` (but a function always `reachesDisposable`, so functions are always
  `counted` today: `case 'function': return true;`); a named entry with `heap` → `inPlace` unless
  "behind a seam" (`extern` whose role isn't `array`/`map`, or `shared`) → `plain`.
- `reachesDisposable` reads `RunType.disposable` (set by lowering from
  `checker.reachesDisposable(type)`: `lowering/tables/type-table/index.ts:203`, `layouts.ts:102,216`).
- `Representation` = `primitive | tag | handle | counted | inPlace`; `representationOf`,
  `sameRepresentation`.

Consumers:

| Consumer | Uses |
|---|---|
| `codegen/instructions/holders.ts` | `lifetime()` (borrowed → plain), `countedRegisters`, `held` (counted→`hold`, inPlace→`share`), `made` (counted only), `emptied`/`movedOut` (counted only) |
| `codegen/instructions/index.ts` | `counted` booleans passed to runtime helpers: `intoUnion`, `array` spread `items(r, counted)`, `map` spread `entries(r, counted)`, `appendEntry`, `newCell`, `store`; `return`'s and `letGo`'s filters |
| `runtime/run/holders/lifetimes.ts` | `adopt` (inPlace→`share`, counted→count/hold), `keep` |
| `runtime/run/externs.ts:173` | `changesOf`: `counted` decides whether removed items are let go |
| `runtime/host/instances/snapshot/restore.ts:267` | which frame registers count on restore |
| `definition/validation/parts/built.ts:45` | `sameRepresentation` check of built values |
| `compiler/lowering/tables/folding/classes.ts:98` | fold classes by register representation |

Merging `inPlace` into `counted` changes folding (more instances fold), the `built` validation, the
`counted` flags of every runtime helper, and codegen's filters. `Cell.counted` (snapshot field
`counted: z.boolean()`) follows.

### 2. Runtime holders

`src/runtime/run/holders/lifetimes.ts` (415 lines; already past the 400-line rule):

- **Exists as the proposal says:** `#counts = new WeakMap<object, number>()` for composites,
  `RunObject.count` (a field) for run objects, `#shared = new WeakSet<object>()` the sticky mark,
  `share`, `hold`, `keep`, `adopt`, `adoptRestored`, `isUnique`, `owned`, `opened`, `withPart`,
  `keepItems`, rounds of disposal (`#collect`, `apart`, `disposingPastPanics`, `unwound`).
- `isUnique(node)`: `(count === undefined || count <= 1) && !#shared.has(node)`.
- `#releasedNode`: a composite with **no count does nothing** on let-go; one at 1 releases its
  children. So today "no count" means "not tracked", the opposite of 25B's lazy "no count = one
  holder".
- `owned`: copies a non-unique node (`copiedNode`, `{...node}` spreads), holds counted children,
  `share`s the rest, moves the count to the copy only if the original was counted.
- `adopt(value, type)`: walks typed parts; inPlace → `share`; counted composite **with no count
  yet → treated as built by the native** (count 1, push its typed parts); counted with a count →
  `hold`. Used by `runtime/run/externs.ts:117` on every native result and by
  `instances/remote-calls.ts:58,87`.
- `written-json.ts`: `WrittenJson` is constructed as `new WrittenJson((json) => this.share(json))`
  — the memo "pins" by the sticky mark; `forget` on in-place change. No `_written`/`_remember`
  pin concept beyond that; those natives exist (`stdlib/json/natives.ts:59,63`) and
  `json.encode` is `.ista` (`stdlib/json/json.ista:36-45`).
- **Constant pool:** `codegen/literal.ts` `constantLines`: `const k<i> = <literal>; share(k<i>);`
  — constants are sticky-shared; the `constant` instruction emits no hold
  (`codegen/instructions/index.ts` `constant: assigned(..., '')`). Under lazy counts a letGo of an
  uncounted constant would read as "last holder", so constants must be pinned, as the proposal says.
- Array/map literals of constants are pooled constants: the checker computes `{kind: 'array',
  elements}` forms (`checker/rules/computation/forms.ts:203`), lowering writes them through
  `constantOf` → `context.constant(constantValue(...))` (`lowering/flow/operations.ts:92-126`,
  `lowering/tables/constants.ts:62-70`). "Literals built fresh" means not pooling forms that hold an
  array/map; with pinning they cost one copy at first write either way (as today).
- `disposal.ts`, `weak-references.ts`, `resources.ts`: run-object only; unaffected by the class merge.
- Other runtime holders: `executions/executions.ts:86-89,137` (`Execution.given` kept by type, let go
  at end — **async frames already hold their arguments until they end**), `compiled/value-builders.ts`
  (`newCell` keeps by `counted ? hold : share`; `append`/`appendEntry` via `owned`),
  `compiled/places.ts` (`withPart(root, path, value, counted)`), `executions/transients.ts`,
  `run.ts:126` (`new Instances(this.lifetimes.share)`), `instances/remote-calls.ts` (adopt).

**Native-result counting gap (risk).** `runtime/run/externs.ts` banner: "a native gives back a part
of its argument as readily as a value it made". `adopt`'s "no count ⇒ built here" heuristic only
works because today an uncounted node is *untracked*. Under lazy counts an element returned by
`op_index`/`_patternItem`/`_valueAt` (`stdlib/prelude/arrays.ts`, `maps.ts`) is uncounted (one holder,
its parent) and indistinguishable from a fresh value: `adopt` would leave it at "one holder" while it
has two, so a later in-place write corrupts the parent. Stage 1 needs a different native contract:
e.g. adopt always adds a holder, and natives building values do so through builders that mark them
fresh (`stdlib/values/arguments.ts` `arrayOf` is the common builder; one ad-hoc `{kind:'map',
entries: []}` in `stdlib/prelude/maps.ts:64`). The proposal's "fresh top node for an
`@UnboundedSize` declared result" (rule 5) is a checker claim, stage 3; the runtime needs its own
answer now.

**Suspected existing leak (verify).** `changesOf(...).pop` (`externs.ts`) removes the element without
letting go of it, then `adopt` holds it again (`counted` with a count → `hold`): for a counted
element (e.g. `Array<Future<…>>.pop()` via `_popLast`) the count ends one too high, so it would never
be disposed. `splice`/`deleteEntry` do let go. Under one counted class this becomes "every popped
value stays shared forever" (spurious copies). Needs a "taken" result path (hold-then-release, or
a move) — the runtime face of the proposal's `@Takes`.

**Count field.** `Value` composites are plain objects shared with the on-disk shape
(`definition/values/values.ts` `TupleOf`/`ArrayOf`/…; `ValueOnDisk` uses the same interfaces). The
codecs are zod `strictObject`s (`definition/values/on-disk.ts`), so an enumerable `count` property
would fail encoding; it must be a symbol or otherwise non-enumerable key, and `copiedNode`'s spreads
must not copy it. "Reserved on every counted node so nodes keep one shape" means every constructor
(lowering's `constantValue`, codec decode, `arrayOf`, runtime builders `tuple`/`struct`/`variant`/
`array`/`mapOf`, `copiedNode`, `values.copiedMap`) — one construction home is needed first
(AGENTS "normalize at construction").

**Recursive release (design decision).** Today a counted composite at zero releases its children.
For non-disposable values, releasing the last holder needs either an O(size) walk to decrement
shared children (exact counts) or no walk (children shared with others stay counted forever:
spurious later copies, never wrong). The proposal's "a never-shared value pays one check per
let-go" implies no walk; the plan should state the choice.

**Handle state.** Shared-struct cells are `plain` (behind a seam): a value stored there gains a hold
the dying handle never gives back. Conservative (extra copies), matches rule 2's "kept".

### 3. Codegen and lowering: holds, let-gos, borrows

- `codegen/instructions/holders.ts` (72 lines) only maps a register's class to `hold`/`share`/nothing
  and empties counted registers; it **places nothing**. The proposal's "codegen's `holders.ts` emits
  let-go at last use" is misattributed: last-use placement is a lowering (or flow-IR) change.
- Lowering: `code-writer.ts` (395 lines): `allocate`/`borrow`, `pin`, `take` (moves a single-use
  register, copies pinned/borrowed), `letGo` (filters borrowed, dropped, transients), `finish`
  writes one epilogue `return { releasing: every owning register }` and a stop epilogue.
  `flow/writer.ts` (399 lines, a tsm exception): one register per value; variables pinned;
  "Writing a variable lets go of what it held first"; `flow/operations.ts` (404 lines) writes
  `release` as `letGo(registersEnding(values))`.
- Borrows: `tupleItem`/`structField`/`variantField` (src register), `load` into a borrowed register
  (place root: register, cell or reference), `reference`, `transient`, `currentClosure`,
  `currentCall`. **Parameters and captures are borrowed registers**
  (`lowering/functions/frame-variables.ts` banner: "Parameters and captures are borrowed … the call
  and the closure hold them"); call arguments are borrowed by the callee
  (`definition/instructions/calls.ts`: "Arguments are borrowed").
- Held reads: `lowering/flow/reads/held-reads.ts` (326 lines) decides which temporary reads must
  hold their value because their root changes (write, `&`, release, or any code when reachable)
  before their last use; `reads/uses.ts` (`usesOf`) records every read position. It treats `release`
  as a change, so moving releases changes its inputs. Its `decided`/`lasting` map (uses of a read
  plus uses of unheld parts read out of it) is exactly the "last use of every borrow taken from it"
  that a variable's last-use let-go needs; it is the natural seam to reuse.
- Checker coupling: `checker/rules/lifetimes/analysis/operations.ts:174` and
  `checker/rules/disposal/dropped.ts:76` read `release` ops; the lifetimes rule cares only about
  disposable-reaching values. If last-use releases apply only to non-disposable types and are
  computed after the flow IR (in lowering), the checker is untouched in stage 1. If they are put
  into the flow IR itself, held-reads and the checker see them too (single home, but touches the
  checker's flow builder).
- **What last-use let-go needs (not present today):** (a) backward liveness per variable over the
  flow IR's blocks, counting unheld borrows' uses; (b) let-gos on edges where a variable is live out
  of a block but not into a successor (dead on one arm), plus after the last use inside a block;
  (c) move-at-last-use: a per-read "last" flag so `take` moves instead of copying, with a path-aware
  replacement for `#taken`; (d) release by type: `checker.reachesDisposable(concreteType)` per
  variable (lowering compiles per concrete instantiation; folding only merges identical code);
  (e) cells: a captured or `&`-passed variable's register owns its cell, so its last use is the
  cell's. Block-end let-gos of an already let-go register stay harmless (codegen empties it, the
  verifier allows let-go of empty).
- **Hand-over table rows needing `mut`** (rule 3: "a `mut` argument at its last use …") can't be
  built in stage 1: `mut` parameters don't exist until stage 3.

### 4. The verifier

`src/definition/validation/ownership.ts` (305 lines) — called "the ownership verifier", not
"balance". Forward dataflow with states `empty | owning | moved` per register; checks: overwrite of
owning, move from non-owning or borrowed, let-go of a borrowed one, read of a register moved on
some path or empty on every path, owning at `return`/`stopped`, `taken` jumps. **Borrowed registers
and transients are left out entirely** ("Borrowed registers own nothing and are left out"). Run at
load (`readDefinition`) and in the compile test kit. Test kit `ownership.test-kit.ts` `brokenMutants`
(dropped let-go, dropped hold, doubled hold).

Extension needed: each borrowed register's source (src operand or place root; parameters/captures
sourced from the caller and always valid) must still own on every path at each read of the borrow,
transitively for borrows of borrows. Also: a register *let go of* is `empty`, the same state as never
written, and a read of a register empty on some paths is allowed ("may be read where a test those
paths made tells them apart") — so a read after an early let-go on one path is not caught today.
Distinguishing "released" from "never written" collides with the loop rule ("let go of in a loop's
earlier turn, may be read where a test … tells them apart"); needs care. New mutants: a let-go moved
before a borrow's last read; a copy turned move with a later borrow read.

### 5. Snapshots

`src/runtime/host/instances/snapshot/` (`format.ts` 168, `write.ts` 229, `restore.ts` 390,
`read-back.test.ts` 149). `format.ts` banner: "Values are written as trees: a composite two holders
share comes back as two copies, which value semantics can't tell apart." "Holders are not written."
`restore.ts`: "a composite comes back held by one holder" (`adoptRestored`, which counts **every**
composite once, in-place ones included). Format `version = 4` via `defineFormat('istalang-snapshot',
…)`. Sharing must be added as a snapshot-local node table: the value schema `value` in
`definition/values/on-disk.ts` is shared with the Definition (constants, annotations), so a new
"shared node" variant must not leak into it. Restore then installs counts = number of references
(plus pins). Depth (`maximumDepth`, `TooDeep`) is a tree measure; a DAG encoding should keep it.

### 6. Async frames, `Send`, Inert

- Async frames hold arguments already: `Execution.given = [...passed, closure]`, kept by type
  (`executions.ts:86-90`), let go at the end (`:137`); restored as holds (`restore.ts`). No work.
- Checker: Inert is computed in `checker/types/traits/derived/sendability.ts` (`Relevance`: "whether
  a value may reach a disposable"; a function's level is its `Send`); `inert fn` is a real modifier
  (`syntax/tokens/words/modifiers.ts:29`). `checker.reachesDisposable` already answers "not Inert"
  and fills each named entry's `disposable`.
- Definition: a function `TypeReference` is `{kind:'function', parameters, result}`; definition.md:
  "a `TypeReference` leaves out a function type's `&` parameters, sendability and kind".
- **Judgment: the `Send` addition and Definition bump are not needed for stage 1.** After the class
  merge, a function value is counted whatever its `Send` (tuple/function → counted either way), so
  `lifetimeOf` no longer needs it. The only reader of "may reach a disposable" for release timing is
  lowering, which has the checker (`reachesDisposable`) and concrete types. Nothing in the runtime
  or verifier reads it. Definition version is `definition/definition.ts:27` `version = 18`; the merge
  itself changes no schema (lifetime classes are derived, not stored), only folding output.

### 7. Test infrastructure

Exists:
- `src/runtime/run/aliasing.test-kit.ts` (333 lines) `caseSteps`, `aliasingProgram`: a fast-check
  generator of straight-line programs (copy, snapshot, closure, push, setItem, `&` paths, spreads,
  map keys of arrays) over one value shape, **with a value-semantics model as oracle**;
  `aliasing.test.ts` runs 12 cases per property, one compile per run. This is a stronger oracle than
  "copy on every write"; it lacks branches, loops, async waits and commits, natives returning parts
  (`op_index`, `pop`, `slice`), constants, `json.encode`, variables used last mid-block.
- `brokenMutants` (verifier mutants), goldens (`test/golden/`, pipeline-independent observations:
  corpus, scenarios, spec examples, form-builder), the corpus sweep (`test/sweep/checks.ts`,
  `compiledOf`/`observedOf`), `startToEnd`/`testRuntime` (`runtime.test-kit.ts`), `compiledEncoded`/
  `mainDefinition` (`compile.test-kit.ts`) for Definition fixtures, `mainGives`, snapshot
  `read-back.test.ts`, live benchmarks (`live/built-program.test-kit.ts`: `intLoop`, `mixByHand`,
  `supplierDemo`), `valueArbitrary`. `holders/lifetimes.test.ts` is 35 lines (run objects only).
- 145 test files use fast-check.

Missing (to build):
- A **copy-on-every-write policy** for `Lifetimes` (e.g. `isUnique` always false) selectable through
  `testRuntime`, so the same program runs both ways; a differential row over the corpus sweep and
  goldens, and over the aliasing generator.
- Generator extensions: branches/loops with last uses on one arm, async calls holding arguments
  across waits and commits (snapshot round trip), natives returning parts and taken values, constants
  written after binding, `json.encode` memo reuse.
- An observable for "in place": a copy counter on `Lifetimes` (test seam), to assert
  `let ys = xs; ys.push(1)` at `xs`'s last use copies nothing.
- Verifier mutants for borrowed registers and early let-gos.
- Test-build tokens with causes (rule 3) need `clone` to mean anything ("fails when it copies an
  unbounded node with more than one live holder not made by `clone`"): in stage 1 every such copy is
  legal copy-on-write, so the assertion can't be on. **Defer to stage 3.**

### 8. False or misattributed proposal claims (stage 1)

| Claim | Fact |
|---|---|
| `inPlace`, `counted`, `#shared`, WeakMap counts, `adopt`, `owned`, `WrittenJson` pin | exist as described (`WrittenJson` pins via the sticky `share`) |
| "codegen's `holders.ts` emits let-go at last use" | codegen places nothing; placement is the flow IR's `release` + lowering |
| "Counted values already have exact let-go on every path" | true for the IR (all owning registers); codegen drops them for in-place |
| "its Definition verifier balance" | it is `definition/validation/ownership.ts`; borrowed registers ignored |
| "`lifetimeOf` reads `@UnboundedSize`" | no `@UnboundedSize`; the merge doesn't need it (roles suffice) |
| "a function type's `Send` (a Definition format version bump)" | not needed after the merge (see 6) |
| "Async frames hold their by-value arguments until they end" | already so (`Execution.given`) |
| "'No count' means exactly one holder … natives' `adopt` … included" | `adopt` relies on "no count ⇒ built by the native"; incompatible with lazy counts as is |
| "Test builds give each hold a token … not made by `clone`" | `clone` doesn't exist; belongs to stage 3 |
| hand-over rows for `mut` arguments | `mut` doesn't exist until stage 3 |
| "Literals reaching an unbounded node are built fresh" | today such literals are pooled constants; pinning gives the same cost |

### 9. Pre-phase candidates (structural)

1. Folder-ize `runtime/run/holders/lifetimes.ts` (415) into `holders/lifetimes/` (index: holds,
   let-gos, rounds; counts/pins; node copying `owned`/`opened`/`withPart`/`copiedNode`; typed parts
   `typedParts`/`itemTypeOf`).
2. One construction home per composite kind (count slot reserved there), replacing ad-hoc object
   literals and spreads in `copiedNode`.
3. Move `heldReads`/`usesOf` (pure over `FlowFunction` + `ReadFacts`) beside
   `checker/surface/flow/flow-ir.ts` now — stage 2 plans this move anyway ("the held-read predicate
   beside `flow-ir.ts`") — so the new liveness lands in its final home. `readFactsOf` stays in
   lowering (it reads the writer).
4. Fix the `pop`/taken-result count path (and decide the native-result contract) before the merge.
5. `run.ts` (439), `operations.ts` (404), `code-writer.ts` (395), `writer.ts` (399) are at the limit:
   anything added to them needs an extraction first.

### 10. Suggested split, sizes, ownership, parallelism

| Part | Owns | Size (rough) | Depends on |
|---|---|---|---|
| P0 pre-phase | 9.1–9.4 | ~400 lines moved, ~100 changed | — |
| A one counted class + lazy counts + pins | `definition/tables/type-facts.ts`, `codegen/instructions/{holders,index}.ts`, `codegen/literal.ts`, `codegen/emit.ts`, `runtime/run/holders/**`, `runtime/run/compiled/{value-builders,places}.ts`, `runtime/run/externs.ts`, `runtime/run/executions/*` holds, `lowering/tables/folding/classes.ts`, `definition/validation/parts/built.ts`, `definition/values/values.ts` (count slot) | 15–20 files, 500–700 lines | P0 |
| B last-use let-go in lowering | new liveness module (beside flow-ir or `lowering/flow/reads/`), `lowering/flow/{writer,operations}.ts`, `lowering/functions/code-writer.ts` (`take`), constants/literals | 5–8 files, 500–700 lines | P0.3; parallel with A (IR-only; codegen ignores in-place let-gos until A lands) |
| C verifier for borrowed registers | `definition/validation/ownership.ts` (folder-ize), `ownership.test-kit.ts` | 2–3 files, 200–300 lines | none; must land with or before B |
| D snapshot sharing | `runtime/host/instances/snapshot/{format,write,restore}.ts`, `read-back.test.ts`, `Lifetimes.adoptRestored` | 4–5 files, 250–350 lines; snapshot version 4→5 | A's count API |
| E test infra | `Lifetimes` copy-every-write policy seam via `testRuntime`, copy counter, aliasing generator extensions, sweep/golden differential row | 4–6 files, 400–600 lines | A's seam (can start against an interface) |
| deferred to stage 3 | test-build tokens and causes, `@UnboundedSize`, `mut` hand-over rows, any Definition `Send` | — | `clone`, `mut` |

Parallel: after P0, A, B, C and E run side by side (disjoint folders: runtime/codegen vs
compiler/lowering vs definition/validation vs test kits); D follows A's count API. Exit: goldens
unchanged, corpus sweep identical in both Lifetimes policies, aliasing property (extended) green in
both, verifier mutants refused, copy counter shows in-place writes at last use, snapshot round trip
keeps sharing, live benchmarks not slower.

Docs to update with the code: `docs/arch/definition.md` "Holders", `docs/arch/runtime.md` "Holders
and disposal" and "Snapshots", `docs/arch/codegen.md` "Lifetimes per register",
`docs/reuse/runtime-and-persistence.md`, `docs/reuse/testing.md`.
