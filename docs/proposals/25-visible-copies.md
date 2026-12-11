---
description: proposal 25 of docs/proposals — visible copies over copy-on-write: the runtime counts holders of copy-on-write values and lets go of them at last use, `clone` is an O(1) share, and the lifetimes analysis rejects every second holder of a value that a write then opens an unbounded (`Array`, `Map`) node through, unless a written `clone` made it; `&` lends an array's, a map's or a handle's place itself, exclusive for the call, checked statically by the root it is lent from; `confined` (writes no shared state) and `isolated` (reaches none) are inferred within a package and written at boundaries; across packages, facts come from signatures; `Fn` carries one `Effects` bundle; owned `let` parameters; read before changing value semantics, `clone`, `&`, parameters, side effects, or how the checker reports copies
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
  unbounded copies visible, and `&` lends a place in place, exclusively for the call.**

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone`
written in the source, and nothing reaches a place while it is lent by `&`,** unless the analysis
or a trusted claim of the std is wrong (rule 4). `clone` marks the cause and costs O(1) (a share);
the copy is paid at the first such write after it, if one comes. Outside the guarantee:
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
print(xs)

let p2 = p                        # p: Point3{x, y, z}
p2.x = 1                          # fine: copies three fields, a bounded node

fn sorted(let xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
const out = sorted(zs)            # zs's last use: moved in, sorts in place, no copy

fn firstRow(rows: Array<Array<Int>>) -> Array<Int>: rows[0]   # its result holds part of rows
const row = firstRow(table)
table[0].push(1)                  # error: row still holds table[0]; write clone(firstRow(table))
print(row)

fn mirror(a: Bag, b: Bag): b->items = a->items                 # error: both outlive the call; write clone(a->items)

fn addLine(self: &Order, l: Line): self.lines.push(l)
orders[id].addLine(l)             # lends orders[id]: in place, no copy
state->cart.addLine(l)            # the same

fn addAndLog(self: &Order, l: Line): { self.lines.push(l); log(state->cart.lines.length()) }
state->cart.addAndLog(l)          # error: addAndLog reads state->cart while it is lent

fn addItem(self: &Order, id: Id): self.lines.push(Line{price: state->prices[id]})
state->cart.addItem(id)           # fine within its package: addItem reads only state->prices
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
  such a `&self` method on it. Which `&` parameters and handle paths a callee opens is a summary
  fact (rule 4); a body that only reassigns (`swap<T>(a: &T, b: &T)`, `h->items = []`) opens
  nothing.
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
value while both holders live. A `clone` the analysis finds unneeded, or of a handle (which shares
the handle, not its state), is a warning.

A **holder** is whatever keeps the value: a variable, a field or element, a closure's cell, a call
in progress, a call's result, a future, a place lent by `&` to an execution still running, a
handle's state, a transient. Every demand is made at the code where the second holder appears.

**A holder that outlives the flow** (a handle's state, a transient, what a call keeps, a future)
has no end the flow can see. A value reaching an unbounded node, given to one while another such
holder keeps it, needs `clone` unconditionally: `b->items = clone(a->items)`. That `clone` is
conservative, never warned as unneeded, and the prototype counts it separately.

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
  constant pool (above), and the runtime's memo of `json.encode`'s results (`WrittenJson`), which a
  keep claim on `encode` declares. A new runtime-side holder of a language value must be added to
  this list.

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
  values reaching a disposable to the `inPlace` class, and `Summary` gains three facts: the `&`
  parameters and handle paths the function opens (rule 1), and the shared state it may write and
  may reach, per instantiated handle type and field path (rule 7). It rejects each second holder a
  copy event meets, unless it came from `clone`, and each lend another access may meet (rule 6).
- **Within a package, facts are inferred from bodies. Across a package boundary (§13.2), a
  function's summary is the most conservative `Summary` its signature allows, narrowed only by its
  written words** (rule 7). One definition, so the default can't drift from what summaries hold:
  - its result may hold every argument whose type can reach the result's, and an async call's
    future holds every by-value argument until it settles (`const done = upload(clone(rows));
    rows.push(r)`);
  - every `&` parameter of a type reaching an unbounded node is opened, and `&` parameters whose
    types may overlap may alias, so their lends conflict at a call passing one place to both
    (`swapFirst(&orders, &orders)`), and by-value arguments may be read from them;
  - releases are those its parameters' types may reach;
  - it may write and reach any shared state, and keep any argument there. `confined` narrows that:
    keeping beyond the call is a write of shared state, so a confined function keeps an argument
    only in its result and its `&` parameters of a type that can hold it (`collect(&acc, xs)` keeps
    `xs` in `acc`), and `validate(xs); xs.push(x)` needs no `clone`. `isolated` narrows reach too.

  So editing a body never changes what another package compiles. The std ships with the toolchain,
  so its summaries are trusted as inferred, and golden tests pin its exported summaries, so a
  change to one shows in review.
- **The trust boundary.** Holds trust nothing. Lends trust the checked summaries and the std's
  named claims (rule 9). If either is wrong in production, a copy goes unmarked, or code reaching a
  lent place sees its current, partly changed value.
- **Test builds assert the guarantee:** each hold records its cause, `owned()` fails when it copies
  an unbounded node whose extra holder isn't tagged `clone`, and reaching a lent place panics. The
  lent flag costs a check on every access, so it stays in test builds; the slot check (rule 6)
  costs one comparison per lend, and stays in production, where it turns a container a wrong
  summary corrupted into a panic at the lend's end, instead of silent damage later.

A variable is **flow-only** when nothing but its function's flow reaches it: not a closure's cell,
not a place lent by `&`. A capture by `spawn` at the last use is a move, not a cell. Let-go at last
use (rule 3), moves (rule 5), `spawn` (rule 8) and free lends (rule 6) all use this one predicate.

What the checker finds, as illustration:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is opened later | `let ys = clone(xs)` |
| A call's result, or shared state a call stores an argument in | `clone(firstRow(table))`, `keep(bag, clone(zs))` |
| A closure, a loop, a `const`, a call's argument, while the source is opened | `for x in clone(xs): xs.push(x)` |
| A call in progress or a future, while the source is opened | `const f = render(clone(rows)); rows.push(r)` |
| A place lent by `&` to an execution still running | `total(clone(xs))` while `grow(&xs)` runs |
| A read through `->` or of a transient, kept past a call that may open it (rule 7) | `notify(clone(h->items))` |
| Two holders outliving the flow (rule 2) | `b->items = clone(a->items)` |

### 5. Moves

A flow-only variable passed to a `let` parameter (rule 8) without `clone` moves, and can't be used
until it is assigned again. Any other variable, a part (`o.items`) or a read through `->` needs
`clone`.

### 6. `&` lends the place

§7.3 gives `&` two meanings, stated together:

- **On a variable or a field path of one** (`&sigs`, `&p.items`), `&` stays a reference to the
  caller's variable, as today: two of them may alias, and async calls may share one.
- **On an element of an `@UnboundedSize` container, or a handle's value** (`&orders[id]`,
  `&state->cart`), `&` **lends the place itself**: the callee changes it in place, with no copy-in,
  no write-back and no second holder. While the call runs, the lend is exclusive.

> While a place is lent, nothing else may reach it.

The checker enforces it at the call. Arguments are evaluated first, then the place is lent, so
`groups["a"].push(groups["a"].length())` reads before the lend. What the callee, its other
arguments and the closures it is given may not reach depends on the lend's **root**:

| Root of the lent place | Reach class | Lendable to |
|---|---|---|
| A flow-only local | none | any callee |
| A closure's cell | `Cells` | a callee reaching no cell, and given no closure capturing it |
| A transient | `Transients` | a callee reaching no transient |
| A handle's state | its instantiated type and field path | a callee not reaching that type and path |
| A `&` parameter | the caller's root | as that root allows, checked at each caller |

- **A lend rooted at a `&` parameter** records a requirement on that parameter in the summary, as
  the lifetimes summaries already record theirs: what the callee it lends to may reach, which
  closures it is given, which other `&` parameters' lends it overlaps, and which `&` parameters
  its by-value arguments are read from (`a[0].absorb(b)`). Each caller checks the
  requirement against its own root, up to a flow-only local, a cell, a transient or a handle.
  So `self.lines[i].applyDiscount()`, reading `cfg->`, is fine inside a `&self` method called on a
  local, and an error when that method is called on `cfg->order`. Across a package boundary, a
  `&` parameter with no written `isolated` on the function carries the strictest requirement.
- **Aliased `&` parameters.** §7.3 lets one variable be passed by `&` twice, so two `&` parameters
  may be one root. Lends through both that may overlap (`merge(&a[0], &b[0])`) record that pair as
  a requirement; `both(&orders, &orders)` then fails at the call that aliases them.
- A call through a function value or `any(Trait)` whose type doesn't say `isolated` (rule 7) may
  reach anything, so only a flow-only local's place may be lent to it.
- `state->cart.addAndLog(l)` is an error naming the read of `state->cart`; `state->cart.addItem(id)`,
  reading `state->prices`, is fine.
- **Two lends conflict** when their paths may overlap: through one variable, or through the same
  instantiated handle type, with overlapping field paths. `swap(&a[0], &a[1])` is an error, and
  `a.swapAt(0, 1)` is the std's answer.

What a lend does at run time, stated directly:

- **Releases through a lent place wait.** A counted value released through a lent place, by a
  write through it (`op_setIndex` replacing a `Conn`) or moved out of it (`replace`, `take`) and
  released during the lend, is disposed when the outermost lend containing that place ends. The
  frame that made that lend holds them, so unwinding releases them too. No such `dispose` reaches a
  lent place, so the natives' `isolated` claims (rule 9) hold.
  - A deferred `dispose` counts, with its type's reach, as an effect of the function where the
    lend ends, so the lends around that one see it.
  - Cost: a loop replacing disposables inside one lend keeps them until it ends; write the loop
    over a local and store it once. The prototype measures how often it happens.
  - Every other release, a callee's own local, an unrelated nested lend's, runs as today.
- **The lend's end checks its slot.** It panics when the slot no longer holds the node the lend last
  stored there: its key removed, or its index shortened or shifted by a `splice`. A reassignment
  through the `&` (`o = Order{}`) or a copy made by copy-on-write stores a new node, which the check
  follows.
- **A panic mid-lend** leaves the place as the callee left it; in a persistent instance, §12's
  snapshot discards it.

What stays from §7.3:

- **No lends to async functions.** Passing an element or a handle's value by `&` to an async
  function stays a compile error: the call returns its future before the callee ends. The fix is
  `take(&h->items)` or `replace(&…, with)`, which move the value out, or `clone`.
- **A user `Indexable` container** has no place to lend: its elements are `op_index` and
  `op_setIndex` calls. `&` to one of its elements keeps §7.3's copy-in and write-back, whose
  copy-in is a second holder like any other (rule 2): where the callee opens it, the error offers
  `take` or `clone`. Named places for user containers are future work.

`replace(&x, with)` is Rust's `mem::replace`, and `take(&x)` is `replace(&x, T.default())`.

### 7. `confined` and `isolated`

Two facts, one about writes and one about reach:

- A function is **confined** when it writes no shared state: nothing through `->`, no transient, no
  captured `let`'s cell, no release whose `dispose` writes, and every call it makes, §9.1's implicit
  calls included, is confined. It may read anything, and write what its signature shows: its `&`
  and `let` parameters.
- A function is **isolated** when it also *reads* no shared state: it reaches nothing but its
  arguments. Isolated implies confined.

- **Inferred within a package, precisely.** Each summary records which instantiated shared struct
  types (`Shared<Array<Int>>`, not `Shared`) and field paths it may open, write and read; whether it
  touches transients and cells; and which function parameters and witnesses it acts through. A
  type parameter (`Shared<T>`) counts as every instantiation unless the call fixes it.
  - A read through `->` of a path kept past a call needs `clone` only when the call may open that
    path: `audit(state->orders)` needs none when `audit` writes only `auditLog`.
  - A place may be lent only as rule 6's table allows.
- **Written, as promises:** `confined fn add(…)`, `isolated fn addLine(self: &Order, l: Line)`. The
  checker rejects a body that breaks the word. A written promise holds apart from calls to the
  function's own function parameters and to the witnesses of its type parameters, which the caller
  fixes: `confined fn some<T>(self: Array<T>, f: fn(T) -> Bool) -> Bool` is confined when its `f`
  is. Taken as a value, such a function's `Writes` and `Reads` join the promise with its function
  parameters' and witnesses' at the instantiation. They are what another package
  sees (rule 4), and what code sees where no body is:
  - a trait requirement, which every witness must meet. §8.4's requirements carry neither word: a
    computed index or text (`examples/FormBuilder`'s `GroupScope` tracks reads through a transient)
    is legitimate. A call on a concrete type follows its witness's summary; a call through
    `any(Comparable)` may reach anything, so `state->items.sort()` over one needs `take` or
    `clone`;
  - a function type whose values are stored and called later (`onChange: confined fn()`), or
    called while a place is lent (`update(self: &Model, f: isolated fn(&Item))`);
  - an extern (rule 9).

  A call through a function value or `any(Trait)` whose type says neither word may write and reach
  anything.
- **In `Fn`, one bundle of effects.** What a function value carries beside its arguments and
  result becomes one parameter: `Fn<takes Args, gives Result, gives E: Effects = DefaultEffects>`.
  - `Effects` is a sealed std trait whose associated types (§8.2) are the fields:
    `type Kind: Persistence`, `type Send: Captures`, `type Writes: Effect`, `type Reads: Effect`,
    where the std's `Effect` is `Never | SharedState`: none, or any. A bound `E: Effects` admits
    every bundle. Precise per-type and per-path facts live in summaries only, never in types.
  - The std's `EffectsOf<gives K, gives S, gives W, gives R>` is its only witness, covariant in each
    field, so `E` is always `EffectsOf<E.Kind, E.Send, E.Writes, E.Reads>`. `DefaultEffects` is
    `EffectsOf<Never, Captures, SharedState, SharedState>`, what an unmarked `fn` carries. `Kind`
    and `Send` move into it from proposal 23's `Fn`.
  - Every head word fixes fields: `live`, `sendable` and `inert` as today, `confined fn` for
    `Writes = Never`, `isolated fn` for both `Never`. Head words combine: `confined sendable fn()`.
  - A wrapper that forwards threads one `E`: `logged<...A, R, E: Effects>(f: Fn<A, R, E>) ->
    Fn<A, R, E>`. One that changes a field uses the std's one-field aliases, `WithKind<E, K>`,
    `WithSend<E, S>`, `WithWrites<E, W>` and `WithReads<E, R>`:
    `Fn<A, R, WithSend<E, E.Send | Tethered>>`.
  - `mock` threads its target's `E`, so a replacement that breaks what callers rely on is a
    compile error in the test.
  - Two overloads differing only in `confined` or `isolated` clash, as marks do (§6.3).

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
  argument. The error where they differ offers the wrapping lambda
  (`fn(let x): f(x)`). Modes don't tell overloads apart (§6.3).
- **User syntax only.** What a native keeps comes from its summary (`@Keeps`), so `grid[0] = row`
  and `obj.f = row` are judged alike, by rule 2.

### 9. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`@UnboundedSize`** on an extern value struct (rule 1).
- **`confined` or `isolated`** on an `extern fn`. The `&` natives of an `@UnboundedSize` struct
  (`push`, `op_setIndex`, `delete`) are `isolated` apart from the `dispose`s of what they release,
  which rule 6 defers and the analysis adds per instantiation.
- **What a native's result holds and what it keeps** come from its summary
  (`declaration-summaries.ts`); without a claim, from its signature, as across packages (rule 4).
  `json.encode` declares that the runtime keeps its result (rule 3).

Test builds check every claim they run into (rule 4).

## Why

- **One event, one fact:** rule 1 says what copies, as the runtime does it; the lifetimes analysis
  derives every second holder from reachability and summaries. No lifetimes, scoped calls,
  `escaping` or type-wide markers.
- **Encapsulation is free:** `&` lends in place, so a method on an element costs what its inlined
  body costs, and its exclusivity is a compile-time error, not a crash.
- **Local reasoning across packages:** another package sees signatures and written promises only,
  so a body edit breaks nothing outside its package.
- **Conservative where it must be:** a `clone` the analysis can't prove needless still costs O(1),
  and the prototype counts each kind of conservative demand.
- **One bundle of effects:** `Fn` carries `Kind`, `Send`, `Writes` and `Reads` as one `Effects`,
  so wrappers and `mock` thread one parameter, and a future effect adds a field.

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, counted, let-go at last use |
| Hidden copies | none | bounded nodes only, unless a summary or std claim is wrong |
| Exclusivity | lifetimes on every reference | per call, by the lent place's root |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `confined` and `isolated` |
| Async, closures, transients | rules each | unchanged semantics; the checker demands `clone` |
| A redundant `clone` | a deep copy | a count, and a warning |

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, not made by
  `clone`, is a compile error that says where `clone` goes; the language server inserts it.
- `&` to an element of an array or a map, or to a handle's value, changes it in place, exclusively.
  A callee that may reach the lent place's root, and two lends that may overlap, are errors. Code
  reading the container mid-call, which saw the old value, no longer compiles. A user `Indexable`
  container's elements keep copy-in, and no `&` place goes to an async function, as today.
- A `dispose` of a value released through a lent place runs when the outermost lend containing it
  ends; every other release runs as now.
- A flow-only variable passed to a `let` parameter, or spawned, without `clone` can't be used until
  assigned again.
- A call into another package is judged by the callee's signature and written promises; an
  exported `&self` method that callers lend handle state to is written `isolated`.
- Passing one variable by `&` twice to a function of another package (`mergeInto(&a, &a)`), which
  §7.3 allows today, is an error: its signature can't show the two aren't lent from. Within a
  package, it stays legal where the callee's summary shows no overlapping lends.
- Function types carry `Kind` and `Send` inside `Effects`; a wrapper written with `M` and `S`
  threads one `E` instead.
- A value written in place stops being copied once its other holders let go, including a dead
  variable's.

## Spec changes

- §7.2: copy events, holders, `clone` as the cause, holders outliving the flow. §7.3: `&`'s two
  meanings; lends, their roots and exclusivity; releases through a lent place; the slot check;
  panics mid-lend; user `Indexable` copy-in and the async ban stay. §7.4: `spawn` moves a flow-only
  `let`.
- §2.2 and the cheat sheet: `confined`, `isolated` and `let` as modifiers. §6.1: `let` parameters.
  §6.3: modes and the two words don't tell overloads apart. §6.4: a `let` parameter is captured as
  a cell; `Fn`'s `let T` items; `Fn<Args, Result, E: Effects>` (proposal 23's `Fn` reshaped). §8.2:
  requirements written with the two words. §8.4: its requirements stay free of them, with the
  reason. §9: the two words beside the marks. §13.2: what another package sees of a function.
- §16: holders of `inPlace` values are counted and let go at last use; a move isn't a release. §18:
  test builds assert the guarantee and lends; `mock` threads its target's `E`. §5.5:
  `@UnboundedSize` among the std-only annotations. §17.2: externs declaring the two words. §19:
  `clone`, `replace`, `take`, `swapAt`, `Effects`, `EffectsOf`, `Effect`, `DefaultEffects` and the
  `With…` aliases; the std natives' claims.

## Implementation notes

- **`Effects` first.** Bundling `Kind` and `Send` into `Effects` is a structural change to
  proposal 23's `Fn`, made on its own before anything else here: `Fn`, the head words, fitting,
  the wrappers in the std, `mock`.
- **Prototype next.** Extend the lifetimes analysis over the std, the corpus and `examples/` before
  any spec change, and count: the `clone`s it demands, split into precise and conservative ones
  (holders outliving the flow, package boundaries); the lends it rejects, `onCancel` callbacks
  among the causes; the deferred disposes; the copies `let` parameters save. Those counts are the
  proposal's real cost and benefit.
- **Checker:** the held-read predicate moves to `checker/surface/flow/`; `checker/rules/lifetimes`
  widens to the `inPlace` class; `Summary` gains the opened places, the shared state written and
  read, and requirements on `&` parameters' lends; package boundaries read signatures, through one function deriving the most conservative `Summary` of a signature from `Summary`'s own fields, not a hand-kept list.
- **Lowering:** holds from the shared predicate, claim-free; flow-only `inPlace` variables let go at
  last use (`code-writer.ts`'s pin and take); `&` to an array's, a map's or a handle's place
  becomes a lend, which needs element place steps in the Definition and a format version bump;
  unbounded literals built fresh.
- **`@UnboundedSize`'s one home** is the annotation: lowering's role checks for arrays and maps
  read it instead of naming them.
- **Runtime and codegen:** a count slot on `inPlace` nodes, replacing today's `WeakMap` counts of
  disposable composites too; `owned` counts instead of sharing the children of a copy for good;
  codegen's `holders.ts` emits let-go and unwinding for `inPlace` registers; a per-lend list of
  deferred releases, held by its frame; the slot check at each lend's end; in test builds, holds
  carry their cause and lent places a flag. Measure the counting's cost on the sweeps.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; code reading a container mid-call rewritten; `@UnboundedSize`, `confined` and `isolated`
  on the std's natives; `isolated` on exported `&self` methods that callers lend into.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible. `clone` keeps
  its name and marks the cause.
- A copy event is a write opening an `@UnboundedSize` node through a shared path; no type-wide
  `Copyable`.
- `&` lends an array's, a map's or a handle's place in place, exclusive for the call, checked
  statically by the lent place's root; not Swift's runtime check, nor §7.3's copy-in. The lend's
  meaning is stated directly: every release through a lent place waits for the outermost lend's
  end, with no per-lend tags: a tag that disposes at once needs a flow-sensitive checker fact to
  match it, or the lend checks turn unsound or reject `state->cart.swapConn()`; looping over a local
  avoids the cost. §7.3's async ban stays.
- Runtime holds trust no claim or inferred fact; lends trust checked summaries and the std's
  named claims; test builds assert both.
- Facts are inferred within a package, the std's trusted; across packages they come from
  signatures and the written `confined` and `isolated`, which hold apart from calls to the
  function's own function parameters.
- `let` parameters own their argument, and the callee lets go of it; they are user syntax, and
  `@Keeps` feeds the summaries.
- `confined` (writes no shared state) and `isolated` (reaches none) keep their names. The prelude's
  former `Confined` is now `Tethered`.
- `Fn` carries one `Effects` bundle (`Kind`, `Send`, `Writes`, `Reads`); `Writes` and `Reads` are
  none or any in types, and precise only in summaries.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
