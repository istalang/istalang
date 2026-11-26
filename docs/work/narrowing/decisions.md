---
description: the questions narrowing (proposal 19) raised while it was part of proposal 6, each with its example and the human's answer — read for why proposal 19 says what it says
owner: tech-lead
status: active
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-26
tags: [proposal-19, narrowing, decisions]
---

# Narrowing — questions and answers

The record of the questions asked while narrowing was part of proposal 6 (familiar forms),
2026-11-19 and 2026-11-20. Every answer is folded into `docs/proposals/done/19-narrowing.md`, which is
the contract; this file keeps why.

**Does an early exit narrow? Answered: yes, with one rule for both proposals.** Proposal 6
narrowed the rest of a block after an `if` that always leaves:

```ista
if x is None: return 0
x * 2                       # x reads as an Int
```

Proposal 12 (variadic tuples) learns facts from patterns the same way, but said the opposite: "an
early exit teaches nothing after it", so one test would have meant two things. Now an early exit
narrows, as in TypeScript, Kotlin and Swift, and proposal 12 changes to match.

**Do `not` and `or` narrow? Answered: both do,** as in TypeScript, Kotlin and Swift. The checker
already combines `not`, `and` and `or` when it decides conditions.

```ista
if not (x is None): x + 1           # x reads as an Int
if a is None or b is None: return
a + b                                # a and b read as Ints
```

**`??` on a name narrowing made non-optional. Answered: `??` on a non-optional is a warning
everywhere,** as in Kotlin and Swift. Today it is error 5406, so this code, which compiles today,
would have become an error once `x` narrows:

```ista
if x is None: return 0
x ?? 0                      # x is now an Int
```

`x?.f` and `x?` on a non-optional give the same warning.

**A test narrowing makes always true. Answered: warn, the message suggesting `else:`.** The
"always true / always false" warning also fires when narrowing decides a test, so this correct
chain warns at its last test:

```ista
fn label(s: Status) -> String:     # Status = "draft" | "sent"
    if s is "draft": "D"
    elif s is "sent": "S"          # s can only be "sent" here: warning "always true"
```

It is consistent with proposal 6's answer for constants (`const mode = "dev"` then
`if mode == "prod":` keeps its warning): every condition decided in advance warns, whatever
decided it. Kotlin warns the same way.

**Decided by the tech-lead, unchallenged:** `t.0` on a constant tuple narrows, as a field path does.

## From the plan review of 2026-11-20

The review was of proposal 6's plan, while narrowing was part of it. Its raw report is
`../familiar-forms/research-raw/plan-review.md`. Its findings on narrowing, approved by the human:

- **Decisions assigned to narrowing:** an early exit narrows, and proposal 12 changes to match;
  `not` and `or` narrow; `??`, `?.` and `x?` on a non-optional warn; "always true" suggests
  `else:`; `t.0` on a constant tuple narrows.
- **A meeting point with proposal 6's literal types.** A constant (proposal 6, Rule 20) and
  narrowing both decide tests, and both trigger the "always true" warning. It reads the same
  whichever decided it: whichever of the two lands second matches the other's message.
- **It carries design risk,** so its plan should start it early, where a surprise costs least.

**Split out of proposal 6 (2026-11-20).** The human moved narrowing into a proposal of its own:
its design is almost final, its plan not yet made.

## Settled 2026-11-25

The design's open questions, answered by the human. The rule for every answer: no surprise for a
developer from a common language.

- **`??`, `?.`, `x?` on an unknown generic.** They warn only where the type provably can't hold
  `none`. `fn choose<T>(x: T, y: T) -> T: x ?? y` neither warns nor errors, since `T` may be
  optional; a proof over budget doesn't warn either. `!` on a present value warns once.
