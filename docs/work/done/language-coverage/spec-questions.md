---
description: spec questions the language-coverage phases found while writing tests, each with an example, its readings and a recommendation; read before answering them or editing the spec sections they name
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-15
last_updated: 2026-12-15
tags: [spec, testing, conformance]
---

# Spec questions

Where the spec is silent, ambiguous or self-contradictory, no test states an expectation; the
question waits here for the human (`design.md` §6).

# p3g

## Qp3g-1 · §12 · Does an `Error`'s trace list the callers awaiting its function?

```ista
import * as runtime from '/std/runtime'

fn failure() -> Error: Error{message: "m", code: "c"}

ista async fn built() -> String:
  await runtime.commit()
  failure().trace

ista async fn caller() -> String:
  await built()
```

§12 says a trace holds "the frames where the `Error` is built, innermost first". Built before
`built`'s first wait, the trace lists `failure`, `built`, `caller` and on outward. Built after
the commit, once the segment resumed, it lists `failure` and `built` alone: `caller` is suspended
awaiting `built`, so it stands on no stack. The same function so gives two traces, depending on
whether it waited before building the `Error`. A panic's trace (§12) has the same question.

- **Reading A, the call chain:** a trace lists every frame waiting on the one inside it, awaiting
  callers included, as a stack trace of synchronous code would. Traces read the same whatever
  waits came before, and an operator inspecting a panic after a resume sees who called.
- **Reading B, the running frames:** a trace lists the frames running since the segment resumed.
  What the toolchain does today; it costs nothing at a resume.

Recommendation: A. A trace that loses its callers at every wait reads least like the stack it
claims to be, and a durable workflow's panics happen mostly after waits.
`test/conformance/12-errors-and-panics/00-errors-and-panics/traces.test.ista` asserts only what
both readings agree on.

# p3e

## Qp3e-1 · §15.4 · Does a losing case's take that could complete at once consume its value?

```ista
const full = Slot.create<Int>()
await full.put(1)
const box = Inbox.create<Int>()
box.send(5)
const won = await select:
    case full.read() as v: v
    case box.receive() as m: m * 10
# won is 1: the first case had resolved before the select waited. Is 5 still in `box`?
```

Readings:

- **Consumed.** §15.1 "At once when it can": a `take` on a full slot completes when it is called,
  inside the caller's segment. The case expression calls it, so the message is taken at evaluation,
  and the losing case's holdings are released with the value in them. §15.4 "Losers are released"
  speaks of "a pending take", which this one never was. The toolchain does this today: `box` is
  empty afterwards, and so is a slot a losing `take()` found full.
- **Not consumed.** §15.3 "A receive is a wait on a slot": "a receive that loses a `select` and is
  released consumes nothing", with no exception for one that found a message waiting. Go's `select`
  agrees: it performs one communication, the chosen case's, and leaves the others' channels as they
  were.

Recommendation: **not consumed**, the least surprise for the most readers (Go, Concurrent ML,
kotlinx `select`): a `select` takes at most one value, its winner's. Then §15.1's "at once" would
say a `take` or `read` evaluated as a `select` case only resolves its case, taking the value only
for the winner, and §15.4 would drop "pending" from "a pending take is dropped without consuming".
No test states either reading of the question itself. Under either, a message must not be lost:
§15.3 "each message goes to exactly one receiver" fails today when receivers race two inboxes
(B651, test/conformance/15-concurrency/03-inboxes/many-receivers.test.ista).

# p3i

## Qp3i-1 · §19.3 · Which equality `includes` and `indexOf` use

§19.3 gives arrays "JavaScript's method names" and says `unique` groups by `==`. It says nothing
about how `includes`, `indexOf` and `lastIndexOf` compare. JavaScript's `includes` finds NaN
(SameValueZero), while its `indexOf` doesn't. Istalang builds `includes` on `indexOf`, so neither
finds NaN.

