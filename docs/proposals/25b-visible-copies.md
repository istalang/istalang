---
description: proposal 25B of docs/proposals (25A, ownership, is the alternative) — visible copies over copy-on-write, in two stages: every heap value in one counted class with lazy counts, released at last use or, when its type may reach a disposable, at block end; one holder invariant over nodes, `clone` as an O(1) share marking each extra holder; two written parameter words, `mut` and `esc`; every other fact one inferred per-function summary over four named relations, with lambda summaries substituted at each call, computed over the whole program; `confined` as the written claim of "no ambient writes"; `&` one reference to a place, lends holding their containers; read before changing value semantics, `clone`, `&`, parameters, holders and counting, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-12
last_updated: 2026-12-12
tags: [proposal, language, values, copy-on-write, clone, references, lifetimes, parameters]
---

# Proposal 25B: visible copies

**Motivation.** Today a write copies a value wherever something else still holds it (§7.2,
`docs/arch/definition.md` Places), so a reader can't tell what causes a copy. Making copies explicit
through static ownership (proposal 25A) takes a rule for every feature that can alias a value. This
proposal keeps copy-on-write as the runtime and makes the checker show where copies come from.

**The guarantee: every copy of an `Array` or `Map` made at a write traces back to a `clone` written
in the source.** `clone` is an O(1) share, not a deep copy, and marks the *cause*; the copy is paid
at the first in-place write after it, on whichever side writes. The language server marks the
`clone`, and the paying write where the function's own flow shows it. Outside the guarantee: writes
copying bounded nodes (a struct's fields), and building new values (literals, spreads, slices,
calls, §6.3's conversions). A wrong fact costs an unmarked copy, never meaning, except under a lend,
where it costs a panic at the lend's end (rule 7). Lowering's holds and let-gos are exact, and the
verifier checks them (rule 3).

Proposal 25A (ownership) is the alternative that removes copy-on-write. Section numbers refer to
`docs/spec/`.

## Stages

An implementation order; each stage keeps programs' meaning, and the guarantee arrives with stage 2:

1. **Runtime holders** (rule 3): one counted class, release by type, lazy counts.
2. **Visible copies** (rules 1, 2 and 4 to 7): the checker's demands, parameter words, summaries,
   and `&` referring to the place, together, since until elements and handle values are places,
   today's copy-in makes `m[k].push(e)` a copy event no `clone` could fix.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: ys.push below copies while xs still holds it; write clone(xs)
ys.push(4)
xs.push(5)

let zs = clone(xs)                # O(1): shares
zs.push(6)                        # copies here, caused by the clone above
print(xs)

fn pair(xs: Array<Int>) -> (Array<Int>, Array<Int>): (xs, clone(xs))   # two holders leave: one clone

fn total(lines: Array<Line>) -> Int: …            # takes order->lines with no clone
fn rename(o: Order): o.owner->name = "x"          # writes a handle, not o's value: no word needed
fn store(esc o: Order, into: Archive): into->all.push(o)   # keeps o, never changes it
fn sorted(mut xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }   # changes xs; returning isn't keeping

batch.push(order)                 # push's x is esc: kept, never changed
log(order.id)                     # a read: no clone

const f = render(rows)            # render's async frame holds rows until it ends
await f
rows.push(r)                      # in place: the count dropped back to one

fn addLine(self: &Order, esc l: Line): self.lines.push(l)
orders[id].addLine(l)             # refers to orders[id]: in place, no copy
```

## The model

Normative; every rule below is derived from it.

1. **Holders form a graph:** each node of a value has the holders that reach it. The runtime knows
   that graph exactly, by counts.
2. **One flow analysis** over-approximates it statically: the held-read predicate, moved beside
   `flow-ir.ts`. Lowering runs it trusting no fact, so holds and let-gos are exact; the checker runs
   the same analysis with facts as permissions, so what it accepts is a subset of what the runtime
   does, *given sound facts*.
3. **Facts are summaries of the graph,** one per function, computed bottom-up over the whole
   program: packages are compiled together, so no boundary hides a body. Two facts are written,
   `mut` and `esc`, because they decide ownership at run time; every other fact is inferred. Each
   fact has one soundness line (rule 5): what the runtime could do that the fact must not hide. A
   fact may over-state what a function does, never under-state it.
4. **Generic opacity is pessimistic only.** A type parameter or `any(Trait)` may contain, share and
   reach anything. A value passing through a caller-chosen function is tracked by substituting that
   function's summary (rule 5), never by opacity.

## Rules

### 1. Copy events

The runtime copies a shared value one node at a time (`Lifetimes.owned`): a write copies each shared
node on its path, at that node's width. A node of an extern value struct declared
**`@UnboundedSize`** (`Array`, `Map`, a future `Set`) has unbounded width; a path is written in the
source, so every other write copies a bounded number of nodes, recursive types included.

> A write is a **copy event** when it opens an unbounded node through a path on which some node has
> a second holder.

- **Opening** means making an unbounded node writable, here and in every rule: assigning into it
  (`x.items[0] = 1`), passing it or a place in it by `&`, a `&self` call on it, or passing it to a
  `mut` parameter (rule 4). Writes to bounded nodes, a plain struct's fields, open nothing.
- **Not opening:** reassigning a variable or a handle's field (`h->items = []`), which lets go of the
  old value; a write to a bounded field opens only the unbounded nodes above it.
- `@UnboundedSize` says natives change the struct's values in place and that their width has no
  bound; `String` doesn't carry it. `lifetimeOf` reads it from the type table; the `array` and `map`
  roles, which literals and indexing need, stay separate.

### 2. The holder invariant

> A write opens a node with two or more holders only where all but one of them came from `clone`.
> At most one holder of a value leaves a flow without `clone`.

- **Holders** are a variable, a field or element, a closure's cell, a call in progress, a call's
  result, a future or async frame, a handle's state, a transient, a constant. A place passed by `&` is
  the same storage, not a second holder.
- **Three classes:**
  - **flow-local:** a variable, a local composite's part, a call in progress; it ends where the flow
    shows (a variable at its let-go, rule 3; a part when its composite does);
  - **the result:** handed to the caller, which tracks it through the callee's summary (rule 5);
  - **kept:** a store into a handle's state, a transient or a constant, an `esc` argument, a capture
    by a closure that outlives the call; it ends at no point the flow can see. An `esc` argument the
    callee's summary keeps only in its `&` arguments' places (rule 5, *keeps p in*) becomes a part of
    those places' roots instead, flow-local when the root is: `seen.push(o)` into a local `seen` is a
    part of `seen`, like `[o]`.
- **At most one holder leaves:** every holder that leaves the function, kept or in the result,
  counts. So `(xs, xs)` and pushing `o` twice into a returned `batch` need `(xs, clone(xs))` and
  `batch.push(clone(o))`. Two holders of one value inside the flow's own composites count as two:
  opening it through one while the other lives is a copy event. A value leaving a flow shares nodes
  only through `clone`, which lets the receiving flow trust "one holder"; `let (l, r) =
  xs.partition(p)` stays free.
- **State the flow reads but doesn't own** (a handle's state, a constant, a transient, a pinned
  result) leaving through the result, kept, or passed to a callee that may keep it is a second holder
  leaving, so the flow writes the `clone`, once: `fn items(c: Cart) -> Array<Item>:
  clone(c->items)`; callers trust every result.
- **Futures** end where the flow awaits one to its value or releases its last holder of it (`drop`,
  block end), unless it escapes. A `select` ends only the futures its own cases made: a named future
  losing a `select` lives on (§15.4), and its frame still holds its arguments. A read through `->` or
  of a transient ends at its last use.
- **The demand** is made on the line where the extra holder appears, and the quick fix inserts
  `clone` there. While an extra holder lives, the flow may not open the value, nor stay live across
  **code that may open it** (rule 6).
- **Generic bodies** are checked once (§8.1), so a type parameter counts as reaching an unbounded
  node, and generic code writes `clone` where `T` might be an array, at O(1). A `clone` the analysis
  finds unneeded, or of a handle, is a warning outside generic code.

### 3. Runtime holders: one counted class

Stage 1, and the base of the rest.

- **One counted class.** Every heap value not behind a seam is counted: `lifetimeOf`'s `inPlace`
  class joins `counted` (`definition/tables/type-facts.ts`), and today's sticky shared mark
  (`Lifetimes.#shared`) goes, so one mechanism answers "may this write happen in place".
- **Release by type.** A variable, or a `mut` or `esc` parameter (a plain parameter is borrowed and
  holds nothing), whose type may reach a disposable lets go at its block's end, as today (§16), since
  `dispose` is observable and guards rely on block scope (`const cleanup = onExit { … }`, a lock, a
  lease). Every other variable lets go at its last use, which includes the last use of every borrow
  and lend taken from it. The checker mirrors it; the error for `let more = jobs; more.push(next())`
  on an `Array<Future<…>>` offers `clone(jobs)` or `drop jobs`, naming why `jobs` lives to its
  block's end. Such a variable passed to a `mut` parameter at its last use still holds the value, so
  that call copies.
- **One predicate for "may reach a disposable":** the checker's answer, an `inert fn` included, is
  carried into the Definition as a function type's `Send`, and `lifetimeOf` reads it.
- **Lazy counts.** A value carries a count only once it is shared: the first second holder installs
  it, a let-go decrements it, and at one it is dropped. A never-shared value pays nothing.
- **Pinned holders.** The constant pool, constants and `json.encode`'s memo (`WrittenJson`) pin their
  values: a pinned count is never dropped, so `let p = ORIGIN; p.x = 1` copies and the constant stays.
  A pinned result is state the flow doesn't own (rule 2). "No count" means exactly one holder on
  every creation path, natives' `adopt` and snapshot restore included. Literals reaching an
  unbounded node are built fresh.
- **The same machinery as disposables.** Counted values already have exact let-go on every path
  (register overwrite, block exit, unwinding, captures, async frames, natives); the widened class
  reuses it, its snapshot restore and its Definition verifier balance, which is extended so a
  borrowed register is read only while its source still holds on every path. A disposable's count
  must reach zero to run `dispose`, so §16's cycle rule applies to values reaching one; any other
  value needs its count to read one, never zero, so handle graphs stay legal.
- **Async frames** hold their by-value arguments until they end.
- **Snapshots** keep the sharing of every node that carries a count, so a `clone` before a wait
  stays O(1) across a commit.
- **Test builds** give each hold a token, released by its let-go, and record its cause, passed to
  each child a node copy shares: `owned()` fails when it copies an unbounded node with more than one
  live holder not made by `clone`.

### 4. Parameter words: written, because they decide ownership

A parameter says two independent things about the argument's own value: whether the callee may
**change** it, and whether it may be **kept** after the call.

| Written | Changes its own value | Kept after the call |
|---|---|---|
| `o: T` | no | no |
| `mut o: T` | yes | no |
| `esc o: T` | no | yes |
| `mut esc o: T` | yes | yes |
| `o: &T` | the caller's place (§7.3); takes no word | no |

- **Copy facts only.** Writing a handle reachable from a parameter changes no value, as §7.1's
  immutability stops at handles, so it needs no word: `fn rename(o: Order): o.owner->name = "x"` and
  `inbox.send(m)` compile as they are, and the summary (rule 5) tracks such writes.
- **`mut`** lets the callee change its own holder of the value: a copy event at the caller when the
  caller still holds the value, none when it passes its let-go (`sorted(zs)` sorts in place). §6.1's
  "a by-value parameter can't be changed or passed by `&`" holds for plain parameters only.
- **`esc`** means reachable after the call by anything but the result: stored in a handle's state, a
  transient, a constant or a `&` parameter's place, or captured by a closure that outlives the call.
  Returning a parameter or a part of it is not keeping it. A plain parameter kept is an error whose
  fix writes `esc x`, or `clone(x)`.
- **For value types** (structs, tuples, enums, arrays, maps, type parameters, and unions with a
  value-type member): adding a field to a struct changes no signature. Primitives, handles, futures,
  and optionals and unions of them take neither word, since keeping or sharing them never copies; a
  function type takes `esc` only. Only the caller's `clone` demand depends on the type: it arises
  only where a value reaches an unbounded node, or a type parameter.
- **Checked against the body.** Natives claim them: `push`'s `x`, `op_setIndex`'s `value`, `put`'s
  `value`, and a map's new key and value are `esc`.
- **`mut` is never conditional:** a higher-order function is compiled once and its parameters are
  borrowed, so a callback that changes what it is given must be allowed by the declared type,
  `reduce(mut initial: A, f: fn(mut A, T) -> A)`, and a lambda with a `mut` parameter fits only such a
  type. A lambda's parameter takes `mut` from the expected type's item, or writes it
  (`fn mut acc, r: …`). `esc` on a callback is substituted instead (rule 5).
- **What the caller pays:** a `mut` argument the caller still holds afterwards needs `clone`; an
  `esc` argument is a kept holder (rule 2), so the caller needs `clone` when it later opens its
  variable, or stays live across code that may open the kept value, while the kept holder lives:
  `slot.put(order); order.lines.push(l)` asks for `slot.put(clone(order))`, and `batch.push(order);
  log(order.id)` needs nothing.
- **For an async function,** "the call" lasts until its future ends.
- **Function types record both words** before each item, as `Fn`'s `Args` records `&T` (§6.4):
  `fn(mut A, esc T) -> A`. A function doing less with its argument fits where one doing more is
  expected, through §6.4's wrapper: plain ≤ `esc` ≤ `mut esc`, and plain ≤ `mut` ≤ `mut esc`. A
  witness may do less than its requirement.
- `mut`, `esc` and `confined` are contextual: keywords only before a parameter, a parameter's type
  item or a function head, so identifiers with those names stay legal. None tells overloads apart
  (§6.3).

### 5. Summaries: every other fact, inferred

**Four relations, named once,** by type, and cited by name everywhere:

| Relation | Means |
|---|---|
| *contains*(T, U) | a value of `T` can hold a value of `U` by value: through fields, elements and variants, not through a handle |
| *may share*(T, U) | values of `T` and `U` may share a node: some type reaching an unbounded node is contained by both (symmetric, so a wrapper and a sibling count) |
| *reaches*(T) | the handle types a value of `T` can reach, through handle state too |
| *may alias*(H, K) | two handles may be one: their types unify, type parameters counting as wildcards |

A type parameter or `any(Trait)`, at any depth, *contains*, *may share* with and *reaches* everything.

**One summary per function,** per parameter `p`:

| Fact | Means | Soundness line |
|---|---|---|
| *changes p* | `p`'s own value may change | written: `mut` (rule 4) |
| *keeps p in* | where `p` may be kept: the result, a `&` argument's place, or elsewhere | written: `esc` says whether; the summary says where (natives: `@Keeps`) |
| *writes through p* | handle state *reached* from `p` may be written | a write the summary misses would open a node a caller holds a read of |
| *result from* | the result's top nodes are fresh, or not; below them it holds only what the listed parameters *may share* with, and shared state only if marked so | a source the summary misses is a holder the caller doesn't see |

and per function:

| Fact | Means | Soundness line |
|---|---|---|
| *writes ambient* | it writes shared state not reached from a parameter: a context constant, a transient or cell it didn't create, a handle read elsewhere | a missed ambient write opens a node any flow may hold |
| *lends to f* | its body lends a place to function parameter `f` | a lend into an unconfined callback could move its own slot |

- **Inferred, bottom-up, over the whole program,** recursion as a greatest fixpoint; a caller's error
  names the write or keep in the callee that causes it. The defaults, for an unknown callee (a stored
  function value, `any(Trait)` without a claim, an extern without annotations), are the worst: it
  changes nothing undeclared, keeps every `esc` argument elsewhere, writes through every argument,
  writes ambient state, and its result may hold every argument and shared state.
- **Substitution.** A function parameter used only as a callee in the body (called, or passed on to
  another such parameter) has no summary of its own: the higher-order function's summary is stated in
  terms of it, and each call substitutes the summary of what it passes, a lambda judged where it is
  written, a lambda bound to a local `const`, or a named function. So `orders.map(fn o: o.lines)` has
  a result from `orders`' elements, `rows.map(fn r: r.total)` a fresh one, and
  `xs.forEach(fn x: archive->all.push(x))` keeps `xs`' elements elsewhere at that call. Inside the
  higher-order function's own body, its function parameters take the default: a call to one keeps
  and writes what it is given for every later opening in that body, so `f(c->items)` passes state
  the flow doesn't own to a callee that may keep it, and writes `f(clone(c->items))`. A function
  value that leaves a flow (stored, returned, captured by an outliving closure) is judged by its
  declared type's words instead, so `fn listen(bus: Bus, esc f: fn(esc Array<Int>))` must write the
  inner `esc`, and a keeping lambda doesn't fit a plain `fn(T)` there.
- **`confined` is the written claim of "writes no ambient state":** `confined fn f(…)` makes the body
  an error if it breaks it. A trait requirement declared `confined` binds every witness, and a call
  through `any(Trait)` to it is confined; §8.4's requirements aren't, since a computed index or text
  may track reads through a transient (`examples/FormBuilder`). Without the claim, the fact is
  inferred like any other.
- **Who writes what at a call:** the union over arguments of what *writes through p* reaches from
  each, plus ambient state when the callee *writes ambient*. A lambda writing a cell its enclosing
  function created counts as that function's own write when inferring the enclosing function; at its
  call, it writes only that cell. A function writing the transient its own outermost call made (a
  memo, §7.1) writes ambient state only for its own recursion.
- **A call's result** is a holder of what *result from* names: a handle among its fresh top nodes
  counts as created by the caller, so a function that creates its own inbox (`Inbox.create`, `Slot`,
  `holder()`, `onExit`) and writes it doesn't write ambient state; a handle from a listed parameter
  counts as reached from that argument, so a getter (`o.cart().clear()`) writes through `o`; any
  other handle counts as read elsewhere, so `clearCart(current())` writes ambient state.
- **Natives** state the same facts by std annotations beside `@Keeps` (§5.5): `@Fresh` and
  `@From(self)` on results, `confined` and the parameter words on the function; `json.encode`'s
  result is marked as shared state (its memo pins it).

### 6. Code that may open a place

Derived once, from the flow analysis and the summaries; rules 2, 4 and 7 cite it:

- a call that may write the place: one taking it through a `mut` or `&` parameter; for handle state,
  one that writes through an argument *reaching* a handle that *may alias* the place's handle, or
  that writes ambient state; for other shared state, one that writes ambient state;
- a release (reassigning, `drop`, a block exit, a temporary), judged as the call `dispose(x)`;
- the flow's own opening of it;
- a wait (`await`, a `select`), since other executions run during one.

These are the cases the held-read predicate counts; lowering uses it trusting no fact.

### 7. `&` refers to the place

Part of stage 2. §7.3 changes: `&` on a variable, a field path, an element of an `@UnboundedSize`
container or a handle's value (`&sigs`, `&p.items`, `&orders[id]`, `&state->cart`) is a reference to
that place. The callee changes it in place, and code reading the place during the call sees the
change, as `&` to a variable does today. The copy-in and write-back of elements and handle values go.

An element or a handle's value lives in a slot its container can move or remove, so while one is
passed by `&` (**lent**):

> Nothing the call runs may open the lent place by any path that overlaps it.

- **Overlap** is by path: two paths overlap when one is a prefix of the other, element steps always
  overlapping, and two paths through handles that *may alias* compare by the path after the handle.
  So `f(&p.a, &p.b)` is fine; `swap(&a[0], &a[1])`, `f(&xs, &xs[0])` and `f(&u->cart, &w->cart)` are
  errors. No two `&` of one call overlap, replacing §7.3's "one variable may be passed by `&` twice".
- **Arguments are evaluated first,** then the lend starts: it finds its slot (a missing key panics, as
  `op_index` does), opens the path by copying each shared node down to the slot, and holds every
  container on it.
- **What the call runs** is judged by rule 6 with the callee's summary: no other argument, in any
  mode, may reach an overlapping path; no argument, the lent one included, may have *writes through
  p* reaching a handle that *may alias* one holding the lent root (`store->cart.checkout(store)` is an
  error; such back-reference lends are rejected by design; `n->edges.push(m)` and a comparator-driven
  `n->edges.sort()` write through no such argument, so recursive handle graphs mutate as today); and
  where the root is reachable by other code (handle state, a cell, a transient, a `&` parameter's
  place), the callee doesn't *write ambient*. A root reachable by this flow alone (an uncaptured
  local not passed by `&` to a running async call) needs only the overlap check, so
  `orders[id].ship(outbox)` lends even when `ship` logs to a context constant.
