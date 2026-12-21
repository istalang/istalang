---
description: research for proposal 10's value half — how structs (plain and shared), enums, unions, `any`, tuples, closures' captures, arrays and maps are laid out at run time and in a snapshot, which declaration edits change a persisted value's shape, candidate by-meaning designs with measured size and restore cost, the recommended shape table plus load-time relocation, and what stays unstable; with code evidence
status: active
last_updated: 2026-12-21
---

# Stable values across releases

Raw findings. Paths are relative to the repo root. Builds on `type-migration.md` (conversions between
declarations, identity cells, `Convertible`) and `function-references.md` (function/type indexes,
keys not persisted); neither is repeated here.

## 1. Today's representation

### In memory (one layout, every backend)

`src/definition/values/values.ts`:

- `StructOf { kind: 'struct', type: number, fields: Child[] }`
- `VariantOf { kind: 'variant', type: number, variant: number, fields: Child[] }`
- `TupleOf { elements }`, `ArrayOf { elements }`, `MapOf { entries }` (language's, `foundation/language/values/`)
- `ClosureOf { function, captures: Child[], dictionary? }`
- `ExternValue { type, payload }`, `HandleValue { object }`
- primitives: `null` (Unit), boolean, string, bigint (`Int`), number (`Float`).

Builders (`values/builders.ts`) are "the one home of each composite's layout". Compiled code reads
positions baked into the instruction:

- `codegen/instructions/index.ts:189`: `field` → `src.fields[<operand>]` (the operand may be a dictionary slot in a shared entry);
- `:190`: `variantField` → `src.fields[i]`;
- `switch` dispatches on `.variant`.

**Order of positions** (`docs/arch/definition.md` "Values", row 158, and the lowering table, rows 240–261):

| Kind | Position by | Evidence |
| --- | --- | --- |
| struct (nominal, anonymous, shared's inner struct) | **field name order** (JSON key sort, §5.2 "Field order") | definition.md:158, :240–241; measured: `Order` → `['customer','id','lines','note','status']` |
| enum variant index | **declaration order** | definition.md:261; measured `Status` → `Pending, Shipped, Cancelled` |
| a variant's fields | **declaration order** | definition.md:158; measured `Shipped` → `['carrier','at']` |
| union `A \| B`, `T?` | an `enum` entry per union, one variant per member, **ordered and named by the member's table key**; member with values holds field `value`; literal/None member holds nothing | definition.md:244; measured `String?` → `|<None,String>`, variants `None`, `String{value}` |
| `any A & B` | an `enum` entry, one variant per type *converted into it anywhere in the program*, ordered/named by table key, field `value` | definition.md:248 |
| tuple | element position (structural, position is its meaning) | — |
| closure captures | **order of first use in the body** | `checker/contexts/body/function-frames.ts:88` "in the order first used"; `lowering/functions/frames.ts` `nestedFrame` |
| shared struct | a `cell` object (by id) whose `value` is the struct; the handle is `{kind:'handle'}` | `tables/types.ts` `shared`; snapshot `cell.disposing: typeId` |
| array, map | untyped containers; map entries in runtime order | on-disk.ts `map` |

Type ids: every type entry's index is its place in table-key order (`lowering/tables/keys/key-order.ts`
banner: "Types by their table keys … none of those keys is persisted"). So the `type` of every
struct/variant/extern/resource renumbers whenever *any* type is added to the program.

### On disk (snapshot, `runtime/host/instances/snapshot/format.ts`, version 11)

- Values go through `definition/values/on-disk.ts` `value`: the same shapes, JSON, a float tagged
  `{kind:'float'}`. No names anywhere: `struct {type, fields[]}`, `variant {type, variant, fields[]}`,
  `closure {function, captures[], dictionary?}`.
- Objects by id: `cell {value, valueCounted, counted, disposing?: typeId}`, `future`, `execution`,
  `resource {type: typeId, payload}`, `node` (a shared composite, by id). Format banner: "a snapshot
  names no object's type"; cells and nodes carry none, only the values inside them that are
  structs/variants/externs carry a type id.
- `contextConstants: [string, value][]` is the one place keyed by a name (qualified name).
- Writer and restore are type-agnostic for values: `write.ts`/`restore.ts` read no type table
  (grep: only `resource.type` passes through, write.ts:281, restore.ts:194).

Sample (measured, the program in §3): an `Order` in the snapshot:

```json
{"fields":["c…",0,{"elements":[{"fields":[{"kind":"float","value":2.5},1,"s"],"kind":"struct","type":0},…],"kind":"array"},
  {"fields":[],"kind":"variant","type":127,"variant":0},{"fields":[],"kind":"variant","type":2,"variant":0}],
 "kind":"struct","type":1}
```

Std-internal values are persisted the same way: a pending future's `waiting` holds prelude closures
(`function: 52, dictionary: 255`), and cells hold prelude structs `type: 97/103/105/107` with
positional fields. **A toolchain upgrade that edits a prelude struct changes persisted shapes too**;
std is not per-release (`/std/...` is one mount).

### What decoding needs of the writer's Definition

Everything that gives a number its meaning:

1. type id → which declaration and instantiation (table key: not persisted anywhere, not even in the
   Definition, which keeps only `name` + `arguments`, non-injective per definition.md "Types and
   locations": `Box<fn(&Int)->Int>` and `Box<fn(Int)->Int>` share both);
2. field position → field name: in the writer's type table (`types[t].fields[i].name`), which run
   tables keep (`tables/types.ts` `runType` drops only annotations and the entry name);
3. variant index → variant name: likewise in the type table;
4. closure `function` / `dictionary` → entry key / instance (function-references.md);
5. capture position → captured variable: **not persisted anywhere** (`functions.ts` `captures: z.int()`, a count);
6. `cell.disposing`, `resource.type`, `extern.type` → type ids.

The store keeps a Definition by hash only for Definition deploys; a built module's deploy writes
nothing (`runtime/host/index.ts` banner: "A built module brings its code, so the store keeps nothing
of it"). Restore refuses an unknown hash (`unknownDefinition`, host/index.ts:50). So today an old
snapshot is decodable only with its exact program.

## 2. Which declaration edits change a persisted value's shape

| Edit | Struct | Enum | Union / `T?` | `any` | Closure |
| --- | --- | --- | --- | --- | --- |
| add | shifts every later-named field | shifts every later variant | member shifts later members' indexes | **any program change** that converts a new type into it shifts indexes | capture added → positions shift |
| remove | shifts | shifts | shifts | same | shifts |
| rename | shifts (name order); a rename keeping the sort place is **silent**: old value read as the new name | variant rename: index kept, **silent**; variant field rename: **silent** | member type rename = new key = new place | same | — (unnamed) |
| reorder | **no change** (name order) | variant reorder shifts; variant-field reorder shifts | no change (key order) | no change | first use reordered in the body shifts |
| retype | same position, old content: **silent misread** unless the representation trips a crash | same | member set changes | — | `let`→`const` capture changes cell handle ↔ copy |
| type parameter added/removed | every instantiation's entry and key change | same | — | — | — |
| unrelated edit elsewhere | type ids renumber | type ids renumber | type ids renumber | variants may grow | function/dictionary ids renumber; a lambda's key is `module@offset`, so **any edit above it** renames it |

Notes:

- The silent cases are the dangerous ones: nothing in a value tells a reader that the name at a
  position changed.
- Name order for struct fields makes reorder free but makes *add* shift fields alphabetically after
  it, so most additions move something.
- **Double standard:** struct fields are in name order, variant fields in declaration order
  (definition.md:158). A variant is a struct of its fields with a tag; the positional constructor
  binds by declaration order (§5.3) but the layout needn't follow it. Unifying on name order makes
  variant-field reorders free like struct ones.

## 3. Candidate designs, measured

Measured with a script outside the repo (`programRunning` + `testRuntime`, `node --import
scripts/ista-text-hook.ts`): an instance holding `Array<Order>` of N orders, each with an enum
`Status`, a `String?` and two `Line` structs, parked on a timer. Today's snapshot read
(`snapshotFormat.read`) and write timed in-process.

| N | form | bytes | gzip |
| --- | --- | --- | --- |
| 1000 | positional (today) | 340,125 | 6,286 |
| 1000 | names inline (fields as objects, variants by name, type by key) | 528,073 (+55%) | 7,578 |
| 1000 | positional + per-snapshot shape table of the 13 types used | 341,470 (+0.4%) | 6,801 |
| 10 | positional (today) | 6,609 | 1,061 |
| 10 | names inline | 8,767 (+33%) | 1,287 |
| 10 | positional + per-snapshot shape table | 7,954 (+20%) | 1,484 |

The shape table is 1,335 bytes, mostly prelude internals (future waiting, cells). Timings, N=1000:
read 98 ms, write 53 ms; a JS relocation pass over every value (rebuilding every struct with
permuted fields and renumbered types, the worst case) 0.8 ms. Relocation cost is noise against
decoding.

### A. By name in the runtime too

Structs as `{name: value}` objects, variants by name string. Codegen's `.fields[i]`, folding's `field`
slots, field loops, `==`, map keys, printing and natives all change. Buys nothing a load-time
mapping doesn't: a running program only ever sees its own layout. **Reject.**

### B. By name in the snapshot only, inline

Writer maps positions → names, reader maps back. +33–55% bytes and proportional write/read time at
**every commit**, to serve a rare upgrade. Still needs type keys (bigger still) and still can't name
captures. **Reject.** (Proposal 10's own "Frames persisted by meaning: larger snapshots, paid at every
commit" applies to values too.)

### C. Positional values + a shape table (recommended)

Values stay positional. What gives positions meaning is written once:

- **per program hash in the store** (recommended): zero bytes per commit; one record per deploy.
- or per snapshot: +1.3 KB each (+20% on small instances), self-contained. Not worth it: the
  snapshot already names its program by hash.

Content, per type entry index (the type half of proposal 10's layout file):

```
{ key: '#/pkg/orders.Order<>', kind: 'struct',
  fields: [{name: 'customer', type: '<key>'}, …] }            // in layout order
{ key: '#/pkg/orders.Status<>', kind: 'enum',
  variants: [{name: 'Shipped', fields: [{name, type}…], literal?}] }
{ key, kind: 'shared', value: '<struct key>' } | { key, kind: 'extern', role? }
```

Plus, for closures, per function entry: its key (other researcher) and **capture names and types**.
Every type is spelled by its table key, never an index, so the table is self-describing across
programs and keeps field *types*, which lets a reader pick a conversion statically per pair of
shapes instead of inspecting each value.

Costs:

- Lowering must persist the table key per type entry (it computes it, `tables/keys/names.ts`, then
  drops it, `key-order.ts`). Either a `key` on each `typeDefinition` (the `name` label then derives
  from it) or a separate persisted list; run tables would need it too, so built-module deploys can
  write the table.
- A small versioned format (`istalang-shapes`, via `defineFormat`) the runtime must read forever, far
  smaller a promise than "read every Definition format ever written" (proposal 10's reason to drop
  storing Definitions).
- A store record per hash (`writeShapes`/`readShapes`, like `writeDefinition`), written at deploy for
  both deploy kinds.

### D. §17.4 JSON codecs as the persisted form

Can't hold what a snapshot holds: handles, closures, futures, `Never`, unions other than `T?` and
literal unions, `any`, maps with non-`Stringable` keys are not `Encodable` (§17.4, "A type that isn't
`Encodable` … can't cross"). It would run compiled ista code at every commit and lose node sharing
and cell identity. Proposal 31's "A value of a changed data type converts through codecs: the older
type's `toJson`, then the newer type's `fromJson`" (31:83) inherits all of these at upgrade time.
**Reject** as a form; keep only its decoder *rules* (missing field → initializer, else `none`, else
fail; unknown field ignored), which type-migration.md already proposes as derived-conversion rules.

### E. Locked positions (protobuf field numbers)

A committed lockfile gives each field and variant a permanent slot; removed ones leave holes, new ones
append. Old values read with no mapping, but the runtime layout is then dictated by history (against
"contracts carry semantics, never premature layout"), holes cost every value forever, type ids still
renumber, and retypes still need conversions. **Reject**; C does the same mapping once per pair at
load.

## 4. Recommended design: shapes by key, relocated at load

Two layers, kept apart:

1. **Relocation** (mechanical, runtime, no user code): read an old program's value into the running
   program's layout *for the same type key*.
2. **Migration** (semantic, compiled): convert between two declarations, `Convertible<Old>` declared
   or derived (type-migration.md §4, §6).

### Reading an older value

When a snapshot's `definition` hash isn't the running one (`restore.ts` entry):

1. Read both shape tables (old by the snapshot's hash from the store, new derived from the running
   program, memoized by hash).
2. Build a **plan per old type index**, memoized: the new entry with the same key (after the mount
   prefix normalization function-references.md §7.3 asks for), and per new field its old position (by
   name), per old variant its new index (by name; a union's or `any`'s variant name *is* the member
   key already, definition.md:244, :248). Equal shapes give a renumber-only plan.
3. **Walk every value once** (registers, objects, nodes, constants), rebuilding through
   `values/replacing.ts` `replacingParts` (own stack, so deep values are safe) and building through
   `values/declared-values.ts` (`inDeclaredOrder`: "a struct's fields and an enum's variants by name,
   never by position"). Objects keep their ids, so sharing, cells and shared structs keep identity
   for free: this is the in-place-at-load rewrite type-migration.md §2c needs, without new machinery.
4. Where a key matches but the shapes differ (the declaration at that path changed), relocation
   applies only total, code-free rules:
   - field present in both, same type key: recurse;
   - field removed: released (disposed if it reaches a disposable; warn at check time);
   - field added: its default by calling the struct's fields entry with the field `omitted`
     (definition.md:258, the entry a partial literal and the derived decoder already call), else
     `none` when its type admits it, else refuse;
   - field or variant whose type key differs: a conversion of parts (§8.1, `conversion-parts.ts`:
     member into union, `T` into `T?`, struct by fields), else a declared `Convertible<Old>`, else
     refuse;
   - variant removed: refuse (a value may hold it).
   Every rule is decided from the two shape tables alone, so `ista upgrade check` proves totality per
   type pair without reading instances, except `any` (below).
5. Values whose old key has no new counterpart (renamed type, changed type arguments) are refused
   unless a migration names the old type; the old type then exists in the new program as a mount
   (proposal 10) or, cheaper, as a **type-only mount synthesized from the old shape table** (a struct
   or enum declaration with no functions), which is enough to type a `fn Order.from(o: OldOrder)`.

Restore time: one extra walk, measured < 1% of decoding; zero for a snapshot of the running program.

### Minimal changes

1. Persist type table keys (Definition `types[].key`, carried into run tables).
2. `istalang-shapes` format derived from run tables (`shapesOf`, memoized), plus capture names in
   function entries.
3. Store record per program hash, written at every deploy.
4. `relocated(snapshot, oldShapes, newShapes)` beside `restore.ts`, one walk, plans memoized per old
   type. The typed load-time walk type-migration.md asks to keep "once, beside restore" is this one.
5. Optional, removes a double standard: variant fields in name order like struct fields.

### What can be deleted or not built

- Proposal 10's per-release layout file loses its type half (the shape table replaces it, keyed by
  the hash a snapshot already names, so it also covers a recompile by another toolchain, which a
  per-release file can't distinguish).
- `unknownDefinition` for an older program of the same deploy line becomes a relocation, not a
  refusal.
- Proposal 31's codec round-trip for changed types (§3 D).
- Any per-feature "read old value" code: one relocation walk serves releases, toolchain upgrades
  (prelude struct changes) and type renumbering alike.

## 5. What stays unstable even then

- **Renames** (type, field, variant): indistinguishable from remove + add by shape. Needs a declared
  migration, or a small spec addition naming the old name on the new declaration. A rename keeping
  sort position is no longer silent once relocation is by name: it is a remove + add, refused or
  defaulted visibly.
- **Changed generic arguments or parameters:** `Box<Int>` → `Box<Int, String>` is another key;
  relocation can't pair them. A declaration-level pairing (key without arguments, arguments by
  parameter name) is possible but is a migration rule, not relocation.
- **`any` variant sets:** by-name relocation works for every member still in the program; a member
  type removed or renamed is refused, and whether any value holds it is known only from instances,
  so static checking must assume it may.
- **Captures of lambdas:** a lambda's key is `module@offset` (entry-keys.ts), so edits above it rename
  it; captures are by first use. Relocating a closure needs a stable function identity (other
  researcher) plus capture names; even then a changed body means a changed function, so a closure of
  a changed lambda can only be refused or its holder restarted.
- **Non-injective type names:** `name` + `arguments` merge `Box<fn(&Int)->Int>` and
  `Box<fn(Int)->Int>`; only the table key separates them, which is why it must be persisted.
- **Mount prefixes in keys:** the newest release at `/pkg` renamed to `/v<ver>/pkg` changes every key
  (function-references.md §2), so relocation needs the prefix normalized or the newest mounted at
  `/v<ver>` from its first build.
- **Extern payloads and resources:** `payload` is host JSON; a host type's change is the host's to
  read.
- **Prelude-internal values** (futures' waiting closures, internal cells): relocate by key like any
  type, but a toolchain change to the waiting protocol itself is a frame change, not a value one.

## By-products: duplication and smells

- **Double standard in field order:** struct fields by name, variant fields by declaration
  (definition.md:158). One rule (name order) for both.
- **Stale doc comments:** `builders.ts` `structValue` says "holding `fields` in its declared order"
  and `on-disk.ts` `struct` says "`fields` follow the declaration order of its type"; both are name
  order. `declared-values.ts` `inDeclaredOrder` means "type-table order", which for a struct is name
  order.
- **Type identity not persisted while two labels are:** `name` + `arguments` on each type entry,
  documented as non-identifying, while the injective table key is computed and dropped. Persisting
  the key and deriving the label from it removes one of two descriptions.
- **Proposal 31 vs type-migration.md:** 31 converts changed types through codecs; type-migration.md
  recommends derived structural conversion. Two mechanisms for one problem; the shape table plus
  relocation and `Convertible` serves both proposals.
- **Proposal 10 layout file vs snapshot identity:** the layout file is per release; a snapshot names
  a program hash. Keyed by release, it can't tell two toolchains' builds of one release apart, which
  is exactly when positions move.
- Captures are the only composite whose parts have no name anywhere after checking (a count in
  `functions.ts`).

## Not found

- Any persisted type table key, field name or variant name in a snapshot or store record.
- Any code reading a snapshot of another program (restore maps nothing; unknown hash is refused).
- Capture names in any table.
- Any per-type version or shape hash.