```ista
const nan = 0.0 / 0.0
[nan].includes(nan)    # Istalang today: false; JavaScript: true
[nan].indexOf(nan)     # -1 in both
```

- **Readings:** (a) both use the built-in `==`, as maps and `unique` do; (b) JavaScript's split.
- **Recommendation:** (a). One equality across arrays, maps and `unique`. State it in §19.3.

## Qp3i-2 · §19.3 · Order and number of a method's calls of its function

The spec doesn't say in what order, or how many times, `map`, `filter`, `find`, `findLast`, `some`,
`every`, `reduce` and `sort` call the function they take. It also doesn't say that a search stops
at the first match. The prelude's comments say "in order, a search only until it finds one", and
one test relies on that.

```ista
const log = new Shared<Array<Int>>{value: []}
[1, 2, 3].find(fn n: { log->value.push(n); n == 2 })   # log is [1, 2]? or [1, 2, 3]?
[1, 2, 3].findLast(fn n: { log->value.push(n); n == 2 })   # [3, 2]?
```

- **Recommendation:** state JavaScript's order: ascending (descending for `findLast*`), once per
  item, searches and `some`/`every` stopping early.

## Qp3i-3 · §19.3 · `sort`'s comparator

`sort(order: fn(T, T) -> Int)` never says that a negative result puts the left item first. It also
doesn't say what a comparator that is no total order does, or what `sort()` does with NaN or with
a comparator that panics part-way. Today the receiver is left unchanged after a panic.

```ista
let xs = [0.0 / 0.0, 1.0, 0.0]
xs.sort()    # order unspecified
```

- **Recommendation:** negative means left first (JavaScript's convention); the order is
  unspecified for a non-total comparator; a panic leaves the receiver unchanged.

## Qp3i-4 · §19.1 · Are the primitives `Disposable`?

§19.1 reads "the built-in traits (…, including `Disposable`, `Stringable` and `Parsable`, which
`Int`, `Float`, `Bool` and `String` satisfy)". Read literally, `Int` is `Disposable`, yet the
prelude declares no `dispose` for primitives.

```ista
fn f<T: Disposable>(x: T): ()
f(1)    # accepted or rejected?
```

- **Recommendation:** reword the sentence: the primitives satisfy `Stringable` and `Parsable`.

## Qp3i-5 · §19.3 · A map holding NaN keys