- **A lend rooted at a `&` parameter, or into a function parameter,** is checked at each caller,
  where the types are concrete and the passed lambda's summary is known: `updateAt(&m, k, f)` calling
  `f(&m[k])` has *lends to f*, so a caller passing a lambda that writes ambient state is an error, and
  `updateAll` calling `updateAt` inherits the fact.
- **No lends to async functions,** as today; a function lending passes no `&` parameter on to one.
- **The lend's holds** make a write the checker missed copy the container instead of moving the slot
  under the reference, so no reference dangles. Writes through the lent reference never open the
  containers the lend holds, only the lent node, so `self = Order{}` stores in place unless a `clone`
  also holds the node.
- **At its end,** the lend finds its slot again from the root, and panics if it no longer holds the
  node the lend last stored there; a reassignment through the `&` or a copy-on-write copy stores a new
  node, which the check follows. The check stays in production, turning a callee's writes lost to an
  orphaned node into a panic instead of silent data loss.
- **Releases run when they happen,** as through `&` to a variable.
- **A user `Indexable`'s element has no place:** `&g[i]`, `g[i].f()` for a `&self` method, and an
  assignment that opens an unbounded node through it (`g[k].items[0] = v`) are errors whose fix
  writes `let e = clone(g[i]); e.f(); g[i] = e`. Assignments that open no unbounded node (`g[k].x =
  v`, `g[k] += 1`, §10.2) stay.

