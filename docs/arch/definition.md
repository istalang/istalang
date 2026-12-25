---
description: the Definition (compiled program, IR v4, persisted as avsc bytes v25) — tables, typed registers, the instruction families, lifetimes as instructions, starts, and how spec constructs lower; read before changing lowering, codegen, the verifier, or anything persisted
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-14
last_updated: 2026-12-25
tags: [definition, ir, lowering, avro]
---

# Definition

A **Definition** is the whole compiled program and the contract between lowering and every backend
(ir-first design): flat tables of modules, types, functions and constants that refer to each other
by index, the starts a host may run, and what the program is for (`src/definition/`). Lowering makes
every decision; a backend (docs/arch/codegen.md) writes what each instruction says, and the run
(docs/arch/runtime.md) executes it. A committed instance's **snapshot** is the run's
(`src/runtime/host/instances/snapshot/`, docs/arch/runtime.md).

A Definition is persisted for an instance's whole life as avsc bytes in a version envelope
(`formats/binary-format.ts`), keyed by their SHA-256. Its zod schema is the one description: the Avro
type is derived from it once (`formats/avro/`), and zod never runs on a Definition. A decoded
Definition is plain objects, an absent optional field absent, as lowering builds it. avsc is
imported through its types-only entry; a browser bundle shims the `buffer` and `util` it needs. Everything that
carries one carries an `EncodedDefinition` (value, bytes, hash), made and read by `definition.ts`
alone, so a change of encoding stays there; a built module carries the run tables instead (Run
tables). The host checks the envelope before admitting an in-memory deployment and when loading a
stored Definition. Every other version is refused before execution or changes to instance state.
Version 30 gives every instance of an entry several share a dictionary, so `sharing`, v28's list of the instances no dictionary told apart, is gone, and a saved closure names its own instance. Version 29 combines v28 with v26, each made without the other. Version 28 names what a closure carries (`captures`, by name), lists the instances sharing an entry no dictionary tells apart (`sharing`), says how a row's fields left out are computed (`defaults`) and which variant of a union is `none`, and orders functions, types and dictionaries by their keys' spellings (Names). Version 27 gives every ista instance a `fingerprint` (Fingerprints). Version 26 makes a start's `encode` optional: none only on a build's side call whose result no codec writes, read in process by its value (Build-time execution, architecture.md). Version 25 keys types and dictionaries as functions are (`typeKeys`, `dictionaryKeys`, Names), keys every entry durably, and lays a variant's fields out in name order as a struct's. Version 23 says where a start `runs`: a `run` of its own, or called into a `context`. Version 22 gives a start its `target`, the entry a function value of it runs. Version 21 marks a `copy` the prelude's `clone` makes with its `cause`. Version 18 makes an instance reference one of two kinds, an entry no instances share (`{kind: 'entry', function}`) or a dictionary, which names its entry (`{kind: 'instance', dictionary}`), so a reference can't name an entry and another entry's dictionary; an `instance` item holds one; every operand that may read a slot is its fixed form or a tagged slot read (`{kind: 'slot', slot, pass?}`); and a callee or closure names an instance as a table does, the running one (`own`), or a slot's. Version 17 folds a generic extern's instances into one entry, each type of its signature they differ in read from a `signatureType` item (Externs). Version 16 runs a field loop at run time (Field loops): a `passes` and a `field` dictionary item, a slot read by pass (`{slot, pass}`), a `blankStruct` instruction, and a `structField`'s field and a place's field step read from a slot. Version 15 adds `intoUnion`, putting a value into a union where a `placement` item says. Version 14 moves instructions' spans into their entry's `spans`, one per instruction, and makes names, spans, line starts and `functionKeys` required again: a release build keeps the run tables alone (Run tables). Version 13 gives a `closure` instruction one `instance` operand, as a call's callee names one: an entry with its dictionary, or a slot's `instance` item. Version 12 makes what only traces, waypoints' locations and messages read optional, so a release build (Run tables) leaves it out. Version 11 adds the `dictionaries` table, slot operands, instance references (`{function, dictionary?}`) for a type's `dispose` and encoder and a start's `encode`, and a closure's `dictionary`. Version 10 combines conditional field arguments from v8 with the truncating integer division and remainder operations from v9. Version 7 encoded floored arithmetic at those opcode positions. Definitions from each earlier version require its matching runtime.
An instance stays pinned to its original hash and needs a compatible runtime to resume.

The toolchain's own output is trusted: encoded once, never read back or validated again.

## Decisions

| Decision | Chosen | Rejected, and why |
| --- | --- | --- |
| How code is shaped | **Linear register code**: each function a list of instructions over numbered registers; a frame is `(function, parkedAt, registers)`, the label of the `park` it stands at, the snapshot's own shape. | A tree with an explicit continuation stack, whose shape would have to be persisted. |
| Types in the code | **Typed registers** (IR v4): every register has a `TypeReference`; every type entry states `disposable` (it may reach a disposable) and `heap`; each pass of a field loop has registers of its own, which a loop run at run time keeps its first pass's of (Field loops). In a shared entry (Dictionaries) a register's type is its least member's, and only its representation holds for every member: a value built from a slot has the type its dictionary names, which validation holds to the register's representation and parts. A backend reads lifetimes off types (`lifetimeOf`: counted or plain). | Untyped instructions with a second runtime type system: a backend couldn't tell what to count. |
| Lifetimes | **Instructions**: parameters are borrowed but a `mut` or `esc` one, which its call hands over, and a last use is a move, so most holds never appear; `copy` holds, `clone`'s marked by its cause for a test build's check (proposal 25B, rule 3), `letGo` lets go, places write in place where unique. The verifier fails a dropped or doubled hold, a read past a last use, and a borrow outliving its source. | A runtime that discovers holders by walking: it costs as much as the heap is large. |
| Generics | **Compiled per instantiation, then folded** (spec §8.1): every instance is lowered concretely, so every call has one target; then instances of one declaration (and their lambdas) whose lowered code is equal up to operands that agree in representation (registers held alike) fold into one shared entry (`lowering/tables/folding/`). Each differing operand reads a slot of the running entry's dictionary (Dictionaries): a type id, a variant number, a switch's order of targets, a constant, a callee instance. Code that differs otherwise doesn't fold, so sharing is correct by construction. A generic extern's instances fold whatever their types (Externs). Test builds (every entry rebindable) and entries named for a purpose don't fold. | Runtime type descriptors and dispatch; an entry per type argument everywhere, which compiled the prelude's waiting code once per awaited type; sharing per JS lifetime class (plain, in-place, counted), which a native backend, holding an `Int`, a `Float` and a handle in registers of their own, couldn't run; sharing before lowering by stand-in types, which needed a checker analysis of what code reads of each parameter and crashed where lowering decided by a stand-in's shape. |
| Trait objects | **An enum per `any` type**, one variant per type converted into it; a call through a trait switches to that type's function, on the value a `&` receiver refers to. | A vtable carried with each value. |
| Calls | **One function table**; an extern is an entry naming its native by key and its signature. Natives speak primitives, get every capability the run has (typed by those they use) and hold what they keep themselves: optionals, `Result`s and enums are built by Istalang wrappers. | Separate extern tables and natives knowing program layouts; capabilities and keeps per extern, which no binding read: a native is written per backend, so its holds and needs are its own. |
| Defaults | **Computed by the callee's prologue**: a parameter left out arrives absent (`given`). | Caller-computed defaults or a sentinel value. |
| Starts | **`starts[{key, function, encode, target, runs}]`**: `function` decodes the arguments from `Json` and calls the root, giving an async one's future unawaited; `encode` writes the outcome as `Json`, called the moment it settles, so a run ends when its root returns (spec §18), and is absent only on a build's side call no codec writes, which a host never starts; `target` is the instance a function value of the start runs, an entry or, where instances share a folded entry, its dictionary, so `runtime.keyOf` finds a value's key by the instance it runs, never its body, which a generic function's instances share (§19.2), whatever function type holds it; the table is in key order, so it never shows the order lowering listed the starts in; `runs` says where: live or simple code as a `run` of its own, ista code called into a `context` (spec §17.3), stored since a plain `ista fn`'s entry is simple code. | A start awaiting the root then encoding: readied work would run between. |
| Encoding | **avsc binary, its type derived from the zod schema's in-memory side**: records in shape order, literals in no bytes, unions by JS type, then by literal tag or by the field one branch alone requires, an `Int` its two's complement as bytes (any size), a float a double, an extern payload its canonical JSON. One Definition gives one byte string. | Canonical JSON (lossless-json): larger, and reading it ran zod and a parser over every value; a hand-written Avro schema beside the zod one. |