"A key holding a NaN can be stored but is never found again" leaves the following open: whether a
second `m[nan] = v` adds a second entry; whether a map holding a NaN key is `==` to itself (by
"equal values for equal keys" it isn't); and how many groups `Map.groupBy` makes for repeated NaNs.

```ista
let m: Map<Float, Int> = [:]
m[0.0 / 0.0] = 1
m[0.0 / 0.0] = 2
m.size()         # 1 or 2?
m == clone(m)    # false?
```

- **Recommendation:** each NaN set adds an entry (it is never found to be replaced), and such a map
  is not `==` to itself. That follows from `==`; say so in one sentence.

## Qp3i-6 · §19.3 · An open start with a step of -1

"Membership with an open start extends without bound and needs a step of 1 or -1." The spec
doesn't say which way a step of -1 extends. The implementation extends it upward, against the
step: `6 in ..5 by -1` is true.

- **Recommendation:** "extends without bound against its step".

## Qp3i-7 · §19.2 `math` · `clamp`'s "first of equal arguments", and NaN

For `min` and `max`, "the first of equal arguments" is clear. For `clamp(self, low, high)` it isn't
clear which argument is first when `self == low`. The spec also doesn't say what `min`, `max` and
`clamp` do with NaN, though `Float` is `Comparable`.

```ista
(-0.0).clamp(0.0, 1.0)     # -0.0 (self) or 0.0 (low)?
math.min(0.0 / 0.0, 1.0)   # NaN or 1.0?
x.clamp(0.0 / 0.0, 1.0)    # panics? low > high is false
```

- **Recommendation:** `clamp` gives `self` unless it lies outside; NaN follows `<`, so comparisons
  with it are false: `min(NaN, 1.0)` is `1.0`, `min(1.0, NaN)` is `NaN`. Say so.

## Qp3i-8 · §19.2 `decimal` · `d == 1`

§19.2 says `==` "compares two values of one type, so `d == Decimal(1)`", which implies `d == 1` is
refused. But §4.2's literal guidance lets a fresh literal take its destination's type, and fresh
fractional literals already supply Decimal operands.

```ista
fn f(d: Decimal) -> Bool: d == 1     # error, or guided to Decimal(1)?
fn g(d: Decimal) -> Bool: d == 1.5   # guided, as d + 1.5 is?
```

- **Recommendation:** guided, as for every other operator. Reword §19.2 to "two values of one
  type; a fresh literal takes the Decimal's".

## Qp3i-9 · §19.2 `time` · Which texts `DateTime.parse` reads

The spec gives one form, `2026-10-25T13:00:00`. The implementation, Temporal's
`PlainDateTime.from`, refuses `Z` but accepts an offset and a bracketed zone, and drops both
silently. It also accepts a date alone.

```ista
DateTime.parse("2026-10-25T13:00:00+01:00")   # Ok today, the offset dropped
DateTime.parse("2026-10-25")                  # Ok at midnight?
```

- **Recommendation:** refuse any offset or zone, since dropping one silently loses meaning. Accept
  only date-time text with an optional fraction.

## Qp3i-10 · §19.2 `time` · A zone's "canonical id" and IANA links

"`==` and map keys compare zones" by canonical id. Does a link such as `Asia/Calcutta` canonicalize
to `Asia/Kolkata`? Temporal now keeps link ids distinct.

```ista
Zone.parse("Asia/Calcutta") == Zone.parse("Asia/Kolkata")   # ?
Zone.parse("Etc/UTC") == Ok(time.utc())                     # ?
```

- **Recommendation:** case only. Links stay distinct, as Temporal keeps them.

## Qp3i-11 · §19.2 `time` · `format` and `Time.parse` before standard time

`t.format(z)` is text "which `Time.parse` reads", which suggests it reads back as `t`. An offset
is written to the minute, so before a zone's standard time (local mean time, such as Berlin's
+00:53:28 before 1893) the round trip comes back seconds apart. The time tests use instants from
1938 on.

- **Recommendation:** say that the round trip is exact wherever the offset is whole minutes.

## Qp3i-12 · §19.2 `crypto` · Uppercase hex

`decode` "fails on text that isn't the encoding's canonical form". `encode` writes lowercase hex,
yet `decode("666F6F", Encoding.Hex)` succeeds, and a test pins it ("decode hex in either case").

- **Recommendation:** carve out hex case in the spec ("hex in either case"), since accepting it is
  what peers do.

## Qp3i-13 · §19.2 `regex` · Replacement forms and `split` with groups

The spec lists `$1`, `$<name>`, `$&` and `$$`, "as JavaScript does". JavaScript also expands
`` $` ``, `$'` and two-digit `$10`, and it splices capture groups into `split`'s result.