### 8. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5): `@UnboundedSize` on an
extern value struct; `mut` and `esc` on its parameters; `confined`; `@Keeps`, `@Fresh` and `@From` for
the rest of its summary. The `&` natives of an `@UnboundedSize` struct (`push`, `op_setIndex`,
`delete`) write through their `&` parameter only, the `dispose`s of what they release added per
instantiation.

## Worked example: prelude signatures

```ista
fn map<T, U>(self: Array<T>, f: fn(T) -> U) -> Array<U>          # result: fresh, below it f's result
fn filter<T>(self: Array<T>, keep: fn(T) -> Bool) -> Array<T>    # result: fresh, from self
fn find<T>(self: Array<T>, f: fn(T) -> Bool) -> T?               # result: from self
fn reduce<T, A>(self: Array<T>, mut initial: A, f: fn(mut A, T) -> A) -> A   # callbacks may change acc
fn sort<T: Comparable>(self: &Array<T>)                         # writes through self only
fn sorted<T>(mut self: Array<T>) -> Array<T>                     # changes its own holder
fn create<T>() -> Inbox<T>                                      # result: fresh, a new handle
confined extern fn send<T>(self: Inbox<T>, esc m: T)             # writes through self only
confined extern fn push<T>(self: &Array<T>, esc x: T)            # keeps x in self's place
confined extern fn op_setIndex<K, V>(self: &Map<K, V>, esc key: K, esc value: V)
```

