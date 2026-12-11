---
description: proposal 25 of docs/proposals — visible copies over copy-on-write: the runtime counts holders of values written in place, `clone` is an O(1) share, and one flow analysis, shared by the checker and lowering, rejects every second holder of an unbounded value that is later mutated in place unless a written `clone` made it; `&` keeps copy-in/out semantics but moves where nothing can observe the container; `readonly` is inferred from bodies and written only to pin it; owned `let` parameters; read before changing value semantics, `clone`, `&`, parameters, purity, or how the checker reports copies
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

**The guarantee: every copy of an unbounded value made at a write traces back to a `clone` written
in the source,** unless a trusted claim of the std is wrong (rule 9). `clone` costs O(1) (a share);
the copy happens at the first in-place write after it, if one comes. Building a new value, by a
literal, a spread, a slice or a call, is not a copy of an existing one.

Section numbers refer to `docs/spec/`.

## Example

```ista
let xs = [1, 2, 3]
let ys = xs                       # error: xs is mutated later; write clone(xs)
let ys = clone(xs)                # O(1): shares
ys.push(4)                        # copies here, caused by the clone above
xs.push(5)                        # xs is the only holder left: in place

let result = initial              # fine: result is only reassigned, never mutated in place
for item in items: result = f(result, item)

fn sorted(let xs: Array<Int>) -> Array<Int>: { xs.sort(); xs }
const out = sorted(load())        # moved in: sorts in place, no copy

fn firstRow(rows: Array<Array<Int>>) -> Array<Int>: rows[0]   # its result holds part of rows
const row = firstRow(table)
table[0].push(1)                  # error: row still holds table[0]; write clone(firstRow(table))

groups["a"].push(i)               # nothing can read groups during push: moved, in place
addAndLook(&groups["a"], fn(): groups["a"].length())   # error: look may read groups["a"]
bag->items.add(1)                 # add writes no shared state (inferred): moved, in place
```

## Rules

### 1. Copyable types: no `UnboundedSize`

Under copy-on-write, assigning or passing a value never copies it; it shares. The copy comes at
the next in-place write to a shared value, and costs the value's size. The checker cares only
where that size has no bound:

> A type has **`UnboundedSize`** when it is an extern struct declared `@UnboundedSize`, a recursive
> type, or a type with a part that has it. A handle never has it: copying one is O(1), whatever it
> reaches. Every other type is **`Copyable`**.

- **`@UnboundedSize` on an extern value struct** says that a native may change its values in
  place, and that their size has no bound: `Array` and `Map` carry it. `String` and `Int` don't,
  though their size has no bound either: no native changes one in place, so a write never copies
  them.
- **A recursive type has it** (`struct Node { value: Int, next: Node? }`): its size has no bound.
- **A bounded value is still copied at a write when shared,** as a flat struct is (`p.x = 1`), at a
  cost its type bounds. That copy stays silent.
- A type parameter is copyable only when constrained `T: Copyable`. The rules below concern only
  values that aren't copyable.

### 2. The runtime counts holders of in-place values

Today a value changed in place is marked shared for good once it gets a second holder
(`runtime/run/holders/lifetimes.ts`), so a copy, once shared, is copied at every later write. This
proposal counts those holders instead, as disposable values already are: a value is changed in
place while its count is one, and a holder letting go makes the other unique again. Counts are
plain integers: an instance runs on one thread (§15).

### 3. `clone`

`clone(x)` returns a value equal to `x` as a new holder of it: an O(1) share. The copy is made, by
copy-on-write, at the first in-place write through either holder while both live, and only the
path written is copied. It is built in, type-directed, so it works over every type.

### 4. The principle

> A value may have any number of holders, or one holder that **mutates** it in place. A second
> holder beside one that mutates it, both live, must come from a written `clone`.

**Mutating** is §7.1's existing definition, the one its never-mutated warning uses: assigning a
field or element, passing by `&`, calling a method taking `&self`. Reassigning a variable
(`x = …`) or a handle's field (`h->f = []`) isn't mutating: it lets go of the old value and copies
nothing.

At run time, this is exactly when copy-on-write copies, so a program obeying it copies an
unbounded value only after a `clone`.

### 5. One analysis, two readers

Lowering already decides, per flow, which reads something may change before their last use, and
makes those hold their value (`definition.md` Places, `lowering/flow/reads/held-reads.ts`). That is
the second holder of rule 4. One analysis over the flow IR answers it, and both read it:

- **The checker** rejects each second holder of an unbounded value that is mutated in place while
  both live, unless it came from `clone`, and says where the `clone` goes.