```ista
Regex{"b"}.replace("abc", "[$`|$']")   # JavaScript: "a[a|c]c"
Regex{"(a)"}.replace("a", "$10")       # JavaScript: "a0"
Regex{"(,)"}.split("a,b")              # ["a", "b"] or ["a", ",", "b"]?
```

- **Recommendation:** expand only the four listed forms and write anything else as is; `split`
  never includes groups. State both.

## Qp3i-14 · §19.2 `strings` · `trim`'s whitespace, `format`'s counter, dropped parameters

- `trim`'s whitespace set is unspecified. JavaScript uses WhiteSpace plus LineTerminator,
  including U+00A0, U+FEFF and U+2028. Since a re-run segment must compute the same on any host,
  it needs pinning, as case mapping is.
- `format`: does `{}` count separately from `{n}`? The tests assume it does (`"{1} {0} {}"` gives
  value 0 for `{}`).
- `lastIndexOf`, `startsWith`, `endsWith` and `split` have none of JavaScript's extra parameters
  (`fromIndex`, `position`, `limit`).
- **Recommendation:** pin JavaScript's whitespace set, say `{}` counts on its own, and say the
  other methods take only their search.

## Qp3i-15 · §19.2 `time` · `n * d`

The spec lists `d * n` for an `Int` `n`; `n * d` is refused today. `decimal` takes an `Int` "on
either side". That is two rules for the same kind of operand mixing.

- **Recommendation:** accept `n * d` too, for least surprise.

## Qp3i-16 · §19.2 `futures` · Empty lists, `quorum`'s errors, `timeout` ties

- `race([])` and `first([])` panic, but the spec says nothing of `all([])`, `allSettled([])` and
  `any([])`. The tests pin `Ok([])`, `[]` and `Err([])`.
- `quorum`: "the errors once `n` can't be reached". Is that only the errors seen so far, and in
  what order? Today it is the errors seen, in position order.
- `timeout(f, d)` when the value and the timer resolve in one event, and when `d <= 0s` with `f`
  already resolved: today the value wins.
- **Recommendation:** state the current behaviour for all three.

## Qp3i-17 · §19.2 `rpc` · A handler's panic, and a call taken then let go

Three cases are unspecified:

- the handler panics: today the server's instance panics; what does the caller get?
- a call made while no server exists waits as long as the method lives;
- a caller letting go after a server took the call: does the handler still run, its reply dropped?

- **Recommendation:** the caller gets `Err` code `unanswered`; the other two as they are today,
  stated.

## Qp3i-18 · §19.2 `log` · Logging from live code

"A record … reaches the host when its segment commits … its segment's start time", but live code
has no segment (§14). Live code logs today (the `run-end-disposal` golden). When does such a
record reach the host, and with what time?

- **Recommendation:** a live record reaches the host at once, stamped with the time it was made.

## Qp3i-19 · §19.2 `json` · Numbers beyond a Float, and `-0`

"A JSON number an `Int` where it is whole": `1e400` is refused today ("JSON can't hold the number
Infinity") and `1e-400` reads as `0`. `-0` reads as the Int `0`, so the sign is lost. (A whole
number written with a fraction losing digits is filed as B851.)

- **Recommendation:** refuse a number no Float or Int holds; `-0` reads as `0`, stated.

## Qp3i-20 · §19.2 · `WeakMap`, `rpc` and `fanout` are ista-only

Every function of the three is `ista fn`, so live code can't use them. §15.3 says so for inboxes,
but §19.2 doesn't say so for these.

- **Recommendation:** one sentence in each row, as §15.3 has.

## Qp3i-21 · §19.1 · The prelude fragment and its source

The fragment declares `put`, `take`, `read`, `resolve`, `tryResolve`, `Resolver.of`, `Resolver.at`,
`onCancel`, `onAwait`, `deref` and `Slot.create` as `extern`. The prelude now writes most of them
in Istalang (`ista fn Slot.create<T>(): new Slot<T>{}`, `K fn resolve…`), so "using the same
`extern` mechanism" no longer holds for them. The prose also lists `spawn` as `ista fn`, while the
prelude declares `extern ista fn`.

- **Recommendation:** present the fragment as the declarations' signatures, not as externs.

## Qp3i-22 · §19.2 `random` · Draws in live code

"The draws come from a secret seed and a count kept in the snapshot", but a live run has no
snapshot. Is `random` callable from live code, and does a re-run draw the same values there?

- **Recommendation:** callable; live draws aren't replayed, since live code isn't re-run.

# p2

## Qp2-1 · §10.2, §19.3 · Does an `Array` have a safe `get`?

§10.2 ("Indexing") says `op_index` is the panicking form, and that a type can offer a separate safe
`get(k)` returning an optional, "as `Array` and `Map` do". §19.3 lists `Map`'s `get(k)`, but gives
`Array` `at(i)` as its safe read ("`xs[i]` panics and `xs.at(i)` returns `none`") and no `get`. The
toolchain follows §19.3:

```ista fragment
const xs: Array<Int> = []
xs.get(0)    # 5214: Array<Int> has no field or method 'get'
xs.at(0)     # none
```

- **Reading A:** §19.3 is the list; §10.2's "as `Array` … do" is loose wording for `at`. Change
  §10.2 to say "as `Array`'s `at` and `Map`'s `get` do".
- **Reading B:** both read safely by the same name; add `get` to `Array`, beside `at`.

Recommendation: A. `at` is JavaScript's name for the same read, which §19.3 follows for every array
method, and two names for one read is a double standard.

# p3a

## Qp3a-1 · §4.4 · How a recursive lambda refers to itself

§4.4 says a recursive function writes its own return type "unless it is a lambda taking its result
from the function type it is expected as (§6.4)". A lambda has no name of its own, and a constant
holding one can't be read in its own initializer:

```ista
fn factorial(n: Int) -> Int:
  const go: fn(Int) -> Int = fn(k): if k <= 1: 1 else: k * go(k - 1)
  go(n)
