---
description: research for proposal 10 (and 31) on giving a paused frame a persisted shape fixed by meaning, not by register allocation or instruction positions — today's frame layout from lowering through the optimizer, codegen and the snapshot (with measurements), what in it depends on things other than the paused point, candidate designs (keyed frames, pinned slots, statement-level await, frames as struct values) with costs, the recommended minimal change, and what stays unstable
status: active
last_updated: 2026-12-21
---

# Stable frames

Raw findings. Paths are relative to the repo root. Scope: frames only (park labels, registers, the
frame record, temporaries across an `await`, loop cursors, holdings, `try`/`select` state, the
pending future, the futures' `waiting` records). Function and type references are
function-references.md's and type-migration.md's; this file only notes where they meet frames.

Experiments ran `node dist/cli/main.js run --store` on programs in the session scratchpad (not the
repo); analysis scripts imported `src/` directly with a `.ista` load hook. Programs quoted below.

## 1. How a frame is laid out today

### 1.1 Lowering

- **Registers are allocated as code is written, never reused.** `lowering/functions/code/code-writer.ts`
  banner: "Every register is typed when allocated, owning or borrowed, and never reused, so a
  register's meaning never changes within an entry and a snapshot reads back plainly." 59
  `allocate`/`borrow` call sites in 24 files of `src/compiler/lowering` (grep), so a register's
  number is its allocation order across all of them.
- **One register per flow value.** `lowering/flow/writer.ts` banner "One register per value"; the map
  is `FlowWriter.#registers: Map<ValueId, Register>` (writer.ts:99), the one place a flow value meets
  a register. Variables: `lowering/flow/variables.ts` `VariableRegisters`, keyed by declaring
  `Identifier` × type key × pass scope ("One register per name, type and pass").
- **The flow IR already speaks meaning.** `checker/surface/flow/flow-ir.ts` banner: "**Semantics,
  not layout.** … No register, offset or instance-specific shape." A `FlowValue` is a `variable`
  (its `VariableEntity`, declaring name), a `global`, or a `temporary` with a `site: NodeOf<string>`.
  This is the natural source of stable keys. **But a site can hold several temporaries with no role
  telling them apart**: a `for` makes its cursor and its step both at the `For` node
  (`checker/rules/flow/build/loops.ts:55-59`, `implicitCall(builder, 'iterate', { site: node … })`,
  `builder.temporary(node, …)`); a field header makes key, value and field at the header (loops.ts:146-152).
- **Waits.** `lowering/flow/waits/index.ts` `awaited`/`selected` and `waits/prelude.ts`: per wait,
  `currentCall` (borrowed handle), `_wait(call)` → a `_Wait` register, per case `_caseInto()` → a
  shared-array register and `_caseResolver(...)` → resolver (handed to `onAwait`, let go at once),
  then `park {dst, stop, waypoint}`. After the park each case's value is taken out of its shared array.
- **Block order** is reverse postorder with field-loop passes kept together (`lowering/flow/layout.ts`
  `layoutOf`, `passesTogether`). A pass key is `[${top}:${field}]` (`passKey`), `top` a `BlockId`.
- **Field loops run at run time** keep a counter, a count and a comprehension struct in registers of
  their own (`lowering/flow/field-loops/run-time-loop.ts`: `counter`, `counted`, `struct`).
- **Extras**: registers an operation allocated beside a value, released with it
  (writer.ts:103 `#extras`, :389 "each one's register and its extras").
- **No register→meaning record survives lowering.** `RegisterEntry` is `{type, borrowed}`
  (`definition/tables/functions.ts`); instructions carry spans only. A search for a register name
  table in `definition/`, `codegen/`, `runtime/` found only codegen's JS naming. **Not found.**

### 1.2 Optimizer

`compiler/optimizer/index.ts`: transformations run to a fixpoint, then `withCompactRegisters`.
Banner: "a debug and a release build are one program and a snapshot only ever names its registers
and labels" — exactly the coupling this research removes.

- `transformations/coalescing.ts`: `d = move/copy s` merges `d` into `s` (or `s` into `d` for a
  parameter/capture) where they never interfere; requires identical `encodeJson(entry)`
  declarations. So one register holds two flow values at different points.
- `transformations/compaction.ts`: renumbers "parameters and captures first … then every other
  register its code names, in the order the code first names it". Any change earlier in the entry
  renumbers every later register.
- `dead-code.ts`, `jumps.ts`, `unreachable-code.ts`, `early-releases.ts`, `exact-releases.ts`:
  delete/move instructions, so a `park`'s position moves.
- `definition/tables/code-edits.ts` is the one edit path: "Labels are positions … A frame's
  `parkedAt` is a `park`'s position, so it moves as any label does"; registers renamed through the
  instruction schema (`renumbered(instructionSchema, …)`). **Any operand added to `park` that the
  schema marks as a register is renamed by every pass for free.**
- No pass duplicates a `park` (read jumps.ts, dead-code.ts banners). Pinned registers
  (`definition/analysis/register-facts.ts`: lends, transients, `taken` writes, a park's `dst`) take
  part in no transformation.

### 1.3 Codegen

- `codegen/calling-convention.ts` `runsOnFrames(entry) = startsExecution(entry)` (mode ≠ simple).
- `codegen/entry.ts` `openingLines`: `function f<i>(frame) { … let [r0, r1, …] = frame.registers;`
  — all registers, positional. Registers on a frame keep one JS name each
  (`codegen/registers/names.ts`: "An entry on a frame record keeps one name per register: its frame
  saves and restores them by position").
- `codegen/instructions/index.ts:238` park: `frame.parkedAt = ${at}` (the instruction's position);
  `parking()` (:254): `frame.registers = [${every register}]; return PARKED;` — **every register is
  saved, live or not.** Resume dispatches on `resumeCaseOf(entry, 0) + frame.parkedAt`
  (`control/jumping.ts:47`).
- `definition/instructions/suspension.ts` says a frame keeps "every register the code hasn't
  emptied"; codegen empties moved-out sources only, so dead copies, constants and borrowed handles
  stay.

### 1.4 Snapshot

`runtime/host/instances/snapshot/format.ts` (version 11), object `execution`:
`function: functionId, parkedAt: label, registers: (value|reference|null)[], closure?, parked,
given: register[], awaiting: value[], transients?: [{instance, register, cell}]`.
`write.ts` `executionOf` writes `frame.registers.map(registerOf)` — all of them.
`restore.ts` `fittingFrame`: refuses unless `parkAt(frame, parkedAt)` is a park and
`registers.length === frame.registers.length`. Run tables already carry each frame entry's
`registers` and `instructions` (`definition/tables/run-tables.ts` `frame`), so whatever `park`
carries is available to write and restore with no new table.

Futures' `waiting` (`format.ts` `waiting`): `{waiters, arrived, disposed, awaited}` — prelude
closures (local fns of `_waitersMade`, `prelude.ista:105-123`) with captures, by function and
dictionary index.

### 1.5 Measured: one paused frame (`frames/a`)

```ista
ista async fn work(items: Array<Int>) -> Int:
  let total = 0
  const label = "sum"
  const cleanup = onExit events->value.push("bye")
  for item in items:
    total += item * 2 + await step(item)
  total
```

Optimized IR of `work` (21 registers) parks at instruction 19. Persisted registers vs.
`registerFactsOf(f).liveAfter(19)` = `{1,3,4,5,9,10,12,13}`:

| reg | holds | live after park | meaning source |
| --- | --- | --- | --- |
| r0 | `items` (borrowed param; owner in `given`) | no | variable |
| r1 | `total` | yes | variable |
| r2 | the `onExit` lambda, handed | no (null) | temporary |
| r3 | `cleanup` | yes | variable |
| r4 | cursor closure (`_cursor` capture layout) | yes | temporary @For #1 |
| r5 | current `Step` (Some(1)) | yes | temporary @For #2 |
| r6 | `item` (borrowed from r5) | no (persisted 1) | variable |
| r7 | copy of `item` | no (persisted 1) | read temp |
| r8 | constant 2 | no (persisted 2) | temporary |
| r9 | `item * 2` | yes | temporary @Binary |
| r10 | `step(item)` future | yes | temporary @Call (awaited) |
| r11 | `currentCall` handle (borrowed) | no (persisted handle) | lowering internal |
| r12 | `_Wait` | yes | wait internal |
| r13 | case shared array | yes | wait internal |
| r14..r17 | constant 0, resolver, two Unit | no (stale values) | internal |
| r18 | park `dst` | no | park |

`const label = "sum"` (unused) was deleted: a named local can vanish from the frame by optimization.

Across the two test stores:

- `frames/a` (7 parks, user + std): 18.7 registers persisted per park, 5.3 live.
- `frames/b` (`await try {…}` then `select`, 11 parks): 20.2 persisted, 5.5 live.
- Prior `proxy/direct` store (100 paused calls, 257,736 B): 1300 registers persisted, 500 live;
  **dead registers are 10,321 B (4.0% of the instance JSON, ~103 B per paused frame).**

A `try` stack: `await try { await step(x) } catch …` leaves 4 frames under `work`'s:
`/std/_attempts:77` (`op_call`), `/std/_attempts:97` (`_cancellable`), the try lambda, `step`
(trace printed by the run). So std frames sit between user frames.

Per paused `await` on a slot read, the heap holds ~10 prelude objects reached from the frame:
`_Wait` (fields `call, decided, known, cancels`), `_Resolution`, two weak refs, the case's
`Shared<Array<T>>`, the resolver struct (`decide` closure capturing `[weak, into, position]`), the
`_Waiters` (resolvers, …, awaiting) and the future's three `waiting` closures.

### 1.6 What a frame's persisted shape depends on, besides the paused point's meaning

1. `parkedAt`: the park's instruction position — every instruction before it in the entry
   (lowering of earlier code, prelude call shapes, held-read copies, last-use moves), and every
   optimizer pass that deletes or moves instructions.
2. Register numbers: allocation order across 59 sites, coalescing, compaction's first-named order.
3. Register count, enforced at restore (`fittingFrame`).
4. Dead registers' stale values (constants, copies, borrowed handles) — noise from allocation and
   liveness that a snapshot persists anyway.
5. Which values exist at all: held-read copies (`checker/surface/flow/held-reads.ts`), last-use
   moves (`code-writer.ts` `letGoAtLastUse`), dead-code deletion of named locals.
6. Wait internals: the prelude's protocol (`_wait`, `_caseInto`, `_caseResolver`, `park`) decides
   which registers and heap objects a paused `await` has.
7. Loop cursors: a closure of the prelude's `iterate`/`_cursor`, persisted by function index and
   positional captures (`prelude.ista:1096`).
8. `transients`: by register index. `closure`: captures positional (lowering's capture order).
   `given`: by parameter position (fine: the signature fixes it).
9. Prelude-internal types inside reachable heap objects (`_Wait`, `_Waiters`, `Resolver`,
   `_Resolution`) and closures (`waiting.arrived` etc.): their field offsets and function indexes.
10. Std async bodies on the stack (`_attempts`, `futures.*`, `rpc`, `runtime.commit`,
    `Instance.result`, `_decoded`): their frames change whenever the toolchain edits them.
11. Field-loop passes (`passKey` uses a `BlockId`).

Items 1–5 and 11 are what this research fixes; 6–8 partly; 9–10 stay (section 4).

## 2. Candidate designs

### A. Keyed frames (persist by meaning)

Every `park` states, in the IR, its stable site key and the registers the frame keeps there, each
with a stable value key. The snapshot writes `at: siteKey` and `values: [[key, value]]` instead of
`parkedAt` and positional `registers`; restore maps keys back through the target entry's park.

- **Where the map lives: on `park` itself.** `park {dst, stop, waypoint?, site, keeps: [{register,
  key}]}`. The precedent is `waypoint`, already a meaning-level operand on `park`. Because
  code-edits.ts renames registers through the instruction schema, coalescing and compaction keep
  `keeps` in step with no optimizer change; because labels aren't involved, jump threading and
  deletions can't break the site. `keeps` registers are reads (`operandsOf`), so no pass deletes their
  definitions; they are live there anyway (below), so this costs no optimization.
- **What lowering lists:** the flow values live after the suspend (`liveAfterOf(flow, facts)`;
  the writer already builds `facts`, writer.ts:134) mapped through `#registers` plus their extras;
  the wait's own internals (`_Wait`, each case's shared array, each awaited future); open run-time
  field-loop counters/count/struct. Keys:
  - variable: path of its declaring name;
  - temporary: path of its site + role (`#cursor`, `#step`; or ordinal among the site's temporaries);
  - wait internals: site key + `#wait`, `#case<i>`;
  - field-loop pass: `[field]` appended, by the field's name, not `passKey`'s `BlockId`.
  - path = the node's path in the declaration's syntax tree, positions excluded: the same walk as
    proposal 10's version hash ("canonical syntax tree, positions excluded"), so one helper serves both.
- **Completeness is checked, not trusted:** a Definition validator asserts, per park,
  `liveAfter(park) \ {dst} ⊆ keeps` and unique keys and sites per entry. Run over the corpus sweep,
  any construct lowering forgot (extras, a new internal) fails a test, never a restore.
- **Buys:** (a) yes — an unchanged function has the same tree, so the same sites and keys whatever
  the indexes; (b) yes for optimizer and register-allocation changes; a toolchain change to the flow
  IR (new temporaries, held-read rules) shows as a key-set mismatch, refused, which is proposal 10
  rule 3's own refusal case. (c) no with tree paths (an inserted earlier statement shifts sibling
  indexes) — see C and the waypoint-anchored variant below.
- **Also buys:** snapshots become self-describing, so **proposal 10 rule 3's layout file needs no
  frame section** (its "each live register to the local it holds" is what `keeps` carries, derived
  in the Definition rather than mirrored in a committed file). Dead registers stop being persisted.
- **Cost:** IR v5 (park schema), snapshot format 12, one liveness query per suspend at build
  (the flow facts exist already), O(live) key lookups per frame at write and restore. Hot path (park,
  resume) unchanged: `frame.registers` and `parkedAt` stay as they are in memory.

### B. Pinned frame slots

Lowering assigns each value live across a suspension a fixed slot derived from meaning; the
optimizer may not merge or renumber it.

- Positional slots (sorted by key) still shift when a key is added anywhere in the function, so (c)
  and even some (b) cases need a key table anyway — B collapses into A plus constraints.
- Named slots (`frame.slots[key]`) make the hot path a dictionary access per local in codegen, or a
  second save/load step at every park; pinned registers lose coalescing (`register-facts.ts`
  pinned rule) in every async entry.
- Buys nothing over A for (a)/(b), costs run time and optimization. **Rejected.**

### C. Statement-level `await` in ista code

Rule: in committing (ista) code, no temporary is live across a suspension — an `await` may not be
evaluated after another operand of its expression that is used after it (`x + await f()` is an
error, `await f() + x` and `const y = await f(); x + y` are fine).

- **Measured breakage** (flow liveness at every `suspend` and awaiting `select`):
  - conformance corpus (289 programs): 330 ista waits, **53 (16%) keep an expression temporary
    live** — 58 `Await` results (`[await a, await b]`, `f(await a, await b)`), 17 `Identifier` reads,
    16 `ArrayLiteral`s, 13 `MemberAccess`, 12 `Call`, 8 `For`, 6 `Binary`;
  - spec examples (60 clean modules): 21 waits, 0 with temporaries;
  - std modules every program loads: 15 waits, 0 with temporaries.
  - examples + std sources (regex, 158 non-comment `await`s): ~45 in expression position; ~20 with
    an earlier operand, e.g. `validated(params, user, await served())`,
    `tell(child, Down.Answered(key, await (child->runs)(run, arg)))`,
    `keep(show(listedTitle(), view, await load(), viewer, …))`, `mailbox.send(from, await …)`. Many
    are live code (not committing); not split precisely.
  - `Identifier`/`MemberAccess` read temporaries could be keyed as their variable when the variable
    isn't written or celled across the wait, removing ~30 of the corpus hits without the rule.
- **What it simplifies:** expression-temporary keys disappear; what remains is variables plus a
  closed set of construct internals (loop cursor and step, field-loop counters, wait internals,
  `match` subjects a binding borrows from). All anchored to statements, so keys read as names and
  survive more edits — useful for (c) and proposal 31's migration files.
- **What it doesn't:** loop cursors, wait internals, held reads, prelude heap objects. A or B is
  still needed. **Optional, worth it only together with proposal 31.**

### D. Frames as struct values

Lower every `ista async fn` to an explicit state machine whose state is a declared struct type.

- As a lowering rewrite: every local becomes a field access; coalescing can't merge fields, so
  more state is live and persisted; the whole async lowering and its optimizer story change. Large.
- As an **encoding only** (better): keep execution as it is, and persist a frame as a value of a
  synthesized per-entry enum — one variant per park site, fields named by the keys A computes.
  Frames then migrate through whatever type-migration.md settles for struct/variant values (map
  variants and fields by name): one mechanism for data and frames (DRY), and the layout file holds
  only types. Cost: one synthesized type per async entry in the type table; the snapshot then holds
  field positions, and names live in the type table (smaller snapshots than inline keys).
- D-as-encoding is A with a different snapshot spelling. Choose it if type-migration lands
  name-keyed persisted values; otherwise inline keys are simpler and self-describing.

### Variant for (c): waypoint-anchored sites

`@Waypoint` already names "where code inside it waits" (`lowering/flow/waits/waypoints.ts`).
A site under a waypoint statement can be keyed `waypoint-name/<path within that statement>`, so
edits outside the statement don't move it. Developers opt into edit-stable pause points by naming
them — reusing the existing annotation, no new concept. Variables could likewise be keyed by name
+ shadowing ordinal instead of tree path. Proposal 31 decides whether old values suit new code.

## 3. Recommended: A (keyed parks), spelled inline or as D-encoding

### Minimal changes

- **Syntax** (`compiler/syntax/tree/`): `nodePath(tree, node)` — child roles and indexes from the
  declaration root, positions excluded. One home, shared with proposal 10's version hash walk.
- **Flow IR** (`checker/surface/flow/flow-ir.ts`, `rules/flow/build/loops.ts`): a `role` on
  temporaries whose site has more than one (`cursor`, `step`; header `key`, `value`, `field`), so a
  key is never "the second temporary of For".
- **Lowering:**
  - `lowering/flow/waits/index.ts` `awaited`/`selected`, at `parked(...)`: compute keeps — flow
    values live after the suspend through `FlowWriter.#registers` and `#extras`, the open wait's
    `wait`/`cases[].shared`/futures, open run-time field-loop registers (`FieldLoops`) — each with
    its key; site key from the `Await`/`Select` node path (+ pass field name).
  - `waits/prelude.ts` `parked` passes `site` and `keeps` into the `park` it emits.
- **Definition:** `definition/instructions/suspension.ts` `park` gains `site: z.string()` and
  `keeps: z.array({register, key: z.string()})` (registers as schema references, read by
  `operandsOf`); a validator in `definition/validation/` (keeps ⊇ live-after, unique keys/sites);
  IR version bump.
- **Optimizer:** none (schema renaming). Confirm by the validator over every optimized corpus entry.
- **Codegen:** none. Optionally later: save only `keeps` at park (smaller in-memory frames).
- **Run tables:** none — frames already carry `instructions`; add a memoized site→label map per
  `RunFrame` beside `parkAt` (`definition/tables/functions.ts`).
- **Snapshot** (`format.ts` 12, `write.ts`, `restore.ts`): `execution.at: string`,
  `execution.values: [string, register][]` (or the D-encoded value); `transients` keyed by value
  key, not register; `fittingFrame` refuses an unknown site, a missing key or an extra key;
  registers not kept restore as `undefined`.
- **Docs:** `docs/arch/runtime.md` Snapshots, `docs/arch/definition.md` Frames, optimizer banner,
  code-writer banner, suspension.ts banner.

### Cost

- Snapshot size (measured on `proxy/direct`, 100 paused calls): dead registers are 4.0% of the
  instance (~103 B/frame). Inline keys at ~16 B × 5 live values ≈ 80 B/frame → **net ≈ −0.9%**;
  D-encoding (names in the type table) → **≈ −4%**.
- Run time: park/resume unchanged; snapshot write and restore do one site lookup and O(live)
  register↔key moves per execution — far below the value-tree walk they already do. Not measured.
- Build: one flow-liveness query per suspend (the checker's copy rules run the same analysis,
  `checker/rules/copies/flow-facts.ts:124`); Definition grows by ~5 short strings per park
  (`frames/a`'s whole program has 7 async parks). Estimated negligible; not measured.

## 4. What stays unstable even then

1. **Function, type, dictionary, variant indexes** inside frames and values (function-references.md).
2. **Heap objects a frame reaches**: prelude-internal types (`_Wait`, `_Waiters`, `Resolver`,
   `_Resolution`) and closures (`waiting.arrived/disposed/awaited`, `decide`, `cancel`, `_cursor`)
   persist by field offset, function index and positional captures. Keys fix the frame's registers,
   not these. A toolchain changing the wait protocol or `iterate` changes them; they need the
   type/closure migration of type-migration.md, or a frozen, versioned prelude ABI for persisted
   internals. Rebuilding wait state at restore by re-running `onAwait` is unsafe: `onAwait` is
   user-implementable (§15, `prelude.ista:61`) and may have effects.
3. **Std async frames** (`_attempts` `op_call`/`_cancellable`, `futures.*`, `rpc`,
   `runtime.commit`, `Instance.result`, `_decoded`): keyed frames carry them across register drift,
   but an edited std body changes its sites/keys; std async functions need proposal 10's versions
   and policies like any boundary, or must be frozen across toolchains.
4. **Flow-IR changes across toolchains** (held-read rules, new temporaries, iteration protocol):
   key sets differ; refused, as proposal 10 rule 3 already foresees.
5. **(c) edits** with tree-path keys: anything inserted before the paused point within the same
   parent shifts paths; only the waypoint-anchored variant or proposal 31 helps.
6. **Closures as values**: captures are positional (lowering's capture order); a lambda's frame is
   keyed, but closure values elsewhere are not.
7. Lambda and local-function entry keys are `moduleId@offset` (function-references.md §1), so a
   paused lambda frame's function identity shifts on any edit above it in the module.

## By-product: duplication and design smells

- **Stale banners.** `code-writer.ts`: registers "never reused, so a register's meaning never
  changes within an entry and a snapshot reads back plainly" — coalescing merges registers and
  compaction renumbers them before any snapshot sees them. `suspension.ts` says a frame keeps
  "every register the code hasn't emptied", while the save line writes every register.
  The optimizer banner states the coupling ("a snapshot only ever names its registers and labels").
- **Dead state persisted, and required.** Snapshots persist dead registers (stale constants,
  copies, a borrowed `currentCall` handle in `work`'s r11) and restore insists on the same register
  count, so a snapshot's bytes depend on register allocation, not meaning. Fixable on its own.
- **Punning a site.** Two temporaries at one `For` node (cursor, step) are told apart by nothing but
  allocation order; the flow IR's "every value has a home and a site" needs a role there.
- **Layout-dependent pass key.** `layout.ts` `passKey` uses a `BlockId`; any key meant to persist
  must use the field's name.
- **Three positional vectors per execution** (`registers`, `given`, `transients[].register`) for one
  concept, "what this frame holds", each with its own positional rule.
- **Proposal 10 rule 3 mirrors what the compiler can derive.** A committed per-release layout file
  for frames duplicates what keyed parks put in the Definition and the snapshot (Derive, never
  mirror); with self-describing frames, the layout file only needs types (or nothing, if
  type-migration also persists by name).
- **Two key spellings ahead.** If keys are tree paths, they must be the same walk as proposal 10's
  version hash ("canonical syntax tree, positions excluded"); two walks would drift.
