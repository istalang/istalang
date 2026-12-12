---
description: proposal 25B of docs/proposals (25A, ownership, is the alternative) — visible copies over copy-on-write, in two stages: every heap value in one counted class, released at last use or, when its type may reach a disposable, at block end, with counts installed only once a value is shared; one holder invariant over nodes, `clone` as an O(1) share marking each extra holder; a parameter's own value read-only by default, with two orthogonal words, `mut` (its own value may change) and `esc` (reachable after the call by anything but the result); `confined` (writes no shared state but handle state its arguments reach) inferred and written to claim it; result facts inferred, never written; `&` one reference to a place, lends holding their containers; read before changing value semantics, `clone`, `&`, parameters, holders and counting, or how the checker reports copies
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
calls, §6.3's conversions). A wrong checker fact or std claim costs an unmarked copy, never meaning,
except under a lend, where it costs a panic at the lend's end (rule 7);
lowering's holds and let-gos must be exact, and the verifier checks them (rule 3).

Proposal 25A (ownership) is the alternative that removes copy-on-write. Section numbers refer to
`docs/spec/`.

## Stages

An implementation order; each stage keeps programs' meaning, and the guarantee arrives with stage 2:

1. **Runtime holders** (rule 3): one counted class, release by type, lazy counts. No program changes
   meaning.
2. **Visible copies** (rules 1, 2 and 4 to 7): the checker's demands, parameter words, `confined`,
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

fn addLine(self: &Order, esc l: Line): self.lines.push(l)   # confined, as its body shows
orders[id].addLine(l)             # refers to orders[id]: in place, no copy
```

## The model

Holders form a graph: each node of a value has the holders that reach it. The runtime knows that
graph exactly, by counts. The checker over-approximates it, statically, in **one flow analysis**,
the held-read predicate moved beside `flow-ir.ts`: lowering runs it trusting no fact, so holds and
let-gos are exact; the checker runs the same analysis with the facts below as permissions, so what
it accepts is a subset of what the runtime does by construction. Every fact (parameter words,
`confined`, result facts) is a summary of that graph, written (parameter words, a `confined`
claim, a std annotation) or inferred; a fact may over-state
what a function does, never under-state it.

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
- **Three classes of holder:**
  - **flow-local:** a variable, a local composite's part, a call in progress; it ends where the flow
    shows (a variable at its let-go, rule 3; a part when its composite does);
  - **the result:** handed to the caller, which tracks it through the result facts (rule 5);
  - **kept:** a store into a handle's state, a transient or a constant, an `esc` argument, a capture
    by a closure that outlives the call; it ends at no point the flow can see. An `esc` argument of a
    confined call that touches handle state only through its `&` parameters (rule 7's fact, so it can keep
    the argument nowhere else) becomes a part of those places' roots instead: flow-local when the root is, so `seen.push(o)` into a local `seen` is a
    part of `seen`, like `[o]`.
- **At most one holder leaves:** every holder that leaves the function, kept or in the result,
  counts. So `(xs, xs)` and pushing `o` twice into a returned `batch` need `(xs, clone(xs))` and
  `batch.push(clone(o))`. Two holders of one value inside the flow's own composites count as two:
  opening it through one while the other lives is a copy event. Every value leaving a flow has
  disjoint parts, which lets the receiving flow trust "one holder"; `let (l, r) = xs.partition(p)`
  stays free.
- **State the flow reads but doesn't own** (a handle's state, a constant, a transient) leaving through
  the result or kept is a second holder leaving, so the callee writes the `clone`, once:
  `fn items(c: Cart) -> Array<Item>: clone(c->items)`; callers trust every result.
- **Futures** end where the flow awaits one to its value or releases its last holder of it (`drop`,
  block end), unless it escapes. A `select` ends only the futures its own cases made: a named future
  losing a `select` lives on (§15.4), and its frame still holds its arguments. A read through `->` or
  of a transient ends at its last use.
- **The demand** is made on the line where the extra holder appears, and the quick fix inserts
  `clone` there. While an extra holder lives, the flow may not open the value, nor stay live across
  **code that may open it** (rule 6).
- **Generic bodies** are checked once (§8.1), so a type parameter counts as reaching an unbounded
  node, and generic code writes `clone` where `T` might be an array, at O(1). A `clone` the analysis
  finds unneeded, or of a handle, is a warning outside generic code. Lends rooted at a `&` parameter
  are the one check a body leaves to its callers (rule 7).

### 3. Runtime holders: one counted class

Stage 1, and the base of the rest.

- **One counted class.** Every heap value not behind a seam is counted: `lifetimeOf`'s `inPlace`
  class joins `counted` (`definition/tables/type-facts.ts`), and today's sticky shared mark
  (`Lifetimes.#shared`) goes, so one mechanism answers "may this write happen in place".
