---
description: & parameters: what can be referenced, places and lends (elements and shared values changed where they are), overlap, the order arguments and lends run in, no stored or dangling references; read before changing references
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-13
tags: [language, spec]
---

# 7.3 References

**References.** A parameter of type `&T` refers to the caller's variable instead of a copy. Changes made through it are visible to the caller, including to other concurrent executions of the same instance:

```ista fragment
ista async fn collectSignature(sigs: &Array<Signature>, signer: String):
    const request = signQueue(signer).sendRevertible(SignRequest{signer: signer})
    sigs.push(await runtime.delegate { signatures(signer).receive() })

ista async fn signContract(contract: Contract) -> Array<Signature>:
    let sigs: Array<Signature> = []
    const a = collectSignature(&sigs, "alice")
    const b = collectSignature(&sigs, "bob")
    await a
    await b
    sigs
```

The rules:

- **Explicit at the call site.** An argument passed by reference is written `&x`. Only a method's `self` takes its reference implicitly, so `x.f()` passes `x` by reference when the chosen `f` takes `&self`; `x` must then be a place that may change (a variable, a field or element of one, or the value behind a shared struct, `*x`, or a part of one), never a call's result, a `const`, or a value read through an optional chain (§10.4). `&` may stand only before a whole call argument, and `&T` only as a parameter's type; anywhere else either is a compile error.
- **Exact types.** A reference names the caller's own variable, so its type must be the parameter's exactly: no value is converted into a union through a reference.
- **One kind of reference, and it allows mutation.** A read-only reference would add nothing, because a by-value parameter can't change at all (§6.1).
- **What can be referenced.** A `let` variable or a `&` parameter, a field or tuple element path of one (`&self.items`, `&t.0`), a field a struct's key names when the key is one name (`&s[k]`, §10.2), a field path as `&s.region` is, an element of an `Array` or a `Map` (`&xs[i]`, `&m["a"]`), or the value behind a shared struct or a path of one (`&*u`, `&u->items`). A reference parameter passed on with `&` passes the same reference. Each is a place, and the callee changes it where it is: code reading it during the call, through the container, a handle or a closure, sees the change.
- **What can't.** An element of any other indexable value (a user type's `Indexable`, a type parameter's) is computed by its `op_index` and is no place: passing it by `&`, or calling a method taking `&self` on it, is a compile error, and so is an assignment opening an `Array` or a `Map` through it (`g[k].items[0] = v`). An assignment opening none (`g[k].x = v`, `g[k] += 1`) reads it with `op_index` and writes it back with `op_setIndex`. A slice (`&xs[1..3]`) is no place either. To change one, change a copy and assign it back: `let e = clone(g[i]); e.f(); g[i] = e`.
- **No two places of one call overlap.** Two places overlap when one is the other or a part of it, by path: a key known only when running may be any key, so `f(&xs[i], &xs[j])`, `f(&xs, &xs[0])` and `f(&a, &a)` are compile errors, while `f(&p.a, &p.b)` and `f(&a[0].x, &a[0].y)` are fine. Two places behind handles that may be one handle (`f(&u->cart, &w->cart)` with `u` and `w` of one type) overlap by the path after the handle.
- **An element or a shared struct's value is lent.** It lives in a slot its container can move or remove, so while a call has it, nothing the call runs may write it by another path: no closure the call is given or calls may change the variable it is in, the callee may write no handle that may be the one it is behind (`state->cart.reset(state)` is a compile error when `reset` writes through `state`), and where other code reaches it, behind a handle, the callee may write no handle of that type of its own. A function lending its `&` parameter's element to a function parameter (`updateAt(m: &Map<K, V>, k: K, f: fn(&V))` calling `f(&m[k])`) is checked at each caller, against the function it is passed. A missing key panics as `op_index` does, and a change the checker didn't see panics where the lend ends, never losing a write.
- **The order.** A call's arguments are evaluated in the order written, keys of places included, then the call lends its places: `f(&m[k], g())` lends `m[k]` after `g` runs, so it sees what `g` wrote.
- **No lends to async functions.** An async call returns its future before its callee ends, so passing an element or a shared struct's value by `&` to an async function is a compile error, and so is passing one to a `&` parameter its callee passes on to an async function: copy it into a `let`, pass that, and assign it back. A variable may be passed by `&` to an async function.
- **References aren't values.** They can't be stored in variables or struct fields, returned or sent. Aliasing exists only for the duration of a call.
- **No references to constants.** Neither a `const` variable nor an `extern` constant can be passed by `&`.
- **No dangling references.** A referenced variable's storage stays alive until every call holding a reference to it has ended, even if its block ends first. It just can't be named after its block ends.
