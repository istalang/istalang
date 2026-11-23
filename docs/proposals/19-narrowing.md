---
description: proposal 19 of docs/proposals, narrowing — `x is not P`, a name read with the type a test leaves it (in the test's branch, after an early exit, through `not`, `and` and `or`), variant facts, and `??`, `?.` and `x?` on a non-optional as warnings; split out of proposal 6 — read before specifying or implementing narrowing, `is not` or what a test teaches a name
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-23
tags: [proposal, language, patterns, flow, narrowing]
---

# Proposal: narrowing

A name tested by `is` reads with the type the test leaves it, as in TypeScript, Kotlin and Swift.
Split out of proposal 6 (familiar forms) on 2026-11-20 with its decisions. The questions and their
answers are in `docs/work/narrowing/decisions.md`, and the research in
`docs/work/narrowing/research.md`. Section numbers refer to the spec (`docs/spec/`).

The [WIP narrowing plan](../work/narrowing/plan.md) develops the earlier research. Its [design open questions](../work/narrowing/design.md#open-questions) record unresolved language behavior and release dependencies.

```ista
fn label(x: Int?) -> String:
    if x is not None: `n = ${x + 1}`          # x reads as an Int here
    else: "none"

fn first(xs: Array<Int>) -> Int:
    const x = xs.at(0)
    if x is None: return 0
    x * 2                                     # x reads as an Int after the early exit

fn reason(d: Decision) -> String:
    match d:
        case Rejected(...) as r: r.by         # a variant's field, read after testing it
        case _: "accepted"
```

## Rules

### 1. `x is not P`

- `x is not P` is `not (x is P)`. It binds nothing, so a pattern with bindings after `is not` is a
  compile error: `x is not Ok{value}`. Precedence and chaining are `is`'s (§10.3).

### 2. Narrowing after a test

- **The type a test leaves.** Where a test on a name is known to hold, the name reads with the type
  the test leaves it:
  - `x is P` holds: the meet of `x`'s type with what `P` covers (proposal 21, Rule 1). So
    `x is Int` against `Int | String` reads `x` as an `Int`, `x is None` reads it as `None`, and
    `x is 1` reads it as `1`.
  - `x is P` fails, or `x is not P` holds: the difference, `x`'s type `-` what `P` covers. So
    `x is not None` reads a `T?` as a `T`, a failed `x is 1` on `Int | String` leaves
    `Int - 1 | String`, and a failed `x is Int` on an `any(Stringable)` leaves
    `any(Stringable) - Int`.
  - `x == none` and `x != none` narrow as `x is None` and `x is not None` do.
- **Where a test holds** is where its bindings exist today (§11.3, **`is` outside `match`**): the
  body of an `if` or `elif` and of a `while`, and the right-hand side of an `and`.
  - Where it fails: the `else`, the later `elif`s, and the right-hand side of an `or`.
  - **`not`, `and` and `or` combine,** as the checker already combines them when it decides a
    condition: `if not (x is None): x + 1` narrows, and after
    `if a is None or b is None: return`, both `a` and `b` read as non-optional.
  - **After an early exit.** After an `if` whose body always leaves (`return`, `break`,
    `continue`, `panic`, anything of type `Never`), the rest of the block reads what the failing
    test leaves. Proposal 12's facts follow the same rule (its "an early exit teaches nothing after
    it" goes), so one test means one thing wherever it stands.
- **What narrows.** Only a name that can't change between the test and its use: a `const`, a
  by-value parameter, a name a pattern binds, and a path of stored fields (`.`) or tuple positions
  (`t.0`, and `t.q` for a named item, proposal 20) from one of them, since a value is copied whole
  (§7.2). A getter (§5.2) and a keyed member (§10.2) are calls, so they don't.
  - A `let`, a `&` parameter, a read through a handle (`->`), an index and a call never narrow.
  - Bind the value first, `const w = self->when`, and test `w`; or write `self->when is T as w`
    where `T` names the type.
- **Nothing else changes.** `x is P as n` still binds `n`. A `match` still takes a value apart.
  Narrowing changes a name's type only where the test holds; it never moves a value.

### 3. Variant facts

- Where a test is known to hold, a name it proves to hold one variant reads that variant's fields
  with `.`: after `x is Rejected(...)`, in `case Rejected(...)` on a subject `x`, and for `r` in
  `case Rejected(...) as r`, `x.by` and `r.by` read the field.
- A variant stays no type (§5.3): the name keeps its enum type; only its member reads gain the
  variant's fields, read-only as fields of a value are. What narrows is Rule 2's.

### 4. A test narrowing decides

- **"Always true" and "always false" stay warnings** (5421), whatever decided the test: a constant
  (proposal 6, Rule 20) or narrowing. Where narrowing makes the last test of an `if`/`elif` chain
  always true, the warning suggests `else:`:

  ```ista
  fn label(s: Status) -> String:     # Status = "draft" | "sent"
      if s is "draft": "D"
      elif s is "sent": "S"          # warning: always true here; write else:
  ```

  The message is one, shared with proposal 6's constants.
- **`??`, `?.` and `x?` on a non-optional warn,** as in Kotlin and Swift, where `??` is error 5406
  today and proposal 6 makes `x?` on a non-optional the same error. Narrowing makes the case
  common and harmless: `if x is None: return 0` then `x ?? 0`. One warning code covers all three.
- A `case None` that narrowing has made unreachable is warning 5422, as any case no value reaches.

## What changes in behaviour

| Code | Today | Proposed |
| --- | --- | --- |
| `if x is not None: x + 1` (`x: Int?`) | error 2001: a pattern is expected | `x` reads as an `Int` |
| `if x != none: x + 1` | error 5016: `+` isn't defined for `Int?` and `Int` | `x` reads as an `Int` |
| `if x is None: return 0` then `x * 2` | error 5016 | `x` reads as an `Int` after the `if` |
| `if not (x is None): x + 1` | error 5016 | `x` reads as an `Int` |
| `if a is None or b is None: return` then `a + b` | error 5016 | both read as `Int`s |
| `if x is Int: x + 1` (`x: Int \| String`) | error 5016: `+` isn't defined for `Int \| String` and `Int` | `x` reads as an `Int` |
| `let x: Int? = …` then `if x is not None: x + 1` | error 2001 | error 5016: a `let` doesn't narrow |
| `if self->when is not None: self->when.get()` | error 2001 | still an error: a read through a handle doesn't narrow |
| `x is not Ok{value}` | error 2001 | still an error: `is not` binds nothing |
| `case Rejected(by, ...) as r` then `r.by` | error: a `Decision` has no field `by` | reads the field |
| `if x is None: return 0` then `x ?? 0` | compiles | a warning: `??` on an `Int` |
| `5 ?? 0` | error 5406 | a warning |
| an `elif s is "sent"` that narrowing makes always true | compiles | warning 5421, suggesting `else:` |

## What changes in power

**Gained.** An optional checked and then used as its value, with no `match`, no `as` and no new
name; a variant's fields read after testing it.

**Not gained.**
- Narrowing a `let`, a handle's field, an index or a call's result. Each can change between the
  test and the use, so a `const` or an `as` binding is written instead.
- Narrowing by comparison with any value but `none`, such as `x == 1` reading `x` as the literal
  type `1`.

**Lost.** Nothing that compiles today stops compiling. Code testing a name and then using `??`,
`?.` or a `case None` on it now warns: the narrowed name is no optional any more.

## Spec changes

- **§10.3.** `is not` beside `is` in the precedence table.
- **§11.1, §11.3, §21.** **`is` outside `match`** gains `is not`. A new **Narrowing** bullet
  carries Rules 2 and 3; §11.1's "Nothing narrows" and §21's narrowing item go.
- **§10.4, §12.** `??`, `?.` and `x?` on a non-optional are a warning.
- **§11.1.** The always-true warning on a test narrowing decides suggests `else:`.
- **Proposal 12.** "Facts end with their bindings: an early exit teaches nothing after it" becomes
  Rule 2's early exit, and its "left for later" loses facts after an early exit.
- **Cheat sheet:** `x is not None`.

## Implementation notes

1. **`is not`.** The `is` parselet (`parser/grammar/expressions/operators.ts`) takes an optional
   `not` before the pattern, and the `Is` node holds whether it is negated. A negated pattern that
   binds is refused where `is` patterns are checked.
2. **Where tests hold.** The binder knows where an `is` binding exists (`binder/module/flow.ts`).
   The checker has no narrowing today (`decided-conditions.ts`: "Nothing narrows"), and the flow
   IR is built after checking (`rules/flow/solve.ts`). So a narrowed region is derived from the
   tree: at a read, walk the read's ancestors over the test results recorded on each `Is` node.
   Derive it; don't keep a push/pop stack, since postponed lambdas are checked after their branch.
   `decidedValue` already composes `not`, `and` and `or`, so share its shape.
3. **The type a test leaves.** What a pattern selects comes from
   `checker/constructs/patterns/walk/members.ts`, and what it leaves from
   `constructs/patterns/exhaustiveness/remaining.ts`. Narrowing reads both, so no second rule
   says what a pattern selects.
4. **Reading a name.** A read inside the region takes the narrowed type through the one lookup of
   a name's type (`checker/constructs/expressions/access/names.ts`); field paths follow
   `checked-field.ts`.
5. **Lowering.** A narrowed `T?` read needs a step in the flow builder (`readAlong`) that reads the
   present value. Variant facts need a variant kind of field read.
6. **Tools.** Hover and inlay hints show the narrowed type at the use. Member completion needs a
   variant fact per receiver.
7. **Tests** (fast-check, beside the code): narrowing agrees with `match`, so
   `if x is not None: f(x) else: g()` runs as `match x: case None: g() case v: f(v)` over
   generated optionals and unions; and every row of the behaviour table.

## Decisions (the human's)

1. **A `let` doesn't narrow,** not now. A `const` covers the common case, and narrowing a `let`
   needs its assignments tracked through closures. (Proposal 6's decision 1, moved here.)
2. **Variant facts** (Rule 3). (Proposal 6, decision 12, trap T16 of the 2026-11-18 audit.)
3. **An early exit narrows,** and proposal 12 changes to match: one rule for what a test teaches.
4. **`not` and `or` narrow,** as in TypeScript, Kotlin and Swift.
5. **`??` on a non-optional is a warning everywhere,** as in Kotlin and Swift, and `?.` and `x?`
   follow it.
6. **A test narrowing decides warns** like any decided condition, the message suggesting `else:`.
7. **A constant tuple's positions narrow** as a field path does.
8. **Split out of proposal 6** (2026-11-20), so its design and plan stand on their own.