- **Release by type.** A variable, or a `mut` or `esc` parameter (a plain parameter is borrowed and
  holds nothing), whose type may reach a disposable lets go at its
  block's end, as today (§16), since `dispose` is observable and guards rely on block scope (`const
  cleanup = onExit { … }`, a lock, a lease). Every other variable lets go at its last use, which
  includes the last use of every borrow and lend taken from it. The checker mirrors it, and the
  error for `let more = jobs; more.push(next())` on an `Array<Future<…>>` offers `clone(jobs)` or
  `drop jobs`, naming why `jobs` lives to its block's end.
- **One predicate for "may reach a disposable":** the checker's answer, an `inert fn` included, is
  carried into the Definition as a function type's `Send`, and `lifetimeOf` reads it.
- **Lazy counts.** A value carries a count only once it is shared: the first second holder installs
  it, a let-go decrements it, and at one it is dropped. A never-shared value pays nothing.
- **Pinned holders.** The constant pool, constants and `json.encode`'s memo (`WrittenJson`, declared
  by a keep claim on `encode`) pin their values: a pinned count is never dropped, so `let p = ORIGIN;
  p.x = 1` copies and the constant stays. "No count" means exactly one holder on every creation path,
  natives' `adopt` and snapshot restore included. Literals reaching an unbounded node are built fresh.
- **The same machinery as disposables.** Counted values already have exact let-go on every path
  (register overwrite, block exit, unwinding, captures, async frames, natives); the widened class
  reuses it, its snapshot restore and its Definition verifier balance, which is extended so a
  borrowed register is read only while its source still holds on every path. A disposable's count
  must reach zero to run `dispose`, so §16's cycle rule applies to values reaching one; any other
  value needs its count to read one, never zero, so handle graphs stay legal.
- **Async frames** hold their by-value arguments until they end.
- **Test builds** give each hold a token, released by its let-go, and record its cause, passed to
  each child a node copy shares: `owned()` fails when it copies an unbounded node with more than one
  live holder not made by `clone`.

### 4. Parameters: two orthogonal words

A parameter says two independent things about the argument's own value: whether the callee may
**change** it, and whether it may be **kept** after the call.

| Written | Changes its own value | Kept after the call |
|---|---|---|
| `o: T` | no | no |
| `mut o: T` | yes | no |
| `esc o: T` | no | yes |
| `mut esc o: T` | yes | yes |
| `o: &T` | the caller's place (§7.3) | no |

- **Both are copy facts only.** Writing a handle reachable from a parameter changes no value, as
  §7.1's immutability stops at handles, so it needs no word: `fn rename(o: Order): o.owner->name =
  "x"` and `inbox.send(m)` compile as they are, and `confined` (rule 5) tracks such writes.
- **`mut`** lets the callee change its own holder of the value: a copy event at the caller when the
  caller still uses the value, none when it passes its let-go (`sorted(zs)` sorts in place).
- **`esc`** means reachable after the call by anything but the result: stored in a handle's state, a
  transient, a constant or a `&` parameter's place, or captured by a closure that outlives the call.
  Returning a parameter or a part of it is not keeping it; the result facts cover that (rule 5). A
  plain parameter kept is an error whose fix writes `esc x`, or `clone(x)`.
- **Uniform for every value type** (structs, tuples, enums, arrays, maps, type parameters): `mut`
  governs whether a parameter's value may change and `esc` whether it may be kept, for `Person` as
  for `Array`, so adding a field to a struct changes no signature. Only the caller's `clone` demand
  depends on the type: it arises only where a value reaches an unbounded node, or a type parameter.
  Primitives (`Int`, `String`, …), handles and futures take neither word, since keeping or sharing
  them never copies, nor do optionals and unions of them; a union with a value-type member takes
  the words; a function type takes `esc` only.
- **Checked against the body,** so a declaration's signature tells callers everything about its
  parameters. Natives claim them: `push`'s `x`, `op_setIndex`'s `value`, `put`'s `value`, and a map's
  new key and value are `esc`. A value-type parameter `@Keeps` names as kept must be `esc`; a
  handle or future it names takes no word, as above.
- **`esc` is conditional on function arguments that are only called; `mut` is declared.** Whether
  a function parameter is *only called* is read from the signature, with no new word: it is when it
  isn't `esc` and the result's type can't hold it, a type parameter in the result counting as
  unable to (§8.1: generics are opaque), so `map`, `reduce` and `find` keep conditional `esc`. Both are checked against the body (a kept
  function value needs `esc`, a returned one is the result fact), and an extern says them too. An
  `esc` function parameter is judged by its declared type, so `fn listen(bus: Bus, esc f: fn(esc
  Array<Int>))` must write the inner `esc`, and a lambda that keeps its parameter doesn't fit a plain
  `fn(T)` there. For an only-called parameter: in a higher-order function's body, a call to it
  counts as keeping its arguments for every later opening in that body (`f(xs); xs.push(1)` on a
  `mut xs` needs `f(clone(xs))`), puts no `esc` word on the body's own parameters, and never
  changes them unless the declared type says `mut`. At each call, the `esc` words of the
  lambda passed, read from its body as its types are, apply to the arguments whose type reaches that
  lambda parameter's type; so a lambda that keeps its parameter doesn't force `esc` onto the
  higher-order function. Keeping is a checker fact only, so this changes nothing at run time. `mut`
  can't be conditional: the higher-order function is compiled once and its own parameters are
  borrowed, so a callback that changes what it is given must be allowed by the declared type,
  `reduce(mut initial: A, f: fn(mut A, T) -> A)`, and a lambda with a `mut` parameter fits only such
  a type. A lambda's parameter takes `mut` from the expected type's item; where nothing is expected,
  it is written (`fn mut acc, r: …`).
- **What the caller pays:** a `mut` argument still used afterwards needs `clone`; an `esc` argument
  is a kept holder (rule 2), so the caller needs `clone` when it later opens its variable, or stays
  live across code that may open the kept value, while the kept holder lives:
  `slot.put(order); order.lines.push(l)` asks for `slot.put(clone(order))`, and `batch.push(order);
  log(order.id)` needs nothing.
- **For an async function,** "the call" lasts until its future ends.
- **Function types record both words** before each item, as `Fn`'s `Args` records `&T` (§6.4):
  `fn(mut A, esc T) -> A`, `Fn<(mut A, esc T), A>`. A function doing less with its argument fits where one doing more is expected,
  through §6.4's wrapper: plain ≤ `esc` ≤ `mut esc`, and plain ≤ `mut` ≤ `mut esc`. A witness may do
  less than its requirement.
- `mut`, `esc` and `confined` are contextual: keywords only before a parameter, a parameter's type
  item or a function head, so identifiers with those names stay legal. None tells overloads apart
  (§6.3).

### 5. `confined`: shared state

Parameters say what a call does to its arguments' values; `confined` says what it does to shared
state. A function is **confined** when the only shared state it writes is handle state reachable from
its arguments: no context constant, no transient or cell it didn't create, and no handle reached
otherwise; it passes no `&` parameter on to an async call, and releases nothing whose `dispose` isn't
confined. Its calls compose by reach, §9.1's implicit calls included: a confined call writes only
what its arguments reach, so the caller stays confined only when those arguments come from its own
parameters or from values it created, not from a context constant, a transient or a handle read
otherwise.

- **Judged at each call by reach,** defined once: a non-function argument reaches the handle types
  its type can reach, through handle state too (a handle whose state holds another reaches both); a
  type parameter and an `any(Trait)` type, at any depth of an argument's type, reach every handle
  type (a function field adds nothing: a confined callee never calls a stored function value); a function argument reaches what its own body writes, a lambda judged
  where it is written, a stored function value everything. Writer and caller use the same reach. A confined call may write handle
  state its arguments reach, and nothing else. So `rows.map(fn r: r.total)` writes nothing,
  `outbox.send(m)` and `slot.put(v)` are confined, and `const items = cart->items; outbox.send(m);
  log(items)` needs no `clone`, since an `Outbox` can't reach a cart's items.
- **Where an argument comes from:** a call's result that reaches a handle counts as read from
  elsewhere, not as the flow's own, unless the flow created it, so `clearCart(current())`, with
  `current()` returning a handle from a context constant, makes its caller unconfined.
- **Result facts** answer, once, what a result holds, its nodes and its handles alike. They have no
  syntax; they are inferred from bodies:
  - by default, a result may hold every argument whose type can reach the result's, and a handle it
    returns counts as read from elsewhere;
  - *fresh*: the result's top nodes, those it reaches without crossing an element, are new, so
    writes to them need no `clone`, and a new top-level handle counts as created by the caller, so
    a function that creates its own inbox (`Inbox.create`, `Slot`, `holder()`, `onExit`) and writes
    it stays confined;
  - *from* some parameters: what lies below the top nodes may be held only by what those
    parameters reach, so a getter (`o.cart().clear()`) counts as acting on `o` and stays confined,
    and the language server can mark `cart.items().push(i)` as a possible paying write. Fresh but
    not from any parameter, what lies below may be held by any argument or shared state, by type;
  - `filter` is fresh and from `self`: a new array of `self`'s elements, so `active.push(a)` needs
    no `clone`, and `active[0].lines.push(l)` asks for one.

  Within a package they are inferred; the std's are trusted as inferred, since it ships with the
  toolchain, and golden tests pin them; across user packages a result takes the default. There a
  caller that must be confined (a written `confined` claim, a lend on a shared root) gets a hard
  error from another package's factory or getter, which no word removes; its way out is to create
  the handle in the calling package, or to read it from its own arguments. The std's natives state
  the same facts by std-only annotations, `@Fresh` and `@From(self)`, beside `@Keeps` (§5.5).
- **Inferred from the body within a package,** as a greatest fixpoint over recursive functions, so a
  plain function is free; a caller's error names the write that made a callee unconfined. A lambda
  writing a cell its enclosing function created counts as that function's own write when inferring
  the enclosing function, but the lambda itself is unconfined at its call; that call then opens
  only what the lambda's judged writes reach, the cell, so `xs.forEach(fn x: n += x)` beside
  `const items = cart->items` asks for no `clone`. A function writing the
  transient its own outermost call made (a memo, §7.1) is confined for callers outside it; only its
  own recursion treats those writes as code that may open.
- **Written as an explicit claim:** `confined fn f(…)` makes the body an error if it breaks the claim.
  Across a package boundary only the written claim counts. A trait requirement declared `confined`
  binds every witness, and a call through `any(Trait)` to it is confined; §8.4's requirements aren't,
  since a computed index or text may track reads through a transient (`examples/FormBuilder`). An
  extern may claim it (rule 8).
- **Conditional on function arguments,** as Swift's `rethrows` is: a call is confined when its
  callee is and each function argument is a lambda confined at that call (bound to a local `const` or
  not), a named confined function, or a confined function's own function parameter. A stored
  function value, or `any(Trait)` otherwise, is never confined. `Fn` carries no `confined`.
- **A function parameter written `confined`** (`fn updateAt(m: &Map<K, V>, k: K, confined f:
  fn(&V))`) is a requirement at each call: an argument that isn't confined is an error. A body may
  lend only to a function parameter written so, which the signature then shows, and a body passing
  it on to another such parameter needs it written too, so `updateAll` calling `updateAt` carries
  the requirement up to its own callers.

### 6. Facts, and code that may open a place

- **Copy facts come from signatures, and three body facts:** parameter words (rule 4); an async call's future holds every
  by-value argument until it ends. Three facts are read from bodies within a package: `confined`,
  which has a written claim for use across one, the result facts (rule 5), which have none and take
  their default across a user package, and §16's cycle facts, as today. The std's are trusted as
  inferred.
- **Code that may open a place,** cited by rules 2, 4 and 7, is what the one flow analysis (the
  model) counts, with facts as permissions: a release (reassigning, `drop`, a block exit, a
  temporary), judged as the call `dispose(x)` under the reach rules, so even a confined `dispose`
  opens the handle state `x` reaches; a call taking it through a `mut`
  or `&` parameter; for handle state, a call one of whose arguments reaches a handle of that
  state's type (reach as rule 5 defines it, by type, since handles alias), or one that isn't
  confined; for other shared
  state, a call that isn't confined; the flow's own opening of it; and a wait (`await`, a `select`), since other executions
  run during one. These are the cases the held-read predicate (`held-reads.ts`, moving beside
  `flow-ir.ts`) counts, and lowering uses it trusting no fact or claim.
- **Test builds assert the guarantee** (rule 3).

### 7. `&` refers to the place

Part of stage 2. §7.3 changes: `&` on a variable, a field path, an element of an `@UnboundedSize`
container or a handle's value (`&sigs`, `&p.items`, `&orders[id]`, `&state->cart`) is a reference to
that place. The callee changes it in place, and code reading the place during the call sees the
change, as `&` to a variable does today. The copy-in and write-back of elements and handle values go.

An element or a handle's value lives in a slot its container can move or remove, so while one is
passed by `&` (**lent**):

> Nothing but the reference may write a path that overlaps the lent place's root.

- **Overlap** is by path: two paths overlap when one is a prefix of the other, and element steps
  always overlap. `f(&p.a, &p.b)` is fine; `swap(&a[0], &a[1])` and `f(&xs, &xs[0])` are errors, so
  no two `&` of one call overlap, replacing §7.3's "one variable may be passed by `&` twice".
- **Arguments are evaluated first,** then the lend starts: it finds its slot (a missing key panics, as
  `op_index` does), opens the path by copying each shared node down to the slot, and holds every
  container on it.
- **Nothing the call runs may open the lent root,** by rule 6's one predicate: no other argument,
  in any mode, may reach an overlapping path, and no argument, the lent one included, may reach a
  handle whose state holds the lent root (`store->cart.checkout(store)`, and `state->cart.reset(x)`
  when a `Cart` holds its `Store`, are errors; such back-reference lends are rejected by design). In
  any body, a lend rooted at a `&` parameter leaves this back-reference check to each caller, where
  the argument's concrete type is known, so `updateAt<K, V>` and
  `fn press(ws: &Array<Widget>, i: Int): ws[i].mark()` lend. Callers make the check for every `&`
  argument, read from the signature alone (the `&` mode), so the deferral needs no body fact.
  The back-reference check is skipped for a callee that touches handle state only through its `&`
  parameters, reading and writing nothing through any other handle: inferred within a package, and
  claimed by the std's `&` natives (`push`, `op_setIndex`, `delete`) and trusted for its `.ista`
  ones (`sort`, its comparator judged at the instantiation). Rule 2 uses the same fact together with
  `confined`, since a call may also keep an argument in a cell; this check uses it alone. So a recursive handle graph mutates as
  today: `n->edges.push(m)` and `n->edges.sort()` on `Node{edges: Array<Node>}`, and a generic
  `q->items.push(x)`. For a root the predicate counts reachable by this flow alone (an uncaptured local not
  passed by `&` to a running async call), that is all: `orders[id].ship(outbox)` lends
  even when `ship` logs to a context constant. For a root in handle state, a cell, a transient or a
  `&` parameter's place, the callee must also be confined. Since every argument overlapping the
  lent place is excluded here, a callee never needs to guard its own reads against its `&`
  parameter. A body lends to a function parameter only when it is written `confined` (rule 5):
  `fn updateAt(m: &Map<K, V>, k: K, confined f: fn(&V)): f(&m[k])`.
- **No lends to async functions,** as today; a confined function passes no `&` parameter on to one.
- **The lend's holds** make a write the checker missed copy the container instead of moving the slot
  under the reference, so no reference dangles. Writes through the lent reference never open the
  containers the lend holds, only the lent node, so `self = Order{}` stores in place unless a
  `clone` also holds the node.
- **At its end,** the lend finds its slot again from the root, and panics if it no longer holds the
  node the lend last stored there; a
  reassignment through the `&` or a copy-on-write copy stores a new node, which the check follows.
  The check stays in production, turning a callee's writes lost to an orphaned node after a wrong std
  claim into a panic instead of silent data loss.
- **Releases run when they happen,** as through `&` to a variable.
- **A user `Indexable`'s element has no place:** `&g[i]`, `g[i].f()` for a `&self` method, and an
  assignment that opens an unbounded node through it (`g[k].items[0] = v`) are errors whose fix
  writes `let e = clone(g[i]); e.f(); g[i] = e`. Assignments that open no unbounded node (`g[k].x =
  v`, `g[k] += 1`, §10.2) stay.

### 8. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5): `@UnboundedSize` on an
extern value struct; `confined` on an `extern fn` (the `&` natives of an `@UnboundedSize` struct,
`push`, `op_setIndex`, `delete`, are confined, the `dispose`s of what they release added per
instantiation); `mut` and `esc` on its parameters; what its result holds (`@Fresh`, `@From(self)`)
and keeps (`@Keeps`, `declaration-summaries.ts`); and `json.encode`'s keep claim.

## Worked example: prelude signatures

```ista
fn map<T, U>(self: Array<T>, f: fn(T) -> U) -> Array<U>           # plain: reads self, builds anew
fn filter<T>(self: Array<T>, keep: fn(T) -> Bool) -> Array<T>   # inferred fresh, from self
fn find<T>(self: Array<T>, f: fn(T) -> Bool) -> T?                # plain: the result fact
fn reduce<T, A>(self: Array<T>, mut initial: A, f: fn(mut A, T) -> A) -> A   # callbacks may change acc
confined fn sort<T: Comparable>(self: &Array<T>)                 # .ista, written: lends need it
fn create<T>() -> Inbox<T>                                       # inferred fresh: a new handle
confined extern fn send<T>(self: Inbox<T>, esc m: T)              # writes only state reachable from self
fn sorted<T>(mut self: Array<T>) -> Array<T>                      # changes its own holder
confined extern fn push<T>(self: &Array<T>, esc x: T)             # keeps x in self's place
confined extern fn op_setIndex<K, V>(self: &Map<K, V>, esc key: K, esc value: V)
```

`const big = orders.find(isBig); orders.push(o)` needs nothing: `push` opens `orders`' node, which
`big` doesn't hold.

## Stress examples

Regression cases the prototype's tests start from, each from a review round:

```ista
let (a, b) = pair([1]); a.push(2)                      # fine: pair returns (xs, clone(xs))
batch.push(o); batch.push(o); return batch             # error: write batch.push(clone(o))
const big = orders.find(isBig); orders.push(o)         # fine: the result holds an element
slot.put(order); order.lines.push(l)                  # error: write slot.put(clone(order))
const items = cart->items; outbox.send(m); log(items)  # fine: send reaches no cart
const items = h->items; await x; log(items)            # error: write clone(h->items)
state->cart.reset(state)                               # argument reaches the lent root: error
clearCart(current())                                   # fine, but the caller is unconfined
listen(bus, fn xs: archive->last = xs)                 # error unless listen's f is fn(esc …)
updateAt(&m, "a", fn v: { m = [:]; v.push(1) })        # error: updateAt's f is written confined
const f = render(rows); select: case await f: … case await time.delay(1s): …; rows.push(r)   # error: f may live on
let seen = []; seen.push(o); seen.push(o)              # fine: parts of a local
let active = users.filter(isActive); active.push(a)    # fine: filter's top node is new
rows.reduce([], fn acc, r: { acc.push(r); acc })       # fine: reduce declares mut initial
const lease = acquireLock(a); await record(lease); debit(a)   # fine: lease held to block end
let p = ORIGIN; p.x = 1                                # fine: pinned, the constant stays
fn fold<T, A>(xs: Array<T>, mut acc: A, f: fn(A, T)) -> A: { const first = acc; f(acc, xs[0]); first }   # error: f may keep acc; clone it
const items = cart->items; rows.map(fn r: r.total); log(items)   # fine: the lambda writes nothing
```

## Why

- **It fails safe where it can.** A wrong checker fact or std claim costs a copy, and a lend's holds
  copy a container instead of dangling; lowering's holds are exact and verified.
- **Orthogonal parameter words, copy facts only.** What a call does to an argument's value is
  written once, in two independent words, and read by every caller; writes to shared state are
  `confined`'s.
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
- An `any` field reaches every handle type (rule 5), so a call taking a struct that holds one counts
  as possibly opening any handle's state, and reads through `->` held across it need `clone`.
- Adding a field that may reach a disposable (a future, a plain `fn`) to a struct moves its variables
  from last-use to block-end release, so `let b = a; b.push(r)` may start asking for `clone`; the
  error names the field, and offers `inert fn` for a function field.
- `orders[id].ship(outbox)` on a root other code reaches (`state->orders[id]`) is an error when `ship`
  isn't confined; the error offers `let o = clone(state->orders[id]); o.ship(outbox);
  state->orders[id] = o`.
- `&` to an element or a handle's value changes it in place; an argument reaching the lent path,
  overlapping `&` in one call, and, for a root other code can reach, a callee that isn't confined,
  are errors. `&` to a user
  container's element, and assignments opening an unbounded node through one, are errors.

## Spec changes

- §6.1: `mut` and `esc` as contextual parameter words for every value type, `esc`
  conditional on only-called function arguments;
  the error for keeping a borrowed parameter offers `esc` or `clone`. §6.3: overloads. §6.4: `Args` items with `mut` and `esc`, and
  their fitting. §2.2 and the cheat sheet: `mut`, `esc`, `confined`.
- §7.2: copy events, the holder invariant, `clone` as the cause. §7.3: one `&`; lends, overlap by
  path, the lend's start, holds, exemption and end check; the async ban; user containers' elements.
- §8.2: requirements written `confined`. §9: `confined` beside the marks.
- §16: every heap value counted; release by type; pinned holders; the cycle rule only for
  disposables; a value-type parameter `@Keeps` names is `esc`. §18: test builds assert the guarantee. §5.5:
  `@UnboundedSize`, `@Fresh`, `@From`. §17.2: externs claiming `confined`, `mut` and `esc`. §14: a snapshot keeps the sharing of every node that carries a count, which lazy counts make
  cheap to find, so a `clone` before a wait stays O(1) across a commit. §19: `clone`, stated up front
  as an O(1) share.

## Implementation notes

- **Stage 1:** `lifetimeOf`'s `inPlace` class joins `counted`, reading `@UnboundedSize` and a function
  type's `Send` (a Definition format version bump); `Lifetimes.#shared` goes; codegen's `holders.ts`
  emits let-go at last use (borrows and lends included), or at block end for disposable-reaching
  types; lazy counts, pinned holders, test-build tokens and causes in
  `runtime/run/holders/lifetimes.ts`; the Definition verifier extended to borrowed registers;
  literals built fresh; the snapshot format keeps the sharing of counted nodes, which
  `snapshot/format.ts` drops today (a format version bump).