- **Lowering** places holds exactly there.
- **The Definition verifier** fails a share of an in-place value, later written in place, that no
  `clone` made, as it already fails a dropped or doubled hold. So the two readers can't drift.

What makes a second holder, as the analysis sees it, with the place the error asks for `clone`:

| Second holder | Example |
|---|---|
| A variable, field or element given a value whose source is used later | `let ys = clone(xs)`, `rows.push(clone(xs))` |
| A call's result that holds an argument, as the callee's summary says | `const row = clone(firstRow(table))` |
| A closure that captures it, a loop over it, a `const` of it, while the source is mutated | `for x in clone(xs): xs.push(x)` |
| An argument of a call that can mutate the source meanwhile: a closure argument, or a `&` to it | `report(clone(xs), fn(): xs.push(6))` |
| An argument of an async call not awaited in its statement: the call holds it until it ends (`runtime.md`), so for the rest of the function | `const later = process(clone(xs))` |
| A read through `->` or of a transient kept past code that may mutate it: a call that isn't readonly (rule 7) | `notify(clone(h->items))` |

Every demand is made at the caller, where the second holder appears. A callee never writes
`clone` for its caller's sake: what its result holds is in its summary.

### 6. `&` to an element or a handle's value

§7.3's semantics stay: an element or a handle's value passed by `&` is copied into a cell, and
during the call the container or the handle still holds the old value. How lowering does it:

- **When nothing can read the container during the call, the copy-in is a move:** the value is
  taken out, changed in place, and put back. Nothing can tell, so the semantics are unchanged.
  Nothing can read it when no other argument reaches the container (rule 5) and the callee is
  readonly (rule 7). This covers `groups["a"].push(i)`, the std's `self->waiting.push(…)` and
  `bag->items.add(1)` with a readonly `add`.
- **Otherwise the copy is the semantics,** so the checker rejects the line, and the fix writes it:
  `let v = clone(groups["a"]); addAndLook(&v, look); groups["a"] = v`.

### 7. `readonly`, inferred

A function is **readonly** when it writes nothing but what a `&` lends it: no write through `->`,
no write of a transient or of a captured `let`, no release whose `dispose` writes, and every call
it makes readonly.

- **Inferred.** Each function's summary, which callers already read for lifetimes
  (`rules/lifetimes/summaries/`), records one more fact: it writes shared state, it doesn't, or it
  does only through the function parameters it calls. A call to `some(fn x: x > 0)` is readonly,
  since `some` writes only through `f` and the lambda writes nothing. Higher-order functions and
  lambdas need no annotation.
- **Written, optionally, to pin it:** `readonly fn add(self: &Array<Int>, x: Int)`. The checker
  then rejects a body that writes, so an edit can't silently change what callers may do.
- **Written where no body is seen:** a trait requirement (`readonly fn size(self) -> Int`), which
  its witnesses must meet; a function type whose values are stored and called later
  (`onChange: readonly fn()`); and an extern (rule 9). A call to a function value whose type
  doesn't say `readonly`, other than a parameter the summary follows, may write.
- **In `Fn`:** a fifth parameter, `gives Writes: Writing = Writing`, covariant like `Kind` and
  `Send` (proposal 23). `readonly fn` is its sugar for `Writes = Never`, so a readonly function
  fits where any is expected. Only written function types spell it.
- **Non-local by design:** editing a body may make a distant caller's `&` or read through `->` an
  error. Inferred return types already make callers depend on bodies (§4.4), and the error names
  the cause ("`add` isn't readonly: it writes `h->log` at line 12"). Exported functions that
  callers rely on write `readonly`.

### 8. Owned parameters: `let`

A parameter written `let x: T` is owned: the callee may change it, store it or return it. Passing a
variable to it **moves** it: the argument must be the variable's last use, or a `clone`, so a
variable passed without `clone` can't be used afterwards. A method taking `let self` moves its
receiver.

- **The copy shows where it is caused:** the caller writes `rows.push(clone(xs))` exactly when it
  keeps `xs`.
- **It saves real copies.** A borrowed parameter is still held by the caller during the call, so
  changing a `clone` of it copies even when the caller never uses it again. A `let` parameter given
  a last use is the only holder, and changes in place (`sorted` in the Example).
- **Function types record it,** as `Fn`'s `Args` already records `&T` (§6.4): an item is `T`,
  `let T` or `&T`, and fitting compares them exactly. Modes other than `&` don't tell overloads
  apart (§6.3), since a call shows no marker for them.
- `let` and `@Keeps` stay apart: `let` moves a value and is user syntax; `@Keeps` says where a std
  function's parameter ends up held, for the lifetimes analysis' cycles, and restricts nothing.

### 9. Externs and natives

