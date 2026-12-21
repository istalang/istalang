---
description: research for redesigning proposal 10 — how values of a type that changed between releases would be converted in today's implementation, where conversion must happen (call edges, results, persisted cells, old frames), identity and ownership, nested and generic derivation, chains, and whether `@OnMigrate` should reduce to `Convertible`; with evidence, gaps and blockers; read before designing type migration for releases
owner: tech-lead
status: active
applies_to: istalang
last_updated: 2026-12-21
tags: [research, upgrade, releases, types, persistence, migration]
---

# Type migration across releases: findings

Question: with releases mounted at `/v<version>/…` in one build (proposal 10), and a changed struct
migrated by a newest-release declaration such as

```ista
import Order as OldOrder from '/v0.2.0/pkg/orders'
@OnMigrate{from: [OldOrder], do: migrateOrder}
struct Order: ...
fn migrateOrder(o: OldOrder) -> Order: ...
```

how would values convert today, where, and what breaks.

Short answer: today nothing converts between two declarations. Every mount is a distinct copy with
distinct types, so proposal 10's "unchanged types are equal" doesn't hold yet. The structural
machinery a migration needs already exists twice, as the conversion of parts (§8.1) and as derived
codecs (§17.4). The construct a migration should reduce to also exists: `Convertible<From>` /
`T.from` (§8.4). The hard part is identity-bearing cells (shared structs, `Shared`, `Slot`,
`Inbox`, context constants) that old and new frames both reach.

---

## 1. Type identity across mounts

### Today: two types, everywhere

- **Spec §13.2, *Identity*** (`docs/spec/13-modules-and-packages/02-packages.md:65-71`): "A module's
  one name is its canonical path as the root package sees it". "**One copy per canonical path.** Two
  paths with no symlink between them are two copies, with distinct types, even at one commit. A
  mismatch between them is an ordinary type error".
- **Loader** (`src/project/file-loader.ts`, banner): "A module's id is its canonical path … a file
  in a folder two copies share … loads once for each, as each copy's own module."
