---
description: canonical JSON codecs, versioned JSON and avsc formats, the Definition's persisted form, snapshots, run objects, holders and disposal, the World, segments and commits, and the host API — read before changing src/runtime or anything persisted
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-17
last_updated: 2026-12-15
tags: [reuse, runtime, snapshot, persistence, lifetimes, host]
---

# Runtime, snapshots and persistence

How the run works: docs/arch/runtime.md.

## Units

- encode/decode canonical JSON text, refuse text nesting too deeply before it is parsed → `encodeJson`, `decodeJson`, `NestingError` (`src/definition/formats/codec.ts`)
- give JSON whose integers its text can't tell from whole floats (an extern payload) its one form, every whole number a bigint → `exactIntegers` (`src/definition/formats/codec.ts`)
- define a versioned JSON format `{ format, version, body }` with depth/zod validation → `defineFormat`, `Format`, `FormatError`; check an envelope's name and version → `requireEnvelope` (`src/definition/formats/format.ts`)
- define a versioned binary format over a zod schema, avsc bytes with no zod run on a value; hash bytes → `defineBinaryFormat`, `contentHash`, `contentHashText` (`src/definition/formats/binary-format.ts`); a zod schema's values as Avro bytes and back, decoded as plain objects → `avroCodecOf` (`src/definition/formats/avro/index.ts`), a custom schema's Avro primitive → `avroForms` (`avro/forms.ts`)
- carry a Definition with its bytes and hash: encode the toolchain's own once → `encodeDefinition`; admit an in-memory artifact by its binary envelope before caching or storing it → `requireDefinitionEnvelope`; bytes from a store or file, decoded and validated → `readDefinition`; validate in memory → `requireValid`; types `EncodedDefinition`, `KeyedDefinition` (`src/definition/definition.ts`)
- what a run reads of a Definition: its run tables → `runTablesOf`, with its hash → `keyedTablesOf`; embed them in a built module and read them back → `embeddedText`, `embeddedTables`; an async entry's frame → `frameOf`; types `RunTables`, `RunFrame`, `KeyedTables` (`src/definition/tables/run-tables.ts`); a type entry as a run reads it, no label → `RunType` (`src/definition/tables/types.ts`), what helpers reading types at run time take
- what only traces, `waitingAt()` and messages read, kept with the compiled code → `ProgramDebug`, `lineFrameOf`, `sourcesOf` (`src/codegen/program-debug.ts`); a function's name for a message, where the build keeps one → `Traces.nameOf` (`src/runtime/run/compiled/traces.ts`)
- bytes as base64 and back, in Node and a browser → `base64Of`, `bytesOfBase64` (`src/foundation/text/base64.ts`)
- write or read a program's interface (`ista build --interface`) → `interfaceFormat`, `ProgramInterface` (`src/definition/formats/interface.ts`)
- read or write an instance's snapshot → `snapshotFormat`, `Snapshot` (`src/runtime/host/instances/snapshot/format.ts`); write one from a run → `snapshotOf`, `Unpersistable` (`host/instances/snapshot/write.ts`); read one back into a fresh run → `restore`, `rootInvocation` (`host/instances/snapshot/restore.ts`)
- a run of one instance: calls, starts, parks, the ready queue, settling futures, timers, host fillings, its random draws → `Run` (`src/runtime/run/run.ts`); what a snapshot keeps of it beside its objects → `Run.persisted`, `Run.restored`
- run an instance a table names (a start's encoder, a type's `dispose` or outcome encoder, a dictionary's item) → `Run.callInstance` (`src/runtime/run/run.ts`), its closure `Instances.of`, one per instance (`src/runtime/run/compiled/instances.ts`); the instance a closure runs as → `instanceRunning` (`src/definition/tables/instance-reference.ts`); the entry an instance runs → `instanceEntry` (`src/definition/tables/dictionaries.ts`); a dictionary's items as compiled code reads them are the code's own (`dictionaryTableLines`, `src/codegen/dictionaries.ts`)
- act on a run's object from outside it, in whichever run of its instance the turn lands in, the turn kept as an input a segment run again applies again → `Arrivals.arrive`, `Arrivals.succeededBy` (`src/runtime/run/instances/arrivals.ts`), `Run.onArrivalTaken`
- the run's objects: cells, resources, futures, executions with frame records, weak references, references → `src/runtime/run/objects/`
- run code so an ista instance's panic ends it at the outermost guarded call, whatever calls it started → `PanicGuard` (`src/runtime/run/executions/panic-guard.ts`)
- the functions bound to an instance's function slots in a test, newest winning, asked up the spawn chain, the start never rebound → `Slots`, `Binding` (`src/runtime/run/instances/slots.ts`); call a function value another instance holds, at once in its holder, sendable values crossing and an async result's future followed → `calledIn`, `HeldFunction` (`src/runtime/run/instances/remote-calls.ts`)
- count holders, pin what is held for good (`pin`), dispose in rounds newest first, write a path in place where unique from its root down (`opened`, `openedAlong`, not counting running lends' holds above a reference's slot), count a native's result, a value crossing in or one read back, handing over what a native removed (`adopt`), collect a disposed call's cleanup apart, dispose everything past a panicking `dispose` (a termination, `disposingPastPanics`) → `Lifetimes` (`src/runtime/run/holders/lifetimes/index.ts`)
- read, write or lend a place (an element step by its key included), check a lent reference, end a lend → `Places` (`src/runtime/run/compiled/places.ts`), over `partAt`/`replacedAt` (`src/runtime/run/objects/steps.ts`) and the stack of running lends, the one owner of a lend's begin, end, holds and breaking (`Lends`, `src/runtime/run/holders/lifetimes/lends.ts`)
- read or change the count of holders of a composite node or a run object, reserved by every builder and `RunObject`; never a count field of your own → `holdersOf`, `addHolders` (`src/definition/values/builders.ts`)
- copy on every write, be told of each copy, or audit every count at each commit (a test's) → `HolderTestMode` (`src/runtime/run/holders/lifetimes/index.ts`), `auditCounts` (`src/runtime/host/instances/snapshot/count-audit.ts`)
- fail a write copying an `Array` or `Map` another holder shares, no `clone` making it (a test build's, whose `clone` copies) → `HolderTestMode.checksCopyCauses`, `Lifetimes.cloned` (`src/runtime/run/holders/lifetimes/index.ts`), `checkCopyCause` (`src/runtime/run/holders/lifetimes/copy-causes.ts`)
- what holds what in a committed instance, for restoring and auditing → `heldBy`, `heldByRun` (`src/runtime/host/instances/snapshot/holdings.ts`)
- an instance, its end and how that end crosses to a waiter as a plain ending, a call its finishing instance left unanswered included → `Instance`, `instanceEnding`, `InvocationEnd` (`src/runtime/run/instances/instances.ts`); its context constants, read, made and let go of last as it ends → `ContextConstants` (`src/runtime/run/instances/context-constants.ts`); finish a run as its instance ends → `Run.finish`
- what one run asks of the instances beside it: call into a context, spawn, watch an end, a resident instance's run (`runOf`), a test's capabilities → `World`, `Spawning`, `TestingWorld` (`src/runtime/run/instances/world.ts`); the one implementation, with residents, segments, commits, crash reruns and panics → `DurableWorld` (`src/runtime/host/durable-world.ts`), `Resident` (`src/runtime/host/instances/resident.ts`); where a parked frame waits → `parkedAt` (`src/runtime/host/instances/waiting.ts`), the `park` instruction a frame's `parkedAt` label names → `parkAt` (`src/definition/tables/functions.ts`)
- the run's own primitives the prelude's futures, waits and slots stand on → `runPrimitivesOf`, the `run` capability (`src/runtime/run/run-primitives.ts`), keyed by the prelude's `runNatives` (`src/stdlib/prelude/run-natives.ts`)
- bind a program's natives to a run with their capabilities, refusing a missing native → `bindNatives`, `RunSeams` (`src/runtime/run/externs.ts`)
- turn a JavaScript stack into the program's trace → `Traces`, `traceText`; where an instruction stands, as a trace's frame or `module:line:column` → `tracedFrameOf`, `instructionLocation` (`src/runtime/run/compiled/traces.ts`); what tracing reads of a resident's program → `tracedOf` (`src/runtime/host/instances/waiting.ts`)
- convert V8 limit `RangeError`s to `Panic`, in any runtime → `panicOf` (`src/runtime/natives/panic.ts`)
- bind a program to the runtime's natives with a host's externs beside them → `withHost` (`src/runtime/host/boundary/host-natives.ts`)
- the start of a function by key, its arguments from JSON, refusing an outcome JSON can't hold → `startOf`, `jsonIn`, `checkJsonOut` (`src/runtime/host/entries/starts.ts`)
- the entry encoding a spawned instance's outcome, from its `Instance<T>` type entry → `outcomeEncoderOf` (`src/definition/tables/type-facts.ts`)
- create a host runtime: deploy a Definition or a built module, retry, terminate, inspect → `createRuntime`, `Runtime` (`src/runtime/host/index.ts`); start a deployed program as a live run, read an outcome's JSON text → `DeployedProgram`, `deployed` (`src/runtime/host/entries/programs.ts`); activate one context, with a host's call into it → `activate`, `ActivationOptions`, `Activation` (`src/runtime/host/entries/activation.ts`); make the world of one host call, its externs bound → `Hosting` (`src/runtime/host/entries/hosting.ts`); catch a host refusal → `Refusal` (`src/runtime/refusal.ts`)
- read where an instance stands from its last commit, running nothing → `committedInspection`, `inspectionOf` (`src/runtime/host/entries/standing.ts`); a program's identity, its run tables' hash, a Definition's or a built module's → `keyedTablesOf` (`src/definition/tables/run-tables.ts`)
- run a program's live code to its end with a store of its own → `startLive` (`src/runtime/program.ts`), its code a built module's or compiled in process → `compiledInProcess` (`src/runtime/run/compiled/in-process.ts`); as a built module does → `program` (`src/live/program.ts`); write a built module, debug or release → `builtModule`, `releaseModule` (`src/codegen/build/built-module.ts`)
- what a host binds every program to (natives, externs, clock, seed, store, reports, budget) → `HostBinding`, `HostReports`, `Budget` (`src/runtime/host/binding.ts`); count a step's fuel, refilled where the world starts a step → `Fuel` (`src/runtime/run/executions/fuel.ts`), `Resident.beginSegment`; drive a world until something is done, a deadline passes, nothing can wake it, or a signal stops a wait for the host → `runUntil` (`src/runtime/host/world-driving.ts`)
- read or wait on time, real or manual → `Clock`, `realTime`, `ManualClock` (`src/runtime/clock.ts`)
- store Definitions and snapshots in memory → `memoryStore`, `InstanceStore` (`src/runtime/store.ts`); atomically in a directory → `directoryStore` (`src/cli/directory-store.ts`)
- where an instance stands, what advancing it did, where it waits → `InstanceState`, `Advanced`, `Inspection`, `WaitingPoint`, `LogRecord` (`src/runtime/instance-state.ts`)

## One-way rules

- Persisted formats use `defineFormat` and `encodeJson`/`decodeJson`, or `defineBinaryFormat`, never `JSON.parse`/`JSON.stringify`.
- Nothing outside `src/definition/definition.ts` encodes, decodes or embeds a Definition; only `src/definition/formats/avro/` imports avsc, through its types-only entry, and only its `avsc-buffers.ts` touches a Buffer (Node's `buffer` module, as avsc does). What a browser bundle of `istalang/live` needs of Node is pinned by `src/live/browser-bundle.test.ts`: `buffer` and `util`, avsc's.
- Snapshots store only what can't be derived: never holders or counts; `restore` counts them again from what holds them.
- Runs meet only through the `World`; what crosses is copied, and an answer arrives in its run as a turn of its own (`Arrivals.arrive`), naming the object it acts on rather than capturing the run.
- Whatever is random in an instance draws from its own seed (`Run.draw`), kept in its snapshot, so a segment run again draws alike; a seed a host's instance starts with derives from the host's by what the instance is → `instanceSeed`, `SeededInstance` (`src/runtime/random-draws.ts`), a live run's by its start → `LiveRuns` (`src/runtime/host/live-runs/index.ts`).
- An instance's effects on others (answers, spawns, ends, log records) leave it only at its commit.
- Fuel counts the Definition's events (codegen/control/fuel.ts), natives' declared work and the language's own walks (`==`, string `+`, copies), never time, so a step over budget panics at the same point on every run; a step's fuel is refilled only where the world starts one.
- Natives speak primitives: an optional, a `Result` or an enum is built by the std's Istalang wrapping the native, never by the native.
