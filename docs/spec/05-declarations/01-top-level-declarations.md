---
description: what a program's top level may hold and which values top-level constants may compute; read before adding a kind of declaration
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-23
last_updated: 2026-11-23
tags: [language, spec]
---

# 5.1 Top-level declarations

A program consists of imports, structs, enums, traits, type aliases, functions, `extern` declarations and constants. There are no top-level variables or statements.

A top-level `const` can hold a literal, `none`, a lambda, another constant, or a tuple, struct, enum variant, array or map built from these values. The same rule applies inside an annotation (§5.5). Expected types guide construction, including union members (§4.2) and unqualified variant names (§5.3). An enum constructor binds positional, named and rest arguments as in an ordinary call. Every supplied argument and each omitted field’s default must be computable at compile time. A default may read earlier fields. If a default needs runtime evaluation, supply that field explicitly with a compile-time value.

```ista
enum Bound:
    Open
    Inclusive(at: Int, label: String = "end")

const last: Bound = Inclusive(-1)
const bounds = [Bound.Open, last]
```

Indented literals (§3.2) follow the same rules. A spread takes its items from a computed array or map. A lambda used in a compile-time value may read other constants and must capture nothing (§6.4). In particular, a lambda in a default can use the constructor’s type arguments, but capturing an earlier field needs a runtime construction. A top-level `const` may destructure its value as a local one does (§4.5), making each name a constant of its own. Constructing a shared struct requires a running instance (§5.4). A context constant, `ista const`, holds one value per context (§7.1).