- **Stage 2:** the held-read predicate beside `flow-ir.ts`, the one flow analysis both lowering and
  the checker run; `checker/rules/lifetimes` widened to
  every heap value, reading parameter words and `confined`; `mut` and `esc` checked against bodies;
  `confined` inferred and checked beside `inert`; element place steps in the Definition (a format
  version bump); lends that open their path and hold its containers; the slot checks.
- **Migration:** `clone` across the std's `.ista`, the examples and the corpus; `mut` on functions
  changing a parameter's own value, `esc` on ones keeping it; `@UnboundedSize`, `mut`, `esc`,
  `confined` and result claims on the std's natives; `confined` on its `.ista` functions that lend
  into or are called under a borrow (`sort`).

## Left for later

- Finer `confined` facts (which handle types and paths a call writes).
- A `confined` field on `Fn`, so stored callbacks can be lent to.
- A mutable accessor for user containers (Swift's `_modify`), giving their elements places.
- Skipping holds for registers lowering proves unique, once the extended verifier covers it.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker makes its unbounded copies visible; `clone` is an O(1)
  share marking the cause.
- Every heap value is counted with the disposables' machinery, and the sticky mark goes; counts are
  installed only once a value is shared; permanent holders pin; the cycle rule only for disposables.
- A variable lets go at its last use, or at its block's end when its type may reach a disposable.
- Two stages, each keeping meaning, the guarantee arriving with the second; no stage waits on
  measurements, since no production code
  exists to measure.
- A parameter's own value is read-only by default; `mut` (changes it) and `esc` (reachable after the
  call by anything but the result) are orthogonal copy facts, contextual, for every value type
  (handles, futures and primitives take neither), checked; `esc` is conditional on
  only-called function arguments, read from the signature; `mut` is declared.
