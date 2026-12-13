---
description: values copied on assignment, passing and sending, and which types are handles; read before changing copying or identity
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-13
last_updated: 2026-12-13
tags: [language, spec]
---

# 7.2 Value semantics and handles

**Value semantics.** Structs, arrays and maps are values. They are copied structurally, field by field, when assigned, passed to a function, returned or sent. A by-value parameter is immutable (§6.1). The only ways a function can change data its caller holds are an explicit reference (§7.3) and a handle, such as a `Shared` value (§19.1). A **handle** is a value of a type its declaration makes one, never its name: every shared struct (§5.4), such as `Shared<T>`, `Inbox<T>` and `Revertible<T>`, and every extern struct declared `shared`, `sendable` or `live` (§17.2), such as `Slot<T>`, `Future<T, K>`, `WeakRef<T>` and `Instance<T>`. Copying one copies the handle, not the state behind it, and `==` compares handles by identity.

**Visible copies.** Copying a value shares it: an array or a map is copied only when a write changes it while another holder still holds it (a *copy event*). Every such copy is written in the source: of the holders a write finds, all but one must come from `clone` (§19.1), whose holder is made in O(1) and causes the copy the write later pays. The checker demands it where the extra holder appears, with a quick fix writing `clone(…)` there:

```ista
fn grown(xs: Array<Int>) -> Int:
  let ys = xs        # error: a second holder of xs, which ys.push copies: write clone(xs)
  ys.push(1)
  xs.length()
```

- **The holders counted** are the flow's own variables and the values it still uses, what a call keeps of what it was given (its summary, §16), what a future holds of what its call was given, and state behind a handle, which code running meanwhile (a call nobody sees, a callback, a wait) may change. A handle is never copied, so it is never a second holder; a variable at its last use hands its value on and holds nothing after.
- **One holder keeping a value twice** (`batch.push(o); batch.push(o)`, `(xs, xs)`) is two holders: the second keep writes `clone`.
- **A `clone` counting for nothing** warns: one of a handle, and one of a variable at its last use holding only what the function made.
- **Where the checker can't tell** which part of a call's result came from `clone`, it asks for one of its own: it may ask for a `clone` that costs nothing, never miss one. Test builds (§18) fail a write copying an array or a map no `clone` caused.

