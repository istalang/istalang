---
name: ista
description: Write Ista, a typed, Python-shaped language for durable workflows and the apps around them (`.ista` files). Use when creating, changing, testing or reviewing Ista code.
---

# Ista

Statically typed and Python-shaped, for programs that wait for days. At every `await` in durable code, that of an `ista` function, the whole state is
saved, and after a crash the program carries on from there.

Your habits from Python, TypeScript, Kotlin and Rust compile less often than you expect: use only forms shown here,
in the references, or in the code around you. After each change run `ista check`, `ista fmt` and `ista test`.

## The language in examples

A file holds declarations only: imports, types, functions, `extern`s, `const`s and `ista const`s. Nothing runs at the
top level. A plain `const` is a compile-time value; `ista const` is made once per context at first read. Top-level
names export unless `_`-prefixed; tests import them by name.

```ista
from '/std/time' import * as time, Duration    # path first. A file beside this one: './parcels', never '/parcels' or '.ista'
from '/std/json' import (                       # from the package's root: '/pkg/shop/parcels'
  Decodable, Encodable
)

const _limit = 3                              # `_`: private to this module; the value is known at compile time

struct Parcel:                                # fields one per line, or { a: Int, b: Int }
  id: String
  boxes: Array<Box> = []                      # a default
  note: String? = none                        # T? is T | None: no Some(…), no null
struct Box { label: String, count: Int = 1, grams: Int }

enum Journey:                                 # variants, with fields or without
  Waiting
  Sent(on: String)
  Returned(by: String, reason: String)

fn weight(parcel: Parcel) -> Int:             # parameters are typed; a result can be inferred
  parcel.boxes.reduce(0) fn(sum, box): sum + box.count * box.grams     # the last expression is the result

fn describe(journey: Journey) -> String:
  match journey:                              # a value, so is `if`; every case is covered, or `case _:`
    case Waiting: "waiting"
    case Sent(on): `sent on ${on}`            # a backtick template; variants are bare in patterns
    case Returned(_, reason) if reason != "": `returned: ${reason}`
    case Returned(...): "returned"            # `...` ignores the other fields

fn pack(parcel: &Parcel, esc box: Box):       # `&`: changes the caller's variable; the call writes pack(&mine, box)
  parcel.boxes.push(box)                      # `esc`: the function keeps the argument after the call
```

```ista statements
const user = User{name: "Ada"}                # a struct is built with { }, never ( )
const older = User{...user, age: 37}          # a changed copy; user stays as it was
const name = "Bo"
const other = User{name, age: 20}             # `name` is short for `name: name`
let ages = ["ada": 37]                        # Map; empty is [:]. `let` can change, `const` can't, inside either
ages["bo"] = 20                               # ages["x"] panics when absent; ages.get("x") gives Int?
let xs = [3, 1, 2]                            # Array
xs.push(5)
xs.sort(fn(a, b): b - a)                      # in place, gives nothing, so: `let ys = xs.filter(…)`, then `ys.sort(…)`
const adults = [for x in xs if x > 2: x * 10] # a comprehension starts with `for`, its value after `:`
const names = [user, other].map(fn u: u.name) # `fn u: …`, `fn(a, b): …`, or `.map { it.name }`; no `=>`
const label = if xs.length() > 2: "many" else: "few"
for i in 0..xs.length(): log(`${i}: ${xs[i]}`)   # 0..3 leaves out 3, 0..=3 has it; there is no enumerate
const email = user.email ?? "none"            # also user.email?.trim(); conditions are Bool: write x != none, s != ""
const domain = match user.email:              # an optional: `none` first, then a name for the value; there is no Some
  case None: ""
  case known: known.split("@")[1]
if user.email is String as known: log(known)  # test and bind
const half = div(7, 2)                        # Int division; 7 / 2 is a Float. Rounded up: div(n + size - 1, size)
```

**Line breaks separate items.** In a broken list, call or struct each item takes a line of its own, without commas.
On one line, `,` separates items and `;` statements. After `=`, `return` or a field's `:`, a type name and `:` open an
indented struct; a nested one opens on its field's line. Indent with spaces only. Every header ends with `:`—`fn f() {`
and `if x {` are errors; a one-line body is one statement; a `name:` label only precedes a loop.

