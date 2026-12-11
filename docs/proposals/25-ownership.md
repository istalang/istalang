---
description: proposal 25 of docs/proposals — explicit copies over unique ownership, replacing copy-on-write: borrowed and owned (`let`) parameters, moves at last use, `clone` as the only copy, `Copyable` defined by copy cost, scoped calls, borrowing consts and loops, static exclusivity, escaping closures, handle reads, and transients limited to copyable types; read before changing value semantics, parameters, closures' captures, references, transients or how values are copied
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-11
last_updated: 2026-12-11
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
source.** A variable owns its value uniquely, so nothing else can see a write, and no runtime
check is needed.

The model is Hylo's *mutable value semantics* (Racordon et al., 2022), with Swift's static
exclusivity. Section numbers refer to `docs/spec/`.

## Example

```ista
fn total(xs: Array<Int>) -> Int:          # borrowed: read-only, nothing copied
  xs.reduce(0, fn(a, x): a + x)

fn push<T>(self: &Array<T>, let x: T)     # owned: the caller hands x over

fn build(seed: Array<Int>) -> Array<Int>:
  let xs = clone(seed)                    # borrowed into mutable: the one copy, written
  xs.push(1)                              # in place, always
  const ys = xs                           # borrows xs: neither may change while ys is used
  const sum = total(ys)
  let rows: Array<Array<Int>> = []
  rows.push(xs)                           # error: xs is used later; write clone(xs)
  rows.push(clone(xs))
  xs                                      # last use: moved out
```

## Rules

### 1. Copyable types

A type is `Copyable` when a copy costs O(1) and nothing can change what it copied:

- **A bit copy:** `Bool`, `Float`, enums without payloads, and the like.
- **A counted pointer to something immutable:** `Int` (arbitrary precision), `String`, handles
  (§7.2), and functions, whose captures are immutable (rule 8).
- **Structs, tuples, unions and enums whose parts are all `Copyable`,** derived as the least fixed
  point: **a recursive type is never `Copyable`** (`struct Node { value: Int, next: Node? }` is
  cloned explicitly). `Sendable` keeps its own reading of cycles (§7.4), since it is about what a
  value reaches, not what copying it costs.

Not `Copyable`: `Array`, `Map` and other collections, recursive types, and what holds them. A type
parameter is copyable only when constrained `T: Copyable`. A copyable value is copied wherever it
is needed, as today, and the rules below about moves and borrows don't apply to it.

### 2. Ownership and moves

- Every variable, field and element owns its value, and nothing else holds it. The mutable heap is
  a tree; only `Copyable` values (counted, immutable) and handles are shared.
- **An owned position** needs a value nothing else will use: a `let`'s initializer or assignment,
  an owned parameter (rule 3), an argument of an unscoped async call (rule 4), a literal's field or
  element, a comprehension's element, a `return` or a body's last expression, a send, a store
  through a field, element or handle, and a capture by an escaping closure (rule 8).
- **A move is implicit at a variable's last use.** Assigning to it (`x = []`) ends its old value,
  so `rows.push(x); x = []` moves too. A non-copyable variable used later in an owned position is
  a compile error: "`x` is used later; write `clone(x)`".
- **`clone(x)`** is the only deep copy: built in, type-directed, reusing the traversal behind `==`
  and map keys (`foundation/language/`). It borrows `x` and returns an owned value. `clone` of a
  copyable value is allowed, so generic code can write it.
- **Spread and slicing are written copies:** `[...xs]` and `xs[a..b]` copy the elements they take,
  as their syntax says.
