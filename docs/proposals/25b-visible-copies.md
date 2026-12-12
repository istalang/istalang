---
description: proposal 25B of docs/proposals (25A, ownership, is the alternative) — visible copies over copy-on-write: the runtime counts holders of copy-on-write values and lets go of them at last use, `clone` is an O(1) share, and the lifetimes analysis rejects every second holder of a value that a write then opens an unbounded (`Array`, `Map`) node through, unless a written `clone` made it; `&` is one reference to a place, variables, elements and handle values alike, with no copy-in, and only writes overlapping a lent place's root are excluded during the call; `confined` (writes no shared state) is inferred within a package and written at boundaries; across packages, facts come from signatures; `Fn` carries one `Effects` bundle; `let` parameters; read before changing value semantics, `clone`, `&`, parameters, side effects, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [proposal, language, values, copy-on-write, clone, effects, references]
---

# Proposal 25B: visible copies

**Motivation.**
- Today a write copies a value wherever something else still holds it (§7.2,
  `docs/arch/definition.md` Places), so a reader can't tell which line pays for a copy.
- Making copies explicit through static ownership, as Rust and Hylo do, takes a rule for every
  feature that can alias a value: closures, handles, async calls, `&`, transients. This proposal
  keeps the goal without lifetimes. **Copy-on-write stays the runtime; the checker makes its
  unbounded copies visible, and `&` refers to the place itself, elements and handle values too.**

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone`
written in the source, and no write moves or removes a place lent by `&` during the call,** unless
the analysis or a trusted claim of the std is wrong (rule 4). `clone` marks the cause and costs
O(1) (a share); the copy is paid at the first such write after it, if one comes. Outside the
guarantee:
- a write copying bounded nodes, a struct's fields, along a path that crosses no recursive type's
  cycle;
- building a new value: a literal, a spread, a slice, a call, an implicit conversion such as
  `Array<Int>` to `Array<Int?>` (§6.3).

Proposal 25A (ownership) is the alternative that removes copy-on-write. Section numbers refer to
`docs/spec/`.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: ys.push below copies while xs still holds it; write clone(xs)
ys.push(4)
xs.push(5)

let zs = clone(xs)                # O(1): shares
zs.push(6)                        # copies here, caused by the clone above
print(xs)

let p2 = p                        # p: Point3{x, y, z}
p2.x = 1                          # fine: copies three fields, a bounded node

fn sorted(let xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
const out = sorted(zs)            # zs's last use: the parameter is the only holder, sorts in place

fn firstRow(rows: Array<Array<Int>>) -> Array<Int>: rows[0]   # its result holds part of rows
const row = firstRow(table)       # error: table[0].push below copies while row holds it; write clone(firstRow(table))
table[0].push(1)
print(row)

fn mirror(a: Bag, b: Bag): b->items = a->items                 # error: both outlive the call; write clone(a->items)

fn addLine(self: &Order, l: Line): self.lines.push(l)
orders[id].addLine(l)             # refers to orders[id]: in place, no copy
state->cart.addLine(l)            # the same

fn addAndLog(self: &Order, l: Line): { self.lines.push(l); log(state->cart.lines.length()) }
state->cart.addAndLog(l)          # fine: the read sees the line just pushed, as through any reference

fn reset(self: &Order): { self.lines.push(l0); state->cart = Order{} }
state->cart.reset()               # error: reset replaces state->cart while it is lent
```

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each
shared node on its path, and each copy costs that node's width. A node of an extern value struct
declared **`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width, and a path
crossing a recursive type's cycle has unbounded length:

> A write is a **copy event** when it opens an unbounded node, or crosses a recursive type's
> cycle, through a path on which some node has a second holder.

- **Opening** a node: assigning into it (`x.items[0] = 1`), passing it or a place inside it by `&`
  to a callee that opens an unbounded node through that parameter (`x.items.push(1)`), calling such
  a `&self` method on it. Which `&` and `let` parameters and handle paths a callee opens is a
  summary fact (rule 4); a body that only reassigns (`swap<T>(a: &T, b: &T)`, `h->items = []`)
  opens nothing.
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
known by name. It marks the cause of a copy; the copy is paid at the first write that opens the
value while both holders live. A value comes from `clone` only when a `clone(…)` call made it; a
wrapper's result is a call's result, judged by its summary. A `clone` the analysis finds unneeded
is a warning, in generic code only when it is unneeded at every instantiation; so is a `clone` of a
handle, which shares the handle, not its state.

A **holder** is whatever keeps the value: a variable, a field or element, a closure's cell, a call
in progress, a call's result, a future, a place passed by `&` to an execution still running, a
handle's state, a transient, a constant. Every demand is made on the line where the second holder
appears, so the language server's fix inserts `clone` there.

**A holder that outlives the flow** (a handle's state, a transient, a top-level or context
constant, what a call keeps, a future) has no end the flow can see. A value reaching an unbounded
node, given to one while another such holder keeps it, needs `clone` unconditionally:
`b->items = clone(a->items)`, `let r = clone(ROLES); r.push("x")`. That `clone` is conservative,
never warned as unneeded, and the prototype counts it separately.

### 3. The runtime: counts, and let-go at last use

- **Counts.** Today a copy-on-write value is marked shared for good once it has a second holder
  (`runtime/run/holders/lifetimes.ts`), so a copy, once shared, is copied at every later write.
  Holders of every value of the `inPlace` lifetime class (`lifetimeOf`: structs, tuples, closures,
  arrays and maps) are counted instead, in a count slot on the node: a value is changed in place
  while its count is one. Counting only arrays and maps would leave a struct above one sticky, and
  copying the struct shares the array again. Reads that borrow stay uncounted (rule 4). Counts are
  plain integers: an instance runs on one thread (§15).
- **Let-go at last use.** Lowering holds a variable until its block ends, so `let ys = xs` leaves
  two holders even when `xs` is dead. A **flow-only** variable (rule 4) of the `inPlace` class,
  `let` parameters included, lets go at its last use instead: the last use of the variable *or of
  any borrow read out of it*, as `held-reads` defines "before its last use". Such values reach no
  disposable, so letting go early can't be observed.
- **Async frames** hold their by-value arguments until they end, so a caller letting go after
  starting one leaves the frame a holder.
- **Counted values** (those reaching a disposable) keep block-scoped release (§16), so for them
  the analysis' "live" lasts to the block's end, and its error names the disposable that causes it.
- **A literal reaching an unbounded node is built fresh** each time it runs (`[1, 2]`, and
  `Bag{items: []}` too), so no pool value is ever shared with code that writes it; only literals
  reaching no unbounded node stay in the constant pool.
- **Holders kept for good are listed,** each with the claim that makes the checker see it: the
  constant pool (above), constants (rule 2), and the runtime's memo of `json.encode`'s results
  (`WrittenJson`), which a keep claim on `encode` declares. A new runtime-side holder of a language
  value must be added to this list.

The sticky mark could only fail safe; a count that is too low writes in place where another holder
sees it. Each path keeps the counts exact, with its check:

- **Compiled code** (registers, frames, captures, async frames): the Definition verifier balances
  in-place holds, as it balances disposable ones.
- **Natives** (`adopt`, `keepItems`, the host boundary's frozen copies) and **snapshot restore**,
  which rebuilds counts that aren't persisted: a property test recounts the heap after each native
  over arbitrary values, and after a restore.

### 4. The analysis and its checks

- **One held-read predicate.** Whether a read holds or borrows (`held-reads.ts` today) becomes one
  unit on the checker's flow side, beside `flow-ir.ts`. Lowering consumes it with summaries and
  claims ignored, so holds trust nothing; the checker builds its holder model from the same unit.
- **The checker** extends the lifetimes analysis (`checker/rules/lifetimes`), which already
  summarizes, per function and bottom-up, what reaches what (`effects`, fed by `@Keeps`), what a
  result and a future hold, unseen code and the functions it calls. Its relevance widens from
  values reaching a disposable to the `inPlace` class, and `Summary` gains: the parameters and
  handle paths the function opens (rule 1), the shared state it may write, per instantiated handle
  type and field path (rule 7), and requirements on its `&` parameters (rule 5). It rejects each
  second holder a copy event meets, unless it came from `clone`, and each write a lend excludes
  (rule 5).
- **Within a package, facts are inferred from bodies. Across a package boundary (§13.2), a
  function's summary is the most conservative `Summary` its signature allows, narrowed only by a
  written `confined`** (rule 7). One definition, so the default can't drift from what summaries
  hold:
  - its result may hold every argument whose type can reach the result's, and an async call's
    future holds every by-value argument until it settles (`const done = upload(clone(rows));
    rows.push(r)`);
  - every `&` and `let` parameter of a type reaching an unbounded node is opened; `&` parameters
    whose types may overlap may alias, so passing one place to both is an error
    (`mergeInto(&a, &a)`); a `&` parameter may be passed on to a call that outlives this one;
  - releases are those its parameters' types may reach;
  - it may write any shared state, and keep any argument there. `confined` narrows that: keeping
    beyond the call is a write of shared state, so a confined function keeps an argument only in
    its result and its `&` parameters of a type that can hold it (`collect(&acc, xs)` keeps `xs` in
    `acc`), and `validate(xs); xs.push(x)` needs no `clone`.

  So editing a body never changes what another package compiles. The std ships with the toolchain,
  so its summaries are trusted as inferred, and golden tests pin its exported summaries, so a
  change to one shows in review.
- **The trust boundary.** Holds trust nothing. Lends trust the checked summaries and the std's
  named claims (rule 9). If either is wrong in production, a copy goes unmarked, or a lent place's
  slot moves under it, which the slot check (rule 5) reports.
- **Test builds assert the guarantee:** each hold records its cause, and `owned()` fails when it
  copies an unbounded node whose extra holder isn't tagged `clone`.

A variable is **flow-only** when nothing but its function's flow reaches it: not a closure's cell,
not a place passed by `&`. A capture by `spawn` at the last use is a move, not a cell. Let-go at
last use (rule 3), `spawn` (rule 6) and lends from a local (rule 5) all use this one predicate.

What the checker finds, as illustration:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is opened later | `let ys = clone(xs)` |
| A call's result, or shared state a call stores an argument in | `clone(firstRow(table))`, `keep(bag, clone(zs))` |
| A closure, a loop, a `const`, a call's argument, while the source is opened | `for x in clone(xs): xs.push(x)` |
| A `let` parameter the callee opens, while the caller still uses the source | `sorted(clone(zs)); print(zs)` |
| A call in progress or a future, while the source is opened | `const f = render(clone(rows)); rows.push(r)` |
| A place passed by `&` to an execution still running | `total(clone(xs))` while `grow(&xs)` runs |
| A read through `->` or of a transient, kept past a call that may open it (rule 7) | `notify(clone(h->items))` |
| Two holders outliving the flow (rule 2) | `b->items = clone(a->items)` |

### 5. `&` refers to the place

§7.3 changes: `&` has one meaning. On a variable, a field path, an element of an `@UnboundedSize`
container or a handle's value (`&sigs`, `&p.items`, `&orders[id]`, `&state->cart`), it is a
reference to that place: the callee changes it in place, and code reading the place during the
call sees the change, as `&` to a variable does today. The copy-in and write-back of elements and
handle values go, and with them their copies.

An element or a handle's value lives in a slot its container or handle can move or remove, so while
one is passed by `&` (**lent**):

> Nothing but the reference may write a path that overlaps the lent place's root path.

That excludes removing its key, a `splice` of its array, replacing the handle's field or the
element, and writing the place through the container. Reads stay allowed. The checker enforces it at
the call, from the callee's writes (rule 7), its other arguments' and the closures it is given:

- **Arguments are evaluated first,** then the place is lent, so
  `groups["a"].push(groups["a"].length())` reads before the lend.
- `state->cart.reset()` is an error naming `reset`'s write of `state->cart`; `addAndLog`, which only
  reads it, is fine. A write to another path (`state->prices`) is fine.
- **Two lends conflict** when their paths may overlap: through one variable, or through the same
  instantiated handle type, with overlapping field paths. `swap(&a[0], &a[1])` is an error, and
  `a.swapAt(0, 1)` is the std's answer.
- **A lend from a local** reaching no cell is excluded only from writes the other arguments and the
  closures given make.
- **A lend rooted at a `&` parameter** records a requirement on that parameter in the summary, as
  the lifetimes summaries already record theirs: which paths the callee it lends to may write,
  which other `&` parameters' lends it overlaps (§7.3 lets one variable be passed by `&` twice, so
  `merge(&a[0], &b[0])` under `both(&orders, &orders)` fails at the call that aliases them), and
  whether the parameter is passed on, whole or a path of it, to a call that may outlive this one.
  Each caller checks the requirement against its own root.
- **No lends to async functions,** as today: an element or a handle's value passed by `&` to an
  async function, directly or through a `&` parameter passed on (`startAudit(self: &Order)` passing
  `&self.lines` to an async `audit`), is a compile error, since the call returns its future before
  the callee ends. The fix is `takeOut(&h->items)` or `replace(&…, with)`, which move the value out,
  or `clone`.
- A call through a function value or `any(Trait)` whose type doesn't say `confined` (rule 7) may
  write anything, so only a local's place may be lent to it.

At run time:

- **A lend starts by finding its slot,** so a missing key panics there, as `op_index` panics today.
- **Releases run when they happen,** as through a `&` to a variable: replacing a `Conn` through a
  lent place disposes the old one at once. A `dispose`'s writes count among the callee's writes.
- **The lend's end checks its slot.** It panics when the slot no longer holds the node the lend last
  stored there: its key removed, or its index shortened or shifted. A reassignment through the `&`
  (`o = Order{}`) or a copy made by copy-on-write stores a new node, which the check follows. The
  check costs a comparison per lend, a hash lookup for a `Map`, and stays in production, where it
  turns a container that a wrong summary or claim let be moved into a panic instead of silent
  damage.
- **A panic mid-lend** leaves the place as the callee left it; in a persistent instance, §12's
  snapshot discards it.

**User containers.** `Indexable` gains an optional requirement, `fn op_modify(self: &Self, k: K,
f: confined fn(&V))`, Swift's `_modify`. A container meeting it has places: `grid[p].push(x)`
lowers to `op_modify(&grid, p, fn(v): v.push(x))`, a lend rooted at a `&` parameter, checked as
above. `Array` and `Map` are specified the same way, their natives meeting it. A container without
it keeps §7.3's copy-in and write-back through `op_index` and `op_setIndex`, whose copy-in is a
second holder like any other (rule 2).

`replace(&x, with)` is Rust's `mem::replace`, and `takeOut(&x)` is `replace(&x, T.default())`;
`takeOut` avoids the std's `slot.take()`, an async wait.

### 6. `let` parameters

A parameter written `let x: T` may be changed, stored or returned by the callee, and, a flow-only
variable like a `let` local, lets go at its last use. To the caller it is a holder like any other
(rule 2): passed a variable's last use, it is the only holder and changes in place; passed a
variable still used afterwards, and opened by the callee, it is a copy event, and the error asks for
`clone`. No variable is "moved", and no use-after-move error exists.

- **It saves real copies.** A borrowed parameter can't change (§6.1), so a callee that changes a
  value takes `let` and changes it in place where the caller passes its last use. An error asking
  for `clone(xs)` of a borrowed parameter in the callee also offers `let xs`.
- **Inside the callee,** a captured `let` parameter is a cell (§6.4). Letting go of it isn't a
  release of anything but the holder (§16).
- **`spawn`** of a flow-only `let`, local or parameter, at its last use captures it by value, not as
  a cell; §7.4's `const` workaround goes.
- **Function types record it,** as `Fn`'s `Args` records `&T` (§6.4): an item is `T`, `let T` or
  `&T`. A function borrowing `T` fits where one taking `let T` is expected, through §6.4's wrapper,
  which lets go of the argument after the call; not the reverse. So `xs.reduce(0, add)` works when
  `reduce` takes `Fn<(let A, T), A, …>`.
- `let`, `confined` and the head words don't tell overloads apart (§6.3); `&` still does.
- **User syntax only.** What a native keeps comes from its summary (`@Keeps`), so `grid[0] = row`
  and `obj.f = row` are judged alike, by rule 2.

### 7. `confined`

A function is **confined** when it writes no shared state that existed before the call: nothing
through `->`, no transient, no cell it didn't create, no release whose `dispose` writes, and every
call it makes, §9.1's implicit calls included, is confined. It may read anything, and write what its
signature shows: its `&` and `let` parameters.

- **Inferred within a package, precisely.** Each summary records which instantiated shared struct
  types (`Shared<Array<Int>>`, not `Shared`) and field paths it may open and write; whether it
  writes transients and older cells; and which function parameters and witnesses it acts through. A
  type parameter (`Shared<T>`) counts as every instantiation unless the call fixes it.
  - A read through `->` of a path kept past a call needs `clone` only when the call may open that
    path: `audit(state->orders)` needs none when `audit` writes only `auditLog`.
  - A lend is checked against these writes (rule 5).
- **Written, as a promise:** `confined fn add(…)`. The checker rejects a body that breaks it. It
  holds apart from calls to the function's own function parameters and to the witnesses of its type
  parameters, which the caller fixes: `confined fn some<T>(self: Array<T>, f: fn(T) -> Bool) ->
  Bool` is confined when its `f` is; taken as a value, its `Writes` joins the promise with theirs at
  the instantiation. It is what another package sees (rule 4), and what code sees where no body is:
  - a trait requirement, which every witness must meet. §8.4's requirements don't carry it: a
    computed index or text (`examples/FormBuilder`'s `GroupScope` tracks reads through a transient)
    is legitimate. A call on a concrete type follows its witness's summary;
  - a function type whose values are stored and called later (`onChange: confined fn()`), or
    called during a lend (`op_modify`'s `f`);
  - an extern (rule 9).

  A call through a function value or `any(Trait)` whose type doesn't say `confined` may write
  anything.
- **In `Fn`, one bundle of effects.** What a function value carries beside its arguments and
  result becomes one parameter: `Fn<takes Args, gives Result, gives E: Effects = DefaultEffects>`.
  - `Effects` is a sealed std trait whose associated types (§8.2) are the fields:
    `type Kind: Persistence`, `type Send: Captures`, `type Writes: Effect`, where the std's `Effect`
    is `Never | SharedState`: none, or any. A bound `E: Effects` admits every bundle. Precise
    per-type and per-path facts live in summaries only, never in types.
  - The std's `EffectsOf<gives K, gives S, gives W>` is its only witness, covariant in each field;
    `DefaultEffects` is `EffectsOf<Never, Captures, SharedState>`, what an unmarked `fn` carries.
    `Kind` and `Send` move into it from proposal 23's `Fn`. §8 gains the rule that a sealed trait
    with one generic witness equals that witness over its associated types, so `E` and
    `EffectsOf<E.Kind, E.Send, E.Writes>` fit each other.
  - Every head word fixes a field: `live`, `sendable` and `inert` as today, `confined fn` for
    `Writes = Never`. Head words combine: `confined sendable fn()`.
  - A wrapper that forwards threads one `E`: `logged<...A, R, E: Effects>(f: Fn<A, R, E>) ->
    Fn<A, R, E>`. One that changes a field uses the std's one-field aliases, `WithKind<E, K>`,
    `WithSend<E, S>` and `WithWrites<E, W>`: `Fn<A, R, WithSend<E, E.Send | Tethered>>`.
  - A head whose mark follows a function argument's (`M fn reduce<…, M: Persistence>(…, f: Fn<…,
    M>)`, 27 in the std) keeps `M` and writes `f: Fn<…, WithKind<DefaultEffects, M>>`; the head word
    `M` names the mark as today.
  - `mock` threads its target's `E`, so a replacement that breaks what callers rely on is a
    compile error in the test.

### 8. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`@UnboundedSize`** on an extern value struct (rule 1).
- **`confined`** on an `extern fn`. The `&` natives of an `@UnboundedSize` struct (`push`,
  `op_setIndex`, `delete`, `op_modify`) are confined; the `dispose`s of what they release are added
  per instantiation.
- **What a native's result holds and what it keeps** come from its summary
  (`declaration-summaries.ts`); without a claim, from its signature, as across packages (rule 4).
  `json.encode` declares that the runtime keeps its result (rule 3).

Test builds check every hold they run into (rule 4).

## Why

- **One event, one fact:** rule 1 says what copies, as the runtime does it; the lifetimes analysis
  derives every second holder from reachability and summaries. No lifetimes, scoped calls,
  `escaping`, moves or type-wide markers.
- **One `&`:** a reference to a place, whatever the place, with one exclusion (writes that move the
  slot) where the place lives in a container. A method on an element costs what its inlined body
  costs, user containers included.
- **Local reasoning across packages:** another package sees signatures and the written `confined`
  only, so a body edit breaks nothing outside its package.
- **Conservative where it must be:** a `clone` the analysis can't prove needless still costs O(1),
  and the prototype counts each kind of conservative demand.
- **One bundle of effects:** `Fn` carries `Kind`, `Send` and `Writes` as one `Effects`, so wrappers
  and `mock` thread one parameter, and a future effect adds a field.

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, counted, let-go at last use |
| Hidden copies | none | bounded nodes only, unless a summary or std claim is wrong |
| Exclusivity | lifetimes on every reference | per call, only writes moving a lent slot |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `confined` |
| Async, closures, transients | rules each | unchanged semantics; the checker demands `clone` |
| A redundant `clone` | a deep copy | a count, and a warning |

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, or crosses a
  recursive type's cycle through, not made by `clone`, is a compile error on the holder's line.
- **Meaning changes for `&` to an element or a handle's value:** code reading the place during the
  call sees the callee's changes, where it saw the old value; a `dispose` of a value replaced
  through it runs at once, where it ran at the write-back. Both now match `&` to a variable.
- A callee writing a path that overlaps a lent place's root, two lends that may overlap, and a lent
  place reaching an async call are errors. A user container meeting `op_modify` has places.
- A call into another package is judged by the callee's signature and `confined`; passing one
  variable by `&` twice to such a function (`mergeInto(&a, &a)`), which §7.3 allows today, is an
  error. Within a package it stays legal where the summary shows no overlapping lends.
- Function types carry `Kind` and `Send` inside `Effects`; a wrapper written with `M` and `S`
  threads one `E` instead.
- A value written in place stops being copied once its other holders let go, including a dead
  variable's.

## Spec changes

- §7.2: copy events, holders, `clone` as the cause, holders outliving the flow, constants among
  them. §7.3: one `&`; lends, the writes they exclude, their requirements; releases at once; the
  slot check; panics mid-lend; `op_modify`; the async ban, through `&` parameters too. §7.4:
  `spawn` of a flow-only `let`.
- §2.2 and the cheat sheet: `confined` and `let` as modifiers. §6.1: `let` parameters. §6.3: `let`,
  `confined` and the head words don't tell overloads apart. §6.4: a `let` parameter is captured as
  a cell; `Fn`'s `let T` items and their fitting; `Fn<Args, Result, E: Effects>` (proposal 23's
  `Fn` reshaped). §8: the sealed single-witness rule. §8.2: requirements written `confined`. §8.4:
  its requirements stay free of it, with the reason; `op_modify`. §9: `confined` beside the marks.
  §13.2: what another package sees of a function.
- §16: holders of `inPlace` values are counted and let go at last use. §18: test builds assert the
  guarantee; `mock` threads its target's `E`. §5.5: `@UnboundedSize` among the std-only
  annotations. §17.2: externs declaring `confined`. §19: `clone`, `replace`, `takeOut`, `swapAt`,
  `Effects`, `EffectsOf`, `Effect`, `DefaultEffects` and the `With…` aliases; the std natives'
  claims.

## Implementation notes

- **`Effects` first.** Bundling `Kind` and `Send` into `Effects` is a structural change to
  proposal 23's `Fn`, made on its own before anything else here: `Fn`, the head words, fitting,
  the wrappers in the std, `mock`.
- **Prototype next.** Extend the lifetimes analysis over the std, the corpus and `examples/` before
  any spec change, and count: the `clone`s it demands, split into precise and conservative ones
  (holders outliving the flow, package boundaries); the lends it rejects, `onCancel` callbacks
  among the causes; the copies `let` parameters save; and the checker's own time on the sweeps,
  since every `inPlace` value becomes relevant.
- **Checker:** the held-read predicate moves to `checker/surface/flow/`; `checker/rules/lifetimes`
  widens to the `inPlace` class; `Summary` gains the opened places, the shared state written, and
  requirements on `&` parameters; package boundaries read signatures, through one function deriving
  the most conservative `Summary` of a signature from `Summary`'s own fields, not a hand-kept list.
- **Lowering:** holds from the shared predicate, claim-free; flow-only `inPlace` variables let go at
  last use (`code-writer.ts`'s pin and take); `&` to an element or a handle's value refers to its
  place, which needs element place steps in the Definition and a format version bump; `op_modify`
  calls for user containers; unbounded literals built fresh.
- **`@UnboundedSize`'s one home** is the annotation: lowering's role checks for arrays and maps
  read it instead of naming them.
- **Runtime and codegen:** a count slot on `inPlace` nodes, replacing today's `WeakMap` counts of
  disposable composites too; `owned` counts instead of sharing the children of a copy for good;
  codegen's `holders.ts` emits let-go and unwinding for `inPlace` registers; the slot check at each
  lend's start and end; in test builds, holds carry their cause. Measure the counting's cost on the
  sweeps.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; code relying on the old value mid-call rewritten; `@UnboundedSize` and `confined` on the
  std's natives; `confined` on exported functions that callers lend into.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible. `clone` keeps
  its name and marks the cause.
- A copy event is a write opening an `@UnboundedSize` node, or crossing a recursive type's cycle,
  through a shared path; no type-wide `Copyable`.
- `&` is one reference to a place, elements and handle values too; only writes that overlap a lent
  place's root are excluded, checked statically from the callee's writes. Reads during the call see
  its changes, and releases run when they happen, as through `&` to a variable today. §7.3's async
  ban stays, and reaches through `&` parameters.
- User containers get places through `op_modify`; `Array` and `Map` are specified through it.
- Runtime holds trust no claim or inferred fact; lends trust checked summaries and the std's
  named claims; test builds assert holds, and the slot check guards lends everywhere.
- Facts are inferred within a package, the std's trusted; across packages they come from
  signatures and the written `confined`, which holds apart from calls to the function's own
  function parameters and witnesses.
- `let` parameters are holders like any other; nothing is moved. A borrowing function fits where an
  owning one is expected, through a wrapper. `let` is user syntax, and `@Keeps` feeds the summaries.
- `confined` (writes no shared state) is the one effect word; `isolated` and `Reads` are gone with
  read-exclusivity. The prelude's former `Confined` is now `Tethered`.
- `Fn` carries one `Effects` bundle (`Kind`, `Send`, `Writes`); `Writes` is none or any in types,
  and precise only in summaries.
- Kept in one proposal, not split.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