- Result facts (fresh, from some parameters) are inferred only, with no syntax; the std's are
  trusted, and across user packages a result takes the default. `confined` keeps its written claim.
- `confined`: writes no shared state but handle state reachable from its arguments, judged by type at
  each call; inferred within a package, written as a claim.
- `@UnboundedSize` stays written; recursive types aren't copy events.
- `&` is one reference to a place; overlap is by path; a lend opens its path and holds its
  containers; a user container's element has no place.
- Proposal 25A (ownership) is the alternative.

## Rejected and reverted, with reasons

Kept so that later reviews don't reopen them.

- **Merging `@Keeps` into the "kept" parameter word: rejected** (three times proposed). The parameter
  word says a callee *may* keep an argument, which is all a copy needs; `@Keeps` says *which handle
  parameter* holds which parameter (`@Keeps{["self": ["value"]]}` on `put`), which §16's cycle
  analysis needs. They stay apart, linked by one check: a parameter `@Keeps` names is `esc`.
- **`let` and `const` as parameter words: replaced** by `mut` and `esc`. They mixed two questions,
  writing and keeping, and `const` parameters reaching through handles would have meant something
  `const` locals don't (`ista const verdicts = Inbox.create(); verdicts.send(v)` writes a handle).
- **`const fn` as the function-level word: rejected** for the same reason; `confined` stays, about
  shared state, since parameters speak only of their values.
