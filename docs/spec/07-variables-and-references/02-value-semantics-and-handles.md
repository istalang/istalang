---
description: values copied on assignment, passing and sending, and which types are handles; read before changing copying or identity
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [language, spec]
---

# 7.2 Value semantics and handles

**Value semantics.** Structs, arrays and maps are values. They are copied structurally, field by field, when assigned, passed to a function, returned or sent. A by-value parameter is immutable (§6.1). The only ways a function can change data its caller holds are an explicit reference (§7.3) and a handle, such as a `Shared` value (§19.1). A **handle** is a value of a type its declaration makes one, never its name: every shared struct (§5.4), such as `Shared<T>`, `Inbox<T>` and `Revertible<T>`, and every extern struct declared `shared`, `sendable` or `live` (§17.2), such as `Slot<T>`, `Future<T, K>`, `WeakRef<T>` and `Instance<T>`. Copying one copies the handle, not the state behind it, and `==` compares handles by identity.

**Visible copies.** Copying a value shares it: an array or a map is copied only when a write changes it while another holder still holds it (a *copy event*). Every such copy is written in the source: of the holders a write finds, all but one must come from `clone` (§19.1), whose holder is made in O(1) and causes the copy the write later pays. The checker demands it where the extra holder appears, with a quick fix writing `clone(…)` there:

```ista fragment
fn grown(xs: Array<Int>) -> Int:
  let ys = xs        # error: a second holder of xs, which ys.push(1) copies: write clone(xs)
  ys.push(1)
  xs.length()
```

- **The holders counted** are the flow's own variables and the values it still uses, a collection an element was read out of, what a call keeps of what it was given (its summary, §16), an async call's frame, which holds what it was given until its future is awaited alone or dropped (a `select` ends only the futures its own cases made), and state behind a handle or in a transient, which code running meanwhile (a call nobody sees, a callback, a wait, a `dispose` a release runs) may change. Each lets go where §16 says: a variable at its last use, one whose type may reach a disposable, or a `mut` or `esc` parameter of such a type, at its block's end unless its last use hands its value over; the function's result once its caller is done with it. A release of a value that may reach a disposable (a block's or the function's end, a `drop`, a reassignment, a write replacing a part) may run `dispose`, so a function returning `log->value` while such a variable lives to its end writes `clone(log->value)`. So a call keeping what it is given in a handle's state needs no `clone` where its caller never reads that value again and nothing runs meanwhile (`const kept = keeps(held)`), but does where a wait comes while two holders remain: `const kept = await keepsLater(held)`, whose frame holds `held` through the wait, or `keeps(held)` followed by a wait while `held` lives. A value read out of state is held beside it however it was read: by a function given the handle or a struct holding it, through a closure, a function value or a callback, and by a function no caller can name, a trait's function called on a field whose type only an instantiation decides, which may have read it there: the checker may then ask for a `clone` that costs nothing. It follows a function value it can name, a closure through the names, struct fields and tuples that hold it; one read back out of a collection or a handle's state, returned by a call, chosen by a test, or behind an `any`, it does not follow yet, and the `clone` there is the author's to write: a test build fails the write that would copy. A handle is never copied, so it is never a second holder.
- **At most one holder leaves:** keeping one value in state twice, in two handles' state or in one, directly or inside a value the function made, writes `clone` at the second keep.
- **One holder keeping a value twice** (`batch.push(o); batch.push(o)`, `(xs, xs)`) is two holders: the second keep writes `clone`. A holder keeps what the values put in it hold inside, a value made of the value or a call's result holding it, and a variable written whole keeps what the value written holds: `let grid = [row]` then `grid.push(row)`, or `grid.push([row])` twice, keeps `row` twice in `grid`. A part counts as its whole does: a holder keeping a value and a part of it (`(s, s.xs)`), one part twice (`[s.xs, s.xs]`, `rows[0]` kept twice), or a part of itself beside where it lies (`grid.push(grid[0])`, `s.a = s.b`) keeps that part twice. Two fields, and two elements at keys known to differ, are apart; an element at a key not known, and a part a function read out of its argument, may be any part, so the checker may ask for a `clone` that costs nothing, never miss one. A loop's item is a part of what it loops over, apart from that loop's other items. A function value keeping into a holder (a closure taking it by `&`, or one that captured it; a value it was passed, or one it captured) keeps as a function named does.
- **A `clone` counting for nothing** warns: one of a handle, and one of a variable at its last use holding only what the function made.
- **Where the checker can't tell** which part of a call's result came from `clone`, it reports the copy at the write as uncaused, and the fix rebinds the variable to its clone just before it (`a = clone(a)`): it may ask for a `clone` that costs nothing, never miss one. Test builds (§18) fail a write copying an array or a map no `clone` caused.