No body can check an extern, so its claims are trusted, as `@Keeps` is (§5.5):

- **`readonly`** on an `extern fn`: `length`, `has`, `push` among the std's natives.
- **`let`** on a parameter an `extern fn` stores: `push`'s `x`, `put`'s `value`.
- **`@UnboundedSize`** on an extern value struct (rule 1): `Array`, `Map`, and a future `Set`.
- **A native's result** holds what its summary says (`declaration-summaries.ts`); without a claim,
  it may hold every borrowed argument.

A wrong `let` or `@UnboundedSize` costs a hidden copy. A wrong `readonly` costs more: rule 6 moves
a value a reader then misses, so these claims stay in the std, next to the natives they describe.

## Why

- **One principle, one analysis:** rule 4 says when a copy happens, and the analysis lowering
  already runs says where. No exclusivity, lifetimes, scoped calls, `escaping` or special
  containers.
- **Imprecision costs a `clone`:** copy-on-write keeps every program sound, and a conservative
  demand costs O(1).
- **Little to write:** `clone` where a copy is caused, `let` where a value is handed over, and
  `readonly` only where no body is seen.

## Compared with static ownership

Static ownership, the rejected alternative, removes copy-on-write and proves every borrow sound at
compile time.

| | Static ownership | Visible copies |
|---|---|---|
| Runtime | no copy-on-write | copy-on-write, with counts on in-place values |
| Hidden copies | none | none of unbounded values, unless a std claim is wrong |
| Soundness from | a static rule per aliasing feature: exclusivity, scoped calls, escaping closures, handle reads | the runtime |
| New syntax | `let` parameters, `escaping`, `Fn` modes | `let` parameters, `readonly` where no body is seen, `@UnboundedSize` |
| Async, closures, `&`, transients | rules each | unchanged semantics; the checker only demands `clone` |
| A redundant `clone` | a deep copy | a count |
| Native runtime | no counts on collections | non-atomic counts, as Swift's |

## What changes in behaviour

- A second holder of an unbounded value that is mutated in place, not made by `clone`, is a compile
  error that says where `clone` goes. The language server offers the insertion as a quick fix.
- A variable passed to a `let` parameter without `clone` can't be used afterwards.
- `&` to an element or a handle's value that something may read during the call is an error;
  everywhere else it changes the value in place, with §7.3's meaning unchanged.
- A value written in place stops being copied at every write once its other holders let go.
- No program changes meaning. Only which programs compile, and what they cost, change.

## Spec changes

- §7.2: the principle, `clone`, mutating as §7.1 defines it. §7.4 and §8.4: `Copyable` and
  `UnboundedSize` beside the other derived traits.
- §7.3: copy-in is a move where nothing can observe it; an observable one is an error.
- §6.1: `let` parameters. §6.3: modes don't tell overloads apart. §6.4: `Fn`'s `let T` items, its
  `Writes` parameter and `readonly fn`. §8.2: readonly requirements and their witnesses. §9:
  readonly beside the marks.
- §16: holders of in-place values are counted. §5.5: `@UnboundedSize` among the std-only
  annotations. §17.2: externs declaring `readonly` and `let`. §19: `clone`; the std natives' claims.

## Implementation notes

- **Analysis:** held-reads over the flow IR (`checker/surface/flow/flow-ir.ts`), extended to report
  its holds of unbounded in-place values, read by the checker for errors and by lowering for holds;
  the Definition verifier checks that every such share comes from a `clone`.
- **Summaries:** one more fact per function, readonly, beside what its result holds, read by
  callers as today.
- **Runtime:** `lifetimes.ts` counts in-place values instead of marking them shared for good; a
  moved `&` element is taken out and put back. Measure the counting's cost on the sweeps.
- **Migration:** `clone` insertions across the std's `.ista` sources, the examples and the test
  corpus; `readonly`, `let` and `@UnboundedSize` on the std's natives; `readonly` on trait
  requirements that need it.

## Decisions (the human's)

- Copy-on-write stays the runtime; the checker prevents implicit copies and may demand a `clone`
  that isn't needed, which costs O(1).
- `Copyable` means no `UnboundedSize`; extern value structs declare `@UnboundedSize`.
- `let` parameters own their argument: a variable passed without `clone` is moved and can't be
  used afterwards. `let` and `@Keeps` stay apart.
- `&` keeps §7.3's copy-in and copy-out; lowering moves where nothing can observe it, and the
  checker rejects the rest.
- `readonly` is inferred from bodies; it is written to pin a body, and where no body is seen.
- Static ownership was rejected: its rules, one per aliasing feature, cost more than the hidden
  copies they remove.
