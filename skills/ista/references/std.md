# The standard library

What the std offers, by module, but for operators, second names of a function, and the text and JSON conversions the language
calls itself. Search this file for a name rather than reading it whole. The prelude needs no import, nor does
a method declared beside its type, `text.trim()` say; the rest is imported: `from '/std/time' import * as time, Duration`.
A default is written `…`.

## /std/prelude

Everything a program can use without importing it: the built-in types and their methods, futures,
slots, `spawn`, errors, and the traits behind the language's syntax.

```ista
struct Item:
  name: String
  price: Int

fn summary(items: Array<Item>) -> String:
  const total = items.reduce(0, fn(sum, item): sum + item.price)
  const names = items.map(fn item: item.name).join(", ")
  `${names}: ${total}`
```

Values are never shared: changing one copy of an array, a map or a struct doesn't change another,
and the compiler asks for `clone` where you make a second one to change. Only a `shared struct`,
such as `Shared`, is one thing with many handles.

```text
# `true` or `false`.
extern struct Bool
# The type of `none`, which stands for a missing value.
extern struct None
# The type of `()`, what a function gives when it has nothing to give.
extern struct Unit
# The type of what never gives a value, such as `panic`.
extern struct Never
# An ordered list, with JavaScript's method names.
extern struct Array<gives T>
# Values by key, in the order the keys were first set.
extern struct Map<K, gives V>
# A reference that doesn't keep its value alive: `WeakRef(inbox)`.
extern shared struct WeakRef<T: Disposable>
# The mark of `live` code and data: it runs in memory, can call the outside world, and is lost when the process ends.
extern struct Live
# The mark `ista`, durable code's: it is saved at every `await`, and goes on after a restart.
extern struct Ista
# Either mark, for a function that works in both: `K async fn both<K in Persistence>()`.
type Persistence = Live | Ista
# A value that comes later: what an async call, a timer or a receive gives.
extern shared struct Future<T, K in Persistence>:
  type Mode = K
# Types that `await` and `select` can wait on.
trait Awaitable<T>:
  type Mode in Persistence
  Self.Mode fn onAwait(self: Self, done: Resolver<T, Self.Mode>) -> Unit
# Ends one wait by giving it its value.
shared struct Resolver<T, K in Persistence>:
  decide: Fn<(esc T,), Bool, K>
  resolution: _Resolution<K>
# Ends the wait with `value`.
K fn resolve<T, K in Persistence>(self: Resolver<T, K>, esc value: T) -> Unit
# Ends the wait with `value`, and says whether it did: `false` when it was decided before.
K fn tryResolve<T, K in Persistence>(
  self: Resolver<T, K>
  esc value: T
) -> Bool
# Runs `callback` once the wait goes on without this resolver, because another case won or nobody waits any more, or at once if that has happened.
K fn onCancel<T, K in Persistence>(
  self: Resolver<T, K>
  esc callback: Fn<(), Unit, K>
) -> Unit
# For the types of function values: marks one that can't leave the instance that made it.
extern struct Tethered
# For the types of function values: marks one that may keep something disposable alive.
extern struct Disposing
# For the types of function values: what one that isn't `sendable` or `inert` may capture.
type Captures = Tethered | Disposing
# The type of every function value.
extern struct Fn<
  takes Args
  gives Result
  gives Mark: Persistence = Never
  # what tethers its values, a type within `Captures`
  gives Send: Captures = Captures
  # what its `using` clause takes
  Context: {} = {}
>
# A workflow that `spawn` started.
extern sendable struct Instance<T>
# Waits until the workflow ends: `Ok` with what it gave, or an `Err` with code `panic` if it panicked.
ista async fn result<T: Sendable>(self: Instance<T>) -> Result<T, Error>
# Starts a workflow of its own and goes on without waiting: `const order = spawn purchase(request)`.
ista fn spawn<R>(f: sendable ista async fn() -> R) -> Instance<R>
# Which function made a call, for a library that tells its callers apart: reading `__caller` in a function gives it.
extern struct Caller
# A place that holds one value or none, for calls of one workflow to hand things to each other.
shared struct Slot<T>:
  contents: Array<T> = []
  waiting: Array<_SlotOperation<T>> = []
# Fills the slot, once it is empty.
ista fn put<T>(self: Slot<T>, esc value: T) -> Future<Unit, Ista>
# Waits for a value and takes it out.
ista fn take<T>(self: Slot<T>) -> Future<T, Ista>
# Waits for a value and leaves it there, so everyone who reads gets it.
ista fn read<T>(self: Slot<T>) -> Future<T, Ista>
# The value, or `none` once nothing holds it.
fn deref<T: Disposable>(self: WeakRef<T>) -> T?
# Waits until nothing holds the value any more.
ista fn disposed<T: Disposable>(self: WeakRef<T>) -> Future<Unit, Ista>
# One value that several places can change: `const count = new Shared{value: 0}`, then `count->value += 1`.
shared struct Shared<T> { value: T }
# Another name for `T?`: a `T` or `none`.
type Optional<T> = T?
# The struct type with only the fields of `S` that `K` names, which `S` must have.
type Pick<S: {}, K: keyof(S)> = { [F in K]: S[F] }
# The struct type with the fields of `S` but those `K` names, which `S` need not have.
type Omit<S: {}, K: String> = { [F in keyof(S) - K]: S[F] }
# A success, `Ok(value)`, or a failure, `Err(error)`: what a function gives when it can fail, as there are no exceptions.
enum Result<T, E = Error>:
  Ok(value: T)
  Err(error: E)
# What a cursor gives at each step of a `for`: the next item, or that there are no more.
enum Step<T> { Next(value: T), Done }
# A failure: a `message` for people and a `code` for programs.
struct Error:
  message: String
  code: String
  trace: String = …
# Where a range ends: before a number, `0..3`; at it, `0..=3`; or nowhere, `0..`.
enum RangeEnd:
  Open
  Exclusive(value: Int)
  Inclusive(value: Int)
# Whole numbers from `start` to `end`, written `0..3`, `0..=3` or `0..10 by 2`.
struct Range:
  start: Int?
  end: RangeEnd
  step: Int = 1
# Whether counting along the range reaches `value`, steps included.
fn includes(self: Range, value: Int) -> Bool
# Whether an item is equal to this one.
fn includes<T>(self: Array<T>, item: T) -> Bool
# Stops the workflow for a bug, never for a failure you expect: that is a `Result`.
fn panic(message: String) -> Never
# Stands for code you haven't written yet, in a function of any type.
fn todo() -> Never
# How many items the array has.
fn length<T>(self: Array<T>) -> Int
# The item at `index`, or `none` outside the array.
fn at<T>(self: Array<T>, index: Int) -> T?
# Adds an item at the end, changing the array.
confined fn push<T>(self: &Array<T>, esc item: T) -> Unit
# Takes the last item off and gives it, or `none` when the array is empty.
fn pop<T>(self: &Array<T>) -> T?
# The items from `start` up to `end`.
fn slice<T>(
  self: Array<T>
  start: Int = …
  end: Int? = …
) -> Array<T>
# Where `item` first stands at or after `from`, or `-1`.
fn indexOf<T>(self: Array<T>, item: T, from: Int = …) -> Int
# Where `item` last stands at or before `from`, or `-1`.
fn lastIndexOf<T>(self: Array<T>, item: T, from: Int? = …) -> Int
# A new array without repeats, each value where it first stood.
fn unique<T>(self: Array<T>) -> Array<T>
# As `includes`.
fn contains<T>(self: Array<T>, item: T) -> Bool
# Reverses the array in place, giving nothing.
fn reverse<T>(self: &Array<T>) -> Unit
# One array of the items of all the arrays in this one, one level deep.
fn flat<T>(self: Array<Array<T>>) -> Array<T>
# The strings as one, with `separator` between them.
fn join(self: Array<String>, separator: String) -> String
# How many entries the map has.
fn size<K, V>(self: Map<K, V>) -> Int
# The value for `key`, or `none`.
fn get<K, V>(self: Map<K, V>, key: K) -> V?
# Whether the map has `key`.
fn has<K, V>(self: Map<K, V>, key: K) -> Bool
# Removes `key`, and says whether it was there.
fn delete<K, V>(self: &Map<K, V>, key: K) -> Bool
# Sets the value for `k`.
fn set<K, V>(self: &Map<K, V>, esc k: K, esc v: V) -> Unit
# The keys, in the order they were first set.
fn keys<K, V>(self: Map<K, V>) -> Array<K>
# The values, in the order of their keys.
fn values<K, V>(self: Map<K, V>) -> Array<V>
# The key and value of each entry, as tuples, in order.
fn entries<K, V>(self: Map<K, V>) -> Array<(K, V)>
# A new array of what `f` gives for each item, in order.
M fn map<T, U, M: Persistence>(self: Array<T>, f: Fn<(T,), U, M>) -> Array<U>
# A new array of the items that `keep` gives `true` for.
M fn filter<T, M: Persistence>(
  self: Array<T>
  keep: Fn<(T,), Bool, M>
) -> Array<T>
# As `map`, for an `f` that gives an array each time, all joined into one.
M fn flatMap<T, U, M: Persistence>(
  self: Array<T>
  f: Fn<(T,), Array<U>, M>
) -> Array<U>
# The first item that `test` gives `true` for, or `none`.
M fn find<T, M: Persistence>(self: Array<T>, test: Fn<(T,), Bool, M>) -> T?
# The last item that `test` gives `true` for, or `none`.
M fn findLast<T, M: Persistence>(self: Array<T>, test: Fn<(T,), Bool, M>) -> T?
# Where the first item that `test` gives `true` for stands, or `-1`.
M fn findIndex<T, M: Persistence>(
  self: Array<T>
  test: Fn<(T,), Bool, M>
) -> Int
# Where the last item that `test` gives `true` for stands, or `-1`.
M fn findLastIndex<T, M: Persistence>(
  self: Array<T>
  test: Fn<(T,), Bool, M>
) -> Int
# Whether `test` gives `true` for any item.
M fn some<T, M: Persistence>(self: Array<T>, test: Fn<(T,), Bool, M>) -> Bool
# Whether `test` gives `true` for every item.
M fn every<T, M: Persistence>(self: Array<T>, test: Fn<(T,), Bool, M>) -> Bool
# Combines the items into one value, from `initial` on: `prices.reduce(0, fn(sum, price): sum + price)`.
M fn reduce<T, A, M: Persistence>(
  self: Array<T>
  mut initial: A
  f: Fn<(mut A, T), A, M>
) -> A
# Sorts the array in place, smallest first, giving nothing.
fn sort<T: Comparable>(self: &Array<T>) -> Unit
# Sorts the array in place by `order`, which gives a negative number when `left` goes first: `people.sort(fn(left, right): left.age - right.age)`.
M fn sort<T, M: Persistence>(
  self: &Array<T>
  order: Fn<(T, T), Int, M>
) -> Unit
# Goes over the items.
fn iterate<T>(self: Array<T>) -> fn() -> Step<T>
# Goes over the entries.
fn iterate<K, V>(self: Map<K, V>) -> fn() -> Step<(K, V)>
# Goes over the numbers.
fn iterate(self: Range) -> fn() -> Step<Int>
# Types whose values can go to another workflow: plain data, structs and enums of it, a `sendable` function, and the `Instance` that `spawn` gives.
trait Sendable
# Types whose values keep nothing disposable alive, such as an inbox or a running call.
trait Inert
# Types whose values belong to code of the mark `M`, or to any code.
trait DataKind<M: Persistence>
# Types that clean up after themselves.
trait Disposable { fn dispose(self: Self) -> Unit }
# Types a `for` can go over.
trait Iterable<T, C = Self>:
  fn iterate(self: C) -> fn() -> Step<T>
# Types that `in` works on: `item in container` calls `includes`.
trait Container<T, C = Self>:
  fn includes(self: C, item: T) -> Bool
# Types that can be read with `x[key]`.
trait Indexable<K, V, C = Self>:
  fn op_index(self: C, key: K) -> V
# Types that can be changed with `x[key] = value`.
trait IndexAssignable<K, V, C = Self>:
  fn op_setIndex(self: &C, esc key: K, esc value: V) -> Unit
# Types that can be made from a `From` by writing `T(value)`.
trait Convertible<From, T = Self>:
  fn Self.from(value: From) -> Self
# Types with an empty or neutral value: an array, a map, an optional.
trait Default { fn Self.default() -> Self }
# Types that work with `+`.
trait Addable<T = Self>:
  fn op_add(left: T, right: T) -> T
# Types that work with `-` between two values.
trait Subtractable<T = Self>:
  fn op_subtract(left: T, right: T) -> T
# Types that work with `*`.
trait Multipliable<T = Self>:
  fn op_multiply(left: T, right: T) -> T
# Types that work with `/`.
trait Divisible<T = Self>:
  fn op_divide(left: T, right: T) -> T
# Types that work with `%`.
trait Remaindering<T = Self>:
  fn op_remainder(left: T, right: T) -> T
# Types that work with a `-` before the value.
trait Negatable<T = Self>:
  fn op_negate(value: T) -> T
# Types that work with `**`.
trait Powerable<E = Self, T = Self>:
  fn op_power(base: T, exponent: E) -> T
# Types that work with `&`, `|`, `^` and `~`, such as a set of flags.
trait Bitwise<T = Self>:
  fn op_bitAnd(left: T, right: T) -> T
  fn op_bitOr(left: T, right: T) -> T
  fn op_bitXor(left: T, right: T) -> T
  fn op_bitNot(value: T) -> T
# Types that work with `<<` and `>>`.
trait Shiftable<T = Self>:
  fn op_shiftLeft(value: T, count: Int) -> T
  fn op_shiftRight(value: T, count: Int) -> T
# Types that can be ordered, with `<`, `<=`, `>`, `>=`, `sort`, `min` and `max`.
trait Comparable<T = Self>:
  fn op_compare(left: T, right: T) -> Int
# Types that can be written as text: by `String(value)`, in a template, or added to a string.
trait Stringable:
  fn toString(self: Self) -> String
# Types that can be read from text.
trait Parsable:
  fn Self.parse(text: String) -> Result<Self, Error>
# On a function, a warning wherever it is used, with this message: `@Warn{"use charge instead"}`.
struct Warn { message: String }
# On a function that has `@Warn`, makes a release build refuse to use it.
struct BlocksRelease
# On a type alias, the compiler's message when a use of it leaves no type.
struct OnEmpty { message: String }
# On a trait, the compiler's message when a type doesn't have it.
struct OnUnmet { message: String, note: String = "" }
# On a struct or an enum, a compile error wherever a value of it is left unused.
struct MustUse { message: String = "" }
# On a function without a body, makes it another name for the function named.
struct AliasFor { name: String }
# On a statement that waits, a name for that wait, which tests and operators see: `@Waypoint{"approval"}`.
struct Waypoint { label: String }
# The annotation of type `A` on a struct's field, or `none`: `annotation<Column, User, "email">()`.
fn annotation<A: {}, S: {}, K in keyof(S)>() -> A?
# The annotation of type `A` on a struct or an enum itself, or `none`: `annotation<Table, User>()`.
fn annotation<A: {}, S>() -> A?
# The name of a struct or an enum: `annotation<TypeName, User>()?.name`.
struct TypeName { name: String }
# A second copy of a value you go on using, made in no time.
fn clone<T>(value: T) -> T
struct Cancelled
M fn try<W, M: Persistence>(esc work: Fn<(), W, M>) -> Tried<W, M, RowOf<W>>
M fn catch<E, U, M: Persistence>(
  esc handler: Fn<(E,), U, M>
) -> Caught<E, U, M>
struct Using<S: {}> { ...S }
# A resolver that calls `callback` with the value, for waiting without an `await`.
K fn Resolver.of<T, K in Persistence>(
  esc callback: Fn<(T,), Unit, K>
) -> Resolver<T, K>
# A resolver that ends `done` with the value and `position`, for racing several futures through one wait.
K fn Resolver.at<T, K in Persistence>(
  done: Resolver<(Int, T), K>
  position: Int
) -> Resolver<T, K>
# Reads a caller's key as `toString` writes it.
fn Caller.parse(text: String) -> Result<Caller, Error>
# An empty slot.
ista fn Slot.create<T>() -> Slot<T>
# The weak reference to `value`, as `WeakRef(value)`.
fn WeakRef.from<T: Disposable>(value: T) -> WeakRef<T>
# `none`.
fn Optional.default<T>() -> T?
# An empty array.
fn Array.default<T>() -> Array<T>
# An empty map.
fn Map.default<K, V>() -> Map<K, V>
# Puts the items into arrays by what `key` gives for each: `Map.groupBy(orders, fn order: order.city)`.
M fn Map.groupBy<K, T, M: Persistence>(
  items: Array<T>
  key: Fn<(T,), K, M>
) -> Map<K, Array<T>>
# Reads `true` or `false`, and nothing else.
fn Bool.parse(text: String) -> Result<Bool, Error>
# The error for text that doesn't read as `what`, for a `parse` of your own: `Err(Error.unparsed(text, "an order number"))`.
fn Error.unparsed(text: String, what: String) -> Error
```

