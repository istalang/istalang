---
description: proposal 25B of docs/proposals (25A, ownership, is the alternative) — visible copies over copy-on-write, staged: one counted lifetime class for values reaching a disposable or an unbounded node, released at last use or, when a disposable is reachable, at block end, with counts installed only once a value is shared; `clone` an O(1) share the checker demands for every second holder a later in-place write meets; `&` one reference to a place, lends holding their container; one `confined` bit written on declarations; facts from signatures only; `let` parameters; read before changing value semantics, `clone`, `&`, parameters, holders and counting, or how the checker reports copies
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
in the source.** `clone` marks the *cause* and costs O(1), a share; the copy is paid at the first
in-place write after it, on whichever side writes, and the language server marks that line. Outside
the guarantee: writes copying bounded nodes (a struct's fields), and building new values (literals,
spreads, slices, calls, §6.3's conversions). A wrong analysis or std claim costs an unmarked copy,
never meaning.

Proposal 25A (ownership) is the alternative that removes copy-on-write. Section numbers refer to
`docs/spec/`.

## Stages

Each stage stands alone, and the next starts only when the previous one's numbers justify it:

1. **Runtime holders** (rule 3): one counted class, let-go at last use, lazy counts. No program
   changes meaning; measure the sweeps.
2. **Visible copies** (rules 1, 2, 4, 6): the checker's demands, first as warnings over the std,
   the corpus and `examples/`, counting each kind, then as errors.
3. **`&` refers to the place** (rule 5): lends instead of copy-in for elements and handle values.
4. **`confined`** (rule 7), which stage 3's lends and stage 2's reads through `->` rely on;
   written before stage 3 starts.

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

const f = render(rows)            # the async frame holds rows
await f                           # the frame ends: rows is unique again
rows.push(r)                      # in place: the count dropped back to one

fn mirror(a: Bag, b: Bag): b->items = a->items      # error: both outlive the call; write clone(a->items)

fn addLine(self: &Order, l: Line): self.lines.push(l)
orders[id].addLine(l)             # refers to orders[id]: in place, no copy
fn reset(self: &Order): state->cart = Order{}
state->cart.reset()               # error: reset isn't confined, and writes state->cart while it is lent
```

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each shared
node on its path, at that node's width. A node of an extern value struct declared
**`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width; so does a path crossing a
recursive type's cycle.

> A write is a **copy event** when it opens an unbounded node, or crosses a recursive type's cycle,
> through a path on which some node has a second holder.

- **Opening:** assigning into a node (`x.items[0] = 1`), passing it or a place in it by `&`, a `&self`
  call on it, or passing it to a `let` parameter that is written.
- **Not opening:** reassigning a variable or a handle's field (`h->items = []`), which lets go of the
  old value; a write to a bounded field opens only the unbounded nodes above it
  (`xs[0].count += 1` opens `xs`).
- `@UnboundedSize` says natives change the struct's values in place and that their width has no
  bound; `String` doesn't carry it, since no native changes one.

### 2. Holders and `clone`

> A value may have any number of holders, or one through which writes open its unbounded nodes. A
> second holder, live while such a write happens through another, must come from a written `clone`.

- A **holder** is whatever keeps the value: a variable, a field or element, a closure's cell, a call
  in progress, a call's result, a future or async frame, a place passed by `&` to an execution still
  running, a handle's state, a transient, a constant.
- The demand is made on the line where the second holder appears, and the quick fix inserts `clone`
  there.
- **Holders that outlive the flow** (a handle's state, a transient, a constant, what a call keeps, a
  future) have no end the flow can see: a value reaching an unbounded node, given to one while
  another keeps it, needs `clone` unconditionally (`b->items = clone(a->items)`).
- `clone(x)` returns an equal value as a new holder, a prelude function known by name. A value comes
  from `clone` only when a `clone(…)` call made it. A `clone` the analysis finds unneeded, or of a
  handle, is a warning; in generic code, only when unneeded at every instantiation.

### 3. Runtime holders: one counted class

Stage 1, and the base of the rest.

- **One counted class.** A value is counted when its type reaches a disposable or an `@UnboundedSize`
  node, derived as `lifetimeOf`'s `counted` class is today (`definition/tables/type-facts.ts`), which
  gains "or reaches an unbounded node". Every other value (a plain struct, a tuple of numbers) keeps
  today's sticky shared mark: a wrong mark there costs only a bounded copy.
- **One release point:** a counted value is let go at its last use, extended to its block's end when
  its type may reach a disposable, since `dispose` is observable and guards rely on block scope
  (`const cleanup = onExit { … }`, a lock, a lease, §16).
- **Lazy counts.** A value carries a count only once it is shared: the first second holder installs
  it, a let-go decrements it, and at one it is dropped and the value is unique again. A never-shared
  value pays nothing.
- **Static uniqueness.** Lowering emits no hold or let-go for a register whose value can't reach a
  share point (a `clone`, a store while the source lives on, a capture, an async argument, a held
  read): temporaries, locals built and returned, values only borrowed.
- **The same machinery as disposables.** Counted values already have exact let-go on every path
  (register overwrite, block exit, unwinding, captures, async frames, natives), since disposal
  depends on it; this class reuses it, its Definition verifier balance and its snapshot restore. One
  difference stays: a disposable's count must reach zero to run `dispose`, so §16's cycle rule
  applies to it; a value reaching only an unbounded node needs its count to read one, never zero, so
  handle graphs (`shared struct Node { edges: Array<Node> }`) stay legal.
- **Async frames** hold their by-value arguments until they end.
- **Literals reaching an unbounded node** are built fresh each time, so no pool value is shared with
  code that writes it. Holders kept for good are listed with their claims: the constant pool,
  constants, and `json.encode`'s memo (`WrittenJson`), declared by a keep claim on `encode`.

### 4. Facts and checks

- **One held-read predicate.** Whether a read holds or borrows (`held-reads.ts` today) becomes one
  unit beside `flow-ir.ts`. Lowering uses it trusting no fact or claim; the checker builds its
  holder model from it.
- **Facts come from signatures.** What a call does to its arguments is read from the callee's
  signature and written words, never inferred from its body, so no edit to a body changes what its
  callers compile, inside a package or across one:
  - a result may hold every argument whose type can reach the result's;
  - an async call's future holds every by-value argument until it settles;
  - every `&` and `let` parameter of a type reaching an unbounded node may be opened;
  - a function may write shared state and keep any argument there, unless it is `confined`
    (rule 7), which keeps arguments only in its result and its `&` parameters.

  Bodies are checked against their signatures. The checker extends the lifetimes analysis
  (`checker/rules/lifetimes`) from values reaching a disposable to the counted class.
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
| A read through `->` or of a transient, kept past a call that isn't `confined` | `notify(clone(h->items))` |
| Two holders outliving the flow | `b->items = clone(a->items)` |

### 5. `&` refers to the place

Stage 3. §7.3 changes: `&` on a variable, a field path, an element of an `@UnboundedSize` container or
a handle's value (`&sigs`, `&p.items`, `&orders[id]`, `&state->cart`) is a reference to that place.
The callee changes it in place, and code reading the place during the call sees the change, as `&`
to a variable does today. The copy-in and write-back of elements and handle values go.

An element or a handle's value lives in a slot its container can move or remove, so while one is
passed by `&` (**lent**):

> Nothing but the reference may write a path that overlaps the lent place's root.

- **Arguments are evaluated first,** then the place is lent.
- **The callee must be `confined`** (rule 7), and no other argument or closure given may write an
  overlapping path. `reset` above isn't; `addLine` is.
- **Two lends conflict** when their paths may overlap (`swap(&a[0], &a[1])`; `a.swapAt(0, 1)` is the
  std's answer). Inside a body, lends through two `&` parameters whose types may overlap are
  treated as overlapping, so callers keep §7.3's "one variable may be passed by `&` twice".
- **No lends to async functions,** as today, and a `confined` function passes no `&` parameter on to
  an async call, so a lent place never outlives its lend.
- A function value or `any(Trait)` is never `confined`, so only a local's place may be lent to one.
- **The lend holds its container's node.** A write the checker missed then copies the container
  instead of moving the slot under the reference, so no reference dangles, in a native runtime too.
- **At its start,** a lend finds its slot, so a missing key panics as `op_index` does. **At its end,**
  it panics if the slot no longer holds the node it last stored there; a reassignment through the
  `&` or a copy-on-write copy stores a new node, which the check follows.
- **Releases run when they happen,** as through `&` to a variable.
- **A user `Indexable`** keeps §7.3's copy-in and write-back through `op_index` and `op_setIndex`,
  whose copy-in is a second holder like any other. A mutable accessor for user containers is left
  for later.
- `replace(&x, with)` is Rust's `mem::replace`, and `takeOut(&x)` is `replace(&x, T.default())`.

### 6. `let` parameters

A parameter written `let x: T` may be changed, stored or returned by the callee, and lets go at its
last use. To the caller it is a holder like any other: passed a variable's last use, it is the only
holder and changes in place; passed a variable used afterwards, and written by the callee, it is a
copy event, and the error asks for `clone`. Nothing is "moved".

- A borrowed parameter can't change (§6.1), so a callee that changes a value takes `let`; an error
  asking for `clone(xs)` of a borrowed parameter also offers `let xs`.
- A captured `let` parameter is a cell (§6.4). `spawn` of a `let` at its last use captures it by value;
  §7.4's `const` workaround goes.
- Function types record it, as `Fn`'s `Args` records `&T` (§6.4). A function borrowing `T` fits where
  one taking `let T` is expected, through §6.4's wrapper, which lets go of the argument after the
  call; not the reverse.
- `let` and `confined` don't tell overloads apart (§6.3).

### 7. `confined`

Stage 4. A function is **confined** when it writes no shared state that existed before the call
(nothing through `->`, no transient, no cell it didn't create), passes no `&` parameter on to an
async call, releases nothing whose `dispose` writes, and calls only confined functions, §9.1's
implicit calls included. It may read anything, and write what its signature shows.

- **Written on declarations,** always, and checked against the body: `confined fn addLine(…)`. A
  trait requirement may be declared `confined`, and every witness must meet it; §8.4's requirements
  aren't, since a computed index or text may track reads through a transient
  (`examples/FormBuilder`). An extern may claim it (rule 8).
- **One bit.** A call is confined when its callee is; a type parameter's witness is judged at the
  instantiation, the caller getting the error. Function types carry no `confined`, so `Fn` doesn't
  change, and a function value is never confined. Finer facts, which handle types and paths a call
  writes, wait for the prototype's counts of rejected lends and conservative `clone`s.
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
- **It stages.** Stage 1 is useful alone, changes no meaning, and gates the rest on measurements.
- **One machinery.** Counting reuses the disposables' class, release paths and checks; only values
  actually shared pay for it.
- **Local reasoning.** Facts come from signatures, so a body edit never changes what a caller
  compiles.
- **Little to write:** `clone` where a copy is caused, `let` where a value is handed over, and
  `confined` on functions callers lend into.

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, not made by
  `clone`, is an error on the holder's line.
- A value written in place stops being copied once its other holders let go, a dead variable or a
  finished async frame included.
- **`&` to an element or a handle's value** (stage 3) changes it in place: code reading the place
  during the call sees the callee's changes, and a `dispose` of a value replaced through it runs at
  once, both as `&` to a variable today. A callee that isn't `confined`, and overlapping lends, are
  errors.
- Calls are judged by their callees' signatures and `confined`.

## Spec changes

- §7.2: copy events, holders, `clone` as the cause. §7.3: one `&`; lends and what they exclude; the
  lend holding its container; the slot checks; the async ban. §7.4: `spawn` of a `let`.
- §2.2 and the cheat sheet: `confined` and `let`. §6.1: `let` parameters. §6.3: overloads. §6.4:
  `let T` items and their fitting; a captured `let` parameter is a cell. §8.2: requirements written
  `confined`. §9: `confined` beside the marks.
- §16: the counted class gains values reaching an unbounded node; release at last use, at block end
  when a disposable is reachable; the cycle rule only for disposables. §18: test builds assert the
  guarantee. §5.5: `@UnboundedSize`. §17.2: externs claiming `confined`. §19: `clone`, `replace`,
  `takeOut`, `swapAt`.

## Implementation notes

- **Stage 1:** `lifetimeOf`'s counted class gains "reaches an unbounded node"; codegen's `holders.ts`
  emits let-go at last use for it, and block-end release only where a disposable is reachable; lazy
  counts in `runtime/run/holders/lifetimes.ts`; lowering skips holds for provably unique registers;
  literals built fresh. Measure the sweeps' time and memory, and the rate of real sharing.
- **Stage 2:** the held-read predicate moves to `checker/surface/flow/`; `checker/rules/lifetimes`
  widens to the counted class and reads callees' signatures. Run it as warnings over the std, the
  corpus and `examples/`, and count the `clone`s it demands, precise and conservative, and its time.
- **Stage 3:** element place steps in the Definition (a format version bump); lends that hold their
  container's node; the slot checks.
- **Stage 4:** `confined` on declarations, requirements and externs, checked beside `inert`.
- **Migration:** `clone` across the std's `.ista`, the examples and the corpus; `@UnboundedSize`,
  `let` and `confined` on the std's natives; `confined` on functions callers lend into.

## Left for later

- Finer `confined` facts (which handle types and paths a call writes), if the counts ask for them.
- A `confined` field on `Fn`, so stored callbacks can be lent to.
- A mutable accessor for user containers (Swift's `_modify`).

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible; `clone` marks the
  cause, and the language server marks the paying write.
- One counted class for values reaching a disposable or an unbounded node, with the disposables'
  machinery; released at last use, at block end when a disposable is reachable; counts installed only
  once a value is shared; the cycle rule only for disposables.
- Staged: runtime holders first, gated on measurements.
- Facts come from signatures only; `confined` is one bit, written on declarations; `Fn` is unchanged.
- `&` is one reference to a place; a lend holds its container's node; user containers keep copy-in.
- `let` parameters are holders like any other; nothing is moved.
- Proposal 25A (ownership) is the alternative.
