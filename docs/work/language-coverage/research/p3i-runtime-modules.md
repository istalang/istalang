---
description: Raw rule-by-rule coverage map of spec §19.2's runtime-side std modules (json, _endings, lifetimes, log, runtime, inbox, collections, futures, rpc, fanout, testing, package) and the WeakMap/futures alias rows, with evidence, untested boundaries, host-only rules, peer-suite ideas and spec gaps
status: active
last_updated: 2026-12-15
---

# p3i research: §19.2 runtime-side std modules

Scope: `docs/spec/19-standard-library/02-standard-modules.md`, table rows `json`, `_endings`,
`lifetimes`, `log`, `runtime`, `inbox`, `collections`, `futures`, `rpc`, `fanout`, `testing`,
`package`, plus the "Standard function aliases" rows for `WeakMap<K, V>` and `futures`.

Method: split each row into one rule per clause, then searched `src/stdlib/<m>/*.test.{ista,ts}`,
`src/runtime/**/*.test.ts`, `src/packages/**`, `src/cli/commands/**`, `src/project/**`,
`test/conformance/**`, `test/golden/**` by module, function and diagnostic names. No tests were
run. Evidence is HEAD (`b813e4931`) unless marked otherwise.

**Concurrent edits seen while researching (uncommitted, another agent):**
`src/stdlib/json/json-union.test.ts` is being renamed to `json-literals.test.ts` and most of its
cases moved into `src/stdlib/json/json.test.ista` (new suite `"json › the Json union"`); new
`test/conformance/19-standard-library/02-standard-modules/invalid-json-imports.ista` and
`invalid-json-names.ista` (old variant names `Null`, `Integer`... give 4009/4000). Rules below that
cite `json-union.test.ts` stay covered after that move.

Legend: **covered** = accepted and rejected/boundary sides asserted where the rule has them;
**thin** = only the happy path, a single case, or only incidental (used for something else);
**missing** = nothing asserts it. Path prefixes: `std/` = `src/stdlib/`, `cf/` =
`test/conformance/`, `rt/` = `src/runtime/`.

## Counts

| Module | covered | thin | missing | rules |
|---|---|---|---|---|
| json | 14 | 6 | 1 | 21 |
| _endings | 4 | 0 | 1 | 5 |
| lifetimes | 11 | 5 | 0 | 16 |
| log | 6 | 1 | 1 | 8 |
| runtime | 16 | 3 | 4 | 23 |
| inbox | 6 | 0 | 0 | 6 |
| collections | 7 | 2 | 4 | 13 |
| futures | 26 | 4 | 3 | 33 |
| rpc | 9 | 3 | 1 | 13 |
| fanout | 10 | 2 | 0 | 12 |
| testing | 12 | 0 | 0 | 12 |
| package | 11 | 0 | 0 | 11 |
| aliases (WeakMap, futures) | 1 | 1 | 0 | 2 |
| **total** | **133** | **27** | **15** | **175** |

## json