## /std/time

Points in time, lengths of time, timers and time zones. A duration is written as a literal, `90s` or
`5d`, and a workflow can wait for days: it is saved, not kept running.

```ista
from '/std/time' import * as time, Zone

ista async fn remind() -> Result<String>:
  const berlin = Zone.parse("Europe/Berlin")?
  await time.delay(2h)
  Ok(time.now().format(berlin))
```

In durable code, `now()` is the time the current segment started, so it only moves on after an
`await`.

```text
# A length of time, which may be negative.
struct Duration { value: Int }
# A point in time.
struct Time { value: Int }
# The current time.
fn now() -> Time
# A timer that resolves at `time`, or at once if that has passed.
K fn at<K in Persistence>(time: Time) -> Future<Unit, K>
# A timer that resolves once `duration` has passed, counted from now, not from when it is awaited: `await time.delay(1d)`.
K fn delay<K in Persistence>(duration: Duration) -> Future<Unit, K>
# A time zone by its IANA name, such as `Europe/Berlin`.
extern struct Zone
# The UTC time zone.
fn utc() -> Zone
# What a calendar and a clock on the wall read, with no time zone.
struct DateTime:
  year: Int
  month: Int
  day: Int
  hour: Int = 0
  minute: Int = 0
  second: Int = 0
  millisecond: Int = 0
# The day of the week, from 1 for Monday to 7 for Sunday.
fn weekday(self: DateTime) -> Int
# The same time of day, `days` calendar days later, or earlier for a negative count.
fn addDays(self: DateTime, days: Int) -> DateTime
# What a clock in `zone` reads at this time.
fn inZone(self: Time, zone: Zone) -> DateTime
# The time as a clock in `zone` reads it, in ISO 8601 with its offset: `2026-10-25T13:00:00.000+01:00`.
fn format(self: Time, zone: Zone) -> String
# Reads an ISO 8601 date and time that ends in `Z` or an offset: `2026-10-25T12:00:00Z`, `2026-10-25T13:00:00+01:00`.
fn Time.parse(text: String) -> Result<Time, Error>
# Reads an ISO 8601 duration of days, hours, minutes and seconds: `PT1H30M`, `P2D`.
fn Duration.parse(text: String) -> Result<Duration, Error>
# Finds the zone with this IANA name, in any case.
fn Zone.parse(id: String) -> Result<Zone, Error>
# Reads a date and a time of day, to the second or finer: `2026-10-25T13:00:00`.
fn DateTime.parse(text: String) -> Result<DateTime, Error>
# When a clock in `zone` reads `dateTime`.
fn Time.of(dateTime: DateTime, zone: Zone) -> Time
```

