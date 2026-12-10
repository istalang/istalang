---
description: raw research for bundle-shrink — derived codecs and what the types table carries, every JSON crossing and who needs it, every run-time read of the Definition, how starts are chosen, spec commitments on names and traces; read before planning a table-driven codec, a no-JSON boundary, a release build or `--start`
owner: toolchain
status: active
applies_to: compiler/lowering/synthesized/boundary, stdlib/json, runtime, codegen, live, cli/build
last_verified: 2026-12-09
last_updated: 2026-12-09
tags: [bundle-size, boundary, json, codecs, definition, starts, release-build]
---

# Boundary, codecs and run-time tables: raw findings

## Brief

WHY: We are planning to shrink what Istalang ships to a browser for a live program (examples/FormBuilder, start `/pkg/supplier.gen.supplierForm(...)`). Measured earlier: ~400 json functions reach the browser build, mostly from the host boundary (every value crossing a host extern or a start's args/outcome is JSON, converted by declared type, spec §17.4, docs/arch/boundary.md) and derived codecs synthesized per type as program code. Also the generated JS needs Definition tables at run time (types, functions incl. names/keys/arities/signatures, constants, starts; plus `lines` for traces). We need facts to plan: (a) a native table-driven codec and/or no-JSON in-process boundary, (b) a release build (no debug info, no names/keys, constants/arities baked into JS), (c) building from chosen starts only (`--start`).

Repo: /Users/arash/Projects/istalang/.work/bundle-shrink (TypeScript; read AGENTS.md; quality bar ~/.claude/skills/clean-dev/SKILL.md). Don't modify repo files; scratch in /private/tmp/claude-501/s/262210486205/scratchpad/boundary-scout/.

Answer with paths and quotes:
1. Codecs: spec (docs/spec/17-programs-and-the-host/, 19-standard-library json, Encodable/Decodable traits), src/compiler/lowering/synthesized/boundary/{codecs,encoder,decoder,codec-calls,host-externs,inbound,starts}.ts, src/stdlib json module + natives. What a derived codec does per type (struct, enum/variants, unions, optionals, lists/maps, differences `A - P`, defaults, Time/Decimal etc.), what is user-overridable, and where an overridden codec must win. Can a derived codec be expressed as one native driven by the Definition `types` table (does the table carry field names, variant tags, union members, element types, defaults)? What would remain program code.
2. The boundary: which values cross JSON where (host extern args/results, start args/outcome, persisted payloads in snapshots, delegate/jobs, logs). Who needs JSON: durable host, live host in browser (src/live/program.ts, src/runtime/program.ts startLive, src/runtime/host/boundary/*), CLI. Whether a live in-process host could receive plain values and what the spec/boundary.md commits to (quote it). Does the start outcome encoder run only at end?
3. Run-time table reads: every place runtime/codegen output reads the Definition at run time (src/runtime/run/**, src/codegen/**, src/live/**): which table fields, why (traces, snapshots, extern binding, arity, start param types, lifetimes, logs). Which are debug-only, which could be baked into emitted JS, which a non-persisting live run never needs (function keys? names?).
4. Starts: how lower() picks roots (main + every startable/`live` function; src/compiler/lowering/lower.ts, starts.ts), the CLI `ista build` (src/cli/commands/build.ts) options, and what selecting starts would need. Is there a debug/release notion anywhere today?
5. Spec-level: anything requiring names/keys at run time for a browser live run (panics' traces, errors shown to users)?

Write the full report (plus code-quality problems seen: duplication, double standards, missing seams) to /Users/arash/Projects/istalang/.work/bundle-shrink/docs/work/bundle-shrink/research-raw/boundary-and-tables.md, starting with this brief verbatim under "## Brief". Evidence, not opinions; explicit "not found". Final message: ≤40-line summary.

## Measurements (today, `supplier-demo.ista`)

Method: scratch vitest tests (outside the repo) compiling `examples/FormBuilder/supplier-demo.ista` through `supplierDemo()` (`src/live/bench-programs.test-kit.ts`), then `emitProgram`, `embeddedText`, `builtModule`; reachability walks `operandsOf(...).functions`, closure constants, `body`, and type entries' `dispose`/`encoder`.

What `ista build` writes (`builtModule`, `src/codegen/emit.ts`): `program(<embedded Definition text>, <JSON of {body, lines}>)`.

| Part of the built module | raw | brotli |
|---|---|---|
| emitted JS body | 2,087,358 | 91,780 |
| `lines` (JSON, 72,269 entries) | 581,669 | 62,307 |
| embedded Definition (hash + base64 avro) | 1,290,777 | 277,980 |
| …its avro bytes alone | 968,032 | 173,582 |
| whole module | 4,036,518 | — |

Inside the Definition (JSON of each part, as a proxy): instructions 4,329,881 raw / 117,767 br; registers 1,981,782 / 35,231; functions without instructions/registers 498,298 / 22,406; types 326,830 / 10,043; function names 157,227 / 11,286; `functionKeys` 41,905 / 14,875; modules (line starts) 24,249 / 6,543; constants 14,886 / 2,763; type names 35,276 / 2,124; extern keys 18,036 / 1,076.

Counts: 1,871 functions (1,583 code, 288 extern, 12 host externs); 1,579 code entries `simple`, 4 `live`, 0 `ista`; 1,083 types; 477 constants; 15 starts; 19 modules.

JSON code (all starts): `/std/json` is 593 of 1,871 entries; 372 code entries, 14,319 of 51,098 instructions (28%); 467,225 of 2,087,358 emitted body chars (22%). Breakdown: derived `_toJson` 58 entries / 1,244 instr; derived `_fromJson` 47 / 4,009; `json.encode<T>` 109 / 2,616; declared `toJson` 51 / 969; declared `*.fromJson` 94 / 8,504; other json helpers 60 / 986.

Extern entries: 218 of 288 are `/std/json._written<T>` (109) and `/std/json._remember<T>` (109), one per `encode<T>` instance.

Reach from `supplierForm`'s start alone (`function` + `encode`): 1,604 functions, 1,383 code, 41,516 instr (81% of all); `/std/json` 240 code entries / 6,867 instr; 57 derived codecs; 1,006 types; 435 constants. Of that json: reached from the boundary (host extern wrappers, the start entry, the start's encoder) 207 entries / 6,155 instr; from user code (`json.parse` / `json.stringify` in `/pkg/forms/views.build<…>.draw`, `/pkg/forms/model.setJson<…>`) 80 entries / 1,825 instr; boundary-only 160 / 5,042, user-only 33 / 712, both 47 / 1,113.

## 1. Codecs

### What the spec commits to

`docs/spec/17-programs-and-the-host/04-values-at-the-boundary.md`:

> Every value that crosses between the host and an instance has a declared type: extern constants, extern function parameters and results, and the arguments of an instance the host starts. Each crosses through its type's codecs, the `toJson` that `Encodable` requires and the `fromJson` that `Decodable` does (§8.4), so workflow code needs no reflection.

> **Derived codecs.** A struct, an enum, a tuple or a host type that declares neither function, in its own module or the `json` module, gets both from the compiler, and so do a literal type and a union of literals. A derived codec writes and reads each part through that part's own codecs, found as every trait's functions are (§8.2), so it is the same wherever the type is used. A type that declares one codec has the other neither derived nor otherwise, so it is never written one way and read another.

> **Codecs are pure.** Every value is written through `json.encode`, the json module's own codecs and the derived ones too, which gives the JSON it wrote before for a value written as the same type and unchanged since, so a `toJson` runs at most once per such value: one with effects would run fewer times than called. In a test (§18), where a mock may replace a codec, nothing is kept, so a mock sees every call.

Traits (`docs/spec/08-generics-and-traits/04-built-in-traits.md`): "`toJson(self) -> json.Json`, and `fn Self.fromJson(json: json.Json, path: String) -> Result<Self>` … each implies `Sendable`".

### Per type (mapping table of §17.4, and where it is written)

The checker decides a `DerivedForm` once per type key (`src/compiler/checker/rules/boundary/json-forms.ts`, model in `src/compiler/checker/surface/declared/json-form.ts`); lowering writes the body (`encoder.ts`, `decoder.ts`, dispatched by direction in `codecs.ts` `bodyWriters`).

| Type | Write (encoder.ts) | Read (decoder.ts) | Form source |
|---|---|---|---|
| struct, named or anonymous | `Json.Object` of non-skipped fields, key = `@JsonName` or name; keys sorted only when text is written | `_fields`, then per field `_field` (required) or `_hasField`/`_optionalField`; each through the field type's codec; `#construct` | `#record` |
| enum | branch per variant (`switch`), object with `_type` tag + fields | `_tag`, branch per variant name, else `_unknownVariant` | `#enum`; `variantTagKey = '_type'`; a field keyed `_type` → no form (`tagTaken`) |
| tuple | array via each element's codec | `_elements` (exact count), `_element`, `_elementPath` | `tuple` |
| literal / union of literals | base's codec of the literal | each base's codec in turn, compared with its literals, else `_notAmong` | `literalsForm` groups by base |
| `T?` (`T \| None`) | declared in json.ista: `fn toJson<T: Encodable>(self: T?)` | `Optional.fromJson<T>` | not derived; "Only an optional or a union of literals has a codec (§17.4)" (`union:` handler) |
| any other union | — | — | `noForm('union')` |
| difference `A - P` | as `A` (`form.type.of`) | `A`'s codec, then `branchOnMembers` refuses `P`'s members via `_notAmong` | `difference` |
| meet | side that has a form | same | `meet:` handler |
| host type (extern struct) | `_encodeHandle<T>` (native) | `_decodeHandle<T>` (native) | `#opaque` |
| `Array`, `Map`, primitives, `Unit`, `None`, `Never`, `Json` | declared in `src/stdlib/json/json.ista` (ista code) | declared, `Map` keys via `K.parse` | not derived |
| `Time`, `Duration`, `Decimal`, `Regex`, `Zone`, `DateTime` | declared beside the type via `json.encodeText` | `json.decodeText` (`T.parse`) | not derived |
| `@JsonBigInt` field | `_encodeBigInt` | `_decodeBigInt` | `#field` sets `codec` |
| `@JsonSkip` field | left out | field initializer (`initializer`) or `Default` witness call (`witness`) | `#field`, `skippedValueOf` |
| missing key | — | initializer: the row's fields entry (`fieldsCall` → `leavingOutIndex`) run after all supplied fields decode, as `{kind:'whenGiven'}` arguments; type admits `None`: `none`; else `_field` fails "missing" | `#missing`, `declaresDefault` |

Decoder banner (`decoder.ts`): "Omitted fields run their declared defaults through the fields entry after supplied members have decoded. JSON field presence is independent of the JSON value stored there."

### User-overridable

- Declaring `toJson`/`fromJson` beside the type or in the json module (`json-forms.ts` `#declaresCodecs`: declaring either leaves no form: "Declaring either leaves nothing derived, so no type is written one way and read another").
- `@JsonName`, `@JsonSkip`, `@JsonBigInt` on fields (`json-forms.ts` `#field`).
- Field initializers, a `Default` witness for skipped fields.
- `Stringable`/`Parsable` of map keys (`toJson<K: Stringable, V: Encodable>(self: Map<K, V>)`, `Map.fromJson<K: Parsable, …>`).
- Mocks in tests (§17.4 quote above).

### Where an overridden codec must win

- Every call site resolves the codec as a trait witness: `codec-calls.ts` `codecCall` → `checker.json.codecOf(type, direction)`; for `read`, `witnessCallAt(witnessesFor(site, type, traitBound), 0)`; for `write`, `json.encode<type>` (`writeThrough`) over the type's codec (`json-forms.ts` `codecOf`).
- Inside a derived codec each part goes through its own type's witness: `encoder.ts` `#codec(type)` / `decoder.ts` `#codec(type)` → `codecCall`, so a field of type `Time` calls `Time`'s declared codec. `docs/arch/boundary.md`: "witnesses are coherent (spec §8.2): found beside the types they take or the trait, never where they are asked for, so a derived codec belongs to its type alone."
- A difference over a type parameter: "at `T = Int` it is `Int`'s own codec, never a derived `_toJson<Int>`, so one type crosses by one codec however it is reached" (`docs/arch/boundary.md`).
- A generic extern's wrapper closes codecs within its instance: "a type parameter's codec is the witness its caller gave" (`codec-calls.ts` banner).

### Can one native, driven by `types`, replace derived codecs?

What a type entry carries (`src/definition/tables/types.ts`, laid out by `src/compiler/lowering/tables/type-table/layouts.ts`):

| Needed by a derived codec | In the table? | Evidence |
|---|---|---|
| struct field names, order | yes | `field = { name, type, annotations }` |
| `@JsonName` / `@JsonSkip` / `@JsonBigInt` | yes, as annotation values | `fieldsOf`: `annotations: context.seams.annotationValues(context.checker.annotations.ofField(field))`; anonymous-struct fields and union member fields get `annotations: []` |
| enum variant names, fields | yes | `enumLayout`: `variants … { name: variant.name, fields }` |
| union members | yes, as enum variants named by table key | `unionLayoutOf`: `name: tableKey(checker, member)`; a literal or `None` member is a variant without fields; others hold `memberValueField` |
| literal values of a literal union | only inside the variant name string (e.g. `="card"`) | `unionLayoutOf`; a lone literal type "is its base: its one value needs no tag" (`type-table/index.ts` banner) — no trace in the table |
| difference `A - P` right side | not found | lowering lays it out as `concrete(form.type)` (`decoder.ts` `#difference`: "Lowering lays a difference out as its left side's concrete type") |
| element types (Array/Map/tuple) | yes | `arguments` on extern `array`/`map` role entries; `tuple.elements` |
| host type JSON / resource | yes | extern entry `role` undefined, `dispose`; `isResourceType` (`type-facts.ts`) |
| `Json` | yes | enum `role: 'json'`, found by `jsonTypeOf` (`definition/values/json-values.ts`) |
| whether a type declares its own codec, and which function | not found (no field) | only `Instance<T>` entries carry `encoder` (`types.ts` `external.encoder`) |
| field initializer / fields entry | not found in `types` | decoder calls `checker.json.fieldsCall` → a function entry (`tables.leavingOutIndex(instance)`) |
| `Default` witness of a skipped field | not found | `SkippedValue { kind: 'witness', call }` is a checker call |
| whether a field admits `None` (missing → `none`) | derivable: union enum with a `None` variant | `#missing` uses `admitsNone` |
| map key `toString`/`parse` | not found (program code) | `json.ista` `Map` codecs |

Constraints quoted:
- `docs/arch/boundary.md`: "Codecs are program code, found as every trait's witnesses are, so the runtime never calls program code from inside a native (D-A removed the re-entrant call path)". A native walking a value would meet declared codecs (`Time`, user types), map keys, field initializers and `Default` witnesses, all program code.
- `src/stdlib/json/natives.ts` banner: "Everything that walks a typed value is compiled code (docs/arch/boundary.md), so nothing here runs program code."
- `docs/arch/definition.md` Generics row, rejected alternative: "Runtime type descriptors and dispatch". Today every codec call site is concrete (codecs are constrained generics, instantiated per type; `codecs.ts` takes `instance.typeArguments[0]`), so a call site could pass a type id constant; a stenciled (stand-in) instance could not.

What would remain program code under a table-driven native: declared codecs (json.ista's container/primitive codecs could become native; `Time`/`Duration`/`Decimal`/`Regex`/`Zone`/`DateTime` via `encodeText`/`decodeText`; every user-declared codec), map key `toString`/`parse` for non-`String` keys, field initializers (fields entry), `Default` witnesses, test mocks of codecs, and the difference refusal unless `P` is recorded. The stable-identity cache (`encode`'s `_written`/`_remember`) is keyed by value object and type (`src/runtime/run/holders/written-json.ts`), and must survive any replacement (§17.4 "Stable references").

## 2. The boundary

### Where values cross as JSON

| Crossing | Written in | Converted by |
|---|---|---|
| host extern args / result / its future's value | `host-externs.ts` `writeHostCall`: each argument through `codecCall(…, 'write')`, native called, result read by `inboundOf(…, {from:'result'})` (`_hostResult` panics) | program codecs; then natives `plainOfJson`/`jsonOfPlain` in `src/runtime/host/boundary/host-natives.ts` |
| extern constant | `hostConstantEntry`, read once per instance, kept as context constant | same |
| start arguments | `starts.ts` `startEntry`: each argument `Json`, `inboundOf(…, {from:'input'})` (`_hostInput` refuses) | `jsonIn` in `src/runtime/host/boundary/starts.ts` |
| start outcome | `listStart` → `tables.startIndex(target, key, encoder)`; Definition `starts[].encode` | `checkJsonOut`, `plainOfJson` in `src/runtime/program.ts` |
| spawned `Instance<T>` outcome | type entry `encoder` (`layouts.ts` `outcomeEncoder`) | `outcomeText` (`host/programs.ts`) |
| `runtime.delegate` job results | `src/stdlib/runtime/runtime.ista`: `run: live async fn() -> Json: json.encode(await job())`, `Slot<Json>`, `_decoded<R>` → `json.decode<R>` | program code |
| log fields | `src/stdlib/log/log.ista`: `write(Level.Info, message, json.encode(fields))`; native `plainOfJson` (`src/stdlib/log/natives.ts:33`) | program code + native |
| `json.parse`/`stringify` in user code | json.ista | program code + `_read`/`_write` natives |

Not JSON:
- Snapshots: values on disk via `definition/values/on-disk.ts` ("Values on disk: the codecs between a value in memory and its persisted JSON"), avro via `snapshotFormat`; a host type's JSON is kept as `externPayload`. No json-module codec runs for persistence.
- Context calls / crossings between runs: "What crosses between runs is copied" (`durable-world.ts` banner, `copied` from `definition/values/replacing.ts`).

### Who needs JSON

- Durable host (`src/runtime/host/index.ts`, `createRuntime`): starts, externs, logs, outcomes, all as above.
- Browser live host: `src/live/program.ts` `program(text, code)` → `startLive` (`src/runtime/program.ts`) → `DurableWorld` with `memoryStore()` → `deployed(...).start` (`host/programs.ts`): `passed.map((each) => jsonIn(definition, each))`, `run.call(start.encode, [outcome])`, `plainOfJson(state.encoded ?? state.outcome, …)`. Host externs pass through `withHost` → `hostNative`: `extern(passed.map((value) => plainOfJson(value, shape)), call)`, and `fitting(given, read)` back.
- CLI: `ista run` prints `main`'s outcome as JSON, `--host` modules take/give JSON (`cli/host-module.ts`), log lines are JSON (§17.3 "Each log record goes to the error stream as one line of JSON").

A value going to a host passes three representations: typed `Value` → `Json` value (the `Json` enum) by program codec → frozen JS (`plainOfJson`), with a cache per stage (`docs/arch/boundary.md` "Identity at the boundary": "Stage 1, value to `Json`" and "Stage 2, `Json` to JavaScript").

### What the spec and boundary.md commit to (relevant to plain values in-process)

- §17.4: "Every value that crosses between the host and an instance has a declared type … Each crosses through its type's codecs" (quoted above). "Inbound JSON is validated before it enters the instance; a mismatch fails the host's call".
- §17.4 Stable references: "A value given to a host again, unchanged, is the same JavaScript object, at every depth … What a host gets, an extern's argument or an outcome, is frozen. … It holds within one instance".
- §17.3: "A host written in JavaScript works with JSON as `JSON.parse` gives it, except that every integer is a `bigint` … What it gives back is read as `JSON.stringify` would write it, so `undefined` is `null`, or a missing field inside an object".
- §17.3: "Communication across this boundary takes only three forms: the program calls an `extern fn`, the host resolves a live future its extern gave, or the host starts live code. The host never calls program functions directly."
- §17.2 (`02-extern-declarations.md`): "Their values cross as JSON (§17.4)".
- `docs/arch/boundary.md` first line: "Every value that crosses to or from a host is JSON, converted by the declared type (spec §17.4)."
- In-memory value shape (`src/definition/values/values.ts`): structs `{kind:'struct', type, fields: [...]}` positional, enums `{kind:'variant', type, variant, fields}`, `Int` a bigint, arrays `{kind:'array', elements}`. A host given these needs the `types` table for names. No in-process, non-JSON host mode: not found.

### Does the start outcome encoder run only at the end?

Yes, once. `src/runtime/host/programs.ts` `started`: after `await settled(world, given)` and `run.arrivals.raiseMisuse()`, `const encoded = run.call(start.encode, [outcome]) as Value;` then `run.finish(...)`, `checkJsonOut(definition, encoded)`. `starts.ts` banner: "The codec writing its outcome's type, listed beside it, is what the runtime calls the moment the outcome settles". A spawned instance's `encoder` runs as it finishes (`resident.ts` `rootInvocation(run, this.encoder)`; `docs/arch/runtime.md` "Outcome encoders"). The encoder's code is still in the build: for `supplierForm` the start reaches its encode entry (counted in "Reach" above).

## 3. Run-time reads of the Definition

The browser receives the whole Definition: `builtModule` embeds `embeddedText(encoded)`, decoded by `embeddedDefinition` (`definition/definition.ts`, avsc + zod schema `tables`). Codegen reads the Definition only at build time (`emitProgram`), but `src/runtime/program.ts` and `src/runtime/host/programs.ts` import `emitProgram` statically, so codegen sits in the `istalang/live` import graph.

| Reader (file) | Fields read | Why | Needed by a non-persisting browser live run? |
|---|---|---|---|
| `run/run.ts` ctor | `constants` (`this.constants`, `lifetimes.share`) | `K[i]` in emitted code | yes; non-primitive constants could be JS literals (primitives already inline: `instructions.ts` `constantExpression`) |
| `run/run.ts` `call` | `functions[i].kind`, `.mode`, `.parameters.length` | arity / defaults left out / async start | yes; bakeable per call site or per entry |
| `run/compiled/closure-calls.ts` `directAritiesOf` | `functions[*].kind`, `mode` (`runsOnFrames`), `parameters.length` | direct closure calls | yes; bakeable (one int per entry) |
| `run/executions/executions.ts` `start` | `.mode` (`mayCall`), `.registers.length`, `.registers[at].type`, `.parameters.length` | frame record, `lifetimes.keep` by type | yes; register count/types bakeable |
| `run/externs.ts` `bindNatives`/`contextOf` | extern `key`, `parameters` (reference kinds), `result`, `name`, `purpose.kind`, `types` | bind native by key; `&` args; `adopt` result; natives' `signature`/`resultType`/`name`; test rebinding | key: yes (natives table is keyed by key); name: only messages |
| `run/externs.ts` `requireNatives` | extern `key` | refuse missing natives | yes |
| `run/holders/lifetimes.ts`, `type-facts.ts` `lifetimeOf`, `disposeOf` | `types[*]`: `kind`, `heap`, `disposable`, `role`, `arguments`, struct/variant field `type`s, `dispose`, `value` | holder counting, disposal | yes (not names) |
| `definition/values/equality.ts` `valueSemanticsOf` | `functions[*].body` | closure `==` (`bodyOf`) | yes |
| `run/compiled/traces.ts` | `functions[i].name`, `.module`, `.span`, `.wrapping`, `.instructions[pc].kind/.span`, `given` targets; `modules[*].id`, `lineStarts`; emitted `lines`, `site` | `Error.trace`, panic traces | yes per spec §12 (see 5) |
| `run/instances/slots.ts` | `.wrapping`, `.instructions` (`rebound`), `.registers[dst].type` | test rebinding (`rebound` emitted only for test builds) | no (tests) |
| `run/capabilities.ts` | `types[t].encoder` (`outcomeEncoderOf`) | spawned instance outcome | only if spawning |
| `stdlib/**` natives via `context.types` | field names (`fieldValueOf`, `structOf`), variant names (`declaredVariant`, `optionalValueOf` by `unionLayout.noneVariant`), `arguments`, roles | std natives build/read values by name | yes for std types they touch |
| `stdlib/json/natives.ts` | `context.signature.parameters[0]` (`writtenAs`), `signature.result` | the `T` of `_written<T>`/`_remember<T>`, `_decodeHandle<T>` | yes |
| `host/boundary/host-natives.ts` | `signature.parameters.at(-1)`, `types` role `json` | `fillsFuture`; JSON shape | yes |
| `host/boundary/starts.ts` `startOf` | `starts[*].key/function/encode`, `functions[f].parameters.length`, `purpose.main` | start by key, arity refusal | yes (keys of the chosen starts) |
| `live/program.ts` | `starts[*].key` | `LiveProgram.starts` | yes (API) |
| `host/boundary/extern-signatures.ts` | extern `key`, `host.declaredType` | store's extern-signature record | only `createRuntime` deploy (`host/index.ts:50`); not `startLive` |
| `host/instances/snapshot/*`, `waiting.ts` | `registers`, `instructions` (`parkAt`), `transientRegistersOf`, `name`, `module`, park `span`/`waypoint` | snapshots of ista contexts, `inspect` | only when ista contexts run (supplier demo: 0 ista entries) |
| `random-draws.ts`, `runtime.version()` | Definition hash | seed derivation, `version()` | yes |

Never read at run time: `functionKeys` (readers: `definition/validation/index.ts`, `lowering/tables/tables.ts`, `lowering/tables/std/std-reuse.ts`, `lowering/tables/keys/key-order.ts`); type `name` (no runtime reader found); function `annotations` outside testing (not found in `src/runtime` outside `testing/`).

Debug-only today: `lines`, `modules[*].lineStarts`, instruction spans, function names, used only by traces, `waitingAt`/inspect and messages. But see 5: §12 makes `Error.trace` a program-visible `String`.

Bakeable into JS (read per entry, fixed per Definition): arities, modes, register counts/types for frame starts, constants, start→function/encode indices, extern `&` positions. Emitted code already bakes function indices (`f<i>`, `x<i>`, `start(<i>, …)`, closure `function: <i>`), type indices (struct/variant `type:`), and lifetime classes (`lifetime(scope, …)` decided at emit, `instructions.ts`).

No debug/release notion: grep for `debug|release|production|minify|strip` in `src/cli`, `src/codegen`, `src/live`: not found (only log level `'debug'`). `tsdown.config.ts` has `sourcemap: true` for the package build only. Tracker F34 (source maps) is open (`docs/work/tracker.md:75`).

## 4. Starts

`src/compiler/lowering/lower.ts` `lower(checker, main)`:

```ts
const started = startableOf(lowering, main);
…
const mainKey = listStart(lowering, started);
for (const startable of startables(lowering)) {
  listStart(lowering, startable);
}
const jobServer = lowerReached(checker, tables);
```

`starts.ts` `startables`: every item of every non-std module for which `startableOf` gives a start: a `FunctionDeclaration` passing `isStartable(shape)` (`src/foundation/language/starts.ts`: has a body, not ista, not static, not generic, all by-value parameters) with a written outcome, or a top-level constant holding a sendable non-ista lambda; and `crossing`: every parameter has a read codec and the outcome a write codec. Simple (unmarked) functions qualify, not only `live`; `_`-private ones too (FormBuilder lists `/pkg/computed._unchanged()`, `/pkg/forms/checks._atLeast(Int, Int, String)`, `/pkg/forms/checks._atMost(…)`). Spec §17.3: "A host may start a top-level function, or a top-level constant holding a sendable lambda (§6.4), that isn't generic and takes all its parameters by value with types that can be read from JSON." Spec §13.1: names starting with `_` are not exported; the start rule doesn't mention them.

`lowerReached` adds the job server once `delegate` is reached. `lowerTests` is the other root set (suites).

`ista build` (`src/cli/commands/build.ts`): `[entry]` and required `--out <file>`; no other option. `compiledEntry` (`cli/compile-entry.ts`) returns `noMain` → exit 1 unless the entry module declares `live async fn main()`; `compileProgram` (`compiler/compile.ts:116-130`) always lowers with `main`. Spec §17.3: "`ista build [entry] --out <file>` compiles the program the same `entry` names to one JavaScript module a host starts."

What selecting starts touches (facts, not design): `lower` signature (main mandatory, `purpose.main` key), `compileProgram`'s memo key `(program, entry)`, `compiledEntry`'s `noMain` exit, `build.ts` options, `startOf`'s default to `purpose.main` when the host names no key, and `LiveProgram.starts`. The supplier-form-only reach is 81% of code instructions (Measurements).

## 5. Spec-level needs for names/keys at run time

- §12 (`docs/spec/12-errors-and-panics/00-errors-and-panics.md`): `struct Error { message: String, code: String, trace: String = _trace() }`; "An `Error` literal may leave out `trace`, whose default (§5.2) is the frames where the `Error` is built, innermost first, one line each: `at function (module:line:column)`, the function qualified by its module's path (§17.3), as `at /pkg/purchase.approve (/pkg/purchase:12:5)`." The trace is a value the program can read, compare and send; computing it reads function names, module ids, line starts, instruction spans and `lines` (`traces.ts`, `prelude/natives.ts` `_trace` → `context.callerTrace()`).
- §12 panics: "The panic is recorded with its message and the trace of the frames it happened in, in the format of `Error`'s `trace`." `LiveEnd` carries `trace` (`runtime/program.ts`).
- §17.3 keys: "A host names what it starts, and each extern it implements, by its key: … `/pkg/purchase.chargeCard(String, Int)`". Host externs are bound by key (`withHost`, `externs.ts` `binding.natives[entry.key]`); `LiveStart.function` is a key.
- §18 `waitingAt()`: "the waypoint of every `await` or `select` the instance is suspended at, or its source location (`module:line:column`…)" — testing.
- §19 `runtime.version()`: "the content hash of the program it runs" — needs a hash, today the Definition bytes' (`embeddedText`).
- Messages naming functions shown to a host: `host-natives.ts` (`The host's ${context.name} rejected: …`, `… dropped its resolver unresolved.`); `docs/arch/boundary.md` "So does a resolver the host lets go of unresolved, naming the extern".
- `docs/arch/definition.md`: "A function entry's `name` is for traces to read; names may repeat." `types.ts`: "`name` and `arguments` serve traces and messages."
- Spec statement that traces or names may be dropped in some build mode: not found.

## Code-quality problems seen

1. **Per-type extern entries for one native.** `_written<T>` and `_remember<T>` are 218 of 288 extern entries; `json.ista`: "each is an extern per type, since one value may be written as two types whose codecs differ". The native recovers `T` from its signature (`natives.ts` `writtenAs`: `context.signature.parameters[0]`): the type travels as table layout rather than as an argument.
2. **Three shapes for one JSON value** across the host boundary: typed `Value`, the `Json` enum value, frozen JS (`plainOfJson`/`jsonOfPlain`), each with its own identity cache (`written-json.ts`, stage 2 in `json-values.ts`). Converters between two shapes the toolchain owns on both sides.
3. **Re-derived layout instead of a recorded fact.** `host-natives.ts` `fillsFuture`: "Whether the extern called fills a future: its wrapper passes it last" — decided by `last?.kind === 'named' && !hasRole(types, last.type, 'json')`. Lowering knows it (`hostNativeEntry`, `awaited`) and records nothing; the extern entry has `host.declaredType` but no future flag.
4. **Name as data.** A literal union member's value exists in the table only as its variant name, a table key (`="card"`); `jsonTypeOf` avoids names ("never by a variant's name"), but anything reading literals from the table would parse keys.
5. **Two homes for "the outcome encoder".** `starts[].encode` (`tables/index.ts` `start`) and `types[].encoder` on `Instance<T>` (`types.ts`), plus `Resident.encoder`/snapshot `encoder`; both are "`T`'s codec, run when the outcome settles" (`codec-calls.ts` `outcomeCodecCall` serves both).
6. **Codegen in the live runtime graph.** `runtime/program.ts` (`memo(emitted, definition, () => emitProgram(definition))`) and `host/programs.ts` (`worldProgram`) import `codegen/emit.ts` statically, though a built program brings its code (`live/program.ts` passes `{ code }`).
7. **Whole Definition shipped for a few fields.** The embedded Definition (278 KB br) carries every instruction (118 KB br as JSON) and register (35 KB br) and `functionKeys` (15 KB br); run-time readers of instructions are traces, snapshots, `waitingAt` and test slots (table in 3). Base64 of avro compresses worse than its bytes (278 vs 174 KB br).
8. **Every startable lowered, private ones too.** `startables` makes no distinction between `_`-private and exported functions, nor between the build's purpose and backend-only starts (`validateSupplier`, `catalogValue`, `score`).
9. **Union variants named by full table keys** can be kilobytes (the `validateSupplier` start key alone is ~3 KB); variant names are read at run time by std natives (`declaredVariant`, `optionalValueOf`).

## Not found

- An in-process host mode receiving non-JSON values.
- A debug/release or strip-names notion in `src/cli`, `src/codegen`, `src/live`.
- A `--start` (or any start filter) option on `ista build` or `lower`.
- A type-table field telling a declared codec from a derived one, or naming a codec function (beyond `Instance<T>.encoder`).
- The right side of a difference type in the Definition.
- A run-time reader of `functionKeys` or of type `name`s.
- A spec clause allowing traces, names or keys to be omitted.
