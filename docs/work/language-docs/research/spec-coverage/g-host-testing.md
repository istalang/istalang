---
description: what the spec's chapters on programs, the host, JSON and testing hold and the docs outline lacks — read before correcting the outline or writing the testing, externs, programs and json-values pages
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, review]
---

# Coverage: programs and the host (17), testing (18)

A second opinion, not an instruction: check a row before acting on it.

"current page" means that the older page of the same name has the fact. The outline says that the tools pages keep every fact
of their current page, so those rows count as covered. For the other pages the block decides, so the row stays `thin`.

## 17.1 Program structure

| Rule | Verdict | Where in the outline | Weight |
| --- | --- | --- | --- |
| One `live async fn main()`, no parameters, in the entry file | covered | reference/programs · `main` starts a program | |
| A build for a host needs no `main` | covered | programs · Without `main`; tools/cli · build | |
| Several programs, `programs` in the manifest | covered | programs · Several programs; packages | |
| A program's name has no `/` and no `.ista` at its end | missing | | skip |
| A host starts only live or plain code; durable code is called into an instance | covered | concepts/durable-and-live; programs | |
| `main`'s holdings go when it returns | thin | programs · Keeping a runtime open | skip |
| `spawn f(x)`: independent, copied, goes on at once | covered | instances · Started from durable code | |
| Only durable code can spawn | covered | instances; marks | |
| What can be spawned; a capture that isn't sendable is refused | covered | instances; sendable-values | |
| Exists once saved, never spawned twice | covered | instances | |
| Named `<parent>/<n>`; `runtime.id()` gives the name | missing | instances says only "No `/` in a name" | should |
| A spawned instance inherits `crashEveryAwait` | missing | testing-instances | skip |
| `result()`: `Ok`, or an `Err` with the panic; sendable outcome | covered | instances · Waiting for its end | |
| `result()` keeps its first end, whatever a retry does | missing | | skip |
| `Instance` can be sent, never goes to the host | covered | instances; sendable-values | |
| `runtime.isolate` | covered | instances · A panic as an error | |
| `Runtime.open` carries on all that is saved | covered | programs · Keeping a runtime open | |
| Work runs only while the runtime is held | covered | programs | |
| Several open runtimes: the earliest serves | missing | | skip |
| A store is served by `main` or by activations, never both | missing | | should |
| `rt.call`: makes the instance, runs beside others, starts anew | covered | instances · Named by a key; Must warn | |
| A `Call` is an `Err` when the instance panics, and also when it had panicked already | thin | instances · Named by a key | should |
| Letting go of a `Call` stops nothing | missing | against what concepts/lifetimes teaches | should |
| What crosses must be sendable | covered | instances; sendable-values | |
| `runtime.run` gives the value, or panics as the instance did | thin | programs · Running durable work | should |
| `runtime.run(runtime.id())` as the usual `main` | not for users | a new name each run; the outline's `order-17` is the better form | |

## 17.2 Extern declarations

| Rule | Verdict | Where in the outline | Weight |
| --- | --- | --- | --- |
| `extern fn`, `extern live async fn`, `extern name: Type` | covered | externs | |
| Parameters and results need a JSON form | thin | concepts/host; json-values · What has no JSON | skip |
| The host supplies a constant as a function without arguments | missing | externs · A value the host sets; current tools/runtime-api | should |
| A constant is read once and kept | covered | externs | |
| A constant can't be assigned | covered | variables-and-constants | |
| One key, two types in two programs | not for users | follows from builds | |
| Host types: none, `sendable`, `shared`, `live` | covered | externs · A type only the host understands | |
| Host types: `gives`, `implements`, associated types | missing | | skip |
| Host types with `dispose` | covered | disposable-types | |
| One with `dispose` can't be a constant or go through `json` | missing | | skip |
| No `extern ista fn`; durable code reaches a `live` one by a job | covered | externs; jobs | |
| An extern that gives live data must be `live` | covered | marks · What code may hold | |
| An unmarked `extern async fn` is refused | covered | externs names the right form | |
| No `using` on an extern (6.1) | missing | the error says it | skip |
| A promise, or a resolver with `onCancel` | covered | tools/runtime-api · Your functions | |
| A resolver lost without an answer panics the code that waits | covered | tools/runtime-api (current page) | |

## 17.3 Host interface