## /std/json

Reads and writes JSON. `parse` gives a typed value or an `Err` that names what doesn't fit, and
`stringify` writes any value made of plain data.

```ista
from '/std/json' import * as json

struct Order:
  id: String
  total: Int

fn doubled(text: String) -> Result<String>:
  const order = json.parse<Order>(text)?
  Ok(json.stringify(Order{...order, total: order.total * 2}))
```

Structs, enums and tuples cross as JSON on their own; a type needs `toJson` and `fromJson` of its
own only to be written differently.

```text
# Any JSON value, for data whose shape isn't known.
type Json = None | Bool | Int | Float | String | Array<Json> | Map<String, Json>
# Types that can be written as JSON.
trait Encodable { fn toJson(self: Self) -> Json }
# Types that can be read from JSON.
trait Decodable:
  fn Self.fromJson(json: Json, path: String) -> Result<Self, Error>
# On a field, the name it has in JSON: `@JsonName{"user_id"}`.
struct JsonName { name: String }
# On a field, leaves it out of JSON.
struct JsonSkip
# On an `Int` field, writes it as a string of digits, for readers that would round a large number.
struct JsonBigInt
# Turns a value into `Json`.
fn encode<T: Encodable>(value: T) -> Json
# Reads a value from `Json`.
fn decode<T: Decodable>(json: Json) -> Result<T, Error>
# Writes a value as JSON text.
fn stringify<T: Encodable>(value: T) -> String
# Reads a value from JSON text: `json.parse<Order>(text)`.
fn parse<T: Decodable>(text: String) -> Result<T, Error>
# Writes a value as a JSON string, the text its `toString` gives.
fn encodeText<T: Stringable>(value: T) -> Json
# Reads a value from a JSON string through its type's `parse`.
fn decodeText<T: Parsable>(json: Json, path: String) -> Result<T, Error>
```

## /std/lifetimes

Keeps values alive for as long as something else lives, and runs code when a scope ends. `holder`,
`onExit` and `start` need no import.

```ista
from '/std/log' import * as log
from '/std/time' import * as time

ista async fn remind(name: String) -> Unit:
  await time.delay(1h)
  log.info("Reminding " + name)

ista async fn shift():
  const hold = holder()
  hold remind("Ada")
  hold remind("Grace")
  const cleanup = onExit log.info("The shift is over.")
  await time.delay(8h)
```

A value is disposed as soon as nothing holds it, so an async call whose future is dropped stops. The
annotations here describe the standard library to the compiler; a program has no use for them.

```text
# For the standard library: what a value of the annotated type keeps alive.
struct Holds<T>
# For the standard library: which arguments the annotated function keeps alive, and in which.
struct Keeps { into: Map<String, Array<String>> }
# For the standard library: marks a container that is changed in place.
struct UnboundedSize
# For the standard library: marks a function that hands out a value it removed from its argument.
struct Takes
# For the standard library: marks a function that sends the functions it is given to another instance.
struct Sends
# Keeps values of any type alive until the holder itself is let go of.
shared struct Holder<M: Persistence>:
  # … private
# An empty holder.
M fn holder<M: Persistence>() -> Holder<M>
# What `onExit` gives.
shared struct Deferred<M: Persistence>:
  # … private
# Runs `f` when the value it gives is let go of, usually at the end of the block: `const cleanup = onExit log.info("done")`.
M fn onExit<M: Persistence>(esc f: Fn<(), Unit, M>) -> Deferred<M>
# Calls an async function and gives its future, for handing a job straight to a holder: `hold start(work)`, or `hold start { … }` for a block.
K fn start<T, K in Persistence>(job: Fn<(), Future<T, K>, K>) -> Future<T, K>
```

## /std/futures

Waits on several futures at once. Each function works in `ista` and in `live` code.