```

reports 4002 ("'go' is used before its declaration").

- **Reading A:** the sentence means a local named function, `fn go(k: Int): …`, declared where a
  function type is expected; the lambda in the example is no recursion at all.
- **Reading B:** a lambda bound by a `const` with a written function type may call the constant
  inside its body, the binding being in scope there; the example should check and run.

Recommendation: A, and reword §4.4 to say "a local function" if that is meant, since nothing else in
§6.4 gives a lambda a way to name itself.

# p3f

## Qp3f-1 · §11.3 · Is `case Never` refused, or ruled out?

```ista
fn f(x: Int | String) -> Int:
  match x:
    case Never: 1
    case _: 0
```

§11.3 says "a generic alias stands for no one type, and `Never`, which no value has, names none".
The toolchain refuses a generic alias in a pattern (5416) but only warns that `case Never` is ruled
out (5422), as for a type no member of the subject is.

- **Reading A:** both name no type, so both are errors, as the sentence pairs them.
- **Reading B:** `Never` is a type whose values are none, so a pattern naming it matches nothing and
  is ruled out, a warning; only the generic alias is an error.

Recommendation: B, as today. A pattern on `Never` is harmless, and ruling it out matches how a type
the subject can't hold is treated. If A, the spec should name the error.

# p3d

## Qp3d-1 · §5.2 · A declared struct converting into an anonymous struct type with its fields

```ista
struct Point { x: Int, y: Int }

fn f(q: Point) -> { y: Int, x: Int }: q
```

Today this reports 5001 (the value doesn't fit the anonymous struct type).

- **Reading A, refused:** declared structs are nominal (§5.2), so `Point` is no `{ x: Int, y: Int }`. A
  value is copied into one by building it, `struct{...q}`.
- **Reading B, accepted:** an anonymous struct type names fields, and §5.2 already gives one by
  "copying to an explicit `{ _n: Int }`" a shared struct's dereference. A declared struct's value
  converts into one with exactly its fields, in any order, as it converts into a struct type a
  condition names.

Recommendation: A. It keeps declared types nominal everywhere outside conditions, and a spread
states the copy. §5.2 then says so in one sentence, beside the shared-struct case it would otherwise
seem to contradict.

# p3c

## Qp3c-1 · §6.1 · Does passing a parameter to a requirement's `esc` parameter keep it?

```ista
trait SelfLinker:
  fn linkSelf(esc self: Self)

fn runSelfLink<T: SelfLinker>(esc x: T):    # warned today: 5183, 'x' is never kept
  x.linkSelf()