| Rule | Verdict | Where in the outline | Weight |
| --- | --- | --- | --- |
| Which functions a host may start | covered | tools/runtime-api (current page) | |
| Activate, call, answers, spawned, ended, logs | covered | node-host; tools/runtime-api | |
| Never two activations of one instance | covered | node-host; tools/runtime-api | |
| Inspect, retry, terminate | covered | observe; fix-frozen; tools/runtime-api | |
| Wake those that wait for an instance's end | covered | node-host · Running the instances; tools/runtime-api | |
| Budgets | covered | limit-code | |
| Logs aren't kept in the save | covered | observe · Logs; tools/runtime-api | |
| Keys: file, name, parameter types | covered | externs · How the host names it | |
| An optional parameter's key is `/std/prelude.Optional<String>` | thin | externs gives three examples, none optional; current page | should |
| Keys of static functions, of functions in constants, of generic ones | thin | externs; tools/runtime-api has two (current page) | skip |
| `Int` is a `bigint`; a whole number may come back; `undefined` is `null` | covered | tools/runtime-api; concepts/host | |
| The host calls the program in four ways only | covered | concepts/host; deliver-events | |
| The effect key, and that a job has none | covered | idempotent-calls; jobs | |
| A direct call's wrong answer panics the instance | covered | externs · When a host function goes wrong | |
| A rejected promise or a wrong answer *of a job* | wrong | externs says it "panics the caller"; the durable caller isn't frozen | must |
| JSON that doesn't fit when starting fails the host's call | covered | tools/runtime-api · Refusals | |
| `ista run`: entry, `--store`, `--host`, output, exit | covered | tools/cli · run | |
| `ista build`: `--start`, `--interface`, `--const`, `--release`, `--constant-fuel` | covered | tools/cli · build | |
| `runtime.keyOf(f)`, and a build keeping what it names | covered | tools/cli (current page), std/runtime | |
| What `held` and an annotation's type hold in the interface | not for users | the format, for a tool's author | |

## 17.4 Values at the boundary

| Rule | Verdict | Where in the outline | Weight |
| --- | --- | --- | --- |
| Checked on the way in | covered | concepts/host; validate | |
| `json.parse`, `json.stringify` have the same rules | covered | json-values; how-to/json | |
| Derived for structs, enums, tuples | covered | json-values; built-in-traits | |
| Your own form, both or neither; `encodeText`, `decodeText` | covered | json-values · A form of your own | |
| `toJson` only converts: it may run fewer times than called | missing | json-values; current externs page | should |
| An unchanged value is the same JavaScript object | missing | tools/runtime-api; current externs page | should |
| What a host gets is frozen | missing | tools/runtime-api | should |
| The table of types | covered | json-values · How each type is written | |
| A `Float`'s `NaN` and infinity are `null`, and can't be read back | thin | json-values "numbers"; current externs page | should |
| A map's keys need `toString`, and `parse` to be read | thin | json-values "maps"; current externs page | should |
| `json.Json` is any JSON | covered | how-to/json | |
| `Never`, extern types as JSON | missing | | skip |
| `@JsonName`, `@JsonSkip`, `@JsonBigInt` | covered | json-values | |
| Missing, `null`, unknown fields | covered | json-values · What a missing field becomes | |
| Keys sorted | covered | json-values | |
| A variant's rest field when missing | missing | | skip |
| What has no JSON | covered | json-values · What has no JSON | |
| A variant field called `_type` is refused | missing | the error says it | skip |

## 18 Testing

