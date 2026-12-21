---
description: research for stable persisted references across releases, edits and toolchains — inventory of every index-typed reference reaching snapshots (functions, instances/dictionaries, types, variants, externs, closures), the stable key each could carry, persist-keys-and-resolve vs keys-in-values with measurements, the minimal lowering/Definition/runtime change, and what stays unstable; builds on function-references.md
status: active
last_updated: 2026-12-21
---

# Stable persisted references

Raw findings. Builds on `function-references.md` (read it first; not repeated here). Frames' registers
and park labels are out of scope. Paths are relative to the repo root.

Measurements ran on a scratch program (session scratchpad, not in the repo): a context with a generic
`ista async fn` parked twice (`<Int>`, `<String>`), a struct, an enum, `Array<any(Stringable)>`, two
lambdas, a named function value and a shared cell, run with `ista run --store` and killed while
parked. Definition: 135 functions, 141 types, **286 dictionaries**, 34 constants, 9 modules.
Snapshot: 8,817 bytes.

## 1. Inventory: index-typed references reaching persisted state

Persisted state is only the snapshot (`src/runtime/store.ts`: "A Definition is kept once ... An
instance's snapshot is kept by the instance's name"). Its values use `src/definition/values/on-disk.ts`.
No other on-disk value format exists (`grep values/on-disk`: only the snapshot format and Definition
tables import it).

| Reference (snapshot path) | Schema | Minted | Read back |
|---|---|---|---|
| `objects[execution].function` | `functionId` | `key-order.ts` `orderedByKeys` (functions by key digest); for a folded entry, the **shared** entry (`folding/index.ts`) | `restore.ts` `fittingFrame` → `frameOf(run.tables, …)`; `executions.ts:188` `entry(frame.function)` |
| value `closure.function` | `functionId` | same | `closure-calls.ts` `entries[index]`, `directArities[index]`; `run.ts:224` `ownedParametersOf`; `start-keys.ts:27`; `slots.ts:128` |
| value `closure.dictionary` | `dictionaryId` | `folding/instances.ts` `instancesOf`: dense, **sorted by member key string** (not digest) | codegen `D[n]` / `Instances.ofDictionaries` (`runtime/run/compiled/instances.ts`); dictionaries are not in run tables |
| `instanceReference` (`encoder`, `invocations[].host.encoder`, `transients[].instance`) | `{entry,function}` \| `{instance,dictionary}` (`tables/instance-reference.ts`) | as above | `Instances.of`, `rootInvocation`, `transient-scope.ts:88` |
| `bindings[].target` | `functionId` | test builds only (`rebindsFunctions`) | `slots.ts` |
| value `struct.type`, `variant.type`, `extern.type` | `typeId` | `key-order.ts`: types **sorted by table-key string**; key not persisted (banner: "none of those keys is persisted") | `value-builders.ts:159` `literalOf`; `crossing.ts:21,39`; `holdings.ts:53`; `count-audit.ts:60` |
| value `variant.variant` | `variantIndex` (plain index, `operands.ts:24`) | union/`any`: variants ordered by member table keys (`type-table/index.ts` banner, `any-entries.ts`); declared enum: declaration order | `literalOf`; generated `switch` code |
| `objects[cell].disposing` | `typeId` | lowering of `new Shared` | `disposal.ts:62` `disposeAs` |
| `objects[resource].type` | `typeId` | natives | `restore.ts:194`, `disposal.ts:72` |
| `contextConstants[][0]` | string, `qualifiedNameOf` | `entry-kinds.ts` contextConstant | `restore.ts:60` |
| `definition` | run-tables hash | `keyedTablesOf` | `residents.ts:97`, `instance-calls.ts:52` bind the snapshot to **its own** program |

Not reaching snapshots (checked): `constantId` (codegen inlines constants as `k<i>` locals,
`codegen/emit.ts` banner; the value schema has no constant reference); `moduleId` (run tables only);
extern natives (bound by extern key string, `runExtern.key`; a snapshot names an extern only as a
`closure.function` index); `body` (run tables only); object ids (snapshot-local, already stable).

Sample counts (one snapshot): 82 index references — execution.function 3, closure.function 18,
closure.dictionary 9, struct.type 19, variant.type 12, variant.index 12, cell.disposing 9 — over 37
distinct targets (13 functions, 5 dictionaries, 19 types).

What the references name in the sample (from the stored Definition): most are **prelude internals**,
not user code: `/std/prelude._waitersMade<_, _>.disposed` (fn 80, dict 273),
`_waitersMade<Unit, #/std/prelude.Ista<>>.arrived`, `_caseResolver<…>.decide`, `_caseResolution<_>.cancel`;
types `/std/prelude._Wait`, `_Resolution`, `Resolver`, `_Decision`, `_Decides`, `_ResolverState`,
and 5 nameless structs. Every pending future's `waiting` holds 3–4 prelude closures.

Names are not usable as identity: in the sample 27 of 141 type entries have `name: ''` and 29
`name+arguments` pairs repeat; 9 function names repeat (folded `_`). Confirms `types.ts` banner
"Labels, not identity. An entry is its index".

## 2. Stable names: what exists, what could

### Functions (unfolded entries)

Exists: the spelled entry key (`instances/entry-keys.ts`, `instance-keys.ts`) and its 64-bit digest
`functionKeys` (`definition/keys/function-keys.ts`, `digests.ts` `spellingDigest`). Persisted in the
Definition, **not** in run tables. Yes, a snapshot can carry the digest instead of the index; the
digest is already the ordering key, so index = rank of digest.

Unstable parts of today's spelling, under (b) edits elsewhere:

- **Overloads** by position: `declarationKey` → `${name}/${at}` where `at = overloadsOf(...).indexOf`.
  Inserting or reordering an overload re-keys its siblings.
- **Nodes** (lambdas, local fns, field-loop headers) by **absolute module offset**:
  `entryKeysOf` `node: ${id}@${spanIn(tree, span).start}`. Any edit above it *anywhere in the module*
  (another function, a comment, an import) re-keys every lambda below, and everything nested in it
  (`nestedKey` = `ownerKey#node`).

A durable spelling already exists for exactly these cases: **caller keys**
(`checker/rules/callers/caller-keys.ts`), banner: "A key is never a position: an edit above a
caller, or reformatting it, leaves its key alone ... an overload is told apart by what it takes,
never by its place among its name's ... A nested function is keyed from its parent ... its type,
where no sibling has the same type; else and its code ... else it has no key". Spelled by the same
structural walk as table keys (`qualifiedIdentities`), golden-tested in
`test/golden/caller-keys.test.ts`.

Proposed entry-key spelling (one home, shared by callers and entries):

- declaration: `[module, declared]` (keep; caller keys use the qualified name, which entry-keys.ts
  calls ambiguous — the unified spelling must keep the split) + for an overload, its written
  parameter types (caller-key rule) instead of position;
- nested: parent key + local fn name where named, else caller-key rule (type, then normalized code),
  then — entry keys must be total where caller keys may be absent — ordinal among the still-tied
  siblings;
- field-loop pass headers: parent key + ordinal among the owner's field loops + field name, not offset.

### Instances and dictionaries

- Generic instance key: `instanceKey` = `declKey<typeKey,…>` (`instance-keys.ts`). Stable if its parts are.
- Folding drops members' keys: `functionKeys` keeps only the shared entry's key, which is its
  **least-keyed member's** (`folding/index.ts` banner). So a shared entry's key/index changes when a
  smaller-keyed member joins (e.g. another mount instantiates a std generic), and a frame persisted as
  `execution.function = shared entry` cannot be resolved by function key at all.
- Stable name of an instance = **its member instance key** (entry key + type-argument table keys),
  whether it folded or not. Resolving a member key in the running program gives an
  `InstanceReference`: `{entry f}` if it stands alone now, `{instance d}` if it folded. That covers
  closures (`function`+`dictionary`), `instanceReference` fields and executions (whose function is
  implied by the instance).
- Needed in the Definition and run tables: a digest per dictionary (member key). Dictionaries are
  numbered by member key **string**, functions by key **digest**: two orderings for one kind of key.

### Types

- Exists, unpersisted: the table key (`keys/names.ts` `tableKey`): "canonical, injective over keys,
  and a function of the type alone ... so it is persisted" (the banner says persisted, but
  `key-order.ts` says "none of those keys is persisted" — contradiction; code: not persisted).