## Stress examples

Regression cases the prototype's tests start from, each from a review round:

```ista
let (a, b) = pair([1]); a.push(2)                      # fine: pair returns (xs, clone(xs))
batch.push(o); batch.push(o); return batch             # error: write batch.push(clone(o))
let seen = []; seen.push(o); seen.push(o); seen[0].lines.push(l)   # error at the second push
const big = orders.find(isBig); orders.push(o)         # fine: the result holds an element
slot.put(order); order.lines.push(l)                  # error: write slot.put(clone(order))
const items = cart->items; outbox.send(m); log(items)  # fine: send writes through an Outbox only
const items = h->items; await x; log(items)            # error: write clone(h->items)
state->cart.reset(state)                               # error: an argument reaches the lent root
f(&u->cart, &w->cart)                                  # error: the handles may alias
clearCart(current())                                   # fine, but the caller writes ambient state
listen(bus, fn xs: archive->last = xs)                 # error unless listen's f is fn(esc …)
updateAt(&m, "a", fn v: { log->n += 1; v.push(1) })    # error: updateAt lends to f
const f = render(rows); select: case await f: … case await time.delay(1s): …; rows.push(r)   # error: f may live on
let active = users.filter(isActive); active.push(a)    # fine: filter's top node is fresh
let ls = orders.map(fn o: o.lines); ls[0].push(l)      # error: the result holds orders' lines
rows.reduce([], fn acc, r: { acc.push(r); acc })       # fine: reduce declares mut initial
const lease = acquireLock(a); await record(lease); debit(a)   # fine: lease held to block end
let p = ORIGIN; p.x = 1                                # fine: pinned, the constant stays
n->edges.sort()                                        # fine: sort writes through self only
fn fold<T, A>(xs: Array<T>, mut acc: A, f: fn(A, T)) -> A: { const first = acc; f(acc, xs[0]); first }   # error: f may keep acc; clone it
fn each(c: Cart, f: fn(Array<Item>)): f(c->items)      # error: write f(clone(c->items))
const items = cart->items; rows.map(fn r: r.total); log(items)   # fine: the lambda writes nothing
```

