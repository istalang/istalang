---
description: std modules, native keys/capabilities, sequence positions, ranges, text helpers and reusable .ista APIs — read before editing stdlib or natives
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-12-22
tags: [reuse, stdlib, natives, ranges, positions, time, decimal]
---

# Std modules and natives

## Units

- move an operation on a primitive → declare it beside the primitive in its home (§4.1), key its native or inline operation by that module, and keep public prelude names visible through a named re-export (§13.1).

- register a std module → `stdModule` (`src/stdlib/std-module.ts`); build a module's extern keys, a std module's or the prelude's anywhere a key is spelled → `nativeKeysOf`, `NativeKeys`, and a well-known type's or a future's key → `knownTypeKey`, `futureKey` (`src/definition/keys/native-keys.ts`)
- load std modules in the compiler, with sources laid over the shipped ones in tests → `stdlibLoader`, `stdRoles`, `StdSources`; one std module by name, from given sources or shipped → `stdModuleOf`; the std module whose source in the toolchain's checkout a file is → `stdModuleSourcedAt` (`src/project/toolchain-files.ts`); a std module's shipped text by its `std:` id → `stdSourceOf`; the names an import may give a std module by → `importableStdModules` (`src/stdlib/stdlib-loader.ts`)
- list every std module's source by name, or name a std module → `stdModuleSources`, `StdModuleName` (`src/stdlib/std-sources.ts`)
- get the combined std natives table or the list of std module records → `stdNatives` (`src/stdlib/natives.ts`), `stdModules` (`src/stdlib/std-modules.ts`)
- type a native function/table by the capabilities it uses, or throw a language panic → `Native`, `Natives`, `NativeContext` (`src/runtime/natives/index.ts`), `Panic` (`src/runtime/natives/panic.ts`)
- declare what a std native's own work costs in fuel, beside it in its table (the arguments it walks, whether it makes its result, or what spends as it works: the native through `NativeContext.spend`, or its context's changes and `==`) → `costs`, `fixed`, `byContext`, `NativeCost` (`src/runtime/natives/costs.ts`); never `walks`/`makes` of anything but a string, an array or a map (`elementsIn` refuses it); every std native declares one, which the natives test holds (§14, *Budgets*)
- request futures, weak refs, resources, instances, the random source, the log, contexts, testing, the JSON written or the program's starts in a native's context → `WithFutures`, `WithWeakSide`, `WithResources`, `WithRandom`, `WithLogs`, `WithEncodings`, `WithStarts` (`src/runtime/natives/run-capabilities.ts`), `WithInstances`, `WithContexts`, `WithTesting` (`src/runtime/natives/instance-capabilities.ts`)
- name a function value to a host, as the key a host calls it by → `runtime.keyOf(f)` (`src/stdlib/runtime/runtime.ista`), read off the value through any wider function type by `startKeyOf` (`src/runtime/run/start-keys.ts`); never a key spelled by hand
- register a resolver on a future, resolve one, make a `Resolver.of` or `Resolver.at` one, give one an `onCancel` callback, or use a slot → write it in Istalang over the prelude's futures, resolvers and `Slot<T>` (`src/stdlib/prelude/prelude.ista`), whose natives are the run's own primitives (`src/stdlib/prelude/run-natives.ts` over `src/runtime/run/run-primitives.ts`); no native capability waits
- reach a live run's contexts (open a runtime, call into a context, serve its jobs) in a native's context → `WithContexts`, `NativeContexts` (`src/runtime/natives/instance-capabilities.ts`)
- read or keep the JSON the instance wrote a value as, by type, in a native's context → `WithEncodings`, `NativeEncodings` (`src/runtime/natives/run-capabilities.ts`)
- hold Istalang numbers or roundings to decimal.js in a test, by `math.Rounding` mode → `decimalJsRoundings`, `roundings`, `Rounding` (`src/stdlib/math/rounding-oracle.test-kit.ts`)
- validate or compute sequence indices, `at(i)`, or `slice(start, end)` → `checkedIndex`, `atPosition`, `absolutePosition`, and a map's missing key → `checkedEntry` (`src/runtime/natives/indexing.ts`, which the runtime's element steps read too); `sliceBounds`, `sliced` (`src/stdlib/positions.ts`)
- select or replace sequence items by a prelude `Range` → `selectionOf`, `selected`, `splicesOf` (`src/stdlib/positions.ts`)
- read a prelude `Range`, require both ends, count steps, or test membership → `rangeOf`, `firstOf`, `exclusiveStop` (after resolving a sequence bound), `bounded`, `countOf`, `reaches`, `textOf` (`src/stdlib/ranges.ts`)
- format or parse ISO 8601 `Time` and `Duration` texts → `String(t)`, `Time.parse`, `Duration.parse` (`src/stdlib/time/time.ista`); an independent oracle of them in a test → `timeText`, `readTime`, `durationText`, `readDuration` (`src/stdlib/time/iso-oracle.test-kit.ts`)
- search and cut a string by UTF-16 offset, so a loop reads on from the last step instead of counting code points from the start → `_find`, `_between` (`src/stdlib/strings/strings.ista`, the module's own)
- implement `Encodable`/`Decodable` in `.ista` for a `Stringable`/`Parsable` type → `json.encodeText`, `json.decodeText` (`src/stdlib/json/json.ista`)
- write a part of a value as JSON inside a codec → `json.encode(part)`, never `part.toJson()`, so a host gets the same object for a part kept (`src/stdlib/json/json.ista`)
- handle a work's failure where it happens, an `Err`, a `none` or a cancellation (§12) → `try`/`catch` in `src/stdlib/_attempts/_attempts.ista`, re-exported by the prelude, whose rows `RowOf` picks; a new row is a `RowOf` case and its `op_call`, never an overload without a row tag
- derive values that evaluate again only when what they read changed, or make a setup's states, kept across remounts and checked by context where they are made and read → `Graph`, `computed`, `state`, `ReactiveScope`, `ReactiveSetup`, `ReactiveRunner` (`src/stdlib/reactives/reactives.ista`); keep a closure that reads as a `Thunk`; a function writing no `using` clause reads one through `eval()`, never by calling the value, which brings no context in (one whose clause gives `view`, or inside `tracked`, may call it)
- keep values through an explicit owner, register cleanup, or start an async job (§16) → `holder`, `onExit`, `start` in `src/stdlib/lifetimes/lifetimes.ista`, re-exported by the prelude
- wrap a disposable host resource as a `Revertible<T>` in `.ista` → `Revertible.holding` (`src/stdlib/inbox/inbox.ista`)
- construct a Decimal from a coefficient and base-ten exponent → `decimalParts` in `src/stdlib/decimal/parts.ts`; the compile-time `decimalConstant` operation uses the same normalization with a capacity check. `decimalPayload` in `src/foundation/language/values/decimal.ts` spells its extern payload.
- validate a regex from the compiler or `Regex.parse` → `regexProblem` shares the native engine/cache in `src/stdlib/regex/compile.ts`; toolchain roots pass `stdEnvironment()` (`src/stdlib/stdlib-loader.ts`) to `buildProgram`
- compose project loaders with configured std sources → `stdEnvironment(projectLoaders, sources)` in `src/stdlib/stdlib-loader.ts`; when adding an in-memory project loader separately, use its `projectImports` rule so shipped imports and re-exports resolve within the std library
- declare `.ista` test suites, cases, groups or setups → `@Suite`, `test`, `group`, `skip`, `only`, `setups` (`src/stdlib/testing/testing.ista`)
- assert conditions, equality or panics in `.ista` tests → `assert`, `assertEq`, `expectPanic` (`src/stdlib/testing/testing.ista`)
- take the value out of an optional or a `Result` that must hold one, in `.ista` → `!` (prelude `_unwrap`); never a hand-rolled `match` that panics on `none` or `Err`
- mock functions or inspect spawned instances in `.ista` tests → `mock`, `calls`, `handle`, `spawnCrashingEveryAwait` (`src/stdlib/testing/testing.ista`)
- use deterministic fake clocks or fake queues in `.ista` tests → `withClock`, `FakeClock`, `FakeQueue` (`src/stdlib/testing/testing.ista`)
- list the std modules a program may use, the prelude included → `publicStdModules`; those an import may name → `importableStdModules` (`src/stdlib/stdlib-loader.ts`)

## One-way rules

- For an integer quotient or remainder, use `div` and `%` for truncation, or `floorDiv` and `mod` for flooring. In generic code `Remaindering` supplies `op_remainder`. Decimal aligns units before applying the integer rules.

- What a std module says to its users is its docstrings: the module's own, with an example, and one per public declaration (a type alias or a constant, which takes none, has the comment right above it), saying what it does and what surprises, in the words of a program's author. The site, the skill and a hover show that text, and no comment beside it. What a maintainer needs is a comment, the module's banner or one at the declaration, saying only what the docstring leaves out (`src/documentation/std.sweep.test.ts` holds each module to this).

- Every std module is listed once in `src/stdlib/std-sources.ts`; `stdlibLoader` reads it without natives (a cruiser rule), and `stdModules`, then `stdNatives`, attach the natives by name.
- A std function that can be written over existing functions and the language's operators is `.ista` (AGENTS.md, Reduce): methods taking a function value (`map`, `filter`, `sort`, `futures.retry`, `docs/arch/architecture.md`), defaults, and helpers over other externs. A native is a primitive every backend implements (`docs/work/done/ir-first/design.md`): an operation on two operands of one type, a collection's length, item, key lookup and change, a string's code points, search and cut, what host libraries define (Unicode case and graphemes, regex, crypto, time zones), and the runtime's seams. Rules over positions and ranges keep their one home in `positions.ts` and `ranges.ts`, so the natives reading by them (`at`, `slice`, indexing by a range, `random.integer`) stay native. A loop in std code reads a string by offset (`_find`, `_between`), never by code point position, so it stays linear (`src/stdlib/strings/linearity.sweep.test.ts`).
- A std native's key restates its `.ista` extern's signature (`docs/audit/dry-review-2026-11-13.md`, finding 10): change both in one commit.
- Extern types needing canonical equality keep their one form as the extern payload: `time.Zone` its canonical string, `decimal.Decimal` its units and scale, which only its module's code builds (`docs/arch/architecture.md`).
- External input failures (`parse`, `crypto.decode`, `json.parse`) return `Result`; broken preconditions throw `Panic`; broken invariants call `unreachable`.
- A native keeps no language value past its call outside the instance: it returns it, changes a value it takes by `&` through `NativeContext.changes`, or stores it through a capability (`NativeFutures`, `NativeWeakSide`, `NativeResources`, `NativeTesting`, `NativeEncodings`), never in a closure or module state. Lifetimes read holders from registers and heap objects alone (`src/runtime/run/holders/lifetimes/index.ts`).

## Recipes

### Add a std module

1. Create `src/stdlib/<name>/<name>.ista` (and `natives.ts` if it declares `extern`s, building keys with `keys.of`, `keys.ofStatic`, `keys.type`).
2. List its source in `src/stdlib/std-sources.ts`, and its natives, if any, in `src/stdlib/std-modules.ts` (and `src/foundation/language/well-known/index.ts` + `stdRoles` only if used by language role).
3. Add language tests in `src/stdlib/<name>/<name>.test.ista`.

### Add a native capability

1. Define `NativeXxx` and `WithXxx` in `src/runtime/natives/run-capabilities.ts` (a part of the running instance) or `instance-capabilities.ts` (other instances, contexts, tests), and add `WithXxx` to `NativeCapabilities` in `src/runtime/natives/index.ts`.
2. Build and wire the capability for a run in the context `bindNatives` builds (`src/runtime/run/externs.ts`).
3. Type the natives that use it as `Native<NativeContext & WithXxx>` / `Natives<NativeContext & WithXxx>`.