```ista
struct Retry { times: Int, wait: Bool = true }
struct Service { name: String, retry: Retry, backup: Retry?, ports: Array<Int>, env: Map<String, String> }

const api = Service:
  name: "api"
  retry:
    times: 3
  backup: Retry:                              # never `backup:` with `Retry:` on the line below
    times: 5
    wait: false
  ports: [80, 443]
  env: ["LEVEL": "debug"]
```

**Errors are values.** `?` returns the `Err` from this function; `panic` is for bugs and freezes the program.

```ista
fn parsed(text: String) -> Result<Int, String>:       # Result<T> alone means Result<T, Error>
  const n = match Int.parse(text):
    case Ok(n): n
    case Err(e): return Err(e.message)
  if n < 0: return Err("negative")
  Ok(n)                                               # never a bare n

fn doubled(text: String) -> Result<Int, String>: Ok(parsed(text)? * 2)
```

`_ = e` acknowledges a `Result` with no disposable at any depth; a future or disposable must be `await`ed, stored,
returned or `drop`ped.

**Generics and traits.** A type meets a trait by having its functions. There is no `impl`, no class.

```ista
trait Named { fn name(self: Self) -> String }

struct Dog { tag: String }
fn name(self: Dog) -> String: self.tag                # a method: a function whose first parameter is `self`

fn listed<T: Named>(items: Array<T>) -> String: items.map(fn item: item.name()).join(", ")

struct Stack<T> { _items: Array<T> = [] }
fn Stack.of<T>(items: Array<T>) -> Stack<T>: Stack{_items: items}   # static: Stack.of([1])
fn push<T>(self: &Stack<T>, esc item: T): self._items.push(item)        # `esc`: the function keeps it
fn op_add<T>(left: Stack<T>, right: Stack<T>) -> Stack<T>:              # `a + b`; also op_index `s[k]`, op_compare `<`; op_equal: types.md
  Stack{_items: [...left._items, ...right._items]}
fn iterate<T>(self: Stack<T>): self._items.iterate()                    # `for x in stack`
fn includes<T>(self: Stack<T>, item: T) -> Bool: item in self._items    # `item in stack`
```

**Values are copied; handles are not.** Structs, arrays, maps and tuples copy on assignment, passing, returning and
sending; a change leaves the original. Handles—`shared struct`/`new`, `Shared`, `Slot`, `Inbox`, `Future`, `WeakRef`,
`Instance`—copy as handles: every copy sees one cell, `==` is identity, and a `const` handle can still be written
through (`u->n += 1`). Keeping one value twice where one is then changed wants `clone(x)` at the second holder.

## Durable code

```ista
from '/std/inbox' import Inbox
from '/std/runtime' import * as runtime
from '/std/time' import * as time

enum Plan { Basic, Team(seats: Int) }

extern fn sendEmail(to: String, text: String)                    # the host's: the only way to the outside
extern live async fn openAccount(user: String, seats: Int) -> Result<String>     # answers in seconds or minutes

ista const _choices = Inbox.create<Plan>()                       # one in each running workflow
ista fn choosePlan(plan: Plan): _choices.send(plan)              # the host calls it, whenever the user has chosen

const _tips = ["Invite a colleague.", "Try the calendar."]

ista async fn trial(user: String) -> String:                     # `ista async fn`, never a plain `async fn`
  const end = time.delay(30d)                                    # runs from here; durations: 30s 15m 2h 5d
  let next = time.delay(7d)
  let sent = 0
  while true:
    await select:                                                # the first ready case wins
      case _choices.receive() as plan:
        return match plan:
          case Basic: "basic"
          case Team(seats): match await _opened(user, seats):
            case Ok(account): `team ${account}`
            case Err(error): `failed: ${error.message}`
      case next:
        if sent < _tips.length(): sendEmail(user, _tips[sent])
        sent += 1
        next = time.delay(7d)                                    # a timer fires once: make the next one
      case end: return "left"

ista async fn _opened(user: String, seats: Int) -> Result<String>:
  await runtime.delegate openAccount(user, seats)                # how ista code calls a `live` function: as a job

ista async fn both(a: String, b: String) -> Array<Result<String>>:
  const first = _opened(a, 1)                                    # called without `await`, it runs alongside
  const second = _opened(b, 1)
  _ = spawn trial("later")                                       # a program of its own, outliving this one
  [await first, await second]
```

