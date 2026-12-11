---
description: proposal 25 of docs/proposals — visible copies over copy-on-write: the runtime keeps copy-on-write, `clone` is an O(1) share, and the checker demands a written `clone` wherever a value would gain a second holder while one may be written, so every copy traces back to a `clone`; `Copyable` is every type without `UnboundedSize`; owned `let` parameters move the demand to the caller; explicit `readonly` functions and an inferred "lets go at its first await" relax it; read before changing value semantics, `clone`, parameters, purity, or how the checker reports copies
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-11
last_updated: 2026-12-11
tags: [proposal, language, values, copy-on-write, clone, purity]
---

# Proposal: visible copies

**Motivation.**
- Today a write copies a value wherever something else still holds it (§7.2,
  `docs/arch/definition.md` Places), so a reader can't tell which line pays for a copy.
- Making copies explicit through static ownership, as Rust and Hylo do, takes a rule for every
  feature that can alias a value: closures, handles, async calls, `&`, transients. This proposal
  keeps the goal and leaves soundness to the runtime. **Copy-on-write stays the runtime, and the
  checker only makes its copies visible.**

**The guarantee: every copy the runtime makes of an unbounded value traces back to a `clone`
written in the source.** `clone` costs O(1) (a share); the copy happens at the first write after
it, if one comes. Since copy-on-write keeps every program sound, the checker may over-approximate:
a `clone` it demands needlessly costs a count, and a claim that turns out wrong costs a hidden
copy, never a bug.

Section numbers refer to `docs/spec/`.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: xs is used later; write clone(xs)
let ys = clone(xs)                # O(1): shares
ys.push(4)                        # copies here, caused by the clone above
xs.push(5)                        # xs is the only holder left: in place