```ista
from '/std/futures' import * as futures

ista async fn ask(name: String) -> Result<Int>: Ok(name.length())

ista async fn total() -> Result<Int>:
  const answers = (await futures.all([ask("legal"), ask("finance")]))?
  Ok(answers.reduce(0, fn(sum, each): sum + each))
```

An async call starts as it is made, so the calls in the list already run side by side. A failure is
a `Result`, not an exception, so `all`, `any` and `quorum` take futures of one. Once a function here
has its answer it lets go of the futures: a call nothing else holds is stopped, while one you keep
in a variable goes on.

```text
# What `first` gives.
struct First<T, K in Persistence>:
  futures: Array<Future<T, K>>
  positions: Array<Int>
  type Mode = K
# The first of `futures` to arrive, with its position: `const (index, value) = await futures.first(calls)`.
K fn first<T, K in Persistence>(futures: Array<Future<T, K>>) -> First<T, K>
# Every value, in the order of the list, or the first `Err` as soon as one arrives.
K async fn all<T, E, K in Persistence>(
  futures: Array<Future<Result<T, E>, K>>
) -> Result<Array<T>, E>
# Waits for all of them and gives every value, in the order of the list.
K async fn allSettled<T, K in Persistence>(
  futures: Array<Future<T, K>>
) -> Array<T>
# The first value to arrive, whether it is a success or not.
K async fn race<T, K in Persistence>(futures: Array<Future<T, K>>) -> T
# The first `Ok` to arrive, or every error, in the order of the list, once all have failed.
K async fn any<T, E, K in Persistence>(
  futures: Array<Future<Result<T, E>, K>>
) -> Result<T, Array<E>>
# The first `n` `Ok` values, in the order they arrived, or the errors so far as soon as `n` can no longer be reached.
K async fn quorum<T, E, K in Persistence>(
  n: Int
  futures: Array<Future<Result<T, E>, K>>
) -> Result<Array<T>, Array<E>>
# The value of `future`, or `none` once `limit` passes.
K async fn timeout<T, K in Persistence>(
  future: Future<T, K>
  limit: Duration
) -> T?
# Calls `attempt` until it gives an `Ok`, at most `times` times, and gives that `Ok` or the last `Err`.
K async fn retry<T, E, K in Persistence>(
  times: Int = …
  backoff: Duration = …
  attempt: Fn<(), Future<Result<T, E>, K>, K>
) -> Result<T, E>
```

## /std/inbox

A queue of messages between the calls of one workflow. Sending never waits; receiving waits for a
message.

```ista
from '/std/inbox' import Inbox

ista async fn worker(jobs: Inbox<String>, done: Inbox<Int>) -> Unit:
  while true:
    const job = await jobs.receive()
    done.send(job.length())

ista async fn measure() -> Int:
  const jobs = Inbox.create<String>()
  const done = Inbox.create<Int>()
  const running = worker(jobs, done)
  jobs.send("report")
  await done.receive()
```

An inbox lives in one instance and can't be sent to another. It lasts as long as something holds it.

```text
# A message still in an inbox, as the inbox keeps it.
struct Queued:
  number: Int
  put: Future<Unit, Ista>
# A queue of messages with no limit, saved with the workflow.
shared struct Inbox<T>:
  slot: Slot<T>
  # the puts of the messages not known to be received, oldest first
  queued: Array<Queued> = []
  # how many messages were ever sent, which numbers the next
  sent: Int = 0
# Holds a message that can still be taken back.
shared struct Revertible<T>:
  retract: ista fn() -> Unit
# Adds a message at the end.
ista fn send<T>(self: Inbox<T>, esc message: T) -> Unit
# Adds a message that is withdrawn when the value this gives is let go of, unless it was received by then: `const request = reviews.sendRevertible(ask)` withdraws at the end of the block.
ista fn sendRevertible<T>(self: Inbox<T>, esc message: T) -> Revertible<T>
# Waits for the next message and takes it.
ista fn receive<T>(self: Inbox<T>) -> Future<T, Ista>
# The messages waiting, oldest first, left where they are.
ista fn pending<T>(self: Inbox<T>) -> Array<T>
# Makes a `Revertible` from something a host gave, which is let go of when the message is withdrawn.
ista fn Revertible.holding<T, R: Disposable>(resource: R) -> Revertible<T>
# An empty inbox.
ista fn Inbox.create<T>() -> Inbox<T>
```

## /std/rpc

Calls that get a reply, between the calls of one workflow: one side serves a method, the other calls
it and waits.

```ista
from '/std/rpc' import * as rpc

ista async fn quote() -> Result<Int>:
  const price = rpc.create<String, Int>()
  const serving = price.onMessage(fn(item: String): item.length() * 10)
  await price.call("laptop")
```

To call a function in another instance, use the `runtime` module.

```text
# Something to call with a `P` for a reply of an `R`.
shared struct Method<P, R>:
  # … private
# A method nobody serves yet.
ista fn create<P, R>() -> Method<P, R>
# Sends `message` and gives the reply.
ista fn call<P, R>(
  self: Method<P, R>
  esc message: P
) -> Future<Result<R, Error>, Ista>
# Serves calls with `handler`, one at a time, in the order they came; what it gives is the reply.
ista async fn onMessage<P, R>(
  self: Method<P, R>
  handler: ista async fn(P) -> R
) -> Unit
```

## /std/fanout

Sends each message to every subscriber, within one workflow. For a queue where each message goes to
one receiver, use `inbox`.

```ista
from '/std/fanout' import * as fanout
from '/std/log' import * as log
from '/std/runtime' import * as runtime

ista async fn announce():
  const news = fanout.create<String>()
  const audit = news.subscribe(fn(text: String): log.info(text))
  news.send("approved")
  await runtime.commit()
```

```text
# A stream of messages that every subscriber reads.
shared struct Bus<M>:
  # … private
# A bus with no subscribers.
ista fn create<M>() -> Bus<M>
# Sends `message` to everyone subscribed now.
ista fn send<M>(self: Bus<M>, message: M) -> Unit
# Sends `message`, and takes it back from the subscribers that haven't read it yet when the value this gives is let go of.
ista fn sendRevertible<M>(self: Bus<M>, message: M) -> Revertible<M>
# Runs `handler` for each message sent from now on, one at a time, in order.
ista fn subscribe<M>(
  self: Bus<M>
  esc handler: ista async fn(M) -> Unit
) -> Future<Unit, Ista>
```

## /std/runtime

What a workflow can ask about itself, how it reaches the outside world, and how a program starts
workflows that survive restarts.

```ista
from '/std/runtime' import * as runtime

live extern fn charge(card: String, amount: Int) -> Future<Bool, Live>

ista async fn purchase(card: String) -> String:
  const paid = await runtime.delegate charge(card, 900)
  if paid: "paid" else: "declined"

live async fn main() -> String:
  await runtime.once("order-17") purchase("4242")
```

`once` begins the purchase the first time, so a program started again carries on the one it began.
`runtime.run("order-17") purchase("4242")` would begin a second one, and charge again.

Durable code is saved at every `await` and can't call the outside world itself: it hands that to
`delegate`, which runs it as `live` code. A context is a workflow instance with a name, its key,
kept in the host's store.