| Rule | Verdict | Where in the outline | Weight |
| --- | --- | --- | --- |
| `.test.ista`; only a test imports `testing` or a test | covered | testing; modules | |
| Private names of the package can be imported | covered | modules; mocks | |
| They are imported by name: `import *` leaves them out | missing | mocks · Replacing a function | should |
| `@Suite`, `test`, `group` | covered | testing · A test file and a suite | |
| A suite with `withClock` or another durable setup is `ista fn` | missing | testing | must |
| A suite is never async, calls no extern, makes no handle | thin | testing: "only lists them"; current page | should |
| Each test in a fresh instance, runtime and store | covered | testing | |
| A test's body is plain or `async` | thin | testing | must, with the row on `ista fn` |
| `skip`, `only`, `failing`; `skip` wins over `only` | covered | testing (which wins: the message is enough) | |
| The three also take a group | missing | testing · Skipping | should |
| A setup's type: `ista async fn(body: ista async fn(E))` | thin | testing writes `(body: …)` | should |
| `setups` gives a tuple, the first outermost, up to six | thin | testing "joins several" | should |
| `mock` replaces any named function while held | covered | mocks | |
| It applies in spawned instances too | covered | mocks | |
| An overloaded target: the replacement's types choose | thin | mocks; current testing page | should |
| A lambda or variant can't be a target | missing | the error says it | skip |
| A replacement takes defaulted parameters too | covered | mocks | |
| A replacement does no more to its arguments than the target | missing | mocks; current testing page | should |
| Mocking twice | covered | mocks | |
| From a spawned instance, arguments and result must be sendable | missing | mocks; current testing page | should |
| `dispose` can be mocked | missing | mocks | skip |
| `calls()` as tuples | covered | mocks | |
| `FakeClock`, `advance`, its order | covered | mocks; test-time | |
| `withClock` begins at 1970-01-01 | missing | mocks · A clock you move | should |
| Time is real without a mock | thin | mocks | should |
| `handle<T>()`, `FakeQueue` | covered | mocks | |
| `idle`, `reaches`, `waitingAt`, `state` | covered | testing-instances | |
| They must be imported, though written after a dot | missing | testing-instances | must |
| `waitingAt()` gives the file and line where no name stands | thin | testing-instances | should |
| `spawnCrashingEveryAwait` | covered | testing-instances; test-crashes | |
| `@Waypoint` | covered | testing-instances | |
| `assert`, `assertEq`, `value!` | covered | testing · Checking | |
| `assertEq` needs a JSON form; else `assert(a == b)` | thin | testing "shows both"; current page | should |
| A spawned instance's panic fails the test, unless `result()` waits for it | thin | testing · Checking; current page | should |
| `expectPanic` runs its call in an instance of its own | thin | testing · Checking | should |
| A test passes when it returns; what still waits is dropped | missing | testing | should |
| Copies are checked in a test build | not for users | it catches a compiler's mistake, not a user's | |
| Built in or library | not for users | how the module is made | |
| An error in any test file runs nothing | missing | testing · Running them | should |
| An extern without a mock panics, a constant too | covered | mocks | |
| A host type's `dispose` without a mock does nothing | thin | see "The toolchain differs from the spec" | skip |
| Random values the same each run | covered | testing · Running them | |
| A stuck test, `--timeout` | covered | testing · Running them | |
| `--filter` reads the full title, joined with ` › ` | thin | testing · Running them | should |
| Output signs, exit codes | covered | testing; tools/cli | |

## Gaps

### Must

**reference/externs · When a host function goes wrong** (correction; it is `wrong` for durable code). Replace the line with:

> **When a host function goes wrong**: a table of three rows. A function called directly gives a wrong answer: the instance
> freezes. A function called directly throws: the host's own call fails, nothing is saved and nothing is frozen. A job's
> promise rejects or gives a wrong answer: the same, and the instance isn't frozen: its job is run again when the host next
> runs the instance. So a failure that is an answer, such as a declined card, comes back as an `Err`. `ista run` ends at the last two.

Probed with a host of `createRuntime`: `activate` rejected with `The host's /pkg/a.rej rejected: no` and with `The host gave what
doesn't fit`; only the direct call with a wrong answer gave the state `panicked`. The spec's "panics the code that called it" is
true of the live code of the job, which a reader of durable code never sees. `how-to/node-host`'s current table is right.

**reference/testing · A test file and a suite.** Add:

> The suite's function is an `ista fn` as soon as a test in it uses `withClock` or another setup that is durable; a body that
> waits is an `async fn`.

```ista
@Suite{"orders"}
ista fn orders() -> Array<Test>: [
  test("adds up", fn(): assertEq(total(lamp), 40))
  test("reminds", withClock, async fn(clock): …)
]
```

Without it: `error 5609: 's1' holds FakeClock, of kind ista; declare it 'ista fn'`.

**reference/testing-instances · Start it, and wait until it waits.** Add:

> `idle`, `reaches`, `waitingAt` and `state` are functions of `/std/testing`, so they are imported by name, or all with
> `import *`: `from '/std/testing' import idle, reaches`. `result()` needs no import.

Without it: `error 5214: Instance<String> has no field or method 'idle'`, which doesn't say what to import.

### Should

**reference/programs**
- · Running durable work from it: "If the instance panics, `runtime.run` panics too; `rt.call` gives an `Err` instead."
- · Without `main`: "A store belongs to one of the two: a `main` that opens it, or a host that activates its instances, never both at once."

**reference/instances**
- · Named by a key: "An instance that is already frozen answers every call with that `Err`. Letting go of what `rt.call` gives stops nothing: unlike a call inside an instance, the work goes on."
- · Started from durable code: "Its name is its parent's with a number, `order-17/1`, which is why a name of yours has no `/`; `runtime.id()` gives the name of the instance it is called in."

