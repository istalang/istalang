---
description: proposal 25B of docs/proposals (25A, ownership, is the alternative) — visible copies over copy-on-write, in two stages: every heap value in one counted class, a variable letting go at its last use, or at its block's end when its type may reach a disposable, counts installed only once a value is shared; `clone` an O(1) share the checker demands for every second holder a later in-place write meets; `&` one reference to a place, lends holding their container; `confined` inferred from bodies and written to pin it; copy facts from signatures; `let` and `const` parameters; read before changing value semantics, `clone`, `&`, parameters, holders and counting, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-13
last_updated: 2026-12-13
tags: [proposal, language, values, copy-on-write, clone, references, lifetimes]
---

# Proposal 25B: visible copies

**Motivation.** Today a write copies a value wherever something else still holds it (§7.2,
`docs/arch/definition.md` Places), so a reader can't tell what causes a copy. Making copies explicit
through static ownership (proposal 25A) takes a rule for every feature that can alias a value. This
proposal keeps copy-on-write as the runtime, which stays the safety net, and makes the checker show
where copies come from.

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone` written
in the source.** `clone` is an O(1) share, not a deep copy, and marks the *cause*; the copy is paid at the first in-place write after it, on whichever side writes. The language
server marks the `clone`, and the paying write where the function's own flow shows it. Outside
the guarantee: writes copying bounded nodes (a struct's fields), and building new values (literals,
spreads, slices, calls, §6.3's conversions). A wrong analysis or std claim costs an unmarked copy,
never meaning.

Proposal 25A (ownership) is the alternative that removes copy-on-write. Section numbers refer to
`docs/spec/`.

## Stages

An implementation order; each stage keeps the guarantee on its own:

1. **Runtime holders** (rule 3): one counted class, release by type, lazy counts. No program
   changes meaning.
2. **Visible copies and places** (rules 1, 2, 4 to 7): the checker's demands, `confined`, and `&`
   referring to the place, together, since until elements and handle values are places, today's
   copy-in makes `m[k].push(e)` a copy event no `clone` could fix.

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

const f = render(rows)            # render borrows rows: its async frame holds it, keeps nothing
await f                           # the frame ends: rows is unique again
rows.push(r)                      # in place: the count dropped back to one

fn mirror(a: Bag, b: Bag): b->items = a->items      # error: both outlive the call; write clone(a->items)

fn addLine(self: &Order, const l: Line): self.lines.push(l)   # keeps l, never changes it; confined
orders[id].addLine(l)             # refers to orders[id]: in place, no copy
fn reset(self: &Order): state->cart = Order{}
state->cart.reset()               # error: reset isn't confined, so state->cart can't be lent to it
```

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each shared
node on its path, at that node's width. A node of an extern value struct declared
**`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width. A path is written in the
source, so every other write copies a bounded number of nodes, recursive types included.

> A write is a **copy event** when it opens an unbounded node through a path on which some node has
> a second holder.

- **Opening:** assigning into a node (`x.items[0] = 1`), passing it or a place in it by `&`, a `&self`
  call on it, or passing it to a `let` parameter (rule 6); a `const` parameter never opens it.
- **Not opening:** reassigning a variable or a handle's field (`h->items = []`), which lets go of the
  old value; a write to a bounded field opens only the unbounded nodes above it
  (`xs[0].count += 1` opens `xs`).
- `@UnboundedSize` says natives change the struct's values in place and that their width has no
  bound; `String` doesn't carry it, since no native changes one. It is the one home of that fact:
  lowering's `array` and `map` roles (`type-facts.ts`) derive from it.

### 2. Holders and `clone`

> A value may have any number of holders, or one through which writes open its unbounded nodes. A
> second holder, live while such a write happens through another, must come from a written `clone`.

- A **holder** is whatever keeps the value: a variable, a field or element, a closure's cell, a call
  in progress, a call's result, a future or async frame, a handle's state, a transient, a constant.
  A place passed by `&` is the same storage, not a second holder.
- **Generic bodies** are checked once (§8.1), so a type parameter counts as reaching an unbounded
  node: generic code writes `clone` where `T` might be an array, at O(1).
- The demand is made on the line where the second holder appears, and the quick fix inserts `clone`
  there.
- **Holders that outlive the flow** (a handle's state, a transient, a constant, what a call keeps, a
  future) have no end the flow can see: a value reaching an unbounded node, given to one while
  another keeps it, needs `clone` unconditionally (`b->items = clone(a->items)`). One exception: an
  argument kept by a `const` parameter (rule 6). The caller's variable and the kept value are then
  two holders, and the caller needs `clone` only while its variable stays live across code that may
  open it, as for a read through `->` (rule 4): `slot.put(order); settle(slot); order.lines.push(l)` asks for `slot.put(clone(order))` when
  `settle` isn't confined.
- `clone(x)` returns an equal value as a new holder, a prelude function known by name. A value comes
  from `clone` only when a `clone(…)` call made it. A `clone` the analysis finds unneeded, or of a
  handle, is a warning, outside generic code.

### 3. Runtime holders: one counted class

Stage 1, and the base of the rest.

- **One counted class.** Every heap value not behind a seam is counted: `lifetimeOf`'s `inPlace`
  class joins `counted` (`definition/tables/type-facts.ts`), and today's sticky shared mark
  (`Lifetimes.#shared`) goes. One mechanism answers "may this write happen in place", so `p2 = p;
  p2.x = 1` copies once, and `p` writes in place again after `p2` lets go.
- **Release by type.** A variable whose type may reach a disposable lets go at its block's end, as
  today (§16), since `dispose` is observable and guards rely on block scope (`const cleanup = onExit
  { … }`, a lock, a lease). Every other variable lets go at its last use. The checker mirrors it: a
  disposable-reaching variable is live until its block ends, so `let more = jobs; more.push(next())`
  on an `Array<Future<…>>` needs `clone(jobs)`, one honest copy, while the same lines on an
  `Array<Int>` need none. A `let` parameter follows the same rule. "May reach a disposable" has one
  home: the checker's answer, an `inert fn` included, is carried into the Definition (a function
  type's `Send`), and `lifetimeOf` reads it, so the runtime and the checker can't disagree.
- **Lazy counts.** A value carries a count only once it is shared: the first second holder installs
  it, a let-go decrements it, and at one it is dropped and the value is unique again. A never-shared
  value pays nothing.
- **Static uniqueness.** Lowering emits no hold or let-go for a register whose value can't reach a
  share point (a `clone`, a store while the source lives on, a capture, an async argument, a held
  read): temporaries, locals built and returned, values only borrowed.
- **The same machinery as disposables.** Counted values already have exact let-go on every path
  (register overwrite, block exit, unwinding, captures, async frames, natives), since disposal
  depends on it; the widened class reuses it, its Definition verifier balance and its snapshot
  restore. One difference stays: a disposable's count must reach zero to run `dispose`, so §16's
  cycle rule applies to values reaching one; any other value needs its count to read one, never
  zero, so handle graphs (`shared struct Node { edges: Array<Node> }`) stay legal.
- **Async frames** hold their by-value arguments until they end.
- **Pinned holders.** Holders kept for good, the constant pool, constants and `json.encode`'s memo
  (`WrittenJson`, declared by a keep claim on `encode`), pin their values: a pinned count is never
  dropped, so `let p = ORIGIN; p.x = 1` copies and the constant stays. "No count" means exactly one
  holder on every creation path, natives' `adopt` and restore included. Literals reaching an
  unbounded node are built fresh each time.
- **Causes follow node copies.** A copy-on-write copy of a node passes its source's `clone` cause to
  each child it shares, so the test-build assertion (rule 4) judges a child by the `clone` that
  caused its sharing.

### 4. Facts and checks

- **One held-read predicate.** Whether a read holds or borrows (`held-reads.ts` today) becomes one
  unit beside `flow-ir.ts`. Lowering uses it trusting no fact or claim; the checker builds its
  holder model from it.
- **Copy facts come from signatures.** What a call does to its arguments' values is read from the
  callee's signature, never inferred from its body:
  - a result may hold every argument whose type can reach the result's;
  - an async call's future holds every by-value argument until it settles;
  - every `&` and `let` parameter of a type reaching an
    unbounded node may be opened;
  - **only a `let` or `const` parameter may be kept**, meaning reachable after the call by anything but its
    result: in shared state, a field, a `&` parameter's place, or a closure that outlives the call.
    A borrowed parameter is never kept, and a callee storing one writes `clone`, checked against its
    body. So `render(rows)` and `validate(order)` keep nothing, and a later write to the argument
    copies nothing.

  Two facts are read from bodies instead: whether a function is `confined` (rule 7), and §16's
  cycle facts, as today.

  `@Keeps` stays beside `let` for what it answers: *which* handle parameter holds which parameter,
  for §16's cycles. A parameter `@Keeps` names as kept must be a `let` parameter, checked, so the two
  can't disagree. Bodies are checked against their signatures. The checker extends the lifetimes analysis
  (`checker/rules/lifetimes`) from values reaching a disposable to the counted class.
- **Code that may open a place,** cited by rules 2 and 5 and the table below, is a call that isn't
  `confined`, the flow's own opening of that place, or a wait (`await`, a `select`), since other
  executions run during one; the held-read predicate already lists the same three.
- **The trust boundary.** Holds trust nothing. Lends trust `confined` and the std's claims (rule 8);
  if one is wrong, the lend's container copies and the lend's end panics (rule 5).
- **Test builds assert the guarantee:** each hold records its cause, and `owned()` fails when it
  copies an unbounded node whose extra holder isn't tagged `clone`.

What the checker finds, as illustration:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is opened later | `let ys = clone(xs)` |
| A call's result, or what a call keeps | `clone(firstRow(table))`, `keep(bag, clone(zs))` |
| A closure, a loop, a `const`, a call's argument, while the source is opened | `for x in clone(xs): xs.push(x)` |
| A future or async frame, while the source is opened | `const f = render(clone(rows)); rows.push(r)` |
| A read through `->` or of a transient, kept past code that may open it (rule 4) | `notify(clone(h->items))` |
| Two holders outliving the flow | `b->items = clone(a->items)` |

### 5. `&` refers to the place

Part of stage 2. §7.3 changes: `&` on a variable, a field path, an element of an `@UnboundedSize` container or
a handle's value (`&sigs`, `&p.items`, `&orders[id]`, `&state->cart`) is a reference to that place.
The callee changes it in place, and code reading the place during the call sees the change, as `&`
to a variable does today. The copy-in and write-back of elements and handle values go.

An element or a handle's value lives in a slot its container can move or remove, so while one is
passed by `&` (**lent**):

> Nothing but the reference may write a path that overlaps the lent place's root.

- **Arguments are evaluated first,** then the place is lent.
- **The callee must be `confined`** (rule 7), and no other argument or closure given may write an
  overlapping path. `reset` above isn't; `addLine` is.
- **No two `&` of one call overlap:** `f(&x, &x)` and `swap(&a[0], &a[1])` are errors, replacing
  §7.3's "one variable may be passed by `&` twice", so two `&` parameters are always apart.
- **No lends to async functions,** as today, and a `confined` function passes no `&` parameter on to
  an async call, so a lent place never outlives its lend.
- A stored function value or `any(Trait)` is never `confined`, so only a local's place may be lent
  to one; a confined function's own function parameter is confined where it calls it (rule 7), so
  `fn updateAt(m: &Map<K, V>, k: K, f: fn(&V)): f(&m[k])` lends.
- **The lend holds its container's node,** and every container on its path for a nested lend
  (`&orders[id].lines[0]`). A write the checker missed then copies the container instead of moving
  the slot under the reference, so no reference dangles, in a native runtime too. Writes through the
  lent reference itself are exempt from that hold, so `self = Order{}` in the callee stores in
  place.
- **At its start,** a lend finds its slot, so a missing key panics as `op_index` does. **At its end,**
  it panics if the slot no longer holds the node it last stored there; a reassignment through the
  `&` or a copy-on-write copy stores a new node, which the check follows. The check stays in
  production: holding the container prevents a dangling reference, and the check turns a callee's
  writes lost to an orphaned node, after a wrong std claim, into a panic instead of silent data
  loss.
- **Releases run when they happen,** as through `&` to a variable.
- **A user `Indexable`'s element has no place:** `&g[i]`, `g[i].f()` for a `&self` method, and an
  assignment that opens an unbounded node through it (`g[k].items[0] = v`) are errors whose fix
  writes the steps out, `let e = clone(g[i]); e.f(); g[i] = e`, so `&` has one meaning and §7.3's
  copy-in and write-back go. Assignments that open no unbounded node (`g[k].x = v`, `g[k] += 1`,
  §10.2) stay. A mutable accessor for user containers is left for later.

### 6. `let` parameters

A parameter written `let x: T` may be changed, stored or returned by the callee, and lets go as
rule 3 says, at its last use or, when its type may reach a disposable, at the body's end. To the
caller it is a holder like any other: passed a variable's last use, it is the only holder and
changes in place; passed a variable used afterwards, it is a copy event when its type reaches an
unbounded node, and the error asks for `clone`. Nothing is "moved".

- **`const x: T`**: the callee owns the argument and may keep it, but never changes it (no in-place
  write, no `&`, no `&self` call, no passing it to a `let` parameter), as a `const` local is never
  changed. Checked against the body for user code, trusted for natives: `push`'s `x`,
  `op_setIndex`'s `value`, `put`'s `value` and a map's new key and value are `const`. A caller that
  only reads the argument afterwards needs nothing: `batch.push(order); log(order.id)`; rule 2 says
  when a later opening does.

  | Written | May keep | May change |
  |---|---|---|
  | `x: T` | no | no |
  | `const x: T` | yes | no |
  | `let x: T` | yes | yes |

  §6.1's "a by-value parameter is immutable, as if declared `const`" is reworded: the default is
  *borrowed*, and `const` adds ownership. §7.1's warning for a `let` that is never mutated covers
  `let` parameters too, and its quick fix writes `const`. `Fn` types record `const` beside `let`; a
  witness matches its requirement's mode; fitting runs borrowed ≤ `const` ≤ `let`, a function
  promising less about its argument fitting where one promising more is expected, through §6.4's
  wrapper for the borrowed case.

- A borrowed parameter can't change (§6.1), so a callee that changes a value takes `let`; an error
  asking for `clone(xs)` of a borrowed parameter also offers `let xs`.
- A captured `let` parameter is a cell (§6.4); §7.4's `spawn` rules are unchanged.
- Function types record it, as `Fn`'s `Args` records `&T` (§6.4). A function borrowing `T` fits where
  one taking `let T` is expected, through §6.4's wrapper, which lets go of the argument after the
  call; not the reverse.
- `let`, `const` and `confined` don't tell overloads apart (§6.3).

### 7. `confined`

Part of stage 2. A function is **confined** when it writes no shared state that existed before the
call (nothing through `->`, no transient, no cell it didn't create), passes no `&` parameter on to an
async call, releases nothing whose `dispose` writes, and calls only confined functions, §9.1's
implicit calls included. It may read anything, and write what its signature shows. `confined` speaks
only about writes; what a call keeps is `let`'s (rule 4).

- **Inferred from the body by default.** A plain function is free; whether it is confined is read
  off its body, so a pure helper (`fn total(lines: Array<Line>) -> Int`) takes `order->lines` with
  no `clone`. When an edit makes it unconfined, a caller's error names the write that did it.
  Recursive functions are inferred as a greatest fixpoint: each is assumed confined until a write
  shows otherwise. Across a package boundary only a written `confined` counts, so a body edit
  never changes what another package compiles.
- **Written as an explicit claim:** `confined fn addLine(…)` makes the body an error if it breaks the
  promise, so callers can rely on it; a trait requirement declared `confined` binds every witness;
  §8.4's requirements aren't, since a computed index or text may track reads through a transient
  (`examples/FormBuilder`). An extern may claim it (rule 8).
- **One bit, conditional on function arguments,** as Swift's `rethrows` is: a confined function's
  promise holds apart from calls to its function parameters, so a call is confined when its callee
  is and each function argument is a lambda confined at that call (bound to a local `const` or not),
  a named confined function, or a confined function's own function parameter. `self.lines.filter(fn l: l.qty > 0)` is confined. A
  type parameter's witness is judged at the instantiation, the caller getting the error. Function
  types carry no `confined`, so `Fn` doesn't change, and a stored function value is never confined.
- **What it buys:** a read through `->` or of a transient kept past a confined call needs no `clone`,
  and a place may be lent to a confined callee.

### 8. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`@UnboundedSize`** on an extern value struct;
- **`confined`** on an `extern fn`: the `&` natives of an `@UnboundedSize` struct (`push`,
  `op_setIndex`, `delete`) are confined, the `dispose`s of what they release added per instantiation;
- **what a native's result holds and keeps,** from its summary (`declaration-summaries.ts`);
  `json.encode` declares that the runtime keeps its result.

## Why

- **It fails safe.** Holds trust nothing, so a wrong analysis or claim costs a copy, and a lend's
  container copies instead of dangling.
- **It stages.** Stage 1 is useful alone and changes no meaning.
- **One machinery.** Every heap value is counted by the disposables' machinery, release paths and
  checks; only values actually shared pay for it, and the sticky mark goes.
- **Local reasoning for copies.** Copy facts come from signatures; `confined` is inferred, and
  written where a promise is needed.
- **Little to write:** `clone` where a copy is caused, `let` where a value is handed over or kept,
  and `confined` on functions callers lend into.

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, not made by
  `clone`, is an error on the holder's line.
- A value written in place stops being copied once its other holders let go, a dead variable of a
  type reaching no disposable, or a finished async frame, included.
- A callee storing a borrowed parameter beyond the call writes `clone`, or takes it as `let`.
- `&` on a user container's element, and assignments opening an unbounded node through one, are
  errors.
- **`&` to an element or a handle's value** changes it in place: code reading the place
  during the call sees the callee's changes, and a `dispose` of a value replaced through it runs at
  once, both as `&` to a variable today. A callee that isn't `confined`, and two overlapping `&` in
  one call, are errors.
- Calls are judged by their callees' signatures and `confined`.

## Spec changes

- §7.2: copy events, holders, `clone` as the cause. §7.3: one `&`; lends and what they exclude; no
  two overlapping `&` in a call; user containers' elements have no place; the lend holding its
  container; the slot checks; the async ban.
- §2.2 and the cheat sheet: `confined`, `let` and `const` parameters. §6.1: `let` and `const` parameters; the default called borrowed. §7.1: the never-mutated warning covers `let` parameters. §6.3: overloads. §6.4:
  `let T` items and their fitting; a captured `let` parameter is a cell. §8.2: requirements written
  `confined`. §9: `confined` beside the marks.
- §16: every heap value is counted; a variable lets go at its last use, or at its block's end when
  its type may reach a disposable; pinned holders; the cycle rule only for disposables; a parameter
  `@Keeps` names is a `let` parameter. §18: test builds assert the
  guarantee. §5.5: `@UnboundedSize`. §17.2: externs claiming `confined`. §19: `clone`, stated up front as an O(1) share.

## Implementation notes

- **Stage 1:** `lifetimeOf`'s `inPlace` class joins `counted`, and `Lifetimes.#shared` goes;
  codegen's `holders.ts` emits let-go at last use, or at block end for disposable-reaching types;
  lazy counts, pinned holders, and causes passed to shared children in
  `runtime/run/holders/lifetimes.ts`; lowering skips holds for provably unique registers; literals
  built fresh; a function type's `Send` carried into the Definition for `lifetimeOf` (a format
  version bump).