```text
# This instance's name: the key of a context, `<parent>/<n>` for one that `spawn` started, or the name the host gave a `live` program.
fn id() -> String
# A hash of the program this instance runs.
fn version() -> String
# The name a host can start the function `f` by, or `none` for a function no host can name: a local one, one that captured values, or one that a build with `--start` left out.
fn keyOf<F>(f: F) -> String?
# Saves the workflow here without waiting for anything: `await runtime.commit()`.
ista async fn commit() -> Unit
# Runs `f` in an instance of its own, so a panic there becomes an `Err` here instead of freezing this workflow.
ista fn isolate<T: Sendable>(
  f: sendable ista async fn() -> T
) -> Future<Result<T, Error>, Ista>
# Where workflows are saved.
extern live struct Store
# The store this program was started with: the one `ista run --store` names, or else memory, which ends with the process.
live fn hostStore() -> Store
# Runs the workflows of a store for as long as something holds it.
shared struct Runtime:
  # … private
# What `Runtime.call` gives.
struct Call<R>:
  result: Future<Result<R>, Live>
  type Mode = Live
# Runs `f` in the workflow named `key`, made if there is none: `await rt.call("order-17") cancel("too late")`.
live fn call<R: Sendable>(
  self: Runtime
  key: String
  f: sendable ista async fn() -> R
) -> Call<R>
# Opens the host's store and runs `f` in the workflow named `key`, giving what it gives: `await runtime.run("order-17") purchase("4242")`.
live async fn run<R: Sendable>(
  key: String
  f: sendable ista async fn() -> R
) -> R
# Opens the host's store and gives what `f` gives in the workflow named `key`, which starts `f` only the first time: `await runtime.once("order-17") purchase("4242")`.
live async fn once<R: Sendable & Encodable & Decodable>(
  key: String
  f: sendable ista async fn() -> R
) -> R
# Runs `job`, which is `live` code, once this workflow has saved, and gives its result: `await runtime.delegate charge(card, amount)`.
ista fn delegate<R: Encodable & Decodable>(
  esc job: sendable live async fn() -> R
) -> Future<R, Ista>
# Opens a store and continues every unfinished workflow in it from its last save.
live async fn Runtime.open(store: Store) -> Runtime
```

## /std/strings

Text. The methods have JavaScript's names and need no import when called on a string.

```ista
fn slug(title: String) -> String:
  title.trim().toLowerCase().replaceAll(" ", "-")

fn initials(name: String) -> String:
  [for word in name.split(" ") if word != "": word[0]].join("")
```

Positions and lengths count code points, not UTF-16 units as in JavaScript, so `"👍".length()` is 1.
A negative position counts from the end. Cut text with a range, `text[1..4]`.

```text
# Text, a sequence of Unicode code points.
extern struct String
# Where `search` first stands at or after `from`, or `-1`.
fn indexOf(self: String, search: String, from: Int = …) -> Int
# Where `search` last starts at or before `from`, or `-1`.
fn lastIndexOf(self: String, search: String, from: Int? = …) -> Int
# Whether the string begins with `prefix`.
fn startsWith(self: String, prefix: String) -> Bool
# Whether the string ends with `suffix`.
fn endsWith(self: String, suffix: String) -> Bool
# The text from `start` up to `end`.
fn slice(self: String, start: Int = …, end: Int? = …) -> String
# The parts between each `separator`.
fn split(self: String, separator: String) -> Array<String>
# The string without the spaces and line breaks at both ends.
fn trim(self: String) -> String
# The string without the spaces and line breaks at its start.
fn trimStart(self: String) -> String
# The string without the spaces and line breaks at its end.
fn trimEnd(self: String) -> String
# The string with `fill` repeated before it until it has `length` code points: `"7".padStart(3, "0")` is `007`.
fn padStart(self: String, length: Int, fill: String = …) -> String
# The string with `fill` repeated after it until it has `length` code points.
fn padEnd(self: String, length: Int, fill: String = …) -> String
# The string `count` times over.
fn repeat(self: String, count: Int) -> String
# The string with the first `search` replaced.
fn replace(self: String, search: String, replacement: String) -> String
# The string with every `search` replaced.
fn replaceAll(self: String, search: String, replacement: String) -> String
# The string in upper case, by Unicode's rules and no language's own.
fn toUpperCase(self: String) -> String
# The string in lower case, by Unicode's rules and no language's own.
fn toLowerCase(self: String) -> String
# Fills in a template held in a string: `"{} of {}".format("3", "10")`.
fn format(self: String, ...values: Array<String>) -> String
# The characters as a reader sees them: an emoji made of several code points is one item.
fn graphemes(self: String) -> Array<String>
# The length JavaScript would report, in UTF-16 units.
fn utf16Length(self: String) -> Int
# How many code points the string has.
fn length(self: String) -> Int
# The code point at `index`, or `none` outside the string.
fn at(self: String, index: Int) -> String?
# Whether `search` stands anywhere in the string.
fn includes(self: String, search: String) -> Bool
# Goes over the code points.
fn iterate(self: String) -> fn() -> Step<String>
# Any value's `toString`: `String(42)`.
fn String.from<T: Stringable>(value: T) -> String
# Always `Ok`, with the text as it is.
fn String.parse(text: String) -> Result<String, Error>
```

## /std/regex

Regular expressions. Write one between slashes, and the compiler checks it.

```ista
fn orderNumber(subject: String) -> String?:
  /order #(\d+)/.find(subject)?.captures[0]

fn isBlank(text: String) -> Bool:
  /^\s*$/.test(text)
```

The syntax is RE2's: flags follow the closing slash, `/^ab/i`, or stand inside, `(?i)`, named groups are `(?<name>…)`, and there is no
lookaround and no reference back to a group. In exchange, matching takes time in proportion to the
text, so no pattern can hang a program. Positions count code points, as in strings.

```text
# A regular expression, a value like any other: compared, sent and saved by its pattern.
struct Regex { pattern: String }
# One match: its `text`, where it starts, and what its groups took.
struct Match:
  text: String
  index: Int
  captures: Array<String?>
  named: Map<String, String>
# Whether the pattern matches anywhere in `s`.
fn test(self: Regex, s: String) -> Bool
# The first match in `s`, or `none`.
fn find(self: Regex, s: String) -> Match?
# Every match in `s`, in order, none overlapping another.
fn findAll(self: Regex, s: String) -> Array<Match>
# `s` with the first match replaced.
fn replace(self: Regex, s: String, replacement: String) -> String
# `s` with every match replaced.
fn replaceAll(self: Regex, s: String, replacement: String) -> String
# The parts of `s` between the matches.
fn split(self: Regex, s: String) -> Array<String>
# A pattern that matches `text` as it is, for putting text from outside into a larger pattern.
fn escape(text: String) -> String
# Checks a pattern that comes from outside.
fn Regex.parse(text: String) -> Result<Regex, Error>
```

## /std/collections

A map that doesn't keep its keys alive.

```ista
from '/std/collections' import WeakMap
from '/std/inbox' import Inbox

ista fn label(names: WeakMap<Inbox<Int>, String>, box: Inbox<Int>) -> String:
  names.get(box) ?? "unnamed"
```

```text
# A map from disposable values, such as inboxes or futures, to anything.
shared struct WeakMap<K: Disposable, V>:
  # … private
# The value for `key`, or `none`.
ista fn get<K: Disposable, V>(self: WeakMap<K, V>, key: K) -> V?
# Whether the map has `key`.
ista fn has<K: Disposable, V>(self: WeakMap<K, V>, key: K) -> Bool
# Sets the value for `key`.
ista fn set<K: Disposable, V>(
  self: WeakMap<K, V>
  esc key: K
  esc value: V
) -> Unit
# Removes `key`, and says whether it was there.
ista fn delete<K: Disposable, V>(self: WeakMap<K, V>, key: K) -> Bool
# An empty map.
ista fn WeakMap.create<K: Disposable, V>() -> WeakMap<K, V>
```

## /std/math

Numbers: rounding, whole division, smallest and largest. The methods need no import when called on a
number.

```ista
from '/std/math' import Rounding, clamp

fn stars(score: Float) -> Int:
  Int(clamp(score, 0.0, 5.0).round(Rounding.HalfEven))

fn pages(items: Int, size: Int) -> Int:
  floorDiv(items + size - 1, size)
```

`7 / 2` is `3.5`, a `Float`, even between whole numbers. For a whole result use `div`, which cuts
off the fraction, or `floorDiv`, which rounds down. For money, use `Decimal`.