## Why

- **It fails safe where it can.** A wrong fact costs a copy, and a lend's holds copy a container
  instead of dangling; lowering's holds are exact and verified.
- **Two written words, one summary.** What decides ownership at run time is written; everything else
  is one inferred summary, over four named relations, with one substitution rule.
- **One invariant.** A node's extra holders come from `clone`, and one holder at most leaves a flow
  without it.
- **One machinery.** Every heap value is counted by the disposables' machinery; only values actually
  shared pay for it.
- **Little to write:** `clone` where a second holder is made, `mut` and `esc` where a parameter's
  value is changed or kept, and `confined` only as a claim.

## What changes in behaviour

- A second holder of a value that a write opens an `Array` or `Map` node through, or that leaves a
  flow beside another, not made by `clone`, is an error on its line.
- A value written in place stops being copied once its other holders let go.
- A parameter's own value is read-only by default: a function changing it says `mut`, and one
  keeping it says `esc`, for every value type.
- Editing a function's body can change what its callers need, since summaries are inferred over the
  whole program; the error names the callee's line.
- A disposable-reaching variable passed to a `mut` parameter copies, since it holds the value to its
  block's end.
- Adding a field that may reach a disposable (a future, a plain `fn`) to a struct moves its variables
  from last-use to block-end release, so `let b = a; b.push(r)` may start asking for `clone`; the
  error names the field, and offers `inert fn` for a function field.
