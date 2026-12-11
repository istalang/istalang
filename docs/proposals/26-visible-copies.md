---
description: proposal 26 of docs/proposals — visible copies over copy-on-write, the lighter alternative to proposal 25: the runtime keeps copy-on-write, `clone` is an O(1) share, and the checker demands a written `clone` wherever a value would gain a second holder while one may be written, so every copy traces back to a `clone`; explicit `pure` functions and an inferred "lets go at its first await" relax it; read before changing value semantics, `clone`, purity, or how the checker reports copies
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
- Proposal 25 makes copies explicit by making ownership static: twelve rules, one per feature that
  can alias a value. This proposal keeps the goal and drops the static soundness. **Copy-on-write
  stays the runtime, and the checker only makes its copies visible.**

**The guarantee: every copy the runtime makes traces back to a `clone` written in the source.**
`clone` costs O(1) (a share); the copy happens at the first write after it, if one comes. Since
copy-on-write keeps every program sound, the checker may over-approximate: a `clone` it demands
needlessly costs a count, and a claim that turns out wrong costs a hidden copy, never a bug.

Section numbers refer to `docs/spec/`.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: xs is used later; write clone(xs)
let ys = clone(xs)                # O(1): shares
ys.push(4)                        # copies here, caused by the clone above
xs.push(5)                        # xs is the only holder left: in place

report(xs, fn(): xs.push(6))      # error: xs is written while report borrows it
report(clone(xs), fn(): xs.push(6))