```text
# A whole number, exact at any size: it never overflows.
extern struct Int
# A 64-bit floating point number, as in most languages, so `0.1 + 0.2` isn't exactly `0.3`.
extern struct Float
# How to round to a whole number.
enum Rounding:
  Floor
  Ceiling
  TowardZero
  AwayFromZero
  HalfEven
  HalfAwayFromZero
# The number without its sign.
fn abs(self: Int) -> Int
# The number without its sign.
fn abs(self: Float) -> Float
# Rounds down to a whole number, still a `Float`: write `Int(x.floor())` for an `Int`.
fn floor(self: Float) -> Float
# Rounds up to a whole number, still a `Float`.
fn ceil(self: Float) -> Float
# Rounds to the nearest whole number, still a `Float`.
fn round(self: Float, mode: Rounding = …) -> Float
# The square root, NaN for a negative number.
fn sqrt(self: Int) -> Float
# The square root, NaN for a negative number.
fn sqrt(self: Float) -> Float
# The smaller of two values of any type that can be ordered.
fn min<T: Comparable>(self: T, other: T) -> T
# The larger of two values of any type that can be ordered.
fn max<T: Comparable>(self: T, other: T) -> T
# The value, or the nearest of `low` and `high` when it is outside them.
fn clamp<T: Comparable>(self: T, low: T, high: T) -> T
# Divides whole numbers and cuts off the fraction: `div(-7, 2)` is `-3`.
fn div(a: Int, b: Int) -> Int
# Divides whole numbers and rounds down: `floorDiv(-7, 2)` is `-4`.
fn floorDiv(a: Int, b: Int) -> Int
# What is left after `floorDiv`, with the sign of `b`: `mod(-7, 3)` is 2, where `-7 % 3` is `-1`.
fn mod(a: Int, b: Int) -> Int
# The nearest float: `Float(3)` is `3.0`.
fn Float.from(value: Int) -> Float
# Cuts off the fraction: `Int(-3.7)` is `-3`.
fn Int.from(value: Float) -> Int
# Reads a whole number: digits, with a `+` or `-` before them or not.
fn Int.parse(text: String) -> Result<Int, Error>
# Reads a number in digits, with a sign, a point or an exponent or not: `3`, `-0.5`, `1e5`.
fn Float.parse(text: String) -> Result<Float, Error>
```

## /std/decimal

Exact decimal numbers, for money and anything else where `0.1 + 0.2` has to be `0.3`.

```ista
from '/std/decimal' import Decimal

fn withTax(price: Decimal) -> String:
  const total = price * 1.19
  total.toFixed(2)
```

A number written where a `Decimal` is expected is one, as `1.19` is here. A `Decimal` mixes with
`Int` but never with a `Float`. Adding, subtracting and multiplying are exact; only dividing rounds.

```text
# An exact decimal number of any size.
extern struct Decimal
# The number with exactly `places` digits after the point: `(12.5 as Decimal).toFixed(2)` is `12.50`.
fn toFixed(self: Decimal, places: Int, mode: Rounding = …) -> String
# Divides and rounds to `places` digits after the point: `divide(total, 3, 2)`.
fn divide(
  left: Decimal
  right: Decimal
  places: Int
  mode: Rounding = …
) -> Decimal
# Divides by a whole number and rounds to `places` digits after the point.
fn divide(
  left: Decimal
  right: Int
  places: Int
  mode: Rounding = …
) -> Decimal
# Divides a whole number and rounds to `places` digits after the point.
fn divide(
  left: Int
  right: Decimal
  places: Int
  mode: Rounding = …
) -> Decimal
# Divides and cuts off the fraction, to a whole `Decimal`.
fn div(a: Decimal, b: Decimal) -> Decimal
# Divides by a whole number and cuts off the fraction.
fn div(a: Decimal, b: Int) -> Decimal
# Divides a whole number and cuts off the fraction.
fn div(a: Int, b: Decimal) -> Decimal
# Divides and rounds down, to a whole `Decimal`.
fn floorDiv(a: Decimal, b: Decimal) -> Decimal
# Divides by a whole number and rounds down.
fn floorDiv(a: Decimal, b: Int) -> Decimal
# Divides a whole number and rounds down.
fn floorDiv(a: Int, b: Decimal) -> Decimal
# What is left after `floorDiv`, with the sign of `b`.
fn mod(a: Decimal, b: Decimal) -> Decimal
# What is left after `floorDiv` by a whole number, with the sign of `b`.
fn mod(a: Decimal, b: Int) -> Decimal
# What is left of a whole number after `floorDiv`, with the sign of `b`.
fn mod(a: Int, b: Decimal) -> Decimal
# The number without its sign.
fn abs(self: Decimal) -> Decimal
# Rounds to `places` digits after the point, a whole number without it.
fn round(
  self: Decimal
  places: Int = …
  mode: Rounding = …
) -> Decimal
# Rounds down to a whole number.
fn floor(self: Decimal) -> Decimal
# Rounds up to a whole number.
fn ceil(self: Decimal) -> Decimal
# The whole number as a `Decimal`: `Decimal(12)`.
fn Decimal.from(value: Int) -> Decimal
# Cuts off the fraction: `Int(price)`.
fn Int.from(value: Decimal) -> Int
# The nearest float, which may not be exact.
fn Float.from(value: Decimal) -> Float
# Reads digits with an optional `-` and fraction: `-12.50`.
fn Decimal.parse(text: String) -> Result<Decimal, Error>
```

## /std/random

Random values a workflow can rely on: a segment that runs again after a crash draws the same values
it drew before.

```ista
from '/std/random' import integer, uuid

ista async fn enroll() -> String:
  const ticket = uuid()
  const group = integer(1..=3)
  `${ticket}, group ${group}`
```

The values are unpredictable enough to serve as tokens.

```text
# A random whole number from `range`, each equally likely: `integer(1..=6)` rolls a die, and `integer(0..100 by 5)` gives a multiple of 5.
fn integer(range: Range) -> Int
# A random UUID, version 4, in lowercase.
fn uuid() -> String
# A random number from 0 up to 1, never 1 itself.
fn fraction() -> Float
```

## /std/reactives

State for user interfaces: values that change, and values computed from them that keep up by
themselves. It works like Vue's `ref` and `computed`.

```ista
from '/std/reactives' import computed, Computed, ReactiveRunner, ReactiveSetup, state, State

struct Cart:
  count: State<Int>
  label: Computed<String>

fn cart() using ReactiveSetup -> Cart:
  const count = state(0)
  const label = computed { count() + " items" }
  Cart{count, label}

fn addOne(count: State<Int>) using ReactiveRunner:
  count.set(count() + 1)
```

A component's setup makes `state`s and `computed`s once. Drawings and event handlers read them by
calling them, `count()`. Reading in a setup, or making a state in a `computed`, is a compile error.
Most of this module serves component libraries; an app needs `state`, `computed`, `Reactive` and
`Editable`.