- **Parts.** A field or element is never moved out while its variable lives on; `replace(&place,
  value) -> T` swaps one out (Rust's `mem::replace`). A path at its variable's last use moves that
  part and drops the rest (`const items = order.items`).
- **Temporaries are at their last use,** so pattern bindings of a call's result or a `match`
  subject own their parts by a move, which agrees with §16 releasing header temporaries before the
  body.
- A variable that may have been moved, on any path, can't be used: a compile error, decided by
  the checker's data flow, as definite assignment is.

### 3. Parameters

| Written | Mode | The body may | The caller passes |
|---|---|---|---|
| `x: T` | borrowed | read | any value; nothing is copied |
| `let x: T` | owned | read, change, move | a value at its last use, or `clone(...)` |
| `x: &T` | reference (§7.3) | read, change the caller's place | `&place` |

- **Function types record the modes,** as `Fn`'s `Args` already records `&T` (§6.4): an item is
  `T`, `let T` or `&T`, and a function-typed item may be `escaping` (rule 8). Fitting compares
  them exactly. So wrappers over `Fn<A, R, M, S>` and mocks forward modes with no new parameter.
- A borrowed parameter can't reach an owned position: returning one, or a part of one, needs
  `clone`, getters (proposal 13) and a user type's `op_index` included.
- **Overloading** (§6.3): modes other than `&` don't tell overloads apart, since a call shows no
  marker for them.
- **Witnesses** match a requirement's modes exactly (§8.2). An `extern fn` takes no `let`
  parameters: the host gets copies anyway (§17.4).

### 4. Scoped calls

A **scoped call** is a sync call, or an async call awaited in the statement that makes it
(`await f(x)`). Its extent ends with the statement, so whatever it borrows is given back before
anything else can run.

- Borrowed arguments, `&` arguments and non-escaping closures go only to scoped calls.
- **An unscoped async call** (`const later = f(x)`) owns its arguments: each is an owned position
  (rule 2), and a function argument must be escaping-compatible (rule 8).
- This replaces §7.3's ban on passing elements by `&` to async functions, which becomes one case,
  and it lets `await retry { attempts += 1 }` capture by reference: `retry` is a scoped call.

### 5. Borrowing consts, patterns and loops

- **`const a = place`** (a variable, or a field or element path of one) borrows the place when the
  value isn't copyable and the place isn't at its last use: a const of a place is a name for it,
  like a parameter. Pattern bindings on a place (§11.3) borrow the same way.
- **`for x in place`** over a built-in `Array` or `Map` borrows it for the loop, with no copy and no
  cursor. A user `Iterable` goes through its cursor (§8.4), which owns what it runs over.
- **While a borrow is used, its variable can't change or be moved.** Calling a closure that
  captures a `let` by reference (rule 8) counts as a write of that `let`. This is decided within
  the function, by the same liveness that finds last uses; a borrow never outlives its function,
  so no lifetime is ever written.
- **A borrow never starts at a path through `->`:** binding, matching or looping over a non-copyable
  value read through a handle needs `clone` (rule 9).
- A borrowing const in an owned position needs `clone`, as a borrowed parameter does. A `let`
  never borrows.

### 6. Exclusivity at a call

- **Two-phase evaluation.** Arguments are evaluated in the order written (§6.1), but a place passed
  by borrow or `&` is bound only after every argument is evaluated. So in
  `b->items.push(evil(b))`, `evil` runs before `&b->items` is taken, and in `use(xs[0], reset())`,
  `xs[0]` is read after `reset` has run.
- **A variable passed by `&` can't be reached by another argument at all**, by `&`, borrow, read
  or a closure: `f(&x, &x)`, `f(&x, x)` and `f(&x, fn(): x[0])` are compile errors. This
  removes §7.3's "one variable may be passed by `&` twice".
- **A variable a closure argument writes can't be borrowed by another:** `f(x, fn(): x.push(1))`
  is an error; `f(x, fn(): x.length())` is fine.
- **Through handles:** at most one place through `->` per call when any is `&`, since two handles
  may be one. §7.3 already bans two `&` through shared structs.

### 7. Durable state and persistence

Sending and persisting take owned values (§14, §15). An instance's mutable heap is a tree plus
handles, so a snapshot needs identity only for handles and counted `Copyable` values.

### 8. Closures

- **A parameter of function type is non-escaping** unless declared `escaping`
  (`fn on(handler: escaping fn(Event))`), as in Swift. A non-escaping function value can only be
  called, or passed to another non-escaping parameter of a scoped call. Storing, returning,
  sending, capturing it in an escaping closure, or passing it to an unscoped async call is a
  compile error.
- **A lambda or local `fn` is non-escaping when its function only calls it or passes it
  non-escaping;** otherwise it escapes. This is decided within the enclosing function.
- **A non-escaping closure captures by reference:** it reads and writes its function's variables
  in place, like a `&` for the call's extent, checked by rules 5 and 6.
- **An escaping closure owns what it captures:** each capture is an owned position (rule 2), so a
  borrowed parameter or a variable used later is captured as `clone`d into a `const` first.
  Its captures are immutable to it, except a `let` captured at its last use, which moves into the
  closure as the closure's own state (`makeCounter`, the prelude's `_cursor`).
- **A function is `Copyable`** (rule 1) when its captures are immutable: copies share one counted
  environment. One owning a moved `let` isn't: it moves, so its state has one owner.
- A `let` the function uses again after an escaping closure captured it is a compile error. Shared
  mutable state is a `Shared<T>` (§19.1), never an implicit cell.

### 9. Handles

Two handles may be one, so no static rule can see every alias. Reads through `->` are limited to
what can't observe an alias:

- **Code that runs no user code may borrow and change a handle's value in place:** built-in
  operators, field and element reads and writes on `Array` and `Map`, and std natives without a
  function parameter (`h->items.push(x)`, `h->items.length()`, `replace(&h->items, [])`).
- **Anything else needs an explicit copy or swap:** passing `h->v` to user code or to a native with
  a callback (`clone(h->reads).some(...)`), binding or looping over it (rule 5), an owned position
  (`return clone(h->value)`), or a method taking `&self` that runs user code
  (`let v = replace(&h->v, empty); v.f(); h->v = v`).
- **Disposal runs after the write.** A write through a handle may release the last holder of a
  disposable; its `dispose`, `onExit` callbacks and resolvers run after the native or store
  returns, as the runtime already collects them apart (`docs/arch/runtime.md`).

This replaces §7.3's copy-in and copy-out for shared structs' values.

### 10. Transients

A `transient let` (§7.1) must have a `Copyable` type. It is shared by every call nested in its
outermost one, so a borrow of a non-copyable transient could be changed by any of them; a copyable
value is never borrowed, so the rules above never meet it. Mutable state goes through a handle:
`transient let memo = new Shared<Map<Int, Int>>{value: [:]}`. `computed.ista`'s `View?` and
`_metCalls`'s `Shared<Array<A>?>` are copyable already.

### 11. Every held read has a rule

Lowering holds a read today when something may change it before its last use
(`definition.md`, Places). Each case now has a static rule instead:

| Lowering holds a read across | Rule |
|---|---|
| a write of its variable or a part of it | 5: the borrowed variable is frozen |
| a `&` argument | 6: a `&` excludes every other access in the call |
| a release | 2: temporaries move; 9: disposal runs after the write |
| a cell a closure shares | 8: escaping closures own; 5: calling a by-reference closure writes |
| a `&` parameter's place | 6: one `&` per variable per call |
| a handle's state | 5, 9: no borrow through `->` past user code |
| code that runs (other than a native given values) | 4: borrows only to scoped calls; 6, 8, 9 |

### 12. What single-threading gives, and what it doesn't

An instance runs on one thread, now and in a native runtime, and other executions in it run only
at an `await` (§15). Rust's rules guard against two hazards, and this removes one of them:

| Hazard | Single-threaded |
|---|---|
| Data races: another thread writes during a read | gone |
| Re-entrancy: code a call runs writes what the call borrowed (`xs.forEach { xs.push(1) }`) | remains |
| Interleaving: another execution runs while one is suspended | only at `await` |

- **Rule 9 relies on it.** "Code that runs no user code" is safe only because nothing else runs
  meanwhile. With threads, `h->items.length()` could race a `push`, and every handle would need a
  lock or atomics. Counts on `Copyable` values are plain integers.
- **No `Send`/`Sync`.** Handles are shared freely within an instance. `Sendable` (§7.4) stays about
  crossing instances, not threads.
- **Code between two `await`s is atomic,** so scoped calls (rule 4) keep other executions off every
  borrow.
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
- **Less runtime machinery:** no uniqueness check before a write, and no copy-on-write in a native
  runtime (`docs/work/linker/native-binary.md` lists it as required today). Counts remain only on
  immutable `Copyable` values and handles.
- **Snapshots simplify:** the mutable heap is a tree.
- **Most of it exists already:** the IR's borrowed parameters, last-use moves and held reads
  become the language's rules. The front end gains errors; the back end loses the `owned` check.

## What changes in behaviour

- Implicit copies of non-copyable values become compile errors that say where `clone` goes. The
  language server offers the insertion as a quick fix.
- **`&` to an unscoped async call is an error.** §7.3's `signContract`, which passes `&sigs` to two
  concurrent executions, keeps its signatures in a `Shared<Array<Signature>>`.