rows.push(xs)                     # error: push takes x by let, and xs is used later
rows.push(clone(xs))
fn sorted(let xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
const out = sorted(load())        # moved in: sorts in place, no copy

report(xs, fn(): xs.push(6))      # error: xs is written while report borrows it
report(clone(xs), fn(): xs.push(6))

readonly fn audit(items: Array<Int>) -> Int: items.length()
audit(h->items)                   # readonly: nothing can write h meanwhile, no clone
notify(h->items)                  # error: notify isn't readonly; write clone(h->items)
```

## Rules

### 1. Copyable types: no `UnboundedSize`

Under copy-on-write, assigning or passing a value never copies it; it shares. The copy comes at
the next write to a shared value, and costs the value's size. The checker cares only where that
size has no bound:

> A type has **`UnboundedSize`** when it is an extern struct declared `@UnboundedSize`, a recursive
> type, or a type with a part that has it. Every other type is **`Copyable`**.

- **`@UnboundedSize` on an extern value struct** says that a native may change its values in
  place, and that their size has no bound: `Array` and `Map` carry it. `String` and `Int` don't,
  though their size has no bound either: no native changes one in place, so a write never copies
  them.
- **A recursive type has it** (`struct Node { value: Int, next: Node? }`): its size has no bound,
  so recursion needs no rule of its own.
- **A bounded value is still copied at a write when shared,** as a flat struct is (`p.x = 1`), at a
  cost its type bounds. That copy stays silent, including for an extern value struct without the
  annotation, whose natives copy its fixed contents first.
- A type parameter is copyable only when constrained `T: Copyable`. The rules below concern only
  values that aren't copyable.

### 2. `clone`

`clone(x)` returns a value equal to `x` as a new holder of it: an O(1) share. The copy is made, by
copy-on-write, at the first write through either holder while both live, and only the path written
is copied. It is built in, type-directed, so it works over every type.

### 3. The principle: holders

A value's **holders** are what can reach it: variables, fields and elements, captures, parameters,
a pending call's arguments, a loop running over it, a handle's state.
**Read-only holders** never write it: a `const`, a borrowed parameter, a capture, a loop. **Writable
holders** may: a `let`, a `let` parameter, a field or element of a writable value, a `&`, a
handle's state, a transient.

> A value may have any number of read-only holders, or one writable holder. A second holder
> beside a writable one, both live, must come from a written `clone`.

At run time this is exactly when copy-on-write copies, so a program obeying it copies only after
a `clone`.

### 4. What the checker demands

The checker decides "may be live" and "may be written" within one function, from the data flow
that already finds last uses, and over-approximates where it can't see. A borrowed parameter counts
as used later, since its caller's use is out of sight.

| A second holder appears | `clone` is demanded where | Example |
|---|---|---|
| A writable holder gets a value whose source is used later | at the source | `let ys = clone(xs)`, `rows.push(clone(xs))`, `return clone(param)` |
| A read-only holder is live while its source may be written: a closure argument writing it, a `&` to it in the same call or held by a pending async call, a write in its own loop's body, a write while a `const` of it is used, or any call that isn't `readonly` once a closure writing it has escaped | at the read-only holder | `report(clone(xs), fn(): xs.push(6))`, `f(&xs, clone(xs))`, `for x in clone(xs): xs.push(x)` |
| A pending async call borrows it: live until the end of the block, unless the callee lets go at its first `await` (rule 7) | at the argument | `const later = process(clone(xs))` |
| A value read through `->` or from a transient, whose source no analysis can track, is kept past code that may write: a call that isn't `readonly` (rule 6), or a write through `->` | at the read | `notify(clone(h->items))`, `const snap = clone(h->items)` |

`await all([f(xs), g()])` needs nothing: every holder `f` gets ends with the statement, and nothing
writes `xs` within it.

### 5. Owned parameters: `let`

A parameter written `let x: T` is owned: the callee may change it, store it or return it with no
`clone`. Passing a variable to it **moves** it: the argument must be the variable's last use, or a
`clone`, so a variable passed without `clone` can't be used afterwards.

- **The copy shows where it is caused.** A function storing a borrowed parameter must `clone` it in
  its own body, where nothing tells its caller. With `let`, the caller writes `rows.push(clone(xs))`
  exactly when it keeps `xs`.
- **It saves real copies.** A borrowed parameter is still held by the caller during the call, so a
  body changing its `clone` copies it even when the caller never uses it again. A `let` parameter
  given a last use is the only holder, and changes in place (`sorted` in the Example).
- **Function types record it,** as `Fn`'s `Args` already records `&T` (§6.4): an item is `T`,
  `let T` or `&T`, and fitting compares them exactly. Modes other than `&` don't tell overloads
  apart (§6.3), since a call shows no marker for them.

### 6. `readonly` functions

A `readonly fn` writes nothing but what a `&` lends it: no write through `->`, no write of a
transient or of a captured `let`, and it calls only `readonly` functions. It may change its own
locals, its `let` parameters and its `&` parameters, whose caller wrote the `&`. It reads shared
state freely, as Solidity's `view` does; `pure` would claim more, since a pure function reads no
mutable state.

- **Written, never inferred.** A caller reads the claim in the signature, so editing a body can't
  silently change what its callers must write. The checker verifies it against the body.
- **In the function type.** `Fn` gains a fifth parameter, `gives Writes: Shared = Shared`, covariant
  like `Kind` and `Send` (proposal 23). `readonly fn` is its sugar for `Writes = Never`, so a
  `readonly fn` fits where a `fn` is. Higher-order functions forward it through a mark parameter
  (§9.2), as they forward `M`:
  `W fn some<T, W: Shared>(self: Array<T>, f: Fn<(T,), Bool, Never, Captures, W>) -> Bool` is
  readonly exactly when `f` is.
- **What it relaxes:** a value read through `->` or from a transient may be borrowed by a
  `readonly` call with no `clone`, when the call is sync or its callee lets go at its first
  `await` (rule 7). Other executions run only at an `await` (§15), and a `readonly` callee writes
  nothing meanwhile.

### 7. Letting go at the first `await` (inferred)

An async function **lets go at its first `await`** when it reads its borrowed parameters only
before it first suspends. This is a fact of its body, inferred and recorded in its signature as
its result type is; nothing is written. A pending call to such a function holds its borrows only
until it returns its future, so rule 4 ends them there instead of at the end of the block.

### 8. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5). A wrong claim costs
a hidden copy, never soundness, because natives write through the same uniqueness check.

- **`readonly`** on an `extern fn`: the std's natives declare it, `length` and `has` among them.
- **`let`** on a parameter an `extern fn` stores: `push`'s `x`, `put`'s `value`.
- **`@UnboundedSize`** on an extern value struct (rule 1): `Array`, `Map`, and a future `Set`.

What a call may do is a property of the function, and what a value may cost a property of its
type, so no rule names a built-in container.

## Why

- **One principle, local checks:** no exclusivity, lifetimes, scoped calls, `escaping` or special
  containers. Each check is a demand for `clone`, decided within one function.
- **Imprecision is free:** copy-on-write keeps every program sound, so a conservative check costs
  an O(1) `clone`, and a wrong trusted claim costs a copy.
- **Single-threading makes the runtime cheap:** counts and the uniqueness check before a write
  are plain integers, never atomics (§15).

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, as today |
| Hidden copies | none | none of unbounded values, unless a trusted claim is wrong |
| Soundness from | a static rule per aliasing feature: exclusivity, scoped calls, escaping closures, handle reads | the runtime |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `readonly`, `@UnboundedSize` |
| Async, closures, `&`, transients | rules each | unchanged; the checker only demands `clone` |
| A redundant `clone` | a deep copy | a count |

## What changes in behaviour

- Shares the checker can't prove harmless are compile errors that say where `clone` goes. The
  language server offers the insertion as a quick fix.
- A variable passed to a `let` parameter without `clone` can't be used afterwards.
- Reads through `->` and of transients kept past code that isn't `readonly` need `clone`.
- No program changes meaning: semantics stay copy-on-write. Only which programs compile changes.

## Spec changes

- §7.2: holders, the principle, `clone`. §7.4 and §8.4: `Copyable` and `UnboundedSize` beside the
  other derived traits.
- §6.1: `let` parameters and the inferred "lets go at its first `await`". §6.3: modes don't tell
  overloads apart. §6.4: `Fn`'s `let T` items, its `Writes` parameter and `readonly fn`.
  §9: `readonly` beside the marks, with its check.
- §5.5: `@UnboundedSize` among the std-only annotations. §17.2: externs declaring `readonly` and
  `let`. §19: `clone`; the std natives' claims.

## Implementation notes

- Checker: holders and their liveness over the body data flow (`docs/reuse/types-and-fitting.md`),
  the demands of rule 4, moves into `let` parameters, `UnboundedSize` derivation, `readonly`
  verification, and the inferred bit of rule 7. The editor's hover may show that bit where it
  costs little; nothing is built for it alone.
- Lowering and runtime: unchanged, except `clone`, a share, and `let` parameters, which take their
  argument as a move.
- Migration: `clone` insertions across the std's `.ista` sources, the examples and the test corpus;
  `readonly`, `let` and `@UnboundedSize` on the std's natives; `readonly` on higher-order functions
  through `W`.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker prevents implicit copies and may demand a `clone`
  that isn't needed, which costs nothing.
- A function relaxes the rule by a claim, `readonly`, written explicitly and never inferred.
- `Copyable` means no `UnboundedSize`; extern value structs declare `@UnboundedSize`.
- `let` parameters own their argument: a variable passed without `clone` is moved and can't be
  used afterwards.
- `let` and `@Keeps` stay apart: `let` moves a value, so its caller can't use it again, and is user
  syntax; `@Keeps` says where a std function's parameter ends up held, for the lifetimes analysis'
  cycles, and restricts nothing.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