```text
# A set of values that depend on one another, for building a component library.
shared struct Graph { now: Int = 0 }
# A value set from outside, that computeds read.
struct Source<T: Inert>:
  # … private
# A value computed from others.
struct Computed<T: Inert>:
  # … private
# What a function needs to read states and computeds: `using ReactiveRunner`.
shape ReactiveRunner { view: _Tracking }
# What a computed evaluates, or a view stores to read later: a closure whose reads are recorded.
type Thunk<T> = inert fn() using ReactiveRunner -> T
# Calls a stored closure that reads states and computeds, and gives its value.
fn eval<T>(self: Thunk<T>) using ReactiveRunner -> T
# Calls a stored closure of one argument that reads states and computeds, and gives its value.
fn eval<A, T>(
  self: inert fn(A) using ReactiveRunner -> T
  at: A
) using ReactiveRunner -> T
# Runs `body`, letting it read the graph's values.
fn tracked<T>(self: Graph, body: fn() using ReactiveRunner -> T) -> T
# Runs `body`, letting it read states and computeds without anything being drawn again when they change.
fn untracked<T>(body: fn() using ReactiveRunner -> T) -> T
# As `untracked`, for code that waits.
ista async fn untrackedTask(
  body: ista async fn() using ReactiveRunner -> Unit
) -> Unit
# A new source in this graph, holding `value`.
fn source<T: Inert>(self: Graph, value: T) -> Source<T>
# A new computed in this graph.
fn computed<T: Inert>(self: Graph, esc eval: Thunk<T>) -> Computed<T>
# A new computed in this graph that may read itself: its first evaluation reads `initial`, a later one the value before.
fn computed<T: Inert>(
  self: Graph
  esc eval: Thunk<T>
  initial: T
) -> Computed<T>
# Makes a value computed from states: `computed { count() * 2 }`.
fn computed<T: Inert>(esc eval: Thunk<T>) using ReactiveSetup -> Computed<T>
# Sets the value.
fn set<T: Inert>(self: Source<T>, esc value: T) -> Unit
# Changes the state.
fn set<T: Inert & Encodable>(self: State<T>, value: T) -> Unit
# The value now, without the reader depending on it.
fn current<T: Inert>(self: Source<T>) -> T
# The value now.
fn read<T: Inert>(self: Source<T>) using ReactiveRunner -> T
# The value, computed again first if something it read has changed.
fn read<T: Inert>(self: Computed<T>) using ReactiveRunner -> T
# What an edit changes: a whole state, or one field of a struct state.
enum EditTarget { Whole, At(field: String) }
# The states one mounted component made, for a component library to keep between mounts.
shared struct ReactiveScope:
  graph: Graph
  # The states of the mount before, by key: each taken on by the state its setup makes again.
  kept: Map<String, _Held>
  states: Map<String, _Held> = [:]
# What a function needs to make states and computeds: `using ReactiveSetup`.
shape ReactiveSetup { view: ReactiveScope }
# The scope of a component mounted for the first time.
fn scope() -> ReactiveScope
# The scope for mounting the same component again.
fn next(self: ReactiveScope) -> ReactiveScope
# A value that a component shows and changes.
struct State<T: Inert>:
  key: String
  # … private
# Makes a state holding `initial`.
fn state<T: Inert & Encodable & Decodable>(
  esc initial: T
) using ReactiveSetup -> State<T>
# One field of a struct state, for an input to edit.
struct Field<T: Inert>:
  key: String
  name: String
  # … private
# One field of a struct state, as something an input can edit: `form.field("email")`.
fn field<S: Inert & Encodable & { [_]: Inert & Decodable }, K in keyof(S)>(
  self: State<S>
  field: K
) -> Field<S[K]>
# Changes a state, or one field of it, from JSON.
fn edit(
  self: ReactiveScope
  key: String
  target: EditTarget
  value: Json
) -> Bool
# What an input edits: a state, or one field of one.
type Editable<T: Inert> = State<T> | Field<T>
# What a component takes for something that may change: a plain value, a computed, a state or a field.
type Reactive<T: Inert> = T | Computed<T> | Editable<T>
# What a `Reactive` holds now.
fn valueOf<T: Inert>(value: Reactive<T>) using ReactiveRunner -> T
```

## /std/log

Structured log records.

```ista
from '/std/log' import * as log

fn charged(orderId: String, amount: Int):
  log.info("Charged the card", struct{orderId, amount})
```

In durable code a record goes out only once its segment is saved, so work that is run again after a
crash is logged once. In `live` code it goes out at once. Put values in `fields` rather than in the
message, so they can be searched.

```text
# How serious a record is.
enum Level { Debug, Info, Warn, Error }
# Writes one record.
fn write(level: Level, message: String, fields: Json) -> Unit
# Logs what only someone debugging wants to see.
fn debug(message: String) -> Unit
# Logs what only someone debugging wants to see, with `fields`: any struct or map that can be written as JSON.
fn debug<F: Encodable>(message: String, fields: F) -> Unit
# Logs something that happened as it should.
fn info(message: String) -> Unit
# Logs something that happened as it should, with `fields`: any struct or map that can be written as JSON.
fn info<F: Encodable>(message: String, fields: F) -> Unit
# Logs something that may need a look.
fn warn(message: String) -> Unit
# Logs something that may need a look, with `fields`: any struct or map that can be written as JSON.
fn warn<F: Encodable>(message: String, fields: F) -> Unit
# Logs a failure.
fn error(message: String) -> Unit
# Logs a failure, with `fields`: any struct or map that can be written as JSON.
fn error<F: Encodable>(message: String, fields: F) -> Unit
```

## /std/crypto

Hashes, signatures and text encodings.

```ista
from '/std/crypto' import Hash, hmac, timingSafeEqual

fn isGenuine(body: String, signature: String, secret: String) -> Bool:
  timingSafeEqual(hmac(Hash.Sha256, secret, body), signature)
```

There is no type for bytes: text goes in as UTF-8, and a digest comes out as text, in hex unless you
ask for another encoding.

```text
# A hash function.
enum Hash { Sha1, Sha256, Sha384, Sha512 }
# How bytes are written as text: lowercase hex, Base64 with padding, or `Base64Url`, the unpadded form safe in a URL that JWTs use.
enum Encoding { Hex, Base64, Base64Url }
# The hash of `data`: `hash(Hash.Sha256, text)`.
fn hash(algorithm: Hash, data: String, encoding: Encoding = …) -> String
# Signs `data` with a secret `key`, as webhooks and tokens do.
fn hmac(
  algorithm: Hash
  key: String
  data: String
  encoding: Encoding = …
) -> String
# Whether two strings are the same, taking as long either way, so an attacker can't find a signature by timing the answers.
fn timingSafeEqual(a: String, b: String) -> Bool
# Writes `text`, as UTF-8, in `encoding`.
fn encode(text: String, encoding: Encoding) -> String
# Reads text back from `encoding`.
fn decode(text: String, encoding: Encoding) -> Result<String, Error>
```

## /std/package

The types of a package's manifest, `package.ista`, and of its lockfile.

```ista
from '/std/package' import Package, Program

const package = Package:
  name: "github.com/acme/approvals"
  version: "1.0.0"
  ista: "^0.1"
  license: "MIT"
  programs: ["main": Program{main: "/pkg/main"}]
```

`ista init` writes a first manifest. `ista add`, `ista remove` and `ista update` edit the
manifest and the lockfile for you.

```text
# A package's manifest: who it is, what it builds with, and where its dependencies come from.
struct Package:
  # The canonical Git address, `host/owner/repo[/subdir]`.
  name: String
  # Semver; the one source of the package's version.
  version: String
  # The semver range of toolchains the package builds with.
  ista: String
  # An SPDX expression; the license file is still required.
  license: String
  description: String = ""
  authors: Array<String> = []
  keywords: Array<String> = []
  homepage: String? = none
  # Program name → what `ista run` and `ista build` take under it.
  programs: Map<String, Program> = [:]
  # A mount, or at the root a chained path, → where its package comes from.
  links: Map<String, Source> = [:]
# A program of the package.
struct Program:
  # Its entry module, which declares `live async fn main()`, or `main(args: Array<String>)`.
  main: String
  # Each a file of this package or of one linked by `Source.Path`, named by its path as an import
  # names one, with its extension.
  hosts: Array<String> = []
# Where a dependency comes from.
enum Source:
  # A Git repository: `ref` is a tag, branch or commit, `dir` the package's folder in it.
  Git(url: String, ref: String, dir: String = "")
  # A folder inside this manifest's repository.
  Path(dir: String)
  # The same copy as the package at `path`.
  Symlink(path: String)
# The lockfile, `package-lock.ista`: exactly which copy of each package the project uses.
struct Lock { packages: Map<String, Locked> }
# One package in the lockfile.
struct Locked:
  # From the package's own manifest.
  name: String
  # From the package's own manifest.
  version: String
  # As resolved, after the root's overrides.
  source: Pinned
# Where a package in the lockfile came from, down to the commit.
enum Pinned:
  # A Git source pinned to a commit and the content hash of what is vendored.
  Git(url: String, ref: String, dir: String, commit: String, hash: String)
  # A folder of the root's repository, already there.
  Path(dir: String)
```

