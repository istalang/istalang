---
description: research for proposal 10's proxy redesign (every boundary `ista async fn` behind a generated proxy reading a per-release function variable, raced against a restart signal) — how calls, closures and snapshots name functions, determinism of recompiling, cross-mount function values, proxy frame stability, generics, cross-program runs, blockers and cheaper alternatives, with code evidence
status: active
last_updated: 2026-12-21
---

# Function references, frames and the proxy idea

Raw findings. Paths are relative to the repo root.

## 1. How a function is named

**Everywhere at run time: an index into the function table.**

- Ids: `src/definition/table-ids.ts`, `functionId = indexSchema()` (a nonnegative int), and likewise `typeId`, `dictionaryId`, `constantId`.
- A closure value: `src/definition/values/on-disk.ts` `closure = {kind:'closure', function: functionId, captures, dictionary?: dictionaryId}`. In memory it's the same (`values.ts`).
- A struct or variant value carries `type: number`, a type-table index (`src/definition/values/values.ts`, lines 40–46).
- Codegen calls `fN(...)` by index, and `I[n]` / `D[cl.dictionary]` by dictionary index (docs/arch/codegen.md, Entries).

**Keys exist, but only in the compiler and in the Definition.**

- `src/compiler/lowering/tables/instances/entry-keys.ts` spells keys:
  - a declaration is `JSON.stringify([module, declared])`;
  - an overload adds `/<position in its overload set>`, which is **source order, not parameter types**;
  - a node (lambda, local fn, field-loop header) is `${moduleId}@${offset}`.
- `src/compiler/lowering/tables/instances/instance-keys.ts`:
  - a generic instance is `instanceKey = <declKey><typeKey,...>`;
  - a nested body is `ownerKey#node`.
- `src/definition/keys/function-keys.ts`: `functionKeyOf(spelled) = first 8 bytes of SHA-256`.
- `src/compiler/lowering/tables/keys/key-order.ts` `orderedByKeys`: functions are sorted by key number, and `Definition.functionKeys` (`src/definition/tables/index.ts:83`) is kept ascending.

**The index is NOT stable when code is added.**

- "a function's number is its key's place" (definition.md, Names).
- "So an entry's number depends on what the program holds" (definition.md, Names).
- Adding a release mount inserts keys, so every later index shifts.
- The same holds for:
  - types, ordered by table key, and "none of those keys is persisted" (key-order.ts banner);
  - modules;
  - constants;
  - dictionaries: `folding/instances.ts` `instancesOf` numbers them densely by *member* key, and member keys aren't persisted, since only the shared entry's key survives in `functionKeys`.

**Nobody at run time reads `functionKeys`.**

- grep over `src/runtime`, `src/codegen`, `src/live`: no reader. Its only use is `definition/validation/index.ts` `keyIssues`.
- Run tables leave keys out: "Constants, dictionaries, extern signatures, arities, names, spans, line starts and keys are not in them" (definition.md, Run tables).
- A built module carries only run tables: "A built module brings its code, so the store keeps nothing of it" (`src/runtime/host/index.ts` banner).
- So the definition.md claim "a runtime finds a function by key" holds only of a Definition, never of a built module. In code: **not found**.

**A snapshot stores indexes.** `src/runtime/host/instances/snapshot/format.ts` (version 11):

- an execution's `function: functionId, parkedAt: label, registers`;
- `transients[{instance: instanceReference, register}]`;
- `bindings[{target: functionId, bound}]`;
- `resource.type: typeId`, `cell.disposing: typeId`;
- `encoder` and `invocations.host.encoder` are `instanceReference`;
- values hold closures by function and dictionary index, and structs and variants by type index.
- The body names its program: `definition: contentHashText`.

**Restore maps nothing by key.**

- `restore.ts` imports `frameOf`, `parkAt`, `instanceRunning`; no key lookup. **Not found.**
- A snapshot is only valid beside its own Definition hash: "a snapshot means something only beside the Definition it names by hash" (format.ts banner).
- An unknown hash is refused: `unknownDefinition`, `src/runtime/host/index.ts:50`.

