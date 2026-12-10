---
description: proposal 25 of docs/proposals — explicit copies over unique ownership, replacing copy-on-write: parameters borrowed by default, owned `let` parameters, moves at last use, `clone` as the only copy, derived `Copyable` types, borrowing consts, escaping closures, static exclusivity and the rules for handles; read before changing value semantics, parameters, closures' captures, references or how values are copied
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
  move, and `copy` makes a second holder. This proposal brings that model into the language: an
  implicit copy becomes a compile error, and the source writes `clone`.

**The result: every write is in place, and every copy is written in the source.** A variable
owns its value uniquely, so nothing else can see a write, and no runtime check is needed.

The model is Hylo's *mutable value semantics* (Racordon et al., 2022), with Swift's static
exclusivity. It depends on proposal 24, which removes the last runtime-shared variable (the
transient). Section numbers refer to `docs/spec/`.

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

A type is `Copyable` when it holds no `Array`, `Map` or other collection: primitives, `String`,
enums, functions, handles (§7.2), and structs, tuples and unions of `Copyable` types. It is derived
like `Inert` and `Sendable` (§7.4), and usable as a constraint (`T: Copyable`). A copyable value is
copied wherever it is needed, as today, and none of the rules below apply to it. A type parameter
is copyable only when constrained so.

### 2. Ownership and moves

- Every variable, field and element owns its value, and nothing else holds it. The heap is a tree,
  plus handles, whose identity is shared by design (§7.2).
- **An owned position** needs a value nothing else will use: a `let`'s initializer or assignment,
  an owned parameter (rule 3), a literal's field or element, a `return` or a body's last
  expression, a send, a store through a field, element or handle, and a capture by an escaping
  closure (rule 6).
- **A move is implicit at a variable's last use.** Assigning to it (`x = []`) ends its old value,
  so `rows.push(x); x = []` moves too. A non-copyable variable used later in an owned position is
  a compile error: "`x` is used later; write `clone(x)`".
- **`clone(x)`** is the only copy: a deep one, built in like `==` (§10) because it works over
  every type. It borrows `x` and returns an owned value. `clone` of a copyable value is allowed,
  so generic code can write it.
