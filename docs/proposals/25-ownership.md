---
description: proposal 25 of docs/proposals — explicit copies over unique ownership, replacing copy-on-write: borrowed and owned (`let`) parameters, moves at last use, `clone` as the only deep copy, `Copyable` bounded by type, scoped calls, borrowing consts, branches and written projections (`-> borrow T`), indexed loops, exclusivity over bindings, non-escaping functions as a `Send` class, by-reference captures while scoped and capture cells when escaping, written `closed` declarations for in-place access to handles, cells and transients, consuming `for let`; read before changing value semantics, parameters, closures' captures, references, transients or how values are copied
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [proposal, language, values, ownership, borrowing, copy]
---

# Proposal: ownership and explicit copies

**Motivation.**
- Values have value semantics (§7.2). Today they are copied implicitly on assignment, passing,
  returning and sending, and the runtime avoids the cost by sharing: a write copies a node only
  where something else holds it (`docs/arch/definition.md`, Places). Whether a write copies
  depends on what else holds the value at run time, so a reader can't tell what a line costs.
- The compiler already reasons this way internally: parameters are borrowed, a last use is a
  move, and lowering *holds* every read it can't prove stable (`definition.md`, Places). This
  proposal makes those rules the language's: an implicit copy becomes a compile error, the source
  writes `clone`, and each read lowering holds today gets a static rule (rule 11).

**The result: a write to a mutable value never copies, and every deep copy is written in the
source,** with one documented exception: generic `Iterable` code consuming a user `Sequence`
copies each element in the std's derived `iterate` (rule 5). A variable owns its value uniquely, so nothing else can see a write, and no runtime
check is needed. State shared on purpose is reached through a **shared reach**: a handle
(`Shared<T>`), a capture cell the compiler makes for a variable an escaping closure writes
(rule 8), or a transient (rule 10). Whatever a caller's checking depends on is written in the
callee's signature; bodies are only checked against it.

The model is Hylo's *mutable value semantics* (Racordon et al., 2022), with Swift's static
exclusivity. Section numbers refer to `docs/spec/`.

## Example

```ista
fn total(xs: Array<Int>) -> Int:          # borrowed: read-only, nothing copied
  xs.reduce(0, fn(a, x): a + x)

closed extern fn push<T>(self: &Array<T>, let x: T)   # owned: the caller hands x over

fn build(seed: Array<Int>) -> Array<Int>:
  let xs = clone(seed)                    # borrowed into mutable: the one copy, written
  xs.push(xs.length())                    # in place, always
  const ys = xs                           # borrows xs: neither may change while ys is used
  const sum = total(ys)
  let rows: Array<Array<Int>> = []
  rows.push(xs)                           # error: xs is used later (next line); write clone(xs)
  rows.push(clone(xs))
  xs                                      # last use: moved out

closed fn row(self: Grid, i: Int) -> borrow Array<Int>: self.cells[i]   # a written projection

fn sum(xs: Array<Int>) -> Int:
  let acc = 0
  xs.forEach(fn x: acc += x)              # non-escaping: writes acc by reference
  acc

fn makeCounter() -> fn() -> Int:
  let count = 0
  fn(): { count += 1; count }             # escaping and written: count is a capture cell
```

## Rules

### 1. Copyable types

A type is `Copyable` when a copy costs a bound its type sets, never the value, and nothing can
change what it copied. It is derived, never declared, as `Sendable` is:

- **A bit copy:** `Bool`, `Float`, `Unit`, enums without payloads, literal types, and the like.
- **A counted pointer to something immutable:** `Int` (arbitrary precision), `String`, extern value
  structs (§17.2, immutable payloads), handles (§7.2) and capture cells (rule 8), functions, and the
  std's `Frozen<T>`.
- **Structs, tuples, unions, enums and packs whose parts are all `Copyable`,** derived as the least
  fixed point: **a type whose cycle runs only through non-copyable parts is never `Copyable`**
  (`struct Node { value: Int, next: Node? }` is cloned explicitly), since a shallow copy would share
  its mutable children; a cycle through `Frozen` or a handle is cut, since sharing there is immutable
  or deliberate. A shape entry type
  (`S["k"]`) is its entry's type. `Sendable` keeps its own reading of cycles (§7.4).
- **`any(Trait)`** (§8.3) is `Copyable` when its trait requires `Copyable`.

Not `Copyable`: `Array`, `Map` and other collections, recursive types, and what holds them. A type
parameter is copyable only when constrained `T: Copyable`. Deriving it makes adding a collection
field to a public struct a breaking change for callers that copy it, as `Sendable` does; that is
accepted.

A copyable value is copied eagerly at owned positions (rule 2) and at a call's binding (rule 6), and
borrowed like any value elsewhere; the rules below about moves and borrows don't apply to it,
except rule 8's captures.

