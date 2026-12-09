---
description: what Go-style dictionary passing for constrained generics would touch end to end (checker, lowering, Definition, codegen, runtime, snapshots, ownership), what it would cost and save, how mature systems do it, and the risks; evidence only, options kept apart from the recommendation
owner: toolchain
status: active
applies_to: compiler/checker, compiler/lowering, definition, codegen, runtime
last_verified: 2026-12-09
last_updated: 2026-12-09
tags: [research, bundle-size, generics, traits, stencils, dictionaries, codegen, runtime]
---

# Dictionary passing for constrained generics: evidence

## Brief

WHY: We are planning to stop per-type copies of constrained generic functions in Istalang's compiled output (they bloat browser JS ~10x). The candidate root fix is Go-style dictionary passing: compile a constrained generic once per representation (lowering/tables/instances/stencils.ts already shares opaque parameters per representation) and pass trait-method witnesses and shape entries as hidden run-time arguments. We need to know exactly what that touches end to end, and what it would cost, before writing a plan.

Repo: /Users/arash/Projects/istalang/.work/bundle-shrink (git worktree; TypeScript; read AGENTS.md, then docs/arch/architecture.md sections on lower/definition/codegen/runtime by grepping headings, docs/arch/definition.md, docs/arch/codegen.md, docs/arch/runtime.md). Quality bar: ~/.claude/skills/clean-dev/SKILL.md. Do not modify repo files; scratch in /private/tmp/claude-501/s/262210486205/scratchpad/dict-scout/.