- **Parameters mutable by default, with a marker to promise read-only: rejected.** Callers would get
  the promise only through inference; read-only by default makes every signature tell callers what
  happens to their arguments, with no inference.
- **`~`, `keep` and `escaping` for the "outlives the call" word: `esc` chosen,** beside `mut`, `const`
  and `var`; its meaning is new, so a new word is fine.
- **Letting go at last use for every type: reverted for types that may reach a disposable.** A
  non-last holder letting go early moves disposal earlier when the remaining holder ends first:
  `const lease = acquireLock(a); const audit = record(lease); await audit; debit(a)` would release
  the lock before `debit`.
- **Three stages: merged into two.** Until elements and handle values are places, today's copy-in
  makes `m[k].push(e)` a copy event no `clone` can fix.
- **Unmarked functions keeping any argument: reverted.** Only `esc` parameters are kept.
- **Skipping holds for registers lowering judges unique, in stage 1: removed.** Lazy counts already
  make never-shared values free, and a wrong uniqueness judgment would change meaning.
- **Diagnostics only, with no `clone`: rejected.** It gives up the guarantee in the source.
- **Deferring user-written `confined` to a std claim: rejected.** Methods on handle state are the
  normal style for stateful workflows.
- **Removing owned parameters: rejected.** Every transforming function would copy, even given a
  temporary; `mut esc` keeps them.