```

The checker warns that `x` is never kept, so `esc` should go; without `esc` the call is accepted.
For a known function it reads the callee's actual keeps (`fn one(esc self: Arr): ()` keeps
nothing, so a plain argument is fine), but a requirement's body is unknown.

- (a) A requirement's words are claims its callers trust, as a native's are (§6.1, "A native's
  words are its claims"): `x` is kept, the warning is wrong, and a plain `x` passed there is an
  error offering `esc`.
- (b) Only what a body does keeps: a requirement keeps nothing until a witness does, and the
  warning stands.

Recommended: (a). A witness's words must fit the requirement's (§6.1), so the requirement's
`esc` is the only fact the generic body has. No conformance file states either reading: the case
it came from (`invalid-cycles-at-instantiation.ista`, a requirement linking two fields of `self`)
is written without the words, and 5183 stays listed as uncovered.

## Qp3c-2 · §16 · Does a frame's hold of a value read through `WeakRef.deref()` close a cycle?

```ista
shared struct Keeper:
  running: Future<Unit, Ista>? = none
ista fn dispose(self: Keeper): ()

ista async fn stops(keeper: WeakRef<Keeper>):
  await runtime.commit()
  if keeper.deref() is Keeper as k: k->running = none    # releases its own future
  await runtime.commit()

ista async fn _main():
  const keeper = new Keeper{}
  keeper->running = stops(WeakRef(keeper))              # 5720 here from an async caller
```

The same write is accepted from a sync `ista fn` caller and refused (5720, a cycle holding
`Keeper`) from an async one. It is the only construction found for §16's "a call that releases the
last holder of its own future runs on, and is stopped at its next `await`": every other way of
letting a call reach its own future's holder is a cycle.

- (a) A frame holds what its variables hold while it runs, `k` included, so the future may hold
  its keeper: a cycle, refused from either caller.
- (b) A value read through `deref()` into a variable no `await` outlives is no hold the cycle rule
  counts, as the parent-pointer example (`child->parent = WeakRef(node)`, read with `deref()`)
  relies on: accepted from either caller.

Recommended: (b), making the rule above testable; either way the two callers must agree.

## Qp3c-3 · §16, §18 · Does `/std/testing`'s transient count against a test program's futures?

The cycle rule takes every async call's future to hold every transient of the program (§16).
`/std/testing` declares one, `_metCalls`'s `transient let met: Shared<Array<A>?>`, generic, so it
may reach any future. A program importing `/std/testing` therefore has every async future holding
a transient that may reach any future, and a write of a future into a handle its call may reach
(as Qp3c-2's) can be refused in a test build where the same program alone is accepted. The same
holds for conformance batches: one module's transient changes another module's verdict, since the
batch is one program.

- (a) As written: the std's transients are the program's, and a test build is checked as stricter.
- (b) A std transient whose type a program can't reach (a generic one instantiated only by the
  std's own calls) counts only at its instances, so importing `/std/testing` changes no verdict.

Recommended: (b): a test must check the program it tests.

# p4a

## Qp4a-1 · §15.4, §16 · Is a winning `select` case's call argument one of the case's holdings?

```ista statements
const log = new Shared<Int>{value: 0}
const won = await select:
  case holds(new Tracked{log}) as v: v    # holds(held: Tracked) waits, then gives "held"
  case slow() as v: v
log->value    # 1 if the argument is released with the call, 0 if it lives to the block's end
```

§15.4 says each case holds "futures, slots and revertible holders created while evaluating a case
expression", and that "the winner's holdings move to the block enclosing the `select`, so they
live until it ends". The `Tracked` is created while evaluating the case expression, but it is the
call's argument, held by the call's parameter, whose execution ends when the call does (§16: a
holder is a variable "of the executions that are live").

- (a) The argument is the call's, not the case's: released when the winning call ends, as it is
  when the same call is awaited, and as the toolchain already does for a call started from a
  closure (`case (fn(): holds(…))() as v: v`). The toolchain keeping it to the block's end is B900.
- (b) Everything the case expression creates is a holding of the case, the argument included: it
  lives to the end of the block holding the `select`, and B900 is no bug, though then the closure
  form releasing it early is one.

Recommended: (a), the list in §15.4 naming the awaitables a case holds, not the values its call
takes. B900 and its marks (`winner-argument-disposal.ista`, grid `schedules`) follow the answer.


# p4d

## Qp4d-1 · §4.6 · Can a top-level union case holding `infer` beside fixed members ever match?

```ista
type Opt<T> = match T:
  case infer V | None: V      # never matches a known subject today
  case _: Never