pure fn audit(items: Array<Int>) -> Int: items.length()
audit(h->items)                   # pure: nothing can write h meanwhile, no clone
notify(h->items)                  # error: notify isn't pure; write clone(h->items)
```

## Rules

### 1. Copyable types

A type is `Copyable` when a copy costs O(1) and nothing can change what it copied: bit copies
(`Bool`, `Float`, enums without payloads), counted pointers to immutable values (`Int`, `String`,
handles, functions), and non-recursive structs, tuples, unions and enums of `Copyable` parts,
derived as the least fixed point, so a recursive type never is. A type parameter is copyable only
when constrained `T: Copyable`. The rules below concern only values that aren't copyable.

### 2. `clone`

`clone(x)` returns a value equal to `x` as a new holder of it: an O(1) share. The copy is made, by
copy-on-write, at the first write through either holder while both live, and only the path written
is copied. It is built in, type-directed, so it works over every type.

### 3. The principle: holders

A value's **holders** are what can reach it: variables, fields and elements, captures, borrowed
parameters, a pending call's arguments, a loop running over it, a handle's state.
**Read-only holders** never write it: a `const`, a borrowed parameter, a capture, a loop. **Writable
holders** may: a `let`, a field or element of a writable value, a `&`, a handle's state, a
transient.

> A value may have any number of read-only holders, or one writable holder. A second holder
> beside a writable one, both live, must come from a written `clone`.

At run time this is exactly when copy-on-write copies, so a program obeying it copies only after
a `clone`.

### 4. What the checker demands

The checker decides "may be live" and "may be written" within one function, from the data flow
that already finds last uses, and over-approximates where it can't see:

| A second holder appears | `clone` is demanded where | Example |
|---|---|---|
| A writable holder gets a value whose source is used later | at the source | `let ys = clone(xs)`, `rows.push(clone(xs))`, `return clone(param)` |
| A read-only holder is live while its source may be written: a closure argument writing it, a `&` to it in the same call or held by a pending async call, a write in its own loop's body, a write while a `const` of it is used, or any call that isn't `pure` once a closure writing it has escaped | at the read-only holder | `report(clone(xs), fn(): xs.push(6))`, `f(&xs, clone(xs))`, `for x in clone(xs): xs.push(x)` |
| A pending async call borrows it: live until the end of the block, unless the callee lets go at its first `await` (rule 6) | at the argument | `const later = process(clone(xs))` |
| A value read through `->` or from a transient, whose source no analysis can track, is kept past code that may write: a call that isn't `pure` (rule 5), or a write through `->` | at the read | `notify(clone(h->items))`, `const snap = clone(h->items)` |

`await all([f(xs), g()])` needs nothing: every holder `f` gets ends with the statement, and nothing
writes `xs` within it.

### 5. `pure` functions

A `pure fn` writes no shared state: no write through `->`, no write of a transient or of a captured
`let`, and calls only `pure` functions. It may change its own locals and its `&` parameters, as
D's weak purity allows.

- **Written, never inferred.** A caller reads the claim in the signature, so editing a body can't
  silently change what its callers must write. The checker verifies it against the body.
- **In the function type.** `Fn` gains a fifth parameter, `gives Writes: Shared = Shared`, covariant
  like `Kind` and `Send` (proposal 23). `pure fn` is its sugar for `Writes = Never`, so a `pure fn`
  fits where a `fn` is. Higher-order functions forward it through a mark parameter (§9.2), as they
  forward `M`: `W fn some<T, W: Shared>(self: Array<T>, f: Fn<(T,), Bool, Never, Captures, W>) -> Bool`
  is pure exactly when `f` is.
- **What it relaxes:** a value read through `->` or from a transient may be borrowed by a `pure`
  call with no `clone`, when the call is sync or its callee lets go at its first `await` (rule 6).
  Other executions run only at an `await` (§15), and a `pure` callee writes nothing meanwhile.

### 6. Letting go at the first `await` (inferred)

An async function **lets go at its first `await`** when it reads its borrowed parameters only
before it first suspends. This is a fact of its body, inferred and recorded in its signature as
its result type is; nothing is written. A pending call to such a function holds its borrows only
until it returns its future, so rule 4 ends them there instead of at the end of the block.

### 7. Externs and natives

An `extern fn` declares `pure` and is trusted, as `@Keeps` is (§5.5): no body can check it, and a
wrong claim costs a hidden copy, never soundness. The std's natives declare it, `length`, `push`
and `has` among them. This replaces any list of built-in containers: what a call may do is a
property of the function, so a future `Set` gets the same treatment by declaring its natives.

## Why

- **One principle, local checks:** no exclusivity, lifetimes, scoped calls, `escaping`, parameter
  modes or special containers. Each check is a demand for `clone`, decided within one function.
- **Imprecision is free:** copy-on-write keeps every program sound, so a conservative check costs
  an O(1) `clone`, and a wrong trusted claim costs a copy.
- **Single-threading makes the runtime cheap:** counts and the uniqueness check before a write
  are plain integers, never atomics (§15).

## Compared with proposal 25

| | 25: ownership | 26: visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, as today |
| Hidden copies | none | none, unless a trusted claim is wrong |
| Soundness from | twelve static rules | the runtime |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `pure` |
| Async, closures, `&`, transients | rules each | unchanged; the checker only demands `clone` |
| A redundant `clone` | a deep copy | a count |

## What changes in behaviour

- Shares the checker can't prove harmless are compile errors that say where `clone` goes. The
  language server offers the insertion as a quick fix.
- Reads through `->` and of transients kept past code that isn't `pure` need `clone`.
- No program changes meaning: semantics stay copy-on-write. Only which programs compile changes.

## Spec changes

- §7.2: holders, the principle, `clone`. §7.4 and §8.4: `Copyable` beside the other derived traits.
- §6.4: `Fn`'s `Writes` parameter and `pure fn`. §9: `pure` beside the marks, with its check.
  §6.1: the inferred "lets go at its first `await`".
- §17.2: externs declaring `pure`. §19: `clone`; the std natives' claims.

## Implementation notes

- Checker: holders and their liveness over the body data flow (`docs/reuse/types-and-fitting.md`),
  the four demands of rule 4, `Copyable` derivation, `pure` verification, and the inferred bit.
- Lowering and runtime: unchanged, except `clone`, a share.
- Migration: `clone` insertions across the std's `.ista` sources, the examples and the test corpus,
  and `pure` on the std's natives and on higher-order functions through `W`.

## Open questions

1. **Names:** `pure`, and `Fn`'s `Writes` parameter with its unit type `Shared`.
2. **Should the inferred bit of rule 6 show** in the editor's hover, so a caller sees why it needs
   no `clone`?

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker prevents implicit copies and may demand a `clone`
  that isn't needed, which costs nothing.
- A function relaxes the rule by a claim, and `pure` is written explicitly, never inferred.
- Proposal 25 stays as the alternative.