- `orders[id].ship(outbox)` on a root other code reaches (`state->orders[id]`) is an error when `ship`
  writes ambient state; the error offers `let o = clone(state->orders[id]); o.ship(outbox);
  state->orders[id] = o`.
- `&` to an element or a handle's value changes it in place; overlapping `&` in one call, by path or
  through handles that may alias, and an argument reaching the lent root are errors. `&` to a user
  container's element, and assignments opening an unbounded node through one, are errors.

## Spec changes

- §6.1: `mut` and `esc` as contextual parameter words for every value type; a by-value parameter
  changed or passed by `&` only when `mut`; a `&` parameter takes no word; the error for keeping a
  borrowed parameter offers `esc` or `clone`. §6.3: overloads. §6.4: `Args` items with `mut` and
  `esc`, and their fitting. §2.2 and the cheat sheet: `mut`, `esc`, `confined`.
- §7.2: copy events, the holder invariant, `clone` as the cause, summaries. §7.3: one `&`; lends,
  overlap by path and through aliasing handles, the lend's start, holds and end check; the async
  ban; user containers' elements. §10.2: an element of `Array` and `Map` is a place, no longer read
  with `op_index` and written back.
- §8.2: requirements written `confined`. §9: `confined` beside the marks.
- §14: a snapshot keeps the sharing of counted nodes. §16: every heap value counted; release by
  type; pinned holders; the cycle rule only for disposables. §18: test builds assert the guarantee.
  §5.5: `@UnboundedSize`, `@Fresh`, `@From`. §17.2: externs claiming `confined`, `mut` and `esc`.
  §19: `clone`, stated up front as an O(1) share.

