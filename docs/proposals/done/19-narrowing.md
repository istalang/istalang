---
description: proposal 19 of docs/proposals, narrowing — `x is not P`, a name read with the type a test leaves it (in the test's branch, after an early exit, through `not`, `and` and `or`), variant facts, and `??`, `?.` and `x?` on a non-optional as warnings; split out of proposal 6 — read before specifying or implementing narrowing, `is not` or what a test teaches a name
owner: tech-lead
status: done
applies_to: istalang
last_verified: 2026-11-26
last_updated: 2026-11-26
tags: [proposal, language, patterns, flow, narrowing]
---

# Proposal: narrowing

A name tested by `is` reads with the type the test leaves it, as in TypeScript, Kotlin and Swift.
Split out of proposal 6 (familiar forms) on 2026-11-20 with its decisions. The questions and their
answers are in `docs/work/done/narrowing/decisions.md`, and the research in
`docs/work/done/narrowing/research.md`. Section numbers refer to the spec (`docs/spec/`).

The [plan](../../work/narrowing/plan.md) and [design](../../work/narrowing/design.md) implement it.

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
  - `x == none` and `x != none` narrow as `x is None` and `x is not None` do, and so does `==`
    or `!=` with any operand typed `None`, such as a constant `empty: None`.
  - A pattern that tests a stable path's parts narrows them too: after `b is Box{v is Int}`, `b.v`
    reads as an `Int`.
- **Where a test holds** is where its bindings exist today (§11.3, **`is` outside `match`**): the
  body of an `if` or `elif` and of a `while`, and the right-hand side of an `and`.
  - Also a comprehension's filter for its produced expression, a `case` guard for its body, and a
    `match` subject's name inside each case, which reads what the case's pattern leaves it.
  - Where it fails: the `else`, the later `elif`s, and the right-hand side of an `or`.
  - **`not`, `and` and `or` combine,** as the checker already combines them when it decides a
    condition: `if not (x is None): x + 1` narrows, and after
    `if a is None or b is None: return`, both `a` and `b` read as non-optional. A chained
    comparison is the `and` it stands for: `none != n < 3` narrows `n`, which still runs once.
  - **After an early exit.** After an `if` whose body always leaves (`return`, `break`,
    `continue`, `panic`, anything of type `Never`), the rest of the block reads what the failing
    test leaves; so does the code after an `if`/`else` whose every branch but one leaves. A
    loop is left when its condition fails or by a `break`, so after it hold the facts its failed
    condition leaves joined with those at its `break`s; a `while true` is left only by its
    `break`s.
    Proposal 12's facts follow the same rule (its "an early exit teaches nothing after
    it" goes), so one test means one thing wherever it stands.
- **What narrows.** A name only the code in view can change: a `const`, a module constant, a
  by-value parameter, a name a pattern binds, a `let`, and a path of stored fields (`.`) or tuple
  positions (`t.0`) from one of them, since a value is copied whole (§7.2). A getter (§5.2) and a
  keyed member (§10.2) are calls, so they don't.
  - **A `let` narrows as in C#, TypeScript and Kotlin.** An assignment teaches its value's type:
    `y = 5` reads `y` as an `Int` after it, `y = none` as `None`. Assigning a path's root or a
    part of it, or passing it by `&`, forgets what was known below it. An element write
    (`xs[i] = v`, `xs[i] += v`, `&xs[i]`) passes its container by `&` (`op_setIndex`), so it
    forgets what was known of the container's parts. A loop forgets, at its
    start, what it knows of every `let` its body assigns. A `let` that a lambda or local `fn`
    assigns never narrows, as in Kotlin: when the lambda runs is unknown.
  - Writing through a narrowed `let` acts on the narrowed value and keeps what is known, as in
    Kotlin, C# and Swift: after `if b != none`, `b.v = 2`, `b.grow()` (an `&self` method) and
    `take(&b)` (a `&Box` parameter) work on the present `Box`. Passing `&b` where a `&Box?` is
    expected forgets it. Where both views fit a generic `&T`, as `swap(&a, &b)` with both narrowed, the
    declared view is passed and what was known is forgotten, as C# does for `ref` arguments.
  - A declaration starts narrowed by its initializer: `let x: Int? = 5` reads as an `Int`, and
    its annotation stays the upper bound for later assignments (`x = none` compiles, `x = "s"`
    doesn't).
  - An un-annotated `let y = x` takes `x`'s declared type and starts narrowed to what `x` reads
    as, like C#'s `var`: after `if x != none`, `let y = x` reads as an `Int`, and after
    `y = none` as `None`. `y = "s"` is an error.
  - A `&` parameter, a read through a handle (`->`), an index (`t[0]` included), a call, an
    `ista const` and an extern constant (both read through an accessor) never narrow.
  - A lambda or a local `fn` sees the facts that hold where it is written, except of a captured
    `let` assigned anywhere after that point, as in TypeScript: the lambda shares the `let` and
    may run after the assignment. Whether a closure is
    sendable is judged by the declared types of what it captures; its body still reads the facts.
  - Bind the value first, `const w = self->when`, and test `w`; or write `self->when is T as w`
    where `T` names the type.
- **A narrowed type flowing into inference** is the type it reads as, as in TypeScript: `[x]`
  after `if x != none` is an `Array<Int>`, and an overload is chosen by the narrowed type.
- **Nothing else changes.** `x is P as n` still binds `n`. A `match` still takes a value apart.
  Narrowing changes a name's type only where the test holds; it never moves a value.

### 3. Variant facts

- Where a test is known to hold, a name it proves to hold one variant (a successful test of it,
  or exactly one tag left on a value whose type is the enum alone) reads that variant's fields
  with `.`: after `x is Rejected(...)`, in `case Rejected(...)` on a subject `x`, and for `r` in
  `case Rejected(...) as r`, `x.by` and `r.by` read the field.
- A variant stays no type (§5.3): the name keeps its enum type; only its member reads gain the
  variant's fields, read-only as fields of a value are. What narrows is Rule 2's.
  `d is not Approved` on a `Decision | Int` exposes no field: `d` may be an `Int`.
- A variant fact travels as Rule 2's facts do: a copy (`const e = d`) carries it, an assigned
  constructor teaches it, a sub-pattern on a stable path proves it (`w is Has(Rejected(...))`
  then `w.d.by`), and when several variants are left, a field they all have with one type reads:
  `case One(...) | Two(...): d.n`, or `e.n` after `if e is C: return` on `A(n: Int) | B(n: Int) | C`.
- The variants left decide as types do: after `if d is not Approved`, `match d` needs no
  `case Approved`, one is unreachable (5422), and `d is Rejected(...)` is always true (5421).

### 4. A test narrowing decides

- **"Always true" and "always false" stay warnings** (5421), whatever decided the test: a constant
  (proposal 6, Rule 20) or narrowing. Where narrowing makes the last test of an `if`/`elif` chain
  always true, the warning suggests `else:`, as text, when the test is an `is`, `is not`,
  `==` or `!=` over stable names and literals, binding nothing, so no call is lost:

  ```ista
  fn show(s: Status):                # Status = "draft" | "sent"
      if s is "draft": print("D")
      elif s is "sent": print("S")   # warning: always true here; write else:
  ```

  A chain giving a value still needs its `else` (§11.1). The message is one, shared with
  proposal 6's constants. For `x is not limit` over a constant `limit`, proposal 6's error wins:
  it names the fix, `==`.
- **`??`, `?.` and `x?` on a non-optional warn,** as in Kotlin and Swift, where `??` is error 5406
  today and proposal 6 makes `x?` on a non-optional the same error. Narrowing makes the case
  common and harmless: `if x is None: return 0` then `x ?? 0`. One warning code covers all three.
  Non-optional means its type provably can't hold `none`: an unconstrained `T` may, so
  `x ?? y` on a `T` neither warns nor errors. `!` on such a value warns once.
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
| `let x: Int? = …` then `if x is not None: x + 1` | error 2001 | `x` reads as an `Int` |
| `let x: Int? = none`, `x = 5`, then `x + 1` | error 5016 | `x` reads as an `Int` |
| a `let` a lambda assigns, then `if x is not None: x + 1` | error 2001 | error 5016: it doesn't narrow |
| `if self->when is not None: self->when.get()` | error 2001 | still an error: a read through a handle doesn't narrow |
| `x is not Ok{value}` | error 2001 | still an error: `is not` binds nothing |
| `case Rejected(by, ...) as r` then `r.by` | error: a `Decision` has no field `by` | reads the field |
| `if x is None: return 0` then `x ?? 0` | compiles | a warning: `??` on an `Int` |
| `5 ?? 0` | error 5406 | a warning |
| `fn f<T>(x: T, y: T) -> T: x ?? y` | error 5406 | compiles: `T` may hold `none` |
| `5?.toString()` | error | a warning |
| `if none != n < 3: n + 1` (`n: Int?`) | error 5016 | `n` reads as an `Int` |
| `if x != none: let y = x` then `y + 1` | error 5016 | `y` reads as an `Int` |
| `if x != none: let y = x` then `y = none` | compiles | compiles: `y` is an `Int?` |
| `d is not Approved` then `d.by` (`d: Decision \| Int`) | error | still an error: `d` may be an `Int` |
| an `elif s is "sent"` that narrowing makes always true | compiles | warning 5421, suggesting `else:` |

## What changes in power

**Gained.** An optional checked and then used as its value, with no `match`, no `as` and no new
name; a variant's fields read after testing it.

**Not gained.**
- Narrowing a `let` a lambda assigns, a handle's field, an index or a call's result. Each can
  change between the test and the use, so a `const` or an `as` binding is written instead.
- Narrowing by comparison with any value but one typed `None`, such as `x == 1` reading `x` as the literal
  type `1`.

**Lost.** Code testing a name and then using `??`, `?.` or a `case None` on it now warns: the
narrowed name is no optional any more. Some code that compiles today stops compiling, as in
TypeScript, because a value inferred from a narrowed name is narrower:
- `[x]` after `if x != none` is an `Array<Int>`, so a later `.push(none)` is an error.
- An overload taking `Int` beside one taking `Int?` is now chosen for a narrowed `x`, as `match`
  already chooses it.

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

1. **`is not`.** The `is` parselet (`parser/grammar/expressions/operators/prefix.ts`) takes an optional
   `not` before the pattern, and the `Is` node holds whether it is negated. A negated pattern that
   binds is refused where `is` patterns are checked.
2. **Where tests hold.** The binder knows where an `is` binding exists (`binder/constructs/flow.ts`).
   The checker has no narrowing today (`decided-conditions.ts`: "Nothing narrows"), and the flow
   IR is built after checking (`rules/flow/solve.ts`). The checker carries the facts forward as
   an immutable value, as it checks, and a postponed lambda captures them through `here()`.
   `decidedValue` already composes `not`, `and` and `or`, so share its shape. See
   `docs/work/done/narrowing/design.md`.
3. **The type a test leaves.** What a pattern selects is the walked pattern's matched type (what
   `case P as x` binds), and what it leaves comes from
   `constructs/patterns/exhaustiveness/remaining.ts`. Narrowing reads both, so no second rule
   says what a pattern selects.
4. **Reading a name.** A read inside the region takes the narrowed type through the one lookup of
   a name's type (`checker/constructs/expressions/access/names.ts`); field paths follow
   `checked-field.ts`.
5. **Lowering.** A narrowed `T?` read needs a step in the flow builder (`readAlong`) that reads the
   present value. Variant facts need a variant kind of field read.
6. **Tools.** Hover shows the narrowed type at the use. Member completion needs a
   variant fact per receiver.
7. **Tests** (fast-check, beside the code): narrowing agrees with `match`, so
   `if x is not None: f(x) else: g()` runs as `match x: case None: g() case v: f(v)` over
   generated optionals and unions; and every row of the behaviour table.

## Decisions (the human's)

1. **A `let` narrows** (2026-11-26; it didn't, in proposal 6's decision 1), as in C#,
   TypeScript and Kotlin, except one a lambda assigns, as in Kotlin.
2. **Variant facts** (Rule 3). (Proposal 6, decision 12, trap T16 of the 2026-11-18 audit.)
3. **An early exit narrows,** and proposal 12 changes to match: one rule for what a test teaches.
4. **`not` and `or` narrow,** as in TypeScript, Kotlin and Swift.
5. **`??` on a non-optional is a warning everywhere,** as in Kotlin and Swift, and `?.` and `x?`
   follow it.
6. **A test narrowing decides warns** like any decided condition, the message suggesting `else:`.
7. **A constant tuple's positions narrow** as a field path does.
8. **Split out of proposal 6** (2026-11-20), so its design and plan stand on their own.
9. **Settled 2026-11-25** (`docs/work/done/narrowing/decisions.md`), each answer chosen to surprise a
   developer from a common language least: the generic `??` boundary, module constants narrowing
   and accessor constants not, the added test regions, chained comparisons, positive-only variant
   fields, and the textual `else:` hint.
10. **Settled 2026-11-26:** `let y = x` as C#'s `var`; no literal exclusion is dropped; a stable
    path's tested parts narrow; the variants left decide exhaustiveness and warnings; `while true`
    is left by its `break`s; any operand typed `None` narrows; facts are computed forward.