- **No partial moves.** A field or element is never moved out; `replace(&place, value) -> T`
  swaps one out (Rust's `mem::replace`). Destructuring a value at its last use moves its parts.
- A variable that may have been moved, on any path, can't be used: a compile error, decided by
  the checker's data flow (§11), as a definite assignment is.

### 3. Parameters

| Written | Mode | The body may | The caller passes |
|---|---|---|---|
| `x: T` | borrowed | read | any value; nothing is copied |
| `let x: T` | owned | read, change, move | a value at its last use, or `clone(...)` |
| `x: &T` | reference (§7.3) | read, change the caller's place | `&place` |

- A borrowed parameter can't reach an owned position: returning one, or a part of one, needs
  `clone`. This includes getters (proposal 13) returning a non-copyable field.
- **Async functions:** their by-value parameters are owned, and their function-typed parameters
  escaping (rule 6). An async call outlives its call expression, so a borrow would outlive the
  caller's statement; with these rules no borrow crosses an `await`.
- Context parameters (proposal 24) are borrowed.

### 4. Borrowing consts

- `const a = place` (a variable, or a field or element path of one) borrows the place when the
  value isn't copyable and the place isn't at its last use. Pattern bindings (§11.3) borrow the
  matched value the same way.
- **While `a` is used, the place's variable can't change or be moved.** This is decided within
  the function, by the same liveness that finds last uses; a borrow never outlives its function,
  so no lifetime is ever written.
- A borrowing const in an owned position needs `clone`, as a borrowed parameter does.
- A `let` never borrows: it owns, by a move or a `clone`.

### 5. Exclusivity at a call

Within one call, a variable that one argument borrows or references can't also be referenced by
another, or written by a non-escaping closure another argument reaches:
`f(x, &x)`, `f(&x, fn(): x.push(1))` and `f(x, fn(): x.push(1))` are compile errors, as
`f(&xs[i], &xs[j])` already is (§7.3). Reading on both sides (`f(x, fn(): x.length())`) is fine.
This is decided at the call site, from the arguments alone.

### 6. Closures

- **A parameter of function type is non-escaping** unless declared `escaping`
  (`fn on(handler: escaping fn(Event))`), as in Swift. A non-escaping function value can only be
  called, or passed to another non-escaping parameter. Storing, returning, sending or capturing it
  in an escaping closure is a compile error.
- **A lambda or local `fn` is non-escaping when its function only calls it or passes it
  non-escaping;** otherwise it escapes. This is decided within the enclosing function.
- **A non-escaping closure captures by reference:** it reads borrows and writes `let`s in place,
  like a `&` for the call's duration, checked by rule 5.
- **An escaping closure owns what it captures:** a capture is an owned position (rule 2), so a
  borrowed parameter or a variable used later is captured as `clone`d into a `const` first.
  Capturing a `let` is a compile error: shared mutable state is a `Shared<T>` (§19.1), never an
  implicit cell.

### 7. Handles

Two handles may be one, so no static rule can see every alias. So reads through `->` are limited
to what can't observe an alias:

- **Code that runs no user code may borrow and change a handle's value in place:** built-in
  operators (`==`, arithmetic), field and element reads and writes on `Array` and `Map`, and std
  natives without a function parameter (`h->items.push(x)`, `h->items.length()`,
  `replace(&h->items, [])`).
- **Anything else needs an explicit copy or swap:** passing `h->v` to user code or to a native with
  a callback (`clone(h->reads).some(...)`), an owned position (`return clone(h->value)`), or a
  method taking `&self` that runs user code (`let v = replace(&h->v, empty); v.f(); h->v = v`).

This replaces §7.3's copy-in and copy-out for shared structs' values.

### 8. What single-threading gives, and what it doesn't

An instance runs on one thread, now and in a native runtime, and other executions in it run only
at an `await` (§15). Rust's rules guard against two hazards, and this removes one of them:

| Hazard | Single-threaded |
|---|---|
| Data races: another thread writes during a read | gone |
| Re-entrancy: code a call runs writes what the call borrowed (`xs.forEach { xs.push(1) }`) | remains |
| Interleaving: another execution runs while one is suspended | only at `await` |

- **Rule 7 relies on it.** "Code that runs no user code" is safe only because nothing else runs
  meanwhile. With threads, `h->items.length()` could race a `push`, and every handle would need a
  lock or atomics.
- **No `Send`/`Sync`.** Handles are shared freely within an instance. `Sendable` (§7.4) stays about
  crossing instances, not threads.
- **Code between two `await`s is atomic.** So rule 3's owned async parameters are enough to keep
  other executions off a borrow. A borrow of a plain local may span an `await`, since no other
  execution can reach a local.
- **What it can't remove:** re-entrancy, which rules 5, 6 and 7's "no user code" exist for. It
  needs no threads, and in a native runtime it is also a use-after-free when a `push` reallocates
  under a live borrow:

```ista
fn report(m: Map<Int, Int>, refresh: fn()):
  const before = m.size()
  refresh()                     # writes the caller's map: m changed under a read-only borrow
```

## Why

- **A visible cost model:** a write never copies, and a copy is always `clone`.
- **No runtime machinery:** no ownership counts, no uniqueness check before a write, and no
  copy-on-write in a native runtime (`docs/work/linker/native-binary.md` lists it as required
  today).
- **Snapshots simplify:** an instance's heap is a tree plus handles, so only handles need identity.
- **Most of it exists already:** the IR's borrowed parameters, last-use moves and `copy` holds
  (`docs/arch/definition.md`) become the language's rules. The front end gains errors; the back end
  loses the `owned` check.

## What changes in behaviour

- Implicit copies of non-copyable values become compile errors that say where `clone` goes. The
  language server offers the insertion as a quick fix.
- `&xs[i]` on a built-in `Array` or `Map` changes the element in place. A user type's
  `op_index`/`op_setIndex` keep copy-in and copy-out (§7.3), and `op_index` returning a
  non-copyable element `clone`s in its body.
- A closure can no longer capture a `let` and outlive the call it was made in; that state becomes
  a `Shared<T>`.
- Reads through `->` follow rule 7 instead of copying.
- `examples/FormBuilder/computed.ista`, for instance, needs `clone(node->reads).some(...)` and
  `clone(self._cell->value)` in `read`, and `escaping` on `computed`'s `eval`.

## Spec changes

- §7.2 rewritten around ownership and `clone`. §7.3: elements of built-in collections in place;
  shared structs' values by rule 7; exclusivity (rule 5).
- §6.1: parameter modes and `let` parameters. §6.4: escaping, captures. §7.1: borrowing consts.
- §7.4: `Copyable`. §19: `clone` and `replace` in the prelude.
- §15, §14: sending and persisting take owned values; snapshots hold a tree plus handles.

## Implementation notes

- Checker: owned positions, last-use moves and maybe-moved errors, borrowing consts' liveness,
  exclusivity at calls, closure escape, handle reads, and `Copyable` derivation. They share the
  body data flow (`docs/reuse/types-and-fitting.md`).
- Lowering: `clone` as a type-directed deep copy, generated as IR (portable, like `==`); moves
  and borrows map onto the existing `move`/`copy`/borrowed-parameter instructions, and `copy` of
  a non-copyable value no longer appears.
- Runtime: the `owned` check and copying along a written path go (`runtime/run/holders/lifetimes.ts`).
  The constant pool's non-copyable literals are built fresh wherever they reach an owned position.
- Migration: `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; captured-`let` closures become `Shared`.

## Left for later

- In-place references through a user type's `op_index` (a projection, Hylo's `subscript`).
- Partial moves out of structs.

## Open questions

1. **Moves: implicit at last use (proposed) or an explicit `move`?** Implicit keeps
   `rows.push(xs)` free of noise; the compiler knows the last use, and the reader only needs to
   see copies. An explicit `move` makes every hand-over visible, at the cost of writing it at
   every push and every store.
2. **Borrowing consts (rule 4), or consts that own like `let`s?** Owning is simpler (no liveness
   rule), but `const a = b` with `b` used later then needs `clone`.
3. **`escaping` written (proposed) or inferred from the callee's body?** Inferring saves the
   marker, but a caller's rules then depend on a body it doesn't read, and an extern, a trait
   requirement or a function type has no body to infer from.
4. **Handles: rule 7's static limits (proposed), or a runtime borrow flag** (Rust's `RefCell`:
   `&h->v` takes the value out, and touching it meanwhile panics)? The flag allows more code with
   no `replace`, but it is a runtime check.
5. **Non-escaping closures: capture by reference (proposed), or read-only?** Read-only captures
   remove re-entrant writes, so rule 5 shrinks to the `&` conflicts §7.3 already has. The cost is
   callbacks that accumulate into a local `let`; they take a `&` parameter or a `Shared<T>`
   instead.

## Decisions (the human's)

- Function parameters are read-only and borrowed by default; local variables are mutable owners.
- Assigning a mutable variable from a read-only value needs an explicit copy: `clone` borrows,
  copies, and returns an owned value.
- Ownership moves as in Rust, but borrowing is the default.
- Returning a local that still owns its value moves it out.
- No runtime exclusivity check for context values: proposal 24 replaces transients instead.
