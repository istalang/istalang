---
description: research for the revised context-parameters design — does packing every context entry and `__caller` into one hidden anonymous-struct parameter keep a function's identity and frames more stable than one hidden parameter per entry; function keys, caller keys, persisted frames, proposal 10's upgrade model, and the cost of each layout in lowering, codegen and the runtime; read before choosing the hidden layout of context parameters
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-20
last_updated: 2026-12-20
tags: [research, context-parameters, caller, identity, upgrade, proposal-10, lowering, runtime]
---

# Context parameters: packed struct vs. one hidden parameter per entry

Two layouts compared, both with **no hidden type parameter** (the revision drops `C`):

- **Packed (P):** all of a function's context entries and `__caller` in one hidden parameter
  `__context: struct { g: Graph, __caller: Caller? }`, fields named by the entry names; a wrap
  rebuilds the struct (drop extra fields, fill missing optional ones with `none`).
- **Per-entry (E):** each entry is a hidden parameter of its own, named by its entry name
  (`g: Graph`, `__caller: Caller?`), flagged `isImplicit` as P1 already does for `__caller`; a
  wrap passes entries on by name (drop extra, `none` for a missing optional one).

Paths are under `src/` unless written otherwise.

## TL;DR

- **The claim does not hold.** No identity in the codebase or in proposal 10 is derived from a
  function's parameter *count* or IR layout; every identity that reads parameters reads their
  *types* (and hidden ones are already filtered out by one predicate). Adding a context entry
  changes the function's type, so its proposal-10 *version*, in both layouts, and changes no key
  in either.
- **Dropping the hidden type parameter `C` is the real identity win**, and it is independent of
  packing: today's instance keys spell every type argument
  (`lowering/tables/instances/instance-keys.ts` `instanceKey`: `` `${keys.declaration(...)}<${typeArguments.join(',')}>` ``),
  so with `C` a context change re-keys the function's Definition entry. Without `C`, neither P nor
  E re-keys it.
- **Under proposal 10's upgrade model, P is less stable than E.** State moves *by name*, an
  unchanged type moves as is, a changed type goes through codecs, and a handle or function value
  moves only when its type is unchanged. With P, adding or removing one entry changes the type of
  the one `__context` value, so every entry in it, unchanged ones included, must convert through
  `toJson`/`fromJson`; an entry holding a handle (a shared struct, slot, inbox, future) or a
  function value cannot, a compile error at the upgrade check. With E, only the added name is new,
  and proposal 10 already says "a parameter that `to` added with a default needs nothing".
- **P makes entry names part of the function type.** Anonymous structs are typed by their field
  names (spec §5.2), and a struct fits another "only with exactly its fields". So
  `fn() using(g: Graph)` and `fn() using(graph: Graph)` become two types, lambda caller keys spell
  the names, and renaming an entry is a type and key change. Spec §6.4: "Names and defaults aren't
  part of a function's type". E keeps that; pairing stays by type key.
- **Even P's arity is not constant:** the design elides an empty struct ("An empty struct is not
  passed"), so a function gaining its first entry, or starting to read `__caller`, goes from 0 to
  1 hidden parameter anyway.
- **Cost:** P is roughly +60–150 LOC over E, depending on how body reads are done, plus one
  struct allocation, field array and holder count per call with a non-empty clause, a structField
  read per entry, and a struct type entry per distinct clause. E costs extra JS arguments, and a
  value call with more than 3 arguments takes the array path. Details in §3 and §4.
- **Recommendation:** E (per-entry hidden parameters), with the revision's other changes kept: no
  `C`, named entries, a wrap modelled as `fn(): f()`, and `__caller` as one hidden entry.

## 1. Function identity today

Four identities exist. None of them reads parameter count or layout.

| Identity | Where | Spelled from | Hidden parameters |
|---|---|---|---|
| Definition entry key (function table, persisted as a 64-bit number) | `lowering/tables/instances/entry-keys.ts` `declarationKey`; `instance-keys.ts` `instanceKey`; `definition/keys/function-keys.ts` `functionKeyOf` | `[module, declared name]`, plus `/at` when overloaded (its position in the overload set), plus `<type arguments>` | Parameters not spelled at all; **type arguments are**, all of them |
| Caller key (§6.1) | `checker/rules/callers/caller-keys.ts` `#functionKey` | qualified name + `shownParametersOf(...)` types | Excluded (`shownParametersOf`, P1) |
| Nested caller key (lambda, local `fn`) | same file, `#nestedKey` | parent key + the nested function's **type key** (+ code when needed) | The lambda's type key includes whatever the function type holds |
| Host start / extern key (§17.3) | `definition/keys/extern-key.ts`, `lowering/tables/keys/extern-keys.ts`; starts read `writtenSignatureOf` | module path, name, written parameter types | Excluded (P1) |