## /std/testing

Tests, with control over time, over what the outside world answers, and over workflows as they run.
Only a file whose name ends in `.test.ista` can import it; `ista test` runs them.

```ista title="reminders.test.ista"
from '/std/testing' import assertEq, idle, Suite, Test, test, withClock
from '/std/time' import * as time

ista async fn remind() -> String:
  await time.delay(1d)
  "reminded"

@Suite{"reminders"}
ista fn reminders() -> Array<Test>: [
  test("reminds after a day", withClock, async fn(clock): {
    const reminder = spawn remind()
    await reminder.idle()
    clock.advance(1d)
    assertEq(await reminder.result(), Ok("reminded"))
  })
]
```

Each test runs in a workflow of its own. The function marked `@Suite` only builds the list.

```text
# Marks the function that gives a suite's tests: `@Suite{"approvals"}`.
struct Suite { title: String }
# A test, or a group of them.
enum Test:
  Case(title: String, body: ista async fn() -> Unit, marks: Marks = Marks{})
  Group(title: String, tests: Array<Test>, marks: Marks = Marks{})
# What `skip`, `only` and `failing` say about a test.
struct Marks:
  skipping: Bool = false
  focusing: Bool = false
  failing: String? = none
# A test as `ista test` lists it, by its full title.
struct Listed { title: String, marks: Marks }
# A replacement that is in place for as long as something holds this.
shared struct Mock<F>:
  # … private
# Replaces a named function, one of the program's, the standard library's or a host's, for as long as something holds what this gives: `const charging = mock(charge, fn(card: String): true)`.
fn mock<...A, R, M: Persistence = Never>(
  target: Fn<A, R, M>
  replacement: Fn<A, R, M>
) -> Mock<Fn<A, R, M>>
# The arguments of every call so far, oldest first, each as a tuple: `(card, amount)`, or `(card,)` for one parameter.
fn calls<F>(self: Mock<F>) -> Array<_ArgsOf<F>>
# Where a spawned workflow stands.
enum InstanceState:
  Running
  Waiting
  Panicked
  Finished
  Terminated
# As `spawn`, but every step of the workflow runs twice, as if it had crashed just before it was saved.
ista fn spawnCrashingEveryAwait<T>(
  f: sendable ista async fn() -> T
) -> Instance<T>
# Waits until the workflow has done all it can for now: every part of it is waiting, or it has ended.
ista fn idle<R>(self: Instance<R>) -> Future<Unit, Ista>
# Waits until the workflow stands at the `await` that `@Waypoint{"…"}` names `label`.
ista fn reaches<R>(self: Instance<R>, label: String) -> Future<Unit, Ista>
# Where the workflow is waiting: the name of each waypoint, or the source line of an `await` that has none.
fn waitingAt<R>(self: Instance<R>) -> Array<String>
# Where the workflow stands, as of its last save.
fn state<R>(self: Instance<R>) -> InstanceState
# A made-up value of a type the host provides, equal to no other, for a mock that has to give one.
fn handle<T>() -> T
# A test that runs `body`.
fn test(title: String, esc body: ista async fn() -> Unit) -> Test
# A test that runs `body` with what `setup` prepares: `test("expires", withClock, async fn(clock): { … })`.
fn test<E>(
  title: String
  esc setup: Setup<E>
  esc body: ista async fn(E) -> Unit
) -> Test
# Several tests under one title.
fn group(title: String, tests: Array<Test>) -> Test
# Leaves out a test or a group, and reports it as skipped, even if `only` marks it.
fn skip(entry: Test) -> Test
# Runs just this test or group, and any other that `only` marks.
fn only(entry: Test) -> Test
# Marks a test that is known to fail, and says why.
fn failing(reason: String, entry: Test) -> Test
# Prepares something for a test, runs the test with it, and cleans up after: an async function that takes the test as a function and awaits it.
type Setup<E> = ista async fn(ista async fn(E) -> Unit) -> Unit
# Two setups as one, the test taking what they prepare as a tuple.
fn setups<A, B>(esc a: Setup<A>, esc b: Setup<B>) -> Setup<(A, B)>
# Three setups as one, the first outermost.
fn setups<A, B, C>(esc a: Setup<A>, esc b: Setup<B>, esc c: Setup<C>) -> Setup<(
  A
  B
  C
)>
# Four setups as one, the first outermost.
fn setups<A, B, C, D>(
  esc a: Setup<A>
  esc b: Setup<B>
  esc c: Setup<C>
  esc d: Setup<D>
) -> Setup<(A, B, C, D)>
# Five setups as one, the first outermost.
fn setups<A, B, C, D, E>(
  esc a: Setup<A>
  esc b: Setup<B>
  esc c: Setup<C>
  esc d: Setup<D>
  esc e: Setup<E>
) -> Setup<(A, B, C, D, E)>
# Six setups as one, the first outermost.
fn setups<A, B, C, D, E, G>(
  esc a: Setup<A>
  esc b: Setup<B>
  esc c: Setup<C>
  esc d: Setup<D>
  esc e: Setup<E>
  esc g: Setup<G>
) -> Setup<(A, B, C, D, E, G)>
# Fails the test unless `condition` holds.
fn assert(condition: Bool) -> Unit
# Fails the test with `message` unless `condition` holds.
fn assert(condition: Bool, message: String) -> Unit
# Fails the test unless the two are equal, and shows both as JSON.
fn assertEq<T: Encodable>(actual: T, expected: T) -> Unit
# Runs `f` in a workflow of its own, expects it to panic, and gives the panic's message: `await expectPanic withdraw(-1)`.
ista async fn expectPanic<R: Sendable>(
  f: sendable ista async fn() -> R
) -> String
# A clock that stands still until `advance` moves it.
struct FakeClock:
  start: Time
  now: fn() -> Time = …
  at: ista fn(Time) -> Future<Unit, Ista> = …
  # … private
# Moves the clock forward, and wakes what was waiting for the times it passes, earliest first.
ista fn advance(self: FakeClock, by: Duration) -> Unit
# A setup that replaces the time everywhere with a `FakeClock`, which starts at 1970-01-01 and stands still: `test("expires", withClock, async fn(clock): { … })`.
ista async fn withClock(body: ista async fn(FakeClock) -> Unit) -> Unit
# Stands in for queues a host provides, one for each key: `FakeQueue<Queue<Order>, Order>{make: handle}`.
struct FakeQueue<Q, T, K = String>:
  make: fn() -> Q
  open: fn(K) -> Q = …
  send: ista fn(Q, T) -> Unit = …
  receive: ista fn(Q) -> Future<T, Ista> = …
  # … private
# The messages waiting in the queue of `key`, oldest first.
ista fn pending<Q, T, K>(self: FakeQueue<Q, T, K>, key: K) -> Array<T>
# Puts `message` in the queue of `key`, as someone outside would.
ista fn post<Q, T, K>(self: FakeQueue<Q, T, K>, key: K, message: T) -> Unit
# Puts `message` in `queue` so that it can be taken back, for mocking a program's own function that does that.
ista fn sendRevertible<Q, T, K>(
  self: FakeQueue<Q, T, K>
  queue: Q
  message: T
) -> Revertible<T>
# Stands in for what a host gives when a message can still be taken back.
struct FakeReceipts<R>:
  make: fn() -> R
  dispose: ista fn(R) -> Unit = …
  # … private
# A replacement for a function that sends into a host's queue and gives a receipt.
ista fn revertibleSender<R, Q, T, K>(
  self: FakeReceipts<R>
  queues: FakeQueue<Q, T, K>
) -> ista fn(Q, T) -> R
```
