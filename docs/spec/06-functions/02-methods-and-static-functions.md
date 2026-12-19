---
description: methods and self, static dispatch, static functions on types; read before changing method calls
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-16
tags: [language, spec]
---

# 6.2 Methods and static functions

A method is an ordinary function whose first parameter is named `self`, or is a pattern named so, `Point{x, y} as self` (§6.1). Methods live in the program's definition, not inside values, so data stays plain and serializable. Dispatch is static, by the receiver's type.

**Callable structs.** Calling a struct or shared struct value, `value(args)`, resolves `op_call(value, args)` by the ordinary overload and argument-dependent rules (§13.1). An anonymous struct has no home module. It can use an overload in scope or one found through the other arguments. A generic constrained to a struct, an opaque mapped struct, or a meet or difference that guarantees a struct supports overloads its static type fits. The receiver is evaluated once, before the written arguments. A receiver and its plain call choose alike: `bag().put([])` infers as `put(bag(), [])` does, the receiver's type arguments inferred with the call's (§8.1). The selected declaration supplies its parameter labels, default values, type parameters and argument passing modes. A first parameter named `self` fixes its type arguments just as in `op_call(value, args)` (§8.1). An ordinary first parameter uses ordinary inference. A by-reference first parameter takes the receiver's place, as in `op_call(&value, args)`. A trailing lambda fills its last parameter as a call's does: `handler { … }`, or `Panel{title: "x"} { … }` after a struct literal (§6.5). The value keeps its struct type. Use a lambda to pass its invocation where a function value is expected. A call through a field whose value is callable follows the same field/method ambiguity rule as a call through a function-valued field. Calling a type name still selects its conversion (§8.4).

```ista
struct Stack<T>:
    items: Array<T>

fn push<T>(self: &Stack<T>, esc item: T):     # takes a reference
    self.items.push(item)

fn top<T>(self: Stack<T>) -> T?:          # takes a copy
    self.items.at(-1)
```

`s.push(3)` calls `push` with `self` bound to `s`. When `self` is a reference, the `&` is implicit at the call, so `s.push(3)` modifies `s`. A name after `.` is a field of the receiver, else a getter or a method taking it (§5.2), found as calls find functions (§13.1), else a key of a keyed `op_index` taking it (§10.2).

A method can also be called as a plain function: `push(&s, 3)` is the same call as `s.push(3)`.

**Static functions.** A function without `self` can be declared on a type, and is called through it:

```ista
struct Duration { value: Int }

fn Duration.zero() -> Duration:
    Duration{value: 0}

fn nothing() -> Duration: Duration.zero()
```

The type before the dot selects the function, so static functions never need overloading by return type. A static function is visible where a function would be: declared in the calling module, in the module of its type, in the prelude, or in a module the caller imports. Several visible static functions of one name on one type are overloads. In generic code, a type parameter takes the type's place: `T.zero()` (§8.2). A host starts a static function as it starts a top-level one (§17.3), by a key naming its type: `/pkg/time.Duration.zero()`.
