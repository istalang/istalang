---
description: fifth cold review of proposal 22 (type conditions) at be2b23ee9 (braces with no exception, joins kept as written, infer keeps its keyword) — status of the fourth review's findings, new findings ranked by severity, root causes; read before revising proposal 22 again or writing its spec changes
owner: reviewer
status: active
applies_to: istalang
last_verified: 2026-12-03
last_updated: 2026-12-03
tags: [review, proposal, type-conditions, generics, shapes, language, spec]
---

# Review: proposal 22, type conditions (cold, round 5, at be2b23ee9)

```
REVIEW: plan (language proposal, no code)
VERDICT: changes required — 1 major (a one-line fix), 2 nits
```

This is a second witness, not a ruling: check each finding against the proposal and the spec
yourself and decide.

Every round-4 finding is fixed. Braces now have one meaning with no exception, and fmt rewrites
syntax only, with a property test. One contradiction is left, and my rounds 3 and 4 helped cause it:
`or` beside `in` or `exactly`.

## Status of the fourth review (`proposal-review-done-4.md`)

| # | Finding | Status |
| --- | --- | --- |
| M1 | Join rewrites changed meaning | **Fixed**: joins that compute a type stay as written; fmt rewrites syntax only, tested as a property. The kept joins have their own problem (new major 1) |
| m1 | Mapped-type brace exception | **Fixed**: `struct { [F in …]: … }`, with no exception, and the type printer is named |
| n1 | Stale "within/exactly root" text | **Fixed** |

## Major

### 1. `in A or in B` and `exactly A or exactly B`, met member by member, break what `in` and `exactly` guarantee

*Principle: one meaning per word; no double standards (Rule 6 against Rule 2).*

Rule 2 defines "a union condition" as one joined by `|` or `or`, met member by member, and the
What-changes table says `S in A or in B` and `T exactly Int or exactly String` are "valid as
written, met member by member". Member by member, a union subject passes when each of its members
meets some disjunct:

```ista
fn d<S in Status or in Size>() -> String: S     # S used as a value, as `in` allows
d<"draft" | "small">()   # "draft" in Status, "small" in Size: accepted, yet S isn't one member

shape S { x: exactly Int or exactly String }
# met by struct { x: Int | String }: each member of S["x"] is exactly one disjunct,
# yet S["x"] is identical to neither
```

Rule 6 keeps §8.1's "one member, never several", a literal member used as a value and one
instantiation per member. Under `or` none of these holds. `exactly` means identity (Rule 9), and
`Int | String` is identical to neither. Rounds 3 and 4 of this review called these joins "one
reading" and pushed them from errors to accepted forms without noticing the member-by-member rule.
Round 2's text, "`in` and `exactly` take no `or`: each stands for one type", was right.

**Fix:** restore that sentence. `or` between `in` or `exactly` forms is an error ("`in` stands for
one member; `or` would admit several"), suggesting `in A | B` with a note that §4.2 merges members.
`and` joins stay valid as written. Drop the two joins from Rule 2's "stays as written" list, decision
14, and the What-changes row.

## Nits

1. Rule 2's site table gives `infer V: X` as `infer`'s bare form, which fmt now never writes (Rule 3
   keeps the keyword after `infer V`). Show `infer V within U` / `infer V extends C` as the canonical
   form there, and mention `infer V: X` only as accepted.
2. Two lines exceed the wrap width again: "What changes in power" (Removed) and the §0/§4.2/… brace
   bullet in Spec changes.

## Root causes

1. **Joins were judged one at a time, not against the union-condition rule they fall under.** "A
   union condition is met member by member" is right for `extends`, `within` and bare parts, which
   are closed under union. `in` and `exactly` aren't: they name one type, so distributing over a
   union subject changes them. When a connective is generalized, check every operand kind it
   reaches, especially the ones whose point is "one".
