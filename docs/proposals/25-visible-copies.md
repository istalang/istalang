---
description: proposal 25 of docs/proposals — visible copies over copy-on-write: the runtime counts holders of copy-on-write values and lets go of them at last use, `clone` is an O(1) share, and the lifetimes analysis rejects every second holder of a value that a write then opens an unbounded (`Array`, `Map`) node through, unless a written `clone` made it; runtime holds and moves never trust a claim; `&` keeps copy-in/out semantics, moving only into natives that can't observe the container; `confined` (writes no shared state) is inferred per handle type and written where no body is seen; owned `let` parameters; read before changing value semantics, `clone`, `&`, parameters, side effects, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [proposal, language, values, copy-on-write, clone, effects]
---

# Proposal: visible copies

**Motivation.**
- Today a write copies a value wherever something else still holds it (§7.2,
  `docs/arch/definition.md` Places), so a reader can't tell which line pays for a copy.
- Making copies explicit through static ownership, as Rust and Hylo do, takes a rule for every
  feature that can alias a value: closures, handles, async calls, `&`, transients. This proposal
  keeps the goal and leaves soundness to the runtime. **Copy-on-write stays the runtime, and the
  checker only makes its unbounded copies visible.**

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone`
written in the source,** unless a trusted claim of the std is wrong, which costs a hidden copy,
never meaning (rule 9). `clone` costs O(1) (a share); the copy happens at the first such write
after it, if one comes. Outside the guarantee:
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

fn keep(bag: Bag, xs: Array<Int>): bag->items = xs             # Bag is a shared struct
keep(bag, zs)
zs.push(7)                        # error: bag still holds zs; write keep(bag, clone(zs))

groups["a"].push(i)               # push can't observe groups: moved, in place
groups["a"].appendLength()        # error: a user callee opens the copied-in value; write take or clone
```

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each
shared node on its path, and each copy costs that node's width. Only a node of an extern value
struct declared **`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width:

> A write is a **copy event** when it opens an unbounded node through a path on which some node
> has a second holder.

- **Opening** a node: assigning into it (`x.items[0] = 1`), passing it or a place inside it by `&`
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

### 3. The runtime: counts, and let-go at last use

- **Counts.** Today a copy-on-write value is marked shared for good once it has a second holder
  (`runtime/run/holders/lifetimes.ts`), so a copy, once shared, is copied at every later write.
  Holders of every value of the `inPlace` lifetime class (`lifetimeOf`: structs, tuples, closures,
  arrays and maps) are counted instead, as disposable ones already are: a value is changed in place
  while its count is one. Counting only arrays and maps would leave a struct above one sticky, and
  copying the struct shares the array again. Counts are plain integers: an instance runs on one
  thread (§15).
- **Let-go at last use.** Lowering holds a variable until its block ends, so `let ys = xs` leaves
  two holders even when `xs` is dead. A **flow-only** variable (rule 4) of the `inPlace` class
  lets go at its last use instead: such values reach no disposable, so letting go early can't be
  observed. A variable in a closure's cell, or lent by `&` to an execution, isn't flow-only and
  keeps its holder.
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

### 4. Two readers, two levels of trust

The rule that keeps "a wrong claim costs a copy, never meaning" true by construction:

> **Runtime holds and moves never trust a claim or an inferred fact.** Summaries and claims decide
> only diagnostics.

- **The checker** extends the lifetimes analysis (`checker/rules/lifetimes`), which already
  summarizes, per function and bottom-up, what reaches what (`effects`, fed by `@Keeps`), what a
  result and a future hold, unseen code and the functions it calls. Its relevance widens from
  values reaching a disposable to the `inPlace` class, and `Summary` gains two facts: the
  `&` parameters the function opens (rule 1), and the handle types it writes (rule 7). It rejects each second holder a copy event meets, unless it came from `clone`, and says
  where the `clone` goes.
- **Lowering** keeps its claim-free held reads (`held-reads.ts`: anything that runs code may change
  a root other code reaches), and decides let-go and moves from the flow and from signatures alone.
- **The runtime asserts the guarantee** in test builds and on the sweeps: each hold records its
  cause, and `owned()` fails when it copies an unbounded node whose extra holder isn't tagged
  `clone`. That is the end-to-end check of both readers.

A variable is **flow-only** when nothing but its function's flow reaches it: not a closure's cell,
not a place lent by `&`. Let-go at last use (rule 3), moves (rule 5) and `spawn` (rule 8) all use
this one predicate.

What the checker finds, as illustration:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is opened later | `let ys = clone(xs)` |
| A call's result, or shared state a call stores an argument in | `clone(firstRow(table))`, `keep(bag, clone(zs))` |
| A closure, a loop, a `const`, a call's argument, while the source is opened | `for x in clone(xs): xs.push(x)` |
| A call in progress or a future, while the source is opened | `const f = render(clone(rows)); rows.push(r)` |
| A place lent by `&` to an execution still running | `total(clone(xs))` while `grow(&xs)` runs |
| A read through `->` or of a transient, kept past a call that may write it (rule 7) | `notify(clone(h->items))` |

### 5. Moves

A flow-only variable passed to a `let` parameter (rule 8) without `clone` moves, and can't be used
until it is assigned again. Any other variable, a part (`o.items`) or a read through `->` needs
`clone`.

### 6. `&` to an element or a handle's value

§7.3's semantics stay: an element or a handle's value passed by `&` is copied into a cell, and
during the call the container or the handle still holds the old value. So the container is a
second holder, and a callee that opens the cell makes a copy event, judged as any other (rule 2).

- **The move.** When the callee's signature shows it can't observe the container, lowering moves
  instead: the value is taken out, changed in place, and put back, and there is no second holder.
  The callee can't observe it when it is a native with no function parameter and no witness, and
  the container's elements reach no disposable (a native releasing one, `splice` or `setEntry`,
  would run a `dispose`). This covers `groups["a"].push(i)` and the std's `self->waiting.push(…)`.
  A map entry keeps its position while taken out.
- **Otherwise** the error offers the fixes that apply: `take(&groups["a"])` or
  `replace(&groups["a"], with)`, which move the value out and visibly leave a default or the given
  value in the container meanwhile, and `clone(groups["a"])`, which copies. `replace` is a std
  function, Rust's `mem::replace`, and `take(x)` is `replace(x, T.default())` where `T: Default`.
- **Test builds never move:** a mock may replace any function (§18). They copy as §7.3 says; the
  checker's verdicts are the same, only the cost differs.

### 7. `confined`

A function is **confined** when it writes no shared state: nothing through `->`, no transient, no
captured `let`, no release whose `dispose` writes, and every call it makes, §9.1's implicit calls
included, is confined. It may read anything, and write what its signature shows: its `&` and `let`
parameters. No write the signature doesn't show.

- **Inferred, per handle type.** Each function's summary records which shared struct types it may
  write, whether it writes transients, and which function parameters and witnesses it writes
  through. A read through `->` of a `T` kept past a call needs `clone` only when the call may write
  a `T`; so `audit(state->orders)` needs none when `audit` writes only `auditLog`. A read of a
  transient kept past a call needs `clone` when the call may write a transient.
- **Written to pin it:** `confined fn add(self: &Array<Int>, x: Int)`. The checker rejects a body
  that writes shared state, so an edit can't change what callers rely on. A caller in another
  module relying on an unpinned one gets a warning naming the function to pin.
- **Written where no body is seen,** as a promise at the boundary:
  - a trait requirement, which every witness must meet, so a witness can't, say, cache through a
    handle. §8.4's read requirements are confined: `Indexable`'s `op_index`, `Comparable`'s,
    `Stringable`'s `toString`, and the arithmetic operators'; `IndexAssignable`'s `op_setIndex`
    isn't, so a handle-backed container stays possible;
  - a function type whose values are stored and called later (`onChange: confined fn()`);
  - an extern (rule 9).

  A call through a function value or `any(Trait)` whose type doesn't say `confined`, other than a
  parameter the summary follows, may write anything.
- **In `Fn`:** a fifth parameter, `gives Writes = SharedState`, covariant like `Kind` and `Send`
  (proposal 23): the set of shared struct types the function may write, `SharedState`, a std marker
  standing for every one, by default. `confined fn` is sugar for `Writes = Never`. Higher-order wrappers thread it as they
  thread `M` and `S` (`logged<…, M, S, W>`), or wrapping erases it. Two overloads differing only in
  `confined` clash, as marks do (§6.3).
- **A wrong claim costs a copy, never meaning:** it only relaxes a `clone` of a read, and no runtime
  hold trusts it (rule 4).

### 8. Owned parameters: `let`

A parameter written `let x: T` is owned: the callee may change it, store it or return it. Passing
it a flow-only variable moves it (rule 5); anything else needs `clone` unless it is a new value. A
method taking `let self` moves its receiver, and the error for a later use quotes the method's
head.

- **It saves real copies.** A borrowed parameter is always shared with its caller, so changing a
  `clone` of it copies. A `let` parameter given a last use is the only holder, and changes in
  place. An error asking for `clone(xs)` of a borrowed parameter also offers `let xs`.
- **Inside the callee,** a `let` parameter is a variable like a `let` local: captured, it is a cell
  (§6.4). Moving it out isn't a release (§16).
- **`spawn`** moves a flow-only `let`, local or parameter, at its last use; §7.4's `const`
  workaround goes.
- **Function types record it,** as `Fn`'s `Args` records `&T` (§6.4): an item is `T`, `let T` or
  `&T`. A moved argument stays held by the call until it returns, and a callee that keeps it takes
  its own holder, so a function borrowing `T` fits where one taking `let T` is expected; not the
  reverse. Modes don't tell overloads apart (§6.3).
- **User syntax only.** What a native keeps comes from its summary (`@Keeps`), so `grid[0] = row`
  and `obj.f = row` are judged alike, by rule 2.

### 9. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`@UnboundedSize`** on an extern value struct (rule 1).
- **`confined`**, or the handle types it writes, on an `extern fn` (rule 7).
- **What a native's result holds and what it keeps** come from its summary
  (`declaration-summaries.ts`); without a claim, it may hold and keep every argument.

Claims feed only the checker (rule 4), so a wrong one costs a hidden copy, which the test-build
assertion reports.

## Why

- **One event, one fact:** rule 1 says what copies, as the runtime does it; the lifetimes analysis
  derives every second holder from reachability and summaries. No exclusivity, scoped calls,
  `escaping`, special containers or type-wide markers.
- **Soundness from the runtime, by construction:** holds and moves trust nothing (rule 4), so
  imprecision or a wrong claim costs a copy, and the assertion finds it.
- **Promises where no body is seen:** `confined` is inferred everywhere else, and written only at
  boundaries: traits, stored callbacks, externs, and pinned APIs.
- **Precision is the point:** `clone` marks where a copy happens, so the analysis demands it only
  at a real copy event, per handle type, and warns on one that isn't needed.

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, counted, let-go at last use |
| Hidden copies | none | bounded nodes only, unless a std claim is wrong |
| Soundness from | a static rule per aliasing feature | the runtime |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `confined` at boundaries |
| Async, closures, `&`, transients | rules each | unchanged semantics; the checker demands `clone` |
| A redundant `clone` | a deep copy | a count, and a warning |

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, not made by
  `clone`, is a compile error that says where `clone` goes; the language server inserts it.
- A flow-only variable passed to a `let` parameter, or spawned, without `clone` can't be used until
  assigned again.
- `&` to an element or a handle's value whose callee opens it is an error, unless the callee is a
  native that can't observe the container; then it changes the value in place.
- A trait requirement or function type written `confined` rejects witnesses and values that write
  shared state.
- A value written in place stops being copied once its other holders let go, including a dead
  variable's.
- No program changes meaning. Which programs compile, and what they cost, change.

## Spec changes

- §7.2: copy events, holders, `clone`. §7.3: copy-in moves into natives that can't observe it, and
  is otherwise a second holder. §7.4: `spawn` moves a flow-only `let`.
- §2.2 and the cheat sheet: `confined` and `let` as modifiers. §6.1: `let` parameters. §6.3: modes
  and `confined` don't tell overloads apart. §6.4: a `let` parameter is captured as a cell; `Fn`'s
  `let T` items, its `Writes` parameter, `confined fn`, wrappers threading `W`. §8.2: confined
  requirements and their witnesses. §8.4: the confined read requirements, each with its reason;
  the cursor holds its sequence. §9: `confined` beside the marks.
- §16: holders of `inPlace` values are counted and let go at last use; a move isn't a release. §18:
  test builds never move, and assert the guarantee. §5.5: `@UnboundedSize` among the std-only
  annotations. §17.2: externs declaring `confined`. §19: `clone`, `replace`, `take`; the std
  natives' claims.

## Implementation notes

- **Prototype first.** Extend the lifetimes analysis over the std and the corpus before any spec
  change, and count the `clone`s it demands, and the copies `let` parameters save. Those counts are
  the proposal's real cost and benefit.
- **Checker:** `checker/rules/lifetimes` widened to the `inPlace` class; `Summary` gains the opened
  `&` parameters and the written handle types.
- **Lowering:** `held-reads.ts` stays claim-free; flow-only `inPlace` variables let go at last use
  (`code-writer.ts`'s pin and take); a `&` element moved into a native is taken out and put back, a
  map entry in place.
- **`@UnboundedSize`'s one home** is the annotation: lowering's role checks for arrays and maps
  read it instead of naming them.
- **Runtime and codegen:** `owned` counts instead of sharing the children of a copy for good;
  codegen's `holders.ts` emits let-go and unwinding for `inPlace` registers; holds carry their
  cause for the test-build assertion. Measure the counting's cost on the sweeps.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; `@UnboundedSize` and `confined` on the std's natives; `confined` on §8.4's read
  requirements; `W` through the std's higher-order wrappers.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible.
- A copy event is a write opening an `@UnboundedSize` node through a shared path; no type-wide
  `Copyable`.
- Runtime holds and moves trust no claim or inferred fact; summaries and claims decide only
  diagnostics.
- `let` parameters own their argument; they are user syntax, and `@Keeps` feeds the summaries.
- `&` keeps §7.3's copy-in and copy-out; lowering moves only into natives whose signature shows they
  can't observe the container, and never in test builds.
- `confined` means no shared state written beyond the signature; inferred per handle type, and
  written to pin a body and where no body is seen. The prelude's former `Confined` is now
  `Tethered`.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