**`Frozen<T>`** is a counted, immutable value, not a handle: `==` compares what it holds, it is `Sendable` and `Inert` when `T` is, a snapshot
or a message keeps it by identity as every counted `Copyable` value (rule 7), so a shared DAG stays
shared, and `clone(f)` shares it. Every walk over values preserves that sharing at `Frozen` nodes,
the only owned values that share: `==` compares a pair of `Frozen` nodes once, and map keys' hashing
caches a `Frozen` node's hash in the existing hash memo (`foundation/language/values/`), so a frozen
DAG costs its node count, not its path count, and a plain tree pays nothing. The pair memo assumes
nothing of a node equal to itself, so `NaN` inside stays unequal. Identity-keyed derived data (a
cached hash, written JSON) is kept only for values nothing writes: `Frozen` nodes, map keys and
constants; `&xs[i]` writes a deep part without passing through its ancestors, so a writable value
caches nothing about its parts. A map's own table is not such data: the map's natives keep it as
they change the map, and its keys can't be written in place. `freeze(let x: T)` makes one; `f.value` borrows its contents anywhere, since
nothing can change them, and `clone(f.value)` gives an owned copy. It shares one config among many
closures without a copy each, and makes recursion cheap to copy: `struct Node { value: Int, next:
Frozen<Node>? }` is `Copyable`.

### 2. Ownership and moves

- Every variable, field and element owns its value, and nothing else holds it. Only `Copyable`
  values (`Frozen` among them, and a `let` frozen at an escaping capture, rule 8) and shared reaches
  are shared.
- **One principle:** a value expression's result is owned: a temporary. A *place* read where an
  owned value is needed moves at its variable's last use, and otherwise is a compile error: "`x` is
  used later (line 12); write `clone(x)`", pointing at the later use. Owned positions are a `let`'s
  initializer or assignment, an owned parameter (rule 3), an argument of an unscoped call (rule 4),
  a literal's field or element, a comprehension's element, a `return` or a body's last expression,
  a send, a store through a field, element or handle, and a capture by an escaping closure
  (rule 8).
- **Branches** of an `if`, `match`, `??` or `?:` in a borrowing position borrow, whatever each branch
  is: `const a = if c: xs else: ys`, `max(a, b)`, `table.get("users") ?? []`. In an owned position,
  they are owned. §10.4's `?` and `??` need no rule of their own.
- **One lifetime principle for temporaries:** a temporary that a borrow may come from lives as a
  hidden local until the borrow's last use, as Rust extends a temporary bound to a reference. So
  `[]` above, `makeGrid().row(0)` and `max(loadScores(), xs)` are borrows that stay valid, with no
  rule of their own.
