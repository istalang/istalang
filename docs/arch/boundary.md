---
description: the host boundary (spec §17.2, §17.4) — JSON codecs as traits and derived codecs, stable identity of what a host gets, host externs and their futures, start entries, extern constants, the host API and the package's exports; read before changing externs, json, Stringable/Parsable, annotations, or how values reach a host
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-17
last_updated: 2026-12-21
tags: [boundary, json, externs, host, runtime, lowering]
---

# Host boundary

Every value that crosses to or from a host is JSON, converted by the declared type (spec §17.4). This
doc says where each part of that lives and why.

## Codecs are traits

A type crosses through its codecs, `toJson` and `fromJson`: what `Encodable` and `Decodable`
require, declared in the `json` module (a language module, loaded with every program) beside
`Json`, the recursive union holding any JSON (`None | Bool | Int | Float | String | Array<Json> |
Map<String, Json>`, spec §4.6), whose values are the language's own and whose codecs are the
identity. Codecs are program code, found as every trait's witnesses are,
so the runtime never calls program code from inside a native (D-A removed the re-entrant call
path):

- Declared codecs are ordinary functions. The `json` module declares them for every primitive,
  `Json`, `Array`, `T?` and `Map`, the containers' generic over their elements' codecs; a module
  declares them beside its own types (the `time` module's `Time` and `Duration`, through
  `encodeText` and `decodeText`). A trait's witness may be declared in the trait's own module
  (`checker/resolution/choosing/static-candidates.ts`), which is how the `json` module's codecs are found from
  every module without an import. `encode`, `decode`, `stringify` and `parse` are generic code
  over the traits.
