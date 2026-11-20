---
description: the questions narrowing (proposal 19) raised while it was part of proposal 6, each with its example and the human's answer — read for why proposal 19 says what it says
owner: tech-lead
status: archived
applies_to: istalang
last_verified: 2026-11-20
last_updated: 2026-11-20
tags: [proposal-19, narrowing, decisions]
---

# Narrowing — questions and answers

The record of the questions asked while narrowing was part of proposal 6 (familiar forms),
2026-11-19 and 2026-11-20. Every answer is folded into `docs/proposals/19-narrowing.md`, which is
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