Quotes:
- docs/arch/definition.md, "Names": "a declaration by its module's canonical name and its declared
  name kept apart … (an overload with its position in the overload set …) … a type by its table
  key". There is no parameter type and no arity.
- spec §6.1, "Callers' keys": "a function, static or method is keyed by its module's canonical
  name, its own and its parameters' types … renaming it or changing what it takes gives a new key."
  The code reads only shown parameters.
- proposal 10, rule 1: "**A function is the same across releases** when its key is: its module and
  name, with its parameter types only for an overloaded name." "**A function's version** is a hash
  of: its body …; the types live at its suspension points and checkpoints; its signature, and the
  signatures of the boundary functions it calls."

**Adding a context entry, per identity:**

| Identity | Packed | Per-entry | With today's `C` (for reference) |
|---|---|---|---|
| Definition entry key | unchanged | unchanged | **changes**: `f<>` becomes `f<struct{…}>`, and every clause change re-keys it |
| Caller key | unchanged (hidden) | unchanged (hidden) | unchanged |
| Proposal-10 key (overloaded name) | unchanged if hidden parameters are filtered, else changes | same | same |
| Proposal-10 version (signature) | changes | changes | changes |
| Lambda's caller key | changes (its type changes) | changes | changes |
| Renaming an entry: lambda key / type | **changes** (field names are the type) | unchanged | n/a (fields named by type key) |

So "signature change means a new function" is not proposal 10's rule. A signature change makes a
new *version* of the same function, which triggers the upgrade check. Packing changes the signature
exactly as often as per-entry does, because the struct's type is the signature's part that changes.

## 2. Persisted frames

**Today (spec §14 *Versioning*; `runtime/host/instances/snapshot/format.ts`):**
- "An instance's code is fixed for its whole lifetime: the definition is snapshotted when the
  instance is created". A snapshot "means something only beside the Definition it names by hash".
- A frame is "its entry's index, the label of the `park` it stands at and its registers", and
  registers go by index.
- Any change to a program is a new Definition hash, so no frame ever meets another layout. Neither
  layout affects compatibility today. Both are ordinary frame registers, and no format changes.

**Under proposal 10 (not implemented):**
- Rule 4: "Frames are persisted by meaning, never by compiler layout." So register count is not a
  compatibility concern by design.
- Rule 3: "A function's entry is a checkpoint whose state is its parameters." State moves by name
  (rule 5):
  - "A value of an unchanged type moves as it is."
  - "A value of a changed data type converts through codecs."
  - "A handle moves only when its type is unchanged."
- Rule 8, entry blocks: "A parameter that `to` added with a default needs nothing."
- Spec §17.4: "A type that isn't `Encodable` … can't cross …: a function type, a handle (§7.2) …".

| Change between releases | Packed | Per-entry |
|---|---|---|
| Entry added, optional | `__context`'s type changed → every field goes `toJson`→`fromJson` (derived decoding gives `none` to a missing optional key, §17.4), or an entry block | new name, absent → treated as a defaulted parameter (`none`): "needs nothing" |
| Entry added, required | entry block needed (rebuild the whole struct) | entry block gives that one name |
| Entry removed | struct converts (extra key ignored by decoders) | name dropped; nothing converts |
| Any change, with an unchanged entry of handle or function type (e.g. a shared-struct `Graph`, a `Thunk`) | **compile error**: the struct isn't `Encodable`, so it can't convert | the unchanged entry moves as is |
| Old caller calling a new boundary callee (rule 2) | a struct of the old shape meets the new shape: the wrap's rebuild, or an entry block | by name; the same rule as the implicit wrap |

So, at the one place where persisted state meets a changed signature, packing is coarser: one
changed entry re-types all of them. Per-entry maps directly onto proposal 10's existing
by-name and defaulted-parameter rules.

## 3. Cost of packing (vs. per-entry)