- **What waits is held by a variable.** Made before a loop, a timer or call survives each round. A question that must go away
  when something else wins is made in the `case` itself, `case ask(…) as answer:`, never in a variable before the `select`.
  A block end releases what only it holds; cleanup registered with `onExit`, a `try` handler or `dispose` still runs.
- **A person or outside event is waited for on an inbox, not a job:** a host may cut a job off and rerun it, and timers
  may not fire meanwhile.
- Between two `await`s everything is saved together or, after a crash, runs again: an `extern` may be called twice.
- `select` gives a value, as `match` does: `const reply = await select:`. Cases evaluate top to bottom and may `await`;
  losers release before the winner body runs, a lost receive consumes nothing, and a future made in a case dies with it.
- `spawn` copies its captures into a new instance, so they must be sendable (no handle, future or captured `let`);
  `await inst.result()` gives `Result<R>`. `runtime.delegate` queues a job after the commit, may rerun it, and its
  result crosses as JSON (`Encodable & Decodable`): make the host effect idempotent by a key.
- There is no `sleep`: `await time.delay(1h)`. For a limit or race: `select`, or `timeout`, `race`, `all`, `retry` of `/std/futures`.
- `try { work } catch fn(e): cleanup()` handles a `Result`, `none` or `Cancelled`; the handler is sync. `onExit { … }` runs
  on normal exit or disposal, not after a panic. `holder()` keeps calls a loop starts until the block ends; `drop x`
  releases early.

## Apps: a process and its views

One durable function per thing that happens: it shows people views, waits for what they answer, decides, and shows the
outcome. `show`, `text`, `input`, `button` and `column` below stand for the libraries your project has.

```ista
from '/std/reactives' import computed, state      # always from here, whatever UI library is used

struct Article { title: String, body: String }
enum Stage { Waiting, Published(note: String), Declined(note: String), Withdrawn }
enum Reply { Publish(note: String), Decline(note: String), Withdraw, Close }   # what buttons send
struct Progress { article: Article, stage: Stage }

ista async fn publish(writer: String, editor: String, article: Article) -> Stage:
  const mine = show(writer, _progress, Progress{article, stage: Stage.Waiting})   # held: shown until this ends
  const reply = await select:
    case show(editor, _review, article).next() as reply: reply  # made in the case: gone once the writer withdraws
    case mine.next() as reply: reply
  const stage = match reply:
    case Publish(note): Stage.Published(note)
    case Decline(note): Stage.Declined(note)
    case _: Stage.Withdrawn
  mine.update(Progress{article, stage})
  _ = await mine.next()
  stage

fn _review(article: Article):                     # a view: its types and context are inferred
  const note = state("")                          # made once, here, never in an `if` or a `computed`
  column {[                                       # `{[ … ]}`: with `{ … }` alone, only the last line would be shown
    text(article.title)
    input("Note", note)                           # the state itself, so the input can change it
    text(computed { `${note().length()} letters` })     # reading is calling: note(), only in a computed or a handler
    computed { if note() == "": text("Say why.") else: text("") }
    button("Decline", computed { Reply.Decline(note()) })  # sends what it holds when pressed
    button("Publish", computed { Reply.Publish(note()) })
  ]}

fn _progress(p: Progress):
  column {[
    match p.stage:                                # `match`, `if` and `for` are items too
      case Waiting: text("With the editor")
      case Published(note) | Declined(note): [text("Decided"), text(note)]
      case Withdrawn: text("Withdrawn")
    if p.stage == Stage.Waiting: button("Withdraw", Reply.Withdraw)
    else: button("Close", Reply.Close)
    [for word in p.article.title.split(" "): text(word)]
  ]}
```

- **Checks belong to the process,** never to a view: who may act, what is still allowed, what a table holds.
- A view gets its data as one argument, a struct of plain data. A new one arrives by `update`, and states keep their values.
- Creating states and computeds runs in `ReactiveSetup`, reading them in `ReactiveRunner`. Call `state(...)`
  unconditionally and in order, never in an `if`, loop or `computed`; reading `note()` in a setup is an error.