## 2. Determinism of recompiling

- Lowering order doesn't matter: "`lower` takes the order pending entries are lowered in (`LoweringOptions.order`), which changes no byte" (definition.md, Names).
- The std's kept entries give "byte for byte the one it gets with nothing kept".
- The optimizer is "Per entry and pure: an entry's result depends on it and the types alone ... running the optimizer again changes nothing" (`src/compiler/optimizer/index.ts` banner). It also says "a snapshot only ever names its registers and labels".
- So, with the same source and the same toolchain, an entry's instructions, registers and labels are deterministic, and independent of other modules, **modulo index operands** (function, type, constant, dictionary, variant numbers), which get renumbered.

**Where whole-program content leaks into an entry:**

- **`any` types.** `tables/function-table.ts`:
  - "A **closing** entry switches over every variant of an `any` type's enum so far";
  - "An entry that read an `any` type's variants ... is written again whenever the type has gained a variant".
  - When another mount converts its own types into a std trait's `any` (e.g. `any(Display)`), the variants grow. The dispatch entry's code changes (more targets), and variant indexes in persisted `any` values move, since variants are ordered by table key.
  - Whether a closing entry can itself be a frame entry (async requirement): not verified.
- **Folding.** `tables/folding/index.ts`: a shared entry is "its least-keyed member's code with a slot where members differ".
  - A new mount adds instances of **std** generics (std isn't per-release: `/std/...` is one mount, `module-ids.ts`).
  - A new member can add a slot column, so the shared entry's code changes (a slot read in place of a fixed operand).
  - It can also change which member is least-keyed, so the shared entry's key and index change.
  - Every member's dictionary id shifts.
  - So std ista frames (prelude waiting code) may change shape when a release is added.
- **Module path.** Under proposal 10, the newest release lives at `/pkg/...` and is renamed `/v<ver>/pkg/...` when the next one is cut. That changes:
  - every key of that code (`[module, name]`, `moduleId@offset`);
  - its type table keys (`#/pkg/main.X<>` becomes `#/v1.0.0/pkg/main.X<>`);
  - extern keys (`definition/keys/extern-key.ts`, by declaring module);
  - context constant names (§3);
  - entry names;
  - `runtime.keyOf` start keys (host-visible).
  - So "the same frame" has a different key before and after its release ages. A prefix-rewrite map is needed, or the newest is mounted at `/v<newest>` from day one with `/pkg` as an alias.

**Toolchain change.** Anything can move. The Definition is at IR v4 / bytes v23, and every earlier version "require[s] its matching runtime" (definition.md intro). The snapshot format bumps its version "with every change to its shape".

## 3. Function values across mounts, and context state

**Mechanically, yes.**

- All mounts are one program, so a closure `{function: i}` may point at any entry, and nothing at run time checks mounts.
- But source in `/v1` can't name `/v2` (proposal 10: "Source can't import them"). So the variable's value would be written by the runtime or the upgrade, which then needs key→index lookup at run time (§1: absent from run tables).

**Type soundness blocker.**

- Declared types are per mount: `/v1.0.0/pkg/main.Application` and `/pkg/main.Application` are two type entries.
- Values carry their type index (`values.ts`), which `==`, printing, encoding, disposal and snapshots read (definition.md, Values / Dictionaries).
- So a v1 proxy handing a v1 struct to a v2 implementation passes a value tagged with v1's type id into code typed by v2's.
- The checker can't type the assignment, and a runtime write bypasses it.
- Unless unchanged types are unified across mounts (type identity by content, not by mount path), or values are converted at the proxy, `Continue`/`Restart` across mounts is unsound for any signature mentioning a user-declared type.
- This hits proposal 10's base design as well, not only the proxy.

**`ista const` / context state.**

- Snapshot: `contextConstants: [string, value][]` (`format.ts:186`), per instance, so each context holds its own.
- The string is the qualified name: `entry-kinds.ts` `contextConstant.entry` lowers an accessor with `qualifiedNameOf(checker, declaration)`. Codegen emits `contextConstant(<literal name>)` (`codegen/instructions/index.ts:202`).
- Run-time store: `runtime/run/instances/instances.ts:45`, `ContextConstants`; restore at `restore.ts:60`.
- So a per-release variable would be an `ista const` at `/v1.0.0/pkg/...`, one per instance. An upgrade must rewrite it in every instance's snapshot, which is fine since the deploy walks each instance anyway.
- When the newest is renamed to `/v…`, its consts' names change, and the state is orphaned (§2).

## 4. Can a generated proxy frame stay stable across toolchains?

**No, if it is lowered IR.**

- A frame is `(function, parkedAt label, registers)`. Labels and register numbers are lowering and optimizer output:
  - coalescing and compaction renumber registers (`optimizer/transformations/coalescing.ts`, `compaction.ts`);
  - dead code and jumps change labels.
- The proxy would contain at least:
  - the prologue (defaults via `given`);
  - a read of the variable (a `contextConstant` accessor call);
  - the call;
  - the `select` (`_parking(wait)`, `park {dst, stop, waypoint}`, landings, stop landing);
  - disposal of the loser.
- It would also depend on:
  - prelude code: futures' `waiting = {waiters, arrived, disposed, awaited}` "as the prelude keeps it" (`format.ts`);
  - held-read rules (`checker/surface/flow/held-reads.ts`);
  - lifetimes (`copy`/`letGo` placement).
- Any change to these, to the park protocol, or to the Definition version changes the frame.

**It can be stable only as a runtime-owned object** with a fixed persisted shape in the snapshot format (like `endedCall`, or held calls' `Invocation`), versioned by the snapshot format. It must not be an IR entry.

**Params.**

- `mut`/`esc` params are handed over: "a caller passing a variable at its last use hands the value over ... the callee changes it in place" (§6.1 parameter words; definition.md Holders). So the proxy must keep its own holder of each argument to call again, which forces a copy-on-write in the callee.
- `&` params pass a place again, which the first run may have partly written.
- Defaults: through a function value "a function value's call gives every argument by position" (§6.1 Function values). Only an entry-level forward of absent `given` parameters keeps defaults.
- `__caller` is `none` through a function value call (§6.1 The caller). An IR proxy calling through a value changes `__caller`, unless it is entry-level.

## 5. Generics, overloads, methods, witnesses

- **Generics.** A function value is one instance. A generic is named as a value only "with any type arguments it is given" (§5.1), and nothing holds "a generic function" uninstantiated. So the variable must be per instance (per `instanceKey`), which source sugar can't declare; it has to be lowering-level.
  - Folding refuses entries with `rebound`: `folding/classes.ts:81`, "`entry.instructions.some(({ kind }) => kind === 'rebound')`". A rebound-based proxy unfolds every generic boundary.
- **Overloads.** The key position is source order (`entry-keys.ts` `declarationKey`, `${name}/${at}`). Reordering overloads between releases swaps identities. Proposal 10 rule 2 says "parameter types only for an overloaded name", which doesn't match the code.
- **Methods and statics** are declarations keyed as above, so a per-function variable works.
- **Trait witnesses.**
  - A constrained call resolves per instance to a direct call, which gets the proxy if the target has one.
  - A call through `any` goes via the closing dispatch entry, whose targets are the members' functions, and gets the proxy too if dispatch calls the proxy.
  - Witness identity is per instantiation, so the same per-instance issue applies.

## 6. Cross-program in one store or world

- **One Run per instance, one program per Run:** `durable-world.ts` `#run(program, …)` makes `new Run(program.tables, program.code, …)`, with `version: program.hash`.
- **`programOf(run)`** is the resident's or the live run's program (`durable-world.ts:413`). Spawns inherit it (`calls-into.ts:69`, `program: programOf(parent)`).
- **Cross-program calls are refused:**
  - `calls-into.ts:96`, `if (context.program.hash !== calling.program.hash)`, banner: "A live run's call into a context of another program is answered at once with that";
  - `activation.ts:91`, `Refusal('otherProgram', "The instance '…' runs another program.")`.
- **Several programs side by side** means several instances, each pinned. `createRuntime` keeps `byHash: Map<hash, WorldProgram>`, binding a stored Definition per hash (`host/index.ts`). Built modules aren't stored.
- **The host binds externs per program:** "nothing is checked across the programs of a store".
- **The consequence for the proxy idea:** every new release is a new program hash. Each instance must be re-pinned, with its snapshot translated (functions, types, dictionaries, variant indexes, instance references) by key. The proxy removes none of that translation. It only spares the old release's own frames a *layout* mapping, because they are recompiled identically.

## 7. Other blockers and cheaper alternatives

1. **Reuse function slots.** Test builds already have the proxy:
   - `rebound {dst, arguments, landing}` past the prologue, so it takes every parameter, defaults computed;
   - for an async entry it awaits the bound function's future in the entry's own frame (`compiler/lowering/functions/index.ts` `#rebindable`);
   - bindings are persisted in the snapshot as `{id, target: functionId, bound}` (`runtime/run/instances/slots.ts`, `format.ts:190`);
   - it is gated by `rebindsFunctions(purpose)` = tests only (`definition/tables/index.ts:71`).
   - "`Continue` repoints" is then "bind the newest impl to the old entry's slot", with no generated wrapper and no new variable. The missing pieces are the restart race, and enabling `rebound` on boundary entries in program builds (which unfolds them).
2. **The restart signal as a runtime act, not a raced `select`.** `Restart` is already specified as "disposed ... then called again on the future its caller waits on" (proposal 10 rule 5). The runtime can dispose the callee's execution (existing §16 disposal, `Lifetimes.disposingPastPanics`) and re-issue the call through the slot. That costs no extra frame or select per boundary call, and nothing new to keep stable.
3. **Mount the newest at `/v<version>` from its first build,** with `/pkg` as an alias. Keys, type keys, extern keys and const names then never change as a release ages (§2).
4. **Persist keys where indexes are persisted.** Translating a snapshot between programs needs function keys in run tables (or the stored Definition), type table keys (not persisted today), and dictionary member keys (not persisted). Alternatively, give the snapshot a key table: index → key per kind.
5. **Unify unchanged types across mounts** (type identity by content plus declaration key without the mount prefix), or cross-mount calls are type-unsound (§3).
6. **Running old frames on their writer's stored Definition** (the alternative the proposal dropped):
   - It needs one Run to hold several programs (today one per instance), and values crossing frames of two programs re-typed (type ids differ).
   - A JSON crossing, as host starts do (`starts[].function` decodes `Json`, `encode` writes it), is the existing cross-program seam. A `Restart` could start the newest program's start with the arguments' JSON, and the old frame await it as an outside call. That requires boundary signatures to be Encodable.
   - Blocked by "Definitions from each earlier version require its matching runtime" and by built modules not being stored.

## By-product: smells

- **definition.md vs code.** "a runtime finds a function by key" (Names), yet no runtime reader of `functionKeys` exists, and run tables drop keys.
- **Two identities for one declaration.** Functions are keyed by `[module, declared]`, deliberately not by qualified name, because "a static `T.f` of module `M` shares [the qualified name] with a function `f` of module `M.T`" (`entry-keys.ts`). Context constants are persisted by `qualifiedNameOf` (`entry-kinds.ts` contextConstant), the very spelling that comment calls ambiguous. Whether a real collision exists for `ista const` (top-level only) is unverified. It's a double standard either way.
- **Two key systems for a function.** Entry keys (hashed `functionKeys`) and start keys (§17.3 spelling, `runtime/run/start-keys.ts` `startKeyOf`) both say "which function this is", in different spellings. A snapshot translator would want one.
- **Overload identity.** The code keys an overload by source position; proposal 10 says by parameter types. One of them must change.