## Implementation notes

- **Stage 1:** `lifetimeOf`'s `inPlace` class joins `counted`, reading `@UnboundedSize` and a function
  type's `Send` (a Definition format version bump); `Lifetimes.#shared` goes; codegen's `holders.ts`
  emits let-go at last use (borrows and lends included), or at block end for disposable-reaching
  types; lazy counts, pinned holders, test-build tokens and causes in
  `runtime/run/holders/lifetimes.ts`; the Definition verifier extended to borrowed registers;
  literals built fresh; the snapshot format keeps the sharing of counted nodes, which
  `snapshot/format.ts` drops today (a format version bump).
- **Stage 2:** the held-read predicate beside `flow-ir.ts`, the one flow analysis both lowering and
  the checker run; `checker/rules/lifetimes` widened to every heap value, computing the summaries of
  rule 5 bottom-up over the whole program, with the four relations as one module; `mut` and `esc`
  checked against bodies; element place steps in the Definition (a format version bump); lends that
  open their path and hold its containers; the slot checks.
- **Testing:** the stress examples first; then the test-build token assertion over fast-check
  generated programs, since a hole in a fact derivation is cheap to generate and silent otherwise;
  golden tests pin the std's summaries.
- **Migration:** `clone` across the std's `.ista`, the examples and the corpus; `mut` on functions
  changing a parameter's own value, `esc` on ones keeping it; `@UnboundedSize`, `mut`, `esc`,
  `confined`, `@Fresh` and `@From` on the std's natives.

## Left for later