- Where a library takes one component, a `computed` gives one component, never a list: `computed { column {[ … ]} }`, not
  `column { computed { [ … ] } }`.
- One field of a struct state goes to an input as `form.field("email")`; `form().email` reads it.
- What decides a button's answer when pressed goes in a `computed`; a fixed answer needs none.
- Where a library wants `fn(P)` and there is nothing to give, `P` is `Unit`: `fn _form(_: Unit)`, given `()`.

## Forms you will meet

```ista
from '/std/json' import Decodable, Encodable
from '/std/reactives' import computed, Computed, ReactiveSetup, state, State
from '/std/time' import * as time, Duration                    # `time.now()`

struct Settings { remindAfter: Duration, limit: Int }
extern settings: Settings                                       # a value the host gives

enum Filter<T> { First(count: Int), Only(value: T) }
enum Color { Red, Green }

fn report<T, P: Encodable & Decodable>(rows: Filter<T>, heading: P, every: Duration? = none): ()

fn weekly():
  report(Filter.Only(Color.Red), struct{title: "Red ones"}, every: 7d)     # a named argument; `struct{…}` is unnamed data
  report(Filter.First<Color>(3), struct{title: "Top"})                     # a type argument nothing else gives

fn boxed<E: Inert = Never>(title: String, child: E?) -> Unit: ()          # a type parameter's condition, and its default

struct Counter { count: State<Int>, label: Computed<String> }
fn counter(start: Int) using ReactiveSetup -> Counter:          # needs a caller that provides the setup
  const count = state(start)
  Counter{count, label: computed { `${count()} so far` }}

ista async fn each(ids: Array<String>, load: ista async fn(String) -> Int) -> Int:   # a function type
  ista async fn loaded(id: String) -> Int: (await load(id)) + 1                      # a local function
  let sum = 0
  for id in ids: sum += await loaded(id)
  sum

struct Page { title: String, open: sendable ista async fn(String) -> Unit }
struct Site<P: { [_]: Page }> { title: String, pages: P }       # one field per item, each meeting Page
```

- **A library you are given:** read its declarations and import exactly the names it exports. A function-typed last
  parameter is written after the call: `card("Title") { … }`. `Reactive<T>` takes a plain `T`, state or `computed`;
  `Editable<T>` a state or `field`. `P: { [_]: Entry }` needs every field to meet `Entry` (a `Screen<String>` fails
  `{ [_]: Screen<Plan> }`). `/std/log` has `info`, `warn`, `debug`, `error`, not `log`.
- **`T has no method 'f'`** often means `f` isn't imported. A method declared in its type's own module comes with the type; one from
  another module is imported by its name, beside the namespace: `from './names' import * as names, shortened`, then `user.name.shortened()`.
- `inert fn(…)` captures only inert values (inert handles allowed, nothing disposable); `sendable fn(…)` may move to
  another instance, never the host or JSON, and captures no `let`.
- `package.ista` mounts a dependency by `links:`, `"/lib/forms": Source.Path(dir: "../forms")`; import it from `/lib/forms/…`.
- `@Waypoint{"approval"}` on the line above an `await` names that wait for tests and operators.

## Tests

A file `<name>.test.ista`; only there may you import `/std/testing`. `idle`, `reaches`, `waitingAt`, `state`,
`expectPanic`, `FakeQueue`, `handle` are functions there, imported by name—not methods on `Instance`; `result()` is
prelude. Import `assert` too: `assertEq` needs `Encodable`.

```ista title="invite.test.ista"
from '/std/testing' import assertEq, expectPanic, FakeClock, idle, mock, Suite, Test, test, withClock

@Suite{"inviting"}
ista fn invitingSuite() -> Array<Test>: [
  test("who says yes is coming", saysYes)
  test("who stays silent for three days is silent", withClock, staysSilent)
  test("a panic is caught", catchesBug)
]

fn broken() -> Int: panic("broken")

ista async fn saysYes():
  const sent = mock(deliver, fn(person, text): ())           # held by a variable; `mock` is must-use
  const outcome = invite("ada")                              # called without `await`, it runs alongside
  answer(true)                                               # as the host would: it fills the inbox that invite waits on
  assertEq(await outcome, "coming")
  assertEq(sent.calls(), [("ada", "Will you come?")])

ista async fn staysSilent(clock: FakeClock):
  const sent = mock(deliver, fn(person, text): ())
  const run = spawn invite("bob")                            # a workflow of its own, with an inbox of its own
  await run.idle()                                           # let it reach its wait before the clock moves
  clock.advance(3d)
  assertEq(await run.result(), Ok("silent"))

ista async fn catchesBug():
  assertEq(await expectPanic(broken), "broken")
```