- `f(&x, &x)` and `f(&x, x)` are errors (rule 6).
- `for` over a built-in collection freezes it in the loop's body.
- **A `let` an escaping closure captures can't be used again by its function.** Cleanup that reads
  a flag set later (`_attempts.ista` `_cancellable`'s `finished`, §16's `guarded` and
  `reserveAndShip`, §6.5's `hold onExit { if not shipped: … }`) uses a `Shared<Bool>`.
- Reads through `->` follow rule 9 instead of copying.
- Accessors returning part of a borrowed value clone: getters, a user type's `op_index`, a user
  grid's `grid[i][j]`. Built-in `Array` and `Map` indexing borrows.
- `&xs[i]` on a built-in `Array` or `Map` changes the element in place. A user type's
  `op_index`/`op_setIndex` keep copy-in and copy-out (§7.3).
- A transient of a non-copyable type is an error; it holds a `Shared` instead.
- `examples/FormBuilder/computed.ista` needs `clone(node->reads).some(...)`,
  `clone(self._cell->value)` in `read` unless `T: Copyable`, and `escaping` on `computed`'s
  `eval`.

## Spec changes

- §7.2 rewritten around ownership, `Copyable` and `clone`. §7.3: elements of built-in collections
  in place; shared structs' values by rule 9; exclusivity (rule 6) replacing "twice in one call";
  `signContract`.
- §6.1: parameter modes, `let` parameters, two-phase evaluation. §6.3: modes don't distinguish
  overloads. §6.4: `Fn`'s `Args` items with modes and `escaping`; captures; `makeCounter`; "a
  closure is sugar". §6.5: captured `let`s in trailing lambdas, `hold onExit`.
- §7.1: borrowing consts; transients of `Copyable` types. §4.5, §6.1: "each name holds a copy of
  its part" becomes a borrow or a move.
- §7.4 and §8.4: `Copyable` beside `Sendable`, `Inert` and `DataKind`, in one table of how each
  derived trait treats primitives, handles, functions, type parameters and recursive types.
  §8.4: a cursor owns what it runs over; `for` over a built-in collection borrows.
- §10.4, §12: `?` and `??` on a borrowed non-copyable value move only at its last use, otherwise
  need `clone`.
- §14, §15: sending and persisting take owned values. §16: header temporaries move into their
  bindings; disposal after a write; "copying a value that contains a disposable handle adds a
  holder" holds for `clone`. §19: `clone`, `replace`.
- Cheat sheet and `docs/guide.md`.

## Implementation notes

- Checker: owned positions, last-use moves and maybe-moved errors, scoped calls, borrowing
  consts' and loops' liveness, exclusivity, closure escape, handle reads, `Copyable` derivation,
  and modes in `Fn`. They share the body data flow (`docs/reuse/types-and-fitting.md`).
- Lowering: `clone` as type-directed IR, sharing the `==` traversal (portable); two-phase argument
  binding; moves and borrows map onto the existing `move`/`copy`/borrowed-parameter instructions,
  and neither `copy` of a non-copyable value nor a held read of one appears any more
  (`flow/reads/held-reads.ts` shrinks to `Copyable` values).
- Runtime: the `owned` check and copying along a written path go (`runtime/run/holders/lifetimes.ts`).
  The constant pool's non-copyable literals are built fresh wherever they reach an owned position.
- Migration: `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; cleanup flags become `Shared<Bool>`; the prelude's `_cursor` captures `position` by
  move.

## Left for later

- **Projections:** a function returning a borrow of part of a borrowed parameter (Hylo's
  `subscript`), so accessors stop cloning.
- **A block-scoped parameter mode** for `onExit` and `hold`, whose lambda can't outlive the
  caller's block, so it could capture `let`s by reference and the cleanup flags stay plain `let`s.
- Partial moves out of structs.

## Open questions

1. **Moves: implicit at last use (proposed) or an explicit `move`?** Implicit keeps
   `rows.push(xs)` free of noise; the compiler knows the last use, and the reader only needs to
   see copies. An explicit `move` makes every hand-over visible, at the cost of writing it at
   every push and every store.
2. **Borrowing consts (rule 5), or consts that own like `let`s?** Owning is simpler (no liveness
   rule, and `const` means one thing), but `const a = b` with `b` used later then needs `clone`.
3. **`escaping` written (proposed) or inferred from the callee's body?** Inferring saves the
   marker, but a caller's rules then depend on a body it doesn't read, and an extern, a trait
   requirement or a function type has no body to infer from.
4. **Non-escaping closures: capture by reference (proposed), or read-only?** Read-only captures
   remove re-entrant writes, so rule 6 shrinks to `&` conflicts. The cost is callbacks that
   accumulate into a local `let`; they take a `&` parameter or a `Shared<T>` instead.

## Decisions (the human's)

- Function parameters are read-only and borrowed by default; local variables are mutable owners.
- Assigning a mutable variable from a read-only value needs an explicit copy: `clone` borrows,
  copies, and returns an owned value.
- Ownership moves as in Rust, but borrowing is the default.
- Returning a local that still owns its value moves it out.
- No runtime exclusivity checks.
- `transient` stays, limited to `Copyable` types (proposal 24's context parameters are not taken:
  a transient passes through code that doesn't know it, and is otherwise at least as powerful).
- A recursive type is never `Copyable`.