- **Counting only values reaching an unbounded node, keeping the sticky mark for the rest: replaced**
  by one counted class.
- **Disposing at last use for disposables: rejected.** Guards are held only for their lifetime.
- **A runtime borrow count instead of static checks: rejected.** Errors would reach users at run
  time.
- **The `Effects` reshape of `Fn`, per-type and per-path `confined`, `isolated`, `op_modify`, and
  `replace`/`takeOut`/`swapAt`:** removed or left for later.
- **Deriving `@UnboundedSize`: rejected;** it stays written.
- **`confined` from signatures only: reverted** for shared state: a free function should be free, so
  it is inferred within a package, and written as a claim.
- **Flipping `confined`'s default (writers marked): rejected;** inference removes the burden instead.
- **`@Opaque let`, then `const` parameters, for "kept, never changed": replaced** by `esc`.
- **User-written `@Keeps` for cycle facts: not taken;** §16's cycle facts stay read from bodies.
- **`mut` covering writes to handles reachable from a parameter: reverted** (both reviewers). One word
  carried a copy fact and an effect, so `rename(mut o)`, which only writes `o.owner->name`, charged
  callers a `clone`, every inbox send needed `mut`, and it contradicted §7.1's "immutability stops at
  handles". Handle writes are `confined`'s; `mut` speaks only of the argument's own value.