- A struct, an enum, a tuple, a host type, a literal type or a union of literals
  declaring neither codec, beside it or in the `json` module, has both derived. A union crosses
  only so or as `T | None`, through the `json` module's codecs of `T?`: any other union's member
  would need a tag JSON doesn't carry, so it has neither (spec §17.4). The checker decides its derived form once (`checker/rules/boundary/json-forms.ts`,
  memoized per type key; the model is `checker/surface/declared/json-form.ts`, which later phases read through
  `Checker.json`): field names after `@JsonName`, `@JsonBigInt` fields, what a `@JsonSkip` field
  reads back as (its field initializer or its type's `Default` witness). Its parts cross through their own codecs, and
  witnesses are coherent (spec §8.2): found beside the types they take or the trait, never where
  they are asked for, so a derived codec belongs to its type alone. Conformance takes a derived
  codec when no declared one is found, as for every trait the compiler derives
  (`checker/resolution/conformance/derived/derived-traits.ts`): a call to the `json` module's
  `_toJson<T>` or `_fromJson<T>`, externs whose bodies lowering writes per type
  (`foundation/language/well-known/index.ts`, `derivedCodecs`). A recursive type counts as meeting the trait while
  its own parts are decided. The derived codec of a difference over a type not known yet
  (`T - None`, a match binder's in generic code) is recorded as a requirement on it, whose witness
  each instantiation chooses from the type it makes (`types/parts/type-parts.ts`,
  `awaitsInstantiation`): at `T = Int` it is `Int`'s own codec, never a derived `_toJson<Int>`, so
  one type crosses by one codec however it is reached. Closing one toward the host finds a
  disposable host type's codec as its crossing did: closing looks witnesses up, judging nothing
  (`TraitObjects.memberWitnesses`, `lookupSite`).
- `Encodable` and `Decodable` imply Sendable, except where values cross to the host
  (`checker/contexts/use-site.ts`, `codecsAlone`): an extern's parameters and results, an extern constant,
  `main`'s outcome, a start entry. There only codecs count, so a disposable host type, which isn't
  sendable, crosses to its own host alone or inside other values.
- Lowering writes each derived codec's body from its form, which carries the type it takes apart
  and builds (`lowering/synthesized/boundary/encoder.ts`, `decoder.ts`, one per direction in `codecs.ts`):
  structs, enums and tuples part by part, each part through its own type's codec, a host type
  through `_encodeHandle` and `_decodeHandle`, and a literal type or union of literals through its
  base's codec, read back only as one of its literals (`_notAmong` names them otherwise), and a
  difference through its left side's codec, a value its right side holds refused (`_notAmong`
  naming the difference). When a row declares initializers, decoding validates its supplied fields, then calls its fields entry in parameter order. A conditional argument carries key presence and the decoded register across the Definition boundary. A recursive type's codecs call themselves. Code with no syntax behind it calls a codec as the checker finds it where the code
  stands (`lowering/synthesized/boundary/codec-calls.ts`); a generic extern's wrapper finds its declared types'
  codecs and closes them within its instance, so a type parameter's codec is the witness its caller
  gave.
- What is left to natives is leaf work with no program code in it (`stdlib/json/natives.ts`,
  `definition/values/json-values.ts`): JSON text to `Json` and back (lossless-json, integers exact, nesting
  bounded by `maximumDepth` on the text before it is parsed, written as canonical JSON,
  `definition/formats/codec.ts`), a float's finiteness. A `Json` value's member is found in its union's
  layout by what each variant holds, never by a variant's name.

## Identity at the boundary

A value given to a host again, unchanged, is the same frozen JavaScript object, at every depth
(spec §17.4, proposal 15), so a host can skip work by reference equality. Values are shared by
reference in the run, so "kept" is already "the same object"; two caches keep the
encoders from building anew:

- **One write path.** Everything a host gets is written through `json.encode<T>`: lowering's write
  call (`Checker.json.codecOf(type, 'write')`, closed at the host site, where a disposable host
  type is `Encodable`) is `encode<T>` over the type's codec, and the `json` module's container
  codecs call `encode` for each part. Caching at that call, not inside a codec, keeps a codec
  with defaulted parameters called directly with others out of it.
- **Stage 1, value to `Json`** (`runtime/run/holders/lifetimes/written-json.ts`): `encode`'s body asks two
  natives, `_written<T>` and `_remember<T>`, keyed by the value object and `T` (one object may be
  written as two types whose codecs differ); a handle is the run object it names. An outcome its
  root returns is written from what the root gave, not from its copy. It is kept per run, so per
  instance (`Lifetimes.written`, bound as the natives' `encodings` in `run/capabilities.ts`), since
  a codec may read a `context` constant; a test world keeps none, so a mock sees every codec call.
  A miss is `_Written.Unknown`, never `none`, which is JSON.
- **Stage 2, `Json` to JavaScript** (`plainOfJson`): each array and map inside a `Json`, not the
  union variant wrapping it, which every conversion into `Json` makes anew, keeps the frozen
  object it gave and its nesting height, so the nesting limit refuses exactly what a full walk
  would.
- **In-place writes stay sound** (`runtime/run/holders/lifetimes/index.ts`): the stage-1 store is a holder,
  sharing each `Json` it keeps for good, so no part of one is changed in place; and every node an
  in-place write changes (`Lifetimes.owned`) forgets both caches' entries with its other derived
  data. A value's ancestors are on the written path, since a node held once has one
  parent. A value written is not disowned: forgetting suffices, and a push after each send stays
  in place.

## Externs a host implements

A host extern is called through a compiled wrapper (`lowering/synthesized/boundary/host-externs.ts`), the entry
its instance is numbered by, so its native sees only JSON:

- The wrapper encodes each argument, calls the native entry, and reads the result
  (`synthesized/boundary/inbound.ts`): a result that doesn't decode panics the instance (`_hostResult`).
- The native entry keeps the declared key (`/pkg/purchase.chargeCard(String, Int)`), so a host binds by
  the signature it was written against, and carries its `declaredType` (the result). A host binds
  each program's externs itself; nothing holds two programs of a store to one type per key.
- A host's extern is unmarked or live (the checker refuses one marked `ista` or generic over its
  mark, 5913): only the runtime fills an ista future, so ista code reaches a host's live extern
  through a job (`runtime.delegate`, spec §14). One returning a future is `live async`: its wrapper
  is a live async entry awaiting the native's live future and decoding it, an execution only of a
  live run, which nothing inspects; JSON that doesn't decode panics the run.
- An extern constant is read through an entry that decodes the native's value; the runtime calls
  the native once per instance and pins the value in the snapshot (`pinned`).
- A host type a `dispose` makes disposable (an extern its host implements, or code passing the
  value to the host's externs) has values with an identity of their own: `_decodeHandle` keeps
  the host's JSON in a `resource` object (`definition/tables/type-facts.ts`, `isResourceType`), `_encodeHandle`
  gives that JSON back, and the type entry's disposal calls the `dispose` at release. A snapshot
  keeps that JSON as an extern value's payload is kept (`externPayload`), integers exact. It must be
  an `extern shared struct` or `extern live struct`, neither a value nor `sendable` (5910),
  and, where values don't cross to the host, isn't `Encodable` or `Decodable`, which imply
  Sendable, so it crosses only to its own host; an extern constant, one value for every read,
  can't hold one (5911).
- Host natives (`runtime/host/boundary/host-natives.ts`) take and give JavaScript JSON, what
  `JSON.parse` of the text gives but with every integer a `bigint`, so none loses digits; what a
  host gives back is read as `JSON.stringify` would write it, `undefined` as `null` or a field
  left out (definition/values/json-values.ts). Every host writes an extern one way (spec §17.3):
  its arguments spread, then the call (`HostCall`), which a host needing no resolver leaves off,
  so a runtime's externs, an `istalang/live` start's and an `ista run --host` module's
  (`cli/hosts/host-module.ts`) are the same objects, never adapted. The call comes after the
  arguments, so a host function with an optional or rest last parameter receives it there, and a
  wrapper of externs passes it on last (`callHostExtern`). Rejected: the arguments as one array
  before the call, which §17.3's plain functions would need adapting to, and the call as `this`,
  which arrow functions can't take. A host key the runtime's natives
  already have, such as `/std/time.now()`, is refused at `createRuntime`, so no host replaces the
  clock.
- To a live run (spec §14), which waits in memory, an extern returning a live
  future takes the resolver of the live future its call gives, `call.resolver()`, while it runs,
  and resolves it with JSON when it can, from anywhere: the value reaches the run between its
  segments. Or, taking none, it gives back a promise of its JSON, which resolves the future as it
  settles; a resolver taken is the one producer, so a promise an `async` extern gives back as well
  resolves nothing, though its rejection panics while nothing resolved the future. The resolver
  is one-shot: a second `resolve` panics the run however it stands, even in the step its root
  returned in, `tryResolve` says whether it took the value, and `onCancel` callbacks run once, at
  once, if the future is disposed or the run ends before the code gets a value, one it took and the run hasn't
  taken included (so whoever made a host value takes it back), after which it takes nothing; one registered later runs
  at once, and one that throws panics the run, never the host. A promise that rejects
  panics the run, with the trace of where the extern was called, and so does JSON that doesn't
  fit: no host call came with it to refuse. So does a resolver the host lets go of unresolved,
  naming the extern, once JavaScript collects it and every function of it (`FinalizationRegistry`),
  and an extern that gives back no promise and takes no resolver, at once. So does a resolver
  taken for no future of its call: by an extern not returning one, or once the extern returned.

### A linked package's externs

A package's host module keys its externs as the package sees itself (`/pkg/db.open(/lib/pool/pool.Pool)`),
whatever its root mounts it at, and a program holds them by the root's canonical paths.
`mountedExterns` (`runtime/host/boundary/mounted-externs.ts`, `istalang/externs`) gives the first by
the second, for `ista run` and for any host:

- **The key is read into its types and written again** (`definition/keys/key-reading.ts`), never
  prefixed: a symlink makes a path another copy, the names in a key of several packages, and a union's
  members sort by text, so they may trade places under other names.
- **From the module's keys to the program's**, since two mounts of a package may be one copy at the
  root, so the other way has several answers.
- **Where its mounts lead** is the program's to say: `heldPackages` (`compiler/program/held-packages.ts`)
  gives `ista run` what an interface's `packages` gives a host.

Which modules `ista run` loads is the manifest's `Program.hosts` (spec §13.2): `hostFileOf`
(`project/packages/host-files.ts`) finds each one's file, which checking a manifest reports on without
loading any, and `cli/hosts/program-hosts.ts` alone loads them, for the program run, once it compiled.

## Starting runs

A startable function (an instance of a top-level or static function with a body, every type
parameter given an argument, or a constant holding a lambda; by-value parameters that can be read,
an outcome that can be written; the rule is `foundation/language/starts.ts`'s, which the compiler,
the checker, lowering and the Definition's validation read) gets a start: a whole build lists every
one with no type parameters, and a generic one is listed at the instance a host's name
(`start-names.ts`, closed by `Checker.startInstance`) or an exported constant gives. Each is
listed in the Definition's `starts` under its key with two entries
(`lowering/synthesized/boundary/starts/starts.ts`), its target, and where it `runs`:

- `function` decodes each argument from `Json`, a mismatch failing the host's start before anything
  runs, and calls the function, giving what it gives: an async one's future, unawaited.
- `encode` writes the outcome as `Json` with the codec of the declared result. The runtime calls it
  the moment the root's outcome settles, and the live run finishes then (spec §18): nothing readied
  meanwhile runs, and what `main` held was disposed as it returned. An outcome JSON can't hold, one
  nesting too deep, refuses the start once the run finished (`checkJsonOut`).

A start's mark (spec §9.1) says where it runs, stored as `runs` since a plain `ista fn`'s entry is
simple code as an unmarked one's is: live or simple code as a `run` of its own, ista code only in a
`context` a host activates (`runtime/host/entries/activation.ts`), never started otherwise (`notStartable`).
`main` is `live async fn main()`, or one taking the program's arguments, an
`Array<String>` read off its syntax (`syntax/declarations/function-roles.ts` `isMain`), which a host
gives as any start's. A spawned instance whose outcome's type a codec
writes encodes it as it finishes (its `Instance<T>` entry's `encoder`, docs/arch/runtime.md), and a
host reads that JSON as text (`host/entries/programs.ts`, `outcomeText`); any other outcome reads as a
primitive's text. What a host reads of a start's outcome is its encoded JSON, as JavaScript values or
as text, which `ista run` prints.

The host API (`runtime/host/index.ts`, `createRuntime`) deploys an encoded Definition or a built
module (`deploy`), giving its program (`runtime/host/entries/programs.ts`), whose `start` runs a function by
key with JSON arguments as a live run named by the host, and whose `activate` runs one context until
it waits, maybe calling an ista start into it; the `Runtime` reads an instance's program and where
it stands (`programOf`, `inspect`), and operates panicked instances: `retry` runs the failed segment
again from where the instance stood before it, at the time it first started, replaying the call that
started it; `terminate` disposes what it held then and commits it holding nothing
(docs/arch/runtime.md). Each call that runs code runs in a world of its own, bound to the externs it
gives, on a turn of its own. No host fills an instance's future: what reaches an
instance from outside is a call into it as a context, a delegated job's result among them
(`runtime.delegate`). A host names only its live runs, which never reach the store; the store's
instances are contexts, named by the program's keys, and the instances they spawn, `<parent>/<n>`.

## The host contract

The host API (`runtime/host/index.ts`) is asynchronous: every call that runs code (`start`,
`activate`, `retry`, `terminate`) gives a promise, and a refusal rejects it, so a host awaits the same
way whatever the code waits on. The others (`deploy`, `programOf`, `inspect`, `outcomeText`)
answer at once. How the instances run is docs/arch/runtime.md's.

- **Residency.** A host call's world keeps each instance it runs in memory (`host/durable-world.ts`,
  `Resident`) while the call runs: its next segment runs on the instance its last segment committed,
  and every commit is written to the store before its effects leave it (§14), an activation's as one
  batch as it ends. An instance a world doesn't hold is read from the store with the program its
  snapshot names.
- **One driver per instance.** Worlds share only the store, so two host calls running one instance
  at once would each run it: the host serializes its calls per instance (a lease), and serves a store
  either by activations or by live code holding `Runtime.open`, never both at once.
- **Externs per program.** Each call binds the externs it gives, so a host binds each program's,
  releases side by side in one store included; nothing checks one key's type across programs.
- **Live runs.** A host starts live or simple code only (`host/entries/programs.ts`), refusing an `ista`
  entry (`notStartable`), and runs it outside any instance, in memory: `start` settles the moment
  its root call's outcome settles, and nothing of the run reaches the store. Its waits ride the
  host's event loop: its timers on the runtime's `Clock`, its host futures on the host's promises.
  Its name is what `runtime.id()` reads.
- **Contexts.** A live run drives the instances it reaches in its own loop: a call into a context
  is a segment of the context, whose answer its commit carries to the live future; spawned instances
  run as far as they can, and keep running after the live run finished until nothing is ready. What
  they report reaches the host through `HostReports`: log records, and a panic no call waits to
  hear.

## Program interface

`ista build --interface` (spec §17.3) writes what a host reads of a program as data, in its own
persisted format (`definition/formats/interface.ts`), from the compilation that writes the module:
lowering describes the starts it listed and the host externs the program declares
(`compiler/lowering/synthesized/boundary/program-interface/description.ts`), each type as keys spell it, structured
(`KeyType`), with the JSON Schema of its JSON the way it crosses (`JsonDirection`): what the program
reads (a start's parameters, an extern's result) as its codecs read it, what it writes (a start's
result, an extern's parameters) as they write it. The schemas are a third reader of the derived JSON
forms beside the encoder and the decoder (`json-schemas.ts`), named types written once per direction
and referred to by `$ref` into `$defs`, which a host gives as the interface's `types.read` or
`types.write`. Lowering's entry runs the whole pass (`describeProgram`, `compiler/lowering/lower.ts`),
and the compilation assembles the interface (`assemble.ts`) with what
only the build knows: the module's identity, the host externs the optimized Definition holds
(`definition/analysis/host-externs.ts`), listed once since any start may call any of them, the
packages, and the JSON of exported values' leaves, which the CLI's one run gives
(`cli/program-interface.ts`).

A constant holding functions has no codec, yet its JSON must be the codecs' to the last tag and
digit. Its value is walked at compile time (`constant-export.ts`) through every part whose codec is
derived, as the encoder shapes it from the same form, a union's member only where the union has a
codec (an optional, literals), refused elsewhere as untagged, a value an `any` type holds as its own
type writes it, untagged too; each function is written as its start key;
every other part is a *leaf*, written by its own codec (its type's, or a field's `@JsonBigInt`) in a
run of the build's side program (`constant-leaves.ts`; architecture.md, Build-time execution), one
call per leaf, lowered apart from the module it describes, its text read exactly. A property test holds a function-free constant's walked
JSON equal to what its codec writes, and admitted by its schema. A constant, and every annotation,
carries its root type and its schema as written, the shape a start's result has; its parts' types
are those its schema's named types give, never listed per part, but where an `any` type holds a
value, whose static type says nothing of it: a constant lists those parts' own types and schemas by
JSON pointer (`held`), the checker deciding once what a part holds (`ConstantForm`'s `any` form).

Annotations take one path wherever they stand (`described-annotations.ts`): walked as a constant
is, described as written, and, but for a constant's, whose functions the build lists as starts, each
function they name checked against the starts listed. A struct's or an enum's annotations, and its
fields', are written by declaration (`declaration-annotations.ts`) for every named type the schemas
wrote, to a fixpoint, since describing an annotation writes its type's schema; each field is read off
its JSON form's member (`JsonField` is a `FieldMember`), keyed as its schema keys it, a skipped one
by its name apart. Only held externs are described, so an extern no start reaches puts no type in `types`; every
value the interface holds is then reached from an exported constant or a listed start, where the
side program writing the leaves stands.

## Packages

`istalang/runtime` (the host API), `istalang/stdlib` (the std natives), `istalang/live` (a built
program's start, over the std's natives, with no Node built-in so it bundles for a browser),
`istalang/store` (the instance store seam and a store in memory), `istalang/clock` (real time and a manual clock),
`istalang/documentation` (examples checked, code highlighted and modules described, for a site or a skill)
`istalang/failure-messages` (what a run's typed failure says, for a host showing it)
and `istalang/formatter` are subpath exports, each a tsdown entry. Their declarations come from TypeScript itself (`tsconfig.declarations.json`):
tsdown's declaration plugin needs TypeScript's JS API, which TypeScript 7 lacks, or isolated
declarations, which the definition layer's schemas aren't.
