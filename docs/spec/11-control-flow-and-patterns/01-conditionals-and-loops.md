---
description: if, match and loop rules, conditions decided by types, guards, labels on loops, return; read before changing control flow
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-12-25
last_updated: 2026-12-25
tags: [language, spec]
---

# 11.1 Conditionals and loops

```ista fragment
const label: String = if amount > 50_000:
    "large"
else:
    "normal"

const verdictText: String = match v:
    case Verdict{ok == true}:
        "approved by " + v.role
    case Verdict{ok == false}:
        "rejected by " + v.role
```

The rules:

- `if` without `else` gives `Unit`. Written as a statement, the last of a body and a function's or a lambda's one-line body included, it runs its bodies for what they do, each body's value dropped as a loop's body drops its own: `if full: items.pop()` compiles, and so does each branch of an `elif` chain giving another type. A value that must be used (§16) is still reported lost there. Anywhere else a value is asked of it (an initializer, an argument, a returned value, inside parentheses), so each body must have type `Unit`: `const x = if c: 1` is a compile error (5006).
- **Conditions decided by types.** A comparison or `is` whose outcome its operands' types fix is decided: `==` or `!=` of two literals, or of two values whose types each hold one and the same value (`None`, `Unit`, a struct with no field or whose fields each hold one, an enum of one such variant, and tuples and anonymous structs of these); of a literal and a value whose type can't hold it (a literal type, a union of literals, a member parameter, a struct's keys not known yet but those its shape names, §5.2, §8.6); of a literal or `none` and a value of a type known where it is checked that never compares with it (`u == true` against an `Int | String`); and `x is` a pattern its subject's type rules out (§11.3). It is that value, its operands still run, and it is warned of where it stands, in a field loop only when every pass decides it so. A condition built of decided ones with `not`, `and` and `or` rules out the branch that never runs, which is neither checked nor run; a `true` or `false` literal decides nothing, alone or composed. Always false, its own branch is ruled out; always true, every branch after it and the `else`. A test narrowing decides (§11.3) is decided and warned of alike: where it makes the last test of an `if`/`elif` chain with no `else` always true, and that test is an `is`, `is not`, `==` or `!=` over stable names and literals binding nothing, so dropping it drops no call, the warning suggests writing `else:` in its place. A chain giving a value still needs its `else`.
- **Narrowing.** Where a test on a name holds, and where it fails, the name reads with the type the test leaves it, its parts and an enum's variants too (§11.3): `if x is not None: x + 1` reads `x` as an `Int`, and so does the code after `if x is None: return 0`.
- A head's expression ends at its `:`, and may hold a trailing lambda, `if xs.some { it > 0 }: go()`; one missing its `:` is a compile error (§6.5).
- `match` must be exhaustive. Use `case _:` for the rest. Patterns are described in §11.3.
- The cases of a `match` and of a `select` (§15.4) stand one per line, with nothing after a case on its line: neither `;` nor `,` separates them (§2.1).
- A `case` may have a guard: `case Verdict{ok == false} as v if v.role == "cfo":`. A guarded case matches only when its condition is true, so guarded cases don't count toward exhaustiveness.
- `x is Pattern` tests a value against a pattern outside `match`, as in `if r is Ok(y):` (§11.3).
- `while` and `for x in xs` are statements of type `Unit`, their bodies run for what they do, a body's value dropped, but for a loop nothing that runs leaves, which never completes, so it is `Never`: a `while true` with no `break` that runs. `fn f() -> Int: while true: return 1` compiles, as in Kotlin, Swift and TypeScript. `for` works on any type that satisfies `Iterable` (§8.4). `break` and `continue` work as in Python, on the innermost loop.

- **Labels.** A label written on its loop's line, `outer: for x in xs:`, names the loop: `break outer` and `continue outer` leave or go on with it from any depth inside it, as in Java or JavaScript. A label belongs to its loop and is visible inside that loop in the same function. Nested loops must use distinct labels. A label nothing names is warned about, and one before anything but a loop is a compile error; `retry:` before an indented block suggests `retry { … }` (§6.5).
- `return expr` exits the enclosing function; `expr` must have the function's return type.