- A mutable accessor for user containers (Swift's `_modify`), giving their elements places.
- Skipping holds for registers lowering proves unique, once the extended verifier covers it.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible; `clone` is an O(1)
  share marking the cause.
- Every heap value is counted with the disposables' machinery, and the sticky mark goes; counts are
  installed only once a value is shared; permanent holders pin; the cycle rule only for disposables.
- A variable lets go at its last use, or at its block's end when its type may reach a disposable.
- Two stages, each keeping meaning, the guarantee arriving with the second; no stage waits on
  measurements, since no production code exists to measure.
- Two written parameter words, `mut` and `esc`, orthogonal copy facts, contextual, for every value
  type (handles, futures and primitives take neither), checked; `mut` is declared, never conditional.
- Packages are compiled together, with no boundary: every other fact is one summary inferred over the
  whole program, with no new syntax; `confined` is its written claim of "no ambient writes".
- `@UnboundedSize` stays written; recursive types aren't copy events.
- `&` is one reference to a place; overlap is by path and through aliasing handles; a lend opens its
  path and holds its containers; a user container's element has no place.
- Proposal 25A (ownership) is the alternative.

## Rejected and reverted, with reasons

Kept so that later reviews don't reopen them.

- **Package boundaries hiding bodies: removed.** Packages are compiled together, so the written
  forms and conservative defaults that existed only to cross a boundary go: cross-package result
  defaults, written `confined f` on function parameters, the signature-only reading of "only
  called", the std trusted as a special case, and the cross-package dead end for getters and
  factories.
- **One boolean fact per counterexample: replaced** by one per-function summary over four named
  relations with one substitution rule. Conditional `confined`, `confined f`, the handle-touch fact,
  "only called" and conditional `esc` were each a partial summary; the handle-touch fact counted
  reads, which made a comparator-driven `n->edges.sort()` an error.
- **"Reach" for four relations: split** into *contains*, *may share*, *reaches* and *may alias*. One
  direction of containment let wrappers and siblings slip past conditional `esc`.
- **Generic opacity used optimistically: removed.** A type parameter in a result counting as unable
  to hold a callback let `orders.map(fn o: o.lines)` copy with no `clone`; values through callbacks
  are tracked by substitution.
- **Two `&` through handles compared only by path: replaced;** handles that may alias compare by the
  path after the handle, as §7.3's handle rule did.
- **Merging `@Keeps` into the "kept" parameter word: rejected** (three times proposed). The parameter
  word says a callee *may* keep an argument, which is all a copy needs; `@Keeps` says *which handle
  parameter* holds which parameter, which §16's cycle analysis needs. It is the natives' form of the
  summary's *keeps p in*.
- **`let` and `const` as parameter words: replaced** by `mut` and `esc`. They mixed writing and
  keeping, and `const` parameters reaching through handles would have meant something `const`
  locals don't.
- **`const fn` as the function-level word: rejected;** `confined` stays.
- **Parameters mutable by default, with a marker to promise read-only: rejected.**
- **`~`, `keep` and `escaping` for the "outlives the call" word: `esc` chosen.**
- **Letting go at last use for every type: reverted for types that may reach a disposable.**
  `const lease = acquireLock(a); const audit = record(lease); await audit; debit(a)` would release the
  lock before `debit`.
- **Three stages: merged into two.** Until elements and handle values are places, today's copy-in
  makes `m[k].push(e)` a copy event no `clone` can fix.
- **Unmarked functions keeping any argument: reverted.** Only `esc` parameters are kept.
- **Skipping holds for registers lowering judges unique, in stage 1: removed.**
- **Diagnostics only, with no `clone`: rejected.** It gives up the guarantee in the source.
- **Deferring user-written `confined` to a std claim: rejected.**
- **Removing owned parameters: rejected;** `mut esc` keeps them.
- **Counting only values reaching an unbounded node, keeping the sticky mark for the rest: replaced**
  by one counted class.
- **Disposing at last use for disposables: rejected.** Guards are held only for their lifetime.
- **A runtime borrow count instead of static checks: rejected.** Errors would reach users at run
  time.
- **The `Effects` reshape of `Fn`, per-type and per-path `confined`, `isolated`, `op_modify`, and
  `replace`/`takeOut`/`swapAt`:** removed or left for later.
- **Deriving `@UnboundedSize`: rejected;** it stays written.
- **Flipping `confined`'s default (writers marked): rejected;** inference removes the burden instead.
- **`@Opaque let`, then `const` parameters, for "kept, never changed": replaced** by `esc`.
- **`mut` covering writes to handles reachable from a parameter: reverted.** It charged callers a
  `clone` for `rename(o)`, which only writes `o.owner->name`, and contradicted §7.1.
- **`esc` including "returned" and stores into local composites: reverted.** Returning is the result
  summary; a part of a local composite ends with it.
- **Conditional `mut`: reverted.** A higher-order function is compiled once and its parameters are
  borrowed, so a lambda changing what it is given would copy with no `clone` site.
- **`confined` forbidding every handle write: replaced** by *writes through p* per parameter plus
  *writes ambient*.
- **Parameter words scoped to types reaching an unbounded node: replaced** by words for every value
  type, so adding a collection field breaks no signature.
- **"A `mut` parameter changed only through callbacks costs callers nothing": dropped.**
- **Result facts written as `-> fresh T` and `-> from(a) T`: removed** (the human's choice: no new
  syntax); they are inferred.
- **`clone` renamed: not taken.**
- **"The callee must be confined" for every lend: narrowed** to roots other code can reach.
- **A `select` ending a named future's hold: reverted.** A losing named future lives on (§15.4).
- **Parameter words on handles and futures: removed.** Keeping them never copies.
- **Restoring copy-in for user `Indexable` elements as sugar: not taken;** the human dropped copy-in
  so `&` has one meaning, and a mutable accessor is left for later.
- **Exporting inferred facts in a compiled package interface: not applicable;** no such interface
  exists, since packages are compiled together.
