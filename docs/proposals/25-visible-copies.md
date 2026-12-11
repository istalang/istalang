---
description: proposal 25 of docs/proposals — visible copies over copy-on-write: the runtime counts holders of in-place values and lets go of them at last use, `clone` is an O(1) share, and one new flow analysis rejects every second holder of a value that a write then opens an `Array` or `Map` node through, unless a written `clone` made it; `&` keeps copy-in/out semantics but moves into callees that reach only their arguments; `confined` (writes no shared state) is inferred and written where no body is seen; owned `let` parameters; read before changing value semantics, `clone`, `&`, parameters, side effects, or how the checker reports copies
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
written in the source,** unless a trusted claim of the std is wrong (rule 9). `clone` costs O(1)
(a share); the copy happens at the first such write after it, if one comes. Outside the guarantee:
a write copying a bounded node (a struct's fields), and building a new value (a literal, a spread,
a slice, a call, an implicit conversion such as `Array<Int>` to `Array<Int?>`, §6.3).

Section numbers refer to `docs/spec/`.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: xs is pushed to later; write clone(xs)
let ys = clone(xs)                # O(1): shares
ys.push(4)                        # copies here, caused by the clone above
xs.push(5)                        # xs is the only holder left: in place

let b2 = b
b2.count += 1                     # fine: copies Bag's fields, not its items