- **Narrowed types flowing into inference.** `if x != none: let y = x` gives `y` the narrowed
  `Int`, and `y` widens with its assignments up to `x`'s declared type: `y = none` compiles and makes
  `y` an `Int?`, `y = "s"` is an error. C#'s `var` behaves this way; TypeScript and mypy reject
  `y = none`, and Pyright widens without bound. Other inferred destinations drop literal exclusions:
  `[n]` with `n: Int - 0` is an `Array<Int>`. An overload chosen by the narrowed type is intended,
  as `match` already chooses it.
- **What narrows.** Module constants, pattern binders, `const`s, by-value parameters and their `.`
  paths. Not `ista const` or extern constants (accessor reads), a destructured `let`, or `t[0]`. A
  sendable closure is checked against the declared type.
- **Where a test holds,** besides Rule 2's places: comprehension filters, `case` guards, a `match`
  subject's name inside its case, after an `else` that exits, and local `fn`s as lambdas. A chained
  comparison narrows as the `and` it stands for: `none != n < 3` narrows `n`, which runs once.
- **Variant fields** only from positive proof (`case Rejected(...)`, a successful
  `is Rejected(...)`), or with exactly one tag left on a receiver that is purely the enum.
  `Decision | Int` minus `Approved` exposes no field.
- **The final `elif`.** A value-typed `if` still needs its `else`. The always-true warning suggests
  `else:` as text, with no code action, and only for an `is` or `==` that binds nothing. For
  `x is not limit` over a constant `limit`, P6's error wins: it names the fix, `==`.
- **The design stays whole:** completed-read caching, performance gates and symbolic facts on
  undecided generic tests are kept.
- **Stale reference:** proposal 20 became trailing lambdas and dropped named tuples, so `t.q` goes.

## Settled 2026-11-26

After the plan review (raw: `research-raw/plan-review-2026-11-25.md`):

- **A `let` narrows,** reversing decision 1: being like C#, TypeScript and Kotlin is what makes
  `let y = x` intuitive. `let y = x` declares `x`'s declared type and starts narrowed, as C#'s
  `var`. A `let` a lambda assigns never narrows (Kotlin); a lambda keeps a captured `let`'s facts
  only if nothing assigns it later (TypeScript 5.4). This replaces 2026-11-25's "widen up to the
  source type".
- **No literal exclusion is dropped.** The countdown case it served (`let i = n` after
  `if n is 0: return`) is solved by `let` narrowing; the type algebra stays as P21 shipped it.
- **Facts flow forward,** as an immutable value: no cache, no rollback, no performance gate. The
  pull model's cache was the stored-and-synced copy; see design.md.
- **Defaults accepted:** a stable root's tested parts narrow (`b is Box{v is Int}` → `b.v`); the
  variants left decide exhaustiveness, 5421 and 5422; `while true` is left only by its `break`s;
  any operand typed `None` narrows `==`/`!=`.
- **Writing through a narrowed `let`** acts on the narrowed value, as in Kotlin, C# and Swift
  (`b.v = 2`, `b.grow()`, `take(&b)` after `if b != none`); passing it as `&` at its declared type
  forgets what is known. Raised by the plan re-review (raw: `research-raw/plan-rereview-2026-11-26.md`).

## Settled 2026-11-26, after N3

- **A variant fact travels as a type fact does:** a copy (`const e = d`) carries it, an assigned
  constructor (`e = Rejected(...)`) teaches it, a sub-pattern on a stable path's payload
  (`w is Has(Rejected(...))`) proves `w.d`'s, and alternatives sharing a field of one type
  (`case One(...) | Two(...): d.n`) read it. A read-only `&` callee still forgets (conservative).
- **An annotated declaration starts narrowed** by its initializer, as in TypeScript, Kotlin and
  C#: `let x: Int? = 5` reads as an `Int`. The annotation stays the upper bound: `x = none`
  compiles, `x = "s"` doesn't. 5419 (type arguments only on a union) is judged on the subject's
  declared type; tests decided by the initializer warn (5421, 5422) as in Kotlin.