- **Last use** is decided by control flow, back edges included: a use inside a loop is not a last
  use if the loop may reach it again, and the error names the loop ("moved in an earlier
  iteration"), with a quick fix that declares the variable inside the loop. A borrow of it (rule 5)
  is a use while it is used, and calling a closure that captures it is a use. Assigning to it (`x = []`) ends its old
  value, so `rows.push(x); x = []` moves too.
- **`clone(x)`** is the only deep copy: built in, type-directed by the runtime's value walk, the same
  one `==` and map keys use (`foundation/language/values/`), so there is one traversal. It borrows
  `x` and returns an owned value. A non-copyable part is copied; a `Copyable` leaf, a handle, a
  capture cell, a function and a `Frozen` are shared, a handle and a disposable adding a holder
  (§16). `clone` of a copyable value is allowed, so generic code can write it.
- **Spread and slicing are written copies:** `[...xs]` and `xs[a..b]` copy the elements they take,
  as their syntax says.
- **Bindings of a place never move by themselves.** `const a = place`, a pattern on a place and
  `for x in place` borrow; a move happens only where an owned position consumes the binding at its
  source's last use (`const items = order.items; out.push(items)` moves at the `push`), so a
  distant read can never move a disposal. When a part moves, the rest stays held by its variable and
  is released when its block ends, as today. A part of a variable that lives on is never moved out; `replace(&place, value) -> T` swaps one out (Rust's
  `mem::replace`). A projection's result carries its sources' reach, so `h->grid.row(0)` is a borrow
  of a shared reach (rule 9).
- **Constants** (a module `const`, an `ista const`) are places that never move: an owned position
  needs `clone`, and a projection may return a path of one, since it outlives every borrow.
- **Disposal follows the owner.** A move hands the value's disposables to the new owner, which
  releases them at its block's end (§16): moving into a `let` parameter disposes at the callee's
  end, where the caller's copy used to wait for the caller's.
- **Temporaries are at their last use,** so pattern bindings of a call's result or a `match`
  subject own their parts by a move, which agrees with §16 releasing header temporaries before the
  body.
- A variable that may have been moved, on any path, can't be used until assigned again: a compile
  error, decided by the checker's data flow, as definite assignment is.

### 3. Parameters and results

| Written | Mode | The body may | The caller passes |
|---|---|---|---|
| `x: T` | borrowed | read | any value; nothing is copied |
| `let x: T` | owned | read, change, move | a value at its last use, a temporary, or `clone(...)` |
| `x: &T` | reference (§7.3) | read, change the caller's place | `&place` |
| `-> borrow T` | projection result | return a place path of a borrowed parameter | holds a borrow of that argument |

- **Function types record the modes,** as `Fn`'s `Args` already records `&T` (§6.4): an item is
  `T`, `let T` or `&T`, and the result is `R` or `borrow R`; whether a function may escape is its
  `Send` class (rule 8). For a `Copyable` type, `let T` and `borrow T` are normalized to `T` when the
  `Fn` is built. Fitting allows the sound directions: a function borrowing `T` fits where one taking
  `let T` is expected (it borrows what it is handed, and the caller's wrapper releases it); one
  returning `R` fits where one returning `borrow R` is expected; not the reverses.
- **A projection's branches** follow the rules already there: a branch in a borrowing position
  borrows (rule 2), and a `Copyable` value is copied, never borrowed (rule 1), so a branch may give a
  place path or any `Copyable` value, and a borrowed `T` converts into a union as an owned one does
  (§4.2). `-> borrow V?` needs no rule of its own: `if i == -1: none else: self.valueAt(i)`.
- A borrowed parameter reaches an owned position only through `clone`, or as a projection's result.
- **Destructured and receiver parameters:** `fn f(let Point{x, y})` owns the parts; a method taking
  `let self` consumes its receiver, and the error for a later use quotes the method's head.
- **Overloading** (§6.3): modes other than `&` don't tell overloads apart, since a call shows no
  marker for them.
- **Witnesses** match a requirement's modes and result, with the same fitting (§8.2).
  `Indexable.op_index` returns `borrow V`, and `IndexAssignable.op_setIndex` takes `let value: V`.
  Lookups project: `get`, `at`, `first`, `last` and `find` return `borrow V?`, so
  `table.get("users") ?? []` copies nothing.
- **Externs:** a host extern (§17) takes no `let` parameter, since the host gets copies anyway
  (§17.4). A std native declares `let` where it stores (`push`'s `x`, `op_setIndex`'s `value`, a
  map's new key and value), and `borrow` where it projects (`op_index`, `keyAt`, `valueAt`).

### 4. Scoped calls

A **scoped call** is a sync call, or an async call that is the direct operand of `await`
(`await f(x)`). Its extent ends before anything after it runs, so whatever it borrows is given back
first.

- Borrowed arguments, `&` arguments and non-escaping closures go only to scoped calls.
- **Every other async call is unscoped:** `const later = f(x)`, a `select` case, a future passed to a
  combinator (`await both(f(&s), g(&s))` is an error). An unscoped call owns its arguments: each is
  an owned position (rule 2), and a function argument must be `escaping` (rule 8).
- **Across an `await`:** a scoped async call may borrow a local or a part of one, since other
  executions never reach a frame's locals (rule 12). An async callee takes `&` only of a whole local
  variable, as §7.3 has it, never `&xs[i]` or `&h->v`; that variable is kept by identity in a
  snapshot (rule 7).
- **A non-escaping async function value** may be called only in a scoped call: calling it returns a
  future, which would outlive its by-reference captures. So the std's `lifetimes.start` and `hold`'s
  operator take `escaping` jobs.
- This lets `await retry { attempts += 1 }` write `attempts` by reference: `retry` is a scoped call.

### 5. Borrowing consts, patterns, projections and loops

- **`const a = place`** (a variable, or a field or element path of one) borrows the place when the
  value isn't copyable: a const of a place is a name for it, like a parameter. Pattern bindings on a
  place (§11.3) borrow the same way. Either moves only where an owned position consumes it (rule 2).
- **Projections** are written: `fn row(self: Grid, i: Int) -> borrow Array<Int>: self.cells[i]`.
  The body is checked to return a place path of a borrowed parameter, or a projection of one. The
  caller holds a borrow of every borrowed argument the result may come from (both, for `max(a,
  b)`); an owned position needs their last use or `clone`. `op_index` and getters (proposal 13)
  return `borrow`; built-in indexing is the same rule, not a special case.
- **Loops.** Two std traits say how a type is walked without a cursor, with requirement names
  of their own, since conformance is structural (§8.2) and a borrowed name would opt types in by
  accident: `Sequence<T>` requires `length()` and `elementAt(self, i: Int) -> borrow T`, and
  `Entries<K, V>` requires `size()`, `keyAt(self, i: Int) -> borrow K` and
  `valueAt(self, i: Int) -> borrow V`, so no layout is dictated. `for x in place` over a `Sequence`
  runs over `elementAt`, and `for key, value in place` over `Entries` (§8.4's form) over `keyAt`
  and `valueAt`. A type meeting one gets its `iterate` (§8.4) from the std, derived from it, so the
  two can't disagree, and declaring its own is an error. `Array` meets `Sequence`, its `elementAt`
  the same native as `op_index`, and `Map` meets `Entries`; `String`, which has no `elementAt`, keeps
  its cursor. Over a `Copyable` place (`0..n`, a `String`) or a temporary, `for x in` runs the cursor
  directly; over a temporary, `for x in` borrows it, its life extended to the loop's end (rule 2),
  and `for let x in` consumes it where the type allows. Any other `Iterable` runs its cursor, which owns what it runs over, so a loop over it is
  written `for let x in place` (or over `clone(place)`), and `for x in` it is an error whose quick fix
  writes `let`; generic code bounded by `I: Iterable<T>` does the same, and bounds by `Sequence<T>`
  to borrow. A comprehension iterates the same way.
- **Syntax picks borrow or move in loops.** `for x in place` always borrows. `for let x in place`
  consumes: it iterates the type's `iterate`, which takes `let self`, so the place must be at its
  last use or the error asks for `clone`. It is allowed where that `iterate` hands elements out by
  moving them: `Array`, `Map`, and a user type that isn't a `Sequence` and declares its own
  `iterate(let self)`; over a user `Sequence` it is an error ("borrow with `for x in`, and `clone`
  what you keep"), since the derived `iterate`, which generic code uses, clones each element, as
  §8.4 says where generic authors read it: `for let row in rows: out.push(row)` and
  `for let r in rows: if keep(r): out.push(r)` copy nothing. Elements a `break` leaves untaken go
  with the consumed collection, released when the loop ends. A one-name loop over `Entries` has no
  borrowing form, since no borrowed `(K, V)` tuple exists: `for e in m` is an error whose quick fix
  writes `for key, value in m`, or `for let e in m`, which yields owned tuples as `[...m]` and
  generic `Iterable<(K, V)>` code do. Forgetting `let` where a loop moves its variable gives the
  error "`row` is borrowed; write `for let`", never a silent copy.
- **While a borrow is used, the place it borrows can't change or be moved.** Places are compared by
  path, as the IR's places are (a root and field, tuple and variant steps, `definition.md` Places),
  an element or a `->` step counting as its whole container: `const items = order.items;
  order.status = Shipped` is fine, and `order.items.push(x)` there isn't. This is decided within the
  function, by the same liveness that finds last uses; a borrow never outlives its function, so no
  lifetime is ever written.
- **A borrow of a shared reach** follows rule 9.
- A borrowing const in an owned position needs `clone`, as a borrowed parameter does. A `let`
  never borrows.

### 6. Exclusivity at a call

Exclusivity is judged over **bindings**, not over evaluation:

- **Arguments are evaluated and read in the order written** (§6.1). A `Copyable` argument is copied
  then, never bound.
- **One binding time:** a borrow is bound where it is written, of a local or a shared reach alike,
  so a later argument may not write it: `f(xs, grow())`, where `grow` writes `xs`, and
  `log(h->items, refill(h))`, where `refill` may write `h->items`, are errors naming the later
  argument, with a quick fix that binds it first (`const r = refill(h); log(h->items, r)`). Only a place passed by `&` is bound after every argument is evaluated, as in
  Rust's two-phase borrows, so `xs.push(xs.length())`, `m[k] = m[k] + 1`, `add(&count, count)` and
  `self->items.push(self->items.length())` are fine.
- **An argument still bound to a place while the callee runs** (a borrow, a `&`, or a non-escaping
  closure that reads or writes the place) must not overlap a `&`, nor a borrow overlap a closure that
  writes the place: `f(&x, &x)`, `f(&x, x)`, `f(&x, fn(): x[0])` and `f(x, fn(): x.push(1))` are
  compile errors for a non-copyable `x`. This removes §7.3's "one variable may be passed by `&`
  twice". Overlap is by place path (rule 5), so disjoint fields (`swap(&p.left, &p.right)`) don't
  conflict, while two elements of one container (`swap(&a[0], &a[1])`) do.
- **Through handles:** at most one place through `->` is bound per call when any is `&`, since two
  handles may be one. Two capture cells of different variables are never one. §7.3 already bans two
  `&` through shared structs.

### 7. Durable state and persistence

Sending and persisting take owned values (§14, §15). **One principle: a snapshot or a message
preserves sharing.** Whatever is reached twice is written once and restored shared: handles,
capture cells, transients, counted `Copyable` values `Frozen` included, and whatever a suspended
frame refers to in another frame (a local lent by `&`, a local a by-reference capture reads or
writes, as in `await retry { attempts += 1 }`, and a borrow of a local or a part of one held across
an `await`), encoded as a frame, a root and a path. This changes the snapshot format, versioned as
formats are (`definition/formats/`). The host boundary (§17) is not such a message: what crosses it
is copied as today, and sharing isn't preserved there.

### 8. Closures

- **Non-escaping is a `Send` class.** §6.4 already has one axis for how far a function value may
  travel: `sendable` within `inert` within plain, as sets in `Fn`'s `Send`. It gains one class,
  `Scoped`, above `Captures`: a closure capturing a local by reference, or capturing a `Scoped`
  function, is `Scoped`, by §6.4's union of its captures' classes.
  - **One positional default.** A function type that doesn't write its `Send`, in the sugar
    (`fn(T)`) or as `Fn<…>`, admits `Captures | Scoped` where it is a parameter's type, optionally
    `?`, an item of a function type's `Args` (so a parameter of a parameter), or a local `const`'s
    annotation, and `Captures` everywhere else (an `Array` of callbacks, a struct field, a result, an
    alias's body). `escaping` on a parameter (`fn on(handler: escaping fn(Event))`) is
    sugar for `Captures`, as in Swift. So the std's `map(f: Fn<(T,), U>)` admits a by-reference
    lambda, and an alias used as a parameter's type takes the parameter default unless it writes
    its `Send`.
  - **`Scoped` lives only in parameter positions.** Written `Scoped`, and a `Send` type parameter
    bounded to admit it (`fn twice<S: Captures | Scoped>(f: Fn<(), Unit, Never, S>)`), may appear
    only where the positional default admits it; anywhere else, a result, a field, a value's type,
    the `Send` is within `Captures`. So `fn id<S: Captures | Scoped>(f: Fn<…, S>) -> Fn<…, S>` is
    an error, and no written type carries a by-reference closure out of its frame.
  - **Value type arguments never hold `Scoped`.** A type parameter standing for a value's type
    excludes it, as Swift forbids a non-escaping closure as a generic argument, so `keep<T>(x: T)`,
    `clone`, and `T: Copyable` can't carry one out of its frame.
  - **Packs have a written `Send` bound.** A pack (§8.1) is within `Captures` by default, like any
    type argument, so a stored or returned pack value never holds a by-reference lambda. `mock`
    opts its pack in, so any named function can still be mocked (§18), and records calls only when
    `A` is within `Captures`, a type condition: `calls()` exists under it, so mocking `retry` or
    `forEach` works without recording. A pack that stands only for a function's arguments may opt in, `...A: Captures
    | Scoped`, as the std's `Setup` and `_joined` do; then a value whose type mentions it counts as
    `Scoped` wherever `Send` is checked (captured by an escaping closure, passed to an unscoped call,
    stored or returned), so `later<...A: Captures | Scoped>(f: escaping fn(...A), ...args: A)` can't
    capture `args` or spread them into an unscoped call.
  - So a `Scoped` value can only be called (an async one only in a scoped call, rule 4), or passed to
    another parameter that admits it; storing, returning, sending, cloning it, capturing it in an
    escaping closure, passing it to an unscoped call or as a type argument are the fitting errors
    `Send` already gives.
- **A lambda or local `fn` is non-escaping when its function only calls it or passes it
  non-escaping;** otherwise it escapes. This is decided within the enclosing function.
- **A non-escaping closure captures by reference,** reading and writing its function's variables in
  place for the call's extent, checked by rules 5 and 6: `xs.forEach(fn x: acc += x)` writes `acc`,
  which the function then returns or loops over freely. **Calling such a closure reads and writes
  what its body does,** so `const first = xs; const add = fn(): xs.push(1); add(); first.length()`
  is an error: `add()` writes `xs` while `first` borrows it.
- **An escaping closure owns what it reads:** each capture is an owned position (rule 2), so a
  borrowed parameter is the usual error, pointing at the capture; the fix is `const c = clone(x)`
  before the lambda, or `clone(x)` inside it.
- **After an escaping capture,** a `let` the function still uses is shared, never copied:
  - **only read after it:** the capture is an implicit `freeze` (rule 1): one representation, with
    `Frozen`'s `==`, snapshot and memo rules. Neither may write it, the closure's body is
    unrestricted, and an owned position after the capture (`rows.push(cfg)`) needs `clone`, as for a
    borrow;
  - **written after it, by the closure or by its function,** "after" decided by control flow, back
    edges included, so a loop writing the variable before a capture on a later iteration counts: it
    lives in a **capture cell**, an
    implicit `Shared<T>` read and written with plain syntax; an error the cell causes (rule 9)
    points at the write that made it one.

  Both hold for every `let`, copyable or not. `makeCounter`'s `count`,
  `_cursor`'s `position` and §16's cleanup flags (`_cancellable`'s `finished`, `hold onExit { if
  not shipped: … }`) work as today. A capture cell is a shared reach: closures holding it share
  it, so every function is `Copyable`; borrowing it follows rule 9, and that error names the closure
  that made it a cell; a snapshot keeps its identity, and closures compare by it (§6.4), as today.

### 9. Shared reaches and `closed` calls

Two handles may be one, and a capture cell or a transient is reached by code the function doesn't
see, so no static rule can see every alias. Borrows of a shared reach (through `->`, of a capture
cell, of a transient) are limited to what can't observe an alias:

- **A `closed` call may borrow and change a shared reach's value in place.** A function is closed
  when it dereferences no shared reach (no `->`, no capture cell, no transient), can't suspend,
  calls only closed functions, and releases no value whose `dispose` isn't closed (§9.1: the
  `dispose` a release runs is an implicit call). `closed` is a head word on declarations, like
  `inert` (§9), always written, as marks are, and checked against the body; async functions are
  never closed.
  - **A call is closed** when its callee's head says `closed` and each function argument is a
    lambda written there (judged as a region, below), a named `closed` function, or a function
    parameter of the enclosing closed function. A closed function's promise holds apart from calls
    to its function parameters and to its type parameters' witnesses, which are judged at the
    concrete instantiation (§8.1, §9.2), the caller getting the error, naming the witness:
    `closed fn findIndex<T>(self: Array<T>, f: fn(T) -> Bool)` is closed under `indexOf`'s
    `fn each: each == item`, and `h->items.sort()` is closed when `T`'s comparison is.
  - **A call through `any(Trait)`** (§8.3) has no instantiation to judge, so it is opaque, unless
    the requirement itself is declared `closed`, which every witness must then meet.
  - **A generic closed body that releases `T` values** (`closed fn reset<T>(self: &Array<T>): self =
    []`) runs `T`'s `dispose`, judged like a witness: at the instantiation, the caller getting the
    error when `T` may reach a disposable whose `dispose` isn't closed.
  - **A local `const` bound to a lambda, or a local `fn`,** counts as that lambda, judged as a region
    where it is called or passed, so naming a lambda is a pure refactor.
  - **Function values from anywhere else are opaque:** a callback read from a field, a `let`, a
    parameter of a function that isn't closed, or a wrapper's result
    (`h->items.forEach(logged(visit))`), isn't closed, and the call needs `clone`.
    Function types carry no closedness, so `Fn` gains no parameter and wrappers
    thread nothing new.

  So `h->items.push(x)`, `h->items.length()` and `h->items.includes(x)` work in place, and moving a
  std function between native and `.ista` changes no caller.
- **One judgment over regions of code.** A borrow of a shared reach is allowed while the code that
  runs during it is closed: a call's callee, a loop's body, or the statements between a binding and
  its last use. The std declares `log.debug`, `info`, `warn` and `error` `closed`, and so the host
  extern `write` they reach, a trusted claim on a host extern stated in §17 (and `assert` in tests),
  so adding a log line to such a region keeps it closed when what it logs is closed to format. `for x in h->items` borrows in place when its body would be
  a closed lambda (no
  `->`, cell or transient dereferenced, no `await`, only closed calls), exactly as
  `h->items.forEach(fn x: …)` does, so the std's `_deadlineAt` loop over `clock->deadlines` needs no
  `clone`; `const v = h->items` followed by closed code borrows too. When one call breaks a region
  (`log(x)` added inside that loop), the error names that call and offers `clone(h->items)`, or
  `closed` on it if it is local, as witness errors name the witness.
- **Mocks.** A replacement for a closed function may dereference shared reaches, so stateful fakes (`FakeClock.now`, recording fakes) stay possible. In test builds
  only, every borrow of a shared reach marks it lent until the borrow ends, and writing a lent reach
  panics, as does any access while it is lent by `&` or to a call that changes it in place; reads
  beside a read-only borrow don't. Programs keep no runtime exclusivity check (§18).
- **Anything else needs a written copy or swap:** passing `h->v` to a call that isn't closed
  (`clone(h->reads).some(...)`, `await http.post(url, clone(h->body))`), binding it, or looping
  over it, while code that isn't closed runs; an owned position (`return clone(h->value)`); or a
  method taking `&self` that isn't closed. The documented form keeps today's semantics, `let v = clone(h->v); v.f(); h->v = v`;
  `let v = replace(&h->v, empty)` avoids the copy where a cheap empty value exists, and code running
  meanwhile sees the empty one.
- **Releases are calls.** A release runs its `dispose` (§9.1), an implicit call. A native that
  replaces or removes values (`@Releases`: every native that replaces or removes elements, such as
  `op_setIndex`, `delete` and range splicing, a trusted std claim as
  `@Keeps` is) hands what it released back to its caller, which drops it right after the call. So the
  `dispose` never runs under the native's own borrow, and is the caller's implicit call: it counts in
  the caller's region only where the released values' type may reach a disposable whose `dispose`
  isn't closed. `h->sessions[id] = s` and `h->conn = c` both stay one line; inside a borrowing
  region, a release of such a value makes the region not closed, and the error names it. Releases
  keep today's timing, with no queue or borrow depth.
- **Panic safety.** A native that calls a user callback while it borrows a place (`sort` with a
  comparator) leaves the place valid at every callback, so a panic there, then termination's
  disposal (§12), meets a whole heap, never a torn one.

This replaces §7.3's copy-in and copy-out for shared structs' values.

### 10. Transients

A `transient let` (§7.1) of any type is a shared reach: every call nested in its outermost one
reaches it, so a borrow of it follows rule 9, and closures capture it as its cell, as §7.1 has it
today. `computed.ista`'s `_View?` and `_metCalls`'s `Shared<Array<A>?>` need nothing new.

### 11. Every held read has a rule

Lowering holds a read today when something may change it before its last use
(`definition.md`, Places). Each case now has a static rule instead:

| Lowering holds a read across | Rule |
|---|---|
| a write of its variable or a part of it | 5 |
| a `&` argument | 6 |
| a release | 2, 9 |
| a variable a closure captures | 6, 8, 9 |
| a `&` parameter's place | 6 |
| a shared reach's state | 5, 6, 9 |
| code that runs (other than a native given values) | 4, 6, 8, 9 |

### 12. What single-threading gives, and what it doesn't

An instance runs on one thread, now and in a native runtime, and other executions in it run only
at an `await` (§15). Rust's rules guard against two hazards, and this removes one of them:

| Hazard | Single-threaded |
|---|---|
| Data races: another thread writes during a read | gone |
| Re-entrancy: code a call runs writes what the call borrowed (`xs.forEach { xs.push(1) }`) | remains |
| Interleaving: another execution runs while one is suspended | only at `await` |

- **The invariant:** other executions reach a frame only through shared reaches and immutable shared
  values (`Copyable` ones, `Frozen` and frozen captures), never its mutable locals.
  A local borrowed or lent across a scoped `await` is safe for that reason, and every borrow of a
  shared reach ends before any suspension, since closed calls can't suspend (rule 9).
- **Rule 9 relies on it.** With threads, `h->items.length()` could race a `push`, and every handle
  would need a lock or atomics. Counts on `Copyable` values are plain integers.
- **No `Send`/`Sync`.** Handles are shared freely within an instance. `Sendable` (§7.4) stays about
  crossing instances, not threads.
- **What it can't remove:** re-entrancy, which rules 5, 6, 8 and 9 exist for. It needs no threads,
  and in a native runtime it is also a use-after-free when a `push` reallocates under a live
  borrow:

```ista
fn report(m: Map<Int, Int>, refresh: fn()):
  const before = m.size()
  refresh()                     # writes the caller's map: m changed under a read-only borrow
```

## Why

- **A visible cost model:** a write to a mutable value never copies, and every deep copy is
  `clone`, a spread or a slice.
- **Signatures carry what callers rely on:** modes, `borrow` results, `escaping` and `closed` are
  written, so no caller depends on a body it doesn't read. Bindings and loops never move by
  themselves (`for` vs `for let`); only an owned position moves, at the last use.
- **New facts join existing lattices:** non-escaping is a `Send` class, so its fitting and threading
  are `Send`'s, with one positional default (a parameter's function type admits `Scoped`).
- **One mechanism for access:** projections and indexed loops borrow, so the std's `.ista` and user
  types pay what built-ins pay, except generic consumption of a user `Sequence`, the one copy not
  written at its call (the headline's exception).
- **Less runtime machinery:** no uniqueness check before a write, and no copy-on-write in a native
  runtime (`docs/work/linker/native-binary.md` lists it as required today). Counts remain only on
  immutable shared values (`Copyable`, `Frozen`, frozen captures) and shared reaches.
- **Most of it exists already:** the IR's borrowed parameters, last-use moves and held reads
  become the language's rules. The front end gains errors; the back end loses the `owned` check.

## What changes in behaviour

- Implicit copies of non-copyable values become compile errors that say where `clone` goes. The
  language server offers the insertion as a quick fix.
- **`&` to an unscoped call, and `&` of an element or a handle's value to any async call, are
  errors.** §7.3's `signContract`, which passes `&sigs` to two concurrent executions, keeps its
  signatures in a `Shared<Array<Signature>>`.
- `f(&x, &x)` and `f(&x, x)` for a non-copyable `x`, and two `&` into one container, are errors
  (rule 6); two `&` to disjoint fields are fine;
  `xs.push(xs.length())` and `add(&count, count)` stay fine.
- A non-escaping function can't be stored, cloned or passed as a type argument; `start`, `hold`'s
  operator, `mock`'s `replacement` and `_bind` take `escaping` functions.
- `for` over a `Sequence` or `Entries` place borrows it in the loop's body; `for let` consumes it
  at its last use; a loop over another `Iterable` takes the place's last use or `clone`.
- Reads through `->`, of capture cells and of transients follow rule 9 instead of copying; functions
  others rely on for in-place access are written `closed`. A stored or wrapped callback is never
  closed, so calling one under such a borrow needs `clone`. A native that releases hands the released values back, dropped
  after the call.
- Accessors returning part of a borrowed value are written `-> borrow T`; keeping a result past its
  argument's change needs `clone`.
- `&xs[i]` on an `Array` or a `Map` changes the element in place in a sync call. A user indexable
  offers no mutable place, so `&g[i]` on one is an error offering
  `let v = clone(g[i]); v.f(); g[i] = v`.
- **Disposal follows moves:** a value moved into a `let` parameter is disposed at the callee's
  block end; a partly moved variable's rest is released at its own block's end; a temporary a borrow
  extends is released after the borrow's last use, not at its statement's end. §16 states them in
  one sentence: a value is released when its last owner ends, a variable, a hidden temporary or a
  callee's parameter.
- Transients may hold any type again; borrowing one follows rule 9.
- `for e in m` over a `Map`, and a comprehension binding one name over one, are errors whose quick
  fix writes `key, value` or `for let`; the prelude's `Array` and `Map` `iterate` become the derived
  ones.
- `examples/FormBuilder/computed.ista` needs `clone(node->reads).some(...)` where `some`'s
  callback isn't closed, and `escaping` on `computed`'s `eval`.

## Spec changes

- §7.2 rewritten around ownership, `Copyable`, `clone`, `Frozen<T>` and shared reaches. §7.3:
  elements of `Array` and `Map` in place, user indexables' `&` an error; shared structs' values by
  rule 9; exclusivity over bindings replacing "twice in one call"; `&` to async callees only of whole
  locals; `signContract`.
- §2.2 and the cheat sheet: `closed` and `borrow`. §6.1: parameter modes, `let` parameters,
  destructured and receiver ownership, binding order. §6.3: modes don't distinguish overloads. §6.4:
  `Fn`'s `Args` items with modes, its `borrow` result; `Scoped` in `Send`, with `escaping` as sugar;
  fitting directions; captures by reference or owned, and capture cells; `makeCounter`; equality of closures
  by their cells; `Send` classes of a cell. §6.5: trailing lambdas, `hold onExit`. §9: `closed`
  beside the marks, on declarations only. §11: `for let`.
- §7.1: borrowing consts; transients of any type as shared reaches. §4.5, §6.1: "each name holds a
  copy of its part" becomes a borrow or a move. §7.4: `Copyable` beside `Sendable`, `Inert` and
  `DataKind` in one table of how each derived trait treats primitives, handles, cells, functions,
  `Frozen`, type parameters, `any`, extern value structs and recursive types; `spawn`'s capture
  rules.
- §8.2, §8.4: witnesses' modes and results; `op_index` returns `borrow V`, `op_setIndex` takes
  `let value`; getters may be projections; `Sequence<T>` (`length()`, `elementAt`) and `Entries<K, V>` (`size()`, `keyAt`, `valueAt`), with derived `iterate`; `Iterable`'s requirement becomes `iterate(let self)`, which a borrowing witness still fits; lookups returning `borrow T?` by the branch rules. §10.2:
  keyed members and projections. §10.4, §12: branches borrow or yield temporaries.
- §14, §15: sending and persisting take owned values; snapshots keep shared reaches and lent locals.
  §16: header temporaries move into their bindings; moves hand over disposables; a partly moved rest
  at its block's end; a release is a call of `dispose`; "copying a value that contains a disposable handle
  adds a holder" holds for `clone`. §18: mocks may be stateful, under the test-build lent check; `escaping`
  replacements. §19: `clone`, `replace`, `Frozen<T>`, `freeze`, `Sequence`, `Entries`, `@Releases` on natives.
- `docs/arch/definition.md` Places (cells), the cheat sheet and `docs/guide.md`.

## What an author writes day to day

`clone` where a copy is meant, the occasional `let` parameter where a callee keeps or changes what it
is given, `for let` where a loop hands its elements on, and `escaping` on stored callbacks. `-> borrow T`, `closed`, `Sequence`, `Entries` and
`Frozen` are written mostly in the std and in libraries; capture cells, extended temporaries and
binding order are invisible until an error names them.

## Implementation notes

- **Prototype first:** run the checker over the std, the corpus and `examples/`, count the mocks of
  higher-order functions with by-reference callbacks that `mock`'s recording condition leaves
  without `calls()`, and count the
  `clone`s it demands, the binding-order errors (`render(h->state, time.now())` beside a callee that
  isn't written `closed`), the calls of stored callbacks under a borrow, and the `closed` and
  `borrow` annotations the std needs, before any spec change. Its tests include packs instantiated
  by by-reference lambdas wherever the checker assumes a type parameter holds no `Scoped`.

- **Checker:** owned positions, last-use moves and maybe-moved errors, scoped calls, borrowing
  consts', branches' and projections' liveness, exclusivity over bindings, non-escaping functions
  as `Send`'s `Scoped` class, captures and capture cells, `closed` (checked beside
  `inert`), `Copyable` derivation, and modes in `Fn`. They share the body data flow
  (`docs/reuse/types-and-fitting.md`).
- **Lowering:** binding order (only `&` places last, rule 6); moves and borrows map onto the
  existing `move`/`copy`/borrowed-parameter instructions, and neither `copy` of a non-copyable value
  nor a held read of one appears any more (`flow/reads/held-reads.ts` shrinks to `Copyable`
  values); projections return borrowed registers; indexed loops and `for let`.
- **Runtime:** `clone` is the value walk beside `==` (`foundation/language/values/`); the `owned`
  check and copying along a written path go (`runtime/run/holders/lifetimes.ts`). The constant
  pool's non-copyable literals are built fresh wherever they reach an owned position.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; `escaping` on stored callbacks; `let`, `borrow`, `closed` and `@Releases` on the std's
  natives, and `closed` on its functions used under borrows; `for let` where loops move; `elementAt`, `keyAt` and `valueAt` on `Array` and `Map`, whose hand-written
  `iterate` go; one-name loops and comprehensions over maps rewritten to `key, value`; every user `iterate(self)`,
whose cursor captures `self`, takes `let self` or clones; a `Send` parameter of a higher-order
function that only calls its argument (`twice<S: Captures>`) widens its bound to `Captures | Scoped`;
`Setup` and `_joined` opt their packs in; the prototype's pack tests include `mock` and `calls()`.

## Left for later

- Partial moves out of a variable that lives on (beyond `replace`).
- A mutable projection for user indexables (Swift's `_modify`), so `&g[i]` works in place.

## Decisions (the human's)

- Function parameters are read-only and borrowed by default; local variables are mutable owners.
- Assigning a mutable variable from a read-only value needs an explicit copy: `clone` borrows,
  copies, and returns an owned value.
- Ownership moves as in Rust, but borrowing is the default; moves are implicit at the last use,
  and the error points at the later use.
- Returning a local that still owns its value moves it out.
- No runtime exclusivity checks.
- A type recursive only through non-copyable parts is never `Copyable`; `Frozen<T>` gives cheap
  immutable sharing, kept by identity.
- Consts of a place borrow; `escaping` is written.
- Captured variables may be written: by reference while the closure is non-escaping, and through an
  implicit capture cell once it escapes.
- Projections (`-> borrow T`) and `closed` are written in signatures, never inferred; `closed` is on
  declarations only, and function values from fields, variables or wrappers are never closed.
- Exclusivity of shared reaches stays static: no runtime borrow count (rejected for user safety).
- `for` over a `Sequence<T>` or `Entries<K, V>` borrows through their projections; `for let`
  consumes; other iterables' cursors own. Lookups return `borrow T?`.
- Non-escaping is a `Send` class; natives declare `@Releases`, and a release counts as a call of
  `dispose`.
- Transients are shared reaches of any type, not limited to `Copyable` (this reverses the earlier
  limit); proposal 24's context parameters stay not taken.
