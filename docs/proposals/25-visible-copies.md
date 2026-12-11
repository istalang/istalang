---
description: proposal 25 of docs/proposals — visible copies over copy-on-write: the runtime counts holders of copy-on-write values and lets go of them at last use, `clone` is an O(1) share, and the lifetimes analysis rejects every second holder of a value that a write then opens an unbounded (`Array`, `Map`) node through, unless a written `clone` made it; `&` lends an array's, a map's or a handle's place itself, with exclusivity checked statically from what callees may reach, per field path; `confined` (writes no shared state) and `isolated` (reaches none) are inferred and written where no body is seen; `Fn` carries one `Effects` bundle; owned `let` parameters; read before changing value semantics, `clone`, `&`, parameters, side effects, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [proposal, language, values, copy-on-write, clone, effects, exclusivity]
---

# Proposal: visible copies

**Motivation.**
- Today a write copies a value wherever something else still holds it (§7.2,
  `docs/arch/definition.md` Places), so a reader can't tell which line pays for a copy.
- Making copies explicit through static ownership, as Rust and Hylo do, takes a rule for every
  feature that can alias a value: closures, handles, async calls, `&`, transients. This proposal
  keeps the goal without lifetimes. **Copy-on-write stays the runtime; the checker makes its
  unbounded copies visible, and `&` lends a place in place, with exclusivity checked per call.**

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone`
written in the source, and nothing reaches a place while it is lent by `&`,** unless the analysis
or a trusted claim of the std is wrong (rule 4). `clone` costs O(1)
(a share); the copy happens at the first such write after it, if one comes. Outside the guarantee:
- a write copying bounded nodes, a struct's fields, one node per level of its path: a recursive
  `&` descent over a user tree copies one node per level;
- building a new value: a literal, a spread, a slice, a call, an implicit conversion such as
  `Array<Int>` to `Array<Int?>` (§6.3).

Section numbers refer to `docs/spec/`.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: ys.push below copies while xs still holds it; write clone(xs)
ys.push(4)
xs.push(5)

let zs = clone(xs)                # O(1): shares
zs.push(6)                        # copies here, caused by the clone above

let p2 = p                        # p: Point3{x, y, z}
p2.x = 1                          # fine: copies three fields, a bounded node

fn sorted(let xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
const out = sorted(load())        # moved in: sorts in place, no copy

fn firstRow(rows: Array<Array<Int>>) -> Array<Int>: rows[0]   # its result holds part of rows
const row = firstRow(table)
table[0].push(1)                  # error: row still holds table[0]; write clone(firstRow(table))

fn mirror(a: Bag, b: Bag): b->items = a->items                 # error: both outlive the call; write clone(a->items)

fn addLine(self: &Order, l: Line): self.lines.push(l)
orders[id].addLine(l)             # lends orders[id]: in place, no copy
state->cart.addLine(l)            # the same

fn addAndLog(self: &Order, l: Line): { self.lines.push(l); log(state->cart.lines.length()) }
state->cart.addAndLog(l)          # error: addAndLog reads state->cart while it is lent

fn addItem(self: &Order, id: Id): self.lines.push(Line{price: state->prices[id]})
state->cart.addItem(id)           # fine: addItem reads state->prices, a field the lend doesn't cover
```

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each
shared node on its path, and each copy costs that node's width. Only a node of an extern value
struct declared **`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width:

> A write is a **copy event** when it opens an unbounded node through a path on which some node
> has a second holder.

- **Opening** a node: assigning into it (`x.items[0] = 1`), lending it or a place inside it by `&`
  to a callee that opens an unbounded node through that parameter (`x.items.push(1)`), calling
  such a `&self` method on it. Which `&` parameters a callee opens is a summary fact (rule 4); a
  body that only reassigns a `&` parameter (`swap<T>(a: &T, b: &T)`) opens nothing.
- **Not opening:** reassigning a variable (`x = …`) or a handle's field (`h->f = []`), which lets
  go of the old value. A write to a bounded field copies each shared node above it, which is a copy
  event only when one of them is unbounded (`xs[0].count += 1` opens `xs`).
- `@UnboundedSize` says that natives change the struct's values in place and that their width has
  no bound. `String` doesn't carry it: no native changes one, so no write copies it.

### 2. Holders and `clone`

> A value may have any number of holders, or one through which writes open its unbounded nodes. A
> second holder, live while such a write happens through another, must come from a written
> `clone`.

`clone(x)` returns a value equal to `x` as a new holder of it: an O(1) share, a prelude function
known by name. A `clone` the analysis finds unneeded, or of a handle (which shares the handle, not
its state), is a warning.

A **holder** is whatever keeps the value: a variable, a field or element, a closure's cell, a call
in progress, a call's result, a future, a place lent by `&` to an execution still running, a
handle's state, a transient. Every demand is made at the code where the second holder appears.

**A holder that outlives the flow** (a handle's state, a transient, what a call keeps, a future)
has no end the flow can see. A value reaching an unbounded node, given to one while another such
holder keeps it, needs `clone` unconditionally: `b->items = clone(a->items)`. Such a `clone` is
never warned as unneeded; the prototype counts them, as the noise floor.

### 3. The runtime: counts, and let-go at last use

- **Counts.** Today a copy-on-write value is marked shared for good once it has a second holder
  (`runtime/run/holders/lifetimes.ts`), so a copy, once shared, is copied at every later write.
  Holders of every value of the `inPlace` lifetime class (`lifetimeOf`: structs, tuples, closures,
  arrays and maps) are counted instead, as disposable ones already are, in a count slot on the node:
  a value is changed in place while its count is one. Counting only arrays and maps would leave a
  struct above one sticky, and copying the struct shares the array again. Reads that borrow stay
  uncounted, as `held-reads.ts` decides. Counts are plain integers: an instance runs on one thread
  (§15).
- **Let-go at last use.** Lowering holds a variable until its block ends, so `let ys = xs` leaves
  two holders even when `xs` is dead. A **flow-only** variable (rule 4) of the `inPlace` class,
  `let` parameters included, lets go at its last use instead: such values reach no disposable, so
  letting go early can't be observed.
- **Async frames** hold their by-value arguments until they end, so a caller letting go after
  starting one leaves the frame a holder.
- **Counted values** (those reaching a disposable) keep block-scoped release (§16), so for them
  the analysis' "live" lasts to the block's end, and its error names the disposable that causes it.

The sticky mark could only fail safe; a count that is too low writes in place where another holder
sees it. Each path keeps the counts exact, with its check:

- **Compiled code** (registers, frames, captures, async frames): the Definition verifier balances
  in-place holds, as it balances disposable ones.
- **Natives** (`adopt`, `keepItems`, the host boundary's frozen copies) and **snapshot restore**,
  which rebuilds counts that aren't persisted: a property test recounts the heap after each native
  over arbitrary values, and after a restore.
- **The constant pool** is shared by every instance: its values stay marked shared for good. A
  literal whose holder opens it is built fresh, so its cost shows on its own line.

### 4. The analysis and its checks

- **The checker** extends the lifetimes analysis (`checker/rules/lifetimes`), which already
  summarizes, per function and bottom-up, what reaches what (`effects`, fed by `@Keeps`), what a
  result and a future hold, unseen code and the functions it calls. Its relevance widens from
  values reaching a disposable to the `inPlace` class, and `Summary` gains three facts: the `&`
  parameters the function opens (rule 1), and the shared state it may write and may reach (rule 7).
  It rejects each second holder a copy event meets, unless it came from `clone`, and each lend
  another access may meet (rule 6).
- **Lowering** decides holds from the flow alone, claim-free (`held-reads.ts`: anything that runs
  code may change a root other code reaches), and let-go and moves from the flow-only predicate.
- **Agreement.** Every hold lowering places is a holder the checker models. A debug lowering pass
  asks the checker's analysis about each hold it places and fails on one it doesn't model: a
  static check over every path.
- **The trust boundary.** Holds trust nothing. Lends trust the checked summaries and the std's
  named claims (rule 9). If either is wrong in production, a copy goes unmarked, or code reaching a
  lent place sees its current, partly changed value; a change to the container's structure during
  the lend makes the lend's end panic (rule 6), as `op_index` panics on a missing key today.
- **Test builds assert the guarantee:** each hold records its cause, `owned()` fails when it copies
  an unbounded node whose extra holder isn't tagged `clone`, and reaching a lent place panics. With
  the slot check at each lend's end (rule 6), these make the invariant of rule 6 executable, and
  catch a wrong summary or claim.

A variable is **flow-only** when nothing but its function's flow reaches it: not a closure's cell,
not a place lent by `&`. A capture by `spawn` at the last use is a move, not a cell. Let-go at last
use (rule 3), moves (rule 5) and `spawn` (rule 8) all use this one predicate.

What the checker finds, as illustration:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is opened later | `let ys = clone(xs)` |
| A call's result, or shared state a call stores an argument in | `clone(firstRow(table))`, `keep(bag, clone(zs))` |
| A closure, a loop, a `const`, a call's argument, while the source is opened | `for x in clone(xs): xs.push(x)` |
| A call in progress or a future, while the source is opened | `const f = render(clone(rows)); rows.push(r)` |
| A place lent by `&` to an execution still running | `total(clone(xs))` while `grow(&xs)` runs |
| A read through `->` or of a transient, kept past a call that may write it (rule 7) | `notify(clone(h->items))` |
| Two holders outliving the flow (rule 2) | `b->items = clone(a->items)` |

### 5. Moves

A flow-only variable passed to a `let` parameter (rule 8) without `clone` moves, and can't be used
until it is assigned again. Any other variable, a part (`o.items`) or a read through `->` needs
`clone`.

### 6. `&` lends the place

§7.3 changes: `&` to an element of an `@UnboundedSize` container, or to a handle's value,
**lends the place itself**. The callee changes it in place; there is no copy-in, no write-back,
and no second holder. In exchange:

> While a place is lent, nothing else may reach it.

So **a lend behaves exactly like §7.3's copy-in and write-back for every program that compiles**:
nothing could see the difference, and no copy is made. The checker enforces it at the call, from
summaries:

- **Arguments are evaluated first,** then the place is lent, so `groups["a"].push(groups["a"].length())`
  reads before the lend.
- **The callee may not reach the place** through anything but the `&`: not through the handle or
  container it lives in, not through another argument, not through a closure argument that
  captures the container. Reaching is per instantiated handle type and field path, reads included
  (rule 7): `state->cart.addAndLog(l)` is an error naming the read of `state->cart`, while
  `state->cart.addItem(id)`, reading `state->prices`, is fine.
- **Two lends conflict** when their paths may overlap: through one variable, or through the same
  instantiated handle type, with overlapping field paths. `swap(&a[0], &a[1])` is an error, and
  `a.swapAt(0, 1)` is the std's answer; `f(&p.a, &p.b)` over a local's disjoint fields stays legal.
- **Releases through a lent place wait.** A counted value the lent place held before the lend,
  released by a write through it (`op_setIndex` replacing a `Conn`), or moved out of it (`replace`,
  `take`) and released during the lend, is disposed when the outermost lend containing that place
  ends. That is what §7.3's copy-in kept alive until its write-back, so no such `dispose` reaches
  the lent place, and the natives' `isolated` claims (rule 9) stay true.
  - The runtime decides it without the start state: a value stored through a lent place is tagged
    with its lend, and only untagged values released through it, or moved out of it, are deferred.
    A value stored and replaced within one lend is disposed at once, as copy-in/out does.
  - The outermost lend's end clears what it deferred: a value moved out that outlives the lend
    (`other->conns = take(&self.conns)`) is disposed when its last holder lets go, as any other.
  - Every other release, a callee's own local, an unrelated nested lend's, runs when it does today,
    and counts in the callee's reach like any other effect.
- **The lend's end checks its slot.** It panics when the slot no longer holds the node the lend last
  stored there: its key removed, or its index shortened or shifted by a `splice`. A reassignment
  through the `&` (`o = Order{}`) or a copy made by copy-on-write stores a new node, which the check
  follows.
- A call through a function value or `any(Trait)` whose type doesn't say `isolated` (rule 7) may
  reach anything, so lending to it a place behind a handle is an error.

What stays from §7.3:

- **No lends to async functions.** Passing an element or a handle's value by `&` to an async
  function stays a compile error: the call returns its future before the callee ends. The fix is
  `take(&h->items)` or `replace(&…, with)`, which move the value out, or `clone`.
- **A user `Indexable` container** has no place to lend: its elements are `op_index` and
  `op_setIndex` calls. `&` to one of its elements keeps §7.3's copy-in and write-back, whose
  copy-in is a second holder like any other (rule 2): where the callee opens it, the error offers
  `take` or `clone`. Named places for user containers are future work.

What disappears: the copy-in and write-back of arrays', maps' and handles' places, §7.3's ban on
two `&` places through handles, and the copies they caused. `replace(&x, with)` is Rust's
`mem::replace`, and `take(&x)` is `replace(&x, T.default())`.

### 7. `confined` and `isolated`

Two summary facts, one about writes and one about reach:

- A function is **confined** when it writes no shared state: nothing through `->`, no transient, no
  captured `let`'s cell, no release whose `dispose` writes, and every call it makes, §9.1's implicit
  calls included, is confined. It may read anything, and write what its signature shows: its `&`
  and `let` parameters.
- A function is **isolated** when it also *reads* no shared state: it reaches nothing but its
  arguments. Isolated implies confined.

Both are:

- **Inferred, per instantiated handle type and field path.** Each summary records which shared
  struct types, instantiated (`Shared<Array<Int>>`, not `Shared`), and which of their field paths
  it may write and may read; whether it touches transients and captured cells; and which function
  parameters and witnesses it acts through. A type parameter (`Shared<T>`) counts as every
  instantiation unless the call fixes it.
  - A read through `->` of a `T` kept past a call needs `clone` only when the call may write a
    `T`: `audit(state->orders)` needs none when `audit` writes only `auditLog`.
  - A place behind a `T` may be lent only to a callee that doesn't reach a `T` (rule 6).
- **Written to pin them:** `confined fn add(…)`, `isolated fn addLine(self: &Order, l: Line)`. The
  checker rejects a body that breaks the word, so an edit can't change what callers rely on. A
  caller in another module relying on an unpinned fact gets a warning naming the function to pin.
- **Written where no body is seen,** as promises at the boundary:
  - a trait requirement, which every witness must meet. §8.4's requirements carry neither word:
    a computed index or text (`examples/FormBuilder`'s `GroupScope` tracks reads through a
    transient) is legitimate. A call on a concrete type follows its witness's summary; a call
    through `any(Comparable)` may reach anything, so `state->items.sort()` over one needs `take` or
    `clone`;
  - a function type whose values are stored and called later (`onChange: confined fn()`), or
    called while a place is lent (`update(self: &Model, f: isolated fn(&Item))`);
  - an extern (rule 9).

  A call through a function value or `any(Trait)` whose type says neither word may write and reach
  anything.
- **In `Fn`, one bundle of effects.** What a function value carries beside its arguments and
  result becomes one parameter: `Fn<takes Args, gives Result, gives E: Effects = DefaultEffects>`.
  - `Effects` is a std trait whose associated types (§8.2) are the fields: `type Kind: Persistence`,
    `type Send: Captures`, `type Writes: SharedState`, `type Reads: SharedState`. A bound
    `E: Effects` admits every bundle, `live` and `sendable` ones included.
  - The std's `EffectsOf<gives K, gives S, gives W, gives R>` meets it, covariant in each field,
    and is its only witness: `Effects` is sealed, so `E` is always
    `EffectsOf<E.Kind, E.Send, E.Writes, E.Reads>`. `DefaultEffects` is
    `EffectsOf<Never, Captures, SharedState, SharedState>`, what an unmarked `fn` carries. `Kind`
    and `Send` move into it from proposal 23's `Fn`.
  - `Writes` and `Reads` are sets of shared state: instantiated shared struct types, plus the std
    markers `Transients` and `Cells`; `SharedState` stands for all of them.
  - Every head word fixes fields: `live`, `sendable` and `inert` as today, `confined fn` for
    `Writes = Never`, `isolated fn` for both `Never`. Head words combine: `confined sendable fn()`.
  - A wrapper that forwards threads one `E`: `logged<...A, R, E: Effects>(f: Fn<A, R, E>) ->
    Fn<A, R, E>`. One that changes a field uses the std's one-field aliases, `WithKind<E, K>`,
    `WithSend<E, S>`, `WithWrites<E, W>` and `WithReads<E, R>`:
    `Fn<A, R, WithSend<E, E.Send | Tethered>>`. The next such fact adds an associated type and an
    alias, not a parameter to every wrapper.
  - `mock` threads its target's `E`, so a replacement that breaks what callers rely on is a
    compile error in the test.
  - Two overloads differing only in `confined` or `isolated` clash, as marks do (§6.3).
- **A wrong claim** costs a hidden copy, or an access to a lent place (rule 4).

### 8. Owned parameters: `let`

A parameter written `let x: T` is owned: the callee may change it, store it or return it, and, a
flow-only variable like a `let` local, it lets go of it at its last use. Passing it a flow-only
variable moves it (rule 5); anything else needs `clone` unless it is a new value. A method taking
`let self` moves its receiver, and the error for a later use quotes the method's head.

- **It saves real copies.** A borrowed parameter is always shared with its caller, so changing a
  `clone` of it copies. A `let` parameter given a last use is the only holder, and changes in
  place. An error asking for `clone(xs)` of a borrowed parameter also offers `let xs`.
- **Inside the callee,** a captured `let` parameter is a cell (§6.4). Moving it out isn't a release
  (§16).
- **`spawn`** moves a flow-only `let`, local or parameter, at its last use; §7.4's `const`
  workaround goes.
- **Function types record it,** as `Fn`'s `Args` records `&T` (§6.4): an item is `T`, `let T` or
  `&T`, and fitting compares them exactly, since the callee, not the caller, lets go of a `let`
  argument. Modes don't tell overloads apart (§6.3).
- **User syntax only.** What a native keeps comes from its summary (`@Keeps`), so `grid[0] = row`
  and `obj.f = row` are judged alike, by rule 2.

### 9. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`@UnboundedSize`** on an extern value struct (rule 1).
- **`confined` or `isolated`,** or the shared state it writes and reads, on an `extern fn`. The
  `&` natives of an `@UnboundedSize` struct (`push`, `op_setIndex`, `delete`) are `isolated`.
- **What a native's result holds and what it keeps** come from its summary
  (`declaration-summaries.ts`); without a claim, it may hold and keep every argument.

The natives' `isolated` claims hold because releases through a lent place wait for its end (rule 6). Test builds
check every claim they run into (rule 4).

## Why

- **One event, one fact:** rule 1 says what copies, as the runtime does it; the lifetimes analysis
  derives every second holder from reachability and summaries. No lifetimes, scoped calls,
  `escaping` or type-wide markers.
- **Encapsulation is free:** `&` lends in place, so a method on an element costs what its inlined
  body costs, and its exclusivity is a compile-time error, not a crash.
- **Promises where no body is seen:** `confined` and `isolated` are inferred everywhere else, and
  written only at boundaries: traits, stored and lent-to callbacks, externs, and pinned APIs.
- **Precision is the point:** `clone` marks where a copy happens, so the analysis demands it only
  at a real copy event, per instantiated handle type and field path, and warns on one that isn't
  needed.
- **One bundle of effects:** `Fn` carries `Kind`, `Send`, `Writes` and `Reads` as one `Effects`,
  so wrappers and `mock` thread one parameter, and a future effect adds a field.

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, counted, let-go at last use |
| Hidden copies | none | bounded nodes only, unless a summary or std claim is wrong |
| Exclusivity | lifetimes on every reference | per call, from summaries of what the callee reaches, per field path |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `confined` and `isolated` at boundaries |
| Async, closures, transients | rules each | unchanged semantics; the checker demands `clone` |
| A redundant `clone` | a deep copy | a count, and a warning |

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, not made by
  `clone`, is a compile error that says where `clone` goes; the language server inserts it.
- `&` to an element of an array or a map, or to a handle's value, changes it in place. A callee
  that may reach the lent place some other way, and two lends that may overlap, are errors. Code
  reading the container mid-call, which saw the old value, no longer compiles. A user `Indexable`
  container's elements keep copy-in, and no `&` place goes to an async function, as today.
- A `dispose` of a value released by a write through a lent place, or moved out of it, runs when
  the outermost lend containing it ends, when §7.3's write-back happens today; every other release
  runs as now.
- A flow-only variable passed to a `let` parameter, or spawned, without `clone` can't be used until
  assigned again.
- A trait requirement or function type written `confined` or `isolated` rejects witnesses and
  values that break it, and a `mock` replacement must keep its target's effects.
- Function types carry `Kind` and `Send` inside `Effects`; a wrapper written with `M` and `S`
  threads one `E` instead.
- A value written in place stops being copied once its other holders let go, including a dead
  variable's.

## Spec changes

- §7.2: copy events, holders, `clone`, holders outliving the flow. §7.3: `&` lends an array's,
  a map's or a handle's place; exclusivity at the call, per field path; releases through a lent
  place wait for the outermost lend; the lend's end checks its slot; user `Indexable` copy-in and the async ban stay. §7.4: `spawn` moves a flow-only `let`.
- §2.2 and the cheat sheet: `confined`, `isolated` and `let` as modifiers. §6.1: `let`
  parameters. §6.3: modes and the two words don't tell overloads apart. §6.4: a `let` parameter is
  captured as a cell; `Fn`'s `let T` items; `Fn<Args, Result, E: Effects>`, with `Kind`, `Send`,
  `Writes` and `Reads` as fields of the std's `Effects`, the head words fixing fields, wrappers
  threading one `E` (proposal 23's `Fn` reshaped). §8.2: requirements written with them and their witnesses. §8.4: the
  requirements stay free of the two words, with the reason; the cursor holds its sequence. §9: the two
  words beside the marks.
- §16: holders of `inPlace` values are counted and let go at last use; a move isn't a release. §18:
  test builds assert the guarantee and lends; `mock` threads its target's `E`. §5.5: `@UnboundedSize` among the std-only
  annotations. §17.2: externs declaring the two words. §19: `clone`, `replace`, `take`, `swapAt`, `Effects`, `EffectsOf`, `DefaultEffects` and the `With…` aliases;
  the std natives' claims.

## Implementation notes

- **`Effects` first.** Bundling `Kind` and `Send` into `Effects` is a structural change to
  proposal 23's `Fn`, made on its own before anything else here: `Fn`, the head words, fitting,
  the wrappers in the std, `mock`.
- **Prototype next.** Extend the lifetimes analysis over the std and the corpus before any spec
  change, and count the `clone`s it demands, the lends it rejects, and the copies `let` parameters
  save. Those counts are the proposal's real cost and benefit.
- **Checker:** `checker/rules/lifetimes` widened to the `inPlace` class; `Summary` gains the opened
  `&` parameters and the shared state written and read, per field path.
- **Lowering:** `held-reads.ts` stays claim-free; flow-only `inPlace` variables let go at last use
  (`code-writer.ts`'s pin and take); `&` to an array's, a map's or a handle's place becomes a lend, which needs element place steps
  in the Definition and a format version bump;
  a debug pass checks that the checker models every hold.
- **`@UnboundedSize`'s one home** is the annotation: lowering's role checks for arrays and maps
  read it instead of naming them.
- **Runtime and codegen:** a count slot on `inPlace` nodes; `owned` counts instead of sharing the
  children of a copy for good; codegen's `holders.ts` emits let-go and unwinding for `inPlace`
  registers; releases through a lent place wait for the outermost lend containing it; the lend's end checks its slot; in test builds, holds carry their cause and lent places a flag. Measure the counting's
  cost on the sweeps.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; code reading a container mid-call rewritten; `@UnboundedSize`, `confined` and `isolated`
  on the std's natives. The prototype runs over `examples/` too.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible.
- A copy event is a write opening an `@UnboundedSize` node through a shared path; no type-wide
  `Copyable`.
- `&` lends an array's, a map's or a handle's place in place, with exclusivity checked statically
  from summaries of what the callee reaches, per field path; not Swift's runtime check, nor §7.3's
  copy-in. §7.3's async ban stays.
- Runtime holds trust no claim or inferred fact; lends trust checked summaries and the std's
  named claims; test builds assert both.
- `let` parameters own their argument, and the callee lets go of it; they are user syntax, and
  `@Keeps` feeds the summaries.
- `confined` (writes no shared state) and `isolated` (reaches none) are inferred per instantiated
  handle type and field path, and written to pin a body and where no body is seen. The prelude's former `Confined`
  is now `Tethered`.
- `Fn` carries one `Effects` bundle (`Kind`, `Send`, `Writes`, `Reads`) instead of a parameter per
  effect.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