- **Checker**: a nominal type is keyed by its entity's object identity
  (`src/compiler/checker/types/identity/type-keys/structure.ts:5`: "A nominal type or a type
  parameter is itself by an object's identity: an entity"). The two `.ista` files at `/v0.2.0/pkg/x`
  and `/pkg/x` give two entities, so two types. The banner of
  `src/compiler/checker/types/identity/type-keys/index.ts` says "the one definition of type
  identity: two types are the same type exactly when their keys are equal".
- **Definition**: a type's table key spells each identity "by its qualified name in place of a
  number" (`docs/arch/definition.md` "Types and locations"; `src/compiler/lowering/tables/keys/names.ts`),
  qualified by the module's canonical name. So the keys are `#/v0.2.0/pkg/x.T<>` and `#/pkg/x.T<>`,
  two type entries and two indexes. Function keys likewise ("a declaration by its module's canonical
  name", definition.md "Names").
- **Values**: a struct or variant value carries its type index (`src/definition/values/values.ts`,
  `StructOf.type`, `VariantOf.type`). `==` ignores it: "A head never compares a value's type: two
  values compared are of one static type" (`src/definition/values/equality.ts`, banner). A union's
  or `any` type's value is a variant of its enum, ordered by member table keys, so an old-mount `T`
  and a new-mount `T` are **different variants** of one union or `any` enum.
- **Snapshot** (`src/runtime/host/instances/snapshot/format.ts`, banner): "a snapshot names no
  object's type". Cells, nodes and futures carry no type. Only `resource` objects and a cell's
  `disposing` carry a `typeId`.

**Consequence for proposal 10.** Its *Why* says "Nothing converts between shapes. An unchanged
function has equal types, so its values only change offsets", and rule 6 asks for "type definitions
equal". Under §13.2 those are still two types. Rule 6 would introduce a second notion of type
equality (declarations compared by text) beside the checker's key equality, which is a double
standard. As written, every `Continue` frame's call into the newest release passes a
`/v1.0.0/…T` where `/pkg/…T` is expected, a type error, even when nothing changed. Not found: any
spec or code rule that makes two mounts of an identical declaration one type.

### What unifying by a mount-relative key would take (options)

- **A. Module-level sharing by symlink (reuses §13.2).** `Source.Symlink` "makes a path the same
  copy as another, so their types pass between the packages that import them, and it takes its
  target's identity" (§13.2 *Resolution*). A release module whose every declaration has an equal
  version (proposal 10 rule 2's hash, transitive) would be resolved as a symlink to the newest's
  module, so the release adds no copy of it. Then the checker, table keys, function keys and snapshot
  type indexes are one, with nothing new in the checker or Definition. Unchanged functions in such a
  module need no re-tagging either, since their entries are one. This is the cheapest correct
  unification. It covers only whole unchanged modules.
- **B. Declaration-level unification** (bind an unchanged declaration in `/v0.2.0/pkg/x` to the
  newest's entity). This one breaks:
  - **ADL and witnesses** (§13.1, §8.2 coherence): functions are found beside a type, in its home
    module. With one entity, the old module's own `fn total(self: T)` and the newest's `total` both
    apply: an overload ambiguity at every old call. Alternatively the old module's become orphan
    witnesses.
  - **"Inline code runs at its caller's release"** (proposal 10 rule 5) fails for methods and
    witnesses found through the type: old code would get the newest `toString`/`dispose`.
  - It works only if a type's version includes its home module's functions over it (witnesses,
    `dispose`). Then "unchanged type" implies identical witnesses, and the newest's may serve old
    code. That widens what counts as "changed".
- **C. No unification.** Derive an identity-layout conversion for every same-named declaration pair
  whose declaration is unchanged. `changesLayout` already skips rebuilding when the layout stays
  (`src/compiler/lowering/functions/fits/layout-changes.ts`), and `==` ignores the type index. It
  still differs inside unions and `any` enums (variant per type), and every call edge needs a fit.
  This is simplest semantically and costs some code everywhere.

Recommendation: A for unchanged modules, plus C, as derived conversions, for declarations of changed
modules. Avoid B.

---

## 2. Where conversion must happen

Below, "with A" means unchanged modules are one copy, so only types of changed modules differ.

### 2a. Arguments into a redirected newest implementation (old → new)

- Direction matches `@OnMigrate` / `T.from`. Possible: convert at the call edge, in the proxy (the
  `Continue` frame's boundary call resolved in the newest mount).
- Existing machinery: a call's arguments are fitted by `fittedValue` / `fittedIn`
  (`src/compiler/lowering/functions/fits/index.ts`); a conversion of parts is one entry per pair of
  types (`ConversionEntry`, `src/compiler/lowering/tables/instances/index.ts`), standing in the
  prelude, "named by both types' table keys" (definition.md "Names"). A migration is one more leaf
  that entry can call.
- Proposal 10 rule 6 today refuses any changed callee signature under `Continue`. It can relax for
  parameters with a migration, and must keep refusing for results (2b).
- **Contravariant parts flip direction.** A parameter of function type `fn(Order) -> R` given an old
  closure `fn(OldOrder) -> R` needs Order → OldOrder. `conversion-parts.ts` already pairs "what the
  other takes into what it takes", and `wrapping.ts` wraps the closure. So derivation asks for the
  reverse there automatically, and refuses when none exists.

### 2b. Results back to an old caller (new → old)

- `@OnMigrate` / `from` gives old → new only. An old `Continue` frame awaiting the newest `f` whose
  result type changed needs new → old. Not available.
- Options:
  1. **Refuse statically** (proposal 10 rule 6 today): the frame must be `DeepContinue` or `Restart`.
     This is simplest and consistent.
  2. A reverse migration, a `Convertible<Order>` for `OldOrder` declared in the newest. It is lossy
     in general, and invites half-correct downgrades.
  3. Resolve that one call in the caller's own release. That is a per-call `DeepContinue`, a second
     way to express an existing policy (double standard).
- Recommended: 1, with 2 accepted only when declared, through the same `Convertible` lookup. No new
  construct is needed, since the reverse is just another `from` overload on the old type's
  counterpart. That one can't be declared, though: `OldOrder`'s home is the old mount, which source
  doesn't edit. So 2 needs a newest-side spelling such as `fn OldOrder.from(o: Order)`, which breaks
  witness coherence (found beside the type or the trait, §8.2). **So in practice: refuse.**
- Futures already convert results: a widened function's future goes through `_converted`
  (`partConversionFunctions.futureValue`, `src/foundation/language/well-known/implicit-calls.ts:54-58`;
  `convertedFuture` in `fits/parts.ts`). An old callee's `Future<OldOrder>` awaited by a newer frame
  (old → new) can reuse it.
- With proposal 10's versions ("the signatures of the functions it calls" are part of a caller's
  version), a moved (unchanged) caller always sees an unchanged callee signature. So new → old arises
  only at `Continue` boundary calls, which rule 6 handles.

### 2c. Values held in persisted variables, slots, shared structs, inboxes

Split by identity:

- **Values without identity** (structs, arrays, maps, tuples, unions, `Frozen`, closures,
  constants): convert by copy. Old holders keep the old value, new holders get a converted one. §14's
  "Sharing survives a commit" concerns counted holders of *one* value. A COW `node` reached at two
  types splits into two values of two types, which is invisible except in cost.
  - Context constants (`ista const`, §7.1 *Context constants*; snapshot `contextConstants`) of a
    value type: keep the old one for old frames, and a converted one for the newest. They are
    immutable, so both may exist.
- **Identity-bearing cells**: a shared struct (§5.4 "Copying a shared struct copies the handle, not
  the cell, and `==` compares handles by identity"), `Shared<T>`, `Slot<T>`, `Inbox<T>`, a context
  constant holding one (§7.1 "a slot, an inbox, a `Shared<T>`"), by-reference captures and transient
  cells.
  - Converting to a new object splits identity: two holders of one handle would see two cells. That
    breaks §5.4 and §14.
  - The only identity-keeping rule is **in place**: at load, the cell keeps its object id, and its
    content is migrated and written back. The snapshot already keeps objects by id ("Objects by id",
    `format.ts`), and restore rebuilds sharing through ids, so a memo by object id gives
    one migration per cell.
  - But such handles are invariant (§5.4 "invariant in every type parameter"; `Slot`, `Inbox`
    likewise). Once migrated in place, any frame still on an old release that reaches the cell reads
    a new-typed value through old-typed code. **Rule: refuse statically** when a changed type sits
    under an invariant handle reachable from a function whose frames may stay old (`Continue`,
    `DeepContinue`). The policy must then be `Restart`, which disposes those frames. This is
    proposal 10's "Shared handles and context slots whose type changed" (*Left for later*, decision
    9), and it is the true blocker.
  - **Shared struct whose own declaration changed.** A user `from` can't keep identity, since it
    builds with `new`, a new cell. The clean form converts the fields value: `*x` "the whole value,
    the anonymous struct of the fields" (§5.4). The runtime writes the result into the same cell and
    retargets the cell's `disposing` type (format.ts `cell.disposing`) to the new type's `dispose`.
    So for a shared struct the migration is over `*OldS` → `*S`, and the toolchain derives it field by
    field where it can (§4).

### 2d. Frames that keep running old code

- No conversion. They are compiled against their own mount's types, and their registers stay
  old-typed (proposal 10 rule 5, `Continue`/`DeepContinue`).
- Conversion happens only where their values leave: 2a (args, fine), 2b (results, refuse), 2c
  (cells, refuse unless `Restart`), and a `Restart`'s stored arguments into the newest (old → new,
  fine, the root case of rule 6; with a migration, "the newest signature must take the stored
  arguments" can be relaxed to "or migrate them").
- **Loophole in proposal 10's "unchanged function moves".** The version hashes the syntax tree and
  "the definitions of the types it mentions". A generic function's instance `f<Order>` mentions
  `T`, not `Order`. An `any(Trait)` register holds values of any type converted in. A moved frame of
  an unchanged generic function, or of one holding an `any`, can still hold old-typed values.
  - Fix: version per instance (type arguments' definitions included), and refuse or convert `any`
    values per variant.
  - Load-time typing is also harder than it looks. In a folded shared entry "a register's type is its
    least member's, and only its representation holds" (definition.md *Decisions*, "Types in the
    code"), so the real type comes from the frame's dictionary, and the snapshot names no object's
    type. A load-time migration walk must be typed from registers + dictionaries down through values.
- **A function with an unchanged body whose mentioned types changed** could move too, if every live
  register migrates (layout file + `from`). This is a cheap extension of proposal 10 that avoids
  `Continue`-forever for pure type changes. It sits between proposal 10 and proposal 31.

---

## 3. Identity, sharing, disposables, ownership

- Covered in 2c: identity survives only by migrating cells in place, under static refusal for
  old-release readers.
- **Handles inside a converted value keep identity for free.** Handles are `Copyable` (25A rule 1:
  "handles and capture cells, functions" are counted pointers to something immutable). So a
  migration that copies a field holding a `Lease` or a `Future` shares the same cell and adds a
  holder. The old value is then released and the count is back to one holder.
- **Non-copyable parts** (arrays, maps, structs holding them) need a move to avoid a copy. A
  migration fn should take its argument owned (25A rule 3: `let x: T`, "owned: read, change, move";
  the prelude spells it `esc`, e.g. `op_setIndex(self: &C, esc key: K, esc value: V)`,
  `src/stdlib/prelude/prelude.ista:1171`).
  - `Convertible.from` is declared borrowed: `fn Self.from(value: From) -> Self`
    (`prelude.ista:1173-1174`), and "Witnesses match a requirement's modes" (25A rule 3). So either
    `from` gains an owned parameter, which `Int(3.7)`-style conversions don't mind since their parts
    are Copyable, or migrations copy their collections once.
  - Recommendation: make `Convertible.from`'s parameter owned. A borrowed caller pays one clone
    where it passes a non-final use, which is visible.
- **Disposables dropped by a migration** (a removed field holding a future, slot or lease): they
  lose their last holder at load and are **disposed**. Pending calls stop and revertible messages
  retract (§16 "Deterministic", "Atomic"). Since the load is one commit, that is atomic, but it is a
  visible effect of a deploy. Suggest a warning when a removed field's type reaches a disposable
  (the checker's `reachesDisposable`).
- **A disposable whose type changed** (a shared struct with `dispose`): in-place migration keeps the
  object, so no dispose runs. Retarget its `dispose` to the newest's.
- **Where migration code runs**: at load, in the deploy's commit, as newest ista code. It must be
  sync. A panic refuses the load, so `ista upgrade check` must report it, and `T(x)`'s "Only
  conversions with no expected failure" (§8.4) already demands totality. Extern calls inside
  are non-transactional (§14), so they should be refused or warned.

---

## 4. Nested and generic types: derivation

**Existing machinery to reuse:**

1. **Conversion of parts** (§8.1; `src/compiler/checker/types/fitting/conversion-parts.ts`,
   `src/compiler/lowering/functions/fits/parts.ts`, `layout-changes.ts`, `wrapping.ts`). It covers:
   - a union's value as its member;
   - struct and anonymous-struct fields by name order;
   - tuples by element;
   - "an array's items, a map's values" through `map` and `_mapValues`;
   - "another nominal type's fields, every variant's for an enum";
   - functions by wrapping, contravariant in what they take;
   - futures by `_converted`;
   - recursive types: "Each pair of types is converted by one entry … so a recursive type's value
     converts by its entry calling itself".
   - Today it pairs only one declaration with itself at other type arguments (variance), never two
     declarations.
2. **Derived codecs** (§17.4 "A derived codec writes and reads each part through that part's own
   codecs, found as every trait's functions are"; `docs/arch/boundary.md` *Codecs are traits*;
   `checker/resolution/conformance/derived/derived-traits.ts`;
   `lowering/synthesized/boundary/encoder.ts`, `decoder.ts`). Conformance "takes a derived codec when
   no declared one is found", "A recursive type counts as meeting the trait while its own parts are
   decided". This is the exact pattern for "declared migration where written, else derived".
3. The derived **decoder's field rules** (§17.4: a missing key with an initializer "takes that
   initializer once, in declaration order"; "gives `none` directly when the field type admits it
   and fails otherwise"; unknown fields ignored) are exactly the rules a derived struct migration
   needs for added and removed fields.

**Proposed derivation** (a `Convertible<Old>` derived for a newest type `T` whose counterpart
`Old`, the same declaration key in an older mount, differs):

| Old part | Rule | Machinery |
| --- | --- | --- |
| same declaration, unchanged | identity (one type with A) | — |
| declared `T.from(o: Old)` | call it | witness lookup (§8.2) |
| struct, same declaration name | field by name; new field → initializer or `none`, else refuse; removed → released (warn if disposable) | `fields` part, decoder rules |
| enum | variant by name, fields as above; removed variant → refuse | `variants` part |
| `Array<Old>`, `Map<K, Old>` values, `Old?`, union, tuple, anon struct | part by part | `members`/`array`/`map`/`tuple`/`fields` |
| `Map<OldKey, V>` **keys** | refuse (keys aren't converted; two old keys could migrate to one) | not in conversion-parts (`_mapValues` only) |
| `fn(Old) -> R` | needs `R`-side forward and `Old`-side **reverse** → refuse unless one exists | `wrapping.ts` |
| `Future<Old>` | forward | `_converted` |
| `Shared<Old>`, `Slot<Old>`, `Inbox<Old>`, shared struct | in place at load only; refuse if an old frame may reach it | new: cell rewrite by object id |
| `any(Trait)` holding an old type | per any-enum variant: migrate, and the target must meet `Trait` | any-enum variants (definition.md *Decisions*, "Trait objects") |
| generic `Box<Old>` (Box unchanged) | `Box`'s fields with `T := Old → Order` | "another nominal type's fields" + variance |

Derivation stops where a part has neither a declared nor a derivable conversion, with a compile
error naming the path (`Cart.orders[].customer`).

---

## 5. Chains (0.2 → 0.3 → 0.4)

- **Needed in practice.** Instances load lazily ("When the build first loads an instance", proposal
  10 rule 5). An instance asleep through 0.3 meets 0.4 holding 0.2 values.
- **Composition works** if each release's migrations stay in its mount: 0.3's
  `Order.from(V2Order)` becomes `/v0.3.0/pkg/orders.Order.from`, a `Convertible<V2Order>` for
  `V3Order`, and 0.4 declares `Order.from(V3Order)`. A path search over `Convertible` witnesses gives
  V2 → V3 → V4.
  - Rule: a direct declared witness wins, else the unique shortest chain, else a compile error on
    ambiguity.
  - With A, unchanged types collapse, so chains shorten on their own.
- **Import resolution breaks chains as specified.** 0.3's source wrote `from '/v0.2.0/pkg/orders'`.
  Mounted as a package (proposal 10 rule 2: "A release mounts like a package"), its own roots nest:
  `/v0.3.0:/v0.2.0/pkg/orders` (§13.2: "its own mounts nest under its mount after a `:`"). That is a
  *third copy* with distinct types. `/v<semver>` roots must resolve to the build's one release
  mount from every release (symlink semantics).
- **Contradiction**: proposal 10 rule 2 says "Source can't import them: only the toolchain resolves
  into them", and *Left for later* has "Importing an older release's mount from source". The
  `@OnMigrate` example imports `/v0.2.0/pkg/orders` from source. Migration requires lifting that
  restriction, at least for types.
- **Retiring breaks chains.** `ista release retire` "removes from `releases` the versions that no
  frame in the store runs on". A 0.2 instance not loaded since 0.3 still needs 0.3's migrations if 0.4
  declares only `from V3`. Retire must also keep releases on a migration path from any release still
  present, or `ista release` must flatten chains into the newest.

---

## 6. Annotation vs an existing construct

- Spec §4.1: "the implicit conversions (the only ones)"; none is user-declared.
- **The explicit user-declared conversion exists:** §8.4, `Convertible<From, T = Self>` requires
  `fn Self.from(value: From) -> Self`, used by `T(x)` (`docs/spec/08-generics-and-traits/04-built-in-traits.md`
  table and *Conversions*; `src/stdlib/prelude/prelude.ista:1173`; `conversionFunction = 'from'`,
  `implicit-calls.ts:61`). Overloads on `From` allow several sources (`from V2Order`, `from V3Order`).
  Witnesses are found beside the type, which is where the newest `Order` lives.
- `@OnMigrate{from: [OldOrder], do: migrateOrder}` restates "Order converts from OldOrder by
  migrateOrder": the same fact `fn Order.from(o: OldOrder) -> Order` states. Two ways to declare one
  conversion is a double standard. Annotations are compile-time values that the toolchain reads for
  tools (§5.5). A function reference in one must be a "capture-free lambda" constant, which is weaker
  than an ordinary witness (no overload set, no coherence).
- **Recommendation: no annotation.** A migration is a `Convertible<Old>` witness on the newest type.
  The toolchain calls it implicitly at release edges, as it calls codecs implicitly at the host
  boundary (§17.4). It is derived where absent (§4), as codecs are. Users also get `Order(old)` in
  ordinary code for free.
- Caveats:
  - `from`'s parameter mode (§3).
  - `T(x)`'s "no expected failure" matches a migration's totality.
  - Deriving `Convertible` must be limited to pairs of one declaration key across release mounts,
    never between arbitrary declarations.

---

## 7. Blockers and simpler design

**Blockers**

1. **Type identity across mounts** (§1). Proposal 10's "equal types" contradicts §13.2. Option A
   (symlink unchanged modules) or C is required before anything converts or moves.
2. **Identity-bearing cells shared by old and new frames** (§2c). Only in-place migration keeps
   §5.4 and §14, and it needs a static refusal for old readers. This is the "left for later" item, and
   it is unavoidable once types migrate.
3. **Generic instances and `any` in moved frames** (§2d): proposal 10's version is per declaration,
   not per instance.
4. **`/v` roots nesting** and **retire** (§5).
5. **Results new → old** have no clean source of a reverse (coherence), so refuse.

**Simpler design**

- Types are unchanged across releases, or migrated eagerly. On load, after the frame walk, every
  value of an old type reachable from frames that moved or restarted, and every cell, is migrated
  once, memoized by object id (one commit). Old frames (`Continue`/`DeepContinue`) keep their
  values and may not share a migrated cell. Call edges then convert only old → new arguments.
- One rule set: forward conversion = `Convertible` witness or derived. Contravariant or invariant
  need → refuse. Everything else is proposal 10's existing policies.
- A JSON round-trip (old encoder → new decoder) as the default migration is tempting: it reuses
  codecs and the decoder rules give added and removed fields. But handles, disposables and closures
  aren't `Encodable`, and decoding fails at run time. The same field rules as a *derived conversion
  of parts* are static and keep handles, so derive structurally, not through JSON.

---

## By-products: duplication and design smells

- Proposal 10 *Why* "Nothing converts between shapes … equal types" vs §13.2 "distinct types": an
  unstated identity rule. Rule 6's "type definitions equal" would add a second type equality beside
  the checker's keys.
- Proposal 10 rule 2 "Source can't import them" vs the migration example and *Left for later*.
- `@OnMigrate` would duplicate `Convertible`.
- `docs/proposals/done/25a-ownership.md` rule 3 spells the owned mode `let x: T`. The spec (§16 "only
  a `mut` or `esc` one holds its own") and the prelude (`esc key: K`) spell it `esc`/`mut`. The archived
  proposal is stale against both.
- Snapshot "names no object's type" plus folded entries' imprecise register types: any future
  load-time typed walk (layouts in proposal 10 rule 3, migrations here) must type values from
  registers + dictionaries. That logic should live once, beside restore
  (`src/runtime/host/instances/snapshot/restore.ts`), not per feature.
- definition.md's opening paragraph carries a per-version changelog (v7–v23) inline, which belongs
  in the format's history, not the architecture doc.

## Not found

- Any rule making two mounts or copies of one declaration one type, except `Source.Symlink`.
- Any user-declared implicit conversion (§4.1: the implicit ones are "the only ones").
- Any conversion between two different declarations (conversion of parts pairs one declaration with
  itself).
- Map-key conversion.
- Typed objects in the snapshot (cells, nodes, futures carry no type).
- Any `migrat*` concept in `src/` or the spec. Proposals mention it only in 10 and 31 (31's
  migration files, for frames, not types).