- **`esc` including "returned" and stores into local composites: reverted.** It marked every getter's
  and search's argument kept for good (`orders.find(isBig); orders.push(o)` needed `clone`). Returning
  is the result fact; a part of a local composite ends with it.
- **Parameter words decided unconditionally by the signature: replaced for `esc`** by conditionality
  on function arguments, so a lambda that keeps its parameter doesn't force `esc` onto the
  higher-order function and its caller.
- **Conditional `mut`: reverted.** A higher-order function is compiled once and its parameters are
  borrowed, so a lambda changing what it is given would copy with no `clone` site anywhere
  (`rows.reduce([], fn acc, r: { acc.push(r); acc })`); `mut` is written in the declared type.
- **`confined` forbidding every handle write: replaced** by "only handle state reachable from its
  arguments, judged by type". The strict form made `send`, `put` and `take` unconfined, taxing every
  read through `->` held across a send and blocking lends like `orders[id].ship(outbox)`. A separate
  per-type `confined` level was not needed.
- **A confined call's writes judged without its arguments' origin: replaced** by composition by
  reach. A confined `clearCart(state)` with `state` read from a context constant made its caller
  look confined while it wrote the lent slot.
- **Parameter words scoped to types reaching an unbounded node: replaced** by words for every
  value type. Adding a collection field to a struct would have broken every function keeping
  or changing it, in every package, and left `p.name = "x"` ambiguous.