- Could: `typeKeys: bigint[]` = `spellingDigest(tableKey)`, types ordered by digest as functions are.
- Stability: qualified names + structure, so stable under (a) and (b) except for renames and changes
  of the type itself; anonymous structs are keyed by their fields (a field change is a new type —
  type-migration's scope).

### Variants

- Not a table reference (`references.ts` `referenceKinds` has no `variantIndex`), so no walk renumbers it.
- Stable name: the variant's **name**, which run tables keep (`runTypeOf` strips only the entry name
  and field annotations; sample: `any{/std/prelude.Stringable<>}` → `['Float','Int','String']`,
  members' table keys). A translation maps `(oldType, index)` → name → `(newType, index)`.
- `any` types gain variants when another mount converts into them (order by table key → indexes
  move). Resolved by name.

### Constants, externs, context constants

- Constants: never persisted (above). Nothing to do.
- Extern natives: bound by extern key (`definition/keys/extern-key.ts`, its own type spelling,
  `/std/prelude.Optional<Int>`), stable; persisted only as a function index → covered by function keys.
- Context constants: persisted by `qualifiedNameOf` string, a separate identity (see smells).

### Closures summarized

`{function, dictionary?}` on disk → one member instance key digest. Lambdas: parent instance key +
durable nested spelling (above).

## 3. Cheapest design

### Options

1. **Keys in runtime values** (closures carry digests, structs carry type digests).
   - Run time: every call through a function value goes `entries[index]` / `directArities[index]`
     (`closure-calls.ts`); a key would add a `Map` lookup per call, on the hottest path. Code literals
     `type: n` become 64-bit values (bigint or 16-char string) in every built struct.
   - Snapshot size: each of the 82 refs grows from ~1–3 digits to an 18-byte hex string: ≈ +1.3 KB on
     8.8 KB (**+~15%**) on **every commit**.
   - Rejected.
2. **Per-snapshot key header** (body keeps writer indexes, header maps used index → digest).
   - Write cost: one extra `referencesIn` walk per commit to collect used ids, and +~0.8 KB (37
     distinct × ~20 B) per snapshot (**~9%**).
   - Self-contained, but pays at every commit for a once-per-upgrade need.
3. **Persist nothing new in snapshots; keep each program's key tables beside it in the store; resolve
   once at restore when the snapshot's program hash ≠ the running one. Recommended.**
   - Write cost: zero. Snapshot format: unchanged.
   - Run time: zero (indexes stay at run time).
   - Restore cost, only on the first restore under a new program: build digest→index maps once per
     program pair (sample: `new Map(functionKeys)` over 135 keys = 0.03 ms; ~560 keys of all kinds
     ≈ 0.1 ms) plus one `renumbered(snapshotBody, snapshot, renumbering)` walk. Measured: renumber walk
     over all 89 values of the sample 0.042 ms vs `snapshotFormat.read` 2.76 ms and `write` 2.16 ms (≈1.5%
     of a read). The next commit writes the new hash, so it happens once per instance per upgrade.
   - Storage: keys per program. Sample: 562 digests ≈ 10.7 KB as JSON hex (≈ 4.5 KB binary),
     once per program, not per instance.

### The machinery mostly exists

`definition/references.ts` `renumbered(schema, value, renumbering)` walks *any* zod schema by its
reference schemas (`functionId`, `typeId`, `dictionaryId`, `instanceReference`, `closure`). The
snapshot format is built from those same schemas (`format.ts` imports `functionId`, `typeId`,
`instanceReference`, `value`), so `renumbered(body, snapshot, {function, type, dictionary, instance})`
renumbers a whole snapshot already. Missing: an export of `body` from `format.ts`, and a variant
renaming (a `renamedWalk` on the on-disk `variant` schema, as `closureNamed` does for closures).

### Where the writer's keys live

- Today a Definition deployed as bytes is stored by hash; **a built module writes nothing**
  (`host/index.ts` banner: "A built module brings its code, so the store keeps nothing of it").
  So a snapshot written by a built module can't be translated by a runtime lacking that module.
- Recommended: run tables carry the key tables (`functionKeys`, `typeKeys`, `dictionaryKeys`), and the
  store keeps every deployed program's run tables by hash (both deploy paths). The run tables are
  already the program's identity (their hash is `snapshot.definition`); old run tables also give the
  frames researcher the old frame layouts. Cost to the embedded tables: sample run-tables JSON
  60.7 KB → ~71 KB (+~18% uncompressed; digests don't compress). If a browser bundle can't afford it,
  put the keys in a sibling table hashed into the identity and loaded only by restore.

## 4. Minimal change set

Lowering:

- `src/compiler/lowering/tables/instances/entry-keys.ts`: overloads by written parameter types,
  nodes by parent + name/type/code/ordinal (shared with `checker/rules/callers/caller-keys.ts`, one
  home for the durable spelling); delete the `node` offset spelling (`spanIn(tree, span).start`) and
  `overloadsOf(...).indexOf`.
- `src/compiler/lowering/tables/instances/instance-keys.ts` `nestedKey`/`ownerKey`: pass headers by
  ordinal + field, not offset.
- `src/compiler/lowering/tables/keys/key-order.ts` `orderedByKeys`: also digest type keys
  (`spellingDigest(tableKey)`), order types by digest (one rule with functions), emit `typeKeys`;
  run `refuseSharedNumbers` per kind.
- `src/compiler/lowering/tables/folding/instances.ts` `instancesOf`: number dictionaries by member-key
  digest and return the digests (`dictionaryKeys`); `folding/index.ts` passes them on.

Definition:

- `src/definition/tables/index.ts` `tables`: add `typeKeys`, `dictionaryKeys` beside `functionKeys`
  (or one `keys` object per kind); `src/definition/validation` `keyIssues` checks all three
  ascending/unique. Bump the Definition version. `docs/arch/definition.md` "Names" (types' keys now
  persisted; "a runtime finds a function by key" becomes true).
- `src/definition/keys/function-keys.ts` → a kind-neutral `keyNumberOf` (types and dictionaries use it).
- `src/definition/tables/run-tables.ts`: carry the three key arrays; bump `runTablesVersion`.
- `src/definition/references.ts`: a variant renaming (`variant` value schema, type-relative).

Runtime:

- `src/runtime/store.ts` + `src/runtime/host/index.ts` `deploy`: store run tables by hash for a
  built module too (one rule for both deploy paths).
- New `src/runtime/host/instances/snapshot/translate.ts`: `translated(snapshot, from: RunTables, to:
  RunTables)` = digest→index maps (memoized per tables pair) + `renumbered(body, …)`; refuses a key the
  running program lacks (`snapshotMismatch`, naming the key's old entry name from the old tables'
  traces where available).
- `src/runtime/host/instances/snapshot/format.ts`: export `body`. No version bump (shape unchanged).
- Hook: `residents.ts:97` / `instance-calls.ts:52` bind the *target* program and translate when
  `snapshot.definition` differs (the policy of when that is allowed — `calls-into.ts:96`,
  `activation.ts:91` refusals — belongs to the upgrade design).

Codegen: none. Run-time paths (`closure-calls.ts`, `executions.ts`, value builders): none.

Deletable / simplifiable as a result:

- The offset and overload-position spellings in `entry-keys.ts`; the duplicated durable spelling
  between caller keys and entry keys becomes one.
- Optionally, the on-disk closure's `function` + `dictionary` pair (held to agree by validation,
  `on-disk.ts` comment) → one instance; and `instance-reference.ts` `instanceKey` (`f3`/`d5` map key)
  could use the digest.
- `start-keys.ts` `keysByTarget` could key by instance digest.

## 5. What remains unstable after the change

- **Renames and moves** (declaration, module, type, variant): the key is the name. Needs an explicit
  rename map in the upgrade (old spelled key → new), which needs the spelled keys of both builds:
  available only while compiling (the Definition persists digests only).
- **Mount path of the newest release** (`/pkg` → `/v<ver>/pkg`): re-keys all of it, std instances
  over its types included (function-references.md §2). Mount at `/v<ver>` from day one, or a prefix map.
- **Overloads whose parameter types change**: a new key (arguably a new function).
- **Lambdas**: best effort, as caller keys state — adding a same-type sibling, or editing one of
  same-type siblings, re-keys it and what it holds; the ordinal fallback shifts when a tied sibling is
  inserted before it.
- **Prelude/std internals persisted in user snapshots**: every pending future's `waiting` holds
  closures of `_waitersMade…`, `_caseResolver…`, types `_Wait`, `_Resolution`, `Resolver`,
  nameless structs. Any toolchain change renaming, re-typing or restructuring them orphans every
  persisted wait: (c) is not reached by keys alone. Needs those shapes frozen as a versioned
  contract, or made runtime-owned objects in the snapshot format (as `endedCall` is).
- **Synthesized entry spellings** (`A as B` conversions, `=` defaults, `annotation`, `constant`/
  `contextConstant` prefixes, wrapping, `any` dispatch entries) are toolchain conventions; they must be
  frozen and golden-tested like caller keys, or (c) breaks silently.
- **Folding**: member keys are stable, but which entry a member shares, and that entry's code, change
  as std generics gain instances from another mount; a persisted frame of a shared entry may need a
  layout mapping (frames researcher's scope). Same for async `any` dispatch entries (trait-objects.ts:
  "async when the function gives a future ... awaiting the call it makes"), which are rewritten as
  variants grow — they can be parked frames.
- **Type changes** (fields added, generic arguments changed) are new keys: type-migration's scope.
- **Digest collisions**: refused at build (`refuseSharedNumbers`); adding code could in theory fail a
  build (2⁻⁶⁴ scale).
- **Context constants** stay on `qualifiedNameOf` until moved onto entry keys.

## By-products: duplication and design smells

- **Five identities for "which function/declaration"**: entry keys (positional overloads, offset
  nodes), caller keys (durable: by types, parent+type+code), extern/start keys (`extern-key.ts`, own
  type spelling, also `runtime.keyOf`), context-constant qualified names, and type table keys. Entry
  and caller keys answer the same question with opposite stability rules — the clearest double standard.
- **Four orderings**: functions by key digest, types by table-key string, dictionaries by member-key
  string (`instancesOf`), constants by persisted text.
- **Two `instanceKey`s**: `definition/tables/instance-reference.ts` (`f3`/`d5`, a map key over
  indexes) and `compiler/lowering/tables/instances/instance-keys.ts` (the durable spelled key). One
  name, two meanings.
- **`names.ts` banner says table keys are "persisted"; `key-order.ts` says "none of those keys is
  persisted"** — code agrees with the latter.
- **definition.md "a runtime finds a function by key"**: still no runtime reader (function-references.md).
- **Two deploy standards**: a Definition is stored, a built module stores nothing, so snapshots of a
  built module are unreadable without the module.
- **On-disk closure carries `function` and `dictionary`**, which validation holds to agree: two
  fields for one meaning on disk.

## Not found

- Any runtime reader of `functionKeys`, or any key→index map at restore.
- Any persisted type key or dictionary key.
- Any snapshot path holding a `constantId` or `moduleId`.
- Any variant renumbering in `references.ts`.
- A snapshot-size or restore-time measurement script in the repo (`scripts/profile/` measures the
  compiler; `*.bench.ts` cover formatter, parser, live code). Numbers above are ad hoc.