type Item<T> = match (T,):
  case (infer V | None,): V   # matches: Item<Int?> = Int
  case _: Never
```

§4.6 says "a variable standing beside other members of a union, `infer T | None`, binds what the
type has beyond them; the members holding no variable match first". At a case's top level the
subject distributes first (each member of `Int | None` meets the case alone), so a union pattern
whose fixed members must all be present never finds them: `case infer V | None:` and
`case Box<infer V> | Int:` match no known subject. The spec's own `infer T | None` reading works
only inside a position, as in `match (T,)`. The std's `RowOf` relies on such a pattern not matching
a plain `Result`.

- (a) Keep it, and say so: a top-level union case holding `infer` reads its members together, so
  it matches only where the subject isn't taken apart; the checker warns that such a case never
  runs (an unreachable-case warning, as 5422 is for other patterns).
- (b) Read a top-level union case holding `infer` member by member, as an `or` (fixed members
  optional), so `case infer V | None:` binds `V = Int` for `Int?`. This breaks `RowOf` in
  `/std/_attempts`, whose cases would need rewriting.

Recommended: (a), the narrower change: today's meaning stays, and the warning tells a writer the
case never runs. `_` members are settled already (7f678be27): a bare union holding only `_` reads
as an `or`, as proposal 22 Rule 2 says.

## Qp4d-2 · §8.2 · Which code refuses a trait's getter requirement written twice as a field?

```ista
trait Twice4:
  size: Int
  size: Int     # 5810 since p4d; 4005 ("already declared") before
```

Proposal 22 Rule 1 makes `size: Int` and `fn get size(self: Self) -> Int` one requirement, and a
trait writing one twice in mixed or getter spellings is 5810. Two field spellings were reported by
the binder as any name declared twice (4005), so `ista fmt`, which respells a field requirement as a
getter, changed the code. §8.2 names neither code for this case.

- (a) 5810 in every spelling: one requirement, one rule, unaffected by how fmt spells it.
- (b) 4005 for two fields, 5810 otherwise: the binder's general duplicate rule first.

Recommended: (a), which p4d implemented (`getter-requirements.ista` `Twice4`).

# p6

## Qp6-1 · §19.1 prelude · Taking the value out of a `Result`

The std writes "the value inside a `Result`, or a panic with its error's message" five times:
`/std/testing`'s `assertOk` (§18) and four hand-rolled `match`es in the std's own modules
(`strings` `_placeholder`, `decimal` `Float.from` and `_int`, `time` `_number`). Whole programs
write their own too, e.g. `fn unwrap(r: Result<Array<Int>>) -> Array<Int>` in four ch17 conformance
programs. A non-test module can't import `/std/testing`, and `Result` has no method of its own,
unlike an optional, which `x!` unwraps (§10.4).

```
const n = Int.parse(text)!          # (a): `!` unwraps a Result too, panicking with its message
const n = Int.parse(text).value()   # (b): a prelude method on Result
const n = assertOk(Int.parse(text)) # today, test modules only
```

- (a) `!` unwraps a `Result` as it does an optional, warned the same way. No new name, and `?`
  already works on both.
- (b) A prelude method on `Result` (Rust's `unwrap`, Swift's `get()`), with `assertOk` kept or
  folded into it.
- (c) Keep it as it is: `assertOk` for tests, hand-rolled code elsewhere.

Recommended: (a). It is the peer languages' common choice for one operator meaning "the value or a
panic", it removes all five copies, and `assertOk` goes.