Tests have no host: replace each `extern`, and the `ista` function around a `live` one, not the `live` one. Start the
work, `await run.idle()` (or `await runtime.commit()`), advance `withClock`'s clock, await the result; never
`new FakeClock`. A `runtime.delegate` job never completes in a test: mock the `ista` wrapper. A host queue is faked
with `FakeQueue<Queue<T>, T>{make: handle}`; mocks apply to spawned instances; `spawnCrashingEveryAwait(fn(): …)` runs
every step twice.

## What you would wrongly assume

| You would write | Ista |
| --- | --- |
| `!a`, `a && b`, `a \|\| b`, `null`, `Some(x)` | `not a`, `a and b`, `a or b`, `none`, `x` |
| `case Some(x)`, `match s:` on a String without `case _:` | `case x:`, and `case _:` last |
| `{a: 1}` for data | `struct{a: 1}`; bare `{ … }` is a block of code, `["a": 1]` a Map |
| `Waiting` as a value | `Journey.Waiting`, `Journey.Sent("today")`; bare only in a `case`, or where the type is expected |
| `x: Int \| None` tested by truth | `if x != none`, `x ?? 0`, `match x:` with `case None:` first, then `case value:` |
| changing a parameter | it is constant: `let mine = clone(xs)`, or take `&Array<Int>` and pass `&xs` |
| `for i, x in enumerate(xs)` | `for i in 0..xs.length()` and `xs[i]`; `for (key, value) in map` |
| `[*xs, 1]`, `a if c else b`, `x => x`, `() => x` | `[...xs, 1]`, `if c: a else: b`, `fn x: x`, `fn(): x` |
| `if c: a` as an item or a value | it needs its `else`: `if c: a else: none` |
| `Filter<Color>.First(3)` | `Filter.First<Color>(3)`, and only where nothing else says which type |
| importing `Slot`, `spawn`, `clone`, `Map` | the prelude has them, with `Result`, `Error`, `panic`, `holder`, `onExit`: no import |
| `if a: b; c` | a block on one line is `if a: { b; c }`; otherwise break the line and indent |
| a line starting with `or`, `+`, `.` | only inside ( ) or [ ] |
| `str(n)`, `int(s)` | `String(n)` or a template, `Int.parse(s)` which gives a Result |
| `a // b`, `math.max(a, b)` | `div(a, b)`, `max(a, b)`; also `min`, `abs`, `mod` without an import |

- **Array:** `length() push pop at includes indexOf map filter flatMap find some every reduce sort reverse unique flat join`,
  `xs[1..3]`. `push`, `pop`, `sort` and `reverse` change it in place. `sort(fn(a, b): Int)` keeps equal items in order.
- **Map:** `size() get has keys values entries delete`, `Map.groupBy(items, fn x: x.key)`.
- **String:** `length() trim toLowerCase toUpperCase includes startsWith endsWith indexOf split replace replaceAll slice
  padStart repeat`. Compare with `<`. JSON: `import * as json`, then `json.parse<T>(text)` gives a `Result<T>`, `json.stringify(v)`;
  structs and enums need nothing more, and a missing `T?` field reads as `none`.

## Read next, when you need it

In the npm package: `node_modules/ista/skills/ista/references/`.

- `references/apps.md`: context parameters, reactive state in depth, roles, tables, writing a component.
- `references/durability.md`: what is saved when, retries, inboxes and slots, cleanup, `live` code, hosts.
- `references/types.md`: traits, shapes, `keyof`, mapped types, unions, `esc`, `mut` and `clone`.
- `references/testing.md`: mocks, clocks, crashes, waypoints. `references/std.md`: the std's functions, to search.
- `references/packages.md`: `package.ista`, dependencies, the CLI.