- **"A `mut` parameter changed only through callbacks costs callers nothing": dropped.** A body fact
  with no written form, which never applied to the prelude's `reduce` across the std's boundary.
- **Result facts written as `-> fresh T` and `-> from(a) T`: removed** (the human's choice: no new
  syntax). They are inferred within a package, trusted for the std, and default across user
  packages; the cost is noise `clone`s and unconfined calls around another user package's getters
  and factories.
- **Conditional `esc` for every function parameter: narrowed** to parameters that are only called. A
  stored function parameter would let a keeping lambda fit a plain type, and later calls through it
  would copy with no `clone`.
- **`clone` renamed: not taken.** The name stays settled; its spec entry says up front that it is an
  O(1) share whose copy lands at the first write on either side.
- **"The callee must be confined" for every lend: narrowed** to roots other code can reach. For an
  uncaptured local only overlap matters, so a log line deep in a callee no longer breaks lends.
- **A callee guarding its reads against its own `&` parameter: removed;** the caller already excludes
  every argument overlapping the lent place.
- **"Only called" read from the body: replaced** by a signature reading (not `esc`, not in the result
  type), and lend requirements written as `confined f`.
- **The fresh fact meaning no node of the result shared: narrowed** to its top nodes, with the from
  fact bounding what lies below; the deep reading was false for `filter`, whose elements are its argument's.
- **A `select` ending a named future's hold: reverted.** A losing named future lives on (§15.4).
- **Parameter words on handles and futures: removed.** Keeping them never copies.
- **The back-reference lend check for every callee: narrowed.** Read by type, it rejected every
  mutation of a recursive handle graph (`n->edges.push(m)` on `Node{edges: Array<Node>}`); a callee
  touching handle state only through its `&` parameters skips it.