fn sorted(let xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
const out = sorted(load())        # moved in: sorts in place, no copy

fn firstRow(rows: Array<Array<Int>>) -> Array<Int>: rows[0]   # its result holds part of rows
const row = firstRow(table)
table[0].push(1)                  # error: row still holds table[0]; write clone(firstRow(table))

fn keep(bag: Bag, xs: Array<Int>): bag->items = xs             # keeps xs in bag
keep(bag, ys)
ys.push(6)                        # error: bag still holds ys; write keep(bag, clone(ys))

groups["a"].push(i)               # push reaches only its arguments: moved, in place
groups["a"].appendLength()        # error: appendLength reads registry->…; write clone, or take
```

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each
shared node on its path, and each copy costs that node's width. Only a node of an **in-place**
type, an extern value struct declared `@InPlace` (`Array`, `Map`, a future `Set`), has unbounded
width. So:

> A write is a **copy event** when it opens an in-place node through a path on which some node has
> a second holder.

- **Opening** a node: assigning into it (`x.items[0] = 1`), passing it or a place inside it by `&`
  (`x.items.push(1)`), calling a `&self` method on it. A `&` to a value whose type is a type
  parameter may open any node inside it.
- **Not opening:** reassigning a variable (`x = …`) or a handle's field (`h->f = []`), which lets go
  of the old value, and writing a bounded field (`b.count += 1`), which copies the fields of the
  nodes above it.
- `@InPlace` says that natives change the struct's values in place. `String` isn't: no native
  changes one, so no write copies it.

### 2. Holders and `clone`

> A value may have any number of holders, or one through which writes open its in-place nodes. A
> second holder, live while such a write happens through another, must come from a written
> `clone`.

`clone(x)` returns a value equal to `x` as a new holder of it: an O(1) share, a prelude function
known by name. A `clone` the analysis finds unneeded, or of a handle (which shares the handle, not
its state), is a warning.

A **holder** is whatever keeps the value: a variable, a field or element, a closure's cell, a call
in progress, a call's result, a future, a place lent by `&` to an execution still running, a
handle's state, a transient. Every demand is made at the code where the second holder appears.

### 3. The runtime: counts, and let-go at last use

- **Counts.** Today a value changed in place is marked shared for good once it has a second holder
  (`runtime/run/holders/lifetimes.ts`), so a copy, once shared, is copied at every later write.
  Holders of in-place values are counted instead, as disposable ones already are: a value is
  changed in place while its count is one. Counts are plain integers: an instance runs on one
  thread (§15).
- **Let-go at last use.** Lowering holds a variable until its block ends, so `let ys = xs` leaves
  two holders even when `xs` is dead. A variable of the in-place lifetime class lets go at its last
  use instead: such values reach no disposable, so letting go early can't be observed. Counted
  values keep block-scoped release (§16). The runtime's holders then match the checker's liveness.

The sticky mark could only fail safe; a count that is too low writes in place where another holder
sees it. Each path keeps the counts exact, with its check:

- **Compiled code** (registers, frames, captures, async frames): the Definition verifier balances
  in-place holds, as it balances disposable ones.
- **Natives** (`adopt`, `keepItems`, the host boundary's frozen copies) and **snapshot restore**,
  which rebuilds counts that aren't persisted: a property test recounts the heap after each native
  over arbitrary values, and after a restore.
- **The constant pool** is shared by every instance: its values stay marked shared for good. A
  literal whose holder opens it is built fresh, so its cost shows on its own line.

### 4. One analysis, two readers

A new flow analysis over the flow IR derives every second holder from one fact: what each place
may be reached through (variables, cells, `&` places, lent places, handle state, transients), plus
callee summaries for what a call's result holds and what the call keeps (`@Keeps` feeds them for
natives). Lowering's held reads (`held-reads.ts`), which decide whether a temporary holds, become
one of its cases.

- **The checker** rejects each second holder a copy event meets, unless it came from `clone`, and
  says where the `clone` goes.
- **Lowering** places holds exactly there, and tags each with its cause: a `clone`, or a hold no
  copy event meets.
- **The Definition verifier** fails a hold tagged unmet that a copy event then meets. It checks
  tags, with no analysis of its own.

What it finds, as illustration:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is opened later | `let ys = clone(xs)` |
| A call's result, or shared state a call stores an argument in | `clone(firstRow(table))`, `keep(bag, clone(ys))` |
| A closure, a loop, a `const`, a call's argument, while the source is opened | `for x in clone(xs): xs.push(x)` |
| A place lent by `&` to an execution still running | `total(clone(xs))` while `grow(&xs)` runs |
| A read through `->` or of a transient kept past a call that isn't confined (rule 7) | `notify(clone(h->items))` |

**An async call not awaited in its statement** may outlive the function, so it takes its
arguments that reach an in-place node as `let` (rule 8).

### 5. Moves

A variable moves (is passed to a `let` parameter, rule 8, without `clone`) only when nothing but
the flow reaches it: not a closure's cell, not a place lent by `&`. Any other variable, a part
(`o.items`) or a read through `->` needs `clone`. A moved variable can't be used afterwards.

### 6. `&` to an element or a handle's value

§7.3's semantics stay: an element or a handle's value passed by `&` is copied into a cell, and
during the call the container or the handle still holds the old value. How lowering does it:

- **The copy-in is a move when the callee reaches nothing but its arguments,** reads included, and
  releases no counted value, and no other argument reaches the container. The value is taken out,
  changed in place, and put back; nothing can tell. This is an inferred summary fact, never
  written: a lowering choice widens no promise. A native meets it when it has no function
  parameter, and releases nothing counted (`splice` and `setEntry` on counted elements don't). A
  map entry keeps its position while taken out.
- **Otherwise the copy is the semantics,** so the checker rejects the line and offers two fixes:
  `let v = clone(groups["a"]); v.appendLength(); groups["a"] = v`, which copies, or
  `let v = take(&groups["a"]); v.appendLength(); groups["a"] = v`, which moves. `take` is a std
  function over `Default`: it returns the value and leaves the place `default()`, so the container
  visibly holds an empty value meanwhile.
- **Test builds don't move into natives:** a mock may replace any native with user code (§18).
  They copy as §7.3 says, so meaning is the same and only cost differs.

### 7. `confined`

A function is **confined** when it writes no shared state: nothing through `->`, no transient, no
captured `let`, no release whose `dispose` writes, and every call it makes, §9.1's implicit calls
included, is confined. It may read anything, and write what its signature shows: its `&` and `let`
parameters. So no write the signature doesn't show.

- **Inferred.** Each function's summary records it: confined, not, or confined but for the
  function parameters it calls and the witnesses of its conditions. `some(fn x: x > 0)` is
  confined; `describe<T: Show>(x)` is when `T`'s `show` is.
- **Written to pin it:** `confined fn add(self: &Array<Int>, x: Int)`. The checker rejects a body
  that writes shared state, so an edit can't change what callers rely on. A caller in another
  module relying on an unpinned one gets a warning naming the function to pin.
- **Written where no body is seen,** as a promise at the boundary:
  - a trait requirement (`confined fn show(self) -> String`), which every witness must meet, so a
    witness can't, say, cache through a handle. §8.4's requirements for indexing, comparison,
    equality, hashing and conversion to text are confined;
  - a function type whose values are stored and called later (`onChange: confined fn()`);
  - an extern (rule 9).

  A call through a function value or `any(Trait)` whose type doesn't say `confined`, other than a
  parameter the summary follows, may write.
- **In `Fn`:** a fifth parameter, `gives Writes = SharedWrites`, covariant like `Kind` and `Send`
  (proposal 23). `SharedWrites` is a std marker type; `confined fn` is sugar for `Writes = Never`,
  so a confined function fits where any is expected. Two overloads differing only in `confined`
  clash, as marks do (§6.3).
- **Its use here:** a read through `->` or of a transient, kept past a confined call, needs no
  `clone`. A wrong claim costs a copy, never meaning.

### 8. Owned parameters: `let`

A parameter written `let x: T` is owned: the callee may change it, store it or return it. Passing
it a variable moves it (rule 5); anything else needs `clone` unless it is a new value. A method
taking `let self` moves its receiver, and the error for a later use quotes the method's head.

- **It saves real copies.** A borrowed parameter is always shared with its caller, so changing a
  `clone` of it copies. A `let` parameter given a last use is the only holder, and changes in
  place. An error asking for `clone(xs)` of a borrowed parameter also offers `let xs`.
- **Inside the callee,** a `let` parameter is a variable like a `let` local: captured, it is a cell
  (§6.4), and `spawn` of it moves it (§7.4). Moving it out isn't a release (§16).
- **Function types record it,** as `Fn`'s `Args` records `&T` (§6.4): an item is `T`, `let T` or
  `&T`. A function borrowing `T` fits where one taking `let T` is expected; not the reverse. Modes
  don't tell overloads apart (§6.3).
- **User syntax only.** What a native keeps comes from its summary (`@Keeps`), so `grid[0] = row`
  and `obj.f = row` are judged alike, by rule 2.

### 9. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`@InPlace`** on an extern value struct (rule 1).
- **`confined`** on an `extern fn` (rule 7).
- **What a native's result holds and what it keeps** come from its summary
  (`declaration-summaries.ts`); without a claim, it may hold and keep every argument.

A wrong claim costs a hidden copy. Rule 6's move trusts no claim: a native without function
parameters sees nothing but its arguments.

## Why

- **One event, one fact:** rule 1 says what copies, as the runtime does it; rule 4 derives every
  second holder from reachability and summaries. No exclusivity, lifetimes, scoped calls,
  `escaping`, special containers or type-wide markers.
- **Promises where no body is seen:** `confined` is inferred everywhere else, and written only at
  boundaries: traits, stored callbacks, externs, and pinned APIs.
- **Precision is the point:** `clone` marks where a copy happens, so the analysis demands it only
  at a real copy event, and warns on one that isn't needed.

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, counts on in-place values, let-go at last use |
| Hidden copies | none | bounded nodes only, unless a std claim is wrong |
| Soundness from | a static rule per aliasing feature | the runtime |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `confined` at boundaries, `@InPlace` |
| Async, closures, `&`, transients | rules each | unchanged semantics; the checker demands `clone` |
| A redundant `clone` | a deep copy | a count, and a warning |

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, not made by
  `clone`, is a compile error that says where `clone` goes; the language server inserts it.
- A variable passed to a `let` parameter, or to an async call not awaited in its statement, without
  `clone` can't be used afterwards.
- `&` to an element or a handle's value is an error unless the callee reaches only its arguments;
  where it isn't, it changes the value in place, with §7.3's meaning unchanged.
- A trait requirement or function type written `confined` rejects witnesses and values that write
  shared state.
- A value written in place stops being copied once its other holders let go, including a dead
  variable's.
- No program changes meaning. Which programs compile, and what they cost, change.

## Spec changes

- §7.2: copy events, holders, `clone`. §7.3: copy-in moves where nothing can observe it; any other
  `&` to an element or handle value that a write would copy is an error. §7.4: `spawn` of a `let`
  parameter.
- §2.2 and the cheat sheet: `confined` and `let` as modifiers. §6.1: `let` parameters; async
  arguments. §6.3: modes and `confined` don't tell overloads apart. §6.4: a `let` parameter is
  captured as a cell; `Fn`'s `let T` items, its `Writes` parameter, `confined fn`. §8.2: confined
  requirements and their witnesses. §8.4: the confined built-in requirements; the cursor holds its
  sequence. §9: `confined` beside the marks.
- §16: holders of in-place values are counted and let go at last use; a move isn't a release. §18:
  test builds don't move into natives. §5.5: `@InPlace` among the std-only annotations. §17.2:
  externs declaring `confined`. §19: `clone`, `take`; the std natives' claims.

## Implementation notes

- **Prototype first.** Build the analysis over the std and the corpus before any spec change, and
  count the `clone`s it demands. That count is the proposal's real cost.
- **Analysis:** new, in `checker/surface/flow/`, beside `flow-ir.ts`; `held-reads.ts` moves there
  as one of its cases. Lowering emits its holds tagged; the verifier checks the tags.
- **Summaries:** two more facts per function, confined and reaches-only-its-arguments, beside what
  its result holds and what it keeps.
- **`@InPlace`'s one home** is the annotation: `lifetimeOf`'s in-place class reads it instead of
  naming `Array` and `Map`.
- **Lowering:** in-place variables let go at last use (`code-writer.ts`'s pin and take); a moved
  `&` element is taken out and put back, a map entry in place.
- **Runtime and codegen:** `owned` counts instead of sharing the children of a copy for good;
  codegen's `holders.ts` emits let-go and unwinding for in-place registers. Measure the counting's
  cost on the sweeps.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; `@InPlace` and `confined` on the std's natives; `confined` on §8.4's requirements.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible.
- A copy event is a write opening an in-place node through a shared path; no type-wide
  `Copyable` or `UnboundedSize`.
- `let` parameters own their argument; they are user syntax, and `@Keeps` feeds the summaries.
- `&` keeps §7.3's copy-in and copy-out; lowering moves into callees that reach only their
  arguments, an inferred fact that is never written.
- `confined` means no shared state written beyond the signature; inferred, and written to pin a
  body and where no body is seen. Named without precedent, so it brings no other language's
  meaning.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