## Dictionaries

`dictionaries` lists one dictionary per instance folded into a shared entry: the entry (`function`) and an item per slot, of the kind the instruction reading it expects (`type`, `variant`, `targets`, `placement`, `constant`, `field`, `instance`), or a field loop's `passes` item, one such item per pass (Field loops). A `switch`'s shared targets are its instances' distinct ones, an `order` slot mapping each variant onto them, so unions of different member counts share one switch. A closure of a shared entry carries its instance's dictionary (`ClosureOf.dictionary`), in the slot the calling convention already gives a closure, beside its entry (`function`): the closure is the call's layout, so a call dispatches on its entry and reads its items with no lookup, which is why a closure value, in memory, in a constant or in a snapshot, keeps both where a table's reference keeps one, and validation refuses a closure whose entry isn't its dictionary's; a call's callee and a closure's `instance` name an instance alike: as a table names it, the running one (`own`, where each instance calls itself), or a slot's `instance` item, which codegen calls directly where every item of the slot runs one entry. A `variantField`'s variant states its source register's type, so a shared entry's is its own member's, as its registers' types are. A table naming an instance (a type's `dispose`, an outcome's encoder, a start's `encode`) names an entry no instances share or a dictionary, never both (`tables/instance-reference.ts`); the runtime keys a transient's cells by it, and calls one as its closure (`Run.callInstance`). An operand instances may differ in is its fixed form or a tagged slot read (`orSlot`), told apart by `isSlot` alone. Closure `==` ignores the dictionary: `body` already tells instances apart, and a dictionary is a function of its instance. Values built in a shared entry carry the type id their dictionary gives, so `==`, printing, encoding, disposal and snapshots see what a concrete instance would. Validation checks every slot read against its item's kind. Every instance of an entry several share has a dictionary, whatever its code reads, so an instance is an entry alone or a dictionary, each with a key of its own: a transient's cells, an ista frame and a function value a snapshot persists name their own instance, which another build finds by that key whatever became of the instances it folded with. Rejected: no dictionary for a class reading no slot and keeping no state, its members one instance listed by key on the entry, 1.35% less of a release module for a second kind of shared entry and a saved closure found only where every member still stood.

## Field loops

A field loop (spec §11.2) is lowered pass by pass, one per field, each pass's code one piece with
registers and labels of its own (`lowering/flow/layout.ts`, `variables.ts`). In an instance of a
generic declaration, a loop whose passes read as the first's are alike up to representation, as
instances that fold are (`lowering/tables/folding/classes.ts` `shapeOf`; `lowering/flow/field-loops/`),
runs at run time instead: its first pass's code once per field,
a counter register counting the passes, every operand a slot could hold read from a `passes` item
at the counter (a slot read's `pass`), so instances of one representation share one entry whatever fields
their struct has. Every such operand is read by pass, alike in every pass or not, so a struct of one
field and one of many lower the same code. A comprehension a loop builds is a `blankStruct` its
passes store their parts into, each at the field a `field` item names. Lowering keeps these items
beside the entry it writes (`lowering/tables/folding/unfolded.ts`), and folding puts them first in
each of its instances' dictionaries, so no Definition holds them. Re-rolling is a pure step over
the code written: the loop is written after its passes, and finishing the entry leaves the passes
out, with the later ones' registers (`lowering/functions/code/written-code.ts` `DroppedCode`). A loop
stays unrolled where its passes differ otherwise (a register held differently, a `park`, `rebound`
or transient, a reference into another pass), and in an entry run with no closure (a start, a
suite), which has no dictionary.

## Validation

Validation (`src/definition/validation/`) runs where bytes come from outside the toolchain, a store
or a file (`readDefinition`), and as an assertion in the compile test kit, so a bad Definition is
refused at load, never midway through an instance. It refuses:

- an index outside its table, in code and in the tables alike (`references.ts`);
- an entry instances share named with no dictionary (a call's or closure's instance, a table's
  instance reference, a constant closure carrying none): its code would read a real argument as
  its closure's dictionary (`references.ts`);
- a part code steps into that its type lacks: a field, a variant, a tuple's element, a `struct` or
  `variant` built of the wrong number of fields or in a register whose type is no struct or enum
  (the instruction builds the entry its `dst` register's type names), a `switch` whose targets miss a variant with no
  `otherwise` or pass the last, an `intoUnion` placing into a variant its union lacks, of other fields than its member's, or, inline, not
  one per variant of its source union, a `literalOf`
  reading a union of no literals (`parts/`);
- two starts of one key, or a `main` naming no start;
- a handle in a constant or an annotation, which only a running instance holds;
- an entry a purpose names that its caller may not call (a test's runner and suites ista code
  calls, the job server live code calls). A function type carries no mark, so the run holds every
  async call it starts to the rule: an instance starts code of its own kind alone;
- code the ownership verifier fails (`ownership.ts`), which judges each instruction on its last
  visit of a dataflow fixpoint, over the registers that own (`analysis/forward.ts` `owningIn`):
  neither borrowed, a transient's nor plain (`lifetimeOf`), whose holders nothing counts, so moving
  out of a plain register copies it and a let-go of one is refused; besides every hold let go of
  once, a register read past its `lastUse` let-go on some path, a borrowed register read once
  what it borrows from (a part's value, a place's root) was moved out of or let go of at its last
  use, and a last use letting go of a value whose type may reach a disposable (a function type's
  `reachesDisposable`, its `Send`);
- code reading a register no path reaching it wrote, whatever its lifetime (`assignment.ts`, a
  rule of its own beside ownership, which follows only owning registers): parameters and captures
  are given at the entry, a let-go reads nothing, and a register a test told the paths apart for is
  read where one path wrote it;
- lends (`lends.ts`, over the forward analysis it shares with ownership, `forward.ts`) that don't
  end innermost first on every path, stay open at a wait or the call's end, are read once ended,
  or outlive their root; a lend rooted at a register or stepping into no element, a plain
  `reference` stepping into one, and an element step into no array or map (`parts/`).

## Frames

- An entry is `simple` (a plain call), `live` or `ista` (async, resumable on a frame record). Its
  registers list each register's type and whether it is borrowed; its parameters say which may be
  left out. A parameter whose register owns (`ownsParameters`) is one its call hands over: a `mut`
  or `esc` one no call may leave out (proposal 25B, rule 3).
- `park {dst, stop, waypoint, site, keeps}` is the one suspension: the position its wait was
  decided for lands in `dst`; a call stopping as it is disposed goes to `stop`, its stop landing,
  which lets go of what the frame holds and ends with `stopped`. Lowering emits `_parking(wait)`
  before it and the cases' landings after it (docs/arch/runtime.md, waits).
- **A park says what it stands at and keeps, by meaning** (docs/work/stable-persistence/design.md):
  `site` is its `await`'s or `select`'s position in the function's normalized code
  (formatter/normalized-code.ts), and `keeps` lists every register its code goes on to need
  (analysis/kept.ts), each with its key (lowering/functions/code/keep-keys.ts). Kept registers are
  reads of the park, so every pass renames them as any operand and none merges two of them; a
  debug and a release build keep the same keys. A snapshot writes the kept registers alone, and
  validation holds every Definition to exactly them. A `transient` is shared by its variable's key
  in the same spelling.
- `currentCall`, `given`, `transient`, `contextConstant`/`makeContextConstant` and, in test builds,
  `rebound` are the other control instructions a frame needs. `rebound {dst, arguments, landing}`
  stands past the prologue: where a function bound to the entry's slot answers the call with
  `arguments`, every parameter's value, its answer lands in `dst` and the entry returns it from
  `landing` (docs/arch/runtime.md, function slots).

## Holders

Lowering places every hold and let-go (`functions/code/code-writer.ts`: `take` moves a single-use
register and copies a pinned or borrowed one; a temporary several paths give gets one owned
register; a back edge lets go of the loop's temporaries).
A variable whose type reaches no disposable lets go at its last use (`letGo` marked `lastUse`,
lowering/flow/life-ends.ts), a copy out of it just before then made a move, as does a held read's
copy; one that may reach a disposable at its block's end, handing its value over at its last use
only to a receiver let go of no earlier, a held read's copy at its statement's end, as every
temporary (proposal 25B, rule 3; §16). A call's `handed` argument is moved in, for a parameter its
callee owns: a code entry's register holds it; where a function value's entry borrows that
parameter (an extern, or a function doing less than its type says), the run lets go of it once
the call returns, and holds one its entry owns that the call didn't hand over (`Run.callValue`).
A `return` states what it lets go of (`releasing`), its exit's let-gos one batch, which a call
stopping as it is disposed lets go of its value with. A backend only acts on them, by lifetime class (docs/arch/codegen.md); the run counts counted
values and disposes what loses its last holder in rounds, newest first (docs/arch/runtime.md).

## Places

A place is a root, a register, a cell (a variable a closure captures or a `&` passes, a shared struct's state) or a reference a `&` parameter holds, and a path of tuple, field, variant and element steps. An element step is an `Array`'s or a `Map`'s, by the key a register holds; which of the two, the type table says (proposal 25B, rule 7). `load` reads a place (into a borrowed register, a borrow, or into an owned one, another holder), `store` writes one, changing in place where the value is unique, and `reference` makes the `&` argument a call passes. Following a path never runs code, but a key no element stands at panics, as indexing does (`runtime/natives/indexing.ts`).

A `&` whose path steps into an element is a lend: `lend {into, place}`, rooted at a cell or a reference, finds its element, opens its path down to it, copying each shared node, and holds every container on it below the lend it was made from, if any, until `endLend {reference}`; a plain `reference` may step into no element. While it lasts, neither its own opening nor a write through any reference counts the lends' holds on the nodes above that reference's place, so the lent call writes in place, and so do sibling lends and references sharing its path; such a write copying a held container (another holder shares it) moves the holds to the copy. A write the checker missed finds a held container shared and copies it, or replaces it, which breaks every lend holding it: every access through a broken lend or one made from it, and its end, panics rather than write into a slot that moved. Lends end innermost first, none is open at a wait or the call's end, and nothing lets go of a lend's root while it lasts (`validation/lends.ts`); an unwinding termination ends them unchecked, innermost first. So no lend reaches a snapshot.

A borrow, of a register's value or of a part of it (`tupleItem`, `structField`, `variantField`, a borrowing `load`), holds nothing: it reads what it was read from only while that stays as it was. Lowering decides, per flow, which reads something may change before their last use (a write of their variable or of a part of it, a `&` argument, a release; where other code reaches it, a cell a closure or a nested call shares, a `&` parameter's place or a place lent to a call giving a future, a handle's state, anything running code: a call, a native's included, a conversion, a getter, a wait, a write or a release), and makes those hold their value instead, so a value read never changes and outlives its replacement. The decision is the checker's flow-IR held reads (`checker/surface/flow/held-reads.ts`), trusting no fact of what a call does, from the flow and the function's signature alone.

## Values

| In memory | On disk |
| --- | --- |
| `null` (unit), boolean, string | the same |
| `bigint` (`Int`) | two's-complement bytes; a snapshot: a JSON integer |
| `number` (`Float`) | a double; a snapshot: `{kind: 'float', value}`, NaN, ±Infinity and -0 as strings |
| tuple, struct, variant, array, map, closure | `{kind, …}` with child values; structs and variants by type index, a struct's and a variant's fields in name order (§5.2 "Field order") |
| extern value | `{kind: 'extern', type, payload}`; the payload is plain JSON, persisted and compared by `==` and map keys as its canonical text (codec.ts) |
| handle | `{kind: 'handle', object}`; never in a constant |

Map entries keep the runtime's order, so a restore iterates the same way.

A persisted value nests at most `maximumDepth` (256) levels (spec §14), since the codecs recurse on the host's stack; the snapshot format refuses a body deeper than any valid one before either codec runs, and a Definition's bytes too deep for avsc to walk are refused as a FormatError. Walks over values in memory (`==`, map keys, handles, depth) keep stacks of their own, so a deeper value lives within a segment, and the runtime panics a segment that would commit one.

The built-in `==` and map keys are `foundation/language/values/index.ts`'s rules, shown the runtime's values by `definition/values/equality.ts` and compile time's constant forms by the checker, so the two can't disagree. A closure compares by the body its entry runs (spec §6.4): a function entry's `body` names the entry of least key (Names) among those lowered from the same declaration, lambda or local function, so closures of two instances of it, shared or not, with equal captures are equal; the run derives it from the Definition, and nothing of it is persisted with a value. Neither compares a value's instantiated type: two values compared are of one static type, and a value converted part by part keeps its own type id where its layout stays (spec §8.1), so a `Box<"s">` taken as a `Box<String>` equals one built as a `Box<String>`.

Values are immutable to a program. A `constant` instruction hands its register the pool's own value, and a bound program, its pool included, is shared by every instance a runtime runs, so a write through a place (`store`, `op_setIndex`) builds the new value along its path, as value semantics (spec §7.2) has it, except where no one else could see the old one: a node the instance made and holds once, which it changes in place (`runtime/run/holders/lifetimes/index.ts` `owned`). A host never sees one change: what it got is a frozen copy, and the JSON kept for it is forgotten as the node changes (docs/arch/boundary.md, "Identity at the boundary").

## Externs

A primitive extern's key uses its declaring module. For example, lowering recognizes `math.op_add(Int, Int)` and `strings.op_add(String, String)` by those keys. The prelude's re-exports preserve the declaration for source lookup. The std key inventory in `test/golden/extern-keys.txt` records the resulting pre-1.0 host-key migration.

An extern entry has its own shape: no frame, no captures and no mode (it returns a future instead), and parameters with their types, by value or by `&` as declared: the prelude's `push`, `pop`, `delete` and `op_setIndex` take their container by `&`. A native receives such an argument's value, and writes the changed value back through its context, which writes it to the place the `&` names. Its `key` binds it to a native: the declaring module's canonical name, the declared name, and the declared parameter types, `time.at(time.Time)` or `prelude.push(&prelude.Array<T>, T)`. Every named type in a key is module-qualified and written without sugar (`prelude.Optional<Int>`, never `Int?`), so two modules' types never share a key. An anonymous struct in a key is spelled by its fields, `struct { a: Int; b: String }`, since it has nothing else. A function type in a key is spelled by its kind, what it takes and what its call gives, `ista fn() -> prelude.Future<R, prelude.Ista>` for an `ista async fn() -> R`, which is that type (spec §6.4); an unmarked one writes no kind, and a key doesn't tell `sendable` apart. `externKey` (`definition/keys/extern-key.ts`) is the only place a key is spelled: lowering and every natives table build keys through it. Overloads therefore get distinct keys, and every instantiation of a generic extern shares one native. The entry also carries the instantiation's parameter and result types (`parameters`, `result`), which natives build their results by. The instances of a generic extern (not a host's, and not in a test build, where each is rebindable) fold into one entry whatever their types: a type they differ in is a `slot` of the signature, which each instance's dictionary holds as a `signatureType` item, and a call passes that dictionary in the closure slot as it does to code (`definition/tables/extern-signature.ts` completes the signature; the native is bound once per instance it runs as). An extern constant is an entry with `constant` set: its read is an accessor entry, as an `ista const`'s, so it is read once per instance and then kept for the instance's life (spec §17.2), in the snapshot's `contextConstants`.

An extern a host implements is called through a code entry, its wrapper, which encodes each argument as `Json`, calls the extern entry, and decodes what comes back; the extern entry's parameters and result are all `json.Json` (a `Future<json.Json, Live>` for one returning a future, a `live async` extern), and it carries its `declaredType` (a function's result, a constant's type), which the runtime holds the host to across deploys. Reading a host's extern constant is a call to an entry that decodes its value the same way (docs/arch/boundary.md).

## Names

Every function-table entry has a **key**, spelled the same in every program holding it and across edits elsewhere in it (`lowering/tables/instances/entry-keys.ts`, through the checker's durable keys, `checker/rules/durable-keys/`, which callers' keys share, §6.1): its kind, then what it names, a declaration by its module's canonical name and its declared name kept apart, never joined as its qualified name, which a static `T.f` of module `M` shares with a function `f` of module `M.T`, and a function's written parameters' types, so an overload is told apart by what it takes (overloads tied on those, as the prelude's two `annotation`s told apart by type parameters alone, take their ordinal among the tied; two declarations spelling one key fail lowering), a type by its table key (Types and locations), a lambda or local function by its parent's key and its type, or its normalized code where a sibling shares the type, or its ordinal among siblings tied on both, an annotation by what it annotates and its code, a field loop by its ordinal among its declaration's: never an offset, a position among overloads or a number one checker gives. A Definition persists each function's, type's and dictionary's key (a dictionary's is its member's) as a 64-bit number, the first 8 bytes of its spelling's SHA-256 (`key-numbers.ts`), in `functionKeys`, `typeKeys` and `dictionaryKeys`, each table in the order of its keys' spellings, so entries spelled alike stand together, which a built module compresses by (ordered by the numbers, a large form's was a fifth larger in brotli); two keys of one kind with one number fail lowering, and validation refuses a table with two alike or not one per entry. A dictionary keeps its own instance's captures' types. Modules are ordered by their ids and constants by their persisted text, neither persisted by number, and a Definition holds only the constants it references (`definition/tables/referenced-constants.ts`, run where lowering numbers by key and after the optimizer): an entry written again interns its constants anew, a value an `any` type holds by its variant's index among them, and dead code drops `constant` reads; every reference moves with its entry, found by walking the schema, where each table's references have a schema of their own (`references.ts`). So an entry's number depends on what the program holds, never on the order lowering reached it. Nothing else in a Definition does either: a closure's `body` is the entry of least key among those running its source function, an `any` type's variants are ordered by their table keys (an entry naming one is written again until the type has every variant, `lowering/tables/function-table.ts`), and a conversion of parts stands in the prelude; `lower` takes the order pending entries are lowered in (`LoweringOptions.order`), which changes no byte.

Because a key names an entry in every program, an entry only the std decides is lowered once per process (`lowering/tables/std/std-lowering.ts`): one lowered from a std module, a conversion's included, whose key spells only the std's declarations and types (`namesOnlyStd`, `spellsOnlyStd`), so never one reading an `any` type's variants, which its program's conversions make, nor a side program's call, whose key names it only within its program (`EntryIdentity.programLocal`). Once a program is lowered, such entries are kept, per std (its modules' ids and texts' digests) and per build (a test build lowers otherwise, and so does one whose test modules mock std functions, never shared across types: the build is keyed by their keys), every reference spelled as a key, and only as a set closed under what each asked of the tables: a program can't lower an entry from a key alone. A later program reaching a kept key takes the entry over in place of lowering it, asking for the set its lowering asked for (`tables/requests.ts`), so its tables hold the same and its Definition is byte for byte the one it gets with nothing kept, and its checker never checks the body. `lower` takes a `StdLowering` of the caller's in place of the process's.

### Fingerprints

Every ista instance has a **fingerprint**, 64 bits as a key's number is: two builds' instances of one key and one fingerprint run unchanged code, so a frame one persisted may resume in the other. It is its entry's `fingerprint`, or, where instances share the entry, its dictionary's, which every member of a shared ista entry has, so a persisted frame names its own. No other instance has one, which validation holds: simple code and an extern have no frame, and a live run persists none.

- **Code written from a body** (`checker/rules/durable-keys/fingerprinted-code.ts`): its normalized code; at each place in it, the type there and the function called or named, by its key, its signature's code and the context it needs (§6.1); for a nested function, each capture's type and whether it is a cell; and every type reached from these and its type arguments, through fields and variants, by its key, a declared one's normalized code, its parts in order, whether it may reach a disposable and the `dispose` taking it, which is declared apart from it. Layout, comments, a type's `implements` clause, which normalized code leaves out as only its own check reads it (§8.2), a callee's body (but for its context) and optimization leave it alone. What lowering reads that no text here says must be added to it: `lowering/tables/keys/fingerprints.test.ts` holds instances of one key and fingerprint to keep alike whatever surrounds them, each such fact varied. Rejected: the set of types and functions mentioned, which two inferred results swapping their types leave equal.
- **What its frames keep** (`lowering/tables/keys/lowered-fingerprints.ts`): at each of its `park`s, the site, and each keep's key and type by key, of the instance's own registers, taken before folding, whose shared entry states one member's types. A fact missing above would then refuse a frame it changes, never have a value read as another type. Rejected: keep types in the legend, compared at restore, which a shared entry has none of its own to give.
- **Code lowering built with no body,** as lowered (the same module): its frames are keyed by its registers' numbers, so a toolchain writing it otherwise must change it. References are by key, types as laid out, an `any` type its key alone. Rejected: the toolchain's version, which would refuse every such frame at each upgrade.

A function entry's `name` is for traces to read; names may repeat. It is the declaration's name qualified by its module's canonical name (`/std/time.delay`, `/std/prelude.Slot.create`). An instance of a generic function spells its type arguments by their table keys (Types and locations): `/pkg/main.show<#/pkg/main.Money<>>`, `/pkg/main.first<|<Int,None>>`; a shared entry spells `_` where its members' names differ (`/std/prelude.onAwait<_, #/std/prelude.Live<>>`), so one name may stand for several instances. A mark parameter is a written type argument, so each mark's instance has a name of its own (`/pkg/main.retry<#/std/prelude.Live<>, Int>`). A function's defaults are computed in its own entry's prologue, so no entry of its own names them. A struct's or variant's fields are the parameters of a function of their own, whose entry, computing the defaults a literal or call leaves out and building the value, is named after the struct, or the variant with its enum (`/pkg/main.Retry`, `/pkg/main.Shape.Circle`); an extern's entry computing its defaults is named as the extern. A lambda or local function (spec §6.4) is an entry per instance of the top-level function holding it, named after that instance and its own name, or where a lambda stands: `/pkg/main.makeCounter.next`, `/pkg/main.run.lambda@12:9`; one in a default is named after the function the default is of. A conversion of parts, its pair's `converting` or `wrapping` entry, is named by both types' table keys and stands in the prelude as a whole, its code's spans too, since it is one entry wherever its pair is met and no site met it first.

## Run tables

A run reads a projection of the Definition, its **run tables** (`definition/run/run-tables.ts`,
`runTablesOf`): modules by id, types with no entry name and no field annotations (`runType`;
field and variant names stay, natives read fields by name), the starts with each one's arity, the purpose, and per
function what the run dispatches on: a code entry's module, `body` and `wrapping`, the parameters
it owns (`owns`, which a call through a function value reads), and the `frame` (parameters,
registers; an ista one's `park`s, by label, and transients) only of an entry that starts an
execution, whose frames the run builds, parks and restores; and an extern entry's `body` and key.
Constants,
dictionaries, extern signatures, arities, names, spans and line starts are not in them:
the code holds them where it uses them (docs/arch/codegen.md), and what only traces read is the
code's debug information.

A built module (`ista build`) embeds them as a literal of its code (`embeddedOf`), in the envelope
of format `istalang-run-tables` (v10) with the program's identity (Legend), which is its version. As code, they reach a browser compressed as the rest of the module
does (binary as base64 text compresses far worse) and are parsed with it: a start runs no decoder of its own (B264: the engine parsing a literal is slower than `JSON.parse`),
and `embeddedTables` checks their format and version alone. A host
deploying a Definition runs the same projection, known by the same identity (`keyedTablesOf`).
A release build (`--release`, spec §17.3) embeds the same tables as the debug build and leaves the
debug information out, so its traces are empty (spec §12), a location names its module alone, and
an extern's messages name it by its key. `ista build --start` narrows lowering's roots instead
(`lowerStarts`): only the starts named (`startsNamed`, matching a startable's key, qualified or
declared name, or a generic function's instance its type arguments give) are listed, so lowering
reaches only what they reach. A start is an instance of a top-level or static function, so a
generic one's key spells its type arguments (`/pkg/m.wrap<Int>(Int)`).

## Legend

A snapshot names functions, types, dictionaries and `park`s by number. A program's **legend**
(`definition/run/legend.ts`, format `istalang-legend`) says what each number means, so another
build can read the snapshot: each function's and dictionary's key, fingerprint and captures by name
and type, an ista entry's `park`s by site and keep keys, each type's key and its rows by field and
variant name, with what completes an older value of it, and each context constant's type. It derives from the run tables and the **program's
keys** (`run/program-keys.ts`): what the run tables don't say, read off the Definition.

- **A program's identity** (`run/program-identity.ts`) is the hash of its run tables and its keys,
  built or not, so one identity has one legend.
- **A built module carries the keys only if its program makes instances**
  (`analysis/instance-makers.ts`: a context's start, or an extern taking an ista function), as no
  other's are ever persisted: a browser's live module carries none. The same test decides
  whether rows with defaults have their fields entry
  lowered (`lowering/tables/type-table/field-defaults.ts`; never a std type's, which is lowered alike
  for every program).

## Types and locations

A type entry is identified by its index; its `name` is a label for traces. A declared type's entry is named by its module-qualified declaration, with its `arguments` (`/std/time.Time`, `/std/prelude.Array` with `[Int]`), which don't identify it either: a `TypeReference` leaves out a function type's `&` parameters, parameter words, sendability and kind but whether it may reach a disposable (`reachesDisposable`, its `Send`, spec §7.4), so `/pkg/main.Box<fn(&Int) -> Int>` and `/pkg/main.Box<fn(Int) -> Int>` are two entries of one name and arguments. Any other entry, a union's, an `any` type's or a recursive type's `alias`, is named by its type's table key, with no arguments. A type's table key is its checker key (`checker/types/identity/type-keys/index.ts`) with each identity spelled by its qualified name in place of a number, from the same structural walk: canonical, injective over types, and a function of the type alone, never of an alias it was written through or of what else the program declares (`#/std/prelude.Array<Int>`, `|<Int,None>`, `fn<Never,Never>(&Int)->Int`, `any{/pkg/main.Named<>}`). A trait converted from one field of a shape or struct type (proposal 22, Rule 1) has no declaration to qualify: it is spelled by its field in braces, the same in every program, with the field's type as its argument, so `any(Point)` over `struct Point { x: Int, y: Int }` and `any({ x: Int, y: Int })` are one entry, `any{{ x }<Int>&{ y }<Int>}`; no declared name holds a brace, so the spelling stays injective. The runtime recognizes no type by its name, only by its `role` (below). An anonymous struct has no name. A structural function type is what it takes and what its call gives, an async one's result being the future its call gives (spec §6.4).

A recursive type (spec §4.6) is the entry of what it unfolds to, a union's enum, an anonymous struct type's struct or a declared type's, whose layout refers back to it through the table. Entries are identified by the type's structure, as the checker keys it, so equal recursive types written through different aliases, or written out, share one entry, and adding or renaming an alias changes no entry's identity. Its table key is its minimized graph's, with `~i` where a node is reached again (`~[|<Int,~1>;#prelude.Array<~0>]` for `type Tree = Int | Array<Tree>`, however written and whichever aliases the program declares), so no alias names an entry and a program's Definition is the same whatever modules beside it declare. Every type is spelled from its structure alone, never from the alias, associated type or representation it was reached through, so every spelling of a member orders a union's variants alike. One unfolding to a tuple or a function type, which have no entry of their own, has an `alias` entry, its `type` that structural type, so a reference holding it ends: `type Machine = fn(Int) -> Machine`; the same tuple or function type written out refers to that entry too. One unfolding to a declared type is that type's entry, one per instantiation whether reached through the alias or written out. The `json` role belongs to the enum of the type `json.Json` is, by structure. Extern keys spell a recursive type by the alias the extern's signature writes, else the alias its graph is labelled with, else its table key (`lowering/tables/keys/extern-keys.ts`). No value has an alias entry as its type.

Every type entry states `disposable`, whether a value of it may reach a disposable (the checker's `reachesDisposable`), and `heap`, whether its values are allocations; a backend reads its lifetime class off them (`lifetimeOf`): every heap value is counted, but an extern's allocation other than an array's, a map's or a variable's cell (role `cell`, which lowering alone makes and holds), and a shared struct's handle, are plain unless they reach a disposable, since they change only behind their own seams. A type's **representation** (`representationOf`) is an invariant every backend keeps: values of types of one representation are held, passed, stored and let go of alike, so code typed by one runs values of another. A counted value is one representation; a plain one is its primitive (`Int`, `Float`, `Bool`, `String`, `Unit`, `None`, `Never`, each of its own width), an enum's bare tag (`tag`), or a pointer nothing counts, a run object's or host value's handle or a place (`handle`). Its kinds are `struct`, `enum` (`role: json` for the json module's `Json`), `shared` (a shared struct's handle: a cell holding the struct entry `value`), `extern` and `alias` (a recursive alias's tuple or function type). A shared or extern entry's `dispose` is the declared `dispose`'s instance, run as a value loses its last holder.

An extern entry's `role` says what the run makes of its values: `array` and `map`, which natives and JSON read and write as their own; `cell`, a variable's cell; `weakRef`; `instance`, a spawned instance's handle; and `call`, an async call's handle, its execution. An extern entry with no role is a host's type: its values are its host's JSON, or resource objects when it declares a `dispose`.

Each module carries its id, its canonical path (`/pkg/main`, `/std/prelude`; proposal 18), and its line starts, so a location names no file and no directory the program was built in: `/pkg/main:3:5`. The runtime has neither source text nor the compiler, yet it turns spans into locations for `Error.trace`, a panic's trace, `waitingAt()` and the operator's view.

## Time

`now()` returns the time its segment started (spec §14). A panicked instance's snapshot records when the failed segment started, so an operator's retry sees the same time.

## Snapshot

The snapshot is the run's format, not the Definition's: see docs/arch/runtime.md (snapshots). It
names its program by identity; frames hold function indexes, the labels of the `park`s they stand at
and what those parks keep, in their order. Another program reads it by its own's legend.

## How each construct lowers

Instruction names are in `code`. A call is always to a function-table entry; for primitives that entry is a prelude extern.

| Construct (spec) | Lowered to |
| --- | --- |
| `struct` declaration, indented or one-line (§5.2) | a `struct` type entry per instantiation, its fields in name order, as an anonymous struct's |
| Anonymous struct type: `struct { … }`, an indented field block (§5.2) | a nameless `struct` type entry, one per anonymous struct: every place writing equal fields shares it, its fields in name order |
| Recursive types (§5.2) | type references by index, so a type can name itself through the table |
| `enum` declaration, `Result`, `Error` (§5.3, §12) | an `enum` type entry per instantiation, with, for `json.Json`, its `role`; `Error` is a `struct` entry |
| Union `A \| B`, `T?`, literal types (§4.2) | an `enum` type entry per union, named by its table key, one variant per member, ordered and named by the member's table key, so no two variants share a name and the runtime finds a member's variant by it: a member with values holds the field `value`, a literal or `None` member nothing, a literal's variant stating its `literal` (lowering/values/members/); a lone literal type is its base's value, a union of literals read as its base by `literalOf` |
| `extern struct`, `extern shared/sendable/live struct` (§17.2, §19.1) | an `extern` type entry per instantiation, with its declared `dispose` entry (§16) and, for `Array`, `Map`, `_Cell`, `WeakRef`, `Instance` and `_Call`, its `role`; which handle it is stays the checker's, since the runtime reads only its `dispose` and role |
| `shared struct X` (§5.4) | a `shared` type entry per instantiation: `value`, the anonymous struct entry of its fields behind the handle, and its declared `dispose` entry |
| Traits and shapes, `T: A & B`, `Sendable`, `Disposable` as conditions (§8.5, §8.6) | nothing at runtime: the checker resolves every constrained call per instantiation |
| `any A & B` (§8.3) | an `enum` entry named after the type, one variant per type converted into it, ordered and named by their table keys as a union's are, each with the one field `value`; a conversion is `variant`, or, from another `any` type, a call to an entry converting variant by variant; a call through a trait, or a required field's read, is a call to an entry that `switch`es over every variant and calls that type's function or reads its field, passing a `&self` receiver on by `&` into the variant; a union's value converts as the member it is, so each variant holds one type's values wherever they came from, and `==`, map keys, printing and encoding read the member; a member meeting a trait through a function declared for a union holding it (§8.2) is passed to it converted into that union; a downcast pattern is a `switch` on the type's variant, with `otherwise` for the rest |
| Value semantics and handle identity (§7.2) | `move` hands a value on and `copy` makes another holder of it; a write changes a value in place only where nothing else holds it, and copies it from there down where something does (Places); handles compare by object id in `equal` |
| `@JsonName`, `@JsonSkip`, `@JsonBigInt` (§5.5, §17.4) | `annotations` on the field's type entry, for tools; derived codecs are compiled from the checker's derived forms, which read them |
| Literals: int, float, string, bool, `none`, durations (§3.1) | `constant`; a duration is a `time.Duration` struct constant, `none` the `None` variant of the optional expected, or `null` where `None` itself is |
| Template (§3.1) | without values, its text's `constant`; otherwise each value's `toString` call, in order, an `array` of the non-empty texts and those, and a call to the prelude's `join` with `""`; a tagged template is the call it stands for, its texts an `array` of constants |
| Docstring (§2.3) | nothing: tools read it from the tree |
| Array literal and spread (§3.1) | `array` with item and spread elements; a spread of an array is a spread element, which copies it, and any other spread the loop `for` runs over its operand, each item appended with `array` to what the elements before it built |
| Map literal (§3.1) | `map` for a `Map`: a spread of a map is a spread entry, which copies its entries, and any other spread the loop `for` runs, each `(key, value)` item an entry added with `map` to what the entries before it built; for another `IndexAssignable`+`Default` type, a call to `default`, then an `op_setIndex` call per entry, and for a spread the loop `for` runs, with an `op_setIndex` call per item |
| Tuple, `()` (§4.5) | `tuple`; `()` is the unit constant |
| Range `a..b`, `a..=b`, open ends, `by` a step (§3.1, §19.3) | A literal of the prelude’s `Range`, with its typed `RangeEnd` constructor. Operands are evaluated in written order. Constants use the same struct and variant forms. |
| Struct literal: named, shorthand, positional, `struct{…}` (§5.2) | the fields evaluated as written; `struct` takes them by name into its type's layout. A literal leaving fields out instead `call`s its struct's entry with every field in declaration order, each left out `omitted`. A derived JSON decoder can supply a field using `whenGiven`, whose condition records key presence. Both reach the same fields entry, which computes omitted arguments in its prologue, each seeing the fields before it, then builds the struct, a shared struct's in a new cell |
| Updated copy `T{...r, f: v}` (§5.2) | the spread value once, `structField` for each field not given, then `struct` |
| Struct without fields, written bare (§5.2) | `struct` with no fields; a constant when it is one |
| Enum variant (§5.3) | `variant`; a constant variant (§5.1) carries the concrete enum type, the tag selected by its declared name and its field values laid out in name order. `Expired()` is the fieldless value; a call of a variant's constructor binds its arguments as any call does, defaults and a rest included, then builds `variant` of the parameters, laid out by name, in place, with no `call`; one leaving fields out calls the constructor's own entry instead, which computes them in its prologue and builds the same, as it does for what is handed an entry to call later |
| A value put into a union, `T` into `T?` among them (§4.2) | `intoUnion`, its placement saying where: as it stands (the instantiation made it the union already), as a member's variant, or a union's variant by variant, a literal as its base's; so the code is alike whatever an instantiation's union holds. A member converted on its way in goes through a `switch` building the wider one's variant per member |
| A one-element tuple and its element converted into each other (§4.5) | `tuple` of the one value; a `tupleItem` read of element 0 |
| `fn`, `async fn`, methods, static functions (§6.1, §6.2) | function-table entries; a method's `self` is its first parameter |
| Overloads (§6.3) | distinct entries; calls name one |
| Default parameters (§6.1) | a call passes each parameter it leaves out `omitted`, and the function's entry computes it in its prologue (Frames); a function named as a value of a shorter type is the function's own entry, called with fewer arguments, so the defaults a trailing lambda's or a spawned call leaves out are computed when it runs; a call leaving a native extern's defaults out calls the extern's entry computing them, and a host extern's wrapper computes its own |
| Field defaults (§5.2) | computed in the prologue of the entry of the function the fields read as (one per instantiation), as a parameter's default is |
| Rest parameter, spread argument (§6.1) | the caller builds the rest parameter's `array` from the arguments it collects, as an array literal of them, spreads included, where the first of them stands; an extern's native takes that array |
| Pack (§8.1) | nothing of its own: each instantiation is a concrete tuple, so a pack's rest parameter is one parameter per element, of which the entry builds the parameter's `tuple`; a caller passes a pack's arguments as they stand, and a spread of a pack's value as a `tupleItem` read of each element |
| Named arguments (§6.1) | the arguments are evaluated in the order written, then each call takes its parameters in their order; names don't reach the Definition |
| `return`, last expression (§6.1) | `return` |
| `extern fn`, extern constant (§17.2) | `extern` function entries; reading a constant is a `call`; a host's is called through its wrapper, which converts to and from `Json` (Externs) |
| `let`, `const`, assignment (§7.1) | registers; `move` or a write through a cell |
| Top-level `const` (§5.1) | computed while compiling into a constant; reading one is a `constant` instruction, like a literal; a capture-free lambda has an entry owned by its checked initializer, annotation, or specialized field-default body |
| `ista const` (§7.1) | an accessor entry of its own, called by every read: `contextConstant` gives the instance's value, keyed by the constant's qualified name, and jumps past the initializer once it was made; else the initializer's value, made the instance's with `makeContextConstant` |
| `transient let` (§7.1) | its cell register, filled by `transient`, which shares a nested-in call's cell and jumps past the initializer; else the initializer, whose write makes the cell (Frames) |
| Block end, `break`, `continue` (§7.1, §11.1) | `letGo` of the block's registers, then `jump` where needed; a labelled `break` or `continue` ends every block up to the loop it names |
| Labelled loop (§11.1) | a loop with the target blocks of its labelled exits |
| Statement end, a header's end (§16) | `letGo` of the temporaries it left; a header's on every path out of it, before the body |
| `_ = e` (§16) | evaluate the expression, then release its temporaries at statement end |
| `drop x` (§16) | `letGo` of the owned variable’s register |
| Destructuring `a, b = t`, `const Pair{first} = p`, at any depth (§4.5) | the value once, then `tupleItem`, `structField` or `variantField` reads along each target's path, and a `move` or `store` per target |
| Tuple element `t.0`, `t.0 = v` (§4.5) | `tupleItem` by position; `store` with a `tuple` step |
| Generic functions and types (§8.1) | one entry or type per instantiation |
| `&x` argument, reference parameter (§7.3) | `reference` to the place, passed as the argument; the parameter's register is of a `reference` type; `x` lives in a cell; `&m[k]`, any `&` whose path steps into an `Array`'s or a `Map`'s element, is a `lend`, ended by `endLend` once the call returns; a narrowed `any` member is copied into a cell around the call (Places) |
| `new X{…}` (§5.4) | the fields' `struct`, then `newCell` with the shared struct's entry |
| `*x`, `*x = v`, `x->f = v`, `&x->f` (§7.3, §10.2) | `load` of the cell place reads it; a write is a `store` to it; a `&` passes a `reference` to the place, rooted at the handle's cell, a native or code alike (Places) |
| Operators (§10.2) | a `call` to the resolved function; `x in c` calls `includes(c, x)`, and `not in` adds `not` |
| A chain `a < b == c` (§10.2) | each operand evaluated once, in order; per link, `equal` (and `not` for `!=`) or a `call` to the `op_compare` made at its right operand and `order`, then a `branch` to the chain's end when it fails |
| `<`, `<=`, `>`, `>=` (§10.2) | an `op_compare` call, then `order` |
| `==`, `!=` (§10.2) | `equal`, plus `not` for `!=` |
| A comparison, `and`, `or` or `not` of a recorded value (§10.2) | both operands, then a `call` to the function its type declares, the recorded operand first; `!=` and `not in` add a `call` to its `op_not`; one whose left side may be a `Bool` tests the member first, and `branch`es as `and` and `or` do where it is |
| `not`, `and`, `or` (§10.2) | `not`; `branch` (short-circuit) |
| `x[k]`, slicing (§10.2) | a call to the resolved `op_index` |
| `x[k] = v`, `a[k].b = v`, `x[k] += 1` (§10.2) | an `op_setIndex` call taking the container by `&`, or by value where it is declared so; a deeper write into an `Array`'s or a `Map`'s element is a `store` through an `element` step, and into any other container's reads each element with `op_index` when it writes and writes it back with `op_setIndex` (Places); compound forms call `op_index` and the operator first |
| `T(x)` (§8.4) | a call to `T.from` |
| Trait-constrained calls, `T.zero()` (§8.2) | resolved per instantiation; plain calls |
| `for x in c` (§8.4, §11.1) | a call to `iterate`, then a loop calling the cursor it gives, a function value, until a `switch` on the `Step` it gives finds `Done`; each `Next`'s value is the item |
| `if`, `elif`, `else`, `while` (§11.1) | `branch` and `jump`; a branching expression writes a result register |
| Block expression (§10.1) | its statements, then `letGo` |
| Comprehension (§10.5) | the loop `for` runs, appending each kept value with `array`, the last array spread first |
| `match`, patterns, guards (§11.3, §11.1) | `switch` on the variant, then `variantField` and `move` for bindings, `equal` or `op_compare` for comparisons, `branch` for guards; an array pattern `call`s the prelude's `length` (and `op_compare` against its fixed count, with a rest), then `_patternItem` and `_patternRest` for its items; a range pattern `call`s `op_compare` at each bound; an or-pattern tries each alternative's tests in turn, `move`s which one matched into a register, and once every test passed binds from that alternative after `equal` and `branch` on it |
| `x is P` (§11.3) | the same tests, producing a boolean |
| `?.`, `??` (§10.4) | `switch` on the optional's variants (lowering/values/optionals.ts) |
| `x!` (§10.4) | `switch` on the optional's variants: a member's gives its value, `None`'s calls the prelude's `panic`, which never returns |
| `e?` on `Result` (§12) | `switch` on `Result`; the `Err` path returns a new `Err` of the function's own `Result` type, holding the converted error |
| `e?` on an optional (§12) | The same presence branch and present-value read as `??`. The absent path returns `none` of the enclosing result type. |
| `panic(m)` (§12) | a call to prelude `panic` |
| Building an `Error` (§12) | a `call` to its struct's entry, which computes `trace` in its prologue by a prelude extern that formats the frames' spans through the modules' line starts, leaving out the entry's own frame, still in its prologue |
| Imports, type aliases (§13.1, §4.6) | nothing at runtime; `modules` lists module ids for spans |
| Lambdas, local `fn`, closures (§6.4) | `closure` with captures; a captured `let` is a cell, a `const` a copy |
| Named lambda calling itself (§6.4) | `currentClosure` |
| Calling a function value (§6.4) | `call` with a value callee |
| A function value widened (§8.1, §6.4) | a `closure` of its pair's `wrapping` entry, capturing the value: it converts the arguments, calls the value and converts what it gives; a future it gives is followed by one of its own, which settles with its value converted (prelude `_converted`), so the entry is simple and the call stays the function's own; a start of it starts the function it wraps |
| A plain function made async (§6.4) | a function value widened (above): a `closure` of the pair's `wrapping` entry, capturing the plain value |
| Annotations (§5.5) | `annotations` on functions and fields; `@Waypoint` becomes the `waypoint` of the `park` an `await` or `select` stops at |
| `await` (§14) | a call of the prelude's `_wait` on the running call, then `_caseResolver` for case 0, handed to the operand's `onAwait` (the implicit call the checker recorded) and let go of, then `_parking(wait)` and `park`, which commits first (`lowering/flow/waits/prelude.ts`); synthesized code awaiting a future calls the prelude's `onAwait` alike |
| `runtime.commit()` (§19.2) | an already-resolved future, awaited |
| Slots and their operations (§15.1) | library code: `Slot<T>` is the prelude's Istalang, over futures and resolvers |
| Inbox, `futures`, `rpc`, `fanout` (§19.2, §15.3) | library code over slots and resolvers: an `Inbox<T>` is a shared struct of one slot, each message a `put` queued on it, and `receive` is the slot's `take`; `futures.first` is a struct whose `onAwait` registers a `Resolver.at` of its resolver on each future, and has no extern |
| Trailing lambda `g { … }`, `g fn(x): …`, `g f(args)` (§6.5) | a call of `g` given the lambda as its argument for its last parameter, where the checker's binding places it; the lambda is lowered as any lambda, all of it run when `g` calls it, a block's `it` its one parameter |
| `hold onExit f(x)` (§16) | ordinary calls of `lifetimes.onExit` and `lifetimes.op_call` with §6.5 closures. Release of the resulting `Deferred` calls its declared disposer. |
| `WeakRef`, `deref()`, `disposed()` (§16) | calls to prelude externs (`stdlib/prelude/weak-natives.ts`) |
| `await try { … } catch fn(e): …` (§12, §16) | ordinary calls of the private `_attempts` module's `try`/`catch`; a future row's call keeps an `onExit` and a flag, so a try call disposed at its await calls the handler with `Cancelled` |
| `sendRevertible`, `Revertible<T>` (§15.3) | library code: a `Revertible<T>` is a shared struct of its retraction, an `ista fn() -> Unit`, which its declared `dispose` calls; an inbox retracts through a weak reference to itself, a host queue by disposing the host's revertible send it holds (`Revertible.holding`), which tells its host |
| `select`, `await select` (§15.4) | the case awaitables in source order, then a wait on them opened as an `await`'s is, a `_caseResolver` per case, then `_parking(wait)` and `park`, its landing a `switch` on the position decided; per case: the registers its expression created (`holds`), `bind` for `as`, and the target, where the case's `as` is a target its body declares; `otherwise` for the non-blocking form, which is `else`'s body. The `holds` are unnamed registers of the enclosing block, so the winner's last until it ends, but what a case gives an async call, which is the call's: its statement lets go of it |
| Prelude and standard-library functions: `push`, `at`, `get`, `length`, … (§19.3) | calls to their entries; runtime-backed ones are externs |
| Versioning (§14) | an instance references its Definition's content hash for its whole life |
| Disposable cycles (§16) | a compile error; a cycle reaching no disposable is left out of the next commit (Holders) |
| `main` (§17.1) | `Definition.main`, the default start: `main`'s entry in `starts` |
| Host starts a live run, calls into a context it activates, operates a panicked instance (§12, §17.3) | a start entry per startable function, listed in `starts` by key with its outcome's encoder, the codec writing its type, and where it runs: a call of the function with its arguments decoded from `Json`; the runtime's host API over Definitions and snapshots, the snapshot's `status` recording panics, outcomes and termination, and its invocations the host's calls still running |
| `spawn f(args)` (§17.1) | a trailing lambda (§6.5) given the prelude's `spawn` extern, whose native spawns the closure it is given as the new instance's call and gives the `Instance<T>`, a value of the `instance` type entry it names, holding the new instance's name; that entry's `encoder` encodes its outcome. The closure is the instance's root call, code or an extern, whose answer is the outcome: an async entry's execution's return value, or what a simple entry returns or an extern answers, a future awaited through an `outcome` object (Snapshot) |
| `runtime.delegate(job)` (§14), the runtime's jobs | library code over a context constant (`runtime._jobs`): an inbox the job is sent to, and a slot per job its result is put in, as JSON; the job's future, released, withdraws it, which cancels it through the inbox if it runs. The live loop serving them, `runtime._serve`, is lowered only with a program reaching `delegate`, as `Definition.jobServer`, which `Runtime.open` starts; it serves each instance through calls into it, its natives the names of the instances it serves and its own calls, which leave an instance's panic for the host to hear (docs/arch/boundary.md) |
| `inst.result()`, `runtime.isolate(f)` (§17.1) | a native making a watch future on the instance; `isolate` a native spawn of `f` with `terminatesOnPanic`, then `result()`, its outcome encoded as `spawn`'s is |
| Values crossing the host boundary (§17.4), `json.encode`, `json.decode` | each type's codecs, `toJson` and `fromJson`: declared functions, or derived ones, the body of each `json._toJson<T>` and `json._fromJson<T>` instance, written from `T`'s derived form (docs/arch/boundary.md) |
| `@Suite`, `mock`, `testing.spawnCrashingEveryAwait`, `handle<T>()` (§18) | function annotations; a test Definition's `tests` table (every suite function with its title, and the testing module's `_list` and `_run`, which start each test's instance); natives over the testing capability, `mock` objects in the heap, `spawnCrashingEveryAwait` a native spawn with its own option, watches as futures |
| `crashEveryAwait` (§18) | an option of each instance, kept in its snapshot: every segment runs twice before it commits |
