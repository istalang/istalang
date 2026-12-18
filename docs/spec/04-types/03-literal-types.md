---
description: String, Int and Bool literals as types: when a literal has one, fitting, agreeing values; read before changing literal types
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-12-18
tags: [language, spec]
---

# 4.3 Literal types

**Literal types.** A `String`, `Int` or `Bool` literal is also a type, whose one value it is: `"draft"`, `42`, `-1`, `true`. Its base is part of it: the literal type `1` holds an `Int`, below `Int` and no other base. `Bool` is `true | false`, and keeps its operators and methods.

- **A literal's type** is its literal type where a literal type of its base, a union holding one or a difference taking one away is expected, and in an inferred immutable binding. `const s = "draft"` has type `"draft"`; a mutable `let s = "draft"` has type `String`. An annotation such as `const s: Status = "draft"` fixes the declared type. Other unguided uses take the literal’s base. A literal is typed by what its value goes into, not by how the expression around it is written: inside a tuple, a branch or an argument it stays open until the type the whole goes into settles it, element by element, so a difference tests the literal itself, as TypeScript keeps a literal its context asks for. `3` goes into `(Int,) - (0,)` and `(1,)` into `Int - 0` through the conversion between a one-element tuple and its element (§4.5); `(1, 2)`, `(x, 2)` and `(1, if c: 0 else: 2)` go into `(Int, Int) - (0, 0)` while `(0, 0)` doesn't; and choosing sees an argument's literals as it sees a scalar literal argument's (§6.3), so `m((1, 2))` takes `fn m(self: (Int, Int) - (0, 0))` over `fn m(self: (Int, Int))`. A method call's receiver written of literals is read so too: its methods are found as its plain call matches it, so `1.m()` and `(1,).m()` choose as `m(1)` and `m((1,))` do, beside a `self: Int` taking a `self: Int - 0`. A `let` without a written type widens a literal type to its base (§7.1).
- **Fitting.** A value of a literal type, or of a union of literals of one base, fits that base type: for `s: Status`, `s + "!"` and `s.toUpperCase()` are `String`s. A value of the base never fits a literal type: `const s: Status = name` is an error, while `case "draft" as d` gives `d` the type `"draft"` (§11.3). A lone literal type meets a trait through its base's functions that take the value itself, and through `&`, only through functions declared on the literal type (§7.3). At run time a lone literal type's value is its base's.
- **Numeric joins.** Before constructing fresh literals, the join considers all their producers together (§3.4). A concrete Decimal or Float selects that representation if every producer fits. With numeric literals alone a fractional operand selects Float. Expected types reach nested fresh aggregates: `[[1], [2.5]]` builds an `Array<Array<Float>>`. Storing an inner array first fixes its element type.
- **Agreeing values.** Where several values take one type and none is expected (§10.1), they agree on their join (§4.2) after **widening**, which makes a literal type its base and a sendable or inert function type the plain one in each part as the part's variance allows (§8.1): a covariant part widens, an item, a field or a result, and a contravariant one, a parameter, never; a generic type's argument widens no further than its parameter's bound allows, so for `struct Box<T: Status>`, values of `Box<"draft">` agree on `Box<"draft">`, and beside values of `Box<"done">` on `Box<Status>`. So values of literal types of one base agree on that base, `[k1, k2]` being an `Array<String>` and `if c: k1 else: k2` a `String` for `k1: "a"` and `k2: "b"`, and `[(k1, 1), (k2, 2)]` is an `Array<(String, Int)>`. An invariant part, a map's key or a handle's value, widens only in a literal just built, which stays open: no alias sees it at the narrower type, so `if c: [k1: 1] else: [k2: 2]` is a `Map<String, Int>`, while for `m1: Map<"a", Int>` and `m2: Map<"b", Int>`, `if c: m1 else: m2` is an error, since no conversion reaches a part another holder still reads. Values of one generic type or one tuple form, none holding the others, join part by part: each covariant part to its parts' join, any other part only where all are the same, so `[(1, 20), (none, none)]` is an `Array<(Int?, Int?)>`, and with `o() -> Result<Int, Never>` and `e() -> Result<Never, String>`, `if c: o() else: e()` is a `Result<Int, String>`. Branches (§10.1), a body's results (§12) and a collection literal's items, in branches too, of one generic type agree on its type arguments together, as a call expecting one of them would (§8.1): an argument only its default would settle takes what the others give, so `if c: Result.Ok(1) else: e()` is a `Result<Int, String>`, as are a body returning both, a body whose `?` exit gives a `String` beside a tail `if c: Ok(1) else: Ok(2)`, and each item of `if c: [Result.Ok(1)] else: [e()]`. A `let` widens its initializer's type the same way (§7.1).

```ista
type Status = "draft" | "sent" | "failed"

struct NotFound { id: String }
struct Timeout { ms: Int }

fn find(id: String) -> Result<Int, NotFound>:
    if id == "": Err(NotFound{id}) else: Ok(id.length())

fn load(id: String, waited: Int) -> Result<Int, NotFound | Timeout>:
    if waited > 1000:
        return Err(Timeout{ms: waited})
    Ok(find(id)? + 1)                          # a NotFound converts into NotFound | Timeout

fn mark(s: Status) -> String:
    s + "!"                                    # a Status fits String
```