- **Stage 2:** the held-read predicate moves to `checker/surface/flow/`; `checker/rules/lifetimes`
  widens to every heap value and reads callees' signatures, `let` as the kept fact; `confined` on
  declarations, requirements and externs, checked beside `inert`; element place steps in the
  Definition (a format version bump); lends that hold every container on their path; the slot
  checks; `&` to a user container's element rejected.
- **Migration:** `clone` across the std's `.ista`, the examples and the corpus; `@UnboundedSize`,
  `let` and `confined` on the std's natives; `confined` on functions callers lend into.

## Left for later

- Finer `confined` facts (which handle types and paths a call writes).
- A `confined` field on `Fn`, so stored callbacks can be lent to.
- A mutable accessor for user containers (Swift's `_modify`), giving their elements places.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible; `clone` marks the
  cause; the language server marks the `clone`, and the paying write where the function's own flow
  shows it.
- Every heap value is counted, with the disposables' machinery, and the sticky mark goes; counts are
  installed only once a value is shared; permanent holders pin; the cycle rule only for
  disposables.
- A variable lets go at its last use, or at its block's end when its type may reach a disposable.
- Two stages, each keeping the guarantee: runtime holders, then visible copies with places and
  `confined`; no stage waits on measurements, since no production code exists to measure.
- `let` is the "may be kept" fact; `@Keeps` stays the "where" for cycles.
- `@UnboundedSize` stays written; recursive types aren't copy events.
- `clone`, user-written `confined` and `let` parameters stay; `replace`, `takeOut` and `swapAt` aren't
  part of the proposal.
- Copy facts come from signatures; `confined` is one bit about writes, inferred from bodies by
  default, written as an explicit claim (on declarations, trait requirements, externs), and
  conditional on function arguments; `Fn` is unchanged.
- `const` parameters: owned and kept, never changed, mirroring `const` locals; the never-mutated
  warning suggests them.
- `&` is one reference to a place; no two `&` of a call overlap; a lend holds its container's node;
  a user container's element has no place until a mutable accessor exists.
- `let` parameters are holders like any other; nothing is moved.
- Proposal 25A (ownership) is the alternative.

## Rejected and reverted, with reasons

Kept so that later reviews don't reopen them.

- **Merging `@Keeps` into `let`: rejected.** They answer different questions. `let` says a callee
  *may* keep an argument, which is all a copy needs. `@Keeps` says *which handle parameter* holds
  which parameter (`@Keeps{["self": ["value"]]}` on `put`), which §16's cycle analysis needs. They
  stay apart, linked by one check: a parameter `@Keeps` names is a `let` parameter.
- **Letting go at last use for every type ("a dead variable is never a holder"): reverted for
  types that may reach a disposable.** A non-last holder letting go early moves disposal earlier
  when the remaining holder ends first: `const lease = acquireLock(a); const audit = record(lease);
  await audit; debit(a)` would release the lock before `debit`. Types that reach no disposable keep
  it.
- **Three stages (runtime, demands, places): merged into two.** Until elements and handle values are
  places, today's copy-in makes `m[k].push(e)` a copy event no `clone` can fix.
- **Unmarked functions keeping any argument: reverted.** It made `render(rows); rows.push(r)` need
  `clone` everywhere; a borrowed parameter is never kept instead.
- **Diagnostics only, with no `clone`: rejected.** It gives up the guarantee in the source, the
  proposal's goal.
- **Deferring user-written `confined` to a std claim: rejected.** Methods on handle state are the
  normal style for stateful workflows; without it each call becomes a take-and-put-back.
- **Removing `let` parameters: rejected.** Every transforming function would copy, even given a
  temporary.
- **Counting only values reaching an unbounded node, and keeping the sticky mark for the rest:
  replaced** by one counted class, so one mechanism answers "may this write happen in place".
- **Disposing at last use for disposables: rejected.** Guards (`onExit`, locks, leases, `holder()`)
  are held only for their lifetime.
- **A runtime borrow count instead of static checks: rejected.** Errors would reach users at run
  time.
- **The `Effects` reshape of `Fn`, per-type and per-path `confined`, `isolated`, `op_modify`, and
  `replace`/`takeOut`/`swapAt`:** removed or left for later, each adding machinery the guarantee
  doesn't need.
- **Deriving `@UnboundedSize`: rejected;** it stays written.
- **`confined` from signatures only: reverted.** A free function should be free: whether it is
  confined is inferred from its body, and `confined` is the explicit claim that makes the body an
  error and lets traits promise it. Inference stays within a package; across one, only the written
  claim counts.
- **Flipping the default (confined unless marked as a writer): rejected.** It moves the same burden
  to the other side; inference from the body removes it instead.
- **`@Opaque let` for "kept, never opened": replaced** by `const` parameters, which reuse an
  existing keyword with its existing meaning, mirror `const` locals, need no annotation on a
  parameter, and come with the never-mutated warning's quick fix.
- **User-written `@Keeps` for cycle facts: not taken;** §16's cycle facts stay read from bodies, as
  today, and `@Keeps` stays std-only.