**Shared by both, not counted:**
- `FunctionType.context` and its `functionSlots` role (P1's plan impact);
- pairing by type key;
- the wrap `Conversion` modelled on `asyncFitOf` (`checker/types/fitting/fit/conversions/made-async.ts`);
- the fill helper over `nearestFrame` (`checker/contexts/body/function-frames.ts`);
- lambda clauses, the diagnostics, and the prelude `using`;
- one lowering unit that puts hidden parameters first in IR order (research/lowering.md §3.3(a)).

| Piece | Packed: units to reuse, extra work | Per-entry |
|---|---|---|
| Hidden parameter(s) | One hidden `Parameter`, flagged `isImplicit` (P1), typed by a memoized `contextStruct(clause)` built with `anonymousStructType` (`checker/types/type/fields/anonymous-structs.ts`). ~15 | One hidden `Parameter` per entry, the clause's own name and type. ~10 |
| Reading `g` / `__caller` in the body | Either (a) the hidden parameter is a **struct pattern** parameter: parameter patterns exist (§6.1; `lowering/functions/frame-variables.ts`, "A pattern's names are its flow's to take apart"), so `g` is an ordinary pattern-bound variable, ~30 plus editor checks on hidden pattern bindings; or (b) a new "context field" entity read as `structField`, touching binder, flow reads, captures (`noteUse`), lifetimes and editor rename/hover, ~150–250 | Ordinary parameter, so binder, flow, captures, lifetimes and the editor all come free. 0 |
| Unnamed entries (allowed on function types and lambdas by the design) | Need a synthesized field name, which then enters type identity. Design hole | No name needed; keyed by type |
| Call site | Flow `make {kind:'struct'}` (`checker/surface/flow/flow-ir.ts` `Made`) over the filled values; lowering is free (`values/struct-values.ts` `construct`, codegen `struct(...)`). `__caller`'s key constant becomes one field (replaces `emit-call.ts` `defaultParameter`'s `isCallerParameter` branch). ~20 | N flow arguments, plus a `context` source kind in `Binding` (`checker/surface/calls/call-bindings.ts`) and one `case` in `emit-call.ts` `boundParameters`. ~20 |
| Wrap | Wrapper takes `to`'s struct, reads fields (`SynthesizedCode.structField`), builds `from`'s struct. Extend `rebuiltAs` (`values/struct-values.ts`, which today `unreachable`s on a missing field) with a `none` fill, or a sibling. ~25 | `fittedArguments` (`functions/fits/wrapping.ts`) maps by name, with `none` for a missing optional entry. ~20 |
| Struct conversion rules | `conversion-parts.ts` `fieldPairs` requires equal rows ("two complete rows of the same length"), so drop and fill must stay out of ordinary conversion; only the wrap may do them | n/a |
| Empty clause | A rule: no clause means no parameter, so wraps between an empty and a non-empty clause change arity 0↔1. ~5 | Natural: zero entries, zero parameters |
| Type key / text | Decide whether field names are spelled; if they are, renames re-key lambdas; if not, the struct's identity differs from its type's | Spelled as a list of types |
| Type table | One anonymous struct type entry per distinct clause, plus wrappers' (existing machinery; the Definition grows) | none |
| Self or forwarding calls | Pass `__context` as is only when the types are equal (an optimization to write), else rebuild | Pass the registers |
| Async frames / snapshot | One register, no format change | k registers, no format change |

**Rough totals over the shared core:** P with patterns is about +95 LOC, and P with a field entity
about +250. E is about +50. Both stay in the files listed. The main risk in P is the
names-in-type decision, not lines.

## 4. Runtime and performance

- **Struct representation.** Codegen emits `struct(type, [fields…], counted)`
  (`codegen/instructions/index.ts` `struct:`). The run builds it with
  `structValue(type, fields, holders)` → `Counted.reserve(new Struct(type, fields), holders)`
  (`definition/values/builders.ts:155`, `runtime/run/compiled/value-builders.ts` `bornHeld.struct`).
  That is a plain JS object `{kind, type, fields: Value[]}`, plus a holder count. A field read is
  `src.fields[i]` (`structField:`).
- **Per call with P (non-empty clause):**
  - two allocations: the object and its fields array;
  - a holder reservation, then its release at the frame's end. The lifetimes runtime counts
    composites: spec §16, "Copying a value that contains a disposable handle adds a holder";
  - one field read per entry used, or a prologue destructure.
  
  Every call to a function reading `__caller` pays this. Today it pays one extra argument.
- **Per call with E:** k extra JS arguments, with no allocation. On value calls,
  `codegen/calling-convention.ts` `directCallArities = 3`: a call through a function value with
  more than 3 arguments goes through the array path (`callValue`), which P avoids. This only
  matters for function values with many written parameters plus context.
- **Frame entries** (`runsOnFrames`) keep parameters in the frame record either way; there is no
  difference for async.
- **Not found:**
  - any escape analysis or scalar replacement that would remove P's allocation;
  - any existing struct drop/fill conversion;
  - any identity derived from parameter count.

## 5. Open questions for the human

1. Under P, are entry names part of the function type? Today parameter names are not (§6.4). If
   they are, then `using(g: Graph)` and `using(graph: Graph)` don't fit each other without a
   renaming wrap. If they aren't, the struct's field names must be canonical (by type key, as the
   approved design had), and named entries are sugar over them.
2. Does "signature change" in the versioning work mean proposal 10's *key*, or its *version*? In
   proposal 10, a key change makes a new function and a version change triggers the check. Neither
   layout changes the key, and both change the version.
3. Should a hidden optional entry count as "a parameter added with a default" for proposal 10's
   entry blocks? Under E this falls out. Under P it needs a struct-level rule.
