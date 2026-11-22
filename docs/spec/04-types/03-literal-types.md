---
description: String, Int and Bool literals as types: when a literal has one, fitting, agreeing values; read before changing literal types
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-19
last_updated: 2026-11-22
tags: [language, spec]
---

# 4.3 Literal types

**Literal types.** A `String`, `Int` or `Bool` literal is also a type, whose one value it is: `"draft"`, `42`, `-1`, `true`. Its base is part of it: the literal type `1` holds an `Int`, below `Int` and no other base. `Bool` is `true | false`, and keeps its operators and methods.

- **A literal's type** is its literal type where a literal type of its base, a union holding one or a difference taking one away is expected, and its base type elsewhere: `const s = "draft"` is a `String`, and `const s: Status = "draft"` checks `"draft"` against `Status`. That holds too where the expected type reaches the literal through the conversion between a one-element tuple and its element (§4.5), so a difference tests the literal itself, as TypeScript keeps a literal its context asks for: `3` goes into `(Int,) - (0,)`, and `(1,)` into `Int - 0`. So does a tuple written of literals alone where a difference over a tuple is expected, the whole then tested: `(1, 2)` goes into `(Int, Int) - (0, 0)`, and `(0, 0)` doesn't. An argument or a receiver written of literals is typed by its parameter alike, once the function is chosen (§6.3): `f((1,))` and `(1,).m()` take an `Int - 0`. A receiver's methods are found by its own type, and by its literals only where that finds none. A `let` without a written type widens a literal type to its base (§7.1).
- **Fitting.** A value of a literal type, or of a union of literals of one base, fits that base type: for `s: Status`, `s + "!"` and `s.toUpperCase()` are `String`s. A value of the base never fits a literal type: `const s: Status = name` is an error, while `case "draft" as d` gives `d` the type `"draft"` (§11.3). A lone literal type meets a trait through its base's functions that take the value itself, and through `&`, only through functions declared on the literal type (§7.3). At run time a lone literal type's value is its base's.
- **Agreeing values.** Where several values take one type and none is expected (§10.1), they agree on their join (§4.2) after **widening**, which makes a literal type its base and a sendable or inert function type the plain one in each part as the part's variance allows (§8.1): a covariant part widens, an item, a field or a result, and a contravariant one, a parameter, never. So values of literal types of one base agree on that base, `[k1, k2]` being an `Array<String>` and `if c: k1 else: k2` a `String` for `k1: "a"` and `k2: "b"`, and `[(k1, 1), (k2, 2)]` is an `Array<(String, Int)>`. An invariant part, a map's key or a handle's value, widens in no join, since no conversion reaches it: `if c: [k1: 1] else: [k2: 2]` is an error. A `let` widens its initializer's type the same way (§7.1).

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
