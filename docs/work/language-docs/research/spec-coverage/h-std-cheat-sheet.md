---
description: what the spec's cheat sheet, overview, standard library, examples and future work have that the docs outline lacks — read when correcting the outline
owner: tech-lead
status: active
applies_to: website
last_verified: 2026-12-23
last_updated: 2026-12-23
tags: [docs, outline, review]
---

# Spec coverage: cheat sheet, §1, §19, §20, §21

`std/…` pages are generated from the docstrings in `src/stdlib/`, so a rule stated in a docstring counts as covered there.
A rule that only a `std/…` page has is still a gap where an ordinary page should lead to it.

| Spec | Rule | Verdict | Outline page (section) | Weight |
| --- | --- | --- | --- | --- |
| README | index of sections, `§` numbers | not for users: the spec's own index | | |
| cheat: values | `const`, `let`, types worked out | covered | variables-and-constants; start/tour | |
| cheat: values | `let a, b = (1, "x")` | covered | destructuring | |
| cheat: values | a call kept in a constant, `holder()`, `hold f()` | covered | disposal; cleanup | |
| cheat: values | `drop x`; `_ = result` | covered | disposal (Letting go early, Values you must use) | |
| cheat: values | `new Shared{…}`, `->`, `*` | covered | shared-structs | |
| cheat: values | indented structs, maps, arrays | covered | indented-values | |
| cheat: values | text, number, duration, array, map, tuple, range literals | covered | text, numbers, dates-and-times, arrays, maps, tuples, ranges | |
| cheat: values | the built-in types, `Unit`, `Never`, `None` | covered | built-in-types | |
| cheat: values | `A \| B`, literal types, `T?`, `A & B`, `Int - 0`, `any(X & Y)`, `keyof(S)` | covered | type-operators | |
| cheat: values | function types, `sendable fn`, anonymous struct types | covered | closures, sendable-values, anonymous-structs | |
| cheat: structs | structs, defaults that see earlier fields, `{first, second}` short form, `...req` | covered | structs | |
| cheat: structs | associated types, mapped types, `S["id"]`, `r[k]` | covered | associated-types, mapped-types, field-keys | |
| cheat: structs | type `match`, `infer` | covered | type-matches | |
| cheat: structs | enums, building a variant, `vs.map(Result.Ok)` | covered | enums | |
| cheat: structs | `Result.Ok<Int, String>` as a value | missing | enums | skip |
| cheat: structs | annotations, `@AliasFor`, `annotation<…>()`, `TypeName` | covered | annotations, overloads | |
| cheat: functions | defaults, rest, spread, named arguments, last value | covered | functions | |
| cheat: functions | packs, `mut`, `esc`, `&`, static functions, methods | covered | packs, parameter-words, references, methods | |
| cheat: functions | the three kinds of async function; `K async fn` | covered | marks, mark-parameters | |
| cheat: functions | lambdas, a lambda that calls itself, trailing lambdas | covered | closures, trailing-lambdas | |
| cheat: functions | traits, shapes, conditions, `any(…)`, `get` | covered | traits, shapes, type-conditions, any-types | |
| cheat: functions | a trait's parameter with `Self` as its default, `trait Addable<T = Self>` | missing | traits | skip |
| cheat: control | `if`, `elif`, one-line `if` as a value | covered | blocks-and-conditions | |
| cheat: control | `if` and `for` in the tour of everyday code | missing | start/tour (Lists and maps) | should |
| cheat: control | `for`, `while`, a step, field loops, comprehensions | covered | loops, ranges, field-loops, comprehensions | |
| cheat: control | `struct{for name, value in ...s: [name]: …}` | covered | mapped-types (Building one) | |
| cheat: control | `struct{for K in keyof(S): [K]: S[K].default()}`, a struct from a type's keys alone | missing | mapped-types (Building one) | should |
| cheat: control | every pattern form, guards, `is`, `as` | covered | patterns, narrowing | |
| cheat: control | `?.`, `??`, `!`, `?`, `try`/`catch`, `await try` | covered | optionals, errors, cleanup | |
| cheat: control | block expression, `;`, type alias | covered | blocks-and-conditions, files-and-names, type-aliases | |
| cheat: durable | `await`, a call already running, `select` with and without `await` | covered | awaiting, select | |
| cheat: durable | `Slot.create<Int>()` makes a slot | thin: the three operations, not how one is made | slots (Room for one value) | should |
| cheat: durable | `send`, `sendRevertible`, `receive` | covered | inboxes | |
| cheat: durable | `spawn`, `onExit`, `runtime.commit()`, `runtime.delegate` | covered | instances, cleanup, awaiting, jobs | |
| cheat: durable | `panic`, `todo()` | covered | errors, own-messages | |
| cheat: durable | imports, private names, `extern fn`, `extern` value | covered | modules, externs | |
| §1 | every durable `await` saves; live code never does; the two are kept apart | covered | durable-and-live, awaits-and-commits | |
| §1 | one coordination primitive under all others | not for users: how the library is built | | |
| §1 | things go when the last block holding them ends | covered | concepts/lifetimes | |
| §1 | a send says whether it can be taken back | covered | inboxes | |
| §1 | static types; block scope | covered | concepts/types, variables-and-constants | |
| §1 | values, `&`, handles, a captured `let` | covered | values-and-handles, closures | |
| §1 | `if`, `match`, `select` give values of one type | covered | blocks-and-conditions, patterns, select | |
| §19.1 | declarations of `Array`, `Map`, `Future`, `Instance`, `Shared`, `WeakRef` | covered | built-in-types; std/types/… | |
| §19.1 | `Fn<…>`, `Tethered`, `Disposing`, `Captures` | not for users: generic libraries; std/prelude has them | | |
| §19.1 | `Awaitable`, `Resolver` and its functions | covered | awaitables | |
| §19.1 | `put`, `take`, `read` | covered | slots | |
| §19.1 | `WeakRef(x)`, `deref`, `disposed` | covered | weak-references | |
| §19.1 | `spawn`, `result()` | covered | instances | |
| §19.1 | `Pick`, `Omit` without an import | covered | mapped-types | |
| §19.1 | `Optional<T>` is another name of `T?` | covered | std/types/optional | |
| §19.1 | an `Error` is built with `message` and `code`, both needed | thin: its fields are named, building one isn't; `Err("…")` is refused with an unclear message | errors (A function that can fail…) | must |
| §19.1 | `Using`, `__caller`, `Caller` as a key | covered | context-parameters; std/prelude | |
| §19.1 | `clone` is made in no time, copies on a change | covered | copies | |
| §19.1 | a whole `Float` prints as `3.0` | covered | std/types/numbers | |
| §19.1 | which operators the prelude re-exports; `trim` alone needs an import | not for users: how names resolve | | |
| §19.2 | the library's modules: what exists | missing: `random`, `crypto`, `fanout`, `rpc`, `collections` are named on no page | modules (Paths) | must |
| §19.2 | nothing in the library reaches files, network or environment | covered | concepts/host | |
| §19.2 time | `now()`, `at`, `delay`; both kinds of code | covered | awaiting, dates-and-times | |
| §19.2 time | `delay` counts from when it is made, not from its `await` | thin: only how-to/deadlines implies it | awaiting (Waiting for a time) | should |
| §19.2 time | arithmetic of times and durations; dividing one | covered | dates-and-times; std/time | |
| §19.2 time | days are the largest unit; no weeks or months | thin | dates-and-times (Durations) | should |
| §19.2 time | `Zone.parse`, `utc()`, `inZone`, `Time.of`, `addDays`, `weekday`, `format` | thin: told without one name | dates-and-times (What a clock on the wall shows) | should |
| §19.2 time | an hour that is skipped, or comes twice; a date that doesn't exist panics | thin: std/time only | dates-and-times (same) | should |
| §19.2 time | text forms, what `parse` reads | covered | dates-and-times (Reading and writing dates); std/time | |
| §19.2 time | an old zone name isn't equal to its new one; hosts' zone data may differ | covered | std/time | |
| §19.2 math | `div`, `floorDiv`, `mod`, `%` | covered | numbers | |
| §19.2 math | rounding, `min`, `max`, `clamp`, `sqrt`, `Rounding` | covered | numbers; std/math | |
| §19.2 math | what NaN does to `min` and `clamp` | missing | std/math | skip |
| §19.2 decimal | exact `+ - *`, never with a `Float`, `parse`, `toFixed`, JSON as text | covered | how-to/money; std/decimal | |
| §19.2 decimal | `/` rounds to 34 digits; `divide(a, b, places)` | covered | std/decimal | |
| §19.2 strings | names as in JavaScript, counted in code points | covered | text; std/types/string | |
| §19.2 strings | what readers see as one character: `graphemes()` | thin: the problem is told, not the function | text (Characters and slices) | should |
| §19.2 strings | `format`, `padStart`, `repeat` and the rest | covered | std/types/string | |
| §19.2 strings | exact set of spaces `trim` removes; case never by locale | covered | std/types/string (the set itself: skip) | |
| §19.2 json | `parse<T>`, `stringify`, annotations | covered | how-to/json, json-values | |
| §19.2 json | reading a `Json` by `match` | covered | how-to/json (JSON whose shapes…) | |
| §19.2 json | writing a `Json` as plain values: `const reply: Json = ["id": "17"]` | missing | how-to/json (same) | should |
| §19.2 json | in a `Json`, a number written whole is an `Int`, `3.0` too | missing | how-to/json (same) | should |
| §19.2 json | an object with one key twice is refused; `NaN` is written `null` | covered | std/json | |
| §19.2 json | `1e400` refused, `-0` | not for users: limits of the reader | | |
| §19.2 `_endings` | internal module | not for users: no program imports it | | |
| §19.2 lifetimes | `holder`, `onExit`, `start` | covered | cleanup | |
| §19.2 lifetimes | `Holds`, `Keeps` and the like | not for users: they stand only in the std | | |
| §19.2 regex | flags after the slash, `/^ab/i` | wrong: reference/text is right, but std/regex's docstring says "flags go inside, `(?i)`" only | std/regex | should |
| §19.2 regex | `Regex.parse`, `find`, `findAll`, `split`, `$1` in a replacement | covered | text; std/regex | |
| §19.2 crypto | hashes, `hmac`, `timingSafeEqual`, `encode`, `decode` | covered | std/crypto (found only by the sentence in modules, below) | |
| §19.2 random | `integer(range)`, `fraction()`, `uuid()` | thin: random values are mentioned twice, no function named | awaiting (What a repeated stretch sees) | should |
| §19.2 random | the same draws when code repeats; good enough for tokens | covered | awaiting, test-crashes; std/random | |
| §19.2 log | four levels, `fields`, sent once with the save | covered | how-to/observe; std/log | |
| §19.2 log | a test sees every log by replacing `write` | covered | std/log | |
| §19.2 runtime | `id()`, an instance's own name | missing | instances (Named by a key) | should |
| §19.2 runtime | `version()`, `keyOf(f)` | covered | std/runtime (on no other page) | |
| §19.2 runtime | `commit`, `isolate`, `delegate`, `hostStore`, `open`, `call`, `run` | covered | awaiting, instances, jobs, programs | |
| §19.2 inbox | `Inbox`, `Revertible`, `pending` | covered | inboxes | |
| §19.2 inbox | `Revertible.holding`, for a host's own queue | covered | std/inbox | |
| §19.2 collections | `WeakMap`: an entry goes with its key | missing | weak-references (`WeakRef` and `deref()`) | should |
| §19.2 futures | `all`, `allSettled`, `any`, `race`, `quorum`, `timeout` | covered | futures | |
| §19.2 futures | `retry` | covered | how-to/retry | |
| §19.2 futures | `first`: the position too, the others left waiting | covered | std/futures | |
| §19.2 futures | empty lists; a loser held in a variable lives on | covered | std/futures | |
| §19.2 rpc | a call within an instance that gets a reply | missing | inboxes (Each message goes to one receiver…) | should |
| §19.2 fanout | one message to every subscriber | missing | inboxes (same) | should |
| §19.2 reactives | `state`, `computed`, `field`, checked by `using` | covered | how-to/reactive-state; std/reactives | |
| §19.2 reactives | `Graph`, `Source`, `Thunk`, `edit`, `next` | covered | std/reactives | |
| §19.2 testing | suites, setups, mocks, clock, crash runs | covered | testing, mocks, testing-instances | |
| §19.2 package | manifest, sources, lockfile | covered | packages; std/package | |
| §19.2 aliases | `contains`, `any`/`all` on arrays, … | covered | std pages ("Other names") | |
| §19.3 String | code points, negative index, `s[i]` and `at` | covered | text | |
| §19.3 Array | reading, changing, finding, no `forEach`/`concat` | covered | arrays | |
| §19.3 Array | `join` is for strings only | covered | std/types/array | |
| §19.3 Array | text sorts by code: `"Zoe"` before `"anna"` | thin: std/types/string only, under operators | arrays (Finding, mapping, sorting) | should |
| §19.3 Array | equal items keep their order; stop at the answer | covered | std/types/array | |
| §19.3 Array | NaN is never found; where it sorts | missing | std/types/array | skip |
| §19.3 Map | `m[k]`, `get`, `has`, `delete`, order, `groupBy`, equality | covered | maps | |
| §19.3 Map | `size()`, not `length()` | missing | maps (Reading) | must |
| §19.3 Map | a NaN key is lost | missing | std/types/map | skip |
| §19.3 Range | with and without end, steps, open ends, `in` | covered | ranges | |
| §19.3 Range | `0..=2` and `0..3` aren't equal; a range as JSON | missing | ranges | skip |
| §19.3 | `Default` of arrays, maps, optionals | covered | built-in-traits | |
| §19.3 | methods of numbers; `op_index` behind `x[k]` | covered | methods; operator-functions | |
| §20.1 | parallel approval with a deadline and reminders | covered | tutorials/approval, how-to/reminders | |
| §20.1 | one timer reused by several rounds of a `select` | covered | how-to/deadlines, select | |
| §20.1 | checking for a cancellation without waiting, before the step that can't be undone | covered | select (Checking without waiting); how-to/cancel | |
| §20.1 | the charge may repeat: give it an id | covered | how-to/idempotent-calls | |
| §20.1 | a host's queue as an extern type, read by a job | not for users as a pattern: the outline chooses inboxes for people's answers | | |
| §20.2 | the host starts a function | covered | how-to/node-host; tools/runtime-api | |
| §20.3 | messages that expire with the function that sent them | covered | inboxes (A message you can take back) | |
| §21 | a function's test doesn't narrow for its caller (`filter` keeps `T?`) | missing | narrowing (What can't be narrowed) | should |
| §21 | an `if` never makes a union by itself | covered | type-inference, unions | |
| §21 | unions have no JSON | covered | json-values | |
| §21 | indented maps have text keys only | covered | indented-values | |
| §21 | no writing through a getter; packs take no conditions | covered | any-types, packs | |
| §21 | all other entries | not for users: features that don't exist | | |

One gap more came up while probing: a stand-in that does nothing is written `()`, never `{}` (error 2012). It's below, under mocks.

## Gaps

Every fact and example here was compiled, and those with a result were run.

### Must

**reference/errors**, "A function that can fail returns a `Result`": add
> An `Error` is made with both fields: `Err(Error{message: "Out of stock", code: "stock"})`; `message` is for people, `code` for programs. `Err("Out of stock")` needs `Result<Int, String>`.

```ista
fn reserve(count: Int) -> Result<Int>:
  if count > 0: Ok(count) else: Err(Error{message: "Out of stock", code: "stock"})
```
Without `code` it is error 5014. `Err("no")` for a `Result<Int>` is error 5100, "Can't infer 'T' for 'Result.Err'", which doesn't say what is wrong.

**reference/maps**, "Reading": add
> `size()` is the number of entries; a map has no `length()`.

**reference/modules**, "Paths": add below the table
> One line says what else the standard library has, each name linked: `time`, `json`, `log`, `math`, `decimal`, `regex`, `random` (numbers, `uuid()`), `crypto` (hashes, signatures), `futures`, `inbox`, `fanout`, `rpc`, `collections`, `runtime`, `reactives`, `testing`. Methods of a text or a number need no import.

### Should

**start/tour**, "Lists and maps": add
> A `for` over the map with two names, and an `if` in it.

**reference/mapped-types**, "Building one": add
> From the type alone, where there is no value yet: `struct{for K in keyof(S): [K]: S[K].default()}`, for `S: { [_]: Default }`.

```ista
fn empty<S: { [_]: Default }>() -> S: struct{for K in keyof(S): [K]: S[K].default()}
```

**reference/slots**, "Room for one value": add
> Made with `Slot.create<Int>()`, empty.

**reference/awaiting**, "Waiting for a time": add
> The time counts from where the timer is made, not from its `await`.

**reference/awaiting**, "What a repeated stretch sees": add
> Random values come from `/std/random`: `random.integer(1..=6)`, `random.uuid()`; a repeat draws the same, so an id made this way may be sent outside.

**reference/dates-and-times**, "Durations": add
> The units are `ms`, `s`, `m`, `h` and `d`; a week is `7d`, and a month isn't a length of time.

**reference/dates-and-times**, "What a clock on the wall shows": put the names in
> `Zone.parse("Europe/Berlin")` is a `Result`; `now.inZone(berlin)` gives a `DateTime`, `Time.of(date, berlin)` the way back, `date.addDays(1)` the same hour tomorrow, `date.weekday()` 1 for Monday, `now.format(berlin)` text with the offset. An hour the clocks skip moves later, one that comes twice is the first; a date that doesn't exist, such as 30 February, panics.

```ista
const berlin = Zone.parse("Europe/Berlin")?
const tomorrow = time.now().inZone(berlin).addDays(1)
const nine = Time.of(DateTime{...tomorrow, hour: 9, minute: 0, second: 0, millisecond: 0}, berlin)
```

**reference/text**, "Characters and slices": add
> `text.graphemes()` gives the characters as a reader sees them.

**how-to/json**, "JSON whose shapes somebody else chose": add
> A `Json` is written as plain values: `const reply: Json = ["id": "17", "tags": ["new", none]]`. When read, a whole number is an `Int`, `3.0` too, and any other a `Float`, so a price needs both cases.

**src/stdlib/regex/regex.ista**, the module's docstring (the text of std/regex): correct "flags go inside, `(?i)`" to
> flags follow the closing slash, `/^ab/i`, or stand inside the pattern, `(?i)`

**reference/instances**, "Named by a key": add
> `runtime.id()` is the instance's own name, to give to a service that must report back to it.

```ista
ista async fn place(amount: Int) -> Int:
  askBank(runtime.id(), amount)
  await payments.receive()
```

**reference/weak-references**, "`WeakRef` and `deref()`": add
> To keep something about each value, `WeakMap` from `/std/collections`: an entry goes when its key does.

**reference/inboxes**, "Each message goes to one receiver, in order": add
> For a message that everyone gets, `/std/fanout`: `bus.subscribe(handler)`, `bus.send(order)`; for one that is answered, `/std/rpc`: `await prices.call("lamp")`. Both stay within the instance.

**reference/arrays**, "Finding, mapping, sorting": add
> Text sorts by its characters' codes, so `"Zoe"` comes before `"anna"`.

**reference/narrowing**, "What can't be narrowed": add
> A test inside a function you call tells its caller nothing, so `emails.filter { it is not None }` is still an `Array<String?>`; a comprehension has the test in sight: `[for email in emails if email is not None: email]` is an `Array<String>`.

**reference/mocks**, "Replacing a function": add
> A stand-in that does nothing gives `()`: `mock(sendEmail, fn(to, text): ())`; `{}` isn't an empty function.

## Root causes

- **The library has no way in from the reference.** The outline leaves every module to its generated page, and no page says which modules exist. Most std gaps are this one; the line in modules closes the worst of it.
- **A block tells what a thing does and not how one gets it.** `Slot.create`, `Error{…}`, `Zone.parse`: a block that names a type should name what makes a value of it.

Seen on the way, outside the outline:
- The std's docstrings say "workflow" for an instance and "disposed" for let go of, against the outline's word table; they are pages of the same site.
- `/std/runtime`'s example writes `live extern fn … -> Future<Bool, Live>` where the docs write `extern live async fn … -> Bool`.
- start/what-is-ista says that "changing the copy leaves the original as it was"; the compiler asks for a `clone` first when the original is still used (reference/copies). A clause there would keep the two in line.

This is a second opinion: check each finding, and decide yourself.