| # | Rule (clause) | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| J1 | "`Encodable` and `Decodable`, the traits of types that cross as JSON" | covered | `cf/17-programs-and-the-host/04-values-at-the-boundary/invalid-json.ista` (function, non-Stringable map key, toJson without fromJson refused); `cf/08-generics-and-traits/02-traits/traits-json.ista` (anonymous structs derive both) | a `shared struct` (not Sendable, so not Encodable per json.ista "Each implies Sendable") passed to `json.stringify` |
| J2 | "their `toJson` and `fromJson` for every primitive" | thin | Int/Float/Bool/String via `json-read.ista`, `json-write.ista`; `Float.fromJson` of a fraction | `Unit` ↔ `null` (`Unit.fromJson` refusing non-null), `None` codec, `Never`'s codec existing; `Float` field read from an integer token (`"ratio": 1` → `1.0`); `Int` field from `1.0` (whole → Int, so accepted?) |
| J3 | "... `Json`, `Array`, `T?` and `Map`" | covered | `json-read.ista` / `json-write.ista`: `items: Array<Item>`, `note: String?`, `tags: Map<Int, Int>` (key parse error `$.tags.x`), `raw: Json` | `Map<Bool, V>` / other Parsable keys; nested `T??` covered in `cf/04-types/02-unions/json.ista` |
| J4 | "`stringify(v)` ... through them" | covered | `json-write.ista` (outcome is stringify's form), `json-read.ista` round trip, `std/log/log.test.ista` "fields arrive as their JSON" | `Infinity`/`-Infinity` → `null` (only NaN asserted in `json-write.ista`); `-0.0` |
| J5 | "a typed `parse<T>(s) -> Result<T>`, through them" | covered | `json-read.ista` (Ok round trip, paths `$.items[0].qty`, `$.id: missing`, variant tag, tuple length, Duration text, not-JSON → code `json`) | empty string, trailing garbage `"1 2"`, BOM, lone surrogate `"\ud800"`, nesting past 256 (only host start tested: `rt/host/entries/starts.test.ts:27`) |
| J6 | "which refuses an object naming one key twice" | **missing** | none. Impl: `src/definition/formats/codec.ts` uses lossless-json `parse`, which throws only when the duplicate's value differs: `{"a":1,"a":1}` parses, `{"a":1,"a":2}` is refused (verified with node). `json-values.ts` banner says "a key given twice with different values is refused" — contradicts the spec | equal duplicate, unequal duplicate, duplicate nested inside an array, duplicate in a typed `parse<Struct>` |
| J7 | "`Json`, the recursive union `None \| Bool \| Int \| Float \| String \| Array<Json> \| Map<String, Json>`" | covered | `json-union.test.ts` "matches all seven Json members exhaustively" (moving to `json.test.ista`); `cf/04-types/02-unions/json*.ista`; `invalid-json-names.ista` (uncommitted) | — |
| J8 | "holding JSON of any anonymous struct" | thin | `traits-json.ista` (anonymous struct encodes with sorted keys) | `json.encode(struct{a: 1})` assigned to `Json` then matched as `Map<String, Json>` |
| J9 | "written as plain values at any depth (`const j: Json = [...]`, or ... an indented value)" | covered | `json-union.test.ts` "builds nested Json values from plain bracket literals and indented values"; property "Json literals of generated nesting equal json.parse<Json>" | — |
| J10 | "taken apart by type patterns (`case Int as n`, ...)" | covered | same file, exhaustive match without `case _` | — |
| J11 | "a JSON number an `Int` where it is whole and a `Float` otherwise" | thin | `json-union.test.ts` "reads integer tokens as Int and fractional tokens as Float" (`42`, `42.5` only) | `1.0`, `1e2`, `-0`, `0e1` (whole → Int per spec; impl `Number.isInteger` agrees); `12345678901234567890.0` (not integer syntax, so `Number()` rounds before `BigInt` — loses digits); `1e400` (impl: Err "JSON can't hold the number Infinity"); `1e-400` (→ 0, whole → Int?); integer beyond 2^53 parsed exact (only via `@JsonBigInt` string path) |
| J12 | "so `Json?` is `Json`" | covered | `json-union.test.ts` "collapses Json? to Json" | — |
| J13 | "`has(k)` tells a missing key from a stored `null`" | covered | `json-union.test.ts` (literal map); `std/json/json.test.ista` "calls supplied codec once" (missing field skips codec, `null` reaches it) | `has` on a map from `json.parse<Json>("{\"k\":null}")` (only literal maps) |
| J14 | "`encode(v) -> Json`" | covered | `json-union.test.ts` round trip; `rt/host/boundary/host-identity.test.ts` (same JSON object for an unchanged value) | — |
| J15 | "`decode<T>(j) -> Result<T>`" | thin | `json-union.test.ts` "round-trips ... derived struct codecs" (Ok only) | Err path: `json.decode<Int>("x")` message `$: expected an integer, found a string` |
| J16 | "`encodeText(v)` ... the codecs of a type that crosses as the text its `toString` writes" | covered | `json-write.ista` (`Money` via `encodeText`) | — |
| J17 | "`decodeText<T>(j, path)`" | thin | Parsable failure via `Duration` (`$.due: 'P1Y' is not ...`) in `json-read.ista` | non-string JSON (`"due": 5` → `expected a string`); a user type whose `fromJson` is `decodeText(json, path)` |
| J18 | "the `JsonName` ... annotation" | thin | write side only: `json-write.ista` (`order_id`); misuse `invalid-json.ista` (`_type`) | **read side**: `json.parse<T>` of a field under its JSON name, and that the Ista name is then `missing` |
| J19 | "`JsonSkip`" | covered | write left out (`json-write.ista`), read gives `default()` (`json-read.ista` "skipped 7") | `@JsonSkip` field with an initializer (initializer vs `default()`) |
| J20 | "`JsonBigInt`" | covered | `json-write.ista` (written as string), `json-read.ista` (read from string) | read from a plain JSON number (impl `_decodeBigInt` accepts `Int` too) |
| J21 | annotations misplaced/mistyped (§5.5 via this row) | covered | `cf/05-declarations/05-annotations/boundary-invalid-annotations.ista`, `anonymous-structs-invalid-annotations.ista` | — |

## _endings

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| E1 | "`resultOfEnding`, how a call the runtime ran apart ended": `Ok` of what it gave | covered | `cf/17-programs-and-the-host/01-program-structure/isolate.ista` ("Ok 3"), `call-answers.ista`, `instances.ista` | `Unit`/`None` result (given array of one `none`) |
| E2 | ... `Err` of its panic, code `panic` | covered | `isolate.ista` ("Err panic: no stock"), `std/runtime/runtime.test.ista` "isolate gives ... its panic as an Err", `call-panics.ista` | — |
| E3 | the `Err` carries the panic's trace (`_endings.ista`: "Err of its panic's message and trace") | **missing** | no test reads `error.trace` of an isolate/spawn/call Err (`results.ista` reads traces of locally built Errors only) | trace non-empty and naming the panicking frame |
| E4 | "Its `_` makes it internal to the standard library, so no program imports it" | covered | `src/project/packages/packages.test.ts` "of the std is refused to a user's import" (4027); `packages-edges.test.ts` "refuses a user's re-export or test of `/std/_endings`, and a dependency's import" | could also be a `cf/13-modules-and-packages` checked module with `#~^ 4027` |
| E5 | the std's own modules import it | covered | same test ("and the std's own accepted"); `src/project/project.test.ts` lists `/std/_endings` loaded | — |

## lifetimes

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| L1 | "`Holds<T>`, on an extern struct, says a value of it holds what a value of `T` holds" | covered | `src/compiler/checker/rules/lifetimes/type-facts/externs.test.ts` "is what its @Holds names" | — |
| L2 | "a tuple listing several types and `()` none" | covered | same file "a weak reference's nothing", "is a tuple argument whole where @Holds names its parameter alone" | — |
| L3 | "where it would otherwise hold its type arguments" | covered | same file "is its type arguments without one" | — |
| L4 | "`Keeps`, on a function, maps each parameter's name to the names of the parameters whose values it comes to hold" | covered | same file "is its @Keeps', by position: a slot's put keeps the value put" | — |
| L5 | "otherwise a parameter taken by `&` keeps every other and nothing else is kept" | covered | same file "is, without one, what each & parameter may store: every other", "is nothing for one taking nothing by &" | — |
| L6 | "on one with a body, it stands for the body" | thin | accepted on a std function with a body ("for @Keeps any of the std's functions"); that callers read it instead of the body is not asserted | a std fn with a body whose `@Keeps` is narrower than the body, showing the annotation wins |
| L7 | "they stand only on the std's declarations" | covered | `cf/05-declarations/05-annotations/invalid-generic-annotations.ista` (5750, 5751); `externs.test.ts` "is only the std" | — |
| L8 | `@Keeps` names only the function's parameters (5752) | covered | `externs.test.ts` "names only parameters the function has" | — |
| L9 | `@Holds` only on an extern struct | covered | `externs.test.ts` "is, for @Holds, only an extern struct" (5750, 5903) | — |
| L10 | "The prelude imports them" | thin | implicit: prelude.ista imports `Holds, Keeps` (plus `Sends, Takes, UnboundedSize`) | — |
| L11 | "`holder()` gives a shared `Holder<M>` whose mark is inferred from its uses" | thin | `std/lifetimes/lifetimes.test.ista` (holder in plain fn and ista fn); `cf/16-.../hold-scopes.ista` | mark inference failing (a holder used by both live and ista code), `Holder` aliasing (shared: `alias = hold` covered) |
| L12 | "`hold e()` eagerly calls `e` and keeps the returned value" | covered | `lifetimes.test.ista` "takes values of any type", "cancels a kept call"; `hold-scopes.ista`, `defer.ista` | — |
| L13 | "`start(job)` calls an async function and returns its future" | thin | only `lifetimes.test.ista` `runningHolder` (`hold start(job)`) | `start` outside `hold`; `start` in live code; that the job runs eagerly |
| L14 | "`onExit` returns a `Deferred<M>` whose disposal runs its Unit callback" | covered | `cf/16-.../defer.ista`, `generic-cleanup.ista`, `lifetimes.test.ista` | — |
| L15 | "All five names are re-exported by the prelude" | thin | used unimported everywhere (`holder`, `onExit`, `start`, `Holder<Ista>` in `invalid-holder-cycles.ista`) | `Deferred` named as a type without an import |
| L16 | "Holding a value that would make a cycle reaching a disposable is a compile error" | covered | `cf/16-.../invalid-holder-cycles.ista`, `invalid-cycle.ista` | — |

## log

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| G1 | "`debug`, `info`, `warn` and `error`, each taking a message" | covered | `std/log/log.test.ista` "each level writes its records" | — |
| G2a | "optionally `fields` of any `Encodable` type" | covered | `log.test.ista` "fields arrive as their JSON" (anonymous struct, array) | `Json` value, `none` as fields |
| G2b | (rejected side) fields that aren't `Encodable` | **missing** | — | `log.info("x", fn(): 1)`, `log.info("x", new Shared<Int>{value: 1})` |
| G3 | "all through one extern, `write(level, message, fields: json.Json)`" | covered | `log.test.ista` mocks `log.write` | — |
| G4 | "so mocking `write` captures every log" | covered | same | — |
| G5 | "A record, holding its level, message, fields, instance and its segment's start time" | thin | `src/cli/commands/run.test.ts` "writes each committed log record ... as a line of JSON" (`instance: any`, `time` ISO only); `src/cli/commands/test.test.ts` (`instance: 'test'`) | time equals the **segment's start** (`now()` at segment start), not wall clock at `write`: two records in one segment separated by a FakeClock advance share a time; spawned instance's name (`test/1`) |
| G6 | "reaches the host when its segment commits" | covered | `test.test.ts` (record "kept" before `commit()` reported); `rt/host/contexts.test.ts` logged messages | record order across two segments |
| G7 | "a segment that is discarded logged nothing" | covered | `rt/host/instances/commits.test.ts` "lets out its end alone: no spawn, no log record"; `test.test.ts` ("lost" after commit then panic) | re-run segment (`spawnCrashingEveryAwait`): each record logged once, not twice |

## runtime

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| R1 | "`id()`, the instance's name: a context's key" | thin | incidental: `runtime.run(runtime.id())` in most conformance programs; `rt/host/contexts.test.ts:284` (`named()` but asserts the `/` panic) | `await runtime.run("order-7") fn(): runtime.id()` == `"order-7"` |
| R2 | "... a spawned instance's" | covered | `std/runtime/runtime.test.ista` "id is the instance's name, a spawned one's after its parent's" (`test/1`) | second spawn `test/2`, grandchild `test/1/1` |
| R3 | "... or a live run's as its host started it" | thin | incidental (goldens `start-by-key`) | — |
| R4 | "`version()`, the content hash of the program it runs" | covered | `runtime.test.ista` (64 chars, equal in spawned instance) | differs for a changed program |
| R5 | "which is fixed for its life (§14)" | **missing** | `rt/host/deploy.test.ts` tests storing Definitions, not `version()` after a redeploy | instance resumed after a second program is deployed still reports its first version |
| R6 | "`keyOf(f)` ... a top-level function's" | covered | `std/runtime/key-of.test.ts` "gives the start key of a function value" | — |
| R7 | "or the lambda's a top-level constant holds" | covered | same (`top`, `typed`) | — |
| R8 | "read off the value, so one kept in a field of a wider function type keeps it" | covered | same (`wired.run`, `wired.also`); `key-of-wiring.test.ts` "held in a constant of a wider type" | — |
| R9 | "among the starts the program was built with" (a build naming `--start` gives none for others) | **missing** | no test builds with restricted starts and reads `keyOf` | — |
| R10 | "(a test program has those of a whole build)" | **missing** | no `.test.ista` reads `runtime.keyOf` | — |
| R11 | "`none` for any other function, one capturing values" | covered | `key-of.test.ts` (`capturing`) | — |
| R12 | "or a local one" | covered | same (`local`) | — |
| R13 | "or a value that is no function" | covered | `key-of.test.ts` 2nd test (`keyOf(3)`) | — |
| R14 | "ista code takes a live function's key" | covered | `key-of.test.ts` 2nd test; `key-of-wiring.test.ts` 2nd test (duplicate, see below) | — |
| R15 | "`commit()`, an already-resolved future: `await runtime.commit()` commits without waiting" | covered | `cf/14-persistence/00-persistence/commit.ista`; incidental in every `select` that uses `case runtime.commit()` to lose other cases | — |
| R16 | "`isolate(f)` ... runs `f` ... as an instance of its own ... `f`'s result" | covered | `isolate.ista`, `runtime.test.ista`, `cf/06-functions/.../functions.test.ista:85`, `aliasing.test.ista:65` | — |
| R17 | "or its panic as an `Err`" | covered | same | — |
| R18 | "`f`, a sendable function taking nothing" (rejected side) | **missing** | no checker case refusing `runtime.isolate` of a capturing non-sendable lambda or a function with parameters | — |
| R19 | (impl/§17.1) the panic terminates that instance, disposing what it holds | thin | `test/golden/scenarios/instance-ends.ista` | disposable held by isolated instance is disposed on panic |
| R20 | "`delegate(job)`, ista code's effects" | covered | `std/runtime/delegate.test.ts` (11 cases: once after commit, crash, withdrawn, select loser, restart, refusals) | — |
| R21 | "for live code, `hostStore()`, `Runtime.open(store)`" | covered | `cf/17-.../runtime-disposable.ista`, `call-answers.ista`; `rt/host/contexts.test.ts` | — |
| R22 | "a runtime's `call(key) f(args)` giving a `Call<R>`" | covered | `call-answers.ista`, `call-panics.ista`, `call-invocations.ista`, `context-call-copies.ista` | — |
| R23 | "`run(key) f(args)`, which run ista code in contexts" | covered | almost every whole-program conformance file | — |

## inbox (rules owned by §15.3; this row only names them)

| # | Rule | Status | Evidence |
|---|---|---|---|
| I1 | "`Inbox<T>`, a FIFO message queue built on slots" | covered | `cf/15-concurrency/03-inboxes/inbox.ista`; `std/inbox/inbox.test.ista` |
| I2 | `send` | covered | same |
| I3 | `sendRevertible` | covered | `cf/15-.../03-inboxes/retraction.ista`, `holder-keeps-nothing.ista`, `invalid-revertible.ista`; `inbox.test.ista` |
| I4 | `receive` | covered | `inbox.test.ista` "receivers" suite |
| I5 | `pending` | covered | `inbox.test.ista` "inbox › pending" (empty, oldest first, retracted left out) |
| I6 | "`Revertible<T>`, the holder of a revertible message" | covered | `retraction.ista`, `holders-through-containers.ista` |

## collections (WeakMap)

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| W1 | "`WeakMap<K: Disposable, V>`" (rejected side) | **missing** | — | `WeakMap.create<Int, String>()`, `WeakMap<String, Int>` as a type |
| W2 | "a shared struct" | **missing** | — | `const alias = map; alias.set(k, 1); map.get(k) == 1` |
| W3 | "keeping an entry only while its key is alive" | covered | `std/collections/collections.test.ista` "keeps an entry while its key lives", "lets go of an entry and its value once its key is disposed" | — |
| W4 | "`WeakMap.create<K, V>()`" | covered | same | — |
| W5 | "`get(k) -> V?`" | covered | "gives what was set for a key, and none for another" | `V` itself optional (`WeakMap<K, Int?>` storing `none` vs missing; `has` tells them apart) |
| W6 | "`set(k, v)`" | covered | "setting a key again replaces its value" | replacing keeps one watch (impl), old value released |
| W7 | "`has(k)`" | covered | first test | — |
| W8 | "`includes(k)`, the same test, which `in` calls" | thin | `key in map` / `other not in map` in first test; `map.includes(k)` never called directly | direct call |
| W9 | "`delete(k)` (whether it held `k`)" | covered | "delete says whether the map held the key" | — |
| W10 | "the entry and its value are released when that future resumes, after the segment that disposed the key" | thin | "lets go of an entry ... once its key is disposed" (awaits `value.disposed()`), snapshot variant | value's `WeakRef` still derefs in the same segment right after the key is dropped, and not after the next commit |
| W11 | "Like JavaScript's, it can't be listed" | **missing** | — | `for k, v in map`, `map.keys()`, spread, `json.stringify(map)` rejected |
| W12 | "... or counted" | **missing** | — | `map.length()`, `map.size()` rejected |
| W13 | map holds no key (§16 via "keeping an entry only while its key is alive") | covered | "holds no key" | — |

## futures

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| F1 | "each once over the kind ... so futures of two kinds in one call are an inference error" | covered | `std/futures/futures.test.ts` "futures over two kinds is an inference error" (5100) | same for `all`, `race`, `timeout(liveFuture, ...)` in ista code |
| F2 | combinators run in either kind | covered | `futures.test.ts` "futures in live code" (every scenario as a live run) | — |
| F3 | `first`: "gives the position and value of the first to arrive" | covered | `futures.test.ista` "gives the position and value of the first to arrive" (+ re-run); `cf/06-functions/01-function-declarations/futures.ista` | — |
| F4 | "the lowest position among those resolved before the await" | covered | "gives the lowest position among those arrived before it was awaited"; `futures.ista` (`both`) | — |
| F5 | "the first the event resolves among those resolving together" | thin | through `select` only: `cf/15-.../01-slots/waits.test.ista:205`, `futures.test.ista` "wins in a select when its future settles ahead..." | `first([s.read(), s.read()])` both served by one put → position 0; two timers due at one instant set in reverse order |
| F6 | "and the others take nothing" | covered | `waits.test.ista:213` "futures.first takes nothing from a later future once an earlier one had resolved"; "loses cleanly in a select" | — |
| F7 | "races a list of futures once it is awaited" | covered | F4 evidence; `firstPolledWhenOneArrived` | — |
| F8 | "it panics, awaited on an empty list" | covered | "panics awaited with no futures"; live `raceOfNone` | `first([])` made but never awaited does not panic |
| F9 | `first` "disposes none of them" | thin | `cf/15-.../02-futures-and-resolvers/callbacks.test.ista` "the losing futures.first and select cases are disposed" shows temporaries go, not that a held one survives | loser held in a variable still resolves later |
| F10 | "The others are async functions, which watch their futures from the call on" | covered | "futures › watching from the call on" suite | `timeout`'s limit counted from the call, not the await |
| F11 | "each future is awaited in a call of its own, so it keeps its place in its slot's queue between two arrivals" | covered | same suite (all/any/quorum/allSettled keeping their takes' place) | — |
| F12 | `all`: "every `Ok` value in position order" | covered | "gives every Ok value in position order" (+ live) | same future at two positions |
| F13 | "or the first `Err` as soon as it arrives" | covered | "gives the first Err as soon as it arrives, while the others still wait" | two Errs arriving in reverse position order → the first arrived |
| F14 | `all([])` → `Ok([])` (spec silent, see S3) | covered | "of no futures is Ok and empty" | — |
| F15 | `allSettled`: "every value in position order, once all resolved" | covered | "gives every value in position order once all arrived" | `allSettled([])` |
| F16 | `race`: "the first value" | covered | "gives the first value to arrive" | already-resolved ties → lowest position |
| F17 | `race` "panics on an empty list" | covered | "panics on no futures" (ista + live) | — |
| F18 | `any`: "the first `Ok`" | covered | "gives the first Ok to arrive, past the errors before it" | — |
| F19 | "or every error in position order once all failed" | covered | "gives every error in position order once all failed" | — |
| F20 | `any([])` → `Err([])` (spec silent, see S3) | covered | "of no futures is an empty Err" | — |
| F21 | `quorum`: "the first `n` `Ok` values in the order they arrived" | covered | "gives the first n Ok values in the order they arrived" | `n == fs.length()` (all must succeed) |
| F22 | "or the errors once `n` can't be reached" | covered | "fails once n can't be reached, with the errors in position order" | which errors: only those so far (impl) |
| F23 | "panics unless `0 <= n <= fs.length()`" | covered | "panics when n is more than the futures", "panics when n is negative"; "of zero is Ok and empty" | `quorum(0, [])` (allowed); `n == length` boundary |
| F24 | `timeout(f, d)`: "the value, or `none` if `d` passes first" | covered | timeout suite: in time, none after limit, arrives just before / just after | `d = 0s`, negative `d`, value and deadline in one event (S5) |
| F25 | `retry(times = 3, backoff = 1s, attempt)` defaults | thin | `succeedingThirdTime` uses default `times` but passes `backoff: 1s` explicitly; `succeedingFirstTime` uses both defaults but never waits | default backoff observed (`retry(attempt: ...)` failing twice waits 1s then 2s) |
| F26 | "`attempt`, its trailing lambda (§6.5)" | **missing** | all calls pass `attempt:` or positionally; `cf/06-functions/05-trailing-lambdas/trailing.ista` uses a local `retry`, not `futures.retry` | `futures.retry(5) { save(order) }`, short form `futures.retry(backoff: 2s) save(order)` |
| F27 | "a plain or `async` function returning a `Result`" | covered | `failingTwice` (plain), `succeedingThirdTime` (async) | — |
| F28 | "up to `times` times, waiting `backoff` before the first retry and twice as long before each next one" | covered | "waits backoff before the first retry and twice as long before the next" (+ crash-every-await), live `retrySucceedingThirdTime` (`[0, 1000, 3000]`) | `times = 1` makes one attempt and never waits; no wait after the last failure |
| F29 | "gives the first `Ok` or the last `Err`" | covered | "gives the last Err once every attempt failed", "gives the first Ok without waiting" | — |
| F30 | "it panics when `times < 1`" | covered | "panics with no attempt to make" (`0`) | negative `times` |
| F31 | "none disposes a future it is given: it lets go of them when it returns" | **missing** | — | `all`/`any`/`race`/`quorum`/`timeout`: a loser still running after the combinator returned, when held |
| F32 | "a loser nothing else holds, such as one created in the call's own statement, is disposed once that statement has ended and the combinator returned" | thin | only `first` inside `select`: `callbacks.test.ista` `losersDisposed` | `await futures.race([slow(), fast()])`: `slow`'s `try ... catch` (cancellation) runs after the statement |
| F33 | "while one held in a variable lives on (§16)" | **missing** | — | `const slow = slowCall(); await futures.race([slow, fast()]); await slow` gives its value |

## rpc

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| P1 | "`create<P, R>()` makes a `Method<P, R>`" | covered | `std/rpc/rpc.test.ista` all tests | — |
| P2 | "`m.call(msg)` returns a `Future<Result<R>, Ista>`: the reply" | covered | "replies with what the handler returns" | — |
| P3 | "an `Err` with code `unanswered` ... because the server handling it is disposed" | covered | "fails a call whose server is disposed while handling it" | message text (spec gives none) |
| P4 | "... or the method dies with the call still queued" | covered | "fails a call still queued when its method dies" | — |
| P5 | "A call is sent revertibly and held while its caller waits, so one whose caller lets go of it before a server takes it ... is withdrawn" | covered | "withdraws a call its caller lets go of before a server takes it" (`drop`) | — |
| P6 | "such as a loser of a `select`" | **missing** | — | `select: case m.call(1): ...; case runtime.commit(): ...` then a server serves only later calls |
| P7 | "waiting callers don't keep the method alive" | thin | implied by P4 (`rpc.create<Int, Int>().call(1)` resolves unanswered) | a caller awaiting while the only other reference is dropped, server never attached |
| P8 | "`m.onMessage(handler)`, for a plain or `async` handler from `P` to `R`" | covered | plain ("replies with what the handler returns"), async (`servingTwoCalls`) | — |
| P9 | "serves calls one at a time in the order they arrived" | covered | `servingTwoCalls` via `runAndReRun` | — |
| P10 | "the handler's return value being the reply" | covered | P2 | — |
| P11 | "until the future it returns is disposed" | thin | disposal mid-call only (P3) | after `drop server`, a later call stays queued / goes to another server, not to the dropped one |
| P12 | "Several servers of one method share its calls, each call going to one of them" | covered | "shares the calls among its servers, each call going to one" | longest-waiting server gets the next call |
| P13 | "each reply travels in a one-shot slot" (reply given once) | thin | implicit | — |

## fanout

| # | Rule | Status | Evidence | Untested boundaries |
|---|---|---|---|---|
| B1 | "`create<M>()` makes a `Bus<M>`, disposable like an inbox" | thin | `drop bus` in "ends once the bus is disposed" | `WeakRef(bus).disposed()` resolves when the last holder lets go |
| B2 | "`bus.subscribe(handler)`, for a plain or `async` handler of `M`" | covered | `std/fanout/fanout.test.ista` (plain and async handlers) | — |
| B3 | "returns a `Future<Unit, Ista>`" | covered | `await subscription` | — |
| B4 | "runs the handler for each message sent after the call" | covered | "gives a subscriber only the messages sent after it subscribed" | message sent in the same segment just before `subscribe` |
| B5 | "in the order they were sent" | covered | "delivers each message to every subscriber, in the order they were sent" | — |
| B6 | "one at a time" | covered | "runs an async handler for one message at a time" | — |
| B7 | "until it is disposed" | covered | "stops once its subscription is disposed" | — |
| B8 | "or until the bus is disposed and it has handled every message sent before" | covered | "ends once the bus is disposed and every message sent before is handled" | slow async subscriber still draining after bus disposal |
| B9 | "a subscription doesn't keep the bus alive" | thin | implied by B8 (`drop bus` disposes while a subscription is held) | bus dropped by scope end with only a subscription left |
| B10 | "`bus.send(msg)` delivers a message to every subscriber" | covered | B5 | send with zero subscribers |
| B11 | "`bus.sendRevertible(msg)` returns a `Revertible<M>` whose release retracts the message from every subscriber that hasn't read it yet" | covered | `retractingTheSecond` via `runAndReRun` (quick read it, gated one doesn't) | release before any subscriber read it; release after the bus is disposed |
| B12 | "Messages form one stream of slots that every subscriber reads" | covered | `retractingTheSecond` (slow subscriber doesn't hold up the quick one) | — |

## testing (rules owned by §18; this row only names them)

| # | Rule | Status | Evidence |
|---|---|---|---|
| T1 | "Test modules only (§18)" | covered | `cf/18-testing/00-testing/invalid-imports.ista` |
| T2 | "the `Suite` annotation and `Test`" | covered | `cf/18-testing/00-testing/invalid-suites.test.ista`; `rt/testing/run-tests.test.ts` |
| T3 | "`mock` and `Mock<F>`" | covered | `rt/testing/mocks.test.ts` (12 cases); `std/testing/testing.test.ista` "testing › mock"; `invalid-helpers.test.ista` |
| T4 | "`spawnCrashingEveryAwait`" | covered | `run-tests.test.ts` "run each segment twice before committing it"; `std/testing/re-runs.test.ista` used by futures/rpc/fanout |
| T5 | "an `Instance`'s inspection (`idle`, `reaches`, `waitingAt`, `state`)" | covered | `run-tests.test.ts` "are watched through idle, reaches, waitingAt, state and result" |
| T6 | "`InstanceState`" | covered | same |
| T7 | "`handle<T>()`" | covered | `run-tests.test.ts` "handles"; `invalid-helpers.test.ista` (host types only) |
| T8 | "`test`, `group`, `skip`, `only`" | covered | `testing.test.ista` "testing › tests"; `run-tests.test.ts` focus/skip cases |
| T9 | "`Setup`, `setups`" | covered | `testing.test.ista` "testing › setups" |
| T10 | "`FakeClock`" | covered | `testing.test.ista` "testing › FakeClock" (incl. negative advance panics) |
| T11 | "`FakeQueue`" | covered | `testing.test.ista` "testing › FakeQueue" |
| T12 | "`assert`, `assertEq` and `expectPanic`" | covered | `testing.test.ista` "testing › assertions" |

## package

| # | Rule | Status | Evidence |
|---|---|---|---|
| K1 | "`Package`, with its `name`, `version`, `ista` range, `license`" | covered | `src/packages/schema/manifest-check.test.ts` (`required` lines) |
| K2 | "optional `description`, `authors`, `keywords`, `homepage`, `programs` and `links`" | covered | `src/packages/schema/codec/manifest.test.ts` "leaves out every field at its default"; `manifest-check.test.ts` "reads `none` for a homepage left out" |
| K3 | "`Source`, a link's `Git(url, ref, dir)`" | covered | `codec/manifest.test.ts` "reads back as those values, every field and kind of source"; `manifest-edits.test.ts` |
| K4 | "`Path(dir)`" | covered | same |
| K5 | "`Symlink(path)`" | covered | same; `manifest-check.test.ts` "places a resolved graph's error" (danglingSymlink); `graph/sharing.test.ts` incompatibleSymlink |
| K6 | "`Lock`, `Locked` and `Pinned`, each copy's resolved source" | covered | `src/packages/schema/codec/lock.test.ts`; `graph/lock-state.test.ts` |
| K7 | "A manifest exports `const package = Package: …`" | covered | `manifest-check.test.ts` "reports a module declaring no `const package`", "a `const package` that is no Package" |
| K8 | toolchain checks "a semver `version`" | covered | `manifest-check.test.ts` (6003); `src/packages/manifest.test.ts` versionOf |
| K9 | "a Git `name`" | covered | 6002; `manifest.test.ts` packageNameOf |
| K10 | "a link key's form" | covered | "reports a link's key that is no mount, or one under a reserved root"; "a link written twice under keys alike once normalized" |
| K11 | "each program's name and entry" | covered | "reports a program's bad name at its key and a bad entry at its value" (6006, 6007); 6020 |

## Standard function aliases

| # | Rule | Status | Evidence |
|---|---|---|---|
| A1 | `WeakMap<K, V>`: `includes` → `has` | thin | only via `in` (`collections.test.ista`); never `map.includes(k)`, and no rename/quick-fix check that `includes` is an alias |
| A2 | `futures`: `some(futures)`, `every(futures)` → `any`, `all` | covered | `futures.test.ista` calls `futures.every` (all suite) and `futures.some` (any suite); `src/compiler/alias-rewrites/index.test.ts` |

## Rules only testable from TS / host APIs (not a `.ista` suite)

- **G5, G6, G7 (log records)**: a suite sees only `write` calls through a mock, made when the call
  runs, before its segment commits; whether a record reaches the host, its `instance` and `time`,
  and that a discarded segment's record never does, live only in the host's log sink
  (`reports.logs`, `ista run` stderr, `ista test` output).
- **R1, R3 (`id()` of a context / a live run)**: needs a host starting a run or opening a context by
  key. A whole-program conformance file with `live async fn main` can do R1 (`runtime.run("k")`),
  so R1 is conformance-able; R3 needs a host start by an arbitrary key (golden scenario).
- **R5 (`version()` fixed for life)**: needs two deploys over one store and a resumed instance.
- **R9 (keyOf among the build's starts)**: needs a build with restricted starts (`--start`).
- **R20 (`delegate`)**: a test serves no jobs (`run-tests.test.ts` "fails on a job it delegates"),
  so only a runtime serving jobs shows them run.
- **J14 (encode identity to the host)** and host-side JSON depth limit: the host's object identity.
- **L1–L9 (`@Holds`, `@Keeps`)**: only the std may carry them, so a test must load an extra std
  module (`externs.test.ts` `reportedInStd`); user code can only show the refusal (L7).
- **E4 (dependency's import of `/std/_endings`)**: needs a package layout on disk; the user's own
  import (4027) is conformance-able.
- **K1–K11 (package)**: manifests and lockfiles are project files the toolchain reads from disk.

## Peer-suite ideas

| Peer area | Case(s) | Pins |
|---|---|---|
| JSONTestSuite (nst/JSONTestSuite) | `y_object_duplicated_key`, `y_object_duplicated_key_and_value` | J6 (both must be refused per spec) |
| JSONTestSuite | `i_number_huge_exp`, `i_number_real_overflow`, `n_number_infinity`, `y_number_0e1`, `y_number_real_capital_e`, `y_number_minus_zero`, `i_number_double_huge_neg_exp` | J11 (whole → Int; overflow → Err) |
| JSONTestSuite | `n_structure_trailing_#`, `n_single_space`, `n_structure_UTF8_BOM_no_data`, `i_string_1st_surrogate_but_2nd_missing`, `n_structure_100000_opening_arrays`, `i_structure_500_nested_arrays` | J5 (not-JSON → Err code `json`, depth) |
| serde_json `tests/test.rs` | `test_parse_number` (exact ints), `test_missing_renamed_field`, `test_rename_*`, error path tests (`serde_path_to_error`-style `$.a[1].b`) | J11, J18 read side, J15/J17 Err paths |
| Go `encoding/json` `decode_test.go` | `TestUnmarshal` `,string` option cases (≈ `@JsonBigInt` read from a number and from a string), `TestStringKind` (non-string map keys via text) | J20, J3 map keys |
| test262 `built-ins/Promise/all` | `resolve-element-function-*` (position order), `iter-arg-is-empty-resolve`, same promise twice | F12, F14 |
| test262 `built-ins/Promise/allSettled` | `iter-arg-is-empty-resolve`, `resolved-sequence-*` | F15 |
| test262 `built-ins/Promise/any` | `iter-arg-is-empty-reject` (AggregateError with `[]` ≈ `Err([])`), `reject-element-function-*` (errors in position order) | F19, F20 |
| test262 `built-ins/Promise/race` | `iter-arg-is-empty` (JS: pending forever; Istalang: panic — pin the difference), `resolved-sequence*` (already settled → first in iteration order) | F16, F17 |
| test262 `built-ins/WeakMap` | `prototype/delete/returns-false-when-delete-is-noop`, `prototype/set/adds-element` overwrite, absence of `size`/iterator, `has/returns-false-when-value-cannot-be-held` | W9, W6, W11/W12, W1 |
| tokio `tests/time_timeout.rs` | `completed_future_past_deadline`, `deadline_now_elapses`, zero-duration timeout | F24 tie / `d = 0` |
| tenacity / Polly retry tests | `stop_after_attempt(1)` makes one call with no wait; exponential multiplier; no sleep after last failure | F28, F30 |
| tokio `sync::broadcast` tests | `send_no_rx`, `drop_tx_then_recv_drains` (closed after draining), `lagging_rx`, new receiver misses earlier sends | B10, B8, B12, B4 |
| Go `net/rpc` `server_test.go` | `TestServeRequest`, shutdown → `ErrShutdown` for queued and in-flight calls, `TestConcurrentCalls` | P3, P4, P9, P12 |
| Go `test/chan/select*.go`, `nonblock.go` | losing select case consumes nothing | P6 (call withdrawn when losing a select) |
| Temporal Go SDK replay-safe logger (`workflow.GetLogger` suppresses logs during replay) | a replayed segment logs once | G7 under `spawnCrashingEveryAwait` |
| Temporal worker versioning / `GetVersion` | a running workflow keeps its build/version across a deploy | R5 |
| cargo `tests/testsuite/bad_manifest_path.rs`, `bad_config.rs` (invalid semver, duplicate keys), Go `modfile` path tests | manifest field checks | K8–K10 |

Skipped as no analogue: Promise thenable/species/`Symbol.iterator` cases, AggregateError shape,
JSON reviver/replacer, WeakRef/FinalizationRegistry timing (Istalang disposal is deterministic).

## Spec silent, ambiguous or self-contradictory

- **S1 json duplicate keys (spec vs impl).** Spec: parse "refuses an object naming one key twice".
  Impl (`definition/values/json-values.ts` banner, lossless-json) refuses only differing values.
  ```ista
  import * as json, Json from '/std/json'
  fn f() -> Bool: json.parse<Json>("{\"a\":1,\"a\":1}") is Err(...)   # spec: true; impl today: false
  ```
- **S2 whole numbers that JSON text spells with a fraction or exponent.** "An `Int` where it is
  whole" plus "a reader keeping exact integers": `12345678901234567890.0` is whole, but the reader
  rounds it through a double before making the `Int`; `1e400` is refused (impl) though the spec
  only says text that isn't JSON fails.
  ```ista
  json.parse<Int>("12345678901234567890.0")   # Ok(12345678901234567890)? impl: Ok(12345678901234567168)
  json.parse<Json>("1e400")                   # Err? Float infinity? spec silent
  ```
- **S3 empty lists.** Spec gives `race([])` and `first([])` a panic, but says nothing of `all([])`,
  `allSettled([])`, `any([])`; tests pin `Ok([])`, `[]`, `Err([])`. Defensible (vacuous truth), but
  `any([])` failing with no errors next to `race([])` panicking is worth one spec sentence.
- **S4 quorum's errors.** "or the errors once `n` can't be reached": which errors (only those seen
  so far, impl) and in what order (position order, impl; spec states order only for `any`).
  ```ista
  futures.quorum(2, [errA, okB, errC])   # errC then errA arrive: Err(["a", "c"]) by impl
  ```
- **S5 timeout tie and non-positive limits.** "`none` if `d` passes first": the value and the timer
  resolving in one event, and `d <= 0s` with an already-resolved future, are unspecified (impl:
  `select` order makes the value win).
  ```ista
  await futures.timeout(Slot.create<Int>().read(), 0s)   # none at once?
  ```
- **S6 retry with a negative or zero `backoff`.** Silent; `time.delay` of a negative duration is
  then the behaviour.
- **S7 log fields absent, and logging from live code.** "optionally `fields`": the record's
  `fields` without them is `{}` in impl (`_noFields`), unstated. And "reaches the host when its
  segment commits ... its segment's start time": live code has no segment (§14); impl logs live
  records too (`run-end-disposal.ista` golden logs). When do they reach the host, with what time?
  ```ista
  import * as log from '/std/log'
  live async fn main() -> Int:
    log.info("live")      # reaches the host when? time = ?
    1
  ```
- **S8 lifetimes' "five names".** The row lists `holder()`, `hold e()`, `start(job)`, `onExit` (and
  the types `Holder`, `Deferred`), then says "All five names are re-exported". Impl's five:
  `Deferred, Holder, holder, onExit, start`; `hold` is no name (it's `Holder`'s `op_call`). Also
  impl's lifetimes module has `Sends`, `Takes`, `UnboundedSize` annotations the row never names,
  while the row says the module holds "the annotations saying what the std's natives hold and keep".
- **S9 keyOf of a generic or static top-level function.** "a top-level function's" key: impl gives
  `none` for `keyOf(generic<Int>)` and for a static `Wire.zero` (`key-of.test.ts`,
  `key-of-wiring.test.ts`). The row's exclusion list ("one capturing values or a local one") doesn't
  name these.
- **S10 marks of WeakMap, rpc, fanout.** Every function of the three is `ista fn` in impl, so live
  code can't use them; the row doesn't say so (inbox's §15.3 does for inboxes). Example:
  `live fn f(): rpc.create<Int, Int>()` is a mark error by impl, unstated by §19.2.
- **S11 rpc unspecified cases.** (a) the handler panics: the instance panics, and the caller? (b) a
  call made while no server exists waits forever (no `unanswered` while the method lives); (c) a
  caller letting go **after** a server took the call: the handler still runs and the reply is
  dropped? Only "before a server takes it" is specified.
- **S12 fanout unspecified cases.** `send` with no subscribers; a revertible message's release after
  the bus is disposed; subscribing from inside a handler of the same bus.
- **S13 testing list vs §18.** The row's library list omits `failing(reason, test)` (in §18 and
  `testing.ista`), `calls`, and `withClock`; §18 names them.
- **S14 package.** `Pinned` has `Git` and `Path` only; the resolved source of a `Symlink` link is
  unstated. The toolchain also checks the `ista` range (6004, 6005), which the row's list of what
  "the toolchain checks beside them" omits.
- **S15 `_attempts`.** `src/stdlib/_attempts/` (`Cancelled`, `catch`, `try`, re-exported by the
  prelude) is an internal std module like `_endings` but has no row.

## Duplication and misplaced tests seen

- `src/stdlib/json/json-union.test.ts`: language-level cases (only `.ista` in, a run value out) in a
  `*.test.ts`; being moved into `json.test.ista` / conformance right now (uncommitted). Its
  "old Json variant names are unknown" block duplicates the new
  `cf/19-standard-library/02-standard-modules/invalid-json-*.ista`.
- `src/stdlib/futures/futures.test.ts` "futures over two kinds is an inference error": a checker
  case (ista in, diagnostic out) belongs in `cf/19-standard-library/02-standard-modules/` (or §9.2).
  Its live scenarios re-state every `futures.test.ista` scenario in live code: intentional (the
  other kind), but also conformance-shaped (whole programs with an outcome).
- `src/stdlib/runtime/key-of.test.ts` and `key-of-wiring.test.ts`: both language-level whole
  programs; both have an "ista code gets a live function's key" case (duplicate). Candidates for
  conformance whole programs.
- `src/stdlib/runtime/delegate.test.ts` "refuses a job that is not sendable, or a result without
  codecs": checker-level, conformance-shaped.
- `src/project/packages/packages.test.ts` "of the std is refused to a user's import" and
  `packages-edges.test.ts` "refuses a user's re-export or test of `/std/_endings`" both assert the
  user-import refusal (4027) of `/std/_endings`.
- Discarded-segment logging is asserted twice (`rt/host/instances/commits.test.ts`,
  `src/cli/commands/test.test.ts`); fine as unit vs CLI, but the rule has two homes.
- Stale header comments: `std/runtime/runtime.test.ista` ("`commit` is the corpus's"),
  `std/inbox/inbox.test.ista` ("the rest of the module is the corpus's") — the corpus is now
  `test/conformance/`; `std/log/log.test.ista` cites `m4-m5.md`.
- Conformance whole programs that observe disposal through `log.info` (`run-end-disposal.ista`,
  `cleanup-lets-go.ista`, `field-loop-*.ista`) have their logs asserted only by goldens
  (`test/golden/conformance.json`), which record today's behaviour, not a spec-stated expectation in
  the file. `live-eager-panic.ista`'s "no record is logged" rests on the golden having no `logs`.