**reference/externs**
- · A value the host sets: "In JavaScript it is a function without arguments: `'/pkg/orders.supportEmail': () => 'help@shop.example'`." A plain string is refused: `exports '/pkg/a.supportEmail', which isn't a function`.
- · How the host names it: make one of the three examples an optional parameter: "`extern fn find(email: String?)` has the key `/pkg/orders.find(/std/prelude.Optional<String>)`."

**reference/json-values**
- · How each type is written: "A `Float` that is `NaN` or infinite becomes `null`, and reading that back as a `Float` fails. A map is an object, so its keys need a `toString`, and a `parse` to be read: `Map<OrderId, Int>` works once `OrderId` has them, otherwise the compiler refuses it."
- · A form of your own: "Both only convert: the runtime may skip a call whose answer it has."

**tools/runtime-api · Your functions**: "What your function gets is frozen: copy it before changing it. A value given twice, unchanged, is the same JavaScript object, at every depth, within one instance while it is in memory, so a page can skip drawing it again with `===`." Probed: `Object.isFrozen` is true; the same value is `===`, an equal one built anew isn't.

**reference/testing**
- · A test file and a suite: "The suite can't be `async`, call an `extern` or make an inbox or a shared struct: the list must be the same each time."
- · Checking: "`assertEq` needs values with a JSON form; for others, such as a union, write `assert(a == b)`. A panic in an instance the test started doesn't fail it when something waits for `run.result()`, which gives it as an `Err`. `await expectPanic first([])` gives the message; the call runs in an instance of its own, so it can't use a `let` or an inbox of the test."
- · Checking: "A test passes when its function returns; an instance that still waits then is dropped."
- · Setting something up: write the setup's type whole, and what several give: "`setups(withShop, withClock)` prepares from left to right, tidies up from right to left, and gives the test a tuple; up to six."

```ista
ista async fn withShop(body: ista async fn(Shop)):
  const emails = mock(sendEmail, fn(to, text): ())
  await body(Shop{orders: [lamp]})

test("reminds", setups(withShop, withClock), async fn((shop, clock)): …)
```

- · Skipping, focusing, known failures: "Each takes a group as well as a test."
- · Running them: "`--filter` looks in the full title, `orders › reminds`. An error in any of the files stops all of them."

**reference/mocks**
- · Replacing a function: "A private one is imported by its name, since `import *` leaves it out: `from './orders' import _rate`. Of several functions with one name, the replacement's written types choose: `mock(area, fn(c: Circle): 1)`."
- · Replacing a function: "It may do no more to its arguments than the function it stands for: to keep one, keep `clone(xs)`. Called from an instance the test started, its arguments and result are copied across, so they must be sendable; otherwise that instance panics."
- · A clock you move: "`withClock` begins at 1970-01-01. Without a clock of the test's, time is real."

**reference/testing-instances · Naming a place**: "Where a line has no name, `waitingAt()` gives its place in the code, `/pkg/orders:29:3`."

## The toolchain differs from the spec

Not for the outline, but for the tracker, before a page says it. §18: a host type's `dispose` that no mock replaces does nothing in
a test. It panics when the program itself lets go of the value:

```ista
extern shared struct Upload
extern fn dispose(self: Upload)
extern fn startUpload() -> Upload
fn draw() -> Int:
  const u = startUpload()
  1
# in a test: const m = mock(startUpload, fn(): handle<Upload>()), then draw()
# No mock replaces /pkg/s.dispose, which a test's host would implement.
```

The conformance test for the rule (`test/conformance/18-testing/00-testing/host-types.test.ista`, `unmockedDispose`) runs the call in a
spawned instance and ignores its `result()`, so such a panic wouldn't fail it. Until it is fixed, a page that shows a host type with
`dispose` in a test should mock it: `mock(dispose, fn(self: Upload): ())`, which works.

## Root causes

- **The outline was cut from the older pages by topic, and qualifiers fell out.** Most `thin` rows stand in the current page. The outline's
  opening ("adds the explanation and the example, not another fact") forbids a writer to bring them back, while rule 4 of "How the
  pages stay one work" says the older facts are kept. One sentence saying which wins would close many of these rows at once.
- **Failure of host functions is told in four places** (externs, jobs, retry, node-host), each from another side. One table, in
  externs, with links from the rest, prevents the contradiction above.
