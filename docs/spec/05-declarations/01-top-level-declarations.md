---
description: what a program's top level may hold and which values top-level constants may compute; read before adding a kind of declaration
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-12-21
tags: [language, spec]
---

# 5.1 Top-level declarations

A program consists of imports, structs, enums, traits, type aliases, functions, `extern` declarations and constants. There are no top-level variables or statements.

A top-level `const` can hold a literal, `none`, a lambda, a function named as a value (§6.4), another constant, a call of `annotation` whose type arguments name no type parameter (§5.5), or a tuple, struct, enum variant, array or map built from these values, and any of these put into an `any` type (§8.3), held as running its initializer would hold it: `const home = Card<Did>{title: "Home", children: [Stat{label: "Days"}]}` with `children: Array<any(Component<Did>)>`. The same rule applies inside an annotation (§5.5), but for `any` types. Expected types guide construction, including union members (§4.2) and unqualified variant names (§5.3). An enum constructor binds positional, named and rest arguments as in an ordinary call. Every supplied argument and each omitted field’s default must be computable at compile time. A default may read earlier fields. If a default needs runtime evaluation, supply that field explicitly with a compile-time value.

```ista
enum Bound:
    Open
    Inclusive(at: Int, label: String = "end")

const last: Bound = Inclusive(-1)
const bounds = [Bound.Open, last]
```

Indented literals (§3.2) follow the same rules. A spread takes its items from a computed array or map. A lambda used in a compile-time value may read other constants and must capture nothing (§6.4). A function named as a value is a top-level or static function, or a variant as its enum's function, with any type arguments it is given; a trait's requirement named on a type parameter is the function its instance's witness gives, where the instance is known, as in a field default at a construction (§17.3, §19.2): `load: fn(Int) -> P = P.load` in `Page<Home>{…}` is `Home.load`; elsewhere it dispatches at run time, so it is no compile-time value. A function value takes a function type it fits as it does at run time: a plain one where an async one is expected, or one converted part by part (§6.4, §8.1). In particular, a lambda in a default can use the constructor’s type arguments, but capturing an earlier field needs a runtime construction. A top-level `const` may destructure its value as a local one does (§4.5), making each name a constant of its own. Constructing a shared struct requires a running instance (§5.4). A context constant, `ista const`, holds one value per context (§7.1).

A top-level `const` may also call an unmarked function (§9.1), a generic one included, with arguments computed as above: the build runs the call while it checks the program, and the constant holds what the call gave, as any value computed at compile time: `const users = tableOf<User>("users", indexes: [["email"]])`. The constant has no run-time initialization; the call runs once, as simple code, on what every build in one environment gives alike: it can't read the clock, draw random values, write to the log or call a host's extern (§17.2), each an error at the call naming what it reached; it may read time-zone data and `runtime.version()`. It runs on a fuel budget (§14), which a build may raise (§17.3); a call that runs out of it, or panics (`todo()` included), is an error at the call with its message and trace. What it gives may hold anything a written constant holds: a function it names (which runs as itself), a lambda the constant passed it, a function value converted to a wider function type, values of `any` types; a lambda the call made, a shared value or a future is an error at the call. It is read as a value, so no codec of it runs. An `Error` it builds holds the trace of where the build ran it (§12), as a template's values call `toString` then (§3.1). A constant reading one whose call failed reports nothing more. Annotations (§5.5) call no function, though they may read a constant a call computed, and a module read as data, `package.ista` (§13.2), calls none.