Answer, with file paths and quotes:
1. Today's pipeline for a constrained generic: how the checker resolves a requirement call (surface/calls/witness-closing.ts, resolved-call.ts, rules/reach), how lowering closes it to a concrete witness per instance (instances/*, lowering functions), how instances are keyed (witnesses part of the key?). Same for shape conditions (docs/spec/08-generics-and-traits/06-shapes.md, 05-type-conditions.md): how a shape entry read `x.title` on `S: { title: String }` is lowered — per-instance field index? What else reads a type parameter at run time inside a body: lifetimes (counted/inPlace retain/release, dispose), `==`/map keys, union construction/narrowing, type tests, codec selection, logs/printing, default values, `any` conversion.
2. What a run-time witness argument would need in each layer: Definition IR (is there an existing value representing a function/closure that can be passed? closures, function-table refs, `rt` calls), codegen (src/codegen/*: calling convention, how closures and direct calls are emitted), runtime (src/runtime/run/compiled/*: closure calls, arity tables, frames), persistence (snapshots persist frames/registers/closures and function keys — what happens if an instance key changes or a frame holds a dictionary; deploy compatibility checks), waits/async kinds (a function's kind concrete per instance: could a witness's async-ness vary per type?), lifetimes/ownership verifier (definition loading runs an ownership verifier).
3. Alternatives and how mature systems do it: Go GC-shape stenciling with dictionaries, Swift witness tables + value witness tables (type metadata passed at run time for layout/lifetimes), C#/.NET shared generics for reference types, Rust/C++ full monomorphization, OCaml/Haskell dictionaries; for each, the one idea applicable here. Consider also "type descriptor passing": passing the runtime type index (Definition `types` table already exists at runtime and values carry type indices) instead of method dictionaries, so per-type behaviors (dispose, ==, codecs, field lookup by name) are looked up from the types table.
4. Risks: performance per call (JS engine inlining), witnesses that are themselves generic/ constrained (nested dictionaries), default methods in traits, associated types if any, trait objects (03-trait-objects.md — existing dynamic dispatch mechanism! how are trait objects represented and dispatched at run time? could dictionary passing reuse it — DRY), recursion and polymorphic recursion.

Write the full report (with a section of code-quality problems you passed: duplication, missing seams, double standards) to /Users/arash/Projects/istalang/.work/bundle-shrink/docs/work/bundle-shrink/research-raw/dictionary-passing.md, starting with this brief verbatim under "## Brief". Return evidence (paths, signatures, quotes, explicit "not found"), and keep options separate from recommendation. Final message: ≤40-line summary.

## 0. Measurements (FormBuilder `supplier-demo.ista`)

I compiled the example with the main checkout's `dist` (same commit, `98f1985b7`) and emitted every code entry with `codegen/entry.ts` `emitEntry`. The scripts are in the scratchpad (`count.mjs`, `size.mjs`). Sizes are the emitted entry bodies only, without tables, `lines` or the runtime.

| Measure | Value |
| --- | --- |
| Function-table entries | 1871: 1583 code, 288 extern |
| Code entries that are generic instances (name has `<…>`) | 1160, of 153 generic declarations or nested bodies |
| Entry modes | 1579 `simple`, 4 `live` |
| Emitted JS, all code entries | 2,063 KB raw, **89.2 KB brotli** |
| Of which generic instances | 1,755 KB raw (85%), 66.5 KB brotli (75%) |
| Non-generic entries alone | 308 KB raw, 24.8 KB brotli |
| One copy per generic (its largest), no dictionaries | 271 KB raw, 28.3 KB brotli |
| **Ceiling: non-generic + one copy per generic** | **50.6 KB brotli**, so at most about 38.6 KB brotli (43%) saved |

The ceiling is optimistic. It counts no dictionary data, no adapters, and assumes field loops collapse, which they do not (§1.3). Brotli already folds much of the duplication, so raw savings (2.06 MB to 0.58 MB) overstate the wire savings.

Largest families (bytes raw, copies, mean per copy) and why each is concrete today:

| Generic | Raw | Copies | Mean | What keeps it concrete |
| --- | --- | --- | --- | --- |
| `views.build.draw` (nested in `build<C: { [_]: FormNode & Inert }>`) | 244 KB | 20 | 12.2 KB | a keyed shape and a field loop `for k, c in ...self.cases` (`examples/FormBuilder/forms/views.ista:329-342`), unrolled per field |
| `json._fromJson` | 163 KB | 47 | 3.5 KB | derived codec, written per type (`src/stdlib/json/json.ista:67-72`) |
| `json.Optional.fromJson` | 95 KB | 24 | 4.0 KB | `T: Decodable`, a static requirement `T.fromJson` |
| `model.read` | 89 KB | 40 | 2.2 KB | `T: Inert` (a marker), `S: { [_]: FormNode }`, `R: FormNode & Inert` overloads (`forms/model.ista:82,133,261`) |
| `json.encode` | 78 KB | 109 | 0.7 KB | `T: Encodable`, one method `toJson` (`json.ista:35-38`) |
| `json.Array.fromJson` | 74 KB | 16 | 4.6 KB | `T: Decodable` |
| `model.load` / `model.seen` | 70 / 54 KB | 40 / 40 | | as `model.read` |
| `json._toJson` | 49 KB | 58 | 0.8 KB | derived codec |
| `computed.*` (`source`, `set`, `read`, `_computed`) | ~95 KB | 21–43 each | ~0.5–1.2 KB | **`T: Inert` only**, a marker trait with no requirement (`examples/FormBuilder/computed.ista:40-68`) |

Three different causes stand behind the copies, and dictionary passing addresses only one of them:

- **Marker conditions** (`Inert`, `Sendable`): no witness to pass. Idea 1 (generalize stenciling) removes these without any run-time argument.
- **Derived codecs** (`_toJson`, `_fromJson`): code written per type from its layout. Idea 3 (table-driven native codec) is the matching fix.
- **Real trait methods and shape entries** (`encode`, `Optional.fromJson`, `FormNode`, `{ [_]: … }`): only these need dictionaries.

## 1. Today's pipeline for a constrained generic

### 1.1 Checker: requirement calls and witnesses

- A call inside a generic body is either a `function` call or a `requirement` call (`src/compiler/checker/surface/calls/resolved-call.ts:17-31`):
  > "`requirement`: a function a constraint requires, on one of the calling function's own type parameters, such as `op_add` under `T: Addable` … Which function it is depends, for a type parameter, on the caller's instantiation: the `witnesses` of the call that made it"
- **Witnesses** are kept per type parameter, per trait bound, in the trait's requirement order (`resolved-call.ts:98-104`):
  > "`export type Witnesses = ReadonlyMap<TypeBinder, readonly (readonly Witness[])[]>;`"

  A witness is a call or a field (`resolved-call.ts:94-96`):
  > "`| { readonly kind: 'call'; readonly call: ResolvedCall } | { readonly kind: 'field'; readonly field: string };`"

  So a getter requirement can be met by a stored field, read "as its type reads the field it has".
- **Requirement origins** are of four kinds (`src/compiler/checker/surface/calls/call-requirements.ts:10-14`):
  - `traitBound`, on a type parameter or an `any`;
  - `members`, a union through a trait;
  - `computed`, such as `T.Data` or `S["meta"]`;
  - `keyed`, a struct read by a key not known yet.
- **Closing** happens in one algorithm that both lowering and analyses use (`src/compiler/checker/surface/calls/witness-closing.ts:1-18`):
  > "Type arguments naming the instance's own parameters are substituted, and a call to a requirement becomes the witness the instance was given for it, closed inside the requirement's own instance, its binding composed with the call's"

  - `givenWitness` (`witness-closing.ts:279-300`) finds the witness by the bound's position among the parameter's `knownBoundsOf`.
  - `closedThrough` (`:248-257`) closes the witness inside the requirement's own instance.
  - `composed` (`:302-321`) maps the witness's binding onto the required function's. The witness may take more parameters than the requirement, each with a default, and its rest and pack are re-spliced.
- **Async adaptation.** A plain witness for an async requirement is turned into a dispatch (`witness-closing.ts:222-246`, `closedGiven`):
  > "`call` a dispatch where `met` is plain and the requirement async, since only an async entry returning its value makes the future it gives"
- **Reach** (`src/compiler/checker/rules/reach/index.ts:1-24`): every call a generic reaches, a requirement call included, plus each type's `dispose` and outcome codec, "which lowering's type table makes for each instantiation". The expansion rule and the opaque-parameter analysis both read this.

### 1.2 Lowering: one instance per type arguments; witnesses are not in the key

- What an instance is (`src/compiler/lowering/tables/instances/index.ts:4-5,13-15`):
  > "An instance is a declaration with concrete type arguments and the concrete witnesses of its constraints (§8.2)… Two instances are one entry when their key is: the declaration and its arguments' types. Witnesses are coherent (§8.2), the same for the same types wherever they are found, so the types decide them."
- The key (`src/compiler/lowering/tables/instances/instance-keys.ts:70-73`):
  > "`return \`${keys.declaration(instance.declaration)}<${typeArguments.join(',')}>\`;`"

  **Witnesses are not part of the key.** Coherence makes them a function of the type arguments (`witness-closing.ts:17-18`).
- Closing a call within an instance (`src/compiler/lowering/calls/closed-calls.ts:43-55`, `closeCallWithin`) gives one of two results:
  - a `function` call, which `calls/emit-call.ts:107-126` emits as a direct `call {callee: {kind:'function', function}}`, or as an inline `primitive` op for an operator extern (`emit-call.ts:117-120`: "A primitive operation's extern … is that operation, written inline, never a call");
  - a `dispatch` on an `any`/union value (`closed-calls.ts:162-182`).
- A witness call fits arguments and result as a function value fits its type (`src/compiler/lowering/calls/fitted-calls.ts:1-9`). This is the per-(witness, requirement) adaptation spec §8.2 asks for: "A witness fits the requirement's function type as any function value fits one (§6.4)".
- **Stenciling today** (`src/compiler/lowering/tables/instances/stencils.ts:1-12`):
  > "an instance is keyed, and lowered, with each type argument its declaration's code uses only opaquely … replaced by the stand-in for that argument's representation … (Go's GC-shape stenciling, with the representation as the shape)… Witnesses are left as they are: an opaque parameter is constrained by nothing."
- What makes a parameter non-opaque (`src/compiler/checker/rules/parametricity/opaque-types.ts:89-110`, `isConstrained`):
  > "`parameter.isPack || standsForOneMember(…) || traits.length > 0 || shape !== undefined || (holding … fieldsOf(holding) !== undefined …) || own.some(other => … traits … names(type, parameter))`"

  **Any trait bound, even a marker with no requirement (`Inert`), makes the parameter concrete.** That is the `computed.*` and `model.*` copies in §0.
- The Definition decision says so outright (`docs/arch/definition.md:41`):
  > "Generics | **Compiled per instantiation, shared per representation** … | **Rejected:** Runtime type descriptors and dispatch; an entry per type argument everywhere … sharing per JS lifetime class …, which a native backend … couldn't run."

  Spec §8.1 (`docs/spec/08-generics-and-traits/01-generics.md:66`) states it as language:
  > "A generic function or type is compiled once for each set of concrete type arguments it is used with, so every call has a fixed target and the runtime never needs types to make one (§8.2)."

  **Dictionary passing changes a spec sentence and a recorded decision, not only code.**

### 1.3 Shape entries (`S: { title: String }`)

- Spec (`docs/spec/08-generics-and-traits/06-shapes.md:11`): a shape names stored fields, "met by a struct storing the fields … with any other fields beside them", so **width is open**. A struct's fields are laid out in name order (`docs/arch/definition.md`, Values). The same entry `title` therefore sits at a different position in different `S`.
- `opaque-types.ts:101`: `shape !== undefined` makes the parameter concrete, so every `S` is its own instance.
- **`x.title` becomes a literal field index for each instance.** The path:
  - The checker types a field on an open type as a `named` read (`src/compiler/checker/types/traits/fields/field-reads.ts:145-158`).
  - The flow IR makes it `{ kind: 'step', step: { kind: 'field', of: read.on, name: read.name } }` (`src/compiler/checker/rules/flow/build/places.ts:226-227`).
  - Lowering substitutes the concrete type and finds the position by name (`src/compiler/lowering/flow/places/parts.ts:122-126,267-294`: "at its position in the layout the instantiation made").
  - Codegen writes `` `${dst} = ${src}.fields[${i.field}];` `` (`src/codegen/instructions.ts:249`).
- **The witness of a getter requirement met by a stored field is a field name.** `{ kind: 'field', field: name }` (`src/compiler/checker/resolution/conformance/witnesses/meetings.ts:132-136`). Lowering turns it into a position for each concrete type (`src/compiler/lowering/values/required-fields.ts:42-55,70-76`).

  Under dictionaries, a shape entry or field witness becomes a slot holding either a **field position** (data) or a **getter closure**. Alternatively it is found **by name through the value's `type`**, as natives already do (`src/definition/values/declared-values.ts:80-91`, `fieldValueOf`: "`const declared = types[value.type]` … `fields.findIndex((each) => each.name === name)`"). That caveat is in §1.4.
- Field loops over a shape's fields (`for k, c in ...self.cases`) are unrolled per field at compile time. Lowering records "the passes of the field loops it is lowered inside" in the body owner (`instances/index.ts:40-46`, `FieldPassStep`), and nested entries are keyed per pass (`instance-keys.ts:22-28`). The Definition gives "registers of a field loop's variable … one per pass's type" (`definition.md:39`). **A dictionary per `S` does not undo this.** It needs a run-time field iteration, which is a new feature and not a hidden argument.

### 1.4 Everything else that reads a type parameter at run time

The opaque analysis already lists, exhaustively by flow-IR kind, every operation that asks which type a value is of (`src/compiler/checker/rules/parametricity/flow-uses.ts`). It is the inventory a dictionary design must cover:

| Operation (flow-uses.ts) | Reads `T` when | Line |
| --- | --- | --- |
| `copy` with a non-exact fit | a conversion of parts naming `T` (rebuild per pair of types) | `:77-81` |
| `compute equal` | one side names `T` and the other doesn't | `:105-106` |
| `compute typeValue` | always ("The one value its type holds: a literal per instantiation") | `:110` |
| `make variant` | the variant's type isn't laid out opaquely (union order) | `:119` |
| `read` member/downcast/variantField/field/fieldRest step | the step's type names `T` | `:141-145` |
| `read required` (a getter or field a trait requires) | `on` names `T` | `:126` |
| branch `present` | `T ?? x`: presence depends on `T` | `:165` |
| branch `is` (variant, downcast, member tests) | the tested type names `T` | `:166`, `:175-180` |
| branch `transient` | **always** ("A `transient` variable, one per instance (§7.1), keeps every parameter concrete") | `:169`, header `:14` |
| calls (`call`, `callValue`) | judged through reach: the callee's parameter must be opaque too, and a requirement call naming `T` is concrete (`opaque-parameters.ts:169-186`) | |

`opaque-types.ts:1-14` adds layout reads: a parameter inside a union ("whose variants are ordered by their members' types"), an `any`, a computed or recursive type, a meet or difference, a function type's pack or mark, or an `Instance` keeps it concrete.

Per run-time concern, how each is decided today. **(a)** generic over values at run time; **(b)** a type-index lookup; **(c)** a per-type entry, literal or witness.

| Concern | Today | Evidence |
| --- | --- | --- |
| Holder class (counted / in place / plain) | chosen by codegen per register type; equal within a representation, so **stencils already share it** | `src/codegen/instructions.ts:70-85` (`lifetimeOf(scope.types, entry.type)`, `hold`/`share`); `src/definition/tables/type-facts.ts:62-131`; stand-in check `stencils.ts:103-106`; test `stencils.test.ts:64-73` |
| Resource `dispose` | **(b)**, by the object's own type | `src/runtime/run/holders/disposal.ts:74` (`seams.disposeOf(object.type)`), `src/runtime/run/run.ts:160` |
| Shared-struct `dispose` | **(c)**, written into the `cell(...)` call where built, then carried by the cell | `instructions.ts:262-264`, `src/runtime/run/objects/cell.ts:15` |
| `dispose` and codecs as calls a generic reaches | per instantiation; they keep a parameter concrete | `src/compiler/checker/rules/reach/index.ts:12-16` |
| `==`, map keys | **(a)** structural, never compares types; only `t == 5` (one side `T`) fits per instance | `instructions.ts:251`; `src/definition/values/equality.ts:10-13`; `src/compiler/lowering/flow/operations.ts:302-310`. No `Equatable` trait exists (`04-built-in-traits.md`) |
| Union build, narrowing, `is`, `match` | **(c)**: variant numbers come from members sorted by table key, so an index depends on the instance | `src/compiler/lowering/tables/type-table/index.ts:202-211`; `values/members/holdings.ts:187-193`; `switch` on `.variant` (`instructions.ts:282-288`); stand-ins refused in layouts (`type-table/layouts.ts:109-116,200-203`) |
| Codecs | **(c)**: one synthesized `_toJson`/`_fromJson` entry per type; inside generic code, a witness call; no generic walker exists | `synthesized/boundary/codecs.ts:1-10,44-63`; `codec-calls.ts:23-34`; `src/stdlib/json/natives.ts:3-4` ("Everything that walks a typed value is compiled code"); `Instance<T>` outcome encoder **(b)**: `src/runtime/run/capabilities.ts:60` |
| Printing, interpolation, logs | **(c)**: `${x}` desugars to `x.toString()`, a `Stringable` witness; `log.debug<F: Encodable>` calls `json.encode` | `src/compiler/checker/constructs/desugaring/templates.ts:7-10`; `src/stdlib/log/log.ista:16-17` |
| `typeValue`, `T(x)`, `Default` | **(c)**: a literal constant per instance; `T(x)` is the static `T.from`, `default` the static `Self.default` | `lowering/flow/operations.ts:97-102`; `04-built-in-traits.md` |
| Field loops | **(c)**: unrolled, "one per field of the struct an instantiation made known" | `src/compiler/lowering/flow/layout.ts:4-6` |
| Struct literal of `S` | **(c)**: the concrete field order and type index | `src/compiler/lowering/values/struct-values.ts:46-58` |
| Conversion into `any` | **(c)**: the variant `anyVariant(to, from)` gives; stand-ins refused | `values/members/holdings.ts:174-176`; `type-table/index.ts:233-246` |

**Which values carry a type index** (`src/definition/values/values.ts:30-55`):

- Yes: struct, variant (enums, unions, `any`), extern value, resource (`src/runtime/run/objects/resource.ts:9`).
- No: tuple, array, map, closure, primitive.
- Caveat (inference, untested): codegen takes the index from the destination register's type (`instructions.ts:165-171`, `builtType`). So a `Box<T>` built inside a shared instance carries the stand-in instantiation's entry (`Box<_Handle>`), not the caller's `Box<Foo>`. `equality.ts:10-13` tolerates this, but a run-time lookup of behaviour by `value.type` (option B) would see the stand-in.

## 2. What a run-time witness argument needs, layer by layer

### 2.1 Definition IR

- **Function values exist.** `closure {dst, function, captures}` is at `src/definition/instructions/data.ts:77-82`, and `currentClosure {dst}` at `:84-85`. A named function used as a value is a `closure` with no captures (`src/compiler/lowering/flow/operations.ts:166-169`).
- **One `call` instruction**, direct or through a value (`src/definition/instructions/calls.ts:23-42`):
  > "`z.strictObject({ kind: z.literal('function'), function: functionId }), z.strictObject({ kind: z.literal('value'), register }),`"

  Async versus simple is not part of the call (`calls.ts:11-12`): "the instruction is the same, the callee's entry saying which it is".
- **Constants can hold closures**, with captures. `constants: z.array(value)` (`src/definition/tables/index.ts:65`) uses the value union, which includes `{kind:'closure', function, captures}` (`src/definition/values/on-disk.ts:88-95`). Lowering already writes them (`src/compiler/lowering/tables/constants.ts:76-86`). Validation checks the function index and refuses only handles (`src/definition/validation/references.ts:175-178`).

  **So a static dictionary, a tuple of closures in the constant pool, is representable today with no new IR.**
- Function types carry no mode (`src/definition/tables/types.ts:36-44`; `definition.md:62-63`): "A function type carries no mark, so the run holds every async call it starts to the rule".
- Register order is "its parameters first, then the closure's captures, then the rest" (`src/definition/tables/functions.ts:8-9`). A hidden dictionary parameter is one more parameter. No new register class is needed.
- **Not found:** any validation that a `call`'s argument count or a `closure`'s capture count matches the callee. Hidden parameters get no safety net from the validator.

### 2.2 Codegen

- The calling convention (`src/codegen/calling-convention.ts:2-4,12-21`): async entries are `f<i>(frame)`, plain entries `f<i>(...parameters, closure)`; `runsOnFrames(entry)` is `mode !== 'simple'`; `directCallArities = 3`.
- A direct call is chosen statically by the callee's mode (`src/codegen/instructions.ts:176-184`): `start(i, [...])` for async, `f${i}(..., undefined)` for simple. V8 can inline the latter.
- A call through a value goes through `callValue${n}(callee, …)` for 3 or fewer arguments, else `callValue(callee, [...])` (`instructions.ts:161-165,315-321`). The run decides the mode.
- A closure is a plain object, `{ kind: 'closure', function: N, captures: [...] }` followed by `hold(rN)` (`instructions.ts:241-246`). A simple entry unpacks captures in its prologue (`src/codegen/entry.ts:103-106`).
- Per-entry size is driven by:
  - one line per instruction;
  - `for(;;) switch(pc)` whenever there are jumps;
  - in async entries, the whole register list saved at every `park`;
  - a `try/catch unwound(...)` wrapper when counted registers exist (`entry.ts:51-54,79-81`);
  - `hold`/`letGo` per counted or in-place register.

  Measured median entry: 713 B raw; mean 1.3 KB (§0).

### 2.3 Runtime

- The fast closure path is in `src/runtime/run/compiled/closure-calls.ts:23-28,63-66`: the arity table is `Int16Array.from(functions, entry => code && !runsOnFrames ? parameters.length : -1)`, and the entry runs directly only on an exact arity match. Otherwise the call goes to `Run.callValue`, which dispatches by the callee's mode at run time (`src/runtime/run/run.ts:194-215`).
- **The caller of a function value need not know the callee's mode statically.** Async starts are checked at run time against the call rule (`src/runtime/run/executions/executions.ts:77-81`, `mayCall`). A mismatch is an `unreachable`, i.e. treated as a lowering bug.
- Frames are positional register arrays (`src/runtime/run/objects/execution.ts:45-53`). Starting an execution copies arguments and then captures into registers (`executions.ts:94-101`).

### 2.4 Persistence

- A frame persists `function` (an index), `parkedAt`, `registers`, `closure` and `given` (`src/runtime/host/instances/snapshot/format.ts:56-67`). Closures persist as values (`on-disk.ts:88-95`; `snapshot/write.ts:208,221-229`).

  **A dictionary held in a register, a capture or `given` persists through the existing closure path unchanged.**
- Snapshots are pinned to their Definition by hash (`format.ts:124`; `src/runtime/host/durable-world.ts:222`; `definition.md:30`: "An instance stays pinned to its original hash"). Restore checks only that the frame fits its entry (`src/runtime/host/instances/snapshot/restore.ts:283-305`, `fittingEntry`: async code, `parkedAt` a park, equal register count).

  **Not found:** any migration between Definitions (a grep for `migrat|upgrade` finds only the extern host-key note). Changing instance keys or entry layouts therefore affects only new deployments. A running instance keeps its old Definition.
- **Transients are keyed by entry index.** The codegen is `sharedTransient(${scope.index}, ${i.dst})` (`instructions.ts:287-288`). The snapshot keeps `transients: [{function, register, cell}]` (`format.ts:67-70`). Spec §8.1 (`01-generics.md:23`): "A transient variable uses every type parameter of its function, since each instance holds its own (§7.1)". If one entry served several instantiations, their transients would merge. Either a function holding a transient stays per instance, as the opaque analysis already enforces (`flow-uses.ts:169`), or the transient key gains the dictionary, which changes the snapshot format.

### 2.5 Waits and kinds

- The mode rule (`src/compiler/lowering/functions/modes.ts:2-5,17-22`):
  > "an entry whose body may wait runs in its function's kind (§9.1), concrete in every instance, since a function generic over its mark is compiled once per mark … one whose body never waits is simple"

  It is applied per instance through `instanceKind` (`src/compiler/lowering/functions/frames.ts:70-75,127`).
- **A witness's async-ness can vary per type.**
  - `trait Awaitable<T> { type Mode in Persistence; Self.Mode fn onAwait(...) }` (`src/stdlib/prelude/prelude.ista:56-58`).
  - Requirement marks (`docs/spec/09-marks/03-requirement-marks.md:13`): "`K fn produce(self: Self) -> Future<Int, K>` … or `Self.Mode fn onAwait(…)`".
  - A plain witness of an async requirement is adapted (`witness-closing.ts:222-246`).

  Mark parameters already stay concrete (`opaque-types.ts:80-110`: "a mark's (`in`)"). So with marks kept in the key, a dictionary for a given entry has one kind for every slot whose mark the key fixes. A slot whose mark is `Self.Mode`, an associated type, varies with `T` and must either be keyed too or be called only through `callValue`, which tolerates both modes.
- A dictionary slot called through `callValue` loses the static `start`-versus-call choice. That costs per call, not correctness (`run.ts:200-208`).

### 2.6 Ownership verifier and lifetimes

- The verifier (`src/definition/validation/ownership.ts:10-18,146-155`) exempts borrowed and transient registers. `closure` and `call` produce owned values, and `currentClosure` a borrowed one. Parameters are borrowed by lowering convention (`src/compiler/lowering/functions/frame-variables.ts:80-91`), not by a verifier rule.

  **A hidden borrowed dictionary parameter needs nothing new.** Capturing it in a lambda copies it through the existing `copy`/`take` path.
- Function types are always `counted` (`src/definition/tables/type-facts.ts:42-43`). A dictionary built at run time costs `hold`/`letGo` traffic. A constant one does not, since constants are shared pool values.
- The checker's lifetime analysis sums a generic callee per call site with "the witnesses that site gives" (`witness-closing.ts:3-6`; `src/compiler/checker/rules/lifetimes/summaries/dispatch.ts:1-17`). It is compile-time and unaffected by how witnesses travel at run time.

## 3. How mature systems do it, and the one idea each offers here

| System | Mechanism | Idea applicable here |
| --- | --- | --- |
| **Go 1.18+** (GC-shape stenciling with dictionaries) | One body per GC shape (all pointers share one shape). A hidden first argument points to a **static, read-only dictionary** built at compile time per instantiation: type descriptors, itabs for method calls, and **sub-dictionaries** for the generic calls the body makes. Method calls through a type parameter become indirect, which defeats inlining (the documented regressions of Go 1.18 generics). | Dictionaries are **compile-time constants**, one per today's instance. Here that is a tuple of closures in the constant pool (§2.1), with sub-dictionaries as nested constants. Istalang rejects polymorphic recursion (§4.6), so every dictionary is finitely enumerable at compile time, exactly Go's situation. |
| **Swift** (witness tables + value witness tables) | Unspecialized generics get **type metadata** (whose value witness table gives size, copy and destroy) plus a **protocol witness table** per conformance, as hidden arguments. Associated types are reached through the witness table. Specialization is an optimizer pass (`@inlinable`, `@_specialize`). | Separate **layout and lifetime witnesses** (Swift's value witness table) from **method witnesses** (protocol witness table). Here representation stencils already play the value-witness role: lifetimes are decided by representation, statically. So only the method table needs passing. Associated types become dictionary entries (a sub-dictionary for `T.Data`). |
| **.NET** (shared generics over `__Canon`) | Reference-type instantiations share one body. Value-type instantiations are specialized. Shared code finds what it needs through a **generic dictionary**, reached from the `this` method table or a hidden instantiation argument, with lazily filled slots. | Specialize primitives and share everything else. Stencils already give a primitive representation its own entry (`stencils.ts:6-7`: "A primitive stands for its own representation"). So `T = Int` keeps static witnesses and inline primitive ops, and only `counted`/`inPlace`/`handle`/`tag` stencils take a dictionary. That avoids the worst per-call cost (§4.1). |
| **Rust / C++** (full monomorphization) | Every instantiation compiled. Code size is fought with identical-code folding (linker ICF, LLVM MergeFunctions), the "non-generic inner function" idiom, and `dyn Trait` where size matters. Rust's experimental polymorphization (`-Zpolymorphize`) was removed in 2024 after years of limited payoff. | **Identical-entry folding.** Many instances may already emit byte-identical bodies once types are erased to representations. Folding entries whose lowered code is equal after erasing type references is a codegen-only, zero-semantics change. Measure it before dictionaries (§5, option D). |
| **Haskell (GHC)** | Type classes desugar to **dictionary records** passed as ordinary arguments. An instance with a context (`instance Show a => Show [a]`) is a **dictionary function** building a dictionary from sub-dictionaries, which makes polymorphic recursion work. `SPECIALIZE` and worker/wrapper restore speed where it matters. | A constrained witness (`toJson<T: Encodable>(self: Array<T>)`, `src/stdlib/json/json.ista:116`) is a dictionary function: `Encodable` at `Array<X>` is a closure of the shared `toJson` **capturing `X`'s dictionary**. That is a closure constant with captures, which the IR already holds (§2.1). |
| **OCaml** | A uniform boxed representation makes parametric code need nothing. Ad-hoc polymorphism goes through explicit modules and functors (first-class modules as dictionaries); modular implicits were never merged. | Representation uniformity is what stencils already exploit. OCaml shows that explicit "pass the module" is the user-level fallback the spec already names: "it passes a function value instead (§6.4)" (`02-traits.md`, Coherence). |

**Type-descriptor passing** (pass the run-time type index and look up behaviour in `definition.types`):

- What exists:
  - Struct and variant values carry their type index in memory. Codegen builds `{ kind: 'struct', type: …, fields: [...] }` and `{ kind: 'variant', type, variant, fields }` (`src/codegen/instructions.ts:196-205`).
  - Run objects know their type for `dispose` (`src/runtime/run/holders/disposal.ts:33-34`: "`disposeOf: (type: number) => number | undefined`").
  - Natives get "the type entry its declared result names and its type arguments … the Definition's types" (`docs/arch/architecture.md:535`, the `Natives` seam).
  - So the types table is already a run-time artifact.
- What it would buy: field lookup by name for shape entries; table-driven codecs (idea 3); `==` and map keys, which are already generic over values (`definition.md` Values: "Neither compares a value's instantiated type").
- What it cannot do alone: map a type to a **user-written witness** of a trait. That needs a (requirement, type) → function table in the Definition, i.e. a witness table. Primitives, tuples, arrays, maps and closures carry no type index (§1.4). A value built in a shared instance carries the stand-in's entry, not the caller's. Static requirements have no value at all. So a value-carried descriptor is not enough, and an explicitly passed type index would be needed.
- Its closest existing relative is the `any` dispatch entry (§4.5), which already maps a value's own type to its witness by switching on the variant.

## 4. Risks

### 4.1 Performance per call

- Today a witness call is a direct `f${i}(…)` that V8 may inline, or an inline primitive op for operators (`emit-call.ts:117-120`). Through a dictionary it becomes `callValueN(callee, …)`: an arity-table read, an `entries[index]` load, and a call site that sees every instantiation's witness, so it goes megamorphic and is not inlined.
- `sum<T: Addable>` over an `Array<Int>` would turn each `+` from one `bigint` add into a runtime-helper call. Keeping primitive representations specialized (the .NET rule, §3) avoids exactly this.
- A hidden parameter raises arity. Calls with more than 3 arguments fall off the `callValueN` fast path into the array path (`calling-convention.ts:21`). Direct calls to a shared entry with a dictionary stay direct (`f${i}(…, dict, undefined)`), so only witness invocations pay.
- Emitted entries are `for(;;) switch(pc)` state machines whenever they jump (`entry.ts:40`), so V8 inlines little of them today anyway. The relative loss is smaller than in Go or Swift. (Inference; not measured.)

### 4.2 Generic or constrained witnesses (nested dictionaries)

- Constrained witnesses exist in the std: `toJson<T: Encodable>(self: Array<T>)`, `toJson<T: Encodable>(self: T?)`, `toJson<K: Stringable, V: Encodable>(self: Map<K, V>)`, `Array.fromJson<T: Decodable>`, `Optional.fromJson<T: Decodable>` (`src/stdlib/json/json.ista:116-125,164-173`). Each needs a sub-dictionary.
- A caller's parameter passed on to a callee's bound is met "by its functions alone" (`src/compiler/checker/resolution/conformance/conformance.ts:320-333`, `throughRequirements`). At run time that is a sub-dictionary projected from the caller's.
- **Generic requirements** (`fn map<U>(self: Self, …)`, `docs/spec/08-generics-and-traits/02-traits.md`, "Generic requirements") cannot be a plain closure: function values are not generic. Not found in the std (a grep of `trait` bodies for `fn X<` in `src/stdlib` finds none). Such a slot would need a dictionary-taking entry, or the requirement keeps its generic concrete.

### 4.3 Default methods, associated types, static functions, getters

- **Default methods: none.** "A trait is a named set of functions … It stores nothing" and "A required function has no defaults, since each type meeting the trait could give another; the function meeting it may have more parameters, each with a default, which it computes when called through the trait" (`02-traits.md`). A witness's extra defaulted parameters are bound statically by `composed` (`witness-closing.ts:302-321`). A dictionary slot must therefore hold the witness **already adapted** to the requirement's signature (defaults, rest, variance fits, async), i.e. a wrapping entry per (witness, requirement), not the bare witness.

  The adaptation exists as the `wrapping` conversion entry, "a function of type `from` wrapped as one of `to`" (`instances/index.ts:96-104`). Reuse it rather than writing a third adapter.
- **Associated types: yes**, with bounds, member bounds (`type Mode in Persistence`) and kinds (`02-traits.md`, "Associated types"). `T.Data` is a type only an instantiation decides; requirement calls on it are `computed` origins (`call-requirements.ts:52-69`). A dictionary needs a sub-dictionary per associated type with a bound, and the layout of `T.Data` registers is per instantiation unless it too is used opaquely.
- **Static requirements** (`T.zero()`, `T.fromJson(...)`, `Default`, `Parsable`): no receiver, so no value-carried descriptor can find them. They need a passed dictionary or type index. Type-descriptor passing from values alone fails here.
- **Getter requirements met by a field** (`Witness` kind `field`): either a field-read slot (a getter closure) or a field index in the dictionary. Shapes need the same (§1.3).

### 4.4 Marks and kinds

See §2.5. Mark parameters must stay in the key. Slots whose mark is an associated type (`Self.Mode`) vary per type.

### 4.5 Trait objects: the existing dynamic dispatch, and whether to reuse it

- Representation (`definition.md:42`): "**An enum per `any` type**, one variant per type converted into it; a call through a trait switches to that type's function … | Rejected: A vtable carried with each value."
- The dispatch entry (`src/compiler/lowering/synthesized/trait-objects.ts:1-30,71-109`):
  > "what uses it through its traits switches over every variant, calling the function each type meets the trait with … Every entry switching over an `any` type's variants is a closing entry: written once lowering reached every type converted so far, and again when it reaches another."
- It is a **closed world**: `entries.ts:7-14` and spec §8.3, "Which types an `any` type holds is decided over the whole program".
- Can dictionary passing reuse it?
  - A dispatch entry already is "call `required` on whatever type this value is", written once per (any type, requirement), switching on `value.variant`. A shared generic could box its `T` into `any(Trait)` and call the dispatch entry. That needs no new mechanism, but costs a box per value and a switch per call, and fails for static requirements (no value) and non-object-safe traits (`any(Comparable)` is an error, §8.3 Object safety).
  - The inverse also holds: if dictionaries exist, an `any` value could become (value, dictionary). That is the rejected vtable, and it would remove the closing-entry machinery (`tables/function-table.ts` rewrites).
  - **DRY point:** the program would then have three ways to call a witness: static closing (`witness-closing.ts`), enum-switch dispatch (`trait-objects.ts`), and a dictionary slot. A design should state which two survive.

### 4.6 Recursion and polymorphic recursion

- Polymorphic recursion is a compile error (`01-generics.md:66`: "`f<T>` calling `f<Array<T>>` … is therefore a compile error"; `src/compiler/checker/constructs/declarations/expansion/functions.ts:1-20`).
- **So every dictionary a program needs is finite and enumerable at compile time.** Static constant dictionaries (Go) suffice, and run-time dictionary construction (Haskell) is never required.
- Plain recursion `f<T>` → `f<T>` passes its own dictionary through. Mutual recursion inside a strongly connected component is already closed together by `callee-closure.ts`.
- Dictionary passing would make polymorphic recursion *implementable*. Lifting the error is a spec choice, not a requirement.

### 4.7 Closures, equality and identity

- A closure compares by "the body its entry runs" and its captures (`definition.md` Values; `src/definition/values/equality.ts:5`).
- A lambda inside a shared generic would capture the dictionary. Two closures of different instantiations would then differ by that capture. Today they are different entries with the same `body` and compare by captures, so results agree only if dictionary values compare equal exactly when their instantiations behave alike. A constant dictionary per instance does that by construction. (Inference.)
- Transients (§2.4) and `typeValue` (`flow-uses.ts:110`) are per-instance identities a shared entry must not merge.

### 4.8 Validation and debuggability

- No validator checks call arity (§2.1). A missed hidden argument shows up as `undefined` at run time.
- Entry names spell stand-ins as parameters (`instance-keys.ts:75-90`), so traces from a shared entry no longer show the concrete `T`, unless the dictionary carries a name.

## 5. Options (no recommendation here)

| | Option | What it changes | Covers | Does not cover | Main cost |
| --- | --- | --- | --- | --- | --- |
| A | **Static dictionaries** (Go): a shared entry per (declaration, representations, marks) takes a hidden dictionary parameter; each dictionary is a constant tuple of adapted witness closures plus sub-dictionaries, one per today's instance | `isConstrained` stops counting traits; lowering writes dictionary constants; `closeCallWithin` emits `call {kind:'value'}` on a dictionary slot; spec §8.1 sentence; `definition.md` Decisions | trait methods, static requirements, constrained witnesses, associated types (as sub-dictionaries) | field loops; unions or `any` of `T`; `is`/narrowing on `T`; `typeValue`; transients; conversions of parts naming `T` (all still concrete per flow-uses) | indirect calls; adapter entries; IR still a closed world |
| B | **Type-descriptor passing**: a hidden type index; a Definition witness table (requirement × type → entry) and field tables in `types`; runtime helpers look up | new Definition table; runtime lookup helpers; codecs and shape reads table-driven | shape field reads by name, codecs (idea 3), `typeValue`, static requirements | user witnesses still need the new table; primitives need passed indices; every lookup is a runtime map read | the IR stops being "every call has one target"; a native backend must implement the lookups |
| C | **Box into `any` and reuse dispatch entries** | no new IR; generic code converts `T` to `any(Trait)` | object-safe trait methods | static requirements, non-object-safe traits (`Comparable`), shapes | an allocation per value, a switch per call; closing entries grow |
| D | **Identical-entry folding** at codegen (Rust/C++ ICF): fold code entries whose instructions are equal once type references are erased to representations | codegen or a post-lowering pass; `functionKeys` keep their numbers, only bodies dedupe | any copies that are already identical modulo types | copies that differ in witness targets | none semantic; payoff unknown until measured |
| E | **Narrow the causes first**: marker traits stop making parameters concrete (idea 1), codecs go table-driven (idea 3), then measure what remains for A | `opaque-types.ts` `isConstrained` | `computed.*`, `model.*` on `T: Inert`, `_toJson`/`_fromJson` | real trait methods, shapes | small |

## 6. Recommendation

- **Order: E, then D measured, then A restricted to non-primitive representations.**
  - In the FormBuilder sample, the largest families stay concrete for reasons A does not touch: field loops, derived codecs, and marker-only bounds (§0).
  - E removes the marker and codec copies without any run-time mechanism.
  - D is free of semantics.
  - A is the right shape for the remaining real-trait copies (`json.encode`, `Optional.fromJson`, `Array.fromJson`, `FormNode` methods). Constant dictionaries match Istalang's closed, finite instantiation set (§4.6), persist and compare without new machinery (§2.1, §2.4), and need no verifier change (§2.6).
- **Keep primitives specialized** (.NET), so numeric generics keep inline ops.
- **Build A's dictionary slots from the existing `wrapping` conversion entries.** Decide up front whether `any` dispatch is re-expressed through dictionaries (one mechanism) or kept as the closed-world switch (two mechanisms, stated and bounded).
- **Do not pursue B** for user witnesses: it re-adds the run-time type dispatch the Definition decision rejected, and gains over A only where idea 3 already applies.

## 7. Code-quality problems passed on the way

1. **Three adapters fit a witness to a requirement's function type.** Spec §8.2 calls this one concept: a witness fits "as any function value fits one (§6.4)". The code has three places doing it:
   - `calls/fitted-calls.ts` fits a static witness call's arguments and result;
   - `synthesized/trait-objects.ts` `memberCalled` converts a dispatched result "apart, since it awaits between its call and the conversion" (`fitted-calls.ts:7-8`);
   - `functions/fits/` `wrapping` entries wrap a function value of one type as another (`instances/index.ts:96-104`).

   A dictionary slot would need a fourth unless it is built on `wrapping`. Worth checking whether the first two can be expressed as a `wrapping` entry.
2. **The `dispatch` entry kind means two things.** It is a run-time switch over an `any` or union's variants, and also "the static call of a plain witness through an async requirement" on a concrete type (`synthesized/trait-objects.ts:14-18`; `witness-closing.ts:222-246` rewrites the requirement to a `members` origin to get there). That is the punning AGENTS.md forbids ("one representation per meaning"). An async adapter is its own meaning and could be its own entry kind, or a `wrapping` entry.
3. **No validation of call arity or closure capture count against the callee** (§2.1, not found in `src/definition/validation/`). Hidden parameters, or any calling-convention change, get no load-time safety net; a mismatch shows up as `undefined` at run time.
4. **Transient identity hangs on the function index.** The codegen is `sharedTransient(${scope.index}, ${i.dst})` (`codegen/instructions.ts:287-288`), and the snapshot `transients[{function, register}]` (`snapshot/format.ts:67-70`). The language says a transient is per instance (§8.1, `01-generics.md:23`). The link holds only because no entry serves two instances with transients. That rule lives in the checker (`flow-uses.ts:169`), far from the codegen relying on it. Any future sharing (stencils widened, identical-entry folding in option D) must re-learn it.
5. **Marker traits are counted as constraints.** `isConstrained` (`opaque-types.ts:89-110`) makes `traits.length > 0` concrete whether or not the trait has a requirement, so `T: Inert` or `T: Sendable` copies a function with no witness to pass. It is documented as conservative, but it is the largest avoidable cause of copies in the sample (§0, idea 1). The rule conflates "has witnesses" with "is constrained".
6. **Value type indices can name a stand-in (inference, untested).** A struct built in a shared instance takes its `type` from the register (`codegen/instructions.ts:165-171`), so it can name `Box<_Handle>`. Run-time code that reads behaviour by `value.type` (`fieldValueOf`, natives, `disposeOf` for resources) assumes the index is the value's own type (spec §8.3, "A value keeps its own type"). Nothing tests the boundary: no test in `stencils.test.ts` checks it.
7. **The Definition decision overstates "no run-time types".** `definition.md:41` rejects "Runtime type descriptors and dispatch", yet the runtime already looks behaviour up by type index:
   - outcome encoders (`runtime/run/capabilities.ts:60`);
   - resource `dispose` (`disposal.ts:74`);
   - fields by name (`declared-values.ts:80-91`).

   The real rule is "compiled code never dispatches on a type; natives and the run may read the table". The decision row should say so, or idea 3 and option B will each re-argue it.
8. **Closed-world rewriting of `any` entries.** Every entry reading an `any` type's variants is rewritten whenever another type is converted (`tables/entries.ts:7-14`; `type-table/index.ts:20-25`). This is the one place lowering mutates already-lowered output. Dictionaries (option A applied to `any`) would remove it. Keeping both mechanisms leaves this rewrite and a new run-time path side by side.
